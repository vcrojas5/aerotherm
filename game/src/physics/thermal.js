// ============================================================
// AeroTherm game: transient thermodynamic model
//
// A faithful JavaScript port of model.py (Victoria Rojas,
// AME 310, Fall 2026), so the game can step the physics live at
// 60 frames per second in the browser. model.py stays the
// validated reference: test/parity.test.js runs this port and
// the Python solver on the same cases and requires agreement.
//
// State vector (identical to model.simulate):
//   y[0] battery temperature      [deg C]
//   y[1] ESC temperature          [deg C]
//   y[2] motor temperature        [deg C]
//   y[3] heat sink temperature    [deg C]
//   y[4] battery energy depleted  [J]
//   y[5] shaft work               [J]
//   y[6] cooling energy           [J]
//   y[7] heat rejected to ambient [J]
//
// The two game-only inputs are passed explicitly in `env` and
// default to the Python behaviour:
//   env.ambient    ambient temperature (default system.ambient_temp)
//   env.fanHealth  fraction of fan speed physically available
//                  (default 1). A damaged fan is a fan that
//                  cannot reach its commanded speed, the same
//                  representation used in investigation I7.
// ============================================================

import {
  THROTTLE_DATA, POWER_DATA, THRUST_DATA, RPM_DATA,
  propellerDiskArea, batteryEnergyJ, batteryCapacitance, batterySurfaceArea,
  motorCapacitance, motorSurfaceArea, escCapacitance, escContactResistance,
  fanInstalledMaxFlow, sinkCapacitance, sinkSurfaceArea, sinkFinSpacing,
  sinkFlowArea, sinkHydraulicDiameter,
} from "./params.js";

// numpy.interp equivalent for increasing xp (clamps at the ends).
export function interp(x, xp, fp) {
  if (x <= xp[0]) return fp[0];
  const n = xp.length;
  if (x >= xp[n - 1]) return fp[n - 1];
  let i = 1;
  while (x > xp[i]) i++;
  const t = (x - xp[i - 1]) / (xp[i] - xp[i - 1]);
  return fp[i - 1] + t * (fp[i] - fp[i - 1]);
}

// ------------------------------------------------------------
// 1. Cooling control strategies (CoolingControl in model.py)
// ------------------------------------------------------------

export function makeControl({ mode = "constant", speed = 1.0, start_temp = 45.0, full_temp = 70.0 } = {}) {
  return { mode, speed, start_temp, full_temp };
}

// Named presets, copied from live_engine.FlightTest.controllers.
export const CONTROLLERS = {
  Passive: makeControl({ mode: "passive", speed: 0.0 }),
  Continuous: makeControl({ mode: "constant", speed: 1.0 }),
  Adaptive: makeControl({ mode: "adaptive", speed: 1.0, start_temp: 45.0, full_temp: 70.0 }),
  Optimized: makeControl({ mode: "adaptive", speed: 0.5, start_temp: 55.0, full_temp: 80.0 }),
};

// ------------------------------------------------------------
// 2. Propulsion performance (S1), no extrapolation permitted
// ------------------------------------------------------------

// MOTORS_STOPPED (throttle exactly 0) is a game-only state for a drone
// parked on a pad: zero electrical power, thrust and speed. With these
// zeros the same equations reduce to natural convection only (the
// rotating-motor correlation gives Nu = 0, so h falls back to
// h_natural). Any other throttle outside the data still throws.
export const MOTORS_STOPPED = 0;

export function propulsion(throttle, system) {
  if (throttle === MOTORS_STOPPED) return { power: 0, thrust: 0, rpm: 0 };
  if (!(throttle >= THROTTLE_DATA[0] && throttle <= THROTTLE_DATA[THROTTLE_DATA.length - 1])) {
    throw new RangeError("Throttle outside published data range.");
  }
  return {
    power: interp(throttle, THROTTLE_DATA, POWER_DATA),
    thrust: interp(throttle, THROTTLE_DATA, THRUST_DATA) * system.newtons_per_kgf,
    rpm: interp(throttle, THROTTLE_DATA, RPM_DATA),
  };
}

// Inverse of the published thrust curve: throttle needed for a
// thrust per motor [N]. Returns NaN outside the data range so the
// caller must decide how to handle it (the game clamps and flags).
export function throttleForThrust(thrustN, system) {
  const kgf = thrustN / system.newtons_per_kgf;
  if (kgf < THRUST_DATA[0] || kgf > THRUST_DATA[THRUST_DATA.length - 1]) return NaN;
  return interp(kgf, THRUST_DATA, THROTTLE_DATA);
}

// ------------------------------------------------------------
// 3. Fan speed controller
// ------------------------------------------------------------

export function fanSpeed(T_esc, control) {
  if (!(control.speed >= 0 && control.speed <= 1)) {
    throw new RangeError("Fan speed must be a fraction between 0 and 1.");
  }
  if (control.mode === "passive") return 0.0;
  if (control.mode === "constant") return control.speed;
  if (control.mode === "adaptive") {
    if (control.full_temp <= control.start_temp) throw new RangeError("Invalid adaptive temperature range.");
    const x = (T_esc - control.start_temp) / (control.full_temp - control.start_temp);
    return Math.min(1, Math.max(0, x)) * control.speed;
  }
  throw new Error("Unknown cooling mode.");
}

// ------------------------------------------------------------
// 4. Motor convection: momentum theory (S16) + correlations
// ------------------------------------------------------------

function inducedVelocity(thrust, system) {
  return Math.sqrt(thrust / (2 * system.air_density * propellerDiskArea(system)));
}

// Churchill-Bernstein cylinder in crossflow (S15)
export function cylinderMotorConvection(thrust, system, motor) {
  const vi = inducedVelocity(thrust, system);
  const v = motor.local_airflow_factor * vi;
  const re = (system.air_density * v * motor.diameter) / system.air_mu;
  const pr = system.air_prandtl;
  const nu =
    0.3 +
    ((0.62 * Math.sqrt(re) * pr ** (1 / 3)) / (1 + (0.4 / pr) ** (2 / 3)) ** 0.25) *
      (1 + (re / 282000) ** (5 / 8)) ** (4 / 5);
  const h = v > 0 ? Math.max(motor.h_natural, (nu * system.air_k) / motor.diameter) : motor.h_natural;
  return { vi, v, re, h };
}

// Saemi, Whitson and Benedict (2024), Eq. 24 (S19)
export function rotatingMotorConvection(thrust, rpm, system, motor) {
  const D = motor.diameter;
  const L = motor.height;
  const vi = inducedVelocity(thrust, system);
  const v = motor.local_airflow_factor * vi;
  const omega = (2.0 * Math.PI * rpm) / 60.0;
  const AR = D / L;
  const Re_axial = (system.air_density * v * D) / system.air_mu;
  const Re_rotational = (system.air_density * omega * D ** 2) / (4.0 * system.air_mu);
  const Nu = 0.01 * AR ** 1.56 * Re_rotational ** 0.66 * Re_axial ** 0.39;
  const h = Math.max((Nu * system.air_k) / D, motor.h_natural);
  const area = Math.PI * D * L;
  return {
    induced_velocity: vi,
    local_velocity: v,
    Re_axial,
    Re_rotational,
    aspect_ratio: AR,
    h,
    area,
    conductance: h * area,
    within_range: AR >= 0.9 && AR <= 1.5 && Re_axial >= 20000 && Re_axial <= 40000 &&
      Re_rotational >= 10000 && Re_rotational <= 20000,
  };
}

// ------------------------------------------------------------
// 5. Heat sink + steady-flow (SSSF) airflow model (S17)
// ------------------------------------------------------------

// Channel Reynolds number between the fins at a given fan speed (the
// same expression heatsinkCooling checks against the laminar limit).
export function channelReynolds(speed, system, fan, heatsink) {
  const mdot = system.air_density * fanInstalledMaxFlow(fan) * speed;
  const velocity = mdot / (system.air_density * sinkFlowArea(heatsink));
  return (system.air_density * velocity * sinkHydraulicDiameter(heatsink)) / system.air_mu;
}

export function heatsinkCooling(T_h, T_air, speed, system, fan, heatsink) {
  const mdot = system.air_density * fanInstalledMaxFlow(fan) * speed;
  const g_nat = heatsink.h_natural * sinkSurfaceArea(heatsink);

  if (mdot <= 0) {
    return { q: g_nat * (T_h - T_air), mdot: 0.0, T_out: NaN, re: 0.0, h: 0.0, eta_fin: 1.0 };
  }

  const spacing = sinkFinSpacing(heatsink);
  const Dh = sinkHydraulicDiameter(heatsink);
  const velocity = mdot / (system.air_density * sinkFlowArea(heatsink));
  const re = (system.air_density * velocity * Dh) / system.air_mu;
  if (re >= 2300) throw new RangeError("Heat sink channel Reynolds number exceeds laminar model range.");

  const a = Math.min(spacing, heatsink.fin_height) / Math.max(spacing, heatsink.fin_height);
  const nu = 7.541 * (1 - 2.61 * a + 4.97 * a ** 2 - 5.119 * a ** 3 + 2.702 * a ** 4 - 0.548 * a ** 5);
  const h = (nu * system.air_k) / Dh;

  const z = Math.sqrt((2 * h) / (heatsink.conductivity * heatsink.fin_thickness)) * heatsink.fin_height;
  const eta_fin = z > 0 ? Math.tanh(z) / z : 1.0;

  const A_base = (heatsink.n_fins - 1) * spacing * heatsink.length;
  const A_fins = 2 * (heatsink.n_fins - 1) * heatsink.fin_height * heatsink.length;
  const UA = h * (A_base + eta_fin * A_fins);

  const C_air = mdot * system.air_cp;
  const effectiveness = -Math.expm1(-UA / C_air);
  const g_forced = effectiveness * C_air;
  const q_forced = g_forced * (T_h - T_air);
  const q_total = Math.max(g_nat, g_forced) * (T_h - T_air);
  const T_out = T_air + q_forced / C_air;

  return { q: q_total, mdot, T_out, re, h, eta_fin };
}

// ------------------------------------------------------------
// 6. Instantaneous electrical and thermal rates (rates in model.py)
// ------------------------------------------------------------

export function rates(y, throttle, control, P, env = {}) {
  const { system, battery, motor, esc, fan, heatsink } = P;
  const [Tb, Te, Tm, Th] = y;
  const Ta = env.ambient ?? system.ambient_temp;
  const fanHealth = env.fanHealth ?? 1.0;

  const { power: p, thrust, rpm } = propulsion(throttle, system);

  // Commanded speed, limited by what a damaged fan can deliver.
  const s = fanSpeed(Te, control) * fanHealth;

  // Cubic fan-law power (S18) through the DC-DC converter
  const p_fan = system.n_fans * fan.rated_power * s ** 3;
  const p_cooling = p_fan / fan.converter_efficiency;

  const p_prop = system.n_motors * p;
  const p_terminal = p_prop + p_cooling;
  const I = p_terminal / battery.voltage;

  const qb = I ** 2 * battery.resistance;             // battery I^2 R
  const qe = p * (1 - esc.efficiency);                // per ESC
  const qm = p * esc.efficiency * (1 - motor.efficiency); // per motor
  const shaft = system.n_motors * p * esc.efficiency * motor.efficiency;

  const qeh = (Te - Th) / escContactResistance(esc);  // ESC -> sink
  const qba = battery.h_natural * batterySurfaceArea(battery) * (Tb - Ta);

  let vi, v, rem, re_rot, hm, G_motor, motor_area, correlation_valid;
  if (motor.convection_model === "rotating") {
    const c = rotatingMotorConvection(thrust, rpm, system, motor);
    vi = c.induced_velocity; v = c.local_velocity; rem = c.Re_axial; re_rot = c.Re_rotational;
    hm = c.h; G_motor = c.conductance; motor_area = c.area; correlation_valid = c.within_range;
  } else if (motor.convection_model === "cylinder") {
    const c = cylinderMotorConvection(thrust, system, motor);
    vi = c.vi; v = c.v; rem = c.re; hm = c.h;
    re_rot = (system.air_density * ((2.0 * Math.PI * rpm) / 60.0) * motor.diameter ** 2) / (4.0 * system.air_mu);
    motor_area = motorSurfaceArea(motor);
    G_motor = hm * motor_area;
    correlation_valid = null;
  } else {
    throw new Error("Unknown motor convection model.");
  }
  const qma = G_motor * (Tm - Ta);

  const sink = heatsinkCooling(Th, Ta, s, system, fan, heatsink);
  const q_ambient = qba + system.n_motors * qma + system.n_heatsinks * sink.q;

  return {
    throttle,
    branch_power_W: p,
    thrust_N: thrust,
    rpm,
    fan_speed: s,
    cooling_power_W: p_cooling,
    propulsion_power_W: p_prop,
    terminal_power_W: p_terminal,
    battery_current_A: I,
    battery_heat_W: qb,
    esc_heat_W: qe,
    motor_heat_W: qm,
    shaft_power_W: shaft,
    esc_to_sink_W: qeh,
    battery_rejection_W: qba,
    motor_rejection_W: qma,
    sink_rejection_W: sink.q,
    ambient_rejection_W: q_ambient,
    induced_velocity_m_s: vi,
    motor_air_velocity_m_s: v,
    motor_Re: rem,
    motor_h_W_m2K: hm,
    motor_Re_rotational: re_rot,
    motor_conductance_W_K: G_motor,
    motor_correlation_in_range: correlation_valid,
    sink_Re: sink.re,
    sink_h_W_m2K: sink.h,
    fin_efficiency: sink.eta_fin,
    air_mass_flow_kg_s: sink.mdot,
    air_outlet_C: sink.T_out,
    chemical_power_W: p_terminal + qb,
  };
}

// ------------------------------------------------------------
// 7. Governing ODEs and fixed-step RK4 integrator
// ------------------------------------------------------------

export function capacitances(P) {
  return [
    batteryCapacitance(P.battery),
    escCapacitance(P.esc),
    motorCapacitance(P.motor),
    sinkCapacitance(P.heatsink),
  ];
}

// dy/dt for the 8-element state (same equations as simulate.rhs)
export function derivative(y, throttle, control, P, env, caps = capacitances(P)) {
  const r = rates(y, throttle, control, P, env);
  return [
    (r.battery_heat_W - r.battery_rejection_W) / caps[0], // m_b c_b dTb/dt
    (r.esc_heat_W - r.esc_to_sink_W) / caps[1],           // m_e c_e dTe/dt
    (r.motor_heat_W - r.motor_rejection_W) / caps[2],     // m_m c_m dTm/dt
    (r.esc_to_sink_W - r.sink_rejection_W) / caps[3],     // m_h c_h dTh/dt
    r.chemical_power_W,
    r.shaft_power_W,
    r.cooling_power_W,
    r.ambient_rejection_W,
  ];
}

// Classical 4th-order Runge-Kutta step with inputs held constant
// over the step (the game updates throttle once per step, exactly
// like the piecewise-constant phases in simulate()).
export function rk4Step(y, dt, throttle, control, P, env = {}, caps = capacitances(P)) {
  const f = (yy) => derivative(yy, throttle, control, P, env, caps);
  const k1 = f(y);
  const k2 = f(y.map((v, i) => v + 0.5 * dt * k1[i]));
  const k3 = f(y.map((v, i) => v + 0.5 * dt * k2[i]));
  const k4 = f(y.map((v, i) => v + dt * k3[i]));
  return y.map((v, i) => v + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
}

export function initialState(P, T0 = P.system.initial_temp) {
  return [T0, T0, T0, T0, 0, 0, 0, 0];
}

// Total stored thermal energy relative to T0 [J] (as in simulate)
export function storedThermal(y, P, T0, caps = capacitances(P)) {
  const n = [1, P.system.n_escs, P.system.n_motors, P.system.n_heatsinks];
  let s = 0;
  for (let i = 0; i < 4; i++) s += caps[i] * n[i] * (y[i] - T0);
  return s;
}

// First Law residual: depleted = shaft + cooling + rejected + stored
export function energyResidual(y, P, T0, caps) {
  return y[4] - (y[5] + y[6] + y[7]) - storedThermal(y, P, T0, caps);
}

export const stateOfCharge = (y, P) => P.battery.initial_soc - y[4] / batteryEnergyJ(P.battery);

// Integrate a (phase, duration, throttle) profile with fixed-step
// RK4. Used by the parity tests and by the AI rivals' planners.
export function simulateProfile(profile, control, P, { dt = 0.1, outputStep = 1.0, env = {} } = {}) {
  const caps = capacitances(P);
  const T0 = P.system.initial_temp;
  let y = initialState(P, T0);
  let t = 0;
  const rows = [{ t, y: y.slice() }];
  const every = Math.round(outputStep / dt);
  for (const [, duration, throttle] of profile) {
    const steps = Math.round(duration / dt);
    for (let k = 1; k <= steps; k++) {
      y = rk4Step(y, dt, throttle, control, P, env, caps);
      t += dt;
      if (k % every === 0) rows.push({ t: Math.round(t / dt) * dt, y: y.slice() });
    }
  }
  return rows;
}
