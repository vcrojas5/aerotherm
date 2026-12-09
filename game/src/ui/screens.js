// ============================================================
// Menu and full-screen pages: the four sections the professor
// asked for (Learn, Build, Test, Challenge), plus badges, paint
// shop, briefings, pause and results.
// ============================================================

import { MISSIONS, TEST_RANGE, loadedPayload } from "../sim/missions.js";
import { MAPS } from "../sim/maps.js";
import { makeParams, aircraftMass } from "../physics/params.js";
import { hoverThrottle } from "../physics/flight.js";
import { PAYLOAD_RANGE, AMBIENT_RANGE } from "../sim/session.js";
import { STRATEGY_INFO, fmtClock, cutoutTitle } from "./hud.js";
import { tempToCss } from "../render/thermalColor.js";
import { PART_COLORS } from "./partColors.js";
import { droneSvg, partsByMargin } from "./droneDiagram.js";
import { Progress, browserStorage } from "../sim/progress.js";
import { BADGES, SKINS, badgeById, badgesForFlight, badgesFromProgress, skinUnlocked, skinById } from "../sim/badges.js";
import { LESSONS } from "../sim/lessons.js";
import { mountWidget, widgetNote } from "./widgets.js";
import { mountHangar3D } from "./hangar3d.js";
import { mountSinkView } from "./sinkView3d.js";
import { ROADMAP, MAP_SVG, unlockedIds, pinHead, legPath, LANDMARKS, CHALLENGE_PINS, challengeOpen } from "./roadmap.js";
import { challengeById } from "../sim/missions.js";
import { mountMurreSprint, murreImage } from "./murreRace.js";
import { icon, medallion, ICON_PATHS } from "./icons.js";
import { flightCsv, csvFilename } from "../sim/export.js";
import * as classboard from "../net/classboard.js";
import { DESIGN_RANGE, BASELINE_DESIGN, checkDesign, isBaseline } from "../sim/design.js";
import { hoverForecast } from "../sim/forecast.js";
import { levelSetup } from "./setup.js";
import { openTestLab } from "./labSim.js";
import { playDidYouKnow } from "./cutscene.js";
import { needsRefit, refitFlightOptions } from "../sim/refit.js";
import { mountRefit3D } from "./refit3d.js";
import { mountDroneSelect, raceDeck } from "./droneSelect.js";
import { mountDroneSetup, normalise, driveOf, raceSetup, fromRace } from "./droneSetup.js";
import { diveFailureDetail } from "../sim/diveTelemetry.js";
import { kitLabel, DRIVE_LABEL, birdCompare } from "../sim/refit.js";
import { DRIVES } from "../physics/aquatic.js";

export const progress = new Progress(browserStorage());

const STYLES = {
  "flight-deck": "Flight Deck",
  instrument: "Lab Instrument",
  blueprint: "Blueprint",
};
const STYLE_KEY = "aerotherm.ui-style";

function activeStyle() {
  try {
    const saved = browserStorage()?.getItem(STYLE_KEY);
    if (Object.keys(STYLES).includes(saved)) return saved;
  } catch { /* The embedded game can run without storage. */ }
  return "flight-deck";
}

const mwh = (wh) => { const x = wh * 1000; return x === 0 ? "0" : x < 0.1 ? x.toFixed(3) : x < 10 ? x.toFixed(2) : x.toFixed(1); };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const starsHtml = (n, of = 3) => `<span class="stars" aria-label="${n} of ${of} stars">${"★".repeat(n)}<span class="off">${"★".repeat(Math.max(0, of - n))}</span></span>`;

export const CONTROLS = [
  ["<kbd>W</kbd> <kbd>S</kbd>", "Fly forward / back"],
  ["<kbd>A</kbd> <kbd>D</kbd>", "Slide left / right"],
  ["<kbd>←</kbd> <kbd>→</kbd> or <kbd>Q</kbd> <kbd>E</kbd>", "Turn"],
  ["<kbd>Space</kbd> / <kbd>Shift</kbd>", "Climb / descend (hold Space to take off)"],
  ["<kbd>1</kbd> – <kbd>4</kbd>", "Fans: off, auto, max, ramp"],
  ["<kbd>I</kbd>", "Engineer view: every instrument"],
  ["<kbd>X</kbd>", "X-ray: see inside the drone"],
  ["<kbd>T</kbd>", "Telemetry: every live reading from the model"],
  ["<kbd>H</kbd>", "Live energy balance for every part"],
  ["<kbd>G</kbd>", "Chart: temperatures, power and heat, battery"],
  ["<kbd>C</kbd>", "Camera distance"],
  ["<kbd>R</kbd>", "Radar on / off"],
  ["<kbd>M</kbd>", "Sound on / off"],
  ["<kbd>F</kbd>", "Full screen"],
  ["<kbd>L</kbd> / <kbd>Enter</kbd>", "Test Lab: change conditions / end the test"],
  ["<kbd>P</kbd> or <kbd>Esc</kbd>", "Pause"],
];

function badgeCards(ids) {
  if (ids.length > 3) {
    // many at once: a compact row of medallions (details on the Badges page)
    return `<div class="badge-chips">${ids.map((id) => { const b = badgeById(id); return `<div class="badge-chip" title="${b.teaches}">${medallion(b.icon, true)}<span>${b.name}</span></div>`; }).join("")}</div>`;
  }
  return ids.map((id) => { const b = badgeById(id); return `<div class="badge-new">${medallion(b.icon, true)}<div><b>${b.name}</b><span>${b.teaches}</span></div></div>`; }).join("");
}

// Top-right icon buttons (the usual game corner): each has a label for
// screen readers and a hover tooltip. `pill` is a small count badge.
function iconBtn(go, ico, label, pill = "") {
  return `<button class="icon-btn" data-go="${go}" aria-label="${label}" data-tip="${label}">${icon(ico, "ico")}${pill ? `<span class="pill">${pill}</span>` : ""}</button>`;
}
// The four sections the course asked for: Learn, Build, Test, Challenge.
// One tab bar on every hub screen, so the structure is always visible.
const SECTIONS = [["learn", "Learn", "cap"], ["build", "Build", "build"], ["lab", "Test", "flask"], ["challenge", "Challenge", "challenge"]];
function sectionTabs(active) {
  return `<nav class="sec-tabs" aria-label="Sections">${SECTIONS.map(([k, label, ic]) =>
    `<button class="sec-tab" data-a="${k}" ${k === active ? 'aria-current="page"' : ""}>${icon(ic, "ico")}<span>${label}</span></button>`).join("")}</nav>`;
}

// "From the project website": the Flight Test this level is built on
const placeOf = (m) => MAPS[m.map].name;
const ftTag = (m) => (m.victoria ? `<span class="ft-tag" title="Built on this flight test from the project website's Flight Test page">${m.victoria.code} · ${m.victoria.name}</span>` : "");

function toolbarHtml({ paint = false } = {}) {
  const fs = !!document.fullscreenElement;
  return `<div class="toolbar">
    ${paint ? iconBtn("paint", "palette", "Paint the drone") : ""}
    ${iconBtn("badges", "trophy", "Badges", `${Object.keys(progress.badges()).length}/${BADGES.length}`)}
    ${iconBtn("settings", "sliders", "Settings")}
    ${iconBtn("fullscreen", fs ? "minimize" : "maximize", fs ? "Exit full screen" : "Full screen")}
  </div>`;
}

// Two-tone paint swatches; locked ones show how many badges they need.
export function paintSwatches(nBadges, current) {
  const hex = (c) => `#${c.toString(16).padStart(6, "0")}`;
  return `<div class="swatches" role="radiogroup" aria-label="Paint">${SKINS.map((sk) => {
    const open = skinUnlocked(sk, nBadges);
    return `<button class="swatch-btn" role="radio" data-skin="${sk.id}" aria-checked="${sk.id === current}" aria-disabled="${!open}" title="${open ? sk.name : `${sk.need} badges to unlock`}">
      <span class="sw2" style="--a:${hex(sk.color)};--b:${hex(sk.accent)}">${open ? "" : icon("lock", "ico")}</span>
      <span class="sw-name">${sk.name}</span>${open ? "" : `<span class="sw-need">${sk.need} badges</span>`}
    </button>`;
  }).join("")}</div>`;
}

export class Screens {
  constructor(root, actions) {
    this.root = root;
    document.documentElement.dataset.style = activeStyle();
    this.actions = actions; // { startMission, menu, resume, restart, endTest, setSkin }
    this.cleanup = null;
  }

  clear() { this.cleanup?.(); this.cleanup = null; this.root.innerHTML = ""; }

  show(html, cls = "") {
    this.cleanup?.(); this.cleanup = null;
    this.root.innerHTML = `<section class="sheet ${cls}">${html}</section>`;
    const first = this.root.querySelector("[autofocus]") ?? this.root.querySelector("button");
    first?.focus({ preventScroll: true });
    const sheet = this.root.firstElementChild;
    sheet.scrollTop = 0;
    // "more below": a shade at the foot while the sheet has more to scroll,
    // so a cut row reads as scrollable, not clipped
    const more = () => sheet.classList.toggle("more-below", sheet.scrollTop + sheet.clientHeight < sheet.scrollHeight - 4);
    sheet.addEventListener("scroll", more, { passive: true });
    requestAnimationFrame(more);
    return sheet;
  }

  // Award anything the saved progress now qualifies for. Returns html.
  awardFromProgress() {
    const fresh = progress.award(badgesFromProgress(progress));
    return fresh.length ? `<h3>Badges earned</h3><div class="badge-row">${badgeCards(fresh)}</div>${this.skinNotice(fresh.length)}` : "";
  }

  skinNotice(nFresh) {
    const n = Object.keys(progress.badges()).length;
    const unlocked = SKINS.filter((s) => s.need > n - nFresh && s.need <= n);
    return unlocked.length ? `<p class="unlock">New paint unlocked: ${unlocked.map((s) => `<b>${s.name}</b>`).join(", ")}. Open the paint shop from the menu.</p>` : "";
  }

  // ------------------------------------------------------------ start
  // One clear thing to do: Start, which always opens the hangar to build
  // the drone (a returning player can skip from there). Settings, badges
  // and full screen are corner icons.
  menu() {
    const el = this.show(`
      ${toolbarHtml()}
      <div class="start">
        <div class="start-kicker">AME 310 · USC Viterbi · Fall 2026</div>
        <h1 class="start-title">UAV Thermal<br>Management</h1>
        <p class="start-sub">Build a delivery drone, then fly it before its motors, electronics and battery overheat.</p>
        <div class="start-actions">
          <button class="btn primary start-go" data-go="go" autofocus>Start</button>
        </div>
      </div>`, "start-sheet");
    this.wireToolbar(el, () => this.menu());
    el.querySelector('[data-go="go"]').addEventListener("click", () => this.hangar());
  }

  // corner buttons, wherever a toolbar is shown; `back` reopens the screen
  wireTabs(el) {
    const go = { learn: () => this.learn(), build: () => this.hangar(), lab: () => this.briefing(TEST_RANGE), challenge: () => this.roadmap() };
    el.querySelectorAll(".sec-tabs [data-a]").forEach((b) => b.addEventListener("click", () => { if (b.getAttribute("aria-current") !== "page") go[b.dataset.a](); }));
  }

  wireToolbar(el, back) {
    const go = {
      badges: () => this.badges(back),
      settings: () => this.settings(back),
      paint: () => this.paint(back),
      fullscreen: () => { this.actions.fullscreen(); setTimeout(back, 250); },
    };
    el.querySelectorAll(".toolbar [data-go]").forEach((b) => b.addEventListener("click", () => go[b.dataset.go]()));
  }

  // ------------------------------------------------------------ settings
  settings(back = () => this.menu()) {
    const muted = this.actions.isMuted?.() ?? false;
    const keys = [
      ["W S", "Forward and back"], ["A D", "Slide sideways"], ["Q E or ← →", "Turn"],
      ["Space", "Climb (hold to take off)"], ["Shift", "Descend"],
      ["1 2 3", "Fans: off, auto, max"], ["I", "Engineer view: every instrument"], ["X", "X-ray: see inside the drone"],
      ["C", "Camera"], ["M", "Sound on or off"], ["F", "Full screen"], ["P or Esc", "Pause"],
    ];
    const el = this.show(`
      <div class="sheet-head"><h2>Settings</h2><button class="icon-btn small" data-a="close" aria-label="Close">${icon("close", "ico")}</button></div>
      <div class="set-row">
        <div><b>Sound</b><span>Motor, fans, wind and alerts.</span></div>
        <button class="switch" role="switch" aria-checked="${!muted}" data-a="sound"><span></span></button>
      </div>
      <div class="set-row">
        <div><b>Unlock every delivery</b><span>Skip the map order, for presenting or grading.</span></div>
        <button class="switch" role="switch" aria-checked="${progress.unlockAll()}" data-a="unlock"><span></span></button>
      </div>
      <div class="set-row style-row">
        <div><b id="game-style-label">Panel style</b><span>Build and mission results.</span></div>
        <div class="style-options" data-native-keys role="group" aria-labelledby="game-style-label">
          ${Object.entries(STYLES).map(([value, label]) => `<button class="btn small" data-style-option="${value}" aria-pressed="${value === document.documentElement.dataset.style}">${label}</button>`).join("")}
        </div>
      </div>
      <h3>Controls</h3>
      <div class="keymap">${keys.map(([k, d]) => `<div>${k.split(" ").map((x) => (x === "or" ? `<i>or</i>` : `<kbd>${x}</kbd>`)).join(" ")}</div><div>${d}</div>`).join("")}</div>
      <p class="muted" style="margin-top:12px">A gamepad works too: left stick to fly, right stick to turn and climb.</p>`, "settings-sheet");
    const styleOptions = el.querySelectorAll("[data-style-option]");
    styleOptions.forEach((button) => button.addEventListener("click", () => {
      const style = button.dataset.styleOption;
      document.documentElement.dataset.style = style;
      styleOptions.forEach((option) => option.setAttribute("aria-pressed", String(option === button)));
      try { browserStorage()?.setItem(STYLE_KEY, style); } catch { /* Keep the session choice. */ }
    }));
    el.querySelector('[data-a="sound"]').addEventListener("click", () => { this.actions.toggleSound?.(); this.settings(back); });
    el.querySelector('[data-a="unlock"]').addEventListener("click", () => { progress.setUnlockAll(!progress.unlockAll()); this.settings(back); });
    el.querySelector('[data-a="close"]').addEventListener("click", back);
  }

  // ------------------------------------------------------------ roadmap
  // Every delivery is a pin on one drawn map. Click a pin: one card.
  roadmap(selectId) {
    const stars = (id) => progress.best(id)?.stars ?? 0;
    const open = unlockedIds(stars, progress.unlockAll());
    // the next stop: the first open delivery not yet delivered
    const next = ROADMAP.find((r) => open.has(r.id) && stars(r.id) === 0) ?? ROADMAP[0];
    // a side challenge's pin selected: its own card (Screens.challengeCard)
    const selC = CHALLENGE_PINS.find((c) => c.id === selectId) ?? null;
    const sel = selC ? next : ROADMAP.find((r) => r.id === selectId) ?? next;
    // the route is lit as far as you have travelled, dim beyond; a little
    // drone flies the leg into the next stop
    const reach = ROADMAP.reduce((n, r, i) => (open.has(r.id) ? i : n), 0);
    const ni = ROADMAP.indexOf(next);
    const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const legs = ROADMAP.slice(1).map((r, k) => {
      const d = legPath(ROADMAP[k], r), lit = k + 1 <= reach;
      return `${lit ? `<path d="${d}" class="rm-route-glow"/>` : ""}<path id="rm-leg-${k + 1}" d="${d}" class="rm-route ${lit ? "" : "ahead"}"/>`;
    }).join("");
    const flyer = ni > 0 && !still ? `<g class="rm-flyer" aria-hidden="true"><path d="M-7 -7L7 7M7 -7L-7 7"/><circle cx="-7" cy="-7" r="3.4"/><circle cx="7" cy="-7" r="3.4"/><circle cx="-7" cy="7" r="3.4"/><circle cx="7" cy="7" r="3.4"/>
      <animateMotion dur="3.2s" repeatCount="indefinite" keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.45 0 0.55 1"><mpath href="#rm-leg-${ni}"/></animateMotion></g>` : "";
    const pins = ROADMAP.map((r, i) => {
      const st = stars(r.id), done = st > 0, locked = !open.has(r.id);
      const [hx, hy] = pinHead(r), up = r.label === "above";
      const stem = r.head[0] || r.head[1];
      const ny = up ? hy - 36 : hy + 42;            // city name
      const sy = up ? hy - 55 : hy + 60;            // stars
      const m0 = MISSIONS.find((m) => m.id === r.id);
      return `<g class="rm-pin ${done ? "done" : ""} ${locked ? "locked" : ""} ${r === next ? "next" : ""} ${r === sel && !selC ? "sel" : ""}" data-id="${r.id}" tabindex="0" role="button" aria-label="${i + 1}. ${r.city}: ${m0?.title ?? r.id}, ${locked ? "locked" : `${st} of 3 stars`}">
        ${stem ? `<line class="rm-stem" x1="${r.x}" y1="${r.y}" x2="${hx}" y2="${hy}"/>` : ""}
        <circle class="rm-city" cx="${r.x}" cy="${r.y}" r="4.5"/>
        ${r === next ? `<circle class="rm-pulse" cx="${hx}" cy="${hy}" r="32"/>` : ""}
        <circle class="rm-head" cx="${hx}" cy="${hy}" r="25"/>
        <path class="rm-ico" transform="translate(${hx - 14.4} ${hy - 14.4}) scale(1.2)" d="${LANDMARKS[r.icon]}"/>
        <g class="rm-badge"><circle cx="${hx + 20}" cy="${hy - 19}" r="11"/>${locked
          ? `<path class="rm-lock" transform="translate(${hx + 20 - 7.2} ${hy - 19 - 7.6}) scale(0.6)" d="${ICON_PATHS.lock}"/>`
          : `<text x="${hx + 20}" y="${hy - 14.2}" class="rm-num">${i + 1}</text>`}</g>
        <text x="${hx}" y="${ny}" class="rm-name">${r.city}</text>
        ${locked ? "" : `<text x="${hx}" y="${sy}" class="rm-stars">${[0, 1, 2].map((k) => `<tspan class="${k < st ? "on" : ""}">★</tspan>`).join("")}</text>`}
      </g>`;
    }).join("");
    // the challenge pins: a different head (gold ring), no number, off the route
    const cpins = CHALLENGE_PINS.map((r) => {
      const st = stars(r.id), locked = !challengeOpen(r.id, stars, progress.unlockAll());
      const [hx, hy] = pinHead(r), c0 = challengeById(r.id);
      return `<g class="rm-cpin ${st > 0 ? "done" : ""} ${locked ? "locked" : ""} ${r === selC ? "sel" : ""}" data-id="${r.id}" tabindex="0" role="button" aria-label="Challenge, ${r.city}: ${c0.title}, ${locked ? "locked" : `${st} of 3 stars`}">
        <line class="rm-stem" x1="${r.x}" y1="${r.y}" x2="${hx}" y2="${hy}"/>
        <circle class="rm-city" cx="${r.x}" cy="${r.y}" r="4.5"/>
        <circle class="rm-head" cx="${hx}" cy="${hy}" r="25"/>
        <path class="rm-ico" transform="translate(${hx - 14.4} ${hy - 14.4}) scale(1.2)" d="${LANDMARKS[r.icon]}"/>
        ${locked ? `<g class="rm-badge"><circle cx="${hx + 20}" cy="${hy - 19}" r="11"/><path class="rm-lock" transform="translate(${hx + 20 - 7.2} ${hy - 19 - 7.6}) scale(0.6)" d="${ICON_PATHS.lock}"/></g>` : ""}
        <text x="${hx}" y="${hy + 42}" class="rm-name">${c0.title}</text>
        ${locked ? "" : `<text x="${hx}" y="${hy + 60}" class="rm-stars">${[0, 1, 2].map((k) => `<tspan class="${k < st ? "on" : ""}">★</tspan>`).join("")}</text>`}
      </g>`;
    }).join("");
    const m = MISSIONS.find((x) => x.id === sel.id);
    const selLocked = !open.has(sel.id);
    const before = ROADMAP[ROADMAP.indexOf(sel) - 1];
    const total = progress.totalStars();
    const el = this.show(`
      <div class="rm-top">
        <button class="icon-btn" data-a="back" aria-label="Back to start" data-tip="Back">${icon("back", "ico")}</button>
        ${sectionTabs("challenge")}
        <div class="rm-total" aria-label="${total} of ${MISSIONS.length * 3} stars">★ ${total}<span>/${MISSIONS.length * 3}</span></div>
        ${toolbarHtml({ paint: true })}
      </div>
      <div class="rm-body">
        <svg class="rm-map" viewBox="0 0 1000 600" role="group" aria-label="Delivery map">
          ${MAP_SVG}
          ${legs}
          ${pins}
          ${cpins}
          ${flyer}
        </svg>
        ${selC ? this.challengeCard(selC, stars) : `<div class="rm-card">
          <div class="rm-kicker">Delivery ${ROADMAP.indexOf(sel) + 1} of ${ROADMAP.length} · ${m.title}</div>${ftTag(m)}
          <h2>${sel.place}</h2>
          <p class="rm-goal">${sel.goal}</p>
          <div class="rm-chips">
            <span class="chipx ${m.ambient >= 35 ? "hot" : ""}">${icon("flame", "ico")} ${m.ambient} °C</span>
            <span class="chipx">${icon("box", "ico")} ${loadedPayload(m).toFixed(1)} kg</span>
            ${m.endurance ? `<span class="chipx">Battery is the limit</span>` : ""}
            ${m.rivals.length ? `<span class="chipx">${icon("flame", "ico")} vs ${m.rivals.length} drone${m.rivals.length > 1 ? "s" : ""}</span>` : ""}
            ${m.quiz.length ? `<span class="chipx">${m.quiz.length} quiz gates</span>` : ""}
          </div>
          <ul class="rm-goals">${m.stars.map((g, k) => `<li class="${k < stars(m.id) ? "got" : ""}"><span class="st">★</span>${g.label}</li>`).join("")}</ul>
          ${selLocked
            ? `<div class="rm-locked">${icon("lock", "ico")}<span>Deliver in <b>${before.city}</b> first to unlock this one.</span></div>
          <button class="btn primary rm-fly" data-a="go-next" autofocus>Go to ${next.city}</button>`
            : `<button class="btn primary rm-fly" data-a="begin" autofocus>Begin</button>`}
        </div>`}
      </div>
`, "roadmap-sheet");
    el.querySelectorAll(".rm-pin, .rm-cpin").forEach((g) => {
      const pick = () => this.roadmap(g.dataset.id);
      g.addEventListener("click", pick);
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
    });
    el.querySelector('[data-a="back"]').addEventListener("click", () => this.menu());
    this.wireToolbar(el, () => this.roadmap(sel.id));
    el.querySelector('[data-a="begin"]')?.addEventListener("click", () => this.begin(m));
    el.querySelector('.rm-challenge [data-a="sprint"]')?.addEventListener("click", () => this.murreSprint(selC.id));
    el.querySelector('[data-a="go-next"]')?.addEventListener("click", () => this.roadmap(next.id));
    this.wireTabs(el);
  }

  // A side challenge's card on the map (the Murre Sprint): what it is, its
  // stars, and Begin; locked until the delivery it follows is delivered.
  challengeCard(pin, stars) {
    const c = challengeById(pin.id), open = challengeOpen(pin.id, stars, progress.unlockAll());
    const after = ROADMAP.find((r) => r.id === c.after);
    const got = stars(c.id);
    return `<div class="rm-card rm-challenge">
          <div class="rm-kicker">Challenge · ${c.title}</div>
          <h2>${pin.place}</h2>
          <p class="rm-goal">${pin.goal}</p>
          <div class="rm-chips">
            <span class="chipx">${icon("wave", "ico")} ${c.sea.sea_temp} °C sea</span>
            <span class="chipx">${c.distance} m, ${c.depth} m down</span>
            <span class="chipx">vs a murre, ${c.birdTime.toFixed(2)} s</span>
          </div>
          <ul class="rm-goals">${c.stars.map((g, k) => `<li class="${k < got ? "got" : ""}"><span class="st">★</span>${g.label}</li>`).join("")}</ul>
          ${open ? `<button class="btn primary rm-fly" data-a="sprint" autofocus>Begin</button>`
            : `<div class="rm-locked">${icon("lock", "ico")}<span>Deliver in <b>${after.city}</b> first to unlock this one.</span></div>`}
        </div>`;
  }

  // The Murre Sprint: the same drone select, setup and build as the water
  // level's (one flow for both, below), then the race (src/ui/murreRace.js).
  murreSprint(id = "murre-sprint") {
    return this.droneSelect(challengeById(id));
  }
  // the race itself, for a setup (sim/murreRace.js); each finished race is
  // recorded like a delivery's (its stars; the tie-break: less energy)
  murreRace(mission, cfg) {
    this.clear();
    this.actions.setOverlay?.(true);
    const v = mountMurreSprint(document.body, {
      kicker: this.waterKicker(mission),
      skin: skinById(progress.skin()),
      setup: raceSetup(cfg),
      onResult: (r, stars) => {
        progress.record(mission.id, { stars, total: -Math.round(r.energy) });
        progress.update((d) => { d.sprint = { ...r.setup }; });
      },
      // Retune: back to the same setup screen, with this setup
      onRetune: (st) => { const c = fromRace(st ?? raceSetup(cfg)); this.keepWater(mission, c); this.droneSetup(mission, c.type); },
      onExit: () => this.roadmap(mission.id),
    });
    this.sprintView = v;
    this.cleanup = () => { v.dispose(); this.sprintView = null; this.actions.setOverlay?.(false); };
  }

  // Begin: the level's "Did you know?" cards every time (skippable), then
  // its setup (the water level: the waterproof refit). You start from there.
  begin(m) {
    if (this.cutscenesOn === false) return this.briefing(m);
    playDidYouKnow(this.root, m, { progress, force: true, onDone: () => this.briefing(m) });
  }

  // ------------------------------------------------------------ learn
  learn() {
    const done = progress.lessonsDone();
    const el = this.show(`
      <div class="sec-head">${sectionTabs("learn")}</div>
      <h2>Flight School</h2>
      <p class="lede">Each lesson is a few short steps with a live figure computed by the same model that flies the drone, then one check question.</p>
      <div class="list">${LESSONS.map((l, i) => `<button class="item" data-l="${l.id}"><span class="name">${i + 1}. ${l.title}</span><span class="meta">${done[l.id] ? `${icon("check")} done` : `${l.steps.length} steps`}</span><span class="sub">${l.summary}</span></button>`).join("")}</div>
      <div class="actions"><button class="btn" data-a="back">Back</button></div>`);
    el.querySelectorAll("[data-l]").forEach((b) => b.addEventListener("click", () => this.lesson(b.dataset.l)));
    el.querySelector('[data-a="back"]').addEventListener("click", () => this.roadmap());
    this.wireTabs(el);
  }

  lesson(id, stepIndex = 0) {
    const L = LESSONS.find((l) => l.id === id);
    const idx = LESSONS.indexOf(L);
    const nSteps = L.steps.length;
    const isCheck = stepIndex >= nSteps;
    const step = L.steps[Math.min(stepIndex, nSteps - 1)];
    const dots = [...L.steps.map((_, i) => `<span class="${i === stepIndex ? "on" : i < stepIndex ? "past" : ""}"></span>`), `<span class="${isCheck ? "on" : ""}"></span>`].join("");
    const left = isCheck
      ? `<h3>Check</h3><p class="q">${L.check.prompt}</p>
         <div class="answers">${L.check.options.map((o, i) => `<button class="answer" data-i="${i}"><span class="chip ${"abc"[i]}">${"ABC"[i]}</span>${o}</button>`).join("")}</div>
         <div class="feedback" aria-live="polite"></div>`
      : `<h3>${step.heading}</h3><p>${step.body}</p>`;
    const widgetName = isCheck ? L.steps.map((s) => s.widget).filter(Boolean).pop() : step.widget;
    const el = this.show(`
      <div class="lesson">
        <div class="l-text">
          <div class="l-crumb">Flight School · lesson ${idx + 1} of ${LESSONS.length}</div>
          <h2>${L.title}</h2>
          <div class="dots">${dots}</div>
          ${left}
          <div class="actions">
            ${stepIndex > 0 ? `<button class="btn" data-a="prev">Back</button>` : `<button class="btn" data-a="list">All lessons</button>`}
            ${isCheck ? "" : `<button class="btn primary" data-a="next" autofocus>${stepIndex === nSteps - 1 ? "Check question" : "Next"}</button>`}
          </div>
        </div>
        <div class="l-figure">${widgetName ? `<div class="widget"></div><p class="muted fig-note">${widgetNote(widgetName)}</p>` : `<div class="myth">${icon("wave", "ico huge")}</div>`}</div>
      </div>`, "wide");
    let widget = null;
    if (widgetName) widget = mountWidget(widgetName, el.querySelector(".widget"));
    this.cleanup = () => widget?.destroy();
    el.querySelector('[data-a="prev"]')?.addEventListener("click", () => this.lesson(id, stepIndex - 1));
    el.querySelector('[data-a="list"]')?.addEventListener("click", () => this.learn());
    el.querySelector('[data-a="next"]')?.addEventListener("click", () => this.lesson(id, stepIndex + 1));
    el.querySelectorAll(".answer").forEach((b) => b.addEventListener("click", () => {
      const i = Number(b.dataset.i);
      const fb = el.querySelector(".feedback");
      el.querySelectorAll(".answer").forEach((x) => x.classList.remove("right", "wrong"));
      if (i === L.check.answer) {
        b.classList.add("right");
        const first = !progress.lessonsDone()[L.id];
        progress.completeLesson(L.id);
        const earned = this.awardFromProgress();
        const next = LESSONS[idx + 1];
        fb.innerHTML = `<p class="good">Correct. ${L.check.explain}</p>${first ? "<p>Lesson complete.</p>" : ""}${earned}
          <div class="actions">${next ? `<button class="btn primary" data-a="nextl">Next lesson: ${next.title}</button>` : ""}<button class="btn" data-a="list">All lessons</button></div>`;
        fb.querySelector('[data-a="nextl"]')?.addEventListener("click", () => this.lesson(next.id));
        fb.querySelector('[data-a="list"]').addEventListener("click", () => this.learn());
        (fb.querySelector('[data-a="nextl"]') ?? fb.querySelector('[data-a="list"]')).focus({ preventScroll: true });
      } else {
        b.classList.add("wrong");
        fb.innerHTML = `<p class="bad">Not quite. Look at the figure again and try another answer.</p>`;
      }
    }));
  }

  // ------------------------------------------------------------ build
  hangar() {
    this.clear();
    this.actions.setOverlay?.(true);
    const h = mountHangar3D(document.body, {
      onFinish: (mistakes) => {
        progress.completeHangar(mistakes);
        const fresh = progress.award(badgesFromProgress(progress));
        return fresh.length ? badgeCards(fresh) : "";
      },
      onDone: () => this.roadmap(),
      onExit: () => this.menu(),
      // after the build: paint the drone you just made
      paint: {
        html: () => paintSwatches(Object.keys(progress.badges()).length, progress.skin()),
        current: () => skinById(progress.skin()),
        pick: (id) => { progress.setSkin(id); const sk = skinById(id); this.actions.setSkin(sk); return sk; },
      },
    });
    this.hangarView = h;
    // a returning player has built it before: let them go straight on
    let skip = null;
    if (progress.hangar().done) {
      skip = document.createElement("button");
      skip.className = "btn ghost hg-skip";
      skip.dataset.a = "skip";
      skip.textContent = "Skip to deliveries";
      skip.addEventListener("click", () => this.roadmap());
      document.body.appendChild(skip);
    }
    this.cleanup = () => { skip?.remove(); h.dispose(); this.hangarView = null; this.actions.setOverlay?.(false); };
  }

  // ------------------------------------------------------------ challenge
  // the mission list is now the delivery map
  challenge() { this.roadmap(); }

  // ------------------------------------------------------------ test lab
  // The project website's Flight Test (presets FT-01..FT-05, every input,
  // the run as charts, verdict, score, interventions, compare runs) and
  // the 3D test flight of the same setup. All of it: src/ui/labSim.js.
  testLab() {
    openTestLab(this, { tabs: sectionTabs("lab"), mission: TEST_RANGE });
  }

  // ------------------------------------------------------------ level setup
  // What "Begin" opens: the job, your setup (fans, heat sinks) with the
  // trade-offs of each choice on this level, and a test flight
  // (src/ui/setup.js). The Test Lab has its own setup.
  briefing(mission) {
    if (mission.free) return this.testLab();
    if (needsRefit(mission)) return this.droneSelect(mission);
    const stop = ROADMAP.find((r) => r.id === mission.id);
    const num = stop ? ROADMAP.indexOf(stop) + 1 : null;
    return levelSetup(this, mission, { progress, kicker: `${num ? `Delivery ${num} · ` : ""}${placeOf(mission)}`, ftTag: ftTag(mission) });
  }

  // ------------------------------------------------------------ the water levels
  // One flow for both water levels (the rescue at Atlantis and the Murre
  // Sprint): choose the drone (src/ui/droneSelect.js), set it up
  // (src/ui/droneSetup.js), build it or skip the build (src/ui/refit3d.js),
  // then the flight or the race. The same four drones and the same setup
  // screen; Atlantis locks the water-prop drone (it can't fly), the race
  // adds the bird and the pace.
  isRace(mission) { return mission?.kind === "challenge"; }
  waterKicker(mission) {
    if (this.isRace(mission)) return `Challenge · ${mission.place}`;
    const stop = ROADMAP.find((r) => r.id === mission.id);
    const num = stop ? ROADMAP.indexOf(stop) + 1 : null;
    return `${num ? `Delivery ${num} · ` : ""}${mission.title ?? ""}`;
  }
  // the setup kept for each level: this session's, else the saved one
  waterConfig(mission) {
    this.water ??= {};
    if (this.water[mission.id]) return this.water[mission.id];
    const d = progress.load();
    if (this.isRace(mission)) return d.sprint ? fromRace(d.sprint) : null;
    const r = d.refit;
    return r ? normalise({ type: r.type ?? (r.drive === "coaxial" ? "coaxial" : r.drive === "geared" ? "geared" : "direct"), kit: r.kit, gear: r.gear ?? null }) : null;
  }
  keepWater(mission, c) { this.water ??= {}; this.water[mission.id] = { ...c }; }

  droneSelect(mission) {
    this.clear();
    this.actions.setOverlay?.(true);
    const race = this.isRace(mission);
    const v = mountDroneSelect(document.body, {
      mission,
      deck: race ? raceDeck(murreImage()) : null,
      kicker: this.waterKicker(mission),
      skin: skinById(progress.skin()),
      picked: this.waterConfig(mission)?.type ?? null,
      onPick: (type) => this.droneSetup(mission, type),
      onExit: () => this.roadmap(mission.id),
    });
    this.selectView = v;
    this.cleanup = () => { v.dispose(); this.selectView = null; this.actions.setOverlay?.(false); };
  }

  // Set up the chosen drone: its gear, props, potting, hull and fans (the
  // race: the bird and the pace too), with the model's numbers for each.
  droneSetup(mission, type) {
    this.clear();
    this.actions.setOverlay?.(true);
    const race = this.isRace(mission);
    const v = mountDroneSetup(document.body, {
      mission, race, type,
      kicker: this.waterKicker(mission),
      config: this.waterConfig(mission),
      skin: skinById(progress.skin()),
      onBack: (c) => { this.keepWater(mission, c); this.droneSelect(mission); },
      onBuild: (c) => { this.keepWater(mission, c); this.refit(mission, c); },
    });
    this.setupView = v;
    this.cleanup = () => { v.dispose(); this.setupView = null; this.actions.setOverlay?.(false); };
  }

  // Build the set-up drone (or skip the build), then fly or race it.
  refit(mission, cfg = null) {
    this.clear();
    this.actions.setOverlay?.(true);
    const race = this.isRace(mission);
    const c = normalise(cfg ?? this.waterConfig(mission) ?? {});
    const drive = driveOf(c);
    const saved = progress.load().refit;
    const go = (kit) => {
      const done = { ...c, kit };
      this.keepWater(mission, done);
      if (race) return this.murreRace(mission, done);
      progress.update((d) => { d.refit = { done: true, kit, drive, gear: c.gear ?? null, type: c.type }; });
      this.actions.startMission(mission, refitFlightOptions(mission, kit, drive, c.gear ?? null));
    };
    const r = mountRefit3D(document.body, {
      mission,
      kicker: race ? "Murre Sprint" : ROADMAP.find((x) => x.id === mission.id) ? `Delivery ${ROADMAP.findIndex((x) => x.id === mission.id) + 1}` : MAPS[mission.map]?.name ?? "",
      kit: c.kit, gear: c.gear ?? null, drive, picked: drive, prop: c.prop,
      race: race ? raceSetup(c) : null,
      skin: skinById(progress.skin()),
      returning: race ? !!progress.load().sprint : !!saved?.done,
      onDone: (kit) => { if (!race) progress.update((d) => { d.refit = { done: true, kit, drive, gear: c.gear ?? null, type: c.type }; }); },
      onStart: (kit) => go(kit),
      // back: to the setup of the drone it came from
      onExit: () => this.droneSetup(mission, c.type),
    });
    this.refitView = r;
    this.cleanup = () => { r.dispose(); this.refitView = null; this.actions.setOverlay?.(false); };
  }

  pause(session) {
    const free = session?.mission.free;
    const el = this.show(`<h2>Paused</h2>
      <div class="controls-grid">${CONTROLS.filter(([, d]) => free || !d.startsWith("Test Lab")).map(([k, d]) => `<span class="keys">${k}</span><span>${d}</span>`).join("")}</div>
      <div class="actions"><button class="btn primary" data-a="resume" autofocus>Resume</button>
        ${free ? `<button class="btn" data-a="end">End test and see results</button>` : ""}
        ${this.actions.hasHowto?.(session?.mission) ? `<button class="btn" data-a="howto">How to play</button>` : ""}
        <button class="btn" data-a="restart">Restart</button><button class="btn" data-a="menu">Quit to menu</button></div>`);
    el.querySelector('[data-a="resume"]').addEventListener("click", () => this.actions.resume());
    el.querySelector('[data-a="howto"]')?.addEventListener("click", () => { this.clear(); this.actions.howto(); });
    el.querySelector('[data-a="end"]')?.addEventListener("click", () => this.actions.endTest());
    el.querySelector('[data-a="restart"]').addEventListener("click", () => this.actions.restart());
    el.querySelector('[data-a="menu"]').addEventListener("click", () => this.actions.menu());
  }

  // ------------------------------------------------------------ results
  results(session) {
    const r = session.result;
    const m = session.mission;
    progress.record(m.id, r);
    progress.recordQuiz(r.answers.filter((a) => a.correct).map((a) => a.question));
    let runs = null;
    if (m.free && r.completed) {
      const p = session.player;
      const series = p.history.filter((_, i) => i % 2 === 0).map((h) => [Math.round(h.t), Math.round(h.temps[2] * 10) / 10, Math.round(h.temps[1] * 10) / 10]);
      runs = progress.addTestRun({
        date: new Date().toISOString().slice(0, 16).replace("T", " "), ambient: r.ambient, payload: r.payload, endAmbient: p.ambient, endPayload: p.payload,
        strategy: r.strategy, labChanges: r.labChanges, time: r.time, peaks: r.peakMargins.map((x) => x.peak), grade: r.grade.score, series, design: r.design,
      });
    }
    const fresh = progress.award(badgesForFlight({ mission: m, result: r, progress }));

    const earned = r.stars.filter((s) => s.earned).length;
    const verdict = r.delivered
      ? `${m.delivery?.orders.length > 1 ? `All ${r.orders.length} orders delivered, back at the hub in` : "Delivered in"} ${fmtClock(r.time)}${m.rivals.length ? `, ${["first", "second", "third", "fourth"][r.place - 1]} place` : ""}.`
      : r.failure ? whatHappened(session) : m.free ? `Test flight ended by the pilot after ${fmtClock(r.time)}.` : "Time ran out before the delivery.";
    const partsLabels = { delivery: "Delivery", onTime: "On-time orders", speed: "Speed bonus", thermal: "Thermal margin", cooling: "Cooling energy saved", quiz: "Quiz gates", bumps: "Wall bumps" };
    const scoreRows = Object.entries(r.parts).filter(([k, v]) => v !== 0 || ["delivery", "quiz"].includes(k)).map(([k, v]) => `<tr><td>${partsLabels[k]}</td><td>${v > 0 ? "+" : ""}${v}</td></tr>`).join("");
    const margins = r.peakMargins.map((x) => `<tr><td>${x.label} peak</td><td><span class="swatch" style="background:${PART_COLORS[{ Battery: "battery", ESC: "esc", Motor: "motor" }[x.label]] ?? tempToCss(x.peak)}"></span>${x.peak.toFixed(1)} °C <span class="muted">/ ${x.limit}</span></td></tr>`).join("");
    const g = r.grade;
    const gradeHtml = `<h3>Engineering score</h3>
      <div class="grade">
      <table class="score-table"><tr><td>Thermal margin ${(Math.abs(r.minMargin) < 0.05 ? 0 : r.minMargin).toFixed(1)} °C <span class="muted">(full points at 15 °C)</span></td><td>${g.thermal.toFixed(1)}/50</td></tr>
      <tr><td>Battery left ${(r.soc * 100).toFixed(0)} % <span class="muted">(0 at 20 %, full at 50 %)</span></td><td>${g.reserve.toFixed(1)}/30</td></tr>
      ${g.cooling === null ? `<tr class="na"><td>Cooling energy <span class="muted">(no fans fitted)</span></td><td class="muted">not scored</td></tr>` : `<tr><td>Fan energy saved vs fans always on</td><td>${g.cooling.toFixed(1)}/20</td></tr>`}</table></div>
      <p class="muted">${g.cooling === null ? `No fans, so no cooling points: ${r.completed && r.feasible ? `the score is the ${(g.thermal + g.reserve).toFixed(1)} of 80 points that apply, out of 100.` : "it is scored on the 80 points that apply, out of 100."}` : "Same formula as the website's Flight Test page."} Any broken limit, or a flight that didn't finish, scores zero.${r.relay ? ` It grades the drone's whole flight: the earlier ${Math.round(r.relay.seconds / 60)}-minute leg is included in the battery and fan energy.` : ""}</p>`;
    const race = m.rivals.length ? `<h3>Race</h3><table class="board">${r.racers.map((x, i) => `<tr class="${x.isPlayer ? "me" : ""}"><td>${x.time !== null ? i + 1 : "–"}</td><td>${x.name}</td><td>${STRATEGY_INFO[x.strategy]?.short ?? x.strategy}</td>
      <td class="n">${x.time !== null ? fmtClock(x.time) : x.failure ? cutoutTitle(x.failure) : x.status}</td><td class="n">motor ${x.peakMotor.toFixed(1)} °C</td></tr>`).join("")}</table>` : "";
    // (Dinner Rush's order board; a gate level's one parcel needs no table)
    const orders = r.orders.length > 1 ? `<h3>Orders</h3><table class="board"><tr><th>Order</th><th class="n">Pickup → drop</th><th class="n">On time</th></tr>${r.orders.map((o) => `<tr><td>${o.item} <span class="muted">+${o.mass} kg</span></td><td class="n">${o.dropT !== null ? `${(o.dropT - o.pickupT).toFixed(0)} s` : o.pickupT !== null ? "aboard" : "–"}</td><td class="n">${o.dropT !== null ? (o.onTime ? "yes" : "late") : "–"}</td></tr>`).join("")}</table>` : "";
    const quiz = r.answers.length ? `<h3>Quiz gates: ${r.quizCorrect} of ${r.quizTotal}</h3>${r.answers.map((a) => {
      const q = session.questions.find((x) => x.id === a.question);
      return `<details class="qa" open><summary><span class="q">${q.prompt}</span><span class="r ${a.correct ? "good" : "bad"}">${a.correct ? "Correct" : `You chose ${"ABC"[a.chosen]}: ${q.options[a.chosen]}`}. Answer: ${"ABC"[q.answer]}, ${q.options[q.answer]}.</span></summary><div class="e">${q.explain}</div></details>`;
    }).join("")}` : "";
    const anyDesign = runs?.some((x) => x.design);
    const compare = runs ? `<h3>Compare test runs</h3>
      <div class="seg" role="group" aria-label="Temperature to compare"><button class="btn small" data-cmp="1" aria-pressed="${!!anyDesign}">ESC</button><button class="btn small" data-cmp="0" aria-pressed="${!anyDesign}">Motor</button></div>
      <canvas class="compare-chart" style="width:100%;height:170px"></canvas>
      <table class="board compare"><tr><th>#</th><th>Air</th><th>Load</th><th>Cooling</th>${anyDesign ? "<th>Heat sink</th>" : ""}<th>Changes</th><th class="n">Time</th><th class="n">Motor peak</th><th class="n">ESC peak</th><th class="n">Score</th></tr>
      ${runs.map((x, i) => `<tr class="${i === runs.length - 1 ? "me" : ""}"><td><span class="swatch" style="background:${RUN_COLORS[i % RUN_COLORS.length]}"></span>${i + 1}</td><td>${x.ambient}${x.endAmbient !== x.ambient ? `→${x.endAmbient}` : ""} °C</td><td>${x.payload.toFixed(1)}${x.endPayload !== x.payload ? `→${x.endPayload.toFixed(1)}` : ""} kg</td><td>${x.strategy}</td>${anyDesign ? `<td>${x.design ? `${x.design.n_fins}×${x.design.fin_height_mm} / ${x.design.pad_thickness_mm.toFixed(1)}` : "baseline"}</td>` : ""}<td>${x.labChanges}</td><td class="n">${fmtClock(x.time)}</td><td class="n">${x.peaks[2].toFixed(1)} °C</td><td class="n">${x.peaks[1].toFixed(1)} °C</td><td class="n">${x.grade}</td></tr>`).join("")}</table>${anyDesign ? `<p class="muted">Heat sink: fin count × fin height (mm) / thermal pad (mm). Baseline is ${BASELINE_DESIGN.n_fins}×${BASELINE_DESIGN.fin_height_mm} / ${BASELINE_DESIGN.pad_thickness_mm.toFixed(1)}. A bigger sink also adds mass, which the motors feel.</p>` : ""}` : "";
    // the class board when the game is embedded in the website, else this browser's
    const shared = classboard.boardFor(m.id);
    const board = shared ?? progress.board(m.id);
    let mine = null;
    // after a delivery, the next one on the map (if one is still to fly)
    const starsOf = (id) => progress.best(id)?.stars ?? 0;
    const openNow = unlockedIds(starsOf, progress.unlockAll());
    const nextUp = r.delivered && !m.free && ROADMAP.some((x) => x.id === m.id) ? ROADMAP.find((x) => openNow.has(x.id) && starsOf(x.id) === 0) ?? null : null;
    const badgeHtml = fresh.length ? `<h3>Badges earned</h3><div class="badge-row">${badgeCards(fresh)}</div>${this.skinNotice(fresh.length)}` : "";
    const el = this.show(`
      <div class="results" data-native-keys role="region" aria-label="Flight debrief" tabindex="0">
        <div class="res-head">
          <div class="res-title"><h2>${m.free ? "Test flight" : r.delivered ? "Mission complete" : r.failure ? cutoutTitle(r.failure) : "Mission failed"}</h2>${r.stars.length ? starsHtml(earned, r.stars.length) : ""}</div>
          <div class="res-scores"><span>Engineering <b>${g.score}/100</b></span>${m.free ? "" : `<span>Mission points <b>${r.total}</b></span>`}</div>
          <p class="verdict ${r.delivered || (m.free && r.feasible) ? "" : "bad"}">${verdict}</p>
          ${r.stars.length ? `<ul class="star-list">${r.stars.map((s) => `<li class="${s.earned ? "earned" : ""}">${s.label}</li>`).join("")}</ul>` : ""}
        </div>
        <div class="res-band">${yourDroneHtml(session, r)}${lessonHtml(session, r)}</div>
        <div>
          ${r.failure?.kind === "battery" ? `<h3>Battery charge</h3><canvas class="charge-chart" style="width:100%;height:120px" role="img" aria-label="Battery charge over the flight, falling to the ${Math.round(session.player.P.battery.minimum_soc * 100)} % reserve at ${fmtClock(r.failure.t ?? session.player.t)}"></canvas>` : ""}
          <h3>Temperatures</h3>
          <p class="res-limit-note">Dashed horizontal lines show each part’s limit.</p>
          ${r.dive ? `<div class="chart-legend"><span class="lg-air">Air</span><span class="lg-surface">Surface</span><span class="lg-water">Under water</span><span class="lg-sea">Sea ${r.dive.seaTemp.toFixed(0)} °C</span></div>` : ""}
          <canvas class="flight-chart" style="width:100%;height:${r.dive ? 200 : 170}px"></canvas>
          <table class="score-table">${margins}${r.charge ? `<tr><td>Cooling charge left</td><td>${mwh(r.charge.leftWh)} of ${mwh(r.charge.wh)} mWh${r.charge.emptyAt !== null ? ` <span class="muted">(empty at ${fmtClock(r.charge.emptyAt)})</span>` : ""}</td></tr>` : ""}</table>
          ${diveSummary(r)}
          ${gradeHtml}
          ${race}${orders}
        </div>
        <div>
          ${badgeHtml}
          ${m.free ? compare : `<h3>Mission points breakdown</h3><table class="score-table">${scoreRows}</table>${r.fansDead && r.delivered ? `<p class="muted">No cooling points: the fans were broken, so there was no cooling choice to make.</p>` : ""}`}
          ${quiz}
          ${r.delivered && !m.free ? `<h3>${shared ? "Class leaderboard" : "Leaderboard"}</h3><div class="lb">${boardHtml(board)}</div>
            <div class="save-row"><input maxlength="14" placeholder="Your name" aria-label="Name for the leaderboard"><button class="btn" data-a="save">Save score</button></div>` : ""}
        </div>
      </div>
      <div class="actions" data-native-keys>${nextUp
        ? `<button class="btn primary" data-a="menu" autofocus>Next delivery</button><button class="btn" data-a="retry">Fly again</button>`
        : `<button class="btn primary" data-a="retry" autofocus>Fly again</button><button class="btn" data-a="menu">${m.free ? "Menu" : "Missions"}</button>`}<button class="btn" data-a="csv" title="One row per second, same columns as the website's Flight Test export">Download flight data (CSV)</button><span class="res-more" hidden>More flight details below ↓</span></div>`, "wide mission-results");
    const debrief = el.querySelector(".results");
    const moreDetails = el.querySelector(".res-more");
    const updateMore = () => { moreDetails.hidden = debrief.scrollTop + debrief.clientHeight >= debrief.scrollHeight - 4; };
    updateMore();
    debrief.addEventListener("scroll", updateMore, { passive: true });
    const observer = new ResizeObserver(updateMore);
    observer.observe(debrief);
    drawFlightChart(el.querySelector(".flight-chart"), session);
    paintPeakDiagram(el, session, r);
    const chargeCv = el.querySelector(".charge-chart");
    if (chargeCv) drawChargeChart(chargeCv, session);
    if (r.stars.length && earned === r.stars.length) confetti(this.root);
    if (runs) {
      const cv = el.querySelector(".compare-chart");
      const draw = (which) => { drawCompareChart(cv, runs, which, session.player.P); el.querySelectorAll("[data-cmp]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.cmp) === which))); };
      el.querySelectorAll("[data-cmp]").forEach((b) => b.addEventListener("click", () => draw(Number(b.dataset.cmp))));
      draw(anyDesign ? 1 : 0);
    }
    el.querySelector('[data-a="csv"]').addEventListener("click", () => {
      const csv = flightCsv(session.player, { mission: m.title, strategy: r.strategy });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
      a.download = csvFilename(m.id);
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
    el.querySelector('[data-a="retry"]').addEventListener("click", () => this.actions.restart());
    el.querySelector('[data-a="menu"]').addEventListener("click", () => (m.free ? this.actions.menu() : (this.actions.menu(), this.challenge())));
    const unsubscribe = classboard.onChange(() => {
      const lb = el.querySelector(".lb"), list = classboard.boardFor(m.id);
      if (lb && list) lb.innerHTML = boardHtml(list, mine);
    });
    this.cleanup = () => { observer.disconnect(); unsubscribe(); };
    const saveBtn = el.querySelector('[data-a="save"]');
    if (saveBtn) {
      saveBtn.addEventListener("click", () => {
        const name = el.querySelector(".save-row input").value.trim() || "Pilot";
        // the water level: the refit kit flown; a drone with no fans cooled passively
        const entry = { name, total: r.total, time: r.time, stars: earned, strategy: r.fansFitted === false ? "Passive" : r.strategy, grade: r.grade.score, date: new Date().toISOString().slice(0, 10), ...(r.dive ? { kit: r.dive.refit } : {}) };
        const list = progress.addToBoard(m.id, entry);
        mine = entry;
        classboard.submit(m.id, entry);
        const sharedNow = classboard.boardFor(m.id);
        el.querySelector(".lb").innerHTML = sharedNow ? boardHtml(sharedNow, entry) : list ? boardHtml(list, entry) : `<p class="muted">This browser blocks saved data, so the leaderboard can't be stored.</p>`;
        el.querySelector(".save-row").remove();
      });
    }
  }

  // ------------------------------------------------------------ badges
  badges(back = () => this.menu()) {
    const have = progress.badges();
    const n = Object.keys(have).length;
    const el = this.show(`
      <div class="sheet-head"><h2>Badges</h2><button class="icon-btn small" data-a="close" aria-label="Close">${icon("close", "ico")}</button></div>
      <div class="bg-progress"><div class="bar"><i style="width:${(100 * n) / BADGES.length}%"></i></div><span><b>${n}</b> of ${BADGES.length}</span></div>
      <div class="bg-grid">${BADGES.map((b) => {
        const got = !!have[b.id];
        return `<div class="bg-card ${got ? "got" : ""}" tabindex="0" title="${got ? b.teaches : b.how}">
          <div class="bg-medal">${medallion(b.icon, got)}${got ? "" : `<span class="bg-lock">${icon("lock", "ico")}</span>`}</div>
          <div class="bg-name">${b.name}</div>
          <div class="bg-how">${got ? b.teaches : b.how}</div>
        </div>`;
      }).join("")}</div>`, "wide badges-sheet");
    el.querySelector('[data-a="close"]').addEventListener("click", back);
  }
  paint(back = () => this.roadmap()) {
    const n = Object.keys(progress.badges()).length;
    const current = progress.skin();
    const el = this.show(`
      <div class="sheet-head"><h2>Paint</h2><button class="icon-btn small" data-a="close" aria-label="Close">${icon("close", "ico")}</button></div>
      <p class="muted">Paint only: every colour flies the same simulated drone. Badges unlock more.</p>
      ${paintSwatches(n, current)}`, "paint");
    el.querySelectorAll("[data-skin]").forEach((b) => b.addEventListener("click", () => {
      if (b.getAttribute("aria-disabled") === "true") return;
      progress.setSkin(b.dataset.skin);
      this.actions.setSkin(skinById(b.dataset.skin));
      this.paint(back);
    }));
    el.querySelector('[data-a="close"]').addEventListener("click", back);
  }

}

// A short burst of confetti (CSS only) for a perfect run.
function confetti(root) {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const box = document.createElement("div");
  box.className = "confetti";
  const cols = ["#f2c14e", "#5fd3f3", "#7fdc9a", "#b59cff", "#ff7a6b"];
  for (let i = 0; i < 90; i++) {
    const c = document.createElement("i");
    c.style.left = `${Math.random() * 100}%`;
    c.style.background = cols[i % cols.length];
    c.style.animationDelay = `${Math.random() * 0.6}s`;
    c.style.animationDuration = `${2.2 + Math.random() * 1.6}s`;
    c.style.setProperty("--dx", `${(Math.random() - 0.5) * 220}px`);
    c.style.setProperty("--r", `${(Math.random() - 0.5) * 1440}deg`);
    box.append(c);
  }
  root.append(box);
  setTimeout(() => box.remove(), 4500);
}

const RUN_COLORS = ["#b59cff", "#5fd3f3", "#7fdc9a", "#f2c14e", "#f98e09", "#ff4d3d"];

function boardHtml(list, mine = null) {
  if (!list.length) return `<p class="muted">No saved scores yet. Save yours to start the board.</p>`;
  return `<table class="board"><tr><th>#</th><th>Pilot</th><th>Time</th><th>${list.some((e) => e.kit) ? "Refit" : "Cooling"}</th><th class="n">Eng.</th><th class="n">Score</th></tr>${list.map((e, i) =>
    `<tr class="${e === mine || (mine && e.name === mine.name && e.total === mine.total && e.date === mine.date) ? "me" : ""}"><td>${i + 1}</td><td>${esc(e.name)}</td><td>${fmtClock(e.time)}</td><td>${esc(e.kit ? kitLabel(e.kit) : e.strategy)}</td><td class="n">${e.grade ?? "–"}</td><td class="n">${e.total}</td></tr>`).join("")}</table>`;
}

// The water level's dive, in six tiles: how deep and how long, the
// entries and exits, the pod hand-over (its net force in water before ->
// after) and the swim's peaks (thrust per motor, phase current).
function diveSummary(r) {
  const d = r.dive;
  if (!d) return "";
  const n = (x) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(1)}`;
  const tile = (v, u, label, title = "") => `<div class="bf-tile"${title ? ` title="${title}"` : ""}><b>${v}${u ? `<small>${u}</small>` : ""}</b><span>${label}</span></div>`;
  const hard = d.entries.filter((e) => e.hard).length;
  return `<h3>Dive <span class="muted">${DRIVE_LABEL[d.drive ?? "direct"]}${d.gear ? ` ${d.gear}:1` : ""} · ${kitLabel(d.refit)}</span></h3>
    <div class="bf-tiles dive-sum">
      ${tile(d.maxDepth.toFixed(1), "m", "Deepest")}
      ${tile(fmtClock(d.waterTime), "", "Under water")}
      ${tile(`${d.entries.length} / ${d.breaches.length}`, "", `Entries / exits${hard ? ` · ${hard} hard` : ""}`, d.breaches.map((b) => `${b.kind} at ${fmtClock(b.t)}`).join(", "))}
      ${tile(d.podNet ? `${n(d.podNet.before)}→${n(d.podNet.after)}` : "–", d.podNet ? "N" : "", d.podNet ? "Pod hand-over" : "Pod not handed over", d.podNet ? `Net force in water before and after the hand-over, at ${fmtClock(d.podNet.t)}` : "")}
      ${tile(d.peakThrustN.toFixed(1), "N", "Peak thrust per motor")}
      ${tile(d.peakCurrentA.toFixed(1), "A", "Peak current, of 30")}
    </div>
    ${birdTable(d.drive ?? "direct", r.ambient)}`;
}

// Your drone, the other drive and a murre (a seabird that flies and dives
// on the same wings): only like-for-like numbers (sim/refit.js birdCompare).
function birdTable(mine, ambient) {
  const c = birdCompare(Number.isFinite(ambient) ? { ambient } : {}), m = c.murre;
  const cols = DRIVES.map((k) => [k, c[k]]);
  const head = cols.map(([k]) => `<th class="${k === mine ? "me" : ""}">${DRIVE_LABEL[k]}${k === mine ? " <small>you</small>" : ""}</th>`).join("");
  const row = (label, cells, bird) => `<tr><td>${label}</td>${cells.map(([k, v]) => `<td class="n${k === mine ? " me" : ""}">${v}</td>`).join("")}<td class="n bird">${bird}</td></tr>`;
  const ratio = Math.round(c[c.closest].mass / m.mass);
  return `<h3>Drone vs bird <span class="muted">${m.name}</span></h3>
    <table class="bird-vs"><tr><th></th>${head}<th class="bird">Murre</th></tr>
      ${row("Top swim speed", cols.map(([k, f]) => [k, `${f.swim.toFixed(2)} m/s`]), `${m.swim} m/s`)}
      ${row("Dives to", cols.map(([k, f]) => [k, `${f.depth[0]}–${f.depth[1]} m`]), `${m.depth[0]}–${m.depth[1]} m`)}
      ${row("Mass", cols.map(([k, f]) => [k, `${f.mass.toFixed(2)} kg`]), `${m.mass.toFixed(1)} kg`)}
      ${row(`Battery at ${c.direct.at} m/s`, cols.map(([k, f]) => [k, `${Math.round(f.swimW)} W`]), "–")}
    </table>
    <p class="bird-note">Closest to the bird: the ${DRIVE_LABEL[c.closest].toLowerCase()}, swimming like a murre at ${ratio}× its mass. <span class="muted">${m.sources.join("; ")}</span></p>`;
}

// ------------------------------------------------------------ results: your drone, and what the flight teaches
// How the flight was flown, from the once-a-second history: each sample's
// motor heat filed under hover, climb, cruise or descent (air), or the
// medium it was in (the water levels). Ground time is left out.
const PHASES_AIR = [["hover", "Hovering"], ["climb", "Climbing"], ["cruise", "Flying level"], ["descend", "Descending"]];
const PHASES_WET = [["air", "In the air"], ["surface", "On the surface"], ["water", "Under water"]];
function flightPhases(history, wet = false) {
  const acc = {};
  for (let i = 1; i < history.length; i++) {
    const a = history[i - 1], b = history[i];
    if (!(b.throttle > 0.05) || !Number.isFinite(b.rates?.motorHeat)) continue;
    let k;
    if (wet) k = b.medium ?? "air";
    else {
      if (b.alt < 0.3) continue;
      const vy = (b.alt - a.alt) / Math.max(1e-6, b.t - a.t);
      const vh = Math.sqrt(Math.max(0, b.speed * b.speed - vy * vy));
      k = vy > 0.6 ? "climb" : vy < -0.6 ? "descend" : vh >= 3 ? "cruise" : "hover";
    }
    (acc[k] ??= []).push(b.rates.motorHeat);
  }
  return (wet ? PHASES_WET : PHASES_AIR).filter(([k]) => (acc[k]?.length ?? 0) >= 3).map(([k, label]) => ({
    key: k, label, heat: acc[k].reduce((x, y) => x + y, 0) / acc[k].length,
  }));
}

function lessonHtml(session, r) {
  const phases = flightPhases(session.player.history, !!r.dive);
  const top = Math.max(1, ...phases.map((x) => x.heat));
  const bars = phases.map((x) => `<div class="tb-row"><span class="tb-k">${x.label}</span><span class="tb-bar"><i style="width:${(100 * x.heat / top).toFixed(1)}%"></i></span><b>${x.heat.toFixed(0)} W</b></div>`).join("");
  const by = Object.fromEntries(phases.map((x) => [x.key, x]));
  let line = "Some of the power going into the motor becomes heat. Compare a steady hover with a climb on your next flight.";
  if (r.dive) {
    line = "Heat generated and temperature tell different stories. The temperature chart shows what happened as the drone moved between air and water.";
  } else if (by.climb && by.hover && Math.round(by.climb.heat) > Math.round(by.hover.heat)) {
    line = "Your motors made more heat while climbing than while hovering. Climbing requires power to lift the drone.";
  } else if (by.hover && by.cruise && Math.round(by.cruise.heat) < Math.round(by.hover.heat)) {
    line = "Your motors made less heat in level flight than in hover. Airflow through the rotors can reduce the power needed for a given thrust.";
  }
  return `<section class="res-card res-teach" aria-label="What this flight teaches">
    <h3>What this flight teaches</h3>
    <p class="tb-cap"${bars ? "" : " hidden"}>Average heat per motor on this flight${r.dive ? "" : " · depends on speed and payload"}</p>
    <div class="tb">${bars}</div>
    ${line ? `<p class="tb-line">${line}</p>` : ""}
  </section>`;
}

// what the drone carried: a delivery's order(s) in the pod, or a set payload
function carried(m, r) {
  const d = m.delivery;
  if (!d) return `${r.payload.toFixed(1)} kg payload`;
  if (d.orders.length === 1) return `${esc(d.orders[0].item)} ${d.orders[0].mass} kg <span class="muted">in a ${d.pod} kg pod</span>`;
  return `${d.orders.length} orders <span class="muted">in a ${d.pod} kg pod</span>`;
}

function yourDroneHtml(session, r) {
  const p = session.player, P = p.P;
  const parts = partsByMargin([p.peak[0], p.peak[1], p.peak[2], p.peak[3]], P);
  const close = parts[0];
  const why = { motor: "A gentler climb reduces the load on the motors.", esc: r.fansFitted === false ? "The refit conducts heat through the hull." : "The heat sink and fans carry heat away from the ESCs.", battery: "Its heat grows with the current squared." }[close.key];
  const d = r.design ?? BASELINE_DESIGN;
  const fans = r.fansFitted === false ? "None (sealed)" : `${STRATEGY_INFO[r.strategy]?.short ?? r.strategy}${r.fansDead ? " · failure in flight" : ""}`;
  const fanEnergy = `${mwh(r.coolingWh)} mWh${r.relay ? " whole flight" : ""} <span class="muted">· ${mwh(r.alwaysOnWh)} mWh always on</span>`;
  const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  const rows = [
    r.dive ? row("Drive", `${DRIVE_LABEL[r.dive.drive ?? "direct"]}${r.dive.gear ? ` ${r.dive.gear}:1` : ""}`) : "",
    r.dive ? row("Refit", esc(kitLabel(r.dive.refit))) : "",
    row(r.fansFitted === false ? "Fans" : "Final fan mode", fans),
    r.fansFitted === false ? "" : row("Fan energy", fanEnergy),
    r.dive ? "" : row("Heat sinks", `${d.n_fins} fins × ${d.fin_height_mm} mm · ${d.pad_thickness_mm.toFixed(1)} mm pad`),
    row(session.mission.delivery ? "Mission load" : "Payload", carried(session.mission, r)),
    row(r.dive ? "Air / sea" : "Air", r.dive ? `${r.ambient.toFixed(0)} / ${r.dive.seaTemp.toFixed(0)} °C` : `${r.ambient.toFixed(0)} °C`),
  ].join("");
  return `<section class="res-card res-drone" aria-label="Your drone">
    <h3>Your drone</h3>
    <div class="rd-body"><div class="rd-dia">${droneSvg()}<span>Peak vs. limit</span></div><dl class="rd-spec">${rows}</dl></div>
    <p class="rd-close">${close.margin >= 0 ? `Closest call: <b>${close.short} ${close.t.toFixed(1)} °C</b> of ${close.lim} °C <span class="muted">(${close.margin.toFixed(1)} °C to spare)</span>.` : `Over its limit: <b>${close.short} ${close.t.toFixed(1)} °C</b> of ${close.lim} °C.`} ${why}</p>
  </section>`;
}

// Use warning colours only when a component approached its limit.
function paintPeakDiagram(root, session, r) {
  const svg = root.querySelector(".res-drone .dd-svg");
  if (!svg) return;
  const p = session.player, P = p.P;
  const parts = partsByMargin([p.peak[0], p.peak[1], p.peak[2], p.peak[3]], P);
  for (const x of parts) svg.querySelector(`.dd-${x.key === "esc" ? "escs" : x.key === "motor" ? "motors" : "battery"}`)?.style.setProperty("--c", x.margin < 5 ? "var(--danger)" : x.margin < 10 ? "var(--warn)" : "#8096ab");
  svg.querySelector(`.dd-${parts[0].key === "esc" ? "escs" : parts[0].key === "motor" ? "motors" : "battery"}`)?.classList.add("top");

  svg.classList.add(r.fansFitted === false ? "fans-none" : r.fansDead ? "fans-dead" : "fans-off");
}

// Plain-language account of a failure, from the model state at that moment.
function whatHappened(session) {
  const p = session.player;
  const f = p.failure;
  const r = f.rates;   // the model's rates when it tripped
  const fell = p.crash && p.crash.height > 0.5 ? ` and the drone fell ${Math.round(p.crash.height)} m` : "";
  if (f.kind === "battery") return `Battery cut-off at the ${Math.round(f.limit * 100)} % reserve, ${fmtClock(f.t)} into the flight: the power was cut${fell}. <span class="try">Hovering and climbing drain the battery fastest: fly straight and level, and land sooner.</span>`;
  const what = f.component === "Battery" ? "the battery management cut the power" : "the motors stopped";
  const base = `${cutoutTitle(f)} at ${f.limit} °C, ${fmtClock(f.t)} into the flight: ${what}${fell}.`;
  // the water level: current, potting and the sea, not throttle and fans (src/sim/diveTelemetry.js)
  const wet = session.diver ? diveFailureDetail(p) : null;
  if (wet) return `${base} ${wet}`;
  if (f.component === "Motor") {
    const v = f.vel;
    const speed = Math.hypot(v.x, v.z);
    const advice = v.y > 0.8 ? "Fans can't cool a motor. A gentler climb needs less power."
      : speed < 4 ? "Fans can't cool a motor. Hovering is the most power-hungry way to fly; moving forward would have needed less power."
        : "Fans can't cool a motor. A lighter payload or a cooler day lowers the power it needs.";
    return `${base} At that moment each motor was turning ${r.motor_heat_W.toFixed(0)} W into heat at ${Math.round(r.throttle * 100)} % throttle, and the propeller wash removed ${r.motor_rejection_W.toFixed(0)} W. <span class="try">${advice}</span>`;
  }
  if (f.component === "ESC") {
    const advice = p.fanHealthAt(f.t) < 1 ? "With the fans broken, only less power (fast, level flight) keeps the ESCs cooler."
      : p.chargeEmpty ? `The cooling charge ran out at ${fmtClock(p.chargeEmptyAt)} and the fans stopped. Auto runs them at half speed or less, which uses at least 8 times less charge than Max.`
        : r.fan_speed < 0.05 ? "The fans were off. Turning them on moves more heat off the heat sink."
          : "Fast, level flight needs less power, so the ESCs make less heat.";
    return `${base} Each ESC made ${r.esc_heat_W.toFixed(1)} W while its heat sink shed ${r.sink_rejection_W.toFixed(1)} W with the fans at ${Math.round(r.fan_speed * 100)} %. <span class="try">${advice}</span>`;
  }
  return `${base} Battery I²R heating was ${r.battery_heat_W.toFixed(1)} W at ${r.battery_current_A.toFixed(0)} A.`;
}

// Size a canvas to its on-screen box (crisp at any pixel ratio).
function prep(cv) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = cv.clientWidth || 420, H = cv.clientHeight || 170;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g = cv.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.font = "500 12px 'Plex Cond', sans-serif";
  return { g, W, H };
}

// Axes shared by the results charts: °C on the left, time along the bottom.
function tempAxes(g, W, H, lo, hi, T, box) {
  const { l, r, t, b } = box;
  const X = (x) => l + (x / T) * (W - l - r);
  const Y = (v) => H - b - ((v - lo) / (hi - lo)) * (H - t - b);
  g.textBaseline = "middle"; g.textAlign = "right"; g.fillStyle = "#a5b6c6";
  const step = hi - lo > 60 ? 20 : 10;
  for (let v = lo; v <= hi + 1e-9; v += step) {
    g.fillText(`${v} °C`, l - 6, Y(v));
    g.strokeStyle = "rgba(160,190,215,0.14)"; g.lineWidth = 1; g.beginPath(); g.moveTo(l, Y(v)); g.lineTo(W - r, Y(v)); g.stroke();
  }
  g.textBaseline = "alphabetic"; g.textAlign = "left"; g.fillText("0:00", l, H - 3);
  g.textAlign = "right"; g.fillText(fmtClock(T), W - r, H - 3);
  g.textAlign = "center"; g.fillText(fmtClock(T / 2), (l + W - r) / 2, H - 3);
  g.textAlign = "left";
  return { X, Y };
}

// The water level's medium shading (the drone's history marks where it was)
const MEDIUM_FILL = { water: "rgba(63,169,245,0.16)", surface: "rgba(127,220,230,0.10)" };

function drawFlightChart(cv, session) {
  const { g, W, H } = prep(cv);
  const p = session.player;
  const h = p.history;
  const dive = session.result?.dive ?? null;
  const T = Math.max(10, p.t);
  const seaT = dive ? dive.seaTemp : null;
  const lo = Math.floor(Math.min(...h.map((x) => Math.min(...x.temps.slice(0, dive ? 4 : 3))), session.ambient, p.ambient, seaT ?? Infinity) / 10) * 10;
  const hi = 100;
  const box = { l: 46, r: 62, t: dive ? 18 : 8, b: 20 };
  // the water level: where the drone was, shaded behind everything (air left clear)
  if (dive) {
    const X0 = (t) => box.l + (t / T) * (W - box.l - box.r);
    // one rectangle per stretch in the same medium (edges halfway between samples)
    for (let k = 0; k < h.length;) {
      let j = k;
      while (j + 1 < h.length && h[j + 1].medium === h[k].medium) j++;
      const fill = MEDIUM_FILL[h[k].medium];
      if (fill) {
        const t0 = k ? (h[k - 1].t + h[k].t) / 2 : 0, t1 = j < h.length - 1 ? (h[j].t + h[j + 1].t) / 2 : T;
        g.fillStyle = fill; g.fillRect(Math.round(X0(t0)), box.t, Math.round(X0(t1)) - Math.round(X0(t0)), H - box.t - box.b);
      }
      k = j + 1;
    }
  }
  const { X, Y } = tempAxes(g, W, H, lo, hi, T, box);
  // a dashed event line; its label above the plot unless it would overlap the last one
  const marks = [];
  const vmark = (t, label, color) => {
    const px = X(t);
    g.strokeStyle = color; g.globalAlpha = 0.75; g.setLineDash([3, 4]); g.lineWidth = 1;
    g.beginPath(); g.moveTo(px, box.t - 2); g.lineTo(px, H - box.b); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    const w = g.measureText(label).width;
    if (marks.some((m) => Math.abs(m - px) < w / 2 + 22)) return;
    marks.push(px);
    g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.fillText(label, Math.max(box.l + w / 2, px), box.t - 5); g.textAlign = "left";
  };
  // payload changes (pickups / drops / lab; the water level's pod) as faint markers
  let lastLoad = h[0]?.payload, lastLabelX = -Infinity;
  for (const x of h) {
    if (x.payload === lastLoad) continue;
    const dm = x.payload - lastLoad, px = X(x.t);
    lastLoad = x.payload;
    if (dive) { vmark(x.t, "pod", "#f2c14e"); continue; }
    g.strokeStyle = "rgba(242,193,78,0.7)"; g.setLineDash([3, 4]); g.lineWidth = 1;
    g.beginPath(); g.moveTo(px, box.t + 12); g.lineTo(px, H - box.b); g.stroke(); g.setLineDash([]);
    if (px - lastLabelX > 44) { g.fillStyle = "#f2c14e"; g.textAlign = "center"; g.fillText(`${dm > 0 ? "+" : "−"}${Math.abs(dm).toFixed(1)} kg`, px, box.t + 9); g.textAlign = "left"; lastLabelX = px; }
  }
  if (dive) {
    // every entry ("dive") and exit ("breach", or "lift-off" from floating)
    for (const e of dive.entries) vmark(e.t, e.hard ? "slam" : "dive", "#5fd3f3");
    for (const b of dive.breaches) vmark(b.t, b.kind === "breach" ? "breach" : "lift-off", "#eef3f6");
    // the sea's temperature, dashed
    g.strokeStyle = "#3fa9f5"; g.globalAlpha = 0.8; g.setLineDash([2, 4]); g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(box.l, Y(seaT)); g.lineTo(W - box.r, Y(seaT)); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
  }
  const series = [[2, PART_COLORS.motor, p.P.motor.temp_limit, "Motor"], [1, PART_COLORS.esc, p.P.esc.temp_limit, "ESC"], [0, PART_COLORS.battery, p.P.battery.temp_limit, "Battery"]];
  if (dive) series.push([3, PART_COLORS.sink, null, "Sink"]);
  for (const [i, c, lim] of series) {
    if (lim !== null && lim <= hi) { g.strokeStyle = c; g.globalAlpha = 0.55; g.setLineDash([6, 5]); g.lineWidth = 1.2; g.beginPath(); g.moveTo(box.l, Y(lim)); g.lineTo(W - box.r, Y(lim)); g.stroke(); }
    g.setLineDash([]); g.globalAlpha = 1; g.lineWidth = i === 3 ? 1.6 : 2.2;
    g.beginPath(); h.forEach((x, k) => (k ? g.lineTo(X(x.t), Y(x.temps[i])) : g.moveTo(X(x.t), Y(x.temps[i])))); g.stroke();
  }
  // End labels in the right margin, spread 14 px apart and kept inside the
  // plot (pushed down from the top, then back up from the bottom), so they
  // never overlap even when the lines end together
  const last = h[h.length - 1];
  if (last) {
    const labels = series.map(([i, c, , name]) => ({ c, name, y: Y(last.temps[i]) }));
    if (dive) labels.push({ c: "#3fa9f5", name: "Sea", y: Y(seaT) });
    labels.sort((a, b) => a.y - b.y);
    const top = box.t + 6, bottom = H - box.b - 6, gap = 14;
    for (let k = 0; k < labels.length; k++) labels[k].y = Math.max(labels[k].y, k ? labels[k - 1].y + gap : top);
    for (let k = labels.length - 1; k >= 0; k--) labels[k].y = Math.min(labels[k].y, k < labels.length - 1 ? labels[k + 1].y - gap : bottom);
    g.textBaseline = "middle"; g.textAlign = "left";
    for (const l of labels) { g.fillStyle = l.c; g.fillText(l.name, W - box.r + 6, l.y); }
    g.textBaseline = "alphabetic";
  }
}

// A battery cut-off: the charge that ran out, against the reserve it hit
function drawChargeChart(cv, session) {
  const { g, W, H } = prep(cv);
  const p = session.player, h = p.history;
  const T = Math.max(10, p.t), res = p.P.battery.minimum_soc * 100;
  const box = { l: 46, r: 62, t: 14, b: 20 };
  const X = (t) => box.l + (t / T) * (W - box.l - box.r);
  const Y = (v) => H - box.b - (v / 100) * (H - box.t - box.b);
  g.textBaseline = "middle"; g.textAlign = "right"; g.fillStyle = "#a5b6c6";
  for (const v of [0, Math.round(res), 50, 100]) {
    g.fillText(`${v} %`, box.l - 6, Y(v));
    g.strokeStyle = "rgba(160,190,215,0.14)"; g.lineWidth = 1; g.beginPath(); g.moveTo(box.l, Y(v)); g.lineTo(W - box.r, Y(v)); g.stroke();
  }
  g.textBaseline = "alphabetic"; g.textAlign = "left"; g.fillText("0:00", box.l, H - 3);
  g.textAlign = "right"; g.fillText(fmtClock(T), W - box.r, H - 3); g.textAlign = "left";
  // the reserve, dashed, labelled in the right margin
  g.strokeStyle = "#ff6b5e"; g.setLineDash([6, 5]); g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(box.l, Y(res)); g.lineTo(W - box.r, Y(res)); g.stroke(); g.setLineDash([]);
  g.fillStyle = "#ff6b5e"; g.textBaseline = "middle"; g.fillText("reserve", W - box.r + 6, Y(res)); g.textBaseline = "alphabetic";
  // the charge, sampled each second, ending where it hit the reserve (the cut-off)
  const tc = p.failure?.t ?? p.t;
  g.strokeStyle = PART_COLORS.battery; g.lineWidth = 2.2;
  g.beginPath(); h.forEach((x, k) => (k ? g.lineTo(X(x.t), Y(x.soc * 100)) : g.moveTo(X(x.t), Y(x.soc * 100)))); g.lineTo(X(tc), Y(res)); g.stroke();
  g.fillStyle = "#ff6b5e"; g.beginPath(); g.arc(X(tc), Y(res), 4, 0, Math.PI * 2); g.fill();
  g.textAlign = "center"; g.fillText(`cut-off ${fmtClock(tc)}`, Math.min(Math.max(X(tc), box.l + 40), W - box.r - 40), box.t - 3); g.textAlign = "left";
}

// which: 0 = motor, 1 = ESC (runs saved before the Design Lab have motor only)
function drawCompareChart(cv, runs, which = 0, P) {
  const { g, W, H } = prep(cv);
  const col = which === 1 ? 2 : 1;
  const limit = which === 1 ? P.esc.temp_limit : P.motor.temp_limit;
  runs = runs.map((r) => ({ ...r, series: r.series.filter((x) => Number.isFinite(x[col])).map((x) => [x[0], x[col]]) }));
  const T = Math.max(10, ...runs.map((r) => r.time));
  const all = runs.flatMap((r) => r.series.map((x) => x[1]));
  const lo = Math.floor(Math.min(...all, 20) / 10) * 10, hi = Math.max(90, Math.ceil(Math.max(...all) / 10) * 10);
  const box = { l: 46, r: 34, t: 8, b: 20 };
  const { X, Y } = tempAxes(g, W, H, lo, hi, T, box);
  g.strokeStyle = "#ff4d3d"; g.setLineDash([6, 5]); g.lineWidth = 1.2; g.beginPath(); g.moveTo(box.l, Y(limit)); g.lineTo(W - box.r, Y(limit)); g.stroke(); g.setLineDash([]);
  g.fillStyle = "#ff4d3d"; g.fillText("limit", W - box.r + 4, Y(limit) + 4);
  runs.forEach((r, i) => {
    g.strokeStyle = RUN_COLORS[i % RUN_COLORS.length]; g.lineWidth = i === runs.length - 1 ? 3 : 1.8; g.globalAlpha = i === runs.length - 1 ? 1 : 0.8;
    g.beginPath(); r.series.forEach(([t, v], k) => (k ? g.lineTo(X(t), Y(v)) : g.moveTo(X(t), Y(v)))); g.stroke();
  });
  g.globalAlpha = 1;
}
