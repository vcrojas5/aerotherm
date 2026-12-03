// Dubai (src/locations/dubai.js, drawn by dubai-scene.js): the water level.
// The sea (src/sim/sea.js and the sea parts of src/sim/world.js) is
// generic and every other map is exactly as before; the Palm, the sail
// hotel, the supertall and drowned Atlantis are solid where they are
// drawn (the real drawing code is run here on a stub canvas); the cave
// has a clear 6 m passage along its exported centreline; the data the
// mission is built from (pad, dive, breach, landing) is where it says.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { buildWorld, solidTop, boxLocal, boxExtent, landmarkPad, DRONE_RADIUS, DRONE_HALF_HEIGHT, ALTITUDE_CEILING, onPad } from "../src/sim/world.js";
import { axis, bakeHeightfield, heightfieldIndex, rockVolume, surfaceNets, prepareSea } from "../src/sim/sea.js";
import { MAPS } from "../src/sim/maps.js";
import { MISSIONS, TEST_RANGE } from "../src/sim/missions.js";
import { Session } from "../src/sim/session.js";
import { DroneSim } from "../src/sim/droneSim.js";
import * as D from "../src/locations/dubai.js";
import { drawDubai } from "../src/locations/dubai-scene.js";

const route = { start: { x: D.PAD.x, z: D.PAD.z, yaw: D.PAD_YAW_TO_BURJ }, finish: { ...D.LANDING }, gates: [] };
const world = buildWorld(route, { map: D.DUBAI });
const L = world.buildings;
// solids round (x, z) (a 20 m grid), for the many point queries below
const GRID = new Map();
for (const b of L) {
  const [ex, ez] = boxExtent(b);
  for (let i = Math.floor((b.x - ex) / 20); i <= Math.floor((b.x + ex) / 20); i++) for (let k = Math.floor((b.z - ez) / 20); k <= Math.floor((b.z + ez) / 20); k++) {
    const key = `${i},${k}`; if (!GRID.has(key)) GRID.set(key, []); GRID.get(key).push(b);
  }
}
const inSolid = (x, y, z, tol = 0) => (GRID.get(`${Math.floor(x / 20)},${Math.floor(z / 20)}`) ?? []).some((b) => {
  const [lx, lz] = boxLocal(b, x, z);
  return Math.abs(lx) <= b.w / 2 + tol && Math.abs(lz) <= b.d / 2 + tol && y <= b.h + tol && y >= (b.y0 ?? -Infinity) - tol;
});
const missionFor = (extra = {}) => ({
  id: "dubai-test", map: "dubai", title: "Dubai test", ambient: 38, payload: 2, route, rivals: [], quiz: [],
  defaultStrategy: "Optimized", timeLimit: Infinity, par: Infinity, free: true, brief: [], stars: [], ...extra,
});

// ---------------------------------------------------------------- the engine: generic, and nothing else changes
test("Dubai is a registered map with a sea; no existing mission or map changed to use it", () => {
  assert.equal(MAPS.dubai, D.DUBAI);
  assert.equal(typeof D.DUBAI.decorate, "function");
  assert.ok(world.sea && world.sea.level === 0 && world.sea.floor && world.sea.rock);
  // the water level (src/sim/missions.js, test/dive.test.js) is the one mission on it
  assert.deepEqual(MISSIONS.filter((m) => m.map === "dubai").map((m) => m.id), ["deep-dive"]);
});

test("every other map: no sea, flat ground at 0, and ground / solid / collision answers exactly as before", () => {
  const maps = new Map();
  for (const m of [...MISSIONS, TEST_RANGE]) if (m.map !== "dubai") maps.set(m.map ?? "downtown", m.route);
  for (const id of Object.keys(MAPS)) if (id !== "dubai" && !maps.has(id)) maps.set(id, TEST_RANGE.route);
  let n = 0;
  for (const [id, r] of maps) {
    const w = buildWorld(r, { map: MAPS[id] });
    assert.equal(w.sea, null, id);
    // the reference: the pre-sea formulas, written out from the buildings
    const refGround = (x, z, y = Infinity, yPrev = y) => { let g = 0; for (const b of w.buildings) { const t = solidTop(b, x, z); if (b.shape === "pyramid" ? t <= yPrev + 0.05 : t <= y + 1.0) g = Math.max(g, t); } return g; };
    const refSolid = (x, y, z, pad = 0) => {
      if (y < pad) return true;
      for (const b of w.buildings) {
        if (b.shape === "pyramid") { if (y < solidTop(b, x, z) + pad) return true; continue; }
        if (Math.abs(x - b.x) <= b.w / 2 + pad && Math.abs(z - b.z) <= b.d / 2 + pad && y < b.h + pad && y > (b.y0 ?? 0) - pad) return true;
      }
      return false;
    };
    let s = 17;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const G = w.grid;
    for (let i = 0; i < 400; i++) {
      const x = G.minX + rnd() * (G.maxX - G.minX), z = G.minZ + rnd() * (G.maxZ - G.minZ), y = rnd() * 130 - 5, pad = rnd() < 0.5 ? 0 : 0.3;
      assert.equal(w.floorAt(x, z), 0);
      assert.equal(w.isUnderwater({ x, y, z }), false);
      assert.equal(w.depthAt({ x, y, z }), 0);
      assert.equal(w.groundHeight(x, z), refGround(x, z), `${id} groundHeight(${x.toFixed(1)}, ${z.toFixed(1)})`);
      assert.equal(w.groundHeight(x, z, y), refGround(x, z, y), `${id} groundHeight at ${y.toFixed(1)}`);
      assert.equal(w.solidAt(x, y, z, pad), refSolid(x, y, z, pad), `${id} solidAt(${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)})`);
      n++;
    }
    // a raised solid is still clear under it, and nothing becomes a ceiling
    const raised = w.buildings.find((b) => b.y0 > 1.5 && !b.rot);
    if (raised) {
      const flight = { pos: { x: raised.x, y: raised.y0 - 0.2, z: raised.z }, vel: { x: 0, y: 3, z: 0 } };
      w.collide({ x: raised.x, y: raised.y0 - 0.6, z: raised.z }, flight);
      assert.equal(flight.pos.y, raised.y0 - 0.2, `${id}: a drone rising under a raised solid is not stopped (as before)`);
    }
  }
  assert.ok(n >= 400 * 8);
});

// ---------------------------------------------------------------- sea.js
test("sea.js: axes, the heightfield's triangles (the same split the drawing uses), the rock volume", () => {
  const xs = axis([[0, 10, 2], [10, 30, 5]]);
  assert.deepEqual([...xs], [0, 2, 4, 6, 8, 10, 15, 20, 25, 30]);
  const f = (x, z) => 0.3 * x - 0.2 * z + Math.sin(x * z * 0.01) * 4;
  const hf = bakeHeightfield(xs, axis([[0, 20, 4]]), f);
  for (let i = 0; i < xs.length; i++) assert.ok(Math.abs(hf.at(xs[i], 8) - f(xs[i], 8)) < 1e-5, "exact at the nodes");
  // every point: the height of the triangle of heightfieldIndex holding it
  const nx = hf.xs.length, idx = heightfieldIndex(nx, 0, nx - 1, 0, hf.zs.length - 1, false);
  const P = (k) => [hf.xs[k % nx], hf.h[k], hf.zs[Math.floor(k / nx)]];
  let s = 3; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let n = 0; n < 500; n++) {
    const x = rnd() * 30, z = rnd() * 20;
    let found = false;
    for (let t = 0; t < idx.length && !found; t += 3) {
      const [a, b, c] = [P(idx[t]), P(idx[t + 1]), P(idx[t + 2])];
      const det = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
      const l1 = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / det, l2 = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / det, l3 = 1 - l1 - l2;
      if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
      found = true;
      assert.ok(Math.abs(l1 * a[1] + l2 * b[1] + l3 * c[1] - hf.at(x, z)) < 1e-4, "the drawn triangle's height is floorAt");
      // the drawn triangle faces up
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      assert.ok(u[2] * v[0] - u[0] * v[2] > 0);
    }
    assert.ok(found);
  }
  // a ball of rock: the solid cells hold the surface-nets mesh, and reach
  // no more than one cell past it
  const vol = rockVolume({ x0: -10, y0: -10, z0: -10, nx: 20, ny: 20, nz: 20, cell: 1, field: (x, y, z) => Math.hypot(x, y, z) - 6.3 });
  const net = surfaceNets(vol);
  assert.ok(net.indices.length > 300);
  for (let i = 0; i < net.positions.length; i += 3) {
    const [x, y, z] = [net.positions[i], net.positions[i + 1], net.positions[i + 2]];
    assert.ok(vol.solidAt(x, y, z, 1e-6), "a vertex outside the solid cells");
    assert.ok(Math.abs(Math.hypot(x, y, z) - 6.3) < 0.6, "the mesh lies on the ball");
    const n = [net.normals[i], net.normals[i + 1], net.normals[i + 2]];
    assert.ok((n[0] * x + n[1] * y + n[2] * z) / Math.hypot(x, y, z) > 0.9, "normals point out of the rock");
  }
  assert.ok(vol.solidAt(0, 0, 0) && !vol.solidAt(0, 0, 8) && vol.solidAt(0, 0, 6.5) === true);
  assert.equal(vol.topBelow(0.5, 0.5, 100), 7);             // the cell 6-7 has a corner inside (6.3)
  assert.equal(vol.topBelow(0.5, 0.5, 3), -Infinity);       // inside the ball: no surface below 3 m... up to its bottom
  assert.equal(vol.topBelow(9.5, 9.5, 100), -Infinity);
});

// ---------------------------------------------------------------- the sea API on the Dubai world
test("Dubai's sea: land 2 m up, the lagoon 7 m, the Gulf 12 m, Atlantis 40 m down; depth, under water, ground", () => {
  const at = (x, z) => world.floorAt(x, z);
  assert.equal(at(D.PAD.x, D.PAD.z), D.LAND_Y);
  for (const f of D.FRONDS) assert.equal(at(f.root.x + f.dir.x * f.L * 0.6, f.root.z + f.dir.z * f.L * 0.6), D.LAND_Y, "frond tops are flat land");
  assert.ok(Math.abs(at(0, -100) + D.LAGOON_DEPTH) < 1, `lagoon ${at(0, -100)}`);
  assert.ok(Math.abs(at(-300, -300) + D.GULF_DEPTH) < 1 && Math.abs(at(300, -250) + D.GULF_DEPTH) < 1, "the open Gulf beside the trench");
  assert.ok(Math.abs(at(D.DIVE.x, D.DIVE.z) + D.DIVE.depth) < 1, `dive ${at(D.DIVE.x, D.DIVE.z)}`);
  assert.ok(Math.abs(at(100, -400) - D.TRENCH_FLOOR) < 2.5 && Math.abs(at(180, -420) - D.TRENCH_FLOOR) < 2.5, "Atlantis lies on the trench floor");
  // the trench's south wall: the crescent's beach drops to 40 m within 70 m (Atlantis right off the Palm)
  assert.ok(at(D.TEMPLE.x, -212) > -2 && at(D.TEMPLE.x, -280) < -38, `${at(D.TEMPLE.x, -212)} ${at(D.TEMPLE.x, -280)}`);
  assert.equal(world.seabedAt, world.floorAt);
  // depth and under water
  const p = { x: 100, y: -30, z: -400 };
  assert.ok(world.isUnderwater(p));
  assert.equal(world.depthAt(p), 30);
  assert.ok(Math.abs(world.waterDepthAt(100, -400) + at(100, -400)) < 1e-9);
  assert.ok(!world.isUnderwater({ x: 100, y: 0.5, z: -400 }) && world.depthAt({ x: 100, y: 0.5, z: -400 }) === 0);
  assert.ok(!world.isUnderwater({ x: D.PAD.x, y: -1, z: D.PAD.z }), "inside the land is not 'under water'");
  assert.equal(world.waterDepthAt(D.PAD.x, D.PAD.z), 0);
  // ground: the seabed under the water (the drone lands on it), roofs and
  // stone tops where they are, the rock's surface in the cave
  assert.equal(world.groundHeight(100, -400, -20), at(100, -400));
  assert.equal(world.groundHeight(D.TEMPLE.x, D.TEMPLE.z, -36), D.TEMPLE.stylobate, "the temple's floor");
  assert.ok(world.solidAt(100, at(100, -400) - 0.5, -400) && !world.solidAt(100, at(100, -400) + 1, -400));
  const ch = D.CAVE.chamber;
  const floor = world.groundHeight(ch.x, ch.z, ch.y);
  assert.ok(floor > ch.y - ch.r - 2 && floor < ch.y - 5, `the chamber's floor ${floor}`);
  assert.ok(world.groundHeight(ch.x, ch.z) > ch.y + 5, "the mount's top over the chamber");
});

// ---------------------------------------------------------------- solids
test("every solid lies on the map, stands in the ground or clears it, and raised solids are clear underneath", () => {
  const F = world.sea.floor;
  for (const b of L) {
    const [ex, ez] = boxExtent(b);
    assert.ok(b.x - ex >= F.x0 && b.x + ex <= F.x1 && b.z - ez >= F.z0 && b.z + ez <= F.z1, `${b.kind} off the map`);
    assert.ok(b.w > 0 && b.d > 0 && Number.isFinite(b.h), b.kind);
    if (b.y0 === undefined) {
      // standing: its top above the ground somewhere in its footprint
      assert.ok(b.h > Math.min(F.at(b.x, b.z), F.at(b.x - ex * 0.9, b.z), F.at(b.x + ex * 0.9, b.z)), `${b.kind} buried at (${b.x.toFixed(0)}, ${b.z.toFixed(0)})`);
    } else {
      assert.ok(b.h > b.y0, b.kind);
      // the drone fits under a raised solid wherever the ground is below it, or the ground (land) reaches it
      const g = Math.max(F.at(b.x, b.z), -1e9);
      assert.ok(b.y0 >= g - 3.5 || b.kind === "sail", `${b.kind} y0 ${b.y0} under ground ${g}`);
    }
  }
  // Atlantis's raised pieces (the beams, the gateway's lintel, the portal's
  // lintel) leave the room the mission needs under them
  const G = D.GATEWAY;
  // (from the avenue's paving, which runs through it, up to the lintel)
  for (let z = G.z - G.open / 2 + DRONE_RADIUS; z <= G.z + G.open / 2 - DRONE_RADIUS; z += 0.5) for (let y = world.groundHeight(G.x, z, -30) + 0.5; y < G.top - 0.5; y += 0.5) assert.ok(!inSolid(G.x, y, z), `gateway blocked at ${z}, ${y}`);
  for (let z = D.PORTAL.z - 7.5; z <= D.PORTAL.z + 7.5; z += 0.5) for (let y = -38.5; y < D.PORTAL.top - 0.5; y += 0.5) assert.ok(!world.solidAt(D.PORTAL.x, y, z), `portal blocked at ${z}, ${y}`);
});

// ---------------------------------------------------------------- what you see is what you hit (the real drawing)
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
  const root = new THREE.Group(), updaters = [];
  drawDubai({ THREE, root, world, map: D.DUBAI, rand: Math.random, night: false, updaters, blocked: () => false, quality: "high", renderer: null });
  root.updateMatrixWorld(true);
  drawn = { root, updaters };
  return drawn;
}

test("the drawing: every vertex of a solid piece (buildings, the sail, the towers, columns, temple, statues, walls) lies inside a solid or the ground", () => {
  const { root } = drawing();
  const v = new THREE.Vector3(), m = new THREE.Matrix4();
  let checked = 0;
  const bad = new Map();
  root.traverse((o) => {
    if (!o.isMesh || !o.userData.solid) return;
    const pos = o.geometry.attributes.position;
    const n = o.isInstancedMesh ? o.count : 1;
    for (let k = 0; k < n; k++) {
      if (o.isInstancedMesh) { o.getMatrixAt(k, m); m.premultiply(o.matrixWorld); } else m.copy(o.matrixWorld);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m);
        if (v.y > ALTITUDE_CEILING + 10) continue;     // out of reach: simplified up there (the towers' tops)
        checked++;
        if (inSolid(v.x, v.y, v.z, 0.06) || v.y <= world.floorAt(v.x, v.z) + 0.06) continue;
        const key = o.name || "unnamed";
        if (!bad.has(key)) bad.set(key, []);
        bad.get(key).push(v.toArray().map((q) => q.toFixed(2)).join(", "));
      }
    }
  });
  assert.ok(checked > 100000, `${checked} vertices checked`);
  const report = [...bad].map(([k, l]) => `${k}: ${l.length} (${l.slice(0, 3).join(" | ")})`).join("\n");
  assert.equal(bad.size, 0, `drawn outside every solid:\n${report}`);
});

test("the mount and its cave: the drawn rock lies in the solid cells, and the solid reaches at most a cell past it", () => {
  const R = world.sea.rock, net = surfaceNets(R);
  assert.ok(net.indices.length / 3 > 50000);
  for (let i = 0; i < net.positions.length; i += 3) assert.ok(R.solidAt(net.positions[i], net.positions[i + 1], net.positions[i + 2], 1e-6), "a rock vertex outside the solid");
  // every solid cell on the rock's outside has drawn surface within the 3 x 3 x 3 cells round it
  const near = new Set();
  for (let i = 0; i < net.positions.length; i += 3) {
    const ci = Math.floor((net.positions[i] - R.x0) / R.cell), cj = Math.floor((net.positions[i + 1] - R.y0) / R.cell), ck = Math.floor((net.positions[i + 2] - R.z0) / R.cell);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) near.add(((ck + c) * R.ny + (cj + b)) * R.nx + (ci + a));
  }
  let outer = 0, far = 0;
  for (let k = 1; k < R.nz - 1; k++) for (let j = 1; j < R.ny - 1; j++) for (let i = 1; i < R.nx - 1; i++) {
    if (!R.solidCell(i, j, k)) continue;
    if (R.solidCell(i + 1, j, k) && R.solidCell(i - 1, j, k) && R.solidCell(i, j + 1, k) && R.solidCell(i, j - 1, k) && R.solidCell(i, j, k + 1) && R.solidCell(i, j, k - 1)) continue;
    // (a cell open only to the ground under it is under the seabed)
    if (R.y0 + (j + 1) * R.cell <= world.floorAt(R.x0 + (i + 0.5) * R.cell, R.z0 + (k + 0.5) * R.cell)) continue;
    outer++;
    if (!near.has((k * R.ny + j) * R.nx + i)) far++;
  }
  assert.ok(outer > 20000);
  assert.equal(far, 0, `${far} of ${outer} outer rock cells have no drawn rock within a cell`);
});

// ---------------------------------------------------------------- the cave
test("the cave: a passage at least 6 m wide and tall all along the exported centreline, from the portal to the blue hole and up", () => {
  const line = D.CAVE.line;
  assert.equal(D.CAVE.minClear, 6);
  assert.deepEqual(line.filter((p) => p.tag).map((p) => p.tag), ["approach", "portal", "chamber", "sump", "shaft", "exit"]);
  let len = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    len += d;
    // the cross-section: a 6 x 6 m square across the line (one side level,
    // the other square to it and to the line), sampled every 0.75 m
    const t0 = { x: (b.x - a.x) / d, y: (b.y - a.y) / d, z: (b.z - a.z) / d };
    let u = { x: -t0.z, y: 0, z: t0.x };
    if (Math.hypot(u.x, u.z) < 1e-6) u = { x: 1, y: 0, z: 0 };
    const ul = Math.hypot(u.x, u.y, u.z); u = { x: u.x / ul, y: u.y / ul, z: u.z / ul };
    const v = { x: u.y * t0.z - u.z * t0.y, y: u.z * t0.x - u.x * t0.z, z: u.x * t0.y - u.y * t0.x };
    for (let t = 0; t <= d; t += 0.5) {
      const x = a.x + t0.x * t, y = a.y + t0.y * t, z = a.z + t0.z * t;
      for (let p = -3; p <= 3; p += 0.75) for (let q = -3; q <= 3; q += 0.75) {
        const X = x + u.x * p + v.x * q, Y = y + u.y * p + v.y * q, Z = z + u.z * p + v.z * q;
        assert.ok(!world.solidAt(X, Y, Z), `rock at ${X.toFixed(1)}, ${Y.toFixed(1)}, ${Z.toFixed(1)} (segment ${i})`);
      }
    }
  }
  assert.ok(Math.abs(len - D.CAVE.length) < 1e-6);
  // short (the compact map): 41 m from the portal to the chamber, 41 m on to the shaft, 27 m up it
  assert.ok(len > 100 && len < 160, `${len.toFixed(0)} m`);
  // it really is a cave: rock overhead for most of the way, and it opens to the sky at the end
  let roofed = 0, n = 0;
  for (let i = 1; i < line.length - 3; i++) { const p = line[i]; n++; if (world.groundHeight(p.x, p.z) > p.y + 6) roofed++; }
  assert.ok(roofed >= n - 1, `${roofed} of ${n} points under rock`);
  const exit = line[line.length - 1];
  assert.equal(exit.tag, "exit");
  for (let y = exit.y; y < D.SEA_LEVEL; y += 0.5) assert.ok(!world.solidAt(exit.x, y, exit.z, 3));
  assert.ok(exit.x === D.BREACH.x && exit.z === D.BREACH.z, "the breach is over the blue hole");
  // the chamber is wider (the lost diver's room)
  assert.ok(D.CAVE.chamber.r >= 9);
});

test("the cave's walls stop a drone; its floor holds one; a drone rising under a lintel stops below it", () => {
  const P = { pos: null, vel: null };
  // into the tunnel wall: blocked sideways, held there
  const c = D.CAVE.line[4], d = D.CAVE.line[5];
  const ux = (d.z - c.z), uz = -(d.x - c.x), L = Math.hypot(ux, uz);   // across the tunnel
  let prev = { x: c.x, y: c.y, z: c.z }, hits = 0;
  P.pos = { ...prev }; P.vel = { x: 0, y: 0, z: 0 };
  for (let s = 0; s < 400; s++) {
    prev = { ...P.pos };
    P.pos.x += (ux / L) * 0.1; P.pos.z += (uz / L) * 0.1;
    if (world.collide(prev, P)) hits++;
  }
  assert.ok(hits > 0, "the wall stopped it");
  assert.ok(Math.hypot(P.pos.x - c.x, P.pos.z - c.z) < 12, "it did not pass through the rock");
  assert.ok(!world.sea.rock.boxHits(P.pos.x - DRONE_RADIUS, P.pos.x + DRONE_RADIUS, P.pos.y + 0.05, P.pos.y + DRONE_HALF_HEIGHT, P.pos.z - DRONE_RADIUS, P.pos.z + DRONE_RADIUS), "and is not left inside it");
  // the floor: groundHeight is the rock surface under the drone (it lands there)
  const g = world.groundHeight(c.x, c.z, c.y);
  assert.ok(g < c.y - 3 && world.sea.rock.solidAt(c.x, g - 0.5, c.z) && !world.sea.rock.solidAt(c.x, g + 0.5, c.z));
  // a lintel: the gateway's, from below
  const G = D.GATEWAY;
  const f = { pos: { x: G.x, y: G.top - DRONE_HALF_HEIGHT - 0.05, z: G.z }, vel: { x: 0, y: 2, z: 0 } };
  const before = { ...f.pos };
  f.pos.y += 0.4;
  assert.ok(world.collide(before, f));
  assert.ok(Math.abs(f.pos.y - (G.top - DRONE_HALF_HEIGHT)) < 1e-9 && f.vel.y === 0, "stopped under the lintel");
  assert.equal(f.pos.x, G.x);
});

// ---------------------------------------------------------------- the mission's data
test("the pad, the dive, Atlantis, the breach and the landing are where the mission needs them", () => {
  // the pad: on the Palm's crescent, open sky over it, the drone starts on it
  const P = D.PAD;
  assert.equal(world.floorAt(P.x, P.z), P.y);
  for (let a = 0; a < 6.28; a += 0.4) for (let r = 0; r <= 22; r += 2) for (let y = P.y + 0.5; y < 60; y += 2) assert.ok(!world.solidAt(P.x + Math.cos(a) * r, y, P.z + Math.sin(a) * r), "something over the pad");
  const s = new Session(missionFor());
  const f = s.player.flight;
  assert.equal(f.pos.y, P.y, "the drone starts standing on the pad");
  // take off, hop, come back down onto the pad: lands on it (a hub finish)
  for (let i = 0; i < 60 * 3; i++) s.player.step({ climb: 1 }, 1 / 60, s.world);
  assert.ok(f.pos.y > P.y + 8 && f.airborne);
  for (let i = 0; i < 60 * 12 && f.airborne; i++) s.player.step({ climb: -0.6 }, 1 / 60, s.world);
  assert.ok(!f.airborne && Math.abs(f.pos.y - P.y) < 1e-9 && onPad(s.world, f.pos), "landed back on the pad");
  // the start faces the supertall
  const yaw = D.PAD_YAW_TO_BURJ, hx = -Math.sin(yaw), hz = -Math.cos(yaw), bx = D.BURJ.x - P.x, bz = D.BURJ.z - P.z;
  assert.ok((hx * bx + hz * bz) / Math.hypot(bx, bz) > 0.999);
  // the dive: open water 12 m deep, nothing above it, the trench beyond
  assert.ok(world.waterDepthAt(D.DIVE.x, D.DIVE.z) > 10);
  for (let y = world.floorAt(D.DIVE.x, D.DIVE.z) + 7; y < 60; y += 1) assert.ok(!world.solidAt(D.DIVE.x, y, D.DIVE.z, 6), `something near the dive at ${y}`);
  // Atlantis: every named place is in open water, under the surface, over the ruins
  for (const [k, p] of Object.entries(D.ATLANTIS)) {
    assert.ok(world.isUnderwater(p) || k === "poseidon" || k === "colossus" || k === "rotunda" || k === "shrine" || k === "tholos" || k === "fallen", k);
    assert.ok(p.y < -10 && p.y > D.TRENCH_FLOOR - 1, `${k} at ${p.y}`);
  }
  for (const k of ["gateway", "avenue", "portal"]) assert.ok(!world.solidAt(D.ATLANTIS[k].x, D.ATLANTIS[k].y, D.ATLANTIS[k].z, 2), `${k} is open water`);
  assert.ok(!world.solidAt(D.ATLANTIS.temple.door.x, D.ATLANTIS.temple.door.y, D.ATLANTIS.temple.door.z, 1.5), "the temple's door");
  // the landing: the pad (hub), or the yacht's helideck as a landmark pad
  assert.deepEqual(D.LANDING, { x: P.x, z: P.z, roof: P.y, kind: "hub" });
  const deck = landmarkPad(L, { kind: "yacht-deck", clear: 1.5 });
  assert.ok(deck && Math.abs(deck.roof - D.YACHT.heli.top) < 1e-9, "the yacht's helideck is a flat, open pad");
  for (let y = deck.roof + 1.5; y < 60; y += 1) assert.ok(!world.solidAt(deck.x, y, deck.z, 1), `over the helideck at ${y}`);
});

test("the big landmarks: the supertall huge and far, the sail hotel on its island; both solid within reach", () => {
  const B = D.BURJ, dist = Math.hypot(B.x - D.PAD.x, B.z - D.PAD.z);
  assert.ok(B.h > 828 * 1.4 && dist > 1800, "larger than life, far away");
  assert.ok(world.floorAt(B.x, B.z) > 1.5, "on the mainland");
  // solid under the ceiling across its footprint, at the core and out along each wing
  for (const a of D.BURJ_WINGS) for (let r = 0; r < D.BURJ_PLAN.reach - 1; r += 4) for (const y of [5, 60, 119]) assert.ok(world.solidAt(B.x + Math.cos(a) * r, y, B.z - Math.sin(a) * r), `wing ${a.toFixed(2)} at ${r} m`);
  assert.ok(!world.solidAt(B.x + D.BURJ_PLAN.reach + 6, 50, B.z));
  // the sail hotel: on its island, offshore, its plan solid to the ceiling
  const S = D.SAIL;
  assert.ok(world.floorAt(S.x, S.z) === D.LAND_Y && S.z < D.COAST_Z - 200);
  for (const y of [1, 40, 80, 119]) {
    const plan = D.sailPlan(y), c = Math.cos(D.SAIL_ROT), s = Math.sin(D.SAIL_ROT);
    for (const p of [...plan.body, ...plan.front]) {
      const ix = plan.back + (p.x - plan.back) * 0.97, iz = p.z * 0.97;    // just inside the outline
      assert.ok(world.solidAt(S.x + ix * c + iz * s, D.LAND_Y + y, S.z - ix * s + iz * c), `sail plan at ${y} m`);
    }
  }
  // the gap between the island and the coast is open water under the bridge's deck
  const Br = D.SAIL_BRIDGE;
  assert.ok(!world.solidAt(Br.x - 3, 2, (Br.z0 + Br.z1) / 2 + 3) && world.solidAt(Br.x, Br.top - 0.1, (Br.z0 + Br.z1) / 2));
});

test("the drawing builds every part, and the life moves (fish and rays) without errors", () => {
  const { root, updaters } = drawing();
  const names = new Set();
  root.traverse((o) => { if (o.name) names.add(o.name); });
  for (const n of ["villas", "roofs", "crescent-hotels", "yacht", "sail-wings", "sail-fabric", "marina", "burj", "downtown", "columns", "atlantis-marble", "atlantis-walls", "atlantis-statues", "mount"]) assert.ok(names.has(n), n);
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(D.TEMPLE.x + 20, -20, D.TEMPLE.z);
  for (let t = 0; t < 3; t += 0.5) for (const u of updaters) u(0.5, t, cam);
  // the deep parts are shown only under water, the Palm only above it
  const groups = Object.fromEntries(root.children.map((g) => [g.name, g]));
  assert.ok(groups["dubai-deep"].userData.underwaterOnly && groups["dubai-above"].userData.aboveWater && !groups["dubai-both"].userData.aboveWater);
});

test("the world builds fast enough for a level load (sea baked once per map)", () => {
  const t = performance.now();
  for (let i = 0; i < 3; i++) buildWorld(route, { map: D.DUBAI });
  assert.ok((performance.now() - t) / 3 < 150, "rebuilding a session's world reuses the baked sea");
  assert.equal(prepareSea(D.DUBAI_SEA), world.sea, "cached");
});
