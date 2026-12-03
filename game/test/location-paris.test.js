// Paris (src/locations/paris.js), the Street Race city: the race really
// goes through its landmarks (a start across the Champs-Élysées, under the
// baguette and through the Arc's vault to a quiz gate on the Étoile, a
// quiz gate between the Palais de Chaillot's wings, the pickup on the Pont
// d'Iéna, a quiz gate inside the Eiffel Tower, the finish under the
// croissant), every landmark the drone can see is solid where it is drawn,
// and every rival flies the race cleanly.

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld, solidTop, RING_RADIUS, DRONE_RADIUS, DRONE_HALF_HEIGHT, ALTITUDE_CEILING, rectSegDist, QUIZ_SPACING } from "../src/sim/world.js";
import { MAPS } from "../src/sim/maps.js";
import { missionById } from "../src/sim/missions.js";
import { DroneSim } from "../src/sim/droneSim.js";
import { kbRun } from "./support/kbpilot.js";
import { autoFly } from "../src/sim/autopilot.js";
import { Session } from "../src/sim/session.js";
import {
  PARIS, PARIS_LANDMARKS, EIFFEL, ARC, BAGUETTE, CROISSANT_ARCH, BAGS, SEINE, MOULIN_ROUGE, ETOILE, CHAILLOT, CHAMPS,
  LOAF_SHAPE, eiffelOuter, eiffelLegWidth, eiffelArchPoint, EIFFEL_ARCH, baguettePath, croissantPath, bridgeTop, bridgeUnder, BRIDGES, BRIDGE,
} from "../src/locations/paris.js";

const m = missionById("street-race");
const world = buildWorld(m.route, { map: MAPS[m.map] });
const gates = m.route.gates;
// solids at (x, z) whose [y0, h] reaches within `pad` of height y
const hitsAt = (x, y, z, pad = 0) => world.buildings.filter((b) => b.shape !== "pyramid" && Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.d / 2 && y > (b.y0 ?? 0) - pad && y < b.h + pad);
const inSolid = (x, y, z, kinds) => PARIS_LANDMARKS.some((b) => (!kinds || kinds.includes(b.kind)) && b.shape !== "pyramid" && Math.abs(x - b.x) <= b.w / 2 + 1e-6 && Math.abs(z - b.z) <= b.d / 2 + 1e-6 && y >= (b.y0 ?? 0) - 1e-6 && y <= b.h + 1e-6);

test("Paris is a registered map, compact, and the Street Race is flown there", () => {
  assert.equal(MAPS.paris, PARIS);
  assert.equal(m.map, "paris");
  assert.equal(typeof PARIS.decorate, "function");
  const G = world.grid;
  assert.ok(G.maxX - G.minX <= 1000 && G.maxZ - G.minZ <= 1000, `${G.maxX - G.minX} x ${G.maxZ - G.minZ} m`);
  assert.equal(m.rivals.length, 4);
  assert.ok(m.boost && m.prewarm);
  // every gate is a quiz gate, and every leg into one is long enough for
  // its question to show in time (src/ui/quizCue.js: from 60 m at the latest)
  assert.ok(world.gates.length === 3 && world.gates.every((g) => g.quiz !== undefined));
  const pts = world.pathPoints;
  for (const g of world.gates) {
    const i = pts.findIndex((p) => p.x === g.center.x && p.z === g.center.z);
    assert.ok(Math.hypot(g.center.x - pts[i - 1].x, g.center.z - pts[i - 1].z) >= 70, `the leg into gate ${g.index} is short`);
  }
  // and the race is short: about 900 m from the start to the finish line
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  assert.ok(L > 850 && L < 950, `${L.toFixed(0)} m`);
});

test("the grid lines up across the Champs-Élysées, facing the Arc, clear of the walls", () => {
  const st = m.route.start;
  assert.equal(st.z, CHAMPS.z); assert.ok(st.x >= CHAMPS.x1 - 15 && st.x <= 0);
  const s = new Session(m);
  for (const r of s.racers) {
    const p = r.drone.flight.pos;
    assert.ok(Math.abs(r.drone.flight.yaw - Math.PI / 2) < 1e-12, "facing west, down the Champs");
    assert.ok(Math.abs(p.x - st.x) < 1e-9 && Math.abs(p.z - st.z) <= 16, `${r.drone.name} at (${p.x}, ${p.z})`);
    for (let y = 1; y < 20; y += 1) assert.equal(hitsAt(p.x, y, p.z, DRONE_RADIUS + 1).length, 0, `${r.drone.name}: a wall over its spot`);
  }
});

test("the third gate is inside the Eiffel Tower: between its four pillars, under its first floor", () => {
  const g = gates[2];
  assert.equal(g.x, EIFFEL.x); assert.equal(g.z, EIFFEL.z);
  // the ring's top is far below the first floor's girders and the arches' crowns
  const deck = world.buildings.filter((b) => b.kind === "eiffel" && b.y0 >= 50 * EIFFEL.s && b.y0 < 60 * EIFFEL.s);
  assert.ok(deck.length === 4 && deck.every((b) => b.y0 > g.y + RING_RADIUS + 20));
  // at the gate's height the pillars stand well clear on every side
  const i = eiffelOuter(g.y) - eiffelLegWidth(g.y);
  assert.ok(i > 25, `inner gap half width ${i.toFixed(1)} m`);
  for (const b of world.buildings.filter((x) => x.kind === "eiffel" && (x.y0 ?? 0) <= g.y && x.h >= g.y)) {
    assert.ok(Math.max(Math.abs(b.x - g.x) - b.w / 2, Math.abs(b.z - g.z) - b.d / 2) > 25, "a pillar near the gate");
  }
  // the legs in and out of the tower pass under the arches, not through them
  // (in from the Pont d'Iéna's pad, out to the finish line at 14 m)
  const pad = { ...world.stops[0], y: world.stops[0].roof + 8 }, fin = { ...m.route.finish, y: 14 };
  for (const [a, b] of [[pad, gates[2]], [gates[2], fin]]) {
    for (let t = 0; t <= 1; t += 0.002) {
      const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, y = a.y + (b.y - a.y) * t;
      if (Math.max(Math.abs(x - EIFFEL.x), Math.abs(z - EIFFEL.z)) > EIFFEL.base / 2) continue;
      assert.equal(hitsAt(x, y, z, 2).filter((s) => s.kind === "eiffel").length, 0, `iron at (${x.toFixed(0)}, ${y.toFixed(1)}, ${z.toFixed(0)})`);
    }
  }
  // its top is far above the flight ceiling: you go through it, never over it
  assert.ok(world.groundHeight(EIFFEL.x, EIFFEL.z) > ALTITUDE_CEILING);
});

test("the first gate stands on the Étoile just past the Arc de Triomphe: the Champs leg runs through its great vault", () => {
  const g = gates[0], a = { ...m.route.start, y: g.y };
  // on the Étoile, with room after the vault to slide over to ring A or C
  const face = ARC.x - ARC.depth / 2;
  assert.ok(g.x < face - 2 * QUIZ_SPACING && g.x > ARC.x - ETOILE.r + RING_RADIUS, `the gate stands ${(face - g.x).toFixed(0)} m past the west face`);
  assert.equal(g.z, ARC.z);
  // inside the vault the ring fits: 14.62 m wide, round top at 29.19 m
  assert.ok(RING_RADIUS + DRONE_RADIUS < ARC.vaultW / 2);
  for (let x = ARC.x - ARC.depth / 2; x <= ARC.x + ARC.depth / 2; x += 0.5) {
    const y = a.y + ((g.y - a.y) * (x - a.x)) / (g.x - a.x);
    assert.ok(y + RING_RADIUS < ARC.vaultH - ARC.vaultW / 2, "the ring's top is below the vault's springing");
    assert.equal(hitsAt(x, y, g.z, 2).length, 0);
    // the Arc's stone is right there either side (but for the side vault crossing it)
    if (Math.abs(x - ARC.x) < ARC.sideW / 2 + 0.5) continue;
    assert.ok(hitsAt(x, y, g.z - ARC.vaultW / 2 - 0.5).some((s) => s.kind === "arc"));
    assert.ok(hitsAt(x, y, g.z + ARC.vaultW / 2 + 0.5).some((s) => s.kind === "arc"));
  }
  // and the next leg turns south clear of the Arc's west face, every ring
  // of the first gate clear of the Arc (and of the Étoile's edge)
  assert.ok(rectSegDist(ARC.x, ARC.z, ARC.depth, ARC.width, g, gates[1]) >= 5);
  for (const r of world.gates[0].rings) assert.ok(rectSegDist(ARC.x, ARC.z, ARC.depth, ARC.width, r, r) > RING_RADIUS + 20 && Math.abs(r.z - ARC.z) + RING_RADIUS < ETOILE.r);
});

test("the second gate stands between the Palais de Chaillot's wings, the pickup on the Pont d'Iéna", () => {
  const g = world.gates[1];
  assert.equal(g.center.x, EIFFEL.x); assert.equal(g.center.z, CHAILLOT.z);
  const wings = world.buildings.filter((b) => b.kind === "chaillot" && Math.abs(b.z - CHAILLOT.z) < 20);
  assert.equal(wings.length, 4);
  for (const r of g.rings) for (const b of wings) assert.ok(rectSegDist(b.x, b.z, b.w, b.d, r, r) > RING_RADIUS + 5, `ring ${r.label} near a wing`);
  // the pickup: on the Pont d'Iéna's deck, every drone's spot on the bridge
  const st = world.stops[0];
  assert.equal(st.kind, "pickup"); assert.equal(st.x, BRIDGES[0].x);
  assert.ok(st.z > SEINE.z0 && st.z < SEINE.z1 && st.roof > 5);
  for (const sl of m.delivery.slots) {
    const x = st.x + sl.x, z = st.z + sl.z;
    assert.ok(Math.abs(x - BRIDGES[0].x) < BRIDGES[0].w / 2 - 3 && Math.hypot(sl.x, sl.z) < st.radius - 1, `spot (${sl.x}, ${sl.z}) on the deck`);
    assert.ok(Math.abs(world.groundHeight(x, z, 20) - st.roof) <= st.tol, "level with the pad (the deck's hump within its tolerance)");
  }
});

test("the Champs leg flies under the giant baguette, and the race ends under the croissant", () => {
  const under = (path, x0, z0, a, b) => {
    const t = (x0 - a.x) / (b.x - a.x), y = a.y + (b.y - a.y) * t;
    const mid = path.reduce((p, q) => (Math.abs(q.dz) < Math.abs(p.dz) ? q : p));
    return { y, clear: mid.y - mid.r * 0.86 - y };
  };
  const bg = under(baguettePath(), BAGUETTE.x, BAGUETTE.z, { ...m.route.start, y: gates[0].y }, gates[0]);
  assert.ok(bg.clear > 3 && bg.clear < 8, `baguette ${bg.clear.toFixed(1)} m above the line`);
  assert.ok(world.buildings.some((b) => b.kind === "baguette" && b.y0 > bg.y + 2 && Math.abs(b.z - BAGUETTE.z) < 3));
  // the finish line: the pad under the croissant's curve, each drone's spot
  // on it clear of the loaf all the way up to the home straight's height
  const f = m.route.finish, fin = world.stops.find((x) => x.id === "finish");
  assert.equal(f.x, CROISSANT_ARCH.x); assert.equal(f.z, CROISSANT_ARCH.z);
  for (const sl of m.delivery.slots) {
    assert.ok(Math.hypot(sl.x, sl.z) < fin.radius - 2, `spot (${sl.x}, ${sl.z}) inside the finish zone`);
    for (let y = 1.5; y <= 16; y += 0.5) assert.equal(hitsAt(f.x + sl.x, y, f.z + sl.z, DRONE_RADIUS + 1).length, 0, `spot (${sl.x}, ${sl.z}) at ${y} m`);
  }
});

test("the home straight from the tower to the finish line is clear", () => {
  const a = gates[2], f = m.route.finish, L = Math.hypot(f.x - a.x, f.z - a.z);
  for (let d = 0; d <= L; d += 1) {
    const x = a.x + ((f.x - a.x) * d) / L, z = a.z + ((f.z - a.z) * d) / L;
    for (const y of [6, 10, 16]) for (const [ox, oz] of [[0, 0], [DRONE_RADIUS, 0], [-DRONE_RADIUS, 0], [0, DRONE_RADIUS], [0, -DRONE_RADIUS]]) assert.equal(hitsAt(x + ox, y, z + oz, 1).length, 0, `(${x.toFixed(0)}, ${y}, ${z.toFixed(0)})`);
  }
});

test("what you see is what you hit: the loaves, arches, bridges and sails lie inside their solids", () => {
  // every point of the baguette's and the croissant's crust (centre line +- radius, up and down)
  for (const [path, x0, z0, kind, sh] of [[baguettePath(64), BAGUETTE.x, BAGUETTE.z, "baguette", LOAF_SHAPE.baguette], [croissantPath(84), CROISSANT_ARCH.x, CROISSANT_ARCH.z, "croissantarch", LOAF_SHAPE.croissant]]) {
    path.forEach((q, i) => {
      const p0 = path[Math.max(0, i - 1)], p1 = path[Math.min(path.length - 1, i + 1)], L = Math.hypot(p1.dz - p0.dz, p1.y - p0.y);
      const nz = -(p1.y - p0.y) / L, ny = (p1.dz - p0.dz) / L;          // the drawn section's in-plane normal
      for (const s of [-1, 0, 1]) for (const dx of [-sh.kx, 0, sh.kx]) {
      const y = q.y + s * ny * sh.kr * q.r * 0.999, x = x0 + dx * q.r * 0.999, dz = q.dz + s * nz * sh.kr * q.r * 0.999;
      if (y < 0.5) continue;
      assert.ok(inSolid(x, y, z0 + dz, [kind]), `${kind} crust at (${x.toFixed(1)}, ${y.toFixed(1)}, ${(z0 + dz).toFixed(1)}) is not solid`);
      }
    });
  }
  // the Eiffel Tower's arches
  for (const side of [-1, 1]) for (let t = 0.02; t < Math.PI; t += 0.05) for (const dr of [-EIFFEL_ARCH.band / 2, 0, EIFFEL_ARCH.band / 2]) {
    const q = eiffelArchPoint(t, dr);
    assert.ok(inSolid(EIFFEL.x + q.a, q.y, EIFFEL.z + side * q.n, ["eiffel"]), `arch at a ${q.a.toFixed(1)} y ${q.y.toFixed(1)}`);
  }
  // the pillars, along their outer corner edges, up to the first floor
  for (let y = 1; y < 51; y += 2) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const c = eiffelOuter(y) - eiffelLegWidth(y) / 2;
    assert.ok(inSolid(EIFFEL.x + sx * c, y, EIFFEL.z + sz * c, ["eiffel"]), `pillar centre at ${y} m`);
  }
  // bridge decks (top and underside) over the river
  const zc = (SEINE.z0 + SEINE.z1) / 2;
  for (const b of BRIDGES) for (let dz = -BRIDGE.half + 0.5; dz < BRIDGE.half; dz += 1) {
    const top = bridgeTop(dz) - 0.05, under = bridgeUnder(dz);
    assert.ok(inSolid(b.x, top, zc + dz, ["bridge"]), "deck top");
    if (under > 1) assert.ok(!inSolid(b.x, under - 0.9, zc + dz), "boats (and drones) pass under the arch");
  }
  // the Moulin Rouge's turning sails: their whole disc (radius 10, hub 18 m) is solid
  for (let a = 0; a < Math.PI * 2; a += 0.3) assert.ok(inSolid(MOULIN_ROUGE.x + Math.cos(a) * 9.6, 18 + Math.sin(a) * 9.6, MOULIN_ROUGE.z + 4.8, ["moulinrouge"]));
});

test("each bag of baguettes stands on one building's roof", () => {
  for (const b of BAGS) {
    const roofs = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]].map(([sx, sz]) => {
      const x = b.x + (sx * b.w) / 2, z = b.z + (sz * b.d) / 2;
      return Math.max(0, ...world.buildings.filter((o) => o.kind === "block").map((o) => solidTop(o, x, z)));
    });
    assert.ok(Math.min(...roofs) > 20, `bag at (${b.x}, ${b.z}) over ${roofs.map((r) => r.toFixed(1))}`);
    assert.ok(Math.max(...roofs) - Math.min(...roofs) < 0.01, "one roof under the whole bag");
    assert.ok(b.h > Math.max(...roofs) + 12, "the loaves stand well above the roof");
  }
});

test("a drone flies straight through the tower and under the baguette, and bumps into them above", () => {
  const fly = (x, z, yaw, y, seconds) => {
    const d = new DroneSim({ start: { x, y: 0, z, yaw } });
    d.flight.pos.y = y; d.flight.airborne = true;
    for (let t = 0; t < seconds; t += 1 / 60) d.step({ forward: 1, climb: 0, right: 0, yaw: 0 }, 1 / 60, world);
    return d;
  };
  // north to south through the Eiffel Tower at 18 m (forward is -z at yaw 0, +z at yaw pi)
  const t1 = fly(EIFFEL.x, EIFFEL.z - 110, Math.PI, 18, 14);
  assert.equal(t1.bumps, 0); assert.ok(t1.flight.pos.z > EIFFEL.z + 70, `${t1.flight.pos.z.toFixed(0)}`);
  // ...and at 82 m (1.5 times 55) it meets the first floor
  assert.ok(fly(EIFFEL.x, EIFFEL.z - 110, Math.PI, 82, 14).bumps >= 1);
  // west along the Champs under the baguette at 16 m; into it at 25 m
  const b1 = fly(BAGUETTE.x + 60, BAGUETTE.z, Math.PI / 2, 16, 8);
  assert.equal(b1.bumps, 0); assert.ok(b1.flight.pos.x < BAGUETTE.x - 30);
  assert.ok(fly(BAGUETTE.x + 60, BAGUETTE.z, Math.PI / 2, 25, 8).bumps >= 1);
  assert.ok(DRONE_HALF_HEIGHT < 1);
});

test("every rival flies the race through the landmarks without touching any, and finishes", () => {
  for (const boost of [undefined, "straights"]) {
    const { session: s } = autoFly(m, { react: 0.15, yawTol: 5, seed: 7919, corners: 8, boost });
    for (const r of s.racers) {
      assert.equal(r.drone.bumps, 0, `${r.drone.name} bumped`);
      assert.ok(r.finishTime !== null, `${r.drone.name} finished`);
    }
    assert.equal(s.racers.length, 5);
  }
  // and the sloppy keyboard pilot still finishes on the podium without a bump
  const r = kbRun(m, { react: 0.35, yawTol: 10, seed: 7919, corners: 8, boost: "straights" });
  assert.equal(r.status, "delivered"); assert.ok(r.place <= 3); assert.equal(r.bumps, 0);
});

// ------------------------------------------------------------ more of France
// Napoleon's column, the tricolour flags, the leaning baguettes, the giant
// bicycle and bistro table, the Arc's sculpture groups (FRANCE_SOLIDS):
// none of them may stand in the race's way, now or as the lap was first
// laid out (start on the Esplanade, the Pont Alexandre III, the Champs,
// the Arc, the Eiffel Tower, the home straight), and each is solid exactly
// where it is drawn.
const ORIGINAL_LAP = [{ x: 0, z: 40 }, { x: 0, z: -122.75 }, { x: 0, z: -300 }, { x: -300, z: -300 }, { x: -300, z: 0 }, { x: -40, z: 0 }, { x: 0, z: 40 }];
const OFF_ROUTE = 15;     // m, flat, from every leg

test("the French additions stand at least 15 m off every leg of the lap, clear of the pads and quiz squares, inside the map", async () => {
  const { FRANCE_SOLIDS } = await import("../src/locations/paris.js");
  assert.ok(FRANCE_SOLIDS.length > 30);
  const legs = [];
  for (let i = 0; i < ORIGINAL_LAP.length - 1; i++) legs.push(["original", ORIGINAL_LAP[i], ORIGINAL_LAP[i + 1]]);
  for (let i = 0; i < world.pathPoints.length - 1; i++) legs.push(["current", world.pathPoints[i], world.pathPoints[i + 1]]);
  const pads = [world.start, world.finish, ...world.stops, ...ORIGINAL_LAP].map((p) => ({ x: p.x, z: p.z }));
  // the open squares the quiz gates' A/B/C rings need (src/sim/world.js)
  const QP = { before: 80, after: 18, half: 25, ...(m.route.quizPlaza ?? {}) };
  const squares = world.gates.filter((g) => g.quiz !== undefined).map((g) => [{ x: g.center.x - g.normal.x * QP.before, z: g.center.z - g.normal.z * QP.before }, { x: g.center.x + g.normal.x * QP.after, z: g.center.z + g.normal.z * QP.after }]);
  const G = world.grid;
  for (const b of FRANCE_SOLIDS) {
    const at = `${b.kind} at (${b.x.toFixed(1)}, ${b.z.toFixed(1)})`;
    for (const [which, a, c] of legs) assert.ok(rectSegDist(b.x, b.z, b.w, b.d, a, c) >= OFF_ROUTE, `${at} is within ${OFF_ROUTE} m of the ${which} leg (${a.x}, ${a.z}) -> (${c.x}, ${c.z})`);
    for (const p of pads) assert.ok(rectSegDist(b.x, b.z, b.w, b.d, p, p) >= 25, `${at} is near the pad at (${p.x}, ${p.z})`);
    for (const [a, c] of squares) assert.ok(rectSegDist(b.x, b.z, b.w, b.d, a, c) >= QP.half, `${at} is in a quiz square`);
    assert.ok(b.x - b.w / 2 > G.minX && b.x + b.w / 2 < G.maxX && b.z - b.d / 2 > G.minZ && b.z + b.d / 2 < G.maxZ, `${at} is off the map`);
    assert.ok(b.h > (b.y0 ?? 0) && b.w > 0 && b.d > 0 && b.h < ALTITUDE_CEILING, `${at} is a sound box under the ceiling`);
  }
  // and the city's buildings are exactly what they were without them
  const bare = buildWorld(m.route, { map: { ...PARIS, city: { ...PARIS.city, landmarks: PARIS_LANDMARKS.filter((l) => !FRANCE_SOLIDS.includes(l)) } } });
  const key = (b) => `${b.x.toFixed(3)} ${b.z.toFixed(3)} ${b.w.toFixed(3)} ${b.d.toFixed(3)} ${b.h.toFixed(3)}`;
  assert.deepEqual(world.buildings.filter((b) => b.kind === "block").map(key), bare.buildings.filter((b) => b.kind === "block").map(key));
});

test("what you see is what you hit: the flags, the leaning baguettes, Napoleon, the bicycle and the table lie inside their solids", async () => {
  const { FLAGS, FLAG_FLAP, LEANERS, leanerPath, NAPOLEON, BICYCLE, TABLE } = await import("../src/locations/paris.js");
  const inK = (kind) => (x, y, z) => inSolid(x, y, z, [kind]);
  // each flag's cloth, flapping as far as it ever does (FLAG_FLAP of its length at the fly end), and its pole
  for (const f of FLAGS) {
    const top = f.y + f.pole, [dx, dz] = f.dir;
    for (let u = 0; u <= 1; u += 0.1) for (const v of [0, 0.5, 1]) for (const s of [-1, 1]) {
      const along = u * f.w, side = s * FLAG_FLAP * f.w * u, y = top - 0.1 - v * f.h;
      assert.ok(inK("flag")(f.x + dx * along - dz * side, y, f.z + dz * along + dx * side), `flag at (${f.x}, ${f.z}): cloth (${u.toFixed(1)}, ${v})`);
    }
    for (let y = Math.max(f.y, 0.5); y <= top + 1; y += 1) assert.ok(inK("flag")(f.x, y, f.z), `flag pole at (${f.x}, ${f.z}), ${y} m`);
  }
  // the leaning baguettes: the crust all round their centre line
  for (const L of LEANERS) for (const q of leanerPath(L, 40)) for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
    const x = q.x + Math.cos(a) * q.r * 0.999, y = q.y, z = q.z + Math.sin(a) * q.r * 0.999;
    if (y > 0.5) assert.ok(inK("leaner")(x, y, z), `leaner crust at (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)})`);
  }
  // Napoleon: his hat's tips, his feet, the baguette under his arm, the column under him
  const N = NAPOLEON, s = N.s, F = (u, y, v) => [N.x - u * s, N.lanternTop + y * s, N.z + v * s];
  for (const p of [F(0, 1.77, 0.27), F(0, 1.77, -0.27), F(0.45, 0.95, 0.25), F(-0.31, 1.2, 0.3), F(0, 0.01, 0.15), F(0.19, 1.0, 0.3)]) assert.ok(inK("napoleon")(...p), `Napoleon at (${p.map((q) => q.toFixed(1))})`);
  for (let y = 0.5; y < N.lanternTop; y += 1) assert.ok(inK("napoleon")(N.x + (y < N.shaftTop ? N.r : N.lantern / 2) * 0.99, y, N.z), `column at ${y} m`);
  // the bicycle: wheel rims front and back, the pedals, the saddle, the loaves' tips, the beret
  const B = BICYCLE, k = B.s, Pb = (u, y, v = 0) => [B.x + u * k, y * k, B.z + v * k];
  for (const p of [Pb(B.base / 2 + B.wheel + 0.02, B.wheel), Pb(-B.base / 2 - B.wheel - 0.02, B.wheel), Pb(0, 2 * B.wheel + 0.02), Pb(0.07, 0.16, 0.14), Pb(-0.24, 0.98, 0.07), Pb(0.8, 1.53, 0.05), Pb(0.67, 1.63, -0.02), Pb(0.25, 0.94, 0.39)]) assert.ok(inK("bicycle")(...p), `bicycle at (${p.map((q) => q.toFixed(1))})`);
  // the table: the rim of its top, the cup, the foot
  const T = TABLE, ts = T.s, Pt = (u, y, v = 0) => [T.x + u * ts, y * ts, T.z + v * ts];
  for (const p of [Pt(T.top, T.height), Pt(-T.top, T.height - 0.02), Pt(-0.1, T.height + 0.065, -0.08), Pt(0.2, 0.02), Pt(0, T.height / 2)]) assert.ok(inK("table")(...p), `table at (${p.map((q) => q.toFixed(1))})`);
});

test("a drone that flies into Napoleon's column or a leaning baguette is stopped; one that flies past them is not", () => {
  const fly = (x, z, yaw, y, seconds) => {
    const d = new DroneSim({ start: { x, y: 0, z, yaw } });
    d.flight.pos.y = y; d.flight.airborne = true;
    for (let t = 0; t < seconds; t += 1 / 60) d.step({ forward: 1, climb: 0, right: 0, yaw: 0 }, 1 / 60, world);
    return d;
  };
  // east down the home straight's axis at 30 m: into the column (forward is -x at yaw pi/2... so east is yaw -pi/2)
  const c = fly(140, 0, -Math.PI / 2, 30, 12);
  assert.ok(c.bumps >= 1 && c.flight.pos.x < 200, `stopped at x ${c.flight.pos.x.toFixed(1)}`);
  // west along z = -42 at 12 m from the Esplanade's middle: into the leaning baguette
  const b = fly(-5, -42, Math.PI / 2, 12, 8);
  assert.ok(b.bumps >= 1 && b.flight.pos.x > -48, `stopped at x ${b.flight.pos.x.toFixed(1)}`);
  // and the same flight along z = -20 passes clear of everything new
  const p = fly(-5, -20, Math.PI / 2, 12, 2.5);
  assert.equal(p.bumps, 0);
});
