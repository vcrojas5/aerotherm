// ============================================================
// The drone diagram on the HUD: a top-down drone, like a racing game's
// damage diagram. Four arms, a motor at each tip, an ESC and its finned
// heat sink (with the cooling fan on it) on each arm, the battery in
// the middle. Each part is coloured on the game's inferno scale by how
// close it is to ITS OWN limit (battery 55 °C, ESC 85 °C, motor 80 °C,
// read from the drone's parameters), so the hottest-looking part is the
// one closest to cutting out, whatever its absolute temperature.
//
// The fans blow through the ESC heat sinks only (src/physics/thermal.js:
// the fan speed enters heatsinkCooling and nothing else), so the diagram
// rings the four ESC + sink modules in the airflow colour: that is all
// the fans can cool. Motors cool only by drawing less power.
//
// The model has one temperature per part type (all four motors share
// one), so the four motors (and the four ESCs) are always one colour.
// ============================================================

import { tempToCss, SCALE_MIN, SCALE_MAX } from "../render/thermalColor.js";
import { CONTROLLERS } from "../physics/thermal.js";

// Colour span: a part with this many °C (or more) left before its limit
// sits at the cold end of the scale; at its limit, at the hot end.
export const MARGIN_SPAN = 50;
// The state word, from the tightest margin (°C left before a limit).
// Warm and Hot match the HUD's other warnings (amber under 10 °C, red
// under 5 °C), Critical the pulsing heat vignette (under 3 °C).
export const STATES = [
  { word: "Critical", below: 3, cls: "crit" },
  { word: "Hot", below: 5, cls: "hot" },
  { word: "Warm", below: 10, cls: "warm" },
  { word: "OK", below: Infinity, cls: "ok" },
];
export const stateFor = (margin) => STATES.find((s) => margin < s.below);

// 0 (plenty of room) .. 1 (at the limit)
export const heatFraction = (temp, limit) => Math.max(0, Math.min(1, 1 - (limit - temp) / MARGIN_SPAN));
// The colour: inferno, but never darker than 15 % so a cool part still
// shows on the dark panel.
export const heatColor = (temp, limit) => tempToCss(SCALE_MIN + (0.15 + 0.85 * heatFraction(temp, limit)) * (SCALE_MAX - SCALE_MIN));

// The parts with a limit, closest to it first. temps = [battery, ESC, motor, sink].
export function partsByMargin(temps, P) {
  return [
    { key: "motor", name: "Motors", short: "Motor", t: temps[2], lim: P.motor.temp_limit },
    { key: "esc", name: "ESCs", short: "ESC", t: temps[1], lim: P.esc.temp_limit },
    { key: "battery", name: "Battery", short: "Battery", t: temps[0], lim: P.battery.temp_limit },
  ].map((x) => ({ ...x, margin: x.lim - x.t })).sort((a, b) => a.margin - b.margin);
}

// ------------------------------------------------------------ fan settings
// What each fan setting does and costs, from the model's own controllers
// and fan law (thermal.js: power = n_fans * rated_power * speed^3, through
// the DC-DC converter). Off / Auto / Max / Ramp are the game's names for
// Passive / Optimized / Continuous / Adaptive.
const fmtW = (w) => (w === 0 ? "0 W" : w < 1 ? `${w.toFixed(2)} W` : `${w.toFixed(1)} W`);
export function fanWatts(P, speed) { return (P.system.n_fans * P.fan.rated_power * speed ** 3) / P.fan.converter_efficiency; }
export function fanModes(P) {
  const A = CONTROLLERS.Optimized, R = CONTROLLERS.Adaptive;
  return {
    Passive: { what: "Fans off", tag: "Never on", cost: fmtW(0), max: 0 },
    Optimized: { what: `On above ${A.start_temp} °C ESC, up to ${Math.round(A.speed * 100)} %`, tag: `On from ${A.start_temp} °C`, cost: `≤ ${fmtW(fanWatts(P, A.speed))}`, max: fanWatts(P, A.speed) },
    Continuous: { what: "Full speed all flight", tag: "Always 100 %", cost: fmtW(fanWatts(P, 1)), max: fanWatts(P, 1) },
    Adaptive: { what: `On above ${R.start_temp} °C ESC, full at ${R.full_temp} °C`, tag: `On from ${R.start_temp} °C`, cost: `≤ ${fmtW(fanWatts(P, R.speed))}`, max: fanWatts(P, R.speed) },
  };
}

// ------------------------------------------------------------ drawing
const MOTORS = [[20, 20], [100, 20], [100, 100], [20, 100]];
const FAN_ICON = `<svg class="dd-fico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 12c0-4 1.5-6.5 4-7M12 12c3.5 2 5 4.5 4 7M12 12c-3.5 2-6.4 2-8-.2"/></svg>`;

export function droneSvg() {
  const arms = MOTORS.map(([x, y]) => `<line x1="60" y1="60" x2="${x}" y2="${y}"/>`).join("");
  const props = MOTORS.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="17"/>`).join("");
  const motors = MOTORS.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="8.5"/>`).join("");
  // an ESC (inboard) and its finned heat sink with the fan on it (outboard),
  // drawn along the arm; the ring marks what the fans cool
  const modules = MOTORS.map(([x, y]) => {
    const a = (Math.atan2(y - 60, x - 60) * 180) / Math.PI;
    const mx = 60 + (x - 60) * 0.5, my = 60 + (y - 60) * 0.5;
    return `<g transform="translate(${mx} ${my}) rotate(${a})">
      <rect class="dd-air" x="-12.5" y="-9" width="26" height="18" rx="5"/>
      <rect class="dd-esc" x="-10" y="-4.5" width="9" height="9" rx="1.5"/>
      <rect class="dd-sink" x="0" y="-6.5" width="11" height="13" rx="1.5"/>
      <path class="dd-fins" d="M2.6 -6.5v13M5.5 -6.5v13M8.4 -6.5v13"/>
      <g class="dd-fan" transform="translate(5.5 0)"><g class="dd-rot"><circle r="4.6"/><path d="M0 0L0 -4.2M0 0L3.6 2.1M0 0L-3.6 2.1"/></g></g>
      <path class="dd-x" d="M2 -3.5l7 7M9 -3.5l-7 7"/>
    </g>`;
  }).join("");
  return `<svg class="dd-svg" viewBox="0 0 120 120" aria-hidden="true">
    <g class="dd-props">${props}</g>
    <g class="dd-arms">${arms}</g>
    <path class="dd-nose" d="M55 33l5-6 5 6"/>
    <g class="dd-part dd-motors">${motors}</g>
    <g class="dd-part dd-escs">${modules}</g>
    <g class="dd-part dd-battery"><rect x="45" y="49" width="30" height="22" rx="3.5"/><rect class="dd-nub" x="57" y="45.5" width="6" height="3.5" rx="1"/></g>
  </svg>`;
}

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };

export class DroneDiagram {
  // P: the flying drone's parameters (limits, fans)
  constructor(P) {
    this.P = P;
    this.root = el("div", "panel thermal drone-dia");
    this.root.setAttribute("role", "group");
    this.root.setAttribute("aria-label", "Drone temperatures");
    this.root.innerHTML = `
      <div class="dd-head"><span class="dd-k">Parts vs limits</span><span class="dd-hot"></span><b class="dd-state"></b></div>
      <div class="dd-body">${droneSvg()}
        <div class="dd-rows">
          ${["motor", "esc", "battery"].map((k) => `<div class="dd-row" data-k="${k}"><i class="dd-sw"></i><span class="dd-n"></span><b class="dd-v"></b><span class="dd-l"></span><span class="dd-bar"><i></i></span></div>`).join("")}
          <div class="dd-row dd-sinkrow"><i class="dd-sw"></i><span class="dd-n">Heat sinks</span><b class="dd-v"></b><span class="dd-l"></span></div>
          <div class="dd-row dd-airrow"><i class="dd-sw"></i><span class="dd-n">Air</span><b class="dd-v"></b><span class="dd-l"></span></div>
        </div>
      </div>
      <div class="dd-fans">${FAN_ICON}<b class="dd-fpct"></b><span class="dd-fto">Fans cool the ESCs only</span></div>`;
    const q = (s) => this.root.querySelector(s);
    this.svg = q(".dd-svg");
    this.parts = { motor: q(".dd-motors"), esc: q(".dd-escs"), battery: q(".dd-battery") };
    this.sinks = [...this.root.querySelectorAll(".dd-sink")];
    this.rows = Object.fromEntries(["motor", "esc", "battery"].map((k) => [k, q(`.dd-row[data-k="${k}"]`)]));
    this.sinkRow = q(".dd-sinkrow"); this.airRow = q(".dd-airrow");
    this.hotEl = q(".dd-hot"); this.stateEl = q(".dd-state");
    this.fans = q(".dd-fans"); this.fpct = q(".dd-fpct"); this.fto = q(".dd-fto");
    this.last = {};
  }

  // Write a text / class only when it changed (this runs every frame)
  set(key, node, prop, value) {
    if (this.last[key] === value) return;
    this.last[key] = value;
    if (prop === "text") node.textContent = value; else if (prop === "class") node.setAttribute("class", value); else node.style.setProperty(prop, value);
  }

  // temps [battery, ESC, motor, sink]; fan: { speed 0..1, mode name, dead, empty, none }
  // (fan.none: a drone built without fans, the water level's sealed refit;
  // env: { label, t } when the parts sit in something other than the air)
  update({ temps, ambient, fan, env = null }) {
    const P = this.P;
    const parts = partsByMargin(temps, P);
    const hot = parts[0], st = stateFor(hot.margin);
    for (const x of parts) {
      const c = heatColor(x.t, x.lim);
      this.set(`c-${x.key}`, this.parts[x.key], "--c", c);
      const row = this.rows[x.key];
      this.set(`rc-${x.key}`, row, "--c", c);
      this.set(`rf-${x.key}`, row, "--f", `${(heatFraction(x.t, x.lim) * 100).toFixed(1)}%`);
      this.set(`n-${x.key}`, row.children[1], "text", x.name);
      this.set(`v-${x.key}`, row.children[2], "text", `${Math.round(x.t)}°`);
      this.set(`l-${x.key}`, row.children[3], "text", `/ ${x.lim}`);
      const isHot = x === hot;
      this.set(`h-${x.key}`, this.parts[x.key], "class", `dd-part dd-${x.key === "esc" ? "escs" : x.key === "motor" ? "motors" : "battery"}${isHot ? ` top ${st.cls}` : ""}`);
      this.set(`rh-${x.key}`, row, "class", `dd-row${isHot ? ` top ${st.cls}` : ""}`);
    }
    // heat sinks: no limit of their own; they cool the ESC, so they are
    // coloured against the ESC limit (a sink is never hotter than its ESC)
    const sinkC = heatColor(temps[3], P.esc.temp_limit);
    if (this.last.sinkC !== sinkC) { this.last.sinkC = sinkC; for (const s of this.sinks) s.style.fill = sinkC; }
    this.set("sink-c", this.sinkRow, "--c", sinkC);
    this.set("sink-v", this.sinkRow.children[2], "text", `${Math.round(temps[3])}°`);
    this.set("air-n", this.airRow.children[1], "text", env ? env.label : "Air");
    this.set("air-v", this.airRow.children[2], "text", `${Math.round(env ? env.t : ambient)}°`);
    this.set("hot", this.hotEl, "text", `${hot.short} ${Math.round(hot.t)} / ${hot.lim} °C`);
    this.set("state", this.stateEl, "text", st.word);
    this.set("state-c", this.stateEl, "class", `dd-state ${st.cls}`);
    this.set("root-c", this.root, "class", `panel thermal drone-dia ${st.cls}`);
    // fans: spinning (speed), off, failed, or out of charge
    const on = !fan.none && !fan.dead && !fan.empty && fan.speed > 0.005;
    const fstate = fan.none ? "none" : fan.dead ? "dead" : fan.empty ? "empty" : on ? "on" : "off";
    this.set("svg-c", this.svg, "class", `dd-svg fans-${fstate}`);
    this.set("fans-c", this.fans, "class", `dd-fans ${fstate}`);
    this.set("fpct", this.fpct, "text", fan.none ? "No fans · sealed" : fan.dead ? "Fans failed" : fan.empty ? "No charge" : `Fans ${Math.round(fan.speed * 100)} %`);
    // one turn of the fan glyph per 0.12 s at full speed (a look, not a measurement)
    this.set("spin", this.svg, "--spin", on ? `${(0.12 / Math.max(0.08, fan.speed)).toFixed(2)}s` : "0s");
    return { hot, state: st };
  }
}
