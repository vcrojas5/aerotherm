// ============================================================
// The lost cave diver, drawn (render only; sim/diver.js places them),
// and the rescue pod's hand-over, animated.
//
// The figure: a cave diver kneeling on the air pocket's ledge, built
// from simple primitives like the level's other figures: a black
// wetsuit with yellow reflective tape on the arms, a hood, a mask over
// a bare chin, a canister headlamp on the hood, twin steel cylinders
// with their manifold on a backplate, a harness, gloves, and yellow
// fins lying flat behind the shins. Every joint is an Object3D pivot
// (hips, spine, neck, shoulder, elbow, wrist, hip joint, knee), so the
// pose is set per frame: arms by two-bone IK, the head by a clamped look.
// Each segment is one merged, vertex-coloured mesh (about 20 draw calls).
//
// The hand-over (animateDiver, driven by the session; no physics):
//   lost      kneeling, sitting on his heels; he watches the drone when
//             it surfaces in the pocket and waves it over
//   hold      while the drone is held still beside him (session hold,
//             0..3 s) he turns to it and shuffles over on his knees to
//             one end of its pod (between the rotors, along the drone's
//             axis), sits back on his heels, plants his left hand and
//             reaches under the hull for the pod's end
//   delivered at pod-delivered the pod leaves the drone (the drone stops
//             drawing it: droneModel.js, payload 0) and is in his hand:
//             0.0-0.5 s  he slides it out of its straps, along its axis
//             0.5-1.2 s  lifts it to his chest (left hand on it too)
//             1.2-2.3 s  shuffles back to his seat, turning to the pool
//             2.3-3.0 s  sits back and sets it down at his right side
//             3.0-3.5 s  lets go; then waves the drone off (if it is near)
//   safe      the pod lies beside him; he watches the drone go
// Everything eases (smoothstep / exponential smoothing on render dt);
// nothing is allocated per frame.
// ============================================================

import * as THREE from "three";
import { merge } from "./droneParts.js";

const V3 = THREE.Vector3;
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const COL = {
  suit: lin(0x121417), panel: lin(0x2a3038), webbing: lin(0x0e1013), tape: lin(0xf2c14e),
  skin: lin(0xc4987c), glove: lin(0x25292f), fin: lin(0xf2c14e), finPocket: lin(0x15171b),
  steel: lin(0x707a83), valve: lin(0x3a3f45), knob: lin(0x2d6fd6), lamp: lin(0x2b2f35),
};
const tint = (g, c) => { g.userData.tint = c; return g; };
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const clamp01 = (x) => clamp(x, 0, 1);
const ease = (x) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
// over [a, b] of time, 0..1, eased
const span = (t, a, b) => ease((t - a) / (b - a));
function lerpAngle(a, b, t) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; }
// exponential smoothing toward a target at `rate` per second
const follow = (x, target, rate, dt) => x + (target - x) * (1 - Math.exp(-rate * dt));

// ---------------------------------------------------------------- body plan (m)
// root: on the ledge where the diver kneels, y up, facing -z
const KNEE = { x: 0.11, y: 0.065, z: -0.28 };   // knees on the rock
const THIGH = 0.45, SHIN = 0.43;
const PHI_SEIZA = 0.927, PHI_UP = 0.04;          // thigh from vertical: sitting on the heels .. kneeling up
const SPINE_UP = 0.455;                          // hip centre to shoulder line
const SHOULDER_X = 0.2;
const UPPER = 0.29, FORE = 0.27, GRIP = 0.06;     // arm bones; the grip point beyond the wrist
const REACH = UPPER + FORE + GRIP;
export const POD_END = 0.15;                     // pod centre to its end (the lift eye)
const GRIP_OUT = 0.015, GRIP_LOW = 0.024;       // where the hand takes the end: a little outside and under it (the pod hangs 6 mm under the hull: from below, the hand stays clear of the hull's end cap)
export const DIVER_DIMS = { KNEE, THIGH, SHIN, SPINE_UP, SHOULDER_X, UPPER, FORE, GRIP, REACH, POD_END };

// hip centre (root-local) for a rise 0 (on the heels) .. 1 (kneeling up)
function hipAt(rise, out) {
  const phi = lerp(PHI_SEIZA, PHI_UP, rise);
  return out.set(0, KNEE.y + THIGH * Math.cos(phi), KNEE.z + THIGH * Math.sin(phi));
}

// ---------------------------------------------------------------- geometry
function lathe(prof, seg = 18) { return new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), seg); }
function capsuleAlong(r, len, cap = 4, rad = 10) { return new THREE.CapsuleGeometry(r, len, cap, rad); }

function torsoGeometry() {
  const p = [];
  // the trunk: a flattened lathe, waist to shoulders (wetsuit)
  p.push(tint(lathe([[0.0, -0.06], [0.13, -0.05], [0.155, 0.04], [0.145, 0.16], [0.16, 0.28], [0.172, 0.38], [0.16, 0.45], [0.11, 0.5], [0.0, 0.52]]).scale(1.18, 1, 0.78), COL.suit));
  // side panels (lighter neoprene) and the zip
  for (const s of [-1, 1]) p.push(tint(new THREE.BoxGeometry(0.012, 0.3, 0.12).translate(s * 0.192, 0.2, 0), COL.panel));
  p.push(tint(new THREE.BoxGeometry(0.012, 0.36, 0.008).translate(0, 0.25, -0.133), COL.panel));
  // the neck
  p.push(tint(new THREE.CylinderGeometry(0.056, 0.064, 0.1, 12).translate(0, 0.54, -0.005), COL.suit));
  // harness: shoulder straps down the chest, a waist belt, the crotch strap
  for (const s of [-1, 1]) {
    const st = new THREE.BoxGeometry(0.045, 0.42, 0.012); st.rotateZ(s * -0.08); st.translate(s * 0.095, 0.24, -0.138);
    p.push(tint(st, COL.webbing));
    const top = new THREE.BoxGeometry(0.045, 0.012, 0.25); top.translate(s * 0.1, 0.46, 0.0);
    p.push(tint(top, COL.webbing));
    // chest D-rings
    p.push(tint(new THREE.TorusGeometry(0.018, 0.004, 6, 12).translate(s * 0.1, 0.33, -0.147), COL.steel));
  }
  p.push(tint(new THREE.TorusGeometry(0.15, 0.016, 6, 24).rotateX(Math.PI / 2).scale(1.2, 1, 0.82).translate(0, 0.02, 0), COL.webbing));
  // the backplate and wing between the trunk and the cylinders
  p.push(tint(new THREE.BoxGeometry(0.3, 0.46, 0.03).translate(0, 0.25, 0.14), COL.webbing));
  // the necklaced backup regulator and its bungee, on the chest
  p.push(tint(new THREE.CylinderGeometry(0.026, 0.026, 0.035, 10).rotateX(Math.PI / 2).translate(0.0, 0.41, -0.15), COL.lamp));
  p.push(tint(new THREE.TorusGeometry(0.075, 0.005, 5, 18).rotateX(Math.PI / 2 + 0.5).translate(0, 0.47, -0.08), COL.webbing));
  // a pressure gauge clipped at the left hip
  p.push(tint(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 12).rotateZ(Math.PI / 2).translate(-0.19, 0.0, -0.04), COL.panel));
  return merge(p);
}

function tankGeometry() {
  const p = [];
  for (const s of [-1, 1]) {
    p.push(tint(capsuleAlong(0.085, 0.5, 6, 14).translate(s * 0.092, 0.25, 0.245), COL.steel));
    for (const y of [0.1, 0.38]) p.push(tint(new THREE.CylinderGeometry(0.088, 0.088, 0.03, 14).translate(s * 0.092, y, 0.245), COL.valve));
    // the valve and its knob
    p.push(tint(new THREE.CylinderGeometry(0.02, 0.02, 0.07, 8).translate(s * 0.092, 0.6, 0.245), COL.valve));
    p.push(tint(new THREE.CylinderGeometry(0.03, 0.03, 0.015, 10).rotateZ(Math.PI / 2).translate(s * 0.15, 0.62, 0.245), COL.knob));
  }
  // the isolator manifold across the two valves
  p.push(tint(new THREE.CylinderGeometry(0.016, 0.016, 0.2, 8).rotateZ(Math.PI / 2).translate(0, 0.6, 0.245), COL.valve));
  return merge(p);
}

// head: neck pivot at its origin; the head's centre 0.13 up
function headGeometry() {
  const p = [];
  const c = 0.13;
  p.push(tint(new THREE.SphereGeometry(0.105, 18, 14).scale(0.98, 1.12, 1.06).translate(0, c, 0.005), COL.suit));          // the hood
  p.push(tint(new THREE.SphereGeometry(0.056, 14, 10).scale(1, 1.0, 0.8).translate(0, c - 0.04, -0.066), COL.skin));       // cheeks, mouth and chin in the hood's opening
  p.push(tint(new THREE.SphereGeometry(0.017, 8, 6).scale(1, 0.8, 1).translate(0, c - 0.005, -0.122), COL.skin));            // the nose under the mask's skirt
  // the mask's frame (the glass is its own mesh) and its strap round the hood
  p.push(tint(new THREE.BoxGeometry(0.165, 0.072, 0.045).translate(0, c + 0.03, -0.1), COL.webbing));
  // (straps: thin bands of the hood's own ellipsoid, a touch proud of it, so they hug it)
  const band = (theta, w, tilt) => new THREE.SphereGeometry(0.105 * 1.035, 28, 1, 0, Math.PI * 2, theta - w / 2, w).rotateX(tilt).scale(0.98, 1.12, 1.06).translate(0, c, 0.005);
  p.push(tint(band(1.3, 0.12, 0.3), COL.panel));
  // the headlamp: a canister on a band over the hood, its lens to the front
  p.push(tint(band(0.75, 0.13, -0.25), COL.panel));
  p.push(tint(new THREE.CylinderGeometry(0.026, 0.024, 0.07, 12).rotateX(Math.PI / 2).translate(0, c + 0.1, -0.09), COL.lamp));
  p.push(tint(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 12).rotateX(Math.PI / 2).translate(0, c + 0.1, -0.124), COL.tape));
  return merge(p);
}
const LENS_AT = new V3(0, 0.13 + 0.1, -0.131);

function upperArmGeometry() {
  return merge([
    tint(new THREE.SphereGeometry(0.066, 12, 10).scale(1, 0.95, 1), COL.suit),                                    // the shoulder
    tint(capsuleAlong(0.05, UPPER - 0.06).translate(0, -UPPER / 2, 0), COL.suit),
    tint(new THREE.CylinderGeometry(0.053, 0.053, 0.032, 12).translate(0, -0.1, 0), COL.tape),                 // reflective tape
  ]);
}
function foreArmGeometry() {
  return merge([
    tint(new THREE.SphereGeometry(0.047, 10, 8), COL.suit),                                                     // the elbow
    tint(new THREE.CylinderGeometry(0.036, 0.046, FORE - 0.02, 10).translate(0, -FORE / 2 + 0.005, 0), COL.suit),
    tint(new THREE.CylinderGeometry(0.044, 0.044, 0.02, 10).translate(0, -0.06, 0), COL.tape),
    tint(new THREE.CylinderGeometry(0.04, 0.038, 0.035, 10).translate(0, -FORE + 0.012, 0), COL.glove),       // the glove's cuff
  ]);
}
// a gloved hand, wrist at the origin, along -y: palm, four fingers, a thumb
function handGeometry(side) {
  const p = [];
  p.push(tint(new THREE.BoxGeometry(0.075, 0.075, 0.032).translate(0, -0.042, 0), COL.glove));
  for (let i = 0; i < 4; i++) p.push(tint(capsuleAlong(0.0095, 0.04, 2, 6).translate(-0.027 + i * 0.018, -0.1, -0.004), COL.glove));
  const th = capsuleAlong(0.011, 0.04, 2, 6); th.rotateZ(side * 0.6); th.translate(side * 0.045, -0.05, -0.012);
  p.push(tint(th, COL.glove));
  return merge(p);
}
function thighGeometry() {
  return merge([
    tint(new THREE.SphereGeometry(0.085, 12, 10), COL.suit),
    tint(capsuleAlong(0.078, THIGH - 0.12, 4, 12).translate(0, -THIGH / 2, 0), COL.suit),
  ]);
}
// shin, knee at its origin, lying back along +z; the foot and the fin at the ankle
function shinGeometry() {
  const p = [];
  p.push(tint(new THREE.SphereGeometry(0.068, 12, 10), COL.panel));                                       // knee pad
  p.push(tint(capsuleAlong(0.06, SHIN - 0.1, 4, 10).rotateX(Math.PI / 2).translate(0, 0, SHIN / 2), COL.suit));
  // the foot pocket (heel up: the instep on the rock) and a spring strap
  p.push(tint(new THREE.BoxGeometry(0.1, 0.085, 0.2).translate(0, 0.0, SHIN + 0.06), COL.finPocket));
  p.push(tint(new THREE.TorusGeometry(0.05, 0.008, 5, 14, Math.PI).rotateY(Math.PI / 2).rotateZ(Math.PI / 2).translate(0, 0.02, SHIN - 0.03), COL.steel));
  // the blade: 0.5 m, flat on the rock, widening to the tip, with two rails
  const blade = new THREE.BoxGeometry(0.2, 0.012, 0.5, 1, 1, 4);
  const pa = blade.attributes.position;
  for (let i = 0; i < pa.count; i++) { const z = pa.getZ(i) + 0.25; pa.setX(i, pa.getX(i) * (0.6 + 0.5 * z / 0.5)); pa.setY(i, pa.getY(i) + 0.02 * (z / 0.5) ** 2); }
  blade.computeVertexNormals();
  blade.translate(0, -0.035, SHIN + 0.36);
  p.push(tint(blade, COL.fin));
  for (const s of [-1, 1]) p.push(tint(new THREE.BoxGeometry(0.018, 0.03, 0.46).rotateY(s * -0.09).translate(s * 0.09, -0.02, SHIN + 0.38), COL.finPocket));
  return merge(p);
}

export function diverMaterials() {
  return {
    suit: new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.72, metalness: 0.0, emissive: 0x05070a }),
    metal: new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.38, metalness: 0.45, emissive: 0x050607 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x2a4f60, roughness: 0.08, metalness: 0.4, emissive: 0x123848 }),
    lens: new THREE.MeshBasicMaterial({ color: 0xfff3d2 }),
  };
}

// The rig. Returns the scene graph and its joints.
export function buildDiverRig(M = diverMaterials()) {
  const root = new THREE.Group();
  root.name = "diver";
  const mesh = (geo, mat, name) => { const m = new THREE.Mesh(geo, mat); m.name = name; return m; };
  const pelvis = new THREE.Group(); root.add(pelvis);
  pelvis.add(mesh(merge([tint(new THREE.SphereGeometry(0.15, 14, 10).scale(1.15, 0.75, 0.95), COL.suit)]), M.suit, "diver-hips"));
  const spine = new THREE.Group(); pelvis.add(spine);
  spine.add(mesh(torsoGeometry(), M.suit, "diver-torso"), mesh(tankGeometry(), M.metal, "diver-tanks"));
  const neck = new THREE.Group(); neck.position.set(0, 0.52, -0.01); neck.rotation.order = "YXZ"; spine.add(neck);
  neck.add(mesh(headGeometry(), M.suit, "diver-head"));
  neck.add(mesh(new THREE.BoxGeometry(0.15, 0.056, 0.012).translate(0, 0.13 + 0.03, -0.124), M.glass, "diver-mask"));
  const lens = mesh(new THREE.CircleGeometry(0.024, 14), M.lens, "diver-lamp-lens");
  lens.position.copy(LENS_AT); lens.rotation.y = Math.PI;
  neck.add(lens);
  const lamp = new THREE.Group(); lamp.position.copy(LENS_AT); lamp.position.z -= 0.01; neck.add(lamp);
  const arms = {};
  for (const [key, s] of [["R", 1], ["L", -1]]) {
    const shoulder = new THREE.Group(); shoulder.position.set(s * SHOULDER_X, SPINE_UP, 0); spine.add(shoulder);
    shoulder.add(mesh(upperArmGeometry(), M.suit, `diver-upper${key}`));
    const elbow = new THREE.Group(); elbow.position.y = -UPPER; shoulder.add(elbow);
    elbow.add(mesh(foreArmGeometry(), M.suit, `diver-fore${key}`));
    const hand = new THREE.Group(); hand.position.y = -FORE; elbow.add(hand);
    hand.add(mesh(handGeometry(s), M.suit, `diver-hand${key}`));
    arms[key] = { side: s, shoulder, elbow, hand, L1: UPPER, L2: FORE + GRIP };
  }
  const legs = {};
  for (const [key, s] of [["R", 1], ["L", -1]]) {
    const thigh = new THREE.Group(); root.add(thigh);
    thigh.add(mesh(thighGeometry(), M.suit, `diver-thigh${key}`));
    const shin = new THREE.Group(); shin.position.set(s * KNEE.x, KNEE.y, KNEE.z); root.add(shin);
    shin.add(mesh(shinGeometry(), M.suit, `diver-shin${key}`));
    legs[key] = { side: s, thigh, shin, lift: 0 };
  }
  root.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  const rig = { root, pelvis, spine, neck, lamp, arms, legs, materials: M, pod: null, anim: newAnim() };
  poseBody(rig, 0, 0.08, 0);
  setArmRest(rig, arms.R); setArmRest(rig, arms.L);
  root.updateMatrixWorld(true);
  return rig;
}

// ---------------------------------------------------------------- posing
const _a = new V3(), _b = new V3(), _u = new V3(), _n = new V3(), _f = new V3(), _e = new V3(), _y = new V3(), _z = new V3(), _t = new V3();
const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _q = new THREE.Quaternion();
const _hip = new V3(), _knee = new V3(), _pole = new V3(), _tl = new V3();

// rise (0 on the heels .. 1 kneeling up), lean (rad, forward), twist (rad)
function poseBody(rig, rise, lean, twist) {
  hipAt(rise, _hip);
  rig.pelvis.position.copy(_hip);
  rig.spine.rotation.set(-lean, twist, 0, "YXZ");
  for (let i = 0; i < 2; i++) {
    const L = i ? rig.legs.L : rig.legs.R;
    // the knee (lifted a little while shuffling), the thigh from the hip joint to it
    _knee.set(L.side * KNEE.x, KNEE.y + L.lift, KNEE.z);
    L.shin.position.copy(_knee);
    L.shin.rotation.x = -Math.asin(clamp(L.lift / SHIN, -1, 1));   // the ankle stays on the rock
    L.thigh.position.set(L.side * 0.1, _hip.y, _hip.z);
    _a.subVectors(_knee, L.thigh.position).normalize();
    L.thigh.quaternion.setFromUnitVectors(_y.set(0, -1, 0), _a);
  }
}

// Two-bone IK: put the arm's grip point on `target` (world); the elbow
// bends toward `pole` (a root-local direction). Analytic (law of cosines).
function solveArm(rig, arm, target, poleX, poleY, poleZ) {
  rig.spine.updateWorldMatrix(true, false);
  _inv.copy(rig.spine.matrixWorld).invert();
  _tl.copy(target).applyMatrix4(_inv);
  _pole.set(poleX, poleY, poleZ).transformDirection(rig.root.matrixWorld).transformDirection(_inv);
  const S = arm.shoulder.position, L1 = arm.L1, L2 = arm.L2;
  _t.subVectors(_tl, S);
  let d = _t.length();
  if (d < 1e-6) _t.set(0, -1, 0); else _t.divideScalar(d);
  d = clamp(d, Math.abs(L1 - L2) + 1e-3, L1 + L2 - 1e-4);
  const A = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
  _b.copy(_pole).addScaledVector(_t, -_pole.dot(_t));
  if (_b.lengthSq() < 1e-8) _b.set(0, -1, 0).addScaledVector(_t, -_t.y);
  _b.normalize();
  _u.copy(_t).multiplyScalar(Math.cos(A)).addScaledVector(_b, Math.sin(A));
  _n.crossVectors(_t, _b).normalize();
  _e.copy(S).addScaledVector(_u, L1);
  _f.copy(S).addScaledVector(_t, d).sub(_e).normalize();
  _y.copy(_u).negate();
  _z.crossVectors(_n, _y);
  _m.makeBasis(_n, _y, _z);
  arm.shoulder.quaternion.setFromRotationMatrix(_m);
  arm.elbow.rotation.set(Math.atan2(-_f.dot(_z), -_f.dot(_y)), 0, 0);
}

// the grip point of a hand, world
const GRIP_LOCAL = new V3(0, -GRIP, 0);
export function gripPoint(arm, out) { arm.hand.updateWorldMatrix(true, false); return out.copy(GRIP_LOCAL).applyMatrix4(arm.hand.matrixWorld); }

// hands on the thighs (root-local)
const _rest = new V3();
function restTarget(rig, arm, out) {
  const hip = rig.pelvis.position, s = arm.side;
  out.set(s * 0.15, lerp(hip.y, KNEE.y, 0.62) + 0.1, lerp(hip.z, KNEE.z, 0.62) - 0.02);
  return out.applyMatrix4(rig.root.matrixWorld);
}
function setArmRest(rig, arm) {
  rig.root.updateMatrixWorld(true);
  solveArm(rig, arm, restTarget(rig, arm, _rest), arm.side * 0.7, -0.3, 0.6);
}

// a root-local point, to world
const toWorld = (rig, x, y, z, out) => out.set(x, y, z).applyMatrix4(rig.root.matrixWorld);

// ---------------------------------------------------------------- the hand-over
function newAnim() {
  return {
    t: 0, approach: 0, reach: 0, wave: 0, look: 0, yawLook: 0, pitchLook: 0,
    standoff: new V3(), standoffYaw: 0, hasStandoff: false, end: 0, u: new V3(), eye: new V3(),
    lean: 0.08, rise: 0, eyeH: 0,
    delivered: false, tau: 0, pull0: new V3(), podFrom: new V3(), podFromQ: new THREE.Quaternion(), endSign: 1,
    rootFrom: new V3(), yawFrom: 0, placed: false, podRest: new V3(), podRestQ: new THREE.Quaternion(),
    started: false, stride: 0, step: 0, reach0: 1, lastRoot: new V3(), handGrip: new V3(), leftPlant: 0, leftOnPod: 0, rTarget: new V3(), lTarget: new V3(),
  };
}

// Where to kneel to reach the end of the pod facing the diver along
// the drone's axis u (horizontal unit vector, drone centre -> that end).
// Returns { root (world, on the ledge), yaw, rise, lean }.
const _sol = { root: new V3(), yaw: 0, rise: 0, lean: 0, reach: true };
// (along the drone's axis its footprint on the rock is the landing gear,
// 0.22 m out: the knees stop 0.36 m out, under the rotor disks' gap; the
// rotors themselves are 0.3 m up there. A drone hovering higher keeps his
// shoulders out past its rotor tips.)
const KNEE_CLEAR = 0.43;   // (his knees and thighs about 3 cm clear of the gear, from either side: well over the 1.2 cm the contact test can resolve)
function standoffFor(eye, u, seat, droneC, droneR) {
  const h = eye.y - seat.y;                                   // the end's height over the ledge
  const k = ease((h - 0.15) / 0.6);
  const rise = k, lean = lerp(1.1, 0.25, k);
  hipAt(rise, _hip);
  const shY = _hip.y + SPINE_UP * Math.cos(lean), shZ = _hip.z - SPINE_UP * Math.sin(lean);   // root-local (z forward -)
  const dv = shY - h, want = 0.88 * REACH;            // (the elbow a little bent)
  const hz = Math.sqrt(Math.max(0.0025, want * want - dv * dv));
  const yaw = Math.atan2(u.x, u.z);                           // facing -u (toward the drone)
  const cx = Math.cos(yaw), sx = Math.sin(yaw);               // root right = (cos, 0, -sin)
  // shoulder (right) over the axis, hz out from the end: root = eye + u*(hz - shZ) - right*SHOULDER_X
  let along = hz - shZ;
  // keep the knees and the body out of the drone
  const endOut = (eye.x - droneC.x) * u.x + (eye.z - droneC.z) * u.z;   // the end's distance out along u
  along = Math.max(along, KNEE_CLEAR - KNEE.z - endOut);              // knees (KNEE.z ahead of the root) clear of the gear
  if (droneC.y - seat.y > 0.45) along = Math.max(along, droneR + 0.12 - endOut - shZ);   // hovering: shoulders out past the rotors
  _sol.reach = along <= hz - shZ + 1e-6;
  _sol.root.set(eye.x + u.x * along - cx * SHOULDER_X, seat.y, eye.z + u.z * along + sx * SHOULDER_X);
  _sol.yaw = yaw; _sol.rise = rise; _sol.lean = lean;
  return _sol;
}

const _c0 = new V3(), _c1 = new V3(), _ax = new V3(), _w = new V3(), _w2 = new V3(), _pc = new V3();
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
const _rxEye = new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), -Math.PI / 2);
const _rxPlain = new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), Math.PI / 2);
const _ry = new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), Math.PI);
const _yAxis = new V3(0, 1, 0);

// the pod held in the right hand: its gripped end at the grip point, along the forearm
function podInHand(rig, endSign, outP, outQ) {
  const hand = rig.arms.R.hand;
  hand.updateWorldMatrix(true, false);
  gripPoint(rig.arms.R, outP);
  hand.getWorldQuaternion(outQ);
  _w.set(0, -1, 0).applyQuaternion(outQ);                     // along the forearm, out of the fist
  outP.addScaledVector(_w, POD_END);
  outQ.multiply(endSign > 0 ? _rxEye : _rxPlain);
}

/**
 * One frame of the diver. `inp` (filled by the caller each frame, reused):
 *   seat {x,y,z}, facing (rad), dt
 *   delivered   the pod has been handed over (session.dive.podAt !== null)
 *   hold        0..1 of the hand-over's hold (0 when it is not the job)
 *   near        the drone is in the pocket's air near the diver (watch it)
 *   drone       Vector3 drone centre (drawn); droneR its rotor radius
 *   axisZ       Vector3 the drone's own +z, world
 *   podPos, podQuat   the pod's pose on the drone (world), while it is aboard
 *   free(x, z)  can the diver kneel there (rock at the ledge's height, no wall)
 * Sets rig.pod (if any) visible and posed while the diver has it.
 */
export function animateDiver(rig, inp, dt) {
  const A = rig.anim, seat = inp.seat;
  dt = Math.min(dt, 0.1);
  if (!A.started) { A.started = true; A.lastRoot.set(seat.x, seat.y, seat.z); }
  A.t += dt;
  // ---- the job's progress
  if (inp.delivered && !A.delivered) {
    A.delivered = true; A.tau = 0;
    A.podFrom.copy(inp.podPos); A.podFromQ.copy(inp.podQuat);
    // (from where he knelt to take it)
    if (!A.hasStandoff) { A.standoff.set(seat.x, seat.y, seat.z); A.standoffYaw = inp.facing; A.u.set(0, 0, 1); A.eye.copy(inp.podPos); }
    A.rootFrom.copy(rig.root.position); A.yawFrom = rig.root.rotation.y;
    A.pull0.copy(A.eye).addScaledVector(A.u, GRIP_OUT).addScaledVector(_yAxis, -GRIP_LOW);
    A.reach0 = ease(A.reach);
  }
  if (A.delivered) A.tau += dt;
  const tau = A.tau;

  // ---- where he kneels to take the pod (while it is aboard and the hold runs)
  if (!A.delivered && inp.hold > 0) {
    // the drone's axis, flat; its two ends
    _ax.set(inp.axisZ.x, 0, inp.axisZ.z);
    if (_ax.lengthSq() < 1e-6) _ax.set(0, 0, 1);
    _ax.normalize();
    let best = 1, bestD = Infinity;
    for (let end = 1; end >= -1; end -= 2) {
      _c0.copy(_ax).multiplyScalar(end);                       // u: centre -> this end
      _c1.copy(inp.podPos).addScaledVector(_c0, POD_END);      // the end
      const s = standoffFor(_c1, _c0, seat, inp.drone, inp.droneR);
      // his knees (ahead of the root) and his fins (behind it) on the rock too
      const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
      const ok = inp.free(s.root.x, s.root.z) && inp.free(s.root.x - fx * 0.3, s.root.z - fz * 0.3) && inp.free(s.root.x + fx * 0.6, s.root.z + fz * 0.6);
      // (the end he is going for keeps a 0.5 m preference: no flip-flopping as the drone turns)
      const d = Math.hypot(s.root.x - seat.x, s.root.z - seat.z) + (end === A.end ? -0.5 : 0) + (ok ? 0 : 100);
      if (d < bestD) { bestD = d; best = end; }
    }
    A.end = best;
    _c0.copy(_ax).multiplyScalar(best);
    _c1.copy(inp.podPos).addScaledVector(_c0, POD_END);
    const s = standoffFor(_c1, _c0, seat, inp.drone, inp.droneR);
    // not on the ledge (over the pool, against a wall): as close as he can along the way from his seat
    if (bestD >= 100) {
      _w.copy(s.root);
      for (let i = 1; i <= 8 && !inp.free(s.root.x, s.root.z); i++) s.root.lerpVectors(_w, _w2.set(seat.x, seat.y, seat.z), i / 8);
    }
    // at most 3.5 m from the seat
    _w.set(s.root.x - seat.x, 0, s.root.z - seat.z);
    if (_w.length() > 3.5) { _w.setLength(3.5); s.root.set(seat.x + _w.x, seat.y, seat.z + _w.z); }
    A.standoff.copy(s.root); A.standoffYaw = s.yaw; A.hasStandoff = true;
    A.u.copy(_c0); A.eye.copy(_c1); A.endSign = best;
    A.rise = s.rise; A.lean = s.lean; A.eyeH = _c1.y - seat.y;
  }

  // ---- targets for this frame
  let rootX = seat.x, rootZ = seat.z, yaw = inp.facing, rise = 0, lean = 0.08;
  let rW = 0, lPlant = 0, lPod = 0, wave = 0;            // right hand on its target; left planted / on the pod
  const R = rig.arms.R, Lf = rig.arms.L;
  if (!A.delivered) {
    // the approach follows the hold: turn and shuffle over in its first half, reach in the rest
    A.approach = follow(A.approach, clamp01(inp.hold / 0.5), 5, dt);
    A.reach = follow(A.reach, clamp01((inp.hold - 0.35) / 0.45), 5, dt);
    const a = ease(A.approach), r = ease(A.reach);
    if (A.hasStandoff) {
      rootX = lerp(seat.x, A.standoff.x, a); rootZ = lerp(seat.z, A.standoff.z, a);
      yaw = lerpAngle(inp.facing, A.standoffYaw, ease(A.approach * 1.6));
    }
    // kneeling up to shuffle over, then sitting back (or up) to reach
    rise = lerp(lerp(0, 1, ease(A.approach * 3)), A.rise, r);
    lean = lerp(lerp(0.08, 0.2, a), A.lean, r);
    rW = r; lPlant = r * clamp01((A.lean - 0.6) / 0.4);
    // waving the drone over while it is near and not yet held
    A.wave = follow(A.wave, inp.near && inp.hold < 0.02 ? 1 : 0, 3, dt);
    wave = A.wave * (1 - a);
  } else {
    const back = span(tau, 1.2, 2.3);
    rootX = lerp(A.standoff.x, seat.x, back); rootZ = lerp(A.standoff.z, seat.z, back);
    yaw = lerpAngle(A.standoffYaw, inp.facing, span(tau, 1.2, 2.1));
    // pull (sitting back), up onto the knees to carry it, back down on the heels
    rise = lerp(lerp(A.rise, 1, span(tau, 0.3, 1.1)), 0, span(tau, 2.2, 2.8));
    lean = lerp(lerp(A.lean, 0.12, span(tau, 0.4, 1.2)), 0.35, span(tau, 2.3, 2.7));
    lean = lerp(lean, 0.08, span(tau, 3.0, 3.6));
    rW = lerp(A.reach0, 1, span(tau, 0, 0.3)) * (1 - span(tau, 3.0, 3.5));
    lPlant = (1 - span(tau, 0.25, 0.6)) * clamp01((A.lean - 0.6) / 0.4);
    lPod = span(tau, 1.05, 1.35) * (1 - span(tau, 2.25, 2.55));   // (once the pod is up off the drone: the hand never brushes the hull)
    A.wave = follow(A.wave, tau > 3.4 && tau < 5.2 && inp.near ? 1 : 0, 4, dt);
    wave = A.wave;
  }
  // knees step while he shuffles (each knee lifts in turn)
  _w.set(rootX - A.lastRoot.x, 0, rootZ - A.lastRoot.z);
  const moved = Math.min(0.2, _w.length());
  A.lastRoot.set(rootX, seat.y, rootZ);
  A.stride += moved;
  const stepping = moved / Math.max(dt, 1e-3) > 0.05 ? 1 : 0;
  A.step = follow(A.step, stepping, 8, dt);
  const ph = (A.stride / 0.22) * Math.PI;
  rig.legs.R.lift = 0.05 * A.step * Math.max(0, Math.sin(ph));
  rig.legs.L.lift = 0.05 * A.step * Math.max(0, -Math.sin(ph));

  // ---- the body
  rig.root.position.set(rootX, seat.y, rootZ);
  rig.root.rotation.set(0, yaw, 0);
  const breath = 0.018 * Math.sin(A.t * 1.6);
  poseBody(rig, rise, lean + breath, 0);
  rig.root.updateMatrixWorld(true);

  // ---- the right hand
  restTarget(rig, R, _rest);
  const tgt = A.rTarget.copy(_rest);
  if (!A.delivered) {
    // (cupping the pod's end from just outside and under it: it is tucked under the hull's end cap)
    _c0.copy(A.eye).addScaledVector(A.u, GRIP_OUT).addScaledVector(_yAxis, -GRIP_LOW);
    tgt.lerp(_c0, rW);
  } else {
    // the pull (along the pod's axis, out of its straps), to the chest, to the ledge at his side
    _c0.copy(A.pull0).addScaledVector(A.u, 0.4 * span(tau, 0, 0.5)).addScaledVector(_yAxis, 0.04 * span(tau, 0, 0.5));
    toWorld(rig, 0.03, _hip.y + 0.25, _hip.z - 0.3, _c1);               // in front of the chest
    const lift = span(tau, 0.5, 1.2);
    tgt.lerpVectors(_c0, _c1, lift).addScaledVector(_yAxis, 0.12 * Math.sin(Math.PI * lift));
    // set down: the gripped end of the pod lying at his right side
    toWorld(rig, 0.38, 0.06, -0.1 - POD_END, _c0);
    tgt.lerp(_c0, span(tau, 2.3, 2.95));
    tgt.lerp(_rest, 1 - rW);
  }
  if (wave > 0.001) {
    toWorld(rig, 0.42 + 0.1 * Math.sin(A.t * 9), _hip.y + SPINE_UP + 0.42, _hip.z - 0.12, _c0);
    tgt.lerp(_c0, ease(wave));
  }
  // reaching in under the drone the elbow drops low (the upper arm stays
  // out past the rotor tips, the forearm goes in under the propellers);
  // otherwise it bends out and down
  const under = A.delivered ? rW * (1 - span(tau, 0.5, 1.0)) : rW;
  solveArm(rig, R, tgt, lerp(0.75, 0.2, under), lerp(-0.55, -1, under), lerp(0.35, 0.3, under));

  // ---- the left hand: on the thigh, planted on the rock, or under the pod
  restTarget(rig, Lf, _rest);
  const lt = A.lTarget.copy(_rest);
  if (lPlant > 0.001) {
    toWorld(rig, -0.24, 0.04, _hip.z - 0.8 * SPINE_UP * Math.sin(lean), _c0);
    lt.lerp(_c0, lPlant);
  }
  // ---- the pod
  const pod = rig.pod;
  if (pod) {
    if (!A.delivered) pod.visible = false;
    else {
      pod.visible = true;
      podInHand(rig, A.endSign, _pc, _qa);
      // from the drone into the hand (in the hand at once when he reached it)
      const k = span(tau, 0, 0.4);
      pod.position.lerpVectors(A.podFrom, _pc, k);
      pod.quaternion.slerpQuaternions(A.podFromQ, _qa, k);
      // laid down: flat on the rock at his side, its gripped end forward
      const lay = span(tau, 2.6, 3.0);
      if (lay > 0) {
        if (!A.placed && tau >= 3.0) {
          A.placed = true;
          toWorld(rig, 0.38, 0.056, -0.1, A.podRest);
          rig.root.getWorldQuaternion(A.podRestQ);
          if (A.endSign > 0) A.podRestQ.multiply(_ry);
        }
        if (A.placed) { _w.copy(A.podRest); _qb.copy(A.podRestQ); } else {
          toWorld(rig, 0.38, 0.056, -0.1, _w);
          rig.root.getWorldQuaternion(_qb);
          if (A.endSign > 0) _qb.multiply(_ry);
        }
        pod.position.lerp(_w, lay);
        pod.quaternion.slerp(_qb, lay);
      }
      if (lPod > 0.001) {
        // the left hand under the pod's far half
        _w2.set(0, 0, -A.endSign * 0.06).applyQuaternion(pod.quaternion).add(pod.position);
        _w2.y -= 0.06;
        lt.lerp(_w2, lPod);
      }
    }
  }
  solveArm(rig, Lf, lt, -0.75, -0.55, 0.35);

  // ---- the head: on the pod while he handles it, else on the drone when it is near
  rig.root.updateMatrixWorld(true);
  let look = 0;
  if (A.delivered && tau < 3.1 && pod) { _w.copy(pod.position); look = 1; }
  else if (!A.delivered && inp.hold > 0) { _w.copy(A.eye); look = 1; }
  else if (inp.near) { _w.copy(inp.drone); look = 1; }
  let yawL = 0, pitchL = -0.12;
  if (look) {
    rig.spine.updateWorldMatrix(true, false);
    _inv.copy(rig.spine.matrixWorld).invert();
    _w.applyMatrix4(_inv).sub(rig.neck.position);
    _w.y -= 0.13;
    yawL = clamp(Math.atan2(-_w.x, -_w.z), -1.1, 1.1);
    pitchL = clamp(Math.atan2(_w.y, Math.hypot(_w.x, _w.z)), -0.9, 0.75);
  }
  A.yawLook = follow(A.yawLook, yawL, 6, dt);
  A.pitchLook = follow(A.pitchLook, pitchL, 6, dt);
  rig.neck.rotation.set(A.pitchLook, A.yawLook, 0, "YXZ");
  rig.root.updateMatrixWorld(true);
  return rig;
}

// The phase of the hand-over at time tau after the delivery (for tests and the HUD)
export function handoverPhase(tau) {
  return tau < 0.5 ? "pull" : tau < 1.2 ? "lift" : tau < 2.3 ? "back" : tau < 3.0 ? "set" : tau < 3.5 ? "release" : "done";
}
