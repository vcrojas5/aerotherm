// ============================================================
// The project website's Flight Test (live_engine.FlightTest), ported.
// Victoria's flight tests FT-01..FT-05 are runs of this: her mission
// profile (parameters.FLIGHT_PROFILE) stretched to the test's length,
// every throttle moved by the test's offset and clipped to the motor
// data (0.50-1.00), then integrated from a drone at air temperature.
//
// Every input on her Flight Test page is here, mapped onto the model
// parameters exactly as FlightTest.__init__ does (flightTestParams):
// air temperature, duration, load adjustment, cooling strategy, the
// heat sink (fins, fin height, pad) and the "Advanced properties"
// (motor and ESC efficiency, battery resistance, motor and installed
// fan airflow factors). Operator interventions (FlightTest.intervene:
// a constant fan command from a moment on) are `events`.
//
// Same records, pass rules and score as live_engine.evaluate: the
// state is recorded every second and at every phase/event boundary; a
// run fails if any record has a part over its limit (battery, ESC,
// motor) or the charge under the 20 % reserve. Score: 50 thermal
// margin + 30 reserve + 20 cooling energy, zero on any violation.
// Integration is fixed-step RK4 (the website uses solve_ivp);
// test/flightTest.test.js checks both agree.
// ============================================================

import {
  rk4Step, rates, capacitances, initialState, stateOfCharge, energyResidual, CONTROLLERS, makeControl,
} from "../physics/thermal.js";
import { makeParams, sinkMass } from "../physics/params.js";
import { BASELINE_DESIGN } from "./design.js";

// parameters.FLIGHT_PROFILE: (phase, seconds, throttle), 600 s in all
export const FLIGHT_PROFILE = [
  ["Takeoff", 30, 0.85],
  ["Outbound", 210, 0.65],
  ["Stationary hover", 60, 0.57],
  ["Return", 270, 0.65],
  ["Landing", 30, 0.5],
];
const PROFILE_S = FLIGHT_PROFILE.reduce((a, p) => a + p[1], 0);

// aerotherm.py CHALLENGES (the Flight Test page's "Select flight test"),
// in the website's order, with her names and descriptions.
export const PRESETS = [
  { id: "LAB", code: "LAB", name: "Free simulation", ambient: 25, durationMin: 15, offset: 0, strategy: "Optimized", description: "Configure an independent engineering experiment.", free: true },
  { id: "FT-01", code: "FT-01", name: "Nominal conditions", ambient: 25, durationMin: 10, offset: 0, strategy: "Continuous", description: "Complete the baseline delivery mission." },
  { id: "FT-02", code: "FT-02", name: "Into the heat", ambient: 40, durationMin: 10, offset: 0, strategy: "Passive", description: "Intervene before the ESC exceeds its thermal limit." },
  { id: "FT-03", code: "FT-03", name: "Loss of cooling", ambient: 35, durationMin: 10, offset: 0, strategy: "Continuous", description: "Recover from a cooling interruption at T+180 s.", failureAt: 180 },
  { id: "FT-04", code: "FT-04", name: "Endurance limit", ambient: 30, durationMin: 15, offset: -0.08, strategy: "Optimized", description: "Investigate extended operation under reduced loading." },
  { id: "FT-05", code: "FT-05", name: "Every gram counts", ambient: 35, durationMin: 10, offset: 0, strategy: "Optimized", description: "Reduce heat sink mass while satisfying mission limits.", massTargetG: 95.04 },
];
export const presetById = (id) => PRESETS.find((p) => p.id === id) ?? PRESETS[0];
export const FT04 = PRESETS[4];
export const FT05 = PRESETS[5];

// The page's sliders (aerotherm.py, "Flight preparation"), same ranges.
export const MISSION_RANGE = {
  ambient: { min: 0, max: 50, step: 1, label: "Air", unit: "°C" },
  durationMin: { min: 5, max: 20, step: 1, label: "Duration", unit: "min" },
  offset: { min: -0.1, max: 0.1, step: 0.01, label: "Load", unit: "" },
};
// "Advanced properties": the website's slider units, stored as the model's
export const PARTS_RANGE = {
  motor_efficiency: { min: 0.6, max: 0.9, step: 0.01, label: "Motor efficiency", fmt: (v) => `${Math.round(v * 100)} %` },
  esc_efficiency: { min: 0.9, max: 0.99, step: 0.01, label: "ESC efficiency", fmt: (v) => `${Math.round(v * 100)} %` },
  battery_resistance: { min: 0.006, max: 0.024, step: 0.001, label: "Battery resistance", fmt: (v) => `${Math.round(v * 1000)} mΩ` },
  motor_airflow: { min: 0.25, max: 2, step: 0.25, label: "Motor airflow", fmt: (v) => `${v.toFixed(2)}×` },
  fan_airflow: { min: 0.4, max: 1, step: 0.1, label: "Fan airflow", fmt: (v) => `${v.toFixed(1)}×` },
};
export const BASELINE_PARTS = Object.freeze({ motor_efficiency: 0.75, esc_efficiency: 0.97, battery_resistance: 0.012, motor_airflow: 1.0, fan_airflow: 0.7 });
export const isBaselineParts = (p) => !p || Object.keys(BASELINE_PARTS).every((k) => Math.abs((p[k] ?? BASELINE_PARTS[k]) - BASELINE_PARTS[k]) < 1e-9);

// The website's phases for a test of `durationS` seconds.
export function testPhases(durationS, offset = 0) {
  let t = 0;
  const phases = FLIGHT_PROFILE.map(([name, s, thr]) => {
    const p = { name, start: t, end: t + (s * durationS) / PROFILE_S, throttle: Math.min(1, Math.max(0.5, thr + offset)) };
    t = p.end;
    return p;
  });
  phases[phases.length - 1].end = durationS;
  return phases;
}

// makeParams overrides, exactly as FlightTest.__init__ applies them
export function flightTestParams({ ambient, design = BASELINE_DESIGN, parts = BASELINE_PARTS }) {
  const q = { ...BASELINE_PARTS, ...parts };
  return makeParams({
    system: { ambient_temp: ambient, initial_temp: ambient },
    battery: { resistance: q.battery_resistance },
    motor: { efficiency: q.motor_efficiency, local_airflow_factor: q.motor_airflow },
    esc: { efficiency: q.esc_efficiency, interface_thickness: design.pad_thickness_mm / 1000 },
    fan: { airflow_factor: q.fan_airflow },
    heatsink: { n_fins: Math.round(design.n_fins), fin_height: design.fin_height_mm / 1000 },
  });
}

// FlightTest.intervene: from time t on, the fans hold `fan` (0-1). Like
// the website, a new command drops every command at or after t.
export function intervene(events, t, fan, durationS) {
  if (!(fan >= 0 && fan <= 1)) throw new RangeError("Fan command must be between 0 and 1.");
  if (t >= durationS) throw new RangeError("Mission has already ended.");
  return [...events.filter((e) => e.t < t), { t, fan }].sort((a, b) => a.t - b.t);
}

// numpy round (half to even), as int(round(...)) in evaluate
export function roundHalfEven(x) {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}
const clip01 = (x) => Math.min(1, Math.max(0, x));

// live_engine.evaluate's educational score
export function flightScore({ minMargin, finalSocPercent, coolingWh, durationS, feasible }, P) {
  const baseline = (P.system.n_fans * P.fan.rated_power) / P.fan.converter_efficiency * durationS / 3600;
  const thermal = clip01(minMargin / 15) * 50;
  const reserve = clip01((finalSocPercent - 20) / 30) * 30;
  const cooling = baseline > 0 ? clip01(1 - coolingWh / baseline) * 20 : 0;
  return { thermal, reserve, cooling, baselineWh: baseline, total: feasible ? roundHalfEven(thermal + reserve + cooling) : 0 };
}

const PARTS = [["Battery", 0, "battery"], ["ESC", 1, "esc"], ["Motor", 2, "motor"]];

// Run one flight test. Returns one record a second (charts, playback),
// the violations in the order they happened, and the website's verdict
// and score. Throws a RangeError where the website says "Configuration
// cannot be simulated" (the heat-sink channels leave the laminar range).
export function runFlightTest({ ambient, durationMin, offset = 0, strategy = "Optimized", design = BASELINE_DESIGN, parts = BASELINE_PARTS, events = [] }, { dt = 0.1 } = {}) {
  const durationS = Math.round(durationMin * 60);
  if (durationS <= 0) throw new RangeError("Mission duration must be positive.");
  const P = flightTestParams({ ambient, design, parts });
  const caps = capacitances(P);
  const env = { ambient };
  const lim = { battery: P.battery.temp_limit, esc: P.esc.temp_limit, motor: P.motor.temp_limit };
  const phases = testPhases(durationS, offset);
  const evs = [...events].filter((e) => e.t < durationS).sort((a, b) => a.t - b.t)
    .map((e) => ({ ...e, control: makeControl({ mode: "constant", speed: e.fan }) }));
  const phaseAt = (t) => phases.find((p) => p.start <= t && t < p.end) ?? phases[phases.length - 1];
  const controlAt = (t) => { let c = CONTROLLERS[strategy]; for (const e of evs) { if (e.t <= t) c = e.control; else break; } return c; };

  // segment boundaries: phase starts/ends and command times
  const cuts = new Set([0, durationS]);
  for (const p of phases) for (const x of [p.start, p.end]) if (x > 0 && x < durationS) cuts.add(x);
  for (const e of evs) if (e.t > 0) cuts.add(e.t);
  const bounds = [...cuts].sort((a, b) => a - b);

  let y = initialState(P, ambient);
  const samples = [];
  const nA = P.system.n_escs, nM = P.system.n_motors;
  let minMargin = Infinity, maxResidual = 0, correlationOk = true;
  const peak = { battery: ambient, esc: ambient, motor: ambient, sink: ambient };
  const first = {};   // first record over each limit (website's flight recorder)
  // make_record: every record counts for the verdict; whole seconds are kept for the charts
  const record = (t) => {
    const ph = phaseAt(t), r = rates(y, ph.throttle, controlAt(t), P, env);
    const soc = stateOfCharge(y, P);
    for (const [name, i, k] of PARTS) {
      const m = lim[k] - y[i];
      peak[k] = Math.max(peak[k], y[i]);
      minMargin = Math.min(minMargin, m);
      if (m < 0 && !first[name]) first[name] = t;
    }
    peak.sink = Math.max(peak.sink, y[3]);
    if (soc < P.battery.minimum_soc && first.Reserve === undefined) first.Reserve = t;
    maxResidual = Math.max(maxResidual, Math.abs(energyResidual(y, P, ambient, caps)));
    if (r.motor_correlation_in_range === false) correlationOk = false;
    if (Math.abs(t - Math.round(t)) < 1e-6) {
      const s = {
        t: Math.round(t), battery: y[0], esc: y[1], motor: y[2], sink: y[3], soc, throttle: ph.throttle,
        fan: r.fan_speed, coolingW: r.cooling_power_W,
        heatW: r.battery_heat_W + nA * r.esc_heat_W + nM * r.motor_heat_W,
        rejectedW: r.ambient_rejection_W, chemicalW: r.chemical_power_W, shaftW: r.shaft_power_W,
        coolingWh: y[6] / 3600,
      };
      if (samples.length && samples[samples.length - 1].t === s.t) samples[samples.length - 1] = s;   // keep="last"
      else samples.push(s);
    }
  };
  record(0);
  for (let j = 0; j + 1 < bounds.length; j++) {
    const a = bounds[j], b = bounds[j + 1], mid = (a + b) / 2;
    const thr = phaseAt(mid).throttle, control = controlAt(mid);
    const n = Math.max(1, Math.round((b - a) / dt)), h = (b - a) / n;
    for (let k = 1; k <= n; k++) {
      y = rk4Step(y, h, thr, control, P, env, caps);
      record(k === n ? b : a + k * h);
    }
  }

  const finalSoc = stateOfCharge(y, P);
  const cap = (n) => (n === "Battery" ? lim.battery : n === "ESC" ? lim.esc : lim.motor);
  const violations = Object.entries(first).map(([part, t]) => part === "Reserve"
    ? { part, name: "Insufficient battery reserve", t, worst: 100 * Math.min(...samples.map((s) => s.soc)), limit: 100 * P.battery.minimum_soc }
    : { part, name: `${part} temperature`, t, worst: peak[part.toLowerCase()], limit: cap(part) })
    .sort((a, b) => a.t - b.t);
  const firstTemp = violations.find((v) => v.part !== "Reserve");
  const out = {
    durationS, phases, samples, limits: { ...lim, reserve: 100 * P.battery.minimum_soc }, peak,
    events: evs.map(({ t, fan }) => ({ t, fan })),
    minMargin,
    feasible: violations.length === 0,
    violations,
    firstOver: firstTemp ? { part: firstTemp.part, t: firstTemp.t, limit: firstTemp.limit } : null,
    reserveAt: first.Reserve ?? null,
    finalSocPercent: 100 * finalSoc,
    coolingWh: y[6] / 3600,
    batteryWh: y[4] / 3600,
    sinkMassG: 1000 * P.system.n_heatsinks * sinkMass(P.heatsink),
    maxResidualJ: maxResidual,
    correlationOk,
  };
  out.score = flightScore(out, P);
  return out;
}

// One line per first violation, from the website's flight recorder
export const RECOMMENDATION = {
  Reserve: "Reduce mission duration or investigate lower propulsion demand. Additional fan cooling cannot resolve a major battery energy deficit.",
  ESC: "Investigate cooling command, ESC efficiency, heat sink geometry and thermal interface resistance.",
  Motor: "Investigate motor efficiency, local convection and propulsion load. The ESC cooling fans do not directly cool the motors in this model.",
  Battery: "Investigate battery resistance, current demand, ambient temperature and battery heat rejection.",
};
