// ============================================================
// New York: a compact Midtown Manhattan for First Delivery.
//
// Real Midtown, pulled closer together. The street grid keeps
// Manhattan's shape: avenues run north-south (x lines, 110 m apart,
// 30 m wide), streets east-west (z lines, 70 m apart, 20 m wide), so
// blocks are long east-west, as they are. Landmarks keep their real
// order and sides of the street:
//
//   23rd & 5th   Flatiron Building (south of 23rd, east of 5th) and
//                Madison Square Park (Liberty's torch arm really was
//                shown there, 1876-82)
//   42nd-45th    the Statue of Liberty on Liberty Plaza, in the middle of
//                Fifth Avenue in front of the Public Library, facing
//                down the avenue to the take-off pad
//   34th & 5th   Empire State Building (west side of 5th, south of 34th)
//   34th St      New York Public Library and Bryant Park to the north,
//                Macy's (north side, 6th-7th) with a parade float: a
//                giant burger you fly through
//   7th Ave      Times Square, 42nd to 47th: screens, One Times Square
//                with the New Year's ball, the TKTS red steps
//   50th St      Radio City (north side, at 6th), 30 Rockefeller Plaza,
//                the rink and Prometheus (south side)
//   5th Ave      St Patrick's Cathedral (east side, 50th-51st), Grand
//                Army Plaza, the Plaza Hotel and Central Park at 59th
//   skyline      Chrysler Building and Grand Central (42nd, east),
//                Billionaires' Row on 57th, One World Trade far south
//
// Coordinates: x east, z south (north is -z), metres. Every landmark
// that can be touched is a solid in city.landmarks (sim/world.js), and
// decorate() draws it from the same numbers, so what you see is what
// you hit. Render code only runs in the browser (decorate); the rest of
// this file is plain data the simulation and the tests read.
// ============================================================

import { drawNewYork } from "./new-york-scene.js";

// ---------------------------------------------------------------- the plan
// Avenues (x lines, 30 m wide) and streets (z lines, 20 m wide).
export const AVE = { eighth: -300, seventh: -200, sixth: -100, fifth: 0, madison: 100, park: 200, lex: 300 };
export const ST = { s23: 0, s28: -70, s34: -140, s42: -210, s45: -280, s50: -350, s55: -420, s59: -490 };
export const GRID = { avenue: { spacing: 100, width: 30 }, street: { spacing: 70, width: 20 } };
const AK = 15, SK = 10;                      // kerb: half an avenue, half a street

// Footprint from its edges (x0 < x1, z0 < z1; z0 is the north side).
const R = (x0, x1, z0, z1) => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 });

// The Statue of Liberty on Liberty Plaza, an island in Fifth Avenue
// between 42nd and 45th St, in front of the Public Library. She stands in
// the avenue's axis and faces south, down Fifth to the take-off pad 250 m
// away, so the whole figure is framed at the end of the avenue from the
// pad and along the first leg. (Measured in the game: the chase camera
// looks 9-11 degrees down, so it sees about 20 degrees above level; on
// the pad that is 92 m at her distance, and from 18 m up 85 m at 170 m.)
// Larger than life: the figure is 1.25 times the real one (58 m heel to
// torch instead of 46), on a granite pedestal 31 m up: 85 m to the
// flame. Fort Wood's star wall and a stepped foundation below. The
// pedestal runs 24 m deep and the figure stands 6 m back on it, so its
// top has a flat deck in front of her feet (the solid of kind
// "liberty-deck", 20 m by 11.75 m, open sky above) for a pickup pad.
export const LIBERTY = {
  x: 0, z: -250, k: 1.25,          // k: the figure's scale over real size
  face: { x: 0, z: 1 },            // she looks south, down Fifth Avenue (unit vector in x/z)
  back: 6,                         // the figure stands this far behind the pedestal's centre
  fortR: 19.5, fortH: 4.5,         // eleven-point star wall
  baseW: 28, baseH: 9,             // foundation, a stepped truncated pyramid
  pedW: 20, pedD: 24, pedTop: 31,  // pedestal (across, front to back), to the balcony (the deck)
  figTop: 31 + 33.3 * 1.25, torchTop: 31 + 43.3 * 1.25,   // top of the crown (72.6 m), tip of the flame (85.1 m)
  plaza: { x0: -50, x1: 50, z0: -270, z1: -220 },     // the granite plaza, kerb to kerb between 42nd and 45th
};
// the deck in front of her feet (world coordinates, its top at y)
LIBERTY.deck = { x: LIBERTY.x, z: LIBERTY.z + (LIBERTY.pedD / 2 + 5 * LIBERTY.k - LIBERTY.back) / 2, y: LIBERTY.pedTop, w: LIBERTY.pedW, d: LIBERTY.pedD / 2 - (5 * LIBERTY.k - LIBERTY.back) };

// The giant burger float on 34th St at Herald Square, in front of
// Macy's. The drone flies through the gap between the lettuce and the
// top bun, which two cocktail picks hold up at the sides. 66 m before the
// next gate's square, so you are through it before you pick a ring.
export const BURGER = {
  x: AVE.sixth - 20, z: ST.s34, r: 14,
  deck: 3, stackTop: 13, bunBottom: 26, bunTop: 40,
  pick: 12,                         // the picks stand this far either side of the centre line
};

// Times Square set pieces on 7th Avenue (the flight line, x = -200):
// the Broadway marquee arch you enter under at 42nd St, and the Big
// Apple (Times Square's New Year's ball was an apple from 1981 to 1988)
// with a bite tunnelled clean through it at flight height.
export const MARQUEE = { x0: AVE.seventh - 33, x1: AVE.seventh + 33, z0: -227, z1: -220, y0: 28, top: 42, leg: 7 };
export const APPLE = { x: AVE.seventh, z: -270, r: 20, cy: 20, tunnelY: 19, tunnelR: 8 };

// A Brooklyn Bridge tower standing in 6th Avenue at 50th St, between
// Radio City and 30 Rock: granite, two pointed arches (the flight line
// along 50th goes through the north one; the south one stands over the
// avenue), with the cables and suspenders along both kerbs of 50th.
export const BRIDGE = { x: AVE.sixth, t: 11, line: ST.s50, span: 22, pier: 10, pillar: 9, spring: 22, top: 88, reach: 42 };

// The Flatiron Building's footprint: the 5th Ave face at x = 15, the
// Broadway face slanting from the prow (3 m wide at 23rd St) to 41 m at 22nd.
export const FLATIRON = { x0: 15, z0: 12, z1: 70, prow: 3, base: 26, h: 87, east: (z) => 15 + 3 + ((z - 12) / 58) * 23 };

// Empire State: west side of 5th, south of 34th. Set back 13 m from 5th
// Avenue's kerb so the square at 5th & 34th has room for its A ring.
export const ESB = { x0: AVE.sixth + AK, x1: AVE.fifth - 28, z0: ST.s34 + 14, z1: ST.s28 - 16 };

// Times Square: the open bowtie on 7th Avenue, 42nd to 47th St.
export const TS = { x0: AVE.seventh - 36, x1: AVE.seventh + 36, z0: ST.s50 + 10, z1: ST.s42 - 10 };

// The solids (see sim/world.js: boxes, optionally raised with y0;
// clearance 0 lets ordinary buildings stand right against them).
// Blocks: 5th-6th is x -85..-15, 6th-7th -185..-115, 7th-8th -285..-215,
// 5th-Madison 15..85; 23rd-28th is z -60..-10, 28th-34th -130..-80,
// 34th-42nd -200..-150, 42nd-45th -270..-220, 45th-50th -340..-290,
// 50th-55th -410..-360, 55th-59th -480..-430.
export function nyLandmarks() {
  const L = [];
  const box = (kind, x0, x1, z0, z1, h, extra = {}) => L.push({ kind, ...R(x0, x1, z0, z1), h, clearance: 0, ...extra });
  const L0 = LIBERTY;

  // --- Madison Square Park, 23rd to 34th between 5th and Madison (a lawn:
  // keeps the street grid, its traffic and the lots out)
  box("ny-park", AVE.fifth + AK, AVE.madison - AK, ST.s34 + SK, ST.s23 - SK, 0.05);
  // --- Liberty Plaza: granite paving across Fifth Avenue between 42nd
  // and 45th (keeps the lots and the avenue's traffic out)
  box("ny-plaza", L0.plaza.x0, L0.plaza.x1, L0.plaza.z0, L0.plaza.z1, 0.05);
  // --- Statue of Liberty (she faces +z; local z runs along her facing)
  {
    // the star's points: a cross and a square together reach every point
    const r = L0.fortR, c = r * 0.58, q = r * 0.72;
    box("liberty", L0.x - r, L0.x + r, L0.z - c, L0.z + c, L0.fortH);
    box("liberty", L0.x - c, L0.x + c, L0.z - r, L0.z + r, L0.fortH);
    box("liberty", L0.x - q, L0.x + q, L0.z - q, L0.z + q, L0.fortH);
  }
  box("liberty", L0.x - L0.baseW / 2, L0.x + L0.baseW / 2, L0.z - L0.baseW / 2, L0.z + L0.baseW / 2, L0.baseH);
  {
    const P = L0.pedW / 2, Pz = L0.pedD / 2, k = L0.k, fz = L0.z - L0.back, D = L0.deck;
    // the pedestal behind the deck, and the deck in front of her feet
    box("liberty", L0.x - P, L0.x + P, L0.z - Pz, D.z - D.d / 2, L0.pedTop, { y0: L0.baseH });
    box("liberty-deck", D.x - D.w / 2, D.x + D.w / 2, D.z - D.d / 2, D.z + D.d / 2, D.y, { y0: L0.baseH });
    // the figure: the robe to the shoulders, then the head and crown
    box("liberty", L0.x - 5 * k, L0.x + 5 * k, fz - 5 * k, fz + 5 * k, L0.pedTop + 25.2 * k, { y0: L0.pedTop });
    box("liberty", L0.x - 2.6 * k, L0.x + 2.6 * k, fz - 2.4 * k, fz + 2.6 * k, L0.figTop, { y0: L0.pedTop + 25.2 * k });
    // the raised right arm and torch, out to her right (-x here)
    const rx = -L0.face.z, rz = L0.face.x;
    const ax = L0.x + rx * 3.9 * k, az = fz + rz * 3.9 * k;
    box("liberty", ax - 1.9 * k, ax + 1.9 * k, az - 1.9 * k, az + 2.4 * k, L0.torchTop, { y0: L0.pedTop + 22 * k });
  }

  // --- Flatiron Building: the wedge south of 23rd between 5th Ave and
  // Broadway, its narrow prow to the north (boxes stepped under the slant)
  // (the wedge's east face runs from the prow at (15, 12), 3 m wide, to
  // (41, 70); each step reaches out to the face at its south end)
  for (let k = 0; k < 6; k++) {
    const z0 = 12 + (k * 58) / 6, z1 = 12 + ((k + 1) * 58) / 6;
    box("flatiron", 15, FLATIRON.east(z1), z0, z1, FLATIRON.h);
  }

  // --- Empire State Building: limestone setbacks to the 86th-floor deck,
  // then the mooring mast and antenna (381 m roof, 443 m tip). Only what
  // is under the 120 m flight ceiling matters for flying.
  box("esb", ESB.x0, ESB.x1, ESB.z0, ESB.z1, 25);
  box("esb", ESB.x0 + 4, ESB.x1 - 4, ESB.z0 + 4, ESB.z1 - 4, 90);
  box("esb", ESB.x0 + 9, ESB.x1 - 9, ESB.z0 + 7, ESB.z1 - 7, 262);

  // --- New York Public Library (behind its terrace and lions, facing 5th)
  // and Bryant Park behind it, 40th to 42nd
  box("nypl", -64, -40, -198, -158, 26);
  box("nypl-terrace", -40, -22, -196, -160, 1.4);
  box("ny-park", -85, -64, -200, -150, 0.05);

  // --- Macy's Herald Square, north side of 34th between 6th and 7th
  // (from 6th Ave to 50 m short of 7th, and 18 m back from 34th's centre
  // line, so the A/B/C square at 7th & 34th and the burger float have room)
  box("macys", -150, AVE.sixth - AK, -200, ST.s34 - 18, 46);

  // --- the burger float (on 34th St: a deck, the bottom bun and fillings,
  // the raised top bun, two picks)
  {
    const B = BURGER, r = B.r, k = 0.62;
    box("burger", B.x - 11, B.x + 11, B.z - 8.5, B.z + 8.5, B.deck);
    // round layers as a cross of two boxes (inside the round outline at the corners)
    box("burger", B.x - r, B.x + r, B.z - r * k, B.z + r * k, B.stackTop);
    box("burger", B.x - r * k, B.x + r * k, B.z - r, B.z + r, B.stackTop);
    box("burger", B.x - r, B.x + r, B.z - r * k, B.z + r * k, B.bunTop - 2.5, { y0: B.bunBottom });
    box("burger", B.x - r * k, B.x + r * k, B.z - r, B.z + r, B.bunTop - 2.5, { y0: B.bunBottom });
    box("burger", B.x - r * 0.45, B.x + r * 0.45, B.z - r * 0.45, B.z + r * 0.45, B.bunTop, { y0: B.bunBottom });
    for (const sd of [-1, 1]) {
      const z = B.z + sd * B.pick;
      box("burger", B.x - 0.5, B.x + 0.5, z - 0.5, z + 0.5, B.bunTop + 7, { y0: B.stackTop });   // the pick
      box("burger", B.x - 2.3, B.x + 2.3, z - 2.3, z + 2.3, B.bunTop + 8.5, { y0: B.bunTop - 1 });   // its olive and frill
    }
  }

  // --- Times Square: screen-covered buildings on both sides of the
  // bowtie (8th Ave to the square, the square to 6th Ave), One Times
  // Square at the south end, the TKTS red steps at the north end
  for (const [x0, x1, z0, z1, h] of [
    [AVE.eighth + AK, TS.x0, -270, -246, 132], [AVE.eighth + AK, TS.x0, -246, TS.z1, 84],
    [AVE.eighth + AK, TS.x0, TS.z0, -316, 96], [AVE.eighth + AK, TS.x0, -316, -290, 62],
    [TS.x1, AVE.sixth - AK, -270, -244, 70], [TS.x1, AVE.sixth - AK, -244, TS.z1, 150],
    [TS.x1, AVE.sixth - AK, TS.z0, -318, 118], [TS.x1, AVE.sixth - AK, -318, -290, 56],
  ]) box("ts-block", x0, x1, z0, z1, h);
  box("one-ts", AVE.seventh - 34, AVE.seventh - 20, -249, -229, 111);
  {
    // on its roof: the year's numerals (12 m wide) and the ball's mast; the
    // ball itself rides above the 120 m ceiling, out of reach
    const cx = AVE.seventh - 27, cz = -239;
    box("one-ts", cx - 6, cx + 6, cz - 0.7, cz + 0.7, 118.5, { y0: 111 });
    box("one-ts", cx - 0.5, cx + 0.5, cz - 0.5, cz + 0.5, 141, { y0: 111 });
  }
  // the Broadway marquee arch: two legs and a raised sign over the street
  {
    const M = MARQUEE;
    box("marquee", M.x0, M.x0 + M.leg, M.z0, M.z1, M.top);
    box("marquee", M.x1 - M.leg, M.x1, M.z0, M.z1, M.top);
    box("marquee", M.x0, M.x1, M.z0, M.z1, M.top, { y0: M.y0 });
  }
  // the Big Apple: solid around a round tunnel along 7th Avenue
  {
    const A = APPLE, t0 = A.tunnelY - A.tunnelR, t1 = A.tunnelY + A.tunnelR;
    const r = A.r;
    box("apple", A.x - r * 0.62, A.x + r * 0.62, A.z - r * 0.62, A.z + r * 0.62, t0);
    box("apple", A.x - r * 0.88, A.x + r * 0.88, A.z - r * 0.5, A.z + r * 0.5, t0);
    box("apple", A.x - r * 0.5, A.x + r * 0.5, A.z - r * 0.88, A.z + r * 0.88, t0);
    for (const sd of [-1, 1]) {
      const xa = A.x + sd * A.tunnelR, xb = A.x + sd * r * 1.08;   // (the apple's shoulders bulge 7 %)
      box("apple", Math.min(xa, xb), Math.max(xa, xb), A.z - r * 0.78, A.z + r * 0.78, A.cy + r * 0.6);
    }
    box("apple", A.x - r * 0.78, A.x + r * 0.78, A.z - r * 0.78, A.z + r * 0.78, A.cy + r * 0.93, { y0: t1 });
    box("apple", A.x - 0.9, A.x + 0.9, A.z - 0.9, A.z + 0.9, A.cy + A.r + 6, { y0: A.cy + A.r * 0.7 });   // stem
  }
  box("tkts", AVE.seventh - 34, AVE.seventh - 16, -326, -300, 5.2);

  // --- Rockefeller Center (49th-50th, 6th to 5th): 30 Rock with its low
  // wings, Prometheus over the rink, the Maison Francaise on the Channel Gardens
  box("rock30", AVE.sixth + AK, -50, -330, -292, 48);
  box("rock30", -82, -53, -322, -300, 259);
  box("rock-low", -32, AVE.fifth - AK, -306, -292, 28);
  box("prometheus", -48, -42, -318, -306, 9);
  // Radio City Music Hall (north side of 50th at 6th), its marquee and sign
  box("radio-city", AVE.sixth + AK, -50, -410, -360, 38);
  box("radio-city", AVE.sixth + 11, -50, -364, -356, 9, { y0: 4.5 });      // the marquee over the sidewalk
  box("radio-city", AVE.sixth + 11, AVE.sixth + AK, -372, -360, 34, { y0: 6 });  // the vertical sign at the corner
  // the Brooklyn Bridge tower over 50th St: two pillars and a pier, the
  // masonry over each pointed arch raised (open below), its haunches
  {
    const B = BRIDGE, x0 = B.x - B.t / 2, x1 = B.x + B.t / 2;
    const a0 = B.line - B.span / 2, a1 = B.line + B.span / 2;           // the north arch (on the line)
    const b0 = a1 + B.pier, b1 = b0 + B.span;                            // the south arch
    box("bridge", x0, x1, a0 - B.pillar, a0, B.top);
    box("bridge", x0, x1, a1, b0, B.top);
    box("bridge", x0, x1, b1, b1 + B.pillar, B.top);
    for (const [c0, c1] of [[a0, a1], [b0, b1]]) {
      box("bridge", x0, x1, c0, c1, B.top, { y0: B.spring + 10 });
      box("bridge", x0, x1, c0, c0 + 1, B.top, { y0: B.spring + 6 });
      box("bridge", x0, x1, c1 - 1, c1, B.top, { y0: B.spring + 6 });
    }
  }
  // International Building with Atlas in its forecourt, facing St Patrick's
  box("intl-bldg", -50, AVE.fifth - AK, -410, -380, 64);
  box("atlas", -29, -21, -374, -366, 14);
  // --- St Patrick's Cathedral (east side of 5th, 50th-51st): twin spires on 5th
  box("st-pats", 34, 85, -400, -372, 36);
  box("st-pats", 62, 76, -410, -362, 32);                                 // transept
  for (const z of [-371, -401]) {
    // a square tower to 50 m, then the octagonal spire (5 m radius at its
    // foot, a point at 100 m): boxes stepped round the cone
    box("st-pats", 28, 40, z - 6, z + 6, 50);
    box("st-pats", 29, 39, z - 5, z + 5, 62);
    box("st-pats", 31, 37, z - 3, z + 3, 82);
    box("st-pats", 32.5, 35.5, z - 1.5, z + 1.5, 100);
  }

  // --- Grand Army Plaza at 59th: the Plaza Hotel, the Pulitzer Fountain,
  // the GM Building and its glass cube
  box("plaza-hotel", AVE.sixth + AK, -50, -480, -430, 76);
  box("pulitzer", -40, -28, -464, -452, 9.5);
  box("gm-bldg", 38, AVE.madison - AK, -478, -434, 214);
  box("cube", 19, 29, -470, -460, 10);
  // --- Central Park, from 59th St north (a lawn: streets and lots stay out)
  box("central-park", -470, AVE.fifth - AK, -820, ST.s59 - SK, 0.05);
  box("sherman", -40, -30, -518, -506, 9);                          // the gilded General Sherman, at the park's corner

  // --- skyline: Chrysler Building and Grand Central on 42nd (east of
  // 5th), the MetLife slab, Billionaires' Row on 57th, One World Trade far south
  box("chrysler", 236, 268, -256, -222, 70);
  box("chrysler", 242, 262, -250, -228, 242);
  box("chrysler", 246, 258, -245, -233, 319);
  box("grand-central", 140, 182, -262, -222, 38);
  box("metlife", 140, 184, -298, -268, 246);
  box("pencil", -248, -226, -474, -446, 472, { tint: 0xa9b6c2, glass: true });     // Central Park Tower
  box("pencil", -150, -134, -476, -446, 435, { tint: 0xc98f6a });                  // 111 West 57th
  box("pencil", -180, -158, -470, -440, 306, { tint: 0x5d7fa6, glass: true });     // One57
  box("pencil", 232, 260, -474, -446, 426, { tint: 0xe9e6de });                    // 432 Park Avenue
  box("one-wtc", 20, 64, 860, 904, 541);
  // the San Remo's twin towers on Central Park West, across the park
  box("san-remo", -540, -480, -960, -900, 70);
  for (const z of [-948, -912]) box("san-remo", -530, -506, z - 9, z + 9, 122);
  // the rest of Manhattan round the district, out to the haze: plain
  // solid blocks (the street grid's own lots stop at the map's edge)
  farCity(L);
  return L;
}

// A ring of distant blocks outside the district's own grid (its edge is
// the route's extent plus city.margin), leaving Central Park's lawn to
// run on north between Fifth Avenue and Central Park West.
export const DISTRICT = { x0: -440, x1: 285, z0: -770, z1: 240 };
function farCity(L) {
  let seed = 1811;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const D = DISTRICT, pad = 30, out = 380, step = 48;
  for (let x = D.x0 - out; x <= D.x1 + out; x += step) for (let z = D.z0 - out; z <= D.z1 + out; z += step) {
    const w = 26 + rnd() * 16, d = 24 + rnd() * 16, h = 30 + rnd() ** 2 * 170, jx = (rnd() - 0.5) * 8, jz = (rnd() - 0.5) * 8;
    const cx = x + jx, cz = z + jz;
    if (cx + w / 2 > D.x0 - pad && cx - w / 2 < D.x1 + pad && cz + d / 2 > D.z0 - pad && cz - d / 2 < D.z1 + pad) continue;
    if (cx + w / 2 > -480 && cx - w / 2 < -5 && cz < D.z0) continue;                 // Central Park, on north
    if (Math.abs(cx - 42) < 60 && Math.abs(cz - 882) < 60) continue;               // One World Trade
    if (cx + w / 2 > -545 && cx - w / 2 < -475 && cz < -895 && cz > -965) continue; // the San Remo
    L.push({ kind: "far", x: cx, z: cz, w, d, h, clearance: 0 });
  }
}

// ---------------------------------------------------------------- the map
export const newYork = {
  id: "new-york",
  name: "New York",
  blurb: "Midtown Manhattan, packed close: the Empire State, Times Square, Rockefeller Center and Central Park, with Lady Liberty at the head of Fifth Avenue.",
  city: {
    seed: 1625,
    margin: 240,
    startClear: 24,
    grid: GRID,
    lots: { frontage: [14, 30], split: 40 },
    near: [40, 96], far: [26, 82], nearDist: 110,
    tower: { chance: 0.035, h: [100, 140] },
    supertall: 0,
    parkChance: 0,
    landmarks: nyLandmarks(),
  },
  theme: {
    // a clear early-summer afternoon (25 °C): sun in the south-west,
    // behind you on the way north, lighting the faces you fly toward
    skyTop: 0x5d95d6, skyLow: 0xdce7ef, sun: 0xfff0d6, sunIntensity: 2.5, sunDir: [-0.42, 0.62, 0.66],
    hemiSky: 0xdfe9f5, hemiGround: 0x5f5a52, hemiIntensity: 1.1, exposure: 1.05,
    ground: "#7f7f7b", road: "#4f5154", roadLine: "#e2d39a",
    // limestone, red and brown brick, tan, grey stone, cream terra cotta, soot
    buildings: [0xd8cfbf, 0xa3523c, 0x8a5c46, 0xc9b38f, 0x9aa0a6, 0xe6dcc6, 0x7b6f66, 0xb98a6a, 0xcfc6b2, 0x94504a],
    windowColor: "#56677a", litWindows: false, night: false, fogFar: 1900,
    asphalt: "#36383c", centerLine: "#e8c95a",
  },
  env: { parkColor: 0x5f8a4a, plazaColor: 0xc4beb2, clouds: 22, glassMinH: 104, maxCars: 320, waterTanks: 0.6, punched: 0.62 },
  // the set pieces are drawn in new-york-scene.js (browser only)
  decorate: (ctx) => drawNewYork(ctx),
};
