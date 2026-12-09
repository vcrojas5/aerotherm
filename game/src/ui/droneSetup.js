// ============================================================
// Set up your drone: one screen for both water levels (the Atlantis dive
// and the Murre Sprint), after the drone select (src/ui/droneSelect.js)
// and before the build (src/ui/refit3d.js). The drone type is chosen;
// here the player chooses its parts, each a choice the validated model
// already has:
//   the water props' size (the water-prop drone, Murre Sprint only:
//     6, 8, 10 or 12 in of her prop's shape, W21; they can't fly it)
//   the water gear (the gearbox drone: 3:1, 5:1, 8:1, W20; the
//     water-prop drone: straight on, or the gearbox at a ratio)
//   the motors' potting (filled or plain epoxy: the seal's resistance)
//   the dry box's hull (acrylic or aluminium)
//   the fans (out, or IP68 fans kept in the box)
// and, in the Murre Sprint, the bird (its cruise or its sprint) and the
// pace the autopilot is asked to hold.
// Beside the choices, the model's numbers for the setup as bars (under
// water flat out; hovering in the level's hot air, at Atlantis; against
// the murre, in the race), a line per choice on what the chosen option
// costs and gives, and a verdict; a test run (Atlantis: the whole level
// flown by the autopilot, sim/trial.js; the race: the race itself,
// sim/murreRace.js) then gives the real outcome. Every figure is
// sim/refit.js diveSetupView's (test/setupParity.test.js holds it to the
// Python model) or the race model's (test/raceParity.test.js).
//
// A clearly named button goes back to the drone type selection; the
// primary one builds the drone as set up.
// Keys: Enter builds, Esc goes back.
// ============================================================

import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { makeParams } from "../physics/params.js";
import { waterPropParams } from "../physics/aquatic.js";
import { createDrone } from "../render/droneModel.js";
import {
  diveSetupView, diveSetupSheet, refitPreset, kitOf, kitParts, GEAR_OPTIONS, DEFAULT_GEAR, DEFAULT_REFIT, ALL_KITS, DRIVE_LABEL, DRIVE_SOURCE,
  HER_PROP_IN, WATER_PROPS,
} from "../sim/refit.js";
import { cachedTrial, peekTrial, diveTrialLine } from "../sim/trial.js";
import { setupSheet as raceSheet, runRace, keepUp, birdFacts, paceOptions, BIRDS, RACE, ENERGY_BUDGET_J } from "../sim/murreRace.js";
import { icon } from "./icons.js";

const PLAY = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>`;
// the drone types (ui/droneSelect.js): her three drives, and the race's water-prop drone
export const TYPES = ["direct", "geared", "coaxial", "water"];
const NAME = { direct: "same-prop drone", geared: "gearbox drone", coaxial: "eight-rotor drone", water: "water-prop drone" };
const LABEL = { ...DRIVE_LABEL, water: "Water props" };
const SUB = { ...Object.fromEntries(Object.entries(DRIVE_SOURCE).map(([k, v]) => [k, `Like the ${v}`])), water: "Your motors on small props, for this swim only" };
const DEFAULT_WATER_PROP = 6;
const GEAR_LABEL = (g) => (g ? `${g}:1` : "Direct");

// A setup, as the screen holds it: { type, gear, prop, kit } (+ bird, pace in the race).
// Its drive (the refit's): the eight rotors, the gearbox (any type with a gear), or straight on.
export const driveOf = (c) => (c.type === "coaxial" ? "coaxial" : c.gear ? "geared" : "direct");
// the setup's sheet config (sim/refit.js diveSetupSheet) and race setup (sim/murreRace.js)
export const sheetConfig = (c) => ({ drive: driveOf(c), gear: c.gear ?? null, kit: c.kit, prop: c.prop });
export const raceSetup = (c) => ({ prop: c.prop, gear: c.gear ?? 1, rotors: c.type === "coaxial" ? 8 : 4, kit: c.kit, pace: c.pace ?? null, bird: c.bird ?? "cruise" });
// the setup a race setup stands for (the reverse of raceSetup)
export function fromRace(r = {}) {
  const type = r.rotors === 8 ? "coaxial" : r.prop && r.prop !== HER_PROP_IN ? "water" : r.gear > 1 ? "geared" : "direct";
  return normalise({ type, gear: r.gear > 1 ? r.gear : null, prop: r.prop, kit: r.kit, pace: r.pace ?? null, bird: r.bird ?? "cruise" });
}
// a setup kept inside its type: what the type doesn't offer goes to its default
export function normalise(c = {}) {
  const type = TYPES.includes(c.type) ? c.type : "direct";
  const kit = ALL_KITS.includes(c.kit) ? c.kit : DEFAULT_REFIT;
  const prop = type === "water" ? (WATER_PROPS.includes(c.prop) ? c.prop : DEFAULT_WATER_PROP) : HER_PROP_IN;
  const gear = type === "geared" ? (GEAR_OPTIONS.includes(c.gear) ? c.gear : DEFAULT_GEAR)
    : type === "water" ? (GEAR_OPTIONS.includes(c.gear) ? c.gear : null) : null;
  return { ...c, type, kit, prop, gear };
}

// The choices, in the order shown. `types`: the drone types that have it; `race`: the race only.
function knobsFor(type, race) {
  const all = [
    { id: "prop", label: "Water props", types: ["water"], options: WATER_PROPS.map((p) => ({ v: p, label: `${p} in` })) },
    { id: "gear", label: "Water gear", types: ["geared"], options: GEAR_OPTIONS.map((g) => ({ v: g, label: `${g}:1` })) },
    { id: "gear", label: "Water gear", types: ["water"], options: [null, ...GEAR_OPTIONS].map((g) => ({ v: g, label: GEAR_LABEL(g) })) },
    { id: "potting", label: "Motor potting", options: [{ v: "filled", label: "Filled epoxy" }, { v: "unfilled", label: "Plain epoxy" }] },
    { id: "hull", label: "Dry box hull", options: [{ v: "acrylic", label: "Acrylic" }, { v: "aluminium", label: "Aluminium" }] },
    { id: "fans", label: "Fans", options: [{ v: false, label: "Taken out" }, { v: true, label: "IP68 fans kept" }] },
    { id: "bird", label: "The murre", race: true, options: Object.values(BIRDS).map((b) => ({ v: b.id, label: `${b.label} · ${b.speed} m/s` })) },
    { id: "pace", label: "Pace", race: true, range: true },
  ];
  return all.filter((k) => (!k.types || k.types.includes(type)) && (!k.race || race));
}

// a number and its unit stay on one line
const tidy = (t) => t.replace(/(\d) (°C|K\/W|W\/K|m\/s|W\b|s\b|g\b|A\b|m\b|%|kJ|kg|N\b)/g, "$1 $2");
const kJ = (j) => `${(j / 1000).toFixed(1)} kJ`;

// What the race adds to the sheet: the bird, and keeping up with it.
function raceRows(c) {
  const st = raceSetup(c), B = BIRDS[st.bird] ?? BIRDS.cruise, s = raceSheet({ ...st, pace: null }), a = raceSheet(st);
  const k = keepUp(st, B), pw = k.reaches ? k.power : s.power, ratio = pw / B.powerW;
  const est = a.power * (RACE.distance / a.pace);
  return [
    { k: "keep", label: k.reaches ? `Power to swim at the bird's ${B.speed} m/s` : `Flat out (${s.top.toFixed(2)} m/s): short of the bird's ${B.speed} m/s`,
      v: `${Math.round(pw)} W · ${Math.round(ratio)}× the bird's`, w: Math.min(1, ratio / 80), bad: !k.reaches },
    { k: "energy", label: `Energy for the ${RACE.distance} m at ${a.pace.toFixed(2)} m/s (steady)`, v: kJ(est), w: est / 70000, mark: ENERGY_BUDGET_J / 70000, good: est <= ENERGY_BUDGET_J },
  ];
}
function raceLines(c) {
  const st = raceSetup(c), B = BIRDS[st.bird] ?? BIRDS.cruise, s = raceSheet({ ...st, pace: null }), a = raceSheet(st);
  return {
    bird: `${B.species}: ${B.speed} m/s over the ${RACE.distance} m, about ${Math.round(B.powerW)} W of food energy. ${B.source}.`,
    pace: st.pace == null
      ? `Flat out, ${s.top.toFixed(2)} m/s on ${Math.round(s.power)} W. Slower costs far less: drag power grows as the speed cubed.`
      : `${a.pace.toFixed(2)} m/s on ${Math.round(a.power)} W, against ${Math.round(s.power)} W flat out (${s.top.toFixed(2)} m/s).`,
  };
}
// Does this setup beat the bird? The race's own outcome, not the top speed's:
// the drone starts from rest and the bird at speed (MR1), so a drone a little
// faster than the bird still loses over the 50 m. Faster than the bird, the
// setup is raced (the same MurreRace the player then watches, about 0.1 s).
const predicted = new Map();
export function raceVerdict(c) {
  const st = raceSetup(c), B = BIRDS[st.bird] ?? BIRDS.cruise, tB = birdFacts(B).time;
  const s = raceSheet({ ...st, pace: null }), a = raceSheet(st);
  if (s.top <= B.speed) return { warn: true, text: `Flat out, ${s.top.toFixed(2)} m/s: it cannot catch the murre (${B.speed} m/s).` };
  if (a.pace <= B.speed) return { warn: true, text: `Paced at ${a.pace.toFixed(2)} m/s, from a standing start, it cannot catch a bird already at ${B.speed} m/s.` };
  const k = JSON.stringify({ ...st, bird: null });
  if (!predicted.has(k)) predicted.set(k, runRace(st));
  const r = predicted.get(k);
  if (!r.finished) return { warn: true, text: `Not home in ${RACE.timeLimit} s.` };
  return r.time < tB
    ? { warn: false, text: `It beats the bird over the ${RACE.distance} m: ${r.time.toFixed(2)} s against ${tB.toFixed(2)} s, from a standing start.` }
    : { warn: true, text: `${a.pace.toFixed(2)} m/s is faster than the bird's ${B.speed} m/s, but the drone starts from rest and the bird at speed: it finishes ${(r.time - tB).toFixed(2)} s behind the bird's ${tB.toFixed(2)} s.` };
}

// the test race's outcome in a head and a line
function raceLine(c, r) {
  const B = BIRDS[c.bird] ?? BIRDS.cruise, bf = birdFacts(B), tB = bf.time;
  const who = `the ${B.id === "sprint" ? "sprinting" : "cruising"} murre`;
  if (!r.finished) return { ok: false, head: `Not home in ${RACE.timeLimit} s`, sub: `${r.distance.toFixed(1)} m swum on ${kJ(r.energy)}.` };
  const d = tB - r.time;
  return d > 0
    ? { ok: true, head: `Beats ${who} by ${d.toFixed(2)} s`, sub: `${r.time.toFixed(2)} s against ${tB.toFixed(2)} s, from a standing start, on ${kJ(r.energy)} (the bird: about ${kJ(bf.energy)}).` }
    : { ok: false, head: `The murre wins by ${(-d).toFixed(2)} s`, sub: `${r.time.toFixed(2)} s against ${tB.toFixed(2)} s: the drone starts from rest, the bird already at speed. ${kJ(r.energy)} used.` };
}

export function mountDroneSetup(root, { mission, race = false, kicker = "", type = "direct", config = null, skin = null, onBack, onBuild } = {}) {
  const at = { ...(Number.isFinite(mission?.ambient) ? { ambient: mission.ambient } : {}), ...(race ? { air: false } : {}) };
  const setup = normalise({ ...(config ?? {}), type });
  if (race) { setup.bird = BIRDS[setup.bird] ? setup.bird : "cruise"; setup.pace = setup.pace ?? null; }
  if (!race && type === "water") throw new RangeError("Water props can't fly: Atlantis has no water-prop drone");
  const parts = kitParts(setup.kit);
  Object.assign(setup, parts);
  const knobs = knobsFor(type, race);
  let disposed = false, flying = false;
  const kit = () => kitOf(setup);
  const cfg = () => ({ type, gear: setup.gear, prop: setup.prop, kit: kit(), ...(race ? { bird: setup.bird, pace: setup.pace } : {}) });
  const view = () => diveSetupView(sheetConfig(cfg()), at);
  // the test run: Atlantis, the whole level flown by the autopilot; the race, the race
  const raced = new Map();
  const raceKey = () => JSON.stringify(raceSetup(cfg()));
  const trial = () => (race ? raced.get(raceKey()) ?? null : peekTrial(mission, mission.defaultStrategy, null, kit(), driveOf(cfg()), setup.gear));

  const wrap = document.createElement("div");
  wrap.className = "dsel dset";
  const v0 = view();
  wrap.innerHTML = `
    <header class="dsel-head">
      <div class="dsel-kicker">${kicker}</div>
      <h1>Set up the ${NAME[type]}</h1>
      <p>Choose its parts. Every number is the model's, for this ${race ? `race's ${Math.round(v0.sheet.seaC)} °C sea, ${RACE.depth} m down` : `level's ${Math.round(v0.sheet.seaC)} °C sea and ${Math.round(v0.sheet.ambient)} °C air`}.</p>
    </header>
    <div class="dset-grid">
      <article class="dsel-card on dset-drone">
        <div class="dsel-portrait dset-portrait"><canvas aria-label="${LABEL[type]}, turning"></canvas></div>
        <div class="dsel-name"><h2>${LABEL[type]}</h2><small>${SUB[type]}</small></div>
        <div class="dset-knobs"></div>
      </article>
      <article class="dsel-card dset-sheet">
        <h3>Under water, flat out</h3>
        <ul class="dsel-stats msr-stats" data-g="water"></ul>
        <h3 data-h="air"></h3>
        <ul class="dsel-stats msr-stats" data-g="air"></ul>
        <p class="msr-verdict" data-h="verdict"></p>
      </article>
      <article class="dsel-card dset-test">
        ${race ? `<h3>The race</h3><div class="dset-knobs dset-raceknobs"></div><p class="msr-verdict dset-raceverdict" data-h="raceverdict"></p>` : ""}
        <h3>${race ? "Test race" : "Test flight"}</h3>
        <p class="dset-test-note">${race ? `The autopilot races the ${RACE.distance} m with this setup.` : "The autopilot flies the whole level with this setup."}</p>
        <button class="btn" data-a="test">${PLAY}<span>${race ? "Run test race" : "Fly test flight"}</span></button>
        <div class="dset-result" data-h="result" role="status"></div>
      </article>
    </div>
    <footer class="dsel-foot dset-foot">
      <button class="btn big dset-backbtn" data-a="back">${icon("back")}<span>Back to drone type selection</span></button>
      <button class="btn primary big" data-a="build">Build this drone</button>
    </footer>`;
  root.append(wrap);
  const $ = (q) => wrap.querySelector(q);
  // the drone's knobs under its portrait; the race's (the bird, the pace) on the race card
  const knobHost = $(".dset-drone .dset-knobs"), raceHost = $(".dset-raceknobs"), testBtn = $('[data-a="test"]'), result = $('[data-h="result"]');

  const bars = (rows) => rows.map((r) => `
    <li class="${r.bad ? "bad" : r.good ? "best" : ""}" data-k="${r.k}"><span class="dsel-l">${r.label}</span><b>${r.v}</b><i><em style="width:${(Math.min(1, Math.max(0, r.w)) * 100).toFixed(1)}%"></em>${r.mark != null ? `<s style="left:${(r.mark * 100).toFixed(1)}%"></s>` : ""}</i></li>`).join("");

  function renderResult() {
    const r = trial();
    testBtn.disabled = flying;
    testBtn.querySelector("span").textContent = flying ? (race ? "Racing…" : "Flying…") : r ? (race ? "Race it again" : "Fly it again") : race ? "Run test race" : "Fly test flight";
    testBtn.hidden = !!r && !flying;
    if (flying || !r) { result.className = "dset-result"; result.innerHTML = ""; return; }
    const l = race ? raceLine(cfg(), r) : diveTrialLine(r);
    result.className = `dset-result ${l.ok ? "ok" : "warn"}`;
    result.innerHTML = `<b>${tidy(l.head)}</b><span>${tidy(l.sub)}</span>`;
  }
  function paces() { return paceOptions(diveSetupSheet(sheetConfig(cfg())).top); }
  function knobHtml(k, v) {
    const line = race && (k.id === "bird" || k.id === "pace") ? raceLines(cfg())[k.id] : v.lines[k.id];
    if (k.range) {
      const ps = paces(), i = setup.pace == null ? ps.length - 1 : Math.max(0, ps.findIndex((p) => p != null && Math.abs(p - setup.pace) < 1e-6));
      return `
      <div class="dset-knob" data-knob="${k.id}">
        <span>${k.label}</span>
        <div class="msr-pace"><input type="range" min="0" max="${ps.length - 1}" step="1" value="${i}" aria-label="${k.label}" data-a="pace"><b>${setup.pace == null ? "Flat out" : `${setup.pace.toFixed(2)} m/s`}</b></div>
        <p>${tidy(line ?? "")}</p>
      </div>`;
    }
    return `
      <div class="dset-knob" data-knob="${k.id}">
        <span>${k.label}</span>
        <div class="msr-seg" role="radiogroup" aria-label="${k.label}">${k.options.map((o) => `<button role="radio" aria-checked="${setup[k.id] === o.v}" data-v="${o.v}">${o.label}</button>`).join("")}</div>
        <p>${tidy(line ?? "")}</p>
      </div>`;
  }
  function render() {
    const v = view();
    if (race && setup.pace != null && setup.pace > v.sheet.top) setup.pace = null;
    knobHost.innerHTML = knobs.filter((k) => !k.race).map((k) => knobHtml(k, v)).join("");
    if (raceHost) raceHost.innerHTML = knobs.filter((k) => k.race).map((k) => knobHtml(k, v)).join("");
    $('[data-g="water"]').innerHTML = bars(v.water);
    const airHead = $('[data-h="air"]'), airList = $('[data-g="air"]');
    if (race) { airHead.textContent = `Against the murre`; airList.innerHTML = bars(raceRows(cfg())); }
    else { airHead.textContent = `Hovering in the ${Math.round(v.sheet.ambient)} °C air`; airList.innerHTML = bars(v.air); }
    if (race) { const rv = raceVerdict(cfg()), el = $('[data-h="raceverdict"]'); el.textContent = tidy(rv.text); el.classList.toggle("warn", rv.warn); }
    const verdict = $('[data-h="verdict"]');
    verdict.textContent = tidy(v.verdict.text);
    verdict.classList.toggle("warn", v.verdict.warn);
    renderResult();
  }
  function set(id, value) {
    const k = knobs.find((x) => x.id === id);
    if (!k) return;
    if (k.range) { setup.pace = value == null ? null : +value; render(); return; }
    const o = k.options.find((x) => String(x.v) === String(value));
    if (!o || setup[id] === o.v) return;
    setup[id] = o.v;
    render();
    if (id !== "bird") rebuildModel();
  }
  for (const host of [knobHost, raceHost].filter(Boolean)) {
    host.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-v]"); if (!b) return;
      const id = b.closest("[data-knob]").dataset.knob;
      set(id, b.dataset.v);
      host.querySelector(`[data-knob="${id}"] button[aria-checked="true"]`)?.focus({ preventScroll: true });
    });
    host.addEventListener("input", (e) => {
      if (!e.target.matches('[data-a="pace"]')) return;
      set("pace", paces()[+e.target.value]);
      host.querySelector('[data-a="pace"]')?.focus({ preventScroll: true });
    });
  }
  function fly() {
    if (flying || disposed) return;
    flying = true; renderResult();
    const c = cfg();
    // (a frame for the button to say "Flying…": the run itself takes about a second)
    setTimeout(() => {
      if (disposed) return;
      if (race) raced.set(raceKey(), runRace(raceSetup(c)));
      else cachedTrial(mission, { strategy: mission.defaultStrategy, refit: c.kit, drive: driveOf(c), gear: c.gear });
      flying = false; renderResult();
    }, 40);
  }
  testBtn.addEventListener("click", fly);
  const back = () => { if (!disposed) onBack?.(cfg()); };
  const build = () => { if (!disposed) onBuild?.(cfg()); };
  $('[data-a="back"]').addEventListener("click", back);
  $('[data-a="build"]').addEventListener("click", build);
  const onKey = (e) => {
    if (e.target instanceof HTMLInputElement && e.key !== "Enter" && e.key !== "Escape") return;
    if (e.key === "Escape") { e.preventDefault(); back(); }
    else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); build(); }
  };
  window.addEventListener("keydown", onKey);

  // ---------------------------------------------------------------- the portrait
  // the flight's own drone model with this setup's refit (hull material,
  // IP68 fans, potting, the drive's units, the water props), turning slowly
  const P = makeParams();
  const canvas = $("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xbfe8ff, 0x10324a, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(1.5, 3, 2); scene.add(sun);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 20);
  camera.position.set(0, 0.34, 1.12); camera.lookAt(0, -0.07, 0);
  let model = null;
  const disposeModel = () => { if (!model) return; scene.remove(model.group); model.group.traverse((o) => { o.geometry?.dispose?.(); const m = o.material; if (m) for (const x of Array.isArray(m) ? m : [m]) x.dispose?.(); }); model = null; };
  function rebuildModel() {
    const yaw = model?.group.rotation.y ?? -0.6;
    disposeModel();
    const refit = setupRefit(cfg());
    model = createDrone({ color: skin?.color ?? 0xc34b30, accent: skin?.accent, params: waterPropParams(P, refit), pod: "parcel", refit });
    model.group.rotation.y = yaw;
    scene.add(model.group);
  }
  function resize() {
    const r = canvas.parentElement.getBoundingClientRect(), w = Math.max(1, r.width), h = Math.max(1, r.height);
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  let raf = 0, last = performance.now();
  const frame = (now) => {
    if (disposed) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (model) {
      if (!reduce) model.group.rotation.y += dt * 0.4;
      if (driveOf(cfg()) === "geared") model.setSwivel?.(reduce ? 0.35 : 0.45 * Math.sin(now / 1000 * 0.9));
    }
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  };

  render();
  rebuildModel();
  resize();
  raf = requestAnimationFrame(frame);
  $('[data-a="build"]').focus({ preventScroll: true });

  return {
    get setup() { const c = cfg(); return { ...c, drive: driveOf(c), ...kitParts(c.kit) }; },
    get view() { return view(); },
    get trial() { return trial(); },
    race,
    set,
    fly,
    build,
    back,
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", resize);
      disposeModel();
      scene.environment?.dispose(); pmrem.dispose(); renderer.dispose(); renderer.forceContextLoss?.();
      wrap.remove();
    },
  };
}

// The refit a setup builds: her kit and drive (sim/refit.js refitPreset), with
// the water props' size for the water-prop drone (W21, as the race's raceRefit).
export function setupRefit(c) {
  const r = refitPreset(c.kit, driveOf(c), c.gear ?? null);
  return c.prop && c.prop !== HER_PROP_IN ? Object.freeze({ ...r, prop_diameter: c.prop * 0.0254 }) : r;
}
