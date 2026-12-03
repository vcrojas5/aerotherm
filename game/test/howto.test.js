// "How to play" cards (src/sim/howto.js): one per flight level, short,
// and every fact on them matches the mission it describes.

import { test } from "node:test";
import assert from "node:assert/strict";
import { FLIGHTS, TEST_RANGE, missionById } from "../src/sim/missions.js";
import { howTo, hasHowto } from "../src/sim/howto.js";
import { prewarmState } from "../src/sim/session.js";
import { Progress } from "../src/sim/progress.js";

test("every flight level has a short How to play card; the Test Lab has none", () => {
  for (const m of FLIGHTS) {
    const h = howTo(m);
    assert.ok(h, m.id);
    assert.equal(h.title, m.title);
    assert.ok(h.keys.length >= 2 && h.keys.length <= 3, `${m.id}: 2-3 keys`);
    for (const t of [h.situation, h.lose, h.tip]) assert.ok(t.length > 10 && t.length < 160, `${m.id}: short text (${t.length})`);
  }
  assert.equal(hasHowto(TEST_RANGE), false);
  assert.equal(howTo(TEST_RANGE), null);
});

test("the cards state each level's real numbers and the part that ends it", () => {
  const card = (id) => howTo(missionById(id));
  assert.match(card("cool-budget").situation, /25 mWh/);
  assert.match(card("cool-budget").lose, /ESC/);
  const dr = missionById("dinner-rush");
  const soc = Math.round(prewarmState(dr.prewarm, { payload: dr.payload, ambient: dr.ambient }).soc * 100);
  assert.match(card("dinner-rush").situation, new RegExp(`${soc} % battery`));
  assert.match(card("dinner-rush").lose, /20 %/);
  assert.match(card("street-race").situation, /5 drones/);
  assert.ok(card("street-race").keys.some(([k]) => k === "B"));
  // the race is motor-limited, and the fans don't cool the motors
  assert.match(card("street-race").lose, /Motors over 80/);
  assert.match(card("street-race").tip, /fans can't cool the motors/);
  // and what a wrong quiz ring costs in the race (session.js)
  assert.ok(missionById("street-race").wrongRingLocksBoost);
  assert.match(card("street-race").tip, /wrong ring: no boost until the next gate/i);
  assert.match(card("fan-failure").situation, /10 s after take-off/);
  assert.match(card("fan-failure").lose, /ESCs over 85/);
  // every gate level starts with its pickup, named as on the map
  for (const m of FLIGHTS.filter((x) => x.route.gates.length && !x.route.courier)) assert.ok(howTo(m).situation.toLowerCase().includes(m.route.stops[0].name.toLowerCase()), m.id);
  assert.match(card("dinner-rush").situation, new RegExp(`${["One", "Two", "Three", "Four"][dr.delivery.orders.length - 1]} orders`));
});

test("seen flags persist per level, and a corrupt entry reads as unseen", () => {
  const mem = {};
  const store = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
  const p = new Progress(store);
  assert.equal(p.howtoSeen("fan-failure"), false);
  p.markHowtoSeen("fan-failure");
  assert.equal(new Progress(store).howtoSeen("fan-failure"), true);
  assert.equal(new Progress(store).howtoSeen("street-race"), false);
  const bad = JSON.parse(mem[Object.keys(mem)[0]]); bad.howtoSeen = [1, 2];
  mem[Object.keys(mem)[0]] = JSON.stringify(bad);
  assert.equal(new Progress(store).howtoSeen("fan-failure"), false);
  assert.ok(new Progress(store).markHowtoSeen("street-race"));
});
