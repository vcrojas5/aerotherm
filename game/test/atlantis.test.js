// Drowned Atlantis's set pieces and sea life (src/locations/atlantis-props.js,
// atlantis-life.js; solids in atlantis.js): Poseidon's trident stands with the
// second quiz gate's rings between its prongs and its points out of the
// sea; the clam, open its widest, stays inside its solid; the trireme lies
// under the dive; every animal is drawn, moves, keeps off the quiz rings
// and away from the drone; every shader patch finds the code it changes.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { buildWorld, boxLocal, RING_RADIUS } from "../src/sim/world.js";
import { Session } from "../src/sim/session.js";
import { missionById } from "../src/sim/missions.js";
import * as D from "../src/locations/atlantis.js";
import { drawAtlantis } from "../src/locations/atlantis-scene.js";

const M = missionById("deep-dive");
const W = new Session(M).world;

function stubDocument() {
  const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : k === "createImageData" ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === "measureText" ? () => ({ width: 10 }) : String(k).startsWith("create") ? () => ({ addColorStop() {} }) : () => {}),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
}
let drawn = null;
function drawing() {
  if (drawn) return drawn;
  stubDocument();
  const world = buildWorld({ start: { x: D.PAD.x, z: D.PAD.z }, finish: { ...D.LANDING }, gates: [] }, { map: D.ATLANTIS });
  const root = new THREE.Group(), updaters = [];
  drawAtlantis({ THREE, root, world, map: D.ATLANTIS, updaters, renderer: null });
  root.updateMatrixWorld(true);
  const byName = new Map();
  root.traverse((o) => { if (o.name) { if (!byName.has(o.name)) byName.set(o.name, []); byName.get(o.name).push(o); } });
  drawn = { root, updaters, world, byName };
  return drawn;
}

test("the trident: the second gate's middle and north rings each hang between two prongs; its points stand out of the sea", () => {
  const Tr = D.TRIDENT, g = W.gates[1];
  assert.ok(Math.abs(g.center.x - Tr.x) < 1e-9, "the gate is in the trident's plane");
  const inPlane = g.rings.map((r) => {
    // the nearest prong solid either side along z, at the ring's height
    const side = (s) => { for (let d = 0.5; d < 12; d += 0.25) if (W.solidAt(r.x, r.y, r.z + s * d)) return d; return Infinity; };
    return { label: r.label, south: side(1), north: side(-1) };
  });
  const between = inPlane.filter((q) => q.south < 9 && q.north < 9);
  assert.equal(between.length, 2, JSON.stringify(inPlane));
  for (const q of inPlane) assert.ok(Math.min(q.south, q.north) > RING_RADIUS + 0.5, `room round ring ${q.label}: ${JSON.stringify(q)}`);
  // the prongs and the crescent are solid where drawn; the shaft's foot is in the seabed
  for (const dz of [-Tr.spread, 0, Tr.spread]) {
    assert.ok(W.solidAt(Tr.x, -12, Tr.z + dz), `prong ${dz}`);
    assert.ok(W.solidAt(Tr.x, (dz ? Tr.side.top : Tr.mid.top) + 2, Tr.z + dz), `its point, out of the water (${dz})`);
  }
  assert.ok(W.solidAt(Tr.x, D.tridentArc(8), Tr.z + 8) && W.solidAt(Tr.x, -33, Tr.z));
  assert.ok(!W.solidAt(Tr.x, -20, Tr.z + 8), "open between the prongs over the crescent");
  // larger than life: 50 m from the seabed to its tip, the head 32 m across
  assert.ok(Tr.mid.top + Tr.mid.blade - Tr.base > 50 && 2 * Tr.spread >= 32);
});

test("the clam, its lid open its widest, stays inside its solid; the trireme lies under the dive, clear of it", () => {
  const { byName } = drawing();
  const clam = byName.get("clam")[0], L = clam.userData.lid;
  const solid = W.buildings.find((b) => b.kind === "clam");
  const p = clam.geometry.attributes.position, lid = clam.geometry.attributes.aLid, v = new THREE.Vector3();
  let bad = 0;
  for (const o of L.open) for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(new THREE.Vector3(...L.origin)).applyAxisAngle(new THREE.Vector3(0, 1, 0), -L.rot);
    if (lid.getX(i) > 0.5) { const dz = v.z - L.hz, dy = v.y; v.z = L.hz + dz * Math.cos(o) - dy * Math.sin(o); v.y = dz * Math.sin(o) + dy * Math.cos(o); }
    v.applyAxisAngle(new THREE.Vector3(0, 1, 0), L.rot).add(new THREE.Vector3(...L.origin));
    const [lx, lz] = boxLocal(solid, v.x, v.z);
    if (!(Math.abs(lx) <= solid.w / 2 + 0.06 && Math.abs(lz) <= solid.d / 2 + 0.06 && v.y <= solid.h + 0.06)) bad++;
  }
  assert.equal(bad, 0, `${bad} clam vertices outside its solid`);
  // the wreck: within 30 m of the dive
  const wr = W.buildings.filter((b) => b.kind === "wreck");
  assert.ok(wr.length >= 10);
  const dWreck = Math.min(...wr.map((b) => Math.hypot(b.x - D.DIVE.x, b.z - D.DIVE.z)));
  assert.ok(dWreck < 30, `${dWreck}`);
  // (the dive drops in beside the temple: open water 5 m round it from the surface down past its column tops)
  for (let y = -26; y < 0; y += 1) assert.ok(!W.solidAt(D.DIVE.x, y, D.DIVE.z, 5), `the dive column at ${y}`);
});

test("the sea life: every kind is drawn; the fish are 900+ in a dozen schools; jellyfish keep 9 m off every quiz ring", () => {
  const { byName } = drawing();
  for (const n of ["trident", "trident-cracks", "vents", "orichalcum", "plato-rings", "wreck", "wreck-ram", "wreck-eye", "chest", "clam", "pearl", "turtles", "mantas", "eagle-rays", "sharks", "jellyfish", "octopus", "morays", "seahorses", "crabs", "line-arrows", "plankton"]) assert.ok(byName.has(n), n);
  const fish = [...byName.keys()].filter((k) => k.startsWith("fish-")).map((k) => byName.get(k)[0]);
  assert.ok(fish.length >= 10);
  assert.ok(fish.reduce((a, f) => a + f.geometry.instanceCount, 0) >= 900);
  assert.ok(byName.get("morays")[0].count >= 3, "eels in the cave's walls");
  const j = byName.get("jellyfish")[0].geometry.attributes.aJ;
  for (let i = 0; i < j.count; i++) for (const g of W.gates) for (const r of g.rings) assert.ok(Math.hypot(j.getX(i) - r.x, j.getZ(i) - r.z) >= 9, `jelly ${i} by gate ${g.index} ring ${r.label}`);
});

test("the animals move, keep away from the drone, and are not drawn far off (the fish swap to a coarse body past 25 m)", () => {
  const { byName, updaters } = drawing();
  const cam = new THREE.PerspectiveCamera();
  const turtles = byName.get("turtles")[0], m = new THREE.Matrix4(), a = new THREE.Vector3(), b = new THREE.Vector3();
  cam.position.set(40, -20, -300); cam.userData.drone = { x: 0, y: 999, z: 0 };
  for (const u of updaters) u(1 / 60, 10, cam);
  turtles.getMatrixAt(0, m); a.setFromMatrixPosition(m);
  for (const u of updaters) u(1 / 60, 14, cam);
  turtles.getMatrixAt(0, m); b.setFromMatrixPosition(m);
  assert.ok(a.distanceTo(b) > 1.5, "the turtle glides");
  // the drone right where the turtle would be: it is pushed off
  cam.userData.drone = { x: b.x, y: b.y, z: b.z };
  for (const u of updaters) u(1 / 60, 14, cam);
  turtles.getMatrixAt(0, m); a.setFromMatrixPosition(m);
  assert.ok(a.distanceTo(b) > 3, `kept ${a.distanceTo(b).toFixed(2)} m from the drone`);
  // distance culling
  const ball = byName.get("fish-baitball")[0];
  cam.position.set(16, -20, -330);
  for (const u of updaters) u(1 / 60, 15, cam);
  assert.ok(ball.visible && ball.geometry === ball.userData.lod[0]);
  cam.position.set(16, -20, -400);
  for (const u of updaters) u(1 / 60, 15, cam);
  assert.ok(ball.visible && ball.geometry === ball.userData.lod[1]);
  cam.position.set(16, -20, -600);
  for (const u of updaters) u(1 / 60, 15, cam);
  assert.ok(!ball.visible);
});

test("every shader patch finds the code it changes (the standard material's chunks)", () => {
  const { root } = drawing();
  const seen = new Set();
  root.traverse((o) => {
    if (!o.material || seen.has(o.material) || !o.material.userData?.patches) return;
    seen.add(o.material);
    const lib = THREE.ShaderLib.standard;
    const sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    const before = sh.vertexShader + sh.fragmentShader;
    o.material.onBeforeCompile(sh, null);
    assert.notEqual(sh.vertexShader + sh.fragmentShader, before, `${o.name}: ${o.material.userData.patches}`);
    // the includes the patches anchor on are still there (later patches, the caustics, need them)
    for (const inc of ["#include <common>", "#include <begin_vertex>", "#include <emissivemap_fragment>", "#include <color_fragment>", "#include <worldpos_vertex>"]) assert.ok((sh.vertexShader + sh.fragmentShader).includes(inc), `${o.name} lost ${inc}`);
  });
  assert.ok(seen.size >= 12, `${seen.size} patched materials`);
});
