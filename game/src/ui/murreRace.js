// ============================================================
// Murre Sprint, played: tune the drone, race the murre, read why.
// The model is src/sim/murreRace.js; this file only draws it.
//
//  setup    the drone select's look (src/ui/droneSelect.js): the drone
//           turning with its props and gearbox, the professor's three
//           entrants as presets, three knobs (water props, water gear,
//           pace) and the model's steady numbers for the setup as bars
//  race     a 50 m lane 2 m down in the warm sea: the drone stepped by
//           the race model in real time (F: x4), its true swim attitude
//           (render/droneModel.js reads the rotor axis), a thick-billed
//           murre beside it at its measured 1.6 m/s, flapping at its
//           measured 2.46 strokes a second [B5]
//  results  time, stars, the energy and where it went, every entrant and
//           the bird side by side, and why the bird is faster in the
//           model's own numbers
//
// Keys: setup: Enter race, Esc map. Race: F fast-forward, R restart,
// Esc back to the setup. Results: Enter race again, Esc setup.
// ============================================================

import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { waterPropParams, seaRho } from "../physics/aquatic.js";
import { SWIM } from "../physics/swim.js";
import { FF_RATE } from "../sim/warp.js";
import { createDrone } from "../render/droneModel.js";
import {
  MurreRace, runRace, raceRefit, setupSheet, paceOptions, sprintStars, propEfficiencyPeak,
  BIRDS, birdFacts, keepUp, REAL_DRONES,
  RACE, MURRE_SWIM, PROPS, GEARS, ENTRANTS, ENERGY_BUDGET_J,
} from "../sim/murreRace.js";
import { icon } from "./icons.js";

const GEAR_LABEL = (g) => (g === 1 ? "Direct" : `${g}:1`);
const kJ = (j) => `${(j / 1000).toFixed(1)} kJ`;
const s1 = (t) => `${t.toFixed(2)} s`;
const MURRE_X = -1.5;                  // m: the murre's lane, beside the drone's
const PEAK = propEfficiencyPeak();     // the W19 fit's best prop efficiency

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
export function mountMurreSprint(root, { kicker = "", skin = null, initial = null, onResult, onExit } = {}) {
  let setup = { prop: 15, gear: 5, pace: null, bird: "cruise", ...(initial ?? {}) };
  if (!BIRDS[setup.bird]) setup.bird = "cruise";
  const birdOf = () => BIRDS[setup.bird];
  let phase = "setup", disposed = false, race = null, lastResult = null;
  const color = skin?.color ?? 0xc34b30, accent = skin?.accent;

  const wrap = document.createElement("div");
  wrap.className = "dsel msr";
  root.append(wrap);

  // one renderer, on a canvas moved between the portrait (setup) and the full screen (race)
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
    const key = `${setup.prop}|${setup.gear}`;
    if (drone && droneKey === key && drone.group.parent === scene) return drone;
    if (drone) { drone.group.parent?.remove(drone.group); disposeTree(drone.group); }
    const refit = raceRefit(setup), P = race?.P ?? new MurreRace(setup).P;
    drone = createDrone({ color, accent, params: waterPropParams(P, refit), pod: "parcel", refit });
    droneKey = key;
    scene.add(drone.group);
    return drone;
  }

  // ------------------------------------------------ setup
  const portrait = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(32, 1, 0.05, 20) };
  portrait.scene.environment = envTex;
  portrait.scene.add(new THREE.HemisphereLight(0xbfe8ff, 0x10324a, 1.1));
  { const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(1.5, 3, 2); portrait.scene.add(sun); }
  portrait.camera.position.set(0, 0.34, 1.12); portrait.camera.lookAt(0, -0.07, 0);

  // the power to keep up with the bird, against the bird's own
  function keepUpRow(B) {
    const k = keepUp(setup, B);
    const ratio = (k.reaches ? k.power : setupSheet(setup).power) / B.powerW;
    return { k: "keep", label: k.reaches ? `Power to swim at the bird's ${B.speed} m/s` : `Flat out (${k.top.toFixed(2)} m/s), short of the bird`,
      v: `${Math.round(k.reaches ? k.power : setupSheet(setup).power)} W · ${Math.round(ratio)}× the bird's`, w: Math.min(1, ratio / 60) };
  }
  function sheetBars(s) {
    const a = setupSheet({ ...setup, pace: setup.pace }), B = birdOf();
    const est = a.power * (RACE.distance / a.pace);
    return { a, rows: [
      { k: "top", label: "Top swim speed", v: `${s.top.toFixed(2)} m/s`, w: s.top / 2.6, mark: B.speed / 2.6, markLabel: "murre", good: s.top > B.speed },
      keepUpRow(B),
      { k: "power", label: `Battery at ${a.pace.toFixed(2)} m/s`, v: `${Math.round(a.power)} W · ${a.current.toFixed(0)} A`, w: a.power / 3000 },
      { k: "energy", label: `Energy for ${RACE.distance} m (steady estimate)`, v: kJ(est), w: est / 60000, mark: ENERGY_BUDGET_J / 60000, markLabel: "★", good: est <= ENERGY_BUDGET_J },
      { k: "eff", label: `Prop efficiency (J ${a.advance.toFixed(2)})`, v: `${Math.round(a.propEff * 100)} %`, w: a.propEff, good: a.propEff > 0.45 },
      { k: "amps", label: "A motor's current", v: `${a.phaseA.toFixed(1)} A of 30`, w: a.phaseA / 30 },
      { k: "motor", label: "Motor, held at this pace", v: `${a.motorSteady.toFixed(0)} °C`, w: (a.motorSteady - 30) / 50 },
    ] };
  }

  // the drag at the bird's speed is the same for every setup (C_dA,v 0.10, SW2)
  const seaRhoRace = seaRho(RACE.sea);
  const dragAt = (v) => 0.5 * seaRhoRace * SWIM.cdAVertical * v * v;
  // her props flat out, and the fastest setup on offer (for the real-drone comparison)
  const herTop = setupSheet({ prop: 15, gear: 1 }).top;
  const bestTop = Math.max(...PROPS.flatMap((p) => GEARS.map((g) => setupSheet({ prop: p, gear: g }).top)));
  // a setup's race, run once (about 0.1 s): what the setup's verdict states
  const racedCache = new Map();
  function raced({ prop, gear, pace }) { const k = `${prop}|${gear}|${pace}`; if (!racedCache.has(k)) racedCache.set(k, runRace({ prop, gear, pace })); return racedCache.get(k); }
  function renderSetup() {
    phase = "setup";
    const B = birdOf(), bf = birdFacts(B);
    const s = setupSheet({ prop: setup.prop, gear: setup.gear });
    const paces = paceOptions(s.top);
    if (setup.pace != null && setup.pace > s.top) setup.pace = null;
    const pi = setup.pace == null ? paces.length - 1 : Math.max(0, paces.findIndex((p) => p != null && Math.abs(p - setup.pace) < 1e-6));
    const { a, rows } = sheetBars(s);
    const preset = ENTRANTS.find((e) => e.prop === setup.prop && e.gear === setup.gear);
    // The verdict is the race's own outcome, not the top speed's: the drone
    // starts from rest and the bird at speed (MR1), so a drone a little
    // faster than the bird still loses over 50 m. Faster than the bird, the
    // setup is raced here (the same MurreRace the player then watches).
    const tB = bf.time, tD = s.top > B.speed && a.pace > B.speed ? raced(setup).time : null;
    const wins = tD != null && tD < tB;
    const verdict = s.top <= B.speed
      ? `Flat out, ${s.top.toFixed(2)} m/s: it cannot catch the murre (${B.speed} m/s).`
      : a.pace <= B.speed ? `Paced at ${a.pace.toFixed(2)} m/s, from a standing start, it cannot catch a bird already at ${B.speed} m/s.`
        : wins ? `It beats the bird over the ${RACE.distance} m: ${tD.toFixed(2)} s against ${tB.toFixed(2)} s, from a standing start.`
          : `${a.pace.toFixed(2)} m/s is faster than the bird's ${B.speed} m/s, but the drone starts from rest and the bird at speed: it finishes ${(tD - tB).toFixed(2)} s behind the bird's ${tB.toFixed(2)} s.`;
    wrap.innerHTML = `
      <button class="icon-btn hg-back dsel-back" data-a="exit" aria-label="Back to the map" data-tip="Back">${icon("back")}</button>
      <header class="dsel-head">
        <div class="dsel-kicker">${kicker}</div>
        <h1>Murre Sprint</h1>
        <p>${RACE.distance} m, ${RACE.depth} m down, against a murre at ${B.speed} m/s (${B.label.toLowerCase()}: ${B.species.toLowerCase()}). Tune her sealed drone to get as close to the bird as you can.</p>
      </header>
      <div class="msr-grid">
        <article class="dsel-card on msr-drone">
          <div class="dsel-portrait msr-portrait"></div>
          <div class="dsel-name"><h2>${setup.prop} in props · ${setup.gear === 1 ? "direct drive" : `${setup.gear}:1 water gear`}</h2><small>${preset ? `${preset.label}: ${preset.note}` : "Your own setup"}</small></div>
          <div class="msr-entrants" role="group" aria-label="The professor's three drones">
            ${ENTRANTS.map((e) => `<button class="msr-chip ${preset?.id === e.id ? "on" : ""}" data-entrant="${e.id}">${e.label}</button>`).join("")}
          </div>
        </article>
        <article class="dsel-card msr-tune">
          <div class="msr-knob"><span>The murre</span><div class="msr-seg" role="radiogroup" aria-label="The murre's speed">${Object.values(BIRDS).map((b) => `<button role="radio" aria-checked="${b.id === setup.bird}" data-bird="${b.id}">${b.label} · ${b.speed} m/s</button>`).join("")}</div></div>
          <div class="msr-knob"><span>Water props</span><div class="msr-seg" role="radiogroup" aria-label="Water props">${PROPS.map((p) => `<button role="radio" aria-checked="${p === setup.prop}" data-prop="${p}">${p} in</button>`).join("")}</div></div>
          <div class="msr-knob"><span>Water gear</span><div class="msr-seg" role="radiogroup" aria-label="Water gear">${GEARS.map((g) => `<button role="radio" aria-checked="${g === setup.gear}" data-gear="${g}">${GEAR_LABEL(g)}</button>`).join("")}</div></div>
          <div class="msr-knob"><span>Pace</span><div class="msr-pace"><input type="range" min="0" max="${paces.length - 1}" step="1" value="${pi}" aria-label="Pace" data-a="pace"><b>${setup.pace == null ? `Flat out · ${s.top.toFixed(2)} m/s` : `${setup.pace.toFixed(2)} m/s`}</b></div></div>
          <ul class="dsel-stats msr-stats">${rows.map((r) => `
            <li class="${r.good ? "best" : ""}" data-k="${r.k}"><span class="dsel-l">${r.label}</span><b>${r.v}</b><i><em style="width:${Math.max(1, Math.min(100, r.w * 100)).toFixed(1)}%"></em>${r.mark != null ? `<s style="left:${(r.mark * 100).toFixed(1)}%" title="${r.markLabel}"></s>` : ""}</i></li>`).join("")}
          </ul>
          <p class="msr-verdict ${wins ? "" : "warn"}">${verdict}</p>
        </article>
      </div>
      <section class="dsel-why msr-why" aria-label="Why it is hard">
        <div><b>${Math.round(dragAt(B.speed))} N</b><span>Her drone's drag at the murre's ${B.speed} m/s, props and arms flat on to the water. The murre's: no more than ${bf.dragMax.toFixed(1)} N, all its muscles can push.</span></div>
        <div><b>J ${a.advance.toFixed(2)}</b><span>The props' advance per turn over their size at the drag balance. Fixed by the prop size, not the gear: ${Math.round(a.propEff * 100)} % of their work drives the drone (best ${Math.round(PEAK.eta * 100)} %, at J ${PEAK.J.toFixed(2)}).</span></div>
      </section>
      <footer class="dsel-foot">
        <span class="dsel-keys">Enter race · Z in the race: ×${FF_RATE} · Esc map</span>
        <button class="btn primary big" data-a="race">Race the murre</button>
      </footer>`;
    const host = wrap.querySelector(".msr-portrait");
    host.append(canvas);
    droneFor(portrait.scene);
    resize();
    wrap.querySelector('[data-a="exit"]').addEventListener("click", () => onExit?.());
    wrap.querySelector('[data-a="race"]').addEventListener("click", startRace);
    wrap.querySelectorAll("[data-prop]").forEach((b) => b.addEventListener("click", () => { setup = { ...setup, prop: +b.dataset.prop }; renderSetup(); }));
    wrap.querySelectorAll("[data-gear]").forEach((b) => b.addEventListener("click", () => { setup = { ...setup, gear: +b.dataset.gear }; renderSetup(); }));
    wrap.querySelectorAll("[data-entrant]").forEach((b) => b.addEventListener("click", () => { const e = ENTRANTS.find((x) => x.id === b.dataset.entrant); setup = { ...setup, prop: e.prop, gear: e.gear, pace: null }; renderSetup(); }));
    wrap.querySelectorAll("[data-bird]").forEach((b) => b.addEventListener("click", () => { setup = { ...setup, bird: b.dataset.bird }; renderSetup(); }));
    const range = wrap.querySelector('[data-a="pace"]');
    range.addEventListener("input", () => { setup = { ...setup, pace: paces[+range.value] }; renderSetup(); wrap.querySelector('[data-a="pace"]')?.focus({ preventScroll: true }); });
  }

  // ------------------------------------------------ race
  const world = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(50, 1, 0.05, 200) };
  world.scene.environment = envTex;
  const sea = buildSea(world.scene);
  const murre = createMurre();
  world.scene.add(murre.group);
  let speedUp = 1, acc = 0, after = 0, ghostT = 0;   // ghostT: the murre's own clock (it swims on after the drone is home)
  let raceBird = birdOf();
  const ghostD = () => Math.min(RACE.distance, raceBird.speed * ghostT);
  const ffTag = () => (speedUp > 1 ? `<b>×${FF_RATE} faster than real</b> · Z: real speed` : `Real speed · Z for ×${FF_RATE}`);

  function startRace() {
    phase = "race";
    race = new MurreRace(setup);
    raceBird = birdOf();
    acc = 0; after = 0; speedUp = 1; ghostT = 0;
    wrap.classList.add("racing");
    wrap.innerHTML = `
      <div class="msr-stage"></div>
      <div class="msr-hud" aria-live="off">
        <div class="msr-clock"><b data-h="time">0.00 s</b><span>${setup.prop} in props · ${GEAR_LABEL(setup.gear).toLowerCase()} · ${race.pace.toFixed(2)} m/s</span></div>
        <div class="msr-lanes">
          <div class="msr-lane you"><span>Drone</span><i><em data-h="you"></em></i><b data-h="youD">0.0 m</b></div>
          <div class="msr-lane bird"><span>Murre · ${raceBird.label.toLowerCase()}</span><i><em data-h="bird"></em></i><b data-h="birdD">0.0 m</b></div>
        </div>
        <ul class="msr-read">
          <li><span>Speed</span><b data-h="speed">0.00 m/s</b></li>
          <li><span>Battery</span><b data-h="power">0 W</b></li>
          <li><span>Pack current</span><b data-h="amps">0 A</b></li>
          <li><span>Motor</span><b data-h="motor">33 °C</b></li>
          <li><span>Energy</span><b data-h="energy">0.0 kJ</b></li>
        </ul>
        <div class="msr-ff" data-h="ff">${ffTag()}</div>
        <div class="msr-keys">Z ×${FF_RATE} · R restart · Esc setup</div>
      </div>`;
    wrap.querySelector(".msr-stage").append(canvas);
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
  const entrantCache = new Map();
  function entrantResult(e) { const k = `${e.prop}|${e.gear}`; if (!entrantCache.has(k)) entrantCache.set(k, runRace({ prop: e.prop, gear: e.gear })); return entrantCache.get(k); }

  function renderResults(r, stars) {
    phase = "results";
    wrap.classList.remove("racing");
    const B = raceBird, bf = birdFacts(B), tB = bf.time;
    const won = r.finished && r.time < tB, d = r.finished ? tB - r.time : null;
    const who = `the ${B.id === "sprint" ? "sprinting" : "cruising"} murre`;
    const head = !r.finished ? `Not home in ${RACE.timeLimit} s` : won ? `You beat ${who} by ${d.toFixed(2)} s` : `The murre wins by ${(-d).toFixed(2)} s`;
    const k = keepUp(setup, B), pw = k.reaches ? k.power : setupSheet(setup).power, ratio = pw / B.powerW;
    const powerLine = k.reaches
      ? `${won ? "It only beats the bird" : "To keep up it would have to burn"}${won ? " by burning" : ""} ${Math.round(ratio)}× its power: ${Math.round(pw)} W from the battery at ${B.speed} m/s against the bird's ${Math.round(B.powerW)} W${B.measured ? "" : " (estimated)"}.`
      : `It cannot even reach the bird's ${B.speed} m/s: flat out, ${k.top.toFixed(2)} m/s, it already burns ${Math.round(ratio)}× the bird's power (${Math.round(pw)} W against ${Math.round(B.powerW)} W${B.measured ? "" : ", estimated"}).`;
    const lossTotal = r.heat.battery + r.heat.motor + r.heat.esc + r.heat.gear;
    const water = Math.max(0, r.energy - lossTotal);
    const ledger = [
      ["Pushing water (drag and the props' wake)", water],
      ["Motor copper and iron", r.heat.motor],
      ["ESCs", r.heat.esc],
      ["Battery's own I²R", r.heat.battery],
      ["Gearbox", r.heat.gear],
    ].filter(([, v]) => v > 0.5);
    const yours = { label: "Your drone", note: `${setup.prop} in, ${GEAR_LABEL(setup.gear).toLowerCase()}, ${r.pace.toFixed(2)} m/s`, r };
    const rows = [yours, ...ENTRANTS.map((e) => ({ label: e.label, note: `${e.prop} in, ${GEAR_LABEL(e.gear).toLowerCase()}, flat out`, r: entrantResult(e) }))];
    const dragBird = dragAt(B.speed);
    const dragMaxHi = bf.dragMax * (1 + MURRE_SWIM.metabolicSd / MURRE_SWIM.metabolicW);   // at +1 SE of the 27 W
    wrap.innerHTML = `
      <header class="dsel-head msr-res-head">
        <div class="dsel-kicker">${kicker}</div>
        <h1 class="${won ? "won" : ""}">${head}</h1>
        <p class="msr-power"><b>${powerLine}</b></p>
        <p>${r.finished ? `${s1(r.time)} for ${RACE.distance} m against the murre's ${s1(tB)}` : `${r.distance.toFixed(1)} m swum`}, on ${kJ(r.energy)} of battery; the murre swims it on about ${kJ(bf.energy)} of food${B.measured ? "" : " (estimated)"}.</p>
        <ul class="msr-stars">${stars.map((s) => `<li class="${s.earned ? "got" : ""}"><span>★</span>${s.label}</li>`).join("")}</ul>
      </header>
      <div class="msr-res">
        <article class="dsel-card msr-table">
          <h2>Who gets closest to the bird?</h2>
          <table>
            <thead><tr><th></th><th>${RACE.distance} m</th><th>Top speed</th><th>Battery</th><th>Cost of transport</th><th>Motor peak</th></tr></thead>
            <tbody>
              <tr class="bird"><th>Murre, ${B.label.toLowerCase()}<small>${bf.mass.toFixed(1)} kg, ${B.speed} m/s</small></th><td>${s1(tB)}</td><td>${B.speed.toFixed(2)} m/s</td><td>${kJ(bf.energy)}<small>food${B.measured ? "" : ", est."}</small></td><td>${bf.cot.toFixed(1)}</td><td>–</td></tr>
              ${rows.map(({ label, note, r: x }) => `<tr class="${x === r ? "you" : ""}"><th>${label}<small>${note}</small></th><td class="${x.finished && x.time < tB ? "ok" : ""}">${x.finished ? s1(x.time) : "–"}</td><td>${x.top.toFixed(2)} m/s</td><td>${kJ(x.energy)}</td><td>${x.cot.toFixed(1)}</td><td>${x.peak[2].toFixed(0)} °C</td></tr>`).join("")}
            </tbody>
          </table>
          <p class="msr-note">Cost of transport: energy from the store per newton of weight per metre, J/(N·m). The bird's is food energy (whole-animal metabolism, Elliott et al. 2013); the drones' is battery energy. Drone ${r.mass.toFixed(2)} kg, bird ${bf.mass.toFixed(1)} kg. The murre: ${B.species.toLowerCase()}, ${B.source}.</p>
        </article>
        <article class="dsel-card msr-ledger">
          <h2>Where the ${kJ(r.energy)} went</h2>
          <ul class="dsel-stats">${ledger.map(([l, v]) => `<li><span class="dsel-l">${l}</span><b>${kJ(v)}</b><i><em style="width:${((v / r.energy) * 100).toFixed(1)}%"></em></i></li>`).join("")}</ul>
          <p class="msr-note">Peaks: motor ${r.peak[2].toFixed(1)} °C, ESC ${r.peak[1].toFixed(1)} °C, battery ${r.peak[0].toFixed(1)} °C, ${Math.round(r.peakBatteryA)} A from the pack. Faster always costs more: the drag grows with v², so the power with v³, and the pack's own I²R with the current squared.</p>
        </article>
      </div>
      <section class="msr-why3" aria-label="Why the bird is faster">
        <div><b>${Math.round(ratio)}× the power</b><span><em>Energy.</em> ${k.reaches ? `To swim at ${B.speed} m/s your drone draws ${Math.round(pw)} W` : `Flat out your drone draws ${Math.round(pw)} W`}; the murre runs on about ${Math.round(B.powerW)} W of food energy${B.measured ? " (measured, the dive's average)" : " (estimated from its 27 W cruise)"}.</span></div>
        <div><b>${Math.round(dragBird / dragMaxHi)}× the drag or more</b><span><em>Shape.</em> At ${B.speed} m/s the drone drags ${Math.round(dragBird)} N (C<sub>D</sub>A ${SWIM.cdAVertical.toFixed(2)} m²). The murre's drag can be no more than its muscles push: ${bf.dragMax.toFixed(1)} N, a drag area under ${(bf.cdaMax * 1e4).toFixed(0)} cm².</span></div>
        <div class="msr-real"><b>Real drones</b><span>Measured under water: ${REAL_DRONES.map((x) => `${x.name} ${x.speed}`).join(", ")}. This model: her props ${herTop.toFixed(2)} m/s; tuned, up to ${bestTop.toFixed(2)} m/s, predicted for her motors, not built.</span></div>
      </section>
      <footer class="dsel-foot">
        <button class="btn" data-a="map">Map</button>
        <button class="btn" data-a="retune">Retune</button>
        <button class="btn primary big" data-a="again">Race again</button>
      </footer>`;
    wrap.querySelector('[data-a="map"]').addEventListener("click", () => onExit?.());
    wrap.querySelector('[data-a="retune"]').addEventListener("click", () => { race = null; renderSetup(); });
    wrap.querySelector('[data-a="again"]').addEventListener("click", startRace);
  }

  // ------------------------------------------------ frame loop
  function resize() {
    const host = canvas.parentElement;
    if (!host) return;
    const r = host.getBoundingClientRect(), w = Math.max(1, r.width), h = Math.max(1, r.height);
    renderer.setSize(w, h, false);
    for (const cam of [portrait.camera, world.camera]) { cam.aspect = w / h; cam.updateProjectionMatrix(); }
  }
  window.addEventListener("resize", resize);
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  let raf = 0, last = performance.now(), t0 = last;
  const camPos = new THREE.Vector3(5, -1.6, 4), camLook = new THREE.Vector3();
  function frame(now) {
    if (disposed) return;
    raf = requestAnimationFrame(frame);   // first: an error in one frame must not stop the race (it is reported, not frozen)
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (phase === "setup" && drone) {
      drone.group.rotation.set(0, reduce ? -0.6 : -0.6 + ((now - t0) / 1000) * 0.4, 0);
      drone.group.position.set(0, 0, 0);
      renderer.render(portrait.scene, portrait.camera);
    } else if (phase === "race" && race) {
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
        renderer.render(world.scene, world.camera);
        updateHud();
      }
    } else if (phase === "results") {
      // nothing to draw
    }
  }
  raf = requestAnimationFrame(frame);

  const onKey = (e) => {
    if (e.target instanceof HTMLInputElement && e.key !== "Enter" && e.key !== "Escape") return;
    if (phase === "setup") {
      if (e.key === "Enter") { e.preventDefault(); startRace(); }
      else if (e.key === "Escape") { e.preventDefault(); onExit?.(); }
    } else if (phase === "race") {
      // Z: real speed / xFF_RATE, as the Atlantis dive (F stays full screen, main.js)
      if (e.code === "KeyZ") { e.preventDefault(); if (!e.repeat) speedUp = speedUp === 1 ? FF_RATE : 1; }
      else if (e.code === "KeyR") { e.preventDefault(); if (!e.repeat) startRace(); }
      else if (e.key === "Escape") { e.preventDefault(); wrap.classList.remove("racing"); race = null; renderSetup(); }
    } else if (phase === "results") {
      if (e.key === "Enter") { e.preventDefault(); startRace(); }
      else if (e.key === "Escape") { e.preventDefault(); race = null; renderSetup(); }
    }
  };
  window.addEventListener("keydown", onKey);
  renderSetup();

  return {
    get phase() { return phase; },
    get setup() { return { ...setup }; },
    get race() { return race; },
    get result() { return lastResult; },
    configure(s) { setup = { ...setup, ...s }; if (phase === "setup") renderSetup(); },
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
