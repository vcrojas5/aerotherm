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
//      30 A continuous current and its supply voltage, maxWaterThrust
//      (41.5 N at rest at k_CT = 1), so propellerOperatingPoint never
//      extrapolates. W19: that most thrust falls as the water comes into
//      the props faster (the advance ratio J = V/(nD): a 15x5 prop stops
//      pushing at J = 0.40), so the top speed is where it meets the drag:
//      0.89 m/s on her props (direct drive), 1.76 m/s through the R5b
//      water gear (W20). V is the velocity along the thrust (the axial
//      inflow), never below 0 (backing into the flow is not credited).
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
//  SW2 Thrust acts only along the body's rotor axis b (the four props are
//      fixed-pitch and coaxial with it), either way (reversible props,
//      3D-mode ESCs, W7): T = T_b b, with T_b the thrust along b nearest
//      to the force F the autopilot asks for (in open water the projection
//      F . b of Mellinger & Kumar's controller; near the surface SW6), and
//      |T_b| <= n Tmax less the moment trim (SW7). To push where F is
//      needed the controller tilts b toward +-F (SW5). Under water the net
//      vertical force is small (the tank trims +-2 N) and drag is large,
//      so a fast swim pitches the body over until the rotor axis is
//      horizontal, as the Loon Copter swims with its rotors perpendicular
//      to the surface [A1 §5.2.4]; holding depth it stays level. Drag is
//      quadratic in body axes (W10, as in Fossen's diagonal damping):
//      C_dA,v = 0.10 m^2 along b (props and arms flat on to the flow),
//      0.05 m^2 across it; so with the axis along the motion the flat-out
//      speed is 1.8 m/s, not the 2.5 m/s of a level body (§5.4).
//  SW3 Geometry, from the gear bottom (flight.pos, as flight.js): the
//      wetted parts (pod, hull) span 0.24 m, and buoyancy, added mass and
//      water drag grow linearly with the depth of that span; the prop
//      discs sit 0.31 m up (render/droneParts.js layout: props top-
//      mounted, which the spec's float-and-fly exit needs, §5.2). Level
//      geometry; tilted, the highest prop is what ventilates (SW6).
//  SW4 The piston tank's pump moves 20 ml/s (estimate; a small 6 W pump,
//      Loon [A1]) and only with its inlet under water.
//  SW5 The attitude follows the force: b turns toward the chosen +-F at
//      most 45 deg/s (first order, 0.15 s, inside that limit): about the
//      shortest arc while both ends are above horizontal, else by tilt and
//      lean separately (so it never swings through upside down). 45 deg/s:
//      Loon's rotor-pulsed recovery under water ran about 50 deg/s and its
//      ballast-only tilt about 10 deg/s ([A1] Fig. 17); the prop discs'
//      damping broadside allows 1.8-5 rad/s for a 9 N m control moment
//      (estimate), so it is the controller's limit, not the rotors'. The
//      sign: the one needing the least turn, plus 5x any part of the force
//      a 135 deg tilt cap leaves undelivered, plus up to 240 deg for
//      reversed thrust that pushes along the commanded horizontal motion
//      (the stick's, steady; the drone's own velocity wobbles at a slow
//      swim and let the sign chatter): the props reverse to
//      brake and to sink, not to swim (fixed-pitch props are cambered for
//      forward thrust), so it swims nose first; 10 deg of hysteresis. Under
//      about 1 N of demand (0.25 N a motor, ~23 rpm: under W7's ~50 rpm
//      floor) the target eases to level (weight (|F| / 1 N)^2). Yaw stays
//      the stick's, at the air rate.
//  SW6 Near the surface: while the props (level) are less than 0.39 m
//      under the ventilation zone (the highest prop's largest rise pitching
//      over, 0.24 m on a diagonal lean, plus a 0.15 m margin; it leaves
//      0.3 m deeper) the controller keeps the drone level and turns a
//      horizontal demand into a dive of up to 20 N (Loon too submerged
//      before it tilted, [A1] §5.2.3); asked to climb there, it only climbs
//      (the breach is straight up). Over the next metre the thrust weighs a
//      vertical error 10x (tapering to 1x) a horizontal one (weighted
//      least squares, as in ROV thrust allocation [Fossen 2011]), so
//      pitching over cannot lift it back. If a tilted prop reaches the zone anyway
//      (the highest prop, topPropDepth), the motors stop as at W8.
//  SW7 Hydrostatic moment: the centres of mass and buoyancy from the parts'
//      heights (bodyCentres: render/droneParts.js, refitParts.js). The
//      buoyant pod (845 kg/m^3) and hull hang lowest and the dense motors
//      and frame sit on top, so the centre of mass is 1.6-2.2 cm ABOVE the
//      centre of buoyancy: top-heavy, not bottom-heavy (Loon put its
//      ballast cylinder low to make its own the other way, [A1] §3.2).
//      Tilted by theta it needs B GB sin(theta) of trim (<= 1.5 N m: up to
//      1.6 N per motor on a fore-aft lean, 2.3 N on a diagonal, as a +-
//      split), taken off the thrust limit so the most loaded motor stays
//      inside 30 A. The thermal model is fed the mean thrust per motor (so
//      the battery's current is right): at full stick that motor runs
//      28.9 A and settles 1.8 K under the most loaded one's 30 A; the total
//      I^2 heat is 0.13 % more than the model's. With the motors stopped
//      (W8: at the surface, where the waterplane keeps it upright) it eases
//      back to level; a deep cut-out's slow capsize is not modelled.

// Coordinates: x east, y up, z south (three.js convention), as flight.js.
// ============================================================

import { refitMass, displacedVolume, seaRho, maxWaterThrust, CIRCUIT, DUBAI, entryImpact, inVentilationZone, hullVolume } from "./aquatic.js";

// W19: the most thrust per motor at an axial inflow V, tabulated once per
// drone every TMAX_DV up to TMAX_VMAX (maxWaterThrust bisects the current
// and voltage limits, too slow to run every step). Between two entries the
// LOWER is used: T_max falls with V, so the cap is never above the exact
// limit (a linear blend overshot it by up to 0.25 N a motor where it
// reaches zero, asking 30.2 A of a 30 A motor); it is at most one step low.
const TMAX_DV = 0.005, TMAX_VMAX = 4.0;
function thrustTable(P, circuit, refit, sea) {
  const n = Math.round(TMAX_VMAX / TMAX_DV) + 1, t = new Float64Array(n);
  for (let i = 0; i < n; i++) t[i] = maxWaterThrust(P, circuit, { speed: i * TMAX_DV, refit, sea });
  return t;
}
export function tmaxAt(model, advance) {
  const t = model.tmaxTable, x = Math.max(0, advance) / TMAX_DV, i = Math.floor(x);
  if (i >= t.length - 1) return t[t.length - 1];
  return x === i ? t[i] : Math.min(t[i], t[i + 1]);
}
import { sinkMass } from "./params.js";
import { FLIGHT } from "./flight.js";

export const SWIM = {
  cdA: 0.05,             // m^2   W10, forward and sideways (her F4): across the rotor axis
  cdAVertical: 0.10,     // m^2   W10, vertical (estimate): along the rotor axis (SW2)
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
  tiltRate: Math.PI / 4, // rad/s SW5: 45 deg/s, the attitude's rate limit
  tiltTau: 0.15,         // s     SW5: first-order approach inside that limit
  levelForce: 1.0,       // N     SW5: under this demand the attitude eases to level (0.25 N a motor: under W7's ~50 rpm floor)
  maxTilt: (3 * Math.PI) / 4,     // SW5: 135 deg from upright at most (a steep dive nose first)
  misalignCost: 5,                // SW5: each degree the cap leaves the axis off the force weighs as 5 degrees of turn (it lasts)
  reverseCost: (4 * Math.PI) / 3, // SW5: reversed thrust to swim costs 240 deg of turn (more than any turn: it swims nose first)...
  reverseForce: 10,               // N    SW5: ...at full weight from 10 N pushing along the COMMANDED horizontal motion (not the drone's own velocity, which wobbles at a slow swim and let the sign chatter, W19); braking or sinking, none
  signHold: Math.PI / 18,         // SW5: 10 deg of hysteresis on the thrust's sign
  surfaceMargin: 0.15,            // m    SW6: kept between the highest prop and the ventilation zone
  surfaceHyst: 0.3,               // m    SW6: it leaves the near-surface mode this much deeper than it entered it
  diveForce: 20,                  // N    SW6: the most a horizontal demand there pushes it down (about 0.6 m/s)
  depthWeight: 10,                // SW6: just below that, the thrust weighs a vertical error 10x a horizontal one (1x a metre deeper)
};

// SW7: heights of the parts' centres above the gear bottom (m), from the
// drawn drone: the frame centre is GROUND_CLEARANCE (0.26 m) up
// (render/droneParts.js layout(): motors 31 mm above it; refitParts.js
// refitLayout(): hull axis 75 mm below it, the pod's 193 mm below; the
// props are SW3's 0.31 m). Wiring and mounts (saddle clamps) between the
// plates and the hull: estimate. test/swim.test.js checks them against
// the renderer's layout.
export const PARTS_Y = { frame: 0.26, motor: 0.2913, prop: SWIM.propHeight, hull: 0.1848, pod: 0.0667, wiring: 0.23 };

// Everything that stays fixed for one drone in one sea.
export function makeSwim({ P, refit, sea = DUBAI, circuit = CIRCUIT }) {
  if (refit.hull === "none") throw new Error("The open drone cannot swim: it needs the pressure hull (§5.2).");
  const rho = seaRho(sea), n = P.system.n_motors;
  const tmaxTable = thrustTable(P, circuit, refit, sea);
  // m/s, all thrust along the motion with the rotor axis horizontal: the
  // flow meets the props and arms flat on (SW2, C_dA,v): where n T_max(V)
  // meets the drag (W19): 0.89 m/s direct, 1.76 m/s geared
  let lo = 0, hi = TMAX_VMAX;
  for (let k = 0; k < 60; k++) {
    const v = 0.5 * (lo + hi);
    if (n * tmaxAt({ tmaxTable }, v) >= 0.5 * rho * SWIM.cdAVertical * v * v) lo = v; else hi = v;
  }
  return {
    P, refit, sea, circuit, rho, n, g: P.system.gravity,
    tmaxTable,
    Tmax: tmaxTable[0],                     // N per motor at rest (the current or voltage limit)
    maxSpeed: lo,
    arm: P.system.wheelbase / 2 / Math.SQRT2,   // m: each motor's offset along the body's x and z (X frame)
    // m (SW6): how far under the ventilation zone the props (level) must be to
    // pitch over anywhere: the highest prop's largest rise (a diagonal lean,
    // about the centre of mass, pod aboard or not) plus the margin
    surfaceDepth: SWIM.surfaceMargin + Math.max(...[true, false].map((pod) => {
      const c = SWIM.propHeight - bodyCentres(P, { ...refit, pod }, 0.5).cg, e = P.system.wheelbase / 2;
      return Math.hypot(c, e) - c;
    })),
  };
}

// SW7: the heights of the centre of mass and of buoyancy above the gear
// bottom, for the same parts and volumes as refitMass / displacedVolume
// (aquatic.js §5.1-§5.2): every mass and every displaced litre at its
// part's height. The tank's water sits in the hull; the film (W16) is
// put there too (grams).
export function bodyCentres(P, r, fill = 0, water = 0) {
  const { system: s, heatsink, fan, battery, esc } = P, Y = PARTS_Y;
  const m = [
    [s.frame_mass, Y.frame],
    [s.n_motors * (s.motor_installed_mass + (r.potting !== "none" ? r.potting_mass_per_motor : 0)), Y.motor],
    [s.n_motors * s.propeller_mass, Y.prop],
    [battery.mass + s.n_escs * esc.mass + s.n_heatsinks * sinkMass(heatsink) + (r.fans ? s.n_fans * fan.mass : 0) + s.avionics_mass + water, Y.hull],
    [s.wiring_mass + s.mounting_mass, Y.wiring],
    [r.pod ? s.payload_mass : 0, Y.pod],
    [({ acrylic: r.hull_tube_mass_acrylic, aluminium: r.hull_tube_mass_aluminium }[r.hull] ?? 0) + 2 * r.flange_mass + r.end_cap_mass + r.penetrator_mass, Y.hull],
    [r.ballast ? r.ballast_mass : 0, Y.hull],
  ];
  const v = [
    [s.frame_mass / 1550.0, Y.frame],
    [(s.n_motors * 0.150) / 6000.0, Y.motor],
    [(s.n_motors * s.propeller_mass) / 1500.0, Y.prop],
    [(s.n_heatsinks * sinkMass(heatsink)) / 2700.0 + (r.ballast ? r.ballast_mass / 2000.0 : 0) + hullVolume(r) - (r.ballast ? (fill - 0.5) * r.tank_volume : 0), Y.hull],
    [s.wiring_mass / 3000.0 + s.mounting_mass / 2000.0, Y.wiring],
    [r.pod ? r.pod_volume : 0, Y.pod],
  ];
  const centre = (list) => { let a = 0, b = 0; for (const [w, y] of list) { a += w; b += w * y; } return { total: a, y: b / a }; };
  const cm = centre(m), cv = centre(v);
  return { cg: cm.y, cb: cv.y, mass: cm.total, volume: cv.total };
}

// The drone's mass and displacement now: tank `fill` (0 blown .. 1 full),
// the pod aboard or handed over, `water` kg of film on the parts.
export function swimBody(model, { fill = 0, pod = true, water = 0 } = {}) {
  const { P, refit, rho, g } = model;
  const r = pod === refit.pod ? refit : { ...refit, pod };
  const mass = refitMass(r, P, water);
  const volume = displacedVolume(r, fill, P);
  const { cg, cb } = bodyCentres(P, r, fill, water);
  return {
    mass, volume, fill, pod,
    weight: mass * g,
    buoyancy: rho * g * volume,
    net: rho * g * volume - mass * g,       // N, + rises (netBuoyancy)
    addedMass: SWIM.addedMassCoeff * rho * volume,
    cg, cb,                                 // m above the gear bottom (SW7)
    gb: cg - cb,                            // m: + the centre of mass above the centre of buoyancy (top-heavy)
  };
}

// SW3: how much of the drone's wetted span is under the surface.
export const submergedFraction = (y, level = 0) => Math.min(1, Math.max(0, (level - y) / SWIM.wetHeight));
// depth of the prop discs under the surface (negative: above it), level
export const propDepth = (y, level = 0) => level - (y + SWIM.propHeight);
// W8: the props are deep enough for water thrust
export const motorsCanSwim = (y, level, system) => propDepth(y, level) >= system.propeller_diameter / 2;
export const inVentZone = (y, level, system) => inVentilationZone(propDepth(y, level), system);

// ---------------------------------------------------------------- attitude (SW2, SW5-SW7)
const UP = Object.freeze({ x: 0, y: 1, z: 0 });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const angleBetween = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
// the attitude's tilt from upright (rad)
export const tiltOf = (axis) => (axis ? Math.acos(Math.max(-1, Math.min(1, axis.y))) : 0);

// Where the rotor axis leans (a horizontal unit vector), and the X frame's
// lever arms about the tilt axis for that lean, from the heading `yaw`:
//   reach  the furthest motor's offset along the lean (what rises most)
//   sum    the four offsets' sum (what a +-dT split turns the body with)
function lean(axis, yaw) {
  const h = Math.hypot(axis.x, axis.z);
  if (h < 1e-12) return { hx: 0, hz: 0, along: 0, across: 0 };
  const hx = axis.x / h, hz = axis.z / h;
  // the lean in the body's own frame: x right (cos yaw, 0, -sin yaw), z back (sin yaw, 0, cos yaw)
  const across = Math.abs(hx * Math.cos(yaw) - hz * Math.sin(yaw)), along = Math.abs(hx * Math.sin(yaw) + hz * Math.cos(yaw));
  return { hx, hz, across, along };
}
const reachOf = (l, arm) => arm * (l.across + l.along);
const leverSum = (l, arm) => 4 * arm * Math.max(l.across, l.along, 1e-9);

// Height of the highest prop disc above the gear bottom's level-frame
// reference, for the rotor axis `axis`: the body turns about its centre
// of mass (cg up from the gear bottom); a point c up the axis and e along
// the lean ends at c cos(theta) - e sin(theta) (SW6).
export function topPropHeight(axis, yaw, cg, arm) {
  const th = tiltOf(axis), c = SWIM.propHeight - cg;
  if (th < 1e-12) return SWIM.propHeight;
  return cg + c * Math.cos(th) + reachOf(lean(axis, yaw), arm) * Math.sin(th);
}
// the highest prop's depth under the surface (the level drone: propDepth)
export const topPropDepth = (state, level, body, model) => level - (state.pos.y + topPropHeight(state.axis ?? UP, state.yaw, body.cg, model.arm));
// W8 with the attitude: every prop deep enough (SW6)
export const motorsCanSwimTilted = (state, level, body, model) => topPropDepth(state, level, body, model) >= model.P.system.propeller_diameter / 2;

// SW5: the rotor axis the controller wants for the force F, from the axis b
// it has now and the velocity v; returns { dir, sign }. For each sign the
// axis +-F (tilted back to maxTilt if past it) costs the turn to get there,
// plus 5x what that cap leaves undelivered (it lasts), plus, for reversed
// thrust, up to 240 deg as far as the force pushes along the motion: the
// props reverse to brake and to sink, not to swim (fixed-pitch props are
// cambered for forward thrust). The sign held now gets 10 deg of
// hysteresis. Every term is continuous in F, so the choice cannot chatter.
function steer(F, b, signPrev, cmd) {
  const Fm = Math.hypot(F.x, F.y, F.z);
  if (Fm < 1e-9) return { dir: UP, sign: signPrev };
  const u = { x: F.x / Fm, y: F.y / Fm, z: F.z / Fm };
  // "to swim": along the pilot's commanded horizontal motion (the drone's
  // own velocity wobbles at a slow swim; the command does not). No command
  // (braking) or a vertical one (sinking): reversing costs nothing.
  const ch = Math.hypot(cmd.x, cmd.z), along = ch > 1e-9 ? Math.max(0, (F.x * cmd.x + F.z * cmd.z) / ch) : 0;
  let best = null;
  const reverse = SWIM.reverseCost * Math.min(1, along / SWIM.reverseForce);
  for (const s of [1, -1]) {
    const d = { x: s * u.x, y: s * u.y, z: s * u.z };
    if (d.y < 0 && Math.hypot(d.x, d.z) < 1e-6) continue;          // straight down: only the other sign
    const dc = capTilt(d, SWIM.maxTilt);
    const cost = angleBetween(b, dc) + SWIM.misalignCost * angleBetween(dc, d) + (s < 0 ? reverse : 0) - (s === signPrev ? SWIM.signHold : 0);
    if (!best || cost < best.cost) best = { s, d: dc, cost };
  }
  // ease to level under the tank's trim force (quadratic: a small demand barely tilts it)
  const w = Math.min(1, Fm / SWIM.levelForce) ** 2;
  const d = { x: best.d.x * w, y: best.d.y * w + (1 - w), z: best.d.z * w };
  const n = Math.hypot(d.x, d.y, d.z);
  return { dir: { x: d.x / n, y: d.y / n, z: d.z / n }, sign: best.s };
}

// Tilt `dir` back toward upright until it is at most `max` from it.
function capTilt(dir, max) {
  const th = tiltOf(dir);
  if (th <= max) return dir;
  const h = Math.hypot(dir.x, dir.z);
  if (h < 1e-12) return UP;
  return { x: (dir.x / h) * Math.sin(max), y: Math.cos(max), z: (dir.z / h) * Math.sin(max) };
}

// Turn the unit vector b toward `target` by at most `step` rad. Both in
// the upper hemisphere (tilt <= 90 deg): about the shortest arc, which stays
// there. Otherwise (a dive past horizontal) by tilt and lean direction
// separately, so the axis never passes tilts beyond the two ends (the
// shortest arc between two leans past horizontal would swing it under).
function turnToward(b, target, step, yaw) {
  const err = angleBetween(b, target);
  if (err <= step || err < 1e-12) return { ...target };
  if (b.y >= 0 && target.y >= 0) {
    let k = { x: b.y * target.z - b.z * target.y, y: b.z * target.x - b.x * target.z, z: b.x * target.y - b.y * target.x };
    let kn = Math.hypot(k.x, k.y, k.z);
    if (kn < 1e-9) { k = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) }; kn = 1; }   // opposite: over the body's right axis
    k = { x: k.x / kn, y: k.y / kn, z: k.z / kn };
    const c = Math.cos(step), s = Math.sin(step);
    const kxb = { x: k.y * b.z - k.z * b.y, y: k.z * b.x - k.x * b.z, z: k.x * b.y - k.y * b.x };
    const kb = dot(k, b);
    const out = { x: b.x * c + kxb.x * s + k.x * kb * (1 - c), y: b.y * c + kxb.y * s + k.y * kb * (1 - c), z: b.z * c + kxb.z * s + k.z * kb * (1 - c) };
    const n = Math.hypot(out.x, out.y, out.z);
    return { x: out.x / n, y: out.y / n, z: out.z / n };
  }
  const t0 = tiltOf(b), t1 = tiltOf(target);
  let a0 = Math.atan2(b.x, b.z), a1 = Math.atan2(target.x, target.z);
  if (t0 < 1e-6) a0 = a1; else if (t1 < 1e-6) a1 = a0;
  const da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)), dt = t1 - t0;
  // the path's length, with the largest sin(tilt) on it (so no step is longer than `step`)
  const sMax = (t0 - Math.PI / 2) * (t1 - Math.PI / 2) <= 0 ? 1 : Math.max(Math.sin(t0), Math.sin(t1));
  const f = Math.min(1, step / Math.hypot(dt, sMax * da));
  const th = t0 + f * dt, az = a0 + f * da;
  return { x: Math.sin(th) * Math.sin(az), y: Math.cos(th), z: Math.sin(th) * Math.cos(az) };
}

// The impact of entering the water at `speed` (§5.6, order of magnitude).
export function entryShock(speed, mass, model) {
  const { g } = entryImpact(speed, SWIM.entryRadius, mass, model.sea, model.P.system);
  return { speed, g, hard: speed > SWIM.safeEntry };
}

// One step under (or at) the water. `state` is the flight state
// (flight.js makeFlightState), so the renderer and the session read
// both media the same way; under water it also carries the rotor axis
// state.axis (a unit vector, world frame; set to upright on the first
// step) and the thrust's sign state.thrustSign (+1 forward, -1 reversed).
//   input.forward, right, yaw, climb in [-1, 1] (as stepFlight)
//   opts.level      water surface height
//   opts.motors     false: props stopped (ventilation zone, entry)
//   opts.ground(x, z, y) -> the solid surface under the drone (seabed, a
//                   ruin's top), or -Infinity
//   opts.maxSpeed   optional cap on the commanded speed (m/s)
// Returns { thrustPerMotor (N, the mean of the four), speed (m/s),
// depth (props, m), saturated, net, tilt (rad), trim (N per motor, SW7),
// demand (N, the force the autopilot asked for) }.
export function stepSwim(state, input, dt, model, body, { level = 0, motors = true, ground = () => -Infinity, maxSpeed = Infinity } = {}) {
  const { rho, n } = model;
  let advance = 0;
  const v = state.vel;
  if (!state.axis) { state.axis = { ...UP }; state.thrustSign = 1; }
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
  // W10 in body axes (SW2): in water on the submerged share, C_dA,v along
  // the rotor axis and C_dA across it; in air (F4) on the rest
  const b0 = state.axis;
  const kw = 0.5 * rho * s, ka = 0.5 * model.P.system.air_density * (1 - s) * FLIGHT.cdA;
  const sp = Math.hypot(v.x, v.y, v.z), vb = dot(v, b0);
  const kh = kw * SWIM.cdA + ka, kv = kw * (SWIM.cdAVertical - SWIM.cdA);
  const D = {
    x: -sp * (kh * v.x + kv * vb * b0.x),
    y: -sp * (kh * v.y + kv * vb * b0.y),
    z: -sp * (kh * v.z + kv * vb * b0.z),
  };

  // the force the autopilot asks for (drag, the net buoyancy and the
  // added-mass acceleration), as before; only its direction is new
  let F = { x: 0, y: 0, z: 0 };
  if (motors) {
    const ad = { x: (cx - v.x) / SWIM.tau, y: (cy - v.y) / SWIM.tau, z: (cz - v.z) / SWIM.tau };
    F = { x: M * ad.x - D.x, y: M * ad.y - D.y - hydro, z: M * ad.z - D.z };
  }

  // SW5: the attitude follows that force (rate-limited); level with the motors stopped.
  // SW6: next to the surface it stays level and turns a horizontal demand
  // into a dive (Loon too submerged before it tilted, [A1] §5.2.3): while
  // the props (level) are less than `surfaceDepth` under the ventilation
  // zone (the most the highest prop can rise pitching over, 0.24 m on a
  // diagonal lean, plus a 0.15 m margin); it leaves that mode 0.3 m deeper.
  // Asked to climb there, it only climbs (the breach is straight up).
  let target = UP, Fs = F, weight = 1;
  if (motors) {
    const under = propDepth(state.pos.y, level) - model.P.system.propeller_diameter / 2;
    const need = model.surfaceDepth;
    state.nearSurface = state.nearSurface ? under < need + SWIM.surfaceHyst : under < need;
    if (state.nearSurface) {
      const h = Math.hypot(F.x, F.z);
      Fs = { x: 0, y: cy > 0 ? F.y : Math.min(F.y, -Math.min(h, SWIM.diveForce)), z: 0 };
    }
    // below it, a vertical error weighs depthWeight x a horizontal one in
    // the thrust (tapering to 1x over the next metre): pitching over cannot
    // lift it back up there
    weight = 1 + (SWIM.depthWeight - 1) * Math.min(1, Math.max(0, (need + SWIM.surfaceHyst + 1 - under) / 1));
    const st = steer(Fs, b0, state.thrustSign ?? 1, { x: cx, z: cz });
    state.thrustSign = st.sign;
    target = st.dir;
  }
  const err = angleBetween(b0, target);
  const b = state.axis = turnToward(b0, target, Math.min(SWIM.tiltRate * dt, err * (1 - Math.exp(-dt / SWIM.tiltTau))), state.yaw);

  // SW2: thrust only along the rotor axis, either way; SW7: the moment trim
  const tilt = tiltOf(b);
  const trim = Math.abs(body.buoyancy * s * body.gb * Math.sin(tilt)) / leverSum(lean(b, state.yaw), model.arm);
  let Tn = 0, saturated = false;
  if (motors) {
    // the thrust along b nearest to Fs, a vertical error weighted `weight`
    // times a horizontal one (weighted least squares, as ROV thrust
    // allocation is done [Fossen 2011]; weight 1, in open water, is
    // Mellinger & Kumar's projection Fs . b)
    Tn = (Fs.x * b.x + Fs.z * b.z + weight * Fs.y * b.y) / (b.x * b.x + b.z * b.z + weight * b.y * b.y);
    // W19: the water coming in along the thrust lowers what the props can give
    advance = Math.max(0, Math.sign(Tn || 1) * dot(v, b));
    const cap = n * Math.max(0, tmaxAt(model, advance) - trim) * (1 - 1e-9);
    if (Math.abs(Tn) > cap) { Tn = Math.sign(Tn) * cap; saturated = true; }
  }
  const T = { x: Tn * b.x, y: Tn * b.y, z: Tn * b.z };

  // semi-implicit Euler on the actual forces (as stepFlight)
  v.x += ((T.x + D.x) / M) * dt;
  v.y += ((T.y + D.y + hydro) / M) * dt;
  v.z += ((T.z + D.z) / M) * dt;
  state.pos.x += v.x * dt; state.pos.y += v.y * dt; state.pos.z += v.z * dt;

  // resting on the seabed (or a ruin): it cannot sink into it
  const g0 = ground(state.pos.x, state.pos.z, state.pos.y);
  if (state.pos.y < g0) { state.pos.y = g0; if (v.y < 0) v.y = 0; }

  state.thrust = T;
  state.saturated = saturated;
  state.throttle = 0;          // no air throttle under water
  state.powerRatio = 1;
  state.belowData = false;
  return {
    thrustPerMotor: Math.abs(Tn) / n, speed: Math.hypot(v.x, v.y, v.z), advance, depth: propDepth(state.pos.y, level), saturated, net: hydro,
    tilt, trim: motors ? trim : 0, demand: Math.hypot(F.x, F.y, F.z),
  };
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
