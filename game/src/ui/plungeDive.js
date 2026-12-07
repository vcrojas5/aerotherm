// ============================================================
// Plunge Dive, played: pick a fold height, fly the AquaMAV at the sample
// buoy off Bass Rock, fold its wings in time, watch a gannet dive beside
// it, read where the energy went. The model is src/sim/plungeDive.js
// (physics: src/physics/plunge.js); this file only draws it.
//
//  setup    both divers turning side by side (drawn to scale), the fold
//           height, and the model's dive from that height for each
//  dive     the drone cruising at 10 m/s toward the buoy; Space folds its
//           wings; both divers fall and coast exactly along the model's
//           paths; depth gauges for both
//  results  stars, both dives side by side, each one's First-Law ledger
//           and the entropy it generated, and every height in a table
//
// Keys: setup: Enter dive, Esc map. Dive: Space fold, R restart, Esc
// setup. Results: Enter dive again, Esc setup.
// ============================================================

import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  PlungeRun, divesAt, heightTable, lowestSampleHeight, HEIGHTS, APPROACH, HIT_RADIUS, SAMPLE_DEPTH, DIVERS, SEA, AIR_TEMP,
} from "../sim/plungeDive.js";
import { AQUAMAV_CRUISE } from "../physics/plunge.js";
import { icon } from "./icons.js";

const UNDER_HAZE = 0x2b6573;      // the water's colour at a distance, looking level
// Snell's window: tan of the critical angle, asin(1/n), n = 1.34 for sea water
const SNELL_TAN = Math.tan(Math.asin(1 / 1.34));
const CRUISE_AIM = 0.2;           // rad, at most this far from the drone the cruise camera aims
const FOLD_TIME = 0.5;            // s, drawn wing retraction ([A5] §5.1: under 0.5 s)
const GANNET_LANE = -7;           // m, the gannet's lane (z), behind the drone's
const m2 = (a) => `${(a * 1e4).toFixed(1)} cm²`;
const J = (e) => (e >= 100 ? `${e.toFixed(0)} J` : `${e.toFixed(1)} J`);

// ---------------------------------------------------------------- the AquaMAV, drawn
// [A5] Fig. 3: a slender yellow fuselage with a blue nose and a folding
// propeller at the front, black carbon wings (Zimmerman planform, 0.592 m
// span, 0.12 m root chord, Table 2) that sweep back over the fuselage, a
// black tail boom with a V of fins. Nose along +x.
export function createAquaMAV() {
  const g = new THREE.Group();
  const yellow = new THREE.MeshStandardMaterial({ color: 0xf2cf3a, roughness: 0.45 });
  const blue = new THREE.MeshStandardMaterial({ color: 0x2a5fd0, roughness: 0.35 });
  const carbon = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.35, metalness: 0.2, side: THREE.DoubleSide });
  const along = (geo) => { geo.rotateZ(-Math.PI / 2); return geo; };   // cylinder axis y -> x
  const body = new THREE.Mesh(along(new THREE.CylinderGeometry(0.024, 0.02, 0.26, 20)), yellow); body.position.x = 0.02; g.add(body);
  const nose = new THREE.Mesh(along(new THREE.ConeGeometry(0.024, 0.06, 20)), blue); nose.position.x = 0.18; g.add(nose);
  const pod = new THREE.Mesh(along(new THREE.CylinderGeometry(0.02, 0.012, 0.1, 16)), carbon); pod.position.x = -0.16; g.add(pod);
  const boom = new THREE.Mesh(along(new THREE.CylinderGeometry(0.006, 0.005, 0.26, 8)), carbon); boom.position.x = -0.33; g.add(boom);
  for (const s of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.002, 0.06), carbon);
    fin.position.set(-0.43, 0.02, s * 0.025); fin.rotation.x = s * 0.6; g.add(fin);
  }
  // the folding prop at the nose (two blades)
  const prop = new THREE.Group(); prop.position.x = 0.21; g.add(prop);
  for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.075, 0.012), carbon); b.position.y = s * 0.04; prop.add(b); }
  // wings: each pivots at the quarter chord on top of the fuselage; open = across, folded = swept back along it
  const shape = new THREE.Shape();
  const span = 0.296, chord = 0.12;
  shape.moveTo(0, -chord * 0.25);
  for (let k = 0; k <= 16; k++) { const f = k / 16, y = span * f, c = chord * Math.sqrt(Math.max(0, 1 - f * f)); shape.lineTo(y, -c * 0.25 + 0); if (k === 16) shape.lineTo(y, 0); }
  for (let k = 16; k >= 0; k--) { const f = k / 16, y = span * f, c = chord * Math.sqrt(Math.max(0, 1 - f * f)); shape.lineTo(y, c * 0.75); }
  const wingGeo = new THREE.ShapeGeometry(shape);
  wingGeo.rotateX(Math.PI / 2);            // into the x-z plane: span along +x for now
  const wings = [];
  for (const s of [-1, 1]) {
    const hinge = new THREE.Group(); hinge.position.set(0.03, 0.026, 0); g.add(hinge);
    const w = new THREE.Mesh(wingGeo, carbon);
    w.rotation.y = s * Math.PI / 2;        // span along +-z (across)
    w.scale.set(1, 1, 1);
    hinge.add(w);
    wings.push({ hinge, s });
  }
  // fold: 0 open (across) .. 1 swept back along -x (over the fuselage)
  const setFold = (f) => { for (const { hinge, s } of wings) { hinge.rotation.y = s * f * (Math.PI / 2 - 0.08); hinge.position.y = 0.026 + f * 0.004 * (s + 1); } };
  setFold(0);
  return { group: g, setFold, spin: (a) => { prop.rotation.x = a; } };
}

// ---------------------------------------------------------------- the gannet, drawn
// A northern gannet: white, cream-yellow head, black wingtips, a pale
// blue-grey dagger bill; about 0.9 m long with a wingspan near 1.7 m.
// Nose along +x; the wings fold back into an arrow for the dive.
export function createGannet() {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: 0.6, side: THREE.DoubleSide });
  const head = new THREE.MeshStandardMaterial({ color: 0xe9d38f, roughness: 0.6 });
  const black = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.6, side: THREE.DoubleSide });
  const billM = new THREE.MeshStandardMaterial({ color: 0x9fb0bd, roughness: 0.4 });
  // body of revolution along x: tail (-x) to the head
  const prof = [[-0.36, 0.0], [-0.3, 0.035], [-0.2, 0.065], [-0.08, 0.08], [0.04, 0.075], [0.14, 0.055], [0.2, 0.04], [0.26, 0.036], [0.31, 0.034], [0.34, 0.0]];
  const geo = new THREE.LatheGeometry(prof.map(([x, r]) => new THREE.Vector2(r, x)), 28);
  geo.rotateZ(-Math.PI / 2);
  const body = new THREE.Mesh(geo, white); g.add(body);
  const hd = new THREE.Mesh(new THREE.SphereGeometry(0.042, 18, 14), head); hd.position.x = 0.3; hd.scale.set(1.3, 0.95, 0.9); g.add(hd);
  const bill = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.12, 14), billM); bill.rotation.z = -Math.PI / 2; bill.position.x = 0.39; g.add(bill);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 4), white); tail.rotation.z = Math.PI / 2; tail.position.x = -0.4; tail.scale.set(1, 1, 0.25); g.add(tail);
  // wings: an inner white panel and a black tip, hinged at the shoulder
  const wings = [];
  for (const s of [-1, 1]) {
    const shoulder = new THREE.Group(); shoulder.position.set(0.06, 0.03, s * 0.05); g.add(shoulder);
    const inner = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.008, 0.5), white); inner.position.z = s * 0.25; shoulder.add(inner);
    const elbow = new THREE.Group(); elbow.position.z = s * 0.5; shoulder.add(elbow);
    const outer = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.007, 0.3), black); outer.position.set(-0.02, 0, s * 0.15); elbow.add(outer);
    wings.push({ shoulder, elbow, s });
  }
  // fold 0: spread and gliding; 1: swept back alongside the body
  const setFold = (f, flap = 0) => {
    for (const { shoulder, elbow, s } of wings) {
      shoulder.rotation.y = -s * f * 1.35;
      shoulder.rotation.x = s * (flap * (1 - f));
      elbow.rotation.y = s * f * 0.25;
    }
  };
  setFold(0);
  return { group: g, setFold };
}

// ---------------------------------------------------------------- the scene
function buildWorld(scene) {
  const disposables = [];
  scene.background = new THREE.Color(0xb7cfdd);
  scene.fog = new THREE.Fog(0xb7cfdd, 80, 900);
  scene.add(new THREE.HemisphereLight(0xe8f2fa, 0x30505c, 1.1));
  const sun = new THREE.DirectionalLight(0xfff6e6, 1.5); sun.position.set(-30, 60, 40); scene.add(sun);
  // the sea: a wide surface (its edge far beyond the haze), see-through enough to watch the dive below it
  // its ripples (a 12 m tile of light crests) give the fall a sense of height
  const rc = document.createElement("canvas"); rc.width = rc.height = 256;
  const rx = rc.getContext("2d"); rx.fillStyle = "#2c6070"; rx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 300; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, w = 3 + Math.random() * 9;
    rx.fillStyle = `rgba(${Math.random() < 0.5 ? "214,236,242" : "22,64,78"},${0.04 + Math.random() * 0.07})`;
    for (const [dx, dy] of [[0, 0], [256, 0], [-256, 0], [0, 256], [0, -256]]) { rx.beginPath(); rx.ellipse(x + dx, y + dy, w, w * 0.4, Math.random() - 0.5, 0, Math.PI * 2); rx.fill(); }
  }
  const ripple = new THREE.CanvasTexture(rc); ripple.wrapS = ripple.wrapT = THREE.RepeatWrapping; ripple.repeat.set(500, 500);
  ripple.colorSpace = THREE.SRGBColorSpace; ripple.anisotropy = 8;
  const seaMat = new THREE.MeshStandardMaterial({ map: ripple, roughness: 0.35, metalness: 0.1, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000, 1, 1), seaMat);
  sea.rotation.x = -Math.PI / 2; scene.add(sea); disposables.push(seaMat, sea.geometry, ripple);
  // the surface seen from below (faces down, so drawn only from under the
  // water): outside Snell's window it reflects the water itself (total
  // internal reflection), so it takes the colour of the underwater haze
  const roofMat = new THREE.MeshBasicMaterial({ color: UNDER_HAZE, toneMapped: false });   // (as the fog, which three adds after tone mapping)
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000, 1, 1), roofMat);
  roof.rotation.x = Math.PI / 2; roof.position.y = -0.03;   // just inside the water volume's ceiling
  scene.add(roof); disposables.push(roofMat, roof.geometry);
  // Snell's window: the sky, seen only within the critical angle of the
  // vertical, a bright disc over whichever camera is under water
  const wc = document.createElement("canvas"); wc.width = wc.height = 128;
  const wx = wc.getContext("2d"), grad = wx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)"); grad.addColorStop(0.8, "rgba(255,255,255,0.85)"); grad.addColorStop(1, "rgba(255,255,255,0)");
  wx.fillStyle = grad; wx.fillRect(0, 0, 128, 128);
  const winTex = new THREE.CanvasTexture(wc);
  const winMat = new THREE.MeshBasicMaterial({ color: 0xa9dbe3, map: winTex, transparent: true, depthWrite: false });
  const snell = new THREE.Mesh(new THREE.CircleGeometry(1, 48), winMat);
  snell.rotation.x = Math.PI / 2; snell.position.y = -0.035; scene.add(snell); disposables.push(winTex, winMat, snell.geometry);
  // the water volume: a dark box under the surface (the depth the camera sees into)
  // (wide enough that the haze hides its edge, inside the cameras' far plane
  // so that under water every direction ends on a hazed surface)
  const deepMat = new THREE.MeshBasicMaterial({ color: 0x0a2630, side: THREE.BackSide, toneMapped: false });
  const deep = new THREE.Mesh(new THREE.BoxGeometry(2000, 40, 2000), deepMat); deep.position.set(0, -20.02, 0); scene.add(deep);
  disposables.push(deepMat, deep.geometry);
  // Bass Rock: a sheer island, white with gannets and their guano, larger than life on the horizon
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x6d6a63, roughness: 0.95, flatShading: true });
  const capMat = new THREE.MeshStandardMaterial({ color: 0xf1efe7, roughness: 0.9, flatShading: true });
  const rockGeo = new THREE.SphereGeometry(1, 18, 12);
  const pos = rockGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); pos.setY(i, y < 0 ? y * 0.2 : y * (0.85 + 0.15 * Math.sin(pos.getX(i) * 7 + pos.getZ(i) * 5))); }
  rockGeo.computeVertexNormals();
  const rock = new THREE.Mesh(rockGeo, rockMat); rock.scale.set(140, 110, 80); rock.position.set(APPROACH + 90, 0, -380); scene.add(rock);
  const cap = new THREE.Mesh(rockGeo, capMat); cap.scale.set(96, 36, 58); cap.position.set(APPROACH + 84, 78, -372); scene.add(cap);
  disposables.push(rockMat, capMat, rockGeo);
  // the sample buoy: a 60 cm orange float, with a flag
  const buoy = new THREE.Group(); buoy.position.set(APPROACH, 0, 0); scene.add(buoy);
  const orange = new THREE.MeshStandardMaterial({ color: 0xf06a25, roughness: 0.45, emissive: 0x401400, emissiveIntensity: 0.3 });
  const pole = new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.6 });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 14), orange); ball.scale.y = 0.8; buoy.add(ball);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.6, 8), pole); mast.position.y = 0.85; buoy.add(mast);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.3), orange); flag.position.set(0.26, 1.48, 0); buoy.add(flag);
  // the target ring on the water (PL2)
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.75, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(HIT_RADIUS - 0.12, HIT_RADIUS, 64), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.set(APPROACH, 0.03, 0); scene.add(ring);
  disposables.push(orange, pole, ringMat, ring.geometry, ball.geometry, mast.geometry, flag.geometry);
  // the sample depth marker under the buoy (PL3): a line at 0.6 m
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.85 });
  const line = new THREE.Mesh(new THREE.BoxGeometry(2 * HIT_RADIUS, 0.014, 0.014), lineMat); line.position.set(APPROACH, -SAMPLE_DEPTH, 0); scene.add(line);
  disposables.push(lineMat, line.geometry);
  // a school of mackerel under the gannet, 8-12 m down: 25 cm silver
  // bodies, all heading the same way
  const n = 140, fg = new THREE.SphereGeometry(1, 8, 6);
  const fm = new THREE.MeshStandardMaterial({ color: 0xb9ccd4, metalness: 0.6, roughness: 0.35 });
  const fish = new THREE.InstancedMesh(fg, fm, n), o = new THREE.Object3D();
  for (let i = 0; i < n; i++) {
    o.position.set(APPROACH - 3 + Math.random() * 6, -8 - Math.random() * 4, GANNET_LANE - 2 + Math.random() * 4);
    o.rotation.set(0, 0.6 + (Math.random() - 0.5) * 0.4, 0);
    o.scale.set(0.125, 0.025, 0.03); o.updateMatrix(); fish.setMatrixAt(i, o.matrix);
  }
  scene.add(fish); disposables.push(fg, fm);
  return { fish, snell, dispose() { for (const d of disposables) d.dispose?.(); } };
}

// a splash: white flecks thrown up and out, falling back (drawn only)
function makeSplash(scene) {
  const n = 140, pos = new Float32Array(n * 3), vel = new Float32Array(n * 3);
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.09, transparent: true, opacity: 0, depthWrite: false });
  const pts = new THREE.Points(geo, mat); scene.add(pts);
  let age = 9;
  return {
    fire(x, z, scale) {
      age = 0;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, r = Math.random() * 0.3 * scale;
        pos.set([x + Math.cos(a) * r, 0.02, z + Math.sin(a) * r], i * 3);
        vel.set([Math.cos(a) * (0.6 + Math.random()) * scale, (2 + Math.random() * 2.5) * scale, Math.sin(a) * (0.6 + Math.random()) * scale], i * 3);
      }
      geo.attributes.position.needsUpdate = true;
    },
    update(dt) {
      if (age > 1.2) { mat.opacity = 0; return; }
      age += dt;
      for (let i = 0; i < n; i++) {
        vel[i * 3 + 1] -= 9.81 * dt;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] = Math.max(0, pos[i * 3 + 1] + vel[i * 3 + 1] * dt); pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      }
      geo.attributes.position.needsUpdate = true;
      mat.opacity = Math.max(0, 0.9 * (1 - age / 1.2));
    },
    dispose() { geo.dispose(); mat.dispose(); },
  };
}

// ---------------------------------------------------------------- mount
export function mountPlungeDive(root, { kicker = "", initial = null, onResult, onExit } = {}) {
  let height = HEIGHTS.includes(initial?.height) ? initial.height : 20;
  let phase = "setup", disposed = false, run = null, lastResult = null, portraitPose = null;
  const best = lowestSampleHeight();

  const wrap = document.createElement("div");
  wrap.className = "dsel msr pld";
  root.append(wrap);

  const canvas = document.createElement("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  // ------------------------------------------------ setup: both divers to scale
  const portrait = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(30, 1, 0.05, 20) };
  portrait.scene.environment = envTex;
  portrait.scene.add(new THREE.HemisphereLight(0xdcecf6, 0x2a3d48, 1.1));
  { const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(1.5, 3, 2); portrait.scene.add(sun); }
  const pMav = createAquaMAV(), pGan = createGannet();
  pMav.group.position.set(0, 0.0, 0.55); pGan.group.position.set(0, 0.0, -0.55);
  portrait.scene.add(pMav.group, pGan.group);
  portrait.camera.position.set(1.15, 1.25, 2.55); portrait.camera.lookAt(0, -0.02, 0);

  function bars() {
    const { mav, gan } = divesAt(height);
    const maxD = divesAt(HEIGHTS.at(-1)).gan.depth;
    const row = (k, label, v, w, cls = "") => `<li class="${cls}" data-k="${k}"><span class="dsel-l">${label}</span><b>${v}</b><i><em style="width:${Math.max(1, Math.min(100, w * 100)).toFixed(1)}%"></em></i></li>`;
    return [
      row("mavDepth", "AquaMAV stops at", `${mav.depth.toFixed(2)} m`, mav.depth / maxD, mav.depth >= SAMPLE_DEPTH ? "best" : ""),
      row("ganDepth", "Gannet stops at", `${gan.depth.toFixed(1)} m`, gan.depth / maxD, "bird"),
      row("mavSpeed", "AquaMAV hits the water at", `${mav.entry_speed.toFixed(1)} m/s · ${mav.entry_angle.toFixed(0)}°`, mav.entry_speed / 30),
      row("range", "It lands ahead of the fold by", `${mav.air.horizontal.toFixed(1)} m`, mav.air.horizontal / 30),
    ].join("");
  }

  function renderSetup() {
    phase = "setup";
    wrap.classList.remove("racing");
    const { mav } = divesAt(height);
    const verdict = mav.depth >= SAMPLE_DEPTH
      ? (height === best ? `Deep enough for the sample, from the lowest height that is.` : `Deep enough for the sample. A lower fold could still be.`)
      : `Too shallow for the sample (${SAMPLE_DEPTH.toFixed(1)} m). Fold higher.`;
    wrap.innerHTML = `
      <button class="icon-btn hg-back dsel-back" data-a="exit" aria-label="Back to the map" data-tip="Back">${icon("back")}</button>
      <header class="dsel-head">
        <div class="dsel-kicker">${kicker}</div>
        <h1>Plunge Dive</h1>
      </header>
      <div class="msr-grid">
        <article class="dsel-card on msr-drone">
          <div class="dsel-portrait msr-portrait"></div>
          <ul class="pld-divers">
            <li><b>${DIVERS.mav.name}</b><span>${Math.round(DIVERS.mav.mass * 1000)} g · drag area ${m2(DIVERS.mav.dragArea)}</span><a class="dsel-paper" href="${DIVERS.mav.url}" target="_blank" rel="noopener noreferrer" title="${DIVERS.mav.source}">Paper ↗</a></li>
            <li><b>${DIVERS.gan.name}</b><span>${DIVERS.gan.mass.toFixed(2)} kg · drag area ${m2(DIVERS.gan.dragArea)}</span><a class="dsel-paper" href="${DIVERS.gan.url}" target="_blank" rel="noopener noreferrer" title="${DIVERS.gan.source}">Paper ↗</a></li>
          </ul>
        </article>
        <article class="dsel-card msr-tune">
          <div class="msr-knob"><span>Fold height</span><div class="msr-seg" role="radiogroup" aria-label="Fold height">${HEIGHTS.map((h) => `<button role="radio" aria-checked="${h === height}" data-h="${h}">${h} m</button>`).join("")}</div></div>
          <ul class="dsel-stats msr-stats">${bars()}</ul>
          <p class="msr-verdict ${mav.depth >= SAMPLE_DEPTH ? "" : "warn"}">${verdict}</p>
        </article>
      </div>
      <footer class="dsel-foot">
        <span class="dsel-keys">Enter dive · Space folds the wings · Esc map</span>
        <button class="btn primary big" data-a="dive">Fly the dive</button>
      </footer>`;
    wrap.querySelector(".msr-portrait").append(canvas);
    resize();
    wrap.querySelector('[data-a="exit"]').addEventListener("click", () => onExit?.());
    wrap.querySelector('[data-a="dive"]').addEventListener("click", startDive);
    wrap.querySelectorAll("[data-h]").forEach((b) => b.addEventListener("click", () => { height = +b.dataset.h; renderSetup(); }));
  }

  // ------------------------------------------------ dive
  const world = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(45, 1, 0.05, 2500) };
  world.scene.environment = envTex;
  const env = buildWorld(world.scene);
  const mavM = createAquaMAV(), ganM = createGannet();
  world.scene.add(mavM.group, ganM.group);
  const splashes = [makeSplash(world.scene), makeSplash(world.scene)];
  let splashed = [false, false], acc = 0;
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), ganCamPos = new THREE.Vector3();
  const inset = new THREE.PerspectiveCamera(40, 1.6, 0.05, 2500);
  // one view of the world: full screen (w = 0) or a window, in CSS pixels
  // from the canvas's bottom left; under the surface the air's haze gives
  // way to the sea's
  function renderWorld(cam, x, y, w, h) {
    const under = cam.position.y < 0;
    // (the haze is lighter than the depths below it: the light comes from above)
    world.scene.fog.color.setHex(under ? UNDER_HAZE : 0xb7cfdd);
    world.scene.background.setHex(under ? UNDER_HAZE : 0xb7cfdd);
    env.snell.visible = under;
    if (under) { const r = -cam.position.y * SNELL_TAN; env.snell.position.set(cam.position.x, -0.035, cam.position.z); env.snell.scale.set(r, r, 1); }
    world.scene.fog.near = under ? 1 : 80; world.scene.fog.far = under ? 40 : 900;
    if (!w) { renderer.setScissorTest(false); const sz = renderer.getSize(new THREE.Vector2()); renderer.setViewport(0, 0, sz.x, sz.y); renderer.render(world.scene, cam); return; }
    cam.aspect = w / h; cam.updateProjectionMatrix();
    renderer.setScissorTest(true); renderer.setScissor(x, y, w, h); renderer.setViewport(x, y, w, h);
    renderer.render(world.scene, cam);
    renderer.setScissorTest(false);
  }

  function startDive() {
    phase = "dive";
    run = new PlungeRun(height);
    splashed = [false, false]; acc = 0;
    wrap.classList.add("racing");
    wrap.innerHTML = `
      <div class="msr-stage"></div>
      <div class="msr-hud pld-hud" aria-live="off">
        <div class="msr-clock"><b data-h="dist">${APPROACH.toFixed(0)} m</b><span data-h="sub">to the buoy · ${height} m up · ${AQUAMAV_CRUISE} m/s</span></div>
        <div class="pld-fold" data-h="fold"><kbd>Space</kbd> Fold the wings</div>
        <div class="pld-gauges" aria-label="Depth">
          <div class="pld-gauge you"><span>AquaMAV</span><i><em data-h="mavBar"></em><s style="top:${(SAMPLE_DEPTH / 12) * 100}%"></s></i><b data-h="mavD">0.00 m</b></div>
          <div class="pld-gauge bird"><span>Gannet</span><i><em data-h="ganBar"></em></i><b data-h="ganD">0.0 m</b></div>
        </div>
        <div class="pld-inset"><span>Gannet · ${height} m</span></div>
        <ul class="msr-read">
          <li><span>Height</span><b data-h="alt">${height.toFixed(1)} m</b></li>
          <li><span>Speed</span><b data-h="speed">${AQUAMAV_CRUISE.toFixed(1)} m/s</b></li>
          <li><span>Wings</span><b data-h="wings">open</b></li>
        </ul>
        <div class="msr-keys">Space fold · R restart · Esc setup</div>
      </div>`;
    wrap.querySelector(".msr-stage").append(canvas);
    camPos.set(-2.0, height + 0.45, 1.25); camLook.set(8, height - 1.5, 0);
    ganCamPos.set(APPROACH - 2.6, height + 0.6, GANNET_LANE + 3.2);
    resize();
  }

  const hud = (k) => wrap.querySelector(`[data-h="${k}"]`);
  function fold() {
    if (phase !== "dive" || !run || run.phase !== "cruise") return;
    run.fold();
    const f = hud("fold"); if (f) f.classList.add("done");
  }

  function updateHud(s) {
    const m = s.mav, g = s.gan;
    const dist = APPROACH - m.x;
    if (run.phase === "cruise") { hud("dist").textContent = `${Math.max(0, dist).toFixed(1)} m`; }
    else if (!m.wet) { hud("dist").textContent = `${Math.abs(m.z).toFixed(1)} m`; hud("sub").textContent = "to the water"; }
    else { hud("dist").textContent = `${m.depth.toFixed(2)} m`; hud("sub").textContent = m.stopped ? "the AquaMAV stopped" : "deep"; }
    hud("alt").textContent = `${m.z.toFixed(1)} m`;
    hud("speed").textContent = `${m.v.toFixed(1)} m/s`;
    hud("wings").textContent = run.foldT == null ? "open" : run.t - run.foldT < FOLD_TIME ? "folding" : "folded";
    hud("mavD").textContent = `${m.depth.toFixed(2)} m`;
    hud("ganD").textContent = `${g.depth.toFixed(1)} m`;
    hud("mavBar").style.height = `${Math.min(100, (m.depth / 12) * 100)}%`;
    hud("ganBar").style.height = `${Math.min(100, (g.depth / 12) * 100)}%`;
  }

  function place(model, p, lane, foldF, t) {
    model.group.position.set(p.x, p.z, lane);
    const pitch = Math.atan2(p.vz, Math.max(1e-6, Math.hypot(p.vx, 0) || 1e-6));
    model.group.rotation.set(0, 0, p.v > 0.05 ? pitch : model.group.rotation.z);
    model.setFold(foldF, Math.sin(t * 6) * 0.35);
  }

  function finishDive() {
    const r = run.result();
    lastResult = r;
    if (!r.missed) onResult?.(r, r.starCount);
    renderResults(r);
  }

  // ------------------------------------------------ results
  function ledgerList(d) {
    const L = d.ledger, rows = [["Air drag", L.air], ["Splash (water set moving)", L.slam], ["Water drag", L.water], ["Stored by buoyancy", L.buoyancy]];
    return `<ul class="dsel-stats">${rows.map(([l, v]) => `<li><span class="dsel-l">${l}</span><b>${J(v)}</b><i><em style="width:${Math.max(0.5, (v / L.start) * 100).toFixed(1)}%"></em></i></li>`).join("")}</ul>`;
  }

  function renderResults(r) {
    phase = "results";
    wrap.classList.remove("racing");
    const head = r.missed ? "Missed: fold before the buoy"
      : r.starCount === 3 ? "Sample taken, from the lowest height"
      : r.onTarget && r.sampled ? `Sample taken at ${r.mav.depth.toFixed(2)} m`
      : r.onTarget ? `On target, but only ${r.mav.depth.toFixed(2)} m down`
      : `${Math.abs(r.miss).toFixed(1)} m ${r.miss > 0 ? "past" : "short of"} the buoy`;
    const sub = r.missed ? `The drone flew past at ${AQUAMAV_CRUISE} m/s. Folded at ${height} m it lands ${divesAt(height).mav.air.horizontal.toFixed(1)} m ahead.`
      : `A similar drag area, ${(r.gan.mass / r.mav.mass).toFixed(0)}× the mass: the gannet coasted ${(r.gan.depth / r.mav.depth).toFixed(0)}× deeper.`;
    const rows = heightTable();
    wrap.innerHTML = `
      <header class="dsel-head msr-res-head">
        <div class="dsel-kicker">${kicker}</div>
        <h1 class="${!r.missed && r.starCount === 3 ? "won" : ""}">${head}</h1>
        <p class="msr-power"><b>${sub}</b></p>
        <ul class="msr-stars">${r.stars.map((s) => `<li class="${s.earned ? "got" : ""}"><span>★</span>${s.id === "least" ? `${s.label} (${best} m)` : s.label}</li>`).join("")}</ul>
      </header>
      ${r.missed ? "" : `<div class="msr-res pld-res">
        <article class="dsel-card msr-table">
          <h2>Folded at ${r.height} m</h2>
          <table>
            <thead><tr><th></th><th>Mass</th><th>Drag area</th><th>Hits the water</th><th>Stops at</th><th>Under water</th></tr></thead>
            <tbody>
              <tr class="you"><th>AquaMAV<small>${r.onTarget ? "on target" : `${Math.abs(r.miss).toFixed(1)} m off`}</small></th><td>${Math.round(r.mav.mass * 1000)} g</td><td>${m2(r.mav.dragArea)}</td><td>${r.mav.entrySpeed.toFixed(1)} m/s</td><td class="${r.sampled ? "ok" : ""}">${r.mav.depth.toFixed(2)} m</td><td>${r.mav.waterTime.toFixed(2)} s</td></tr>
              <tr class="bird"><th>Gannet<small>straight down</small></th><td>${r.gan.mass.toFixed(2)} kg</td><td>${m2(r.gan.dragArea)}</td><td>${r.gan.entrySpeed.toFixed(1)} m/s</td><td>${r.gan.depth.toFixed(1)} m</td><td>${r.gan.waterTime.toFixed(1)} s</td></tr>
            </tbody>
          </table>
          <table class="pld-heights">
            <thead><tr><th>Fold height</th>${rows.map((x) => `<th class="${x.h === r.height ? "on" : ""}">${x.h} m</th>`).join("")}</tr></thead>
            <tbody>
              <tr class="you"><th>AquaMAV</th>${rows.map((x) => `<td class="${x.mav >= SAMPLE_DEPTH ? "ok" : ""}">${x.mav.toFixed(2)}</td>`).join("")}</tr>
              <tr class="bird"><th>Gannet</th>${rows.map((x) => `<td>${x.gan.toFixed(1)}</td>`).join("")}</tr>
            </tbody>
          </table>
          <p class="msr-note">Depths in metres. Nine times the height buys the drone ${(rows.at(-1).mav - rows[0].mav).toFixed(2)} m: drag grows with v², so depth grows only with the logarithm of the energy. The gannet's drag area is fitted to the 11 m that gannets reach on momentum alone (Ropert-Coudert et al. 2009); the AquaMAV's is measured (Siddall et al. 2017). Bass Rock, August: sea ${SEA.sea_temp} °C, air ${AIR_TEMP} °C.</p>
        </article>
        <article class="dsel-card msr-ledger">
          <h2>Where the energy went</h2>
          <div class="pld-ledger"><b>AquaMAV · ${J(r.mav.ledger.start)}</b>${ledgerList(r.mav)}<small>Entropy generated ${(r.mav.entropy * 1000).toFixed(0)} mJ/K</small></div>
          <div class="pld-ledger"><b>Gannet · ${J(r.gan.ledger.start)}</b>${ledgerList(r.gan)}<small>Entropy generated ${(r.gan.entropy).toFixed(2)} J/K</small></div>
          <p class="msr-note">The start is m g h + ½ m v². Drag and the splash end as heat in the air and the sea, never recovered: S_gen = Q / T. Buoyancy work is stored and lifts each diver back to the surface.</p>
        </article>
      </div>`}
      <footer class="dsel-foot">
        <button class="btn" data-a="map">Map</button>
        <button class="btn" data-a="height">Change height</button>
        <button class="btn primary big" data-a="again">Dive again</button>
      </footer>`;
    wrap.querySelector('[data-a="map"]').addEventListener("click", () => onExit?.());
    wrap.querySelector('[data-a="height"]').addEventListener("click", () => { run = null; renderSetup(); });
    wrap.querySelector('[data-a="again"]').addEventListener("click", startDive);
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
  const STEP = 1 / 240;
  function frame(now) {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const tt = (now - t0) / 1000;
    if (phase === "setup") {
      const spin = portraitPose?.spin ?? (reduce ? 0.5 : 0.5 + tt * 0.35);
      for (const m of [pMav, pGan]) m.group.rotation.set(0, spin, 0);
      const f = portraitPose?.fold ?? (reduce ? 0.5 : 0.5 - 0.5 * Math.cos(tt * 1.1));   // the wings folding and opening
      pMav.setFold(f); pGan.setFold(f);
      pMav.spin(tt * 40);
      renderer.render(portrait.scene, portrait.camera);
    } else if (phase === "dive" && run) {
      acc += dt;
      while (acc >= STEP && run.phase !== "done" && run.phase !== "missed") { run.step(STEP); acc -= STEP; }
      if (run.phase === "done" || run.phase === "missed") { finishDive(); return; }
      const s = run.state();
      const since = run.foldT == null ? -1 : run.t - run.foldT;
      const fm = since < 0 ? 0 : Math.min(1, since / FOLD_TIME);
      place(mavM, s.mav, 0, fm, tt);
      mavM.spin(run.foldT == null ? tt * 60 : 0);
      // the gannet hangs in the wind over the fish until the fold, then drops
      if (run.foldT == null) { ganM.group.position.set(APPROACH, height, GANNET_LANE); ganM.group.rotation.set(0, 0, 0); ganM.setFold(0, Math.sin(tt * 5) * 0.25); }
      else place(ganM, s.gan, GANNET_LANE, Math.min(1, since / 0.3), tt);
      for (const [k, p, lane, sc] of [[0, s.mav, 0, 0.6], [1, s.gan, GANNET_LANE, 1.2]]) {
        if (!splashed[k] && p.wet) { splashed[k] = true; splashes[k].fire(p.x, lane, sc); }
      }
      for (const sp of splashes) sp.update(dt);
      env.fish.rotation.y = Math.sin(tt * 0.3) * 0.02;
      // the chase camera: behind and beside the drone, looking ahead at the
      // buoy while it cruises, along its path once it falls, at it under water
      const a = new THREE.Vector3(s.mav.x, s.mav.z, 0);
      let want, look;
      if (run.foldT == null) {
        // close behind; aimed between the drone and the buoy, but never so
        // far toward the buoy that the drone leaves the middle of the frame
        want = new THREE.Vector3(a.x - 2.0, a.y + 0.45, 1.25);
        const toD = a.clone().sub(camPos).normalize(), toB = new THREE.Vector3(APPROACH, 0, 0).sub(camPos).normalize();
        const f = Math.min(0.5, CRUISE_AIM / Math.max(1e-6, toD.angleTo(toB)));
        look = camPos.clone().add(toD.lerp(toB, f).normalize().multiplyScalar(10));
      } else if (!s.mav.wet) {
        want = new THREE.Vector3(a.x - 2.4, Math.max(a.y + 1.0, 0.5), 2.2);
        look = new THREE.Vector3(a.x + s.mav.vx * 0.12, a.y + s.mav.vz * 0.12, 0);
      } else {
        // under water, a little below the drone, looking up past it at the buoy
        want = new THREE.Vector3(a.x - 1.6, Math.min(a.y - 0.25, -0.35), 2.0);
        look = new THREE.Vector3(a.x + 0.2, a.y + 0.15, 0);
      }
      camPos.lerp(want, Math.min(1, dt * (s.mav.wet ? 7 : 5)));
      camLook.lerp(look, Math.min(1, dt * 7));
      world.camera.position.copy(camPos); world.camera.lookAt(camLook);
      renderWorld(world.camera, 0, 0, 0, 0);
      // the gannet in its own window (bottom right)
      const box = wrap.querySelector(".pld-inset")?.getBoundingClientRect(), cv = canvas.getBoundingClientRect();
      if (box && box.width > 0) {
        const g = s.gan, gp = new THREE.Vector3(g.x, g.z, GANNET_LANE);
        const gWant = run.foldT == null ? new THREE.Vector3(gp.x - 2.6, gp.y + 0.6, GANNET_LANE + 3.2) : new THREE.Vector3(gp.x - 2.4, gp.y + (g.wet ? 0.6 : 1.6), GANNET_LANE + 3.6);
        ganCamPos.lerp(gWant, Math.min(1, dt * 5));
        inset.position.copy(ganCamPos); inset.lookAt(gp);
        renderWorld(inset, box.left - cv.left, cv.bottom - box.bottom, box.width, box.height);
      }
      updateHud(s);
    }
  }
  raf = requestAnimationFrame(frame);

  const onKey = (e) => {
    if (phase === "setup") {
      if (e.key === "Enter") { e.preventDefault(); startDive(); }
      else if (e.key === "Escape") { e.preventDefault(); onExit?.(); }
    } else if (phase === "dive") {
      if (e.code === "Space") { e.preventDefault(); if (!e.repeat) fold(); }
      else if (e.code === "KeyR") { e.preventDefault(); if (!e.repeat) startDive(); }
      else if (e.key === "Escape") { e.preventDefault(); run = null; renderSetup(); }
    } else if (phase === "results") {
      if (e.key === "Enter") { e.preventDefault(); startDive(); }
      else if (e.key === "Escape") { e.preventDefault(); run = null; renderSetup(); }
    }
  };
  window.addEventListener("keydown", onKey);
  renderSetup();

  return {
    get phase() { return phase; },
    get height() { return height; },
    get run() { return run; },
    get result() { return lastResult; },
    // hold the setup's portrait still (screenshots, tests): wing fold 0..1, turn (rad)
    posePortrait(p) { portraitPose = p; },
    setHeight(h) { if (HEIGHTS.includes(h)) { height = h; if (phase === "setup") renderSetup(); } },
    start: () => startDive(),
    fold,
    // run the dive to its end at once (tests): fold `before` m short of the perfect fold, or never (null)
    finishNow(before = 0) {
      if (phase !== "dive" || !run) return null;
      const foldAt = before == null ? Infinity : APPROACH - divesAt(height).mav.air.horizontal - before;
      while (run.phase === "cruise" && run.x + AQUAMAV_CRUISE * STEP <= foldAt) run.step(STEP);
      if (run.phase === "cruise") run.fold();
      while (run.phase !== "done" && run.phase !== "missed") run.step(STEP);
      finishDive();
      return lastResult;
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", resize);
      for (const g of [pMav.group, pGan.group, mavM.group, ganM.group]) disposeTree(g);
      for (const sp of splashes) sp.dispose();
      env.dispose();
      envTex.dispose(); pmrem.dispose(); renderer.dispose(); renderer.forceContextLoss?.();
      wrap.remove();
    },
  };
}

function disposeTree(g) {
  g.traverse((o) => { o.geometry?.dispose?.(); const m = o.material; if (m) for (const x of Array.isArray(m) ? m : [m]) x.dispose?.(); });
}
