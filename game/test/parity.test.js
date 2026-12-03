// Parity tests: the JavaScript port must reproduce the validated
// Python model (model.py). Reference values come from
// make_reference.py, which calls model.py directly.
//
// Run: npm test   (regenerate the reference first if model.py changes)

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  makeParams, propellerDiskArea, batteryEnergyJ, batteryCapacitance, batterySurfaceArea,
  motorCapacitance, motorSurfaceArea, escCapacitance, escContactResistance,
  fanInstalledMaxFlow, sinkMass, sinkCapacitance, sinkSurfaceArea, sinkFinSpacing,
  sinkFlowArea, sinkHydraulicDiameter, aircraftMass,
} from "../src/physics/params.js";
import {
  rates, propulsion, fanSpeed, heatsinkCooling, simulateProfile, makeControl,
  capacitances, energyResidual, stateOfCharge, throttleForThrust, channelReynolds, CONTROLLERS,
} from "../src/physics/thermal.js";
import { designParams, checkDesign, DESIGN_RANGE } from "../src/sim/design.js";
import { engineeringGrade } from "../src/sim/grade.js";

const ref = JSON.parse(readFileSync(new URL("./reference.json", import.meta.url)));

function close(actual, expected, rel, abs, label) {
  if (expected === null) {
    assert.ok(Number.isNaN(actual) || actual === null, `${label}: expected NaN, got ${actual}`);
    return;
  }
  const err = Math.abs(actual - expected);
  const tol = Math.max(abs, rel * Math.abs(expected));
  assert.ok(err <= tol, `${label}: JS ${actual} vs Python ${expected} (err ${err.toExponential(2)} > tol ${tol.toExponential(2)})`);
}

function derivedJs(P) {
  const { system: s, battery: b, motor: m, esc: e, fan: f, heatsink: h } = P;
  return {
    propeller_disk_area: propellerDiskArea(s),
    battery_energy_j: batteryEnergyJ(b),
    battery_capacitance: batteryCapacitance(b),
    battery_surface_area: batterySurfaceArea(b),
    motor_capacitance: motorCapacitance(m),
    motor_surface_area: motorSurfaceArea(m),
    esc_capacitance: escCapacitance(e),
    esc_contact_resistance: escContactResistance(e),
    fan_installed_max_flow: fanInstalledMaxFlow(f),
    sink_mass: sinkMass(h),
    sink_capacitance: sinkCapacitance(h),
    sink_surface_area: sinkSurfaceArea(h),
    sink_fin_spacing: sinkFinSpacing(h),
    sink_flow_area: sinkFlowArea(h),
    sink_hydraulic_diameter: sinkHydraulicDiameter(h),
    aircraft_mass: aircraftMass(P),
    aircraft_mass_no_payload: aircraftMass(P, false),
    hover_throttle: throttleForThrust((aircraftMass(P) * s.gravity) / s.n_motors, s),
  };
}

test("derived parameters match parameters.py (baseline and 12-fin sink)", () => {
  const cases = [
    [ref.derived_baseline, makeParams()],
    [ref.derived_fins12, makeParams({ heatsink: { n_fins: 12, fin_height: 0.020 } })],
  ];
  for (const [expected, P] of cases) {
    const js = derivedJs(P);
    for (const [k, v] of Object.entries(expected)) {
      if (k === "hover_throttle_python_default") continue;
      close(js[k], v, 1e-12, 1e-15, k);
    }
  }
});

test("rates() matches model.rates at 160 states, all controllers, both motor models", () => {
  for (const [i, c] of ref.rates.entries()) {
    const P = makeParams({
      system: { ambient_temp: c.ambient, initial_temp: c.ambient },
      motor: { convection_model: c.motor_model },
      heatsink: c.sink,
    });
    const r = rates(c.y, c.throttle, makeControl(c.control), P);
    for (const [k, v] of Object.entries(c.expected)) close(r[k], v, 1e-10, 1e-12, `case ${i} ${k}`);
    if (c.motor_model === "rotating") {
      assert.equal(r.motor_correlation_in_range, c.correlation_in_range, `case ${i} correlation flag`);
    }
  }
});

test("transient simulations match model.simulate (12 scenarios, every second)", () => {
  for (const sc of ref.traces) {
    const P = makeParams({
      system: { ambient_temp: sc.ambient, initial_temp: sc.ambient },
      heatsink: sc.sink ?? {},
      motor: sc.motor ?? {},
    });
    const rows = simulateProfile(sc.profile, makeControl(sc.control_params), P, { dt: 0.1 });
    const py = sc.rows;
    assert.equal(rows.length, py.time_s.length, `${sc.name}: sample count`);
    let worstT = 0;
    for (let j = 0; j < rows.length; j++) {
      close(rows[j].t, py.time_s[j], 0, 1e-9, `${sc.name} t`);
      const temps = [py.battery_C[j], py.esc_C[j], py.motor_C[j], py.sink_C[j]];
      for (let n = 0; n < 4; n++) worstT = Math.max(worstT, Math.abs(rows[j].y[n] - temps[n]));
      const energies = [py.battery_energy_used_J[j], py.shaft_energy_J[j], py.cooling_energy_J[j], py.rejected_heat_J[j]];
      for (let n = 0; n < 4; n++) close(rows[j].y[4 + n], energies[n], 1e-5, 1e-3, `${sc.name} energy[${n}] t=${rows[j].t}`);
      close(stateOfCharge(rows[j].y, P), py.soc[j], 1e-6, 1e-7, `${sc.name} soc`);
    }
    // Python solves with rtol 1e-7; both integrators should agree to
    // well under the 0.1 deg C display resolution of the game.
    assert.ok(worstT < 1e-3, `${sc.name}: worst temperature difference ${worstT} deg C`);
  }
});

test("First Law closes: energy residual stays ~0 through a flight", () => {
  for (const sc of ref.traces) {
    const P = makeParams({
      system: { ambient_temp: sc.ambient, initial_temp: sc.ambient },
      heatsink: sc.sink ?? {},
      motor: sc.motor ?? {},
    });
    const caps = capacitances(P);
    const rows = simulateProfile(sc.profile, makeControl(sc.control_params), P, { dt: 0.1 });
    for (const row of rows) {
      const residual = energyResidual(row.y, P, sc.ambient, caps);
      const scale = Math.max(1, row.y[4]);
      assert.ok(Math.abs(residual) / scale < 1e-9, `${sc.name} residual ${residual} J at t=${row.t}`);
    }
  }
});

test("rejects the same invalid inputs as the Python model", () => {
  const P = makeParams();
  const labels = new Set(ref.errors.map((e) => e.label));
  const cases = {
    throttle_below_data: () => propulsion(0.49, P.system),
    throttle_above_data: () => propulsion(1.01, P.system),
    one_fin: () => sinkFinSpacing({ ...P.heatsink, n_fins: 1 }),
    fins_fill_width: () => sinkFinSpacing({ ...P.heatsink, n_fins: 40 }),
    adaptive_bad_range: () => fanSpeed(50, makeControl({ mode: "adaptive", speed: 1, start_temp: 70, full_temp: 45 })),
    fan_speed_above_one: () => fanSpeed(50, makeControl({ mode: "constant", speed: 1.2 })),
    laminar_limit_4fins_10mm: () =>
      heatsinkCooling(60, 25, 1.0, P.system, P.fan, { ...P.heatsink, n_fins: 4, fin_height: 0.010 }),
    // the website's FlightTest with an 8 x 5 mm sink and fans always on
    design_flight_8fins_5mm_continuous: () => {
      const D = designParams({ n_fins: 8, fin_height_mm: 5, pad_thickness_mm: 0.6 }, { ambient_temp: 30, initial_temp: 30 });
      simulateProfile([["climb", 30, 0.8]], CONTROLLERS.Continuous, D, { dt: 0.1 });
    },
  };
  assert.deepEqual(new Set(Object.keys(cases)), labels, "error case lists must match");
  for (const [label, fn] of Object.entries(cases)) assert.throws(fn, Error, label);
  assert.throws(() => fanSpeed(50, makeControl({ mode: "warp" })), /Unknown cooling mode/);
});

test("propulsion accepts exactly the published endpoints", () => {
  const P = makeParams();
  assert.equal(propulsion(0.5, P.system).power, 126.54);
  assert.equal(propulsion(1.0, P.system).power, 415.14);
});

test("throttleForThrust inverts the thrust curve and flags out-of-range thrust", () => {
  const P = makeParams();
  for (const thr of [0.5, 0.6, 0.7, 0.8, 0.9, 1.0]) {
    const { thrust } = propulsion(thr, P.system);
    close(throttleForThrust(thrust, P.system), thr, 1e-12, 1e-12, `inverse at ${thr}`);
  }
  assert.ok(Number.isNaN(throttleForThrust(1.0 * P.system.newtons_per_kgf, P.system)), "below 1.25 kgf");
  assert.ok(Number.isNaN(throttleForThrust(2.7 * P.system.newtons_per_kgf, P.system)), "above 2.62 kgf");
});

test("fan health caps delivered fan speed (I7 degraded-cooling representation)", () => {
  const P = makeParams();
  const y = [30, 70, 60, 65, 0, 0, 0, 0];
  const full = rates(y, 0.65, makeControl({ mode: "constant", speed: 1 }), P, { fanHealth: 1 });
  const broken = rates(y, 0.65, makeControl({ mode: "constant", speed: 1 }), P, { fanHealth: 0 });
  const half = rates(y, 0.65, makeControl({ mode: "constant", speed: 1 }), P, { fanHealth: 0.5 });
  const halfCmd = rates(y, 0.65, makeControl({ mode: "constant", speed: 0.5 }), P);
  assert.equal(broken.fan_speed, 0);
  assert.equal(broken.cooling_power_W, 0);
  assert.ok(broken.sink_rejection_W < full.sink_rejection_W);
  // A fan limited to 50 % behaves exactly like a 50 % command.
  close(half.sink_rejection_W, halfCmd.sink_rejection_W, 1e-12, 1e-12, "half health");
  close(half.cooling_power_W, halfCmd.cooling_power_W, 1e-12, 1e-12, "half health power");
});

test("motors stopped (throttle 0): natural convection only, temperatures relax to ambient", async () => {
  const { rk4Step, MOTORS_STOPPED, capacitances: caps, energyResidual: residual } = await import("../src/physics/thermal.js");
  const P = makeParams({ system: { ambient_temp: 30, initial_temp: 30 } });
  const r = rates([60, 80, 75, 70, 0, 0, 0, 0], MOTORS_STOPPED, makeControl({ mode: "passive", speed: 0 }), P);
  assert.equal(r.branch_power_W, 0);
  assert.equal(r.esc_heat_W, 0);
  assert.equal(r.motor_heat_W, 0);
  assert.equal(r.shaft_power_W, 0);
  assert.equal(r.motor_h_W_m2K, P.motor.h_natural, "falls back to natural convection");
  // Hot components cool monotonically toward ambient, never below it
  let y = [60, 80, 75, 70, 0, 0, 0, 0];
  const c = caps(P);
  let prevMax = Infinity;
  for (let i = 0; i < 3600 * 2; i++) {
    y = rk4Step(y, 1.0, MOTORS_STOPPED, makeControl({ mode: "passive", speed: 0 }), P, {}, c);
    const mx = Math.max(...y.slice(0, 4));
    assert.ok(mx <= prevMax + 1e-12 && Math.min(...y.slice(0, 4)) >= 30 - 1e-9);
    prevMax = mx;
  }
  // Motors stopped + passive fans: no current, so the battery is a
  // single decoupled node with an exact analytic solution
  //   Tb(t) = Ta + (Tb0 - Ta) exp(-t / tau),  tau = m c / (h A) = 5804 s
  const { batterySurfaceArea } = await import("../src/physics/params.js");
  const tau = c[0] / (P.battery.h_natural * batterySurfaceArea(P.battery));
  const analytic = 30 + 30 * Math.exp(-7200 / tau);
  assert.ok(Math.abs(y[0] - analytic) < 1e-6, `battery ${y[0]} vs analytic ${analytic}`);
  assert.ok(Math.abs(y[1] - 30) < 0.01 && Math.abs(y[3] - 30) < 0.01, "ESC and sink back at ambient");
  // First Law: heat rejected = drop in stored thermal energy
  const n = [1, 4, 4, 4], y0 = [60, 80, 75, 70];
  let released = 0;
  for (let i = 0; i < 4; i++) released += c[i] * n[i] * (y0[i] - y[i]);
  assert.ok(Math.abs(y[7] - released) / released < 1e-9, `rejected ${y[7]} vs released ${released}`);
});

test("model is linear in temperature: +15 C ambient shifts every temperature by exactly +15 C (constant fan)", () => {
  const prof = [["A", 120, 0.85], ["B", 200, 0.6]];
  const ctrl = makeControl({ mode: "constant", speed: 0.7 });
  const a = simulateProfile(prof, ctrl, makeParams({ system: { ambient_temp: 25, initial_temp: 25 } }), { dt: 0.5 });
  const b = simulateProfile(prof, ctrl, makeParams({ system: { ambient_temp: 40, initial_temp: 40 } }), { dt: 0.5 });
  for (let i = 0; i < a.length; i++) for (let n = 0; n < 4; n++) assert.ok(Math.abs(b[i].y[n] - a[i].y[n] - 15) < 1e-9);
});

// ------------------------------------------------------------ Design Lab

test("Design Lab: all 25 website heat-sink designs match Python (validity, Re, geometry, mass, hover)", () => {
  const g = ref.designs.grid;
  assert.equal(g.length, 25);
  for (const d of g) {
    const design = { n_fins: d.n_fins, fin_height_mm: d.fin_height_mm, pad_thickness_mm: 0.6 };
    const label = `${d.n_fins} fins x ${d.fin_height_mm} mm`;
    const chk = checkDesign(design);
    assert.equal(chk.valid, d.valid, `${label} validity`);
    const P = designParams(design);
    if (d.valid) {
      close(chk.re, d.full_fan.re, 1e-12, 1e-12, `${label} Re`);
      // and the full heat-sink model agrees at full fan speed
      const r = heatsinkCooling(60, 25, 1.0, P.system, P.fan, P.heatsink);
      for (const k of ["q", "mdot", "T_out", "re", "h", "eta_fin"]) close(r[k], d.full_fan[k], 1e-10, 1e-12, `${label} ${k}`);
    } else {
      assert.ok(chk.re >= 2300 && /laminar/.test(chk.reason), `${label}: ${chk.reason}`);
      assert.throws(() => heatsinkCooling(60, 25, 1.0, P.system, P.fan, P.heatsink), /laminar/);
    }
    const js = derivedJs(P);
    for (const [k, v] of Object.entries(d.derived)) {
      if (k === "hover_throttle_python_default") continue;
      close(js[k], v, 1e-12, 1e-15, `${label} ${k}`);
    }
  }
});

test("Design Lab: website flight tests with design overrides re-simulated in JS give the same metrics and score", () => {
  for (const c of ref.designs.flights) {
    const cfg = c.config;
    const P = designParams(cfg, { ambient_temp: cfg.ambient, initial_temp: cfg.ambient });
    assert.equal(P.heatsink.n_fins, cfg.n_fins);
    close(P.esc.interface_thickness, cfg.pad_thickness_mm / 1000, 1e-15, 1e-15, "pad");
    const profile = c.phases.map((ph) => [ph.name, ph.end - ph.start, ph.throttle]);
    const rows = simulateProfile(profile, CONTROLLERS[cfg.strategy], P, { dt: 0.1, outputStep: 1 });
    let minMargin = Infinity, feasible = true, peakEsc = -Infinity, peakMotor = -Infinity;
    for (const r of rows) {
      const m = Math.min(P.battery.temp_limit - r.y[0], P.esc.temp_limit - r.y[1], P.motor.temp_limit - r.y[2]);
      minMargin = Math.min(minMargin, m);
      peakEsc = Math.max(peakEsc, r.y[1]); peakMotor = Math.max(peakMotor, r.y[2]);
      if (m < 0 || stateOfCharge(r.y, P) < P.battery.minimum_soc) feasible = false;
    }
    const last = rows[rows.length - 1];
    const soc = 100 * stateOfCharge(last.y, P);
    const coolingWh = last.y[6] / 3600;
    const label = JSON.stringify(cfg);
    assert.ok(Math.abs(minMargin - c.minimum_margin_C) < 0.01, `${label} margin ${minMargin} vs ${c.minimum_margin_C}`);
    assert.ok(Math.abs(peakEsc - c.peak_esc_C) < 0.01, `${label} ESC ${peakEsc} vs ${c.peak_esc_C}`);
    assert.ok(Math.abs(peakMotor - c.peak_motor_C) < 0.01, `${label} motor ${peakMotor} vs ${c.peak_motor_C}`);
    assert.ok(Math.abs(soc - c.final_soc_percent) < 1e-6, `${label} soc`);
    assert.ok(Math.abs(coolingWh - c.cooling_energy_Wh) < 1e-6, `${label} cooling`);
    assert.equal(feasible, c.feasible, `${label} feasible`);
    const g = engineeringGrade({ minMarginC: minMargin, finalSocPercent: soc, coolingWh, timeS: last.t, feasible, completed: true, P });
    assert.equal(g.score, c.evaluate.score, label);
  }
});

test("Design Lab: channelReynolds is the expression heatsinkCooling checks", () => {
  const P = makeParams();
  for (const speed of [0.1, 0.5, 1]) {
    close(channelReynolds(speed, P.system, P.fan, P.heatsink), heatsinkCooling(60, 25, speed, P.system, P.fan, P.heatsink).re, 1e-14, 0, `speed ${speed}`);
  }
});

test("Design Lab: off-grid and out-of-range designs are refused with a reason", () => {
  for (const bad of [
    { n_fins: 7, fin_height_mm: 15, pad_thickness_mm: 0.6 },
    { n_fins: 14, fin_height_mm: 15, pad_thickness_mm: 0.6 },
    { n_fins: 8, fin_height_mm: 12, pad_thickness_mm: 0.6 },
    { n_fins: 8, fin_height_mm: 15, pad_thickness_mm: 1.3 },
    { n_fins: 8, fin_height_mm: 15, pad_thickness_mm: 0.25 },
    { n_fins: 8, fin_height_mm: 15, pad_thickness_mm: NaN },
  ]) {
    const c = checkDesign(bad);
    assert.equal(c.valid, false, JSON.stringify(bad));
    assert.ok(c.reason.length > 10);
  }
  for (const pad of [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2]) assert.ok(checkDesign({ n_fins: 8, fin_height_mm: 15, pad_thickness_mm: pad }).valid, `pad ${pad}`);
  assert.deepEqual(Object.keys(DESIGN_RANGE), ["n_fins", "fin_height_mm", "pad_thickness_mm"]);
});
