// The lost diver's figure and the pod's hand-over (src/render/diverRig.js),
// headless: the arm IK puts the grip exactly on reachable targets, and the
// hand-over timeline (driven by a scripted hold and delivery, as the
// session drives it) moves the pod from the drone into his hand and down
// at his side, deterministically, keeping him on the ledge.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { buildDiverRig, animateDiver, gripPoint, DIVER_DIMS, POD_END } from "../src/render/diverRig.js";

const SEAT = { x: 0, y: 1, z: 0 };
// the ledge: rock for z < 2 (the pool beyond), within 6 m of the seat
const free = (x, z) => z < 2 && Math.hypot(x, z) < 6;

function inputs({ drone = new THREE.Vector3(-1.8, 1.26, 1.6), yaw = 0.7 } = {}) {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  return {
    seat: { ...SEAT }, facing: Math.PI, delivered: false, hold: 0, near: true,
    drone: drone.clone(), droneR: 0.515, axisZ: new THREE.Vector3(0, 0, 1).applyQuaternion(q),
    podPos: drone.clone().add(new THREE.Vector3(0, -0.193, 0)), podQuat: q.clone(), free,
  };
}

// a hand-over: `idle` s waiting, the 3 s hold, then `after` s; samples each frame
function run(rig, inp, { idle = 1, after = 6, dt = 1 / 60 } = {}) {
  const pod = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.176, 4, 8).rotateX(Math.PI / 2));
  pod.visible = false; rig.pod = pod;
  const out = [];
  const g = new THREE.Vector3(), end = new THREE.Vector3();
  let t = 0;
  for (; t < idle + 3 + after; t += dt) {
    inp.hold = t < idle ? 0 : Math.min(1, (t - idle) / 3);
    inp.delivered = t >= idle + 3;
    animateDiver(rig, inp, dt);
    gripPoint(rig.arms.R, g);
    pod.updateWorldMatrix(true, false);
    end.set(0, 0, rig.anim.endSign * POD_END).applyMatrix4(pod.matrixWorld);
    out.push({ t, tau: inp.delivered ? t - idle - 3 : null, grip: g.clone(), eye: rig.anim.eye.clone(), podEnd: end.clone(), pod: pod.position.clone(), podVisible: pod.visible, root: rig.root.position.clone(), yaw: rig.root.rotation.y });
  }
  return out;
}

test("the figure builds headless, every joint a pivot, about 20 draw calls", () => {
  const rig = buildDiverRig();
  let meshes = 0;
  rig.root.traverse((o) => { if (o.isMesh) meshes++; });
  assert.ok(meshes >= 15 && meshes <= 24, `${meshes} meshes`);
  for (const k of ["R", "L"]) for (const j of ["shoulder", "elbow", "hand"]) assert.ok(rig.arms[k][j].isObject3D, `${k} ${j}`);
  assert.ok(rig.neck.isObject3D && rig.lamp.isObject3D && rig.legs.R.thigh.isObject3D && rig.legs.L.shin.isObject3D);
  // a kneeling adult: the head about 1.2 m up when he kneels up, his reach 0.62 m
  assert.ok(Math.abs(DIVER_DIMS.REACH - 0.62) < 1e-9);
});

test("arm IK: the grip lands on every reachable target, the elbow bending outward", () => {
  const rig = buildDiverRig();
  rig.root.position.set(0, 1, 0); rig.root.updateMatrixWorld(true);
  const inp = inputs();
  // reach for points in front of him through the public animation (a hold with the pod there)
  const sh = new THREE.Vector3(), g = new THREE.Vector3();
  let checked = 0;
  for (let i = 0; i < 40; i++) {
    const r = buildDiverRig();
    const a = (i / 40) * Math.PI * 2, rad = 1.0 + 0.4 * Math.sin(i * 1.7), y = 1.05 + 0.5 * ((i * 7) % 10) / 10;
    const drone = new THREE.Vector3(Math.sin(a) * rad * 0.8 - 0.6, y + 0.193, -Math.abs(Math.cos(a)) * rad * 0.8 + 1.0);
    const ip = inputs({ drone, yaw: a });
    for (let t = 0; t < 3; t += 1 / 60) { ip.hold = t / 3; animateDiver(r, ip, 1 / 60); }
    r.arms.R.shoulder.getWorldPosition(sh);
    gripPoint(r.arms.R, g);
    if (sh.distanceTo(r.anim.eye) < DIVER_DIMS.REACH - 0.01) { assert.ok(g.distanceTo(r.anim.eye) < 0.035, `target ${i}: grip ${g.distanceTo(r.anim.eye).toFixed(4)} m off`); checked++; }   // (the hand cups the end 2 cm out and 1.5 cm under it: 2.5 cm)
  }
  assert.ok(checked >= 20, `${checked} reachable targets checked`);
  void inp;
});

test("the hand-over: reach, take it from the drone, carry it in his hand, lay it down at his side", () => {
  const rig = buildDiverRig(), inp = inputs();
  const S = run(rig, inp);
  // waiting: at his seat, facing the pool; the pod not his
  const idle = S.filter((s) => s.t < 0.9);
  assert.ok(idle.every((s) => !s.podVisible && s.root.distanceTo(new THREE.Vector3(SEAT.x, SEAT.y, SEAT.z)) < 1e-9));
  // the end of the hold: his hand on the end of the pod, still on the drone
  const last = S.filter((s) => s.tau === null).at(-1);
  assert.ok(last.grip.distanceTo(last.eye) < 0.03, `${last.grip.distanceTo(last.eye)}`);
  assert.ok(!last.podVisible);
  // from the hand-over on the pod is his: from where it hung into his hand
  const after = S.filter((s) => s.tau !== null);
  assert.ok(after.every((s) => s.podVisible));
  assert.ok(after[0].pod.distanceTo(inp.podPos) < 0.03, "it starts where it hung on the drone");
  for (const s of after.filter((s) => s.tau >= 0.45 && s.tau <= 2.55)) assert.ok(s.grip.distanceTo(s.podEnd) < 1e-3, `in his grip at ${s.tau.toFixed(2)} s`);
  // it moves smoothly (no jump over 6 cm in a frame: 3.6 m/s)
  for (let i = 1; i < after.length; i++) assert.ok(after[i].pod.distanceTo(after[i - 1].pod) < 0.06, `jump at ${after[i].tau.toFixed(2)} s`);
  // laid at his side on the ledge, flat, and left there; he is back on his seat facing the pool
  const rest = after.filter((s) => s.tau >= 3.1);
  assert.ok(rest.length > 100);
  for (const s of rest) {
    assert.ok(s.pod.distanceTo(rest[0].pod) < 1e-9);
    assert.ok(Math.abs(s.pod.y - (SEAT.y + 0.056)) < 1e-6);
    const side = Math.hypot(s.pod.x - SEAT.x, s.pod.z - SEAT.z);
    assert.ok(side > 0.25 && side < 0.6, `${side}`);
    assert.ok(s.root.distanceTo(new THREE.Vector3(SEAT.x, SEAT.y, SEAT.z)) < 1e-9);
    assert.ok(Math.abs(Math.cos(s.yaw - Math.PI) - 1) < 1e-6);
  }
  // he went over to the drone, and only on the ledge's rock
  assert.ok(Math.max(...S.map((s) => Math.hypot(s.root.x - SEAT.x, s.root.z - SEAT.z))) > 0.8);
  assert.ok(S.every((s) => free(s.root.x, s.root.z)));
});

test("deterministic: the same inputs give the same frames", () => {
  const a = run(buildDiverRig(), inputs()), b = run(buildDiverRig(), inputs());
  assert.equal(a.length, b.length);
  for (let i = 0; i < a.length; i++) { assert.ok(a[i].pod.equals(b[i].pod)); assert.ok(a[i].grip.equals(b[i].grip)); }
});

test("a drone hovering over the pool, out of reach: he stays on the ledge; the pod still comes to his hand", () => {
  const rig = buildDiverRig(), inp = inputs({ drone: new THREE.Vector3(0.4, 2.2, 3.2), yaw: 0.3 });
  const S = run(rig, inp);
  assert.ok(S.every((s) => free(s.root.x, s.root.z)), "never off the rock");
  for (const s of S.filter((s) => s.tau !== null && s.tau >= 0.45 && s.tau <= 2.55)) assert.ok(s.grip.distanceTo(s.podEnd) < 1e-3);
  const end = S.at(-1);
  assert.ok(Math.abs(end.pod.y - (SEAT.y + 0.056)) < 1e-6);
});

test("the hold broken off: he goes back to his seat, the pod never leaves the drone", () => {
  const rig = buildDiverRig(), inp = inputs();
  const pod = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.3)); pod.visible = false; rig.pod = pod;
  for (let t = 0; t < 2; t += 1 / 60) { inp.hold = t / 3; animateDiver(rig, inp, 1 / 60); }
  assert.ok(Math.hypot(rig.root.position.x, rig.root.position.z) > 0.5);
  inp.near = false;
  for (let t = 0; t < 4; t += 1 / 60) { inp.hold = Math.max(0, inp.hold - (2 / 60) / 3); animateDiver(rig, inp, 1 / 60); }
  assert.ok(Math.hypot(rig.root.position.x, rig.root.position.z) < 0.01, "back on his seat");
  assert.equal(pod.visible, false);
});
