// ============================================================
// Waterproof refit (the water level's build step): what has to come
// off Victoria's drone, what goes on, and what each kit costs. Pure
// data and model numbers, no DOM: src/ui/refit3d.js is the 3D workshop
// that plays it, src/render/refitParts.js the parts' geometry.
//
// Physics: docs/aquatic_model.md §8 (refit components and trade-offs)
// and src/physics/aquatic.js, read only. Every number shown to the
// player is computed here from that model, at the level's air
// temperature (41.9 °C, the reference warm sea's, §2.1), never typed in.
//
// The kits are the model's own presets (REFITS): the standard refit and
// three single changes from it, the same one-change-at-a-time
// comparisons as the spec's trade-off table (§8). The flight gets the
// preset NAME as `options.refit`, like `strategy` and `design`. Her
// unchanged drone ("none") cannot dive (aquatic.js throws), so it is
// never a kit: the refit is required.
// ============================================================

import {
  REFITS, DUBAI_AIR_TEMP, DUBAI, makeAquaticModel, dubaiParams, simulateHybrid, refitMass, hoverThrottle,
  thrustToWeight, netBuoyancy, sealResistance, seaRho, steadyWater, maxWaterThrust, withDrive, DRIVES, maxSwimSpeed,
  propellerOperatingPoint, CIRCUIT, ratesHybrid, branchParams, waterInput, GEARED, waterPropParams, propellerCoefficients, continuityCalibration,
} from "../physics/aquatic.js";
import { SWIM } from "../physics/swim.js";
import { makeParams, aircraftMass, sinkMass, THRUST_DATA, THROTTLE_DATA } from "../physics/params.js";

export const DEFAULT_REFIT = "filled";
// the kits, standard first; each other kit changes one thing from it
export const REFIT_KITS = ["filled", "unfilled", "fans", "aluminium"];
// short names (the results screen, the leaderboard)
export const KIT_LABEL = { filled: "Sealed, filled potting", unfilled: "Sealed, unfilled potting", fans: "IP68 fans kept", aluminium: "Aluminium hull" };
// The level's setup (ui/droneSetup.js) offers the kit's three choices each
// on its own: the motors' potting, the dry box's fans, the hull's material.
// Any combination is a kit: the changes from the standard one, joined with
// "+" in that order ("unfilled+fans+aluminium"); physics/aquatic.js REFITS
// holds all eight.
export const POTTINGS = Object.freeze(["filled", "unfilled"]);
export const HULLS = Object.freeze(["acrylic", "aluminium"]);
export const kitOf = ({ potting = "filled", fans = false, hull = "acrylic" } = {}) =>
  [potting === "unfilled" && "unfilled", fans && "fans", hull === "aluminium" && "aluminium"].filter(Boolean).join("+") || "filled";
export const ALL_KITS = Object.freeze(POTTINGS.flatMap((potting) => [false, true].flatMap((fans) => HULLS.map((hull) => kitOf({ potting, fans, hull })))));
export const kitParts = (kit) => { const r = REFITS[kit]; return { potting: r.potting, fans: r.fans, hull: r.hull }; };
export function kitLabel(kit) {
  if (KIT_LABEL[kit]) return KIT_LABEL[kit];
  if (!ALL_KITS.includes(kit)) return String(kit ?? "");   // (an old save's name)
  const k = kitParts(kit);
  return [k.potting === "unfilled" ? "Unfilled potting" : "Filled potting", k.fans ? "IP68 fans" : null, k.hull === "aluminium" ? "aluminium hull" : null].filter(Boolean).join(", ");
}
// The gearbox's water ratios on offer (W20: any ratio, TJ-FlyingFish's
// efficiency at each; the Murre Sprint offers the same three) and the standard one.
export const GEAR_OPTIONS = Object.freeze([3, 5, 8]);
export const DEFAULT_GEAR = GEARED.gear_ratio;
// the three water drives (R5b, W20, W22), with the real drone each copies
export const DRIVE_LABEL = { direct: "Same props", geared: "Two-speed gearbox", coaxial: "Eight rotors" };
export const DRIVE_SOURCE = { direct: "Loon Copter · Oakland University, 2018", geared: "TJ-FlyingFish · Tongji University, 2023", coaxial: "Naviator · Rutgers University, 2015" };
// the research papers behind them
export const DRIVE_PAPER = {
  direct: { cite: "Alzu'bi et al., Journal of Field Robotics, 2018", url: "https://doi.org/10.1002/rob.21777" },
  geared: { cite: "Liu et al., ICRA 2023 (arXiv 2301.12344)", url: "https://arxiv.org/abs/2301.12344" },
  coaxial: { cite: "Maia, Soni & Diez, arXiv 1507.01932, 2015", url: "https://arxiv.org/abs/1507.01932" },
};
// A real aerial-aquatic drone that cannot do this level (the drone select
// shows it locked): Imperial's AquaMAV plunge-dives with its wings swept
// back, but has no working way to swim. Siddall, Ortega Ancel & Kovač 2017
// [A5] (docs/aquatic_model.md): 201.3 g (Table 1); the propeller's underwater thrust "very
// inefficient" (§9); drag "would arrest the vehicle within approximately
// 1 m" (§6.2); it leaves the water on a 1 s CO2 water-jet burst (§2).
export const AQUAMAV = Object.freeze({
  name: "AquaMAV", source: "Imperial College London, 2017", mass: 0.2013, stopM: 1,
  // water-tunnel drag, wings folded: C_D 0.0312 on the open wing's 0.056 m^2 (Table 3, Table 2);
  // its simulated terminal dive speed 36.6 m/s, its measured field impact 9.1 m/s (§6.1, §8)
  cdWater: 0.0312, refArea: 0.056, diveTerminal: 36.6, impactMeasured: 9.1,
  paper: { cite: "Siddall, Ortega Ancel & Kovač, Interface Focus, 2017", url: "https://doi.org/10.1098/rsfs.2016.0085" },
});
// the parameter set a drive flies with: the Naviator layout doubles her branches (W22)
const driveParams = (P, refit) => branchParams(P, refit);
// her hover throttle; under her table's lowest point (8 rotors share the weight: 1.07 kgf a
// motor against 1.25) the 0.50 point, the conservative rule F3 (docs/aquatic_model.md §4.7)
export const hoverAt = (mass, system) =>
  (mass * system.gravity) / system.n_motors / system.newtons_per_kgf < THRUST_DATA[0] ? THROTTLE_DATA[0] : hoverThrottle(mass, system);

// Does this mission start with the waterproof refit? The water level
// sets `refit: true` (or `aquatic: true`); a stub with either works.
export const needsRefit = (mission) => !!mission && (mission.refit === true || mission.aquatic === true);

// The kit name the flight gets. Unknown names and her unchanged drone
// are refused: there is no dive without the seals.
// `gear`: the gearbox's water ratio (geared drive only; null: the standard 5:1).
export function refitPreset(name, drive = "direct", gear = null) {
  if (name === "none") throw new Error("Her unchanged drone cannot dive: the refit is required.");
  if (!ALL_KITS.includes(name)) throw new RangeError(`Unknown refit kit: ${name}`);
  if (!DRIVES.includes(drive)) throw new RangeError(`Unknown drive: ${drive}`);
  if (drive === "geared" && gear != null && !GEAR_OPTIONS.includes(gear)) throw new RangeError(`Unknown water gear: ${gear} (expected one of ${GEAR_OPTIONS.join(", ")})`);
  return drive === "direct" ? REFITS[name] : withDrive(REFITS[name], drive, drive === "geared" ? gear : null);
}

// What the flight is started with (src/ui/screens.js -> startMission).
export function refitFlightOptions(mission, kit, drive = "direct", gear = null) {
  refitPreset(kit, drive, gear);
  return {
    strategy: mission.defaultStrategy ?? "Optimized",
    payload: mission.payload,
    ambient: mission.ambient,
    design: null,
    tutorial: false,
    refit: kit,
    drive,
    gear: drive === "geared" ? gear ?? DEFAULT_GEAR : null,
  };
}

// The refit kit for a flight, for the renderer: the chosen one, else the
// standard kit on the water level, else none (every other level).
export function refitFor(mission, opts) {
  if (!needsRefit(mission)) return null;
  const k = opts?.refit;
  return ALL_KITS.includes(k) ? k : DEFAULT_REFIT;
}

// ------------------------------------------------------------ model numbers

// First time the series crosses `limit` (linear between output rows), or null.
function crossing(rows, i, limit) {
  for (let k = 1; k < rows.length; k++) {
    const a = rows[k - 1], b = rows[k];
    if (a.y[i] < limit && b.y[i] >= limit) return a.t + ((limit - a.y[i]) / (b.y[i] - a.y[i])) * (b.t - a.t);
  }
  return rows.length && rows[0].y[i] >= limit ? 0 : null;
}

// A motor flat out under water: the thrust at the 30 A continuous limit
// and where the motor settles there (steady state in the sea)
function water30A(cfg) {
  const thrustN = maxWaterThrust(cfg.P, cfg.circuit, { refit: cfg.refit });   // through the drive's own gear or coaxial pair
  return { thrustN, motorC: steadyWater({ thrust: thrustN }, cfg).motor_C, seaC: cfg.sea.sea_temp };
}
export const waterFlatOut = (kit, { ambient = DUBAI_AIR_TEMP } = {}) => water30A(makeAquaticModel({ P: dubaiParams({}, ambient), refit: refitPreset(kit) }));

// The two drives side by side (the workshop's choice), from the model:
// the top swim speed with the props flat on to the flow (SW2, W19), and a
// 0.8 m/s swim (both can): current per motor, the battery's power, the
// energy per metre, a motor's heat. Same kit, same sea.
export const DRIVE_COMPARE_SPEED = 0.8;
const driveCache = new Map();
export function driveFacts(drive, { ambient = DUBAI_AIR_TEMP, kit = DEFAULT_REFIT, gear = null, prop = 15 } = {}) {
  const G = drive === "geared" ? gear ?? DEFAULT_GEAR : null;
  const key = `${drive}|${ambient}|${kit}|${G}|${prop}`;
  if (driveCache.has(key)) return driveCache.get(key);
  const preset = refitPreset(kit, drive, G);
  // water props (W21): the size only; her prop's coefficients and calibration (as aquatic.js steadyWater)
  const refit = prop === 15 ? preset : Object.freeze({ ...preset, prop_diameter: prop * 0.0254 });
  const P = driveParams(dubaiParams({}, ambient), refit), rho = seaRho(DUBAI), v = DRIVE_COMPARE_SPEED;
  const T = (0.5 * rho * SWIM.cdAVertical * v * v) / P.system.n_motors;
  const op = propellerOperatingPoint(T, rho, 40, waterPropParams(P, refit), CIRCUIT, propellerCoefficients(P), continuityCalibration(P, CIRCUIT),
    { speed: v, gear_ratio: refit.gear_ratio, gear_eta: refit.gear_eta_water, kappa_int: refit.coaxial ? refit.kappa_int : 1.0 });
  const powerW = P.system.n_motors * op.branch_power_W;
  const f = {
    drive, ratio: refit.gear_ratio, motors: P.system.n_motors, extraKg: refitMass(refit, P) - refitMass(REFITS[kit]),
    topSpeed: maxSwimSpeed(DUBAI, P, SWIM.cdAVertical, CIRCUIT, refit),
    at: v, currentA: op.phase_current_A, powerW, kJPerM: powerW / v / 1000, motorHeatW: op.motor_heat_W,
    propRpm: op.rpm, motorRpm: op.motor_rpm, gearLossW: P.system.n_motors * op.gear_loss_W,
    interferenceW: P.system.n_motors * (op.interference_W ?? 0),
  };
  driveCache.set(key, f);
  return f;
}

const factsCache = new Map();
// Everything the workshop shows about a kit, from the model:
//   mass, hover throttle and power, T/W (her S1 table, §5.1)
//   motor and ESC: seconds to their limits in the hot air at hover, the
//     700 s temperatures (steady for the motor), §8 R1/R2
//   battery: conductance to the air through the hull (§7)
//   water: net force at half tank and with the tank blown (§5.2); where a
//     motor settles flat out under water, at the 30 A continuous limit, in
//     the 33 °C sea (RC-4: aquatic.js steadyWater, the same rates the
//     flight runs; potting sets it: filled 57.9 °C, unfilled 172.5 °C)
export function kitFacts(kit, { ambient = DUBAI_AIR_TEMP, seconds = 700, drive = "direct" } = {}) {
  const key = `${kit}|${ambient}|${seconds}|${drive}`;
  if (factsCache.has(key)) return factsCache.get(key);
  const refit = refitPreset(kit, drive);
  const P = driveParams(dubaiParams({}, ambient), refit);
  const limits = { motor: P.motor.temp_limit, esc: P.esc.temp_limit, battery: P.battery.temp_limit };
  const mass = refitMass(refit, P);
  const throttle = hoverAt(mass, P.system);
  const cfg = makeAquaticModel({ P, refit });
  const rows = simulateHybrid([["air", seconds, throttle]], cfg, { dt: 0.1, outputStep: 1 });
  const last = rows[rows.length - 1].y;
  const f = {
    kit,
    drive,
    name: refit.name,
    ambient,
    mass,
    massDelta: mass - refitMass(REFITS[DEFAULT_REFIT]),
    throttle,
    hoverPowerW: rows[0].rates.propulsion_power_W,
    thrustToWeight: thrustToWeight(mass, P.system, drive === "direct" ? null : refit),
    motors: P.system.n_motors,
    limits,
    motorLimitS: crossing(rows, 2, limits.motor),
    escLimitS: crossing(rows, 1, limits.esc),
    batteryLimitS: crossing(rows, 0, limits.battery),
    motorEndC: last[2],
    escEndC: last[1],
    seconds,
    sealKW: sealResistance(refit),
    batteryG: cfg.G_batt_air,
    batteryGWater: cfg.G_batt_water,
    netHalfN: netBuoyancy(refit, 0.5),
    netBlownN: netBuoyancy(refit, 0.0),
    netFloodedN: netBuoyancy(refit, 1.0),
    depthRating: refit.hull === "aluminium" ? "400 m" : "70–140 m",
    water30A: water30A(cfg),
  };
  factsCache.set(key, f);
  return f;
}

// Her drone as built, in the same air, for the "before" numbers.
export function herFacts() {
  const mass = aircraftMass(makeParams());
  return { mass, empty: aircraftMass(makeParams(), false), throttle: hoverThrottle(mass), thrustToWeight: thrustToWeight(mass) };
}

// The pod: a sealed 2.37 L can for the 2.0 kg payload (§5.2), and what
// the drone loses in the water when it hands the pod over.
export function podFacts(refit = REFITS[DEFAULT_REFIT], P = makeParams()) {
  const buoy = refit.pod_volume * seaRho(DUBAI);
  return { volumeL: refit.pod_volume * 1000, mass: P.system.payload_mass, density: P.system.payload_mass / refit.pod_volume, heavierAfterDropKg: buoy - P.system.payload_mass };
}

// ------------------------------------------------------------ the setup's sheet
// What the model says about a setup (a drone type, its water gear, a kit)
// before it flies, for the level's setup screen (ui/droneSetup.js):
//   water, flat out   the top swim speed (SW2, W19: thrust along the
//     motion, props flat on) and the steady swim there: a motor's current
//     and what bounds it (the 30 A limit or the supply voltage), the
//     props' advance ratio and efficiency T V/(Q omega), the battery's
//     power and pack current, the heat made in the pack (I^2 R) and how
//     fast that warms it at 45 °C in its dry box (the model's own rate,
//     heat less what the hull passes to the sea, over the pack's heat
//     capacity), and where a motor settles (RC-4, steadyWater)
//   air, hovering     kitFacts: mass, hover throttle and power, and the
//     seconds until the motors, ESCs and battery reach their limits in
//     the level's hot air (null: never within the 700 s window)
// Every number is the validated model's (physics/aquatic.js, parity with
// aerotherm_model/aquatic.py in test/setupParity.test.js).
export const SETUP_BATTERY_C = 45;     // °C: the pack's temperature the warming rate is quoted at (about where the air hop leaves it)
// Props: her 15 in (every drone that has to fly), or smaller water props of
// the same shape (W21), for a swim-only drone (the Murre Sprint): they can't
// lift it in air, so such a setup has no air side.
export const HER_PROP_IN = 15, WATER_PROPS = Object.freeze([6, 8, 10, 12]);
const INCH = 0.0254;
const sheetCache = new Map();
export function diveSetupSheet({ drive = "direct", gear = null, kit = DEFAULT_REFIT, prop = HER_PROP_IN } = {}, { ambient = DUBAI_AIR_TEMP } = {}) {
  const G = drive === "geared" ? gear ?? DEFAULT_GEAR : null;
  if (prop !== HER_PROP_IN && !WATER_PROPS.includes(prop)) throw new RangeError(`No ${prop} in prop (her 15 in, or water props ${WATER_PROPS.join(", ")})`);
  if (prop !== HER_PROP_IN && drive === "coaxial") throw new RangeError("The eight-rotor drone keeps her 15 in props");
  const key = `${drive}|${G}|${kit}|${prop}|${ambient}`;
  if (sheetCache.has(key)) return sheetCache.get(key);
  const preset = refitPreset(kit, drive, G);
  const refit = prop === HER_PROP_IN ? preset : Object.freeze({ ...preset, prop_diameter: prop * INCH });
  const P = driveParams(dubaiParams({}, ambient), refit), rho = seaRho(DUBAI), n = P.system.n_motors;
  const cfg = makeAquaticModel({ P, refit });
  const top = maxSwimSpeed(DUBAI, P, SWIM.cdAVertical, CIRCUIT, refit);
  const drag = 0.5 * rho * SWIM.cdAVertical * top * top;
  const wi = waterInput({ thrust: drag / n, speed: top, depth: 2 });
  const st = steadyWater(wi, cfg), op = st.op;
  const r = ratesHybrid([SETUP_BATTERY_C, st.esc_C, st.motor_C, st.sink_C, 0, 0, 0, 0, 0, 0], "water", wi, cfg);
  const kf = kitFacts(kit, { ambient, drive });
  const air = prop === HER_PROP_IN ? kf : null;     // water props can't fly it
  const limits = { motor: P.motor.temp_limit, esc: P.esc.temp_limit, battery: P.battery.temp_limit };
  const out = {
    drive, gear: G, kit, prop, parts: kitParts(kit), motors: n, ambient, seaC: DUBAI.sea_temp, limits,
    top, drag, thrustPerMotor: drag / n,
    phaseA: op.phase_current_A, currentLimitA: CIRCUIT.max_current, duty: op.duty, voltageBound: op.duty > 0.97,
    advance: op.advance_ratio, propEff: op.prop_W > 0 ? (op.thrust_N * top) / op.prop_W : 0,
    propRpm: op.rpm, motorRpm: op.motor_rpm, gearLossW: n * (op.gear_loss_W ?? 0),
    powerW: st.total_power_W, packA: r.battery_current_A,
    batteryHeatW: r.battery_heat_W, batteryToSeaW: r.battery_rejection_W, batteryG: cfg.G_batt_water,
    batteryWarmCPerMin: ((r.battery_heat_W - r.battery_rejection_W) / cfg.caps[0]) * 60,
    motorSteadyC: st.motor_C, escSteadyC: st.esc_C, motorHeatW: op.motor_heat_W, sealKW: sealResistance(refit),
    kJPerM: st.total_power_W / top / 1000,
    mass: kf.mass,
    air: air && { mass: air.mass, throttle: air.throttle, hoverPowerW: air.hoverPowerW, thrustToWeight: air.thrustToWeight,
      motorLimitS: air.motorLimitS, escLimitS: air.escLimitS, batteryLimitS: air.batteryLimitS, motorEndC: air.motorEndC, escEndC: air.escEndC, seconds: air.seconds },
    depthRating: kf.depthRating, netBlownN: kf.netBlownN,
  };
  sheetCache.set(key, out);
  return out;
}

// What the setup screen shows for a setup: its bars (two groups: under
// water flat out, hovering in the level's air), one line per choice on
// what the chosen option does (against the other options, everything
// else the same), and a verdict. Pure text and numbers from
// diveSetupSheet, so test/setupView.test.js can hold every figure to it.
const secs = (x, window) => (x == null ? `never in ${Math.round(window / 60)} min` : `${Math.round(x)} s`);
// at.air === false: a level with no air leg (the Murre Sprint): no air bars,
// and the fans' line says what they do there (nothing but add mass).
export function diveSetupView(setup, at = {}) {
  const { air: airLeg = true, ...amb } = at;
  const s = diveSetupSheet(setup, amb), L = s.limits;
  const other = (change) => diveSetupSheet({ drive: s.drive, gear: s.gear, kit: s.kit, prop: s.prop, ...change }, amb);
  const withParts = (parts) => other({ kit: kitOf({ ...s.parts, ...parts }) });
  const minToLimit = s.batteryWarmCPerMin > 0 ? ((L.battery - SETUP_BATTERY_C) / s.batteryWarmCPerMin) * 60 : null;   // s, from 45 °C, flat out
  const water = [
    { k: "top", label: "Top swim speed", v: `${s.top.toFixed(2)} m/s`, w: s.top / 2.4 },
    { k: "power", label: "Battery, flat out", v: `${Math.round(s.powerW)} W · ${Math.round(s.packA)} A`, w: s.powerW / 3200 },
    { k: "pack", label: `Heat made in the battery (warming at ${SETUP_BATTERY_C} °C)`, v: `${Math.round(s.batteryHeatW)} W · ${s.batteryWarmCPerMin.toFixed(1)} °C/min`, w: s.batteryHeatW / 260, bad: minToLimit != null && minToLimit < 120 },
    { k: "amps", label: s.voltageBound ? "A motor's current (the supply voltage is the limit)" : "A motor's current (at its limit)", v: `${s.phaseA.toFixed(1)} A of ${s.currentLimitA}`, w: s.phaseA / s.currentLimitA },
    { k: "motor", label: `Motor, held flat out in the ${Math.round(s.seaC)} °C sea`, v: `${Math.round(s.motorSteadyC)} °C of ${L.motor}`, w: (s.motorSteadyC - s.seaC) / (2 * (L.motor - s.seaC)), mark: 0.5, bad: s.motorSteadyC > L.motor },
    { k: "eff", label: `Prop efficiency (advance ratio ${s.advance.toFixed(2)})`, v: `${Math.round(s.propEff * 100)} %`, w: s.propEff },
  ];
  const a = airLeg ? s.air : null, win = a?.seconds ?? 700;
  const air = !a ? [] : [
    { k: "airMotor", label: `Motors reach ${L.motor} °C after`, v: secs(a.motorLimitS, win), w: (a.motorLimitS ?? win) / win, good: a.motorLimitS == null },
    { k: "airEsc", label: `ESCs reach ${L.esc} °C after`, v: secs(a.escLimitS, win), w: (a.escLimitS ?? win) / win, good: a.escLimitS == null },
    { k: "mass", label: "Mass · hover throttle", v: `${a.mass.toFixed(2)} kg · ${Math.round(a.throttle * 100)} %`, w: a.mass / 9 },
  ];
  if (!airLeg) water.push({ k: "mass", label: "Mass", v: `${s.mass.toFixed(2)} kg`, w: s.mass / 9 });
  // one line per choice: what the chosen option does, in the model's numbers
  const lines = {};
  if (s.prop !== HER_PROP_IN) {
    // the water props' size: how much of the shaft's work pushes the drone, against her 15 in props
    const her = other({ prop: HER_PROP_IN });
    lines.prop = `${s.prop} in: ${Math.round(s.propEff * 100)} % of the shaft's work pushes the drone (her 15 in props: ${Math.round(her.propEff * 100)} %), ${s.top.toFixed(2)} m/s flat out on ${Math.round(s.powerW)} W. Too small to lift it in air.`;
    // its gear: direct, or the two-speed gearbox at a ratio
    lines.gear = `${s.gear ? `${s.gear}:1 gear` : "Straight on the motors"}: ${s.top.toFixed(2)} m/s, a motor at ${s.phaseA.toFixed(1)} A of ${s.currentLimitA}${s.voltageBound ? " (out of voltage)" : ""}, ${Math.round(s.batteryHeatW)} W of heat in the pack.`;
  } else if (s.drive === "geared") {
    const g = Object.fromEntries(GEAR_OPTIONS.map((x) => [x, other({ gear: x })]));
    const fastest = Math.max(...GEAR_OPTIONS), slowest = Math.min(...GEAR_OPTIONS);
    const pack = `${Math.round(s.batteryHeatW)} W of heat in the pack`;
    lines.gear = s.gear === slowest
      ? `${s.top.toFixed(2)} m/s, the slowest. Easiest on the battery: ${pack}, against ${Math.round(g[fastest].batteryHeatW)} W at ${fastest}:1.`
      : s.gear === fastest
        ? `${s.top.toFixed(2)} m/s, the fastest: here the motors run out of voltage, not current. ${pack}: it warms ${s.batteryWarmCPerMin.toFixed(1)} °C a minute, about ${Math.round(minToLimit)} s flat out from ${SETUP_BATTERY_C} °C to its ${L.battery} °C limit.`
        : `${s.top.toFixed(2)} m/s. ${pack}: it warms ${s.batteryWarmCPerMin.toFixed(1)} °C a minute flat out, ${(s.batteryHeatW / g[slowest].batteryHeatW).toFixed(1)}× the ${slowest}:1's.`;
  }
  {
    const f = withParts({ potting: "filled" }), u = withParts({ potting: "unfilled" });
    lines.potting = s.parts.potting === "filled"
      ? `Filled epoxy, ${f.sealKW.toFixed(2)} K/W through the seal: flat out a motor settles at ${Math.round(f.motorSteadyC)} °C, ${Math.round(L.motor - f.motorSteadyC)} °C under its limit.`
      : `Plain epoxy, ${u.sealKW.toFixed(2)} K/W, ${(u.sealKW / f.sealKW).toFixed(1)}× the filled one's: flat out a motor would settle at ${Math.round(u.motorSteadyC)} °C, over its ${L.motor} °C limit. Swim it eased off.`;
  }
  {
    const ac = withParts({ hull: "acrylic" }), al = withParts({ hull: "aluminium" });
    lines.hull = s.parts.hull === "acrylic"
      ? `The battery sheds ${ac.batteryG.toFixed(2)} W/K to the sea through it. Rated ${ac.depthRating}.`
      : `+${Math.round((al.mass - ac.mass) * 1000)} g, rated ${al.depthRating}. The battery sheds ${al.batteryG.toFixed(2)} W/K against ${ac.batteryG.toFixed(2)}: the still air inside the box is the bottleneck, not its wall.`;
  }
  {
    const no = withParts({ fans: false }), yes = withParts({ fans: true });
    lines.fans = !a
      ? (!s.parts.fans ? "No fans: under water they stop anyway, and this race is all under water." : `+${Math.round((yes.mass - no.mass) * 1000)} g kept in the dry box. Under water the fans stop: in this race they only add mass.`)
      : !s.parts.fans
        ? `No fans in the sealed box: hovering in the ${Math.round(s.ambient)} °C air the ESCs reach ${L.esc} °C after ${secs(no.air.escLimitS, win)}.`
        : `+${Math.round((yes.air.mass - no.air.mass) * 1000)} g. In the air the ESCs last ${secs(yes.air.escLimitS, win)} against ${secs(no.air.escLimitS, win)}. Under water the fans stop.`;
  }
  const verdict = s.motorSteadyC > L.motor
    ? { warn: true, text: `Held flat out, its motors would settle at ${Math.round(s.motorSteadyC)} °C, over their ${L.motor} °C limit: they cut out unless you ease off.` }
    : minToLimit != null && minToLimit < 120
      ? { warn: true, text: `Flat out the battery warms ${s.batteryWarmCPerMin.toFixed(1)} °C a minute: about ${Math.round(minToLimit)} s from ${SETUP_BATTERY_C} °C to its ${L.battery} °C cut-out. The motors settle at ${Math.round(s.motorSteadyC)} °C.` }
      : { warn: false, text: `Held flat out, its motors settle at ${Math.round(s.motorSteadyC)} °C, ${Math.round(L.motor - s.motorSteadyC)} °C under their limit, and the battery warms ${s.batteryWarmCPerMin.toFixed(1)} °C a minute.` };
  return { sheet: s, water, air, lines, verdict, minToLimit };
}

// ------------------------------------------------------------ the kits on screen
// One short line per kit and the numbers it shows, all from kitFacts:
// its air-side headline numbers and (water) the water-side one.
export function kitCard(kit, opts) {
  const f = kitFacts(kit, opts), base = kitFacts(DEFAULT_REFIT, opts);
  const s = (x) => (x === null ? "never" : `${Math.round(x)} s`);
  const kg = (m) => `${m.toFixed(2)} kg`;
  const dg = (m) => (Math.abs(m) < 5e-4 ? "±0 g" : `${m > 0 ? "+" : "−"}${Math.round(Math.abs(m) * 1000)} g`);
  const cards = {
    filled: {
      title: "Standard", sub: "Filled potting · acrylic hull",
      key: [["Motors 80 °C", s(f.motorLimitS)], ["ESCs 85 °C", s(f.escLimitS)]], headline: 0,
      line: `Floats with the tank blown (+${f.netBlownN.toFixed(1)} N). Air legs must stay short.`,
    },
    unfilled: {
      title: "Unfilled potting", sub: "Cheaper epoxy, k 0.2 W/m·K",
      key: [["Motors 80 °C", s(f.motorLimitS)], ["Motor steady", `${Math.round(f.motorEndC)} °C`]], headline: 0,
      line: `Seal resistance ${f.sealKW.toFixed(2)} K/W vs ${base.sealKW.toFixed(2)}: motors hit 80 °C ${Math.round(base.motorLimitS - f.motorLimitS)} s sooner.`,
    },
    fans: {
      title: "IP68 fans", sub: "Fans kept in the dry box",
      key: [["ESCs 85 °C", s(f.escLimitS)], ["Mass", dg(f.massDelta)]], headline: 0,
      line: `ESCs last ${Math.round(f.escLimitS - base.escLimitS)} s longer in air. The fans must stop under water.`,
    },
    aluminium: {
      title: "Aluminium hull", sub: `Rated ${f.depthRating} vs ${base.depthRating}`,
      key: [["Mass", dg(f.massDelta)], ["Tank blown", `${f.netBlownN >= 0 ? "+" : "−"}${Math.abs(f.netBlownN).toFixed(1)} N`]], headline: 1,
      line: `Sinks even with the tank blown: climbing out of the water needs thrust.`,
    },
  };
  // the water side, the same for every kit's card: where a motor settles flat out (30 A) in the sea
  const water = ["Motor flat out in the sea", `${f.water30A.motorC.toFixed(1)} °C`];
  // a kit with more than one change (the setup's choices together): its label and the same air-side numbers
  const combo = cards[kit] ? null : {
    title: kitLabel(kit), sub: "Your setup",
    key: [["Motors 80 °C", s(f.motorLimitS)], ["ESCs 85 °C", s(f.escLimitS)]], headline: 0,
    line: `${dg(f.massDelta)} on the standard kit. Air legs must stay short.`,
  };
  return { kit, facts: f, mass: kg(f.mass), water, ...(cards[kit] ?? combo) };
}

// ------------------------------------------------------------ the water drive (R5b, W20)
// Pick how the props turn in water: straight on the potted motors (the
// Loon Copter's way) or through a two-speed gearbox (TJ-FlyingFish's).
// Both cards show the same model numbers (driveFacts).
function driveStep(kit, opts) {
  const at = { ambient: opts.ambient ?? DUBAI_AIR_TEMP, kit };
  const d = driveFacts("direct", at), g = driveFacts("geared", at), c = driveFacts("coaxial", at);
  const card = (f) => [[`${f.topSpeed.toFixed(2)} m/s`, "top swim"], [`${f.currentA.toFixed(1)} A`, `a motor, ${f.at} m/s`], [`${Math.round(f.powerW)} W`, `battery, ${f.at} m/s`]];
  return {
    id: "drive", kind: "choose", title: "Water drive",
    ask: "Pick how the props turn under water.",
    short: `Water is ${Math.round(seaRho(DUBAI) / makeParams().system.air_density)}× denser: the same prop gives the same push turning ~29× slower. Straight on the motor that is a slow, heavy load: lots of current, little power out.`,
    options: [
      { id: "direct", title: DRIVE_LABEL.direct, sub: DRIVE_SOURCE.direct, stats: card(d), line: `No extra parts. Flat out it swims ${d.topSpeed.toFixed(2)} m/s.` },
      { id: "geared", title: DRIVE_LABEL.geared, sub: DRIVE_SOURCE.geared, stats: card(g),
        line: `A ${g.ratio}:1 water gear lets the motor spin ${g.ratio}× faster at ${Math.round(100 / (g.ratio * refitPreset(kit, "geared").gear_eta_water))} % of the torque. +${Math.round(g.extraKg * 1000)} g.` },
      { id: "coaxial", title: DRIVE_LABEL.coaxial, sub: DRIVE_SOURCE.coaxial, stats: card(c),
        line: `A second motor and prop under each arm: 8 share the push. +${Math.round(c.extraKg * 1000)} g.` },
    ],
    facts: { direct: d, geared: g, coaxial: c },
  };
}
function gearboxStep(kit, P, gear = null) {
  const r = refitPreset(kit, "geared", gear), unit = r.gearbox_mass + r.servo_mass, g = (kg) => `${Math.round(kg * 1000)} g`;
  return {
    id: "gearbox", kind: "install", title: "Gearboxes", auto: true,
    ask: "Fit a gearbox unit under each prop.",
    short: `The motor turns the propeller directly in air and through a ${r.gear_ratio}:1 gear in water. There it spins ${r.gear_ratio}× faster than the propeller with far less torque, so it needs less current and makes less heat. The gears lose ${Math.round((1 - r.gear_eta_water) * 1000) / 10}% of the power in water and ${Math.round((1 - r.gear_eta_air) * 1000) / 10}% in air. A servo turns the unit to steer.`,
    stats: [[`${r.gear_ratio}:1`, "water gear"], [`+${g(P.system.n_motors * unit)}`, "4 units"], [`${Math.round(r.gear_eta_water * 100)} %`, "gear efficiency"]],
    piles: [{ type: "gearbox", label: "Gearbox unit", spec: `${r.gear_ratio}:1 · ${g(unit)}`, n: P.system.n_motors, mass: unit }],
    slots: ["a", "b", "c", "d"].map((k) => ({ id: `gearbox-${k}`, accepts: "gearbox", corner: k })),
  };
}

// The Naviator layout (R9, W22): a second potted motor, prop and ESC
// under each arm, spinning the other way (the Rutgers X8). The unit's
// mass is one more of her branches (motor, ESC, prop, heat sink) plus
// its potting, and its fan only if the kit keeps the fans; the sheet then
// sums to refitMass(kit, naviatorParams(P)).
export function coaxUnitMass(refit, P = makeParams()) {
  const s = P.system;
  return s.motor_installed_mass + P.esc.mass + s.propeller_mass + sinkMass(P.heatsink) + refit.potting_mass_per_motor + (refit.fans ? P.fan.mass : 0);
}
function coaxStep(kit, P, opts) {
  const r = refitPreset(kit, "coaxial"), unit = coaxUnitMass(r, P), g = (kg) => `${Math.round(kg * 1000)} g`;
  const d = driveFacts("coaxial", { ambient: opts.ambient ?? DUBAI_AIR_TEMP, kit });
  return {
    id: "coax", kind: "install", title: "Lower rotors", auto: true,
    ask: "Fit a second motor and prop under each arm.",
    short: `Each lower rotor spins the other way, in the upper one's wake: that costs ${Math.round((r.kappa_int - 1) * 100)} % more induced power, but 8 props share the push.`,
    stats: [["8", "rotors"], [`+${g(P.system.n_motors * unit)}`, "4 units"], [`${d.topSpeed.toFixed(2)} m/s`, "top swim"]],
    piles: [{ type: "coaxrotor", potting: r.potting, label: "Lower rotor", spec: `MN4014 + prop + ESC · ${g(unit)}`, n: P.system.n_motors, mass: unit }],
    slots: ["a", "b", "c", "d"].map((k) => ({ id: `coax-${k}`, accepts: "coaxrotor", corner: k })),
  };
}

// ------------------------------------------------------------ choose your drone
// The water level's drone select (src/ui/droneSelect.js): the two drives
// side by side, every number from the model, and why water changes the
// job: the sea takes heat off a motor better than air (its conductance
// through the potting to the surroundings, the medium's own rates), but a
// swim costs more current than her hover does in air.
const selectCache = new Map();
export function selectFacts({ ambient = DUBAI_AIR_TEMP, kit = DEFAULT_REFIT } = {}) {
  const key = `${ambient}|${kit}`;
  if (selectCache.has(key)) return selectCache.get(key);
  const P = dubaiParams({}, ambient), rho = seaRho(DUBAI), refit = refitPreset(kit), cfg = makeAquaticModel({ P, refit });
  const v = DRIVE_COMPARE_SPEED;
  // a motor at 60 °C hovering in the level's air, and at 45 °C swimming at v in the 33 °C sea
  const air = ratesHybrid([ambient, 50, 60, 45, 0, 0, 0, 0, 0, 0], "air", hoverThrottle(refitMass(refit)), cfg);
  const water = ratesHybrid([ambient, 40, 45, 35, 0, 0, 0, 0, 0, 0], "water", { thrust: (0.5 * rho * SWIM.cdAVertical * v * v) / P.system.n_motors, speed: v, depth: 2 }, cfg);
  const drives = {};
  for (const d of DRIVES) {
    const df = driveFacts(d, { ambient, kit }), kf = kitFacts(kit, { ambient, drive: d });
    drives[d] = { drive: d, label: DRIVE_LABEL[d], source: DRIVE_SOURCE[d], paper: DRIVE_PAPER[d], ratio: df.ratio, motors: df.motors, topSpeed: df.topSpeed, at: v, currentA: df.currentA, powerW: df.powerW, motorHeatW: df.motorHeatW, mass: kf.mass, airLimitS: kf.motorLimitS, airEndC: kf.motorEndC };
  }
  const f = {
    drives, at: v, ambient, airWindowS: kitFacts(kit, { ambient }).seconds,
    cool: { air: air.motor_total_conductance_W_K, water: water.motor_total_conductance_W_K, ratio: water.motor_total_conductance_W_K / air.motor_total_conductance_W_K,
      hAir: air.motor_h_W_m2K, hWater: water.motor_h_W_m2K },
    // her motor's current hovering the refit in air (the same circuit model as under water, §4.4)
    hoverA: propellerOperatingPoint((refitMass(refit) * P.system.gravity) / P.system.n_motors, P.system.air_density, 60, P, CIRCUIT).phase_current_A,
  };
  selectCache.set(key, f);
  return f;
}

// ------------------------------------------------------------ the bird to beat
// A thick-billed murre (Brünnich's guillemot): a 1 kg seabird that flies
// and dives on the same wings, the professor's natural baseline.
// [B1] Elliott et al. 2013, PNAS 110(23):9380: 1.0 kg; flight 141 W
//      (146 W/kg), cost of transport 0.83 J/(N·m) (metabolic); dive costs
//      low, 30 % above a penguin's, falling with depth.
// [B2] Lovvorn et al. 2004, J. Exp. Biol. 207:4679: holds 1.6 ± 0.2 m/s
//      swimming down and up; dives to 102-135 m.
export const MURRE = Object.freeze({
  name: "Thick-billed murre", mass: 1.0, swim: 1.6, swimSd: 0.2, depth: [102, 135], flightW: 141, flightCot: 0.83,
  sources: ["Elliott et al. 2013, PNAS", "Lovvorn et al. 2004, J. Exp. Biol."],
});

// The same numbers for each drive, from the model, beside the murre's:
// only what compares like for like (top swim speed, dive depth, mass).
// Not flight energy: the murre's 0.83 J/(N·m) is food energy through
// muscle (~20-25 % efficient), a drone's would be battery energy.
export function birdCompare({ ambient = DUBAI_AIR_TEMP, kit = DEFAULT_REFIT } = {}) {
  const out = {};
  for (const drive of DRIVES) {
    const refit = refitPreset(kit, drive), df = driveFacts(drive, { ambient, kit });
    out[drive] = { drive, mass: refitMass(refit, driveParams(makeParams(), refit)), swim: df.topSpeed, depth: refit.hull === "aluminium" ? [400, 400] : [70, 140], swimW: df.powerW, at: df.at };
  }
  // closest to the bird: the drive whose top swim speed is nearest the murre's
  const closest = DRIVES.reduce((a, b) => (Math.abs(out[b].swim - MURRE.swim) < Math.abs(out[a].swim - MURRE.swim) ? b : a));
  return { ...out, murre: MURRE, closest };
}

// ------------------------------------------------------------ the build
// Steps in order. "remove" steps: drag each kind of part off the drone
// into the bin (the rest of that kind follow). "install" steps: drag the
// new part onto its glowing spot (identical parts then fit themselves).
// Every mass is the model's, so the build sheet sums to refitMass().
export function refitSteps(kit = DEFAULT_REFIT, P = makeParams(), opts = {}) {
  const refit = refitPreset(kit);
  const drive = opts.drive ?? null;            // null: not chosen yet (the "drive" step asks)
  const f = kitFacts(kit, { ambient: opts.ambient ?? DUBAI_AIR_TEMP }), pod = podFacts(refit, P);
  const g = (kg) => `${Math.round(kg * 1000)} g`;
  const hullMass = (refit.hull === "aluminium" ? refit.hull_tube_mass_aluminium : refit.hull_tube_mass_acrylic) + 2 * refit.flange_mass + refit.end_cap_mass + refit.penetrator_mass;
  const potting = P.system.n_motors * refit.potting_mass_per_motor;
  const fanMass = P.system.n_fans * P.fan.mass;
  const hullName = refit.hull === "aluminium" ? "Aluminium dry box" : "Acrylic dry box";
  const potName = refit.potting === "unfilled" ? "unfilled" : "filled";
  return [
    {
      id: "strip", kind: "remove", title: "Strip it",
      ask: "Drag the parts that can't get wet into the bin.",
      short: "Seawater shorts open windings and boards. The battery and ESCs move into a sealed box.",
      stats: [["4", "open motors"], ["4", "Noctua fans"], [`−${g(fanMass)}`, "fans off"]],
      remove: [
        // props first (you never pull a motor with its prop on); they are
        // kept on a tray, not binned: the same props go back on the potted
        // motors (the spec runs the same props in air and water, W4)
        { type: "prop", label: "Propeller", n: P.system.n_motors, mass: 0, keep: true },
        { type: "motor", label: "Open motor", n: P.system.n_motors, mass: 0 },        // re-fitted potted: mass in the motor step
        { type: "fan", label: "Noctua fan", n: P.system.n_fans, mass: -P.fan.mass },
        { type: "shell", label: "Open shell", n: 1, mass: 0 },                       // the shell is not in her mass budget
      ],
    },
    {
      id: "drybox", kind: "install", title: "Dry box",
      ask: "Drag the sealed hull under the frame.",
      short: `The hull keeps the battery and speed controllers dry. Heat flows from the controllers through the end caps to fins cooled by the water.${refit.fans ? " IP68 fans blow through them in air." : ""}`,
      stats: [[`+${(hullMass + (refit.fans ? fanMass : 0)).toFixed(2)} kg`, refit.fans ? "hull + fans" : "hull"], [`${f.batteryG.toFixed(2)} W/K`, "battery to air (was 0.26)"], [f.depthRating, "rated depth"]],
      piles: [{ type: "hull", label: hullName, spec: `4 in × 300 mm · ${g(hullMass)}`, n: 1, mass: hullMass + (refit.fans ? fanMass : 0) }],
      slots: [{ id: "hull", accepts: "hull" }],
    },
    {
      id: "motors", kind: "install", title: "Sealed motors", auto: true,
      ask: opts.prop && opts.prop !== HER_PROP_IN ? `Fit a potted motor on each arm. Each gets a ${opts.prop} in water prop.` : "Fit a potted motor on each arm.",
      short: `Epoxy protects the motor coils from water but slows heat loss. The seal adds ${f.sealKW.toFixed(2)} K/W of thermal resistance.`,
      stats: [[`+${g(potting)}`, "potting"], [`${f.sealKW.toFixed(2)} K/W`, "seal, each"], [f.motorLimitS === null ? "never" : `${Math.round(f.motorLimitS)} s`, "to 80 °C in air"]],
      // the potting's water-side trade-off, in one line: flat out (30 A) under water
      fact: (() => {
        const fl = waterFlatOut("filled", opts), un = waterFlatOut("unfilled", opts);
        return { filledC: fl.motorC, unfilledC: un.motorC, text: `Flat out in the sea (30 A), a motor settles at ${fl.motorC.toFixed(1)} °C; with unfilled epoxy, ${un.motorC.toFixed(1)} °C.` };
      })(),
      piles: [{ type: "potted", potting: refit.potting, label: `Potted motor, ${potName}`, spec: `MN4014 + ${g(refit.potting_mass_per_motor)} epoxy`, n: P.system.n_motors, mass: refit.potting_mass_per_motor }],
      slots: ["a", "b", "c", "d"].map((k) => ({ id: `motor-${k}`, accepts: "potted", corner: k })),
      // her props go back on: why not water propellers? (computed, not typed:
      // T = C_T rho n^2 D^4, so the same thrust needs n / sqrt(rho_sea / rho_air),
      // and the torque, so the current, is the same; spec section 4)
      // The race's water-prop drone (opts.prop, in): small props go on instead,
      // and at the same rpm thrust goes as D^4, so it could never lift off.
      note: (() => {
        const dens = seaRho(DUBAI) / P.system.air_density;
        const wp = opts.prop && opts.prop !== HER_PROP_IN ? opts.prop : null;
        if (wp) {
          const lift = (HER_PROP_IN / wp) ** 4;
          return {
            q: `Why ${wp} in props?`,
            a: `Seawater is ${Math.round(dens)}× denser than air, so a small prop is enough to swim. At the same rpm thrust goes as the diameter to the fourth power: a ${wp} in prop lifts 1/${Math.round(lift)} of her 15 in. This drone can't fly. The race doesn't need it to.`,
            dens, slower: Math.sqrt(dens), lift,
          };
        }
        return {
          q: "Why not water propellers?",
          a: `A hybrid has to fly too. The Loon Copter (Oakland University, 2018) swims on its stock air props: seawater is ${Math.round(dens)}× denser, so the same prop makes the same thrust turning ${Math.sqrt(dens).toFixed(0)}× slower, at the same motor current. Small ducted underwater thrusters can't lift a drone in air.`,
          dens, slower: Math.sqrt(dens),
        };
      })(),
    },
    // (picked on the drone select before the build, opts.picked: no choice step)
    ...(opts.picked ? [] : [driveStep(kit, opts)]),
    ...(drive === "geared" ? [gearboxStep(kit, P, opts.gear ?? null)] : []),
    ...(drive === "coaxial" ? [coaxStep(kit, P, opts)] : []),
    {
      id: "ballast", kind: "install", title: "Ballast tank",
      ask: "Drop the piston tank into the hull.",
      short: "Taking in water adds weight and helps the drone sink. Pumping it out makes rising easier. The pump only uses power while it runs.",
      stats: [[`+${g(refit.ballast_mass)}`, "tank + pump"], [`${Math.round(refit.tank_volume * 1e6)} ml`, `±${Math.abs(f.netBlownN - f.netHalfN).toFixed(1)} N trim`], ["6 W", "while pumping"]],
      piles: [{ type: "tank", label: "Piston tank", spec: `${Math.round(refit.tank_volume * 1e6)} ml · ${g(refit.ballast_mass)}`, n: 1, mass: refit.ballast_mass }],
      slots: [{ id: "tank", accepts: "tank" }],
    },
    {
      id: "pod", kind: "install", title: "Rescue pod",
      ask: "Hang the rescue pod under the hull.",
      short: `The sealed pod displaces ${pod.volumeL.toFixed(2)} L of water. Handing it over removes more buoyancy than weight. The drone feels ${pod.heavierAfterDropKg.toFixed(2)} kg heavier underwater.`,
      stats: [[`${pod.mass.toFixed(1)} kg`, "light, reel, lift bag"], [`${pod.volumeL.toFixed(2)} L`, "sealed"], [`+${pod.heavierAfterDropKg.toFixed(2)} kg`, "in water once dropped"]],
      piles: [{ type: "rescuepod", label: "Rescue pod", spec: `${pod.volumeL.toFixed(2)} L · ${pod.mass.toFixed(1)} kg`, n: 1, mass: pod.mass }],
      slots: [{ id: "rescuepod", accepts: "rescuepod" }],
    },
  ];
}

// Mass of her empty drone plus every part the steps add or take away:
// equals refitMass(kit) once all steps are done (test/refit.test.js).
export function buildSheetMass(steps, done, P = makeParams()) {
  let m = aircraftMass(P, false);
  for (const st of steps) {
    const n = done[st.id] ?? 0;
    if (st.kind === "choose") continue;      // a choice has no parts of its own
    if (st.kind === "remove") for (const r of st.remove) m += (done[`${st.id}:${r.type}`] ? r.n : 0) * r.mass;
    else for (const p of st.piles) m += Math.min(n, p.n) * p.mass;   // mass is per unit
  }
  return m;
}

// Is the drone sealed? Every step done. Returns the kit for the flight,
// or throws (the flight cannot start without the essential parts).
export function sealedKit(kit, steps, progress) {
  const missing = steps.filter((st) => !stepDone(st, progress));
  if (missing.length) throw new Error(`Not sealed: ${missing.map((s) => s.title).join(", ")} still to do.`);
  refitPreset(kit);
  return kit;
}

// progress: { [stepId]: count installed, [`${stepId}:${type}`]: true removed }
export function stepDone(st, progress) {
  if (st.kind === "choose") return st.options.some((o) => o.id === progress[st.id]);
  if (st.kind === "remove") return st.remove.every((r) => !!progress[`${st.id}:${r.type}`]);
  return (progress[st.id] ?? 0) >= st.slots.length;
}

