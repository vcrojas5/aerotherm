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
  thrustToWeight, netBuoyancy, sealResistance, seaRho, steadyWater, maxWaterThrust,
} from "../physics/aquatic.js";
import { makeParams, aircraftMass } from "../physics/params.js";

export const DEFAULT_REFIT = "filled";
// the kits, standard first; each other kit changes one thing from it
export const REFIT_KITS = ["filled", "unfilled", "fans", "aluminium"];
// short names (the results screen, the leaderboard)
export const KIT_LABEL = { filled: "Sealed, filled potting", unfilled: "Sealed, unfilled potting", fans: "IP68 fans kept", aluminium: "Aluminium hull" };

// Does this mission start with the waterproof refit? The water level
// sets `refit: true` (or `aquatic: true`); a stub with either works.
export const needsRefit = (mission) => !!mission && (mission.refit === true || mission.aquatic === true);

// The kit name the flight gets. Unknown names and her unchanged drone
// are refused: there is no dive without the seals.
export function refitPreset(name) {
  if (name === "none") throw new Error("Her unchanged drone cannot dive: the refit is required.");
  if (!REFIT_KITS.includes(name)) throw new RangeError(`Unknown refit kit: ${name}`);
  return REFITS[name];
}

// What the flight is started with (src/ui/screens.js -> startMission).
export function refitFlightOptions(mission, kit) {
  refitPreset(kit);
  return {
    strategy: mission.defaultStrategy ?? "Optimized",
    payload: mission.payload,
    ambient: mission.ambient,
    design: null,
    tutorial: false,
    refit: kit,
  };
}

// The refit kit for a flight, for the renderer: the chosen one, else the
// standard kit on the water level, else none (every other level).
export function refitFor(mission, opts) {
  if (!needsRefit(mission)) return null;
  const k = opts?.refit;
  return REFIT_KITS.includes(k) ? k : DEFAULT_REFIT;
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
  const thrustN = maxWaterThrust(cfg.P, cfg.circuit);
  return { thrustN, motorC: steadyWater({ thrust: thrustN }, cfg).motor_C, seaC: cfg.sea.sea_temp };
}
export const waterFlatOut = (kit, { ambient = DUBAI_AIR_TEMP } = {}) => water30A(makeAquaticModel({ P: dubaiParams({}, ambient), refit: refitPreset(kit) }));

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
export function kitFacts(kit, { ambient = DUBAI_AIR_TEMP, seconds = 700 } = {}) {
  const key = `${kit}|${ambient}|${seconds}`;
  if (factsCache.has(key)) return factsCache.get(key);
  const refit = refitPreset(kit);
  const P = dubaiParams({}, ambient);
  const limits = { motor: P.motor.temp_limit, esc: P.esc.temp_limit, battery: P.battery.temp_limit };
  const mass = refitMass(refit);
  const throttle = hoverThrottle(mass);
  const cfg = makeAquaticModel({ P, refit });
  const rows = simulateHybrid([["air", seconds, throttle]], cfg, { dt: 0.1, outputStep: 1 });
  const last = rows[rows.length - 1].y;
  const f = {
    kit,
    name: refit.name,
    ambient,
    mass,
    massDelta: mass - refitMass(REFITS[DEFAULT_REFIT]),
    throttle,
    hoverPowerW: rows[0].rates.propulsion_power_W,
    thrustToWeight: thrustToWeight(mass),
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
  return { kit, facts: f, mass: kg(f.mass), water, ...cards[kit] };
}

// ------------------------------------------------------------ the build
// Steps in order. "remove" steps: drag each kind of part off the drone
// into the bin (the rest of that kind follow). "install" steps: drag the
// new part onto its glowing spot (identical parts then fit themselves).
// Every mass is the model's, so the build sheet sums to refitMass().
export function refitSteps(kit = DEFAULT_REFIT, P = makeParams(), opts = {}) {
  const refit = refitPreset(kit);
  const f = kitFacts(kit, opts), pod = podFacts(refit, P);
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
      short: `The battery and ESCs go inside. The heat sinks pass through the end caps, fins in the water.${refit.fans ? " IP68 fans blow through them in air." : ""}`,
      stats: [[`+${(hullMass + (refit.fans ? fanMass : 0)).toFixed(2)} kg`, refit.fans ? "hull + fans" : "hull"], [`${f.batteryG.toFixed(2)} W/K`, "battery to air (was 0.26)"], [f.depthRating, "rated depth"]],
      piles: [{ type: "hull", label: hullName, spec: `4 in × 300 mm · ${g(hullMass)}`, n: 1, mass: hullMass + (refit.fans ? fanMass : 0) }],
      slots: [{ id: "hull", accepts: "hull" }],
    },
    {
      id: "motors", kind: "install", title: "Sealed motors", auto: true,
      ask: "Fit a potted motor on each arm.",
      short: `Potted stators run flooded, like underwater thrusters. The seal adds ${f.sealKW.toFixed(2)} K/W between coil and water.`,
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
      note: (() => {
        const dens = seaRho(DUBAI) / P.system.air_density;
        return {
          q: "Why not water propellers?",
          a: `A hybrid has to fly too. The Loon Copter (Oakland University, 2018) swims on its stock air props: seawater is ${Math.round(dens)}× denser, so the same prop makes the same thrust turning ${Math.sqrt(dens).toFixed(0)}× slower, at the same motor current. Small ducted underwater thrusters can't lift a drone in air.`,
          dens, slower: Math.sqrt(dens),
        };
      })(),
    },
    {
      id: "ballast", kind: "install", title: "Ballast tank",
      ask: "Drop the piston tank into the hull.",
      short: "Pumping water in or out trims the drone: hover at zero rpm, or float up to fly out.",
      stats: [[`+${g(refit.ballast_mass)}`, "tank + pump"], [`${Math.round(refit.tank_volume * 1e6)} ml`, `±${Math.abs(f.netBlownN - f.netHalfN).toFixed(1)} N trim`], ["6 W", "while pumping"]],
      piles: [{ type: "tank", label: "Piston tank", spec: `${Math.round(refit.tank_volume * 1e6)} ml · ${g(refit.ballast_mass)}`, n: 1, mass: refit.ballast_mass }],
      slots: [{ id: "tank", accepts: "tank" }],
    },
    {
      id: "pod", kind: "install", title: "Rescue pod",
      ask: "Hang the rescue pod under the hull.",
      short: `A sealed ${pod.volumeL.toFixed(2)} L can for the diver's kit. Hand it over and the drone gets ${pod.heavierAfterDropKg.toFixed(2)} kg heavier in water.`,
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
  if (st.kind === "remove") return st.remove.every((r) => !!progress[`${st.id}:${r.type}`]);
  return (progress[st.id] ?? 0) >= st.slots.length;
}

