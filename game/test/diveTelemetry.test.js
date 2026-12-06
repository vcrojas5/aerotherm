// The water level's telemetry (T) and energy-balance notes (H):
// src/sim/diveTelemetry.js. Every number must be the model's own:
// aquatic.js ratesHybrid for the drone's current state, and the
// convection details from the functions ratesHybrid calls.

import { test } from "node:test";
import assert from "node:assert/strict";
import { HybridDroneSim } from "../src/sim/hybridDrone.js";
import { ratesHybrid, motorConvectionWater, sinkConvectionWater, seawater, wetBulb } from "../src/physics/aquatic.js";
import { MOTORS_STOPPED } from "../src/physics/thermal.js";
import { diveTelemetry, diveBalanceNotes, liveGrade } from "../src/sim/diveTelemetry.js";

const make = (refit = "filled") => new HybridDroneSim({ refit, payload: 2.0, ambient: 41.9 });
// run the drone's own thermal stepping (hybridDrone.thermal) in a medium
function hold(d, medium, input, seconds) { for (let t = 0; t < seconds - 1e-9; t += 0.1) d.thermal(medium, input, 0.1); }
const rowsOf = (secs) => Object.fromEntries(secs.flatMap((s) => s.rows.map((r) => [r.id, r])));
const labels = (secs) => secs.flatMap((s) => [s.title, ...s.rows.map((r) => r.k)]).join(" | ");
const close = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

test("under water: phase current, duty, rpm and thrust per motor from ratesHybrid; no throttle, no momentum theory, no fans", () => {
  const d = make();
  hold(d, "air", 0.65, 20);
  // full stick early in a swim: 30 N a motor at 0.3 m/s inflow (W19: her props give at most 32.9 N
  // there; it was 1.6 m/s, where they now give none)
  const input = { thrust: 30, speed: 0.3, depth: 8 };
  hold(d, "water", input, 30);
  assert.equal(d.hMedium, "water");
  const direct = ratesHybrid(d.y, "water", d.hInput, d.cfg);
  const secs = diveTelemetry(d), R = rowsOf(secs), L = labels(secs);
  for (const k of ["phase_current_A", "duty", "rpm", "thrust_N", "torque_Nm", "cavitation_number", "motor_heat_W", "esc_heat_W", "battery_heat_W",
    "motor_rejection_W", "sink_rejection_W", "battery_rejection_W", "esc_to_sink_W", "motor_h_W_m2K", "sink_h_W_m2K", "battery_current_A", "terminal_power_W", "fin_efficiency", "motor_surface_C"]) {
    assert.ok(R[k], `row ${k}`);
    assert.ok(close(R[k].n, direct[k]), `${k}: ${R[k].n} vs ratesHybrid ${direct[k]}`);
  }
  assert.ok(close(R.thrust_N.n, 30));
  // the correlation that won, and its Re and Pr, from the model's own function at the same state
  const m = motorConvectionWater(direct.rpm, 30, direct.motor_surface_C, d.cfg.sea, d.P.system, d.P.motor);
  assert.ok(close(m.h, direct.motor_h_W_m2K, 1e-6), "the recomputed motor h is the one ratesHybrid used");
  assert.equal(m.mechanism, "rotation");
  assert.match(R.motor_h_W_m2K.u, /Becker/);
  assert.ok(close(R.motor_Re.n, m.Re_rotational));
  assert.ok(close(R.motor_Pr.n, seawater(d.cfg.sea.sea_temp, d.cfg.sea.salinity).Pr));
  const s = sinkConvectionWater(d.y[3], 0.3, d.cfg.sea, d.P.system, d.P.heatsink);
  assert.ok(close(s.h, direct.sink_h_W_m2K));
  assert.ok(close(R.sink_Re.n, s.Re_L));
  assert.match(R.sink_h_W_m2K.u, /flat plate, laminar/);
  assert.ok(close(R.sea_temp.n, 33));
  assert.match(L, /Motor → sea/);
  assert.ok(close(R.seal_resistance.n, d.cfg.R_seal));
  assert.match(L, /Battery → sea via hull/);
  for (const gone of [/Throttle/, /momentum/, /Fan/, /Channel Reynolds/, /→ air/]) assert.doesNotMatch(L, gone);
});

test("in the air, no fans (sealed): natural-convection sinks, no fan rows, no net buoyancy, a heading that says ballast", () => {
  const d = make();
  hold(d, "air", 0.7, 10);
  const direct = ratesHybrid(d.y, "air", 0.7, d.cfg);
  const secs = diveTelemetry(d), R = rowsOf(secs), L = labels(secs);
  assert.ok(close(R.throttle.n, 0.7));
  assert.ok(close(R.motor_rejection_W.n, direct.motor_rejection_W));
  assert.equal(R.sink_h_natural.n, d.P.heatsink.h_natural);
  assert.match(L, /Heat sinks in air \(no fans\)/);
  assert.match(L, /Motor → air \(Re [\d,]+\)/);
  for (const gone of [/Fan speed/, /Fan power/, /Air mass flow/, /Net buoyancy/, /Water · air/, /Sea-side/]) assert.doesNotMatch(L, gone);
  assert.match(R.score.k, /no fans/);
  assert.equal(liveGrade(d).cooling, null);
  const notes = diveBalanceNotes(d).join(" ");
  assert.doesNotMatch(notes, /Fans at/);
  assert.match(notes, /natural convection only/);
});

test("the IP68-fans kit in the air keeps its fan rows and its cooling points", () => {
  const d = make("fans");
  hold(d, "air", 0.7, 10);
  const L = labels(diveTelemetry(d));
  assert.match(L, /Fan speed/);
  assert.match(L, /Channel Reynolds/);
  assert.notEqual(liveGrade(d).cooling, null);
  assert.match(diveBalanceNotes(d).join(" "), /Fans at/);
});

test("after a wet exit: film, latent heat and wet-bulb from the model; gone once dry", () => {
  const d = make();
  hold(d, "air", 0.65, 5);
  // (W19: 20 N a motor at 0.5 m/s, inside the 26.0 N her props give there; at the old 1 m/s, 4.5 N)
  hold(d, "water", { thrust: 20, speed: 0.5, depth: 5 }, 10);
  hold(d, "air", 0.7, 0.5);
  assert.ok(d.y[8] > 0 && d.y[9] > 0, "fresh film after the exit");
  const direct = ratesHybrid(d.y, "air", 0.7, d.cfg);
  const R = rowsOf(diveTelemetry(d));
  const n = d.P.system;
  assert.ok(close(R.latent_W.n, n.n_motors * direct.motor_latent_W + n.n_heatsinks * direct.sink_latent_W));
  assert.ok(R.latent_W.n > 0);
  assert.ok(close(R.film_motor_g.n, d.y[8] * 1000));
  assert.ok(close(R.wet_bulb.n, wetBulb(d.cfg.sea, d.P.system)));
  assert.match(diveBalanceNotes(d).join(" "), /latent heat/);
  hold(d, "air", 0.7, 900);
  assert.equal(d.y[8], 0);
  assert.equal(d.y[9], 0);
  assert.equal(rowsOf(diveTelemetry(d)).latent_W, undefined);
});

test("floating at the surface: motors stopped in the air, sinks in the sea", () => {
  const d = make();
  hold(d, "air", 0.65, 5);
  hold(d, "surface", null, 5);
  const direct = ratesHybrid(d.y, "surface", null, d.cfg);
  const secs = diveTelemetry(d), R = rowsOf(secs), L = labels(secs);
  assert.equal(R.rpm.v, "stopped");
  assert.ok(close(R.sink_h_W_m2K.n, direct.sink_h_W_m2K));
  assert.match(R.sink_h_W_m2K.u, /natural, Bar-Cohen/);
  assert.match(L, /Sink → sea/);
  assert.match(L, /Net buoyancy/);
  assert.match(diveBalanceNotes(d).join(" "), /Floating/);
});

test("the text follows the rates' own medium (no stale frame after a change of medium)", () => {
  const d = make();
  hold(d, "air", 0.65, 5);
  d.medium = "surface";            // the drone has moved, the thermal model has not stepped there yet
  assert.equal(d.lastRates.medium, "air");
  assert.match(labels(diveTelemetry(d)), /Propulsion \(per rotor\)/);
  assert.doesNotMatch(diveBalanceNotes(d).join(" "), /Floating/);
  hold(d, "air", MOTORS_STOPPED, 1);
  assert.doesNotMatch(labels(diveTelemetry(d)), /momentum/);
});
