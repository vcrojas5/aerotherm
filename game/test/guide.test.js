// Course guidance geometry (src/render/guide.js): bearing, the turn cue
// with its hysteresis, the guide path and the turn arrow.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bearing, turnCue, guidePath, pointAt, turnArc, TURN_ON, TURN_OFF, AROUND_ON, AROUND_OFF } from "../src/render/guide.js";

const deg = (d) => (d * Math.PI) / 180;
const near = (a, b, tol = 1e-9, msg = "") => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);
const O = { x: 0, z: 0 };

test("bearing: yaw 0 faces -z; right is +x; behind is ±180°", () => {
  near(bearing(0, O, { x: 0, z: -10 }), 0, 1e-12, "ahead");
  near(bearing(0, O, { x: 10, z: 0 }), deg(90), 1e-12, "right");
  near(bearing(0, O, { x: -10, z: 0 }), deg(-90), 1e-12, "left");
  near(Math.abs(bearing(0, O, { x: 0, z: 10 })), deg(180), 1e-12, "behind");
  // turning the drone right (yaw grows the other way in flight.js: yaw = +90° faces -x)
  near(bearing(deg(90), O, { x: -10, z: 0 }), 0, 1e-12, "yaw 90° faces -x");
  // the First Delivery corner: through gate 1 heading north, gate 2 one block east
  const b = bearing(0, { x: 0, z: -142 }, { x: 100, z: -140 });
  assert.ok(b > deg(85) && b < deg(95), `gate 2 is to the right: ${(b * 180) / Math.PI}°`);
});

test("turn cue: thresholds and hysteresis (no flicker at the edge)", () => {
  assert.equal(turnCue(deg(TURN_ON - 1)), null);
  assert.equal(turnCue(deg(TURN_ON + 1)), "right");
  assert.equal(turnCue(deg(-(TURN_ON + 1))), "left");
  // once showing, it stays until the bearing drops under TURN_OFF
  assert.equal(turnCue(deg(TURN_OFF + 1), "right"), "right");
  assert.equal(turnCue(deg(TURN_OFF - 1), "right"), null);
  // and a cue that is off needs TURN_ON again
  assert.equal(turnCue(deg(TURN_OFF + 1), null), null);
  // behind: "around", kept down to AROUND_OFF, then back to a side cue
  assert.equal(turnCue(deg(AROUND_ON + 1)), "around");
  assert.equal(turnCue(deg(-(AROUND_ON + 1))), "around");
  assert.equal(turnCue(deg(AROUND_OFF + 1), "around"), "around");
  assert.equal(turnCue(deg(AROUND_OFF - 1), "around"), "right");
  assert.equal(turnCue(deg(AROUND_ON - 1), "right"), "right", "not around until AROUND_ON");
  // swinging through dead astern does not flip left/right: it is "around" both sides
  assert.equal(turnCue(deg(179), "around"), "around");
  assert.equal(turnCue(deg(-179), "around"), "around");
});

test("guide path: starts at the drone along its heading, ends at the gate along its direction", () => {
  const from = { x: 0, y: 17, z: -142 }, end = { x: 65, y: 19, z: -140 }, n = { x: 1, z: 0 };
  const p = guidePath(from, 0, end, n);
  near(p.pts[0].x, from.x); near(p.pts[0].z, from.z);
  near(p.pts.at(-1).x, end.x); near(p.pts.at(-1).y, end.y); near(p.pts.at(-1).z, end.z);
  assert.ok(p.tan[0].z < -0.99, "leaves along the heading (-z)");
  assert.ok(p.tan.at(-1).x > 0.99, "arrives along the gate normal (+x)");
  // arc length grows monotonically and is at least the straight distance
  for (let i = 1; i < p.len.length; i++) assert.ok(p.len[i] >= p.len[i - 1]);
  assert.ok(p.total >= Math.hypot(65, 2, 2) - 1e-9 && p.total < 100, `length ${p.total}`);
  // the bend stays tight: never more than 12 m past the drone along the old heading
  assert.ok(Math.min(...p.pts.map((q) => q.z)) > -142 - 12, "does not overshoot far up the avenue");
  // tangents are unit vectors
  for (const t of p.tan) near(Math.hypot(t.x, t.y, t.z), 1, 1e-9);
});

test("guide path: a gate straight ahead gives a straight path", () => {
  const p = guidePath({ x: 0, y: 20, z: 0 }, 0, { x: 0, y: 20, z: -200 }, { x: 0, z: -1 });
  for (const q of p.pts) near(q.x, 0, 1e-9);
  near(p.total, 200, 1e-6);
});

test("guide path: degenerate (drone on the end point) stays finite", () => {
  const p = guidePath({ x: 5, y: 10, z: 5 }, 1, { x: 5, y: 10, z: 5 }, { x: 0, z: 1 });
  for (const q of p.pts) assert.ok(Number.isFinite(q.x + q.y + q.z));
  for (const t of p.tan) assert.ok(Number.isFinite(t.x + t.y + t.z));
  const a = pointAt(p, 3);
  assert.ok(Number.isFinite(a.pos.x + a.tan.x));
});

test("pointAt: interpolates by arc length and clamps to the ends", () => {
  const p = guidePath({ x: 0, y: 0, z: 0 }, 0, { x: 0, y: 0, z: -100 }, { x: 0, z: -1 });
  near(pointAt(p, 37.5).pos.z, -37.5, 1e-6);
  near(pointAt(p, -5).pos.z, 0, 1e-9);
  near(pointAt(p, 1e6).pos.z, -100, 1e-9);
  near(pointAt(p, 50).tan.z, -1, 1e-9);
});

test("turn arc: in front of the drone, sweeping toward the bearing, at most 60°", () => {
  const from = { x: 0, y: 10, z: 0 };
  const a0 = turnArc(from, 0, deg(90), 0), a1 = turnArc(from, 0, deg(90), 1);
  assert.ok(a0.pos.z < -6.9 && Math.abs(a0.pos.x) < 1, "starts just right of the nose");
  near(Math.atan2(a1.pos.x, -a1.pos.z), deg(60), 1e-9, "ends at the 60° cap");
  assert.ok(a1.tan.x > 0.4 && a1.tan.z > 0, "points round to the right");
  const l1 = turnArc(from, 0, deg(-45), 1);
  near(Math.atan2(l1.pos.x, -l1.pos.z), deg(-45), 1e-9, "left, up to the bearing");
  for (const u of [0, 0.3, 0.7, 1]) { const q = turnArc(from, 0.7, deg(120), u); near(Math.hypot(q.pos.x, q.pos.z), 7, 1e-9); near(Math.hypot(q.tan.x, q.tan.z), 1, 1e-9); near(q.pos.y, 10); }
});
