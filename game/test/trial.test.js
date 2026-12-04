// The level setup's test flight (src/sim/trial.js): the keyboard
// autopilot flies the level with the player's fans and heat sink.

import { test } from "node:test";
import assert from "node:assert/strict";
import { MISSIONS, missionById } from "../src/sim/missions.js";
import { trialFlight, cachedTrial, peekTrial, trialKey, trialPilot } from "../src/sim/trial.js";
import { autoFly, KEY_RAMP } from "../src/sim/autopilot.js";
import { kbRun } from "./support/kbpilot.js";
import { RAMP } from "../src/ui/input.js";
import { BASELINE_DESIGN } from "../src/sim/design.js";

const BIG = { n_fins: 12, fin_height_mm: 25, pad_thickness_mm: 0.3 };
const LIGHT = { n_fins: 8, fin_height_mm: 10, pad_thickness_mm: 0.3 };
const POOR = { n_fins: 4, fin_height_mm: 25, pad_thickness_mm: 1.2 };

test("the autopilot is the playability tests' pilot, and ramps the stick like the keyboard", () => {
  assert.equal(KEY_RAMP, RAMP);
  const m = missionById("first-delivery");
  const a = kbRun(m, { seed: 7919, corners: 8 }), b = autoFly(m, { seed: 7919, corners: 8 }).result;
  assert.deepEqual([a.status, a.time, a.peakMargins], [b.status, b.time, b.peakMargins]);
});

test("leaving the rivals out does not change your drone's flight, on every level", () => {
  for (const m of MISSIONS) {
    const t = trialFlight(m);
    const full = autoFly(m, { ...trialPilot(m), strategy: m.defaultStrategy }).result;
    assert.equal(t.status, full.status, m.id);
    assert.equal(t.time, full.time, m.id);
    const peak = (label) => full.peakMargins.find((x) => x.label === label).peak;
    assert.deepEqual([t.peaks.battery, t.peaks.esc, t.peaks.motor], [peak("Battery"), peak("ESC"), peak("Motor")], m.id);
    assert.equal(t.soc, full.soc, m.id);
  }
});

test("every level's test flight with its default fans and the baseline sink delivers, except Cool on a Budget (fans off at hand-over)", () => {
  for (const m of MISSIONS) {
    const t = trialFlight(m);
    if (m.id === "cool-budget") {
      assert.equal(t.passed, false);
      assert.equal(t.failure.component, "ESC");
      assert.ok(t.failure.t > 80 && t.failure.t < 120, `cuts out at ${t.failure.t}`);
    } else assert.equal(t.passed, true, `${m.id}: ${JSON.stringify(t.failure)}`);
    // the chart: one point a second from the hand-over state to the end
    assert.equal(t.series[0].t, 0);
    assert.ok(Math.abs(t.series.at(-1).t - t.time) <= 1.01, `${m.id}: series ends at ${t.series.at(-1).t} of ${t.time}`);
    assert.ok(t.series.length >= Math.floor(t.time), m.id);
    if (m.prewarm) assert.ok(t.series[0].esc > m.ambient + 5, `${m.id}: starts from the hot hand-over (${t.series[0].esc})`);
    else assert.equal(t.series[0].esc, m.ambient);
    for (const k of ["battery", "esc", "motor"]) assert.ok(t.peaks[k] >= Math.max(...t.series.map((s) => s[k])) - 1e-9, `${m.id} ${k} peak`);
  }
});

test("the fan trade-off on Cool on a Budget: off and Max cut out, Auto lands; fan energy counts this flight only", () => {
  const m = missionById("cool-budget");
  const off = trialFlight(m, { strategy: "Passive" }), auto = trialFlight(m, { strategy: "Optimized" }), max = trialFlight(m, { strategy: "Continuous" });
  assert.equal(off.failure?.component, "ESC");
  assert.equal(off.fanWh, 0);
  assert.equal(auto.passed, true);
  assert.ok(auto.fanWh > 0.005 && auto.fanWh < 0.0125, `Auto uses ${auto.fanWh * 1000} mWh of the 25`);
  assert.equal(max.failure?.component, "ESC");
  assert.ok(max.charge.emptyAt < 60 && Math.abs(max.fanWh - 0.025) < 1e-4, `Max drains the 25 mWh charge (${max.fanWh * 1000} mWh, empty at ${max.charge.emptyAt})`);
  // relay: the earlier leg's fan energy is in coolingWh, not in fanWh
  const ff = trialFlight(missionById("fan-failure"), { strategy: "Passive" });
  assert.equal(ff.fanWh, 0);
  assert.ok(ff.coolingWh > 0.001);
});

test("heat sinks matter where the user measured it: fan failure, fans-off budget; the race still finishes with a big one; not on the first delivery", () => {
  const ff = missionById("fan-failure"), cb = missionById("cool-budget"), sr = missionById("street-race"), fd = missionById("first-delivery");
  const ffBase = trialFlight(ff), ffBig = trialFlight(ff, { design: BIG }), ffPoor = trialFlight(ff, { design: POOR }), ffLight = trialFlight(ff, { design: LIGHT });
  assert.ok(ffBig.peaks.esc < ffBase.peaks.esc - 8, `fan failure: big ESC ${ffBig.peaks.esc} vs ${ffBase.peaks.esc}`);
  assert.equal(ffPoor.failure?.component, "ESC");
  assert.ok(ffPoor.failure.t < 1, "the poor sink is already over the limit when you take over");
  assert.equal(ffLight.failure?.component, "ESC");
  const cbBig = trialFlight(cb, { strategy: "Passive", design: BIG });
  assert.equal(cbBig.passed, true, "a big sink flies Cool on a Budget with the fans off");
  assert.equal(trialFlight(cb, { strategy: "Passive", design: LIGHT }).failure?.component, "ESC");
  // The race: the big sink's 78 g shows only a little in the motors,
  // because boosting on the straights, not the mass, sets their heat
  // (measured on the Paris sprint: 78.90 vs 79.37 °C). It must still finish.
  const srBase = trialFlight(sr), srBig = trialFlight(sr, { design: BIG });
  assert.ok(srBase.passed && srBig.passed, `race: base ${srBase.peaks.motor}, big ${srBig.peaks.motor}`);
  assert.ok(srBig.peaks.motor < srBig.limits.motor, "but still under the limit");
  const fdBase = trialFlight(fd), fdBig = trialFlight(fd, { design: BIG });
  assert.ok(Math.abs(fdBig.peaks.esc - fdBase.peaks.esc) < 6 && fdBase.peaks.esc < 45, "first delivery: no real difference (both 45 °C under the limit)");
  assert.ok(Math.abs(ffBig.sinkMassG - 181.44) < 1e-6 && Math.abs(ffBase.sinkMassG - 103.68) < 1e-6);
});

test("a test flight is fast (well under a second), deterministic and cached by level, fans and sink", () => {
  for (const m of MISSIONS) {
    const t = trialFlight(m, { design: BIG });
    // (shared CI runners are 2-3x slower than a laptop)
    assert.ok(t.ms < (process.env.CI ? 3000 : 900), `${m.id}: ${t.ms.toFixed(0)} ms`);
  }
  const m = missionById("dinner-rush");
  const a = trialFlight(m), b = trialFlight(m);
  assert.deepEqual({ ...a, ms: 0 }, { ...b, ms: 0 });
  assert.equal(trialKey(m, "Optimized", null), trialKey(m, "Optimized", { ...BASELINE_DESIGN }), "the baseline is no design");
  assert.notEqual(trialKey(m, "Optimized", null), trialKey(m, "Passive", null));
  assert.equal(peekTrial(m, "Adaptive", BIG), null);
  const c = cachedTrial(m, { strategy: "Adaptive", design: BIG });
  assert.equal(peekTrial(m, "Adaptive", { ...BIG }), c);
  assert.equal(cachedTrial(m, { strategy: "Adaptive", design: BIG }), c);
});

test("a design the model refuses is never flown", () => {
  assert.throws(() => trialFlight(missionById("first-delivery"), { design: { n_fins: 4, fin_height_mm: 10, pad_thickness_mm: 0.6 } }), /laminar/);
});

test("the water level's test flight flies a refit kit: the standard kit delivers, unfilled potting is slower or cuts out, honestly", () => {
  const m = missionById("deep-dive");
  const std = trialFlight(m, { refit: "filled" });
  assert.equal(std.refit, "filled");
  assert.equal(std.passed, true, JSON.stringify(std.failure));
  assert.ok(std.dive.maxDepth > 20 && std.dive.waterTime > 60 && std.dive.diverSafe);
  assert.ok(std.series.some((x) => x.medium === "water") && std.series.some((x) => x.medium === "air"), "the series says where the drone was");
  // the same flight as the real one with that kit (rivals never matter here: there are none)
  const full = autoFly(m, { ...trialPilot(m), strategy: m.defaultStrategy, refit: "filled" }).result;
  assert.equal(std.time, full.time);
  assert.equal(std.peaks.motor, full.peakMargins.find((x) => x.label === "Motor").peak);
  // no kit given: the standard one, and the same cache entry
  assert.equal(trialKey(m, m.defaultStrategy, null), trialKey(m, m.defaultStrategy, null, "filled"));
  assert.notEqual(trialKey(m, m.defaultStrategy, null, "filled"), trialKey(m, m.defaultStrategy, null, "unfilled"));
  const c = cachedTrial(m, { strategy: m.defaultStrategy, refit: "filled" });
  assert.equal(peekTrial(m, m.defaultStrategy, null), c);
  // unfilled potting: the motors run hotter under water (the autopilot eases off near the limit)
  const un = trialFlight(m, { refit: "unfilled" });
  assert.equal(un.refit, "unfilled");
  assert.ok(un.peaks.motor > std.peaks.motor + 5, `${un.peaks.motor} vs ${std.peaks.motor}`);
  assert.ok(!un.passed || un.time > std.time, "never better than the standard kit");
  // air levels' keys are unchanged by the kit option
  const air = missionById("first-delivery");
  assert.equal(trialKey(air, "Optimized", null), trialKey(air, "Optimized", null, "unfilled"));
});
