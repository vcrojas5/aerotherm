// ============================================================
// Thermal forecast: "if you keep flying exactly like this, which part
// reaches its limit first, and when?" Runs the validated thermal model
// forward from the drone's current state at its current throttle,
// cooling command, fan health and air temperature (RK4, 0.5 s step).
// Used by the HUD; it never changes the simulation.
// ============================================================

import { rk4Step } from "../physics/thermal.js";
import { COMPONENTS } from "./droneSim.js";

// only: one component's label (e.g. "ESC") to forecast that part alone
export function timeToLimit(drone, { horizon = 900, dt = 0.5, only = null } = {}) {
  // a drone with its own model (the water level's hybrid drone) answers for itself
  if (drone.timeToLimit) return drone.timeToLimit({ horizon, dt, only });
  const r = drone.lastRates;
  if (!r || drone.finished) return null;
  const throttle = r.throttle;
  const env = { ambient: drone.ambient, fanHealth: drone.fanHealthAt(drone.t) };
  const limits = COMPONENTS.filter((c) => c.limit(drone.P) !== null && (only === null || c.label === only)).map((c) => ({ ...c, lim: c.limit(drone.P) }));
  let y = drone.y.slice();
  for (const c of limits) if (y[c.index] >= c.lim) return { component: c.label, seconds: 0, limit: c.lim };
  for (let t = dt; t <= horizon + 1e-9; t += dt) {
    y = rk4Step(y, dt, throttle, drone.control, drone.P, env, drone.caps);
    for (const c of limits) if (y[c.index] >= c.lim) return { component: c.label, seconds: t, limit: c.lim };
  }
  return null; // nothing reaches its limit within the horizon
}

// Test Lab preview: what the parts reach after `seconds` of steady hover
// from a cold start at the chosen air temperature, payload, cooling
// strategy and heat-sink design. Same thermal model and RK4 as the flight.
import { initialState, capacitances, CONTROLLERS } from "../physics/thermal.js";
import { hoverThrottle } from "../physics/flight.js";
import { aircraftMass } from "../physics/params.js";
import { designParams } from "./design.js";

export function hoverForecast({ ambient, payload, strategy, design, seconds = 300, dt = 0.5 }) {
  const P = designParams(design, { payload_mass: payload, ambient_temp: ambient });
  const throttle = hoverThrottle(P);
  const caps = capacitances(P);
  let y = initialState(P, ambient);
  for (let t = 0; t < seconds - 1e-9; t += dt) y = rk4Step(y, dt, throttle, CONTROLLERS[strategy], P, { ambient }, caps);
  const part = (i, limit) => ({ temp: y[i], limit, spare: limit - y[i] });
  return {
    seconds, throttle, mass: aircraftMass(P),
    motor: part(2, P.motor.temp_limit), esc: part(1, P.esc.temp_limit), battery: part(0, P.battery.temp_limit),
    fanWh: y[6] / 3600,
  };
}
