// ============================================================
// Flight School (Learn). Lesson text and the numbers behind every
// interactive figure. All numbers are computed from the simulation's
// own functions, and test/lessons.test.js re-checks each claim.
// ============================================================

import {
  makeParams, aircraftMass, escCapacitance, propellerDiskArea, sinkFlowArea, fanInstalledMaxFlow,
  THROTTLE_DATA, POWER_DATA,
} from "../physics/params.js";
import { rates, makeControl, CONTROLLERS, heatsinkCooling, simulateProfile, interp } from "../physics/thermal.js";
import { hoverThrottle, climbPowerRatio } from "../physics/flight.js";
import { hoverPoint } from "./explain.js";
import { levelFlightRatio } from "./quiz.js";

const PASSIVE = makeControl({ mode: "passive", speed: 0 });

// ---------------------------------------------------------------- figures

// Where one branch's electrical power goes at a throttle setting.
export function energyFlow(P, throttle) {
  const Ta = P.system.ambient_temp;
  const r = rates([Ta, Ta, Ta, Ta, 0, 0, 0, 0], throttle, PASSIVE, P);
  const p = r.branch_power_W;
  return {
    throttle,
    branch: p,
    escLoss: r.esc_heat_W,
    motorLoss: r.motor_heat_W,
    shaft: r.shaft_power_W / P.system.n_motors,
    batteryCurrent: r.battery_current_A,
    batteryHeat: r.battery_heat_W,          // whole pack
    total: r.propulsion_power_W,
    thrustN: r.thrust_N,
    rpm: r.rpm,
  };
}

// Pressure along the rotor's axis, relative to still air (momentum
// theory + Bernoulli on each side of the disk). Heights in rotor radii,
// + above the disk. Far above: p = 0, v = 0. At the disk, just above:
// p = -1/2 rho vi^2. Just below: the disk adds dP = T/A = 2 rho vi^2,
// so p = +3/2 rho vi^2. Far below: p = 0 again, v = 2 vi.
// The axial velocity uses the classic actuator-disk solution
// v(z) = vi (1 + z / sqrt(R^2 + z^2)) for z below the disk measured
// downward, which runs from 0 far above through vi to 2 vi far below.
export function rotorAxis(P, nPoints = 81) {
  const h = hoverPoint(P);
  const rho = P.system.air_density;
  const R = P.system.propeller_diameter / 2;
  const vi = h.inducedVelocity;
  const pts = [];
  for (let k = 0; k < nPoints; k++) {
    const zR = 4 - (8 * k) / (nPoints - 1);            // +4 R above ... -4 R below
    const zDown = -zR * R;                              // m, + downward
    const v = vi * (1 + zDown / Math.sqrt(R * R + zDown * zDown));
    // Bernoulli separately on each side (energy is added only at the disk)
    const p = zR > 0 ? -0.5 * rho * v * v : 2 * rho * vi * vi - 0.5 * rho * v * v;
    pts.push({ zR, v, p });
  }
  return { hover: h, rho, R, vi, points: pts };
}

// ESC temperature while hovering for `seconds` with a cooling strategy.
export function escWarmup(P, strategy, seconds = 600) {
  const thr = hoverThrottle(P);
  const rows = simulateProfile([["Hover", seconds, thr]], CONTROLLERS[strategy], P, { dt: 0.1, outputStep: 5 });
  return rows.map((r) => ({ t: r.t, esc: r.y[1], sink: r.y[3], motor: r.y[2] }));
}

// Heat-sink steady-flow numbers at a fan speed, for a sink at T_sink.
export function sinkAtFanSpeed(P, speed, T_sink = 60) {
  const Ta = P.system.ambient_temp;
  const q = heatsinkCooling(T_sink, Ta, speed, P.system, P.fan, P.heatsink);
  const area = sinkFlowArea(P.heatsink);
  return {
    speed,
    mdot: q.mdot,
    velocity: q.mdot / (P.system.air_density * area),
    re: q.re,
    h: q.h,
    finEfficiency: q.eta_fin,
    q: q.q,
    tOut: q.T_out,
    // Effectiveness-NTU: Q = eps * mdot*cp * (T_sink - T_in), eps = 1 - exp(-UA / mdot*cp)
    effectiveness: q.mdot > 0 ? (q.T_out - Ta) / (T_sink - Ta) : 0,
    laminar: q.re < 2300,
    fanPowerAll: (P.system.n_fans * P.fan.rated_power * speed ** 3) / P.fan.converter_efficiency,
    flowFraction: speed,
  };
}

// Level flight and climb power relative to hover at the same weight.
export function powerCurves(P) {
  const level = [];
  for (let V = 0; V <= 16.0001; V += 0.5) level.push({ V, ratio: V === 0 ? 1 : levelFlightRatio(P, V) });
  const thrust = (aircraftMass(P) * P.system.gravity) / P.system.n_motors;
  const climb = [];
  for (let Vc = 0; Vc <= 4.0001; Vc += 0.25) climb.push({ Vc, ratio: climbPowerRatio(thrust, Vc, P) });
  const best = level.reduce((a, b) => (b.ratio < a.ratio ? b : a));
  return { level, climb, best };
}

// Hover at payload m: throttle, motor heat, and how long until the
// motors reach their limit at a given air temperature (or null).
export function payloadHover(payload, ambient, maxSeconds = 900) {
  const P = makeParams({ system: { payload_mass: payload, ambient_temp: ambient, initial_temp: ambient } });
  const h = hoverPoint(P);
  const rows = simulateProfile([["Hover", maxSeconds, h.throttle]], CONTROLLERS.Optimized, P, { dt: 0.1, outputStep: 1 });
  const hit = rows.find((r) => r.y[2] >= P.motor.temp_limit);
  return { payload, ambient, throttle: h.throttle, motorHeat: h.motorHeat, branchPower: h.branchPower, mass: h.mass, secondsToMotorLimit: hit ? hit.t : null };
}

// ---------------------------------------------------------------- lessons

const r0 = (x) => Math.round(x);
const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);

export function buildLessons(P = makeParams()) {
  const hov = hoverPoint(P);
  const flow = energyFlow(P, hov.throttle);
  const curves = powerCurves(P);
  const sinkOff = sinkAtFanSpeed(P, 0);
  const sinkTenth = sinkAtFanSpeed(P, 0.1);
  const sinkHalf = sinkAtFanSpeed(P, 0.5);
  const sinkFull = sinkAtFanSpeed(P, 1.0);
  const escCap = escCapacitance(P.esc);
  const heavy = payloadHover(4.0, 40);
  const light = payloadHover(1.4, 40);
  const climb4 = curves.climb[curves.climb.length - 1].ratio;
  const warm = Object.fromEntries(["Passive", "Optimized", "Continuous"].map((k) => [k, escWarmup(P, k, 1800)]));
  const passiveHit = warm.Passive.find((r) => r.esc >= P.esc.temp_limit);
  const clock = (t) => `${Math.floor(t / 60)} min${t % 60 ? ` ${Math.round(t % 60)} s` : ""}`;

  return [
    {
      id: "energy",
      title: "Where the energy goes",
      summary: "Follow one watt from the battery to the propeller and find out where the heat comes from.",
      steps: [
        {
          heading: "Four branches, two losses each",
          body: `The battery feeds four identical branches. In each one, an ESC turns battery DC into motor drive at ${r0(P.esc.efficiency * 100)} % efficiency, and the motor turns that into shaft power at ${r0(P.motor.efficiency * 100)} %. Everything lost becomes heat inside the part that lost it.`,
          widget: "energy-flow",
        },
        {
          heading: "Read it at hover",
          body: `Hovering with today's ${r1(hov.mass)} kg drone takes ${r0(hov.throttle * 100)} % throttle, so each branch draws ${r0(flow.branch)} W. The ESC loses ${r1(flow.escLoss)} W and the motor ${r1(flow.motorLoss)} W. The battery's internal resistance adds I²R = ${r1(flow.batteryHeat)} W at ${r1(flow.batteryCurrent)} A. Drag the throttle and see which loss grows fastest.`,
          widget: "energy-flow",
        },
      ],
      check: {
        prompt: "Per branch, which part turns the most power into heat?",
        options: ["The ESC (97 % efficient)", "The motor (75 % efficient)", "They lose the same"],
        answer: 1,
        explain: `The motor loses ${r0((1 - P.motor.efficiency) * 100)} % of what it receives, the ESC only ${r0((1 - P.esc.efficiency) * 100)} %. At hover that is ${r1(flow.motorLoss)} W versus ${r1(flow.escLoss)} W.`,
      },
    },
    {
      id: "bernoulli",
      title: "Bernoulli and the rotor",
      summary: "How a spinning propeller turns pressure into thrust, with the real numbers for this drone.",
      steps: [
        {
          heading: "Bernoulli along a streamline",
          body: "Where no energy is added, a moving fluid trades pressure for speed: p + ½ρv² stays constant along a streamline. Squeeze a garden hose and the water speeds up through the narrow nozzle while its pressure drops. A perfume atomizer and a carburetor's venturi use the same low pressure to pull liquid into fast air.",
          widget: "venturi",
        },
        {
          heading: "The rotor adds energy at the disk",
          body: `Above the propeller, air speeds up as it is drawn in, so its pressure drops below that of still air. At the disk the blades add energy: a pressure jump ΔP = T/A. Below it, the air keeps accelerating and its pressure falls back to ambient far downstream. Bernoulli holds on each side, not across the disk. For this drone in hover: ΔP = ${r1(hov.thrustPerRotor)} N ÷ ${(hov.diskArea).toFixed(3)} m² = ${r0(hov.diskLoading)} Pa.`,
          widget: "rotor",
        },
        {
          heading: "From pressure to speed",
          body: `Momentum theory links them: T = 2ρAv², so air crosses the disk at v = ${r1(hov.inducedVelocity)} m/s and reaches ${r1(hov.wakeVelocity)} m/s in the wake. That wash is what cools the motors. Add payload and watch every number rise together.`,
          widget: "rotor",
        },
        {
          heading: "The myth",
          body: "The famous story that air over the top \"must travel farther, so it goes faster\" is false: nothing makes the two parcels meet again at the trailing edge. A rotor or wing makes lift by turning the flow downward, and the pressure difference that does it is exactly what Bernoulli and momentum theory describe.",
          widget: null,
        },
      ],
      check: {
        prompt: "Just above a hovering rotor, the air pressure is…",
        options: ["Lower than still air", "The same as still air", "Higher than still air"],
        answer: 0,
        explain: `Air above the disk is speeding up with no energy added, so by Bernoulli its pressure falls: about ${r0(Math.abs(hov.pressureAbove))} Pa below ambient for this drone. The blades then add ${r0(hov.diskLoading)} Pa, so just below the disk it is ${r0(hov.pressureBelow)} Pa above ambient.`,
      },
    },
    {
      id: "first-law",
      title: "The First Law, one part at a time",
      summary: "Why temperatures climb, slow down and level off.",
      steps: [
        {
          heading: "Energy in, energy out, energy stored",
          body: `Each part is one lumped node: m·c·dT/dt = Q̇ in − Q̇ out. For one ESC, m·c = ${r1(escCap)} J/K, so a 1 W imbalance warms it by ${r1(60 / escCap)} °C every minute.`,
          widget: null,
        },
        {
          heading: "Why it levels off",
          body: "Heat out grows with the part's temperature (Q̇ = T_part − T_next, divided by a thermal resistance). As the ESC warms, Q̇ out rises until it equals Q̇ in, and the temperature stops changing: steady state. Pick a cooling strategy and watch half an hour of hovering in Victoria's model.",
          widget: "warmup",
        },
        {
          heading: "Where steady state lands",
          body: `Hovering at ${P.system.ambient_temp} °C, the ESC levels off near ${r0(warm.Continuous[warm.Continuous.length - 1].esc)} °C with the fans always on and near ${r0(warm.Optimized[warm.Optimized.length - 1].esc)} °C with the Optimized controller. With the fans off, natural convection can't carry the heat away fast enough: ${passiveHit ? `the ESC passes its ${P.esc.temp_limit} °C limit after ${clock(passiveHit.t)}` : "it keeps climbing for the whole half hour"}. The ESC heats slowly (m·c is small but so is the sink's conductance), which is why short missions rarely need the fans.`,
          widget: "warmup",
        },
      ],
      check: {
        prompt: "An ESC makes more heat than it can pass on. Its temperature…",
        options: ["Rises until heat out catches up", "Rises forever", "Stays constant"],
        answer: 0,
        explain: "Heat out is proportional to the temperature difference, so it grows as the ESC warms until it balances heat in. That level is the steady-state temperature.",
      },
    },
    {
      id: "convection",
      title: "Fans, fins and steady flow",
      summary: "What a fan actually does to a heat sink.",
      steps: [
        {
          heading: "Steady-state, steady-flow",
          body: `Air passing through the fins is an open system in steady flow: Q̇ = ṁ·cp·(T_out − T_in). At full fan speed each sink gets ${(sinkFull.mdot * 1000).toFixed(2)} g/s of air; at half speed ${(sinkHalf.mdot * 1000).toFixed(2)} g/s.`,
          widget: "sink",
        },
        {
          heading: "What the fan really changes",
          body: `Between the fins the flow is laminar (Reynolds number ${r0(sinkFull.re)} at full speed, under 2300) and fully developed, so the heat-transfer coefficient is set by the channel's shape: h = ${r1(sinkFull.h)} W/m²·K at any fan speed (Shah and London). The fan changes how much air carries the heat away. With little air, the air heats up along the fins and the last fins sit in warm air. In effectiveness form: Q̇ = ε·ṁcp·(T_sink − T_in), with ε = 1 − e^(−UA/ṁcp).`,
          widget: "sink",
        },
        {
          heading: "Diminishing returns",
          body: `For a sink at 60 °C the model gives ${r1(sinkOff.q)} W with the fans off (natural convection only), ${r1(sinkTenth.q)} W at 10 % speed, ${r1(sinkHalf.q)} W at 50 % and ${r1(sinkFull.q)} W at 100 %. Almost all of the benefit comes from turning the fans on at all. That is why the Optimized controller caps them at 50 %.`,
          widget: "sink",
        },
      ],
      check: {
        prompt: "Doubling the fan speed makes the air leaving the fins…",
        options: ["Hotter", "Cooler (more air carries the heat)", "Exactly the same temperature"],
        answer: 1,
        explain: `ṁ doubles, so each kilogram of air needs to warm less to carry the heat: at 60 °C the outlet is ${r1(sinkHalf.tOut)} °C at half speed and ${r1(sinkFull.tOut)} °C at full speed, even though the sink sheds more heat.`,
      },
    },
    {
      id: "fan-laws",
      title: "Fan laws",
      summary: "Why half speed costs only an eighth of the power.",
      steps: [
        {
          heading: "Flow, pressure, power",
          body: `For a fan, airflow ∝ speed, pressure ∝ speed², and power ∝ speed³. All four fans at full speed draw ${r1(sinkFull.fanPowerAll)} W through the converter. At half speed they move half the air for ${(sinkHalf.fanPowerAll).toFixed(3)} W, one eighth.`,
          widget: "fan-law",
        },
        {
          heading: "Why the Optimized controller stops at 50 %",
          body: "Victoria's optimized controller starts the fans at 55 °C and caps them at 50 %. That keeps most of the cooling benefit for a fraction of the energy: a good trade when every watt-hour comes out of the flight battery.",
          widget: "fan-law",
        },
      ],
      check: {
        prompt: "Running a fan at 80 % instead of 100 % cuts its power to about…",
        options: ["80 %", "64 %", "51 %"],
        answer: 2,
        explain: "0.8³ = 0.512: about half the power for 80 % of the airflow.",
      },
    },
    {
      id: "flight-power",
      title: "Climbing, hovering, cruising",
      summary: "Momentum theory explains why hovering is the hottest way to fly.",
      steps: [
        {
          heading: "Climbing costs extra",
          body: `In a climb the rotor must push air that is already moving through it, so it needs more power for the same thrust. At 4 m/s this drone needs ${r0((climb4 - 1) * 100)} % more power than in hover, and the extra power becomes extra ESC and motor heat.`,
          widget: "power-curve",
        },
        {
          heading: "Cruising saves power",
          body: `Moving forward, each rotor meets fresh air every instant, so it can make the same thrust while pushing air down more slowly (Glauert's momentum theory). Power falls to about ${r0(curves.best.ratio * 100)} % of hover near ${r0(curves.best.V)} m/s. Hovering in place is the most power-hungry way to fly.`,
          widget: "power-curve",
        },
      ],
      check: {
        prompt: "To keep the motors cool on a long trip you should…",
        options: ["Hover and wait for them to cool", "Keep moving forward at a steady speed", "Climb high and stay there"],
        answer: 1,
        explain: `Forward flight needs the least power (about ${r0(curves.best.ratio * 100)} % of hover near ${r0(curves.best.V)} m/s), so the motors make the least heat. Hovering makes the most.`,
      },
    },
    {
      id: "mass",
      title: "Mass makes heat",
      summary: "Why a heavier package is a thermal problem.",
      steps: [
        {
          heading: "Thrust equals weight",
          body: `To hover, the four rotors must lift the whole mass. At ${r1(light.mass)} kg the hover throttle is ${r0(light.throttle * 100)} %; at ${r1(heavy.mass)} kg it is ${r0(heavy.throttle * 100)} %, and each motor's heat rises from ${r1(light.motorHeat)} W to ${r1(heavy.motorHeat)} W.`,
          widget: "payload",
        },
        {
          heading: "Same cooling, more heat",
          body: `The motors are cooled only by the propeller wash, which grows much more slowly than the heat does. Hovering on a 40 °C day, the heaviest load reaches the motor's 80 °C limit after ${heavy.secondsToMotorLimit ? `${Math.floor(heavy.secondsToMotorLimit / 60)} min ${r0(heavy.secondsToMotorLimit % 60)} s` : "more than 15 minutes"}; the lightest ${light.secondsToMotorLimit ? `after ${Math.floor(light.secondsToMotorLimit / 60)} min ${r0(light.secondsToMotorLimit % 60)} s` : "never gets there in 15 minutes"}.`,
          widget: "payload",
        },
      ],
      check: {
        prompt: "You pick up a 1.6 kg order. The hover throttle…",
        options: ["Stays the same", "Goes up, and so does motor heat", "Goes down, because the battery works harder"],
        answer: 1,
        explain: "More weight needs more thrust; more thrust needs more electrical power; each motor wastes a quarter of what it receives as heat.",
      },
    },
  ];
}

export const LESSONS = buildLessons();
