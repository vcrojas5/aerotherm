// The website's Flight Test, ported (src/sim/flightTest.js), against
// live_engine.FlightTest itself. Reference: make_flighttest_reference.py.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  runFlightTest, testPhases, intervene, flightScore, roundHalfEven, flightTestParams, PRESETS, presetById, FT04, FT05,
  MISSION_RANGE, PARTS_RANGE, BASELINE_PARTS,
} from "../src/sim/flightTest.js";

const ref = JSON.parse(readFileSync(new URL("./flighttest_reference.json", import.meta.url)));

const toJs = (i, interventions = []) => ({
  ambient: i.ambient, durationMin: i.duration_min, offset: i.throttle_offset ?? 0, strategy: i.strategy,
  design: { n_fins: i.n_fins ?? 8, fin_height_mm: i.fin_height_mm ?? 15, pad_thickness_mm: i.pad_thickness_mm ?? 0.6 },
  parts: {
    motor_efficiency: i.motor_efficiency ?? 0.75, esc_efficiency: i.esc_efficiency ?? 0.97,
    battery_resistance: i.battery_resistance ?? 0.012, motor_airflow: i.motor_airflow ?? 1.0, fan_airflow: i.fan_airflow ?? 0.7,
  },
  // the website applies each command in turn (FlightTest.intervene)
  events: interventions.reduce((ev, [t, fan]) => intervene(ev, t, fan, Math.round(i.duration_min * 60)), []),
});
const label = (r) => {
  const i = { ...r.input };
  const extra = Object.entries(i).filter(([k]) => !["ambient", "duration_min", "strategy"].includes(k)).map(([k, v]) => `${k}=${v}`);
  const iv = r.interventions.length ? ` interventions ${JSON.stringify(r.interventions)}` : "";
  return `${i.ambient} °C, ${i.duration_min} min, ${i.strategy}${extra.length ? ", " + extra.join(", ") : ""}${iv}`;
};
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) < tol, `${what}: JS ${a} vs website ${b}`);

let worst = { temp: 0, soc: 0, fan: 0, power: 0 };
for (const r of ref) {
  test(`flight test matches the website: ${label(r)}`, () => {
    if (r.error) {
      // the website refuses the configuration ("Configuration cannot be simulated"); so does the port
      assert.throws(() => runFlightTest(toJs(r.input, r.interventions)), /laminar/, r.error);
      return;
    }
    const js = runFlightTest(toJs(r.input, r.interventions));
    assert.equal(js.feasible, r.feasible, "pass or fail");
    assert.equal(js.score.total, r.score, `score JS ${JSON.stringify(js.score)} vs ${r.score}`);
    // the website samples once a second; RK4 at 0.1 s against solve_ivp
    near(js.minMargin, r.minimum_margin_C, 0.02, "min margin");
    near(js.peak.esc, r.peak_esc_C, 0.02, "peak ESC");
    near(js.peak.motor, r.peak_motor_C, 0.02, "peak motor");
    near(js.peak.battery, r.peak_battery_C, 0.02, "peak battery");
    near(js.peak.sink, r.peak_sink_C, 0.02, "peak sink");
    near(js.finalSocPercent, r.final_soc_percent, 0.01, "final charge");
    near(js.coolingWh, r.cooling_energy_Wh, 1e-4, "fan energy");
    near(js.batteryWh, r.battery_energy_used_Wh, 0.01, "battery energy used");
    near(js.sinkMassG, r.total_sink_mass_g, 1e-9, "sink mass");
    assert.ok(js.maxResidualJ < 1e-4 && r.maximum_energy_residual_J < 1e-4, `First Law residual JS ${js.maxResidualJ} J, website ${r.maximum_energy_residual_J} J`);
    // the moment each limit is first broken (the website's flight recorder)
    const firstTemp = js.violations.find((v) => v.part !== "Reserve")?.t ?? null;
    if (r.first_thermal_violation_s === null) assert.equal(firstTemp, null);
    else assert.ok(Math.abs(firstTemp - r.first_thermal_violation_s) <= 1, `first over: JS ${firstTemp} s vs ${r.first_thermal_violation_s} s`);
    if (r.first_reserve_violation_s === null) assert.equal(js.reserveAt, null);
    else assert.ok(Math.abs(js.reserveAt - r.first_reserve_violation_s) <= 1, `reserve: JS ${js.reserveAt} s vs ${r.first_reserve_violation_s} s`);
    // the time series the charts draw
    assert.equal(js.samples.length, js.durationS + 1, "one record a second, 0..end");
    for (const [t, v] of Object.entries(r.esc_at)) near(js.samples[Number(t)].esc, v, 0.02, `ESC at ${t} s`);
    for (const [t, v] of Object.entries(r.series)) {
      const s = js.samples[Number(t)];
      assert.equal(s.t, Number(t));
      for (const k of ["battery", "esc", "motor", "sink"]) {
        near(s[k], v[k], 0.02, `${k} at ${t} s`);
        worst.temp = Math.max(worst.temp, Math.abs(s[k] - v[k]));
      }
      near(s.soc, v.soc, 1e-4, `charge at ${t} s`);
      near(s.fan, v.fan, 2e-3, `fan speed at ${t} s`);
      near(s.coolingW, v.cooling_W, 2e-3, `fan power at ${t} s`);
      near(s.heatW, v.heat_W, 0.05, `heat generated at ${t} s`);
      near(s.rejectedW, v.rejected_W, 0.05, `heat rejected at ${t} s`);
      worst.soc = Math.max(worst.soc, Math.abs(s.soc - v.soc));
      worst.fan = Math.max(worst.fan, Math.abs(s.fan - v.fan));
      worst.power = Math.max(worst.power, Math.abs(s.heatW - v.heat_W), Math.abs(s.rejectedW - v.rejected_W));
    }
  });
}
test("parity summary (largest differences over every reference record)", () => {
  console.log(`  worst |Δ| temperature ${worst.temp.toExponential(2)} °C, charge ${worst.soc.toExponential(2)}, fan ${worst.fan.toExponential(2)}, heat flow ${worst.power.toExponential(2)} W over ${ref.length} runs`);
  assert.ok(ref.length >= 60);
});

test("the website's phases: stretched to the test length, offset clipped to the motor data", () => {
  const p = testPhases(900, -0.08);
  assert.equal(p.length, 5);
  assert.equal(p[0].end, 45);                      // 30 s of 600 → 45 s of 900
  assert.equal(p.at(-1).end, 900);
  assert.ok(Math.abs(p[1].throttle - 0.57) < 1e-12);
  assert.equal(p.at(-1).throttle, 0.5);            // 0.50 - 0.08 clipped up to the data
  assert.equal(testPhases(600, 0.3)[0].throttle, 1);
});

test("FT-05 has an answer under 90 g, and fewer, taller fins don't make 95 g", () => {
  const pass = (n, h, p) => runFlightTest({ ...FT05, design: { n_fins: n, fin_height_mm: h, pad_thickness_mm: p } });
  assert.ok(pass(10, 10, 0.6).feasible && pass(10, 10, 0.6).sinkMassG <= FT05.massTargetG + 1e-9);
  const light = pass(8, 10, 0.3);
  assert.ok(light.feasible && light.sinkMassG < 90, "8 short fins on the thinnest pad");
  assert.ok(!pass(8, 10, 0.6).feasible, "the same fins on the standard pad run 0.1 °C over");
  assert.equal(pass(8, 10, 0.6).firstOver.part, "ESC");
  assert.ok(!pass(4, 25, 0.3).feasible && !pass(6, 15, 0.3).feasible);
});

test("FT-04: the reduced load lands above the reserve; the full load doesn't", () => {
  const reduced = runFlightTest(FT04), full = runFlightTest({ ...FT04, offset: 0 });
  assert.ok(reduced.feasible && reduced.finalSocPercent > 25 && reduced.finalSocPercent < 26);
  assert.ok(!full.feasible && full.reserveAt !== null && full.firstOver === null, "full load: the battery, not the heat, ends it");
});

test("presets: the website's six, in its order, with its conditions", () => {
  assert.deepEqual(PRESETS.map((p) => p.code), ["LAB", "FT-01", "FT-02", "FT-03", "FT-04", "FT-05"]);
  assert.deepEqual(PRESETS.map((p) => [p.ambient, p.durationMin, p.offset, p.strategy]),
    [[25, 15, 0, "Optimized"], [25, 10, 0, "Continuous"], [40, 10, 0, "Passive"], [35, 10, 0, "Continuous"], [30, 15, -0.08, "Optimized"], [35, 10, 0, "Optimized"]]);
  assert.equal(presetById("FT-03").failureAt, 180);
  assert.equal(presetById("nope").code, "LAB");
  assert.equal(FT05.massTargetG, 95.04);
  // slider ranges as on the page
  assert.deepEqual([MISSION_RANGE.ambient.min, MISSION_RANGE.ambient.max, MISSION_RANGE.durationMin.min, MISSION_RANGE.durationMin.max], [0, 50, 5, 20]);
  assert.deepEqual(Object.values(PARTS_RANGE).map((r) => [r.min, r.max]), [[0.6, 0.9], [0.9, 0.99], [0.006, 0.024], [0.25, 2], [0.4, 1]]);
});

test("inputs map onto the model as FlightTest does", () => {
  const P = flightTestParams({ ambient: 40, design: { n_fins: 6, fin_height_mm: 20, pad_thickness_mm: 0.9 }, parts: { motor_efficiency: 0.8, esc_efficiency: 0.95, battery_resistance: 0.02, motor_airflow: 1.5, fan_airflow: 0.6 } });
  assert.equal(P.system.ambient_temp, 40); assert.equal(P.system.initial_temp, 40);
  assert.equal(P.battery.resistance, 0.02); assert.equal(P.motor.efficiency, 0.8); assert.equal(P.motor.local_airflow_factor, 1.5);
  assert.equal(P.esc.efficiency, 0.95); assert.ok(Math.abs(P.esc.interface_thickness - 0.0009) < 1e-15);
  assert.equal(P.fan.airflow_factor, 0.6); assert.equal(P.heatsink.n_fins, 6); assert.equal(P.heatsink.fin_height, 0.02);
  const B = flightTestParams({ ambient: 25 });
  for (const [k, v] of Object.entries(BASELINE_PARTS)) assert.ok(Number.isFinite(v), k);
  assert.deepEqual([B.motor.efficiency, B.esc.efficiency, B.battery.resistance, B.motor.local_airflow_factor, B.fan.airflow_factor], [0.75, 0.97, 0.012, 1, 0.7]);
});

test("interventions: same rules as FlightTest.intervene", () => {
  let ev = intervene([], 180, 0, 600);
  ev = intervene(ev, 240, 1, 600);
  assert.deepEqual(ev, [{ t: 180, fan: 0 }, { t: 240, fan: 1 }]);
  assert.deepEqual(intervene(ev, 200, 0.5, 600), [{ t: 180, fan: 0 }, { t: 200, fan: 0.5 }], "a new command drops the later ones");
  assert.deepEqual(intervene(ev, 180, 0.75, 600), [{ t: 180, fan: 0.75 }], "same moment: replaced");
  assert.throws(() => intervene([], 600, 1, 600), /ended/);
  assert.throws(() => intervene([], 100, 1.2, 600), /between 0 and 1/);
  // history before the command is untouched (the website's L2 check)
  const a = runFlightTest({ ...presetById("FT-02") }), b = runFlightTest({ ...presetById("FT-02"), events: [{ t: 240, fan: 1 }] });
  for (let t = 0; t <= 240; t++) assert.equal(a.samples[t].esc, b.samples[t].esc, `t=${t}`);
  assert.ok(b.samples[600].esc < a.samples[600].esc - 10, "fans on cool the ESC");
  assert.equal(b.samples[300].fan, 1);
});

test("score: the website's 50 / 30 / 20 split, zero on any violation", () => {
  const P = flightTestParams({ ambient: 25 });
  const base = { durationS: 600, feasible: true };
  const s = flightScore({ ...base, minMargin: 15, finalSocPercent: 50, coolingWh: 0 }, P);
  assert.deepEqual([s.thermal, s.reserve, s.cooling, s.total], [50, 30, 20, 100]);
  assert.ok(Math.abs(s.baselineWh - (4 * 0.42) / 0.9 / 6) < 1e-12, "all four fans on full for the flight");
  const half = flightScore({ ...base, minMargin: 7.5, finalSocPercent: 35, coolingWh: s.baselineWh / 2 }, P);
  assert.deepEqual([half.thermal, half.reserve, half.cooling, half.total], [25, 15, 10, 50]);
  assert.equal(flightScore({ ...base, minMargin: 30, finalSocPercent: 90, coolingWh: 9, feasible: false }, P).total, 0);
  assert.equal(flightScore({ ...base, minMargin: -3, finalSocPercent: 10, coolingWh: 9 }, P).thermal, 0, "clipped at zero");
  // numpy rounds halves to even (int(round(np.float64))): 12.5 -> 12, 13.5 -> 14
  assert.equal(flightScore({ ...base, minMargin: 3.75, finalSocPercent: 20, coolingWh: s.baselineWh }, P).total, 12);
  assert.deepEqual([0.5, 1.5, 2.5, 13.5, -0.5, 12.4999, 12.5001].map(roundHalfEven), [0, 2, 2, 14, -0, 12, 13]);
});

test("a ten-minute run is quick enough to redo on every change", () => {
  const t0 = performance.now();
  for (let i = 0; i < 5; i++) runFlightTest({ ...presetById("LAB"), durationMin: 20 });
  const ms = (performance.now() - t0) / 5;
  assert.ok(ms < 250, `${ms.toFixed(0)} ms per 20-minute run`);
});
