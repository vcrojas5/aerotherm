// Giza (src/locations/giza.js), the Fan Failure level: a compact plateau
// with larger-than-life monuments, a short relay (the pickup on the
// Sphinx's head, then a quiz gate on every leg to the hospital), the
// first gate and the pyramids in view from the start pad, fly-throughs
// that are honest (the drone fits through, the rims are solid), and what
// you see is what you hit (the drawing and the solids come from the same
// numbers).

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

test("a short hop: the pickup on the Sphinx's head, then three quiz gates and the hospital, under 700 m in all", () => {
  const pickup = world.stops[0];
  assert.ok(near(pickup, SPHINX.x, SPHINX.rump + SPHINX.s * 66, 20) && world.buildings.some((b) => b.kind === "giza-sphinx" && b.h === pickup.roof), "the pickup, on the Sphinx's head");
  assert.ok(pickup.roof > 45, `the head is high (${pickup.roof} m)`);
  // every gate is a quiz gate (no plain rings), one question each, in order
  assert.equal(gates.length, 3);
  assert.deepEqual(gates.map((g) => g.quiz), [0, 1, 2]);
  assert.equal(m.quiz.length, gates.length);
  assert.ok(world.gates.every((g) => g.rings.length === 3 && g.leg === 1), "A/B/C rings, all flown with the antivenom aboard");
  // legs: each quiz gate 70-150 m after the point before it, so its question
  // card (src/ui/quizCue.js: shown 60-130 m out) is up in time; the whole
  // flight, start to hospital, is under 700 m
  const pts = [{ ...m.route.start }, pickup, ...gates, m.route.finish];
  const legs = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.z - pts[i].z));
  for (const L of legs.slice(1, 1 + gates.length)) assert.ok(L >= 70 && L <= 150, `quiz leg ${L.toFixed(0)} m`);
  const total = legs.reduce((a, b) => a + b, 0);
  assert.ok(total > 500 && total < 700, `route ${total.toFixed(0)} m`);
  // the start pad is close to both ends: the Sphinx and the hospital
  assert.ok(legs[0] < 220 && Math.hypot(m.route.finish.x - m.route.start.x, m.route.finish.z - m.route.start.z) < 260);
  // monuments within a kilometre square
  const mon = LANDMARKS.filter((b) => !["giza-plateau", "giza-nile"].includes(b.kind)).map((b) => ({ ...b, d: b.d ?? b.w }));
  const xs = mon.flatMap((b) => [b.x - b.w / 2, b.x + b.w / 2]), zs = mon.flatMap((b) => [b.z - b.d / 2, b.z + b.d / 2]);
  assert.ok(Math.max(...xs) - Math.min(...xs) < 1000 && Math.max(...zs) - Math.min(...zs) < 1000, "monuments fit in 1 km");
});

test("each quiz gate stands in an open square: from the leg's line, 30 m out, every ring can be reached in a straight slide", () => {
  for (const g of world.gates) {
    const from = { x: g.center.x - g.normal.x * 30, y: g.center.y, z: g.center.z - g.normal.z * 30 };
    for (const r of g.rings) {
      for (let k = 0; k <= 30; k++) {
        const t = k / 30, p = { x: from.x + t * (r.x - from.x), y: r.y, z: from.z + t * (r.z - from.z) };
        assert.ok(!inSolid(p, DRONE_RADIUS + 1), `gate ${g.index} ring ${r.label} blocked at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
      }
    }
  }
});

test("past Ra's sun disk and over Khepri: a pilot lined up early for ring A, B or C still clears them", () => {
  // the leg from the first quiz gate to the second, and the same line 16 m
  // either side (a pilot who read the card early and slid over), at 20 m
  const a = world.gates[0].center, b = world.gates[1], n = b.normal, s = b.side;
  let passRa = Infinity;
  for (const off of [-16, 0, 16]) {
    for (let k = 0; k <= 100; k++) {
      const t = k / 100, p = { x: a.x + t * (b.center.x - a.x) + s.x * off, y: 20, z: a.z + t * (b.center.z - a.z) + s.z * off };
      assert.ok(!inSolid(p, DRONE_RADIUS + 1), `offset ${off} blocked at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
      if (Math.abs(p.z - RA.z) < 3) passRa = Math.min(passRa, Math.abs(p.x - RA.x) - RA.R);
    }
  }
  assert.ok(passRa > 3 && passRa < 25, `Ra's disk is right beside the leg (${passRa.toFixed(1)} m off its rim)`);
  assert.ok(n.z > 0.5, "the leg runs south, toward the village");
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

test("from the start pad you see the first quiz gate, the Sphinx and all three pyramids", () => {
  const probe = worldProbe(world);
  const eye = { x: m.route.start.x, y: 2, z: m.route.start.z + 3.6 };   // the follow camera on the pad
  // (a gate inside an arch: sample the line against the solids themselves, raised ones included)
  const sees = (a, b) => { const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)); for (let i = 1; i < n - 3; i++) { const t = i / n; if (inSolid({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t })) return false; } return true; };
  assert.ok(sees(eye, gates[0]), `gate at ${gates[0].x}, ${gates[0].z}`);
  // the pickup on the Sphinx's head is in plain view straight ahead (a drone in its winch zone, 6 m up)
  const up = world.stops[0];
  assert.ok(probe.sees(eye, { x: up.x, y: up.roof + 6, z: up.z }), "the Sphinx's head");
  // each pyramid's upper part is in view over everything in front of it
  // (points 1 m off the middle of each south face, the face toward the pad, at 55-85 % of its height)
  for (const p of [KHUFU, KHAFRE, MENKAURE]) {
    const seen = [0.55, 0.7, 0.85].filter((f) => probe.sees(eye, { x: p.x, y: p.h * f, z: p.z + (p.w / 2) * (1 - f) + 1 }));
    assert.ok(seen.length >= 1, `pyramid at ${p.x}, ${p.z}`);
  }
});

// ring points (a gate's circle, or one of a quiz gate's A/B/C rings) in world space
function ringPoints(i, c = world.gates[i].center, n = 24) {
  const s = world.gates[i].side;
  return Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2; return { x: c.x + s.x * Math.cos(a) * RING_RADIUS, y: c.y + Math.sin(a) * RING_RADIUS, z: c.z + s.z * Math.cos(a) * RING_RADIUS }; });
}
const inSolid = (p, pad = 0) => world.buildings.some((b) => {
  if (b.kind === "giza-plateau" || b.kind === "giza-nile") return false;
  const top = solidTop(b, p.x, p.z);
  if (b.shape === "pyramid") return p.y < top + pad;
  return Math.abs(p.x - b.x) <= b.w / 2 + pad && Math.abs(p.z - b.z) <= b.d / 2 + pad && p.y <= b.h + pad && p.y >= (b.y0 ?? 0) - pad;
});

test("every ring of every quiz gate is clear of every solid by more than the drone's size", () => {
  for (let i = 0; i < gates.length; i++) for (const r of world.gates[i].rings) for (const p of ringPoints(i, r)) assert.ok(!inSolid(p, DRONE_RADIUS + 0.5), `gate ${i} ring ${r.label} at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`);
});

// The fly-throughs are no longer gates on the relay (it is a short quiz
// hop now), but they still stand on the map for anyone who strays from it:
// they must stay honest. Each faces z: its opening is in the x-y plane.
const OPENINGS = {
  pylon: { center: { x: TEMPLE.x, y: 20, z: TEMPLE.anchor }, side: { x: 1, z: 0 } },
  disk: { center: { x: RA.x, y: RA.y, z: RA.z }, side: { x: 1, z: 0 } },
};

test("fly-throughs are real: the rims round the ankh's loop, Pylon I's gateway and the sun disk are solid", () => {
  // just outside each opening, a little beyond it, there is stone or gold
  const rimHit = (o, r) => {
    const c = o.center, s = o.side;
    let hits = 0;
    for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; if (inSolid({ x: c.x + s.x * Math.cos(a) * r, y: c.y + Math.sin(a) * r, z: c.z + s.z * Math.cos(a) * r })) hits++; }
    return hits;
  };
  // the ankh's loop, in its own plane: halfway between the hole and the outer edge, all round
  let ah = 0;
  for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2, s = ANKH.s; if (inSolid({ x: ANKH.x + Math.cos(a) * s * (ANKH.ai + ANKH.ao) / 2, y: s * (ANKH.cy + Math.sin(a) * (ANKH.bi + ANKH.bo) / 2), z: ANKH.z })) ah++; }
  assert.equal(ah, 24, "ankh loop");
  assert.ok(rimHit(OPENINGS.disk, RA.hole + 3) >= 14, "sun disk");
  assert.ok(rimHit(OPENINGS.pylon, 16) >= 10, "pylon gateway");
  // and the openings themselves are clear by more than the drone's size
  for (const o of Object.values(OPENINGS)) for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2, c = o.center;
    assert.ok(!inSolid({ x: c.x + o.side.x * Math.cos(a) * RING_RADIUS, y: c.y + Math.sin(a) * RING_RADIUS, z: c.z + o.side.z * Math.cos(a) * RING_RADIUS }, DRONE_RADIUS + 0.5), `opening at ${c.x}, ${c.z}`);
  }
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
  const a = fly(ANKH.x, ANKH.cy * ANKH.s - 6, ANKH.z + 40, 0, 6);   // a little below the loop's centre
  assert.equal(a.bumps, 0, "through the loop");
  assert.ok(a.flight.pos.z < ANKH.z - 10);
  const rim = fly(ANKH.x + ANKH.s * (ANKH.ai + 1.5), ANKH.cy * ANKH.s, ANKH.z + 40, 0, 6);
  assert.ok(rim.bumps >= 1 && rim.flight.pos.z > ANKH.z, "the loop's side is solid");
});

test("the long straight from Pylon I to the sun disk runs down the temple's axis, between the gods", () => {
  // (the axis carries on south as the relay's village lane, x = TEMPLE.x)
  assert.equal(RA.x, TEMPLE.x);
  assert.ok(gates.slice(1).every((g) => g.x === TEMPLE.x), "the lane's quiz gates are on the axis");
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
