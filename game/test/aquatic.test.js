// The hybrid air / water / air model (src/physics/aquatic.js) against
// the Python reference implementation (aerotherm_model/aquatic.py).
// Reference values: make_aquatic_reference.py -> aquatic_reference.json.
// Spec: docs/aquatic_model.md (§10.3 lists these checks).
//
// Run: npm test   (regenerate the reference first if aquatic.py changes)

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import * as A from "../src/physics/aquatic.js";
import { makeParams } from "../src/physics/params.js";
import { rates as thermalRates, CONTROLLERS, MOTORS_STOPPED } from "../src/physics/thermal.js";

const ref = JSON.parse(readFileSync(new URL("./aquatic_reference.json", import.meta.url)));

function close(actual, expected, rel, abs, label) {
  if (expected === null) {
    assert.ok(actual === null || Number.isNaN(actual) || actual === Infinity, `${label}: expected NaN/inf, got ${actual}`);
    return;
  }
  if (typeof expected === "boolean") {
    assert.equal(actual, expected, label);
    return;
  }
  const err = Math.abs(actual - expected);
  const tol = Math.max(abs, rel * Math.abs(expected));
  assert.ok(err <= tol, `${label}: JS ${actual} vs Python ${expected} (err ${err.toExponential(2)} > tol ${tol.toExponential(2)})`);
}
const closeAll = (js, py, rel, abs, label, skip = []) => {
  for (const [k, v] of Object.entries(py)) {
    if (skip.includes(k) || typeof v === "string") continue;
    close(js[k], v, rel, abs, `${label} ${k}`);
  }
};

const SEAS = { dubai: A.DUBAI, february: A.DUBAI_FEBRUARY, hot: A.makeSea({ sea_temp: 36.0, salinity: 42.0, dew_point: 30.0 }) };
const CONTROLS = { Passive: CONTROLLERS.Passive, Continuous: CONTROLLERS.Continuous, Optimized: CONTROLLERS.Optimized };
const sysAt = (air) => makeParams({ system: { ambient_temp: air, initial_temp: air } }).system;
const modelFor = (o = {}) => A.makeAquaticModel({
  P: makeParams({ system: { ambient_temp: o.air ?? 41.9, initial_temp: o.air ?? 41.9 } }),
  refit: o.refit ?? A.REFITS.filled, sea: o.sea ?? A.DUBAI, control: o.control ?? CONTROLLERS.Continuous,
  circuit: o.circuit ?? A.CIRCUIT,
});
const P0 = makeParams();
// a preset by its Python name ("geared": REFIT_GEARED, the standard kit on the R5b drive)
const preset = (name) => (name === "geared" ? A.REFIT_GEARED : A.REFITS[name]);

// ------------------------------------------------------------ parity
test("seawater and moist-air properties match the Python (Sharqawy, ASHRAE), 1e-9", () => {
  for (const p of ref.properties) {
    const js = { ...A.seawater(p.t, p.S), psat: A.psatWater(p.t), hfg: A.hfgWater(p.t) };
    closeAll(js, p, 1e-9, 0, `t=${p.t} S=${p.S}`, ["t", "S"]);
  }
});

test("propeller coefficients, continuity calibration and the current limit match, 1e-9", () => {
  closeAll(A.propellerCoefficients(P0), ref.prop, 1e-9, 0, "prop");
  closeAll(A.continuityCalibration(P0), ref.cal, 1e-9, 0, "cal");
  close(A.maxWaterThrust(P0), ref.max_water_thrust, 1e-9, 0, "max thrust");
  close(A.maxWaterThrust(P0, A.makeCircuit({ ct_factor: 0.73 })), ref.max_water_thrust_kct073, 1e-9, 0, "max thrust kCT");
});

test("operating points (water and air, hot and cold copper, raw and k_CT circuits) match, 1e-9", () => {
  for (const c of ref.operating_points) {
    closeAll(A.propellerOperatingPoint(c.thrust, c.rho, c.T_m, P0), c.out, 1e-9, 1e-12, `T=${c.thrust} ${c.rho_name} Tm=${c.T_m}`);
  }
  const circuits = { raw: A.makeCircuit({ calibrated: false }), kct073: A.makeCircuit({ ct_factor: 0.73 }) };
  for (const c of ref.operating_points_variants) {
    const circ = circuits[c.circuit];
    closeAll(A.propellerOperatingPoint(c.thrust, 1024.743275436118, c.T_m, P0, circ, undefined, A.continuityCalibration(P0, circ)),
      c.out, 1e-9, 1e-12, c.circuit);
  }
  for (const c of ref.cavitation) close(A.cavitationNumber(c.rpm, c.depth, A.DUBAI, P0.system), c.sigma, 1e-9, 0, `sigma ${c.rpm} rpm`);
});

test("convection correlations, hull, seal, evaporation and wet-bulb match, 1e-9", () => {
  for (const c of ref.motor_water) {
    const js = A.motorConvectionWater(c.rpm, c.thrust, c.T_s, SEAS[c.sea], P0.system, P0.motor);
    closeAll(js, c.out, 1e-9, 1e-12, `motor ${c.rpm} rpm Ts ${c.T_s} ${c.sea}`);
    assert.equal(js.mechanism, c.out.mechanism);
  }
  for (const c of ref.sink_water) closeAll(A.sinkConvectionWater(c.T_h, c.speed, A.DUBAI, P0.system, P0.heatsink), c.out, 1e-9, 1e-12, `sink ${c.T_h} ${c.speed}`);
  const refits = { filled: A.REFITS.filled, aluminium: A.REFITS.aluminium, none: A.REFITS.none };
  for (const [k, v] of Object.entries(ref.hull)) {
    const [h, m, s] = k.split(":");
    close(A.hullConductance(m, refits[h], SEAS[s], P0.system, P0.battery), v, 1e-9, 0, `hull ${k}`);
  }
  for (const [k, v] of Object.entries(ref.seal)) close(A.sealResistance(preset(k)), v, 1e-12, 0, `seal ${k}`);
  for (const c of ref.evaporation) {
    const e = A.evaporationFlux(c.T_s, c.h, A.DUBAI, sysAt(c.air));
    close(e.flux, c.flux, 1e-9, 1e-15, `flux ${c.T_s} ${c.h} ${c.air}`);
    close(e.h_m, c.h_m, 1e-9, 0, "h_m");
  }
  for (const c of ref.wet_bulb) close(A.wetBulb(SEAS[c.sea], sysAt(c.air)), c.value, 1e-9, 0, `wet bulb ${c.air} ${c.sea}`);
  for (const c of ref.humid) {
    const label = `air ${c.air} °C rh ${c.rh} Ts ${c.T_s} h ${c.h}`;
    close(A.evaporationFlux(c.T_s, c.h, A.DUBAI, sysAt(c.air), c.rh).flux, c.flux, 1e-9, 1e-15, `flux ${label}`);
    close(A.wetBulb(A.DUBAI, sysAt(c.air), c.rh), c.wet_bulb, 1e-9, 0, `wet bulb ${label}`);
    close(A.relativeHumidity(A.DUBAI, sysAt(c.air), c.rh), c.rh_air, 1e-9, 0, `rh ${label}`);
  }
  for (const [k, v] of Object.entries(ref.potting_capacitance)) close(A.pottingCapacitance(preset(k)), v, 1e-12, 0, `potting C ${k}`);
  close(A.wetFilmMass("motor", A.REFITS.filled, P0), ref.films.motor, 1e-12, 0, "film motor");
  close(A.wetFilmMass("sink", A.REFITS.filled, P0), ref.films.sink, 1e-12, 0, "film sink");
});

test(`ratesHybrid matches rates_hybrid key by key in every medium and refit (${ref.rates.length} states), 1e-9`, () => {
  const cache = new Map();
  const skip = new Set(["air_mass_flow_in_kg_s", "air_mass_flow_out_kg_s", "motor_convection_area_m2"]);
  for (const c of ref.rates) {
    const key = `${c.refit}|${c.sea}|${c.air}|${c.control}`;
    if (!cache.has(key)) cache.set(key, modelFor({ refit: preset(c.refit), sea: SEAS[c.sea], air: c.air, control: CONTROLS[c.control] }));
    const cfg = cache.get(key);
    const js = A.ratesHybrid(c.y, c.medium, c.input, cfg);
    const label = `${c.medium} ${c.refit} ${c.sea} ${c.air} °C ${c.control} ${JSON.stringify(c.input)} y=${c.y.slice(0, 4)} films=${c.y.slice(8)}`;
    ref.rate_keys.forEach((k, i) => {
      if (skip.has(k)) return;
      assert.ok(k in js, `${label}: JS has no ${k}`);
      close(js[k], c.out[i], 1e-9, 1e-12, `${label} ${k}`);
    });
    // thermal.js's rates carry no model name; the water/surface paths do
    if (c.medium !== "air") assert.equal(js.motor_convection_model, c.mechanism, `${label} mechanism`);
  }
});

test("steady states under water (RC-3, RC-4) and the buoyancy budget match, 1e-9", () => {
  for (const s of ref.steady) {
    const js = A.steadyWater(s.input, modelFor({ refit: preset(s.refit) }));
    for (const k of ["motor_C", "esc_C", "sink_C", "motor_G", "total_power_W"]) close(js[k], s[k], 1e-9, 1e-12, `${s.refit} ${s.input.thrust} ${k}`);
  }
  const b = ref.buoyancy;
  for (const [k, v] of Object.entries(b)) {
    const [kind, name, fill] = k.split(":");
    let js;
    if (kind === "mass") js = A.refitMass(preset(name), P0);
    else if (kind === "mass_nopod") js = A.refitMass({ ...preset(name), pod: false }, P0);
    else if (kind === "volume") js = A.displacedVolume(preset(name), Number(fill), P0);
    else if (kind === "net") js = A.netBuoyancy(preset(name), Number(fill), A.DUBAI, P0);
    else if (kind === "net_nopod") js = A.netBuoyancy({ ...preset(name), pod: false }, 0.5, A.DUBAI, P0);
    else continue;
    close(js, v, 1e-9, 1e-12, k);
  }
  const m = A.refitMass(A.REFITS.filled, P0);
  close(A.netBuoyancy(A.REFITS.filled, 0.5, A.DUBAI_FEBRUARY, P0), b.net_february, 1e-9, 1e-12, "february");
  close(A.hoverThrottle(m), b.hover_throttle_refit, 1e-12, 0, "hover throttle");
  close(A.hoverThrottle(A.refitMass({ ...A.REFITS.filled, pod: false }, P0)), b.hover_throttle_nopod, 1e-12, 0, "no pod");
  close(A.thrustToWeight(m), b.thrust_to_weight_refit, 1e-12, 0, "T/W");
  close(A.addedMass(A.REFITS.filled), b.added_mass, 1e-9, 0, "added mass");
  close(A.maxSwimSpeed(), b.max_swim_speed, 1e-9, 0, "max swim");
  close(A.dragForce(1.0), b.drag_1, 1e-12, 0, "drag");
  close(A.terminalSpeed(2.0), b.terminal_2N, 1e-12, 0, "terminal");
  close(A.entryImpact(2.0, 0.2, m).g, b.entry_2_02, 1e-12, 0, "entry");
  close(A.hydrostaticPressure(10.5), b.pressure_10_5, 1e-12, 0, "pressure");
  close(A.boyleVolume(300, 20), b.boyle_300_20, 1e-12, 0, "boyle");
  close(A.spinUpTorque(5466).current, b.spin_up_current, 1e-9, 0, "spin-up");
  close(A.outsideSolidsVolume(A.REFITS.filled), b.outside_solids, 1e-12, 0, "solids");
  close(A.hullVolume(A.REFITS.filled), b.hull_volume, 1e-12, 0, "hull volume");
  // W19/W20: the top swim speeds (level body; props flat on, C_dA 0.10), the geared drive's air path
  close(A.maxSwimSpeed(A.DUBAI, P0, 0.10), b.max_swim_speed_flat, 1e-9, 0, "max swim, props flat on");
  close(A.maxSwimSpeed(A.DUBAI, P0, 0.05, A.CIRCUIT, A.REFIT_GEARED), b.max_swim_speed_geared, 1e-9, 0, "max swim geared");
  close(A.maxSwimSpeed(A.DUBAI, P0, 0.10, A.CIRCUIT, A.REFIT_GEARED), b.max_swim_speed_geared_flat, 1e-9, 0, "max swim geared, flat on");
  const mg = A.refitMass(A.REFIT_GEARED, P0);
  close(A.hoverThrottle(mg), b.hover_throttle_geared, 1e-12, 0, "hover throttle geared");
  close(A.gearedAirThrottle(A.hoverThrottle(mg), A.REFIT_GEARED, P0.system), b.geared_air_throttle_hover, 1e-12, 0, "geared air throttle");
  close(A.gearedMaxThrottle(A.REFIT_GEARED), b.geared_max_throttle, 1e-12, 0, "geared max throttle");
  close(A.thrustToWeight(mg, P0.system, A.REFIT_GEARED), b.thrust_to_weight_geared, 1e-12, 0, "T/W geared");
});

test("W19/W20: the advance ratio and the water gear, every operating point and top thrust, 1e-9", () => {
  let refused = 0;
  for (const c of ref.operating_points_w19) {
    const call = () => A.propellerOperatingPoint(c.thrust, c.rho, c.T_m, P0, A.CIRCUIT, undefined, undefined, { speed: c.speed, gear_ratio: c.gear_ratio, gear_eta: c.gear_eta });
    const label = `T=${c.thrust} V=${c.speed} ${c.gear} Tm=${c.T_m}`;
    if (c.error) { assert.throws(call, /continuous rating/, label); refused++; continue; }
    closeAll(call(), c.out, 1e-9, 1e-12, label);
  }
  assert.ok(refused > 0, "the over-current points are refused, as the Python refuses them");
  for (const c of ref.max_water_thrust_w19) {
    close(A.maxWaterThrust(P0, A.makeCircuit({ ct_factor: c.kct }), { speed: c.speed, refit: c.refit === "geared" ? A.REFIT_GEARED : null }),
      c.value, 1e-9, 1e-12, `max thrust ${c.refit} V=${c.speed} kCT ${c.kct}`);
  }
  // the geared air path past her data is refused, as in the Python
  assert.throws(() => A.gearedAirThrottle(1.0, A.REFIT_GEARED, P0.system), /beyond her motor data/);
});

// RK4 at 0.1 s against solve_ivp, the same rule as flightTest.test.js
const worst = { temp: 0, film: 0 };
for (const run of ref.trajectories) {
  test(`trajectory within 0.02 °C at every logged second: ${run.name}`, () => {
    const refit = { ...preset(run.refit), ...(run.refit_overrides.film !== undefined ? { film_thickness: run.refit_overrides.film } : {}),
      ...(run.refit_overrides.pod !== undefined ? { pod: run.refit_overrides.pod } : {}) };
    const cfg = modelFor({ refit, sea: SEAS[run.sea], control: CONTROLS[run.control], circuit: A.makeCircuit({ ct_factor: run.kct }) });
    const rows = A.simulateHybrid(run.segments, cfg, { initial: run.initial });
    assert.equal(rows.length, run.t.length, "one row a second");
    let maxRes = 0;
    rows.forEach((r, i) => {
      assert.ok(Math.abs(r.t - run.t[i]) < 1e-6, `t ${r.t} vs ${run.t[i]}`);
      assert.equal(r.medium, run.medium[i], `medium at ${run.t[i]} s`);
      for (const [j, k] of [[0, "battery"], [1, "esc"], [2, "motor"], [3, "sink"]]) {
        const d = Math.abs(r.y[j] - run[k][i]);
        worst.temp = Math.max(worst.temp, d);
        assert.ok(d < 0.02, `${k} at ${run.t[i]} s: JS ${r.y[j]} vs Python ${run[k][i]}`);
      }
      for (const [j, k] of [[8, "motor_film_g"], [9, "sink_film_g"]]) {
        assert.ok(r.y[j] >= 0, "film never negative");
        const d = Math.abs(r.y[j] * 1000 - run[k][i]);
        worst.film = Math.max(worst.film, d);
        assert.ok(d < 0.005, `${k} at ${run.t[i]} s: JS ${r.y[j] * 1000} g vs Python ${run[k][i]} g`);
      }
      if (i % 10 === 0) {
        close(r.y[4], run.energy_J[i / 10], 1e-4, 1, `battery energy at ${run.t[i]} s`);
        close(r.y[7], run.rejected_J[i / 10], 1e-4, 1, `rejected heat at ${run.t[i]} s`);
      }
      maxRes = Math.max(maxRes, Math.abs(r.residual));
    });
    assert.ok(maxRes < 1e-4 && run.max_residual_J < 1e-4, `First Law residual JS ${maxRes} J, Python ${run.max_residual_J} J`);
    // the moment each limit is first reached, within 1 s
    const lims = { motor: [2, 80], esc: [1, 85], battery: [0, 55] };
    for (const [part, [j, lim]] of Object.entries(lims)) {
      const first = rows.find((r) => r.y[j] >= lim)?.t ?? null;
      if (run.first[part] === null) assert.equal(first, null, `${part} never over`);
      else assert.ok(first !== null && Math.abs(first - run.first[part]) <= 1, `${part} first over: JS ${first} vs ${run.first[part]}`);
    }
  });
}
test("trajectory parity summary", () => {
  console.log(`  worst |Δ| temperature ${worst.temp.toExponential(2)} °C, film ${worst.film.toExponential(2)} g over ${ref.trajectories.length} runs`);
  assert.ok(ref.trajectories.length >= 10);
});

// ------------------------------------------------------------ sanity (the same checks as tests/test_aquatic.py)
test("air path with her drone unchanged is thermal.rates exactly", () => {
  const cfg = modelFor({ refit: A.REFITS.none, air: 25 });
  for (const y of [[25, 25, 25, 25], [40, 70, 80, 60], [30, 90, 50, 85]]) {
    for (const thr of [0.5, 0.6, 0.85, 1.0]) {
      const her = thermalRates(y, thr, cfg.control, cfg.P, { ambient: 25 });
      const js = A.ratesHybrid([...y, 0, 0, 0, 0, 0, 0], "air", thr, cfg);
      for (const [k, v] of Object.entries(her)) {
        if (Number.isNaN(v)) assert.ok(Number.isNaN(js[k]), k);
        else assert.equal(js[k], v, k);
      }
    }
  }
});

test("same thrust: same torque and current in both media; rpm and power scale as 1/29.4", () => {
  const T = 13.99, rhoW = A.seaRho(A.DUBAI), rhoA = P0.system.air_density;
  const w = A.propellerOperatingPoint(T, rhoW, 25, P0), a = A.propellerOperatingPoint(T, rhoA, 25, P0);
  assert.ok(Math.abs(w.torque_Nm - a.torque_Nm) < 1e-15 && Math.abs(w.phase_current_A - a.phase_current_A) < 1e-12);
  close(w.rpm / a.rpm, Math.sqrt(rhoA / rhoW), 1e-12, 0, "rpm ratio");
  close(w.shaft_W / a.shaft_W, Math.sqrt(rhoA / rhoW), 1e-12, 0, "power ratio");
  assert.equal(Math.sqrt(rhoW / rhoA).toFixed(1), "29.4");
});

test("zero thrust: no speed, no current, no heat; the 30 A limit and negative thrust throw", () => {
  const z = A.propellerOperatingPoint(0, A.seaRho(A.DUBAI), 40, P0);
  for (const k of ["rpm", "phase_current_A", "motor_heat_W", "esc_heat_W", "branch_power_W", "shaft_W"]) assert.equal(z[k], 0, k);
  const Tmax = A.maxWaterThrust(P0);
  assert.ok(Math.abs(Tmax - 41.46) < 0.01);
  assert.ok(Math.abs(A.propellerOperatingPoint(Tmax, A.seaRho(A.DUBAI), 25, P0).phase_current_A - 30) < 1e-9);
  assert.throws(() => A.propellerOperatingPoint(Tmax * 1.01, A.seaRho(A.DUBAI), 25, P0), /continuous rating/);
  assert.throws(() => A.propellerOperatingPoint(-1, A.seaRho(A.DUBAI), 25, P0), /magnitude/);
  assert.ok(A.inVentilationZone(0.1, P0.system) && !A.inVentilationZone(0.2, P0.system));
});

test("her open drone cannot dive; unknown media are refused", () => {
  const cfg = modelFor({ refit: A.REFITS.none });
  assert.throws(() => A.ratesHybrid([40, 40, 40, 40, 0, 0, 0, 0, 0, 0], "water", A.swim(0.5), cfg), /pressure hull/);
  assert.throws(() => A.ratesHybrid([40, 40, 40, 40, 0, 0, 0, 0, 0, 0], "space", 0.6, modelFor()), /Unknown medium/);
});

test("trends: hotter sea runs hotter, unfilled potting runs hotter than filled, water beats air", () => {
  const steady = (o, wi) => A.steadyWater(wi, modelFor(o));
  const wi = A.waterInput({ thrust: 30, speed: 0 });
  assert.ok(steady({ sea: A.makeSea({ sea_temp: 36 }) }, wi).motor_C > steady({}, wi).motor_C);
  assert.ok(steady({ sea: A.DUBAI_FEBRUARY }, wi).motor_C < steady({}, wi).motor_C);
  assert.ok(steady({ refit: A.REFITS.unfilled }, wi).motor_C > steady({}, wi).motor_C);
  // every node's water h above its air h at the same temperatures
  const cfg = modelFor();
  const y = [50, 70, 80, 65, 0, 0, 0, 0, 0, 0];
  const air = A.ratesHybrid(y, "air", 0.6943, cfg), water = A.ratesHybrid(y, "water", A.swim(0.5), cfg);
  assert.ok(water.motor_h_W_m2K > air.motor_h_W_m2K && water.sink_h_W_m2K > 5 * 10);
  assert.ok(water.battery_conductance_W_K > air.battery_conductance_W_K);
});

test("wet exit: wet-bulb 30.15 °C; films set on exit, cleared on entry, never negative, evaporation stops at zero", () => {
  const cfg = modelFor();
  close(A.wetBulb(A.DUBAI, cfg.P.system), 30.152, 0, 0.001, "wet bulb");
  let s = A.initialHybridState(cfg, [43.8, 33.1, 33.7, 33.0], "water");
  const exited = A.applyTransition(s.y, "water", "air", cfg);
  assert.deepEqual(exited.slice(8), [cfg.film.motor, cfg.film.sink], "films set when leaving the water");
  assert.ok(Math.abs(cfg.film.motor - 0.798e-3) < 1e-6 && Math.abs(cfg.film.sink - 1.192e-3) < 1e-6);
  s = A.stepHybrid(s, 0.6943, 0.1, "air", cfg);
  assert.ok(s.y[8] < cfg.film.motor && s.y[8] > 0.99 * cfg.film.motor, "and start to evaporate");
  const before = s.y.slice(0, 4);
  for (let i = 0; i < 2000; i++) s = A.stepHybrid(s, 0.6943, 0.05, "air", cfg);
  assert.equal(s.y[8], 0, "motor film evaporated, exactly zero");
  const r = A.ratesHybrid(s.y, "air", 0.6943, cfg);
  assert.equal(r.motor_latent_W, 0);
  assert.equal(r.motor_evaporation_kg_s, 0);
  assert.ok(before.every((v, i) => Number.isFinite(v) && v !== s.y[i]));
  s = A.stepHybrid(s, A.swim(0.5), 0.1, "water", cfg);
  assert.equal(s.y[8], 0);
  assert.equal(s.y[9], 0, "under water the films are cleared");
  s = A.stepHybrid(s, null, 0.1, "surface", cfg);
  assert.ok(s.y[8] > 0 && s.y[9] === 0, "floating: motors clear and wet, sinks still under");
});

test("gauges are continuous through a medium change (no jump), and dt does not matter", () => {
  const cfg = modelFor();
  let s = A.initialHybridState(cfg);
  for (let i = 0; i < 600; i++) s = A.stepHybrid(s, 0.6943, 0.1, "air", cfg);
  const y0 = s.y.slice(0, 4);
  const sw = A.stepHybrid(s, A.swim(0.5), 1e-6, "water", cfg);
  sw.y.slice(0, 4).forEach((v, i) => assert.ok(Math.abs(v - y0[i]) < 1e-3, `node ${i} jumped`));
  // a frame-rate step (1/60 s) lands where the 0.1 s step does
  const run = (dt) => {
    let st = A.initialHybridState(cfg);
    const plan = [["air", 0.6943, 60], ["water", A.swim(0.5), 30], ["surface", null, 10], ["air", 0.6943, 40]];
    for (const [m, inp, secs] of plan) for (let k = 0; k < Math.round(secs / dt); k++) st = A.stepHybrid(st, inp, dt, m, cfg);
    return st;
  };
  const a = run(0.1), b = run(1 / 60);
  a.y.slice(0, 4).forEach((v, i) => assert.ok(Math.abs(v - b.y[i]) < 0.02, `node ${i}: ${v} vs ${b.y[i]}`));
  assert.ok(Math.abs(A.energyResidual(b.y, cfg, b.T0)) < 1e-4);
});

test("game states: motors stopped on a pad, the 30 A sprint, full and empty ballast, the pod dropped", () => {
  const cfg = modelFor();
  const parked = A.ratesHybrid([45, 45, 60, 45, 0, 0, 0, 0, 0, 0], "air", MOTORS_STOPPED, cfg);
  assert.equal(parked.branch_power_W, 0);
  assert.ok(parked.motor_rejection_W > 0 && parked.motor_rejection_W < 1);
  const sprint = A.steadyWater(A.waterInput({ thrust: A.maxWaterThrust(P0) }), cfg);
  assert.ok(sprint.motor_C < 80 && sprint.esc_C < 85, "even at 30 A the parts stay under their limits in water");
  close(A.netBuoyancy(A.REFITS.filled, 1, A.DUBAI, P0) - A.netBuoyancy(A.REFITS.filled, 0.5, A.DUBAI, P0), -2.01, 0, 0.01, "full tank");
  close(A.netBuoyancy(A.REFITS.filled, 0, A.DUBAI, P0) - A.netBuoyancy(A.REFITS.filled, 0.5, A.DUBAI, P0), 2.01, 0, 0.01, "empty tank");
  assert.ok(Math.abs(A.netBuoyancy(A.REFITS.filled, 0.5, A.DUBAI, P0)) < 0.05, "neutral at half tank");
  const dropped = A.netBuoyancy({ ...A.REFITS.filled, pod: false }, 0, A.DUBAI, P0);
  assert.ok(dropped < 0 && Math.abs(dropped + 4.18 - 2.01) < 0.02, "pod gone: heavy even with the tank blown");
  assert.throws(() => A.displacedVolume(A.REFITS.filled, 1.2, P0), /between 0 and 1/);
});

// ------------------------------------------------------------ W22: the Naviator layout (8 of her branches, coaxial pairs)
test("W22 Naviator: rates, steady states, limits, mass and a full run match the Python (8 branches, coaxial interference)", () => {
  const nv = ref.naviator;
  const P8 = (air = 41.9) => A.naviatorParams(makeParams({ system: { ambient_temp: air, initial_temp: air } }));
  const cfg = A.makeAquaticModel({ P: P8(), refit: A.REFIT_NAVIATOR, sea: A.DUBAI, control: CONTROLS.Continuous });
  const skip = new Set(["air_mass_flow_in_kg_s", "air_mass_flow_out_kg_s", "motor_convection_area_m2"]);
  for (const c of nv.rates) {
    const js = A.ratesHybrid(c.y, c.medium, c.input, cfg);
    ref.rate_keys.forEach((k, i) => { if (!skip.has(k) && c.out[i] !== undefined) close(js[k], c.out[i], 1e-9, 1e-12, `naviator ${c.medium} ${JSON.stringify(c.input)} ${k}`); });
  }
  for (const s of nv.steady) {
    const js = A.steadyWater(s.input, cfg);
    for (const k of ["motor_C", "esc_C", "sink_C", "motor_G", "total_power_W"]) close(js[k], s[k], 1e-9, 1e-12, `naviator steady ${s.input.thrust} ${k}`);
  }
  const L = nv.limits, S8 = A.naviatorParams(P0), R = A.REFIT_NAVIATOR;
  close(A.refitMass(R, S8), L.mass, 1e-12, 0, "mass");
  close(A.netBuoyancy(R, 0.5, A.DUBAI, S8), L.net_half, 1e-9, 1e-12, "net half");
  close(A.netBuoyancy(R, 0.0, A.DUBAI, S8), L.net_blown, 1e-9, 1e-12, "net blown");
  close(A.displacedVolume(R, 0.5, S8), L.volume_half, 1e-12, 0, "volume");
  for (const [v, t] of Object.entries(L.max_thrust)) close(A.maxWaterThrust(S8, A.CIRCUIT, { speed: Number(v), refit: R }), t, 1e-9, 1e-12, `max thrust ${v}`);
  close(A.maxSwimSpeed(A.DUBAI, S8, 0.10, A.CIRCUIT, R), L.top_flat, 1e-9, 0, "top, props flat on");
  close(A.maxSwimSpeed(A.DUBAI, S8, 0.05, A.CIRCUIT, R), L.top_level, 1e-9, 0, "top, level");
  close(A.gearedMaxThrottle(R, S8.system, S8), L.max_throttle, 1e-12, 0, "max throttle");
  close(A.thrustToWeight(A.refitMass(R, S8), S8.system, R), L.thrust_to_weight, 1e-12, 0, "T/W");
  close(A.coaxAirExtra((A.refitMass(R, S8) * S8.system.gravity) / 8, R, S8.system, S8), L.air_extra_hover, 1e-12, 0, "air interference at hover");
  const rho = A.seaRho(A.DUBAI);
  closeAll(A.propellerOperatingPoint(0.5 * rho * 0.10 * 0.64 / 8, rho, 40, S8, A.CIRCUIT, undefined, undefined, { speed: 0.8, kappa_int: R.kappa_int }), L.op_08, 1e-9, 1e-12, "op 0.8 m/s");
  // the run, RK4 at 0.1 s against solve_ivp, within 0.02 °C every second
  for (const run of nv.trajectories) {
    const rows = A.simulateHybrid(run.segments, A.makeAquaticModel({ P: A.naviatorParams(A.dubaiParams()), refit: R, sea: A.DUBAI, control: CONTROLS.Continuous }));
    assert.equal(rows.length, run.t.length);
    rows.forEach((r, i) => {
      for (const [j, k] of [[0, "battery"], [1, "esc"], [2, "motor"], [3, "sink"]]) assert.ok(Math.abs(r.y[j] - run[k][i]) < 0.02, `${run.name} ${k} at ${run.t[i]} s: JS ${r.y[j]} vs Python ${run[k][i]}`);
      assert.ok(Math.abs(r.residual) < 1e-4);
    });
    assert.ok(run.max_residual_J < 1e-4);
  }
  // the physics, by another route: the interference torque is (kappa - 1) of the ideal induced power at the rotor's speed
  const T = 5, o1 = A.propellerOperatingPoint(T, rho, 40, S8), o2 = A.propellerOperatingPoint(T, rho, 40, S8, A.CIRCUIT, undefined, undefined, { kappa_int: R.kappa_int });
  close((o2.torque_Nm - o1.torque_Nm) * o2.omega, (R.kappa_int - 1) * T ** 1.5 / Math.sqrt(2 * rho * Math.PI * 0.381 ** 2 / 4), 1e-12, 0, "interference power, static momentum theory");
});
