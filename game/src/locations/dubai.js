// ============================================================
// Dubai and drowned Atlantis: the water level.
//
// The flight starts on the Palm, a man-made island of a trunk, sixteen
// fronds and a crescent breakwater, under a hazy desert sky with a
// colossal tower on the skyline and a sail-shaped hotel on its own
// island. The take-off pad stands on the crescent itself; a hop of 67 m
// takes the drone off its beach to open water, where it dives. Right off
// the crescent the seabed falls into a drowned river trench, and on its
// floor lies Atlantis (fictional), compact, every set piece within a
// minute's swim of the route: a roofless temple with its god still
// standing in it, a processional avenue of columns to a great gateway, a
// colonnaded stoa, a tholos, a domed rotunda and a shrine, toppled
// colossi, coral and kelp, and to the west a rock mount with a short cave
// (the "Cave of Poseidon") that comes out through a blue hole on the
// mount's top. Between the temple and the cave Poseidon's trident stands
// thrust into the seabed, 50 m tall, its gilded points out of the sea (the
// second quiz gate hangs between its prongs); a giant clam lies at its
// foot and a Greek trireme on the slope under the dive. A dive yacht is
// anchored beside the mount: the drone breaches and lands on its helideck.
//
//   x east, z south (north is -z), y up, metres; sea level y = 0.
//
//                       north (open Gulf)
//     .  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .
//     .   yacht      rotunda   tholos  shrine                     .
//     .  rock mount     stoa     fallen giant   colossus          .
//     .  (cave, blue   temple == avenue == gateway   ATLANTIS     .
//     .   hole) portal    (trench floor 40 m down)               .
//     .  .  .  .  .  .  .  . dive .  .  .  .  .  .  .  .  .  .  .
//             ________ crescent (breakwater) ____pad__
//            /                                        \
//           /        \\  \\  \\ HEAD  //  //  //       \
//          |    fronds  \\ \\ \\  ||  // // //  fronds      |
//                         \\ \\ \\||// // //                 sail hotel
//     ~~~~~~~~~~~~~~~~~~~~~~~~ trunk ~~~~~~~~~~~~~~~~~~~~~~~~ (island)
//     Marina towers   ========= coast (mainland) =========   bridge
//                                            .. downtown, the tower (far ESE)
//
// Real sizes, and how far the game bends them. The real Palm Jumeirah
// is about 5 km across (trunk 2 km long, 17 fronds, an 11 km crescent);
// here it is shrunk to about 1 km (8 fronds a side, 44 m wide, 200-255 m
// long; a crescent of 500 m radius), so that it fits in one view and a
// short flight. The landmarks stay large: the supertall tower on the
// skyline (828 m real) is drawn 1.5 times larger (1250 m), 2.1 km away;
// the sail hotel (321 m) is 330 m on an island 270 m offshore. The Gulf off
// the Palm is shallow (about 4-7 m in the lagoon, 10-15 m outside the
// crescent); the trench is fictional but plausible: the Gulf was dry land
// in the last ice age (sea level 120 m lower, about 18,000 years ago) and
// its floor is still cut by old river channels. Here one runs along the
// crescent's outer foot (its wall drops from the beach to 40 m within
// 70 m) with its floor 40 m down (a depth recreational divers
// reach with special training; the cave below it is for cave divers).
//
// What you see is what you hit (sim/world.js, sim/sea.js):
//  - land and seabed are one triangulated heightfield (map.sea.floor),
//    drawn from the same nodes;
//  - the mount and its cave are a voxel volume of the rock field below,
//    drawn as a surface-nets mesh of that field (the drawing lies inside
//    the solid cells);
//  - every building, column, statue and wall is a box in city.landmarks
//    (some turned: `rot`, some raised: y0, clear underneath).
// Small soft things are drawn but not solid, as street trees are in the
// other cities: palm trees, coral heads under 2 m, kelp and sea grass
// (they bend), fish. Nothing here is branded: the hotels and towers are
// generic and every name is invented.
// ============================================================

import { axis, noise2, noise3, sdCapsule2, polylineDist3 } from "../sim/sea.js";
import { drawDubai } from "./dubai-scene.js";

export const SEA_LEVEL = 0;
export const LAND_Y = 2.0;            // m  flat top of the Palm, the crescent and the mainland
export const BEACH = 7;               // m  beach width (from the land top down to the water)
export const LAGOON_DEPTH = 7;        // m  inside the crescent
export const GULF_DEPTH = 12;         // m  outside it
export const TRENCH_FLOOR = -40;      // m  Atlantis

// ---------------------------------------------------------------- the Palm
export const TRUNK = { x: 0, z0: 70, z1: 700, r: 36 };          // a capsule along the trunk's axis
export const HEAD = { x: 0, z: 40, r: 54 };                       // the round head where the pad is
export const FROND_R = 22;                                        // half width of a frond
const FROND_LEN = [200, 225, 245, 255, 255, 245, 225, 195];
// eight fronds a side, rooted on the trunk 60 m apart, fanning out
// from 6 degrees (the lowest) to 48 degrees (the top) north of east/west
export const FRONDS = [];
for (const s of [1, -1]) for (let k = 0; k < 8; k++) {
  const a = ((6 + 6 * k) * Math.PI) / 180, L = FROND_LEN[k];
  const root = { x: s * 30, z: 520 - 60 * k };
  const dir = { x: s * Math.cos(a), z: -Math.sin(a) };
  FRONDS.push({ side: s, k, a, L, root, dir, tip: { x: root.x + dir.x * L, z: root.z + dir.z * L }, rot: Math.atan2(Math.sin(a), s * Math.cos(a)) });
}
// the crescent: an arc round the north, centre C, radius R, 44 m wide
export const CRESCENT = { x: 0, z: 300, R: 500, half: 22, a0: (198 * Math.PI) / 180, a1: (342 * Math.PI) / 180 };
export const COAST_Z = 690;                                       // the mainland's beach line
export const SAIL = { x: 540, z: 420, island: 54, h: 330, spire: 345 };   // the sail-shaped hotel
export const BURJ = { x: 1900, z: 860, h: 1250, body: 1000 };     // the supertall (far east-south-east)

// ---------------------------------------------------------------- Atlantis
// Compact: everything the level visits lies within 0.4 km of the pad on
// the crescent. The ruins run east-west along one axis (z = -305), 80-110 m
// off the crescent's outer beach: the cave's portal and its mount to the
// west, the temple, then the avenue of columns and its gateway to the
// east; the stoa, the tholos, the rotunda, a domed shrine and two fallen
// colossi just north of them.
export const TRENCH = { x: 10, z: -390, hx: 240, hz: 122, round: 60, wall: 42 };
export const MOUNT = { x: -130, z: -330, rx: 72, rz: 78, base: -46, top: -12 };
export const TEMPLE = { x: 40, z: -305, x0: 8, x1: 72, z0: -323, z1: -287, stylobate: -37, colTop: -22, entTop: -18.5 };
export const AVENUE = { z: -305, x0: 80, x1: 140, colZ: 13, step: 14 };
export const GATEWAY = { x: 150, z: -305, open: 18, w: 8, top: -22, lintel: -18 };
export const ROTUNDA = { x: 60, z: -374, r: 17, drumTop: -30 };
export const THOLOS = { x: 97, z: -356, r: 8, colR: 7, n: 10, colTop: -31 };
export const DOME = { x: 131, z: -364, half: 7, baseTop: -32, r: 7 };
export const COLOSSUS = { x: 170, z: -340, size: 8 };            // a giant head on its side
export const FALLEN = { x0: 112, x1: 152, z: -343 };              // a toppled statue, 40 m long
export const PORTAL = { x: -62, z: -305, gap: 18, top: -26, lintel: -23.5 };

// The cave: its centreline from outside the portal to above the blue
// hole (metres; the tunnel is 13 m across, the chamber 20 m, the shaft
// 15 m). The mission flies this line: 41 m from the portal to the
// diver's chamber, 41 m on through the sump to the foot of the shaft,
// 27 m up the shaft.
export const CAVE_LINE = [
  { x: -46, y: -32, z: -305, tag: "approach" },
  { x: -68, y: -32, z: -305, tag: "portal" },
  { x: -86, y: -32, z: -310 },
  { x: -100, y: -31, z: -325, tag: "chamber" },
  { x: -118, y: -33, z: -340, tag: "sump" },
  { x: -132, y: -29, z: -350, tag: "shaft" },
  { x: -132, y: -20, z: -351 },
  { x: -132, y: -10, z: -351 },
  { x: -132, y: -2, z: -351, tag: "exit" },
];
const CAVE_S = (() => { const s = [0]; for (let i = 1; i < CAVE_LINE.length; i++) { const a = CAVE_LINE[i - 1], b = CAVE_LINE[i]; s.push(s[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)); } return s; })();
export const CAVE_LENGTH = CAVE_S[CAVE_S.length - 1];
// the centreline's height s metres along it
function lineY(s) {
  for (let i = 1; i < CAVE_LINE.length; i++) if (CAVE_S[i] >= s) { const t = (s - CAVE_S[i - 1]) / (CAVE_S[i] - CAVE_S[i - 1]); return CAVE_LINE[i - 1].y + (CAVE_LINE[i].y - CAVE_LINE[i - 1].y) * t; }
  return CAVE_LINE[CAVE_LINE.length - 1].y;
}
// the box round the cave's line that its carving can reach (the chamber's 11 m and the noise)
const CAVE_BOX = { x0: Math.min(...CAVE_LINE.map((p) => p.x)) - 18, x1: Math.max(...CAVE_LINE.map((p) => p.x)) + 18, z0: Math.min(...CAVE_LINE.map((p) => p.z)) - 18, z1: Math.max(...CAVE_LINE.map((p) => p.z)) + 18 };
const SILT = 0.75;                     // the silt floor lies this share of (radius - 1.6 m) under the line
const sAt = (tag) => CAVE_S[CAVE_LINE.findIndex((p) => p.tag === tag)];
// tunnel radius along the line (s: metres from the approach point)
export function caveRadius(s) {
  const sp = sAt("portal"), sc = sAt("chamber"), sh = sAt("shaft");
  let r = 7.5 + 1.5 * Math.exp(-(((s - sp) / 9) ** 2));        // the mouth flares
  r += 3.5 * Math.exp(-(((s - sc) / 16) ** 2));                  // the chamber
  if (s > sh) r = Math.max(r, 7.5);                              // the shaft
  return r;
}
// stalactites in the chamber (off its axis: the line stays 6 m clear)
const CH = CAVE_LINE.find((p) => p.tag === "chamber");
export const SPELEOTHEMS = [
  [-6.5, 5.5, 1.3, 4.5], [5.5, 6.5, 1.1, 4], [-2, -7, 1.2, 4.5], [7, -3, 0.9, 3.5], [-7.5, -3, 1, 3.5], [1, 8, 1, 3.5],
].map(([dx, dz, r, len]) => ({ x: CH.x + dx, z: CH.z + dz, r, len }));
export const STALAGMITES = [[-7.2, 3.5, 1.3, 3.2], [6.8, -4.5, 1.1, 2.6], [3, 7.5, 1.0, 2.2], [-4, -7.5, 1.2, 2.8]].map(([dx, dz, r, h]) => ({ x: CH.x + dx, z: CH.z + dz, r, top: CH.y - 0.75 * (caveRadius(sAt("chamber")) - 1.6) + h }));

// ---------------------------------------------------------------- the ground
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function sdArc(x, z, A) {
  const dx = x - A.x, dz = z - A.z;
  let ph = Math.atan2(dz, dx);
  if (ph < 0) ph += 2 * Math.PI;
  if (ph >= A.a0 && ph <= A.a1) return Math.abs(Math.hypot(dx, dz) - A.R) - A.half;
  const e0 = { x: A.x + A.R * Math.cos(A.a0), z: A.z + A.R * Math.sin(A.a0) }, e1 = { x: A.x + A.R * Math.cos(A.a1), z: A.z + A.R * Math.sin(A.a1) };
  return Math.min(Math.hypot(x - e0.x, z - e0.z), Math.hypot(x - e1.x, z - e1.z)) - A.half;
}
const sdRoundRect = (x, z, cx, cz, hx, hz, r) => {
  const qx = Math.abs(x - cx) - hx + r, qz = Math.abs(z - cz) - hz + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
};
// signed distance to the land (negative on land), each piece by name
export function landPieces(x, z) {
  let fr = Infinity;
  for (const f of FRONDS) fr = Math.min(fr, sdCapsule2(x, z, f.root.x, f.root.z, f.tip.x, f.tip.z, FROND_R));
  return {
    trunk: Math.min(sdCapsule2(x, z, TRUNK.x, TRUNK.z0, TRUNK.x, TRUNK.z1, TRUNK.r), Math.hypot(x - HEAD.x, z - HEAD.z) - HEAD.r),
    fronds: fr,
    crescent: sdArc(x, z, CRESCENT),
    mainland: COAST_Z + 5 * Math.sin(x / 140) - z,
    sail: Math.hypot(x - SAIL.x, z - SAIL.z) - SAIL.island,
  };
}
export function landSD(x, z) {
  const p = landPieces(x, z);
  return Math.min(p.trunk, p.fronds, p.crescent, p.mainland, p.sail);
}
// mount footprint: 1 on its foot's edge (a rounded superellipse)
// (its foot wanders: bays and buttresses tens of metres across)
const mountR = (x, z) => Math.cbrt(Math.abs((x - MOUNT.x) / MOUNT.rx) ** 3 + Math.abs((z - MOUNT.z) / MOUNT.rz) ** 3) * (1 + 0.11 * noise2(x / 52, z / 52) + 0.05 * noise2(x / 19, z / 19));
export const trenchSD = (x, z) => sdRoundRect(x, z, TRENCH.x, TRENCH.z, TRENCH.hx, TRENCH.hz, TRENCH.round) + 8 * noise2(x / 95, z / 95) + 3 * noise2(x / 33, z / 33);

// The ground height (analytic): land LAND_Y on top, beaches down to the
// water line, then the seabed: lagoon, open Gulf, the trench.
export function floorHeight(x, z) {
  const d = landSD(x, z) + 1.2 * noise2(x / 31, z / 31);
  if (d < 0) {
    // inland: the mainland rises a little away from the beach
    const inland = Math.max(0, z - COAST_Z - 40);
    return LAND_Y * smooth(0, BEACH, -d) + Math.min(3, inland * 0.01);
  }
  const lagoon = smooth(560, 440, Math.hypot(x - CRESCENT.x, z - CRESCENT.z));
  let depth = GULF_DEPTH + (LAGOON_DEPTH - GULF_DEPTH) * lagoon;
  const tr = trenchSD(x, z);
  if (tr < TRENCH.wall) {
    const m = smooth(TRENCH.wall, 0, tr);
    depth += (-TRENCH_FLOOR - depth) * m;
    depth += m * (1.1 * noise2(x / 23, z / 23) + 0.5 * noise2(x / 7.5, z / 7.5));       // silt and boulders
  } else depth += 0.6 * noise2(x / 45, z / 45);
  // under the rock mount (hidden by it): below its base, also where its
  // south side stands on the trench's wall
  depth += (-MOUNT.base - 2 - depth) * smooth(0.95, 0.82, mountR(x, z));
  return -depth * (1 - Math.exp(-d / 12));
}

// The heightfield's nodes: 4 m across the Palm, the trench and the coast,
// coarser away from them (the far mainland under the skyline: 75 m).
export const FLOOR_XS = axis([[-3000, -1500, 75], [-1500, -700, 20], [-700, -300, 8], [-300, 300, 4], [300, 700, 8], [700, 1500, 20], [1500, 3000, 75]]);
export const FLOOR_ZS = axis([[-3000, -1000, 75], [-1000, -660, 10], [-660, 720, 4], [720, 1000, 10], [1000, 3000, 75]]);

// ---------------------------------------------------------------- the rock (mount and cave)
// field < 0 in rock. The mount: a superellipse foot with cliffs leaning
// in as they rise, a rough top 10-14 m under the surface; the cave and
// the shaft carved out of it; stalactites hanging in the chamber.
const COLUMN = new Map();
// boulders round the mount's foot (part of the rock: solid where drawn),
// none within 15 m of the cave's line
export const BOULDERS = [];
{
  let s = 4711; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 400 && BOULDERS.length < 70; i++) {
    const a = r() * Math.PI * 2, x = MOUNT.x + Math.cos(a) * (MOUNT.rx + 4 + r() * 6), z = MOUNT.z + Math.sin(a) * (MOUNT.rz + 4 + r() * 6);
    const b = { x, z, y: MOUNT.base + 6 + r() * 1.5, r: 1.6 + r() * 2.6 };
    if (CAVE_LINE.some((p) => Math.hypot(p.x - x, p.z - z) < 15 + b.r)) continue;
    BOULDERS.push(b);
  }
}
const BOULDERS_AT = new Map();
for (const b of BOULDERS) for (let i = Math.floor((b.x - 8) / 12); i <= Math.floor((b.x + 8) / 12); i++) for (let k = Math.floor((b.z - 8) / 12); k <= Math.floor((b.z + 8) / 12); k++) { const key = (i + 1000) * 4096 + k + 1000; if (!BOULDERS_AT.has(key)) BOULDERS_AT.set(key, []); BOULDERS_AT.get(key).push(b); }
export function rockField(x, y, z) {
  const M = MOUNT;
  const lean = Math.max(0, y - M.base) * (0.16 + 0.1 * noise2(x / 37, z / 37)) + 0.9 * Math.sin(y * 0.55 + noise2(x / 20, z / 20) * 2);   // leaning, with ledges
  // the foot and the top depend on (x, z) only: kept per column
  const key = x * 4096 + z;
  let col = COLUMN.get(key);
  if (!col) {
    const mr = mountR(x, z);
    col = [mr, M.top - 3 * noise2(x / 27, z / 27) - 1.2 * noise2(x / 9, z / 9) - 7 * smooth(0.72, 1.0, mr)];
    if (COLUMN.size > 200000) COLUMN.clear();
    COLUMN.set(key, col);
  }
  const [mr, top] = col;
  let f = (mr - 1) * Math.min(M.rx, M.rz) + lean;
  if (f > 14) return f;                                  // open water well away from it (boulders reach 12 m out)
  f = Math.max(f, y - top);
  const boulders = y < M.base + 14 ? BOULDERS_AT.get((Math.floor(x / 12) + 1000) * 4096 + Math.floor(z / 12) + 1000) : null;
  if (f > 6 && !boulders) return f;
  // (gullies: noise stretched up the cliff; then rough rock at three scales;
  // at most 5.7 m: only the field near the surface needs it)
  if (f > -6 && f < 6) f += 2.4 * noise3(x / 6.5, y / 26, z / 6.5) + 2.0 * noise3(x / 11, y / 8, z / 11) + 0.9 * noise3(x / 4.2, y / 4.2, z / 4.2) + 0.35 * noise3(x / 1.7, y / 1.7, z / 1.7);
  // boulders fallen at the cliff's foot
  if (boulders) for (const b of boulders) f = Math.min(f, Math.hypot(x - b.x, (y - b.y) * 1.25, z - b.z) - b.r + 0.6 * noise3(x / 2.1, y / 2.1, z / 2.1));
  // the portal: a flat face cut back into the cliff round the cave's mouth
  // (a niche 26 m wide and 19 m high), the columns standing free in it
  {
    const P = PORTAL, nx = (PORTAL.x - 4) - x, hz = 13 - Math.abs(z - P.z), hy = P.lintel + 4.5 - y;
    if (nx < 0 && hz > 0 && hy > 0) f = Math.max(f, Math.min(-nx, hz, hy));
  }
  // the cave
  if (f < 3 && x > CAVE_BOX.x0 && x < CAVE_BOX.x1 && z > CAVE_BOX.z0 && z < CAVE_BOX.z1 && y > -46) {
    const { d, s } = polylineDist3(x, y, z, CAVE_LINE);
    const r0 = caveRadius(s);
    if (d < r0 + 4) {
      // the passage swells and narrows (a slow wave along it), its walls rough
      const r = r0 + 1.0 * noise3(x / 15, y / 15, z / 15) + (0.6 + 0.9 * Math.exp(-(((s - sAt("portal")) / 14) ** 2))) * noise3(x / 5, y / 5, z / 5);
      let cut = r - d;
      // silt has settled into a flat floor three quarters of the way down (not in the shaft)
      if (s < sAt("shaft") - 6) cut = Math.min(cut, y - (lineY(s) - SILT * (r0 - 1.6)) + 0.15 * noise3(x / 2, 0, z / 2));
      f = Math.max(f, cut);
    }
    // stalactites: cones hanging from the chamber's roof
    if (d < 16) for (const st of SPELEOTHEMS) {
      const rr = Math.hypot(x - st.x, z - st.z);
      if (rr > 3) continue;
      const roof = CH.y + caveRadius(sAt("chamber")), yTip = roof - st.len, yTop = roof + 3;   // tip st.len below the roof
      const t = (y - yTip) / (yTop - yTip);
      if (t < 0 || t > 1) continue;
      f = Math.min(f, rr - st.r * Math.sqrt(t));
    }
    if (d < 16) for (const st of STALAGMITES) {
      const rr = Math.hypot(x - st.x, z - st.z);
      if (rr > 3) continue;
      const base = CH.y - SILT * (caveRadius(sAt("chamber")) - 1.6), t = (st.top - y) / (st.top - (base - 3));
      if (t < 0 || t > 1) continue;
      f = Math.min(f, rr - st.r * Math.sqrt(t));
    }
  }
  return f;
}
export const ROCK = { x0: -228, y0: -46, z0: -424, nx: 186, ny: 42, nz: 190, cell: 1, field: rockField };

// ---------------------------------------------------------------- solids
// (every one a box: x, z centre; w along x, d along z, turned by rot;
// solid from y0 (none: down into the ground) up to h)
const L = [];
const box = (kind, x, z, w, d, h, { y0, rot } = {}) => {
  const b = { kind, x, z, w, d, h, clearance: 0 };
  if (y0 !== undefined) b.y0 = y0;
  if (rot) b.rot = rot;
  L.push(b);
  return b;
};
// a disc of radius r covered by n boxes (their union holds the disc;
// they reach at most r (sqrt(1 + sin^2(90/n deg)) - 1) beyond it)
export function discBoxes(kind, x, z, r, h, opts = {}, n = 5) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a0 = (i * Math.PI) / (2 * n), a1 = ((i + 1) * Math.PI) / (2 * n);
    out.push(box(kind, x, z, 2 * r * Math.cos(a0), 2 * r * Math.sin(a1), h, opts));
  }
  return out;
}
// a hemisphere (dome) of radius r from y = yb, in 2 m bands
function domeBoxes(kind, x, z, r, yb, band = 2) {
  for (let y = yb; y < yb + r - 1e-6; y += band) {
    const rr = Math.sqrt(Math.max(0, r * r - (y - yb) ** 2));
    discBoxes(kind, x, z, rr, Math.min(yb + r, y + band), { y0: y }, 4);
  }
}
// rows covering a convex polygon (pts in a local frame), `cell` metres
// deep: [{ z0, z1, x0, x1 }]; each row is exactly the polygon's extent
// over its depth (clip the polygon to the band, take min / max x)
export function convexRows(pts, cell) {
  const zs = pts.map((p) => p.z), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const rows = [];
  for (let a = z0; a < z1 - 1e-9; a += cell) {
    const b = Math.min(z1, a + cell);
    let x0 = Infinity, x1 = -Infinity;
    const take = (x) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); };
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      if (p.z >= a && p.z <= b) take(p.x);
      for (const zc of [a, b]) if ((p.z - zc) * (q.z - zc) < 0) take(p.x + ((q.x - p.x) * (zc - p.z)) / (q.z - p.z));
    }
    if (x1 > x0) rows.push({ z0: a, z1: b, x0, x1 });
  }
  return rows;
}
// local frame -> world: a point (u, v) of a frame at (cx, cz) turned by rot
const toWorld = (cx, cz, rot, u, v) => ({ x: cx + u * Math.cos(rot) + v * Math.sin(rot), z: cz - u * Math.sin(rot) + v * Math.cos(rot) });

let RNG = 20260;
const rnd = () => { RNG = (RNG * 16807) % 2147483647; return RNG / 2147483647; };

// ---- the Palm: villas on the fronds, apartments on the trunk, a monorail
export const VILLAS = [];
for (const f of FRONDS) {
  for (let t = 46; t < f.L - 12; t += 17) for (const side of [-1, 1]) {
    if (rnd() < 0.08) continue;                                     // an empty plot (garden)
    const off = side * 9.5, w = 12 + rnd() * 2, d = 8.5, h = 6.2 + rnd() * 2.6;
    const x = f.root.x + f.dir.x * t - f.dir.z * off * 1, z = f.root.z + f.dir.z * t + f.dir.x * off;
    VILLAS.push(box("villa", x, z, w, d, LAND_Y + h, { rot: f.rot }));
  }
}
// apartment blocks along the trunk (a boulevard and the monorail between)
for (let z = 120; z < 660; z += 54) for (const s of [-1, 1]) box("block", s * 20, z, 15, 40, LAND_Y + 24 + ((z * 7) % 11));
export const MONORAIL = { x: 0, z0: 90, z1: 690, y0: LAND_Y + 7.5, top: LAND_Y + 9.3 };
for (let z = MONORAIL.z0; z < MONORAIL.z1 - 1e-6; z += 60) box("monorail", 0, z + 30, 2.6, 60, MONORAIL.top, { y0: MONORAIL.y0 });
for (let z = MONORAIL.z0 + 30; z < MONORAIL.z1; z += 60) box("monorail", 0, z, 1.6, 1.6, MONORAIL.y0);   // its piers

// ---- the crescent: hotels along it, a big resort at its apex
export const CRESCENT_HOTELS = [];
for (let deg = 203; deg <= 337; deg += 8.4) {
  const a = (deg * Math.PI) / 180;
  if (Math.abs(deg - 270) < 12) continue;                            // the apex resort
  const x = CRESCENT.x + CRESCENT.R * Math.cos(a), z = CRESCENT.z + CRESCENT.R * Math.sin(a);
  const rot = Math.atan2(-Math.cos(a), -Math.sin(a));                // width along the arc
  const h = LAND_Y + 16 + rnd() * 14;
  if (deg > 280 && deg < 290) continue;                              // the take-off pad's beach
  CRESCENT_HOTELS.push(box("crescent-hotel", x, z, 46, 16, h, { rot }));
}
export const RESORT = { x: 0, z: CRESCENT.z - CRESCENT.R };
box("resort", RESORT.x, RESORT.z, 90, 22, LAND_Y + 14);
for (const s of [-1, 1]) box("resort", RESORT.x + s * 26, RESORT.z, 18, 18, LAND_Y + 62);
box("resort", RESORT.x, RESORT.z, 34, 8, LAND_Y + 58, { y0: LAND_Y + 50 });   // the sky bridge between the towers

// ---- the dive yacht, anchored over the ruins by the cave's mount (hull
// draws 3 m; the helideck at its stern, 60 m from the blue hole)
export const YACHT = { x: -58, z: -392, len: 64, beam: 12, deck: 4, heli: { x: -24, top: 7.2, w: 14, d: 11 } };
box("yacht", YACHT.x, YACHT.z, YACHT.len - 8, YACHT.beam, YACHT.deck, { y0: -3 });
box("yacht", YACHT.x + YACHT.len / 2 - 6, YACHT.z, 8, YACHT.beam * 0.6, YACHT.deck + 0.6, { y0: -3 });     // the bow
box("yacht", YACHT.x - 1, YACHT.z, 30, 10, 7.6, { y0: YACHT.deck - 0.1 });
box("yacht", YACHT.x + 2, YACHT.z, 20, 8.6, 10.6, { y0: 7.5 });
box("yacht", YACHT.x + 4, YACHT.z, 5, 6, 14, { y0: 10.5 });
box("yacht-deck", YACHT.x + YACHT.heli.x, YACHT.z, YACHT.heli.w, YACHT.heli.d, YACHT.heli.top, { y0: YACHT.deck - 0.1 });

// ---- the sail hotel: two wings in a V from a mast at the back, a sail
// of fabric between their fronts; its plan shrinks with height. Solids:
// the plan in 15 m bands up to 135 m, then 30 m bands (above the
// ceiling), each band in 2 m rows along the building's own axis.
const toPalm = Math.atan2(40 - SAIL.z, 0 - SAIL.x);                 // the sail faces the Palm
export const SAIL_ROT = -toPalm;                                      // local +u points at the Palm
export const sailLength = (y) => (y < 0 || y > 320 ? 0 : 62 * (1 - ((y - 60) / 260) ** 2));
// The plan at height y, in the sail's own frame (u toward the Palm, v
// across): the body (mast and the two wings, a triangle) and the front
// (the sail's bulge between the wing tips). Both convex.
export function sailPlan(y) {
  const l = sailLength(y), half = 0.5236, back = -22;                // wings 30 degrees either side of the axis
  if (l <= 0) return null;
  const tipU = back + l * Math.cos(half), tipV = l * Math.sin(half) + 3, bulge = 0.15 * l + 1.5;
  const body = [{ x: back - 5, z: -3 }, { x: back - 5, z: 3 }, { x: tipU, z: tipV }, { x: tipU, z: -tipV }];
  const front = [{ x: tipU, z: -tipV }];
  for (let i = 1; i < 8; i++) { const t = i / 8; front.push({ x: tipU + bulge * Math.sin(Math.PI * t), z: -tipV + 2 * tipV * t }); }
  front.push({ x: tipU, z: tipV });
  return { body, front, tipU, tipV, bulge, back };
}
for (const [a, b, step] of [[0, 135, 15], [135, 345, 30]]) for (let y = a; y < b - 1e-6; y += step) {
  // the band's widest plan (the sail is widest at 60 m)
  const ys = [y, Math.min(b, y + step), Math.min(Math.max(60, y), y + step)];
  const plan = sailPlan(ys.reduce((m, v) => (sailLength(v) > sailLength(m) ? v : m)));
  if (!plan) continue;
  const top = LAND_Y + Math.min(b, y + step), y0 = y === 0 ? undefined : LAND_Y + y;
  const put = (u0, u1, v0, v1) => { const c = toWorld(SAIL.x, SAIL.z, SAIL_ROT, (u0 + u1) / 2, (v0 + v1) / 2); box("sail", c.x, c.z, u1 - u0, v1 - v0, top, { y0, rot: SAIL_ROT }); };
  // the body in 3 m bands across its axis (its sides run at 30 degrees to
  // it: a band reaches at most 1.7 m past them), the front in 3 m bands
  // along it (the bulge's slope is shallow that way)
  const T = (pts) => pts.map((p) => ({ x: p.z, z: p.x }));
  for (const r of convexRows(T(plan.body), 3)) put(r.z0, r.z1, r.x0, r.x1);
  for (const r of convexRows(plan.front, 3)) put(r.x0, r.x1, r.z0, r.z1);
}
{ const m = toWorld(SAIL.x, SAIL.z, SAIL_ROT, -24, 0); box("sail", m.x, m.z, 6, 6, LAND_Y + SAIL.spire, { y0: LAND_Y + 300, rot: SAIL_ROT }); }
// the helipad cantilevered out of one wing (212 m) and the restaurant
// pod out of the other (200 m): far above the 120 m ceiling
export const SAIL_HELIPAD = { u: -6, v: -(sailLength(212) * 0.5 + 3 + 12), y: 212, r: 12.5 };
export const SAIL_POD = { u: 2, v: sailLength(200) * 0.5 + 3 + 9, y0: 195, y1: 205, len: 22, wide: 12 };
{
  const H = SAIL_HELIPAD, c = toWorld(SAIL.x, SAIL.z, SAIL_ROT, H.u, H.v);
  box("sail", c.x, c.z, 2 * H.r + 1, 2 * H.r + 1 + 2, LAND_Y + H.y + 0.6, { y0: LAND_Y + H.y - 3, rot: SAIL_ROT });
  const P = SAIL_POD, q = toWorld(SAIL.x, SAIL.z, SAIL_ROT, P.u, P.v);
  box("sail", q.x, q.z, P.len + 1, P.wide + 6, LAND_Y + P.y1 + 0.5, { y0: LAND_Y + P.y0 - 0.5, rot: SAIL_ROT });
}
// its bridge to the coast: a deck on piers, 5 m over the water
export const SAIL_BRIDGE = { x: SAIL.x, z0: SAIL.z + SAIL.island - 6, z1: COAST_Z + 8, w: 9, y0: 4.2, top: 5.4 };
for (let z = SAIL_BRIDGE.z0; z < SAIL_BRIDGE.z1 - 1e-6; z += 40) {
  const e = Math.min(SAIL_BRIDGE.z1, z + 40);
  box("sail-bridge", SAIL_BRIDGE.x, (z + e) / 2, SAIL_BRIDGE.w, e - z, SAIL_BRIDGE.top, { y0: SAIL_BRIDGE.y0 });
  box("sail-bridge", SAIL_BRIDGE.x, z + 20, 3, 3, SAIL_BRIDGE.y0);
}

// ---- the mainland: beachfront hotels, the marina's towers (west of the
// trunk), the downtown cluster round the supertall (far east-south-east)
for (let x = -1180; x < 1400; x += 64) {
  if (Math.abs(x) < 70 || Math.abs(x - SAIL.x) < 40) continue;   // the trunk's root and the bridge's landing
  if (rnd() < 0.2) continue;
  box("block", x + rnd() * 10, COAST_Z + 62 + rnd() * 20, 34 + rnd() * 16, 26 + rnd() * 10, LAND_Y + 18 + rnd() * 40);
}
export const MARINA = [];
for (let i = 0; i < 16; i++) {
  const x = -1080 + (i % 8) * 80 + rnd() * 20, z = COAST_Z + 120 + Math.floor(i / 8) * 90 + rnd() * 20;
  const h = 150 + rnd() * 150, r = 15 + rnd() * 5, twist = i % 5 === 2;
  MARINA.push({ x, z, h, r, twist });
  // round or twisting towers (a square plan turning, its corners on the
  // circle): their solid is the disc round the plan
  discBoxes("marina", x, z, r, LAND_Y + h);
}
export const DOWNTOWN = [];
for (let i = 0; i < 26; i++) {
  const a = rnd() * Math.PI * 2, rr = 180 + rnd() * 380;
  let z = BURJ.z + Math.sin(a) * rr * 0.7;
  if (z < COAST_Z + 90) z = 2 * BURJ.z - z;                          // on the mainland
  const x = BURJ.x + Math.cos(a) * rr, w = 28 + rnd() * 24, h = 120 + rnd() * 240;
  DOWNTOWN.push({ x, z, w, d: w * (0.7 + rnd() * 0.5), h });
  box("downtown", x, z, w, DOWNTOWN[i].d, LAND_Y + h);
}
// the supertall: a Y-shaped plan (three wings round a hexagonal core)
// stepping back in a spiral as it rises. Solids: its first tier (to 160 m,
// far above the 120 m ceiling) wing by wing; the core above.
export const BURJ_WINGS = [Math.PI / 2, Math.PI / 2 + (2 * Math.PI) / 3, Math.PI / 2 + (4 * Math.PI) / 3];
export const BURJ_PLAN = { reach: 115, half: 24, core: 32 };
for (const a of BURJ_WINGS) {
  const L0 = BURJ_PLAN.reach - BURJ_PLAN.half;                      // the straight part of the wing
  const c = { x: BURJ.x + Math.cos(a) * L0 / 2, z: BURJ.z - Math.sin(a) * L0 / 2 };
  box("burj", c.x, c.z, L0, 2 * BURJ_PLAN.half, LAND_Y + 190, { rot: a });
  const tip = { x: BURJ.x + Math.cos(a) * L0, z: BURJ.z - Math.sin(a) * L0 };
  discBoxes("burj", tip.x, tip.z, BURJ_PLAN.half, LAND_Y + 190, { rot: a }, 3);
}
discBoxes("burj", BURJ.x, BURJ.z, BURJ_PLAN.core, LAND_Y + BURJ.body);
discBoxes("burj", BURJ.x, BURJ.z, BURJ_PLAN.core * 0.45 + 0.5, LAND_Y + BURJ.h, { y0: LAND_Y + BURJ.body - 1 }, 3);   // the spire

// ---- Atlantis
const FLOOR = TRENCH_FLOOR;
// the temple of the sea god: a stepped base, a ring of columns, its
// beams (part fallen), its gables, the walls of its inner room, the god
// (the temple is drawn in its own frame, laid out round z = -470: tz() moves it to TEMPLE.z)
export const tz = (z) => z + TEMPLE.z + 470;
export const TEMPLE_COLUMNS = [];
{
  const T = TEMPLE;
  box("temple", T.x, T.z, 72, 44, FLOOR + 1);
  box("temple", T.x, T.z, 68, 40, FLOOR + 2);
  box("temple", T.x, T.z, 64, 36, T.stylobate);
  const xs = Array.from({ length: 12 }, (_, i) => 11 + (58 * i) / 11), zs = [-485, -479, -473, -467, -461, -455];
  const broken = new Map([["4,-455", -28], ["5,-455", -31.5], ["6,-455", -26.5], ["11,-485", -30]]);
  xs.forEach((x, i) => { for (const z of [-485, -455]) TEMPLE_COLUMNS.push({ x, z: tz(z), top: broken.get(`${i},${z}`) ?? T.colTop }); });
  for (const z of zs.slice(1, 5)) for (const x of [11, 69]) TEMPLE_COLUMNS.push({ x, z: tz(z), top: T.colTop });
  for (const z of [-474, -466]) TEMPLE_COLUMNS.push({ x: 64.5, z: tz(z), top: T.colTop, r: 0.95 });   // the porch
  for (const c of TEMPLE_COLUMNS) box("temple-col", c.x, c.z, 2 * (c.r ?? 1.1) + 0.1, 2 * (c.r ?? 1.1) + 0.1, c.top);
  // the beams over the columns (the north side's middle has fallen)
  const ent = { y0: T.colTop, h: T.entTop };
  box("temple", 40, tz(-485), 61.5, 3.2, ent.h, { y0: ent.y0 });
  box("temple", 19.6, tz(-455), 20.7, 3.2, ent.h, { y0: ent.y0 });
  box("temple", 58.5, tz(-455), 24.5, 3.2, ent.h, { y0: ent.y0 });
  for (const x of [11, 69]) box("temple", x, tz(-470), 3.2, 33.2, ent.h, { y0: ent.y0 });
  // the gables: the east one whole, the west one broken
  // (steps that hold a gable 33 m wide and 5.3 m high: its half width at
  // a step's foot, 16.5 (1 - rise / 5.3), is inside the step)
  for (const [w, d, top] of [[3.2, 33, -16.8], [3.2, 23, -15], [3.2, 11.5, -13.2]]) box("temple", 69, tz(-470), w, d, top, { y0: T.entTop });
  box("temple", 11, tz(-470), 3.2, 33, -16.8, { y0: T.entTop });
  // the inner room's walls (an east door; part of the north wall down)
  box("temple", 41, tz(-477.3), 38, 1.4, -27);
  box("temple", 28.5, tz(-462.7), 13, 1.4, -27); box("temple", 41.5, tz(-462.7), 13, 1.4, -33); box("temple", 54, tz(-462.7), 12, 1.4, -27);
  box("temple", 22.7, tz(-470), 1.4, 16, -27);
  box("temple", 59.3, tz(-475.75), 1.4, 4.5, -27); box("temple", 59.3, tz(-464.25), 1.4, 4.5, -27);
}
// the god: on a plinth, facing the door, a trident raised in his right hand
export const POSEIDON = { x: 31, z: tz(-470), plinth: -34.5, top: -21.5, trident: { x: 31.4, z: tz(-467.8), top: -15.2 } };
box("poseidon", POSEIDON.x, POSEIDON.z, 5.2, 5.2, POSEIDON.plinth);
box("poseidon", POSEIDON.x, POSEIDON.z, 3.4, 4.2, POSEIDON.top);
box("poseidon", POSEIDON.trident.x, POSEIDON.trident.z, 0.8, 0.8, POSEIDON.trident.top, { y0: -33 });
box("poseidon", POSEIDON.trident.x, POSEIDON.trident.z, 0.8, 3.0, POSEIDON.trident.top, { y0: -17.4 });
// the processional way: paving, two rows of columns (some broken, some
// fallen across the paving's edge), statues on plinths behind them
export const AVENUE_COLUMNS = [], FALLEN_COLUMNS = [], STATUES = [];
box("avenue", (AVENUE.x0 + AVENUE.x1) / 2 + 5, AVENUE.z, AVENUE.x1 - AVENUE.x0 + 10, 30, FLOOR + 0.35);
for (let x = AVENUE.x0 + 6; x <= AVENUE.x1 - 9; x += AVENUE.step) for (const s of [-1, 1]) {
  const z = AVENUE.z + s * AVENUE.colZ, r = rnd();
  if (r < 0.14) {
    // fallen outward: drums in a line across the ground
    FALLEN_COLUMNS.push({ x, z: z + s * 7, along: "z", len: 12, r: 0.85 });
    box("avenue-col", x, z, 2.4, 2.4, FLOOR + 2.4);                      // the stump
    box("avenue-col", x, z + s * 8, 1.9, 12.4, FLOOR + 1.75);            // the shaft on the ground
  } else {
    const top = r < 0.3 ? FLOOR + 5 + rnd() * 5 : FLOOR + 13;
    AVENUE_COLUMNS.push({ x, z, top });
    box("avenue-col", x, z, 1.9, 1.9, top);
    box("avenue-col", x, z, 2.6, 2.6, FLOOR + 1.2);                     // the base
  }
}
for (const x of [AVENUE.x0 + 13, AVENUE.x0 + 41]) for (const s of [-1, 1]) {
  const z = AVENUE.z + s * 19.5, fallen = x === AVENUE.x0 + 41 && s === -1;
  STATUES.push({ x, z, fallen, face: -s });
  box("statue", x, z, 2.6, 2.6, FLOOR + 2.2);
  if (fallen) box("statue", x + 5.2, z + 1.5, 8, 2.2, FLOOR + 1.6);
  else box("statue", x, z, 1.8, 1.4, FLOOR + 2.2 + 7.6);
}
// the gateway: two great piers, a lintel and a gable
{
  const G = GATEWAY, half = G.open / 2;
  // (the piers with the half columns on their faces: 1.4 m deeper than the lintel)
  for (const s of [-1, 1]) box("gateway", G.x, G.z + s * (half + 4), G.w + 1.4, 8, G.top);
  box("gateway", G.x, G.z, G.w, G.open + 16, G.lintel, { y0: G.top });
  box("gateway", G.x, G.z, G.w, 28, -15.5, { y0: G.lintel });
  box("gateway", G.x, G.z, G.w, 15, -13, { y0: -15.5 });
}
// the rotunda: a drum and a dome on it, a lantern on top
discBoxes("rotunda", ROTUNDA.x, ROTUNDA.z, ROTUNDA.r + 0.4, ROTUNDA.drumTop);
domeBoxes("rotunda", ROTUNDA.x, ROTUNDA.z, ROTUNDA.r, ROTUNDA.drumTop);
discBoxes("rotunda", ROTUNDA.x, ROTUNDA.z, 2.6, ROTUNDA.drumTop + ROTUNDA.r + 3.2, { y0: ROTUNDA.drumTop + ROTUNDA.r - 1 }, 3);
// the tholos: a round porch of ten columns under a conical roof
discBoxes("tholos", THOLOS.x, THOLOS.z, THOLOS.r + 1.6, FLOOR + 1.0);
for (let i = 0; i < THOLOS.n; i++) {
  const a = (i / THOLOS.n) * Math.PI * 2;
  box("tholos", THOLOS.x + Math.cos(a) * THOLOS.colR, THOLOS.z + Math.sin(a) * THOLOS.colR, 1.3, 1.3, THOLOS.colTop);
}
discBoxes("tholos", THOLOS.x, THOLOS.z, THOLOS.r + 0.5, THOLOS.colTop + 1.3, { y0: THOLOS.colTop }, 4);
for (const [k, y] of [[0.85, 1.3], [0.6, 2.6], [0.32, 3.9]]) discBoxes("tholos", THOLOS.x, THOLOS.z, (THOLOS.r + 0.5) * k, THOLOS.colTop + y + 1.3, { y0: THOLOS.colTop + y }, 4);
// a small domed shrine on a square base
box("shrine", DOME.x, DOME.z, 2 * DOME.half, 2 * DOME.half, DOME.baseTop);
domeBoxes("shrine", DOME.x, DOME.z, DOME.r, DOME.baseTop);
// a colossal head lying on its side, and a toppled statue
box("colossus", COLOSSUS.x, COLOSSUS.z, COLOSSUS.size + 1, COLOSSUS.size, FLOOR + COLOSSUS.size);
// (legs, body, head: a 40 m figure on its back, its feet to the west)
box("fallen", FALLEN.x0 + 3, FALLEN.z, 10, 7.2, FLOOR + 4.0);
box("fallen", FALLEN.x0 + 18, FALLEN.z, 22, 9.0, FLOOR + 5.0);
box("fallen", FALLEN.x0 + 33.5, FALLEN.z, 9, 7.2, FLOOR + 5.5);
// the cave's portal: two columns carved at its mouth and a lintel
for (const s of [-1, 1]) box("portal", PORTAL.x, PORTAL.z + s * (PORTAL.gap / 2 + 1.1), 2.3, 2.3, PORTAL.top);
box("portal", PORTAL.x, PORTAL.z, 3.4, PORTAL.gap + 6, PORTAL.lintel, { y0: PORTAL.top });
// a stoa (a long colonnaded hall) behind the temple: two rows of
// columns, its roof still on the western half (raised: you fly under it)
export const STOA = { x0: 0, x1: 48, zs: [-346, -336], step: 6, r: 0.75, top: FLOOR + 9, roof: { x0: -3, x1: 28, y0: FLOOR + 9, h: FLOOR + 10.6 } };
export const STOA_COLUMNS = [];
for (let x = STOA.x0; x <= STOA.x1 + 1e-6; x += STOA.step) for (const z of STOA.zs) {
  const k = Math.round((x - STOA.x0) / STOA.step), broken = x > STOA.x0 + 30 && (k + (z > (STOA.zs[0] + STOA.zs[1]) / 2 ? 1 : 0)) % 3 === 0;
  const top = broken ? FLOOR + 3 + ((k * 7) % 4) : STOA.top;
  STOA_COLUMNS.push({ x, z, top, broken });
  box("stoa", x, z, 2 * STOA.r + 0.1, 2 * STOA.r + 0.1, top);
}
box("stoa", (STOA.x0 + STOA.x1) / 2, (STOA.zs[0] + STOA.zs[1]) / 2, STOA.x1 - STOA.x0 + 6, 18, FLOOR + 0.6);             // its stepped floor
box("stoa", (STOA.roof.x0 + STOA.roof.x1) / 2, (STOA.zs[0] + STOA.zs[1]) / 2, STOA.roof.x1 - STOA.roof.x0, 14.5, STOA.roof.h, { y0: STOA.roof.y0 });

// Poseidon's trident: thrust into the seabed in the open square before
// the cave, half its shaft buried, its head as wide as the temple is deep.
// The second quiz gate's rings hang between its prongs (the middle ring
// and the north one each between two prongs, 8 m from both), and its three
// gilded points break the surface 300 m off the Palm, so it shows from the
// pad. Every part is a box: the shaft, the crescent (in 2 m slices along
// its curve), the three prongs, their blades and barbs.
//   head: the crescent's lowest point (its middle); bow: how much higher
//   its ends are; spread: from the middle prong to a side prong
export const TRIDENT = {
  x: -4, z: -313, spread: 16, shaftR: 1.6, base: -41.5, head: -26, bow: 5, tube: 1.25,
  tineR: 1.15, mid: { top: 6, blade: 9, half: 3.0 }, side: { top: 1.8, blade: 7.5, half: 2.4 },
  barb: 1.3, blade: 0.45,        // m: a barb's reach past the blade; the blades' half thickness
};
// the crescent's centreline height at dz from the middle
export const tridentArc = (dz) => TRIDENT.head + TRIDENT.bow * (dz / TRIDENT.spread) ** 2;
{
  const Tr = TRIDENT, X = Tr.x;
  // the shaft (to the knop under the crescent; its bands and knop are 0.35 m proud)
  box("trident", X, Tr.z, 2 * Tr.shaftR + 0.8, 2 * Tr.shaftR + 0.8, Tr.head + 0.2);
  // the crescent: slices 2 m long, each holding the tube over z +- its radius
  for (let z0 = -Tr.spread - 1; z0 < Tr.spread + 1 - 1e-6; z0 += 2) {
    const a = z0 - Tr.tube, b = z0 + 2 + Tr.tube;
    const lo = (a <= 0 && b >= 0 ? Tr.head : Math.min(tridentArc(a), tridentArc(b))) - Tr.tube - 0.05;
    const hi = Math.max(tridentArc(Math.max(-Tr.spread, a)), tridentArc(Math.min(Tr.spread, b))) + Tr.tube + 0.05;
    box("trident", X, Tr.z + z0 + 1, 2 * Tr.tube + 0.1, 2, hi, { y0: lo });
  }
  // the prongs: round shafts, then a flat leaf blade with two barbs at its foot
  for (const [dz, P] of [[0, Tr.mid], [-Tr.spread, Tr.side], [Tr.spread, Tr.side]]) {
    const z = Tr.z + dz, foot = tridentArc(dz);
    box("trident", X, z, 2 * Tr.tineR + 0.1, 2 * Tr.tineR + 0.1, P.top + 0.3, { y0: foot - 0.5 });
    box("trident", X, z, 2 * Tr.blade + 0.1, 2 * (P.half + Tr.barb) + 0.1, P.top + P.blade + 0.05, { y0: P.top - 1.6 });
  }
}
// a giant clam on the square (5 m across, its lid open), a glowing pearl in it
export const CLAM = { x: -22, z: -304, w: 5.4, d: 3.8, h: 3.4, rot: 0.35 };
// (deep enough for the lid's back, which swings out behind the hinge as it opens)
box("clam", CLAM.x, CLAM.z, CLAM.w + 0.2, CLAM.d + 1.0, floorHeight(CLAM.x, CLAM.z) + CLAM.h + 0.6, { rot: CLAM.rot });
// A Greek trireme (36 m: oars in three banks, a bronze ram at the bow, the
// stern curling up into its fan) lies on the trench's south slope just
// under the dive, heeled over to the north. Its hull, in its own frame (u
// toward the bow, v to port, y up from the keel), as the drawing builds it:
export const WRECK = { x: 46, z: -276, rot: 0.1, len: 34, beam: 5.6, depth: 3.0, heel: 0.42, sink: 1.1 };
// the hull's half beam and gunwale height at u (sheer: higher at the ends)
export const wreckSection = (u) => {
  const t = Math.min(1, Math.abs(u) / (WRECK.len / 2));
  return { half: (WRECK.beam / 2) * Math.sqrt(Math.max(0, 1 - t ** (u > 0 ? 2.4 : 3.2))) + 0.05, top: WRECK.depth + 0.9 * t ** 5 };
};
// the hull's local frame: y up from the keel (heeled about the keel line), to the world
export function wreckToWorld(u, v, y) {
  const W = WRECK, c = Math.cos(W.heel), s = Math.sin(W.heel);
  const vv = v * c - y * s, yy = v * s + y * c;            // heeled toward -v (starboard, south: its deck faces the ruins)
  const p = toWorld(W.x, W.z, W.rot, u, -vv);               // (v to port: -z before the turn)
  return { x: p.x, y: W.baseY + yy, z: p.z };
}
{
  const W = WRECK;
  W.baseY = floorHeight(W.x, W.z) - W.sink;
  // boxes along the hull: each holds the heeled sections over its length
  // (and the bow post, the ram and the stern's fan at the ends)
  const parts = [];
  for (let u0 = -W.len / 2 - 1.2; u0 < W.len / 2 + 2.8; u0 += 3) parts.push([u0, Math.min(W.len / 2 + 2.8, u0 + 3)]);
  for (const [u0, u1] of parts) {
    let v0 = Infinity, v1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k <= 12; k++) {
      const u = u0 + ((u1 - u0) * k) / 12, sec = wreckSection(Math.max(-W.len / 2, Math.min(W.len / 2, u)));
      // the section's corners, and the ornaments: the fan (stern), the post and the ram (bow)
      // (and the oar stubs: 0.45 m out of the ports, 0.3-1.8 m under the rail)
      const pts = [[sec.half, 0], [-sec.half, 0], [sec.half, sec.top + 0.25], [-sec.half, sec.top + 0.25], [sec.half + 0.45, sec.top - 0.3], [-sec.half - 0.45, sec.top - 0.3], [sec.half + 0.45, sec.top - 1.8], [-sec.half - 0.45, sec.top - 1.8]];
      if (u < -W.len / 2 + 2.5) pts.push([0.4, sec.top + 4.6], [-0.4, sec.top + 4.6]);
      if (u > W.len / 2 - 2.5) pts.push([0.4, sec.top + 1.8], [-0.4, sec.top + 1.8], [0.6, 0.9], [-0.6, 0.9]);
      for (const [v, y] of pts) {
        const c = Math.cos(W.heel), s = Math.sin(W.heel);
        const vv = v * c - y * s, yy = v * s + y * c;
        v0 = Math.min(v0, vv); v1 = Math.max(v1, vv); y1 = Math.max(y1, yy);
      }
    }
    const cu = (u0 + u1) / 2, cv = -(v0 + v1) / 2, p = toWorld(W.x, W.z, W.rot, cu, cv);
    box("wreck", p.x, p.z, u1 - u0, v1 - v0 + 0.2, W.baseY + y1 + 0.1, { rot: W.rot });
  }
}

// ruined houses: low broken walls in blocks round the monuments
export const HOUSES = [];
{
  const keepOut = [
    { x: TEMPLE.x, z: TEMPLE.z, hx: 46, hz: 34 }, { x: (AVENUE.x0 + AVENUE.x1) / 2 + 5, z: AVENUE.z, hx: 40, hz: 30 }, { x: GATEWAY.x, z: GATEWAY.z, hx: 24, hz: 30 },
    { x: ROTUNDA.x, z: ROTUNDA.z, hx: 24, hz: 24 }, { x: THOLOS.x, z: THOLOS.z, hx: 14, hz: 14 }, { x: DOME.x, z: DOME.z, hx: 12, hz: 12 },
    { x: COLOSSUS.x, z: COLOSSUS.z, hx: 10, hz: 10 }, { x: (FALLEN.x0 + FALLEN.x1) / 2, z: FALLEN.z, hx: 24, hz: 8 },
    { x: (PORTAL.x + TEMPLE.x0) / 2, z: PORTAL.z, hx: (TEMPLE.x0 - PORTAL.x) / 2 + 6, hz: 26 },                                      // the way to the cave
    { x: (STOA.x0 + STOA.x1) / 2, z: (STOA.zs[0] + STOA.zs[1]) / 2, hx: 30, hz: 12 },                                             // the stoa
    { x: YACHT.x, z: YACHT.z, hx: 1, hz: 1 },
  ];
  for (let gx = -50; gx <= 220; gx += 21) for (let gz = -440; gz <= -270; gz += 19) {
    const w = 12 + rnd() * 6, d = 10 + rnd() * 5, x = gx + rnd() * 4, z = gz + rnd() * 3;
    if (keepOut.some((k) => Math.abs(x - k.x) < k.hx + w / 2 && Math.abs(z - k.z) < k.hz + d / 2)) continue;
    if (trenchSD(x, z) > -14 || mountR(x, z) < 1.25 || rnd() < 0.14) continue;
    const walls = [];
    const wall = (cx, cz, ww, dd) => { const h = FLOOR + 1.5 + rnd() * 4.5; walls.push({ x: cx, z: cz, w: ww, d: dd, h }); box("house", cx, cz, ww, dd, h); };
    const t = 0.9, door = Math.floor(rnd() * 4);
    for (const [k, cx, cz, ww, dd] of [[0, x, z - d / 2, w, t], [1, x, z + d / 2, w, t], [2, x - w / 2, z, t, d], [3, x + w / 2, z, t, d]]) {
      if (k === door) {
        // a doorway 3 m wide in this wall
        if (ww > dd) { wall(cx - (ww + 3) / 4, cz, (ww - 3) / 2, dd); wall(cx + (ww + 3) / 4, cz, (ww - 3) / 2, dd); }
        else { wall(cx, cz - (dd + 3) / 4, ww, (dd - 3) / 2); wall(cx, cz + (dd + 3) / 4, ww, (dd - 3) / 2); }
      } else if (rnd() < 0.85) wall(cx, cz, ww, dd);
    }
    HOUSES.push({ x, z, w, d, walls });
  }
}

export const DUBAI_LANDMARKS = L;

// ---------------------------------------------------------------- for the mission
// The take-off pad: on the crescent (the Palm's breakwater, land 2 m above
// the sea), east of the resort, its beach facing the open Gulf and
// drowned Atlantis 70 m offshore.
export const PAD = { x: 75, z: -196, y: LAND_Y, r: 12 };
// A start that faces the supertall (east-south-east) from the pad.
export const PAD_YAW_TO_BURJ = Math.atan2(-(BURJ.x - PAD.x), -(BURJ.z - PAD.z));
// Where to dive: 66 m off the pad, just past the trench's south wall, the
// temple 45 m ahead and 30 m down.
export const DIVE = { x: 62, z: -262, y: SEA_LEVEL };
DIVE.depth = Math.round(-floorHeight(DIVE.x, DIVE.z));
// Atlantis, in the order a diver meets it (y: a good height to pass at)
export const ATLANTIS = {
  gateway: { x: GATEWAY.x, y: -31, z: GATEWAY.z },
  avenue: { x: (AVENUE.x0 + AVENUE.x1) / 2, y: -31, z: AVENUE.z },
  colossus: { x: COLOSSUS.x, y: FLOOR + COLOSSUS.size, z: COLOSSUS.z },
  temple: { x: TEMPLE.x, y: -30, z: TEMPLE.z, door: { x: 60, y: -33, z: TEMPLE.z } },
  poseidon: { x: POSEIDON.x, y: POSEIDON.top, z: POSEIDON.z },
  rotunda: { x: ROTUNDA.x, y: ROTUNDA.drumTop + ROTUNDA.r, z: ROTUNDA.z },
  tholos: { x: THOLOS.x, y: THOLOS.colTop, z: THOLOS.z },
  shrine: { x: DOME.x, y: DOME.baseTop + DOME.r, z: DOME.z },
  fallen: { x: (FALLEN.x0 + FALLEN.x1) / 2, y: FLOOR + 4, z: FALLEN.z },
  portal: { x: PORTAL.x, y: -33, z: PORTAL.z },
};
export const CAVE = {
  line: CAVE_LINE.map(({ x, y, z, tag }) => ({ x, y, z, ...(tag ? { tag } : {}) })),
  length: CAVE_LENGTH,
  chamber: { x: CH.x, y: CH.y, z: CH.z, r: caveRadius(sAt("chamber")) },
  minClear: 6,                              // metres: the tunnel is at least this wide and tall everywhere
};
// Where the drone comes up: over the blue hole on the mount's top.
export const BREACH = { x: CAVE_LINE[CAVE_LINE.length - 1].x, y: SEA_LEVEL, z: CAVE_LINE[CAVE_LINE.length - 1].z };
// Both ways down: the open water off the crescent (to the temple and the
// avenue), or straight down the blue hole into the cave's shaft.
export const DIVES = [{ ...DIVE, name: "north of the crescent" }, { ...BREACH, depth: -MOUNT.top, name: "the blue hole" }];
// Landing: back on the pad (a hub finish: { ...PAD, roof: PAD.y, kind: "hub" }),
// or the yacht's helideck (a stop with landmark: "yacht-deck").
export const LANDING = { x: PAD.x, z: PAD.z, roof: PAD.y, kind: "hub" };

// The sea (sim/sea.js): the surface at 0, the ground, the rock.
export const DUBAI_SEA = {
  level: SEA_LEVEL,
  floor: { xs: FLOOR_XS, zs: FLOOR_ZS, height: floorHeight },
  rock: ROCK,
  // the ground's colour (render): sand, the Palm's gardens, silt, rock
  paint: (x, z, h) => paintGround(x, z, h),
};
function paintGround(x, z, h) {
  if (h > 0.4) {
    // land: a sand beach, then gardens and lawns on the Palm, pale paving
    // on the mainland
    const p = landPieces(x, z);
    const inner = Math.max(0, Math.min(1, (h - 0.6) / (LAND_Y - 0.6)));
    const sand = [0.93, 0.85, 0.68];
    let top = p.mainland < 0 && p.mainland <= Math.min(p.trunk, p.fronds) ? [0.86, 0.8, 0.68] : [0.5, 0.62, 0.34];
    if (p.crescent < 0) top = [0.62, 0.66, 0.42];
    const n = 0.06 * noise2(x / 6, z / 6);
    return sand.map((c, i) => c + (top[i] - c) * inner * inner + n);
  }
  // under water: bright sand in the shallows, darker with depth, grey
  // silt and dark stone on the trench floor
  const d = -h;
  const t = Math.min(1, d / 14), u = Math.max(0, Math.min(1, (d - 16) / 22));
  const shallow = [0.95, 0.89, 0.72], mid = [0.82, 0.76, 0.6], deep = [0.55, 0.54, 0.47];
  const n = 0.05 * noise2(x / 9, z / 9) + 0.04 * noise2(x / 2.7, z / 2.7);
  return shallow.map((c, i) => c + (mid[i] - c) * t + (deep[i] - mid[i]) * u + n);
}

// ---------------------------------------------------------------- the map
export const DUBAI = {
  id: "dubai",
  name: "Dubai",
  blurb: "Take off from the Palm, dive past the crescent and find drowned Atlantis on the floor of the Gulf.",
  // No street grid: the city is the Palm and its landmarks (a grid 5 km
  // apart and a 1 m town leave no generated lots and no roads).
  city: {
    seed: 2026, margin: 400, startClear: 30, townRadius: 1,
    grid: { avenue: { spacing: 5000, width: 10 }, street: { spacing: 5000, width: 10 } },
    near: [20, 30], far: [10, 20], tower: { chance: 0 }, parkChance: 0,
    landmarks: DUBAI_LANDMARKS,
  },
  sea: DUBAI_SEA,
  theme: {
    // a hot hazy afternoon: pale sky, sand-coloured haze, a high sun from
    // the west-south-west
    skyTop: 0x6d9bc7, skyLow: 0xecdcbf, sun: 0xfff0d6, sunIntensity: 2.9, sunDir: [-0.6, 0.6, 0.3],
    hemiSky: 0xf0e6d2, hemiGround: 0x8c7a5e, hemiIntensity: 1.05, exposure: 1.04,
    ground: "#d9c49a", road: "#6c6a66", roadLine: "#e8e2cf",
    buildings: [0xf2ece0, 0xe9dcc4, 0xd9c7a8, 0xf5f1e8, 0xcdb894, 0xe4d3b4, 0xbfc9cf, 0xe8e2d6],
    windowColor: "#40607a", litWindows: false, night: false, fogFar: 2600,
    asphalt: "#4a4845", centerLine: "#e9d27a",
  },
  env: { parkColor: 0x7d9a52, plazaColor: 0xd8ccb4, clouds: 3, glassMinH: 70, waterTanks: 0, punched: 0.35, maxCars: 0, streetTrees: false },
  decorate: (ctx) => drawDubai(ctx),
};
export default DUBAI;
