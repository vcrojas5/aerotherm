// ============================================================
// A mission in progress: the player, the rivals, gate progress,
// quiz answers, delivery, placing and the final score.
// No rendering here; the renderer only reads this object.
// ============================================================

import { makeParams, sinkMass } from "../physics/params.js";
import { DroneSim, STATUS, PAYLOAD_RANGE, AMBIENT_RANGE } from "./droneSim.js";
import { AIPilot, RIVALS } from "./ai.js";
import { buildWorld, ringCrossed, onPad } from "./world.js";
import { buildQuestions } from "./quiz.js";
import { makeWind, windSpec } from "./wind.js";
import { mapById } from "./maps.js";
import { engineeringGrade } from "./grade.js";
import { hoverPoint } from "./explain.js";
import { checkDesign, designParams, isBaseline } from "./design.js";

export const DT = 1 / 60;           // fixed physics step [s]
const WARN_MARGIN = 10;              // deg C: amber warning
const DANGER_MARGIN = 5;             // deg C: red warning

export { PAYLOAD_RANGE, AMBIENT_RANGE };

export function validateSetup({ payload, ambient }) {
  if (!Number.isFinite(payload) || payload < PAYLOAD_RANGE.min || payload > PAYLOAD_RANGE.max) {
    throw new RangeError(`Payload must be ${PAYLOAD_RANGE.min}-${PAYLOAD_RANGE.max} kg (got ${payload}).`);
  }
  if (!Number.isFinite(ambient) || ambient < AMBIENT_RANGE.min || ambient > AMBIENT_RANGE.max) {
    throw new RangeError(`Ambient must be ${AMBIENT_RANGE.min}-${AMBIENT_RANGE.max} °C (got ${ambient}).`);
  }
}

// Fly `seconds` of straight cruise (fans working, given strategy) from a
// cold start and copy the resulting state (temperatures, energy used,
// battery charge) into `drone`, which keeps its own position and clock.
// A heat-sink design flies the earlier leg too (same drone, same sinks).
// The leg is deterministic, so it is computed once per set of inputs
// (a 15-minute leg is 54,000 steps): callers only read the result.
const prewarmCache = new Map();
export function prewarmState({ seconds, strategy = "Optimized", speed = 0.8 }, { payload, ambient, design = null }) {
  const key = JSON.stringify([seconds, strategy, speed, payload, ambient, design && !isBaseline(design) ? design : null]);
  const hit = prewarmCache.get(key);
  if (hit) return hit;
  const params = design && !isBaseline(design) ? designParams(design, { payload_mass: payload }) : makeParams({ system: { payload_mass: payload } });
  const d = new DroneSim({ params, strategy, ambient });
  for (let t = 0; t < seconds; t += DT) d.step({ climb: d.flight.pos.y < 30 ? 1 : 0, forward: speed }, DT);
  if (prewarmCache.size >= 32) prewarmCache.delete(prewarmCache.keys().next().value);
  prewarmCache.set(key, d);
  return d;
}
function applyPrewarm(drone, spec, cond) {
  const w = prewarmState(spec, cond);
  drone.y = w.y.slice();
  drone.chargeBaseJ = drone.y[6];   // a cooling charge covers this flight only
  drone.peak = drone.y.slice(0, 4);
  drone.prewarm = { seconds: spec.seconds, temps: drone.y.slice(0, 4), soc: w.soc };
}

export class Session {
  constructor(mission, { strategy = mission.defaultStrategy, payload = mission.payload, ambient = mission.ambient, design = null } = {}) {
    validateSetup({ payload, ambient });
    // Heat-sink design (the website's three inputs): any level can fly
    // one, as long as the model accepts it (laminar fin channels, inputs
    // on the website's grid). The baseline design is simply "no design".
    if (design && !isBaseline(design)) {
      const chk = checkDesign(design);
      if (!chk.valid) throw new RangeError(chk.reason);
      design = { n_fins: design.n_fins, fin_height_mm: design.fin_height_mm, pad_thickness_mm: design.pad_thickness_mm };
    } else design = null;
    this.design = design;
    this.mission = mission;
    // a mission can set its own time of day on its map (look only)
    const map = mapById(mission.map ?? "downtown");
    this.map = mission.theme ? { ...map, theme: { ...map.theme, ...mission.theme } } : map;
    this.world = buildWorld(mission.route, { map: this.map });
    // Wind (flight.js F8, sim/wind.js): the mission's or its map's; null = calm
    this.wind = makeWind(windSpec(mission, this.map), this.world);
    this.events = [];
    this.time = 0;
    this.done = false;
    this.ambient = ambient;
    this.payload = payload;

    const quizGates = (mission.route.gates ?? []).filter((g) => g.quiz !== undefined).length;
    if (quizGates !== mission.quiz.length && !mission.free) throw new Error(`${mission.id}: route has ${quizGates} quiz gates but ${mission.quiz.length} questions`);
    const questions = buildQuestions(makeParams({ system: { ambient_temp: ambient, initial_temp: ambient, payload_mass: payload } }));
    this.questions = mission.quiz.map((id) => ({ id, ...questions[id] }));

    const start = mission.route.start;
    const make = (name, strat, dx) => new DroneSim({
      name,
      params: design && name === "You" ? designParams(design, { payload_mass: payload }) : makeParams({ system: { payload_mass: payload } }),
      strategy: strat,
      ambient,
      start: { x: start.x + dx, y: 0, z: start.z, yaw: 0 },
      // A mid-flight fan failure (mission.fanFailAfter seconds after the
      // player first lifts off) only affects the player; rivals keep fans.
      fanHealthAt: name === "You" && mission.fanFailAfter !== undefined
        ? (t) => (this.fanFailAt !== null && t >= this.fanFailAt ? 0 : 1)
        : () => 1,
      coolingCharge: name === "You" ? mission.coolingCharge ?? null : null,
      wind: this.wind,
    });

    this.fanFailAt = null;
    this.stats = { boostTime: 0 };
    this.player = make("You", strategy, 0);
    // Relay scenario: the drone has already flown before you take over.
    // Its state is computed by flying that earlier leg in the model.
    if (mission.prewarm) applyPrewarm(this.player, mission.prewarm, { payload, ambient, design });
    this.racers = [{ drone: this.player, ai: null, nextGate: 0, finishTime: null, color: 0xc34b30, isPlayer: true }];
    const offsets = [-8, 8, -16, 16];
    mission.rivals.forEach((key, i) => {
      const r = RIVALS[key];
      const drone = make(r.name, r.strategy, offsets[i]);
      // A race with a warm-up lap (mission.prewarm): every drone flew it,
      // each with its own fan setting, not only the player's.
      if (mission.prewarm) applyPrewarm(drone, { ...mission.prewarm, strategy: r.strategy }, { payload, ambient });
      this.racers.push({
        drone,
        ai: new AIPilot({ aggression: r.aggression, climbStyle: r.climbStyle, heatCaution: r.heatCaution, cornerSpeed: r.cornerSpeed }),
        nextGate: 0, finishTime: null, color: r.color, isPlayer: false, blurb: r.blurb,
      });
    });

    this.answers = [];            // { gate, chosen, correct }
    this.warned = new Set();
    this.labLog = [];             // Test Lab changes: { t, kind, from, to }

    // Delivery jobs: pickup / drop-off tasks in order, then the hub.
    if (mission.delivery) {
      const D = mission.delivery;
      if (Math.abs(payload - D.pod) > 1e-9) throw new RangeError("A delivery mission starts with only the pod aboard.");
      const stopById = Object.fromEntries(this.world.stops.map((st) => [st.id, st]));
      this.tasks = [];
      for (const o of D.orders) {
        if (!stopById[o.from] || !stopById[o.to]) throw new Error(`Order ${o.id} refers to an unknown stop`);
        if (D.pod + o.mass > PAYLOAD_RANGE.max) throw new RangeError(`Order ${o.id} would exceed the payload range`);
        this.tasks.push({ kind: "pickup", order: o, stop: stopById[o.from] });
        this.tasks.push({ kind: "dropoff", order: o, stop: stopById[o.to] });
      }
      this.taskIndex = 0;
      this.hold = 0;
      this.orderLog = D.orders.map((o) => ({ id: o.id, item: o.item, mass: o.mass, pickupT: null, dropT: null, onTime: false }));
    }
  }

  get currentTask() { return this.tasks?.[this.taskIndex] ?? null; }
  get deliveriesDone() { return !this.tasks || this.taskIndex >= this.tasks.length; }

  // Is the player inside a stop's winch zone (low over the roof pad and
  // nearly still, flying or landed)?
  inZone(stop) {
    const z = this.mission.delivery.zone;
    const f = this.player.flight;
    const above = f.pos.y - stop.roof;
    const speed = Math.hypot(f.vel.x, f.vel.y, f.vel.z);
    return Math.hypot(f.pos.x - stop.x, f.pos.z - stop.z) <= z.radius && above >= -0.01 && above <= z.maxHeight && speed <= z.maxSpeed;
  }

  stepDelivery() {
    const task = this.currentTask;
    const p = this.player;
    if (!task || p.finished || p.status === STATUS.PARKED) return;
    if (this.inZone(task.stop)) this.hold += DT; else this.hold = Math.max(0, this.hold - 2 * DT);
    if (this.hold < this.mission.delivery.hold) return;
    this.hold = 0;
    const log = this.orderLog.find((o) => o.id === task.order.id);
    const D = this.mission.delivery;
    const before = hoverPoint(p.P);
    if (task.kind === "pickup") {
      p.setPayload(D.pod + task.order.mass);
      log.pickupT = this.time;
    } else {
      p.setPayload(D.pod);
      log.dropT = this.time;
      log.onTime = log.dropT - log.pickupT <= task.order.promise;
    }
    const after = hoverPoint(p.P);
    this.taskIndex += 1;
    this.emit(task.kind, { order: task.order, stop: task.stop, log: { ...log }, before, after, next: this.currentTask });
  }

  // Test Lab: change a condition in flight. Returns the hover snapshot
  // before and after so the HUD can explain the effect.
  applyLab(kind, value) {
    if (!this.mission.free) throw new Error("Lab changes are only allowed in the Test Lab.");
    const p = this.player;
    const before = hoverPoint(p.P);
    let from;
    if (kind === "ambient") { from = p.ambient; p.setAmbient(value); }
    else if (kind === "payload") { from = p.payload; p.setPayload(value); }
    else if (kind === "fan") { from = p.strategy === "Manual" ? p.control.speed : p.strategy; p.setStrategy(value); }
    else throw new Error(`Unknown lab change ${kind}`);
    const after = hoverPoint(p.P);
    const entry = { t: this.time, kind, from, to: value, before, after };
    this.labLog.push(entry);
    this.emit("lab", entry);
    return entry;
  }

  // Where the player should head next (used by the play-test autopilot):
  // gates (aiming at the right quiz ring), delivery stops cruising above
  // the rooftops, then the landing pad.
  guidance() {
    const racer = this.playerRacer;
    const pos = this.player.flight.pos;
    if (this.tasks && !this.deliveriesDone) {
      const st = this.currentTask.stop;
      // Hold 30 m (target + 6 in landing mode) above the 24 m rooftops
      // until right over the pad, where the stop's clearance keeps the
      // descent free of other buildings.
      const near = Math.hypot(st.x - pos.x, st.z - pos.z) < 10;
      return { target: { x: st.x, y: near ? st.roof : 24, z: st.z }, landing: true };
    }
    if (racer.nextGate < this.world.gates.length) {
      const g = this.world.gates[racer.nextGate];
      if (g.quiz !== undefined && !racer.recover && this.questions[g.quiz]) {
        const ring = g.rings[this.questions[g.quiz].answer];
        return { target: { x: ring.x + g.normal.x * 6, y: ring.y, z: ring.z + g.normal.z * 6 }, landing: false };
      }
      return { target: this.targetFor(racer), landing: false };
    }
    const f = this.world.finish;
    const near = !this.tasks || Math.hypot(f.x - pos.x, f.z - pos.z) < 10;
    return { target: { x: f.x, y: near ? f.roof : 24, z: f.z }, landing: true };
  }

  // Test Lab only: the pilot ends the test flight.
  endTest() {
    if (!this.mission.free || this.done) return;
    this.endedByPilot = true;
    this.finish();
  }

  get playerRacer() { return this.racers[0]; }

  // Live race order: finishers by time, then gates passed, then distance to go.
  standings() {
    const toGo = (r) => {
      const p = r.drone.flight.pos;
      const g = this.world.gates[r.nextGate];
      const t = g ? g.center : { x: this.world.finish.x, y: this.world.finish.roof, z: this.world.finish.z };
      return Math.hypot(t.x - p.x, t.z - p.z);
    };
    const key = (r) => (r.finishTime !== null ? [0, r.finishTime] : r.drone.finished ? [2, 0] : [1, -r.nextGate * 1e6 + toGo(r)]);
    return [...this.racers].sort((a, b) => { const ka = key(a), kb = key(b); return ka[0] - kb[0] || ka[1] - kb[1]; });
  }
  get nextGate() { return this.world.gates[this.playerRacer.nextGate] ?? null; }
  get currentQuestion() {
    const g = this.nextGate;
    return g && g.quiz !== undefined ? this.questions[g.quiz] : null;
  }

  emit(type, data = {}) { this.events.push({ type, t: this.time, ...data }); }

  // Advance one physics step with the player's input.
  step(playerInput) {
    if (this.done) return;
    this.time += DT;
    for (const racer of this.racers) {
      const d = racer.drone;
      if (d.falling) { this.stepFall(racer); continue; }
      if (d.finished) continue;
      // boost only counts in missions that allow it (races)
      const input = racer.ai ? racer.ai.input(d, this.targetFor(racer), racer.nextGate >= this.world.gates.length)
        : this.mission.boost ? playerInput : { ...playerInput, boost: false };
      if (racer.isPlayer && input.boost && d.flight.airborne) this.stats.boostTime = (this.stats.boostTime ?? 0) + DT;
      const prev = { ...d.flight.pos };
      const bumpsBefore = d.bumps;
      d.step(input, DT, this.world);
      if (racer.isPlayer && d.bumps > bumpsBefore && !this.mission.free) this.emit("bump", { count: d.bumps });
      this.checkGates(racer, prev);
      this.checkFinish(racer);
      if (d.status === STATUS.OVERHEATED || d.status === STATUS.BATTERY) {
        if (!racer.reportedFail) {
          racer.reportedFail = true;
          this.emit(racer.isPlayer ? "player-failed" : "rival-failed", { name: d.name, failure: d.failure });
        }
      }
    }
    if (this.tasks) this.stepDelivery();
    // the fan-failure clock starts at the first lift-off
    if (this.mission.fanFailAfter !== undefined && this.fanFailAt === null && this.player.flight.airborne) this.fanFailAt = this.player.t + this.mission.fanFailAfter;
    // announce a fan failure once, the first time it matters in flight
    if (!this.fanFailureAnnounced && this.player.status !== STATUS.PARKED && this.player.fanHealthAt(this.player.t) < 1) {
      this.fanFailureAnnounced = true;
      this.emit("fan-failure", { health: this.player.fanHealthAt(this.player.t) });
    }
    const p = this.player;
    if (p.chargeEmpty && !this.chargeEmptyAnnounced) {
      this.chargeEmptyAnnounced = true;
      if (!p.finished) this.emit("charge-empty", { charge: p.coolingCharge });
    }
    if (!this.mission.free && !p.finished) this.checkWarnings();
    // after a cut-out the mission ends when the drone hits the ground
    if (p.falling) return;
    if (p.finished || (!this.mission.free && this.time >= this.mission.timeLimit)) {
      if (!p.finished) this.emit("timeout");
      this.finish();
    }
  }

  targetFor(racer) {
    const g = this.world.gates[racer.nextGate];
    if (g) {
      // Signed distance past the gate plane. An AI that flew past
      // without threading the ring circles back to a run-up point
      // 45 m before the gate and tries again.
      const p = racer.drone.flight.pos;
      const past = (p.x - g.center.x) * g.normal.x + (p.z - g.center.z) * g.normal.z;
      if (past > 8) racer.recover = true;
      if (racer.recover && past < -35) racer.recover = false;
      if (racer.recover) return { x: g.center.x - g.normal.x * 45, y: g.center.y, z: g.center.z - g.normal.z * 45 };
      // Otherwise aim a little past the centre ring to fly through it.
      // `next` (the gate after, or the finish) lets a pilot brake for a corner.
      const ng = this.world.gates[racer.nextGate + 1];
      const next = ng ? { x: ng.center.x, z: ng.center.z } : { x: this.world.finish.x, z: this.world.finish.z };
      return { x: g.center.x + g.normal.x * 6, y: g.center.y, z: g.center.z + g.normal.z * 6, next };
    }
    const f = this.world.finish;
    return { x: f.x, y: f.roof, z: f.z };
  }

  checkGates(racer, prev) {
    const gate = this.world.gates[racer.nextGate];
    if (!gate) return;
    const ring = ringCrossed(gate, prev, racer.drone.flight.pos);
    if (!ring) {
      // Passed the gate's plane outside every ring: tell the player.
      if (racer.isPlayer) {
        const n = gate.normal, q = racer.drone.flight.pos;
        const da = (prev.x - gate.center.x) * n.x + (prev.z - gate.center.z) * n.z;
        const db = (q.x - gate.center.x) * n.x + (q.z - gate.center.z) * n.z;
        if (da < 0 && db >= 0 && Math.hypot(q.x - gate.center.x, q.z - gate.center.z) < 120) {
          const ring0 = gate.rings[0];
          this.emit("gate-missed", { index: gate.index, above: q.y > ring0.y + 5, below: q.y < ring0.y - 5 });
        }
      }
      return;
    }
    racer.nextGate += 1;
    racer.recover = false;
    (racer.splits ??= [])[gate.index] = this.time;
    if (racer.isPlayer && this.racers.length > 1) {
      // Split against the rival who passed this gate first (if any did)
      const ahead = this.racers.filter((r) => !r.isPlayer && r.splits?.[gate.index] !== undefined)
        .sort((a, b) => a.splits[gate.index] - b.splits[gate.index])[0];
      this.emit("split", { index: gate.index, leader: ahead ? ahead.drone.name : null, gap: ahead ? this.time - ahead.splits[gate.index] : null });
    }
    if (!racer.isPlayer) return;
    if (gate.quiz !== undefined) {
      const q = this.questions[gate.quiz];
      const correct = ring.option === q.answer;
      this.answers.push({ gate: gate.index, question: q.id, chosen: ring.option, correct });
      this.emit("quiz", { correct, chosen: ring.label, answerLabel: "ABC"[q.answer], question: q });
    } else {
      this.emit("gate", { index: gate.index });
    }
  }

  checkFinish(racer) {
    const d = racer.drone;
    if (racer.nextGate < this.world.gates.length || d.finished) return;
    if (racer.isPlayer && !this.deliveriesDone) return;
    if (d.status === STATUS.LANDED && onPad(this.world, d.flight.pos)) {
      d.markDelivered();
      racer.finishTime = d.t;
      racer.place = this.racers.filter((r) => r.finishTime !== null).length;
      this.emit(racer.isPlayer ? "player-delivered" : "rival-delivered", { name: d.name, place: racer.place, time: d.t });
    }
  }

  checkWarnings() {
    for (const m of this.player.margins()) {
      const key = (level) => `${m.key}-${level}`;
      if (m.margin < DANGER_MARGIN && !this.warned.has(key("danger"))) {
        this.warned.add(key("danger"));
        this.emit("warning", { level: "danger", component: m.label, value: m.value, limit: m.limitValue });
      } else if (m.margin < WARN_MARGIN && !this.warned.has(key("warn"))) {
        this.warned.add(key("warn"));
        this.emit("warning", { level: "warn", component: m.label, value: m.value, limit: m.limitValue });
      }
      if (m.margin > WARN_MARGIN + 3) { this.warned.delete(key("warn")); this.warned.delete(key("danger")); }
    }
  }

  // A drone that cut out falls until it hits something.
  stepFall(racer) {
    racer.drone.stepFall(DT, this.world);
    if (!racer.drone.falling) this.emit(racer.isPlayer ? "player-crashed" : "rival-crashed", { name: racer.drone.name, crash: racer.drone.crash, pos: { ...racer.drone.flight.pos } });
  }

  // Player is done: let the rivals finish their own flights (same
  // physics, run headless) so the results table is complete.
  finish() {
    if (this.done) return;
    this.done = true;
    let guard = 0;
    const maxSteps = Math.round(this.mission.timeLimit === Infinity ? 0 : this.mission.timeLimit / DT);
    while (this.racers.some((r) => !r.isPlayer && (!r.drone.finished || r.drone.falling)) && guard++ < maxSteps) {
      for (const racer of this.racers) {
        if (racer.isPlayer) continue;
        if (racer.drone.falling) { racer.drone.stepFall(DT, this.world); continue; }
        if (racer.drone.finished) continue;
        const prev = { ...racer.drone.flight.pos };
        racer.drone.step(racer.ai.input(racer.drone, this.targetFor(racer), racer.nextGate >= this.world.gates.length), DT, this.world);
        this.checkGates(racer, prev);
        this.checkFinish(racer);
      }
    }
    this.result = this.score();
    this.emit("finished", { result: this.result });
  }

  score() {
    const p = this.player;
    const racer = this.playerRacer;
    const delivered = p.status === STATUS.DELIVERED;
    const limited = p.margins();
    const peakMargins = limited.map((m) => ({ label: m.label, peak: p.peak[m.index], limit: m.limitValue, margin: m.limitValue - p.peak[m.index] }));
    const minMargin = Math.min(...peakMargins.map((m) => m.margin));
    // Cooling energy versus running all fans flat-out for the same flight.
    // A relay drone's energy totals include its earlier leg, so the
    // comparison (and the engineering score) cover the whole flight.
    const flightS = (p.prewarm?.seconds ?? 0) + p.t;
    const fullFanW = (p.P.system.n_fans * p.P.fan.rated_power) / p.P.fan.converter_efficiency;
    const alwaysOnWh = (fullFanW * flightS) / 3600;
    // With the fans broken there was no cooling choice to reward.
    // fans that failed (at the start or mid-flight) leave no cooling choice to reward
    const fansDead = p.fanHealthAt(0) === 0 || this.fanFailAt !== null && p.t >= this.fanFailAt;
    const coolingSaved = alwaysOnWh > 0 && !fansDead ? 1 - p.coolingEnergyWh / alwaysOnWh : 0;
    const quizCorrect = this.answers.filter((a) => a.correct).length;
    const feasible = p.failure === null;
    // Same rule as the website: the test is complete when it reached its
    // end (here: delivered, or a Test Lab flight the pilot ended).
    const completed = delivered || (this.mission.free && !!this.endedByPilot);
    const grade = engineeringGrade({
      minMarginC: minMargin, finalSocPercent: 100 * p.soc, coolingWh: p.coolingEnergyWh,
      timeS: flightS, feasible, completed, P: p.P,
    });
    const orders = this.orderLog ? this.orderLog.map((o) => ({ ...o })) : [];

    // Rank everyone who delivered by time; others by status
    const ranked = [...this.racers].sort((a, b) => (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity));
    const place = delivered ? ranked.indexOf(racer) + 1 : null;

    const ordersDone = orders.filter((o) => o.dropT !== null);
    const parts = this.tasks ? {
      delivery: ordersDone.length * 300 + (delivered ? 100 : 0),
      onTime: ordersDone.filter((o) => o.onTime).length * 150,
      thermal: delivered ? Math.round(Math.max(0, Math.min(40, minMargin)) * 10) : 0,
      cooling: delivered ? Math.round(Math.max(0, coolingSaved) * 200) : 0,
      bumps: -25 * p.bumps,
    } : delivered ? {
      delivery: 1000,
      speed: Math.max(0, Math.round((this.mission.par - p.t) * 5)),
      thermal: Math.round(Math.max(0, Math.min(40, minMargin)) * 10),
      cooling: Math.round(Math.max(0, coolingSaved) * 200),
      quiz: quizCorrect * 150,
      bumps: -25 * p.bumps,
    } : { delivery: 0, speed: 0, thermal: 0, cooling: 0, quiz: quizCorrect * 150, bumps: -25 * p.bumps };
    const total = Math.max(0, Object.values(parts).reduce((a, b) => a + b, 0));

    const result = {
      delivered, place, time: p.t, minMargin, peakMargins, coolingWh: p.coolingEnergyWh, alwaysOnWh, coolingSaved, fansDead,
      charge: p.coolingCharge === null ? null : { wh: p.coolingCharge, leftWh: p.chargeLeftWh, emptyAt: p.chargeEmptyAt },
      crash: p.crash,
      relay: p.prewarm ? { seconds: p.prewarm.seconds } : null,
      design: this.design,
      // total mass of the four heat sinks actually flown (grams)
      sinkMassG: p.P.system.n_heatsinks * sinkMass(p.P.heatsink) * 1000,
      quizCorrect, quizTotal: this.questions.length, answers: this.answers, failure: p.failure, status: p.status,
      parts, total, bumps: p.bumps, soc: p.soc, strategy: p.strategy,
      grade, feasible, completed, orders, stats: { ...p.stats, airTime: p.airTime, distance: p.distance },
      labChanges: this.labLog.length, ambient: this.ambient, payload: this.payload,
      racers: ranked.map((r) => ({
        name: r.drone.name, isPlayer: r.isPlayer, time: r.finishTime, status: r.drone.status, failure: r.drone.failure,
        strategy: r.drone.strategy, peakMotor: r.drone.peak[2], peakEsc: r.drone.peak[1], coolingWh: r.drone.coolingEnergyWh, crash: r.drone.crash,
      })),
    };
    result.stars = this.mission.stars.map((s) => ({ label: s.label, earned: !!s.test(result) }));
    return result;
  }
}
