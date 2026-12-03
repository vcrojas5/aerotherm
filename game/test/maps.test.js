// Maps and city geometry: the exact lane clearance, pyramid collision,
// every course flyable along its gate line, streets walled by buildings
// taller than the gates, and the delivery map.

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld, rectSegDist, solidTop, DRONE_RADIUS } from "../src/sim/world.js";
import { MAPS } from "../src/sim/maps.js";
import { MISSIONS, FLIGHTS, missionById } from "../src/sim/missions.js";
import { DroneSim } from "../src/sim/droneSim.js";
import { ROADMAP, unlockedIds } from "../src/ui/roadmap.js";

const worldOf = (m) => buildWorld(m.route, { map: MAPS[m.map] });
const topAt = (w, x, z) => Math.max(0, ...w.buildings.map((b) => solidTop(b, x, z)));
// the same, for a line at height y: a raised solid (y0 > 0: an arch's
// vault, a bridge deck, the Eiffel Tower's first floor) that the line
// passes under with 2 m to spare does not count
const topOver = (w, x, z, y) => Math.max(0, ...w.buildings.map((b) => (b.y0 > 0 && y < b.y0 - 2 ? -Infinity : solidTop(b, x, z))));

test("rectSegDist: 0 when the segment crosses the rectangle, else the true gap", () => {
  // 10 x 10 box at the origin
  assert.equal(rectSegDist(0, 0, 10, 10, { x: -20, z: 0 }, { x: 20, z: 0 }), 0);       // straight through
  assert.equal(rectSegDist(0, 0, 10, 10, { x: 1, z: 1 }, { x: 2, z: 2 }), 0);           // inside
  assert.equal(rectSegDist(0, 0, 10, 10, { x: -20, z: 8 }, { x: 20, z: 8 }), 3);        // passes 3 m north of the face
  assert.ok(Math.abs(rectSegDist(0, 0, 10, 10, { x: 8, z: 8 }, { x: 20, z: 20 }) - Math.hypot(3, 3)) < 1e-12); // corner
  // diagonal that just misses the corner (5,5): line x + z = 12 is (12-10)/sqrt2 from it
  assert.ok(Math.abs(rectSegDist(0, 0, 10, 10, { x: 12, z: 0 }, { x: 0, z: 12 }) - 2 / Math.SQRT2) < 1e-12);
});

test("pyramids: the sloped face is solid, you can land on it, and the drone is pushed off it", () => {
  const P = { kind: "pyramid", shape: "pyramid", x: 0, z: 0, w: 100, h: 60 };
  assert.equal(solidTop(P, 0, 0), 60);                  // apex
  assert.equal(solidTop(P, 25, 0), 30);                 // half way up a face
  assert.equal(solidTop(P, 25, -25), 30);               // square pyramid: max-norm distance
  assert.equal(solidTop(P, 60, 0), -Infinity);          // outside the base
  const w = buildWorld({ start: { x: 0, z: 400 }, gates: [], finish: { x: 0, z: 800, roof: 10 } }, { map: { city: { seed: 1, block: 70, minH: 1, rangeNear: 0, rangeFar: 0, plazaChance: 1, landmarks: [P] } } });
  assert.equal(w.groundHeight(25, 0), 30);
  assert.equal(w.groundHeight(25, 0, 20), 0, "below the face there is no roof to stand on");
  // flying into the face at 20 m (face height there 30 m) is a bump; 5 m above it is not
  const flight = (x, y) => ({ pos: { x, y, z: 0 }, vel: { x: -5, y: 0, z: 0 } });
  const f1 = flight(24, 20); assert.equal(w.collide({ x: 26, y: 20, z: 0 }, f1), true); assert.equal(f1.pos.x, 26);
  const f2 = flight(24, 36); assert.equal(w.collide({ x: 26, y: 36, z: 0 }, f2), false);
});

test("flying into a pyramid face is a wall, not a free ramp; landing on a face works", () => {
  // a great pyramid (230 m base, 139 m tall) alone on open ground
  const G = { kind: "pyramid", shape: "pyramid", x: 0, z: 0, w: 230, h: 139 };
  const w = buildWorld({ start: { x: 0, z: 600 }, gates: [], finish: { x: 0, z: 900, roof: 10 } }, { map: { city: { seed: 1, block: 70, minH: 1, rangeNear: 0, rangeFar: 0, plazaChance: 1, landmarks: [G] } } });
  const P = w.buildings.find((b) => b.kind === "pyramid" && b.h === 139);
  for (const fwd of [1, 0.5, 0.25]) {
    // start 45 m east of the base, face west (forward = (-sin yaw, -cos yaw))
    const d = new DroneSim({ start: { x: P.x + P.w / 2 + 45, y: 0, z: P.z, yaw: Math.PI / 2 } });
    for (let t = 0; t < 60 && d.flight.pos.y < 20; t += 1 / 60) d.step({ climb: 1, forward: 0, right: 0, yaw: 0 }, 1 / 60, w);
    const y0 = d.flight.pos.y;
    let maxY = 0;
    for (let k = 0; k < 60 * 20; k++) { d.step({ climb: 0, forward: fwd, right: 0, yaw: 0 }, 1 / 60, w); maxY = Math.max(maxY, d.flight.pos.y); }
    assert.ok(maxY < y0 + 3, `forward ${fwd}: lifted from ${y0.toFixed(1)} to ${maxY.toFixed(1)} m`);
    assert.ok(d.bumps >= 1, `forward ${fwd}: hitting the face is a bump`);
  }
  // let down onto the face from above: it lands on the slope at the face height
  const d = new DroneSim({ start: { x: P.x + 40, y: 0, z: P.z, yaw: 0 } });
  d.flight.pos.y = 120; d.flight.airborne = true;
  for (let t = 0; t < 40; t += 1 / 60) d.step({ climb: -1, forward: 0, right: 0, yaw: 0 }, 1 / 60, w);
  assert.ok(Math.abs(d.flight.pos.y - solidTop(P, d.flight.pos.x, d.flight.pos.z)) < 0.2, `rests on the face (${d.flight.pos.y.toFixed(2)} m)`);
  assert.equal(d.bumps, 0);
});

// Every gate course can be flown on the straight line between gates:
// from the take-off pad to the pickup level at the pickup's pad height
// + 2 m (+ 8 m over a pad on the ground: the test pilot climbs there
// before it sets off), then straight on through the gates. Nothing solid
// within 2 m below the line (or 2 m above it, where it passes under a
// raised solid), checked at the drone's edge too. Left out: the first
// 60 m of a climb from the take-off pad, the pickup's 6 m winch zone,
// and, on the legs to and from the pickup, the landmark it stands on (you
// let down onto its top and take off from it; the line to it is 2 m over
// its top: the keyboard pilots fly these legs without a bump). Rooftop
// deliveries fly over the city by design (the playability tests).
// (Dinner Rush's legs fly over the rooftops: test/location-los-angeles.test.js)
// (the water level dives: its lines are checked against the rock and the ruins in test/dive.test.js)
for (const m of FLIGHTS.filter((x) => x.route.gates.length && !x.route.courier && !x.aquatic)) {
  test(`${m.id}: the straight gate line is clear of every building`, () => {
    const w = worldOf(m);
    const up = w.stops[0];
    const upY = up ? up.roof + (up.roof > 0 ? 2 : 8) : 0;
    // in the order flown: gates on the way to the pickup (gate.leg 0: the
    // Street Race's first two), the pickup, the rest of the gates
    const g0 = m.route.gates.filter((g) => g.leg === 0), g1 = m.route.gates.filter((g) => g.leg !== 0);
    const startY = up && !g0.length ? upY : 0;
    const pts = [{ x: m.route.start.x, y: startY, z: m.route.start.z }, ...g0, ...(up ? [{ x: up.x, y: upY, z: up.z, pad: true }] : []), ...g1];
    const own = up?.landmark ? w.buildings.filter((b) => b.kind === up.landmark) : [];
    const wo = { buildings: w.buildings.filter((b) => !own.includes(b)) };
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z);
      for (let d = i === 0 && !startY ? 60 : 0; d <= L; d += 2) {
        if ((b.pad && L - d < 6) || (a.pad && d < 6)) continue;
        const t = d / L, x = a.x + t * (b.x - a.x), z = a.z + t * (b.z - a.z), y = a.y + t * (b.y - a.y);
        for (const [ox, oz] of [[0, 0], [DRONE_RADIUS, 0], [-DRONE_RADIUS, 0], [0, DRONE_RADIUS], [0, -DRONE_RADIUS]]) {
          const top = topOver(a.pad || b.pad ? wo : w, x + ox, z + oz, y);
          assert.ok(top < y - 2, `leg ${i}->${i + 1} at (${x.toFixed(0)}, ${z.toFixed(0)}): solid to ${top.toFixed(1)} m, line at ${y.toFixed(1)} m`);
        }
      }
    }
  });
}

test("every course runs between buildings, not over them: the buildings beside each leg are taller than its gates", () => {
  // First Delivery is a chain of quiz squares one block apart: fewer
  // buildings line it, but those that do are still taller than its gates
  // (not the water level: its gates are in the sea, over drowned ruins)
  for (const m of FLIGHTS.filter((x) => x.route.gates.length && !x.route.courier && !x.aquatic)) {
    const minNear = m.route.quizPlaza ? 5 : 25;
    const w = worldOf(m);
    const pts = [{ ...m.route.start, y: 0 }, ...m.route.gates];
    let n = 0, taller = 0;
    // city blocks, plus a city's own landmark walls standing on the ground
    // (in Paris much of the route runs past the Grand Palais, the Arc, the
    // tower's pillars): both are walls you fly between
    const landmarkWall = (x) => x.kind !== "block" && !x.shape && !(x.y0 > 0) && x.h >= 15 && !["hospital", "restaurant", "home"].includes(x.kind);
    let blocks = 0;
    for (const b of w.buildings.filter((x) => x.kind === "block" || landmarkWall(x))) {
      let legY = -1;
      for (let i = 0; i < pts.length - 1; i++) if (rectSegDist(b.x, b.z, b.w, b.d, pts[i], pts[i + 1]) < 20) legY = Math.max(legY, pts[i].y, pts[i + 1].y);
      if (legY < 0) continue;
      if (b.kind !== "block") { if (b.h >= legY + 4) n++; continue; }   // a landmark counts only as a wall above you
      n++; blocks++;
      if (b.h >= legY + 4) taller++;
      assert.ok(b.h >= 15, `${m.id}: a ${b.h.toFixed(1)} m building beside the route`);
    }
    assert.ok(n >= minNear, `${m.id}: only ${n} buildings beside the route`);
    assert.ok(taller / blocks >= 0.85, `${m.id}: ${taller} of ${blocks} city blocks beside the route are taller than the gates`);
  }
  // and nothing is left of the old low "infill" blocks
  for (const m of FLIGHTS) assert.ok(!worldOf(m).buildings.some((b) => b.kind === "low"));
});

test("maps are compact: each district is about a kilometre across, built wall to wall", () => {
  for (const m of FLIGHTS) {
    const w = worldOf(m), G = w.grid;
    assert.ok(G.maxX - G.minX < 1200 && G.maxZ - G.minZ < 2200, `${m.id}: ${G.maxX - G.minX} x ${G.maxZ - G.minZ} m`);
    const blocks = w.buildings.filter((b) => b.kind === "block");
    // (a sea map has no street grid: the Palm's apartment rows and the coast's hotels are its blocks)
    if (w.sea) continue;
    // lots, not mega-blocks: most fronts are a normal building's width
    const fronts = blocks.map((b) => b.w).sort((a, b) => a - b);
    assert.ok(fronts[Math.floor(fronts.length / 2)] < (m.map === "midtown" ? 60 : 32), `${m.id}: median frontage ${fronts[fronts.length >> 1]}`);
  }
});

test("the delivery map lists every mission once, with a place and a goal", () => {
  assert.deepEqual(ROADMAP.map((r) => r.id), MISSIONS.map((m) => m.id), "the map and the mission list share one order");
  assert.deepEqual(MISSIONS.map((m) => m.id), ["first-delivery", "cool-budget", "dinner-rush", "street-race", "fan-failure", "deep-dive"]);
  for (const r of ROADMAP) { assert.ok(r.place && r.goal); assert.ok(r.x > 0 && r.x < 1000 && r.y > 0 && r.y < 600); }
});

test("deliveries unlock in map order: each opens once the one before is delivered", () => {
  const ids = ROADMAP.map((r) => r.id);
  assert.deepEqual([...unlockedIds(() => 0)], [ids[0]], "a new player can fly only the first");
  const best = { [ids[0]]: 1 };
  assert.deepEqual([...unlockedIds((id) => best[id] ?? 0)], ids.slice(0, 2), "one star on the first opens the second");
  best[ids[1]] = 3; best[ids[2]] = 1;
  assert.deepEqual([...unlockedIds((id) => best[id] ?? 0)], ids.slice(0, 4));
  // a delivery already flown stays open (e.g. played with the unlock switch on)
  assert.ok(unlockedIds((id) => (id === ids[4] ? 2 : 0)).has(ids[4]));
  assert.equal(unlockedIds(() => 0, true).size, ROADMAP.length, "the Settings switch opens all");
});

test("a raised solid (y0 > 0): fly under it, bump into it, land on top of it", async () => {
  const { buildWorld } = await import("../src/sim/world.js");
  const { DroneSim } = await import("../src/sim/droneSim.js");
  const route = { start: { x: 0, z: 0 }, gates: [{ x: 0, y: 10, z: -200 }], finish: { x: 0, z: -260, roof: 20, size: 30 } };
  const city = { seed: 1, margin: 60, grid: { avenue: { spacing: 100, width: 24 }, street: { spacing: 70, width: 18 } }, near: [20, 30], far: [10, 20],
    landmarks: [{ kind: "billboard", x: 0, z: -100, w: 30, d: 2, h: 22, y0: 14, clearance: 0 }] };
  const w = buildWorld(route, { map: { city } });
  const fly = (y) => {
    const d = new DroneSim({ start: { x: 0, y: 0, z: -80, yaw: 0 } });
    d.flight.pos.y = y; d.flight.airborne = true;
    for (let t = 0; t < 4; t += 1 / 60) d.step({ forward: 1, climb: 0 }, 1 / 60, w);
    return d;
  };
  const under = fly(8);
  assert.equal(under.bumps, 0, "under the board: clear");
  assert.ok(under.flight.pos.z < -110, `flew past it (${under.flight.pos.z.toFixed(1)})`);
  const into = fly(18);
  assert.ok(into.bumps >= 1, "at its height: a wall");
  assert.ok(into.flight.pos.z > -100, "stopped in front of it");
  // its top is ground only from above; from below it is not
  assert.equal(w.groundHeight(0, -100, 23, 23), 22);
  assert.equal(w.groundHeight(0, -100, 8, 8), 0);
});

test("solidAt: free under a raised solid, solid inside it and inside buildings and the ground", async () => {
  const { buildWorld } = await import("../src/sim/world.js");
  const route = { start: { x: 0, z: 0 }, gates: [{ x: 0, y: 10, z: -200 }], finish: { x: 0, z: -260, roof: 20, size: 30 } };
  const city = { seed: 1, margin: 60, grid: { avenue: { spacing: 100, width: 24 }, street: { spacing: 70, width: 18 } }, near: [20, 30], far: [10, 20],
    landmarks: [{ kind: "arch", x: 0, z: -100, w: 30, d: 4, h: 40, y0: 25, clearance: 0 }] };
  const w = buildWorld(route, { map: { city } });
  assert.equal(w.solidAt(0, 12, -100, 0.3), false, "under the arch: free");
  assert.equal(w.solidAt(0, 30, -100, 0.3), true, "inside the arch");
  assert.equal(w.solidAt(0, 24.8, -100, 0.3), true, "within the pad below it");
  assert.equal(w.solidAt(0, 0.1, -100, 0.3), true, "the ground");
  assert.equal(w.solidAt(0, 22, -260, 0.3), false, "above the hospital roof");
  assert.equal(w.solidAt(0, 10, -260, 0.3), true, "inside the hospital");
});
