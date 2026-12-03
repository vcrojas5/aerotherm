// Giza (src/locations/giza.js), the Fan Failure level: a compact plateau
// with larger-than-life monuments, a handful of gates each at a monument,
// gates and pyramids in view from the start pad, fly-throughs that are
// honest (the drone fits through, the rims are solid), and what you see
// is what you hit (the drawing and the solids come from the same numbers).

import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { buildWorld, solidTop, ALTITUDE_CEILING, RING_RADIUS, DRONE_RADIUS, DRONE_HALF_HEIGHT } from "../src/sim/world.js";
import { MAPS } from "../src/sim/maps.js";
import { missionById } from "../src/sim/missions.js";
import { DroneSim } from "../src/sim/droneSim.js";
import { worldProbe } from "../src/render/intro.js";
import {
  GIZA, buildGiza, LANDMARKS, KHUFU, KHAFRE, MENKAURE, SPHINX, ANKH, RA, TEMPLE, STATUES, tx, tz, PLATEAU,
} from "../src/locations/giza.js";

const m = missionById("fan-failure");
const world = buildWorld(m.route, { map: MAPS[m.map] });
const gates = m.route.gates;
const near = (g, x, z, r) => Math.hypot(g.x - x, g.z - z) < r;

test("Fan Failure is flown at Giza, still Victoria's FT-03 relay with the fans failing 10 s after take-off", () => {
  assert.equal(m.map, "giza");
  assert.equal(MAPS.giza, GIZA);
  assert.equal(m.victoria.code, "FT-03");
  assert.equal(m.prewarm.seconds, 720);
  assert.equal(m.fanFailAfter, 10);
  assert.equal(typeof GIZA.decorate, "function");
});

test("a handful of gates, each at a monument, on a compact plateau", () => {
  assert.ok(gates.length >= 5 && gates.length <= 7, `${gates.length} gates`);
  const pickup = world.stops[0];
  const at = [
    near(pickup, SPHINX.x, SPHINX.rump + SPHINX.s * 66, 60) && world.buildings.some((b) => b.kind === "giza-sphinx" && b.h === pickup.roof),   // the pickup, on the Sphinx's head
    near(gates[0], ANKH.x, ANKH.z, 1),                             // the ankh's loop
    gates.some((g) => near(g, TEMPLE.x, TEMPLE.anchor, 1)),        // Pylon I's gateway
    gates.some((g) => near(g, RA.x, RA.z, 1)),                     // Ra's sun disk
  ];
  assert.deepEqual(at, [true, true, true, true]);
  // monuments within a kilometre square; legs no longer than the temple's straight
  const mon = LANDMARKS.filter((b) => !["giza-plateau", "giza-nile"].includes(b.kind)).map((b) => ({ ...b, d: b.d ?? b.w }));
  const xs = mon.flatMap((b) => [b.x - b.w / 2, b.x + b.w / 2]), zs = mon.flatMap((b) => [b.z - b.d / 2, b.z + b.d / 2]);
  assert.ok(Math.max(...xs) - Math.min(...xs) < 1000 && Math.max(...zs) - Math.min(...zs) < 1000, "monuments fit in 1 km");
  const pts = [{ ...m.route.start, y: 0 }, pickup, ...gates];
  for (let i = 0; i < pts.length - 1; i++) assert.ok(Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z) < 420, `leg ${i}`);
});

test("the three pyramids keep their real slopes; Khufu tops the flight ceiling, so you go round it", () => {
  const slope = (p) => (Math.atan(p.h / (p.w / 2)) * 180) / Math.PI;
  assert.ok(Math.abs(slope(KHUFU) - 51.8) < 1, `Khufu ${slope(KHUFU)}`);
  assert.ok(Math.abs(slope(KHAFRE) - 53.1) < 1, `Khafre ${slope(KHAFRE)}`);
  assert.ok(Math.abs(slope(MENKAURE) - 51.3) < 1, `Menkaure ${slope(MENKAURE)}`);
  assert.ok(KHUFU.h > ALTITUDE_CEILING && KHUFU.top <= ALTITUDE_CEILING);
  assert.ok(world.buildings.filter((b) => b.shape === "pyramid").length >= 3);
});

test("larger than life: the Sphinx, the gods, the ankh and the sun disk are colossal", () => {
  const top = (kind) => Math.max(...LANDMARKS.filter((b) => b.kind === kind).map((b) => b.h));
  assert.ok(top("giza-sphinx") > 45, `Sphinx ${top("giza-sphinx")} m`);
  for (const k of ["giza-bastet", "giza-tut"]) assert.ok(top(k) > 50, `${k} ${top(k)} m`);
  for (const k of ["giza-anubis", "giza-horus"]) assert.ok(top(k) > 38, `${k} ${top(k)} m`);
  assert.ok(top("giza-ankh") > 55, `ankh ${top("giza-ankh")} m`);
  assert.ok(RA.R * 2 > 35, "the sun disk is over 35 m across");
});

test("from the start pad you see the first gates and all three pyramids", () => {
  const probe = worldProbe(world);
  const eye = { x: m.route.start.x, y: 2, z: m.route.start.z + 3.6 };   // the follow camera on the pad
  // (a gate inside an arch: sample the line against the solids themselves, raised ones included)
  const sees = (a, b) => { const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)); for (let i = 1; i < n - 3; i++) { const t = i / n; if (inSolid({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t })) return false; } return true; };
  for (const g of gates.slice(0, 2)) assert.ok(sees(eye, g), `gate at ${g.x}, ${g.z}`);
  // each pyramid's upper part is in view over everything in front of it
  // (points 1 m off the middle of each south face, the face toward the pad, at 55-85 % of its height)
  for (const p of [KHUFU, KHAFRE, MENKAURE]) {
    const seen = [0.55, 0.7, 0.85].filter((f) => probe.sees(eye, { x: p.x, y: p.h * f, z: p.z + (p.w / 2) * (1 - f) + 1 }));
    assert.ok(seen.length >= 1, `pyramid at ${p.x}, ${p.z}`);
  }
});

// ring points (the gate's circle) in world space
function ringPoints(i, n = 24) {
  const g = world.gates[i], c = g.center, s = g.side;
  return Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2; return { x: c.x + s.x * Math.cos(a) * RING_RADIUS, y: c.y + Math.sin(a) * RING_RADIUS, z: c.z + s.z * Math.cos(a) * RING_RADIUS }; });
}
const inSolid = (p, pad = 0) => world.buildings.some((b) => {
  if (b.kind === "giza-plateau" || b.kind === "giza-nile") return false;
  const top = solidTop(b, p.x, p.z);
  if (b.shape === "pyramid") return p.y < top + pad;
  return Math.abs(p.x - b.x) <= b.w / 2 + pad && Math.abs(p.z - b.z) <= b.d / 2 + pad && p.y <= b.h + pad && p.y >= (b.y0 ?? 0) - pad;
});

test("every gate's ring is clear of every solid by more than the drone's size (the ankh's loop, the gateway, the sun disk)", () => {
  for (let i = 0; i < gates.length; i++) for (const p of ringPoints(i)) assert.ok(!inSolid(p, DRONE_RADIUS + 0.5), `gate ${i} ring at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`);
});

test("fly-throughs are real: the rims round the ankh's loop, Pylon I's gateway and the sun disk are solid", () => {
  // just outside each ring, a little beyond the opening, there is stone or gold
  const rimHit = (i, r) => {
    const g = world.gates[i], c = g.center, s = g.side;
    let hits = 0;
    for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; if (inSolid({ x: c.x + s.x * Math.cos(a) * r, y: c.y + Math.sin(a) * r, z: c.z + s.z * Math.cos(a) * r })) hits++; }
    return hits;
  };
  const ankh = gates.findIndex((g) => near(g, ANKH.x, ANKH.z, 1)), pylon = gates.findIndex((g) => near(g, TEMPLE.x, TEMPLE.anchor, 1)), disk = gates.findIndex((g) => near(g, RA.x, RA.z, 1));
  // the ankh's loop, in its own plane: halfway between the hole and the outer edge, all round
  let ah = 0;
  for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2, s = ANKH.s; if (inSolid({ x: ANKH.x + Math.cos(a) * s * (ANKH.ai + ANKH.ao) / 2, y: s * (ANKH.cy + Math.sin(a) * (ANKH.bi + ANKH.bo) / 2), z: ANKH.z })) ah++; }
  assert.equal(ah, 24, "ankh loop");
  assert.ok(ankh >= 0);
  assert.ok(rimHit(disk, RA.hole + 3) >= 14, "sun disk");
  assert.ok(rimHit(pylon, 16) >= 10, "pylon gateway");
});

test("a drone flies through Pylon I's gateway and the ankh's loop untouched, and bumps into the lintel and the loop's rim", () => {
  const fly = (x, y, z, yaw, seconds) => {
    const d = new DroneSim({ start: { x, y: 0, z, yaw } });
    d.flight.pos.y = y; d.flight.airborne = true;
    for (let t = 0; t < seconds; t += 1 / 60) d.step({ forward: 1, climb: 0, right: 0, yaw: 0 }, 1 / 60, world);
    return d;
  };
  const P1 = TEMPLE.pylons[0], lintel = P1.lintel * TEMPLE.s;
  // southward through the gateway (yaw pi: forward is +z)
  const through = fly(TEMPLE.x, 20, tz(P1.z0) - 40, Math.PI, 6);
  assert.equal(through.bumps, 0, "through the gateway");
  assert.ok(through.flight.pos.z > tz(P1.z1) + 10, `passed it (${through.flight.pos.z.toFixed(0)})`);
  const lin = fly(TEMPLE.x, lintel + 2, tz(P1.z0) - 40, Math.PI, 6);
  assert.ok(lin.bumps >= 1 && lin.flight.pos.z < tz(P1.z0), "the lintel is a wall");
  // northward through the ankh (yaw 0: forward is -z)
  const g = gates.find((q) => near(q, ANKH.x, ANKH.z, 1));
  const a = fly(ANKH.x, g.y, ANKH.z + 40, 0, 6);
  assert.equal(a.bumps, 0, "through the loop");
  assert.ok(a.flight.pos.z < ANKH.z - 10);
  const rim = fly(ANKH.x + ANKH.s * (ANKH.ai + 1.5), ANKH.cy * ANKH.s, ANKH.z + 40, 0, 6);
  assert.ok(rim.bumps >= 1 && rim.flight.pos.z > ANKH.z, "the loop's side is solid");
});

test("the long straight from Pylon I to the sun disk runs down the temple's axis, between the gods", () => {
  const p = gates.findIndex((g) => near(g, TEMPLE.x, TEMPLE.anchor, 1));
  assert.ok(near(gates[p + 1], RA.x, RA.z, 1) && gates[p + 1].x === TEMPLE.x, "straight on to the disk");
  // statues of the avenue stand on both sides of the line, close to it
  const avenue = STATUES.filter((s) => ["bastet", "anubis", "tut"].includes(s.god));
  assert.ok(avenue.some((s) => s.x < TEMPLE.x - 20) && avenue.some((s) => s.x > TEMPLE.x + 20));
  for (const s of avenue) assert.ok(s.z > TEMPLE.anchor && s.z < RA.z && Math.abs(s.x - TEMPLE.x) < 45, `${s.god} at ${s.x}`);
  // the line itself is open from the gateway to the disk at gate height, with room for the drone
  for (let z = TEMPLE.anchor; z <= RA.z; z += 2) for (const dx of [-3, 0, 3]) assert.ok(!inSolid({ x: TEMPLE.x + dx, y: 20, z }, DRONE_RADIUS), `blocked at ${z}`);
});

test("only the map's own monuments are solid here: no generated tomb rows, no invisible kinds", () => {
  assert.ok(!world.buildings.some((b) => b.kind === "mastaba" || b.kind === "rock"));
  for (const b of world.buildings) assert.ok(["block", "hospital"].includes(b.kind) || b.kind.startsWith("giza-"), b.kind);
  // and no village block stands on the plateau
  for (const b of world.buildings.filter((x) => x.kind === "block")) assert.ok(b.z - b.d / 2 > PLATEAU.edge, `block at ${b.x}, ${b.z}`);
});

// What you see is what you hit. The drawn surfaces are sampled on a
// lattice about a metre apart. Every sample above 1.2 m lies inside (within
// 1.0 m of) a solid; and every solid is filled by drawing: the samples
// inside it reach to within 1.5 m of each of its sides and of its top.
test("what you see is what you hit: the drawing and the solids agree", () => {
  const bins = buildGiza(THREE);
  const solids = LANDMARKS.filter((b) => !["giza-plateau", "giza-nile"].includes(b.kind)).map((b) => ({ ...b, d: b.d ?? b.w }));
  const CELL = 20, grid = new Map();
  const key = (i, j) => i * 100003 + j;
  for (const b of solids) {
    for (let i = Math.floor((b.x - b.w / 2 - 2) / CELL); i <= Math.floor((b.x + b.w / 2 + 2) / CELL); i++)
      for (let j = Math.floor((b.z - b.d / 2 - 2) / CELL); j <= Math.floor((b.z + b.d / 2 + 2) / CELL); j++) { const k = key(i, j); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(b); }
  }
  const tol = 1.0, ext = new Map(solids.map((b) => [b, { x0: Infinity, x1: -Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity }]));
  const within = (b, x, y, z, pad) => {
    if (b.shape === "pyramid") { const r = Math.max(Math.abs(x - b.x), Math.abs(z - b.z)); return r <= b.w / 2 + pad && y <= b.h * (1 - (r - pad) / (b.w / 2)) + pad; }
    return Math.abs(x - b.x) <= b.w / 2 + pad && Math.abs(z - b.z) <= b.d / 2 + pad && y <= b.h + pad && y >= (b.y0 ?? 0) - pad;
  };
  const outside = [];
  const sample = (mat, x, y, z) => {
    const list = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? [];
    let ok = y <= 1.2;
    for (const b of list) if (within(b, x, y, z, tol)) {
      ok = true;
      if (b.shape !== "pyramid" && within(b, x, y, z, 0.01)) { const e = ext.get(b); e.x0 = Math.min(e.x0, x); e.x1 = Math.max(e.x1, x); e.y1 = Math.max(e.y1, y); e.z0 = Math.min(e.z0, z); e.z1 = Math.max(e.z1, z); }
    }
    if (!ok) outside.push(`${mat} ${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)}`);
  };
  const A = new THREE.Vector3(), B = new THREE.Vector3(), Cc = new THREE.Vector3(), P = new THREE.Vector3();
  for (const [mat, g] of Object.entries(bins)) {
    const p = g.attributes.position.array;
    for (let i = 0; i < p.length; i += 9) {
      A.fromArray(p, i); B.fromArray(p, i + 3); Cc.fromArray(p, i + 6);
      const edge = Math.max(A.distanceTo(B), B.distanceTo(Cc), Cc.distanceTo(A));
      const n = Math.min(300, Math.max(1, Math.ceil(edge)));   // a lattice of points about 1 m apart along the longest edge
      for (let a = 0; a <= n; a++) for (let c = 0; c <= n - a; c++) {
        const u = a / n, v = c / n;
        P.copy(A).multiplyScalar(1 - u - v).addScaledVector(B, u).addScaledVector(Cc, v);
        sample(mat, P.x, P.y, P.z);
      }
    }
  }
  assert.equal(outside.length, 0, `drawn but not solid: ${outside.slice(0, 8).join("; ")} (${outside.length})`);
  const empty = [];
  for (const b of solids.filter((x) => x.shape !== "pyramid")) {
    const e = ext.get(b), gap = 1.5;
    if (!(e.x0 <= b.x - b.w / 2 + gap && e.x1 >= b.x + b.w / 2 - gap && e.z0 <= b.z - b.d / 2 + gap && e.z1 >= b.z + b.d / 2 - gap && e.y1 >= b.h - gap))
      empty.push(`${b.kind} [${[b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2, b.y0 ?? 0, b.h].map((v) => v.toFixed(1))}] drawn [${[e.x0, e.x1, e.z0, e.z1, e.y1].map((v) => v.toFixed(1))}]`);
  }
  assert.equal(empty.length, 0, `solid but not drawn: ${empty.slice(0, 6).join("; ")} (${empty.length})`);
});
