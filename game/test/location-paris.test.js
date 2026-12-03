// Paris (src/locations/paris.js), the Street Race city: the race really
// goes through its landmarks (gates inside the Eiffel Tower and past the
// Arc's vault, legs through the Mona Lisa's frame and under the baguette,
// the finish under the croissant), every landmark the drone can see is
// solid where it is drawn, and every rival flies the lap cleanly.

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld, solidTop, RING_RADIUS, DRONE_RADIUS, DRONE_HALF_HEIGHT, ALTITUDE_CEILING, rectSegDist } from "../src/sim/world.js";
import { MAPS } from "../src/sim/maps.js";
import { missionById } from "../src/sim/missions.js";
import { DroneSim } from "../src/sim/droneSim.js";
import { kbRun } from "./support/kbpilot.js";
import { autoFly } from "../src/sim/autopilot.js";
import {
  PARIS, PARIS_LANDMARKS, EIFFEL, ARC, BAGUETTE, CROISSANT_ARCH, FRAME, BAGS, SEINE, MOULIN_ROUGE,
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
  for (const [a, b] of [[gates[1], gates[2]], [gates[2], gates[3]]]) {
    for (let t = 0; t <= 1; t += 0.002) {
      const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, y = a.y + (b.y - a.y) * t;
      if (Math.max(Math.abs(x - EIFFEL.x), Math.abs(z - EIFFEL.z)) > EIFFEL.base / 2) continue;
      assert.equal(hitsAt(x, y, z, 2).filter((s) => s.kind === "eiffel").length, 0, `iron at (${x.toFixed(0)}, ${y.toFixed(1)}, ${z.toFixed(0)})`);
    }
  }
  // its top is far above the flight ceiling: you go through it, never over it
  assert.ok(world.groundHeight(EIFFEL.x, EIFFEL.z) > ALTITUDE_CEILING);
});

test("the second gate is just past the Arc de Triomphe: the Champs leg runs through its great vault", () => {
  const [a, g] = [gates[0], gates[1]];
  assert.ok(g.x < ARC.x - ARC.depth / 2 && g.x > ARC.x - ARC.depth / 2 - 10, "the ring stands just beyond the west face");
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
  // and the next leg turns south clear of the Arc's west face
  assert.ok(rectSegDist(ARC.x, ARC.z, ARC.depth, ARC.width, g, gates[2]) >= 5);
});

test("the Champs leg flies under the giant baguette, and the home straight under the croissant", () => {
  const under = (path, x0, z0, a, b) => {
    const t = (x0 - a.x) / (b.x - a.x), y = a.y + (b.y - a.y) * t;
    const mid = path.reduce((p, q) => (Math.abs(q.dz) < Math.abs(p.dz) ? q : p));
    return { y, clear: mid.y - mid.r * 0.86 - y };
  };
  const bg = under(baguettePath(), BAGUETTE.x, BAGUETTE.z, gates[0], gates[1]);
  assert.ok(bg.clear > 3 && bg.clear < 8, `baguette ${bg.clear.toFixed(1)} m above the line`);
  assert.ok(world.buildings.some((b) => b.kind === "baguette" && b.y0 > bg.y + 2 && Math.abs(b.z - BAGUETTE.z) < 3));
  // the last gate stands under the croissant's curve
  const g = gates[3];
  assert.equal(g.x, CROISSANT_ARCH.x);
  assert.ok(CROISSANT_ARCH.clear > g.y + RING_RADIUS + 2);
  for (let a = 0; a < Math.PI * 2; a += 0.05) {
    const z = g.z + Math.cos(a) * (RING_RADIUS + DRONE_RADIUS), y = g.y + Math.sin(a) * (RING_RADIUS + DRONE_RADIUS);
    assert.equal(hitsAt(g.x, y, z, 1).filter((b) => b.kind === "croissantarch").length, 0, `the ring's edge at (${y.toFixed(1)}, ${z.toFixed(1)}) touches the croissant`);
  }
});

test("the first leg goes through the Mona Lisa's frame", () => {
  const a = { ...m.route.start, y: 0 }, g = gates[0];
  const t = (FRAME.z - a.z) / (g.z - a.z), y = a.y + (g.y - a.y) * t;
  assert.ok(y > FRAME.sill + 2 && y < FRAME.top - FRAME.bar - 2, `line at ${y.toFixed(1)} m in an opening from ${FRAME.sill} to ${FRAME.top - FRAME.bar} m`);
  assert.equal(hitsAt(a.x, y, FRAME.z, 1).length, 0);
  assert.ok(hitsAt(FRAME.x + FRAME.half + 1, y, FRAME.z).some((b) => b.kind === "frame"), "the posts are solid");
  assert.ok(hitsAt(FRAME.x, FRAME.top - 1, FRAME.z).some((b) => b.kind === "frame"), "the top bar is solid");
});

test("the final descent from the croissant to the pad is clear", () => {
  const a = gates[3], f = m.route.finish, L = Math.hypot(f.x - a.x, f.z - a.z);
  for (let d = 0; d <= L - 8; d += 1) {
    const x = a.x + ((f.x - a.x) * d) / L, z = a.z + ((f.z - a.z) * d) / L;
    for (const [ox, oz] of [[0, 0], [DRONE_RADIUS, 0], [-DRONE_RADIUS, 0], [0, DRONE_RADIUS], [0, -DRONE_RADIUS]]) assert.equal(hitsAt(x + ox, 6, z + oz, 1).length, 0, `(${x.toFixed(0)}, ${z.toFixed(0)})`);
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

test("every rival flies the lap through the landmarks without touching any, and finishes", () => {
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
