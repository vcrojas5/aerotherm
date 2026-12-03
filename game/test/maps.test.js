// Maps and city geometry: the exact lane clearance, pyramid collision,
// every course flyable along its gate line, streets walled by buildings
// taller than the gates, the Midtown street canyon, and the delivery map.

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld, rectSegDist, solidTop, ALTITUDE_CEILING, DRONE_RADIUS } from "../src/sim/world.js";
import { MAPS } from "../src/sim/maps.js";
import { MISSIONS, FLIGHTS, missionById } from "../src/sim/missions.js";
import { DroneSim } from "../src/sim/droneSim.js";
import { ROADMAP, unlockedIds } from "../src/ui/roadmap.js";

const worldOf = (m) => buildWorld(m.route, { map: MAPS[m.map] });
const topAt = (w, x, z) => Math.max(0, ...w.buildings.map((b) => solidTop(b, x, z)));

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
  const w = worldOf(missionById("pyramid-run"));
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

// Every gate course can be flown on the straight line between gates
// (climbing linearly from the pad): nothing solid within 2 m below it,
// checked at the drone's edge too. Rooftop deliveries fly over the city
// by design and are covered by the playability tests.
for (const m of FLIGHTS.filter((x) => x.route.gates.length)) {
  test(`${m.id}: the straight gate line is clear of every building`, () => {
    const w = worldOf(m);
    const pts = [{ x: m.route.start.x, y: 0, z: m.route.start.z }, ...m.route.gates];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z);
      for (let d = i === 0 ? 60 : 0; d <= L; d += 2) {
        const t = d / L, x = a.x + t * (b.x - a.x), z = a.z + t * (b.z - a.z), y = a.y + t * (b.y - a.y);
        for (const [ox, oz] of [[0, 0], [DRONE_RADIUS, 0], [-DRONE_RADIUS, 0], [0, DRONE_RADIUS], [0, -DRONE_RADIUS]]) {
          const top = topAt(w, x + ox, z + oz);
          assert.ok(top < y - 2, `leg ${i}->${i + 1} at (${x.toFixed(0)}, ${z.toFixed(0)}): solid to ${top.toFixed(1)} m, line at ${y.toFixed(1)} m`);
        }
      }
    }
  });
}

test("every course runs between buildings, not over them: the buildings beside each leg are taller than its gates", () => {
  // First Delivery is a chain of quiz squares one block apart: fewer
  // buildings line it, but those that do are still taller than its gates
  for (const m of FLIGHTS.filter((x) => x.route.gates.length)) {
    const minNear = m.route.quizPlaza ? 5 : 25;
    const w = worldOf(m);
    const pts = [{ ...m.route.start, y: 0 }, ...m.route.gates];
    let n = 0, taller = 0;
    for (const b of w.buildings.filter((x) => x.kind === "block")) {
      let legY = -1;
      for (let i = 0; i < pts.length - 1; i++) if (rectSegDist(b.x, b.z, b.w, b.d, pts[i], pts[i + 1]) < 20) legY = Math.max(legY, pts[i].y, pts[i + 1].y);
      if (legY < 0) continue;
      n++;
      if (b.h >= legY + 4) taller++;
      assert.ok(b.h >= 15, `${m.id}: a ${b.h.toFixed(1)} m building beside the route`);
    }
    assert.ok(n >= minNear, `${m.id}: only ${n} buildings beside the route`);
    assert.ok(taller / n >= 0.85, `${m.id}: ${taller} of ${n} beside the route are taller than the gates`);
  }
  // and nothing is left of the old low "infill" blocks
  for (const m of FLIGHTS) assert.ok(!worldOf(m).buildings.some((b) => b.kind === "low"));
});

test("maps are compact: each district is about a kilometre across, built wall to wall", () => {
  for (const m of FLIGHTS) {
    const w = worldOf(m), G = w.grid;
    assert.ok(G.maxX - G.minX < 1200 && G.maxZ - G.minZ < 2200, `${m.id}: ${G.maxX - G.minX} x ${G.maxZ - G.minZ} m`);
    const blocks = w.buildings.filter((b) => b.kind === "block");
    // lots, not mega-blocks: most fronts are a normal building's width
    const fronts = blocks.map((b) => b.w).sort((a, b) => a - b);
    assert.ok(fronts[Math.floor(fronts.length / 2)] < (m.map === "midtown" ? 60 : 32), `${m.id}: median frontage ${fronts[fronts.length >> 1]}`);
  }
});

test("Midtown is a street canyon: the lane is exactly clear, towers stand at the kerb, some rise above the ceiling", () => {
  const m = missionById("canyon-run"), w = worldOf(m);
  const path = [m.route.start, ...m.route.gates];
  const blocks = w.buildings.filter((b) => b.kind === "block");
  for (const b of blocks) for (let i = 0; i < path.length - 1; i++) assert.ok(rectSegDist(b.x, b.z, b.w, b.d, path[i], path[i + 1]) >= m.route.corridor, "nothing in the 6 m lane");
  // along the first avenue leg, both sides are walls of tall buildings within 16 m of the centre line
  let walled = 0, n = 0;
  for (let z = -100; z >= -380; z -= 5) {
    if (Math.abs(z % 80) < 12 || Math.abs(z % 80) > 68) continue; // cross streets (every 80 m, 20 m wide)
    n++;
    const tallAt = (x) => w.buildings.some((b) => b.h >= 40 && Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.d / 2);
    if (tallAt(-16) && tallAt(16)) walled++;
  }
  assert.ok(walled / n > 0.85, `avenue walled on both sides ${walled}/${n}`);
  assert.ok(blocks.some((b) => b.h > ALTITUDE_CEILING), "supertall towers you cannot fly over");
  assert.ok(w.streets.x.length > 4 && w.streets.z.length > 8);
});

test("Pyramid Valley: the two great pyramids top the 120 m ceiling; town only near the pad; nothing built on the river", () => {
  const m = missionById("pyramid-run"), w = worldOf(m);
  const pyr = w.buildings.filter((b) => b.kind === "pyramid");
  assert.equal(pyr.length, 3);
  assert.equal(pyr.filter((b) => b.h > ALTITUDE_CEILING).length, 2);
  const small = pyr.find((b) => b.h < 100), tip = m.route.gates.find((g) => Math.hypot(g.x - small.x, g.z - small.z) < 1);
  assert.ok(tip && tip.y - 5 > small.h, "a gate floats over the small pyramid's tip");
  const R = MAPS.pyramids.city.townRadius, river = MAPS.pyramids.city.river;
  for (const b of w.buildings.filter((x) => x.kind === "block")) assert.ok(Math.hypot(b.x - m.route.start.x, b.z - m.route.start.z) <= R + 40);
  for (const b of w.buildings) assert.ok(b.x + b.w / 2 < river.x0 || b.x - b.w / 2 > river.x1, "nothing on the river");
  assert.ok(w.buildings.filter((b) => b.kind === "mastaba").length > 30, "tomb fields beside the pyramids");
});

test("the delivery map lists every mission once, with a place and a goal", () => {
  assert.deepEqual(ROADMAP.map((r) => r.id), MISSIONS.map((m) => m.id), "the map and the mission list share one order");
  assert.deepEqual(MISSIONS.map((m) => m.id), ["first-delivery", "cool-budget", "dinner-rush", "street-race", "canyon-run", "pyramid-run", "fan-failure"]);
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
  assert.ok(unlockedIds((id) => (id === ids[5] ? 2 : 0)).has(ids[5]));
  assert.equal(unlockedIds(() => 0, true).size, ROADMAP.length, "the Settings switch opens all");
});
