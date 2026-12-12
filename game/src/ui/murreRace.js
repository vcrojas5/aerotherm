// ============================================================
// Murre Sprint, played: race the murre, read why.
// The model is src/sim/murreRace.js; this file only draws it. The drone is
// chosen, set up and built first, on the screens both water levels share
// (ui/droneSelect.js, ui/droneSetup.js, ui/refit3d.js; ui/screens.js runs
// the flow).
//
//  race     a 50 m lane 2 m down in the warm sea: the drone stepped by
//           the race model in real time (Z: x6), its true swim attitude
//           (render/droneModel.js reads the rotor axis), a thick-billed
//           murre beside it at its measured 1.6 m/s, flapping at its
//           measured 2.46 strokes a second [B5], named on screen with a
//           close-up of it in the corner, and a live chart beside the
//           readouts (temperatures, power and heat, speed), as the
//           flight HUD's
//  results  the flight levels' debrief (ui/resultParts.js: the drone
//           card, the temperature chart), the energy and where it went,
//           and every drone type raced the same 50 m beside the bird, on
//           a chart and a table, and why the bird is faster in the
//           model's own numbers
//
// Keys: race: Z fast-forward, G chart, R restart, Esc back to the setup.
// Results: Enter race again, Esc the setup.
// ============================================================

import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { waterPropParams, seaRho } from "../physics/aquatic.js";
import { DEFAULT_REFIT, kitLabel } from "../sim/refit.js";
import { SWIM } from "../physics/swim.js";
import { FF_RATE } from "../sim/warp.js";
import { createDrone } from "../render/droneModel.js";
import { PART_COLORS } from "./partColors.js";
import { drawTempChart, drawLines, droneCardHtml, paintPeaks } from "./resultParts.js";
import { raceCsv } from "../sim/export.js";
import {
  MurreRace, raceRefit, setupSheet, sprintStars,
  BIRDS, birdFacts, keepUp, REAL_DRONES,
  RACE, MURRE_SWIM, PROPS, GEARS, ENTRANTS, DRONE_TYPES, typeOf,
} from "../sim/murreRace.js";

const GEAR_LABEL = (g) => (g === 1 ? "Direct" : `${g}:1`);
const kJ = (j) => `${(j / 1000).toFixed(1)} kJ`;
const s1 = (t) => `${t.toFixed(2)} s`;
const MURRE_X = -1.5;                  // m: the murre's lane, beside the drone's
// a setup in words: "6 in props · direct", "8 rotors · 15 in props · direct"
// the race HUD's live chart tabs, as the flight HUD's (G cycles them)
const LIVE = [{ id: "temps", label: "Temperatures" }, { id: "power", label: "Power & heat" }, { id: "speed", label: "Speed" }];
// the results' drone comparison: one colour per entrant (yours is the air blue), the bird dashed
const ENTRANT_COLORS = { her: "#b59cff", gearbox: "#f2c14e", "water-props": "#7fdc9a", eight: "#f98e09" };
const YOU_COLOR = "#5fd3f3", BIRD_COLOR = "#f2f0ea";
const COMPARE = [{ id: "distance", label: "Distance" }, { id: "power", label: "Battery power" }, { id: "motor", label: "Motor temperature" }];
const starsHtml = (n, of = 3) => `<span class="stars" aria-label="${n} of ${of} stars">${"★".repeat(n)}<span class="off">${"★".repeat(Math.max(0, of - n))}</span></span>`;
const setupWords = (st) => `${st.rotors === 8 ? "8 rotors · " : ""}${st.prop} in props · ${GEAR_LABEL(st.gear).toLowerCase()}`;

// ---------------------------------------------------------------- the murre, drawn
// A thick-billed murre (Uria lomvia), an auk that flies and dives on the
// same short wings (not a penguin): 40-48 cm long, 64-81 cm wingspan,
// 0.7-1.5 kg; black head, neck, back and wings, white underparts, a long
// pointed bill with a white stripe along its gape, a small rounded black
// tail (Wikipedia, "Thick-billed murre", citing Gaston & Hipfner, Birds of
// the World). Drawn 0.44 m long; under water the wings are half-spread and
// beat at 2.46 Hz [B5]; the feet trail behind the tail.
export function createMurre() {
  const g = new THREE.Group();
  // the body of revolution, tail (+z) to the base of the bill (-z): radius (m) at z
  const prof = [[0.205, 0.004], [0.19, 0.018], [0.15, 0.036], [0.09, 0.052], [0.02, 0.058], [-0.05, 0.054], [-0.10, 0.042],
    [-0.13, 0.032], [-0.15, 0.031], [-0.172, 0.029], [-0.19, 0.021], [-0.20, 0.010], [-0.203, 0.0]];
  const geo = new THREE.LatheGeometry(prof.map(([z, r]) => new THREE.Vector2(r, z)).reverse(), 32);
  geo.rotateX(Math.PI / 2);             // the lathe's axis (y) along the body (z), head to -z (a rotation: no mirroring, which would turn the faces inside out)
  geo.scale(0.92, 1, 1);                // a little narrower than deep
  geo.computeVertexNormals();
  // black above and on the head and neck, white below (a sharp line along the flank)
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  const BLACK = new THREE.Color(0x1b1d22), WHITE = new THREE.Color(0xf1efe8);
  for (let k = 0; k < pos.count; k++) {
    const y = pos.getY(k), z = pos.getZ(k);
    const r = Math.hypot(pos.getX(k) / 0.92, y) || 1e-6;
    const belly = z > -0.125 && z < 0.17 && y / r < -0.18;
    (belly ? WHITE : BLACK).toArray(col, k * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const body = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }));
  // the bill: long, pointed, a little deeper than wide, with the white gape stripe
  const billM = new THREE.MeshStandardMaterial({ color: 0x121316, roughness: 0.35 });
  const bill = new THREE.Mesh(new THREE.ConeGeometry(0.0105, 0.05, 14), billM);
  bill.rotation.x = -Math.PI / 2; bill.scale.set(0.75, 1, 1); bill.position.set(0, -0.002, -0.226);
  const stripeM = new THREE.MeshBasicMaterial({ color: 0xe8e6de });
  for (const sd of [-1, 1]) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.0012, 0.0016, 0.028), stripeM);
    st.position.set(sd * 0.0072, -0.004, -0.214); st.rotation.y = sd * 0.16; g.add(st);
  }
  const eyeM = new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.2 });
  for (const sd of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 8, 6), eyeM); e.position.set(sd * 0.024, 0.011, -0.176); g.add(e); }
  // the small rounded tail
  const tail = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.55 }));
  tail.scale.set(0.03, 0.006, 0.035); tail.position.set(0, 0.004, 0.205);
  // feet trailing behind, webbed, dark
  const footM = new THREE.MeshStandardMaterial({ color: 0x23242a, roughness: 0.6 });
  for (const sd of [-1, 1]) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.045, 3), footM); f.rotation.x = Math.PI / 2; f.scale.set(1, 1, 0.25); f.position.set(sd * 0.016, -0.014, 0.225); g.add(f); }
  g.add(body, bill, tail);
  // wings: short, narrow, pointed, swept back; half-spread (0.2 m each side of the 0.36 m half-span)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, -0.03); wingShape.quadraticCurveTo(0.09, -0.04, 0.2, 0.05); wingShape.quadraticCurveTo(0.09, 0.02, 0, 0.035); wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.004, bevelEnabled: false });
  wingGeo.rotateX(Math.PI / 2); wingGeo.translate(0, 0.002, 0);
  const wingM = new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.55, side: THREE.DoubleSide });
  const wings = [-1, 1].map((sd) => {
    const pivot = new THREE.Group(); pivot.position.set(sd * 0.045, 0.018, -0.06);
    const w = new THREE.Mesh(wingGeo, wingM); w.scale.x = sd;
    pivot.add(w); g.add(pivot);
    return { pivot, s: sd };
  });
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return {
    group: g,
    // the wingbeat: a stroke about the shoulder at the measured rate
    flap(t) { const a = 0.15 + Math.sin(t * 2 * Math.PI * MURRE_SWIM.strokeHz) * 0.55; for (const w of wings) w.pivot.rotation.z = w.s * a; },
  };
}

// The murre, rendered once to an image (the drone select's bird tile).
let murreImg = "";
export function murreImage() {
  if (murreImg) return murreImg;
  try {
    const canvas = document.createElement("canvas");
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
    r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
    r.setPixelRatio(2); r.setSize(224, 140, false); r.setClearColor(0x0d2c3e, 1);
    const pm = new THREE.PMREMGenerator(r), sc = new THREE.Scene();
    sc.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    sc.add(new THREE.HemisphereLight(0xbfe8ff, 0x10324a, 1.3));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(1, 2, 2); sc.add(sun);
    const m = createMurre(); m.flap(0.05); m.group.rotation.y = -Math.PI / 2 - 0.35; sc.add(m.group);
    const cam = new THREE.PerspectiveCamera(30, 1.6, 0.01, 5); cam.position.set(0.05, 0.1, 0.62); cam.lookAt(0, 0, 0);
    r.render(sc, cam);
    murreImg = canvas.toDataURL("image/png");
    disposeTree(m.group); sc.environment.dispose(); pm.dispose(); r.dispose(); r.forceContextLoss?.();
  } catch { murreImg = ""; }
  return murreImg;
}

// ---------------------------------------------------------------- the lane
function buildSea(scene) {
  const disposables = [];
  // the far water is the fog's own colour, so the lane fades into it with no horizon
  scene.background = new THREE.Color(0x16607a);
  scene.fog = new THREE.FogExp2(0x16607a, 0.075);
  scene.add(new THREE.HemisphereLight(0x9fe6ff, 0x0b2a3c, 1.25));
  const sun = new THREE.DirectionalLight(0xdff6ff, 1.4); sun.position.set(3, 10, 4); scene.add(sun);
  // seabed: sand with soft ripples (a canvas texture)
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const x = c.getContext("2d");
  x.fillStyle = "#b9a57d"; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? "255,240,210" : "120,100,70"},${0.05 + Math.random() * 0.08})`; x.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 3, 1 + Math.random() * 2); }
  for (let y = 0; y < 256; y += 16) { x.strokeStyle = "rgba(90,75,50,0.16)"; x.lineWidth = 3; x.beginPath(); for (let k = 0; k <= 256; k += 8) x.lineTo(k, y + Math.sin(k / 20) * 4); x.stroke(); }
  const tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(10, 40); tex.colorSpace = THREE.SRGBColorSpace;
  const bedMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 1 });
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(40, 160), bedMat);
  bed.rotation.x = -Math.PI / 2; bed.position.set(0, -6, -25);
  scene.add(bed); disposables.push(tex, bedMat, bed.geometry);
  // the surface seen from below: a bright sheet
  const surfMat = new THREE.MeshBasicMaterial({ color: 0x9ce9f2, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
  const surf = new THREE.Mesh(new THREE.PlaneGeometry(60, 180), surfMat);
  surf.rotation.x = Math.PI / 2; surf.position.set(0, 0, -25); scene.add(surf); disposables.push(surfMat, surf.geometry);
  // light shafts slanting down from the surface
  const shaftMat = new THREE.MeshBasicMaterial({ color: 0xbff4ff, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const shaftGeo = new THREE.PlaneGeometry(1.2, 9);
  for (let i = 0; i < 26; i++) { const s = new THREE.Mesh(shaftGeo, shaftMat); s.position.set(-8 + Math.random() * 16, -3.5, 8 - i * 3.2); s.rotation.set(0.25, Math.random() * Math.PI, 0.2); scene.add(s); }
  disposables.push(shaftMat, shaftGeo);
  // lane ropes with floats, distance boards every 10 m, start and finish gates
  const y = -(RACE.depth + 0.2), ropeMat = new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.8 });
  const floatMats = [new THREE.MeshStandardMaterial({ color: 0xe4572e, roughness: 0.5 }), new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: 0.5 })];
  const floatGeo = new THREE.SphereGeometry(0.06, 10, 8), ropeGeo = new THREE.CylinderGeometry(0.008, 0.008, RACE.distance + 6, 6);
  for (const xr of [0.85, MURRE_X / 2, MURRE_X - 0.6]) {
    const rope = new THREE.Mesh(ropeGeo, ropeMat); rope.rotation.x = Math.PI / 2; rope.position.set(xr, y, -RACE.distance / 2); scene.add(rope);
    for (let z = 2; z >= -RACE.distance - 2; z -= 0.5) { const f = new THREE.Mesh(floatGeo, floatMats[Math.abs(Math.round(z * 2)) % 6 < 3 ? 0 : 1]); f.position.set(xr, y, z); scene.add(f); }
  }
  disposables.push(ropeMat, ...floatMats, floatGeo, ropeGeo);
  const gateMat = (c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.35, roughness: 0.5 });
  const startM = gateMat(0x5fd3f3), finishM = gateMat(0xf2c14e), postGeo = new THREE.CylinderGeometry(0.04, 0.04, 3.2, 10), barGeo = new THREE.BoxGeometry(2.9, 0.08, 0.08);
  for (const [z, m] of [[0, startM], [-RACE.distance, finishM]]) {
    for (const xp of [0.95, MURRE_X - 0.7]) { const p = new THREE.Mesh(postGeo, m); p.position.set(xp, -RACE.depth - 0.5, z); scene.add(p); }
    const bar = new THREE.Mesh(barGeo, m); bar.position.set((0.95 + MURRE_X - 0.7) / 2, -RACE.depth + 1.05, z); scene.add(bar);
  }
  disposables.push(startM, finishM, postGeo, barGeo);
  const boards = [];
  for (let d = 10; d < RACE.distance; d += 10) {
    const cv = document.createElement("canvas"); cv.width = 128; cv.height = 64;
    const k = cv.getContext("2d"); k.fillStyle = "rgba(10,40,60,0.85)"; k.fillRect(0, 0, 128, 64); k.fillStyle = "#e9f7ff"; k.font = "bold 40px sans-serif"; k.textAlign = "center"; k.fillText(`${d} m`, 64, 47);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshBasicMaterial({ map: t, transparent: true }), b = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.4), m);
    b.position.set(1.6, -RACE.depth + 0.6, -d); b.rotation.y = Math.PI / 2; scene.add(b);
    boards.push(b); disposables.push(t, m, b.geometry);
  }
  // drifting motes
  const n = 900, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = -8 + Math.random() * 16; pos[i * 3 + 1] = -5.8 + Math.random() * 5.6; pos[i * 3 + 2] = 6 - Math.random() * 64; }
  const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const pm = new THREE.PointsMaterial({ color: 0xd8f6ff, size: 0.03, transparent: true, opacity: 0.55, depthWrite: false });
  scene.add(new THREE.Points(pg, pm)); disposables.push(pg, pm);
  return { dispose() { for (const d of disposables) d.dispose?.(); } };
}

// ---------------------------------------------------------------- mount
// The race and its results. The drone is chosen, set up and built before
// (the water levels' shared screens: ui/droneSelect.js, ui/droneSetup.js,
// ui/refit3d.js); `setup` is the race setup ({ prop, gear, rotors, kit,
// pace, bird }). Retune (and Esc) go back to the setup screen: onRetune.
export function mountMurreSprint(root, { kicker = "", skin = null, setup: setup0 = null, onResult, onRetune, onExit } = {}) {
  let setup = { prop: 15, gear: 1, pace: null, bird: "cruise", rotors: 4, kit: "filled", ...(setup0 ?? {}) };
  if (!BIRDS[setup.bird]) setup.bird = "cruise";
  const birdOf = () => BIRDS[setup.bird];
  let phase = "race", disposed = false, race = null, lastResult = null;
  const color = skin?.color ?? 0xc34b30, accent = skin?.accent;

  const wrap = document.createElement("div");
  wrap.className = "dsel msr";
  root.append(wrap);

  // one renderer, full screen
  const canvas = document.createElement("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  // ------------------------------------------------ the drone, for a setup
  let drone = null, droneKey = "";
  function droneFor(scene) {
    const key = `${setup.prop}|${setup.gear}|${setup.rotors}|${setup.kit}`;
    if (drone && droneKey === key && drone.group.parent === scene) return drone;
    if (drone) { drone.group.parent?.remove(drone.group); disposeTree(drone.group); }
    const refit = raceRefit(setup), P = race?.P ?? new MurreRace(setup).P;
    drone = createDrone({ color, accent, params: waterPropParams(P, refit), pod: "parcel", refit });
    droneKey = key;
    scene.add(drone.group);
    return drone;
  }

  // the drag at the bird's speed is the same for every setup (C_dA,v 0.10, SW2)
  const seaRhoRace = seaRho(RACE.sea);
  const dragAt = (v) => 0.5 * seaRhoRace * SWIM.cdAVertical * v * v;
  // her props flat out, and the fastest setup on offer (for the real-drone comparison)
  const herTop = setupSheet({ prop: 15, gear: 1 }).top;
  const bestTop = Math.max(...PROPS.flatMap((p) => GEARS.map((g) => setupSheet({ prop: p, gear: g }).top)));

  // ------------------------------------------------ race
  const world = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(50, 1, 0.05, 200) };
  world.scene.environment = envTex;
  const sea = buildSea(world.scene);
  const murre = createMurre();
  world.scene.add(murre.group);
  let chartMode = 0;   // the live chart's tab (kept from race to race)
  let speedUp = 1, acc = 0, after = 0, ghostT = 0;   // ghostT: the murre's own clock (it swims on after the drone is home)
  let raceBird = birdOf();
  const ghostD = () => Math.min(RACE.distance, raceBird.speed * ghostT);
  const ffTag = () => (speedUp > 1 ? `<b>×${FF_RATE} faster than real</b> · Z: real speed` : `Real speed · Z for ×${FF_RATE}`);

  function startRace() {
    phase = "race";
    race = new MurreRace(setup);
    raceBird = birdOf();
    acc = 0; after = 0; speedUp = 1; ghostT = 0;
    wrap.classList.remove("msr-done");
    wrap.classList.add("racing");
    wrap.innerHTML = `
      <div class="msr-stage"></div>
      <div class="msr-hud" aria-live="off">
        <div class="msr-clock"><b data-h="time">0.00 s</b><span>${setupWords(setup)} · ${race.pace.toFixed(2)} m/s</span></div>
        <div class="msr-lanes">
          <div class="msr-lane you"><span>Drone</span><i><em data-h="you"></em></i><b data-h="youD">0.0 m</b></div>
          <div class="msr-lane bird"><span>Murre · ${raceBird.label.toLowerCase()}</span><i><em data-h="bird"></em></i><b data-h="birdD">0.0 m</b></div>
        </div>
        <div class="msr-side">
        <ul class="msr-read">
          <li><span>Speed</span><b data-h="speed">0.00 m/s</b></li>
          <li><span>Battery</span><b data-h="power">0 W</b></li>
          <li><span>Pack current</span><b data-h="amps">0 A</b></li>
          <li><span>Motor</span><b data-h="motor">33 °C</b></li>
          <li><span>Energy</span><b data-h="energy">0.0 kJ</b></li>
        </ul>
        <div class="msr-chart panel" data-h="chartPanel">
          <div class="chart-tabs" role="group" aria-label="Chart">${LIVE.map((c, i) => `<button type="button" data-c="${i}" aria-pressed="${i === chartMode}">${c.label}</button>`).join("")}</div>
          <div class="k" data-h="chartCap"></div>
          <canvas data-h="chart"></canvas>
        </div>
        </div>
        <div class="msr-ff" data-h="ff">${ffTag()}</div>
        <div class="msr-tag bird" data-h="birdTag">Thick-billed murre</div>
        <div class="msr-tag you" data-h="droneTag">Your drone</div>
        <div class="msr-birdcam" data-h="birdcam"><span>The murre, close up: ${MURRE_SWIM.strokeHz} wingbeats a second, ${raceBird.speed} m/s</span></div>
        <div class="msr-keys">Automatic swim · press <kbd>Z</kbd> for ×${FF_RATE} · <kbd>G</kbd> chart · <kbd>R</kbd> restart · <kbd>Esc</kbd> setup</div>
      </div>`;
    wrap.querySelector(".msr-stage").append(canvas);
    wrap.querySelectorAll(".msr-chart [data-c]").forEach((b) => b.addEventListener("click", () => { setChart(Number(b.dataset.c)); b.blur(); }));
    droneFor(world.scene);
    resize();
  }

  const hud = (k) => wrap.querySelector(`[data-h="${k}"]`);
  function updateHud() {
    const r = race, lr = r.lastRates;
    hud("time").textContent = s1(r.time ?? r.t);
    hud("you").style.width = `${(Math.min(r.distance, RACE.distance) / RACE.distance) * 100}%`;
    hud("bird").style.width = `${(ghostD() / RACE.distance) * 100}%`;
    hud("youD").textContent = `${Math.min(r.distance, RACE.distance).toFixed(1)} m`;
    hud("birdD").textContent = `${ghostD().toFixed(1)} m`;
    hud("speed").textContent = `${r.speed.toFixed(2)} m/s`;
    hud("power").textContent = `${Math.round(lr?.terminal_power_W ?? 0)} W`;
    hud("amps").textContent = `${Math.round(lr?.battery_current_A ?? 0)} A`;
    hud("motor").textContent = `${r.temps[2].toFixed(1)} °C`;
    const ff = hud("ff"), tag = ffTag();
    if (ff.dataset.v !== tag) { ff.innerHTML = tag; ff.dataset.v = tag; ff.classList.toggle("on", speedUp > 1); }
    hud("energy").textContent = kJ(r.energy);
    drawLive();
  }

  // ------------------------------------------------ the live chart (G), as the flight HUD's
  // The race so far: the drone's temperatures against their limits and the
  // sea, its battery power and the heat it makes, or its speed against the
  // bird's. The time axis grows in 10 s steps to the race's length.
  function setChart(i) {
    chartMode = (i + LIVE.length) % LIVE.length;
    wrap.querySelectorAll(".msr-chart [data-c]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.c) === chartMode)));
    if (race) drawLive();
  }
  function drawLive() {
    const cv = hud("chart"), cap = hud("chartCap");
    if (!cv || !cap) return;
    const r = race, h = r.history, lr = r.lastRates;
    const T = Math.max(20, Math.ceil(r.t / 10) * 10);
    const pts = (get) => [[0, get(null)], ...h.map((x) => [x.t, get(x)])];
    const box = { l: 46, r: 12, t: 8, b: 18 };
    const mode = LIVE[chartMode].id;
    if (mode === "temps") {
      const T0 = r.sea.sea_temp, t = r.temps, sea = "#3fa9f5";
      cap.innerHTML = `<b style="color:${PART_COLORS.motor}">Motor ${t[2].toFixed(1)} °C</b> · <b style="color:${PART_COLORS.esc}">ESC ${t[1].toFixed(1)}</b> · <b style="color:${PART_COLORS.battery}">battery ${t[0].toFixed(1)}</b> <span>(dashed: limits)</span>`;
      drawLines(cv, { T, lo: 30, hi: 90, ticks: [30, 60, 90], fmt: (v) => `${v} °C`, box, names: false,
        hlines: [{ v: r.P.motor.temp_limit, color: PART_COLORS.motor }, { v: r.P.esc.temp_limit, color: PART_COLORS.esc }, { v: r.P.battery.temp_limit, color: PART_COLORS.battery }, { v: T0, color: sea }],
        series: [[2, "motor"], [1, "esc"], [0, "battery"]].map(([i, k]) => ({ color: PART_COLORS[k], width: 2.2, pts: pts((x) => (x ? x.temps[i] : T0)) })) });
    } else if (mode === "power") {
      const heatNow = h.length ? h[h.length - 1].heat : 0;
      cap.innerHTML = `<b>Battery ${Math.round(lr?.terminal_power_W ?? 0)} W</b> · <b style="color:#f98e09">heat made ${Math.round(heatNow)} W</b>`;
      drawLines(cv, { T, lo: 0, hi: 2000, ticks: [0, 1000, 2000], fmt: (v) => `${v} W`, box, names: false,
        series: [{ color: "#eef3f6", width: 2.2, pts: pts((x) => (x ? x.power : 0)) }, { color: "#f98e09", width: 2.2, pts: pts((x) => (x ? x.heat : 0)) }] });
    } else {
      cap.innerHTML = `<b style="color:var(--air)">Drone ${r.speed.toFixed(2)} m/s</b> · <b>murre ${raceBird.speed.toFixed(2)} m/s</b> <span>(dashed)</span>`;
      drawLines(cv, { T, lo: 0, hi: 2.6, ticks: [0, 1.3, 2.6], fmt: (v) => `${v.toFixed(1)}`, box, names: false,
        hlines: [{ v: raceBird.speed, color: "#f2f0ea" }],
        series: [{ color: "#5fd3f3", width: 2.4, pts: pts((x) => (x ? x.speed : 0)) }] });
    }
  }

  // the race state as render/droneModel.js update() reads a sim
  const view = () => ({ flight: race.state, mode: "water", body: race.body, P: race.P, temps: race.temps, ambient: race.sea.sea_temp, lastRates: race.lastRates });

  function finishRace() {
    lastResult = race.result();
    const stars = sprintStars(lastResult);
    onResult?.(lastResult, stars);
    renderResults(lastResult, stars);
  }

  // ------------------------------------------------ results
  // The same debrief as the flight levels' (ui/screens.js results: the
  // drone card, what the run teaches, the temperature chart, the tiles),
  // over the race's last frame, plus what only a race has: every drone
  // type raced the same 50 m, side by side with the bird.
  const entrantCache = new Map();
  function entrantRun(e) {
    const k = `${e.prop}|${e.gear}|${e.rotors ?? 4}`;
    if (!entrantCache.has(k)) { const x = new MurreRace({ prop: e.prop, gear: e.gear, rotors: e.rotors ?? 4 }); x.run(); entrantCache.set(k, { r: x.result(), h: x.history }); }
    return entrantCache.get(k);
  }
  let compareMode = 0;

  function renderResults(r, stars) {
    phase = "results";
    wrap.classList.add("msr-done");
    const B = raceBird, bf = birdFacts(B), tB = bf.time;
    const won = r.finished && r.time < tB, d = r.finished ? tB - r.time : null;
    const who = `the ${B.id === "sprint" ? "sprinting" : "cruising"} murre`;
    const head = !r.finished ? `Not home in ${RACE.timeLimit} s` : won ? `You beat ${who} by ${d.toFixed(2)} s` : `The murre wins by ${(-d).toFixed(2)} s`;
    const k = keepUp(setup, B), pw = k.reaches ? k.power : setupSheet(setup).power, ratio = pw / B.powerW;
    const powerLine = k.reaches
      ? `${won ? "It only beats the bird" : "To keep up it would have to burn"}${won ? " by burning" : ""} ${Math.round(ratio)}× its power: ${Math.round(pw)} W from the battery at ${B.speed} m/s against the bird's ${Math.round(B.powerW)} W${B.measured ? "" : " (estimated)"}.`
      : `It cannot even reach the bird's ${B.speed} m/s: flat out, ${k.top.toFixed(2)} m/s, it already burns ${Math.round(ratio)}× the bird's power (${Math.round(pw)} W against ${Math.round(B.powerW)} W${B.measured ? "" : ", estimated"}).`;
    const earned = stars.filter((x) => x.earned).length;
    // your drone, as the flight levels' card: the setup, the peaks on the diagram, the closest call
    const type = DRONE_TYPES[typeOf(setup)];
    const drive = setup.rotors === 8 ? "Eight rotors, direct" : `${type.label}${setup.gear > 1 ? ` ${setup.gear}:1` : setup.prop !== 15 ? ", direct" : ""}`;
    const card = droneCardHtml({
      P: race.P, peaks: r.peak,
      rows: [
        ["Drive", drive],
        ["Props", `${setup.rotors} × ${setup.prop} in${setup.prop === 15 ? " <span class=\"muted\">her air props</span>" : " <span class=\"muted\">water props</span>"}`],
        ["Refit", kitLabel(setup.kit)],
        ["Pace", setup.pace == null ? `Flat out, ${r.pace.toFixed(2)} m/s` : `${r.pace.toFixed(2)} m/s <span class="muted">of ${r.top.toFixed(2)} flat out</span>`],
        ["Mass", `${r.mass.toFixed(2)} kg`],
        ["Sea", `${race.sea.sea_temp.toFixed(0)} °C, ${RACE.depth} m down`],
      ],
      why: { motor: "Its heat grows with the current: a slower pace or a water gear lowers it.", esc: "Sealed in the dry box, it sheds its heat through the hull.", battery: "Its heat grows with the current squared." },
    });
    // what the race teaches: where the battery's energy went
    const lossTotal = r.heat.battery + r.heat.motor + r.heat.esc + r.heat.gear;
    const ledger = [
      ["Pushing water", Math.max(0, r.energy - lossTotal)], ["Motors", r.heat.motor], ["ESCs", r.heat.esc], ["Battery I²R", r.heat.battery], ["Gearbox", r.heat.gear],
    ].filter(([, v]) => v > 0.5);
    const teach = `<section class="res-card res-teach msr-teach" aria-label="What this race teaches">
      <h3>Where the ${kJ(r.energy)} went</h3>
      <p class="tb-cap">Battery energy over the race · pushing water is the drag and the props' wake</p>
      <div class="tb">${ledger.map(([l, v]) => `<div class="tb-row"><span class="tb-k">${l}</span><span class="tb-bar"><i style="width:${((v / r.energy) * 100).toFixed(1)}%"></i></span><b>${kJ(v)}</b></div>`).join("")}</div>
      <p class="tb-line">Faster always costs more: drag grows with v², so the power with v³, and the pack's own I²R with the current squared. The bird swims it on about ${kJ(bf.energy)} of food${B.measured ? "" : " (estimated)"}.</p>
    </section>`;
    const sheet = setupSheet(setup);
    const tile = (v, u, label, title = "") => `<div class="bf-tile"${title ? ` title="${title}"` : ""}><b>${v}${u ? `<small>${u}</small>` : ""}</b><span>${label}</span></div>`;
    const peakRows = [["Motor", 2, race.P.motor.temp_limit], ["ESC", 1, race.P.esc.temp_limit], ["Battery", 0, race.P.battery.temp_limit]]
      .map(([l, i, lim]) => `<tr><td>${l} peak</td><td><span class="swatch" style="background:${PART_COLORS[l.toLowerCase()]}"></span>${r.peak[i].toFixed(1)} °C <span class="muted">/ ${lim}</span></td></tr>`).join("");
    // every drone type, flat out, and yours (one row if yours is one of them)
    const isYou = (e) => e.prop === setup.prop && e.gear === setup.gear && (e.rotors ?? 4) === (setup.rotors ?? 4) && (setup.kit ?? DEFAULT_REFIT) === DEFAULT_REFIT && setup.pace == null;
    const mine = ENTRANTS.find(isYou);
    const runs = [
      ...(mine ? [] : [{ label: "Your drone", name: "You", note: `${setupWords(setup)}, ${r.pace.toFixed(2)} m/s`, r, h: race.history, color: YOU_COLOR, you: true }]),
      ...ENTRANTS.map((e) => (e === mine
        ? { label: `${e.label} (yours)`, name: `${e.label} (you)`, note: `${setupWords({ rotors: 4, ...e })}, flat out`, r, h: race.history, color: YOU_COLOR, you: true }
        : { label: e.label, name: e.label, note: `${setupWords({ rotors: 4, ...e })}, flat out`, ...entrantRun(e), color: ENTRANT_COLORS[e.id] })),
    ];
    const dragBird = dragAt(B.speed);
    const dragMaxHi = bf.dragMax * (1 + MURRE_SWIM.metabolicSd / MURRE_SWIM.metabolicW);   // at +1 SE of the 27 W
    wrap.querySelector(".msr-hud")?.remove();
    wrap.querySelector(".msr-over")?.remove();
    const over = document.createElement("div");
    over.className = "msr-over";
    over.innerHTML = `<section class="sheet wide mission-results msr-sheet">
      <div class="results" data-native-keys role="region" aria-label="Race debrief" tabindex="0">
        <div class="res-head msr-res-head">
          <div class="dsel-kicker">${kicker}</div>
          <div class="res-title"><h2 class="${won ? "won" : ""}">${head}</h2>${starsHtml(earned, stars.length)}</div>
          <div class="res-scores"><span>Your time <b>${r.finished ? s1(r.time) : `${r.distance.toFixed(1)} m`}</b></span><span>Murre <b>${s1(tB)}</b></span><span>Battery <b>${kJ(r.energy)}</b></span><span>Bird's food <b>${kJ(bf.energy)}${B.measured ? "" : " est."}</b></span></div>
          <p class="verdict msr-verdict-power">${powerLine}</p>
          <ul class="star-list">${stars.map((x) => `<li class="${x.earned ? "earned" : ""}">${x.label}</li>`).join("")}</ul>
        </div>
        <div class="res-band">${card}${teach}</div>
        <div>
          <h3>Temperatures</h3>
          <p class="res-limit-note">Dashed horizontal lines show each part’s limit.</p>
          <div class="chart-legend"><span class="lg-water">Under water</span><span class="lg-sea">Sea ${race.sea.sea_temp.toFixed(0)} °C</span></div>
          <canvas class="flight-chart msr-temp-chart" style="width:100%;height:200px" role="img" aria-label="Motor, ESC, battery and sink temperatures over the race"></canvas>
          <table class="score-table">${peakRows}</table>
          <h3>Race <span class="muted">${setupWords(setup)} · ${kitLabel(setup.kit)}</span></h3>
          <div class="bf-tiles dive-sum">
            ${tile(r.topSpeed.toFixed(2), "m/s", "Top speed")}
            ${tile(Math.round(r.peakBatteryA), "A", "Peak from the pack")}
            ${tile(r.peakPhaseA.toFixed(1), "A", "Peak per motor, of 30")}
            ${tile(Math.round(r.energyPerMetre), "J/m", "Battery per metre")}
            ${tile(r.cot.toFixed(1), "", "Cost of transport", "Battery energy per newton of weight per metre, J/(N·m)")}
            ${tile(Math.round(sheet.propEff * 100), "%", "Prop efficiency", "The share of the shafts' work that pushes the drone, steady at this pace (T·V / Q·ω)")}
          </div>
          <h3>Why the bird is faster</h3>
          <ul class="msr-whylist">
            <li><b>${Math.round(ratio)}× the power</b> ${k.reaches ? `To swim at ${B.speed} m/s your drone draws ${Math.round(pw)} W` : `Flat out your drone draws ${Math.round(pw)} W`}; the murre runs on about ${Math.round(B.powerW)} W of food energy${B.measured ? " (measured, the dive's average)" : " (estimated from its 27 W cruise)"}.</li>
            <li><b>${Math.round(dragBird / dragMaxHi)}× the drag or more</b> At ${B.speed} m/s the drone drags ${Math.round(dragBird)} N (C<sub>D</sub>A ${SWIM.cdAVertical.toFixed(2)} m²). The murre's drag can be no more than its muscles push: ${bf.dragMax.toFixed(1)} N, ${dragMaxHi.toFixed(1)} N at the top of its measured power, a drag area under ${(bf.cdaMax * 1e4).toFixed(0)} cm².</li>
            <li class="msr-real"><b>Real drones</b> Measured under water: ${REAL_DRONES.map((x) => `${x.name} ${x.speed}`).join(", ")}. This model: the air props ${herTop.toFixed(2)} m/s; tuned, up to ${bestTop.toFixed(2)} m/s, predicted for these motors, not built.</li>
          </ul>
        </div>
        <div>
          <h3>Against the other drones</h3>
          <div class="seg msr-cmp-tabs" role="group" aria-label="Compare">${COMPARE.map((c, i) => `<button class="btn small" data-cmp="${i}" aria-pressed="${i === compareMode}">${c.label}</button>`).join("")}</div>
          <canvas class="msr-cmp-chart" style="width:100%;height:200px" role="img" aria-label="Every drone type raced over the ${RACE.distance} m, and the murre"></canvas>
          <article class="msr-table">
            <table>
              <thead><tr><th></th><th>${RACE.distance} m</th><th>Top speed</th><th>Battery</th><th>CoT</th><th>Motor peak</th></tr></thead>
              <tbody>
                <tr class="bird"><th><span class="swatch" style="background:${BIRD_COLOR}"></span>Murre, ${B.label.toLowerCase()}<small>${bf.mass.toFixed(1)} kg, ${B.speed} m/s</small></th><td>${s1(tB)}</td><td>${B.speed.toFixed(2)} m/s</td><td>${kJ(bf.energy)}<small>food${B.measured ? "" : ", est."}</small></td><td>${bf.cot.toFixed(1)}</td><td>–</td></tr>
                ${runs.map(({ label, note, r: x, color, you }) => `<tr class="${you ? "you" : ""}"><th><span class="swatch" style="background:${color}"></span>${label}<small>${note}</small></th><td class="${x.finished && x.time < tB ? "ok" : ""}">${x.finished ? s1(x.time) : "–"}</td><td>${x.top.toFixed(2)} m/s</td><td>${kJ(x.energy)}</td><td>${x.cot.toFixed(1)}</td><td>${x.peak[2].toFixed(0)} °C</td></tr>`).join("")}
              </tbody>
            </table>
            <p class="msr-note">CoT, cost of transport: energy per newton of weight per metre, J/(N·m); the bird's is food energy (Elliott et al. 2013), the drones' battery energy. Drone ${r.mass.toFixed(2)} kg, bird ${bf.mass.toFixed(1)} kg. The murre: ${B.species.toLowerCase()}, ${B.source}.</p>
          </article>
        </div>
      </div>
      <div class="actions" data-native-keys>
        <button class="btn primary" data-a="again">Race again</button><button class="btn" data-a="retune">Retune</button><button class="btn" data-a="map">Map</button><button class="btn" data-a="csv" title="One row per 0.1 s of the race">Download race data (CSV)</button><span class="res-more" hidden>More race details below ↓</span>
      </div>
    </section>`;
    wrap.append(over);
    const debrief = over.querySelector(".results"), more = over.querySelector(".res-more");
    const updateMore = () => { more.hidden = debrief.scrollTop + debrief.clientHeight >= debrief.scrollHeight - 4; };
    debrief.addEventListener("scroll", updateMore, { passive: true });
    requestAnimationFrame(updateMore);
    // the temperatures: the flight levels' chart, the whole race under water
    const T0 = race.sea.sea_temp;
    drawTempChart(over.querySelector(".msr-temp-chart"), {
      history: [{ t: 0, temps: [T0, T0, T0, T0], medium: "water" }, ...race.history.map((x) => ({ t: x.t, temps: x.temps, medium: "water" }))],
      T: Math.max(10, r.time ?? race.t), P: race.P, floor: T0, dive: { seaTemp: T0, entries: [], breaches: [] }, clock: (t) => `${t.toFixed(0)} s`,
    });
    paintPeaks(over, r.peak, race.P, "fans-none");
    // the drones compared: who is where, the battery's power, the motors' heat
    const cmpCv = over.querySelector(".msr-cmp-chart");
    const drawCompare = (i) => {
      compareMode = i;
      over.querySelectorAll("[data-cmp]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.cmp) === i)));
      const T = Math.ceil(Math.max(tB, ...runs.map((x) => x.r.time ?? RACE.timeLimit)) / 10) * 10;
      const ordered = [...runs.filter((x) => !x.you), ...runs.filter((x) => x.you)];   // yours drawn last, on top
      const line = (get, start) => ordered.map((x) => ({ name: x.name, color: x.color, width: x.you ? 3.2 : 1.8, pts: [[0, start], ...x.h.map((p) => [p.t, get(p)])] }));
      const box = { l: 52, r: 116, t: 10, b: 20 };
      const id = COMPARE[i].id;
      if (id === "distance") {
        drawLines(cmpCv, { T, lo: 0, hi: RACE.distance, ticks: [0, 25, 50], fmt: (v) => `${v} m`, box,
          series: [{ name: "Murre", color: BIRD_COLOR, dash: [5, 4], width: 2, pts: [[0, 0], [tB, RACE.distance], [T, RACE.distance]] }, ...line((p) => Math.min(p.d, RACE.distance), 0)] });
      } else if (id === "power") {
        drawLines(cmpCv, { T, lo: 0, hi: 2000, ticks: [0, 1000, 2000], fmt: (v) => `${v} W`, box,
          series: [{ name: `Murre ${Math.round(B.powerW)} W`, color: BIRD_COLOR, dash: [5, 4], width: 2, pts: [[0, B.powerW], [tB, B.powerW]] }, ...line((p) => p.power, 0)] });
      } else {
        drawLines(cmpCv, { T, lo: 30, hi: 90, ticks: [30, 60, 90], fmt: (v) => `${v} °C`, box,
          hlines: [{ v: race.P.motor.temp_limit, color: "#ff4d3d", name: "limit" }], series: line((p) => p.temps[2], race.sea.sea_temp) });
      }
    };
    over.querySelectorAll("[data-cmp]").forEach((b) => b.addEventListener("click", () => drawCompare(Number(b.dataset.cmp))));
    drawCompare(compareMode);
    over.querySelector('[data-a="map"]').addEventListener("click", () => onExit?.());
    over.querySelector('[data-a="retune"]').addEventListener("click", () => onRetune?.(setup));
    over.querySelector('[data-a="again"]').addEventListener("click", startRace);
    over.querySelector('[data-a="csv"]').addEventListener("click", () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([raceCsv(race, { label: `${setupWords(setup)}, ${kitLabel(setup.kit)}, ${r.pace.toFixed(2)} m/s`, birdSpeed: B.speed, distance: RACE.distance })], { type: "text/csv" }));
      a.download = `aerotherm-murre-sprint-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-")}.csv`;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
    over.querySelector('[data-a="again"]').focus({ preventScroll: true });
  }

  // ------------------------------------------------ frame loop
  // the murre's close-up: a camera beside it, drawn into the corner box (.msr-birdcam)
  const closeCam = new THREE.PerspectiveCamera(32, 1.6, 0.02, 20);
  const tmp = new THREE.Vector3();
  function birdCam(mz) {
    const box = hud("birdcam"), host = canvas.parentElement;
    if (!box || !host) return;
    const b = box.getBoundingClientRect(), r = host.getBoundingClientRect();
    const y = murre.group.position.y;
    closeCam.aspect = b.width / Math.max(1, b.height); closeCam.updateProjectionMatrix();
    closeCam.position.set(MURRE_X - 0.75, y + 0.12, mz + 0.25); closeCam.lookAt(MURRE_X, y, mz);
    const x0 = b.left - r.left, y0 = r.bottom - b.bottom;
    renderer.setScissorTest(true); renderer.setScissor(x0, y0, b.width, b.height); renderer.setViewport(x0, y0, b.width, b.height);
    renderer.render(world.scene, closeCam);
    renderer.setScissorTest(false); renderer.setViewport(0, 0, r.width, r.height);
  }
  // the name tags above the bird and the drone, where the race camera sees them
  function tag(el, x, y, z) {
    if (!el) return;
    tmp.set(x, y, z).project(world.camera);
    const host = canvas.parentElement.getBoundingClientRect();
    const on = tmp.z < 1 && Math.abs(tmp.x) < 1.05 && Math.abs(tmp.y) < 1.05;
    el.style.opacity = on ? "1" : "0";
    el.style.transform = `translate(${((tmp.x * 0.5 + 0.5) * host.width).toFixed(1)}px, ${((-tmp.y * 0.5 + 0.5) * host.height).toFixed(1)}px) translate(-50%, -100%)`;
  }
  function tags(dz, mz) {
    const y = race.state.pos.y;
    tag(hud("birdTag"), MURRE_X, y + 0.42, mz);
    tag(hud("droneTag"), race.state.pos.x, y + 0.75, dz);
  }

  function resize() {
    const host = canvas.parentElement;
    if (!host) return;
    const r = host.getBoundingClientRect(), w = Math.max(1, r.width), h = Math.max(1, r.height);
    renderer.setSize(w, h, false);
    world.camera.aspect = w / h; world.camera.updateProjectionMatrix();
    // the results sit over the race's last frame: draw it again at the new size
    if (phase === "results") renderer.render(world.scene, world.camera);
  }
  window.addEventListener("resize", resize);
  let raf = 0, last = performance.now();
  const camPos = new THREE.Vector3(5, -1.6, 4), camLook = new THREE.Vector3();
  function frame(now) {
    if (disposed) return;
    raf = requestAnimationFrame(frame);   // first: an error in one frame must not stop the race (it is reported, not frozen)
    // (never negative: a frame stamped before the race mounted would push the clock back)
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now;
    if (phase === "race" && race) {
      acc += dt * speedUp;
      while (acc >= RACE.dt && !race.finished) { race.step(); acc -= RACE.dt; }
      if (!race.finished) ghostT = race.t;
      else {
        // the murre swims on home; the results a moment after both are in
        ghostT += dt * speedUp;
        if (ghostD() >= RACE.distance) after += dt * speedUp;
        if (after > 0.8) finishRace();
      }
      if (phase === "race") {
        drone.update(view(), dt * speedUp);
        const mz = -ghostD();
        murre.group.position.set(MURRE_X, race.state.pos.y + 0.2, mz);
        murre.flap(ghostT);
        const dz = -Math.min(race.distance, RACE.distance);
        const mid = (dz + mz) / 2, sep = Math.abs(dz - mz);
        camLook.set(-0.6, race.state.pos.y + 0.2, mid);
        const want = new THREE.Vector3(3.6 + sep * 0.45, race.state.pos.y + 0.9, mid + 2.6 + sep * 0.2);
        camPos.lerp(want, Math.min(1, dt * 3));
        world.camera.position.copy(camPos); world.camera.lookAt(camLook);
        renderer.setScissorTest(false);
        renderer.render(world.scene, world.camera);
        birdCam(mz);
        tags(dz, mz);
        updateHud();
      }
    } else if (phase === "results") {
      // nothing to draw
    }
  }
  raf = requestAnimationFrame(frame);

  const onKey = (e) => {
    if (e.target instanceof HTMLInputElement && e.key !== "Enter" && e.key !== "Escape") return;
    if (phase === "race") {
      // Z: real speed / xFF_RATE, as the Atlantis dive (F stays full screen, main.js)
      if (e.code === "KeyZ") { e.preventDefault(); if (!e.repeat) speedUp = speedUp === 1 ? FF_RATE : 1; }
      else if (e.code === "KeyR") { e.preventDefault(); if (!e.repeat) startRace(); }
      else if (e.code === "KeyG") { e.preventDefault(); if (!e.repeat) setChart(chartMode + 1); }
      else if (e.key === "Escape") { e.preventDefault(); onRetune?.(setup); }
    } else if (phase === "results") {
      // a focused button takes its own Enter (Race again has the focus)
      if (e.key === "Enter" && e.target instanceof HTMLButtonElement) return;
      if (e.key === "Enter") { e.preventDefault(); startRace(); }
      else if (e.key === "Escape") { e.preventDefault(); onRetune?.(setup); }
    }
  };
  window.addEventListener("keydown", onKey);
  startRace();

  return {
    get phase() { return phase; },
    get setup() { return { ...setup }; },
    get race() { return race; },
    get result() { return lastResult; },
    start: () => startRace(),
    // finish the running race at once (tests): the remaining steps without waiting for the clock
    finishNow() { if (phase !== "race" || !race) return null; while (!race.finished) race.step(); finishRace(); return lastResult; },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", resize);
      if (drone) disposeTree(drone.group);
      disposeTree(murre.group);
      sea.dispose();
      envTex.dispose(); pmrem.dispose(); renderer.dispose(); renderer.forceContextLoss?.();
      wrap.remove();
    },
  };
}

function disposeTree(g) {
  g.traverse((o) => { o.geometry?.dispose?.(); const m = o.material; if (m) for (const x of Array.isArray(m) ? m : [m]) x.dispose?.(); });
}
