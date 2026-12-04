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
// The parcel waits on the drone pad on the roof of a corner pharmacy at
// Steiner & Hayes (PHARMACY), across Hayes from the Painted Ladies. The
// city's own blocks (the lots the city generator lays out, and the
// Financial District's setback towers) are drawn by sf-city.js as San
// Francisco builds: bay-windowed flats in pastels, brick with fire
// escapes, Mission and Deco stucco, Deco terracotta towers.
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
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { drawSFCity } from "./sf-city.js";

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
// The Palace of Fine Arts (Bernard Maybeck, 1915) fills the block south
// of the Marina leg, facing it: the octagonal rotunda (paired Corinthian
// columns at its eight corners, an entablature, an attic of relief panels,
// a coffered dome and a lantern; real: 49 m, here 44 m) stands on the
// lagoon, and the peristyle's two curved wings of columns sweep round the
// water either side of it, crowned at intervals by flower boxes with a
// weeping woman at each corner. Angles are measured from +x towards +z
// (south) round the arc's centre on the Marina kerb.
export const PALACE = {
  x0: -210, x1: -120, z0: -442, z1: -383,
  rot: { x: -165, z: -403, r: 11, podium: 1.5, colTop: 18.8, entTop: 22.5, atticTop: 28, domeR: 10.8, domeH: 12.5, h: 44 },
  arc: { x: -165, z: -441, ri: 35.6, ro: 39.2, a0: 13, step: 3.2, n: 16, planters: [1, 7, 13], colTop: 11, entTop: 13.5, boxTop: 19.2 },
  lagoon: 32.5, apron: 16.5,
};
const DEG = Math.PI / 180;
const arcPt = (r, a) => [PALACE.arc.x + r * Math.cos(a * DEG), PALACE.arc.z + r * Math.sin(a * DEG)];
// the peristyle: two wings (east, and west mirrored), n column slots each,
// two rows (inner and outer radius); a flower box over slots k and k + 1
export const PERISTYLE = (() => {
  const A = PALACE.arc, wings = [], cols = [], planters = [];
  for (const s of [1, -1]) {
    const slots = Array.from({ length: A.n }, (_, k) => (s > 0 ? A.a0 + k * A.step : 180 - A.a0 - k * A.step));
    wings.push(slots);
    for (const a of slots) for (const r of [A.ri, A.ro]) cols.push({ x: arcPt(r, a)[0], z: arcPt(r, a)[1], a });
    for (const k of A.planters) { const a = (slots[k] + slots[k + 1]) / 2, [x, z] = arcPt((A.ri + A.ro) / 2, a); planters.push({ x, z, a }); }
  }
  return { wings, cols, planters };
})();
export const COLONNADE = PERISTYLE.cols.map((c) => [c.x, c.z]);
// the lagoon's shore: round the arc's centre, stopping short of the
// rotunda's stone apron (a polygon of [x, z], counter-clockwise seen from above)
export function lagoonShore() {
  const A = PALACE.arc, R = PALACE.rot, D = R.z - A.z, pts = [];
  for (let a = 6; a <= 174.001; a += 1.5) {
    const c = Math.cos(a * DEG), s = Math.sin(a * DEG), perp = Math.abs(D * c);
    let r = PALACE.lagoon;
    if (perp < PALACE.apron) r = Math.min(r, D * s - Math.sqrt(PALACE.apron ** 2 - perp ** 2));
    pts.push([A.x + r * c, A.z + r * s]);
  }
  return pts;
}
// the rotunda's column groups: at each corner of the octagon (22.5 + 45k
// degrees), two columns 1.65x the peristyle's (17.3 m) and a pier behind
export const ROTUNDA_COL_SCALE = 1.65;
const ROTUNDA_COL_PAD = 0.68 * ROTUNDA_COL_SCALE;    // half the plinth
export const ROTUNDA_GROUPS = Array.from({ length: 8 }, (_, k) => {
  const R = PALACE.rot, c = 22.5 + 45 * k, at = (r, a) => [R.x + r * Math.cos(a * DEG), R.z + r * Math.sin(a * DEG)];
  return { a: c, cols: [at(R.r, c - 6.3), at(R.r, c + 6.3)], pier: at(9.4, c) };
});
export const ALCATRAZ = { x: 130, z: -1080 };
export const PIER39 = [[395, 415, -560, SHORE_Z]];                           // x0, x1, z0, z1
export const SEA_LION_DOCKS = [[372, -506], [383, -515], [371, -524], [384, -533]];
export const FORTUNE = { x: 476, z: -252, r: 9, tube: 4.2, w: 28, d: 24, h: 13.5 };   // a giant fortune cookie in Chinatown
export const CHINATOWN_PLAZA = { x0: 450, x1: 500, z0: -270, z1: -233 };
// The pickup: a corner pharmacy at Steiner & Hayes (an invented shop), the
// insulin cooler waiting on the drone pad on its roof. Its corner faces the
// intersection (south-west); the pad sits on the roof's north-west, so you
// lift off towards Steiner, the dock kiosk (the pharmacist's hatch) on the
// south-east. Inside the old corner plaza (x 10-50), so no city lot moves.
export const PHARMACY = {
  x0: 10.5, x1: 41, z0: -115, z1: -84, h: 12.2, parapet: 0.9,
  pad: { x: 19.5, z: -103.5, w: 13, t: 1.0 },                     // a raised deck on a steel frame, its top over the parapet
  dock: { x0: 32, x1: 38.5, z0: -95, z1: -88, h: 3.1 },
  sign: { x: 9.3, z: -97, w: 2.4, d: 0.4, y0: 4.6, y1: 11 },        // the blade sign, out over the pavement
};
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
box("sf-corner-plaza", 30, -100, 40, 34, 0);                       // Steiner & Hayes: the pharmacy's corner and its patio
box("sf-chinatown", (CHINATOWN_PLAZA.x0 + CHINATOWN_PLAZA.x1) / 2, (CHINATOWN_PLAZA.z0 + CHINATOWN_PLAZA.z1) / 2, CHINATOWN_PLAZA.x1 - CHINATOWN_PLAZA.x0, CHINATOWN_PLAZA.z1 - CHINATOWN_PLAZA.z0, 0);

// --- the pickup: a corner pharmacy at Steiner & Hayes with a drone pad on
// its flat roof (where the insulin cooler waits). Three storeys of cream
// stucco, a corner entrance, a parapet round the roof; the pad is a deck
// raised 1 m on a steel frame (over the parapet) on the roof's north-west, a
// dock kiosk on the south-east.
{
  const P = PHARMACY, cx = (P.x0 + P.x1) / 2, cz = (P.z0 + P.z1) / 2;
  box("sf-pharmacy", cx, cz, P.x1 - P.x0, P.z1 - P.z0, P.h);
  box("sf-drone-pad", P.pad.x, P.pad.z, P.pad.w, P.pad.w, P.h + P.pad.t, { y0: P.h });
  const K = P.dock;
  box("sf-pharmacy-dock", (K.x0 + K.x1) / 2, (K.z0 + K.z1) / 2, K.x1 - K.x0, K.z1 - K.z0, P.h + K.h, { y0: P.h });
  // the parapet: a low wall round the roof's edge (0.3 m thick)
  const T = 0.3, ph = P.h + P.parapet;
  box("sf-pharmacy-parapet", cx, P.z0 + T / 2, P.x1 - P.x0, T, ph, { y0: P.h });
  box("sf-pharmacy-parapet", cx, P.z1 - T / 2, P.x1 - P.x0, T, ph, { y0: P.h });
  box("sf-pharmacy-parapet", P.x0 + T / 2, cz, T, P.z1 - P.z0, ph, { y0: P.h });
  box("sf-pharmacy-parapet", P.x1 - T / 2, cz, T, P.z1 - P.z0, ph, { y0: P.h });
  // the blade sign over the pavement on Steiner (its bracket on the wall)
  const S = P.sign;
  box("sf-pharmacy-sign", S.x, S.z, S.w, S.d, S.y1, { y0: S.y0 });
}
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
}

// --- the Palace of Fine Arts. The rotunda is open under its entablature:
// fly in between the column groups at its corners, under the dome
{
  const R = PALACE.rot, A = PALACE.arc;
  // an octagon of inradius r (flat faces north, south, east, west): a cross and a square
  const oct = (kind, x, z, r, h, y0 = 0) => {
    const e = y0 > 0 ? { y0 } : {};
    for (const [w, d] of [[2 * r, 0.83 * r], [0.83 * r, 2 * r], [1.52 * r, 1.52 * r]]) box(kind, x, z, w, d, h, e);
  };
  const c8 = Math.cos(Math.PI / 8);
  const aabb = (kind, pts, pad, h, y0 = 0) => {
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    const x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, z0 = Math.min(...zs) - pad, z1 = Math.max(...zs) + pad;
    return box(kind, (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, h, y0 > 0 ? { y0 } : {});
  };
  // the podium's three steps (circumradius 15.2, 14.4, 13.6 m)
  [[15.2, 0.5], [14.4, 1.0], [13.6, R.podium]].forEach(([rc, h]) => oct("sf-rotunda", R.x, R.z, rc * c8, h));
  // eight column groups: two columns at each corner and a pier behind them
  for (const p of ROTUNDA_GROUPS) aabb("sf-rotunda", p.cols.concat([p.pier]), ROTUNDA_COL_PAD, R.colTop);
  // the entablature and the attic, then the dome in three steps, then the lantern
  oct("sf-rotunda", R.x, R.z, 12.9 * c8 + 0.4, R.atticTop, R.colTop);
  oct("sf-rotunda", R.x, R.z, R.domeR + 0.2, 34, R.atticTop);
  oct("sf-rotunda", R.x, R.z, 9.7, 38, 34);
  oct("sf-rotunda", R.x, R.z, 6.7, 40.4, 38);
  box("sf-rotunda", R.x, R.z, 5, 5, R.h, { y0: 40.4 });
  // the peristyle: each column (its square plinth turned to the arc), the
  // entablature over both rows in pieces (raised: clear under it), the flower boxes
  for (const c of PERISTYLE.cols) { const t = c.a * DEG, s = 0.68 * (Math.abs(Math.cos(t)) + Math.abs(Math.sin(t))); box("sf-peristyle", c.x, c.z, 2 * s, 2 * s, A.colTop); }
  for (const slots of PERISTYLE.wings) {
    const lo = Math.min(...slots), hi = Math.max(...slots);
    const cuts = [lo - 1.6].concat(slots.slice().sort((a, b) => a - b).slice(1).map((a) => a - A.step / 2), [hi + 1.6]);
    for (let i = 0; i < cuts.length - 1; i++) {
      const pts = [];
      for (const a of [cuts[i], cuts[i + 1], (cuts[i] + cuts[i + 1]) / 2]) for (const r of [A.ri - 0.8, A.ro + 0.8]) pts.push(arcPt(r, a));
      aabb("sf-peristyle", pts, 0, A.entTop, A.colTop);
    }
  }
  for (const p of PERISTYLE.planters) {
    const t = p.a * DEG, ct = Math.cos(t), st = Math.sin(t), pts = [];
    for (const u of [-3.1, 3.1]) for (const v of [-2.8, 2.8]) pts.push([p.x + v * ct - u * st, p.z + v * st + u * ct]);
    aabb("sf-peristyle", pts, 0, A.boxTop, A.entTop);
  }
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
        const bw = w - 0.5, bd = b - a - 0.5;
        // the tall ones step back as they rise (1920s setback towers, the
        // Russ and Shell Buildings): a full-lot base, then a narrower shaft,
        // then on the tallest a crown, each its own solid
        const inset = Math.min(3, (Math.min(bw, bd) - 14) / 2);
        if (h >= 70 && inset >= 1.5) {
          const h1 = Math.max(46, Math.round(h * 0.52));
          box("block", cx, cz, bw, bd, h1);
          const inset2 = Math.min(2.5, (Math.min(bw, bd) - 2 * inset - 10) / 2);
          if (h >= 110 && inset2 >= 1.5) {
            const h2 = Math.round(h * 0.82);
            box("block", cx, cz, bw - 2 * inset, bd - 2 * inset, h2);
            box("block", cx, cz, bw - 2 * inset - 2 * inset2, bd - 2 * inset - 2 * inset2, h);
          } else box("block", cx, cz, bw - 2 * inset, bd - 2 * inset, h);
        } else box("block", cx, cz, bw, bd, h);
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
  env: { parkColor: 0x6f9152, plazaColor: 0xc4bfb3, clouds: 6, maxCars: 200, ownBlocks: true },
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

function decorate({ THREE, root, world, map, rand, night, updaters, quality, renderer }) {
  const low = quality === "low";
  THREE_MESH = THREE.Mesh;
  const ctx = { THREE, root, world, map, rand, night, updaters, low, renderer, wind: makeWind(windSpec(null, map), world) };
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
  drawPalace(ctx);
  drawSFCity({ ...ctx, pharmacy: PHARMACY, hillHouses: HILL_HOUSES, victorians: VICTORIANS });   // the city blocks and the pickup's pharmacy (env.ownBlocks): flats with bay windows, brick, stucco, Deco towers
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
  // its faces: one texture the cliff's full height (64 m of it a tile):
  // scrub and cypress hanging over the rim, layered serpentine and
  // sandstone, cracks with ivy down them, scrub along the foot (it was a
  // uniform speckle on a sheer box, which read as a giant crate)
  const rock = canvasTex(THREE, 512, 256, (g, w, h) => {
    let sd = 52; const rn = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, "#77705a"); grd.addColorStop(0.55, "#6d6a58"); grd.addColorStop(1, "#5a5546"); g.fillStyle = grd; g.fillRect(0, 0, w, h);
    for (let y = 30; y < h - 16;) {                                        // strata
      const t = 5 + rn() * 14, c = rn() < 0.5 ? `rgba(150,138,104,${0.25 + rn() * 0.25})` : `rgba(78,92,80,${0.2 + rn() * 0.25})`, a = rn() * 6, f = 0.01 + rn() * 0.02;
      g.fillStyle = c; g.beginPath(); g.moveTo(0, y + Math.sin(a) * 3);
      for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(a + x * f) * 3);
      for (let x = w; x >= 0; x -= 16) g.lineTo(x, y + t + Math.sin(a + 1 + x * f) * 3);
      g.fill(); g.fillStyle = "rgba(40,36,28,0.35)"; g.fillRect(0, y + t - 1, w, 1.5); y += t + 2 + rn() * 6;
    }
    for (let i = 0; i < 16; i++) {                                         // cracks, some with ivy
      let x = rn() * w, y = 20 + rn() * 60; const len = 40 + rn() * 120, ivy = rn() < 0.45;
      g.strokeStyle = "rgba(34,30,24,0.38)"; g.lineWidth = 0.8 + rn(); g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < len; k += 8) { x += (rn() - 0.5) * 6; y += 8; g.lineTo(x, y); if (ivy && rn() < 0.6) { g.fillStyle = rn() < 0.5 ? "#4b6a37" : "#3c5a2e"; g.fillRect(x - 3 - rn() * 3, y - 4, 4 + rn() * 6, 5 + rn() * 4); } }
      g.stroke();
    }
    const blob = (y0, y1, n) => { for (let i = 0; i < n; i++) { const x = rn() * w, y = y0 + rn() * (y1 - y0), r = 4 + rn() * 9; g.fillStyle = ["#4f6b3a", "#3e5a2f", "#5d7a42", "#46623a"][Math.floor(rn() * 4)]; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } };
    blob(0, 14, 160); blob(10, 34, 70);                                    // the rim's scrub
    blob(h - 18, h, 120);                                                  // scrub at the foot
  }, true);
  add(root, tiledBox(THREE, (P.x0 + P.x1) / 2, 0, (P.z0 + P.z1) / 2, P.x1 - P.x0, P.h - 0.6, P.z1 - P.z0, 64, P.h - 0.6), mat(THREE, { map: rock, roughness: 1 }));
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
  sock(PHARMACY.x1 - 1.2, PHARMACY.z0 + 1.2, PHARMACY.h, 4.5);   // on the pharmacy's roof, by its drone pad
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

  // houses: drawn with the rest of the city's flats (sf-city.js: bays,
  // cornices, garages at the street); here their back gardens on terraces
  const gardens = [], lawns = [], shrubs = [];
  for (const h of HILL_HOUSES) {
    const G = h.garden;
    if (G.top > 0.4) { gardens.push(tiledBox(THREE, h.x, h.base - 0.5, G.z, h.w + 0.2, G.top - h.base + 0.5, G.d, 3, 1.2)); lawns.push(new THREE.PlaneGeometry(h.w, G.d).rotateX(-Math.PI / 2).translate(h.x, G.top + 0.02, G.z)); if ((h.seed >> 3) % 3 === 0) shrubs.push([h.x + ((h.seed % 5) - 2), G.top, G.z]); }
  }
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
  // a Powell-Hyde car: maroon lower body with gold lettering, a cream
  // saloon with varnished window frames in the middle, open grip sections
  // at both ends (outward-facing benches, brass grab poles, running
  // boards), the clerestory roof, route boards, a bell, the gripman at his
  // lever. Local x along the car, y up from the rail head.
  const g = new THREE.Group();
  const L = 8.4, W = 2.45, S = 2.1;   // S: each open end's length
  const C = { maroon: 0x7a1420, cream: 0xefe3c4, wood: 0x8a5a30, dark: 0x1c1d20, brass: 0xc9a54a, roof: 0xf2ede0, grey: 0x55575c };
  const parts = [];
  const bx = (w, h, d, x, y, z, c) => parts.push([new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), c]);
  // trucks: wheels on the rails (0.7 m either side of the car's centre line), frames
  for (const x of [-2.7, 2.7]) {
    for (const dx of [-0.55, 0.55]) for (const z of [-0.7, 0.7]) parts.push([new THREE.CylinderGeometry(0.33, 0.33, 0.12, 14).rotateX(Math.PI / 2).translate(x + dx, 0.33, z), C.dark]);
    bx(1.6, 0.25, 1.7, x, 0.3, 0, C.grey);
  }
  bx(L - 0.6, 0.3, W - 0.7, 0, 0.6, 0, C.dark);                       // underframe
  bx(L, 0.28, W, 0, 0.9, 0, C.maroon);                                // floor sill
  bx(L + 0.3, 0.2, W - 0.4, 0, 0.75, 0, C.dark);                      // bumpers
  // running boards along the open ends
  for (const s of [-1, 1]) for (const e of [-1, 1]) bx(S, 0.07, 0.32, e * (L / 2 - S / 2), 0.98, s * (W / 2 + 0.18), C.wood);
  // open ends: a back-to-back bench down the middle, seats facing out, a low dash at the very end
  for (const e of [-1, 1]) {
    const xc = e * (L / 2 - S / 2 - 0.1);
    bx(S - 0.4, 0.42, 0.14, xc, 1.18, 0, C.wood);                     // backrest board
    for (const s of [-1, 1]) bx(S - 0.4, 0.08, 0.55, xc, 1.62, s * 0.38, C.wood);   // seats
    bx(S - 0.4, 0.5, 0.1, xc, 1.18, 0, C.maroon);
    bx(S - 0.4, 0.62, 0.14, xc, 1.7, 0, C.wood);                      // upper backrest
    bx(0.12, 1.0, W - 0.1, e * (L / 2 - 0.06), 1.18, 0, C.maroon);    // the dash at the end
    // brass grab poles at the open sides
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) parts.push([new THREE.CylinderGeometry(0.035, 0.035, 2.45, 6).translate(e * (L / 2 - 0.2 - k * 0.6), 1.18 + 1.22, s * (W / 2 - 0.06)), C.brass]);
    // headlamp
    parts.push([new THREE.CylinderGeometry(0.16, 0.16, 0.16, 10).rotateZ(Math.PI / 2).translate(e * (L / 2 + 0.03), 2.05, 0), 0xfff6d8]);
  }
  // the saloon: maroon below the windows, end bulkheads with doors
  const SL = L - 2 * S;
  bx(SL, 0.75, W, 0, 1.18, 0, C.maroon);
  for (const e of [-1, 1]) bx(0.12, 1.65, W, e * SL / 2, 1.93, 0, C.cream);
  bx(SL - 0.1, 1.65, W - 0.2, 0, 1.93, 0, 0x2b3440);                  // glass seen through the windows
  // roof and clerestory
  bx(L + 0.25, 0.14, W + 0.15, 0, 3.6, 0, C.roof);
  bx(L - 1.6, 0.42, 1.15, 0, 3.74, 0, C.cream);
  bx(L - 1.6, 0.16, 0.06, 0, 3.86, 0.585, 0x3a3f48); bx(L - 1.6, 0.16, 0.06, 0, 3.86, -0.585, 0x3a3f48);
  bx(L - 1.4, 0.08, 1.35, 0, 4.16, 0, C.roof);
  for (const e of [-1, 1]) parts.push([new THREE.BoxGeometry(0.5, 0.12, W + 0.15).rotateZ(e * 0.35).translate(e * (L / 2 + 0.05), 3.62, 0), C.roof]);
  // the bell on the roof over the gripman, the grip lever and the gripman
  parts.push([new THREE.CylinderGeometry(0.12, 0.2, 0.24, 10).translate(L / 2 - S + 0.4, 4.32, 0), C.brass], [new THREE.SphereGeometry(0.05, 6, 4).translate(L / 2 - S + 0.4, 4.46, 0), C.brass]);
  parts.push([new THREE.CylinderGeometry(0.04, 0.05, 1.5, 6).rotateZ(0.15).translate(L / 2 - S - 0.15, 1.18 + 0.75, 0.62), C.grey]);
  const gx = L / 2 - S - 0.45, gz = 0.62;
  parts.push([new THREE.CylinderGeometry(0.13, 0.15, 0.85, 8).translate(gx - 0.1, 1.18 + 0.43, gz + 0.1), 0x2a3244], [new THREE.CylinderGeometry(0.13, 0.15, 0.85, 8).translate(gx + 0.1, 1.18 + 0.43, gz - 0.1), 0x2a3244]);
  parts.push([new THREE.CylinderGeometry(0.24, 0.2, 0.75, 10).translate(gx, 2.4, gz), 0x23324f]);
  parts.push([new THREE.SphereGeometry(0.16, 10, 8).translate(gx, 2.95, gz), 0xd6a684], [new THREE.CylinderGeometry(0.19, 0.19, 0.08, 10).translate(gx, 3.1, gz), 0x1d2433], [new THREE.CylinderGeometry(0.14, 0.17, 0.12, 10).translate(gx, 3.18, gz), 0x1d2433]);
  parts.push([new THREE.CylinderGeometry(0.05, 0.05, 0.6, 6).rotateZ(1.1).translate(gx + 0.25, 2.45, gz), 0x23324f]);
  // a few riders on the outside benches
  const riders = [[0xc0392b, -1, -1], [0x2e86c1, -1, 1], [0xf1c40f, 1, -1], [0x7d3c98, -1, -1]];
  riders.forEach(([c, e, s], k) => { const x = e * (L / 2 - 0.7 - (k % 2) * 0.8), z = s * 0.72; parts.push([new THREE.BoxGeometry(0.4, 0.62, 0.32).translate(x, 2.0, z), c], [new THREE.SphereGeometry(0.15, 8, 6).translate(x, 2.45, z), 0xd8a988], [new THREE.BoxGeometry(0.36, 0.14, 0.5).translate(x, 1.76, z + s * 0.2), 0x2c3e50]); });
  const body = new THREE.Mesh(merge(THREE, parts.map(([geo, c]) => tint(THREE, geo.toNonIndexed(), c))), mat(THREE, { vertexColors: true, roughness: 0.55 }));
  g.add(body);
  // livery panels: lettering on the maroon, the saloon windows, the route boards
  const side = canvasTex(THREE, 1024, 96, (c, w, h) => {
    c.fillStyle = "#7a1420"; c.fillRect(0, 0, w, h);
    c.strokeStyle = "#d4af37"; c.lineWidth = 3; c.strokeRect(10, 10, w - 20, h - 20); c.strokeRect(18, 18, w - 36, h - 36);
    c.fillStyle = "#e2bf4a"; c.textAlign = "center"; c.textBaseline = "middle";
    c.font = `700 42px Georgia, "Times New Roman", serif`; c.fillText("POWELL  &  HYDE  STS.", w / 2, h / 2 + 2);
    c.font = `700 46px Georgia, serif`; c.fillText("12", 70, h / 2 + 2); c.fillText("12", w - 70, h / 2 + 2);
  });
  const win = canvasTex(THREE, 512, 192, (c, w, h) => {
    c.fillStyle = "#efe3c4"; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 5; i++) { const x = 14 + i * 98; c.fillStyle = "#8a5a30"; c.fillRect(x, 18, 88, 140); c.fillStyle = "#2b3440"; c.fillRect(x + 8, 26, 72, 124); c.fillStyle = "rgba(255,255,255,0.18)"; c.fillRect(x + 10, 28, 22, 120); c.fillStyle = "#8a5a30"; c.fillRect(x, 84, 88, 6); }
    c.fillStyle = "#d4af37"; c.fillRect(0, h - 14, w, 4);
  });
  const board = canvasTex(THREE, 512, 96, (c, w, h) => { c.fillStyle = "#14161a"; c.fillRect(0, 0, w, h); c.fillStyle = "#f4f1e6"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = `700 52px "IBM Plex Sans Condensed", sans-serif`; c.fillText("POWELL - HYDE", w / 2, h / 2 + 2); });
  const plane = (w, h, tex, x, y, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateY(ry).translate(x, y, z), mat(THREE, { map: tex, roughness: 0.55 })); g.add(m); };
  for (const s of [-1, 1]) {
    const ry = s > 0 ? 0 : Math.PI;
    plane(L - 0.05, 0.75, side, 0, 1.18 + 0.375, s * (W / 2 + 0.012), ry);
    plane(SL - 0.15, 1.6, win, 0, 1.93 + 0.8, s * (W / 2 + 0.012), ry);
    plane(L - 1.7, 0.36, board, 0, 3.95, s * 0.6, ry);
  }
  for (const e of [-1, 1]) plane(1.6, 0.3, board, e * (L / 2 + 0.18), 3.42, 0, e * Math.PI / 2);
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
      const hb = hillHeight(x, z + 2.7), hf = hillHeight(x, z - 2.7), y = (hb + hf) / 2, slope = (hb - hf) / 5.4;   // over the trucks
      // level with the street under it: the car's +x points north (-z), so it
      // pitches up when the street climbs to the north (the slope dy/dz < 0)
      c.g.position.set(x, y + 0.15, z);
      c.g.rotation.set(0, Math.PI / 2, 0);
      c.g.rotateZ(Math.atan(-slope));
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
      // only a party wall above a lower neighbour (a street front is set back behind its bays)
      const free = b.h - nb;
      if (nb < 4 || free < 9 || b.d < 12) continue;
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

  // Saints Peter and Paul: a white Romanesque church facing Washington
  // Square (south, +z), two tiered bell towers at its front corners. All of
  // it inside its solids: the nave's box (C.w x C.d, C.h tall) and each
  // tower's (spireW square, spireH tall). The nave is drawn 0.3 m inside
  // its box so its walls never share a plane with the towers'.
  const C = CHURCH, front = C.z + C.d / 2;
  const joints = (g, w, h, row = 16) => {
    g.fillStyle = "#f1ede2"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(120,108,88,0.16)"; g.lineWidth = 1;
    for (let y = 0; y < h; y += row) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); g.stroke(); for (let x = (y / row) % 2 ? 0 : row * 2; x < w; x += row * 4) { g.beginPath(); g.moveTo(x + 0.5, y); g.lineTo(x + 0.5, y + row); g.stroke(); } }
  };
  const arch = (g, x, y, w, h, fill) => { g.fillStyle = fill; g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + w / 2); g.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0); g.lineTo(x + w, y + h); g.closePath(); g.fill(); };
  const stoneTex = canvasTex(THREE, 128, 128, (g, w, h) => joints(g, w, h), true);
  // nave walls: one tall arched window a 6 m bay, a plinth
  const naveTex = canvasTex(THREE, 64, 160, (g, w, h) => { joints(g, w, h); arch(g, 22, 34, 20, 92, "#c9c1ae"); arch(g, 24, 37, 16, 86, "#3d4a5e"); g.fillStyle = "#d9d2c1"; g.fillRect(0, h - 10, w, 10); }, true);
  // tower shaft: a narrow lancet a 10 m storey; belfry: two arched openings a side
  const shaftTex = canvasTex(THREE, 64, 128, (g, w, h) => { joints(g, w, h); arch(g, 26, 30, 12, 56, "#3d4a5e"); g.fillStyle = "#e3ddcf"; g.fillRect(0, h - 6, w, 6); }, true);
  const belfryTex = canvasTex(THREE, 128, 128, (g, w, h) => { joints(g, w, h); for (const x of [22, 70]) { arch(g, x - 3, 18, 42, 94, "#d6cfbd"); arch(g, x, 22, 36, 90, "#22262d"); } g.fillStyle = "#e3ddcf"; g.fillRect(0, h - 8, w, 8); }, true);
  // the facade between the towers: rose window, a row of arcading, three portals
  const facadeTex = canvasTex(THREE, 256, 218, (g, w, h) => {
    joints(g, w, h, 13);
    g.fillStyle = "#e6dfcf"; g.fillRect(0, 128, w, 6);
    for (let k = 0; k < 9; k++) arch(g, 26 + k * 23, 136, 12, 26, "#3d4a5e");
    for (const [x, pw, ph] of [[w / 2, 46, 52], [44, 28, 38], [w - 44, 28, 38]]) { arch(g, x - pw / 2 - 5, h - ph - 5, pw + 10, ph + 5, "#d1c9b6"); arch(g, x - pw / 2, h - ph, pw, ph, "#4a3426"); g.fillStyle = "#2c1f17"; g.fillRect(x - 0.5, h - ph + pw / 2, 1.5, ph - pw / 2); }
    const cx = w / 2, cy = 66;
    g.fillStyle = "#d1c9b6"; g.beginPath(); g.arc(cx, cy, 40, 0, 7); g.fill();
    g.fillStyle = "#3b5a8c"; g.beginPath(); g.arc(cx, cy, 34, 0, 7); g.fill();
    g.strokeStyle = "#e6dfcf"; g.lineWidth = 3;
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; g.beginPath(); g.moveTo(cx + Math.cos(a) * 9, cy + Math.sin(a) * 9); g.lineTo(cx + Math.cos(a) * 34, cy + Math.sin(a) * 34); g.stroke(); }
    g.beginPath(); g.arc(cx, cy, 9, 0, 7); g.stroke(); g.beginPath(); g.arc(cx, cy, 22, 0, 7); g.stroke();
    g.fillStyle = "#a8423a"; g.beginPath(); g.arc(cx, cy, 6, 0, 7); g.fill();
  });
  const stone = mat(THREE, { map: stoneTex, roughness: 0.8 }), gold = mat(THREE, { color: 0xd8b24a, metalness: 0.7, roughness: 0.35 });
  const nw = C.w - 0.6, nd = C.d - 0.6, eave = 16;
  add(root, tiledBox(THREE, C.x, 0, C.z, nw, eave, nd, 6, 16), mat(THREE, { map: naveTex, roughness: 0.8 }));
  // the roof: a gable running back from the facade, grey slate
  const gableShape = (half, y0, top) => { const sh = new THREE.Shape(); sh.moveTo(-half, y0); sh.lineTo(half, y0); sh.lineTo(0, top); sh.closePath(); return sh; };
  const roof = new THREE.ExtrudeGeometry(gableShape(nw / 2, eave, C.h - 0.4), { depth: nd - 0.4, bevelEnabled: false }).translate(C.x, 0, C.z - nd / 2);
  add(root, roof, mat(THREE, { color: 0x7d8a8f, roughness: 0.7 }));
  // the facade wall rises into a stepped gable in front of the roof
  const fw = C.w - 2 * C.spireW, fy = 17;
  const fac = new THREE.Shape(); fac.moveTo(-fw / 2, 0); fac.lineTo(fw / 2, 0); fac.lineTo(fw / 2, fy); fac.lineTo(0, C.h - 0.1); fac.lineTo(-fw / 2, fy); fac.closePath();
  add(root, new THREE.ExtrudeGeometry(fac, { depth: 0.6, bevelEnabled: false }).translate(C.x, 0, front - 0.85), stone);
  add(root, new THREE.PlaneGeometry(fw, fy).translate(C.x, fy / 2, front - 0.2), mat(THREE, { map: facadeTex, roughness: 0.8 }), { cast: false });
  // the towers: shaft with lancets, cornice, belfry, cornice, an octagonal
  // drum and a spire with a gilt cross, the cross's top just under spireH
  const shafts = [], belfries = [], trims = [], cross = [];
  for (const [x, z] of C.spires) {
    const W = C.spireW;
    shafts.push(tiledBox(THREE, x, 0, z, W - 0.4, 30, W - 0.4, W - 0.4, 10));
    belfries.push(tiledBox(THREE, x, 30.6, z, W - 0.6, 9, W - 0.6, W - 0.6, 9));
    trims.push(boxG(THREE, x, 29.8, z, W, 0.8, W), boxG(THREE, x, 39.4, z, W - 0.2, 0.7, W - 0.2), boxG(THREE, x, 0, z, W, 1.2, W));
    trims.push(new THREE.CylinderGeometry(1.75, 1.95, 3.6, 8).translate(x, 41.9, z), new THREE.CylinderGeometry(2.05, 2.05, 0.4, 8).translate(x, 43.9, z));
    trims.push(new THREE.ConeGeometry(1.85, 7.2, 8).translate(x, 44.1 + 3.6, z));
    cross.push(boxG(THREE, x, 51.0, z, 0.16, 0.95, 0.16), boxG(THREE, x, 51.5, z, 0.6, 0.14, 0.14));
  }
  add(root, merge(THREE, shafts), mat(THREE, { map: shaftTex, roughness: 0.8 }));
  add(root, merge(THREE, belfries), mat(THREE, { map: belfryTex, roughness: 0.8 }));
  add(root, merge(THREE, trims), stone);
  add(root, merge(THREE, cross), gold, { cast: false });
  const white = mat(THREE, { color: 0xf1ede2 });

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

  // a giant fortune cookie in Chinatown (its fortune is about your ESCs).
  // Made like the real one: a disc folded in half (two puffed layers that
  // meet at the rim, a hollow between them), then folded again over the
  // middle of the crease, so the crease becomes an arch with a groove in
  // its middle and the two lobes hang either side, their corners pinched
  // in. The paper slip comes out of the groove. Fitted inside its solid.
  const FC = FORTUNE, NR = 26, NP = 64, pos = [], uvs = [], idx = [];
  const th = 2.15;   // how far the crease turns over each side (radians): the corners come together underneath
  // the crease's centre line after the second fold: tangent angle th * tanh(2.2u)
  const line = []; { let x = 0, y = 0; const N = 200; line.push([0, 0, 0]); for (let i = 1; i <= N; i++) { const u = (i - 0.5) / N, a = th * Math.tanh(2.2 * u); x += Math.cos(a) / N; y -= Math.sin(a) / N; line.push([x, y, a]); } }
  const cookiePt = (u, v, layer) => {
    const rho = Math.hypot(u, v), phi = Math.atan2(v, u);
    const puff = 0.42 * Math.pow(Math.sin(Math.PI * Math.min(1, rho * 1.02)), 0.7) * (0.35 + 0.65 * Math.sin(phi)) * (1 - 0.5 * Math.abs(u) ** 3);
    const k = Math.min(200, Math.round(Math.abs(u) * 200)), [lx, ly, la] = line[k], cx = Math.sign(u) * lx, a = Math.sign(u) * la, n = layer * puff;
    // pinch the corners in, push the crease's middle deep into a groove
    const x = (cx + Math.sin(a) * n) * (1 - 0.3 * Math.abs(u) ** 2), y = ly + Math.cos(a) * n;
    return [x, y, v + 0.55 * (1 - u * u) ** 1.5 * (1 - v) ** 2];
  };
  for (const layer of [1, -1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= NR; i++) for (let j = 0; j <= NP; j++) {
      const rho = i / NR, phi = (j / NP) * Math.PI, u = rho * Math.cos(phi), v = rho * Math.sin(phi);
      pos.push(...cookiePt(u, v, layer)); uvs.push(0.5 + 0.5 * u, 0.5 + 0.5 * v * layer);
    }
    for (let i = 0; i < NR; i++) for (let j = 0; j < NP; j++) {
      const k = base + i * (NP + 1) + j, q = [k, k + NP + 1, k + 1, k + 1, k + NP + 1, k + NP + 2];
      idx.push(...(layer > 0 ? q : [q[0], q[2], q[1], q[3], q[5], q[4]]));
    }
  }
  const cg = new THREE.BufferGeometry();
  cg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); cg.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2)); cg.setIndex(idx); cg.computeVertexNormals();
  // sit it on its lobes' corners, turn it, and fit it inside the solid box
  // lay it down: turn it in the plane of its crescent until the pinched corners and the
  // top of the rim are level, belly up, then turn it to face the plaza
  const V3 = (p) => new THREE.Vector3(...p), tipA = V3(cookiePt(1, 0, 0)), tipB = V3(cookiePt(0, 1, 0));
  const lay = new THREE.Matrix4().makeRotationX(Math.atan2(tipB.y - tipA.y, tipB.z - tipA.z));
  const belly = V3(cookiePt(0.7, 0.7, 1)).applyMatrix4(lay), tipY = tipA.clone().applyMatrix4(lay).y;
  if (belly.y < tipY) lay.premultiply(new THREE.Matrix4().makeRotationZ(Math.PI));
  lay.premultiply(new THREE.Matrix4().makeRotationY(-0.5));
  cg.applyMatrix4(lay); cg.computeBoundingBox();
  const bb = cg.boundingBox.clone();
  const sc = Math.min(FC.w / (bb.max.x - bb.min.x), FC.d / (bb.max.z - bb.min.z), FC.h / (bb.max.y - bb.min.y)) * 0.97;
  cg.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2).scale(sc, sc, sc).translate(FC.x, 0, FC.z);
  const cookieTex = canvasTex(THREE, 256, 256, (g, w, h) => {
    // pale golden in the middle, baked darker towards the rim, a little speckle
    const grd = g.createRadialGradient(w / 2, h / 2, 8, w / 2, h / 2, w * 0.5); grd.addColorStop(0, "#f3dcaa"); grd.addColorStop(0.6, "#ebca8e"); grd.addColorStop(0.9, "#d9a964"); grd.addColorStop(1, "#c48f4c");
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { g.fillStyle = Math.random() < 0.5 ? "rgba(170,110,50,0.12)" : "rgba(255,240,200,0.18)"; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 0.6 + Math.random() * 1.6, 0, 7); g.fill(); }
  });
  add(root, cg, new THREE.MeshPhysicalMaterial({ map: cookieTex, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35, sheen: 0.3, sheenColor: new THREE.Color(0xffe2a8), side: THREE.DoubleSide }));
  // the paper slip, out of the groove at the front of the crease, curling a little
  const fortune = canvasTex(THREE, 1024, 96, (g, w, h) => { g.fillStyle = "#fbfaf4"; g.fillRect(0, 0, w, h); g.fillStyle = "#c22a2e"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `700 58px "IBM Plex Sans Condensed", Georgia, serif`; g.fillText("A COOL ESC IS A HAPPY ESC", w / 2, h / 2 + 2); g.fillStyle = "#c22a2e"; g.fillRect(14, 10, w - 28, 3); g.fillRect(14, h - 13, w - 28, 3); });
  fortune.anisotropy = 8; fortune.wrapS = THREE.RepeatWrapping; fortune.repeat.x = -1;   // reads from the plaza side
  // out of the crease where its two layers part (u = 0.45 on the crease), towards the front
  const place = (p) => { const q = new THREE.Vector3(...p).applyMatrix4(lay); return new THREE.Vector3((q.x - (bb.min.x + bb.max.x) / 2) * sc + FC.x, (q.y - bb.min.y) * sc, (q.z - (bb.min.z + bb.max.z) / 2) * sc + FC.z); };
  const m0 = place(cookiePt(0.12, 0, 0));
  const dir = new THREE.Vector3(m0.x - FC.x, 0, m0.z - FC.z).normalize();
  const slip = new THREE.PlaneGeometry(14, 1.9, 24, 1);
  const sp = slip.attributes.position;
  for (let i = 0; i < sp.count; i++) { const x = sp.getX(i); sp.setZ(i, 0.4 * Math.sin(((x + 7) / 14) * Math.PI * 1.3)); }
  slip.computeVertexNormals();
  // out of the groove in the crease's middle, towards the plaza, rising a little
  slip.rotateX(-Math.PI / 2 + 0.3).translate(5.5, 0, 0).rotateZ(0.28).rotateY(-Math.atan2(dir.z, dir.x)).translate(m0.x, Math.max(0.6, m0.y), m0.z);
  add(root, slip, mat(THREE, { map: fortune, side: THREE.DoubleSide, roughness: 0.9, emissive: 0xffffff, emissiveMap: fortune, emissiveIntensity: 0.18 }), { cast: true });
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

// ------------------------------------------------------------ the Palace of Fine Arts
// Weathered peach and ochre stucco with cream stone trim and darker
// joints; every column (rotunda and peristyle) is one instanced mesh of a
// fluted Corinthian column (base, shaft with entasis, acanthus capital).
// The lagoon is a mirror (three's Reflector) that renders only the
// palace (layer PALACE_LAYER) with rippled, tinted water over it.
const PALACE_LAYER = 5;
const STONE = { cream: 0xeadcc2, peach: 0xd9a47f, ochre: 0xc98b62, salmon: 0xd4936c, joint: 0x9b6447, trim: 0xe4cfac };
function colorParts(THREE, parts) { return merge(THREE, parts.map(([g, c]) => tint(THREE, g.index ? g.toNonIndexed() : g, c))); }
function columnGeo(THREE) {
  const parts = [];
  parts.push([new THREE.BoxGeometry(1.3, 0.35, 1.3).translate(0, 0.175, 0), STONE.cream]);
  parts.push([new THREE.CylinderGeometry(0.6, 0.66, 0.24, 20).translate(0, 0.47, 0), STONE.cream]);
  parts.push([new THREE.TorusGeometry(0.56, 0.075, 6, 20).rotateX(Math.PI / 2).translate(0, 0.64, 0), STONE.cream]);
  // the shaft: 20 flutes, tapering by an eighth towards the top (entasis)
  const sh = new THREE.CylinderGeometry(0.5, 0.5, 8.4, 80, 3, true);
  const p = sh.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), t = (p.getY(i) + 4.2) / 8.4, th = Math.atan2(z, x);
    const r = 0.5 * (1 - 0.12 * t * t) * (1 - 0.07 * (0.5 + 0.5 * Math.cos(th * 20)));
    p.setXYZ(i, r * Math.cos(th), p.getY(i), r * Math.sin(th));
  }
  sh.computeVertexNormals();
  parts.push([sh.translate(0, 0.7 + 4.2, 0), STONE.peach]);
  parts.push([new THREE.TorusGeometry(0.45, 0.06, 6, 20).rotateX(Math.PI / 2).translate(0, 9.12, 0), STONE.trim]);
  // the capital: a bell, two tiers of acanthus leaves curling out, volutes, the abacus
  parts.push([new THREE.CylinderGeometry(0.64, 0.45, 0.95, 16).translate(0, 9.1 + 0.475, 0), STONE.trim]);
  for (let tier = 0; tier < 2; tier++) for (let k = 0; k < 8; k++) {
    const a = ((k + tier * 0.5) / 8) * Math.PI * 2, r = 0.5 + tier * 0.08;
    const leaf = new THREE.ConeGeometry(0.17, 0.5 + tier * 0.12, 4).scale(1, 1, 0.45).rotateX(0.35).rotateY(-a + Math.PI / 2);
    parts.push([leaf.translate(r * Math.cos(a), 9.38 + tier * 0.3, r * Math.sin(a)), tier ? 0xdcbf98 : 0xd2b088]);
  }
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) parts.push([new THREE.SphereGeometry(0.15, 8, 6).scale(1, 1, 0.6).translate(sx * 0.55, 9.98, sz * 0.55), STONE.trim]);
  parts.push([new THREE.BoxGeometry(1.42, 0.22, 1.42).translate(0, 10.16, 0), STONE.cream]);
  parts.push([new THREE.BoxGeometry(1.3, 0.22, 1.3).translate(0, 10.38, 0), STONE.trim]);
  return colorParts(THREE, parts);
}
function figureGeo(THREE) {
  // a weeping woman: robed, leaning on the box, face hidden in her arms (faces +z)
  const robe = new THREE.LatheGeometry([[0, 0], [0.58, 0], [0.62, 0.3], [0.5, 1.2], [0.38, 1.95], [0.36, 2.35], [0.22, 2.62], [0, 2.68]].map(([x, y]) => new THREE.Vector2(x, y)), 14);
  const parts = [[robe, 0xe2cdaa], [new THREE.SphereGeometry(0.25, 12, 8).translate(0, 2.82, 0.2), 0xe6d2b0], [new THREE.BoxGeometry(0.66, 0.24, 0.5).rotateX(-0.6).translate(0, 2.72, 0.36), 0xdcc5a0]];
  parts.push([new THREE.SphereGeometry(0.3, 10, 6).scale(1.1, 0.7, 0.9).translate(0, 2.98, 0.1), 0xcfb894]);   // hair, bowed
  const g = colorParts(THREE, parts);
  return g.rotateX(0.2).scale(1.25, 1.25, 1.25);
}
function planterGeo(THREE) {
  // a flower box on its plinth (local: x along the arc, z across it), ivy and flowers
  const parts = [
    [new THREE.BoxGeometry(6.2, 0.6, 5.6).translate(0, 0.3, 0), STONE.cream],
    [new THREE.BoxGeometry(4.4, 3.0, 3.6).translate(0, 0.6 + 1.5, 0), STONE.peach],
    [new THREE.BoxGeometry(4.8, 0.35, 4.0).translate(0, 3.6 + 0.17, 0), STONE.cream],
    [new THREE.BoxGeometry(4.6, 0.3, 3.8).translate(0, 0.75, 0), STONE.cream],
  ];
  // sunk panels on the four faces, framed darker
  for (const s of [-1, 1]) {
    parts.push([new THREE.BoxGeometry(3.4, 1.9, 0.08).translate(0, 2.2, s * 1.82), STONE.joint]);
    parts.push([new THREE.BoxGeometry(3.1, 1.6, 0.1).translate(0, 2.2, s * 1.84), 0xcf9b77]);
    parts.push([new THREE.BoxGeometry(0.08, 1.9, 2.6).translate(s * 2.22, 2.2, 0), STONE.joint]);
    parts.push([new THREE.BoxGeometry(0.1, 1.6, 2.3).translate(s * 2.24, 2.2, 0), 0xcf9b77]);
  }
  // greenery spilling over the lip, flowers on top
  for (let i = 0; i < 9; i++) parts.push([new THREE.IcosahedronGeometry(0.75 + (i % 3) * 0.15, 0).translate(-1.7 + (i % 3) * 1.7, 4.1 + (i % 2) * 0.3, -1.2 + Math.floor(i / 3) * 1.2), i % 2 ? 0x4f7a3a : 0x3f6a32]);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) parts.push([new THREE.BoxGeometry(0.55, 1.2 + (i % 2) * 0.6, 0.12).translate(-1.8 + i * 0.9, 3.3 - (i % 2) * 0.3, s * 2.06), 0x3d6331]);
  for (let i = 0; i < 14; i++) parts.push([new THREE.SphereGeometry(0.13, 5, 4).translate(-2 + (i * 0.31) % 4, 4.7 + (i % 3) * 0.12, -1.5 + ((i * 0.73) % 3)), i % 3 ? 0xe0606a : 0xf2d14a]);
  return colorParts(THREE, parts);
}
function palaceTex(THREE) {
  const noise = (g, w, h, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? "90,50,30" : "255,240,220"},${a * Math.random()})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3); } };
  // dome coffers: recessed panels between ribs, darker joints, a rosette in each
  const coffer = canvasTex(THREE, 64, 64, (g, w, h) => {
    g.fillStyle = "#cf8f66"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#9a5d40"; g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, h);
    const grd = g.createLinearGradient(10, 10, 54, 54); grd.addColorStop(0, "#a8694a"); grd.addColorStop(1, "#c58560");
    g.fillStyle = grd; g.fillRect(10, 10, 44, 44);
    g.fillStyle = "#bf7d58"; g.fillRect(16, 16, 32, 32);
    g.fillStyle = "#e0a983"; g.beginPath(); g.arc(32, 32, 5, 0, 7); g.fill();
    noise(g, w, h, 160, 0.25);
  }, true);
  // the attic: one relief panel per face (robed figures in procession), coursed stone round it
  const attic = canvasTex(THREE, 256, 160, (g, w, h) => {
    g.fillStyle = "#d8a37c"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#a66f50"; for (let y = 0; y < h; y += 20) g.fillRect(0, y, w, 1.5);
    g.fillStyle = "#e7c7a2"; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 12, w, 12);
    g.fillStyle = "#94603f"; g.fillRect(28, 24, 200, 112);
    g.fillStyle = "#c99470"; g.fillRect(34, 30, 188, 100);
    for (let i = 0; i < 5; i++) {
      const x = 52 + i * 38, sway = (i % 2 ? 4 : -4);
      g.fillStyle = "#9c6747"; g.beginPath(); g.ellipse(x + 3, 96, 12, 30, sway * 0.03, 0, 7); g.fill(); g.beginPath(); g.arc(x + 3 + sway, 58, 7, 0, 7); g.fill();
      g.fillStyle = "#f0cfaa"; g.beginPath(); g.ellipse(x, 93, 12, 30, sway * 0.03, 0, 7); g.fill(); g.beginPath(); g.arc(x + sway, 55, 7, 0, 7); g.fill();
      g.strokeStyle = "#b9845f"; g.lineWidth = 1.5; for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(x + k * 4, 70); g.lineTo(x + k * 5, 120); g.stroke(); }
    }
    noise(g, w, h, 500, 0.2);
  }, true);
  attic.repeat.set(8, 1);
  // the frieze: swags and rosettes
  const frieze = canvasTex(THREE, 256, 48, (g, w, h) => {
    g.fillStyle = "#e3c49f"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#a87352"; g.fillRect(0, 0, w, 2); g.fillRect(0, h - 2, w, 2);
    for (let i = 0; i < 4; i++) {
      const x = i * 64;
      g.strokeStyle = "#a16d4c"; g.lineWidth = 6; g.beginPath(); g.arc(x + 32, 8, 24, 0.25 * Math.PI, 0.75 * Math.PI); g.stroke();
      g.strokeStyle = "#f3dcbc"; g.lineWidth = 3; g.beginPath(); g.arc(x + 32, 6, 24, 0.25 * Math.PI, 0.75 * Math.PI); g.stroke();
      g.fillStyle = "#9d6a4a"; g.beginPath(); g.arc(x + 1, 22, 7, 0, 7); g.fill(); g.fillStyle = "#f0d6b4"; g.beginPath(); g.arc(x, 21, 5, 0, 7); g.fill();
    }
    noise(g, w, h, 200, 0.2);
  }, true);
  frieze.repeat.set(16, 1);
  // dentils under the cornice
  const dentil = canvasTex(THREE, 64, 16, (g, w, h) => { g.fillStyle = "#7f5038"; g.fillRect(0, 0, w, h); g.fillStyle = "#ead7b8"; for (let x = 0; x < w; x += 8) g.fillRect(x + 1, 0, 5, h - 3); }, true);
  dentil.repeat.set(48, 1);
  // stucco with stone courses (the drum, the piers)
  const course = canvasTex(THREE, 64, 64, (g, w, h) => { g.fillStyle = "#d6a17c"; g.fillRect(0, 0, w, h); g.fillStyle = "#a56f51"; for (let y = 0; y < h; y += 16) { g.fillRect(0, y, w, 1.5); for (let x = (y / 16) % 2 ? 0 : 16; x < w; x += 32) g.fillRect(x, y, 1.5, 16); } noise(g, w, h, 200, 0.25); }, true);
  // the rotunda's floor: a rosette in marble
  const floor = canvasTex(THREE, 256, 256, (g, w, h) => {
    g.fillStyle = "#e3d7c2"; g.fillRect(0, 0, w, h);
    for (let r = 120; r > 10; r -= 22) { g.fillStyle = r % 44 < 22 ? "#c4a68a" : "#efe5d3"; g.beginPath(); g.arc(128, 128, r, 0, 7); g.fill(); }
    g.strokeStyle = "#9b7a60"; g.lineWidth = 2; for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + 120 * Math.cos(a), 128 + 120 * Math.sin(a)); g.stroke(); }
  });
  return { coffer, attic, frieze, dentil, course, floor };
}
function drawPalace({ THREE, root, updaters, world, low, renderer }) {
  const R = PALACE.rot, A = PALACE.arc;
  const meshes = [];
  const put = (geo, material, opts) => { const m = add(root, geo, material, opts); if (m) meshes.push(m); return m; };
  const T = palaceTex(THREE);
  const vc = mat(THREE, { vertexColors: true, roughness: 0.82 });
  const oct = (rc, h, y0, open = false) => new THREE.CylinderGeometry(rc, rc, h, 8, 1, open).rotateY(Math.PI / 8).translate(R.x, y0 + h / 2, R.z);
  const ringG = (r0, r1, y, up) => new THREE.RingGeometry(r0, r1, 8, 1, Math.PI / 8).rotateX(up ? -Math.PI / 2 : Math.PI / 2).translate(R.x, y, R.z);

  // ---- ground: lawn over the block, gravel round the water, a promenade on the Marina
  const lawn = mat(THREE, { color: 0x77a356, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1.2 });
  const shore = lagoonShore();
  // the lawn, with the lagoon cut out of it (no grass under the water)
  const lawnS = new THREE.Shape([[PALACE.x0, PALACE.z0], [PALACE.x1, PALACE.z0], [PALACE.x1, PALACE.z1], [PALACE.x0, PALACE.z1]].map(([x, z]) => new THREE.Vector2(x, -z)));
  lawnS.holes.push(new THREE.Path(shore.map(([x, z]) => new THREE.Vector2(x, -z))));
  put(new THREE.ShapeGeometry(lawnS).rotateX(-Math.PI / 2).translate(0, 0.1, 0), lawn, { cast: false });
  // shore normals pointing away from the water (the polygon runs counter-clockwise in x, z with z south)
  let area = 0; for (let i = 0; i < shore.length; i++) { const [x1, z1] = shore[i], [x2, z2] = shore[(i + 1) % shore.length]; area += x1 * z2 - x2 * z1; }
  const sgn = area > 0 ? 1 : -1;
  const outN = shore.map((_, i) => {
    const [xa, za] = shore[(i - 1 + shore.length) % shore.length], [xb, zb] = shore[(i + 1) % shore.length];
    const tx = xb - xa, tz = zb - za, L = Math.hypot(tx, tz);
    return [(sgn * -tz) / L, (sgn * tx) / L];
  });
  const strip = (w0, w1, y) => {
    const pos = [];
    for (let i = 0; i < shore.length; i++) {
      const j = (i + 1) % shore.length, [ax, az] = shore[i], [bx, bz] = shore[j], na = outN[i], nb = outN[j];
      const p = (x, z, n, w) => [x + n[0] * w, y, z + n[1] * w];
      const a0 = p(ax, az, na, w0), a1 = p(ax, az, na, w1), b0 = p(bx, bz, nb, w0), b1 = p(bx, bz, nb, w1);
      pos.push(...a0, ...b0, ...a1, ...a1, ...b0, ...b1);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    // make every triangle face up
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i += 3) {
      const ux = P.getX(i + 1) - P.getX(i), uz = P.getZ(i + 1) - P.getZ(i), vx = P.getX(i + 2) - P.getX(i), vz = P.getZ(i + 2) - P.getZ(i);
      if (uz * vx - ux * vz < 0) { const x = P.getX(i + 1), z = P.getZ(i + 1); P.setXYZ(i + 1, P.getX(i + 2), y, P.getZ(i + 2)); P.setXYZ(i + 2, x, y, z); }
    }
    g.computeVertexNormals();
    return g;
  };
  const gravel = mat(THREE, { color: 0xd6c6a6, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1.6 });
  put(merge(THREE, [strip(0.6, 2.8, 0.13), new THREE.PlaneGeometry(PALACE.x1 - PALACE.x0 - 4, 3.2).rotateX(-Math.PI / 2).translate((PALACE.x0 + PALACE.x1) / 2, 0.13, PALACE.z0 + 2.2)]), gravel, { cast: false });
  // the stone coping on the water's edge
  const cope = [];
  for (let i = 0; i < shore.length; i++) {
    const [ax, az] = shore[i], [bx, bz] = shore[(i + 1) % shore.length], L = Math.hypot(bx - ax, bz - az);
    cope.push(new THREE.BoxGeometry(L + 0.3, 0.45, 0.7).rotateY(-Math.atan2(bz - az, bx - ax)).translate((ax + bx) / 2 + outN[i][0] * 0.3, 0.22, (az + bz) / 2 + outN[i][1] * 0.3));
  }
  put(merge(THREE, cope), mat(THREE, { color: 0xd9ccb2, roughness: 0.9 }));

  // ---- the lagoon: a mirror with ripples
  const shape = new THREE.Shape(shore.map(([x, z]) => new THREE.Vector2(x - A.x, -(z - A.z))));
  const waterShader = {
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, time: { value: 0 } },
    vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() { vUv = textureMatrix * vec4(position, 1.0); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
      #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `uniform vec3 color; uniform sampler2D tDiffuse; uniform float time; varying vec4 vUv; varying vec3 vW;
      #include <logdepthbuf_pars_fragment>
      void main() {
        #include <logdepthbuf_fragment>
        vec2 p = vW.xz;
        vec2 d = vec2(sin(p.x * 0.9 + time * 1.3) + sin(p.y * 1.4 - time * 0.9 + p.x * 0.4), cos(p.y * 0.8 + time * 1.1) + sin(p.x * 1.7 + p.y * 0.6 + time * 1.7));
        vec4 uv = vUv; uv.xy += d * 0.0016 * uv.w;
        vec4 r = texture2DProj(tDiffuse, uv);
        vec3 V = normalize(cameraPosition - vW);
        float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);
        vec3 base = mix(color, vec3(0.58, 0.72, 0.80), 0.25 + 0.6 * fres);
        vec3 col = mix(base, r.rgb * vec3(0.86, 0.92, 0.94), r.a * (0.6 + 0.3 * fres));
        float glint = pow(max(0.0, sin(p.x * 2.3 + d.x + time * 1.8) * sin(p.y * 1.9 - d.y - time * 1.4)), 30.0);
        col += vec3(1.0, 0.97, 0.9) * glint * 0.35 * (0.3 + fres);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  };
  const size = low ? 384 : 768;
  const water = new Reflector(new THREE.ShapeGeometry(shape, 4), { color: 0x2f5f5a, textureWidth: size, textureHeight: size, multisample: 0, shader: waterShader });
  water.rotation.x = -Math.PI / 2; water.position.set(A.x, 0.2, A.z);
  water.camera.layers.set(PALACE_LAYER);
  const origBefore = water.onBeforeRender, cc = new THREE.Color(), cx = (PALACE.x0 + PALACE.x1) / 2, cz = (PALACE.z0 + PALACE.z1) / 2;
  let lit = false;
  water.onBeforeRender = function (renderer, scene, camera) {
    if (Math.hypot(camera.position.x - cx, camera.position.z - cz) > 650) return;
    if (!lit) { scene.traverse((o) => { if (o.isLight) o.layers.enable(PALACE_LAYER); }); lit = true; }
    // the reflection holds only the palace: clear to transparent, no sky
    const bg = scene.background, alpha = renderer.getClearAlpha(); renderer.getClearColor(cc);
    scene.background = null; renderer.setClearColor(0x000000, 0);
    origBefore.call(this, renderer, scene, camera);
    scene.background = bg; renderer.setClearColor(cc, alpha);
  };
  root.add(water);
  updaters.push((dt, t) => { water.material.uniforms.time.value = t; });

  // ---- the rotunda
  const stoneM = mat(THREE, { color: STONE.cream, roughness: 0.85 });
  put(merge(THREE, [oct(15.2, 0.5, 0), oct(14.4, 0.5, 0.5), oct(13.6, 0.5, 1.0)].map((g) => g.toNonIndexed())), mat(THREE, { color: 0xd8ccb5, roughness: 0.9 }));
  put(new THREE.CircleGeometry(9.2, 40).rotateX(-Math.PI / 2).translate(R.x, R.podium + 0.02, R.z), mat(THREE, { map: T.floor, roughness: 0.4 }), { cast: false });
  // piers behind the paired columns, in coursed stucco
  const course = mat(THREE, { map: T.course, roughness: 0.9 });
  put(merge(THREE, ROTUNDA_GROUPS.map((g) => tiledBox(THREE, 0, 0, 0, 1.6, R.colTop - R.podium, 1.6, 4, 4).rotateY(-g.a * DEG).translate(g.pier[0], R.podium, g.pier[1]).toNonIndexed())), course);
  // entablature: architrave, frieze, dentils, cornice; the soffit and inner wall
  put(merge(THREE, [oct(11.95, 1.1, R.colTop, true), oct(12.75, 0.45, 21.6, true), oct(12.95, 0.45, 22.05, true)].map((g) => g.toNonIndexed()).concat([ringG(9.6, 11.95, R.colTop, false), ringG(11.8, 12.75, 21.6, false), ringG(11.3, 12.95, R.entTop, true)])), mat(THREE, { color: STONE.cream, roughness: 0.85, side: THREE.DoubleSide }));
  put(oct(11.85, 1.3, 19.9, true), mat(THREE, { map: T.frieze, roughness: 0.85 }));
  put(oct(12.25, 0.4, 21.2, true), mat(THREE, { map: T.dentil, roughness: 0.85 }), { cast: false });
  // the attic: relief panels, a cornice; the dome's base band
  put(oct(11.3, R.atticTop - 0.8 - R.entTop, R.entTop, true), mat(THREE, { map: T.attic, roughness: 0.9 }));
  put(merge(THREE, [oct(11.85, 0.4, R.atticTop - 0.8, true), oct(11.3, 0.4, R.atticTop - 0.4, true)].map((g) => g.toNonIndexed()).concat([ringG(11.3, 11.85, R.atticTop - 0.8, false), ringG(R.domeR - 0.3, 11.85, R.atticTop - 0.4, true), ringG(R.domeR - 0.3, 11.3, R.atticTop, true)])), mat(THREE, { color: STONE.trim, roughness: 0.85, side: THREE.DoubleSide }));
  // urns on the attic's corners
  const urns = [];
  for (let k = 0; k < 8; k++) { const a = (22.5 + 45 * k) * DEG, x = R.x + 11.4 * Math.cos(a), z = R.z + 11.4 * Math.sin(a); urns.push(new THREE.CylinderGeometry(0.45, 0.6, 0.5, 10).translate(x, R.atticTop + 0.25, z).toNonIndexed(), new THREE.SphereGeometry(0.6, 10, 8).scale(1, 1.1, 1).translate(x, R.atticTop + 1.0, z).toNonIndexed(), new THREE.ConeGeometry(0.25, 0.8, 8).translate(x, R.atticTop + 1.9, z).toNonIndexed()); }
  put(merge(THREE, urns), stoneM);
  // the dome: coffered, sixteen ribs, a band at its foot
  const domeS = R.domeH / R.domeR;
  const dome = new THREE.SphereGeometry(R.domeR, 64, 20, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, domeS, 1).translate(R.x, R.atticTop, R.z);
  T.coffer.repeat.set(28, 7);
  put(dome, mat(THREE, { map: T.coffer, roughness: 0.75 }));
  const ribs = [];
  for (let k = 0; k < 16; k++) {
    const ph = (k / 16) * Math.PI * 2, pts = [];
    for (let i = 0; i <= 16; i++) { const th = (i / 16) * (Math.PI / 2) * 0.9; pts.push(new THREE.Vector3(R.x + (R.domeR + 0.12) * Math.sin(th) * Math.cos(ph), R.atticTop + (R.domeR + 0.12) * Math.cos(th) * domeS, R.z + (R.domeR + 0.12) * Math.sin(th) * Math.sin(ph))); }
    ribs.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.2, 5).toNonIndexed());
  }
  ribs.push(new THREE.TorusGeometry(R.domeR + 0.05, 0.35, 6, 48).rotateX(Math.PI / 2).translate(R.x, R.atticTop + 0.35, R.z).toNonIndexed());
  put(merge(THREE, ribs), mat(THREE, { color: 0xe6c7a1, roughness: 0.8 }));
  // the lantern: a ring of little columns, a cap, a finial
  const ly = R.atticTop + R.domeH * Math.sqrt(1 - (2.3 / R.domeR) ** 2) - 0.3, lan = [oct(2.5, 0.45, ly), oct(2.6, 0.4, ly + 2.05), oct(2.2, 0.3, ly + 2.45)];
  for (let k = 0; k < 8; k++) { const a = (22.5 + 45 * k) * DEG; lan.push(new THREE.CylinderGeometry(0.14, 0.16, 1.6, 6).translate(R.x + 2.15 * Math.cos(a), ly + 1.25, R.z + 2.15 * Math.sin(a))); }
  lan.push(new THREE.SphereGeometry(2.1, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.6, 1).translate(R.x, ly + 2.75, R.z), new THREE.SphereGeometry(0.35, 8, 6).translate(R.x, ly + 4.3, R.z), new THREE.ConeGeometry(0.12, 1.3, 6).translate(R.x, ly + 5.1, R.z));
  put(merge(THREE, lan.map((g) => (g.index ? g.toNonIndexed() : g))), mat(THREE, { color: STONE.salmon, roughness: 0.8 }));
  put(oct(1.9, 1.6, ly + 0.45), mat(THREE, { color: 0x3a2a22, roughness: 0.9 }), { cast: false });
  // inside: the inner wall and the coffered underside of the dome
  const inner = mat(THREE, { map: T.coffer.clone(), color: 0xd8c0a8, roughness: 0.9, side: THREE.BackSide });
  inner.map.repeat.set(24, 5); inner.map.needsUpdate = true;
  put(new THREE.SphereGeometry(9.6, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1).translate(R.x, R.entTop, R.z), inner, { cast: false });
  put(oct(9.6, R.entTop - R.colTop + 0.02, R.colTop - 0.01, true), mat(THREE, { color: 0xc99a78, roughness: 0.9, side: THREE.BackSide }), { cast: false });

  // ---- every column, instanced
  const colG = columnGeo(THREE);
  const n = PERISTYLE.cols.length + ROTUNDA_GROUPS.length * 2;
  const cols = new THREE.InstancedMesh(colG, vc, n);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
  let i = 0;
  const rnd = mulberry32(1915);
  const shade = () => C.setRGB(1, 1, 1).offsetHSL((rnd() - 0.5) * 0.02, 0, (rnd() - 0.5) * 0.06);
  for (const c of PERISTYLE.cols) { Q.setFromAxisAngle(Y, -c.a * DEG); cols.setMatrixAt(i, M.compose(V.set(c.x, 0.5, c.z), Q, S.set(1, 1, 1))); cols.setColorAt(i++, shade()); }
  for (const g of ROTUNDA_GROUPS) for (const [x, z] of g.cols) { Q.setFromAxisAngle(Y, -g.a * DEG); cols.setMatrixAt(i, M.compose(V.set(x, R.podium, z), Q, S.setScalar(ROTUNDA_COL_SCALE))); cols.setColorAt(i++, shade()); }
  cols.castShadow = cols.receiveShadow = true;
  root.add(cols); meshes.push(cols);

  // ---- the peristyle: stylobate, entablature (architrave, frieze, dentils, cornice)
  const band = (r0, r1, y0, h, a0, a1) => {
    const sh = new THREE.Shape();
    sh.absarc(0, 0, r1, -a0 * DEG, -a1 * DEG, true);
    sh.absarc(0, 0, r0, -a1 * DEG, -a0 * DEG, false);
    // (an ExtrudeGeometry is already non-indexed: toNonIndexed() would only warn)
    const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 40 }).rotateX(-Math.PI / 2).translate(A.x, y0, A.z);
    return g.index ? g.toNonIndexed() : g;
  };
  const spans = PERISTYLE.wings.map((s) => [Math.min(...s) - 1.6, Math.max(...s) + 1.6]);
  const bandsOf = (list) => merge(THREE, spans.flatMap(([a0, a1]) => list.map(([r0, r1, y0, h, e = 0]) => band(r0, r1, y0, h, a0 - e, a1 + e))));
  put(bandsOf([[A.ri - 1.3, A.ro + 1.3, 0, 0.5, 0.8], [A.ri - 0.8, A.ro + 0.8, A.colTop, 0.5], [A.ri - 1.15, A.ro + 1.15, A.colTop + 1.85, 0.25, 0.4], [A.ri - 1.3, A.ro + 1.3, A.colTop + 2.1, 0.4, 0.5]]), stoneM);
  put(bandsOf([[A.ri - 0.75, A.ro + 0.75, A.colTop + 0.5, 0.45], [A.ri - 0.7, A.ro + 0.7, A.colTop + 0.95, 0.9, 0]]), mat(THREE, { color: STONE.peach, roughness: 0.88 }));
  // dentils: a row of little blocks under the cornice, both faces
  const dents = [];
  for (const [a0, a1] of spans) for (const r of [A.ri - 1.0, A.ro + 1.0]) {
    const n2 = Math.floor(((a1 - a0) * DEG * r) / 0.55);
    for (let k = 0; k <= n2; k++) { const a = a0 + ((a1 - a0) * k) / n2, [x, z] = arcPt(r, a); dents.push(new THREE.BoxGeometry(0.28, 0.32, 0.36).rotateY(-a * DEG).translate(x, A.colTop + 1.69, z).toNonIndexed()); }
  }
  put(merge(THREE, dents), mat(THREE, { color: STONE.trim, roughness: 0.85 }), { cast: false });
  // the flower boxes and their weeping women
  const pg = planterGeo(THREE), boxes = [];
  for (const p of PERISTYLE.planters) boxes.push(pg.clone().rotateY(-p.a * DEG + Math.PI / 2).translate(p.x, A.entTop, p.z));
  put(merge(THREE, boxes), vc);
  const fig = figureGeo(THREE), women = new THREE.InstancedMesh(fig, vc, PERISTYLE.planters.length * 4);
  i = 0;
  for (const p of PERISTYLE.planters) for (const [u, v] of [[-2.6, -2.25], [2.6, -2.25], [-2.6, 2.25], [2.6, 2.25]]) {
    // local x along the arc (u), z across it (v); each faces the box's centre
    const t = -p.a * DEG + Math.PI / 2, ct = Math.cos(t), st = Math.sin(t);
    const x = p.x + u * ct + v * st, z = p.z - u * st + v * ct;
    Q.setFromAxisAngle(Y, Math.atan2(p.x - x, p.z - z));
    women.setMatrixAt(i++, M.compose(V.set(x, A.entTop + 0.6, z), Q, S.set(1, 1, 1)));
  }
  women.castShadow = true; root.add(women); meshes.push(women);

  // ---- the lagoon's life: reeds, lily pads, swans and ducks
  const reedParts = [];
  for (let k = 0; k < 9; k++) { const a = k * 2.4, r = 0.2 + (k % 3) * 0.25, h = 1.6 + ((k * 7) % 5) * 0.3; reedParts.push([new THREE.ConeGeometry(0.06, h, 4).rotateZ((k % 2 ? 1 : -1) * 0.12).translate(r * Math.cos(a), h / 2, r * Math.sin(a)), k % 3 ? 0x6e8a3e : 0x8a8a4a]); }
  reedParts.push([new THREE.CylinderGeometry(0.05, 0.05, 0.4, 5).translate(0.2, 1.9, 0), 0x6b4a2a]);
  const reedSpots = shore.filter((_, k) => k % 3 === 1).filter(([x, z]) => Math.hypot(x - R.x, z - R.z) > 21);
  const reeds = new THREE.InstancedMesh(colorParts(THREE, reedParts), vc, reedSpots.length * 2);
  i = 0;
  reedSpots.forEach(([x, z], k) => { const idx = shore.findIndex((p) => p[0] === x && p[1] === z), n2 = outN[idx]; for (const o of [0.9, 1.9]) { Q.setFromAxisAngle(Y, rnd() * 6.28); reeds.setMatrixAt(i++, M.compose(V.set(x - n2[0] * o + (rnd() - 0.5), 0.2, z - n2[1] * o + (rnd() - 0.5)), Q, S.setScalar(0.8 + rnd() * 0.6))); } });
  root.add(reeds); meshes.push(reeds);
  const padSpots = [];
  for (const [cxp, czp, n2] of [[-185, -432, 9], [-144, -431, 8], [-176, -422, 6], [-150, -422, 6], [-197, -434, 5], [-133, -434, 5]]) for (let k = 0; k < n2; k++) padSpots.push([cxp + (rnd() - 0.5) * 6, czp + (rnd() - 0.5) * 4, 0.7 + rnd() * 0.6]);
  const pads = new THREE.InstancedMesh(new THREE.CircleGeometry(0.7, 12, 0.3, Math.PI * 2 - 0.6).rotateX(-Math.PI / 2), mat(THREE, { color: 0x4d7d34, roughness: 0.6, side: THREE.DoubleSide }), padSpots.length);
  const blooms = [];
  padSpots.forEach(([x, z, s], k) => { Q.setFromAxisAngle(Y, rnd() * 6.28); pads.setMatrixAt(k, M.compose(V.set(x, 0.26, z), Q, S.setScalar(s))); if (k % 4 === 0) blooms.push(new THREE.ConeGeometry(0.22, 0.25, 6).rotateX(Math.PI).translate(x + 0.2, 0.42, z).toNonIndexed()); });
  root.add(pads); meshes.push(pads);
  put(merge(THREE, blooms), mat(THREE, { color: 0xf4b6c8, roughness: 0.6 }), { cast: false });
  const swanG = colorParts(THREE, [
    [new THREE.SphereGeometry(0.6, 14, 10).scale(1.45, 0.55, 0.8).translate(0, 0.25, 0), 0xf7f5ef],
    [new THREE.SphereGeometry(0.5, 10, 8).scale(1.1, 0.5, 0.55).rotateZ(-0.35).translate(-0.45, 0.48, 0), 0xeceae2],
    [new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0.6, 0.35, 0), new THREE.Vector3(0.85, 0.8, 0), new THREE.Vector3(0.7, 1.3, 0), new THREE.Vector3(0.9, 1.45, 0)]), 12, 0.09, 6), 0xf7f5ef],
    [new THREE.SphereGeometry(0.15, 10, 8).scale(1.3, 1, 0.9).translate(0.95, 1.45, 0), 0xf7f5ef],
    [new THREE.ConeGeometry(0.06, 0.28, 6).rotateZ(-Math.PI / 2).translate(1.2, 1.42, 0), 0xe0702a],
  ]).scale(1.5, 1.5, 1.5);
  const duckG = colorParts(THREE, [
    [new THREE.SphereGeometry(0.5, 12, 8).scale(1.4, 0.6, 0.8).translate(0, 0.22, 0), 0x7a6250],
    [new THREE.SphereGeometry(0.26, 10, 8).translate(0.55, 0.65, 0), 0x2f6a3a],
    [new THREE.BoxGeometry(0.25, 0.06, 0.12).translate(0.85, 0.62, 0), 0xd9a32a],
  ]).scale(0.8, 0.8, 0.8);
  const birds = [
    { g: swanG, paths: [[-181, -428, 7, 3.5, 0.06, 0], [-151, -429, 6.5, 3, -0.05, 2], [-166, -432, 9, 2.5, 0.04, 4]] },
    { g: duckG, paths: [[-190, -434, 3, 1.5, 0.18, 0], [-188, -433, 3, 1.5, 0.18, 0.6], [-140, -434, 3.5, 1.5, -0.16, 1], [-138, -433, 3.5, 1.5, -0.16, 1.5], [-160, -436, 4, 1, 0.12, 3]] },
  ].map(({ g, paths }) => { const m2 = new THREE.InstancedMesh(g, vc, paths.length); m2.castShadow = true; root.add(m2); meshes.push(m2); return { m: m2, paths }; });
  updaters.push((dt, t) => {
    for (const { m: m2, paths } of birds) {
      paths.forEach(([px, pz, rx, rz, w, ph], k) => {
        const a = ph + t * w, x = px + rx * Math.cos(a), z = pz + rz * Math.sin(a), dx = -rx * Math.sin(a) * w, dz = rz * Math.cos(a) * w;
        Q.setFromAxisAngle(Y, -Math.atan2(dz, dx));
        m2.setMatrixAt(k, M.compose(V.set(x, 0.18 + 0.03 * Math.sin(t * 2 + k), z), Q, S.set(1, 1, 1)));
      });
      m2.instanceMatrix.needsUpdate = true;
    }
  });

  // ---- lamp posts round the water
  const lampG = colorParts(THREE, [
    [new THREE.CylinderGeometry(0.22, 0.3, 0.5, 8).translate(0, 0.25, 0), 0x3a3830],
    [new THREE.CylinderGeometry(0.08, 0.11, 3.6, 8).translate(0, 2.3, 0), 0x3a3830],
    [new THREE.CylinderGeometry(0.2, 0.12, 0.25, 8).translate(0, 4.2, 0), 0x3a3830],
    [new THREE.SphereGeometry(0.32, 12, 8).translate(0, 4.6, 0), 0xfff4d8],
    [new THREE.ConeGeometry(0.12, 0.3, 8).translate(0, 5.0, 0), 0x3a3830],
  ]);
  const lampSpots = shore.filter((_, k) => k % 7 === 3).map(([x, z]) => { const idx = shore.findIndex((p) => p[0] === x && p[1] === z); return [x + outN[idx][0] * 2.2, z + outN[idx][1] * 2.2]; }).filter(([x, z]) => Math.hypot(x - R.x, z - R.z) > 16);
  const lamps = new THREE.InstancedMesh(lampG, vc, lampSpots.length);
  lampSpots.forEach(([x, z], k) => lamps.setMatrixAt(k, M.compose(V.set(x, 0.1, z), Q.identity(), S.set(1, 1, 1))));
  lamps.castShadow = true; root.add(lamps); meshes.push(lamps);

  // ---- eucalyptus and Monterey cypress round the grounds
  const eucG = colorParts(THREE, [
    [new THREE.CylinderGeometry(0.28, 0.5, 13, 7).translate(0, 6.5, 0), 0xd5cdb8],
    [new THREE.CylinderGeometry(0.12, 0.2, 4, 5).rotateZ(0.6).translate(1.2, 10, 0), 0xc9bfa8],
    [new THREE.IcosahedronGeometry(2.6, 0).scale(1, 1.3, 1).translate(0.4, 14.5, 0.3), 0x7e9a72],
    [new THREE.IcosahedronGeometry(2.2, 0).scale(1, 1.2, 1).translate(2.4, 11.5, -0.6), 0x8aa37d],
    [new THREE.IcosahedronGeometry(2.0, 0).scale(1, 1.3, 1).translate(-1.6, 12, 1.2), 0x748f69],
    [new THREE.IcosahedronGeometry(1.6, 0).translate(-0.5, 9, -1.8), 0x86a079],
  ]);
  const cypG = colorParts(THREE, [
    [new THREE.CylinderGeometry(0.4, 0.7, 5, 7).translate(0, 2.5, 0), 0x5a4030],
    [new THREE.IcosahedronGeometry(3.6, 1).scale(1.5, 0.5, 1.2).translate(0, 7.8, 0), 0x2e4a2d],
    [new THREE.IcosahedronGeometry(3.0, 1).scale(1.4, 0.55, 1.1).translate(1.5, 5.8, -0.5), 0x35532f],
    [new THREE.IcosahedronGeometry(2.6, 1).scale(1.3, 0.5, 1.3).translate(-1.8, 9.2, 0.6), 0x2a4429],
  ]);
  const spots = [];
  for (let x = PALACE.x0 + 4; x <= PALACE.x1 - 4; x += 3) for (let z = PALACE.z0 + 10; z <= PALACE.z1 - 4; z += 3) {
    if (Math.hypot(x - A.x, z - A.z) < A.ro + 4 || Math.hypot(x - R.x, z - R.z) < 18) continue;
    if (spots.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 7.5)) continue;
    if (rnd() < 0.55) spots.push([x + (rnd() - 0.5) * 2, z + (rnd() - 0.5) * 2]);
  }
  const trees = [eucG, cypG].map((g, k) => {
    const mine = spots.filter((_, j) => j % 2 === k);
    const t = new THREE.InstancedMesh(g, vc, mine.length);
    mine.forEach(([x, z], j) => { Q.setFromAxisAngle(Y, rnd() * 6.28); t.setMatrixAt(j, M.compose(V.set(x, 0, z), Q, S.setScalar(0.85 + rnd() * 0.35))); t.setColorAt(j, C.setRGB(1, 1, 1).offsetHSL(0, 0, (rnd() - 0.5) * 0.08)); });
    t.castShadow = true; root.add(t); return t;
  });
  meshes.push(...trees);

  for (const m2 of meshes) m2.layers.enable(PALACE_LAYER);
  // The lagoon's reflection draws these into its own render target, where
  // three.js needs other shader variants (no tone mapping, linear output).
  // Compile them now, while the level loads (render/scene.js then waits for
  // every program), not when the camera first comes within 650 m: that
  // compiled nine shaders in one frame, a 0.1 s freeze in the intro.
  if (renderer && root.parent?.isScene) {
    const cam = new THREE.PerspectiveCamera(), prev = renderer.getRenderTarget();
    renderer.setRenderTarget(water.getRenderTarget());
    for (const m2 of meshes) renderer.compile(m2, cam, root.parent);
    renderer.setRenderTarget(prev);
  }
  void world;
}
