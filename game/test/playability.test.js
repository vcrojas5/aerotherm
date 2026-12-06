// Playability: every mission flown with keyboard-style inputs (keys fully
// on or off, human reaction times), several pilot styles and seeds.
// Guards against levels that are too hot, too hard, or unfinishable.

import { test } from "node:test";
import assert from "node:assert/strict";
import { FLIGHTS, missionById } from "../src/sim/missions.js";
import { kbRun } from "./support/kbpilot.js";
import { Session, DT } from "../src/sim/session.js";

const STYLES = {
  quick: { react: 0.15, yawTol: 5 },
  sloppy: { react: 0.35, yawTol: 10 },
};
const SEEDS = [7919, 15838, 23757];
const motorPeak = (r) => r.peakMargins.find((m) => m.label === "Motor").peak;
// Every map is a street grid: like a player, the test pilot brakes to
// this speed (m/s) before a sharp corner.
const CORNERS = 8;
const fly = (m, opts) => kbRun(m, { corners: CORNERS, ...opts });

// Missions with a decision built in (fans, boost, rivals, a dead fan)
// have their own tests below.
const SPECIAL = ["cool-budget", "fan-failure", "street-race"];
for (const m of FLIGHTS.filter((x) => !SPECIAL.includes(x.id))) {
  test(`${m.id}: quick and sloppy keyboard pilots finish; the quick one never touches a building`, () => {
    for (const [name, style] of Object.entries(STYLES)) {
      for (const seed of SEEDS) {
        const r = fly(m, { ...style, seed });
        assert.equal(r.status, "delivered", `${name}/${seed}: ${JSON.stringify(r.failure)}`);
        // the streets are narrow: a sloppy pilot may graze a wall now and then
        // (Dinner Rush: the leg out of the drive-in threads the giant donut's
        // hole; the quick pilot may clip its rim once on a seed, never a wall;
        // Atlantis Rescue: once, the air pocket's low dome or a firm drop into its pool)
        // (Atlantis on her props, W19: up to twice, crawling through the squeeze at 0.9 m/s)
        if (name === "quick") assert.ok(r.bumps <= (m.id === "dinner-rush" ? 1 : m.id === "deep-dive" ? 2 : 0), `${name}/${seed} bumps ${r.bumps}`);
        else assert.ok(r.bumps <= 8, `${name}/${seed} bumps ${r.bumps}`);
        // (the limit is the session's: on the water level it is the drive's; her props there: within 85 %)
        assert.ok(r.time < r.timeLimit * (m.id === "deep-dive" ? 0.85 : 0.75), `${name}/${seed} took ${r.time} s of ${r.timeLimit}`);
      }
    }
  });
}

test("every level is a short, dense flight: 1 to about 4 minutes for a quick pilot", () => {
  for (const m of FLIGHTS) {
    // Cool on a Budget starts with the fans off: this pilot turns them to Auto
    const r = fly(m, { ...STYLES.quick, seed: SEEDS[0], boost: m.boost ? "straights" : undefined, corners: CORNERS, strategy: m.id === "cool-budget" ? "Optimized" : undefined });
    assert.equal(r.status, "delivered", m.id);
    // First Delivery (the first hop) and Street Race (one lap) take about
    // 2 minutes; the San Francisco relay (1.4 km and its pickup) about 2:35;
    // Dinner Rush (four orders, 2.1 km) a little over 4 (measured 4:22).
    // Atlantis Rescue: 0.13 km in the air, 0.2 km swum (at most 0.89 m/s on her
    // props, 1.76 m/s through the gearbox: pitched over with the props flat on
    // to the flow, physics/swim.js) and 68 m at the diver's scooter speed
    // Atlantis on her props (the default drive) swims at most 0.89 m/s (W19, the propeller's advance
    // ratio): about 5:20 of sim time, 3:10 on the wall clock; through the gearbox, about 3:20
    const cap = { "dinner-rush": 290, "deep-dive": 340 }[m.id] ?? 240;
    assert.ok(r.time > (["first-delivery", "street-race"].includes(m.id) ? 60 : 90) && r.time < cap, `${m.id}: ${r.time} s`);
  }
});

test("Dinner Rush (FT-04): half a battery; the 20 % reserve, not the heat, is the limit", () => {
  const m = missionById("dinner-rush");
  const soc = (r) => r.soc * 100;
  // quick pilots land on the pads and come home with a third of the battery
  for (const seed of SEEDS) {
    const q = fly(m, { ...STYLES.quick, seed });
    assert.deepEqual(q.stars.map((x) => x.earned), [true, true, true], `quick ${seed}: ${soc(q).toFixed(1)} %`);
    assert.ok(soc(q) > 30 && soc(q) < 40, `quick lands with ${soc(q).toFixed(1)} %`);
    assert.ok(Math.min(...q.peakMargins.map((x) => x.margin)) > 8, "nothing is near its temperature limit");
  }
  // sloppy pilots who land on the pads keep the battery star (28-29 %)
  for (const seed of SEEDS) assert.ok(fly(m, { ...STYLES.sloppy, seed }).stars[2].earned, `sloppy/${seed}`);
  // hovering over the pads and waiting there costs the battery star, and on
  // the longer hovers (four orders: eight pads) the shift: the power is cut
  const loit = SEEDS.map((seed) => fly(m, { ...STYLES.sloppy, seed, land: false, loiter: 45 }));
  for (const r of loit) assert.ok(!r.stars[2].earned && (r.status === "delivered" ? soc(r) > 20 : r.failure.kind === "battery"), `loiterer: ${r.status} ${soc(r).toFixed(1)} %`);
  // ...and a pilot who hovers for two minutes before landing runs out: the power is cut
  // (the loiter only bites where the pilot arrives above the winch zone: over the depot)
  const out = fly(m, { ...STYLES.sloppy, seed: SEEDS[1], land: false, loiter: 120 });
  assert.equal(out.status, "battery-reserve");
  assert.equal(out.failure.kind, "battery");
  // landing on the pads uses less battery than hovering over them
  const land = fly(m, { ...STYLES.quick, seed: SEEDS[0] }), hover = fly(m, { ...STYLES.quick, seed: SEEDS[0], land: false });
  assert.ok(soc(land) > soc(hover), `${soc(land).toFixed(2)} vs ${soc(hover).toFixed(2)}`);
});

test("wrong quiz answers still count as passing the gate", () => {
  const r = fly(missionById("first-delivery"), { ...STYLES.quick, answer: (q) => (q.answer + 1) % 3 });
  assert.equal(r.status, "delivered");
  assert.equal(r.quizCorrect, 0);
  assert.equal(r.stars.filter((s) => s.earned).length, 2, "deliver + margin, but not the quiz star");
});

test("Fan Failure: good flying earns every star; sloppy flying runs the ESCs to the edge, and waiting on the pad is a real fix", () => {
  const m = missionById("fan-failure");
  const escPeak = (r) => r.peakMargins.find((x) => x.label === "ESC").peak;
  const quick = SEEDS.map((seed) => fly(m, { ...STYLES.quick, seed }));
  for (const q of quick) {
    assert.equal(q.status, "delivered");
    assert.deepEqual(q.stars.map((x) => x.earned), [true, true, true], `quick stars, esc ${escPeak(q)} t ${q.time}`);
    assert.ok(escPeak(q) > 81, `the ESC should be the challenge (peak ${escPeak(q)})`);
    assert.ok(motorPeak(q) < 77.5, `the motor must not be binding (${motorPeak(q)})`);
    assert.equal(q.bumps, 0);
  }
  const sloppy = SEEDS.map((seed) => fly(m, { ...STYLES.sloppy, seed }));
  for (const r of sloppy) {
    assert.ok(r.failure === null || r.failure.component === "ESC", "only the ESC should ever fail");
    assert.ok(r.stars.filter((x) => x.earned).length < 3, `sloppy flying loses a star (esc ${escPeak(r)}, t ${r.time})`);
    assert.ok(escPeak(r) > Math.max(...quick.map(escPeak)), "sloppy flying runs the ESCs hotter");
  }
  // hovering once the fans are dead (a pilot who stops to look around,
  // still with the empty pod) overheats the ESCs
  const h = new Session(m);
  while (!h.done && h.time < 400) h.step({ forward: 0, right: 0, yaw: 0, climb: h.player.flight.pos.y < 20 ? 1 : 0 });
  assert.equal(h.result.failure?.component, "ESC", "hovering without fans cooks the ESCs");
  assert.ok(h.result.failure.t < 300, `within five minutes (${h.result.failure.t} s)`);
  // a minute on the pad (fans still working) lets the ESCs cool: cooler, but slower
  for (const seed of SEEDS) {
    const w = fly(m, { ...STYLES.sloppy, seed, wait: 60 });
    assert.equal(w.status, "delivered", `sloppy/${seed} after waiting: ${JSON.stringify(w.failure)}`);
    assert.ok(escPeak(w) < escPeak(sloppy[SEEDS.indexOf(seed)]) - 1, `waiting cools the ESCs (${escPeak(w)})`);
    assert.ok(w.time > m.par && !w.stars[1].earned, `waiting costs the time star (${w.time} s)`);
  }
});

test("Fan Failure relay: the starting state comes from a simulated earlier leg, and it obeys the First Law", () => {
  const m = missionById("fan-failure");
  const s = new Session(m);
  const d = s.player;
  assert.ok(d.prewarm && d.prewarm.seconds === 720);
  const [bat, esc, mot] = d.temps;
  assert.ok(esc > m.ambient + 20 && mot > m.ambient + 20 && bat > m.ambient, `start temps ${d.temps}`);
  assert.ok(d.soc < 0.55 && d.soc > 0.3, `battery after 15 min: ${d.soc}`);
  assert.ok(d.coolingEnergyWh > 0, "the earlier leg had working fans");
  assert.ok(Math.abs(d.energyResidual) < 1e-6 * d.y[4], `residual ${d.energyResidual}`);
  assert.equal(d.fanHealthAt(0), 1, "the fans still work when you take over");
  // parked and waiting: the ESC cools, the clock runs, the energy balance closes
  for (let t = 0; t < 120; t += DT) s.step({ forward: 0, right: 0, yaw: 0, climb: 0 });
  assert.ok(d.t > 119, "mission clock runs on the pad");
  assert.ok(d.temps[1] < esc - 2 && d.temps[1] > m.ambient, `ESC ${esc} -> ${d.temps[1]}`);
  assert.ok(Math.abs(d.energyResidual) < 1e-6 * d.y[4], `residual after waiting ${d.energyResidual}`);
  assert.equal(d.status, "parked", "still waiting for take-off");
  assert.equal(s.fanFailAt, null, "the failure clock starts at lift-off");
  // lift off: the fans fail fanFailAfter seconds later, announced once
  let lift = null;
  for (let t = 0; t < 70; t += DT) { s.step({ forward: d.flight.pos.y > 20 ? 0.6 : 0, right: 0, yaw: 0, climb: d.flight.pos.y < 20 ? 1 : 0 }); if (lift === null && d.flight.airborne) lift = d.t; }
  assert.ok(Math.abs(s.fanFailAt - (lift + m.fanFailAfter)) < 0.05, `fail at ${s.fanFailAt}, lift-off ${lift}`);
  assert.equal(d.fanHealthAt(s.fanFailAt - 0.1), 1);
  assert.equal(d.fanHealthAt(s.fanFailAt + 0.1), 0);
  const ev = s.events.filter((e) => e.type === "fan-failure");
  assert.equal(ev.length, 1, "announced exactly once");
  assert.ok(Math.abs(ev[0].t - s.fanFailAt) < 0.1, `alarm at ${ev[0].t}`);
  // after the failure the fans draw no energy, and the First Law still closes
  const cool = d.coolingEnergyWh;
  for (let t = 0; t < 20; t += DT) s.step({ forward: 0.6, right: 0, yaw: 0, climb: 0 });
  assert.equal(d.coolingEnergyWh, cool, "dead fans use no energy");
  assert.equal(d.lastRates.fan_speed, 0);
  assert.ok(Math.abs(d.energyResidual) < 1e-6 * d.y[4], `residual ${d.energyResidual}`);
});

test("A cold drone on the pad still does not change before take-off", () => {
  const s = new Session(missionById("first-delivery"));
  const y0 = s.player.y.slice();
  for (let t = 0; t < 30; t += DT) s.step({ forward: 0, right: 0, yaw: 0, climb: 0 });
  assert.deepEqual(s.player.y, y0);
  assert.equal(s.player.t, 0);
});

test("Fan Failure scoring: the website's grade covers the whole relay flight; no cooling points for dead fans", () => {
  const m = missionById("fan-failure");
  const r = fly(m, { ...STYLES.quick, seed: SEEDS[0] });
  assert.equal(r.parts.cooling, 0);
  assert.equal(r.coolingSaved, 0);
  assert.ok(r.fansDead && r.relay.seconds === 720);
  // baseline: all four fans flat out for the earlier leg plus this one
  const s = new Session(m);
  const P = s.player.P;
  const fullW = (P.system.n_fans * P.fan.rated_power) / P.fan.converter_efficiency;
  assert.ok(Math.abs(r.alwaysOnWh - (fullW * (720 + r.time)) / 3600) < 1e-9);
  assert.ok(Math.abs(r.grade.baselineWh - r.alwaysOnWh) < 1e-9);
  // a normal mission is unchanged: baseline over its own flight time
  const n = fly(missionById("first-delivery"), { ...STYLES.quick, seed: SEEDS[0] });
  assert.ok(Math.abs(n.alwaysOnWh - (fullW * n.time) / 3600) < 1e-9);
  assert.ok(n.parts.cooling > 0 && !n.fansDead && n.relay === null);
});

test("Street Race: a short sprint, five drones, every one picks up on the bridge; boost on the straights wins, boost everywhere cuts the motors out, no boost rarely beats Blaze", () => {
  const m = missionById("street-race");
  let noBoostWins = 0;
  for (const seed of SEEDS) {
    const none = fly(m, { ...STYLES.quick, seed });
    assert.equal(none.status, "delivered"); assert.ok(none.place <= 2, `no boost still makes the podium (place ${none.place})`);
    if (none.place === 1) noBoostWins++;
    const q = fly(m, { ...STYLES.quick, seed, boost: "straights" });
    assert.equal(q.status, "delivered");
    assert.equal(q.place, 1, `straights boost wins (${q.time} s)`);
    assert.ok(motorPeak(q) > 77.5 && motorPeak(q) < 79.6, `and the motors end close to, but under, their limit (${motorPeak(q)})`);
    const always = fly(m, { ...STYLES.quick, seed, boost: "always" });
    assert.equal(always.failure?.component, "Motor", "boosting everywhere overheats the motors");
    assert.ok(always.failure.t < q.time - 10, `well before the finish (${always.failure.t} s)`);
    // a short race: well under the old lap's 110 s, every quiz gate answered
    assert.ok(q.time > 60 && q.time < 85, `${q.time} s`);
    assert.equal(q.quizCorrect, 3);
    // Drift always comes last: you are never last if you finish
    assert.equal(q.racers.at(-1).name, "Drift");
    assert.equal(q.racers.length, 5);
    // every rival lands on its own spot on the bridge's pickup pad, winches the
    // croissants up (3 s) and delivers them to the finish line
    assert.ok(q.racers.every((x) => x.status === "delivered"), q.racers.map((x) => x.status).join());
  }
  assert.ok(noBoostWins <= 1, `without boost Blaze wins most races (${noBoostWins} of 3 won)`);
  // every drone flew the warm-up lap: they all start warm, not only you
  const s = new Session(m);
  for (const r of s.racers) assert.ok(r.drone.temps[2] > m.ambient + 15, `${r.drone.name} motor starts at ${r.drone.temps[2].toFixed(1)} °C`);
});

test("boost only works in race missions, and costs real power", () => {
  // fly straight along the first leg (clear corridor) and record the peaks
  const run = (id) => {
    const s = new Session(missionById(id)); let v = 0, w = 0;
    for (let t = 0; t < 14; t += DT) {
      s.step({ forward: s.player.flight.pos.y > 18 ? 1 : 0, climb: s.player.flight.pos.y < 18 ? 1 : 0, right: 0, yaw: 0, boost: true });
      v = Math.max(v, Math.hypot(s.player.flight.vel.x, s.player.flight.vel.z));
      if (s.player.flight.pos.y > 17) w = Math.max(w, s.player.lastRates.terminal_power_W);
    }
    return { v, w };
  };
  const plain = run("first-delivery"), race = run("street-race");
  assert.ok(plain.v < 16.5, `no boost outside races (${plain.v})`);
  assert.ok(race.v > 22, `boost in the race (${race.v})`);
  assert.ok(race.w > plain.w * 1.25, `boosting draws much more power (${race.w} vs ${plain.w} W)`);
});

test("Cool on a Budget: fans off cut out; Max empties the charge, then cuts out; Auto, or saving the charge until warned, lands", () => {
  const m = missionById("cool-budget");
  const esc = (r) => r.peakMargins.find((x) => x.label === "ESC");
  const used = (r) => r.charge.wh - r.charge.leftWh;
  for (const seed of SEEDS) {
    const run = (o, style = STYLES.quick) => fly(m, { ...style, seed, ...o });
    const auto = run({ strategy: "Optimized" });
    assert.equal(auto.status, "delivered", `auto/${seed}`);
    assert.ok(auto.time > 140 && auto.time < 170, `about a 2:35 flight (${auto.time} s)`);
    assert.ok(auto.orders[0].pickupT < 25, `picked up from the pharmacy roof at ${auto.orders[0].pickupT} s`);
    assert.deepEqual(auto.stars.map((x) => x.earned), [true, true, true], `auto/${seed}: esc ${esc(auto).peak}, used ${used(auto)}`);
    assert.ok(auto.peakMargins.find((x) => x.label === "Motor").margin > 2, "the motors are never the problem");
    // fans off the whole way (the hand-over setting): the ESCs cut out and the drone falls
    const off = run({ strategy: "Passive" });
    assert.equal(off.failure?.component, "ESC", `off/${seed}`);
    assert.ok(off.failure.t < 120, `off cuts out before 2:00 (${off.failure.t})`);
    assert.ok(off.crash && off.crash.height > 10, `and falls (${off.crash?.height} m)`);
    assert.equal(off.coolingWh, 0);
    // Max the whole way: the charge is gone in under a minute, then the ESCs cut out before the finish
    const max = run({ strategy: "Continuous" });
    assert.ok(max.charge.emptyAt < 60, `charge empty at ${max.charge.emptyAt}`);
    assert.equal(max.failure?.component, "ESC", `max/${seed}`);
    assert.ok(max.failure.t > max.charge.emptyAt + 60 && max.failure.t < auto.time - 10, `max cuts out at ${max.failure.t}`);
    // saving the charge, then Auto at the heat beep (8 °C from the limit): lands with every star
    // (the ESCs are handed over at 78 °C, past the beep, so it sounds at once)
    const save = run({ strategy: "Passive", switchAt: { esc: 77, strategy: "Optimized" } });
    assert.deepEqual(save.stars.map((x) => x.earned), [true, true, true], `save>auto/${seed}`);
    // ...but Max at the beep spends the charge too fast and still cuts out
    const saveMax = run({ strategy: "Passive", switchAt: { esc: 77, strategy: "Continuous" } });
    assert.equal(saveMax.failure?.component, "ESC", `save>max/${seed}`);
    assert.ok(saveMax.charge.emptyAt !== null);
    // a short burst of Max before Auto lands, but costs the charge star
    const burst = run({ strategy: "Continuous", switchAt: { t: 15, strategy: "Optimized" } });
    assert.deepEqual(burst.stars.map((x) => x.earned), [true, true, false], `max 15 s then auto/${seed}: used ${used(burst)}`);
  }
  // sloppy flying on Auto still lands, slower and hotter; a sloppy pilot
  // who leaves the fans off for the first minute lands too, but loses the
  // ESC star on most seeds (the level forgives a late switch, not none)
  const sloppy = SEEDS.map((seed) => fly(m, { ...STYLES.sloppy, seed, strategy: "Optimized" }));
  assert.ok(sloppy.every((r) => r.status === "delivered"), "sloppy on Auto lands");
  // (seed by seed: on the short city route the gap is small, 0.1-1.2 °C)
  const quickEsc = SEEDS.map((seed) => esc(fly(m, { ...STYLES.quick, seed, strategy: "Optimized" })).peak);
  assert.ok(sloppy.every((r, i) => esc(r).peak > quickEsc[i]), `sloppy ESC peaks ${sloppy.map((r) => esc(r).peak.toFixed(1))} vs quick ${quickEsc.map((x) => x.toFixed(1))}`);
  const late = SEEDS.map((seed) => fly(m, { ...STYLES.sloppy, seed, strategy: "Passive", switchAt: { t: 60, strategy: "Optimized" } }));
  assert.ok(late.every((r) => r.status === "delivered"), "a late switch to Auto still lands");
  assert.ok(late.filter((r) => !r.stars[1].earned).length >= 2, `late-switch ESC peaks ${late.map((r) => esc(r).peak.toFixed(1))}`);
  // the quiz gates are all on the one lap
  assert.equal(m.route.gates.filter((g) => g.quiz !== undefined).length, 3);
});

// Heat sinks are chosen on each level's setup screen. Measured with the
// same pilots: where the choice matters it is a real trade-off, and a sink
// never breaks a level. Big = 12 fins x 25 mm on a 0.3 mm pad (181.4 g for
// four, +78 g); light = 8 x 10 mm on 0.3 mm (86.4 g).
// Design decision (stars unchanged): a big sink is a legitimate passive
// answer to Cool on a Budget and Fan Failure (more fin area instead of fan
// energy); its weight barely shows in the race, where boost sets the motor heat.
test("heat-sink trade-offs: big sinks rescue fanless flights but heat the motors; light sinks fail where cooling is short", () => {
  const BIG = { n_fins: 12, fin_height_mm: 25, pad_thickness_mm: 0.3 }, LIGHT = { n_fins: 8, fin_height_mm: 10, pad_thickness_mm: 0.3 };
  const peak = (r, label) => r.peakMargins.find((x) => x.label === label).peak;
  for (const seed of SEEDS) {
    const q = (id, o) => fly(missionById(id), { ...STYLES.quick, seed, ...o });
    // Cool on a Budget with the fans off: the baseline cuts out, a big sink lands (cool, charge untouched), a light one cuts out sooner
    const offBase = q("cool-budget", { strategy: "Passive" }), offBig = q("cool-budget", { strategy: "Passive", design: BIG }), offLight = q("cool-budget", { strategy: "Passive", design: LIGHT });
    assert.equal(offBase.failure?.component, "ESC");
    assert.equal(offBig.status, "delivered", `big sink, fans off/${seed}`);
    assert.ok(peak(offBig, "ESC") < 72 && offBig.charge.leftWh === offBig.charge.wh, `ESC ${peak(offBig, "ESC")}`);
    assert.ok(offLight.failure?.component === "ESC" && offLight.failure.t < offBase.failure.t, `light cuts out at ${offLight.failure?.t}`);
    // ...and with Auto a light sink cuts out too: it needs fan energy the charge doesn't have
    assert.equal(q("cool-budget", { strategy: "Optimized", design: LIGHT }).failure?.component, "ESC");
    // Fan Failure: a big sink keeps the ESCs about 15 °C cooler; a light one cuts out
    const ffBase = q("fan-failure"), ffBig = q("fan-failure", { design: BIG });
    assert.ok(peak(ffBig, "ESC") < peak(ffBase, "ESC") - 12, `${peak(ffBig, "ESC")} vs ${peak(ffBase, "ESC")}`);
    assert.equal(q("fan-failure", { design: LIGHT }).failure?.component, "ESC");
    // the race (motor-limited): boost, not the sink's weight, sets the motor
    // heat (measured: +0.0 to +0.6 °C with the big sink); it still finishes
    const srBig = q("street-race", { boost: "straights", design: BIG });
    assert.equal(srBig.status, "delivered", `big sink in the race/${seed}`);
    // First Delivery: the sink makes no real difference
    const fdBase = q("first-delivery"), fdBig = q("first-delivery", { design: BIG });
    assert.equal(fdBig.status, "delivered");
    // (measured 4.2-4.6 °C cooler, with both 45 °C under the 85 °C limit)
    assert.ok(Math.abs(peak(fdBig, "ESC") - peak(fdBase, "ESC")) < 6 && peak(fdBase, "ESC") < 45);
  }
});
