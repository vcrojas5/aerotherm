// ============================================================
// One simulated drone = flight dynamics + validated thermal model
// + mission constraints. Used identically for the player and the
// computer-controlled rivals (no rival gets different physics).
// ============================================================

import { makeParams, aircraftMass } from "../physics/params.js";
import {
  rates, rk4Step, capacitances, initialState, stateOfCharge, makeControl, CONTROLLERS, MOTORS_STOPPED, energyResidual,
} from "../physics/thermal.js";
import { makeFlightState, stepFlight, FLIGHT } from "../physics/flight.js";

// Mission constraints = the design thresholds in parameters.py
// (assumed limits, not manufacturer-certified; see the spreadsheet).
export const COMPONENTS = [
  { key: "battery", label: "Battery", index: 0, limit: (P) => P.battery.temp_limit },
  { key: "esc", label: "ESC", index: 1, limit: (P) => P.esc.temp_limit },
  { key: "motor", label: "Motor", index: 2, limit: (P) => P.motor.temp_limit },
  { key: "sink", label: "Heat sink", index: 3, limit: () => null }, // no limit in the model
];

// Payloads the published motor data can carry: hover must sit inside
// the 0.50-1.00 throttle data AND leave climb authority (T/W >= 1.3).
// Below 1.4 kg the lowest test point (50 % throttle) already lifts more
// than the drone weighs, so the model has no data to hover with.
export const PAYLOAD_RANGE = { min: 1.4, max: 4.0 };
export const AMBIENT_RANGE = { min: 0, max: 50 }; // same slider range as aerotherm.py

export const STATUS = {
  PARKED: "parked",
  FLYING: "flying",
  LANDED: "landed",
  DELIVERED: "delivered",
  OVERHEATED: "overheated",
  BATTERY: "battery-reserve",
};

export class DroneSim {
  constructor({
    name = "You",
    params = makeParams(),
    strategy = "Optimized",
    ambient = params.system.ambient_temp,
    start = { x: 0, y: 0, z: 0, yaw: 0 },
    fanHealthAt = () => 1,
    coolingCharge = null,
    wind = null,
  } = {}) {
    this.name = name;
    this.P = params;
    this.ambient = ambient;
    this.P.system.ambient_temp = ambient;
    this.P.system.initial_temp = ambient;
    this.T0 = ambient;       // start temperature: reference for the energy balance
    this.caps = capacitances(this.P);
    this.y = initialState(this.P, ambient);
    this.flight = makeFlightState(start);
    this.t = 0;              // mission clock [s]
    this.airTime = 0;
    this.status = STATUS.PARKED;
    this.failure = null;     // { kind, component, t, value, limit }
    this.fanHealthAt = fanHealthAt;
    // Wind (flight.js F8): (x, y, z, t) -> air velocity {x, y, z} m/s, or
    // null for calm air. Every drone in a session flies in the same field.
    this.wind = wind;
    this.windNow = null;     // the air velocity at the drone on the last step (HUD)
    // Cooling charge (a mission's fan energy budget, Wh; null = no limit).
    // The fans draw it down by exactly the cooling energy the model
    // integrates (y[6]); once it is spent they stop for the rest of the
    // flight, through the same fan-health input a fan failure uses.
    this.coolingCharge = coolingCharge;
    this.chargeBaseJ = 0;    // y[6] when the charge was fitted (a relay's earlier leg used its own)
    this.chargeEmptyAt = null;
    // After a cut-out the drone falls (stepFall) until it hits the ground.
    this.falling = false;
    this.crash = null;       // { height, speed, t } once it has hit
    this.setStrategy(strategy);
    this.peak = [ambient, ambient, ambient, ambient];
    this.lastRates = null;
    this.history = [];       // sampled once per second for charts / results
    this.nextSample = 0;
    this.distance = 0;
    // Flight statistics (read by badges and results; never fed back)
    this.stats = { maxSpeed: 0, fastTime: 0, hoverTime: 0, climbTime: 0, payloadChanges: 0 };
    this.bumps = 0;          // wall contacts (each new contact counts once)
    this.sinceContact = Infinity;
  }

  // Change the carried mass in flight (a pickup or drop-off). Mass only
  // enters the model through the thrust needed, so the next step's
  // throttle, power and heat follow from it with no other change.
  setPayload(kg) {
    if (!(kg >= PAYLOAD_RANGE.min - 1e-9 && kg <= PAYLOAD_RANGE.max + 1e-9)) {
      throw new RangeError(`Payload must be ${PAYLOAD_RANGE.min}-${PAYLOAD_RANGE.max} kg (got ${kg}).`);
    }
    this.P.system.payload_mass = kg;
    this.stats.payloadChanges += 1;
  }

  get payload() { return this.P.system.payload_mass; }

  // Change the surrounding air temperature (Test Lab). Every heat-loss
  // term uses the current air temperature; the energy balance keeps
  // the start temperature T0 as its reference, so it still closes.
  setAmbient(c) {
    if (!(c >= AMBIENT_RANGE.min && c <= AMBIENT_RANGE.max)) {
      throw new RangeError(`Air temperature must be ${AMBIENT_RANGE.min}-${AMBIENT_RANGE.max} °C (got ${c}).`);
    }
    this.ambient = c;
    this.P.system.ambient_temp = c;
  }

  // First Law check for the whole aircraft [J]: energy drawn from the
  // battery minus heat rejected, fan work and stored heat. ~0 always.
  get energyResidual() { return energyResidual(this.y, this.P, this.T0, this.caps); }

  setStrategy(strategy) {
    if (typeof strategy === "number") {
      if (!(strategy >= 0 && strategy <= 1)) throw new RangeError("Manual fan speed must be 0-1");
      this.strategy = "Manual";
      this.control = makeControl({ mode: "constant", speed: strategy });
    } else {
      if (!CONTROLLERS[strategy]) throw new Error(`Unknown strategy ${strategy}`);
      this.strategy = strategy;
      this.control = CONTROLLERS[strategy];
    }
  }

  get finished() {
    return [STATUS.DELIVERED, STATUS.OVERHEATED, STATUS.BATTERY].includes(this.status);
  }

  get temps() { return this.y.slice(0, 4); }
  get soc() { return stateOfCharge(this.y, this.P); }
  get coolingEnergyWh() { return this.y[6] / 3600; }
  get chargeLeftWh() { return this.coolingCharge === null ? null : Math.max(0, this.coolingCharge - (this.y[6] - this.chargeBaseJ) / 3600); }
  get chargeEmpty() { return this.chargeEmptyAt !== null; }
  // Fraction of fan speed available: broken fans, or no charge left, give 0.
  fanHealth(t = this.t) { return this.chargeEmpty ? 0 : this.fanHealthAt(t); }
  // A battery cut (over-temperature or the reserve) takes all power, fans and lights too.
  get powerLost() { return this.failure?.component === "Battery"; }
  get batteryEnergyWh() { return this.y[4] / 3600; }

  // Margin to each limited component's threshold (deg C); smallest wins.
  margins() {
    return COMPONENTS.filter((c) => c.limit(this.P) !== null).map((c) => ({
      ...c, value: this.y[c.index], limitValue: c.limit(this.P), margin: c.limit(this.P) - this.y[c.index],
    }));
  }

  // Advance one fixed step. world.groundHeight / world.collide are optional.
  step(input, dt, world = null) {
    if (this.finished) return;
    const prev = { ...this.flight.pos };
    // Roofs count as ground only when the drone is above them.
    const yPrev = this.flight.pos.y;
    const ground = world ? (x, z) => world.groundHeight(x, z, this.flight.pos.y, yPrev) : () => 0;
    const p0 = this.flight.pos;
    const w = this.wind ? (this.windNow = this.wind(p0.x, p0.y, p0.z, this.t)) : null;
    const throttle = stepFlight(this.flight, input, dt, this.P, ground, w);
    if (world?.collide) {
      // One bump per contact, not one per step spent against a wall: the
      // push-back frees the drone for a step or two, so touches less than
      // half a second apart belong to the same contact.
      const hit = world.collide(prev, this.flight);
      if (hit) { if (this.sinceContact > 0.5) this.bumps += 1; this.sinceContact = 0; } else this.sinceContact += dt;
    }

    const env = { ambient: this.ambient, fanHealth: this.fanHealth(this.t) };
    const t = this.flight.airborne || throttle > 0 ? throttle : MOTORS_STOPPED;

    // Before the first take-off a cold drone sits at ambient, so nothing
    // changes. A drone that has already flown (relay, see session.js)
    // keeps cooling on the pad and the mission clock runs.
    if (this.status === STATUS.PARKED && t === MOTORS_STOPPED && !this.prewarm) {
      this.lastRates = rates(this.y, MOTORS_STOPPED, this.control, this.P, env);
      return;
    }

    this.y = rk4Step(this.y, dt, t, this.control, this.P, env, this.caps);
    this.lastRates = rates(this.y, t, this.control, this.P, env);
    this.t += dt;
    if (this.coolingCharge !== null && !this.chargeEmpty && (this.y[6] - this.chargeBaseJ) / 3600 >= this.coolingCharge) this.chargeEmptyAt = this.t;
    if (this.flight.airborne) this.airTime += dt;
    this.distance += Math.hypot(this.flight.pos.x - prev.x, this.flight.pos.z - prev.z);
    if (this.flight.airborne) {
      const v = this.flight.vel;
      const sp = Math.hypot(v.x, v.z);
      this.stats.maxSpeed = Math.max(this.stats.maxSpeed, sp);
      if (sp >= 10) this.stats.fastTime += dt;
      if (sp < 1 && Math.abs(v.y) < 0.5) this.stats.hoverTime += dt;
      if (v.y > 1) this.stats.climbTime += dt;
    }
    // (a relay drone cooling on the pad stays PARKED until it first lifts off)
    if (!(this.status === STATUS.PARKED && t === MOTORS_STOPPED)) this.status = this.flight.airborne ? STATUS.FLYING : STATUS.LANDED;

    for (let i = 0; i < 4; i++) this.peak[i] = Math.max(this.peak[i], this.y[i]);

    if (this.t >= this.nextSample) {
      this.history.push({
        t: this.t, temps: this.temps, throttle: t, fan: this.lastRates.fan_speed,
        soc: this.soc, cooling: this.coolingEnergyWh, alt: this.flight.pos.y,
        power: this.lastRates.terminal_power_W, payload: this.P.system.payload_mass, ambient: this.ambient,
        heat: this.P.system.n_motors * (this.lastRates.motor_heat_W + this.lastRates.esc_heat_W) + this.lastRates.battery_heat_W,
        y: this.y.slice(), rates: { current: this.lastRates.battery_current_A, motorHeat: this.lastRates.motor_heat_W, escHeat: this.lastRates.esc_heat_W, batteryHeat: this.lastRates.battery_heat_W },
        speed: Math.hypot(this.flight.vel.x, this.flight.vel.y, this.flight.vel.z), residual: this.energyResidual,
      });
      this.nextSample += 1;
    }

    // Mission constraints. Crossing one trips the protection: an ESC or
    // motor thermal cut-out stops the motors; a battery over-temperature
    // or the reserve makes the battery management system cut the power.
    for (const m of this.margins()) {
      if (m.margin < 0) return this.cutOut(STATUS.OVERHEATED, { kind: "thermal", component: m.label, t: this.t, value: m.value, limit: m.limitValue });
    }
    if (this.soc < this.P.battery.minimum_soc) {
      this.cutOut(STATUS.BATTERY, { kind: "battery", component: "Battery", t: this.t, value: this.soc, limit: this.P.battery.minimum_soc });
    }
  }

  // The motors stop. In the air the drone then falls (stepFall).
  cutOut(status, failure) {
    this.status = status;
    // the state at the moment it tripped, for the results' explanation
    this.failure = { ...failure, rates: this.lastRates, vel: { ...this.flight.vel } };
    const f = this.flight;
    f.thrust = { x: 0, y: 0, z: 0 };
    f.throttle = 0;
    this.falling = f.airborne;
    this.fallFrom = f.pos.y;
    this.fallTime = 0;
    this.lastRates = rates(this.y, MOTORS_STOPPED, this.control, this.P, { ambient: this.ambient, fanHealth: this.powerLost ? 0 : this.fanHealth(this.t) });
  }

  // Free fall after a cut-out: no thrust, so only gravity and the same
  // drag as in flight (F1, F4 in flight.js) act, semi-implicit Euler like
  // stepFlight. Walls stop it sideways; it ends on whatever is below.
  // The thermal state is left as it was at the cut-out.
  stepFall(dt, world = null) {
    if (!this.falling) return;
    const f = this.flight, v = f.vel, P = this.P;
    // drag on the air-relative velocity (F8); calm air: u = v
    const w = this.wind ? this.wind(f.pos.x, f.pos.y, f.pos.z, this.t + this.fallTime) : null;
    const u = w ? { x: v.x - w.x, y: v.y - w.y, z: v.z - w.z } : v;
    const kD = (0.5 * P.system.air_density * FLIGHT.cdA * Math.hypot(u.x, u.y, u.z)) / aircraftMass(P);
    if (w) { v.x -= kD * u.x * dt; v.y += (-P.system.gravity - kD * u.y) * dt; v.z -= kD * u.z * dt; }
    else { v.x -= kD * v.x * dt; v.y += (-P.system.gravity - kD * v.y) * dt; v.z -= kD * v.z * dt; }
    const prev = { ...f.pos };
    f.pos.x += v.x * dt; f.pos.y += v.y * dt; f.pos.z += v.z * dt;
    this.fallTime += dt;
    world?.collide?.(prev, f);
    const ground = world ? world.groundHeight(f.pos.x, f.pos.z, f.pos.y, prev.y) : 0;
    if (f.pos.y <= ground) {
      this.crash = { height: this.fallFrom - ground, speed: Math.hypot(v.x, v.y, v.z), t: this.fallTime };
      f.pos.y = ground;
      f.vel = { x: 0, y: 0, z: 0 };
      f.airborne = false;
      this.falling = false;
    }
  }

  markDelivered() {
    if (!this.finished) this.status = STATUS.DELIVERED;
  }
}
