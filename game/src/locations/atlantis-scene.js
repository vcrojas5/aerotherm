// ============================================================
// Atlantis, drawn (browser only): called through the map's
// decorate() hook at the end of render/environment.js's buildEnvironment.
// Every solid piece is built from the same constants as its solid in
// atlantis.js (city.landmarks), inside it; the ground and the water are
// drawn by render/underwater.js from the world's own heightfield.
// Repeated parts are merged per material or instanced. Materials of
// things under water are marked userData.caustics (underwater.js adds
// the moving light net to them); what stands above the sea is marked
// userData.aboveWater (hidden when the camera is under water). The
// trident, the wreck, the clam, kelp and the cave's glow are drawn by
// atlantis-props.js, the animals by atlantis-life.js.
// ============================================================

import { surfaceNets, noise2, noise3, polylineDist3 } from "../sim/sea.js";
import { drawAtlantisProps, patch } from "./atlantis-props.js";
import { drawAtlantisLife } from "./atlantis-life.js";
import {
  SEA_LEVEL, ISLAND, RINGS, PAD, ACRO, ACRO_COLUMNS, ACRO_BEAMS, RING_WALLS, BOAT,
  TEMPLE, TEMPLE_COLUMNS, POSEIDON, AVENUE, AVENUE_COLUMNS, FALLEN_COLUMNS, STATUES, GATEWAY, ROTUNDA, THOLOS, DOME, COLOSSUS, FALLEN, PORTAL,
  HOUSES, TRENCH_FLOOR, CAVE_LINE, caveRadius, STOA, STOA_COLUMNS, trenchSD, tz,
} from "./atlantis.js";

let T = null;            // three.js, handed in by decorate()
let FLOOR = 0;           // the trench floor (set on drawing: atlantis.js imports this file)

// ---------------------------------------------------------------- helpers
export function canvasTex(w, h, draw, { repeat = true, srgb = true } = {}) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new T.CanvasTexture(c);
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function seeded(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
// colour every vertex of a geometry
export function tint(g, color, k = 1) {
  const c = new T.Color(color).multiplyScalar(k), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[3 * i] = c.r; a[3 * i + 1] = c.g; a[3 * i + 2] = c.b; }
  g.setAttribute("color", new T.BufferAttribute(a, 3));
  return g;
}
// merge geometries (indexed or not) into one non-indexed geometry with
// position, normal, uv and color (white / 0 where a part has none)
export function merge(list) {
  const geos = list.filter(Boolean).map((g) => (g.index ? g.toNonIndexed() : g));
  if (!geos.length) return null;
  let n = 0;
  for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3).fill(1);
  let o = 0;
  for (const g of geos) {
    const c = g.attributes.position.count;
    if (!g.attributes.normal) g.computeVertexNormals();
    pos.set(g.attributes.position.array, o * 3);
    nrm.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    if (g.attributes.color) col.set(g.attributes.color.array, o * 3);
    o += c;
  }
  const out = new T.BufferGeometry();
  out.setAttribute("position", new T.BufferAttribute(pos, 3));
  out.setAttribute("normal", new T.BufferAttribute(nrm, 3));
  out.setAttribute("uv", new T.BufferAttribute(uv, 2));
  out.setAttribute("color", new T.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}
// a box from y0 to y1 centred on (x, z), turned by rot (as the solids)
// (tile: [tw, th] side UVs in metres, laid out in the box's own frame)
export function boxG(x, z, w, d, y0, y1, rot = 0, tile = null) {
  const g = new T.BoxGeometry(w, y1 - y0, d).translate(0, (y0 + y1) / 2, 0);
  if (tile) tileUV(g, tile[0], tile[1]);
  if (rot) g.rotateY(rot);
  return g.translate(x, 0, z);
}
// scale and move a geometry so its bounding box is the box given (shrunk
// by 1 %): a figure fitted inside its solid
export function fitBox(g, x0, x1, y0, y1, z0, z1) {
  g.computeBoundingBox();
  const b = g.boundingBox, k = 0.99;
  const sx = ((x1 - x0) * k) / (b.max.x - b.min.x), sy = ((y1 - y0) * k) / (b.max.y - b.min.y), sz = ((z1 - z0) * k) / (b.max.z - b.min.z);
  g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2).scale(sx, sy, sz).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}
// side UVs in metres / tile (u along the faces, v up), tops on the corner
export function tileUV(g, tw, th) {
  const uv = g.attributes.uv, nrm = g.attributes.normal, pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) {
    const nx = nrm.getX(i), ny = nrm.getY(i), nz = nrm.getZ(i);
    if (Math.abs(ny) > 0.7) { uv.setXY(i, pos.getX(i) / tw, pos.getZ(i) / tw); continue; }
    const along = Math.abs(nx) > Math.abs(nz) ? pos.getZ(i) : pos.getX(i);
    uv.setXY(i, along / tw, pos.getY(i) / th);
  }
  return g;
}
export function std(opts, { caustics = false, above = false } = {}) {
  const m = new T.MeshStandardMaterial(opts);
  if (caustics) m.userData.caustics = true;
  if (above) m.userData.aboveWater = true;
  return m;
}
// solid: the mesh draws pieces that are solids in atlantis.js (the tests
// check every vertex of these lies inside a solid, or in the ground)
export function mesh(root, geo, mat, { cast = true, receive = true, name = null, solid = false } = {}) {
  if (!geo) return null;
  const m = new T.Mesh(geo, mat);
  m.castShadow = cast; m.receiveShadow = receive;
  if (name) m.name = name;
  if (solid) m.userData.solid = true;
  root.add(m);
  return m;
}
// Far things stand in the desert haze: no scene fog (it would hide them
// entirely at 2 km); instead each fragment is blended toward the haze
// colour by its distance, less high up (the dust lies low).

// Instances in spatial chunks (one InstancedMesh per `cell` metres
// square), so the camera's and the sun's shadow frustum cull them by
// chunk, not all or nothing. place(mesh, index, item) sets the matrix
// (and colour); returns the meshes.
export function instancedChunks(root, geo, mat, items, place, { cell = 160, cast = false, receive = true, at = (it) => it } = {}) {
  const bins = new Map();
  for (const it of items) { const [x, , z] = at(it); const k = `${Math.floor(x / cell)},${Math.floor(z / cell)}`; if (!bins.has(k)) bins.set(k, []); bins.get(k).push(it); }
  const out = [];
  for (const list of bins.values()) {
    const im = new T.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => place(im, i, it));
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    im.castShadow = cast; im.receiveShadow = receive;
    root.add(im); out.push(im);
  }
  return out;
}

// ---------------------------------------------------------------- textures
function marbleTex() {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = "#f1ede4"; g.fillRect(0, 0, w, h);
    const r = seeded(3);
    for (let i = 0; i < 9000; i++) { const v = 200 + r() * 55; g.fillStyle = `rgba(${v},${v - 4},${v - 12},0.25)`; g.fillRect(r() * w, r() * h, 2 + r() * 5, 2 + r() * 5); }
    g.strokeStyle = "rgba(120,118,112,0.35)"; g.lineWidth = 1.4;
    for (let k = 0; k < 14; k++) {
      let x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y);
      for (let s = 0; s < 30; s++) { x += (r() - 0.3) * 26; y += (r() - 0.5) * 22; g.lineTo(x, y); }
      g.stroke();
    }
    // weathering: dark pits and stains
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(60,70,60,${0.05 + r() * 0.12})`; g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 6, 0, 7); g.fill(); }
  });
}
function ashlarTex() {
  return canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = "#d9d2c2"; g.fillRect(0, 0, w, h);
    const r = seeded(5);
    for (let row = 0; row < 4; row++) {
      const y = row * 64, off = row % 2 ? 64 : 0;
      for (let x = -off; x < w; x += 128) {
        const v = 195 + r() * 40;
        g.fillStyle = `rgb(${v},${v - 6},${v - 18})`; g.fillRect(x + 2, y + 2, 124, 60);
        for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(80,80,70,${r() * 0.12})`; g.fillRect(x + r() * 124, y + r() * 60, 2 + r() * 6, 2 + r() * 4); }
      }
      g.fillStyle = "rgba(60,58,50,0.55)"; g.fillRect(0, y, w, 2);
    }
  });
}
// a Doric frieze: triglyphs and blank metopes, one bay = one texture width
function friezeTex() {
  return canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = "#ece6da"; g.fillRect(0, 0, w, h);
    for (const x of [0, 128]) {
      // a triglyph: a slightly darker panel with two grooves and two half grooves
      g.fillStyle = "#ddd5c5"; g.fillRect(x + 2, 3, 40, h - 6);
      g.fillStyle = "rgba(70,64,54,0.45)"; for (const gx of [x + 2, x + 14, x + 27, x + 40]) g.fillRect(gx, 6, gx === x + 2 || gx === x + 40 ? 2 : 3, h - 12);
      // a metope: a low relief (a round shield and a spear)
      const cx = x + 85;
      g.fillStyle = "rgba(255,255,255,0.5)"; g.beginPath(); g.arc(cx - 6, h / 2 + 2, 16, 0, 7); g.fill();
      g.strokeStyle = "rgba(90,84,72,0.45)"; g.lineWidth = 2; g.beginPath(); g.arc(cx - 6, h / 2 + 2, 16, 0, 7); g.stroke();
      g.beginPath(); g.moveTo(cx + 14, 8); g.lineTo(cx + 26, h - 8); g.stroke();
    }
    g.fillStyle = "rgba(0,0,0,0.18)"; g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3);
  });
}
function rockTex() {
  return canvasTex(256, 256, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const n = 0.5 * noise2(x / 9, y / 9) + 0.3 * noise2(x / 3.1, y / 3.1) + 0.2 * noise2(x / 1.2, y / 1.2);
      const v = 0.78 + 0.22 * n, i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.max(0, Math.min(255, v * 255)); img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
}

// ---------------------------------------------------------------- shapes
// a fluted shaft (Doric: 20 flutes, slight entasis), height 1, radius 1
function shaftGeo() {
  const seg = 60, rows = 10, pos = [], idx = [], uv = [];
  for (let j = 0; j <= rows; j++) {
    const v = j / rows, r = 1 - 0.13 * v + 0.03 * Math.sin(Math.PI * v);   // tapers to 0.87 with a little swell
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, flute = 1 - 0.045 * Math.abs(Math.sin(a * 10));
      pos.push(Math.cos(a) * r * flute, v, Math.sin(a) * r * flute); uv.push(i / seg * 3, v * 4);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + seg + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// a Doric capital for a column of radius 1 at the top of its shaft (0.87):
// the echinus (a flared cushion) and the square abacus (1.04 x 1.04 half)
function capitalGeo() {
  const ech = new T.LatheGeometry([[0.86, 0], [0.9, 0.05], [1.0, 0.18], [1.02, 0.26], [1.0, 0.3]].map(([r, y]) => new T.Vector2(r, y)), 32);
  const ab = new T.BoxGeometry(2.04, 0.18, 2.04).translate(0, 0.39, 0);
  return merge([ech, ab]);
}
// broken top: a jagged stump cap
function brokenGeo() {
  const g = new T.CylinderGeometry(0.88, 0.88, 0.35, 20, 1).translate(0, 0.17, 0);
  const p = g.attributes.position, r = seeded(31);
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.3) p.setY(i, 0.05 + r() * 0.3);
  g.computeVertexNormals();
  return g;
}
// a standing figure, about 1 m wide and 1 high (scaled per statue): legs,
// a draped torso, arms, a head; facing +x
function figureGeo({ raised = false } = {}) {
  const parts = [];
  for (const s of [-1, 1]) parts.push(new T.CylinderGeometry(0.1, 0.075, 0.46, 10).translate(0.0, 0.23, s * 0.09));
  parts.push(new T.LatheGeometry([[0.0, 0], [0.19, 0.0], [0.2, 0.1], [0.17, 0.2], [0.22, 0.32], [0.24, 0.4], [0.2, 0.45], [0.08, 0.5], [0.0, 0.5]].map(([r, y]) => new T.Vector2(r, y)), 16).scale(0.85, 1, 1.1).translate(0, 0.42, 0));
  parts.push(new T.SphereGeometry(0.085, 14, 10).translate(0.01, 0.98, 0));
  parts.push(new T.ConeGeometry(0.06, 0.12, 8).rotateX(Math.PI).translate(0.05, 0.89, 0));                // the beard
  // left arm down, the right one down or raised (holding something high)
  parts.push(new T.CylinderGeometry(0.045, 0.04, 0.44, 8).rotateX(-0.12).translate(0.0, 0.66, -0.25));
  if (raised) parts.push(new T.CylinderGeometry(0.045, 0.04, 0.42, 8).rotateX(0.5).translate(0.0, 0.93, 0.31));
  else parts.push(new T.CylinderGeometry(0.045, 0.04, 0.44, 8).rotateX(0.12).translate(0.0, 0.66, 0.25));
  return merge(parts);
}
function fishGeo() {
  const body = new T.SphereGeometry(0.5, 12, 8).scale(1, 0.38, 0.17);
  const tail = new T.BufferGeometry();
  tail.setAttribute("position", new T.Float32BufferAttribute([-0.45, 0, 0, -0.78, 0.22, 0, -0.78, -0.22, 0, -0.45, 0, 0, -0.78, -0.22, 0, -0.78, 0.22, 0], 3));
  tail.computeVertexNormals();
  const fin = new T.BufferGeometry();
  fin.setAttribute("position", new T.Float32BufferAttribute([-0.1, 0.17, 0, 0.15, 0.17, 0, -0.18, 0.32, 0, -0.1, 0.17, 0, -0.18, 0.32, 0, 0.15, 0.17, 0], 3));
  fin.computeVertexNormals();
  const g = merge([body, tail, fin]);
  // countershading: dark back, silver belly
  const p = g.attributes.position, c = g.attributes.color;
  for (let i = 0; i < p.count; i++) { const k = 0.45 + 0.55 * Math.min(1, Math.max(0, (0.12 - p.getY(i)) / 0.3)); c.setXYZ(i, k, k, k); }
  return g;
}

// ============================================================
export function drawAtlantis({ THREE, root, world, updaters, renderer = null }) {
  T = THREE;
  FLOOR = TRENCH_FLOOR;
  // three groups: what stands above the water (hidden when the camera is
  // under it: only sky shows through the surface from below), the deep
  // ruins (hidden above water: 12-40 m of water hide them), and what
  // shows either way (the boat's hull, the ring walls, the shallows'
  // reef and sea grass)
  const above = new T.Group(); above.name = "atlantis-above"; above.userData.aboveWater = true; root.add(above);
  const deep = new T.Group(); deep.name = "atlantis-deep"; deep.userData.underwaterOnly = true; root.add(deep);
  const both = new T.Group(); both.name = "atlantis-both"; root.add(both);
  const marble = marbleTex(), ashlar = ashlarTex();
  drawIsland(above, both, world, marble, ashlar);
  drawBoat(both);
  // one clock for everything that moves under water (shaders)
  const time = { value: 0 };
  updaters.push((dt, t) => { time.value = t; });
  drawRuins(deep, world, marble, ashlar);
  drawMount(both, world, time);              // (the sea stack and the air pocket show above the water too)
  drawLife(deep, both, world, updaters, time);
  drawAtlantisProps({ deep, both, world, updaters, time, renderer });
  drawAtlantisLife({ deep, world, updaters, time, renderer });
  fogCull(deep, updaters);
}

// Under water nothing shows past ~125 m (the fog's 98 %), but the camera
// still draws whatever is in its frustum: every piece of the drowned
// city (a mesh or a chunk of instances, up to 80 m across) is hidden while
// it lies wholly beyond that. Checked a few times a second (a piece is
// fully fogged well before it could pop in). Pieces that hide themselves
// (the fish: atlantis-life.js) are left alone.
function fogCull(deep, updaters, far = 125) {
  const list = [];
  const s = new T.Sphere();
  deep.updateMatrixWorld(true);
  deep.traverse((o) => {
    if (!(o.isMesh || o.isPoints) || o.userData.selfCull) return;
    if (o.isInstancedMesh && !o.frustumCulled) return;              // (moving animals: their matrices change)
    if (o.isInstancedMesh) { if (!o.boundingSphere) o.computeBoundingSphere(); s.copy(o.boundingSphere); }
    else { const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); s.copy(g.boundingSphere); }
    s.applyMatrix4(o.matrixWorld);
    if (s.radius > 90) return;                                        // (the big ones: always)
    list.push({ o, c: s.center.clone(), r: s.radius });
  });
  let next = 0;
  updaters.push((dt, t, camera) => {
    if (!camera || t < next) return;
    next = t + 0.25;
    const p = camera.position;
    for (const it of list) it.o.visible = p.distanceTo(it.c) - it.r < far;
  });
}

// ---------------------------------------------------------------- the island
// The acropolis's top: the marble pad (its border inlaid with Plato's
// plan of the city: the island, three rings of water, two of land, in
// orichalcum), the shrine's columns round it, the beam still on three of
// them; low scrub (soft: not solid) on the rock. (The pad's own "D" disc
// is drawn by render/scene.js inside the border.)
function drawIsland(above, both, world, marbleT, ashlarT) {
  const I = ISLAND, r = seeded(61);
  const marble = std({ vertexColors: true, map: marbleT, roughness: 0.6 });
  // the pad: a marble disc, its border inlaid
  const inlay = canvasTex(1024, 1024, (g, w) => {
    const c = w / 2, k = c / PAD.r;                    // px per metre
    g.fillStyle = "#efe9dd"; g.fillRect(0, 0, w, w);
    const rr = seeded(8);
    for (let i = 0; i < 5000; i++) { const v = 215 + rr() * 35; g.fillStyle = `rgba(${v},${v - 4},${v - 12},0.3)`; g.fillRect(rr() * w, rr() * w, 3 + rr() * 6, 3 + rr() * 6); }
    // the plan, in the border between 7.15 and 8.9 m: rings of water (blue
    // stone) and land (white), the walls between them orichalcum
    const band = (r0, r1, col) => { g.fillStyle = col; g.beginPath(); g.arc(c, c, r1 * k, 0, 7); g.arc(c, c, r0 * k, 0, 7, true); g.fill(); };
    band(7.15, 7.45, "#c8692e"); band(7.45, 7.75, "#2f6f92"); band(7.75, 8.0, "#c8692e"); band(8.0, 8.3, "#2f6f92"); band(8.3, 8.5, "#a87a3a"); band(8.5, 8.8, "#2f6f92"); band(8.8, 8.95, "#c8692e");
    // the canal cut through the rings to the sea (Plato: 300 ft wide, 50 stadia long), north
    g.fillStyle = "#2f6f92"; g.fillRect(c - 0.18 * k, c - 8.95 * k, 0.36 * k, 1.8 * k);
    g.strokeStyle = "rgba(90,80,64,0.35)"; g.lineWidth = 2;
    for (let a = 0; a < 36; a++) { const t = (a / 36) * Math.PI * 2; g.beginPath(); g.moveTo(c + Math.cos(t) * 8.95 * k, c + Math.sin(t) * 8.95 * k); g.lineTo(c + Math.cos(t) * 7.15 * k, c + Math.sin(t) * 7.15 * k); g.stroke(); }
  }, { repeat: false });
  const pad = new T.Mesh(new T.CircleGeometry(PAD.r, 72).rotateX(-Math.PI / 2).translate(PAD.x, I.top + 0.04, PAD.z), std({ map: inlay, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -1 }));
  pad.receiveShadow = true; above.add(pad);
  // the columns: fluted, on square bases; capitals on the standing ones, broken tops on the rest
  const cols = ACRO_COLUMNS.map((c) => ({ ...c, broken: c.top < ACRO.top - 0.01 }));
  const R = ACRO.colR, capH = 0.48;
  const shafts = new T.InstancedMesh(tint(shaftGeo(), 0xf2ede2), marble, cols.length);
  const caps = new T.InstancedMesh(tint(capitalGeo(), 0xeee8db), marble, cols.length);
  const stubs = new T.InstancedMesh(tint(brokenGeo(), 0xe2dbcb), marble, cols.length);
  const M = new T.Matrix4(), Q = new T.Quaternion(), S = new T.Vector3(), P = new T.Vector3(), Yx = new T.Vector3(0, 1, 0);
  let nc = 0, nb = 0;
  const base = I.top + 0.45;
  cols.forEach((c, i) => {
    const shaftTop = c.broken ? c.top - 0.36 * R : c.top - capH * R;
    Q.setFromAxisAngle(Yx, (i * 0.37) % 1);
    M.compose(P.set(c.x, base, c.z), Q, S.set(R, shaftTop - base, R)); shafts.setMatrixAt(i, M);
    if (c.broken) { M.compose(P.set(c.x, shaftTop - 0.05, c.z), Q, S.set(R, R, R)); stubs.setMatrixAt(nb++, M); }
    else { M.compose(P.set(c.x, shaftTop, c.z), new T.Quaternion(), S.set(R, R, R)); caps.setMatrixAt(nc++, M); }
  });
  caps.count = nc; stubs.count = nb;
  for (const m of [shafts, caps, stubs]) { m.castShadow = true; m.receiveShadow = true; m.userData.solid = true; m.name = "acropolis-columns"; above.add(m); }
  const parts = [];
  for (const c of ACRO_COLUMNS) parts.push(boxG(c.x, c.z, 2.1, 2.1, I.top - 0.3, I.top + 0.43));
  // the beam: architrave and a cornice, a little broken at its ends
  for (const b of ACRO_BEAMS) {
    parts.push(boxG(b.x, b.z, b.len - 0.1, 1.45, ACRO.top + 0.01, ACRO.top + 0.62, b.rot));
    parts.push(boxG(b.x, b.z, b.len - 0.3, 1.66, ACRO.top + 0.62, ACRO.top + ACRO.beam.h - 0.02, b.rot));
  }
  mesh(above, merge(parts.map((g) => tileUV(g, 2.5, 1.2))), std({ color: 0xece5d6, map: marbleT, roughness: 0.65 }), { name: "acropolis-stone", solid: true });

  // scrub: low rounded bushes (under 1 m) on the rock round the top,
  // avoiding the pad and the columns
  const spots = [];
  for (let i = 0; i < 700 && spots.length < 70; i++) {
    const a = r() * Math.PI * 2, d = PAD.r + 2.5 + r() * (I.plateau + 2 - PAD.r - 2), x = I.x + Math.cos(a) * d, z = I.z + Math.sin(a) * d;
    const h = world.floorAt(x, z);
    if (h < I.top - 1.5 || ACRO_COLUMNS.some((c) => Math.hypot(c.x - x, c.z - z) < 2.2)) continue;
    spots.push([x, h, z, 0.5 + r() * 0.7]);
  }
  const bush = new T.IcosahedronGeometry(1, 1);
  { const p = bush.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setY(i, Math.max(-0.15, y) * 0.55); p.setX(i, p.getX(i) * (1 + 0.15 * Math.sin(i))); } bush.computeVertexNormals(); }
  const bushes = new T.InstancedMesh(bush, std({ color: 0x5f7240, roughness: 0.95, flatShading: true }), spots.length);
  spots.forEach(([x, h, z, s], i) => { M.compose(P.set(x, h + 0.05, z), Q.setFromAxisAngle(Yx, i), S.set(s, s * (0.8 + 0.4 * ((i * 0.31) % 1)), s * 0.9)); bushes.setMatrixAt(i, M); bushes.setColorAt(i, new T.Color().setHSL(0.2 + 0.05 * ((i * 0.53) % 1), 0.3, 0.3 + 0.08 * ((i * 0.71) % 1))); });
  bushes.castShadow = true; bushes.receiveShadow = true; above.add(bushes);

  // the ring walls: ashlar blocks with a metal sheath along their tops
  // (tin on the inner ring, bronze gone green on the outer), seen above
  // and below the water
  const stone = [], tin = [], bronze = [];
  for (const w of RING_WALLS) {
    const g0 = Math.min(world.floorAt(w.x, w.z), w.top - 1) - 1.2;
    stone.push(tint(tileUV(boxG(w.x, w.z, w.len - 0.08, 2.1, g0, w.top - 0.45, w.rot), 4, 2), 0xd6cdb9));
    (w.ring === 0 ? tin : bronze).push(boxG(w.x, w.z, w.len - 0.02, 2.18, w.top - 0.45, w.top - 0.01, w.rot));
  }
  mesh(both, merge(stone), std({ vertexColors: true, map: ashlarT, roughness: 0.9 }, { caustics: true }), { name: "ring-walls", solid: true });
  mesh(both, merge(tin), std({ color: 0xb9bcbd, roughness: 0.45, metalness: 0.6 }, { caustics: true }), { name: "ring-walls-tin", solid: true });
  mesh(both, merge(bronze), std({ color: 0x5f9a83, roughness: 0.6, metalness: 0.35 }, { caustics: true }), { name: "ring-walls-bronze", solid: true });
}

// ---------------------------------------------------------------- the research boat
// An orange-hulled survey boat moored by the sea stack: a raked bow, the
// wheelhouse forward with its windows and a mast, a davit, the landing
// deck aft (a yellow ring and a cross). Inside its solids.
function drawBoat(root) {
  const B = BOAT, half = B.beam / 2 - 0.08, aft = -B.len / 2 + 2 + 0.05, fwd = B.len / 2 - 0.6;
  // the hull: a plan with a pointed bow, from 1.75 m under the water to the deck
  const shape = new T.Shape();
  shape.moveTo(aft, -half); shape.lineTo(fwd - 7, -half); shape.quadraticCurveTo(fwd - 2, -half * 0.95, fwd, 0); shape.quadraticCurveTo(fwd - 2, half * 0.95, fwd - 7, half); shape.lineTo(aft, half); shape.closePath();
  const hg = new T.ExtrudeGeometry(shape, { depth: B.deck + B.draft - 0.08, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(B.x, -B.draft + 0.04, B.z);
  const hp = hg.attributes.position, hc = new Float32Array(hp.count * 3);
  for (let i = 0; i < hp.count; i++) { const y = hp.getY(i), c = y < 0.15 ? [0.12, 0.14, 0.18] : y < B.deck - 0.35 ? [0.93, 0.42, 0.12] : [0.96, 0.96, 0.94]; hc.set(c, 3 * i); }
  hg.setAttribute("color", new T.BufferAttribute(hc, 3));
  mesh(root, hg, std({ vertexColors: true, roughness: 0.4, metalness: 0.05 }), { name: "boat-hull", solid: true });
  const white = [], dark = [], metal = [];
  white.push(boxG(B.x + 4, B.z, 7.8, 5.6, B.deck - 0.05, 5.3));                    // the wheelhouse
  dark.push(boxG(B.x + 4, B.z, 7.9, 5.7, 3.7, 4.6));                                // its window band
  white.push(boxG(B.x + 4, B.z, 7.96, 5.76, 5.25, 5.38));                             // its roof edge
  metal.push(boxG(B.x + 5, B.z, 0.3, 0.3, 5.3, 9.5));                               // the mast
  metal.push(boxG(B.x + 5, B.z, 0.25, 2.2, 8.2, 8.35));                             // its yard (radar)
  metal.push(boxG(B.x - 1.6, B.z + B.beam / 2 - 0.9, 0.5, 0.5, B.deck, 6.1));       // the davit's post
  metal.push(boxG(B.x - 1.6, B.z + B.beam / 2 - 0.9, 0.35, 0.35, 5.8, 6.1));
  // the landing deck: a raised platform on short legs
  const Pd = B.pad;
  white.push(boxG(B.x + Pd.u, B.z, Pd.w - 0.1, Pd.d - 0.1, Pd.top - 0.3, Pd.top - 0.02));
  for (const [du, dv] of [[-4, -2.9], [-4, 2.9], [4, -2.9], [4, 2.9]]) metal.push(boxG(B.x + Pd.u + du, B.z + dv, 0.3, 0.3, B.deck, Pd.top - 0.3));
  mesh(root, merge(white), std({ color: 0xf4f4f1, roughness: 0.4 }), { name: "boat-decks", solid: true });
  mesh(root, merge(dark), std({ color: 0x1c2733, roughness: 0.12, metalness: 0.5 }), { name: "boat-glass", solid: true });
  mesh(root, merge(metal), std({ color: 0x8a9096, roughness: 0.5, metalness: 0.6 }), { name: "boat-metal", solid: true });
  // the landing mark
  const mark = canvasTex(256, 256, (g, w) => {
    g.fillStyle = "#3a4a57"; g.fillRect(0, 0, w, w);
    g.strokeStyle = "#f2c14e"; g.lineWidth = 12; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 22, 0, 7); g.stroke();
    g.fillStyle = "#ffffff"; g.fillRect(w * 0.33, w * 0.27, 16, w * 0.46); g.fillRect(w * 0.67 - 16, w * 0.27, 16, w * 0.46); g.fillRect(w * 0.33, w * 0.47, w * 0.34, 15);
  }, { repeat: false });
  const disc = new T.Mesh(new T.PlaneGeometry(Pd.d - 0.3, Pd.d - 0.3).rotateX(-Math.PI / 2).rotateY(Math.PI / 2).translate(B.x + Pd.u, Pd.top + 0.005, B.z), std({ map: mark, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -1 }));
  root.add(disc);
}

// ---------------------------------------------------------------- Atlantis
function drawRuins(root, world, marbleT, ashlarT) {
  const marble = std({ vertexColors: true, map: marbleT, roughness: 0.72 }, { caustics: true });
  const stone = std({ vertexColors: true, map: ashlarT, roughness: 0.9 }, { caustics: true });
  const frieze = std({ vertexColors: true, map: friezeTex(), roughness: 0.75 }, { caustics: true });
  const r = seeded(4242);
  // weathering: sea-stained white, greener toward the top (algae)
  const aged = (g, base = 0xeae4d6) => {
    const p = g.attributes.position, c = new Float32Array(p.count * 3), b = new T.Color(base);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), up = Math.min(1, Math.max(0, (y - FLOOR) / 26)), n = 0.06 * noise3(p.getX(i) / 3, y / 3, p.getZ(i) / 3);
      c[3 * i] = b.r * (0.78 + 0.12 * up) + n; c[3 * i + 1] = b.g * (0.82 + 0.14 * up) + n; c[3 * i + 2] = b.b * (0.8 + 0.08 * up) + n;
    }
    g.setAttribute("color", new T.BufferAttribute(c, 3));
    return g;
  };
  const blocks = [], walls = [], friezes = [];
  // --- the temple
  const Tm = TEMPLE;
  for (const [w, d, top] of [[72, 44, FLOOR + 1], [68, 40, FLOOR + 2], [64, 36, Tm.stylobate]]) blocks.push(aged(tileUV(boxG(Tm.x, Tm.z, w - 0.05, d - 0.05, FLOOR - 1.5, top - 0.02), 3, 1.1)));
  // beams: architrave (narrower), frieze (triglyphs), cornice (wider) inside each 3.2 m solid
  const beam = (x, z, w, d, alongX) => {
    const W = alongX ? w : 2.4, D = alongX ? 2.4 : d;
    blocks.push(aged(boxG(x, z, alongX ? w - 0.1 : 2.3, alongX ? 2.3 : d - 0.1, Tm.colTop, Tm.colTop + 1.5)));
    friezes.push(aged(tileUV(boxG(x, z, W - 0.1, D - 0.1, Tm.colTop + 1.5, Tm.colTop + 2.9), 5.27, 1.4)));
    blocks.push(aged(boxG(x, z, alongX ? w - 0.05 : 3.1, alongX ? 3.1 : d - 0.05, Tm.colTop + 2.9, Tm.entTop - 0.02)));
  };
  beam(40, tz(-485), 61.5, 3.2, true); beam(19.6, tz(-455), 20.7, 3.2, true); beam(58.5, tz(-455), 24.5, 3.2, true);
  beam(11, tz(-470), 3.2, 33.2, false); beam(69, tz(-470), 3.2, 33.2, false);
  // the gables: a triangle 33 m wide, 5.3 m high (east), the west one broken
  const gable = (x, full) => {
    const hgt = full ? 5.25 : 1.68, top = full ? 0 : 11.2;
    const s = new T.Shape(); s.moveTo(-16.45, 0); s.lineTo(16.45, 0); if (full) s.lineTo(0, hgt); else { s.lineTo(top, hgt); s.lineTo(-top, hgt); } s.closePath();
    const g = new T.ExtrudeGeometry(s, { depth: 2.6, bevelEnabled: false }).translate(0, 0, -1.3).rotateY(Math.PI / 2).translate(x, Tm.entTop + 0.01, Tm.z);
    blocks.push(aged(g));
  };
  gable(69, true); gable(11, false);
  // the inner room's walls (ashlar), as their solids
  for (const b of world.buildings.filter((x) => x.kind === "temple" && x.w > 0 && x.h <= -27 + 1e-6 && x.h > Tm.stylobate && x.y0 === undefined && (x.w === 1.4 || x.d === 1.4))) walls.push(aged(tileUV(boxG(b.x, b.z, b.w - 0.05, b.d - 0.05, Tm.stylobate - 0.5, b.h - 0.02), 4, 2), 0xe2dccb));
  // --- the columns (instanced): shafts, capitals, broken tops
  const cols = [];      // { x, z, base, top, r, broken }
  for (const c of TEMPLE_COLUMNS) cols.push({ x: c.x, z: c.z, base: Tm.stylobate, top: c.top, r: c.r ?? 1.1, broken: c.top < Tm.colTop - 0.01 });
  for (const c of AVENUE_COLUMNS) cols.push({ x: c.x, z: c.z, base: FLOOR + 1.2, top: c.top, r: 0.85, broken: c.top < FLOOR + 12.9 });
  for (const s of [-1, 1]) cols.push({ x: PORTAL.x, z: PORTAL.z + s * (PORTAL.gap / 2 + 1.1), base: FLOOR - 1, top: PORTAL.top, r: 1.05, broken: false });
  for (const c of STOA_COLUMNS) cols.push({ x: c.x, z: c.z, base: FLOOR + 0.6, top: c.top, r: STOA.r, broken: c.broken });
  for (let i = 0; i < THOLOS.n; i++) { const a = (i / THOLOS.n) * Math.PI * 2; cols.push({ x: THOLOS.x + Math.cos(a) * THOLOS.colR, z: THOLOS.z + Math.sin(a) * THOLOS.colR, base: FLOOR + 1, top: THOLOS.colTop, r: 0.6, broken: false }); }
  const capH = 0.48;   // a capital's height per metre of radius
  const shafts = new T.InstancedMesh(tint(shaftGeo(), 0xe9e3d5), marble, cols.length);
  const caps = new T.InstancedMesh(tint(capitalGeo(), 0xe4ddcd), marble, cols.length);
  const stubs = new T.InstancedMesh(tint(brokenGeo(), 0xd9d1bf), marble, cols.length);
  const M = new T.Matrix4(), Q = new T.Quaternion(), S = new T.Vector3(), P = new T.Vector3(), Yx = new T.Vector3(0, 1, 0);
  let nc = 0, nb = 0;
  cols.forEach((c, i) => {
    const shaftTop = c.broken ? c.top - 0.36 * c.r : c.top - capH * c.r;
    Q.setFromAxisAngle(Yx, (i * 0.37) % 1);
    M.compose(P.set(c.x, c.base, c.z), Q, S.set(c.r, shaftTop - c.base, c.r)); shafts.setMatrixAt(i, M);
    if (c.broken) { M.compose(P.set(c.x, shaftTop - 0.05, c.z), Q, S.set(c.r, c.r, c.r)); stubs.setMatrixAt(nb++, M); }
    else { M.compose(P.set(c.x, shaftTop, c.z), new T.Quaternion(), S.set(c.r, c.r, c.r)); caps.setMatrixAt(nc++, M); }
  });
  caps.count = nc; stubs.count = nb;
  // marble colour, a little greener up high
  shafts.instanceColor = new T.InstancedBufferAttribute(new Float32Array(cols.length * 3).fill(1), 3);
  cols.forEach((c, i) => { const k = 0.82 + 0.18 * ((i * 0.618) % 1); shafts.instanceColor.setXYZ(i, 0.92 * k, 0.93 * k, 0.86 * k); });
  for (const m of [shafts, caps, stubs]) { m.castShadow = true; m.receiveShadow = true; m.userData.solid = true; m.name = "columns"; root.add(m); }
  // avenue column bases, the fallen shafts as drums on the ground
  for (const c of AVENUE_COLUMNS) blocks.push(aged(boxG(c.x, c.z, 2.5, 2.5, FLOOR - 0.5, FLOOR + 1.18)));
  const drums = [];
  for (const f of FALLEN_COLUMNS) {
    blocks.push(aged(boxG(f.x, f.z - Math.sign(f.z - AVENUE.z) * 7, 2.3, 2.3, FLOOR - 0.5, FLOOR + 2.35)));    // the stump
    const dir = Math.sign(f.z - AVENUE.z), s0 = f.z - dir * 5.05;
    for (let k = 0; k < 5; k++) {
      const zc = s0 + dir * (1.2 + k * 2.4), g = shaftGeo().scale(0.84, 2.3, 0.84).translate(0, -1.15, 0).rotateX(Math.PI / 2).rotateY((r() - 0.5) * 0.12).rotateZ(r() * 6.28);
      drums.push(aged(g.translate(f.x + (r() - 0.5) * 0.15, FLOOR + 0.86, zc)));
    }
  }
  // the avenue's paving and the gateway
  {
    const A = AVENUE, w = A.x1 - A.x0 + 10;
    blocks.push(aged(tileUV(boxG((A.x0 + A.x1) / 2 + 5, A.z, w - 0.1, 29.9, FLOOR - 1, FLOOR + 0.33), 3, 3), 0xd8d0bf));
    const G = GATEWAY, half = G.open / 2;
    for (const s of [-1, 1]) {
      const zc = G.z + s * (half + 4);
      blocks.push(aged(tileUV(boxG(G.x, zc, G.w - 0.1, 7.9, FLOOR - 1, G.top - 1.2), 2, 1.5)));
      blocks.push(aged(boxG(G.x, zc, G.w - 0.02, 7.98, G.top - 1.2, G.top - 0.02)));                   // the pier's cap
    }
    blocks.push(aged(boxG(G.x, G.z, G.w - 0.4, G.open + 15.6, G.top, G.top + 1.6)));
    friezes.push(aged(tileUV(boxG(G.x, G.z, G.w - 0.2, G.open + 15.8, G.top + 1.6, G.lintel - 0.02), 5.3, 2.4)));
    // the pediment: a triangle 28 m wide rising 5 m (at the upper step's
    // foot its half width is 7, inside that step's 7.5)
    {
      const sh = new T.Shape(); sh.moveTo(-13.95, 0); sh.lineTo(13.95, 0); sh.lineTo(0, 4.95); sh.closePath();
      blocks.push(aged(new T.ExtrudeGeometry(sh, { depth: G.w - 0.6, bevelEnabled: false }).translate(0, 0, -(G.w - 0.6) / 2).rotateY(Math.PI / 2).translate(G.x, G.lintel + 0.01, G.z)));
      blocks.push(aged(boxG(G.x, G.z, G.w - 0.05, 27.9, G.lintel, G.lintel + 0.45)));          // its cornice
    }
    // engaged half columns on the piers' faces, to the lintel
    for (const s2 of [-1, 1]) for (const fx of [-1, 1]) for (const dz of [-2.2, 2.2]) {
      const zc = G.z + s2 * (half + 4) + dz, xc = G.x + fx * (G.w / 2 - 0.05);
      blocks.push(aged(new T.CylinderGeometry(0.62, 0.68, G.top - 1.2 - FLOOR, 16, 1, false, 0, Math.PI).rotateY(fx > 0 ? 0 : Math.PI).translate(xc, (G.top - 1.2 + FLOOR) / 2, zc)));
    }
  }
  // the god in his temple, the kouroi along the avenue, the fallen giant
  const figs = [];
  {
    const Pz = POSEIDON;
    blocks.push(aged(boxG(Pz.x, Pz.z, 5.1, 5.1, Tm.stylobate - 0.5, Pz.plinth - 0.02)));
    // 13 m tall, facing the door (east), the trident in his right hand
    figs.push(aged(fitBox(figureGeo({ raised: true }), Pz.x - 1.65, Pz.x + 1.65, Pz.plinth, Pz.top - 0.03, Pz.z - 2.05, Pz.z + 2.05), 0xe6e0d0));
    const tr = POSEIDON.trident;
    figs.push(aged(new T.CylinderGeometry(0.22, 0.22, tr.top - 0.6 - -33, 8).translate(tr.x, (-33 + tr.top - 0.6) / 2, tr.z), 0xb89b5e));
    for (const dz of [-1.2, 0, 1.2]) figs.push(aged(new T.ConeGeometry(0.22, 1.6, 6).translate(tr.x, tr.top - 0.85, tr.z + dz), 0xb89b5e));
    figs.push(aged(boxG(tr.x, tr.z, 0.3, 2.8, tr.top - 1.8, tr.top - 1.45), 0xb89b5e));
  }
  for (const s of STATUES) {
    blocks.push(aged(boxG(s.x, s.z, 2.5, 2.5, FLOOR - 0.5, FLOOR + 2.18)));
    if (s.fallen) figs.push(aged(fitBox(figureGeo().rotateZ(-Math.PI / 2), s.x + 1.3, s.x + 9.1, FLOOR - 0.2, FLOOR + 1.55, s.z + 0.45, s.z + 2.55)));
    else figs.push(aged(fitBox(figureGeo().rotateY(s.face > 0 ? -Math.PI / 2 : Math.PI / 2), s.x - 0.88, s.x + 0.88, FLOOR + 2.2, FLOOR + 9.78, s.z - 0.68, s.z + 0.68)));
  }
  {
    // the toppled colossus: 40 m of figure lying along x, face up
    // (inside all three of its solids: the legs' box is the narrowest and lowest)
    figs.push(aged(fitBox(figureGeo().rotateZ(-Math.PI / 2), FALLEN.x0 - 1.7, FALLEN.x1 - 2.3, FLOOR - 0.5, FLOOR + 3.9, FALLEN.z - 3.5, FALLEN.z + 3.5), 0xe2dccc));
    // a colossal head on its side, by the gateway
    const C = COLOSSUS;
    const head = [];
    // the skull and face (facing +x): an egg, a jaw, cheeks
    head.push(new T.SphereGeometry(1, 32, 24).scale(0.92, 1.12, 0.84).translate(-0.08, 0.1, 0));
    head.push(new T.SphereGeometry(0.62, 24, 16).scale(1.05, 0.8, 1.1).translate(0.22, -0.55, 0));
    // brow ridge, eyes set under it (heavy lids), a straight Greek nose, lips, chin
    head.push(boxG(0.78, 0, 0.16, 1.2, 0.3, 0.44).rotateZ(-0.15));
    for (const s of [-1, 1]) { head.push(new T.SphereGeometry(0.15, 14, 10).scale(0.6, 0.8, 1.3).translate(0.78, 0.16, s * 0.3)); head.push(new T.SphereGeometry(0.17, 12, 8).scale(0.7, 0.45, 1.2).translate(0.8, 0.27, s * 0.3)); }
    head.push(new T.CylinderGeometry(0.03, 0.15, 0.62, 3).rotateZ(-0.2).translate(0.92, -0.02, 0));
    head.push(new T.SphereGeometry(0.14, 12, 8).scale(0.6, 0.35, 1.5).translate(0.9, -0.42, 0));
    head.push(new T.SphereGeometry(0.12, 12, 8).scale(0.6, 0.32, 1.4).translate(0.88, -0.53, 0));
    head.push(new T.SphereGeometry(0.2, 14, 10).scale(0.8, 0.7, 1).translate(0.72, -0.86, 0));
    for (const s of [-1, 1]) head.push(new T.SphereGeometry(0.2, 10, 8).scale(0.5, 1.2, 0.4).translate(-0.1, 0.05, s * 0.84));       // ears
    // the hair: a cap of curls; the beard: a fringe of them under the jaw
    for (let a = 0; a < 26; a++) { const th = (a / 26) * Math.PI * 2, ph = 0.25 + (a % 3) * 0.28; head.push(new T.SphereGeometry(0.2, 8, 6).translate(-0.2 + Math.cos(th) * 0.75 * Math.cos(ph) - 0.15, 0.55 + Math.sin(ph) * 0.62, Math.sin(th) * 0.78 * Math.cos(ph))); }
    for (let a = 0; a < 12; a++) { const th = -1.3 + (a / 11) * 2.6; head.push(new T.SphereGeometry(0.16, 8, 6).translate(0.42 + Math.cos(th) * 0.28, -0.95 - Math.abs(Math.sin(th * 2)) * 0.12, Math.sin(th) * 0.55)); }
    // on its right cheek, face toward the gateway, sunk a quarter into the silt
    const hg = fitBox(merge(head).rotateX(Math.PI / 2 - 0.12).rotateY(-0.8), C.x - (C.size + 1) / 2, C.x + (C.size + 1) / 2, FLOOR - 2.2, FLOOR + C.size - 0.05, C.z - C.size / 2, C.z + C.size / 2);
    figs.push(aged(hg, 0xd8cfbc));
  }
  // --- the rotunda, the tholos, the shrine
  {
    const R = ROTUNDA;
    const drum = new T.CylinderGeometry(R.r - 0.05, R.r + 0.25, R.drumTop - FLOOR + 1, 48, 1, true).translate(R.x, (R.drumTop + FLOOR - 1) / 2, R.z);
    { const uv = drum.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * 2 * Math.PI * R.r) / 4, (uv.getY(i) * (R.drumTop - FLOOR + 1)) / 2); }
    walls.push(aged(drum, 0xe6dfcf));
    walls.push(aged(new T.CylinderGeometry(R.r + 0.35, R.r + 0.35, 1.0, 48).translate(R.x, R.drumTop - 0.5, R.z)));
    // the dome: ribbed (16 ribs)
    const dome = new T.SphereGeometry(R.r - 0.05, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2);
    const p = dome.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 - 0.012 * Math.abs(Math.sin(a * 8)); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
    dome.computeVertexNormals();
    blocks.push(aged(dome.translate(R.x, R.drumTop, R.z), 0xcfd9cf));
    blocks.push(aged(new T.CylinderGeometry(2.4, 2.5, 3.0, 16).translate(R.x, R.drumTop + R.r + 0.5, R.z)));
    blocks.push(aged(new T.ConeGeometry(2.55, 1.18, 16).translate(R.x, R.drumTop + R.r + 2.6, R.z)));
    const Th = THOLOS;
    blocks.push(aged(new T.CylinderGeometry(Th.r + 1.5, Th.r + 1.55, 2, 40).translate(Th.x, FLOOR, Th.z)));
    blocks.push(aged(new T.CylinderGeometry(Th.r + 0.4, Th.r + 0.4, 1.28, 40).translate(Th.x, Th.colTop + 0.64, Th.z)));
    blocks.push(aged(new T.ConeGeometry(Th.r * 0.85 + 0.4, 3.9, 40).translate(Th.x, Th.colTop + 1.3 + 1.95, Th.z), 0xcfc7b0));
    const D = DOME;
    blocks.push(aged(tileUV(boxG(D.x, D.z, 2 * D.half - 0.05, 2 * D.half - 0.05, FLOOR - 0.5, D.baseTop - 0.02), 3.5, 2)));
    blocks.push(aged(new T.SphereGeometry(D.r - 0.05, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2).translate(D.x, D.baseTop, D.z), 0xd9e0d2));
  }
  // --- the stoa: its stepped floor and the half of its roof still standing
  {
    const zc = (STOA.zs[0] + STOA.zs[1]) / 2, R = STOA.roof;
    blocks.push(aged(tileUV(boxG((STOA.x0 + STOA.x1) / 2, zc, STOA.x1 - STOA.x0 + 5.9, 17.9, FLOOR - 1, FLOOR + 0.58), 3, 3)));
    blocks.push(aged(boxG((R.x0 + R.x1) / 2, zc, R.x1 - R.x0 - 0.1, 13.6, R.y0, R.y0 + 0.8)));
    friezes.push(aged(tileUV(boxG((R.x0 + R.x1) / 2, zc, R.x1 - R.x0 - 0.2, 13.4, R.y0 + 0.8, R.h - 0.35), 4, 0.9)));
    blocks.push(aged(boxG((R.x0 + R.x1) / 2, zc, R.x1 - R.x0 - 0.05, 14.4, R.h - 0.35, R.h - 0.02)));
  }
  // --- the cave's portal: a lintel with a trident carved on it
  blocks.push(aged(boxG(PORTAL.x, PORTAL.z, 3.3, PORTAL.gap + 5.9, PORTAL.top, PORTAL.lintel - 0.02)));
  // --- ruined houses: ashlar walls, broken at uneven heights
  for (const h of HOUSES) for (const w of h.walls) {
    const g = tileUV(boxG(w.x, w.z, w.w - 0.04, w.d - 0.04, FLOOR - 0.6, w.h - 0.02), 4, 2);
    // a ragged top: lower some of the top corners a little (inside the solid)
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > w.h - 0.1) p.setY(i, w.h - 0.02 - Math.abs(noise2(p.getX(i) * 0.7, p.getZ(i) * 0.7)) * 0.9);
    g.computeVertexNormals();
    walls.push(aged(g, 0xd6ccb8));
  }
  mesh(root, merge(blocks), marble, { name: "atlantis-marble", solid: true });
  mesh(root, merge(walls), stone, { name: "atlantis-walls", solid: true });
  mesh(root, merge(friezes), frieze, { name: "atlantis-frieze", solid: true });
  mesh(root, merge(figs), std({ vertexColors: true, map: marbleT, roughness: 0.6 }, { caustics: true }), { name: "atlantis-statues", solid: true });
  mesh(root, merge(drums), marble, { name: "atlantis-drums", solid: true });
  // rubble: small blocks scattered round the ruins (under 1.2 m: scenery)
  const rub = [];
  for (let i = 0; i < 420; i++) {
    const x = -50 + r() * 250, z = -440 + r() * 170;
    if (trenchSD(x, z) > -10 || world.solidAt(x, FLOOR + 1.5, z, 1.2) || Math.abs(z - AVENUE.z) < 9 && x > 60) continue;
    const s = 0.3 + r() * 0.8, g = boxG(0, 0, s * (1 + r()), s, 0, s * (0.6 + r() * 0.4), r() * 3);
    rub.push(aged(g.translate(x, world.floorAt(x, z) - 0.1, z)));
  }
  mesh(root, merge(rub), stone);
}

// ---------------------------------------------------------------- the rock mount and its cave
function drawMount(root, world, time) {
  const R = world.sea.rock;
  const net = surfaceNets(R);
  const n = net.positions.length / 3;
  // colour: grey-brown rock, algae and sponge colour on faces that look up
  // in the open, dark where the rock closes overhead (baked occlusion:
  // the share of 26 directions that reach open water within 9 m)
  const col = new Float32Array(n * 3), uv = new Float32Array(n * 2), glow = new Float32Array(n * 2);
  const dirs = [];
  for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) for (const dz of [-1, 0, 1]) if (dx || dy || dz) { const L = Math.hypot(dx, dy, dz); dirs.push([dx / L, dy / L, dz / L]); }
  for (let i = 0; i < n; i++) {
    const x = net.positions[3 * i], y = net.positions[3 * i + 1], z = net.positions[3 * i + 2];
    const nx = net.normals[3 * i], ny = net.normals[3 * i + 1], nz = net.normals[3 * i + 2];
    let open = 0;
    for (const [dx, dy, dz] of dirs) {
      if (dx * nx + dy * ny + dz * nz < -0.2) continue;
      let free = true;
      for (const s of [2.2, 5, 9]) if (R.solidAt(x + nx * 1.2 + dx * s, y + ny * 1.2 + dy * s, z + nz * 1.2 + dz * s)) { free = false; break; }
      if (free) open++;
    }
    const ao = Math.min(1, open / 13);
    const up = Math.max(0, ny), nzz = noise3(x / 4, y / 4, z / 4);
    let c = [0.46 + 0.05 * nzz, 0.43 + 0.04 * nzz, 0.38 + 0.03 * nzz];
    const algae = up * ao * (0.6 + 0.4 * noise2(x / 6, z / 6));
    c = [c[0] * (1 - algae * 0.35) + 0.18 * algae, c[1] * (1 - algae * 0.1) + 0.22 * algae, c[2] * (1 - algae * 0.4) + 0.08 * algae];
    const k = 0.18 + 0.82 * ao * ao;
    col[3 * i] = c[0] * k; col[3 * i + 1] = c[1] * k; col[3 * i + 2] = c[2] * k;
    // a cheap triplanar: project on the plane the normal faces most
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    if (ay >= ax && ay >= az) { uv[2 * i] = x / 6; uv[2 * i + 1] = z / 6; } else if (ax >= az) { uv[2 * i] = z / 6; uv[2 * i + 1] = y / 6; } else { uv[2 * i] = x / 6; uv[2 * i + 1] = y / 6; }
    // bioluminescence: patches of glowing growth on the walls inside the
    // cave and round its mouth (teal, some violet), where the rock is shut in
    if (y < -14) {
      const { d, s: along } = polylineDist3(x, y, z, CAVE_LINE);
      // (none where the passage narrows: the funnel, the squeeze, the shaft's foot,
      // where the camera rides close to the wall and the dots would fill the view)
      if (d < 16 && caveRadius(along) > 6.4) {
        // (a smooth mask: where colonies grow; the dots themselves are drawn per pixel)
        const g = smoothstep(-0.15, 0.45, noise3(x / 5, y / 5, z / 5)) * (1 - smoothstep(10, 16, d)) * (0.3 + 0.7 * (1 - ao));
        glow[2 * i] = g; glow[2 * i + 1] = smoothstep(0.1, 0.4, noise3(x / 11 + 7, y / 11, z / 11));
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(net.positions, 3));
  g.setAttribute("normal", new T.BufferAttribute(net.normals, 3));
  g.setAttribute("color", new T.BufferAttribute(col, 3));
  g.setAttribute("uv", new T.BufferAttribute(uv, 2));
  g.setAttribute("aGlow", new T.BufferAttribute(glow, 2));
  // in 40 m chunks (by each triangle's centre), sharing the vertex data,
  // so the camera and the sun's shadow camera cull it piece by piece
  const rockMat = std({ vertexColors: true, map: rockTex(), roughness: 0.95 }, { caustics: true });
  patch(rockMat, "cave-glow", {
    uniforms: { uTime: time },
    vHead: "attribute vec2 aGlow; varying vec2 vGlow; varying vec3 vGW;",
    vBegin: "vGlow = aGlow; vGW = transformed;",
    fHead: "uniform float uTime; varying vec2 vGlow; varying vec3 vGW;",
    // bioluminescent colonies: round dots on a jittered 3-D grid (two
    // sizes), each twinkling on its own, where the mask allows
    fEmissive: `if (vGlow.x > 0.01) {
      float acc = 0.0;
      for (int k = 0; k < 2; k++) {
        float sc = k == 0 ? 2.2 : 5.5;
        vec3 q = vGW * sc, c = floor(q), f = fract(q);
        vec3 h = fract(sin(vec3(dot(c, vec3(127.1, 311.7, 74.7)), dot(c, vec3(269.5, 183.3, 246.1)), dot(c, vec3(113.5, 271.9, 124.6)))) * 43758.5);
        float on = step(k == 0 ? 0.55 : 0.35, h.x), r = length(f - 0.25 - 0.5 * h);
        acc += on * smoothstep(0.3, 0.08, r) * (0.55 + 0.45 * sin(uTime * (0.8 + h.y * 2.0) + h.z * 30.0)) * (k == 0 ? 1.0 : 0.7);
      }
      totalEmissiveRadiance += mix(vec3(0.15, 1.0, 0.8), vec3(0.65, 0.4, 1.0), vGlow.y) * vGlow.x * acc * 0.9;
    }`,
  });
  const bins = new Map(), I = net.indices, Pp = net.positions;
  for (let t = 0; t < I.length; t += 3) {
    const cx = (Pp[3 * I[t]] + Pp[3 * I[t + 1]] + Pp[3 * I[t + 2]]) / 3, cz = (Pp[3 * I[t] + 2] + Pp[3 * I[t + 1] + 2] + Pp[3 * I[t + 2] + 2]) / 3;
    const k = `${Math.floor(cx / 40)},${Math.floor(cz / 40)}`;
    if (!bins.has(k)) bins.set(k, []);
    bins.get(k).push(I[t], I[t + 1], I[t + 2]);
  }
  for (const idx of bins.values()) {
    const cg = new T.BufferGeometry();
    for (const n of ["position", "normal", "color", "uv", "aGlow"]) cg.setAttribute(n, g.attributes[n]);
    cg.setIndex(idx);
    const box = new T.Box3(), v = new T.Vector3();
    for (const i of idx) box.expandByPoint(v.fromArray(Pp, 3 * i));
    cg.boundingBox = box; cg.boundingSphere = box.getBoundingSphere(new T.Sphere());
    mesh(root, cg, rockMat, { name: "mount" });
  }
  // the lost diver's guideline: a yellow line along the floor from the
  // portal toward the squeeze, broken before it (where they lost it)
  // (thin scenery, not solid)
  {
    const pts = [], line = CAVE_LINE.slice(1, CAVE_LINE.findIndex((p) => p.tag === "squeeze") + 1);
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i], b = line[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), ux = -(b.z - a.z) / L, uz = (b.x - a.x) / L;
      for (let t = 0; t < L; t += 2) {
        const x = a.x + ((b.x - a.x) * t) / L + ux * 2.6, z = a.z + ((b.z - a.z) * t) / L + uz * 2.6, yc = a.y + ((b.y - a.y) * t) / L;
        pts.push(new T.Vector3(x, Math.min(world.groundHeight(x, z, yc) + 0.35, yc - 2.5), z));
      }
    }
    const ch = CAVE_LINE.find((p) => p.tag === "squeeze");
    const near = pts.map((p, i) => [i, Math.hypot(p.x - ch.x, p.z - ch.z)]).sort((a, b) => a[1] - b[1])[0][0];
    const lineMat = std({ color: 0xf2d24a, emissive: 0xc9a520, emissiveIntensity: 0.7, roughness: 0.6 }, { caustics: true });
    for (const part of [pts.slice(0, near - 1), pts.slice(near + 2)]) {
      if (part.length < 2) continue;
      mesh(root, new T.TubeGeometry(new T.CatmullRomCurve3(part), part.length * 3, 0.06, 5, false), lineMat, { cast: false, name: "guideline" });
    }
  }
  // glowing plankton in the chamber (a faint blue-green shimmer)
  const NG = 400, pts = new Float32Array(NG * 3), rr = seeded(5150);
  for (let i = 0; i < NG; i++) {
    // anywhere along the cave (the portal to the shaft's foot), mostly near the walls
    let x, y, z, k = 0;
    do {
      const seg = 1 + Math.floor(rr() * 4), a = CAVE_LINE[seg], b = CAVE_LINE[seg + 1], f = rr();
      x = a.x + (b.x - a.x) * f + (rr() - 0.5) * 18; y = a.y + (b.y - a.y) * f + (rr() - 0.5) * 14; z = a.z + (b.z - a.z) * f + (rr() - 0.5) * 18; k++;
    } while (k < 30 && (R.solidAt(x, y, z) || !R.solidAt(x, y, z, 2.2) || caveRadius(polylineDist3(x, y, z, CAVE_LINE).s) < 6.4));
    pts[3 * i] = x; pts[3 * i + 1] = y; pts[3 * i + 2] = z;
  }
  const pg = new T.BufferGeometry(); pg.setAttribute("position", new T.BufferAttribute(pts, 3));
  const glowT = canvasTex(32, 32, (c, w) => { const gr = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, "rgba(160,255,230,1)"); gr.addColorStop(1, "rgba(160,255,230,0)"); c.fillStyle = gr; c.fillRect(0, 0, w, w); }, { repeat: false });
  const lights = new T.Points(pg, new T.PointsMaterial({ map: glowT, size: 0.16, transparent: true, depthWrite: false, blending: T.AdditiveBlending, color: 0x6fe8d0, opacity: 0.6, fog: false }));
  lights.name = "plankton";
  root.add(lights);
}

// ---------------------------------------------------------------- life: coral, kelp, sea grass, fish, rays
function drawLife(root, both, world, updaters, time) {
  const r = seeded(808);
  const sway = (mat, amp, freq) => {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = time;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;").replace("#include <begin_vertex>", `#include <begin_vertex>
        { float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23; float k = position.y * position.y;
          transformed.x += sin(uTime * ${freq.toFixed(2)} + ph + position.y * 1.7) * ${amp.toFixed(3)} * k;
          transformed.z += cos(uTime * ${(freq * 0.8).toFixed(2)} + ph * 1.3 + position.y * 1.3) * ${amp.toFixed(3)} * k; }`);
    };
    mat.customProgramCacheKey = () => "sway" + amp + freq;
    return mat;
  };
  const M = new T.Matrix4(), Q = new T.Quaternion(), S = new T.Vector3(), P = new T.Vector3(), Y = new T.Vector3(0, 1, 0);
  const nearCave = (x, y, z, pad) => { for (const p of CAVE_LINE) if (Math.hypot(x - p.x, y - p.y, z - p.z) < pad) return true; return false; };
  // where a soft thing may stand: under water, not on the avenue's
  // centre, the cave's line or the take-off; on whatever is there
  const spot = (x, z) => {
    const g = world.groundHeight(x, z);
    if (g > SEA_LEVEL - 2.5 || nearCave(x, g, z, 12)) return null;
    return g;
  };

  // --- coral (four kinds, instanced, coloured per head)
  const branch = (() => {
    const parts = [];
    const grow = (x, y, z, dx, dy, dz, len, rad, depth) => {
      const g = new T.CylinderGeometry(rad * 0.7, rad, len, 5, 1, true);
      g.translate(0, len / 2, 0).applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(dx, dy, dz).normalize())).translate(x, y, z);
      parts.push(g);
      if (depth >= 2) { parts.push(new T.IcosahedronGeometry(rad * 1.1, 0).translate(x + dx * len, y + dy * len, z + dz * len)); return; }
      for (let k = 0; k < 3; k++) { const a = k * 2.1 + depth; grow(x + dx * len, y + dy * len, z + dz * len, dx + Math.cos(a) * 0.6, dy + 0.4, dz + Math.sin(a) * 0.6, len * 0.72, rad * 0.7, depth + 1); }
    };
    grow(0, 0, 0, 0, 1, 0, 0.45, 0.11, 0);
    return merge(parts);
  })();
  const brain = (() => { const g = new T.IcosahedronGeometry(0.5, 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.06 * Math.sin(x * 22 + Math.sin(z * 19) * 2); p.setXYZ(i, x * k, Math.max(-0.05, y * 0.62 * k), z * k); } g.computeVertexNormals(); return g; })();
  // plate coral: a wavy, slightly cupped disc lying on the bottom
  const table = (() => { const g = new T.CircleGeometry(0.8, 24, 0, Math.PI * 2).rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z); p.setY(i, 0.12 + 0.18 * r + 0.06 * Math.sin(Math.atan2(z, x) * 7)); } g.computeVertexNormals(); return g; })();
  const tubes = merge([0, 1, 2, 3, 4].map((k) => new T.CylinderGeometry(0.07, 0.06, 0.4 + (k % 3) * 0.25, 6, 1, true).translate(Math.cos(k * 1.3) * 0.12, (0.4 + (k % 3) * 0.25) / 2, Math.sin(k * 1.3) * 0.12)));
  // a sea fan: a lattice of branches on a gently curved sheet (alpha-tested)
  const fan = (() => { const g = new T.PlaneGeometry(1.5, 1.2, 6, 1).translate(0, 0.6, 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, 0.12 * Math.cos(p.getX(i) * 1.6)); g.computeVertexNormals(); return g; })();
  // a sea anemone: a stubby column and a crown of tentacles (they sway)
  const anemone = (() => {
    const parts = [tint(new T.CylinderGeometry(0.2, 0.24, 0.3, 8, 1, true).translate(0, 0.15, 0), 0x8a5a7a)];
    for (let k = 0; k < 20; k++) {
      const a = k * 2.4, d = 0.05 + 0.14 * Math.sqrt((k % 10) / 10), lean = 0.3 + 0.9 * (d / 0.19);
      const g = new T.ConeGeometry(0.032, 0.42, 4, 1).translate(0, 0.21, 0).rotateZ(-lean * 0.6).rotateY(-a).translate(Math.cos(a) * d, 0.3, Math.sin(a) * d);
      const q = g.attributes.position, c = new Float32Array(q.count * 3);
      for (let i = 0; i < q.count; i++) { const h = Math.min(1, Math.max(0, (q.getY(i) - 0.3) / 0.4)); c.set([0.7 + 0.3 * h, 0.7 + 0.3 * h, 0.7 + 0.3 * h], 3 * i); }
      g.setAttribute("color", new T.BufferAttribute(c, 3));
      parts.push(g);
    }
    return merge(parts);
  })();
  // a barrel sponge: a vase, open at the top
  const sponge = (() => { const g = new T.LatheGeometry([[0.12, 0], [0.28, 0.15], [0.4, 0.5], [0.44, 0.85], [0.36, 0.9], [0.3, 0.55], [0.18, 0.2]].map(([a, b]) => new T.Vector2(a, b)), 16); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.05 * Math.sin(a * 9 + p.getY(i) * 8); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } g.computeVertexNormals(); return g; })();
  const kinds = [[branch, [0xff8a5c, 0xffb347, 0xe9657a, 0xf0e2a0, 0xd96b8f]], [brain, [0xd9b26a, 0xb7c46c, 0xc98f6a, 0x9fb7a3, 0xe0c08a]], [table, [0xb9a27a, 0x8fb39c, 0xc79e6e]], [tubes, [0xff7a3a, 0xa65ad6, 0xe8d35a, 0x4fb3c9]], [fan, [0xc04ab6, 0xe84a6a, 0xf29b4a, 0xe8d050]], [anemone, [0xff5fa8, 0x7affc0, 0xffa0f0, 0xb08aff]], [sponge, [0xd0742c, 0xa8553a, 0xc08a3a]]];
  // (the reef on the shelf shows from above the water; Atlantis's only from below)
  const placed = kinds.map(() => []), reef = kinds.map(() => []);
  const tryPlace = (x, z, kind, s, list = placed) => { const g = spot(x, z); if (g === null) return; list[kind].push([x, g, z, s, r() * 6.28]); };
  const KIND_P = [0.26, 0.2, 0.1, 0.12, 0.13, 0.11, 0.08];
  const pick = () => { let u = r(), k = 0; while (k < KIND_P.length - 1 && u > KIND_P[k]) u -= KIND_P[k++]; return k; };
  for (let i = 0; i < 6000; i++) {
    // around Atlantis and on the mount; densest on the ruins' tops and
    // ledges (old stone is where reefs grow), sparse on the open silt
    const x = -230 + r() * 480, z = -480 + r() * 230;
    if (trenchSD(x, z) > 30) continue;
    const g = world.groundHeight(x, z), onRuin = g > world.floorAt(x, z) + 0.8;
    if (!onRuin && r() < 0.7) continue;
    tryPlace(x, z, pick(), 0.8 + r() * (onRuin ? 1.0 : 1.5));
  }
  // a reef on the drowned rings of land round the island (seen from the pad)
  for (let i = 0; i < 900; i++) {
    const ring = RINGS[i % RINGS.length], a = r() * Math.PI * 2, R = ring.r + (r() - 0.5) * 2 * (ring.half + 3);
    const x = ISLAND.x + Math.cos(a) * R, z = ISLAND.z + Math.sin(a) * R;
    if (world.floorAt(x, z) < -6) continue;
    tryPlace(x, z, pick(), 0.7 + r() * 1.3, reef);
  }
  const c = new T.Color();
  const brainMap = canvasTex(256, 256, (g, w, h) => {
    // meandering grooves: the contour lines of a noise field
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = noise2(x / 9, y / 9) * 3 + noise2(x / 23, y / 23) * 2, f = Math.abs((v % 1 + 1) % 1 - 0.5);
      const c = 255 * (0.55 + 0.45 * smoothstep(0.08, 0.22, f)), i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = c; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
  const fanMap = canvasTex(256, 256, (g, w, h) => {
    // a branching lattice from the foot up (white on clear)
    g.clearRect(0, 0, w, h); g.strokeStyle = "#fff"; g.lineCap = "round";
    const rr = seeded(77);
    const grow = (x, y, a, len, wd, d) => { const x1 = x + Math.cos(a) * len, y1 = y - Math.sin(a) * len; g.lineWidth = wd; g.beginPath(); g.moveTo(x, y); g.lineTo(x1, y1); g.stroke(); if (d < 6) { grow(x1, y1, a + 0.35 + rr() * 0.2, len * 0.82, wd * 0.75, d + 1); grow(x1, y1, a - 0.35 - rr() * 0.2, len * 0.82, wd * 0.75, d + 1); } };
    grow(w / 2, h, Math.PI / 2, 46, 7, 0);
    g.lineWidth = 1.2; for (let i = 0; i < 260; i++) { const x = rr() * w, y = rr() * h * 0.9; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rr() - 0.5) * 16, y + (rr() - 0.5) * 16); g.stroke(); }
  }, { repeat: false });
  kinds.forEach(([geo, palette], k) => {
    const mat = std({ roughness: 0.75, side: k === 4 ? T.DoubleSide : T.FrontSide, ...(k === 1 ? { map: brainMap } : {}), ...(k === 4 ? { map: fanMap, alphaTest: 0.4, transparent: false } : {}), ...(k === 5 ? { vertexColors: true, emissive: 0x220a18 } : {}) }, { caustics: true });
    if (k === 4 || k === 5) patch(mat, "coral-sway" + k, {
      uniforms: { uTime: time }, vHead: "uniform float uTime;",
      vBegin: `{ float ph = instanceMatrix[3].x * 0.71 + instanceMatrix[3].z * 0.37, h = max(0.0, position.y - ${k === 5 ? "0.3" : "0.0"});
        transformed.x += sin(uTime * ${k === 5 ? "1.7" : "0.9"} + ph + position.y * 3.0) * ${k === 5 ? "0.12" : "0.05"} * h; transformed.z += cos(uTime * 1.3 + ph * 1.7) * ${k === 5 ? "0.1" : "0.08"} * h; }`,
    });
    for (const [group, list] of [[root, placed[k]], [both, reef[k]]]) {
      if (!list.length) continue;
      let n = 0;
      instancedChunks(group, geo, mat, list, (im, i, [x, y, z, s, a]) => {
        Q.setFromAxisAngle(Y, a);
        M.compose(P.set(x, y - 0.05, z), Q, S.set(s, s * (0.8 + ((n * 0.31) % 0.5)), s)); im.setMatrixAt(i, M);
        im.setColorAt(i, c.set(palette[n % palette.length]).multiplyScalar(0.85 + ((n * 0.61) % 0.3)));
        n++;
      }, { cell: 100 });
    }
  });

  // --- sea grass in the canals and on the banks round the island (kelp: atlantis-props.js)
  const grassGeo = merge([0, 1, 2].map((k) => new T.PlaneGeometry(0.12, 1, 1, 4).translate(0, 0.5, 0).rotateY((k * Math.PI) / 3)));
  { const p = grassGeo.attributes.position, c = grassGeo.attributes.color; for (let i = 0; i < p.count; i++) { const y = p.getY(i); c.setXYZ(i, 0.3 + 0.25 * y, 0.5 + 0.2 * y, 0.22); } }
  const grass = [];
  for (let i = 0; i < 9000 && grass.length < 4200; i++) {
    const x = ISLAND.x - 110 + r() * 220, z = ISLAND.z - 60 + r() * 170, f = world.floorAt(x, z);
    if (f > -1.2 || f < -8.5 || noise2(x / 26, z / 26) < 0.05) continue;
    grass.push([x, f, z, 0.5 + r() * 0.7, r() * 6.28]);
  }
  const gm = sway(std({ vertexColors: true, roughness: 0.8, side: T.DoubleSide }, { caustics: true }), 0.15, 1.6);
  instancedChunks(both, grassGeo, gm, grass, (im, i, [x, y, z, s, a]) => { Q.setFromAxisAngle(Y, a); M.compose(P.set(x, y - 0.05, z), Q, S.set(s * 1.4, s, s * 1.4)); im.setMatrixAt(i, M); }, { cell: 120 });
}
