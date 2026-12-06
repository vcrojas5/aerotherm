// The water level after the flight: the engineering score and badges of a
// drone with no fans, the dive summary, the CSV export's water columns and
// the cut-out explanations (src/sim/session.js, badges.js, export.js,
// diveTelemetry.js diveFailureDetail).

import { test } from "node:test";
import assert from "node:assert/strict";
import { missionById } from "../src/sim/missions.js";
import { Session } from "../src/sim/session.js";
import { diveFly } from "../src/sim/divePilot.js";
import { roundHalfEven } from "../src/sim/grade.js";
import { badgesForFlight } from "../src/sim/badges.js";
import { flightCsv, DIVE_CSV_COLUMNS, CSV_COLUMNS } from "../src/sim/export.js";
import { diveFailureDetail, liveGrade } from "../src/sim/diveTelemetry.js";
import { podFacts } from "../src/sim/refit.js";
import { REFITS, maxWaterThrust, sealResistance } from "../src/physics/aquatic.js";

const M = missionById("deep-dive");
const run = diveFly(M, { react: 0.15, yawTol: 5, seed: 7919 });
const { session: S, result: R } = run;
const progress = { quizCorrectIds: () => [], testRunCount: () => 0, hangar: () => ({}), lessonsDone: () => ({}), totalStars: () => 0 };

test("the sealed drone's score: no cooling points, the 80 that apply scaled to 100; no Fan-Free badge", () => {
  assert.equal(R.fansFitted, false);
  assert.equal(R.grade.cooling, null);
  assert.equal(R.grade.outOf, 80);
  // (a flight that did not finish scores 0, as on every level)
  assert.equal(R.grade.score, R.completed && R.feasible ? roundHalfEven((100 * (R.grade.thermal + R.grade.reserve)) / 80) : 0);
  assert.equal(R.parts.cooling, 0, "no cooling bonus in the mission score either");
  const got = badgesForFlight({ mission: M, result: R, progress });
  assert.ok(!got.includes("fan-free"), got.join(","));
  // the HUD's live score "if you landed now" is the same grade (no cooling points either)
  assert.equal(liveGrade(S.player).cooling, null);
  if (R.completed && R.feasible) assert.equal(liveGrade(S.player).score, R.grade.score);
});

test("the dive summary: depth, time under water, entries and exits, the pod hand-over, the swim's peaks", () => {
  const d = R.dive;
  assert.ok(d.maxDepth > 20 && d.maxDepth < 60, `${d.maxDepth} m`);
  assert.ok(d.waterTime > 60 && d.waterTime < R.time);
  assert.ok(d.entries.length >= 1 && d.breaches.length >= 1);
  assert.equal(d.seaTemp, 33);
  // the pod: 2.0 kg off, 2.37 L of buoyancy off: heavier in water by the refit's podFacts
  const g = S.player.P.system.gravity;
  assert.ok(d.podNet.before > 0 && d.podNet.after < 0);
  assert.ok(Math.abs((d.podNet.before - d.podNet.after) - podFacts(REFITS.filled).heavierAfterDropKg * g) < 0.02, `${d.podNet.before - d.podNet.after} N`);
  // on the drone's clock (the results chart's): after the first dive, before the end of the flight
  assert.ok(d.podNet.t > d.entries[0].t && d.podNet.t <= S.player.t, `${d.podNet.t} s`);
  // peaks within the motor's continuous rating (30 A) and the thrust it allows
  assert.ok(d.peakCurrentA > 20 && d.peakCurrentA <= 30 + 1e-9, `${d.peakCurrentA} A`);
  // (W19: her props give their 41.5 N only at rest; moving, far less: a few times 10 N at most)
  assert.ok(d.peakThrustN > 8 && d.peakThrustN <= maxWaterThrust(S.player.P) + 1e-6, `${d.peakThrustN} N`);
});

test("CSV export, water level: the water columns, throttle blank (not 0) in the water, ambient = the medium's temperature", () => {
  const p = S.player;
  const lines = flightCsv(p, { mission: M.title, strategy: R.strategy }).trim().split("\n");
  assert.match(lines[0], /refit filled \(no fans\), sea 33 C/);
  const head = lines[1].split(",");
  assert.deepEqual(head, DIVE_CSV_COLUMNS);
  assert.deepEqual(head.slice(0, CSV_COLUMNS.length), CSV_COLUMNS, "the website's columns first, unchanged");
  for (const c of ["medium", "depth_m", "sea_temp_C", "thrust_N", "phase_current_A", "rpm", "film_g", "tank_ml", "net_buoyancy_N", "latent_W"]) assert.ok(head.includes(c), c);
  const rows = lines.slice(2).map((l) => l.split(","));
  assert.equal(rows.length, p.history.length);
  const c = (name) => head.indexOf(name);
  const media = new Set(rows.map((r) => r[c("medium")]));
  assert.ok(media.has("air") && media.has("water"), [...media].join(","));
  let water = 0, air = 0, wet = 0;
  rows.forEach((r, k) => {
    const h = p.history[k], m = r[c("medium")];
    assert.equal(m, h.dive.medium);
    assert.equal(r[c("fan_speed")], "", "no fans: blank");
    assert.equal(Number(r[c("sea_temp_C")]), 33);
    assert.ok(Math.abs(Number(r[c("energy_residual_J")])) < 1e-3, "First Law closes");
    assert.ok(Math.abs(Number(r[c("film_g")]) - h.y[8] * 1000) < 1e-3);
    assert.ok(Math.abs(Number(r[c("tank_ml")]) - h.fill * 400) < 0.06);
    assert.ok(Math.abs(Number(r[c("net_buoyancy_N")]) - h.dive.net) < 1e-3);
    if (m === "air") {
      air++;
      assert.notEqual(r[c("throttle")], "");
      assert.equal(Number(r[c("ambient_C")]), 41.9);
      assert.equal(r[c("phase_current_A")], "");
    } else {
      assert.equal(r[c("throttle")], "", `row ${k}: throttle blank in the ${m}`);
      assert.equal(Number(r[c("ambient_C")]), 33);
      if (m === "water") {
        water++;
        assert.ok(Math.abs(Number(r[c("phase_current_A")]) - h.dive.phaseI) < 1e-3);
        assert.ok(Math.abs(Number(r[c("thrust_N")]) - h.dive.thrust) < 1e-3);
        assert.ok(Number(r[c("depth_m")]) >= 0);
      }
    }
    if (Number(r[c("latent_W")]) > 0) wet++;
  });
  assert.ok(water > 60 && air > 10, `${water} water rows, ${air} air rows`);
  assert.ok(wet > 0, "latent heat while drying after the breach");
});

test("motor cut-out under water (unfilled potting, full stick): current, potting, h and 'ease off', no throttle or fans", () => {
  const { session: s, result: r } = diveFly(M, { react: 0.15, yawTol: 5, seed: 7919, refit: "unfilled", ease: false });
  assert.equal(r.failure.component, "Motor");
  assert.equal(r.failure.rates.medium, "water");
  assert.equal(s.player.cfg.R_seal, sealResistance(REFITS.unfilled));
  const text = diveFailureDetail(s.player);
  assert.match(text, /drew \d+\.\d A at \d+ rpm/);
  assert.match(text, /unfilled potting's 0\.83 K\/W/);
  assert.match(text, /h = [\d,]+ W\/m²K/);
  assert.match(text, /Ease off the stick, or use the standard filled potting \(0\.17 K\/W\)/);
  for (const gone of [/throttle/, /propeller wash/, /Fans/, /[Hh]over/]) assert.doesNotMatch(text, gone);
});

test("ESC cut-out in the air on the sealed drone: no fans to turn on, dive to cool", () => {
  const s = new Session(M);
  const p = s.player, y0 = p.flight.pos.y;
  while (p.flight.pos.y < y0 + 8 && s.time < 30) s.step({ climb: 1 });
  // a heat-soaked ESC and sink, a hair under the limit (the cut-out itself is the model's)
  p.h.y[1] = p.P.esc.temp_limit - 0.05; p.h.y[3] = p.P.esc.temp_limit - 1; p.y = p.h.y;
  while (!p.failure && s.time < 60) s.step({ climb: 0 });
  assert.equal(p.failure?.component, "ESC");
  assert.equal(p.failure.rates.medium, "air");
  const text = diveFailureDetail(p);
  assert.match(text, /no fans/);
  assert.match(text, /Dive to cool: at this temperature the sea takes \d+× more heat off the fins/);
  assert.doesNotMatch(text, /Turning them on/);
  // the IP68-fans kit has fans: the air levels' text applies (null here)
  const f = new Session(M, { refit: "fans" });
  const q = f.player, q0 = q.flight.pos.y;
  while (q.flight.pos.y < q0 + 8 && f.time < 30) f.step({ climb: 1 });
  q.h.y[1] = q.P.esc.temp_limit - 0.05; q.h.y[3] = q.P.esc.temp_limit - 1; q.y = q.h.y;
  while (!q.failure && f.time < 60) f.step({ climb: 0 });
  assert.equal(q.failure?.component, "ESC");
  assert.equal(diveFailureDetail(q), null);
});
