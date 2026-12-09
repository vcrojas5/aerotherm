// ============================================================
// Test Lab: the project website's Flight Test, in the game.
//
// aerotherm.py's Flight Test page, mirrored: her flight tests (Free
// simulation and FT-01..FT-05, which fix the air, duration, load and
// cooling strategy), the heat-sink and "Advanced properties" inputs,
// a run played back as charts (her FIG. 01-03: component temperatures
// with their limits, battery reserve with the 20 % line, cooling
// response; plus heat made vs heat rejected from her energy balance),
// the flight recorder's first violation and recommendation, her score
// (50 thermal margin + 30 reserve + 20 cooling, zero on a violation),
// FT-05's 95.04 g objective, operator interventions (a fan command at
// a moment; FT-03 loses its cooling at T+180 s), and the previous runs
// overlaid for comparison. The model is src/sim/flightTest.js, checked
// against live_engine.FlightTest in test/flightTest.test.js.
//
// "Start test flight" (top right) flies the same conditions and heat
// sink in 3D, as before. Payload only matters there (the website's
// profile fixes the throttle, not the mass); the advanced properties
// only exist in the simulation.
// ============================================================

import {
  PRESETS, presetById, MISSION_RANGE, PARTS_RANGE, BASELINE_PARTS, isBaselineParts, runFlightTest, intervene, RECOMMENDATION, testPhases,
} from "../sim/flightTest.js";
import { DESIGN_RANGE, BASELINE_DESIGN, checkDesign, isBaseline } from "../sim/design.js";
import { PAYLOAD_RANGE, AMBIENT_RANGE } from "../sim/session.js";
import { mountSinkView } from "./sinkView3d.js";
import { STRATEGY_INFO, fmtClock } from "./hud.js";
import { PART_COLORS } from "./partColors.js";
import { icon } from "./icons.js";

// Series colours: the game's own (results chart, HUD): battery violet,
// ESC cyan, motor at its 85 °C inferno colour; the sink a quiet grey.
export const COLORS = { battery: PART_COLORS.battery, esc: PART_COLORS.esc, motor: PART_COLORS.motor, sink: "#93a6b8", charge: "#7fdc9a", reserve: "#ff6b5e", heat: "#f98e09", rejected: "#eef3f6", fan: "#5fd3f3" };
const PARTS_T = [["battery", "Battery"], ["esc", "ESC"], ["motor", "Motor"], ["sink", "Heat sink"]];
const FAN_STEPS = [0, 0.25, 0.5, 0.75, 1];
const PLAY_MS = 2000;      // a whole flight plays in about two seconds
const MAX_RUNS = 5;
const PLAY_ICON = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/></svg>`;

// One lab per page load: runs and choices survive leaving the screen.
const store = { preset: "LAB", free: null, parts: { ...BASELINE_PARTS }, pane: "flight", flow: "heat", runs: [], shown: null, best: {}, nextId: 1, overlay: new Set() };
export const labStore = store;   // for tests and the debug handle

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const reducedMotion = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const offsetText = (o) => (Math.abs(o) < 1e-9 ? "0.00" : `${o > 0 ? "+" : "−"}${Math.abs(o).toFixed(2)}`);
const fanText = (f) => (f === 0 ? "Off" : `${Math.round(f * 100)} %`);
const sameInputs = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Size a canvas to its box (crisp at any pixel ratio).
function prep(cv) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.max(50, cv.clientWidth), H = Math.max(40, cv.clientHeight);
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const g = cv.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  g.font = "500 12px 'Plex Cond', sans-serif";
  return { g, W, H };
}

// A time chart: minutes along the bottom, one y axis, limit lines labelled
// in the right gutter (never clipped), command markers, and a crosshair.
function plot(cv, o) {
  const { g, W, H } = prep(cv);
  const box = { l: 38, r: o.right ?? 76, t: 16, b: 18 };
  const X = (t) => box.l + (t / o.T) * (W - box.l - box.r);
  const Y = (v) => H - box.b - ((v - o.lo) / (o.hi - o.lo)) * (H - box.t - box.b);
  // grid and y labels (fewer when the chart is short)
  g.textBaseline = "middle"; g.textAlign = "right";
  const ticks = typeof o.ticks === "function" ? o.ticks(H - box.t - box.b < 90 ? 2 : H - box.t - box.b < 150 ? 3 : 4) : o.ticks;
  for (const v of ticks) {
    g.fillStyle = "#8a9bab"; g.fillText(o.fmtY(v), box.l - 6, Y(v));
    g.strokeStyle = "rgba(160,190,215,0.12)"; g.lineWidth = 1; g.beginPath(); g.moveTo(box.l, Y(v)); g.lineTo(W - box.r, Y(v)); g.stroke();
  }
  // x labels in minutes
  const min = o.T / 60, step = min <= 6 ? 1 : min <= 12 ? 2 : 5;
  g.textBaseline = "alphabetic"; g.textAlign = "center"; g.fillStyle = "#8a9bab";
  for (let m = 0; m <= min + 1e-9; m += step) {
    if (m + step <= min + 1e-9) { g.fillText(`${m}`, X(m * 60), H - 4); continue; }
    g.textAlign = "left"; g.fillText(`${m} min`, X(m * 60) - g.measureText(`${m}`).width / 2, H - 4);   // the last tick carries the unit
  }
  // command markers (interventions), behind the data
  for (const e of o.events ?? []) {
    const x = X(e.t);
    g.strokeStyle = "rgba(238,243,246,0.5)"; g.setLineDash([3, 4]); g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, box.t - 2); g.lineTo(x, H - box.b); g.stroke(); g.setLineDash([]);
    if (o.eventLabels) {
      g.fillStyle = "#dfe7ee"; g.font = "600 11px 'Plex Cond', sans-serif";
      const label = e.label, w = g.measureText(label).width;
      g.textAlign = x + 4 + w > W - box.r ? "right" : "left";
      g.fillText(label, g.textAlign === "right" ? x - 4 : x + 4, box.t - 4 + 2);
      g.textAlign = "left"; g.font = "500 12px 'Plex Cond', sans-serif";
    }
  }
  // limit lines, labelled in the right gutter; labels pushed apart if close
  const tags = [];
  for (const L of o.limits ?? []) {
    g.strokeStyle = L.color; g.globalAlpha = 0.75; g.setLineDash([5, 4]); g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(box.l, Y(L.v)); g.lineTo(W - box.r, Y(L.v)); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    tags.push({ y: Y(L.v), text: L.label, color: L.color });
  }
  tags.sort((a, b) => a.y - b.y);
  for (let i = 1; i < tags.length; i++) if (tags[i].y - tags[i - 1].y < 13) tags[i].y = tags[i - 1].y + 13;
  g.textBaseline = "middle"; g.textAlign = "left";
  for (const tg of tags) {
    g.fillStyle = tg.color; g.fillRect(W - box.r + 4, tg.y - 1, 6, 2);
    g.fillStyle = "#c9d5e0"; g.fillText(tg.text, W - box.r + 13, tg.y);
  }
  // compare overlays (earlier runs), then the run itself
  for (const s of o.series) {
    const pts = s.data; if (!pts?.length) continue;
    const n = Math.min(pts.length, s.upto ?? pts.length);
    if (n < 1) continue;
    g.strokeStyle = s.color; g.lineWidth = s.width ?? 2; g.globalAlpha = s.alpha ?? 1; g.setLineDash(s.dash ?? []);
    g.lineJoin = "round"; g.lineCap = "round";
    g.beginPath();
    let last = null;
    for (let i = 0; i < n; i++) { const p = pts[i]; if (p.t > o.T) break; const x = X(p.t), y = Y(s.get(p)); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); last = p; }
    g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    if (s.endLabel && last && n === pts.length) {
      const p = last;
      g.fillStyle = "#c9d5e0"; g.font = "600 11px 'Plex Cond', sans-serif"; g.textBaseline = "middle";
      g.textAlign = "right"; g.fillText(s.endLabel, X(p.t) - 2, Y(s.get(p)) - 9); g.textAlign = "left";   // inside the plot, clear of the limit tags
      g.font = "500 12px 'Plex Cond', sans-serif";
    }
  }
  // playhead and hover crosshair
  if (o.cursor != null && o.cursor < o.T) {
    g.strokeStyle = "rgba(238,243,246,0.6)"; g.lineWidth = 1; g.beginPath(); g.moveTo(X(o.cursor), box.t); g.lineTo(X(o.cursor), H - box.b); g.stroke();
  }
  if (o.hover != null) {
    const x = X(o.hover);
    g.strokeStyle = "rgba(238,243,246,0.45)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x, box.t); g.lineTo(x, H - box.b); g.stroke();
    for (const s of o.series) {
      if (s.alpha && s.alpha < 1) continue;
      const p = s.data?.[Math.round(o.hover)]; if (!p || (s.upto != null && p.t >= s.upto)) continue;
      g.fillStyle = "#0f1a28"; g.beginPath(); g.arc(x, Y(s.get(p)), 5, 0, Math.PI * 2); g.fill();
      g.fillStyle = s.color; g.beginPath(); g.arc(x, Y(s.get(p)), 3.5, 0, Math.PI * 2); g.fill();
    }
  }
  return { X, Y, box, W, H, tAt: (px) => Math.max(0, Math.min(o.T, ((px - box.l) / (W - box.l - box.r)) * o.T)) };
}

const niceTicks = (lo, hi, n = 4) => {
  const raw = (hi - lo) / n, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
};

// ------------------------------------------------------------ page
export function openTestLab(screens, { tabs, mission }) {
  store.free ??= { ...presetById("LAB"), ambient: screens.labAmbient ?? presetById("LAB").ambient, strategy: screens.labStrategy ?? presetById("LAB").strategy };
  let design = { ...(screens.lastDesign ?? BASELINE_DESIGN) };
  let payload = screens.labPayload ?? mission.payload;
  const preset = () => presetById(store.preset);
  const cond = () => (preset().free ? store.free : preset());
  const inputs = () => { const c = cond(); return { ambient: c.ambient, durationMin: c.durationMin, offset: c.offset, strategy: c.strategy, design: { ...design }, parts: { ...store.parts } }; };

  const slider = (label, attr, r, value, text, disabled = false) =>
    `<label class="slider${disabled ? " locked" : ""}"><span>${label}</span><input type="range" min="${r.min}" max="${r.max}" step="${r.step}" value="${value}" ${attr} ${disabled ? "disabled" : ""}><output>${text}</output></label>`;
  const fmtD = (k, v) => `${k === "pad_thickness_mm" ? v.toFixed(1) : v}${DESIGN_RANGE[k].unit ? " " + DESIGN_RANGE[k].unit : ""}`;
  const condText = { ambient: (v) => `${v} °C`, durationMin: (v) => `${v} min`, offset: offsetText };
  const tileMeta = (p) => `${p.ambient} °C · ${p.durationMin} min · ${STRATEGY_INFO[p.strategy].short}`;
  const bestHtml = (id) => { const b = store.best[id]; return b ? `<i class="ls-best ${b.passed ? "ok" : "bad"}" title="${b.passed ? `Best score ${b.score}` : "Not passed yet"}">${b.passed ? b.score : "fail"}</i>` : ""; };

  const conditionsHtml = () => {
    const c = cond(), locked = !preset().free;
    return `${slider("Air", 'data-k="ambient"', MISSION_RANGE.ambient, c.ambient, condText.ambient(c.ambient), locked)}
      ${slider("Duration", 'data-k="durationMin"', MISSION_RANGE.durationMin, c.durationMin, condText.durationMin(c.durationMin), locked)}
      ${slider("Load", 'data-k="offset"', MISSION_RANGE.offset, c.offset, offsetText(c.offset), locked)}
      <div class="lab-fans" role="radiogroup" aria-label="Fan setting">${Object.entries(STRATEGY_INFO).map(([name, info]) =>
        `<button class="choice" role="radio" data-s="${name}" aria-pressed="${name === c.strategy}" aria-checked="${name === c.strategy}" title="${info.text}" ${locked ? "disabled" : ""}><kbd>${info.key}</kbd>${info.short}</button>`).join("")}</div>`;
  };
  const partsHtml = () => `${Object.entries(PARTS_RANGE).map(([k, r]) => slider(r.label, `data-q="${k}"`, r, store.parts[k], r.fmt(store.parts[k]))).join("")}
      <button class="ls-link" data-act="parts-reset" ${isBaselineParts(store.parts) ? "hidden" : ""}>Reset to the website's values</button>`;

  const chk0 = checkDesign(design);
  const el = screens.show(`
    <div class="sec-head ls-top">${tabs}
      <div class="ls-fly">
        <label class="slider ls-payload" title="Payload only changes the 3D flight"><span>Payload</span><input type="range" min="${PAYLOAD_RANGE.min}" max="${PAYLOAD_RANGE.max}" step="0.1" value="${payload}" data-k="payload"><output>${payload.toFixed(1)} kg</output></label>
        <button class="btn ls-flybtn" data-act="go" ${chk0.valid ? "" : 'disabled title="This heat-sink design is outside the model\'s range."'}>${icon("arrow", "ico")}Fly it in 3D</button>
      </div>
    </div>
    <h2 class="ls-sr">Test Lab</h2>
    <div class="ls-presets" role="radiogroup" aria-label="Flight test">${PRESETS.map((p) => `
      <button class="ls-preset" role="radio" data-p="${p.id}" aria-checked="${p.id === store.preset}" title="${esc(p.description)}">
        <span class="ls-code">${p.code}</span>${bestHtml(p.id)}
        <b>${p.name}</b>
        <span class="ls-meta">${p.free ? "Your settings" : tileMeta(p)}</span>
      </button>`).join("")}
    </div>
    <div class="ls-body">
      <div class="ls-setup">
        <section class="lab-card ls-cond">
          <div class="ls-cardhead"><h3>Conditions</h3>
            <div class="ls-seg sm" role="tablist" aria-label="Inputs">
              <button role="tab" data-pane="flight" aria-selected="${store.pane === "flight"}">Flight</button>
              <button role="tab" data-pane="parts" aria-selected="${store.pane === "parts"}">Parts<i class="ls-dot" ${isBaselineParts(store.parts) ? "hidden" : ""}></i></button>
            </div>
          </div>
          <div class="ls-lock" hidden>${icon("lock", "ico")}<span></span></div>
          <div class="ls-pane" data-pane="flight" ${store.pane === "flight" ? "" : "hidden"}></div>
          <div class="ls-pane" data-pane="parts" ${store.pane === "parts" ? "" : "hidden"}>${partsHtml()}</div>
        </section>
        <section class="lab-card ls-sink">
          <h3>Heat sink <span class="lab-tag ls-kind">${isBaseline(design) ? "Baseline" : "Custom"}</span></h3>
          <div class="sink3d"><span class="sink3d-tag" title="Drag to turn it"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 11-2.3-5.7M20 4v4h-4"/></svg>360°</span><p class="design-bad ls-bad" role="alert" hidden></p></div>
          ${Object.entries(DESIGN_RANGE).map(([k, r]) => slider(r.label, `data-d="${k}"`, r, design[k], fmtD(k, design[k]))).join("")}
          <div class="lab-chips"></div>
        </section>
      </div>
      <div class="ls-results">
        <div class="ls-runbar">
          <div class="ls-what"><b class="ls-title"></b><span class="ls-desc"></span></div>
          <button class="btn primary ls-run" data-act="run" autofocus>${PLAY_ICON}Run simulation</button>
        </div>
        <div class="ls-timeline">
          <div class="ls-clock"><b>0:00</b><span>/ 0:00</span></div>
          <div class="ls-phases" aria-hidden="true"></div>
          <span class="ls-phase"></span>
        </div>
        <figure class="ls-chart ls-temps">
          <figcaption><span class="ls-legend"></span><span class="ls-hint"></span></figcaption>
          <div class="ls-plot"><canvas data-c="temps" role="img"></canvas><div class="ls-tip" hidden></div><div class="ls-pop" hidden></div><div class="ls-ready" hidden></div></div>
        </figure>
        <div class="ls-row2">
          <figure class="ls-chart ls-charge">
            <figcaption><span class="ls-legend"><i style="--c:${COLORS.charge}"></i>Battery charge<i class="dash" style="--c:${COLORS.reserve}"></i>20 % reserve</span></figcaption>
            <div class="ls-plot"><canvas data-c="charge" role="img"></canvas><div class="ls-tip" hidden></div></div>
          </figure>
          <figure class="ls-chart ls-flow">
            <figcaption>
              <span class="ls-legend"></span>
              <div class="ls-seg xs" role="radiogroup" aria-label="Chart"><button role="radio" data-flow="heat" aria-checked="${store.flow === "heat"}">Heat</button><button role="radio" data-flow="fan" aria-checked="${store.flow === "fan"}">Fans</button></div>
            </figcaption>
            <div class="ls-plot"><canvas data-c="flow" role="img"></canvas><div class="ls-tip" hidden></div></div>
          </figure>
        </div>
        <div class="ls-verdict" aria-live="polite"></div>
        <div class="ls-runs"></div>
      </div>
    </div>`, "wide lab-sheet ls-sheet");

  // ------------------------------------------------ the 3D heat sink (kept across visits of this screen? no: freed on leave)
  const view = mountSinkView({ design, fan: cond().strategy, label: "Heat sink: " });
  view.attach(el.querySelector(".sink3d"));
  screens.sinkView = view;
  let raf = 0;
  const cleanup = () => { cancelAnimationFrame(raf); raf = 0; view.dispose(); screens.sinkView = null; ro?.disconnect(); };
  screens.cleanup = cleanup;
  screens.wireTabs(el);

  const $ = (s) => el.querySelector(s);
  const $$ = (s) => [...el.querySelectorAll(s)];
  const cv = { temps: $('canvas[data-c="temps"]'), charge: $('canvas[data-c="charge"]'), flow: $('canvas[data-c="flow"]') };

  // ------------------------------------------------ inputs
  const paintConditions = () => {
    const pane = $('.ls-pane[data-pane="flight"]');
    pane.innerHTML = conditionsHtml();
    const p = preset(), lock = $(".ls-lock");
    lock.hidden = p.free;
    lock.querySelector("span").textContent = p.free ? "" : `${p.code} sets these`;
    wireRanges(pane);
    pane.querySelectorAll(".lab-fans .choice").forEach((b) => b.addEventListener("click", () => {
      if (!preset().free) return;
      store.free.strategy = b.dataset.s; screens.labStrategy = b.dataset.s;
      pane.querySelectorAll(".lab-fans .choice").forEach((x) => { const on = x === b; x.setAttribute("aria-pressed", on); x.setAttribute("aria-checked", on); });
      view.setFan(b.dataset.s);
      changed();
    }));
    view.setFan(cond().strategy);
  };
  const paintChips = () => {
    const chk = checkDesign(design);
    const p = preset();
    const totalG = chk.sinkMassG != null ? 4 * chk.sinkMassG : null;
    $(".lab-chips").innerHTML = `
      <span><b>${chk.areaCm2?.toFixed(0) ?? "–"} cm²</b> cooling area</span>
      <span><b>${chk.sinkMassG?.toFixed(1) ?? "–"} g</b> each</span>
      <span class="${chk.valid ? "ok" : "bad"}"><b>Re ${chk.re ? Math.round(chk.re) : "–"}</b> of 2300 max</span>
      ${p.massTargetG && totalG != null ? `<span class="${totalG <= p.massTargetG + 1e-9 ? "ok" : "bad"} ls-ft05" title="FT-05: all four heat sinks, ${p.massTargetG} g or less"><b>${totalG.toFixed(1)} g</b> of ${p.massTargetG} g</span>` : ""}`;
    // the model's refusal sits over the 3D view, so the panel never changes size
    const bad = $(".ls-bad");
    bad.hidden = chk.valid;
    bad.textContent = chk.valid ? "" : chk.reason;
    $(".ls-kind").textContent = isBaseline(design) ? "Baseline" : "Custom";
    const go = $('[data-act="go"]');
    go.disabled = !chk.valid;
    if (chk.valid) go.removeAttribute("title"); else go.title = "This heat-sink design is outside the model's range.";
  };
  function wireRanges(root) {
    root.querySelectorAll("input[type=range]").forEach((inp) => {
      const out = inp.nextElementSibling;
      const read = () => {
        const v = Number(inp.value);
        if (inp.dataset.d) {
          const k = inp.dataset.d, r = DESIGN_RANGE[k];
          design[k] = Math.round(Math.round(v / r.step) * r.step * 10) / 10;
          out.textContent = fmtD(k, design[k]);
          view.setDesign(design);
          screens.lastDesign = { ...design };
        } else if (inp.dataset.q) {
          const k = inp.dataset.q, r = PARTS_RANGE[k];
          store.parts[k] = Math.round((r.min + Math.round((v - r.min) / r.step) * r.step) * 1e6) / 1e6;
          out.textContent = r.fmt(store.parts[k]);
          $(".ls-dot").hidden = isBaselineParts(store.parts);
          $('[data-act="parts-reset"]').hidden = isBaselineParts(store.parts);
        } else if (inp.dataset.k === "payload") {
          payload = Math.round(v * 10) / 10; screens.labPayload = payload;
          out.textContent = `${payload.toFixed(1)} kg`;
          return;   // the 3D flight only: the simulation is unchanged
        } else {
          if (!preset().free) return;
          const k = inp.dataset.k;
          store.free[k] = k === "offset" ? Math.round(v * 100) / 100 : v;
          if (k === "ambient") screens.labAmbient = v;
          out.textContent = condText[k](store.free[k]);
        }
        changed();
      };
      inp.addEventListener("input", read);
      inp.addEventListener("change", () => { read(); if (inp.dataset.d) paintChips(); });
    });
  }
  wireRanges($(".ls-fly"));
  wireRanges($(".ls-sink"));
  wireRanges($('.ls-pane[data-pane="parts"]'));
  const wireReset = () => $('[data-act="parts-reset"]').addEventListener("click", () => {
    store.parts = { ...BASELINE_PARTS };
    const pane = $('.ls-pane[data-pane="parts"]'); pane.innerHTML = partsHtml(); wireRanges(pane); wireReset();
    $(".ls-dot").hidden = true;
    pane.querySelector("input")?.focus({ preventScroll: true });
    changed();
  });
  wireReset();
  $$(".ls-cond [data-pane][role=tab]").forEach((b) => b.addEventListener("click", () => {
    store.pane = b.dataset.pane;
    $$(".ls-cond [role=tab]").forEach((x) => x.setAttribute("aria-selected", x === b));
    $$(".ls-cond .ls-pane").forEach((p) => { p.hidden = p.dataset.pane !== store.pane; });
  }));
  $$(".ls-preset").forEach((b) => b.addEventListener("click", () => {
    if (store.preset === b.dataset.p) return;
    store.preset = b.dataset.p;
    $$(".ls-preset").forEach((x) => x.setAttribute("aria-checked", x === b));
    paintConditions(); paintChips(); changed();
  }));
  $$("[data-flow]").forEach((b) => b.addEventListener("click", () => {
    store.flow = b.dataset.flow;
    $$("[data-flow]").forEach((x) => x.setAttribute("aria-checked", x === b));
    draw();
  }));
  $('[data-act="go"]').addEventListener("click", () => {
    screens.lastDesign = { ...design };
    const c = cond();
    screens.actions.startMission(mission, { strategy: c.strategy, ambient: c.ambient, payload, design: { ...design } });
  });

  // ------------------------------------------------ runs
  // play: the run on screen and how far it has played (seconds)
  let play = null;        // { run, cursor, paused, pop }
  let hover = null;
  const findRun = () => store.runs.find((r) => r.id === store.shown) ?? null;

  function simulate(inp, events) {
    try { return { result: runFlightTest({ ...inp, events }), error: null }; }
    catch (e) { return { result: null, error: e instanceof RangeError || /laminar|range/i.test(e.message) ? e.message : String(e) }; }
  }
  function newRun() {
    const inp = inputs();
    const last = findRun();
    let run;
    if (last && sameInputs(last.inputs, inp)) {
      // the same experiment again: a fresh flight (the website re-initialises, dropping commands)
      run = last; run.events = []; run.failed = false; run.complete = false;
      Object.assign(run, simulate(inp, []));
    } else {
      run = { id: store.nextId++, preset: store.preset, code: preset().code, inputs: inp, events: [], failed: false, ...simulate(inp, []) };
      // keep the one being replaced on the chart as the comparison
      if (last) { store.overlay.clear(); store.overlay.add(last.id); }
      store.runs.push(run);
      while (store.runs.length > MAX_RUNS) { const gone = store.runs.shift(); store.overlay.delete(gone.id); }
    }
    store.shown = run.id;
    return run;
  }
  function finish(run) {
    run.complete = true;
    if (!run.result) return;
    const b = store.best[run.preset], s = run.result.score.total, ok = run.result.feasible;
    if (!b || (ok && !b.passed) || (ok === b.passed && s > b.score)) store.best[run.preset] = { score: s, passed: ok };
    const tile = $(`.ls-preset[data-p="${run.preset}"]`);
    tile.querySelector(".ls-best")?.remove();
    tile.querySelector(".ls-code").insertAdjacentHTML("afterend", bestHtml(run.preset));
  }

  // Play from `from` to the end (or to FT-03's cooling loss), ~2 s for a whole flight.
  function start(run, from = 0) {
    cancelAnimationFrame(raf);
    closePop();
    if (!run.result) { play = { run, cursor: 0, done: true }; draw(); return; }
    const T = run.result.durationS;
    const fail = presetById(run.preset).failureAt;
    const stopAt = fail != null && !run.failed && from < fail ? fail : T;
    play = { run, cursor: from, done: false };
    const go = (cursor) => {
      play.cursor = cursor;
      if (cursor >= stopAt) {
        play.cursor = stopAt;
        if (stopAt < T) {   // FT-03: the cooling fails here; the operator may answer
          run.failed = true;
          run.events = intervene(run.events, stopAt, 0, T);
          Object.assign(run, simulate(run.inputs, run.events));
          play.paused = true;
          draw();
          openPop(stopAt, true);
          return;
        }
        play.done = true; finish(run); draw(); return;
      }
      draw();
    };
    if (reducedMotion()) { go(stopAt); return; }
    const t0 = performance.now(), span = Math.max(250, (PLAY_MS * (stopAt - from)) / T);
    const tick = (now) => {
      const f = Math.min(1, Math.max(0, (now - t0) / span));   // a frame time can predate t0
      go(from + (stopAt - from) * f);
      if (f < 1 && !play.done && play.cursor < stopAt) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  // ------------------------------------------------ interventions (the website's "Apply cooling intervention")
  const pop = $(".ls-pop");
  function openPop(t, failure = false) {
    const run = play?.run;
    if (!run?.result) return;
    t = Math.max(0, Math.min(run.result.durationS - 1, Math.round(t)));
    const now = run.result.samples[t].fan;
    pop.innerHTML = `<div class="ls-pop-h">${failure ? `<b class="warn">${icon("warn", "ico")}Cooling lost</b>` : `<b>Fans from here</b>`}<span>${fmtClock(t)}</span>
        <button class="ls-x" data-pop="close" aria-label="Close">${icon("close", "ico")}</button></div>
      <div class="ls-seg" role="radiogroup" aria-label="Fan command">${FAN_STEPS.map((f) => `<button role="radio" data-fan="${f}" aria-checked="${!failure && Math.abs(now - f) < 1e-9}">${fanText(f)}</button>`).join("")}</div>
      ${failure ? `<button class="ls-link" data-pop="continue">Continue without fans</button>` : ""}`;
    pop.hidden = false;
    const { X } = geom.temps;
    const plotW = cv.temps.clientWidth, x = X(t);
    pop.style.left = `${Math.max(4, Math.min(plotW - pop.offsetWidth - 4, x - pop.offsetWidth / 2))}px`;
    pop.dataset.t = t;
    pop.querySelectorAll("[data-fan]").forEach((b) => b.addEventListener("click", () => {
      run.events = intervene(run.events, t, Number(b.dataset.fan), run.result.durationS);
      run.failed = true;   // FT-03: answered; the loss doesn't happen again
      Object.assign(run, simulate(run.inputs, run.events));
      start(run, t);
    }));
    pop.querySelector('[data-pop="close"]').addEventListener("click", () => { closePop(); if (failure) start(run, t); });
    pop.querySelector('[data-pop="continue"]')?.addEventListener("click", () => start(run, t));
    pop.querySelector("[data-fan]").focus({ preventScroll: true });
  }
  function closePop() { pop.hidden = true; }

  // ------------------------------------------------ drawing
  const geom = {};
  function changed() {
    // the inputs no longer match the run on screen: show the setup, ready to run
    cancelAnimationFrame(raf); closePop();
    const run = findRun();
    // back to the inputs of a finished run: show it again; a run left half-played is not shown as finished
    if (run && run.complete && sameInputs(run.inputs, inputs())) play = { run, cursor: run.result?.durationS ?? 0, done: true };
    else play = null;
    draw();
  }

  function seriesFor(run, upto) {
    const S = run.result.samples;
    return PARTS_T.map(([k]) => ({ data: S, get: (p) => p[k], color: COLORS[k], width: k === "sink" ? 1.5 : 2, upto }));
  }
  // earlier runs drawn dotted for comparison; with nothing on screen, the last run too
  const overlayIds = () => { const ids = new Set(store.overlay); if (!play && store.shown != null) ids.add(store.shown); if (play) ids.delete(play.run.id); return ids; };
  function overlays(T, keys) {
    const out = [], ids = overlayIds();
    for (const r of store.runs) {
      if (!ids.has(r.id) || !r.result) continue;
      for (const [k, color] of keys) out.push({ data: r.result.samples, get: (p) => (k === "soc" ? 100 * p.soc : p[k]), color, width: 1.5, dash: [2, 4], alpha: 0.7, endLabel: `#${r.id}` });
    }
    return out;
  }

  function draw() {
    const p = preset(), inp = inputs();
    const run = play?.run ?? null, res = run?.result ?? null;
    const T = res?.durationS ?? Math.round(inp.durationMin * 60);
    const cursor = play ? (play.done ? T : play.cursor) : null;
    const upto = cursor == null ? 0 : Math.floor(cursor) + 1;
    // header
    $(".ls-title").textContent = p.free ? "Free simulation" : `${p.code} · ${p.name}`;
    $(".ls-desc").textContent = p.description;
    $(".ls-clock b").textContent = fmtClock(cursor ?? 0);
    $(".ls-clock span").textContent = `/ ${fmtClock(T)}`;
    // phases: width = time, height = throttle (the load profile)
    const phases = res?.phases ?? null;
    const ph = phases ?? testPhases(T, inp.offset);
    $(".ls-phases").innerHTML = ph.map((x) => {
      const active = cursor != null && x.start <= cursor && (cursor < x.end || (cursor >= T && x === ph[ph.length - 1]));
      return `<i class="${active ? "on" : ""}" style="flex:${x.end - x.start};--h:${((x.throttle - 0.4) / 0.6 * 100).toFixed(0)}%" title="${x.name} · ${Math.round(x.throttle * 100)} % throttle"></i>`;
    }).join("") + (cursor != null && cursor < T ? `<b class="ls-head" style="left:${(cursor / T * 100).toFixed(2)}%"></b>` : "");
    const cur = ph.find((x) => cursor != null && x.start <= cursor && cursor < x.end) ?? (cursor >= T ? ph[ph.length - 1] : null);
    $(".ls-phase").textContent = cur ? `${cur.name} · ${Math.round(cur.throttle * 100)} %` : `${ph.length} phases`;
    const runBtn = $('[data-act="run"]');
    runBtn.classList.toggle("ready", !run);

    // temperatures
    const lim = { battery: 55, esc: 85, motor: 80 };
    let lo = Math.min(inp.ambient, res ? Math.min(...res.samples.map((s) => Math.min(s.battery, s.esc, s.motor, s.sink))) : inp.ambient);
    let hi = Math.max(100, res ? res.peak.esc + 5 : 0, res ? res.peak.motor + 5 : 0);
    for (const r of store.runs) if (overlayIds().has(r.id) && r.result) hi = Math.max(hi, r.result.peak.esc + 5);
    lo = Math.floor(lo / 10) * 10; hi = Math.ceil(hi / 10) * 10;
    const evs = (res?.events ?? []).map((e) => ({ t: e.t, label: presetById(run.preset).failureAt === e.t && e.fan === 0 ? "Cooling lost" : `Fans ${fanText(e.fan)}` }));
    const ov = (keys) => overlays(T, keys);
    geom.temps = plot(cv.temps, {
      T, lo, hi, ticks: (n) => niceTicks(lo, hi, n), fmtY: (v) => `${v}°`,
      limits: [{ v: lim.esc, color: COLORS.esc, label: "ESC 85°" }, { v: lim.motor, color: COLORS.motor, label: "Motor 80°" }, { v: lim.battery, color: COLORS.battery, label: "Battery 55°" }],
      events: evs, eventLabels: true,
      series: [...ov([["esc", COLORS.esc]]), ...(res ? seriesFor(run, upto) : [])],
      cursor, hover: res && hover != null && hover <= (cursor ?? T) ? hover : null,
    });
    $(".ls-temps .ls-legend").innerHTML = PARTS_T.map(([k, n]) => `<span><i style="--c:${COLORS[k]}"></i>${n}${res && cursor != null ? ` <b>${res.samples[Math.min(T, Math.floor(hover ?? cursor))][k].toFixed(0)}°</b>` : ""}</span>`).join("")
      + (store.runs.some((r) => overlayIds().has(r.id) && r.result) ? `<span class="muted"><i class="dot" style="--c:${COLORS.esc}"></i>earlier ESC</span>` : "");
    $(".ls-hint").textContent = res && play?.done ? "Click the chart to change the fans from that moment" : "";
    cv.temps.setAttribute("aria-label", res ? `Temperatures over ${fmtClock(T)}: ESC peak ${res.peak.esc.toFixed(1)} °C, motor ${res.peak.motor.toFixed(1)} °C, battery ${res.peak.battery.toFixed(1)} °C` : "Temperatures (not run yet)");
    const ready = $(".ls-ready");
    if (!run) ready.hidden = true;   // ready to run: the Run button above glows
    else if (!res) { ready.hidden = false; ready.innerHTML = `<p class="ls-err">${icon("warn", "ico")}The model can't simulate this setup: ${esc(run.error)}</p>`; }
    else ready.hidden = true;

    // battery charge with the 20 % reserve
    const socs = [100, ...(res ? res.samples.map((s) => 100 * s.soc) : []), ...store.runs.filter((r) => overlayIds().has(r.id) && r.result).flatMap((r) => r.result.samples.filter((s) => s.t <= T).map((s) => 100 * s.soc))];
    const cLo = Math.min(0, Math.floor(Math.min(...socs) / 20) * 20);
    geom.charge = plot(cv.charge, {
      T, lo: cLo, hi: 100, ticks: (n) => niceTicks(cLo, 100, n), fmtY: (v) => `${v}%`, right: 30,
      limits: [], events: res?.events ?? [],
      series: [{ data: [{ t: 0 }, { t: T }], get: () => 20, color: COLORS.reserve, width: 1.2, dash: [5, 4], alpha: 0.9 },
        ...ov([["soc", COLORS.charge]]), ...(res ? [{ data: res.samples, get: (p) => 100 * p.soc, color: COLORS.charge, upto }] : [])],
      cursor, hover: res && hover != null && hover <= (cursor ?? T) ? hover : null,
    });
    // heat made vs heat rejected (her energy balance), or the fan command (her FIG. 03)
    if (store.flow === "heat") {
      const hiW = res ? Math.max(...res.samples.map((s) => Math.max(s.heatW, s.rejectedW))) : 200;
      const step = niceTicks(0, hiW, 2)[1], topW = Math.ceil((hiW * 1.04) / step) * step;   // a round top above the peak
      geom.flow = plot(cv.flow, {
        T, lo: 0, hi: topW, ticks: (n) => niceTicks(0, topW, n), fmtY: (v) => `${v}`, right: 30, events: res?.events ?? [],
        series: res ? [{ data: res.samples, get: (p) => p.heatW, color: COLORS.heat, upto }, { data: res.samples, get: (p) => p.rejectedW, color: COLORS.rejected, width: 1.5, upto }] : [],
        cursor, hover: res && hover != null && hover <= (cursor ?? T) ? hover : null,
      });
      $(".ls-flow .ls-legend").innerHTML = `<span><i style="--c:${COLORS.heat}"></i>Heat made</span><span><i style="--c:${COLORS.rejected}"></i>to the air</span><span class="muted">W</span>`;
    } else {
      geom.flow = plot(cv.flow, {
        T, lo: 0, hi: 100, ticks: [0, 50, 100], fmtY: (v) => `${v}%`, right: 30, events: res?.events ?? [],
        series: res ? [{ data: res.samples, get: (p) => 100 * p.fan, color: COLORS.fan, upto }] : [],
        cursor, hover: res && hover != null && hover <= (cursor ?? T) ? hover : null,
      });
      $(".ls-flow .ls-legend").innerHTML = `<span><i style="--c:${COLORS.fan}"></i>Fan command</span>`;
    }
    paintVerdict(run, cursor);
    paintRuns();
  }

  function paintVerdict(run, cursor) {
    const box = $(".ls-verdict");
    const res = run?.result;
    const done = !!(res && play?.done);
    const p = preset();
    if (!done) {
      box.className = "ls-verdict idle";
      const paused = run && res && play?.paused;
      box.innerHTML = `<div class="ls-stamp ${paused ? "near" : "idle"}"><b>${run ? (res ? (paused ? "Cooling lost" : "Flying…") : "Can't simulate") : "Ready"}</b><span>${paused ? `Paused at ${fmtClock(cursor ?? 0)}: pick a fan command or continue` : run && res ? `${fmtClock(cursor ?? 0)} of ${fmtClock(res.durationS)}` : "Run the simulation to score it"}</span></div>
        <div class="ls-score"><div class="ls-total"><b>–</b><span>/100</span></div>${scoreBars(null)}</div>
        <div class="ls-nums">${numsHtml(null, p)}</div>`;
      return;
    }
    const v = res.violations[0];
    const caution = res.feasible && res.minMargin < 5;
    box.className = `ls-verdict ${res.feasible ? "pass" : "fail"}`;
    box.innerHTML = `
      <div class="ls-stamp ${res.feasible ? (caution ? "near" : "ok") : "bad"}">
        <b>${res.feasible ? "Test complete" : "Test failed"}</b>
        <span>${v ? `${esc(v.name)} at ${fmtClock(v.t)} · ${v.part === "Reserve" ? `${v.worst.toFixed(1)} %` : `${v.worst.toFixed(1)} °C`} (limit ${v.part === "Reserve" ? `${v.limit} %` : `${v.limit} °C`})`
          : caution ? `Within every limit, but under 5 °C to spare` : "Every limit held"}</span>
        ${v ? "" : `<em>Peaks: ESC ${res.peak.esc.toFixed(1)} °C · motor ${res.peak.motor.toFixed(1)} °C · battery ${res.peak.battery.toFixed(1)} °C</em>`}
        ${v ? `<em title="${esc(RECOMMENDATION[v.part])}">${esc(RECOMMENDATION[v.part].split(". ")[0].replace(/\.$/, ""))}.</em>` : ""}
      </div>
      <div class="ls-score"><div class="ls-total"><b>${res.score.total}</b><span>/100</span></div>${scoreBars(res)}</div>
      <div class="ls-nums">${numsHtml(res, p)}</div>`;
  }
  const scoreBars = (res) => {
    const rows = [["Margin", "thermal", 50, "Thermal margin: 15 °C or more to spare scores all 50"], ["Reserve", "reserve", 30, "Charge left: 50 % or more scores all 30"], ["Fan saving", "cooling", 20, "Fan energy saved against fans always on: Max saves nothing, so it scores 0"]];
    return `<div class="ls-bars">${rows.map(([n, k, max, tip]) => {
      const v = res ? res.score[k] : 0;
      return `<div class="ls-bar ${res && !res.feasible ? "void" : ""}" title="${tip}"><span>${n}</span><i><s style="width:${(v / max * 100).toFixed(1)}%"></s></i><b>${res ? Math.round(v) : "–"}<small>/${max}</small></b></div>`;
    }).join("")}${res && !res.feasible ? `<p class="ls-zero">Any violation scores zero</p>` : ""}</div>`;
  };
  const numsHtml = (res, p) => {
    const row = (k, v, cls = "") => `<div class="${cls}"><span>${k}</span><b>${v}</b></div>`;
    const totalG = res ? res.sinkMassG : 4 * (checkDesign(design).sinkMassG ?? NaN);
    return (p.massTargetG ? row(`Heat sinks · goal ≤ ${p.massTargetG} g`, `${Number.isFinite(totalG) ? totalG.toFixed(1) : "–"} g ${res ? (totalG <= p.massTargetG + 1e-9 && res.feasible ? "✓" : "✕") : ""}`, res ? (totalG <= p.massTargetG + 1e-9 && res.feasible ? "ok" : "bad") : "") : "")
      + row("Closest to a limit", res ? `${res.minMargin.toFixed(1)} °C` : "–", res && res.minMargin < 0 ? "bad" : "")
      + row("Charge left", res ? `${res.finalSocPercent.toFixed(1)} %` : "–", res && res.finalSocPercent < 20 ? "bad" : "")
      + (p.massTargetG ? "" : row("Fan energy", res ? `${(res.coolingWh * 1000).toFixed(res.coolingWh < 0.01 ? 1 : 0)} mWh` : "–"));
  };

  function paintRuns() {
    const box = $(".ls-runs");
    if (!store.runs.length) { box.innerHTML = ""; return; }
    box.innerHTML = `<span class="ls-runs-k">Runs</span>${store.runs.slice().reverse().map((r) => {
      const now = play?.run.id === r.id, on = now || overlayIds().has(r.id);
      const s = !r.complete ? (now && !play.done ? "…" : "–") : r.result ? (r.result.feasible ? `${r.result.score.total}` : "fail") : "–";
      return `<button class="ls-runchip ${now ? "now" : ""} ${r.complete && r.result ? (r.result.feasible ? "ok" : "bad") : ""}" data-run="${r.id}" aria-pressed="${on}" ${now ? 'aria-current="true"' : ""}
        title="${esc(`${r.code}: ${r.inputs.ambient} °C, ${r.inputs.durationMin} min, load ${offsetText(r.inputs.offset)}, ${STRATEGY_INFO[r.inputs.strategy].short} fans, ${r.inputs.design.n_fins} fins × ${r.inputs.design.fin_height_mm} mm, ${r.inputs.design.pad_thickness_mm.toFixed(1)} mm pad${isBaselineParts(r.inputs.parts) ? "" : ", custom parts"}${r.events.length ? `, ${r.events.length} fan command${r.events.length > 1 ? "s" : ""}` : ""}`)}">
        <i class="${now ? "solid" : "dot"}"></i>#${r.id} ${esc(r.code)} <b>${s}</b></button>`;
    }).join("")}`;
    box.querySelectorAll(".ls-runchip:not(.now)").forEach((b) => b.addEventListener("click", () => {
      const id = Number(b.dataset.run);
      if (overlayIds().has(id)) { store.overlay.delete(id); if (!play && id === store.shown) store.shown = null; } else store.overlay.add(id);
      draw();
    }));
  }

  // ------------------------------------------------ hover + click on the charts
  const tips = {};
  for (const [k, c] of Object.entries(cv)) {
    const tip = c.parentElement.querySelector(".ls-tip");
    tips[k] = tip;
    c.addEventListener("pointermove", (e) => {
      const run = play?.run; if (!run?.result || !geom[k]) return;
      const r = c.getBoundingClientRect();
      const t = Math.round(geom[k].tAt(e.clientX - r.left));
      const limit = play.done ? run.result.durationS : Math.floor(play.cursor);
      if (t > limit) { hover = null; tip.hidden = true; draw(); return; }
      hover = t; draw();
      const s = run.result.samples[t];
      const rows = k === "temps" ? PARTS_T.map(([kk, n]) => [COLORS[kk], n, `${s[kk].toFixed(1)} °C`])
        : k === "charge" ? [[COLORS.charge, "Charge", `${(100 * s.soc).toFixed(1)} %`]]
          : store.flow === "heat" ? [[COLORS.heat, "Heat made", `${s.heatW.toFixed(1)} W`], [COLORS.rejected, "To the air", `${s.rejectedW.toFixed(1)} W`], ["transparent", "Stored", `${(s.heatW - s.rejectedW).toFixed(1)} W`]]
            : [[COLORS.fan, "Fans", `${Math.round(100 * s.fan)} %`], ["transparent", "Fan power", `${s.coolingW.toFixed(2)} W`]];
      tip.innerHTML = `<b>${fmtClock(t)}</b>${rows.map(([col, n, v]) => `<div><i style="--c:${col}"></i>${n}<span>${v}</span></div>`).join("")}`;
      tip.hidden = false;
      const x = geom[k].X(t);
      tip.style.left = `${x + 14 + tip.offsetWidth > c.clientWidth ? x - 14 - tip.offsetWidth : x + 14}px`;
    });
    c.addEventListener("pointerleave", () => { hover = null; tip.hidden = true; draw(); });
  }
  cv.temps.addEventListener("click", (e) => {
    const run = play?.run;
    if (!run?.result || !play.done) return;
    const r = cv.temps.getBoundingClientRect();
    openPop(geom.temps.tAt(e.clientX - r.left));
  });

  // ------------------------------------------------ run button
  function runNow() { const run = newRun(); paintRuns(); start(run, 0); }
  $('[data-act="run"]').addEventListener("click", runNow);
  el.addEventListener("keydown", (e) => { if (e.key === "Escape" && !pop.hidden) { e.stopPropagation(); pop.querySelector('[data-pop="close"]').click(); } });

  // redraw the charts when their size changes (window resize)
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => draw()) : null;
  ro?.observe(cv.temps);

  paintConditions();
  paintChips();
  // the run on screen when the lab was left, if it still matches; a first visit shows one at once
  const prev = findRun();
  if (prev && prev.complete && sameInputs(prev.inputs, inputs())) play = { run: prev, cursor: prev.result?.durationS ?? 0, done: true };
  else if (!store.runs.length) { const run = newRun(); play = { run, cursor: run.result?.durationS ?? 0, done: true }; finish(run); }
  draw();

  // test handle
  screens.lab = {
    store, inputs, run: runNow, play: () => play && { id: play.run.id, cursor: play.cursor, done: play.done },
    current: () => findRun(),
  };
}
