// ============================================================
// San Francisco: the Cool on a Budget city. A compact San Francisco
// (about 1.2 x 0.9 km) on a September heatwave afternoon, laid out like
// the real one with the distances shrunk and the grid kept: the Golden
// Gate in the north-west, Russian Hill and Fisherman's Wharf on the
// north shore, Telegraph Hill and the Financial District in the east,
// Alamo Square in the south-west.
//
//   x east, z south (north is -z), metres; see src/sim/world.js.
//
//        fog   GOLDEN GATE BRIDGE        ~~~~~~~~ bay ~~~~~~ Alcatraz
//               |  (south tower G7)  ~~~~~~~~~~ G9 ~~~~~~ G10
//    ~~~~~~~~~ Fort Point (G6) ~~~~~~~~~~~~~~~~~~~~~~ bread bowl (G11, quiz)
//      Presidio  <==== G5 ==== Marina Green (G4, quiz)      |  Hyde St
//                Palace of        |                 Russian Hill  Telegraph
//                Fine Arts        | Steiner St      Lombard (G12->G13)  Hill
//                                 |                     \ Columbus Ave
//                                 G3 hoop billboard      Washington Sq (G14)
//                                 G2 AI billboard          \  Transamerica
//                                 G1                       G15 | Montgomery
//          Alamo Square (start) / Painted Ladies               G16 slot
//                                                              hospital (finish)
//
// The relay (src/sim/missions.js ROUTE_SAN_FRANCISCO) engages each
// landmark: past the Painted Ladies and up Steiner under (and through)
// AI billboards hung across the street, along the Marina, under the
// Golden Gate's approach deck over Fort Point and between the south
// tower's legs, across the bay, over a giant steaming sourdough bread
// bowl on Hyde Street Pier, up Hyde Street with the cable cars to the
// top of Lombard Street, down the crooked block, along Columbus Avenue
// straight at the Transamerica Pyramid and down Montgomery Street.
//
// Every solid the drone can hit is in city.landmarks (boxes, some
// raised: y0 > 0 is clear underneath; the pyramid). The drawing code
// (decorate) builds each landmark from the same data, so what you see is
// what you hit. The ground is flat in the engine, so the hills are made
// of solids: every house on a hill is a box from the ground to its roof,
// and every hill street and open patch of hillside is a grid of steps
// that follow the slope (3-4 m cells, top = the highest point of the slope
// under the step, so the drone never sinks into what it sees).
//
// Real dimensions this is built from, and how far the game stretches
// them (the hero pieces are larger than life on purpose: they are what
// you fly through): Golden Gate Bridge towers 227 m above the water, deck
// 67 m up and 27.4 m wide, 250 pairs of suspenders about 15 m apart, the
// south tower near Fort Point, whose steel arch carries the roadway over
// the fort (here: towers 240 m, deck 58-66 m and 30 m wide, the arch over
// the fort, the suspenders 15 m apart); Lombard Street's crooked block:
// eight switchbacks of red brick between Hyde and Leavenworth on a
// natural 27 % grade, one way downhill, the Powell-Hyde cable car stops
// at the top; the Transamerica Pyramid: 260 m with its spire, 48 floors,
// about 53 m square at the base, the east wing (lifts) and west wing
// (stairs, smoke tower) on the upper floors, a redwood grove at its foot
// (kept at real size: it is already the tallest thing you pass); Coit
// Tower 64 m on Telegraph Hill (here 90 m); the Painted Ladies, seven
// Queen Anne houses facing Alamo Square (here half as large again); a
// sourdough bread bowl 44 m across and a fortune cookie 28 m long (both
// rather larger than life).
// ============================================================

import { makeWind, windSpec } from "../sim/wind.js";

// ---------------------------------------------------------------- grid
// N-S streets ("avenues" in world.js) every 110 m, 20 m wide; E-W streets
// every 75 m, 16 m wide (San Francisco blocks are about 125 x 84 m).
export const GRID = { avenue: { spacing: 110, width: 20 }, street: { spacing: 75, width: 16 } };
const AVH = GRID.avenue.width / 2, STH = GRID.street.width / 2;

// named lines (x of N-S streets, z of E-W streets)
export const STREETS = {
  steiner: 0, larkin: 110, hyde: 220, leavenworth: 330, mason: 440, montgomery: 550, sansome: 660, presidioEdge: -220,
  hayes: -75, marina: -450, chestnut: -450, lombard: -375, greenwich: -300, washington: -225,
};
export const SHORE_Z = -470;         // the bay is north of this line
export const EAST_SHORE_X = 700;     // and east of this one (the Embarcadero)

const ss = (t) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Small deterministic PRNG (same as world.js), so the city never changes.
function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- hills
// Russian Hill: crest along Hyde Street around Lombard (24 m), a steep
// face down to Aquatic Park on the shore, a long slope east down the
// crooked block to Leavenworth. Telegraph Hill: a round knob with Coit
// Tower on top (30 m). Zero outside their zones, so they meet the flat
// streets around them.
export const RUSSIAN = { x0: 120, x1: 345, z0: SHORE_Z, z1: -308, top: 24 };
export const TELEGRAPH = { x0: 450, x1: 650, z0: SHORE_Z, z1: -308, top: 26, cx: 590, cz: -405 };

function russianH(x, z) {
  const R = RUSSIAN;
  if (x <= R.x0 || x >= R.x1 || z <= R.z0 || z >= R.z1) return 0;
  // half linear, half smoothstep: the steepest grade stays near 50 % (Filbert and 22nd, the city's steepest blocks, are 31.5 %; this is a game)
  const soft = (t) => 0.5 * clamp(t, 0, 1) + 0.5 * ss(t);
  const px = x < 200 ? soft((x - R.x0) / 80) : x <= 240 ? 1 : Math.pow(clamp((R.x1 - x) / 105, 0, 1), 0.8);
  const pz = z < -390 ? soft((z - R.z0) / 80) : z <= -365 ? 1 : soft((R.z1 - z) / 57);
  return R.top * px * pz;
}
function telegraphH(x, z) {
  const T = TELEGRAPH;
  if (x <= T.x0 || x >= T.x1 || z <= T.z0 || z >= T.z1) return 0;
  const soft = (t) => 0.5 * clamp(t, 0, 1) + 0.5 * ss(t);
  const r = Math.hypot((x - T.cx) / 90, (z - T.cz) / 64);
  const edge = soft(Math.min(x - T.x0, T.x1 - x, z - T.z0, T.z1 - z) / 35);
  return T.top * soft((1 - r) / 0.85) * edge;
}
// Height of the hillside at (x, z) (0 on the flat).
export function hillHeight(x, z) { return russianH(x, z) + telegraphH(x, z); }
// highest / lowest hillside under a rectangle (9 samples)
function hillRange(x, z, w, d) {
  let lo = Infinity, hi = -Infinity;
  for (const fx of [-0.5, 0, 0.5]) for (const fz of [-0.5, 0, 0.5]) { const h = hillHeight(x + fx * w, z + fz * d); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  return [lo, hi];
}

// ---------------------------------------------------------------- landmarks
// The Golden Gate Bridge, a little larger than life (see the header). The deck runs
// north-south along x = BRIDGE.x from the anchorage over Fort Point to the
// south tower and on into the fog.
export const BRIDGE = {
  x: -330, deckY0: 58, deckTop: 66, deckW: 30, zSouth: -300, zNorth: -1300,
  tower: { z: -580, top: 240, legX: 22, legW: 12, legD: 18, upperW: 10, upperD: 13, split: 100, pier: 6,
    struts: [[90, 100], [135, 143], [180, 188], [226, 240]] },
  cableX: 17.5, saddle: 238, low: 69, mainSpan: 1000, anchorZ: -315, anchorY: 72,
  suspenders: 15,
  fort: { z: -486, w: 48, d: 30, h: 16 },
  arch: { z: -485, half: 30, crown: 54, ribX: 13 },
  approachPiers: [-360, -400, -432],
};
// main cable height at z (both sides)
export function cableY(z) {
  const B = BRIDGE, zt = B.tower.z;
  if (z <= zt) { const zm = zt - B.mainSpan / 2; return B.low + (B.saddle - B.low) * ((z - zm) / (B.mainSpan / 2)) ** 2; }
  // side span: from the saddle down to the anchorage, sagging 8 m below the chord
  const t = (z - zt) / (B.anchorZ - zt);
  return B.saddle + (B.anchorY - B.saddle) * t - 32 * t * (1 - t);
}
export function archY(z) { const A = BRIDGE.arch; return A.crown * (1 - ((z - A.z) / A.half) ** 2); }

export const BOWL = { x: 220, z: -545, r: 22, base: 3.2, rim: 22, lidY0: 36, lidH: 44, lidR: 20 };
export const PIER = { x0: 192, x1: 248, z0: -605, z1: SHORE_Z, h: 3.2 };   // Hyde Street Pier
export const SHIP = { x: 256, z0: -560, z1: -488, w: 11, h: 6, masts: [[-542, 36], [-525, 39], [-508, 34]] }; // a tall ship moored at the pier
export const TRANSAMERICA = { x: 595.5, z: -187.5, base: 53, h: 260, roof: 212, wingY0: 110, wingD: 10 };
export const REDWOODS = { x0: 624, x1: 650, z0: -215, z1: -160 };
export const COIT = { x: TELEGRAPH.cx, z: TELEGRAPH.cz, r: 8, h: 90 };
export const LADIES = { z: -83, depth: 16, x0: -82, n: 7, w: 10, eave: 13.5, ridge: 19 };
export const ALAMO = { x0: -100, x1: -10, z0: -67, z1: 67 };
export const WASHINGTON_SQ = { x0: 341, x1: 429, z0: -367, z1: -309 };
export const CHURCH = { x: 412, z: -357, w: 30, d: 18, h: 22, spireH: 52, spires: [[399.5, -350.5], [424.5, -350.5]], spireW: 5 };
export const PALACE = { x0: -210, x1: -120, z0: -442, z1: -383, rot: { x: -150, z: -405, r: 13, h: 34 } };
export const COLONNADE = Array.from({ length: 9 }, (_, i) => { const a = (Math.PI / 180) * (135 + i * 15); return [PALACE.rot.x + Math.cos(a) * 30, PALACE.rot.z + Math.sin(a) * 30]; });
export const ALCATRAZ = { x: 130, z: -1080 };
export const PIER39 = [[395, 415, -560, SHORE_Z]];                           // x0, x1, z0, z1
export const SEA_LION_DOCKS = [[372, -506], [383, -515], [371, -524], [384, -533]];
export const FORTUNE = { x: 476, z: -252, r: 9, tube: 4.2, w: 28, d: 24, h: 13.5 };   // a giant fortune cookie in Chinatown
export const CHINATOWN_PLAZA = { x0: 450, x1: 500, z0: -270, z1: -233 };
export const FERRY = { x: 720, z0: -150, z1: 30, w: 30, h: 16, tower: { z: -60, w: 13, h: 76 } };
export const HOSPITAL = { x: 600, z: -40, size: 40, roof: 20 };      // the finish (drawn by the game)
export const SKY_TOWER = { x: 605, z: 37.5, w: 30, h: 290, crown: 26 };   // the tallest tower: a rounded square (corners inside its box)
export const PRESIDIO_BLUFF = { x0: -430, x1: -236, z0: -295, z1: -150, h: BRIDGE.deckTop };

// AI billboards hung across streets: fly under them, through the hoop,
// through the slot. `along` is the street's direction ("z": a N-S street,
// the board spans x). Text is invented (see BILLBOARD_TEXT in decorate).
export const SPANS = [
  { id: "steiner", x: 0, z: -190, along: "z", half: AVH, y0: 20, h: 36, kind: "under", text: [0, 1] },
  { id: "hoop", x: 0, z: -340, along: "z", half: AVH, kind: "hoop", hole: { half: 7, y0: 7.5, y1: 20.5 }, y0: 4.5, h: 34, text: [2, 3] },
  { id: "marina", x: -100, z: STREETS.marina, along: "x", half: STH, y0: 19, h: 33, kind: "under", text: [4, 5] },
  { id: "montgomery", x: 550, z: -187, along: "z", half: AVH, y0: 24, h: 40, kind: "under", text: [6, 7] },
  { id: "fidi", x: 550, z: -120, along: "z", half: AVH, y0: 24, h: 40, kind: "under", text: [8, 9] },
  { id: "slot", x: 550, z: -60, along: "z", half: AVH, kind: "slot", low: [4, 9], high: [23, 38], text: [10, 11, 12, 13] },
];
const LEG = 0.6;    // gantry legs, 0.6 m square, on the pavement 1.5 m inside the kerb line

// ---------------------------------------------------------------- solids
const L = [];        // every landmark solid
const box = (kind, x, z, w, d, h, extra = {}) => { const b = { kind, x, z, w, d, h, clearance: 0, ...extra }; L.push(b); return b; };

// ground zones (h = 0: nothing to hit, but no city lots and no streets drawn there)
box("sf-bay", 50, -935, 2000, 930, 0);                              // the bay, north of the shore
box("sf-bay", 900, -35, 400, 870, 0);                               // ...and east of the Embarcadero
box("sf-presidio", -625, 15, 790, 970, 0);                          // Presidio woods
box("sf-park", (ALAMO.x0 + ALAMO.x1) / 2, 0, ALAMO.x1 - ALAMO.x0, ALAMO.z1 - ALAMO.z0, 0);
box("sf-square", (WASHINGTON_SQ.x0 + WASHINGTON_SQ.x1) / 2, (WASHINGTON_SQ.z0 + WASHINGTON_SQ.z1) / 2, WASHINGTON_SQ.x1 - WASHINGTON_SQ.x0, WASHINGTON_SQ.z1 - WASHINGTON_SQ.z0, 0);
box("sf-palace-grounds", (PALACE.x0 + PALACE.x1) / 2, (PALACE.z0 + PALACE.z1) / 2, PALACE.x1 - PALACE.x0, PALACE.z1 - PALACE.z0, 0);
box("sf-hillzone", (RUSSIAN.x0 + RUSSIAN.x1) / 2, (RUSSIAN.z0 + RUSSIAN.z1) / 2, RUSSIAN.x1 - RUSSIAN.x0, RUSSIAN.z1 - RUSSIAN.z0, 0);
box("sf-hillzone", (TELEGRAPH.x0 + TELEGRAPH.x1) / 2, (TELEGRAPH.z0 + TELEGRAPH.z1) / 2, TELEGRAPH.x1 - TELEGRAPH.x0, TELEGRAPH.z1 - TELEGRAPH.z0, 0);
box("sf-corner-plaza", 30, -100, 40, 34, 0);
box("sf-chinatown", (CHINATOWN_PLAZA.x0 + CHINATOWN_PLAZA.x1) / 2, (CHINATOWN_PLAZA.z0 + CHINATOWN_PLAZA.z1) / 2, CHINATOWN_PLAZA.x1 - CHINATOWN_PLAZA.x0, CHINATOWN_PLAZA.z1 - CHINATOWN_PLAZA.z0, 0);                       // Steiner & Hayes: a corner plaza (room to turn)
box("sf-redwood-park", (REDWOODS.x0 + REDWOODS.x1) / 2, (REDWOODS.z0 + REDWOODS.z1) / 2, REDWOODS.x1 - REDWOODS.x0, REDWOODS.z1 - REDWOODS.z0, 0);

// --- Golden Gate Bridge
{
  const B = BRIDGE, T = B.tower, X = B.x;
  box("sf-gg-deck", X, (B.zSouth + B.zNorth) / 2, B.deckW, B.zSouth - B.zNorth, B.deckTop, { y0: B.deckY0 });
  for (const s of [-1, 1]) {
    box("sf-gg-leg", X + s * T.legX, T.z, T.legW, T.legD, T.split);
    box("sf-gg-leg", X + s * T.legX, T.z, T.upperW, T.upperD, T.top, { y0: T.split });
  }
  box("sf-gg-pier", X, T.z, 2 * T.legX + T.legW + 12, T.legD + 16, T.pier);
  const inner = 2 * (T.legX - T.legW / 2);
  for (const [a, b] of T.struts) box("sf-gg-strut", X, T.z, inner + 2, 6, b, { y0: a });
  // main cables: 6 m pieces along each catenary, 1.2 m thick
  for (const s of [-1, 1]) for (let z = B.zNorth; z < B.anchorZ - 3; z += 6) {
    const y1 = cableY(z), y2 = cableY(z + 6);
    box("sf-gg-cable", X + s * B.cableX, z + 3, 1.2, 6, Math.max(y1, y2) + 0.6, { y0: Math.min(y1, y2) - 0.6 });
  }
  // suspenders every 15 m from the deck to the cable
  for (const s of [-1, 1]) for (let z = T.z - B.suspenders; z > B.zNorth; z -= B.suspenders) box("sf-gg-hanger", X + s * B.cableX, z, 0.4, 0.4, cableY(z), { y0: B.deckTop });
  for (const s of [-1, 1]) for (let z = T.z + B.suspenders; z < B.anchorZ - 12; z += B.suspenders) box("sf-gg-hanger", X + s * B.cableX, z, 0.4, 0.4, cableY(z), { y0: B.deckTop });
  // the south anchorage (the deck rests on it) and its cable housings
  box("sf-gg-anchorage", X, B.anchorZ, 2 * B.cableX + 14, 40, B.deckY0);
  for (const s of [-1, 1]) box("sf-gg-anchorage", X + s * B.cableX, B.anchorZ - 4, 7, 22, B.anchorY + 2);
  // approach piers (steel bents) between the anchorage and the arch
  for (const z of B.approachPiers) for (const s of [-1, 1]) box("sf-gg-pierleg", X + s * 12, z, 2, 2, B.deckY0);
  // Fort Point (brick fort on the point, under the bridge) and the steel arch over it
  box("sf-fort", X, B.fort.z, B.fort.w, B.fort.d, B.fort.h);
  box("sf-point", X, -494, 76, 50, 1.2);                         // the rocky point it stands on
  const A = B.arch;
  for (const s of [-1, 1]) for (let z = A.z - A.half; z < A.z + A.half - 0.01; z += 3) {
    const y1 = archY(z), y2 = archY(z + 3), top = Math.max(y1, y2) + 0.8, bot = Math.min(y1, y2) - 2.2;
    box("sf-gg-arch", X + s * A.ribX, z + 1.5, 1.8, 3, top, bot > 0.5 ? { y0: bot } : {});
    // spandrel posts from the rib up to the deck, every 6 m
    if (Math.round(z - (A.z - A.half)) % 6 === 0 && y1 > 2 && y1 < B.deckY0 - 2) box("sf-gg-arch", X + s * A.ribX, z, 0.8, 0.8, B.deckY0, { y0: y1 });
  }
  box("sf-gg-arch", X, A.z, 2 * A.ribX, 16, B.deckY0, { y0: A.crown - 4 });   // bracing between the ribs at the crown
  // the Presidio bluff the deck runs onto (wooded, 52 m high)
  const P = PRESIDIO_BLUFF;
  box("sf-bluff", (P.x0 + P.x1) / 2, (P.z0 + P.z1) / 2, P.x1 - P.x0, P.z1 - P.z0, P.h);
}

// --- Painted Ladies and the Victorians around Alamo Square
export const VICTORIANS = [];
{
  const rnd = mulberry32(710);
  const LADY_COLORS = [0x8fb0c4, 0xf0dfae, 0xe2a9a0, 0xb7cfa6, 0xf3c9a4, 0xa9b6d8, 0xe9d8c4];
  const add = (x, z, w, d, face, color, ridge, eave, lady = false) => {
    const v = { x, z, w, d, face, color, ridge, eave, lady, trim: lady ? [0xfaf6ee, 0x7a2e2e, 0x2f4b5e, 0x5b3a64, 0x2e5b3a, 0x8a5a2b, 0x3a3f6b][VICTORIANS.length % 7] : 0xf4f0e6 };
    VICTORIANS.push(v);
    box(lady ? "sf-lady" : "sf-victorian", x, z, w, d, ridge);
  };
  const Ld = LADIES;
  for (let i = 0; i < Ld.n; i++) add(Ld.x0 + Ld.w * (i + 0.5), Ld.z - Ld.depth / 2, Ld.w, Ld.depth, "s", LADY_COLORS[i], Ld.ridge, Ld.eave, true);
  const PALE = [0xe8e0cf, 0xd9cdb5, 0xc9d3d6, 0xe7cfc0, 0xd6dccb, 0xe9dfb8, 0xcbbfd2, 0xd8d0c8, 0xbfcfc6, 0xead6c2];
  const row = (x0, x1, zFront, face, depth = 14) => {
    let x = x0;
    while (x1 - x > 6) {
      const w = Math.min(x1 - x, x1 - x < 14 ? x1 - x : 7.6 + rnd() * 2.4);
      const eave = 9.5 + rnd() * 2.5;
      add(x + w / 2, zFront + (face === "s" ? -depth / 2 : depth / 2), w - 0.15, depth, face, PALE[Math.floor(rnd() * PALE.length)], eave + 3 + rnd() * 1.5, eave);
      x += w;
    }
  };
  // the Ladies' block (Hayes to Fulton): the rest of the south row, and the north row
  row(ALAMO.x0, Ld.x0, Ld.z, "s"); row(Ld.x0 + Ld.n * Ld.w, ALAMO.x1, Ld.z, "s");
  row(ALAMO.x0, ALAMO.x1, -142, "n");
  // the block behind it
  row(ALAMO.x0, ALAMO.x1, -158, "s"); row(ALAMO.x0, ALAMO.x1, -217, "n");
}

// --- hills: houses on the slopes, stepped streets, stepped open ground
export const HILL_HOUSES = [];
export const HILL_STREETS = [];     // { axis, line, a, b, half }: drawn as ramps
const LOTS = [];                    // every hill lot (house + garden), for the open-ground fill
{
  const rnd = mulberry32(1906);
  const COLORS = [0xf1ece0, 0xe8dcc2, 0xd8c9ad, 0xc8d4d9, 0xe7cdb8, 0xd3dcc6, 0xebdca8, 0xc2c7cc, 0xdcbcb3, 0xa9bac6, 0xf2e6d0, 0xb9c9b4];
  const lot = (x0, x1, z0, z1, face, skip) => {
    // cut a row into narrow lots (San Francisco lots are 25 ft, 7.6 m)
    let x = x0;
    while (x1 - x > 5) {
      let w = 7.6 + rnd() * 3.6;
      if (x1 - x - w < 6) w = x1 - x;
      const cx = x + w / 2, cz = (z0 + z1) / 2, d = z1 - z0;
      x += w;
      if (skip && skip(cx, cz, w, d)) continue;
      // the house fills the front 62 % of the lot; behind it a back garden on a terrace
      const hd = d * 0.62, td = d - hd;
      const hz = face === "n" ? z0 + hd / 2 : z1 - hd / 2, tz = face === "n" ? z1 - td / 2 : z0 + td / 2;
      const frontZ = face === "n" ? z0 : z1;
      const front = hillHeight(cx, frontZ);
      const [lo, hi] = hillRange(cx, hz, w, hd);
      const storeys = 3 + (rnd() < 0.45 ? 1 : 0);
      const roof = Math.max(front + storeys * 3.1 + 1.4, hi + 3);
      const garden = hillRange(cx, tz, w, td);
      const hse = { x: cx, z: hz, w: w - 0.2, d: hd, face, base: Math.min(lo, garden[0]), front, roof, color: COLORS[Math.floor(rnd() * COLORS.length)], bays: rnd() < 0.8, seed: Math.floor(rnd() * 1e6),
        garden: { z: tz, d: td, top: garden[1] + 0.3 } };
      HILL_HOUSES.push(hse);
      box("sf-house", cx, hz, hse.w, hd, roof);
      if (hse.garden.top > 0.4) box("sf-garden", cx, tz, w, td, hse.garden.top);
      LOTS.push([cx, cz, w, d]);
    }
  };
  const block = (x0, x1, z0, z1, { lombardWide = false, skip } = {}) => {
    const zm = (z0 + z1) / 2 + (rnd() - 0.5) * 4;
    // the crooked block's right of way is 20 m: lots facing Lombard start 2 m back
    const n0 = lombardWide && Math.abs(z0 - (STREETS.lombard + STH)) < 0.1 ? z0 + 2 : z0;
    const s1 = lombardWide && Math.abs(z1 - (STREETS.lombard - STH)) < 0.1 ? z1 - 2 : z1;
    lot(x0, x1, n0, zm, "n", skip); lot(x0, x1, zm, s1, "s", skip);
  };
  // Russian Hill
  for (const [x0, x1, wide] of [[RUSSIAN.x0, STREETS.hyde - AVH, false], [STREETS.hyde + AVH, STREETS.leavenworth - AVH, true]])
    for (const [z0, z1] of [[STREETS.chestnut + STH, STREETS.lombard - STH], [STREETS.lombard + STH, RUSSIAN.z1]]) block(x0, x1, z0, z1, { lombardWide: wide });
  // Telegraph Hill (Pioneer Park, a lawn around Coit Tower, is left open)
  const rectDist = (x, z, w, d, px, pz) => Math.hypot(Math.max(Math.abs(x - px) - w / 2, 0), Math.max(Math.abs(z - pz) - d / 2, 0));
  // Pioneer Park round Coit Tower, and room for Washington Square's quiz rings
  const open = (x, z, w, d) => rectDist(x, z, w, d, COIT.x, COIT.z) < 24 || rectDist(x, z, w, d, STREETS.mason, STREETS.greenwich) < 26;
  for (const [x0, x1] of [[TELEGRAPH.x0, STREETS.montgomery - AVH], [STREETS.montgomery + AVH, TELEGRAPH.x1]])
    for (const [z0, z1] of [[STREETS.chestnut + STH, STREETS.lombard - STH], [STREETS.lombard + STH, TELEGRAPH.z1]]) block(x0, x1, z0, z1, { skip: open });

  // hill streets: the parts of the grid inside a hill zone, as 4 m steps
  const steps = [];
  const street = (axis, line, a, b, half) => {
    HILL_STREETS.push({ axis, line, a, b, half });
    // 3 m x 3 m cells (the street's width split too: a street across a slope tilts sideways)
    const nAcross = Math.ceil((2 * half) / 3), cw = (2 * half) / nAcross;
    for (let s = a; s < b - 0.01; s += 3) {
      const e = Math.min(b, s + 3), m = (s + e) / 2;
      steps.push(axis === "z" ? [line, m, 2 * half, e - s] : [m, line, e - s, 2 * half]);
      for (let k = 0; k < nAcross; k++) {
        const o = -half + (k + 0.5) * cw;
        const [x, z, w, d] = axis === "z" ? [line + o, m, cw, e - s] : [m, line + o, e - s, cw];
        const top = hillRange(x, z, w, d)[1];
        if (top > 0.3) box("sf-step", x, z, w, d, top);
      }
    }
  };
  for (const x of [STREETS.hyde, STREETS.leavenworth]) street("z", x, RUSSIAN.z0, RUSSIAN.z1, AVH);
  street("x", STREETS.chestnut, RUSSIAN.x0, RUSSIAN.x1, STH);
  street("x", STREETS.lombard, RUSSIAN.x0, STREETS.hyde + AVH, STH);
  street("x", STREETS.lombard, STREETS.hyde + AVH, STREETS.leavenworth - AVH, STH + 2);   // the crooked block
  street("x", STREETS.lombard, STREETS.leavenworth - AVH, RUSSIAN.x1, STH);
  street("z", STREETS.montgomery, TELEGRAPH.z0, TELEGRAPH.z1, AVH);
  street("x", STREETS.chestnut, TELEGRAPH.x0, TELEGRAPH.x1, STH);
  street("x", STREETS.lombard, TELEGRAPH.x0, TELEGRAPH.x1, STH);

  // open hillside (Pioneer Park, the shore strips, slivers): 4 m cells
  const covered = (x, z) => LOTS.some(([lx, lz, w, d]) => Math.abs(x - lx) <= w / 2 + 0.01 && Math.abs(z - lz) <= d / 2 + 0.01)
    || steps.some(([sx, sz, w, d]) => Math.abs(x - sx) <= w / 2 + 0.01 && Math.abs(z - sz) <= d / 2 + 0.01);
  for (const Z of [RUSSIAN, TELEGRAPH]) for (let x = Z.x0; x < Z.x1 - 0.01; x += 4) for (let z = Z.z0; z < Z.z1 - 0.01; z += 4) {
    const w = Math.min(4, Z.x1 - x), d = Math.min(4, Z.z1 - z), cx = x + w / 2, cz = z + d / 2;
    if ([[0, 0], [-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]].every(([ox, oz]) => covered(cx + ox * 0.98, cz + oz * 0.98))) continue;
    const top = hillRange(cx, cz, w, d)[1];
    if (top > 0.3) box("sf-ground", cx, cz, w, d, top);
  }
}

// --- Coit Tower on Telegraph Hill
box("sf-coit", COIT.x, COIT.z, 2 * COIT.r, 2 * COIT.r, hillHeight(COIT.x, COIT.z) + COIT.h);

// --- Hyde Street Pier, the tall ship, and the giant bread bowl
for (const [x0, x1, z0, z1] of PIER39) box("sf-pier", (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, 2.6);
for (const [x, z] of SEA_LION_DOCKS) box("sf-dock", x, z, 9, 5, 0.7);
box("sf-fortune-cookie", FORTUNE.x, FORTUNE.z, FORTUNE.w, FORTUNE.d, FORTUNE.h);
box("sf-pier", (PIER.x0 + PIER.x1) / 2, (PIER.z0 + PIER.z1) / 2, PIER.x1 - PIER.x0, PIER.z1 - PIER.z0, PIER.h);
box("sf-ship", SHIP.x, (SHIP.z0 + SHIP.z1) / 2, SHIP.w, SHIP.z1 - SHIP.z0, SHIP.h);
for (const [z, h] of SHIP.masts) box("sf-mast", SHIP.x, z, 1, 1, h);
{
  // a round bowl and lid, each as three overlapping boxes (an octagon)
  const B = BOWL, k = 0.414;   // tan 22.5 deg
  for (const [w, d] of [[2 * B.r, 2 * B.r * k], [2 * B.r * k, 2 * B.r], [2 * B.r * 0.72, 2 * B.r * 0.72]]) box("sf-bowl", B.x, B.z, w, d, B.rim);
  for (const [w, d] of [[2 * B.lidR, 2 * B.lidR * k], [2 * B.lidR * k, 2 * B.lidR], [2 * B.lidR * 0.72, 2 * B.lidR * 0.72]]) box("sf-bowl-lid", B.x, B.z, w, d, B.lidH, { y0: B.lidY0 });
}

// --- Transamerica Pyramid, its wings and the redwood grove
{
  const T = TRANSAMERICA;
  box("sf-transamerica", T.x, T.z, T.base, T.base, T.h, { shape: "pyramid" });
  const half = (T.base / 2) * (1 - T.wingY0 / T.h);       // the face's half width where the wings start
  for (const s of [-1, 1]) box("sf-ta-wing", T.x + s * (half - 4.3), T.z, 8.6, T.wingD, T.roof + 3, { y0: T.wingY0 });
  const rnd = mulberry32(1972);
  for (let i = 0; i < 9; i++) {
    const x = REDWOODS.x0 + 4 + (i % 3) * 8.5 + rnd() * 1.5, z = REDWOODS.z0 + 9 + Math.floor(i / 3) * 17 + rnd() * 4;
    box("sf-redwood", x, z, 5, 5, 24 + rnd() * 8);
  }
}

// --- Washington Square's church (two spires), the Palace of Fine Arts
{
  const C = CHURCH;
  box("sf-church", C.x, C.z, C.w, C.d, C.h);
  for (const [x, z] of C.spires) box("sf-spire", x, z, C.spireW, C.spireW, C.spireH);
  const R = PALACE.rot, k = 0.414;
  for (const [w, d] of [[2 * R.r, 2 * R.r * k], [2 * R.r * k, 2 * R.r], [2 * R.r * 0.72, 2 * R.r * 0.72]]) box("sf-rotunda", R.x, R.z, w, d, R.h);
  // the colonnade: an arc of column groups west of the rotunda, round the lagoon
  for (const [x, z] of COLONNADE) box("sf-colonnade", x, z, 4, 4, 15);
}

// --- the tallest tower, the Ferry Building, Alcatraz
{
  const S = SKY_TOWER;
  box("sf-skytower", S.x, S.z, S.w, S.w, S.h);
  const F = FERRY;
  box("sf-ferry", F.x, (F.z0 + F.z1) / 2, F.w, F.z1 - F.z0, F.h);
  box("sf-ferry-tower", F.x, F.tower.z, F.tower.w, F.tower.w, F.tower.h);
  const A = ALCATRAZ;
  box("sf-alcatraz", A.x, A.z, 160, 56, 10);
  box("sf-alcatraz", A.x + 8, A.z - 2, 110, 36, 17);
  box("sf-alcatraz-cellhouse", A.x + 12, A.z - 2, 76, 20, 29);
  box("sf-alcatraz-light", A.x - 30, A.z - 4, 4, 4, 52);
  box("sf-alcatraz-tower", A.x - 58, A.z + 8, 7, 7, 34);
}

// --- AI billboards across the streets (gantries: two legs and the board)
for (const S of SPANS) {
  const across = S.along === "z" ? "x" : "z";
  const legOff = S.half - 1.5;
  const top = S.kind === "slot" ? S.high[1] : S.h;
  const at = (o, w, y0, h) => {
    const [x, z, bw, bd] = across === "x" ? [S.x + o, S.z, w, 0.8] : [S.x, S.z + o, 0.8, w];
    return box("sf-billboard", x, z, bw, bd, h, y0 > 0 ? { y0, span: S.id } : { span: S.id });
  };
  for (const s of [-1, 1]) {
    const [x, z] = across === "x" ? [S.x + s * legOff, S.z] : [S.x, S.z + s * legOff];
    box("sf-billboard-leg", x, z, LEG, LEG, top + 0.5, { span: S.id });
  }
  const W = 2 * S.half;
  if (S.kind === "under") at(0, W, S.y0, S.h);
  else if (S.kind === "slot") { at(0, W, S.low[0], S.low[1]); at(0, W, S.high[0], S.high[1]); }
  else {
    const H = S.hole, side = S.half - H.half;
    at(0, W, H.y1, S.h); at(0, W, S.y0, H.y0);
    for (const s of [-1, 1]) at(s * (H.half + side / 2), side, H.y0, H.y1);
  }
}

// ---------------------------------------------------------------- FiDi
// The Financial District's towers, on the blocks either side of
// Montgomery Street (drawn by the city renderer: kind "block").
{
  const rnd = mulberry32(1849);
  const skip = (x, z, w, d) => {
    const o = (a) => Math.abs(x - a.x) < (w + a.w) / 2 && Math.abs(z - a.z) < (d + a.d) / 2;
    return o({ x: HOSPITAL.x, z: HOSPITAL.z, w: 2 * (HOSPITAL.x + HOSPITAL.size / 2 + 7 - STREETS.montgomery - AVH), d: HOSPITAL.size + 14 })   // the hospital (finish) and its yard on Montgomery
      || o({ x: SKY_TOWER.x, z: SKY_TOWER.z, w: 90, d: 59 })      // the tall tower's plaza
      || o({ x: 605, z: -187.5, w: 90, d: 59 });                  // the Pyramid's block
  };
  const X = [[STREETS.mason + AVH, STREETS.montgomery - AVH], [STREETS.montgomery + AVH, STREETS.sansome - AVH]];
  const Z = [[-217, -158], [-142, -83], [-67, -8], [8, 67]];
  for (const [x0, x1] of X) for (const [z0, z1] of Z) {
    const zm = (z0 + z1) / 2 + (rnd() - 0.5) * 6;
    for (const [a, b] of [[z0, zm], [zm, z1]]) {
      let x = x0;
      while (x1 - x > 10) {
        let w = 20 + rnd() * 16;
        if (x1 - x - w < 14) w = x1 - x;
        const cx = x + w / 2, cz = (a + b) / 2;
        x += w;
        if (skip(cx, cz, w - 0.5, b - a)) continue;
        const near = Math.abs(cx - STREETS.montgomery) < 70;
        const r = rnd();
        const h = r < 0.12 ? 128 + rnd() * 40 : (near ? 46 : 34) + rnd() * 60;
        box("block", cx, cz, w - 0.5, b - a - 0.5, h);
      }
    }
  }
}

export const LANDMARKS = L;

// ---------------------------------------------------------------- the map
export const SAN_FRANCISCO = {
  id: "san-francisco",
  name: "San Francisco",
  blurb: "Painted Ladies, AI billboards, Lombard's switchbacks, cable cars and the Golden Gate, on the hottest day of the year.",
  city: {
    seed: 1776, margin: 120, startClear: 24,
    grid: GRID,
    lots: { frontage: [9, 16], split: 36 },
    // apartment houses along the route (6-9 storeys), Victorians behind
    near: [20, 30], far: [10, 17], nearDist: 30,
    tower: { chance: 0 },
    parkChance: 0.02,
    landmarks: L,
  },
  theme: {
    skyTop: 0x4f8fd0, skyLow: 0xe6e4d8, sun: 0xfff0d2, sunIntensity: 2.6, sunDir: [0.5, 0.62, 0.6],
    hemiSky: 0xe2ecf5, hemiGround: 0x6f6658, hemiIntensity: 1.05, exposure: 1.06,
    ground: "#a29d92", road: "#55585c", roadLine: "#e8e2cf",
    // pastel stucco and painted wood, a little brick
    buildings: [0xf1ece0, 0xe8dcc2, 0xd8c9ad, 0xc8d4d9, 0xe7cdb8, 0xd3dcc6, 0xebdca8, 0xc2c7cc, 0xdcbcb3, 0xa9bac6, 0xb87a5e],
    windowColor: "#4d6170", litWindows: false, night: false, fogFar: 1800,
    asphalt: "#3d4044", centerLine: "#e9c955",
  },
  env: { parkColor: 0x6f9152, plazaColor: 0xc4bfb3, clouds: 6, glassMinH: 80, waterTanks: 0.04, punched: 0.75, maxCars: 200 },
  // The afternoon sea breeze (src/sim/wind.js, flight.js F8): from the
  // west-north-west (San Francisco's prevailing summer wind, about 290
  // deg at SFO), 5 m/s (11 mph) at 10 m, with gusts of +-30 %, funnelled
  // to 1.35x through the Golden Gate strait; the street walls shelter
  // streets that run across it.
  wind: {
    from: 285, speed: 5, alpha: 0.2, gust: 0.3, veer: 10, seed: 1937, shelter: 0.5,
    zones: [{ x0: -900, x1: -200, z0: -1500, z1: SHORE_Z, k: 1.35, edge: 60 }],
  },
  decorate: (ctx) => decorate(ctx),
};
export default SAN_FRANCISCO;

// ============================================================ drawing
// Everything below is look only; the solids above are what you hit.
// Repeated parts are merged per material (one draw call each) or
// instanced; textures are drawn on canvases at load.

// Invented AI billboard copy (no real company, product or slogan).
export const BILLBOARD_TEXT = [
  ["YOUR AGENT", "CALLED. IT WANTS", "A RAISE."],
  ["WE PUT AI", "IN YOUR AI."],
  ["AGENTS THAT", "JUMP THROUGH", "HOOPS"],
  ["FLY THROUGH.", "WE'LL AUTOCOMPLETE", "THE REST."],
  ["CONTEXT WINDOW", "WIDER THAN", "THIS BILLBOARD"],
  ["FOG-NATIVE", "INFERENCE"],
  ["SERIES AI", "NOW OPEN"],
  ["TOKENS: NOW", "CHEAPER THAN", "PARKING"],
  ["TRAINED ON", "100% SOURDOUGH"],
  ["OUR AGENT BOOKED", "A MEETING WITH", "YOUR AGENT"],
  ["AGI SOON*", "*TERMS APPLY"],
  ["PROMPT ENGINEER", "WANTED. HUMANS", "ALSO WELCOME"],
  ["YOUR SPREADSHEET", "HAS FEELINGS", "NOW"],
  ["IS YOUR DRONE", "THINKING?", "OURS IS."],
  ["HALLUCINATE", "RESPONSIBLY"],
  ["AUTOCOMPLETE", "YOUR WHOLE DAY"],
];
// board styles: background, text, accent (the little "spark" mark)
const BOARD_STYLES = [
  ["#0d0f14", "#f4f4f0", "#ff7a3d"], ["#f6f3ec", "#111318", "#5b5bf0"], ["#5b3df5", "#ffffff", "#ffd84d"],
  ["#111a2e", "#a6f4ff", "#ff5fa2"], ["#ff6b3d", "#1a1012", "#ffffff"], ["#e9f7ef", "#0e3b2c", "#18b06a"],
  ["#14141a", "#ffe66b", "#ffffff"], ["#ffffff", "#e8332e", "#111111"],
];

function canvasTex(THREE, w, h, draw, repeat = false) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Concatenate non-indexed geometries that share the same attributes.
function merge(THREE, list) {
  const geos = list.filter(Boolean).map((g) => (g.index ? g.toNonIndexed() : g));
  if (!geos.length) return null;
  const names = Object.keys(geos[0].attributes).filter((n) => geos.every((g) => g.attributes[n]));
  const out = new THREE.BufferGeometry();
  for (const n of names) {
    const size = geos[0].attributes[n].itemSize;
    const total = geos.reduce((s, g) => s + g.attributes[n].count * size, 0);
    const arr = new Float32Array(total);
    let o = 0;
    for (const g of geos) { arr.set(g.attributes[n].array, o); o += g.attributes[n].array.length; }
    out.setAttribute(n, new THREE.BufferAttribute(arr, size));
  }
  return out;
}
function tint(THREE, g, color) {
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[3 * i] = c.r; a[3 * i + 1] = c.g; a[3 * i + 2] = c.b; }
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return g;
}
// A box from y0 to y0 + h, its side UVs in tiles of tw x th metres
// (u0 shifts the pattern), its top and bottom sampling the texture's
// plain corner (0.01, 0.99).
function tiledBox(THREE, x, y0, z, w, h, d, tw = 1e9, th = 1e9, u0 = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv, nrm = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i));
    if (ny > 0.5) { uv.setXY(i, 0.01, 0.99); continue; }
    uv.setXY(i, u0 + (uv.getX(i) * (nx > 0.5 ? d : w)) / tw, (uv.getY(i) * h) / th);
  }
  return g.translate(x, y0 + h / 2, z);
}
const boxG = (THREE, x, y0, z, w, h, d) => new THREE.BoxGeometry(w, h, d).translate(x, y0 + h / 2, z);
function waterNormals(THREE) {
  const N = 128;
  const t = canvasTex(THREE, N, N, (g) => {
    const img = g.createImageData(N, N);
    const waves = [[3, 1, 0.9], [1, 4, 0.7], [5, -2, 0.5], [-2, 6, 0.4], [7, 3, 0.25], [-6, 5, 0.2], [11, -7, 0.12], [-9, 13, 0.1], [17, 4, 0.06]];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let dx = 0, dy = 0;
      for (const [kx, ky, a] of waves) { const ph = (2 * Math.PI * (kx * x + ky * y)) / N; dx += a * kx * Math.cos(ph); dy += a * ky * Math.cos(ph); }
      const nx = -dx * 0.05, ny = -dy * 0.05, L = Math.hypot(nx, ny, 1), i = (y * N + x) * 4;
      img.data[i] = (nx / L * 0.5 + 0.5) * 255; img.data[i + 1] = (ny / L * 0.5 + 0.5) * 255; img.data[i + 2] = (1 / L * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, true);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
function cloudTex(THREE, seed = 5) {
  return canvasTex(THREE, 256, 256, (g, w, h) => {
    let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 26; i++) {
      const x = w * (0.2 + 0.6 * rnd()), y = h * (0.3 + 0.4 * rnd()), r = h * (0.16 + 0.2 * rnd());
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, "rgba(255,255,255,0.5)"); grd.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
    }
  });
}

function decorate({ THREE, root, world, map, rand, night, updaters, quality }) {
  const low = quality === "low";
  THREE_MESH = THREE.Mesh;
  const ctx = { THREE, root, world, map, rand, night, updaters, low, wind: makeWind(windSpec(null, map), world) };
  drawWater(ctx);
  drawBridge(ctx);
  drawFog(ctx);
  drawWindSigns(ctx);
  drawVictorians(ctx);
  drawHills(ctx);
  drawCableCars(ctx);
  drawBillboards(ctx);
  drawWharf(ctx);
  drawDowntown(ctx);
  drawParks(ctx);
}

const mat = (THREE, o) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o });
const add = (root, geo, material, { cast = true, receive = true } = {}) => {
  if (!geo) return null;
  const m = new THREE_MESH(geo, material);
  m.castShadow = cast; m.receiveShadow = receive;
  root.add(m);
  return m;
};
let THREE_MESH = null;

// ------------------------------------------------------------ the bay
function drawWater({ THREE, root, updaters }) {
  const nTex = waterNormals(THREE);
  nTex.repeat.set(33, 19); nTex.rotation = 0.37;
  const water = mat(THREE, { color: 0x2b5c6e, roughness: 0.16, metalness: 0.25, normalMap: nTex, normalScale: new THREE.Vector2(0.32, 0.32), polygonOffset: true, polygonOffsetFactor: -2 });
  const north = new THREE.PlaneGeometry(4200, 2400).rotateX(-Math.PI / 2).translate(0, 0.12, SHORE_Z - 1200);
  const east = new THREE.PlaneGeometry(1600, 1800).rotateX(-Math.PI / 2).translate(EAST_SHORE_X + 800, 0.12, SHORE_Z + 900);
  const w = new THREE.Mesh(merge(THREE, [north, east]), water);
  w.receiveShadow = true;
  root.add(w);
  updaters.push((dt) => { nTex.offset.x += dt * 0.006; nTex.offset.y -= dt * 0.004; });
  // the seawall along the shore, Marina Green and Crissy Field, the Aquatic Park beach
  const wall = mat(THREE, { color: 0xb9b2a4 });
  const segs = [[-236, 196], [244, EAST_SHORE_X]];
  add(root, merge(THREE, segs.map(([a, b]) => boxG(THREE, (a + b) / 2, 0, SHORE_Z + 0.6, b - a, 1.1, 1.2)).concat([boxG(THREE, EAST_SHORE_X - 0.6, 0, 0, 1.2, 1.1, 2 * (0 - SHORE_Z) + 200)])), wall);
  const grass = mat(THREE, { color: 0x7aa05a, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1.5 });
  const sand = mat(THREE, { color: 0xd9c9a3, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1.5 });
  const flat = (x0, x1, z0, z1, y = 0.1) => new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  add(root, merge(THREE, [flat(-210, 110, SHORE_Z, STREETS.marina - STH)]), grass, { cast: false });
  add(root, merge(THREE, [flat(-300, -236, SHORE_Z, STREETS.marina - STH), flat(RUSSIAN.x0, 196, SHORE_Z, SHORE_Z + 9, 0.14)]), sand, { cast: false });
}

// ------------------------------------------------------------ Golden Gate Bridge
function drawBridge({ THREE, root, updaters, night, rand }) {
  const B = BRIDGE, T = B.tower, X = B.x;
  // International Orange, #C0362C
  const orange = mat(THREE, { color: 0xc0362c, roughness: 0.6, metalness: 0.15 });
  const concrete = mat(THREE, { color: 0xb8b2a6, roughness: 0.95 });
  // tower legs: stepped setbacks with recessed vertical panels (art deco)
  const fluted = canvasTex(THREE, 64, 256, (g, w, h) => {
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(0,0,0,0.22)"; for (const x of [10, 28, 46]) g.fillRect(x, 0, 6, h);
    g.fillStyle = "rgba(255,255,255,0.0)";
  }, true);
  const legMat = mat(THREE, { color: 0xc0362c, map: fluted, roughness: 0.6, metalness: 0.15 });
  const legs = [];
  for (const s of [-1, 1]) {
    const lx = X + s * T.legX;
    // lower shaft (solid 10 x 14 to 80 m), upper shaft (8 x 10 to the top), drawn with two setbacks each
    legs.push(tiledBox(THREE, lx, T.pier, T.z, T.legW, T.split - T.pier, T.legD, 10, 40));
    legs.push(tiledBox(THREE, lx, T.split, T.z, T.upperW, T.top - T.split - 4, T.upperD, 8, 40));
    legs.push(tiledBox(THREE, lx, T.top - 4, T.z, T.upperW - 1, 4, T.upperD - 1.4, 8, 40));
    // cable saddle housing on top
    legs.push(boxG(THREE, X + s * B.cableX, T.top, T.z, 3, 2.2, 7));
  }
  add(root, merge(THREE, legs), legMat);
  // portal struts above the deck, each with a recessed panel band
  const strutGeo = [];
  const inner = 2 * (T.legX - T.legW / 2);
  for (const [a, b] of T.struts) {
    strutGeo.push(boxG(THREE, X, a, T.z, inner + 2, b - a, 6));
    strutGeo.push(boxG(THREE, X, a + (b - a) * 0.3, T.z, inner - 4, (b - a) * 0.4, 6.6));
  }
  add(root, merge(THREE, strutGeo), orange);
  // pier and fender in the water
  add(root, merge(THREE, [boxG(THREE, X, 0, T.z, 2 * T.legX + T.legW + 12, T.pier, T.legD + 16), boxG(THREE, X, 0, T.z, 2 * T.legX + T.legW + 18, 2.2, T.legD + 22)]), concrete);
  // the deck: stiffening truss (orange, open web) and the roadway on top
  const truss = canvasTex(THREE, 256, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = "#ffffff"; g.lineWidth = 7;
    g.strokeRect(3, 3, w - 6, h - 6);
    g.beginPath();
    for (let x = 0; x < w; x += 64) { g.moveTo(x, h - 4); g.lineTo(x + 32, 4); g.lineTo(x + 64, h - 4); }
    g.stroke();
  }, true);
  const L = B.zSouth - B.zNorth, zc = (B.zSouth + B.zNorth) / 2;
  const trussMat = new THREE.MeshStandardMaterial({ color: 0xc0362c, map: truss, alphaTest: 0.4, transparent: false, side: THREE.DoubleSide, roughness: 0.6 });
  truss.repeat.set(L / 15, 1);
  const sides = [];
  for (const s of [-1, 1]) sides.push(new THREE.PlaneGeometry(L, B.deckTop - B.deckY0 - 1).rotateY(Math.PI / 2).translate(X + s * (B.deckW / 2 - 0.2), B.deckY0 + (B.deckTop - B.deckY0 - 1) / 2, zc));
  add(root, merge(THREE, sides), trussMat, { cast: true });
  // underside (dark steel grid) and the road deck slab
  add(root, merge(THREE, [boxG(THREE, X, B.deckY0, zc, B.deckW - 1, 0.6, L)]), mat(THREE, { color: 0x7a2a22, roughness: 0.8 }));
  const road = canvasTex(THREE, 256, 64, (g, w, h) => {
    g.fillStyle = "#4a4c50"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#c9c4b8"; g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6);       // sidewalks
    g.fillStyle = "#e8e4d6"; for (const y of [17, 27, 37, 47]) for (let x = 0; x < w; x += 32) g.fillRect(x, y, 16, 1.5);
    g.fillStyle = "#e2c043"; g.fillRect(0, 31, w, 2);
  }, true);
  road.repeat.set(L / 30, 1);
  const roadGeo = new THREE.PlaneGeometry(L, B.deckW - 1).rotateX(-Math.PI / 2).rotateY(Math.PI / 2).translate(X, B.deckTop - 0.98, zc);
  add(root, roadGeo, mat(THREE, { map: road, roughness: 0.9 }), { cast: false });
  add(root, merge(THREE, [boxG(THREE, X, B.deckTop - 1.0, zc, B.deckW, 0.4, L)]), mat(THREE, { color: 0x5a5c60 }), { cast: false });
  // railings
  add(root, merge(THREE, [-1, 1].map((s) => boxG(THREE, X + s * (B.deckW / 2 - 0.3), B.deckTop - 0.6, zc, 0.25, 1.3, L))), orange, { cast: false });
  // main cables (tubes along the catenaries) and suspenders
  const cables = [], hangers = [];
  for (const s of [-1, 1]) {
    const pts = [];
    for (let z = B.zNorth; z <= B.anchorZ; z += 8) pts.push(new THREE.Vector3(X + s * B.cableX, cableY(z), z));
    cables.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, 0.55, 8));
    for (const b of LANDMARKS.filter((l) => l.kind === "sf-gg-hanger" && Math.sign(l.x - X) === s)) hangers.push(boxG(THREE, b.x, b.y0, b.z, 0.18, b.h - b.y0, 0.18));
  }
  add(root, merge(THREE, cables), orange);
  add(root, merge(THREE, hangers), orange, { cast: false });
  // anchorage, cable housings, approach piers
  add(root, merge(THREE, LANDMARKS.filter((l) => l.kind === "sf-gg-anchorage").map((b) => boxG(THREE, b.x, 0, b.z, b.w, b.h, b.d))), concrete);
  add(root, merge(THREE, LANDMARKS.filter((l) => l.kind === "sf-gg-pierleg").map((b) => boxG(THREE, b.x, 0, b.z, b.w, b.h, b.d))
    .concat(B.approachPiers.map((z) => boxG(THREE, X, B.deckY0 - 3, z, 2 * 12 + 2, 1.6, 1.6)))), orange);
  // Fort Point: a brick fort with gun ports, its little lighthouse; the arch over it
  const brick = canvasTex(THREE, 128, 64, (g, w, h) => {
    g.fillStyle = "#a35a40"; g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(0,0,0,0.12)"; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
    g.fillStyle = "#3b2a24"; for (const x of [12, 44, 76, 108]) for (const y of [14, 40]) { g.beginPath(); g.arc(x, y + 6, 6, Math.PI, 0); g.fill(); g.fillRect(x - 6, y + 6, 12, 7); }
  }, true);
  const F = B.fort;
  add(root, tiledBox(THREE, X, 0, F.z, F.w, F.h, F.d, 16, 7), mat(THREE, { map: brick, color: 0xffffff }));
  const crenel = [];
  for (let i = 0; i < 12; i++) for (const s of [-1, 1]) crenel.push(boxG(THREE, X - F.w / 2 + 2 + i * 3.6, F.h, F.z + s * (F.d / 2 - 0.5), 1.8, 1.2, 1));
  add(root, merge(THREE, crenel), mat(THREE, { color: 0x9a5038 }));
  add(root, merge(THREE, [boxG(THREE, X + 12, F.h, F.z - 6, 2, 6, 2), boxG(THREE, X + 12, F.h + 6, F.z - 6, 3, 1.5, 3)]), mat(THREE, { color: 0xeeeae0 }));
  add(root, boxG(THREE, X, 0, -492, 70, 1.2, 46), mat(THREE, { color: 0x6f6a5c, roughness: 1 }));
  const A = B.arch, arches = [];
  for (const s of [-1, 1]) {
    const pts = [];
    for (let z = A.z - A.half; z <= A.z + A.half + 0.01; z += 3) pts.push(new THREE.Vector3(X + s * A.ribX, archY(z) - 0.7, z));
    arches.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.9, 6));
  }
  for (const b of LANDMARKS.filter((l) => l.kind === "sf-gg-arch" && l.w < 1)) arches.push(boxG(THREE, b.x, b.y0, b.z, 0.5, b.h - b.y0, 0.5));
  arches.push(boxG(THREE, X, A.crown - 3.5, A.z, 2 * A.ribX, 1, 1), boxG(THREE, X, A.crown - 1, A.z - 6, 2 * A.ribX, 1, 1), boxG(THREE, X, A.crown - 1, A.z + 6, 2 * A.ribX, 1, 1));
  add(root, merge(THREE, arches), orange);
  // the Presidio bluff the deck runs onto (a wooded cliff)
  const P = PRESIDIO_BLUFF;
  const rock = canvasTex(THREE, 128, 128, (g, w, h) => {
    g.fillStyle = "#7d7458"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 400; i++) { const k = Math.random(); g.fillStyle = `rgba(${k < 0.5 ? "60,70,40" : "150,140,110"},0.35)`; g.fillRect(Math.random() * w, Math.random() * h, 3 + Math.random() * 8, 2 + Math.random() * 5); }
  }, true);
  add(root, tiledBox(THREE, (P.x0 + P.x1) / 2, 0, (P.z0 + P.z1) / 2, P.x1 - P.x0, P.h - 0.6, P.z1 - P.z0, 24, 24), mat(THREE, { map: rock, roughness: 1 }));
  add(root, new THREE.PlaneGeometry(P.x1 - P.x0, P.z1 - P.z0).rotateX(-Math.PI / 2).translate((P.x0 + P.x1) / 2, P.h - 0.55, (P.z0 + P.z1) / 2), mat(THREE, { color: 0x4f6b3a, roughness: 1 }), { cast: false });
  // traffic on the deck
  const n = 14;
  const carGeo = merge(THREE, [boxG(THREE, 0, 0, 0, 1.9, 0.8, 4.4), boxG(THREE, 0, 0.8, -0.2, 1.6, 0.6, 2.2)]);
  const cars = new THREE.InstancedMesh(carGeo, mat(THREE, { roughness: 0.4, metalness: 0.5 }), n);
  cars.frustumCulled = false;
  const pal = [0xd8d8d8, 0x222428, 0x8e1b1b, 0x1f3f7a, 0xb0b5ba, 0xe0c24a, 0x2f6b4f];
  const traffic = Array.from({ length: n }, (_, i) => ({ lane: [-7.5, -3, 3, 7.5][i % 4], z: B.zNorth + rand() * L, v: 18 + rand() * 6 }));
  traffic.forEach((c, i) => cars.setColorAt(i, new THREE.Color(pal[i % pal.length])));
  root.add(cars);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(1, 1, 1), V = new THREE.Vector3(), Yx = new THREE.Vector3(0, 1, 0);
  updaters.push((dt) => {
    traffic.forEach((c, i) => {
      const dir = c.lane > 0 ? 1 : -1;
      c.z += dir * c.v * dt;
      if (c.z > B.zSouth) c.z -= L; if (c.z < B.zNorth) c.z += L;
      Q.setFromAxisAngle(Yx, dir > 0 ? 0 : Math.PI); V.set(X + c.lane, B.deckTop - 0.75, c.z);
      cars.setMatrixAt(i, M.compose(V, Q, S));
    });
    cars.instanceMatrix.needsUpdate = true;
  });
  // aviation lights on the tower tops
  const lightGeo = new THREE.SphereGeometry(0.9, 8, 6);
  const red = new THREE.MeshBasicMaterial({ color: 0xff2a1a });
  for (const s of [-1, 1]) { const m = new THREE.Mesh(lightGeo, red); m.position.set(X + s * T.legX, T.top + 3, T.z); root.add(m); }
  updaters.push((dt, t) => { red.color.setHex(Math.sin(t * 2.2) > 0 ? 0xff2a1a : 0x401008); });
}

// ------------------------------------------------------------ fog (Karl)
// A fog bank sits on the ocean outside the Gate and streams in under the
// bridge with the wind; the scene's haze closes in as you fly toward it.
// Look only: fog has no effect on the drone or its temperatures.
function drawFog({ THREE, root, updaters, low, wind }) {
  const tex = cloudTex(THREE, 11);
  const n = low ? 26 : 54;
  const bank = [];
  let s = 4242; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const spawn = (p, first) => {
    // the bank: west of the bridge and far north, low over the water
    const west = rnd() < 0.7;
    p.x = west ? -1250 + rnd() * (first ? 780 : 300) : -500 + rnd() * 900;
    p.z = west ? -1300 + rnd() * 760 : -1450 + rnd() * 360;
    p.y = 8 + rnd() * 55;
    p.s = 120 + rnd() * 170;
  };
  for (let i = 0; i < n; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.0, color: 0xf2f3f4, fog: false }));
    const p = { sp, life: rnd() };
    spawn(p, true);
    sp.scale.set(p.s, p.s * 0.42, 1);
    sp.position.set(p.x, p.y, p.z);
    root.add(sp); bank.push(p);
  }
  const dw = wind?.downwind ?? { x: 0.97, z: 0.26 };
  const fogBase = { near: null, far: null, color: null };
  updaters.push((dt, t, camera) => {
    for (const p of bank) {
      // drift downwind at about the wind speed; thin out past the bridge
      p.x += dw.x * 3.2 * dt; p.z += dw.z * 3.2 * dt;
      const past = Math.max(0, (p.x - (BRIDGE.x - 40)) / 160);
      p.sp.material.opacity = Math.max(0, Math.min(0.75, 0.75 * (1 - past)));
      if (past >= 1) spawn(p, false);
      p.sp.position.set(p.x, p.y, p.z);
    }
    // scene haze: thick near the Gate, normal downtown
    const scene = root.parent;
    if (!scene?.fog || !camera) return;
    if (fogBase.far === null) { fogBase.near = scene.fog.near; fogBase.far = scene.fog.far; fogBase.color = scene.fog.color.clone(); }
    const c = camera.position;
    const k = Math.min(1, Math.max(0, (-130 - c.x) / 220)) * Math.min(1, Math.max(0, (-380 - c.z) / 140));
    scene.fog.near = fogBase.near + (35 - fogBase.near) * k;
    scene.fog.far = fogBase.far + (520 - fogBase.far) * k;
    scene.fog.color.copy(fogBase.color).lerp(new THREE.Color(0xdfe3e6), k);
  });
}

// ------------------------------------------------------------ wind you can see
// Windsocks and flags point downwind and lift with the wind speed, from
// the same wind field the drones fly in (sampled on the render clock).
function drawWindSigns({ THREE, root, updaters, wind, world }) {
  if (!wind) return;
  const pole = mat(THREE, { color: 0xd9d9d4, roughness: 0.4, metalness: 0.5 });
  const sockTex = canvasTex(THREE, 64, 16, (g, w, h) => { for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? "#ffffff" : "#ff5a1f"; g.fillRect((i * w) / 5, 0, w / 5 + 1, h); } });
  const sockGeo = new THREE.CylinderGeometry(0.55, 0.2, 3.6, 12, 1, true).rotateZ(Math.PI / 2).translate(1.8, 0, 0);
  const sockMat = mat(THREE, { map: sockTex, side: THREE.DoubleSide, roughness: 0.8 });
  const flagMat = mat(THREE, { color: 0xffffff, side: THREE.DoubleSide, roughness: 0.8 });
  const flagTex = canvasTex(THREE, 96, 64, (g, w, h) => {
    // a plain city-style flag: gold field, a red band, no emblem
    g.fillStyle = "#f2c94c"; g.fillRect(0, 0, w, h); g.fillStyle = "#c0392b"; g.fillRect(0, h * 0.62, w, h * 0.38); g.fillStyle = "#1d2a3a"; g.beginPath(); g.arc(w * 0.5, h * 0.36, h * 0.16, 0, 7); g.fill();
  });
  flagMat.map = flagTex;
  const signs = [];
  const sock = (x, z, base, h = 9) => {
    root.add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, h, 6).translate(x, base + h / 2, z), pole));
    const g = new THREE.Group(); g.position.set(x, base + h - 0.3, z);
    const m = new THREE.Mesh(sockGeo, sockMat); g.add(m); root.add(g);
    signs.push({ g, x, y: base + h, z, kind: "sock" });
  };
  const flag = (x, z, base, h = 10) => {
    root.add(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, h, 6).translate(x, base + h / 2, z), pole));
    const g = new THREE.Group(); g.position.set(x, base + h - 1.1, z);
    const geo = new THREE.PlaneGeometry(3, 2, 8, 1).translate(1.5, 0, 0);
    const m = new THREE.Mesh(geo, flagMat); g.add(m); root.add(g);
    signs.push({ g, x, y: base + h, z, kind: "flag", geo, base: geo.attributes.position.array.slice() });
  };
  // where you can see them from the route
  sock(-30, 32, 0);                                  // Alamo Square, by the start pad
  sock(18, -462, 0); sock(-150, -462, 0);            // Marina Green
  sock(-300, -478, 1.2);                             // Fort Point
  sock(PIER.x1 - 2, PIER.z0 + 4, PIER.h);            // end of Hyde Street Pier
  flag(-318, -500, BRIDGE.fort.h, 7); flag(-342, -472, BRIDGE.fort.h, 7);
  flag(FERRY.x, FERRY.tower.z, FERRY.tower.h, 8);
  flag(STREETS.hyde + 12, STREETS.lombard - 12, hillHeight(STREETS.hyde + 12, STREETS.lombard - 12) + 12, 6);
  flag(COIT.x, COIT.z, hillHeight(COIT.x, COIT.z) + COIT.h, 6);
  updaters.push((dt, t) => {
    for (const s of signs) {
      const w = wind(s.x, s.y, s.z, t);
      const sp = Math.hypot(w.x, w.z);
      s.g.rotation.y = Math.atan2(-w.z, w.x);                       // +x of the sign points downwind
      if (s.kind === "sock") s.g.rotation.z = -Math.max(0, 1 - sp / 7) * 1.2;   // a limp sock droops
      else {
        const a = s.geo.attributes.position.array;
        for (let i = 0; i < a.length; i += 3) { const u = s.base[i] / 3; a[i + 2] = Math.sin(t * (4 + sp) - u * 5) * u * (0.25 + sp * 0.03); }
        s.geo.attributes.position.needsUpdate = true;
      }
    }
  });
  void world;
}

// ------------------------------------------------------------ Victorians and the Painted Ladies
// Queen Anne row houses: a front gable over a two-storey bay window, a
// stoop, fish-scale shingles in the gable, trim picked out in three
// colours. Each Lady has her own painted front; the other Victorians
// share three fronts tinted to their body colour.
function victorianFront(THREE, body, trim, accent, variant = 0) {
  const W = 256, H = 464;     // 8 m x 14.5 m at 32 px/m
  return canvasTex(THREE, W, H, (g) => {
    const c = (v) => `#${new THREE.Color(v).getHexString()}`;
    const m = 32, eave = H - 10.5 * m;     // y of the eave line on the canvas
    g.fillStyle = c(body); g.fillRect(0, 0, W, H);
    // clapboard lines
    g.fillStyle = "rgba(0,0,0,0.06)"; for (let y = eave; y < H; y += 7) g.fillRect(0, y, W, 1);
    // gable: fish-scale shingles in the accent colour, a round window
    g.save(); g.beginPath(); g.moveTo(0, eave); g.lineTo(W / 2, 0); g.lineTo(W, eave); g.closePath(); g.clip();
    g.fillStyle = c(accent); g.fillRect(0, 0, W, eave);
    g.strokeStyle = "rgba(0,0,0,0.18)"; g.lineWidth = 1.5;
    for (let y = 8; y < eave; y += 10) for (let x = (y / 10) % 2 ? 0 : 7; x < W; x += 14) { g.beginPath(); g.arc(x, y, 7, 0, Math.PI); g.stroke(); }
    g.restore();
    g.strokeStyle = c(trim); g.lineWidth = 9; g.beginPath(); g.moveTo(-4, eave + 4); g.lineTo(W / 2, -2); g.lineTo(W + 4, eave + 4); g.stroke();
    g.fillStyle = c(trim); g.beginPath(); g.arc(W / 2, eave * 0.55, 22, 0, 7); g.fill();
    g.fillStyle = "#2d3a44"; g.beginPath(); g.arc(W / 2, eave * 0.55, 15, 0, 7); g.fill();
    // cornice and frieze under the gable
    g.fillStyle = c(trim); g.fillRect(0, eave, W, 14); g.fillStyle = c(accent); g.fillRect(0, eave + 14, W, 10);
    g.fillStyle = c(trim); for (let x = 6; x < W; x += 16) g.fillRect(x, eave + 24, 6, 10);   // brackets
    // windows: two floors; the bay (left 55 %) has three, the right side one
    const win = (x, y, w, h) => {
      g.fillStyle = c(trim); g.fillRect(x - 6, y - 10, w + 12, h + 18);
      g.fillStyle = "#33424f"; g.fillRect(x, y, w, h);
      g.fillStyle = "rgba(255,255,255,0.22)"; g.fillRect(x, y, w, 4);
      g.fillStyle = c(trim); g.fillRect(x + w / 2 - 2, y, 4, h); g.fillRect(x, y + h * 0.45, w, 3);
      g.fillStyle = c(accent); g.fillRect(x - 6, y - 16, w + 12, 6);   // pediment band
    };
    const floor1 = H - 4.6 * m, floor2 = H - 8.2 * m;
    for (const fy of [floor1, floor2]) {
      const top = fy - 0.2 * m;
      win(14, top, 28, 72); win(58, top, 26, 72); win(100, top, 28, 72);
      win(variant === 2 ? 170 : 186, top, 38, 72);
      g.fillStyle = c(trim); g.fillRect(0, fy + 74, 140, 8);   // sill band
    }
    // ground floor: garage or stair base, a door with a transom up a stoop
    g.fillStyle = c(trim); g.fillRect(0, H - 1.4 * m, W, 8);
    g.fillStyle = variant === 1 ? "#5a4636" : c(accent); g.fillRect(16, H - 1.3 * m, 110, 1.3 * m);
    g.fillStyle = "rgba(0,0,0,0.15)"; for (let y = H - 1.2 * m; y < H; y += 8) g.fillRect(16, y, 110, 2);
    g.fillStyle = c(trim); g.fillRect(164, H - 3.9 * m, 64, 2.55 * m);
    g.fillStyle = "#4a3324"; g.fillRect(176, H - 3.6 * m, 40, 2.2 * m);
    g.fillStyle = "#e8d9a8"; g.fillRect(176, H - 3.85 * m, 40, 6);
    // stoop
    g.fillStyle = "#cfc8b8"; for (let i = 0; i < 6; i++) g.fillRect(156 + i * 2, H - (1.3 - i * 0.22) * m, 80 - i * 4, 0.22 * m);
  });
}

function drawVictorians({ THREE, root }) {
  const bodies = [], roofs = [], bays = [], fronts = [[], [], []], steps = [];
  const ladies = [];
  const slate = 0x4c4f57;
  for (const [i, v] of VICTORIANS.entries()) {
    const fz = v.face === "s" ? 1 : -1, zf = v.z + (fz * v.d) / 2;
    bodies.push(tint(THREE, boxG(THREE, v.x, 0, v.z, v.w, v.eave, v.d), v.color));
    // front-gabled roof: a prism with its ridge running back from the street
    const sh = new THREE.Shape(); sh.moveTo(-v.w / 2 - 0.3, 0); sh.lineTo(0, v.ridge - v.eave); sh.lineTo(v.w / 2 + 0.3, 0); sh.closePath();
    const prism = new THREE.ExtrudeGeometry(sh, { depth: v.d, bevelEnabled: false }).translate(0, 0, -v.d / 2);
    roofs.push(tint(THREE, prism.translate(v.x, v.eave, v.z), slate));
    // bay window: three sides, 1 m deep, from the first floor to the eave
    const bw = v.w * 0.5, bx = v.x - v.w / 2 + 0.4 + bw / 2;
    const bay = new THREE.CylinderGeometry(bw / 2 / Math.cos(Math.PI / 6), bw / 2 / Math.cos(Math.PI / 6), v.eave - 4.4, 6, 1, false, 0, Math.PI * 2);
    bay.scale(1, 1, 1.1 / (bw / 2)).rotateY(Math.PI / 6);
    bays.push(tint(THREE, bay.translate(bx, 4.4 + (v.eave - 4.4) / 2, zf), v.lady ? v.trim : v.color));
    // front facade (pentagon), drawn just in front of the body
    const fs = new THREE.Shape(); fs.moveTo(-v.w / 2, 0); fs.lineTo(v.w / 2, 0); fs.lineTo(v.w / 2, v.eave); fs.lineTo(0, v.ridge); fs.lineTo(-v.w / 2, v.eave); fs.closePath();
    const fg = new THREE.ShapeGeometry(fs);
    const uv = fg.attributes.uv, pos = fg.attributes.position;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (pos.getX(k) + v.w / 2) / v.w, pos.getY(k) / v.ridge);
    if (fz < 0) fg.rotateY(Math.PI);
    fg.translate(v.x, 0, zf + fz * 0.03);
    if (v.lady) ladies.push({ v, fg }); else fronts[i % 3].push(tint(THREE, fg, v.color));
    steps.push(boxG(THREE, v.x + v.w * 0.28, 0, zf + fz * 1.2, 2.4, 1.2, 2.4));
  }
  add(root, merge(THREE, bodies), mat(THREE, { vertexColors: true }));
  add(root, merge(THREE, roofs), mat(THREE, { vertexColors: true, roughness: 0.9, flatShading: true }));
  const bayTex = canvasTex(THREE, 64, 128, (g, w, h) => { g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h); for (const y of [14, 74]) { g.fillStyle = "#5d7183"; g.fillRect(10, y, w - 20, 40); g.fillStyle = "rgba(255,255,255,0.35)"; g.fillRect(10, y, w - 20, 5); g.fillStyle = "#ffffff"; g.fillRect(w / 2 - 2, y, 4, 40); g.fillRect(10, y + 18, w - 20, 3); } });
  add(root, merge(THREE, bays), mat(THREE, { vertexColors: true, map: bayTex }));
  add(root, merge(THREE, steps), mat(THREE, { color: 0xcfc8b8 }));
  // three shared fronts for the other Victorians (white trim, tinted)
  fronts.forEach((list, k) => add(root, merge(THREE, list), mat(THREE, { vertexColors: true, map: victorianFront(THREE, 0xffffff, 0xffffff, 0xd8d0c4, k), side: THREE.DoubleSide }), { cast: false }));
  // the seven Ladies, each in her own colours
  const ACCENT = [0x3e5f7a, 0xc9893b, 0x7d3f52, 0x4e7a49, 0xa45a3e, 0x4d4f8f, 0x8c6d4a];
  ladies.forEach(({ v, fg }, k) => add(root, fg, mat(THREE, { map: victorianFront(THREE, v.color, v.trim, ACCENT[k % ACCENT.length], k % 3) }), { cast: false }));
}

// ------------------------------------------------------------ hills: ground, houses, streets, Lombard
function rowhouseTex(THREE) {
  // 3 bays x 3 storeys (9 m x 9.3 m): sash windows in trim, a cornice line
  return canvasTex(THREE, 192, 192, (g, w, h) => {
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(0,0,0,0.05)"; for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 1);
    for (const y of [16, 80, 144]) for (const x of [12, 76, 140]) {
      g.fillStyle = "rgba(255,255,255,1)"; g.fillRect(x - 4, y - 4, 48, 50);
      g.fillStyle = "rgba(0,0,0,0.14)"; g.fillRect(x - 4, y + 44, 48, 4);
      g.fillStyle = "#3a4855"; g.fillRect(x, y, 40, 40);
      g.fillStyle = "#e9e6de"; g.fillRect(x + 18, y, 4, 40); g.fillRect(x, y + 19, 40, 3);
    }
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, 6, 6);
  }, true);
}

function drawHills({ THREE, root, rand }) {
  // ground: a height field per hill, concrete on streets and pavements, lawn on open ground
  const grounds = [];
  for (const Z of [RUSSIAN, TELEGRAPH]) {
    const nx = Math.ceil((Z.x1 - Z.x0) / 2.5), nz = Math.ceil((Z.z1 - Z.z0) / 2.5);
    const g = new THREE.PlaneGeometry(Z.x1 - Z.x0, Z.z1 - Z.z0, nx, nz).rotateX(-Math.PI / 2).translate((Z.x0 + Z.x1) / 2, 0, (Z.z0 + Z.z1) / 2);
    const p = g.attributes.position, col = new Float32Array(p.count * 3);
    const lawn = new THREE.Color(0x6f9450), pave = new THREE.Color(0xb4aea3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, hillHeight(x, z) + 0.05);
      const street = HILL_STREETS.some((s) => (s.axis === "z" ? Math.abs(x - s.line) <= s.half && z >= s.a && z <= s.b : Math.abs(z - s.line) <= s.half && x >= s.a && x <= s.b));
      c.copy(street ? pave : lawn).offsetHSL(0, 0, (rand() - 0.5) * 0.04);
      col[3 * i] = c.r; col[3 * i + 1] = c.g; col[3 * i + 2] = c.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    grounds.push(g);
  }
  add(root, merge(THREE, grounds), mat(THREE, { vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 }), { cast: false });

  // houses: body from the lowest ground to the roof, bay windows and a cornice on the street front, a garage at street level
  const bodies = [], bays = [], cornices = [], garages = [], gardens = [], lawns = [], shrubs = [];
  for (const h of HILL_HOUSES) {
    const fz = h.face === "s" ? 1 : -1, zf = h.z + (fz * h.d) / 2;
    const y0 = h.base - 0.5;
    bodies.push(tint(THREE, tiledBox(THREE, h.x, y0, h.z, h.w, h.roof - y0, h.d, 9, 9.3, (h.seed % 7) / 7), h.color));
    cornices.push(tint(THREE, boxG(THREE, h.x, h.roof - 0.8, zf - fz * 0.2, h.w + 0.2, 0.8, 1.2), 0xf3efe6));
    if (h.bays && h.w > 7) {
      const bw = Math.min(4, h.w * 0.45), bot = h.front + 3.2, top = h.roof - 1.2;
      if (top - bot > 3) bays.push(tint(THREE, tiledBox(THREE, h.x - h.w * 0.18, bot, zf + fz * 0.45, bw, top - bot, 0.9, 3, 3.1), h.color));
    }
    garages.push(boxG(THREE, h.x + h.w * 0.2, h.front - 0.3, zf + fz * 0.05, Math.min(3, h.w * 0.4), 2.7, 0.2));
    const G = h.garden;
    if (G.top > 0.4) { gardens.push(tiledBox(THREE, h.x, h.base - 0.5, G.z, h.w + 0.2, G.top - h.base + 0.5, G.d, 3, 1.2)); lawns.push(new THREE.PlaneGeometry(h.w, G.d).rotateX(-Math.PI / 2).translate(h.x, G.top + 0.02, G.z)); if ((h.seed >> 3) % 3 === 0) shrubs.push([h.x + ((h.seed % 5) - 2), G.top, G.z]); }
  }
  const rh = rowhouseTex(THREE);
  add(root, merge(THREE, bodies), mat(THREE, { vertexColors: true, map: rh }));
  add(root, merge(THREE, bays), mat(THREE, { vertexColors: true, map: rh }));
  add(root, merge(THREE, cornices), mat(THREE, { vertexColors: true }));
  add(root, merge(THREE, garages), mat(THREE, { color: 0x6b6f73 }), { cast: false });
  const stone = canvasTex(THREE, 64, 32, (g, w, h) => { g.fillStyle = "#b9ae99"; g.fillRect(0, 0, w, h); g.fillStyle = "rgba(60,50,40,0.25)"; for (let y = 0; y < h; y += 8) { g.fillRect(0, y, w, 1); for (let x = (y / 8) % 2 ? 0 : 8; x < w; x += 16) g.fillRect(x, y, 1, 8); } }, true);
  add(root, merge(THREE, gardens), mat(THREE, { map: stone }));
  add(root, merge(THREE, lawns), mat(THREE, { color: 0x6d8f4c, roughness: 1 }), { cast: false });
  if (shrubs.length) {
    const sh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.6, 0).translate(0, 1.4, 0), mat(THREE, { color: 0x4d7a3c, flatShading: true }), shrubs.length);
    const M = new THREE.Matrix4();
    shrubs.forEach(([x, y, z], i) => sh.setMatrixAt(i, M.makeTranslation(x, y, z)));
    sh.castShadow = true; root.add(sh);
  }

  // streets: asphalt ribbons on the slope (the Lombard crooked block gets bricks below)
  const roadTex = canvasTex(THREE, 64, 128, (g, w, h) => {
    g.fillStyle = "#44474b"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 300; i++) { const k = Math.random() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${k},${k},${k},0.05)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.fillStyle = "#e9c955"; g.fillRect(w / 2 - 2, 0, 1.5, h); g.fillRect(w / 2 + 0.5, 0, 1.5, h);
  }, true);
  const ribbons = [];
  const ribbon = (axis, line, a, b, half, step = 2) => {
    const n = Math.max(1, Math.round((b - a) / step)), pos = [], uv = [];
    for (let i = 0; i <= n; i++) {
      const s = a + ((b - a) * i) / n;
      for (const o of [-half, half]) {
        const [x, z] = axis === "z" ? [line + o, s] : [s, line + o];
        pos.push(x, hillHeight(x, z) + 0.12, z); uv.push(o < 0 ? 0 : 1, (s - a) / 8);
      }
    }
    const idx = [];
    for (let i = 0; i < n; i++) { const k = 2 * i; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    g.computeVertexNormals();
    // keep the winding facing up
    if (g.attributes.normal.getY(0) < 0) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } g.computeVertexNormals(); }
    ribbons.push(g.toNonIndexed());
  };
  const lombard0 = STREETS.hyde + AVH, lombard1 = STREETS.leavenworth - AVH;
  for (const s of HILL_STREETS) {
    const half = s.half - 3.5;
    if (s.axis === "x" && s.line === STREETS.lombard && s.a >= lombard0 - 0.1 && s.b <= lombard1 + 0.1) continue;   // the crooked block
    ribbon(s.axis, s.line, s.a, s.b, half);
  }
  add(root, merge(THREE, ribbons), mat(THREE, { map: roadTex, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2 }), { cast: false });

  // Lombard's crooked block: eight switchbacks of red brick, hedges and flower beds between them
  const zc = STREETS.lombard, cw = 2.2;          // road half width (one lane)
  const turns = 8, span = lombard1 - lombard0, amp = 6.2;
  const path = [];
  for (let i = 0; i <= 160; i++) {
    const t = i / 160, x = lombard0 + 2 + t * (span - 4);
    // a sine squashed into hairpins: long traverses across, tight turns at the sides
    const ph = t * turns * Math.PI;
    const zz = zc + amp * Math.sign(Math.sin(ph)) * Math.pow(Math.abs(Math.sin(ph)), 0.35) * (i === 0 || i === 160 ? 0 : 1);
    path.push([x, zz]);
  }
  const brickPos = [], brickUv = [];
  for (let i = 0; i < path.length - 1; i++) {
    const [x0, z0] = path[i], [x1, z1] = path[i + 1];
    const L = Math.hypot(x1 - x0, z1 - z0) || 1, nx = -(z1 - z0) / L, nz = (x1 - x0) / L;
    const q = [[x0 + nx * cw, z0 + nz * cw], [x0 - nx * cw, z0 - nz * cw], [x1 + nx * cw, z1 + nz * cw], [x1 - nx * cw, z1 - nz * cw]];
    const P = q.map(([x, z]) => [x, hillHeight(x, z) + 0.16, z]);
    for (const k of [0, 2, 1, 1, 2, 3]) { brickPos.push(...P[k]); brickUv.push(k % 2, i * 0.25 + (k > 1 ? 0.25 : 0)); }
  }
  const brickGeo = new THREE.BufferGeometry();
  brickGeo.setAttribute("position", new THREE.Float32BufferAttribute(brickPos, 3)); brickGeo.setAttribute("uv", new THREE.Float32BufferAttribute(brickUv, 2));
  brickGeo.computeVertexNormals();
  const brickTex = canvasTex(THREE, 64, 64, (g, w, h) => { g.fillStyle = "#9c4a36"; g.fillRect(0, 0, w, h); g.fillStyle = "rgba(60,20,10,0.35)"; for (let y = 0; y < h; y += 8) { g.fillRect(0, y, w, 1.5); for (let x = (y / 8) % 2 ? 0 : 8; x < w; x += 16) g.fillRect(x, y, 1.5, 8); } }, true);
  add(root, brickGeo, mat(THREE, { map: brickTex, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 }), { cast: false });
  // hedges and hydrangea beds fill the right of way between the bends; steps run down each side
  const hedgeSpots = [], flowerSpots = [];
  for (let x = lombard0 + 1.5; x < lombard1 - 1; x += 1.6) for (let z = zc - STH - 1.2; z <= zc + STH + 1.2; z += 1.6) {
    const near = path.some(([px, pz]) => Math.hypot(px - x, pz - z) < cw + 0.9);
    if (near || Math.abs(z - zc) > STH + 1.4) continue;
    const edge = Math.abs(z - zc) > STH;
    (edge || rand() < 0.45 ? hedgeSpots : flowerSpots).push([x, hillHeight(x, z), z]);
  }
  const hedge = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.95, 0), mat(THREE, { color: 0x3f6b35, flatShading: true }), hedgeSpots.length);
  const flowers = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.75, 0), mat(THREE, { flatShading: true, roughness: 0.7 }), flowerSpots.length);
  const FL = [0xe86aa0, 0xb76be0, 0xf2f2f2, 0xe8434b, 0x8f7cf0, 0xf08cc0];
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3();
  hedgeSpots.forEach(([x, y, z], i) => { const s = 0.9 + rand() * 0.4; hedge.setMatrixAt(i, M.compose(V.set(x, y + 0.6 * s, z), Q.identity(), S.set(s, s * 0.9, s))); });
  flowerSpots.forEach(([x, y, z], i) => { const s = 0.8 + rand() * 0.5; flowers.setMatrixAt(i, M.compose(V.set(x, y + 0.6 * s, z), Q.identity(), S.set(s, s, s))); flowers.setColorAt(i, new THREE.Color(FL[Math.floor(rand() * FL.length)])); });
  hedge.castShadow = flowers.castShadow = true;
  root.add(hedge, flowers);

  // Coit Tower: a fluted concrete column with an open arcade at the top
  const C = COIT, base = hillHeight(C.x, C.z) - 1;
  const col = new THREE.CylinderGeometry(C.r - 0.4, C.r, C.h - 6, 32, 1);
  const p = col.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = Math.round(((a + Math.PI) / (2 * Math.PI)) * 32) % 2 ? 0.93 : 1; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  col.computeVertexNormals();
  const cream = mat(THREE, { color: 0xe9e1cd });
  add(root, col.translate(C.x, base + (C.h - 6) / 2, C.z), cream);
  const arcade = canvasTex(THREE, 256, 32, (g, w, h) => { g.fillStyle = "#e9e1cd"; g.fillRect(0, 0, w, h); g.fillStyle = "#2a2f36"; for (let x = 4; x < w; x += 16) { g.fillRect(x, 8, 8, h - 8); g.beginPath(); g.arc(x + 4, 8, 4, Math.PI, 0); g.fill(); } }, true);
  add(root, new THREE.CylinderGeometry(C.r - 0.2, C.r - 0.4, 4.5, 32, 1).translate(C.x, base + C.h - 6 + 2.25, C.z), mat(THREE, { map: arcade }));
  add(root, new THREE.CylinderGeometry(C.r - 0.6, C.r - 0.1, 1.6, 32, 1).translate(C.x, base + C.h - 0.8, C.z), cream);
  add(root, new THREE.CylinderGeometry(C.r + 4, C.r + 4.5, 1.2, 32).translate(C.x, base + 0.4, C.z), mat(THREE, { color: 0xcfc6b0 }));
}

// ------------------------------------------------------------ cable cars on Hyde Street
function cableCarModel(THREE) {
  const g = new THREE.Group();
  const red = mat(THREE, { color: 0x8c1d1d, roughness: 0.5 }), cream = mat(THREE, { color: 0xeadfc3, roughness: 0.6 });
  const wood = mat(THREE, { color: 0x6b4a2c }), dark = mat(THREE, { color: 0x1c1d20 }), brass = mat(THREE, { color: 0xc9a54a, metalness: 0.7, roughness: 0.35 });
  const L = 8.4, W = 2.45;
  const side = canvasTex(THREE, 256, 64, (c, w, h) => {
    c.fillStyle = "#8c1d1d"; c.fillRect(0, 0, w, h);
    c.fillStyle = "#eadfc3"; c.fillRect(0, 0, w, 26);
    c.fillStyle = "#2c3440"; for (let x = 70; x < 186; x += 20) c.fillRect(x, 4, 14, 18);
    c.fillStyle = "#c9a54a"; c.fillRect(0, 26, w, 3);
    c.font = "bold 13px sans-serif"; c.fillStyle = "#eadfc3"; c.textAlign = "center"; c.fillText("POWELL & HYDE STS", w / 2, 48);
    c.fillStyle = "#eadfc3"; c.font = "bold 16px sans-serif"; c.fillText("12", 30, 50); c.fillText("12", w - 30, 50);
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(L, 1.6, W), [mat(THREE, { color: 0x8c1d1d }), mat(THREE, { color: 0x8c1d1d }), red, red, mat(THREE, { map: side }), mat(THREE, { map: side })]);
  body.position.y = 1.4; g.add(body);
  // open grip section in the middle: benches, posts
  for (const s of [-1, 1]) for (const x of [-1.6, -0.6, 0.6, 1.6]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.4, 0.08), brass); p.position.set(x, 2.9, s * (W / 2 - 0.05)); g.add(p); }
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(L - 4.4, 1.4, W - 0.1), cream);
  cabin.position.set(0, 2.9, 0); cabin.scale.set(1, 1, 0.98); g.add(cabin);
  for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.4, W - 0.1), cream); c.position.set(s * (L / 2 - 1.0), 2.9, 0); g.add(c); }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(L + 0.2, 0.25, W + 0.2), wood); roof.position.y = 3.75; g.add(roof);
  const clere = new THREE.Mesh(new THREE.BoxGeometry(L - 1, 0.35, 1.0), red); clere.position.y = 4.05; g.add(clere);
  for (const x of [-2.6, 2.6]) for (const s of [-1, 1]) { const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.2, 10).rotateX(Math.PI / 2), dark); wh.position.set(x, 0.35, s * 0.8); g.add(wh); }
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), brass); bell.position.set(0, 4.35, 0); g.add(bell);
  g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return g;
}
function drawCableCars({ THREE, root, updaters }) {
  // rails and the cable slot up the middle of Hyde
  const x0 = STREETS.hyde, rails = [];
  for (const o of [-2.9, -1.5, 1.5, 2.9]) for (let z = RUSSIAN.z0 + 6; z < RUSSIAN.z1; z += 2) {
    const y1 = hillHeight(x0 + o, z) + 0.15, y2 = hillHeight(x0 + o, z + 2) + 0.15;
    const g = new THREE.BoxGeometry(0.12, 0.06, Math.hypot(2, y2 - y1)).rotateX(-Math.atan2(y2 - y1, 2)).translate(x0 + o, (y1 + y2) / 2, z + 1);
    rails.push(g);
  }
  add(root, merge(THREE, rails), mat(THREE, { color: 0x8d9095, metalness: 0.8, roughness: 0.35 }), { cast: false });
  const proto = cableCarModel(THREE);
  const cars = [{ lane: 2.2, s: 0.15, dir: 1 }, { lane: -2.2, s: 0.7, dir: -1 }].map((c) => { const g = proto.clone(); root.add(g); return { ...c, g }; });
  const zA = RUSSIAN.z0 + 10, zB = RUSSIAN.z1 + 30;   // from Aquatic Park over the hill and on south
  updaters.push((dt) => {
    for (const c of cars) {
      // 4 m/s (9.5 mph, the cable's speed), a pause at each end of the run
      c.s += (c.dir * 4 * dt) / (zB - zA);
      if (c.s > 1.05 || c.s < -0.05) c.dir *= -1;
      const t = Math.min(1, Math.max(0, c.s)), z = zA + t * (zB - zA), x = x0 + c.lane;
      const y = hillHeight(x, z), slope = (hillHeight(x, z + 1) - hillHeight(x, z - 1)) / 2;
      c.g.position.set(x, y + 0.15, z);
      c.g.rotation.set(0, Math.PI / 2, 0);
      c.g.rotateZ(Math.atan(slope) * (c.dir > 0 ? 1 : 1));
    }
  });
}

// ------------------------------------------------------------ AI billboards
// One atlas of 16 boards (4 x 4 cells, 512 x 256 each).
function billboardAtlas(THREE) {
  const CW = 512, CH = 256;
  return canvasTex(THREE, CW * 4, CH * 4, (g) => {
    BILLBOARD_TEXT.forEach((lines, i) => {
      const x0 = (i % 4) * CW, y0 = Math.floor(i / 4) * CH;
      const [bg, fg, ac] = BOARD_STYLES[i % BOARD_STYLES.length];
      g.fillStyle = bg; g.fillRect(x0, y0, CW, CH);
      if (i % 3 === 2) { const grd = g.createLinearGradient(x0, y0, x0 + CW, y0 + CH); grd.addColorStop(0, bg); grd.addColorStop(1, ac); g.fillStyle = grd; g.fillRect(x0, y0, CW, CH); }
      // the "spark" mark every AI ad seems to have
      g.save(); g.translate(x0 + 52, y0 + CH - 50); g.fillStyle = ac;
      g.beginPath(); for (let k = 0; k < 8; k++) { const r = k % 2 ? 7 : 22, a = (k * Math.PI) / 4; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); g.restore();
      g.fillStyle = fg; g.textAlign = "left"; g.textBaseline = "alphabetic";
      const size = lines.length > 2 ? 50 : 62;
      g.font = `900 ${size}px "IBM Plex Sans Condensed", "Arial Narrow", Arial, sans-serif`;
      lines.forEach((t, k) => {
        let s = size; g.font = `900 ${s}px "IBM Plex Sans Condensed", "Arial Narrow", Arial, sans-serif`;
        while (g.measureText(t).width > CW - 60 && s > 20) { s -= 2; g.font = `900 ${s}px "IBM Plex Sans Condensed", "Arial Narrow", Arial, sans-serif`; }
        g.fillText(t, x0 + 30, y0 + 22 + (k + 1) * (size + 6));
      });
      g.font = `600 18px "IBM Plex Sans Condensed", Arial, sans-serif`; g.globalAlpha = 0.7;
      g.fillText("an ad for an AI, probably", x0 + 84, y0 + CH - 43); g.globalAlpha = 1;
    });
  });
}
// UVs of atlas cell i on a plane (u 0..1, v 0..1)
function cellUV(geo, i, flip = false) {
  const uv = geo.attributes.uv, cx = (i % 4) / 4, cy = 1 - (Math.floor(i / 4) + 1) / 4;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, cx + (flip ? 1 - uv.getX(k) : uv.getX(k)) / 4, cy + uv.getY(k) / 4);
  return geo;
}
function drawBillboards({ THREE, root, world, rand, night }) {
  const atlas = billboardAtlas(THREE);
  const steel = mat(THREE, { color: 0x3a3e45, roughness: 0.55, metalness: 0.6 });
  const faces = [], frames = [];
  const board = (S, o, w, y0, y1, cell) => {
    // a board across the street at offset o along it, both faces printed
    const across = S.along === "z" ? "x" : "z";
    const h = y1 - y0;
    for (const side of [-1, 1]) {
      const g = cellUV(new THREE.PlaneGeometry(w, h), cell + (side > 0 ? 0 : 1) * 0);
      if (across === "x") { if (side < 0) g.rotateY(Math.PI); g.translate(S.x + o, (y0 + y1) / 2, S.z + side * 0.42); }
      else { g.rotateY(side > 0 ? Math.PI / 2 : -Math.PI / 2); g.translate(S.x + side * 0.42, (y0 + y1) / 2, S.z + o); }
      faces.push(g);
    }
    const [bx, bz, bw, bd] = across === "x" ? [S.x + o, S.z, w + 0.4, 0.8] : [S.x, S.z + o, 0.8, w + 0.4];
    frames.push(boxG(THREE, bx, y0 - 0.2, bz, bw, h + 0.4, bd * 0.96));
  };
  for (const S of SPANS) {
    const across = S.along === "z" ? "x" : "z", legOff = S.half - 1.5, top = S.kind === "slot" ? S.high[1] : S.h;
    for (const s of [-1, 1]) {
      const [x, z] = across === "x" ? [S.x + s * legOff, S.z] : [S.x, S.z + s * legOff];
      frames.push(boxG(THREE, x, 0, z, 0.6, top + 0.5, 0.6));
    }
    const W = 2 * S.half;
    if (S.kind === "under") board(S, 0, W, S.y0, S.h, S.text[0]);
    else if (S.kind === "slot") { board(S, 0, W, S.low[0], S.low[1], S.text[0]); board(S, 0, W, S.high[0], S.high[1], S.text[2]); }
  }
  add(root, merge(THREE, frames), steel);
  const faceMat = mat(THREE, { map: atlas, roughness: 0.55, emissive: 0xffffff, emissiveMap: atlas, emissiveIntensity: night ? 0.9 : 0.18 });
  add(root, merge(THREE, faces), faceMat, { cast: false });
  // the hoop board: one picture across all four panels, a glowing hoop round the hole
  const S = SPANS.find((x) => x.kind === "hoop"), H = S.hole, W = 2 * S.half, ht = S.h - S.y0;
  const hoopTex = canvasTex(THREE, 512, 512, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, w, h); grd.addColorStop(0, "#2b1d7a"); grd.addColorStop(1, "#d6336c"); g.fillStyle = grd; g.fillRect(0, 0, w, h);
    const px = (x) => ((x + S.half) / W) * w, py = (y) => h - ((y - S.y0) / ht) * h;
    g.strokeStyle = "#ffd84d"; g.lineWidth = 16; g.strokeRect(px(-H.half) - 10, py(H.y1) - 10, px(H.half) - px(-H.half) + 20, py(H.y0) - py(H.y1) + 20);
    g.fillStyle = "#ffffff"; g.textAlign = "center"; g.font = `900 52px "IBM Plex Sans Condensed", Arial, sans-serif`;
    g.fillText("AGENTS THAT JUMP", w / 2, py(S.h) + 64); g.fillText("THROUGH HOOPS", w / 2, py(S.h) + 116);
    g.font = `700 30px "IBM Plex Sans Condensed", Arial, sans-serif`; g.fillText("(this is the hoop)", w / 2, py(H.y0) + 34);
  });
  const hoopMat = mat(THREE, { map: hoopTex, emissive: 0xffffff, emissiveMap: hoopTex, emissiveIntensity: night ? 0.9 : 0.2, side: THREE.DoubleSide });
  const panels = [[0, W, H.y1, S.h], [0, W, S.y0, H.y0], [-(H.half + (S.half - H.half) / 2), S.half - H.half, H.y0, H.y1], [H.half + (S.half - H.half) / 2, S.half - H.half, H.y0, H.y1]];
  const hoopGeo = [];
  for (const [o, w, y0, y1] of panels) for (const side of [-1, 1]) {
    const g = new THREE.PlaneGeometry(w, y1 - y0);
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (o - w / 2 + uv.getX(k) * w + S.half) / W, (y0 + uv.getY(k) * (y1 - y0) - S.y0) / ht);
    if (side < 0) g.rotateY(Math.PI);
    hoopGeo.push(g.translate(S.x + o, (y0 + y1) / 2, S.z + side * 0.42));
  }
  add(root, merge(THREE, hoopGeo), hoopMat, { cast: false });
  add(root, merge(THREE, panels.map(([o, w, y0, y1]) => boxG(THREE, S.x + o, y0, S.z, w, y1 - y0, 0.8))), steel);

  // painted wall ads on the side walls that stand above their neighbours, along the route
  const pp = world.pathPoints;
  const segDist = (x, z) => { let d = Infinity; for (let i = 0; i < pp.length - 1; i++) { const a = pp[i], b = pp[i + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz; const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2)); d = Math.min(d, Math.hypot(x - a.x - t * dx, z - a.z - t * dz)); } return d; };
  const blocks = world.buildings.filter((b) => b.kind === "block" && b.h > 16 && b.h < 60);
  const wall = [];
  for (const b of blocks) {
    if (wall.length >= 26 || segDist(b.x, b.z) > 60 || rand() < 0.5) continue;
    for (const [nx, nz] of [[1, 0], [-1, 0]]) {
      const fx = b.x + nx * (b.w / 2), fz = b.z;
      // what stands next to this side wall, and how high
      const nb = world.groundHeight(fx + nx * 1.5, fz);
      const free = b.h - Math.max(nb, 4);
      if (free < 9 || b.d < 12) continue;
      const w = Math.min(b.d - 3, 16), h = Math.min(free - 1.5, w / 2);
      if (h < 6) continue;
      const g = cellUV(new THREE.PlaneGeometry(w, h), Math.floor(rand() * 16));
      g.rotateY(nx > 0 ? Math.PI / 2 : -Math.PI / 2).translate(fx + nx * 0.08, b.h - 1 - h / 2, fz);
      wall.push(g);
      break;
    }
  }
  add(root, merge(THREE, wall), faceMat, { cast: false });
}

// ------------------------------------------------------------ Fisherman's Wharf: pier, ship, the bread bowl, sea lions
function crustTex(THREE) {
  return canvasTex(THREE, 512, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, "#c98a3f"); grd.addColorStop(0.6, "#a8652a"); grd.addColorStop(1, "#7a4420"); g.fillStyle = grd; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? "90,50,20" : "235,190,120"},${0.08 + Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 4, 2); }
    // flour dusting near the top and the baker's scoring
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(250,245,235,${Math.random() * 0.5})`; g.fillRect(Math.random() * w, Math.random() * h * 0.35, 2, 2); }
  }, true);
}
function drawWharf({ THREE, root, updaters, night }) {
  // Hyde Street Pier: timber deck on piles
  const plank = canvasTex(THREE, 64, 64, (g, w, h) => { g.fillStyle = "#8a6a4a"; g.fillRect(0, 0, w, h); g.fillStyle = "rgba(40,25,10,0.35)"; for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 1.5, h); }, true);
  const P = PIER;
  add(root, tiledBox(THREE, (P.x0 + P.x1) / 2, 0, (P.z0 + P.z1) / 2, P.x1 - P.x0, P.h, P.z1 - P.z0, 4, 4), mat(THREE, { map: plank, roughness: 0.95 }));
  // the tall ship: a black hull, three masts with yards and furled sails
  const ship = [], spars = [];
  const SZ = (SHIP.z0 + SHIP.z1) / 2, SL = SHIP.z1 - SHIP.z0;
  ship.push(boxG(THREE, SHIP.x, 0, SZ, SHIP.w, SHIP.h, SL - 8));
  ship.push(new THREE.CylinderGeometry(0.1, SHIP.w / 2, 8, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 1).rotateX(-Math.PI / 2).translate(SHIP.x, SHIP.h / 2, SHIP.z0 + 4).toNonIndexed());
  add(root, merge(THREE, ship), mat(THREE, { color: 0x1d1f22 }));
  add(root, boxG(THREE, SHIP.x, SHIP.h - 1.2, SZ, SHIP.w + 0.1, 0.8, SL - 8.1), mat(THREE, { color: 0xe8e2d2 }), { cast: false });
  for (const [z, h] of SHIP.masts) {
    spars.push(boxG(THREE, SHIP.x, SHIP.h, z, 0.6, h - SHIP.h, 0.6));
    for (let k = 0; k < 4; k++) spars.push(boxG(THREE, SHIP.x, SHIP.h + 10 + k * (h - SHIP.h - 12) / 4, z, 13 - k * 2, 0.35, 0.35));
  }
  add(root, merge(THREE, spars), mat(THREE, { color: 0x5a4532 }));
  const rig = [];
  for (const [z, h] of SHIP.masts) for (const s of [-1, 1]) rig.push(new THREE.Vector3(SHIP.x + s * 5, SHIP.h, z + 4), new THREE.Vector3(SHIP.x, h, z));
  root.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(rig), new THREE.LineBasicMaterial({ color: 0x2a2520 })));

  // the giant sourdough bread bowl of clam chowder, its lid lifted by the steam
  const B = BOWL, crust = crustTex(THREE);
  const prof = [];
  for (let i = 0; i <= 16; i++) { const a = (i / 16) * Math.PI / 2; prof.push(new THREE.Vector2(B.r * 0.55 + Math.sin(a) * B.r * 0.45, B.base + (1 - Math.cos(a)) * 0 + (i / 16) * (B.rim - B.base))); }
  // a rounded loaf: bulge outward then curl in at the rim
  const lathe = [];
  for (let i = 0; i <= 20; i++) { const t = i / 20; lathe.push(new THREE.Vector2(B.r * (0.62 + 0.38 * Math.sin(Math.PI * (0.15 + 0.7 * t))) , B.base + t * (B.rim - B.base))); }
  lathe.push(new THREE.Vector2(B.r * 0.82, B.rim + 0.6), new THREE.Vector2(B.r * 0.74, B.rim - 0.2));
  void prof;
  crust.repeat.set(3, 1);
  add(root, new THREE.LatheGeometry(lathe, 48).translate(B.x, 0, B.z), mat(THREE, { map: crust, roughness: 0.9, side: THREE.DoubleSide }));
  // chowder: cream with clams, potatoes and parsley
  const chow = canvasTex(THREE, 256, 256, (g, w, h) => {
    g.fillStyle = "#efe3c6"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 140; i++) { g.fillStyle = ["#d9c08f", "#f7f0dc", "#c9b07c"][i % 3]; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 6 + Math.random() * 6, 4 + Math.random() * 4, Math.random() * 3, 0, 7); g.fill(); }
    for (let i = 0; i < 260; i++) { g.fillStyle = "#4f8a3a"; g.fillRect(Math.random() * w, Math.random() * h, 3, 2); }
  });
  add(root, new THREE.CircleGeometry(B.r * 0.76, 40).rotateX(-Math.PI / 2).translate(B.x, B.rim - 1.4, B.z), mat(THREE, { map: chow, roughness: 0.4, emissive: 0x2a1f10 }), { cast: false });
  // the lid: a crusty dome, bobbing on the steam (inside its solid, 32.5-38.5 m)
  const lidPts = [];
  for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI / 2; lidPts.push(new THREE.Vector2(Math.cos(a) * B.lidR * 0.96 + 0.01, Math.sin(a) * 5.5)); }
  const lid = new THREE.Mesh(new THREE.LatheGeometry(lidPts.reverse(), 40), mat(THREE, { map: crust, roughness: 0.9, side: THREE.DoubleSide }));
  lid.castShadow = true; root.add(lid);
  const under = new THREE.Mesh(new THREE.CircleGeometry(B.lidR * 0.96, 40).rotateX(Math.PI / 2), mat(THREE, { color: 0xf1e6cc }));
  lid.add(under);
  // steam: soft white puffs rising out of the bowl past the lid
  const puff = cloudTex(THREE, 77);
  const steam = [];
  for (let i = 0; i < 18; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, opacity: 0.5, color: 0xffffff }));
    root.add(sp); steam.push({ sp, t: i / 18, a: (i * 2.4) % (Math.PI * 2) });
  }
  updaters.push((dt, t) => {
    lid.position.set(B.x, B.lidY0 + 0.6 + 0.5 * (1 + Math.sin(t * 1.7)) , B.z);
    lid.rotation.z = 0.04 * Math.sin(t * 1.3); lid.rotation.x = 0.03 * Math.sin(t * 1.1 + 1);
    for (const s of steam) {
      s.t = (s.t + dt * 0.12) % 1;
      const r = B.r * (0.75 + 0.4 * s.t), y = B.rim + s.t * 34, k = Math.sin(s.t * Math.PI);
      // puffs leave the bowl round the lid's edge
      s.sp.position.set(B.x + Math.cos(s.a + s.t) * r, y, B.z + Math.sin(s.a + s.t) * r);
      s.sp.scale.setScalar(8 + s.t * 16);
      s.sp.material.opacity = 0.55 * k;
    }
  });
  // a sign on the pier
  const signTex = canvasTex(THREE, 512, 128, (g, w, h) => { g.fillStyle = "#1f4e6b"; g.fillRect(0, 0, w, h); g.fillStyle = "#f6e7c1"; g.textAlign = "center"; g.font = `900 44px "IBM Plex Sans Condensed", Arial, sans-serif`; g.fillText("WORLD'S BIGGEST CHOWDER", w / 2, 56); g.font = `700 30px "IBM Plex Sans Condensed", Arial, sans-serif`; g.fillText("CAREFUL: HOT", w / 2, 100); });
  add(root, new THREE.PlaneGeometry(10, 2.5).translate(B.x, PIER.h + 3, B.z + B.r + 4), mat(THREE, { map: signTex, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: night ? 0.8 : 0.1 }), { cast: false });
  add(root, merge(THREE, [boxG(THREE, B.x - 4.5, PIER.h, B.z + B.r + 4, 0.25, 3, 0.25), boxG(THREE, B.x + 4.5, PIER.h, B.z + B.r + 4, 0.25, 3, 0.25)]), mat(THREE, { color: 0x333333 }));

  // Pier 39's floating docks and its sea lions (they bark; here they just bask)
  const docks = [];
  for (const [x, z] of SEA_LION_DOCKS) docks.push(boxG(THREE, x, 0, z, 9, 0.7, 5));
  add(root, merge(THREE, docks), mat(THREE, { color: 0x8b7d66 }));
  add(root, merge(THREE, PIER39.map(([x0, x1, z0, z1]) => tiledBox(THREE, (x0 + x1) / 2, 0, (z0 + z1) / 2, x1 - x0, 2.6, z1 - z0, 4, 4))), mat(THREE, { map: plank }));
  const lions = [];
  let s = 39; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (const [x, z] of SEA_LION_DOCKS) for (let k = 0; k < 6; k++) lions.push([x - 3.5 + r() * 7, z - 1.8 + r() * 3.6, r() * 6.28, 0.8 + r() * 0.5]);
  const lion = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 6).scale(1.2, 0.45, 0.45), mat(THREE, { color: 0x5a4632, roughness: 0.5 }), lions.length);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S3 = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  lions.forEach(([x, z, a, k], i) => lion.setMatrixAt(i, M.compose(V.set(x, 0.9, z), Q.setFromAxisAngle(Y, a), S3.set(k, k, k))));
  root.add(lion);
  updaters.push((dt, t) => {
    // the odd one lifts its head
    lions.forEach(([x, z, a, k], i) => { if (i % 5) return; const up = Math.max(0, Math.sin(t * 0.9 + i)) * 0.35; lion.setMatrixAt(i, M.compose(V.set(x, 0.9 + up, z), Q.setFromAxisAngle(Y, a), S3.set(k, k, k))); });
    lion.instanceMatrix.needsUpdate = true;
  });
}

// ------------------------------------------------------------ downtown and the bay's landmarks
function windowsTex(THREE, wall, glass, cols, rows, tile = 128) {
  return canvasTex(THREE, tile, tile, (g, w, h) => {
    g.fillStyle = wall; g.fillRect(0, 0, w, h);
    g.fillStyle = glass;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) g.fillRect((c + 0.22) * (w / cols), (r + 0.25) * (h / rows), (w / cols) * 0.56, (h / rows) * 0.5);
    g.fillStyle = wall; g.fillRect(0, 0, 6, 6);
  }, true);
}
function drawDowntown({ THREE, root, updaters, night }) {
  // the Transamerica Pyramid: crushed-quartz white, a window per bay, wings, the aluminium spire
  const T = TRANSAMERICA;
  const tw = canvasTex(THREE, 64, 64, (g, w, h) => { g.fillStyle = "#f3f1ea"; g.fillRect(0, 0, w, h); g.fillStyle = "#6d7a86"; for (const x of [6, 22, 38, 54]) for (const y of [8, 40]) g.fillRect(x, y, 6, 14); g.fillStyle = "#f3f1ea"; g.fillRect(0, 0, 4, 4); }, true);
  tw.repeat.set(12, 24);
  const rB = T.base / Math.SQRT2, rTop = (T.base / 2) * (1 - T.roof / T.h) * Math.SQRT2;
  const body = new THREE.CylinderGeometry(rTop, rB, T.roof, 4, 1).rotateY(Math.PI / 4).translate(T.x, T.roof / 2, T.z);
  add(root, body, mat(THREE, { map: tw, roughness: 0.7, flatShading: true }));
  add(root, new THREE.CylinderGeometry(0, rTop, T.h - T.roof, 4, 1).rotateY(Math.PI / 4).translate(T.x, T.roof + (T.h - T.roof) / 2, T.z), mat(THREE, { color: 0xd8dbe0, metalness: 0.8, roughness: 0.3, flatShading: true }));
  const half = (T.base / 2) * (1 - T.wingY0 / T.h);
  const ww = windowsTex(THREE, "#f1efe8", "#56636e", 2, 4);
  add(root, merge(THREE, [-1, 1].map((s) => tiledBox(THREE, T.x + s * (half - 4.3), T.wingY0, T.z, 8.6, T.roof + 3 - T.wingY0, T.wingD, 4, 14))), mat(THREE, { map: ww }));
  // its dark glass ground floor
  add(root, new THREE.CylinderGeometry(rB * 0.97, rB * 0.99, 5, 4, 1).rotateY(Math.PI / 4).translate(T.x, 2.5, T.z), mat(THREE, { color: 0x2c3540, roughness: 0.3, metalness: 0.4 }));
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.8, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3020 }));
  beacon.position.set(T.x, T.h + 0.5, T.z); root.add(beacon);
  updaters.push((dt, t) => { beacon.visible = Math.sin(t * 2) > -0.2; });
  // the redwood grove at its foot
  const reds = LANDMARKS.filter((l) => l.kind === "sf-redwood");
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.7, 1, 7).translate(0, 0.5, 0), mat(THREE, { color: 0x6b3f2a }), reds.length);
  const crowns = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 9).translate(0, 0.5, 0), mat(THREE, { color: 0x2f4f2c, flatShading: true }), reds.length);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3();
  reds.forEach((b, i) => { trunks.setMatrixAt(i, M.compose(V.set(b.x, 0, b.z), Q, S.set(1, b.h * 0.5, 1))); crowns.setMatrixAt(i, M.compose(V.set(b.x, 5, b.z), Q, S.set(2.4, b.h - 5, 2.4))); });
  trunks.castShadow = crowns.castShadow = true;
  root.add(trunks, crowns);

  // the tallest tower: a rounded square that tapers a little, a lattice crown
  const K = SKY_TOWER, hw = K.w / 2;
  const sh = new THREE.Shape(), r = 5;
  sh.moveTo(-hw + r, -hw); sh.lineTo(hw - r, -hw); sh.quadraticCurveTo(hw, -hw, hw, -hw + r); sh.lineTo(hw, hw - r); sh.quadraticCurveTo(hw, hw, hw - r, hw); sh.lineTo(-hw + r, hw); sh.quadraticCurveTo(-hw, hw, -hw, hw - r); sh.lineTo(-hw, -hw + r); sh.quadraticCurveTo(-hw, -hw, -hw + r, -hw);
  const tower = new THREE.ExtrudeGeometry(sh, { depth: K.h - K.crown, bevelEnabled: false, curveSegments: 6 }).rotateX(-Math.PI / 2);
  const tp = tower.attributes.position;
  for (let i = 0; i < tp.count; i++) { const k = 1 - 0.12 * (tp.getY(i) / (K.h - K.crown)); tp.setX(i, tp.getX(i) * k); tp.setZ(i, tp.getZ(i) * k); }
  tower.computeVertexNormals();
  const bands = canvasTex(THREE, 64, 64, (g, w, h) => { g.fillStyle = "#c9cfd6"; g.fillRect(0, 0, w, h); g.fillStyle = "#7d8c99"; for (let y = 0; y < h; y += 8) g.fillRect(0, y + 2, w, 4); }, true);
  const tuv = tower.attributes.uv; for (let i = 0; i < tuv.count; i++) tuv.setXY(i, tp.getX(i) / 8, tp.getY(i) / 8);
  add(root, tower.translate(K.x, 0, K.z), mat(THREE, { map: bands, roughness: 0.35, metalness: 0.5 }));
  const fins = [];
  const top = K.h - K.crown, cr = hw * 0.88;
  for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; fins.push(boxG(THREE, K.x + Math.cos(a) * cr * Math.SQRT1_2 * 1.25, top, K.z + Math.sin(a) * cr * Math.SQRT1_2 * 1.25, 0.6, K.crown * (0.75 + 0.25 * Math.cos(a * 2) ** 2), 0.6)); }
  add(root, merge(THREE, fins), mat(THREE, { color: 0xdfe3e8, metalness: 0.6, roughness: 0.3, emissive: night ? 0xfff2d0 : 0x000000 }));

  // the Ferry Building: a long shed and its clock tower, on the Embarcadero
  const F = FERRY;
  const fwin = canvasTex(THREE, 128, 64, (g, w, h) => { g.fillStyle = "#e6e0d2"; g.fillRect(0, 0, w, h); g.fillStyle = "#4a5866"; for (let x = 8; x < w; x += 32) { g.fillRect(x, 26, 16, 26); g.beginPath(); g.arc(x + 8, 26, 8, Math.PI, 0); g.fill(); } g.fillStyle = "#e6e0d2"; g.fillRect(0, 0, 6, 6); }, true);
  add(root, tiledBox(THREE, F.x, 0, (F.z0 + F.z1) / 2, F.w, F.h, F.z1 - F.z0, 12, 8), mat(THREE, { map: fwin }));
  add(root, boxG(THREE, F.x, F.h, (F.z0 + F.z1) / 2, F.w - 4, 2, F.z1 - F.z0 - 2), mat(THREE, { color: 0x7c8a8e }));
  const clock = canvasTex(THREE, 128, 128, (g, w, h) => { g.fillStyle = "#e6e0d2"; g.fillRect(0, 0, w, h); g.fillStyle = "#f8f5ea"; g.beginPath(); g.arc(64, 64, 46, 0, 7); g.fill(); g.strokeStyle = "#222"; g.lineWidth = 4; g.stroke(); g.beginPath(); g.moveTo(64, 64); g.lineTo(64, 28); g.moveTo(64, 64); g.lineTo(88, 72); g.stroke(); });
  const fz = F.tower.z, tw2 = F.tower.w;
  add(root, merge(THREE, [boxG(THREE, F.x, 0, fz, tw2, F.tower.h - 26, tw2), boxG(THREE, F.x, F.tower.h - 26, fz, tw2 - 2, 10, tw2 - 2), boxG(THREE, F.x, F.tower.h - 16, fz, tw2 - 4, 8, tw2 - 4)]), mat(THREE, { color: 0xe6e0d2 }));
  for (const [rx, rz, ry] of [[0, 1, 0], [0, -1, Math.PI], [1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2]]) add(root, new THREE.PlaneGeometry(9, 9).rotateY(ry).translate(F.x + rx * (tw2 / 2 - 0.9), F.tower.h - 21, fz + rz * (tw2 / 2 - 0.9)), mat(THREE, { map: clock }), { cast: false });
  add(root, new THREE.ConeGeometry((tw2 - 4) * 0.72, 8, 4).rotateY(Math.PI / 4).translate(F.x, F.tower.h - 4, fz), mat(THREE, { color: 0x8a9a96 }));

  // Saints Peter and Paul, white, two spires, facing Washington Square
  const C = CHURCH, white = mat(THREE, { color: 0xf1ede2 });
  add(root, merge(THREE, [boxG(THREE, C.x, 0, C.z, C.w, C.h, C.d)].concat(C.spires.flatMap(([x, z]) => [boxG(THREE, x, 0, z, C.spireW, C.spireH - 8, C.spireW), new THREE.ConeGeometry(C.spireW * 0.62, 8, 4).rotateY(Math.PI / 4).translate(x, C.spireH - 4, z).toNonIndexed()]))), white);
  const rose = canvasTex(THREE, 128, 128, (g) => { g.fillStyle = "#f1ede2"; g.fillRect(0, 0, 128, 128); g.fillStyle = "#4a6a9a"; g.beginPath(); g.arc(64, 40, 24, 0, 7); g.fill(); g.fillStyle = "#3a3330"; g.fillRect(48, 82, 32, 46); g.beginPath(); g.arc(64, 82, 16, Math.PI, 0); g.fill(); });
  add(root, new THREE.PlaneGeometry(C.w - 2 * C.spireW, C.h).translate(C.x, C.h / 2, C.z + C.d / 2 + 0.05), mat(THREE, { map: rose }), { cast: false });

  // the Palace of Fine Arts: a salmon rotunda, a colonnade and the lagoon
  const R = PALACE.rot, ochre = mat(THREE, { color: 0xd9a27e, roughness: 0.9 });
  add(root, new THREE.CylinderGeometry(R.r * 0.95, R.r, R.h * 0.5, 8).rotateY(Math.PI / 8).translate(R.x, R.h * 0.25, R.z), ochre);
  add(root, new THREE.SphereGeometry(R.r * 0.86, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.15, 1).translate(R.x, R.h * 0.5, R.z), mat(THREE, { color: 0xc98f6a, roughness: 0.8 }));
  const cols = [];
  for (const [x, z] of COLONNADE) { for (const [ox, oz] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) cols.push(new THREE.CylinderGeometry(0.45, 0.5, 13, 8).translate(x + ox, 6.5, z + oz).toNonIndexed()); cols.push(boxG(THREE, x, 13, z, 4, 2, 4)); }
  add(root, merge(THREE, cols), ochre);
  add(root, new THREE.PlaneGeometry(PALACE.x1 - PALACE.x0 - 50, PALACE.z1 - PALACE.z0 - 8).rotateX(-Math.PI / 2).translate((PALACE.x0 + PALACE.x1) / 2 - 24, 0.14, (PALACE.z0 + PALACE.z1) / 2 + 6), mat(THREE, { color: 0x4f7f74, roughness: 0.15, metalness: 0.2 }), { cast: false });

  // Alcatraz: the rock, the cellhouse, the lighthouse and the water tower
  const A = ALCATRAZ;
  const rock = canvasTex(THREE, 64, 64, (g, w, h) => { g.fillStyle = "#857a64"; g.fillRect(0, 0, w, h); for (let i = 0; i < 200; i++) { g.fillStyle = Math.random() < 0.5 ? "rgba(70,90,50,0.5)" : "rgba(60,50,40,0.4)"; g.fillRect(Math.random() * w, Math.random() * h, 4, 3); } }, true);
  const isl = LANDMARKS.filter((l) => l.kind === "sf-alcatraz");
  add(root, merge(THREE, isl.map((b) => tiledBox(THREE, b.x, 0, b.z, b.w, b.h, b.d, 12, 12))), mat(THREE, { map: rock }));
  const cellhouse = LANDMARKS.find((l) => l.kind === "sf-alcatraz-cellhouse");
  add(root, tiledBox(THREE, cellhouse.x, 17, cellhouse.z, cellhouse.w, cellhouse.h - 17, cellhouse.d, 10, 6), mat(THREE, { map: windowsTex(THREE, "#d9d2bf", "#4a4f55", 3, 2) }));
  const lh = LANDMARKS.find((l) => l.kind === "sf-alcatraz-light"), wt = LANDMARKS.find((l) => l.kind === "sf-alcatraz-tower");
  add(root, merge(THREE, [new THREE.CylinderGeometry(1.4, 1.9, lh.h - 17, 10).translate(lh.x, 17 + (lh.h - 17) / 2, lh.z).toNonIndexed(), boxG(THREE, wt.x, wt.h - 9, wt.z, wt.w, 9, wt.d)]), white);
  add(root, merge(THREE, [-1, 1].flatMap((s) => [-1, 1].map((t) => boxG(THREE, wt.x + s * 2.6, 10, wt.z + t * 2.6, 0.4, wt.h - 19, 0.4)))), mat(THREE, { color: 0x555555 }));

  // a giant fortune cookie in Chinatown (its fortune is about your ESCs):
  // a disc folded in half, its fold bent round so the two corners curl in
  const FC = FORTUNE, RC = 10;
  const NR = 12, NP = 72, pos = [], idx = [];
  const lift = (55 * Math.PI) / 180, Rb = RC * 0.75;
  for (let i = 0; i <= NR; i++) for (let j = 0; j <= NP; j++) {
    const rho = i / NR, phi = (j / NP) * Math.PI * 2;
    const x = RC * rho * Math.cos(phi), zt = RC * rho * Math.sin(phi), sgn = Math.sign(zt) || 1;
    // fold the disc along its x diameter (a taco), the halves puffed a little
    let y = Math.abs(zt) * Math.sin(lift) + 0.14 * RC * Math.sin(Math.PI * rho) * (1 - Math.abs(Math.cos(phi)));
    const z = sgn * Math.abs(zt) * Math.cos(lift);
    // then bend the fold down round an axis below it, so the corners curl in
    const al = x / Rb;
    pos.push((Rb + y) * Math.sin(al), (Rb + y) * Math.cos(al) - Rb, z);
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NP; j++) { const k = i * (NP + 1) + j; idx.push(k, k + NP + 1, k + 1, k + 1, k + NP + 1, k + NP + 2); }
  const cg = new THREE.BufferGeometry();
  cg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); cg.setIndex(idx); cg.computeVertexNormals();
  cg.computeBoundingBox();
  const bb = cg.boundingBox, sc = Math.min(FC.w / (bb.max.x - bb.min.x), FC.d / (bb.max.z - bb.min.z), FC.h / (bb.max.y - bb.min.y)) * 0.97;
  cg.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2).scale(sc, sc, sc).rotateY(-0.5).translate(FC.x, 0, FC.z);
  const cookieTex = canvasTex(THREE, 128, 128, (g, w, h) => { const grd = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.7); grd.addColorStop(0, "#f0c070"); grd.addColorStop(1, "#c98a3a"); g.fillStyle = grd; g.fillRect(0, 0, w, h); for (let i = 0; i < 300; i++) { g.fillStyle = "rgba(150,90,30,0.15)"; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } });
  const uvs = new Float32Array((pos.length / 3) * 2); for (let k = 0; k < uvs.length; k++) uvs[k] = (k % 7) / 7;
  cg.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  add(root, cg, mat(THREE, { color: 0xe7ae5a, map: cookieTex, roughness: 0.6, side: THREE.DoubleSide }));
  const fortune = canvasTex(THREE, 96, 512, (g, w, h) => { g.fillStyle = "#fbf8f0"; g.fillRect(0, 0, w, h); g.save(); g.translate(w / 2, h / 2); g.rotate(-Math.PI / 2); g.fillStyle = "#b8282b"; g.textAlign = "center"; g.font = `700 40px "IBM Plex Sans Condensed", Georgia, serif`; g.fillText("A COOL ESC IS A HAPPY ESC", 0, 14); g.restore(); });
  add(root, new THREE.PlaneGeometry(3.4, 22).rotateX(-Math.PI / 2).rotateZ(0.35).rotateY(-0.5).translate(FC.x, FC.h * 0.45, FC.z), mat(THREE, { map: fortune, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: fortune, emissiveIntensity: 0.25 }), { cast: false });
}

// ------------------------------------------------------------ parks and trees
function drawParks({ THREE, root, world, rand }) {
  const lawn = mat(THREE, { color: 0x6f9a4f, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1.2 });
  const flat = (x0, x1, z0, z1, y = 0.09) => new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  const W = WASHINGTON_SQ;
  add(root, merge(THREE, [flat(ALAMO.x0, ALAMO.x1, ALAMO.z0, ALAMO.z1), flat(W.x0, W.x1, W.z0, W.z1), flat(REDWOODS.x0, REDWOODS.x1, REDWOODS.z0, REDWOODS.z1), flat(-900, PRESIDIO_BLUFF.x1 + 6, SHORE_Z, 400, 0.08)]), lawn, { cast: false });
  // paths across Alamo Square
  add(root, merge(THREE, [flat(-60, -50, ALAMO.z0, ALAMO.z1, 0.1), flat(ALAMO.x0, ALAMO.x1, -5, 5, 0.1)]), mat(THREE, { color: 0xcfc6b1, polygonOffset: true, polygonOffsetFactor: -1.4 }), { cast: false });
  // trees: Monterey cypress and eucalyptus in the parks and the Presidio, kept off the route and the pads
  const pp = world.pathPoints;
  const lane = (x, z) => { for (let i = 0; i < pp.length - 1; i++) { const a = pp[i], b = pp[i + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz; const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2)); if (Math.hypot(x - a.x - t * dx, z - a.z - t * dz) < 16) return true; } return false; };
  const solidAt = (x, z) => world.groundHeight(x, z) > 0.5;
  const spots = [];
  const scatter = (x0, x1, z0, z1, n, y = () => 0, s = [0.8, 1.3]) => {
    for (let i = 0; i < n; i++) {
      const x = x0 + rand() * (x1 - x0), z = z0 + rand() * (z1 - z0);
      if (lane(x, z) || Math.hypot(x - world.start.x, z - world.start.z) < 20 || Math.hypot(x - world.finish.x, z - world.finish.z) < 30) continue;
      if (y() === 0 && solidAt(x, z)) continue;
      spots.push([x, y(), z, s[0] + rand() * (s[1] - s[0])]);
    }
  };
  scatter(ALAMO.x0 + 4, ALAMO.x1 - 4, ALAMO.z0 + 4, ALAMO.z1 - 4, 26);
  scatter(W.x0 + 4, W.x1 - 4, W.z0 + 4, W.z1 - 4, 14);
  scatter(-760, PRESIDIO_BLUFF.x1, SHORE_Z + 25, 300, 520, () => 0, [0.9, 1.6]);
  const P = PRESIDIO_BLUFF;
  scatter(P.x0 + 4, P.x1 - 4, P.z0 + 4, P.z1 - 4, 90, () => P.h - 0.5, [0.9, 1.5]);
  const flatSpots = spots.filter(([x, y, z]) => y > 0 || !solidAt(x, z));
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.35, 4, 6).translate(0, 2, 0), mat(THREE, { color: 0x5a4332 }), flatSpots.length);
  const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(3, 0).scale(1.25, 0.8, 1.25).translate(0, 5.5, 0), mat(THREE, { flatShading: true, roughness: 0.9 }), flatSpots.length);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const base = new THREE.Color(0x4a6e3c);
  flatSpots.forEach(([x, y, z, s], i) => {
    Q.setFromAxisAngle(Y, rand() * 6.28);
    trunks.setMatrixAt(i, M.compose(V.set(x, y, z), Q, S.set(s, s, s))); crowns.setMatrixAt(i, M.compose(V.set(x, y, z), Q, S.set(s, s * (0.8 + rand() * 0.5), s)));
    crowns.setColorAt(i, base.clone().offsetHSL((rand() - 0.5) * 0.05, 0, (rand() - 0.5) * 0.12));
  });
  trunks.castShadow = crowns.castShadow = true;
  root.add(trunks, crowns);
}
