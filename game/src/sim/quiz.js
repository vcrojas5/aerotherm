// ============================================================
// Quiz gates. Every number in a question is computed from the
// physics model at build time, so the quiz cannot drift away from
// what the simulation does. test/quiz.test.js re-checks each claim.
// ============================================================

import { makeParams, aircraftMass, escCapacitance, POWER_DATA, THROTTLE_DATA } from "../physics/params.js";
import { rates, makeControl, interp } from "../physics/thermal.js";
import { hoverThrottle, climbPowerRatio, powerRatio, hoverInducedVelocity, throttleForFlight, FLIGHT } from "../physics/flight.js";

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

export function buildQuestions(P = makeParams()) {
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

export const ALL_QUIZ_IDS = ["heat-source", "fan-law", "first-law", "fans-cool", "sssf", "bernoulli", "climb-power", "translational-lift", "ambient", "payload", "drag-cube", "boost-heat"];
