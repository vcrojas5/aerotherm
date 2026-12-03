// ============================================================
// "Did you know?" cards: the short cutscene before each level.
// Each level teaches ONE idea that the level then puts into play,
// in two or three cards. Every number on a card is computed here
// from the validated model (src/physics) for that level's own air
// temperature, payload and hand-over state, so a card can never
// disagree with what the drone does in flight.
// test/didyouknow.test.js re-derives each number independently.
//
// A card is plain data:
//   { key, title, body, stat: { value, unit, label }, fig: { type, ... }, nums }
// `body` marks numbers with **bold**; `nums` holds the raw values.
// ============================================================

import {
  makeParams, aircraftMass, batteryEnergyJ, motorCapacitance, sinkSurfaceArea, sinkMass, propellerDiskArea,
} from "../physics/params.js";
import { rates, makeControl, heatsinkCooling, rk4Step, capacitances, CONTROLLERS, initialState } from "../physics/thermal.js";
import { hoverThrottle, throttleForFlight, climbPowerRatio, FLIGHT } from "../physics/flight.js";
import { hoverPoint } from "./explain.js";
import { prewarmState } from "./session.js";
import { designParams, checkDesign, BASELINE_DESIGN } from "./design.js";

const PASSIVE = makeControl({ mode: "passive", speed: 0 });
const HALF = makeControl({ mode: "constant", speed: 0.5 });   // Auto's ceiling (Optimized caps the fans at 50 %)
const FULL = makeControl({ mode: "constant", speed: 1 });

// ---------------------------------------------------------------- formatting
export const fmt = {
  w: (x) => (Math.abs(x) >= 10 ? String(Math.round(x)) : (Math.round(x * 10) / 10).toFixed(1)),
  one: (x) => (Math.round(x * 10) / 10).toFixed(1),
  int: (x) => String(Math.round(x)),
  pct: (x) => String(Math.round(x * 100)),
  clock: (s) => { const t = Math.round(s); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; },
  minsec: (s) => { const t = Math.round(s); const m = Math.floor(t / 60), r = t % 60; return m ? `${m} min${r ? ` ${r} s` : ""}` : `${r} s`; },
};

// ---------------------------------------------------------------- model helpers
const paramsFor = (m, payload = m.payload) =>
  makeParams({ system: { payload_mass: payload, ambient_temp: m.ambient, initial_temp: m.ambient } });

// Rates at an operating point, parts at air temperature (heat generation
// does not depend on part temperature in this model).
function ratesAt(P, throttle, control = PASSIVE, y = null) {
  const Ta = P.system.ambient_temp;
  return rates(y ?? [Ta, Ta, Ta, Ta, 0, 0, 0, 0], throttle, control, P);
}

// Throttle for steady level flight at V (thrust tilts forward to balance
// drag, flight model F4 + F7), exactly as the flight model works it out.
export function levelThrottle(P, V) {
  const m = aircraftMass(P), g = P.system.gravity;
  const D = 0.5 * P.system.air_density * FLIGHT.cdA * V * V;
  const T = Math.hypot(m * g, D);
  const s = D / T;
  return throttleForFlight(T / P.system.n_motors, V * s, V * Math.sqrt(1 - s * s), P);
}

// Run the thermal model from state y (RK4, like the flight) and sample
// one temperature. Stops early when that part reaches `stopAt`.
export function trace(P, y0, throttle, control, { seconds, part, env = {}, dt = 0.5, every = 5, stopAt = Infinity }) {
  const caps = capacitances(P);
  let y = y0.slice();
  const pts = [[0, y[part]]];
  let hit = null;
  const n = Math.round(seconds / dt), k = Math.round(every / dt);
  for (let i = 1; i <= n; i++) {
    y = rk4Step(y, dt, throttle, control, P, env, caps);
    if (y[part] >= stopAt) { hit = i * dt; pts.push([hit, y[part]]); break; }
    if (i % k === 0) pts.push([i * dt, y[part]]);
  }
  return { pts, hit, y };
}

const handover = new Map();
function handoverState(m) {
  const key = `${m.id}|${m.payload}|${m.ambient}|${m.prewarm.seconds}|${m.prewarm.strategy}|${m.prewarm.speed}`;
  if (!handover.has(key)) {
    const d = prewarmState(m.prewarm, { payload: m.payload, ambient: m.ambient });
    handover.set(key, { y: d.y.slice(), soc: d.soc });
  }
  return handover.get(key);
}

const card = (key, title, body, stat, fig, nums) => ({ key, title, body, stat, fig, nums });

// ---------------------------------------------------------------- levels

const LEVELS = {
  // Intro: where heat comes from, how a rotor lifts, and why the heat
  // bar climbs then levels off. Its quiz gates ask exactly these.
  "first-delivery"(m) {
    const P = paramsFor(m);
    const h = hoverPoint(P);
    const r = ratesAt(P, h.throttle);
    const shaft = r.shaft_power_W / P.system.n_motors;
    const rho = P.system.air_density;
    // motor temperature hovering from air temperature (Victoria's model, RK4)
    const G = r.motor_conductance_W_K;               // depends on thrust only
    const steady = m.ambient + r.motor_heat_W / G;   // heat in = heat out
    const warm = trace(P, initialState(P, m.ambient), h.throttle, CONTROLLERS[m.defaultStrategy], { seconds: 600, part: 2 });
    const perMin = 60 / motorCapacitance(P.motor);   // °C per minute for 1 W of imbalance
    return [
      card("energy", "Every lost watt turns into heat",
        `Neither part is perfect. The power the ESCs and motors lose doesn't vanish: it stays inside them as heat, and the motors lose by far the most.`,
        { value: `${fmt.int(r.motor_heat_W / r.esc_heat_W)}×`, unit: "", label: "as much heat in a motor as in an ESC" },
        { type: "energy", branch: r.branch_power_W, escLoss: r.esc_heat_W, motorLoss: r.motor_heat_W, shaft, escEff: P.esc.efficiency, motorEff: P.motor.efficiency },
        { branch: r.branch_power_W, escHeat: r.esc_heat_W, motorHeat: r.motor_heat_W, shaft, throttle: h.throttle }),
      card("lift", "A propeller is a pressure pump",
        `A spinning propeller pushes air down. Pressure drops above the blades and jumps below them, and that difference across the disk is what holds the drone up.`,
        { value: fmt.int(h.diskLoading), unit: "Pa", label: "pressure jump across each propeller" },
        { type: "rotor", vi: h.inducedVelocity, wake: h.wakeVelocity, above: h.pressureAbove, below: h.pressureBelow, dP: h.diskLoading },
        { vi: h.inducedVelocity, wake: h.wakeVelocity, dP: h.diskLoading, above: h.pressureAbove, below: h.pressureBelow, rho, diskArea: propellerDiskArea(P.system) }),
      card("first-law", "Heat in − heat out = warming",
        `A motor warms while it makes more heat than it sheds. The hotter it gets, the more it sheds, until the two balance and the temperature levels off.`,
        { value: fmt.int(steady), unit: "°C", label: "where a hovering motor levels off" },
        { type: "curve", unit: "°C", xMax: 600, yMin: m.ambient - 5, yMax: P.motor.temp_limit + 5,
          limit: P.motor.temp_limit, limitLabel: `Motor limit ${P.motor.temp_limit} °C`, air: m.ambient,
          series: [{ label: `Motor, hovering`, tone: "hot", pts: warm.pts }] },
        { steady, perMin, G, motorHeat: r.motor_heat_W, end: warm.pts[warm.pts.length - 1][1] }),
    ];
  },

  // FT-02: a hot drone and a 25 mWh cooling charge. Steady-flow air,
  // the cube law, and diminishing returns past half speed.
  "cool-budget"(m) {
    const P = paramsFor(m);
    const w = handoverState(m);
    const Ta = m.ambient, Ts = w.y[3], Te = w.y[1];
    const q = (s) => heatsinkCooling(Ts, Ta, s, P.system, P.fan, P.heatsink);
    const off = q(0), tenth = q(0.1), half = q(0.5), full = q(1);
    const fanW = (s) => (P.system.n_fans * P.fan.rated_power * s ** 3) / P.fan.converter_efficiency;
    const J = m.coolingCharge * 3600;
    const lastsFull = J / fanW(1), lastsHalf = J / fanW(0.5);
    const gain = half.q > 0 ? full.q / half.q - 1 : 0;
    const cube = fanW(1) / fanW(0.5);                  // fan law: (1/0.5)^3
    return [
      card("sssf", "Air carries the heat away",
        `ESC heat crosses a thermal pad into a finned sink. The fans blow air through the fins, and the air carries the heat off as it warms: Q = ṁ·cₚ·ΔT.`,
        { value: `+${fmt.one(half.T_out - Ta)}`, unit: "°C", label: "air warms on its way through the fins" },
        { type: "heatpath", tEsc: Te, tSink: Ts, tIn: Ta, tOut: half.T_out, mdot: half.mdot, q: half.q },
        { tEsc: Te, tSink: Ts, tIn: Ta, tOut: half.T_out, mdot: half.mdot, q: half.q, cp: P.system.air_cp }),
      card("fan-law", "Half the speed, one eighth of the power",
        `Fan power grows with the cube of fan speed. Your **${fmt.int(m.coolingCharge * 1000)} mWh** cooling charge lasts **${fmt.minsec(lastsFull)}** at Max, but **${fmt.minsec(lastsHalf)}** at half speed, the most Auto asks for.`,
        { value: `1/${fmt.int(cube)}`, unit: "", label: "the power at half speed" },
        { type: "cube", xMax: 1, xLabel: "Fan speed", yLabel: "Fan power", xFmt: "pct", yUnit: "W",
          k: fanW(1), points: [{ x: 0.5, y: fanW(0.5), label: "Auto ≤ 50 %" }, { x: 1, y: fanW(1), label: "Max 100 %" }] },
        { fanFull: fanW(1), fanHalf: fanW(0.5), lastsFull, lastsHalf, chargeJ: J, cube }),
      card("returns", "Past half speed, little gain",
        `Turning the fans on at all is the big step. Full speed costs **${fmt.int(cube)}×** the power of half speed and buys almost no extra cooling.`,
        { value: `+${fmt.int(gain * 100)}`, unit: "%", label: "cooling from half to full speed" },
        { type: "bars", unit: "W", rows: [
          { label: "Fans off", value: off.q, tone: "muted" },
          { label: "10 %", value: tenth.q, tone: "air" },
          { label: "50 % (Auto's max)", value: half.q, tone: "air" },
          { label: "100 % (Max)", value: full.q, tone: "air" },
        ], caption: `Heat one sink sheds at ${fmt.int(Ts)} °C in ${fmt.int(Ta)} °C air` },
        { off: off.q, tenth: tenth.q, half: half.q, full: full.q, gain, tSink: Ts, cube }),
    ];
  },

  // FT-04: the battery, not heat, ends the shift. E = P·t, the 20 %
  // reserve, and what mass costs in watts.
  "dinner-rush"(m) {
    const P = paramsFor(m);
    const w = handoverState(m);
    const Wh = batteryEnergyJ(P.battery) / 3600;
    const reserve = P.battery.minimum_soc;
    const spend = Math.max(0, w.soc - reserve) * Wh;
    const chem = (PP, thr) => ratesAt(PP, thr).chemical_power_W;     // what drains the battery (incl. I²R)
    const hover = chem(P, hoverThrottle(P));
    const heavy = m.delivery?.orders?.reduce((a, o) => (o.mass > a.mass ? o : a), m.delivery.orders[0]);
    const Pk = paramsFor(m, m.payload + (heavy?.mass ?? 0));
    const hoverHeavy = chem(Pk, hoverThrottle(Pk));
    const cruise = chem(P, levelThrottle(P, 12));
    const mins = (W) => (spend * 3600) / W / 60;
    return [
      card("battery", "A battery is an energy budget",
        `You take over mid-shift, and the last ${fmt.pct(reserve)} % is a reserve the battery won't give up. Every watt you draw shortens what's left.`,
        { value: fmt.int(spend), unit: "Wh", label: "left to spend before the reserve" },
        { type: "battery", soc: w.soc, reserve, wh: Wh, spend },
        { wh: Wh, soc: w.soc, reserve, spend }),
      card("mass-power", "Every order costs watts",
        `Thrust must equal weight, so every order you carry makes the motors work harder and drains the battery faster. Landed on a pad, they use nothing.`,
        { value: `+${fmt.int((hoverHeavy / hover - 1) * 100)}`, unit: "%", label: `power with the ${fmt.one(heavy?.mass ?? 0)} kg order` },
        { type: "bars", unit: "W", rows: [
          { label: "Landed", value: 0, tone: "muted", sub: "motors stopped" },
          { label: "Cruise 12 m/s", value: cruise, tone: "air", sub: `${fmt.one(mins(cruise))} min` },
          { label: "Hover, empty pod", value: hover, tone: "warm", sub: `${fmt.one(mins(hover))} min` },
          { label: `Hover + ${fmt.one(heavy?.mass ?? 0)} kg`, value: hoverHeavy, tone: "hot", sub: `${fmt.one(mins(hoverHeavy))} min` },
        ], caption: `Battery power, and how long your ${fmt.int(spend)} Wh lasts` },
        { hover, hoverHeavy, cruise, minsHover: mins(hover), minsHeavy: mins(hoverHeavy), minsCruise: mins(cruise), extraKg: heavy?.mass ?? 0 }),
    ];
  },

  // Boost: drag power grows with v³, and so does the heat.
  "street-race"(m) {
    const P = paramsFor(m);
    const rho = P.system.air_density, cdA = FLIGHT.cdA;
    const v0 = FLIGHT.maxHorizontalSpeed, v1 = FLIGHT.boostSpeed;
    const drag = (v) => 0.5 * rho * cdA * v ** 3;
    const heat = (thr) => ratesAt(P, thr).motor_heat_W;
    const hHover = heat(hoverThrottle(P)), h0 = heat(levelThrottle(P, v0)), h1 = heat(levelThrottle(P, v1));
    return [
      card("drag", "Drag power grows with speed cubed",
        `Drag grows with the square of speed, and you push through it faster too, so the power it takes grows with the cube: P = ½ρ·CdA·v³.`,
        { value: `×${fmt.one(drag(v1) / drag(v0))}`, unit: "", label: `drag power for ${fmt.one(v1 / v0)}× the speed` },
        { type: "cube", xMax: 26, xLabel: "Speed", yLabel: "Drag power", xFmt: "ms", yUnit: "W", k: 0.5 * rho * cdA,
          points: [{ x: v0, y: drag(v0), label: `${v0} m/s` }, { x: v1, y: drag(v1), label: `Boost ${v1} m/s` }] },
        { drag0: drag(v0), drag1: drag(v1), v0, v1, ratio: drag(v1) / drag(v0) }),
      card("boost-heat", "Boost cooks the motors",
        `More power means more heat in every motor, and in **${fmt.int(m.ambient)} °C** air there is little room to shed it. Boost on the straights, ease off for corners.`,
        { value: `+${fmt.int((h1 / h0 - 1) * 100)}`, unit: "%", label: "motor heat on boost" },
        { type: "bars", unit: "W", rows: [
          { label: "Hover", value: hHover, tone: "warm" },
          { label: `Cruise ${v0} m/s`, value: h0, tone: "air" },
          { label: `Boost ${v1} m/s`, value: h1, tone: "hot" },
        ], caption: "Heat made in each motor" },
        { hHover, h0, h1 }),
    ];
  },

  // A 60 m helipad: climbing is lifting weight, W·v, and costs more
  // than the lift alone (momentum theory).
  "canyon-run"(m) {
    const P = paramsFor(m);
    const mass = aircraftMass(P), g = P.system.gravity;
    const H = m.route?.finish?.roof ?? 60, vc = FLIGHT.maxClimbRate;
    const mgh = mass * g * H, mgv = mass * g * vc;
    const hov = hoverPoint(P);
    const ratio = climbPowerRatio(hov.thrustPerRotor, vc, P);
    const pHover = hov.propulsionPower, pClimb = pHover * ratio;
    return [
      card("climb-energy", "Climbing stores energy",
        `Lifting the drone to the **${fmt.int(H)} m** helipad stores m·g·h of energy, and the faster you climb, the faster you must supply it: m·g·v.`,
        { value: fmt.int(mgv), unit: "W", label: `just to lift ${fmt.one(mass)} kg at ${vc} m/s` },
        { type: "climb", height: H, mgh, mgv, mass },
        { mass, H, mgh, mgv, vc }),
      card("climb-power", "Climbs cost more than hovers",
        `A climbing rotor pushes air that is already rushing through it, so it needs more power than the lifting alone. Every extra watt heats the motors.`,
        { value: `+${fmt.int((ratio - 1) * 100)}`, unit: "%", label: `power climbing at ${vc} m/s` },
        { type: "bars", unit: "W", rows: [
          { label: "Hover", value: pHover, tone: "warm" },
          { label: `Climb ${vc} m/s`, value: pClimb, tone: "hot" },
        ], caption: "Power to the four motors (momentum theory)" },
        { ratio, pHover, pClimb }),
    ];
  },

  // 42 °C and a 3.5 kg crate: heat out is h·A·ΔT, and the ΔT is small.
  "pyramid-run"(m) {
    const P = paramsFor(m);
    const lim = P.motor.temp_limit, mild = 25;   // a mild day: First Delivery's air
    const gapMild = lim - mild, gapHot = lim - m.ambient;
    const h = hoverPoint(P);
    const Pl = paramsFor(m, 2.0);
    const hl = hoverPoint(Pl);
    const ctl = CONTROLLERS[m.defaultStrategy];
    const heavy = trace(P, initialState(P, m.ambient), h.throttle, ctl, { seconds: 360, part: 2, stopAt: lim });
    const light = trace(Pl, initialState(Pl, m.ambient), hl.throttle, ctl, { seconds: 360, part: 2, stopAt: lim });
    return [
      card("delta-t", "Heat needs a temperature gap",
        `Heat leaves a motor at Q = h·A·ΔT. The smaller the gap between the motor and the air, the less heat it can shed, and hot air shrinks the gap.`,
        { value: `−${fmt.int((1 - gapHot / gapMild) * 100)}`, unit: "%", label: "room to shed heat at its limit" },
        { type: "deltaT", limit: lim, airs: [mild, m.ambient] },
        { gapMild, gapHot, lim }),
      card("mass-heat", "A heavy crate is a heat source",
        `The **${fmt.one(m.payload)} kg** crate takes **${fmt.pct(h.throttle)} %** throttle just to hover, and every motor makes **${fmt.int(h.motorHeat)} W** of heat. Keep moving: hovering here overheats them.`,
        { value: heavy.hit ? fmt.clock(heavy.hit) : "6:00+", unit: "", label: `hovering until the motors hit ${lim} °C` },
        { type: "curve", unit: "°C", xMax: 360, yMin: m.ambient - 4, yMax: lim + 6, limit: lim, limitLabel: `Motor limit ${lim} °C`, air: m.ambient,
          series: [{ label: `${fmt.one(m.payload)} kg crate`, tone: "hot", pts: heavy.pts }, { label: "2.0 kg box", tone: "air", pts: light.pts }] },
        { throttle: h.throttle, motorHeat: h.motorHeat, hit: heavy.hit, lightHit: light.hit, lightHeat: hl.motorHeat }),
    ];
  },

  // FT-03: the fans die. Natural convection, a countdown you control
  // with how you fly, and the heat-sink size trade-off.
  "fan-failure"(m) {
    const P = paramsFor(m);
    const w = handoverState(m);
    const Ta = m.ambient, Ts = w.y[3], lim = P.esc.temp_limit;
    const hv = hoverPoint(P);
    const still = heatsinkCooling(Ts, Ta, 0, P.system, P.fan, P.heatsink).q;
    const fans = heatsinkCooling(Ts, Ta, 0.5, P.system, P.fan, P.heatsink).q;
    const dead = { ambient: Ta, fanHealth: 0 };
    const ctl = CONTROLLERS[m.defaultStrategy];
    const hover = trace(P, w.y, hv.throttle, ctl, { seconds: 480, part: 1, env: dead, stopAt: lim });
    const cruise = trace(P, w.y, levelThrottle(P, 12), ctl, { seconds: 480, part: 1, env: dead, stopAt: lim });
    // the biggest heat sink the website's design inputs allow (12 fins x 25 mm)
    const bigD = { ...BASELINE_DESIGN, n_fins: 12, fin_height_mm: 25 };
    const ok = checkDesign(bigD).valid;
    const Pb = designParams(bigD, { payload_mass: m.payload, ambient_temp: Ta, initial_temp: Ta });
    const aS = sinkSurfaceArea(P.heatsink), aB = sinkSurfaceArea(Pb.heatsink);
    const stillB = heatsinkCooling(Ts, Ta, 0, Pb.system, Pb.fan, Pb.heatsink).q;
    const addG = P.system.n_heatsinks * (sinkMass(Pb.heatsink) - sinkMass(P.heatsink)) * 1000;
    const dHeat = hoverPoint(Pb).motorHeat - hv.motorHeat;
    return [
      card("natural", "Without fans, heat piles up",
        `With the fans dead, only still air cools the sinks: natural convection. Each ESC makes far more heat than its sink can lose, so it keeps warming.`,
        { value: `${fmt.one(hv.escHeat / still)}×`, unit: "", label: "more heat in than still air takes out" },
        { type: "bars", unit: "W", rows: [
          { label: "ESC heat (in)", value: hv.escHeat, tone: "hot" },
          { label: "Still air (out)", value: still, tone: "muted" },
          { label: "Half-speed fans (before)", value: fans, tone: "air", ghost: true },
        ], caption: `One ESC and its sink, hovering in ${fmt.int(Ta)} °C air` },
        { escHeat: hv.escHeat, still, fans, tSink: Ts }),
      card("countdown", "Hovering is a countdown",
        `With dead fans the ESCs creep toward their ${lim} °C limit. Fast, level flight takes the least power: cruising at 12 m/s buys you **${cruise.hit ? fmt.minsec(cruise.hit) : "over 8 min"}**.`,
        { value: hover.hit ? fmt.clock(hover.hit) : "8:00+", unit: "", label: `hovering until the ESCs hit ${lim} °C` },
        { type: "curve", unit: "°C", xMax: Math.max(hover.hit ?? 480, cruise.hit ?? 480) + 20, yMin: Math.floor(w.y[1] - 6), yMax: lim + 4, limit: lim, limitLabel: `ESC limit ${lim} °C`, air: null,
          series: [{ label: "Hover", tone: "hot", pts: hover.pts }, { label: "Cruise 12 m/s", tone: "air", pts: cruise.pts }] },
        { hoverHit: hover.hit, cruiseHit: cruise.hit, startEsc: w.y[1] }),
      ...(ok ? [card("sink-size", "Bigger sinks: cooler ESCs, heavier drone",
        `Still air cools in proportion to area, so a bigger sink keeps the ESCs cooler. But every gram is lifted: each motor makes **+${fmt.one(dHeat)} W** more heat carrying four big ones.`,
        { value: `+${fmt.int(addG)}`, unit: "g", label: `for four ${fmt.one(aB / aS)}× bigger sinks` },
        { type: "sink", small: { fins: P.heatsink.n_fins, h: P.heatsink.fin_height * 1000, area: aS * 1e4, q: still },
          big: { fins: Pb.heatsink.n_fins, h: Pb.heatsink.fin_height * 1000, area: aB * 1e4, q: stillB } },
        { areaRatio: aB / aS, still, stillB, addG, dHeat })] : []),
    ];
  },
};

// ---------------------------------------------------------------- public

export const DYK_LEVEL_IDS = Object.keys(LEVELS);
export const hasDidYouKnow = (mission) => !!mission && Object.prototype.hasOwnProperty.call(LEVELS, mission.id);

const cache = new Map();
// The cards for a mission (cached), or [] when it has none.
export function didYouKnow(mission) {
  if (!hasDidYouKnow(mission)) return [];
  const key = `${mission.id}|${mission.ambient}|${mission.payload}`;
  if (!cache.has(key)) cache.set(key, LEVELS[mission.id](mission));
  return cache.get(key);
}

// Split "**bold**" marks into [{ text, bold }] runs (no HTML in the data).
export function bodyRuns(body) {
  return String(body).split(/\*\*/).map((text, i) => ({ text, bold: i % 2 === 1 })).filter((r) => r.text);
}
