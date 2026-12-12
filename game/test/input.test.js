// Gamepad mapping and keyboard ramp, with a mocked navigator.getGamepads.

import { test } from "node:test";
import assert from "node:assert/strict";

// minimal browser globals for src/ui/input.js
const listeners = {};
globalThis.window ??= { addEventListener: (t, f) => { (listeners[t] ??= []).push(f); } };
let pads = [];
Object.defineProperty(globalThis, "navigator", { value: { getGamepads: () => pads }, configurable: true });
globalThis.HTMLInputElement ??= class {};

const { Input, RAMP, DEADZONE, radialDeadzone, padSticks } = await import("../src/ui/input.js");
const pad = (axes) => ({ connected: true, axes });
const settle = (inp) => { let v; for (let i = 0; i < 60; i++) v = inp.update(1 / 60); return v; };
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);

test("standard mapping: left stick flies, right stick turns and climbs (y axes point down)", () => {
  const inp = new Input(window);
  pads = [pad([0, -1, 0, 0])]; near(settle(inp).forward, 1);           // left stick up = forward
  pads = [pad([0, 1, 0, 0])]; near(settle(inp).forward, -1);           // down = back
  pads = [pad([1, 0, 0, 0])]; near(settle(inp).right, 1);              // right = slide right
  pads = [pad([0, 0, 1, 0])]; near(settle(inp).yaw, -1);               // right stick right = turn right (+yaw is left)
  pads = [pad([0, 0, -1, 0])]; near(settle(inp).yaw, 1);
  pads = [pad([0, 0, 0, -1])]; near(settle(inp).climb, 1);             // right stick up = climb
  pads = [pad([0, 0, 0, 1])]; near(settle(inp).climb, -1);
  pads = [];
});

test("radial dead zone: rest noise reads zero, diagonals keep their direction, full tilt reaches 1", () => {
  assert.deepEqual(radialDeadzone(0.1, 0.08), [0, 0]);                 // |v| = 0.128 < 0.15
  const [x, y] = radialDeadzone(0.6, 0.6);
  near(Math.atan2(y, x), Math.PI / 4);                                  // not snapped to an axis
  // an axial dead zone would zero this small diagonal-ish tilt's x; radial keeps it
  const [sx] = radialDeadzone(0.12, 0.5);
  assert.ok(sx > 0.05, `x kept: ${sx}`);
  near(Math.hypot(...radialDeadzone(1, 0)), 1);
  near(Math.hypot(...radialDeadzone(0.7071, 0.7071)), 1, 1e-4);
  // continuous at the edge: just outside the dead zone the output is ~0
  assert.ok(Math.hypot(...radialDeadzone(DEADZONE + 1e-6, 0)) < 1e-5);
  // a stick that reports a corner beyond the unit circle is clamped to 1
  assert.ok(Math.hypot(...radialDeadzone(1, 1)) <= 1 + 1e-12);
  assert.deepEqual(padSticks([0.05, -0.05, 0.1, 0.1]), { forward: -0, right: 0, yaw: -0, climb: -0 });
});

test("stick values ramp like keys (full in 0.18 s) and a centred pad leaves the keyboard in charge", () => {
  const inp = new Input(window);
  pads = [pad([0, -1, 0, 0])];
  const v1 = inp.update(1 / 60).forward;
  near(v1, RAMP / 60);                                                  // first frame: one ramp step
  pads = [pad([0, 0, 0, 0])];
  inp.reset();
  for (const f of listeners.keydown) f({ code: "KeyW", repeat: false, target: {}, preventDefault() {} });
  near(settle(inp).forward, 1, 1e-9);                                   // keyboard W with an idle pad
  pads = [];
});

test("a disconnected pad is ignored", () => {
  const inp = new Input(window);
  pads = [{ connected: false, axes: [1, 1, 1, 1] }, null];
  assert.deepEqual(settle(inp), { forward: 0, right: 0, yaw: 0, climb: 0, boost: false });
  pads = [];
});

test("mouse turns use only horizontal motion and clear on reset, drag, exit or keyboard steering", () => {
  const inp = new Input(window), canvas = new EventTarget();
  let flying = false;
  inp.bindMouse(canvas, () => flying);
  const move = (movementX, buttons = 0) =>
    canvas.dispatchEvent(Object.assign(new Event("mousemove"), { movementX, movementY: 100, buttons }));
  const neutral = { yaw: 0, right: 0, climb: 0, forward: 0 };
  const step = () => inp.withMouse(neutral, 1 / 60);
  move(30);
  assert.deepEqual(step(), neutral);
  flying = true;
  move(0);
  assert.deepEqual(step(), neutral);
  move(-40);
  assert.deepEqual(step(), { ...neutral, yaw: 1 });
  move(40);
  assert.deepEqual(step(), { ...neutral, yaw: -1 });
  move(-40, 1);
  assert.deepEqual(step(), neutral);
  for (const cancel of [() => inp.reset(), () => canvas.dispatchEvent(new Event("mouseleave")),
    () => canvas.dispatchEvent(new Event("mousedown")), () => inp.withMouse({ ...neutral, yaw: -1 }, 1 / 60)]) {
    move(50);
    cancel();
    assert.deepEqual(step(), neutral);
  }
  for (const rate of [1, 2, 5, 10]) {
    move(20);
    const dt = 1 / (60 * rate);
    let sum = 0;
    for (let i = 0; i < 60 * rate; i++) sum += inp.withMouse(neutral, dt).yaw * dt;
    near(sum, -0.05);
  }
});
