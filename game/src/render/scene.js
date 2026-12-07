// ============================================================
// Three.js world: sky, light, city, pads, gates, airflow particles,
// chase camera and the picture-in-picture x-ray camera.
// ============================================================

import { REFITS, withDrive } from "../physics/aquatic.js";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createDrone } from "./droneModel.js";
import { buildEnvironment, glassTexture, glowTexture } from "./environment.js";
import { GameFx } from "./fx.js";
import { createUnderwater } from "./underwater.js";
import { tempToCss } from "./thermalColor.js";
import { RING_RADIUS, PAD_RADIUS } from "../sim/world.js";
import { diveMarker, createDiver, updateDiver, shaftBeam, ringBubbles } from "./divePieces.js";
import { polylineDist3 } from "../sim/sea.js";
import { pointOnLine, lineLength } from "../sim/session.js";

const OPTION_COLORS = [0x5fd3f3, 0xf2c14e, 0xb59cff]; // A, B, C
const _toCam = new THREE.Vector3(), _q = new THREE.Quaternion();
const INSET_BG = new THREE.Color(0x101c2a);

function canvasTexture(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Window layouts, one per facade style (both 128 px = one texture tile):
//  0 "office": wide windows in bands, 4 bays x 4 floors (13 m x 14.4 m)
//  1 "punched": narrow windows with sills and pilasters, as on brick
//    and stone mid-rises, 4 bays x 2 floors (12 m x 7.2 m)
// Floors are 3.6 m, so a 36 m building has ten storeys of windows.
const WINDOWS = [
  { cols: [[8, 18], [38, 18], [68, 18], [98, 18]], rows: [[10, 16], [42, 16], [74, 16], [106, 16]], tile: [13, 14.4] },
  { cols: [[10, 12], [42, 12], [74, 12], [106, 12]], rows: [[14, 34], [78, 34]], tile: [12, 7.2] },
];
// Window grid on a white wall (tinted per building by vertex colour).
// The texture's (0,0) corner is plain wall: roofs sample it.
function facadeTexture(windowColor, style = 0) {
  const L = WINDOWS[style];
  const t = canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
    if (style === 1) {
      // pilasters and a string course between floors
      g.fillStyle = "rgba(0,0,0,0.07)";
      for (let x = 0; x < w; x += 32) g.fillRect(x + 28, 0, 3, h);
      for (const [y] of L.rows) g.fillRect(0, y + 26, w, 3);
    }
    for (const [y, rh] of L.rows) for (const [x, cw] of L.cols) {
      g.fillStyle = windowColor; g.fillRect(x, y, cw, rh);
      g.fillStyle = "rgba(255,255,255,0.18)"; g.fillRect(x, y, cw, 2);        // lintel highlight
      if (style === 1) { g.fillStyle = "rgba(0,0,0,0.16)"; g.fillRect(x - 2, y + rh, cw + 4, 3); } // sill
    }
    g.fillStyle = "rgba(0,0,0,0.06)"; g.fillRect(0, 0, w, 4);
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, 6, 6);                               // roof sample corner
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Night: some windows lit (emissive map), deterministic pattern, the
// same layout as the facade style. A 2 x 2 tile so it repeats less often.
function litWindowTexture(style = 0) {
  let seed = 7 + style;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const L = WINDOWS[style];
  const t = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = "#000000"; g.fillRect(0, 0, w, h);
    for (const oy of [0, 128]) for (const ox of [0, 128]) for (const [y, rh] of L.rows) for (const [x, cw] of L.cols) {
      const r = rnd();
      if (r < 0.42) { g.fillStyle = r < 0.08 ? "#9fd0ff" : r < 0.3 ? "#ffcf7a" : "#ffb45a"; g.fillRect(ox + x, oy + y, cw, rh); }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Ground-floor shopfronts: eight shops side by side (each 9 m wide, the
// full 4.6 m storey), each with its own sign colour, glazing and door.
// Map and night glow share one layout. A building picks its first shop
// by an offset, so neighbours differ.
const SHOP_SIGNS = ["#c8402e", "#2f6f9e", "#e0a530", "#2e7d5b", "#7b3f8f", "#d9692b", "#1f3a5f", "#b8323f"];
function shopTexture(lit) {
  const t = canvasTexture(1024, 64, (g, w, h) => {
    for (let i = 0; i < 8; i++) {
      const x0 = i * 128;
      // wall
      g.fillStyle = lit ? "#000000" : "#d9d3c7"; g.fillRect(x0, 0, 128, h);
      // sign band
      g.fillStyle = SHOP_SIGNS[i]; g.fillRect(x0 + 4, 3, 120, 12);
      g.fillStyle = lit ? "rgba(255,240,210,0.95)" : "rgba(255,255,255,0.85)";
      for (let k = 0; k < 5 + (i % 3); k++) g.fillRect(x0 + 18 + k * 13, 7, 8, 4);  // lettering
      // glazing with mullions, and a door
      g.fillStyle = lit ? (i % 3 === 0 ? "#ffd9a0" : "#ffc978") : "#33424f"; g.fillRect(x0 + 6, 20, 116, 40);
      g.fillStyle = lit ? "#000000" : "#5b5f63";
      for (let k = 1; k < 4; k++) g.fillRect(x0 + 6 + k * 29, 20, 2, 40);
      g.fillStyle = lit ? "#3a2a18" : "#24282c"; g.fillRect(x0 + 50, 26, 22, 34);
      if (!lit) { g.fillStyle = "rgba(255,255,255,0.12)"; g.fillRect(x0 + 6, 20, 116, 4); }
    }
  });
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

// A box with side UVs running around the perimeter (u in metres / `perU`,
// shifted by `u0`) and v from 0 to 1; top and bottom sample `capUV`.
function bandBox(x, y, z, w, h, d, perU, u0, capUV) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv, nrm = geo.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i));
    if (ny > 0.5) { uv.setXY(i, capUV[0], capUV[1]); continue; }
    uv.setXY(i, u0 + (uv.getX(i) * (nx > 0.5 ? d : w)) / perU, uv.getY(i));
  }
  geo.translate(x, y + h / 2, z);
  return geo;
}

function groundTexture(theme) {
  const t = canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = theme.ground; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4200; i++) {
      const k = Math.random() < 0.5 ? 0 : 255;
      g.fillStyle = `rgba(${k},${k},${k},${0.02 + Math.random() * 0.05})`;
      const sz = 1 + Math.random() * 4;
      g.fillRect(Math.random() * w, Math.random() * h, sz, sz);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function rockTexture() {
  const t = canvasTexture(64, 256, (g, w, h) => {
    for (let y = 0; y < h; y += 4) {
      const v = 0.78 + 0.22 * Math.sin(y * 0.21) * Math.sin(y * 0.047 + 1.3);
      g.fillStyle = `rgb(${Math.round(196 * v)},${Math.round(128 * v)},${Math.round(92 * v)})`;
      g.fillRect(0, y, w, 4);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Free everything a removed object owns on the GPU.
const TEXTURE_SLOTS = ["map", "emissiveMap", "alphaMap", "normalMap", "roughnessMap", "metalnessMap", "aoMap"];
function disposeTree(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      for (const k of TEXTURE_SLOTS) m[k]?.dispose();
      m.dispose();
    }
  });
}

// A box whose side UVs repeat every `tile` metres (so windows or rock
// strata keep their real size) and that carries one vertex colour.
function tiledBox(b, tileW, tileH, color) {
  const geo = new THREE.BoxGeometry(b.w, b.h, b.d);
  const uv = geo.attributes.uv, nrm = geo.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i));
    const sx = ny > 0.5 ? 0 : (nx > 0.5 ? b.d : b.w) / tileW;
    const sy = ny > 0.5 ? 0 : b.h / tileH;
    uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy);
  }
  const c = new THREE.Color(color);
  const col = new Float32Array(uv.count * 3);
  for (let i = 0; i < uv.count; i++) { col[3 * i] = c.r; col[3 * i + 1] = c.g; col[3 * i + 2] = c.b; }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.translate(b.x, b.h / 2, b.z);
  return geo;
}

// Pictogram pads for delivery stops.
function stopPadTexture(kind) {
  return canvasTexture(512, 512, (g, w) => {
    const c = w / 2;
    g.fillStyle = "#33373d"; g.beginPath(); g.arc(c, c, c - 4, 0, Math.PI * 2); g.fill();
    g.strokeStyle = kind === "restaurant" || kind === "pickup" ? "#f2c14e" : "#7fdc9a"; g.lineWidth = 22;
    g.beginPath(); g.arc(c, c, c - 30, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "#e8e8e2"; g.strokeStyle = "#e8e8e2"; g.lineCap = "round";
    if (kind === "restaurant") {
      // fork and knife
      g.lineWidth = 18;
      g.beginPath(); g.moveTo(c - 50, c - 110); g.lineTo(c - 50, c + 120); g.stroke();
      for (const dx of [-80, -50, -20]) { g.lineWidth = 10; g.beginPath(); g.moveTo(c + dx, c - 120); g.lineTo(c + dx, c - 40); g.stroke(); }
      g.beginPath(); g.moveTo(c + 60, c + 120); g.lineTo(c + 60, c - 120); g.quadraticCurveTo(c + 120, c - 60, c + 60, c); g.fill();
      g.lineWidth = 18; g.beginPath(); g.moveTo(c + 60, c - 120); g.lineTo(c + 60, c + 120); g.stroke();
    } else if (kind === "pickup") {
      // a parcel: a box seen from above, taped across, with an up arrow (the winch)
      g.fillRect(c - 105, c - 70, 210, 170);
      g.fillStyle = "#c9a35a"; g.fillRect(c - 105, c - 70, 210, 26);
      g.fillStyle = "#33373d"; g.fillRect(c - 14, c - 70, 28, 170);
      g.fillStyle = "#e8e8e2"; g.beginPath(); g.moveTo(c, c - 150); g.lineTo(c + 50, c - 95); g.lineTo(c - 50, c - 95); g.closePath(); g.fill();
    } else {
      // house
      g.beginPath(); g.moveTo(c, c - 120); g.lineTo(c + 120, c - 10); g.lineTo(c + 85, c - 10); g.lineTo(c + 85, c + 110);
      g.lineTo(c - 85, c + 110); g.lineTo(c - 85, c - 10); g.lineTo(c - 120, c - 10); g.closePath(); g.fill();
      g.fillStyle = "#33373d"; g.fillRect(c - 25, c + 30, 50, 80);
    }
  });
}

// screen = true: constant on-screen size (scale = fraction of screen height)
function labelSprite(text, { color = "#ffffff", bg = "rgba(16,22,32,0.78)", size = 64, scale = 1, screen = false } = {}) {
  const pad = 18;
  const measure = document.createElement("canvas").getContext("2d");
  measure.font = `600 ${size}px "Plex Cond", sans-serif`;
  const w = Math.ceil(measure.measureText(text).width) + pad * 2;
  const h = size + pad * 1.4;
  const tex = canvasTexture(w, h, (g) => {
    g.fillStyle = bg;
    const r = h / 2.6;
    g.beginPath(); g.roundRect(0, 0, w, h, r); g.fill();
    g.font = `600 ${size}px "Plex Cond", sans-serif`;
    g.fillStyle = color; g.textBaseline = "middle"; g.textAlign = "center";
    g.fillText(text, w / 2, h / 2 + 2);
  });
  const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, sizeAttenuation: !screen });
  const s = new THREE.Sprite(mat);
  s.scale.set((w / h) * scale, scale, 1);
  s.renderOrder = 10;
  return s;
}

// A rival's name tag: "Blaze  42 m" on its colour, constant size on
// screen, drawn over buildings so a rival can be found behind a corner.
// setDistance redraws it only when the shown distance changes.
function rivalTag(name, color) {
  const size = 54, pad = 18, h = Math.round(size + pad * 1.4);
  const font = (w) => `${w} ${size}px "Plex Cond", sans-serif`;
  const g0 = document.createElement("canvas").getContext("2d");
  g0.font = font(700); const nameW = g0.measureText(name).width;
  g0.font = font(500); const distW = g0.measureText("888 m").width;
  const w = Math.ceil(nameW + distW + size * 0.5 + pad * 2);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d");
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const bg = `#${color.toString(16).padStart(6, "0")}`;
  const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, sizeAttenuation: false });
  const s = new THREE.Sprite(mat);
  const scale = 0.032;
  s.scale.set((w / h) * scale, scale, 1);
  s.renderOrder = 10;
  s.center.set(0.5, 0);   // anchored at its foot, just above the drone
  let shown = null;
  s.setDistance = (d) => {
    const txt = d === null ? "" : d < 100 ? `${Math.round(d)} m` : `${Math.round(d / 10) * 10} m`;
    if (txt === shown) return;
    shown = txt;
    g.clearRect(0, 0, w, h);
    g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, w, h, h / 2.6); g.fill();
    const x0 = pad + nameW + size * 0.25;
    if (txt) { g.fillStyle = "rgba(8,16,28,0.38)"; g.beginPath(); g.roundRect(x0, 6, w - x0 - 6, h - 12, (h - 12) / 2.6); g.fill(); }
    g.textBaseline = "middle"; g.fillStyle = "#ffffff";
    g.font = font(700); g.textAlign = txt ? "left" : "center"; g.fillText(name, txt ? pad : w / 2, h / 2 + 2);
    if (txt) { g.font = font(500); g.textAlign = "center"; g.fillText(txt, (x0 + w - 6) / 2, h / 2 + 2); }
    tex.needsUpdate = true;
  };
  s.setDistance(null);
  return s;
}

function padTexture(letter, ring) {
  return canvasTexture(1024, 1024, (g, w) => {
    g.fillStyle = "#3a3f45"; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 4, 0, Math.PI * 2); g.fill();
    g.strokeStyle = ring; g.lineWidth = 40; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 50, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "#e8e8e2"; g.font = "700 420px 'Plex Cond', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(letter, w / 2, w / 2 + 20);
  });
}

// The chase camera keeps this far (m) above or below a sea's surface
// (see GameScene.waterSide): more than its near plane's reach (0.25 m out,
// corners about 0.38 m away at 62 degrees).
export const WATERLINE_BAND = 0.5;
// the follow camera's clearance probes (armFree): the point and four round it, ARM_PAD out
// (one constant list, not five new arrays per probe step: it runs hundreds of times a frame)
const ARM_PAD = 0.3, ARM_PROBES = [0, 0, ARM_PAD, 0, -ARM_PAD, 0, 0, ARM_PAD, 0, -ARM_PAD];

export class GameScene {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.25, 4000); // near 0.25: depth precision for ground layers
    this.insetCamera = new THREE.PerspectiveCamera(40, 1.4, 0.02, 50);
    this.cameraMode = 0; // 0 chase, 1 close, 2 high
    this.camPos = new THREE.Vector3(0, 5, 10);
    this.camLook = new THREE.Vector3();
    this.insetOrbit = 0;
    this.drones = new Map();
    this.gateMeshes = [];
    this.clockTime = 0;

    this.hemi = new THREE.HemisphereLight(0xdfe9f5, 0x6b6250, 1.1);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -40; sc.right = 40; sc.top = 40; sc.bottom = -40; sc.near = 1; sc.far = 400;
    this.sun.shadow.bias = -0.0004;
    this.scene.add(this.sun, this.sun.target);
    this.size = { w: 1, h: 1 };
    this.setupRendering();
  }

  // One rendering setup for every computer: real shadows, up to 1.5x pixel
  // ratio, no bloom. Bloom was tried (an old High setting): by day it
  // washed the sky to white and hazed the whole scene, and a side-by-side
  // render of the same frame looked better without it. Only the picture is
  // set here, never the simulation.
  setupRendering() {
    this.quality = "high";   // environment detail level (cars, clouds)
    const r = this.renderer;
    r.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
    r.shadowMap.enabled = true;
    this.sun.castShadow = true;
    this.resize(this.size.w, this.size.h);
  }

  // Build the static world for a session. refit: the player's waterproof
  // refit kit on the water level (a REFITS name, src/sim/refit.js), else
  // null; drive: its water drive ("geared": the gearbox units, R5b;
  // "coaxial": the Naviator's lower rotors, R9).
  load(session, { refit = null, drive = null } = {}) {
    if (refit && (drive === "geared" || drive === "coaxial")) refit = withDrive(REFITS[refit], drive);
    // a new world starts without x-ray (its veil and tags would otherwise linger)
    this.xrayVeil?.classList.remove("on");
    this.xrayLines?.classList.remove("on");
    for (const t of Object.values(this.xrayTags ?? {})) { t.classList.remove("on"); t.placed = false; }
    this.env?.dispose(); this.env = null; this.boats = [];
    this.scene.environment = null;
    // clear previous world and free its GPU memory (geometry, materials,
    // textures), so loading map after map never accumulates memory
    for (const obj of [...this.scene.children]) {
      if (obj === this.hemi || obj === this.sun || obj === this.sun.target) continue;
      this.scene.remove(obj);
      disposeTree(obj);
    }
    this.drones.clear();
    this.gateMeshes = [];
    this.session = session;
    this.lerpState = null;   // render interpolation restarts with the new world
    this.trail = [];         // the player's path, for the city reveal (render/reveal.js)

    const theme = session.map.theme;
    this.theme = theme;
    this.hemi.color.set(theme.hemiSky); this.hemi.groundColor.set(theme.hemiGround); this.hemi.intensity = theme.hemiIntensity;
    this.renderer.toneMappingExposure = theme.exposure;

    // Sky and haze: the map's sky, warmed by the mission's air temperature
    const hot = theme.night ? 0 : Math.min(1, Math.max(0, (session.ambient - 25) / 15));
    const skyTop = new THREE.Color(theme.skyTop).lerp(new THREE.Color(0x9ab3c9), hot * 0.6);
    const skyLow = new THREE.Color(theme.skyLow).lerp(new THREE.Color(0xf1dcb7), hot * 0.6);
    this.scene.background = skyLow.clone();
    this.scene.fog = new THREE.Fog(skyLow.clone(), theme.night ? 180 : 250, theme.fogFar - hot * 400);
    const skyGeo = new THREE.SphereGeometry(3000, 32, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: skyTop }, low: { value: skyLow } },
      vertexShader: "varying vec3 vP; void main(){ vP = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vP,1.); }",
      // The gradient goes by the view direction (the dome follows the camera;
      // measured from the world origin, a high camera saw the sky's blue
      // below the horizon). At the horizon it fades into the haze: the fog
      // reaches the screen as `low` in the output colour space (three.js
      // converts the fog colour), while this gradient is written as it is,
      // darker; without the fade the hazy ground and the far city ended in
      // a hard line under a darker sky.
      fragmentShader: "uniform vec3 top; uniform vec3 low; varying vec3 vP; void main(){ float h = clamp(normalize(vP - cameraPosition).y*2.2,0.,1.); vec3 haze = linearToOutputTexel(vec4(low, 1.)).rgb; gl_FragColor = vec4(mix(haze, mix(low, top, h), smoothstep(0., 0.35, h)),1.); }",
    });
    this.sky = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.sky);
    this.sun.color.set(new THREE.Color(theme.sun).lerp(new THREE.Color(0xffd59a), hot * 0.5));
    this.sun.intensity = theme.sunIntensity;
    this.stars = null;
    if (theme.night) {
      let seed = 11;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const n = 900, pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2, e = 0.08 + Math.asin(rnd()) * 0.95;
        pos[3 * i] = Math.cos(a) * Math.cos(e) * 2800; pos[3 * i + 1] = Math.sin(e) * 2800; pos[3 * i + 2] = Math.sin(a) * Math.cos(e) * 2800;
      }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xdfe6ff, size: 2.2, sizeAttenuation: false, fog: false, depthWrite: false }));
      this.stars.frustumCulled = false;
      this.scene.add(this.stars);
    }

    // Ground
    // 16 km across: its edge stays beyond the camera's far plane (4 km) and
    // deep in the haze even from the city reveal's high shot (a 6 km plane
    // showed a hard edge across the horizon from there)
    const groundTex = groundTexture(theme);
    groundTex.repeat.set(16000 / 40, 16000 / 40);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000), new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    if (session.world.sea) disposeTree(ground); else this.scene.add(ground);   // a sea map draws its own ground (render/underwater.js)

    // Harbor water
    const water = session.world.water;
    if (water) {
      const quay = new THREE.Mesh(new THREE.BoxGeometry(6, 1.2, 6000), new THREE.MeshStandardMaterial({ color: 0x55575c, roughness: 0.9 }));
      quay.position.set(water.xMin + 3, 0.6, -1000);
      this.scene.add(quay);
      this.addBoats(water);
    }

    // City blocks: merged meshes (one draw call per facade style) with
    // per-building colour. Tall towers are glass; the rest have punched
    // windows or office bands, picked per building so neighbours differ.
    const glassMinH = session.map.env?.glassMinH ?? Infinity;
    // a map that draws its own city blocks (env.ownBlocks: San Francisco's
    // bay-windowed flats and Art Deco towers, in its decorate) gets none here
    const allBlocks = session.map.env?.ownBlocks ? [] : session.world.buildings.filter((b) => b.kind === "block");
    const glass = allBlocks.filter((b) => b.h >= glassMinH);
    const pick = (b) => Math.abs(Math.round(b.x * 3.1 + b.z * 1.7)) % 97;   // stable per building
    if (glass.length) {
      const tints = [0xdfe9f2, 0xc9d8e6, 0xe8eef2, 0xbfd0dc];
      const geo = mergeGeometries(glass.map((b, i) => tiledBox(b, 12, 16, tints[i % tints.length])));
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: glassTexture(), roughness: 0.12, metalness: 0.75 }));
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
    const nCol = theme.buildings.length;
    for (const style of [0, 1]) {
      const punched = session.map.env?.punched ?? 0.6;   // share of brick / stone facades
      const list = allBlocks.filter((b) => b.h < glassMinH && ((pick(b) % 20) / 20 < punched ? 1 : 0) === style);
      if (!list.length) continue;
      const [tw, th] = WINDOWS[style].tile;
      const geo = mergeGeometries(list.map((b) => tiledBox(b, tw, th, theme.buildings[pick(b) % nCol])));
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: facadeTexture(theme.windowColor, style), roughness: 0.85 });
      if (theme.litWindows) { mat.emissiveMap = litWindowTexture(style); mat.emissiveMap.repeat.set(0.5, 0.5); mat.emissive = new THREE.Color(0xffffff); mat.emissiveIntensity = theme.litIntensity ?? 1.15; }
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
    // Roof parapets: a darker rim on every block, so rooflines read
    if (allBlocks.length) {
      const c = new THREE.Color();
      const geo = mergeGeometries(allBlocks.map((b) => {
        const g = new THREE.BoxGeometry(b.w + 0.5, 0.9, b.d + 0.5); g.translate(b.x, b.h + 0.45, b.z);
        c.set(b.h >= glassMinH ? 0x6d7781 : theme.buildings[pick(b) % nCol]).multiplyScalar(0.72);
        const col = new Float32Array(g.attributes.position.count * 3);
        for (let i = 0; i < col.length; i += 3) { col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b; }
        g.setAttribute("color", new THREE.BufferAttribute(col, 3));
        return g;
      }));
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
    // Shopfronts on the ground floor: glazing, doors and coloured signs,
    // lit after dark (the shops stay open)
    const shops = allBlocks.filter((b) => b.h >= 9 && b.w >= 8 && b.d >= 8);
    if (shops.length) {
      const geo = mergeGeometries(shops.map((b) => bandBox(b.x, 0, b.z, b.w + 0.3, 4.6, b.d + 0.3, 72, (pick(b) % 8) / 8, [0.002, 0.5])));
      const lit = theme.night || theme.litWindows;
      const mat = new THREE.MeshStandardMaterial({ map: shopTexture(false), roughness: 0.6, metalness: 0.1 });
      if (lit) { mat.emissiveMap = shopTexture(true); mat.emissive = new THREE.Color(0xffffff); mat.emissiveIntensity = theme.night ? 0.9 : 0.35; }
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
    const rocks = session.world.buildings.filter((b) => b.kind === "rock");
    if (rocks.length) {
      const geo = mergeGeometries(rocks.map((b, i) => tiledBox(b, 60, 60, [0xd9b48f, 0xc99e78, 0xe0bf9a][i % 3])));
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: rockTexture(), roughness: 1 }));
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }

    // Landmarks: hospital and delivery stops
    const facade = facadeTexture(theme.windowColor);
    for (const b of session.world.buildings) {
      if (b.kind === "hospital") {
        const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: facade, roughness: 0.85 });
        if (theme.litWindows) { mat.emissiveMap = litWindowTexture(); mat.emissiveMap.repeat.set(0.5, 0.5); mat.emissive = new THREE.Color(0xffffff); mat.emissiveIntensity = 1.3; }
        const mesh = new THREE.Mesh(tiledBox(b, 13, 14.4, 0xf2f2ee), mat);
        mesh.castShadow = true; mesh.receiveShadow = true;
        this.scene.add(mesh);
        const crossMat = new THREE.MeshBasicMaterial({ color: 0xd8342c });
        for (const [w, h] of [[10, 3], [3, 10]]) {
          const c = new THREE.Mesh(new THREE.PlaneGeometry(w, h), crossMat);
          c.position.set(b.x, b.h - 7, b.z + b.d / 2 + 0.05);
          this.scene.add(c);
        }
      }
    }
    this.stopMeshes = new Map();
    this.diverModel = null;
    for (const st of session.world.stops) this.addStop(st, theme);

    // Roads, traffic, lights, parks, rooftops, sky, map set pieces
    this.env = buildEnvironment(this.scene, session.world, session.map, { renderer: this.renderer, sky: this.sky, sun: this.sun, ambient: session.ambient, quality: this.quality });
    // a map with a sea: its water, seabed and the underwater look (render/underwater.js)
    this.underwater?.dispose();
    this.underwater = session.world.sea ? createUnderwater({ scene: this.scene, renderer: this.renderer, camera: this.camera, world: session.world, map: session.map, sky: this.sky, sun: this.sun, hemi: this.hemi }) : null;

    // Pads: depot (D) and hospital roof (H)
    const start = session.world.start;
    const depot = new THREE.Mesh(new THREE.CircleGeometry(PAD_RADIUS, 48), new THREE.MeshStandardMaterial({ map: padTexture("D", "#5fd3f3") }));
    depot.rotation.x = -Math.PI / 2; depot.position.set(start.x, session.world.floorAt(start.x, start.z) + 0.11, start.z); // above roads and plazas
    this.scene.add(depot);
    const f = session.world.finish;
    // (a hub finish has no H pad, unless it lands on a helideck)
    if (!session.world.hub || f.helipad) {
      const helipad = new THREE.Mesh(new THREE.CircleGeometry(PAD_RADIUS, 48), new THREE.MeshStandardMaterial({ map: padTexture("H", "#f2c14e"), emissive: 0x222222 }));
      helipad.rotation.x = -Math.PI / 2; helipad.position.set(f.x, f.roof + 0.03, f.z);
      this.scene.add(helipad);
    }
    this.finishBeacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.4, 60, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xf2c14e, transparent: true, opacity: 0.35, depthWrite: false }),
    );
    this.finishBeacon.position.set(f.x, f.roof + 30, f.z);
    this.scene.add(this.finishBeacon);

    // Gates (none in the Test Lab: free flight has no course)
    for (const gate of session.mission.free ? [] : session.world.gates) {
      const meshes = [];
      for (const ring of gate.rings) {
        const color = ring.label ? OPTION_COLORS[ring.option] : 0xffffff;
        const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25, roughness: 0.4, transparent: true, opacity: 0.9 });
        const torus = new THREE.Mesh(new THREE.TorusGeometry(RING_RADIUS, 0.32, 12, 56), mat);
        torus.position.set(ring.x, ring.y, ring.z);
        torus.rotation.y = Math.atan2(gate.normal.x, gate.normal.z);
        this.scene.add(torus);
        let label = null;
        if (ring.label) {
          // Letter just below the ring, constant size on screen: stays in
          // open view on the approach (above the ring it hides behind the HUD)
          label = labelSprite(ring.label, { color: "#10151d", bg: `#${color.toString(16).padStart(6, "0")}`, size: 90, scale: 0.05, screen: true });
          label.position.set(ring.x, ring.y - RING_RADIUS - 1.6, ring.z);
          this.scene.add(label);
        }
        // pole to the ground so gates read as placed in the city
        // (under the sea a ring floats free: a stream of bubbles marks it instead)
        const sunk = !!session.world.sea && ring.y + RING_RADIUS < session.world.sea.level;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, Math.max(0.01, ring.y - RING_RADIUS), 6), new THREE.MeshStandardMaterial({ color: 0x5b6470 }));
        pole.position.set(ring.x, (ring.y - RING_RADIUS) / 2, ring.z);
        if (!sunk) this.scene.add(pole);
        meshes.push({ torus, mat, label, pole });
      }
      if (session.world.sea && gate.rings.every((r) => r.y + RING_RADIUS < session.world.sea.level)) {
        meshes.bubbles = ringBubbles(gate.rings, session.world.sea.level, RING_RADIUS);
        this.scene.add(meshes.bubbles.points);
      }
      this.gateMeshes.push(meshes);
    }

    // Drones
    for (const racer of session.racers) {
      const skin = racer.isPlayer ? this.skin : null;
      const model = createDrone({ color: skin?.color ?? racer.color, accent: skin?.accent, params: racer.drone.P, pod: session.mission.delivery ? "food" : "parcel", rival: racer.isPlayer ? null : { night: !!theme.night }, refit: racer.isPlayer ? refit : null });
      this.scene.add(model.group);
      let tag = null;
      if (!racer.isPlayer) {
        tag = rivalTag(racer.drone.name, racer.color);
        this.scene.add(tag);
      }
      this.drones.set(racer, { model, tag });
    }
    this.player = this.drones.get(session.playerRacer).model;
    this.fx = new GameFx(this.scene, session, this.gateMeshes);

    this.buildParticles();
    // Every material's shaders compiled (and linked: getUniforms waits for
    // the driver) now, while the level loads, not on the intro's first frame
    // (a 0.1-0.2 s freeze as the flyover starts). The water level's
    // underwater look also compiles its own fog variants (render/underwater.js precompile).
    this.camUnder = false;
    if (this.underwater) this.underwater.precompile();
    else {
      this.renderer.compile(this.scene, this.camera);
      for (const p of this.renderer.info.programs) p.getUniforms();
    }
  }

  // A restaurant or home: building, roof pad with pictogram, name sign,
  // and the winch-zone beacon shown while it is the current stop.
  addStop(st, theme) {
    // the water level's places: a buoy ring to dive at, the lost diver, the shaft's light
    if (st.kind === "dive" || st.kind === "diver" || st.kind === "shaft") return this.addDiveStop(st);
    const zone = this.session.mission.delivery?.zone ?? { radius: 5, maxHeight: 14 };
    const R = st.radius ?? zone.radius;
    // pickups glow gold, drop-offs green, on every level
    const pickup = st.kind === "restaurant" || st.kind === "pickup";
    // only a stop with a building of its own (Dinner Rush's restaurants and
    // homes) gets one: the others stand on a landmark, the ground or the finish
    const b = this.session.world.buildings.find((x) => x.stopId === st.id);
    const color = st.kind === "restaurant" ? 0xb4583c : 0xd8c9ad;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: facadeTexture(theme.windowColor, 1), roughness: 0.85 });
    if (theme.litWindows) { mat.emissiveMap = litWindowTexture(1); mat.emissiveMap.repeat.set(0.5, 0.5); mat.emissive = new THREE.Color(0xffffff); mat.emissiveIntensity = 1.4; }
    if (b) {
      const mesh = new THREE.Mesh(tiledBox(b, 12, 7.2, color), mat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
    if (b && st.kind === "restaurant") {
      // striped awning along the street side
      const awnTex = canvasTexture(128, 16, (g, w, h) => { for (let x = 0; x < w; x += 16) { g.fillStyle = (x / 16) % 2 ? "#f4efe4" : "#c8402e"; g.fillRect(x, 0, 16, h); } });
      awnTex.wrapS = THREE.RepeatWrapping; awnTex.repeat.set(3, 1);
      const awn = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.8, 0.3, 2.6), new THREE.MeshStandardMaterial({ map: awnTex, emissive: theme.night ? 0x331108 : 0x000000 }));
      awn.position.set(b.x, 4.2, b.z + b.d / 2 + 1.3);
      awn.rotation.x = 0.28;
      this.scene.add(awn);
    }
    // (a stop at the finish keeps the finish's own H or D pad under its zone)
    if (st.at !== "finish") {
      const pad = new THREE.Mesh(new THREE.CircleGeometry(R, 48), new THREE.MeshStandardMaterial({ map: stopPadTexture(st.kind), emissive: theme.night ? 0x2a2a2a : 0x111111 }));
      pad.rotation.x = -Math.PI / 2; pad.position.set(st.x, st.roof + (st.roof > 0 ? 0.03 : 0.13), st.z);   // on the ground: above roads and plazas
      this.scene.add(pad);
    }
    const sign = labelSprite(st.name, { color: "#10151d", bg: pickup ? "#f2c14e" : "#7fdc9a", size: 60, scale: 0.03, screen: true });
    sign.position.set(st.x, st.roof + zone.maxHeight + 3, st.z);
    this.scene.add(sign);
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(R, R, zone.maxHeight, 40, 1, true),
      // Outer faces only: invisible from inside, so the camera can sit in it
      new THREE.MeshBasicMaterial({ color: pickup ? 0xf2c14e : 0x7fdc9a, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.FrontSide }),
    );
    beacon.position.set(st.x, st.roof + zone.maxHeight / 2, st.z);
    this.scene.add(beacon);
    this.stopMeshes.set(st.id, { beacon, sign });
  }

  addDiveStop(st) {
    const sign = labelSprite(st.name, { color: "#10151d", bg: st.kind === "diver" ? "#f2c14e" : "#7fdc9a", size: 60, scale: 0.03, screen: true });
    let beacon;
    if (st.kind === "dive") {
      beacon = diveMarker(st);
      sign.position.set(st.x, 9, st.z);
    } else if (st.kind === "diver") {
      this.diverModel = createDiver();
      this.diverModel.group.position.set(st.x, st.roof, st.z);   // in the chamber until the session moves them
      this.scene.add(this.diverModel.group, this.diverModel.bubbles.points);
      beacon = new THREE.Group();
      sign.position.set(st.x, st.roof + 4, st.z);
    } else {
      beacon = shaftBeam(st, this.session.world.sea.level - 1);
      sign.position.set(st.x, st.roof + 3, st.z);
    }
    this.scene.add(beacon, sign);
    const diver = st.kind === "diver";
    // the diver's sign follows the diver; every sign shows only while its job is the objective
    this.stopMeshes.set(st.id, {
      beacon, sign, dive: true,
      update: (t, s) => {
        const task = s.currentTask, active = !!task && task.stop.id === st.id;
        if (diver && s.diver) sign.position.set(s.diver.pos.x, s.diver.pos.y + 2.4, s.diver.pos.z);
        // (a screen-size label shows through rock: only when it is near)
        const c = this.camera.position;
        sign.visible = active && (st.kind === "dive" || Math.hypot(sign.position.x - c.x, sign.position.y - c.y, sign.position.z - c.z) < 40);
        if (st.kind === "dive") { beacon.visible = active; beacon.userData.ring.material.emissiveIntensity = 0.3 + 0.25 * Math.sin(t * 4); }
        if (st.kind === "shaft") beacon.visible = active || (s.diver?.safe && !s.player.finished && s.player.mode === "water");
      },
    });
  }

  addBoats(water) {
    this.boats ??= [];
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x2b3440, roughness: 0.6 });
    const cabinMat = new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.7, emissive: this.theme.night ? 0x332810 : 0x000000 });
    const spots = [[60, -120, 0.3], [140, -380, -0.2], [90, -640, 0.1], [200, -820, 0.5], [50, -1020, -0.4], [160, -1250, 0.2]];
    for (const [dx, z, rot] of spots) {
      const g = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(4, 1.4, 12), hullMat); hull.position.y = 0.5; g.add(hull);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(3, 2, 4), cabinMat); cabin.position.set(0, 2.2, 1.5); g.add(cabin);
      g.position.set(water.xMin + dx, 0, z); g.rotation.y = rot;
      g.userData.phase = dx * 0.1 + z * 0.01;
      this.scene.add(g); this.boats.push(g);
    }
  }

  // Paint for the player's drone (menu preview and next flight).
  setSkin(skin) {
    this.skin = skin;
    this.player?.setColors(skin.color, skin.accent);
  }

  buildParticles() {
    // Downwash: N particles per rotor, advected at the momentum-theory
    // velocity (v_i at the disk -> 2 v_i in the far wake).
    const perRotor = 70;
    this.downwash = { n: perRotor * 4, perRotor };
    const geo = new THREE.BufferGeometry();
    this.downwash.pos = new Float32Array(this.downwash.n * 3);
    this.downwash.age = new Float32Array(this.downwash.n).map(() => Math.random());
    this.downwash.off = new Float32Array(this.downwash.n * 2).map(() => Math.random());
    geo.setAttribute("position", new THREE.BufferAttribute(this.downwash.pos, 3));
    // soft luminous streams (additive, faded along the wake) rather than hard dots
    this.downwash.col = new Float32Array(this.downwash.n * 3);
    geo.setAttribute("color", new THREE.BufferAttribute(this.downwash.col, 3));
    this.downwash.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.05, map: glowTexture(), vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.downwash.points.frustumCulled = false;
    this.scene.add(this.downwash.points);

    // Fan flow through the heat-sink channels; colour shifts from inlet
    // (ambient) to the steady-flow outlet temperature T_out.
    const perFan = 26;
    this.fanflow = { n: perFan * 4, perFan };
    const g2 = new THREE.BufferGeometry();
    this.fanflow.pos = new Float32Array(this.fanflow.n * 3);
    this.fanflow.col = new Float32Array(this.fanflow.n * 3);
    this.fanflow.age = new Float32Array(this.fanflow.n).map(() => Math.random());
    this.fanflow.off = new Float32Array(this.fanflow.n).map(() => Math.random() - 0.5);
    g2.setAttribute("position", new THREE.BufferAttribute(this.fanflow.pos, 3));
    g2.setAttribute("color", new THREE.BufferAttribute(this.fanflow.col, 3));
    this.fanflow.points = new THREE.Points(g2, new THREE.PointsMaterial({ size: 0.03, map: glowTexture(), vertexColors: true, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.fanflow.points.frustumCulled = false;
    this.scene.add(this.fanflow.points);
  }

  updateParticles(dt) {
    const sim = this.session.player;
    const r = sim.lastRates;
    const vi = r && r.rpm > 0 ? r.induced_velocity_m_s : 0;
    const anchors = this.player.anchors();
    const R = sim.P.system.propeller_diameter / 2;
    const dw = this.downwash;
    const wakeLength = 2.4; // m drawn below each rotor
    for (let i = 0; i < dw.n; i++) {
      const a = anchors[Math.floor(i / dw.perRotor)];
      if (vi > 0) {
        // speed grows from v_i at the disk to 2 v_i in the wake
        const s = dw.age[i] * wakeLength;
        const v = vi * (1 + Math.min(1, s / 1.2));
        dw.age[i] += (v * dt) / wakeLength;
        if (dw.age[i] > 1) dw.age[i] -= 1;
      }
      const s = dw.age[i] * wakeLength;
      const contraction = 1 - 0.29 * Math.min(1, s / 1.2); // wake contracts to r/sqrt(2)
      const ang = dw.off[2 * i] * Math.PI * 2;
      const rad = Math.sqrt(dw.off[2 * i + 1]) * R * 0.95 * contraction;
      dw.pos[3 * i] = a.prop.x + Math.cos(ang) * rad;
      dw.pos[3 * i + 1] = a.prop.y - s;
      dw.pos[3 * i + 2] = a.prop.z + Math.sin(ang) * rad;
      // bright as it leaves the disk, fading out down the wake
      const fade = Math.min(1, dw.age[i] * 6) * (1 - dw.age[i]) ** 1.5 * 0.55;
      dw.col[3 * i] = 0.37 * fade; dw.col[3 * i + 1] = 0.83 * fade; dw.col[3 * i + 2] = 0.95 * fade;
    }
    dw.points.geometry.attributes.color.needsUpdate = true;
    dw.points.geometry.attributes.position.needsUpdate = true;
    dw.points.visible = vi > 0 && this.player.xray;

    // Fan airflow: channel velocity from the model's mass flow
    const ff = this.fanflow;
    const mdot = r ? r.air_mass_flow_kg_s : 0;
    const P = sim.P;
    const sinkLen = P.heatsink.length;
    const channelV = mdot > 0 ? mdot / (P.system.air_density * ((P.heatsink.n_fins - 1) * ((P.heatsink.width - P.heatsink.n_fins * P.heatsink.fin_thickness) / (P.heatsink.n_fins - 1)) * P.heatsink.fin_height)) : 0;
    const tIn = sim.ambient;
    const tOut = r && Number.isFinite(r.air_outlet_C) ? r.air_outlet_C : tIn;
    for (let i = 0; i < ff.n; i++) {
      const a = anchors[Math.floor(i / ff.perFan)];
      if (channelV > 0) { ff.age[i] += (channelV * dt) / (sinkLen * 1.6); if (ff.age[i] > 1) ff.age[i] -= 1; }
      const s = ff.age[i] * sinkLen * 1.6;
      const side = new THREE.Vector3(a.along.z, 0, -a.along.x);
      ff.pos[3 * i] = a.fanOut.x + a.along.x * s + side.x * ff.off[i] * 0.034;
      ff.pos[3 * i + 1] = a.fanOut.y + a.along.y * s;
      ff.pos[3 * i + 2] = a.fanOut.z + a.along.z * s + side.z * ff.off[i] * 0.034;
      const temp = tIn + (tOut - tIn) * Math.min(1, ff.age[i] / 0.62);
      const hot = Math.min(1, Math.max(0, (temp - tIn) / 6));
      ff.col[3 * i] = 0.37 + 0.6 * hot; ff.col[3 * i + 1] = 0.83 - 0.35 * hot; ff.col[3 * i + 2] = 0.95 - 0.7 * hot;
    }
    ff.points.geometry.attributes.position.needsUpdate = true;
    ff.points.geometry.attributes.color.needsUpdate = true;
    ff.points.visible = channelV > 0 && this.player.xray;
  }

  // X-ray: the drone's own see-through look, plus a dark vignette that
  // follows the drone on screen so the world steps back and the parts pop.
  setXray(on) {
    this.player.setXray(on);
    if (!this.xrayVeil) {
      this.xrayVeil = document.createElement("div");
      this.xrayVeil.className = "xray-veil";
      const cv = this.renderer.domElement; cv.parentElement?.insertBefore(this.xrayVeil, cv.nextSibling);
      // callouts: a dot on each part, its label set out to one side of the
      // drone (motor right, battery above, ESC left) and a leader line, so
      // labels never sit on top of each other
      this.xrayLines = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      this.xrayLines.setAttribute("class", "xray-lines");
      this.xrayVeil.after(this.xrayLines);
      this.xrayTags = {};
      for (const [k, name] of [["motor", "Motor"], ["esc", "ESC"], ["battery", "Battery"]]) {
        const t = document.createElement("div");
        t.className = `xray-tag ${k}`;
        t.innerHTML = `<b>${name}</b><span></span>`;
        this.xrayLines.after(t);
        const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
        const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        dot.setAttribute("r", "4.5");
        this.xrayLines.append(line, dot);
        this.xrayTags[k] = t; t.line = line; t.dot = dot;
      }
    }
    this.xrayVeil.classList.toggle("on", !!on);
    this.xrayLines.classList.toggle("on", !!on);
    // placed = false: the first frame puts each label straight where it belongs
    for (const t of Object.values(this.xrayTags)) { t.classList.toggle("on", !!on); t.placed = false; }
  }

  // An x-ray label must never sit under a HUD panel: the panels are drawn
  // over the 3D view with a frosted-glass backdrop blur, so a label behind
  // one (the Battery tag under the quiz card, a Motor tag under a toast)
  // is shown blurred and smeared as it moves. Measured: with a quiz on,
  // the Battery tag sat under the quiz card in every frame. The label's
  // anchor (lx, ly; `align` as in the slots) is moved the shortest way out
  // of any panel (or HUD marker: the A/B/C ring markers, the gate marker,
  // the off-screen arrow) it overlaps, staying on screen. The boxes are
  // read each frame; the scene updates before the HUD writes this frame's
  // styles, so the read costs no extra layout.
  clearOfPanels(lx, ly, [w, h], align, W, H) {
    this.panelBoxes = [...document.querySelectorAll("#hud .panel, #hud .hud-act, #hud .marker, #hud .nav-edge")]
      .filter((e) => !e.hidden).map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
    const gap = 8, dxl = align === "end" ? w : align === "mid" ? w / 2 : 0;
    for (let n = 0; n < 4; n++) {
      const L = lx - dxl, T = ly - h / 2;
      const r = this.panelBoxes.find((q) => L < q.right + gap && L + w > q.left - gap && T < q.bottom + gap && T + h > q.top - gap);
      if (!r) break;
      const moves = [
        [lx, r.bottom + gap + h / 2], [lx, r.top - gap - h / 2],
        [r.right + gap + dxl, ly], [r.left - gap - w + dxl, ly],
      ].filter(([x, y]) => x - dxl >= 4 && x - dxl + w <= W - 4 && y - h / 2 >= 4 && y + h / 2 <= H - 4);
      if (!moves.length) break;
      [lx, ly] = moves.reduce((a, b) => (Math.hypot(b[0] - lx, b[1] - ly) < Math.hypot(a[0] - lx, a[1] - ly) ? b : a));
    }
    return [lx, ly];
  }

  // Render-side interpolation of the fixed-step physics. The simulation
  // advances in 1/60 s steps; the display does not keep step with it: a
  // 120 Hz screen (ProMotion) gets a physics step only every other frame,
  // and an uneven frame gets 0 or 2. Drawn raw, the drones, and all that
  // follows them (chase camera, x-ray tags, guide chevrons), stand still
  // on one frame and jump on the next: a judder that the eye sees as a
  // double image (measured: x-ray tags 8 px back and forth every frame at
  // 13 m/s on a 120 Hz display). The standard fix (G. Fiedler, "Fix Your
  // Timestep!"): keep the last two physics states and draw them at a
  // render clock that trails the physics by at most one step. With one
  // step per frame (60 Hz) that is exactly the latest state, as before.
  // Render only: the simulation and its state are never touched.
  interpolate(dt) {
    const t = this.session.time;
    const snap = (racer) => { const f = racer.drone.flight; return { x: f.pos.x, y: f.pos.y, z: f.pos.z, yaw: f.yaw }; };
    let L = this.lerpState;
    if (!L || t < L.t1) {
      L = this.lerpState = { t0: t, t1: t, rt: t };
      for (const [racer, d] of this.drones) d.p0 = d.p1 = snap(racer);
    } else if (t > L.t1) {
      L.t0 = L.t1; L.t1 = t;
      for (const [racer, d] of this.drones) { d.p0 = d.p1; d.p1 = snap(racer); }
    }
    L.rt = Math.min(L.t1, Math.max(L.t0, L.rt + dt));
    const a = L.t1 > L.t0 ? (L.rt - L.t0) / (L.t1 - L.t0) : 1;
    for (const d of this.drones.values()) {
      const { p0, p1 } = d;
      d.view = { x: p0.x + (p1.x - p0.x) * a, y: p0.y + (p1.y - p0.y) * a, z: p0.z + (p1.z - p0.z) * a, yaw: p0.yaw + (p1.yaw - p0.yaw) * a };
    }
  }

  handleEvent(e) {
    this.fx?.handleEvent(e);
    if (e.type === "fan-failure") this.shake = 0.7;   // a jolt when the fans die
    if (e.type === "player-failed") this.shake = 1.0;  // the cut-out
    if (e.type === "player-crashed") this.shake = Math.min(1.6, 0.6 + (e.crash?.speed ?? 0) / 20);
  }

  update(dt) {
    this.clockTime += dt;
    const s = this.session;
    this.interpolate(dt);
    for (const [racer, d] of this.drones) {
      d.model.update(racer.drone, dt);
      // drawn at the interpolated state (see interpolate)
      const f = racer.drone.flight, v = d.view, g = d.model.group;
      g.position.x += v.x - f.pos.x; g.position.y += v.y - f.pos.y; g.position.z += v.z - f.pos.z;
      d.model.setYaw(v.yaw);   // (under water the heading composes with the swim attitude: droneModel.js)
      if (d.tag) {
        d.tag.position.set(v.x, v.y + 0.55, v.z);
        d.tag.material.opacity = racer.drone.finished && racer.drone.status !== "delivered" ? 0.45 : 1;
      }
    }
    // Gate states: next gate bright, later gates dim, passed gates hidden
    const next = s.playerRacer.nextGate;
    // on the way to the pickup no gate counts yet: every gate stays dim
    const lit = s.tasks && s.objective(s.playerRacer).kind === "stop" ? -1 : next;
    if (this.diverModel && s.diver) updateDiver(this.diverModel, s.diver, dt, s.diver.state === "lost", { session: s, drone: this.player });
    for (const [, m] of this.stopMeshes ?? []) m.update?.(this.clockTime, s);
    this.gateMeshes.forEach((meshes, i) => {
      meshes.bubbles?.update(this.clockTime, i >= next);
      for (const m of meshes) {
        const passed = i < next;
        m.torus.visible = !passed; m.pole.visible = !passed;
        if (m.label) m.label.visible = !passed && i === lit;
        m.mat.emissiveIntensity = i === lit ? 0.9 + 0.3 * Math.sin(this.clockTime * 4) : 0.15;
        m.mat.opacity = i === lit ? 0.95 : 0.35;
      }
    });
    this.finishBeacon.visible = next >= s.world.gates.length && s.deliveriesDone && !s.mission.free;
    if (this.stopMeshes.size) {
      const task = s.currentTask;
      const hold = s.mission.delivery ? Math.min(1, s.hold / s.mission.delivery.hold) : 0;
      for (const [id, m] of this.stopMeshes) {
        if (m.dive) continue;              // the water level's own (addDiveStop) update themselves
        const active = !!task && task.stop.id === id;
        m.beacon.visible = active;
        // fade out as the camera closes in, so you don't look through it
        // while winching (the pad ring and drop line guide you up close)
        const cam = this.camera.position, bp = m.beacon.position;
        const near = Math.min(1, Math.max(0, (Math.hypot(cam.x - bp.x, cam.z - bp.z) - 8) / 22));
        m.beacon.material.opacity = (0.14 + 0.06 * Math.sin(this.clockTime * 3) + 0.2 * hold) * (0.12 + 0.88 * near);
        m.sign.material.opacity = active ? 1 : 0.55;
      }
    }
    this.updateParticles(dt);

    // The path flown, every 3 m in the air (render only: the city reveal
    // at the end of a level draws it). Capped at about 18 km.
    {
      const f = s.player.flight, tr = this.trail, last = tr[tr.length - 1];
      if (!s.done && !s.mission.free && f.airborne && tr.length < 6000 && (!last || (f.pos.x - last.x) ** 2 + (f.pos.y - last.y) ** 2 + (f.pos.z - last.z) ** 2 >= 9)) tr.push({ x: f.pos.x, y: f.pos.y, z: f.pos.z });
    }

    // Chase camera (on the interpolated drone, so it glides at any frame rate)
    const fp = this.drones.get(s.playerRacer).view;
    const yaw = fp.yaw;
    const back = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const modes = [[3.6, 1.25], [1.6, 0.55], [9, 5]];
    // x-ray frames the drone close so its parts can be read
    const xr = this.player?.xray;
    const [dist, up] = xr ? [1.3, 0.45] : modes[this.cameraMode];
    const target = new THREE.Vector3(fp.x, fp.y + (xr ? 0.25 : 0.6), fp.z);
    const desired = target.clone().addScaledVector(back, dist).add(new THREE.Vector3(0, up, 0));
    const ground = s.world.groundHeight(desired.x, desired.z, desired.y);
    desired.y = Math.max(desired.y, ground + 0.4);
    // Spring arm (as UE's SpringArm or Cinemachine's collider do it): when a
    // building stands between the drone and the camera, the arm first
    // tilts up (the camera rises to look down past the wall) and, if that
    // is not enough, shortens to just in front of the wall. Both happen at
    // once and ease back slowly once clear, so walls never hide the drone
    // and the camera never pumps in and out.
    const full = Math.hypot(dist, up), e0 = Math.atan2(up, dist);
    const armDir = (e) => back.clone().multiplyScalar(Math.cos(e)).add(new THREE.Vector3(0, Math.sin(e), 0));
    let eNeed = e0, bestFree = -1;
    const eMax = Math.max(e0, 1.22);                             // up to 70° (no straight-down view)
    for (let e = e0; e <= eMax + 1e-6; e += Math.max(0.05, (eMax - e0) / 6)) {
      const f = this.armFree(target, armDir(e), full);
      if (f > bestFree + 0.3) { bestFree = f; eNeed = e; }
      if (f >= Math.min(full, 2.4)) { eNeed = e; break; }
    }
    if (!Number.isFinite(this.armEl) || eNeed > this.armEl) this.armEl = eNeed;
    else this.armEl += (eNeed - this.armEl) * (1 - Math.exp(-dt * 1.5));
    const arm = armDir(this.armEl);
    const free = this.armFree(target, arm, full);
    if (!Number.isFinite(this.armLen)) this.armLen = full;
    this.armLen = Math.min(full, free < this.armLen ? free : this.armLen + (free - this.armLen) * (1 - Math.exp(-dt * 2.5)));
    desired.copy(target).addScaledVector(arm, this.armLen);
    desired.y = Math.max(desired.y, s.world.groundHeight(desired.x, desired.z, desired.y) + 0.4);
    // The sea: the camera is on the drone's side of the water surface and
    // never in a band of WATERLINE_BAND either side of it (its near plane,
    // 0.25 m out and ±0.3 m wide, would cut the surface: half the picture
    // above water, half below, flickering with every bob and every frame of
    // shake). The drone's side has hysteresis: under once it is 0.6 m
    // down, above again when it is within 0.25 m of the surface (floating).
    const sea = s.world.sea;
    if (sea) {
      const L = sea.level;
      if (this.camUnder) { if (fp.y > L - 0.25) this.camUnder = false; }
      else if (fp.y < L - 0.6 && s.world.floorAt(fp.x, fp.z) < L) this.camUnder = true;
      desired.y = this.waterSide(desired, desired.y, true);
    }
    // In a cave (the water level's way in and out) the spring arm has no
    // good answer: every direction is a wall a metre or two off, so it
    // hunts between them frame to frame and ends up in the drone's face.
    // There the camera rides the passage's centreline instead (a rail
    // camera, as games do it for tunnels): a few metres back along it from
    // the drone, looking along it, the view a little wider. It eases in at
    // the cave's mouth and out at the pool, so there is no cut.
    const rail = xr ? null : this.caveRail(s, fp, dt);
    if (rail) desired.lerp(rail.pos, rail.w);
    this.railW = rail?.w ?? 0;
    {
      const fov = 62 + 14 * this.railW;
      if (!this.cameraOverride && Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    }
    // x-ray follows tightly (less lag at speed) so the drone stays big in frame
    const k = 1 - Math.exp(-dt * (xr ? 16 : 6));
    this.camPos.lerp(desired, k);
    // the lagging camera may not cut through a wall either: pull it in
    {
      const cp = this.camPos.clone().sub(target), L = cp.length();
      if (L > 1e-3) { cp.divideScalar(L); const f = this.armFree(target, cp, L); if (f < L) this.camPos.copy(target).addScaledVector(cp, f); }
    }
    // ...nor rest in the waterline band: crossing to the drone's side it
    // steps over the band in one frame (one switch of the underwater look)
    if (sea) this.camPos.y = this.waterSide(this.camPos, this.camPos.y, false);
    // Last word: whatever the steps above did (the ground lift can raise it
    // under a low rock ceiling, the waterline step can move it vertically),
    // the camera never rests inside a solid. If it is in one, take the
    // nearest free spot round the drone: behind, up, the sides, then close.
    {
      const w = s.world, c = this.camPos;
      if (w.solidAt(c.x, c.y, c.z, 0.2)) {
        const bx = c.x - target.x, bz = c.z - target.z, bl = Math.hypot(bx, bz) || 1;
        const ux = bx / bl, uz = bz / bl;
        let placed = false;
        for (const r of [1.6, 1.2, 0.8, 0.6]) {
          for (const [ax, ay, az] of [[ux, 0.35, uz], [ux, 0, uz], [0, 1, 0], [-uz, 0.2, ux], [uz, 0.2, -ux], [ux, -0.3, uz], [-ux, 0.2, -uz]]) {
            const L = Math.hypot(ax, ay, az), px = target.x + (ax / L) * r, py = target.y + (ay / L) * r, pz = target.z + (az / L) * r;
            if (!w.solidAt(px, py, pz, 0.2) && (!sea || this.waterSide({ x: px, y: py, z: pz }, py, false) === py)) { c.set(px, py, pz); placed = true; break; }
          }
          if (placed) break;
        }
      }
    }
    // a raised camera looks down at the drone rather than past it
    const tilt = eMax > e0 ? Math.min(1, Math.max(0, (this.armEl - e0) / (eMax - e0))) : 0;
    // ...and a camera pulled in close (a wall behind) looks at the drone, not
    // past it: the look-ahead shrinks with the arm, so the drone stays in frame
    // (and its aim drops from above the drone onto the drone itself)
    const near = Math.min(1, Math.max(0, this.armLen / full));
    const look = target.clone().addScaledVector(back, (xr ? -0.6 : -2.5) * (1 - 0.85 * tilt) * near);
    look.y -= (target.y - fp.y) * (1 - near);
    if (rail) look.lerp(rail.look, rail.w);
    this.camLook.lerp(look, k);
    this.camera.position.copy(this.camPos);
    if (this.shake > 0) {
      const a = 0.12 * this.shake;
      this.camera.position.x += (Math.random() - 0.5) * a; this.camera.position.y += (Math.random() - 0.5) * a;
      this.shake = Math.max(0, this.shake - dt);
      if (sea) this.camera.position.y = this.waterSide(this.camera.position, this.camera.position.y, false);
    }
    this.camera.lookAt(this.camLook);
    // Level intro (render/intro.js): a scripted camera replaces the
    // follow camera's pose; the follow camera above keeps settling, so
    // the hand-over at the end of the intro is seamless.
    if (this.cameraOverride) this.cameraOverride(this.camera, dt);
    if (this.player.xray && this.xrayVeil) {
      const v = this.player.group.position.clone().project(this.camera);
      this.xrayVeil.style.setProperty("--x", `${((v.x + 1) / 2) * 100}%`);
      this.xrayVeil.style.setProperty("--y", `${((1 - v.y) / 2) * 100}%`);
      const P = s.player.P, temps = s.player.temps, W = this.renderer.domElement.clientWidth, H = this.renderer.domElement.clientHeight;
      const parts = { motor: [2, P.motor.temp_limit], esc: [1, P.esc.temp_limit], battery: [0, P.battery.temp_limit] };
      const at = this.player.partAnchors();
      const cx = ((v.x + 1) / 2) * W, cy = ((1 - v.y) / 2) * H;
      const R = Math.min(W, H) * 0.2;                       // how far labels sit from the drone
      const slots = { esc: [-R * 1.15, -R * 0.15, "end"], battery: [0, -R * 0.95, "mid"], motor: [R * 1.15, -R * 0.15, "start"] };
      // Labels: on whole device pixels (a fractional offset resamples the
      // text and softens it), eased over ~30 ms so a camera shake doesn't
      // rattle them, and their text set only when the reading changes.
      const dpr = window.devicePixelRatio || 1, px1 = (x) => Math.round(x * dpr) / dpr;
      const ease = 1 - Math.exp(-dt * 30);
      for (const [k, [i, lim]] of Object.entries(parts)) {
        const q = at[k].project(this.camera), tag = this.xrayTags[k];
        const px = ((q.x + 1) / 2) * W, py = ((1 - q.y) / 2) * H;
        const [ox, oy, align] = slots[k];
        let lx = Math.min(W - 20, Math.max(20, cx + ox)), ly = Math.min(H - 20, Math.max(20, cy + oy));
        const col = tempToCss(temps[i]);
        const txt = `${temps[i].toFixed(1)} °C / ${lim}`;
        if (tag.txt !== txt) { tag.txt = txt; tag.lastChild.textContent = txt; tag.size = null; }
        if (tag.col !== col) { tag.col = col; tag.style.setProperty("--c", col); tag.line.setAttribute("stroke", col); tag.dot.setAttribute("fill", col); }
        const hot = lim - temps[i] < 8;
        if (tag.hot !== hot) { tag.hot = hot; tag.classList.toggle("hot", hot); }
        tag.size ??= [tag.offsetWidth, tag.offsetHeight];   // measured once per new text
        [lx, ly] = this.clearOfPanels(lx, ly, tag.size, align, W, H);
        if (!tag.placed) { tag.placed = true; tag.sx = lx; tag.sy = ly; }
        else { tag.sx += (lx - tag.sx) * ease; tag.sy += (ly - tag.sy) * ease; }
        // the eased position too: it trails the target for a few frames and
        // must not slide under a panel or a quiz-ring letter on the way
        [tag.sx, tag.sy] = this.clearOfPanels(tag.sx, tag.sy, tag.size, align, W, H);
        const ax = px1(tag.sx), ay = px1(tag.sy);
        const [w, h] = tag.size;
        tag.style.transform = `translate(${px1(ax - (align === "end" ? w : align === "mid" ? w / 2 : 0))}px, ${px1(ay - h / 2)}px)`;
        tag.line.setAttribute("x1", px); tag.line.setAttribute("y1", py); tag.line.setAttribute("x2", ax); tag.line.setAttribute("y2", ay);
        tag.dot.setAttribute("cx", px); tag.dot.setAttribute("cy", py);
      }
    }
    // Rival markers: the beacon never shrinks below ~20 px on screen (a
    // drone 100 m away is otherwise 3 px), and the tag shows the distance
    // from the player (as drawn, so it agrees with what you see).
    {
      const cam = this.camera.position, H = this.renderer.domElement.clientHeight || 1;
      const perPx = (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / H;   // metres per pixel at 1 m
      for (const [racer, d] of this.drones) {
        const bc = d.model.beacon;
        if (!bc) continue;
        const v = d.view;
        const dc = Math.hypot(v.x - cam.x, v.y - cam.y, v.z - cam.z);
        const size = Math.max(bc.userData.base, 30 * perPx * dc);
        bc.scale.setScalar(size * (bc.userData.flash ?? 1));
        // drawn just in front of the drone (toward the camera, half its
        // size), so the drone's own frame doesn't cover the light's core;
        // buildings in between still hide it
        const g = d.model.group;
        _toCam.set(cam.x - v.x, cam.y - v.y, cam.z - v.z).normalize().multiplyScalar(Math.min(dc * 0.5, size * 0.5 + 0.4));
        _q.copy(g.quaternion).invert();
        bc.position.copy(bc.userData.local).add(_toCam.applyQuaternion(_q));
        if (d.tag) {
          d.tag.position.y = v.y + Math.max(0.55, 20 * perPx * dc);   // its foot clears the beacon
          d.tag.setDistance(racer.drone.finished ? null : Math.hypot(v.x - fp.x, v.y - fp.y, v.z - fp.z));
        }
      }
    }
    this.env?.update(dt, this.clockTime, this.camera);
    this.underwater?.update(dt, this.clockTime, this.camera, fp);
    // no guide chevrons in the cave or its air pocket: their curve to the
    // objective runs through rock there; the HUD's line says where to go
    if (this.fx) this.fx.hideGuide = !!this.inCave || this.railW > 0.05 || !!s.world.sea?.desc?.airPocket?.(s.player.flight.pos);
    this.fx?.update(dt, this.camera, () => this.player.anchors(), fp);
    for (const b of this.boats ?? []) { b.position.y = Math.sin(this.clockTime * 0.9 + b.userData.phase) * 0.25; b.rotation.z = Math.sin(this.clockTime * 0.7 + b.userData.phase) * 0.03; }

    // Sun and shadow follow the player
    // the shadow light comes from where the sun (or moon) is drawn
    const sd = this.env?.sunDir;
    if (sd) this.sun.position.set(fp.x + sd.x * 150, fp.y + sd.y * 150, fp.z + sd.z * 150);
    else this.sun.position.set(fp.x + 60, fp.y + 120, fp.z + 40);
    this.sun.target.position.set(fp.x, fp.y, fp.z);

    // Inset x-ray camera slowly orbits the player drone
    this.insetOrbit += dt * 0.35;
    const io = this.insetOrbit;
    const dp = this.player.group.position;
    this.insetCamera.position.set(dp.x + Math.sin(yaw + io) * 1.25, dp.y + 0.55, dp.z + Math.cos(yaw + io) * 1.25);
    this.insetCamera.lookAt(dp.x, dp.y - 0.02, dp.z);
  }

  // The cave's rail camera (see the chase camera): where the drone is in
  // the water level's passage (its way in: the portal, the squeeze, the
  // shaft; its way out: the sea door), the camera's spot on the passage's
  // centreline RAIL_BACK m behind the drone (behind: against the way the
  // drone faces along it, held until it clearly turns round), the point it
  // looks at (the drone, drawn a little ahead along the passage), and the
  // weight w (0 outside, 1 inside; eased over the mouth and the ends).
  caveRail(s, fp, dt) {
    const Z = s.mission.dive;
    if (!Z?.line || !Z.door) return null;
    if (!this.rails) {
      const sOf = (L, tag) => lineLength(L.slice(0, L.findIndex((p) => p.tag === tag) + 1));
      const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
      const inS = sOf(Z.line, "portal"), surf = sOf(Z.line, "surface"), Ld = lineLength(Z.door);
      this.rails = [
        // the way in: from 6 m outside the mouth up the shaft, eased out over the
        // pool's last 5 m below the surface (the camera stays under it: waterSide)
        { L: Z.line, weight: (q) => smooth(inS - 8, inS - 2, q) * (1 - smooth(surf - 7, surf - 2, q)) },
        // the way out: from the pool's foot to the open sea outside the door
        { L: Z.door, weight: (q) => smooth(1, 3, q) * (1 - smooth(Ld - 3, Ld + 1, q)) },
      ];
    }
    let best = null;
    this.inCave = false;
    for (const r of this.rails) {
      const q = polylineDist3(fp.x, fp.y, fp.z, r.L);
      if (q.d > 10) continue;
      if (r.weight(q.s) > 0 || (r.L === Z.line && q.s > lineLength(Z.line) - 8)) this.inCave = true;
      const w = r.weight(q.s) * (1 - Math.min(1, Math.max(0, (q.d - 7) / 3)));
      if (w > 0.001 && (!best || w > best.w)) best = { r, q, w };
    }
    // the weight eases (a second or so) so leaving one rail for the open is never a cut
    this.railEase = (this.railEase ?? 0) + ((best?.w ?? 0) - (this.railEase ?? 0)) * (1 - Math.exp(-dt * 1.5));
    if (!best || this.railEase < 0.001) { this.railSign = 0; return null; }
    const { r, q } = best, L = r.L, len = lineLength(L);
    const a = pointOnLine(L, Math.max(0, q.s - 0.6)), b = pointOnLine(L, Math.min(len, q.s + 0.6));
    let tx = b.x - a.x, tz = b.z - a.z; const th = Math.hypot(tx, tz) || 1; tx /= th; tz /= th;
    // which way along the passage the drone faces (with hysteresis; up the shaft, as before)
    const fx = -Math.sin(fp.yaw), fz = -Math.cos(fp.yaw), dot = fx * tx + fz * tz;
    if (!this.railSign) this.railSign = dot < 0 ? -1 : 1;
    else if (dot * this.railSign < -0.5) this.railSign = -this.railSign;
    const sg = this.railSign;
    const RAIL_BACK = 3.4, c = pointOnLine(L, Math.min(len, Math.max(0, q.s - sg * RAIL_BACK)));
    const ahead = pointOnLine(L, Math.min(len, Math.max(0, q.s + sg * 4)));
    const pos = new THREE.Vector3(c.x, c.y + 0.5, c.z);
    const look = new THREE.Vector3(fp.x + (ahead.x - fp.x) * 0.3, fp.y + 0.3 + (ahead.y - fp.y) * 0.3, fp.z + (ahead.z - fp.z) * 0.3);
    return { pos, look, w: this.railEase };
  }

  // A camera height kept out of the waterline band, on the drone's side
  // (this.camUnder). target: the height wanted (the whole side is allowed);
  // otherwise only the band is closed (a camera still on the far side,
  // outside the band, eases toward it, then steps over the band). Over
  // land, or water too shallow for the camera under it, it is left alone.
  waterSide(p, y, target) {
    const sea = this.session.world.sea, L = sea.level, B = WATERLINE_BAND;
    const floor = this.session.world.floorAt(p.x, p.z);
    if (floor >= L) return y;
    if (this.camUnder) {
      if (floor + 0.4 > L - B) return y;                 // too shallow to go under: as before
      return target ? Math.min(y, L - B) : y > L - B && y < L + B ? L - B : y;
    }
    return target ? Math.max(y, L + B) : y > L - B && y < L + B ? L + B : y;
  }

  // Follow-camera clearance: how far from `from` along the unit vector
  // `dir` (up to `len`) the camera can sit before a solid (building, rock,
  // pyramid face) comes within 0.3 m of it; 0.45 m is kept in front of the
  // first solid, and at least 0.5 m of arm is left.
  armFree(from, dir, len) {
    const w = this.session.world, step = 0.25, pad = ARM_PAD;
    for (let d = step; d <= len + 1e-6; d += step) {
      const x = from.x + dir.x * d, y = from.y + dir.y * d, z = from.z + dir.z * d;
      for (let k = 0; k < ARM_PROBES.length; k += 2) {
        if (w.solidAt(x + ARM_PROBES[k], y, z + ARM_PROBES[k + 1], pad)) return Math.max(0.5, d - 0.45);
      }
    }
    return len;
  }

  resize(w, h) {
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(inset) {
    const r = this.renderer;
    const size = r.getSize(new THREE.Vector2());
    r.setScissorTest(false);
    r.setViewport(0, 0, size.x, size.y);
    r.render(this.scene, this.camera);
    if (inset) {
      // Picture-in-picture: the player drone in x-ray, always
      const wasXray = this.player.xray;
      this.player.setXray(true);
      const dwVis = this.downwash.points.visible, ffVis = this.fanflow.points.visible;
      this.downwash.points.visible = dwVis || (this.session.player.lastRates?.rpm > 0);
      this.fanflow.points.visible = ffVis || (this.session.player.lastRates?.air_mass_flow_kg_s > 0);
      const { x, y, w, h } = inset;
      r.setScissorTest(true);
      r.setScissor(x, y, w, h);
      r.setViewport(x, y, w, h);
      this.insetCamera.aspect = w / h;
      this.insetCamera.updateProjectionMatrix();
      // Dark backdrop like a thermal-camera display, so glowing parts read clearly
      const fog = this.scene.fog, bg = this.scene.background;
      this.scene.fog = null; this.scene.background = INSET_BG;
      r.render(this.scene, this.insetCamera);
      this.scene.fog = fog; this.scene.background = bg;
      r.setScissorTest(false);
      this.player.setXray(wasXray);
      this.downwash.points.visible = dwVis; this.fanflow.points.visible = ffVis;
    }
  }
}
