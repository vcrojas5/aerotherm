// ============================================================
// Murre Sprint: the sea trial the professor asked for (12/3): "set two
// or three drones to compete, the bird as the baseline: which artificial
// drone gets closer to the bird?" A straight 50 m swim, 2 m down, in the
// level's reference sea (docs/aquatic_model.md §2: 33 °C, 40 g/kg),
// against a thick-billed murre swimming its measured 1.6 m/s.
//
// Pure model, no DOM (src/ui/murreRace.js plays it). Every number is the
// validated model's:
//   motion   physics/swim.js (W9-W11, W19, SW1-SW7), unchanged: the same
//            point mass, drag, added mass, autopilot and attitude as the
//            Atlantis dive; the thrust limit is maxWaterThrust (30 A or
//            the supply voltage, the props' advance ratio W19)
//   heat     physics/aquatic.js stepHybrid in "water" every THERMAL_DT,
//            the inputs averaged in between (as sim/hybridDrone.js), so
//            test/raceParity.test.js can replay a race through the Python
//            solver (aerotherm_model/aquatic.py simulate_hybrid)
//   the drive  any water gear ratio G (W20) and water props of another
//            size at her prop's P/D (W21), both in the refit
// Race assumptions (docs/aquatic_model.md §5.8, MR1-MR6) are stated where
// they are used.
// ============================================================

import {
  REFITS, withDrive, DUBAI, dubaiParams, branchParams, makeAquaticModel, initialHybridState, stepHybrid, ratesHybrid, seaRho,
  steadyWater, refitMass, netBuoyancy, maxSwimSpeed, CIRCUIT, hydrostaticPressure, psatWater,
  propellerCoefficients,
} from "../physics/aquatic.js";
import { SWIM, makeSwim, swimBody, stepSwim, tmaxAt } from "../physics/swim.js";
import { THERMAL_DT } from "./hybridDrone.js";
import { MURRE, ALL_KITS, DEFAULT_REFIT } from "./refit.js";

export const INCH = 0.0254;
const HER_PROP_IN = 15;           // her 15x5 (S1/S13): 0.381 m

// ---------------------------------------------------------------- the course
// MR1 A straight 50 m lane with the prop discs 2 m down (deep of the
// ventilation zone and of SW6's near-surface mode, so the drone swims as
// in open water), in the level's sea. Both racers start on the line: the
// drone from rest, level, trimmed neutral; the murre already at its
// steady 1.6 m/s (a flying start: no published acceleration from rest;
// it favours the bird by the drone's run-up, which the results show).
export const RACE = Object.freeze({
  distance: 50,          // m
  depth: 2.0,            // m, the prop discs (level) under the surface
  timeLimit: 120,        // s: a drone not home by then has not finished
  dt: 1 / 120,           // s, the motion step (the thermal step is THERMAL_DT)
  sea: DUBAI,
});
export const MURRE_TIME = RACE.distance / MURRE.swim;   // 31.25 s

// ---------------------------------------------------------------- the knobs
// Props: her 15x5 and smaller "water props" of the same shape (W21);
// larger ones would overlap on her 0.65 m frame (adjacent motors are
// 0.46 m apart). Gears: direct, and the two-speed gearbox (W20) at three
// water ratios. Pace: the speed the autopilot is asked to hold (SW1).
// Rotors: her four, or the Naviator layout's eight (W22: a second of her
// motor, 15 in prop and ESC under each arm, direct, as at Atlantis).
export const ROTORS = Object.freeze([4, 8]);
export const PROPS = Object.freeze([6, 8, 10, 12, 15]);
export const GEARS = Object.freeze([1, 3, 5, 8]);
export const PACE_STEP = 0.05;    // m/s

// The professor's "two or three drones": her drone as it dives at
// Atlantis (same props), the Atlantis gearbox drone, and her motors on
// water props matched to the swim (the 6 in props: the prop's best
// advance ratio at the drag balance, W21).
export const ENTRANTS = Object.freeze([
  { id: "her", label: "Same props", note: "her 15 in props on the motors, as at Atlantis", prop: 15, gear: 1 },
  { id: "gearbox", label: "Gearbox", note: "her props through the Atlantis 5:1 water gear", prop: 15, gear: 5 },
  { id: "water-props", label: "Water props", note: "small 6 in props of the same shape, straight on the motors", prop: 6, gear: 1 },
  { id: "eight", label: "Eight rotors", note: "a second motor and 15 in prop under each arm, as at Atlantis", prop: 15, gear: 1, rotors: 8 },
]);

// The drone types the race offers, as at Atlantis (her props straight on, the
// two-speed gearbox, eight rotors) and one Atlantis can't use: water props.
// Each type's default setup, and what its setup screen lets the player change.
export const DRONE_TYPES = Object.freeze({
  direct: Object.freeze({ id: "direct", label: "Same props", build: "same-prop", setup: { prop: 15, gear: 1, rotors: 4 }, props: [15], gears: [1] }),
  geared: Object.freeze({ id: "geared", label: "Two-speed gearbox", build: "gearbox", setup: { prop: 15, gear: 5, rotors: 4 }, props: [15], gears: [3, 5, 8] }),
  coaxial: Object.freeze({ id: "coaxial", label: "Eight rotors", build: "eight-rotor", setup: { prop: 15, gear: 1, rotors: 8 }, props: [15], gears: [1] }),
  water: Object.freeze({ id: "water", label: "Water props", build: "water-prop", setup: { prop: 6, gear: 1, rotors: 4 }, props: [6, 8, 10, 12], gears: [1, 3, 5, 8] }),
});
export const TYPE_ORDER = Object.freeze(["direct", "geared", "coaxial", "water"]);
export function typeOf({ prop = HER_PROP_IN, gear = 1, rotors = 4 } = {}) {
  return rotors === 8 ? "coaxial" : prop !== HER_PROP_IN ? "water" : gear > 1 ? "geared" : "direct";
}
// a setup kept inside its type (a prop or gear the type doesn't offer goes to the type's default)
export function setupForType(type, setup = {}) {
  const T = DRONE_TYPES[type] ?? DRONE_TYPES.direct;
  return {
    ...setup, rotors: T.setup.rotors,
    prop: T.props.includes(setup.prop) ? setup.prop : T.setup.prop,
    gear: T.gears.includes(setup.gear) ? setup.gear : T.setup.gear,
  };
}

// The refit for a setup: the standard kit (filled potting, acrylic hull,
// tank, the rescue pod aboard, as at Atlantis) with the drive. MR2 the
// pod stays aboard: it is what makes the kit neutral at half tank (§5.2).
export function raceRefit({ prop = HER_PROP_IN, gear = 1, rotors = 4, kit = DEFAULT_REFIT } = {}) {
  if (!ALL_KITS.includes(kit)) throw new RangeError(`Unknown kit ${kit}`);
  if (!PROPS.includes(prop)) throw new RangeError(`No ${prop} in water prop (expected one of ${PROPS.join(", ")})`);
  if (!(gear >= 1)) throw new RangeError(`Gear ratio ${gear} below 1`);
  if (!ROTORS.includes(rotors)) throw new RangeError(`${rotors} rotors (expected 4 or 8)`);
  if (rotors === 8 && (prop !== HER_PROP_IN || gear !== 1)) throw new RangeError("The eight-rotor drone has her 15 in props, direct (W22)");
  const base = withDrive(REFITS[kit], rotors === 8 ? "coaxial" : gear > 1 ? "geared" : "direct");
  return Object.freeze({
    ...base,
    name: `race, ${rotors === 8 ? "eight rotors, " : ""}${prop} in props, ${gear > 1 ? `${gear}:1 gear` : "direct"}`,
    gear_ratio: gear,
    prop_diameter: prop === HER_PROP_IN ? 0 : prop * INCH,
  });
}
export const propDiameter = (prop) => prop * INCH;

// The tank fill that trims the drone neutral (0 blown .. 1 full), clamped.
export function neutralFill(refit, P = dubaiParams(), sea = RACE.sea) {
  const net = netBuoyancy(refit, 0.5, sea, P);          // N, + rises, at half tank
  const fill = 0.5 + net / (seaRho(sea) * P.system.gravity * refit.tank_volume);
  return Math.min(1, Math.max(0, fill));
}

// Burrill's cavitation check (docs §4.4, [A39]): thrust loading against the
// merchant-ship upper limit tau_c = 0.304 sigma_0.7R^0.49, at the prop depth.
// Projected blade area: her 15x5's 0.0096 m^2 (estimate, §4.4) scaled by
// (D/0.381)^2 for a geometrically similar prop (W21).
export function burrill(thrust, rpm, speed, D, depth = RACE.depth, sea = RACE.sea, P = dubaiParams()) {
  const rho = seaRho(sea), n = rpm / 60;
  const p = hydrostaticPressure(depth, sea, P.system) - sea.vapour_pressure_ratio * psatWater(sea.sea_temp);
  const V07sq = speed * speed + (0.7 * Math.PI * n * D) ** 2;
  const sigma = p / (0.5 * rho * V07sq);
  const Ap = 0.0096 * (D / 0.381) ** 2;
  const tau = thrust / (0.5 * rho * Ap * V07sq), limit = 0.304 * sigma ** 0.49;
  return { tau, limit, sigma, ok: tau <= limit };
}

// ---------------------------------------------------------------- a setup's sheet
// What the model says about a setup before it races: the top swim speed
// (SW2: thrust along the motion, props flat on, C_dA,v 0.10) and the
// steady swim at the pace: the drag-balanced thrust per motor, its
// operating point (rpm, current, the props' advance ratio and
// efficiency T V / (Q omega)), the steady motor temperature (RC-4), the
// battery's power and I^2 R, energy per metre, and Burrill at the top
// speed. Cached per setup and pace.
const sheetCache = new Map();
// The props' efficiency T V/(Q omega) against the advance ratio J, from the
// W19 fit at her C_T and C_Q (the same at any size, W21):
//   eta(J) = k_CT C_T J (1 - J/J0) / (2 pi C_Q (1 - c_q J/J0))
// and its peak (golden-section search on 0 < J < J0). Shown on the setup
// screen: how close a prop size's drag balance comes to the best it can do.
export function propEfficiency(J, P = dubaiParams(), circuit = CIRCUIT) {
  const { CT, CQ } = propellerCoefficients(P), j0 = circuit.j_zero;
  if (!(J > 0 && J < j0)) return 0;
  return (circuit.ct_factor * CT * J * (1 - J / j0)) / (2 * Math.PI * CQ * (1 - (circuit.cq_drop * J) / j0));
}
export function propEfficiencyPeak(P = dubaiParams(), circuit = CIRCUIT) {
  const g = (Math.sqrt(5) - 1) / 2;
  let a = 0, b = circuit.j_zero;
  for (let k = 0; k < 100; k++) {
    const c = b - g * (b - a), d = a + g * (b - a);
    if (propEfficiency(c, P, circuit) > propEfficiency(d, P, circuit)) b = d; else a = c;
  }
  const J = 0.5 * (a + b);
  return { J, eta: propEfficiency(J, P, circuit) };
}

export function setupSheet({ prop = HER_PROP_IN, gear = 1, pace = null, rotors = 4, kit = DEFAULT_REFIT } = {}) {
  const key = `${prop}|${gear}|${pace}|${rotors}|${kit}`;
  if (sheetCache.has(key)) return sheetCache.get(key);
  const refit = raceRefit({ prop, gear, rotors, kit }), P = branchParams(dubaiParams(), refit), sea = RACE.sea, rho = seaRho(sea);
  const n = P.system.n_motors, D = propDiameter(prop);
  const top = maxSwimSpeed(sea, P, SWIM.cdAVertical, CIRCUIT, refit);
  const v = pace == null ? top : Math.min(pace, top);
  const cfg = makeAquaticModel({ P, refit, sea });
  const drag = 0.5 * rho * SWIM.cdAVertical * v * v;
  const st = steadyWater({ thrust: drag / n, speed: v, depth: RACE.depth }, cfg);
  const op = st.op;
  const power = st.total_power_W, current = power / P.battery.voltage;
  const topDrag = 0.5 * rho * SWIM.cdAVertical * top * top;
  const topSt = steadyWater({ thrust: topDrag / n, speed: top, depth: RACE.depth }, cfg);
  const cav = burrill(topDrag / n, topSt.op.rpm, top, D, RACE.depth, sea, P);
  const out = {
    prop, gear, rotors, kit, D, refit, mass: refitMass(refit, P), top, pace: v,
    beatsMurre: top > MURRE.swim,
    thrustPerMotor: drag / n, drag, dragPower: drag * v,
    rpm: op.rpm, motorRpm: op.motor_rpm, phaseA: op.phase_current_A, duty: op.duty, advance: op.advance_ratio,
    propEff: op.prop_W > 0 ? (op.thrust_N * v) / op.prop_W : 0,
    gearLossW: n * op.gear_loss_W, power, current, batteryHeat: current * current * P.battery.resistance,
    motorHeat: n * op.motor_heat_W, escHeat: n * op.esc_heat_W, motorSteady: st.motor_C,
    overallEff: power > 0 ? (drag * v) / power : 0,
    energyPerMetre: v > 0 ? power / v : Infinity,          // J/m
    cot: v > 0 ? power / (v * refitMass(refit, P) * P.system.gravity) : Infinity,   // J/(N m)
    topPower: topSt.total_power_W, topPhaseA: topSt.op.phase_current_A, topDuty: topSt.op.duty,
    cavitation: cav,
  };
  sheetCache.set(key, out);
  return out;
}

// ---------------------------------------------------------------- the race
// One race, stepped like the dive level: swim.js every RACE.dt with the
// stick held forward (the autopilot asked for `pace`, capped by the
// setup's top speed), the thermal model every THERMAL_DT with the
// averaged thrust, speed, depth and inflow. MR3 heading held straight
// down the lane (no steering: the lane is straight and there is no
// current or wave), and the depth held with the climb stick (DEPTH_GAIN:
// SW1's autopilot holds a velocity, and pitched over it lets the drone
// drift up 0.6-1.4 m over a race without it). MR4 the drone starts heat-soaked at the sea's
// 33 °C (it waited in the water on the line).
const DEPTH_GAIN = 1.0;   // 1/s: climb asked per metre of depth error (MR3)
export class MurreRace {
  constructor({ prop = HER_PROP_IN, gear = 1, pace = null, rotors = 4, kit = DEFAULT_REFIT, record = false } = {}) {
    this.setup = { prop, gear, pace, rotors, kit };
    this.refit = raceRefit({ prop, gear, rotors, kit });
    this.P = branchParams(dubaiParams(), this.refit);
    this.sea = RACE.sea;
    this.cfg = makeAquaticModel({ P: this.P, refit: this.refit, sea: this.sea });
    const T0 = Array(4).fill(this.sea.sea_temp);
    this.h = initialHybridState(this.cfg, T0, "water");
    this.swim = makeSwim({ P: this.P, refit: this.refit, sea: this.sea });
    this.fill = neutralFill(this.refit, this.P, this.sea);
    this.body = swimBody(this.swim, { fill: this.fill, pod: true });
    this.pace = pace == null ? this.swim.maxSpeed : Math.min(pace, this.swim.maxSpeed);
    // the flight-state shape swim.js steps (flight.js makeFlightState): gear bottom
    // so the props (level) are RACE.depth down; heading yaw 0 is -z, down the lane
    // The rotor axis starts upright, forward thrust: what stepSwim sets on its
    // first step anyway (swim.js), set here so the state is whole before it
    // (a renderer may draw a frame before the first 1/120 s step).
    this.state = { pos: { x: 0, y: -(RACE.depth + SWIM.propHeight), z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, airborne: true,
      axis: { x: 0, y: 1, z: 0 }, thrustSign: 1 };
    this.y0 = this.state.pos.y;
    this.t = 0;
    this.distance = 0;
    this.finished = false;
    this.time = null;              // s, the line crossed (interpolated)
    this.acc = null;
    this.peak = T0.slice();
    this.peakBatteryA = 0;
    this.peakPhaseA = 0;
    this.heat = { battery: 0, motor: 0, esc: 0, gear: 0, drag: 0 };   // J, integrated over the thermal steps
    this.lastRates = null;
    this.lastSwim = null;
    this.topSpeed = 0;
    this.record = record ? { T0, segs: [] } : null;
    this.history = [];
  }

  get energy() { return this.h.y[4]; }            // J drawn from the battery (chemical: terminal + I^2 R)
  get temps() { return this.h.y.slice(0, 4); }
  get speed() { return Math.hypot(this.state.vel.x, this.state.vel.y, this.state.vel.z); }
  get murreDistance() { return Math.min(RACE.distance, MURRE.swim * this.t); }

  step(dt = RACE.dt) {
    if (this.finished) return;
    const f = this.state;
    // MR3 the pilot holds depth with the climb stick (SW1 commands a velocity,
    // not a depth): 1 m/s of climb asked per metre off the lane's depth
    const climb = Math.max(-1, Math.min(1, (DEPTH_GAIN * (this.y0 - f.pos.y)) / SWIM.maxClimb));
    const out = stepSwim(f, { forward: 1, right: 0, yaw: 0, climb }, dt, this.swim, this.body, { level: 0, motors: true, maxSpeed: this.pace });
    this.lastSwim = out;
    this.t += dt;
    this.topSpeed = Math.max(this.topSpeed, out.speed);
    this.thermal({ thrust: out.thrustPerMotor, speed: out.speed, depth: out.depth, advance: out.advance }, dt);
    const d0 = this.distance;
    this.distance = -f.pos.z;
    if (this.distance >= RACE.distance && this.time == null) {
      this.time = this.t - dt * (this.distance - RACE.distance) / Math.max(1e-9, this.distance - d0);
      this.flush();
      this.finished = true;
    } else if (this.t >= RACE.timeLimit - 1e-9) {
      this.flush();
      this.finished = true;
    }
  }

  // the thermal step every THERMAL_DT, the inputs time-averaged (hybridDrone.js thermal)
  thermal(input, dt) {
    const a = this.acc ??= { dt: 0, thrust: 0, speed: 0, depth: 0, advance: 0 };
    a.dt += dt; a.thrust += input.thrust * dt; a.speed += input.speed * dt; a.depth += input.depth * dt; a.advance += input.advance * dt;
    if (a.dt >= THERMAL_DT - 1e-9) this.flush();
  }
  flush() {
    const a = this.acc;
    this.acc = null;
    if (!a || a.dt <= 0) return;
    const input = { thrust: a.thrust / a.dt, speed: a.speed / a.dt, depth: a.depth / a.dt, advance: a.advance / a.dt };
    // as hybridDrone: an average of thrusts each inside the limit can sit a hair over it at the averaged inflow
    input.thrust = Math.min(input.thrust, tmaxAt(this.swim, input.advance));
    // the rates at the start of the step (for the heat ledger and the HUD)
    const r = ratesHybrid(this.h.y, "water", input, this.cfg);
    this.h = stepHybrid(this.h, input, a.dt, "water", this.cfg);
    this.record?.segs.push(["water", a.dt, input]);
    const n = this.P.system.n_motors;
    this.heat.battery += r.battery_heat_W * a.dt;
    this.heat.motor += n * r.motor_heat_W * a.dt;
    this.heat.esc += n * r.esc_heat_W * a.dt;
    this.heat.gear += r.gear_loss_W * a.dt;
    this.heat.drag += 0.5 * seaRho(this.sea) * SWIM.cdAVertical * input.speed ** 3 * a.dt;   // the water's share: drag work (steady estimate)
    this.lastRates = r;
    this.peakBatteryA = Math.max(this.peakBatteryA, r.battery_current_A);
    this.peakPhaseA = Math.max(this.peakPhaseA, r.phase_current_A);
    const y = this.h.y;
    for (let i = 0; i < 4; i++) this.peak[i] = Math.max(this.peak[i], y[i]);
    this.history.push({ t: this.t, d: this.distance, murre: this.murreDistance, speed: input.speed, thrust: input.thrust,
      power: r.terminal_power_W, current: r.battery_current_A, phaseA: r.phase_current_A, temps: y.slice(0, 4), energy: y[4],
      // the heat made in the drone: motors, ESCs, the pack's I^2 R and the gearbox (the HUD chart's "heat made")
      heat: n * (r.motor_heat_W + r.esc_heat_W) + r.battery_heat_W + r.gear_loss_W });
  }

  run() { while (!this.finished) this.step(); return this.result(); }

  result() {
    const P = this.P, m = refitMass(this.refit, P), g = P.system.gravity;
    const d = Math.min(this.distance, RACE.distance), E = this.energy;
    return {
      setup: { ...this.setup }, pace: this.pace, top: this.swim.maxSpeed,
      finished: this.time != null, time: this.time, distance: d,
      beatMurre: this.time != null && this.time < MURRE_TIME, margin: this.time != null ? MURRE_TIME - this.time : null,
      murreAt: this.murreDistance,           // where the murre was when the drone stopped (finish or time limit)
      energy: E, energyPerMetre: d > 0 ? E / d : Infinity, mass: m,
      cot: d > 0 ? E / (m * g * d) : Infinity,  // J/(N m), battery energy
      heat: { ...this.heat }, peak: this.peak.slice(), peakBatteryA: this.peakBatteryA, peakPhaseA: this.peakPhaseA,
      topSpeed: this.topSpeed, fill: this.fill,
    };
  }
}

export function runRace(setup) { return new MurreRace(setup).run(); }

// The paces the setup screen offers: PACE_STEP steps up to the top speed
// (and the top speed itself, "flat out").
export function paceOptions(top) {
  const out = [];
  for (let v = 0.5; v < top - 1e-9; v += PACE_STEP) out.push(Math.round(v * 100) / 100);
  return [...out, null];
}

// ---------------------------------------------------------------- the bird
// The murre's numbers, each from a source (docs/aquatic_model.md [B1-B5]),
// and what follows from them by arithmetic (marked "derived"):
//  [B1] Elliott et al. 2013, PNAS 110:9380, Table 1 and text: a 1-kg
//       murre; diving costs 27 ± 12 W (the constant-cost model, ΔAIC
//       3.09; whole-animal metabolic power from doubly labelled water).
//  [B2] Lovvorn et al. 2004, J. Exp. Biol. 207:4679 (abstract): holds
//       1.6 ± 0.2 m/s on descent and most of the ascent.
//  [B3] Ward et al. 2001, J. Exp. Biol. 204:3311 (abstract): flight
//       muscle efficiency 0.13-0.23 measured; 0.23 the conventional value.
//  [B4] Harada et al. 2021, J. Exp. Biol. 224:jeb242140: gentoo penguins'
//       wing hydrodynamic efficiency over a wingbeat 0.27 ± 0.06
//       (quasi-steady; read second-hand, the abstract gives only "1.8x
//       the flat wing's").
//  [B5] Sato et al. 2007, Proc. R. Soc. B 274:471, Table 1: thick-billed
//       murres 0.95 kg, 2.46 strokes/s swimming, 1.4 m/s.
// MR5 Drag bound (derived): the murre's drag at 1.6 m/s can be no more
//   than its muscles' mechanical output over the speed, D <= eta_muscle
//   P_met / v, with eta_muscle at most 0.23 [B3] and every other loss
//   (the wing's own efficiency [B4], basal metabolism, keeping warm,
//   buoyancy work) only lowering it: 0.23 x 27 / 1.6 = 3.9 N (5.6 N at
//   +1 SE of [B1]). Its drag area is then at most 2D/(rho v^2).
export const MURRE_SWIM = Object.freeze({
  ...MURRE,
  metabolicW: 27, metabolicSd: 12,          // [B1] diving, W (± SE, the table's error)
  muscleEffMax: 0.23,                       // [B3]
  wingEff: 0.27, wingEffSd: 0.06,           // [B4] penguin, for scale only
  strokeHz: 2.46,                           // [B5]
  sources: [
    "Elliott et al. 2013, PNAS 110:9380",
    "Lovvorn et al. 2004, J. Exp. Biol. 207:4679",
    "Ward et al. 2001, J. Exp. Biol. 204:3311",
    "Harada et al. 2021, J. Exp. Biol. 224:jeb242140",
    "Sato et al. 2007, Proc. R. Soc. B 274:471",
  ],
});

export function murreFacts(sea = RACE.sea, P = dubaiParams()) {
  const b = MURRE_SWIM, rho = seaRho(sea), v = b.swim, g = P.system.gravity;
  const dragMax = (b.muscleEffMax * b.metabolicW) / v;
  return {
    speed: v, time: MURRE_TIME, mass: b.mass,
    energy: b.metabolicW * MURRE_TIME,                       // J of food energy over the 50 m (derived)
    energySd: b.metabolicSd * MURRE_TIME,
    cot: b.metabolicW / (b.mass * g * v),                    // J/(N m), metabolic (derived)
    dragMax, dragMaxSd: (b.muscleEffMax * (b.metabolicW + b.metabolicSd)) / v,
    cdaMax: (2 * dragMax) / (rho * v * v),                   // m^2 (derived, MR5)
    mechMaxW: b.muscleEffMax * b.metabolicW,
    wingEff: b.wingEff,
  };
}

// ---------------------------------------------------------------- the two birds
// The professor's baseline is the murre's routine swim: 1.6 m/s is the speed
// a wild thick-billed murre holds diving and climbing [B2], its cruise, not
// its best. Its sprint is offered too:
//  [B7] Swennen, C., Duiven, P. (1991). Diving speed and food-size selection
//       in common guillemots, Uria aalge. Netherlands Journal of Sea
//       Research 27(2):191-196, doi 10.1016/0077-7579(91)90012-P (abstract):
//       captive birds swimming horizontally under water toward food, mean
//       2.18 m/s, the fastest recorded 2.57 m/s.
// MR7 The sprint bird holds the mean 2.18 m/s over the 50 m: the speed
//   those birds sustained (a single fastest reading, 2.57 m/s, is not a
//   pace held over 50 m). It is the common guillemot, the same genus: no
//   burst speed of a wild thick-billed murre was found. Its power is not
//   measured: estimated as the cruise's 27 W [B1] scaled by (v/1.6)^3 (drag
//   ~ v^2 at the same efficiency), 68 W, marked as an estimate. The 27 W
//   itself is the dive's average metabolic rate, not the swim's alone.
export const BIRDS = Object.freeze({
  cruise: Object.freeze({
    id: "cruise", label: "Cruise", speed: MURRE.swim, powerW: 27, measured: true,
    species: "Thick-billed murre, wild", source: "Lovvorn et al. 2004 [B2]; power Elliott et al. 2013 [B1]",
  }),
  sprint: Object.freeze({
    id: "sprint", label: "Sprint", speed: 2.18, max: 2.57, powerW: 27 * (2.18 / MURRE.swim) ** 3, measured: false,
    species: "Common guillemot, captive", source: "Swennen & Duiven 1991 [B7]; power estimated (MR7)",
  }),
});
export const birdTime = (bird) => RACE.distance / bird.speed;

// The race's numbers for a bird: its time and its energy over the 50 m, its
// cost of transport (metabolic), and the MR5 drag bound at its speed.
export function birdFacts(bird = BIRDS.cruise, sea = RACE.sea, P = dubaiParams()) {
  const b = MURRE_SWIM, v = bird.speed, rho = seaRho(sea), g = P.system.gravity;
  const dragMax = (b.muscleEffMax * bird.powerW) / v;
  return {
    ...bird, time: birdTime(bird), mass: b.mass, wingEff: b.wingEff,
    energy: bird.powerW * birdTime(bird),
    cot: bird.powerW / (b.mass * g * v),
    dragMax, cdaMax: (2 * dragMax) / (rho * v * v),
  };
}

// What keeping up with a bird costs the drone: its steady battery power at
// the bird's speed (null if the setup cannot swim that fast), and that over
// the bird's power.
export function keepUp(setup, bird = BIRDS.cruise) {
  const d = { prop: setup.prop, gear: setup.gear, rotors: setup.rotors ?? 4, kit: setup.kit ?? DEFAULT_REFIT };
  const top = setupSheet(d).top;
  if (top < bird.speed) return { reaches: false, top, power: setupSheet(d).power, ratio: null };
  const s = setupSheet({ ...d, pace: bird.speed });
  return { reaches: true, top, power: s.power, drag: s.drag, ratio: s.power / bird.powerW };
}

// Measured underwater speeds of real aerial-aquatic drones, for scale on the
// results screen (each from its paper or, where marked, a press release).
export const REAL_DRONES = Object.freeze([
  { name: "Loon Copter", speed: "0.5 m/s (average)", note: "quadcopter, ballast", source: "Alzu'bi et al. 2018, J. Field Robotics 35:764, doi 10.1002/rob.21777" },
  { name: "Naviator", speed: "0.3–1 m/s (cruising)", note: "8 props", source: "Maia et al. 2015, arXiv:1507.01932" },
  { name: "MIT flapping robot", speed: "about 1 m/s", note: "flapping wings, <300 g", source: "Zufferey et al. 2026, Science, doi 10.1126/science.aeb6744 (press release)" },
  { name: "TJ-FlyingFish", speed: "up to 2 m/s", note: "geared quadcopter", source: "Liu et al. 2023, ICRA, arXiv:2301.12344; speed from the CUHK press release" },
  { name: "Nezha-SeaDart", speed: "3.0 m/s (max)", note: "fixed wing, 437 W", source: "Jin et al. 2025, J. Field Robotics 42:137, doi 10.1002/rob.22399" },
]);

// The drone's side of the same comparison at the bird's 1.6 m/s, from the model
export function droneAtMurreSpeed(setup, sea = RACE.sea) {
  const s = setupSheet({ ...setup, pace: MURRE.swim });
  if (s.top < MURRE.swim) return null;
  return { drag: s.drag, cda: SWIM.cdAVertical, propEff: s.propEff, overallEff: s.overallEff, power: s.power, cot: s.cot, mass: s.mass };
}

// ---------------------------------------------------------------- the drone types, side by side
// Each type's default setup raced flat out (the same MurreRace the player
// watches) and its steady sheet: what the drone select's cards show.
const typeCache = new Map();
export function raceTypeFacts() {
  if (typeCache.has("all")) return typeCache.get("all");
  const out = {};
  for (const k of TYPE_ORDER) {
    const st = DRONE_TYPES[k].setup, s = setupSheet(st), r = runRace(st);
    out[k] = { ...DRONE_TYPES[k], top: s.top, powerW: s.power, propEff: s.propEff, mass: s.mass,
      time: r.time, finished: r.finished, energy: r.energy, peakPhaseA: r.peakPhaseA, beatsBird: r.beatMurre };
  }
  const facts = { types: out, murreTime: MURRE_TIME, peak: propEfficiencyPeak(), keepUp: keepUp(DRONE_TYPES.water.setup, BIRDS.cruise) };
  typeCache.set("all", facts);
  return facts;
}

// ---------------------------------------------------------------- the stars
// MR6 The energy star: beat the murre on no more than 5 % over the least
// battery energy any setup on offer needs to beat it (a game tolerance).
// That least is the 6 in props on the motors at 1.75 m/s: 23.83 kJ
// (test/murreRace.test.js sweeps every setup and pace and checks it, and
// that no race lands within 1 % of the budget either side).
export const LEAST_WIN_J = 23834;
export const ENERGY_BUDGET_J = Math.round((1.05 * LEAST_WIN_J) / 100) * 100;   // 25.0 kJ
export const SPRINT_STARS = Object.freeze([
  { label: "Swim the 50 m", test: (r) => r.finished },
  { label: `Beat the cruising murre (${MURRE_TIME.toFixed(2)} s)`, test: (r) => r.beatMurre },
  { label: `Beat it on ${(ENERGY_BUDGET_J / 1000).toFixed(1)} kJ or less`, test: (r) => r.beatMurre && r.energy <= ENERGY_BUDGET_J },
]);
export function sprintStars(result) { return SPRINT_STARS.map((s) => ({ label: s.label, earned: !!s.test(result) })); }
