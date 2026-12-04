// ============================================================
// Atlantis: the water level.
//
// Plato's Atlantis (Critias 113c-117e): a central island where
// Poseidon's temple stood, ringed by rings of land and water, the walls
// round each ring sheathed in bronze, tin and orichalcum; "in a single
// day and night" it sank. Here the central island survives as a rocky
// acropolis 9 m above the sea, its north half broken off into a drowned
// river trench; the take-off pad is a marble disc on its top, among the
// columns still standing. The two rings of land are drowned banks a few
// metres down, their walls broken and awash; where they cross the trench
// they have fallen in. On the trench floor, 40 m down, right under the
// island's north cliff, lies the drowned city: a roofless temple with its
// god still standing in it, a processional avenue of columns to a great
// gateway, a colonnaded stoa, a tholos, a domed rotunda and a shrine,
// toppled colossi, coral and kelp, and to the west a rock mount with a
// short cave (the "Cave of Poseidon"): through a squeeze it climbs into a
// dry air pocket inside a sea stack standing on the mount, where the lost
// diver waits; a submerged sea door leads out. Between the temple and the
// cave Poseidon's trident stands thrust into the seabed, 50 m tall, its
// gilded points out of the sea (the second quiz gate hangs between its
// prongs); a giant clam lies at its foot and a Greek trireme on the slope
// under the island. A small research boat is moored by the sea stack: the
// drone breaches by its sea door and lands on its aft deck.
//
//   x east, z south (north is -z), y up, metres; sea level y = 0.
//
//                            north
//     .  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .
//     .              rotunda   tholos  shrine                     .
//     .  rock mount,    stoa     fallen giant   colossus          .
//     .  sea stack    temple == avenue == gateway   (trench         .
//     .  (air pocket) portal  trident (floor 40 m down)  floor)     .
//     .     boat  .  .  .  .  . dive .  .  .  .  .  .  .  .  .  .  .
//                         ___/ island \___   (north cliff)
//                    ____/  acropolis, pad \____
//                   / canal  \__________/ canal  \   drowned ring banks,
//                  ( ring of land (drowned, walls) )  their walls awash
//                   \______ ring of land ________/
//
// How far the game bends it. Plato's island is 5 stadia (about 0.9 km)
// across inside rings 1-3 stadia wide; here it is about 50 m across and
// the rings 12-14 m wide, so the whole thing fits in one view and a hop
// of 30 m. Nothing here is a real place: Atlantis is a story (Plato
// tells it as one), its sea is the level's reference warm sea (the air
// and water values of docs/aquatic_model.md §2), and the trench is
// fictional but plausible (shelf seas were dry land in the last ice age,
// sea level 120 m lower, and their floors are still cut by old river
// channels): 40 m is a depth recreational divers reach with special
// training; the cave below it is for cave divers.
//
// What you see is what you hit (sim/world.js, sim/sea.js):
//  - the island and the seabed are one triangulated heightfield
//    (map.sea.floor), drawn from the same nodes;
//  - the mount and its cave are a voxel volume of the rock field below,
//    drawn as a surface-nets mesh of that field (the drawing lies inside
//    the solid cells);
//  - every column, wall, statue, the boat and the ruins are boxes in
//    city.landmarks (some turned: `rot`, some raised: y0, clear underneath).
// Small soft things are drawn but not solid, as street trees are in the
// other cities: shrubs and loose stones under 1 m on the island, coral
// heads under 2 m, kelp and sea grass (they bend), fish.
// ============================================================

import { axis, noise2, noise3, polylineDist3 } from "../sim/sea.js";
import { drawAtlantis } from "./atlantis-scene.js";

export const SEA_LEVEL = 0;
export const OPEN_DEPTH = 14;         // m  the open sea round the island
export const CANAL_DEPTH = 9;         // m  the rings of water
export const BANK_DEPTH = 2.6;        // m  over the drowned rings of land
export const TRENCH_FLOOR = -40;      // m  the drowned city

// ---------------------------------------------------------------- the island and its rings
// The acropolis: a flat top (the pad and its columns) 9 m up, rock
// slopes and cliffs down to the sea; its north side plunges into the
// trench. Rings: two drowned banks round it (Plato's rings of land),
// canals between.
export const ISLAND = { x: 66, z: -245, top: 9, plateau: 15, shore: 23 };
export const RINGS = [{ r: 46, half: 7 }, { r: 80, half: 8 }];

// ---------------------------------------------------------------- Atlantis
// Compact: everything the level visits lies within 0.25 km of the pad on
// the island. The ruins run east-west along one axis (z = -305), right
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

// The cave. The lost diver went in through the portal, up a passage and
// through a squeeze, and surfaced in an air pocket: a dry chamber inside
// a sea stack, a rock islet standing on the mount, its pool at sea level
// (so its air is at 1 atm, as in the dry caves beyond a sump), the diver
// out of gas on a ledge. The drone takes the same way in, surfaces in the
// pool, lands on the ledge to hand over the rescue pod, drops back into
// the pool and leaves by the sea door, a submerged arch in the stack's
// wall 4 m down, to the open sea and the boat.
//   x east, z south, y up, metres. The tunnel is 14 m across, the shaft
//   to the pool 11 m; the squeeze is drawn 5.6 m across, and since the
//   rock is solid in whole 1 m cells round its drawing, the clear way
//   through it is a 1.3 m radius round its line (2.6 m across) for the
//   drone (0.65 m span; its collision box reaches 0.71 m from its
//   centre): a careful squeeze, flown at real time.
export const STACK = { x: -97, z: -321, r: 14.5, top: 11 };            // the sea stack (on the mount's top, -12 m)
export const POCKET = { x: -97, z: -320, rx: 9.5, ry: 7, rz: 8, pool: 5.2, ledge: { z: -322, top: 0.98 } };
POCKET.seat = { x: POCKET.x + 0.5, y: POCKET.ledge.top, z: POCKET.z - 4.9 };   // where the diver sits
export const SQUEEZE_R = 2.8;                                          // m: the squeeze's drawn radius (5.6 m across; clear: 2.6 m, see above)
// The way in: its centreline from outside the portal up to the pocket's
// air (the mission flies it). The way out: the sea door, from the pool
// out under the stack's wall (DOOR_LINE).
export const CAVE_LINE = [
  { x: -46, y: -32, z: -305, tag: "approach" },
  { x: -68, y: -32, z: -305, tag: "portal" },
  { x: -80, y: -31, z: -309 },
  { x: -86, y: -30, z: -312, tag: "squeeze" },
  { x: -92, y: -29, z: -315, tag: "squeeze-end" },
  { x: -96, y: -20, z: -318, tag: "shaft" },
  { x: -97, y: -6, z: -320, tag: "pool" },
  { x: -97, y: 0.6, z: -320, tag: "surface" },
];
export const DOOR_LINE = [
  { x: -97, y: -3, z: -318, tag: "pool" },
  { x: -90, y: -4, z: -315 },
  { x: -82, y: -3.5, z: -312, tag: "out" },
];
export const DOOR_R = 4.0;                                              // m: the sea door's radius
const lineS = (L) => { const s = [0]; for (let i = 1; i < L.length; i++) { const a = L[i - 1], b = L[i]; s.push(s[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)); } return s; };
const CAVE_S = lineS(CAVE_LINE);
export const CAVE_LENGTH = CAVE_S[CAVE_S.length - 1];
// the box round the passages that their carving can reach
const box3 = (L, m) => ({ x0: Math.min(...L.map((p) => p.x)) - m, x1: Math.max(...L.map((p) => p.x)) + m, z0: Math.min(...L.map((p) => p.z)) - m, z1: Math.max(...L.map((p) => p.z)) + m });
const CAVE_BOX = box3(CAVE_LINE, 12), DOOR_BOX = box3(DOOR_LINE, 5);
const sAt = (tag) => CAVE_S[CAVE_LINE.findIndex((p) => p.tag === tag)];
const SILT = 0.75;                     // the silt floor lies this share of (radius - 1.6 m) under the line
// the centreline's height s metres along it
function lineY(s) {
  for (let i = 1; i < CAVE_LINE.length; i++) if (CAVE_S[i] >= s) { const t = (s - CAVE_S[i - 1]) / (CAVE_S[i] - CAVE_S[i - 1]); return CAVE_LINE[i - 1].y + (CAVE_LINE[i].y - CAVE_LINE[i - 1].y) * t; }
  return CAVE_LINE[CAVE_LINE.length - 1].y;
}
const smooth0 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// the passage's radius along the line (s: metres from the approach point),
// and how rough its wall may be there (the squeeze is smooth: fair)
export function caveRadius(s) {
  const sp = sAt("portal"), s0 = sAt("squeeze"), s1 = sAt("squeeze-end");
  let r = 7 + 1.5 * Math.exp(-(((s - sp) / 9) ** 2));                 // the mouth flares
  if (s > s1) r = 6.5;                                                 // the shaft up to the pool
  // the squeeze: a funnel narrowing over 10 m to SQUEEZE_R, that over its length, opening over 4 m
  const k = s < s0 ? smooth0(s0 - 10, s0, s) : s <= s1 ? 1 : 1 - smooth0(s1, s1 + 4, s);
  return r + (SQUEEZE_R - r) * k;
}
export const caveRough = (s) => {
  const s0 = sAt("squeeze"), s1 = sAt("squeeze-end");
  return s > s0 - 10 && s < s1 + 5 ? 0.08 + 0.92 * smooth0(s0 - 6, s0 - 12, s) : 1;
};

// ---------------------------------------------------------------- the ground
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const sdRoundRect = (x, z, cx, cz, hx, hz, r) => {
  const qx = Math.abs(x - cx) - hx + r, qz = Math.abs(z - cz) - hz + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
};
// the island's radius at (x, z): its distance from the centre, the
// outline wandering (bays and spurs a few metres across)
export const islandR = (x, z) => Math.hypot(x - ISLAND.x, z - ISLAND.z) * (1 + 0.08 * noise2(x / 19, z / 19) + 0.04 * noise2(x / 7, z / 7));
// signed distance to the land (negative on the island)
export const landSD = (x, z) => islandR(x, z) - ISLAND.shore;
// mount footprint: 1 on its foot's edge (a rounded superellipse)
// (its foot wanders: bays and buttresses tens of metres across)
const mountR = (x, z) => Math.cbrt(Math.abs((x - MOUNT.x) / MOUNT.rx) ** 3 + Math.abs((z - MOUNT.z) / MOUNT.rz) ** 3) * (1 + 0.11 * noise2(x / 52, z / 52) + 0.05 * noise2(x / 19, z / 19));
export const trenchSD = (x, z) => sdRoundRect(x, z, TRENCH.x, TRENCH.z, TRENCH.hx, TRENCH.hz, TRENCH.round) + 8 * noise2(x / 95, z / 95) + 3 * noise2(x / 33, z / 33);

// The ground height (analytic): the acropolis's flat top (exactly
// ISLAND.top: the pad and its columns stand on it), rock slopes down to
// the water line, cliffs under it; then the seabed: the canals and the
// drowned rings of land round the island, the open sea, the trench.
export function floorHeight(x, z) {
  const r = islandR(x, z);
  if (r <= ISLAND.plateau) return ISLAND.top;
  if (r < ISLAND.shore) {
    // a mesa: a rim of rock round the flat top, then cliffs down to a
    // narrow rocky foot at the water; rough rock all down the face
    const t = 0.82 * smooth(ISLAND.shore - 1.5, ISLAND.plateau + 3.5, r) + 0.18 * smooth(ISLAND.shore, ISLAND.plateau, r);
    return ISLAND.top * t + 1.3 * t * (1 - t) * 4 * (noise2(x / 3.5, z / 3.5) + 0.5 * noise2(x / 1.5, z / 1.5)) * 0.5;
  }
  // the rings: drowned banks (Plato's rings of land) between canals
  const rc = Math.hypot(x - ISLAND.x, z - ISLAND.z);
  let depth = OPEN_DEPTH;
  if (rc < RINGS[RINGS.length - 1].r + 30) depth = CANAL_DEPTH + (OPEN_DEPTH - CANAL_DEPTH) * smooth(RINGS[RINGS.length - 1].r + 10, RINGS[RINGS.length - 1].r + 30, rc);
  for (const R of RINGS) depth += (BANK_DEPTH - depth) * smooth(R.half + 4, R.half - 1, Math.abs(rc - R.r) + 1.5 * noise2(x / 13, z / 13));
  depth += 0.5 * noise2(x / 45, z / 45) + 0.3 * noise2(x / 9, z / 9);
  // the trench: where it runs, the rings and the island's north half fell in
  const tr = trenchSD(x, z);
  if (tr < TRENCH.wall) {
    const m = smooth(TRENCH.wall, 0, tr);
    depth += (-TRENCH_FLOOR - depth) * m;
    depth += m * (1.1 * noise2(x / 23, z / 23) + 0.5 * noise2(x / 7.5, z / 7.5));       // silt and boulders
  }
  // under the rock mount (hidden by it): below its base, also where its
  // south side stands on the trench's wall
  depth += (-MOUNT.base - 2 - depth) * smooth(0.95, 0.82, mountR(x, z));
  // the island's sides: cliffs from the water line down to the seabed
  return -depth * (1 - Math.exp(-(r - ISLAND.shore) / 3.5));
}

// The heightfield's nodes: 2 m across the island, 4 m over the ruins,
// the rings and the cave's mount, coarser away from them.
export const FLOOR_XS = axis([[-1500, -600, 60], [-600, -260, 8], [-260, 20, 4], [20, 112, 2], [112, 260, 4], [260, 600, 8], [600, 1500, 60]]);
export const FLOOR_ZS = axis([[-1500, -660, 60], [-660, -300, 4], [-300, -210, 2], [-210, -120, 4], [-120, 300, 12], [300, 1500, 60]]);


// ---------------------------------------------------------------- the rock (mount and cave)
// field < 0 in rock. The mount: a superellipse foot with cliffs leaning
// in as they rise, a rough top 10-14 m under the surface; the sea stack
// on it; the cave, the squeeze, the shaft, the pocket and the sea door
// carved out of them; stalactites hanging in the pocket.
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
function mountField(x, y, z) {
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
  return f;
}
// the sea stack: a rough tapered pillar on the mount's top, 7 m out of the sea
function stackField(x, y, z) {
  const S = STACK, rc = Math.hypot(x - S.x, z - S.z);
  const R = S.r - 0.05 * (y + 13) + 1.3 * noise3(x / 6, y / 9, z / 6) + 0.5 * noise3(x / 2.2, y / 2.2, z / 2.2);
  const top = S.top + 1.4 * noise2(x / 6, z / 6) - 3.5 * smooth(S.r - 6, S.r, rc);
  return Math.max(rc - R, y - top, -(y + 16));
}
// the pocket: a dome over the pool (negative inside the open space), and
// its ledge (rock, flat-topped at ledge.top, along the pocket's north side)
function pocketCavity(x, y, z) {
  const P = POCKET;
  const dome = Math.hypot((x - P.x) / P.rx, Math.max(0, y) / P.ry, (z - P.z) / P.rz) - 1;
  const pool = Math.max(Math.hypot(x - P.x, z - P.z) - P.pool, -(y + 8), y - 0.5);
  return Math.min(dome * Math.min(P.rx, P.rz), pool);
}
// stalactites hanging from the pocket's dome (they grow only in air): over the pool's south edge
export const STALACTITES = [[-4.2, 3.4, 0.55, 2.4], [3.6, 4.4, 0.5, 2.0], [0.6, 5.6, 0.45, 1.6], [-5.6, 0.4, 0.5, 1.8]]
  .map(([dx, dz, r, len]) => ({ x: POCKET.x + dx, z: POCKET.z + dz, r, len }));
const domeRoof = (x, z) => POCKET.ry * Math.sqrt(Math.max(0, 1 - ((x - POCKET.x) / POCKET.rx) ** 2 - ((z - POCKET.z) / POCKET.rz) ** 2));
export function rockField(x, y, z) {
  let f = Math.min(mountField(x, y, z), stackField(x, y, z));
  if (f > 6) return f;
  // the way in: the passage, the squeeze, the shaft
  if (f < 3 && x > CAVE_BOX.x0 && x < CAVE_BOX.x1 && z > CAVE_BOX.z0 && z < CAVE_BOX.z1 && y > -46) {
    const { d, s } = polylineDist3(x, y, z, CAVE_LINE);
    const r0 = caveRadius(s);
    if (d < r0 + 4) {
      // the passage swells and narrows (a slow wave along it), its walls rough (the squeeze's barely)
      const k = caveRough(s);
      const r = r0 + k * (1.0 * noise3(x / 15, y / 15, z / 15) + (0.6 + 0.9 * Math.exp(-(((s - sAt("portal")) / 14) ** 2))) * noise3(x / 5, y / 5, z / 5));
      let cut = r - d;
      // silt has settled into a flat floor three quarters of the way down (before the squeeze)
      if (s < sAt("squeeze") - 8) cut = Math.min(cut, y - (lineY(s) - SILT * (r0 - 1.6)) + 0.15 * noise3(x / 2, 0, z / 2));
      f = Math.max(f, cut);
    }
  }
  // the pocket, its ledge and the stalactites; the sea door
  if (Math.abs(x - POCKET.x) < 12 && Math.abs(z - POCKET.z) < 12 && y > -10) {
    f = Math.max(f, -pocketCavity(x, y, z) - 0.25 * noise3(x / 3, y / 3, z / 3));
    const L = POCKET.ledge;
    f = Math.min(f, Math.max(y - L.top, z - L.z, -(y + 4), Math.hypot(x - STACK.x, z - STACK.z) - (STACK.r - 1)));
    for (const st of STALACTITES) {
      const rr = Math.hypot(x - st.x, z - st.z);
      if (rr > 1.5) continue;
      const roof = domeRoof(st.x, st.z), yTip = roof - st.len, t = (y - yTip) / (roof + 1.5 - yTip);
      if (t >= 0 && t <= 1) f = Math.min(f, rr - st.r * Math.sqrt(t));
    }
  }
  if (x > DOOR_BOX.x0 && x < DOOR_BOX.x1 && z > DOOR_BOX.z0 && z < DOOR_BOX.z1 && y > -12 && y < 3) {
    const { d } = polylineDist3(x, y, z, DOOR_LINE);
    if (d < DOOR_R + 2) f = Math.max(f, DOOR_R + 0.3 * noise3(x / 3, y / 3, z / 3) - d);
  }
  return f;
}
export const ROCK = { x0: -228, y0: -46, z0: -424, nx: 186, ny: 56, nz: 190, cell: 1, field: rockField };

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

// ---- the island: the marble pad on the acropolis, the columns of
// Poseidon's first shrine round it (the south half still standing, a
// stretch of its beam still on them; the north half fell with the cliff:
// stumps), and the walls of the drowned rings
export const PAD = { x: ISLAND.x, z: ISLAND.z, y: ISLAND.top, r: 9 };
export const ACRO = { r: 10.6, n: 12, colR: 0.75, top: ISLAND.top + 8, beam: { from: 2, to: 4, h: 1.1 } };
export const ACRO_COLUMNS = [];
for (let i = 0; i < ACRO.n; i++) {
  const a = (i / ACRO.n) * Math.PI * 2, x = PAD.x + Math.cos(a) * ACRO.r, z = PAD.z + Math.sin(a) * ACRO.r;
  // south (z > pad): standing, some broken; north (toward the dive): stumps
  const south = Math.sin(a) > 0.2, top = south ? (i === 1 || i === 5 ? ISLAND.top + 4.2 + (i % 3) : ACRO.top) : ISLAND.top + 0.7 + ((i * 7) % 5) * 0.2;
  ACRO_COLUMNS.push({ x, z, a, top, standing: south });
  box("acro-col", x, z, 2 * ACRO.colR + 0.1, 2 * ACRO.colR + 0.1, top);
  box("acro-col", x, z, 2.2, 2.2, ISLAND.top + 0.45);                       // its square base
}
// the beam: over columns 2-4 (all standing, full height), in two pieces along the arc
export const ACRO_BEAMS = [];
for (let i = ACRO.beam.from; i < ACRO.beam.to; i++) {
  const a = ACRO_COLUMNS[i], b = ACRO_COLUMNS[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z) + 2 * ACRO.colR + 0.6;
  const rot = -Math.atan2(b.z - a.z, b.x - a.x);
  ACRO_BEAMS.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, len: L, rot });
  box("acro-beam", (a.x + b.x) / 2, (a.z + b.z) / 2, L, 1.7, ACRO.top + ACRO.beam.h, { y0: ACRO.top, rot });
}
// the ring walls: Plato's walls round each ring of land (the inner one
// sheathed in tin, the outer in bronze), 2.2 m thick, broken into
// stretches of 9 m, their tops from a little under the sea to 2.5 m over
// it; none where the bank has fallen into the trench
export const RING_WALLS = [];
{
  let s = 977; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  RINGS.forEach((R, k) => {
    const n = Math.round((2 * Math.PI * R.r) / 9);
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2, x = ISLAND.x + Math.cos(a) * R.r, z = ISLAND.z + Math.sin(a) * R.r;
      const gap = r() < 0.18, top = -0.8 + r() * 3.4;
      if (gap || floorHeight(x, z) < -BANK_DEPTH - 1.5) continue;
      const len = (2 * Math.PI * R.r) / n - 0.4 - r() * 1.2, rot = -a - Math.PI / 2;
      RING_WALLS.push({ x, z, len, rot, top, ring: k });
      box(k === 0 ? "ring-wall-tin" : "ring-wall-bronze", x, z, len, 2.2, top, { rot });
    }
  });
}

// ---- the research boat, moored by the sea stack: a 26 m survey boat (orange hull, white wheelhouse forward, a landing deck
// aft), its bow to the east. The landing deck is 16 m from the sea door.
export const BOAT = { x: -61, z: -321, len: 26, beam: 7.4, draft: 1.8, deck: 1.9, pad: { u: -7, top: 2.5, w: 9.4, d: 6.8 } };
box("boat", BOAT.x - 2, BOAT.z, 18, BOAT.beam, BOAT.deck, { y0: -BOAT.draft });
box("boat", BOAT.x + 9.25, BOAT.z, 6.5, BOAT.beam, BOAT.deck + 0.5, { y0: -BOAT.draft });                            // the bow
box("boat", BOAT.x + 4, BOAT.z, 8, 5.8, 5.4, { y0: BOAT.deck - 0.1 });                                              // the wheelhouse
box("boat", BOAT.x + 5, BOAT.z, 0.5, 0.5, 9.6, { y0: 5.3 });                                                          // the mast
box("boat", BOAT.x + 5, BOAT.z, 0.5, 2.4, 8.5, { y0: 8.1 });                                                          // its radar yard
box("boat", BOAT.x - 1.6, BOAT.z + BOAT.beam / 2 - 0.9, 0.7, 0.7, 6.2, { y0: BOAT.deck - 0.1 });                      // the davit's post
box("boat-deck", BOAT.x + BOAT.pad.u, BOAT.z, BOAT.pad.w, BOAT.pad.d, BOAT.pad.top, { y0: BOAT.deck - 0.1 });
// ---- Atlantis
// (the ruins' random choices: the same stream as when they were first laid out)
RNG = 1017237810;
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
    { x: BOAT.x, z: BOAT.z, hx: 1, hz: 1 },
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

export const ATLANTIS_LANDMARKS = L;

// ---------------------------------------------------------------- for the mission
// The take-off pad: the marble disc on the acropolis, 9 m over the sea,
// the drowned city right under the island's north cliff.
// A start that faces the trident (north-west), its gilded points out of the sea.
export const PAD_YAW = Math.atan2(-(TRIDENT.x - PAD.x), -(TRIDENT.z - PAD.z));
// Where to dive: 36 m north of the pad, off the north cliff, beside the
// temple's south-east corner (its columns 22 m down, the floor 40 m).
export const DIVE = { x: 56, z: -280, y: SEA_LEVEL };
DIVE.depth = Math.round(-floorHeight(DIVE.x, DIVE.z));
// Atlantis, in the order a diver meets it (y: a good height to pass at)
export const RUINS = {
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
  door: DOOR_LINE.map(({ x, y, z, tag }) => ({ x, y, z, ...(tag ? { tag } : {}) })),
  doorR: DOOR_R,
  squeeze: { s0: sAt("squeeze"), s1: sAt("squeeze-end"), r: SQUEEZE_R },
  pocket: { x: POCKET.x, z: POCKET.z, seat: { ...POCKET.seat }, ledge: POCKET.ledge.top },
  minClear: 6,                              // metres: the tunnel is at least this wide and tall, but in the squeeze
};
// Where the drone comes up: in open water, just outside the sea door.
const OUT = DOOR_LINE[DOOR_LINE.length - 1];
export const BREACH = { x: OUT.x, y: SEA_LEVEL, z: OUT.z };
// The landing: the research boat's aft deck (a hub finish with its own mark).
export const LANDING = { x: BOAT.x + BOAT.pad.u, z: BOAT.z, roof: BOAT.pad.top, kind: "hub", name: "the research boat" };

// The air pocket (the dry chamber): inside it the air is cave air (at the
// sea's temperature, saturated: aquatic.js caveAir), not the open air.
export function inAirPocket(p) {
  return p.y > -0.5 && p.y < POCKET.ry + 1 && Math.hypot((p.x - POCKET.x) / (POCKET.rx + 1), (p.z - POCKET.z) / (POCKET.rz + 1)) < 1;
}

// The sea (sim/sea.js): the surface at 0, the ground, the rock.
export const ATLANTIS_SEA = {
  level: SEA_LEVEL,
  airPocket: inAirPocket,
  floor: { xs: FLOOR_XS, zs: FLOOR_ZS, height: floorHeight },
  rock: ROCK,
  // the ground's colour (render): limestone and scrub on the island, sand, silt, rock
  paint: (x, z, h) => paintGround(x, z, h),
};
function paintGround(x, z, h) {
  const n = 0.05 * noise2(x / 9, z / 9) + 0.04 * noise2(x / 2.7, z / 2.7);
  if (h > 0.25) {
    // the island: grey-gold limestone in strata down the cliffs, darker in
    // its cracks, dry scrub only on the top; wet dark rock at the water
    const t = Math.min(1, h / ISLAND.top), top = h > ISLAND.top - 0.05;
    const band = 0.07 * Math.sin(h * 2.6 + 0.8 * noise2(x / 9, z / 9)) - 0.06 * Math.max(0, noise2(x / 2.2, z / 2.2));
    const rock = [0.66 + band, 0.61 + band, 0.53 + band * 0.8], green = [0.45, 0.5, 0.3], wet = [0.33, 0.31, 0.28];
    const scrub = top ? Math.max(0, noise2(x / 6, z / 6) + 0.5 * noise2(x / 2.3, z / 2.3) - 0.35) : 0;
    const k = Math.min(1, scrub * 1.4), w = Math.max(0, 1 - h / 1.4);
    if (top) { const dust = [0.78, 0.73, 0.62]; return dust.map((c, i) => c + (green[i] - c) * k + n); }
    return rock.map((c, i) => c + (wet[i] - c) * w + n * 1.5);
  }
  // under water: bright sand on the banks, darker with depth, grey silt
  // and dark stone on the trench floor
  const d = -h;
  const t = Math.min(1, d / 14), u = Math.max(0, Math.min(1, (d - 16) / 22));
  const shallow = [0.95, 0.89, 0.72], mid = [0.82, 0.76, 0.6], deep = [0.55, 0.54, 0.47];
  return shallow.map((c, i) => c + (mid[i] - c) * t + (deep[i] - mid[i]) * u + n);
}

// ---------------------------------------------------------------- the map
export const ATLANTIS = {
  id: "atlantis",
  name: "Atlantis",
  blurb: "Take off from Atlantis's last island, drop into the sea and find the drowned city under its cliff.",
  // No street grid: the city is the island and its ruins (a grid 5 km
  // apart and a 1 m town leave no generated lots and no roads).
  city: {
    seed: 2026, margin: 400, startClear: 12, townRadius: 1,
    grid: { avenue: { spacing: 5000, width: 10 }, street: { spacing: 5000, width: 10 } },
    near: [20, 30], far: [10, 20], tower: { chance: 0 }, parkChance: 0,
    landmarks: ATLANTIS_LANDMARKS,
  },
  sea: ATLANTIS_SEA,
  theme: {
    // a clear warm afternoon over the open ocean: deep blue overhead, a
    // pale horizon, the sun high in the west-south-west
    skyTop: 0x3f7cc4, skyLow: 0xd6e6ee, sun: 0xfff0d6, sunIntensity: 2.9, sunDir: [-0.6, 0.6, 0.3],
    hemiSky: 0xe3ecf2, hemiGround: 0x7a705c, hemiIntensity: 1.05, exposure: 1.04,
    ground: "#cdbf9e", road: "#6c6a66", roadLine: "#e8e2cf",
    buildings: [0xf2ece0, 0xe9dcc4, 0xd9c7a8, 0xf5f1e8],
    windowColor: "#40607a", litWindows: false, night: false, fogFar: 2600,
    asphalt: "#4a4845", centerLine: "#e9d27a",
  },
  env: { parkColor: 0x7d9a52, plazaColor: 0xd8ccb4, clouds: 9, glassMinH: 70, waterTanks: 0, punched: 0.35, maxCars: 0, streetTrees: false },
  decorate: (ctx) => drawAtlantis(ctx),
};
export default ATLANTIS;
