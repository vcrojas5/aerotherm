// The water level's entry and knocks: a hard entry is the water, not a
// building; settling on rock or sand is not a knock; walls under water
// are the ruins or the rock; and the hybrid drone's HUD forecast (early
// stop once settled, a slice a frame) agrees with the full fixed-step run.

import { test } from "node:test";
import assert from "node:assert/strict";
import { missionById } from "../src/sim/missions.js";
import { Session } from "../src/sim/session.js";
import { STATUS } from "../src/sim/droneSim.js";
import { HybridDroneSim } from "../src/sim/hybridDrone.js";
import { DIVE } from "../src/locations/atlantis.js";
import { stepHybrid } from "../src/physics/aquatic.js";
import { MOTORS_STOPPED } from "../src/physics/thermal.js";
import { makeParams } from "../src/physics/params.js";
import { bumpCard, FORECAST_SLICE } from "../src/ui/hud.js";

const M = missionById("deep-dive");

// a drone already swimming at (x, y, z), heading yaw (forward is -sin, -cos)
function swimmer(s, x, y, z, yaw) {
  const p = s.player, f = p.flight;
  f.pos = { x, y, z }; f.vel = { x: 0, y: 0, z: 0 }; f.yaw = yaw; f.airborne = true;
  p.status = STATUS.FLYING; p.mode = "water"; p.motorsWereOn = true;
  return p;
}

test("a hard entry is the water: one knock, the splash card, and no building card", () => {
  const s = new Session(M);
  const p = s.player, f = p.flight;
  f.pos = { x: DIVE.x, y: 6, z: DIVE.z }; f.airborne = true; p.status = STATUS.FLYING;
  const events = [];
  for (let i = 0; i < 600 && p.entries.length === 0; i++) { s.step({ climb: -1 }); events.push(...s.events.splice(0)); }
  assert.ok(p.entries[0].hard, `${p.entries[0].speed} m/s`);
  assert.equal(p.bumps, 1, "the slam still costs one knock (−25)");
  const bumps = events.filter((e) => e.type === "bump");
  assert.equal(bumps.length, 1);
  assert.equal(bumps[0].what, "water");
  assert.ok(events.some((e) => e.type === "splash" && e.hard));
  // the slow entry: no knock at all
  const s2 = new Session(M);
  const p2 = s2.player, f2 = p2.flight;
  f2.pos = { x: DIVE.x, y: 1, z: DIVE.z }; f2.airborne = true; p2.status = STATUS.FLYING;
  for (let i = 0; i < 1200 && p2.entries.length === 0; i++) { s2.step({ climb: -0.25 }); s2.events.splice(0); }
  assert.ok(p2.entries.length === 1 && !p2.entries[0].hard, `${p2.entries[0]?.speed} m/s`);
  assert.equal(p2.bumps, 0);
});

test("the cards: water has none of its own (the splash says it), rock, ruins, the boat, buildings", () => {
  assert.match(bumpCard({ what: "rock", under: true })[0], /^Hit the rock$/);
  assert.match(bumpCard({ what: "temple", under: true })[0], /^Hit the ruins$/);
  assert.doesNotMatch(bumpCard({ what: "temple", under: true }).join(" "), /rooftop|building/i);
  assert.match(bumpCard({ what: "boat", under: true })[0], /boat/);
  assert.match(bumpCard({ what: "boat", under: false })[0], /boat/);
  // every other level: unchanged
  assert.deepEqual(bumpCard({ count: 1 }), ["Hit a building", "−25 points. Climb above the rooftops or go around."]);
  assert.deepEqual(bumpCard({ what: "building", under: false }), ["Hit a building", "−25 points. Climb above the rooftops or go around."]);
});

test("settling on the seabed is not a knock", () => {
  const s = new Session(M);
  const W = s.world, L = W.sea.level;
  // open sand, a few metres deep, clear of rock and ruins
  let spot = null;
  for (let r = 0; r < 300 && !spot; r += 5) for (let a = 0; a < 6.28 && !spot; a += 0.3) {
    const x = DIVE.x + Math.cos(a) * r, z = DIVE.z + Math.sin(a) * r, fl = W.floorAt(x, z);
    const flat = [[2, 0], [-2, 0], [0, 2], [0, -2]].every(([dx, dz]) => Math.abs(W.floorAt(x + dx, z + dz) - fl) < 0.4);   // (level sand, off the island's cliff)
    if (fl < L - 6 && flat && !W.solidAt(x, fl + 2, z, 1.5) && !W.solidAt(x, fl + 4, z, 1.5)) spot = { x, z, fl };
  }
  assert.ok(spot);
  const p = swimmer(s, spot.x, spot.fl + 1.2, spot.z, 0);
  p.setBallast("flood"); p.fill = 1;
  p.flight.vel.y = -1.0;
  for (let i = 0; i < 60 * 8; i++) { s.step({ climb: -1 }); s.events.splice(0); }
  assert.ok(p.flight.pos.y - W.floorAt(p.flight.pos.x, p.flight.pos.z) < 0.05, "it rests on the sand");
  assert.equal(p.bumps, 0);
});

test("rock: a floor or a ceiling met slowly is resting; met fast, or a wall, is a knock (and says rock)", () => {
  const fake = (vertical) => ({ sea: { level: 0 }, collide(prev, f, info) { info.what = "rock"; info.vertical = vertical; if (vertical) f.vel.y = 0; else { f.vel.x = 0; f.vel.z = 0; } return true; } });
  const d = new HybridDroneSim({ refit: "filled" });
  d.mode = "water"; d.levelNow = 0; d.flight.pos = { x: 0, y: -10, z: 0 };
  const prev = { ...d.flight.pos };
  d.flight.vel = { x: 0, y: -0.6, z: 0 }; d.collide(fake(true), prev, 1 / 60);
  assert.equal(d.bumps, 0, "settling onto rock at 0.6 m/s");
  d.sinceContact = 1; d.flight.vel = { x: 0, y: -3, z: 0 }; d.collide(fake(true), prev, 1 / 60);
  assert.equal(d.bumps, 1, "dropping onto rock at 3 m/s");
  d.sinceContact = 1; d.flight.vel = { x: 1, y: 0, z: 0 }; d.collide(fake(false), prev, 1 / 60);
  assert.equal(d.bumps, 2, "a rock wall");
  assert.deepEqual(d.lastHit, { what: "rock", under: true });
});

test("world.collide says what it touched: a wall's kind, rock, a floor or a ceiling", () => {
  const s = new Session(M);
  const W = s.world, R = W.sea.rock;
  // a rock floor: rock under a free 3 x 3 m column, no wall near, no seabed or ruin in it
  const free = (x, y, z) => { for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) for (const dy of [0.2, 0.8, 1.5]) if (R.solidAt(x + dx, y + dy, z + dz) || W.solidAt(x + dx, y + dy, z + dz)) return false; return true; };
  let floor = null;
  for (let x = R.x0 + 3; x < R.x1 - 3 && !floor; x += 2) for (let z = R.z0 + 3; z < R.z1 - 3 && !floor; z += 2) {
    for (let y = R.y0 + 2; y < R.y1 - 3; y += 1) {
      if (R.solidAt(x, y - 0.5, z) && free(x, y, z)) { floor = { x, y, z }; break; }
    }
  }
  const top = R.topBelow(floor.x, floor.z, floor.y + 0.5);
  const prev = { x: floor.x, y: top + 0.3, z: floor.z };
  const f = { pos: { x: floor.x, y: top - 0.2, z: floor.z }, vel: { x: 0, y: -1, z: 0 } };
  const info = {};
  assert.equal(W.collide(prev, f, info), true);
  assert.deepEqual(info, { what: "rock", vertical: true });
  // a ruin's wall, under water, walked into sideways
  const b = W.buildings.find((x) => !x.rot && x.shape !== "pyramid" && !/^boat/.test(x.kind) && x.h < W.sea.level - 3 && x.w > 2 && x.d > 2);
  assert.ok(b, "a ruin");
  const y = b.h - 1.5;
  const prev2 = { x: b.x - b.w / 2 - 1, y, z: b.z }, f2 = { pos: { x: b.x - b.w / 2 + 0.1, y, z: b.z }, vel: { x: 1, y: 0, z: 0 } };
  const info2 = {};
  assert.equal(W.collide(prev2, f2, info2), true);
  assert.equal(info2.what, b.kind);
  assert.equal(info2.vertical, false);
  // without info, the same boolean as before
  const f3 = { pos: { x: b.x - b.w / 2 + 0.1, y, z: b.z }, vel: { x: 1, y: 0, z: 0 } };
  assert.equal(W.collide(prev2, f3), true);
});

// ---------------------------------------------------------------- the forecast

// the full fixed-step forecast (as it was): the reference
function fixedForecast(d, { horizon = 900, dt = 0.5, only = null } = {}) {
  const limits = d.margins().filter((c) => only === null || c.label === only).map((c) => ({ label: c.label, index: c.index, lim: c.limitValue }));
  let st = { ...d.h, y: d.h.y.slice() };
  for (const c of limits) if (st.y[c.index] >= c.lim) return { component: c.label, seconds: 0, limit: c.lim };
  const input = d.hInput ?? MOTORS_STOPPED;
  for (let k = 1; k * dt <= horizon + 1e-9; k++) {
    st = stepHybrid(st, input, dt, d.hMedium ?? d.medium, d.cfg);
    for (const c of limits) if (st.y[c.index] >= c.lim) return { component: c.label, seconds: k * dt, limit: c.lim };
  }
  return null;
}
// a drone in `medium` at `input`, after `pre` s of `preMedium` at `preInput`
function state({ refit = "filled", drive = "direct", ambient = 41.9, pre = 0, preMedium = "air", preInput = 0.6, medium, input }) {
  const d = new HybridDroneSim({ refit, drive, ambient, params: makeParams({ system: { payload_mass: 2.0 } }) });
  let st = { ...d.h };
  for (let i = 0; i < pre * 2; i++) st = stepHybrid(st, preInput, 0.5, preMedium, d.cfg);
  d.h = st; d.y = st.y; d.hMedium = medium; d.hInput = input; d.medium = medium;
  return d;
}

test("forecast: the early stop and the slices give the full fixed-step answer", () => {
  const water = (thrust, speed, depth) => ({ thrust, speed, depth });
  const cases = [
    { medium: "air", input: 0.55 }, { medium: "air", input: 0.7 }, { medium: "air", input: 0.85 }, { medium: "air", input: 0.7, ambient: 25 },
    { medium: "air", input: 0.55, pre: 120 }, { medium: "air", input: MOTORS_STOPPED, pre: 60 },
    // (W19: the water inputs inside what the props give at that inflow: 26.0 N at 0.5 m/s, 32.9 N at 0.3 on
    // her props, 16.0 N at 2 m/s geared; it was 14 N at 2 m/s and 30 N at 2.5 m/s on her props)
    { medium: "water", input: water(1, 0.3, 3) }, { medium: "water", input: water(14, 0.5, 5), pre: 60, preInput: 0.8 },
    { medium: "water", input: water(30, 0.3, 30), refit: "aluminium" }, { medium: "surface", input: null, pre: 90, preInput: 0.8 },
    { medium: "water", input: water(14, 2, 5), pre: 60, preInput: 0.8, drive: "geared" },
    { medium: "air", input: 0.6, pre: 120, preMedium: "water", preInput: water(4, 1, 10), refit: "fans" },
  ];
  for (const c of cases) {
    const d = state(c), name = JSON.stringify(c);
    assert.deepEqual(d.timeToLimit(), fixedForecast(d), name);
    assert.deepEqual(d.timeToLimit({ only: "ESC" }), fixedForecast(d, { only: "ESC" }), `${name} ESC`);
  }
});

test("forecast: in the water it stops once the parts settle (a few hundred steps, not 1800), a slice at a time", () => {
  const d = state({ medium: "water", input: { thrust: 4, speed: 1, depth: 10 }, pre: 60, preInput: 0.7 });
  let n = 0, r;
  const it = d.forecastSteps();
  while (!(r = it.next()).done) n++;
  assert.equal(r.value, null, "the sea keeps every part under its limit");
  assert.ok(n < 400, `${n} steps`);
  // the HUD's slice: a frame runs at most FORECAST_SLICE steps
  assert.ok(FORECAST_SLICE <= 40);
  // a part still heating toward its limit is followed step by step to the crossing
  const hot = state({ medium: "air", input: 0.7, ambient: 41.9 });
  const f = hot.timeToLimit();
  assert.ok(f && f.seconds > 30, JSON.stringify(f));
  assert.deepEqual(f, fixedForecast(hot));
});
