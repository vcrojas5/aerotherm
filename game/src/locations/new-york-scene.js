// ============================================================
// New York's set pieces, drawn (browser only). Called from the map's
// decorate() hook at the end of render/environment.js's buildEnvironment
// with { THREE, root, world, map, rand, night, updaters, blocked, quality }.
//
// Every shape here is drawn from the numbers in new-york.js, the same
// numbers that make the solids in map.city.landmarks, so what you see is
// what you hit. Repeated props are InstancedMeshes; static set pieces are
// merged per material (one draw call each).
// ============================================================

import * as NY from "./new-york.js";
import { LIBERTY, BURGER, ESB, TS, MARQUEE, APPLE, BRIDGE, AVE, ST } from "./new-york.js";

let T = null;                      // three.js, handed in by decorate()

// ---------------------------------------------------------------- helpers
function seeded(seed) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Concatenate geometries (position, normal, uv, optional color) into one.
function merge(geos) {
  const parts = geos.filter(Boolean).map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of parts) if (!g.attributes.normal) g.computeVertexNormals();
  let n = 0;
  for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const withColor = parts.some((g) => g.attributes.color);
  const col = withColor ? new Float32Array(n * 3).fill(1) : null;
  let o = 0;
  for (const g of parts) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array.subarray(0, c * 3), o * 3);
    nor.set(g.attributes.normal.array.subarray(0, c * 3), o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array.subarray(0, c * 2), o * 2);
    if (col && g.attributes.color) col.set(g.attributes.color.array.subarray(0, c * 3), o * 3);
    o += c;
  }
  const out = new T.BufferGeometry();
  out.setAttribute("position", new T.BufferAttribute(pos, 3));
  out.setAttribute("normal", new T.BufferAttribute(nor, 3));
  out.setAttribute("uv", new T.BufferAttribute(uv, 2));
  if (col) out.setAttribute("color", new T.BufferAttribute(col, 3));
  return out;
}
function tint(g, color) {
  const c = new T.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[3 * i] = c.r; a[3 * i + 1] = c.g; a[3 * i + 2] = c.b; }
  g.setAttribute("color", new T.BufferAttribute(a, 3));
  return g;
}

// A box between two corners. Side faces get UVs in metres divided by
// the tile size (tw x th), from world x / z and y, so windows line up
// across stacked tiers; top and bottom sample the texture's corner.
function box(x0, x1, y0, y1, z0, z1, tw = 0, th = 0, cap = [0.01, 0.99]) {
  const g = new T.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const p = g.attributes.position, nr = g.attributes.normal, uv = g.attributes.uv;
  if (tw) for (let i = 0; i < uv.count; i++) {
    const ny = Math.abs(nr.getY(i)), nx = Math.abs(nr.getX(i));
    if (ny > 0.5) { uv.setXY(i, cap[0], cap[1]); continue; }
    const u = nx > 0.5 ? p.getZ(i) * -Math.sign(nr.getX(i)) : p.getX(i) * Math.sign(nr.getZ(i));
    uv.setXY(i, u / tw, p.getY(i) / th);
  }
  return g;
}
const at = (g, x, y, z) => { g.translate(x, y, z); return g; };

function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}
const FONT = (px, weight = 700) => `${weight} ${px}px "Plex Cond", "Arial Narrow", Arial, sans-serif`;

function mesh(root, geo, mat, { cast = true, receive = true } = {}) {
  const m = new T.Mesh(geo, mat);
  m.castShadow = cast; m.receiveShadow = receive;
  root.add(m);
  return m;
}
function std(params) { return new T.MeshStandardMaterial({ roughness: 0.8, ...params }); }

// ---------------------------------------------------------------- facade textures
// Each is one tile of `tw` x `th` metres (see box()).
function stoneStripes({ wall = "#d8d0bf", glass = "#3e4856", spandrel = "#9aa3ad", cols = 2, frac = 0.36 } = {}) {
  // Art Deco: limestone piers between recessed window columns with metal spandrels (4 m x 4 m)
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = wall; g.fillRect(0, 0, w, h);
    const cw = (w / cols) * frac;
    for (let k = 0; k < cols; k++) {
      const x = (w / cols) * (k + 0.5) - cw / 2;
      g.fillStyle = glass; g.fillRect(x, 0, cw, h);
      g.fillStyle = spandrel; g.fillRect(x, h * 0.72, cw, h * 0.16);
      g.fillStyle = "rgba(255,255,255,0.15)"; g.fillRect(x, 0, 2, h);
    }
    g.fillStyle = "rgba(0,0,0,0.05)"; g.fillRect(0, 0, w, 3);
    g.fillStyle = wall; g.fillRect(0, 0, 4, 4);
  });
}
function punchedWindows({ wall = "#e1d6c0", win = "#47566a", cols = 3, rows = 1, sill = true, w0 = 0.34, h0 = 0.55 } = {}) {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = wall; g.fillRect(0, 0, w, h);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const cw = (w / cols) * w0 * 1.6, rh = (h / rows) * h0;
      const x = (w / cols) * (c + 0.5) - cw / 2, y = (h / rows) * (r + 0.5) - rh / 2;
      g.fillStyle = win; g.fillRect(x, y, cw, rh);
      g.fillStyle = "rgba(255,255,255,0.16)"; g.fillRect(x, y, cw, 2);
      if (sill) { g.fillStyle = "rgba(0,0,0,0.18)"; g.fillRect(x - 2, y + rh, cw + 4, 3); }
    }
    g.fillStyle = wall; g.fillRect(0, 0, 4, 4);
  });
}
function glassGrid({ base = "#6f8aa3", line = "#2c3a48", cols = 4, rows = 1, sheen = true } = {}) {
  return canvasTex(128, 128, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, w, h);
    grd.addColorStop(0, base); grd.addColorStop(1, new T.Color(base).multiplyScalar(0.72).getStyle());
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.fillStyle = line;
    for (let c = 0; c < cols; c++) g.fillRect((w / cols) * c, 0, 3, h);
    for (let r = 0; r < rows; r++) g.fillRect(0, (h / rows) * r, w, 4);
    if (sheen) { g.fillStyle = "rgba(255,255,255,0.08)"; g.fillRect(0, 0, w * 0.4, h); }
    g.fillStyle = base; g.fillRect(0, 0, 4, 4);
  });
}

// ================================================================ entry
export function drawNewYork(ctx) {
  T = ctx.THREE;
  const { root, world, updaters, map, blocked } = ctx;
  const envMeshes = [...root.children];          // what the environment drew before us
  const rnd = seeded(1886);                    // the year Lady Liberty was dedicated
  const parts = [
    () => drawLiberty(root, updaters),
    () => drawEmpireState(root, updaters),
    () => drawBurger(root, updaters),
    () => drawTimesSquare(root, world, updaters),
    () => drawBigApple(root),
    () => drawMarquee(root, updaters),
    () => drawBridge(root),
    () => drawFlatiron(root),
    () => drawSmallParks(root, world, rnd),
    () => drawLibrary(root, world),
    () => drawMacys(root, world),
    () => drawRockefeller(root, world, updaters, rnd),
    () => drawStPats(root, world),
    () => drawGrandArmyPlaza(root, world, updaters),
    () => drawCentralPark(root, world, updaters, rnd),
    () => drawSkyline(root, world),
    () => drawFarCity(root, world),
    () => patchRoads(root, world, blocked),
    () => tidyEnvironment(envMeshes, world),
    () => streetLife(root, world, updaters, envMeshes, rnd),
    () => fireEscapes(root, world, map, blocked),
  ];
  for (const p of parts) {
    try { p(); } catch (err) { console.warn("new-york: a set piece failed to draw", err); }
  }
}

// ================================================================ Statue of Liberty
// Local frame: y up, she faces +z, her right hand side is -x.
function libertyFigure() {
  const S = LIBERTY, base = S.pedTop;
  const robe = [];
  // the robe: a lathe from the hem to the shoulders, with deep vertical folds
  const prof = [[0, 0], [4.8, 0], [5.1, 0.8], [4.7, 2.5], [4.3, 6], [4.0, 11], [3.7, 15], [3.8, 18.5], [3.9, 21], [3.5, 23.2], [2.4, 24.6], [1.1, 25.2], [1.0, 26.4], [0, 26.6]];
  const lathe = new T.LatheGeometry(prof.map(([r, y]) => new T.Vector2(r, y)), 40);
  const p = lathe.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
    const fold = 1 + (y < 22 ? (0.08 * Math.sin(a * 11 + y * 0.18) + 0.035 * Math.sin(a * 23 - y * 0.4)) * Math.min(1, (22 - y) / 6) : 0);
    // a little deeper front to back than side to side, and leaning onto her left leg
    p.setXYZ(i, x * fold * 1.02 + (y < 12 ? 0.4 : 0), y, z * fold * 0.86);
  }
  lathe.computeVertexNormals();
  robe.push(lathe);
  // the stola draped over her left shoulder, diagonally across the chest
  const sash = new T.CylinderGeometry(0.9, 1.2, 12, 12); sash.rotateZ(-0.55); sash.translate(0.6, 19.5, 2.4); robe.push(sash);
  // the head on its neck, and the diadem with seven rays
  const head = new T.SphereGeometry(1.75, 20, 16); head.scale(0.92, 1.12, 1); head.translate(0, 28.3, 0.25); robe.push(head);
  const hair = new T.SphereGeometry(1.62, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55); hair.translate(0, 28.5, -0.15); robe.push(hair);
  const nose = new T.ConeGeometry(0.32, 0.8, 6); nose.rotateX(Math.PI / 2); nose.translate(0, 28.1, 1.85); robe.push(nose);
  const diadem = new T.CylinderGeometry(1.75, 1.75, 0.7, 24, 1, true); diadem.translate(0, 29.4, 0); robe.push(diadem);
  // the face: brow ridges, lids, lips, chin; the right foot stepping out from under the hem
  const face = [];
  for (const sx of [-1, 1]) {
    const brow = new T.SphereGeometry(0.42, 10, 6); brow.scale(1.1, 0.35, 0.5); brow.translate(sx * 0.6, 28.85, 1.78); robe.push(brow);
    const eye = new T.SphereGeometry(0.26, 10, 6); eye.scale(1.2, 0.6, 0.45); eye.translate(sx * 0.6, 28.5, 1.83); face.push(eye);
  }
  const lips = new T.SphereGeometry(0.3, 10, 6); lips.scale(1.3, 0.45, 0.5); lips.translate(0, 27.45, 1.8); face.push(lips);
  const chin = new T.SphereGeometry(0.45, 10, 8); chin.scale(1, 0.8, 0.8); chin.translate(0, 27.0, 1.55); robe.push(chin);
  const foot = new T.SphereGeometry(0.9, 12, 8); foot.scale(0.7, 0.45, 1.3); foot.translate(-1.2, 0.35, 4.4); robe.push(foot);
  for (let k = 0; k < 7; k++) {
    const a = (-0.95 + (k / 6) * 1.9);                      // a fan across the front
    const ray = new T.ConeGeometry(0.34, 3.1, 5); ray.translate(0, 1.55, 0);
    ray.rotateX(1.05 - Math.abs(a) * 0.25);                 // tipped forward-out, the side ones steeper
    ray.rotateY(a);
    ray.translate(Math.sin(a) * 1.6, 29.6, Math.cos(a) * 1.6);
    robe.push(ray);
  }
  // the right arm, raised: upper arm, forearm, hand; the torch's handle and cup
  const seg = (a, b, r0, r1) => {
    const d = new T.Vector3().subVectors(b, a), L = d.length();
    const g = new T.CylinderGeometry(r1, r0, L, 12); g.translate(0, L / 2, 0);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.clone().normalize()));
    return at(g, a.x, a.y, a.z);
  };
  const sh = new T.Vector3(-2.5, 24.2, 0.1), el = new T.Vector3(-3.7, 31.0, 0.4), hd = new T.Vector3(-4.1, 36.6, 0.6);
  robe.push(seg(sh, el, 1.45, 1.2), seg(el, hd, 1.2, 1.0));
  const sleeve = seg(new T.Vector3(-2.3, 22.5, 0.1), new T.Vector3(-3.2, 27.5, 0.3), 1.7, 1.3); robe.push(sleeve);
  const hand = new T.SphereGeometry(0.95, 10, 8); hand.translate(hd.x, hd.y, hd.z); robe.push(hand);
  // the left arm, bent, holding the tablet against her side
  robe.push(seg(new T.Vector3(2.4, 24, 0), new T.Vector3(3.3, 18.5, 0.6), 1.2, 1.0), seg(new T.Vector3(3.3, 18.5, 0.6), new T.Vector3(2.8, 17.0, 2.4), 1.0, 0.85));
  const torchHandle = seg(new T.Vector3(hd.x, hd.y - 1, hd.z), new T.Vector3(hd.x - 0.15, hd.y + 2.4, hd.z + 0.1), 0.42, 0.5);
  const cup = new T.CylinderGeometry(1.25, 0.55, 1.3, 16); cup.translate(hd.x - 0.15, hd.y + 3.0, hd.z + 0.1);
  const gallery = new T.CylinderGeometry(1.55, 1.55, 0.25, 20); gallery.translate(hd.x - 0.15, hd.y + 3.55, hd.z + 0.1);
  // built at real size, then scaled up (larger than life) onto the pedestal
  const up = (g) => { g.scale(S.k, S.k, S.k); g.translate(0, base, 0); return g; };
  const copper = up(merge([...robe, torchHandle, cup, gallery]));
  // the tablet (JULY IV MDCCLXXVI), the flame in gold leaf
  const tablet = new T.BoxGeometry(4.2, 7.2, 0.75); tablet.rotateZ(0.34); tablet.rotateY(-0.18); tablet.translate(3.6, 17.4, 1.7);
  const flame = new T.ConeGeometry(0.95, 3.0, 10); flame.translate(hd.x - 0.15, hd.y + 5.1, hd.z + 0.1);
  return { copper, tablet: up(tablet), flame: up(flame), face: up(merge(face)) };
}

function drawLiberty(root, updaters) {
  const S = LIBERTY;
  // Liberty Plaza: pale granite paving in squares across Fifth Avenue,
  // a row of street trees down each side outside the star wall
  {
    const Z = S.plaza, w = Z.x1 - Z.x0, d = Z.z1 - Z.z0;
    const pave = canvasTex(64, 64, (c, W, H) => { c.fillStyle = "#cfc8ba"; c.fillRect(0, 0, W, H); c.strokeStyle = "rgba(90,80,70,0.35)"; c.lineWidth = 2; c.strokeRect(1, 1, W - 2, H - 2); c.fillStyle = "rgba(255,255,255,0.08)"; c.fillRect(4, 4, W / 2 - 4, H / 2 - 4); });
    pave.repeat.set(w / 4, d / 4);
    const pg = new T.PlaneGeometry(w, d); pg.rotateX(-Math.PI / 2); pg.translate((Z.x0 + Z.x1) / 2, 0.08, (Z.z0 + Z.z1) / 2);
    mesh(root, pg, std({ map: pave, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2 }), { cast: false });
    const spots = [];
    for (const sx of [-1, 1]) for (let z = Z.z0 + 6; z <= Z.z1 - 6; z += 9.5) for (const x of [S.x + sx * 31, S.x + sx * 43]) spots.push([x, 0, z, (x * 7 + z) % 6.28, 0.95]);
    trees(root, spots);
  }
  const g = new T.Group();
  g.position.set(S.x, 0, S.z);
  g.rotation.y = Math.atan2(S.face.x, S.face.z);
  root.add(g);
  // Fort Wood: an eleven-point star of granite walls on a lawn
  const star = new T.Shape();
  for (let k = 0; k <= 22; k++) {
    const a = (k / 22) * Math.PI * 2 + Math.PI / 2, r = k % 2 === 0 ? S.fortR : S.fortR * 0.7;
    if (k === 0) star.moveTo(Math.cos(a) * r, Math.sin(a) * r); else star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const fort = new T.ExtrudeGeometry(star, { depth: S.fortH, bevelEnabled: false, curveSegments: 1 });
  fort.rotateX(-Math.PI / 2);
  const stoneTex = canvasTex(64, 64, (c, w, h) => {
    c.fillStyle = "#c9c2b3"; c.fillRect(0, 0, w, h);
    c.strokeStyle = "rgba(60,50,40,0.25)"; c.lineWidth = 1;
    for (let y = 0; y < h; y += 8) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); for (let x = (y / 8) % 2 ? 0 : 8; x < w; x += 16) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 8); c.stroke(); } }
  });
  stoneTex.repeat.set(0.25, 0.25);
  mesh(g, fort, std({ map: stoneTex, roughness: 0.95 }));
  const lawn = new T.ShapeGeometry(star); lawn.rotateX(-Math.PI / 2); lawn.translate(0, S.fortH + 0.02, 0);
  mesh(g, lawn, std({ color: 0x6b8f4e, roughness: 1 }), { cast: false });
  // the foundation: a stepped granite truncated pyramid
  const steps = [];
  for (let k = 0; k < 4; k++) {
    const w = S.baseW - k * 2, y0 = S.fortH + (k * (S.baseH - S.fortH)) / 4, y1 = S.fortH + ((k + 1) * (S.baseH - S.fortH)) / 4;
    steps.push(box(-w / 2, w / 2, y0, y1, -w / 2, w / 2));
  }
  mesh(g, merge(steps), std({ color: 0xb3a596, roughness: 0.9 }));
  // the pedestal: base course, the shaft with its recessed loggias, the
  // cornice and the balcony parapet
  // (P across, Pz front to back: the pedestal runs deeper than it is wide,
  // so the deck in front of her feet has room for a pad)
  const P = S.pedW / 2, Pz = S.pedD / 2, ped = [], dark = [];
  const c = S.pedW / 16;                       // the pedestal's details scale with it
  ped.push(box(-P - 0.8 * c, P + 0.8 * c, S.baseH, S.baseH + 3 * c, -Pz - 0.8 * c, Pz + 0.8 * c));
  ped.push(box(-P, P, S.baseH + 3 * c, S.pedTop - 5 * c, -Pz, Pz));
  ped.push(box(-P - 1.1 * c, P + 1.1 * c, S.pedTop - 5 * c, S.pedTop - 3.6 * c, -Pz - 1.1 * c, Pz + 1.1 * c));      // cornice
  ped.push(box(-P, P, S.pedTop - 3.6 * c, S.pedTop, -Pz, Pz));            // the balcony, flush with the deck solid
  for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    // the loggia: a dark recess with four columns, high on each face
    const cx = ax * (P + 0.05), cz = az * (Pz + 0.05), along = ax ? [0, 1] : [1, 0];
    const rw = (ax ? S.pedD : S.pedW) * 0.56, y0 = S.pedTop - S.pedW * 0.9, y1 = S.pedTop - S.pedW * 0.5;
    if (ax) dark.push(box(cx - 0.1, cx + 0.1, y0, y1, -rw / 2, rw / 2)); else dark.push(box(-rw / 2, rw / 2, y0, y1, cz - 0.1, cz + 0.1));
    for (let k = 0; k < 4; k++) {
      const o = -rw / 2 + 1 + (k * (rw - 2)) / 3;
      const col = new T.CylinderGeometry(S.pedW * 0.026, S.pedW * 0.026, y1 - y0, 8);
      col.translate(cx + along[0] * o + ax * 0.5, (y0 + y1) / 2, cz + along[1] * o + az * 0.5);
      ped.push(col);
    }
    // a round shield (the coat of arms) above each loggia
    const disc = new T.CylinderGeometry(S.pedW * 0.05, S.pedW * 0.05, 0.5, 16); disc.rotateX(Math.PI / 2); if (ax) disc.rotateY(Math.PI / 2);
    disc.translate(cx + ax * 0.25, (y1 + S.pedTop - 5 * c) / 2, cz + az * 0.25);   // between the loggia and the cornice
    ped.push(disc);
  }
  // Stony Creek granite, pink-grey, in coursed blocks
  const ashlar = canvasTex(64, 64, (c2, w, h) => { c2.fillStyle = "#b9a99a"; c2.fillRect(0, 0, w, h); c2.strokeStyle = "rgba(70,55,45,0.35)"; c2.lineWidth = 1.5; for (let y = 0; y < h; y += 16) { c2.beginPath(); c2.moveTo(0, y); c2.lineTo(w, y); c2.stroke(); for (let x = (y / 16) % 2 ? 0 : 16; x < w; x += 32) { c2.beginPath(); c2.moveTo(x, y); c2.lineTo(x, y + 16); c2.stroke(); } } c2.fillStyle = "#b9a99a"; c2.fillRect(0, 0, 3, 3); });
  for (const gg of ped) { const pp = gg.attributes.position, uu = gg.attributes.uv, nn = gg.attributes.normal; if (!uu) continue; for (let i = 0; i < uu.count; i++) { const up = Math.abs(nn.getY(i)) > 0.5; uu.setXY(i, (Math.abs(nn.getX(i)) > 0.5 ? pp.getZ(i) : pp.getX(i)) / 4, (up ? pp.getZ(i) : pp.getY(i)) / 4); } }
  mesh(g, merge(ped), std({ map: ashlar, roughness: 0.85 }));
  mesh(g, merge(dark), std({ color: 0x3b3a38, roughness: 0.9 }), { cast: false });
  // the figure: copper gone green
  const fig = libertyFigure();
  const fg = new T.Group(); fg.position.z = -S.back; g.add(fg);          // she stands back, the deck in front of her
  const patina = std({ color: 0x79b39c, roughness: 0.62, metalness: 0.18 });
  mesh(fg, fig.copper, patina);
  mesh(fg, fig.tablet, patina);
  mesh(fg, fig.face, std({ color: 0x3f6f5c, roughness: 0.7, metalness: 0.15 }), { cast: false });   // the deeper green in the eyes and the lips
  const gold = new T.MeshStandardMaterial({ color: 0xf3c34f, emissive: 0x7a4a08, emissiveIntensity: 0.6, roughness: 0.28, metalness: 0.9 });
  const flame = mesh(fg, fig.flame, gold, { receive: false });
  updaters.push((dt, t) => { gold.emissiveIntensity = 0.55 + 0.15 * Math.sin(t * 3.1) * Math.sin(t * 1.7); flame.scale.set(1, 1 + 0.03 * Math.sin(t * 5), 1); });
}

// ================================================================ Empire State Building
function drawEmpireState(root) {
  const E = ESB;
  const lime = std({ map: stoneStripes({ wall: "#d9d1c0", glass: "#3c4554", spandrel: "#a3abb3", cols: 2, frac: 0.38 }), roughness: 0.78 });
  const tiers = [];
  const tier = (ix, iz, y0, y1) => tiers.push(box(E.x0 + ix, E.x1 - ix, y0, y1, E.z0 + iz, E.z1 - iz, 4, 4));
  tier(0, 0, 0, 25);
  tier(4, 4, 25, 90);
  // the shaft has shallow side wings up to the 30th floor setback
  tier(9, 7, 90, 262);
  tier(6.5, 6, 90, 128);
  tier(12, 9, 262, 282);
  tier(14.5, 11, 282, 300);
  const cx = (E.x0 + E.x1) / 2, cz = (E.z0 + E.z1) / 2;
  mesh(root, merge(tiers), lime);
  // the 86th-floor observatory, the mooring mast, the 102nd floor and the antenna
  const steel = std({ color: 0xc9ccd0, roughness: 0.35, metalness: 0.75 });
  const top = [];
  top.push(box(cx - 9, cx + 9, 300, 320, cz - 6, cz + 6, 4, 4));
  const mast = [];
  const oct = (r0, r1, y0, y1) => { const c = new T.CylinderGeometry(r1, r0, y1 - y0, 8); c.rotateY(Math.PI / 8); c.translate(cx, (y0 + y1) / 2, cz); return c; };
  mast.push(oct(7.5, 7.0, 320, 334), oct(6.2, 5.6, 334, 348), oct(4.8, 4.2, 348, 362), oct(3.4, 2.4, 362, 373), oct(2.2, 1.3, 373, 381));
  // the aluminium fins up the mast
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const fin = new T.BoxGeometry(0.5, 40, 1.6); fin.translate(0, 0, 0); fin.rotateY(-a);
    fin.translate(cx + Math.cos(a) * 6.2, 342, cz + Math.sin(a) * 6.2);
    mast.push(fin);
  }
  mesh(root, merge(top), lime);
  mesh(root, merge(mast), steel);
  const ant = new T.CylinderGeometry(0.18, 0.9, 62, 6); ant.translate(cx, 381 + 31, cz);
  mesh(root, ant, std({ color: 0x9aa0a6, metalness: 0.6, roughness: 0.4 }), { receive: false });
  // the observatory railing and the street-level entrance canopy on 5th
  const deck = new T.MeshStandardMaterial({ color: 0x2f3338, roughness: 0.6, metalness: 0.4 });
  mesh(root, merge([box(cx - 9.5, cx + 9.5, 320, 322.5, cz - 6.5, cz - 6.2), box(cx - 9.5, cx + 9.5, 320, 322.5, cz + 6.2, cz + 6.5), box(cx - 9.5, cx - 9.2, 320, 322.5, cz - 6.5, cz + 6.5), box(cx + 9.2, cx + 9.5, 320, 322.5, cz - 6.5, cz + 6.5)]), deck, { cast: false });
  mesh(root, merge([box(E.x1, E.x1 + 2.2, 5.2, 5.7, cz - 6, cz + 6), box(cx - 8, cx + 8, 5.2, 5.7, E.z0 - 2.2, E.z0)]), deck);
}

// ================================================================ the burger float
function drawBurger(root, updaters) {
  const B = BURGER, r = B.r;
  const g = new T.Group();
  g.position.set(B.x, 0, B.z);
  root.add(g);
  const lathe = (pts, seg = 48) => new T.LatheGeometry(pts.map(([rr, y]) => new T.Vector2(rr, y)), seg);
  // the parade float: a skirted deck on hidden wheels, bunting round the edge
  const dk = r / 9;                                        // the float was laid out for r = 9
  mesh(g, box(-11 * dk, 11 * dk, 0.5, B.deck, -8.5 * dk, 8.5 * dk), std({ color: 0x1f4f9c, roughness: 0.7 }));
  const bunt = canvasTex(128, 16, (c, w, h) => { for (let i = 0; i < 16; i++) { c.fillStyle = ["#d62d2d", "#ffffff", "#1f4f9c"][i % 3]; c.beginPath(); c.moveTo(i * 8, 0); c.lineTo(i * 8 + 8, 0); c.lineTo(i * 8 + 4, h); c.fill(); } });
  bunt.repeat.set(6, 1);
  const X = 11 * dk, Z = 8.5 * dk;
  const buntGeo = merge([box(-X - 0.05, X + 0.05, 1.2, B.deck - 0.1, Z, Z + 0.05), box(-X - 0.05, X + 0.05, 1.2, B.deck - 0.1, -Z - 0.05, -Z), box(X, X + 0.05, 1.2, B.deck - 0.1, -Z, Z), box(-X - 0.05, -X, 1.2, B.deck - 0.1, -Z, Z)]);
  mesh(g, buntGeo, new T.MeshStandardMaterial({ map: bunt, transparent: true, alphaTest: 0.5, side: T.DoubleSide }), { cast: false });
  const wheelMat = std({ color: 0x18181a, roughness: 0.9 });
  const wheels = [];
  for (const sx of [-X + 3, X - 3]) for (const sz of [-Z + 0.9, Z - 0.9]) { const w = new T.CylinderGeometry(1.1, 1.1, 0.8, 14); w.rotateX(Math.PI / 2); w.translate(sx, 1.1, sz); wheels.push(w); }
  mesh(g, merge(wheels), wheelMat);
  // the burger: bottom bun, patty, melting cheese, lettuce, tomato (laid
  // out for 9.6 m from the deck to the top of the stack, scaled to fit)
  const y0 = B.deck, f = (B.stackTop - B.deck) / 9.6;
  const L = (pts) => pts.map(([rr, y]) => [rr, y * f]);
  const bun = std({ color: 0xc98a3e, roughness: 0.55 });
  mesh(g, lathe(L([[0, 0], [r * 0.93, 0], [r, 0.9], [r * 0.99, 2.6], [r * 0.9, 3.2], [0, 3.2]])).translate(0, y0, 0), bun);
  mesh(g, lathe(L([[0, 0], [r * 1.02, 0], [r * 1.05, 1.3], [r * 1.0, 2.6], [0, 2.6]])).translate(0, y0 + 3.2 * f, 0), std({ color: 0x4a2a1a, roughness: 0.9 }));
  // cheese: a square slice with drips over the patty's edge
  const cheese = [box(-r * 0.78, r * 0.78, y0 + 5.8 * f, y0 + 6.3 * f, -r * 0.78, r * 0.78)];
  cheese[0].rotateY(Math.PI / 4);
  for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + (k * Math.PI) / 2; const d = box(-1.2 * dk, 1.2 * dk, y0 + 3.8 * f, y0 + 6.3 * f, -0.15, 0.15); d.rotateY(-a + Math.PI / 2); d.translate(Math.cos(a) * r * 1.07, 0, Math.sin(a) * r * 1.07); cheese.push(d); }
  mesh(g, merge(cheese), std({ color: 0xf2b630, roughness: 0.45 }));
  // ruffled lettuce
  const lettuce = lathe([[0, 0], [r * 1.12, 0], [r * 1.16, 0.7], [0, 0.9]], 64);
  const lp = lettuce.attributes.position;
  for (let i = 0; i < lp.count; i++) { const a = Math.atan2(lp.getZ(i), lp.getX(i)); lp.setY(i, lp.getY(i) + 0.55 * Math.sin(a * 13) * (Math.hypot(lp.getX(i), lp.getZ(i)) / r)); }
  lettuce.computeVertexNormals();
  mesh(g, lettuce.translate(0, y0 + 6.3 * f, 0), std({ color: 0x5fae3a, roughness: 0.7, side: T.DoubleSide }));
  const tomatoes = [];
  for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2 + 0.3; const t = new T.CylinderGeometry(r * 0.42, r * 0.42, 1.2 * f, 24); t.translate(Math.cos(a) * r * 0.5, y0 + 7.6 * f, Math.sin(a) * r * 0.5); tomatoes.push(t); }
  mesh(g, merge(tomatoes), std({ color: 0xd83a2c, roughness: 0.4 }));
  // the top bun, raised: a sesame-seeded dome, lifted on two cocktail picks
  const hb = (B.bunTop - B.bunBottom) / 7.9;
  const top = lathe([[0, 0], [r * 0.95, 0], [r, 0.6], [r * 0.96, 2.6], [r * 0.82, 4.8], [r * 0.55, 6.6], [r * 0.25, 7.6], [0, 7.9]].map(([rr, y]) => [rr, y * hb]));
  mesh(g, top.translate(0, B.bunBottom, 0), bun);
  // the underside of the top bun: pale crumb, seen as you fly through
  const crumb = new T.CircleGeometry(r * 0.96, 48); crumb.rotateX(Math.PI / 2); crumb.translate(0, B.bunBottom + 0.02, 0);
  mesh(g, crumb, std({ color: 0xf0d9a8, roughness: 0.9 }), { cast: false });
  const seeds = new T.InstancedMesh(new T.SphereGeometry(0.22 * dk, 6, 4).scale(1, 0.45, 1.8), std({ color: 0xfaf1d6, roughness: 0.6 }), 90);
  const rs = seeded(42), M = new T.Matrix4(), Q = new T.Quaternion(), V = new T.Vector3(), S1 = new T.Vector3(1, 1, 1);
  for (let i = 0; i < 90; i++) {
    const rr = Math.sqrt(rs()) * r * 0.85, a = rs() * Math.PI * 2;
    const yy = B.bunBottom + 7.9 * hb * Math.sqrt(Math.max(0, 1 - (rr / (r * 0.98)) ** 2.2)) + 0.05;
    V.set(Math.cos(a) * rr, yy, Math.sin(a) * rr);
    const nrm = new T.Vector3(V.x / (r * r), (yy - B.bunBottom) / 64, V.z / (r * r)).normalize();
    Q.setFromUnitVectors(new T.Vector3(0, 1, 0), nrm).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), rs() * 3));
    M.compose(V, Q, S1); seeds.setMatrixAt(i, M);
  }
  g.add(seeds);
  // the picks (red and blue frilled cocktail sticks, an olive on each)
  for (const [sd, frill] of [[-1, 0xd62d2d], [1, 0x2f62c9]]) {
    const pick = new T.CylinderGeometry(0.4, 0.44, B.bunTop + 7 - B.stackTop, 8); pick.translate(0, (B.bunTop + 7 + B.stackTop) / 2, sd * B.pick);
    mesh(g, pick, std({ color: 0xe9d3a6, roughness: 0.6 }));
    const fr = new T.ConeGeometry(1.4 * dk, 2.6 * dk, 16, 1, true); fr.rotateX(Math.PI); fr.translate(0, B.bunTop + 6, sd * B.pick);
    mesh(g, fr, std({ color: frill, roughness: 0.5, side: T.DoubleSide }));
    const olive = new T.SphereGeometry(1.25 * dk, 16, 12); olive.scale(1, 0.85, 1); olive.translate(0, B.bunTop + 1.5, sd * B.pick);
    mesh(g, olive, std({ color: 0x6f7f2a, roughness: 0.35 }));
  }
  // the float bobs a little on its springs
  updaters.push((dt, t) => { g.position.y = 0.06 * Math.sin(t * 1.7); });
}

// ================================================================ glow and people (shared)
let GLOW = null;
function glowTex() {
  if (GLOW) return GLOW;
  GLOW = canvasTex(64, 64, (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.3, "rgba(255,255,255,0.7)"); r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r; g.fillRect(0, 0, w, w);
  }, false);
  GLOW.colorSpace = T.NoColorSpace;
  return GLOW;
}
// Many small lights as one Points object; colors per light (for chases).
function lights(root, pts, size, color = 0xffffff) {
  const geo = new T.BufferGeometry();
  const pos = new Float32Array(pts.length * 3), col = new Float32Array(pts.length * 3);
  const c = new T.Color(color);
  pts.forEach((p, i) => { pos.set(p, 3 * i); col.set([c.r, c.g, c.b], 3 * i); });
  geo.setAttribute("position", new T.BufferAttribute(pos, 3));
  geo.setAttribute("color", new T.BufferAttribute(col, 3));
  const mat = new T.PointsMaterial({ size, map: glowTex(), vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, sizeAttenuation: true });
  const p = new T.Points(geo, mat);
  p.frustumCulled = false;
  root.add(p);
  return { p, col, geo };
}

// Pedestrians: a body and a head per person (two instanced meshes).
function people(root, spots, updaters, { walk = 0 } = {}) {
  if (!spots.length) return;
  const n = spots.length;
  const body = new T.InstancedMesh(merge([at(new T.CylinderGeometry(0.2, 0.24, 0.85, 6), 0, 0.42, 0), at(new T.CylinderGeometry(0.26, 0.22, 0.72, 6), 0, 1.2, 0)]), std({ roughness: 0.9 }), n);
  const head = new T.InstancedMesh(at(new T.SphereGeometry(0.15, 6, 5), 0, 1.72, 0), std({ color: 0xc89a7a, roughness: 0.8 }), n);
  const rs = seeded(77), M = new T.Matrix4(), Q = new T.Quaternion(), V = new T.Vector3(), S1 = new T.Vector3(1, 1, 1), Y = new T.Vector3(0, 1, 0);
  const shirts = [0x1f3a5f, 0xc8402e, 0xf2f2ee, 0x222428, 0x2e7d5b, 0xe0a530, 0x7b3f8f, 0x8a8f96, 0x3a6ea5, 0xd96c8a];
  const skins = [0xf1c8a6, 0xc89a7a, 0x8d5a3b, 0xe0b090, 0x5f3b26];
  const walkers = [];
  spots.forEach(([x, y, z, rot = rs() * 6.28, s = 0.92 + rs() * 0.16], i) => {
    Q.setFromAxisAngle(Y, rot); V.set(x, y, z); S1.setScalar(s); M.compose(V, Q, S1);
    body.setMatrixAt(i, M); head.setMatrixAt(i, M);
    body.setColorAt(i, new T.Color(shirts[Math.floor(rs() * shirts.length)]));
    head.setColorAt(i, new T.Color(skins[Math.floor(rs() * skins.length)]));
    if (i < walk) walkers.push({ i, x, y, z, rot, s, v: 0.9 + rs() * 0.6, x0: x, z0: z });
  });
  body.castShadow = true;
  root.add(body, head);
  if (walkers.length) {
    body.instanceMatrix.setUsage(T.DynamicDrawUsage); head.instanceMatrix.setUsage(T.DynamicDrawUsage);
    body.frustumCulled = head.frustumCulled = false;
    updaters.push((dt, t) => {
      for (const w of walkers) {
        w.x += Math.sin(w.rot) * w.v * dt; w.z += Math.cos(w.rot) * w.v * dt;
        if (Math.hypot(w.x - w.x0, w.z - w.z0) > 14) w.rot += Math.PI;          // turn back at the end of the walk
        Q.setFromAxisAngle(Y, w.rot); V.set(w.x, w.y + Math.abs(Math.sin(t * 7 + w.i)) * 0.04, w.z); S1.setScalar(w.s); M.compose(V, Q, S1);
        body.setMatrixAt(w.i, M); head.setMatrixAt(w.i, M);
      }
      body.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = true;
    });
  }
}

// ================================================================ Times Square
// The screen atlas: 4 x 4 adverts, made up (no real brands).
function screenAtlas() {
  const cell = 256;
  const ads = [
    (g) => { grad(g, "#0b1d4a", "#2b62d9"); text(g, "BROADWAY", 54, "#ffd447"); text(g, "TONIGHT 8 PM", 26, "#ffffff", 0.75); },
    (g) => { grad(g, "#c8102e", "#ff5a36"); text(g, "NYC", 120, "#ffffff", 0.5); },
    (g) => { grad(g, "#111111", "#333333"); circle(g, 128, 110, 70, "#f2c14e"); text(g, "PIZZA $1", 46, "#ffffff", 0.86); },
    (g) => { grad(g, "#00a6a6", "#006d77"); text(g, "AEROTHERM", 44, "#ffffff", 0.38); text(g, "KEEP IT COOL", 30, "#bff7ff", 0.62); drone(g); },
    (g) => { grad(g, "#ff6b00", "#ffb703"); text(g, "SALE", 96, "#ffffff", 0.45); text(g, "50% OFF", 40, "#3a0ca3", 0.8); },
    (g) => { grad(g, "#2d0b4e", "#7b2cbf"); text(g, "THE", 30, "#f7d6ff", 0.25); text(g, "MUSICAL", 54, "#ffffff", 0.5); stars(g); },
    (g) => { grad(g, "#e9f5ff", "#a8d8ff"); text(g, "SKY HIGH", 50, "#073b6b", 0.42); text(g, "SODA", 66, "#d00000", 0.72); },
    (g) => { grad(g, "#08130c", "#1b4332"); text(g, "LIVE", 80, "#52b788", 0.45); text(g, "FROM TIMES SQ", 26, "#ffffff", 0.78); },
    (g) => { grad(g, "#fff3b0", "#ffd166"); text(g, "HOT", 70, "#c1121f", 0.38); text(g, "DOGS", 70, "#c1121f", 0.72); },
    (g) => { grad(g, "#000000", "#14213d"); text(g, "NEW", 40, "#fca311", 0.3); text(g, "SNEAKERS", 46, "#ffffff", 0.55); swoosh(g); },
    (g) => { grad(g, "#ff006e", "#8338ec"); text(g, "DANCE", 72, "#ffffff", 0.5); },
    (g) => { grad(g, "#003049", "#0077b6"); text(g, "BIG APPLE", 50, "#ffffff", 0.4); circle(g, 128, 175, 36, "#d62828"); },
    (g) => { grad(g, "#f8f9fa", "#dee2e6"); text(g, "BAGELS", 62, "#6a040f", 0.45); text(g, "& COFFEE", 32, "#370617", 0.72); },
    (g) => { grad(g, "#240046", "#10002b"); text(g, "COMEDY", 56, "#ffbe0b", 0.42); text(g, "CLUB", 56, "#fb5607", 0.72); },
    (g) => { grad(g, "#2b9348", "#80b918"); text(g, "GO GREEN", 50, "#ffffff", 0.5); },
    (g) => { grad(g, "#e63946", "#1d3557"); text(g, "SUBWAY", 46, "#ffffff", 0.38); text(g, "SERIES", 46, "#f1faee", 0.68); },
  ];
  function grad(g, a, b) { const gr = g.createLinearGradient(0, 0, cell, cell); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(0, 0, cell, cell); }
  function text(g, s, px, color, yf = 0.5) { g.font = FONT(px); g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(s, cell / 2, cell * yf, cell * 0.92); }
  function circle(g, x, y, r, c) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  function stars(g) { g.fillStyle = "#ffd60a"; for (let k = 0; k < 9; k++) { g.beginPath(); g.arc(20 + k * 27, 200 + (k % 2) * 16, 5, 0, 7); g.fill(); } }
  function swoosh(g) { g.strokeStyle = "#fca311"; g.lineWidth = 10; g.beginPath(); g.moveTo(40, 200); g.quadraticCurveTo(128, 240, 220, 170); g.stroke(); }
  function drone(g) { g.fillStyle = "#ffffff"; g.fillRect(98, 170, 60, 10); for (const x of [92, 164]) { g.fillRect(x - 18, 160, 36, 4); } }
  const t = canvasTex(cell * 4, cell * 4, (g) => {
    ads.forEach((draw, i) => { g.save(); g.translate((i % 4) * cell, Math.floor(i / 4) * cell); g.beginPath(); g.rect(0, 0, cell, cell); g.clip(); draw(g); g.restore(); });
  }, false);
  t.generateMipmaps = true;
  return t;
}

// A wall of screens on one face: `o` the face's corner at street level,
// `u` the unit vector along it, `n` its outward normal, length L, up to height H.
function screenWall(quads, frames, o, u, n, L, y0, H, rs) {
  let y = y0;
  while (y < H - 4) {
    const rh = Math.min(H - y, 6 + rs() * 8);
    const k = L > 18 ? 1 + Math.floor(rs() * 3) : 1 + Math.floor(rs() * 2);
    const cuts = [0]; for (let i = 1; i < k; i++) cuts.push((L * i) / k + (rs() - 0.5) * 3); cuts.push(L);
    for (let i = 0; i < k; i++) {
      const a = cuts[i] + 0.5, b = cuts[i + 1] - 0.5;
      if (b - a < 3) continue;
      quads.push({ o, u, n, a, b, y0: y + 0.4, y1: y + rh - 0.4, cell: Math.floor(rs() * 16) });
      frames.push({ o, u, n, a: a - 0.35, b: b + 0.35, y0: y + 0.05, y1: y + rh - 0.05 });
    }
    y += rh;
  }
}
function quadGeometry(list, off) {
  const pos = new Float32Array(list.length * 18), nor = new Float32Array(list.length * 18), uv = new Float32Array(list.length * 12);
  list.forEach((q, i) => {
    const P = (s, y) => [q.o.x + q.u.x * s + q.n.x * off, y, q.o.z + q.u.z * s + q.n.z * off];
    const A = P(q.a, q.y0), B = P(q.b, q.y0), C = P(q.b, q.y1), D = P(q.a, q.y1);
    // wind so the face looks out along n (u x up = n: counter-clockwise A B C)
    const out = q.u.x * q.n.z - q.u.z * q.n.x > 0;
    const tri = out ? [A, B, C, A, C, D] : [A, C, B, A, D, C];
    pos.set(tri.flat(), i * 18);
    for (let k = 0; k < 6; k++) nor.set([q.n.x, 0, q.n.z], i * 18 + k * 3);
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(pos, 3));
  g.setAttribute("normal", new T.BufferAttribute(nor, 3));
  g.setAttribute("uv", new T.BufferAttribute(uv, 2));
  return g;
}
function setCell(uv, i, q, cell) {
  // the advert fills the screen; a wide screen shows the middle band of its cell
  const cx = (cell % 4) / 4, cy = 1 - (Math.floor(cell / 4) + 1) / 4;
  const asp = (q.b - q.a) / (q.y1 - q.y0);
  let u0 = 0, u1 = 1, v0 = 0, v1 = 1;
  // squash the advert up to 1.7 times, crop beyond that (keeps the words whole)
  if (asp > 1) { const h = Math.min(1, 1.7 / asp); v0 = 0.5 - h / 2; v1 = 0.5 + h / 2; } else { const w = Math.min(1, 1.7 * asp); u0 = 0.5 - w / 2; u1 = 0.5 + w / 2; }
  const U = (s) => cx + (0.01 + s * 0.98) / 4, V = (s) => cy + (0.01 + s * 0.98) / 4;
  const A = [U(u0), V(v0)], B = [U(u1), V(v0)], C = [U(u1), V(v1)], D = [U(u0), V(v1)];
  const out = q.u.x * q.n.z - q.u.z * q.n.x > 0;
  const tri = out ? [A, B, C, A, C, D] : [A, C, B, A, D, C];
  uv.set(tri.flat(), i * 12);
}

function drawTimesSquare(root, world, updaters) {
  const rs = seeded(1904);                     // Times Square got its name in 1904
  const blocks = [];
  // the eight blocks, from the same numbers as their solids
  const W = [AVE.eighth + 15, TS.x0], E = [TS.x1, AVE.sixth - 15];
  for (const [x0, x1, z0, z1, h] of [
    [W[0], W[1], -270, -246, 132], [W[0], W[1], -246, TS.z1, 84], [W[0], W[1], TS.z0, -316, 96], [W[0], W[1], -316, -290, 62],
    [E[0], E[1], -270, -244, 70], [E[0], E[1], -244, TS.z1, 150], [E[0], E[1], TS.z0, -318, 118], [E[0], E[1], -318, -290, 56],
  ]) blocks.push({ x0, x1, z0, z1, h });
  const looks = [
    std({ map: glassGrid({ base: "#5b6f84", line: "#1f2933", cols: 4, rows: 3 }), roughness: 0.25, metalness: 0.6 }),
    std({ map: punchedWindows({ wall: "#d9d2c4", win: "#3f4d5e", cols: 3, rows: 1 }), roughness: 0.8 }),
    std({ map: glassGrid({ base: "#7f9bb3", line: "#e8eef2", cols: 2, rows: 4 }), roughness: 0.2, metalness: 0.65 }),
    std({ map: stoneStripes({ wall: "#c9b9a0", glass: "#38424f", cols: 3, frac: 0.42 }), roughness: 0.75 }),
  ];
  const geos = looks.map(() => []);
  const quads = [], frames = [];
  blocks.forEach((b, i) => {
    const look = i % looks.length;
    geos[look].push(box(b.x0, b.x1, 0, b.h, b.z0, b.z1, 4, 4));
    // a crown on the tall ones
    if (b.h > 100) geos[(look + 1) % looks.length].push(box(b.x0 + 4, b.x1 - 4, b.h, b.h + 6, b.z0 + 3, b.z1 - 3, 4, 4));
    // screens on every face that looks onto the square or a street
    const sh = Math.min(b.h - 4, 30 + rs() * 22);
    const west = b.x1 === TS.x0;                // west side: its plaza face looks east
    const fx = west ? b.x1 : b.x0, nx = west ? 1 : -1;
    screenWall(quads, frames, { x: fx, z: west ? b.z1 : b.z0 }, { x: 0, z: west ? -1 : 1 }, { x: nx, z: 0 }, b.z1 - b.z0, 5, sh, rs);
    for (const [zf, nz] of [[b.z0, -1], [b.z1, 1]]) {
      const open = [TS.z1, TS.z0, -270, -290].includes(zf) && !(zf === -246 || zf === -244 || zf === -316 || zf === -318);
      if (!open) continue;
      screenWall(quads, frames, { x: nz > 0 ? b.x0 : b.x1, z: zf }, { x: nz > 0 ? 1 : -1, z: 0 }, { x: 0, z: nz }, b.x1 - b.x0, 5, Math.min(b.h - 4, sh * 0.8), rs);
    }
  });
  geos.forEach((g, i) => { if (g.length) mesh(root, merge(g), looks[i]); });
  // One Times Square: a slim stone tower wrapped in screens, the ball on top
  const ots = byKind(world, "one-ts").find((b) => !b.y0), O = { ...edges(ots), h: ots.h };
  mesh(root, box(O.x0, O.x1, 0, O.h, O.z0, O.z1, 4, 4), std({ map: punchedWindows({ wall: "#e4dccb", win: "#4a5666", cols: 2, rows: 1 }), roughness: 0.8 }));
  for (const [o, u, n, L] of [
    // (u runs to the right as you look at the face)
    [{ x: O.x1, z: O.z0 }, { x: -1, z: 0 }, { x: 0, z: -1 }, O.x1 - O.x0],
    [{ x: O.x0, z: O.z1 }, { x: 1, z: 0 }, { x: 0, z: 1 }, O.x1 - O.x0],
    [{ x: O.x1, z: O.z1 }, { x: 0, z: -1 }, { x: 1, z: 0 }, O.z1 - O.z0],
    [{ x: O.x0, z: O.z0 }, { x: 0, z: 1 }, { x: -1, z: 0 }, O.z1 - O.z0],
  ]) {
    // tall stacked boards, as on the real tower, up to 80 m
    let y = 16;
    while (y < 80) { const rh = 9 + rs() * 8; quads.push({ o, u, n, a: 0.4, b: L - 0.4, y0: y, y1: Math.min(80, y + rh) - 0.5, cell: Math.floor(rs() * 16) }); frames.push({ o, u, n, a: 0.1, b: L - 0.1, y0: y - 0.2, y1: Math.min(80, y + rh) - 0.3 }); y += rh; }
  }
  const atlas = screenAtlas();
  const scr = quadGeometry(quads, 0.32);
  const uv = scr.attributes.uv;
  quads.forEach((q, i) => setCell(uv.array, i, q, q.cell));
  uv.needsUpdate = true;
  const scrMat = new T.MeshBasicMaterial({ map: atlas, color: 0xe8e8e8 });
  const screens = new T.Mesh(scr, scrMat);
  root.add(screens);
  const frMat = std({ color: 0x1b1d21, roughness: 0.6, metalness: 0.3 });
  mesh(root, quadGeometry(frames, 0.18), frMat, { cast: false });
  // adverts change every few seconds, one screen at a time
  let acc = 0;
  updaters.push((dt) => {
    acc += dt;
    while (acc > 0.09) {
      acc -= 0.09;
      const i = Math.floor(Math.random() * quads.length);
      quads[i].cell = (quads[i].cell + 1 + Math.floor(Math.random() * 15)) % 16;
      setCell(uv.array, i, quads[i], quads[i].cell);
      uv.needsUpdate = true;
    }
  });
  // the news zipper round One Times Square, scrolling
  const ticker = canvasTex(1024, 64, (g, w, h) => {
    g.fillStyle = "#050505"; g.fillRect(0, 0, w, h);
    g.font = FONT(40); g.fillStyle = "#ffcf3a"; g.textBaseline = "middle";
    g.fillText("  AEROTHERM NEWS  ·  FIRST LAW: HEAT IN = HEAT OUT AT STEADY STATE  ·  FANS ON, ESCs COOLER  ·  ", 0, h / 2);
  });
  ticker.wrapT = T.ClampToEdgeWrapping; ticker.repeat.set(1, 1);
  const tk = [], ty0 = 11, ty1 = 13.2;
  tk.push(box(O.x0 - 0.6, O.x1 + 0.6, ty0, ty1, O.z0 - 0.6, O.z1 + 0.6, 40, ty1));
  const tkMat = new T.MeshBasicMaterial({ map: ticker });
  for (const g of tk) {
    const p = g.attributes.position, u2 = g.attributes.uv, nr = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { if (Math.abs(nr.getY(i)) > 0.5) { u2.setXY(i, 0, 0); continue; } u2.setY(i, (p.getY(i) - ty0) / (ty1 - ty0)); }
  }
  root.add(new T.Mesh(merge(tk), tkMat));
  updaters.push((dt) => { ticker.offset.x = (ticker.offset.x + dt * 0.06) % 1; });
  // the roof: the year's numerals and the ball on its mast
  const cxO = (O.x0 + O.x1) / 2, czO = (O.z0 + O.z1) / 2;
  const num = canvasTex(512, 160, (g, w, h) => { g.clearRect(0, 0, w, h); g.font = FONT(150); g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 10; g.strokeStyle = "#ffffff"; g.strokeText("2027", w / 2, h / 2); g.fillStyle = "#ffd24a"; g.fillText("2027", w / 2, h / 2); }, false);
  const nm = new T.MeshBasicMaterial({ map: num, transparent: true, side: T.DoubleSide, alphaTest: 0.1 });
  for (const s of [-1, 1]) { const p = new T.PlaneGeometry(12, 3.75); if (s > 0) p.rotateY(Math.PI); p.translate(cxO, O.h + 3.2, czO + s * 0.2); root.add(new T.Mesh(p, nm)); }
  const frame = merge([box(cxO - 6, cxO + 6, O.h, O.h + 1.2, czO - 0.6, czO + 0.6), box(cxO - 0.45, cxO + 0.45, O.h, O.h + 30, czO - 0.45, czO + 0.45)]);
  mesh(root, frame, std({ color: 0x9aa0a6, metalness: 0.7, roughness: 0.35 }));
  const ball = new T.Mesh(new T.IcosahedronGeometry(4.4, 2), new T.MeshStandardMaterial({ color: 0xdfe8ff, emissive: 0x6a7cff, emissiveIntensity: 0.55, metalness: 0.85, roughness: 0.15, flatShading: true }));
  ball.position.set(cxO, O.h + 29, czO);
  root.add(ball);
  const ballGlow = lights(root, [[cxO, O.h + 29, czO]], 30, 0xbfd0ff);
  updaters.push((dt, t) => {
    ball.rotation.y += dt * 0.5;
    ball.material.emissive.setHSL((t * 0.05) % 1, 0.7, 0.5);
    // every 40 s the ball drops down its mast and climbs back up
    const ph = t % 40, drop = ph < 6 ? Math.sin((ph / 6) * Math.PI) : 0;
    ball.position.y = O.h + 29 - drop * 15;            // lowest 125 m: its bottom stays above the 120 m ceiling
    ballGlow.geo.attributes.position.setY(0, ball.position.y); ballGlow.geo.attributes.position.needsUpdate = true;
  });
  // the TKTS red steps at Duffy Square, facing south down the square
  const tk0 = byKind(world, "tkts")[0], K = { ...edges(tk0), h: tk0.h };
  const stairs = [], n = 14;
  for (let k = 0; k < n; k++) { const z1 = K.z1 - (k * (K.z1 - K.z0)) / n; stairs.push(box(K.x0, K.x1, 0, ((k + 1) * K.h) / n, K.z0, z1)); }
  const red = new T.MeshStandardMaterial({ color: 0xd2232a, emissive: 0x8a0d12, emissiveIntensity: 0.55, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.9 });
  mesh(root, merge(stairs), red);
  const seat = [];
  for (let k = 0; k < 60; k++) { const s = Math.floor(rs() * n); const z = K.z1 - ((s + 0.6) * (K.z1 - K.z0)) / n; seat.push([K.x0 + 1 + rs() * (K.x1 - K.x0 - 2), ((s + 1) * K.h) / n, z, Math.PI]); }
  // the square: red-brown pavers over the whole bowtie (it is a pedestrian plaza)
  const pave = canvasTex(64, 64, (g, w) => { g.fillStyle = "#6e6a66"; g.fillRect(0, 0, w, w); g.fillStyle = "#77716b"; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if ((i + j) % 2) g.fillRect(i * 8, j * 8, 8, 8); g.fillStyle = "rgba(255,255,255,0.08)"; g.beginPath(); g.arc(32, 32, 10, 0, 7); g.fill(); });
  pave.repeat.set(1, 1);
  const pl = new T.PlaneGeometry(TS.x1 - TS.x0, TS.z1 - TS.z0 + 20); pl.rotateX(-Math.PI / 2); pl.translate(AVE.seventh, 0.12, (TS.z0 + TS.z1) / 2);
  const pu = pl.attributes.uv; for (let i = 0; i < pu.count; i++) pu.setXY(i, pu.getX(i) * (TS.x1 - TS.x0) / 8, pu.getY(i) * (TS.z1 - TS.z0 + 20) / 8);
  mesh(root, pl, std({ map: pave, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 }), { cast: false });
  // crowds: on the square, the steps and the sidewalks
  const crowd = [];
  for (let k = 0; k < 260; k++) {
    const x = TS.x0 + 2 + rs() * (TS.x1 - TS.x0 - 4), z = TS.z0 + 2 + rs() * (TS.z1 - TS.z0 - 4);
    if (Math.abs(x - APPLE.x) < 17 && Math.abs(z - APPLE.z) < 17) continue;
    if (x > O.x0 - 1 && x < O.x1 + 1 && z > O.z0 - 1 && z < O.z1 + 1) continue;
    if (x > K.x0 - 1 && x < K.x1 + 1 && z > K.z0 - 1 && z < K.z1 + 1) continue;
    crowd.push([x, 0.12, z]);
  }
  people(root, [...crowd, ...seat], updaters, { walk: 140 });
}

// ================================================================ the Big Apple
function drawBigApple(root) {
  const A = APPLE, R = A.r, ty = A.tunnelY - A.cy, tr = A.tunnelR;
  const g = new T.SphereGeometry(R, 96, 72);
  const p = g.attributes.position, n = p.count;
  const col = new Float32Array(n * 3), inHole = new Uint8Array(n);
  const skin = new T.Color(0xb80d24), blush = new T.Color(0xd9532b), flesh = new T.Color(0xf7ecc6), c = new T.Color();
  for (let i = 0; i < n; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ph = Math.acos(Math.max(-1, Math.min(1, y / R)));      // 0 at the top
    // apple shape: squat, wider at the shoulders, dimples top and bottom
    let k = 1 + 0.07 * Math.sin(ph * 1.2) * (y > 0 ? 1 : 0.4);
    if (ph < 0.42) k *= 1 - 0.32 * (1 - ph / 0.42) ** 2;
    if (ph > Math.PI - 0.35) k *= 1 - 0.2 * (1 - (Math.PI - ph) / 0.35) ** 2;
    x *= k; z *= k; y *= 0.93 * (ph < 0.42 ? 1 - 0.18 * (1 - ph / 0.42) ** 2 : 1);
    // the bite: a round tunnel along z at flight height, scalloped by teeth at both ends
    const dx = x, dy = y - ty, d = Math.hypot(dx, dy);
    const a = Math.atan2(dy, dx);
    const rim = tr + (Math.abs(z) > R * 0.7 ? 0.9 * Math.abs(Math.sin(a * 6)) * (Math.abs(z) / R - 0.7) / 0.3 : 0);
    let fl = false;
    if (d < rim) { const s = rim / Math.max(d, 1e-3); x = dx * s; y = ty + dy * s; fl = true; inHole[i] = 1; }
    p.setXYZ(i, x, y, z);
    if (fl) c.copy(flesh);
    else c.copy(skin).lerp(blush, Math.max(0, Math.min(0.6, 0.3 + 0.3 * Math.sin(Math.atan2(z, x) * 2 + 1) - (y / R) * 0.25)));
    col.set([c.r, c.g, c.b], 3 * i);
  }
  g.setAttribute("color", new T.BufferAttribute(col, 3));
  // the triangles that lay across the hole (all three corners pushed out to
  // the rim) would close it like a skin: drop them, so the tunnel is open
  const idx = g.index.array, keep = [];
  for (let k = 0; k < idx.length; k += 3) if (!(inHole[idx[k]] && inHole[idx[k + 1]] && inHole[idx[k + 2]])) keep.push(idx[k], idx[k + 1], idx[k + 2]);
  g.setIndex(keep);
  g.computeVertexNormals();
  g.translate(A.x, A.cy, A.z);
  mesh(root, g, std({ vertexColors: true, roughness: 0.3, metalness: 0.08, side: T.DoubleSide }));
  // the tunnel's inside: crisp white flesh, the core and its seeds
  const len = 2 * Math.sqrt(R * R - tr * tr) * 0.98;
  const tube = new T.CylinderGeometry(tr, tr, len, 40, 1, true); tube.rotateX(Math.PI / 2); tube.translate(A.x, A.tunnelY, A.z);
  const cells = canvasTex(128, 64, (g, w, h) => { g.fillStyle = "#fbf1d0"; g.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(214,190,120,${0.15 + Math.random() * 0.2})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 3 + Math.random() * 4, 2 + Math.random() * 3, Math.random() * 3, 0, 7); g.fill(); } });
  cells.repeat.set(3, 2);
  mesh(root, tube, std({ color: 0xffffff, map: cells, emissive: 0x6a5a30, emissiveIntensity: 0.55, roughness: 0.85, side: T.BackSide }), { cast: false, receive: false });
  const seeds = [];
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; const s = new T.SphereGeometry(0.5, 8, 6); s.scale(0.6, 0.6, 1.4); s.translate(A.x + Math.cos(a) * (tr - 0.05), A.tunnelY + Math.sin(a) * (tr - 0.05), A.z + (k % 2 ? 1.5 : -1.5)); seeds.push(s); }
  mesh(root, merge(seeds), std({ color: 0x3b2314, roughness: 0.5 }), { cast: false });
  // the stem and a leaf
  const top = A.cy + R * 0.93 * 0.82;
  const stem = new T.CylinderGeometry(0.45, 0.6, 6, 8); stem.rotateZ(0.18); stem.translate(A.x - 0.4, top + 2.6, A.z);
  mesh(root, stem, std({ color: 0x5a3a1f, roughness: 0.9 }));
  const leafShape = new T.Shape(); leafShape.moveTo(0, 0); leafShape.quadraticCurveTo(2.6, 2.2, 7, 0); leafShape.quadraticCurveTo(2.6, -2.2, 0, 0);
  const leaf = new T.ShapeGeometry(leafShape, 8); leaf.rotateX(-Math.PI / 2 + 0.5); leaf.rotateY(0.6); leaf.translate(A.x, top + 3.6, A.z);
  mesh(root, leaf, std({ color: 0x3f8f2f, roughness: 0.6, side: T.DoubleSide }));
  // a low plinth with a ring of planters round it
  const plinth = new T.CylinderGeometry(R * 0.8, R * 0.84, 0.6, 40); plinth.translate(A.x, 0.3, A.z);
  mesh(root, plinth, std({ color: 0x8b8580, roughness: 0.9 }), { cast: false });
}

// ================================================================ the Broadway marquee arch
function drawMarquee(root, updaters) {
  const M = MARQUEE, cz = (M.z0 + M.z1) / 2, w = M.x1 - M.x0, cx = (M.x0 + M.x1) / 2;
  const gold = std({ color: 0xcfa54a, metalness: 0.75, roughness: 0.3 });
  const legs = [];
  for (const x of [M.x0 + M.leg / 2, M.x1 - M.leg / 2]) {
    legs.push(box(x - M.leg / 2, x + M.leg / 2, 0, 1.2, M.z0 - 0.4, M.z1 + 0.4));
    const col = new T.CylinderGeometry(2.3, 2.7, M.y0 - 1.2, 16); col.translate(x, (M.y0 + 1.2) / 2, cz); legs.push(col);
    const cap = new T.CylinderGeometry(3.4, 2.3, 1.6, 16); cap.translate(x, M.y0 - 0.8, cz); legs.push(cap);
  }
  mesh(root, merge(legs), gold);
  // the sign: BROADWAY in red on cream, a gold frame, bulbs all round
  const face = canvasTex(2048, 272, (g, W, H) => {
    g.fillStyle = "#f6ead0"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#1d1d1f"; g.fillRect(14, 14, W - 28, H - 28);
    g.fillStyle = "#f6ead0"; g.fillRect(26, 26, W - 52, H - 52);
    g.font = FONT(210); g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "#b3121f"; g.fillText("BROADWAY", W / 2, H / 2 + 8, W * 0.86);
    g.fillStyle = "#ffcf3a";
    for (let x = 40; x < W - 30; x += 32) { for (const y of [20, H - 20]) { g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); } }
  }, false);
  const signBody = box(M.x0, M.x1, M.y0, M.top, M.z0, M.z1);
  mesh(root, signBody, gold);
  const fm = new T.MeshBasicMaterial({ map: face, color: 0xf0f0f0 });
  for (const s of [-1, 1]) {
    const p = new T.PlaneGeometry(w - 1.2, M.top - M.y0 - 1.0);
    if (s < 0) p.rotateY(Math.PI);
    p.translate(cx, (M.y0 + M.top) / 2, s > 0 ? M.z1 + 0.05 : M.z0 - 0.05);
    root.add(new T.Mesh(p, fm));
  }
  // chasing bulbs along the top and bottom edges, both faces
  const pts = [];
  for (const zf of [M.z0 - 0.3, M.z1 + 0.3]) for (const y of [M.y0 + 0.25, M.top - 0.25]) for (let x = M.x0 + 0.6; x <= M.x1 - 0.6; x += 1.2) pts.push([x, y, zf]);
  for (const x of [M.x0 + M.leg / 2, M.x1 - M.leg / 2]) for (let y = 2; y < M.y0 - 1; y += 1.4) for (const zf of [cz - 2.1, cz + 2.1]) pts.push([x, y, zf]);
  const L = lights(root, pts, 1.3, 0xffd27a);
  updaters.push((dt, t) => {
    for (let i = 0; i < pts.length; i++) { const b = 0.25 + 0.75 * ((Math.floor(t * 8) + i) % 3 === 0 ? 1 : 0.2); L.col[3 * i] = b; L.col[3 * i + 1] = 0.82 * b; L.col[3 * i + 2] = 0.45 * b; }
    L.geo.attributes.color.needsUpdate = true;
  });
}

// ================================================================ the Brooklyn Bridge tower
function drawBridge(root) {
  const B = BRIDGE, x0 = B.x - B.t / 2;
  const zN = B.line - B.span / 2 - B.pillar, zS = B.line + B.span / 2 + B.pier + B.span + B.pillar;
  const zc = (zN + zS) / 2;
  // the tower's face as a shape (X = zc - z, Y = y) with the two pointed arches cut up from the ground
  const arches = [[B.line - B.span / 2, B.line + B.span / 2], [B.line + B.span / 2 + B.pier, B.line + B.span / 2 + B.pier + B.span]];
  const pts = [[zN, 0], [zN, B.top], [zS, B.top], [zS, 0]];
  for (const [a0, a1] of [...arches].reverse()) {
    const s = a1 - a0;
    pts.push([a1, 0], [a1, B.spring]);
    // pointed (equilateral) arch: two arcs of radius s, centred on the springing points
    for (let k = 1; k <= 10; k++) { const th = (k / 10) * (Math.PI / 3); pts.push([a0 + s * Math.cos(th), B.spring + s * Math.sin(th)]); }
    for (let k = 9; k >= 0; k--) { const th = (k / 10) * (Math.PI / 3); pts.push([a1 - s * Math.cos(th), B.spring + s * Math.sin(th)]); }
    pts.push([a0, 0]);
  }
  const shape = new T.Shape(pts.map(([z, y]) => new T.Vector2(zc - z, y)));
  const geo = new T.ExtrudeGeometry(shape, { depth: B.t, bevelEnabled: false, curveSegments: 1 });
  geo.rotateY(Math.PI / 2);                     // shape X -> world -z (+zc), depth -> world +x
  geo.translate(x0, 0, zc);
  const p = geo.attributes.position, uv = geo.attributes.uv, nr = geo.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(nr.getX(i));
    uv.setXY(i, (ax > 0.5 ? p.getZ(i) : p.getX(i) + p.getZ(i)) / 4, p.getY(i) / 4);
  }
  const ashlar = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = "#b9ab93"; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) for (let x = ((y / 16) % 2) * 24; x < w + 48; x += 48) {
      const v = 0.92 + Math.random() * 0.1; g.fillStyle = `rgb(${185 * v | 0},${171 * v | 0},${147 * v | 0})`; g.fillRect(x - 47, y + 1, 46, 14);
    }
    g.fillStyle = "#b9ab93"; g.fillRect(0, 0, 4, 4);
  });
  const stone = std({ map: ashlar, roughness: 0.92 });
  mesh(root, geo, stone);
  // cornice and the recessed Gothic panels above the arches
  const deco = [box(x0 - 0.6, x0 + B.t + 0.6, B.top - 3, B.top - 1.5, zN - 0.6, zS + 0.6), box(x0 - 0.3, x0 + B.t + 0.3, B.top - 1.5, B.top, zN - 0.3, zS + 0.3)];
  mesh(root, merge(deco), stone);
  const dark = [];
  for (const [a0, a1] of arches) for (const xf of [x0 - 0.05, x0 + B.t + 0.05]) {
    // two tall lancet panels over each arch
    for (const [c0, c1] of [[a0 + 3, (a0 + a1) / 2 - 1], [(a0 + a1) / 2 + 1, a1 - 3]]) dark.push(box(xf - 0.05, xf + 0.05, B.spring + 21, B.top - 8, c0, c1));
  }
  mesh(root, merge(dark), std({ color: 0x8c8069, roughness: 0.95 }), { cast: false });
  // the main cables along both kerbs of 50th St, sagging to anchorages at
  // the street corners, with vertical suspenders and the diagonal stays
  const wire = std({ color: 0x5b5f63, roughness: 0.5, metalness: 0.6 });
  const strands = [];
  const seg = (a, b, r) => { const d = new T.Vector3().subVectors(b, a), L = d.length(); const c = new T.CylinderGeometry(r, r, L, 5); c.translate(0, L / 2, 0); c.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize())); return at(c, a.x, a.y, a.z); };
  for (const z of [B.line - B.span / 2 + 0.5, B.line + B.span / 2 - 0.5]) {
    for (const [xe, sgn] of [[B.x - B.reach, -1], [B.x + B.reach, 1]]) {
      const xt = B.x + sgn * (B.t / 2), yt = B.top - 4, ye = 4;
      const cable = (s) => new T.Vector3(xt + (xe - xt) * s, ye + (yt - ye) * (1 - s) ** 1.7, z);
      for (let k = 0; k < 16; k++) strands.push(seg(cable(k / 16), cable((k + 1) / 16), 0.32));
      for (let k = 1; k < 16; k++) { const c = cable(k / 16); if (c.y > 6) strands.push(seg(new T.Vector3(c.x, 5, z), c, 0.07)); }
      for (let k = 1; k <= 4; k++) { const c = cable(k / 5); strands.push(seg(new T.Vector3(xt, yt + 1, z), new T.Vector3(c.x, 5.2, z), 0.08)); }
      // granite anchorage on the corner
      strands.push(null);
      mesh(root, box(xe - 2.5, xe + 2.5, 0, 5.5, z - 2, z + 2), stone);
    }
  }
  mesh(root, merge(strands), wire, { cast: false });
}

// ================================================================ more helpers
// An upright prism over a polygon [[x, z], ...] (any winding), walls UV'd in metres.
function prism(poly, y0, y1, tw = 4, th = 4, cap = true) {
  let area = 0;
  for (let i = 0; i < poly.length; i++) { const [x1, z1] = poly[i], [x2, z2] = poly[(i + 1) % poly.length]; area += x1 * z2 - x2 * z1; }
  const pos = [], nor = [], uv = [];
  let run = 0;
  for (let i = 0; i < poly.length; i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length];
    const ex = bx - ax, ez = bz - az, L = Math.hypot(ex, ez);
    // outward normal: for area > 0 (counter-clockwise in x-z) it is (ez, -ex)
    let nx = ez / L, nz = -ex / L; if (area < 0) { nx = -nx; nz = -nz; }
    const A = [ax, y0, az], B = [bx, y0, bz], C = [bx, y1, bz], D = [ax, y1, az];
    const ua = run / tw, ub = (run + L) / tw, va = y0 / th, vb = y1 / th;
    const abcOut = -ez * nx + ex * nz > 0;             // (B-A) x up = (-ez, 0, ex)
    const tri = abcOut ? [[A, ua, va], [B, ub, va], [C, ub, vb], [A, ua, va], [C, ub, vb], [D, ua, vb]] : [[A, ua, va], [C, ub, vb], [B, ub, va], [A, ua, va], [D, ua, vb], [C, ub, vb]];
    for (const [P, u, v] of tri) { pos.push(...P); nor.push(nx, 0, nz); uv.push(u, v); }
    run += L;
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  if (!cap) return g;
  const sh = new T.Shape(poly.map(([x, z]) => new T.Vector2(x, -z)));
  const top = new T.ShapeGeometry(sh); top.rotateX(-Math.PI / 2); top.translate(0, y1, 0);
  const tu = top.attributes.uv; for (let i = 0; i < tu.count; i++) tu.setXY(i, 0.01, 0.99);
  return merge([g, top]);
}
// A gable roof along x (ridge along x) or z over a box footprint.
function gable(x0, x1, z0, z1, y0, ridge, alongX = true) {
  const g = new T.BufferGeometry();
  const P = alongX
    ? [[x0, y0, z0], [x1, y0, z0], [x1, ridge, (z0 + z1) / 2], [x0, ridge, (z0 + z1) / 2], [x0, y0, z1], [x1, y0, z1]]
    : [[x0, y0, z0], [x0, y0, z1], [(x0 + x1) / 2, ridge, z1], [(x0 + x1) / 2, ridge, z0], [x1, y0, z0], [x1, y0, z1]];
  const tri = [[0, 2, 1], [0, 3, 2], [4, 5, 2], [4, 2, 3], [0, 4, 3], [1, 2, 5]];
  const pos = [];
  for (const t of tri) for (const k of t) pos.push(...P[k]);
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  // make every face show from outside whichever way it was wound
  return g;
}
const byKind = (world, kind) => world.buildings.filter((b) => b.kind === kind);
const edges = (b) => ({ x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: b.z - b.d / 2, z1: b.z + b.d / 2 });

// Instanced copies of one geometry at [x, y, z, rotY, scale] spots.
function scatter(root, geo, mat, spots, { cast = true, colors = null } = {}) {
  if (!spots.length) return null;
  const m = new T.InstancedMesh(geo, mat, spots.length);
  const M = new T.Matrix4(), Q = new T.Quaternion(), V = new T.Vector3(), S = new T.Vector3(), Y = new T.Vector3(0, 1, 0);
  spots.forEach(([x, y, z, r = 0, s = 1, sy = s], i) => { Q.setFromAxisAngle(Y, r); V.set(x, y, z); S.set(s, sy, s); M.compose(V, Q, S); m.setMatrixAt(i, M); if (colors) m.setColorAt(i, new T.Color(colors(i))); });
  m.castShadow = cast; m.receiveShadow = true;
  root.add(m);
  return m;
}

// A round-crowned park tree (London plane, elm): trunk and crown, instanced.
function trees(root, spots) {
  if (!spots.length) return;
  const trunk = at(new T.CylinderGeometry(0.22, 0.34, 4, 6), 0, 2, 0);
  const crown = merge([at(new T.IcosahedronGeometry(2.6, 1), 0, 5.6, 0), at(new T.IcosahedronGeometry(2.0, 1), 1.2, 6.8, 0.6), at(new T.IcosahedronGeometry(1.9, 1), -1.1, 6.6, -0.5)]);
  const greens = [0x4f7f3a, 0x5c8a3f, 0x456f35, 0x6a9446, 0x3f6a32];
  scatter(root, trunk, std({ color: 0x5a4636, roughness: 1 }), spots);
  scatter(root, crown, std({ roughness: 0.9, flatShading: true }), spots, { colors: (i) => greens[i % greens.length] });
}
function lawn(root, x0, x1, z0, z1, color = 0x6c9a4f, y = 0.09) {
  const tex = canvasTex(64, 64, (g, w) => { g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, w); for (let i = 0; i < 400; i++) { const k = 200 + Math.random() * 55 | 0; g.fillStyle = `rgba(${k - 60},${k},${k - 80},0.25)`; g.fillRect(Math.random() * w, Math.random() * w, 2, 2); } });
  const p = new T.PlaneGeometry(x1 - x0, z1 - z0); p.rotateX(-Math.PI / 2); p.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  const u = p.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * (x1 - x0) / 10, u.getY(i) * (z1 - z0) / 10);
  return mesh(root, p, std({ color, map: tex, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3 }), { cast: false });
}

// ================================================================ Flatiron Building
function drawFlatiron(root) {
  const { FLATIRON: FI } = NY;
  // the footprint with a rounded prow
  const poly = [[FI.x0, FI.z1], [FI.x0, FI.z0 + 1.5]];
  for (let k = 0; k <= 6; k++) { const a = Math.PI + (k / 6) * Math.PI * 0.62; poly.push([FI.x0 + 1.5 + Math.cos(a) * 1.5 + 1.5 * (k / 6), FI.z0 + 1.5 + Math.sin(a) * 1.5]); }
  poly.push([FI.east(FI.z1), FI.z1]);
  const wall = std({ map: punchedWindows({ wall: "#e2d4bb", win: "#45505e", cols: 3, rows: 2, w0: 0.26, h0: 0.62 }), roughness: 0.85 });
  const base = std({ map: punchedWindows({ wall: "#cbbb9f", win: "#2f3742", cols: 2, rows: 1, w0: 0.42, h0: 0.7 }), roughness: 0.9 });
  mesh(root, prism(poly, 9, FI.h - 3, 3.6, 7.2), wall);
  mesh(root, prism(poly, 0, 9, 4.5, 9, false), base);
  // the heavy cornice and the attic above it
  const grow = (pl, d) => { const cx = pl.reduce((a, p) => a + p[0], 0) / pl.length, cz = pl.reduce((a, p) => a + p[1], 0) / pl.length; return pl.map(([x, z]) => { const L = Math.hypot(x - cx, z - cz); return [x + ((x - cx) / L) * d, z + ((z - cz) / L) * d]; }); };
  mesh(root, merge([prism(grow(poly, 0.9), FI.h - 3, FI.h - 1.4, 4, 4), prism(poly, FI.h - 1.4, FI.h, 4, 4)]), std({ color: 0xcdbd9f, roughness: 0.85 }));
}

// ================================================================ parks: Madison Square, Bryant Park
function drawSmallParks(root, world, rs) {
  for (const b of byKind(world, "ny-park")) {
    const e = edges(b);
    lawn(root, e.x0, e.x1, e.z0, e.z1);
    const spots = [];
    for (let k = 0; k < (b.w * b.d) / 70; k++) {
      const x = e.x0 + 3 + rs() * (b.w - 6), z = e.z0 + 3 + rs() * (b.d - 6);
      if (Math.abs(x - (e.x0 + e.x1) / 2) < 2.5) continue;              // the central path
      spots.push([x, 0, z, rs() * 6.28, 0.85 + rs() * 0.35]);
    }
    trees(root, spots);
    // a paved path down the middle
    const path = new T.PlaneGeometry(4, b.d); path.rotateX(-Math.PI / 2); path.translate(b.x, 0.11, b.z);
    mesh(root, path, std({ color: 0xc9c2b4, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -4 }), { cast: false });
  }
  // the burger stand in Madison Square Park, where the famous one began, with its queue
  const sx = 72, sz = -22;
  mesh(root, merge([box(sx - 4, sx + 4, 0, 3.2, sz - 3, sz + 3), box(sx - 5, sx + 5, 3.2, 3.6, sz - 4, sz + 4)]), std({ color: 0x9aa3a8, roughness: 0.4, metalness: 0.5 }));
  mesh(root, box(sx - 3.6, sx + 3.6, 3.7, 4.6, sz - 0.1, sz + 0.1), std({ color: 0x2e7d32, roughness: 0.6 }));
  const q = [];
  for (let k = 0; k < 14; k++) q.push([sx - 5 - k * 0.9, 0.1, sz + 4 + Math.sin(k) * 0.4, Math.PI / 2]);
  people(root, q, []);
}

// ================================================================ New York Public Library
function drawLibrary(root, world) {
  const [L] = byKind(world, "nypl"); if (!L) return;
  const e = edges(L);
  const marble = std({ map: punchedWindows({ wall: "#e8e2d4", win: "#4a4f57", cols: 2, rows: 1, w0: 0.32, h0: 0.66 }), roughness: 0.75 });
  mesh(root, box(e.x0, e.x1, 0, L.h - 4, e.z0, e.z1, 6, 9), marble);
  mesh(root, merge([box(e.x0 - 0.6, e.x1 + 0.6, L.h - 4, L.h - 2.8, e.z0 - 0.6, e.z1 + 0.6), box(e.x0 + 1, e.x1 - 1, L.h - 2.8, L.h, e.z0 + 1, e.z1 - 1)]), std({ color: 0xe2dccc, roughness: 0.8 }));
  // the portico on 5th: six pairs of Corinthian columns, three dark arches
  const fx = e.x1, cz = L.z, cols = [], arch = [];
  for (let k = 0; k < 6; k++) for (const o of [-0.7, 0.7]) { const c = new T.CylinderGeometry(0.55, 0.6, 15, 10); c.translate(fx + 2, 1.4 + 7.5, cz - 13 + k * 5.2 + o); cols.push(c); }
  cols.push(box(fx, fx + 3, 16.4, 18.6, cz - 15, cz + 15), box(fx, fx + 2.6, 18.6, 22, cz - 14, cz + 14));
  for (const o of [-5.2, 0, 5.2]) arch.push(box(fx + 0.02, fx + 0.1, 3, 13.5, cz + o - 1.8, cz + o + 1.8));
  mesh(root, merge(cols), std({ color: 0xece7da, roughness: 0.7 }));
  mesh(root, merge(arch), std({ color: 0x2c2b29, roughness: 0.9 }), { cast: false });
  // the terrace, the steps and the two lions, Patience and Fortitude
  const [Tc] = byKind(world, "nypl-terrace");
  if (Tc) { const t = edges(Tc); mesh(root, box(t.x0, t.x1, 0, Tc.h, t.z0, t.z1), std({ color: 0xd7d0c0, roughness: 0.9 }), { cast: false }); }
  const lion = merge([
    at(new T.BoxGeometry(1.6, 1.4, 1.5), 0, 2.8, 0),                      // plinth top
    at(new T.SphereGeometry(1, 12, 8).scale(1.9, 0.75, 0.75), 0.2, 4.1, 0),  // body, lying
    at(new T.SphereGeometry(0.75, 12, 10), 1.65, 4.75, 0),                // mane
    at(new T.SphereGeometry(0.45, 10, 8), 2.15, 4.7, 0),                  // face
    at(new T.BoxGeometry(1.2, 0.35, 0.3), 1.6, 3.65, 0.38), at(new T.BoxGeometry(1.2, 0.35, 0.3), 1.6, 3.65, -0.38),
  ]);
  const ped = at(new T.BoxGeometry(4.2, 2.2, 2.4), 0.4, 1.1, 0);
  const ls = [[Tc ? edges(Tc).x1 - 3 : fx + 14, 0, cz - 9, 0], [Tc ? edges(Tc).x1 - 3 : fx + 14, 0, cz + 9, 0]];
  scatter(root, ped, std({ color: 0xd9d2c3, roughness: 0.9 }), ls.map(([x, y, z, r]) => [x, y, z, r, 1.5]));
  scatter(root, lion, std({ color: 0xd8cdb7, roughness: 0.65 }), ls.map(([x, y, z, r]) => [x, y, z, r, 1.5]));
}

// ================================================================ Macy's
function drawMacys(root, world) {
  const [M] = byKind(world, "macys"); if (!M) return;
  const e = edges(M);
  mesh(root, box(e.x0, e.x1, 0, M.h, e.z0, e.z1, 3.6, 3.6), std({ map: punchedWindows({ wall: "#8f5a45", win: "#2e3540", cols: 2, rows: 1, w0: 0.32, h0: 0.56 }), roughness: 0.85 }));
  mesh(root, merge([box(e.x0 - 0.5, e.x1 + 0.5, M.h - 1.2, M.h, e.z0 - 0.5, e.z1 + 0.5)]), std({ color: 0x6d4234, roughness: 0.9 }));
  // the big red star over the 34th St entrance, the black canopies
  const star = new T.Shape();
  for (let k = 0; k <= 10; k++) { const a = Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? 2.2 : 5.4; if (k === 0) star.moveTo(Math.cos(a) * r, Math.sin(a) * r); else star.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  const sg = new T.ExtrudeGeometry(star, { depth: 0.5, bevelEnabled: false }); sg.translate(M.x, 30, e.z1 + 0.1);
  mesh(root, sg, new T.MeshStandardMaterial({ color: 0xe3001b, emissive: 0x6a0008, emissiveIntensity: 0.6, roughness: 0.4 }));
  const can = [];
  for (let k = 0; k < 4; k++) can.push(box(e.x0 + 3 + k * 12, e.x0 + 12 + k * 12, 4.6, 5.0, e.z1, e.z1 + 2.6));
  mesh(root, merge(can), std({ color: 0x151515, roughness: 0.6 }));
}

// ================================================================ Rockefeller Center and Radio City
function drawRockefeller(root, world, updaters, rs) {
  const lime = std({ map: stoneStripes({ wall: "#d6cfc0", glass: "#454e5b", spandrel: "#7f8790", cols: 3, frac: 0.34 }), roughness: 0.8 });
  const [wing, slab] = byKind(world, "rock30");
  if (wing && slab) {
    const w = edges(wing), s = edges(slab);
    mesh(root, box(w.x0, w.x1, 0, wing.h, w.z0, w.z1, 4, 4), lime);
    // the slab, full width to 140 m, then its famous setbacks on the long sides
    const parts = [box(s.x0, s.x1, wing.h, 140, s.z0, s.z1, 4, 4)];
    let z0 = s.z0, z1 = s.z1, y = 140;
    for (const [dz, top] of [[2, 175], [2, 205], [2, 230], [1.5, slab.h]]) { z0 += dz; z1 -= dz; parts.push(box(s.x0 + 1, s.x1 - 1, y, top, z0, z1, 4, 4)); y = top; }
    mesh(root, merge(parts), lime);
    // Top of the Rock: glass screens round the decks
    mesh(root, merge([box(s.x0 + 1, s.x1 - 1, slab.h, slab.h + 2.6, z0 - 0.1, z0 + 0.1), box(s.x0 + 1, s.x1 - 1, slab.h, slab.h + 2.6, z1 - 0.1, z1 + 0.1)]), new T.MeshStandardMaterial({ color: 0xbfd6e8, transparent: true, opacity: 0.45, roughness: 0.05, metalness: 0.3 }), { cast: false });
  }
  const [mf] = byKind(world, "rock-low");
  if (mf) { const e = edges(mf); mesh(root, box(e.x0, e.x1, 0, mf.h, e.z0, e.z1, 4, 4), lime); }
  // the plaza: the summer rink with skaters, Prometheus over his fountain, the flags
  const rink = { x0: -44, x1: -27, z0: -326, z1: -306 };
  mesh(root, merge([box(rink.x0 - 0.6, rink.x1 + 0.6, 0, 0.9, rink.z0 - 0.6, rink.z0), box(rink.x0 - 0.6, rink.x1 + 0.6, 0, 0.9, rink.z1, rink.z1 + 0.6), box(rink.x1, rink.x1 + 0.6, 0, 0.9, rink.z0, rink.z1)]), std({ color: 0xb7ae9e, roughness: 0.8 }));
  const floor = new T.PlaneGeometry(rink.x1 - rink.x0, rink.z1 - rink.z0); floor.rotateX(-Math.PI / 2); floor.translate((rink.x0 + rink.x1) / 2, 0.14, (rink.z0 + rink.z1) / 2);
  mesh(root, floor, std({ color: 0x7fb7c9, roughness: 0.25, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -4 }), { cast: false });
  const skaters = [];
  for (let k = 0; k < 18; k++) skaters.push([rink.x0 + 2 + rs() * (rink.x1 - rink.x0 - 4), 0.15, rink.z0 + 2 + rs() * (rink.z1 - rink.z0 - 4)]);
  people(root, skaters, updaters, { walk: 18 });
  const [pr] = byKind(world, "prometheus");
  if (pr) {
    const gold = new T.MeshStandardMaterial({ color: 0xe2b23a, metalness: 1, roughness: 0.22, emissive: 0x3a2600 });
    const fig = merge([
      at(new T.SphereGeometry(1, 12, 8).scale(2.6, 0.75, 0.9), 0, 0, 0),                        // body, flying
      at(new T.SphereGeometry(0.55, 10, 8), 2.6, 0.5, 0),                                       // head
      at(new T.CylinderGeometry(0.28, 0.22, 2.6, 6).rotateZ(0.9), 2.4, 1.6, 0.4),               // the arm with fire
      at(new T.ConeGeometry(0.5, 1.2, 8), 3.4, 2.6, 0.5),                                       // the fire
      at(new T.CylinderGeometry(0.3, 0.2, 3.2, 6).rotateZ(1.25), -2.6, -0.6, 0.3),              // legs
      at(new T.CylinderGeometry(0.3, 0.2, 3.2, 6).rotateZ(1.4), -2.4, -0.3, -0.4),
    ]);
    fig.rotateY(Math.PI / 2 + 0.2); fig.translate(pr.x, 5.6, pr.z);
    mesh(root, fig, gold);
    const ring = new T.TorusGeometry(3.6, 0.18, 8, 40); ring.rotateY(Math.PI / 2); ring.rotateX(0.4); ring.translate(pr.x, 5.4, pr.z);
    mesh(root, ring, gold);
    mesh(root, at(new T.DodecahedronGeometry(2.2, 0).scale(1.3, 0.9, 1.6), pr.x - 1, 1.6, pr.z), std({ color: 0x6d655a, roughness: 0.9, flatShading: true }));
    mesh(root, box(pr.x - 4, pr.x + 3, 0, 1.2, pr.z - 6, pr.z + 6), std({ color: 0x9e968a, roughness: 0.8 }));
  }
  // the ring of flags round the rink
  const flagSpots = [];
  for (let k = 0; k < 13; k++) { flagSpots.push([rink.x0 + 0.5 + k * ((rink.x1 - rink.x0) / 12), 0, rink.z0 - 1.6]); flagSpots.push([rink.x0 + 0.5 + k * ((rink.x1 - rink.x0) / 12), 0, rink.z1 + 1.6]); }
  scatter(root, at(new T.CylinderGeometry(0.05, 0.07, 8, 5), 0, 4, 0), std({ color: 0xd9dde0, metalness: 0.7, roughness: 0.3 }), flagSpots, { cast: false });
  const flagCols = [0xc8102e, 0x002868, 0x009739, 0xffd100, 0xffffff, 0x0033a0, 0xef3340, 0x00843d, 0xff6900, 0x6d2077];
  const flags = scatter(root, at(new T.PlaneGeometry(1.8, 1.1), 0.95, 7.3, 0), std({ side: T.DoubleSide, roughness: 0.8 }), flagSpots.map(([x, y, z]) => [x, y, z, 0.2]), { cast: false, colors: (i) => flagCols[i % flagCols.length] });
  if (flags) {
    flags.instanceMatrix.setUsage(T.DynamicDrawUsage);
    const M = new T.Matrix4(), Q = new T.Quaternion(), V = new T.Vector3(), S = new T.Vector3(1, 1, 1), Y = new T.Vector3(0, 1, 0);
    updaters.push((dt, t) => { flagSpots.forEach(([x, y, z], i) => { Q.setFromAxisAngle(Y, 0.9 + 0.35 * Math.sin(t * 2.2 + i)); V.set(x, y, z); M.compose(V, Q, S); flags.setMatrixAt(i, M); }); flags.instanceMatrix.needsUpdate = true; });
  }
  // the Channel Gardens: planters from 5th Ave to the rink
  const pl = [];
  for (let k = 0; k < 4; k++) pl.push(box(-26 + k * 3, -24 + k * 3, 0, 0.9, -318, -310));
  mesh(root, merge(pl), std({ color: 0x8e8578, roughness: 0.9 }), { cast: false });
  scatter(root, at(new T.IcosahedronGeometry(0.9, 0), 0, 1.1, 0), std({ roughness: 0.9, flatShading: true }), [0, 1, 2, 3].flatMap((k) => [[-25 + k * 3, 0, -316], [-25 + k * 3, 0, -312]]), { colors: (i) => [0xe75480, 0xf2c14e, 0x5c8a3f, 0xd94f30][i % 4] });

  // Radio City Music Hall: the building, its marquee wrapping the corner, the vertical sign
  const rc = byKind(world, "radio-city");
  const body = rc.find((b) => !b.y0), marq = rc.find((b) => b.y0 && b.h < 12), sign = rc.find((b) => b.y0 && b.h > 12);
  if (body) { const e = edges(body); mesh(root, box(e.x0, e.x1, 0, body.h, e.z0, e.z1, 4, 4), std({ map: stoneStripes({ wall: "#cbb79b", glass: "#3b3f47", spandrel: "#8a7f72", cols: 2, frac: 0.25 }), roughness: 0.85 })); }
  const neon = (txt, w, h, vertical) => canvasTex(w, h, (g, W, H) => {
    g.fillStyle = "#101826"; g.fillRect(0, 0, W, H);
    g.strokeStyle = "#c9a54a"; g.lineWidth = 8; g.strokeRect(6, 6, W - 12, H - 12);
    g.fillStyle = "#ff2a3a"; g.shadowColor = "#ff4050"; g.shadowBlur = 18; g.textAlign = "center"; g.textBaseline = "middle";
    if (vertical) { g.font = FONT(H / (txt.length + 1.2)); [...txt].forEach((ch, i) => g.fillText(ch, W / 2, (H * (i + 0.85)) / (txt.length + 0.7))); }
    else { g.font = FONT(H * 0.55); g.fillText(txt, W / 2, H / 2 + 4, W * 0.94); }
  }, false);
  if (marq) {
    const e = edges(marq);
    mesh(root, box(e.x0, e.x1, marq.y0, marq.h, e.z0, e.z1), std({ color: 0x1c2433, roughness: 0.5, metalness: 0.4 }));
    const tex = neon("RADIO CITY MUSIC HALL", 1024, 96, false), m = new T.MeshBasicMaterial({ map: tex });
    const p = new T.PlaneGeometry(e.x1 - e.x0 - 0.6, marq.h - marq.y0 - 0.6); p.translate((e.x0 + e.x1) / 2, (marq.y0 + marq.h) / 2, e.z1 + 0.03);
    root.add(new T.Mesh(p, m));
  }
  if (sign) {
    const e = edges(sign);
    mesh(root, box(e.x0, e.x1, sign.y0, sign.h, e.z0, e.z1), std({ color: 0x1c2433, roughness: 0.5, metalness: 0.4 }));
    const tex = neon("RADIO CITY", 128, 1024, true), m = new T.MeshBasicMaterial({ map: tex });
    for (const sd of [-1, 1]) { const p = new T.PlaneGeometry(e.z1 - e.z0 - 0.8, sign.h - sign.y0 - 0.8); p.rotateY(sd * Math.PI / 2); p.translate(sd > 0 ? e.x1 + 0.03 : e.x0 - 0.03, (sign.y0 + sign.h) / 2, (e.z0 + e.z1) / 2); root.add(new T.Mesh(p, m)); }
  }
  // the International Building and Atlas holding up the heavens
  const [ib] = byKind(world, "intl-bldg");
  if (ib) { const e = edges(ib); mesh(root, box(e.x0, e.x1, 0, ib.h, e.z0, e.z1, 4, 4), lime); }
  const [atl] = byKind(world, "atlas");
  if (atl) {
    const bronze = std({ color: 0x4f5a4a, metalness: 0.6, roughness: 0.45 });
    mesh(root, box(atl.x - 3, atl.x + 3, 0, 4.5, atl.z - 3, atl.z + 3), std({ color: 0x8c8478, roughness: 0.8 }));
    const man = merge([at(new T.CylinderGeometry(0.9, 0.7, 3.2, 8), 0, 6.3, 0), at(new T.SphereGeometry(0.55, 10, 8), 0.35, 8.1, 0), at(new T.CylinderGeometry(0.35, 0.35, 3, 6).rotateZ(0.5), -0.6, 4.9, 0.5), at(new T.CylinderGeometry(0.35, 0.35, 3, 6).rotateZ(-0.4), 0.6, 4.9, -0.5)]);
    man.translate(atl.x, 0, atl.z); mesh(root, man, bronze);
    const sphere = [];
    for (const [rx, ry] of [[0, 0], [Math.PI / 2, 0], [Math.PI / 2, Math.PI / 2], [0.4, 0.8]]) { const tr = new T.TorusGeometry(3.4, 0.13, 6, 36); tr.rotateX(rx); tr.rotateY(ry); tr.translate(atl.x, 10.2, atl.z); sphere.push(tr); }
    mesh(root, merge(sphere), bronze);
  }
}

// ================================================================ St Patrick's Cathedral
function drawStPats(root, world) {
  const parts = byKind(world, "st-pats");
  if (!parts.length) return;
  const marble = std({ map: punchedWindows({ wall: "#ece6d9", win: "#4d5566", cols: 1, rows: 1, w0: 0.22, h0: 0.75 }), roughness: 0.7 });
  const roof = std({ color: 0x6f787b, roughness: 0.7, metalness: 0.2, side: T.DoubleSide });
  const nave = parts.find((b) => b.w > 40), trans = parts.find((b) => b.d > 40);
  const n = edges(nave), t = edges(trans);
  mesh(root, merge([box(n.x0, n.x1, 0, 26, n.z0, n.z1, 7, 13), box(t.x0, t.x1, 0, 24, t.z0, t.z1, 7, 12)]), marble);
  mesh(root, merge([gable(n.x0, n.x1, n.z0, n.z1, 26, nave.h, true), gable(t.x0, t.x1, t.z0, t.z1, 24, trans.h, false)]), roof);
  // the apse at the east end
  const apse = new T.CylinderGeometry((n.z1 - n.z0) / 2, (n.z1 - n.z0) / 2, 22, 16, 1, false, 0, Math.PI); apse.translate(n.x1, 11, nave.z);
  mesh(root, apse, marble);
  // buttresses with pinnacles along the nave
  const bt = [];
  for (let x = n.x0 + 6; x < n.x1 - 2; x += 7) for (const z of [n.z0 - 1, n.z1 + 1]) { bt.push(box(x - 0.8, x + 0.8, 0, 27, z - 1, z + 1)); const pn = new T.ConeGeometry(0.9, 4, 4); pn.translate(x, 29, z); bt.push(pn); }
  mesh(root, merge(bt), std({ color: 0xe6dfd0, roughness: 0.75 }));
  // the twin towers and their spires, the gable with the rose window between them
  const towers = parts.filter((b) => b.w === 12);
  const spire = std({ color: 0xe9e3d6, roughness: 0.7 });
  const sp = [];
  for (const tw of towers) {
    const e = edges(tw);
    mesh(root, box(e.x0, e.x1, 0, 50, e.z0, e.z1, 6, 10), marble);
    const c = new T.CylinderGeometry(0.3, 5, 50, 8); c.rotateY(Math.PI / 8); c.translate(tw.x, 75, tw.z); sp.push(c);
    for (const [dx, dz] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) { const p = new T.ConeGeometry(0.8, 7, 4); p.translate(tw.x + dx, 53.5, tw.z + dz); sp.push(p); }
    sp.push(box(e.x0 - 0.4, e.x1 + 0.4, 49, 50.5, e.z0 - 0.4, e.z1 + 0.4));
  }
  mesh(root, merge(sp), spire);
  const fz0 = towers.length === 2 ? Math.min(...towers.map((b) => b.z)) + 6 : n.z0, fz1 = towers.length === 2 ? Math.max(...towers.map((b) => b.z)) - 6 : n.z1;
  const front = new T.Shape([new T.Vector2(fz0, 0), new T.Vector2(fz1, 0), new T.Vector2(fz1, 30), new T.Vector2((fz0 + fz1) / 2, 42), new T.Vector2(fz0, 30)]);
  const fg = new T.ExtrudeGeometry(front, { depth: 2, bevelEnabled: false }); fg.rotateY(-Math.PI / 2); fg.translate(n.x0 + 0.5, 0, 0);
  mesh(root, fg, std({ color: 0xebe5d8, roughness: 0.7 }));
  const rose = canvasTex(128, 128, (g, w) => { g.fillStyle = "#2b3550"; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill(); g.strokeStyle = "#d9cfb8"; g.lineWidth = 5; for (let k = 0; k < 12; k++) { g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + 60 * Math.cos(k * Math.PI / 6), 64 + 60 * Math.sin(k * Math.PI / 6)); g.stroke(); } g.beginPath(); g.arc(64, 64, 22, 0, 7); g.stroke(); g.beginPath(); g.arc(64, 64, 61, 0, 7); g.stroke(); }, false);
  const rg = new T.CircleGeometry(4.2, 24); rg.rotateY(-Math.PI / 2); rg.translate(n.x0 - 1.56, 25, (fz0 + fz1) / 2);
  root.add(new T.Mesh(rg, new T.MeshStandardMaterial({ map: rose, transparent: true, roughness: 0.4 })));
  const door = new T.Shape([new T.Vector2(-3.2, 0), new T.Vector2(3.2, 0), new T.Vector2(3.2, 8), new T.Vector2(0, 13), new T.Vector2(-3.2, 8)]);
  const dg = new T.ShapeGeometry(door); dg.rotateY(-Math.PI / 2); dg.translate(n.x0 - 1.57, 0, (fz0 + fz1) / 2);
  mesh(root, dg, std({ color: 0x3a3026, roughness: 0.8 }), { cast: false });
}

// ================================================================ Grand Army Plaza: the Plaza Hotel, the fountain, the GM Building and its cube
function drawGrandArmyPlaza(root, world, updaters) {
  const [ph] = byKind(world, "plaza-hotel");
  if (ph) {
    const e = edges(ph), roofY = ph.h - 14;
    mesh(root, box(e.x0, e.x1, 0, roofY, e.z0, e.z1, 3.2, 3.6), std({ map: punchedWindows({ wall: "#ece4d2", win: "#4b5361", cols: 2, rows: 1, w0: 0.34, h0: 0.56 }), roughness: 0.8 }));
    // the green copper mansard with its dormers and corner turrets
    const cop = std({ color: 0x6e9e8c, roughness: 0.55, metalness: 0.25 });
    const m = new T.CylinderGeometry(Math.SQRT1_2 * Math.min(e.x1 - e.x0, e.z1 - e.z0) * 0.86, Math.SQRT1_2 * Math.min(e.x1 - e.x0, e.z1 - e.z0), 12, 4, 1);
    m.rotateY(Math.PI / 4); m.scale((e.x1 - e.x0) / Math.min(e.x1 - e.x0, e.z1 - e.z0), 1, (e.z1 - e.z0) / Math.min(e.x1 - e.x0, e.z1 - e.z0)); m.translate(ph.x, roofY + 6, ph.z);
    const tur = [];
    for (const [x, z] of [[e.x0, e.z0], [e.x1, e.z0], [e.x0, e.z1], [e.x1, e.z1]]) { const c = new T.CylinderGeometry(2.6, 2.6, 8, 12); c.translate(x, roofY + 4, z); tur.push(c); const k = new T.ConeGeometry(3, 7, 12); k.translate(x, roofY + 11.5, z); tur.push(k); }
    mesh(root, merge([m, ...tur.filter((_, i) => i % 2 === 1)]), cop);
    mesh(root, merge(tur.filter((_, i) => i % 2 === 0)), std({ color: 0xe4dccb, roughness: 0.8 }));
    const dorm = [];
    for (let x = e.x0 + 4; x < e.x1 - 3; x += 5) for (const z of [e.z0 + 1.2, e.z1 - 1.2]) dorm.push(box(x - 1, x + 1, roofY + 1, roofY + 4, z - 0.8, z + 0.8));
    for (let z = e.z0 + 4; z < e.z1 - 3; z += 5) for (const x of [e.x0 + 1.2, e.x1 - 1.2]) dorm.push(box(x - 0.8, x + 0.8, roofY + 1, roofY + 4, z - 1, z + 1));
    mesh(root, merge(dorm), std({ color: 0xe9e2d1, roughness: 0.8 }));
    // flags over the entrance on the plaza side
    scatter(root, at(new T.PlaneGeometry(2.4, 1.4), 1.3, 0, 0), std({ side: T.DoubleSide }), [0, 1, 2].map((k) => [e.x1 + 0.2, 12, ph.z - 4 + k * 4, -Math.PI / 2]), { cast: false, colors: (i) => [0xb22234, 0xffffff, 0x3c3b6e][i] });
  }
  const [pf] = byKind(world, "pulitzer");
  if (pf) {
    const stone = std({ color: 0xcfc8bb, roughness: 0.8 }), water = std({ color: 0x5aa7c9, roughness: 0.08, metalness: 0.2 });
    const st = [], wt = [];
    [[6, 0.9], [4.6, 2.6], [3.2, 4.4], [2.0, 6.0], [1.2, 7.2]].forEach(([r, y]) => { const b = new T.CylinderGeometry(r, r * 0.8, 0.8, 28); b.translate(pf.x, y - 0.4, pf.z); st.push(b); const w = new T.CylinderGeometry(r * 0.92, r * 0.92, 0.05, 28); w.translate(pf.x, y + 0.01, pf.z); wt.push(w); const c = new T.CylinderGeometry(0.6, 0.8, y, 10); c.translate(pf.x, y / 2, pf.z); st.push(c); });
    mesh(root, merge(st), stone); mesh(root, merge(wt), water, { cast: false });
    const pom = merge([at(new T.CylinderGeometry(0.4, 0.55, 1.6, 8), 0, 8.0, 0), at(new T.SphereGeometry(0.3, 8, 6), 0, 9.1, 0)]); pom.translate(pf.x, 0, pf.z);
    mesh(root, pom, std({ color: 0x4f5a4a, metalness: 0.6, roughness: 0.45 }));
    const sp = []; for (let k = 0; k < 40; k++) sp.push([pf.x + Math.cos(k) * (1 + (k % 5)), 1 + (k % 5) * 1.5, pf.z + Math.sin(k) * (1 + (k % 5))]);
    const L = lights(root, sp, 0.9, 0xd8f0ff);
    updaters.push((dt, t) => { for (let i = 0; i < sp.length; i++) { const b = 0.4 + 0.6 * Math.abs(Math.sin(t * 3 + i)); L.col[3 * i] = 0.8 * b; L.col[3 * i + 1] = 0.9 * b; L.col[3 * i + 2] = b; } L.geo.attributes.color.needsUpdate = true; });
  }
  const [sh] = byKind(world, "sherman");
  if (sh) {
    mesh(root, box(sh.x - 4, sh.x + 4, 0, 4.2, sh.z - 5, sh.z + 5), std({ color: 0xa8a198, roughness: 0.8 }));
    const gold = new T.MeshStandardMaterial({ color: 0xe8c04a, metalness: 1, roughness: 0.25 });
    const horse = merge([at(new T.SphereGeometry(1, 10, 8).scale(1.1, 0.75, 2.0), 0, 6.0, 0), at(new T.CylinderGeometry(0.35, 0.3, 1.8, 6).rotateX(-0.6), 0, 7.0, 1.9), at(new T.SphereGeometry(0.4, 8, 6).scale(1, 1, 1.6), 0, 7.6, 2.5),
      ...[[-0.5, -1.2], [0.5, -1.2], [-0.5, 1.2], [0.5, 1.4]].map(([x, z]) => at(new T.CylinderGeometry(0.16, 0.13, 1.8, 5), x, 4.9, z)),
      at(new T.CylinderGeometry(0.35, 0.4, 1.4, 6), 0, 7.3, 0), at(new T.SphereGeometry(0.28, 8, 6), 0, 8.2, 0),
      at(new T.CylinderGeometry(0.3, 0.4, 2.2, 6), 0, 6.4, 3.3), at(new T.SphereGeometry(0.25, 8, 6), 0, 7.7, 3.3), at(new T.BoxGeometry(2.4, 0.5, 0.1), 0, 7.6, 3.4)]);
    horse.rotateY(Math.PI * 0.9); horse.translate(sh.x, 0, sh.z);
    mesh(root, horse, gold);
  }
  const [gm] = byKind(world, "gm-bldg");
  if (gm) {
    const e = edges(gm);
    mesh(root, box(e.x0, e.x1, 0, gm.h, e.z0, e.z1, 3, 4), std({ map: stoneStripes({ wall: "#eeebe4", glass: "#3a414b", spandrel: "#4a525c", cols: 1, frac: 0.42 }), roughness: 0.6 }));
  }
  const [cube] = byKind(world, "cube");
  if (cube) {
    const e = edges(cube);
    mesh(root, box(e.x0, e.x1, 0, cube.h, e.z0, e.z1), new T.MeshStandardMaterial({ color: 0xcfe6f2, transparent: true, opacity: 0.35, roughness: 0.02, metalness: 0.6, depthWrite: false }), { cast: false });
    const fr = [];
    for (const [x, z] of [[e.x0, e.z0], [e.x1, e.z0], [e.x0, e.z1], [e.x1, e.z1]]) fr.push(box(x - 0.08, x + 0.08, 0, cube.h, z - 0.08, z + 0.08));
    for (const y of [0, cube.h]) { fr.push(box(e.x0, e.x1, y - 0.08, y + 0.08, e.z0 - 0.08, e.z0 + 0.08), box(e.x0, e.x1, y - 0.08, y + 0.08, e.z1 - 0.08, e.z1 + 0.08), box(e.x0 - 0.08, e.x0 + 0.08, y - 0.08, y + 0.08, e.z0, e.z1), box(e.x1 - 0.08, e.x1 + 0.08, y - 0.08, y + 0.08, e.z0, e.z1)); }
    mesh(root, merge(fr), std({ color: 0xf4f6f8, metalness: 0.8, roughness: 0.2 }), { cast: false });
  }
}

// ================================================================ Central Park
function drawCentralPark(root, world, updaters, rs) {
  const [cp] = byKind(world, "central-park");
  if (!cp) return;
  const e = edges(cp);
  lawn(root, e.x0, e.x1, e.z0, e.z1, 0x6a9a4c, 0.1);
  // the Pond at the south-east corner, and Gapstow Bridge over it
  const pond = new T.Shape();
  const pc = { x: -95, z: -545 };
  for (let k = 0; k <= 40; k++) { const a = (k / 40) * Math.PI * 2, r = 30 + 8 * Math.sin(a * 3 + 1) + 5 * Math.sin(a * 5); const x = pc.x + Math.cos(a) * r * 1.5, z = pc.z + Math.sin(a) * r * 0.7; if (k === 0) pond.moveTo(x, -z); else pond.lineTo(x, -z); }
  const pg = new T.ShapeGeometry(pond, 2); pg.rotateX(-Math.PI / 2); pg.translate(0, 0.16, 0);
  mesh(root, pg, std({ color: 0x3f6f73, roughness: 0.1, metalness: 0.3, polygonOffset: true, polygonOffsetFactor: -5 }), { cast: false });
  const bridgeArch = new T.TorusGeometry(6, 1.1, 8, 20, Math.PI); bridgeArch.scale(1, 0.55, 2.4); bridgeArch.rotateY(Math.PI / 2); bridgeArch.translate(pc.x + 10, 0, pc.z - 12);
  mesh(root, merge([bridgeArch, box(pc.x + 8.6, pc.x + 11.4, 2.6, 3.6, pc.z - 19, pc.z - 5)]), std({ color: 0x9b8f80, roughness: 0.9 }));
  // paths and the park drive
  const paths = [];
  const ribbon = (pts, w) => { for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1]; const L = Math.hypot(bx - ax, bz - az); const p = new T.PlaneGeometry(w, L + w * 0.6); p.rotateX(-Math.PI / 2); p.rotateY(Math.atan2(bx - ax, bz - az)); p.translate((ax + bx) / 2, 0.13, (az + bz) / 2); paths.push(p); } };
  const drive = []; for (let k = 0; k <= 24; k++) { const z = e.z1 - 8 - k * ((e.z1 - e.z0 - 10) / 24); drive.push([-40 - 18 * Math.sin(k * 0.45) - k * 1.5, z]); }
  ribbon(drive, 9);
  const walk = []; for (let k = 0; k <= 20; k++) walk.push([e.x0 + 40 + k * ((e.x1 - e.x0 - 90) / 20), e.z1 - 40 - 22 * Math.sin(k * 0.6)]);
  ribbon(walk, 4);
  mesh(root, merge(paths), std({ color: 0xbdb7aa, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -4 }), { cast: false });
  // grey schist outcrops, trees, lamps, people
  const rocks = [], tspots = [], folks = [];
  const nearDrive = (x, z) => drive.some(([dx, dz]) => Math.hypot(x - dx, z - dz) < 9);
  const inPond = (x, z) => ((x - pc.x) / 52) ** 2 + ((z - pc.z) / 27) ** 2 < 1;
  for (let k = 0; k < 900; k++) {
    const x = e.x0 + 4 + rs() * (e.x1 - e.x0 - 8), z = e.z0 + 4 + rs() * (e.z1 - e.z0 - 8);
    if (inPond(x, z) || nearDrive(x, z)) continue;
    // the Sheep Meadow stays open; trees thicken toward the edges
    if (Math.hypot(x + 230, z + 660) < 70) { if (rs() < 0.08) folks.push([x, 0.1, z]); continue; }
    if (rs() < 0.07) rocks.push([x, 0.2, z, rs() * 6, 2 + rs() * 4, 0.8 + rs()]);
    else if (rs() < 0.85) tspots.push([x, 0, z, rs() * 6.28, 0.9 + rs() * 0.5]);
    else folks.push([x, 0.1, z]);
  }
  scatter(root, new T.DodecahedronGeometry(1, 0), std({ color: 0x77736e, roughness: 1, flatShading: true }), rocks);
  trees(root, tspots);
  people(root, folks, updaters, { walk: 30 });
  // the low stone wall along Central Park South and Fifth Avenue
  mesh(root, merge([box(e.x0, e.x1, 0, 1.0, e.z1 - 0.5, e.z1), box(e.x1 - 0.5, e.x1, 0, 1.0, e.z0, e.z1 - 14)]), std({ color: 0x8f877a, roughness: 0.9 }));
  // horse carriages waiting along Central Park South
  const car = merge([tint(box(-0.8, 0.8, 0.9, 2.2, -1.2, 1.2), 0x1a1a1a), tint(box(-0.85, 0.85, 2.2, 2.4, -0.6, 1.2), 0x7a1c1c), tint(at(new T.CylinderGeometry(0.6, 0.6, 0.1, 10).rotateZ(Math.PI / 2), 0, 0.6, 0.8), 0xc9b26a), tint(at(new T.CylinderGeometry(0.6, 0.6, 0.1, 10).rotateZ(Math.PI / 2), 0, 0.6, -0.8), 0xc9b26a),
    tint(at(new T.SphereGeometry(1, 8, 6).scale(0.45, 0.55, 1.1), 0, 1.6, 3.0), 0xe9e4dc), tint(at(new T.CylinderGeometry(0.18, 0.22, 1.0, 6).rotateX(-0.5), 0, 2.1, 4.0), 0xe9e4dc), ...[[-0.25, 2.4], [0.25, 2.4], [-0.25, 3.6], [0.25, 3.6]].map(([x, z]) => tint(at(new T.CylinderGeometry(0.08, 0.08, 1.1, 4), x, 0.55, z), 0xe9e4dc))]);
  const cs = []; for (let x = e.x0 + 60; x < -60; x += 14) if (rs() < 0.7) cs.push([x, 0.07, ST.s59 - 7, -Math.PI / 2]);
  scatter(root, car, std({ vertexColors: true, roughness: 0.6 }), cs);
}

// ================================================================ the skyline: Chrysler, Grand Central, MetLife, Billionaires' Row, One World Trade
function drawSkyline(root, world) {
  const steel = new T.MeshStandardMaterial({ color: 0xdfe3e8, metalness: 0.75, roughness: 0.3 });
  const ch = byKind(world, "chrysler").sort((a, b) => a.h - b.h);
  if (ch.length === 3) {
    const [b0, b1, b2] = ch.map(edges);
    const brick = std({ map: punchedWindows({ wall: "#d9d8d2", win: "#39414c", cols: 3, rows: 1, w0: 0.28, h0: 0.55 }), roughness: 0.7 });
    mesh(root, merge([box(b0.x0, b0.x1, 0, ch[0].h, b0.z0, b0.z1, 4, 4), box(b1.x0, b1.x1, ch[0].h, ch[1].h, b1.z0, b1.z1, 4, 4)]), brick);
    // dark bands at the corners and the stainless eagles at the 61st floor
    const band = [];
    for (const y of [ch[0].h - 2, 150, 205]) band.push(box(b1.x0 - 0.2, b1.x1 + 0.2, y, y + 1.6, b1.z0 - 0.2, b1.z1 + 0.2));
    mesh(root, merge(band), std({ color: 0x2b2f35, roughness: 0.6 }));
    const eag = [];
    for (const [x, z, r] of [[b1.x0, b1.z0, 0.785], [b1.x1, b1.z0, 2.356], [b1.x0, b1.z1, -0.785], [b1.x1, b1.z1, -2.356]]) { const g = new T.BoxGeometry(0.8, 0.8, 4); g.rotateY(r); g.translate(x, 208, z); eag.push(g); }
    mesh(root, merge(eag), steel);
    // the crown: seven terraced sunburst arches, then the needle
    const cx = (b2.x0 + b2.x1) / 2, cz = (b2.z0 + b2.z1) / 2, crown = [], wins = [];
    // the arches' faces: stainless sunburst rays with black triangular windows
    const sun = canvasTex(256, 128, (g, w, h) => {
      g.fillStyle = "#e3e7ec"; g.fillRect(0, 0, w, h);
      for (let k = 0; k < 13; k++) { const a = Math.PI + (k + 0.5) * (Math.PI / 13); g.fillStyle = "#14181e"; g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * 40, h + Math.sin(a) * 40); g.lineTo(w / 2 + Math.cos(a - 0.07) * 118, h + Math.sin(a - 0.07) * 118); g.lineTo(w / 2 + Math.cos(a + 0.07) * 118, h + Math.sin(a + 0.07) * 118); g.fill(); }
      g.strokeStyle = "#9aa3ad"; g.lineWidth = 6; g.beginPath(); g.arc(w / 2, h, 124, Math.PI, 0); g.stroke();
    }, false);
    const sunMat = new T.MeshStandardMaterial({ map: sun, metalness: 0.7, roughness: 0.3 });
    const tiers = 6;
    for (let k = 0; k < tiers; k++) {
      const hw = (b1.x1 - b1.x0) / 2 - k * 1.5, y = ch[1].h + k * 6.5;
      crown.push(box(cx - hw, cx + hw, y, y + 4, cz - hw, cz + hw));
      for (let f = 0; f < 4; f++) {
        // a half disc standing on the tier's edge, its face out (the sunburst)
        const a = new T.CircleGeometry(hw, 24, 0, Math.PI);
        const uvA = a.attributes.uv, pA = a.attributes.position; for (let i = 0; i < uvA.count; i++) uvA.setXY(i, 0.5 + pA.getX(i) / (2 * hw), pA.getY(i) / hw);
        a.rotateY((f * Math.PI) / 2);
        a.translate(cx + Math.sin((f * Math.PI) / 2) * (hw + 0.05), y + 3.8, cz + Math.cos((f * Math.PI) / 2) * (hw + 0.05));
        wins.push(a);
        const rim = new T.TorusGeometry(hw, 0.35, 6, 24, Math.PI); rim.rotateY((f * Math.PI) / 2);
        rim.translate(cx + Math.sin((f * Math.PI) / 2) * (hw + 0.05), y + 3.8, cz + Math.cos((f * Math.PI) / 2) * (hw + 0.05));
        crown.push(rim);
      }
    }
    const needle = new T.CylinderGeometry(0.05, 1.6, ch[2].h - (ch[1].h + tiers * 6.5), 8); needle.translate(cx, (ch[2].h + ch[1].h + tiers * 6.5) / 2, cz);
    crown.push(needle);
    mesh(root, merge(crown), steel);
    mesh(root, merge(wins), sunMat, { cast: false });
  }
  const [gc] = byKind(world, "grand-central");
  if (gc) {
    const e = edges(gc);
    mesh(root, box(e.x0, e.x1, 0, gc.h, e.z0, e.z1, 4, 4), std({ color: 0xdcd3bf, roughness: 0.8 }));
    const face = canvasTex(512, 256, (g, w, h) => {
      g.fillStyle = "#ddd4c0"; g.fillRect(0, 0, w, h);
      for (let k = 0; k < 3; k++) { const x = 70 + k * 150; g.fillStyle = "#3a4250"; g.beginPath(); g.moveTo(x, h); g.lineTo(x, 95); g.arc(x + 60, 95, 60, Math.PI, 0); g.lineTo(x + 120, h); g.fill(); g.strokeStyle = "#ddd4c0"; g.lineWidth = 4; for (let j = 1; j < 4; j++) { g.beginPath(); g.moveTo(x + j * 30, 40); g.lineTo(x + j * 30, h); g.stroke(); } }
      g.fillStyle = "#cfc5ae"; for (const x of [40, 190, 340, 470]) { g.fillRect(x, 70, 14, h - 70); g.fillRect(x + 20, 70, 14, h - 70); }
      g.fillStyle = "#cfc5ae"; g.fillRect(0, 50, w, 16);
    }, false);
    const p = new T.PlaneGeometry(e.x1 - e.x0, gc.h); p.translate(gc.x, gc.h / 2, e.z1 + 0.05);
    mesh(root, p, std({ map: face, roughness: 0.8 }), { cast: false });
    // the clock and Mercury's group on top
    const clk = new T.CylinderGeometry(2.2, 2.2, 0.4, 24); clk.rotateX(Math.PI / 2); clk.translate(gc.x, gc.h + 1, e.z1 + 0.3);
    mesh(root, clk, new T.MeshStandardMaterial({ color: 0xf4e7c0, emissive: 0x403010, roughness: 0.4 }));
    mesh(root, merge([at(new T.CylinderGeometry(0.8, 1, 5, 8), gc.x, gc.h + 3.5, e.z1 - 1), at(new T.SphereGeometry(0.7, 8, 6), gc.x, gc.h + 6.6, e.z1 - 1)]), std({ color: 0x5f6b5c, metalness: 0.5, roughness: 0.5 }));
  }
  const [ml] = byKind(world, "metlife");
  if (ml) {
    const e = edges(ml), c = 7;
    const oct = [[e.x0 + c, e.z0], [e.x1 - c, e.z0], [e.x1, e.z0 + c], [e.x1, e.z1 - c], [e.x1 - c, e.z1], [e.x0 + c, e.z1], [e.x0, e.z1 - c], [e.x0, e.z0 + c]];
    mesh(root, prism(oct, 0, ml.h, 3, 3.8), std({ map: punchedWindows({ wall: "#a8a49b", win: "#2a3038", cols: 3, rows: 1, w0: 0.3, h0: 0.5 }), roughness: 0.8 }));
  }
  // Billionaires' Row: pencil-thin towers along 57th St
  const pencils = byKind(world, "pencil");
  for (const pc of pencils) {
    const e = edges(pc);
    const tex = pc.glass ? glassGrid({ base: new T.Color(pc.tint).getStyle(), line: "#e9eef2", cols: 3, rows: 2 }) : stoneStripes({ wall: new T.Color(pc.tint).getStyle(), glass: "#2a3138", spandrel: "#8b6d50", cols: 2, frac: 0.4 });
    const mat = std({ map: tex, roughness: pc.glass ? 0.2 : 0.6, metalness: pc.glass ? 0.6 : 0.1 });
    const parts = [];
    if (pc.tint === 0xc98f6a) {
      // 111 West 57th: the feathered top, stepping back on one side
      let x1 = e.x1; for (let k = 0; k < 6; k++) { const y0 = k ? pc.h - 160 + k * 26 : 0, y1 = pc.h - 160 + (k + 1) * 26; parts.push(box(e.x0, x1, y0, Math.min(y1, pc.h), e.z0, e.z1, 4, 4)); x1 -= (e.x1 - e.x0) / 7; }
    } else if (pc.tint === 0xe9e6de) {
      // 432 Park: a plain square grid of big windows to the top
      mesh(root, box(e.x0, e.x1, 0, pc.h, e.z0, e.z1, 10, 10), std({ map: punchedWindows({ wall: "#ece9e1", win: "#2b333c", cols: 1, rows: 1, w0: 0.5, h0: 0.8, sill: false }), roughness: 0.6 }));
      continue;
    } else parts.push(box(e.x0, e.x1, 0, pc.h, e.z0, e.z1, 4, 4));
    mesh(root, merge(parts), mat);
  }
  // One World Trade Center, far to the south: a square base twisting to a
  // square turned 45 degrees at the roof, then its spire
  const [wtc] = byKind(world, "one-wtc");
  if (wtc) {
    const rb = (wtc.w / 2) * Math.SQRT2, rt = rb * 0.48, roof = 417, pos = [];
    const B = (k) => [wtc.x + rb * Math.cos(Math.PI / 4 + (k * Math.PI) / 2), 40, wtc.z + rb * Math.sin(Math.PI / 4 + (k * Math.PI) / 2)];
    const Tp = (k) => [wtc.x + rt * Math.cos((k * Math.PI) / 2), roof, wtc.z + rt * Math.sin((k * Math.PI) / 2)];
    for (let k = 0; k < 4; k++) { pos.push(...B(k), ...Tp(k + 1), ...B(k + 1)); pos.push(...Tp(k + 1), ...Tp(k + 2), ...B(k + 1)); }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    const glass = new T.MeshStandardMaterial({ color: 0x9fb4c8, metalness: 0.85, roughness: 0.15, side: T.DoubleSide, flatShading: true });
    mesh(root, g, glass);
    mesh(root, box(wtc.x - wtc.w / 2, wtc.x + wtc.w / 2, 0, 40, wtc.z - wtc.d / 2, wtc.z + wtc.d / 2), std({ color: 0xb9c0c7, roughness: 0.5, metalness: 0.5 }));
    const spire = new T.CylinderGeometry(0.4, 1.4, wtc.h - roof, 8); spire.translate(wtc.x, (wtc.h + roof) / 2, wtc.z);
    mesh(root, spire, std({ color: 0xe4e7ea, metalness: 0.7, roughness: 0.3 }));
  }
}

// ================================================================ the far city (plain blocks in the haze)
function drawFarCity(root, world) {
  const far = byKind(world, "far").concat(byKind(world, "san-remo"));
  if (!far.length) return;
  const cols = [0xcfc6b5, 0xa56a52, 0x9aa1a8, 0xd8d2c6, 0x8c7766, 0xb9ae98, 0x7d8894];
  const geos = far.map((b, i) => tint(box(b.x - b.w / 2, b.x + b.w / 2, 0, b.h, b.z - b.d / 2, b.z + b.d / 2, 4, 4), cols[i % cols.length]));
  mesh(root, merge(geos), std({ vertexColors: true, map: punchedWindows({ wall: "#ffffff", win: "#59636f", cols: 2, rows: 1, w0: 0.3, h0: 0.5, sill: false }), roughness: 0.9 }), { cast: false });
  // the San Remo's crowns: little temples on its two towers
  for (const t of byKind(world, "san-remo").filter((b) => b.h > 100)) {
    const c = new T.CylinderGeometry(3, 4, 10, 8); c.translate(t.x, t.h + 5, t.z);
    const k = new T.ConeGeometry(4.2, 6, 8); k.translate(t.x, t.h + 13, t.z);
    mesh(root, merge([c, k]), std({ color: 0xd9d0bd, roughness: 0.8 }));
  }
  // the lawn of Central Park running on north between them
  lawn(root, -480, -5, -1160, DISTRICT_EDGE, 0x67954a, 0.08);
}
const DISTRICT_EDGE = -770;

// ================================================================ streets: road patches, props cleanup
// The environment draws a road between two crossings only where nothing
// stands on it; where a set piece does (the burger float on 34th, the
// bridge tower on 50th), draw that stretch of street ourselves.
function patchRoads(root, world, blocked) {
  if (!world.streets || !blocked) return;
  const xs = world.streets.x.map((l) => ({ c: l.c, half: l.half - 3.5 })), zs = world.streets.z.map((l) => ({ c: l.c, half: l.half - 3.5 }));
  const free = (x0, z0, x1, z1, half) => {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / 3), ux = (x1 - x0) / L, uz = (z1 - z0) / L;
    for (let k = 0; k <= n; k++) for (const o of [-half, 0, half]) if (blocked(x0 + ux * (L * k / n) - uz * o, z0 + uz * (L * k / n) + ux * o, 0.3)) return false;
    return true;
  };
  const skip = (x, z) => byKind(world, "central-park").concat(byKind(world, "ny-park"), byKind(world, "ny-plaza")).some((b) => Math.abs(x - b.x) < b.w / 2 + 2 && Math.abs(z - b.z) < b.d / 2 + 2) || (x > TS.x0 - 2 && x < TS.x1 + 2 && z > TS.z0 - 12 && z < TS.z1 + 8);
  const tex = canvasTex(64, 256, (g, w, h) => {
    g.fillStyle = "#36383c"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 400; i++) { const k = Math.random() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${k},${k},${k},0.04)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.fillStyle = "rgba(235,235,225,0.75)"; g.fillRect(3, 0, 2, h); g.fillRect(w - 5, 0, 2, h);
    g.fillStyle = "#e8c95a"; for (let y = 0; y < h; y += 64) g.fillRect(w / 2 - 1, y, 2, 34);
  });
  const geos = [];
  const quad = (cx, cz, alongX, width, len) => { const g = new T.PlaneGeometry(width, len); g.rotateX(-Math.PI / 2); if (alongX) g.rotateY(Math.PI / 2); g.translate(cx, 0.075, cz); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i), u.getY(i) * len / (3 * width)); geos.push(g); };
  for (const X of xs) for (let j = 0; j < zs.length - 1; j++) {
    const z0 = zs[j].c, z1 = zs[j + 1].c, mz = (z0 + z1) / 2;
    if (free(X.c, z0, X.c, z1, X.half) || skip(X.c, mz)) continue;
    quad(X.c, mz, false, 2 * X.half, z1 - z0 - 2 * zs[j].half);
  }
  for (const Z of zs) for (let i = 0; i < xs.length - 1; i++) {
    const x0 = xs[i].c, x1 = xs[i + 1].c, mx = (x0 + x1) / 2;
    if (free(x0, Z.c, x1, Z.c, Z.half) || skip(mx, Z.c)) continue;
    quad(mx, Z.c, true, 2 * Z.half, x1 - x0 - 2 * xs[i].half);
    for (const x of [x0, x1]) { const g = new T.PlaneGeometry(2 * xs[0].half, 2 * Z.half); g.rotateX(-Math.PI / 2); g.translate(x, 0.074, Z.c); const u = g.attributes.uv; for (let k = 0; k < u.count; k++) u.setXY(k, 0.3, 0.75); geos.push(g); }
  }
  if (geos.length) mesh(root, merge(geos), std({ map: tex, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1 }), { cast: false });
}

// Props the environment placed that do not belong in New York's set
// pieces: its fountain 40 m before each quiz gate (in the middle of an
// avenue here), and trees and benches inside Times Square, Grand Army
// Plaza and Rockefeller Plaza. They are moved out of sight (scaled to 0),
// never re-placed; only meshes that existed before this map drew are touched.
function tidyEnvironment(envMeshes, world) {
  const quiz = world.gates.filter((g) => g.quiz !== undefined).map((g) => [g.center.x - g.normal.x * 40, g.center.z - g.normal.z * 40]);
  const zones = [
    [TS.x0 - 4, TS.x1 + 4, TS.z0 - 12, TS.z1 + 8], [-52, -12, -486, -428], [-50, -12, -342, -288], [15, 36, -480, -430],
  ];
  const inZone = (x, z) => zones.some(([x0, x1, z0, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
  const M = new T.Matrix4(), P = new T.Vector3(), Z = new T.Matrix4().makeScale(0, 0, 0);
  let hidden = 0;
  for (const m of envMeshes) {
    if (!m.isInstancedMesh || m.instanceMatrix.usage === T.DynamicDrawUsage) continue;      // moving traffic and drones: not props
    m.geometry.computeBoundingBox();
    const s = new T.Vector3(); m.geometry.boundingBox.getSize(s);
    if (s.y > 9 || Math.max(s.x, s.z) > 10) continue;                                        // only small props (trees, benches, fountains)
    // the quiz fountains: exactly one instance at each spot 40 m before a quiz gate
    const isFountain = m.count === quiz.length && quiz.every(([x, z], i) => { m.getMatrixAt(i, M); P.setFromMatrixPosition(M); return Math.hypot(P.x - x, P.z - z) < 0.01; });
    for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, M); P.setFromMatrixPosition(M);
      if (isFountain || (s.y < 9 && P.y < 1 && inZone(P.x, P.z))) { m.setMatrixAt(i, Z); hidden++; }
    }
    m.instanceMatrix.needsUpdate = true;
  }
  return hidden;
}

// ================================================================ street life
function streetLife(root, world, updaters, envMeshes, rs) {
  // --- yellow cabs: about half the moving traffic and a fifth of the parked cars
  const yellow = new T.Color(0xf5b800);
  const taxis = [];
  for (const m of envMeshes) {
    if (!m.isInstancedMesh || !m.instanceColor) continue;
    m.geometry.computeBoundingBox();
    const s = new T.Vector3(); m.geometry.boundingBox.getSize(s);
    if (Math.abs(s.x - 1.9) > 0.05 || Math.abs(s.z - 4.4) > 0.05) continue;              // the car geometry (1.9 m x 4.4 m)
    const moving = m.instanceMatrix.usage === T.DynamicDrawUsage;
    for (let i = 0; i < m.count; i++) if (rs() < (moving ? 0.5 : 0.2)) { m.setColorAt(i, yellow); if (moving) taxis.push([m, i]); }
    m.instanceColor.needsUpdate = true;
  }
  if (taxis.length) {
    // the roof sign on each moving cab, following its car
    const sign = new T.InstancedMesh(box(-0.35, 0.35, 1.65, 1.95, -0.15, 0.15), new T.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0x8a6a10, emissiveIntensity: 0.6 }), taxis.length);
    sign.instanceMatrix.setUsage(T.DynamicDrawUsage); sign.frustumCulled = false;
    root.add(sign);
    const M = new T.Matrix4();
    updaters.push(() => { taxis.forEach(([m, i], k) => { m.getMatrixAt(i, M); sign.setMatrixAt(k, M); }); sign.instanceMatrix.needsUpdate = true; });
  }

  // --- steam from the street: striped stacks with puffs rising and spreading
  const sources = [[2, -62], [-62, -138], [-197, -178], [-160, -353], [-75, -352], [2, -425], [-104, -250], [4, -200]];
  const stack = merge([tint(at(new T.CylinderGeometry(0.42, 0.5, 0.7, 10), 0, 0.35, 0), 0xf26b1d), tint(at(new T.CylinderGeometry(0.42, 0.42, 0.5, 10), 0, 0.95, 0), 0xf4f1ea), tint(at(new T.CylinderGeometry(0.42, 0.42, 0.5, 10), 0, 1.45, 0), 0xf26b1d), tint(at(new T.CylinderGeometry(0.44, 0.44, 0.3, 10), 0, 1.85, 0), 0xf4f1ea)]);
  scatter(root, stack, std({ vertexColors: true, roughness: 0.6 }), sources.map(([x, z]) => [x, 0, z]));
  const puffTex = canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, "rgba(255,255,255,0.85)"); r.addColorStop(0.6, "rgba(245,245,245,0.35)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, w, w); }, false);
  const per = 10, nP = sources.length * per;
  const puffs = new T.InstancedMesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: puffTex, transparent: true, depthWrite: false, opacity: 0.75, fog: true }), nP);
  puffs.instanceMatrix.setUsage(T.DynamicDrawUsage); puffs.frustumCulled = false;
  root.add(puffs);
  const ages = Array.from({ length: nP }, (_, i) => (i % per) / per);
  {
    const M = new T.Matrix4(), V = new T.Vector3(), S = new T.Vector3();
    updaters.push((dt, t, camera) => {
      for (let i = 0; i < nP; i++) {
        ages[i] = (ages[i] + dt / 5) % 1;
        const a = ages[i], [x, z] = sources[Math.floor(i / per)];
        const sz = 1.2 + a * 7;
        V.set(x + Math.sin(i * 7.1 + t * 0.6) * a * 2.5, 1.8 + a * 11, z + Math.cos(i * 3.3) * a * 2);
        S.set(sz * (1 - a * 0.25), sz * (1 - a * 0.25), 1);
        M.compose(V, camera ? camera.quaternion : new T.Quaternion(), S);
        puffs.setMatrixAt(i, M);
      }
      puffs.instanceMatrix.needsUpdate = true;
    });
  }

  // --- hot dog carts with striped umbrellas, and subway entrances with green globes
  const corners = [];
  for (const [x, z] of [[0, -140], [-100, -140], [-200, -140], [-200, -210], [-100, -350], [0, -350], [0, -420], [0, -70], [-200, -350], [-100, -210]]) for (const [sx, sz] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) corners.push([x + sx * 19, z + sz * 13.5]);
  const free = (x, z, pad) => !world.buildings.some((b) => Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad);
  const ok = corners.filter(([x, z]) => free(x, z, 1.2));
  const carts = ok.filter((_, i) => i % 3 === 0), subway = ok.filter((_, i) => i % 3 === 1);
  const cart = merge([tint(box(-1, 1, 0.5, 1.5, -0.6, 0.6), 0xc9ccd0), tint(at(new T.CylinderGeometry(0.03, 0.03, 1.6, 4), 0, 2.2, 0), 0x777777),
    tint(at(new T.CylinderGeometry(0.3, 0.3, 0.12, 8).rotateX(Math.PI / 2), -0.6, 0.3, 0.62), 0x222222), tint(at(new T.CylinderGeometry(0.3, 0.3, 0.12, 8).rotateX(Math.PI / 2), 0.6, 0.3, 0.62), 0x222222)]);
  scatter(root, cart, std({ vertexColors: true, metalness: 0.5, roughness: 0.4 }), carts.map(([x, z]) => [x, 0, z, rs() * 6]));
  const umb = canvasTex(128, 16, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? "#f2c230" : "#1f5fbf"; g.fillRect(i * 16, 0, 16, h); } });
  scatter(root, at(new T.ConeGeometry(1.6, 0.8, 8, 1, true), 0, 3.2, 0), std({ map: umb, side: T.DoubleSide, roughness: 0.7 }), carts.map(([x, z]) => [x, 0, z, rs() * 6]));
  const rail = merge([box(-1.6, 1.6, 0, 1.0, -1.0, -0.9), box(-1.6, -1.5, 0, 1.0, -1.0, 1.4), box(1.5, 1.6, 0, 1.0, -1.0, 1.4), at(new T.CylinderGeometry(0.06, 0.06, 2.4, 5), -1.55, 1.2, 1.4), at(new T.CylinderGeometry(0.06, 0.06, 2.4, 5), 1.55, 1.2, 1.4)]);
  scatter(root, rail, std({ color: 0x2f5d3a, roughness: 0.6, metalness: 0.4 }), subway.map(([x, z]) => [x, 0, z, Math.round(rs() * 4) * Math.PI / 2]));
  const globes = [];
  subway.forEach(([x, z]) => { for (const s of [-1, 1]) globes.push([x + s * 1.55, 2.55, z + 1.4]); });
  scatter(root, new T.SphereGeometry(0.28, 10, 8), new T.MeshStandardMaterial({ color: 0x5fd17a, emissive: 0x1f9a3d, emissiveIntensity: 0.9 }), globes.map((p) => [...p]), { cast: false });
  // the stairs going down: a dark hole in the sidewalk
  scatter(root, at(new T.PlaneGeometry(2.8, 2.2).rotateX(-Math.PI / 2), 0, 0.13, 0.3), std({ color: 0x141414, roughness: 1 }), subway.map(([x, z]) => [x, 0, z]), { cast: false });

  // --- pigeons: little flocks wheeling over the squares and parks, well above the street
  const flocks = [[-200, -300, 34], [-75, -175, 30], [55, -40, 30], [-120, -560, 30]];
  const nb = flocks.length * 16;
  const bird = new T.BufferGeometry();
  bird.setAttribute("position", new T.Float32BufferAttribute([0, 0, -0.18, -0.38, 0.1, 0.05, 0, 0, 0.18, 0, 0, -0.18, 0, 0, 0.18, 0.38, 0.1, 0.05], 3));
  bird.computeVertexNormals();
  const birds = new T.InstancedMesh(bird, std({ color: 0x6d7178, side: T.DoubleSide, roughness: 0.8 }), nb);
  birds.instanceMatrix.setUsage(T.DynamicDrawUsage); birds.frustumCulled = false;
  root.add(birds);
  const phase = Array.from({ length: nb }, () => [rs() * 6.28, 6 + rs() * 8, (rs() - 0.5) * 4, 0.35 + rs() * 0.25]);
  {
    const M = new T.Matrix4(), Q = new T.Quaternion(), V = new T.Vector3(), S = new T.Vector3(), E = new T.Euler();
    updaters.push((dt, t) => {
      for (let i = 0; i < nb; i++) {
        const [cx, cz, cy] = flocks[Math.floor(i / 16)], [p0, r, dy, w] = phase[i];
        const a = p0 + t * w;
        V.set(cx + Math.cos(a) * r, cy + dy + Math.sin(t * 1.3 + p0) * 1.2, cz + Math.sin(a) * r);
        E.set(0, -a, 0.3); Q.setFromEuler(E);
        const flap = Math.sin(t * 18 + i) > 0 ? 1 : -0.6;
        S.set(2.2, 2.2 * flap, 2.2);
        M.compose(V, Q, S); birds.setMatrixAt(i, M);
      }
      birds.instanceMatrix.needsUpdate = true;
    });
  }
}

// ================================================================ fire escapes on the brick buildings
// Brick and stone mid-rises (the scene's "punched" facade style, chosen
// per building exactly as render/scene.js chooses it) get a fire escape
// on a face that looks onto a street. They stand 1.1 m off the wall, so
// none is put on a building next to a quiz square, where you slide across.
function fireEscapes(root, world, map, blocked) {
  const punched = map.env?.punched ?? 0.6, glassMinH = map.env?.glassMinH ?? Infinity;
  const pick = (b) => Math.abs(Math.round(b.x * 3.1 + b.z * 1.7)) % 97;
  const quiz = world.gates.filter((g) => g.quiz !== undefined).map((g) => g.center);
  const landings = [], stairs = [];
  for (const b of world.buildings) {
    if (b.kind !== "block" || b.h < 18 || b.h >= glassMinH || b.w < 10) continue;
    if ((pick(b) % 20) / 20 >= punched) continue;
    if (quiz.some((q) => Math.hypot(q.x - b.x, q.z - b.z) < 45)) continue;
    for (const sd of [-1, 1]) {
      const fz = b.z + sd * (b.d / 2);
      if (blocked(b.x, fz + sd * 2.5, 0.2)) continue;                     // another building, not a street
      const x = b.x + ((pick(b) % 7) - 3) * 0.12 * (b.w - 8);
      for (let y = 7.2; y < b.h - 3; y += 3.6) {
        landings.push([x, y, fz + sd * 0.55, sd > 0 ? 0 : Math.PI]);
        stairs.push([x, y, fz + sd * 0.55, sd > 0 ? 0 : Math.PI, ((y / 3.6) | 0) % 2 ? 1 : -1]);
      }
      break;
    }
    if (landings.length > 2600) break;
  }
  const iron = std({ color: 0x24262a, roughness: 0.7, metalness: 0.5 });
  const land = merge([box(-3, 3, 0, 0.12, -0.55, 0.55), box(-3, 3, 0.12, 1.0, 0.5, 0.56), box(-3, -2.94, 0.12, 1.0, -0.55, 0.55), box(2.94, 3, 0.12, 1.0, -0.55, 0.55)]);
  scatter(root, land, iron, landings, { cast: false });
  const st = box(-0.4, 0.4, -0.06, 0.06, -2.2, 2.2); st.rotateX(Math.atan2(3.6, 4.4)); st.rotateY(Math.PI / 2); st.translate(0, -1.8, 0.05);
  const m = new T.InstancedMesh(st, iron, stairs.length);
  const M = new T.Matrix4(), Q = new T.Quaternion(), V = new T.Vector3(), S = new T.Vector3(), Y = new T.Vector3(0, 1, 0);
  stairs.forEach(([x, y, z, r, f], i) => { Q.setFromAxisAngle(Y, r); V.set(x, y, z); S.set(f, 1, 1); M.compose(V, Q, S); m.setMatrixAt(i, M); });
  root.add(m);
  return landings.length;
}
