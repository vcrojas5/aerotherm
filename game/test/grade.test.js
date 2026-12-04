// Engineering score parity with the website (live_engine.FlightTest.evaluate).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { makeParams } from "../src/physics/params.js";
import { simulateProfile, CONTROLLERS, stateOfCharge } from "../src/physics/thermal.js";
import { engineeringGrade, roundHalfEven } from "../src/sim/grade.js";

const ref = JSON.parse(readFileSync(new URL("./reference.json", import.meta.url)));

test("round half to even matches Python's round()", () => {
  for (const [x, want] of [[0.5, 0], [1.5, 2], [2.5, 2], [3.5, 4], [67.5, 68], [68.5, 68], [99.49, 99], [99.51, 100], [100, 100], [0, 0]]) {
    assert.equal(roundHalfEven(x), want, `round(${x})`);
  }
});

test("score formula: Python intermediates give Python's score", () => {
  assert.ok(ref.grades.length >= 6);
  for (const c of ref.grades) {
    const P = makeParams({ system: { ambient_temp: c.config.ambient, initial_temp: c.config.ambient } });
    const g = engineeringGrade({
      minMarginC: c.minimum_margin_C, finalSocPercent: c.final_soc_percent, coolingWh: c.cooling_energy_Wh,
      timeS: c.time_s, feasible: c.feasible, completed: true, P,
    });
    assert.equal(g.score, c.evaluate.score, JSON.stringify(c.config));
  }
});

test("website flights re-simulated in JS earn the same score and metrics", () => {
  for (const c of ref.grades) {
    const amb = c.config.ambient;
    const P = makeParams({ system: { ambient_temp: amb, initial_temp: amb } });
    const profile = c.phases.map((ph) => [ph.name, ph.end - ph.start, ph.throttle]);
    const rows = simulateProfile(profile, CONTROLLERS[c.config.strategy], P, { dt: 0.1, outputStep: 1 });
    let minMargin = Infinity, feasible = true;
    for (const r of rows) {
      const m = Math.min(P.battery.temp_limit - r.y[0], P.esc.temp_limit - r.y[1], P.motor.temp_limit - r.y[2]);
      minMargin = Math.min(minMargin, m);
      if (m < 0 || stateOfCharge(r.y, P) < P.battery.minimum_soc) feasible = false;
    }
    const last = rows[rows.length - 1];
    const soc = 100 * stateOfCharge(last.y, P);
    const coolingWh = last.y[6] / 3600;
    assert.ok(Math.abs(minMargin - c.minimum_margin_C) < 0.01, `${JSON.stringify(c.config)} margin ${minMargin} vs ${c.minimum_margin_C}`);
    assert.ok(Math.abs(soc - c.final_soc_percent) < 1e-6, `soc ${soc} vs ${c.final_soc_percent}`);
    assert.ok(Math.abs(coolingWh - c.cooling_energy_Wh) < 1e-6, `cooling ${coolingWh} vs ${c.cooling_energy_Wh}`);
    assert.equal(feasible, c.feasible);
    const g = engineeringGrade({ minMarginC: minMargin, finalSocPercent: soc, coolingWh, timeS: last.t, feasible, completed: true, P });
    assert.equal(g.score, c.evaluate.score, JSON.stringify(c.config));
  }
});

test("score is zero when a constraint is broken or the flight is unfinished", () => {
  const P = makeParams();
  const base = { minMarginC: 30, finalSocPercent: 80, coolingWh: 0, timeS: 300, P };
  assert.equal(engineeringGrade({ ...base, feasible: true, completed: true }).score, 100);
  assert.equal(engineeringGrade({ ...base, feasible: false, completed: true }).score, 0);
  assert.equal(engineeringGrade({ ...base, feasible: true, completed: false }).score, 0);
  // zero flight time: no cooling baseline, cooling points are 0 (same as Python)
  assert.equal(engineeringGrade({ ...base, timeS: 0, feasible: true, completed: true }).score, 80);
});

// ---------------------------------------------------------------- a drone with no fans
// The water level's sealed refit has no fans: fan energy 0 is no choice,
// so cooling is not applicable and the score is the share of the 80
// points that apply (thermal 50 + reserve 30), out of 100.
import { HybridDroneSim } from "../src/sim/hybridDrone.js";
import { badgesForFlight } from "../src/sim/badges.js";

test("fanless drone: cooling not applicable, scored on the 80 applicable points", () => {
  const P = makeParams();
  const base = { coolingWh: 0, timeS: 300, P, feasible: true, completed: true, fansFitted: false };
  const full = engineeringGrade({ ...base, minMarginC: 30, finalSocPercent: 80 });
  assert.equal(full.cooling, null);
  assert.equal(full.baselineWh, null);
  assert.equal(full.outOf, 80);
  assert.equal(full.score, 100);
  // thermal 25/50, reserve 30/30: 55 of 80 -> 68.75 -> 69
  const g = engineeringGrade({ ...base, minMarginC: 7.5, finalSocPercent: 80 });
  assert.equal(g.thermal, 25);
  assert.equal(g.reserve, 30);
  assert.equal(g.score, 69);
  // the same flight with fans fitted (and never run) gets the free 20/20: 75
  assert.equal(engineeringGrade({ ...base, fansFitted: true, minMarginC: 7.5, finalSocPercent: 80 }).score, 75);
  // halves round to even, as Python: thermal 10 + reserve 0 -> 12.5 -> 12
  assert.equal(engineeringGrade({ ...base, minMarginC: 3, finalSocPercent: 20 }).score, 12);
  // fan energy cannot move a fanless score (there is none to spend)
  assert.equal(engineeringGrade({ ...base, coolingWh: 5, minMarginC: 7.5, finalSocPercent: 80 }).score, 69);
  assert.equal(engineeringGrade({ ...base, feasible: false, minMarginC: 30, finalSocPercent: 80 }).score, 0);
  assert.equal(engineeringGrade({ ...base, completed: false, minMarginC: 30, finalSocPercent: 80 }).score, 0);
});

test("fans fitted (every air level, the IP68-fans kit): the website's formula, unchanged", () => {
  const P = makeParams();
  const args = { minMarginC: 10, finalSocPercent: 60, coolingWh: 0.02, timeS: 300, feasible: true, completed: true, P };
  const a = engineeringGrade(args), b = engineeringGrade({ ...args, fansFitted: true });
  assert.deepEqual(a, b);
  assert.equal(a.outOf, 100);
  const baseline = (P.system.n_fans * P.fan.rated_power / P.fan.converter_efficiency) * 300 / 3600;
  assert.ok(Math.abs(a.cooling - (1 - 0.02 / baseline) * 20) < 1e-12);
  assert.equal(a.score, roundHalfEven(a.thermal + a.reserve + a.cooling));
});

test("which refit kits have fans: only the IP68-fans kit", () => {
  for (const [kit, fans] of [["filled", false], ["unfilled", false], ["aluminium", false], ["fans", true]]) {
    assert.equal(new HybridDroneSim({ refit: kit, payload: 2.0, ambient: 41.9 }).fansFitted, fans, kit);
  }
});

test("Fan-Free badge: earned by not running fans, never by having none", () => {
  const mission = { id: "x", free: false };
  const r = { delivered: true, coolingWh: 0, sinkMassG: 1e9, stats: { airTime: 60 }, orders: [], answers: [], quizTotal: 0, grade: { score: 90 } };
  const progress = { quizCorrectIds: () => [], testRunCount: () => 0, hangar: () => ({}), lessonsDone: () => ({}), totalStars: () => 0 };
  assert.ok(badgesForFlight({ mission, result: { ...r, fansFitted: true }, progress }).includes("fan-free"));
  assert.ok(badgesForFlight({ mission, result: r, progress }).includes("fan-free"), "results without the flag (saved before it) keep the old rule");
  assert.ok(!badgesForFlight({ mission, result: { ...r, fansFitted: false }, progress }).includes("fan-free"));
});
