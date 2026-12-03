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
