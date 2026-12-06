// ============================================================
// Quiz gates. Every number in a question is computed from the
// physics model at build time, so the quiz cannot drift away from
// what the simulation does. test/quiz.test.js re-checks each claim.
// ============================================================

import { makeParams, aircraftMass, escCapacitance, POWER_DATA, THROTTLE_DATA } from "../physics/params.js";
import { rates, makeControl, interp } from "../physics/thermal.js";
import { hoverThrottle, climbPowerRatio, powerRatio, hoverInducedVelocity, throttleForFlight, FLIGHT } from "../physics/flight.js";
import {
  REFITS, DUBAI as GULF, seaRho, refitMass, propellerCoefficients, continuityCalibration, propellerOperatingPoint, hydrostaticPressure,
  sinkConvectionWater, wetBulb, dragForce, dubaiParams, GEARED,
} from "../physics/aquatic.js";
import { heatsinkCooling } from "../physics/thermal.js";

const r1 = (x) => Math.round(x * 10) / 10;
const r0 = (x) => Math.round(x);

export function modelFacts(P = makeParams()) {
  const hover = hoverThrottle(P);
  const pBranch = interp(hover, THROTTLE_DATA, POWER_DATA);
  const y = [P.system.ambient_temp, 60, 60, 55, 0, 0, 0, 0];
  const r = rates(y, hover, makeControl({ mode: "constant", speed: 1 }), P);
  const thrustPerMotor = (aircraftMass(P) * P.system.gravity) / P.system.n_motors;
  return {
    mass: aircraftMass(P),
    hover,
    pBranch,
    escHeat: r.esc_heat_W,
    motorHeat: r.motor_heat_W,
    batteryHeat: r.battery_heat_W,
    fanPowerFull: r.cooling_power_W,
    escToSink: r.esc_to_sink_W,
    mdot: r.air_mass_flow_kg_s,
    sinkQ: r.sink_rejection_W,
    airOut: r.air_outlet_C,
    climbRatio4: climbPowerRatio(thrustPerMotor, 4, P),
    cruise12: levelFlightRatio(P, 12),
    inducedVelocity: r.induced_velocity_m_s,
    escCap: escCapacitance(P.esc),
    // racing (Street Race): full stick and boost, level flight
    v0: FLIGHT.maxHorizontalSpeed,
    v1: FLIGHT.boostSpeed,
    drag0: dragPower(P, FLIGHT.maxHorizontalSpeed),
    drag1: dragPower(P, FLIGHT.boostSpeed),
    motorHeat0: rates(y, levelThrottle(P, FLIGHT.maxHorizontalSpeed), makeControl({ mode: "constant", speed: 1 }), P).motor_heat_W,
    motorHeat1: rates(y, levelThrottle(P, FLIGHT.boostSpeed), makeControl({ mode: "constant", speed: 1 }), P).motor_heat_W,
  };
}

// Power to push through the air in level flight at V (flight model F4):
// drag ½ρ·CdA·V² times V.
export const dragPower = (P, V) => 0.5 * P.system.air_density * FLIGHT.cdA * V ** 3;

// Throttle for steady level flight at V: thrust tilts forward to balance
// drag (F4) and the rotors' induced flow follows momentum theory (F7),
// exactly as the flight model works it out.
export function levelThrottle(P, V) {
  const m = aircraftMass(P), g = P.system.gravity;
  const D = 0.5 * P.system.air_density * FLIGHT.cdA * V * V;
  const T = Math.hypot(m * g, D);
  const s = D / T;
  return throttleForFlight(T / P.system.n_motors, V * s, V * Math.sqrt(1 - s * s), P);
}

// Power ratio (vs hover, same thrust) in steady level flight at speed V:
// thrust tilts forward to balance drag (flight model F4), and Glauert
// momentum theory gives the induced velocity (F7).
export function levelFlightRatio(P, V) {
  const m = aircraftMass(P), g = P.system.gravity;
  const D = 0.5 * P.system.air_density * FLIGHT.cdA * V * V;
  const T = Math.hypot(m * g, D);
  const sinA = D / T; // disk tilt
  return powerRatio(T / P.system.n_motors, V * sinA, V * Math.sqrt(1 - sinA * sinA), P);
}

// The water level's numbers (docs/aquatic_model.md §11.3), from the
// aquatic model with Victoria's parameters, the standard refit and the
// level's sea (33 °C, 40 g/kg) and air (41.9 °C, dew point 27.2 °C).
// `depth` is the Atlantis floor the level dives to.
export function waterFacts({ refit = REFITS.filled, sea = GULF, depth = 40 } = {}) {
  const P = makeParams(), Pd = dubaiParams();
  const rhoA = P.system.air_density, rhoW = seaRho(sea);
  const prop = propellerCoefficients(P), cal = continuityCalibration(P);
  const ratio = Math.sqrt(rhoW / rhoA);                                     // same thrust: n_w / n_a = sqrt(rho_a / rho_w)
  const water = propellerOperatingPoint(cal.hover_thrust, rhoW, 25, P);      // her hover thrust, in seawater
  // the same through the gearbox drive's 5:1 water gear (R5b, W20)
  const gearedOp = propellerOperatingPoint(cal.hover_thrust, rhoW, 25, P, undefined, undefined, undefined, { gear_ratio: GEARED.gear_ratio, gear_eta: GEARED.gear_eta_water });
  const shaftAir = cal.hover_branch_power * P.esc.efficiency * P.motor.efficiency;
  const mass = refitMass(refit, P);
  const podBuoyancy = refit.pod_volume * rhoW;
  // the ESC heat sinks: her passive air path (fans removed) and with fans at 100 %, vs still seawater at 43 °C
  const Ta = Pd.system.ambient_temp;
  const gPassive = heatsinkCooling(Ta + 1, Ta, 0, Pd.system, Pd.fan, Pd.heatsink).q;
  const gFans = heatsinkCooling(Ta + 1, Ta, 1, Pd.system, Pd.fan, Pd.heatsink).q;
  const sinkW = sinkConvectionWater(43, 0, sea, P.system, P.heatsink);
  const hAir = P.heatsink.h_natural ?? 5;
  return {
    rhoA, rhoW, ratio, hoverRpm: cal.hover_rpm, waterRpm: water.rpm, airCurrent: cal.hover_current, waterCurrent: water.phase_current_A, gearedCurrent: gearedOp.phase_current_A, gearRatio: GEARED.gear_ratio,
    shaftAir, shaftWater: water.shaft_W, prop,
    mass, neutralL: (mass / rhoW) * 1000,
    depth, gaugeKPa: (hydrostaticPressure(depth, sea, P.system) - sea.p_atm) / 1000, absBar: hydrostaticPressure(depth, sea, P.system) / 1e5,
    gPassive, gFans, hSinkWater: sinkW.h, hSinkAir: hAir,
    wetBulb: wetBulb(sea, Pd.system), airT: Ta, dew: sea.dew_point,
    podMass: P.system.payload_mass, podL: refit.pod_volume * 1000, podBuoyancy, heavier: podBuoyancy - P.system.payload_mass,
    swimDrag: dragForce(1.0, sea, 0.05), flyDrag: 0.5 * rhoA * FLIGHT.cdA * 10 ** 2,
  };
}

function waterQuestions() {
  const w = waterFacts();
  return {
    "water-rpm": {
      concept: "Propellers in water",
      prompt: "A propeller makes the same thrust in seawater as in air. How much slower does it spin?",
      options: ["About 3× slower", `About ${r0(w.ratio)}× slower`, `About ${r0(w.rhoW / w.rhoA)}× slower`],
      answer: 1,
      explain: `Thrust ∝ ρ·n²·D⁴, so n falls with √ρ: √(${r1(w.rhoW)} / ${w.rhoA}) = ${r1(w.ratio)}. Her hover at ${r0(w.hoverRpm)} rpm becomes about ${r0(w.hoverRpm / w.ratio)} rpm. The ideal power falls by the same factor: ${r1(w.shaftAir)} W of shaft power becomes ${w.shaftWater.toFixed(1)} W.`,
    },
    "water-current": {
      concept: "Same push, same current",
      prompt: "And the motor current for that same thrust in water, with the prop straight on the motor?",
      options: [`About 1/${r0(w.ratio)} of it`, `The same, about ${r0(w.airCurrent)} A`, `${r0(w.ratio)}× more`],
      answer: 1,
      explain: `Torque per newton of thrust is (C_Q/C_T)·D in both media, and current follows torque: ${w.airCurrent.toFixed(2)} A in air, ${w.waterCurrent.toFixed(2)} A in water. So the copper heats the same, at 1/${r0(w.ratio)} of the shaft power: under water the motor is a torque source. (The gearbox drive's ${w.gearRatio}:1 water gear cuts it to ${w.gearedCurrent.toFixed(1)} A.)`,
    },
    "pod-buoyancy": {
      concept: "Buoyancy (Archimedes)",
      prompt: `The drone hands the diver its sealed ${w.podMass.toFixed(1)} kg, ${w.podL.toFixed(2)} L rescue pod under water. The drone then gets…`,
      options: [`${w.podMass.toFixed(1)} kg lighter in the water`, `${w.heavier.toFixed(2)} kg heavier in the water`, "No change: it was neutral"],
      answer: 1,
      explain: `The pod displaced ${w.podL.toFixed(2)} L × ${r1(w.rhoW)} kg/m³ = ${w.podBuoyancy.toFixed(2)} kg of seawater but weighed only ${w.podMass.toFixed(1)} kg. Hand it over and the drone loses ${w.podBuoyancy.toFixed(2)} kg of lift for ${w.podMass.toFixed(1)} kg of mass: ${w.heavier.toFixed(2)} kg heavy, more than the tank can trim.`,
    },
    "neutral-volume": {
      concept: "Neutral buoyancy",
      prompt: `What volume must the ${w.mass.toFixed(3)} kg refitted drone displace to float neutrally in this 33 °C sea?`,
      options: [`${(w.mass / 1000 * 1000).toFixed(2)} L`, `${w.neutralL.toFixed(2)} L`, `${(w.neutralL * 1.2).toFixed(2)} L`],
      answer: 1,
      explain: `V = m / ρ = ${w.mass.toFixed(3)} / ${r1(w.rhoW)} = ${w.neutralL.toFixed(2)} L. This warm sea is salty (40 g/kg), so it is denser than fresh water and floats the drone a little better.`,
    },
    "atlantis-pressure": {
      concept: "Hydrostatic pressure",
      prompt: `Atlantis lies ${w.depth} m down. What is the pressure on the hull there?`,
      options: [`About ${(w.absBar / 2).toFixed(1)} bar`, `About ${w.absBar.toFixed(1)} bar (${r0(w.gaugeKPa)} kPa gauge)`, `About ${r0(w.depth)} bar`],
      answer: 1,
      explain: `p = p_atm + ρ·g·z = 101.3 kPa + ${r1(w.rhoW)} × 9.81 × ${w.depth} = ${r0(w.gaugeKPa + 101.325)} kPa, ${w.absBar.toFixed(1)} bar. Every 10 m of seawater adds about one atmosphere. A rigid tank keeps its volume here; an air bladder would shrink to a fifth.`,
    },
    "esc-fans": {
      concept: "Cooling paths",
      prompt: `Why do the refit's ESCs overheat in ${r0(w.airT)} °C air?`,
      options: ["Seawater got inside", "The fans are gone: only natural convection cools the sinks", "The hull blocks the sun"],
      answer: 1,
      explain: `The fans came out for the dry box. The sinks' conductance falls from ${gFix(w.gFans)} W/K (fans 100 %) to ${gFix(w.gPassive)} W/K (natural convection), so the ESCs heat up in ${r1(w.airT)} °C air.`,
    },
    "sink-water": {
      concept: "Convection in water",
      prompt: "How much larger is the heat-transfer coefficient on the heat-sink fins in still seawater than in still air?",
      options: ["About 2×", `About ${r0(w.hSinkWater / w.hSinkAir)}×`, "About 3,400×"],
      answer: 1,
      explain: `About ${r0(w.hSinkWater)} W/(m²·K) in water (Bar-Cohen & Rohsenow, sink at 43 °C) vs ${w.hSinkAir} in air: water conducts 24× better and its boundary layers are thinner. 3,400× is the ratio of heat stored per cubic metre, not h.`,
    },
    "wet-bulb": {
      concept: "Evaporative cooling",
      prompt: `A wet drone climbs out into ${r1(w.airT)} °C air with a ${w.dew} °C dew point. How cold can a wet surface get?`,
      options: [`${r1(w.airT)} °C, the air temperature`, `About ${r0(w.wetBulb)} °C, the wet-bulb temperature`, `${w.dew} °C, the dew point`],
      answer: 1,
      explain: `Evaporating seawater carries away its latent heat, so a wet part can cool below the air until it dries: the wet-bulb temperature, ${r1(w.wetBulb)} °C here.`,
    },
    "swim-drag": {
      concept: "Drag in water",
      prompt: "Same drone, same drag area: which has more drag, swimming at 1 m/s or flying at 10 m/s?",
      options: ["Flying at 10 m/s", `Swimming: ${r1(w.swimDrag)} N vs ${w.flyDrag.toFixed(2)} N`, "About the same"],
      answer: 1,
      explain: `Drag = ½ρ·CdA·v². Seawater is ${r0(w.rhoW / w.rhoA)}× denser than air, which outweighs the 100× from v²: ${r1(w.swimDrag)} N swimming vs ${w.flyDrag.toFixed(2)} N flying.`,
    },
  };
}
const gFix = (x) => x.toFixed(3);

export function buildQuestions(P = makeParams()) {
  return { ...airQuestions(P), ...waterQuestions() };
}

function airQuestions(P) {
  const f = modelFacts(P);
  const net = 1.5; // W, illustrative imbalance used in Q "first-law"
  return {
    "heat-source": {
      concept: "Where heat comes from",
      prompt: `Hovering with a ${r1(f.mass)} kg drone, which part turns the most electrical power into heat?`,
      options: ["The ESCs", "The motors", "The battery"],
      answer: 1,
      explain: `Each motor wastes about ${r1(f.motorHeat)} W (75 % efficient) versus about ${r1(f.escHeat)} W per ESC (97 % efficient) and ${r1(f.batteryHeat)} W of I²R heat in the whole battery.`,
    },
    "fan-law": {
      concept: "Fan laws",
      prompt: "Fan power grows with the cube of fan speed. Halving the fan speed cuts its power to about…",
      options: ["One half", "One quarter", "One eighth"],
      answer: 2,
      explain: `(1/2)³ = 1/8. All four fans at full speed draw ${r1(f.fanPowerFull)} W through the converter, so half speed needs only about ${r1(f.fanPowerFull / 8 * 100) / 100} W. That is why the Optimized controller caps the fans at 50 %.`,
    },
    "first-law": {
      concept: "First Law (transient)",
      prompt: `An ESC makes ${r1(f.escHeat)} W of heat but only ${r1(f.escHeat - net)} W flows into its heat sink. What happens?`,
      options: ["Its temperature stays constant", "Its temperature rises", "Its temperature falls"],
      answer: 1,
      explain: `Energy in > energy out, so energy is stored: m·c·dT/dt = ${net} W. With m·c = ${r1(f.escCap)} J/K it heats at ${r1((net / f.escCap) * 60)} °C per minute until the outflow catches up.`,
    },
    "fans-cool": {
      concept: "Cooling paths",
      prompt: "In this design, which part do the four fans NOT cool?",
      options: ["The motors", "The ESC heat sinks", "Air flowing over the fins"],
      answer: 0,
      explain: `The fans blow through the ESC heat sinks. Motors are cooled by the propeller's downwash (about ${r1(f.inducedVelocity)} m/s in hover), so you manage motor heat with throttle, not fans.`,
    },
    "sssf": {
      concept: "Steady-flow energy balance",
      prompt: `A heat sink passes ${r1(f.sinkQ)} W into air flowing at ${(f.mdot * 1000).toFixed(2)} g/s (cp = 1005 J/kg·K) at ${P.system.ambient_temp} °C. The air leaves at about…`,
      options: [`${r1(P.system.ambient_temp + 0.3)} °C`, `${r1(f.airOut)} °C`, `${r1(P.system.ambient_temp + 12)} °C`],
      answer: 1,
      explain: `Q = ṁ·cp·(T_out − T_in) → T_out = ${P.system.ambient_temp} + ${r1(f.sinkQ)} / (${f.mdot.toFixed(5)} × 1005) = ${r1(f.airOut)} °C.`,
    },
    "bernoulli": {
      concept: "Bernoulli & lift",
      prompt: "How does a spinning propeller make thrust?",
      options: [
        "Air over the top must travel farther, so it goes faster",
        "It pushes air down: pressure drops above the disk and rises below it",
        "It heats the air underneath so the drone floats up",
      ],
      answer: 1,
      explain: `Air speeds up as it is drawn into the disk, so by Bernoulli its pressure drops above the disk. The blades then add a pressure jump, so the pressure below is higher. That jump times the disk area is the thrust. In hover the air crosses the disk at about ${r1(f.inducedVelocity)} m/s and reaches about ${r1(2 * f.inducedVelocity)} m/s in the wake below. (The "equal transit time" story is a myth.)`,
    },
    "climb-power": {
      concept: "Momentum theory",
      prompt: "Climbing at 4 m/s instead of hovering takes about how much more electrical power?",
      options: ["About the same", `About ${r0((f.climbRatio4 - 1) * 100)} % more`, "About 3 times more"],
      answer: 1,
      explain: `Rotor momentum theory: P/P_hover = Vc/2vh + √((Vc/2vh)² + 1) = ${f.climbRatio4.toFixed(2)}. More power means more ESC and motor losses, so long climbs heat things up.`,
    },
    "translational-lift": {
      concept: "Forward flight (translational lift)",
      prompt: "Cruising level at 12 m/s instead of hovering, the rotors need…",
      options: ["About the same power", `About ${r0((1 - f.cruise12) * 100)} % less power`, `About ${r0((1 - f.cruise12) * 100)} % more power`],
      answer: 1,
      explain: `Moving forward, each rotor meets fresh air, so it can make the same thrust while pushing air down more slowly. Induced power drops (momentum theory gives P/P_hover = ${f.cruise12.toFixed(2)} at 12 m/s). That is why hovering in place is the hottest way to fly.`,
    },
    "ambient": {
      concept: "Heat transfer ∝ ΔT",
      prompt: "The day warms from 25 °C to 40 °C. With a constant fan speed, the ESC ends up…",
      options: ["About 15 °C hotter", "About the same", "About twice as hot"],
      answer: 0,
      explain: "Every heat-transfer term in the model is proportional to a temperature difference, and heat generation does not depend on temperature. So the whole temperature history shifts up by exactly the 15 °C of extra ambient.",
    },
    "drag-cube": {
      concept: "Drag power ∝ v³",
      prompt: `Boosting down the Champs-Élysées from ${f.v0} to ${f.v1} m/s, the power it takes to push through the air grows about…`,
      options: [`${r1((f.v1 / f.v0) ** 2)} times`, `${r1((f.v1 / f.v0) ** 3)} times`, `${r1((f.v1 / f.v0) ** 4)} times`],
      answer: 1,
      explain: `Drag grows with speed squared, and you push through it ${r1(f.v1 / f.v0)} times faster, so its power, P = ½ρ·CdA·v³, grows with the cube: ${r1(f.v1 / f.v0)}³ = ${r1((f.v1 / f.v0) ** 3)}. For this drone: ${r0(f.drag0)} W at ${f.v0} m/s, ${r0(f.drag1)} W at ${f.v1} m/s.`,
    },
    "boost-heat": {
      concept: "Power → heat",
      prompt: `With the croissants aboard, boosting at ${f.v1} m/s instead of ${f.v0} makes each motor turn about how much more power into heat?`,
      options: [`About ${r0((f.motorHeat1 / f.motorHeat0 - 1) * 100)} % more`, "None: the fans carry it away", `About ${r1(f.drag1 / f.drag0)} times as much`],
      answer: 0,
      explain: `Each motor wastes a share of its power as heat: about ${r1(f.motorHeat0)} W at ${f.v0} m/s, ${r1(f.motorHeat1)} W at ${f.v1} m/s. Drag is only part of the power (the rest holds the ${r1(f.mass)} kg drone up), so the heat grows less than the drag. The fans cool the ESCs, not the motors.`,
    },
    "payload": {
      concept: "Mass → heat",
      prompt: "Why does a heavier package make the motors run hotter?",
      options: [
        "Heavier drones have more air resistance",
        "More thrust is needed, so more electrical power and more losses",
        "The battery gets heavier and hotter",
      ],
      answer: 1,
      explain: `Hover thrust = weight. Each motor turns 25 % of its input power into heat, so more thrust means more power and more heat. Today's ${r1(f.mass)} kg drone hovers at ${r0(f.hover * 100)} % throttle.`,
    },
  };
}

export const ALL_QUIZ_IDS = ["heat-source", "fan-law", "first-law", "fans-cool", "sssf", "bernoulli", "climb-power", "translational-lift", "ambient", "payload", "drag-cube", "boost-heat",
  "water-rpm", "water-current", "pod-buoyancy", "neutral-volume", "atlantis-pressure", "esc-fans", "sink-water", "wet-bulb", "swim-drag"];
// the water level's questions (they do not depend on the level's air or payload)
export const WATER_QUIZ_IDS = ALL_QUIZ_IDS.slice(12);
