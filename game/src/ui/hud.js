// ============================================================
// In-flight HUD (DOM). Reads the Session; the only thing it can
// change is a Test Lab condition, through session.applyLab().
// ============================================================

import { COMPONENTS, PAYLOAD_RANGE, AMBIENT_RANGE } from "../sim/droneSim.js";
import { tempToCss } from "../render/thermalColor.js";
import { PART_COLORS } from "./partColors.js";
import { DroneDiagram, fanModes } from "./droneDiagram.js";
import { explainChange } from "../sim/explain.js";
import { engineeringGrade } from "../sim/grade.js";
import { propellerDiskArea, escContactResistance, aircraftMass, batteryEnergyJ } from "../physics/params.js";
import { storedThermal } from "../physics/thermal.js";
import { timeToLimit } from "../sim/forecast.js";
import { bearing, turnCue } from "../render/guide.js";
import { RING_RADIUS } from "../sim/world.js";
import { quizLead, quizCardOn, QUIZ_CUE } from "./quizCue.js";
import { coach, windAt, windWord } from "./coach.js";
import { DiveHud } from "./diveHud.js";
import { SPEEDS, speedWarning } from "../sim/warp.js";

// coaching tips a non-urgent heat reminder steps aside for (updateAct)
const WIND_TIPS = new Set(["wind-intro", "headwind"]);

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
// What tripped at a limit: "ESC thermal cut-out", "Battery cut-off", ...
export const cutoutTitle = (f) => (f.kind === "battery" ? "Battery cut-off" : f.component === "Battery" ? "Battery over-temperature cut-off" : `${f.component} thermal cut-out`);
export const fmtClock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const hex = (c) => `#${c.toString(16).padStart(6, "0")}`;
const fx = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : "–");

export const STRATEGY_INFO = {
  Passive: { key: "1", short: "Off", text: "Fans off. The ESC heat sinks rely on natural convection. Zero cooling energy." },
  Optimized: { key: "2", short: "Auto", text: "Victoria's optimized controller (\"Optimized\" on her website): 0 % at 55 °C up to 50 % at 80 °C (ESC temperature). The fans cool the ESCs only." },
  Continuous: { key: "3", short: "Max", text: "All fans at 100 % the whole flight. Coolest ESCs, most fan energy. The fans cool the ESCs only." },
  Adaptive: { key: "4", short: "Ramp", text: "Victoria's adaptive controller: fans ramp from 0 % at 45 °C to 100 % at 70 °C (ESC temperature). The fans cool the ESCs only." },
};
// the three fan settings on the status bar
export const FAN_BUTTONS = ["Passive", "Optimized", "Continuous"];
// The name the player sees for a fan setting. The strategy keys (Passive,
// Optimized, ...) are the model's and the website's; the game says Off,
// Auto, Max and Ramp everywhere. "Manual" is the Test Lab's slider.
export const fanName = (strategy) => STRATEGY_INFO[strategy]?.short ?? (strategy === "Manual" ? "By hand" : String(strategy));

const CHART_MODES = [
  { id: "temps", label: "Temperatures" },
  { id: "power", label: "Power & heat" },
  { id: "battery", label: "Battery" },
];

// model steps of the hybrid drone's forecast run per frame (pumpForecast)
export const FORECAST_SLICE = 30;

// The card for a knock (a "bump" event): what was hit, and what to do.
// The water level's drone says what it hit (hybridDrone.js lastHit): rock
// (the caves), a solid under water (the drowned city's ruins, or the
// boat's hull) or above it; every other level only has buildings.
export function bumpCard(e) {
  const boat = /^boat/.test(e.what ?? "");
  if (e.what === "rock") return ["Hit the rock", "−25 points. Slow down near the rock and steer clear of the walls."];
  if (boat) return ["Hit the boat", e.under ? "−25 points. Go round its hull, or dive deeper under it." : "−25 points. Climb above it or go around."];
  if (e.under) return ["Hit the ruins", "−25 points. Slow down and steer round the ruins."];
  // Atlantis's island: its columns and the ring walls above the water
  if (/^(acro|ring-wall)/.test(e.what ?? "")) return ["Hit the ruins", "−25 points. Climb above the columns or go around."];
  return ["Hit a building", "−25 points. Climb above the rooftops or go around."];
}

export class Hud {
  constructor(root, { onLabFocusDone = () => {}, onEndTest = () => {}, onPause = () => {}, onXray = () => {}, onSpeed = () => {} } = {}) {
    this.onPause = onPause; this.onSpeed = onSpeed;
    this.onXray = onXray;
    this.root = root;
    this.toastList = [];
    this.onLabFocusDone = onLabFocusDone;
    this.onEndTest = onEndTest;
    this.chartMode = 0;
    this.side = null; // which right-side panel is open: "balance" | "telemetry" | "lab" | null
  }

  build(session) {
    this.session = session;
    const r = this.root;
    r.innerHTML = "";
    r.classList.remove("cut", "lights-out", "quiz-up");
    this.quizGate = null; this.quizShown = false; this.quizBlocked = false;
    const m = session.mission;
    this.alertEl = null;
    this.actKey = null; this.actMsg = null; this.actUntil = 0; this.fc = null; this.lastWhat = null;
    this.side = null;
    this.lastSlow = -Infinity;

    // Top-left: clock + standings
    this.tl = el("div", "panel hud-top-left");
    const clockRow = el("div", "clock-row");
    clockRow.append((this.clock = el("div", "hud-clock", "0:00")), (this.placeBadge = el("div", "place-badge")));
    // Pause is always one click away (Esc can be taken by the browser,
    // e.g. to leave full screen, or by the page the game is embedded in)
    const pauseBtn = el("button", "icon-btn small hud-pause", `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5v14M15 5v14"/></svg>`);
    pauseBtn.setAttribute("aria-label", "Pause"); pauseBtn.dataset.tip = "Pause (P)";
    pauseBtn.addEventListener("click", () => this.onPause());
    // X-ray: see inside the drone, parts coloured by temperature (key X)
    this.xrayBtn = el("button", "icon-btn small hud-xray", `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3.2"/></svg>`);
    this.xrayBtn.setAttribute("aria-label", "X-ray: see inside the drone"); this.xrayBtn.setAttribute("aria-pressed", "false");
    this.xrayBtn.dataset.tip = "X-ray (X)";
    this.xrayBtn.addEventListener("click", () => { this.onXray(); this.onLabFocusDone(); });
    clockRow.append(this.xrayBtn, pauseBtn);
    this.tl.append(el("div", "hud-title", `${m.title} <span class="map-tag">${session.map.name}</span>`), clockRow, (this.standings = el("div", "standings")), (this.splitLine = el("div", "split-line")));
    // races: the place is the big display at the bottom right (racePos),
    // so the clock panel doesn't repeat it
    this.placeBadge.hidden = true;
    this.splitUntil = 0;
    r.append(this.tl);
    // Race position, big and always on screen (bottom right, as racing
    // games show it), with the gap along the course to the drone ahead
    // and the drone behind.
    this.racePos = session.racers.length > 1 ? el("div", "race-pos") : null;
    this.racePosAt = -Infinity; this.legFor = null;
    if (this.racePos) r.append(this.racePos);

    // Top-right: objective
    this.obj = el("div", "panel hud-objective");
    this.objBody = el("div", "obj-body");   // rewritten each frame; the turn cue (below) stays put
    this.obj.append(this.objBody);
    r.append(this.obj);

    // Gate / stop marker (screen-space)
    this.marker = el("div", "marker");
    this.marker.append((this.markerDist = el("div", "dist")));
    r.append(this.marker);
    // Quiz gates get one marker per answer ring, each in its ring's colour,
    // so no ring looks like the suggested one (a single marker sat on the
    // middle ring, B, and read as a hint).
    this.quizMarks = ["a", "b", "c"].map((k) => { const m = el("div", `marker quizmark ${k}`, k.toUpperCase()); m.hidden = true; r.append(m); return m; });
    // Off-screen objective: a big arrow on an ellipse inside the free part
    // of the screen, pointing the way, with the distance (see placeEdge).
    this.edge = el("div", "nav-edge", `<svg class="ne-arrow" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 3 L43 41 L24 31 L5 41 Z"/></svg><b class="ne-dist"></b>`);
    this.edge.hidden = true; this.edgeKey = null;
    this.edgeArrow = this.edge.querySelector(".ne-arrow"); this.edgeDist = this.edge.querySelector(".ne-dist");
    r.append(this.edge);
    // Turn cue under the objective: an arrow that points to the objective
    // relative to the nose (up = ahead) and "Turn right / left / around".
    this.turnEl = el("div", "turn-cue", `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 L20 13 H15 V21.5 H9 V13 H4 Z"/></svg><span></span>`);
    this.turnEl.setAttribute("role", "status");
    this.turnSvg = this.turnEl.firstChild; this.turnText = this.turnEl.lastChild;
    this.turn = null;

    // The drone diagram (top left, both views): every part coloured by how
    // close it is to its own limit, the closest one named, the fans' state.
    // It replaces the old vertical gauge and keeps its numbers and forecast.
    const P = session.player.P;
    this.dia = new DroneDiagram(P);
    this.fanModes = fanModes(P);
    // "If you keep flying like this": the model run forward (forecast.js)
    this.forecastEl = el("div", "forecast");
    this.forecastEl.setAttribute("aria-live", "off");
    this.nextForecast = 0;
    // cause -> effect: how the drone is flying now and what that does to each motor's heat
    this.causeEl = el("div", "dd-cause");
    this.cause = { phase: null, cand: null, since: 0, html: "" };
    this.dia.root.append(this.causeEl, this.forecastEl);
    r.append(this.dia.root);

    // Bottom strip
    this.strip = el("div", "panel strip");
    const cell = (k) => { const c = el("div", "cell"); c.append(el("div", "k", k)); const v = el("div", "v"); c.append(v); return [c, v]; };
    let c;
    [c, this.vThrottle] = cell("Throttle");
    c.title = "Power needed for the current thrust compared with making that thrust in a hover (rotor momentum theory)."; this.mThrottle = el("div", "meter", "<i></i>"); c.append(this.mThrottle, (this.nThrottle = el("div", "note"))); this.strip.append(c);
    [c, this.vPower] = cell("Electrical power"); this.strip.append(c);
    [c, this.vFan] = cell("Fans · cool ESCs only"); this.fanCell = c; c.classList.add("fans"); this.fanKeys = el("div", "fan-keys"); this.fanWhat = el("div", "fan-what"); c.append(this.fanKeys, this.fanWhat); this.strip.append(c);
    // a mission with a cooling charge shows what is left of it; otherwise the fan energy used
    [c, this.vCool] = cell(m.coolingCharge ? "Cooling charge" : "Fan energy"); this.coolCell = c; c.classList.add("cool");
    if (m.coolingCharge) { this.mCool = el("div", "meter charge", "<i></i>"); c.append(this.mCool); }
    this.strip.append(c);
    [c, this.vBatt] = cell("Battery"); this.mBatt = el("div", "meter", "<i></i>"); c.append(this.mBatt); this.strip.append(c);
    // endurance missions: the reserve marked on the meter, and the flying time left under it
    this.nBatt = null;
    if (m.endurance) {
      c.classList.add("endur");
      this.mBatt.classList.add("endur");
      const res = el("b", "res"); res.style.left = `${session.player.P.battery.minimum_soc * 100}%`; this.mBatt.append(res);
      this.nBatt = el("div", "note"); c.append(this.nBatt);
    }
    [c, this.vMass] = cell("Mass"); this.strip.append(c);
    [c, this.vAlt] = cell("Altitude"); c.classList.add("altitude"); this.strip.append(c);
    [c, this.vSpeed] = cell("Speed"); this.strip.append(c);
    r.append(this.strip);
    for (const [name, info] of Object.entries(STRATEGY_INFO)) {
      const b = el("button", null, `<span class="fk-n">${info.key} ${info.short}</span><small class="fk-w">${this.fanModes[name].cost}</small>`);
      b.dataset.s = name; b.title = info.text;
      b.addEventListener("click", () => { this.setFans(name); this.onLabFocusDone(); });
      this.fanKeys.append(b);
    }

    // Live chart with modes (G)
    const ch = el("div", "panel chart");
    this.chartTabs = el("div", "chart-tabs");
    CHART_MODES.forEach((mode, i) => {
      const b = el("button", "", mode.label);
      b.addEventListener("click", () => { this.chartMode = i; this.onLabFocusDone(); });
      this.chartTabs.append(b);
    });
    this.chartCap = el("div", "k");
    ch.append(this.chartTabs, this.chartCap);
    this.chart = document.createElement("canvas");
    this.chart.width = 280 * 2; this.chart.height = 96 * 2;
    this.chart.style.width = "280px"; this.chart.style.height = "96px";
    ch.append(this.chart);
    r.append(ch);
    this.chartPanel = ch;


    this.quiz = el("div", "panel quiz"); this.quiz.hidden = true; r.append(this.quiz);
    this.toasts = el("div", "toasts"); r.append(this.toasts);

    // Right-side panels (one at a time)
    this.balance = el("div", "panel side balance"); this.balance.hidden = true; r.append(this.balance);
    this.telemetry = el("div", "panel side telemetry"); this.telemetry.hidden = true; r.append(this.telemetry);
    this.lab = el("div", "panel side lab"); this.lab.hidden = true; r.append(this.lab);
    if (m.free) this.buildLab();

    this.prompt = el("div", "panel prompt", "Hold <kbd>Space</kbd> to take off"); r.append(this.prompt);
    // What to do now, when a part nears its limit (see updateAct)
    this.act = el("div", "panel hud-act"); this.act.hidden = true; this.act.setAttribute("role", "status"); r.append(this.act);

    // Simple view: one status bar (hottest part, fans, battery, speed).
    // The full instruments (gauge, chart, readouts) come back
    // with the Engineer view (key I or the button on the bar).
    this.status = el("div", "panel statusbar");
    this.status.innerHTML = `
      <div class="sb-heat" title="The part closest to its temperature limit">
        <span class="sb-k">Closest to its limit</span>
        <div class="sb-heat-top"><span class="sb-part"></span><span class="sb-temp"></span></div>
        <div class="sb-bar"><i></i><b class="sb-lim"></b></div>
        <div class="sb-fore"></div>
      </div>
      <div class="sb-fangroup">
        <div class="sb-fans" role="radiogroup" aria-label="Cooling fans: they cool the ESCs only">
          <span class="sb-k">Fans<small>ESCs only</small></span>
          ${FAN_BUTTONS.map((n) => `<button role="radio" data-s="${n}" title="${STRATEGY_INFO[n].text}"><kbd>${STRATEGY_INFO[n].key}</kbd><span class="sf-n">${STRATEGY_INFO[n].short}</span><small class="sf-w">${this.fanModes[n].cost}</small></button>`).join("")}
          <span class="sb-failed">Fans failed</span>
        </div>
        <div class="sb-fwhat"></div>
      </div>
      <div class="sb-charge" title="Cooling charge: the fan energy left for this flight" hidden>
        <span class="sb-k">Cooling charge</span>
        <div class="sb-cbar"><i></i></div>
        <b class="sb-cval"></b>
      </div>
      <div class="sb-boost" hidden><kbd>B</kbd>Boost</div>
      <div class="sb-num sb-plain-batt"><span class="sb-k">Battery</span><b class="sb-batt"></b></div>
      <div class="sb-endur" title="Battery: the power is cut at the 20 % reserve (the mark). Time left: at the power you are using now." hidden>
        <span class="sb-k">Battery</span>
        <div class="sb-ebar"><i></i><b class="sb-res"></b></div>
        <div class="sb-eval"><b class="sb-epct"></b><span class="sb-eleft"></span></div>
      </div>
      <div class="sb-num"><span class="sb-k">Speed</span><b class="sb-speed"></b></div>
      <div class="sb-num"><span class="sb-k">Height</span><b class="sb-alt"></b></div>
      <button class="sb-eng" data-a="eng" title="Engineer view: every instrument (key I)"><kbd>I</kbd>Engineer view</button>`;
    r.append(this.status);
    this.status.querySelectorAll("[data-s]").forEach((b) => b.addEventListener("click", () => { this.setFans(b.dataset.s); this.onLabFocusDone(); }));
    this.status.querySelector('[data-a="eng"]').addEventListener("click", () => { this.setEngineer(!this.engineer); this.onLabFocusDone(); });
    this.sb = {
      part: this.status.querySelector(".sb-part"), temp: this.status.querySelector(".sb-temp"), bar: this.status.querySelector(".sb-bar i"),
      lim: this.status.querySelector(".sb-lim"), fore: this.status.querySelector(".sb-fore"), fans: this.status.querySelector(".sb-fans"), fwhat: this.status.querySelector(".sb-fwhat"),
      batt: this.status.querySelector(".sb-batt"), speed: this.status.querySelector(".sb-speed"), alt: this.status.querySelector(".sb-alt"),
      eng: this.status.querySelector(".sb-eng"), charge: this.status.querySelector(".sb-charge"),
      cbar: this.status.querySelector(".sb-cbar i"), cval: this.status.querySelector(".sb-cval"),
      endur: this.status.querySelector(".sb-endur"), ebar: this.status.querySelector(".sb-ebar i"),
      epct: this.status.querySelector(".sb-epct"), eleft: this.status.querySelector(".sb-eleft"),
    };
    this.sb.charge.hidden = !m.coolingCharge;
    // an endurance mission (the battery is the limit): a battery meter
    // with the reserve marked and the flying time left, in place of the number
    this.sb.endur.hidden = !m.endurance;
    this.status.querySelector(".sb-plain-batt").hidden = !!m.endurance;
    this.status.querySelector(".sb-res").style.left = `${session.player.P.battery.minimum_soc * 100}%`;
    this.battPower = null; this.battT = null;
    this.setEngineer(this.engineer);
    this.sbBoost = this.status.querySelector(".sb-boost");
    this.sbBoost.hidden = !m.boost;
    // the water level: ballast, the medium, depth (src/ui/diveHud.js)
    this.dive = m.aquatic ? new DiveHud(this, session) : null;

    // Radar (heading-up minimap)
    this.radar = el("div", "panel radar");
    this.radarCv = document.createElement("canvas");
    this.radarCv.width = this.radarCv.height = 300;
    this.radar.append(this.radarCv, el("div", "radar-cap", "Radar · 320 m"));
    // Wind (windy levels only): an arrow showing where the air is going,
    // in the radar's heading-up frame (up = toward the nose: a tailwind),
    // its speed at the drone, and "gust" while it blows above its average.
    this.windEl = null; this.windKey = null;
    if (session.wind) {
      this.windEl = el("div", "radar-wind", `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 L19 12 H14.5 V21.5 H9.5 V12 H5 Z"/></svg><b></b><small>m/s</small><span class="rw-k"></span>`);
      this.windEl.setAttribute("role", "img");
      this.windArrow = this.windEl.firstChild; this.windSpeed = this.windEl.querySelector("b"); this.windWordEl = this.windEl.querySelector(".rw-k");
      this.radar.append(this.windEl);
    }
    this.tips = {}; this.flownAt = null; this.escSoon = Infinity; this.fcJob = null;
    r.append(this.radar);
    this.lastRadar = -Infinity;
    // Playback speed (the water level, sim/warp.js): buttons under the
    // radar, shown while the drone is under water; a warning while the
    // dive plays faster than real (setSpeed)
    this.speedBox = null; this.speedKey = null;
    if (m.fastForward) {
      this.speedBox = el("div", "panel speedbox", `<div class="sp-cap">Playback speed <kbd>Z</kbd></div><div class="sp-seg" role="group" aria-label="Playback speed">${SPEEDS.map((n) => `<button type="button" tabindex="-1" data-rate="${n}" aria-pressed="false">${n}×</button>`).join("")}</div><p class="sp-warn" role="status" hidden></p>`);
      this.speedBox.hidden = true;
      // pointerdown, not click: the button never takes the keyboard focus, so the flight keys (Space) cannot press it again
      this.speedBox.addEventListener("pointerdown", (e) => { const b = e.target.closest("button[data-rate]"); if (!b) return; e.preventDefault(); this.onSpeed(Number(b.dataset.rate)); });
      r.append(this.speedBox);
    }

    // Heat vignette, score popups, countdown
    this.vignette = el("div", "heat-vignette"); r.prepend(this.vignette);
    this.popups = el("div", "popups"); r.append(this.popups);
    this.countdownEl = el("div", "countdown"); this.countdownEl.hidden = true; r.append(this.countdownEl);
    this.keysHint = el("div", "keys-hint", `<kbd>I</kbd> simple view <kbd>T</kbd> telemetry <kbd>H</kbd> energy balance <kbd>G</kbd> chart <kbd>X</kbd> x-ray${m.free ? " <kbd>L</kbd> lab <kbd>Enter</kbd> end test" : ""}`);
    r.append(this.keysHint);
    this.lastQuizId = null;
  }

  // Simple view (default) or Engineer view (every instrument)
  setXrayState(on) { this.xrayBtn?.setAttribute("aria-pressed", String(!!on)); }

  setEngineer(on) {
    this.engineer = !!on;
    this.root.classList.toggle("engineer", this.engineer);
    this.root.classList.toggle("simple", !this.engineer);
    if (this.sb) { this.sb.eng.setAttribute("aria-pressed", String(this.engineer)); this.sb.eng.lastChild.textContent = this.engineer ? "Simple view" : "Engineer view"; }
  }

  // ------------------------------------------------------------ side panels
  panels() { return { balance: this.balance, telemetry: this.telemetry, lab: this.lab }; }
  toggleSide(name) {
    if (name === "lab" && !this.session.mission.free) return;
    this.side = this.side === name ? null : name;
    for (const [k, node] of Object.entries(this.panels())) node.hidden = k !== this.side;
    if (this.side === "balance") this.renderBalance();
    if (this.side === "telemetry") this.renderTelemetry();
    if (this.side === "lab") this.syncLab();
  }
  cycleChart() { this.chartMode = (this.chartMode + 1) % CHART_MODES.length; }

  // Metres of course a racer has left: to its next gate, then gate to
  // gate, then to the finish (the same legs the standings are ranked by).
  courseLeft(r) {
    const w = this.session.world, g = w.gates, f = w.finish;
    if (this.legFor !== w) {
      const pts = [...g.map((x) => x.center), f];
      this.legFor = w; this.legLeft = new Array(pts.length).fill(0);
      for (let i = pts.length - 2; i >= 0; i--) this.legLeft[i] = this.legLeft[i + 1] + Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
    }
    const i = Math.min(r.nextGate, g.length), t = i < g.length ? g[i].center : f, p = r.drone.flight.pos;
    return Math.hypot(t.x - p.x, t.z - p.z) + this.legLeft[i];
  }

  renderRacePos() {
    const s = this.session, order = s.standings(), i = order.indexOf(s.playerRacer), place = i + 1;
    const me = s.playerRacer, mine = this.courseLeft(me);
    const gap = (r, dir) => {
      if (!r) return "";
      const d = r.drone;
      const v = r.finishTime !== null ? "finished" : d.finished ? "out" : `${Math.round(Math.abs(this.courseLeft(r) - mine))} m`;
      return `<div class="rp-gap ${dir}"><span class="arr">${dir === "ahead" ? "▲" : "▼"}</span><i style="background:${hex(r.color)}"></i>${d.name}<b>${v}</b></div>`;
    };
    const racing = !me.drone.finished;
    this.racePos.className = `race-pos p${place}`;
    this.racePos.innerHTML = `<div class="rp-place">${place}<sup>${["st", "nd", "rd"][place - 1] ?? "th"}</sup><small>/${s.racers.length}</small></div>${racing ? gap(order[i - 1], "ahead") + gap(order[i + 1], "behind") : ""}`;
  }

  // The playback-speed buttons: null hides them (the drone is in the air);
  // { rate, vTop } shows them with `rate` pressed and, over 1x, the warning.
  setSpeed(state) {
    const box = this.speedBox; if (!box) return;
    const key = state ? `${state.rate}|${(state.vTop ?? 0).toFixed(2)}` : "";
    if (key === this.speedKey) return;
    this.speedKey = key;
    box.hidden = !state;
    if (!state) return;
    for (const b of box.querySelectorAll("button[data-rate]")) b.setAttribute("aria-pressed", String(Number(b.dataset.rate) === state.rate));
    const w = speedWarning(state.rate, state.vTop), warn = box.querySelector(".sp-warn");
    warn.hidden = !w;
    box.classList.toggle("fast", !!w);
    if (w) warn.innerHTML = `<b>${w.head}</b>${w.sub.replace(/ m\/s/, "\u00a0m/s")}`;
  }
  // where the panels on the right may start: under the radar and the speed buttons
  placeSpeed(top) {
    const box = this.speedBox; if (!box || box.hidden) return top;
    box.style.top = `${top + 8}px`;
    return top + 8 + box.offsetHeight;
  }

  // Lay out the panels that depend on each other, every frame.
  insetRect() {
    const W = window.innerWidth, H = window.innerHeight;
    const bottom = 14 + (this.engineer ? this.strip.offsetHeight : this.status.offsetHeight) + 10;
    // the drone diagram sits right under the clock / standings panel (both views)
    this.dia.root.style.top = `${Math.max(110, this.tl.getBoundingClientRect().bottom + 10)}px`;
    if (!this.engineer) {
      // simple view: radar under the objective, toasts centred above the bar
      const objBottom = this.obj.getBoundingClientRect().bottom;
      this.radar.style.top = `${objBottom + 8}px`;
      const quizBottom = this.quiz.hidden ? 0 : this.quiz.getBoundingClientRect().bottom;
      const rightBottom = this.placeSpeed(objBottom + (this.radar.hidden ? 0 : 8 + this.radar.offsetHeight));
      const topLimit = Math.max(rightBottom, quizBottom) + 10;
      for (const node of Object.values(this.panels())) {
        node.style.bottom = `${bottom}px`;
        node.style.maxHeight = `${Math.max(160, H - bottom - topLimit)}px`;
        node.classList.toggle("more", !node.hidden && node.scrollTop + node.clientHeight < node.scrollHeight - 4);
      }
      const sideReserve = this.side !== null ? this.panels()[this.side].offsetWidth + 28 : 16;
      if (this.racePos) Object.assign(this.racePos.style, { right: `${sideReserve}px`, bottom: `${bottom + 8}px` });
      const tw = Math.min(600, W - 40);
      const raceLeft = this.racePos ? W - sideReserve - this.racePos.offsetWidth : Infinity;
      const actBottom = this.placeAct(W / 2, bottom + 10, 16, W - sideReserve, raceLeft, bottom + 8);
      const toastBottom = this.act.hidden ? bottom + 12 : actBottom + this.act.offsetHeight + 10;
      Object.assign(this.toasts.style, { left: `${(W - tw) / 2}px`, width: `${tw}px`, transform: "none", bottom: `${toastBottom}px` });
      return null;
    }
    this.chartPanel.style.bottom = `${bottom}px`;
    // Side panels start below the objective box, and below the quiz card
    // while it is showing (it is centred and can reach the right side).
    const quizBottom = this.quiz.hidden ? 0 : this.quiz.getBoundingClientRect().bottom;
    const objBottom = this.obj.getBoundingClientRect().bottom;
    this.radar.style.top = `${objBottom + 8}px`;
    // the radar hides when an open side panel needs the room
    const radarH = this.radar.offsetHeight;
    const radarH0 = radarH || 178;
    const spaceBelowRadar = H - bottom - (Math.max(objBottom, quizBottom) + 8 + radarH0) - 10;
    this.radar.hidden = this.side !== null && spaceBelowRadar < 260;
    const radarBottom = this.radar.hidden ? 0 : objBottom + 8 + radarH;
    const speedBottom = this.placeSpeed(Math.max(objBottom, radarBottom));
    const topLimit = Math.max(objBottom, radarBottom, speedBottom, quizBottom) + 10;
    let rightReserve = 16;
    for (const node of Object.values(this.panels())) {
      node.style.bottom = `${bottom}px`;
      node.style.maxHeight = `${Math.max(160, H - bottom - topLimit)}px`;
      // fade at the bottom while there is more to scroll
      node.classList.toggle("more", !node.hidden && node.scrollTop + node.clientHeight < node.scrollHeight - 4);
    }
    if (this.side !== null) rightReserve = this.panels()[this.side].offsetWidth + 16 + 12;
    const sideReserve = rightReserve;
    // the race position sits at the bottom right, left of an open side
    // panel; the toast band ends before it
    if (this.racePos) {
      // On shorter displays a multi-line instruction can push the radar
      // down into the standings. Put them side by side for that frame.
      if (radarBottom + 8 > H - bottom - 8 - this.racePos.offsetHeight)
        rightReserve = Math.max(rightReserve, 16 + this.radar.offsetWidth + 10);
      Object.assign(this.racePos.style, { right: `${rightReserve}px`, bottom: `${bottom + 8}px` });
      rightReserve += this.racePos.offsetWidth + 12;
    }
    // The chart sits under the drone diagram; it hides only when there isn't room.
    const thermal = this.dia.root.getBoundingClientRect();
    const chartTop = H - bottom - this.chartPanel.offsetHeight;
    this.chartPanel.classList.toggle("no-room", thermal.bottom + 8 > (this.chartPanel.offsetHeight ? chartTop : H - bottom - 150));
    const chartVisible = getComputedStyle(this.chartPanel).display !== "none";
    // Toasts and the key hint live in the band between the left panels
    // (thermal gauge, chart) and the inset / side panel on the right.
    const left = Math.max(thermal.right, chartVisible ? this.chartPanel.getBoundingClientRect().right : 0) + 12;
    const band = Math.max(260, W - rightReserve - left);
    const tw = Math.min(640, band);
    const tl = left + (band - tw) / 2;
    const actBottom = this.placeAct(left + band / 2, bottom + 36, left, W - sideReserve, W - rightReserve + 12, bottom + 8);
    const toastBottom = this.act.hidden ? bottom + 30 : actBottom + this.act.offsetHeight + 8;
    Object.assign(this.toasts.style, { left: `${tl}px`, width: `${tw}px`, transform: "none", bottom: `${toastBottom}px` });
    Object.assign(this.keysHint.style, { left: `${left + band / 2}px`, bottom: `${bottom - 4}px` });
    if (!this.keysHint.hidden) this.hintW = this.keysHint.scrollWidth; // measure while visible (no flicker)
    this.keysHint.hidden = band < (this.hintW ?? 0) + 20;
    return null;
  }

  // The "what to do now" prompt: centred at cx, `b` px above the bottom,
  // when it fits between lo and the race position (raceLeft; its bottom
  // edge `raceB` px above the screen bottom). When it doesn't (a narrow
  // screen with a side panel open, a long warning), it moves up above
  // the race position, into the full width lo..hi left of the side panel,
  // and wraps if it is still wider. Returns the bottom offset it got.
  placeAct(cx, b, lo, hi, raceLeft, raceB) {
    const a = this.act;
    Object.assign(a.style, { width: "", whiteSpace: "" });
    let w = a.hidden ? 0 : a.offsetWidth;
    const lim = this.racePos ? Math.min(hi, raceLeft - 8) : hi;
    if (a.hidden || (cx - w / 2 >= lo && cx + w / 2 <= lim)) {
      Object.assign(a.style, { left: `${cx}px`, bottom: `${b}px` });
      return b;
    }
    if (w > hi - lo) { w = Math.max(200, hi - lo); Object.assign(a.style, { width: `${w}px`, whiteSpace: "normal" }); }
    const c = Math.max(lo + w / 2, Math.min(hi - w / 2, cx));
    const above = this.racePos && c + w / 2 > raceLeft - 8 ? raceB + this.racePos.offsetHeight + 12 : b;
    const nb = Math.max(b, above);
    Object.assign(a.style, { left: `${c}px`, bottom: `${nb}px` });
    return nb;
  }

  // The off-screen objective arrow, as racing and flight games mark an
  // objective out of view: clamped to an ellipse inside the free part of
  // the screen (clear of the side panels, the bottom bar and the radar),
  // in the direction of the target: from its projection when it is in
  // front, from its bearing when it is behind (straight behind = bottom).
  // The arrow points the way; the distance stays upright under it.
  placeEdge(pr, b, dist, target) {
    const W = window.innerWidth, H = window.innerHeight;
    const vis = (e) => e && !e.hidden && getComputedStyle(e).display !== "none";
    let left = 16;
    for (const e of [this.dia.root, this.engineer ? this.chartPanel : null]) if (vis(e)) left = Math.max(left, e.getBoundingClientRect().right + 12);
    const bar = this.engineer ? this.strip : this.status;
    const bottom = (vis(bar) ? bar.getBoundingClientRect().top : H) - 12;
    const top = Math.max(16, this.tl.getBoundingClientRect().bottom + 8);
    const M = 36;   // half the arrow plus its distance label
    const l = left + M, r = W - 16 - M, t = top + M, bt = bottom - M - 14;
    if (r - l < 40 || bt - t < 40) return false;
    let dx, dy;
    if (Math.abs(b) <= Math.PI / 2) { dx = pr.x - W / 2; dy = pr.y - H / 2; }
    else { dx = Math.sin(b); dy = -Math.cos(b); }
    const n = Math.hypot(dx, dy) || 1; dx /= n; dy /= n;
    const cx = (l + r) / 2, cy = (t + bt) / 2, rx = (r - l) / 2, ry = (bt - t) / 2;
    const k = 1 / Math.hypot(dx / rx, dy / ry);
    let x = cx + dx * k, y = cy + dy * k;
    // keep below the radar (and the speed buttons under it) where the ellipse passes under them
    for (const box of [this.radar, this.speedBox]) if (box && vis(box)) { const q = box.getBoundingClientRect(); if (x > q.left - M && y < q.bottom + M) y = q.bottom + M; }
    this.edge.hidden = false;
    this.edge.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    this.edgeArrow.style.transform = `rotate(${Math.round((Math.atan2(dx, -dy) * 180) / Math.PI)}deg)`;
    this.edgeDist.textContent = `${Math.round(dist)} m`;
    // a new objective: the arrow pulses to catch the eye
    const key = `${Math.round(target.x)},${Math.round(target.z)}`;
    if (key !== this.edgeKey) { this.edgeKey = key; this.edge.classList.remove("fresh"); void this.edge.offsetWidth; this.edge.classList.add("fresh"); }
    return true;
  }

  // Screen box around a quiz gate's three rings and their letters (the
  // letters keep a constant ~32 px size on screen), clipped to the screen,
  // or null when none of it is in front of the camera. Each ring is sampled at 16
  // points round its circle, so an arc crossing the top of the view counts
  // even when the ring's highest point is off screen.
  quizRingBox(g, project) {
    const W = window.innerWidth, H = window.innerHeight;
    const R = RING_RADIUS + 0.35;
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    const add = (x, y, z, pad) => {
      const pr = project({ x, y, z });
      if (pr.behind) return;
      const px = Math.min(W, Math.max(0, pr.rx ?? pr.x)), py = Math.min(H, Math.max(0, pr.ry ?? pr.y));
      left = Math.min(left, px - pad); right = Math.max(right, px + pad); top = Math.min(top, py - pad); bottom = Math.max(bottom, py + pad);
    };
    for (const ring of g.rings) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2, c = Math.cos(a) * R;
        add(ring.x + g.side.x * c, ring.y + Math.sin(a) * R, ring.z + g.side.z * c, 2);
      }
      add(ring.x, ring.y - RING_RADIUS - 1.6, ring.z, 20);
    }
    return left === Infinity ? null : { left, right, top, bottom };
  }

  popup(text, kind = "") {
    const p = el("div", `pop ${kind}`, text);
    this.popups.append(p);
    setTimeout(() => p.remove(), 1400);
  }

  // Start lights before every flight (driven by main.js; null hides
  // them). `sec` is the time to GO, `beat` the time per light. Three
  // lamps light one per beat, red then amber then amber (3, 2, 1), and
  // all turn green together at GO, as on a kart racer's start signal.
  setCountdown(sec, beat = 1) {
    const c = this.countdownEl;
    if (sec === null) { c.hidden = true; this.lastCount = null; return; }
    if (this.cdFor !== c) {                 // build() makes a new element each flight
      this.cdFor = c; this.lastCount = null;
      c.innerHTML = `<div class="cd-gantry"><i class="cd-lamp"></i><i class="cd-lamp"></i><i class="cd-lamp"></i></div><div class="cd-num"></div>`;
      this.cdLamps = [...c.querySelectorAll(".cd-lamp")];
      this.cdNum = c.querySelector(".cd-num");
    }
    const n = sec > 0 ? Math.min(3, Math.ceil(sec / beat - 1e-9)) : 0;      // 3, 2, 1, then 0 = GO
    const label = n ? String(n) : "GO!";
    c.hidden = false;
    c.classList.toggle("leaving", sec < -0.45);
    // sit below whatever is open at the top centre (the quiz card, the
    // tutorial's card); when that leaves little room, the number moves
    // beside the lights (one compact row)
    const H = window.innerHeight || 800;
    let top = H * 0.27;
    for (const e of this.root.querySelectorAll(".panel.quiz, .coach")) {
      if (e.hidden || getComputedStyle(e).display === "none") continue;
      const r = e.getBoundingClientRect();
      if (r.height > 0 && r.right > window.innerWidth * 0.3 && r.left < window.innerWidth * 0.7) top = Math.max(top, r.bottom + 16);
    }
    c.classList.toggle("compact", top > H * 0.4);
    c.style.setProperty("--cd-top", `${Math.round(top)}px`);
    if (label !== this.lastCount) {
      this.lastCount = label;
      c.dataset.stage = String(n);
      const lit = n ? ["red", "amber", "amber"].slice(0, 4 - n) : ["green", "green", "green"];
      this.cdLamps.forEach((l, i) => { l.className = `cd-lamp ${lit[i] ?? ""}`; });
      this.cdNum.textContent = label;
      this.cdNum.className = `cd-num ${n ? lit[lit.length - 1] : "green"}`;
      void this.cdNum.offsetWidth; this.cdNum.classList.add("tick");
    }
  }

  // Runs the thermal model forward from the current state at the current
  // throttle and cooling (about 1 ms). Shown only when a limit is within
  // ten minutes, so it reads as a warning, not clutter.
  updateForecast(p) {
    const el = this.forecastEl;
    const cls = (c) => { el.className = `forecast ${c}`; };
    this.fcJob = null;
    if (p.finished || p.status === "parked") { this.fc = null; this.escSoon = Infinity; }
    if (p.finished) { el.textContent = ""; cls(""); return; }
    if (p.status === "parked") {
      if (p.prewarm) {
        // averaged over 10 s of sim time: the first seconds are dominated by
        // the ESC passing heat to its own heat sink, not by cooling to the air
        const esc = p.temps[1], last = this.lastPad;
        if (!last) { if (p.t >= 10) this.lastPad = { esc, t: p.t }; }
        else if (p.t - last.t >= 10) { this.padRate = ((esc - last.esc) / (p.t - last.t)) * 60; this.lastPad = { esc, t: p.t }; }
        const rate = this.padRate ?? null;
        el.innerHTML = rate === null ? "Motors off: the ESCs cool slowly on the pad." : `Motors off: ESCs cooling <b>${Math.abs(rate).toFixed(1)} °C/min</b> on the pad.`;
        cls("info");
      } else { el.textContent = ""; cls(""); }
      return;
    }
    this.lastPad = null; this.padRate = null;
    // the water level's drone runs its forecast a slice a frame (pumpForecast;
    // the last one stays shown until the new one is done)
    if (p.forecastSteps) { this.fcJob = p.forecastSteps(); this.pumpForecast(p); return; }
    this.showForecast(p, timeToLimit(p));
  }

  // The hybrid drone's forecast (hybridDrone.js forecastSteps): at most
  // FORECAST_SLICE model steps a frame. A step in water costs ~0.07 ms (the
  // sea-water rates), so the frame pays at most ~2 ms, never the whole run.
  pumpForecast(p) {
    if (!this.fcJob) return;
    for (let i = 0; i < FORECAST_SLICE; i++) {
      const r = this.fcJob.next();
      if (r.done) { this.fcJob = null; this.showForecast(p, r.value); return; }
    }
  }

  showForecast(p, f) {
    const el = this.forecastEl;
    const cls = (c) => { el.className = `forecast ${c}`; };
    this.fc = f;   // read by the action prompt
    // the ESCs' own forecast, for the fan coaching (coach.js), only when it can matter:
    // ESCs within 12 °C of their limit and the fans idle (another part may be sooner)
    const escM = p.margins().find((x) => x.label === "ESC");
    this.escSoon = escM && escM.margin < 12 && (p.lastRates?.fan_speed ?? 0) < 0.05 ? (f?.component === "ESC" ? f.seconds : timeToLimit(p, { only: "ESC" })?.seconds ?? Infinity) : Infinity;
    if (!f || f.seconds > 600) { el.textContent = ""; cls(""); return; }
    el.innerHTML = f.seconds === 0 ? `<b>${f.component}</b> at its limit` : `At this power, the <b>${f.component}</b> reaches ${f.limit} °C in <b>${fmtClock(f.seconds)}</b>`;
    cls(f.seconds < 60 ? "danger" : f.seconds < 180 ? "warn" : "info");
  }

  // An emergency banner: it flashes at the top centre for `seconds` of
  // flight time, then shrinks into `target()` (the control it is about),
  // which keeps the state as a small tag, so nothing stays over the view.
  alert(title, detail, { seconds = 3, target = null } = {}) {
    this.alertEl?.remove();
    const a = el("div", "hud-alert", `<div class="t">${title}</div><div class="d">${detail}</div>`);
    a.setAttribute("role", "alert");
    this.root.append(a);
    this.alertEl = a;
    this.alertEnd = this.session.time + seconds;
    this.alertTarget = target;
  }

  updateAlert() {
    const a = this.alertEl;
    if (!a) return;
    const t = this.session.time;
    if (a.classList.contains("out")) { if (t >= this.alertEnd + 0.5) { a.remove(); this.alertEl = null; } return; }
    if (t < this.alertEnd) return;
    const target = this.alertTarget?.();
    if (target) {
      const r = a.getBoundingClientRect(), q = target.getBoundingClientRect();
      a.style.setProperty("--dx", `${q.left + q.width / 2 - (r.left + r.width / 2)}px`);
      a.style.setProperty("--dy", `${q.top + q.height / 2 - (r.top + r.height / 2)}px`);
      target.classList.remove("landed"); void target.offsetWidth; target.classList.add("landed");
    }
    a.classList.add("out");
  }

  // Pair current motion with live heat. The flow comparison uses
  // still air at the same thrust, as in the rotor power model.
  updateCause(p) {
    const r = p.lastRates, f = p.flight;
    let phase = null;
    if (r && f.airborne && r.throttle > 0.05 && !this.dive && !p.finished) {
      const { x, y, z } = f.vel;
      const forward = -x * Math.sin(f.yaw) - z * Math.cos(f.yaw);
      phase = y > 0.6 ? "Climbing" : y < -0.6 ? "Descending" : forward >= 3 ? "Flying forward"
        : forward <= -3 ? "Flying backward" : Math.hypot(x, z) >= 3 ? "Flying sideways" : "Hovering";
    }
    const c = this.cause;
    if (phase !== c.cand) { c.cand = phase; c.since = p.t; }
    if (!phase || !c.phase || p.t - c.since >= 0.5) c.phase = phase;

    const pct = Math.round((f.powerRatio - 1) * 100);
    const compare = !f.belowData && r?.throttle > 0.5 && Math.abs(pct) >= 5;
    const html = c.phase
      ? `<b class="dc-ph">${c.phase}</b><span class="dc-h"><b>${Math.round(r.motor_heat_W)} W</b> heat per motor</span>${compare ? `<span class="dc-ref">${pct > 0 ? "+" : "−"}${Math.abs(pct)}% rotor power vs still air at the same thrust</span>` : ""}`
      : "";
    if (html !== c.html) {
      c.html = html;
      this.causeEl.innerHTML = html;
    }
    return c.phase !== null;
  }

  // The fan control (status bar, Engineer strip, keys 1-4). With broken
  // fans or an empty cooling charge it is greyed out and does nothing.
  setFans(strategy) {
    const p = this.session.player;
    if (p.finished) return;
    if (this.dive?.sealed) { this.toast("No fans: the drone is sealed", "", "", 2); return; }
    if (p.fanHealth() === 0) { this.toast(p.chargeEmpty ? "The cooling charge is empty" : "The fans are broken", "The fans can't run for the rest of this flight.", "warn", 2.5); return; }
    p.setStrategy(strategy);
    // the control shows the new setting; while a prompt is up (it names the fan key), a toast would only stack on it
    if (this.act.hidden) this.toast(`Fans: ${STRATEGY_INFO[strategy].short}`, "", "", 1.6);
  }
  get fanControl() { return this.engineer ? this.fanCell : this.sb.fans; }
  get chargeControl() { return this.engineer ? this.coolCell : this.sb.charge; }

  // One short instruction when the player can do something about the
  // heat: the closest part is within 8 °C of its limit (where the heat
  // beep starts) and either the fans are off or can't run, or the forecast
  // says it reaches the limit within 4 minutes at this power; always
  // under 4 °C. Also when Max is draining a small cooling charge.
  // It always says whether the fans can help: they blow through the ESC
  // heat sinks only (thermal.js), so for hot motors or a hot battery the
  // only cure is less power.
  actionFor(p, part) {
    const keys = (...ks) => ks.map(([k, n]) => `<kbd>${k}</kbd>${n}`).join(" ");
    // the sealed refit (the water level) has no fans to switch on
    if (part === "ESC" && this.dive?.sealed) return { head: "ESCs hot", act: p.mode === "air" ? "Get into the sea: it cools the sinks" : "Ease off: less current", why: "Sealed, no fans: in air only natural convection cools the sinks", always: true };
    if (part === "Motor" && this.dive && p.mode !== "air") return { head: "Motors hot", act: "Release ↑ to reduce current", why: "Copper heat grows with current² · the potting holds it in", always: true };
    if (part === "Motor" && this.dive) return { head: "Motors hot", act: "Dive: the sea cools them", why: "Sealed, no fans: in 42 °C air the motors only heat up", always: true };
    if (part === "ESC") {
      const fan = p.lastRates?.fan_speed ?? 0, charge = p.coolingCharge !== null;
      if (p.fanHealth() === 0) return { head: "ESCs hot", act: "Fly level once clear of the roof", why: p.chargeEmpty ? "No charge left for the fans: only less power cools the ESCs" : "Fans failed: only less power cools the ESCs", always: true };
      // on a cooling charge, Auto: Max drains it at least 8x faster
      if (fan < 0.3) return charge
        ? { head: "ESCs hot", act: `Fans help: ${keys(["2", "Auto"])}`, why: "Max drains the charge at least 8× faster than Auto", always: true }
        : { head: "ESCs hot", act: `Fans help: ${keys(["3", "Max"])}`, why: `Fans cool the ESCs · Max costs ${this.fanModes.Continuous.cost}`, always: true };
      // fans already running: past about a third of full speed the sink
      // barely sheds more (heatsinkCooling, baseline sink at 75 °C in 35 °C
      // air: 2.4 W fans off, 5.3 W at 30 %, 5.7 W at 100 %), so faster fans
      // are no answer: less power is
      return { head: "ESCs hot", act: "Fly level once clear of the roof", why: "Fans are on · hovering and climbing need the most power, so the most heat" };
    }
    if (part === "Motor") {
      // speeds through the AIR (flight.js F8): a tailwind's ground speed is no boost
      const v = p.flight.vel, w = windAt(p), hs = w ? w.air : Math.hypot(v.x, v.z), gs = Math.hypot(v.x, v.z);
      const into = w && w.along < -2 && gs > 3;
      const act = hs > 16.4 ? (into ? "Ease off the boost: don't fight the wind" : "Ease off the boost") : v.y > 0.5 ? "Stop climbing" : gs < 4 ? "Keep moving: don't hover" : this.session.mission.boost ? "Ease off: no boost, no climbs" : "Cruise level";
      return { head: "Motors hot", act, why: "Fans can't cool motors · only less power does" };
    }
    return { head: "Battery hot", act: "Ease off the power", why: "Fans can't cool the battery · less current, less I²R heat" };
  }

  updateAct(p, hot) {
    const margin = hot.lim - hot.t, part = hot.c.label;
    const live = !this.session.mission.free && !p.finished && p.status !== "parked";
    const fan = p.lastRates?.fan_speed ?? 0;
    const chargeLow = p.coolingCharge !== null && !p.chargeEmpty && fan > 0.6 && p.chargeLeftWh / p.coolingCharge < 0.35;
    let msg = null, soft = false, level = "warn", tmp = `${Math.round(hot.t)}° of ${hot.lim}°`;
    const res = p.P.battery.minimum_soc, left = p.soc - res;
    if (live && this.session.mission.endurance && left < 0.06 && margin >= 4) {
      msg = { head: "Battery low", act: "Fly straight to the pad and land", why: "Landed, the motors use nothing. Hovering and climbing drain it fastest." };
      // energy, not heat: its own colour (red and orange mean temperature)
      level = left < 0.03 ? "energy crit" : "energy";
      tmp = `${Math.max(0, left * 100).toFixed(1)} % above the reserve`;
    } else if (live && chargeLow && (part === "ESC" || margin >= 4)) {
      msg = { head: "Charge low", act: "Switch to Auto <kbd>2</kbd>", why: "Max drains it at least 8× faster, for little extra cooling." };
      level = "energy";
      tmp = `${(p.chargeLeftWh * 1000).toFixed(1)} mWh left`;
    } else if (live && margin < 8) {
      const m = this.actionFor(p, part);
      const soon = this.fc && this.fc.component === part && this.fc.seconds < 240;
      if (margin < 4 || m.always || soon) { msg = m; soft = margin >= 4 && !m.always; }
      if (margin < 4) level = "danger";
    }
    // Fans and wind coaching (coach.js), below the heat warnings above.
    // A "warn" line shows while it holds; a "tip" shows for 4.5 s when it
    // starts, and the same tip again only after it has been off for 8 s
    // and 30 s have passed (so a gusty leg doesn't flash it on and off).
    let hold = 2000;
    if (live && p.flight.airborne && this.flownAt === null) this.flownAt = p.t;
    // A heat line that isn't urgent (4 °C or more under the limit, fans
    // already on) gives way to the wind tips alone (the intro, the headwind
    // line), each for its 4.5 s: on San
    // Francisco the ESCs are handed over within 8 °C of their limit, and that
    // reminder could otherwise fill the whole first 30 s aloft.
    // the water level: its own coaching (coach.js diveCoach) before the heat lines
    const dc = live && this.dive ? this.dive.coach() : null;
    if (dc && (!msg || soft || dc.level === "warn")) {
      const tip = dc.level === "tip" ? (this.tips[dc.id] ??= { on: false, shown: -Infinity, off: -Infinity }) : null;
      if (!tip) { msg = dc; level = "warn"; tmp = dc.tmp; }
      else if (!tip.on && p.t - tip.shown >= 30) { msg = dc; level = "tip"; tmp = dc.tmp; tip.shown = p.t; hold = 4500; }
      for (const [id, t] of Object.entries(this.tips)) { const on = dc.id === id; if (t.on && !on) t.off = p.t; t.on = on; }
    } else if (this.dive) for (const t of Object.values(this.tips)) { if (t.on) t.off = p.t; t.on = false; }
    if (live && !this.dive && (!msg || soft)) {
      const esc = p.margins().find((x) => x.label === "ESC");
      const c = coach({
        wind: windAt(p), escMargin: esc ? esc.margin : Infinity,
        escSoon: this.escSoon ?? Infinity,
        fan, fansWork: p.fanHealth() > 0, strategy: p.strategy,
        charge: p.coolingCharge !== null && !p.chargeEmpty,
        // the wind intro: once, in the first 30 s aloft (a heat warning can come first)
        firstFlight: this.flownAt !== null && p.t - this.flownAt < 30,
      });
      if (!msg || WIND_TIPS.has(c?.id)) {
        const heat = msg; msg = null;
        const tip = c && c.level === "tip" ? (this.tips[c.id] ??= { on: false, shown: -Infinity, off: -Infinity }) : null;
        if (c && !tip) { msg = c; level = c.level; tmp = esc && c.id === "esc-heating" ? `${Math.round(esc.value)}° of ${esc.limitValue}°` : c.tmp; }
        else if (tip && !tip.on && p.t - tip.off >= 8 && p.t - tip.shown >= 30) { msg = c; level = "tip"; tmp = c.tmp; tip.shown = p.t; hold = 4500; }
        for (const [id, t] of Object.entries(this.tips)) { const on = c?.id === id; if (t.on && !on) t.off = p.t; t.on = on; }
        // a wind tip shown: the heat line comes back when its 4.5 s are up
        if (heat && !msg && !(WIND_TIPS.has(this.actMsg?.id) && this.now < this.actUntil)) msg = heat;
      }
    }
    if (p.chargeEmpty && this.actMsg?.head === "Charge low") this.actMsg = null;
    // once shown, it stays at least 2 s, so it doesn't flicker on and off
    if (msg) { this.actMsg = msg; this.actLevel = level; this.actTmp = tmp; this.actUntil = this.now + hold; }
    const show = live && this.actMsg && this.now < (this.actUntil ?? 0);
    this.act.hidden = !show;
    if (!show) { this.actKey = null; return; }
    const { head, act, why } = this.actMsg;
    const key = `${head}|${act}|${why}|${this.actLevel}`;
    if (key !== this.actKey) {
      this.actKey = key;
      this.act.className = `panel hud-act ${this.actLevel}${this.actMsg?.heat ? " heat" : ""}`;
      this.act.innerHTML = `<div class="a"><b>${head}</b><span>${act}</span></div><div class="w"><span class="tmp"></span> · ${why}</div>`;
    }
    this.act.querySelector(".tmp").textContent = msg ? tmp : this.actTmp;
  }

  // A protection tripped: red flash and the reason, held until the
  // results. A battery cut also takes the power: the HUD lights go out.
  cutout(f) {
    const power = f.component === "Battery";
    const title = cutoutTitle(f);
    const detail = f.kind === "battery" ? `Charge down to the ${Math.round(f.limit * 100)} % reserve: the power is cut.`
      : power ? `${f.limit} °C: the battery management cut the power.` : `${f.limit} °C: the motors stopped.`;
    this.alertEl?.remove(); this.alertEl = null;
    this.act.hidden = true;
    this.forecastEl.textContent = ""; this.forecastEl.className = "forecast";
    const c = el("div", `hud-cutout${power ? " dark" : ""}`, `<div class="flash"></div><div class="card"><div class="t">${title}</div><div class="d">${detail}</div><div class="d2"></div></div>`);
    c.setAttribute("role", "alert");
    this.root.append(c);
    this.cutEl = c;
    this.root.classList.add("cut");
    if (power) this.root.classList.add("lights-out");
  }

  toast(title, detail = "", kind = "", seconds = 6) {
    const t = el("div", `panel toast ${kind}`, `<div class="t">${title}</div>${detail ? `<div class="d">${detail}</div>` : ""}`);
    this.toasts.prepend(t);
    this.toastList.push({ node: t, until: (this.now ?? performance.now()) + seconds * 1000 });
    while (this.toasts.children.length > 3) this.toasts.lastChild.remove();
  }

  handleEvent(e) {
    const s = this.session;
    switch (e.type) {
      case "gate": this.toast(`Gate ${e.index + 1} of ${s.world.gates.length}`, "", "", 2.5); this.popup("Gate ✓", "air"); break;
      case "split": {
        const txt = e.leader === null ? `Gate ${e.index + 1}: leading` : `Gate ${e.index + 1}: +${e.gap.toFixed(1)} s behind ${e.leader}`;
        this.splitLine.textContent = txt;
        this.splitLine.className = `split-line ${e.leader === null ? "good" : e.gap < 3 ? "close" : "bad"}`;
        this.splitUntil = (this.now ?? performance.now()) + 4500;
        break;
      }
      case "fan-failure":
        this.alert("Cooling fans failed", "Only natural convection cools the ESCs now. Climb just enough to clear the roof, then fly level.", { target: () => this.fanControl });
        break;
      case "charge-empty":
        this.alert("Cooling charge empty", "The fans have stopped for the rest of the flight.", { target: () => this.chargeControl });
        break;
      case "bump": {
        // a hard water entry is its own card (the splash, below): no second one
        if (e.what === "water") break;
        const [title, detail] = bumpCard(e);
        this.popup("−25", "bad"); this.toast(title, detail, "warn", 3);
        break;
      }
      case "gate-missed":
        this.toast(`Missed gate ${e.index + 1}`, `You passed ${e.above ? "over" : e.below ? "under" : "beside"} it. Turn around and fly through it from the front: follow the marker.`, "warn", 6);
        break;
      case "quiz":
        this.popup(e.correct ? "+150 quiz" : "Wrong ring", e.correct ? "ok" : "bad");
        if (e.correct) this.toast(`Correct: ${e.chosen}`, e.question.explain, "good", 9);
        else this.toast(`You flew through ${e.chosen}. The answer is ${e.answerLabel}.`, e.question.explain, "bad", 11);
        break;
      case "pickup":
      case "dropoff": {
        // the drop-off that ends a gate course is the delivery itself: the
        // "Package delivered" toast and the results say it
        if (e.type === "dropoff" && e.last) break;
        const b = e.before, a = e.after;
        // in a race only the popup says it: the toast row would run into the
        // race-position box, and nobody reads a toast mid-race
        const race = s.racers.length > 1;
        const title = e.type === "pickup" ? `Picked up: ${e.order.item} (+${e.order.mass} kg)` : `Delivered to ${e.stop.name}${e.log.onTime && e.order.promise != null ? ", on time" : ""}`;
        const detail = `Mass ${b.mass.toFixed(1)} → ${a.mass.toFixed(1)} kg. Hover throttle ${Math.round(b.throttle * 100)} → ${Math.round(a.throttle * 100)} %, heat per motor ${b.motorHeat.toFixed(0)} → ${a.motorHeat.toFixed(0)} W.`;
        if (!race) this.toast(title, detail, e.type === "dropoff" ? "good" : "", 8);
        if (e.type === "dropoff") this.popup(e.log.onTime ? "+300  +150 on time" : "+300", "ok");
        else this.popup(`+${e.order.mass} kg aboard`, "gold");
        break;
      }
      case "lab": this.showLabEffect(e); break;
      case "rival-failed": this.toast(`${e.name}: ${e.failure.kind === "battery" ? "battery cut-off" : `${e.failure.component.toLowerCase()} thermal cut-out`}`, e.failure.kind === "battery" ? "Its battery reached the reserve and the power was cut." : `Its ${e.failure.component.toLowerCase()} reached ${e.failure.limit} °C and the protection stopped the motors.`, "warn", 5); break;
      case "rival-delivered": this.toast(`${e.name} delivered in ${fmtClock(e.time)}`, "", "", 4); break;
      case "player-delivered": this.toast(this.dive ? "Landed on the boat" : s.tasks && !s.endsAtDrop ? "Back at the hub" : "Package delivered", "", "good", 4); break;
      // the water level (sim/session.js stepDive, sim/hybridDrone.js)
      case "splash": if (e.hard) { this.popup("−25", "bad"); this.toast(`Hard entry: ${Math.round(e.g)} g`, "Come down slower: under 2 m/s.", "warn", 4); } break;
      case "pod-delivered": this.toast("Rescue pod handed over", `Net buoyancy now ${(e.after >= 0 ? "+" : "−")}${Math.abs(e.after).toFixed(1)} N: the pod floated (it displaced more sea than it weighed), so without it the drone is heavier in the water.`, "good", 6); break;
      case "diver-safe": this.toast("The diver has gas, a light and a line", "Back into the pool, out by the sea door, then land on the boat.", "good", 6); break;
      case "player-failed": this.cutout(e.failure); break;
      case "player-crashed": if (this.cutEl && e.crash.height > 0.5) this.cutEl.querySelector(".d2").textContent = `It fell ${Math.round(e.crash.height)} m.`; break;
      default: break;
    }
  }

  // ------------------------------------------------------------ per frame
  update(project, now = performance.now()) {
    this.now = now;
    const s = this.session;
    const p = s.player;
    const P = p.P;
    this.clock.textContent = fmtClock(p.t);

    // Standings
    const rows = s.racers.map((r) => {
      const d = r.drone;
      let state = `gate ${Math.min(r.nextGate, s.world.gates.length)}/${s.world.gates.length}`;
      let cls = "";
      if (d.status === "delivered") { state = `delivered ${fmtClock(r.finishTime)}`; cls = "good"; }
      else if (d.status === "overheated") { state = `${d.failure.component.toLowerCase()} cut-out`; cls = "bad"; }
      else if (d.status === "battery-reserve") { state = "battery cut-off"; cls = "bad"; }
      else if (s.tasks && s.objective(r).kind === "stop") state = r.taskIndex === 0 ? "pickup" : "drop-off";
      else if (r.nextGate >= s.world.gates.length) state = "landing";
      return `<div class="row"><span class="dot" style="background:${hex(r.color)}"></span><span>${d.name}</span><span class="state ${cls}">${state}</span></div>`;
    });
    this.standings.innerHTML = s.racers.length > 1 ? rows.join("") : "";
    if (s.racers.length > 1) {
      const place = s.standings().indexOf(s.playerRacer) + 1;
      this.placeBadge.innerHTML = `${place}<sup>${["st", "nd", "rd"][place - 1] ?? "th"}</sup><small>/${s.racers.length}</small>`;
      this.placeBadge.className = `place-badge p${place}`;
      if (this.racePos && now - this.racePosAt > 100) { this.racePosAt = now; this.renderRacePos(); }
    }
    this.splitLine.hidden = now > this.splitUntil;

    // Objective and marker target
    const g = s.nextGate;
    const pos = p.flight.pos;
    let target = null;
    // A quiz gate's question card shows only as the gate draws near
    // (ui/quizCue.js); until then the objective says one is coming.
    // (only while the gate is the objective: not on the way to a pickup)
    // While the winch works at a pad (you are stopped), the next leg's
    // question already shows: a short leg (LA's burger stand to USC is
    // about 80 m) would otherwise leave no time to read it.
    const winching = !s.mission.free && s.hold > 0 && !!s.currentTask;
    const q = s.mission.free || (s.objective && s.objective().kind !== "gate" && !winching) ? null : s.currentQuestion;
    let quizOn = false;
    if (q && g && g.quiz !== undefined) {
      const dx = g.center.x - pos.x, dz = g.center.z - pos.z, d = Math.hypot(dx, dz) || 1e-6;
      // closing speed, or most of the ground speed while still turning onto
      // the gate's street (it will be closing at that speed a moment later)
      const closing = Math.max((p.flight.vel.x * dx + p.flight.vel.z * dz) / d, 0.75 * Math.hypot(p.flight.vel.x, p.flight.vel.z));
      if (this.quizGate !== g.index) { this.quizGate = g.index; this.quizShown = false; this.quizLead = quizLead(q); }
      quizOn = this.quizShown = (winching && d <= QUIZ_CUE.maxDist) || quizCardOn({ dist: d, closing, lead: this.quizLead, shown: this.quizShown });
    } else { this.quizGate = null; this.quizShown = false; }
    const diveObj = this.dive ? this.dive.objective(pos) : null;
    if (!diveObj) this.objHtml = null;
    if (diveObj) {
      if (this.objHtml !== diveObj.html) { this.objHtml = diveObj.html; this.objBody.innerHTML = diveObj.html; }
      target = diveObj.target;
    } else if (s.mission.free) {
      this.objBody.innerHTML =`<div class="big">Free flight</div><div class="small">${fx(p.ambient, 0)} °C air, ${p.payload.toFixed(1)} kg payload, ${p.strategy === "Manual" ? `fans ${Math.round(p.control.speed * 100)} %` : `fans ${fanName(p.strategy)}`}</div>`;
    } else if (s.currentTask || (s.tasks && !g && !s.endsAtDrop)) {
      // the pickup and drop-off panel, the same on every level
      const task = s.currentTask;
      const done = s.orderLog.length < 2 ? "" : s.orderLog.map((o) => `<span class="${o.dropT !== null ? "ok" : o.pickupT !== null ? "busy" : ""}">${o.item}</span>`).join("");
      if (task) {
        const st = task.stop;
        const d = Math.hypot(st.x - pos.x, st.z - pos.z);
        const hold = Math.min(1, s.hold / s.mission.delivery.hold);
        const verb = task.kind === "pickup" ? "Pick up at" : "Deliver to";
        const left = task.kind === "dropoff" && task.order.promise != null && s.orderLog.find((o) => o.id === task.order.id).pickupT !== null
          ? Math.max(0, task.order.promise - (s.time - s.orderLog.find((o) => o.id === task.order.id).pickupT)) : null;
        this.objBody.innerHTML =`<div class="big">${verb} ${st.name}</div>
          <div class="small">${task.order.item}, ${task.order.mass} kg · ${Math.round(d)} m · ${st.roof > 0.5 ? `roof ${Math.round(st.roof)} m` : "on the ground"}${left !== null ? ` · <b class="${left < 10 ? "late" : ""}">${Math.ceil(left)} s</b> to deliver on time` : ""}</div>
          <div class="hold"><i style="width:${hold * 100}%"></i></div>
          <div class="small">${hold > 0 ? "Winch working: hold steady…" : `Hover low over the pad (under ${s.mission.delivery.zone.maxHeight} m above it) or land on it.`}</div>
          ${done ? `<div class="orders">${done}</div>` : ""}`;
        target = { x: st.x, y: st.roof + 3, z: st.z };
      } else {
        const f = s.world.finish;
        this.objBody.innerHTML =`<div class="big">Return to the hub</div><div class="small">Land on the D pad, ${Math.round(Math.hypot(f.x - pos.x, f.z - pos.z))} m</div><div class="orders">${done}</div>`;
        target = { x: f.x, y: f.roof + 2, z: f.z };
      }
    } else if (g) {
      const d = Math.hypot(g.center.x - pos.x, g.center.z - pos.z);
      const dy = g.center.y - pos.y;
      const vert = Math.abs(dy) < 3 ? "level" : dy > 0 ? `climb ${Math.round(dy)} m` : `descend ${Math.round(-dy)} m`;
      const lapGates = s.mission.laps ? s.world.gates.length / s.mission.laps : 0;
      const gateText = s.mission.laps ? `Lap ${Math.floor(g.index / lapGates) + 1} of ${s.mission.laps} · gate ${(g.index % lapGates) + 1} of ${lapGates}` : `${g.quiz !== undefined ? "Quiz gate" : "Gate"} ${g.index + 1} of ${s.world.gates.length}`;
      // "ahead" only when it is (beside or behind, the turn cue says where)
      const ahead = Math.abs(bearing(p.flight.yaw, pos, g.center)) < 0.6 ? " ahead" : "";
      // on a delivery level, what you carry and where it goes after the gates
      const cargo = s.carrying, to = s.tasks?.[s.taskIndex]?.stop;
      const carry = cargo && to ? `<div class="small carry">Carrying ${cargo.mass} kg to ${to.name}</div>` : "";
      this.objBody.innerHTML =`<div class="big">${gateText}</div><div class="small">${Math.round(d)} m${ahead}, ${vert}</div>${carry}${q ? (quizOn ? `<div class="small quiz-tip">Fly through the ring with your answer</div>` : `<div class="small quiz-tip soon"><span class="qmark">?</span>Question coming up</div>`) : ""}`;
      target = g.center;
    } else {
      const f = s.world.finish;
      const d = Math.hypot(f.x - pos.x, f.z - pos.z);
      this.objBody.innerHTML =`<div class="big">Land on the H pad</div><div class="small">Hospital roof, ${Math.round(d)} m</div>`;
      target = { x: f.x, y: f.roof + 2, z: f.z };
    }

    this.lastTarget = target;
    // quiz gate in view: the three equal ring markers replace the single one
    let quizMarked = false;
    if (g && g.quiz !== undefined && !s.mission.free && !s.currentTask && project(g.center).onScreen) {
      quizMarked = true;
      g.rings.forEach((ring, i) => { const pr = project(ring); const m = this.quizMarks[i]; m.hidden = !pr.onScreen; m.style.left = `${pr.x}px`; m.style.top = `${pr.y}px`; });
    }
    if (!quizMarked) for (const m of this.quizMarks) m.hidden = true;
    let edgeShown = false;
    if (quizMarked) this.marker.hidden = true;
    else if (target) {
      const pr = project(target);
      const dist = Math.hypot(target.x - pos.x, target.y - pos.y, target.z - pos.z);
      // in view: the ring marker on the target; out of view: the edge arrow
      this.marker.hidden = !pr.onScreen;
      if (pr.onScreen) {
        this.markerDist.textContent = `${Math.round(dist)} m`;
        this.marker.style.left = `${pr.x}px`; this.marker.style.top = `${pr.y}px`;
      } else edgeShown = this.placeEdge(pr, bearing(p.flight.yaw, pos, target), dist, target);
    } else this.marker.hidden = true;
    if (!edgeShown) this.edge.hidden = true;

    // Turn cue (objective panel): which way to turn for the objective,
    // relative to the nose; it appears the moment a gate is passed and
    // the next one lies to the side or behind.
    // (none when the objective is above or below: straight up a shaft the heading does not matter)
    const steep = target && Math.abs((target.y ?? pos.y) - pos.y) > 2 * Math.hypot(target.x - pos.x, target.z - pos.z);
    const cue = target && !steep && !p.finished && !s.mission.free ? turnCue(bearing(p.flight.yaw, pos, target), this.turn) : null;
    if (cue !== this.turn) {
      this.turn = cue;
      this.turnEl.className = cue ? `turn-cue on ${cue}` : "turn-cue";
      this.turnText.textContent = cue ? { right: "Turn right", left: "Turn left", around: "Turn around" }[cue] : "";
      if (cue) { this.turnEl.classList.remove("pop"); void this.turnEl.offsetWidth; this.turnEl.classList.add("pop"); }
    }
    if (cue) this.turnSvg.style.transform = `rotate(${Math.round((bearing(p.flight.yaw, pos, target) * 180) / Math.PI)}deg)`;
    if (this.turnEl.parentElement !== this.obj) this.obj.append(this.turnEl);

    // Drone diagram
    const fanDead = p.fanHealthAt(p.t) < 1, empty = p.chargeEmpty;
    // (the water level: no fans on the sealed refit, and the parts sit in air or in the sea)
    const { hot: tight } = this.dia.update({
      temps: p.temps, ambient: p.ambient, fan: { speed: p.lastRates?.fan_speed ?? 0, dead: fanDead, empty, none: !!this.dive?.sealed },
      env: this.dive ? (p.mode === "air" ? (p.inCave ? { label: "Cave air", t: p.sea.sea_temp } : null) : { label: p.medium === "water" ? "Sea" : "Sea (sinks)", t: p.sea.sea_temp }) : null,
    });
    const showsHeat = this.updateCause(p) && !this.root.classList.contains("simple");
    // Heat vignette: grows as the tightest part nears its limit, pulses under 3 °C
    const heat = Math.max(0, Math.min(1, (10 - tight.margin) / 10));
    this.vignette.style.opacity = String(heat);
    this.vignette.classList.toggle("critical", tight.margin < 3);
    // (a sliced forecast still running is finished first: restarting it every
    // second would never finish one on a slow machine)
    if (now >= this.nextForecast && (!this.fcJob || p.finished)) { this.nextForecast = now + 1000; this.updateForecast(p); }
    else this.pumpForecast(p);

    // Strip
    const r = p.lastRates;
    const thr = r ? r.throttle : 0;
    this.vThrottle.innerHTML = `${Math.round(thr * 100)}<small>%</small>`;
    this.mThrottle.firstChild.style.width = `${thr * 100}%`;
    const ratio = p.flight.powerRatio ?? 1;
    let note = "";
    if (thr > 0 && thr <= 0.5 + 1e-9 && (ratio < 1 || p.flight.belowData)) note = "below test range";
    else if (!showsHeat && ratio > 1.02) note = `climb: +${Math.round((ratio - 1) * 100)}\u00a0% power`;
    else if (!showsHeat && ratio < 0.98) note = `cruise: −${Math.round((1 - ratio) * 100)}\u00a0% power`;
    else if (p.flight.saturated && thr > 0.99) note = "at full power";
    this.nThrottle.textContent = thr > 0 ? note : "";
    this.nThrottle.style.color = ratio > 1.02 || thr > 0.99 ? "var(--warn)" : "var(--air)";
    this.vPower.innerHTML = `${r ? Math.round(r.terminal_power_W) : 0}<small>W</small>`;
    // fans that can't run: broken (fanDead) or out of charge (empty): see the diagram above
    const fanPct = Math.round((r ? r.fan_speed : 0) * 100);
    this.vFan.innerHTML = `${fanPct}<small>% ${fanDead ? "FAILED" : empty ? "NO CHARGE" : fanName(p.strategy)}</small>`;
    this.fanCell.classList.toggle("failed", fanDead || empty);
    this.vFan.title = fanDead ? `The fans are broken: ${Math.round(p.fanHealthAt(p.t) * 100)} % of their speed is available, whatever the strategy asks for.` : empty ? "The cooling charge is empty: the fans have stopped." : "";
    for (const k of this.fanKeys.children) { k.classList.toggle("on", !fanDead && !empty && k.dataset.s === p.strategy); k.disabled = fanDead || empty; }
    // what the chosen setting does, in a few words (both views)
    const mode = this.fanModes[p.strategy];
    const what = fanDead ? "Failed: only less power cools the ESCs now" : empty ? "No charge left: the fans have stopped"
      : mode ? `${mode.what} · ${mode.cost}` : `By hand: ${Math.round(p.control.speed * 100)} %`;
    if (what !== this.lastWhat) { this.lastWhat = what; this.fanWhat.textContent = what; this.sb.fwhat.textContent = what; }
    // cooling charge: what is left, in both views
    if (p.coolingCharge !== null) {
      const left = p.chargeLeftWh * 1000, frac = p.chargeLeftWh / p.coolingCharge;
      const txt = empty ? "Empty" : `${left < 9.95 ? left.toFixed(1) : Math.round(left)} mWh left`;
      const col = frac < 0.35 ? "var(--energy)" : "var(--air)";
      this.vCool.innerHTML = empty ? "Empty" : `${left < 9.95 ? left.toFixed(1) : Math.round(left)}<small>mWh left</small>`;
      this.coolCell.classList.toggle("failed", empty);
      Object.assign(this.mCool.firstChild.style, { width: `${frac * 100}%`, background: col });
      this.sb.cval.textContent = txt;
      Object.assign(this.sb.cbar.style, { width: `${frac * 100}%`, background: col });
      this.sb.charge.classList.toggle("empty", empty);
      this.sb.charge.classList.toggle("low", !empty && frac < 0.35);
    }
    // status bar (simple view)
    {
      const sb = this.sb;
      const hot = COMPONENTS.filter((c) => c.limit(P) !== null).map((c) => ({ c, t: p.temps[c.index], lim: c.limit(P) })).sort((a, b) => (a.lim - a.t) - (b.lim - b.t))[0];
      const margin = hot.lim - hot.t;
      const frac = Math.max(0, Math.min(1, (hot.t - p.ambient) / Math.max(1, hot.lim - p.ambient)));
      sb.part.textContent = hot.c.label === "ESC" ? "ESCs" : hot.c.label === "Motor" ? "Motors" : hot.c.label;
      sb.temp.textContent = `${Math.round(hot.t)}° / ${hot.lim}°`;
      sb.bar.style.width = `${frac * 100}%`;
      this.status.classList.toggle("warm", margin < 10 && margin >= 5);
      this.status.classList.toggle("hot", margin < 5);
      sb.fore.innerHTML = this.forecastEl.className.includes("warn") || this.forecastEl.className.includes("danger") ? this.forecastEl.innerHTML.replace("At this power, the", "") : "";
      sb.fans.classList.toggle("dead", fanDead);
      sb.fans.classList.toggle("empty", empty);
      sb.fans.querySelectorAll("[data-s]").forEach((b) => { b.setAttribute("aria-checked", String(!fanDead && !empty && b.dataset.s === p.strategy)); b.disabled = fanDead || empty; });
      sb.batt.textContent = `${Math.round(p.soc * 100)}%`;
      sb.batt.classList.toggle("low", p.soc < 0.3);
      if (s.mission.endurance) {
        // flying time to the reserve at the power drawn now (smoothed over ~2 s)
        const pw = r && !p.finished && p.flight.airborne ? r.chemical_power_W : 0;
        const dtSim = Math.max(0, p.t - (this.battT ?? p.t)); this.battT = p.t;
        this.battPower = this.battPower === null ? pw : this.battPower + (pw - this.battPower) * Math.min(1, dtSim / 2);
        const above = p.soc - P.battery.minimum_soc;
        const secs = this.battPower > 20 ? (Math.max(0, above) * batteryEnergyJ(P.battery)) / this.battPower : null;
        sb.epct.textContent = `${Math.round(p.soc * 100)}%`;
        this.battLeft = p.finished ? "" : secs === null ? "motors off" : `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, "0")} left`;
        this.battAbove = above;
        sb.eleft.textContent = this.battLeft;
        const col = above < 0.03 ? "var(--danger)" : above < 0.08 ? "var(--warn)" : "var(--paper)";
        Object.assign(sb.ebar.style, { width: `${p.soc * 100}%`, background: col });
        sb.endur.classList.toggle("low", above < 0.08);
        sb.endur.classList.toggle("crit", above < 0.03);
      }
      const hs = Math.hypot(p.flight.vel.x, p.flight.vel.z);
      sb.speed.textContent = `${Math.round(hs)} m/s`;
      if (s.mission.boost) this.sbBoost.classList.toggle("on", hs > 16.4);
      sb.alt.textContent = `${Math.round(p.flight.pos.y)} m`;
      this.heatMargin = margin;
      this.updateAct(p, hot);
    }
    this.updateAlert();
    if (p.coolingCharge === null) {
      const mwh = p.coolingEnergyWh * 1000;
      this.vCool.innerHTML = `${mwh === 0 ? "0" : mwh < 10 ? mwh.toFixed(2) : mwh.toFixed(1)}<small>mWh</small>`;
    }
    const soc = p.soc;
    this.vBatt.innerHTML = `${Math.round(soc * 100)}<small>%</small>`;
    this.mBatt.firstChild.style.width = `${soc * 100}%`;
    this.mBatt.firstChild.style.background = soc < 0.3 ? "var(--danger)" : "var(--paper)";
    if (this.nBatt) {
      // same colours as the status bar meter: amber within 8 %, red within 3 % of the reserve
      const above = this.battAbove ?? 1;
      this.mBatt.firstChild.style.background = above < 0.03 ? "var(--danger)" : above < 0.08 ? "var(--warn)" : "var(--paper)";
      this.nBatt.textContent = this.battLeft ?? "";
      this.nBatt.style.color = above < 0.08 ? "var(--energy)" : "var(--air)";
    }
    this.vMass.innerHTML = `${aircraftMass(P).toFixed(1)}<small>kg</small>`;
    this.vMass.title = `${p.payload.toFixed(1)} kg of it is payload`;
    const ground = s.world.groundHeight(pos.x, pos.z, pos.y);
    this.vAlt.innerHTML = `${Math.round(pos.y)}<small>m</small>`;
    this.vAlt.title = `${Math.round(pos.y - ground)} m above the surface below`;
    this.vSpeed.innerHTML = `${Math.hypot(p.flight.vel.x, p.flight.vel.z).toFixed(1)}<small>m/s</small>`;
    // the water level writes its readouts over these (depth, current, ballast, mass)
    this.dive?.update();

    // while a question is up, the side panels and the radar step back so the answer rings stay readable
    this.root.classList.toggle("quiz-on", quizOn);
    // Quiz card (the decision of when it shows is made above, with the objective)
    if (quizOn) {
      if (this.lastQuizId !== q.id) {
        // the answers side by side, A left to C right, as the rings stand
        this.quiz.innerHTML = `<div class="concept">${q.concept}</div><div class="q">${q.prompt}</div>
          <ol>${q.options.map((o, i) => `<li><span class="chip ${"abc"[i]}">${"ABC"[i]}</span><span>${o}</span></li>`).join("")}</ol>`;
        this.lastQuizId = q.id;
      }
      // The rings must never sit under the card: when they reach it (in
      // the last second or so before the gate, once the choice is made)
      // it steps aside, and comes back only 40 px clear of them.
      // If they are behind it at the top (climbing toward a gate right after
      // take-off, the rings sit high on screen), it drops to the lower spot,
      // above the status bar, before giving up and stepping aside.
      const wasHidden = this.quiz.hidden;
      this.quiz.hidden = false;
      const box = this.quizRingBox(g, project), m = this.quizBlocked ? 40 : 16; // (a margin: the camera keeps turning after this frame)
      const hits = () => { const r = this.quiz.getBoundingClientRect(); return !!box && box.left < r.right + m && box.right > r.left - m && box.top < r.bottom + m && box.bottom > r.top - m; };
      this.quiz.classList.remove("low", "mini");
      if (hits()) { this.quiz.classList.add("low"); if (hits()) this.quiz.classList.remove("low"); }
      this.quizBlocked = hits();
      // flying through, it steps aside for the last second; lingering with the rings filling the
      // view (a slow drone hovering metres from them, for over a second) it does not vanish: it
      // shrinks to a strip along the top edge, the question and its answers still there
      if (!this.quizBlocked) this.quizBlockedAt = null;
      else this.quizBlockedAt ??= s.time;
      const linger = this.quizBlocked && s.time - this.quizBlockedAt > 1.0;
      if (linger) this.quiz.classList.add("mini");
      else if (this.quizBlocked) this.quiz.hidden = true;
      else if (wasHidden) { this.quiz.classList.remove("in"); void this.quiz.offsetWidth; this.quiz.classList.add("in"); }
    } else { this.quiz.hidden = true; this.quizBlocked = false; this.quizBlockedAt = null; }
    this.root.classList.toggle("quiz-up", !this.quiz.hidden);

    this.prompt.hidden = p.status !== "parked" || !this.countdownEl.hidden;

    for (const t of this.toastList) if (now > t.until) t.node.remove();
    this.toastList = this.toastList.filter((t) => now <= t.until);

    // Slow refresh (5 Hz) for the text-heavy panels: cheap and readable
    if (now - this.lastSlow > 200) {
      this.lastSlow = now;
      if (this.side === "balance") this.renderBalance();
      if (this.side === "telemetry") this.renderTelemetry();
      if (this.side === "lab") this.syncLab();
    }
    this.drawChart();
    if (now - this.lastRadar > 66) { this.lastRadar = now; this.drawRadar(); this.updateWind(); }
  }

  // ------------------------------------------------------------ radar
  // Heading-up: the drone is the centre triangle, forward is up.
  // The radar's wind indicator (windy levels): the air's direction of
  // travel relative to the nose, its speed at the drone, and "gust" while
  // the gusts (sim/wind.js W2) blow it 12 % or more above its mean there,
  // from the same wind field the drones fly in.
  updateWind() {
    if (!this.windEl) return;
    const p = this.session.player, w = windAt(p);
    if (!w) { this.windEl.hidden = true; return; }
    // a gust: the field's own gust factor (wind.js W2) 12 % or more above the mean
    const pos = p.flight.pos, gf = this.session.wind.gustFactor?.(pos.x, pos.z, p.t) ?? 1;
    const gust = gf >= 1.12 && w.speed > 2;
    const word = gust ? "gust" : windWord(w.rel);
    this.windEl.hidden = false;
    this.windArrow.style.transform = `rotate(${Math.round((w.rel * 180) / Math.PI)}deg)`;
    const key = `${Math.round(w.speed)}|${word}`;
    if (key !== this.windKey) {
      this.windKey = key;
      this.windSpeed.textContent = String(Math.round(w.speed));
      this.windWordEl.textContent = word;
      this.windEl.classList.toggle("gust", gust);
      this.windEl.setAttribute("aria-label", `Wind ${Math.round(w.speed)} metres per second, ${word}`);
    }
  }

  drawRadar() {
    const s = this.session, p = s.player, f = p.flight;
    const cv = this.radarCv, g = cv.getContext("2d"), S = cv.width, c = S / 2;
    const R = 320, k = (c - 8) / R;
    const sin = Math.sin(f.yaw), cos = Math.cos(f.yaw);
    const toScr = (x, z) => { const dx = x - f.pos.x, dz = z - f.pos.z; const fw = -sin * dx - cos * dz, rt = cos * dx - sin * dz; return [c + rt * k, c - fw * k]; };
    g.clearRect(0, 0, S, S);
    g.save();
    g.beginPath(); g.arc(c, c, c - 2, 0, Math.PI * 2); g.clip();
    g.fillStyle = "rgba(10,20,32,0.62)"; g.fillRect(0, 0, S, S);
    // water
    const w = s.world.water;
    if (w) {
      g.fillStyle = "rgba(40,90,150,0.35)"; g.beginPath();
      const pts = [toScr(w.xMin, f.pos.z - 2000), toScr(w.xMin + 4000, f.pos.z - 2000), toScr(w.xMin + 4000, f.pos.z + 2000), toScr(w.xMin, f.pos.z + 2000)];
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.fill();
    }
    // range rings
    g.strokeStyle = "rgba(160,190,215,0.14)"; g.lineWidth = 2;
    for (const rr of [100, 200, 300]) { g.beginPath(); g.arc(c, c, rr * k, 0, Math.PI * 2); g.stroke(); }
    // buildings
    g.fillStyle = "rgba(190,214,232,0.42)";
    for (const b of s.world.buildings) {
      if (Math.abs(b.x - f.pos.x) > R + 60 || Math.abs(b.z - f.pos.z) > R + 60) continue;
      g.beginPath();
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, bb], i) => { const [x, y] = toScr(b.x + (a * b.w) / 2, b.z + (bb * b.d) / 2); i ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.fill();
    }
    // course: upcoming gates, finish, stops
    const next = s.playerRacer.nextGate;
    const lit = s.tasks && s.objective(s.playerRacer).kind === "stop" ? -1 : next;   // no gate counts before the pickup
    s.world.gates.forEach((gt, i) => {
      if (i < next || s.mission.free) return;
      for (const ring of gt.rings) {
        const [x, y] = toScr(ring.x, ring.z);
        g.fillStyle = i === lit ? (ring.label ? ["#5fd3f3", "#f2c14e", "#b59cff"][ring.option] : "#ffffff") : "rgba(255,255,255,0.35)";
        g.beginPath(); g.arc(x, y, i === lit ? 7 : 4, 0, Math.PI * 2); g.fill();
      }
    });
    const task = s.currentTask;
    for (const st of s.world.stops) {
      const [x, y] = toScr(st.x, st.z);
      const active = task && task.stop.id === st.id;
      g.fillStyle = active ? (st.kind === "restaurant" ? "#f2c14e" : "#7fdc9a") : "rgba(255,255,255,0.3)";
      g.fillRect(x - (active ? 8 : 5), y - (active ? 8 : 5), active ? 16 : 10, active ? 16 : 10);
    }
    if (!s.mission.free && next >= s.world.gates.length && s.deliveriesDone) {
      const fi = s.world.finish; const [x, y] = toScr(fi.x, fi.z);
      g.strokeStyle = "#f2c14e"; g.lineWidth = 4; g.beginPath(); g.arc(x, y, 10, 0, Math.PI * 2); g.stroke();
      g.fillStyle = "#f2c14e"; g.font = "700 18px 'Plex Cond', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(s.world.hub ? "D" : "H", x, y + 1);
    }
    // rivals
    for (const r of s.racers) {
      if (r.isPlayer) continue;
      const q = r.drone.flight.pos; const [x, y] = toScr(q.x, q.z);
      g.fillStyle = `#${r.color.toString(16).padStart(6, "0")}`; g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill();
    }
    g.restore();
    // objective direction when it is off the radar
    const t = this.lastTarget;
    if (t) {
      const [x, y] = toScr(t.x, t.z);
      const dx = x - c, dy = y - c, L = Math.hypot(dx, dy);
      if (L > c - 10) {
        const ex = c + (dx / L) * (c - 12), ey = c + (dy / L) * (c - 12), a = Math.atan2(dy, dx);
        g.fillStyle = "#5fd3f3"; g.beginPath();
        g.moveTo(ex + Math.cos(a) * 10, ey + Math.sin(a) * 10); g.lineTo(ex + Math.cos(a + 2.4) * 9, ey + Math.sin(a + 2.4) * 9); g.lineTo(ex + Math.cos(a - 2.4) * 9, ey + Math.sin(a - 2.4) * 9); g.fill();
      }
    }
    // north tick and the player
    const [nx, ny] = toScr(f.pos.x, f.pos.z - 1);
    const na = Math.atan2(ny - c, nx - c);
    g.fillStyle = "#a5b6c6"; g.font = "600 20px 'Plex Cond', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("N", c + Math.cos(na) * (c - 16), c + Math.sin(na) * (c - 16));
    g.fillStyle = "#ffffff"; g.beginPath(); g.moveTo(c, c - 11); g.lineTo(c + 8, c + 9); g.lineTo(c, c + 4); g.lineTo(c - 8, c + 9); g.fill();
    g.strokeStyle = "rgba(160,190,215,0.35)"; g.lineWidth = 2; g.beginPath(); g.arc(c, c, c - 2, 0, Math.PI * 2); g.stroke();
  }

  // ------------------------------------------------------------ energy balance (H)
  // First Law for each part, straight from the model's rates.
  renderBalance() {
    const p = this.session.player;
    const r = p.lastRates;
    if (!r) return;
    const caps = p.caps;
    const row = (name, gen, out, cap) => {
      const net = gen - out;
      const rate = (net / cap) * 60;
      const cls = net > 0.005 ? "up" : net < -0.005 ? "down" : "";
      return `<tr><td>${name}</td><td>${gen.toFixed(2)}</td><td>${out.toFixed(2)}</td><td class="st ${cls}">${net >= 0 ? "+" : "−"}${Math.abs(net).toFixed(2)}</td><td class="${cls}">${rate >= 0 ? "+" : ""}${rate.toFixed(2)}</td></tr>`;
    };
    const fan = r.fan_speed;
    const outlet = Number.isFinite(r.air_outlet_C) ? `${r.air_outlet_C.toFixed(1)} °C` : "no forced flow";
    this.balance.innerHTML = `<h3>Energy balance, live</h3>
      <p class="eq">Heat in − heat out = heat stored <span class="muted">(W)</span>, and stored heat raises the temperature.</p>
      <table class="eb"><tr><th>Part (one of each)</th><th>In W</th><th>Out W</th><th>Stored W</th><th>°C/min</th></tr>
      ${row("Motor", r.motor_heat_W, r.motor_rejection_W, caps[2])}
      ${row("ESC", r.esc_heat_W, r.esc_to_sink_W, caps[1])}
      ${row("Heat sink", r.esc_to_sink_W, r.sink_rejection_W, caps[3])}
      ${row("Battery (pack)", r.battery_heat_W, r.battery_rejection_W, caps[0])}</table>
      <p>First Law per part: <b>m·c·dT/dt = Q̇ in − Q̇ out</b>.</p>
      ${this.dive?.balanceNotes(r) ?? `<p>Each motor gets ${(r.branch_power_W * p.P.esc.efficiency).toFixed(0)} W and wastes ${Math.round((1 - p.P.motor.efficiency) * 100)} %. Propeller wash at <b>${fx(r.induced_velocity_m_s)} m/s</b> carries motor heat away.</p>
      <p>Fans at <b>${Math.round(fan * 100)} %</b> push ${(r.air_mass_flow_kg_s * 1000).toFixed(2)} g/s of air through each heat sink. Steady-flow balance: air leaves at <b>${outlet}</b>.</p>
      <p>Battery current ${r.battery_current_A.toFixed(1)} A gives I²R = ${r.battery_heat_W.toFixed(1)} W.</p>`}`;
  }

  // ------------------------------------------------------------ telemetry (T)
  // Every live value of the simulation, grouped like a flight-test console.
  renderTelemetry() {
    const s = this.session, p = s.player, r = p.lastRates, P = p.P;
    if (!r) return;
    // the water level: its own panel for every medium (src/sim/diveTelemetry.js)
    if (this.dive) { this.telemetry.innerHTML = this.dive.telemetryHtml(); return; }
    const f = p.flight;
    const n = P.system.n_motors;
    const thrustAct = Math.hypot(f.thrust.x, f.thrust.y, f.thrust.z) / n;
    const A = propellerDiskArea(P.system);
    const residual = p.energyResidual;
    const stored = storedThermal(p.y, P, p.T0, p.caps);
    const margins = p.margins();
    const minMargin = Math.min(...margins.map((m) => m.limitValue - p.peak[m.index]));
    const g = engineeringGrade({ minMarginC: minMargin, finalSocPercent: 100 * p.soc, coolingWh: p.coolingEnergyWh, timeS: p.t, feasible: p.failure === null, completed: true, P });
    const row = (k, v, u = "") => `<tr><td>${k}</td><td>${v}<small>${u}</small></td></tr>`;
    const sec = (title) => `<tr class="sec"><td colspan="2">${title}</td></tr>`;
    this.telemetry.innerHTML = `<h3>Telemetry <span class="muted">live model output</span></h3>
      <table>
      ${sec("Propulsion (per rotor)")}
      ${row("Throttle", Math.round(r.throttle * 100), " %")}
      ${row("Speed", r.rpm ? Math.round(r.rpm) : 0, " rpm")}
      ${row("Thrust", fx(thrustAct, 1), " N")}
      ${row("Disk pressure jump T/A", fx(thrustAct / A, 0), " Pa")}
      ${row("Power vs hover (momentum theory)", Math.round((f.powerRatio ?? 1) * 100), " %")}
      ${row("Prop wash on motor", fx(r.induced_velocity_m_s), " m/s")}
      ${sec("Electrical")}
      ${row("Battery power", Math.round(r.terminal_power_W), " W")}
      ${row("Battery current", fx(r.battery_current_A), " A")}
      ${row("State of charge", fx(p.soc * 100, 1), " %")}
      ${row("Energy used", fx(p.batteryEnergyWh, 2), " Wh")}
      ${sec("Heat generated")}
      ${row("Each motor", fx(r.motor_heat_W, 2), " W")}
      ${row("Each ESC", fx(r.esc_heat_W, 2), " W")}
      ${row("Battery I²R", fx(r.battery_heat_W, 2), " W")}
      ${sec("Heat removed")}
      ${row(`Motor → air (Re ${r.motor_Re ? Math.round(r.motor_Re) : 0})`, fx(r.motor_rejection_W, 2), " W")}
      ${row(`ESC → sink (pad ${escContactResistance(P.esc).toFixed(2)} K/W)`, fx(r.esc_to_sink_W, 2), " W")}
      ${row("Sink → air", fx(r.sink_rejection_W, 2), " W")}
      ${row("Battery → air", fx(r.battery_rejection_W, 2), " W")}
      ${sec("Cooling air (each heat sink)")}
      ${row("Fan speed", Math.round(r.fan_speed * 100), " %")}
      ${row("Fan power (all four)", fx(r.cooling_power_W, 3), " W")}
      ${row("Air mass flow", fx(r.air_mass_flow_kg_s * 1000, 2), " g/s")}
      ${row("Channel Reynolds number", r.sink_Re ? Math.round(r.sink_Re) : "–", r.sink_Re ? " laminar" : "")}
      ${row("h in the channel", r.sink_h_W_m2K ? fx(r.sink_h_W_m2K) : "–", r.sink_h_W_m2K ? " W/m²K" : "")}
      ${row("Air out", Number.isFinite(r.air_outlet_C) ? fx(r.air_outlet_C) : "–", Number.isFinite(r.air_outlet_C) ? " °C" : "")}
      ${sec("First Law, whole aircraft")}
      ${row("Heat stored in parts", fx(stored / 1000, 2), " kJ")}
      ${row("Energy residual", residual.toExponential(1), " J")}
      ${sec("Engineering score if you landed now")}
      ${row(`Thermal ${g.thermal.toFixed(0)}/50 · reserve ${g.reserve.toFixed(0)}/30 · cooling ${g.cooling.toFixed(0)}/20`, g.score, "/100")}
      </table>`;
  }

  // ------------------------------------------------------------ test lab (L)
  buildLab() {
    const p = this.session.player;
    const L = this.lab;
    L.innerHTML = `<h3>Test Lab</h3>
      <p class="muted">Change one condition at a time and watch which readings respond.</p>
      <label class="slider"><span>Air</span><input type="range" min="${AMBIENT_RANGE.min}" max="${AMBIENT_RANGE.max}" step="1" data-k="ambient"><output></output></label>
      <label class="slider"><span>Payload</span><input type="range" min="${PAYLOAD_RANGE.min}" max="${PAYLOAD_RANGE.max}" step="0.1" data-k="payload"><output></output></label>
      <div class="lab-fans">${Object.keys(STRATEGY_INFO).map((n) => `<button data-s="${n}" title="${STRATEGY_INFO[n].text}">${STRATEGY_INFO[n].short}</button>`).join("")}</div>
      <label class="slider"><span>Fans by hand</span><input type="range" min="0" max="100" step="5" data-k="fan"><output></output></label>
      <div class="effect"></div>
      <button class="btn end">End test and see results</button>`;
    const outFor = (inp) => inp.parentElement.querySelector("output");
    for (const inp of L.querySelectorAll("input")) {
      inp.addEventListener("input", () => {
        const v = Number(inp.value);
        outFor(inp).textContent = inp.dataset.k === "ambient" ? `${v} °C` : inp.dataset.k === "payload" ? `${v.toFixed(1)} kg` : `${v} %`;
      });
      inp.addEventListener("change", () => {
        const k = inp.dataset.k, v = Number(inp.value);
        try {
          if (k === "fan") this.session.applyLab("fan", v / 100);
          else this.session.applyLab(k, k === "payload" ? Math.round(v * 10) / 10 : v);
        } catch (err) { this.toast("Change refused", err.message, "bad", 5); }
        this.onLabFocusDone();
      });
    }
    for (const b of L.querySelectorAll("[data-s]")) {
      b.addEventListener("click", () => { this.session.applyLab("fan", b.dataset.s); this.onLabFocusDone(); });
    }
    L.querySelector(".end").addEventListener("click", () => this.onEndTest());
    this.syncLab(true);
  }

  // Keep the lab controls in step with the drone (keys 1-4 also change fans).
  syncLab(force = false) {
    const p = this.session.player;
    const L = this.lab;
    if (!L.querySelector("input")) return;
    const set = (k, v, text) => {
      const inp = L.querySelector(`input[data-k="${k}"]`);
      if (document.activeElement === inp && !force) return;
      inp.value = v; inp.parentElement.querySelector("output").textContent = text;
    };
    set("ambient", p.ambient, `${p.ambient} °C`);
    set("payload", p.payload, `${p.payload.toFixed(1)} kg`);
    const manual = p.strategy === "Manual";
    set("fan", manual ? Math.round(p.control.speed * 100) : Math.round((p.lastRates?.fan_speed ?? 0) * 100), manual ? `${Math.round(p.control.speed * 100)} %` : "auto");
    for (const b of L.querySelectorAll("[data-s]")) b.setAttribute("aria-pressed", String(b.dataset.s === p.strategy));
  }

  showLabEffect(e) {
    // fan settings by the names the player sees (Off, Auto, Max, Ramp)
    const shown = (v) => (e.kind === "fan" && typeof v === "string" ? fanName(v) : v);
    const lines = explainChange(e.kind, shown(e.from), shown(e.to), e.before, e.after);
    const what = e.kind === "ambient" ? `Air ${e.from} → ${e.to} °C` : e.kind === "payload" ? `Payload ${e.from.toFixed(1)} → ${e.to.toFixed(1)} kg`
      : `Cooling ${typeof e.from === "number" ? `${Math.round(e.from * 100)} %` : shown(e.from)} → ${typeof e.to === "number" ? `${Math.round(e.to * 100)} %` : shown(e.to)}`;
    const box = this.lab.querySelector(".effect");
    if (box) box.innerHTML = `<div class="what">${what} at ${fmtClock(this.session.player.t)}</div><ol>${lines.map((l) => `<li>${l}</li>`).join("")}</ol>`;
    if (this.side !== "lab") this.toast(what, lines[0], "", 7);
    this.syncLab(true);
  }

  // ------------------------------------------------------------ chart (G)
  drawChart() {
    const cv = this.chart; const g = cv.getContext("2d");
    const W = cv.width, H = cv.height;
    g.clearRect(0, 0, W, H);
    const p = this.session.player;
    const hist = p.history;
    const tNow = p.t;
    const span = Math.max(20, Math.min(90, tNow));   // fill the width early in the flight
    const t0 = Math.max(0, tNow - span);
    const X = (t) => ((t - t0) / span) * W;
    const mode = CHART_MODES[this.chartMode].id;
    [...this.chartTabs.children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === this.chartMode)));
    const line = (get, now, color, lo, hi, width = 3) => {
      const Y = (v) => H - ((v - lo) / (hi - lo)) * H;
      g.strokeStyle = color; g.lineWidth = width; g.setLineDash([]); g.globalAlpha = 1;
      g.beginPath();
      let started = false;
      for (const h of hist) { if (h.t < t0) continue; const x = X(h.t), y = Y(get(h)); if (!started) { g.moveTo(x, y); started = true; } else g.lineTo(x, y); }
      if (started && now !== null) { g.lineTo(X(tNow), Y(now)); }
      if (started) g.stroke();
    };
    const dashed = (v, color, lo, hi) => {
      const y = H - ((v - lo) / (hi - lo)) * H;
      g.strokeStyle = color; g.setLineDash([6, 6]); g.globalAlpha = 0.55; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    };
    // Value scale on the right edge (canvas is drawn at 2x)
    const scale = (lo, hi, fmt) => {
      g.font = "500 19px 'Plex Cond', sans-serif"; g.fillStyle = "rgba(165,182,198,0.9)"; g.textAlign = "right";
      for (const [v, base] of [[hi, "top"], [(lo + hi) / 2, "middle"], [lo, "bottom"]]) {
        const y = H - ((v - lo) / (hi - lo)) * H;
        g.textBaseline = base; g.fillText(fmt(v), W - 2, y);
        g.strokeStyle = "rgba(160,190,215,0.12)"; g.lineWidth = 1; g.beginPath(); g.moveTo(0, y); g.lineTo(W - 70, y); g.stroke();
      }
      g.textAlign = "left"; g.textBaseline = "alphabetic";
    };
    const r = p.lastRates;
    if (mode === "temps") {
      this.chartCap.innerHTML = `Last ${Math.round(span)} s: <b style="color:${PART_COLORS.motor}">motor</b>, <b style="color:${PART_COLORS.esc}">ESC</b>, <b style="color:${PART_COLORS.battery}">battery</b> (dashed = limits)`;
      const lo = Math.floor(Math.min(p.ambient, 20) / 10) * 10, hi = 100;
      scale(lo, hi, (v) => `${Math.round(v)} °C`);
      const series = [{ i: 2, c: PART_COLORS.motor, lim: p.P.motor.temp_limit }, { i: 1, c: PART_COLORS.esc, lim: p.P.esc.temp_limit }, { i: 0, c: PART_COLORS.battery, lim: p.P.battery.temp_limit }];
      for (const s of series) { dashed(s.lim, s.c, lo, hi); line((h) => h.temps[s.i], p.temps[s.i], s.c, lo, hi); }
    } else if (mode === "power") {
      const heatNow = r ? p.P.system.n_motors * (r.motor_heat_W + r.esc_heat_W) + r.battery_heat_W : 0;
      this.chartCap.innerHTML = `Battery power <b>${r ? Math.round(r.terminal_power_W) : 0} W</b> (white) · heat made <b style="color:#f98e09">${Math.round(heatNow)} W</b>`;
      scale(0, 1700, (v) => `${Math.round(v)} W`);
      line((h) => h.power ?? 0, r ? r.terminal_power_W : 0, "#eef3f6", 0, 1700);
      line((h) => h.heat ?? 0, heatNow, "#f98e09", 0, 1700);
    } else {
      this.chartCap.innerHTML = `State of charge <b>${(p.soc * 100).toFixed(1)} %</b> (dashed = 20 % reserve)`;
      scale(0, 100, (v) => `${Math.round(v)} %`);
      dashed(p.P.battery.minimum_soc * 100, "#ff4d3d", 0, 100);
      line((h) => h.soc * 100, p.soc * 100, "#7fdc9a", 0, 100);
    }
  }
}
