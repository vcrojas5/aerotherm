// ============================================================
// AeroTherm game: hybrid air / water / air thermal model
//
// A line-for-line port of aerotherm_model/aquatic.py (the Python is
// the reference; docs/aquatic_model.md is the specification and its
// §-numbers and assumption ids W1-W18 are cited below). In every air
// leg it calls thermal.js (the port of Victoria's model.py) unchanged;
// the refit only adds terms around it. test/aquatic.test.js holds it
// to the Python within 0.02 °C on full air -> water -> air runs, and
// test/diveParity.test.js holds the game's own recorded dives to it.
// Everywhere: her 25 °C air properties even in Dubai (W14); no sun and
// no avionics load (W15).
//
// State vector: thermal.js's y[0..7], plus
//   y[8] seawater film on one motor     [kg]
//   y[9] seawater film on one heat sink [kg]
//
// Game entry points:
//   makeAquaticModel({ P, refit, sea, circuit, control })  -> cfg
//   initialHybridState(cfg)                                -> state
//   stepHybrid(state, input, dt, medium, cfg)              -> next state
//     medium "air":     input = throttle (0.50-1.00, or MOTORS_STOPPED), or
//                               { throttle, air_temp, rh, pump } (AirInput)
//            "water":   input = { thrust, speed, depth, pump } (thrust per motor, N)
//            "surface": input = null or { pump, air_temp, rh } (floating, props clear, motors off)
//     air_temp / rh: the air round the drone this step (a cave's air pocket:
//     caveAir(sea), W3); pump: the fraction of the step the ballast pump
//     runs (W17). The potting's heat capacity is in the motor node (W18).
//   ratesHybrid(y, medium, input, cfg)                     -> every rate
// ============================================================

import {
  THROTTLE_DATA, POWER_DATA, THRUST_DATA, RPM_DATA, makeParams, propellerDiskArea, batterySurfaceArea,
  batteryEnergyJ, batteryCapacitance, motorSurfaceArea, motorCapacitance, escCapacitance, escContactResistance,
  sinkSurfaceArea, sinkFinSpacing, sinkMass, sinkCapacitance, aircraftMass,
} from "./params.js";
import {
  rates, propulsion, rotatingMotorConvection, heatsinkCooling, interp, makeControl, CONTROLLERS, MOTORS_STOPPED,
} from "./thermal.js";

export const MEDIA = ["air", "water", "surface"];
export const R_VAPOUR = 461.5;        // J/(kg K)
export const D_AB_AIR = 2.6e-5;       // m^2/s, vapour in air at 298 K [A10]
export const DUBAI_AIR_TEMP = 41.9;   // deg C, August mean daily max [A22]
const PASSIVE = CONTROLLERS.Passive;

// ------------------------------------------------------------
// 1. Environment and configuration
// ------------------------------------------------------------

// The water and the humidity above it (§2). The AIR temperature stays
// her engine's input, P.system.ambient_temp (W1).
export function makeSea(overrides = {}) {
  return {
    sea_temp: 33.0,              // W3
    salinity: 40.0,              // g/kg (W2)
    dew_point: 27.2,             // [A22]
    p_atm: 101325.0,
    vapour_pressure_ratio: 0.98, // [A8]
    ...overrides,
  };
}
export const DUBAI = Object.freeze(makeSea());
export const DUBAI_FEBRUARY = Object.freeze(makeSea({ sea_temp: 21.0 }));

// Her parameters at the Dubai air temperature, heat-soaked start (§2.1).
export function dubaiParams(overrides = {}, airTemp = DUBAI_AIR_TEMP) {
  return makeParams({ ...overrides, system: { ambient_temp: airTemp, initial_temp: airTemp, ...(overrides.system ?? {}) } });
}

export function makeCircuit(overrides = {}) {
  return {
    resistance: 0.067,          // ohm at 25 C [A15]
    no_load_current: 1.3,       // A (W5)
    temp_coefficient: 0.00393,  // 1/K [A31]
    reference_temp: 25.0,
    max_current: 30.0,          // A continuous [A15]
    pole_pairs: 12,
    stator_diameter: 0.040,
    stator_height: 0.014,
    ct_factor: 1.0,             // k_CT (W4)
    calibrated: true,           // k_cal (W5)
    j_zero: 0.40,               // advance ratio of zero thrust, 15x5 prop (W19) [A37]
    cq_drop: 0.55,              // fraction of C_Q lost at j_zero (W19) [A37]
    ...overrides,
  };
}
export const CIRCUIT = Object.freeze(makeCircuit());

export function makeRefit(overrides = {}) {
  return {
    name: "refit",
    potting: "filled",           // "filled" | "unfilled" | "none"
    potting_thickness: 0.0005,   // W12
    potting_k_filled: 1.0,       // [A18]
    potting_k_unfilled: 0.2,     // [A19]
    potting_mass_per_motor: 0.010,
    potting_cp: 1100.0,          // J/(kg K), epoxy [A35, A36] (W18)
    fans: false,                 // false: R2 sealed box, fans removed; true: R2b / her drone
    hull: "acrylic",             // "acrylic" | "aluminium" | "none"
    hull_od: 0.1143,
    hull_id: 0.1016,
    hull_length: 0.300,
    flange_length: 0.027,
    hull_k_acrylic: 0.19,
    hull_k_aluminium: 167.0,
    hull_tube_mass_acrylic: 0.746,
    hull_tube_mass_aluminium: 1.006,
    flange_mass: 0.107,
    end_cap_mass: 0.150,
    penetrator_mass: 0.060,
    ballast: true,
    tank_volume: 0.0004,
    ballast_mass: 0.250,
    pump_power: 6.0,             // W while pumping [A1] (W17)
    pod: true,
    pod_volume: 0.002367,
    film_thickness: 1.0e-4,      // W16
    film_density: 1000.0,
    drive: "direct",             // "direct": her props on the motors | "geared": R5b two-speed gearbox (W20)
    gear_ratio: 1.0,             // water gear, motor turns per prop turn (W20)
    gear_eta_water: 1.0,         // water gear's efficiency (W20) [A38]
    gear_eta_air: 1.0,           // direct (air) path's efficiency (W20) [A38]
    gearbox_mass: 0.0,           // kg per motor [A38]
    servo_mass: 0.0,             // kg per unit, the swivel servo (estimate, W20)
    prop_diameter: 0.0,          // m, water props scaled from her 15x5 at the same P/D (W21); 0: her props
    coaxial: false,              // the Naviator layout (R9, W22): a second motor and prop under each arm
    kappa_int: 1.2818,           // coaxial induced-power interference factor (W22) [A40], used when coaxial
    ...overrides,
  };
}
// R5b: the two-speed gearbox drive (W20), on any kit: withDrive(kit, "geared")
export const GEARED = Object.freeze({ drive: "geared", gear_ratio: 5.0, gear_eta_water: 0.787, gear_eta_air: 0.949, gearbox_mass: 0.045, servo_mass: 0.040 });
export const DRIVES = Object.freeze(["direct", "geared", "coaxial"]);
// her props on the motors ("direct"), the R5b gearbox ("geared"), or the Naviator layout ("coaxial",
// W22: a second motor and prop under each arm; fly it with naviatorParams(P), 8 of her branches)
// `gear`: the geared drive's water ratio (W20: any G over 1, TJ's efficiency at every ratio); null: G 5
export function withDrive(refit, drive, gear = null) {
  const plain = { gear_ratio: 1.0, gear_eta_water: 1.0, gear_eta_air: 1.0, gearbox_mass: 0.0, servo_mass: 0.0 };
  if (drive === "direct") return Object.freeze({ ...refit, drive: "direct", ...plain, coaxial: false });
  if ((drive === "geared" || drive === "coaxial") && refit.hull === "none") throw new Error("Her unchanged drone has no water drive.");
  if (drive === "geared") {
    if (gear != null && !(gear > 1)) throw new RangeError(`Water gear ratio ${gear}: the gearbox reduces (over 1)`);
    return Object.freeze({ ...refit, coaxial: false, ...GEARED, ...(gear != null ? { gear_ratio: gear } : {}) });
  }
  if (drive === "coaxial") return Object.freeze({ ...refit, drive: "coaxial", ...plain, coaxial: true });
  throw new RangeError(`Unknown drive: ${drive} (expected 'direct', 'geared' or 'coaxial')`);
}
// Her parameters with 8 branches (W22): each arm carries two of her motor + prop + ESC + sink
// branches, one over the other (the Rutgers Naviator's X8); her model's branches stay symmetric
export const naviatorParams = (P) => ({ ...P, system: { ...P.system, n_motors: 8, n_escs: 8, n_fans: 8, n_heatsinks: 8 } });
export const branchParams = (P, refit) => (refit?.coaxial ? naviatorParams(P) : P);
// Momentum theory, one rotor in axial flow (W22): T v_i, v_i = -V/2 + sqrt((V/2)^2 + T/(2 rho A)) [W]
export function inducedPowerIdeal(thrust, rho, D, speed = 0.0) {
  if (!(thrust > 0)) return 0.0;
  const A = (Math.PI * D ** 2) / 4, V = Math.max(0, speed);
  return thrust * (-V / 2 + Math.sqrt((V / 2) ** 2 + thrust / (2 * rho * A)));
}
export const REFITS = Object.freeze({
  filled: Object.freeze(makeRefit({ name: "refit, filled potting" })),
  unfilled: Object.freeze(makeRefit({ name: "refit, unfilled potting", potting: "unfilled" })),
  fans: Object.freeze(makeRefit({ name: "refit, IP68 fans kept", fans: true })),
  aluminium: Object.freeze(makeRefit({ name: "refit, aluminium hull", hull: "aluminium" })),
  // the same three choices together (the water level's setup offers each on its own: potting, fans, hull)
  "unfilled+fans": Object.freeze(makeRefit({ name: "refit, unfilled potting, IP68 fans kept", potting: "unfilled", fans: true })),
  "unfilled+aluminium": Object.freeze(makeRefit({ name: "refit, unfilled potting, aluminium hull", potting: "unfilled", hull: "aluminium" })),
  "fans+aluminium": Object.freeze(makeRefit({ name: "refit, IP68 fans kept, aluminium hull", fans: true, hull: "aluminium" })),
  "unfilled+fans+aluminium": Object.freeze(makeRefit({ name: "refit, unfilled potting, IP68 fans kept, aluminium hull", potting: "unfilled", fans: true, hull: "aluminium" })),
  none: Object.freeze(makeRefit({ name: "her drone, unchanged", potting: "none", fans: true, hull: "none", ballast: false, film_thickness: 0.0 })),
});
// the standard kit on the geared drive (the Python's REFIT_GEARED)
export const REFIT_GEARED = withDrive(makeRefit({ name: "refit, geared drive" }), "geared");
// the standard kit in the Naviator layout (the Python's REFIT_NAVIATOR; with naviatorParams)
export const REFIT_NAVIATOR = withDrive(makeRefit({ name: "refit, Naviator layout (8 rotors)" }), "coaxial");

// The parameters as the water props see them (W21): her parameters with the
// water props' diameter, when the refit fits geometrically similar props of
// another size (same P/D: the same C_T(J), C_Q(J) and J0). Her prop
// coefficients still come from her own 15x5 data at her diameter
// (propellerCoefficients(P)); only the size they are applied at changes.
export function waterPropParams(P, refit) {
  if (!refit || !refit.prop_diameter) return P;
  return { ...P, system: { ...P.system, propeller_diameter: refit.prop_diameter } };
}

export function waterInput({ thrust = 0.0, speed = 0.0, depth = 0.2, pump = 0.0, advance = null } = {}) {
  return { thrust, speed, depth, pump, advance };
}
// An air step: throttle (or MOTORS_STOPPED), the air round the drone (null: the
// open air of P.system / the sea's dew point), the pump's running fraction.
export function airInput({ throttle = MOTORS_STOPPED, air_temp = null, rh = null, pump = 0.0 } = {}) {
  return { throttle, air_temp, rh, pump };
}
export function surfaceInput({ pump = 0.0, air_temp = null, rh = null } = {}) {
  return { pump, air_temp, rh };
}
// A flooded cave's air pocket (W3): sea temperature, saturated (RH 100 %):
// no evaporation, the wet-bulb is the dry-bulb.
export const caveAir = (sea = DUBAI) => ({ air_temp: sea.sea_temp, rh: 1.0 });

// ------------------------------------------------------------
// 2. Seawater and moist-air properties (§2, W2), Sharqawy et al. [A8]
// ------------------------------------------------------------

export function rhoSeawater(t, S) {
  const s = S / 1000.0;
  const rw = 9.999e2 + 2.034e-2 * t - 6.162e-3 * t ** 2 + 2.261e-5 * t ** 3 - 4.657e-8 * t ** 4;
  return rw + s * (8.020e2 - 2.001 * t + 1.677e-2 * t ** 2 - 3.060e-5 * t ** 3 - 1.613e-5 * s * t ** 2);
}

export function cpSeawater(t, S) {
  const T = t + 273.15;
  const A = 5.328 - 9.76e-2 * S + 4.04e-4 * S ** 2;
  const B = -6.913e-3 + 7.351e-4 * S - 3.15e-6 * S ** 2;
  const C = 9.6e-6 - 1.927e-6 * S + 8.23e-9 * S ** 2;
  const D = 2.5e-9 + 1.666e-9 * S - 7.125e-12 * S ** 2;
  return 1000.0 * (A + B * T + C * T ** 2 + D * T ** 3);
}

export function kSeawater(t, S) {
  const T = t + 273.15;
  const lg = Math.log10(240 + 0.0002 * S) + 0.434 * (2.3 - (343.5 + 0.037 * S) / T) * (1 - T / (647 + 0.03 * S)) ** 0.333;
  return 10 ** lg / 1000.0;
}

export const muWater = (t) => 4.2844e-5 + 1.0 / (0.157 * (t + 64.993) ** 2 - 91.296);

export function muSeawater(t, S) {
  const s = S / 1000.0;
  const A = 1.541 + 1.998e-2 * t - 9.52e-5 * t ** 2;
  const B = 7.974 - 7.561e-2 * t + 4.724e-4 * t ** 2;
  return muWater(t) * (1 + A * s + B * s ** 2);
}

export const betaSeawater = (t, S, dt = 0.01) =>
  -(rhoSeawater(t + dt, S) - rhoSeawater(t - dt, S)) / (2 * dt) / rhoSeawater(t, S);

// ASHRAE (2005) full coefficients [A9]; Sharqawy Eq. 53's a3 is a typo.
export function psatWater(t) {
  const T = t + 273.15;
  const a1 = -5.8002206e3, a2 = 1.3914993, a3 = -4.8640239e-2, a4 = 4.1764768e-5, a5 = -1.4452093e-8, a6 = 6.5459673;
  return Math.exp(a1 / T + a2 + a3 * T + a4 * T ** 2 + a5 * T ** 3 + a6 * Math.log(T));
}

// Per kg of vapour (Sharqawy Eq. 37 is per kg of seawater).
export const hfgWater = (t) => 2.501e6 - 2.369e3 * t + 2.678e-1 * t ** 2 - 8.103e-3 * t ** 3 - 2.079e-5 * t ** 4;

export function seawater(t, S) {
  const rho = rhoSeawater(t, S), cp = cpSeawater(t, S), k = kSeawater(t, S), mu = muSeawater(t, S);
  return { t, S, rho, cp, k, mu, nu: mu / rho, alpha: k / (rho * cp), Pr: (mu * cp) / k, beta: betaSeawater(t, S) };
}

export const seaRho = (sea) => rhoSeawater(sea.sea_temp, sea.salinity);

export const hydrostaticPressure = (depth, sea = DUBAI, system = makeParams().system) =>
  sea.p_atm + seaRho(sea) * system.gravity * depth;

// ------------------------------------------------------------
// 3. Convection correlations (§3)
// ------------------------------------------------------------

export const churchillBernstein = (Re, Pr) =>
  0.3 + ((0.62 * Re ** 0.5 * Pr ** (1 / 3)) / (1 + (0.4 / Pr) ** (2 / 3)) ** 0.25) * (1 + (Re / 282000) ** (5 / 8)) ** (4 / 5);
export const churchillChuCylinder = (Ra, Pr) => (0.60 + (0.387 * Ra ** (1 / 6)) / (1 + (0.559 / Pr) ** (9 / 16)) ** (8 / 27)) ** 2;
export const beckerRotation = (Re, Pr) => 0.11 * Re ** 0.68 * Pr ** 0.4;
export function barCohenChannel(Ra_s, s, L) {
  const x = (Ra_s * s) / L;
  return (576 / x ** 2 + 2.873 / x ** 0.5) ** -0.5;
}
export const flatPlate = (Re, Pr) => (Re < 5e5 ? 0.664 * Re ** 0.5 * Pr ** (1 / 3) : (0.037 * Re ** 0.8 - 871) * Pr ** (1 / 3));
const rayleigh = (beta, dT, L, nu, alpha, g) => (g * beta * Math.abs(dT) * L ** 3) / (nu * alpha);

export const motorLateralArea = (motor) => Math.PI * motor.diameter * motor.height;
export const statorArea = (c = CIRCUIT) => Math.PI * c.stator_diameter * c.stator_height + (Math.PI * c.stator_diameter ** 2) / 4;

export function sealResistance(refit, circuit = CIRCUIT) {
  if (refit.potting === "none") return 0.0;
  const k = { filled: refit.potting_k_filled, unfilled: refit.potting_k_unfilled }[refit.potting];
  if (k === undefined) throw new Error(`Unknown potting: ${refit.potting}`);
  return refit.potting_thickness / (k * statorArea(circuit));
}

// h = max(rotation [A13], crossflow at v_i [S15], natural at the can [A11]) (W6)
export function motorConvectionWater(rpm, thrust, T_s, sea, system, motor) {
  const W = seawater(sea.sea_temp, sea.salinity);
  const D = motor.diameter;
  const omega = (2.0 * Math.PI * rpm) / 60.0;
  const Re_rot = (omega * D ** 2) / (2.0 * W.nu);
  const h_rot = Re_rot > 0 ? (beckerRotation(Re_rot, W.Pr) * W.k) / D : 0.0;
  const vi = Math.sqrt(Math.max(thrust, 0.0) / (2.0 * W.rho * propellerDiskArea(system)));
  const v = motor.local_airflow_factor * vi;
  const Re_x = (v * D) / W.nu;
  const h_cb = Re_x > 0 ? (churchillBernstein(Re_x, W.Pr) * W.k) / D : 0.0;
  const F = seawater(0.5 * (T_s + sea.sea_temp), sea.salinity);
  const Ra = rayleigh(F.beta, T_s - sea.sea_temp, D, F.nu, F.alpha, system.gravity);
  const h_nat = (churchillChuCylinder(Ra, F.Pr) * F.k) / D;
  const h = Math.max(h_rot, h_cb, h_nat);
  let mechanism, ok;
  if (h === h_rot) { mechanism = "rotation"; ok = Re_rot > 1000 && Re_rot < 46000 && W.Pr > 2.2 && W.Pr < 6.4; }
  else if (h === h_cb) { mechanism = "crossflow"; ok = Re_x * W.Pr > 0.2; }
  else { mechanism = "natural"; ok = Ra <= 1e12; }
  return { h, h_rotation: h_rot, h_crossflow: h_cb, h_natural: h_nat, Re_rotational: Re_rot, Re_crossflow: Re_x, Ra,
    induced_velocity: vi, velocity: v, mechanism, in_range: ok };
}

export function finEfficiency(h, heatsink) {
  const z = Math.sqrt((2 * h) / (heatsink.conductivity * heatsink.fin_thickness)) * heatsink.fin_height;
  return z > 0 ? Math.tanh(z) / z : 1.0;
}

export function sinkConductance(h, heatsink) {
  const A = sinkSurfaceArea(heatsink);
  const A_fin = 2 * heatsink.n_fins * heatsink.length * heatsink.fin_height;
  const eta = finEfficiency(h, heatsink);
  return { G: h * (A - A_fin + eta * A_fin), eta };
}

// Bar-Cohen & Rohsenow natural [A12] vs laminar flat plate at the swim speed [A10] (§3.3)
export function sinkConvectionWater(T_h, speed, sea, system, heatsink) {
  const s = sinkFinSpacing(heatsink);
  const L = heatsink.length;
  const F = seawater(0.5 * (T_h + sea.sea_temp), sea.salinity);
  const Ra_s = rayleigh(F.beta, T_h - sea.sea_temp, s, F.nu, F.alpha, system.gravity);
  const h_nat = Ra_s > 0 ? (barCohenChannel(Ra_s, s, L) * F.k) / s : 0.0;
  const W = seawater(sea.sea_temp, sea.salinity);
  const Re_L = (speed * L) / W.nu;
  const h_forced = Re_L > 0 ? (flatPlate(Re_L, W.Pr) * W.k) / L : 0.0;
  const h = Math.max(h_nat, h_forced);
  const { G, eta } = sinkConductance(h, heatsink);
  return { h, h_natural: h_nat, h_forced, Ra_s, Re_L, fin_efficiency: eta, conductance: G, laminar: Re_L < 5e5 };
}

// Battery -> internal air -> hull wall -> outside (§7)
export function hullConductance(medium, refit, sea, system, battery) {
  const G_her = battery.h_natural * batterySurfaceArea(battery);
  if (refit.hull === "none") {
    if (medium !== "air") throw new Error("The open drone's battery cannot be submerged: it needs the pressure hull.");
    return G_her;
  }
  const k_wall = { acrylic: refit.hull_k_acrylic, aluminium: refit.hull_k_aluminium }[refit.hull];
  if (k_wall === undefined) throw new Error(`Unknown hull: ${refit.hull}`);
  const A_out = Math.PI * refit.hull_od * (refit.hull_length + 2 * refit.flange_length);
  const A_in = Math.PI * refit.hull_id * refit.hull_length;
  const t_wall = (refit.hull_od - refit.hull_id) / 2;
  const R_wall = t_wall / (k_wall * 0.5 * (A_out + A_in));
  let R_out;
  if (medium === "air") R_out = 1 / (battery.h_natural * A_out);
  else {
    const F = seawater(sea.sea_temp + 1.0, sea.salinity);
    const Ra = rayleigh(F.beta, 2.0, refit.hull_od, F.nu, F.alpha, system.gravity);
    R_out = 1 / (((churchillChuCylinder(Ra, F.Pr) * F.k) / refit.hull_od) * A_out);
  }
  return 1 / (1 / G_her + R_wall + R_out);
}

// ------------------------------------------------------------
// 4. Propulsion in water (§4)
// ------------------------------------------------------------

export const torqueConstant = (motor) => 60.0 / (2.0 * Math.PI * motor.kv);

export function propellerCoefficients(P) {
  const { system, motor, esc } = P;
  const D = system.propeller_diameter, rho = system.air_density;
  let ct = 0, cp = 0;
  for (let i = 0; i < THRUST_DATA.length; i++) {
    const n = RPM_DATA[i] / 60.0;
    ct += (THRUST_DATA[i] * system.newtons_per_kgf) / (rho * n ** 2 * D ** 4);
    cp += (POWER_DATA[i] * esc.efficiency * motor.efficiency) / (rho * n ** 3 * D ** 5);
  }
  // Python: sum(list) / len, same order
  const CT = ct / THRUST_DATA.length, CP = cp / THRUST_DATA.length, CQ = CP / (2 * Math.PI);
  return { CT, CP, CQ, torque_per_thrust: (CQ / CT) * D, current_per_thrust: ((CQ / CT) * D) / torqueConstant(motor) };
}

export function continuityCalibration(P, circuit = CIRCUIT) {
  const { system, motor, esc } = P;
  const m0 = aircraftMass(P);
  const thrust0 = (m0 * system.gravity) / system.n_motors;
  const thr0 = interp(thrust0 / system.newtons_per_kgf, THRUST_DATA, THROTTLE_DATA);
  const { power: p0, rpm: rpm0 } = propulsion(thr0, system);
  const omega0 = (2 * Math.PI * rpm0) / 60;
  const shaft0 = p0 * esc.efficiency * motor.efficiency;
  const Im0 = shaft0 / omega0 / torqueConstant(motor) + circuit.no_load_current;
  const qm_her = p0 * esc.efficiency * (1 - motor.efficiency);
  const qe_her = p0 * (1 - esc.efficiency);
  const qm_circuit = Im0 ** 2 * circuit.resistance + (circuit.no_load_current * rpm0) / motor.kv;
  return {
    hover_throttle: thr0, hover_thrust: thrust0, hover_rpm: rpm0, hover_branch_power: p0, hover_torque: shaft0 / omega0,
    hover_current: Im0, motor_heat_her: qm_her, esc_heat_her: qe_her, motor_heat_circuit: qm_circuit,
    k_cal: circuit.calibrated ? qm_her / qm_circuit : 1.0, R_esc: qe_her / Im0 ** 2,
  };
}

// Prop turns per second for a thrust T at an axial inflow V (W19):
// T = k_CT C_T rho n^2 D^4 (1 - J/J0), J = V/(nD): a n^2 - b n - T = 0
function propSpeed(thrust, rho, D, ct, advance, j0) {
  const a = ct * rho * D ** 4, b = (a * Math.max(0, advance)) / (j0 * D);
  return (b + Math.sqrt(b * b + 4 * a * thrust)) / (2 * a);
}

// Most thrust per motor in water at an axial inflow `speed` [N] (§4.4, W19,
// W20): n is raised until the 30 A current or the supply voltage binds;
// the thrust there is k_CT C_T rho n^2 D^4 (1 - J/J0). Direct drive at
// rest: the §4.4 41.5 N. Tm: copper temperature for the voltage check
// (default the motor's limit, the worst case).
export function maxWaterThrust(P = makeParams(), circuit = CIRCUIT, { speed = 0.0, refit = null, Tm = null, sea = DUBAI } = {}) {
  const rho = seaRho(sea), prop = propellerCoefficients(P), D = waterPropParams(P, refit).system.propeller_diameter;   // W21
  const ct = circuit.ct_factor * prop.CT, G = refit ? refit.gear_ratio : 1.0, eta = refit ? refit.gear_eta_water : 1.0;
  const kappa = refit?.coaxial ? refit.kappa_int : 1.0;
  const Kt = torqueConstant(P.motor), T_m = Tm ?? P.motor.temp_limit;
  const R = circuit.resistance * (1 + circuit.temp_coefficient * (T_m - circuit.reference_temp));
  const V = Math.max(0, speed), Vb = P.battery.voltage;
  const ok = (n) => {
    const J = V / (n * D);
    let Q = prop.CQ * (1 - (circuit.cq_drop * Math.min(J, circuit.j_zero)) / circuit.j_zero) * rho * n ** 2 * D ** 5;
    if (kappa !== 1.0) {   // W22: the coaxial pair's extra induced power, as torque on this rotor
      const T = Math.max(0, ct * rho * n ** 2 * D ** 4 * (1 - J / circuit.j_zero));
      Q += ((kappa - 1.0) * inducedPowerIdeal(T, rho, D, V)) / (2 * Math.PI * n);
    }
    const I = Q / (G * eta * Kt) + circuit.no_load_current;
    return I <= circuit.max_current && 2 * Math.PI * n * G * Kt + I * R <= Vb;
  };
  let lo = 1e-6, hi = 1.0;
  while (ok(hi)) hi *= 2;
  for (let k = 0; k < 80; k++) { const m = 0.5 * (lo + hi); if (ok(m)) lo = m; else hi = m; }
  const n = lo;
  return Math.max(0, ct * rho * n ** 2 * D ** 4 * (1 - V / (n * D) / circuit.j_zero));
}

// Operating point for a thrust per motor in a fluid of density rho (§4.4).
//   J = V/(nD), T = k_CT C_T rho n^2 D^4 (1 - J/J0), Q = C_Q (1 - c_q J/J0) rho n^2 D^5   (W19)
//   motor: omega_m = G omega, Q_m = Q/(G eta)                                             (W20)
// V: the water's axial speed into the props (0: the static §4.4 case,
// Q = C_Q/(k_CT C_T) D T, unchanged). The geared drive's loss leaves at
// the flooded gearbox to the sea: it is in the shaft power (gear_loss_W).
// ESC loss ∝ I^2 (W13); torque control down to ~50 rpm assumed (W7).
// Throws above the continuous current (no extrapolation, like propulsion()).
export function propellerOperatingPoint(thrust, rho, T_m, P, circuit = CIRCUIT, prop = propellerCoefficients(P),
  cal = continuityCalibration(P, circuit), { speed = 0.0, gear_ratio = 1.0, gear_eta = 1.0, kappa_int = 1.0 } = {}) {
  if (thrust < 0) throw new RangeError("Thrust demand must be a magnitude (>= 0).");
  const { system, motor, battery } = P;
  const D = system.propeller_diameter;
  const ct = circuit.ct_factor * prop.CT;
  const driven = thrust > 0;
  const n = driven ? propSpeed(thrust, rho, D, ct, speed, circuit.j_zero) : 0.0;
  const J = driven ? Math.max(0, speed) / (n * D) : 0.0;
  const omega = 2 * Math.PI * n;
  const Kt = torqueConstant(motor);
  let Q = prop.CQ * (1 - (circuit.cq_drop * J) / circuit.j_zero) * rho * n ** 2 * D ** 5;
  // W22: in a coaxial pair each rotor needs (kappa_int - 1) more of its ideal induced power, as torque
  const p_int = driven ? (kappa_int - 1.0) * inducedPowerIdeal(thrust, rho, D, speed) : 0.0;
  if (driven) Q += p_int / omega;
  const Qm = Q / (gear_ratio * gear_eta), omega_m = omega * gear_ratio;
  const I_m = Qm / Kt + (driven ? circuit.no_load_current : 0.0);
  if (I_m > circuit.max_current + 1e-9) {
    throw new RangeError(`Thrust ${thrust.toFixed(2)} N needs ${I_m.toFixed(1)} A, over the motor's ${circuit.max_current} A continuous rating.`);
  }
  const R = circuit.resistance * (1 + circuit.temp_coefficient * (T_m - circuit.reference_temp));
  const V_emf = omega_m * Kt;
  const shaft = Qm * omega_m;
  const q_m = driven ? cal.k_cal * (I_m ** 2 * R + circuit.no_load_current * V_emf) : 0.0;
  const q_e = cal.R_esc * I_m ** 2;
  return {
    thrust_N: thrust, rpm: 60 * n, omega, torque_Nm: Q, phase_current_A: I_m, back_emf_V: V_emf, shaft_W: shaft,
    motor_heat_W: q_m, esc_heat_W: q_e, branch_power_W: shaft + q_m + q_e, duty: (V_emf + I_m * R) / battery.voltage,
    electrical_rpm: 60 * n * gear_ratio * circuit.pole_pairs, tip_speed: Math.PI * D * n,
    advance_ratio: J, motor_rpm: 60 * n * gear_ratio, gear_loss_W: shaft - Q * omega, prop_W: Q * omega,
    interference_W: p_int,
  };
}

export function cavitationNumber(rpm, depth, sea, system) {
  const V = (Math.PI * system.propeller_diameter * rpm) / 60;
  if (V === 0) return Infinity;
  const p_v = sea.vapour_pressure_ratio * psatWater(sea.sea_temp);
  return (hydrostaticPressure(depth, sea, system) - p_v) / (0.5 * seaRho(sea) * V ** 2);
}

// W8: props within one radius of the surface: water thrust not modelled.
export const inVentilationZone = (depth, system) => depth >= 0 && depth < system.propeller_diameter / 2;

// ------------------------------------------------------------
// 5. Wet exit: evaporation (§6)
// ------------------------------------------------------------

export const lewisNumber = (system) => system.air_k / (system.air_density * system.air_cp) / D_AB_AIR;

function checkRh(rh) {
  if (rh != null && !(rh >= 0 && rh <= 1)) throw new RangeError("Relative humidity must be a fraction between 0 and 1.");
}
// Vapour partial pressure of the air: rh p_sat(T_air), or p_sat(T_dew) (§2.1)
export function vapourPressureAir(sea, system, rh = null) {
  checkRh(rh);
  return rh == null ? psatWater(sea.dew_point) : rh * psatWater(system.ambient_temp);
}
export const relativeHumidity = (sea, system, rh = null) => vapourPressureAir(sea, system, rh) / psatWater(system.ambient_temp);

export function evaporationFlux(T_s, h, sea, system, rh = null) {
  const h_m = h / (system.air_density * system.air_cp * lewisNumber(system) ** (2 / 3));
  const rv_s = (sea.vapour_pressure_ratio * psatWater(T_s)) / (R_VAPOUR * (T_s + 273.15));
  const rv_inf = vapourPressureAir(sea, system, rh) / (R_VAPOUR * (system.ambient_temp + 273.15));
  return { flux: Math.max(h_m * (rv_s - rv_inf), 0.0), h_m };
}

export function wetBulb(sea, system, rh = null) {
  let lo = 0.0, hi = system.ambient_temp;
  for (let i = 0; i < 80; i++) {
    const mid = 0.5 * (lo + hi);
    const { flux } = evaporationFlux(mid, 1.0, sea, system, rh);
    if (system.ambient_temp - mid > hfgWater(mid) * flux) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

export function wetFilmMass(part, refit, P) {
  const area = { motor: motorSurfaceArea(P.motor), sink: sinkSurfaceArea(P.heatsink) }[part];
  return refit.film_thickness * refit.film_density * area;
}

// (T_node - T_s)/R = q_out(T_s), q_out increasing: widened bracket + 52 halvings.
function surfaceTemperature(T_node, R, qOut, lo, hi) {
  const f = (T) => (T_node - T) / R - qOut(T);
  for (let i = 0; i < 100 && !(f(lo) >= 0); i++) lo -= 10.0;
  for (let i = 0; i < 100 && !(f(hi) <= 0); i++) hi += 10.0;
  for (let i = 0; i < 52; i++) {
    const mid = 0.5 * (lo + hi);
    if (f(mid) > 0) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

// Motor node -> R_seal -> can -> air, optional film (§3.4, §6.1).
function motorInAir(Tm, Ta, h, area, R_seal, film, sea, system, rh = null) {
  const G = h * area;
  if (film <= 0) {
    if (R_seal === 0) { const q = G * (Tm - Ta); return { total: q, sens: q, lat: 0.0, mdot: 0.0, Ts: Tm }; }
    const Gs = 1 / (R_seal + 1 / G);
    const q = Gs * (Tm - Ta);
    return { total: q, sens: q, lat: 0.0, mdot: 0.0, Ts: Tm - q * R_seal };
  }
  const parts = (T_s) => {
    const mdot = evaporationFlux(T_s, h, sea, system, rh).flux * area;
    return [G * (T_s - Ta), hfgWater(T_s) * mdot, mdot];
  };
  const Ts = R_seal === 0 ? Tm : surfaceTemperature(Tm, R_seal, (T) => { const p = parts(T); return p[0] + p[1]; },
    Math.min(Tm, Ta, sea.dew_point), Math.max(Tm, Ta));
  const [sens, lat, mdot] = parts(Ts);
  return { total: R_seal === 0 ? sens + lat : (Tm - Ts) / R_seal, sens, lat, mdot, Ts };
}

// ------------------------------------------------------------
// 6. Configuration bundle and medium-dependent rates
// ------------------------------------------------------------

export function makeAquaticModel({ P = dubaiParams(), refit = REFITS.filled, sea = DUBAI, circuit = CIRCUIT, control = CONTROLLERS.Continuous } = {}) {
  const prop = propellerCoefficients(P);
  const cal = continuityCalibration(P, circuit);
  return {
    P, refit, sea, circuit, control, prop, cal,
    caps: [batteryCapacitance(P.battery), escCapacitance(P.esc), motorCapacitance(P.motor) + pottingCapacitance(refit),
      sinkCapacitance(P.heatsink)],
    R_seal: sealResistance(refit, circuit),
    G_batt_air: hullConductance("air", refit, sea, P.system, P.battery),
    G_batt_water: refit.hull === "none" ? null : hullConductance("water", refit, sea, P.system, P.battery),
    film: { motor: wetFilmMass("motor", refit, P), sink: wetFilmMass("sink", refit, P) },
  };
}

// One motor's potting heat capacity [J/K], part of the motor node (W18)
export const pottingCapacitance = (refit) => (refit.potting === "none" ? 0.0 : refit.potting_mass_per_motor * refit.potting_cp);

function newKeys(medium, Tme, Tse, Ts, R_seal, sm, lm, mm, sh, lh, mh, fm, fs, Gb, Gm, extra = {}) {
  return {
    medium, motor_environment_C: Tme, sink_environment_C: Tse, motor_surface_C: Ts, seal_resistance_K_W: R_seal,
    motor_total_conductance_W_K: Gm, battery_conductance_W_K: Gb, motor_sensible_W: sm, motor_latent_W: lm,
    motor_evaporation_kg_s: mm, sink_sensible_W: sh, sink_latent_W: lh, sink_evaporation_kg_s: mh,
    motor_film_kg: fm, sink_film_kg: fs, phase_current_A: NaN, torque_Nm: NaN, back_emf_V: NaN, duty: NaN,
    cavitation_number: NaN, swim_speed_m_s: 0.0, sink_conductance_W_K: NaN, advance_ratio: NaN, motor_rpm: NaN,
    gear_loss_W: 0.0, interference_W: 0.0, ...extra,
  };
}

const films = (y) => [y.length > 8 ? y[8] : 0.0, y.length > 9 ? y[9] : 0.0];
const motorArea = (motor) => (motor.convection_model === "cylinder" ? motorSurfaceArea(motor) : motorLateralArea(motor));

// The throttle on her table whose electrical power drives her prop through
// the geared drive's direct path (W20): P(thr_eff) = P(thr) / eta_air (her
// ESC and motor efficiencies unchanged). Direct drive: unchanged. Above
// her table the thrust is not available: throws.
// W22 in air: the electrical power a rotor of a coaxial pair needs on top of her table's, for the
// same thrust: (kappa_int - 1) times its ideal induced power (hover form), through her ESC and
// motor efficiencies [W]; 0 for a single-rotor layout
export function coaxAirExtra(thrust, refit, system = makeParams().system, eff = makeParams()) {
  if (!refit?.coaxial) return 0.0;
  return ((refit.kappa_int - 1.0) * inducedPowerIdeal(thrust, system.air_density, system.propeller_diameter)) / (eff.esc.efficiency * eff.motor.efficiency);
}
// (and in a coaxial pair, plus coaxAirExtra: W22)
export function gearedAirThrottle(throttle, refit, system = makeParams().system, eff = makeParams()) {
  if (throttle === MOTORS_STOPPED || (refit.gear_eta_air >= 1.0 && !refit.coaxial)) return throttle;
  const p = propulsion(throttle, system);
  const target = (p.power + coaxAirExtra(p.thrust, refit, system, eff)) / refit.gear_eta_air;
  if (target > POWER_DATA[POWER_DATA.length - 1] + 1e-9) throw new RangeError("That thrust is beyond her motor data through the gearbox or the coaxial pair.");
  return interp(target, POWER_DATA, THROTTLE_DATA);
}
// Her throttle whose thrust the drive can still give at full power (W20, W22)
export function gearedMaxThrottle(refit, system = makeParams().system, eff = makeParams()) {
  const top = THROTTLE_DATA[THROTTLE_DATA.length - 1], pMax = POWER_DATA[POWER_DATA.length - 1];
  if (refit.gear_eta_air >= 1.0 && !refit.coaxial) return top;
  if (!refit.coaxial) return interp(pMax * refit.gear_eta_air, POWER_DATA, THROTTLE_DATA);
  const need = (thr) => { const p = propulsion(thr, system); return (p.power + coaxAirExtra(p.thrust, refit, system, eff)) / refit.gear_eta_air; };
  if (need(top) <= pMax) return top;
  let lo = THROTTLE_DATA[0], hi = top;
  for (let k = 0; k < 80; k++) { const m = 0.5 * (lo + hi); if (need(m) <= pMax) lo = m; else hi = m; }
  return lo;
}

function ratesAir(y, throttle, cfg, system, rh) {
  const { P, refit, sea, control, R_seal } = cfg;
  const { fan, heatsink } = P;
  const ctrl = refit.fans ? control : PASSIVE;
  const Ta = system.ambient_temp;
  const thrEff = gearedAirThrottle(throttle, refit, system, P);
  let r = rates(y, thrEff, ctrl, P, { ambient: Ta });
  let gearLoss = 0.0, interference = 0.0;
  if (thrEff !== throttle) {
    // her rates at the motor's real power; the thrust and rpm are the prop's
    // (the gear loss leaves at the gearbox to the air with the shaft work;
    // her motor convection is taken at the effective point: W20); a coaxial
    // pair's interference power (W22) leaves in the wake, also with the shaft work
    const p0 = propulsion(throttle, system);
    const shaftExtra = system.n_motors * (r.branch_power_W - p0.power) * P.esc.efficiency * P.motor.efficiency;
    // (split for the record only: no gearbox, all of it interference; no pair, all of it gear loss)
    interference = refit.gear_eta_air >= 1.0 ? shaftExtra : !refit.coaxial ? 0.0
      : system.n_motors * coaxAirExtra(p0.thrust, refit, system, P) * P.esc.efficiency * P.motor.efficiency;
    gearLoss = refit.gear_eta_air < 1.0 ? shaftExtra - interference : 0.0;
    r = { ...r, throttle, thrust_N: p0.thrust, rpm: p0.rpm };
  }
  const [Tb, , Tm, Th] = y;
  const [film_m, film_s] = films(y);

  const qba = refit.hull !== "none" ? cfg.G_batt_air * (Tb - Ta) : r.battery_rejection_W;
  let m = { total: r.motor_rejection_W, sens: r.motor_rejection_W, lat: 0.0, mdot: 0.0, Ts: Tm };
  if (R_seal > 0 || film_m > 0) m = motorInAir(Tm, Ta, r.motor_h_W_m2K, motorArea(P.motor), R_seal, film_m, sea, system, rh);

  let lat_h = 0.0, mdot_h = 0.0;
  if (film_s > 0) {
    const g_eff = heatsinkCooling(Ta + 1.0, Ta, r.fan_speed, system, fan, heatsink).q;
    const A = sinkSurfaceArea(heatsink);
    mdot_h = evaporationFlux(Th, g_eff / A, sea, system, rh).flux * A;
    lat_h = hfgWater(Th) * mdot_h;
  }
  const qha = r.sink_rejection_W + lat_h;
  const G_her = r.motor_conductance_W_K;
  return {
    ...r,
    battery_rejection_W: qba,
    motor_rejection_W: m.total,
    sink_rejection_W: qha,
    ambient_rejection_W: qba + system.n_motors * m.total + system.n_heatsinks * qha,
    ...newKeys("air", Ta, Ta, m.Ts, R_seal, m.sens, m.lat, m.mdot, r.sink_rejection_W, lat_h, mdot_h, film_m, film_s,
      cfg.G_batt_air, R_seal === 0 ? G_her : 1 / (R_seal + 1 / G_her)),
    gear_loss_W: gearLoss,
    interference_W: interference,
  };
}

function ratesWater(y, input, cfg) {
  const wi = typeof input === "number" ? waterInput({ thrust: input }) : waterInput(input ?? {});
  const { P, refit, sea, circuit, R_seal } = cfg;
  const { system, battery, motor, esc, heatsink } = P;
  if (refit.hull === "none") throw new Error("The open drone's battery cannot be submerged: it needs the pressure hull.");
  const [Tb, Te, Tm, Th] = y;
  const Tw = sea.sea_temp;
  const Pw = waterPropParams(P, refit);   // W21: the water props' size (her prop coefficients, cfg.prop)
  const op = propellerOperatingPoint(wi.thrust, seaRho(sea), Tm, Pw, circuit, cfg.prop, cfg.cal,
    { speed: wi.advance ?? wi.speed, gear_ratio: refit.gear_ratio, gear_eta: refit.gear_eta_water, kappa_int: refit.coaxial ? refit.kappa_int : 1.0 });
  const p = op.branch_power_W;
  const p_prop = system.n_motors * p;
  const I = p_prop / battery.voltage;
  const qb = I ** 2 * battery.resistance;
  const qeh = (Te - Th) / escContactResistance(esc);
  const qba = cfg.G_batt_water * (Tb - Tw);
  const A = motorLateralArea(motor);
  const conv = (T_s) => motorConvectionWater(op.motor_rpm, wi.thrust, T_s, sea, Pw.system, motor);   // the outrunner can turns at the motor speed (the geared drive: G x the prop's)
  const Ts = R_seal === 0 ? Tm : surfaceTemperature(Tm, R_seal, (T) => conv(T).h * A * (T - Tw), Math.min(Tm, Tw), Math.max(Tm, Tw));
  const c = conv(Ts);
  const qma = R_seal === 0 ? c.h * A * (Ts - Tw) : (Tm - Ts) / R_seal;
  const sink = sinkConvectionWater(Th, wi.speed, sea, system, heatsink);
  const qha = sink.conductance * (Th - Tw);
  const [film_m, film_s] = films(y);
  return {
    throttle: NaN, branch_power_W: p, thrust_N: wi.thrust, rpm: op.rpm, fan_speed: 0.0, cooling_power_W: 0.0,
    propulsion_power_W: p_prop, terminal_power_W: p_prop, battery_current_A: I, battery_heat_W: qb,
    esc_heat_W: op.esc_heat_W, motor_heat_W: op.motor_heat_W, shaft_power_W: system.n_motors * op.shaft_W,
    esc_to_sink_W: qeh, battery_rejection_W: qba, motor_rejection_W: qma, sink_rejection_W: qha,
    ambient_rejection_W: qba + system.n_motors * qma + system.n_heatsinks * qha,
    induced_velocity_m_s: c.induced_velocity, motor_air_velocity_m_s: c.velocity, motor_Re: c.Re_crossflow,
    motor_h_W_m2K: c.h, motor_Re_rotational: c.Re_rotational, motor_conductance_W_K: c.h * A,
    motor_correlation_in_range: c.in_range, motor_convection_model: `water:${c.mechanism}`, sink_Re: sink.Re_L,
    sink_h_W_m2K: sink.h, fin_efficiency: sink.fin_efficiency, air_mass_flow_kg_s: 0.0, air_outlet_C: NaN,
    chemical_power_W: p_prop + qb,
    ...newKeys("water", Tw, Tw, Ts, R_seal, qma, 0.0, 0.0, qha, 0.0, 0.0, film_m, film_s, cfg.G_batt_water,
      1 / (R_seal + 1 / (c.h * A)), {
        phase_current_A: op.phase_current_A, torque_Nm: op.torque_Nm, back_emf_V: op.back_emf_V, duty: op.duty,
        cavitation_number: cavitationNumber(op.rpm, wi.depth, sea, Pw.system), swim_speed_m_s: wi.speed,
        sink_conductance_W_K: sink.conductance,
        advance_ratio: op.advance_ratio, motor_rpm: op.motor_rpm, gear_loss_W: system.n_motors * op.gear_loss_W,
        interference_W: system.n_motors * op.interference_W,
      }),
  };
}

// Floating, props clear: motors off and in the air, hull and end-cap sinks wet (§5.2, §5.5).
function ratesSurface(y, cfg, system, rh) {
  const { P, refit, sea, R_seal } = cfg;
  const { motor, esc, heatsink } = P;
  if (refit.hull === "none") throw new Error("The open drone's battery cannot be submerged: it needs the pressure hull.");
  const [Tb, Te, Tm, Th] = y;
  const Ta = system.ambient_temp, Tw = sea.sea_temp;
  const [film_m, film_s] = films(y);
  const c = rotatingMotorConvection(0.0, 0.0, system, motor);
  const m = motorInAir(Tm, Ta, c.h, c.area, R_seal, film_m, sea, system, rh);
  const sink = sinkConvectionWater(Th, 0.0, sea, system, heatsink);
  const qha = sink.conductance * (Th - Tw);
  const qeh = (Te - Th) / escContactResistance(esc);
  const qba = cfg.G_batt_water * (Tb - Tw);
  return {
    throttle: NaN, branch_power_W: 0.0, thrust_N: 0.0, rpm: 0.0, fan_speed: 0.0, cooling_power_W: 0.0,
    propulsion_power_W: 0.0, terminal_power_W: 0.0, battery_current_A: 0.0, battery_heat_W: 0.0, esc_heat_W: 0.0,
    motor_heat_W: 0.0, shaft_power_W: 0.0, esc_to_sink_W: qeh, battery_rejection_W: qba, motor_rejection_W: m.total,
    sink_rejection_W: qha, ambient_rejection_W: qba + system.n_motors * m.total + system.n_heatsinks * qha,
    induced_velocity_m_s: 0.0, motor_air_velocity_m_s: 0.0, motor_Re: 0.0, motor_h_W_m2K: c.h, motor_Re_rotational: 0.0,
    motor_conductance_W_K: c.conductance, motor_correlation_in_range: false, motor_convection_model: "air:natural",
    sink_Re: 0.0, sink_h_W_m2K: sink.h, fin_efficiency: sink.fin_efficiency, air_mass_flow_kg_s: 0.0, air_outlet_C: NaN,
    chemical_power_W: 0.0,
    ...newKeys("surface", Ta, Tw, m.Ts, R_seal, m.sens, m.lat, m.mdot, qha, 0.0, 0.0, film_m, film_s, cfg.G_batt_water,
      R_seal === 0 ? c.conductance : 1 / (R_seal + 1 / c.conductance), { sink_conductance_W_K: sink.conductance }),
  };
}

// (the medium's own input, air_temp, rh, pump) from a step's input
function splitInput(medium, input) {
  if (medium === "air") {
    if (typeof input === "number") return [input, null, null, 0.0];
    if (input == null || typeof input !== "object" || !("throttle" in input)) {
      throw new Error("An air step needs a throttle, MOTORS_STOPPED or an airInput.");
    }
    return [input.throttle, input.air_temp ?? null, input.rh ?? null, input.pump ?? 0.0];
  }
  if (medium === "water") {
    const wi = typeof input === "number" ? waterInput({ thrust: input }) : waterInput(input ?? {});
    return [wi, null, null, wi.pump];
  }
  if (medium === "surface") {
    if (input != null && typeof input === "object") return [null, input.air_temp ?? null, input.rh ?? null, input.pump ?? 0.0];
    return [null, null, null, 0.0];
  }
  throw new Error(`Unknown medium: ${medium}`);
}

// The air conditions replace the ambient and the dew point for this call
// (W3); the ballast pump draws refit.pump_power x pump from the battery and,
// sitting in the flooded tank outside the hull, rejects it all to the sea
// (W17): it raises the current and the pack's I^2 R, and no node is heated.
export function ratesHybrid(y, medium, input, cfg) {
  const [core, air_temp, rh, pump] = splitInput(medium, input);
  checkRh(rh);
  if (!(pump >= 0 && pump <= 1)) throw new RangeError("The pump's running fraction must be between 0 and 1.");
  if (pump > 0 && !cfg.refit.ballast) throw new Error("This refit has no ballast pump (R4).");
  const system = air_temp == null ? cfg.P.system : { ...cfg.P.system, ambient_temp: air_temp };
  let r;
  if (medium === "air") r = ratesAir(y, core, cfg, system, rh);
  else if (medium === "water") r = ratesWater(y, core, cfg);
  else r = ratesSurface(y, cfg, system, rh);
  const p_pump = pump > 0 ? cfg.refit.pump_power * pump : 0.0;
  if (p_pump > 0) {
    const battery = cfg.P.battery;
    r.terminal_power_W = r.terminal_power_W + p_pump;
    const I = r.terminal_power_W / battery.voltage;
    r.battery_current_A = I;
    r.battery_heat_W = I ** 2 * battery.resistance;
    r.chemical_power_W = r.terminal_power_W + r.battery_heat_W;
    r.ambient_rejection_W = r.ambient_rejection_W + p_pump;
  }
  r.pump_power_W = p_pump;
  r.air_relative_humidity = medium === "water" ? NaN : relativeHumidity(cfg.sea, system, rh);
  return r;
}

export function derivativeHybrid(y, medium, input, cfg) {
  const r = ratesHybrid(y, medium, input, cfg);
  const c = cfg.caps;
  return [
    (r.battery_heat_W - r.battery_rejection_W) / c[0],
    (r.esc_heat_W - r.esc_to_sink_W) / c[1],
    (r.motor_heat_W - r.motor_rejection_W) / c[2],
    (r.esc_to_sink_W - r.sink_rejection_W) / c[3],
    r.chemical_power_W,
    r.shaft_power_W,
    r.cooling_power_W,
    r.ambient_rejection_W,
    -r.motor_evaporation_kg_s,
    -r.sink_evaporation_kg_s,
  ];
}

// ------------------------------------------------------------
// 7. Stepping: medium changes, films, RK4
// ------------------------------------------------------------

export const SUBMERGED = Object.freeze({ air: [], surface: ["sink"], water: ["motor", "sink"] });

// A part leaving the water carries a fresh film (W16); going under clears it.
export function applyTransition(y, oldMedium, newMedium, cfg) {
  const out = y.slice();
  while (out.length < 10) out.push(0);
  for (const [i, part] of [[8, "motor"], [9, "sink"]]) {
    const was = oldMedium != null && SUBMERGED[oldMedium].includes(part);
    const now = SUBMERGED[newMedium].includes(part);
    if (was && !now) out[i] = cfg.film[part];
    else if (now) out[i] = 0.0;
  }
  return out;
}

export function initialHybridState(cfg, initial = null, medium = "air") {
  const T0 = initial ?? Array(4).fill(cfg.P.system.initial_temp);
  return { t: 0, medium, y: [...T0, 0, 0, 0, 0, 0, 0], T0: T0.slice() };
}

function rk4(y, dt, medium, input, cfg) {
  const f = (yy) => derivativeHybrid(yy, medium, input, cfg);
  const k1 = f(y);
  const k2 = f(y.map((v, i) => v + 0.5 * dt * k1[i]));
  const k3 = f(y.map((v, i) => v + 0.5 * dt * k2[i]));
  const k4 = f(y.map((v, i) => v + dt * k3[i]));
  return y.map((v, i) => v + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
}

// One RK4 step with inputs held constant. A film that would cross zero
// inside the step is an event: the step is split where that film reaches
// zero (located on the RK4 sub-step itself by Illinois regula falsi, to
// 1e-12 kg), the film set to exactly 0 and evaporation stops, as in the
// Python solver's terminal event. (A linear guess alone left up to a few
// mg of film unevaporated, its latent heat uncounted: ~5 J of rejected
// heat per wet exit, 1e-4 of the total.)
function filmZero(y, y1, i, dt, medium, input, cfg) {
  let a = 0, fa = y[i], b = 1, fb = y1[i], side = 0, s = fa / (fa - fb), ym = null;
  for (let k = 0; k < 40; k++) {
    s = (a * fb - b * fa) / (fb - fa);
    ym = rk4(y, s * dt, medium, input, cfg);
    const fs = ym[i];
    if (Math.abs(fs) <= 1e-12 || b - a <= 1e-12) break;
    if (fs > 0) { a = s; fa = fs; if (side === 1) fb /= 2; side = 1; }
    else { b = s; fb = fs; if (side === -1) fa /= 2; side = -1; }
  }
  return { s, ym };
}

function advance(y, dt, medium, input, cfg, depth = 0) {
  const y1 = rk4(y, dt, medium, input, cfg);
  let s = 1, first = -1;
  for (const i of [8, 9]) {
    if (y[i] > 0 && y1[i] < 0) {
      const si = y[i] / (y[i] - y1[i]);
      if (si < s) { s = si; first = i; }
    }
  }
  if (first < 0 || depth > 4) {
    for (const i of [8, 9]) if (y1[i] < 0) y1[i] = 0.0;
    return y1;
  }
  const z = filmZero(y, y1, first, dt, medium, input, cfg);
  s = z.s;
  const ym = z.ym;
  ym[first] = 0.0;                                   // the event: this film is gone
  for (const i of [8, 9]) if (ym[i] < 0) ym[i] = 0.0;
  return advance(ym, (1 - s) * dt, medium, input, cfg, depth + 1);
}

// The game's per-frame call. `medium` is where the drone is now; a
// change from state.medium applies the film rules first.
export function stepHybrid(state, input, dt, medium, cfg) {
  if (!MEDIA.includes(medium)) throw new Error(`Unknown medium: ${medium}`);
  let y = state.y;
  if (medium !== state.medium) y = applyTransition(y, state.medium, medium, cfg);
  return { ...state, t: state.t + dt, medium, y: advance(y, dt, medium, input, cfg) };
}

export function storedThermal(y, cfg, T0) {
  const n = [1, cfg.P.system.n_escs, cfg.P.system.n_motors, cfg.P.system.n_heatsinks];
  let s = 0;
  for (let i = 0; i < 4; i++) s += cfg.caps[i] * n[i] * (y[i] - T0[i]);
  return s;
}

// depleted - (shaft + cooling + rejected incl. latent) - stored
export const energyResidual = (y, cfg, T0) => y[4] - (y[5] + y[6] + y[7]) - storedThermal(y, cfg, T0);
export const stateOfCharge = (y, cfg) => cfg.P.battery.initial_soc - y[4] / batteryEnergyJ(cfg.P.battery);

// segments: [phase, medium, seconds, input] (or [medium, seconds, input]).
// Fixed-step RK4; a row each outputStep, and at each segment start the
// state after the medium change (as simulate_hybrid records it).
export function simulateHybrid(segments, cfg, { dt = 0.1, outputStep = 1.0, initial = null } = {}) {
  let state = initialHybridState(cfg, initial, null);
  const T0 = state.T0;
  const rows = [];
  const every = Math.round(outputStep / dt);
  let t = 0;
  const record = (medium, input) => {
    const r = ratesHybrid(state.y, medium, input, cfg);
    rows.push({ t: Math.round(t / dt) * dt, medium, y: state.y.slice(), residual: energyResidual(state.y, cfg, T0), rates: r });
  };
  for (const seg of segments) {
    const [, medium, duration, input] = seg.length === 4 ? seg : [seg[0], seg[0], seg[1], seg[2]];
    state = { ...state, medium, y: applyTransition(state.y, state.medium, medium, cfg) };
    if (rows.length) rows.pop();
    record(medium, input);
    const steps = Math.round(duration / dt);
    for (let k = 1; k <= steps; k++) {
      state = { ...state, y: advance(state.y, dt, medium, input, cfg) };
      t += dt;
      if (k % every === 0) record(medium, input);
    }
  }
  return rows;
}

// ------------------------------------------------------------
// 8. Steady state under water (RC-4)
// ------------------------------------------------------------

function bisectIncreasing(f, lo, hi, n = 100) {
  for (let i = 0; i < n; i++) {
    const mid = 0.5 * (lo + hi);
    if (f(mid) > 0) hi = mid;
    else lo = mid;
  }
  return 0.5 * (lo + hi);
}

export function steadyWater(input, cfg) {
  const wi = typeof input === "number" ? waterInput({ thrust: input }) : waterInput(input);
  const { P, sea } = cfg;
  const Tw = sea.sea_temp;
  const base = [Tw, Tw, Tw, Tw, 0, 0, 0, 0, 0, 0];
  const at = (Tm) => { const y = base.slice(); y[2] = Tm; return ratesHybrid(y, "water", wi, cfg); };
  const Tm = bisectIncreasing((T) => { const r = at(T); return r.motor_rejection_W - r.motor_heat_W; }, Tw - 1.0, Tw + 400.0);
  const op = propellerOperatingPoint(wi.thrust, seaRho(sea), Tm, waterPropParams(P, cfg.refit), cfg.circuit, cfg.prop, cfg.cal,
    { speed: wi.advance ?? wi.speed, gear_ratio: cfg.refit.gear_ratio, gear_eta: cfg.refit.gear_eta_water, kappa_int: cfg.refit.coaxial ? cfg.refit.kappa_int : 1.0 });
  const q_e = op.esc_heat_W;
  const Th = bisectIncreasing((T) => sinkConvectionWater(T, wi.speed, sea, P.system, P.heatsink).conductance * (T - Tw) - q_e, Tw, Tw + 400.0);
  const r = at(Tm);
  return {
    motor_C: Tm, sink_C: Th, esc_C: Th + q_e * escContactResistance(P.esc), op, motor_h: r.motor_h_W_m2K,
    motor_G: r.motor_total_conductance_W_K, sink_G: sinkConvectionWater(Th, wi.speed, sea, P.system, P.heatsink).conductance,
    total_power_W: P.system.n_motors * op.branch_power_W,
  };
}

// ------------------------------------------------------------
// 9. Mass, buoyancy, hydrostatics, drag, entry and exit (§5)
// ------------------------------------------------------------

export function refitMass(refit, P = makeParams(), water = 0.0) {
  const { system, fan } = P;
  let m = aircraftMass(P, refit.pod);
  if (!refit.fans) m -= system.n_fans * fan.mass;
  if (refit.potting !== "none") m += system.n_motors * refit.potting_mass_per_motor;
  if (refit.hull !== "none") {
    const tube = { acrylic: refit.hull_tube_mass_acrylic, aluminium: refit.hull_tube_mass_aluminium }[refit.hull];
    m += tube + 2 * refit.flange_mass + refit.end_cap_mass + refit.penetrator_mass;
  }
  if (refit.ballast) m += refit.ballast_mass;
  m += system.n_motors * ((refit.gearbox_mass ?? 0) + (refit.servo_mass ?? 0));   // R5b (W20)
  return m + water;
}

export function outsideSolidsVolume(refit, P = makeParams()) {
  const { system, heatsink } = P;
  let v = system.frame_mass / 1550.0 + (system.n_motors * 0.150) / 6000.0 + (system.n_motors * system.propeller_mass) / 1500.0 +
    (system.n_heatsinks * sinkMass(heatsink)) / 2700.0 + system.wiring_mass / 3000.0 + system.mounting_mass / 2000.0;
  if (refit.ballast) v += refit.ballast_mass / 2000.0;
  // R5b (W20): flooded gearbox (4000 kg/m^3) and sealed servo (1800 kg/m^3), estimates
  v += system.n_motors * ((refit.gearbox_mass ?? 0) / 4000.0 + (refit.servo_mass ?? 0) / 1800.0);
  return v;
}

export const hullVolume = (refit) =>
  refit.hull === "none" ? 0.0 : (Math.PI / 4) * refit.hull_od ** 2 * (refit.hull_length + 2 * refit.flange_length);
export const hullInternalVolume = (refit) => (Math.PI / 4) * refit.hull_id ** 2 * refit.hull_length;

export function displacedVolume(refit, fill = 0.5, P = makeParams()) {
  if (refit.hull === "none") throw new Error("Displacement is only budgeted for the hulled refit (§5.2).");
  if (!(fill >= 0 && fill <= 1)) throw new RangeError("Tank fill must be between 0 and 1.");
  let v = outsideSolidsVolume(refit, P) + hullVolume(refit);
  if (refit.pod) v += refit.pod_volume;
  if (refit.ballast) v -= (fill - 0.5) * refit.tank_volume;
  return v;
}

// Upward buoyancy minus weight [N] (W9); positive rises.
export const netBuoyancy = (refit, fill = 0.5, sea = DUBAI, P = makeParams(), water = 0.0) =>
  (seaRho(sea) * displacedVolume(refit, fill, P) - refitMass(refit, P, water)) * P.system.gravity;

export const dragForce = (speed, sea = DUBAI, CdA = 0.05) => 0.5 * seaRho(sea) * CdA * speed ** 2;   // W10
export const terminalSpeed = (netForce, sea = DUBAI, CdA = 0.10) => Math.sqrt((2 * Math.abs(netForce)) / (seaRho(sea) * CdA));
export const addedMass = (refit, sea = DUBAI, Ca = 0.5, P = makeParams()) => Ca * seaRho(sea) * displacedVolume(refit, 0.5, P); // W11
// All motors flat out, thrust along the motion (§5.4, W19): where n T_max(V)
// meets the drag 1/2 rho CdA V^2 (CdA 0.05: a level body; the game's swim
// pitches the props flat on, 0.10, SW2).
export function maxSwimSpeed(sea = DUBAI, P = makeParams(), CdA = 0.05, circuit = CIRCUIT, refit = null) {
  const rho = seaRho(sea);
  let lo = 0, hi = 10;
  for (let k = 0; k < 80; k++) {
    const v = 0.5 * (lo + hi);
    if (P.system.n_motors * maxWaterThrust(P, circuit, { speed: v, refit, sea }) >= 0.5 * rho * CdA * v * v) lo = v; else hi = v;
  }
  return lo;
}

// Neutrally buoyant level swim: thrust per motor = drag / n (§4.3).
export const swim = (speed, depth = 0.2, sea = DUBAI, P = makeParams(), CdA = 0.05) =>
  waterInput({ thrust: dragForce(speed, sea, CdA) / P.system.n_motors, speed, depth });

export function entryImpact(speed, radius, mass, sea = DUBAI, system = makeParams().system) {
  const m_a = (4.0 / 3.0) * seaRho(sea) * radius ** 3;
  const F = (m_a * speed ** 2) / radius;
  return { force: F, g: F / (mass * system.gravity) };
}

export function hoverThrottle(mass, system = makeParams().system) {
  const kgf = (mass * system.gravity) / system.n_motors / system.newtons_per_kgf;
  if (!(kgf >= THRUST_DATA[0] && kgf <= THRUST_DATA[THRUST_DATA.length - 1])) {
    throw new RangeError("Required hover thrust is outside the manufacturer data range.");
  }
  return interp(kgf, THRUST_DATA, THROTTLE_DATA);
}

// Maximum published static thrust over weight (through the geared drive's direct path, W20)
export const thrustToWeight = (mass, system = makeParams().system, refit = null) =>
  (system.n_motors * (refit ? interp(gearedMaxThrottle(refit, system), THROTTLE_DATA, THRUST_DATA) : THRUST_DATA[THRUST_DATA.length - 1])
    * system.newtons_per_kgf) / (mass * system.gravity);

export function spinUpTorque(rpm, sea = DUBAI, P = makeParams()) {
  const Q = propellerCoefficients(P).CQ * seaRho(sea) * (rpm / 60) ** 2 * P.system.propeller_diameter ** 5;
  return { torque: Q, current: Q / torqueConstant(P.motor) };
}

export const boyleVolume = (volume, depth, sea = DUBAI, system = makeParams().system) =>
  (volume * sea.p_atm) / hydrostaticPressure(depth, sea, system);

export { makeControl };
