// Coaching for the fans and the wind (src/ui/coach.js): which line the
// HUD's action prompt shows in which situation, that the keys it names
// are the ones that help, and that it never claims the wind cools.

import { test } from "node:test";
import assert from "node:assert/strict";
import { coach, windAt, windWord } from "../src/ui/coach.js";
import { DroneSim } from "../src/sim/droneSim.js";
import { makeParams } from "../src/physics/params.js";
import { DT } from "../src/sim/session.js";

// a drone flying (yaw 0 = nose north, -z) at ground velocity v in wind w
const drone = ({ v = { x: 0, z: 0 }, w = null, yaw = 0 } = {}) => ({ windNow: w && { ...w, y: 0 }, flight: { yaw, vel: { x: v.x, y: 0, z: v.z } } });
const base = { wind: null, escMargin: 20, escSoon: Infinity, fan: 0, fansWork: true, strategy: "Passive", charge: false, firstFlight: false };
const say = (o) => coach({ ...base, ...o });

test("windAt: null in calm air; head/tail along the track, the arrow relative to the nose", () => {
  assert.equal(windAt(drone()), null);
  // flying north at 10 m/s (ground) into a 6 m/s wind blowing south
  const head = windAt(drone({ v: { x: 0, z: -10 }, w: { x: 0, z: 6 } }));
  assert.equal(head.along, -6); assert.equal(head.ground, 10); assert.equal(head.air, 16);
  assert.ok(Math.abs(Math.abs(head.rel) - Math.PI) < 1e-9); assert.equal(windWord(head.rel), "headwind");
  // the same wind from behind
  const tail = windAt(drone({ v: { x: 0, z: 10 }, w: { x: 0, z: 6 }, yaw: Math.PI }));
  assert.equal(tail.along, 6); assert.ok(Math.abs(tail.rel) < 1e-9); assert.equal(windWord(tail.rel), "tailwind");
  // from the left (blowing east, +x) across a nose pointing north: the arrow points right (+90 deg)
  const cross = windAt(drone({ v: { x: 0, z: -16 }, w: { x: 5, z: 0 } }));
  assert.ok(Math.abs(cross.rel - Math.PI / 2) < 1e-9); assert.equal(windWord(cross.rel), "crosswind");
  assert.ok(Math.abs(cross.along) < 1e-9 && Math.abs(cross.cross - 5) < 1e-9);
  // hovering: "along" is measured along the nose
  assert.equal(windAt(drone({ w: { x: 0, z: 4 } })).along, -4);
});

test("nothing to say in calm air with cool ESCs, or with the fans already working", () => {
  assert.equal(say({}), null);
  assert.equal(say({ escMargin: 9, escSoon: 60, fan: 0.4, strategy: "Optimized" }), null);
});

test("ESCs heating with the fans idle: name the key that helps (Auto on a cooling charge, else Max)", () => {
  const c = say({ escMargin: 10, escSoon: 90 });
  assert.equal(c.id, "esc-heating"); assert.equal(c.level, "warn");
  assert.match(c.act, /<kbd>3<\/kbd>Max/);
  assert.match(say({ escMargin: 10, escSoon: 90, charge: true }).act, /<kbd>2<\/kbd>Auto/);
  // Auto selected but idle below 55 deg C counts as idle too
  assert.equal(say({ escMargin: 10, escSoon: 90, strategy: "Optimized", fan: 0 }).id, "esc-heating");
  // not yet: far from the limit, or the forecast says it won't get there soon
  assert.equal(say({ escMargin: 13, escSoon: 30 }), null);
  assert.equal(say({ escMargin: 10, escSoon: 200 }), null);
  // fans that can't run (broken, no charge left): no fan advice at all
  assert.equal(say({ escMargin: 10, escSoon: 30, fansWork: false }), null);
});

test("headwind: keep full speed (and turn the fans on when the ESCs are warm); never 'the wind cools'", () => {
  const w = windAt(drone({ v: { x: 0, z: -10 }, w: { x: 0, z: 6 } }));
  const c = say({ wind: w });
  assert.equal(c.id, "headwind"); assert.equal(c.level, "tip");
  assert.equal(c.act, "Keep full speed");
  assert.match(c.why, /more heat per block/);
  assert.equal(c.tmp, "6 m/s wind");
  assert.match(say({ wind: w, escMargin: 11 }).act, /Keep full speed · fans <kbd>3<\/kbd>Max/);
  // a gentle headwind that barely slows you (air/ground < 1.25) is not worth a line
  assert.equal(say({ wind: windAt(drone({ v: { x: 0, z: -14 }, w: { x: 0, z: 2.5 } })) }), null);
  // hovering into it: no "keep full speed" (you aren't flying a leg)
  assert.equal(say({ wind: windAt(drone({ w: { x: 0, z: 6 } })) }), null);
  // ESCs heating outranks the headwind tip, and says why
  const both = say({ wind: w, escMargin: 10, escSoon: 60 });
  assert.equal(both.id, "esc-heating"); assert.match(both.why, /Headwind/);
  // honesty: no line ever says the wind cools anything
  for (const o of [{ wind: w }, { wind: w, escMargin: 10, escSoon: 60 }, { wind: w, escMargin: 11 }, { wind: windAt(drone({ v: { x: 0, z: 10 }, w: { x: 0, z: 6 }, yaw: Math.PI })), charge: true, strategy: "Continuous", escMargin: 7 }, { wind: w, firstFlight: true }]) {
    const c2 = say(o); if (c2) assert.doesNotMatch(`${c2.head} ${c2.act} ${c2.why}`, /wind (cools|cooling)|cool(s|ed|ing)? by the wind|breeze cools/i);
  }
});

test("Max on a cooling charge: back to Auto with a tailwind, or once the ESCs have cooled", () => {
  const tail = windAt(drone({ v: { x: 0, z: 18 }, w: { x: 0, z: 6 }, yaw: Math.PI }));
  const c = say({ wind: tail, charge: true, strategy: "Continuous", escMargin: 7 });
  assert.equal(c.id, "tailwind-auto"); assert.equal(c.head, "Tailwind");
  assert.match(c.act, /<kbd>2<\/kbd>Auto saves charge/);
  // without the tailwind, only once the ESCs are well clear (10 deg C)
  assert.equal(say({ charge: true, strategy: "Continuous", escMargin: 7 }), null);
  assert.equal(say({ charge: true, strategy: "Continuous", escMargin: 10 }).id, "max-not-needed");
  assert.equal(say({ charge: true, strategy: "Continuous", escMargin: 10 }).head, "Max not needed");
  // still hot: keep Max
  assert.equal(say({ wind: tail, charge: true, strategy: "Continuous", escMargin: 5 }), null);
  // no charge to save (a level without one, or Auto already): nothing
  assert.equal(say({ wind: tail, strategy: "Continuous", escMargin: 12 }), null);
  assert.equal(say({ wind: tail, charge: true, strategy: "Optimized", fan: 0.3, escMargin: 12 }), null);
});

test("first lift-off on a windy level: tell the player the wind pushes and how to hold position", () => {
  const w = windAt(drone({ w: { x: 4, z: 1 } }));
  const c = say({ wind: w, firstFlight: true });
  assert.equal(c.id, "wind-intro"); assert.match(c.act, /pushes you/); assert.match(c.why, /Let go of the sticks/);
  assert.equal(say({ wind: w, firstFlight: false }), null);
  assert.equal(say({ wind: null, firstFlight: true }), null, "calm levels: no wind line");
});

test("the coach reads a real DroneSim in a real wind (no NaN, the same numbers the flight used)", () => {
  const wind = () => ({ x: 0, y: 0, z: 6 });
  const d = new DroneSim({ params: makeParams({ system: { payload_mass: 2.1 } }), ambient: 30, wind, start: { x: 0, y: 0, z: 0, yaw: 0 } });
  for (let i = 0; i < 60 * 15; i++) d.step({ climb: d.flight.pos.y < 20 ? 1 : 0, forward: i > 240 ? 1 : 0 }, DT);
  const w = windAt(d);
  assert.ok(Math.abs(w.ground - 10) < 0.05 && Math.abs(w.air - 16) < 0.05 && Math.abs(w.along + 6) < 0.05, JSON.stringify(w));
  assert.equal(say({ wind: w }).id, "headwind");
});
