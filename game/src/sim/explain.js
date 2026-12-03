// ============================================================
// "What changes when I change this?" Every number here comes from
// the same functions the simulation runs, evaluated at the steady
// hover point for the given parameters, so the explanations shown
// in the game always agree with the drone's live readings.
// ============================================================

import { aircraftMass, propellerDiskArea, THROTTLE_DATA, POWER_DATA } from "../physics/params.js";
import { rates, makeControl, interp } from "../physics/thermal.js";
import { hoverThrottle, hoverInducedVelocity } from "../physics/flight.js";

const PASSIVE = makeControl({ mode: "passive", speed: 0 });

// Steady hover with every part at air temperature (heat generation does
// not depend on temperature in this model, so these are exact for any
// part temperature).
export function hoverPoint(P) {
  const m = aircraftMass(P);
  const g = P.system.gravity;
  const n = P.system.n_motors;
  const A = propellerDiskArea(P.system);
  const thrust = (m * g) / n;                     // N per rotor
  const throttle = hoverThrottle(P);
  const ok = Number.isFinite(throttle);
  const Ta = P.system.ambient_temp;
  const r = ok ? rates([Ta, Ta, Ta, Ta, 0, 0, 0, 0], throttle, PASSIVE, P) : null;
  const vi = hoverInducedVelocity(thrust, P);
  const rho = P.system.air_density;
  return {
    ok,
    mass: m,
    payload: P.system.payload_mass,
    ambient: Ta,
    thrustPerRotor: thrust,
    diskArea: A,
    diskLoading: thrust / A,                      // Pa = pressure jump across the disk
    inducedVelocity: vi,                          // m/s through the disk
    wakeVelocity: 2 * vi,                         // m/s far below (momentum theory)
    pressureAbove: -0.5 * rho * vi * vi,          // Pa relative to still air (Bernoulli)
    pressureBelow: 1.5 * rho * vi * vi,           // Pa relative to still air
    throttle,
    branchPower: ok ? interp(throttle, THROTTLE_DATA, POWER_DATA) : NaN,
    motorHeat: r ? r.motor_heat_W : NaN,
    escHeat: r ? r.esc_heat_W : NaN,
    batteryCurrent: r ? r.battery_current_A : NaN,
    batteryHeat: r ? r.battery_heat_W : NaN,
    propulsionPower: r ? r.propulsion_power_W : NaN,
  };
}

const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
const f0 = (x) => String(Math.round(x));
const pct = (x) => `${Math.round(x * 100)} %`;

// Plain-language lines for a change, each one a cause -> effect step.
export function explainChange(kind, from, to, before, after) {
  if (kind === "payload" || kind === "pickup" || kind === "dropoff") {
    const more = after.mass > before.mass;
    return [
      `Mass ${f1(before.mass)} → ${f1(after.mass)} kg, so each rotor must push ${f1(before.thrustPerRotor)} → ${f1(after.thrustPerRotor)} N to hover.`,
      `Pressure jump across each propeller disk (thrust ÷ disk area): ${f0(before.diskLoading)} → ${f0(after.diskLoading)} Pa. Air through the disk: ${f1(before.inducedVelocity)} → ${f1(after.inducedVelocity)} m/s.`,
      `Hover throttle ${pct(before.throttle)} → ${pct(after.throttle)}: each motor draws ${f0(before.branchPower)} → ${f0(after.branchPower)} W and wastes ${f1(before.motorHeat)} → ${f1(after.motorHeat)} W as heat.`,
      more ? "More heat with no extra cooling: the motors will now run hotter." : "Less heat to get rid of: the motors will cool toward a lower temperature.",
    ];
  }
  if (kind === "ambient") {
    const d = to - from;
    return [
      `Air temperature ${f0(from)} → ${f0(to)} °C. Heat generation does not change: it depends on power, not temperature.`,
      `Every heat loss is h·A·(T_part − T_air). With warmer air the same loss needs a hotter part, so each temperature drifts ${d > 0 ? "up" : "down"} by up to ${f0(Math.abs(d))} °C.`,
      "Air density is held constant in this model, so thrust and power stay the same.",
    ];
  }
  if (kind === "fan") {
    return [
      `Cooling: ${typeof from === "number" ? `fans ${pct(from)}` : from} → ${typeof to === "number" ? `fans ${pct(to)}` : to}.`,
      "Fans move air through the ESC heat sinks only. More air warms less on its way through the fins, so the sink sheds more heat at the same temperature. The biggest step is from fans off to fans on; past half speed the gain is small.",
      "Fan power follows the cube of speed (fan laws): half speed costs one eighth of the power. The motors are cooled by the propeller wash, not the fans.",
    ];
  }
  return [];
}
