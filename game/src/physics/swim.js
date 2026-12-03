// ============================================================
// AeroTherm game: underwater motion of the refitted drone
//
// The spec's swim model (docs/aquatic_model.md, W8-W12). In the air the
// drone still flies flight.js (F1-F8); under water it is this point mass:
//
//   (m + s m_a) a = T + D + s (B - W) j            (W9)
//
//  W9  Point mass: weight W = m g, buoyancy B = rho_w g V (s = the
//      submerged share), the thrust vector T, quadratic drag D and the
//      added mass m_a. No free-surface wave forces.
//  W10 Drag D_i = -1/2 rho_w CdA_i |v| v_i with CdA = 0.05 m^2 sideways
//      and forward (her F4) and 0.10 m^2 vertically (props and arms
//      flat on: estimate).
//  W11 Added mass m_a = 0.5 rho_w V (sphere value, estimate), in the
//      inertia only: gravity and buoyancy act on m.
//  W4/W5 via aquatic.js: the thrust per motor is held to the motor's
//      30 A continuous current, maxWaterThrust (41.5 N at k_CT = 1), so
//      propellerOperatingPoint never extrapolates.
//  W8  Ventilation: with the props less than one radius (0.19 m) under
//      the surface, water thrust is not modelled: the motors are stopped
//      there. A breach (props coming up through that zone with the climb
//      held, as Berkeley did with a timed switch of the thrust map) hands
//      over to the air model; see sim/hybridDrone.js.
//
// Game assumptions of this file (not in the spec; each is stated where
// it is used):
//  SW1 The same velocity autopilot as F6 (first-order, tau 0.6 s): the
//      sticks command a velocity, the controller asks for the force.
//  SW2 Under water the attitude is free: the drone is near neutrally
//      buoyant, so it can pitch the whole thrust vector where it needs it
//      (and reverse the props, 3D-mode ESCs, assumed with W7). Only the
//      thrust MAGNITUDE is limited, by the motors' current.
//  SW3 Geometry, from the gear bottom (flight.pos, as flight.js): the
//      wetted parts (pod, hull) span 0.24 m, and buoyancy, added mass and
//      water drag grow linearly with the depth of that span; the prop
//      discs sit 0.31 m up (render/droneParts.js layout: props top-
//      mounted, which the spec's float-and-fly exit needs, §5.2).
//  SW4 The piston tank's pump moves 20 ml/s (estimate; a small 6 W pump,
//      Loon [A1]) and only with its inlet under water.
//
// Coordinates: x east, y up, z south (three.js convention), as flight.js.
// ============================================================

import { refitMass, displacedVolume, seaRho, maxWaterThrust, CIRCUIT, DUBAI, entryImpact, inVentilationZone } from "./aquatic.js";
import { FLIGHT } from "./flight.js";

export const SWIM = {
  cdA: 0.05,             // m^2   W10, forward and sideways (her F4)
  cdAVertical: 0.10,     // m^2   W10, vertical (estimate)
  addedMassCoeff: 0.5,   // W11
  tau: FLIGHT.velocityTau, // s   SW1 (F6)
  maxClimb: 1.5,         // m/s   commanded (full thrust gives 1.8 m/s up, drag-limited)
  maxSink: 1.5,          // m/s
  yawRate: FLIGHT.yawRate, // rad/s, as in the air
  wetHeight: 0.24,       // m     SW3
  propHeight: 0.31,      // m     SW3
  cutHeight: 0.05,       // m     gear bottom above the water when the motors are cut on a descent: the props are still 0.26 m clear (§4.4, §5.6)
  safeEntry: 2.0,        // m/s   §5.6: enter no faster than this, motors stopped
  entryRadius: 0.20,     // m     §5.6: the frame flat
  pumpRate: 2.0e-5,      // m^3/s SW4 (20 ml/s)
  breachSpeed: 0.3,      // m/s   up through the ventilation zone, climb held: the breach (W8, §5.5)
};

// Everything that stays fixed for one drone in one sea.
export function makeSwim({ P, refit, sea = DUBAI, circuit = CIRCUIT }) {
  if (refit.hull === "none") throw new Error("The open drone cannot swim: it needs the pressure hull (§5.2).");
  const rho = seaRho(sea), n = P.system.n_motors;
  const Tmax = maxWaterThrust(P, circuit);
  return {
    P, refit, sea, circuit, rho, n, g: P.system.gravity,
    Tmax,                                   // N per motor (30 A)
    maxSpeed: Math.sqrt((2 * n * Tmax) / (rho * SWIM.cdA)),   // m/s, all thrust forward (§5.4: 2.5 m/s)
  };
}

// The drone's mass and displacement now: tank `fill` (0 blown .. 1 full),
// the pod aboard or handed over, `water` kg of film on the parts.
export function swimBody(model, { fill = 0, pod = true, water = 0 } = {}) {
  const { P, refit, rho, g } = model;
  const r = pod === refit.pod ? refit : { ...refit, pod };
  const mass = refitMass(r, P, water);
  const volume = displacedVolume(r, fill, P);
  return {
    mass, volume, fill, pod,
    weight: mass * g,
    buoyancy: rho * g * volume,
    net: rho * g * volume - mass * g,       // N, + rises (netBuoyancy)
    addedMass: SWIM.addedMassCoeff * rho * volume,
  };
}

// SW3: how much of the drone's wetted span is under the surface.
export const submergedFraction = (y, level = 0) => Math.min(1, Math.max(0, (level - y) / SWIM.wetHeight));
// depth of the prop discs under the surface (negative: above it)
export const propDepth = (y, level = 0) => level - (y + SWIM.propHeight);
// W8: the props are deep enough for water thrust
export const motorsCanSwim = (y, level, system) => propDepth(y, level) >= system.propeller_diameter / 2;
export const inVentZone = (y, level, system) => inVentilationZone(propDepth(y, level), system);

// The impact of entering the water at `speed` (§5.6, order of magnitude).
export function entryShock(speed, mass, model) {
  const { g } = entryImpact(speed, SWIM.entryRadius, mass, model.sea, model.P.system);
  return { speed, g, hard: speed > SWIM.safeEntry };
}

// One step under (or at) the water. `state` is the flight state
// (flight.js makeFlightState), so the renderer and the session read
// both media the same way.
//   input.forward, right, yaw, climb in [-1, 1] (as stepFlight)
//   opts.level      water surface height
//   opts.motors     false: props stopped (ventilation zone, entry)
//   opts.ground(x, z, y) -> the solid surface under the drone (seabed, a
//                   ruin's top), or -Infinity
//   opts.maxSpeed   optional cap on the commanded speed (m/s)
// Returns { thrustPerMotor (N), speed (m/s), depth (props, m), saturated }.
export function stepSwim(state, input, dt, model, body, { level = 0, motors = true, ground = () => -Infinity, maxSpeed = Infinity } = {}) {
  const { rho, n, Tmax } = model;
  const v = state.vel;
  state.yaw += (input.yaw ?? 0) * SWIM.yawRate * dt;

  // SW1: commanded velocity, heading frame as stepFlight
  const sin = Math.sin(state.yaw), cos = Math.cos(state.yaw);
  const f = clamp(input.forward ?? 0, -1, 1), r = clamp(input.right ?? 0, -1, 1);
  const vmax = Math.min(model.maxSpeed, maxSpeed);
  let cx = (-sin * f + cos * r) * vmax, cz = (-cos * f - sin * r) * vmax;
  const ch = Math.hypot(cx, cz);
  if (ch > vmax) { cx *= vmax / ch; cz *= vmax / ch; }
  const c = clamp(input.climb ?? 0, -1, 1);
  const cy = c >= 0 ? c * SWIM.maxClimb : c * SWIM.maxSink;

  const s = submergedFraction(state.pos.y, level);
  const M = body.mass + s * body.addedMass;                       // W11
  const hydro = s * body.buoyancy - body.weight;                  // W9 (vertical)
  // W10: drag in water on the submerged share, in air (F4) on the rest
  const kw = 0.5 * rho * s, ka = 0.5 * model.P.system.air_density * (1 - s) * FLIGHT.cdA;
  const sp = Math.hypot(v.x, v.y, v.z);
  const D = {
    x: -(kw * SWIM.cdA + ka) * sp * v.x,
    y: -(kw * SWIM.cdAVertical + ka) * sp * v.y,
    z: -(kw * SWIM.cdA + ka) * sp * v.z,
  };

  // SW2: the force the autopilot asks for, any direction, |T| <= n Tmax
  let T = { x: 0, y: 0, z: 0 }, saturated = false;
  if (motors) {
    const ad = { x: (cx - v.x) / SWIM.tau, y: (cy - v.y) / SWIM.tau, z: (cz - v.z) / SWIM.tau };
    T = { x: M * ad.x - D.x, y: M * ad.y - D.y - hydro, z: M * ad.z - D.z };
    const mag = Math.hypot(T.x, T.y, T.z), cap = n * Tmax * (1 - 1e-9);
    if (mag > cap) { const k = cap / mag; T = { x: T.x * k, y: T.y * k, z: T.z * k }; saturated = true; }
  }

  // semi-implicit Euler on the actual forces (as stepFlight)
  v.x += ((T.x + D.x) / M) * dt;
  v.y += ((T.y + D.y + hydro) / M) * dt;
  v.z += ((T.z + D.z) / M) * dt;
  state.pos.x += v.x * dt; state.pos.y += v.y * dt; state.pos.z += v.z * dt;

  // resting on the seabed (or a ruin): it cannot sink into it
  const g0 = ground(state.pos.x, state.pos.z, state.pos.y);
  if (state.pos.y < g0) { state.pos.y = g0; if (v.y < 0) v.y = 0; }

  const mag = Math.hypot(T.x, T.y, T.z);
  state.thrust = T;
  state.saturated = saturated;
  state.throttle = 0;          // no air throttle under water
  state.powerRatio = 1;
  state.belowData = false;
  return { thrustPerMotor: mag / n, speed: Math.hypot(v.x, v.y, v.z), depth: propDepth(state.pos.y, level), saturated, net: hydro };
}

// Mechanical energy of the drone in the water frame (for the tests): its
// kinetic energy with the added mass, plus the potential of the net
// vertical force. With no thrust it can only fall (drag dissipates).
export function swimEnergy(state, body, level = 0) {
  const s = submergedFraction(state.pos.y, level);
  const v = state.vel;
  return 0.5 * (body.mass + s * body.addedMass) * (v.x * v.x + v.y * v.y + v.z * v.z) - (body.buoyancy - body.weight) * state.pos.y;
}

function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
