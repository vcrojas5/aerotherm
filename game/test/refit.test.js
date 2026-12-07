// The waterproof refit step (src/sim/refit.js, src/render/refitParts.js):
// the kit -> the preset the flight gets, the build sheet's masses against
// the model's refitMass, the trade-off numbers against the spec
// (docs/aquatic_model.md §5, §8), the "no dive unsealed" rule, and the
// refit geometry against the spec's dimensions.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  REFIT_KITS, DEFAULT_REFIT, needsRefit, refitPreset, refitFlightOptions, refitFor, kitFacts, kitCard, refitSteps,
  buildSheetMass, sealedKit, stepDone, podFacts, herFacts,
} from "../src/sim/refit.js";
import { REFITS, refitMass, hoverThrottle, displacedVolume, withDrive, naviatorParams } from "../src/physics/aquatic.js";
import { makeParams, aircraftMass } from "../src/physics/params.js";
import { MISSIONS } from "../src/sim/missions.js";
import { refitLayout, refitBranches, TANK_D } from "../src/render/refitParts.js";
import { layout } from "../src/render/droneParts.js";

const P = makeParams();
const allDone = (steps, drive = "direct") => {
  const d = {};
  for (const st of steps) {
    if (st.kind === "remove") for (const r of st.remove) d[`${st.id}:${r.type}`] = true;
    else if (st.kind === "choose") d[st.id] = drive;
    else d[st.id] = st.slots.length;
  }
  return d;
};

test("kits are the model's presets; her unchanged drone is never one", () => {
  assert.deepEqual(REFIT_KITS, ["filled", "unfilled", "fans", "aluminium"]);
  assert.equal(DEFAULT_REFIT, "filled");
  for (const k of REFIT_KITS) assert.equal(refitPreset(k), REFITS[k]);
  assert.throws(() => refitPreset("none"), /cannot dive/);
  assert.throws(() => refitPreset("titanium"), RangeError);
  // each non-standard kit changes exactly one thing from the standard (§8)
  const base = REFITS.filled, keys = ["potting", "fans", "hull", "ballast", "pod"];
  for (const k of ["unfilled", "fans", "aluminium"]) {
    const diff = keys.filter((x) => REFITS[k][x] !== base[x]);
    assert.equal(diff.length, 1, `${k} differs in ${diff}`);
  }
});

test("the choice reaches the flight as a plain preset name", () => {
  const m = { id: "w", refit: true, defaultStrategy: "Optimized", payload: 2.0, ambient: 41.9 };
  for (const k of REFIT_KITS) {
    const o = refitFlightOptions(m, k);
    assert.equal(o.refit, k);
    assert.equal(typeof o.refit, "string");
    assert.equal(REFITS[o.refit], refitPreset(k));
    assert.equal(o.strategy, "Optimized");
    assert.equal(o.design, null);
  }
  assert.throws(() => refitFlightOptions(m, "none"));
  // the renderer: the chosen kit on the water level, the standard if none came, nothing elsewhere
  assert.equal(refitFor(m, { refit: "aluminium" }), "aluminium");
  assert.equal(refitFor(m, {}), "filled");
  assert.equal(refitFor({ ...m, refit: undefined, aquatic: true }, null), "filled");
  assert.equal(refitFor({ id: "x" }, { refit: "fans" }), null);
});

test("only the water level has the refit step", () => {
  assert.equal(needsRefit({ aquatic: true }), true);
  assert.equal(needsRefit({ refit: true }), true);
  assert.equal(needsRefit({ refit: "filled" }), false);   // the flag, not a kit name
  assert.equal(needsRefit(null), false);
  for (const m of MISSIONS) assert.equal(needsRefit(m), !!(m.aquatic || m.refit === true), m.id);
  for (const m of MISSIONS.filter((x) => x.map !== "atlantis")) assert.equal(needsRefit(m), false, `${m.id} is an air level`);
});

test("the build sheet sums to the model's refitMass for every kit", () => {
  for (const k of REFIT_KITS) {
    const steps = refitSteps(k, P);
    assert.ok(Math.abs(buildSheetMass(steps, {}, P) - aircraftMass(P, false)) < 1e-12, "starts at her empty drone");
    const full = buildSheetMass(steps, allDone(steps), P);
    assert.ok(Math.abs(full - refitMass(REFITS[k], P)) < 1e-9, `${k}: ${full} vs ${refitMass(REFITS[k], P)}`);
    assert.ok(Math.abs(full - kitFacts(k).mass) < 1e-9);
  }
  // the gearbox drive adds its step and its four units: the sheet still sums to the model's mass
  for (const k of REFIT_KITS) {
    const steps = refitSteps(k, P, { drive: "geared" });
    const full = buildSheetMass(steps, allDone(steps, "geared"), P);
    assert.ok(Math.abs(full - refitMass(withDrive(REFITS[k], "geared"), P)) < 1e-9, `${k} geared: ${full}`);
    assert.ok(Math.abs(full - kitFacts(k, { drive: "geared" }).mass) < 1e-9);
    assert.ok(Math.abs(full - refitMass(REFITS[k], P) - 4 * 0.085) < 1e-9, "4 x (45 g gearbox + 40 g servo)");
  }
  // the Naviator layout (W22) adds its lower rotors: the sheet sums to the model's mass with 8 branches
  for (const k of REFIT_KITS) {
    const steps = refitSteps(k, P, { drive: "coaxial" });
    const full = buildSheetMass(steps, allDone(steps, "coaxial"), P), r = withDrive(REFITS[k], "coaxial");
    assert.ok(Math.abs(full - refitMass(r, naviatorParams(P))) < 1e-9, `${k} coaxial: ${full}`);
    assert.ok(Math.abs(full - kitFacts(k, { drive: "coaxial" }).mass) < 1e-9);
    // one of her branches (motor, ESC, prop, sink) and its potting, per arm; its fan too if the kit keeps fans
    const unit = (aircraftMass(naviatorParams(P), false) - aircraftMass(P, false)) / 4 - (r.fans ? 0 : P.fan.mass) + r.potting_mass_per_motor;
    assert.ok(Math.abs(full - refitMass(REFITS[k], P) - 4 * unit) < 1e-9, `${k}: 4 units of ${unit} kg`);
  }
  // R9 (docs/aquatic_model.md §8): the standard kit's Naviator is +1.015 kg
  assert.ok(Math.abs(kitFacts("filled", { drive: "coaxial" }).massDelta - 1.0154) < 0.001);
  // §5.1: 5.705 -> 7.085 kg for the standard refit
  assert.ok(Math.abs(refitMass(REFITS.filled) - 7.085) < 0.001);
  assert.ok(Math.abs(herFacts().mass - 5.705) < 0.001);
  // aluminium +260 g, fans kept +80 g (§8 R3b, R2b)
  assert.ok(Math.abs(kitFacts("aluminium").massDelta - 0.26) < 1e-9);
  assert.ok(Math.abs(kitFacts("fans").massDelta - 0.08) < 1e-9);
});

test("the essential parts: strip motors, fans, shell; fit hull, four potted motors, tank, pod", () => {
  const steps = refitSteps("filled", P);
  // the water drive is chosen after the motors; the gearbox drive then fits its units
  assert.deepEqual(steps.map((s) => s.id), ["strip", "drybox", "motors", "drive", "ballast", "pod"]);
  assert.deepEqual(refitSteps("filled", P, { drive: "direct" }).map((s) => s.id), ["strip", "drybox", "motors", "drive", "ballast", "pod"]);
  const g = refitSteps("filled", P, { drive: "geared" });
  assert.deepEqual(g.map((s) => s.id), ["strip", "drybox", "motors", "drive", "gearbox", "ballast", "pod"]);
  assert.deepEqual([g[4].piles[0].type, g[4].slots.length], ["gearbox", 4]);
  const ch = steps[3];
  assert.equal(ch.kind, "choose");
  assert.deepEqual(ch.options.map((o) => o.id), ["direct", "geared", "coaxial"]);
  const c = refitSteps("filled", P, { drive: "coaxial" });
  assert.deepEqual(c.map((s) => s.id), ["strip", "drybox", "motors", "drive", "coax", "ballast", "pod"]);
  assert.deepEqual([c[4].piles[0].type, c[4].slots.length, c[4].piles[0].potting], ["coaxrotor", 4, "filled"]);
  // the cards are the model's: the gearbox swims about twice as fast on about a third of the current
  assert.ok(ch.facts.geared.topSpeed / ch.facts.direct.topSpeed > 1.9 && ch.facts.geared.currentA < 0.35 * ch.facts.direct.currentA);
  assert.deepEqual(steps[0].remove.map((r) => [r.type, r.n]), [["prop", 4], ["motor", 4], ["fan", 4], ["shell", 1]]);
  assert.equal(steps[0].remove[0].keep, true, "the props are kept: they go back on");
  assert.deepEqual(steps.slice(1).filter((s) => s.kind === "install").map((s) => [s.piles[0].type, s.slots.length]), [["hull", 1], ["potted", 4], ["tank", 1], ["rescuepod", 1]]);
  // the potting the motor step offers follows the kit
  assert.equal(refitSteps("unfilled", P)[2].piles[0].potting, "unfilled");
  assert.match(refitSteps("aluminium", P)[1].piles[0].label, /Aluminium/);
});

test("no dive unsealed: the flight can't start until every step is done", () => {
  const steps = refitSteps("fans", P);
  assert.throws(() => sealedKit("fans", steps, {}), /Not sealed/);
  const d = allDone(steps);
  assert.equal(sealedKit("fans", steps, d), "fans");
  for (const st of steps) {
    const partial = { ...d };
    if (st.kind === "remove") delete partial[`${st.id}:${st.remove[1].type}`];
    else if (st.kind === "choose") delete partial[st.id];
    else partial[st.id] = st.slots.length - 1;
    assert.equal(stepDone(st, partial), false);
    assert.throws(() => sealedKit("fans", steps, partial), new RegExp(st.title));
  }
  assert.throws(() => sealedKit("none", steps, d));
});

test("trade-off numbers match the spec (§5.1, §8, RC-6)", () => {
  const f = kitFacts("filled"), u = kitFacts("unfilled"), fa = kitFacts("fans"), al = kitFacts("aluminium");
  assert.equal(f.ambient, 41.9);
  assert.ok(Math.abs(f.throttle - 0.6943) < 1e-4, f.throttle);
  assert.ok(Math.abs(f.hoverPowerW - 922) < 1, f.hoverPowerW);
  assert.ok(Math.abs(f.thrustToWeight - 1.479) < 0.001);
  assert.equal(Math.round(f.motorLimitS), 112);               // spec: 112 s (potting heat capacity, W18)
  assert.equal(Math.round(u.motorLimitS), 77);                // spec: 77 s
  assert.ok(Math.abs(f.escLimitS - 328) < 1, f.escLimitS);    // spec: 328 s (first logged second)
  assert.ok(Math.abs(f.motorEndC - 91.3) < 0.15);             // spec: steady 91.3 °C
  assert.ok(Math.abs(u.motorEndC - 128) < 0.5);               // spec: 128 °C
  assert.ok(Math.abs(f.sealKW - 0.166) < 0.001 && Math.abs(u.sealKW - 0.83) < 0.005);
  assert.ok(Math.abs(f.batteryG - 0.174) < 0.001);            // §7: 0.258 -> 0.174 W/K
  // the fans kit keeps the ESCs cooler in air; its own +80 g is in its throttle
  assert.ok(fa.escLimitS > f.escLimitS + 150 && fa.throttle > f.throttle);
  // neutral at half tank, +2.0 N with it blown (§5.2); aluminium sinks even blown
  assert.ok(Math.abs(f.netHalfN) < 0.01, f.netHalfN);
  assert.ok(Math.abs(f.netBlownN - 2.0) < 0.05);
  assert.ok(al.netBlownN < 0 && al.netHalfN < f.netHalfN);
  // her drone: 57 % hover; the refit's 69 %
  assert.ok(Math.abs(herFacts().throttle - 0.5697) < 1e-4);
  // the cards show these same numbers
  assert.deepEqual(kitCard("filled").key, [["Motors 80 °C", "112 s"], ["ESCs 85 °C", `${Math.round(f.escLimitS)} s`]]);
  assert.equal(kitCard("unfilled").key[0][1], "77 s");
  assert.equal(kitCard("fans").key[1][1], "+80 g");
  assert.equal(kitCard("aluminium").key[1][1], `−${Math.abs(al.netBlownN).toFixed(1)} N`);
  // the pod (§5.2): 2.37 L, 845 kg/m³, 0.43 kg heavier once handed over
  const pod = podFacts();
  assert.ok(Math.abs(pod.density - 845) < 1 && Math.abs(pod.heavierAfterDropKg - 0.426) < 0.001);
});

test("refit geometry follows the spec's dimensions and fits", () => {
  const R = REFITS.filled, L = refitLayout(P, R), base = layout(P);
  assert.equal(L.R, 0.1143 / 2);
  assert.ok(Math.abs(2 * L.half - (0.300 + 2 * 0.027)) < 1e-12, "tube + two flanges");
  // slung under the bottom plate (props above the hull, §5.2) and clear of the ground
  assert.ok(L.hullY + L.R <= -0.014 - 0.003);
  assert.ok(L.podY - L.podR > base.groundY + 0.005, `pod bottom ${L.podY - L.podR} vs ground ${base.groundY}`);
  assert.ok(base.propY > L.hullY + L.R);
  // the pod capsule holds exactly the spec's 2.367 L
  const v = Math.PI * L.podR ** 2 * L.podLen + (4 / 3) * Math.PI * L.podR ** 3;
  assert.ok(Math.abs(v - R.pod_volume) < 1e-9);
  // the tank is 400 ml and fits the 101.6 mm bore; battery, ESCs and tank don't overlap along the tube
  assert.ok(Math.abs((Math.PI / 4) * TANK_D ** 2 * L.tankL - R.tank_volume) < 1e-12);
  assert.ok(TANK_D / 2 + 0.006 < L.Ri);
  assert.ok(Math.hypot(P.battery.width / 2, P.battery.height / 2 + 0.004) < L.Ri, "battery section fits the bore");
  const tankFront = L.tankZ - L.tankL / 2, tankBack = L.tankZ + L.tankL / 2;
  const batFront = L.batteryZ - P.battery.length / 2, batBack = L.batteryZ + P.battery.length / 2;
  assert.ok(tankFront > -L.escZ + 0.004 && tankBack < batFront && batBack < L.escZ - 0.004);
  // two 40 x 40 mm sinks per end cap, inside the cap
  for (const b of refitBranches(P, R)) {
    assert.ok(Math.hypot(Math.abs(b.sink.x) + P.heatsink.width / 2, P.heatsink.length / 2) < L.R);
    assert.equal(Math.abs(b.sink.z), L.half);
  }
  // the volume the model budgets includes this hull envelope (§5.2)
  assert.ok(displacedVolume(R) > Math.PI * L.R ** 2 * 2 * L.half);
  assert.ok(Number.isFinite(hoverThrottle(refitMass(R))));
});

test("the numbers follow the level's air (spec RC-6 table: motor to 80 °C at 38 / 45 °C)", () => {
  assert.equal(Math.round(kitFacts("filled", { ambient: 45 }).motorLimitS), 94);
  assert.equal(Math.round(kitFacts("filled", { ambient: 38 }).motorLimitS), 144);
  assert.ok(Math.abs(kitFacts("filled", { ambient: 45 }).escLimitS - 298) < 1);
  // the steps' numbers come from the same air
  assert.equal(refitSteps("filled", P, { ambient: 45 })[2].stats[2][0], "94 s");
});

test("the motor step says why the air props stay, with the model's numbers (spec RC-2: 865x denser, 29x slower)", () => {
  const st = refitSteps("filled").find((x) => x.id === "motors");
  assert.ok(st.note && /Loon Copter/.test(st.note.a));
  assert.ok(Math.abs(st.note.dens - 865.5) < 1.5, `density ratio ${st.note.dens}`);
  assert.ok(Math.abs(st.note.slower - 29.42) < 0.05, `rpm ratio ${st.note.slower}`);
  assert.match(st.note.a, /865× denser/);
  assert.match(st.note.a, /29× slower/);
});

test("the potting's water-side trade-off: flat out (30 A) in the 33 °C sea, filled 57.9 °C vs unfilled 172.5 °C, from steadyWater", async () => {
  const { refitSteps, kitFacts, waterFlatOut } = await import("../src/sim/refit.js");
  const A = await import("../src/physics/aquatic.js");
  const f = waterFlatOut("filled"), u = waterFlatOut("unfilled");
  assert.ok(Math.abs(f.motorC - 57.9) < 0.05, `${f.motorC}`);
  assert.ok(Math.abs(u.motorC - 172.5) < 0.05, `${u.motorC}`);
  assert.equal(f.seaC, 33);
  // the operating point really is the 30 A limit
  const op = A.propellerOperatingPoint(f.thrustN, A.seaRho(A.DUBAI), f.motorC, A.dubaiParams());
  assert.ok(Math.abs(op.phase_current_A - 30) < 1e-9);
  // and the motor's balance closes there: heat made = heat into the sea (the flight's own rates)
  const cfg = A.makeAquaticModel({ P: A.dubaiParams(), refit: A.REFITS.unfilled });
  const r = A.ratesHybrid([33, 33, u.motorC, 33, 0, 0, 0, 0, 0, 0], "water", { thrust: u.thrustN }, cfg);
  assert.ok(Math.abs(r.motor_heat_W - r.motor_rejection_W) < 1e-6 * r.motor_heat_W);
  assert.equal(kitFacts("filled").water30A.motorC, f.motorC);
  // one line on the Sealed motors step, next to (not instead of) the water-propellers note
  const motors = refitSteps("filled").find((s) => s.id === "motors");
  assert.match(motors.fact.text, /settles at 57\.9 °C; with unfilled epoxy, 172\.5 °C/);
  assert.equal(motors.note.q, "Why not water propellers?");
  // every kit's card carries its water-side number next to the air ones
  const { kitCard } = await import("../src/sim/refit.js");
  assert.deepEqual(kitCard("filled").water, ["Motor flat out in the sea", "57.9 °C"]);
  assert.deepEqual(kitCard("unfilled").water, ["Motor flat out in the sea", "172.5 °C"]);
});

test("the drone select: its numbers are the model's, by another route; picked before the build, no choice step", async () => {
  const { selectFacts, driveFacts, DRIVE_COMPARE_SPEED } = await import("../src/sim/refit.js");
  const A = await import("../src/physics/aquatic.js");
  const f = selectFacts();
  const Pd = A.dubaiParams(), rho = A.seaRho(A.DUBAI), v = DRIVE_COMPARE_SPEED;
  for (const d of ["direct", "geared"]) {
    const x = f.drives[d], r = d === "geared" ? withDrive(REFITS.filled, "geared") : REFITS.filled;
    // the swim: drag with the props flat on (C_dA 0.10) shared by four motors, at its inflow, through its gear
    const op = A.propellerOperatingPoint((0.5 * rho * 0.10 * v * v) / 4, rho, 40, Pd, A.CIRCUIT, undefined, undefined, { speed: v, gear_ratio: r.gear_ratio, gear_eta: r.gear_eta_water });
    assert.ok(Math.abs(x.currentA - op.phase_current_A) < 1e-9 && Math.abs(x.powerW - 4 * op.branch_power_W) < 1e-9 && Math.abs(x.motorHeatW - op.motor_heat_W) < 1e-9, d);
    assert.ok(Math.abs(x.mass - refitMass(r)) < 1e-12, d);
    assert.ok(Math.abs(x.airLimitS - kitFacts("filled", { drive: d }).motorLimitS) < 1e-9, d);
    assert.ok(Math.abs(x.topSpeed - driveFacts(d).topSpeed) < 1e-12, d);
  }
  // the trade-offs the cards claim: the gearbox swims twice as fast on a third of the current and a fifth
  // of the heat, but is heavier and hits 80 °C sooner hovering in the hot air
  const D = f.drives.direct, G = f.drives.geared;
  assert.ok(G.topSpeed / D.topSpeed > 1.9 && G.topSpeed / D.topSpeed < 2.1);
  assert.ok(G.currentA / D.currentA < 0.34 && G.motorHeatW / D.motorHeatW < 0.25);
  assert.ok(G.mass - D.mass > 0.33 && G.airLimitS < D.airLimitS);
  // why water: the sea takes ~4x the heat off a motor through its potting (15x at its surface), yet
  // swimming 0.8 m/s on her props costs nearly twice her hover's current
  assert.ok(f.cool.ratio > 3.5 && f.cool.ratio < 5 && f.cool.hWater / f.cool.hAir > 10, JSON.stringify(f.cool));
  assert.ok(D.currentA / f.hoverA > 1.7 && D.currentA / f.hoverA < 2, `${D.currentA} vs ${f.hoverA}`);
  // picked on the select: the build has no choice step
  assert.deepEqual(refitSteps("filled", P, { drive: "geared", picked: true }).map((s) => s.id), ["strip", "drybox", "motors", "gearbox", "ballast", "pod"]);
  assert.deepEqual(refitSteps("filled", P, { drive: "direct", picked: true }).map((s) => s.id), ["strip", "drybox", "motors", "ballast", "pod"]);
  assert.deepEqual(refitSteps("filled", P, { drive: "coaxial", picked: true }).map((s) => s.id), ["strip", "drybox", "motors", "coax", "ballast", "pod"]);
});

test("the Naviator card (W22): eight branches on one battery, each rotor of a pair paying the interference", async () => {
  const { selectFacts, kitFacts: kf } = await import("../src/sim/refit.js");
  const A = await import("../src/physics/aquatic.js");
  const x = selectFacts().drives.coaxial, r = withDrive(REFITS.filled, "coaxial"), P8 = naviatorParams(A.dubaiParams());
  const rho = A.seaRho(A.DUBAI), v = 0.8;
  // by hand: the drag (C_dA 0.10) shared by EIGHT motors, the pair's kappa as extra torque
  const op = A.propellerOperatingPoint((0.5 * rho * 0.10 * v * v) / 8, rho, 40, P8, A.CIRCUIT, undefined, undefined, { speed: v, kappa_int: 1.2818 });
  assert.ok(Math.abs(x.currentA - op.phase_current_A) < 1e-9 && Math.abs(x.powerW - 8 * op.branch_power_W) < 1e-9);
  assert.ok(Math.abs(x.mass - refitMass(r, naviatorParams(P))) < 1e-12);
  assert.ok(Math.abs(x.topSpeed - A.maxSwimSpeed(A.DUBAI, P8, 0.10, A.CIRCUIT, r)) < 1e-12);
  // the spec's R9 row: top swim 0.968 m/s; at 0.8 m/s 20.9 A a motor, 661 W
  assert.ok(Math.abs(x.topSpeed - 0.968) < 0.002 && Math.abs(x.currentA - 20.9) < 0.05 && Math.abs(x.powerW - 661) < 1, JSON.stringify(x));
  assert.equal(x.paper.url, "https://arxiv.org/abs/1507.01932");
  // its trade-offs against her props on four motors: a little faster, cooler motors (each carries less),
  // but a kilogram heavier and more battery power swimming (eight sets of losses)
  const D = selectFacts().drives.direct;
  assert.ok(x.topSpeed > D.topSpeed && x.topSpeed < 1.15 * D.topSpeed);
  assert.ok(x.currentA < D.currentA && x.motorHeatW < 0.7 * D.motorHeatW);
  assert.ok(x.mass - D.mass > 1.0 && x.powerW > 1.3 * D.powerW);
  // in the hot air: eight motors share the weight, under her table's lowest point (the 0.50 point, F3),
  // so hovering never takes a motor to 80 °C; the T/W rises to 2.3
  const k = kf("filled", { drive: "coaxial" });
  assert.equal(k.throttle, 0.5);
  assert.equal(k.motorLimitS, null);
  assert.ok(k.thrustToWeight > 2.2 && k.thrustToWeight < 2.35, `${k.thrustToWeight}`);
});

test("the locked AquaMAV: the paper's own drag stops it within about a metre, however fast it dives", async () => {
  const { AQUAMAV: A } = await import("../src/sim/refit.js");
  const { seaRho, DUBAI } = await import("../src/physics/aquatic.js");
  // drag alone (its 201 g against 1/2 rho C_D S v^2; buoyancy and the added mass of a slender body only
  // shorten it): v = v0 exp(-x / L), L = 2 m / (rho C_D S), about 0.22 m
  const L = (2 * A.mass) / (seaRho(DUBAI) * A.cdWater * A.refArea);
  assert.ok(L > 0.2 && L < 0.25, `${L} m`);
  // from its measured 9.1 m/s impact, or even its 36.6 m/s terminal dive, it is down to a slow
  // 0.3 m/s within the paper's "approximately 1 m" (and four times the speed buys only 0.3 m more)
  const stop = (v0) => L * Math.log(v0 / 0.3);
  assert.ok(stop(A.impactMeasured) < 0.8 && stop(A.diveTerminal) < 1.1 && stop(A.diveTerminal) - stop(A.impactMeasured) < 0.35);
  assert.equal(A.paper.url, "https://doi.org/10.1098/rsfs.2016.0085");
});
