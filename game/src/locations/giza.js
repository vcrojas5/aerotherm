// ============================================================
// Giza: the Fan Failure level. A compact Giza plateau (about 900 m
// across) on a 43 °C late afternoon, laid out like the real one with the
// distances shrunk and the map turned a quarter turn, so that from the
// start pad you look the way the Sphinx looks: the real east (the village
// of Nazlet el-Samman, the Nile) is behind you, the real west (the
// pyramids) ahead.
//
//   x east, z south (north is -z), metres; see src/sim/world.js.
//
//        Menkaure      .  Khafre  .            Khufu (above the 120 m ceiling)
//          + queens    .  (cap)   .    mastaba field
//      [Pylon I]  <-- rams     \__ between the two giants __/
//      hypostyle hall                        |
//      [Pylon III]      Valley Temple    SPHINX (faces you)
//      obelisk slalom                        |
//      Bastet | Anubis          start pad (Sound & Light terrace)
//      Horus                    village (Nazlet el-Samman), clinic
//      Ra's sun disk + Khepri   ~~~~~~~~~~~~ Nile, feluccas ~~~~~~~~~~
//
// The relay route (src/sim/missions.js ROUTE_GIZA) is a short quiz hop:
// up to the Sphinx's head, down to a quiz square on the plateau, over
// the scarab Khepri and past the sun disk of Ra it rolls, and down the
// village lane (the temple's axis carried on south) through two more
// quiz squares to the clinic. The rest (the pyramids, the ankh between
// Khufu and Khafre, the ram avenue, the Karnak-style temple with its
// gateways and columned hall, the obelisks, Bastet, Anubis and Horus)
// is the view, and every fly-through is still open to anyone who strays.
//
// Every solid the drone can hit is in city.landmarks (boxes, some raised:
// y0 > 0 is clear underneath; pyramids). The drawing code (decorate)
// builds each monument from the same constants, and
// test/location-giza.test.js checks that what you see is what you hit.
//
// Real sizes, scaled where noted: the three pyramids keep their real
// slopes (51.8°, 53.1°, 51.3°) at about 0.85 of their size; Khufu's
// summit platform is missing its top, as the real one is, with a mast at
// its original height. The Sphinx is 1.25 times its real 73 m x 20 m so
// it reads from the air. The temple follows Karnak (pylons, a court, a
// hypostyle hall with a tall central nave and lower side aisles), the
// statues Tutankhamun's Anubis shrine, the Gayer-Anderson cat (Bastet)
// and the granite falcon of Edfu (Horus).
// ============================================================

// ---------------------------------------------------------------- layout
export const START = { x: 0, z: 0 };
export const PLATEAU = { edge: -14, h: 0.3 };       // the desert plateau begins 14 m north of the pad
export const NILE = { z0: 265, z1: 345 };
export const VILLAGE_R = 300;
// Larger than life: the Sphinx is drawn at twice its real size (51 m to
// the top of its head), the gods are colossi 40-56 m tall, the temple is
// Karnak at 1.35 times. The pyramids keep their real slopes; Khufu still
// rises above the 120 m flight ceiling.

export const KHUFU = { x: 200, z: -400, w: 200, h: 128, top: 120 };   // summit platform at the flight ceiling
export const KHAFRE = { x: -20, z: -550, w: 180, h: 118, cap: 0.8 };  // casing cap above 80 % of its height
export const MENKAURE = { x: -255, z: -700, w: 120, h: 75, granite: 0.13 };   // larger than life: its top shows over the temple
export const QUEENS = [
  { x: 104, z: -272, w: 26, h: 17 }, { x: 132, z: -272, w: 26, h: 17 }, { x: 160, z: -272, w: 26, h: 17 },
  { x: -346, z: -670, w: 24, h: 15, steps: 4 }, { x: -346, z: -700, w: 24, h: 15, steps: 4 }, { x: -346, z: -730, w: 24, h: 15 },
];
// The Sphinx faces south (+z), toward the start. Its local frame (x
// right, z from its rump at 0 to its paw tips at 92) is scaled by s:
// world z = SPHINX.rump + s * local z.
export const SPHINX = { x: -40, rump: -334, len: 92, s: 2, rot: 0 };
export const SPHINX_TEMPLE = { x0: -60, x1: -20, z0: -144, z1: -127, h: 6 };
export const VALLEY_TEMPLE = { x0: -112, x1: -74, z0: -182, z1: -142, h: 8 };
// the quarry the Sphinx was carved in: low rock walls round it
export const LEDGES = [[-80, -76, -346, -160], [-4, 0, -346, -160], [-80, 0, -350, -346]];

// The temple: a Karnak on the line x = TEMPLE.x, entered from the north.
// Each pylon is two battered towers either side of a gateway `gate`
// metres wide, `lintel` metres high. The numbers below are "temple
// units": the whole temple (solids and drawing alike) is scaled by
// TEMPLE.s about Pylon I's gateway (TEMPLE.x, 0, TEMPLE.anchor).
export const TEMPLE = {
  x: -175, anchor: -485, s: 1.35, gate: 12,
  pylons: [
    { name: "I", z0: -491, z1: -479, h: 32, half: 38, lintel: 24, top: 30, flags: true },
    { name: "II", z0: -447, z1: -437, h: 26, half: 34, lintel: 23, top: 26 },
    { name: "III", z0: -381, z1: -371, h: 24, half: 34, lintel: 22, top: 24 },
  ],
  court: { z0: -479, z1: -447, wallH: 9 },
  // hypostyle hall: a tall nave of two rows of open-papyrus columns, lower
  // side aisles of closed-bud columns under a roof
  hall: {
    z0: -437, z1: -381, wall: 33, rows: [-428, -417, -406, -395, -386],
    nave: 11, big: { r: 2.0, shaft: 18.5, cap: 22, abacus: 22.9, arch: 24.6 },
    aisles: [21, 28], small: { r: 1.4, shaft: 13, cap: 15, roof0: 15, roof1: 16.6 },
  },
  taharqa: { x: -182, z: -458 },
  rams: { z0: -566, z1: -512, off: 14, n: 7 },
  osiride: { off: 28, z: [-473, -463, -453] },
};
// temple units to world: a point, and a box solid
export const tx = (x) => TEMPLE.x + TEMPLE.s * (x - TEMPLE.x);
export const tz = (z) => TEMPLE.anchor + TEMPLE.s * (z - TEMPLE.anchor);
// the obelisks stand in pairs behind Pylon III, like Hatshepsut's (world)
export const OBELISKS = [
  { x: -194, z: -305, h: 40, b: 4.4 }, { x: -156, z: -305, h: 40, b: 4.4 },
];
// Statues: rot = quarter turns of the statue's face from +z (1: faces
// +x, -1: faces -x, 2: faces -z), s = scale. The avenue of the gods lines
// the route like Karnak's avenue of sphinxes: Bastet and Anubis face each
// other across it, twice; two Horus falcons guard Pylon I as at Edfu;
// Tutankhamun's mask looks out over the last bend.
export const STATUES = [
  { god: "bastet", x: -205, z: -250, rot: 1, s: 2 }, { god: "anubis", x: -135, z: -250, rot: -1, s: 1.7 },
  { god: "anubis", x: -215, z: -195, rot: 1, s: 1.7 }, { god: "bastet", x: -145, z: -195, rot: -1, s: 2 },
  { god: "horus", x: -195, z: -605, rot: 2, s: 1.3 }, { god: "horus", x: -155, z: -605, rot: 2, s: 1.3 },
  { god: "tut", x: -215, z: -135, rot: 1, s: 2 },
];
export const RA = { x: -175, z: -75, y: 20, R: 19, hole: 11, t: 3 };   // the sun disk you fly through (it faces z)
export const KHEPRI = { x: -140, z: -75, rot: -1, s: 1.5 };
// The ankh: a gold ankh 60 m tall standing in the gap between Khufu and
// Khafre, its arms almost touching their faces; you fly through its loop
// (local units, scaled by s).
export const ANKH = { x: 85, z: -480, rot: 0, s: 1.5, stem: 3.2, bar: 15, bar0: 10.5, bar1: 15, cy: 25.75, ai: 8.5, bi: 10.75, ao: 12, bo: 14.25, t: 3 };
export const MOSQUE = { x: -80, z: 104, minaret: { x: -98, z: 122, h: 46 } };

// ---------------------------------------------------------------- solids
// A box solid from its extent; raised when y0 > 0.
const box = (kind, x0, x1, z0, z1, h, y0 = 0, clearance) => {
  const b = { kind, x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, h };
  if (y0 > 0) b.y0 = y0;
  if (clearance !== undefined) b.clearance = clearance;
  return b;
};
// A statue's local frame (x right, z the way it faces) placed in the
// world at (x, z), turned `rot` quarter turns: local (lx, lz) -> world.
const quarter = (rot) => { const a = (rot * Math.PI) / 2; return [Math.round(Math.cos(a)), Math.round(Math.sin(a))]; };
function toWorld(p, lx, lz) { const [c, s] = quarter(p.rot); return [p.x + lx * c + lz * s, p.z - lx * s + lz * c]; }
// a local box [x0, x1, z0, z1, h, y0] as a world solid
function localBox(kind, p, [x0, x1, z0, z1, h, y0 = 0]) {
  const k = p.s ?? 1;
  const [ax, az] = toWorld(p, x0 * k, z0 * k), [bx, bz] = toWorld(p, x1 * k, z1 * k);
  return box(kind, Math.min(ax, bx), Math.max(ax, bx), Math.min(az, bz), Math.max(az, bz), h * k, y0 * k);
}

// Local solids of each statue (shared with the drawing code below).
const SPHINX_BOXES = [
  // [x0, x1, z0, z1, h, y0] in the Sphinx's frame (z from the rump)
  [-13, 13, -0.8, 26.4, 14.6],     // haunches, hind paws and rump
  [-10.6, 10.6, 26.4, 36, 15.2],   // back
  [-10.6, 10.6, 36, 70, 18.4],     // shoulders and chest
  [-7.6, 7.6, 60.4, 71.6, 25.4, 18.4], // head and headdress (on the shoulders)
  [-7.6, 7.6, 63, 71.6, 18.4, 7.8],   // lappets and face over the chest
  [-9, 9, 57, 92.4, 7.8],          // forelegs and paws
];
const BASTET_BOXES = [
  [-6, 6, -6.5, 6.5, 3],           // plinth
  [-5.2, 5.2, -6.6, 5.2, 13.6, 3], // haunches, forelegs, paws, tail
  [-3.4, 3.4, -3.4, 4.6, 17.0, 13.6], // body and breast
  [-2.9, 2.9, -0.8, 4.8, 27.0, 17.0], // head and ears
];
const ANUBIS_BOXES = [
  [-5, 5, -12.5, 12.5, 9.4],       // gilded shrine on its sledge
  [-3.4, 3.4, 12.5, 15.4, 2.1, 1.0], [-3.4, 3.4, -15.4, -12.5, 2.1, 1.0], // carrying poles
  [-3.5, 3.5, -12.2, 5.2, 16.6, 9.4],  // body and chest
  [-2.6, 2.6, 5.2, 10.4, 11.6, 9.4],   // forepaws
  [-2.2, 2.2, 2.6, 11.4, 25.4, 16.6],  // neck, head, ears
];
const HORUS_BOXES = [
  [-4, 4, -4, 4, 4],               // plinth
  [-4, 4, -4.4, 4.6, 18.4, 4],     // body, wings, tail, talons
  [-2.7, 2.7, -2.4, 5.2, 31.6, 18.4], // head and double crown
];
const KHEPRI_BOXES = [[-7.4, 7.4, -11.4, 10.8, 7.4]];
const TUT_BOXES = [
  [-8, 8, -6, 6, 3],               // pedestal
  [-11, 11, -5.8, 7.0, 20.4, 3],   // collar, chest, headdress flaps, beard, face
  [-9.9, 9.9, -5.8, 5.8, 22.0, 20.4], // the headdress flaring out above the ears
  [-8.2, 8.2, -5.8, 6.6, 24.2, 22.0], // the vulture and cobra on the brow
  [-6.6, 6.6, -5.8, 5.8, 27.8, 24.2], // its top
];
const OSIRIDE_BOX = [-1.4, 1.4, -1.3, 2.9, 12.4];   // pillar and the figure in front of it (local, facing +z)
const GOD_BOXES = { bastet: BASTET_BOXES, anubis: ANUBIS_BOXES, horus: HORUS_BOXES, tut: TUT_BOXES };
// the court of Pylon I is lined with Osiride pillars: the king as Osiris,
// wrapped like a mummy, arms crossed with crook and flail (temple units)
export const osirides = () => TEMPLE.osiride.z.flatMap((z) => [-1, 1].map((side) => ({ x: TEMPLE.x + side * TEMPLE.osiride.off, z, rot: -side, s: 1 })));

// The ankh's loop, like the sun disk: strips across it (local x), each
// solid from the loop's outer edge to its hole, none inside the hole.
function ankhSolids() {
  const A = ANKH, out = [], step = 0.5;
  const lb = (x0, x1, h, y0) => out.push(localBox("giza-ankh", A, [x0, x1, -A.t / 2, A.t / 2, h, y0]));
  lb(-A.stem - 0.8, A.stem + 0.8, A.bar0);                     // stem (it flares at the foot)
  lb(-A.bar - 1.2, A.bar + 1.2, A.bar1, A.bar0 - 0.6);         // crossbar (flared ends)
  for (let u0 = -A.ao; u0 < A.ao - 1e-9; u0 += step) {
    const u1 = Math.min(A.ao, u0 + step), un = u0 * u1 <= 0 ? 0 : Math.min(Math.abs(u0), Math.abs(u1));
    const ho = A.bo * Math.sqrt(1 - (un / A.ao) ** 2);
    if (un < A.ai) {
      const hi = A.bi * Math.sqrt(1 - (un / A.ai) ** 2);
      if (A.cy - hi > A.bar1 + 0.05) lb(u0, u1, A.cy - hi, Math.max(A.bar1, A.cy - ho));
      lb(u0, u1, A.cy + ho, A.cy + hi);
    } else lb(u0, u1, A.cy + ho, Math.max(A.bar1, A.cy - ho));
  }
  return out;
}

// The sun disk is an upright ring: solid strips 1.5 m wide across it,
// each from the disk's rim to the hole's edge (none inside the hole).
function sunDiskSolids() {
  const out = [], { x, z, y, R, hole, t } = RA, step = 0.5;
  for (let u0 = -R; u0 < R - 1e-9; u0 += step) {
    const u1 = Math.min(R, u0 + step), un = Math.min(Math.abs(u0), Math.abs(u1)) * (u0 * u1 <= 0 ? 0 : 1);
    const ho = Math.sqrt(R * R - un * un);                    // rim: the strip's tallest point
    if (un < hole) {
      const hi = Math.sqrt(hole * hole - un * un);            // the hole: its tallest point in the strip
      out.push(box("giza-ra", x + u0, x + u1, z - t / 2, z + t / 2, y - hi, Math.max(0, y - ho)));
      out.push(box("giza-ra", x + u0, x + u1, z - t / 2, z + t / 2, y + ho, y + hi));
    } else out.push(box("giza-ra", x + u0, x + u1, z - t / 2, z + t / 2, y + ho, Math.max(0, y - ho)));
  }
  // the cradle it stands in, and the rearing cobra (uraeus) on its face
  out.push(box("giza-ra", x - 5, x + 5, z - 2.4, z + 2.4, y - R + 0.6));
  out.push(box("giza-ra", x - 2.2, x + 2.2, z - t / 2 - 2.6, z - t / 2, y - R + 6.4));
  return out;
}

// a stepped pyramid: `steps` tiers, each a block with sloping walls
export function steppedQueen(q) { return Array.from({ length: q.steps }, (_, k) => ({ r: (q.w / 2) * (1 - k / q.steps), y0: (q.h * k) / q.steps, y1: (q.h * (k + 1)) / q.steps })); }
// hollow ruins (Sphinx Temple, Valley Temple, Khafre's temple): four walls round a court
const WALL = 2.4;
export function ruinWalls(t) {
  return [
    [t.x0, t.x1, t.z0, t.z0 + WALL, t.h], [t.x0, t.x1, t.z1 - WALL, t.z1, t.h * 0.85],
    [t.x0, t.x0 + WALL, t.z0, t.z1, t.h * 0.9], [t.x1 - WALL, t.x1, t.z0, t.z1, t.h],
  ];
}
export function templePillars(t) { const out = []; for (let x = t.x0 + 6; x < t.x1 - 4; x += 6) for (const z of [t.z0 + 6, t.z1 - 6]) out.push([x, z, t.h * 0.9]); return out; }
export const KHAFRE_TEMPLE = { x0: KHAFRE.x - 26, x1: KHAFRE.x + 26, z0: KHAFRE.z + KHAFRE.w / 2 + 2, z1: KHAFRE.z + KHAFRE.w / 2 + 24, h: 4 };

function pyramidSolid(kind, p) { return { kind, shape: "pyramid", x: p.x, z: p.z, w: p.w, h: p.h }; }

function templeSolids() {
  const k = TEMPLE.s;
  return templeUnitSolids().map((b) => {
    const o = { ...b, x: tx(b.x), z: tz(b.z), w: b.w * k, d: b.d * k, h: b.h * k };
    if (b.y0) o.y0 = b.y0 * k;
    return o;
  });
}
function templeUnitSolids() {
  const T = TEMPLE, X = T.x, g = T.gate / 2, out = [];
  for (const p of T.pylons) {
    // each tower in four tiers that step in with the batter of its outer walls
    const inset = p.h * 0.11;
    for (const side of [-1, 1]) {
      const inner = X + side * g, outer = X + side * p.half;
      for (let k = 0; k < 4; k++) {
        const y0 = (p.h * k) / 4, y1 = (p.h * (k + 1)) / 4, s = (inset * k) / 4;
        const a = Math.min(inner, outer - side * s), b = Math.max(inner, outer - side * s);
        out.push(box("giza-pylon", a, b, p.z0 + s * 0.5, p.z1 - s * 0.5, y1, y0));
      }
    }
    out.push(box("giza-pylon", X - g, X + g, p.z0, p.z1, p.top, p.lintel));          // lintel over the gateway
    if (p.flags) for (const fx of [-31, -17, 17, 31]) out.push(box("giza-flagpole", X + fx - 0.5, X + fx + 0.5, p.z0 - 1.6, p.z0 - 0.6, 43.4));
  }
  const C = T.court, H = T.hall;
  for (const side of [-1, 1]) {
    out.push(box("giza-wall", Math.min(X + side * 36, X + side * 38), Math.max(X + side * 36, X + side * 38), C.z0, C.z1, C.wallH));
    out.push(box("giza-wall", Math.min(X + side * H.wall, X + side * (H.wall + 2)), Math.max(X + side * H.wall, X + side * (H.wall + 2)), H.z0, H.z1, 17.5));
  }
  // hypostyle hall: nave columns (shaft, flaring capital), architraves along each row
  const B = H.big, S = H.small;
  for (const side of [-1, 1]) {
    const cx = X + side * H.nave;
    for (const z of H.rows) {
      out.push(box("giza-column", cx - 1.85, cx + 1.85, z - 1.85, z + 1.85, B.shaft));
      out.push(box("giza-column", cx - 2.6, cx + 2.6, z - 2.6, z + 2.6, B.shaft + 1.7, B.shaft));
      out.push(box("giza-column", cx - 3.3, cx + 3.3, z - 3.3, z + 3.3, B.abacus, B.shaft + 1.7));
    }
    out.push(box("giza-architrave", cx - 1.5, cx + 1.5, H.z0, H.z1, B.arch, B.abacus));
    for (const a of H.aisles) for (const z of H.rows) out.push(box("giza-column", X + side * a - 1.35, X + side * a + 1.35, z - 1.35, z + 1.35, S.roof0));
    // the side aisles' roof
    const r0 = X + side * (H.nave + 4.6), r1 = X + side * H.wall;
    out.push(box("giza-roof", Math.min(r0, r1), Math.max(r0, r1), H.z0, H.z1, S.roof1, S.roof0));
  }
  // the lone column of Taharqa in the court
  const tq = T.taharqa;
  out.push(box("giza-column", tq.x - 1.85, tq.x + 1.85, tq.z - 1.85, tq.z + 1.85, B.shaft));
  out.push(box("giza-column", tq.x - 2.6, tq.x + 2.6, tq.z - 2.6, tq.z + 2.6, B.shaft + 1.7, B.shaft));
  out.push(box("giza-column", tq.x - 3.3, tq.x + 3.3, tq.z - 3.3, tq.z + 3.3, B.abacus, B.shaft + 1.7));
  // the avenue of ram-headed sphinxes
  for (const zr of ramPositions()) for (const side of [-1, 1]) {
    const x = X + side * T.rams.off;
    out.push(box("giza-ram", x - 1.2, x + 1.2, zr - 2.8, zr + 2.8, 3.4));
  }
  for (const o of osirides()) out.push(localBox("giza-osiride", o, OSIRIDE_BOX));
  return out;
}
export function ramPositions() { const R = TEMPLE.rams; return Array.from({ length: R.n }, (_, i) => R.z0 + ((R.z1 - R.z0) * i) / (R.n - 1)); }

// obelisks: a tapering shaft in three tiers and its pyramidion
function obeliskSolids() {
  const out = [];
  for (const o of OBELISKS) {
    const top = o.b * 0.66, shaftH = o.h * 0.92;
    for (let k = 0; k < 3; k++) {
      const y0 = (shaftH * k) / 3, half = (o.b + (top - o.b) * (k / 3)) / 2;
      out.push(box("giza-obelisk", o.x - half, o.x + half, o.z - half, o.z + half, (shaftH * (k + 1)) / 3, y0));
    }
    out.push(box("giza-obelisk", o.x - top / 2, o.x + top / 2, o.z - top / 2, o.z + top / 2, o.h, shaftH));
  }
  return out;
}

// the mastaba field west of Khufu (real) is north of it here
export function mastabas() {
  const out = [];
  let s = 31;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 7; i++) for (let j = 0; j < 5; j++) {
    const v = r();
    if (v < 0.18) continue;
    const x = 124 + i * 24 + (r() - 0.5) * 3, z = -545 - j * 19, w = 15 + r() * 4, d = 8 + r() * 3;
    out.push({ x, z, w, d, h: 4.2 + r() * 2.4 });
  }
  return out;
}

export const LANDMARKS = [
  // the plateau: a low shelf of rock and sand over everything north of
  // the village (no streets, lamps or traffic out here)
  box("giza-plateau", -1100, 1100, PLATEAU.edge - 1300, PLATEAU.edge, PLATEAU.h, 0, 0),
  box("giza-nile", -1100, 1100, NILE.z0, NILE.z1, 0.05, 0, 10),
  pyramidSolid("giza-khufu", KHUFU), pyramidSolid("giza-khafre", KHAFRE), pyramidSolid("giza-menkaure", MENKAURE),
  ...QUEENS.flatMap((q) => (q.steps ? steppedQueen(q).map((s) => box("giza-queen", q.x - s.r, q.x + s.r, q.z - s.r, q.z + s.r, s.y1, s.y0)) : [pyramidSolid("giza-queen", q)])),
  box("giza-temple-ruin", KHUFU.x - 22, KHUFU.x + 22, KHUFU.z + KHUFU.w / 2 + 2, KHUFU.z + KHUFU.w / 2 + 20, 1.2),   // Khufu's basalt pavement
  ...ruinWalls(KHAFRE_TEMPLE).map(([x0, x1, z0, z1, h]) => box("giza-temple-ruin", x0, x1, z0, z1, h)),   // Khafre's mortuary temple
  ...mastabas().map((m) => box("giza-mastaba", m.x - m.w / 2, m.x + m.w / 2, m.z - m.d / 2, m.z + m.d / 2, m.h)),
  ...SPHINX_BOXES.map((b) => localBox("giza-sphinx", { x: SPHINX.x, z: SPHINX.rump, rot: 0, s: SPHINX.s }, b)),
  localBox("giza-sphinx", { x: SPHINX.x, z: SPHINX.rump, rot: 0, s: SPHINX.s }, [-2, 2, 71, 72.4, 4.6]),   // the Dream Stela between the paws
  ...LEDGES.map(([x0, x1, z0, z1]) => box("giza-ledge", x0, x1, z0, z1, 4)),
  ...[SPHINX_TEMPLE, VALLEY_TEMPLE].flatMap((t) => ruinWalls(t).map(([x0, x1, z0, z1, h]) => box("giza-temple-ruin", x0, x1, z0, z1, h))),
  // granite pillars in the Valley Temple's hall
  ...templePillars(VALLEY_TEMPLE).map(([x, z, h]) => box("giza-temple-ruin", x - 0.7, x + 0.7, z - 0.7, z + 0.7, h)),
  ...templePillars(SPHINX_TEMPLE).map(([x, z, h]) => box("giza-temple-ruin", x - 0.7, x + 0.7, z - 0.7, z + 0.7, h)),
  ...templeSolids(),
  ...obeliskSolids(),
  ...STATUES.flatMap((st) => GOD_BOXES[st.god].map((b) => localBox(`giza-${st.god}`, st, b))),
  ...ankhSolids(),
  ...sunDiskSolids(),
  ...KHEPRI_BOXES.map((b) => localBox("giza-khepri", KHEPRI, b)),
  // the village mosque and its minaret
  box("giza-mosque", MOSQUE.x - 11, MOSQUE.x + 11, MOSQUE.z - 11, MOSQUE.z + 11, 12, 0, 3),
  box("giza-mosque", MOSQUE.x - 8, MOSQUE.x + 8, MOSQUE.z - 8, MOSQUE.z + 8, 22.8, 12),
  box("giza-minaret", MOSQUE.minaret.x - 2.6, MOSQUE.minaret.x + 2.6, MOSQUE.minaret.z - 2.6, MOSQUE.minaret.z + 2.6, MOSQUE.minaret.h, 0, 3),
];

// ---------------------------------------------------------------- geometry
// Everything drawn is built here from the constants above, as plain
// BufferGeometry sorted by material, so the Node tests can check it
// against the solids without a browser. `THREE` is passed in.
export function buildGiza(THREE) {
  const bins = {};
  const stack = [new THREE.Matrix4()];
  const cur = () => stack[stack.length - 1];
  const col = new THREE.Color();
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3();
  // add a geometry under a material key, in the current frame, with a
  // vertex colour; `tile` (m) projects box UVs in world metres
  function add(key, geo, color = 0xffffff, tile = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(cur());
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    g.computeVertexNormals();
    const n = g.attributes.position.count, p = g.attributes.position.array;
    if (tile) {
      const uv = new Float32Array(n * 2);
      for (let i = 0; i < n; i += 3) {
        _a.fromArray(p, 3 * i); _b.fromArray(p, 3 * i + 3); _c.fromArray(p, 3 * i + 6);
        _n.subVectors(_b, _a).cross(_c.clone().sub(_a));
        const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z);
        for (let k = 0; k < 3; k++) {
          const x = p[3 * (i + k)], y = p[3 * (i + k) + 1], z = p[3 * (i + k) + 2];
          const [u, v] = ay >= ax && ay >= az ? [x, z] : ax >= az ? [z, y] : [x, y];
          uv[2 * (i + k)] = u / tile; uv[2 * (i + k) + 1] = v / tile;
        }
      }
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    } else if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    col.set(color);
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[3 * i] = col.r; c[3 * i + 1] = col.g; c[3 * i + 2] = col.b; }
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    (bins[key] ??= []).push(g);
    geo.dispose?.();
  }
  // draw inside a local frame: translate (x, y, z), turn rotY, scale s
  function frame(x, y, z, rotY, s, fn) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY), new THREE.Vector3(s, s, s));
    stack.push(cur().clone().multiply(m)); fn(); stack.pop();
  }
  const G = geoKit(THREE);

  drawPlateauProps(G, add);
  drawPyramids(G, add, THREE);
  drawSphinx(G, add, THREE, frame);
  // the temple, scaled about Pylon I's gateway
  frame(TEMPLE.x * (1 - TEMPLE.s), 0, TEMPLE.anchor * (1 - TEMPLE.s), 0, TEMPLE.s, () => {
    drawTemple(G, add, THREE, frame);
    for (const o of osirides()) frame(o.x, 0, o.z, (o.rot * Math.PI) / 2, 1, () => drawOsiride(G, add, THREE));
  });
  drawObelisks(G, add, THREE);
  const DRAW = { bastet: drawBastet, anubis: drawAnubis, horus: drawHorus, tut: drawTut };
  for (const st of STATUES) frame(st.x, 0, st.z, (st.rot * Math.PI) / 2, st.s, () => DRAW[st.god](G, add, THREE));
  frame(ANKH.x, 0, ANKH.z, (ANKH.rot * Math.PI) / 2, ANKH.s, () => drawAnkh(G, add, THREE));
  drawRa(G, add, THREE);
  frame(KHEPRI.x, 0, KHEPRI.z, (KHEPRI.rot * Math.PI) / 2, KHEPRI.s, () => drawKhepri(G, add, THREE));
  drawMosque(G, add, THREE);
  drawCauseway(G, add, THREE);

  // merge each material's pieces into one geometry (one draw call)
  const out = {};
  for (const [key, list] of Object.entries(bins)) {
    let n = 0; for (const g of list) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), cl = new Float32Array(n * 3);
    let o = 0;
    for (const g of list) {
      pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
      uv.set(g.attributes.uv.array, o * 2); cl.set(g.attributes.color.array, o * 3);
      o += g.attributes.position.count; g.dispose();
    }
    const m = new THREE.BufferGeometry();
    m.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    m.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    m.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    m.setAttribute("color", new THREE.BufferAttribute(cl, 3));
    m.computeBoundingSphere();
    out[key] = m;
  }
  return out;
}

// Primitive shapes, each a fresh BufferGeometry in metres.
function geoKit(THREE) {
  // convex solid from faces (lists of 3 or 4 corners), each face turned to face away from `centre`
  function polys(faces, centre) {
    const pos = [];
    const v = (p) => new THREE.Vector3(p[0], p[1], p[2]);
    for (let f of faces) {
      const a = v(f[0]), b = v(f[1]), c = v(f[2]);
      const n = b.clone().sub(a).cross(c.clone().sub(a));
      const mid = f.reduce((m, p) => m.add(v(p)), new THREE.Vector3()).divideScalar(f.length);
      if (n.dot(mid.sub(v(centre))) < 0) f = [...f].reverse();
      for (let i = 1; i < f.length - 1; i++) pos.push(...f[0], ...f[i], ...f[i + 1]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }
  return {
    polys,
    // box by extent; y0 at the bottom
    box: (x0, x1, y0, y1, z0, z1) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2),
    // box by centre and size (y = bottom)
    cbox: (x, y, z, w, h, d) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z),
    // a block whose top is smaller: bottom [x0,x1]x[z0,z1] at y0, top inset by ix0/ix1/iz0/iz1 at y1
    frustum(x0, x1, z0, z1, y0, y1, ix0, ix1, iz0, iz1) {
      const b = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]];
      const t = [[x0 + ix0, y1, z0 + iz0], [x1 - ix1, y1, z0 + iz0], [x1 - ix1, y1, z1 - iz1], [x0 + ix0, y1, z1 - iz1]];
      const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
      return polys([b, t, [b[0], b[1], t[1], t[0]], [b[1], b[2], t[2], t[1]], [b[2], b[3], t[3], t[2]], [b[3], b[0], t[0], t[3]]], c);
    },
    // square pyramid on (x, z), base w, apex h; cut: flat top at that height
    pyramid(x, z, w, h, cut = h, y0 = 0) {
      const r = w / 2, rc = r * (1 - cut / h);
      const b = [[x - r, y0, z - r], [x + r, y0, z - r], [x + r, y0, z + r], [x - r, y0, z + r]];
      const c = [x, (y0 + cut) / 3, z];
      if (cut >= h - 1e-6) { const a = [x, h, z]; return polys([[b[0], b[1], a], [b[1], b[2], a], [b[2], b[3], a], [b[3], b[0], a]], c); }
      const t = [[x - rc, cut, z - rc], [x + rc, cut, z - rc], [x + rc, cut, z + rc], [x - rc, cut, z + rc]];
      return polys([t, [b[0], b[1], t[1], t[0]], [b[1], b[2], t[2], t[1]], [b[2], b[3], t[3], t[2]], [b[3], b[0], t[0], t[3]]], c);
    },
    // a slice of a pyramid's faces between heights y0 and y1, pushed out by `out` (casing)
    pyramidBand(x, z, w, h, y0, y1, out = 0) {
      const r0 = (w / 2) * (1 - y0 / h) + out, r1 = (w / 2) * (1 - y1 / h) + out;
      const b = [[x - r0, y0, z - r0], [x + r0, y0, z - r0], [x + r0, y0, z + r0], [x - r0, y0, z + r0]];
      const t = r1 > 0.01 ? [[x - r1, y1, z - r1], [x + r1, y1, z - r1], [x + r1, y1, z + r1], [x - r1, y1, z + r1]] : null;
      const c = [x, (y0 + y1) / 2, z];
      if (!t) { const a = [x, y1, z]; return polys([[b[0], b[1], a], [b[1], b[2], a], [b[2], b[3], a], [b[3], b[0], a]], c); }
      return polys([[b[0], b[1], t[1], t[0]], [b[1], b[2], t[2], t[1]], [b[2], b[3], t[3], t[2]], [b[3], b[0], t[0], t[3]]], c);
    },
    cyl: (rTop, rBot, h, seg = 16, open = false) => new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open).translate(0, h / 2, 0),
    // cylinder between two points
    rod(a, b, r0, r1 = r0, seg = 10) {
      const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
      const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1);
      g.translate(0, L / 2, 0);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
      return g.translate(A.x, A.y, A.z);
    },
    // ellipsoid at (x, y, z) with radii, optional tilt about x
    ell(x, y, z, rx, ry, rz, tiltX = 0, seg = 20) {
      const g = new THREE.SphereGeometry(1, seg, Math.max(8, seg * 0.6 | 0));
      g.scale(rx, ry, rz); if (tiltX) g.rotateX(tiltX);
      return g.translate(x, y, z);
    },
    lathe: (pts, seg = 24) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg),
    // a side profile [[z, y]...] extruded across x (width w, centred), rounded edges
    side(profile, w, bevel = 0.8, curve = 6) {
      const s = new THREE.Shape(); s.moveTo(profile[0][0], profile[0][1]);
      for (const [a, b] of profile.slice(1)) s.lineTo(a, b);
      const depth = Math.max(0.1, w - 2 * bevel);
      const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: curve });
      g.translate(0, 0, -depth / 2); g.rotateY(-Math.PI / 2);   // shape x -> world z, depth -> world x
      return g;
    },
    // a front outline [[x, y]...] extruded along z (depth d, from z0)
    front(outline, d, z0 = 0, bevel = 0.4, holes = []) {
      const s = new THREE.Shape(); s.moveTo(outline[0][0], outline[0][1]);
      for (const [a, b] of outline.slice(1)) s.lineTo(a, b);
      for (const h of holes) s.holes.push(h);
      const depth = Math.max(0.05, d - 2 * bevel);
      const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 24 });
      return g.translate(0, 0, z0 + bevel);
    },
    torus: (R, r, arc = Math.PI * 2, seg = 32, rseg = 8) => new THREE.TorusGeometry(R, r, rseg, seg, arc),
    cone: (r, h, seg = 12) => new THREE.ConeGeometry(r, h, seg).translate(0, h / 2, 0),
  };
}

// ---------------------------------------------------------------- colours
const C = {
  lime: 0xd6c09a, limeDark: 0xbfa47c, casing: 0xeee3cc, granite: 0xb46e5e, graniteDark: 0x8e4f45,
  sand: 0xdcc39b, sandDark: 0xc5a77c, sphinx: 0xd2b386, sphinxHead: 0xdcc29a,
  gold: 0xffffff, black: 0x17161a, bronze: 0x5a4632, horus: 0x6f6a66,
  red: 0xa8342a, white: 0xeee6d2, lapis: 0x23439c, turquoise: 0x2aa198, sunRed: 0xd4482a,
  paintBlue: 0x2f5f9a, paintRed: 0xa8432e, paintYellow: 0xd9b24a, paintGreen: 0x4f8a5a,
};

// ---------------------------------------------------------------- plateau props
function drawPlateauProps(G, add) {
  // Sphinx Temple and Valley Temple: ruined walls of big limestone and granite blocks
  for (const t of [SPHINX_TEMPLE, VALLEY_TEMPLE, KHAFRE_TEMPLE]) {
    for (const [x0, x1, z0, z1, h] of ruinWalls(t)) add("sand", G.box(x0, x1, 0, h, z0, z1), C.sandDark, 6);
    add("sand", G.box(t.x0 + WALL, t.x1 - WALL, 0, 0.6, t.z0 + WALL, t.z1 - WALL), 0xbfae91, 6);
    if (t !== KHAFRE_TEMPLE) for (const [x, z, h] of templePillars(t)) add("granite", G.cbox(x, 0, z, 1.4, h, 1.4), C.graniteDark, 0);
  }
  // the quarry walls round the Sphinx
  for (const [x0, x1, z0, z1] of LEDGES)
    add("sphinx", G.frustum(x0, x1, z0, z1, 0, 4, 0.4, 0.4, 0.4, 0.4), 0xc9ac80, 8);
  // basalt pavement of Khufu's mortuary temple, Khafre's temple walls
  // (dark grey: the sand texture darkens the tint, and a darker one read as a black hole in the ground)
  add("sand", G.box(KHUFU.x - 22, KHUFU.x + 22, 0, 1.2, KHUFU.z + KHUFU.w / 2 + 2, KHUFU.z + KHUFU.w / 2 + 20), 0x77716a, 6);
  // mastabas: flat-topped tombs with sloping walls
  for (const m of mastabas()) add("sand", G.frustum(m.x - m.w / 2, m.x + m.w / 2, m.z - m.d / 2, m.z + m.d / 2, 0, m.h, 0.7, 0.7, 0.7, 0.7), 0xd4b98e, 6);
}

// ---------------------------------------------------------------- pyramids
function drawPyramids(G, add) {
  // Khufu: stepped core up to the missing summit, a few casing stones
  // left at the foot, the mast that marks its original apex
  const K = KHUFU;
  add("lime", G.pyramid(K.x, K.z, K.w, K.h, K.top), C.lime, 16);
  add("casing", G.pyramidBand(K.x, K.z, K.w, K.h, 0, 1.6, 0.3), C.casing, 8);
  add("sand", G.cyl(0.25, 0.3, K.h - K.top).translate(K.x, K.top, K.z), 0x6b5a45, 0);
  // the entrance on its north face (game east): the gable of chevron blocks
  add("sand", G.polys([[[K.x + 76.6, 30, K.z - 4], [K.x + 76.6, 30, K.z + 4], [K.x + 74.3, 33, K.z]], [[K.x + 76.6, 30, K.z - 4], [K.x + 76.6, 30, K.z + 4], [K.x + 77.4, 29, K.z]]], [K.x, 30, K.z]), 0x7a6a55, 4);
  // Khafre: stepped core, and the smooth casing still on its top
  const F = KHAFRE, yc = F.h * F.cap;
  add("lime", G.pyramidBand(F.x, F.z, F.w, F.h, 0, yc), C.limeDark, 16);
  add("casing", G.pyramidBand(F.x, F.z, F.w, F.h, yc, F.h, 0.6), C.casing, 8);
  add("casing", G.pyramidBand(F.x, F.z, F.w, F.h, yc - 0.6, yc, 0.6), 0xd8cbb0, 8);
  // Menkaure: red granite casing on its lowest courses, and the gash
  // a 12th-century sultan cut into its north face (game east)
  const M = MENKAURE, yg = M.h * M.granite;
  add("granite", G.pyramidBand(M.x, M.z, M.w, M.h, 0, yg, 0.3), C.granite, 4.4);
  add("lime", G.pyramidBand(M.x, M.z, M.w, M.h, yg, M.h), C.lime, 16);
  const gx = (y) => M.x + (M.w / 2) * (1 - y / M.h) + 0.12;
  add("sand", G.polys([[[gx(2), 2, M.z - 3.5], [gx(2), 2, M.z + 3.5], [gx(22), 22, M.z + 1.5], [gx(22), 22, M.z - 1.5]]], [M.x, 10, M.z]), 0x8b7558, 4);
  // queens' pyramids (the one with steps shows its core)
  for (const q of QUEENS) {
    if (q.steps) {
      for (const st of steppedQueen(q)) add("lime", G.frustum(q.x - st.r, q.x + st.r, q.z - st.r, q.z + st.r, st.y0, st.y1, 0.6, 0.6, 0.6, 0.6), C.limeDark, 16);
    } else add("lime", G.pyramid(q.x, q.z, q.w, q.h), C.lime, 16);
  }
}

// ---------------------------------------------------------------- the Great Sphinx
function drawSphinx(G, add, THREE, frame) {
  frame(SPHINX.x, 0, SPHINX.rump, 0, SPHINX.s, () => {
    // lion body, side profile (local z from the rump, y up)
    const body = [[1.2, 0], [0.4, 4], [0.8, 8.4], [3, 11.4], [8, 12.4], [18, 12.6], [30, 13.0], [40, 13.9], [50, 15.6], [57, 16.6], [62.5, 16.2], [66.5, 13.0], [68.4, 8.5], [68.6, 0]];
    add("sphinx", G.side(body, 20.6, 1.2), C.sphinx, 12);
    // haunches (the folded hind legs) with the hind paws, and the tail
    // curled along its right hip
    for (const s of [-1, 1]) {
      add("sphinx", G.ell(s * 10.6, 5.0, 11.5, 2.2, 5.4, 10.4), C.sphinx, 12);
      add("sphinx", G.ell(s * 10.2, 1.3, 22.5, 2.0, 1.4, 3.6), C.sphinx, 12);
    }
    add("sphinx", G.torus(9.8, 0.55, Math.PI * 0.55, 20, 6).rotateX(-Math.PI / 2).rotateY(Math.PI * 0.62).translate(-1.4, 1.2, 12), 0xc4a576, 0);
    // forelegs and paws stretched forward
    const leg = [[57.5, 0], [57.5, 6.6], [63, 7.0], [80, 6.4], [88, 5.6], [91.2, 3.8], [91.8, 0]];
    for (const s of [-1, 1]) {
      add("sphinx", G.side(leg, 5.8, 0.6).translate(s * 6, 0, 0), C.sphinx, 12);
      for (const t of [-1.4, 0, 1.4]) add("sphinx", G.box(s * 6 + t - 0.12, s * 6 + t + 0.12, 0, 2.6, 90.6, 92.0), 0x9e8360, 0);
    }
    // the Dream Stela between the paws
    add("granite", G.box(-1.8, 1.8, 0, 3.9, 71.2, 72.2), 0x9a7f74, 2);
    add("granite", G.cyl(1.8, 1.8, 1.0, 16).rotateX(Math.PI / 2).translate(0, 3.9, 71.2 + 0.5), 0x9a7f74, 2);
    // the nemes headdress (front outline), its lappets on the chest
    const nemes = [
      [0, 24.8], [3.6, 24.6], [4.9, 23.4], [7.1, 18.8], [7.0, 17.4], [5.6, 16.8], [5.6, 10.8], [3.0, 10.5], [3.1, 16.2], [3.5, 21.6],
      [-3.5, 21.6], [-3.1, 16.2], [-3.0, 10.5], [-5.6, 10.8], [-5.6, 16.8], [-7.0, 17.4], [-7.1, 18.8], [-4.9, 23.4], [-3.6, 24.6],
    ];
    add("nemes", G.front(nemes, 9.2, 60.6, 0.5), C.sphinxHead, 4.4);
    // the headband over the brow
    add("nemes", G.box(-3.6, 3.6, 21.5, 22.4, 69.6, 70.6), 0xc8ab80, 4.4);
    // the face: skull, brow, eye sockets, the broken nose, mouth, chin, ears
    add("sphinx", G.ell(0, 18.6, 67.8, 3.25, 3.9, 3.2), C.sphinxHead, 12);
    add("sphinx", G.box(-3.0, 3.0, 19.9, 20.7, 69.6, 70.9), C.sphinxHead, 12);
    for (const s of [-1, 1]) {
      add("paint", G.ell(s * 1.35, 19.35, 70.75, 0.95, 0.3, 0.2), 0x6b5237);    // the deep-set eyes
      add("sphinx", G.ell(s * 3.6, 18.9, 66.6, 0.55, 1.4, 1.0), C.sphinxHead, 12);  // ears
    }
    add("sphinx", G.box(-0.7, 0.7, 17.4, 19.6, 70.4, 71.3), 0xc9aa7f, 12);       // what is left of the nose
    add("paint", G.box(-1.2, 1.2, 16.35, 16.6, 70.55, 71.0), 0x6b553e);          // mouth
    add("sphinx", G.ell(0, 15.5, 69.2, 1.6, 1.0, 1.4), C.sphinxHead, 12);       // chin
    add("sphinx", G.cyl(4.2, 5.0, 4.0, 18).translate(0, 13, 64.5), C.sphinx, 12); // neck
  });
}

// ---------------------------------------------------------------- the temple
function drawTemple(G, add, THREE, frame) {
  const T = TEMPLE, X = T.x, g = T.gate / 2;
  for (const p of T.pylons) {
    const inset = p.h * 0.11;
    for (const side of [-1, 1]) {
      const inner = X + side * g, outer = X + side * p.half;
      const x0 = Math.min(inner, outer), x1 = Math.max(inner, outer);
      const ix0 = side < 0 ? inset : 0, ix1 = side > 0 ? inset : 0;
      add("sand", G.frustum(x0, x1, p.z0, p.z1, 0, p.h - 1.8, ix0 * (p.h - 1.8) / p.h, ix1 * (p.h - 1.8) / p.h, inset * 0.5 * (p.h - 1.8) / p.h, inset * 0.5 * (p.h - 1.8) / p.h), C.sand, 8);
      // cavetto cornice and torus moulding
      const t0 = p.h - 1.8, ins = inset * t0 / p.h;
      add("sand", G.frustum(x0 + ix0 * t0 / p.h - (side < 0 ? 0.3 : 0), x1 - ix1 * t0 / p.h + (side > 0 ? 0.3 : 0), p.z0 + ins * 0.5, p.z1 - ins * 0.5, t0, t0 + 0.5, 0, 0, 0, 0), 0xc9ad84, 8);
      add("sand", G.frustum(x0 + ix0 * t0 / p.h - (side < 0 ? 0.3 : 0), x1 - ix1 * t0 / p.h + (side > 0 ? 0.3 : 0), p.z0 + ins * 0.5, p.z1 - ins * 0.5, t0 + 0.5, p.h, side < 0 ? -0.6 : 0, side > 0 ? -0.6 : 0, -0.6, -0.6), C.sand, 8);
      // vertical niches for flagpoles (darker strips), on the north face
      if (p.flags) for (const fx of [17, 31]) {
        const nx = X + side * fx, fz = (y) => p.z0 + (inset * 0.5 * y) / p.h - 0.05;
        add("paint", G.polys([[[nx - 0.9, 0.2, fz(0)], [nx + 0.9, 0.2, fz(0)], [nx + 0.9, p.h - 3, fz(p.h - 3)], [nx - 0.9, p.h - 3, fz(p.h - 3)]]], [nx, 10, p.z0 + 5]), 0x9b8360);
        add("wood", G.cyl(0.35, 0.45, 42, 8).translate(nx, 0, p.z0 - 1.1), 0x7a5a36, 0);
        add("gold", G.cone(0.5, 1.4, 8).translate(nx, 42, p.z0 - 1.1), 0xffffff, 0);
      }
    }
    // the gateway: its lintel with cornice
    add("sand", G.box(X - g, X + g, p.lintel, p.top - 1.6, p.z0, p.z1), C.sand, 8);
    add("sand", G.frustum(X - g, X + g, p.z0, p.z1, p.top - 1.6, p.top, -0.6, -0.6, -0.7, -0.7), 0xd2b98f, 8);
    // jambs (granite door frames on the gateway's inner faces)
    // granite door frames lining the gateway (they stand 0.3 m proud of its walls)
    for (const side of [-1, 1]) add("granite", G.box(Math.min(X + side * g, X + side * (g - 0.3)), Math.max(X + side * g, X + side * (g - 0.3)), 0, p.lintel, p.z0 + inset * 0.5, p.z1 - inset * 0.5), C.graniteDark, 4);
  }
  // court walls and the hall's side walls, the hall's floor
  const Cc = T.court, H = T.hall;
  for (const side of [-1, 1]) {
    add("sand", G.box(Math.min(X + side * 36, X + side * 38), Math.max(X + side * 36, X + side * 38), 0, Cc.wallH, Cc.z0, Cc.z1), C.sand, 8);
    add("sand", G.box(Math.min(X + side * H.wall, X + side * (H.wall + 2)), Math.max(X + side * H.wall, X + side * (H.wall + 2)), 0, 17.5, H.z0, H.z1), C.sand, 8);
  }
  add("sand", G.box(X - 38, X + 38, 0, 0.35, Cc.z0, H.z1 + 10), 0xcdb894, 6);
  // columns: painted shafts, papyrus capitals, abaci, architraves
  const B = H.big, S = H.small;
  const bigColumn = (x, z) => {
    add("sand", G.cyl(2.4, 2.6, 0.7, 24).translate(x, 0, z), C.sandDark, 6);
    add("column", G.cyl(B.r * 0.92, B.r, B.shaft, 24, true).translate(x, 0, z), 0xffffff, 0);
    add("capital", G.lathe([[B.r * 0.92, 0], [2.05, 0.5], [2.55, 1.5], [3.0, 2.4], [3.28, 3.2], [3.3, B.cap - B.shaft], [0, B.cap - B.shaft]], 24).translate(x, B.shaft, z), 0xffffff, 0);
    add("sand", G.cbox(x, B.cap, z, 3.0, B.abacus - B.cap, 3.0), C.sand, 6);
  };
  for (const side of [-1, 1]) {
    const cx = X + side * H.nave;
    for (const z of H.rows) bigColumn(cx, z);
    add("sand", G.box(cx - 1.45, cx + 1.45, B.abacus, B.arch, H.z0, H.z1), C.sand, 8);
    for (const a of H.aisles) for (const z of H.rows) {
      const x = X + side * a;
      add("column", G.cyl(S.r * 0.94, S.r, S.shaft, 16, true).translate(x, 0, z), 0xffffff, 0);
      add("capital", G.lathe([[S.r * 0.94, 0], [1.65, 0.6], [1.7, 1.0], [1.35, 1.7], [0.9, S.roof0 - S.shaft - 0.3], [0, S.roof0 - S.shaft - 0.3]], 16).translate(x, S.shaft, z), 0xdac39a, 0);
      add("sand", G.cbox(x, S.roof0 - 0.3, z, 2.4, 0.3, 2.4), C.sand, 6);
    }
    const r0 = X + side * (H.nave + 4.6), r1 = X + side * H.wall;
    add("sand", G.box(Math.min(r0, r1), Math.max(r0, r1), S.roof0, S.roof1, H.z0, H.z1), 0xc8b089, 8);
  }
  bigColumn(T.taharqa.x, T.taharqa.z);
  // the avenue of ram-headed sphinxes (criosphinxes) before Pylon I
  for (const zr of ramPositions()) for (const side of [-1, 1]) {
    // a criosphinx as at Karnak: a lion lying on a moulded pedestal, a ram's
    // head with horns curling down round the ears and a striped wig whose
    // lappets fall on the chest, the king standing between the paws
    // (all inside its 2.4 x 5.6 x 3.4 m solid)
    frame(X + side * T.rams.off, 0, zr, 0, 1, () => {
      const RAM = 0xe3caa0, SHADE = 0xcfb388;
      add("sand", G.box(-1.15, 1.15, 0, 0.62, -2.75, 2.75), C.sandDark, 6);
      add("sand", G.frustum(-1.15, 1.15, -2.75, 2.75, 0.62, 0.8, -0.04, -0.04, -0.04, -0.04), 0xd9c39a, 0);   // the cornice
      // the lion: back and chest in profile, the haunches, the forelegs and paws
      add("sphinx", G.side([[-2.5, 0.8], [-2.58, 1.5], [-2.25, 2.1], [-1.4, 2.28], [-0.2, 2.32], [0.75, 2.5], [1.25, 2.38], [1.42, 1.7], [1.36, 0.8]], 1.6, 0.4, 4), RAM, 2);
      for (const sd of [-1, 1]) {
        add("sphinx", G.ell(sd * 0.72, 1.42, -1.55, 0.36, 0.62, 0.95), RAM, 2);                       // haunch
        add("sphinx", G.ell(sd * 0.6, 0.98, -0.5, 0.3, 0.2, 0.62), SHADE, 2);                         // the hind paw tucked under
        add("sphinx", G.box(sd * 0.42 - 0.2, sd * 0.42 + 0.2, 0.8, 1.12, 1.0, 2.45), RAM, 2);          // foreleg
        add("sphinx", G.ell(sd * 0.42, 0.98, 2.5, 0.24, 0.19, 0.27), SHADE, 2);                        // paw
      }
      add("stone", G.torus(0.42, 0.06, Math.PI * 1.1, 12, 5).rotateX(Math.PI / 2).translate(0.62, 0.86, -1.9), SHADE);   // the tail over the hip
      // the wig and its lappets (striped), the ram's head
      add("nemes", G.box(-0.62, 0.62, 1.7, 2.75, 0.85, 1.45), 0xffffff, 0.5);
      for (const sd of [-1, 1]) add("nemes", G.box(sd * 0.42 - 0.17, sd * 0.42 + 0.17, 1.35, 2.35, 1.42, 1.62), 0xffffff, 0.5);
      add("sphinx", G.ell(0, 2.86, 1.25, 0.44, 0.48, 0.66, -0.25), RAM, 2);                          // skull
      add("sphinx", G.ell(0, 2.52, 1.88, 0.27, 0.3, 0.48, -0.45), RAM, 2);                           // the long muzzle
      add("paint", G.ell(0, 2.3, 2.3, 0.12, 0.07, 0.06), 0x6b5237);                                     // nostrils
      for (const sd of [-1, 1]) {
        // horns: a ridged coil curling back and down round each ear
        add("sphinx", G.torus(0.3, 0.11, Math.PI * 1.55, 16, 6).rotateY(Math.PI / 2).rotateX(-0.4).translate(sd * 0.47, 2.92, 1.05), 0xd8bd8e, 2);
        add("sphinx", G.torus(0.16, 0.07, Math.PI * 1.4, 12, 5).rotateY(Math.PI / 2).rotateX(-0.4).translate(sd * 0.56, 2.9, 1.07), 0xbfa274, 2);
        add("sphinx", G.cone(0.1, 0.4, 6).rotateZ(-sd * Math.PI / 2).translate(sd * 0.55, 2.62, 1.2), SHADE, 2);   // ear
        add("paint", G.ell(sd * 0.3, 2.86, 1.62, 0.09, 0.07, 0.05), 0x3a2a1a);                         // eyes
      }
      // the king, small, standing between the paws, arms crossed
      add("plaster", G.cyl(0.16, 0.2, 1.05, 10).translate(0, 0.8, 2.3), 0xe8dcc0);
      add("plaster", G.ell(0, 2.0, 2.3, 0.15, 0.17, 0.15), 0xe8dcc0);
      add("paint", G.cyl(0.13, 0.16, 0.22, 10).translate(0, 2.12, 2.3), C.lapis);
    });
  }
}

// ---------------------------------------------------------------- obelisks
function drawObelisks(G, add) {
  for (const o of OBELISKS) {
    const top = o.b * 0.66, shaftH = o.h * 0.92;
    add("granite", G.frustum(o.x - o.b / 2, o.x + o.b / 2, o.z - o.b / 2, o.z + o.b / 2, 0, shaftH, (o.b - top) / 2, (o.b - top) / 2, (o.b - top) / 2, (o.b - top) / 2), C.granite, o.b);
    add("gold", G.pyramid(o.x, o.z, top, o.h - shaftH, o.h - shaftH, 0).translate(0, shaftH, 0), 0xffffff, 0);
    add("sand", G.box(o.x - o.b / 2 - 0.5, o.x + o.b / 2 + 0.5, 0, 0.6, o.z - o.b / 2 - 0.5, o.z + o.b / 2 + 0.5), C.sandDark, 6);
  }
}

// ---------------------------------------------------------------- Bastet, the cat
// After the Gayer-Anderson cat: sitting upright, slender, gold earring and
// nose ring, a protective eye (udjat) on her chest, a scarab on her head.
function drawBastet(G, add) {
  const y = 3;
  add("sand", G.box(-6, 6, 0, y - 0.5, -6.5, 6.5), 0x2e2a28, 6);
  add("gold", G.box(-6.1, 6.1, y - 0.5, y, -6.6, 6.6), 0xffffff, 0);
  add("bronze", G.ell(0, y + 7.4, -0.8, 3.3, 7.4, 4.2, 0.32), C.bronze);    // the body, leaning back from the chest
  for (const s of [-1, 1]) add("bronze", G.ell(s * 2.4, y + 3.3, -2.3, 1.6, 3.2, 3.5), C.bronze);   // haunches
  add("bronze", G.ell(0, y + 9.6, 2.0, 2.5, 4.2, 2.5), C.bronze);           // breast
  add("bronze", G.cyl(1.7, 1.95, 3.4, 18).translate(0, y + 14.0, 1.4), C.bronze);   // neck
  add("bronze", G.ell(0, y + 18.6, 1.8, 2.3, 2.1, 2.3), C.bronze);          // head
  add("bronze", G.ell(0, y + 17.7, 3.6, 1.0, 0.75, 0.9), C.bronze);         // muzzle
  add("paint", G.ell(0, y + 18.05, 4.45, 0.28, 0.2, 0.16), 0x111111);        // nose
  for (const s of [-1, 1]) {
    add("bronze", G.cone(1.05, 4.2, 14).scale(1, 1, 0.5).rotateZ(-s * 0.22).translate(s * 1.35, y + 19.6, 1.5), C.bronze);  // tall ears
    add("gold", G.ell(s * 0.9, y + 18.95, 3.75, 0.5, 0.26, 0.2), 0xffffff);   // eyes
    add("bronze", G.cyl(0.85, 0.95, 8.8, 14).translate(s * 1.25, y + 0.3, 3.1), C.bronze);  // forelegs
    add("bronze", G.ell(s * 1.35, y + 0.5, 3.8, 0.95, 0.55, 1.2), C.bronze);  // paws
  }
  add("bronze", G.torus(4.6, 0.5, Math.PI * 0.95, 24, 8).rotateX(-Math.PI / 2).rotateY(Math.PI / 2).translate(0, y + 0.5, -1.4), C.bronze); // tail
  add("gold", G.torus(1.95, 0.2, Math.PI * 2, 28, 6).rotateX(Math.PI / 2 - 0.25).translate(0, y + 15.2, 1.5), 0xffffff);   // collar
  add("gold", G.box(-0.6, 0.6, y + 12.6, y + 13.6, 3.85, 4.2), 0xffffff);   // udjat pendant
  add("gold", G.torus(0.45, 0.11, Math.PI * 2, 16, 6).rotateY(Math.PI / 2).translate(-1.75, y + 20.0, 1.6), 0xffffff);      // earring
  add("gold", G.torus(0.24, 0.07, Math.PI * 2, 12, 5).translate(0, y + 17.5, 4.45), 0xffffff);                            // nose ring
  add("gold", G.ell(0, y + 20.6, 2.6, 0.5, 0.18, 0.65), 0xffffff);           // scarab on her head
}

// ---------------------------------------------------------------- Anubis on his shrine
// After the Anubis shrine from Tutankhamun's tomb: a black jackal lying
// on a gilded shrine with carrying poles, gold collar and ears.
function drawAnubis(G, add) {
  add("gold", G.box(-4.6, -2.6, 0, 0.9, -12.5, 12.5), 0xffffff, 0);         // sledge runners
  add("gold", G.box(2.6, 4.6, 0, 0.9, -12.5, 12.5), 0xffffff, 0);
  add("shrine", G.box(-4.5, 4.5, 0.9, 8.3, -11.4, 11.4), 0xffffff, 4);
  add("gold", G.frustum(-4.5, 4.5, -11.4, 11.4, 8.3, 9.4, -0.5, -0.5, -0.5, -0.5), 0xffffff, 0);   // cornice
  for (const s of [-1, 1]) add("wood", G.rod([s * 3, 1.6, -15.2], [s * 3, 1.6, 15.2], 0.32, 0.32, 8), 0x4a2f1c, 0);
  const y = 9.4;
  add("black", G.ell(0, y + 3.0, -3.6, 3.1, 3.0, 8.0), C.black);            // body
  for (const s of [-1, 1]) {
    add("black", G.ell(s * 2.1, y + 2.5, -7.8, 1.2, 2.5, 3.6), C.black);    // haunches
    add("black", G.rod([s * 1.6, y + 0.85, 1.0], [s * 1.6, y + 0.8, 8.6], 0.85, 0.8, 12), C.black);   // forelegs
    add("black", G.ell(s * 1.6, y + 0.6, 9.2, 0.9, 0.55, 1.1), C.black);
    add("black", G.cone(0.85, 3.6, 12).scale(1, 1, 0.45).rotateZ(-s * 0.12).rotateX(-0.12).translate(s * 0.95, y + 12.6, 4.4), C.black); // ears
    add("gold", G.cone(0.55, 2.6, 10).scale(1, 1, 0.2).rotateZ(-s * 0.12).rotateX(-0.12).translate(s * 0.95, y + 12.8, 4.62), 0xffffff);
    add("gold", G.ell(s * 0.78, y + 11.7, 6.45, 0.38, 0.2, 0.2), 0xffffff);   // eyes
  }
  add("black", G.ell(0, y + 4.2, 2.0, 2.5, 2.9, 2.4), C.black);             // chest
  add("black", G.rod([0, y + 5.0, 2.4], [0, y + 10.0, 4.4], 1.5, 1.25, 14), C.black);   // neck
  add("black", G.ell(0, y + 11.0, 5.0, 1.7, 1.6, 1.9), C.black);            // skull
  add("black", G.rod([0, y + 10.7, 6.0], [0, y + 10.1, 10.6], 0.95, 0.35, 12), C.black);  // snout
  add("gold", G.torus(1.6, 0.22, Math.PI * 2, 24, 6).rotateX(Math.PI / 2 - 0.5).translate(0, y + 6.4, 3.0), 0xffffff);   // collar
  add("black", G.rod([0, y + 1.0, -11.0], [0, y - 3.0, -11.75], 0.5, 0.35, 8), C.black);  // tail down the back
}

// ---------------------------------------------------------------- Horus, the falcon
// After the granite falcon at Edfu, wearing the double crown of Upper
// and Lower Egypt (the white crown rising out of the red). An upright
// falcon: hooked beak with its cere, big eyes on the sides of the head
// under a brow ridge, the Eye of Horus markings (the kohl line back from
// the eye and the "tear" down the cheek), a scalloped breast, folded
// wings of layered feathers crossing over the tail, feathered legs and
// talons gripping the plinth's edge. The plinth has a cavetto cornice,
// a torus moulding, columns of hieroglyphs and a cartouche.
// (All inside HORUS_BOXES: plinth to 4, body to 18.4, head and crown to 31.6.)
function drawHorus(G, add, THREE) {
  const y = 4, DARK = 0x4f4a46, MID = 0x625c57, LIGHT = 0x7b746d, LINE = 0x191716;
  // ---- the plinth
  add("stone", G.box(-4, 4, 0, 0.5, -4, 4), 0x5a534e);
  add("granite", G.box(-3.7, 3.7, 0.5, 3.3, -3.7, 3.7), 0xb9aca2, 2.8);
  add("stone", G.frustum(-3.7, 3.7, -3.7, 3.7, 3.3, 4.0, -0.3, -0.3, -0.3, -0.3), 0x6a625c);   // cavetto cornice
  for (const [a, b] of [[[-3.7, 3.3, 3.7], [3.7, 3.3, 3.7]], [[-3.7, 3.3, -3.7], [3.7, 3.3, -3.7]], [[3.7, 3.3, -3.7], [3.7, 3.3, 3.7]], [[-3.7, 3.3, -3.7], [-3.7, 3.3, 3.7]]]) add("stone", G.rod(a, b, 0.14, 0.14, 6), 0x6a625c);  // torus moulding
  add("gold", G.torus(0.62, 0.08, Math.PI * 2, 24, 5).scale(1, 1.55, 1).translate(0, 1.95, 3.74), 0xffffff);   // the cartouche
  add("paint", G.ell(0, 1.95, 3.71, 0.55, 0.88, 0.04), 0x2f3b5a);
  // ---- the body: an egg on its feet, the breast scalloped in rows of feathers
  const prof = [];
  for (let h = 1.2; h <= 14.2 + 1e-9; h += 0.25) {
    const r = h < 2 ? 0.8 + (h - 1.2) * 1.75 : h < 6.5 ? 2.2 + 1.1 * Math.sin(((h - 2) / 4.5) * Math.PI / 2) : 3.3 - 1.7 * ((h - 6.5) / 7.7) ** 1.6;
    prof.push([r, h]);
  }
  const body = G.lathe(prof, 40); body.scale(0.95, 1, 0.9); body.translate(0, y, 0.3); add("stone", body, MID);
  const breast = new THREE.LatheGeometry(prof.filter(([, h]) => h > 3.2 && h < 13.2).map(([r, h]) => new THREE.Vector2(r + 0.06, h)), 24, -0.95, 1.9);
  { const p = breast.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getX(i), p.getZ(i)), h = p.getY(i); const f = 1 + 0.045 * Math.abs(Math.sin(h * 2.4 + Math.abs(Math.sin(a * 5)) * 1.2)); p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f); } }
  breast.scale(0.95, 1, 0.9); breast.translate(0, y, 0.3); add("stone", breast, LIGHT);
  // a leaf (feather) in the side plane: from p0 to p1 (z, y), half width w; extruded t across x
  const feather = (p0, p1, w, t, x, color, bevel = 0.08) => {
    const dz = p1[0] - p0[0], dy = p1[1] - p0[1], L = Math.hypot(dz, dy), uz = dz / L, uy = dy / L, nz = -uy, ny = uz;
    const pts = [];
    for (let i = 0; i <= 10; i++) { const s = i / 10, hw = w * Math.sin(Math.PI * Math.min(1, s * 1.15)) ** 0.5; pts.push([p0[0] + uz * L * s + nz * hw, p0[1] + uy * L * s + ny * hw]); }
    for (let i = 10; i >= 0; i--) { const s = i / 10, hw = w * Math.sin(Math.PI * Math.min(1, s * 1.15)) ** 0.5; pts.push([p0[0] + uz * L * s - nz * hw, p0[1] + uy * L * s - ny * hw]); }
    add("stone", G.side(pts, t, bevel, 2).translate(x, 0, 0), color);
  };
  for (const s of [-1, 1]) {
    // ---- the folded wing: shoulder at the top front, the tip crossing over the tail
    const wing = [[2.3, y + 13.6], [2.4, y + 11.5], [2.0, y + 8.5], [0.9, y + 5.4], [-1.2, y + 2.6], [-3.4, y + 1.0], [-3.9, y + 1.3], [-2.9, y + 5.0], [-2.3, y + 9.5], [-1.9, y + 12.8], [-0.9, y + 14.4], [0.6, y + 14.7], [1.7, y + 14.4]];
    add("stone", G.side(wing, 1.1, 0.35, 4).rotateZ(s * 0.05).translate(s * 2.62, 0, 0), DARK);
    // coverts: three rows of small scalloped feathers over the shoulder
    for (let r = 0; r < 3; r++) for (let k = 0; k < 4 - r; k++) { const z0 = 1.75 - k * 1.0 - r * 0.3, y0 = y + 14.1 - r * 1.05; feather([z0, y0], [z0 - 0.7, y0 - 1.6], 0.32, 0.1, s * (3.06 + 0.03 * r), r % 2 ? MID : LIGHT, 0.03); }
    // the flight feathers, layered: each lower one longer and further out
    for (let k = 0; k < 5; k++) feather([1.7 - k * 0.55, y + 10.6 - k * 0.45], [-1.6 - k * 0.5, y + 2.0 + k * 0.05], 0.62 - k * 0.04, 0.22, s * (3.12 + 0.07 * k), k % 2 ? MID : DARK);
    // ---- feathered legs ("trousers"), scaled feet and talons gripping the cornice
    add("stone", G.ell(s * 1.25, y + 2.0, 1.55, 0.95, 1.5, 1.0), MID);
    add("stone", G.rod([s * 1.25, y + 1.0, 2.0], [s * 1.3, y + 0.2, 2.35], 0.42, 0.38, 10), LIGHT);
    for (const dx of [-0.5, 0, 0.5]) {
      const a = [s * 1.3, y + 0.2, 2.4], b = [s * 1.3 + dx * 0.9, y + 0.12, 3.55], c = [s * 1.3 + dx * 1.05, y - 0.15, 4.0];
      add("stone", G.rod(a, b, 0.2, 0.17, 6), LIGHT);
      add("paint", G.rod(b, c, 0.15, 0.04, 6), LINE);                                   // the claw, hooked over the edge
    }
    add("paint", G.rod([s * 1.3, y + 0.2, 2.2], [s * 1.3, y + 0.05, 1.3], 0.14, 0.04, 6), LINE);    // the hind claw
  }
  // ---- the tail: a fan of five feathers down the back to the plinth
  for (let k = -2; k <= 2; k++) feather([-2.5, y + 7.2], [-3.75 - Math.abs(k) * 0.05, y + 0.15], 0.34, 0.42, k * 0.42, k % 2 ? MID : DARK, 0.06);
  // ---- the head: a broad skull, the neck feathers under it
  const hc = [0, y + 16.6, 1.0], hr = [2.3, 2.3, 2.5];
  add("stone", G.ell(0, y + 15.0, 0.6, 1.9, 1.4, 2.0), MID);
  add("stone", G.ell(hc[0], hc[1], hc[2], hr[0], hr[1], hr[2]), MID);
  // a point on the head's surface in the direction of (x, y, z), pushed out by `out`
  const onHead = (x, yy, z, out = 0.04) => { const d = [(x - hc[0]) / hr[0], (yy - hc[1]) / hr[1], (z - hc[2]) / hr[2]], k = 1 / Math.hypot(...d); return [hc[0] + d[0] * k * hr[0] * (1 + out / 2.3), hc[1] + d[1] * k * hr[1] * (1 + out / 2.3), hc[2] + d[2] * k * hr[2] * (1 + out / 2.3)]; };
  const normalAt = (p) => new THREE.Vector3((p[0] - hc[0]) / hr[0] ** 2, (p[1] - hc[1]) / hr[1] ** 2, (p[2] - hc[2]) / hr[2] ** 2).normalize();
  // a flat disc on the head's surface (eye rings, iris, pupil)
  const disc = (p, r, t, color, key = "paint") => { const g = G.ell(0, 0, 0, r, r, t, 0, 18); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normalAt(p))); add(key, g.translate(...p), color); };
  // a painted line on the head through the given points (just outside the surface)
  const line = (pts, r, color = LINE) => { for (let i = 0; i < pts.length - 1; i++) add("paint", G.rod(onHead(...pts[i], 0.06), onHead(...pts[i + 1], 0.06), r, r * 0.9, 6), color); };
  for (const s of [-1, 1]) {
    const e = onHead(s * 1.6, y + 17.0, 2.45, 0.02);
    disc(e, 0.68, 0.16, LINE);                                                         // the eye's dark rim
    disc(onHead(s * 1.6, y + 17.0, 2.45, 0.1), 0.46, 0.1, 0xb07a20);                    // amber iris
    disc(onHead(s * 1.6, y + 17.0, 2.45, 0.16), 0.22, 0.06, 0x0c0b0b);                  // pupil
    add("stone", G.ell(...onHead(s * 1.45, y + 17.75, 2.6, 0.05), 0.75, 0.24, 0.62), LIGHT);   // the brow ridge over it
    line([[s * 1.95, y + 16.95, 1.95], [s * 2.2, y + 16.85, 1.0], [s * 2.15, y + 16.7, 0.2]], 0.13);        // the kohl line back from the eye
    line([[s * 1.75, y + 16.4, 2.2], [s * 1.95, y + 15.8, 1.9], [s * 2.05, y + 15.2, 1.6]], 0.16);         // the "tear" (malar stripe) down the cheek
  }
  // ---- the hooked beak, its cere and lower mandible
  const beak = [[2.55, y + 17.2], [3.5, y + 17.15], [4.25, y + 16.75], [4.75, y + 16.0], [4.8, y + 15.2], [4.55, y + 14.85], [4.4, y + 15.35], [4.05, y + 15.6], [3.3, y + 15.75], [2.6, y + 15.85]];
  add("stone", G.side(beak, 0.9, 0.3, 4), 0x3d3936);
  add("stone", G.side([[2.75, y + 15.8], [3.75, y + 15.55], [4.1, y + 15.45], [3.85, y + 15.1], [2.85, y + 15.25]], 0.7, 0.18, 3), 0x3d3936);
  add("paint", G.side([[2.45, y + 17.35], [3.05, y + 17.3], [3.05, y + 15.95], [2.45, y + 15.9]], 1.15, 0.25, 3), 0x8f8064);   // the cere
  add("paint", G.ell(0, y + 16.75, 3.15, 0.12, 0.09, 0.05).translate(0.34, 0, 0), LINE);    // nostrils
  add("paint", G.ell(0, y + 16.75, 3.15, 0.12, 0.09, 0.05).translate(-0.34, 0, 0), LINE);
  // ---- the double crown (pschent): the red crown with its tall back and the
  // gold curl, the white crown rising from inside it, a gold uraeus on the brow
  const cy = y + 18.0;
  add("paint", G.lathe([[2.45, 0], [2.42, 1.2], [2.32, 2.3], [1.9, 2.3], [0, 2.3]], 32).translate(0, cy, 0.4), C.red);
  add("paint", G.side([[-2.25, cy], [-1.2, cy], [-1.2, cy + 2.3], [-1.45, cy + 4.6], [-1.6, cy + 5.6], [-2.2, cy + 5.75], [-2.38, cy + 5.4], [-2.38, cy]], 2.4, 0.3, 3).translate(0, 0, 0.4), C.red);
  add("gold", G.rod([0, cy + 1.2, 2.75], [0, cy + 3.6, 3.35], 0.1, 0.09, 6), 0xffffff);
  add("gold", G.torus(0.55, 0.1, Math.PI * 1.7, 18, 6).rotateY(Math.PI / 2).rotateX(0.6).translate(0, cy + 4.05, 3.3), 0xffffff);
  add("paint", G.lathe([[1.75, 0], [1.88, 0.95], [1.82, 2.4], [1.5, 4.2], [1.15, 5.7], [0.98, 6.45], [1.04, 6.95], [0.82, 7.45], [0.38, 7.8], [0, 7.9]], 28).translate(0, cy + 1.7, 0.35), C.white);
  add("gold", G.rod([0, cy + 0.4, 2.82], [0, cy + 1.5, 2.95], 0.2, 0.16, 8), 0xffffff);      // the uraeus: the cobra rearing on the brow
  add("gold", G.ell(0, cy + 1.75, 2.95, 0.42, 0.5, 0.14), 0xffffff);
}

// ---------------------------------------------------------------- Ra's sun disk and Khepri
function drawRa(G, add, THREE) {
  const { x, z, y, R, hole, t } = RA;
  const outer = [], n = 64;
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; outer.push([Math.cos(a) * (R - 1.1), Math.sin(a) * (R - 1.1)]); }
  const h = new THREE.Path(); h.absarc(0, 0, hole + 1.2, 0, Math.PI * 2, true);
  add("sun", G.front(outer, t - 0.4, -t / 2 + 0.2, 0.3, [h]).translate(x, y, z), 0xffffff);
  // gold rims, outside and round the hole
  add("gold", G.torus(R - 0.75, 0.75, Math.PI * 2, 72, 10).translate(x, y, z), 0xffffff);
  add("gold", G.torus(hole + 0.75, 0.75, Math.PI * 2, 56, 10).translate(x, y, z), 0xffffff);
  // the cradle it stands in
  add("gold", G.box(x - 5, x + 5, 0, y - R + 0.6, z - 2.4, z + 2.4), 0xffffff, 0);
  // the uraeus: a rearing cobra at the foot of the disk, its hood spread
  const fz = z - t / 2 - 1.2;
  const b = y - R;   // the disk's foot
  add("gold", G.box(x - 2.2, x + 2.2, 0, b + 1.0, fz - 1.4, fz + 1.4), 0xffffff, 0);   // the cobra's pedestal
  add("gold", G.rod([x, b + 1.2, fz], [x, b + 4.4, fz - 0.4], 0.55, 0.5, 10), 0xffffff);
  add("gold", G.ell(x, b + 4.8, fz - 0.35, 1.9, 1.6, 0.45), 0xffffff);
  add("paint", G.ell(x, b + 4.9, fz - 0.82, 0.9, 1.0, 0.1), C.lapis);
  add("gold", G.ell(x, b + 6.3, fz - 0.4, 0.55, 0.6, 0.75), 0xffffff);
  add("gold", G.torus(1.6, 0.42, Math.PI, 16, 6).rotateX(-Math.PI / 2).translate(x, b + 1.0, fz + 0.4), 0xffffff);
}
// Khepri, the scarab who rolls the sun across the sky: a gold scarab
// with the jeweller's details of the pectorals: two domed wing cases
// (elytra) split by a seam and ribbed lengthways, edged in lapis; the
// broad pronotum with a turquoise inlay; the head shield with its six
// teeth; six legs in segments with toothed shins, the front pair raised
// to the sun disk's rim. (Inside KHEPRI_BOXES: 14.8 x 22.2 x 7.4 local.)
function drawKhepri(G, add) {
  const y = 1.4;
  for (const s of [-1, 1]) {
    // an elytron: half a flattened egg, its inner edge on the seam
    add("gold", G.ell(s * 2.95, y + 0.4, -3.0, 3.0, 4.2, 6.9).translate(0, 0, 0), 0xffffff);
    for (let k = 1; k <= 3; k++) add("gold", G.ell(s * (0.75 * k + 0.2), y + 0.55, -3.0, 0.18, 4.25 - k * 0.35, 6.6 - k * 0.5), 0xd9a83a);   // ribs
    add("paint", G.ell(s * 2.95, y + 0.2, -3.0, 3.2, 0.55, 7.1), C.lapis);                                            // its lapis rim
  }
  add("paint", G.ell(0, y + 0.42, -3.0, 0.28, 4.22, 6.92), C.lapis);                         // the seam between them
  add("gold", G.ell(0, y + 0.5, 4.9, 5.3, 2.8, 2.7), 0xffffff);                            // pronotum
  add("paint", G.ell(0, y + 2.6, 5.0, 2.7, 0.75, 1.35), C.turquoise);                      // its inlay
  add("paint", G.ell(0, y + 2.45, 5.0, 3.1, 0.8, 1.6), 0xb5452e);                          // a carnelian setting round it
  add("gold", G.ell(0, y - 0.1, 7.9, 3.4, 1.2, 1.7), 0xffffff);                            // head shield
  for (let k = -2.5; k <= 2.5; k++) add("gold", G.cone(0.42, 1.0, 6).rotateX(Math.PI / 2).translate(k * 1.05, y - 0.1, 9.3), 0xffffff);   // its six teeth
  for (const s of [-1, 1]) {
    add("paint", G.ell(s * 2.3, y + 0.35, 8.3, 0.42, 0.32, 0.36), 0x1b2a5e);              // eyes
    // legs: thigh, toothed shin, foot; the hind and middle pairs on the ground, the front pair raised
    const legs = [[[s * 4.6, y, -5.0], [s * 6.7, y - 0.4, -7.4], [s * 7.2, 0.15, -10.9]], [[s * 4.9, y, -0.6], [s * 7.0, y - 0.3, 0.9], [s * 7.2, 0.15, 3.8]], [[s * 3.0, y + 0.4, 6.3], [s * 4.1, y + 2.8, 8.0], [s * 3.1, y + 5.4, 9.4]]];
    for (const [a, b, c] of legs) {
      add("gold", G.rod(a, b, 0.5, 0.42, 8), 0xffffff);
      add("gold", G.rod(b, c, 0.4, 0.26, 8), 0xffffff);
      for (let t = 0.3; t < 0.95; t += 0.22) { const p = [b[0] + (c[0] - b[0]) * t, b[1] + (c[1] - b[1]) * t, b[2] + (c[2] - b[2]) * t]; add("gold", G.cone(0.14, 0.55, 5).rotateZ(-s * Math.PI / 2).translate(p[0] + s * 0.25, p[1], p[2]), 0xd9a83a); }
    }
  }
}

// ---------------------------------------------------------------- the village mosque
function drawMosque(G, add) {
  const M = MOSQUE, m = M.minaret;
  add("plaster", G.box(M.x - 11, M.x + 11, 0, 12, M.z - 11, M.z + 11), 0xe9e0cc, 6);
  add("plaster", G.cyl(7.6, 8, 3, 24).translate(M.x, 12, M.z), 0xe9e0cc, 0);
  add("plaster", G.lathe([[7.6, 0], [7.5, 1.2], [6.8, 3.0], [5.2, 4.6], [3.0, 5.6], [0.6, 6.0], [0, 6.0]], 28).translate(M.x, 15, M.z), 0xd9cdb4, 0);
  add("gold", G.cyl(0.06, 0.12, 1.6, 6).translate(M.x, 21, M.z), 0xffffff, 0);
  // minaret: square base, octagonal shaft, two balconies, a pointed cap
  add("plaster", G.box(m.x - 2.6, m.x + 2.6, 0, 14, m.z - 2.6, m.z + 2.6), 0xe9e0cc, 6);
  add("plaster", G.cyl(2.0, 2.3, 16, 8).translate(m.x, 14, m.z), 0xe9e0cc, 0);
  add("plaster", G.cyl(2.6, 2.1, 1.0, 8).translate(m.x, 30, m.z), 0xcfc2a6, 0);
  add("plaster", G.cyl(1.6, 1.8, 9, 8).translate(m.x, 31, m.z), 0xe9e0cc, 0);
  add("plaster", G.cyl(2.2, 1.6, 0.8, 8).translate(m.x, 40, m.z), 0xcfc2a6, 0);
  add("plaster", G.cyl(1.0, 1.0, 2.6, 8).translate(m.x, 40.8, m.z), 0xe9e0cc, 0);
  add("plaster", G.cone(1.15, 2.6, 8).translate(m.x, 43.4, m.z), 0x5f8a6e, 0);
}

// ---------------------------------------------------------------- Tutankhamun's mask, colossal
// The gold mask: a nemes of gold and lapis stripes, inlaid eyes and
// brows, the vulture and cobra on the brow, a braided beard, and the broad
// collar of lapis, turquoise, carnelian and gold.
function drawTut(G, add) {
  add("sand", G.box(-8, 8, 0, 2.5, -6, 6), 0x2b2826, 6);
  add("gold", G.box(-8.1, 8.1, 2.5, 3, -6.1, 6.1), 0xffffff, 0);
  add("gold", G.ell(0, 8.4, 0.2, 10.2, 5.6, 5.4), 0xffffff);                 // shoulders and chest
  const bands = [C.lapis, 0xffffff, C.turquoise, 0xb5452e, C.lapis, 0xffffff, C.turquoise];
  bands.forEach((c, i) => add(c === 0xffffff ? "gold" : "paint", G.torus(4.4 + i * 0.95, 0.48, Math.PI, 40, 6).rotateZ(Math.PI).rotateX(-0.35).translate(0, 13.6, 2.2), c));
  const nemes = [
    [0, 27.2], [4.4, 27.0], [5.8, 25.4], [9.3, 19.8], [9.2, 18.2], [7.6, 17.4], [7.6, 10.0], [4.4, 9.8], [4.3, 16.8], [4.6, 22.6],
    [-4.6, 22.6], [-4.3, 16.8], [-4.4, 9.8], [-7.6, 10.0], [-7.6, 17.4], [-9.2, 18.2], [-9.3, 19.8], [-5.8, 25.4], [-4.4, 27.0],
  ];
  add("tut", G.front(nemes, 10.6, -5.2, 0.5), 0xffffff, 2.4);
  add("gold", G.box(-4.7, 4.7, 22.2, 23.0, 4.4, 5.5), 0xffffff, 0);          // the band over the brow
  add("gold", G.box(-4.4, 4.4, 9.8, 22.6, -3.5, 1.5), 0xffffff, 0);           // the head behind the face (no gap at the lappets)
  add("gold", G.ell(0, 17.0, 2.4, 4.45, 5.3, 3.2), 0xffffff);                // face
  add("gold", G.ell(0, 12.9, 4.4, 1.6, 1.2, 1.2), 0xffffff);                  // chin
  // a straight nose with a rounded tip
  add("gold", G.polys([[[-0.35, 19.9, 5.25], [0, 20.2, 5.45], [0, 16.3, 6.75]], [[0, 20.2, 5.45], [0.35, 19.9, 5.25], [0, 16.3, 6.75]], [[0.35, 19.9, 5.25], [0.85, 16.0, 5.6], [0, 16.3, 6.75]], [[-0.85, 16.0, 5.6], [-0.35, 19.9, 5.25], [0, 16.3, 6.75]], [[-0.85, 16.0, 5.6], [0, 16.3, 6.75], [0.85, 16.0, 5.6]]], [0, 17.8, 5.2]), 0xffffff, 0);
  add("paint", G.ell(0, 14.6, 5.42, 1.3, 0.26, 0.26), 0xc28a3c);             // lips
  add("paint", G.ell(0, 14.1, 5.36, 1.1, 0.3, 0.26), 0xc28a3c);
  for (const s of [-1, 1]) {
    add("paint", G.ell(s * 1.8, 18.55, 5.12, 1.38, 0.58, 0.25), 0x1b2a5e);   // kohl round the eye
    add("paint", G.ell(s * 1.8, 18.55, 5.24, 1.12, 0.4, 0.25), 0xf2efe6);    // quartz eye
    add("paint", G.ell(s * 1.8, 18.55, 5.45, 0.33, 0.33, 0.1), 0x111111);    // obsidian pupil
    add("paint", G.box(Math.min(s * 3.0, s * 4.2), Math.max(s * 3.0, s * 4.2), 18.32, 18.62, 4.4, 5.0), 0x1b2a5e);   // kohl line to the temple
    add("paint", G.box(-0.9, 0.9, 19.75, 20.1, 4.95, 5.4).rotateZ(-s * 0.16).translate(s * 1.8, 0, 0), 0x1b2a5e);   // brows
    add("gold", G.ell(s * 4.25, 17.6, 1.8, 0.75, 1.7, 1.1), 0xffffff);      // ears
    add("paint", G.ell(s * 4.75, 17.0, 1.9, 0.2, 0.32, 0.32), 0x3a2a12);    // earring holes
  }
  // vulture (Nekhbet) and cobra (Wadjet) on the brow
  add("gold", G.ell(-0.75, 23.1, 5.7, 0.55, 0.5, 0.7), 0xffffff);
  add("gold", G.cone(0.22, 0.7, 6).rotateX(Math.PI / 2 + 0.5).translate(-0.75, 23.0, 6.2), 0xffffff);
  add("gold", G.rod([0.75, 22.4, 5.6], [0.75, 23.6, 5.9], 0.3, 0.26, 8), 0xffffff);
  add("paint", G.ell(0.75, 23.7, 5.95, 0.5, 0.5, 0.2), C.lapis);
  // the braided false beard
  add("tut", G.rod([0, 12.6, 4.4], [0, 7.6, 5.8], 0.95, 0.8, 12), 0xffffff, 1.2);
}

// ---------------------------------------------------------------- Osiride pillar
function drawOsiride(G, add) {
  add("sand", G.box(-1.4, 1.4, 0, 11, -1.3, 1.3), C.sand, 6);
  add("sand", G.box(-1.6, 1.6, 11, 11.8, -1.5, 1.5), C.sandDark, 6);
  add("plaster", G.ell(0, 4.5, 2.05, 1.2, 4.4, 0.78), 0xe8e1cf);              // the wrapped body
  add("plaster", G.ell(0, 7.7, 2.0, 1.38, 1.25, 0.85), 0xe8e1cf);             // shoulders
  add("paint", G.ell(0, 9.45, 2.2, 0.62, 0.8, 0.66), 0x2f6b52);              // face (Osiris is green: new life)
  add("paint", G.rod([0, 8.7, 2.6], [0, 7.9, 2.85], 0.14, 0.1, 6), 0x2a2520); // beard
  add("plaster", G.lathe([[0.62, 0], [0.7, 0.6], [0.58, 1.4], [0.3, 1.9], [0.32, 2.1], [0, 2.25]], 14).translate(0, 9.9, 2.15), 0xf1ece0);   // white crown
  for (const s of [-1, 1]) {
    add("paint", G.rod([s * 1.15, 7.2, 2.5], [-s * 0.35, 6.6, 2.85], 0.24, 0.24, 8), 0x2f6b52);   // crossed arms
    add("gold", G.rod([s * 0.4, 5.6, 2.95], [s * 0.6, 8.1, 3.0], 0.07, 0.07, 6), 0xffffff);       // crook and flail
  }
  add("gold", G.torus(0.3, 0.07, Math.PI * 1.2, 10, 5).translate(0.6, 8.35, 3.0), 0xffffff);
}

// ---------------------------------------------------------------- the ankh
function drawAnkh(G, add, THREE) {
  const A = ANKH, z0 = -A.t / 2;
  add("gold", G.front([[-4, 0], [4, 0], [A.stem, A.bar0], [-A.stem, A.bar0]], A.t, z0, 0.3), 0xffffff);
  add("gold", G.front([[-A.bar - 0.9, A.bar0 - 0.3], [-3, A.bar0 + 0.3], [3, A.bar0 + 0.3], [A.bar + 0.9, A.bar0 - 0.3], [A.bar + 0.9, A.bar1 + 0.3], [3, A.bar1 - 0.3], [-3, A.bar1 - 0.3], [-A.bar - 0.9, A.bar1 + 0.3]], A.t, z0, 0.3), 0xffffff);
  const outer = [], n = 72;
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; outer.push([Math.cos(a) * (A.ao - 0.3), A.cy + Math.sin(a) * (A.bo - 0.3)]); }
  const hole = new THREE.Path(); hole.absellipse(0, A.cy, A.ai + 0.3, A.bi + 0.3, 0, Math.PI * 2, true);
  add("gold", G.front(outer, A.t, z0, 0.3, [hole]), 0xffffff);
  // lapis inlay bands down the stem and round the loop
  for (const zf of [A.t / 2 + 0.02, -A.t / 2 - 0.08]) {
    for (let y = 2; y < A.bar0 - 1; y += 2.2) add("paint", G.box(-3.0, 3.0, y, y + 0.6, zf, zf + 0.06), C.lapis, 0);
    add("paint", G.box(-A.bar + 1, A.bar - 1, A.bar0 + 1.6, A.bar0 + 2.4, zf, zf + 0.06), C.lapis, 0);
  }
  add("sand", G.box(-4.4, 4.4, 0, 1.0, -1.9, 1.9), 0x3a3532, 6);
}

// the causeway from the Valley Temple up to Khafre's temple (low: no solid)
// (it runs past the Sphinx's quarry, as the real one does)
export const CAUSEWAY = { pts: [[-90, -182], [-88, -356], [-20, KHAFRE_TEMPLE.z1]], w: 6, h: 0.9 };
function drawCauseway(G, add, THREE) {
  const P = CAUSEWAY.pts;
  for (let i = 0; i < P.length - 1; i++) {
    const [ax, az] = P[i], [bx, bz] = P[i + 1], L = Math.hypot(bx - ax, bz - az);
    const g = new THREE.BoxGeometry(CAUSEWAY.w, CAUSEWAY.h, L + CAUSEWAY.w).translate(0, CAUSEWAY.h / 2, 0).rotateY(Math.atan2(bx - ax, bz - az)).translate((ax + bx) / 2, 0, (az + bz) / 2);
    add("sand", g, 0xcdb58e, 6);
  }
}

// ================================================================ drawing (browser)
function mulberry(seed) {
  return () => { let t = (seed += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function canvas(w, h, draw) { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h); return c; }

// Simplified hieroglyphs, drawn in a cell of size s at (x, y)
function glyph(g, k, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s / 10, s / 10); g.lineWidth = 1.2; g.lineCap = "round";
  g.beginPath();
  switch (k % 12) {
    case 0: g.ellipse(5, 6, 3, 2, 0, 0, 7); g.moveTo(7.5, 5); g.arc(7.6, 3.4, 1.3, 0, 7); g.moveTo(3, 7.5); g.lineTo(3, 10); g.moveTo(6, 8); g.lineTo(6, 10); g.fill(); break;   // bird
    case 1: g.ellipse(5, 5, 4, 2, 0, 0, 7); g.moveTo(6, 5); g.arc(5, 5, 1, 0, 7); g.moveTo(4, 7); g.lineTo(3.5, 10); g.stroke(); break;   // eye
    case 2: g.ellipse(5, 3, 1.8, 2.4, 0, 0, 7); g.moveTo(1.5, 5.8); g.lineTo(8.5, 5.8); g.moveTo(5, 5.4); g.lineTo(5, 10); g.stroke(); break;   // ankh
    case 3: g.moveTo(0.5, 5); for (let i = 0; i < 5; i++) g.lineTo(1.4 + i * 2, i % 2 ? 4 : 6); g.stroke(); break;   // water
    case 4: g.ellipse(5, 5, 1.4, 4.5, 0.15, 0, 7); g.fill(); break;   // reed
    case 5: g.arc(4, 2.2, 1.4, 0, 7); g.fill(); g.beginPath(); g.moveTo(4, 3.6); g.lineTo(4, 7.5); g.lineTo(8, 9.5); g.moveTo(4, 7.5); g.lineTo(2, 10); g.moveTo(4, 5); g.lineTo(7, 5); g.stroke(); break;   // figure
    case 6: g.moveTo(1, 8); g.bezierCurveTo(3, 4, 6, 10, 9, 6); g.moveTo(8, 6); g.lineTo(9, 4.5); g.stroke(); break;   // viper
    case 7: g.arc(5, 8, 3.5, Math.PI, 0); g.fill(); break;   // bread
    case 8: g.arc(5, 5, 3.2, 0, 7); g.stroke(); g.beginPath(); g.arc(5, 5, 0.9, 0, 7); g.fill(); break;   // sun
    case 9: g.moveTo(2, 9); g.lineTo(5, 1); g.lineTo(8, 9); g.closePath(); g.stroke(); break;   // pyramid / thorn
    case 10: g.moveTo(1, 4); g.lineTo(9, 4); g.lineTo(9, 6); g.lineTo(1, 6); g.fill(); break;   // ground sign
    default: g.moveTo(3, 1); g.quadraticCurveTo(8, 4, 5, 10); g.stroke(); break;   // feather
  }
  g.restore();
}
function noise(g, w, h, n, a) { for (let i = 0; i < n; i++) { const k = Math.random() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${k},${k},${k},${a * Math.random()})`; const s = 1 + Math.random() * 2.5; g.fillRect(Math.random() * w, Math.random() * h, s, s); } }

function makeTextures(THREE, aniso) {
  const tex = (c, repeat = true, srgb = true) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  // pyramid core: stepped courses of rough blocks (512 px = 16 m)
  const coursesC = canvas(512, 512, (g, w, h) => {
    g.fillStyle = "#cdb690"; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h;) {
      const ch = 26 + Math.random() * 10;
      for (let x = -Math.random() * 40; x < w;) {
        const bw = 28 + Math.random() * 50, v = 0.82 + Math.random() * 0.22;
        g.fillStyle = `rgb(${215 * v | 0},${190 * v | 0},${148 * v | 0})`; g.fillRect(x, y, bw - 2, ch - 3);
        g.fillStyle = "rgba(70,52,30,0.55)"; g.fillRect(x + bw - 2, y, 2, ch);
        x += bw;
      }
      g.fillStyle = "rgba(255,246,225,0.35)"; g.fillRect(0, y, w, 2);           // lit tread of the step
      g.fillStyle = "rgba(60,42,22,0.6)"; g.fillRect(0, y + ch - 4, w, 4);       // shadow under the next course
      y += ch;
    }
    noise(g, w, h, 6000, 0.07);
  });
  const courses = tex(coursesC);
  const coursesBump = tex(canvas(512, 512, (g, w, h) => { g.drawImage(coursesC, 0, 0); const d = g.getImageData(0, 0, w, h); for (let i = 0; i < d.data.length; i += 4) { const l = (d.data[i] + d.data[i + 1] + d.data[i + 2]) / 3; d.data[i] = d.data[i + 1] = d.data[i + 2] = l; } g.putImageData(d, 0, 0); }), true, false);
  // smooth casing stones (256 px = 8 m)
  const casing = tex(canvas(256, 256, (g, w, h) => { g.fillStyle = "#efe6d2"; g.fillRect(0, 0, w, h); g.strokeStyle = "rgba(120,100,70,0.18)"; for (let y = 0; y < h; y += 32) { g.strokeRect(0, y, w, 32); for (let x = (y / 32) % 2 ? 20 : 0; x < w; x += 56) g.strokeRect(x, y, 56, 32); } noise(g, w, h, 2500, 0.06); }));
  // temple sandstone: ashlar courses with sunk-relief hieroglyphs and faded paint (512 px = 8 m)
  const sand = tex(canvas(512, 512, (g, w, h) => {
    g.fillStyle = "#e2cda4"; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 64) for (let x = (y / 64) % 2 ? -40 : 0; x < w; x += 96 + Math.random() * 40) { const v = 0.9 + Math.random() * 0.12; g.fillStyle = `rgb(${226 * v | 0},${205 * v | 0},${164 * v | 0})`; g.fillRect(x + 1, y + 1, 130, 62); }
    g.fillStyle = "rgba(110,84,50,0.35)"; for (let y = 0; y < h; y += 64) g.fillRect(0, y, w, 2);
    // registers of glyphs in columns, carved (shadow) with faded colour
    for (let col = 0; col < 8; col++) for (let row = 0; row < 12; row++) {
      if (Math.random() < 0.2) continue;
      const x = 10 + col * 62, y = 8 + row * 42, k = Math.floor(Math.random() * 12);
      g.fillStyle = g.strokeStyle = "rgba(255,246,226,0.5)"; glyph(g, k, x + 1.5, y + 1.5, 30);
      const paint = ["rgba(70,80,120,0.55)", "rgba(140,60,40,0.5)", "rgba(95,70,45,0.6)"][Math.floor(Math.random() * 3)];
      g.fillStyle = g.strokeStyle = paint; glyph(g, k, x, y, 30);
    }
    g.fillStyle = "rgba(90,70,45,0.4)"; for (let col = 0; col <= 8; col++) g.fillRect(4 + col * 62, 0, 1.5, h);
    noise(g, w, h, 9000, 0.08);
  }));
  // the Sphinx: weathered strata of soft and hard limestone (512 px = 12 m)
  const sphinx = tex(canvas(512, 512, (g, w, h) => {
    for (let y = 0; y < h;) { const bh = 10 + Math.random() * 26, hard = Math.random() < 0.5, v = hard ? 0.98 + Math.random() * 0.06 : 0.82 + Math.random() * 0.08; g.fillStyle = `rgb(${222 * v | 0},${192 * v | 0},${142 * v | 0})`; g.fillRect(0, y, w, bh); g.fillStyle = hard ? "rgba(255,240,210,0.35)" : "rgba(80,55,30,0.35)"; g.fillRect(0, y + (hard ? 0 : bh - 3), w, 3); y += bh; }
    g.strokeStyle = "rgba(80,58,34,0.35)"; g.lineWidth = 1.5; for (let i = 0; i < 26; i++) { const x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 20, y + 20 + Math.random() * 50); g.stroke(); }
    noise(g, w, h, 9000, 0.1);
  }));
  // the nemes: faint stripes of two stones (256 px = 4.4 m: 8 stripes)
  const nemes = tex(canvas(256, 256, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? "#cfb184" : "#e8d3ad"; g.fillRect(0, i * 32, w, 32); } noise(g, w, h, 4000, 0.12); }));
  // Tutankhamun's nemes and beard: gold and lapis stripes (one pair per tile)
  const tut = tex(canvas(64, 64, (g, w, h) => { g.fillStyle = "#e7b94b"; g.fillRect(0, 0, w, h); g.fillStyle = "#24408f"; g.fillRect(0, 38, w, 26); g.fillStyle = "rgba(255,255,255,0.18)"; g.fillRect(0, 2, w, 6); }));
  // painted hypostyle column (u round, v up the shaft)
  const column = tex(canvas(256, 1024, (g, w, h) => {
    g.fillStyle = "#dcc59b"; g.fillRect(0, 0, w, h);
    // bands under the capital (top of the canvas is the top of the shaft)
    const bandsC = ["#2f5f9a", "#d9b24a", "#a8432e", "#d9b24a", "#4f8a5a", "#dcc59b", "#2f5f9a"];
    bandsC.forEach((c, i) => { g.fillStyle = c; g.globalAlpha = 0.75; g.fillRect(0, i * 14, w, 10); });
    g.globalAlpha = 1;
    // registers: offering scenes (figures facing a god) and a cartouche
    for (let r = 0; r < 4; r++) {
      const y0 = 140 + r * 190;
      g.fillStyle = "rgba(100,76,48,0.55)"; g.fillRect(0, y0 - 6, w, 3);
      for (let f = 0; f < 4; f++) { g.fillStyle = g.strokeStyle = ["rgba(150,62,40,0.75)", "rgba(52,72,120,0.7)"][f % 2]; glyph(g, 5, 12 + f * 62, y0 + 20, 60); g.fillStyle = "rgba(60,90,70,0.6)"; glyph(g, (f * 3 + r) % 12, 40 + f * 62, y0 + 8, 18); glyph(g, (f * 5 + r + 2) % 12, 40 + f * 62, y0 + 30, 18); }
      g.strokeStyle = "rgba(110,80,40,0.7)"; g.lineWidth = 2.5; g.beginPath(); g.roundRect(100, y0 + 96, 50, 80, 22); g.stroke();
      for (let k = 0; k < 3; k++) { g.fillStyle = g.strokeStyle = "rgba(110,80,40,0.8)"; glyph(g, (r * 4 + k * 3) % 12, 112, y0 + 104 + k * 24, 22); }
    }
    noise(g, w, h, 14000, 0.08);
  }));
  column.wrapT = THREE.ClampToEdgeWrapping; column.flipY = true;
  // open papyrus capital: painted petals (u round)
  const capital = tex(canvas(256, 64, (g, w, h) => { const cs = ["#4f8a5a", "#dcc59b", "#2f5f9a", "#dcc59b", "#a8432e", "#dcc59b"]; for (let i = 0; i < 24; i++) { g.fillStyle = cs[i % cs.length]; g.beginPath(); g.moveTo(i * (w / 24), h); g.lineTo((i + 0.5) * (w / 24), 4); g.lineTo((i + 1) * (w / 24), h); g.fill(); } noise(g, w, h, 1500, 0.1); }));
  // red granite with a column of incised hieroglyphs down the middle (u across a face)
  const granite = tex(canvas(128, 512, (g, w, h) => {
    g.fillStyle = "#b8756a"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) { g.fillStyle = Math.random() < 0.5 ? "rgba(40,25,25,0.5)" : "rgba(240,220,215,0.45)"; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
    for (let k = 0; k < 14; k++) { g.fillStyle = g.strokeStyle = "rgba(60,30,25,0.75)"; glyph(g, (k * 7) % 12, 44, 8 + k * 36, 32); }
  }));
  // gilded shrine panels: djed pillars and tyet knots in relief
  const shrine = tex(canvas(256, 256, (g, w, h) => {
    g.fillStyle = "#d9a944"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "#8a6420"; g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12);
    for (let i = 0; i < 4; i++) { const x = 30 + i * 60; g.fillStyle = "#a87b2a"; if (i % 2) { g.fillRect(x - 6, 60, 12, 150); for (let k = 0; k < 4; k++) g.fillRect(x - 18, 64 + k * 14, 36, 7); } else { g.beginPath(); g.ellipse(x, 90, 14, 22, 0, 0, 7); g.fill(); g.fillRect(x - 6, 100, 12, 110); g.fillRect(x - 22, 112, 44, 10); } }
  }));
  // desert sand (512 px = 24 m)
  const sandGround = tex(canvas(512, 512, (g, w, h) => { g.fillStyle = "#d8bb8c"; g.fillRect(0, 0, w, h); noise(g, w, h, 16000, 0.06); g.strokeStyle = "rgba(120,90,50,0.07)"; g.lineWidth = 3; for (let i = 0; i < 40; i++) { const y = Math.random() * h; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w / 3, y + 10, w * 2 / 3, y - 10, w, y); g.stroke(); } }));
  // water ripples (normal map)
  const ripple = tex(canvas(128, 128, (g) => {
    const N = 128, img = g.createImageData(N, N), waves = [[3, 1, 0.9], [1, 4, 0.7], [5, -2, 0.5], [-2, 6, 0.4]];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let dx = 0, dy = 0; for (const [kx, ky, a] of waves) { const ph = (2 * Math.PI * (kx * x + ky * y)) / N; dx += a * kx * Math.cos(ph); dy += a * ky * Math.cos(ph); }
      const nx = -dx * 0.05, ny = -dy * 0.05, L = Math.hypot(nx, ny, 1), i = (y * N + x) * 4;
      img.data[i] = (nx / L * 0.5 + 0.5) * 255; img.data[i + 1] = (ny / L * 0.5 + 0.5) * 255; img.data[i + 2] = (1 / L * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }), true, false);
  // Ra's disk: deep red at the hole, burning orange, a gold rim, faint rays
  const sun = tex(canvas(512, 512, (g, w) => {
    const c = w / 2, grd = g.createRadialGradient(c, c, c * 0.5, c, c, c);
    grd.addColorStop(0, "#b3261a"); grd.addColorStop(0.45, "#e0521f"); grd.addColorStop(0.8, "#f29a2e"); grd.addColorStop(1, "#ffd35a");
    g.fillStyle = grd; g.fillRect(0, 0, w, w);
    g.strokeStyle = "rgba(255,220,120,0.35)"; g.lineWidth = 3;
    for (let k = 0; k < 48; k++) { const a = (k / 48) * Math.PI * 2; g.beginPath(); g.moveTo(c + Math.cos(a) * c * 0.62, c + Math.sin(a) * c * 0.62); g.lineTo(c + Math.cos(a) * c * 0.97, c + Math.sin(a) * c * 0.97); g.stroke(); }
    g.strokeStyle = "rgba(120,20,10,0.35)"; for (const r of [0.66, 0.8, 0.93]) { g.beginPath(); g.arc(c, c, c * r, 0, 7); g.stroke(); }
  }), false);
  sun.repeat.set(1 / (2 * RA.R), 1 / (2 * RA.R)); sun.offset.set(0.5, 0.5);
  return { courses, coursesBump, casing, sand, sphinx, nemes, tut, column, capital, granite, shrine, sandGround, ripple, sun };
}

// a transparent decal texture
function decalTex(THREE, w, h, draw) { const t = new THREE.CanvasTexture(canvas(w, h, draw)); t.colorSpace = THREE.SRGBColorSpace; return t; }
function wingedDisk(g, w, h) {
  const cx = w / 2, cy = h / 2;
  const bands = ["#2f5f9a", "#c94a2e", "#3f8a64", "#2f5f9a", "#d9b24a"];
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { g.fillStyle = bands[i]; g.beginPath(); g.moveTo(cx + s * 34, cy - 18 + i * 8); g.quadraticCurveTo(cx + s * (150 + i * 30), cy - 30 + i * 6, cx + s * (230 - i * 12), cy - 6 + i * 9); g.lineTo(cx + s * (226 - i * 12), cy + 2 + i * 9); g.quadraticCurveTo(cx + s * (150 + i * 20), cy - 16 + i * 8, cx + s * 34, cy - 8 + i * 8); g.fill(); }
  g.fillStyle = "#c63c22"; g.beginPath(); g.arc(cx, cy - 6, 30, 0, 7); g.fill();
  g.strokeStyle = "#e9c25a"; g.lineWidth = 5; g.stroke();
  for (const s of [-1, 1]) { g.fillStyle = "#e9c25a"; g.beginPath(); g.ellipse(cx + s * 34, cy + 22, 7, 14, 0, 0, 7); g.fill(); g.fillStyle = "#2f5f9a"; g.fillRect(cx + s * 34 - 3, cy + 16, 6, 10); }
}
function eyeOfHorus(g, w, h) {
  g.lineCap = "round"; g.lineJoin = "round";
  const ink = "#1d2e5c", gold = "#e3b448";
  g.fillStyle = gold; g.strokeStyle = ink; g.lineWidth = 14;
  g.beginPath(); g.moveTo(40, 160); g.quadraticCurveTo(200, 30, 400, 130); g.lineTo(470, 120); g.stroke();      // brow
  g.beginPath(); g.moveTo(40, 230); g.quadraticCurveTo(210, 120, 400, 230); g.quadraticCurveTo(220, 320, 40, 230); g.closePath(); g.fillStyle = "#f3ead6"; g.fill(); g.stroke();   // eye
  g.fillStyle = ink; g.beginPath(); g.arc(225, 225, 52, 0, 7); g.fill();
  g.beginPath(); g.moveTo(400, 230); g.lineTo(480, 228); g.stroke();
  g.beginPath(); g.moveTo(180, 285); g.lineTo(170, 440); g.stroke();                                          // the falcon's tear
  g.beginPath(); g.moveTo(280, 282); g.quadraticCurveTo(330, 380, 300, 430); g.quadraticCurveTo(270, 470, 240, 430); g.quadraticCurveTo(230, 400, 262, 395); g.stroke();   // the spiral
}
function smitingScene(g, w, h) {
  // the pharaoh striding, mace raised, holding enemies by the hair: carved outlines with faded paint
  g.strokeStyle = "rgba(92,66,38,0.85)"; g.lineWidth = 5; g.lineCap = "round"; g.lineJoin = "round";
  g.fillStyle = "rgba(168,70,46,0.32)";
  const P = (pts) => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) g.lineTo(p[0], p[1]); };
  P([[118, 110], [106, 30], [140, 18], [150, 40], [138, 70], [150, 110]]); g.closePath(); g.fill(); g.stroke();   // crown
  g.beginPath(); g.arc(130, 128, 18, 0, 7); g.fill(); g.stroke();                                                  // head
  P([[100, 150], [160, 150], [150, 300], [110, 300]]); g.closePath(); g.fill(); g.stroke();                        // torso
  P([[100, 300], [165, 300], [150, 360], [112, 360]]); g.closePath(); g.fill(); g.stroke();                        // kilt
  P([[118, 360], [80, 500]]); g.stroke(); P([[145, 360], [190, 500]]); g.stroke();                                 // striding legs
  P([[150, 160], [200, 110], [210, 60]]); g.stroke(); g.beginPath(); g.arc(212, 52, 12, 0, 7); g.fill(); g.stroke();   // raised arm, mace
  P([[102, 170], [50, 230], [30, 250]]); g.stroke();                                                               // arm holding the captives
  for (let k = 0; k < 3; k++) { const x = 10 + k * 18, y = 270 + k * 8; g.beginPath(); g.arc(x, y, 9, 0, 7); g.stroke(); P([[x, y + 9], [x + 10, y + 60], [x - 5, y + 90]]); g.stroke(); }
  g.fillStyle = "rgba(60,70,110,0.55)"; for (let k = 0; k < 10; k++) glyph(g, k, 200, 180 + k * 30, 26);           // a column of text
}

function makeMaterials(THREE, T) {
  const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, ...o });
  return {
    lime: std({ map: T.courses, bumpMap: T.coursesBump, bumpScale: 3, roughness: 0.95, flatShading: true }),
    casing: std({ map: T.casing, roughness: 0.75, flatShading: true }),
    sand: std({ map: T.sand, roughness: 0.92 }),
    sphinx: std({ map: T.sphinx, roughness: 0.95 }),
    nemes: std({ map: T.nemes, roughness: 0.9 }),
    tut: std({ map: T.tut, roughness: 0.3, metalness: 0.75 }),
    column: std({ map: T.column, roughness: 0.88 }),
    capital: std({ map: T.capital, roughness: 0.88 }),
    granite: std({ map: T.granite, roughness: 0.6 }),
    gold: std({ color: 0xf0c060, roughness: 0.28, metalness: 1 }),
    shrine: std({ map: T.shrine, roughness: 0.32, metalness: 0.85 }),
    black: std({ roughness: 0.32, metalness: 0.25 }),
    stone: std({ roughness: 0.55, metalness: 0.05 }),
    bronze: std({ roughness: 0.45, metalness: 0.65 }),
    paint: std({ roughness: 0.75 }),
    plaster: std({ roughness: 0.85 }),
    wood: std({ roughness: 0.8 }),
    sun: std({ map: T.sun, emissive: 0xffffff, emissiveMap: T.sun, emissiveIntensity: 0.55, roughness: 0.4, metalness: 0.2 }),
  };
}

let TEXTURES = null;
export function decorate({ THREE, root, world, rand, updaters, quality }) {
  const low = quality === "low";
  // the canvas textures are made once per page and shared by every load of
  // the map: scene.js disposes a map's textures on load (so they upload
  // again when next used), but not every slot (bumpMap), so making them
  // anew each time would leak one texture per load
  TEXTURES ??= makeTextures(THREE, 8);
  const T = TEXTURES;
  const mats = makeMaterials(THREE, T);
  const bins = buildGiza(THREE);
  for (const [key, geo] of Object.entries(bins)) {
    const m = new THREE.Mesh(geo, mats[key] ?? mats.paint);
    m.castShadow = m.receiveShadow = true;
    root.add(m);
  }
  const r = mulberry(0x91a7);

  // ------------------------------------------------ the plateau: sand over rock, paler round the monuments
  {
    const W = 2200, D = 1300, z0 = PLATEAU.edge - D / 2, nx = 110, nz = 65;
    const g = new THREE.PlaneGeometry(W, D, nx, nz).rotateX(-Math.PI / 2).translate(0, PLATEAU.h, z0);
    const p = g.attributes.position, uv = g.attributes.uv, n = p.count, c = new Float32Array(n * 3);
    const sandC = new THREE.Color(0xffffff), rock = new THREE.Color(0xe8e2d4), dark = new THREE.Color(0xc9b08a), tmp = new THREE.Color();
    const near = (x, z, P, pad) => Math.max(0, 1 - Math.max(0, Math.max(Math.abs(x - P.x), Math.abs(z - P.z)) - P.w / 2) / pad);
    for (let i = 0; i < n; i++) {
      const x = p.getX(i), z = p.getZ(i);
      tmp.copy(sandC);
      const k = Math.max(near(x, z, KHUFU, 60), near(x, z, KHAFRE, 60), near(x, z, MENKAURE, 45), near(x, z, { x: SPHINX.x, z: SPHINX.rump + SPHINX.s * 46, w: 110 }, 30));
      tmp.lerp(rock, k * 0.6);
      tmp.lerp(dark, (Math.sin(x * 0.013 + z * 0.007) * 0.5 + 0.5) * 0.25 * (1 - k));
      c[3 * i] = tmp.r; c[3 * i + 1] = tmp.g; c[3 * i + 2] = tmp.b;
      uv.setXY(i, x / 24, z / 24);
    }
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    const ground = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: T.sandGround, vertexColors: true, roughness: 1 }));
    ground.receiveShadow = true;
    root.add(ground);
    const skirt = new THREE.Mesh(new THREE.PlaneGeometry(W, PLATEAU.h).translate(0, PLATEAU.h / 2, PLATEAU.edge), new THREE.MeshStandardMaterial({ color: 0xc9ae84, roughness: 1 }));
    root.add(skirt);
    // scattered rocks and scrub (all under 1.5 m), never on a monument
    const rocks = [];
    for (let i = 0; i < 3000 && rocks.length < (low ? 160 : 420); i++) {
      const x = -700 + r() * 1300, z = PLATEAU.edge - 10 - r() * 1000;
      if (world.groundHeight(x, z) > PLATEAU.h + 0.01 || world.groundHeight(x + 4, z + 4) > PLATEAU.h + 0.01) continue;
      rocks.push([x, z, 0.3 + r() * 1.1]);
    }
    const rm = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xc4a47a, roughness: 1, flatShading: true }), rocks.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    rocks.forEach(([x, z, s], i) => { e.set(r(), r() * 6, r()); q.setFromEuler(e); m.compose(new THREE.Vector3(x, PLATEAU.h + s * 0.25, z), q, new THREE.Vector3(s * 1.3, s * 0.6, s)); rm.setMatrixAt(i, m); });
    root.add(rm);
  }

  // ------------------------------------------------ the Sound and Light terrace round the start pad: paving, a low wall
  {
    const tile = new THREE.CanvasTexture(canvas(128, 128, (g, w) => { g.fillStyle = "#e3d2ad"; g.fillRect(0, 0, w, w); g.strokeStyle = "rgba(90,70,40,0.25)"; g.lineWidth = 2; for (let i = 0; i <= w; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, w); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); } noise(g, w, w, 1500, 0.06); }));
    tile.colorSpace = THREE.SRGBColorSpace; tile.wrapS = tile.wrapT = THREE.RepeatWrapping; tile.repeat.set(70 / 4, 40 / 4);
    const pav = new THREE.Mesh(new THREE.PlaneGeometry(70, 40).rotateX(-Math.PI / 2).translate(world.start.x, 0.08, world.start.z + 6), new THREE.MeshStandardMaterial({ map: tile, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1 }));
    pav.receiveShadow = true; root.add(pav);
  }

  // ------------------------------------------------ decals: winged sun disks over the gateways, the king
  // smiting his enemies on Pylon I, the eye of Horus on Pylon III
  {
    const disk = decalTex(THREE, 512, 128, wingedDisk), eye = decalTex(THREE, 512, 512, eyeOfHorus), smite = decalTex(THREE, 256, 512, smitingScene);
    const decal = (map, w, h, x, y, z, rotY = 0, tilt = 0) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }));
      mesh.position.set(x, y, z); mesh.rotation.set(tilt, rotY, 0, "YXZ"); root.add(mesh);
    };
    const X = TEMPLE.x, k = TEMPLE.s;
    for (const p of TEMPLE.pylons) {
      const yc = ((p.lintel + p.top - 1.6) / 2) * k, hh = (p.top - 1.6 - p.lintel - 0.4) * k;
      decal(disk, (TEMPLE.gate - 0.6) * k, hh, X, yc, tz(p.z0) - 0.04, Math.PI);
      decal(disk, (TEMPLE.gate - 0.6) * k, hh, X, yc, tz(p.z1) + 0.04, 0);
    }
    const P1 = TEMPLE.pylons[0], slope = (P1.h * 0.11 * 0.5) / P1.h;
    for (const side of [-1, 1]) {
      const y = 15, z = P1.z0 + slope * y - 0.05;
      decal(smite, 11 * k, 22 * k, tx(X + side * 24.5), y * k, tz(z), Math.PI, slope);
    }
    const P3 = TEMPLE.pylons[2], s3 = (P3.h * 0.11 * 0.5) / P3.h;
    for (const side of [-1, 1]) decal(eye, 11 * k, 11 * k, tx(X + side * 21), 13 * k, tz(P3.z1 - s3 * 13 + 0.05), 0, -s3);
  }

  // ------------------------------------------------ pennants on Pylon I's flagpoles
  {
    const P1 = TEMPLE.pylons[0], cols = [0xb8322a, 0xf1ece0, 0x2f5f9a, 0x3f8a5a], flags = [];
    [-31, -17, 17, 31].forEach((fx, i) => {
      const k = TEMPLE.s, g = new THREE.PlaneGeometry(1.4 * k, 7 * k, 1, 10).translate(0.7 * k, -3.5 * k, 0);
      const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: cols[i], side: THREE.DoubleSide, roughness: 0.9 }));
      mesh.position.set(tx(TEMPLE.x + fx + 0.45), 41.5 * k, tz(P1.z0 - 1.1)); mesh.rotation.y = Math.PI / 2;
      root.add(mesh); flags.push({ g, base: g.attributes.position.array.slice(), ph: i * 1.3 });
    });
    updaters.push((dt, t) => {
      for (const f of flags) {
        const a = f.g.attributes.position.array;
        for (let i = 0; i < a.length; i += 3) { const dn = -f.base[i + 1]; a[i] = f.base[i] + Math.sin(t * 3 + f.ph + dn * 0.9) * 0.08 * dn; a[i + 2] = Math.sin(t * 2.2 + f.ph + dn * 0.7) * 0.12 * dn; }
        f.g.attributes.position.needsUpdate = true; f.g.computeVertexNormals();
      }
    });
  }

  // ------------------------------------------------ the Nile: water, banks, papyrus, fields, palms, feluccas
  {
    const W = 2200;
    const nTex = T.ripple; nTex.repeat.set(110, 5);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(W, NILE.z1 - NILE.z0).rotateX(-Math.PI / 2).translate(0, 0.12, (NILE.z0 + NILE.z1) / 2), new THREE.MeshStandardMaterial({ color: 0x2d6a6c, roughness: 0.14, metalness: 0.15, normalMap: nTex, normalScale: new THREE.Vector2(0.22, 0.22) }));
    water.receiveShadow = true; root.add(water);
    updaters.push((dt) => { nTex.offset.x -= dt * 0.004; nTex.offset.y += dt * 0.002; });
    const bank = new THREE.MeshStandardMaterial({ color: 0x7d6b4c, roughness: 1 });
    for (const z of [NILE.z0 - 2.5, NILE.z1 + 2.5]) root.add(new THREE.Mesh(new THREE.PlaneGeometry(W, 5).rotateX(-Math.PI / 2).translate(0, 0.1, z), bank));
    // fields: a patchwork of greens (and some ripe wheat) along both banks
    const fg = [], fc = [], greens = [0x5f8f3e, 0x6f9d45, 0x4f7f36, 0x86a24c, 0xc2b065, 0x5a8a48];
    const field = (x0, x1, z0, z1) => { const gq = new THREE.PlaneGeometry(x1 - x0 - 1.5, z1 - z0 - 1.5).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0.09, (z0 + z1) / 2); const c = new THREE.Color(greens[Math.floor(r() * greens.length)]); const a = new Float32Array(12); for (let i = 0; i < 4; i++) { a[3 * i] = c.r; a[3 * i + 1] = c.g; a[3 * i + 2] = c.b; } gq.setAttribute("color", new THREE.BufferAttribute(a, 3)); fg.push(gq); };
    for (let x = -1100; x < 1100; x += 30 + r() * 30) field(x, x + 30 + r() * 20, NILE.z0 - 26, NILE.z0 - 5);
    for (let z = NILE.z1 + 5; z < NILE.z1 + 240; z += 40) for (let x = -1100; x < 1100;) { const w = 40 + r() * 50; field(x, x + w, z, z + 40); x += w; }
    const merged = mergeList(THREE, fg);
    const fields = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 }));
    fields.receiveShadow = true; root.add(fields);
    // date palms on both banks and among the fields
    const palms = [];
    for (let x = -900; x < 900; x += 9 + r() * 10) {
      palms.push([x, NILE.z0 - 8 - r() * 16]);
      palms.push([x + r() * 6, NILE.z1 + 8 + r() * 30]);
      if (r() < 0.35) palms.push([x, NILE.z1 + 40 + r() * 180]);
    }
    // and a few in the village squares and by the start terrace
    for (const [x, z] of [[-30, 22], [30, 24], [-44, 6], [52, 8]]) palms.push([x, z]);
    addPalms(THREE, root, palms.filter(([x, z]) => world.groundHeight(x, z) < 0.5 && Math.abs(x) < 1000), r, low);
    // papyrus clumps at the water's edge
    const pap = [];
    for (let x = -800; x < 800; x += 6 + r() * 14) for (const z of [NILE.z0 + 1.5, NILE.z1 - 1.5]) if (r() < 0.6) pap.push([x, z + (r() - 0.5) * 2]);
    const pg = mergeList(THREE, [0, 1, 2, 3, 4, 5].map((k) => { const a = (k / 6) * Math.PI * 2; return new THREE.CylinderGeometry(0.03, 0.05, 2.6, 4).translate(0, 1.3, 0).rotateZ(0.18).rotateY(a); }).concat([0, 1, 2, 3, 4, 5].map((k) => { const a = (k / 6) * Math.PI * 2; return new THREE.ConeGeometry(0.35, 0.5, 6).rotateX(Math.PI).translate(0.47, 2.65, 0).rotateY(a); })).map((g) => g.toNonIndexed()));
    const pm = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ color: 0x6b8f3a, roughness: 0.9 }), pap.length);
    const mm = new THREE.Matrix4(), qq = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    pap.forEach(([x, z], i) => { const s = 0.8 + r() * 0.7; qq.setFromAxisAngle(up, r() * 6.28); mm.compose(new THREE.Vector3(x, 0.1, z), qq, new THREE.Vector3(s, s, s)); pm.setMatrixAt(i, mm); });
    root.add(pm);
    addFeluccas(THREE, root, updaters, r);
  }

  // ------------------------------------------------ camels: a caravan behind Khafre, others resting by the terrace
  addCamels(THREE, root, updaters, r);

  // ------------------------------------------------ the village: satellite dishes, water tanks, bare rebar on unfinished roofs
  {
    const blocks = world.buildings.filter((b) => b.kind === "block");
    const dishes = [], tanks = [], bars = [];
    for (const b of blocks) {
      const at = () => [b.x + (r() - 0.5) * (b.w - 3), b.z + (r() - 0.5) * (b.d - 3)];
      if (r() < 0.6) for (let k = 0; k < 1 + Math.floor(r() * 3); k++) dishes.push([...at(), b.h + 0.9, r() * 6.28]);
      if (r() < 0.6) tanks.push([...at(), b.h + 0.9, r() < 0.5 ? 0x1d1d1f : 0x2f5f9a]);
      if (r() < 0.28) for (const sx of [-1, 1]) for (const sz of [-1, 1]) bars.push([b.x + sx * (b.w / 2 - 0.6), b.z + sz * (b.d / 2 - 0.6), b.h + 0.9]);
    }
    const dg = mergeList(THREE, [new THREE.SphereGeometry(0.55, 12, 4, 0, Math.PI * 2, 0, 0.9).rotateX(-1.1).translate(0, 1.0, 0).toNonIndexed(), new THREE.CylinderGeometry(0.04, 0.05, 1.0, 5).translate(0, 0.5, 0).toNonIndexed()]);
    const im = (geo, mat, list, f) => { const mesh = new THREE.InstancedMesh(geo, mat, list.length); const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0); list.forEach((it, i) => { f(it, m, q, up); mesh.setMatrixAt(i, m); }); root.add(mesh); return mesh; };
    im(dg, new THREE.MeshStandardMaterial({ color: 0xe8e6e0, roughness: 0.6, side: THREE.DoubleSide }), dishes, ([x, z, y, a], m, q, up) => m.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, a), new THREE.Vector3(1, 1, 1)));
    const tm = im(new THREE.CylinderGeometry(0.75, 0.75, 1.5, 12).translate(0, 0.75, 0), new THREE.MeshStandardMaterial({ roughness: 0.5 }), tanks, ([x, z, y], m) => m.makeTranslation(x, y, z));
    tanks.forEach(([, , , c], i) => tm.setColorAt(i, new THREE.Color(c)));
    im(mergeList(THREE, [-0.25, 0.25].flatMap((a) => [-0.25, 0.25].map((b) => new THREE.CylinderGeometry(0.03, 0.03, 1.6, 4).translate(a, 0.8, b).toNonIndexed()))), new THREE.MeshStandardMaterial({ color: 0x5a3b2a, roughness: 0.7, metalness: 0.4 }), bars, ([x, z, y], m) => m.makeTranslation(x, y, z));
  }

  // ------------------------------------------------ the clinic wears the Red Crescent (Egypt's red cross)
  {
    const h = world.buildings.find((b) => b.kind === "hospital");
    if (h) {
      const white = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 11.5), new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -3 }));
      white.position.set(h.x, h.h - 7, h.z + h.d / 2 + 0.09); root.add(white);
      const cres = decalTex(THREE, 128, 128, (g) => { g.fillStyle = "#d8342c"; g.beginPath(); g.arc(60, 64, 46, 0, 7); g.fill(); g.globalCompositeOperation = "destination-out"; g.beginPath(); g.arc(78, 64, 38, 0, 7); g.fill(); });
      const cm = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshBasicMaterial({ map: cres, transparent: true, polygonOffset: true, polygonOffsetFactor: -4 }));
      cm.position.set(h.x, h.h - 7, h.z + h.d / 2 + 0.12); root.add(cm);
    }
  }

  // ------------------------------------------------ a sandstorm on the western horizon, dunes before it (look only)
  {
    const haze = decalTex(THREE, 512, 128, (g, w, h) => {
      const grd = g.createLinearGradient(0, h, 0, 0); grd.addColorStop(0, "rgba(206,160,104,0.95)"); grd.addColorStop(0.45, "rgba(214,172,120,0.6)"); grd.addColorStop(1, "rgba(220,190,150,0)");
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i++) { const x = Math.random() * w, y = h * (0.25 + Math.random() * 0.5), rr = 10 + Math.random() * 30; const rg = g.createRadialGradient(x, y, 0, x, y, rr); rg.addColorStop(0, "rgba(200,150,95,0.35)"); rg.addColorStop(1, "rgba(200,150,95,0)"); g.fillStyle = rg; g.fillRect(x - rr, y - rr, 2 * rr, 2 * rr); }
    });
    haze.wrapS = THREE.RepeatWrapping; haze.repeat.set(4, 1);
    // a full ring round the map, thickest in the west and north (the open
    // desert), thin over the Nile: the strength rides on vertex alpha
    const ring = new THREE.CylinderGeometry(1750, 1750, 300, 96, 1, true).translate(-50, 120, -380);
    const ca = new Float32Array(ring.attributes.position.count * 4), rp = ring.attributes.position;
    for (let i = 0; i < rp.count; i++) { const a = Math.atan2(rp.getZ(i) + 380, rp.getX(i) + 50), k = Math.max(0, Math.cos(a - Math.atan2(-1, -0.6))); ca.set([1, 1, 1, 0.15 + 0.85 * k * k], i * 4); }
    ring.setAttribute("color", new THREE.BufferAttribute(ca, 4));
    const band = new THREE.Mesh(ring,
      new THREE.MeshBasicMaterial({ map: haze, vertexColors: true, transparent: true, depthWrite: false, fog: false, side: THREE.BackSide }));
    band.renderOrder = -0.5; root.add(band);
    updaters.push((dt) => { haze.offset.x += dt * 0.0035; });
    const dunes = [];
    for (let i = 0; i < 22; i++) { const a = Math.PI * (0.98 + r() * 0.8), R = 1150 + r() * 400; dunes.push([-50 + Math.sin(a) * R * 0.98, -380 + Math.cos(a) * R, 160 + r() * 200, 5 + r() * 9, r() * 3]); }
    const dm = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd8b582, roughness: 1 }), dunes.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    dunes.forEach(([x, z, w, h, a], i) => { m.compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, a), new THREE.Vector3(w, h, w * 0.5)); dm.setMatrixAt(i, m); });
    root.add(dm);
  }
}

// concatenate non-indexed geometries (position, normal, uv, color if all have it)
function mergeList(THREE, list) {
  list = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const keys = ["position", "normal", "uv", "color"].filter((k) => list.every((g) => g.attributes[k]));
  const out = new THREE.BufferGeometry();
  for (const k of keys) {
    const size = list[0].attributes[k].itemSize, n = list.reduce((a, g) => a + g.attributes[k].count, 0), arr = new Float32Array(n * size);
    let o = 0; for (const g of list) { arr.set(g.attributes[k].array, o); o += g.attributes[k].array.length; }
    out.setAttribute(k, new THREE.BufferAttribute(arr, size));
  }
  if (!out.attributes.normal) out.computeVertexNormals();
  out.computeBoundingSphere();
  return out;
}

// Date palms: a ringed, slightly curved trunk and a crown of arching fronds
function addPalms(THREE, root, spots, r, low) {
  if (low) spots = spots.filter((_, i) => i % 2 === 0);
  const trunk = mergeList(THREE, Array.from({ length: 6 }, (_, i) => new THREE.CylinderGeometry(0.2 - i * 0.012, 0.25 - i * 0.012, 1.85, 7, 1, true).translate(0.04 * i * i, 0.93 + i * 1.85, 0).toNonIndexed()));
  const fronds = [];
  for (let k = 0; k < 13; k++) {
    // an arching frond: a narrow strip that rises and droops
    const seg = 6, pos = [], a = (k / 13) * Math.PI * 2 + (k % 2) * 0.2, lift = 0.5 + (k % 3) * 0.25;
    for (let i = 0; i < seg; i++) {
      const t0 = i / seg, t1 = (i + 1) / seg;
      const P = (t) => [t * 4.2, lift * Math.sin(t * Math.PI * 0.75) * 2 - t * t * 2.4];
      const [x0, y0] = P(t0), [x1, y1] = P(t1), w0 = 0.55 * (1 - t0 * 0.7), w1 = 0.55 * (1 - t1 * 0.7);
      pos.push(x0, y0, -w0, x1, y1, -w1, x1, y1, w1, x0, y0, -w0, x1, y1, w1, x0, y0, w0);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.rotateY(a); g.translate(0.4 * 0.4 * 25 / 6, 11.1, 0); g.computeVertexNormals();
    fronds.push(g);
  }
  const fr = mergeList(THREE, fronds);
  const tm = new THREE.InstancedMesh(trunk, new THREE.MeshStandardMaterial({ color: 0x7a5f42, roughness: 1 }), spots.length);
  const fm = new THREE.InstancedMesh(fr, new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }), spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), base = new THREE.Color(0x4f7a32);
  spots.forEach(([x, z], i) => {
    const s = 0.8 + r() * 0.35; q.setFromAxisAngle(up, r() * 6.28); m.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(s, s, s));
    tm.setMatrixAt(i, m); fm.setMatrixAt(i, m); fm.setColorAt(i, base.clone().offsetHSL((r() - 0.5) * 0.05, 0, (r() - 0.5) * 0.1));
  });
  tm.castShadow = fm.castShadow = true;
  root.add(tm, fm);
}

// Feluccas: a long hull, a short mast and the great lateen sail on its
// steep yard, an eye of Horus on the bow. They sail up and down the Nile.
function addFeluccas(THREE, root, updaters, r) {
  const hs = new THREE.Shape(); hs.moveTo(0, 5.2); hs.quadraticCurveTo(1.5, 2.5, 1.4, -3); hs.lineTo(0.9, -4.6); hs.lineTo(-0.9, -4.6); hs.lineTo(-1.4, -3); hs.quadraticCurveTo(-1.5, 2.5, 0, 5.2);
  const hull = new THREE.ExtrudeGeometry(hs, { depth: 1.0, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 1.05, 0);
  const color = (g, c) => { g = g.index ? g.toNonIndexed() : g; const k = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = k.r; a[i + 1] = k.g; a[i + 2] = k.b; } g.setAttribute("color", new THREE.BufferAttribute(a, 3)); g.deleteAttribute("uv"); return g; };
  const wood = mergeList(THREE, [
    color(hull, 0x2f6f9a), color(new THREE.BoxGeometry(2.6, 0.14, 9.4).translate(0, 1.1, 0.3), 0xe8e0cc),
    color(new THREE.CylinderGeometry(0.08, 0.11, 7.5, 6).translate(0, 4.6, 1.4), 0x6b4a2c),
    color(new THREE.CylinderGeometry(0.06, 0.09, 17.5, 6).translate(0, 8.75, 0).rotateX(-0.95).translate(0, 1.6, 4.4), 0x6b4a2c),
    color(new THREE.SphereGeometry(0.3, 8, 6).scale(0.4, 1, 1).translate(1.2, 1.55, 3.4), 0xf2efe6), color(new THREE.SphereGeometry(0.3, 8, 6).scale(0.4, 1, 1).translate(-1.2, 1.55, 3.4), 0xf2efe6),
  ]);
  // the sail: between the yard (from the bow, low, to its high end) and the boom along the deck
  const yA = [0, 1.6, 4.4], yB = [0, 1.6 + 17.5 * Math.cos(0.95), 4.4 - 17.5 * Math.sin(0.95)], clew = [0, 1.9, -4.4];
  const sail = new THREE.BufferGeometry(); sail.setAttribute("position", new THREE.Float32BufferAttribute([...yA, ...yB, ...clew], 3)); sail.computeVertexNormals();
  const n = 9;
  const hm = new THREE.InstancedMesh(wood, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), n);
  const sm = new THREE.InstancedMesh(sail, new THREE.MeshStandardMaterial({ color: 0xf4efe2, roughness: 0.9, side: THREE.DoubleSide }), n);
  hm.frustumCulled = sm.frustumCulled = false; hm.castShadow = sm.castShadow = true;
  root.add(hm, sm);
  const boats = Array.from({ length: n }, (_, i) => ({ x: -900 + r() * 1800, z: NILE.z0 + 10 + r() * (NILE.z1 - NILE.z0 - 20), v: (r() < 0.5 ? -1 : 1) * (1.2 + r() * 1.6), ph: r() * 6 }));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  updaters.push((dt, t) => {
    boats.forEach((b, i) => {
      b.x += b.v * dt; if (b.x > 950) b.x -= 1900; if (b.x < -950) b.x += 1900;
      e.set(0, b.v > 0 ? Math.PI / 2 : -Math.PI / 2, Math.sin(t * 0.8 + b.ph) * 0.03 + (b.v > 0 ? -0.08 : 0.08)); q.setFromEuler(e);
      m.compose(p.set(b.x, Math.sin(t * 1.2 + b.ph) * 0.07 - 0.2, b.z), q, one); hm.setMatrixAt(i, m); sm.setMatrixAt(i, m);
    });
    hm.instanceMatrix.needsUpdate = sm.instanceMatrix.needsUpdate = true;
  });
}

// Camels: one hump, long legs, bright saddle blankets. A caravan walks a
// loop behind Khafre; a few kneel by the start terrace waiting for riders.
function addCamels(THREE, root, updaters, r) {
  const tan = 0xc39a6b;
  const color = (g, c) => { g = g.index ? g.toNonIndexed() : g; const k = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = k.r; a[i + 1] = k.g; a[i + 2] = k.b; } g.setAttribute("color", new THREE.BufferAttribute(a, 3)); g.deleteAttribute("uv"); return g; };
  const rod = (a, b, r0, r1 = r0) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(); const g = new THREE.CylinderGeometry(r1, r0, L, 7).translate(0, L / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); return g.translate(A.x, A.y, A.z); };
  const body = (blanket, rider) => mergeList(THREE, [
    color(new THREE.SphereGeometry(1, 14, 10).scale(0.46, 0.44, 1.05).translate(0, 1.95, 0), tan),
    color(new THREE.SphereGeometry(1, 12, 8).scale(0.36, 0.42, 0.5).translate(0, 2.35, -0.1), tan),
    color(rod([0, 2.0, 0.85], [0, 1.6, 1.45], 0.2, 0.16), tan), color(rod([0, 1.6, 1.45], [0, 2.35, 1.75], 0.16, 0.13), tan),
    color(new THREE.SphereGeometry(1, 10, 8).scale(0.16, 0.18, 0.4).translate(0, 2.4, 1.95), tan),
    color(rod([0, 1.95, -1.0], [0, 1.35, -1.15], 0.05), tan),
    color(new THREE.BoxGeometry(1.0, 0.08, 1.3).translate(0, 2.42, -0.1), blanket),
    color(new THREE.BoxGeometry(1.02, 0.4, 0.06).translate(0, 2.2, 0.55), 0xe8c24a),
    ...(rider ? [color(new THREE.CylinderGeometry(0.22, 0.32, 0.9, 8).translate(0, 3.0, -0.05), rider), color(new THREE.SphereGeometry(0.17, 8, 6).translate(0, 3.6, -0.05), 0x8a5a3a), color(new THREE.SphereGeometry(0.2, 8, 6).scale(1, 0.6, 1).translate(0, 3.72, -0.05), 0xf2efe6)] : []),
  ]);
  const leg = color(new THREE.CylinderGeometry(0.07, 0.1, 1.6, 6).translate(0, -0.8, 0), tan);
  // the caravan path: a loop on the plateau north of Khafre
  const path = [[140, -790], [-120, -790], [-280, -820], [-120, -850], [140, -845], [230, -815]];
  const segs = []; let total = 0;
  for (let i = 0; i < path.length; i++) { const a = path[i], b = path[(i + 1) % path.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); segs.push({ a, b, L, s0: total }); total += L; }
  const at = (s) => { s = ((s % total) + total) % total; const sg = segs.find((x) => s < x.s0 + x.L) ?? segs.at(-1); const t = (s - sg.s0) / sg.L; return [sg.a[0] + (sg.b[0] - sg.a[0]) * t, sg.a[1] + (sg.b[1] - sg.a[1]) * t, Math.atan2(sg.b[0] - sg.a[0], sg.b[1] - sg.a[1])]; };
  const N = 8, kneel = [[-24, -34, 0.8], [-31, -30, 2.1], [32, -36, -0.6], [38, -31, -2.0]];
  const all = N + kneel.length;
  const bodies = new THREE.InstancedMesh(body(0xb8322a, null), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), all);
  const riders = [0, 3];   // two camels carry riders
  const riderMesh = new THREE.InstancedMesh(mergeList(THREE, [color(new THREE.CylinderGeometry(0.22, 0.32, 0.9, 8).translate(0, 3.0, -0.05), 0xf2efe6), color(new THREE.SphereGeometry(0.17, 8, 6).translate(0, 3.6, -0.05), 0x8a5a3a), color(new THREE.SphereGeometry(0.2, 8, 6).scale(1, 0.6, 1).translate(0, 3.72, -0.05), 0xf2efe6)]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), riders.length);
  const legs = new THREE.InstancedMesh(leg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), all * 4);
  for (const mesh of [bodies, riderMesh, legs]) { mesh.frustumCulled = false; mesh.castShadow = true; root.add(mesh); }
  const hips = [[0.26, 1.62, 0.72], [-0.26, 1.62, 0.72], [0.24, 1.62, -0.72], [-0.24, 1.62, -0.72]];
  const m = new THREE.Matrix4(), mc = new THREE.Matrix4(), ml = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), xAxis = new THREE.Vector3(1, 0, 0);
  const s0 = 0;
  const place = (t) => {
    for (let i = 0; i < all; i++) {
      let x, z, a, y = PLATEAU.h, walk = 0;
      if (i < N) { [x, z, a] = at(s0 + t * 1.3 - i * 4.6); walk = t * 3.2 + i * 0.9; y += Math.abs(Math.sin(walk)) * 0.05; }
      else { [x, z, a] = kneel[i - N]; y -= 0.95; }
      mc.compose(p.set(x, y, z), q.setFromAxisAngle(up, a), one);
      bodies.setMatrixAt(i, mc);
      const ri = riders.indexOf(i); if (ri >= 0) riderMesh.setMatrixAt(ri, mc);
      hips.forEach((h, k) => {
        const sw = i < N ? Math.sin(walk + (k === 0 || k === 3 ? 0 : Math.PI)) * 0.35 : (k < 2 ? -1.45 : 1.45);
        ml.compose(p.set(h[0], h[1], h[2]), q.setFromAxisAngle(xAxis, sw), one);
        legs.setMatrixAt(i * 4 + k, m.multiplyMatrices(mc, ml));
      });
    }
    bodies.instanceMatrix.needsUpdate = riderMesh.instanceMatrix.needsUpdate = legs.instanceMatrix.needsUpdate = true;
  };
  place(0);
  updaters.push((dt, t) => place(t));
}

// ---------------------------------------------------------------- the map
export const GIZA = {
  id: "giza",
  name: "Giza Plateau",
  blurb: "The Sphinx, the three pyramids and the gods of Egypt, on a hot late afternoon above the Nile.",
  city: {
    // the village of Nazlet el-Samman round the start pad: brick and
    // plaster apartment blocks along narrow lanes; the plateau shelf
    // (a landmark) keeps the desert to the north open
    seed: 2560, townRadius: VILLAGE_R, margin: 260, startClear: 26,
    grid: { avenue: { spacing: 60, width: 14, offset: 5 }, street: { spacing: 48, width: 12, offset: 32 } },
    lots: { frontage: [9, 15], split: 30 },
    near: [25, 33], far: [14, 24], nearDist: 60,
    tower: { chance: 0 },
    parkChance: 0,
    hospitalClear: 6,
    landmarks: LANDMARKS,
  },
  // late afternoon: a low sun from the south-west lights the faces you see
  // from the start; a dusty sky (look only)
  theme: {
    skyTop: 0x5f86b8, skyLow: 0xf0c48e, sun: 0xffc07a, sunIntensity: 2.6, sunDir: [-0.82, 0.3, 0.48],
    hemiSky: 0xf3d6b0, hemiGround: 0x8a6a46, hemiIntensity: 0.95, exposure: 1.04,
    ground: "#d6b98a", road: "#8f7a5c", roadLine: "#e8dcc0",
    buildings: [0xb5653f, 0xc77a4c, 0xd8b48a, 0xe6d3b0, 0xa85a3a, 0xcf9f6e, 0xe2c79c, 0x9c5a3c, 0xd9c2a0],
    windowColor: "#3d3129", litWindows: false, night: false, fogFar: 2700,
    asphalt: "#6e6254", centerLine: "#e6d8b8",
  },
  env: { palms: true, punched: 1, domes: 0.06, plazaColor: null, clouds: 3, roofProps: 0xbfae94, waterTanks: 0, streetTrees: false, maxCars: 60 },
  decorate,
};
