// The Plunge Dive challenge (src/sim/plungeDive.js): the rules PL1-PL3 on
// top of the physics (src/physics/plunge.js, checked by plunge.test.js).

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  PlungeRun, HEIGHTS, APPROACH, OVERSHOOT, HIT_RADIUS, SAMPLE_DEPTH, divesAt, at, lowestSampleHeight, heightTable, DIVERS,
} from "../src/sim/plungeDive.js";
import { AQUAMAV_CRUISE } from "../src/physics/plunge.js";

const DT = 1 / 120;

// Fold when the drone is `before` m short of the buoy plus its range: a perfect fold at 0.
function fly(h, before = 0) {
  const run = new PlungeRun(h);
  const foldAt = APPROACH - divesAt(h).mav.air.horizontal - before;
  while (run.phase === "cruise" && run.x + AQUAMAV_CRUISE * DT <= foldAt) run.step(DT);
  run.fold();
  while (run.phase !== "done") run.step(DT);
  return run;
}

test("the lowest height that takes the sample is 15 m (and 10 m does not)", () => {
  assert.equal(lowestSampleHeight(), 15);
  assert.ok(divesAt(10).mav.depth < SAMPLE_DEPTH && divesAt(15).mav.depth >= SAMPLE_DEPTH + 0.02, "a margin both sides");
});

test("a well-timed fold at 15 m earns all three stars; at 20 m two", () => {
  const r15 = fly(15).result();
  assert.ok(r15.onTarget && r15.sampled);
  assert.equal(r15.starCount, 3);
  assert.ok(Math.abs(r15.miss) < AQUAMAV_CRUISE * DT + 1e-9, `miss ${r15.miss}`);
  const r20 = fly(20).result();
  assert.deepEqual(r20.stars.map((s) => s.earned), [true, true, false]);
});

test("too low never takes the sample; folding 5 m early misses the buoy", () => {
  assert.deepEqual(fly(10).result().stars.map((s) => s.earned), [true, false, false]);
  const early = fly(15, 5).result();
  assert.equal(early.onTarget, false);
  assert.ok(early.miss < -HIT_RADIUS);
  assert.deepEqual(early.stars.map((s) => s.earned), [false, true, false]);
});

test("every offered height can be hit: the fold window is the target's width over the cruise speed", () => {
  for (const h of HEIGHTS) {
    for (const before of [-2.5, 2.5]) assert.ok(fly(h, before).result().onTarget, `${h} m, ${before} m`);
    // the fold must come before the drone is past the buoy (PL1)
    assert.ok(APPROACH - divesAt(h).mav.air.horizontal > 0);
  }
});

test("never folding is a miss once the drone is 10 m past the buoy", () => {
  const run = new PlungeRun(20);
  let n = 0;
  while (run.phase === "cruise" && n++ < 1e5) run.step(DT);
  assert.equal(run.phase, "missed");
  assert.ok(Math.abs(run.t * AQUAMAV_CRUISE - (APPROACH + OVERSHOOT)) < AQUAMAV_CRUISE * DT + 1e-9);
  assert.equal(run.result().missed, true);
  assert.equal(run.fold(), false, "no folding after the miss");
});

test("the played-back dive is the physics: it lands where and stops where the model says", () => {
  const run = fly(30);
  const s = run.state(), d = divesAt(30);
  assert.ok(s.mav.stopped && s.gan.stopped);
  assert.ok(Math.abs(s.mav.depth - d.mav.depth) < 1e-12);
  assert.ok(Math.abs(s.gan.depth - d.gan.depth) < 1e-12);
  // continuity across the surface: the path's position is continuous at the entry
  const p = d.mavPath, k = p.findIndex((r) => r[2] < 0);
  assert.ok(Math.abs(p[k][1] - p[k - 1][1]) < 0.02 && Math.abs(p[k][2] - p[k - 1][2]) < 0.02);
  // at the surface the speed drops from the entry speed to v1 = m v_e / (m + m_a) (PD4)
  const surf = p.findIndex((r) => r[2] <= 0);
  assert.ok(Math.abs(p[surf][3] - d.mav.entry_speed) < 1e-9, "the air path ends at the entry speed");
  assert.ok(Math.abs(p[surf + 1][3] - d.mav.water.v1) < 1e-9, "the water path starts at v1");
});

test("interpolation clamps to the ends and is exact at the samples", () => {
  const p = divesAt(5).ganPath;
  assert.deepEqual(at(p, -1), p[0]);
  assert.deepEqual(at(p, 1e9), p.at(-1));
  assert.deepEqual(at(p, p[100][0]), p[100]);
});

test("the results close the First Law for both divers", () => {
  const r = fly(45).result();
  for (const d of [r.mav, r.gan]) {
    const L = d.ledger;
    assert.ok(Math.abs(L.start - (L.air + L.slam + L.water + L.buoyancy)) < 1e-6 * L.start);
    assert.ok(d.entropy > 0);
  }
});

test("the comparison the challenge teaches: similar drag areas, 14x the mass, more than 10x the depth", () => {
  assert.ok(Math.abs(DIVERS.gan.dragArea / DIVERS.mav.dragArea - 1) < 0.25);
  assert.ok(DIVERS.gan.mass / DIVERS.mav.mass > 14);
  for (const row of heightTable()) assert.ok(row.gan > 10 * row.mav, `${row.h} m`);
  // and nine times the height buys the drone under 0.3 m
  const t = heightTable();
  assert.ok(t.at(-1).mav - t[0].mav < 0.3);
});
