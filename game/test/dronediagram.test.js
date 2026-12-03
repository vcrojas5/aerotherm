// The HUD's drone diagram and fan labels (src/ui/droneDiagram.js): the
// colours follow each part's own limit, the state word follows the HUD's
// warning thresholds, and every claim the fan controls make (what each
// setting does, what it costs, and that the fans cool the ESCs only) is
// checked against the thermal model itself.

import { test } from "node:test";
import assert from "node:assert/strict";
import { makeParams } from "../src/physics/params.js";
import { rates, CONTROLLERS, fanSpeed } from "../src/physics/thermal.js";
import { tempToCss } from "../src/render/thermalColor.js";
import { heatFraction, heatColor, stateFor, partsByMargin, fanModes, fanWatts, MARGIN_SPAN } from "../src/ui/droneDiagram.js";

const P = makeParams();

test("each part is coloured by its margin to ITS OWN limit, read from the parameters", () => {
  assert.deepEqual([P.battery.temp_limit, P.esc.temp_limit, P.motor.temp_limit], [55, 85, 80]);
  // the same 30 °C reads very differently on the battery (25 °C left) and a motor (50 °C left)
  assert.ok(heatFraction(30, P.battery.temp_limit) > heatFraction(30, P.motor.temp_limit));
  assert.equal(heatFraction(80, 80), 1, "at the limit: the hot end");
  assert.equal(heatFraction(80 - MARGIN_SPAN, 80), 0, "a full span below: the cold end");
  assert.equal(heatFraction(95, 80), 1, "clamped past the limit");
  assert.equal(heatColor(80, 80), tempToCss(100), "the game's own inferno scale");
  assert.notEqual(heatColor(0, 80), tempToCss(0), "never pure black (it must show on the dark panel)");
  // same margin, same colour, whatever the part
  assert.equal(heatColor(45, 55), heatColor(75, 85));
});

test("the state word follows the HUD's thresholds: OK, Warm under 10 °C, Hot under 5, Critical under 3", () => {
  assert.equal(stateFor(10).word, "OK");
  assert.equal(stateFor(9.9).word, "Warm");
  assert.equal(stateFor(5).word, "Warm");
  assert.equal(stateFor(4.9).word, "Hot");
  assert.equal(stateFor(3).word, "Hot");
  assert.equal(stateFor(2.9).word, "Critical");
  assert.equal(stateFor(-1).word, "Critical");
});

test("the part named on the diagram is the one closest to its own limit, not the hottest", () => {
  // temps: battery, ESC, motor, sink. The battery at 47 °C is closer to 55 than the ESC at 70 is to 85
  const [first] = partsByMargin([47, 70, 60, 50], P);
  assert.equal(first.key, "battery");
  assert.equal(first.margin, 8);
  assert.deepEqual(partsByMargin([30, 81, 70, 75], P).map((x) => x.key), ["esc", "motor", "battery"]);
});

test("fan settings: what each does and what it costs are the model's controllers and fan law", () => {
  const M = fanModes(P);
  const coolingW = (ctl, tEsc) => rates([40, tEsc, 50, tEsc - 5, 0, 0, 0, 0], 0.6, ctl, P).cooling_power_W;
  assert.equal(M.Passive.max, 0);
  assert.equal(coolingW(CONTROLLERS.Passive, 84), 0);
  // Max: full speed at any temperature
  assert.ok(Math.abs(M.Continuous.max - coolingW(CONTROLLERS.Continuous, 30)) < 1e-12);
  assert.equal(M.Continuous.cost, "1.9 W");
  // Auto: nothing below 55 °C, then up to half speed (1/8 of Max's power) at 80 °C and above
  assert.equal(coolingW(CONTROLLERS.Optimized, 54.9), 0);
  assert.ok(Math.abs(M.Optimized.max - coolingW(CONTROLLERS.Optimized, 84)) < 1e-12);
  assert.ok(Math.abs(M.Continuous.max / M.Optimized.max - 8) < 1e-9, "Max costs 8x Auto's most");
  assert.equal(M.Optimized.cost, "≤ 0.23 W");
  assert.match(M.Optimized.what, /55 °C.*50 %/);
  // Ramp (Victoria's adaptive controller): from 45 °C, full at 70 °C
  assert.equal(fanSpeed(45, CONTROLLERS.Adaptive), 0);
  assert.equal(fanSpeed(70, CONTROLLERS.Adaptive), 1);
  assert.match(M.Adaptive.what, /45 °C.*70 °C/);
  assert.ok(Math.abs(M.Adaptive.max - fanWatts(P, 1)) < 1e-12);
  // a few watts against hundreds to fly
  const fly = rates([40, 60, 50, 55, 0, 0, 0, 0], 0.6, CONTROLLERS.Continuous, P);
  assert.ok(fly.cooling_power_W / fly.terminal_power_W < 0.005, `${fly.cooling_power_W} W of ${fly.terminal_power_W} W`);
});

test("the fans cool the ESCs only: motor and battery heat rejection don't change with fan speed", () => {
  const y = [45, 78, 70, 72, 0, 0, 0, 0];
  const off = rates(y, 0.62, CONTROLLERS.Passive, P), max = rates(y, 0.62, CONTROLLERS.Continuous, P);
  assert.ok(max.sink_rejection_W > 2 * off.sink_rejection_W, `sink ${off.sink_rejection_W} -> ${max.sink_rejection_W} W`);
  assert.equal(max.motor_rejection_W, off.motor_rejection_W, "motors: not touched by the fans");
  assert.equal(max.battery_rejection_W, off.battery_rejection_W, "battery: not touched by the fans");
  assert.equal(max.motor_heat_W, off.motor_heat_W);
  // (the fans' own few watts even add a little battery I²R heat)
  assert.ok(max.battery_heat_W >= off.battery_heat_W);
});
