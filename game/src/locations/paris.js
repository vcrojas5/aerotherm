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

// ---------------------------------------------------------------- more of France
// Everything below stands well off the race's streets (at least 15 m from
// every leg of ROUTE_PARIS_LAP, measured flat: test/location-paris.test.js),
// so the flying lanes are exactly as before.
//
// Napoleon on his column (after the Vendôme column: 44 m of bronze with a
// spiral of battle reliefs, a gallery and the emperor on top; here 1.3
// times, and the emperor three times larger than his), in the middle of the crossroads the home straight runs toward,
// so the whole straight looks at him. He faces west, down the straight,
// hand in his waistcoat, a baguette under his other arm, gilded so he
// shines over the rooftops at night.
export const NAPOLEON = { x: 200, z: 0, step: 14, plinth: 11.5, plinthH: 8, r: 3.0, shaftTop: 54, gallery: 8.4, galleryTop: 57.4, lantern: 4.4, lanternTop: 60.4, s: 10.5 };
// the figure (a 1.7 m man, s times): its box, in his own units (x forward
// is west, so -x; y up from his feet; z to his left)
const NAP_BOX = { x0: -0.47, x1: 0.33, z: 0.34, y1: 1.8 };
// Tricolour flags on poles: the pole's foot (x, y, z), its height, the
// flag's length and height, and which way it flies (dir: [dx, dz], one of
// the four axes, chosen so the race sees the flag face on). The solid is
// the pole and the whole box the flag flaps in (FLAG_FLAP to either side).
export const FLAG_FLAP = 0.09;
export const FLAGS = [
  // the Arc's east corners, flying north (seen face on down the Champs)
  ...[-1, 1].map((s) => ({ x: ARC.x + ARC.depth / 2 - 2, y: ARC.height, z: ARC.z + s * (ARC.width / 2 - 2), pole: 16, w: 10.5, h: 7, dir: [0, -1] })),
  // the Grand Palais's nave and the Petit Palais's dome (the real ones fly one)
  { x: GRAND_PALAIS.x, y: 40, z: GRAND_PALAIS.z, pole: 15, w: 9, h: 6, dir: [1, 0] },
  { x: PETIT_PALAIS.x, y: 26, z: PETIT_PALAIS.z + PETIT_PALAIS.d / 2 - 12, pole: 14, w: 7.5, h: 5, dir: [1, 0] },
  // the Palais de Chaillot's two pavilions
  ...[-1, 1].map((s) => ({ x: EIFFEL.x + s * (CHAILLOT.gap / 2 + 15), y: 26, z: CHAILLOT.z, pole: 12, w: 7.5, h: 5, dir: [1, 0] })),
  // Les Invalides's front
  ...[-1, 1].map((s) => ({ x: INVALIDES.x + s * 72, y: 21, z: INVALIDES.z - 36, pole: 14, w: 7.5, h: 5, dir: [1, 0] })),
  // the start and finish, either side of the pad
  ...[-1, 1].map((s) => ({ x: s * 30, y: 0, z: 40, pole: 19, w: 7.5, h: 5, dir: [s, 0] })),
  // round Napoleon's column
  ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => ({ x: NAPOLEON.x + sx * 12.5, y: 0, z: NAPOLEON.z + sz * 9.5, pole: 20, w: 7, h: 4.7, dir: [0, -1] })),
];
// Giant baguettes leaning on the two buildings that face each other across
// the Esplanade: the foot on the lawn, resting on the cornice, the tip
// high over the zinc roof. `wall`: x of the facade, `cornice`: its height.
export const LEANERS = [
  { wall: -47.3, z: -42, cornice: 21.4, side: 1 },
  { wall: 46.45, z: -40, cornice: 21.9, side: -1 },
].map((l) => ({ ...l, r: 1.8, lean: 0.24, top: 37 }));
// the baguette's centre line: from the foot to the tip, [{ x, y, z, r }]
export function leanerPath(L, n = 28) {
  const atCornice = L.wall + L.side * (0.85 + L.r);          // the axis just clears the cornice
  const foot = atCornice + L.side * L.lean * L.cornice;      // and comes down to the lawn
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, y = -0.6 + t * (L.top + 0.6);
    out.push({ x: foot - L.side * L.lean * y, y, z: L.z, r: L.r * (t < 0.08 ? 0.62 + 4.75 * t : t > 0.9 ? 0.55 + 4.5 * (1 - t) : 1) });
  }
  return out;
}
// A giant bicycle (9 times life) on the Esplanade, side on to the start,
// two baguettes in its front basket and a beret on the handlebar.
export const BICYCLE = { x: -27, z: -62, s: 9, wheel: 0.34, base: 1.05 };
// A giant bistro table (16 times life): an espresso, a croissant, sugar.
export const TABLE = { x: 26, z: -4, s: 16, top: 0.3, height: 0.73 };
// The Arc's four great sculpture groups stand on pedestals before its
// piers; the two on the east face (the face the race flies at) are 3D.
export const ARC_GROUPS = [-1, 1].map((s) => ({ x: ARC.x + ARC.depth / 2 + 1.8, z: ARC.z + s * (ARC.width / 2 - (ARC.width / 2 - ARC.vaultW / 2) / 2), w: 3.6, d: 12, h: 17 * ARC.s }));

// solids round a 3D centre line: each stretch's box holds both end spheres
function lineSolids(kind, pts) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], r = Math.max(a.r, b.r);
    const x0 = Math.min(a.x, b.x) - r, x1 = Math.max(a.x, b.x) + r, z0 = Math.min(a.z, b.z) - r, z1 = Math.max(a.z, b.z) + r;
    const y0 = Math.max(0, Math.min(a.y, b.y) - r), y1 = Math.max(a.y, b.y) + r;
    out.push({ kind, x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, h: y1, y0: y0 < 0.5 ? 0 : y0, clearance: -50 });
  }
  return out;
}
export function flagSolids(f) {
  const top = f.y + f.pole, flap = FLAG_FLAP * f.w + 0.15;
  const [dx, dz] = f.dir, cx = f.x + (dx * f.w) / 2, cz = f.z + (dz * f.w) / 2;
  return [
    { kind: "flag", x: f.x, z: f.z, w: 1.1, d: 1.1, h: top + 1.1, y0: f.y, clearance: f.y > 0 ? 0 : 3 },
    { kind: "flag", x: cx, z: cz, w: dx ? f.w + 0.3 : 2 * flap, d: dz ? f.w + 0.3 : 2 * flap, h: top, y0: top - f.h - 0.4, clearance: 0 },
  ];
}
function franceSolids() {
  const out = [], N = NAPOLEON, s = N.s;
  // the column: a stepped base, the plinth, the shaft, the gallery, the lantern, the emperor
  out.push({ kind: "napoleon", x: N.x, z: N.z, w: N.step, d: N.step, h: 1.2, clearance: 4 });
  out.push({ kind: "napoleon", x: N.x, z: N.z, w: N.plinth, d: N.plinth, h: N.plinthH, clearance: 4 });
  out.push({ kind: "napoleon", x: N.x, z: N.z, w: 2 * N.r + 0.8, d: 2 * N.r + 0.8, h: N.shaftTop, y0: N.plinthH - 0.1, clearance: 0 });
  out.push({ kind: "napoleon", x: N.x, z: N.z, w: N.gallery, d: N.gallery, h: N.galleryTop, y0: N.shaftTop - 0.1, clearance: 0 });
  out.push({ kind: "napoleon", x: N.x, z: N.z, w: N.lantern, d: N.lantern, h: N.lanternTop, y0: N.galleryTop - 0.1, clearance: 0 });
  // (he faces west, -x: his "forward" is -x)
  out.push({ kind: "napoleon", x: N.x + ((NAP_BOX.x0 + NAP_BOX.x1) / 2) * s, z: N.z, w: (NAP_BOX.x1 - NAP_BOX.x0) * s, d: 2 * NAP_BOX.z * s, h: N.lanternTop + NAP_BOX.y1 * s, y0: N.lanternTop - 0.1, clearance: 0 });
  for (const f of FLAGS) out.push(...flagSolids(f));
  for (const L of LEANERS) out.push(...lineSolids("leaner", leanerPath(L)));
  // the bicycle: wheels and frame (a thin slab), the handlebar with its
  // basket and loaves, the saddle
  const B = BICYCLE, k = B.s, wb = B.base * k, wr = B.wheel * k;
  out.push({ kind: "bicycle", x: B.x, z: B.z, w: wb + 2 * (B.wheel + 0.075) * k, d: 0.32 * k, h: 0.92 * k, clearance: 0 });
  out.push({ kind: "bicycle", x: B.x - 0.22 * k, z: B.z, w: 0.4 * k, d: 0.2 * k, h: 1.0 * k, clearance: 0 });
  out.push({ kind: "bicycle", x: B.x + 0.52 * k, z: B.z, w: 0.8 * k, d: 0.8 * k, h: 1.72 * k, y0: 0.6 * k, clearance: 0 });
  // the table: its foot, its stem and its top with the breakfast on it
  const T = TABLE, ts = T.s;
  out.push({ kind: "table", x: T.x, z: T.z, w: 0.42 * ts, d: 0.42 * ts, h: 0.085 * ts, clearance: 0 });
  out.push({ kind: "table", x: T.x, z: T.z, w: 0.1 * ts, d: 0.1 * ts, h: T.height * ts, clearance: 0 });
  out.push({ kind: "table", x: T.x, z: T.z, w: 2 * T.top * ts + 0.3, d: 2 * T.top * ts + 0.3, h: (T.height + 0.1) * ts, y0: (T.height - 0.03) * ts, clearance: 0 });
  // the Arc's east sculpture groups, on their pedestals
  for (const g of ARC_GROUPS) out.push({ kind: "arcgroup", x: g.x, z: g.z, w: g.w, d: g.d, h: g.h, clearance: 0 });
  return out;
}
export const FRANCE_SOLIDS = franceSolids();

export const PARIS_LANDMARKS = [...eiffelSolids(), ...arcSolids(), ...baguetteSolids(), ...croissantSolids(), ...otherSolids(), ...FRANCE_SOLIDS];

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
    // a figure in low relief: lit from the upper left (a pale edge), its
    // shadow to the lower right, for the panels and the frieze below
    const rfig = (gc, draw) => { for (const [dx, col] of [[2.5, "rgba(60,42,22,0.45)"], [-1.2, "rgba(255,250,235,0.7)"], [0, "rgba(200,182,150,1)"]]) { gc.save(); gc.translate(dx, dx); gc.fillStyle = col; gc.strokeStyle = col; draw(gc); gc.restore(); } };
    const soldier = (gc, x, y, s, spear = 0) => rfig(gc, (g) => { g.beginPath(); g.arc(x, y, 4.5 * s, 0, 7); g.fill(); g.beginPath(); g.moveTo(x - 6 * s, y + 6 * s); g.lineTo(x + 6 * s, y + 6 * s); g.lineTo(x + 8 * s, y + 26 * s); g.lineTo(x + 4 * s, y + 44 * s); g.lineTo(x + 1 * s, y + 44 * s); g.lineTo(x, y + 28 * s); g.lineTo(x - 1 * s, y + 44 * s); g.lineTo(x - 4 * s, y + 44 * s); g.lineTo(x - 8 * s, y + 26 * s); g.fill(); if (spear) { g.lineWidth = 2 * s; g.beginPath(); g.moveTo(x + 7 * s, y + 30 * s); g.lineTo(x + 7 * s + spear * 22 * s, y - 16 * s); g.stroke(); } });
    const panelT = tex(256, 112, (gc, w, h) => {
      gc.fillStyle = "#e6d9bd"; gc.fillRect(0, 0, w, h);
      gc.fillStyle = "rgba(90,70,40,0.18)"; gc.fillRect(8, 8, w - 16, h - 16);
      [[26, 30, 1.25, 0.4], [50, 34, 1.15, 0], [178, 32, 1.2, -0.4], [204, 30, 1.25, 0], [228, 36, 1.1, 0.3]].forEach(([x, y, s, sp]) => soldier(gc, x, y, s, sp));
      // a rider on a rearing horse in the middle, a standard raised over the fight
      rfig(gc, (g) => { g.beginPath(); g.ellipse(124, 66, 30, 12, -0.25, 0, 7); g.fill(); g.beginPath(); g.moveTo(146, 56); g.lineTo(160, 30); g.lineTo(168, 34); g.lineTo(156, 62); g.fill(); g.fillRect(100, 70, 5, 30); g.fillRect(112, 72, 5, 28); g.save(); g.translate(140, 70); g.rotate(-0.7); g.fillRect(0, 0, 5, 26); g.restore(); g.beginPath(); g.arc(122, 34, 6, 0, 7); g.fill(); g.fillRect(116, 40, 12, 22); g.lineWidth = 3; g.beginPath(); g.moveTo(92, 96); g.lineTo(84, 12); g.stroke(); g.fillRect(84, 12, 26, 16); });
      gc.strokeStyle = "#8a7048"; gc.lineWidth = 6; gc.strokeRect(3, 3, w - 6, h - 6); gc.strokeStyle = "#fff6e0"; gc.lineWidth = 2; gc.strokeRect(8, 8, w - 16, h - 16);
    }, false);
    // the great frieze under the cornice: the armies marching, repeated all round
    const friezeT = tex(256, 64, (gc, w, h) => {
      gc.fillStyle = "#e6d9bd"; gc.fillRect(0, 0, w, h);
      for (let k = 0; k < 8; k++) soldier(gc, 14 + k * 32, 12, 0.9, k % 3 === 0 ? 0.25 : 0);
      gc.fillStyle = "#8a7048"; gc.fillRect(0, 0, w, 3); gc.fillRect(0, h - 3, w, 3);
    });
    const west = [], panels = [], frieze = [];
    for (const ex of [-1, 1]) for (const ez of [-1, 1]) {
      const fx = A.x + ex * (A.depth / 2 + 0.45 * A.s), zc = A.z + ez * (hw + pierD / 2);
      if (ex < 0) west.push(box(0.9 * A.s, 11.5 * A.s, 8 * A.s, fx, 5.5 * A.s, zc));      // (the east face's groups are 3D: ARC_GROUPS)
      panels.push(box(0.6 * A.s, 5 * A.s, 11 * A.s, fx, 21.5 * A.s, zc));
    }
    for (const ex of [-1, 1]) frieze.push(box(0.5 * A.s, 3.4 * A.s, A.width + 0.9 * A.s, A.x + ex * (A.depth / 2 + 0.55 * A.s), 36.8 * A.s, A.z));
    for (const ez of [-1, 1]) frieze.push(box(A.depth + 0.9 * A.s, 3.4 * A.s, 0.5 * A.s, A.x, 36.8 * A.s, A.z + ez * (A.width / 2 + 0.55 * A.s)));
    for (const g of frieze) { const uv = g.attributes.uv, n = g.attributes.normal; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (Math.abs(n.getX(i)) > 0.5 ? 16 : Math.abs(n.getZ(i)) > 0.5 ? 8 : 1)); }
    const reliefMat = (map, glow = 0.7) => new THREE.MeshStandardMaterial({ color: 0xeadfc6, map, roughness: 0.9, emissive: night ? 0x7a5c38 : 0, emissiveMap: map, emissiveIntensity: night ? glow : 0 });
    add(merge(west), reliefMat(relief));
    add(merge(panels), reliefMat(panelT, 0.75));
    add(merge(frieze), reliefMat(friezeT, 0.75));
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
      add(merge([deck, ...rails.map((r) => r.toNonIndexed())].map((g) => boxUV(g))), stone(b.pylons ? 0xbfb7a6 : 0xd5c9ae, 0.35), { shadow: true });   // (an ExtrudeGeometry is already non-indexed)
      // (its candelabra: below, with the Pegasus statues)
      if (b.pylons) {
        const pyl = [];
        for (const sx of [-1, 1]) for (const z of [SEINE.z1 + 4, SEINE.z0 - 4]) {
          const x = b.x + sx * 24;
          pyl.push(boxUV(box(6, 4, 6, x, 0, z).toNonIndexed()));
          pyl.push(boxUV(new THREE.CylinderGeometry(2.1, 2.3, 13, 16).translate(x, 10.5, z).toNonIndexed()));
          pyl.push(boxUV(box(4.6, 0.8, 4.6, x, 17, z).toNonIndexed()));
        }
        add(merge(pyl), stone(0xd9cfb8, 0.55), { shadow: true });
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
  // (the crown: a ball pushed out toward a box, flat underneath, lumpy,
  // lit on top and dark below; about 180 triangles)
  const clipped = (() => {
    const c = new THREE.SphereGeometry(1, 14, 9), p = c.attributes.position, col = new Float32Array(p.count * 3);
    const sq = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.55);
    const lo = new THREE.Color(0x24401f), hi = new THREE.Color(0x6f9a4e), tmp = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = 1 + 0.09 * Math.sin(x * 9.1 + z * 4.3 + y * 2.0) * Math.cos(y * 6.7 - x * 3.1 + z * 5.3);
      x = sq(x); z = sq(z); y = y < 0 ? y * 0.55 : sq(y);
      p.setXYZ(i, x * 2.35 * n, 5.0 + y * 2.0 * n, z * 2.35 * n);
      tmp.copy(lo).lerp(hi, Math.min(1, Math.max(0, (y + 0.6) / 1.6)) * (0.85 + 0.15 * n));
      col.set([tmp.r, tmp.g, tmp.b], 3 * i);
    }
    c.setAttribute("color", new THREE.BufferAttribute(col, 3));
    c.computeVertexNormals();
    return merge([tint(new THREE.CylinderGeometry(0.2, 0.3, 3.6, 7).translate(0, 1.8, 0).toNonIndexed(), 0x5a4a3a), c.toNonIndexed()]);
  })();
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
    // grey zinc roofs on the palaces' stone blocks (their tops otherwise
    // showed the colonnade texture, like crates seen from above)
    const zinc = new THREE.MeshStandardMaterial({ color: 0x6a7078, roughness: 0.55, metalness: 0.35, polygonOffset: true, polygonOffsetFactor: -1 });
    const roofCap = (list) => merge(list.map(([b, h]) => { const g = new THREE.PlaneGeometry(b.w, b.d); g.rotateX(-Math.PI / 2); g.translate(b.x, h + 0.03, b.z); return g; }));
    const chaillot = PARIS_LANDMARKS.filter((l) => l.kind === "chaillot"), invalides = PARIS_LANDMARKS.filter((l) => l.kind === "invalides");
    add(roofCap([[G, 21], [P, 18], ...chaillot.map((b) => [b, b.h]), [invalides[1], 30]]), zinc);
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
    // (the half cylinder turned so it arches up over the halls, to 39 m:
    // inside the stepped solids, which reach 40 m; turned the other way it
    // hung down inside the stone block and the roof showed flat)
    const vault = new THREE.CylinderGeometry(1, 1, G.d - 6, 40, 1, true, -Math.PI / 2, Math.PI);
    vault.rotateX(-Math.PI / 2); vault.scale(23, 18, 1); vault.translate(G.x, 21, G.z);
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

  // ============================================================ more of France
  // (Napoleon, flags, the Arc's sculpture, the Esplanade's giant breakfast,
  // the street furniture and shop signs of the boulevards). The solids for
  // the ones the drone can reach are FRANCE_SOLIDS above.
  const NI = (g) => (g.index ? g.toNonIndexed() : g);
  const V3n = (x, y, z) => new THREE.Vector3(x, y, z);
  const colored = (list) => merge(list.map(([g, c]) => tint(NI(g), c)));
  // painted things lit by the city at night: they glow in their own colours
  const paint = (glow = 0.3, extra = {}) => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: night ? 0xffffff : 0, emissiveIntensity: night ? glow : 0, ...extra });
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )\ntotalEmissiveRadiance *= vColor.rgb;\n#endif"); };
    return m;
  };
  // a tube along a 3D line [{ x, y, z, r }]; the texture's u = 0.25 faces `ref`
  const tube3 = (pts, { seg = 12, ref = [0, 1, 0] } = {}) => {
    const pos = [], uv = [], idx = [], n = pts.length, R = V3n(...ref);
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      const T = V3n(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
      let N = R.clone().sub(T.clone().multiplyScalar(R.dot(T)));
      if (N.lengthSq() < 1e-6) N = Math.abs(T.y) < 0.9 ? V3n(0, 1, 0).sub(T.clone().multiplyScalar(T.y)) : V3n(1, 0, 0).sub(T.clone().multiplyScalar(T.x));
      N.normalize();
      const X = N.clone().cross(T);
      for (let k = 0; k <= seg; k++) {
        const t = (k / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), r = pts[i].r;
        pos.push(pts[i].x + r * (c * X.x + s * N.x), pts[i].y + r * (c * X.y + s * N.y), pts[i].z + r * (c * X.z + s * N.z));
        uv.push(k / seg, i / (n - 1));
      }
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) { const a = i * (seg + 1) + k, b = a + seg + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  };
  // a straight rod between two points
  const rod = (a, b, r, seg = 8) => tube3([{ x: a[0], y: a[1], z: a[2], r }, { x: b[0], y: b[1], z: b[2], r }], { seg });
  // a smooth line through points (Catmull-Rom), as a tube of radius r
  const curve = (pts, r, n = 16, seg = 8) => tube3(new THREE.CatmullRomCurve3(pts.map((p) => V3n(...p))).getPoints(n).map((p) => ({ x: p.x, y: p.y, z: p.z, r })), { seg });
  // a loaf of bread along a straight line from a to b (tapered ends)
  const stick = (a, b, r, ref = [0, 1, 0], n = 14) => {
    const pts = [];
    for (let i = 0; i <= n; i++) { const t = i / n; pts.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, z: a[2] + (b[2] - a[2]) * t, r: r * (t < 0.1 ? 0.55 + 4.5 * t : t > 0.9 ? 0.55 + 4.5 * (1 - t) : 1) }); }
    return tube3(pts, { seg: 12, ref });
  };
  const M4b = new THREE.Matrix4(), M4c = new THREE.Matrix4();
  // mark a drawing with the solids it stands in (checked by the browser verification: every vertex inside one of them)
  const solidOf = (m, ...kinds) => { m.userData.solid = kinds; return m; };

  // ---------------------------------------------------------- tricolour flags, flying
  {
    const flagT = { value: 0 };
    updaters.push((dt, t) => { flagT.value = t; });
    const tri = tex(96, 64, (g, w, h) => {
      ["#22409a", "#f6f3ea", "#de3129"].forEach((c, i) => { g.fillStyle = c; g.fillRect(Math.floor((i * w) / 3), 0, Math.ceil(w / 3) + 1, h); });
      g.fillStyle = "rgba(0,0,0,0.07)"; for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 2);
    }, false);
    const flagMat = new THREE.MeshStandardMaterial({ map: tri, side: THREE.DoubleSide, roughness: 0.8, emissive: night ? 0xffffff : 0, emissiveMap: tri, emissiveIntensity: night ? 0.42 : 0 });
    // the cloth ripples from the hoist (u = 0) to the fly (u = 1), at most
    // FLAG_FLAP times its length to either side (the solid allows for it)
    flagMat.onBeforeCompile = (sh) => {
      sh.uniforms.uFlagT = flagT;
      sh.vertexShader = "uniform float uFlagT;\n" + sh.vertexShader
        .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>
          float fSeed = 0.0;
          #ifdef USE_INSTANCING
            fSeed = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
          #endif
          float fPh = uv.x * 7.0 - uFlagT * 4.6 + fSeed, fPh2 = uv.x * 15.0 - uFlagT * 7.3 + uv.y * 2.0 + fSeed;
          float fZ = ${FLAG_FLAP.toFixed(3)} * uv.x * (0.78 * sin(fPh) + 0.22 * sin(fPh2));
          float fD = ${FLAG_FLAP.toFixed(3)} * ((0.78 * sin(fPh) + 0.22 * sin(fPh2)) + uv.x * (0.78 * 7.0 * cos(fPh) + 0.22 * 15.0 * cos(fPh2)));
          objectNormal = normalize(vec3(-fD, 0.0, 1.0));`)
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n transformed.z += fZ;");
    };
    const cloth = new THREE.PlaneGeometry(1, 1, 16, 6).translate(0.5, -0.5, 0);
    const mats = [], poles = [], tips = [];
    const S3b = new THREE.Vector3(), Qb = new THREE.Quaternion();
    // flags on poles (FLAGS: each is solid)
    for (const f of FLAGS) {
      const top = f.y + f.pole, a = Math.atan2(-f.dir[1], f.dir[0]);
      M4b.compose(V3n(f.x, top - 0.1, f.z), Qb.setFromAxisAngle(YA, a), S3b.set(f.w, f.h, f.w));
      mats.push(M4b.clone());
      const pr = Math.min(0.28, 0.1 + f.pole * 0.008), base = f.y > 0 ? f.y - 1.5 : f.y;   // (on a roof, the pole goes into it)
      poles.push(new THREE.CylinderGeometry(pr * 0.7, pr, top - base, 8).translate(f.x, (top + base) / 2, f.z).toNonIndexed());
      tips.push(new THREE.SphereGeometry(pr * 1.9, 10, 8).translate(f.x, top + pr * 1.6, f.z).toNonIndexed());
    }
    const poleTips = tips.splice(0);
    // tricolour banners hung from iron brackets on the boulevards' facades
    // (decoration, not solid: they hang against the buildings, out of the
    // flying lanes, like the cafés' awnings)
    const brackets = [];
    const avenues = [{ z: CHAMPS.z, x0: ARC.x + ETOILE.r + 8, x1: -16 }, { z: 0, x0: -226, x1: ESPLANADE.x0 - 4 }];
    let flip = 0;
    const fronts = [];          // [x, face z, out (+1: toward +z), width] of every block front on the two boulevards
    for (const av of avenues) for (const b of world.buildings) {
      if (b.kind !== "block" || b.w < 9 || b.x - b.w / 2 < av.x0 || b.x + b.w / 2 > av.x1) continue;
      const face = Math.abs(b.z - b.d / 2 - av.z) < 24 ? b.z - b.d / 2 : Math.abs(b.z + b.d / 2 - av.z) < 24 ? b.z + b.d / 2 : null;
      if (face !== null) fronts.push({ b, x: b.x, face, out: face > av.z ? -1 : 1, w: b.w, av });
    }
    fronts.sort((p, q) => p.av.z - q.av.z || p.out - q.out || p.x - q.x);
    for (const fr of fronts) {
      if ((flip++ % 3) !== 1) continue;
      for (const dx of fr.w > 16 ? [-fr.w / 4, fr.w / 4] : [0]) {
        const x = fr.x + dx, out = fr.out, y = 12.3, len = 3.0, wid = 2.2, x0 = 0.9;
        // the banner: its hoist edge along the bracket, hanging down
        M4b.makeScale(len, wid, len);
        M4b.premultiply(M4c.makeRotationZ(-Math.PI / 2));
        M4b.premultiply(M4c.makeRotationY(out > 0 ? -Math.PI / 2 : Math.PI / 2));    // local -x (the banner's width) runs out from the wall
        M4b.premultiply(M4c.makeTranslation(x, y, fr.face + out * (x0 + wid)));
        mats.push(M4b.clone());
        brackets.push(box(0.12, 0.12, x0 + wid + 0.4, x, y, fr.face + out * (x0 + wid + 0.4) / 2).toNonIndexed());
        tips.push(new THREE.SphereGeometry(0.17, 8, 6).translate(x, y + 0.06, fr.face + out * (x0 + wid + 0.45)).toNonIndexed());
      }
    }
    const fm = new THREE.InstancedMesh(cloth, flagMat, mats.length);
    mats.forEach((m, i) => fm.setMatrixAt(i, m));
    fm.frustumCulled = false; root.add(fm);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.4, metalness: 0.6, emissive: night ? 0x403a30 : 0 });
    solidOf(add(merge(poles), poleMat), "flag", "grandpalais", "petitpalais", "chaillot", "invalides", "arc");
    solidOf(add(merge(poleTips), gold), "flag");
    add(merge(brackets), poleMat);
    add(merge(tips), gold);
    // floodlights on the big flags
    if (night) glows(FLAGS.map((f) => [f.x + (f.dir[0] * f.w) / 2, f.y + f.pole - f.h / 2, f.z + (f.dir[1] * f.w) / 2]), 0xfff0d8, 16, 0.22);

    // ------------------------------------------------------ shop signs on the boulevards
    // blade signs over the shops: the green cross of a pharmacy (blinking),
    // the red "carotte" of a tabac, and painted boards
    const atlas = tex(512, 256, (g, w, h) => {
      const cell = (i, bg, draw) => { const x = (i % 4) * 128, y = Math.floor(i / 4) * 128; g.save(); g.translate(x, y); g.fillStyle = "#14100c"; g.fillRect(0, 0, 128, 128); g.fillStyle = bg; g.fillRect(6, 6, 116, 116); draw(g); g.restore(); };
      const txt = (s, y, size, col, font = "Georgia, serif") => { g.fillStyle = col; g.font = `700 ${size}px ${font}`; g.textAlign = "center"; g.fillText(s, 64, y); };
      cell(0, "#1e3a78", () => { txt("BOULANGERIE", 30, 15, "#f0c860"); g.save(); g.translate(64, 76); g.rotate(-0.35); g.fillStyle = "#d29a48"; g.beginPath(); g.ellipse(0, 0, 46, 11, 0, 0, 7); g.fill(); g.strokeStyle = "#7a4416"; g.lineWidth = 3; for (let k = -3; k <= 3; k++) { g.beginPath(); g.moveTo(k * 12 - 4, -6); g.lineTo(k * 12 + 4, 6); g.stroke(); } g.restore(); txt("PAIN · VIENNOISERIE", 116, 9, "#f0c860"); });
      cell(1, "#8e1c1a", () => { txt("CAFÉ", 58, 34, "#ffe7b0"); txt("BRASSERIE", 92, 15, "#ffe7b0"); g.strokeStyle = "#ffe7b0"; g.lineWidth = 2; g.strokeRect(14, 14, 100, 100); });
      cell(2, "#f3ead2", () => { txt("FROMAGES", 32, 17, "#2a3e6a"); g.fillStyle = "#f2c94c"; g.beginPath(); g.moveTo(26, 96); g.lineTo(102, 96); g.lineTo(102, 70); g.closePath(); g.fill(); g.fillStyle = "#c8962a"; for (const [cx, cy, r] of [[78, 86, 5], [92, 80, 3], [64, 91, 3]]) { g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); } });
      cell(3, "#0d1830", () => { g.shadowColor = "#5fb0ff"; g.shadowBlur = 10; txt("HÔTEL", 60, 30, "#9fd2ff"); txt("★★★", 96, 22, "#ffd27a"); g.shadowBlur = 0; });
      cell(4, "#2c5a3c", () => { txt("CRÊPES", 52, 26, "#fff4d8"); txt("& GALETTES", 82, 14, "#fff4d8"); g.fillStyle = "#e8b860"; g.beginPath(); g.arc(64, 104, 13, 0, 7); g.fill(); });
      cell(5, "#5a1f3c", () => { txt("PÂTISSERIE", 34, 15, "#ffd6e6"); const cs = ["#f2a7b8", "#b7d98b", "#f3e38a", "#c9b3e6"]; cs.forEach((c, k) => { g.fillStyle = c; g.beginPath(); g.ellipse(28 + k * 24, 80, 10, 7, 0, 0, 7); g.fill(); }); });
      cell(6, "#1a1a1a", () => { txt("LE BISTROT", 50, 17, "#e9c56a"); txt("DU COIN", 78, 17, "#e9c56a"); g.fillStyle = "#9a2a2a"; g.fillRect(52, 92, 24, 16); });
      cell(7, "#203a5e", () => { txt("LIBRAIRIE", 44, 17, "#f2eadb"); g.fillStyle = "#f2eadb"; g.fillRect(40, 62, 22, 30); g.fillRect(66, 62, 22, 30); });
    }, false);
    const boards = [], crosses = [], carrots = [], signGlow = [], crossGlow = [], carrotGlow = [];
    const crossShape = new THREE.Shape([[-0.25, -0.75], [0.25, -0.75], [0.25, -0.25], [0.75, -0.25], [0.75, 0.25], [0.25, 0.25], [0.25, 0.75], [-0.25, 0.75], [-0.25, 0.25], [-0.75, 0.25], [-0.75, -0.25], [-0.25, -0.25]].map(([a, b]) => new THREE.Vector2(a, b)));
    let k = 0;
    for (const fr of fronts) {
      if ((k++ % 3) === 1) continue;                          // (those carry banners)
      const x = fr.x + (rand() - 0.5) * Math.max(0, fr.w - 6), out = fr.out, y = 5.6, z = fr.face + out * 1.25;
      const pick = rand();
      if (pick < 0.2) {
        // the pharmacy's cross, 3D, edge on to the wall
        const g = new THREE.ExtrudeGeometry(crossShape, { depth: 0.35, bevelEnabled: false }); g.translate(0, 0, -0.175); g.scale(1.25, 1.25, 1); g.rotateY(Math.PI / 2); g.translate(x, y + 0.2, z + out * 0.2);
        crosses.push(NI(g)); crossGlow.push([x, y + 0.2, z + out * 0.2]);
      } else if (pick < 0.38) {
        // the tabac's red lozenge
        const g = new THREE.CylinderGeometry(0, 0.55, 0.9, 4); const g2 = new THREE.CylinderGeometry(0.55, 0, 0.9, 4);
        g.translate(0, 0.45, 0); g2.translate(0, -0.45, 0);
        const c = merge([NI(g), NI(g2)]); c.scale(1, 1, 0.5); c.rotateY(Math.PI / 2); c.translate(x, y + 0.2, z);
        carrots.push(c); carrotGlow.push([x, y + 0.2, z]);
      } else {
        const cellI = Math.floor(rand() * 8), u0 = (cellI % 4) / 4, v0 = 1 - (Math.floor(cellI / 4) + 1) / 2;
        const g = new THREE.BoxGeometry(0.1, 1.6, 1.6).toNonIndexed();          // thin in x: its two faces look along the street
        const uv = g.attributes.uv, nor = g.attributes.normal;
        for (let i = 0; i < uv.count; i++) {
          if (Math.abs(nor.getX(i)) > 0.5) uv.setXY(i, u0 + uv.getX(i) / 4, v0 + uv.getY(i) / 2);
          else uv.setXY(i, u0 + 0.01, v0 + 0.01);
        }
        g.translate(x, y + 0.2, z + out * 0.35);
        boards.push(g); signGlow.push([x, y + 0.2, z + out * 0.35]);
      }
      // the iron bracket
      boards.push(tint(box(0.08, 0.08, 1.9, x, y + 1.05, fr.face + out * 0.95).toNonIndexed(), 0x1a1a1a));
    }
    const signs = boards.filter((g) => !g.attributes.color), irons = boards.filter((g) => g.attributes.color);
    if (signs.length) add(merge(signs), new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.7, emissive: night ? 0xffffff : 0, emissiveMap: atlas, emissiveIntensity: night ? 0.75 : 0 }));
    if (irons.length) add(merge(irons), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.5 }));
    if (crosses.length) {
      const cm = new THREE.MeshStandardMaterial({ color: 0x1aa84a, emissive: 0x22ff66, emissiveIntensity: night ? 1.6 : 0.5, roughness: 0.4 });
      add(merge(crosses), cm);
      const cg = night ? glows(crossGlow, 0x30ff70, 7, 0.7) : null;
      updaters.push((dt, t) => { const on = 0.55 + 0.45 * Math.max(0, Math.sin(t * 2.4)); cm.emissiveIntensity = (night ? 1.7 : 0.5) * on; if (cg) cg.material.opacity = 0.7 * on; });
    }
    if (carrots.length) { add(merge(carrots), new THREE.MeshStandardMaterial({ color: 0xc8241c, emissive: 0xff3020, emissiveIntensity: night ? 0.9 : 0.2, roughness: 0.5 })); if (night) glows(carrotGlow, 0xff4030, 5, 0.6); }
    if (night && signGlow.length) glows(signGlow, 0xffe0b0, 4.5, 0.35);

    // ------------------------------------------------------ street furniture on the boulevards' pavements
    // Morris columns (theatre posters), Wallace fountains, newspaper kiosks
    // and Guimard's art nouveau Métro entrances: dark green cast iron, a
    // little larger than life, all low (under 5 m) and on the pavements
    const GREEN = 0x1d4a34;
    const posters = tex(256, 128, (g, w, h) => {
      g.fillStyle = "#e8dcc0"; g.fillRect(0, 0, w, h);
      const cols = ["#c8302a", "#203a7a", "#f2c94c", "#2c6a48", "#7a2a6a", "#e86a2a", "#111111", "#4a8ac8"];
      for (let k = 0; k < 8; k++) {
        const x = k * 32 + 2; g.fillStyle = cols[k]; g.fillRect(x, 4, 28, h - 8);
        g.fillStyle = k % 3 ? "#fff4d8" : "#111"; g.font = "700 9px Georgia, serif"; g.save(); g.translate(x + 14, h / 2); g.rotate(-Math.PI / 2); g.textAlign = "center";
        g.fillText(["THÉÂTRE", "OPÉRA", "CABARET", "CINÉMA", "CONCERT", "CIRQUE", "BALLET", "EXPO"][k], 0, 3); g.restore();
        g.fillStyle = "rgba(255,255,255,0.35)"; g.beginPath(); g.arc(x + 14, 26, 8, 0, 7); g.fill();
      }
    });
    const morris = colored([
      [new THREE.CylinderGeometry(0.82, 0.88, 0.45, 18), GREEN], [new THREE.CylinderGeometry(0.86, 0.86, 0.22, 18).translate(0, 3.2, 0), GREEN],
      [new THREE.SphereGeometry(0.88, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.62, 1).translate(0, 3.3, 0), GREEN],
      [new THREE.CylinderGeometry(0.05, 0.09, 0.6, 6).translate(0, 4.15, 0), GREEN], [new THREE.SphereGeometry(0.12, 8, 6).translate(0, 4.45, 0), 0xd8a640],
    ]);
    const morrisBody = new THREE.CylinderGeometry(0.72, 0.72, 2.75, 24, 1, true).translate(0, 1.825, 0);
    const wallace = colored([
      [new THREE.CylinderGeometry(0.5, 0.58, 0.5, 8).translate(0, 0.25, 0), GREEN], [new THREE.CylinderGeometry(0.42, 0.46, 0.25, 8).translate(0, 0.62, 0), GREEN],
      ...[0, 1, 2, 3].map((k) => [new THREE.CylinderGeometry(0.09, 0.12, 1.35, 8).translate(Math.cos((k * Math.PI) / 2 + 0.785) * 0.27, 1.42, Math.sin((k * Math.PI) / 2 + 0.785) * 0.27), GREEN]),
      ...[0, 1, 2, 3].map((k) => [new THREE.SphereGeometry(0.11, 8, 6).translate(Math.cos((k * Math.PI) / 2 + 0.785) * 0.27, 2.17, Math.sin((k * Math.PI) / 2 + 0.785) * 0.27), GREEN]),
      [new THREE.ConeGeometry(0.52, 0.55, 8).translate(0, 2.55, 0), GREEN], [new THREE.CylinderGeometry(0.06, 0.06, 0.4, 6).translate(0, 2.95, 0), GREEN], [new THREE.SphereGeometry(0.1, 8, 6).translate(0, 3.2, 0), GREEN],
    ]);
    const kiosk = colored([
      [new THREE.CylinderGeometry(1.5, 1.5, 0.3, 8).translate(0, 0.15, 0), GREEN], [new THREE.CylinderGeometry(1.35, 1.35, 2.3, 8).translate(0, 1.45, 0), GREEN],
      [new THREE.CylinderGeometry(1.75, 1.6, 0.35, 8).translate(0, 2.75, 0), GREEN],
      [new THREE.SphereGeometry(1.6, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1).translate(0, 2.9, 0), GREEN],
      [new THREE.CylinderGeometry(0.07, 0.07, 0.6, 6).translate(0, 4.4, 0), 0xd8a640], [new THREE.SphereGeometry(0.15, 8, 6).translate(0, 4.75, 0), 0xd8a640],
    ]);
    // the kiosk's lit front of newspapers and the Morris column's posters share the posters texture
    const kioskFront = new THREE.CylinderGeometry(1.37, 1.37, 1.7, 8, 1, true, -Math.PI / 4, Math.PI / 2).translate(0, 1.55, 0);
    // a Guimard entrance: railings round the stair (open at the front),
    // two green stems curving in to orange-red lamps, the METROPOLITAIN sign
    const metroSign = tex(512, 64, (g, w, h) => { g.fillStyle = "#d9d38a"; g.fillRect(0, 0, w, h); g.strokeStyle = "#1d4a34"; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6); g.fillStyle = "#1d4a34"; g.font = "700 40px Georgia, serif"; g.textAlign = "center"; g.fillText("MÉTROPOLITAIN", w / 2, 46); }, false);
    const metroIron = [], metroLamps = [], metroSigns = [], metroHoles = [], metroGlow = [];
    const metro = (x, z, along) => {
      // local frame: the stair runs along u (the pavement's direction), opening at u = +L/2
      const L = 6.5, W = 2.4, P = (u, y, v) => (along === "x" ? [x + u, y, z + v] : [x + v, y, z + u]);
      const rail = (a, b) => metroIron.push(rod(P(...a), P(...b), 0.07, 6));
      for (const v of [-W / 2, W / 2]) { rail([-L / 2, 1.1, v], [L / 2, 1.1, v]); rail([-L / 2, 0.15, v], [L / 2, 0.15, v]); for (let u = -L / 2; u <= L / 2 + 0.01; u += 0.65) rail([u, 0, v], [u, 1.1, v]); }
      rail([-L / 2, 1.1, -W / 2], [-L / 2, 1.1, W / 2]); rail([-L / 2, 0.15, -W / 2], [-L / 2, 0.15, W / 2]);
      for (let v = -W / 2; v <= W / 2 + 0.01; v += 0.6) rail([-L / 2, 0, v], [-L / 2, 1.1, v]);
      // the stems, like plant stalks, curving in over the steps
      for (const s of [-1, 1]) {
        metroIron.push(curve([P(L / 2, 0, s * (W / 2 + 0.05)), P(L / 2 + 0.05, 1.6, s * (W / 2 + 0.1)), P(L / 2, 3.1, s * (W / 2 + 0.15)), P(L / 2 - 0.2, 3.9, s * (W / 2 - 0.25)), P(L / 2 - 0.3, 4.1, s * (W / 2 - 0.65))], 0.09, 14, 7));
        const lp = P(L / 2 - 0.32, 4.0, s * (W / 2 - 0.72));
        metroLamps.push(new THREE.SphereGeometry(0.32, 12, 10).scale(0.8, 1.25, 0.8).translate(...lp).toNonIndexed());
        metroGlow.push(lp);
      }
      const sg = new THREE.PlaneGeometry(W + 0.2, 0.5);
      if (along === "x") sg.rotateY(Math.PI / 2); sg.translate(...P(L / 2 + 0.02, 3.3, 0));
      metroSigns.push(sg);
      metroSigns.push(new THREE.PlaneGeometry(W + 0.2, 0.5).rotateY(along === "x" ? -Math.PI / 2 : Math.PI).translate(...P(L / 2 - 0.02, 3.3, 0)));
      const hole = new THREE.PlaneGeometry(along === "x" ? L : W, along === "x" ? W : L); hole.rotateX(-Math.PI / 2); hole.translate(x, 0.16, z); metroHoles.push(hole);
    };
    const mList = [], wList = [], kList = [], fGlow = [];
    [{ z: CHAMPS.z, x0: ARC.x + ETOILE.r + 4, x1: -14 }, { z: 0, x0: -228, x1: ESPLANADE.x0 - 2 }].forEach((av, ai) => {
      for (const s of [-1, 1]) {
        let slot = 0;
        for (let x = av.x0 + 11; x < av.x1 - 6; x += 10, slot++) {
          const z = av.z + s * 13.4;
          if (Math.abs(x - BAGUETTE.x) < 10 || Math.abs(x - CROISSANT_ARCH.x) < 10 || blocked(x, z, 1.5)) continue;
          const kind = (slot + (s > 0 ? 3 : 0) + ai * 2) % 7;
          if (kind === 0) mList.push([x, 0, z, rand() * 6]);
          else if (kind === 3) wList.push([x, 0, z, 0]);
          else if (kind === 5 && (slot % 2 === ai % 2)) kList.push([x, 0, z, Math.PI / 4]);
        }
      }
    });
    // two Métro entrances on each boulevard
    for (const [x, z] of [[-80.5, CHAMPS.z - 14.5], [-170.5, CHAMPS.z + 14.5], [-147, -14.5], [-67, 14.5]]) {
      if (blocked(x, z, 4)) continue;
      metro(x, z, "x");
      for (let i = trees.length - 1; i >= 0; i--) if (Math.abs(trees[i][0] - x) < 6 && Math.abs(trees[i][2] - z) < 4) trees.splice(i, 1);
    }
    const S13 = 1.3;
    const scaled = (list) => list.map(([x, y, z, r]) => [x, y, z, r, S13]);
    const furn = paint(0.25, { roughness: 0.45, metalness: 0.3 });
    instances(morris, furn, scaled(mList));
    instances(morrisBody, new THREE.MeshStandardMaterial({ map: posters, roughness: 0.8, emissive: night ? 0xffffff : 0, emissiveMap: posters, emissiveIntensity: night ? 0.6 : 0 }), scaled(mList));
    instances(wallace, furn, scaled(wList));
    instances(kiosk, furn, scaled(kList));
    instances(kioskFront, new THREE.MeshStandardMaterial({ map: posters, roughness: 0.8, side: THREE.DoubleSide, emissive: night ? 0xffffff : 0, emissiveMap: posters, emissiveIntensity: night ? 0.75 : 0 }), scaled(kList));
    if (metroIron.length) {
      add(merge(metroIron.map(NI)), new THREE.MeshStandardMaterial({ color: GREEN, roughness: 0.45, metalness: 0.4, emissive: night ? 0x0c2418 : 0 }));
      add(merge(metroLamps), new THREE.MeshStandardMaterial({ color: 0xff6a2a, emissive: 0xff5a20, emissiveIntensity: night ? 1.4 : 0.4, roughness: 0.3 }));
      add(merge(metroSigns), new THREE.MeshStandardMaterial({ map: metroSign, roughness: 0.6, emissive: night ? 0xffffff : 0, emissiveMap: metroSign, emissiveIntensity: night ? 0.55 : 0 }));
      add(merge(metroHoles), new THREE.MeshBasicMaterial({ color: 0x070707, polygonOffset: true, polygonOffsetFactor: -4 }));
      if (night) glows(metroGlow, 0xff7a30, 5, 0.8);
    }
    for (const [x, , z] of mList) fGlow.push([x, 4.2, z]);
    for (const [x, , z] of kList) fGlow.push([x, 3.0, z]);
    if (night && fGlow.length) glows(fGlow, 0xffe2b0, 4, 0.45);
  }

  // ---------------------------------------------------------- Napoleon on his column
  {
    const N = NAPOLEON, s = N.s;
    const bronzeT = tex(128, 256, (g, w, h) => {
      // one turn of the spiral band of battle reliefs: a diagonal strip of figures between two rims
      g.fillStyle = "#8a6e44"; g.fillRect(0, 0, w, h);
      for (let y = -h; y < 2 * h; y += h) {
        g.save(); g.translate(0, y); g.transform(1, -h / w, 0, 1, 0, 0);
        g.fillStyle = "#3a2c18"; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10);
        g.fillStyle = "#a8875a"; g.fillRect(0, 10, w, 4);
        for (let x = 4; x < w; x += 11) { const hh = 70 + ((x * 37) % 40); g.fillStyle = "#2e2212"; g.fillRect(x, h - 14 - hh, 6, hh); g.beginPath(); g.arc(x + 3, h - 20 - hh, 5, 0, 7); g.fill(); if (x % 3 === 0) g.fillRect(x + 4, h - 30 - hh, 2, 40); }
        g.restore();
      }
    });
    bronzeT.repeat.set(1, 20);
    const bronze = new THREE.MeshStandardMaterial({ color: 0xe0c090, map: bronzeT, roughness: 0.45, metalness: 0.55, emissive: night ? 0xe0b070 : 0, emissiveMap: bronzeT, emissiveIntensity: night ? 1.15 : 0 });
    const shaft = new THREE.CylinderGeometry(N.r * 0.96, N.r, N.shaftTop - N.plinthH - 1.2, 28, 1, true).translate(N.x, (N.shaftTop + N.plinthH + 1.2) / 2, N.z);
    solidOf(add(shaft, bronze, { shadow: true }), "napoleon");
    // the plinth (bronze reliefs of trophies on its faces), its mouldings,
    // the shaft's base and capital, the gallery and its lantern
    const trophy = tex(128, 128, (g, w, h) => {
      g.fillStyle = "#6a5434"; g.fillRect(0, 0, w, h); g.strokeStyle = "#3a2c18"; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
      g.fillStyle = "#c8a46a"; g.beginPath(); g.arc(64, 54, 20, 0, 7); g.fill();                                     // a shield
      g.strokeStyle = "#c8a46a"; g.lineWidth = 4; for (const a of [-0.7, 0.7]) { g.beginPath(); g.moveTo(64 - Math.sin(a) * 50, 110); g.lineTo(64 + Math.sin(a) * 40, 20); g.stroke(); }   // crossed standards
      g.fillStyle = "#3a2c18"; g.font = "700 20px Georgia, serif"; g.textAlign = "center"; g.fillText("N", 64, 61);
      g.fillStyle = "#c8a46a"; g.beginPath(); g.ellipse(64, 104, 34, 6, 0, 0, 7); g.fill();                       // laurel
    });
    const ph = (N.plinth - 0.6) / 2, plinthG = box(2 * ph, N.plinthH - 1.2, 2 * ph, N.x, 0.6, N.z).toNonIndexed();
    { const p = plinthG.attributes.position, n = plinthG.attributes.normal, uv = plinthG.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, Math.abs(n.getX(i)) > 0.5 ? (p.getZ(i) - N.z + ph) / (2 * ph) : (p.getX(i) - N.x + ph) / (2 * ph), (p.getY(i) - 0.6) / (N.plinthH - 1.2)); }
    solidOf(add(plinthG, new THREE.MeshStandardMaterial({ color: 0xc8a878, map: trophy, roughness: 0.5, metalness: 0.6, emissive: night ? 0xa08048 : 0, emissiveMap: trophy, emissiveIntensity: night ? 0.5 : 0 })), "napoleon");
    const trim = [
      box(N.step, 1.2, N.step, N.x, 0, N.z), box(N.plinth, 0.6, N.plinth, N.x, 0.6, N.z), box(N.plinth, 0.7, N.plinth, N.x, N.plinthH - 0.7, N.z),
      box(2 * N.r + 0.8, 1.2, 2 * N.r + 0.8, N.x, N.plinthH, N.z),
      new THREE.TorusGeometry(N.r + 0.12, 0.28, 8, 28).rotateX(Math.PI / 2).translate(N.x, N.plinthH + 1.3, N.z),
      new THREE.CylinderGeometry(N.r + 0.9, N.r, 1.4, 28).translate(N.x, N.shaftTop - 0.7, N.z),
      box(N.gallery, 0.8, N.gallery, N.x, N.shaftTop, N.z),
      // the balustrade round the gallery
      ...[-1, 1].flatMap((e) => [box(N.gallery - 0.1, 0.25, 0.25, N.x, N.galleryTop - 0.25, N.z + e * (N.gallery / 2 - 0.13)), box(0.25, 0.25, N.gallery - 0.1, N.x + e * (N.gallery / 2 - 0.13), N.galleryTop - 0.25, N.z)]),
      new THREE.CylinderGeometry(1.75, 1.85, 2.6, 20).translate(N.x, N.shaftTop + 0.8 + 1.3, N.z),
      new THREE.SphereGeometry(1.85, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1).translate(N.x, N.shaftTop + 3.4, N.z),
      new THREE.CylinderGeometry(0.9, 1.1, N.lanternTop - N.shaftTop - 3.9, 14).translate(N.x, (N.lanternTop + N.shaftTop + 3.9) / 2, N.z),
    ];
    for (let k = 0; k < 4; k++) for (let j = 0; j < 9; j++) {
      const a = -N.gallery / 2 + 0.45 + (j * (N.gallery - 0.9)) / 8, e = k < 2 ? (k ? 1 : -1) : 0, f = k >= 2 ? (k === 3 ? 1 : -1) : 0;
      trim.push(new THREE.CylinderGeometry(0.1, 0.14, 1.6, 6).translate(N.x + (e ? e * (N.gallery / 2 - 0.16) : a), N.shaftTop + 0.8 + 0.8, N.z + (f ? f * (N.gallery / 2 - 0.16) : a)));
    }
    solidOf(add(merge(trim.map((g) => boxUV(NI(g), 0.25))), new THREE.MeshStandardMaterial({ color: 0x8a6a40, roughness: 0.45, metalness: 0.7, emissive: night ? 0x6a5030 : 0, emissiveIntensity: night ? 0.6 : 0 }), { shadow: true }), "napoleon");
    // the emperor (painted, larger than life): boots, white breeches, the
    // grey greatcoat over his white waistcoat, his right hand in it, a
    // baguette under his left arm, and the bicorne worn sideways with its
    // tricolour cockade. He faces west (-x): F(u, y, v) = forward u, left v.
    const F = (u, y, v) => [N.x - u * s, N.lanternTop + y * s, N.z + v * s];
    const P = (u, y, v, r) => ({ x: N.x - u * s, y: N.lanternTop + y * s, z: N.z + v * s, r: r * s });
    const fig = [];
    for (const v of [-0.09, 0.09]) {
      fig.push([new THREE.CylinderGeometry(0.075 * s, 0.07 * s, 0.5 * s, 10).translate(...F(0, 0.25, v)), 0x141416]);       // boots
      fig.push([new THREE.CylinderGeometry(0.09 * s, 0.08 * s, 0.38 * s, 10).translate(...F(0, 0.66, v)), 0xece6d8]);      // breeches
    }
    const coat = new THREE.LatheGeometry([[0.27, 0.43], [0.245, 0.58], [0.205, 0.82], [0.19, 1.02], [0.205, 1.24], [0.215, 1.33], [0.15, 1.4], [0.06, 1.43]].map(([r, y]) => new THREE.Vector2(r * s, y * s)), 24);
    coat.scale(0.74, 1, 1).translate(N.x, N.lanternTop, N.z);
    fig.push([coat, 0x5a5e66]);
    fig.push([new THREE.BoxGeometry(0.03 * s, 0.38 * s, 0.17 * s).translate(...F(0.148, 1.13, 0)), 0xf1ece0]);                 // waistcoat
    for (let k = 0; k < 4; k++) fig.push([new THREE.SphereGeometry(0.014 * s, 6, 4).translate(...F(0.168, 0.98 + k * 0.08, -0.06)), 0xd8a640]);
    for (const v of [-0.205, 0.205]) fig.push([new THREE.SphereGeometry(0.07 * s, 10, 6).scale(1, 0.5, 1.1).translate(...F(0, 1.37, v)), 0xd8a640]);   // epaulettes
    fig.push([new THREE.CylinderGeometry(0.05 * s, 0.055 * s, 0.08 * s, 8).translate(...F(0, 1.45, 0)), 0xe2b08c]);
    fig.push([new THREE.SphereGeometry(0.105 * s, 16, 12).translate(...F(0.01, 1.54, 0)), 0xe2b08c]);                          // head
    fig.push([new THREE.SphereGeometry(0.1 * s, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(...F(-0.015, 1.555, 0)), 0x2a2018]);   // hair
    // arms: the right one's hand in the waistcoat, the left holds the loaf to his side
    fig.push([tube3([P(0, 1.34, -0.235, 0.058), P(0.01, 1.2, -0.275, 0.055), P(0.04, 1.07, -0.265, 0.052), P(0.13, 1.1, -0.17, 0.05), P(0.15, 1.14, -0.06, 0.046)], { seg: 10 }), 0x5a5e66]);
    fig.push([tube3([P(0, 1.34, 0.235, 0.058), P(-0.01, 1.2, 0.275, 0.055), P(0.0, 1.07, 0.27, 0.052), P(0.1, 1.02, 0.262, 0.05), P(0.17, 1.0, 0.25, 0.046)], { seg: 10 }), 0x5a5e66]);
    fig.push([new THREE.SphereGeometry(0.045 * s, 8, 6).translate(...F(0.19, 1.0, 0.25)), 0xe2b08c]);
    // the bicorne: a wide crescent across his head
    const hat = new THREE.Shape(); hat.moveTo(-0.26, 0.02); hat.quadraticCurveTo(-0.14, 0.27, 0, 0.23); hat.quadraticCurveTo(0.14, 0.27, 0.26, 0.02); hat.quadraticCurveTo(0, -0.05, -0.26, 0.02);
    const hg = new THREE.ExtrudeGeometry(hat, { depth: 0.13, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2, curveSegments: 14 });
    hg.translate(0, 0, -0.065); hg.rotateY(Math.PI / 2); hg.scale(s, s, s); hg.translate(...F(0, 1.53, 0));
    fig.push([hg, 0x111114]);
    for (const [r, c, d] of [[0.05, 0xde3129, 0], [0.034, 0xf6f3ea, 0.004], [0.018, 0x22409a, 0.008]]) fig.push([new THREE.CylinderGeometry(r * s, r * s, 0.01 * s, 14).rotateZ(Math.PI / 2).translate(...F(0.083 + d, 1.68, 0.11)), c]);
    const cockade = fig.splice(-3);
    // (his gilding glows under the floodlights; the light baked into it from
    // the front and above keeps his shape readable at night, not a flat cut-out)
    const statue = merge(fig.map(([g]) => NI(g))), nrm = statue.attributes.normal, sc = new Float32Array(nrm.count * 3), base = new THREE.Color(0xe6a02a), L = V3n(-0.72, 0.5, 0.42).normalize();
    for (let i = 0; i < nrm.count; i++) { const d = Math.max(0, nrm.getX(i) * L.x + nrm.getY(i) * L.y + nrm.getZ(i) * L.z), q = 0.28 + 0.72 * d * d + 0.12 * Math.max(0, nrm.getY(i)); sc.set([base.r * q, base.g * q, base.b * q], 3 * i); }
    statue.setAttribute("color", new THREE.BufferAttribute(sc, 3));
    solidOf(add(statue, paint(1.1, { roughness: 0.35, metalness: 0.55 }), { shadow: true }), "napoleon");
    solidOf(add(colored(cockade), paint(0.6)), "napoleon");
    solidOf(add(stick(F(-0.28, 1.2, 0.27), F(0.42, 0.95, 0.25), 0.042 * s, [0, 1, 0]), crustMat, { shadow: true }), "napoleon");
    // the crossroads: a paved round place (the road under the column is gone), its lamps
    const place = new THREE.CircleGeometry(31, 48); place.rotateX(-Math.PI / 2); place.translate(N.x, 0.1, N.z);
    const setts2 = tex(64, 64, (gc, w) => { gc.fillStyle = "#8d877b"; gc.fillRect(0, 0, w, w); gc.strokeStyle = "rgba(0,0,0,0.25)"; for (let i = 0; i < w; i += 8) { gc.beginPath(); gc.moveTo(0, i); gc.lineTo(w, i); gc.stroke(); for (let j = (i / 8) % 2 ? 4 : 0; j < w; j += 8) { gc.beginPath(); gc.moveTo(j, i); gc.lineTo(j, i + 8); gc.stroke(); } } });
    setts2.repeat.set(14, 14);
    add(place, new THREE.MeshStandardMaterial({ map: setts2, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, emissive: night ? 0x141210 : 0 }));
    const asph = [];
    const strip = (x0, x1, z0, z1) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, 0.07, (z0 + z1) / 2); asph.push(g); };
    const G = world.grid, A = map.city.grid.avenue, St = map.city.grid.street;
    strip(N.x - 100 + A.width / 2, N.x - 28, N.z - St.width / 2 + 3.5, N.z + St.width / 2 - 3.5);
    strip(N.x + 28, N.x + 100 - A.width / 2, N.z - St.width / 2 + 3.5, N.z + St.width / 2 - 3.5);
    strip(N.x - A.width / 2 + 3.5, N.x + A.width / 2 - 3.5, N.z - St.spacing + St.width / 2, N.z - 28);
    strip(N.x - A.width / 2 + 3.5, N.x + A.width / 2 - 3.5, N.z + 28, N.z + St.spacing - St.width / 2);
    if (G.maxX > N.x) add(merge(asph), new THREE.MeshStandardMaterial({ color: theme.asphalt ?? "#2b2a2c", roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1 }));
    if (night) {
      // floodlights at the plinth's corners, a spotlight on the emperor
      const fl = [];
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) fl.push([N.x + sx * 8, 1.2, N.z + sz * 8]);
      glows(fl, 0xffd9a0, 34, 0.5);
      glows([[N.x - 4, N.lanternTop + 7, N.z], [N.x, N.shaftTop - 8, N.z], [N.x, N.plinthH + 14, N.z]], 0xffe0b0, 30, 0.22);
      const ring = [];
      for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2 + 0.26; ring.push([N.x + Math.cos(a) * 29.5, 5.2, N.z + Math.sin(a) * 29.5]); }
      glows(ring, 0xffc070, 4);
    }
  }

  // ---------------------------------------------------------- the Esplanade's giant breakfast: baguettes on the walls, a bicycle, a café table
  {
    // two baguettes leaning on the buildings across the lawn from each other
    for (const L of LEANERS) solidOf(add(tube3(leanerPath(L, 40), { seg: 22, ref: [-L.side, 0.25, 0] }), crustMat, { shadow: true }), "leaner");
    // (no plane trees under them)
    for (let i = trees.length - 1; i >= 0; i--) if (LEANERS.some((L) => Math.abs(trees[i][0] - (L.wall + L.side * 6)) < 6 && Math.abs(trees[i][2] - L.z) < 6)) trees.splice(i, 1);

    // the bicycle, 9 times life, along x (front east), its wheels in the x-y plane
    const B = BICYCLE, k = B.s, Pb = (u, y, v = 0) => [B.x + u * k, y * k, B.z + v * k];
    const frame = 0x5d9fd0, cream = 0xf0e6cc, dark = 0x18181a, steel = 0xc8ccd0;
    const parts = [];
    for (const u of [-B.base / 2, B.base / 2]) {
      parts.push([new THREE.TorusGeometry(B.wheel * k, 0.024 * k, 8, 40).translate(...Pb(u, B.wheel)), dark]);
      parts.push([new THREE.TorusGeometry((B.wheel - 0.03) * k, 0.01 * k, 5, 36).translate(...Pb(u, B.wheel)), steel]);
      parts.push([new THREE.CylinderGeometry(0.03 * k, 0.03 * k, 0.1 * k, 10).rotateX(Math.PI / 2).translate(...Pb(u, B.wheel)), steel]);
      for (let j = 0; j < 16; j++) { const a = (j / 16) * Math.PI * 2; parts.push([rod(Pb(u, B.wheel, (j % 2 ? 1 : -1) * 0.035), Pb(u + Math.cos(a) * (B.wheel - 0.035), B.wheel + Math.sin(a) * (B.wheel - 0.035)), 0.004 * k, 4), steel]); }
      // the mudguard
      parts.push([new THREE.TorusGeometry((B.wheel + 0.045) * k, 0.02 * k, 4, 20, Math.PI * 0.8).scale(1, 1, 2).rotateZ(u > 0 ? Math.PI * 0.05 : Math.PI * 0.15).translate(...Pb(u, B.wheel)), cream]);
    }
    // a step-through frame
    const ra = [-B.base / 2, B.wheel], bb = [-0.05, 0.28], seat = [-0.2, 0.82], head = [0.42, 0.8], headLo = [0.46, 0.66], fa = [B.base / 2, B.wheel];
    const tubeR = 0.02;
    for (const v of [-0.04, 0.04]) { parts.push([rod(Pb(ra[0], ra[1], v), Pb(bb[0], bb[1], v * 0.5), tubeR * 0.8 * k), frame]); parts.push([rod(Pb(ra[0], ra[1], v), Pb(seat[0], seat[1] - 0.04, v * 0.3), tubeR * 0.8 * k), frame]); parts.push([rod(Pb(fa[0], fa[1], v), Pb(headLo[0], headLo[1], v * 0.4), tubeR * 0.9 * k), frame]); }
    parts.push([rod(Pb(...bb), Pb(...seat), tubeR * k), frame]);
    parts.push([curve([Pb(...headLo), Pb(0.3, 0.5), Pb(0.08, 0.32), Pb(...bb)], tubeR * 1.1 * k, 16, 10), frame]);
    parts.push([curve([Pb(...head), Pb(0.25, 0.62), Pb(0.05, 0.42), Pb(-0.03, 0.31)], tubeR * k, 16, 10), frame]);
    parts.push([rod(Pb(...headLo), Pb(...head), 0.028 * k), frame]);
    // handlebar (swept back), stem, grips; seat post and saddle
    parts.push([rod(Pb(...head), Pb(0.41, 0.98), 0.015 * k), steel]);
    parts.push([curve([Pb(0.25, 0.99, -0.27), Pb(0.36, 1.0, -0.2), Pb(0.41, 0.99, 0), Pb(0.36, 1.0, 0.2), Pb(0.25, 0.99, 0.27)], 0.013 * k, 20, 8), steel]);
    for (const v of [-0.27, 0.27]) parts.push([rod(Pb(0.28, 0.99, v), Pb(0.2, 0.985, v), 0.02 * k), 0x5a3a20]);
    parts.push([rod(Pb(...seat), Pb(-0.235, 0.93), 0.013 * k), steel]);
    parts.push([new THREE.SphereGeometry(0.1 * k, 14, 8).scale(1.35, 0.35, 0.8).translate(...Pb(-0.24, 0.95)), 0x6a3a1c]);
    // cranks and pedals, the kickstand
    parts.push([rod(Pb(bb[0], bb[1], 0.07), Pb(bb[0] + 0.12, bb[1] - 0.12, 0.08), 0.012 * k), steel], [rod(Pb(bb[0], bb[1], -0.07), Pb(bb[0] - 0.12, bb[1] + 0.12, -0.08), 0.012 * k), steel]);
    parts.push([new THREE.BoxGeometry(0.08 * k, 0.02 * k, 0.06 * k).translate(...Pb(bb[0] + 0.12, bb[1] - 0.12, 0.115)), dark], [new THREE.BoxGeometry(0.08 * k, 0.02 * k, 0.06 * k).translate(...Pb(bb[0] - 0.12, bb[1] + 0.12, -0.115)), dark]);
    parts.push([new THREE.CylinderGeometry(0.07 * k, 0.07 * k, 0.03 * k, 18).rotateX(Math.PI / 2).translate(...Pb(bb[0], bb[1], 0.06)), steel]);
    parts.push([rod(Pb(-0.12, 0.27, 0.03), Pb(-0.2, 0.0, 0.13), 0.012 * k), steel]);
    // the front basket's frame (the wicker is textured, below) and a bottle of wine in it
    parts.push([new THREE.CylinderGeometry(0.035 * k, 0.035 * k, 0.24 * k, 10).translate(...Pb(0.5, 0.94, 0.08)), 0x1f3a22], [new THREE.CylinderGeometry(0.012 * k, 0.03 * k, 0.1 * k, 8).translate(...Pb(0.5, 1.1, 0.08)), 0x1f3a22], [new THREE.CylinderGeometry(0.013 * k, 0.013 * k, 0.03 * k, 8).translate(...Pb(0.5, 1.165, 0.08)), 0x8a1a2a]);
    // a beret on the right grip
    parts.push([new THREE.SphereGeometry(0.115 * k, 16, 8).scale(1, 0.32, 1).rotateX(1.1).translate(...Pb(0.25, 0.94, 0.28)), 0x1c1c28]);
    solidOf(add(colored(parts), paint(0.28, { roughness: 0.4, metalness: 0.25 }), { shadow: true }), "bicycle");
    const wicker = tex(64, 64, (g, w) => { g.fillStyle = "#b88a4a"; g.fillRect(0, 0, w, w); g.strokeStyle = "#6a4a20"; g.lineWidth = 3; for (let i = 0; i < w; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, w); g.stroke(); } g.strokeStyle = "#d8aa62"; g.lineWidth = 4; for (let j = 0; j < w; j += 8) { g.beginPath(); for (let i = 0; i <= w; i += 8) g.lineTo(i, j + ((i / 8) % 2 ? 2 : -2)); g.stroke(); } });
    wicker.repeat.set(3, 2);
    const basket = new THREE.BoxGeometry(0.34 * k, 0.24 * k, 0.3 * k).toNonIndexed();
    { const p = basket.attributes.position, keep = []; for (let i = 0; i < p.count; i += 3) { if (!(p.getY(i) > 0.1 && p.getY(i + 1) > 0.1 && p.getY(i + 2) > 0.1)) keep.push(i); } const g2 = new THREE.BufferGeometry(); for (const nm of ["position", "normal", "uv"]) { const a = basket.attributes[nm], n = a.itemSize, arr = new Float32Array(keep.length * 3 * n); keep.forEach((i, j) => { for (let q = 0; q < 3 * n; q++) arr[j * 3 * n + q] = a.array[i * n + q]; }); g2.setAttribute(nm, new THREE.BufferAttribute(arr, n)); } g2.translate(...Pb(0.59, 0.92)); solidOf(add(g2, new THREE.MeshStandardMaterial({ map: wicker, side: THREE.DoubleSide, roughness: 0.9, emissive: night ? 0x6a4a20 : 0, emissiveMap: wicker, emissiveIntensity: night ? 0.45 : 0 })), "bicycle"); }
    // three baguettes standing up out of the basket
    solidOf(add(merge([stick(Pb(0.5, 0.82, -0.06), Pb(0.7, 1.58, -0.09), 0.042 * k, [0, 0.3, 1]), stick(Pb(0.6, 0.82, 0.03), Pb(0.8, 1.5, 0.05), 0.042 * k, [0, 0.3, 1]), stick(Pb(0.64, 0.82, -0.01), Pb(0.66, 1.6, -0.02), 0.04 * k, [0, 0.3, 1])].map(NI)), crustMat, { shadow: true }), "bicycle");

    // the bistro table, 16 times life: marble top, a brass rim, a cast-iron foot
    const T = TABLE, ts = T.s, Pt = (u, y, v = 0) => [T.x + u * ts, y * ts, T.z + v * ts];
    const tparts = [
      [new THREE.CylinderGeometry(0.2 * ts, 0.21 * ts, 0.03 * ts, 32).translate(...Pt(0, 0.015)), 0x1e1e20],
      [new THREE.CylinderGeometry(0.06 * ts, 0.2 * ts, 0.05 * ts, 32).translate(...Pt(0, 0.055)), 0x1e1e20],
      [new THREE.CylinderGeometry(0.022 * ts, 0.03 * ts, (T.height - 0.1) * ts, 14).translate(...Pt(0, T.height / 2 + 0.02)), 0x1e1e20],
      [new THREE.CylinderGeometry(0.1 * ts, 0.03 * ts, 0.04 * ts, 18).translate(...Pt(0, T.height - 0.045)), 0x1e1e20],
      [new THREE.CylinderGeometry(T.top * ts, T.top * ts, 0.022 * ts, 48).translate(...Pt(0, T.height - 0.011)), 0xf2efe8],
      [new THREE.TorusGeometry(T.top * ts, 0.008 * ts, 6, 64).rotateX(Math.PI / 2).translate(...Pt(0, T.height - 0.012)), 0xd8a640],
      // the espresso: saucer, cup, handle, coffee
      [new THREE.CylinderGeometry(0.065 * ts, 0.05 * ts, 0.01 * ts, 28).translate(...Pt(-0.1, T.height + 0.005, -0.08)), 0xfbfaf6],
      [new THREE.CylinderGeometry(0.034 * ts, 0.026 * ts, 0.055 * ts, 24, 1, true).translate(...Pt(-0.1, T.height + 0.0375, -0.08)), 0xfbfaf6],
      [new THREE.CircleGeometry(0.031 * ts, 24).rotateX(-Math.PI / 2).translate(...Pt(-0.1, T.height + 0.058, -0.08)), 0x3a1e0c],
      [new THREE.TorusGeometry(0.015 * ts, 0.004 * ts, 6, 14).translate(...Pt(-0.1 + 0.036, T.height + 0.04, -0.08)), 0xfbfaf6],
      // a plate for the croissant, two sugar cubes, a spoon
      [new THREE.CylinderGeometry(0.095 * ts, 0.075 * ts, 0.01 * ts, 32).translate(...Pt(0.09, T.height + 0.005, 0.07)), 0xfbfaf6],
      [new THREE.BoxGeometry(0.018 * ts, 0.014 * ts, 0.018 * ts).rotateY(0.4).translate(...Pt(-0.18, T.height + 0.007, 0.06)), 0xffffff],
      [new THREE.BoxGeometry(0.018 * ts, 0.014 * ts, 0.018 * ts).rotateY(1.1).translate(...Pt(-0.155, T.height + 0.007, 0.085)), 0xffffff],
      [new THREE.BoxGeometry(0.1 * ts, 0.004 * ts, 0.012 * ts).rotateY(-0.5).translate(...Pt(-0.02, T.height + 0.012, -0.12)), 0xc8ccd0],
    ];
    solidOf(add(colored(tparts), paint(0.32, { roughness: 0.3, metalness: 0.15 }), { shadow: true }), "table");
    // the croissant on its plate (the same crescent as the finish arch, lying down)
    {
      const cp = croissantPath(40).map((q) => ({ ...q }));
      const g = loaf(cp, 0, 0, { seg: 18, flat: 0.9, lobes: 7, lobeAmp: 0.18 });
      g.rotateZ(-Math.PI / 2); g.computeBoundingBox();
      const bbx = g.boundingBox, kk = (0.17 * ts) / (bbx.max.z - bbx.min.z);
      g.scale(kk, kk, kk); g.computeBoundingBox();
      const b2 = g.boundingBox;
      g.translate(T.x + 0.09 * ts - (b2.min.x + b2.max.x) / 2, (T.height + 0.01) * ts - b2.min.y, T.z + 0.07 * ts - (b2.min.z + b2.max.z) / 2);
      solidOf(add(g, croissantMat, { shadow: true }), "table");
    }
    if (night) glows([Pt(0.5, 0.05, 0.5), Pt(-0.5, 0.05, -0.5), Pb(0, 0.1, 1.2), Pb(0, 0.1, -1.2)], 0xffd8a0, 18, 0.35);
  }

  // ---------------------------------------------------------- the Arc de Triomphe: sculpture groups, coffered vault, Fames, modillions
  {
    const A = ARC, k = A.s, hw = A.vaultW / 2, spr = A.vaultH - hw;
    const stoneM = stone(0xf0e6cf, 0.62, 0x9a8058);
    // the two great groups on the east face (Le Départ de 1792 and Le
    // Triomphe de 1810, stylised): a pedestal, standing warriors, and a
    // winged genius above them, sword raised (in the group's solid)
    const grp = [], backs = [];
    for (const g of ARC_GROUPS) {
      const f = g.x - g.w / 2, mir = g.z > A.z ? -1 : 1, Pg = (u, y, v) => [f + u, y, g.z + mir * v];   // u: out from the face, v: along it
      const ped = 5.5 * k;
      backs.push(box(3.4, ped - 0.6, g.d - 0.6, f + 1.7, 0.6, g.z), box(3.6, 0.6, g.d, f + 1.8, 0, g.z), box(3.6, 0.6, g.d, f + 1.8, ped - 0.6, g.z));
      backs.push(box(0.6, g.h - ped - 1.0, g.d - 1.2, f + 0.3, ped, g.z));               // the relief ground behind the figures
      // a standing figure, h tall, its front facing out: legs astride, a
      // cuirass, a cloak behind, a crested helmet, arms to the given hands
      const figure = (u, v, h, { lean = 0, hands = [], helmet = true } = {}) => {
        const at = (du, dy, dv) => Pg(u + du + lean * dy, ped + dy, v + dv);
        for (const sv of [-1, 1]) grp.push(curve([at(0.05 * h, 0.03 * h, sv * 0.12 * h), at(0.06 * h, 0.27 * h, sv * 0.1 * h), at(0, 0.52 * h, sv * 0.07 * h)], 0.065 * h, 8, 8));
        grp.push(new THREE.SphereGeometry(1, 14, 10).scale(0.11 * h, 0.2 * h, 0.17 * h).translate(...at(0, 0.68 * h, 0)));
        grp.push(new THREE.SphereGeometry(1, 12, 8).scale(0.04 * h, 0.3 * h, 0.2 * h).translate(...at(-0.08 * h, 0.55 * h, 0)));
        grp.push(new THREE.SphereGeometry(0.075 * h, 12, 10).translate(...at(0.01 * h, 0.92 * h, 0)));
        if (helmet) { grp.push(new THREE.SphereGeometry(0.083 * h, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(...at(0.005 * h, 0.935 * h, 0))); grp.push(new THREE.SphereGeometry(1, 10, 6).scale(0.11 * h, 0.05 * h, 0.018 * h).translate(...at(-0.01 * h, 1.0 * h, 0))); }
        for (const [hu, hy, hv] of hands) {
          const sh = at(0, 0.82 * h, Math.sign(hv || 1) * 0.16 * h), hd = at(hu * h, hy * h, hv * h), el = [(sh[0] + hd[0]) / 2 + 0.04 * h, (sh[1] + hd[1]) / 2 - 0.06 * h, (sh[2] + hd[2]) / 2 + (hd[2] - g.z) * 0.08];
          grp.push(curve([sh, el, hd], 0.045 * h, 10, 8));
        }
      };
      figure(1.8, -3.3, 10.4, { lean: -0.03, hands: [[0.06, 1.12, -0.13], [0.12, 0.62, 0.1]] });                // raising his sword
      grp.push(rod(Pg(1.8 + 0.6, ped + 11.6, -4.7), Pg(1.9, ped + 15.6, -5.2), 0.16, 6));
      grp.push(new THREE.CylinderGeometry(1.25, 1.25, 0.35, 18).rotateZ(Math.PI / 2).translate(...Pg(3.05, ped + 6.4, -2.2)));   // his shield
      figure(2.0, -0.2, 9.6, { lean: 0.02, hands: [[0.1, 1.05, 0.1], [0.1, 0.95, -0.12]] });                    // a youth, both arms up
      figure(1.7, 2.7, 9.9, { lean: 0.04, hands: [[0.1, 0.72, 0.12], [0.08, 0.55, -0.1]], helmet: false });       // an old soldier
      figure(2.2, 4.7, 5.6, { hands: [[0.1, 0.75, -0.15]], helmet: false });                                       // a child
      // the genius above, flying forward: robe, body, head, two great
      // wings spread along the wall, one arm and sword thrust out
      const gy = 20.6;
      grp.push(new THREE.SphereGeometry(1, 14, 10).scale(0.95, 2.4, 1.1).rotateZ(0.3 * (f > A.x ? -1 : 1)).translate(...Pg(1.8, gy, 0)));
      grp.push(new THREE.SphereGeometry(1, 12, 8).scale(0.6, 1.8, 1.5).translate(...Pg(1.4, gy - 2.0, 0.3)));
      grp.push(new THREE.SphereGeometry(0.64, 12, 10).translate(...Pg(2.35, gy + 2.6, -0.2)));
      for (const sv of [-1, 1]) grp.push(new THREE.SphereGeometry(1, 14, 8).scale(0.3, 3.4, 1.35).rotateX(sv * mir * 0.95).translate(...Pg(1.0, gy + 0.9, sv * 2.6)));
      grp.push(curve([Pg(2.0, gy + 1.8, -0.6), Pg(2.8, gy + 2.4, -1.4), Pg(3.25, gy + 2.9, -2.1)], 0.3, 8, 8));
      grp.push(rod(Pg(3.25, gy + 2.9, -2.1), Pg(3.3, gy + 4.6, -2.6), 0.15, 6));
    }
    solidOf(add(merge(grp.map((g) => boxUV(NI(g), 0.25))), stone(0xfff4dc, 0.6, 0xa08860), { shadow: true }), "arcgroup");
    solidOf(add(merge(backs.map((g) => boxUV(NI(g), 0.25))), stone(0xd8ccb2, 0.32, 0x8a7050), { shadow: true }), "arcgroup", "arc");
    // the Fames in the spandrels over the great vault (both faces): reclining
    // winged figures blowing trumpets, in low relief
    const fames = [];
    for (const ex of [-1, 1]) for (const sv of [-1, 1]) {
      const x = A.x + ex * (A.depth / 2 + 0.08), y = spr + hw * 0.92, z = A.z + sv * hw * 0.78, rot = sv * 0.55;
      const body = new THREE.SphereGeometry(1, 12, 8).scale(0.25, 0.9, 3.4).rotateX(rot).translate(x, y + 0.6, z + sv * 0.6);
      const wing = new THREE.SphereGeometry(1, 10, 8).scale(0.2, 1.8, 2.4).rotateX(rot - sv * 0.6).translate(x, y + 2.4, z + sv * 2.0);
      const trumpet = new THREE.ConeGeometry(0.25, 3.2, 8).rotateX(sv * 1.2).translate(x, y + 1.6, z - sv * 3.2);
      fames.push(body, wing, trumpet);
    }
    // modillions under the main cornice, all the way round
    const ym = 40.2 * k - 0.6;
    for (const ex of [-1, 1]) for (let z = A.z - A.width / 2 + 0.8; z <= A.z + A.width / 2 - 0.8; z += 1.6) fames.push(box(1.4, 0.6, 0.45, A.x + ex * (A.depth / 2 + 0.7), ym, z));
    for (const ez of [-1, 1]) for (let x = A.x - A.depth / 2 + 0.8; x <= A.x + A.depth / 2 - 0.8; x += 1.6) fames.push(box(0.45, 0.6, 1.4, x, ym, A.z + ez * (A.width / 2 + 0.7)));
    add(merge(fames.map((g) => boxUV(NI(g), 0.25))), stoneM);
    // the great vault's coffered ceiling (rosettes in square coffers) and
    // the names of the battles and generals cut in the walls under it
    const coffer = tex(128, 128, (g, w) => {
      g.fillStyle = "#efe3c8"; g.fillRect(0, 0, w, w);
      const grad = g.createLinearGradient(0, 0, w, w); grad.addColorStop(0, "#b8a888"); grad.addColorStop(1, "#d6c8a8");
      g.fillStyle = grad; g.fillRect(14, 14, w - 28, w - 28);
      g.fillStyle = "#e6d8b8"; g.fillRect(26, 26, w - 52, w - 52);
      g.fillStyle = "#c8a870"; for (let a = 0; a < 8; a++) { g.save(); g.translate(64, 64); g.rotate((a * Math.PI) / 4); g.beginPath(); g.ellipse(0, -12, 6, 13, 0, 0, 7); g.fill(); g.restore(); }
      g.fillStyle = "#9a7a48"; g.beginPath(); g.arc(64, 64, 6, 0, 7); g.fill();
    });
    const vault = new THREE.CylinderGeometry(hw - 0.04, hw - 0.04, A.depth - 0.1, 28, 1, true, 0, Math.PI);
    vault.rotateZ(Math.PI / 2); vault.translate(A.x, spr, A.z);
    { const uv = vault.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 7, uv.getY(i) * 7); }
    coffer.wrapS = coffer.wrapT = THREE.RepeatWrapping;
    add(vault, new THREE.MeshStandardMaterial({ color: 0xffffff, map: coffer, side: THREE.BackSide, roughness: 0.9, emissive: night ? 0xa08860 : 0, emissiveMap: coffer, emissiveIntensity: night ? 0.55 : 0 }));
    const names = tex(256, 256, (g, w, h) => {
      g.fillStyle = "#eadfc6"; g.fillRect(0, 0, w, h);
      g.fillStyle = "rgba(90,70,40,0.55)";
      for (let c = 0; c < 4; c++) for (let r = 0; r < 18; r++) { const len = 20 + ((c * 7 + r * 13) % 30); g.fillRect(c * 64 + 32 - len / 2, 40 + r * 11, len, 4); }
      g.fillStyle = "rgba(90,70,40,0.35)"; g.fillRect(0, 0, w, 22); g.fillRect(0, h - 10, w, 10);
      g.strokeStyle = "rgba(90,70,40,0.5)"; g.lineWidth = 3; for (let c = 1; c < 4; c++) { g.beginPath(); g.moveTo(c * 64, 30); g.lineTo(c * 64, h - 16); g.stroke(); }
    });
    const walls = [];
    for (const sv of [-1, 1]) {
      const q = new THREE.PlaneGeometry(A.depth - 0.2, spr - 1.0);
      q.rotateY(sv < 0 ? 0 : Math.PI); q.translate(A.x, 0.9 + (spr - 1.0) / 2, A.z + sv * (hw - 0.04));
      walls.push(q);
    }
    add(merge(walls), new THREE.MeshStandardMaterial({ map: names, roughness: 0.9, emissive: night ? 0x8a7050 : 0, emissiveMap: names, emissiveIntensity: night ? 0.6 : 0 }));
    if (night) glows([[A.x + A.depth / 2 + 7, 2, A.z - 22.4], [A.x + A.depth / 2 + 7, 2, A.z + 22.4], [A.x, spr - 4, A.z]], 0xffd9a0, 26, 0.35);
  }

  // ---------------------------------------------------------- the Pont Alexandre III: candelabra, gilded Pegasus
  {
    const zc = (SEINE.z0 + SEINE.z1) / 2, B3 = BRIDGES.find((b) => b.pylons);
    // bronze candelabra with three lanterns on both bridges' parapets
    const cand = [], globes = [], gl = [];
    for (const b of BRIDGES) for (const sx of [-1, 1]) for (let dz = -BRIDGE.half + 6; dz <= BRIDGE.half - 6; dz += 10) {
      const x = b.x + sx * (b.w / 2 - 0.3), y = bridgeTop(dz) + 1.1, z = zc + dz;
      cand.push(new THREE.LatheGeometry([[0.3, 0], [0.3, 0.5], [0.2, 0.7], [0.14, 1.2], [0.09, 3.2], [0.13, 3.35], [0.08, 3.5], [0.06, 3.9]].map(([r, h]) => new THREE.Vector2(r, h)), 10).translate(x, y, z));
      for (const s of [-1, 1]) cand.push(curve([[x, y + 3.3, z], [x, y + 3.45, z + s * 0.45], [x, y + 3.75, z + s * 0.7]], 0.05, 8, 6));
      for (const [gy, gz, r] of [[4.15, 0, 0.3], [3.95, -0.72, 0.24], [3.95, 0.72, 0.24]]) { globes.push(new THREE.SphereGeometry(r, 12, 10).translate(x, y + gy, z + gz).toNonIndexed()); gl.push([x, y + gy, z + gz]); }
    }
    add(merge(cand.map(NI)), new THREE.MeshStandardMaterial({ color: 0x3a3226, roughness: 0.45, metalness: 0.7, emissive: night ? 0x241a10 : 0 }));
    add(merge(globes), new THREE.MeshStandardMaterial({ color: 0xfff2d0, emissive: 0xffd68a, emissiveIntensity: night ? 1.5 : 0.25, roughness: 0.2 }));
    if (night) glows(gl, 0xffd690, 2.6, 0.9);
    // on each pylon, Fame holding back a rearing winged horse, gilded
    // (inside the pylon's solid: 6 m square, to 22 m)
    const peg = [];
    const wing = new THREE.Shape([[0, 0], [0.4, 0.9], [0.5, 1.9], [0.25, 2.8], [-0.2, 3.1], [-0.4, 2.6], [-0.55, 2.7], [-0.6, 2.1], [-0.8, 2.15], [-0.75, 1.5], [-0.95, 1.45], [-0.75, 0.8], [-0.5, 0.2]].map(([a, b]) => new THREE.Vector2(a, b)));
    for (const sx of [-1, 1]) for (const z0 of [SEINE.z1 + 4, SEINE.z0 - 4]) {
      const x0 = B3.x + sx * 24, y0 = 17.8, f = -sx;                          // the horse rears toward the deck's middle
      const Pp = (u, y, v) => [x0 + f * u, y0 + y, z0 + v];
      peg.push(new THREE.SphereGeometry(1, 14, 10).scale(1.25, 0.62, 0.55).rotateZ(f * 0.5).translate(...Pp(0, 1.45, 0)));         // body, rearing
      peg.push(curve([Pp(0.8, 1.95, 0), Pp(1.15, 2.6, 0), Pp(1.25, 3.15, 0)], 0.32, 8, 8));                                         // neck
      peg.push(new THREE.SphereGeometry(1, 10, 8).scale(0.62, 0.28, 0.26).rotateZ(f * -0.6).translate(...Pp(1.55, 3.0, 0)));       // head
      for (const v of [-0.22, 0.22]) {
        peg.push(curve([Pp(0.7, 1.3, v), Pp(1.3, 1.6, v), Pp(1.45, 1.1, v)], 0.13, 8, 6));                                          // forelegs, raised
        peg.push(curve([Pp(-0.8, 1.0, v), Pp(-1.05, 0.5, v), Pp(-0.95, 0.0, v)], 0.15, 8, 6));                                      // hind legs
      }
      peg.push(curve([Pp(-1.1, 1.4, 0), Pp(-1.7, 1.0, 0), Pp(-1.9, 0.4, 0)], 0.16, 8, 6));                                          // tail
      for (const sv of [-1, 1]) { const w = new THREE.ExtrudeGeometry(wing, { depth: 0.12, bevelEnabled: false }); w.scale(0.8, 0.8, 1); w.rotateY(f > 0 ? 0 : Math.PI); w.rotateX(sv * 0.55); w.translate(...Pp(0.1, 1.75, sv * 0.3)); peg.push(w); }
      // Fame beside it, one arm up holding the bridle
      peg.push(new THREE.LatheGeometry([[0.5, 0], [0.42, 1.2], [0.3, 2.2], [0.36, 2.55], [0.12, 2.75], [0.01, 2.75]].map(([r, h]) => new THREE.Vector2(r, h)), 12).translate(...Pp(-0.2, 0, z0 < zc ? -1.6 : 1.6)));
      peg.push(new THREE.SphereGeometry(0.26, 10, 8).translate(...Pp(-0.2, 2.95, z0 < zc ? -1.6 : 1.6)));
      peg.push(curve([Pp(-0.2, 2.45, z0 < zc ? -1.4 : 1.4), Pp(0.4, 2.9, z0 < zc ? -0.9 : 0.9), Pp(1.0, 2.9, z0 < zc ? -0.25 : 0.25)], 0.11, 8, 6));
    }
    solidOf(add(merge(peg.map(NI)), gold, { shadow: true }), "pylon");
  }

  if (trees.length) instances(clipped, treeMat, trees);
  if (night && lampsLit.length) glows(lampsLit, 0xffd08a, 3.4);
}

PARIS.decorate = decorateParis;
