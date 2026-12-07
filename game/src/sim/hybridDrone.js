// ============================================================
// The refitted drone that flies AND swims (the water level).
//
// Same interface as DroneSim (the session, HUD, renderer and tests read
// it the same way), with three differences:
//  - Thermal: every step goes through aquatic.js stepHybrid in the
//    medium the drone is in (air / water / surface), with the chosen
//    refit (potting, hull, fans). thermal.js is never called directly,
//    and her air model is still what runs in the air (W1).
//  - Motion: flight.js in the air, fed the refit's mass (refitMass, plus
//    the tank's water and the film; flight.js itself is unchanged: it
//    gets a copy of the parameters whose payload makes that mass);
//    physics/swim.js under water.
//  - The surface (W8, §5.5, §5.6): descending onto open water, the motors
//    are cut with the gear 0.05 m above it (SWIM.cutHeight; the props are
//    still 0.26 m clear: they must not touch the water spinning, §4.4)
//    and the drone drops in; once the props are a radius deep they
//    restart in water. Coming up with the climb held, the props reach the
//    ventilation zone and the air model takes over: the breach. A drone
//    that floats with its props clear takes off from the water like
//    from a pad (float-and-fly, §5.5).
// Every other level keeps using DroneSim, untouched.
// ============================================================

import { DroneSim, STATUS } from "./droneSim.js";
import { aircraftMass } from "../physics/params.js";
import { MOTORS_STOPPED } from "../physics/thermal.js";
import { stepFlight } from "../physics/flight.js";
import {
  REFITS, withDrive, naviatorParams, DUBAI as GULF, makeAquaticModel, initialHybridState, stepHybrid, ratesHybrid, seaRho, energyResidual as hybridResidual,
  steadyWater, airInput, caveAir,
} from "../physics/aquatic.js";
import { SWIM, makeSwim, swimBody, stepSwim, submergedFraction, propDepth, motorsCanSwimTilted, entryShock, tmaxAt } from "../physics/swim.js";

// The ballast pump's running fraction added to a thermal input (W17)
function withPump(input, medium, pump) {
  if (medium === "air") return typeof input === "number" ? airInput({ throttle: input, pump }) : { ...input, pump };
  if (medium === "water") return { ...input, pump };
  return { ...(input ?? {}), pump };
}

export const MEDIUM_LABEL = { air: "Air", water: "Water", surface: "Surface" };
export const THERMAL_DT = 0.1;   // s: the thermal step (see HybridDroneSim.thermal)

export class HybridDroneSim extends DroneSim {
  constructor({ refit = "filled", drive = "direct", gear = null, sea = GULF, ...opts } = {}) {
    super(opts);
    if (!REFITS[refit] || refit === "none") throw new RangeError(`Unknown refit kit: ${refit}`);
    this.refitName = refit;
    this.drive = drive;
    this.refit = withDrive(REFITS[refit], drive, drive === "geared" ? gear : null);   // R5b: her props on the motors, or the two-speed gearbox (W20) at its water ratio
    this.gear = drive === "geared" ? this.refit.gear_ratio : null;
    // the Naviator layout (W22): eight of her branches, a coaxial pair on each arm
    if (this.refit.coaxial) this.P = naviatorParams(this.P);
    this.sea = sea;
    this.podAboard = this.refit.pod;
    this.cfg = makeAquaticModel({ P: this.P, refit: this.refit, sea, control: this.control });
    this.h = initialHybridState(this.cfg, Array(4).fill(this.ambient), "air");
    this.y = this.h.y;
    this.swim = makeSwim({ P: this.P, refit: this.refit, sea });
    // flight.js reads the mass through aircraftMass(P): a copy whose payload makes the refit's mass
    this.Pf = { ...this.P, system: { ...this.P.system, drive_eta: this.refit.gear_eta_air, coax_kappa: this.refit.coaxial ? this.refit.kappa_int : 1 } };
    this.mode = "air";            // which motion model runs: "air" (flight.js) or "water" (swim.js)
    this.medium = "air";          // where the thermal model is: air / water / surface
    this.fill = 0;                // ballast tank, 0 blown .. 1 full (take off blown: no water to lift)
    this.ballast = "blow";        // pump target: "blow" (empty) or "flood" (full)
    this.swimCap = Infinity;      // a speed cap the session may set (none on the level now)
    this.entries = [];            // every water entry: { t, speed, g, hard }
    this.breaches = [];           // every exit: { t, kind: "breach" | "float" }
    this.pending = [];            // events for the session to emit
    this.maxDepth = 0;
    this.waterTime = 0;
    this.lastSwim = null;
    this.syncFlightMass();
    this.lastRates = this.rates("air", MOTORS_STOPPED);
  }

  setStrategy(s) {
    super.setStrategy(s);
    if (this.cfg) this.cfg.control = this.control;   // the fans kit's fans follow the keys
  }

  // seawater on the parts (W16) and in the tank, kg
  get filmWater() { const n = this.P.system; return n.n_motors * (this.y[8] ?? 0) + n.n_heatsinks * (this.y[9] ?? 0); }
  get tankWater() { return this.fill * this.refit.tank_volume * this.swim.rho; }
  // (cached: it changes only with the tank, the pod and the film)
  get body() {
    const fill = this.fill, pod = this.podAboard, water = this.filmWater, c = this.bodyCache;
    if (c && c.fill === fill && c.pod === pod && c.water === water) return c.body;
    const body = swimBody(this.swim, { fill, pod, water });
    this.bodyCache = { fill, pod, water, body };
    return body;
  }
  // the mass flying in the air: the refit, its film and whatever is in the tank
  get massAir() { return this.body.mass + this.tankWater; }
  get underwater() { return this.mode === "water" && submergedFraction(this.flight.pos.y, this.level) >= 1; }
  get depth() { return Math.max(0, this.level - this.flight.pos.y); }
  get netBuoyancy() { return this.body.net; }
  get level() { return this.levelNow ?? 0; }
  get fansFitted() { return !!this.refit.fans; }

  syncFlightMass() {
    this.Pf.system.payload_mass = this.massAir - aircraftMass(this.P, false);
  }

  // The ballast key: flood <-> blow (the pump runs only with its inlet wet)
  toggleBallast() { return this.setBallast(this.ballast === "flood" ? "blow" : "flood"); }
  setBallast(mode) {
    if (mode !== "flood" && mode !== "blow") throw new Error(`Unknown ballast mode ${mode}`);
    if (!this.refit.ballast) return this.ballast;
    this.ballast = mode;
    return mode;
  }

  // The rescue pod is handed over: 2.0 kg and 2.37 L off the drone (§5.2)
  dropPod() {
    if (!this.podAboard) return false;
    this.podAboard = false;
    this.P.system.payload_mass = 0;        // nothing hangs under the hull any more (the renderer reads it)
    this.syncFlightMass();
    return true;
  }

  step(input, dt, world = null) {
    if (this.finished) return;
    const level = this.levelNow = world?.sea ? world.sea.level : 0;
    const f = this.flight, prev = { ...f.pos }, yPrev = f.pos.y;
    let medium, hInput, swimOut = null;

    // the pump (SW4): only with its inlet (low on the hull) under water.
    // pumpOn: the fraction of this step it ran, for its 6 W draw (W17)
    this.pumpOn = 0;
    if (this.refit.ballast && submergedFraction(f.pos.y, level) >= 0.5) {
      const target = this.ballast === "flood" ? 1 : 0, k = (SWIM.pumpRate / this.refit.tank_volume) * dt;
      this.pumpOn = k > 0 ? Math.min(1, Math.abs(target - this.fill) / k) : 0;
      this.fill = Math.abs(target - this.fill) <= k ? target : this.fill + Math.sign(target - this.fill) * k;
    }

    if (this.mode === "air") {
      this.syncFlightMass();
      const ground = world ? (x, z) => world.groundHeight(x, z, f.pos.y, yPrev) : () => 0;
      let throttle = stepFlight(f, input, dt, this.Pf, ground, null);
      // Over open water, low and coming down: the motors stop before the
      // props can touch it (§4.4), and the drone drops in (§5.6).
      const overWater = !!world?.sea && world.floorAt(f.pos.x, f.pos.z) < level - 0.3;
      if (overWater && f.airborne && f.pos.y - level <= SWIM.cutHeight && f.vel.y <= 0) {
        this.mode = "water";
        f.thrust = { x: 0, y: 0, z: 0 };
        f.throttle = 0;
        throttle = 0;
        this.pending.push({ type: "motors-cut", speed: -f.vel.y });
        this.entryPending = true;            // the splash is recorded when it touches (maybe this very step)
      }
      if (world?.collide) this.collide(world, prev, dt);
      medium = "air";
      hInput = f.airborne || throttle > 0 ? throttle : MOTORS_STOPPED;
      if (this.mode === "water") hInput = MOTORS_STOPPED;
    } else {
      const sys = this.P.system, body = this.body;
      const pd = propDepth(f.pos.y, level), wantsUp = (input.climb ?? 0) > 0.05;
      // the exits: props clear of the water (floating) or coming up through
      // the ventilation zone fast enough, with the climb held (W8, §5.5)
      const floating = pd < 0, rising = pd < sys.propeller_diameter / 2 && f.vel.y >= SWIM.breachSpeed;
      if (wantsUp && (floating || rising)) {
        this.mode = "air";
        f.airborne = true;
        f.axis = null;               // flight.js has no attitude state: the renderer tilts it from the thrust again
        this.breaches.push({ t: this.t, kind: floating ? "float" : "breach", speed: f.vel.y });
        this.pending.push({ type: "breach", kind: floating ? "float" : "breach", speed: f.vel.y });
        this.syncFlightMass();
        const throttle = stepFlight(f, input, dt, this.Pf, () => -Infinity, null);
        if (world?.collide) this.collide(world, prev, dt);
        medium = "air";
        hInput = throttle;
      } else {
        const wasDry = this.entryPending || submergedFraction(f.pos.y, level) === 0;
        const vIn = Math.hypot(f.vel.x, f.vel.y, f.vel.z);
        // W8 with the attitude (swim.js SW6): the highest prop a radius under
        const motors = motorsCanSwimTilted(f, level, body, this.swim);
        const ground = world ? (x, z, y) => world.groundHeight(x, z, y, y) : () => -Infinity;
        swimOut = stepSwim(f, input, dt, this.swim, body, { level, motors, ground, maxSpeed: this.swimCap });
        f.airborne = true;          // swimming: never "landed" (it can rest on the bottom)
        if (wasDry && submergedFraction(f.pos.y, level) > 0) {
          this.entryPending = false;
          const e = { t: this.t, ...entryShock(vIn, body.mass, this.swim) };
          this.entries.push(e);
          this.pending.push({ type: "splash", ...e });
          // a slam is a knock, like hitting a wall (it costs the same), but
          // it is the water that was hit: the HUD's splash card says so
          if (e.hard) { this.bumps += 1; this.lastHit = { what: "water", under: false }; }
        }
        if (!this.motorsWereOn && motors) this.pending.push({ type: "motors-water" });
        this.motorsWereOn = motors;
        if (world?.collide) this.collide(world, prev, dt);
        // back up out of the water with no thrust (a bounce): still the water model, in air
        const s = submergedFraction(f.pos.y, level);
        if (s === 0) { medium = "air"; hInput = MOTORS_STOPPED; }
        else if (motors) { medium = "water"; hInput = { thrust: swimOut.thrustPerMotor, speed: swimOut.speed, depth: swimOut.depth, advance: swimOut.advance }; }
        else { medium = "surface"; hInput = null; }
      }
    }
    this.lastSwim = swimOut;
    // in a cave's air pocket the air is the cave's (aquatic.js caveAir: at
    // the sea's temperature, saturated, so a wet part cannot evaporate)
    this.inCave = medium === "air" && !!world?.sea?.desc?.airPocket?.(f.pos);
    if (this.inCave) hInput = airInput({ throttle: hInput, ...caveAir(this.sea) });

    // Before the first take-off a cold drone sits at ambient: nothing changes
    if (this.status === STATUS.PARKED && medium === "air" && hInput === MOTORS_STOPPED && !this.prewarm) {
      this.medium = medium;
      this.lastRates = this.rates(medium, hInput);
      return;
    }
    if (medium !== this.medium && (medium !== "air" || this.medium !== "air")) this.pending.push({ type: "medium", from: this.medium, to: medium });
    this.thermal(medium, hInput, dt);
    this.medium = medium;
    this.t += dt;
    if (this.mode === "water") { this.waterTime += dt; this.maxDepth = Math.max(this.maxDepth, this.depth); }
    if (f.airborne) this.airTime += dt;
    this.distance += Math.hypot(f.pos.x - prev.x, f.pos.z - prev.z);
    if (f.airborne && this.mode === "air") {
      const v = f.vel, sp = Math.hypot(v.x, v.z);
      this.stats.maxSpeed = Math.max(this.stats.maxSpeed, sp);
      if (sp >= 10) this.stats.fastTime += dt;
      if (sp < 1 && Math.abs(v.y) < 0.5) this.stats.hoverTime += dt;
      if (v.y > 1) this.stats.climbTime += dt;
    }
    if (!(this.status === STATUS.PARKED && hInput === MOTORS_STOPPED)) this.status = f.airborne ? STATUS.FLYING : STATUS.LANDED;
    for (let i = 0; i < 4; i++) this.peak[i] = Math.max(this.peak[i], this.y[i]);
    if (this.t >= this.nextSample) {
      const r = this.lastRates;
      this.history.push({
        t: this.t, temps: this.temps, throttle: r.throttle, fan: r.fan_speed, soc: this.soc, cooling: this.coolingEnergyWh,
        alt: f.pos.y, power: r.terminal_power_W, payload: this.P.system.payload_mass, ambient: this.ambient, medium,
        heat: this.P.system.n_motors * (r.motor_heat_W + r.esc_heat_W) + r.battery_heat_W,
        y: this.y.slice(), rates: { current: r.battery_current_A, motorHeat: r.motor_heat_W, escHeat: r.esc_heat_W, batteryHeat: r.battery_heat_W },
        speed: Math.hypot(f.vel.x, f.vel.y, f.vel.z), residual: this.energyResidual, depth: this.depth, fill: this.fill,
        // the water side, from the same rates (src/sim/export.js): the rates' own medium,
        // thrust per motor, phase current, rpm, net force in water, latent heat (whole drone)
        dive: {
          medium: r.medium, thrust: r.thrust_N, phaseI: r.phase_current_A, rpm: r.rpm, net: this.body.net,
          latent: this.P.system.n_motors * (r.motor_latent_W ?? 0) + this.P.system.n_heatsinks * (r.sink_latent_W ?? 0),
        },
      });
      this.nextSample += 1;
    }
    for (const m of this.margins()) {
      if (m.margin < 0) return this.cutOut(STATUS.OVERHEATED, { kind: "thermal", component: m.label, t: this.t, value: m.value, limit: m.limitValue });
    }
    if (this.soc < this.P.battery.minimum_soc) this.cutOut(STATUS.BATTERY, { kind: "battery", component: "Battery", t: this.t, value: this.soc, limit: this.P.battery.minimum_soc });
  }

  // The thermal model is stepped every THERMAL_DT (0.1 s, the step the
  // aquatic port is validated at against the Python solver: within
  // 0.02 °C, test/aquatic.test.js), with the inputs of the physics steps
  // in between averaged (time-weighted). A change of medium, or the
  // motors starting or stopping in the air, closes the interval first,
  // so no average ever mixes media or reaches below the 0.50 data point.
  thermal(medium, input, dt) {
    // (a cave's air, an airInput, is kept apart from the open air's: "cave-air")
    const cave = medium === "air" && input !== null && typeof input === "object";
    const thr = cave ? input.throttle : input;
    const kind = medium === "air" ? (cave ? "cave-" : "") + (thr === MOTORS_STOPPED ? "air-stopped" : "air") : medium;
    const acc = this.acc;
    if (acc && acc.kind !== kind) this.flushThermal();
    const a = this.acc ??= { kind, medium, dt: 0, thr: 0, thrust: 0, speed: 0, depth: 0, advance: 0 };
    a.dt += dt;
    a.pump = (a.pump ?? 0) + (this.pumpOn ?? 0) * dt;
    if (kind === "air" || kind === "cave-air") a.thr += thr * dt;
    else if (kind === "water") { a.thrust += input.thrust * dt; a.speed += input.speed * dt; a.depth += input.depth * dt; a.advance += (input.advance ?? input.speed) * dt; }
    if (a.dt >= THERMAL_DT - 1e-9) this.flushThermal();
  }
  flushThermal() {
    const a = this.acc;
    if (!a || a.dt <= 0) { this.acc = null; return; }
    let input = a.kind === "air" ? a.thr / a.dt : a.kind === "air-stopped" ? MOTORS_STOPPED
      : a.kind === "cave-air" ? airInput({ throttle: a.thr / a.dt, ...caveAir(this.sea) })
      : a.kind === "cave-air-stopped" ? airInput({ throttle: MOTORS_STOPPED, ...caveAir(this.sea) })
      : a.kind === "water" ? { thrust: a.thrust / a.dt, speed: a.speed / a.dt, depth: a.depth / a.dt, advance: a.advance / a.dt } : null;
    // an average of thrusts each inside the limit at its own inflow can sit a hair over the limit
    // at the averaged inflow (W19): held to it, so the operating point never asks over 30 A
    if (a.kind === "water") input.thrust = Math.min(input.thrust, tmaxAt(this.swim, input.advance));
    if (a.pump > 0) input = withPump(input, a.medium, Math.min(1, a.pump / a.dt));
    this.h = stepHybrid(this.h, input, a.dt, a.medium, this.cfg);
    this.y = this.h.y;
    this.hInput = input;
    this.hMedium = a.medium;
    this.lastRates = this.rates(a.medium, input);
    this.acc = null;
  }

  bump(hit, dt) {
    if (hit) { if (this.sinceContact > 0.5) this.bumps += 1; this.sinceContact = 0; } else this.sinceContact += dt;
  }

  // world.collide, and what a counted bump hit (lastHit, for the HUD's
  // card: { what: a solid's kind or "rock", under: under water }).
  // Settling onto rock or coming up under a ledge slowly (no wall, under
  // the 2 m/s safe-entry speed, §5.6) is resting on it, not a knock: the
  // drone is stopped there as before, and nothing is counted.
  collide(world, prev, dt) {
    const f = this.flight, vy = f.vel.y, info = {};
    const hit = world.collide(prev, f, info);
    const resting = hit && info.vertical && this.mode === "water" && Math.abs(vy) <= SWIM.safeEntry;
    const before = this.bumps;
    this.bump(hit && !resting, dt);
    if (this.bumps > before) this.lastHit = { what: info.what ?? "building", under: this.mode === "water" && f.pos.y < this.level };
  }

  // The rates the HUD and renderer read, for the medium the drone is in.
  // (Under water there is no air throttle: it reads 0, not NaN.)
  rates(medium = this.hMedium ?? this.medium, input = this.hInput ?? MOTORS_STOPPED) {
    const r = ratesHybrid(this.y, medium, medium === "air" ? (input ?? MOTORS_STOPPED) : input, this.cfg);
    return Number.isFinite(r.throttle) ? r : { ...r, throttle: 0 };
  }

  // The First Law for the whole drone, latent heat included (aquatic.js)
  get energyResidual() { return hybridResidual(this.y, this.cfg, this.h.T0); }

  // "If you keep going like this": the hybrid model run forward in the
  // medium and at the input of now (the HUD's forecast; forecast.js asks
  // the drone when it can answer for itself). The fixed 0.5 s RK4 of the
  // other levels, with two changes for cost (the sea-water rates, with
  // their property fits and convection correlations, cost ~0.07 ms each
  // in Chrome: 1800 steps over 900 s took ~130 ms in water, a hitch once
  // a second while diving):
  //  - it stops early once the parts have settled (see forecastSteps);
  //  - it can run a few steps at a time (forecastSteps), so the HUD spreads
  //    one forecast over several frames. timeToLimit runs it all at once.
  timeToLimit(opts = {}) {
    const it = this.forecastSteps(opts);
    for (;;) { const r = it.next(); if (r.done) return r.value; }
  }

  // Settled: no part can reach its limit in what is left of the horizon.
  // Checked every 5 s of forecast after the first 30 s: every limited part
  // changes by less than 0.02 °C/s, no faster than 5 s before (the fast
  // transients have died away; what is left is the slow drift, e.g. the
  // battery's), and even warming at twice its present rate for the rest
  // of the horizon it stays 0.5 °C under its limit. Never while a water
  // film is still drying on the parts (y[8], y[9], W16): its latent heat
  // holds a part nearly level until the film is gone, then it climbs (a
  // plateau the rates cannot see coming). Under water the parts
  // settle in 1 to 2 minutes (the water takes the heat), in the air a
  // climbing part never passes this test, so its crossing is still found
  // step by step. Checked against the full fixed-step forecast in
  // test/water-entry.test.js (and offline on 3,888 states x 2: identical).
  // (settle: false runs the whole horizon, as the forecast did before)
  *forecastSteps({ horizon = 900, dt = 0.5, only = null, settle = true } = {}) {
    if (!this.lastRates || this.finished) return null;
    const limits = this.margins().filter((c) => only === null || c.label === only).map((c) => ({ label: c.label, index: c.index, lim: c.limitValue }));
    let st = { ...this.h, y: this.h.y.slice() };
    for (const c of limits) if (st.y[c.index] >= c.lim) return { component: c.label, seconds: 0, limit: c.lim };
    const input = this.hInput ?? MOTORS_STOPPED, medium = this.hMedium ?? this.medium, cfg = this.cfg;
    const every = Math.max(1, Math.round(5 / dt));
    let prevRate = null;
    for (let k = 1, t = dt; t <= horizon + 1e-9; k++, t = k * dt) {
      const before = st.y;
      st = stepHybrid(st, input, dt, medium, cfg);
      for (const c of limits) if (st.y[c.index] >= c.lim) return { component: c.label, seconds: t, limit: c.lim };
      if (settle && t >= 30 && k % every === 0 && !(st.y[8] > 0) && !(st.y[9] > 0)) {
        const rate = limits.map((c) => (st.y[c.index] - before[c.index]) / dt);
        const settled = prevRate && limits.every((c, i) => Math.abs(rate[i]) < 0.02 && Math.abs(rate[i]) <= Math.abs(prevRate[i]) + 1e-6
          && st.y[c.index] + 2 * Math.max(0, rate[i]) * (horizon - t) < c.lim - 0.5);
        if (settled) return null;
        prevRate = rate;
      }
      yield t;
    }
    return null;
  }

  // Where the motors would settle under water at this thrust (RC-4), for the HUD
  steadyInWater() {
    if (this.hMedium !== "water" || !this.hInput) return null;
    return steadyWater(this.hInput, this.cfg);
  }

  // A drone that cut out in the air falls with its real (refit) mass, and
  // a fall over the sea ends at the surface, where it floats or sinks.
  stepFall(dt, world = null) {
    const P = this.P;
    this.P = this.Pf;
    try { super.stepFall(dt, world); } finally { this.P = P; }
    const f = this.flight, level = world?.sea?.level;
    if (this.falling && level !== undefined && f.pos.y <= level && world.floorAt(f.pos.x, f.pos.z) < level - 0.3) {
      this.crash = { height: this.fallFrom - level, speed: Math.hypot(f.vel.x, f.vel.y, f.vel.z), t: this.fallTime, water: true };
      f.pos.y = level - 0.2;
      f.vel = { x: 0, y: 0, z: 0 };
      this.falling = false;
    }
  }

  // A cut-out: in the air it falls (as DroneSim); under water it just stops
  // and drifts with its buoyancy, so the flight ends where it is.
  cutOut(status, failure) {
    this.flushThermal();
    super.cutOut(status, failure);
    if (this.mode === "water") this.falling = false;
    this.lastRates = this.rates(this.medium, this.medium === "water" ? { thrust: 0, speed: 0, depth: this.depth } : this.medium === "air" ? MOTORS_STOPPED : null);
  }
}
