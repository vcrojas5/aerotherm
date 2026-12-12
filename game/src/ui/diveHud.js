// ============================================================
// The water level's additions to the HUD (src/ui/hud.js builds one when
// the mission is aquatic; every other level never creates it).
//  - The status bar (simple view): the ballast tank in place of the fans
//    (the sealed refit has none), where the drone is (air / surface /
//    water) and that medium's temperature, and the height reading
//    becomes the depth under water.
//  - The Engineer strip: the same, plus the motor current under water in
//    place of the air throttle (the S1 throttle table only describes air).
//  - The objective panel for the dive's jobs (dive, the squeeze, the diver in the air pocket, the sea door,
//    the breach) and the state the coaching rules read (coach.js diveCoach).
// Text is short on purpose: one line per job.
// ============================================================

import { diveCoach } from "./coach.js";
import { polylineDist3 } from "../sim/sea.js";
import { lineLength } from "../sim/session.js";
import { propDepth, SWIM } from "../physics/swim.js";
import { entryImpact, seaRho } from "../physics/aquatic.js";
import { diveTelemetry, diveBalanceNotes } from "../sim/diveTelemetry.js";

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
    // after the hand-over: out (still in the pocket's air, or under water), then the landing
    return this.p.mode === "water" || this.pocket() ? "out" : "land";
  }

  // in the cave's air pocket (src/locations/atlantis.js inAirPocket)
  pocket() { return this.p.mode === "air" && !!this.s.world.sea.desc.airPocket?.(this.p.flight.pos); }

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
      pocket: this.pocket(), landed: !f.airborne,
      // on the way out: through the sea door yet? (before it, the tank stays flooded to get under)
      doorOut: (() => { const D = s.mission.dive.door, q = polylineDist3(f.pos.x, f.pos.y, f.pos.z, D); return q.d > 8 || q.s > lineLength(D) - 3; })(),
      wet: (p.y[8] ?? 0) > 0,
    };
  }
  coach() { return this.p.finished ? null : diveCoach(this.coachState()); }

  // The objective panel for the dive's own jobs (null: the gate panel)
  objective(pos) {
    const s = this.s, p = this.p, job = this.job(), dv = s.diver;
    const dist = (t) => Math.round(Math.hypot(t.x - pos.x, t.z - pos.z));
    let big, small = "", extra = "", target;
    this.stage = job;
    if (job === "gate") return null;
    if (job === "dive") {
      const st = s.objective().stop;
      big = "Dive at the marker";
      // on the water: what makes it sink (the tank), not a "going under" that isn't happening
      const light = p.body.net > 0.05;
      small = p.mode === "air" ? `${dist(st)} m · come down slowly onto the water`
        : light && p.ballast !== "flood" ? "Floating: flood the ballast <kbd>B</kbd> to sink"
          : light ? "Flooding the tank…" : "Going under…";
      target = { x: st.x, y: 1, z: st.z };
    } else if (job === "pod") {
      const d = Math.round(Math.hypot(dv.pos.x - pos.x, dv.pos.y - pos.y, dv.pos.z - pos.z));
      const hold = Math.min(1, s.hold / s.mission.dive.hold);
      const Z = s.mission.dive, q = polylineDist3(pos.x, pos.y, pos.z, Z.line);
      if (p.mode === "air") {
        big = "Land by the diver";
        small = hold > 0 ? "Handing over the rescue pod…" : `${d} m · on the ledge`;
        extra = `<div class="hold"><i style="width:${hold * 100}%"></i></div>`;
      } else if (q.d < 12 && q.s > Z.squeeze.s0 - 12 && q.s < Z.squeeze.s1 + 1) {
        // the funnel and the squeeze (real time: sim/warp.js)
        this.stage = "hole";
        big = "Through the hole";
        small = "Slow, keep to the middle";
      } else if (q.d < 14 && q.s >= Z.squeeze.s1 + 1) {
        this.stage = "shaft";
        big = "Go up";
        small = `Hold Space: up the shaft into the air pocket · ${Math.round(p.depth)} m`;
      } else {
        this.stage = "cave";
        big = "Into the cave";
        small = `Follow the yellow line to the hole · ${Math.max(0, Math.round(Z.squeeze.s0 - (q.d < 14 ? q.s : 0)))} m`;
      }
      target = { x: dv.pos.x, y: dv.pos.y + 1, z: dv.pos.z };
    } else if (job === "out") {
      const door = s.mission.dive.door, e = door[door.length - 1];
      if (p.mode === "air") {
        this.stage = "pool";
        big = "Back into the pool";
        small = "Hold Shift: down into the water. The way out is under it";
        const pool = s.mission.dive.line[s.mission.dive.line.length - 1];
        target = { x: pool.x, y: 0, z: pool.z };
      } else {
        const q = polylineDist3(pos.x, pos.y, pos.z, door);
        this.stage = q.s > lineLength(door) - 3 || q.d > 8 ? "breach" : "arch";
        big = this.stage === "breach" ? "Breach" : "Out by the sea door";
        small = big === "Breach" ? `Hold Space up through the surface · ${Math.round(p.depth)} m down` : "Through the arch, 4 m down";
        target = big === "Breach" ? { x: pos.x, y: 0, z: pos.z } : { x: e.x, y: e.y, z: e.z };
      }
    } else {
      const f = s.world.finish;
      big = "Land on the boat";
      small = `Landing deck · ${dist(f)} m`;
      target = { x: f.x, y: f.roof + 2, z: f.z };
    }
    const html = `<div class="big">${big}</div><div class="small">${small}</div>${extra}`;
    // in the cave the marker follows the passage, not a straight line through the rock
    target = s.caveGuide() ?? target;
    return { html, target, job };
  }

  // The energy-balance notes (H) in every medium (src/sim/diveTelemetry.js):
  // under water, floating, and in the air (no fans: natural convection; a
  // wet drone's latent heat), always in the medium of the rates shown.
  balanceNotes() {
    return diveBalanceNotes(this.p).map((l) => `<p>${l}</p>`).join("");
  }

  // The whole telemetry panel (T) for the hybrid drone (src/sim/diveTelemetry.js)
  telemetryHtml() {
    const rows = diveTelemetry(this.p).map((sec) => `<tr class="sec"><td colspan="2">${sec.title}</td></tr>${sec.rows.map((r) => `<tr><td>${r.k}</td><td>${r.v}<small>${r.u}</small></td></tr>`).join("")}`).join("");
    return `<h3>Telemetry <span class="muted">live model output</span></h3><table>${rows}</table>`;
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
      const current = Number.isFinite(r.phase_current_A) ? r.phase_current_A : null;
      hud.vThrottle.innerHTML = `${current === null ? "—" : current.toFixed(1)}<small>A</small>`;
      hud.mThrottle.firstChild.style.width = `${Math.min(100, (current / 30) * 100)}%`;
      hud.nThrottle.textContent = `${Math.round(r.rpm)} rpm · 30 A max`;
      hud.nThrottle.style.color = "var(--air)";
    } else this.set("thrK", this.throttleLabel, "Throttle");
    hud.vMass.innerHTML = `${p.massAir.toFixed(1)}<small>kg</small>`;
    hud.vMass.title = p.podAboard ? "Refit, rescue pod, and the water in the tank" : "Refit and the water in the tank (the pod is with the diver)";
  }
}
