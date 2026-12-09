// ============================================================
// Level setup: what "Begin" opens. Three columns:
//   the job      conditions, hand-over or warm-up state, rivals or
//                orders, the three stars, pilot tips
//   your setup   the fan setting (each option shows what it does on
//                THIS level: the ESC peak and the fan energy of an
//                autopilot flight with it) and the four ESC heat sinks
//                (the website's three design inputs, a 3D view, one
//                live trade-off line per slider, the mass of the four
//                sinks against the baseline and FT-05's 95.04 g target)
//   test flight  the autopilot flies the level with your setup
//                (src/sim/trial.js): temperatures against the limits,
//                peaks, battery left, delivered or which part cut out.
// Start flight is never blocked by the test flight; only a heat sink
// the model refuses (laminar limit) can't be flown.
// ============================================================

import { makeParams } from "../physics/params.js";
import { hoverThrottle } from "../physics/flight.js";
import { heatsinkCooling } from "../physics/thermal.js";
import { tempToCss } from "../render/thermalColor.js";
import { PART_COLORS } from "./partColors.js";
import { RIVALS } from "../sim/ai.js";
import { loadedPayload } from "../sim/missions.js";
import { prewarmState } from "../sim/session.js";
import { DESIGN_RANGE, BASELINE_DESIGN, checkDesign, isBaseline, designParams } from "../sim/design.js";
import { hoverPoint } from "../sim/explain.js";
import { FT05 } from "../sim/flightTest.js";
import { cachedTrial, peekTrial, trialKey } from "../sim/trial.js";
import { STRATEGY_INFO, fmtClock } from "./hud.js";
import { fanModes } from "./droneDiagram.js";
import { mountSinkView } from "./sinkView3d.js";
import { icon } from "./icons.js";
import { playDidYouKnow } from "./cutscene.js";
import { hasDidYouKnow } from "../sim/didyouknow.js";

const FAN_ORDER = ["Passive", "Optimized", "Continuous", "Adaptive"];
const SERIES = [["esc", PART_COLORS.esc, "ESC"], ["motor", PART_COLORS.motor, "Motor"], ["battery", PART_COLORS.battery, "Battery"]];
const PLAY = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>`;
const TURN = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 11-2.3-5.7M20 4v4h-4"/></svg>`;
const mwh = (wh) => { const x = wh * 1000; return x < 0.05 ? "0" : x < 10 ? x.toFixed(1) : x.toFixed(0); };
const fmtD = (k, v) => (k === "pad_thickness_mm" ? v.toFixed(1) : String(v));
const MASS_LO = 80, MASS_HI = 190;                 // g, four sinks (the valid grid spans 86-181 g)
const BASE_G = 4 * checkDesign(BASELINE_DESIGN).sinkMassG;

// h in the fin channels with the fans at half speed (the most Auto asks for)
function finH(P) { try { return heatsinkCooling(60, 35, 0.5, P.system, P.fan, P.heatsink).h; } catch { return NaN; } }

// What a trial says in a few words: "Delivered 3:49" / "ESC cut out 2:12"
export function trialWords(r) {
  if (r.passed) return { ok: true, head: `Delivered in ${fmtClock(r.time)}` };
  if (r.failure?.kind === "battery") return { ok: false, head: `Battery reserve hit at ${fmtClock(r.failure.t)}` };
  if (r.failure) return { ok: false, head: r.failure.t < 1 ? `${r.failure.component} already over ${r.failure.limit} °C at take-off` : `${r.failure.component} cut out at ${fmtClock(r.failure.t)}` };
  return { ok: false, head: "Out of time" };
}

export function levelSetup(screens, mission, { progress, kicker, ftTag }) {
  const { ambient, payload } = mission;
  let strategy = mission.defaultStrategy;
  let design = { ...(screens.setupDesign ?? BASELINE_DESIGN) };
  let tutorial = mission.id === "first-delivery" && !progress.tutorialDone();
  let tested = null;          // trial key of the last test flight shown
  let gen = 0;                // background fan runs: bumped to cancel stale ones
  let timer = 0, anim = 0;
  const best = progress.best(mission.id)?.stars ?? 0;
  const dKey = () => (isBaseline(design) ? null : { ...design });

  // ---------------------------------------------------------------- the job
  const P = makeParams({ system: { payload_mass: payload } });
  // hover throttle with the parcel aboard (a delivery level takes off empty)
  const hover = Math.round(hoverThrottle(makeParams({ system: { payload_mass: loadedPayload(mission) } })) * 100);
  const hex = (c) => `#${c.toString(16).padStart(6, "0")}`;
  const tile = (value, unit, label, cls = "", style = "") => `<div class="bf-tile ${cls}" ${style}><b>${value}${unit ? `<small>${unit}</small>` : ""}</b><span>${label}</span></div>`;
  const gated = !!mission.delivery && mission.route.gates.length > 0, parcel = gated ? mission.delivery.orders[0] : null;
  const stopName = (id) => mission.route.stops?.find((s) => s.id === id)?.name ?? id;
  const tiles = [
    tile(ambient, "°C", "Air", ambient >= 35 ? "hot" : ambient <= 18 ? "cool" : "", `style="--t:${tempToCss(ambient)}"`),
    // a gate level carries one parcel: its tile says what is aboard after the pickup
    gated ? tile(loadedPayload(mission).toFixed(1), "kg", "With parcel", "", `title="${parcel.item}, +${parcel.mass} kg: ${stopName(parcel.from)} → ${stopName(parcel.to)}"`)
      : tile(payload.toFixed(1), "kg", mission.delivery ? "Empty pod" : "Load"),
    tile(hover, "%", mission.delivery ? "Hover, loaded" : "Hover throttle", hover >= 70 ? "hot" : ""),
    mission.coolingCharge ? tile(Math.round(mission.coolingCharge * 1000), "mWh", "Cooling charge", "charge")
      : mission.laps ? tile(mission.laps, "", "Laps") : mission.quiz?.length ? tile(mission.quiz.length, "", "Quiz gates")
        : mission.route.gates.length ? tile(mission.route.gates.length, "", "Gates")
          : mission.delivery ? tile(mission.delivery.orders.length, "", "Orders") : "",
  ].join("");
  const rivals = mission.rivals.length ? `<div class="bf-label">Rivals</div><div class="bf-rivals su-rivals">${mission.rivals.map((k) => {
    const r = RIVALS[k];
    return `<div class="bf-rival" title="${r.blurb}"><span class="bf-av" style="--c:${hex(r.color)}">${r.name[0]}</span><b>${r.name}</b><span class="bf-fan">Fans ${STRATEGY_INFO[r.strategy].short.toLowerCase()}</span></div>`;
  }).join("")}</div>` : "";
  // (Dinner Rush's orders; a gate level's one parcel is in the tiles and the brief)
  const orders = mission.delivery && !gated ? `<div class="bf-label">Orders</div><ul class="bf-orders">${mission.delivery.orders.map((o) =>
    `<li title="${stopName(o.from)} → ${stopName(o.to)}"><b>+${o.mass.toFixed(1)} kg</b><span class="bf-item">${o.item}</span><span class="bf-route">${stopName(o.from)} → ${stopName(o.to)}</span></li>`).join("")}</ul>` : "";
  const warmUp = !!(mission.prewarm && mission.rivals.length);
  const relayHtml = () => {
    if (!mission.prewarm) return "";
    const w = prewarmState(mission.prewarm, { payload, ambient, design: dKey() });
    const [tb, te, tm] = w.y.slice(0, 3);
    const t = (v, name, lim) => `<div class="bf-mini ${v >= lim ? "over" : ""}" style="--t:${tempToCss(v)}"><b>${v.toFixed(0)}<small>°C</small></b><span>${name}</span></div>`;
    return `${t(te, "ESC", P.esc.temp_limit)}${t(tm, "Motor", P.motor.temp_limit)}${t(tb, "Battery", P.battery.temp_limit)}<div class="bf-mini charge"><b>${Math.round(w.soc * 100)}<small>%</small></b><span>Charge</span></div>`;
  };
  const relay = mission.prewarm ? `<div class="bf-label">${warmUp ? "Warm-up lap" : "Hand-over"} <span class="lab-tag">${Math.round(mission.prewarm.seconds / 60)} min ${warmUp ? "flown" : "already flown"}</span></div><div class="bf-relay">${relayHtml()}</div>` : "";
  const tips = mission.brief.slice(1);

  // ---------------------------------------------------------------- setup
  // what each setting does and costs, from the model's controllers and fan law
  const MODES = fanModes(P);
  const fanNote = () => {
    const extra = mission.fanFailAfter !== undefined ? ` They fail ${mission.fanFailAfter} s after take-off.`
      : mission.coolingCharge ? ` They run on a ${Math.round(mission.coolingCharge * 1000)} mWh charge.` : "";
    return `${MODES[strategy].what} · ${MODES[strategy].cost}. The fans blow through the ESC heat sinks: they cool the ESCs only, never the motors or the battery.${extra}`;
  };
  const fanBtn = (n) => {
    const info = STRATEGY_INFO[n];
    return `<button class="choice su-fan" role="radio" data-s="${n}" aria-pressed="${n === strategy}" aria-checked="${n === strategy}" title="${info.text}">
      <span class="sf-name"><kbd>${info.key}</kbd>${info.short}<small class="sf-cost">${MODES[n].cost}</small></span>
      <span class="sf-what">${MODES[n].tag}</span>
      <span class="sf-bar"><i></i></span>
      <span class="sf-esc">…</span><span class="sf-wh"></span></button>`;
  };
  const sliderRow = (k) => {
    const r = DESIGN_RANGE[k];
    return `<div class="su-row"><label class="slider"><span>${r.label}</span><input type="range" min="${r.min}" max="${r.max}" step="${r.step}" value="${design[k]}" data-d="${k}"><output>${fmtD(k, design[k])}${r.unit ? " " + r.unit : ""}</output></label><p class="su-why" data-why="${k}"></p></div>`;
  };
  const markAt = (g) => `${(100 * (Math.min(MASS_HI, Math.max(MASS_LO, g)) - MASS_LO)) / (MASS_HI - MASS_LO)}%`;

  const el = screens.show(`
    <header class="bf-head">
      <button class="icon-btn small" data-act="back" aria-label="Back to the map" data-tip="Back">${icon("back", "ico")}</button>
      <div>
        <div class="su-kick"><span class="bf-kicker">${kicker}</span>${ftTag}</div>
        <h2>${mission.title}</h2>
      </div>
      ${hasDidYouKnow(mission) ? `<button class="btn small su-dyk" data-act="dyk" title="Replay this level's Did you know? cards">${icon("book", "ico")}Did you know?</button>` : ""}
    </header>
    <p class="bf-goal">${mission.brief[0] ?? mission.tagline}</p>
    <div class="su-grid">
      <section class="bf-col su-job">
        <div class="bf-tiles su-tiles">${tiles}</div>
        ${relay}${rivals}${orders}
        <div class="bf-label">Stars</div>
        <ul class="bf-stars">${mission.stars.map((g, k) => `<li class="${k < best ? "got" : ""}"><span class="st">★</span>${g.label}</li>`).join("")}</ul>
        ${tips.length ? `<details class="bf-tips"><summary>${icon("book", "ico")}Pilot tips <span>${tips.length}</span></summary><ul>${tips.map((b) => `<li>${b}</li>`).join("")}</ul></details>` : ""}
        ${mission.id === "first-delivery" ? `<label class="bf-toggle"><span><b>Step-by-step tutorial</b><i>Shows every control as you fly</i></span><input type="checkbox" data-k="tutorial" ${tutorial ? "checked" : ""}><span class="bf-switch" aria-hidden="true"></span></label>` : ""}
      </section>
      <section class="bf-col su-setup">
        <div class="bf-label">Fans <span class="lab-tag su-esc-only">cool the ESCs only</span><span class="su-sub">ESC peak · fan energy on this level</span></div>
        <div class="bf-fans su-fans" role="radiogroup" aria-label="Fan setting">${FAN_ORDER.map(fanBtn).join("")}</div>
        <p class="bf-note" aria-live="polite">${fanNote()}</p>
        <div class="bf-label su-sink-label">Heat sinks <span class="lab-tag su-kind"></span><button class="su-reset" data-act="reset" aria-label="Back to the baseline heat sink">${TURN}Baseline</button></div>
        <div class="su-sink">
          <div class="sink3d su-sink3d"><span class="sink3d-tag" title="Drag to turn it">${TURN}360°</span></div>
          <div class="su-sliders">${Object.keys(DESIGN_RANGE).map(sliderRow).join("")}</div>
        </div>
        <div class="su-mass">
          <div class="su-mass-top"><span>Four sinks</span><b class="su-g"></b><span class="su-dg"></span><span class="su-lift"></span></div>
          <div class="su-bar"><i></i>
            <span class="su-mark ft" style="left:${markAt(FT05.massTargetG)}" title="Victoria's FT-05, Every gram counts"><em>FT-05 ${FT05.massTargetG} g</em></span>
            <span class="su-mark base" style="left:${markAt(BASE_G)}"><em>baseline ${BASE_G.toFixed(1)} g</em></span>
          </div>
        </div>
        <p class="design-bad" role="alert" hidden></p>
      </section>
      <section class="bf-col su-test">
        <div class="bf-label su-test-label">Test flight <span class="su-sub">autopilot, your setup</span></div>
        <div class="su-legend">${SERIES.map(([, c, n]) => `<span style="--c:${c}">${n}</span>`).join("")}<span class="lim">limits</span></div>
        <div class="su-chart"><canvas aria-label="Temperatures during the test flight"></canvas><div class="su-empty"><p>An autopilot flies this level once with your fans and heat sinks.</p><button class="btn su-run" data-act="trial">${PLAY}<span>Fly test flight</span></button></div></div>
        <div class="su-verdict" aria-live="polite"></div>
        <div class="su-stats"></div>
        <div class="su-go"><span class="su-ready"></span><button class="btn primary" data-act="go" autofocus>Start flight</button></div>
      </section>
    </div>`, "wide brief-sheet setup-sheet");

  const $ = (s) => el.querySelector(s);
  const canvas = $(".su-chart canvas");
  let view = mountSinkView({ design, fan: strategy, label: "Heat sink: " });
  view.attach($(".su-sink3d"));
  screens.sinkView = view;
  screens.setupState = { mission: mission.id, get strategy() { return strategy; }, get design() { return { ...design }; }, trial: null };
  screens.cleanup = () => {
    gen++; clearTimeout(timer); cancelAnimationFrame(anim);
    view?.dispose(); view = null; screens.sinkView = null; screens.setupState = null;
  };

  // ------------------------------------------------ heat sink: numbers per slider
  const valid = () => checkDesign(design).valid;
  const refreshSink = () => {
    const chk = checkDesign(design);
    const Pd = designParams(design, { payload_mass: payload, ambient_temp: ambient });
    const h = finH(Pd);
    const why = {
      n_fins: chk.valid && h < 12
        ? `<b>${chk.spacingMm.toFixed(1)} mm</b> gaps → h <b>${h.toFixed(0)}</b> W/m²K: wide gaps carry heat poorly`
        : `<b>${chk.spacingMm.toFixed(1)} mm</b> gaps → h <b>${Number.isFinite(h) ? h.toFixed(0) : "–"}</b> W/m²K · more: higher h, heavier`,
      fin_height_mm: `<b>${chk.areaCm2.toFixed(0)} cm²</b> of fin · taller: more area, heavier`,
      pad_thickness_mm: `<b>${chk.padResistance.toFixed(2)} K/W</b> into the sink · thinner: cooler ESC`,
    };
    for (const [k, html] of Object.entries(why)) {
      const p = el.querySelector(`[data-why="${k}"]`);
      p.innerHTML = html;
      p.classList.toggle("warn", k === "n_fins" && chk.valid && h < 12);
    }
    const g = 4 * chk.sinkMassG, dg = g - BASE_G;
    $(".su-g").textContent = `${g.toFixed(1)} g`;
    const d = $(".su-dg");
    d.textContent = Math.abs(dg) < 0.05 ? "baseline" : `${dg < 0 ? "−" : "+"}${Math.abs(dg).toFixed(1)} g`;
    d.className = `su-dg ${dg < -0.05 ? "lighter" : dg > 0.05 ? "heavier" : ""}`;
    // weight is lift: the extra motor heat in a hover on this level
    const heat = (p) => hoverPoint(p).motorHeat;
    const P0 = designParams(BASELINE_DESIGN, { payload_mass: payload, ambient_temp: ambient });
    const dq = 4 * (heat(Pd) - heat(P0));
    $(".su-lift").textContent = Math.abs(dg) < 0.05 ? "" : `${dq >= 0 ? "+" : "−"}${Math.abs(dq).toFixed(1)} W motor heat in a hover`;
    const bar = $(".su-bar i");
    bar.style.width = markAt(g);
    bar.className = g <= FT05.massTargetG + 1e-9 ? "ft" : g < BASE_G - 0.05 ? "lighter" : g > BASE_G + 0.05 ? "heavier" : "";
    $(".su-kind").textContent = !chk.valid ? "Outside the model" : isBaseline(design) ? "Baseline" : g <= FT05.massTargetG + 1e-9 ? "FT-05 light" : "Custom";
    $(".su-kind").classList.toggle("bad", !chk.valid);
    $(".su-reset").hidden = isBaseline(design);
    const bad = $(".design-bad");
    bad.hidden = chk.valid;
    bad.textContent = chk.valid ? "" : `Re ${Math.round(chk.re)} between the fins at full fan speed: past the laminar limit (2300) of the model, so this sink can't be flown. Add fins or make them taller.`;
    const go = $('[data-act="go"]'), run = $('[data-act="trial"]');
    go.disabled = run.disabled = !chk.valid;
    go.title = run.title = chk.valid ? "" : "The model can't predict this heat sink";
  };

  // ------------------------------------------------ fans: one autopilot flight each
  const fanTile = (n) => {
    const b = el.querySelector(`.su-fan[data-s="${n}"]`);
    if (!valid()) { b.querySelector(".sf-esc").textContent = "–"; b.querySelector(".sf-wh").textContent = ""; b.querySelector(".sf-bar i").style.width = "0"; b.classList.remove("cut"); return; }
    const r = peekTrial(mission, n, dKey());
    const i = b.querySelector(".sf-bar i");
    if (!r) { b.querySelector(".sf-esc").textContent = "…"; b.querySelector(".sf-wh").textContent = ""; i.style.width = "0"; b.classList.remove("cut"); b.classList.add("wait"); return; }
    b.classList.remove("wait");
    const cut = !r.passed && r.failure;
    const lo = Math.min(ambient, r.series[0].esc), lim = r.limits.esc;
    i.style.width = `${Math.max(4, Math.min(100, (100 * (r.peaks.esc - lo)) / (lim - lo)))}%`;
    i.style.background = cut ? "#ff4d3d" : tempToCss(r.peaks.esc);
    b.classList.toggle("cut", !!cut);
    b.querySelector(".sf-esc").innerHTML = cut ? `${r.failure.component} cut ${fmtClock(r.failure.t)}` : `ESC <b>${r.peaks.esc.toFixed(0)}°</b>`;
    b.querySelector(".sf-wh").innerHTML = `<b>${mwh(r.fanWh)}</b> mWh`;
    b.title = `${STRATEGY_INFO[n].text}\nAutopilot on this level: ESC peak ${r.peaks.esc.toFixed(1)} °C of ${lim}, fans used ${mwh(r.fanWh)} mWh${cut ? `, ${trialWords(r).head}` : ""}.`;
  };
  const runFans = () => {
    const my = ++gen;
    clearTimeout(timer);
    FAN_ORDER.forEach(fanTile);
    if (!valid()) return;
    // the chosen setting first, one flight per task so the page stays responsive
    const queue = [strategy, ...FAN_ORDER.filter((n) => n !== strategy)];
    const next = () => {
      if (my !== gen) return;
      const n = queue.shift();
      if (!n) return;
      cachedTrial(mission, { strategy: n, design: dKey() });
      fanTile(n);
      timer = setTimeout(next, 16);
    };
    timer = setTimeout(next, 60);
  };

  // ------------------------------------------------ test flight
  const drawChart = (r, upTo) => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = canvas.clientWidth || 360, H = canvas.clientHeight || 170;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const g = canvas.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.font = "500 11.5px 'Plex Cond', sans-serif";
    if (!r) return;
    // limit names sit in the right margin, which is as wide as the longest one
    const box = { l: 34, r: 8 + Math.max(...SERIES.map(([k, , n]) => g.measureText(`${n} ${r.limits[k]}°`).width)), t: 8, b: 18 };
    const T = Math.max(10, r.time);
    const start = r.series[0];
    const lo = Math.floor(Math.min(ambient, start.battery, start.esc, start.motor) / 10) * 10, hi = 90;
    const X = (t) => box.l + (t / T) * (W - box.l - box.r);
    const Y = (v) => H - box.b - ((Math.min(hi, v) - lo) / (hi - lo)) * (H - box.t - box.b);
    g.textBaseline = "middle"; g.textAlign = "right"; g.fillStyle = "#8fa3b6";
    for (let v = lo; v <= hi; v += 20) {
      g.fillText(`${v}°`, box.l - 6, Y(v));
      g.strokeStyle = "rgba(160,190,215,0.12)"; g.lineWidth = 1; g.beginPath(); g.moveTo(box.l, Y(v)); g.lineTo(W - box.r, Y(v)); g.stroke();
    }
    g.textBaseline = "alphabetic"; g.textAlign = "left"; g.fillText("0:00", box.l, H - 3);
    g.textAlign = "right"; g.fillText(fmtClock(T), W - box.r, H - 3);
    // events: fans fail, cooling charge empty
    const event = (t, label) => {
      if (t === null || t === undefined || t > upTo || t > T) return;
      g.strokeStyle = "rgba(242,193,78,0.6)"; g.setLineDash([3, 4]); g.lineWidth = 1;
      g.beginPath(); g.moveTo(X(t), box.t); g.lineTo(X(t), H - box.b); g.stroke(); g.setLineDash([]);
      g.fillStyle = "#f2c14e"; g.textAlign = X(t) > W - box.r - 80 ? "right" : "left"; g.fillText(label, X(t) + (g.textAlign === "left" ? 4 : -4), H - box.b - 5);
    };
    event(r.fanFailAt, "fans fail");
    event(r.charge?.emptyAt, "charge empty");
    // limits: dashed, named in the right margin (ESC just above its line, motor just below)
    for (const [k, c, name] of SERIES) {
      const lim = r.limits[k];
      if (lim > hi) continue;
      g.strokeStyle = c; g.globalAlpha = 0.5; g.setLineDash([5, 4]); g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(box.l, Y(lim)); g.lineTo(W - box.r, Y(lim)); g.stroke(); g.setLineDash([]); g.globalAlpha = 0.85;
      g.fillStyle = c; g.textAlign = "left"; g.textBaseline = "middle";
      g.fillText(`${name} ${lim}°`, W - box.r + 5, k === "motor" ? Y(lim) + 7 : k === "esc" ? Y(lim) - 7 : Y(lim));
      g.textBaseline = "alphabetic";
      g.globalAlpha = 1;
    }
    const pts = r.series.filter((s) => s.t <= upTo);
    for (const [k, c] of SERIES) {
      g.strokeStyle = c; g.lineWidth = k === "esc" ? 2.4 : 1.8; g.beginPath();
      pts.forEach((s, i) => (i ? g.lineTo(X(s.t), Y(s[k])) : g.moveTo(X(s.t), Y(s[k])))); g.stroke();
    }
    const f = r.failure;
    if (f && upTo >= f.t && f.kind === "thermal") {
      const k = f.component === "ESC" ? "esc" : f.component === "Motor" ? "motor" : "battery";
      g.fillStyle = "#ff4d3d"; g.beginPath(); g.arc(X(f.t), Y(r.limits[k]), 5, 0, 2 * Math.PI); g.fill();
    }
  };
  const showVerdict = (r) => {
    const w = trialWords(r);
    $(".su-verdict").className = `su-verdict ${w.ok ? "pass" : "fail"}`;
    $(".su-verdict").innerHTML = `${icon(w.ok ? "check" : "warn", "ico")}<b>${w.ok ? "Pass" : "Fail"}</b><span>${w.head}</span>`;
    const stat = (k, name) => {
      const v = r.peaks[k], lim = r.limits[k];
      return `<div class="bf-mini ${v >= lim - 1e-6 ? "over" : lim - v < 5 ? "near" : ""}" style="--t:${tempToCss(v)}"><b>${v.toFixed(1)}<small>°C</small></b><span>${name} <i>/ ${lim}</i></span></div>`;
    };
    const socPct = r.soc * 100;
    $(".su-stats").innerHTML = `${stat("esc", "ESC")}${stat("motor", "Motor")}${stat("battery", "Battery")}<div class="bf-mini charge ${r.soc <= r.reserve + 0.05 ? "near" : ""}"><b>${socPct.toFixed(0)}<small>%</small></b><span>Battery left</span></div>`;
  };
  const readyState = () => {
    const ready = $(".su-ready");
    const key = trialKey(mission, strategy, dKey());
    const r = tested ? peekTrial(mission, strategy, dKey()) : null;
    if (!tested) { ready.className = "su-ready"; ready.innerHTML = ""; return; }
    if (tested !== key || !r) { ready.className = "su-ready stale"; ready.textContent = "Setup changed since the test"; return; }
    ready.className = `su-ready ${r.passed ? "ok" : "bad"}`;
    ready.innerHTML = r.passed ? `${icon("check", "ico")}Ready` : `${icon("warn", "ico")}Failed the test`;
  };
  const runTrial = () => {
    if (!valid()) return;
    cancelAnimationFrame(anim);
    const btn = $('[data-act="trial"]');
    if (btn.closest(".su-empty")) { btn.classList.add("small"); $(".su-test-label").append(btn); }
    btn.disabled = true; btn.querySelector("span").textContent = "Flying…";
    $(".su-verdict").className = "su-verdict"; $(".su-verdict").innerHTML = ""; $(".su-stats").innerHTML = "";
    $(".su-empty").hidden = true;
    // let the button repaint before the (well under a second) headless flight
    requestAnimationFrame(() => setTimeout(() => {
      const r = cachedTrial(mission, { strategy, design: dKey() });
      screens.setupState && (screens.setupState.trial = r);
      fanTile(strategy);
      const done = () => {
        drawChart(r, Infinity); showVerdict(r);
        tested = trialKey(mission, strategy, dKey()); readyState();
        btn.disabled = !valid(); btn.querySelector("span").textContent = "Fly again";
        el.classList.add("su-tested");
      };
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) { done(); return; }
      // the flight plays out on the chart in about a second
      const t0 = performance.now(), dur = 1100;
      const tick = (now) => {
        const k = Math.min(1, (now - t0) / dur);
        drawChart(r, k * r.time);
        if (k < 1) anim = requestAnimationFrame(tick); else done();
      };
      anim = requestAnimationFrame(tick);
    }, 0));
  };

  // ------------------------------------------------ wiring
  el.querySelectorAll(".su-fan").forEach((b) => b.addEventListener("click", () => {
    strategy = b.dataset.s;
    el.querySelectorAll(".su-fan").forEach((x) => { const on = String(x === b); x.setAttribute("aria-pressed", on); x.setAttribute("aria-checked", on); });
    $(".bf-note").textContent = fanNote();
    view?.setFan(strategy);
    readyState();
  }));
  const designChanged = () => {
    screens.setupDesign = { ...design };
    if (mission.prewarm && valid()) $(".bf-relay").innerHTML = relayHtml();
    runFans();
    readyState();
  };
  el.querySelectorAll(".su-sliders input[type=range]").forEach((inp) => {
    const read = () => {
      const k = inp.dataset.d, r = DESIGN_RANGE[k];
      design[k] = Math.round(Math.round(Number(inp.value) / r.step) * r.step * 10) / 10;
      inp.nextElementSibling.textContent = `${fmtD(k, design[k])}${r.unit ? " " + r.unit : ""}`;
      view?.setDesign(design);
      refreshSink();
    };
    inp.addEventListener("input", read);
    inp.addEventListener("change", () => { read(); designChanged(); });
  });
  $('[data-act="reset"]').addEventListener("click", () => {
    design = { ...BASELINE_DESIGN };
    for (const [k, r] of Object.entries(DESIGN_RANGE)) {
      const inp = el.querySelector(`input[data-d="${k}"]`);
      inp.value = design[k]; inp.nextElementSibling.textContent = `${fmtD(k, design[k])}${r.unit ? " " + r.unit : ""}`;
    }
    view?.setDesign(design);
    refreshSink(); designChanged();
  });
  $('[data-act="trial"]').addEventListener("click", runTrial);
  $('input[data-k="tutorial"]')?.addEventListener("change", (e) => { tutorial = e.target.checked; });
  $('[data-act="go"]').addEventListener("click", () => {
    if (!valid()) return;
    screens.actions.startMission(mission, { strategy, ambient, payload, tutorial, design: dKey() });
  });
  $('[data-act="back"]').addEventListener("click", () => screens.roadmap(mission.id));
  $('[data-act="dyk"]')?.addEventListener("click", () => playDidYouKnow(screens.root, mission, { force: true, progress, onDone: () => screens.briefing(mission) }));

  refreshSink();
  runFans();
  drawChart(null, 0);
}
