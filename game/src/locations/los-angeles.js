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
  for (const c of freewayColumns()) out.push(box("la-freeway", c.x, c.z, c.w, c.d, c.h));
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

// Freeway ramps: each deck runs down to the street at its open end in
// four steps (drawn as a slope). { x, z, w, d, y0, h } boxes.
export function freewayRamps() {
  const F = FREEWAY, out = [], n = 4, L = F.rampLen / n;
  for (let i = 0; i < n; i++) {
    // east-west deck: down toward the coast (west)
    const topEW = (F.ewY + F.thick) * (1 - (i + 1) / (n + 1));
    out.push({ x: F.ewX0 - (i + 0.5) * L, z: F.ewZ, w: L, d: F.w, h: topEW + 1.0, y0: Math.max(0, topEW - F.thick) });
    // north-south deck: down toward Hollywood (north)
    const topNS = (F.nsY + F.thick) * (1 - (i + 1) / (n + 1));
    out.push({ x: F.nsX, z: F.nsZ0 - (i + 0.5) * L, w: F.w, d: L, h: topNS + 1.0, y0: Math.max(0, topNS - F.thick) });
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
  ...pierSolids(), ...wheelSolids(), ...coasterSolids(), ...signSolids(), ...palmSolids(), ...towerSolids(), ...otherSolids(),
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
    for (const r of railPts) add("metal", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(r, true), N, 0.09, 5, true), 0x3f8fd8);
    add("metal", new THREE.TubeGeometry(curve, N, 0.22, 6, true), 0xf2f2f0);
    // ties and supports (the supports stand where the solids say)
    for (let i = 0; i < N; i += 4) { const a = railPts[0][i], b = railPts[1][i]; bar("metal", a, b, 0.1, 0x9aa4ad, 0); }
    for (const [i, p] of coasterTrack().entries()) if (i % 2 === 0 && p.y - 0.7 > deck + 0.5) bar("metal", { x: p.x, y: deck, z: p.z }, { x: p.x, y: p.y - 0.25, z: p.z }, 0.3, 0xf2f2f0, 6);
    // station
    boxX("std", COASTER.x0 + 15, COASTER.x0 + 27, deck, deck + 0.9, COASTER.z1 - 3.2, COASTER.z1 + 0.4, 0x5b5f66);
    // the train: five cars running round (inside the track's solid)
    const n = 5, car = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, 0.8, 1.6).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0xe23b3b, roughness: 0.4, metalness: 0.3 }), n);
    car.frustumCulled = false;
    root.add(car);
    const tmpQ = new THREE.Quaternion(), look = new THREE.Matrix4();
    let s = 0;
    updaters.push((dt) => {
      const pTop = curve.getPointAt(s % 1);
      s = (s + dt * (pTop.y > 10 ? 0.025 : 0.05)) % 1;
      for (let k = 0; k < n; k++) {
        const u = (s - k * 0.007 + 1) % 1, p = curve.getPointAt(u), tg = curve.getTangentAt(u);
        look.lookAt(new THREE.Vector3(0, 0, 0), tg.clone().negate(), up); tmpQ.setFromRotationMatrix(look);
        car.setMatrixAt(k, M4.compose(p, tmpQ, S.set(1, 1, 1)));
      }
      car.instanceMatrix.needsUpdate = true;
    });
    const tl = [];
    for (let i = 0; i < N; i += 3) tl.push(railPts[i % 2][i].toArray());
    lights(tl, 0x7fd0ff, night ? 0.7 : 0.3);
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
    // ramps down to the street: sloped decks over the stepped solids
    const rampEW = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(F.rampLen, F.ewY + F.thick), 0.8, F.w), new THREE.MeshStandardMaterial({ color: 0x46474c, roughness: 0.9 }));
    rampEW.position.set(F.ewX0 - F.rampLen / 2, (F.ewY + F.thick) / 2 - 0.4, F.ewZ); rampEW.rotation.z = Math.atan2(F.ewY + F.thick, F.rampLen);
    root.add(rampEW);
    const rampNS = new THREE.Mesh(new THREE.BoxGeometry(F.w, 0.8, Math.hypot(F.rampLen, F.nsY + F.thick)), rampEW.material);
    rampNS.position.set(F.nsX, (F.nsY + F.thick) / 2 - 0.4, F.nsZ0 - F.rampLen / 2); rampNS.rotation.x = -Math.atan2(F.nsY + F.thick, F.rampLen);
    root.add(rampNS);
    for (const r of freewayRamps()) solidBox("std", { ...r, h: r.h - 1.0 - 0.4 }, 0x8f8c85);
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
