// ============================================================
// Scenery around the course: roads with traffic, street lights,
// parks, rooftop equipment, sky (sun, moon, clouds, reflections) and
// map set pieces (harbor water, piers, cranes, lighthouse; desert
// cacti, boulders, wind turbines; downtown glass towers).
//
// Render-only. Nothing here reaches the physics or collisions, and
// nothing is placed where the drone is meant to fly: props stay out
// of building footprints, landing pads and the flight corridors.
// Every repeated prop is one InstancedMesh (one draw call).
// ============================================================

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const ROAD_HALF = 4;          // m, half the road width
const LANE = 2;               // m, lane centre offset from the road centre

function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTex(w, h, draw, repeat = false) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Soft round glow used for lamps, headlights, aviation lights, sun, moon.
let GLOW = null;
export function glowTexture() {
  if (GLOW) return GLOW;
  GLOW = canvasTex(64, 64, (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.25, "rgba(255,255,255,0.75)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r; g.fillRect(0, 0, w, w);
  });
  GLOW.colorSpace = THREE.NoColorSpace;
  return GLOW;
}
function glowPoints(n, color, size, attenuate = true) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3);
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color, size, map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: attenuate, fog: true });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return { pts, pos, geo, mat };
}

// Building footprints in a coarse spatial hash, for quick "is this spot built on?"
function footprintIndex(buildings, cell = 60) {
  const map = new Map();
  const key = (i, j) => `${i},${j}`;
  for (const b of buildings) {
    const i0 = Math.floor((b.x - b.w / 2) / cell), i1 = Math.floor((b.x + b.w / 2) / cell);
    const j0 = Math.floor((b.z - b.d / 2) / cell), j1 = Math.floor((b.z + b.d / 2) / cell);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = key(i, j); if (!map.has(k)) map.set(k, []); map.get(k).push(b);
    }
  }
  return (x, z, pad = 0) => {
    const list = map.get(key(Math.floor(x / cell), Math.floor(z / cell)));
    if (!list) return false;
    for (const b of list) if (Math.abs(x - b.x) <= b.w / 2 + pad && Math.abs(z - b.z) <= b.d / 2 + pad) return true;
    return false;
  };
}

function distSeg(px, pz, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz;
  let t = L2 > 0 ? ((px - a.x) * dx + (pz - a.z) * dz) / L2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (a.x + t * dx), pz - (a.z + t * dz));
}

// ------------------------------------------------------------ textures
function roadTexture(theme) {
  return canvasTex(64, 256, (g, w, h) => {
    g.fillStyle = theme.asphalt; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) { const k = Math.random() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${k},${k},${k},0.04)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.fillStyle = "rgba(235,235,225,0.75)"; g.fillRect(3, 0, 2, h); g.fillRect(w - 5, 0, 2, h);
    g.fillStyle = theme.centerLine;
    for (let y = 0; y < h; y += 64) g.fillRect(w / 2 - 1, y, 2, 34);
  }, true);
}
function groundTexture(theme) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = theme.ground; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const k = Math.random() < 0.5 ? 0 : 255;
      g.fillStyle = `rgba(${k},${k},${k},${0.025 + Math.random() * 0.04})`;
      const s = 1 + Math.random() * 3; g.fillRect(Math.random() * w, Math.random() * h, s, s);
    }
  }, true);
}
function cloudTexture() {
  const t = canvasTex(256, 128, (g, w, h) => {
    let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 22; i++) {
      const x = w * (0.18 + 0.64 * rnd()), y = h * (0.45 + 0.25 * rnd()), r = h * (0.18 + 0.22 * rnd());
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, "rgba(255,255,255,0.55)"); grd.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
    }
  });
  return t;
}
export function glassTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, "#9fc3dd"); grd.addColorStop(1, "#4f7896");
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(20,30,40,0.55)";
    for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 2, h);
    for (let y = 0; y < h; y += 32) g.fillRect(0, y, w, 3);
    g.fillStyle = "#3d4c58"; g.fillRect(0, 0, 6, 6); // roof sample corner
  }, true);
}
function waterNormalTexture() {
  // tileable normal map from a sum of sine ripples
  const N = 128;
  const t = canvasTex(N, N, (g) => {
    const img = g.createImageData(N, N);
    const waves = [[3, 1, 0.9], [1, 4, 0.7], [5, -2, 0.5], [-2, 6, 0.4], [7, 3, 0.25]];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let dx = 0, dy = 0;
      for (const [kx, ky, a] of waves) {
        const ph = (2 * Math.PI * (kx * x + ky * y)) / N;
        dx += a * kx * Math.cos(ph); dy += a * ky * Math.cos(ph);
      }
      const nx = -dx * 0.06, ny = -dy * 0.06, nz = 1;
      const L = Math.hypot(nx, ny, nz);
      const i = (y * N + x) * 4;
      img.data[i] = (nx / L * 0.5 + 0.5) * 255; img.data[i + 1] = (ny / L * 0.5 + 0.5) * 255; img.data[i + 2] = (nz / L * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, true);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

// ------------------------------------------------------------ geometry helpers
function carGeometry() {
  const body = new THREE.BoxGeometry(1.9, 0.8, 4.4); body.translate(0, 0.6, 0);
  const cabin = new THREE.BoxGeometry(1.65, 0.65, 2.2); cabin.translate(0, 1.32, -0.2);
  return mergeGeometries([body, cabin]);
}
function lampGeometry() {
  const pole = new THREE.CylinderGeometry(0.09, 0.12, 7, 6); pole.translate(0, 3.5, 0);
  const arm = new THREE.BoxGeometry(0.1, 0.1, 1.6); arm.translate(0, 6.95, 0.8);
  const head = new THREE.BoxGeometry(0.45, 0.18, 0.7); head.translate(0, 6.9, 1.55);
  return mergeGeometries([pole, arm, head]);
}
function cactusGeometry() {
  const trunk = new THREE.CylinderGeometry(0.32, 0.38, 4.2, 6, 1, true); trunk.translate(0, 2.1, 0);
  const a1 = new THREE.CylinderGeometry(0.22, 0.22, 1.4, 5, 1, true); a1.translate(0.85, 2.6, 0);
  const a1b = new THREE.CylinderGeometry(0.22, 0.22, 0.9, 5, 1, true); a1b.rotateZ(Math.PI / 2); a1b.translate(0.45, 1.95, 0);
  const a2 = new THREE.CylinderGeometry(0.2, 0.2, 1.1, 5, 1, true); a2.translate(-0.75, 3.1, 0);
  const a2b = new THREE.CylinderGeometry(0.2, 0.2, 0.8, 5, 1, true); a2b.rotateZ(Math.PI / 2); a2b.translate(-0.4, 2.6, 0);
  return mergeGeometries([trunk, a1, a1b, a2, a2b]);
}

// Date palm, about 8 m: a gently leaning trunk and drooping fronds.
function palmTrunkGeometry() {
  const parts = [];
  for (let i = 0; i < 5; i++) {
    const g = new THREE.CylinderGeometry(0.2 - i * 0.015, 0.24 - i * 0.015, 1.62, 6, 1, true);
    g.translate(0.05 * i * i, 0.8 + i * 1.6, 0);
    parts.push(g);
  }
  return mergeGeometries(parts);
}
function palmFrondGeometry() {
  const parts = [];
  for (let k = 0; k < 9; k++) {
    const f = new THREE.BoxGeometry(0.55, 0.05, 3.4);
    f.translate(0, 0, 1.7);
    f.rotateX(0.32 + (k % 3) * 0.12);      // droop
    f.rotateY((k / 9) * Math.PI * 2);
    parts.push(f);
  }
  const g = mergeGeometries(parts);
  g.translate(0.8, 8.1, 0);
  return g;
}

const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S3 = new THREE.Vector3(), Y_AXIS = new THREE.Vector3(0, 1, 0);
function place(mesh, i, x, y, z, rotY = 0, sx = 1, sy = 1, sz = 1) {
  Q.setFromAxisAngle(Y_AXIS, rotY); V.set(x, y, z); S3.set(sx, sy, sz);
  M4.compose(V, Q, S3); mesh.setMatrixAt(i, M4);
}

// ============================================================
export function buildEnvironment(scene, world, map, { renderer, sky, sun, ambient = 25, quality = "high" }) {
  const low = quality === "low";
  const theme = map.theme;
  const env = map.env ?? {};
  const night = !!theme.night;
  const rand = mulberry32((map.city?.seed ?? 310) * 7 + 99);
  const blocked = footprintIndex(world.buildings);
  const updaters = [];
  const root = new THREE.Group();
  scene.add(root);

  // Places that must stay clear of tall props: pads and flight corridors.
  const pads = [{ x: world.start.x, z: world.start.z, r: 22 }, { x: world.finish.x, z: world.finish.z, r: world.hub ? 22 : 0 }];
  for (const st of world.stops) pads.push({ x: st.x, z: st.z, r: 18 });
  const corridor = world.corridor ?? 0;
  const nearPad = (x, z, extra = 0) => pads.some((p) => p.r && Math.hypot(x - p.x, z - p.z) < p.r + extra);
  const inCorridor = (x, z, extra = 0) => {
    if (!corridor) return false;
    const pp = world.pathPoints;
    for (let i = 0; i < pp.length - 1; i++) if (distSeg(x, z, pp[i], pp[i + 1]) < corridor + extra) return true;
    return false;
  };
  const inWater = (x) => (world.water && x > world.water.xMin - 4) || (world.river && x > world.river.x0 - 4 && x < world.river.x1 + 4);

  // ---------------------------------------------------------- roads
  // Road centre lines: the map's own streets (street canyons: wide
  // avenues, narrower streets, 3.5 m sidewalks) or the block grid.
  const G = world.grid, B = G.block;
  let xs = [], zs = [];
  if (world.streets) {
    xs = world.streets.x.map((l) => ({ c: l.c, half: l.half - 3.5 }));
    zs = world.streets.z.map((l) => ({ c: l.c, half: l.half - 3.5 }));
  } else {
    for (let x = G.minX - B / 2; x <= G.maxX + B; x += B) xs.push({ c: x, half: ROAD_HALF });
    for (let z = G.minZ - B / 2; z <= G.maxZ + B; z += B) zs.push({ c: z, half: ROAD_HALF });
  }
  const townR = map.city?.townRadius;
  const free = (x0, z0, x1, z1, half) => {
    // a town map has streets only in town; the open desert has none
    if (townR && Math.hypot((x0 + x1) / 2 - world.start.x, (z0 + z1) / 2 - world.start.z) > townR + 30) return false;
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / 3);
    const ux = (x1 - x0) / L, uz = (z1 - z0) / L, sx = -uz, sz = ux;
    for (let k = 0; k <= n; k++) {
      const px = x0 + ux * (L * k / n), pz = z0 + uz * (L * k / n);
      for (const o of [-half, 0, half]) { const qx = px + sx * o, qz = pz + sz * o; if (blocked(qx, qz, 0.3) || inWater(qx)) return false; }
    }
    return true;
  };
  // { x0, z0, x1, z1, axis, line, k, half, e0, e1 }: e0/e1 = half widths of the crossing roads
  const segs = [];
  for (const X of xs) for (let j = 0; j < zs.length - 1; j++) if (free(X.c, zs[j].c, X.c, zs[j + 1].c, X.half)) segs.push({ x0: X.c, z0: zs[j].c, x1: X.c, z1: zs[j + 1].c, axis: "z", line: X.c, k: j, half: X.half, e0: zs[j].half, e1: zs[j + 1].half });
  for (const Z of zs) for (let i = 0; i < xs.length - 1; i++) if (free(xs[i].c, Z.c, xs[i + 1].c, Z.c, Z.half)) segs.push({ x0: xs[i].c, z0: Z.c, x1: xs[i + 1].c, z1: Z.c, axis: "x", line: Z.c, k: i, half: Z.half, e0: xs[i].half, e1: xs[i + 1].half });

  const roadGeos = [];
  const quad = (cx, cz, along, width, lenAlong, vLen, uvFixed = null) => {
    const g = new THREE.PlaneGeometry(width, lenAlong);
    g.rotateX(-Math.PI / 2);
    if (along === "x") g.rotateY(Math.PI / 2);
    g.translate(cx, 0.07, cz);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uvFixed ? uvFixed[0] : uv.getX(i), uvFixed ? uvFixed[1] : uv.getY(i) * vLen);
    roadGeos.push(g);
  };
  for (const s of segs) {
    const a = (s.axis === "z" ? s.z0 : s.x0) + s.e0, b = (s.axis === "z" ? s.z1 : s.x1) - s.e1;
    const len = b - a, mid = (a + b) / 2;
    quad(s.axis === "z" ? s.x0 : mid, s.axis === "z" ? mid : s.z0, s.axis, 2 * s.half, len, len / (12 * s.half / ROAD_HALF));
  }
  const inter = new Map();
  for (const s of segs) {
    const hx = s.axis === "z" ? s.half : null, hz = s.axis === "x" ? s.half : null;
    for (const [x, z, e] of [[s.x0, s.z0, s.e0], [s.x1, s.z1, s.e1]]) {
      const k = `${x},${z}`, cur = inter.get(k) ?? { x, z, hx: 0, hz: 0 };
      if (s.axis === "z") { cur.hx = Math.max(cur.hx, hx); cur.hz = Math.max(cur.hz, e); } else { cur.hz = Math.max(cur.hz, hz); cur.hx = Math.max(cur.hx, e); }
      inter.set(k, cur);
    }
  }
  for (const c of inter.values()) quad(c.x, c.z, "z", 2 * c.hx, 2 * c.hz, 1, [0.3, 0.75]);
  if (roadGeos.length) {
    const roads = new THREE.Mesh(mergeGeometries(roadGeos), new THREE.MeshStandardMaterial({ map: roadTexture(theme), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1 }));
    roads.receiveShadow = true;
    root.add(roads);
  }

  // ---------------------------------------------------------- parks
  const inTown = (x, z) => !townR || Math.hypot(x - world.start.x, z - world.start.z) < townR;
  const parkCells = world.emptyCells.filter((c) => c.kind === "park" && inTown(c.x, c.z) && !inWater(c.x + c.w / 2));
  if (parkCells.length && env.parkColor) {
    const pg = parkCells.map((c) => { const g = new THREE.PlaneGeometry(c.w, c.d); g.rotateX(-Math.PI / 2); g.translate(c.x, 0.05, c.z); return g; });
    const parks = new THREE.Mesh(mergeGeometries(pg), new THREE.MeshStandardMaterial({ color: env.parkColor, roughness: 1, polygonOffset: true, polygonOffsetFactor: -0.5 }));
    parks.receiveShadow = true;
    root.add(parks);
  }

  // ---------------------------------------------------------- squares (paved lots by the route)
  const openCells = world.emptyCells.filter((c) => c.kind === "open" && inTown(c.x, c.z) && !inWater(c.x + c.w / 2));
  if (openCells.length && env.plazaColor) {
    const tile = canvasTex(64, 64, (g, w) => { g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, w); g.strokeStyle = "rgba(0,0,0,0.12)"; g.lineWidth = 2; for (let i = 0; i <= w; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, w); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); } }, true);
    const pg = openCells.map((c) => { const g = new THREE.PlaneGeometry(c.w + 0.5, c.d + 0.5); g.rotateX(-Math.PI / 2); g.translate(c.x, 0.04, c.z); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * c.w / 4, uv.getY(i) * c.d / 4); return g; });
    const plazas = new THREE.Mesh(mergeGeometries(pg), new THREE.MeshStandardMaterial({ color: env.plazaColor, map: tile, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -0.5 }));
    plazas.receiveShadow = true;
    root.add(plazas);
  }

  // ---------------------------------------------------------- trees / palms / cacti
  // (all under 9 m; the lowest gate opening is 10 m up and every gate
  // line runs at 14 m or more once clear of the take-off pad)
  const plantSpots = [];
  const onRoad = (x, z, pad) => segs.some((s) => (s.axis === "z" ? Math.abs(x - s.line) < s.half + pad && z >= Math.min(s.z0, s.z1) && z <= Math.max(s.z0, s.z1) : Math.abs(z - s.line) < s.half + pad && x >= Math.min(s.x0, s.x1) && x <= Math.max(s.x0, s.x1)));
  const plantOk = (x, z) => !blocked(x, z, 2) && !inWater(x) && !nearPad(x, z, 4) && !onRoad(x, z, 1.5);
  for (const c of parkCells) {
    const n = Math.round((c.w * c.d) / 160);
    for (let i = 0; i < n; i++) {
      const x = c.x + (rand() - 0.5) * (c.w - 6), z = c.z + (rand() - 0.5) * (c.d - 6);
      if (plantOk(x, z)) plantSpots.push([x, z]);
    }
  }
  const benchSpots = [];
  for (const c of openCells) {
    // a tree in some corners of each paved lot, a bench beside it
    for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      if (rand() < 0.55) continue;
      const x = c.x + ox * (c.w / 2 - 3), z = c.z + oz * (c.d / 2 - 3);
      if (plantOk(x, z) && !inCorridor(x, z, -3)) { plantSpots.push([x, z]); benchSpots.push([x - ox * 2.4, z, Math.PI / 2]); }
    }
  }
  // street trees on the sidewalks of the wider streets, between the lamps
  if (env.streetTrees !== false) for (const s of segs) {
    if (s.half < 5) continue;
    const L = Math.hypot(s.x1 - s.x0, s.z1 - s.z0), ux = (s.x1 - s.x0) / L, uz = (s.z1 - s.z0) / L;
    for (let d = 29; d < L - 14; d += 30) for (const side of [-1, 1]) {
      if (rand() < 0.35) continue;
      const x = s.x0 + ux * d - uz * side * (s.half + 2.1), z = s.z0 + uz * d + ux * side * (s.half + 2.1);
      if (!blocked(x, z, 1.2) && !inWater(x) && !nearPad(x, z, 2)) plantSpots.push([x, z, 0.75]);
    }
  }
  if (env.desert && !world.river) {
    // desert: scattered cacti and boulders on the open ground outside town
    for (let i = 0; i < 2000 && plantSpots.length < 900; i++) {
      const x = G.minX - 250 + rand() * (G.maxX - G.minX + 500), z = G.minZ - 250 + rand() * (G.maxZ - G.minZ + 500);
      if (x > G.minX && x < G.maxX && z > G.minZ && z < G.maxZ) continue;
      if (!blocked(x, z, 3)) plantSpots.push([x, z, 1, "cactus"]);
    }
  }
  if (world.river) {
    // palms line both river banks
    for (let z = G.minZ; z <= G.maxZ; z += 14) for (const side of [-1, 1]) {
      const x = side < 0 ? world.river.x0 - 7 - rand() * 12 : world.river.x1 + 7 + rand() * 12;
      const zz = z + (rand() - 0.5) * 8;
      if (rand() < 0.8 && !blocked(x, zz, 2) && !nearPad(x, zz, 4)) plantSpots.push([x, zz]);
    }
  }
  const cactusSpots = plantSpots.filter((p) => p[3] === "cactus");
  const treeSpots = plantSpots.filter((p) => p[3] !== "cactus");
  if (cactusSpots.length) {
    const cacti = new THREE.InstancedMesh(cactusGeometry(), new THREE.MeshStandardMaterial({ color: 0x5f7f45, roughness: 0.85 }), cactusSpots.length);
    cactusSpots.forEach(([x, z], i) => { const s = 0.8 + rand() * 0.9; place(cacti, i, x, 0, z, rand() * 6.28, s, s, s); });
    root.add(cacti);
    const boulders = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xb08a64, roughness: 1, flatShading: true }), cactusSpots.length);
    cactusSpots.forEach(([x, z], i) => { const s = 0.6 + rand() * 1.8; place(boulders, i, x + 4 + rand() * 3, s * 0.35, z + rand() * 3, rand() * 6, s * 1.3, s * 0.8, s); });
    root.add(boulders);
  }
  if (treeSpots.length && env.palms) {
    const trunks = new THREE.InstancedMesh(palmTrunkGeometry(), new THREE.MeshStandardMaterial({ color: 0x7a5f42, roughness: 1 }), treeSpots.length);
    const fronds = new THREE.InstancedMesh(palmFrondGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }), treeSpots.length);
    const base = new THREE.Color(0x4f7a32);
    treeSpots.forEach(([x, z, k = 1], i) => {
      const sc = (0.75 + rand() * 0.45) * k, r = rand() * 6.28;
      place(trunks, i, x, 0, z, r, sc, sc, sc); place(fronds, i, x, 0, z, r, sc, sc, sc);
      fronds.setColorAt(i, base.clone().offsetHSL((rand() - 0.5) * 0.04, 0, (rand() - 0.5) * 0.1));
    });
    trunks.castShadow = fronds.castShadow = true;
    root.add(trunks, fronds);
  } else if (treeSpots.length) {
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.3, 3, 6).translate(0, 1.5, 0), new THREE.MeshStandardMaterial({ color: 0x5a4332, roughness: 1 }), treeSpots.length);
    const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.2, 0).translate(0, 4.6, 0), new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), treeSpots.length);
    const base = new THREE.Color(night ? 0x2d4a32 : 0x4f7a3e);
    treeSpots.forEach(([x, z, k = 1], i) => {
      const s = (0.8 + rand() * 0.6) * k, r = rand() * 6.28;
      place(trunks, i, x, 0, z, r, s, s, s); place(crowns, i, x, 0, z, r, s, s * (0.9 + rand() * 0.4), s);
      crowns.setColorAt(i, base.clone().offsetHSL((rand() - 0.5) * 0.05, 0, (rand() - 0.5) * 0.12));
    });
    trunks.castShadow = crowns.castShadow = true;
    root.add(trunks, crowns);
  }
  // a fountain in each quiz square, on the approach (low: the rings are 15 m up).
  // Not where that spot is under the sea (the water level's quiz rings are
  // in the drowned city): it stood at y = 0, the sea level, and seen from
  // under water its basin was a dark disc floating at the surface.
  const fountainAt = (g) => ({ x: g.center.x - g.normal.x * 40, z: g.center.z - g.normal.z * 40 });
  const dry = (p) => !world.sea || world.floorAt(p.x, p.z) >= world.sea.level;
  const quizGates = world.gates.filter((g) => g.quiz !== undefined && dry(fountainAt(g)));
  if (quizGates.length) {
    const stone = new THREE.MeshStandardMaterial({ color: night ? 0x8a8a90 : 0xd8d2c4, roughness: 0.85 });
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x4f9fc4, roughness: 0.1, metalness: 0.2, emissive: night ? 0x0d2a3a : 0x000000 });
    const basin = mergeGeometries([new THREE.CylinderGeometry(4.2, 4.4, 0.7, 24).translate(0, 0.35, 0), new THREE.CylinderGeometry(0.5, 0.7, 2.6, 10).translate(0, 1.3, 0), new THREE.CylinderGeometry(1.4, 0.6, 0.35, 16).translate(0, 2.6, 0)]);
    const pool = new THREE.CylinderGeometry(3.8, 3.8, 0.1, 24).translate(0, 0.68, 0);
    const mb = new THREE.InstancedMesh(basin, stone, quizGates.length), mw = new THREE.InstancedMesh(pool, waterMat, quizGates.length);
    quizGates.forEach((g, i) => { const { x, z } = fountainAt(g), y = world.sea ? world.floorAt(x, z) : 0; place(mb, i, x, y, z); place(mw, i, x, y, z); });
    mb.castShadow = true;
    root.add(mb, mw);
  }
  if (benchSpots.length) {
    const g = mergeGeometries([new THREE.BoxGeometry(1.8, 0.08, 0.5).translate(0, 0.45, 0), new THREE.BoxGeometry(1.8, 0.45, 0.06).translate(0, 0.7, 0.24), new THREE.BoxGeometry(0.08, 0.45, 0.45).translate(-0.8, 0.22, 0), new THREE.BoxGeometry(0.08, 0.45, 0.45).translate(0.8, 0.22, 0)]);
    const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x6b4f37, roughness: 0.8 }), benchSpots.length);
    benchSpots.forEach(([x, z, r], i) => place(m, i, x, 0, z, r));
    root.add(m);
  }

  // ---------------------------------------------------------- street lights
  const lampSpots = [];
  for (const s of segs) {
    const L = Math.hypot(s.x1 - s.x0, s.z1 - s.z0), ux = (s.x1 - s.x0) / L, uz = (s.z1 - s.z0) / L;
    for (let d = 14; d < L - 8; d += 30) {
      const side = (Math.round(d / 30) + s.k) % 2 ? 1 : -1;
      const x = s.x0 + ux * d - uz * side * (s.half + 1.2), z = s.z0 + uz * d + ux * side * (s.half + 1.2);
      if (blocked(x, z, 0.5) || nearPad(x, z, -6) || inWater(x)) continue;
      // arm points back over the road
      lampSpots.push({ x, z, rot: Math.atan2(uz * side, -ux * side) });
    }
  }
  if (lampSpots.length) {
    const lamps = new THREE.InstancedMesh(lampGeometry(), new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.6, metalness: 0.4 }), lampSpots.length);
    lampSpots.forEach((l, i) => place(lamps, i, l.x, 0, l.z, l.rot));
    root.add(lamps);
    if (night) {
      const glow = glowPoints(lampSpots.length, 0xd99a48, 4.2);
      lampSpots.forEach((l, i) => { glow.pos[3 * i] = l.x + Math.sin(l.rot) * 1.55; glow.pos[3 * i + 1] = 6.8; glow.pos[3 * i + 2] = l.z + Math.cos(l.rot) * 1.55; });
      root.add(glow.pts);
      // warm pools of light on the road
      const pool = glowPoints(lampSpots.length, 0x4a3418, 11);
      lampSpots.forEach((l, i) => { pool.pos[3 * i] = l.x + Math.sin(l.rot) * 1.55; pool.pos[3 * i + 1] = 0.3; pool.pos[3 * i + 2] = l.z + Math.cos(l.rot) * 1.55; });
      pool.mat.opacity = 0.5;
      root.add(pool.pts);
    }
  }

  // ---------------------------------------------------------- traffic
  // Runs of consecutive free segments along each road line. A stretch of
  // road with a landing pad on it (the take-off pad, a pickup on the
  // ground, a finish in the street) carries no traffic: cars drove
  // straight across the pad and through the drone parked on it.
  const groundPads = [world.start, ...world.stops.filter((st) => st.roof < 1), ...(world.finish.roof < 1 ? [world.finish] : [])];
  const padOnRoad = (s) => groundPads.some((p) => distSeg(p.x, p.z, { x: s.x0, z: s.z0 }, { x: s.x1, z: s.z1 }) < s.half + 7 + 1.5);   // pad radius 7 m (sim/world.js PAD_RADIUS), a car's half width
  const runs = [];
  for (const axis of ["x", "z"]) {
    const byLine = new Map();
    for (const s of segs) if (s.axis === axis && !padOnRoad(s)) { if (!byLine.has(s.line)) byLine.set(s.line, []); byLine.get(s.line).push(s); }
    for (const [line, list] of byLine) {
      list.sort((a, b) => a.k - b.k);
      let start = null, prevK = null;
      const flush = (endSeg) => { if (start && endSeg) { const a = axis === "z" ? start.z0 : start.x0, b = axis === "z" ? endSeg.z1 : endSeg.x1; if (b - a >= 2 * B) runs.push({ axis, line, a, b, lane: Math.max(LANE, start.half / 2) }); } };
      let last = null;
      for (const s of list) { if (prevK === null || s.k !== prevK + 1) { flush(last); start = s; } last = s; prevK = s.k; }
      flush(last);
    }
  }
  const cars = [];
  for (const r of runs) {
    const n = Math.min(6, Math.floor((r.b - r.a) / 55));
    for (let i = 0; i < n; i++) for (const dir of [1, -1]) cars.push({ r, dir, s: rand() * (r.b - r.a), v: 7 + rand() * 7 });
  }
  // keep the cars nearest the course (that is where the player looks)
  const pp = world.pathPoints;
  const near = (c) => { const m = (c.r.a + c.r.b) / 2; const x = c.r.axis === "z" ? c.r.line : m, z = c.r.axis === "z" ? m : c.r.line; let d = Infinity; for (let i = 0; i < pp.length - 1; i++) d = Math.min(d, distSeg(x, z, pp[i], pp[i + 1])); return d; };
  cars.sort((a, b) => near(a) - near(b));
  cars.length = Math.min(cars.length, Math.round((env.maxCars ?? 240) * (low ? 0.4 : 1)));
  if (cars.length) {
    const carMesh = new THREE.InstancedMesh(carGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.5 }), cars.length);
    const palette = [0xd8d8d8, 0x222428, 0x8e1b1b, 0x1f3f7a, 0xb0b5ba, 0xe0c24a, 0x2f6b4f, 0x5a5f66];
    cars.forEach((c, i) => carMesh.setColorAt(i, new THREE.Color(palette[Math.floor(rand() * palette.length)])));
    carMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    carMesh.frustumCulled = false; // instances move: a bounds sphere computed once would go stale
    root.add(carMesh);
    const head = night ? glowPoints(cars.length, 0xfff1c8, 3) : null;
    const tail = night ? glowPoints(cars.length, 0xff3322, 2.6) : null;
    if (head) root.add(head.pts, tail.pts);
    updaters.push((dt) => {
      cars.forEach((c, i) => {
        const L = c.r.b - c.r.a;
        c.s = (c.s + c.v * dt) % L;
        const along = c.dir > 0 ? c.r.a + c.s : c.r.b - c.s;
        const off = c.dir * c.r.lane;
        let x, z, rot;
        if (c.r.axis === "z") { x = c.r.line - off; z = along; rot = c.dir > 0 ? 0 : Math.PI; }
        else { x = along; z = c.r.line + off; rot = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2; }
        place(carMesh, i, x, 0.07, z, rot);
        if (head) {
          const fx = Math.sin(rot), fz = Math.cos(rot);
          head.pos[3 * i] = x + fx * 2.3; head.pos[3 * i + 1] = 0.7; head.pos[3 * i + 2] = z + fz * 2.3;
          tail.pos[3 * i] = x - fx * 2.3; tail.pos[3 * i + 1] = 0.8; tail.pos[3 * i + 2] = z - fz * 2.3;
        }
      });
      carMesh.instanceMatrix.needsUpdate = true;
      if (head) { head.geo.attributes.position.needsUpdate = true; tail.geo.attributes.position.needsUpdate = true; }
    });
  }

  // ---------------------------------------------------------- parked cars along the kerbs
  {
    const spots = [];
    for (const s of segs) {
      if (s.half < 5) continue;                       // narrow lanes: no room to park
      const L = Math.hypot(s.x1 - s.x0, s.z1 - s.z0), ux = (s.x1 - s.x0) / L, uz = (s.z1 - s.z0) / L;
      for (const side of [-1, 1]) for (let d = s.e0 + 8; d < L - s.e1 - 8; d += 6.2) {
        if (rand() < 0.45) continue;
        const off = s.half - 1.15;
        const x = s.x0 + ux * d - uz * side * off, z = s.z0 + uz * d + ux * side * off;
        if (nearPad(x, z, 4) || inWater(x)) continue;
        spots.push([x, z, Math.atan2(ux, uz) + (side > 0 ? Math.PI : 0)]);
      }
    }
    spots.length = Math.min(spots.length, low ? 300 : 900);
    if (spots.length) {
      const m = new THREE.InstancedMesh(carGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.5 }), spots.length);
      const palette = [0xd8d8d8, 0x222428, 0x8e1b1b, 0x1f3f7a, 0xb0b5ba, 0xe0c24a, 0x2f6b4f, 0x5a5f66, 0xf0efe8];
      spots.forEach(([x, z, r], i) => { place(m, i, x, 0.07, z, r); m.setColorAt(i, new THREE.Color(palette[Math.floor(rand() * palette.length)])); });
      root.add(m);
    }
  }

  // ---------------------------------------------------------- awnings over shopfronts
  {
    // (a map that draws its own blocks, env.ownBlocks, draws their awnings and roofs too)
    const shops = env.ownBlocks ? [] : world.buildings.filter((b) => b.kind === "block" && b.h >= 9 && b.w >= 10 && b.d >= 10);
    const spots = [];
    for (const b of shops) {
      if (rand() > 0.45) continue;
      // the long side facing a street (north or south face), one shop wide
      const side = rand() < 0.5 ? -1 : 1, w = Math.min(b.w - 2, 5 + rand() * 5);
      const x = b.x + (rand() - 0.5) * (b.w - w - 2), z = b.z + side * (b.d / 2 + 0.95);
      if (blocked(x, z + side * 1.5, 0.2)) continue;      // the next building, not a street
      spots.push([x, z, side < 0 ? Math.PI : 0, w]);
    }
    if (spots.length) {
      const stripes = canvasTex(64, 8, (g, w, h) => { for (let x = 0; x < w; x += 8) { g.fillStyle = (x / 8) % 2 ? "#f4efe4" : "#ffffff"; g.fillRect(x, 0, 8, h); } g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(0, h - 2, w, 2); });
      const geo = new THREE.BoxGeometry(1, 0.12, 1.9); geo.rotateX(0.3); geo.translate(0, 4.15, 0);
      const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.8, emissive: night ? 0x1a1208 : 0x000000 }), spots.length);
      const cols = [0xc8402e, 0x2f6f9e, 0x2e7d5b, 0xd9a03a, 0x7b3f8f, 0x9a3b2a, 0x3a5a40];
      spots.forEach(([x, z, r, w], i) => { place(m, i, x, 0, z, r, w, 1, 1); m.setColorAt(i, new THREE.Color(cols[Math.floor(rand() * cols.length)])); });
      root.add(m);
    }
  }

  // ---------------------------------------------------------- rooftops
  // AC units, wooden water tanks on legs (mid-rises), masts with red
  // lights (towers) and domes (desert towns)
  const blocks = env.ownBlocks ? [] : world.buildings.filter((b) => b.kind === "block");
  const ac = [], tanks = [], masts = [], domes = [], heads = [], lights = [];
  for (const b of blocks) {
    // a stair / lift head-house on most roofs, and skylights (lit after dark)
    if (Math.min(b.w, b.d) > 9 && rand() < 0.6) heads.push([b.x + (rand() - 0.5) * (b.w - 8), b.h, b.z + (rand() - 0.5) * (b.d - 8), rand() * 1.6, 2.6 + rand() * 1.6]);
    if (Math.min(b.w, b.d) > 12 && rand() < 0.3) for (let k = 0; k < 2 + Math.floor(rand() * 3); k++) lights.push([b.x + (rand() - 0.5) * (b.w - 6), b.h, b.z + (rand() - 0.5) * (b.d - 6), Math.round(rand()) * Math.PI / 2]);
    const n = Math.floor(rand() * 4);
    for (let i = 0; i < n; i++) ac.push([b.x + (rand() - 0.5) * (b.w - 6), b.h, b.z + (rand() - 0.5) * (b.d - 6), rand() * 1.6]);
    if (b.h > 14 && b.h < 75 && Math.min(b.w, b.d) > 12 && rand() < (env.waterTanks ?? 0.15)) tanks.push([b.x + (rand() - 0.5) * (b.w - 9), b.h, b.z + (rand() - 0.5) * (b.d - 9), 0.85 + rand() * 0.4]);
    if (b.h > 45 && rand() < 0.7) masts.push([b.x + (rand() - 0.5) * 6, b.h, b.z + (rand() - 0.5) * 6, 6 + rand() * 8]);
    if (env.domes && rand() < env.domes) domes.push(b);
  }
  const roofMat = new THREE.MeshStandardMaterial({ color: env.roofProps ?? 0x9aa0a6, roughness: 0.7, metalness: 0.3 });
  if (ac.length) {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 1.3, 1.8).translate(0, 0.65, 0), roofMat, ac.length);
    ac.forEach(([x, y, z, r], i) => place(m, i, x, y + 0.9, z, r));
    root.add(m);
  }
  if (heads.length) {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(3.2, 1, 4).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: night ? 0x4a4e58 : 0xb3ada2, roughness: 0.9 }), heads.length);
    heads.forEach(([x, y, z, r, h], i) => place(m, i, x, y + 0.9, z, r, 1, h, 1));
    m.castShadow = true;
    root.add(m);
  }
  if (lights.length) {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.35, 2.6).translate(0, 0.18, 0), new THREE.MeshStandardMaterial({ color: 0x9fb8c8, roughness: 0.2, metalness: 0.3, emissive: night ? 0xffc46e : 0x000000, emissiveIntensity: night ? 0.9 : 0 }), lights.length);
    lights.forEach(([x, y, z, r], i) => place(m, i, x, y + 0.9, z, r));
    root.add(m);
  }
  if (tanks.length) {
    // a cedar tank with a conical cap, on a steel frame
    const wood = mergeGeometries([new THREE.CylinderGeometry(1.9, 2.0, 3.6, 12).translate(0, 4.6, 0), new THREE.ConeGeometry(2.15, 1.3, 12).translate(0, 7.05, 0)]);
    const legs = mergeGeometries([[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]].map(([x, z]) => new THREE.BoxGeometry(0.22, 2.8, 0.22).translate(x, 1.4, z)).concat([new THREE.BoxGeometry(3, 0.2, 3).translate(0, 2.8, 0)]));
    const mw = new THREE.InstancedMesh(wood, new THREE.MeshStandardMaterial({ color: 0x8a6446, roughness: 0.95 }), tanks.length);
    const ml = new THREE.InstancedMesh(legs, new THREE.MeshStandardMaterial({ color: 0x33363b, roughness: 0.7, metalness: 0.4 }), tanks.length);
    tanks.forEach(([x, y, z, k], i) => { place(mw, i, x, y + 0.9, z, 0, k, k, k); place(ml, i, x, y + 0.9, z, 0, k, k, k); });
    mw.castShadow = true;
    root.add(mw, ml);
  }
  if (domes.length) {
    const m = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xece2cc, roughness: 0.8 }), domes.length);
    const tints = [0xece2cc, 0xe8d6b0, 0x3f8f8a, 0xd9c7a2];
    domes.forEach((b, i) => { const r = Math.min(b.w, b.d) * (0.18 + rand() * 0.1); place(m, i, b.x + (rand() - 0.5) * b.w * 0.3, b.h + 0.9, b.z + (rand() - 0.5) * b.d * 0.3, 0, r, r * 0.9, r); m.setColorAt(i, new THREE.Color(tints[i % tints.length])); });
    root.add(m);
  }
  if (masts.length) {
    const m = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.16, 1, 5).translate(0, 0.5, 0), roofMat, masts.length);
    masts.forEach(([x, y, z, h], i) => place(m, i, x, y, z, 0, 1, h, 1));
    root.add(m);
    const red = glowPoints(masts.length, 0xff2a1a, night ? 6 : 3);
    masts.forEach(([x, y, z, h], i) => { red.pos[3 * i] = x; red.pos[3 * i + 1] = y + h; red.pos[3 * i + 2] = z; });
    root.add(red.pts);
    updaters.push((dt, t) => { red.mat.opacity = Math.sin(t * 2.4) > 0.2 ? 1 : 0.08; });
  }

  // ---------------------------------------------------------- sky: sun or moon, clouds
  const sunDir = new THREE.Vector3(...(theme.sunDir ?? (night ? [-0.45, 0.42, -0.78] : [0.42, 0.62, -0.66]))).normalize();
  const disc = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: night ? 0xdfe8ff : 0xfff3d6, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  disc.scale.setScalar(night ? 160 : 420);
  disc.renderOrder = -1;
  root.add(disc);
  let core = null;
  if (night) {
    core = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(64, 64, (g, w) => { g.fillStyle = "#f4f1e6"; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 2, 0, 7); g.fill(); g.fillStyle = "rgba(160,160,150,0.35)"; g.beginPath(); g.arc(w * 0.38, w * 0.4, 7, 0, 7); g.arc(w * 0.6, w * 0.62, 5, 0, 7); g.fill(); }), fog: false, depthWrite: false }));
    core.scale.setScalar(48);
    root.add(core);
  }
  const clouds = [];
  const nClouds = Math.round((env.clouds ?? (night ? 10 : 28)) * (low ? 0.5 : 1));
  if (nClouds) {
    const tex = cloudTexture();
    for (let i = 0; i < nClouds; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, opacity: night ? 0.18 : 0.8, color: night ? 0x8090b0 : 0xffffff }));
      const a = rand() * Math.PI * 2, r = 900 + rand() * 1700;
      const s = 260 + rand() * 360;
      sp.scale.set(s, s * 0.45, 1);
      sp.position.set(Math.cos(a) * r, 260 + rand() * 260, Math.sin(a) * r - 800);
      root.add(sp); clouds.push(sp);
    }
  }

  // ---------------------------------------------------------- reflections: the sky as environment map
  let envRT = null;
  if (renderer && sky) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const skyScene = new THREE.Scene();
    skyScene.add(new THREE.Mesh(sky.geometry, sky.material));
    envRT = pmrem.fromScene(skyScene, 0, 1, 4000);
    pmrem.dispose();
    scene.environment = envRT.texture;
    scene.environmentIntensity = night ? 0.6 : 0.45;
  }

  // ---------------------------------------------------------- ambient drones high above (visual only)
  {
    const n = 8;
    const body = mergeGeometries([new THREE.BoxGeometry(0.5, 0.15, 0.5), new THREE.BoxGeometry(1.4, 0.05, 0.08), new THREE.BoxGeometry(0.08, 0.05, 1.4)]);
    const fleet = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.5 }), n);
    fleet.frustumCulled = false;
    const blink = glowPoints(n, 0xff3b2f, night ? 3 : 1.6);
    const cx = (G.minX + G.maxX) / 2, cz = (G.minZ + G.maxZ) / 2, span = Math.max(G.maxX - G.minX, G.maxZ - G.minZ) * 0.6;
    const routes = Array.from({ length: n }, () => ({ a: rand() * 6.283, off: (rand() - 0.5) * span, y: 125 + rand() * 60, v: 9 + rand() * 6, s: rand() * 2 * span }));
    root.add(fleet, blink.pts);
    updaters.push((dt, t) => {
      routes.forEach((r, i) => {
        r.s = (r.s + r.v * dt) % (2 * span);
        const dx = Math.cos(r.a), dz = Math.sin(r.a), along = r.s - span;
        const x = cx + dx * along - dz * r.off, z = cz + dz * along + dx * r.off;
        place(fleet, i, x, r.y, z, Math.atan2(dx, dz));
        blink.pos[3 * i] = x; blink.pos[3 * i + 1] = r.y - 0.1; blink.pos[3 * i + 2] = z;
      });
      fleet.instanceMatrix.needsUpdate = true;
      blink.geo.attributes.position.needsUpdate = true;
      blink.mat.opacity = Math.sin(t * 5) > 0.6 ? 1 : 0.15;
    });
  }

  // ---------------------------------------------------------- chasing lights around landing pads
  {
    const padsLit = [{ x: world.start.x, z: world.start.z, y: (world.floorAt?.(world.start.x, world.start.z) ?? 0) + 0.2 }];
    if (!world.hub) padsLit.push({ x: world.finish.x, z: world.finish.z, y: world.finish.roof + 0.2 });
    for (const st of world.stops) padsLit.push({ x: st.x, z: st.z, y: st.roof + 0.2, r: 5.6 });
    const per = 16;
    const lights = glowPoints(padsLit.length * per, 0x9fe8ff, night ? 0.9 : 0.55);
    padsLit.forEach((pd, j) => {
      const r = pd.r ?? 7.6;
      for (let k = 0; k < per; k++) { const a = (k / per) * Math.PI * 2; lights.pos.set([pd.x + Math.cos(a) * r, pd.y, pd.z + Math.sin(a) * r], 3 * (j * per + k)); }
    });
    // per-light brightness via a color attribute (chase effect)
    const col = new Float32Array(padsLit.length * per * 3);
    lights.geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    lights.mat.vertexColors = true; lights.mat.color.set(0xffffff);
    root.add(lights.pts);
    updaters.push((dt, t) => {
      for (let i = 0; i < padsLit.length * per; i++) {
        const k = i % per, b = 0.25 + 0.75 * Math.max(0, Math.cos((k / per) * Math.PI * 2 - t * 3)) ** 6;
        col[3 * i] = 0.62 * b; col[3 * i + 1] = 0.91 * b; col[3 * i + 2] = 1.0 * b;
      }
      lights.geo.attributes.color.needsUpdate = true;
    });
  }

  // ---------------------------------------------------------- map set pieces
  if (world.water) harborPieces(root, world, rand, night, updaters, blocked);
  if (env.desert) desertPieces(root, world, rand, updaters);
  if (world.river) riverPieces(root, world, rand, updaters);
  if (world.buildings.some((b) => b.kind === "pyramid" || b.kind === "obelisk")) monumentPieces(root, world, rand, blocked);
  // A location's own landmarks (src/locations/<city>.js): it draws them
  // here; their solids are in map.city.landmarks (sim/world.js), so what
  // you see and what you hit come from the same numbers.
  if (map.decorate) {
    try { map.decorate({ THREE, root, world, map, rand, night, updaters, blocked, quality, renderer }); }
    catch (err) { console.warn(`${map.id}: landmarks failed to draw`, err); }
  }

  return {
    root,
    sunDir,
    stats: { roads: segs.length, cars: cars.length, lamps: lampSpots.length, plants: plantSpots.length, roof: ac.length + tanks.length + masts.length + domes.length + heads.length + lights.length },
    update(dt, t, camera) {
      // sky dome, sun / moon and clouds follow the camera (infinitely far)
      if (sky) sky.position.copy(camera.position);
      disc.position.copy(camera.position).addScaledVector(sunDir, 2600);
      if (core) core.position.copy(camera.position).addScaledVector(sunDir, 2590);
      for (const c of clouds) { c.position.x += dt * 3; if (c.position.x - camera.position.x > 2600) c.position.x -= 5200; }
      for (const u of updaters) u(dt, t, camera);
    },
    dispose() { envRT?.dispose(); },
  };
}

// ------------------------------------------------------------ harbor: water, piers, containers, cranes, lighthouse
function harborPieces(root, world, rand, night, updaters) {
  const X = world.water.xMin;
  const nTex = waterNormalTexture();
  nTex.repeat.set(60, 120);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(3000, 6000), new THREE.MeshStandardMaterial({ color: 0x0b2238, roughness: 0.12, metalness: 0.2, normalMap: nTex, normalScale: new THREE.Vector2(0.6, 0.6) }));
  water.rotation.x = -Math.PI / 2;
  water.position.set(X + 1500, 0.05, -1000);
  root.add(water);
  updaters.push((dt) => { nTex.offset.x += dt * 0.012; nTex.offset.y += dt * 0.007; });

  // piers with container stacks
  const deck = new THREE.MeshStandardMaterial({ color: 0x5e5a55, roughness: 0.95 });
  const G = world.grid;
  const pierZ = [];
  for (let z = G.maxZ - 60; z > G.minZ + 120; z -= 250) pierZ.push(z);
  const containers = [];
  for (const z of pierZ) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(110, 1.4, 16), deck);
    pier.position.set(X + 55, 0.7, z); pier.receiveShadow = true; root.add(pier);
    for (let i = 0; i < 9; i++) {
      const h = 1 + Math.floor(rand() * 3);
      for (let k = 0; k < h; k++) containers.push([X + 18 + i * 9.5, 1.4 + k * 2.6, z + (rand() < 0.5 ? -3.2 : 3.2)]);
    }
  }
  const box = new THREE.BoxGeometry(6.1, 2.6, 2.44).translate(0, 1.3, 0);
  const cm = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.3 }), containers.length);
  const cols = [0xb5432f, 0x2f5f9e, 0xd9822b, 0x2f8a83, 0x8a8f96, 0x6b3f8a];
  containers.forEach(([x, y, z], i) => { place(cm, i, x, y, z, Math.PI / 2 * 0 ); cm.setColorAt(i, new THREE.Color(cols[Math.floor(rand() * cols.length)])); });
  root.add(cm);

  // gantry cranes
  const steel = new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.6, metalness: 0.4 });
  const craneLights = [];
  for (const z of pierZ.slice(0, -1).map((z) => z - 125)) {
    const parts = [];
    for (const dx of [0, 14]) for (const dz of [-6, 6]) parts.push(new THREE.BoxGeometry(1.2, 32, 1.2).translate(dx, 16, dz));
    parts.push(new THREE.BoxGeometry(16, 2, 14).translate(7, 32, 0));
    parts.push(new THREE.BoxGeometry(70, 1.6, 2.2).translate(30, 33.5, 0));
    parts.push(new THREE.BoxGeometry(5, 4, 5).translate(4, 36, 0));
    const crane = new THREE.Mesh(mergeGeometries(parts), steel);
    crane.position.set(X + 6, 0, z); crane.castShadow = true; root.add(crane);
    craneLights.push([X + 70, 35, z], [X + 6, 38, z]);
  }
  const cl = glowPoints(craneLights.length, 0xff2a1a, night ? 7 : 3);
  craneLights.forEach(([x, y, z], i) => { cl.pos[3 * i] = x; cl.pos[3 * i + 1] = y; cl.pos[3 * i + 2] = z; });
  root.add(cl.pts);
  updaters.push((dt, t) => { cl.mat.opacity = Math.sin(t * 2 + 1) > 0 ? 1 : 0.1; });

  // lighthouse on a breakwater with a sweeping beam
  const lhX = X + 160, lhZ = G.minZ + 40;
  const bw = new THREE.Mesh(new THREE.BoxGeometry(14, 2, 200), deck); bw.position.set(lhX, 1, lhZ + 95); root.add(bw);
  const stripes = canvasTex(32, 256, (g, w, h) => { for (let y = 0; y < h; y += 64) { g.fillStyle = "#f1ede4"; g.fillRect(0, y, w, 32); g.fillStyle = "#b8322a"; g.fillRect(0, y + 32, w, 32); } });
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 4, 30, 16), new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.7 }));
  tower.position.set(lhX, 17, lhZ); tower.castShadow = true; root.add(tower);
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 3, 12), new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff0b0, emissiveIntensity: night ? 2.2 : 0.4 }));
  lantern.position.set(lhX, 33.5, lhZ); root.add(lantern);
  const lampGlow = glowPoints(1, 0xfff0b0, night ? 40 : 10);
  lampGlow.pos.set([lhX, 33.5, lhZ]); root.add(lampGlow.pts);
  if (night) {
    const beam = new THREE.Group(); beam.position.set(lhX, 33.5, lhZ);
    const coneMat = new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.09, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    for (const s of [1, -1]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(14, 220, 24, 1, true), coneMat);
      cone.rotation.z = (s * Math.PI) / 2; cone.position.x = -s * 110;
      beam.add(cone);
    }
    root.add(beam);
    updaters.push((dt) => { beam.rotation.y += dt * 0.55; });
  }
}

// ------------------------------------------------------------ desert: wind turbines on the mesas
function desertPieces(root, world, rand, updaters) {
  const rocks = world.buildings.filter((b) => b.kind === "rock").slice(0, 6);
  const white = new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.5 });
  for (const r of rocks) {
    const t = new THREE.Group();
    t.position.set(r.x, r.h, r.z);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.6, 48, 10).translate(0, 24, 0), white);
    const nac = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.4, 6), white); nac.position.set(0, 48, 0);
    const hub = new THREE.Group(); hub.position.set(0, 48, -3.4);
    for (let k = 0; k < 3; k++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(1.2, 22, 0.3).translate(0, 11, 0), white);
      blade.rotation.z = (k * 2 * Math.PI) / 3; hub.add(blade);
    }
    t.add(tower, nac, hub);
    t.rotation.y = rand() * 0.6 - 0.3;
    root.add(t);
    const speed = 0.8 + rand() * 0.5;
    updaters.push((dt) => { hub.rotation.z += dt * speed; });
  }
}

// ------------------------------------------------------------ river: water, sailboats
function riverPieces(root, world, rand, updaters) {
  const { x0, x1 } = world.river;
  const nTex = waterNormalTexture();
  nTex.repeat.set(4, 160);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, 6000), new THREE.MeshStandardMaterial({ color: 0x2a6f8a, roughness: 0.15, metalness: 0.15, normalMap: nTex, normalScale: new THREE.Vector2(0.5, 0.5), polygonOffset: true, polygonOffsetFactor: -1 }));
  water.rotation.x = -Math.PI / 2;
  water.position.set((x0 + x1) / 2, 0.06, -1000);
  water.receiveShadow = true;
  root.add(water);
  // muddy banks
  const bankMat = new THREE.MeshStandardMaterial({ color: 0x8c7a55, roughness: 1, polygonOffset: true, polygonOffsetFactor: -0.6 });
  for (const x of [x0 - 3, x1 + 3]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(6, 6000), bankMat); b.rotation.x = -Math.PI / 2; b.position.set(x, 0.055, -1000); root.add(b); }
  updaters.push((dt) => { nTex.offset.y -= dt * 0.01; });

  // sailboats with one big slanted sail, drifting downstream
  const hull = new THREE.BoxGeometry(2.2, 0.9, 8).translate(0, 0.45, 0);
  const mast = new THREE.CylinderGeometry(0.08, 0.1, 9, 5).translate(0, 5, 0.6);
  const sailShape = new THREE.Shape(); sailShape.moveTo(0, 0); sailShape.lineTo(0, 11); sailShape.lineTo(5.5, 0.5); sailShape.closePath();
  const sail = new THREE.ShapeGeometry(sailShape); sail.rotateY(Math.PI / 2); sail.rotateX(-0.22); sail.translate(0.05, 1.2, 3.2);
  const n = 7;
  const hulls = new THREE.InstancedMesh(mergeGeometries([hull, mast]), new THREE.MeshStandardMaterial({ color: 0x5c4630, roughness: 0.8 }), n);
  const sails = new THREE.InstancedMesh(sail, new THREE.MeshStandardMaterial({ color: 0xf2ede0, roughness: 0.9, side: THREE.DoubleSide }), n);
  hulls.frustumCulled = sails.frustumCulled = false;
  root.add(hulls, sails);
  const boats = Array.from({ length: n }, () => ({ x: x0 + 18 + rand() * (x1 - x0 - 36), z: -2400 + rand() * 2800, v: 1.2 + rand() * 1.4 }));
  updaters.push((dt, t) => {
    boats.forEach((b, i) => {
      b.z += b.v * dt; if (b.z > 500) b.z -= 2900;
      const bob = Math.sin(t * 1.3 + i) * 0.08;
      place(hulls, i, b.x, bob, b.z, Math.PI); place(sails, i, b.x, bob, b.z, Math.PI);
    });
    hulls.instanceMatrix.needsUpdate = sails.instanceMatrix.needsUpdate = true;
  });
}

// ------------------------------------------------------------ pyramids, obelisks, domes, dunes
function monumentPieces(root, world, rand, blocked) {
  // limestone courses: horizontal bands with a little colour noise
  const courses = (() => {
    const c = document.createElement("canvas"); c.width = 64; c.height = 256;
    const g = c.getContext("2d");
    for (let y = 0; y < 256; y += 8) {
      const v = 0.86 + Math.random() * 0.14;
      g.fillStyle = `rgb(${Math.round(222 * v)},${Math.round(196 * v)},${Math.round(150 * v)})`; g.fillRect(0, y, 64, 8);
      g.fillStyle = "rgba(90,70,40,0.35)"; g.fillRect(0, y + 7, 64, 1);
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6);
    return t;
  })();
  const stone = new THREE.MeshStandardMaterial({ map: courses, roughness: 0.95, flatShading: true });
  for (const b of world.buildings.filter((x) => x.kind === "pyramid")) {
    // a 4-sided cone, turned 45 deg so its faces line up with x and z
    const g = new THREE.ConeGeometry(b.w / Math.SQRT2, b.h, 4, 1);
    g.rotateY(Math.PI / 4); g.translate(b.x, b.h / 2, b.z);
    const m = new THREE.Mesh(g, stone); m.castShadow = m.receiveShadow = true;
    root.add(m);
  }
  const granite = new THREE.MeshStandardMaterial({ color: 0xb48a78, roughness: 0.7, flatShading: true });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd9b25a, roughness: 0.35, metalness: 0.8, flatShading: true });
  for (const b of world.buildings.filter((x) => x.kind === "obelisk")) {
    const shaft = new THREE.CylinderGeometry(b.w * 0.36, b.w / Math.SQRT2, b.h * 0.92, 4, 1);
    shaft.rotateY(Math.PI / 4); shaft.translate(b.x, b.h * 0.46, b.z);
    const tip = new THREE.ConeGeometry(b.w * 0.36, b.h * 0.08, 4, 1);
    tip.rotateY(Math.PI / 4); tip.translate(b.x, b.h * 0.96, b.z);
    const m = new THREE.Mesh(shaft, granite); m.castShadow = true; root.add(m);
    root.add(new THREE.Mesh(tip, gold));
  }
  // mastabas: plain stone blocks with a slight batter (sloped walls)
  const tombs = world.buildings.filter((b) => b.kind === "mastaba");
  if (tombs.length) {
    const g = new THREE.CylinderGeometry(Math.SQRT1_2 * 0.88, Math.SQRT1_2, 1, 4, 1); g.rotateY(Math.PI / 4); g.translate(0, 0.5, 0);
    const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xcdb089, roughness: 1, flatShading: true }), tombs.length);
    tombs.forEach((b, i) => place(m, i, b.x, 0, b.z, 0, b.w, b.h, b.d));
    m.castShadow = m.receiveShadow = true;
    root.add(m);
  }
  // open desert: scattered rocks and dry scrub (scenery, all under 2 m)
  {
    const G = world.grid, spots = [];
    for (let i = 0; i < 2400 && spots.length < 520; i++) {
      const x = G.minX + rand() * (G.maxX - G.minX), z = G.minZ + rand() * (G.maxZ - G.minZ);
      if (blocked(x, z, 3) || (world.river && x > world.river.x0 - 30 && x < world.river.x1 + 30)) continue;
      if (Math.hypot(x - world.start.x, z - world.start.z) < 320) continue;
      spots.push([x, z]);
    }
    const half = spots.length >> 1;
    const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xb4926a, roughness: 1, flatShading: true }), half);
    for (let i = 0; i < half; i++) { const [x, z] = spots[i], s = 0.4 + rand() * 1.4; place(rocks, i, x, s * 0.3, z, rand() * 6, s * 1.4, s * 0.7, s); }
    const scrubGeo = mergeGeometries([0, 1, 2, 3, 4].map((k) => new THREE.ConeGeometry(0.12, 1.1, 4).translate(0, 0.5, 0).rotateZ(0.5).rotateY((k / 5) * Math.PI * 2)));
    const scrub = new THREE.InstancedMesh(scrubGeo, new THREE.MeshStandardMaterial({ color: 0x8a8650, roughness: 1 }), spots.length - half);
    for (let i = half; i < spots.length; i++) { const [x, z] = spots[i], s = 0.7 + rand() * 0.8; place(scrub, i - half, x, 0, z, rand() * 6, s, s, s); }
    root.add(rocks, scrub);
  }
  // dunes far beyond the course (scenery only)
  const G = world.grid, cx = (G.minX + G.maxX) / 2, cz = (G.minZ + G.maxZ) / 2;
  const R = Math.max(G.maxX - G.minX, G.maxZ - G.minZ) / 2 + 380;
  const dunes = [];
  for (let i = 0; i < 26; i++) {
    const a = rand() * Math.PI * 2, r = R + rand() * 500;
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    if (world.river && x > world.river.x0 - 260 && x < world.river.x1 + 260) continue;
    dunes.push([x, z, 140 + rand() * 180, 14 + rand() * 22, rand() * 3]);
  }
  if (dunes.length) {
    const m = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd2b07c, roughness: 1 }), dunes.length);
    dunes.forEach(([x, z, w, h, r], i) => place(m, i, x, 0, z, r, w, h, w * 0.55));
    m.receiveShadow = true;
    root.add(m);
  }
}
