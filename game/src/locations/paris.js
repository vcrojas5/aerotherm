// ============================================================
// Paris: the Street Race city. A compact Paris (about 900 m across) on a
// 38 °C heatwave night, laid out like the real one with the distances
// shrunk: the Arc de Triomphe due north of the Eiffel Tower, the
// Champs-Élysées running east from the Arc, the Seine between them, and
// the Esplanade des Invalides on the left bank.
//
//   x east, z south (north is -z), metres; see src/sim/world.js.
//
//         Arc de Triomphe (G2) <==== Champs-Élysées (baguette) ==== G1
//              |                                                   ^
//         Trocadéro                                    Grand Palais |
//   ~~~~~~~~~ Pont d'Iéna ~~~~~~~ Seine ~~~~~~~~~~ Pont Alexandre III ~~~
//              v                                                   |
//         Eiffel Tower (G3) ===== home straight ======> Esplanade (start / finish)
//
// The race (src/sim/missions.js ROUTE_PARIS_LAP) goes through three of
// them: under the Eiffel Tower between its legs, through the Arc's great
// vault, and under a giant baguette laid across the Champs-Élysées.
//
// Every solid the drone can hit is in city.landmarks (boxes, some of them
// raised: y0 > 0 is clear underneath). The drawing code below (decorate)
// builds each landmark from the same constants, so what you see is what
// you hit. Real dimensions where the drone meets them: the Arc is 50 m
// tall, 45 m wide and 22 m deep with a 14.62 m x 29.19 m vault and
// 8.44 m x 18.68 m side vaults; the Eiffel Tower stands on a 125 m
// square with 25 m pillars, its first floor at 57 m and second at 116 m.
// ============================================================

// ---------------------------------------------------------------- layout
// Larger than life: the landmarks are drawn bigger than the real ones (the
// game's city is compact; a real-size tower would look small over it).
// The Eiffel Tower and the Arc are 1.5 times their real size.
export const EIFFEL = { x: -300, z: 0, s: 1.5, base: 125 * 1.5, floor1: 57 * 1.5, floor2: 115.7 * 1.5, top: 330 * 1.5 };
const AS = 1.5;
export const ARC = { x: -277.5, z: -300, s: AS, depth: 22 * AS, width: 45 * AS, height: 50 * AS, vaultW: 14.62 * AS, vaultH: 29.19 * AS, sideW: 8.44 * AS, sideH: 18.68 * AS };
// the baguette: an arch across the Champs-Élysées (north-south), its ends
// on the pavements `span` apart, its underside `clear` metres up at the
// middle; about 62 m along the crust and 9 m thick (a real one is about
// 60 cm by 6 cm)
export const BAGUETTE = { x: -150, z: -300, span: 36, r: 4.6, clear: 22 };
export const SEINE = { z0: -150, z1: -95 };
export const CHAMPS = { z: -300, x0: -225, x1: -12 };
export const ESPLANADE = { x0: -45, x1: 45, z0: SEINE.z1, z1: 150 };
export const CHAMP_DE_MARS = { x0: -372, x1: -228, z0: 62, z1: 430 };
export const ETOILE = { r: 72 };
export const INVALIDES = { x: 0, z: 205 };
export const GRAND_PALAIS = { x: -56, z: -205, w: 72, d: 76 };
export const PETIT_PALAIS = { x: 50, z: -207, w: 52, d: 68 };
// the two palaces' fronts on the avenue between them: x of the wall, the way out (+1 east), length, height
export const palaisColonnades = () => [
  { kind: "grandpalais", x: GRAND_PALAIS.x + GRAND_PALAIS.w / 2, out: 1, z: GRAND_PALAIS.z, d: GRAND_PALAIS.d, h: 21 },
  { kind: "petitpalais", x: PETIT_PALAIS.x - PETIT_PALAIS.w / 2, out: -1, z: PETIT_PALAIS.z, d: PETIT_PALAIS.d, h: 18 },
];
export const BRIDGES = [
  { name: "Pont d'Iéna", x: -300, w: 35, deck: 8 },
  { name: "Pont Alexandre III", x: 0, w: 40, deck: 8, pylons: true },
];
export const CROISSANT = { x: 34, z: 52, w: 24, d: 15, h: 9 };
export const MACARONS = { x: 108, z: -300, r: 8, n: 6, step: 4.6 };   // Place de la Concorde
export const CHAILLOT = { gap: 64, z: -196 };
export const SACRE_COEUR = { x: 0, z: -790, hill: 46 };
export const MOULIN_ROUGE = { x: 0, z: -580 };
export const OBELISK = { x: 128, z: -300 };
// the finish line: a giant croissant standing on its horns across the home
// straight; the last gate stands under its curve
export const CROISSANT_ARCH = { x: -40, z: 0, span: 36, clear: 27, rMid: 6.6, rEnd: 2 };
// the Mona Lisa's frame, empty (she has been "borrowed" again), 42 m tall
// on the north quay, framing the Grand Palais: you fly through it
export const FRAME = { x: 0, z: -158, half: 17, sill: 4, top: 42, bar: 3.6, depth: 2.4 };
// paper bags of giant baguettes on rooftops beside the route (each stands
// on a block's roof; the solid runs from the ground to the loaves' tips)
export const BAGS = [
  { x: -59, z: -324 }, { x: -182, z: -324 }, { x: -117, z: -276 }, { x: 39, z: -276 },
  { x: 40, z: -324 }, { x: -151, z: -24 }, { x: -121, z: 24 }, { x: -179, z: 24 },
].map((b) => ({ ...b, w: 8, d: 6, h: 52 }));
export const CAMEMBERT = { x: -300, z: 150, r: 10, h: 6 };
export const STATUE = { x: -26, z: 92 };
// strings of tricolour pennants across the streets (x: where they cross)
export const BUNTING = [
  { x: -110, z: 0, half: 19 }, { x: -185, z: 0, half: 19 },
  { x: -60, z: -300, half: 19 }, { x: -100, z: -300, half: 19 }, { x: -190, z: -300, half: 19 },
].map((b) => ({ ...b, y0: 23, h: 25 }));
// a bridge's deck rises over the river (the river is at street level
// here, so the bridges hump up to let the boats under): deck top and
// underside at `dz` metres from the river's middle
export const BRIDGE = { half: 31.5, top: 5.6, under: 4.6, river: (SEINE.z1 - SEINE.z0) / 2 };
export const bridgeTop = (dz) => 0.3 + BRIDGE.top * Math.max(0, 1 - (dz / BRIDGE.half) ** 2);
export const bridgeUnder = (dz) => Math.max(0, BRIDGE.under * (1 - (dz / BRIDGE.river) ** 2));

// Eiffel Tower profile (half widths from the tower's centre line, m):
// the outer edge of the pillars and their inner edge at height y.
// Pillars are 25 m square at the ground (base 125 m), the tower is about
// 70 m wide at the first floor and 41 m at the second.
const OUTER = [[0, 62.5], [12, 54.5], [24, 48], [36, 42.5], [48, 38.3], [57, 35], [70, 31.2], [85, 27.2], [100, 23.6], [115.7, 20.5], [150, 15], [200, 9.5], [276, 5], [330, 1.2]];
const LEGW = [[0, 25], [57, 14], [115.7, 10]];
const interp = (tab, y) => {
  if (y <= tab[0][0]) return tab[0][1];
  for (let i = 1; i < tab.length; i++) if (y <= tab[i][0]) { const [y0, a] = tab[i - 1], [y1, b] = tab[i]; return a + (b - a) * (y - y0) / (y1 - y0); }
  return tab[tab.length - 1][1];
};
export const eiffelOuter = (y) => EIFFEL.s * interp(OUTER, y / EIFFEL.s);
export const eiffelLegWidth = (y) => EIFFEL.s * interp(LEGW, y / EIFFEL.s);

// The decorative arches between the pillars (Sauvestre's): a band of iron
// lattice springing from the pillars' inner edges at 22 m and rising to
// just under the first floor, leaning with the tower's outer face.
// eiffelArchPoint(theta, dr): a point on the arch's centre line (dr = 0)
// or `dr` metres off it radially, as { a: along the side from the centre,
// y, n: out from the centre }.
export const EIFFEL_ARCH = { spring: 22 * EIFFEL.s, band: 3 * EIFFEL.s, depth: 1.6 * EIFFEL.s, inset: 2 * EIFFEL.s };
const ARCH_SEGS = 12;
const ARCH_SIDES = [{ axis: "z", s: -1 }, { axis: "z", s: 1 }, { axis: "x", s: -1 }, { axis: "x", s: 1 }];
export function eiffelArchPoint(theta, dr = 0) {
  const ys = EIFFEL_ARCH.spring, R = eiffelOuter(ys) - eiffelLegWidth(ys) + dr;
  const y = ys + R * Math.sin(theta);
  return { a: R * Math.cos(theta), y, n: eiffelOuter(y) - EIFFEL_ARCH.inset };
}

// ---------------------------------------------------------------- solids
// Each leaning pillar is a stack of boxes (6 m bands near the ground,
// where the lean is steepest), each band the pillar's average footprint
// over its height, so the solid follows the iron to within about a metre.
function eiffelSolids() {
  const E = EIFFEL, out = [];
  const bands = [0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 51].map((y) => y * E.s);
  const upper = [62, 72, 82, 92, 102, 112].map((y) => y * E.s);
  const pillar = (y0, y1) => {
    const ym = (y0 + y1) / 2, o = eiffelOuter(ym), i = o - eiffelLegWidth(ym), c = (o + i) / 2, w = o - i;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push({ kind: "eiffel", x: E.x + sx * c, z: E.z + sz * c, w, d: w, h: y1, y0, clearance: 6 });
  };
  for (let k = 0; k < bands.length - 1; k++) pillar(bands[k], bands[k + 1]);
  // first floor: a square ring of girders and decks (51-62 m) round a
  // central opening (the glass floor looks down through it)
  const o1 = eiffelOuter(E.floor1), hole = 13 * E.s, f0 = 51 * E.s, f1 = 62 * E.s;
  for (const s of [-1, 1]) {
    out.push({ kind: "eiffel", x: E.x, z: E.z + s * (o1 + hole) / 2, w: 2 * o1, d: o1 - hole, h: f1, y0: f0, clearance: 0 });
    out.push({ kind: "eiffel", x: E.x + s * (o1 + hole) / 2, z: E.z, w: o1 - hole, d: 2 * hole, h: f1, y0: f0, clearance: 0 });
  }
  for (let k = 0; k < upper.length - 1; k++) pillar(upper[k], upper[k + 1]);
  // the four iron arches between the pillars, segment by segment
  for (const side of ARCH_SIDES) for (let k = 0; k < ARCH_SEGS; k++) {
    const t0 = (k / ARCH_SEGS) * Math.PI, t1 = ((k + 1) / ARCH_SEGS) * Math.PI, pts = [];
    for (const t of [t0, t1]) for (const r of [-1, 1]) pts.push(eiffelArchPoint(t, r * EIFFEL_ARCH.band / 2));
    const as = pts.map((q) => q.a), ys = pts.map((q) => q.y), ns = pts.map((q) => q.n);
    const a0 = Math.min(...as), a1 = Math.max(...as), n0 = Math.min(...ns) - EIFFEL_ARCH.depth / 2, n1 = Math.max(...ns) + EIFFEL_ARCH.depth / 2;
    const am = (a0 + a1) / 2, nm = (n0 + n1) / 2;
    const [x, z, w, d] = side.axis === "z" ? [E.x + am, E.z + side.s * nm, a1 - a0, n1 - n0] : [E.x + side.s * nm, E.z + am, n1 - n0, a1 - a0];
    out.push({ kind: "eiffel", x, z, w, d, h: Math.max(...ys), y0: Math.min(...ys), clearance: 0 });
  }
  // second floor and the tower above it (beyond the 120 m flight ceiling)
  const o2 = eiffelOuter(E.floor2);
  out.push({ kind: "eiffel", x: E.x, z: E.z, w: 2 * o2, d: 2 * o2, h: E.top, y0: 112 * E.s, clearance: 0 });
  return out;
}

// The Arc: two piers, each pierced by a side vault (north-south), and the
// attic over the great vault (east-west). The vaults' round tops are
// approximated by two steps.
function arcSolids() {
  const A = ARC, out = [], hw = A.vaultW / 2, sw = A.sideW / 2;
  const pierD = A.width / 2 - hw, pz = hw + pierD / 2;
  for (const s of [-1, 1]) {
    const z = A.z + s * pz;
    // either side of the side vault, full height
    for (const e of [-1, 1]) out.push({ kind: "arc", x: A.x + e * (A.depth / 2 + sw) / 2, z, w: A.depth / 2 - sw, d: pierD, h: A.height, clearance: 10 });
    // over the side vault (16.5 m: its 18.7 m round top, stepped)
    out.push({ kind: "arc", x: A.x, z, w: 2 * sw, d: pierD, h: A.height, y0: A.sideH - 2.2, clearance: 0 });
  }
  // over the great vault: 27.5 m in the middle, 23.5 m near its sides
  out.push({ kind: "arc", x: A.x, z: A.z, w: A.depth, d: 9, h: A.height, y0: A.vaultH - 1.7, clearance: 0 });
  for (const s of [-1, 1]) out.push({ kind: "arc", x: A.x, z: A.z + s * (4.5 + (hw - 4.5) / 2), w: A.depth, d: hw - 4.5, h: A.height, y0: A.vaultH - 5.7, clearance: 0 });
  return out;
}

// Arches made of bread lie in a north-south plane across a street: their
// centre lines are sampled as { dz, y, r } (r: the loaf's radius there).
// The baguette: a parabola from the pavements (dz = +-span/2) to the top,
// its underside `clear` metres up at the middle.
export function baguettePath(n = 48) {
  const B = BAGUETTE, h = B.clear + B.r, L = B.span / 2, out = [];
  for (let i = 0; i <= n; i++) { const dz = -L + (2 * L * i) / n; out.push({ dz, y: B.r + (h - B.r) * (1 - (dz / L) ** 2), r: B.r }); }
  return out;
}
// The croissant: a crescent standing on its horns, fat in the middle.
export function croissantPath(n = 48) {
  const C = CROISSANT_ARCH, L = C.span / 2, H = C.clear + C.rMid - C.rEnd, out = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI, dz = -L * Math.cos(t), y = C.rEnd + H * Math.sin(t);
    out.push({ dz, y, r: C.rEnd + (C.rMid - C.rEnd) * Math.sin(t) ** 0.9 });
  }
  return out;
}
// Solids for such an arch: one box per stretch of the centre line, as
// tight as a box can be round a round loaf (its section reaches r * |ty|
// along z, t being the line's direction, the steepest piece of the stretch
// counting, and r up and down). The drawn loaf is `kx` times its
// radius wide and up to `kr` times it in its own plane (a croissant's
// lobes bulge), so the box takes those too.
export const LOAF_SHAPE = { baguette: { kx: 1.08, kr: 0.86, lobes: 0, lobeAmp: 0 }, croissant: { kx: 1.08, kr: 0.9, lobes: 7, lobeAmp: 0.18 } };
function tubeSolids(kind, x, z, path, shape, every = 2) {
  const out = [], grow = 1 + shape.lobeAmp;
  for (let i = 0; i < path.length - 1; i += every) {
    const seg = path.slice(i, Math.min(path.length, i + every + 1));
    let tz = 0, ty = 0;
    for (let k = Math.max(0, i - 1); k < Math.min(path.length - 1, i + every + 1); k++) { const a = path[k], b = path[k + 1], L = Math.hypot(b.dz - a.dz, b.y - a.y) || 1; tz = Math.max(tz, Math.abs(b.dz - a.dz) / L); ty = Math.max(ty, Math.abs(b.y - a.y) / L); }
    if (i === 0 || i + every >= path.length - 1) tz = ty = 1;     // the feet: the drawn ends curl into the ground
    const r = Math.max(...seg.map((q) => q.r)) * grow, rp = r * shape.kr;
    const z0 = Math.min(...seg.map((q) => q.dz)) - rp * ty, z1 = Math.max(...seg.map((q) => q.dz)) + rp * ty;
    const y0 = Math.min(...seg.map((q) => q.y)) - rp, y1 = Math.max(...seg.map((q) => q.y)) + rp;
    out.push({ kind, x, z: z + (z0 + z1) / 2, w: 2 * r * shape.kx, d: Math.max(0.5, z1 - z0), h: y1, y0: y0 < 0.5 ? 0 : y0, clearance: 0 });
  }
  return out;
}
const baguetteSolids = () => tubeSolids("baguette", BAGUETTE.x, BAGUETTE.z, baguettePath(), LOAF_SHAPE.baguette);
const croissantSolids = () => tubeSolids("croissantarch", CROISSANT_ARCH.x, CROISSANT_ARCH.z, croissantPath(), LOAF_SHAPE.croissant);

function otherSolids() {
  const out = [];
  // Seine: open water (no buildings; nothing to hit)
  out.push({ kind: "seine", x: -150, z: (SEINE.z0 + SEINE.z1) / 2, w: 2400, d: SEINE.z1 - SEINE.z0, h: 0, clearance: 4 });
  // lawns and squares kept open
  const rect = (kind, r, clearance = 0) => out.push({ kind, x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, w: r.x1 - r.x0, d: r.z1 - r.z0, h: 0, clearance });
  rect("lawn", ESPLANADE);
  rect("lawn", CHAMP_DE_MARS);
  rect("place", { x0: ARC.x - ETOILE.r, x1: ARC.x + ETOILE.r, z0: ARC.z - ETOILE.r, z1: ARC.z + ETOILE.r });   // Étoile
  rect("place", { x0: -350, x1: -250, z0: SEINE.z0 - 50, z1: SEINE.z0 });                                       // Trocadéro gardens
  rect("place", { x0: 60, x1: 160, z0: -345, z1: -255 });                                                       // Place de la Concorde
  // Grand Palais: stone halls under a glass barrel vault (stepped to 40 m)
  const G = GRAND_PALAIS;
  out.push({ kind: "grandpalais", x: G.x, z: G.z, w: G.w, d: G.d, h: 21, clearance: 0 });
  for (const [w, h] of [[46, 30], [40, 34.5], [32, 37], [16, 40]]) out.push({ kind: "grandpalais", x: G.x, z: G.z, w, d: G.d - 6, h, clearance: 0 });
  const P = PETIT_PALAIS;
  out.push({ kind: "petitpalais", x: P.x, z: P.z, w: P.w, d: P.d, h: 18, clearance: 0 });
  out.push({ kind: "petitpalais", x: P.x, z: P.z + P.d / 2 - 12, w: 18, d: 18, h: 31, clearance: 0 });
  // their colonnades along the avenue between them (the columns stand 0.9 m proud of the walls)
  for (const c of palaisColonnades()) out.push({ kind: c.kind, x: c.x + (c.out * 0.9) / 2, z: c.z, w: 0.9, d: c.d, h: c.h, clearance: 0 });
  // Pont Alexandre III's four gilded pylons (17 m columns, statues to 22 m)
  for (const sx of [-1, 1]) for (const z of [SEINE.z1 + 4, SEINE.z0 - 4]) out.push({ kind: "pylon", x: sx * 24, z, w: 6, d: 6, h: 22, clearance: 2 });
  // Palais de Chaillot: two wings either side of the Trocadéro terrace
  for (const s of [-1, 1]) {
    const x0 = EIFFEL.x + s * CHAILLOT.gap / 2;
    out.push({ kind: "chaillot", x: x0 + s * 15, z: CHAILLOT.z, w: 30, d: 26, h: 26, clearance: 4 });       // pavilion
    out.push({ kind: "chaillot", x: x0 + s * 62, z: CHAILLOT.z + 8, w: 64, d: 16, h: 21, clearance: 4 });   // gallery
    out.push({ kind: "chaillot", x: x0 + s * 100, z: CHAILLOT.z + 34, w: 16, d: 44, h: 21, clearance: 4 }); // wing end
  }
  // Les Invalides: the long front and the gilded dome (107 m)
  const I = INVALIDES;
  out.push({ kind: "invalides", x: I.x, z: I.z - 20, w: 190, d: 34, h: 27, clearance: 4 });   // walls to 21 m, slate roof to 27
  out.push({ kind: "invalides", x: I.x, z: I.z + 28, w: 58, d: 58, h: 30, clearance: 0 });
  out.push({ kind: "invalides", x: I.x, z: I.z + 28, w: 30, d: 30, h: 70, clearance: 0 });
  out.push({ kind: "invalides", x: I.x, z: I.z + 28, w: 22, d: 22, h: 82, clearance: 0 });
  out.push({ kind: "invalides", x: I.x, z: I.z + 28, w: 6, d: 6, h: 107, clearance: 0 });
  // giant croissant on the esplanade, giant macarons on the Concorde
  out.push({ kind: "croissant", x: CROISSANT.x, z: CROISSANT.z, w: CROISSANT.w, d: CROISSANT.d, h: CROISSANT.h, clearance: 0 });
  out.push({ kind: "macarons", x: MACARONS.x, z: MACARONS.z, w: 2 * MACARONS.r, d: 2 * MACARONS.r, h: MACARONS.n * MACARONS.step + 1, clearance: 2 });
  // Montmartre: the hill and the basilica on it, far to the north
  const S = SACRE_COEUR;
  out.push({ kind: "montmartre", shape: "pyramid", x: S.x, z: S.z + 40, w: 420, h: S.hill, clearance: 0 });
  out.push({ kind: "sacrecoeur", x: S.x, z: S.z, w: 44, d: 70, h: S.hill + 34, clearance: 0 });
  out.push({ kind: "sacrecoeur", x: S.x, z: S.z - 6, w: 20, d: 20, h: S.hill + 83, clearance: 0 });
  const M = MOULIN_ROUGE;
  out.push({ kind: "moulinrouge", x: M.x, z: M.z, w: 30, d: 14, h: 11, clearance: 0 });
  out.push({ kind: "moulinrouge", x: M.x, z: M.z, w: 8, d: 8, h: 29, clearance: 0 });
  out.push({ kind: "luxor", x: OBELISK.x, z: OBELISK.z, w: 4.6, d: 4.6, h: 5, clearance: 0 });
  out.push({ kind: "luxor", x: OBELISK.x, z: OBELISK.z, w: 2.6, d: 2.6, h: 28, clearance: 0 });
  // bridge decks, 2.5 m at a time (raised where the river runs under them)
  const zc = (SEINE.z0 + SEINE.z1) / 2;
  for (const b of BRIDGES) for (let a = -BRIDGE.half; a < BRIDGE.half - 1e-6; a += 2.5) {
    const e = Math.min(BRIDGE.half, a + 2.5), mid = Math.max(a, Math.min(e, 0));
    const top = Math.max(bridgeTop(a), bridgeTop(e), bridgeTop(mid)), under = Math.min(bridgeUnder(a), bridgeUnder(e));
    out.push({ kind: "bridge", x: b.x, z: zc + (a + e) / 2, w: b.w, d: e - a, h: top, y0: under > 0.3 ? under : 0, clearance: 0 });
  }
  // the Mona Lisa's frame: sill, posts and top bar
  const Fr = FRAME, fw = 2 * (Fr.half + Fr.bar);
  out.push({ kind: "frame", x: Fr.x, z: Fr.z, w: fw, d: Fr.depth, h: Fr.sill, y0: Fr.sill - Fr.bar, clearance: 0 });
  for (const s of [-1, 1]) out.push({ kind: "frame", x: Fr.x + s * (Fr.half + Fr.bar / 2), z: Fr.z, w: Fr.bar, d: Fr.depth, h: Fr.top, clearance: 0 });
  out.push({ kind: "frame", x: Fr.x, z: Fr.z, w: fw, d: Fr.depth, h: Fr.top, y0: Fr.top - Fr.bar, clearance: 0 });
  // (a negative clearance: the lot under the bag is still built on)
  for (const b of BAGS) out.push({ kind: "bag", x: b.x, z: b.z, w: b.w, d: b.d, h: b.h, clearance: -50 });
  out.push({ kind: "camembert", x: CAMEMBERT.x, z: CAMEMBERT.z, w: 2 * CAMEMBERT.r, d: 2 * CAMEMBERT.r, h: CAMEMBERT.h + 1.5, clearance: 0 });
  out.push({ kind: "statue", x: STATUE.x, z: STATUE.z, w: 4, d: 4, h: 9.5, clearance: 0 });
  for (const b of BUNTING) out.push({ kind: "bunting", x: b.x, z: b.z, w: 0.6, d: 2 * b.half, h: b.h, y0: b.y0, clearance: 0 });
  // the Moulin Rouge's sails turn in front of its tower: their whole disc is solid
  out.push({ kind: "moulinrouge", x: MOULIN_ROUGE.x, z: MOULIN_ROUGE.z + 4.8, w: 21, d: 1.6, h: 28.5, y0: 7.5, clearance: 0 });
  return out;
}

export const PARIS_LANDMARKS = [...eiffelSolids(), ...arcSolids(), ...baguetteSolids(), ...croissantSolids(), ...otherSolids()];

// ---------------------------------------------------------------- map
export const PARIS = {
  id: "paris",
  name: "Paris",
  blurb: "Haussmann boulevards, the Seine and the Eiffel Tower lit gold on a heatwave night.",
  // Haussmann Paris: six storeys of cream stone under a zinc roof, the
  // same height street after street (about 22-28 m to the roof).
  city: {
    seed: 1889, margin: 260, startClear: 30,
    grid: { avenue: { spacing: 100, width: 22 }, street: { spacing: 75, width: 38 } },
    lots: { frontage: [13, 22], split: 40 },
    near: [22.5, 28], far: [20, 27], nearDist: 100,
    tower: { chance: 0 },
    parkChance: 0.02,
    landmarks: PARIS_LANDMARKS,
  },
  theme: {
    // a warm city night: sodium-lit streets under a deep blue sky
    skyTop: 0x060b22, skyLow: 0x3a2f45, sun: 0xb8c8ff, sunIntensity: 0.5, sunDir: [-0.35, 0.45, -0.82],
    hemiSky: 0x8c7d6a, hemiGround: 0x3c2c1c, hemiIntensity: 0.95, exposure: 1.28,
    ground: "#3d3a38", road: "#26262a", roadLine: "#c9b46a",
    // limestone: warm cream to grey-beige
    buildings: [0xe6dcc4, 0xddd0b4, 0xd9cfba, 0xe9e0cb, 0xcfc4ab, 0xe2d5bb, 0xd4c8b0, 0xebe3d2],
    windowColor: "#2b3140", litWindows: true, litIntensity: 1.25, night: true, fogFar: 1500,
    asphalt: "#2b2a2c", centerLine: "#d8d2c0",
  },
  env: { parkColor: 0x2d4630, plazaColor: 0x7d776c, clouds: 6, maxCars: 160, waterTanks: 0, punched: 1 },
};

// ============================================================
// Drawing (browser only): called by src/render/environment.js once the
// city is built. Everything is merged or instanced (a few dozen draw
// calls for the whole city's landmarks). Nothing here is solid: the
// solids are PARIS_LANDMARKS above, built from the same constants.
// ============================================================

// three's own helpers are not imported here (this file is also loaded by
// the simulation in Node); decorate() receives THREE from the renderer.
function mergeGeos(THREE, geos) {
  const parts = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const color = parts.every((p) => p.attributes.color);
  let n = 0;
  for (const p of parts) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = color ? new Float32Array(n * 3) : null;
  let o = 0;
  for (const p of parts) {
    const c = p.attributes.position.count;
    pos.set(p.attributes.position.array, o * 3);
    if (p.attributes.normal) nor.set(p.attributes.normal.array, o * 3);
    if (p.attributes.uv) uv.set(p.attributes.uv.array, o * 2);
    if (col) col.set(p.attributes.color.array, o * 3);
    o += c;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  if (col) g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

export function decorateParis({ THREE, root, world, map, rand, night, updaters, blocked }) {
  const theme = map.theme;
  const tex = (w, h, draw, repeat = true, srgb = true) => {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  const merge = (geos) => mergeGeos(THREE, geos);
  const tint = (g, color) => {
    const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[3 * i] = c.r; a[3 * i + 1] = c.g; a[3 * i + 2] = c.b; }
    g.setAttribute("color", new THREE.BufferAttribute(a, 3));
    return g;
  };
  const box = (w, h, d, x, y, z, color) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y + h / 2, z); return color === undefined ? g : tint(g, color); };
  const add = (geo, mat, { shadow = false } = {}) => { const m = new THREE.Mesh(geo, mat); if (shadow) m.castShadow = true; m.receiveShadow = true; root.add(m); return m; };
  // a soft additive glow (lamps, uplights, sparkles)
  const glowTex = tex(64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.3, "rgba(255,255,255,0.6)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, w, w); }, false, false);
  const glows = (pts, color, size, opacity = 1) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pts.flat()), 3));
    const m = new THREE.PointsMaterial({ color, size, map: glowTex, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    const p = new THREE.Points(g, m); p.frustumCulled = false; root.add(p); return p;
  };
  // a quad from four corners (a b c d counter-clockwise seen from the front)
  const quad = (a, b, c, d, uv = [[0, 0], [1, 0], [1, 1], [0, 1]]) => {
    const g = new THREE.BufferGeometry();
    const P = [a, b, c, a, c, d], U = [uv[0], uv[1], uv[2], uv[0], uv[2], uv[3]];
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P.flat()), 3));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(U.flat()), 2));
    g.computeVertexNormals();
    return g;
  };
  const stoneCol = (b) => theme.buildings[Math.abs(Math.round(b.x * 3.1 + b.z * 1.7)) % 97 % theme.buildings.length];

  // ---------------------------------------------------------- textures
  // limestone ashlar: courses every 0.6 m, joints, a little weathering
  const ashlar = tex(256, 256, (g, w, h) => {
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { const k = 200 + Math.random() * 55; g.fillStyle = `rgba(${k},${k - 8},${k - 22},0.18)`; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
    g.fillStyle = "rgba(90,70,40,0.13)";
    for (let y = 0; y < h; y += 32) { g.fillRect(0, y, w, 2); for (let x = (y / 32) % 2 ? 0 : 40; x < w; x += 80) g.fillRect(x, y, 2, 32); }
  });
  const ironLattice = tex(128, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = "#ffffff"; g.lineCap = "square";
    g.lineWidth = 12; g.beginPath(); g.moveTo(5, 0); g.lineTo(5, h); g.moveTo(w - 5, 0); g.lineTo(w - 5, h); g.stroke();   // corner girders
    g.lineWidth = 6; g.beginPath(); g.moveTo(0, 3); g.lineTo(w, 3); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();      // struts
    g.lineWidth = 5; g.beginPath();
    for (const y0 of [0, h / 2]) { g.moveTo(0, y0); g.lineTo(w, y0 + h / 2); g.moveTo(w, y0); g.lineTo(0, y0 + h / 2); }   // X bracing
    g.stroke();
    g.lineWidth = 3; g.globalAlpha = 0.85; g.beginPath();
    for (let y = 0; y < h; y += 32) { g.moveTo(w / 2, y); g.lineTo(w / 2, y + 16); }
    g.stroke();
  }, true, true);

  // ---------------------------------------------------------- the Eiffel Tower
  {
    const E = EIFFEL, faces = [];
    // a tapering square tube between two profiles: for every band the
    // four faces of the section [lo, hi] (x and z, about the corner `c`)
    const frustum = (ys, span, cx, cz, sx, sz, vScale = 8) => {
      for (let k = 0; k < ys.length - 1; k++) {
        const y0 = ys[k], y1 = ys[k + 1], [l0, h0] = span(y0), [l1, h1] = span(y1);
        const P = (y, a, b) => [E.x + cx + sx * a, y, E.z + cz + sz * b];
        const v0 = y0 / vScale, v1 = y1 / vScale;
        const uv = [[0, v0], [1, v0], [1, v1], [0, v1]];
        faces.push(quad(P(y0, h0, l0), P(y0, h0, h0), P(y1, h1, h1), P(y1, h1, l1), uv));   // outer x face
        faces.push(quad(P(y0, l0, h0), P(y0, h0, h0), P(y1, h1, h1), P(y1, l1, h1), uv));   // outer z face
        faces.push(quad(P(y0, l0, l0), P(y0, l0, h0), P(y1, l1, h1), P(y1, l1, l1), uv));   // inner x face
        faces.push(quad(P(y0, l0, l0), P(y0, h0, l0), P(y1, h1, l1), P(y1, l1, l1), uv));   // inner z face
      }
    };
    const legSpan = (y) => { const o = eiffelOuter(y); return [o - eiffelLegWidth(y), o]; };
    const S = E.s, lower = [0, 4, 9, 15, 22, 30, 39, 48, 57].map((y) => y * S), upper = [62, 75, 88, 100, 112].map((y) => y * S);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { frustum(lower, legSpan, 0, 0, sx, sz); frustum(upper, legSpan, 0, 0, sx, sz); }
    // the top: one shaft from the second floor to the third (276 m)
    const shaft = [118, 140, 165, 195, 230, 276].map((y) => y * S);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) frustum(shaft, (y) => [0, eiffelOuter(y)], 0, 0, sx, sz, 10);
    // the arches
    const N = 28;
    for (const side of ARCH_SIDES) for (const off of [-EIFFEL_ARCH.depth / 2, EIFFEL_ARCH.depth / 2]) for (let k = 0; k < N; k++) {
      const t0 = (k / N) * Math.PI, t1 = ((k + 1) / N) * Math.PI;
      const pt = (t, dr) => { const q = eiffelArchPoint(t, dr); const n = q.n + off; return side.axis === "z" ? [E.x + q.a, q.y, E.z + side.s * n] : [E.x + side.s * n, q.y, E.z + q.a]; };
      const hb = EIFFEL_ARCH.band / 2;
      faces.push(quad(pt(t0, -hb), pt(t1, -hb), pt(t1, hb), pt(t0, hb), [[k / 2, 0], [(k + 1) / 2, 0], [(k + 1) / 2, 0.5], [k / 2, 0.5]]));
    }
    const iron = new THREE.MeshStandardMaterial({ color: 0x6a4526, map: ironLattice, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.7, metalness: 0.35,
      emissive: night ? 0xffa24a : 0x000000, emissiveMap: ironLattice, emissiveIntensity: night ? 1.05 : 0 });
    const towerGeo = merge(faces);
    const tower = add(towerGeo, iron, { shadow: true });
    tower.frustumCulled = false;
    // the glow of the lamps inside the lattice: from afar the tower reads
    // as one lit shape, not a web of lines
    if (night) {
      const haze = new THREE.Mesh(towerGeo, new THREE.MeshBasicMaterial({ color: 0xff9a40, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      haze.frustumCulled = false; root.add(haze);
    }

    // decks: first floor (a ring round its glass-floored opening) and second
    const deckTex = tex(256, 128, (g, w, h) => {
      g.fillStyle = "#5a3a20"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#ffe0a0"; for (let x = 4; x < w; x += 16) g.fillRect(x, 40, 10, 34);               // lit glass pavilions
      g.fillStyle = "#3a2412"; g.fillRect(0, 76, w, 8);
      g.strokeStyle = "#c08040"; g.lineWidth = 3; for (let x = 0; x < w; x += 32) { g.beginPath(); g.arc(x + 16, 128, 16, Math.PI, 0); g.stroke(); }   // arcade frieze
      g.fillStyle = "#d39a52"; g.fillRect(0, 0, w, 6); for (let x = 0; x < w; x += 6) g.fillRect(x, 6, 2, 14);   // railing
    });
    const decks = [];
    const o1 = eiffelOuter(E.floor1), hole = 13 * S;
    for (const s of [-1, 1]) {
      decks.push(box(2 * o1, 11 * S, o1 - hole, E.x, 51 * S, E.z + s * (o1 + hole) / 2));
      decks.push(box(o1 - hole, 11 * S, 2 * hole, E.x + s * (o1 + hole) / 2, 51 * S, E.z));
    }
    const o2 = eiffelOuter(E.floor2);
    decks.push(box(2 * o2, 6 * S, 2 * o2, E.x, 112 * S, E.z));
    decks.push(box(11 * S, 5 * S, 11 * S, E.x, 274 * S, E.z));
    for (const g of decks) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 4); }
    add(merge(decks), new THREE.MeshStandardMaterial({ color: 0x8a6038, map: deckTex, roughness: 0.6, metalness: 0.3, emissive: night ? 0xffb060 : 0x000000, emissiveMap: deckTex, emissiveIntensity: night ? 0.9 : 0 }));
    // the mast on top, masonry under each pillar
    const top = merge([new THREE.CylinderGeometry(0.6 * S, 1.4 * S, 50 * S, 8).translate(E.x, 305 * S, E.z), new THREE.CylinderGeometry(2.2 * S, 3.5 * S, 8 * S, 10).translate(E.x, 283 * S, E.z)]);
    add(top, new THREE.MeshStandardMaterial({ color: 0x6a4526, emissive: night ? 0xffa24a : 0, emissiveIntensity: 0.7 }));
    const piers = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const o = eiffelOuter(0), i = o - eiffelLegWidth(0);
      for (const a of [i + 3 * S, o - 3 * S]) for (const b of [i + 3 * S, o - 3 * S]) piers.push(box(6.5 * S, 2.4 * S, 6.5 * S, E.x + sx * a, 0, E.z + sz * b, 0xb9ad98));
    }
    add(merge(piers), new THREE.MeshStandardMaterial({ vertexColors: true, map: ashlar, roughness: 0.9 }));

    if (night) {
      // floodlights at the foot of each pillar
      const up = [];
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const c = eiffelOuter(2) - 6; up.push([E.x + sx * c, 3, E.z + sz * c]); }
      glows(up, 0xffb050, 100, 0.55);
      // the sparkle (20,000 bulbs that twinkle for a while every so often)
      const sp = [];
      for (let i = 0; i < 3400; i++) {
        const y = Math.pow(rand(), 1.35) * 300 * S, o = eiffelOuter(y);
        const legs = y < 112 * S, wl = legs ? eiffelLegWidth(y) : o;
        const along = legs ? o - rand() * wl : (rand() * 2 - 1) * o;
        const sx = rand() < 0.5 ? -1 : 1, sz = rand() < 0.5 ? -1 : 1;
        sp.push(rand() < 0.5 ? [E.x + sx * o, y, E.z + sz * along] : [E.x + sx * along, y, E.z + sz * o]);
      }
      const spark = glows(sp, 0xffffff, 2.2);
      const col = new Float32Array(sp.length * 3);
      spark.geometry.setAttribute("color", new THREE.BufferAttribute(col, 3));
      spark.material.vertexColors = true;
      // the beacon: two beams turning on the top
      const beam = new THREE.Group(); beam.position.set(E.x, 300 * S, E.z);
      const bm = new THREE.MeshBasicMaterial({ color: 0xffe6b0, transparent: true, opacity: 0.035, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
      for (const s of [1, -1]) { const c = new THREE.Mesh(new THREE.ConeGeometry(16, 900, 20, 1, true), bm); c.rotation.z = (s * Math.PI) / 2; c.position.x = -s * 450; beam.add(c); }
      root.add(beam);
      glows([[E.x, 300 * S, E.z]], 0xfff2d0, 60);
      updaters.push((dt, t) => {
        beam.rotation.y += dt * 0.35;
        // sparkle for 8 s of every 30 (on the hour, in the real city)
        const ph = t % 30, on = ph < 8 ? Math.min(1, ph, 8 - ph) : 0;
        if (on <= 0 && spark.visible) { spark.visible = false; return; }
        if (on > 0) {
          spark.visible = true;
          for (let i = 0; i < sp.length; i++) { const b = Math.random() < 0.18 ? on : 0; col[3 * i] = b; col[3 * i + 1] = b; col[3 * i + 2] = b * 0.95; }
          spark.geometry.attributes.color.needsUpdate = true;
        }
      });
    }
  }
  // ---------------------------------------------------------- more helpers
  // UVs in metres from each face's orientation (stone courses line up
  // across merged pieces), `s` tiles per metre
  const boxUV = (g, s = 0.2) => {
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
      if (ay >= ax && ay >= az) uv.setXY(i, p.getX(i) * s, p.getZ(i) * s);
      else if (ax >= az) uv.setXY(i, p.getZ(i) * s, p.getY(i) * s);
      else uv.setXY(i, p.getX(i) * s, p.getY(i) * s);
    }
    return g;
  };
  // floodlit limestone (Paris lights its monuments warm white)
  const stone = (color = 0xeadfc6, glow = 0.5, emissive = 0x8a6a44) => new THREE.MeshStandardMaterial({ color, map: ashlar, roughness: 0.85,
    emissive: night ? emissive : 0, emissiveMap: ashlar, emissiveIntensity: night ? glow : 0 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd8a640, roughness: 0.3, metalness: 0.9, emissive: night ? 0xb07018 : 0, emissiveIntensity: night ? 0.9 : 0 });
  const lit = (color, i = 1) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: night ? i : 0.2, roughness: 0.6 });
  // a loaf along a centre line in the plane x = x0: path [{ dz, y, r }]
  const loaf = (path, x0, z0, { seg = 22, flat = 0.86, lobes = 0, lobeAmp = 0 } = {}) => {
    const pos = [], uv = [], idx = [], n = path.length;
    for (let i = 0; i < n; i++) {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)];
      const L = Math.hypot(b.dz - a.dz, b.y - a.y) || 1, tz = (b.dz - a.dz) / L, ty = (b.y - a.y) / L;
      const nz = -ty, ny = tz;                       // in-plane normal (outward / up)
      const lob = lobes ? 1 + lobeAmp * Math.abs(Math.sin((i / (n - 1)) * Math.PI * lobes)) : 1;
      const r = path[i].r * lob;
      for (let k = 0; k <= seg; k++) {
        const t = (k / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
        pos.push(x0 + c * r * 1.08, path[i].y + s * r * flat * ny, z0 + path[i].dz + s * r * flat * nz);
        uv.push(k / seg, i / (n - 1));
      }
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) {
      const a = i * (seg + 1) + k, b = a + seg + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  };
  // extend a path's two ends a little into the ground (hides the open ends)
  const bury = (path) => {
    const a = path[0], a1 = path[1], b = path[path.length - 1], b1 = path[path.length - 2];
    const ext = (p, q) => { const L = Math.hypot(p.dz - q.dz, p.y - q.y) || 1, k = (p.y + 1.2) / Math.max(0.2, (q.y - p.y) / L); return { dz: p.dz + ((p.dz - q.dz) / L) * Math.min(k, 3), y: -1.2, r: p.r }; };
    return [ext(a, a1), ...path, ext(b, b1)];
  };
  const crust = tex(256, 1024, (g, w, h) => {
    for (let x = 0; x < w; x++) {
      const k = Math.cos(2 * Math.PI * (x / w - 0.25));            // 1 on top, -1 underneath
      const t = (k + 1) / 2;
      g.fillStyle = `rgb(${Math.round(150 + 80 * t)},${Math.round(98 + 78 * t)},${Math.round(48 + 56 * t)})`;
      g.fillRect(x, 0, 1, h);
    }
    for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(255,248,230,${0.05 + Math.random() * 0.15})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    // the scored cuts (grignes) along the top
    for (let c = 0; c < 6; c++) {
      const v = h * (0.15 + c * 0.14);
      g.save(); g.translate(w * 0.25, v); g.rotate(0.5);
      g.fillStyle = "#7a4416"; g.beginPath(); g.ellipse(0, 0, 30, 82, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#f2dcae"; g.beginPath(); g.ellipse(4, 0, 20, 70, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    }
  });
  const crustMat = new THREE.MeshStandardMaterial({ map: crust, roughness: 0.62, emissive: night ? 0x9a7650 : 0, emissiveMap: crust, emissiveIntensity: night ? 0.42 : 0 });
  const flakes = tex(256, 512, (g, w, h) => {
    for (let x = 0; x < w; x++) {
      const t = (Math.cos(2 * Math.PI * (x / w - 0.25)) + 1) / 2;        // glossy and light on top
      g.fillStyle = `rgb(${Math.round(150 + 80 * t)},${Math.round(92 + 74 * t)},${Math.round(36 + 44 * t)})`;
      g.fillRect(x, 0, 1, h);
    }
    for (let k = 1; k < 7; k++) { const y = (k / 7) * h; g.fillStyle = "rgba(90,48,14,0.75)"; g.fillRect(0, y - 4, w, 8); g.fillStyle = "rgba(255,226,160,0.35)"; g.fillRect(0, y + 4, w, 5); }
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(255,230,170,${Math.random() * 0.25})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 6, 1); }
  });
  const croissantMat = new THREE.MeshStandardMaterial({ map: flakes, roughness: 0.35, metalness: 0.05, emissive: night ? 0x9a7650 : 0, emissiveMap: flakes, emissiveIntensity: night ? 0.45 : 0 });

  // ---------------------------------------------------------- the Arc de Triomphe
  {
    const A = ARC, hw = A.vaultW / 2, sw = A.sideW / 2, spr = A.vaultH - hw, sideSpr = A.sideH - sw;
    const pierD = A.width / 2 - hw, parts = [];
    // over the great vault: the attic block, extruded east-west
    const s1 = new THREE.Shape();
    s1.moveTo(-hw, spr); s1.lineTo(-hw, A.height); s1.lineTo(hw, A.height); s1.lineTo(hw, spr); s1.absarc(0, spr, hw, 0, Math.PI, false);
    const g1 = new THREE.ExtrudeGeometry(s1, { depth: A.depth, bevelEnabled: false, curveSegments: 28 });
    g1.rotateY(Math.PI / 2); g1.translate(A.x - A.depth / 2, 0, A.z);
    parts.push(g1);
    // the two piers, each pierced by a side vault (north-south)
    const s2 = new THREE.Shape();
    s2.moveTo(-A.depth / 2, 0); s2.lineTo(-sw, 0); s2.lineTo(-sw, sideSpr); s2.absarc(0, sideSpr, sw, Math.PI, 0, true); s2.lineTo(sw, 0);
    s2.lineTo(A.depth / 2, 0); s2.lineTo(A.depth / 2, A.height); s2.lineTo(-A.depth / 2, A.height); s2.lineTo(-A.depth / 2, 0);
    for (const s of [-1, 1]) {
      const g = new THREE.ExtrudeGeometry(s2, { depth: pierD, bevelEnabled: false, curveSegments: 20 });
      g.translate(A.x, 0, s < 0 ? A.z - A.width / 2 : A.z + hw);
      parts.push(g);
    }
    // cornices and the entablature (outset bands), the coping on top
    const band = (y, h, out) => parts.push(box(A.depth + 2 * out, h, A.width + 2 * out, A.x, y, A.z));
    for (const s of [-1, 1]) parts.push(box(A.depth + 1.5, 1.8, pierD + 0.75, A.x, 0, A.z + s * (hw + pierD / 2 + 0.37)));
    const k = A.s;
    band(A.vaultH + 0.4 * k, 0.9 * k, 0.35 * k); band(36.2 * k, 0.6 * k, 0.6 * k); band(40.2 * k, 1.5 * k, 1.1 * k); band(49.3 * k, 0.7 * k, 0.4 * k);
    // imposts where the vault springs
    for (const s of [-1, 1]) parts.push(box(A.depth + 0.6, 0.7, 0.6, A.x, spr - 0.7, A.z + s * (hw - 0.3)));
    const g = merge(parts.map((p) => boxUV(p.index ? p.toNonIndexed() : p)));
    add(g, stone(0xf0e6cf, 0.5, 0x9a8058), { shadow: true });
    // sculpture: the four great groups on the piers, reliefs above them,
    // the frieze and the attic's row of shields
    const relief = tex(128, 256, (gc, w, h) => {
      gc.fillStyle = "#ffffff"; gc.fillRect(0, 0, w, h);
      // groups of figures in relief: heads, robed bodies, raised arms, a winged figure above
      const fig = (x, y, s, a) => { gc.fillStyle = `rgba(70,52,30,${a})`; gc.beginPath(); gc.arc(x, y, 5 * s, 0, 7); gc.fill(); gc.beginPath(); gc.moveTo(x - 7 * s, y + 6 * s); gc.lineTo(x + 7 * s, y + 6 * s); gc.lineTo(x + 11 * s, y + 46 * s); gc.lineTo(x - 11 * s, y + 46 * s); gc.fill(); gc.fillRect(x + 5 * s, y - 2 * s, 3 * s, 20 * s); };
      for (const [x, y, s] of [[30, 150, 1.6], [62, 140, 1.8], [96, 152, 1.5], [46, 190, 1.2], [84, 186, 1.3]]) { fig(x + 3, y + 3, s, 0.10); fig(x, y, s, 0.2); }
      gc.fillStyle = "rgba(70,52,30,0.18)"; gc.beginPath(); gc.ellipse(64, 70, 40, 14, -0.3, 0, 7); gc.fill(); fig(64, 50, 1.3, 0.22);
      gc.strokeStyle = "rgba(60,45,25,0.3)"; gc.lineWidth = 5; gc.strokeRect(3, 3, w - 6, h - 6);
    }, false);
    const sculpt = [];
    for (const ex of [-1, 1]) for (const ez of [-1, 1]) {
      const fx = A.x + ex * (A.depth / 2 + 0.45 * A.s), zc = A.z + ez * (hw + pierD / 2);
      sculpt.push(box(0.9 * A.s, 11.5 * A.s, 8 * A.s, fx, 5.5 * A.s, zc));
      sculpt.push(box(0.6 * A.s, 5 * A.s, 11 * A.s, fx, 21.5 * A.s, zc));
    }
    for (const ex of [-1, 1]) sculpt.push(box(0.5 * A.s, 3.4 * A.s, A.width + 0.9 * A.s, A.x + ex * (A.depth / 2 + 0.55 * A.s), 36.8 * A.s, A.z));
    add(merge(sculpt), new THREE.MeshStandardMaterial({ color: 0xeadfc6, map: relief, roughness: 0.9, emissive: night ? 0x7a5c38 : 0, emissiveMap: relief, emissiveIntensity: night ? 0.7 : 0 }));
    const shields = [];
    for (const ex of [-1, 1]) for (let k = 0; k < 10; k++) { const c = new THREE.CylinderGeometry(1.1 * A.s, 1.1 * A.s, 0.4 * A.s, 14); c.rotateZ(Math.PI / 2); c.translate(A.x + ex * (A.depth / 2 + 0.2 * A.s), 45.5 * A.s, A.z - A.width / 2 + (2.6 + k * 4.42) * A.s); shields.push(c); }
    for (const ez of [-1, 1]) for (let k = 0; k < 5; k++) { const c = new THREE.CylinderGeometry(1.1 * A.s, 1.1 * A.s, 0.4 * A.s, 14); c.rotateX(Math.PI / 2); c.translate(A.x - A.depth / 2 + (2.2 + k * 4.4) * A.s, 45.5 * A.s, A.z + ez * (A.width / 2 + 0.2 * A.s)); shields.push(c); }
    add(merge(shields), stone(0xd8c8a6, 0.6));
    // the Étoile: a paved star round the Arc, the ring road, its lamps
    const ring = new THREE.RingGeometry(46, ETOILE.r - 2, 72); ring.rotateX(-Math.PI / 2); ring.translate(A.x, 0.09, A.z);
    add(ring, new THREE.MeshStandardMaterial({ color: 0x2b2b30, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 }));
    const setts = tex(64, 64, (gc, w) => { gc.fillStyle = "#8d877b"; gc.fillRect(0, 0, w, w); gc.strokeStyle = "rgba(0,0,0,0.25)"; for (let i = 0; i < w; i += 8) { gc.beginPath(); gc.moveTo(0, i); gc.lineTo(w, i); gc.stroke(); for (let j = (i / 8) % 2 ? 4 : 0; j < w; j += 8) { gc.beginPath(); gc.moveTo(j, i); gc.lineTo(j, i + 8); gc.stroke(); } } });
    setts.repeat.set(16, 16);
    const inner = new THREE.CircleGeometry(46, 72); inner.rotateX(-Math.PI / 2); inner.translate(A.x, 0.1, A.z);
    add(inner, new THREE.MeshStandardMaterial({ map: setts, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2 }));
    const lamps = [];
    for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; lamps.push([A.x + Math.cos(a) * (ETOILE.r - 1), 5.5, A.z + Math.sin(a) * (ETOILE.r - 1)]); }
    if (night) {
      glows(lamps, 0xffc070, 4);
      // floodlights at the Arc's feet, and the eternal flame under the vault
      const fl = [];
      for (const ex of [-1, 1]) for (const ez of [-1, 1]) fl.push([A.x + ex * (A.depth / 2 + 4), 1.5, A.z + ez * (A.width / 2 - 4)]);
      glows(fl, 0xffd9a0, 40, 0.55);
      const flame = glows([[A.x, 0.9, A.z]], 0xff8a20, 4.2);
      updaters.push((dt, t) => { flame.material.size = 2.6 + Math.sin(t * 17) * 0.4 + Math.sin(t * 7.3) * 0.5; });
    }
  }

  // ---------------------------------------------------------- the giant baguette over the Champs-Élysées
  {
    const B = BAGUETTE;
    add(loaf(bury(baguettePath(64)), B.x, B.z, { seg: 26, flat: LOAF_SHAPE.baguette.kr }), crustMat, { shadow: true });
    if (night) glows([[B.x - 6, 1, B.z - B.span / 2 + 1], [B.x - 6, 1, B.z + B.span / 2 - 1], [B.x + 6, 1, B.z], [B.x - 6, 1, B.z]], 0xffc070, 16, 0.5);
  }

  // ---------------------------------------------------------- the croissant over the finish line
  {
    const C = CROISSANT_ARCH;
    add(loaf(bury(croissantPath(84)), C.x, C.z, { seg: 26, flat: LOAF_SHAPE.croissant.kr, lobes: LOAF_SHAPE.croissant.lobes, lobeAmp: LOAF_SHAPE.croissant.lobeAmp }), croissantMat, { shadow: true });
    // a chequered line across the street under it
    const cheq = tex(256, 32, (gc, w, h) => { for (let x = 0; x < w; x += 16) for (let y = 0; y < h; y += 16) { gc.fillStyle = ((x + y) / 16) % 2 ? "#111" : "#f4f4f4"; gc.fillRect(x, y, 16, 16); } }, false);
    const line = new THREE.PlaneGeometry(2.6, 2 * 18); line.rotateX(-Math.PI / 2); line.translate(C.x, 0.12, C.z);
    add(line, new THREE.MeshStandardMaterial({ map: cheq, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -3, emissive: night ? 0x333333 : 0, emissiveMap: cheq }));
    if (night) glows([[C.x + 5, 1, C.z - 14], [C.x + 5, 1, C.z + 14], [C.x - 5, 1, C.z]], 0xffc070, 18, 0.5);
  }

  // ---------------------------------------------------------- the Mona Lisa's (empty) frame
  {
    const F = FRAME, fw = 2 * (F.half + F.bar), yb = F.sill - F.bar, yt = F.top - F.bar;
    // gilt: engraved scrolls on burnished gold
    const gilt = tex(128, 64, (gc, w, h) => {
      gc.fillStyle = "#e2b552"; gc.fillRect(0, 0, w, h);
      gc.strokeStyle = "#fff0b8"; gc.lineWidth = 3;
      for (let x = 0; x < w; x += 32) { gc.beginPath(); gc.arc(x + 16, h / 2, 10, Math.PI * 0.2, Math.PI * 1.8); gc.stroke(); gc.beginPath(); gc.arc(x + 16, h / 2, 4, 0, 7); gc.stroke(); }
      gc.fillStyle = "#6e4a12"; gc.fillRect(0, 0, w, 4); gc.fillRect(0, h - 4, w, 4);
    });
    const giltMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: gilt, roughness: 0.35, metalness: 0.7, emissive: night ? 0xd8b050 : 0, emissiveMap: gilt, emissiveIntensity: night ? 0.6 : 0 });
    const rim = [], beads = [];
    // the four bars of the frame (the outer slab carries the scrolls)
    const bar = (w, h, x, y) => { const g = box(w, h, F.depth, x, y, F.z).toNonIndexed(); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * Math.max(w, h) / 3); return g; };
    rim.push(bar(fw, F.bar, F.x, yb), bar(fw, F.bar, F.x, yt));
    for (const s of [-1, 1]) rim.push(bar(F.bar, yt - yb - F.bar, F.x + s * (F.half + F.bar / 2), yb + F.bar));
    // stepped moulding round the opening, and rosettes at the corners and middles
    const lip = 0.5, k = F.bar / 2.2;
    beads.push(box(2 * F.half, lip, F.depth + 0.5, F.x, yt - lip, F.z), box(2 * F.half, lip, F.depth + 0.5, F.x, F.sill, F.z));
    for (const s of [-1, 1]) beads.push(box(lip, yt - F.sill, F.depth + 0.5, F.x + s * (F.half - lip / 2), F.sill, F.z));
    for (const s of [-1, 1]) for (const y of [yb + F.bar / 2, yt + F.bar / 2]) beads.push(new THREE.SphereGeometry(1.2 * k, 12, 8).scale(1, 1, 0.7).translate(F.x + s * (F.half + F.bar / 2), y, F.z));
    beads.push(new THREE.SphereGeometry(1.4 * k, 12, 8).scale(1.4, 1, 0.7).translate(F.x, yt + F.bar / 2, F.z));
    add(merge([...rim, ...beads.map((g) => (g.index ? g.toNonIndexed() : g))]), giltMat, { shadow: true });
    // the easel legs below the frame (dark wood)
    add(merge([-1, 1].map((s) => box(F.bar, yb, F.depth, F.x + s * (F.half + F.bar / 2), 0, F.z).toNonIndexed())), new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: 0.8, emissive: night ? 0x1a1008 : 0 }));
    // the museum label on the bottom bar
    const plaque = tex(512, 128, (gc, w, h) => { gc.fillStyle = "#14110c"; gc.fillRect(0, 0, w, h); gc.fillStyle = "#e9c56a"; gc.font = "700 44px Georgia, serif"; gc.textAlign = "center"; gc.fillText("LA JOCONDE", w / 2, 56); gc.font = "italic 30px Georgia, serif"; gc.fillText("(back soon)", w / 2, 102); }, false);
    for (const s of [-1, 1]) {
      const pl = new THREE.PlaneGeometry(10, 2.5); if (s > 0) pl.rotateY(Math.PI); pl.translate(F.x, yb + F.bar / 2, F.z - s * (F.depth / 2 + 0.03));
      add(pl, new THREE.MeshBasicMaterial({ map: plaque }));
    }
    if (night) glows([[F.x - 12, 1, F.z + 8], [F.x + 12, 1, F.z + 8], [F.x - 12, 1, F.z - 8], [F.x + 12, 1, F.z - 8]], 0xffd080, 30, 0.45);
  }

  // ---------------------------------------------------------- baguettes in paper bags on the rooftops
  {
    const paper = tex(128, 256, (gc, w, h) => { gc.fillStyle = "#e8dcc0"; gc.fillRect(0, 0, w, h); gc.fillStyle = "rgba(120,90,50,0.15)"; for (let i = 0; i < 40; i++) gc.fillRect(Math.random() * w, 0, 1, h); gc.fillStyle = "#b8322a"; gc.font = "700 26px Georgia, serif"; gc.save(); gc.translate(w / 2, h * 0.55); gc.rotate(-Math.PI / 2); gc.textAlign = "center"; gc.fillText("BOULANGERIE", 0, 9); gc.restore(); gc.fillStyle = "#2a4f9a"; gc.fillRect(0, h * 0.08, w, 6); });
    const bagG = [], loaves = [];
    const roofAt = (x, z) => Math.max(0, ...world.buildings.filter((b) => b.kind === "block" && Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.d / 2).map((b) => b.h));
    for (const b of BAGS) {
      const roof = roofAt(b.x, b.z) + 0.9;                  // on the parapet slab
      const top = b.h - 9;                                  // the paper ends here; the loaves stick out to b.h
      const g = new THREE.CylinderGeometry(b.w / 2 - 0.4, b.w / 2 - 0.2, top - roof, 4, 1, true);
      g.rotateY(Math.PI / 4); g.scale(1, 1, (b.d - 0.4) / (b.w - 0.4)); g.translate(b.x, (top + roof) / 2, b.z);
      bagG.push(g);
      // three loaves, leaning, their tips inside the solid's footprint
      [[-1.2, -0.07, 0.05], [0.1, 0.03, -0.04], [1.3, 0.07, 0.05]].forEach(([dx, lx, lz], k) => {
        const len = b.h - roof - 2 - k * 1.2, path = [];
        for (let i = 0; i <= 10; i++) { const t = i / 10; path.push({ dz: 0, y: 0, r: 1.0 * (t < 0.08 ? 0.6 + 5 * t : t > 0.92 ? 0.6 + 5 * (1 - t) : 1), t }); }
        const geo = loaf(path.map((q) => ({ ...q, y: roof + 1 + q.t * len, dz: q.t * len * lz })), b.x + dx, b.z, { seg: 14 });
        geo.translate(0, 0, 0);
        // lean sideways (x) by shearing
        const p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + (p.getY(i) - roof) * lx);
        geo.computeVertexNormals();
        loaves.push(geo);
      });
    }
    add(merge(bagG), new THREE.MeshStandardMaterial({ map: paper, roughness: 0.95, side: THREE.DoubleSide, emissive: night ? 0x6a5a40 : 0, emissiveMap: paper, emissiveIntensity: night ? 0.5 : 0 }));
    add(merge(loaves), crustMat);
    if (night) glows(BAGS.map((b) => [b.x, roofAt(b.x, b.z) + 2, b.z + (b.z < 0 && b.z > -300 ? 4 : -4)]), 0xffc070, 12, 0.4);
  }

  // ---------------------------------------------------------- the Seine: water, quays, booksellers, bridges, boats
  {
    const zc = (SEINE.z0 + SEINE.z1) / 2, W = SEINE.z1 - SEINE.z0, G = world.grid;
    const x0 = G.minX - 400, x1 = G.maxX + 400;
    const ripples = tex(128, 128, (gc, w) => {
      const img = gc.createImageData(w, w);
      for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
        const dx = Math.cos((x / w) * Math.PI * 6 + Math.sin((y / w) * Math.PI * 4)) * 0.5, dy = Math.cos((y / w) * Math.PI * 10) * 0.35;
        const i = (y * w + x) * 4; img.data[i] = 128 + dx * 60; img.data[i + 1] = 128 + dy * 60; img.data[i + 2] = 255; img.data[i + 3] = 255;
      }
      gc.putImageData(img, 0, 0);
    }, true, false);
    ripples.repeat.set(90, 3);
    const water = new THREE.PlaneGeometry(x1 - x0, W - 10); water.rotateX(-Math.PI / 2); water.translate((x0 + x1) / 2, 0.14, zc);
    add(water, new THREE.MeshStandardMaterial({ color: 0x0d2233, roughness: 0.22, metalness: 0.5, polygonOffset: true, polygonOffsetFactor: -3 }));
    updaters.push((dt) => { ripples.offset.x += dt * 0.01; });
    // lower quays (cobbles) and the stone parapets on top of the banks
    const cob = tex(64, 64, (gc, w) => { gc.fillStyle = "#6f6a60"; gc.fillRect(0, 0, w, w); gc.fillStyle = "rgba(0,0,0,0.25)"; for (let i = 0; i < 60; i++) gc.fillRect(Math.random() * w, Math.random() * w, 3, 3); });
    cob.repeat.set((x1 - x0) / 6, 1);
    const quays = [];
    for (const z of [SEINE.z0 + 2.5, SEINE.z1 - 2.5]) { const q = new THREE.PlaneGeometry(x1 - x0, 5); q.rotateX(-Math.PI / 2); q.translate((x0 + x1) / 2, 0.13, z); quays.push(q); }
    add(merge(quays), new THREE.MeshStandardMaterial({ map: cob, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -3 }));
    const wall = [];
    const gaps = BRIDGES.map((b) => [b.x - b.w / 2, b.x + b.w / 2]);
    for (const z of [SEINE.z0 - 0.4, SEINE.z1 + 0.4]) {
      let a = x0;
      for (const [g0, g1] of [...gaps, [x1, x1]].sort((p, q) => p[0] - q[0])) { if (g0 > a) wall.push(box(g0 - a, 1.2, 0.8, (a + g0) / 2, 0, z)); a = g1; }
    }
    add(merge(wall.map((g) => boxUV(g.toNonIndexed()))), stone(0xcfc3a8, 0.3));
    // the bouquinistes: green book boxes along the parapets
    const stalls = [];
    for (const z of [SEINE.z0 - 0.4, SEINE.z1 + 0.4]) for (let x = -620; x < 320; x += 7.5) {
      if (gaps.some(([g0, g1]) => x > g0 - 6 && x < g1 + 6) || rand() < 0.25) continue;
      stalls.push(box(2.1, 0.9, 0.9, x, 1.2, z, 0x2f5a3a));
      if (rand() < 0.5) { const lid = box(2.1, 0.1, 0.9, x, 2.4, z + (z > zc ? 0.6 : -0.6), 0x2f5a3a); lid.rotateX(0); stalls.push(lid); }
    }
    add(merge(stalls), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
    // quay lamps and their reflections in the water
    const qlamps = [], refl = [];
    for (const z of [SEINE.z0 - 1, SEINE.z1 + 1]) for (let x = -600; x < 320; x += 24) { if (gaps.some(([g0, g1]) => x > g0 - 4 && x < g1 + 4)) continue; qlamps.push([x, 4.2, z]); refl.push([x, z]); }
    if (night) {
      glows(qlamps, 0xffc070, 3.2);
      const streak = tex(16, 128, (gc, w, h) => { const gr = gc.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "rgba(255,200,120,0)"); gr.addColorStop(0.15, "rgba(255,200,120,0.9)"); gr.addColorStop(1, "rgba(255,200,120,0)"); gc.fillStyle = gr; gc.fillRect(0, 0, w, h); }, false);
      const sg = refl.map(([x, z]) => { const q = new THREE.PlaneGeometry(1.1, 12); q.rotateX(-Math.PI / 2); q.translate(x, 0.2, z + (z > zc ? -7 : 7) * 1); if (z < zc) q.rotateY(0); return q; });
      add(merge(sg), new THREE.MeshBasicMaterial({ map: streak, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    }
    // bridges: a humped deck with balustrades and lamps; the Pont
    // Alexandre III also has its four gilded pylons
    for (const b of BRIDGES) {
      const sh = new THREE.Shape(), N = 40;
      for (let i = 0; i <= N; i++) { const dz = -BRIDGE.half + (2 * BRIDGE.half * i) / N; sh[i ? "lineTo" : "moveTo"](dz, bridgeTop(dz)); }
      for (let i = N; i >= 0; i--) { const dz = -BRIDGE.half + (2 * BRIDGE.half * i) / N; sh.lineTo(dz, Math.min(bridgeUnder(dz), bridgeTop(dz) - 0.8)); }
      const deck = new THREE.ExtrudeGeometry(sh, { depth: b.w, bevelEnabled: false });
      deck.rotateY(-Math.PI / 2); deck.translate(b.x + b.w / 2, 0, zc);
      const rails = [];
      for (const s of [-1, 1]) for (let i = 0; i < N; i++) {
        const dz0 = -BRIDGE.half + (2 * BRIDGE.half * i) / N, dz1 = dz0 + (2 * BRIDGE.half) / N;
        rails.push(box(0.5, 1.1, dz1 - dz0 + 0.05, b.x + s * (b.w / 2 - 0.25), (bridgeTop(dz0) + bridgeTop(dz1)) / 2, zc + (dz0 + dz1) / 2));
      }
      add(merge([deck.toNonIndexed(), ...rails.map((r) => r.toNonIndexed())].map((g) => boxUV(g))), stone(b.pylons ? 0xbfb7a6 : 0xd5c9ae, 0.35), { shadow: true });
      // ornate lamps along the deck
      const bl = [];
      for (const s of [-1, 1]) for (let dz = -BRIDGE.half + 6; dz <= BRIDGE.half - 6; dz += 10) bl.push([b.x + s * (b.w / 2 - 0.3), bridgeTop(dz) + 5, zc + dz]);
      const posts = bl.map(([x, y, z]) => box(0.3, 5, 0.3, x, y - 5, z, 0x2b2a26));
      add(merge(posts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.5 }));
      if (night) glows(bl, 0xffd690, b.pylons ? 4.2 : 3.2);
      if (b.pylons) {
        const pyl = [], statues = [];
        for (const sx of [-1, 1]) for (const z of [SEINE.z1 + 4, SEINE.z0 - 4]) {
          const x = b.x + sx * 24;
          pyl.push(boxUV(box(6, 4, 6, x, 0, z).toNonIndexed()));
          pyl.push(boxUV(new THREE.CylinderGeometry(2.1, 2.3, 13, 16).translate(x, 10.5, z).toNonIndexed()));
          pyl.push(boxUV(box(4.6, 0.8, 4.6, x, 17, z).toNonIndexed()));
          // the gilded Pegasus and its groom (a horse's body, wings, a figure)
          const horse = new THREE.SphereGeometry(1.2, 12, 8); horse.scale(1.7, 1, 0.8); horse.translate(x, 19.2, z);
          const head = new THREE.SphereGeometry(0.55, 8, 6); head.translate(x + 1.9 * -sx * 0, 20.4, z + (z < zc ? -1.9 : 1.9));
          const w1 = new THREE.BoxGeometry(0.15, 2.4, 1.6); w1.rotateZ(0.5); w1.translate(x - 0.8, 20.8, z);
          const w2 = new THREE.BoxGeometry(0.15, 2.4, 1.6); w2.rotateZ(-0.5); w2.translate(x + 0.8, 20.8, z);
          const fig = new THREE.CylinderGeometry(0.35, 0.55, 2.6, 8); fig.translate(x, 20.6, z + (z < zc ? 0.9 : -0.9));
          statues.push(horse, head, w1, w2, fig);
        }
        add(merge(pyl), stone(0xd9cfb8, 0.55), { shadow: true });
        add(merge(statues.map((s) => (s.index ? s.toNonIndexed() : s))), gold);
        if (night) glows([[b.x - 24, 21, SEINE.z1 + 4], [b.x + 24, 21, SEINE.z1 + 4], [b.x - 24, 21, SEINE.z0 - 4], [b.x + 24, 21, SEINE.z0 - 4]], 0xffc040, 9, 0.6);
      }
    }
    // bateaux-mouches: long low boats with lit glass cabins
    const hull = merge([box(32, 1.6, 7, 0, 0, 0, 0xf2f2ee), box(26, 0.3, 6.4, -1, 2.55, 0, 0x30353a)]);
    const cabin = box(25, 1, 6, -1, 1.6, 0);
    const boats = [], bm = [];
    for (let k = 0; k < 4; k++) {
      const lane = k % 2 ? zc + 11 : zc - 11, dir = k % 2 ? 1 : -1;
      const grp = new THREE.Group();
      grp.add(new THREE.Mesh(hull, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 })));
      grp.add(new THREE.Mesh(cabin, new THREE.MeshStandardMaterial({ color: 0xffe2a8, emissive: 0xffc070, emissiveIntensity: night ? 1.2 : 0.2, roughness: 0.2 })));
      if (dir < 0) grp.rotation.y = Math.PI;
      grp.position.set(-600 + k * 230, 0.15, lane);
      root.add(grp); boats.push({ grp, dir, v: 3 + k * 0.4 });
      bm.push(grp);
    }
    // each boat's floodlight sweeps the far bank
    const beams = night ? glows(boats.map(() => [0, 0, 0]), 0xfff2d0, 9, 0.8) : null;
    updaters.push((dt) => {
      boats.forEach((b, i) => {
        b.grp.position.x += b.dir * b.v * dt;
        if (b.grp.position.x > 400) b.grp.position.x -= 1100; if (b.grp.position.x < -700) b.grp.position.x += 1100;
        if (beams) { const a = beams.geometry.attributes.position; a.setXYZ(i, b.grp.position.x + b.dir * 15, 3.4, b.grp.position.z); }
      });
      if (beams) beams.geometry.attributes.position.needsUpdate = true;
    });
  }

  // ---------------------------------------------------------- Haussmann blocks: zinc mansards, dormers, balconies, chimneys
  {
    const blocks = world.buildings.filter((b) => b.kind === "block");
    const zinc = tex(64, 64, (gc, w) => { gc.fillStyle = "#c9d0d6"; gc.fillRect(0, 0, w, w); gc.fillStyle = "rgba(40,50,60,0.35)"; for (let x = 0; x < w; x += 8) gc.fillRect(x, 0, 1.5, w); });
    const mans = [], corn = [], slabs = [], rails = [], tops = [];
    const dormers = [], chims = [];
    // a street (or a square, a lawn, the river) in front of a face, not the next building
    const cell = new Map(), key = (i, j) => i * 100003 + j;
    for (const b of blocks) for (let i = Math.floor((b.x - b.w / 2) / 30); i <= Math.floor((b.x + b.w / 2) / 30); i++) for (let j = Math.floor((b.z - b.d / 2) / 30); j <= Math.floor((b.z + b.d / 2) / 30); j++) { const k = key(i, j); if (!cell.has(k)) cell.set(k, []); cell.get(k).push(b); }
    const street = (x, z) => !(cell.get(key(Math.floor(x / 30), Math.floor(z / 30))) ?? []).some((b) => Math.abs(x - b.x) <= b.w / 2 + 0.1 && Math.abs(z - b.z) <= b.d / 2 + 0.1);
    const MH = 4.6;                     // the mansard storey
    for (const b of blocks) {
      const c = new THREE.Color(stoneCol(b)).multiplyScalar(1.05);
      const yb = b.h - MH, hw = b.w / 2, hd = b.d / 2, o = 0.7;
      // the sloped zinc mansard, its foot outset over the cornice
      const P = (sx, sz, y, out) => [b.x + sx * (hw + out), y, b.z + sz * (hd + out)];
      const faces = [[[-1, 1], [1, 1]], [[1, 1], [1, -1]], [[1, -1], [-1, -1]], [[-1, -1], [-1, 1]]];
      for (const [[ax, az], [bx, bz]] of faces) {
        const len = Math.abs(bx - ax) * b.w + Math.abs(bz - az) * b.d;
        mans.push(quad(P(ax, az, yb, o), P(bx, bz, yb, o), P(bx, bz, b.h + 0.92, -0.2), P(ax, az, b.h + 0.92, -0.2), [[0, 0], [len / 4, 0], [len / 4, 1], [0, 1]]));
      }
      // zinc roof cap over the parapet slab
      const cap = new THREE.PlaneGeometry(b.w + 0.1, b.d + 0.1); cap.rotateX(-Math.PI / 2); cap.translate(b.x, b.h + 0.93, b.z);
      tops.push(cap);
      // the stone cornice under the mansard
      corn.push(tint(box(b.w + 1.7, 0.5, b.d + 1.7, b.x, yb - 0.5, b.z), c));
      // continuous wrought-iron balconies on the 2nd and 5th floors (French count)
      for (const y of [8.05, 18.85]) {
        if (y > yb - 1.2) continue;
        slabs.push(tint(box(b.w + 1.3, 0.16, b.d + 1.3, b.x, y, b.z), c));
        for (const [[ax, az], [bx, bz]] of faces) {
          const len = Math.abs(bx - ax) * b.w + Math.abs(bz - az) * b.d;
          rails.push(quad(P(ax, az, y + 0.16, 0.62), P(bx, bz, y + 0.16, 0.62), P(bx, bz, y + 1.15, 0.62), P(ax, az, y + 1.15, 0.62), [[0, 0], [len / 1.2, 0], [len / 1.2, 1], [0, 1]]));
        }
      }
      // dormers every 3 m (over the window bays), on faces that front a street
      for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const L = nz ? b.w : b.d;
        for (let u = 1.5; u < L - 1; u += 3) {
          const along = -L / 2 + u;
          const x = b.x + (nz ? along : nx * hw), z = b.z + (nx ? along : nz * hd);
          if (!street(x + nx * 1.6, z + nz * 1.6)) continue;
          dormers.push([x + nx * 0.45, yb + 0.7, z + nz * 0.45, Math.atan2(nx, nz), rand()]);
        }
      }
      // chimney stacks along the party walls
      const n = 1 + Math.floor(rand() * 3);
      for (let k = 0; k < n; k++) chims.push([b.x + (rand() < 0.5 ? -1 : 1) * (hw - 0.6), b.h + 0.9, b.z + (rand() - 0.5) * (b.d - 3), c]);
    }
    const zincMat = new THREE.MeshStandardMaterial({ color: 0x6f7a86, map: zinc, roughness: 0.45, metalness: 0.55, side: THREE.DoubleSide });
    add(merge(mans), zincMat, { shadow: true });
    add(merge(tops), new THREE.MeshStandardMaterial({ color: 0x5f6873, roughness: 0.6, metalness: 0.4 }));
    add(merge([...corn, ...slabs]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, emissive: night ? 0x2a2016 : 0 }));
    const iron = tex(64, 32, (gc, w, h) => {
      gc.clearRect(0, 0, w, h); gc.strokeStyle = "#ffffff"; gc.lineWidth = 3;
      gc.beginPath(); gc.moveTo(0, 2); gc.lineTo(w, 2); gc.moveTo(0, h - 2); gc.lineTo(w, h - 2); gc.stroke();
      gc.lineWidth = 2; for (let x = 0; x < w; x += 8) { gc.beginPath(); gc.moveTo(x, 2); gc.lineTo(x, h - 2); gc.stroke(); }
      gc.beginPath(); gc.ellipse(w / 4, h / 2, 6, 8, 0, 0, 7); gc.ellipse((3 * w) / 4, h / 2, 6, 8, 0, 0, 7); gc.stroke();
    }, true, false);
    add(merge(rails), new THREE.MeshStandardMaterial({ color: 0x1c1d20, map: iron, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.6 }));
    if (dormers.length) {
      const body = merge([box(1.5, 2.1, 1.1, 0, 0, 0), (() => { const r = new THREE.CylinderGeometry(0.85, 0.85, 1.1, 10, 1, false, 0, Math.PI); r.rotateZ(Math.PI / 2); r.rotateY(Math.PI / 2); r.scale(0.9, 0.6, 1); r.translate(0, 2.1, 0); return r.toNonIndexed(); })()].map((g) => (g.index ? g.toNonIndexed() : g)));
      const dm = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ color: 0xd9cdb2, roughness: 0.8 }), dormers.length);
      const win = new THREE.PlaneGeometry(0.85, 1.35); win.translate(0, 1.0, 0.56);
      const wm = new THREE.InstancedMesh(win, new THREE.MeshStandardMaterial({ color: 0x20262e, emissive: 0xffffff, emissiveIntensity: night ? 1 : 0, roughness: 0.3 }), dormers.length);
      const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0);
      const warm = [new THREE.Color(0x000000), new THREE.Color(0xffc070), new THREE.Color(0xffb050), new THREE.Color(0x9fc8ff)];
      dormers.forEach(([x, y, z, r, k], i) => {
        Q.setFromAxisAngle(Y, r); V.set(x, y, z); M.compose(V, Q, S); dm.setMatrixAt(i, M); wm.setMatrixAt(i, M);
        wm.setColorAt(i, warm[k < 0.55 ? 0 : k < 0.85 ? 1 : k < 0.95 ? 2 : 3]);
      });
      root.add(dm, wm);
    }
    if (chims.length) {
      const pots = [box(2.2, 1.6, 0.8, 0, 0, 0)];
      for (let k = 0; k < 4; k++) pots.push(new THREE.CylinderGeometry(0.14, 0.17, 0.7, 6).translate(-0.8 + k * 0.53, 1.95, 0).toNonIndexed());
      const cg = merge(pots.map((g) => (g.index ? g.toNonIndexed() : g)));
      const cm = new THREE.InstancedMesh(cg, new THREE.MeshStandardMaterial({ roughness: 0.9 }), chims.length);
      const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0);
      chims.forEach(([x, y, z, c], i) => { Q.setFromAxisAngle(Y, Math.PI / 2); V.set(x, y, z); M.compose(V, Q, S); cm.setMatrixAt(i, M); cm.setColorAt(i, c.clone().multiplyScalar(0.8)); });
      root.add(cm);
    }
  }
  // ---------------------------------------------------------- instancing helper
  const M4 = new THREE.Matrix4(), Q4 = new THREE.Quaternion(), V3 = new THREE.Vector3(), S3 = new THREE.Vector3(), YA = new THREE.Vector3(0, 1, 0);
  const instances = (geo, mat, list, colors = null) => {
    if (!list.length) return null;
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach(([x, y, z, r = 0, s = 1], i) => { Q4.setFromAxisAngle(YA, r); V3.set(x, y, z); S3.set(s, s, s); M4.compose(V3, Q4, S3); m.setMatrixAt(i, M4); if (colors) m.setColorAt(i, new THREE.Color(colors[i])); });
    m.castShadow = true; root.add(m); return m;
  };
  // Paris's clipped plane trees: a trunk and a squared-off crown
  const clipped = merge([new THREE.CylinderGeometry(0.22, 0.3, 3.2, 6).translate(0, 1.6, 0).toNonIndexed(), tint(box(4.6, 4.2, 4.6, 0, 2.9, 0).toNonIndexed(), 0x4f7442)].map((g) => (g.attributes.color ? g : tint(g, 0x4a3828))));
  const treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, emissive: night ? 0x1c2a12 : 0 });
  const trees = [];
  const lampsLit = [];

  // ---------------------------------------------------------- lawns: the Esplanade, the Champ de Mars, Trocadéro
  {
    const lawn = (r, alley, rows) => {
      const w = r.x1 - r.x0, d = r.z1 - r.z0;
      const t = tex(256, Math.round(256 * Math.min(4, d / w)), (gc, cw, ch) => {
        const k = cw / w;
        gc.fillStyle = "#a89a7c"; gc.fillRect(0, 0, cw, ch);                  // gravel
        const m = 6 * k, a = (alley / 2) * k;
        for (const [x0, x1] of alley ? [[m, cw / 2 - a], [cw / 2 + a, cw - m]] : [[m, cw - m]]) {
          for (let y = m; y < ch - m; y += 14 * k) { gc.fillStyle = (Math.round(y / (14 * k)) % 2) ? "#3d6234" : "#45703b"; gc.fillRect(x0, y, x1 - x0, Math.min(14 * k, ch - m - y)); }
        }
      }, false);
      const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.translate((r.x0 + r.x1) / 2, 0.11, (r.z0 + r.z1) / 2);
      add(g, new THREE.MeshStandardMaterial({ map: t, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, emissive: night ? 0x101410 : 0, emissiveMap: t }));
      if (rows) for (const x of [r.x0 + 3, r.x1 - 3]) for (let z = r.z0 + 6; z < r.z1 - 4; z += 9) trees.push([x, 0, z, 0, 0.9 + rand() * 0.15]);
    };
    lawn({ ...ESPLANADE, z0: ESPLANADE.z0 + 6 }, 14, true);
    lawn(CHAMP_DE_MARS, 18, true);
    lawn({ x0: -350, x1: -250, z0: SEINE.z0 - 50, z1: SEINE.z0 - 4 }, 0, false);
    // the Warsaw fountains: a long pool and its water jets, down the Trocadéro gardens
    const pool = new THREE.PlaneGeometry(26, 34); pool.rotateX(-Math.PI / 2); pool.translate(EIFFEL.x, 0.16, SEINE.z0 - 26);
    add(pool, new THREE.MeshStandardMaterial({ color: 0x1c4660, roughness: 0.1, metalness: 0.4, emissive: night ? 0x0a2a40 : 0, polygonOffset: true, polygonOffsetFactor: -4 }));
    const jetT = tex(16, 64, (gc, w, h) => { const gr = gc.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.3, "rgba(220,240,255,0.9)"); gr.addColorStop(1, "rgba(220,240,255,0.4)"); gc.fillStyle = gr; gc.fillRect(0, 0, w, h); }, false);
    const jets = [];
    for (const sx of [-1, 1]) for (let k = 0; k < 6; k++) { const q = new THREE.PlaneGeometry(0.7, 1); q.translate(0, 0.5, 0); q.translate(EIFFEL.x + sx * 9, 0.2, SEINE.z0 - 40 + k * 5.6); jets.push(q); }
    const jm = new THREE.Mesh(merge(jets), new THREE.MeshBasicMaterial({ map: jetT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: 0.8 }));
    root.add(jm);
    updaters.push((dt, t) => { jm.scale.y = 6 + Math.sin(t * 1.3) * 1.5; jm.position.y = 0; });
  }

  // ---------------------------------------------------------- palaces: Grand and Petit Palais, Chaillot, Invalides
  const colonnade = tex(128, 128, (gc, w, h) => {
    gc.fillStyle = "#ffffff"; gc.fillRect(0, 0, w, h);
    gc.fillStyle = "rgba(70,50,30,0.3)"; for (let x = 6; x < w; x += 32) gc.fillRect(x, 18, 18, h - 26); gc.fillStyle = "rgba(255,200,120,0.35)"; for (let x = 6; x < w; x += 32) gc.fillRect(x + 4, 40, 10, 50);              // tall bays between columns
    gc.fillStyle = "rgba(255,255,255,0.9)"; for (let x = 4; x < w; x += 32) gc.fillRect(x + 22, 18, 5, h - 26);      // the columns
    gc.fillStyle = "rgba(80,60,40,0.35)"; gc.fillRect(0, 8, w, 6);                                                      // entablature
  });
  const colMat = new THREE.MeshStandardMaterial({ color: 0xeadfc8, map: colonnade, roughness: 0.85, emissive: night ? 0x7a6040 : 0, emissiveMap: colonnade, emissiveIntensity: night ? 0.55 : 0 });
  const winBlock = (b, h, s = 0.1) => boxUV(box(b.w, h, b.d, b.x, 0, b.z).toNonIndexed(), s);
  {
    const G = GRAND_PALAIS, P = PETIT_PALAIS;
    add(merge([winBlock(G, 21), winBlock(P, 18)]), colMat, { shadow: true });
    // the colonnades on the avenue: a plinth, paired columns, the entablature and a balustrade
    {
      const stoneM = new THREE.MeshStandardMaterial({ color: 0xeee4cf, roughness: 0.8, emissive: night ? 0x5a4630 : 0, emissiveIntensity: night ? 0.5 : 0 });
      const parts = [], lit = [];
      for (const c of palaisColonnades()) {
        const xo = c.x + c.out * 0.45, z0 = c.z - c.d / 2, z1 = c.z + c.d / 2;
        parts.push(box(0.9, 2, c.d, xo, 0, c.z).toNonIndexed());                                    // plinth
        parts.push(box(0.9, 1.5, c.d, xo, c.h - 3.1, c.z).toNonIndexed());                         // entablature
        parts.push(box(1.0, 0.35, c.d + 0.2, xo, c.h - 1.6, c.z).toNonIndexed());                  // cornice
        for (let z = z0 + 0.5; z <= z1 - 0.5; z += 0.9) parts.push(box(0.3, 1.2, 0.3, xo, c.h - 1.25, z).toNonIndexed());   // balusters
        parts.push(box(0.9, 0.25, c.d, xo, c.h - 0.25, c.z).toNonIndexed());                       // the rail
        for (let z = z0 + 2.2; z <= z1 - 2.2; z += 4.2) for (const dz of [-0.75, 0.75]) {
          const col = new THREE.CylinderGeometry(0.36, 0.42, c.h - 5.1, 12); col.translate(xo, 2 + (c.h - 5.1) / 2, z + dz); parts.push(col.toNonIndexed());
          parts.push(box(0.9, 0.35, 0.9, xo, c.h - 3.45, z + dz).toNonIndexed());                  // capital
        }
        // warm light between the columns at night
        for (let z = z0 + 4.3; z <= z1 - 4.3; z += 8.4) lit.push([c.x + c.out * 0.6, 3.5, z]);
      }
      add(merge(parts), stoneM, { shadow: true });
      if (night) glows(lit, 0xffc878, 9, 0.35);
    }
    // the Grand Palais's glass vault (lit from inside), iron ribs
    const ribs = tex(128, 128, (gc, w, h) => { gc.fillStyle = "#bfe0e8"; gc.fillRect(0, 0, w, h); gc.fillStyle = "#29403f"; for (let x = 0; x < w; x += 16) gc.fillRect(x, 0, 2, h); for (let y = 0; y < h; y += 32) gc.fillRect(0, y, w, 3); });
    ribs.repeat.set(6, 8);
    const vault = new THREE.CylinderGeometry(1, 1, G.d - 6, 40, 1, true, -Math.PI / 2, Math.PI);
    vault.rotateX(Math.PI / 2); vault.scale(23, 18, 1); vault.translate(G.x, 21, G.z);
    add(vault, new THREE.MeshStandardMaterial({ color: 0x9fc4cc, map: ribs, roughness: 0.2, metalness: 0.3, side: THREE.DoubleSide, emissive: night ? 0x8fd0d8 : 0, emissiveMap: ribs, emissiveIntensity: night ? 0.55 : 0 }));
    // its flying quadriga at the corner, a flag on top
    // the Petit Palais's dome
    const dome = new THREE.SphereGeometry(8, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale(1, 1.05, 1); dome.translate(P.x, 18, P.z + P.d / 2 - 12);
    add(dome, new THREE.MeshStandardMaterial({ color: 0x7d8a8a, roughness: 0.5, metalness: 0.4, emissive: night ? 0x2a3030 : 0 }));
    // Chaillot: two pale wings round the Trocadéro terrace
    const ch = PARIS_LANDMARKS.filter((l) => l.kind === "chaillot");
    add(merge(ch.map((b) => winBlock(b, b.h))), colMat, { shadow: true });
    // gilded statues along the terrace
    const st = [];
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) st.push(new THREE.CylinderGeometry(0.5, 0.7, 4, 8).translate(EIFFEL.x + s * (CHAILLOT.gap / 2 - 3), 2 + 1.2, CHAILLOT.z - 10 + k * 7).toNonIndexed());
    add(merge(st), gold);
    // Les Invalides: the long front and the gilded dome
    const I = INVALIDES, inv = PARIS_LANDMARKS.filter((l) => l.kind === "invalides");
    add(merge([winBlock(inv[0], 21), winBlock(inv[1], 30)]), colMat, { shadow: true });
    const slate = new THREE.MeshStandardMaterial({ color: 0x3b414a, roughness: 0.6, metalness: 0.3 });
    const roof = new THREE.CylinderGeometry(0.01, 1, 1, 4, 1); roof.rotateY(Math.PI / 4); roof.scale(inv[0].w / Math.SQRT2 * 0.98, 6, inv[0].d / Math.SQRT2 * 0.98); roof.translate(inv[0].x, 24, inv[0].z);
    add(roof, slate);
    const drum = new THREE.CylinderGeometry(14, 14.5, 25, 32, 1, true); drum.translate(I.x, 42.5, I.z + 28);
    const drumT = colonnade.clone(); drumT.needsUpdate = true; drumT.repeat.set(10, 1);
    add(drum, new THREE.MeshStandardMaterial({ color: 0xeadfc8, map: drumT, roughness: 0.85, emissive: night ? 0x7a6040 : 0, emissiveMap: drumT, emissiveIntensity: night ? 0.6 : 0 }));
    const ribsG = tex(256, 64, (gc, w, h) => { gc.fillStyle = "#ecc868"; gc.fillRect(0, 0, w, h); gc.fillStyle = "#6a4a18"; for (let x = 0; x < w; x += 16) gc.fillRect(x, 0, 3, h); });
    const gdome = new THREE.SphereGeometry(13.5, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2); gdome.scale(1, 25 / 13.5, 1); gdome.translate(I.x, 55, I.z + 28);
    add(gdome, new THREE.MeshStandardMaterial({ color: 0xe6c060, map: ribsG, roughness: 0.3, metalness: 0.85, emissive: night ? 0xb08a30 : 0, emissiveMap: ribsG, emissiveIntensity: night ? 0.6 : 0 }));
    add(merge([new THREE.CylinderGeometry(2.6, 2.8, 12, 12).translate(I.x, 86, I.z + 28).toNonIndexed(), new THREE.ConeGeometry(1.4, 15, 8).translate(I.x, 99.5, I.z + 28).toNonIndexed()]), gold);
    if (night) glows([[I.x - 12, 3, I.z + 4], [I.x + 12, 3, I.z + 4], [I.x, 60, I.z + 10]], 0xffcf80, 40, 0.35);
  }

  // ---------------------------------------------------------- the Concorde: obelisk and a tower of macarons; the Camembert; the statue
  {
    const O = OBELISK;
    add(boxUV(box(4.6, 5, 4.6, O.x, 0, O.z).toNonIndexed()), stone(0x9a9aa0, 0.3));
    const shaft = new THREE.CylinderGeometry(1.15, 1.7, 21, 4, 1); shaft.rotateY(Math.PI / 4); shaft.translate(O.x, 15.5, O.z);
    add(shaft, new THREE.MeshStandardMaterial({ color: 0xc4927a, roughness: 0.7, emissive: night ? 0x5a3a2a : 0 }));
    const tip = new THREE.ConeGeometry(1.6, 2, 4); tip.rotateY(Math.PI / 4); tip.translate(O.x, 27, O.z);
    add(tip, gold);
    const Mc = MACARONS, cols = [0xf2a7b8, 0xb7d98b, 0xf3e38a, 0xc9b3e6, 0xe0607e, 0x9fd3e8];
    const shells = [], fills = [];
    const plate = new THREE.CylinderGeometry(Mc.r, Mc.r - 1, 0.8, 32); plate.translate(Mc.x, 0.4, Mc.z);
    add(plate, new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: 0.3, metalness: 0.2 }));
    for (let k = 0; k < Mc.n; k++) {
      const y = 0.8 + k * Mc.step, c = cols[k % cols.length];
      const lo = new THREE.SphereGeometry(Mc.r - 0.3, 28, 8, 0, Math.PI * 2, 0, Math.PI / 2); lo.scale(1, 1.55 / (Mc.r - 0.3), 1); lo.rotateX(Math.PI); lo.translate(Mc.x, y + 1.6, Mc.z);
      const hi = new THREE.SphereGeometry(Mc.r - 0.3, 28, 8, 0, Math.PI * 2, 0, Math.PI / 2); hi.scale(1, 1.55 / (Mc.r - 0.3), 1); hi.translate(Mc.x, y + 3.0, Mc.z);
      const f1 = new THREE.CylinderGeometry(Mc.r - 0.1, Mc.r - 0.1, 0.4, 28); f1.translate(Mc.x, y + 1.8, Mc.z);
      const f2 = f1.clone(); f2.translate(0, 1.0, 0);
      shells.push(tint(lo.toNonIndexed(), c), tint(hi.toNonIndexed(), c), tint(f1.toNonIndexed(), new THREE.Color(c).multiplyScalar(0.85)), tint(f2.toNonIndexed(), new THREE.Color(c).multiplyScalar(0.85)));
      fills.push(tint(new THREE.CylinderGeometry(Mc.r - 1.0, Mc.r - 1.0, 0.65, 28).translate(Mc.x, y + 2.35, Mc.z).toNonIndexed(), k % 2 ? 0xf6ecd8 : 0x6b3f2a));
    }
    add(merge([...shells, ...fills]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, emissive: night ? 0x4a4048 : 0 }), { shadow: true });
    if (night) glows([[Mc.x - 10, 1, Mc.z], [Mc.x + 10, 1, Mc.z], [O.x, 1, O.z + 6]], 0xffd8b0, 22, 0.45);
    // the Camembert on the Champ de Mars, a slice taken
    const Cb = CAMEMBERT;
    const woodT = tex(256, 32, (gc, w, h) => { gc.fillStyle = "#d9b987"; gc.fillRect(0, 0, w, h); gc.fillStyle = "rgba(120,80,40,0.3)"; for (let i = 0; i < 30; i++) gc.fillRect(Math.random() * w, 0, 1, h); gc.fillStyle = "#1f3f8a"; gc.font = "700 18px Georgia, serif"; gc.fillText("CAMEMBERT", 10, 23); gc.fillText("DE NORMANDIE", 130, 23); });
    const boxW = new THREE.CylinderGeometry(Cb.r, Cb.r, 2.5, 40, 1, true); boxW.translate(Cb.x, 1.25, Cb.z);
    add(boxW, new THREE.MeshStandardMaterial({ map: woodT, roughness: 0.9, side: THREE.DoubleSide, emissive: night ? 0x4a3a20 : 0, emissiveMap: woodT }));
    const cut = 0.9;
    const rind = new THREE.CylinderGeometry(Cb.r - 0.4, Cb.r - 0.4, Cb.h - 0.5, 40, 1, false, cut, Math.PI * 2 - cut); rind.translate(Cb.x, 0.3 + (Cb.h - 0.5) / 2, Cb.z);
    add(rind, new THREE.MeshStandardMaterial({ color: 0xf4f1e6, roughness: 0.95, emissive: night ? 0x3a3830 : 0 }));
    const inside = [];
    for (const a of [cut, Math.PI * 2]) { const q = new THREE.PlaneGeometry(Cb.r - 0.4, Cb.h - 0.5); q.translate((Cb.r - 0.4) / 2, 0, 0); q.rotateY(-a + Math.PI / 2); q.translate(Cb.x, 0.3 + (Cb.h - 0.5) / 2, Cb.z); inside.push(q); }
    add(merge(inside), new THREE.MeshStandardMaterial({ color: 0xf2d98a, roughness: 0.8, side: THREE.DoubleSide, emissive: night ? 0x4a3a10 : 0 }));
    // a statue on the Esplanade, wearing a beret
    const S = STATUE;
    add(boxUV(box(4, 4.5, 4, S.x, 0, S.z).toNonIndexed()), stone(0xd8ccb2, 0.4));
    const bronze = new THREE.MeshStandardMaterial({ color: 0x3e5a4a, roughness: 0.5, metalness: 0.6, emissive: night ? 0x102018 : 0 });
    add(merge([new THREE.CylinderGeometry(0.7, 0.9, 3.4, 10).translate(S.x, 6.2, S.z).toNonIndexed(), new THREE.SphereGeometry(0.6, 12, 10).translate(S.x, 8.4, S.z).toNonIndexed(), new THREE.BoxGeometry(2.4, 0.4, 0.4).translate(S.x + 0.6, 7.2, S.z).toNonIndexed()]), bronze);
    const beret = new THREE.SphereGeometry(0.85, 14, 8); beret.scale(1, 0.32, 1); beret.rotateZ(0.25); beret.translate(S.x + 0.1, 8.95, S.z);
    add(beret, new THREE.MeshStandardMaterial({ color: 0x14141a, roughness: 0.95 }));
  }

  // ---------------------------------------------------------- the lying croissant on the Esplanade
  {
    const C = CROISSANT, L = 9.5, H = 7, path = [];
    for (let i = 0; i <= 40; i++) { const t = (i / 40) * Math.PI; path.push({ dz: -L * Math.cos(t), y: 1.2 + H * Math.sin(t), r: 1.2 + 3.0 * Math.sin(t) ** 0.9 }); }
    const g = loaf(path, 0, 0, { seg: 24, flat: 0.95, lobes: 7, lobeAmp: 0.2 });
    g.rotateZ(-Math.PI / 2); g.rotateY(Math.PI / 2);
    g.computeBoundingBox();
    let bb = g.boundingBox;
    const k = Math.min(1, (C.h - 0.3) / (bb.max.y - bb.min.y), (C.w - 0.6) / (bb.max.x - bb.min.x), (C.d - 0.6) / (bb.max.z - bb.min.z));
    g.scale(k, k, k); g.computeBoundingBox(); bb = g.boundingBox;
    g.translate(C.x - (bb.min.x + bb.max.x) / 2, -bb.min.y + 0.1, C.z - (bb.min.z + bb.max.z) / 2);
    add(g, croissantMat, { shadow: true });
    if (night) glows([[C.x - 14, 1, C.z], [C.x + 14, 1, C.z]], 0xffc070, 16, 0.4);
  }

  // ---------------------------------------------------------- tricolour bunting across the streets
  {
    const pen = [], line = [];
    const tri = [0x2a4fa0, 0xf4f4f0, 0xd23a32];
    for (const b of BUNTING) {
      const n = Math.round((2 * b.half) / 1.6);
      for (let k = 0; k <= n; k++) {
        const dz = -b.half + (2 * b.half * k) / n, y = b.h - 0.1 - 1.4 * (1 - (dz / b.half) ** 2);
        if (k < n) { const dz1 = dz + (2 * b.half) / n, y1 = b.h - 0.1 - 1.4 * (1 - (dz1 / b.half) ** 2); line.push(quad([b.x, y, b.z + dz], [b.x, y1, b.z + dz1], [b.x, y1 + 0.06, b.z + dz1], [b.x, y + 0.06, b.z + dz])); }
        const t = new THREE.BufferGeometry();
        t.setAttribute("position", new THREE.Float32BufferAttribute([b.x, y, b.z + dz - 0.45, b.x, y, b.z + dz + 0.45, b.x, y - 0.9, b.z + dz], 3));
        t.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2)); t.computeVertexNormals();
        pen.push(tint(t, tri[k % 3]));
      }
    }
    add(merge(pen), new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8, emissive: night ? 0x202020 : 0 }));
    add(merge(line), new THREE.MeshBasicMaterial({ color: 0x222222, side: THREE.DoubleSide }));
  }

  // ---------------------------------------------------------- the Champs-Élysées and the home straight: pavements, trees, cafés
  {
    const avenues = [{ z: CHAMPS.z, x0: ARC.x + ETOILE.r + 4, x1: -14 }, { z: 0, x0: -228, x1: ESPLANADE.x0 - 2 }];
    const pav = tex(64, 64, (gc, w) => { gc.fillStyle = "#8a8378"; gc.fillRect(0, 0, w, w); gc.strokeStyle = "rgba(0,0,0,0.18)"; for (let i = 0; i < w; i += 16) { gc.beginPath(); gc.moveTo(0, i); gc.lineTo(w, i); gc.moveTo(i, 0); gc.lineTo(i, w); gc.stroke(); } });
    pav.repeat.set(1, 1);
    const pv = [];
    const cafes = [], awn = [], chairs = [];
    for (const a of avenues) {
      for (const s of [-1, 1]) {
        const q = new THREE.PlaneGeometry(a.x1 - a.x0, 6); q.rotateX(-Math.PI / 2); q.translate((a.x0 + a.x1) / 2, 0.09, a.z + s * 12.5);
        const uv = q.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (a.x1 - a.x0) / 4, uv.getY(i) * 1.5); pv.push(q);
        for (let x = a.x0 + 6; x < a.x1 - 4; x += 10) {
          if (Math.abs(x - BAGUETTE.x) < 5 || Math.abs(x - CROISSANT_ARCH.x) < 6 || BUNTING.some((b) => Math.abs(b.x - x) < 1.5 && Math.abs(b.z - a.z) < 1)) continue;
          trees.push([x, 0, a.z + s * 12.5, 0, 0.85]);
          if (Math.round(x / 10) % 2) lampsLit.push([x + 5, 6, a.z + s * 10.2]);
        }
      }
      // café terraces on the blocks facing the avenue
      for (const b of world.buildings) {
        if (b.kind !== "block" || b.w < 9 || b.x < a.x0 || b.x > a.x1) continue;
        const face = Math.abs(b.z - b.d / 2 - a.z) < 22 ? b.z - b.d / 2 : Math.abs(b.z + b.d / 2 - a.z) < 22 ? b.z + b.d / 2 : null;
        if (face === null || rand() < 0.35) continue;
        const s = face > a.z ? -1 : 1;           // the awning leans out towards the avenue
        awn.push({ x: b.x, z: face + s * 1.5, w: b.w - 2.5, s });
        for (let k = 0; k < Math.floor((b.w - 3) / 2.6); k++) cafes.push([b.x - (b.w - 3) / 2 + 1.3 + k * 2.6, 0, face + s * 2.2]);
      }
    }
    add(merge(pv), new THREE.MeshStandardMaterial({ map: pav, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2.5, emissive: night ? 0x1a1610 : 0 }));
    const awnT = tex(128, 32, (gc, w, h) => { gc.fillStyle = "#b3241f"; gc.fillRect(0, 0, w, h); gc.fillStyle = "#f3e9d4"; for (let x = 0; x < w; x += 16) { gc.beginPath(); gc.arc(x + 8, h, 7, Math.PI, 0); gc.fill(); } gc.font = "700 15px Georgia, serif"; gc.textAlign = "center"; gc.fillText("CAFÉ", w / 2, 15); });
    const ag = awn.map((a) => { const g = new THREE.BoxGeometry(a.w, 0.12, 3); g.rotateX(a.s * -0.28); g.translate(a.x, 3.9, a.z); return g; });
    if (ag.length) add(merge(ag), new THREE.MeshStandardMaterial({ map: awnT, roughness: 0.8, emissive: night ? 0x6a1a10 : 0, emissiveMap: awnT, emissiveIntensity: night ? 0.7 : 0 }));
    // a bistro table and two chairs
    const table = merge([new THREE.CylinderGeometry(0.4, 0.4, 0.05, 12).translate(0, 0.75, 0).toNonIndexed(), new THREE.CylinderGeometry(0.04, 0.04, 0.75, 5).translate(0, 0.37, 0).toNonIndexed(),
      box(0.42, 0.05, 0.42, -0.65, 0.45, 0).toNonIndexed(), box(0.05, 0.5, 0.42, -0.86, 0.47, 0).toNonIndexed(), box(0.42, 0.05, 0.42, 0.65, 0.45, 0).toNonIndexed(), box(0.05, 0.5, 0.42, 0.86, 0.47, 0).toNonIndexed()].map((g) => (g.attributes.color ? g : g)));
    instances(table, new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.6 }), cafes.map(([x, y, z]) => [x, y, z, rand() * 0.6]));
    if (night && cafes.length) glows(cafes.filter((_, i) => i % 2 === 0).map(([x, , z]) => [x, 3.2, z]), 0xffb860, 3.6, 0.8);
  }

  // ---------------------------------------------------------- a mime, an accordionist and a bicycle with baguettes by the start
  {
    const s0 = world.start, people = [], white = [], dark = [];
    const person = (x, z, shirt) => {
      people.push(tint(new THREE.CylinderGeometry(0.22, 0.26, 0.85, 8).translate(x, 0.43, z).toNonIndexed(), 0x15161a));
      people.push(tint(new THREE.CylinderGeometry(0.26, 0.22, 0.65, 8).translate(x, 1.18, z).toNonIndexed(), shirt));
      people.push(tint(new THREE.SphereGeometry(0.15, 10, 8).translate(x, 1.66, z).toNonIndexed(), shirt === 0xf4f4f4 ? 0xf8f8f8 : 0xd9a98a));
    };
    person(s0.x - 9, s0.z + 13, 0xf4f4f4);                                       // the mime (striped shirt below)
    for (let k = 0; k < 4; k++) white.push(tint(new THREE.CylinderGeometry(0.265, 0.265, 0.07, 8).translate(s0.x - 9, 0.95 + k * 0.15, s0.z + 13).toNonIndexed(), 0x15161a));
    white.push(tint(new THREE.SphereGeometry(0.2, 10, 6).scale(1, 0.4, 1).translate(s0.x - 9, 1.8, s0.z + 13).toNonIndexed(), 0x15161a));   // his beret
    person(s0.x + 10, s0.z + 14, 0x7a2a2a);                                      // the accordionist
    white.push(tint(box(0.5, 0.45, 0.3, s0.x + 10, 1.0, s0.z + 13.7).toNonIndexed(), 0xc23a32));   // the accordion
    // a bicycle with two baguettes in its basket
    const bx = s0.x + 4, bz = s0.z + 15;
    for (const dx of [-0.55, 0.55]) { const w = new THREE.TorusGeometry(0.33, 0.03, 6, 18); w.translate(bx + dx, 0.34, bz); dark.push(tint(w.toNonIndexed(), 0x1a1a1a)); }
    dark.push(tint(box(1.1, 0.04, 0.04, bx, 0.6, bz).toNonIndexed(), 0x2a5a8a), tint(box(0.3, 0.25, 0.35, bx + 0.75, 0.75, bz).toNonIndexed(), 0x6a4a2a));
    add(merge([...people, ...white, ...dark]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, emissive: night ? 0x181410 : 0 }));
    const bag = [];
    for (const [dx, dz] of [[0, -0.06], [0.05, 0.08]]) { const path = []; for (let i = 0; i <= 8; i++) path.push({ dz: 0, y: 0.7 + i * 0.09, r: 0.05 }); const g = loaf(path, bx + 0.75 + dx, bz + dz, { seg: 8 }); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + (p.getY(i) - 0.7) * 0.4); bag.push(g); }
    add(merge(bag), crustMat);
    if (night) glows([[s0.x + 10, 4.5, s0.z + 12], [s0.x - 9, 4.5, s0.z + 12]], 0xffc070, 6, 0.6);
  }

  // ---------------------------------------------------------- Montmartre: the hill, Sacré-Cœur, the Moulin Rouge
  {
    const Sc = SACRE_COEUR, hill = PARIS_LANDMARKS.find((l) => l.kind === "montmartre");
    const hr = hill.w / 2;
    const cone = new THREE.CylinderGeometry(18, hr, Sc.hill, 40, 4); cone.translate(hill.x, Sc.hill / 2 - 0.5, hill.z);
    add(cone, new THREE.MeshStandardMaterial({ color: 0x2a3524, roughness: 1, emissive: night ? 0x080c06 : 0 }));
    // its houses and their windows (on the cone's slope: inside the hill's pyramid solid)
    const houses = [];
    for (let i = 0; i < 420; i++) {
      const a = rand() * Math.PI * 2, r = 24 + Math.sqrt(rand()) * (hr - 30), x = hill.x + Math.cos(a) * r, z = hill.z + Math.sin(a) * r;
      if (z > -560) continue;
      const y = Sc.hill * (1 - (r - 18) / (hr - 18)) - 1.5;
      houses.push([x, y, z, rand() * 6, 0.8 + rand() * 0.6]);
    }
    const hg = box(6, 4.5, 5, 0, 0, 0);
    instances(hg, new THREE.MeshStandardMaterial({ color: 0x8c8478, roughness: 0.9, emissive: night ? 0x1a140c : 0 }), houses);
    if (night) glows(houses.filter((_, i) => i % 3 === 0).map(([x, y, z]) => [x, y + 4, z]), 0xffc070, 5, 0.7);
    // the basilica: white stone, lit bright
    const by = Sc.hill * (1 - 40 / hr) - 2;
    const white = new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.6, emissive: night ? 0xd8d4c8 : 0, emissiveIntensity: night ? 0.55 : 0 });
    const parts = [box(40, 58 - by, 56, Sc.x, by, Sc.z).toNonIndexed(), new THREE.CylinderGeometry(8.5, 8.5, 16, 24).translate(Sc.x, 66, Sc.z).toNonIndexed()];
    const dome = new THREE.SphereGeometry(8.5, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale(1, 22 / 8.5, 1); dome.translate(Sc.x, 74, Sc.z); parts.push(dome.toNonIndexed());
    parts.push(new THREE.CylinderGeometry(1.6, 1.8, 8, 10).translate(Sc.x, 100, Sc.z).toNonIndexed());
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const d = new THREE.SphereGeometry(4, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2); d.scale(1, 1.8, 1); d.translate(Sc.x + sx * 14, 58, Sc.z + sz * 18); parts.push(d.toNonIndexed(), new THREE.CylinderGeometry(3.6, 3.6, 4, 12).translate(Sc.x + sx * 14, 56, Sc.z + sz * 18).toNonIndexed()); }
    parts.push(box(7, 80 - by, 7, Sc.x, by, Sc.z - 24).toNonIndexed());
    add(merge(parts), white);
    // the Moulin Rouge: a red cabaret with its windmill, the sails turning
    const Mr = MOULIN_ROUGE;
    add(merge([box(30, 11, 14, Mr.x, 0, Mr.z).toNonIndexed(), box(8, 24, 8, Mr.x, 0, Mr.z).toNonIndexed()]), lit(0x9a1a18, 0.45));
    const cap = new THREE.ConeGeometry(5.8, 5, 4); cap.rotateY(Math.PI / 4); cap.translate(Mr.x, 26.5, Mr.z);
    add(cap, new THREE.MeshStandardMaterial({ color: 0x4a1210, roughness: 0.6 }));
    const signT = tex(512, 64, (gc, w, h) => { gc.fillStyle = "#200404"; gc.fillRect(0, 0, w, h); gc.fillStyle = "#ffd9a0"; gc.font = "700 44px Georgia, serif"; gc.textAlign = "center"; gc.fillText("MOULIN ROUGE", w / 2, 48); }, false);
    const sign = new THREE.PlaneGeometry(22, 2.8); sign.translate(Mr.x, 9, Mr.z + 7.05);
    add(sign, new THREE.MeshBasicMaterial({ map: signT }));
    const sails = new THREE.Group(); sails.position.set(Mr.x, 18, Mr.z + 4.8);
    const sailG = [];
    for (let k = 0; k < 4; k++) { const g = merge([box(0.5, 9.5, 0.3, 0, 0.5, 0).toNonIndexed(), box(2.4, 7, 0.15, 1.3, 2.8, 0).toNonIndexed()]); g.rotateZ((k * Math.PI) / 2); sailG.push(g); }
    sails.add(new THREE.Mesh(merge(sailG), lit(0xff3a30, 1.1)));
    root.add(sails);
    updaters.push((dt) => { sails.rotation.z -= dt * 0.6; });
    if (night) glows([[Mr.x, 18, Mr.z + 5.5]], 0xff5040, 14);
  }

  if (trees.length) instances(clipped, treeMat, trees);
  if (night && lampsLit.length) glows(lampsLit, 0xffd08a, 3.4);
}

PARIS.decorate = decorateParis;
