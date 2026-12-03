// 3D hangar rules (src/sim/assembly.js): order, fit rules, auto-fill,
// and that every number the build panel shows is the model's own.

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSheet, buildSteps, hoverFacts, fits, autoFill, CORNERS } from "../src/sim/assembly.js";
import { makeParams } from "../src/physics/params.js";
import { rates, initialState, CONTROLLERS } from "../src/physics/thermal.js";
import { hoverThrottle } from "../src/physics/flight.js";

test("build order starts with the motors and ends with the delivery box", () => {
  assert.deepEqual(buildSteps().map((s) => s.id), ["motor", "prop", "battery", "esc", "sink", "fan", "pod"]);
});

test("the facts in the build panel are the thermal model's numbers at hover", () => {
  const P = makeParams({ system: { payload_mass: 2.0 } });
  const r = rates(initialState(P, 25), hoverThrottle(P), CONTROLLERS.Continuous, P, {});
  const f = hoverFacts(P);
  assert.equal(f.motorHeat, r.motor_heat_W);
  assert.equal(f.escHeat, r.esc_heat_W);
  assert.equal(f.batteryHeat, r.battery_heat_W);
  assert.equal(f.current, r.battery_current_A);
  const steps = buildSteps(P);
  assert.match(steps[0].heat, new RegExp(`${(Math.round(r.motor_heat_W * 10) / 10).toFixed(1)} W`));
  assert.match(steps[3].heat, new RegExp(`${(Math.round(r.esc_heat_W * 10) / 10).toFixed(1)} W`));
  assert.match(steps[2].heat, new RegExp(`${(Math.round(r.battery_heat_W * 10) / 10).toFixed(1)} W`));
});

test("a part only fits its own kind of spot; props must match the motor's spin", () => {
  const prop = buildSteps()[1];
  for (const sl of prop.slots) {
    assert.equal(fits({ type: "prop", dir: sl.dir }, sl), true);
    assert.equal(fits({ type: "prop", dir: sl.dir === "CW" ? "CCW" : "CW" }, sl), false);
    assert.equal(fits({ type: "motor" }, sl), false);
  }
  // diagonal pairs share a direction (torques cancel)
  assert.equal(CORNERS[0].dir, CORNERS[2].dir); assert.equal(CORNERS[1].dir, CORNERS[3].dir); assert.notEqual(CORNERS[0].dir, CORNERS[1].dir);
});

test("auto-fill: identical parts fit themselves after the first; props only after one of each direction", () => {
  const [motor, prop, battery] = buildSteps();
  assert.deepEqual(autoFill(motor, {}), []);
  assert.equal(autoFill(motor, { [motor.slots[0].id]: true }).length, 3);
  const cw = prop.slots.find((s) => s.dir === "CW"), ccw = prop.slots.find((s) => s.dir === "CCW");
  assert.deepEqual(autoFill(prop, { [cw.id]: true }), []);
  assert.equal(autoFill(prop, { [cw.id]: true, [ccw.id]: true }).length, 2);
  assert.deepEqual(autoFill(battery, { battery: true }), []);
});

test("build sheet: the parts add up to the model's take-off mass; the stats come from the model", async () => {
  const { makeParams, aircraftMass } = await import("../src/physics/params.js");
  const P = makeParams({ system: { payload_mass: 2.0 } });
  const sheet = buildSheet(P);
  assert.ok(Math.abs(sheet.total - aircraftMass(P)) < 1e-9, `${sheet.total} vs ${aircraftMass(P)}`);
  const f = hoverFacts(P);
  assert.ok(Math.abs(sheet.heat - 4 * (f.motorHeat + f.escHeat) - f.batteryHeat) < 1e-9);
  for (const st of sheet.steps) {
    assert.equal(st.stats.length, 3, `${st.id}: three numbers`);
    assert.ok(st.short.split(" ").length <= 14, `${st.id}: one short sentence`);
  }
  assert.equal(sheet.steps[0].stats[1][0], `${(Math.round(f.motorHeat * 10) / 10).toFixed(1)} W`);
});
