// ============================================================
// AeroTherm game: quadcopter flight dynamics
//
// This is the one piece of physics that is NEW (not in model.py):
// it turns the pilot's stick inputs into a thrust demand, and the
// thrust demand into the throttle that drives the validated
// thermal model. Assumptions are listed so they can be cited:
//
//  F1  Point-mass rigid body; the total rotor thrust vector T is
//      what moves the aircraft:  m a = T + D + m g
//  F2  Thrust per motor follows the published STATIC thrust curve
//      (S1). Forward-flight inflow effects are neglected, the same
//      "static thrust interpolation" assumption as the baseline
//      flight profile in Victoria's model.
//  F3  The THERMAL model only ever sees throttle inside the published
//      data range 0.50-1.00; no extrapolation (same rule as
//      model.propulsion). When the flight needs less thrust than the
//      lowest test point (braking a climb, descending), the thermal
//      model is fed the 0.50 data point, which slightly over-predicts
//      heat (conservative).
//  F3b For the FLIGHT DYNAMICS only, thrust below the lowest test point
//      follows a straight-line extension of the first data segment down
//      to throttle 0.30, an assumed in-flight idle. Real flight
//      controllers fly lower (ArduPilot's default MOT_SPIN_MIN is 0.15
//      of the range), so 0.30 is conservative. Without this, a 2 kg
//      payload drone could shed at most 12 % of its weight in thrust and
//      would keep rising about 7 m after the pilot stops climbing.
//  F4  Aerodynamic drag D = 1/2 rho CdA |v| v with an assumed
//      effective drag area CdA = 0.05 m^2 (frame + 2 kg payload box;
//      typical for a 650 mm class quadcopter, not measured).
//  F5  Tilt (thrust direction) limited to 35 degrees from vertical,
//      a common multirotor flight-controller limit.
//  F6  An ideal autopilot tracks the pilot's commanded velocity
//      with a first-order response (time constant 0.6 s), within
//      the thrust and tilt limits above.
//  F7  Rotor inflow changes the power needed for a given thrust.
//      Glauert's momentum theory (S16; Leishman, Principles of
//      Helicopter Aerodynamics, ch. 2) for a disk with axial inflow
//      Va (along the thrust axis, + = climbing through the disk) and
//      edgewise speed Ve:
//         vi = vh^2 / sqrt(Ve^2 + (Va + vi)^2),  vh = sqrt(T/(2 rho A))
//         P/P_hover = (Va + vi) / vh
//      Pure climb (Ve = 0) reduces to Vc/(2vh) + sqrt((Vc/2vh)^2 + 1).
//      Forward flight lowers vi ("translational lift"), while the
//      T*Va term pays for drag and climb. The measured electrical
//      power at thrust T (S1) is scaled by this ratio (constant
//      figure of merit) and converted back to a throttle through the
//      published power curve. If that falls below the 0.50 data
//      point the throttle is held at 0.50 (no extrapolation; slightly
//      over-predicts heat). Descent through the disk (Va < 0) takes
//      no credit, because momentum theory is invalid in the
//      vortex-ring state.
//  F8  Wind. The air moves with a velocity w (a map's wind field, see
//      src/sim/wind.js), and the air acts on the AIR-RELATIVE velocity
//      u = v - w: drag (F4) is D = -1/2 rho CdA |u| u, and the rotor
//      inflow of F7 (Va, Ve) is taken from u, so hovering in a breeze
//      gets the translational lift of the airspeed.
//      The autopilot of F6 flies like ArduPilot's PosHold mode: a
//      deflected stick commands a lean angle, whose steady state is an
//      AIRSPEED (the tilt balances the drag of the air going past), so
//      the stick's velocity is taken relative to the air: the drone's
//      ground velocity is the commanded airspeed plus the wind. With
//      the sticks centred the autopilot holds the ground position (GPS,
//      leaning into the wind). Between the two, a stick under
//      FLIGHT.airStick (0.15) adds that fraction of the wind, so the
//      command never jumps. The wind therefore pushes the drone while it
//      is flown: a headwind slows it over the ground (same power per
//      second, more seconds per metre, so more heat per metre), a
//      tailwind speeds it, a crosswind carries it sideways and the pilot
//      must crab into it, and the gusts (wind.js W2) are felt as surges.
//      Landing stays fair: let go and it holds over the pad.
//      No wind (w = null, every map that does not define one), or a wind
//      of exactly zero, gives the same numbers as before, bit for bit.
//
// Coordinates: x east, y up, z south (three.js convention).
// ============================================================

import { THROTTLE_DATA, THRUST_DATA, POWER_DATA, aircraftMass, propellerDiskArea } from "./params.js";
import { throttleForThrust, interp } from "./thermal.js";

export const FLIGHT = {
  cdA: 0.05,                 // m^2   (F4)
  maxTiltRad: (35 * Math.PI) / 180, // (F5)
  velocityTau: 0.6,          // s     (F6)
  maxHorizontalSpeed: 16,    // m/s   command limit
  boostSpeed: 24,            // m/s   command limit while boosting (races): drag power grows ~v^3
  maxClimbRate: 4,           // m/s
  maxSinkRate: 5,            // m/s   commanded (F3 may limit it further); large multirotors cap
                             //       vertical descent near 5 m/s to stay clear of vortex ring state
  yawRate: 1.6,              // rad/s
  idleThrottle: 0.30,        // F3b
  airStick: 0.15,            // F8: stick deflection from which the stick flies the air (PosHold)
};

// Total thrust limits [N]. min = assumed idle (F3b); dataMin = lowest
// published test point; max = highest published test point.
export function thrustLimits(P) {
  const k = P.system.n_motors * P.system.newtons_per_kgf;
  const slope = (THRUST_DATA[1] - THRUST_DATA[0]) / (THROTTLE_DATA[1] - THROTTLE_DATA[0]); // kgf per unit throttle
  const idleKgf = THRUST_DATA[0] - slope * (THROTTLE_DATA[0] - FLIGHT.idleThrottle);
  return { min: idleKgf * k, dataMin: THRUST_DATA[0] * k, max: THRUST_DATA[THRUST_DATA.length - 1] * k };
}

export function makeFlightState({ x = 0, y = 0, z = 0, yaw = 0 } = {}) {
  return {
    pos: { x, y, z },
    vel: { x: 0, y: 0, z: 0 },
    yaw,
    airborne: false,
    thrust: { x: 0, y: 0, z: 0 }, // total rotor thrust vector [N]
    throttle: 0,                  // 0 while the motors are stopped on the ground
    saturated: false,             // true when the request exceeded thrust/tilt limits
    powerRatio: 1,                // P / P_hover at the current thrust (F7)
    belowData: false,             // thrust below the lowest test point (F3/F3b)
  };
}

// Clamp a thrust vector to the tilt cone and magnitude limits.
function limitThrust(T, Tmin, Tmax, maxTilt) {
  let { x, y, z } = T;
  let saturated = false;
  if (y < 1e-6) { y = 1e-6; saturated = true; } // rotors cannot push downward
  const h = Math.hypot(x, z);
  const hMax = y * Math.tan(maxTilt);
  if (h > hMax) { const s = hMax / h; x *= s; z *= s; saturated = true; }
  let mag = Math.hypot(x, y, z);
  if (mag > Tmax) { const s = Tmax / mag; x *= s; y *= s; z *= s; saturated = true; mag = Tmax; }
  if (mag < Tmin) { const s = Tmin / mag; x *= s; y *= s; z *= s; saturated = true; }
  return { T: { x, y, z }, saturated };
}

// Advance the flight state by dt.
//  input.forward, input.right in [-1, 1]  (relative to heading)
//  input.climb in [-1, 1], input.yaw in [-1, 1]
//  groundHeight(x, z) -> surface height under the drone [m]
//  wind {x, y, z} -> air velocity at the drone [m/s] (F8), or null
// Returns the throttle fraction used during this step (0 = motors
// stopped), which is what the thermal model consumes.
export function stepFlight(state, input, dt, P, groundHeight = () => 0, wind = null) {
  const m = aircraftMass(P);
  const g = P.system.gravity;
  const rho = P.system.air_density;
  const { min: Tmin, max: Tmax, dataMin } = thrustLimits(P);

  state.yaw += (input.yaw ?? 0) * FLIGHT.yawRate * dt;

  const ground = groundHeight(state.pos.x, state.pos.z);
  const wantsUp = (input.climb ?? 0) > 0.05;

  // Parked: motors stopped until the pilot commands a climb.
  if (!state.airborne) {
    state.pos.y = ground;
    state.vel = { x: 0, y: 0, z: 0 };
    if (!wantsUp) {
      state.throttle = 0;
      state.thrust = { x: 0, y: 0, z: 0 };
      state.saturated = false;
      return 0;
    }
    state.airborne = true;
  }

  // Commanded velocity in world frame (heading = yaw; forward is -z at yaw 0)
  const sin = Math.sin(state.yaw), cos = Math.cos(state.yaw);
  const f = clamp(input.forward ?? 0, -1, 1), r = clamp(input.right ?? 0, -1, 1);
  // Boost only raises the commanded speed; the thrust, power and heat it
  // takes are worked out like any other flight state.
  const vmax = input.boost ? FLIGHT.boostSpeed : FLIGHT.maxHorizontalSpeed;
  let cx = (-sin * f + cos * r) * vmax;
  let cz = (-cos * f - sin * r) * vmax;
  const ch = Math.hypot(cx, cz);
  if (ch > vmax) { cx *= vmax / ch; cz *= vmax / ch; }
  // Wind (F8, PosHold): a deflected stick flies relative to the AIR, so
  // the drone's ground velocity is the commanded airspeed plus the wind;
  // centred, the autopilot holds the ground position. In between (stick
  // under FLIGHT.airStick) the two blend linearly, so there is no jump.
  if (wind) {
    const k = Math.min(1, Math.hypot(f, r) / FLIGHT.airStick);
    if (k > 0 && (wind.x !== 0 || wind.z !== 0)) { cx += k * wind.x; cz += k * wind.z; }
  }
  const c = clamp(input.climb ?? 0, -1, 1);
  const cy = c >= 0 ? c * FLIGHT.maxClimbRate : c * FLIGHT.maxSinkRate;

  // Desired acceleration (F6)
  const v = state.vel;
  const ad = { x: (cx - v.x) / FLIGHT.velocityTau, y: (cy - v.y) / FLIGHT.velocityTau, z: (cz - v.z) / FLIGHT.velocityTau };

  // Drag (F4) on the air-relative velocity (F8; u is v itself in calm air)
  const u = wind ? { x: v.x - wind.x, y: v.y - wind.y, z: v.z - wind.z } : v;
  const speed = Math.hypot(u.x, u.y, u.z);
  const kD = 0.5 * rho * FLIGHT.cdA * speed;
  const D = { x: -kD * u.x, y: -kD * u.y, z: -kD * u.z };

  // Required thrust: T = m (a + g) - D, then apply limits (F3, F5)
  const Treq = { x: m * ad.x - D.x, y: m * (ad.y + g) - D.y, z: m * ad.z - D.z };
  let { T, saturated } = limitThrust(Treq, Tmin, Tmax, FLIGHT.maxTiltRad);

  // Power limit (F7): if the inflow condition needs more than full
  // electrical power, scale the thrust down to what full power gives.
  let mag = clamp(Math.hypot(T.x, T.y, T.z), Tmin, Tmax);
  const inflow = rotorInflow(u, T, mag);
  const nMot = P.system.n_motors;
  const magCap = Math.max(Tmin, nMot * maxThrustPerMotor(inflow.va, inflow.ve, P));
  if (mag > magCap) {
    const k = magCap / mag;
    T = { x: T.x * k, y: T.y * k, z: T.z * k };
    mag = magCap;
    saturated = true;
  }
  const throttle = throttleForFlight(mag / nMot, inflow.va, inflow.ve, P);
  state.powerRatio = powerRatio(mag / nMot, inflow.va, inflow.ve, P);
  state.belowData = mag < dataMin - 1e-9;

  // Semi-implicit Euler on the actual (limited) forces
  const a = { x: (T.x + D.x) / m, y: (T.y + D.y) / m - g, z: (T.z + D.z) / m };
  v.x += a.x * dt; v.y += a.y * dt; v.z += a.z * dt;
  state.pos.x += v.x * dt; state.pos.y += v.y * dt; state.pos.z += v.z * dt;

  // Touchdown: on the surface and not climbing -> land, motors stop.
  const surface = groundHeight(state.pos.x, state.pos.z);
  if (state.pos.y <= surface) {
    state.pos.y = surface;
    if (v.y < 0) v.y = 0;
    if (!wantsUp && Math.hypot(v.x, v.z) < 2.5) {
      state.airborne = false;
      state.vel = { x: 0, y: 0, z: 0 };
    }
  }

  state.thrust = T;
  state.saturated = saturated;
  state.throttle = throttle;
  return throttle;
}

// Axial (along thrust, + = air entering the disk from above, i.e.
// climbing) and edgewise components of the aircraft's velocity through
// the air (F8: relative to the wind).
export function rotorInflow(v, T, mag = Math.hypot(T.x, T.y, T.z)) {
  if (!(mag > 0)) return { va: 0, ve: 0 };
  const va = (v.x * T.x + v.y * T.y + v.z * T.z) / mag;
  const speed2 = v.x * v.x + v.y * v.y + v.z * v.z;
  return { va, ve: Math.sqrt(Math.max(0, speed2 - va * va)) };
}

export function hoverInducedVelocity(thrustPerMotor, P) {
  return Math.sqrt(thrustPerMotor / (2 * P.system.air_density * propellerDiskArea(P.system)));
}

// Glauert induced velocity: solves vi * sqrt(Ve^2 + (Va + vi)^2) = vh^2.
// The left side increases monotonically in vi on [0, vh] for Va >= 0,
// so bisection converges to machine precision.
export function inducedVelocity(vh, va, ve) {
  const a = Math.max(0, va);
  let lo = 0, hi = vh;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if (mid * Math.sqrt(ve * ve + (a + mid) * (a + mid)) > vh * vh) hi = mid; else lo = mid;
  }
  return 0.5 * (lo + hi);
}

// P / P_hover at the same thrust (F7)
export function powerRatio(thrustPerMotor, va, ve, P) {
  const vh = hoverInducedVelocity(thrustPerMotor, P);
  const a = Math.max(0, va);
  if (a === 0 && ve === 0) return 1;
  return (a + inducedVelocity(vh, a, ve)) / vh;
}

// Pure axial climb (kept for clarity and the quiz)
export function climbPowerRatio(thrustPerMotor, vAxial, P) {
  return powerRatio(thrustPerMotor, vAxial, 0, P);
}

// Electrical power per branch for a thrust in a given inflow condition.
export function powerForFlight(thrustPerMotor, va, ve, P) {
  const tStatic = throttleForThrust(thrustPerMotor, P.system);
  return interp(tStatic, THROTTLE_DATA, POWER_DATA) * powerRatio(thrustPerMotor, va, ve, P);
}
export const powerForThrustAndClimb = (thrustPerMotor, vAxial, P) => powerForFlight(thrustPerMotor, vAxial, 0, P);

// Largest thrust per motor full published power (415 W) can sustain
// in this inflow condition (bisection; power rises with thrust).
export function maxThrustPerMotor(va, ve, P) {
  const k = P.system.newtons_per_kgf;
  let lo = THRUST_DATA[0] * k, hi = THRUST_DATA[THRUST_DATA.length - 1] * k;
  // drive_eta: the water level's geared drive passes her motor's full power
  // through a 94.9 % direct path (aquatic.js W20); every other drone: 1
  const pMax = POWER_DATA[POWER_DATA.length - 1] * (P.system.drive_eta ?? 1);
  // coax_kappa: the water level's Naviator layout (aquatic.js W22): a coaxial pair's rotor needs
  // (kappa - 1) more of its ideal induced power (hover form) on top of her table's; every other drone: 1
  const kappa = P.system.coax_kappa ?? 1, A = (Math.PI * P.system.propeller_diameter ** 2) / 4;
  const need = (T) => powerForFlight(T, va, ve, P)
    + (kappa > 1 ? ((kappa - 1) * T ** 1.5) / Math.sqrt(2 * P.system.air_density * A) / (P.esc.efficiency * P.motor.efficiency) : 0);
  if (need(hi) <= pMax) return hi;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if (need(mid) > pMax) hi = mid; else lo = mid;
  }
  return lo;
}
export const maxThrustPerMotorAtClimb = (vAxial, P) => maxThrustPerMotor(vAxial, 0, P);

// Throttle whose published electrical power equals the required power,
// held inside the published 0.50-1.00 data range.
export function throttleForFlight(thrustPerMotor, va, ve, P) {
  // Below the lowest test point (F3b): the thermal model gets the 0.50 point.
  if (thrustPerMotor < THRUST_DATA[0] * P.system.newtons_per_kgf) return THROTTLE_DATA[0];
  const tStatic = throttleForThrust(thrustPerMotor, P.system);
  if (Number.isNaN(tStatic)) return tStatic;
  const power = interp(tStatic, THROTTLE_DATA, POWER_DATA) * powerRatio(thrustPerMotor, va, ve, P);
  const pMax = POWER_DATA[POWER_DATA.length - 1], pMin = POWER_DATA[0];
  if (power >= pMax) return THROTTLE_DATA[THROTTLE_DATA.length - 1];
  if (power <= pMin) return THROTTLE_DATA[0];
  return interp(power, POWER_DATA, THROTTLE_DATA);
}
export const throttleForThrustAndClimb = (thrustPerMotor, vAxial, P) => throttleForFlight(thrustPerMotor, vAxial, 0, P);

// Pitch / roll angles implied by the thrust vector, for rendering.
export function attitude(state) {
  const T = state.thrust;
  if (T.y <= 0) return { pitch: 0, roll: 0 };
  const sin = Math.sin(state.yaw), cos = Math.cos(state.yaw);
  // Rotate horizontal thrust into the body frame
  const fwd = -sin * T.x - cos * T.z;  // component along heading
  const right = cos * T.x - sin * T.z;
  return { pitch: -Math.atan2(fwd, T.y), roll: -Math.atan2(right, T.y) };
}

export function hoverThrottle(P) {
  return throttleForThrust((aircraftMass(P) * P.system.gravity) / P.system.n_motors, P.system);
}

function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
