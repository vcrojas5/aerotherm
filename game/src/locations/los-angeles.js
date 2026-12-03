// ============================================================
// Los Angeles: the Dinner Rush city. A compact LA (about 0.8 x 1.1 km)
// on a warm night, the real pieces moved close together: the Santa
// Monica beach and pier on the west, Venice's Windward Avenue to the
// south, a freeway stack in the middle, Hollywood Boulevard to the north
// and, behind it, the Hollywood sign on the hills with an observatory on
// the next spur. The Santa Monica Mountains run down to the sea.
//
//   x east, z south (north is -z), metres; see src/sim/world.js.
//
//      mountains ~~~~~~~ HOLLYWOOD (sign) ~~~~~ observatory ~~~~~~~
//                        villa (h3)
//      ~ ~ ~        ===== Hollywood Blvd ==== hot dogs (r3) == record tower
//    ocean | beach |   depot (start)            |
//   pier ==========  Ocean Front Walk            | freeway (north-south)
//   tacos (r1)  Ferris wheel                 lofts (h2)
//      ~ ~ ~   |  surf  |             ===========+========= freeway (east-west)
//    lifeguard HQ (h1) == VENICE sign == Windward Ave == donut (r2)
//
// Larger than life on purpose: the hero pieces are scaled up so they read
// from anywhere on the route (the Ferris wheel 72 m across, the real one
// 26 m; HOLLYWOOD at 1.8 times; a 23 m donut; a 30 m clapperboard).
//
// How the drone meets each landmark (the delivery legs, missions.js
// ROUTE_LA_DELIVERY): the pier's taco shack sits right behind the giant
// Ferris wheel, and the straight line to the lifeguard HQ goes through
// the wheel, 20 m east of its hub: at the guide's height (pad roof + 8 m)
// and at the test pilot's 25-34 m cruise it is inside the rim, between two
// of the six spokes. The lifeguard HQ is at the beach end of Windward
// Avenue, so the way to the donut stand is straight up the street, under
// the VENICE sign. The drive-in's giant donut stands on a pylon in its car
// park, its hole on the line to the next customer: leave through the hole.
// The lofts-to-hot-dogs leg ends under a giant clapperboard ("lights,
// camera, action") over Hollywood Boulevard. The villa sits on the hill
// right under the HOLLYWOOD letters, which are big enough to fly through
// (8 m gaps, 8.6 m x 15 m holes in the O's and the D).
//
// Every solid the drone can hit is in city.landmarks (boxes, many raised:
// y0 > 0 is clear underneath; the hills are pyramids, solid along their
// faces). decorate() draws each landmark from the same constants, so what
// you see is what you hit; thin parts follow world.js's rule that a drone
// meeting a roof less than 1 m below its top is lifted onto it. Along the
// straight lines between pads nothing blocks the 25-34 m band the keyboard
// test pilot cruises in (test/location-los-angeles.test.js checks it).
// Kept real: the West Coaster 17 m; lifeguard towers about 4.5 m; the
// pier deck 3.5 m over the water.
// ============================================================

// ---------------------------------------------------------------- layout
// The street grid (maps: city.grid): avenues every 80 m (x = 80 k),
// streets every 64 m (z = 64 k): Hollywood Blvd is the street at z = -320,
// Windward Ave the one at z = 128, the east-west freeway runs over the
// street at z = 0 and the north-south one over the avenue at x = 0.
export const GRID = { avenue: { spacing: 80, width: 16 }, street: { spacing: 64, width: 14 } };
export const COAST = { shore: -330, beachEast: -168, north: -480 };   // ocean west of shore; sand to beachEast; mountains reach the sea north of `north`
export const BLVD = { z: -320, x0: -230, x1: 260 };                    // Hollywood Boulevard (Walk of Fame)
export const WINDWARD = { z: 128 };

// The stops and the depot (missions.js uses these, so the route and the
// scenery can never drift apart).
export const LA_STOPS = {
  hub: { x: -120, z: -160 },
  r1: { id: "r1", kind: "restaurant", name: "Pier Taco Shack", x: -262, z: -80, roof: 8.5 },
  h1: { id: "h1", kind: "home", name: "Lifeguard HQ", x: -264, z: 128, roof: 9 },
  r2: { id: "r2", kind: "restaurant", name: "Big Donut Drive-In", x: -40, z: 128, roof: 6.5 },
  h2: { id: "h2", kind: "home", name: "Mid-City Lofts", x: 40, z: -160, roof: 14 },
  r3: { id: "r3", kind: "restaurant", name: "Hollywood Dog Stand", x: 40, z: -352, roof: 8 },
  h3: { id: "h3", kind: "home", name: "Hilltop Villa", x: 0, z: -530, roof: 16 },
};

// Santa Monica Pier: a ramp down from Ocean Front Walk, the main deck,
// Pacific Park's platform on its south side (Ferris wheel, roller coaster)
// and a wider end platform. Deck 3.5 m above the water on pilings.
export const PIER = { z: -80, half: 12, x0: -168, ramp: 24, x1: -470, deck: 3.5, thick: 0.8,
  park: { x0: -324, x1: -200, z0: -68, z1: -32 }, end: { x0: -470, x1: -440, z0: -98, z1: -62 } };
// The Ferris wheel, larger than life: 72 m across, its top 76 m up (the
// real Pacific Wheel is 26 m across). Plane along x (you see its face from
// the beach), so you fly through it north-south. The gondolas ride round
// inside the rim's 3.5 m deep band, so the turning wheel's solid (a ring,
// the same shape at every angle) never moves; six spokes leave sectors 60
// degrees wide. The taco-to-lifeguard leg crosses the plane 20 m east of
// the hub: at the test pilot's 25-34 m that is the lower east sector, and
// at the guide's 16.6 m too (inside the band's inner edge).
const WHEEL_CROSS_X = LA_STOPS.r1.x + ((LA_STOPS.h1.x - LA_STOPS.r1.x) * (-42 - LA_STOPS.r1.z)) / (LA_STOPS.h1.z - LA_STOPS.r1.z);
export const WHEEL = { x: WHEEL_CROSS_X - 20, z: -42, hub: 40, R: 36, band: 3.5, depth: 3.2, spokes: 6, spokeW: 0.8, cars: 24, legZ: 6, legFoot: 22, turn: 150 };
export const COASTER = { x0: -248, x1: -206, z0: -64, z1: -36, top: 17 };
export const ARCH = { x: -181, z: PIER.z, y0: 8, h: 14.5, span: 26 };         // the neon arch over the pier entrance (big and bright)
export const VENICE_SIGN = { x: -140, z: WINDWARD.z, span: 12.6, y0: 12, h: 15.4 };
// The drive-in's giant donut stands in its car park on a pylon, 22 m up the
// line to the lofts, hole facing the way you leave (a drive-through donut,
// like La Puente's): its hole is at 15 m, where the guide runs.
const DONUT_Z = LA_STOPS.r2.z - 22;
export const DONUT = { x: LA_STOPS.r2.x + ((LA_STOPS.h2.x - LA_STOPS.r2.x) * (DONUT_Z - LA_STOPS.r2.z)) / (LA_STOPS.h2.z - LA_STOPS.r2.z), z: DONUT_Z, cy: 13, R: 8, r: 3.4 };
export const HOTDOG = { x: LA_STOPS.r3.x, z: LA_STOPS.r3.z + 10, y: LA_STOPS.r3.roof, len: 16, bun: 2.6 };
export const SURFBOARDS = { x: -232, z: -262, n: 3, step: 8, w: 3.6, t: 0.7, h: 18 };
// "Lights, camera, action": a giant clapperboard arch over Hollywood
// Boulevard (its legs on the median), right on the lofts-to-hot-dogs leg,
// in front of the stand: the slate (18.6-23.2 m) is just above the guide's
// height there (17 m), so you dive under it to the pad, or hop over.
export const CLAPPER = { x: LA_STOPS.h2.x, z: BLVD.z, span: 30, leg: 1.2, y0: 18.6, slate: 23.4, stick: 24.6 };
// a giant taco on the taco shack's west roof edge (flat side down)
export const TACO = { x: LA_STOPS.r1.x - 8.8, z: LA_STOPS.r1.z, y: LA_STOPS.r1.roof, r: 4.5, t: 3.4 };
export const SKATE = { x: -184, z: 64, w: 17, d: 34 };
// Freeways: an east-west one (the 10) at 8 m and a north-south one (the
// 405) at 17 m, crossing in a stack with a curved flyover between them;
// the first row of lots along them is landscaped (clearance), so the
// decks stand clear of the buildings as LA's do.
export const FREEWAY = { ewZ: 0, ewX0: -60, ewX1: 420, ewY: 8, nsX: 0, nsZ0: -200, nsZ1: 420, nsY: 17, w: 14, thick: 1.4, rampLen: 88, clear: 7, lamp: 5 };
export const FLYOVER = { cx: 64, cz: -64, R: 64, w: 8, n: 18 };
export const PALACE = { x: -120, z: -360 };                                   // the pagoda movie palace (forecourt on the Boulevard)
export const RECORDS = { x: 120, z: -362, r: 10, h: 44, spire: 22 };          // the round tower like a stack of records
export const OBSERVATORY = { x: 190, z: -540, terrace: 28 };

// "Out-N-Back Burger": a classic red-and-white Southern California
// drive-thru (an homage, not anyone's real name or logo) on the block
// west of USC, across the avenue from the engineering building: the
// stand with its red roof stripe and walk-up window, a pad on its flat
// roof (kind "burger-pad"), the drive-thru lane wrapping round it with a
// queue of cars, crossed palms in an X on the corner, and the giant sign
// on its pole: the name box over a tilted yellow arrow, edged in chasing
// bulbs (26 m: larger than life, lit at night). The legs to and from it
// meet it from the north-west and leave east; the sign and the palms
// stand on the south corners, out of their way.
export const BURGER = {
  x0: 40, x1: 60, z0: 276, z1: 290, h: 7, clear: 16,              // the stand (clear: no city lots round it)
  pad: { x: 50, z: 283, w: 12, t: 0.4 },
  sign: { x: 31, z: 303, pole: 26, y0: 20, w: 14, t: 0.8, arrow: { y0: 13.4, y1: 19.8, z0: 290.5, z1: 311.5 } },
  palms: [{ x: 66, z: 306, lean: 1 }, { x: 72, z: 306, lean: -1 }],   // planted 6 m apart, leaning across each other in an X
  palmH: 15, palmLean: 0.36,
  lane: [[78, 296], [35, 296], [35, 270], [66, 270], [78, 270]],       // the drive-thru: in from the avenue, round the stand, out
};

// USC: a compact, larger-than-life corner of the University of Southern
// California, south of the east-west freeway and east of the north-south
// one (the real campus sits between the 10 and the 110), off every
// delivery leg. Trousdale Parkway, the palm-lined walk, runs north-south
// through it (x = 160, where the avenue would be) from the "USC" gate on
// the street at z = 64. West of it: Doheny Memorial Library (red brick,
// arched windows, the octagonal lantern) and the engineering building
// ("USC Viterbi", Aerospace & Mechanical Engineering) whose roof carries
// a pad (kind "usc-pad") for Prof. Penkova's AME 310 delivery. East of
// it: Von KleinSmid Center with its armillary globe, Bovard Auditorium
// and its tower, and a giant Trojan helmet on the lawn. Tommy Trojan
// stands in the middle of the walk on his plinth, 11 m tall (the real
// bronze is about 2.5 m). Cardinal #990000 and gold #FFCC00.
export const USC = {
  x0: 88, x1: 248, z0: 71, z1: 313,                     // the campus (no lots, no streets inside)
  mall: { x: 160, w: 16 },                                // Trousdale Parkway
  gate: { z: 79, half: 12, pillar: 2.6, y0: 11.5, h: 16.2, d: 1.6 },
  tommy: { x: 160, z: 186, plinth: 6, pw: 4.6, top: 17.4, plaza: 13 },
  doheny: { x0: 98, x1: 146, z0: 98, z1: 150, wall: 18, h: 22, lantern: { x: 122, z: 124, r: 5.5, h: 33 } },
  vkc: { x0: 178, x1: 226, z0: 92, z1: 136, h: 16, tower: { x0: 180, x1: 190, z0: 94, z1: 104, h: 33 }, globe: 3 },
  bovard: { x0: 176, x1: 226, z0: 160, z1: 206, wall: 17, h: 21, tower: { x0: 176, x1: 186, z0: 160, z1: 170, h: 40, cap: 47 } },
  viterbi: { x0: 98, x1: 146, z0: 226, z1: 278, h: 20 },
  pad: { x: 122, z: 252, w: 16, t: 0.4 },                  // the rooftop pad on the engineering building
  sign: { x: 122, z: 238, w: 14, h: 3.2 },                 // "AME 310 · Prof. Penkova" on the roof, north of the pad
  helmet: { x: 206, z: 258, plinth: 1.6 },
  // more red-brick halls round the helmet's lawn (the library and a hall of classrooms)
  halls: [{ x0: 222, x1: 246, z0: 208, z1: 240, wall: 15, h: 18 }, { x0: 178, x1: 246, z0: 288, z1: 308, wall: 13, h: 16 }],
  lawnPalms: [[188, 236], [226, 254], [188, 280], [226, 280]],
};

// Hills: square pyramids (sim/world.js), solid along their faces. A row
// of low foothills (14 m, 19 degree slopes) carries the sign and the
// villa; the mountains behind rise to 112 m (under the 120 m ceiling).
// Pyramids wider than 150 m get tomb fields in world.js: keep them under.
const FOOT = { z: -530, h: 14, w: 93, xs: [-120, -80, -40, 0, 40, 80, 120] };
const SIGN_RIDGE_Z = -655;
// The mountains: many overlapping peaks (a seeded scatter), so the range
// reads as rugged ridges, not as a few pyramids. Kept off the sign's
// slope, the villa and the beach.
function mountains() {
  let seed = 31337; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const out = [];
  for (let k = 0; out.length < 70 && k < 2000; k++) {
    const x = -660 + rnd() * 1320, z = -600 - rnd() * 320, w = 60 + rnd() * 90;
    const north = Math.min(1, (-z - 600) / 260);
    const h = Math.min(112, (w / 2) * (0.5 + rnd() * 0.45) * (0.75 + 0.45 * north));
    const south = z + w / 2;
    if (Math.abs(x) - w / 2 < 210 ? south > -620 : south > -500) continue;   // behind the sign's ridge; elsewhere down to the foothills
    if (h < 26) continue;
    out.push({ x: Math.round(x), z: Math.round(z), w: Math.round(w), h: Math.round(h * 10) / 10 });
  }
  return out;
}
export const MT_LEE = { x: -60, z: -715, h: 104, w: 150, mast: 22 };
export const HILLS = [
  // the foothill row that carries the sign and the villa
  ...FOOT.xs.map((x) => ({ x, z: FOOT.z, w: FOOT.w, h: FOOT.h })),
  // the sign's ridge: a row of peaks whose south faces meet in one even slope (24.8 m up at the sign's line)
  ...[-150, -100, -50, 0, 50, 100, 150].map((x) => ({ x, z: SIGN_RIDGE_Z, w: 150, h: 62 })),
  // a gentle grassy apron from behind Hollywood Blvd up to the foothills (nothing built on it, so the sign shows)
  ...[-210, -150, -90, -30, 30, 90, 150, 210].map((x) => ({ x, z: -455, w: 130, h: 8 })),
  // Mount Lee (radio masts on top) and the range
  { x: MT_LEE.x, z: MT_LEE.z, w: MT_LEE.w, h: MT_LEE.h },
  ...mountains(),
  // Griffith-style observatory spur, with shoulders banked up against the terrace walls
  { x: OBSERVATORY.x, z: OBSERVATORY.z, w: 110, h: 28 },
  { x: OBSERVATORY.x - 36, z: OBSERVATORY.z, w: 44, h: 22 }, { x: OBSERVATORY.x + 36, z: OBSERVATORY.z, w: 44, h: 22 },
  { x: OBSERVATORY.x - 14, z: OBSERVATORY.z + 18, w: 34, h: 21 }, { x: OBSERVATORY.x + 14, z: OBSERVATORY.z + 18, w: 34, h: 21 },
];

// Height of the hills at (x, z): the highest pyramid face there.
export function hillHeight(x, z) {
  let h = 0;
  for (const p of HILLS) {
    const r = Math.max(Math.abs(x - p.x), Math.abs(z - p.z));
    if (r < p.w / 2) h = Math.max(h, p.h * (1 - r / (p.w / 2)));
  }
  return h;
}

// HOLLYWOOD, larger than life: the real letters (13.7 m tall, 9.4-12 m
// wide, 4.5 m apart) at 1.8 times their size, high on the slope behind the
// villa. Each letter is a set of rectangles (u across, v up, metres, from
// the letter's lower left), the diagonals of Y and W as stair steps that
// cover the slanted strokes drawn over them. The O and D holes are 8.6 m x
// 15.3 m, the gaps 8.1 m: fly through them.
const K = 1.8;
export const SIGN = { z: -610, scale: K, H: 13.7 * K, s: 2.6 * K, gap: 4.5 * K, panel: 0.8, frame: 2.0 };
const H_ = SIGN.H, S_ = SIGN.s;
const ring = (W) => [[0, 0, S_, H_], [W - S_, 0, S_, H_], [S_, 0, W - 2 * S_, S_], [S_, H_ - S_, W - 2 * S_, S_]];
// a slanted stroke from (u0, v0) to (u1, v1), width w: drawn as one
// rotated bar, solid as `steps` boxes that each cover their slice of it
function stroke(u0, v0, u1, v1, w, steps) {
  const len = Math.hypot(u1 - u0, v1 - v0), cos = Math.abs(v1 - v0) / len;
  const half = w / 2 / Math.max(cos, 0.2);                   // horizontal half width of the bar
  const rects = [];
  for (let i = 0; i < steps; i++) {
    const a = i / steps, b = (i + 1) / steps;
    const ua = u0 + (u1 - u0) * a, ub = u0 + (u1 - u0) * b, va = v0 + (v1 - v0) * a, vb = v0 + (v1 - v0) * b;
    rects.push([Math.min(ua, ub) - half, Math.min(va, vb), Math.abs(ub - ua) + 2 * half, Math.abs(vb - va)]);
  }
  return { bar: [u0, v0, u1, v1, w], rects };
}
const Y_ARM_L = stroke(5.25 * K, 7.2 * K, 1.3 * K, H_, S_, 8), Y_ARM_R = stroke(5.25 * K, 7.2 * K, 9.2 * K, H_, S_, 8);
const W_S = [stroke(1.2 * K, H_, 3.4 * K, 0, 2.3 * K, 10), stroke(3.4 * K, 0, 6 * K, 9.6 * K, 2.3 * K, 8), stroke(6 * K, 9.6 * K, 8.6 * K, 0, 2.3 * K, 8), stroke(8.6 * K, 0, 10.8 * K, H_, 2.3 * K, 10)];
const k = (rects) => rects.map((r) => r.map((v) => v * K));
export const LETTERS = [
  { ch: "H", W: 10.2 * K, rects: [[0, 0, S_, H_], [10.2 * K - S_, 0, S_, H_], [S_, 5.6 * K, 10.2 * K - 2 * S_, 2.5 * K]] },
  { ch: "O", W: 10 * K, rects: ring(10 * K) },
  { ch: "L", W: 9.4 * K, rects: [[0, 0, S_, H_], [S_, 0, 9.4 * K - S_, S_]] },
  { ch: "L", W: 9.4 * K, rects: [[0, 0, S_, H_], [S_, 0, 9.4 * K - S_, S_]] },
  { ch: "Y", W: 10.5 * K, rects: [[5.25 * K - S_ / 2, 0, S_, 7.2 * K], ...Y_ARM_L.rects, ...Y_ARM_R.rects], bars: [Y_ARM_L.bar, Y_ARM_R.bar] },
  { ch: "W", W: 12 * K, rects: W_S.flatMap((st) => st.rects), bars: W_S.map((st) => st.bar) },
  { ch: "O", W: 10 * K, rects: ring(10 * K) },
  { ch: "O", W: 10 * K, rects: ring(10 * K) },
  { ch: "D", W: 10 * K, rects: [[0, 0, S_, H_], ...k([[2.6, 13.7 - 2.6, 5.2, 2.6], [2.6, 0, 5.2, 2.6], [10 - 2.6, 1.8, 2.6, 13.7 - 3.6], [6.8, 0.6, 2.6, 1.8], [6.8, 13.7 - 2.4, 2.6, 1.8]])] },
];
// letters staggered up and down the slope a little, as on the real hill
const STAGGER = [0, -2.5, 1.4, -1, 2, 0, -2, 1, -0.6];
export function letterLayout() {
  const total = LETTERS.reduce((a, l) => a + l.W, 0) + SIGN.gap * (LETTERS.length - 1);
  let u = -total / 2;
  return LETTERS.map((l, i) => {
    const z = SIGN.z + STAGGER[i];                                  // the panel's front face (south)
    const zb = z - SIGN.panel - SIGN.frame;                          // back of the frame
    // base: the lowest hill height under the letter's footprint, less a little (it stands in the ground)
    let base = Infinity;
    for (let k = 0; k <= 8; k++) for (const zz of [z, zb]) base = Math.min(base, hillHeight(u + (l.W * k) / 8, zz));
    const out = { ...l, x0: u, z, zb, base: base - 0.3 };
    u += l.W + SIGN.gap;
    return out;
  });
}

// ---------------------------------------------------------------- solids
const box = (kind, x, z, w, d, h, y0 = 0, clearance = 0) => ({ kind, x, z, w, d, h, ...(y0 > 0 ? { y0 } : {}), clearance });

function pierSolids() {
  const P = PIER, out = [], top = P.deck, y0 = P.deck - P.thick;
  // ramp from the walk up onto the deck (4 steps; drawn as a slope)
  for (let i = 0; i < 4; i++) out.push(box("la-pier", P.x0 - (i + 0.5) * (P.ramp / 4), P.z, P.ramp / 4, 2 * P.half, (top * (i + 1)) / 4));
  const deckX0 = P.x0 - P.ramp;
  out.push(box("la-pier", (deckX0 + P.x1) / 2, P.z, deckX0 - P.x1, 2 * P.half, top, y0));
  const pk = P.park, en = P.end;
  out.push(box("la-pier", (pk.x0 + pk.x1) / 2, (pk.z0 + pk.z1) / 2, pk.x1 - pk.x0, pk.z1 - pk.z0, top, y0));
  out.push(box("la-pier", (en.x0 + en.x1) / 2, (en.z0 + en.z1) / 2, en.x1 - en.x0, en.z1 - en.z0, top, y0));
  // pilings under the decks (you can fly under the pier between them)
  for (const x of pilingXs(deckX0, P.x1)) for (const z of [-90.5, -83.5, -76.5, -69.5]) out.push(box("la-piling", x, z, 0.7, 0.7, y0));
  for (const x of pilingXs(pk.x1, pk.x0)) for (const z of [-61, -52, -43, -34]) out.push(box("la-piling", x, z, 0.7, 0.7, y0));
  for (const x of pilingXs(en.x1, en.x0)) for (const z of [-96, -62]) out.push(box("la-piling", x, z, 0.7, 0.7, y0));
  // railings (1.1 m) along both edges of the main deck and round the park
  for (const z of [P.z - P.half + 0.1, P.z + P.half - 0.1]) {
    const segs = z > P.z ? [[deckX0, pk.x1], [pk.x0, en.x1]] : [[deckX0, en.x1]];
    for (const [a, b] of segs) out.push(box("la-rail", (a + b) / 2, z, Math.abs(a - b), 0.2, top + 1.1, top));
  }
  out.push(box("la-rail", (pk.x0 + pk.x1) / 2, pk.z1 - 0.1, pk.x1 - pk.x0, 0.2, top + 1.1, top));
  // lamp posts along the main deck (4.5 m)
  for (const x of lampXs()) for (const z of [P.z - P.half + 0.6, P.z + P.half - 0.6]) out.push(box("la-lamp", x, z, 0.3, 0.3, top + 4.5, top));
  return out;
}
export function pilingXs(a, b) { const out = []; for (let x = a - 4; x > b + 1; x -= 8) out.push(x); return out; }
export function lampXs() {
  const out = [];
  for (let x = PIER.x0 - PIER.ramp - 6; x > PIER.x1 + 4; x -= 12) {
    if (Math.abs(x - LA_STOPS.r1.x) < 14) continue;                   // not beside the taco shack's pad
    out.push(x);
  }
  return out;
}

// Ferris wheel solids: the rim band (48 boxes round the circle, each the
// bounding box of its slice of the band), six spokes, the hub and axle,
// two A-frames. The gondolas ride inside the band, so nothing solid moves.
export function wheelSolids() {
  const W = WHEEL, out = [], n = 48, cx = W.x, cy = W.hub, r0 = W.R - W.band;
  const add = (x0, x1, y0, y1, z, d) => out.push(box("la-wheel", (x0 + x1) / 2, z, x1 - x0, d, y1, y0));
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * 2 * Math.PI, a1 = ((i + 1) / n) * 2 * Math.PI;
    const pts = [[W.R, a0], [W.R, a1], [r0, a0], [r0, a1]].map(([r, a]) => [Math.cos(a) * r, Math.sin(a) * r]);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    add(cx + Math.min(...xs), cx + Math.max(...xs), cy + Math.min(...ys), cy + Math.max(...ys), W.z, W.depth);
  }
  for (const a of spokeAngles()) {
    const ra0 = 2.6, steps = 16;
    for (let i = 0; i < steps; i++) {
      const ra = ra0 + ((r0 - ra0) * i) / steps, rb = ra0 + ((r0 - ra0) * (i + 1)) / steps;
      const xa = Math.cos(a) * ra, xb = Math.cos(a) * rb, ya = Math.sin(a) * ra, yb = Math.sin(a) * rb, hw = W.spokeW / 2;
      add(cx + Math.min(xa, xb) - hw, cx + Math.max(xa, xb) + hw, cy + Math.min(ya, yb) - hw, cy + Math.max(ya, yb) + hw, W.z, 1.2);
    }
  }
  add(cx - 2.6, cx + 2.6, cy - 2.6, cy + 2.6, W.z, 2 * W.legZ + 1.6);             // hub and axle
  for (const sz of [-1, 1]) for (const sx of [-1, 1]) {
    const steps = 18;
    for (let i = 0; i < steps; i++) {
      const ya = PIER.deck + ((cy - PIER.deck) * i) / steps, yb = PIER.deck + ((cy - PIER.deck) * (i + 1)) / steps;
      const xa = cx + sx * W.legFoot * (1 - i / steps), xb = cx + sx * W.legFoot * (1 - (i + 1) / steps);
      add(Math.min(xa, xb) - 0.6, Math.max(xa, xb) + 0.6, ya, yb, W.z + sz * W.legZ, 1.2);
    }
  }
  return out;
}
// spokes at 0, 60, 120 ... degrees (one level with the hub each side)
export const spokeAngles = () => Array.from({ length: WHEEL.spokes }, (_, k) => (k * 2 * Math.PI) / WHEEL.spokes);

// The West Coaster: a closed track on Pacific Park's platform. Points
// (x, z, height of the rail) round the loop; each piece's solid is its
// bounding box (the train fits inside it), with a support under every
// other point.
export function coasterTrack() {
  const C = COASTER, d = PIER.deck;
  const pts = [];
  const cx = (C.x0 + C.x1) / 2, cz = (C.z0 + C.z1) / 2, rx = (C.x1 - C.x0) / 2 - 2, rz = (C.z1 - C.z0) / 2 - 2;
  const N = 40;
  for (let i = 0; i < N; i++) {
    const t = (i / N) * 2 * Math.PI;
    // a rounded rectangle (superellipse) traced clockwise from the station on the south side
    const c = Math.cos(t), s = Math.sin(t);
    const x = cx + rx * Math.sign(c) * Math.abs(c) ** 0.45, z = cz + rz * Math.sign(s) * Math.abs(s) ** 0.45;
    // height: station, lift hill to the top, first drop, a hump, back down
    const u = i / N;
    const y = u < 0.08 ? d + 1.2 : u < 0.3 ? d + 1.2 + (C.top - d - 1.2) * ((u - 0.08) / 0.22) : u < 0.42 ? C.top - (C.top - d - 2.5) * ((u - 0.3) / 0.12)
      : u < 0.58 ? d + 2.5 + 6 * Math.sin(((u - 0.42) / 0.16) * Math.PI) : u < 0.8 ? d + 2.5 + 3.5 * Math.sin(((u - 0.58) / 0.22) * Math.PI) : d + 2.5 - 1.3 * ((u - 0.8) / 0.2);
    pts.push({ x, z, y });
  }
  return pts;
}
function coasterSolids() {
  const pts = coasterTrack(), out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const x0 = Math.min(a.x, b.x) - 0.9, x1 = Math.max(a.x, b.x) + 0.9, z0 = Math.min(a.z, b.z) - 0.9, z1 = Math.max(a.z, b.z) + 0.9;
    const y0 = Math.min(a.y, b.y) - 0.7, y1 = Math.max(a.y, b.y) + 1.5;
    out.push(box("la-coaster", (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, y1, y0));
    if (i % 2 === 0 && a.y - 0.7 > PIER.deck + 0.5) out.push(box("la-coaster", a.x, a.z, 0.5, 0.5, a.y - 0.7, PIER.deck));
  }
  return out;
}

// HOLLYWOOD sign: the letters' rectangles as raised boxes (the hill is
// under them), panel and frame together 1.6 m deep.
function signSolids() {
  const out = [];
  for (const l of letterLayout()) {
    for (const [u, v, w, h] of l.rects) {
      const y0 = v === 0 ? Math.max(0.01, l.base) : l.base + v;
      out.push(box("la-hsign", l.x0 + u + w / 2, (l.z + l.zb) / 2, w, l.z - l.zb, l.base + v + h, y0));
    }
  }
  return out;
}

// Tall Mexican fan palms (the LA kind, up to 23.5 m to the crown top, so
// the 26 m cruise clears them): Ocean Front Walk, a double row along the
// Palisades bluff north of the pier, and a few on the sand in Venice.
export function palmSpots() {
  let seed = 4242; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const out = [];
  const stops = Object.values(LA_STOPS);
  const clear = (x, z) => Math.abs(z - PIER.z) > PIER.half + 6 && Math.abs(z - WINDWARD.z) > 10 && stops.every((s) => Math.hypot(x - s.x, z - s.z) > 22)
    && Math.abs(x - SURFBOARDS.x) + Math.abs(z - (SURFBOARDS.z + SURFBOARDS.step)) > 22
    && !(Math.abs(x - SKATE.x) < SKATE.w / 2 + 4 && Math.abs(z - SKATE.z) < SKATE.d / 2 + 4);
  for (let z = COAST.north + 14; z < 400; z += 14) {
    const x = COAST.beachEast - 3.5 + (rnd() - 0.5) * 0.8;
    if (clear(x, z)) out.push({ x, z, h: 19 + rnd() * 3.5 });
    if (z < PIER.z - 20) { const x2 = COAST.beachEast - 13 + (rnd() - 0.5) * 1.5, z2 = z + 7; if (clear(x2, z2)) out.push({ x: x2, z: z2, h: 18 + rnd() * 4 }); }
  }
  for (let z = 10; z < 380; z += 26 + rnd() * 14) { const x = COAST.beachEast - 22 - rnd() * 8; if (clear(x, z)) out.push({ x, z, h: 18 + rnd() * 4 }); }
  for (const [x, z] of USC.lawnPalms) out.push({ x, z, h: 16 });
  // USC: two rows of palms down Trousdale Parkway (clear of the gate and Tommy's plaza)
  for (let z = USC.z0 + 23; z < USC.z1 - 6; z += 16) for (const side of [-1, 1]) {
    if (Math.abs(z - USC.tommy.z) < USC.tommy.plaza + 3) continue;
    out.push({ x: USC.mall.x + side * 9.5, z, h: 15 + ((z * 7 + side * 3) % 5) * 0.5 });
  }
  // two rows down Hollywood Boulevard's sidewalks, west of the stand
  for (let x = BLVD.x0 + 10; x < BLVD.x1; x += 34) for (const side of [-1, 1]) {
    const z = BLVD.z + side * 5.6;
    if (clear(x, z) && Math.abs(x - PALACE.x) > 22 && Math.abs(x - RECORDS.x) > 16 && Math.abs(x - LA_STOPS.r3.x) > 26) out.push({ x, z, h: 17 + rnd() * 4 });
  }
  return out;
}
export const PALM_CROWN = { r: 2.6, drop: 1.6, up: 1.0 };
function palmSolids() {
  const out = [];
  for (const p of palmSpots()) {
    out.push(box("la-palm", p.x, p.z, 0.7, 0.7, p.h));
    out.push(box("la-palm", p.x, p.z, 2 * PALM_CROWN.r, 2 * PALM_CROWN.r, p.h + PALM_CROWN.up, p.h - PALM_CROWN.drop));
  }
  return out;
}

// LA County lifeguard towers on the sand: a hut on four legs, facing the sea.
export function towerSpots() {
  const out = [];
  for (let z = COAST.north + 40; z < 400; z += 62) {
    if (Math.abs(z - PIER.z) < 40 || Math.abs(z - LA_STOPS.h1.z) < 30 || Math.abs(z - SURFBOARDS.z - SURFBOARDS.step) < 26) continue;
    out.push({ x: COAST.shore + 52 + ((z * 7) % 11), z });
  }
  return out;
}
function towerSolids() {
  const out = [];
  for (const t of towerSpots()) {
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) out.push(box("la-tower", t.x + dx * 1.3, t.z + dz * 1.3, 0.3, 0.3, 2.2));
    out.push(box("la-tower", t.x, t.z, 3.4, 3.4, 4.9, 2.2));
    out.push(box("la-tower", t.x - 2.6, t.z, 1.8, 3.4, 2.4, 2.1));               // deck in front (seaward)
  }
  return out;
}

function otherSolids() {
  const out = [];
  // pier entrance arch: two posts and the sign between them
  const A = ARCH;
  for (const s of [-1, 1]) out.push(box("la-arch", A.x, A.z + s * (A.span / 2 - 0.5), 0.9, 0.9, A.h));
  out.push(box("la-arch", A.x, A.z, 1.0, A.span, A.h, A.y0));
  // Venice sign across Windward Ave, on two steel posts at the kerbs
  const V = VENICE_SIGN;
  for (const s of [-1, 1]) out.push(box("la-venice", V.x, V.z + s * (V.span / 2), 0.5, 0.5, V.h + 0.4));
  out.push(box("la-venice", V.x, V.z, 0.6, V.span, V.h, V.y0));
  // giant donut: 16 boxes round the ring (bounding the tube), on a stand
  const D = DONUT, n = 16;
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * 2 * Math.PI, a1 = ((k + 1) / n) * 2 * Math.PI;
    const pts = [[D.R + D.r, a0], [D.R + D.r, a1], [D.R - D.r, a0], [D.R - D.r, a1]].map(([r, a]) => [Math.cos(a) * r, Math.sin(a) * r]);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    out.push(box("la-donut", D.x + (x0 + x1) / 2, D.z, x1 - x0, 2 * D.r, D.cy + y1, D.cy + y0, 14));
  }
  out.push(box("la-donut", D.x, D.z, 1.6, 1.6, D.cy - D.R - D.r + 0.4, 0, 4));
  // giant hot dog on the stand's front edge: bun and sausage
  const HD = HOTDOG;
  out.push(box("la-hotdog", HD.x, HD.z, HD.len, 2 * HD.bun, HD.y + 3.6, HD.y));
  out.push(box("la-hotdog", HD.x, HD.z, HD.len + 3.2, 2.6, HD.y + 4.6, HD.y + 1.9));
  // three giant surfboards stuck in the sand, nose up (rounded: narrower near the top)
  const SB = SURFBOARDS;
  for (let i = 0; i < SB.n; i++) {
    const z = SB.z + i * SB.step;
    out.push(box("la-surf", SB.x, z, SB.t, SB.w, SB.h - 4));
    out.push(box("la-surf", SB.x, z, SB.t, SB.w * 0.72, SB.h - 1.5, SB.h - 4));
    out.push(box("la-surf", SB.x, z, SB.t, SB.w * 0.34, SB.h, SB.h - 1.5));
  }
  // the clapperboard arch: two legs, the slate, the clapper stick hinged open (stair-step solids)
  const K = CLAPPER;
  for (const s of [-1, 1]) out.push(box("la-clapper", K.x + s * K.span / 2, K.z, K.leg, 0.8, K.y0));
  out.push(box("la-clapper", K.x, K.z, K.span + 2, 0.8, K.slate, K.y0));
  for (const st of clapperStick()) out.push(box("la-clapper", st.x, K.z, st.w, 0.8, st.h, st.y0));
  // the giant taco: a half disc standing on the roof, as four stacked slices
  const Tc = TACO;
  for (const [hw, a, b] of [[1, 0, 0.45], [0.89, 0.45, 0.72], [0.69, 0.72, 0.9], [0.4, 0.9, 1.0]]) out.push(box("la-taco", Tc.x, Tc.z, Tc.t, 2 * Tc.r * hw, Tc.y + Tc.r * b + 0.2, Tc.y + Tc.r * a));
  // skate park: two low quarter-pipes and a fun box
  const Sk = SKATE;
  out.push(box("la-skate", Sk.x, Sk.z, Sk.w, Sk.d, 0.4));
  for (const s of [-1, 1]) out.push(box("la-skate", Sk.x, Sk.z + s * (Sk.d / 2 - 2), Sk.w - 4, 3, 1.4));
  out.push(box("la-skate", Sk.x, Sk.z, 5, 3, 0.7));
  // freeways: two decks on columns, ramps down at the ends (stair-step solids)
  const F = FREEWAY, half = F.w / 2;
  out.push(box("la-freeway", (F.ewX0 + F.ewX1) / 2, F.ewZ, F.ewX1 - F.ewX0, F.w, F.ewY + F.thick + 1.0, F.ewY, F.clear));
  out.push(box("la-freeway", F.nsX, (F.nsZ0 + F.nsZ1) / 2, F.w, F.nsZ1 - F.nsZ0, F.nsY + F.thick + 1.0, F.nsY, F.clear));
  for (const r of freewayRamps()) out.push(box("la-freeway", r.x, r.z, r.w, r.d, r.h, r.y0, F.clear));
  for (const c of [...freewayColumns(), ...rampColumns()]) out.push(box("la-freeway", c.x, c.z, c.w, c.d, c.h));
  for (const l of freewayLamps()) out.push(box("la-freeway", l.x, l.z, 0.3, 0.3, l.y + 0.3, l.y0));
  for (const f of flyoverPieces()) out.push(box("la-freeway", f.x, f.z, f.w, f.d, f.top + 1.0, f.low - F.thick, 3));
  for (const c of flyoverColumns()) out.push(box("la-freeway", c.x, c.z, 2.2, 2.2, c.h));
  void half;
  // movie palace: hall, three pagoda roofs, two red columns and the lintel at the forecourt
  const P = PALACE;
  out.push(box("la-palace", P.x, P.z, 30, 18, 12, 0, 4));
  out.push(box("la-palace", P.x, P.z, 26, 15, 16.5, 12, 4));
  out.push(box("la-palace", P.x, P.z, 17, 10, 21, 16.5, 4));
  out.push(box("la-palace", P.x, P.z, 7, 5, 25.5, 21, 4));
  for (const s of [-1, 1]) out.push(box("la-palace", P.x + s * 6.5, P.z + 15, 1.1, 1.1, 10.5, 0, 4));
  out.push(box("la-palace", P.x, P.z + 15, 15, 1.4, 12.2, 10.5, 4));
  // record tower: a cylinder as four overlapping rectangles inside it, and the spire
  const R = RECORDS;
  for (const [a, b] of [[0.98, 0.2], [0.88, 0.48], [0.71, 0.7]]) {
    out.push(box("la-records", R.x, R.z, 2 * R.r * a, 2 * R.r * b, R.h, 0, 4));
    out.push(box("la-records", R.x, R.z, 2 * R.r * b, 2 * R.r * a, R.h, 0, 4));
  }
  out.push(box("la-records", R.x, R.z, 0.8, 0.8, R.h + R.spire, R.h));
  // observatory: terrace, the hall, the planetarium drum and dome (stepped), two telescope domes
  const O = OBSERVATORY, T = O.terrace;
  out.push(box("la-griffith", O.x, O.z, 66, 32, T, 0, 2));
  out.push(box("la-griffith", O.x, O.z - 4, 44, 10, T + 8));
  out.push(box("la-griffith", O.x, O.z - 6, 14, 14, T + 11));
  for (const [w, y0, y1] of [[13.4, T + 11, T + 14], [11.2, T + 14, T + 16.2], [7.4, T + 16.2, T + 17.6]]) out.push(box("la-griffith", O.x, O.z - 6, w, w, y1, y0));
  for (const s of [-1, 1]) {
    out.push(box("la-griffith", O.x + s * 21, O.z - 4, 8, 8, T + 10));
    for (const [w, y0, y1] of [[7.6, T + 10, T + 11.8], [5.8, T + 11.8, T + 13.2], [3.6, T + 13.2, T + 14]]) out.push(box("la-griffith", O.x + s * 21, O.z - 4, w, w, y1, y0));
  }
  out.push(box("la-griffith", O.x, O.z + 10, 1.6, 1.6, T + 11, T));             // the monument on the lawn
  // radio masts on Mount Lee's summit
  const M = MT_LEE;
  for (const dx of [-6, 6]) out.push(box("la-mast", M.x + dx, M.z, 1.0, 1.0, M.h + M.mast - Math.abs(dx) * 0.3, M.h - 4));
  return out;
}

// The clapper stick: hinged at the slate's west end, opened 4 degrees
// (its free end 1.2 m up); 5 steps cover the slanted 0.9 m stick.
export function clapperStick() {
  const K = CLAPPER, x0 = K.x - K.span / 2 - 1, x1 = K.x + K.span / 2 + 1, out = [], n = 5;
  const y = (x) => K.slate + 0.1 + ((x - x0) / (x1 - x0)) * (K.stick - 0.9 - K.slate - 0.1);
  for (let i = 0; i < n; i++) {
    const a = x0 + ((x1 - x0) * i) / n, b = x0 + ((x1 - x0) * (i + 1)) / n;
    out.push({ x: (a + b) / 2, w: b - a, y0: y(a), h: y(b) + 0.9 });
  }
  return out;
}

// Freeway ramps: each deck runs on down to the street at its open end as
// one straight, even slope (drawn as a sloped deck on piers). Its solids
// are thin slices along the slope, each the bounding box of its piece of
// deck and parapet: 20 of them, so each step is under the 1 m that
// world.js lifts a drone over (the slope is solid all the way, never
// stairs). { x, z, w, d, y0, h } boxes.
export const RAMP_SLICES = 20;
export const rampTop = (deckTop, s) => deckTop * Math.max(0, 1 - s / FREEWAY.rampLen);   // deck surface s metres out from the deck's end
export function freewayRamps() {
  const F = FREEWAY, out = [], n = RAMP_SLICES, L = F.rampLen / n;
  for (let i = 0; i < n; i++) {
    for (const [ew, T] of [[true, F.ewY + F.thick], [false, F.nsY + F.thick]]) {
      const hi = rampTop(T, i * L), lo = rampTop(T, (i + 1) * L);
      const y0 = Math.max(0, lo - F.thick - 0.2), h = hi + 1.0;     // under the slab's low edge, to the parapet's top
      // east-west deck: down toward the coast (west); north-south: down toward Hollywood (north)
      if (ew) out.push({ x: F.ewX0 - (i + 0.5) * L, z: F.ewZ, w: L, d: F.w, h, y0 });
      else out.push({ x: F.nsX, z: F.nsZ0 - (i + 0.5) * L, w: F.w, d: L, h, y0 });
    }
  }
  return out;
}
// piers under the ramps, where the slab is more than 2.5 m up
export function rampColumns() {
  const F = FREEWAY, out = [];
  for (const s of [20, 42, 64]) {
    const hEW = rampTop(F.ewY + F.thick, s) - F.thick, hNS = rampTop(F.nsY + F.thick, s) - F.thick;
    if (hEW > 2.5) out.push({ x: F.ewX0 - s, z: F.ewZ, w: 2.2, d: 2.2, h: hEW, ew: true });
    if (hNS > 2.5) out.push({ x: F.nsX, z: F.nsZ0 - s, w: 2.2, d: 2.2, h: hNS, ew: false });
  }
  return out;
}
// lamp posts on the outer parapets (5 m), one every 24 m
export function freewayLamps() {
  const F = FREEWAY, out = [];
  for (let x = F.ewX0 + 6; x < F.ewX1; x += 24) out.push({ x, z: F.ewZ + F.w / 2, y0: F.ewY + F.thick, y: F.ewY + F.thick + F.lamp, ax: "x" });
  for (let z = F.nsZ0 + 6; z < F.nsZ1; z += 24) if (Math.abs(z - F.ewZ) > 14) out.push({ x: F.nsX - F.w / 2, z, y0: F.nsY + F.thick, y: F.nsY + F.thick + F.lamp, ax: "z" });
  return out;
}
// The flyover: a quarter circle from the east-west deck (at x = cx) up to
// the north-south deck (at z = cz), rising evenly; each piece is the
// bounding box of its slice of the ramp.
export function flyoverPieces() {
  const F = FREEWAY, L = FLYOVER, out = [];
  const topA = F.ewY + F.thick, topB = F.nsY + F.thick;
  for (let i = 0; i < L.n; i++) {
    const a0 = Math.PI / 2 + (i / L.n) * (Math.PI / 2), a1 = Math.PI / 2 + ((i + 1) / L.n) * (Math.PI / 2);
    const pts = [];
    for (const a of [a0, a1]) for (const r of [L.R - L.w / 2, L.R + L.w / 2]) pts.push([L.cx + Math.cos(a) * r, L.cz + Math.sin(a) * r]);
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    out.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, top: topA + (topB - topA) * ((i + 1) / L.n), low: topA + (topB - topA) * (i / L.n), a0, a1 });
  }
  return out;
}
export function flyoverColumns() {
  const F = FREEWAY, L = FLYOVER;
  return [0.25, 0.5, 0.75].map((u) => { const a = Math.PI / 2 + u * (Math.PI / 2); return { x: L.cx + Math.cos(a) * L.R, z: L.cz + Math.sin(a) * L.R, h: F.ewY + F.thick + (F.nsY - F.ewY) * u - F.thick - 0.6 }; });
}
export function freewayColumns() {
  const F = FREEWAY, out = [];
  for (let x = F.ewX0 + 12; x < F.ewX1; x += 32) out.push({ x, z: F.ewZ, w: 2.2, d: 2.2, h: F.ewY });
  for (let z = F.nsZ0 + 12; z < F.nsZ1; z += 32) if (Math.abs(z - F.ewZ) > F.w / 2 + 2) out.push({ x: F.nsX, z, w: 2.2, d: 2.2, h: F.nsY });
  return out;
}

// Out-N-Back Burger's solids
export function burgerSolids() {
  const B = BURGER, S = B.sign, A = S.arrow, out = [];
  out.push(box("burger-stand", (B.x0 + B.x1) / 2, (B.z0 + B.z1) / 2, B.x1 - B.x0, B.z1 - B.z0, B.h, 0, B.clear));
  out.push(box("burger-pad", B.pad.x, B.pad.z, B.pad.w, B.pad.w, B.h + B.pad.t, B.h));
  out.push(box("burger-sign", S.x, S.z, 1.2, 1.2, S.pole + 1));
  out.push(box("burger-sign", S.x, S.z, S.t, S.w, S.pole, S.y0));
  out.push(box("burger-sign", S.x, (A.z0 + A.z1) / 2, S.t, A.z1 - A.z0, A.y1, A.y0));
  // the crossed palms: each leaning trunk as three boxes, then the crown
  for (const p of B.palms) {
    for (let k = 0; k < 3; k++) {
      const y0 = (k * B.palmH) / 3, y1 = ((k + 1) * B.palmH) / 3, x0 = p.x + p.lean * Math.tan(B.palmLean) * y0, x1 = p.x + p.lean * Math.tan(B.palmLean) * y1;
      out.push(box("burger-palm", (x0 + x1) / 2, p.z, Math.abs(x1 - x0) + 0.8, 0.8, y1, y0));
    }
    const tx = p.x + p.lean * Math.tan(B.palmLean) * B.palmH;
    out.push(box("burger-palm", tx, p.z, 2 * PALM_CROWN.r, 2 * PALM_CROWN.r, B.palmH + PALM_CROWN.up, B.palmH - PALM_CROWN.drop));
  }
  return out;
}

// USC's solids. The campus itself is a zero-height zone (no lots or
// streets), its centre far off to the east so the HUD radar, which draws a
// building by its centre, leaves it out (it reaches past the district's
// east edge, where nothing is built anyway).
export function uscSolids() {
  const U = USC, out = [], ext = (k, x0, x1, z0, z1, h, y0 = 0) => out.push(box(k, (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, h, y0));
  out.push(box("usc-campus", 1600, (U.z0 + U.z1) / 2, 2 * (1600 - U.x0), U.z1 - U.z0, 0));
  // the gate: two brick pillars and the cardinal beam over the walk
  const G = U.gate, mx = U.mall.x;
  for (const sd of [-1, 1]) ext("usc-gate", mx + sd * G.half - G.pillar / 2, mx + sd * G.half + G.pillar / 2, G.z - G.pillar / 2, G.z + G.pillar / 2, G.h + 0.8);
  ext("usc-gate", mx - G.half, mx + G.half, G.z - G.d / 2, G.z + G.d / 2, G.h, G.y0);
  // Doheny Library: the hall under its hip roof, the octagonal lantern
  const D = U.doheny;
  ext("usc-doheny", D.x0, D.x1, D.z0, D.z1, D.h);
  ext("usc-doheny", D.lantern.x - D.lantern.r, D.lantern.x + D.lantern.r, D.lantern.z - D.lantern.r, D.lantern.z + D.lantern.r, D.lantern.h);
  // Von KleinSmid Center, its tower and the globe on top
  const V = U.vkc, VT = V.tower;
  ext("usc-vkc", V.x0, V.x1, V.z0, V.z1, V.h);
  ext("usc-vkc", VT.x0, VT.x1, VT.z0, VT.z1, VT.h);
  const gx = (VT.x0 + VT.x1) / 2, gz = (VT.z0 + VT.z1) / 2;
  ext("usc-vkc", gx - V.globe, gx + V.globe, gz - V.globe, gz + V.globe, VT.h + 2 * V.globe + 1.2, VT.h);
  // Bovard Auditorium and its tower (the pyramid cap in two steps)
  const B = U.bovard, BT = B.tower;
  ext("usc-bovard", B.x0, B.x1, B.z0, B.z1, B.h);
  ext("usc-bovard", BT.x0, BT.x1, BT.z0, BT.z1, BT.h + 1);
  const bx = (BT.x0 + BT.x1) / 2, bz = (BT.z0 + BT.z1) / 2;
  ext("usc-bovard", bx - 3.5, bx + 3.5, bz - 3.5, bz + 3.5, BT.h + 4);
  ext("usc-bovard", bx - 1.6, bx + 1.6, bz - 1.6, bz + 1.6, BT.cap);
  // the engineering building, the pad on its roof and the sign beside it
  const E = U.viterbi, P = U.pad, S = U.sign;
  ext("usc-viterbi", E.x0, E.x1, E.z0, E.z1, E.h);
  ext("usc-pad", P.x - P.w / 2, P.x + P.w / 2, P.z - P.w / 2, P.z + P.w / 2, E.h + P.t, E.h);
  ext("usc-sign", S.x - S.w / 2, S.x + S.w / 2, S.z - 0.25, S.z + 0.25, E.h + S.h, E.h);
  // Tommy Trojan: the plinth, the figure, his raised sword (forward, to the
  // north) and his shield (on his left, to the west)
  const T = U.tommy;
  ext("usc-tommy", T.x - T.pw / 2, T.x + T.pw / 2, T.z - T.pw / 2, T.z + T.pw / 2, T.plinth);
  ext("usc-tommy", T.x - 1.6, T.x + 1.6, T.z - 1.4, T.z + 1.4, T.top, T.plinth);
  ext("usc-tommy", T.x + 0.6, T.x + 2.6, T.z - 4.8, T.z - 1.4, 16.4, 11.6);
  ext("usc-tommy", T.x - 2.6, T.x - 1.6, T.z - 2.2, T.z + 1.4, 13.6, 9.6);
  for (const H of U.halls) ext("usc-hall", H.x0, H.x1, H.z0, H.z1, H.h);
  // the giant Trojan helmet: plinth, shell (two steps), crest
  const H = U.helmet;
  ext("usc-helmet", H.x - 8, H.x + 8, H.z - 8, H.z + 8, H.plinth);
  // (it faces -x, the walk: front to back runs along x)
  ext("usc-helmet", H.x - 7.3, H.x + 7.3, H.z - 6.6, H.z + 6.6, 11.4, H.plinth);
  ext("usc-helmet", H.x - 5.3, H.x + 5.3, H.z - 4.8, H.z + 4.8, 14.3, 11.4);
  ext("usc-helmet", H.x - 9.9, H.x + 9.9, H.z - 1.0, H.z + 1.0, 19.4, 8.4);
  return out;
}

// The ocean and the beach: one zero-height zone (nothing to hit, but no
// city lot, road or street prop is built on it). Its centre is far out at
// sea so the HUD radar, which draws a building by its centre, leaves it out.
const COAST_ZONE = box("la-coast", COAST.beachEast - 1300, 0, 2600, 4400, 0);
// The hills: no city lots north of the Boulevard's back lots (the same
// trick, split in two so both centres are far off to the sides).
export const HILLS_EDGE = -386;
const HILL_ZONES = [box("la-hillzone", -1400, HILLS_EDGE - 1000, 2800, 2000, 0), box("la-hillzone", 1400, HILLS_EDGE - 1000, 2800, 2000, 0)];

export const LA_LANDMARKS = [
  COAST_ZONE, ...HILL_ZONES,
  ...HILLS.map((h) => ({ kind: "la-hill", shape: "pyramid", x: h.x, z: h.z, w: h.w, d: h.w, h: h.h, clearance: 2 })),
  ...pierSolids(), ...wheelSolids(), ...coasterSolids(), ...signSolids(), ...palmSolids(), ...towerSolids(), ...otherSolids(), ...uscSolids(), ...burgerSolids(),
];

// ---------------------------------------------------------------- the map
export const LOS_ANGELES = {
  id: "los-angeles",
  name: "Los Angeles",
  blurb: "Santa Monica's pier and Ferris wheel, Venice Beach, a freeway stack and the Hollywood sign, on a warm night.",
  city: {
    seed: 1984, margin: 220, startClear: 30,
    grid: GRID,
    lots: { frontage: [12, 22], split: 34 },
    // low-rise LA: two to five storeys, the odd mid-rise; nothing near a
    // delivery leg above 20 m (legCap), so a 26 m cruise clears the roofs
    near: [9, 19], far: [8, 16], nearDist: 80, legCap: 20,
    tower: { chance: 0.05, h: [24, 40] },
    parkChance: 0.03,
    landmarks: LA_LANDMARKS,
  },
  theme: {
    // a neon night over a smog-orange afterglow; the moon low over the Pacific (south-west), lighting the hills' faces
    skyTop: 0x0b1030, skyLow: 0x7a4652, sun: 0xc4ccff, sunIntensity: 0.95, sunDir: [-0.5, 0.42, 0.76],
    hemiSky: 0x6a6a9e, hemiGround: 0x2a2020, hemiIntensity: 0.95, exposure: 1.25,
    ground: "#3d3a3e", road: "#26272c", roadLine: "#c9b46a",
    // stucco: cream, pink, mint, sand, white, terracotta, pale blue
    buildings: [0xd9cbb0, 0xc99a92, 0x9fb9a8, 0xc7b08a, 0xe2ddd2, 0xb0705a, 0x9fb0c4, 0xd7b9a0],
    windowColor: "#ffcf7a", litWindows: true, litIntensity: 1.05, night: true, fogFar: 1500,
    asphalt: "#202126", centerLine: "#d8c26a",
  },
  env: { palms: true, parkColor: 0x2c3d2a, plazaColor: 0x55524f, clouds: 6, maxCars: 200, waterTanks: 0.05, punched: 0.85 },
  decorate: (ctx) => decorateLA(ctx),
};

// ---------------------------------------------------------------- drawing
// Render-only (src/render/environment.js calls map.decorate). three.js is
// passed in, so the simulation can import this file in Node without it.
// Static pieces are merged into a few meshes by material; repeated props
// are instanced; lights are glow points whose colours animate.

// Merge indexed or non-indexed geometries that all carry position,
// normal and color (uv is filled in where missing).
function mergeGeos(THREE, geos) {
  let nV = 0, nI = 0;
  for (const g of geos) { nV += g.attributes.position.count; nI += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(nV * 3), nor = new Float32Array(nV * 3), col = new Float32Array(nV * 3), uv = new Float32Array(nV * 2);
  const idx = nV > 65535 ? new Uint32Array(nI) : new Uint16Array(nI);
  let v = 0, i = 0;
  for (const g of geos) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, v * 3);
    if (!g.attributes.normal) g.computeVertexNormals();
    nor.set(g.attributes.normal.array, v * 3);
    col.set(g.attributes.color.array, v * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, v * 2);
    if (g.index) for (let k = 0; k < g.index.count; k++) idx[i++] = g.index.array[k] + v;
    else for (let k = 0; k < n; k++) idx[i++] = v + k;
    v += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.BufferAttribute(col, 3));
  out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}

function decorateLA({ THREE, root, world, night, updaters, quality }) {
  const low = quality === "low";
  const C = new THREE.Color();
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();

  // ---- helpers
  const paint = (g, hex) => {
    C.set(hex);
    const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) { a[3 * k] = C.r; a[3 * k + 1] = C.g; a[3 * k + 2] = C.b; }
    g.setAttribute("color", new THREE.BufferAttribute(a, 3));
    return g;
  };
  const xf = (g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    E.set(rx, ry, rz, "YXZ"); Q.setFromEuler(E); V.set(x, y, z); S.set(sx, sy, sz);
    return g.applyMatrix4(M4.compose(V, Q, S));
  };
  const batches = new Map();
  const add = (key, g, hex) => { if (!batches.has(key)) batches.set(key, []); batches.get(key).push(paint(g, hex)); return g; };
  // a box by its extents (x0..x1, y0..y1, z0..z1)
  const boxX = (key, x0, x1, y0, y1, z0, z1, hex) => add(key, xf(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), hex);
  const solidBox = (key, b, hex) => boxX(key, b.x - b.w / 2, b.x + b.w / 2, b.y0 ?? 0, b.h, b.z - b.d / 2, b.z + b.d / 2, hex);
  // a bar between two points (square section s)
  const bar = (key, a, b, s, hex, sides = 6) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    const g = sides ? new THREE.CylinderGeometry(s / 2, s / 2, len, sides) : new THREE.BoxGeometry(s, len, s);
    const dir = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
    Q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    g.applyMatrix4(M4.compose(V.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), Q, S.set(1, 1, 1)));
    return add(key, g, hex);
  };
  const canvasTex = (w, h, draw) => {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  };
  let glowTex = null;
  const glow = () => glowTex ??= (() => { const t = canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.25, "rgba(255,255,255,0.7)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, w, w); }); t.colorSpace = THREE.NoColorSpace; return t; })();
  // glow points: pts = [[x, y, z], ...]; colours per point (animated by the caller if wanted)
  const lights = (pts, hex, size, { colors = null, attenuate = true } = {}) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pts.flat()), 3));
    const col = new Float32Array(pts.length * 3);
    for (let k = 0; k < pts.length; k++) { C.set(colors ? colors[k] : hex); col[3 * k] = C.r; col[3 * k + 1] = C.g; col[3 * k + 2] = C.b; }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({ size, map: glow(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: attenuate });
    const p = new THREE.Points(geo, mat);
    p.frustumCulled = false;
    root.add(p);
    return { p, col, geo, mat };
  };
  // a flat neon / lit panel (text or pattern on a canvas), facing +z unless turned
  const panel = (tex, w, h, x, y, z, ry = 0, { glow: emissive = true, double = false, opacity = 1 } = {}) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), emissive
      ? new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity, side: double ? THREE.DoubleSide : THREE.FrontSide, depthWrite: !double })
      : new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, side: double ? THREE.DoubleSide : THREE.FrontSide }));
    m.position.set(x, y, z); m.rotation.y = ry;
    root.add(m);
    return m;
  };
  const neonText = (text, { color = "#ff4fa0", w = 512, h = 128, font = 84, bg = null, border = true, weight = 700, family = '"Plex Cond", sans-serif' } = {}) => canvasTex(w, h, (g) => {
    if (bg) { g.fillStyle = bg; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 14); g.fill(); }
    g.font = `${weight} ${font}px ${family}`; g.textAlign = "center"; g.textBaseline = "middle";
    g.shadowColor = color; g.shadowBlur = 18; g.fillStyle = "#ffffff"; g.strokeStyle = color; g.lineWidth = 6;
    g.strokeText(text, w / 2, h / 2 + 4); g.fillText(text, w / 2, h / 2 + 4);
    if (border) { g.lineWidth = 5; g.strokeRect(10, 10, w - 20, h - 20); }
  });

  // ================================================================ ocean, surf, beach
  const shore = COAST.shore;
  // ground layers win the depth test over the street layer's paved lots under them
  const over = (k) => ({ polygonOffset: true, polygonOffsetFactor: -k, polygonOffsetUnits: -k });
  {
    const N = 128;
    const nTex = canvasTex(N, N, (g) => {
      const img = g.createImageData(N, N);
      const waves = [[2, 1, 0.9], [1, 3, 0.7], [4, -2, 0.5], [-3, 5, 0.35], [6, 2, 0.25]];
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        let dx = 0, dy = 0;
        for (const [kx, ky, a] of waves) { const ph = (2 * Math.PI * (kx * x + ky * y)) / N; dx += a * kx * Math.cos(ph); dy += a * ky * Math.cos(ph); }
        const nx = -dx * 0.07, ny = -dy * 0.07, L = Math.hypot(nx, ny, 1), i = (y * N + x) * 4;
        img.data[i] = (nx / L * 0.5 + 0.5) * 255; img.data[i + 1] = (ny / L * 0.5 + 0.5) * 255; img.data[i + 2] = (1 / L * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
    });
    nTex.colorSpace = THREE.NoColorSpace; nTex.wrapS = nTex.wrapT = THREE.RepeatWrapping; nTex.repeat.set(160, 260);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(3000, 4800), new THREE.MeshStandardMaterial({ color: night ? 0x0a1a2e : 0x1d4d6e, roughness: 0.32, metalness: 0.3, normalMap: nTex, normalScale: new THREE.Vector2(0.3, 0.3), ...over(4) }));
    sea.rotation.x = -Math.PI / 2; sea.position.set(shore - 1500 + 6, 0.12, -200);
    root.add(sea);
    updaters.push((dt) => { nTex.offset.x += dt * 0.01; nTex.offset.y += dt * 0.006; });
    // sand: dry above the tide line, darker and wet near the water
    const sandTex = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
      for (let k = 0; k < 3500; k++) { const v = 200 + Math.random() * 55; g.fillStyle = `rgba(${v},${v - 8},${v - 24},0.5)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
      for (let k = 0; k < 60; k++) { g.strokeStyle = "rgba(120,105,80,0.18)"; g.lineWidth = 1.5; g.beginPath(); const x = Math.random() * w, y = Math.random() * h; g.arc(x, y, 4 + Math.random() * 10, 0, Math.PI); g.stroke(); }
    });
    sandTex.wrapS = sandTex.wrapT = THREE.RepeatWrapping;
    const sandW = COAST.beachEast - shore, sandL = 420 - COAST.north;
    sandTex.repeat.set(sandW / 18, sandL / 18);
    const sand = new THREE.Mesh(new THREE.PlaneGeometry(sandW, sandL), new THREE.MeshStandardMaterial({ map: sandTex, color: night ? 0x9c8c70 : 0xd8c49a, roughness: 1, ...over(4) }));
    sand.rotation.x = -Math.PI / 2; sand.position.set((shore + COAST.beachEast) / 2, 0.09, (COAST.north + 420) / 2);
    sand.receiveShadow = true;
    root.add(sand);
    const wet = new THREE.Mesh(new THREE.PlaneGeometry(14, sandL), new THREE.MeshStandardMaterial({ color: night ? 0x4a4338 : 0x8c7a5c, roughness: 0.35, metalness: 0.1, ...over(5) }));
    wet.rotation.x = -Math.PI / 2; wet.position.set(shore + 7, 0.1, (COAST.north + 420) / 2);
    root.add(wet);
    // the beach bike path, a dashed yellow centre line
    const pathTex = canvasTex(32, 128, (g, w, h) => { g.fillStyle = "#3a3a40"; g.fillRect(0, 0, w, h); g.fillStyle = "#d8b84a"; g.fillRect(w / 2 - 1.5, 0, 3, h * 0.55); });
    pathTex.wrapS = pathTex.wrapT = THREE.RepeatWrapping; pathTex.repeat.set(1, sandL / 10);
    const path = new THREE.Mesh(new THREE.PlaneGeometry(4, sandL), new THREE.MeshStandardMaterial({ map: pathTex, roughness: 0.9, ...over(6) }));
    path.rotation.x = -Math.PI / 2; path.position.set(COAST.beachEast - 32, 0.11, (COAST.north + 420) / 2);
    root.add(path);
    // surf: three lines of white water rolling in and fading
    const foam = [];
    const foamMat = () => new THREE.MeshBasicMaterial({ color: 0xdfe8ef, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending });
    for (let k = 0; k < 3; k++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 4800), foamMat());
      m.rotation.x = -Math.PI / 2; m.position.set(shore - 6, 0.14, -200);
      root.add(m); foam.push({ m, phase: k / 3 });
    }
    updaters.push((dt, t) => {
      for (const f of foam) {
        const u = (t * 0.09 + f.phase) % 1;               // 0 far out .. 1 on the sand
        f.m.position.x = shore - 34 + u * 34;
        f.m.scale.x = 1 + (1 - u) * 1.5;
        f.m.material.opacity = (night ? 0.32 : 0.55) * Math.sin(u * Math.PI);
      }
    });
  }

  // ================================================================ Santa Monica Pier
  const P = PIER, deck = P.deck, deckX0 = P.x0 - P.ramp;
  const wood = (w, h) => { const t = canvasTex(64, 256, (g, cw, ch) => { for (let y = 0; y < ch; y += 8) { const v = 0.75 + Math.random() * 0.25; g.fillStyle = `rgb(${Math.round(150 * v)},${Math.round(122 * v)},${Math.round(92 * v)})`; g.fillRect(0, y, cw, 8); g.fillStyle = "rgba(40,30,20,0.5)"; g.fillRect(0, y + 7, cw, 1); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(w / 4, h / 4); return t; };
  {
    const deckMat = new THREE.MeshStandardMaterial({ roughness: 0.92, color: night ? 0x9a8e80 : 0xffffff });
    const mk = (x0, x1, z0, z1) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, P.thick, z1 - z0), deckMat.clone());
      m.material.map = wood(z1 - z0, x1 - x0); m.material.map.rotation = Math.PI / 2;
      m.position.set((x0 + x1) / 2, deck - P.thick / 2, (z0 + z1) / 2); m.receiveShadow = true; root.add(m);
    };
    mk(P.x1, deckX0, P.z - P.half, P.z + P.half);
    mk(P.park.x0, P.park.x1, P.park.z0, P.park.z1);
    mk(P.end.x0, P.end.x1, P.end.z0, P.end.z1);
    // the ramp down to Ocean Front Walk (the solid is four steps under it)
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(P.ramp, deck), 0.5, 2 * P.half), deckMat);
    ramp.position.set(P.x0 - P.ramp / 2, deck / 2 - 0.15, P.z); ramp.rotation.z = -Math.atan2(deck, P.ramp);
    root.add(ramp);
    for (let i = 0; i < 4; i++) boxX("std", P.x0 - (i + 1) * (P.ramp / 4), P.x0 - i * (P.ramp / 4), 0, (deck * (i + 1)) / 4 - 0.25, P.z - P.half + 0.3, P.z + P.half - 0.3, 0x6d675e);
    // pilings and cross beams
    const pil = [];
    for (const x of pilingXs(deckX0, P.x1)) for (const z of [-90.5, -83.5, -76.5, -69.5]) pil.push([x, z]);
    for (const x of pilingXs(P.park.x1, P.park.x0)) for (const z of [-61, -52, -43, -34]) pil.push([x, z]);
    for (const x of pilingXs(P.end.x1, P.end.x0)) for (const z of [-96, -62]) pil.push([x, z]);
    const pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.33, 0.36, deck - P.thick, 8).translate(0, (deck - P.thick) / 2, 0), new THREE.MeshStandardMaterial({ color: 0x4d4034, roughness: 1 }), pil.length);
    pil.forEach(([x, z], k) => pm.setMatrixAt(k, M4.makeTranslation(x, 0, z)));
    root.add(pm);
    for (const x of pilingXs(deckX0, P.x1)) boxX("std", x - 0.25, x + 0.25, deck - P.thick - 0.6, deck - P.thick, P.z - P.half, P.z + P.half, 0x3d342b);
    // railings: posts and a top rail, white
    const rails = [[deckX0, P.park.x1, P.z + P.half - 0.1], [P.park.x0, P.end.x1, P.z + P.half - 0.1], [deckX0, P.end.x1, P.z - P.half + 0.1], [P.park.x1, P.park.x0, P.park.z1 - 0.1]];
    for (const [a, b, z] of rails) {
      boxX("std", Math.min(a, b), Math.max(a, b), deck + 1.0, deck + 1.1, z - 0.08, z + 0.08, 0xd9d4c8);
      boxX("std", Math.min(a, b), Math.max(a, b), deck + 0.5, deck + 0.56, z - 0.05, z + 0.05, 0xd9d4c8);
      for (let x = Math.max(a, b); x > Math.min(a, b); x -= 2.5) boxX("std", x - 0.06, x + 0.06, deck, deck + 1.1, z - 0.06, z + 0.06, 0xd9d4c8);
    }
    // lamp posts with white globes, warm light
    const globes = [];
    for (const x of lampXs()) for (const z of [P.z - P.half + 0.6, P.z + P.half - 0.6]) {
      boxX("metal", x - 0.12, x + 0.12, deck, deck + 4.2, z - 0.12, z + 0.12, 0x2f3a33);
      add("glow", xf(new THREE.SphereGeometry(0.28, 10, 8), x, deck + 4.4, z), 0xfff0d0);
      globes.push([x, deck + 4.4, z]);
    }
    lights(globes, 0xffd9a0, night ? 5 : 2);
    // pool of light on the deck under each lamp
    lights(globes.map(([x, , z]) => [x, deck + 0.3, z + (z < P.z ? 2 : -2)]), 0x5a4220, 10).mat.opacity = 0.6;
    // string lights zig-zagging over the deck, Pacific Park style
    const bulbs = [];
    for (let x = deckX0 - 4; x > P.x1 + 6; x -= 1.6) {
      if (Math.abs(x - LA_STOPS.r1.x) < 12) continue;
      const k = Math.round((deckX0 - 4 - x) / 1.6) % 14, sag = Math.sin((k / 14) * Math.PI) * 0.9;
      bulbs.push([x, deck + 4.6 - sag, P.z - P.half + 1.4]); bulbs.push([x, deck + 4.6 - sag, P.z + P.half - 1.4]);
    }
    const bulbCols = bulbs.map((_, k) => [0xffe2a0, 0xff7a7a, 0x8fd0ff, 0xb8ff9a][k % 4]);
    lights(bulbs, 0xffffff, night ? 0.8 : 0.4, { colors: bulbCols });
    // the end of the pier: a bait shop and a small cafe, benches
    boxX("std", P.end.x0 + 3, P.end.x0 + 13, deck, deck + 4.2, P.end.z0 + 4, P.end.z0 + 14, 0x8ea6b5);
    boxX("std", P.end.x0 + 2.5, P.end.x0 + 13.5, deck + 4.2, deck + 4.6, P.end.z0 + 3.5, P.end.z0 + 14.5, 0x37474f);
    boxX("glow", P.end.x0 + 13.02, P.end.x0 + 13.06, deck + 1, deck + 3, P.end.z0 + 6, P.end.z0 + 12, night ? 0xffc77a : 0x9fb5c0);
    // the taco shack: a skirt over its lower walls (they are under the deck), a neon sign facing the entrance
    const r1 = LA_STOPS.r1;
    boxX("std", r1.x - 11.2, r1.x + 11.2, 0, deck + 0.05, r1.z - 11.2, r1.z + 11.2, 0x3e352c);
    panel(neonText("TACOS", { color: "#ff6a3d", w: 512, h: 160, font: 120 }), 9, 2.8, r1.x + 11.08, r1.roof - 2.2, r1.z, Math.PI / 2);
    panel(neonText("PIER TACO SHACK", { color: "#3ddcff", w: 768, h: 128, font: 78 }), 12, 2, r1.x, r1.roof - 2, r1.z + 11.08);
    // a cantina's string lights round its roof edge
    const tl = [];
    for (let k = 0; k < 48; k++) { const a = (k / 48) * 4; const s = a % 1, side = Math.floor(a); const u = -11 + 22 * s; const [dx, dz] = [[u, -11], [11, u], [-u, 11], [-11, -u]][side]; tl.push([r1.x + dx, r1.roof + 0.3, r1.z + dz]); }
    lights(tl, 0xffffff, night ? 0.9 : 0.4, { colors: tl.map((_, k) => [0xff5a5a, 0x5affa0, 0xffe15a, 0x5ac8ff][k % 4]) });
    // the entrance arch: two posts and the blue neon sign
    const A = ARCH;
    for (const s of [-1, 1]) boxX("std", A.x - 0.45, A.x + 0.45, 0, A.h, A.z + s * (A.span / 2 - 0.5) - 0.45, A.z + s * (A.span / 2 - 0.5) + 0.45, 0xe9e4d8);
    boxX("std", A.x - 0.5, A.x + 0.5, A.y0, A.h, A.z - A.span / 2, A.z + A.span / 2, 0x1d2a44);
    const archTex = canvasTex(1024, 256, (g, w, h) => {
      g.fillStyle = "#0e1a33"; g.fillRect(0, 0, w, h);
      g.textAlign = "center"; g.textBaseline = "middle"; g.shadowBlur = 20;
      const line = (t, y, size, col) => { g.font = `700 ${size}px "Plex Cond", sans-serif`; g.shadowColor = col; g.fillStyle = col; g.fillText(t, w / 2, y); };
      line("SANTA MONICA", 52, 84, "#7fd8ff"); line("YACHT HARBOR", 128, 64, "#ffffff");
      line("SPORT FISHING  ·  BOATING", 184, 40, "#7fd8ff"); line("CAFES", 228, 36, "#ffd27a");
      g.strokeStyle = "#7fd8ff"; g.lineWidth = 6; g.shadowBlur = 12; g.strokeRect(8, 8, w - 16, h - 16);
    });
    panel(archTex, A.span - 1.4, A.h - A.y0 - 0.4, A.x + 0.52, (A.y0 + A.h) / 2, A.z, Math.PI / 2);
    panel(archTex, A.span - 1.4, A.h - A.y0 - 0.4, A.x - 0.52, (A.y0 + A.h) / 2, A.z, -Math.PI / 2);
    // Pacific Park: a few game booths on the platform, west of the wheel
    for (let k = 0; k < 3; k++) {
      const x0 = P.park.x0 + 2 + k * 8.5;
      boxX("std", x0, x0 + 7, deck, deck + 3.4, P.park.z0 + 2, P.park.z0 + 9, [0xc94a4a, 0x3b7bc8, 0xe0b23a][k]);
      boxX("std", x0 - 0.3, x0 + 7.3, deck + 3.4, deck + 3.8, P.park.z0 + 1.6, P.park.z0 + 9.4, 0xf2efe6);
      boxX("glow", x0 + 0.5, x0 + 6.5, deck + 1.2, deck + 2.8, P.park.z0 + 9.02, P.park.z0 + 9.06, night ? 0xffd8a0 : 0xd8d0b8);
    }
  }
  // the booths have solids too
  void 0;

  // ================================================================ the Ferris wheel
  // 72 m of steel and light: a white truss rim (two faces, the band between
  // them), six spokes, rainbow neon on the rim and spokes running light
  // shows, and 24 colourful gondolas riding round inside the band.
  {
    const W = WHEEL, cx = W.x, cy = W.hub, z = W.z, r0 = W.R - W.band, hd = W.depth / 2;
    const steel = 0xeef0f4;
    // truss: outer and inner rings on both faces, radial and diagonal bracing, links across
    for (const dz of [-hd, hd]) {
      add("metal", xf(new THREE.TorusGeometry(W.R - 0.3, 0.3, 6, 160), cx, cy, z + dz), steel);
      add("metal", xf(new THREE.TorusGeometry(r0 + 0.25, 0.25, 6, 160), cx, cy, z + dz), steel);
    }
    const N = 72;
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2, b2 = ((k + 1) / N) * Math.PI * 2;
      const P = (r, ang, dz) => ({ x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r, z: z + dz });
      for (const dz of [-hd, hd]) {
        bar("metal", P(r0 + 0.25, a, dz), P(W.R - 0.3, a, dz), 0.16, steel, 4);
        bar("metal", P(r0 + 0.25, a, dz), P(W.R - 0.3, b2, dz), 0.12, steel, 4);
      }
      if (k % 2 === 0) { bar("metal", P(W.R - 0.3, a, -hd), P(W.R - 0.3, a, hd), 0.14, steel, 4); bar("metal", P(r0 + 0.25, a, -hd), P(r0 + 0.25, a, hd), 0.14, steel, 4); }
    }
    // spokes: a pair of tubes each (front and back), meeting at the hub
    for (const a of spokeAngles()) for (const dz of [-0.45, 0.45]) bar("metal", { x: cx + Math.cos(a) * 2.6, y: cy + Math.sin(a) * 2.6, z: z + dz * 3 }, { x: cx + Math.cos(a) * r0, y: cy + Math.sin(a) * r0, z: z + dz }, 0.55, steel, 8);
    add("metal", xf(new THREE.CylinderGeometry(2.6, 2.6, 2.4, 28), cx, cy, z, Math.PI / 2), 0xd9dde3);
    add("metal", xf(new THREE.CylinderGeometry(0.9, 0.9, 2 * W.legZ + 1.6, 16), cx, cy, z, Math.PI / 2), 0x9aa0a8);
    // A-frames, with cross ties
    for (const sz of [-1, 1]) for (const sx of [-1, 1]) bar("metal", { x: cx + sx * W.legFoot, y: deck, z: z + sz * W.legZ }, { x: cx, y: cy, z: z + sz * W.legZ }, 1.1, 0xdfe3e8, 10);
    for (const sz of [-1, 1]) for (const f of [0.3, 0.6]) bar("metal", { x: cx - W.legFoot * (1 - f), y: deck + (cy - deck) * f, z: z + sz * W.legZ }, { x: cx + W.legFoot * (1 - f), y: deck + (cy - deck) * f, z: z + sz * W.legZ }, 0.5, 0xdfe3e8, 6);
    boxX("std", cx - 6, cx + 6, deck, deck + 0.5, z - 3, z + 3, 0x4b4f57);         // the loading platform

    // neon: rainbow tubes on both faces of the rim (outer and inner edge) and along every spoke;
    // their vertex colours run the light show
    const neonGeos = [];
    for (const dz of [-hd - 0.2, hd + 0.2]) {
      neonGeos.push({ g: xf(new THREE.TorusGeometry(W.R - 0.15, 0.36, 6, 240), cx, cy, z + dz), kind: "rim" });
      neonGeos.push({ g: xf(new THREE.TorusGeometry(r0 + 0.1, 0.3, 6, 240), cx, cy, z + dz), kind: "rim" });
    }
    for (const a of spokeAngles()) for (const dz of [-0.75, 0.75]) {
      const g = new THREE.CylinderGeometry(0.28, 0.28, r0 - 3, 6, 40);
      g.translate(0, (r0 - 3) / 2 + 3, 0); g.rotateZ(a - Math.PI / 2); g.translate(cx, cy, z + dz * 1.6);
      neonGeos.push({ g, kind: "spoke" });
    }
    const neonParts = neonGeos.map(({ g }) => paint(g, 0xffffff));
    const neonGeo = mergeGeos(THREE, neonParts);
    const neon = new THREE.Mesh(neonGeo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
    root.add(neon);
    // per-vertex angle round the hub and distance from it (0 at the hub, 1 at the rim)
    const np = neonGeo.attributes.position, nc = neonGeo.attributes.color.array;
    const vAng = new Float32Array(np.count), vRad = new Float32Array(np.count);
    for (let i = 0; i < np.count; i++) { const dx = np.getX(i) - cx, dy = np.getY(i) - cy; vAng[i] = Math.atan2(dy, dx); vRad[i] = Math.hypot(dx, dy) / W.R; }
    // glow beads on the rim and spokes give the tubes a halo that reads from across town
    const beads = [], bAng = [], bRad = [];
    for (const dz of [-hd - 0.3, hd + 0.3]) for (let k = 0; k < 120; k++) { const a = (k / 120) * Math.PI * 2; beads.push([cx + Math.cos(a) * W.R, cy + Math.sin(a) * W.R, z + dz]); bAng.push(a); bRad.push(1); }
    for (const a of spokeAngles()) for (let k = 1; k <= 14; k++) { const r = 3 + ((r0 - 3) * k) / 14; beads.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, z + 1.3]); beads.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, z - 1.3]); bAng.push(a, a); bRad.push(r / W.R, r / W.R); }
    const led = lights(beads, 0xffffff, night ? 3.4 : 1.4);
    // a soft halo round the rim (a cheap stand-in for bloom), in the show's colours
    const halo = [], hAng = [];
    for (let k = 0; k < 60; k++) { const a = (k / 60) * Math.PI * 2; halo.push([cx + Math.cos(a) * (W.R - 1.7), cy + Math.sin(a) * (W.R - 1.7), z]); hAng.push(a); }
    const haloPts = lights(halo, 0xffffff, night ? 16 : 6);
    haloPts.mat.opacity = night ? 0.32 : 0.15;
    const hubGlow = lights([[cx, cy, z + 2], [cx, cy, z - 2]], 0xffffff, night ? 16 : 6);
    // the gondolas: 24 cabins in rainbow colours with lit windows, riding round inside the band
    const n = W.cars, rc = W.R - W.band / 2;
    const cabin = mergeGeos(THREE, [
      paint(new THREE.BoxGeometry(2.3, 2.0, 2.5).translate(0, -0.2, 0), 0xffffff),
      paint(new THREE.CylinderGeometry(0.15, 1.3, 0.6, 8).translate(0, 1.1, 0), 0xffffff),
    ]);
    const cabins = new THREE.InstancedMesh(cabin, new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.2, emissive: 0x222222 }), n);
    const windows = new THREE.InstancedMesh(new THREE.BoxGeometry(2.36, 0.8, 2.56).translate(0, 0.1, 0), new THREE.MeshBasicMaterial({ color: 0xfff1c8, toneMapped: false }), n);
    for (let k = 0; k < n; k++) cabins.setColorAt(k, new THREE.Color().setHSL(k / n, 0.85, 0.55));
    cabins.frustumCulled = windows.frustumCulled = false;
    root.add(cabins, windows);
    const col = new THREE.Color();
    let spin = 0;
    updaters.push((dt, t) => {
      // the wheel turns: one revolution every W.turn seconds
      spin += (dt * 2 * Math.PI) / W.turn;
      for (let k = 0; k < n; k++) {
        const a = spin + (k / n) * 2 * Math.PI;
        M4.makeTranslation(cx + Math.cos(a) * rc, cy + Math.sin(a) * rc, z);
        cabins.setMatrixAt(k, M4); windows.setMatrixAt(k, M4);
      }
      cabins.instanceMatrix.needsUpdate = windows.instanceMatrix.needsUpdate = true;
      // light show: four patterns, ten seconds each
      const show = Math.floor(t / 10) % 4;
      const paintAt = (ang, rad) => {
        if (show === 0) col.setHSL((((ang - spin) / (2 * Math.PI)) + t * 0.12) % 1 + 1, 1, 0.55);          // rainbow wheel, turning
        else if (show === 1) col.setHSL((rad * 0.8 - t * 0.35) % 1 + 1, 1, 0.55);                             // rings of colour pulsing out from the hub
        else if (show === 2) { const on = Math.sin(ang * 3 - t * 4) > 0; col.setHSL(on ? 0.9 : 0.52, 1, on ? 0.6 : 0.5); } // pink and cyan sectors chasing
        else { const sweep = Math.cos(ang - t * 2.2); col.setHSL(0.12 + 0.1 * Math.sin(t), 1, 0.25 + 0.5 * Math.max(0, sweep) ** 3); col.lerp(new THREE.Color(1, 1, 1), Math.max(0, sweep) ** 12); } // a white-hot sweep round a gold wheel
      };
      for (let i = 0; i < vAng.length; i++) { paintAt(vAng[i], vRad[i]); nc[3 * i] = col.r; nc[3 * i + 1] = col.g; nc[3 * i + 2] = col.b; }
      neonGeo.attributes.color.needsUpdate = true;
      for (let i = 0; i < bAng.length; i++) { paintAt(bAng[i], bRad[i]); led.col[3 * i] = col.r; led.col[3 * i + 1] = col.g; led.col[3 * i + 2] = col.b; }
      led.geo.attributes.color.needsUpdate = true;
      for (let i = 0; i < hAng.length; i++) { paintAt(hAng[i], 1); haloPts.col[3 * i] = col.r; haloPts.col[3 * i + 1] = col.g; haloPts.col[3 * i + 2] = col.b; }
      haloPts.geo.attributes.color.needsUpdate = true;
      paintAt(t, 0); hubGlow.col.set([col.r, col.g, col.b, col.r, col.g, col.b]); hubGlow.geo.attributes.color.needsUpdate = true;
    });
  }

  // ================================================================ the West Coaster
  {
    const pts = coasterTrack().map((p) => new THREE.Vector3(p.x, p.y, p.z));
    const curve = new THREE.CatmullRomCurve3(pts, true, "catmullrom", 0.2);
    const N = 320, frames = curve.computeFrenetFrames(N, true);
    // two rails and the spine, from the curve's normals (kept level)
    const railPts = [[], []], up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i <= N; i++) {
      const p = curve.getPointAt(i / N), tg = frames.tangents[i % N];
      const side = new THREE.Vector3().crossVectors(tg, up).normalize();
      railPts[0].push(p.clone().addScaledVector(side, 0.55)); railPts[1].push(p.clone().addScaledVector(side, -0.55));
    }
    // Bright and lit, like the Ferris wheel next to it: the rails are neon
    // tubes whose colours chase round the loop, the spine is hot pink, the
    // supports white, the ties gold, and glow bulbs line both rails.
    const RAD = 5;
    const railGeos = railPts.map((r) => paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(r, true), N, 0.13, RAD, true), 0xffffff));
    const railGeo = mergeGeos(THREE, railGeos);
    const rails = new THREE.Mesh(railGeo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
    root.add(rails);
    const railU = new Float32Array(railGeo.attributes.position.count);
    { const per = (N + 1) * (RAD + 1); for (let v = 0; v < railU.length; v++) railU[v] = Math.floor((v % per) / (RAD + 1)) / N; }
    const spineMat = new THREE.MeshStandardMaterial({ color: 0xff2e93, roughness: 0.35, metalness: 0.2, emissive: 0xff2e93, emissiveIntensity: night ? 0.55 : 0.15 });
    const spine = new THREE.Mesh(new THREE.TubeGeometry(curve, N, 0.24, 8, true), spineMat); spine.castShadow = true; root.add(spine);
    // ties and supports (the supports stand where the solids say)
    for (let i = 0; i < N; i += 4) { const a = railPts[0][i], b = railPts[1][i]; bar("metal", a, b, 0.12, 0xffc21a, 0); }
    for (const [i, p] of coasterTrack().entries()) if (i % 2 === 0 && p.y - 0.7 > deck + 0.5) bar("std", { x: p.x, y: deck, z: p.z }, { x: p.x, y: p.y - 0.25, z: p.z }, 0.34, 0xf7f7f2, 6);
    // station: a striped canopy in the park's colours
    boxX("std", COASTER.x0 + 15, COASTER.x0 + 27, deck, deck + 0.9, COASTER.z1 - 3.2, COASTER.z1 + 0.4, 0x5b5f66);
    for (let k = 0; k < 6; k++) boxX("std", COASTER.x0 + 15 + k * 2, COASTER.x0 + 17 + k * 2, deck + 3.4, deck + 3.7, COASTER.z1 - 3.4, COASTER.z1 + 0.6, k % 2 ? 0xffffff : 0xff2e93);
    for (const x of [COASTER.x0 + 15.3, COASTER.x0 + 26.7]) boxX("std", x - 0.15, x + 0.15, deck + 0.9, deck + 3.4, COASTER.z1 + 0.2, COASTER.z1 + 0.5, 0xf7f7f2);
    // the train: five cars in five colours, lit, running round (inside the track's solid)
    const n = 5, carCols = [0xff3b3b, 0xffb21a, 0x2fd06a, 0x2fa8ff, 0xb455ff];
    const carGeo = mergeGeos(THREE, [paint(new THREE.BoxGeometry(1.3, 0.75, 1.8).translate(0, 0.5, 0), 0xffffff), paint(new THREE.BoxGeometry(1.36, 0.16, 1.86).translate(0, 0.95, 0), 0xb0b0b0)]);
    // unlit paint (like the wheel's neon): the cars stay this bright at night
    const car = new THREE.InstancedMesh(carGeo, new THREE.MeshBasicMaterial({ vertexColors: true }), n);
    for (let k = 0; k < n; k++) car.setColorAt(k, new THREE.Color(carCols[k]));
    car.frustumCulled = false;
    root.add(car);
    const carLamp = lights(Array.from({ length: n }, () => [0, -50, 0]), 0xffffff, night ? 2.2 : 0.8, { colors: carCols });
    const clp = carLamp.geo.attributes.position.array;
    const tmpQ = new THREE.Quaternion(), look = new THREE.Matrix4();
    // bulbs along both rails, every third sample (about 1.2 m apart)
    const tl = [], tu = [];
    for (let i = 0; i < N; i += 3) for (const r of railPts) { tl.push(r[i].clone().add(new THREE.Vector3(0, 0.22, 0)).toArray()); tu.push(i / N); }
    const bulbs = lights(tl, 0xffffff, night ? 1.7 : 0.6);
    const hue = new THREE.Color();
    let s = 0, show = 0;
    updaters.push((dt) => {
      const pTop = curve.getPointAt(s % 1);
      s = (s + dt * (pTop.y > 10 ? 0.025 : 0.05)) % 1;
      for (let k = 0; k < n; k++) {
        const u = (s - k * 0.008 + 1) % 1, p = curve.getPointAt(u), tg = curve.getTangentAt(u);
        look.lookAt(new THREE.Vector3(0, 0, 0), tg.clone().negate(), up); tmpQ.setFromRotationMatrix(look);
        car.setMatrixAt(k, M4.compose(p, tmpQ, S.set(1, 1, 1)));
        clp[3 * k] = p.x; clp[3 * k + 1] = p.y + 1.6; clp[3 * k + 2] = p.z;
      }
      car.instanceMatrix.needsUpdate = true; carLamp.geo.attributes.position.needsUpdate = true;
      // the light show: a rainbow running round the loop, brightest just behind the train
      show = (show + dt * 0.12) % 1;
      const rc = railGeo.attributes.color.array;
      for (let v = 0; v < railU.length; v++) {
        const ahead = (s - railU[v] + 1) % 1;
        hue.setHSL((railU[v] * 2 + show) % 1, 1, 0.5 + 0.25 * Math.max(0, 1 - ahead * 12));
        rc[3 * v] = hue.r; rc[3 * v + 1] = hue.g; rc[3 * v + 2] = hue.b;
      }
      railGeo.attributes.color.needsUpdate = true;
      for (let i = 0; i < tu.length; i++) { hue.setHSL((tu[i] * 2 + show + 0.5) % 1, 1, 0.62); bulbs.col[3 * i] = hue.r; bulbs.col[3 * i + 1] = hue.g; bulbs.col[3 * i + 2] = hue.b; }
      bulbs.geo.attributes.color.needsUpdate = true;
    });
  }

  // ================================================================ lifeguard towers, surfboards
  {
    const cols = [0x6fb8e0, 0xf2d04a, 0xf08ab0, 0x8fe0b8, 0xf2f2f2, 0x8a9cff];
    for (const [k, t] of towerSpots().entries()) {
      const c = cols[k % cols.length];
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) boxX("std", t.x + dx * 1.3 - 0.15, t.x + dx * 1.3 + 0.15, 0, 2.2, t.z + dz * 1.3 - 0.15, t.z + dz * 1.3 + 0.15, 0xe8e2d4);
      boxX("std", t.x - 1.7, t.x + 1.7, 2.2, 4.3, t.z - 1.7, t.z + 1.7, c);
      // roof: a low hip, overhanging
      add("std", xf(new THREE.ConeGeometry(2.6, 0.6, 4), t.x, 4.6, t.z, 0, Math.PI / 4), 0xeeeeea);
      boxX("glow", t.x - 1.72, t.x - 1.69, 3.0, 3.9, t.z - 1.1, t.z + 1.1, night ? 0x6a7f99 : 0x3a4d63);       // window to the sea
      boxX("std", t.x - 3.5, t.x - 1.7, 2.1, 2.35, t.z - 1.7, t.z + 1.7, 0xd9d2c0);                           // deck
      bar("std", { x: t.x + 1.7, y: 2.2, z: t.z }, { x: t.x + 5.6, y: 0, z: t.z }, 0.6, 0xd9d2c0, 0);          // ramp
      add("glow", xf(new THREE.BoxGeometry(0.5, 0.35, 0.05), t.x + 1.73, 3.6, t.z + 0.5, 0, Math.PI / 2), 0xffffff);
      add("std", xf(new THREE.BoxGeometry(0.04, 0.22, 0.38), t.x + 1.76, 3.6, t.z + 0.5), 0xd02828);     // the red cross
    }
    // giant surfboards stuck in the sand (the solid steps in toward the rounded nose)
    const SB = SURFBOARDS;
    const boardCols = [[0xf2f0e6, 0xe2572e], [0x2fb0c8, 0xf2f0e6], [0xf2c43a, 0x1f5fa8]];
    for (let i = 0; i < SB.n; i++) {
      const zc = SB.z + i * SB.step;
      const shape = new THREE.Shape();
      const hw = SB.w / 2, H = SB.h;
      shape.moveTo(-hw * 0.9, 0); shape.quadraticCurveTo(-hw, H * 0.5, -hw * 0.95, H * 0.72); shape.quadraticCurveTo(-hw * 0.6, H * 0.97, 0, H);
      shape.quadraticCurveTo(hw * 0.6, H * 0.97, hw * 0.95, H * 0.72); shape.quadraticCurveTo(hw, H * 0.5, hw * 0.9, 0); shape.closePath();
      const g = new THREE.ExtrudeGeometry(shape, { depth: SB.t - 0.16, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2, curveSegments: 12 });
      g.translate(0, 0, -(SB.t - 0.16) / 2); g.rotateY(Math.PI / 2); g.translate(SB.x, 0, zc);
      add("std", g, boardCols[i][0]);
      // a stripe down the middle, both faces
      for (const s of [-1, 1]) boxX("std", SB.x + s * (SB.t / 2 + 0.02) - 0.02, SB.x + s * (SB.t / 2 + 0.02) + 0.02, 0.5, H - 2.2, zc - 0.35, zc + 0.35, boardCols[i][1]);
    }
  }

  // ================================================================ tall palms
  {
    const spots = palmSpots();
    if (spots.length) {
      // trunk: slim, slightly tapered, scaled to each palm's height; crown: drooping fronds and a dark skirt
      const trunk = new THREE.CylinderGeometry(0.2, 0.33, 1, 6, 1, true).translate(0, 0.5, 0);
      const fr = [];
      for (let k = 0; k < 14; k++) {
        const f = new THREE.PlaneGeometry(0.9, PALM_CROWN.r).translate(0, PALM_CROWN.r / 2, 0);
        f.rotateX(-Math.PI / 2 + 0.55 + (k % 2) * 0.25);
        f.rotateY((k / 14) * Math.PI * 2);
        fr.push(f);
      }
      const skirt = new THREE.CylinderGeometry(0.55, 0.32, 1.4, 7).translate(0, -0.6, 0);
      const frondGeo = mergeGeos(THREE, [...fr.map((g) => paint(g, 0x3f6a34)), paint(skirt, 0x5a4a33)]);
      const tm = new THREE.InstancedMesh(trunk, new THREE.MeshStandardMaterial({ color: 0x7d6a55, roughness: 1 }), spots.length);
      const cm = new THREE.InstancedMesh(frondGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), spots.length);
      spots.forEach((p, k) => {
        tm.setMatrixAt(k, M4.compose(V.set(p.x, 0, p.z), Q.identity(), S.set(1, p.h, 1)));
        Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (k * 2.4) % 6.28);
        cm.setMatrixAt(k, M4.compose(V.set(p.x, p.h, p.z), Q, S.set(1, 1, 1)));
      });
      tm.castShadow = cm.castShadow = true;
      root.add(tm, cm);
    }
  }

  // ================================================================ Venice: the sign over Windward Ave, the donut
  {
    const Vs = VENICE_SIGN;
    for (const s of [-1, 1]) boxX("metal", Vs.x - 0.25, Vs.x + 0.25, 0, Vs.h + 0.4, Vs.z + s * Vs.span / 2 - 0.25, Vs.z + s * Vs.span / 2 + 0.25, 0x2a2e33);
    boxX("metal", Vs.x - 0.3, Vs.x + 0.3, Vs.y0, Vs.y0 + 0.25, Vs.z - Vs.span / 2, Vs.z + Vs.span / 2, 0x2a2e33);
    boxX("metal", Vs.x - 0.3, Vs.x + 0.3, Vs.h - 0.25, Vs.h, Vs.z - Vs.span / 2, Vs.z + Vs.span / 2, 0x2a2e33);
    // the letters in light bulbs (both faces)
    const vTex = canvasTex(1024, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.font = '700 220px "Plex Cond", sans-serif'; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillStyle = "#1c1f24"; g.fillText("VENICE", w / 2, h / 2 + 10);
      // bulbs: sample the letter shapes on a grid
      const img = g.getImageData(0, 0, w, h).data;
      g.shadowColor = "#ffe9a8"; g.shadowBlur = 8; g.fillStyle = "#fff6dc";
      for (let y = 8; y < h; y += 16) for (let x = 8; x < w; x += 16) if (img[(y * w + x) * 4 + 3] > 128) { g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.fill(); }
    });
    for (const s of [-1, 1]) panel(vTex, Vs.span - 0.8, Vs.h - Vs.y0 - 0.5, Vs.x + s * 0.32, (Vs.y0 + Vs.h) / 2, Vs.z, s * Math.PI / 2);
    // the giant donut on its pylon in the car park: dough, pink icing on both faces, sprinkles
    const D = DONUT, r2 = LA_STOPS.r2;
    const dough = new THREE.TorusGeometry(D.R, D.r, 18, 48);
    add("std", xf(dough, D.x, D.cy, D.z), 0xb7793f);
    const icing = new THREE.TorusGeometry(D.R, D.r * 1.04, 14, 48, Math.PI * 2);
    // icing: only the faces toward +/- z (squash the torus so it reads as a glaze on each face)
    for (const s of [-1, 1]) add("std", xf(icing.clone(), D.x, D.cy, D.z + s * 0.45, 0, 0, 0, 1, 1, 0.8), 0xf08fb8);
    const spr = [];
    let seed = 99; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 90; k++) {
      const a = rnd() * Math.PI * 2, rr = D.R + (rnd() - 0.5) * D.r * 1.4, s = rnd() < 0.5 ? -1 : 1;
      const zz = D.z + s * (Math.sqrt(Math.max(0, D.r * D.r - (rr - D.R) ** 2)) * 0.8 + 0.5);
      add("std", xf(new THREE.BoxGeometry(0.5, 0.14, 0.14), D.x + Math.cos(a) * rr, D.cy + Math.sin(a) * rr, zz, 0, 0, rnd() * 3), [0xffffff, 0x5ad0ff, 0xffe04a, 0x7bff8a, 0xff5a5a][k % 5]);
    }
    boxX("metal", D.x - 0.8, D.x + 0.8, 0, D.cy - D.R - D.r + 0.4, D.z - 0.8, D.z + 0.8, 0x3a3d42);
    const dl = [];
    for (let k = 0; k < 40; k++) { const a = (k / 40) * Math.PI * 2; for (const s of [-1, 1]) dl.push([D.x + Math.cos(a) * (D.R + D.r + 0.3), D.cy + Math.sin(a) * (D.R + D.r + 0.3), D.z + s * 0.3]); }
    lights(dl, 0xffd27a, night ? 0.9 : 0.4);
    panel(neonText("DONUTS", { color: "#ff4fa0", w: 512, h: 160, font: 120 }), 9, 2.8, r2.x, r2.roof - 2.4, r2.z + 11.08);
    panel(neonText("DRIVE-IN", { color: "#5adfff", w: 512, h: 128, font: 90 }), 7, 1.7, r2.x + 11.08, r2.roof - 2.4, r2.z, Math.PI / 2);
    // parking stalls round the drive-in
    const lotTex = canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#2a2a2e"; g.fillRect(0, 0, w, h); g.strokeStyle = "rgba(240,240,230,0.7)"; g.lineWidth = 3; for (let x = 0; x <= w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 70); g.moveTo(x, h); g.lineTo(x, h - 70); g.stroke(); } });
    const lot = new THREE.Mesh(new THREE.PlaneGeometry(56, 46), new THREE.MeshStandardMaterial({ map: lotTex, roughness: 0.95 }));
    lot.rotation.x = -Math.PI / 2; lot.position.set(r2.x, 0.08, r2.z); root.add(lot);
  }

  // ================================================================ Venice: neon blades on Windward, Ocean Front shops
  // and Hollywood Boulevard: flat signs on the facades (nothing sticks out)
  {
    const words = [["MOTEL", "#ff4f6a"], ["LIQUOR", "#5adfff"], ["BAR", "#ffd25a"], ["HOTEL", "#ff7ad9"], ["SURF", "#5affb0"], ["VINYL", "#c38bff"], ["DINER", "#ff8a3d"], ["COFFEE", "#ffe38a"], ["PIZZA", "#ff5a5a"], ["TATTOO", "#7a9bff"], ["OPEN", "#ff4f6a"], ["THEATRE", "#ffd25a"]];
    const texs = words.map(([w, c]) => neonText(w, { color: c, w: 512, h: 128, font: 92, border: false }));
    const streets = [{ z: BLVD.z, x0: BLVD.x0, x1: BLVD.x1 }, { z: WINDWARD.z, x0: -152, x1: -60 }];
    let k = 0;
    for (const b of world.buildings) {
      if (b.kind !== "block" || b.h < 7) continue;
      for (const st of streets) {
        if (b.x < st.x0 || b.x > st.x1) continue;
        for (const side of [-1, 1]) {
          const face = b.z + side * (b.d / 2);
          if (Math.abs(face - (st.z - side * GRID.street.width / 2)) > 3) continue;
          if ((k++ * 7) % 3 === 2) continue;
          const sw = Math.min(b.w - 2, 7);
          if (sw < 3) continue;
          const y = Math.min(b.h - 1.6, 5.8 + ((k * 13) % 3) * 1.4);
          panel(texs[k % texs.length], sw, sw / 4, b.x + ((k * 5) % 3 - 1) * (b.w - sw) * 0.3, y, face + side * 0.06, side > 0 ? 0 : Math.PI);
        }
      }
    }
    // the Walk of Fame: a terrazzo star every 1.8 m down both sidewalks
    const starTex = canvasTex(128, 128, (g, w) => {
      g.fillStyle = "#3d2e33"; g.fillRect(0, 0, w, w);
      g.strokeStyle = "#b08a4a"; g.lineWidth = 4; g.strokeRect(4, 4, w - 8, w - 8);
      g.fillStyle = "#d88aa4"; g.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 22 : 54; g.lineTo(w / 2 + Math.cos(a) * r, w / 2 + Math.sin(a) * r); }
      g.closePath(); g.fill(); g.strokeStyle = "#e2c070"; g.lineWidth = 4; g.stroke();
      g.fillStyle = "#e2c070"; g.beginPath(); g.arc(w / 2, w / 2 + 6, 9, 0, 7); g.fill();
    });
    starTex.wrapS = starTex.wrapT = THREE.RepeatWrapping;
    const L = BLVD.x1 - BLVD.x0;
    starTex.repeat.set(L / 1.8, 1);
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(L, 1.8), new THREE.MeshStandardMaterial({ map: starTex, roughness: 0.45, metalness: 0.2, emissive: night ? 0x1a0d12 : 0, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.rotation.x = -Math.PI / 2; m.position.set((BLVD.x0 + BLVD.x1) / 2, 0.1, BLVD.z + side * 5.2);
      root.add(m);
    }
  }

  // ================================================================ Hollywood: hot dog stand, movie palace, record tower
  {
    const r3 = LA_STOPS.r3, HD = HOTDOG;
    // bun (two rounded halves) and sausage with a mustard zig-zag
    for (const s of [-1, 1]) add("std", xf(new THREE.CapsuleGeometry(1.25, HD.len - 2.5, 6, 14), HD.x, HD.y + 1.9, HD.z + s * 1.15, 0, 0, Math.PI / 2, 1, 1.35, 1), 0xd9a25a);
    add("std", xf(new THREE.CapsuleGeometry(1.15, HD.len + 0.8, 6, 16), HD.x, HD.y + 3.3, HD.z, 0, 0, Math.PI / 2), 0xa8402a);
    const zig = [];
    for (let k = 0; k <= 24; k++) { const x = HD.x - HD.len / 2 + (k / 24) * HD.len; zig.push(new THREE.Vector3(x, HD.y + 4.45, HD.z + (k % 2 ? 0.55 : -0.55))); }
    add("std", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(zig), 96, 0.16, 5), 0xf2d22a);
    panel(neonText("HOT DOGS", { color: "#ff3d3d", w: 512, h: 128, font: 96 }), 9, 2.2, r3.x, r3.roof - 2.2, r3.z + 11.08);
    const hl = [];
    for (let k = 0; k < 30; k++) hl.push([HD.x - HD.len / 2 + (k / 29) * HD.len, HD.y + 0.2, HD.z + 2.8]);
    lights(hl, 0xffc060, night ? 0.9 : 0.4);

    // the movie palace: red hall, two red columns, a bronze-green pagoda roof in three tiers, the marquee
    const Pc = PALACE;
    boxX("std", Pc.x - 15, Pc.x + 15, 0, 12, Pc.z - 9, Pc.z + 9, 0x8c2a22);
    const roofs = [[26, 15, 12, 16.5], [17, 10, 16.5, 21], [7, 5, 21, 25.5]];
    for (const [w, d, y0, y1] of roofs) {
      // a hipped roof whose eaves turn up: a squat 4-sided pyramid inside the tier's box
      const g = new THREE.CylinderGeometry(0.32, Math.SQRT1_2, 1, 4, 1); g.rotateY(Math.PI / 4);
      add("std", xf(g, Pc.x, (y0 + y1) / 2 + 0.3, Pc.z, 0, 0, 0, w, y1 - y0 - 0.6, d), 0x3f6b55);
      boxX("std", Pc.x - w / 2 + 0.3, Pc.x + w / 2 - 0.3, y0, y0 + 0.5, Pc.z - d / 2 + 0.3, Pc.z + d / 2 - 0.3, 0x7a2018);
    }
    add("glow", xf(new THREE.ConeGeometry(0.5, 4.2, 8), Pc.x, 23.4, Pc.z), 0xd8b45a);
    for (const s of [-1, 1]) add("std", xf(new THREE.CylinderGeometry(0.5, 0.55, 10.5, 12), Pc.x + s * 6.5, 5.25, Pc.z + 15), 0xb02a20);
    boxX("std", Pc.x - 7.5, Pc.x + 7.5, 10.5, 12.2, Pc.z + 14.3, Pc.z + 15.7, 0x3f6b55);
    boxX("glow", Pc.x - 12, Pc.x + 12, 4.2, 6.2, Pc.z + 9, Pc.z + 9.5, night ? 0xffe0a0 : 0xd8cfa8);    // marquee
    // the forecourt (handprints in concrete)
    boxX("std", Pc.x - 16, Pc.x + 16, 0, 0.1, Pc.z + 9, Pc.z + 33, 0x8c867c);
    // premiere searchlights sweeping the sky
    if (night) {
      const beamMat = new THREE.MeshBasicMaterial({ color: 0xdfe6ff, transparent: true, opacity: 0.07, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
      for (const [k, s] of [-1, 1].entries()) {
        const g = new THREE.Group(); g.position.set(Pc.x + s * 11, 1.2, Pc.z + 26);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(9, 420, 18, 1, true).translate(0, -210, 0), beamMat);
        cone.rotation.x = Math.PI;                     // apex at the lamp, opening upward
        g.add(cone); root.add(g);
        boxX("metal", Pc.x + s * 11 - 0.8, Pc.x + s * 11 + 0.8, 0, 1.2, Pc.z + 25.2, Pc.z + 26.8, 0x30343a);
        updaters.push((dt, t) => { g.rotation.z = Math.sin(t * 0.35 + k * 2) * 0.42; g.rotation.x = Math.cos(t * 0.27 + k) * 0.3; });
      }
    }
    // the round tower: thirteen floors like a stack of records, sunshade fins, the spire with its blinking light
    const R = RECORDS, floors = 13, fh = R.h / floors;
    for (let i = 0; i < floors; i++) {
      add("std", xf(new THREE.CylinderGeometry(R.r * 0.93, R.r * 0.93, fh - 0.5, 32), R.x, i * fh + (fh - 0.5) / 2, R.z), 0xe7e1d3);
      add("glow", xf(new THREE.CylinderGeometry(R.r * 0.9, R.r * 0.9, fh - 1.1, 32, 1, true), R.x, i * fh + (fh - 0.5) / 2, R.z), night ? 0x8a7a5a : 0x5a6270);
      add("std", xf(new THREE.CylinderGeometry(R.r, R.r, 0.35, 40), R.x, (i + 1) * fh - 0.25, R.z), 0xf4f1ea);
    }
    add("std", xf(new THREE.CylinderGeometry(R.r * 0.5, R.r * 0.6, 3, 16), R.x, R.h + 1.5 - 3, R.z), 0xd9d4c8);
    add("metal", xf(new THREE.CylinderGeometry(0.15, 0.4, R.spire, 6), R.x, R.h + R.spire / 2, R.z), 0xcfd4da);
    const blink = lights([[R.x, R.h + R.spire + 0.4, R.z]], 0xff2a1a, night ? 9 : 4);
    // the top light spells HOLLYWOOD in Morse code, as on the real tower
    const morse = "....|---|.-..|.-..|-.--|.--|---|---|-..";
    const seq = []; for (const ch of morse) { if (ch === ".") seq.push(1, 0); else if (ch === "-") seq.push(1, 1, 1, 0); else seq.push(0, 0); } seq.push(0, 0, 0, 0, 0, 0);
    updaters.push((dt, t) => { blink.mat.opacity = seq[Math.floor(t * 5) % seq.length] ? 1 : 0.05; });
  }

  // ================================================================ freeways
  {
    const F = FREEWAY, half = F.w / 2;
    const deckTex = canvasTex(64, 256, (g, w, h) => {
      g.fillStyle = "#3a3b40"; g.fillRect(0, 0, w, h);
      for (let k = 0; k < 300; k++) { const v = Math.random() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},0.05)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
      g.fillStyle = "rgba(240,240,230,0.8)"; for (const x of [w / 3, (2 * w) / 3]) for (let y = 0; y < h; y += 64) g.fillRect(x - 1, y, 2, 30);
      g.fillStyle = "#e0c24a"; g.fillRect(3, 0, 2, h); g.fillStyle = "#eeeeee"; g.fillRect(w - 5, 0, 2, h);
    });
    deckTex.wrapS = deckTex.wrapT = THREE.RepeatWrapping;
    const concrete = 0xa9a69e;
    const deckMesh = (x0, x1, z0, z1, ytop, alongX) => {
      boxX("std", x0, x1, ytop - F.thick, ytop - 0.02, z0, z1, concrete);
      const L = alongX ? x1 - x0 : z1 - z0, t = deckTex.clone(); t.needsUpdate = true; t.repeat.set(1, L / 30);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(F.w, L), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
      m.rotation.x = -Math.PI / 2; if (alongX) m.rotation.z = Math.PI / 2;
      m.position.set((x0 + x1) / 2, ytop + 0.01, (z0 + z1) / 2); root.add(m);
    };
    deckMesh(F.ewX0, F.ewX1, F.ewZ - half, F.ewZ + half, F.ewY + F.thick, true);
    deckMesh(F.nsX - half, F.nsX + half, F.nsZ0, F.nsZ1, F.nsY + F.thick, false);
    // parapets
    for (const s of [-1, 1]) {
      boxX("std", F.ewX0, F.ewX1, F.ewY + F.thick, F.ewY + F.thick + 1.0, F.ewZ + s * half - 0.2, F.ewZ + s * half + 0.2, 0xc4c0b6);
      boxX("std", F.nsX + s * half - 0.2, F.nsX + s * half + 0.2, F.nsY + F.thick, F.nsY + F.thick + 1.0, F.nsZ0, F.nsZ1, 0xc4c0b6);
    }
    // ramps down to the street: the deck carries straight on as one even
    // slope, the same slab, lanes and parapets, on piers, and meets the
    // street flush (the solids are freewayRamps' thin slices under it)
    const ramp = (T, ew) => {
      const Lr = Math.hypot(F.rampLen, T), th = Math.atan2(T, F.rampLen);
      const g = new THREE.Group(), inner = new THREE.Group();
      // local frame: +z runs up the slope to the deck, +y is the slab's normal
      if (ew) { g.position.set(F.ewX0 - F.rampLen / 2, 0, F.ewZ); g.rotation.y = Math.PI / 2; } else g.position.set(F.nsX, 0, F.nsZ0 - F.rampLen / 2);
      inner.position.y = T / 2; inner.rotation.x = -th;
      g.add(inner); root.add(g);
      const slabMat = new THREE.MeshStandardMaterial({ color: concrete, roughness: 0.9 });
      const slab = new THREE.Mesh(new THREE.BoxGeometry(F.w, F.thick, Lr), slabMat); slab.position.y = -F.thick / 2 - 0.02; inner.add(slab);
      const t = deckTex.clone(); t.needsUpdate = true; t.repeat.set(1, Lr / 30);
      const top = new THREE.Mesh(new THREE.PlaneGeometry(F.w, Lr), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
      top.rotation.x = -Math.PI / 2; top.position.y = 0.01; inner.add(top);
      const parMat = new THREE.MeshStandardMaterial({ color: 0xc4c0b6, roughness: 0.9 });
      for (const sd of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.0, Lr), parMat); p.position.set(sd * (half - 0.2), 0.5, 0); inner.add(p); }
    };
    ramp(F.ewY + F.thick, true);
    ramp(F.nsY + F.thick, false);
    for (const c of rampColumns()) {
      boxX("std", c.x - c.w / 2, c.x + c.w / 2, 0, c.h, c.z - c.d / 2, c.z + c.d / 2, concrete);
      if (c.ew) boxX("std", c.x - 1.4, c.x + 1.4, c.h - 1.0, c.h, c.z - half + 0.5, c.z + half - 0.5, concrete);
      else boxX("std", c.x - half + 0.5, c.x + half - 0.5, c.h - 1.0, c.h, c.z - 1.4, c.z + 1.4, concrete);
    }
    // columns: hammerhead piers
    for (const c of freewayColumns()) {
      boxX("std", c.x - c.w / 2, c.x + c.w / 2, 0, c.h, c.z - c.d / 2, c.z + c.d / 2, concrete);
      const ew = c.h === F.ewY;
      if (ew) boxX("std", c.x - 1.4, c.x + 1.4, c.h - 1.2, c.h, c.z - half + 0.5, c.z + half - 0.5, concrete);
      else boxX("std", c.x - half + 0.5, c.x + half - 0.5, c.h - 1.2, c.h, c.z - 1.4, c.z + 1.4, concrete);
    }
    // the street under the decks (the road drawing skips covered streets)
    const asphalt = 0x232428;
    boxX("std", F.ewX0 - F.rampLen, F.ewX1, 0, 0.075, F.ewZ - half + 3.5, F.ewZ + half - 3.5, asphalt);
    boxX("std", F.nsX - half + 3.5, F.nsX + half - 3.5, 0, 0.075, F.nsZ0 - F.rampLen, F.nsZ1, asphalt);
    boxX("std", VENICE_SIGN.x - 40, VENICE_SIGN.x + 40, 0, 0.075, WINDWARD.z - 3.5, WINDWARD.z + 3.5, asphalt);
    // sodium lights on the parapets and a big green sign on the east-west deck
    const lamps = freewayLamps();
    for (const l of lamps) {
      boxX("metal", l.x - 0.12, l.x + 0.12, l.y0, l.y + 0.2, l.z - 0.12, l.z + 0.12, 0x6a6f75);
      if (l.ax === "x") boxX("metal", l.x - 0.08, l.x + 0.08, l.y, l.y + 0.18, l.z - 1.6, l.z, 0x6a6f75);
      else boxX("metal", l.x, l.x + 1.6, l.y, l.y + 0.18, l.z - 0.08, l.z + 0.08, 0x6a6f75);
    }
    lights(lamps.map((l) => (l.ax === "x" ? [l.x, l.y - 0.1, l.z - 1.5] : [l.x + 1.5, l.y - 0.1, l.z])), 0xffa040, night ? 5 : 2);
    lights(lamps.map((l) => (l.ax === "x" ? [l.x, l.y0 + 0.2, l.z - 3.5] : [l.x + 3.5, l.y0 + 0.2, l.z])), 0x5a3a14, 14).mat.opacity = 0.7;
    // the flyover: a curved ramp rising from the east-west deck to the north-south one
    const pieces = flyoverPieces(), L = FLYOVER;
    {
      const N = 48, pos = [], top = [];
      for (let i = 0; i <= N; i++) {
        const a = Math.PI / 2 + (i / N) * (Math.PI / 2), y = F.ewY + F.thick + (F.nsY - F.ewY) * (i / N);
        for (const r of [L.R - L.w / 2, L.R + L.w / 2]) { pos.push([L.cx + Math.cos(a) * r, y, L.cz + Math.sin(a) * r]); }
        top.push(y);
      }
      const slab = (dy, hex, mat) => {
        const g = new THREE.BufferGeometry(), arr = new Float32Array(pos.length * 3);
        pos.forEach((p, k) => arr.set([p[0], p[1] + dy, p[2]], 3 * k));
        g.setAttribute("position", new THREE.BufferAttribute(arr, 3));
        const idx = []; for (let i = 0; i < N; i++) { const a = 2 * i; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
        g.setIndex(idx); g.computeVertexNormals();
        const m = new THREE.Mesh(g, mat ?? new THREE.MeshStandardMaterial({ color: hex, roughness: 0.9, side: THREE.DoubleSide })); root.add(m);
      };
      slab(0.02, 0x3a3b40); slab(-F.thick, 0x8f8c85);
      // the slab's two side faces and parapets
      for (const r of [L.R - L.w / 2, L.R + L.w / 2]) for (let i = 0; i < N; i++) {
        const a0 = Math.PI / 2 + (i / N) * (Math.PI / 2), a1 = Math.PI / 2 + ((i + 1) / N) * (Math.PI / 2);
        const p0 = { x: L.cx + Math.cos(a0) * r, y: top[i], z: L.cz + Math.sin(a0) * r }, p1 = { x: L.cx + Math.cos(a1) * r, y: top[i + 1], z: L.cz + Math.sin(a1) * r };
        const len = Math.hypot(p1.x - p0.x, p1.z - p0.z) + 0.05, ang = Math.atan2(p1.z - p0.z, p1.x - p0.x), pitch = Math.atan2(p1.y - p0.y, len);
        add("std", xf(new THREE.BoxGeometry(len, F.thick + 1.0, 0.35), (p0.x + p1.x) / 2, (p0.y + p1.y) / 2 - F.thick / 2 + 0.5, (p0.z + p1.z) / 2, 0, -ang, pitch), 0xb8b4aa);
      }
      for (const c of flyoverColumns()) boxX("std", c.x - 1.1, c.x + 1.1, 0, c.h, c.z - 1.1, c.z + 1.1, 0xa9a69e);
      void pieces;
    }
    // landscaped verges along the freeways (ivy and dry grass where the first row of lots would be)
    const ivy = new THREE.MeshStandardMaterial({ color: night ? 0x26331f : 0x4a5e34, roughness: 1, ...over(3) });
    const verge = (x0, x1, z0, z1) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), ivy); m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, 0.12, (z0 + z1) / 2); root.add(m); };
    for (let x = -160; x < F.ewX1; x += GRID.avenue.spacing) for (const s of [-1, 1]) verge(x + GRID.avenue.width / 2, x + GRID.avenue.spacing - GRID.avenue.width / 2, s > 0 ? F.ewZ + half + 0.2 : F.ewZ - half - 20, s > 0 ? F.ewZ + half + 20 : F.ewZ - half - 0.2);
    for (let z = Math.floor((F.nsZ0 - F.rampLen) / GRID.street.spacing) * GRID.street.spacing; z < F.nsZ1; z += GRID.street.spacing) for (const s of [-1, 1]) verge(s > 0 ? F.nsX + half + 0.2 : F.nsX - half - 20, s > 0 ? F.nsX + half + 20 : F.nsX - half - 0.2, z + GRID.street.width / 2, z + GRID.street.spacing - GRID.street.width / 2);
    const signTex = canvasTex(512, 256, (g, w, h) => {
      g.fillStyle = "#0f6b3a"; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 18); g.fill(); g.strokeStyle = "#ffffff"; g.lineWidth = 6; g.stroke();
      g.fillStyle = "#ffffff"; g.font = '700 70px "Plex Cond", sans-serif'; g.textAlign = "center"; g.fillText("10  WEST", w / 2, 100); g.font = '600 56px "Plex Cond", sans-serif'; g.fillText("Santa Monica", w / 2, 190);
    });
    // mounted flat on the outside of the parapet (nothing hangs over the lanes)
    panel(signTex, 7, 3.5, 140, F.ewY + F.thick + 0.2, F.ewZ + half + 0.25, 0, { glow: false });
    // traffic on both decks: headlights one way, tail lights the other
    const lanes = [];
    for (const [k, off] of [-4.8, -1.6, 1.6, 4.8].entries()) {
      lanes.push({ ax: "x", a: F.ewX0 - F.rampLen, b: F.ewX1, c: F.ewZ + off, y: F.ewY + F.thick, dir: k < 2 ? 1 : -1 });
      lanes.push({ ax: "z", a: F.nsZ0 - F.rampLen, b: F.nsZ1, c: F.nsX + off, y: F.nsY + F.thick, dir: k < 2 ? -1 : 1 });
    }
    // the inbound lanes are a jam (bumper to bumper, crawling), the outbound ones flow
    const jam = (ln) => (ln.ax === "x" ? ln.dir > 0 : ln.dir < 0);
    const fleet = [];
    for (const ln of lanes) {
      const L = ln.b - ln.a, n = jam(ln) ? (low ? 30 : 64) : (low ? 4 : 8);
      for (let k = 0; k < n; k++) fleet.push({ lane: ln, s: jam(ln) ? (k + 0.3 * Math.sin(k * 7.3)) / n : ((k * 37) % 100) / 100 + k / n, v: jam(ln) ? 2.2 + (k % 3) * 0.3 : 22 + (k % 5) * 2.2, L });
    }
    const nCars = fleet.length;
    const carGeo = mergeGeos(THREE, [paint(new THREE.BoxGeometry(1.9, 0.75, 4.4).translate(0, 0.55, 0), 0xffffff), paint(new THREE.BoxGeometry(1.6, 0.6, 2.1).translate(0, 1.2, -0.2), 0xffffff)]);
    const cars = new THREE.InstancedMesh(carGeo, new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.5 }), nCars);
    const palette = [0xd8d8d8, 0x222428, 0x8e1b1b, 0x1f3f7a, 0xb0b5ba, 0xe0c24a, 0x2f6b4f];
    for (let k = 0; k < nCars; k++) cars.setColorAt(k, new THREE.Color(palette[(k * 5) % palette.length]));
    cars.frustumCulled = false; root.add(cars);
    const head = lights(Array.from({ length: nCars }, () => [0, -50, 0]), 0xfff1c8, night ? 2.6 : 1);
    const tail = lights(Array.from({ length: nCars }, () => [0, -50, 0]), 0xff2a1a, night ? 2.2 : 1);
    const hp = head.geo.attributes.position.array, tp = tail.geo.attributes.position.array;
    updaters.push((dt) => {
      fleet.forEach((c, k) => {
        const L = c.L;
        c.s = (c.s + (c.v * dt) / L) % 1;
        const u = c.lane.dir > 0 ? c.s : 1 - c.s, along = c.lane.a + u * L;
        // on a ramp the car follows the slope down to the street
        let y = c.lane.y;
        const r0 = c.lane.ax === "x" ? F.ewX0 : F.nsZ0;
        if (along < r0) y = Math.max(0.07, c.lane.y * (1 - (r0 - along) / F.rampLen));
        const x = c.lane.ax === "x" ? along : c.lane.c, z = c.lane.ax === "x" ? c.lane.c : along;
        const rot = c.lane.ax === "x" ? (c.lane.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (c.lane.dir > 0 ? 0 : Math.PI);
        Q.setFromAxisAngle(V.set(0, 1, 0), rot);
        cars.setMatrixAt(k, M4.compose(V.set(x, y, z), Q, S.set(1, 1, 1)));
        const fx = Math.sin(rot), fz = Math.cos(rot);
        hp[3 * k] = x + fx * 2.3; hp[3 * k + 1] = y + 0.6; hp[3 * k + 2] = z + fz * 2.3;
        tp[3 * k] = x - fx * 2.3; tp[3 * k + 1] = y + 0.7; tp[3 * k + 2] = z - fz * 2.3;
      });
      cars.instanceMatrix.needsUpdate = true; head.geo.attributes.position.needsUpdate = true; tail.geo.attributes.position.needsUpdate = true;
    });
  }

  // ================================================================ the hills
  {
    // a height field of the pyramid faces (exactly the solid at every vertex)
    const x0 = -760, x1 = 760, z0 = -1000, z1 = -385, step = low ? 6 : 4;
    const nx = Math.round((x1 - x0) / step) + 1, nz = Math.round((z1 - z0) / step) + 1;
    const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3);
    const h = new Float32Array(nx * nz);
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const noise = (x, z) => Math.sin(x * 0.045 + z * 0.02) * Math.cos(z * 0.06 - x * 0.013) + 0.5 * Math.sin(x * 0.13 + z * 0.11);
    // chaparral: olive scrub, dry gold grass on the low slopes, grey-brown rock up high
    const scrub = new THREE.Color(0x56603a), grass = new THREE.Color(0x8d8352), rock = new THREE.Color(0x7c6f60), shade = new THREE.Color(0x2f3a24);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + i * step, z = z0 + j * step, k = j * nx + i;
      const y = hillHeight(x, z);
      h[k] = y;
      // drawn up to 1.2 m below the solid face (never above it), so the flat faces break up;
      // a drone may stop up to that much above the drawn ground, never sink into it
      const n = noise(x, z), dip = (0.5 + 0.5 * Math.sin(x * 0.21 + Math.cos(z * 0.17) * 2)) * Math.min(1.2, y * 0.25);
      pos[3 * k] = x; pos[3 * k + 1] = y > 0 ? y - dip : -0.2; pos[3 * k + 2] = z;
      const hr = Math.min(1, y / 90);
      C.copy(grass).lerp(scrub, Math.min(1, 0.35 + y / 25)).lerp(rock, Math.max(0, hr - 0.45) * 1.4);
      C.lerp(shade, Math.max(0, -n) * 0.55).multiplyScalar(0.8 + rnd() * 0.25);
      col[3 * k] = C.r; col[3 * k + 1] = C.g; col[3 * k + 2] = C.b;
    }
    const idx = [];
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      if (h[a] <= 0 && h[b] <= 0 && h[c] <= 0 && h[d] <= 0) continue;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const hills = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: false }));
    hills.receiveShadow = true;
    root.add(hills);
    // the valley floors between the hills (no lots are built north of the Boulevard)
    const floor = new THREE.MeshStandardMaterial({ color: 0x4a4f33, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    for (const [ax, bx, az, bz] of [[COAST.beachEast, 760, COAST.north, HILLS_EDGE], [COAST.shore, 760, -1000, COAST.north]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(bx - ax, bz - az), floor);
      m.rotation.x = -Math.PI / 2; m.position.set((ax + bx) / 2, 0.1, (az + bz) / 2); root.add(m);
    }
    // house lights scattered on the lower slopes, a few on the ridges
    const hl = [];
    for (let k = 0; k < (low ? 160 : 380); k++) {
      const x = x0 + rnd() * (x1 - x0), z = -500 - rnd() * 260, y = hillHeight(x, z);
      if (y < 3 || y > 70 || Math.abs(x) < 70 && z > -560) continue;     // keep the sign's slope dark
      hl.push([x, y + 1.5, z]);
    }
    lights(hl, 0xffc47a, night ? 2.6 : 0);
    // fire roads along the ridges: pale dashes on the surface (thin, flat)
    // Mount Lee's radio masts with red lights
    const M = MT_LEE, ml = [];
    for (const dx of [-6, 6]) {
      const top = M.h + M.mast - Math.abs(dx) * 0.3;
      for (let y = M.h - 4; y < top; y += 3) {
        for (const [a, b] of [[-0.45, -0.45], [0.45, 0.45]]) bar("metal", { x: M.x + dx + a, y, z: M.z + b }, { x: M.x + dx - a, y: y + 3, z: M.z - b }, 0.08, 0xb8bcc2, 4);
      }
      for (const [a, b] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) bar("metal", { x: M.x + dx + a, y: M.h - 4, z: M.z + b }, { x: M.x + dx + a * 0.3, y: top, z: M.z + b * 0.3 }, 0.12, 0xb8bcc2, 4);
      ml.push([M.x + dx, top + 0.3, M.z], [M.x + dx, M.h + M.mast * 0.5, M.z]);
    }
    const red = lights(ml, 0xff2a1a, night ? 7 : 3);
    updaters.push((dt, t) => { red.mat.opacity = Math.sin(t * 2.2) > 0 ? 1 : 0.12; });
  }

  // ================================================================ HOLLYWOOD
  {
    const white = night ? 0xe8e6e0 : 0xf4f2ec;
    const glowKey = "sign";
    for (const l of letterLayout()) {
      const zf = l.z, zb = l.zb, zp = zf - SIGN.panel;
      // panels: the straight strokes as boxes, the slanted ones as turned bars (their solids are stair steps round them)
      const straight = l.bars ? l.rects.filter((r) => !isStairRect(l, r)) : l.rects;
      for (const [u, v, w, hh] of straight) boxX(glowKey, l.x0 + u, l.x0 + u + w, l.base + v, l.base + v + hh, zp, zf, white);
      for (const [u0, v0, u1, v1, w] of l.bars ?? []) {
        const len = Math.hypot(u1 - u0, v1 - v0), ang = Math.atan2(v1 - v0, u1 - u0);
        add(glowKey, xf(new THREE.BoxGeometry(len + w * 0.6, w, SIGN.panel), l.x0 + (u0 + u1) / 2, l.base + (v0 + v1) / 2, (zp + zf) / 2, 0, 0, ang), white);
      }
      // the steel frame behind: posts and braces inside the solid's depth
      for (let u = 0.6; u < l.W; u += 2.2) {
        bar("metal", { x: l.x0 + u, y: l.base - 0.5, z: zb + 0.3 }, { x: l.x0 + u, y: l.base + SIGN.H - 0.6, z: zb + 0.3 }, 0.16, 0x4a4d52, 4);
        bar("metal", { x: l.x0 + u, y: l.base, z: zb + 0.3 }, { x: l.x0 + u, y: l.base + SIGN.H * 0.6, z: zp - 0.05 }, 0.1, 0x4a4d52, 4);
      }
      boxX("metal", l.x0 + 0.3, l.x0 + l.W - 0.3, l.base + 4, l.base + 4.15, zb + 0.22, zb + 0.38, 0x4a4d52);
      boxX("metal", l.x0 + 0.3, l.x0 + l.W - 0.3, l.base + 9, l.base + 9.15, zb + 0.22, zb + 0.38, 0x4a4d52);
    }
    // floodlights at the foot of the letters (artistic licence: the real sign is lit only on special nights)
    const fl = [];
    for (const l of letterLayout()) for (let u = 2; u < l.W - 1; u += 4) fl.push([l.x0 + u, l.base + 0.4, l.z + 2.5]);
    lights(fl, 0xfff2d8, night ? 5 : 0);
  }

  // ================================================================ the observatory
  {
    const O = OBSERVATORY, T = O.terrace;
    const stone = 0x77705f, white = 0xece8de, copper = 0x5f8f7e;
    boxX("std", O.x - 33, O.x + 33, 0, T, O.z - 16, O.z + 16, stone);
    boxX("std", O.x - 33.3, O.x + 33.3, T, T + 1.0, O.z - 16.3, O.z + 16.3, 0xd8d2c2);        // balustrade
    boxX("std", O.x - 32, O.x + 32, T + 0.02, T + 0.1, O.z + 2, O.z + 15, 0x4f6a3e);           // the lawn
    boxX("std", O.x - 22, O.x + 22, T, T + 8, O.z - 9, O.z + 1, white);
    boxX("glow", O.x - 20, O.x + 20, T + 1.5, T + 5.5, O.z + 1.02, O.z + 1.06, night ? 0xffd9a0 : 0x9aa4ad);
    boxX("std", O.x - 7, O.x + 7, T, T + 11, O.z - 13, O.z + 1, white);
    const dome = (x, z, y, r) => add("metal", xf(new THREE.SphereGeometry(r, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), x, y, z), copper);
    dome(O.x, O.z - 6, T + 11, 6.6);
    for (const s of [-1, 1]) { boxX("std", O.x + s * 21 - 4, O.x + s * 21 + 4, T, T + 10, O.z - 8, O.z, white); dome(O.x + s * 21, O.z - 4, T + 10, 3.7); }
    add("std", xf(new THREE.CylinderGeometry(0.4, 0.8, 11, 6), O.x, T + 5.5, O.z + 10), 0xd8d2c2);
    const ol = [];
    for (let k = 0; k < 24; k++) ol.push([O.x - 32 + (64 * k) / 23, T + 1.3, O.z + 16.5]);
    lights(ol, 0xfff0c8, night ? 2.4 : 0);
    lights([[O.x, T + 18, O.z - 6]], 0xbfe0ff, night ? 26 : 0).mat.opacity = 0.35;
  }

  // ================================================================ lifeguard HQ and the villa
  {
    const h1 = LA_STOPS.h1;
    panel(neonText("LIFEGUARD", { color: "#ffd84a", w: 512, h: 128, font: 90 }), 8, 2, h1.x + 11.08, h1.roof - 2, h1.z, Math.PI / 2);
    boxX("std", h1.x - 11.1, h1.x + 11.1, h1.roof - 3.6, h1.roof - 3.3, h1.z - 11.1, h1.z + 11.1, 0x2f6fb8);
    const h3 = LA_STOPS.h3, ll = [];
    for (let k = 0; k < 16; k++) ll.push([h3.x - 10 + (20 * k) / 15, h3.roof + 0.4, h3.z + 11.2]);
    lights(ll, 0xffe0a8, night ? 1.2 : 0);
  }


  // ================================================================ lights, camera, action
  {
    const K = CLAPPER;
    for (const s of [-1, 1]) boxX("std", K.x + s * K.span / 2 - K.leg / 2, K.x + s * K.span / 2 + K.leg / 2, 0, K.y0, K.z - 0.4, K.z + 0.4, 0x1c1c20);
    boxX("std", K.x - K.span / 2 - 1, K.x + K.span / 2 + 1, K.y0, K.slate, K.z - 0.4, K.z + 0.4, 0x111114);
    const slate = canvasTex(1024, 160, (g, w, h) => {
      g.fillStyle = "#111114"; g.fillRect(0, 0, w, h);
      g.strokeStyle = "#f4f4f0"; g.lineWidth = 4; g.strokeRect(10, 10, w - 20, h - 20);
      g.beginPath(); g.moveTo(w * 0.34, 10); g.lineTo(w * 0.34, h - 10); g.moveTo(w * 0.66, 10); g.lineTo(w * 0.66, h - 10); g.stroke();
      g.fillStyle = "#f4f4f0"; g.font = '700 70px "Plex Cond", sans-serif'; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("LIGHTS", w * 0.17, h / 2 + 4); g.fillText("CAMERA", w / 2, h / 2 + 4); g.fillStyle = "#ffd24a"; g.fillText("ACTION!", w * 0.83, h / 2 + 4);
    });
    for (const s of [-1, 1]) panel(slate, K.span + 1.6, K.slate - K.y0 - 0.2, K.x, (K.y0 + K.slate) / 2, K.z + s * 0.42, s > 0 ? 0 : Math.PI);
    // the clapper stick: black and white diagonal stripes, hinged at the west end, opened a little
    const stripes = canvasTex(512, 64, (g, w, h) => { g.fillStyle = "#111114"; g.fillRect(0, 0, w, h); g.fillStyle = "#f4f4f0"; for (let x = -h; x < w; x += 64) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 32, h); g.lineTo(x + 32 + h, 0); g.lineTo(x + h, 0); g.closePath(); g.fill(); } });
    const st = clapperStick(), xA = st[0].x - st[0].w / 2, xB = st[st.length - 1].x + st[st.length - 1].w / 2;
    const yA = st[0].y0, yB = st[st.length - 1].h - 0.9, len = Math.hypot(xB - xA, yB - yA);
    const stick = new THREE.Mesh(new THREE.BoxGeometry(len, 0.86, 0.78), new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.6 }));
    stick.position.set((xA + xB) / 2, (yA + yB) / 2 + 0.43, K.z); stick.rotation.z = Math.atan2(yB - yA, xB - xA);
    root.add(stick);
    // studio lights on the legs pointing at the street
    lights([[K.x - K.span / 2, K.y0 - 1, K.z + 0.6], [K.x + K.span / 2, K.y0 - 1, K.z + 0.6], [K.x - K.span / 2, K.y0 - 1, K.z - 0.6], [K.x + K.span / 2, K.y0 - 1, K.z - 0.6]], 0xfff4dc, night ? 6 : 2);
  }

  // ================================================================ the premiere: red carpet, velvet ropes, flashbulbs
  {
    const Pc = PALACE;
    boxX("std", Pc.x - 3, Pc.x + 3, 0.1, 0.18, Pc.z + 9, Pc.z + 34, 0xb3121e);
    for (const s of [-1, 1]) for (let z = Pc.z + 11; z < Pc.z + 34; z += 3.2) {
      boxX("metal", Pc.x + s * 3.6 - 0.06, Pc.x + s * 3.6 + 0.06, 0.1, 1.05, z - 0.06, z + 0.06, 0xd8b45a);
      if (z + 3.2 < Pc.z + 34) bar("std", { x: Pc.x + s * 3.6, y: 0.95, z }, { x: Pc.x + s * 3.6, y: 0.95, z: z + 3.2 }, 0.09, 0x7a0f1a, 5);
    }
    // the photographers' flashes popping along the ropes
    const fp = [];
    for (let k = 0; k < 24; k++) fp.push([Pc.x + (k % 2 ? 5 : -5) + (k % 3) * 0.6, 1.7, Pc.z + 12 + (k * 1.2)]);
    const flash = lights(fp, 0xffffff, night ? 3.5 : 1.5);
    const fl = new Float32Array(fp.length);
    updaters.push((dt) => {
      for (let k = 0; k < fp.length; k++) {
        if (fl[k] <= 0 && Math.random() < dt * 0.9) fl[k] = 1;
        const b = Math.max(0, fl[k]); fl[k] -= dt * 7;
        flash.col[3 * k] = flash.col[3 * k + 1] = flash.col[3 * k + 2] = b;
      }
      flash.geo.attributes.color.needsUpdate = true;
    });
  }

  // ================================================================ Venice skate park, surfers
  {
    const Sk = SKATE;
    boxX("std", Sk.x - Sk.w / 2, Sk.x + Sk.w / 2, 0, 0.4, Sk.z - Sk.d / 2, Sk.z + Sk.d / 2, 0x8f8b84);
    // painted bowls (flat) and two quarter-pipes, the fun box
    for (const [dz, r] of [[-6, 5], [7, 4]]) add("std", xf(new THREE.RingGeometry(r - 0.5, r, 32).rotateX(-Math.PI / 2), Sk.x, 0.42, Sk.z + dz), 0x5d5a55);
    for (const s of [-1, 1]) {
      add("std", xf(new THREE.BoxGeometry(Sk.w - 4, 1.4, 3), Sk.x, 0.7, Sk.z + s * (Sk.d / 2 - 2)), 0xa8a39a);
      boxX("metal", Sk.x - Sk.w / 2 + 2, Sk.x + Sk.w / 2 - 2, 1.4, 1.5, Sk.z + s * (Sk.d / 2 - 2) - s * 1.45 - 0.05, Sk.z + s * (Sk.d / 2 - 2) - s * 1.45 + 0.05, 0xd0d4d8);
    }
    boxX("std", Sk.x - 2.5, Sk.x + 2.5, 0, 0.7, Sk.z - 1.5, Sk.z + 1.5, 0xb0aaa0);
    // graffiti on the quarter-pipes' backs
    const graf = canvasTex(512, 64, (g, w, h) => { const cs = ["#ff4fa0", "#5adfff", "#ffd25a", "#7bff8a", "#c38bff"]; for (let k = 0; k < 26; k++) { g.fillStyle = cs[k % 5]; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 10 + Math.random() * 30, 6 + Math.random() * 14, Math.random() * 3, 0, 7); g.fill(); } g.font = '700 44px "Plex Cond", sans-serif'; g.fillStyle = "#111"; g.fillText("VENICE", 160, 46); });
    for (const s of [-1, 1]) panel(graf, Sk.w - 4.2, 1.3, Sk.x, 0.72, Sk.z + s * (Sk.d / 2 - 0.48), s > 0 ? 0 : Math.PI, { glow: false });
    lights([[Sk.x - Sk.w / 2, 7, Sk.z - Sk.d / 2], [Sk.x + Sk.w / 2, 7, Sk.z + Sk.d / 2]], 0xfff0d0, night ? 7 : 0);
    for (const [x, z] of [[Sk.x - Sk.w / 2, Sk.z - Sk.d / 2], [Sk.x + Sk.w / 2, Sk.z + Sk.d / 2]]) boxX("metal", x - 0.12, x + 0.12, 0, 7, z - 0.12, z + 0.12, 0x5a5f66);
    // surfers riding the white water in
    const n = low ? 3 : 6;
    const boardG = paint(new THREE.CapsuleGeometry(0.28, 1.6, 4, 8).rotateZ(Math.PI / 2).scale(1, 0.3, 1).translate(0, 0.15, 0), 0xffffff);
    const bodyG = paint(new THREE.CapsuleGeometry(0.2, 0.9, 4, 8).translate(0, 0.95, 0), 0x1a1a1e);
    const boards = new THREE.InstancedMesh(boardG, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), n);
    const bodies = new THREE.InstancedMesh(bodyG, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), n);
    const bc = [0xf2c43a, 0xe2572e, 0x2fb0c8, 0xf2f0e6, 0x8fe08a, 0xf08ab0];
    for (let k = 0; k < n; k++) boards.setColorAt(k, new THREE.Color(bc[k % bc.length]));
    boards.frustumCulled = bodies.frustumCulled = false;
    root.add(boards, bodies);
    const surf = Array.from({ length: n }, (_, k) => ({ z: -380 + k * 130 + (k % 2) * 40, ph: k / n }));
    updaters.push((dt, t) => {
      surf.forEach((s, k) => {
        const u = (t * 0.09 + s.ph) % 1;
        const x = shore - 34 + u * 32, y = u < 0.92 ? 0.15 : -2;           // they drop off before the sand
        Q.setFromAxisAngle(V.set(0, 1, 0), Math.PI / 2 + Math.sin(t * 0.7 + k) * 0.4);
        M4.compose(V.set(x, y, s.z + Math.sin(t * 0.5 + k) * 6), Q, S.set(1, 1, 1));
        boards.setMatrixAt(k, M4); bodies.setMatrixAt(k, M4);
      });
      boards.instanceMatrix.needsUpdate = bodies.instanceMatrix.needsUpdate = true;
    });
  }

  // ================================================================ the giant taco on the pier
  {
    const Tc = TACO;
    // the shell: a half disc, golden, with a darker rim; fillings along the open top edge
    const shell = new THREE.CylinderGeometry(Tc.r, Tc.r, Tc.t, 28, 1, false, 0, Math.PI);
    shell.rotateZ(Math.PI / 2);              // axis along x, flat side down
    add("std", xf(shell, Tc.x, Tc.y, Tc.z, 0, 0, 0, 1, 1, 1), 0xe0a83a);
    // the fillings peek out of the top as a band just inside the curved edge
    const fill = new THREE.CylinderGeometry(Tc.r - 0.15, Tc.r - 0.15, Tc.t + 0.2, 28, 1, true, 0.25, Math.PI - 0.5);
    fill.rotateZ(Math.PI / 2);
    add("std", xf(fill.clone(), Tc.x, Tc.y, Tc.z, 0, 0, 0, 1, 0.97, 0.97), 0x5fae3a);
    for (let k = 0; k < 10; k++) { const a = 0.35 + (k / 9) * (Math.PI - 0.7); add("std", xf(new THREE.SphereGeometry(0.35, 8, 6), Tc.x + (k % 2 ? 0.9 : -0.9), Tc.y + Math.sin(a) * (Tc.r - 0.25), Tc.z + Math.cos(a) * (Tc.r - 0.25)), k % 3 ? 0xd8322a : 0xf4e6a0); }
  }

  // ================================================================ USC
  // (the campus by the freeways: see USC above; every piece is drawn on
  // its solid's numbers)
  {
    const U = USC, mx = U.mall.x;
    const CARD = 0x990000, GOLD = 0xffcc00, BRICK = 0x9c3f2c, STONE = 0xd9ccb0, TILE = 0xb0502c;
    const rng = (() => { let sd = 1880; return () => ((sd = (sd * 16807) % 2147483647) / 2147483647); })();
    // ground: lawns, the brick-paved walk, Tommy's round plaza
    const lawnM = new THREE.MeshStandardMaterial({ color: night ? 0x22361f : 0x4f7a3c, roughness: 1, ...over(3) });
    { const m = new THREE.Mesh(new THREE.PlaneGeometry(U.x1 - U.x0, U.z1 - U.z0), lawnM); m.rotation.x = -Math.PI / 2; m.position.set((U.x0 + U.x1) / 2, 0.1, (U.z0 + U.z1) / 2); root.add(m); }
    const paver = canvasTex(64, 64, (g, w, h) => { g.fillStyle = "#a35a45"; g.fillRect(0, 0, w, h); g.strokeStyle = "rgba(40,20,15,0.45)"; g.lineWidth = 2; for (let y = 0; y < h; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); for (let x = (y / 16) % 2 ? 0 : 16; x < w; x += 32) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 16); g.stroke(); } } });
    paver.wrapS = paver.wrapT = THREE.RepeatWrapping;
    const walk = (x0, x1, z0, z1) => { const t = paver.clone(); t.needsUpdate = true; t.repeat.set((x1 - x0) / 4, (z1 - z0) / 4); const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, ...over(5) })); m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, 0.13, (z0 + z1) / 2); root.add(m); };
    walk(mx - U.mall.w / 2, mx + U.mall.w / 2, U.z0 - 7, U.z1);
    walk(U.doheny.x1, mx - U.mall.w / 2, 120, 128); walk(U.viterbi.x1, mx - U.mall.w / 2, 248, 256); walk(mx + U.mall.w / 2, U.bovard.x0, 180, 188); walk(mx + U.mall.w / 2, U.vkc.x0, 110, 118);
    { const t = paver.clone(); t.needsUpdate = true; t.repeat.set(7, 7); const m = new THREE.Mesh(new THREE.CircleGeometry(U.tommy.plaza, 48), new THREE.MeshStandardMaterial({ map: t, color: 0xe6d2b8, roughness: 0.95, ...over(6) })); m.rotation.x = -Math.PI / 2; m.position.set(U.tommy.x, 0.14, U.tommy.z); root.add(m); }

    // facades: red brick with arched windows (Doheny, Bovard, VKC) and a
    // brick-and-glass grid (the engineering building); one tile is a 4 m
    // bay by a 4.5 m storey, lit at random like the town's windows
    const facade = (kind) => {
      const W = 512, H = 512, bays = 4, rows = 4, cw = W / bays, ch = H / rows;
      const lit = [];
      for (let k = 0; k < bays * rows; k++) lit.push(rng() < 0.72);
      const draw = (glowOnly) => (g) => {
        g.fillStyle = glowOnly ? "#000" : kind === "grid" ? "#b4644e" : "#9c3f2c"; g.fillRect(0, 0, W, H);
        if (!glowOnly) { g.strokeStyle = "rgba(60,20,12,0.35)"; g.lineWidth = 1; for (let y = 0; y < H; y += 8) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); } }
        for (let r = 0; r < rows; r++) for (let c = 0; c < bays; c++) {
          const x = c * cw, y = r * ch, on = lit[r * bays + c];
          if (kind === "grid") {
            if (!glowOnly) { g.fillStyle = "#e3d8c4"; g.fillRect(x, y + ch - 14, cw, 14); g.fillRect(x, y, 10, ch); }
            g.fillStyle = glowOnly ? (on ? "#ffe2a0" : "#000") : (on ? "#ffd98a" : "#2a3340");
            g.fillRect(x + 16, y + 14, cw - 26, ch - 38);
            if (!glowOnly) { g.fillStyle = "#3b4048"; g.fillRect(x + 16 + (cw - 26) / 2 - 2, y + 14, 4, ch - 38); }
          } else {
            const wx = x + cw * 0.28, ww = cw * 0.44, wy = y + ch * 0.22, wh = ch * 0.6;
            if (!glowOnly) { g.fillStyle = "#e3d6bb"; g.fillRect(wx - 6, wy + wh, ww + 12, 8); g.beginPath(); g.arc(wx + ww / 2, wy + ww / 2, ww / 2 + 6, Math.PI, 0); g.lineTo(wx + ww + 6, wy + wh); g.lineTo(wx - 6, wy + wh); g.fill(); }
            g.fillStyle = glowOnly ? (on ? "#ffd88a" : "#000") : (on ? "#ffcf78" : "#2b2a33");
            g.beginPath(); g.arc(wx + ww / 2, wy + ww / 2, ww / 2, Math.PI, 0); g.lineTo(wx + ww, wy + wh); g.lineTo(wx, wy + wh); g.fill();
            if (!glowOnly) { g.strokeStyle = "#5a4a3a"; g.lineWidth = 3; g.beginPath(); g.moveTo(wx + ww / 2, wy); g.lineTo(wx + ww / 2, wy + wh); g.moveTo(wx, wy + wh * 0.55); g.lineTo(wx + ww, wy + wh * 0.55); g.stroke(); }
          }
          if (!glowOnly && kind !== "grid" && r === rows - 1) { g.fillStyle = "#d9ccb0"; g.fillRect(x, y + ch - 6, cw, 6); }
        }
      };
      const map = canvasTex(W, H, draw(false)), em = canvasTex(W, H, draw(true));
      for (const t of [map, em]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
      return new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: night ? 1.2 : 0.15, roughness: 0.85 });
    };
    const brickMat = facade("arch"), gridMat = facade("grid");
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x5b4b45, roughness: 0.95 });
    // a hall: a box whose side faces are tiled by the facade (16 m and 18 m per tile), the top plain
    const hall = (x0, x1, z0, z1, y0, y1, mat, top = roofMat) => {
      const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, (Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i)) / 16, (p.getY(i) - y0) / 18);
      const m = new THREE.Mesh(g, [mat, mat, top, top, mat, mat]); m.castShadow = m.receiveShadow = true; root.add(m); return m;
    };
    // a hip roof (a four-sided pyramid frustum) over x0..x1, z0..z1
    const hipRoof = (x0, x1, z0, z1, y0, y1, hex = TILE) => {
      const g = new THREE.CylinderGeometry(Math.SQRT1_2 * 0.35, Math.SQRT1_2, 1, 4, 1); g.rotateY(Math.PI / 4);
      g.scale(x1 - x0 + 1.2, y1 - y0, z1 - z0 + 1.2); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      add("std", g, hex);
    };
    const cornice = (x0, x1, z0, z1, y, hex = STONE) => boxX("std", x0 - 0.5, x1 + 0.5, y - 0.6, y, z0 - 0.5, z1 + 0.5, hex);

    // ---- the gate on the street: brick pillars with gold lanterns, the cardinal beam
    {
      const G = U.gate;
      for (const sd of [-1, 1]) {
        const x = mx + sd * G.half;
        boxX("std", x - G.pillar / 2, x + G.pillar / 2, 0, G.h, G.z - G.pillar / 2, G.z + G.pillar / 2, BRICK);
        for (const yy of [1.2, G.y0 - 0.4]) boxX("std", x - G.pillar / 2 - 0.15, x + G.pillar / 2 + 0.15, yy - 0.4, yy, G.z - G.pillar / 2 - 0.15, G.z + G.pillar / 2 + 0.15, STONE);
        boxX("std", x - G.pillar / 2 - 0.3, x + G.pillar / 2 + 0.3, G.h, G.h + 0.5, G.z - G.pillar / 2 - 0.3, G.z + G.pillar / 2 + 0.3, STONE);
        add("glow", xf(new THREE.SphereGeometry(0.45, 12, 8), x, G.h + 0.8, G.z), GOLD);
      }
      boxX("std", mx - G.half, mx + G.half, G.y0, G.h, G.z - G.d / 2, G.z + G.d / 2, CARD);
      boxX("std", mx - G.half, mx + G.half, G.h - 0.25, G.h, G.z - G.d / 2 - 0.08, G.z + G.d / 2 + 0.08, GOLD);
      boxX("std", mx - G.half, mx + G.half, G.y0, G.y0 + 0.25, G.z - G.d / 2 - 0.08, G.z + G.d / 2 + 0.08, GOLD);
      const usc = canvasTex(1024, 192, (g, w, h) => {
        g.fillStyle = "#990000"; g.fillRect(0, 0, w, h);
        g.font = '700 150px "Plex Cond", sans-serif'; g.textAlign = "center"; g.textBaseline = "middle";
        g.shadowColor = "#ffcc00"; g.shadowBlur = 16; g.fillStyle = "#ffcc00"; g.fillText("USC", w * 0.3, h / 2 + 6);
        g.font = '700 74px "Plex Cond", sans-serif'; g.shadowBlur = 8; g.fillText("FIGHT ON!", w * 0.72, h / 2 + 4);
      });
      for (const sd of [-1, 1]) panel(usc, 2 * G.half - 1, G.h - G.y0 - 0.6, mx, (G.y0 + G.h) / 2, G.z + sd * (G.d / 2 + 0.05), sd > 0 ? 0 : Math.PI);
    }

    // ---- Doheny Memorial Library
    {
      const D = U.doheny, L = D.lantern;
      hall(D.x0, D.x1, D.z0, D.z1, 0, D.wall, brickMat);
      cornice(D.x0, D.x1, D.z0, D.z1, D.wall);
      boxX("std", D.x0 - 0.4, D.x1 + 0.4, 0, 1.6, D.z0 - 0.4, D.z1 + 0.4, STONE);              // stone base course
      hipRoof(D.x0, D.x1, D.z0, D.z1, D.wall, D.h);
      // the entrance on the walk: a tall stone portal with a gold-lit arch
      const ex = D.x1, ez = (D.z0 + D.z1) / 2;
      boxX("std", ex, ex + 1.4, 0, 14, ez - 6, ez + 6, STONE);
      const arch = canvasTex(128, 256, (g, w, h) => { g.fillStyle = "#1a1210"; g.fillRect(0, 0, w, h); g.fillStyle = "#ffcf78"; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 8, Math.PI, 0); g.lineTo(w - 8, h); g.lineTo(8, h); g.fill(); g.strokeStyle = "#5a3a20"; g.lineWidth = 6; for (let k = 1; k < 4; k++) { g.beginPath(); g.moveTo(8 + (k * (w - 16)) / 4, 40); g.lineTo(8 + (k * (w - 16)) / 4, h); g.stroke(); } for (let y = 90; y < h; y += 50) { g.beginPath(); g.moveTo(8, y); g.lineTo(w - 8, y); g.stroke(); } });
      panel(arch, 6, 11.5, ex + 1.45, 5.9, ez, Math.PI / 2);
      // the octagonal lantern on the roof: arched lights all round, a tiled cap and a gold finial
      const oct = new THREE.CylinderGeometry(L.r - 0.4, L.r, L.h - 4 - D.wall, 8, 1); oct.rotateY(Math.PI / 8); oct.translate(L.x, (D.wall + L.h - 4) / 2, L.z);
      { const p = oct.attributes.position, uv = oct.attributes.uv; for (let i = 0; i < p.count; i++) uv.setY(i, (p.getY(i) - D.wall) / 18); }
      const om = new THREE.Mesh(oct, brickMat); om.castShadow = true; root.add(om);
      const cap = new THREE.ConeGeometry(L.r + 0.5, 4, 8); cap.rotateY(Math.PI / 8); cap.translate(L.x, L.h - 2, L.z); add("std", cap, TILE);
      add("metal", xf(new THREE.SphereGeometry(0.5, 10, 8), L.x, L.h + 0.2, L.z), GOLD);
      lights([[ex + 2.5, 13, ez - 6], [ex + 2.5, 13, ez + 6]], 0xffd27a, night ? 5 : 1.5);
      const nameT = canvasTex(1024, 96, (g, w, h) => { g.fillStyle = "#d9ccb0"; g.fillRect(0, 0, w, h); g.font = '600 62px "Plex Cond", serif'; g.fillStyle = "#4a2a1a"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("EDWARD L. DOHENY JR. MEMORIAL LIBRARY", w / 2, h / 2 + 4); });
      panel(nameT, 30, 2.8, ex + 0.05, D.wall - 2.2, ez, Math.PI / 2, { glow: false });
    }

    // ---- Von KleinSmid Center: the hall, its tower and the armillary globe
    {
      const V = U.vkc, T = V.tower;
      hall(V.x0, V.x1, V.z0, V.z1, 0, V.h, brickMat);
      cornice(V.x0, V.x1, V.z0, V.z1, V.h);
      hall(T.x0, T.x1, T.z0, T.z1, V.h, T.h - 3, brickMat);
      boxX("std", T.x0 - 0.4, T.x1 + 0.4, T.h - 3, T.h, T.z0 - 0.4, T.z1 + 0.4, STONE);
      const gx = (T.x0 + T.x1) / 2, gz = (T.z0 + T.z1) / 2, gy = T.h + V.globe + 0.6, R = V.globe;
      add("metal", xf(new THREE.CylinderGeometry(0.25, 0.25, 1.2, 8), gx, T.h + 0.6, gz), GOLD);
      for (const [rx, ry] of [[0, 0], [Math.PI / 2, 0], [Math.PI / 2, Math.PI / 2], [0.41, 0.3]]) add("metal", xf(new THREE.TorusGeometry(R, 0.14, 6, 40), gx, gy, gz, rx, ry, 0), GOLD);
      add("metal", xf(new THREE.SphereGeometry(0.7, 12, 8), gx, gy, gz), GOLD);
      lights([[gx, gy, gz]], 0xffcc55, night ? 14 : 4);
    }

    // ---- Bovard Auditorium and its tower (lit belfry, tiled pyramid cap)
    {
      const B = U.bovard, T = B.tower;
      hall(B.x0, B.x1, B.z0, B.z1, 0, B.wall, brickMat);
      cornice(B.x0, B.x1, B.z0, B.z1, B.wall);
      hipRoof(B.x0, B.x1, B.z0, B.z1, B.wall, B.h);
      hall(T.x0, T.x1, T.z0, T.z1, B.wall, T.h - 8, brickMat);
      const bx = (T.x0 + T.x1) / 2, bz = (T.z0 + T.z1) / 2, w = T.x1 - T.x0;
      // the belfry: corner piers round four tall gold-lit arches
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) boxX("std", bx + sx * (w / 2 - 1) - 1, bx + sx * (w / 2 - 1) + 1, T.h - 8, T.h, bz + sz * (w / 2 - 1) - 1, bz + sz * (w / 2 - 1) + 1, BRICK);
      boxX("glow", bx - w / 2 + 1.6, bx + w / 2 - 1.6, T.h - 7.6, T.h - 0.4, bz - w / 2 + 1.6, bz + w / 2 - 1.6, 0xffc86a);
      cornice(T.x0, T.x1, T.z0, T.z1, T.h - 8, STONE); cornice(T.x0, T.x1, T.z0, T.z1, T.h + 0.6, STONE);
      boxX("std", T.x0, T.x1, T.h, T.h + 1, T.z0, T.z1, BRICK);
      const cap = new THREE.ConeGeometry(w / Math.SQRT2 + 0.3, T.cap - T.h - 1, 4); cap.rotateY(Math.PI / 4); cap.translate(bx, (T.h + 1 + T.cap) / 2, bz); add("std", cap, TILE);
      add("metal", xf(new THREE.SphereGeometry(0.4, 10, 8), bx, T.cap + 0.2, bz), GOLD);
      lights([[bx, T.h - 4, bz]], 0xffc86a, night ? 26 : 8);
      const nameT = canvasTex(1024, 96, (g, W, H) => { g.fillStyle = "#d9ccb0"; g.fillRect(0, 0, W, H); g.font = '600 66px "Plex Cond", serif'; g.fillStyle = "#4a2a1a"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("BOVARD AUDITORIUM", W / 2, H / 2 + 4); });
      panel(nameT, 22, 2.2, B.x0 - 0.05, B.wall - 2.2, (B.z0 + B.z1) / 2, -Math.PI / 2, { glow: false });
    }

    // ---- the engineering building: "USC Viterbi · AME", the pad on its roof
    {
      const E = U.viterbi, P = U.pad, S = U.sign;
      hall(E.x0, E.x1, E.z0, E.z1, 0, E.h, gridMat, new THREE.MeshStandardMaterial({ color: 0x6b6f75, roughness: 0.9 }));
      boxX("std", E.x0 - 0.3, E.x1 + 0.3, E.h - 0.2, E.h + 0.3, E.z0 - 0.3, E.z1 + 0.3, STONE);    // a low parapet band
      boxX("std", E.x0 + 0.4, E.x1 - 0.4, E.h + 0.3, E.h + 0.32, E.z0 + 0.4, E.z1 - 0.4, 0x6b6f75);
      // the pad: a dark deck with a cardinal border and gold lights at its corners
      boxX("std", P.x - P.w / 2, P.x + P.w / 2, E.h, E.h + P.t, P.z - P.w / 2, P.z + P.w / 2, 0x2b2d33);
      for (const sd of [-1, 1]) {
        boxX("std", P.x - P.w / 2, P.x + P.w / 2, E.h + P.t, E.h + P.t + 0.02, P.z + sd * (P.w / 2 - 0.4) - 0.4, P.z + sd * (P.w / 2 - 0.4) + 0.4, CARD);
        boxX("std", P.x + sd * (P.w / 2 - 0.4) - 0.4, P.x + sd * (P.w / 2 - 0.4) + 0.4, E.h + P.t, E.h + P.t + 0.02, P.z - P.w / 2, P.z + P.w / 2, CARD);
      }
      lights([[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => [P.x + a * (P.w / 2 - 0.4), E.h + P.t + 0.25, P.z + b * (P.w / 2 - 0.4)]), 0xffcc33, night ? 3 : 1);
      // the roof sign for the class's professor (north of the pad, facing it)
      const sT = canvasTex(1024, 256, (g, w, h) => {
        g.fillStyle = "#990000"; g.fillRect(0, 0, w, h); g.strokeStyle = "#ffcc00"; g.lineWidth = 10; g.strokeRect(10, 10, w - 20, h - 20);
        g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#ffcc00";
        g.font = '700 96px "Plex Cond", sans-serif'; g.fillText("AME 310 · PROF. PENKOVA", w / 2, h * 0.38, w - 60);
        g.font = '600 56px "Plex Cond", sans-serif'; g.fillStyle = "#ffffff"; g.fillText("DRONE DELIVERIES HERE  ↓", w / 2, h * 0.75, w - 60);
      });
      for (const x of [S.x - S.w / 2 + 0.3, S.x + S.w / 2 - 0.3]) boxX("metal", x - 0.12, x + 0.12, E.h, E.h + S.h, S.z - 0.12, S.z + 0.12, 0x9aa0a8);
      panel(sT, S.w, S.h - 0.6, S.x, E.h + 0.6 + (S.h - 0.6) / 2, S.z + 0.15, 0);
      panel(sT, S.w, S.h - 0.6, S.x, E.h + 0.6 + (S.h - 0.6) / 2, S.z - 0.15, Math.PI);
      // the name on the facade over the walk
      const vT = canvasTex(1024, 320, (g, w, h) => {
        g.fillStyle = "#990000"; g.fillRect(0, 0, w, h);
        g.textAlign = "center"; g.textBaseline = "middle";
        g.font = '700 132px "Plex Cond", sans-serif'; g.fillStyle = "#ffcc00"; g.shadowColor = "#ffcc00"; g.shadowBlur = 12; g.fillText("USC Viterbi", w / 2, h * 0.36);
        g.shadowBlur = 0; g.font = '600 58px "Plex Cond", sans-serif'; g.fillStyle = "#ffffff"; g.fillText("AEROSPACE & MECHANICAL ENGINEERING · AME", w / 2, h * 0.78, w - 40);
      });
      panel(vT, 26, 8.1, E.x1 + 0.06, E.h - 5.5, (E.z0 + E.z1) / 2, Math.PI / 2);
    }

    // ---- Tommy Trojan: bronze on a granite plinth, sword forward (north), shield on his left
    {
      const T = U.tommy, x = T.x, z = T.z, y = T.plinth;
      boxX("std", x - T.pw / 2, x + T.pw / 2, 0, y - 0.5, z - T.pw / 2, z + T.pw / 2, 0x8f8478);
      boxX("std", x - T.pw / 2 - 0.3, x + T.pw / 2 + 0.3, y - 0.5, y, z - T.pw / 2 - 0.3, z + T.pw / 2 + 0.3, 0x9d9286);
      boxX("std", x - T.pw / 2 - 0.4, x + T.pw / 2 + 0.4, 0, 0.6, z - T.pw / 2 - 0.4, z + T.pw / 2 + 0.4, 0x9d9286);
      const tT = canvasTex(512, 96, (g, w, h) => { g.fillStyle = "#8f8478"; g.fillRect(0, 0, w, h); g.font = '700 58px "Plex Cond", serif'; g.fillStyle = "#ffcc00"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("TOMMY TROJAN", w / 2, h / 2 + 4); });
      for (const [ry, ox, oz] of [[Math.PI, 0, -1], [0, 0, 1]]) panel(tT, T.pw - 0.4, 0.8, x + ox * (T.pw / 2 + 0.03), y - 1.6, z + oz * (T.pw / 2 + 0.03), ry, { glow: false });
      // the figure, about 9.6 m from heel to crown (8 heads of 1.2 m), facing -z
      const fig = [], gold = [];
      const seg = (a, b, r0, r1, n = 10) => {
        const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length();
        const g = new THREE.CylinderGeometry(r1, r0, L, n); g.translate(0, L / 2, 0);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate(x + a[0], y + a[1], z + a[2]); return g;
      };
      const ball = (p, r, sx = 1, sy = 1, sz = 1) => { const g = new THREE.SphereGeometry(r, 14, 10); g.scale(sx, sy, sz); g.translate(x + p[0], y + p[1], z + p[2]); return g; };
      // legs in a stride (left forward), sandals, greaves
      fig.push(seg([0.55, 0.05, 0.5], [0.5, 2.3, 0.2], 0.36, 0.42), seg([0.5, 2.3, 0.2], [0.48, 4.3, 0], 0.46, 0.55));
      fig.push(seg([-0.55, 0.05, -0.7], [-0.5, 2.3, -0.35], 0.36, 0.42), seg([-0.5, 2.3, -0.35], [-0.48, 4.3, 0], 0.46, 0.55));
      for (const [px, pz] of [[0.55, 0.3], [-0.55, -0.9]]) fig.push(ball([px, 0.12, pz], 0.35, 1, 0.45, 1.6));
      // the skirt of leather strips (pteruges), flared
      { const sk = new THREE.CylinderGeometry(1.05, 1.4, 1.7, 16, 1, true); const p = sk.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)); const f = 1 + 0.08 * Math.sign(Math.sin(a * 8)); if (p.getY(i) < 0) { p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f); } } sk.computeVertexNormals(); sk.translate(x, y + 4.55, z); fig.push(sk); }
      // the cuirass: a lathe from the waist to the shoulders, the chest modelled forward
      { const prof = [[0.95, 0], [1.05, 0.5], [1.25, 1.4], [1.35, 2.0], [1.1, 2.6], [0.5, 2.85], [0.4, 2.9]]; const lt = new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(r, h)), 20); lt.scale(1.05, 1, 0.82); lt.translate(x, y + 5.3, z); fig.push(lt); }
      // the cape from the shoulders down his back
      { const cp = new THREE.CylinderGeometry(1.25, 1.75, 5.0, 14, 4, true, -Math.PI * 0.34, Math.PI * 0.68); const pp = cp.attributes.position; for (let i = 0; i < pp.count; i++) { const a = Math.atan2(pp.getX(i), pp.getZ(i)); pp.setZ(i, pp.getZ(i) * (1 + 0.06 * Math.sin(a * 9))); } cp.computeVertexNormals(); cp.translate(x, y + 5.7, z + 0.2); fig.push(cp); }
      // neck, head, Greek helmet with cheek guards and the gold crest front to back
      fig.push(seg([0, 8.1, 0], [0, 8.6, -0.05], 0.36, 0.34));
      fig.push(ball([0, 9.05, -0.08], 0.58, 0.92, 1.1, 1));
      fig.push(ball([0, 9.25, 0.02], 0.66, 1, 0.95, 1.08));                               // the helmet bowl
      for (const sd of [-1, 1]) fig.push(seg([sd * 0.5, 9.1, -0.35], [sd * 0.46, 8.55, -0.45], 0.16, 0.12, 6));   // cheek guards
      fig.push(seg([0, 9.35, 0.35], [0, 8.85, 0.7], 0.5, 0.25, 8));                       // neck guard
      { const cr = new THREE.CylinderGeometry(1.0, 1.0, 0.22, 20, 1, false, -Math.PI / 2, Math.PI); cr.rotateZ(Math.PI / 2); cr.scale(1, 1, 1.15); cr.translate(x, y + 9.75, z + 0.05); gold.push(cr); }
      // right arm raised forward with the sword; left arm with the round shield
      fig.push(seg([1.25, 7.9, 0], [1.6, 6.7, -1.0], 0.36, 0.3), seg([1.6, 6.7, -1.0], [1.65, 7.3, -2.2], 0.3, 0.26), ball([1.65, 7.35, -2.35], 0.32));
      fig.push(ball([1.2, 7.95, 0], 0.48), ball([-1.2, 7.95, 0], 0.48));
      fig.push(seg([-1.25, 7.9, 0], [-1.75, 6.6, -0.2], 0.36, 0.3), seg([-1.75, 6.6, -0.2], [-1.9, 6.1, -1.0], 0.3, 0.26));
      gold.push(seg([1.66, 7.4, -2.45], [1.75, 10.1, -4.6], 0.13, 0.04, 6));                // the blade (bright)
      fig.push(seg([1.3, 7.55, -2.5], [2.0, 7.55, -2.5], 0.09, 0.09, 6));                   // the crossguard
      { const sh = new THREE.CylinderGeometry(1.55, 1.55, 0.22, 28); sh.rotateZ(Math.PI / 2); sh.rotateY(0.35); sh.translate(x - 2.1, y + 6.2, z - 0.7); fig.push(sh); }
      { const boss = new THREE.SphereGeometry(0.4, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2); boss.rotateZ(Math.PI / 2); boss.rotateY(0.35); boss.translate(x - 2.22, y + 6.2, z - 0.66); gold.push(boss); }
      const bronze = new THREE.MeshStandardMaterial({ color: 0x9a7444, roughness: 0.38, metalness: 0.75, emissive: 0x3a2610, emissiveIntensity: night ? 1 : 0.2 });
      const fm = new THREE.Mesh(mergeGeos(THREE, fig.map((g) => paint(g, 0xffffff))), bronze); fm.castShadow = true; root.add(fm);
      const gm = new THREE.Mesh(mergeGeos(THREE, gold.map((g) => paint(g, 0xffffff))), new THREE.MeshStandardMaterial({ color: 0xffd35a, roughness: 0.25, metalness: 0.9, emissive: 0x8a5a10, emissiveIntensity: night ? 0.9 : 0.3 }));
      root.add(gm);
      // gold uplights at the plinth's corners
      lights([[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => [x + a * 4, 0.4, z + b * 4]), 0xffcc55, night ? 3 : 1);
      lights([[x, y + 6, z - 1.2]], 0xffc070, night ? 22 : 6).mat.opacity = 0.35;
    }

    // ---- the halls round the lawn
    for (const H of U.halls) { hall(H.x0, H.x1, H.z0, H.z1, 0, H.wall, brickMat); cornice(H.x0, H.x1, H.z0, H.z1, H.wall); hipRoof(H.x0, H.x1, H.z0, H.z1, H.wall, H.h); boxX("std", H.x0 - 0.4, H.x1 + 0.4, 0, 1.4, H.z0 - 0.4, H.z1 + 0.4, STONE); }
    // ---- the giant Trojan helmet on the east lawn (cardinal shell, gold crest), facing the walk
    {
      const H = U.helmet, x = H.x, z = H.z, y0 = H.plinth;
      boxX("std", x - 8, x + 8, 0, y0, z - 8, z + 8, 0x8f8478);
      const ring = canvasTex(1024, 64, (g, w, h) => { g.fillStyle = "#8f8478"; g.fillRect(0, 0, w, h); g.font = '700 46px "Plex Cond", sans-serif'; g.fillStyle = "#ffcc00"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("FIGHT ON  ·  TROJANS  ·  FIGHT ON", w / 2, h / 2 + 2); });
      panel(ring, 15.5, 0.9, x - 8.03, y0 / 2, z, -Math.PI / 2, { glow: false });
      // a Corinthian helmet, 1.12 times longer front to back (x) than across:
      // the crown is whole; below the brow the face is open, a slot down
      // the front split by the nose guard (the T of the eyes and mouth)
      const lathe = (prof, phi0 = 0, phiL = Math.PI * 2) => { const g = new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(r, h)), 48, phi0, phiL); g.scale(1.12, 1, 1); g.translate(x, y0 + 0.2, z); return g; };
      const BROW = 7.2, gap = 0.2, eye = 0.62, E0 = 4.6, E1 = 6.0;  // the mouth slot +-11 degrees round the front (-x), the eye band +-36 degrees
      const upper = lathe([[5.45, BROW], [4.5, 9.3], [2.7, 11.3], [0.01, 12.3]]);
      const prof = (h) => (h <= 1.2 ? 6.3 + 0.1 * (h / 1.2) : h <= 4 ? 6.4 - 0.2 * ((h - 1.2) / 2.8) : h <= 6.4 ? 6.2 - 0.5 * ((h - 4) / 2.4) : 5.7 - 0.25 * ((h - 6.4) / 0.8));
      const band = (h0, h1, g) => lathe([h0, (h0 + h1) / 2, h1].map((h) => [prof(h), h]), 1.5 * Math.PI + g, 2 * Math.PI - 2 * g);
      const lower = mergeGeos(THREE, [band(0, 1.2, gap), band(1.2, E0, gap), band(E0, E1, eye), band(E1, BROW, 0.001)].map((g) => paint(g, 0xffffff)));
      const inner = lathe([[5.7, 0.3], [5.8, 1.2], [5.6, 4], [5.1, 6.4], [4.9, BROW], [3.6, 10]]);
      const nose = new THREE.BoxGeometry(0.8, E1 - E0 + 1.6, 1.3); nose.translate(x - prof(E0) * 1.12 + 0.2, y0 + 0.2 + (E0 + E1) / 2 - 0.4, z);
      const shell = new THREE.Mesh(mergeGeos(THREE, [upper, lower, nose].map((g) => paint(g, 0xffffff))), new THREE.MeshStandardMaterial({ color: CARD, roughness: 0.3, metalness: 0.45, emissive: 0x3a0000, emissiveIntensity: night ? 1 : 0.2, side: THREE.DoubleSide }));
      shell.castShadow = true; root.add(shell);
      add("std", inner, 0x12080a);
      const goldM = new THREE.MeshStandardMaterial({ color: GOLD, roughness: 0.25, metalness: 0.85, emissive: 0x7a5200, emissiveIntensity: night ? 1 : 0.3 });
      // gold trim: the rim, the brow band, the edges of the face opening; then the crest,
      // a fan of gold bristles in an arc front to back over the crown
      const crest = [];
      crest.push(new THREE.TorusGeometry(6.35, 0.28, 6, 64).rotateX(Math.PI / 2).scale(1.12, 1, 1).translate(x, y0 + 0.3, z));
      crest.push(new THREE.TorusGeometry(5.5, 0.26, 6, 64).rotateX(Math.PI / 2).scale(1.12, 1, 1).translate(x, y0 + 0.2 + BROW, z));
      // gold edging round the eye band
      for (const h of [E0, E1]) crest.push(new THREE.TorusGeometry(prof(h) + 0.05, 0.16, 5, 24, 2 * eye).rotateX(Math.PI / 2).rotateY(eye - Math.PI).scale(1.12, 1, 1).translate(x, y0 + 0.2 + h, z));
      const crestCols = crest.map(() => 0xffffff);
      for (let k = 0; k <= 64; k++) {
        // rooted on the shell's ridge (an ellipse through the crown and the brow), standing out along its radius
        const a = -1.2 + (k / 64) * 2.4, cy = y0 + 4.2, Rx = 6.9 * 0.97, Ry = 8.3 * 0.97;
        const len = 2.0 + 2.6 * Math.cos(a * 0.9) + 0.35 * Math.sin(k * 2.3);
        const b = new THREE.BoxGeometry(0.34, len, 1.7 - 0.25 * (k % 2)); b.translate(0, len / 2, 0); b.rotateZ(-a); b.translate(x + Math.sin(a) * Rx, cy + Math.cos(a) * Ry, z);
        crest.push(b); crestCols.push(k % 3 === 0 ? 0xc9970a : 0xffffff);
      }
      goldM.vertexColors = true;
      const cm = new THREE.Mesh(mergeGeos(THREE, crest.map((g, i) => paint(g, crestCols[i]))), goldM); cm.castShadow = true; root.add(cm);
      lights([[x - 9, 0.4, z - 6], [x - 9, 0.4, z + 6], [x + 9, 0.4, z]], 0xffcc55, night ? 3.5 : 1);
      lights([[x - 4, 9, z]], 0xff6040, night ? 30 : 8).mat.opacity = 0.25;
    }

    // ---- palms are palmSpots(); lamps down the walk, bikes in racks
    {
      const lamp = [];
      for (let z = U.z0 + 15; z < U.z1; z += 16) for (const sd of [-1, 1]) {
        if (Math.abs(z - U.tommy.z) < U.tommy.plaza) continue;
        const lx = mx + sd * 6.2;
        boxX("metal", lx - 0.1, lx + 0.1, 0, 4.2, z - 0.1, z + 0.1, 0x2b2b30);
        add("glow", xf(new THREE.SphereGeometry(0.32, 10, 8), lx, 4.4, z), 0xfff0c8);
        lamp.push([lx, 4.4, z]);
      }
      lights(lamp, 0xffd890, night ? 4.5 : 1.2);
      // bikes: two wheels, a frame, handlebars; parked in rows by the doors
      const wheel = new THREE.TorusGeometry(0.34, 0.035, 5, 14);
      const bikeParts = [wheel.clone().translate(0, 0.37, -0.52), wheel.clone().translate(0, 0.37, 0.52)];
      const fb = (a, b) => { const d = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), L = d.length(); const g = new THREE.CylinderGeometry(0.03, 0.03, L, 4); g.translate(0, L / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate(...a); return g; };
      bikeParts.push(fb([0, 0.37, -0.52], [0, 0.85, -0.1]), fb([0, 0.37, 0.52], [0, 0.85, 0.42]), fb([0, 0.85, -0.1], [0, 0.85, 0.42]), fb([0, 0.37, -0.52], [0, 0.4, 0]), fb([0, 0.4, 0], [0, 0.85, -0.1]), fb([-0.28, 0.98, 0.45], [0.28, 0.98, 0.45]), fb([0, 0.85, 0.42], [0, 0.98, 0.45]));
      const bikeGeo = mergeGeos(THREE, bikeParts.map((g) => paint(g, 0xffffff)));
      const spots = [];
      for (const [x0, z0, n, axis] of [[mx - 7.2, 110, 10, "z"], [mx - 7.2, 262, 10, "z"], [mx + 7.2, 196, 8, "z"], [mx + 7.2, 140, 8, "z"]]) for (let k = 0; k < n; k++) spots.push([x0, z0 + k * 0.9]);
      const bikes = new THREE.InstancedMesh(bikeGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.4 }), spots.length);
      const bc = [CARD, GOLD, 0x2a2a2e, 0xe8e8e8, 0x2f6fb8, CARD, 0x3a9a5a];
      spots.forEach(([bx, bz], k) => { Q.setFromAxisAngle(V.set(0, 1, 0), Math.PI / 2 + (rng() - 0.5) * 0.25); bikes.setMatrixAt(k, M4.compose(V.set(bx, 0.12, bz), Q, S.set(1, 1, 1))); bikes.setColorAt(k, new THREE.Color(bc[k % bc.length])); });
      root.add(bikes);
      for (const [x0, z0, n] of [[mx - 7.2, 110, 10], [mx - 7.2, 262, 10], [mx + 7.2, 196, 8], [mx + 7.2, 140, 8]]) boxX("metal", x0 - 0.04, x0 + 0.04, 0.12, 0.85, z0 - 0.4, z0 + n * 0.9 - 0.5, 0x9aa0a8);
    }
  }

  // ================================================================ Out-N-Back Burger
  {
    const B = BURGER, SG = B.sign, A = SG.arrow, RED = 0xd3202a, YEL = 0xffc61a, WHITE = 0xf6f3ec;
    const cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2;
    // the lot: asphalt with white bays, the lane painted with arrows
    const lot = canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#2a2b30"; g.fillRect(0, 0, w, h); for (let i = 0; i < 500; i++) { const k = Math.random() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${k},${k},${k},0.05)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } });
    lot.wrapS = lot.wrapT = THREE.RepeatWrapping; lot.repeat.set(4, 4);
    { const m = new THREE.Mesh(new THREE.PlaneGeometry(50, 48), new THREE.MeshStandardMaterial({ map: lot, roughness: 0.95, ...over(4) })); m.rotation.x = -Math.PI / 2; m.position.set(50, 0.12, 288); root.add(m); }
    for (let z = 278; z <= 292; z += 3.4) boxX("std", 64, 70, 0.13, 0.15, z - 0.08, z + 0.08, 0xe8e8e0);         // parking bays
    for (let k = 0; k < B.lane.length - 1; k++) {
      const [ax, az] = B.lane[k], [bx, bz] = B.lane[k + 1];
      boxX("std", Math.min(ax, bx) - (ax === bx ? 2.6 : 0), Math.max(ax, bx) + (ax === bx ? 2.6 : 0), 0.13, 0.14, Math.min(az, bz) - (az === bz ? 2.6 : 0), Math.max(az, bz) + (az === bz ? 2.6 : 0), 0x3a3a40);
    }
    // ---- the stand: white walls, a red stripe under a red roof band, big lit windows
    boxX("std", B.x0, B.x1, 0, B.h - 1.6, B.z0, B.z1, WHITE);
    boxX("std", B.x0 - 0.15, B.x1 + 0.15, 3.6, 4.3, B.z0 - 0.15, B.z1 + 0.15, RED);                       // the red stripe
    boxX("std", B.x0 - 0.6, B.x1 + 0.6, B.h - 1.6, B.h, B.z0 - 0.6, B.z1 + 0.6, RED);                     // the roof band
    boxX("std", B.x0 - 0.62, B.x1 + 0.62, B.h - 0.25, B.h - 0.05, B.z0 - 0.62, B.z1 + 0.62, WHITE);
    boxX("std", B.x0 - 0.3, B.x1 + 0.3, B.h - 0.05, B.h, B.z0 - 0.3, B.z1 + 0.3, 0x8a8a8e);
    const win = canvasTex(256, 64, (g, w, h) => { g.fillStyle = "#ffe7b0"; g.fillRect(0, 0, w, h); g.fillStyle = "rgba(120,70,30,0.35)"; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 3, h); g.fillStyle = "rgba(255,255,255,0.5)"; g.fillRect(0, 0, w, 6); });
    for (const [x, z, ry, w] of [[B.x1 + 0.03, cz, Math.PI / 2, 10], [B.x0 - 0.03, cz, -Math.PI / 2, 10], [cx, B.z0 - 0.03, Math.PI, 14], [cx, B.z1 + 0.03, 0, 14]]) panel(win, w, 2.2, x, 2.1, z, ry, { glow: night });
    // the walk-up window on the avenue side, under a red-and-white striped awning
    const awn = canvasTex(128, 32, (g, w, h) => { for (let x = 0; x < w; x += 16) { g.fillStyle = (x / 16) % 2 ? "#ffffff" : "#d3202a"; g.fillRect(x, 0, 16, h); } });
    { const a = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.15, 8), new THREE.MeshStandardMaterial({ map: awn, roughness: 0.7 })); a.position.set(B.x1 + 1.1, 3.4, cz); a.rotation.z = -0.3; root.add(a); }
    boxX("std", B.x1, B.x1 + 0.9, 1.0, 1.15, cz - 3, cz + 3, 0xbfbfc4);                                     // the counter
    // the drive-thru window on the north side, with its own little awning
    { const a = new THREE.Mesh(new THREE.BoxGeometry(5, 0.15, 1.6), new THREE.MeshStandardMaterial({ map: awn, roughness: 0.7 })); a.position.set(cx, 3.2, B.z0 - 0.8); a.rotation.x = 0.3; root.add(a); }
    // the pad on the flat roof
    boxX("std", B.pad.x - B.pad.w / 2, B.pad.x + B.pad.w / 2, B.h, B.h + B.pad.t, B.pad.z - B.pad.w / 2, B.pad.z + B.pad.w / 2, 0x2b2d33);
    for (const sd of [-1, 1]) {
      boxX("std", B.pad.x - B.pad.w / 2, B.pad.x + B.pad.w / 2, B.h + B.pad.t, B.h + B.pad.t + 0.02, B.pad.z + sd * (B.pad.w / 2 - 0.35) - 0.35, B.pad.z + sd * (B.pad.w / 2 - 0.35) + 0.35, YEL);
      boxX("std", B.pad.x + sd * (B.pad.w / 2 - 0.35) - 0.35, B.pad.x + sd * (B.pad.w / 2 - 0.35) + 0.35, B.h + B.pad.t, B.h + B.pad.t + 0.02, B.pad.z - B.pad.w / 2, B.pad.z + B.pad.w / 2, YEL);
    }
    // the name on the stand's front, over the walk-up window
    const nameT = canvasTex(1024, 128, (g, w, h) => { g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h); g.font = 'italic 700 92px "Plex Cond", sans-serif'; g.fillStyle = "#d3202a"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("OUT-N-BACK BURGER", w / 2, h / 2 + 4, w - 40); });
    panel(nameT, 12, 1.5, B.x1 + 0.62, B.h - 0.8, cz, Math.PI / 2, { glow: night });
    panel(nameT, 14, 1.5, cx, B.h - 0.8, B.z0 - 0.62, Math.PI, { glow: night });
    // ---- the giant sign: a pole, the name box, the tilted yellow arrow, chasing bulbs
    boxX("std", SG.x - 0.3, SG.x + 0.3, 0, SG.pole + 1, SG.z - 0.6, SG.z + 0.6, RED);       // (thinner than the box: hidden inside it)
    boxX("std", SG.x - 0.4, SG.x + 0.4, SG.pole + 0.4, SG.pole + 1, SG.z - SG.w / 2, SG.z + SG.w / 2, RED);         // the cap rail
    const signT = canvasTex(1024, 440, (g, w, h) => {
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h); g.strokeStyle = "#d3202a"; g.lineWidth = 26; g.strokeRect(13, 13, w - 26, h - 26);
      g.fillStyle = "#d3202a"; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = 'italic 700 170px "Plex Cond", sans-serif'; g.fillText("OUT-N-BACK", w / 2, h * 0.38, w - 80);
      g.font = 'italic 700 120px "Plex Cond", sans-serif'; g.fillText("BURGER", w / 2, h * 0.75, w - 200);
    });
    for (const sd of [-1, 1]) panel(signT, SG.w - 0.4, SG.pole - SG.y0 - 0.4, SG.x + sd * (SG.t / 2 + 0.02), (SG.y0 + SG.pole) / 2, SG.z, sd * Math.PI / 2);
    boxX("std", SG.x - SG.t / 2, SG.x + SG.t / 2, SG.y0, SG.pole, SG.z - SG.w / 2, SG.z + SG.w / 2, WHITE);
    // the arrow: a yellow band running level, then kinking down to a head (in the sign's plane: u along z, v up)
    // (it runs from the south end and kinks down at the north end: it points at the stand)
    const arrowPts = [[-8.6, 18.8], [5.6, 18.8], [9.2, 15.6], [9.6, 14.0], [6.0, 14.0], [6.2, 15.2], [4.2, 17.0], [-8.6, 17.0]].map(([u, v]) => [-u * 0.98 + SG.z - 0.4, v]).reverse();
    const arrowShape = new THREE.Shape(); arrowShape.moveTo(arrowPts[0][0], arrowPts[0][1]); for (const [u, v] of arrowPts.slice(1)) arrowShape.lineTo(u, v);
    // the arrowhead, a triangle on the end, pointing down and out
    const tip = arrowPts[4], tail = arrowPts[3];   // (after the reverse: the two points of the arrow's end)
    const head = new THREE.Shape(); head.moveTo(tip[0] - 1.6, 14.6); head.lineTo(tail[0] + 2.0, 14.6); head.lineTo(tip[0] + 1.2, A.y0); head.closePath();
    for (const sh of [arrowShape, head]) {
      const g = new THREE.ExtrudeGeometry(sh, { depth: SG.t - 0.2, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.1, bevelSegments: 1 });
      g.translate(0, 0, -(SG.t - 0.2) / 2); g.rotateY(-Math.PI / 2); g.translate(SG.x, 0, 0);   // shape x -> world z
      add("glow", g, YEL);
    }
    // bulbs round the name box and along the arrow's edges, chasing at night
    const bulbs = [];
    for (const sd of [-1, 1]) {
      const bx = SG.x + sd * (SG.t / 2 + 0.25);
      for (let u = -SG.w / 2 + 0.4; u <= SG.w / 2 - 0.4; u += 0.7) { bulbs.push([bx, SG.pole - 0.25, SG.z + u]); bulbs.push([bx, SG.y0 + 0.25, SG.z + u]); }
      for (let v = SG.y0 + 0.9; v < SG.pole - 0.6; v += 0.7) { bulbs.push([bx, v, SG.z - SG.w / 2 + 0.25]); bulbs.push([bx, v, SG.z + SG.w / 2 - 0.25]); }
      for (let k = 0; k < arrowPts.length; k++) {
        const [u0, v0] = arrowPts[k], [u1, v1] = arrowPts[(k + 1) % arrowPts.length], L = Math.hypot(u1 - u0, v1 - v0);
        for (let t = 0; t < L; t += 0.75) bulbs.push([bx, v0 + ((v1 - v0) * t) / L, u0 + ((u1 - u0) * t) / L]);
      }
    }
    const bl = lights(bulbs, 0xffffff, night ? 1.3 : 0.5);
    const warm = new THREE.Color(0xfff1b8), dim = new THREE.Color(0xb8651c);
    updaters.push((dt, t) => {
      for (let i = 0; i < bulbs.length; i++) { const on = Math.floor(t * 6 - i * 0.34) % 3 === 0; const c = on ? warm : dim; bl.col[3 * i] = c.r; bl.col[3 * i + 1] = c.g; bl.col[3 * i + 2] = c.b; }
      bl.geo.attributes.color.needsUpdate = true;
    });
    lights([[SG.x + 3, (SG.y0 + SG.pole) / 2, SG.z], [SG.x - 3, (SG.y0 + SG.pole) / 2, SG.z]], 0xfff3d0, night ? 30 : 8).mat.opacity = 0.2;
    // ---- the crossed palms (an X on the corner)
    for (const p of B.palms) {
      const top = [p.x + p.lean * Math.tan(B.palmLean) * B.palmH, B.palmH, p.z];
      bar("std", { x: p.x, y: 0, z: p.z }, { x: top[0], y: top[1], z: top[2] }, 0.55, 0x7d6a55, 7);
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2, f = new THREE.PlaneGeometry(0.9, PALM_CROWN.r * 1.25).translate(0, PALM_CROWN.r * 0.62, 0);
        f.rotateX(-Math.PI / 2 + 0.55 + (k % 2) * 0.25); f.rotateY(a); f.translate(top[0], top[1], top[2]);
        add("std", f, 0x3f6a34);
      }
    }
    // ---- the drive-thru queue: cars inching round the lane, headlights on
    const path = B.lane.map(([x, z]) => new THREE.Vector3(x, 0.12, z));
    const segL = path.slice(1).map((p, k) => p.distanceTo(path[k])), total = segL.reduce((a, b) => a + b, 0);
    const at = (s) => { s = ((s % total) + total) % total; for (let k = 0; k < segL.length; k++) { if (s <= segL[k]) { const u = s / segL[k]; return { p: path[k].clone().lerp(path[k + 1], u), d: path[k + 1].clone().sub(path[k]).normalize() }; } s -= segL[k]; } return { p: path.at(-1).clone(), d: new THREE.Vector3(1, 0, 0) }; };
    const nQ = low ? 6 : 10, qGeo = mergeGeos(THREE, [paint(new THREE.BoxGeometry(1.9, 0.75, 4.4).translate(0, 0.55, 0), 0xffffff), paint(new THREE.BoxGeometry(1.6, 0.6, 2.1).translate(0, 1.2, -0.2), 0xffffff)]);
    const qCars = new THREE.InstancedMesh(qGeo, new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.5 }), nQ);
    const qPal = [0xd8d8d8, 0x222428, 0x8e1b1b, 0x1f3f7a, 0xb0b5ba, 0xe0c24a, 0x2f6b4f];
    for (let k = 0; k < nQ; k++) qCars.setColorAt(k, new THREE.Color(qPal[(k * 3) % qPal.length]));
    qCars.frustumCulled = false; root.add(qCars);
    const qHead = lights(Array.from({ length: nQ }, () => [0, -50, 0]), 0xfff1c8, night ? 2.4 : 1), qTail = lights(Array.from({ length: nQ }, () => [0, -50, 0]), 0xff2a1a, night ? 2 : 1);
    let qs = 0;
    updaters.push((dt) => {
      qs += dt * 1.3;
      for (let k = 0; k < nQ; k++) {
        const { p, d } = at(qs + k * 6.4);
        Q.setFromAxisAngle(V.set(0, 1, 0), Math.atan2(d.x, d.z));
        qCars.setMatrixAt(k, M4.compose(p, Q, S.set(1, 1, 1)));
        qHead.geo.attributes.position.setXYZ(k, p.x + d.x * 2.3, 0.75, p.z + d.z * 2.3);
        qTail.geo.attributes.position.setXYZ(k, p.x - d.x * 2.3, 0.8, p.z - d.z * 2.3);
      }
      qCars.instanceMatrix.needsUpdate = true; qHead.geo.attributes.position.needsUpdate = true; qTail.geo.attributes.position.needsUpdate = true;
    });
    // a few cars parked in the bays
    const parked = new THREE.InstancedMesh(qGeo, qCars.material, 3);
    for (const [k, z] of [279.7, 286.5, 289.9].entries()) { Q.setFromAxisAngle(V.set(0, 1, 0), Math.PI / 2); parked.setMatrixAt(k, M4.compose(V.set(67, 0.12, z), Q, S.set(1, 1, 1))); parked.setColorAt(k, new THREE.Color(qPal[(k * 2 + 1) % qPal.length])); }
    root.add(parked);
  }

  // ---- flush the merged batches
  const mats = {
    std: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.55 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    sign: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, emissive: 0xffffff, emissiveIntensity: night ? 0.3 : 0 }),
  };
  for (const [key, geos] of batches) {
    const m = new THREE.Mesh(mergeGeos(THREE, geos), mats[key]);
    if (key !== "glow") { m.castShadow = true; m.receiveShadow = true; }
    root.add(m);
  }
}

// a stair rectangle of a slanted stroke (drawn as a bar instead)
function isStairRect(letter, r) {
  const straightCount = { Y: 1, W: 0 }[letter.ch];
  return letter.rects.indexOf(r) >= straightCount;
}
