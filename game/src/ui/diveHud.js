// ============================================================
// The water level's additions to the HUD (src/ui/hud.js builds one when
// the mission is aquatic; every other level never creates it).
//  - The status bar (simple view): the ballast tank in place of the fans
//    (the sealed refit has none), where the drone is (air / surface /
//    water) and that medium's temperature, and the height reading
//    becomes the depth under water.
//  - The Engineer strip: the same, plus the motor current under water in
//    place of the air throttle (the S1 throttle table only describes air).
//  - The objective panel for the dive's jobs (dive, the diver, the escort,
//    the breach) and the state the coaching rules read (coach.js diveCoach).
// Text is short on purpose: one line per job.
// ============================================================

import { diveCoach } from "./coach.js";
import { propDepth, SWIM } from "../physics/swim.js";
import { entryImpact, seaRho } from "../physics/aquatic.js";

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const fmtN = (n) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}\u00a0N`;

export class DiveHud {
  constructor(hud, session) {
    this.hud = hud;
    this.s = session;
    this.p = session.player;
    const sealed = !this.p.fansFitted;
    // ---- status bar: ballast and the medium, before the battery
    const st = hud.status;
    this.ball = el("div", "sb-ballast", `
      <span class="sb-k">Ballast</span>
      <div class="sb-bal"><kbd>B</kbd><b class="sb-bmode"></b><span class="sb-tank"><i></i></span><b class="sb-net"></b></div>`);
    this.ball.title = "Ballast tank (B floods or blows it). The number is the net buoyancy: + floats up, − sinks.";
    this.env = el("div", "sb-num sb-env", `<span class="sb-k"></span><b></b>`);
    const batt = st.querySelector(".sb-plain-batt");
    st.insertBefore(this.ball, batt);
    st.insertBefore(this.env, batt);
    // the sealed drone has no fans: their switches go (the "fans" kit keeps them)
    if (sealed) st.querySelector(".sb-fangroup").hidden = true;
    this.altLabel = hud.sb.alt.previousElementSibling;
    this.sb = { mode: this.ball.querySelector(".sb-bmode"), tank: this.ball.querySelector(".sb-tank i"), net: this.ball.querySelector(".sb-net"), envK: this.env.firstElementChild, envV: this.env.lastElementChild };
    // ---- Engineer strip
    this.throttleLabel = hud.vThrottle.previousElementSibling;
    this.altCellLabel = hud.vAlt.previousElementSibling;
    // the ballast cell (Engineer view), before the battery
    this.cell = el("div", "cell ballast", `<div class="k">Ballast <kbd>B</kbd></div><div class="v"></div><div class="meter"><i></i></div><div class="note"></div>`);
    hud.vBatt.parentElement.before(this.cell);
    this.cv = this.cell.querySelector(".v"); this.cm = this.cell.querySelector(".meter i"); this.cn = this.cell.querySelector(".note");
    if (sealed) {
      // no fans: the fan cell and the fan-energy cell go
      hud.fanCell.hidden = true;
      hud.coolCell.hidden = true;
    }
    this.sealed = sealed;
    this.last = {};
  }

  set(key, node, value, prop = "text") {
    if (this.last[key] === value) return;
    this.last[key] = value;
    if (prop === "text") node.textContent = value; else if (prop === "html") node.innerHTML = value; else node.style.setProperty(prop, value);
  }

  // Which job the drone is on now, for the coach and the panel
  job() {
    const o = this.s.objective();
    if (o.kind === "gate") return "gate";
    if (o.kind === "stop") return o.task.kind === "pod" ? "pod" : o.task.kind;
    return this.p.mode === "water" ? "out" : "land";
  }

  // What diveCoach reads (coach.js)
  coachState() {
    const p = this.p, s = this.s, f = p.flight, level = s.world.sea.level;
    const m = p.margins().find((x) => x.label === "Motor");
    const overSea = s.world.floorAt(f.pos.x, f.pos.z) < level - 0.3;
    const sink = Math.max(0, -f.vel.y);
    const body = p.body;
    const blown = p.swim ? body.net + (p.fill * p.refit.tank_volume * seaRho(p.sea)) * p.P.system.gravity : body.net;
    return {
      phase: p.mode === "air" ? "air" : p.medium === "water" ? "water" : "surface",
      job: this.job(), motorMargin: m.margin, motorT: m.value, motorLim: m.limitValue,
      overSea, alt: f.pos.y - level, sink, entryG: entryImpact(sink, SWIM.entryRadius, p.massAir, p.sea, p.P.system).g,
      // settled at the surface (not the half second of a plunge going through)
      floating: p.mode === "water" && propDepth(f.pos.y, level) < p.P.system.propeller_diameter / 2 && Math.abs(f.vel.y) < 0.25,
      ballast: p.ballast, fill: p.fill, tankKg: p.tankWater, net: body.net, netBlown: blown, depth: p.depth,
      diverGap: s.diver.following ? s.diver.gap : 0, leadMax: s.mission.dive.leadMax,
      wet: (p.y[8] ?? 0) > 0,
    };
  }
  coach() { return this.p.finished ? null : diveCoach(this.coachState()); }

  // The objective panel for the dive's own jobs (null: the gate panel)
  objective(pos) {
    const s = this.s, p = this.p, job = this.job(), dv = s.diver;
    const dist = (t) => Math.round(Math.hypot(t.x - pos.x, t.z - pos.z));
    let big, small = "", extra = "", target;
    if (job === "gate") return null;
    if (job === "dive") {
      const st = s.objective().stop;
      big = "Dive at the marker";
      small = p.mode === "air" ? `${dist(st)} m · come down slowly onto the water` : "Going under…";
      target = { x: st.x, y: 1, z: st.z };
    } else if (job === "pod") {
      const d = Math.round(Math.hypot(dv.pos.x - pos.x, dv.pos.y - pos.y, dv.pos.z - pos.z));
      const hold = Math.min(1, s.hold / s.mission.dive.hold);
      big = "Find the lost diver";
      small = hold > 0 ? "Handing over the rescue pod…" : `${d} m · in the cave's chamber`;
      extra = `<div class="hold"><i style="width:${hold * 100}%"></i></div>`;
      target = { x: dv.pos.x, y: dv.pos.y + 1, z: dv.pos.z };
    } else if (job === "escort") {
      const st = s.objective().stop;
      big = "Lead the diver out";
      small = `${Math.max(0, Math.round(dv.sEnd - dv.s))} m to the shaft · diver ${Math.max(0, Math.round(dv.gap))} m behind`;
      target = { x: st.x, y: st.roof + 2, z: st.z };
    } else if (job === "out") {
      big = "Breach";
      small = `Up the shaft and out · ${Math.round(p.depth)} m down`;
      const e = s.mission.dive.line[s.mission.dive.line.length - 1];
      // in the shaft: straight up (no turn to make)
      target = Math.hypot(e.x - pos.x, e.z - pos.z) < 6 ? { x: pos.x, y: 0, z: pos.z } : { x: e.x, y: 0, z: e.z };
    } else {
      const f = s.world.finish;
      big = "Land on the yacht";
      small = `Helideck · ${dist(f)} m`;
      target = { x: f.x, y: f.roof + 2, z: f.z };
    }
    const html = `<div class="big">${big}</div><div class="small">${small}</div>${extra}`;
    // in the cave the marker follows the passage, not a straight line through the rock
    target = s.caveGuide() ?? target;
    return { html, target, job };
  }

  // The energy-balance panel (H) under water: what the aquatic model does
  // there (docs/aquatic_model.md §3-§4), in place of the air paragraphs.
  // null in the air (her model's own text applies).
  balanceNotes(r) {
    const p = this.p;
    if (p.mode === "air" || p.hMedium === "air") return null;
    const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : "–");
    const seal = this.p.cfg.R_seal;
    if (p.hMedium === "surface") return `<p>Floating: the motors are stopped in the air above the water; the heat sinks in the end caps are in the sea (h = <b>${Math.round(r.sink_h_W_m2K)} W/m²K</b>).</p>
      <p>Battery current 0 A: no I²R heat. The battery sits in the hull's air, so it barely cools.</p>`;
    return `<p>Under water the motor is a torque source: <b>${f1(r.phase_current_A)} A</b> at ${Math.round(r.rpm)} rpm. Its heat is copper I²R plus the no-load loss (circuit model), not 25 % of the power.</p>
      <p>Water takes it off the can at h = <b>${Math.round(r.motor_h_W_m2K)} W/m²K</b> (${String(r.motor_convection_model).replace("water:", "")}), through the potting's ${seal.toFixed(2)} K/W. The sinks, fins in the sea: h = <b>${Math.round(r.sink_h_W_m2K)} W/m²K</b>.</p>
      <p>Battery current ${f1(r.battery_current_A)} A gives I²R = ${r.battery_heat_W.toFixed(2)} W.</p>`;
  }

  // Extra telemetry rows (T): the water side
  telemetryRows(row, sec) {
    const p = this.p, r = p.lastRates, b = p.body;
    const f2 = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : "–");
    const water = p.hMedium === "water";
    return `${sec(`Water · ${p.medium}`)}
      ${row("Depth", f2(p.depth), " m")}
      ${row("Net buoyancy", `${b.net >= 0 ? "+" : "−"}${f2(Math.abs(b.net), 2)}`, " N")}
      ${row("Tank", Math.round(p.fill * 100), ` % (${p.ballast})`)}
      ${row("Mass in the air", f2(p.massAir, 2), " kg")}
      ${water ? row("Motor current (30 A max)", f2(r.phase_current_A), " A") : ""}
      ${water ? row("Torque", f2(r.torque_Nm, 3), " N·m") : ""}
      ${water ? row("Cavitation number at the tip", Number.isFinite(r.cavitation_number) ? f2(r.cavitation_number) : "–") : ""}
      ${row("Motor h", f2(r.motor_h_W_m2K, 0), " W/m²K")}
      ${row("Potting (seal) resistance", f2(p.cfg.R_seal, 3), " K/W")}
      ${row("Film on each motor", f2((p.y[8] ?? 0) * 1000, 2), " g")}`;
  }

  // Per frame, after hud.js has written its readouts
  update() {
    const p = this.p, hud = this.hud, f = p.flight, level = this.s.world.sea.level;
    const water = p.mode === "water" && p.depth > 0.05;
    const env = p.mode === "air" ? ["Air", p.ambient] : p.medium === "water" ? ["Water", p.sea.sea_temp] : ["Surface", p.sea.sea_temp];
    this.set("envK", this.sb.envK, env[0]);
    this.set("envV", this.sb.envV, `${Math.round(env[1])} °C`);
    this.set("altK", this.altLabel, water ? "Depth" : "Height");
    hud.sb.alt.textContent = water ? `${Math.round(p.depth)} m` : `${Math.round(f.pos.y - level)} m`;
    // ballast: the pump's direction, the tank, the net force (+ floats up);
    // in the air the net force means nothing: the water carried in the tank does
    const net = p.body.net, wet = p.mode === "water";
    this.set("bmode", this.sb.mode, p.ballast === "flood" ? "Flood" : "Blow");
    this.set("tank", this.sb.tank, `${(p.fill * 100).toFixed(0)}%`, "width");
    this.set("net", this.sb.net, wet ? fmtN(net) : p.fill > 0.005 ? `${p.tankWater.toFixed(2)}\u00a0kg` : "empty");
    const cls = `sb-ballast ${p.ballast}${!wet ? "" : net < -0.05 ? " heavy" : net > 0.05 ? " light" : ""}`;
    if (this.last.cls !== cls) { this.ball.className = cls; this.last.cls = cls; }
    // Engineer strip
    this.set("cv", this.cv, `${p.ballast === "flood" ? "Flood" : "Blow"}<small> ${wet ? fmtN(net) : ""}</small>`, "html");
    this.set("cm", this.cm, `${(p.fill * 100).toFixed(0)}%`, "width");
    this.set("cn", this.cn, !wet ? (p.fill > 0.005 ? `${p.tankWater.toFixed(2)} kg of water aboard` : "tank empty") : net < -0.05 ? "heavy: sinks" : net > 0.05 ? "light: floats up" : "neutral");
    this.set("cnc", this.cn, wet && net < -0.05 ? "var(--warn)" : !wet && p.fill > 0.005 ? "var(--warn)" : "var(--air)", "color");
    // under water the speed that matters is the swim speed, up and down included
    if (p.mode === "water") {
      const v = f.vel, sp = Math.hypot(v.x, v.y, v.z);
      hud.sb.speed.textContent = `${sp.toFixed(1)} m/s`;
      hud.vSpeed.innerHTML = `${sp.toFixed(1)}<small>m/s</small>`;
    }
    this.set("altCellK", this.altCellLabel, water ? "Depth" : "Altitude");
    if (water) hud.vAlt.innerHTML = `${Math.round(p.depth)}<small>m</small>`;
    const r = p.lastRates;
    if (p.medium === "water" && r) {
      this.set("thrK", this.throttleLabel, "Motor current");
      hud.vThrottle.innerHTML = `${(r.phase_current_A ?? 0).toFixed(1)}<small>A</small>`;
      hud.mThrottle.firstChild.style.width = `${Math.min(100, ((r.phase_current_A ?? 0) / 30) * 100)}%`;
      hud.nThrottle.textContent = `${Math.round(r.rpm)} rpm · 30 A max`;
      hud.nThrottle.style.color = "var(--air)";
    } else this.set("thrK", this.throttleLabel, "Throttle");
    hud.vMass.innerHTML = `${p.massAir.toFixed(1)}<small>kg</small>`;
    hud.vMass.title = p.podAboard ? "Refit, rescue pod, and the water in the tank" : "Refit and the water in the tank (the pod is with the diver)";
  }
}
