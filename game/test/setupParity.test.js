// The water level's setup screen (src/ui/droneSetup.js): every number it
// shows for every setup on offer (8 kits x her props, the gearbox at 3:1,
// 5:1 and 8:1, the Naviator's eight rotors) against the Python reference
// model (aerotherm_model/aquatic.py, written by make_setup_reference.py).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { diveSetupSheet, ALL_KITS, GEAR_OPTIONS, DEFAULT_GEAR, kitOf, kitParts, kitLabel, refitPreset, refitFlightOptions, kitFacts, kitCard, POTTINGS, HULLS, SETUP_BATTERY_C } from "../src/sim/refit.js";
import { REFITS, withDrive, refitMass, GEARED } from "../src/physics/aquatic.js";
import { MISSIONS } from "../src/sim/missions.js";
import { Session } from "../src/sim/session.js";

const ref = JSON.parse(readFileSync(new URL("./setup_reference.json", import.meta.url)));
const close = (a, b, rel, abs, what) => assert.ok(Math.abs(a - b) <= abs + rel * Math.abs(b), `${what}: ${a} vs ${b}`);
const M = MISSIONS.find((m) => m.id === "deep-dive");

test("the kit's three choices: eight kits, named by their changes from the standard one, each a preset of the model", () => {
  assert.deepEqual(ALL_KITS, ["filled", "aluminium", "fans", "fans+aluminium", "unfilled", "unfilled+aluminium", "unfilled+fans", "unfilled+fans+aluminium"]);
  for (const potting of POTTINGS) for (const fans of [false, true]) for (const hull of HULLS) {
    const kit = kitOf({ potting, fans, hull }), r = REFITS[kit];
    assert.ok(r, kit);
    assert.deepEqual(kitParts(kit), { potting, fans, hull });
    assert.deepEqual([r.potting, r.fans, r.hull], [potting, fans, hull]);
    // nothing else differs from the standard kit
    const { name: _n, potting: _p, fans: _f, hull: _h, ...rest } = r, { name: _n0, potting: _p0, fans: _f0, hull: _h0, ...rest0 } = REFITS.filled;
    assert.deepEqual(rest, rest0);
    assert.equal(refitPreset(kit), r);
    assert.ok(kitLabel(kit).length > 0);
    assert.ok(kitCard(kit).title.length > 0, `a card for ${kit}`);
  }
  assert.equal(kitOf(), "filled");
  assert.equal(kitLabel("unfilled+fans+aluminium"), "Unfilled potting, IP68 fans, aluminium hull");
  assert.throws(() => refitPreset("none"), /cannot dive/);
  assert.throws(() => refitPreset("filled+fans"), /Unknown refit kit/);
});

test("the gearbox's water ratio: 3, 5 or 8, the standard 5 when none is given; only the ratio changes; her props and the Naviator take none", () => {
  assert.deepEqual(GEAR_OPTIONS, [3, 5, 8]); assert.equal(DEFAULT_GEAR, 5);
  for (const g of GEAR_OPTIONS) {
    const r = refitPreset("filled", "geared", g);
    assert.equal(r.gear_ratio, g);
    assert.deepEqual({ ...r, gear_ratio: 0 }, { ...withDrive(REFITS.filled, "geared"), gear_ratio: 0 });
    // the same mass at every ratio (TJ-FlyingFish's 45 g unit, W20), and the same air path
    assert.equal(refitMass(r), refitMass(withDrive(REFITS.filled, "geared")));
    assert.equal(r.gear_eta_air, GEARED.gear_eta_air); assert.equal(r.gear_eta_water, GEARED.gear_eta_water);
  }
  assert.equal(refitPreset("filled", "geared").gear_ratio, 5);
  assert.throws(() => refitPreset("filled", "geared", 4), /Unknown water gear/);
  assert.throws(() => withDrive(REFITS.filled, "geared", 1), /reduces/);
  assert.equal(refitPreset("filled", "direct", 8).gear_ratio, 1);
  assert.equal(refitPreset("filled", "coaxial", 8).gear_ratio, 1);
  // the flight's options, and the flight itself
  assert.equal(refitFlightOptions(M, "filled", "geared", 8).gear, 8);
  assert.equal(refitFlightOptions(M, "filled", "geared").gear, 5);
  assert.equal(refitFlightOptions(M, "fans+aluminium", "direct", 8).gear, null);
  for (const g of GEAR_OPTIONS) {
    const s = new Session(M, { refit: "filled", drive: "geared", gear: g });
    assert.equal(s.gear, g); assert.equal(s.player.refit.gear_ratio, g); assert.equal(s.player.gear, g);
    assert.equal(s.par, { 3: 250, 5: 230, 8: 220 }[g]); assert.equal(s.timeLimit, 360);
    close(s.player.swim.maxSpeed, diveSetupSheet({ drive: "geared", gear: g }).top, 0, 0.006, `the flight's top speed at ${g}:1`);
  }
  const d = new Session(M, { refit: "unfilled+aluminium", drive: "direct", gear: 8 });
  assert.equal(d.gear, null); assert.equal(d.player.refit.gear_ratio, 1); assert.equal(d.par, 340);
  assert.equal(d.player.refit.potting, "unfilled"); assert.equal(d.player.refit.hull, "aluminium");
});

test("every setup on offer: the sheet's numbers are the Python model's", () => {
  assert.equal(ref.setups.length, 40 + 8 * 16);   // her props: 8 kits x 5 drives; water props: 8 kits x 4 sizes x 4 gears
  assert.equal(ref.battery_C, SETUP_BATTERY_C);
  const seen = new Set();
  for (const p of ref.setups) {
    const what = `${p.kit} ${p.drive}${p.gear ? ` ${p.gear}:1` : ""} ${p.prop} in`;
    const s = diveSetupSheet({ drive: p.drive, gear: p.gear, kit: p.kit, prop: p.prop }, { ambient: ref.air });
    seen.add(`${s.kit}|${s.drive}|${s.gear}|${s.prop}`);
    assert.equal(s.motors, p.motors, what);
    // the top speed is tabulated in 5 mm/s steps in the game (swim.js), solved to 1e-9 in Python
    close(s.top, p.top, 0, 1e-6, `${what} top speed`);
    close(s.drag, p.drag, 1e-6, 0, `${what} drag`);
    close(s.phaseA, p.phase_A, 1e-6, 1e-6, `${what} phase current`);
    close(s.duty, p.duty, 1e-6, 1e-6, `${what} duty`);
    close(s.advance, p.advance, 1e-6, 1e-6, `${what} advance ratio`);
    close(s.propEff, (p.thrust_N * p.top) / p.prop_W, 1e-6, 0, `${what} prop efficiency`);
    close(s.motorRpm, p.motor_rpm, 1e-6, 1e-3, `${what} motor rpm`);
    close(s.gearLossW, p.motors * p.gear_loss_W, 1e-6, 1e-6, `${what} gear loss`);
    close(s.powerW, p.total_power_W, 1e-6, 1e-3, `${what} battery power`);
    close(s.motorSteadyC, p.motor_C, 0, 1e-4, `${what} motor steady`);
    close(s.escSteadyC, p.esc_C, 0, 1e-4, `${what} ESC steady`);
    close(s.packA, p.battery_current_A, 1e-6, 1e-4, `${what} pack current`);
    close(s.batteryHeatW, p.battery_heat_W, 1e-6, 1e-4, `${what} battery heat`);
    close(s.batteryToSeaW, p.battery_rejection_W, 1e-6, 1e-6, `${what} battery to the sea`);
    close(s.batteryWarmCPerMin, ((p.battery_heat_W - p.battery_rejection_W) / p.battery_cap) * 60, 1e-6, 1e-6, `${what} battery warming`);
    close(s.sealKW, p.seal_K_W, 1e-9, 0, `${what} seal`);
    close(s.mass, p.mass, 1e-12, 0, `${what} mass`);
    if (p.prop !== 15) { assert.equal(s.air, null, `${what}: water props, no air side`); assert.equal(p.hover, null); continue; }
    close(s.air.mass, p.mass, 1e-12, 0, `${what} mass`);
    close(s.air.throttle, p.throttle, 1e-9, 0, `${what} hover throttle`);
    close(s.air.thrustToWeight, p.thrust_to_weight, 1e-9, 0, `${what} T/W`);
    close(s.air.hoverPowerW, p.hover.hover_power_W, 1e-6, 1e-3, `${what} hover power`);
    // the hover: the game's fixed-step RK4 (0.1 s) against solve_ivp; the crossings are read between 1 s rows
    for (const [k, pk] of [["motorLimitS", "motor_s"], ["escLimitS", "esc_s"], ["batteryLimitS", "battery_s"]]) {
      if (p.hover[pk] === null) assert.equal(s.air[k], null, `${what} ${k}: never in ${ref.hover_s} s`);
      else close(s.air[k], p.hover[pk], 0, 0.25, `${what} ${k}`);
    }
    close(s.air.motorEndC, p.hover.motor_end_C, 0, 0.02, `${what} motor after the hover`);
    close(s.air.escEndC, p.hover.esc_end_C, 0, 0.02, `${what} ESC after the hover`);
  }
  // every kit with every drive and ratio the screen offers was checked
  for (const kit of ALL_KITS) for (const [d, g] of [["direct", null], ["geared", 3], ["geared", 5], ["geared", 8], ["coaxial", null]]) assert.ok(seen.has(`${kit}|${d}|${g}|15`), `${kit} ${d} ${g}`);
  for (const kit of ALL_KITS) for (const prop of [6, 8, 10, 12]) for (const [d, g] of [["direct", null], ["geared", 3], ["geared", 5], ["geared", 8]]) assert.ok(seen.has(`${kit}|${d}|${g}|${prop}`), `${kit} ${d} ${g} ${prop} in`);
});

test("what each choice does, by the model (the trade-offs the screen states)", () => {
  const S = (o) => diveSetupSheet(o);
  // the gear: faster, and the battery pays; the props' efficiency is the same at every ratio (the top speed sits at the same advance ratio)
  const g = GEAR_OPTIONS.map((x) => S({ drive: "geared", gear: x }));
  assert.ok(g[0].top < g[1].top && g[1].top < g[2].top);
  assert.deepEqual(g.map((x) => +x.top.toFixed(2)), [1.36, 1.76, 2.2]);
  assert.ok(g[0].batteryHeatW < g[1].batteryHeatW && g[1].batteryHeatW < g[2].batteryHeatW);
  assert.deepEqual(g.map((x) => Math.round(x.batteryHeatW)), [32, 79, 214]);
  assert.deepEqual(g.map((x) => Math.round(x.powerW)), [1152, 1807, 2967]);
  for (const x of g) close(x.propEff, g[0].propEff, 1e-3, 0, "prop efficiency at the top speed");
  assert.equal(Math.round(g[0].propEff * 100), 31);
  // 3:1 and 5:1 are bound by the 30 A limit, 8:1 by the supply voltage
  assert.deepEqual(g.map((x) => x.voltageBound), [false, false, true]);
  assert.ok(g[2].phaseA < 30 && Math.abs(g[0].phaseA - 30) < 0.05);
  // the gear changes nothing in the air
  for (const k of ["mass", "throttle", "motorLimitS", "escLimitS"]) assert.equal(g[0].air[k], g[2].air[k], k);
  // the potting: unfilled, a motor flat out would settle far over its 80 °C limit, and heats sooner in the air
  const f = S({ drive: "direct" }), u = S({ drive: "direct", kit: "unfilled" });
  assert.ok(f.motorSteadyC < 60 && u.motorSteadyC > 160, `${f.motorSteadyC} ${u.motorSteadyC}`);
  assert.ok(u.sealKW > 4 * f.sealKW);
  assert.ok(u.air.motorLimitS < f.air.motorLimitS - 30);
  assert.equal(u.top, f.top);
  // the fans: the ESCs last longer in the air, for 80 g
  const fa = S({ drive: "direct", kit: "fans" });
  assert.ok(fa.air.escLimitS > f.air.escLimitS + 150, `${fa.air.escLimitS} vs ${f.air.escLimitS}`);
  close(fa.air.mass - f.air.mass, 0.08, 0, 0.005, "the fans' mass");
  assert.equal(fa.motorSteadyC, f.motorSteadyC);
  // the hull: aluminium is heavier and deeper-rated; it hardly helps the battery (the still air inside is the bottleneck)
  const al = S({ drive: "direct", kit: "aluminium" });
  close(al.air.mass - f.air.mass, 0.26, 0, 0.005, "the aluminium hull's mass");
  assert.ok(al.batteryG > f.batteryG && al.batteryG < 1.15 * f.batteryG, `${al.batteryG} vs ${f.batteryG}`);
  assert.ok(al.air.motorLimitS < f.air.motorLimitS);
  assert.equal(al.depthRating, "400 m"); assert.equal(f.depthRating, "70–140 m");
  // kitFacts and the sheet agree on the air side
  assert.equal(kitFacts("fans+aluminium", { drive: "coaxial" }).mass, S({ drive: "coaxial", kit: "fans+aluminium" }).air.mass);
});
