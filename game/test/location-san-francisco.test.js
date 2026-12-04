// San Francisco (src/locations/san-francisco.js) and the wind it brings
// (src/sim/wind.js, flight.js F8): the landmarks the route engages are
// where the route needs them and solid where they are drawn, the hills
// are made of solids that follow the slope, and the wind is honest
// physics that leaves every calm level exactly as it was.

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld, solidTop, ringCrossed, RING_RADIUS, QUIZ_SPACING, ALTITUDE_CEILING } from "../src/sim/world.js";
import { MAPS } from "../src/sim/maps.js";
import { MISSIONS, missionById } from "../src/sim/missions.js";
import { Session, DT } from "../src/sim/session.js";
import { DroneSim } from "../src/sim/droneSim.js";
import { makeParams } from "../src/physics/params.js";
import { makeFlightState, stepFlight } from "../src/physics/flight.js";
import { makeWind, windSpec } from "../src/sim/wind.js";
import { kbRun } from "./support/kbpilot.js";
import {
  SAN_FRANCISCO, BRIDGE, BOWL, SPANS, TRANSAMERICA, HILL_HOUSES, HILL_STREETS, LADIES, VICTORIANS, BILLBOARD_TEXT,
  hillHeight, cableY, RUSSIAN, TELEGRAPH, STREETS, SHORE_Z, PHARMACY,
} from "../src/locations/san-francisco.js";

const m = missionById("cool-budget");
const world = () => buildWorld(m.route, { map: MAPS["san-francisco"] });
const gate = (x, z) => m.route.gates.find((g) => Math.abs(g.x - x) < 1 && Math.abs(g.z - z) < 1);
const topUnder = (w, x, z, y) => Math.max(0, ...w.buildings.filter((b) => !(b.y0 > 0 && y < b.y0)).map((b) => solidTop(b, x, z)));

test("Cool on a Budget flies San Francisco; the map is registered and compact", () => {
  assert.equal(m.map, "san-francisco");
  assert.equal(MAPS["san-francisco"], SAN_FRANCISCO);
  assert.equal(m.victoria.code, "FT-02");
  assert.deepEqual(m.quiz, ["fans-cool", "sssf", "ambient"]);
  assert.equal(m.coolingCharge, 0.025);
  const w = world(), G = w.grid;
  assert.ok(G.maxX - G.minX <= 1200 && G.maxZ - G.minZ <= 1000, `${G.maxX - G.minX} x ${G.maxZ - G.minZ} m`);
  // gates close together: no leg longer than 300 m (the first leg runs via the pickup)
  const pts = [m.route.start, w.stops[0], ...m.route.gates];
  for (let i = 0; i < pts.length - 1; i++) assert.ok(Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z) <= 300, `leg ${i}`);
});

test("the insulin cooler waits on a drone pad on the corner pharmacy's roof, never in the street; the leg off it runs up Steiner", () => {
  const w = world(), st = w.stops[0], P = PHARMACY;
  assert.equal(st.kind, "pickup");
  // on the pad, on the roof (a flat, open deck), inside the building's walls
  assert.ok(st.roof > 10 && st.roof === P.h + P.pad.t, `roof ${st.roof}`);
  assert.ok(st.x > P.x0 + 2 && st.x < P.x1 - 2 && st.z > P.z0 + 2 && st.z < P.z1 - 2, `pad at (${st.x}, ${st.z})`);
  assert.ok(st.padClear >= 5, `the pad is clear for ${st.padClear} m round the zone's centre`);
  assert.equal(w.groundHeight(st.x, st.z), st.roof, "you land on what you see");
  // not over any street: Steiner's roadway is x -10..10, Hayes's z -83..-67
  assert.ok(st.x - 5 > STREETS.steiner + 10 && st.z + 5 < STREETS.hayes - 8);
  // the kiosk, the parapet and the blade sign are solid where drawn, and clear of the pad
  for (const k of ["sf-pharmacy-dock", "sf-pharmacy-parapet", "sf-pharmacy-sign"]) {
    const parts = w.buildings.filter((b) => b.kind === k);
    assert.ok(parts.length >= 1, k);
    for (const b of parts) assert.ok(Math.abs(b.x - st.x) > b.w / 2 + 5 || Math.abs(b.z - st.z) > b.d / 2 + 5, `${k} clear of the pad`);
  }
  // the first gate turns the leg into Steiner at the next corner, and the
  // city keeps every lot along the way (the line never cuts a block)
  const g0 = m.route.gates[0];
  assert.ok(g0.x === STREETS.steiner && g0.y > st.roof, "the first gate is over Steiner, above the roof");
  for (let t = 0; t <= 1; t += 0.02) {
    const x = st.x + t * (g0.x - st.x), z = st.z + t * (g0.z - st.z);
    assert.ok(topUnder(w, x, z, g0.y) <= st.roof + 0.01, `the line off the roof is clear at (${x.toFixed(1)}, ${z.toFixed(1)})`);
  }
  // the keyboard pilot picks it up within half a minute, on Auto
  const r = kbRun(m, { seed: 7919, corners: 8, strategy: "Optimized" });
  assert.ok(r.orders[0].pickupT < 30 && r.status === "delivered", `picked up at ${r.orders[0].pickupT} s`);
});

test("AI billboards hang across the route: you fly under them, through the hoop and through the slot", () => {
  const w = world();
  // every billboard text is invented: no brand, just the joke
  assert.ok(BILLBOARD_TEXT.length >= 14);
  // the route stays in the city: the Marina board (west of Steiner) is
  // scenery now; every other board is on the route
  const onRoute = SPANS.filter((S) => S.id !== "marina");
  assert.ok(onRoute.length >= 5 && onRoute.some((S) => S.kind === "hoop") && onRoute.some((S) => S.kind === "slot"));
  for (const S of onRoute) {
    const solids = w.buildings.filter((b) => b.kind === "sf-billboard" && b.span === S.id);
    assert.ok(solids.length >= 1, S.id);
    assert.ok(solids.every((b) => b.y0 > 0), `${S.id}: every panel is raised`);
    assert.equal(w.buildings.filter((b) => b.kind === "sf-billboard-leg" && b.span === S.id).length, 2, `${S.id}: two legs`);
    // the route line where it crosses the board, interpolated between the
    // gates either side (from the pickup, 8 m over its rooftop pad, as in
    // test/maps.test.js), well inside the street the board spans
    const pts = [{ ...w.stops[0], y: w.stops[0].roof + 8 }, ...m.route.gates];
    let y = null;
    for (let i = 0; i < pts.length - 1 && y === null; i++) {
      const a = pts[i], b = pts[i + 1], along = S.along === "z" ? "z" : "x", other = along === "z" ? "x" : "z";
      if (a[along] === b[along]) continue;
      const t = (S[along] - a[along]) / (b[along] - a[along]);
      if (t < 0 || t > 1 || Math.abs(a[other] + t * (b[other] - a[other]) - S[other]) > S.half - RING_RADIUS) continue;
      y = a.y + t * (b.y - a.y);
    }
    assert.ok(y !== null, `${S.id} is on the route`);
    const above = Math.min(...solids.filter((b) => b.y0 >= y).map((b) => b.y0)), below = Math.max(0, ...solids.filter((b) => b.h <= y).map((b) => b.h));
    assert.ok(above - y >= 4 && y - below >= 4, `${S.id}: line at ${y.toFixed(1)} m, ${below} m below, ${above} m above`);
    if (S.kind === "hoop") {
      const side = solids.filter((b) => b.y0 === S.hole.y0);
      assert.equal(side.length, 2, "panels either side of the hole");
      assert.ok(y > S.hole.y0 + RING_RADIUS && y < S.hole.y1 - RING_RADIUS + 1, "the ring sits in the hole");
    }
  }
  // flying straight under the first board at gate height never bumps; flying into it at 25 m does
  const S = SPANS[0];
  const fly = (y) => {
    const d = new DroneSim({ start: { x: S.x, y: 0, z: S.z + 30, yaw: 0 } });
    d.flight.pos.y = y; d.flight.airborne = true;
    for (let t = 0; t < 5; t += DT) d.step({ forward: 1, climb: 0 }, DT, w);
    return d;
  };
  assert.equal(fly(13).bumps, 0);
  assert.ok(fly(25).bumps >= 1);
});

test("the route stays in the city; the Golden Gate Bridge stands in the background, towers above the ceiling", () => {
  const w = world(), T = BRIDGE.tower;
  // every gate is on land, east of the Presidio and south of the shore: no bridge or bay leg
  for (const g of w.gates) for (const r of g.rings) assert.ok(r.x >= STREETS.steiner - QUIZ_SPACING && r.z > SHORE_Z, `ring at (${r.x}, ${r.z})`);
  // few gates, each one meaning something: the three quiz gates and a handful of fly-throughs and corners
  assert.equal(m.route.gates.length, 9);
  assert.equal(m.route.gates.filter((g) => g.quiz !== undefined).length, 3);
  assert.ok(gate(STREETS.steiner, SPANS.find((S) => S.kind === "hoop").z), "a gate in the hoop");
  assert.ok(gate(STREETS.montgomery, SPANS.find((S) => S.kind === "slot").z), "a gate in the slot");
  const legs = w.buildings.filter((b) => b.kind === "sf-gg-leg");
  assert.equal(legs.length, 4);
  assert.ok(Math.max(...legs.map((b) => b.h)) > ALTITUDE_CEILING, "fly round the towers, not over");
  // the deck is solid from above and clear from below; the cable is solid where it hangs
  assert.equal(w.groundHeight(BRIDGE.x, -800, BRIDGE.deckTop + 0.5), BRIDGE.deckTop);
  assert.equal(w.groundHeight(BRIDGE.x, -800, 20), 0);
  const z = -900, cy = cableY(z);
  assert.ok(w.buildings.some((b) => b.kind === "sf-gg-cable" && Math.abs(b.z - z) <= b.d / 2 && b.y0 <= cy && b.h >= cy));
  // the side-span cable reaches the anchorage, the main span sags to just above the deck
  assert.ok(Math.abs(cableY(BRIDGE.anchorZ) - BRIDGE.anchorY) < 1e-9 && Math.abs(cableY(T.z) - BRIDGE.saddle) < 1e-9);
  assert.ok(cableY(T.z - BRIDGE.mainSpan / 2) - BRIDGE.deckTop > 1);
});

test("the quiz rings at the foot of Russian Hill clear the slope; the giant bread bowl is scenery on the pier", () => {
  const w = world(), g = m.route.gates.find((x) => x.quiz === 1);
  assert.ok(g.x === STREETS.hyde && Math.abs(g.z - STREETS.marina) <= 4, "the cable car turnaround at Hyde, in the street");
  const wg = w.gates[m.route.gates.indexOf(g)];
  for (const r of wg.rings) {
    const top = topUnder(w, r.x, r.z, r.y);
    // the drone flies through the ring's centre: 6 m or more above the slope, the rim clear of it
    assert.ok(r.y - top >= 6 && r.y - RING_RADIUS > top + 1, `ring ${r.label}: centre ${r.y.toFixed(1)} m over ground ${top.toFixed(1)} m`);
  }
  // the bowl is solid to its rim, the lid only from lidY0
  assert.equal(w.groundHeight(BOWL.x, BOWL.z, BOWL.rim + 0.5), BOWL.rim);
  assert.equal(topUnder(w, BOWL.x, BOWL.z, BOWL.lidY0 - 2), BOWL.rim);
});

test("hills: streets and houses follow the slope; the drone never sinks into the hill it sees", () => {
  const w = world();
  assert.ok(hillHeight(STREETS.hyde, STREETS.lombard) > 20, "Russian Hill's crest at Hyde & Lombard");
  assert.equal(hillHeight(STREETS.hyde, SHORE_Z), 0, "down to the bay");
  assert.ok(hillHeight(TELEGRAPH.cx, TELEGRAPH.cz) > 25, "Telegraph Hill under Coit Tower");
  // every hill street: the step solid is never below the slope you see, and above it by no more
  // than a 3 m cell allows on that grade (3 m x sqrt 2 x the local grade); on the streets the
  // route flies over (Hyde up from the bay, Lombard's crooked block) by at most 1.6 m
  const onRoute = (x, z) => (Math.abs(x - STREETS.hyde) < 10 && z < STREETS.lombard + 8) || (Math.abs(z - STREETS.lombard) < 10 && x > STREETS.hyde && x < STREETS.leavenworth);
  for (const s of HILL_STREETS) for (let k = s.a + 1; k < s.b - 1; k += 1.7) for (const o of [-s.half + 0.6, 0, s.half - 0.6]) {
    const [x, z] = s.axis === "z" ? [s.line + o, k] : [k, s.line + o];
    const h = hillHeight(x, z), gH = w.groundHeight(x, z, h + 4);
    if (h < 0.3) continue;
    let grade = 0;   // the steepest grade within a cell's reach
    for (let dx = -3; dx <= 3; dx += 1) for (let dz = -3; dz <= 3; dz += 1) grade = Math.max(grade, Math.hypot(hillHeight(x + dx + 0.25, z + dz) - hillHeight(x + dx - 0.25, z + dz), hillHeight(x + dx, z + dz + 0.25) - hillHeight(x + dx, z + dz - 0.25)) * 2);
    const tol = onRoute(x, z) ? 1.6 : 0.3 + 4.5 * grade;   // crossing streets overlap their cells: up to ~4.5 m reach
    assert.ok(gH >= h - 1e-9 && gH <= h + tol, `street at (${x.toFixed(1)}, ${z.toFixed(1)}): ground ${gH.toFixed(2)} vs slope ${h.toFixed(2)} (grade ${grade.toFixed(2)})`);
  }
  // every hill house stands from the ground to above the hillside under it
  for (const hs of HILL_HOUSES) {
    assert.ok(hs.roof > hillHeight(hs.x, hs.z) + 2.5, "roof above the slope");
    assert.ok(hs.roof - hs.front >= 9, "three storeys or more on the street front");
  }
  // every gate on the hill is 9 m or more above the street, and above the street of the hill before it
  for (const g of m.route.gates) { const h = hillHeight(g.x, g.z); if (h > 0) assert.ok(g.y - h >= 9, `gate at (${g.x}, ${g.z}) ${(g.y - h).toFixed(1)} m above the street`); }
  // and the drone lands on the hill where it is drawn
  const d = new DroneSim({ start: { x: STREETS.hyde, y: 0, z: -400, yaw: 0 } });
  d.flight.pos.y = 45; d.flight.airborne = true;
  for (let t = 0; t < 30; t += DT) d.step({ climb: -1 }, DT, w);
  const h = hillHeight(STREETS.hyde, -400);
  assert.ok(d.flight.pos.y >= h && d.flight.pos.y <= h + 1.6, `rests at ${d.flight.pos.y.toFixed(2)} on a ${h.toFixed(2)} m slope`);
  assert.ok(RUSSIAN.x1 < STREETS.leavenworth + 20);
});

test("Painted Ladies: seven in a row facing the start; Transamerica: a true pyramid you fly past", () => {
  const ladies = VICTORIANS.filter((v) => v.lady);
  assert.equal(ladies.length, LADIES.n);
  assert.equal(new Set(ladies.map((v) => v.color)).size, 7, "each her own colour");
  assert.ok(ladies.every((v) => v.face === "s" && v.z < m.route.start.z), "facing south over the park, north of the pad (you start facing north)");
  const w = world(), p = w.buildings.find((b) => b.kind === "sf-transamerica");
  assert.equal(p.shape, "pyramid");
  assert.ok(p.h > ALTITUDE_CEILING && p.w === TRANSAMERICA.base);
  // the Montgomery leg passes its west face at gate height with room to spare
  const yLine = 15;
  assert.ok(STREETS.montgomery + 0.45 < p.x - (p.w / 2) * (1 - yLine / p.h) - 8);
});

test("wind (F8): none on calm maps; zero wind is bit-identical to calm air", () => {
  for (const mi of MISSIONS.filter((x) => x.id !== "cool-budget")) assert.equal(new Session(mi).wind, null, mi.id);
  assert.ok(new Session(m).wind, "San Francisco has its sea breeze");
  // the zero-wind code path gives exactly the calm numbers (drag and inflow on v - 0)
  const fly = (wind) => {
    const d = new DroneSim({ params: makeParams({ system: { payload_mass: 2 } }), ambient: 30, wind });
    for (let i = 0; i < 60 * 25; i++) d.step({ climb: d.flight.pos.y < 20 ? 1 : 0, forward: i > 300 ? 0.8 : 0, right: i > 900 ? 0.3 : 0, yaw: i > 600 && i < 700 ? 1 : 0 }, DT);
    return { pos: d.flight.pos, vel: d.flight.vel, y: d.y, peak: d.peak };
  };
  assert.deepEqual(fly(() => ({ x: 0, y: 0, z: 0 })), fly(null));
  // and a whole level flown by the keyboard pilot in a zero-speed wind field matches calm air
  MAPS["sf-test-still"] = { ...MAPS[missionById("first-delivery").map], wind: { speed: 0, gust: 0, shelter: 0 } };
  const fd = missionById("first-delivery");
  const a = kbRun(fd, { seed: 7919, corners: 8 }), b = kbRun({ ...fd, map: "sf-test-still" }, { seed: 7919, corners: 8 });
  assert.deepEqual([a.status, a.time, a.peakMargins, a.soc], [b.status, b.time, b.peakMargins, b.soc]);
  // and a race: the rivals' pilots (ai.js) too
  MAPS["sf-test-still-race"] = { ...MAPS[missionById("street-race").map], wind: { speed: 0, gust: 0, shelter: 0 } };
  const sr = missionById("street-race");
  const ra = kbRun(sr, { seed: 7919, corners: 8, boost: "straights" }), rb = kbRun({ ...sr, map: "sf-test-still-race" }, { seed: 7919, corners: 8, boost: "straights" });
  delete MAPS["sf-test-still"]; delete MAPS["sf-test-still-race"];
  assert.deepEqual([ra.time, ra.place, ra.racers.map((x) => [x.name, x.time])], [rb.time, rb.place, rb.racers.map((x) => [x.name, x.time])]);
});

test("wind (F8): the stick flies the air: a headwind makes a leg longer and hotter per metre, a tailwind shorter; hovering in a breeze saves power", () => {
  const P = makeParams({ system: { payload_mass: 2.1 } });
  const level = (stick, wz, boost = false) => {
    const s = makeFlightState({ y: 20 }); s.airborne = true;
    let thr = 0, n = 0;
    for (let i = 0; i < 60 * 20; i++) { const t = stepFlight(s, { forward: stick, climb: 0, boost }, DT, P, () => 0, wz === null ? null : { x: 0, y: 0, z: wz }); if (i > 60 * 12) { thr += t; n++; } }
    return { thr: thr / n, pr: s.powerRatio, gs: -s.vel.z };
  };
  // flying north (-z) at full stick: a 6 m/s wind blowing south (+z) is a headwind
  const calm = level(1, null), head = level(1, 6), tail = level(1, -6);
  assert.ok(Math.abs(head.gs - 10) < 0.05 && Math.abs(tail.gs - 22) < 0.05 && Math.abs(calm.gs - 16) < 0.05, `ground speeds ${head.gs} ${calm.gs} ${tail.gs}`);
  // the same 16 m/s through the air takes the same throttle (power, heat per second)...
  assert.ok(Math.abs(head.thr - calm.thr) < 1e-3 && Math.abs(tail.thr - calm.thr) < 1e-3);
  // ...so heat per metre goes with seconds per metre: 1.6x calm into the wind, 0.73x with it
  const perMetre = (r) => r.thr / r.gs;
  assert.ok(perMetre(head) > perMetre(calm) * 1.55 && perMetre(tail) < perMetre(calm) * 0.75);
  // easing off into a headwind makes it worse per metre (coach.js: "keep full speed")
  assert.ok(perMetre(level(0.85, 6)) > perMetre(head));
  // fighting the wind with boost (24 m/s through the air) takes more throttle: more power, more heat per second
  assert.ok(level(1, 6, true).thr > head.thr + 0.02);
  const hoverCalm = level(0, null), hoverBreeze = level(0, 6);
  assert.ok(hoverBreeze.pr < hoverCalm.pr && hoverBreeze.thr < hoverCalm.thr, "translational lift in a breeze");
  // a drone holding position in the wind leans into it: the thrust has an upwind component
  const s = makeFlightState({ y: 20 }); s.airborne = true;
  for (let i = 0; i < 600; i++) stepFlight(s, { forward: 0 }, DT, P, () => 0, { x: 6, y: 0, z: 0 });
  assert.ok(s.thrust.x < -0.5 && Math.abs(s.vel.x) < 0.05);
});

test("wind (F8): rivals hold the stick into the wind and finish the San Francisco route without a bump", () => {
  const field = { ...m, rivals: ["blaze", "frost", "volt", "drift"], prewarm: undefined, ambient: 25, stars: [] };
  const s = new Session(field, { strategy: "Optimized" });
  assert.ok(s.wind);
  for (let t = 0; t < 420 && s.racers.slice(1).some((r) => r.finishTime === null && !r.drone.finished); t += DT) s.step({ forward: 0, right: 0, yaw: 0, climb: 0 });
  for (const r of s.racers.slice(1)) {
    assert.ok(r.finishTime !== null, `${r.drone.name} ${r.drone.status} at gate ${r.nextGate}`);
    assert.equal(r.drone.bumps, 0, r.drone.name);
  }
});

test("the sea breeze: from the west-north-west, stronger aloft and through the Gate, calmer behind buildings, gusts repeat", () => {
  const w = world(), wind = makeWind(windSpec(m, MAPS["san-francisco"]), w);
  const at = (x, y, z, t = 0) => { const v = wind(x, y, z, t); return Math.hypot(v.x, v.z); };
  // blows toward the east-south-east
  const v = wind(0, 30, -600, 3);
  assert.ok(v.x > 0 && Math.abs(Math.atan2(v.z, v.x) * 180 / Math.PI - 15) < 25, JSON.stringify(v));
  // deterministic
  assert.deepEqual(wind(100, 20, -300, 12.5), wind(100, 20, -300, 12.5));
  // stronger aloft, stronger in the strait, gusts within +-30 %
  let lo = Infinity, hi = 0;
  for (let t = 0; t < 120; t += 0.5) { const s = at(0, 10, -800, t); lo = Math.min(lo, s); hi = Math.max(hi, s); }
  assert.ok(lo >= 5 * 0.69 && hi <= 5 * 1.31 && hi - lo > 1.5, `gusts ${lo.toFixed(2)}-${hi.toFixed(2)}`);
  const avg = (f) => { let s = 0; for (let t = 0; t < 60; t += 0.25) s += f(t); return s / 240; };
  assert.ok(avg((t) => at(0, 60, -800, t)) > avg((t) => at(0, 10, -800, t)) * 1.3);
  assert.ok(avg((t) => at(-600, 20, -900, t)) > avg((t) => at(150, 20, -900, t)) * 1.25, "the Golden Gate's gap wind");
  // low in a street just downwind of a tall block: sheltered
  const tall = w.buildings.find((b) => b.kind === "block" && b.h > 40 && b.x > 450);
  const lee = { x: tall.x + tall.w / 2 + 6, z: tall.z };
  assert.ok(avg((t) => at(lee.x, 8, lee.z, t)) < avg((t) => at(lee.x, tall.h + 20, lee.z, t)) * 0.75, "sheltered behind the block");
});

test("the keyboard pilot passes every gate in order on Auto and answers the three quiz gates", () => {
  const r = kbRun(m, { seed: 7919, corners: 8, strategy: "Optimized" });
  assert.equal(r.status, "delivered");
  assert.equal(r.quizCorrect, 3);
  assert.equal(r.bumps, 0);
  void ringCrossed;
});

test("wind (W2): the gust factor the HUD shows is exactly the field's speed over its gust-free mean", () => {
  const w = world(), spec = windSpec(m, MAPS["san-francisco"]);
  const gusty = makeWind(spec, w), still = makeWind({ ...spec, gust: 0 }, w);
  let hi = 0, lo = Infinity;
  for (const [x, y, z] of [[0, 14, -450], [-330, 26, -580], [220, 39, -375], [550, 16, -60]]) for (let t = 0; t < 60; t += 0.7) {
    const a = gusty(x, y, z, t), b = still(x, y, z, t), k = gusty.gustFactor(x, z, t);
    assert.ok(Math.abs(Math.hypot(a.x, a.z) - k * Math.hypot(b.x, b.z)) < 1e-9);
    hi = Math.max(hi, k); lo = Math.min(lo, k);
  }
  assert.ok(hi > 1.12 && lo < 0.9 && hi <= 1.3 + 1e-9 && lo >= 0.7 - 1e-9, `gust factor ${lo.toFixed(2)}-${hi.toFixed(2)}`);
});

test("Palace of Fine Arts: the rotunda is open under its dome, the peristyle stands round the lagoon, both clear of the Marina leg", async () => {
  const { PALACE, PERISTYLE, ROTUNDA_GROUPS, lagoonShore } = await import("../src/locations/san-francisco.js");
  const w = world(), R = PALACE.rot, A = PALACE.arc;
  // solid under the dome, clear between the column groups: land on the podium, bump the dome
  assert.equal(topUnder(w, R.x, R.z, 10), R.podium);
  assert.ok(w.groundHeight(R.x, R.z, 30) >= R.atticTop);
  assert.equal(ROTUNDA_GROUPS.length, 8);
  const fly = (y) => {
    const d = new DroneSim({ start: { x: R.x, y: 0, z: R.z + 30, yaw: 0 } });
    d.flight.pos.y = y; d.flight.airborne = true;
    for (let t = 0; t < 6; t += DT) d.step({ forward: 1, climb: 0 }, DT, w);
    return d;
  };
  const low = fly(8);
  assert.equal(low.bumps, 0, "straight through the rotunda between its columns");
  assert.ok(low.flight.pos.z < R.z - 15, "and out the other side");
  assert.ok(fly(25).bumps >= 1, "into the entablature");
  // the peristyle: two wings, columns in two rows round the lagoon, a flower box over each group
  assert.equal(PERISTYLE.cols.length, 2 * 2 * A.n);
  assert.equal(PERISTYLE.planters.length, 6);
  const shore = lagoonShore();
  for (const c of PERISTYLE.cols) {
    assert.ok(Math.hypot(c.x - A.x, c.z - A.z) > PALACE.lagoon + 2, "on the bank, not in the water");
    assert.ok(Math.hypot(c.x - R.x, c.z - R.z) > 16, "clear of the rotunda's podium");
    assert.ok(w.groundHeight(c.x, c.z, A.colTop - 0.5) >= A.colTop - 0.5, "each column solid");
  }
  // the water stops at the rotunda's apron and inside the grounds
  for (const [x, z] of shore) { assert.ok(Math.hypot(x - R.x, z - R.z) >= PALACE.apron - 0.01); assert.ok(x > PALACE.x0 && x < PALACE.x1 && z > PALACE.z0 && z < PALACE.z1); }
  // everything of the palace stays inside its block (off the Marina, the leg flown at 14 m along z -450)
  for (const b of w.buildings.filter((x) => /rotunda|peristyle/.test(x.kind))) {
    assert.ok(b.x - b.w / 2 >= PALACE.x0 && b.x + b.w / 2 <= PALACE.x1 && b.z - b.d / 2 >= PALACE.z0 && b.z + b.d / 2 <= PALACE.z1, `${b.kind} at (${b.x.toFixed(1)}, ${b.z.toFixed(1)}) inside the block`);
  }
});
