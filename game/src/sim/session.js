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
import { HybridDroneSim } from "./hybridDrone.js";
import { Diver } from "./diver.js";
import { motorsCanSwim } from "../physics/swim.js";
import { polylineDist3 } from "./sea.js";

export const DT = 1 / 60;           // fixed physics step [s]
const WARN_MARGIN = 10;              // deg C: amber warning
const DANGER_MARGIN = 5;             // deg C: red warning
// what a wrong quiz ring costs in a race (mission.wrongRingLocksBoost)
export const BOOST_LOCKED = "No boost until the next gate.";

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
export function prewarmState({ seconds, strategy = "Optimized", speed = 0.8, payload: legPayload = null }, { payload, ambient, design = null }) {
  // the earlier leg may have carried a different load (a relay drone that
  // dropped its last parcel before you took over): spec.payload
  if (legPayload !== null) payload = legPayload;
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
  constructor(mission, { strategy = mission.defaultStrategy, payload = mission.payload, ambient = mission.ambient, design = null, refit = null, drive = null, gear = null } = {}) {
    validateSetup({ payload, ambient });
    // The water level flies the waterproof refit (a REFITS preset name,
    // chosen in the hangar's refit step; the standard kit if none came)
    this.refit = mission.aquatic ? refit ?? "filled" : null;
    // and its water drive (R5b, W20): her props on the motors ("direct") or the two-speed gearbox ("geared")
    this.drive = mission.aquatic ? drive ?? "direct" : null;
    // the gearbox's water ratio (the level's setup offers 3, 5 or 8; 5 if none came)
    this.gear = this.drive === "geared" ? gear ?? 5 : null;
    // the time limit and the par can depend on the drive, and on the gearbox's ratio (the water level)
    this.timeLimit = mission.timeLimitBy?.[this.drive] ?? mission.timeLimit;
    this.par = mission.parByGear?.[this.gear] ?? mission.parBy?.[this.drive] ?? mission.par;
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
    // the quiz gates are flown with the parcel aboard: ask about that drone
    const quizMass = mission.delivery && quizGates ? mission.delivery.pod + Math.max(...mission.delivery.orders.map((o) => o.mass)) : payload;
    const questions = buildQuestions(makeParams({ system: { ambient_temp: ambient, initial_temp: ambient, payload_mass: quizMass } }));
    this.questions = mission.quiz.map((id) => ({ id, ...questions[id] }));

    // every drone starts facing the route's start yaw (0: north), the rivals
    // beside you, `dx` metres to your right
    const start = mission.route.start, yaw0 = start.yaw ?? 0;
    const make = (name, strat, dx) => new (mission.aquatic && name === "You" ? HybridDroneSim : DroneSim)({
      name,
      ...(mission.aquatic && name === "You" ? { refit: this.refit, drive: this.drive, gear: this.gear } : {}),
      params: design && name === "You" ? designParams(design, { payload_mass: payload }) : makeParams({ system: { payload_mass: payload } }),
      strategy: strat,
      ambient,
      // on the ground under the spot (0, but for the land of a map with a sea)
      start: { x: start.x + dx * Math.cos(yaw0), y: this.world.floorAt(start.x + dx * Math.cos(yaw0), start.z - dx * Math.sin(yaw0)), z: start.z - dx * Math.sin(yaw0), yaw: yaw0 },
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
        ai: new AIPilot({ aggression: r.aggression, climbStyle: r.climbStyle, heatCaution: r.heatCaution, cornerSpeed: r.cornerSpeed, approach: r.approach }),
        nextGate: 0, finishTime: null, color: r.color, isPlayer: false, blurb: r.blurb,
      });
    });

    this.answers = [];            // { gate, chosen, correct }
    this.warned = new Set();
    this.labLog = [];             // Test Lab changes: { t, kind, from, to }

    // Delivery jobs, the one mechanic every level shares: pickup and
    // drop-off tasks at rooftop (or landmark, or ground) pads, each done by
    // holding still in the pad's winch zone for `hold` seconds, landed or
    // hovering low. Dinner Rush strings its orders together and ends back
    // at the hub; a gate course carries one order: its pickup comes before
    // the gates, its drop-off after them, at the finish, and the drop-off
    // ends the flight. Every drone in the session (rivals too) flies the
    // same tasks, and each pickup or drop-off changes its mass.
    if (mission.aquatic) this.setupDive();
    else if (mission.delivery) {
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
      // the stops must be listed in the order they are flown (world.js
      // places each gate on its leg from that order)
      if (this.world.gates.length && !this.tasks.every((t, i) => t.stop === this.world.stops[i])) throw new Error(`${mission.id}: list the stops in the order the orders fly them`);
      // gates due on the leg to each task (gate.leg: tasks done before it)
      this.tasks.forEach((t, i) => { t.afterGates = this.world.gates.some((g) => g.leg === i); });
      // the flight ends with the last drop-off when that is at the finish
      const last = this.tasks.at(-1).stop;
      this.endsAtDrop = last.at === "finish";
      this.racers.forEach((r, i) => { r.taskIndex = 0; r.hold = 0; r.slot = D.slots?.[i] ?? { x: 0, z: 0 }; });
      this.orderLog = D.orders.map((o) => ({ id: o.id, item: o.item, mass: o.mass, pickupT: null, dropT: null, onTime: false }));
    }
  }

  // The water level's jobs, in order: dive (go under), the gates on the
  // way, hand the rescue pod to the lost diver in the cave's chamber,
  // lead the diver to the foot of the shaft, then fly to the finish.
  // Each is a task at a stop (route.stops: dive, diver, shaft), so the
  // objective, the markers and the gate order work as on every level.
  setupDive() {
    const byId = Object.fromEntries(this.world.stops.map((st) => [st.id, st]));
    const pod = this.mission.dive.pod;
    this.tasks = [
      { kind: "dive", stop: byId.dive, order: pod },
      { kind: "pod", stop: byId.diver, order: pod },
    ];
    if (this.tasks.some((t) => !t.stop)) throw new Error(`${this.mission.id}: the route needs the stops dive and diver`);
    this.tasks.forEach((t, i) => { t.afterGates = this.world.gates.some((g) => g.leg === i); });
    this.endsAtDrop = false;
    this.racers.forEach((r) => { r.taskIndex = 0; r.hold = 0; r.slot = { x: 0, z: 0 }; });
    this.orderLog = null;
    this.diver = new Diver(this.mission.dive);
    this.dive = { divedAt: null, podAt: null, safeAt: null, breachAt: null, podNet: null, peakThrustN: 0, peakCurrentA: 0 };
  }

  // One step of the water level's jobs, after the drone moved.
  stepDive(racer = this.playerRacer) {
    const d = racer.drone, dv = this.diver;
    for (const e of d.pending.splice(0)) this.emit(e.type, e);
    // the swim's peaks (thrust per motor and phase current, from the model's rates)
    const lr = d.lastRates;
    if (lr && d.hMedium === "water") {
      if (lr.thrust_N > this.dive.peakThrustN) this.dive.peakThrustN = lr.thrust_N;
      if (lr.phase_current_A > this.dive.peakCurrentA) this.dive.peakCurrentA = lr.phase_current_A;
    }
    dv.step(DT, d);
    const o = this.objective(racer);
    if (o.kind !== "stop" || d.finished) return;
    const task = o.task, Z = this.mission.dive;
    if (task.kind === "dive") {
      if (d.mode === "water" && motorsCanSwim(d.flight.pos.y, this.world.sea.level, d.P.system)) {
        racer.taskIndex += 1;
        this.dive.divedAt = this.time;
        this.emit("dived", { depth: d.depth });
      }
    } else if (task.kind === "pod") {
      const p = d.flight.pos, v = d.flight.vel;
      const near = Math.hypot(p.x - dv.pos.x, p.y - dv.pos.y, p.z - dv.pos.z) <= Z.zone.radius && Math.hypot(v.x, v.y, v.z) <= Z.zone.maxSpeed;
      racer.hold = near ? racer.hold + DT : Math.max(0, racer.hold - 2 * DT);
      if (racer.hold < Z.hold) return;
      racer.hold = 0;
      const before = d.netBuoyancy;
      d.dropPod();
      dv.rescue();
      racer.taskIndex += 1;
      this.dive.podAt = this.time;
      this.dive.podNet = { before, after: d.netBuoyancy, t: d.t };   // (t: the drone's flight clock, as the results chart)
      this.emit("pod-delivered", { before, after: d.netBuoyancy, massAir: d.massAir });
      // the diver has gas, a light and a line: safe in the air pocket
      this.dive.safeAt = this.time;
      this.emit("diver-safe", {});
    }
  }

  // Where to steer in the cave (the HUD marker and the guide chevrons):
  // under water, a point `ahead` metres along the way in (the cave's line,
  // to the pocket's pool) or the way out (the sea door), while the drone
  // is in that passage; null elsewhere (open water, the pocket's air).
  caveGuide(ahead = 14) {
    if (!this.diver || this.player.mode !== "water") return null;
    const o = this.objective(), p = this.player.flight.pos, Z = this.mission.dive;
    const job = o.kind === "stop" ? o.task.kind : o.kind === "finish" ? "out" : null;
    const line = job === "pod" ? Z.line : job === "out" ? Z.door : null;
    if (!line) return null;
    const q = polylineDist3(p.x, p.y, p.z, line);
    if (q.d > 14) return null;
    const L = lineLength(line);
    if (q.s > L - 4) return null;                               // at the pool / out of the door: straight up
    return pointOnLine(line, Math.min(L, q.s + ahead));
  }

  // The player's delivery progress (the HUD and scene read these)
  get taskIndex() { return this.playerRacer.taskIndex ?? 0; }
  get hold() { return this.playerRacer.hold ?? 0; }
  // The task the player is flying to now: null while a gate (or the
  // landing) is the objective.
  get currentTask() { const o = this.objective(); return o?.kind === "stop" ? o.task : null; }
  // Every pickup and drop-off done (no delivery job: true)
  get deliveriesDone() { return !this.tasks || this.taskIndex >= this.tasks.length; }
  // The order the player carries now (picked up, not yet dropped), or null
  get carrying() {
    if (!this.orderLog) return null;
    const o = this.orderLog.find((x) => x.pickupT !== null && x.dropT === null);
    return o ? this.mission.delivery.orders.find((x) => x.id === o.id) : null;
  }

  // What a racer flies to next: a pickup or drop-off pad ({kind: "stop"}),
  // a gate, or the landing pad ({kind: "finish"}). A gate course's pickup
  // comes first; its drop-off waits until every gate is flown.
  objective(racer = this.playerRacer) {
    const gates = this.world.gates, ti = racer.taskIndex ?? 0;
    const task = this.tasks?.[ti], g = gates[racer.nextGate];
    // a gate on the leg to this task (or any gate, when the tasks are done) comes first
    if (g && (!this.tasks || g.leg <= ti)) return { kind: "gate", gate: g };
    if (task) return { kind: "stop", task, stop: task.stop };
    return { kind: "finish" };
  }

  // Winch zone radius of a stop (a race pickup is wider: five drones share it)
  zoneRadius(stop) { return stop.radius ?? (this.mission.delivery ?? this.mission.dive).zone.radius; }

  // Is a drone inside a stop's winch zone (low over the pad and nearly
  // still, flying or landed)?
  // (A pad on a humped bridge deck is flat only within its `tol`: a drone
  // landed on the deck a slice lower, inside that tolerance, is on it.)
  inZone(stop, drone = this.player) {
    const z = this.mission.delivery.zone;
    const f = drone.flight;
    const above = f.pos.y - stop.roof;
    const speed = Math.hypot(f.vel.x, f.vel.y, f.vel.z);
    return Math.hypot(f.pos.x - stop.x, f.pos.z - stop.z) <= this.zoneRadius(stop) && above >= -Math.max(0.01, stop.tol ?? 0) && above <= z.maxHeight && speed <= z.maxSpeed;
  }

  stepDelivery(racer = this.playerRacer) {
    const o = this.objective(racer);
    const d = racer.drone;
    if (o.kind !== "stop" || d.finished || d.falling || d.status === STATUS.PARKED) return;
    const task = o.task;
    const D = this.mission.delivery;
    if (this.inZone(task.stop, d)) racer.hold += DT; else racer.hold = Math.max(0, racer.hold - 2 * DT);
    if (racer.hold < D.hold) return;
    racer.hold = 0;
    const before = racer.isPlayer ? hoverPoint(d.P) : null;
    d.setPayload(task.kind === "pickup" ? D.pod + task.order.mass : D.pod);
    racer.taskIndex += 1;
    const done = this.endsAtDrop && racer.taskIndex >= this.tasks.length;
    if (racer.isPlayer) {
      const log = this.orderLog.find((x) => x.id === task.order.id);
      if (task.kind === "pickup") log.pickupT = this.time;
      else { log.dropT = this.time; log.onTime = task.order.promise == null || log.dropT - log.pickupT <= task.order.promise; }
      const after = hoverPoint(d.P);
      this.emit(task.kind, { order: task.order, stop: task.stop, log: { ...log }, before, after, next: this.currentTask, last: done });
    }
    // the drop-off at the finish delivers: the flight ends here
    if (done) this.deliver(racer);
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
    if (this.currentTask) {
      const st = this.currentTask.stop;
      // Hold 30 m (target + 6 in landing mode) above the 24 m rooftops
      // until right over the pad, where the stop's clearance keeps the
      // descent free of other buildings.
      const near = Math.hypot(st.x - pos.x, st.z - pos.z) < 10;
      return { target: { x: st.x, y: near ? st.roof : Math.max(24, st.roof), z: st.z }, landing: true };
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
      const o = this.objective(r);
      const t = o.kind === "stop" ? o.stop : o.kind === "gate" ? o.gate.center : this.world.finish;
      return Math.hypot(t.x - p.x, t.z - p.z);
    };
    // progress: tasks done and gates passed (a pickup counts before the gates)
    const prog = (r) => r.nextGate + (r.taskIndex ?? 0) * 1000;
    const key = (r) => (r.finishTime !== null ? [0, r.finishTime] : r.drone.finished ? [2, 0] : [1, -prog(r) * 1e6 + toGo(r)]);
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
      // boost only counts in missions that allow it (races), and not while
      // a wrong quiz ring has locked it (until the next gate)
      const input = racer.ai ? this.aiInput(racer)
        : this.mission.boost && !racer.boostLocked ? playerInput : { ...playerInput, boost: false };
      if (racer.isPlayer && input.boost && d.flight.airborne) this.stats.boostTime = (this.stats.boostTime ?? 0) + DT;
      const prev = { ...d.flight.pos };
      const bumpsBefore = d.bumps;
      d.step(input, DT, this.world);
      // what was hit (the water level's drone says: the water, rock, a ruin; else a building)
      if (racer.isPlayer && d.bumps > bumpsBefore && !this.mission.free) this.emit("bump", { count: d.bumps, what: d.lastHit?.what ?? "building", under: !!d.lastHit?.under });
      this.checkGates(racer, prev);
      if (this.diver && racer.isPlayer) this.stepDive(racer);
      else if (this.tasks) this.stepDelivery(racer);
      this.checkFinish(racer);
      if (d.status === STATUS.OVERHEATED || d.status === STATUS.BATTERY) {
        if (!racer.reportedFail) {
          racer.reportedFail = true;
          this.emit(racer.isPlayer ? "player-failed" : "rival-failed", { name: d.name, failure: d.failure });
        }
      }
    }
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
    if (p.finished || (!this.mission.free && this.time >= this.timeLimit)) {
      if (!p.finished) this.emit("timeout");
      this.finish();
    }
  }

  // A rival's stick input: to its objective, landing on pads
  aiInput(racer) {
    const o = this.objective(racer);
    return racer.ai.input(racer.drone, this.targetFor(racer), o.kind !== "gate");
  }

  targetFor(racer) {
    const o = this.objective(racer);
    if (o.kind === "stop") {
      // each racer has its own spot on a shared pad (mission.delivery.slots)
      const sl = racer.slot ?? { x: 0, z: 0 };
      return { x: o.stop.x + sl.x, y: o.stop.roof, z: o.stop.z + sl.z };
    }
    const g = o.kind === "gate" ? o.gate : null;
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
      const after = this.tasks?.[racer.taskIndex ?? 0]?.stop ?? this.world.finish;
      const next = ng ? { x: ng.center.x, z: ng.center.z } : { x: after.x, z: after.z };
      return { x: g.center.x + g.normal.x * 6, y: g.center.y, z: g.center.z + g.normal.z * 6, next };
    }
    const f = this.world.finish;
    return { x: f.x, y: f.roof, z: f.z };
  }

  checkGates(racer, prev) {
    const gate = this.world.gates[racer.nextGate];
    if (!gate) return;
    // the gates count once the parcel is aboard
    if (this.tasks && this.objective(racer).kind === "stop") return;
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
    // the next gate passed gives back a boost that a wrong ring locked
    racer.boostLocked = false;
    if (gate.quiz !== undefined) {
      const q = this.questions[gate.quiz];
      const correct = ring.option === q.answer;
      // A race with quiz gates (mission.wrongRingLocksBoost): the rivals
      // fly the middle ring and are never asked; you are, and a wrong ring
      // locks your boost until the next gate (or the finish). The HUD's
      // answer toast says so before the explanation.
      const lock = !correct && !!this.mission.boost && !!this.mission.wrongRingLocksBoost;
      racer.boostLocked = lock;
      this.answers.push({ gate: gate.index, question: q.id, chosen: ring.option, correct, boostLocked: lock });
      this.emit("quiz", { correct, chosen: ring.label, answerLabel: "ABC"[q.answer], question: lock ? { ...q, explain: `${BOOST_LOCKED} ${q.explain}` } : q, boostLocked: lock });
    } else {
      this.emit("gate", { index: gate.index });
    }
  }

  checkFinish(racer) {
    const d = racer.drone;
    if (racer.nextGate < this.world.gates.length || d.finished) return;
    if (this.tasks && ((racer.taskIndex ?? 0) < this.tasks.length || this.endsAtDrop)) return;
    if (d.status === STATUS.LANDED && onPad(this.world, d.flight.pos)) this.deliver(racer);
  }

  deliver(racer) {
    const d = racer.drone;
    if (d.finished) return;
    d.markDelivered();
    racer.finishTime = d.t;
    racer.place = this.racers.filter((r) => r.finishTime !== null).length;
    this.emit(racer.isPlayer ? "player-delivered" : "rival-delivered", { name: d.name, place: racer.place, time: d.t });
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
    const maxSteps = Math.round(this.timeLimit === Infinity ? 0 : this.timeLimit / DT);
    while (this.racers.some((r) => !r.isPlayer && (!r.drone.finished || r.drone.falling)) && guard++ < maxSteps) {
      for (const racer of this.racers) {
        if (racer.isPlayer) continue;
        if (racer.drone.falling) { racer.drone.stepFall(DT, this.world); continue; }
        if (racer.drone.finished) continue;
        const prev = { ...racer.drone.flight.pos };
        racer.drone.step(this.aiInput(racer), DT, this.world);
        this.checkGates(racer, prev);
        if (this.tasks) this.stepDelivery(racer);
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
    // (the water level's sealed refit has no fans at all: no cooling choice either)
    const coolingSaved = alwaysOnWh > 0 && !fansDead && p.fansFitted !== false ? 1 - p.coolingEnergyWh / alwaysOnWh : 0;
    const quizCorrect = this.answers.filter((a) => a.correct).length;
    const feasible = p.failure === null;
    // Same rule as the website: the test is complete when it reached its
    // end (here: delivered, or a Test Lab flight the pilot ended).
    const completed = delivered || (this.mission.free && !!this.endedByPilot);
    const grade = engineeringGrade({
      minMarginC: minMargin, finalSocPercent: 100 * p.soc, coolingWh: p.coolingEnergyWh,
      timeS: flightS, feasible, completed, P: p.P, fansFitted: p.fansFitted !== false,
    });
    const orders = this.orderLog ? this.orderLog.map((o) => ({ ...o })) : [];

    // Rank everyone who delivered by time; others by status
    const ranked = [...this.racers].sort((a, b) => (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity));
    const place = delivered ? ranked.indexOf(racer) + 1 : null;

    const ordersDone = orders.filter((o) => o.dropT !== null);
    // a courier shift (several orders, Dinner Rush) scores by the order
    const parts = this.tasks && this.mission.delivery?.orders.length > 1 ? {
      delivery: ordersDone.length * 300 + (delivered ? 100 : 0),
      onTime: ordersDone.filter((o) => o.onTime).length * 150,
      ...(this.questions.length ? { quiz: quizCorrect * 150 } : {}),
      thermal: delivered ? Math.round(Math.max(0, Math.min(40, minMargin)) * 10) : 0,
      cooling: delivered ? Math.round(Math.max(0, coolingSaved) * 200) : 0,
      bumps: -25 * p.bumps,
    } : delivered ? {
      delivery: 1000,
      speed: Math.max(0, Math.round((this.par - p.t) * 5)),
      thermal: Math.round(Math.max(0, Math.min(40, minMargin)) * 10),
      cooling: Math.round(Math.max(0, coolingSaved) * 200),
      quiz: quizCorrect * 150,
      bumps: -25 * p.bumps,
    } : { delivery: 0, speed: 0, thermal: 0, cooling: 0, quiz: quizCorrect * 150, bumps: -25 * p.bumps };
    const total = Math.max(0, Object.values(parts).reduce((a, b) => a + b, 0));

    const result = {
      delivered, place, time: p.t, minMargin, peakMargins, coolingWh: p.coolingEnergyWh, alwaysOnWh, coolingSaved, fansDead,
      // false: a drone with no fans at all (the sealed refit): no fan energy to compare
      fansFitted: p.fansFitted !== false,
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
      // the water level: the refit, the dive and the rescue
      dive: this.diver ? {
        refit: this.refit, drive: this.drive, gear: this.gear, entries: p.entries.map((e) => ({ ...e })), breaches: p.breaches.map((e) => ({ ...e })), maxDepth: p.maxDepth,
        waterTime: p.waterTime, podDelivered: this.dive.podAt !== null, diverSafe: this.dive.safeAt !== null,
        divedAt: this.dive.divedAt, podAt: this.dive.podAt, safeAt: this.dive.safeAt, endMargins: p.margins().map((m) => ({ label: m.label, margin: m.margin })),
        // the pod hand-over (net force in water before and after) and the swim's peaks
        podNet: this.dive.podNet, peakThrustN: this.dive.peakThrustN, peakCurrentA: this.dive.peakCurrentA, seaTemp: p.sea.sea_temp,
      } : null,
      racers: ranked.map((r) => ({
        name: r.drone.name, isPlayer: r.isPlayer, time: r.finishTime, status: r.drone.status, failure: r.drone.failure,
        strategy: r.drone.strategy, peakMotor: r.drone.peak[2], peakEsc: r.drone.peak[1], coolingWh: r.drone.coolingEnergyWh, crash: r.drone.crash,
      })),
    };
    result.par = this.par;
    result.timeLimit = this.timeLimit;
    result.stars = this.mission.stars.map((s) => ({ label: s.resultLabel ? s.resultLabel(result) : s.label, earned: !!s.test(result) }));
    return result;
  }
}

// a polyline's length, and the point s metres along it (the cave's lines)
export function lineLength(L) { let n = 0; for (let i = 1; i < L.length; i++) n += Math.hypot(L[i].x - L[i - 1].x, L[i].y - L[i - 1].y, L[i].z - L[i - 1].z); return n; }
export function pointOnLine(L, s) {
  if (s <= 0) return { x: L[0].x, y: L[0].y, z: L[0].z };
  for (let i = 1; i < L.length; i++) {
    const a = L[i - 1], b = L[i], d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (s <= d) { const k = s / d; return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k }; }
    s -= d;
  }
  const e = L[L.length - 1];
  return { x: e.x, y: e.y, z: e.z };
}
