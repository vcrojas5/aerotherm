// "Did you know?" cutscene cards: every flight level has them, every
// number on them comes from the model (re-derived here by a separate
// route), and the "seen" flags persist and survive bad storage.

import { test } from "node:test";
import assert from "node:assert/strict";

import { makeParams, aircraftMass, propellerDiskArea, sinkSurfaceArea, sinkMass, batteryEnergyJ, THROTTLE_DATA, POWER_DATA } from "../src/physics/params.js";
import { interp } from "../src/physics/thermal.js";
import { hoverThrottle, FLIGHT } from "../src/physics/flight.js";
import { MISSIONS, FLIGHTS, TEST_RANGE, missionById } from "../src/sim/missions.js";
import { didYouKnow, hasDidYouKnow, bodyRuns, DYK_LEVEL_IDS, fmt } from "../src/sim/didyouknow.js";
import { payloadHover } from "../src/sim/lessons.js";
import { Progress, memoryStorage, STORAGE_KEY } from "../src/sim/progress.js";
import { renderFigure, playDidYouKnow } from "../src/ui/cutscene.js";

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (±${tol})`);
const cardsOf = (id) => didYouKnow(missionById(id));
const card = (id, key) => cardsOf(id).find((c) => c.key === key);

// every number in a nested value
function numbers(v, out = []) {
  if (typeof v === "number") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => numbers(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => numbers(x, out));
  return out;
}

// ---------------------------------------------------------------- coverage and shape

test("every flight level has 2-3 cards, and nothing else does", () => {
  assert.ok(FLIGHTS.length >= 6);
  for (const m of FLIGHTS) {
    const cards = didYouKnow(m);
    assert.ok(cards.length >= 2 && cards.length <= 3, `${m.id}: ${cards.length} cards`);
    assert.equal(new Set(cards.map((c) => c.key)).size, cards.length, `${m.id}: card keys unique`);
  }
  // content exists only for real levels (a removed level leaves no orphan)
  for (const id of DYK_LEVEL_IDS) assert.ok(MISSIONS.some((m) => m.id === id), `content for unknown level ${id}`);
  for (const m of [TEST_RANGE, ...MISSIONS.filter((x) => x.bench), undefined, null, { id: "nope" }]) {
    assert.equal(hasDidYouKnow(m), false);
    assert.deepEqual(didYouKnow(m), []);
  }
});

test("cards are short: a title, at most ~30 words, one stat, one figure", () => {
  for (const m of FLIGHTS) for (const c of didYouKnow(m)) {
    const where = `${m.id}/${c.key}`;
    assert.ok(c.title.length > 0 && c.title.length <= 44, `${where}: title length ${c.title.length}`);
    const words = c.body.replace(/\*\*/g, "").split(/\s+/).length;
    assert.ok(words <= 32, `${where}: ${words} words`);
    assert.ok(c.stat.value && c.stat.label, `${where}: stat`);
    for (const s of [c.title, c.body, c.stat.value, c.stat.unit, c.stat.label]) assert.doesNotMatch(String(s), /NaN|undefined|Infinity|null/, `${where}: ${s}`);
    // the stat's number is not repeated word for word in the body
    if (/\d/.test(c.stat.value)) assert.ok(!c.body.includes(`**${c.stat.value}`), `${where}: stat ${c.stat.value} repeated in the body`);
    // bold marks are balanced
    assert.equal((c.body.match(/\*\*/g) ?? []).length % 2, 0, `${where}: unbalanced **`);
  }
});

test("every number behind a card is finite, and every figure renders without NaN", () => {
  for (const m of FLIGHTS) for (const c of didYouKnow(m)) {
    const all = numbers(c.nums).concat(numbers(c.fig));
    assert.ok(all.length > 0, `${m.id}/${c.key}: has numbers`);
    for (const x of all) assert.ok(Number.isFinite(x), `${m.id}/${c.key}: ${x}`);
    const svg = renderFigure(c.fig);
    assert.match(svg, /^<svg class="dyk-svg"/, `${m.id}/${c.key}: figure ${c.fig.type}`);
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/, `${m.id}/${c.key}: figure numbers`);
    assert.match(svg, /aria-label="[^"]{10,}"/, `${m.id}/${c.key}: figure has a text alternative`);
  }
  assert.equal(renderFigure({ type: "no-such-figure" }), "");
  assert.equal(renderFigure(null), "");
});

test("cards are computed once per level and reused", () => {
  const m = missionById("fan-failure");
  assert.equal(didYouKnow(m), didYouKnow(m));
});

// ---------------------------------------------------------------- each number, re-derived

test("First Delivery: the energy split closes (First Law) and matches the published motor data", () => {
  const m = missionById("first-delivery");
  const P = makeParams({ system: { payload_mass: m.payload, ambient_temp: m.ambient } });
  const e = card("first-delivery", "energy").nums;
  const branch = interp(hoverThrottle(P), THROTTLE_DATA, POWER_DATA);
  near(e.branch, branch, 1e-9, "branch power at hover");
  near(e.escHeat, branch * (1 - P.esc.efficiency), 1e-9, "ESC loss");
  near(e.motorHeat, branch * P.esc.efficiency * (1 - P.motor.efficiency), 1e-9, "motor loss");
  near(e.escHeat + e.motorHeat + e.shaft, e.branch, 1e-9, "energy in = heat + shaft work");
  assert.ok(e.motorHeat > 5 * e.escHeat, "the motor is the big heater");

  const r = card("first-delivery", "lift").nums;
  const T = (aircraftMass(P) * P.system.gravity) / P.system.n_motors;
  near(r.dP, T / propellerDiskArea(P.system), 1e-9, "pressure jump = T/A");
  near(r.dP, 2 * r.rho * r.vi ** 2, 1e-9, "momentum theory T = 2 rho A vi^2");
  near(r.wake, 2 * r.vi, 1e-12, "far wake = 2 vi");
  near(r.below - r.above, r.dP, 1e-9, "Bernoulli each side, jump across the disk");
  assert.ok(r.above < 0 && r.below > 0);

  const f = card("first-delivery", "first-law").nums;
  near(f.end, f.steady, 0.5, "the 10-minute run levels off where heat in = heat out");
  assert.ok(f.steady > m.ambient && f.steady < P.motor.temp_limit, `steady ${f.steady}`);
});

test("Cool on a Budget: steady-flow balance, cube law and the 25 mWh charge", () => {
  const m = missionById("cool-budget");
  const s = card("cool-budget", "sssf").nums;
  near(s.q, s.mdot * s.cp * (s.tOut - s.tIn), 1e-9, "Q = mdot cp dT");
  assert.ok(s.tOut > s.tIn && s.tOut < s.tSink, "air leaves warmer, never hotter than the sink");
  assert.ok(s.tEsc > s.tSink, "heat flows ESC -> sink");
  const f = card("cool-budget", "fan-law").nums;
  near(f.fanFull / f.fanHalf, 8, 1e-9, "half speed = 1/8 power");
  near(f.chargeJ, m.coolingCharge * 3600, 1e-9, "charge in joules");
  near(f.lastsFull, 48, 1, "Max empties the charge in about 48 s (the mission's own measurement)");
  near(f.lastsHalf / f.lastsFull, 8, 1e-9, "half speed lasts 8x longer");
  const r = card("cool-budget", "returns").nums;
  assert.ok(r.off < r.tenth && r.tenth < r.half && r.half < r.full, "more air, more cooling");
  assert.ok(r.gain > 0 && r.gain < 0.1, `half -> full gains under 10 %: ${r.gain}`);
});

test("Dinner Rush: the battery budget and what an order costs", () => {
  const m = missionById("dinner-rush");
  const P = makeParams();
  const b = card("dinner-rush", "battery").nums;
  near(b.wh, batteryEnergyJ(P.battery) / 3600, 1e-9, "pack energy");
  near(b.wh, 22.2 * 10, 1e-9, "22.2 V x 10 Ah");
  assert.equal(b.reserve, P.battery.minimum_soc);
  assert.ok(b.soc > b.reserve && b.soc < 1, `hand-over charge ${b.soc}`);
  near(b.spend, (b.soc - b.reserve) * b.wh, 1e-9, "spendable energy");
  const p = card("dinner-rush", "mass-power").nums;
  assert.equal(p.extraKg, Math.max(...m.delivery.orders.map((o) => o.mass)));
  assert.ok(p.hoverHeavy > p.hover && p.hover > p.cruise && p.cruise > 0, JSON.stringify(p));
  near(p.minsHover, (b.spend * 60) / p.hover, 1e-9, "E = P t");
});

test("Street Race: drag power is cube law, and boost makes more motor heat", () => {
  const d = card("street-race", "drag").nums;
  near(d.drag0, 0.5 * 1.184 * FLIGHT.cdA * 16 ** 3, 1e-9, "P = 1/2 rho CdA v^3 at 16 m/s");
  near(d.ratio, (FLIGHT.boostSpeed / FLIGHT.maxHorizontalSpeed) ** 3, 1e-12, "(24/16)^3");
  const h = card("street-race", "boost-heat").nums;
  assert.ok(h.h1 > h.h0 * 1.3, `boost heats: ${h.h0} -> ${h.h1}`);
  assert.ok(h.h0 < h.hHover, "cruising makes less heat than hovering (translational lift)");
});

test("Canyon Run: climb power is W v, and momentum theory adds more", () => {
  const m = missionById("canyon-run");
  const P = makeParams({ system: { payload_mass: m.payload } });
  const c = card("canyon-run", "climb-energy").nums;
  near(c.mgv, aircraftMass(P) * 9.81 * FLIGHT.maxClimbRate, 1e-9, "m g v");
  near(c.mgh, aircraftMass(P) * 9.81 * m.route.finish.roof, 1e-9, "m g h to the helipad");
  const r = card("canyon-run", "climb-power").nums;
  const T = (aircraftMass(P) * 9.81) / 4;
  const vh = Math.sqrt(T / (2 * 1.184 * propellerDiskArea(P.system)));
  const x = FLIGHT.maxClimbRate / (2 * vh);
  near(r.ratio, x + Math.sqrt(x * x + 1), 1e-9, "Vc/2vh + sqrt((Vc/2vh)^2 + 1)");
  near(r.pClimb, r.pHover * r.ratio, 1e-9, "climb power");
});

test("Pyramid Run: the shrinking temperature gap and the heavy crate's countdown", () => {
  const m = missionById("pyramid-run");
  const g = card("pyramid-run", "delta-t").nums;
  assert.equal(g.gapHot, 80 - m.ambient);
  assert.equal(g.gapMild, 80 - 25);
  const h = card("pyramid-run", "mass-heat").nums;
  assert.ok(Number.isFinite(h.hit) && h.hit > 30 && h.hit < 360, `hover hits the limit: ${h.hit}`);
  assert.equal(h.lightHit, null, "a 2 kg load never reaches the limit in 6 minutes");
  // the Learn section's own hover-to-limit run (another code path, 0.1 s step) agrees
  const ref = payloadHover(m.payload, m.ambient, 360).secondsToMotorLimit;
  near(h.hit, ref, 1.5, "time to the motor limit");
  assert.ok(h.motorHeat > h.lightHeat);
});

test("Fan Failure: natural convection, the hover countdown and the sink trade-off", () => {
  const m = missionById("fan-failure");
  const P = makeParams();
  const n = card("fan-failure", "natural").nums;
  near(n.still, P.heatsink.h_natural * sinkSurfaceArea(P.heatsink) * (n.tSink - m.ambient), 1e-9, "Q = h A dT, still air");
  assert.ok(n.escHeat > n.still && n.fans > n.still, JSON.stringify(n));
  const c = card("fan-failure", "countdown").nums;
  assert.ok(c.hoverHit > 0 && c.cruiseHit > c.hoverHit, `hover ${c.hoverHit} s < cruise ${c.cruiseHit} s`);
  assert.ok(c.startEsc < P.esc.temp_limit);
  const s = card("fan-failure", "sink-size");
  if (s) {
    const big = makeParams({ heatsink: { n_fins: 12, fin_height: 0.025 } });
    near(s.nums.addG, 4 * (sinkMass(big.heatsink) - sinkMass(P.heatsink)) * 1000, 1e-9, "extra grams for four sinks");
    near(s.nums.stillB / s.nums.still, sinkSurfaceArea(big.heatsink) / sinkSurfaceArea(P.heatsink), 1e-9, "natural convection scales with area");
    assert.ok(s.nums.dHeat > 0, "heavier drone, more motor heat");
  }
});

test("formatting helpers", () => {
  assert.equal(fmt.clock(230), "3:50");
  assert.equal(fmt.minsec(48.2), "48 s");
  assert.equal(fmt.minsec(386), "6 min 26 s");
  assert.equal(fmt.minsec(120), "2 min");
  assert.equal(fmt.w(4.84), "4.8");
  assert.equal(fmt.w(39.2), "39");
  assert.deepEqual(bodyRuns("a **b** c"), [{ text: "a ", bold: false }, { text: "b", bold: true }, { text: " c", bold: false }]);
});

// ---------------------------------------------------------------- seen flags

test("progress: seen flags persist per level", () => {
  const store = memoryStorage();
  const p = new Progress(store);
  assert.equal(p.dykSeen("pyramid-run"), false);
  assert.equal(p.markDykSeen("pyramid-run"), true);
  assert.equal(p.dykSeen("pyramid-run"), true);
  assert.equal(p.dykSeen("canyon-run"), false, "other levels unaffected");
  const again = new Progress(store);   // a reload
  assert.equal(again.dykSeen("pyramid-run"), true);
  again.markDykSeen("canyon-run");
  assert.deepEqual(Object.keys(again.dykSeenMap()).sort(), ["canyon-run", "pyramid-run"]);
  // other saved progress is untouched
  again.setMuted(true);
  assert.equal(again.dykSeen("pyramid-run"), true);
  again.reset();
  assert.equal(again.dykSeen("pyramid-run"), false);
});

test("progress: seen flags survive corrupt or blocked storage", () => {
  for (const bad of ["not json{", JSON.stringify({ dykSeen: "yes" }), JSON.stringify({ dykSeen: ["pyramid-run"] }), JSON.stringify({ dykSeen: null }), JSON.stringify([1, 2]), JSON.stringify({ dykSeen: { "pyramid-run": "true" } })]) {
    const store = memoryStorage();
    store.setItem(STORAGE_KEY, bad);
    const p = new Progress(store);
    assert.equal(p.dykSeen("pyramid-run"), false, `reads as unseen: ${bad}`);
    assert.equal(p.markDykSeen("pyramid-run"), true);
    assert.equal(p.dykSeen("pyramid-run"), true, `repaired: ${bad}`);
  }
  const throwing = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } };
  const p = new Progress(throwing);
  assert.equal(p.dykSeen("pyramid-run"), false);
  assert.equal(p.markDykSeen("pyramid-run"), false, "could not save, and says so");
  assert.doesNotThrow(() => p.reset());
  const none = new Progress(null);
  assert.equal(none.dykSeen("x"), false);
  assert.equal(none.markDykSeen("x"), false);
});

// ---------------------------------------------------------------- the API's early exits (no DOM needed)

test("playDidYouKnow: no cards, already seen or no root -> onDone at once, returns null", () => {
  const p = new Progress(memoryStorage());
  let done = 0;
  const onDone = () => { done++; };
  assert.equal(playDidYouKnow({}, TEST_RANGE, { onDone, progress: p }), null);
  assert.equal(playDidYouKnow({}, undefined, { onDone, progress: p }), null);
  assert.equal(playDidYouKnow({}, { id: "every-gram", title: "Gone" }, { onDone, progress: p }), null);
  p.markDykSeen("pyramid-run");
  assert.equal(playDidYouKnow({}, missionById("pyramid-run"), { onDone, progress: p }), null);
  assert.equal(playDidYouKnow(null, missionById("canyon-run"), { onDone, progress: p, force: true }), null);
  assert.equal(done, 5, "onDone called once for each, synchronously");
  assert.equal(p.dykSeen("canyon-run"), false, "nothing shown, nothing marked seen");
  assert.doesNotThrow(() => playDidYouKnow(null, null), "onDone is optional");
});
