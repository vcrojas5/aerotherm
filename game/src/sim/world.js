// ============================================================
// Game world: city blocks, gates (rings), pads, collision.
// Pure geometry, no rendering, so it can be tested in Node.
// Coordinates: x east, y up, z south (three.js); metres.
// ============================================================

import { prepareSea } from "./sea.js";

export const RING_RADIUS = 5;      // m  (10 m diameter gates)
export const QUIZ_SPACING = 16;    // m  between A / B / C rings
export const DRONE_RADIUS = 0.45;  // m  (650 mm wheelbase / 2 + margin)
export const DRONE_HALF_HEIGHT = 0.3; // m  (frame, legs and parcel)
export const ALTITUDE_CEILING = 120; // m (FAA Part 107 limit, 400 ft)
export const PAD_RADIUS = 7;       // m

// Small deterministic PRNG so every player gets the same city.
function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function distPointSegment2D(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const L2 = dx * dx + dz * dz;
  let t = L2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / L2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

// Distance from an axis-aligned rectangle (centre x, z; size w, d) to
// the segment a-b, 0 if they touch. Used where buildings may stand
// right up to a flight lane (street canyons), so the lane is cleared
// exactly instead of by each building's bounding circle.
export function rectSegDist(x, z, w, d, a, b) {
  const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
  // Liang-Barsky clip: does the segment enter the rectangle?
  let t0 = 0, t1 = 1;
  const dx = b.x - a.x, dz = b.z - a.z;
  const clip = (p, q) => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  if (clip(-dx, a.x - x0) && clip(dx, x1 - a.x) && clip(-dz, a.z - z0) && clip(dz, z1 - a.z)) return 0;
  const ptRect = (px, pz) => Math.hypot(Math.max(x0 - px, 0, px - x1), Math.max(z0 - pz, 0, pz - z1));
  return Math.min(
    ptRect(a.x, a.z), ptRect(b.x, b.z),
    distPointSegment2D(x0, z0, a.x, a.z, b.x, b.z), distPointSegment2D(x1, z0, a.x, a.z, b.x, b.z),
    distPointSegment2D(x0, z1, a.x, a.z, b.x, b.z), distPointSegment2D(x1, z1, a.x, a.z, b.x, b.z),
  );
}

// Height of a building's solid at (x, z): its roof for a box, the
// sloped face for a pyramid (square base w, apex height h).
// A box may be raised (y0 > 0: a billboard over a street, the deck of an
// arch, a Ferris wheel's rim): it is solid only from y0 up to h, so a
// drone can fly underneath it.
export function solidTop(b, x, z) {
  if (b.shape === "pyramid") {
    const r = Math.max(Math.abs(x - b.x), Math.abs(z - b.z));
    return r > b.w / 2 ? -Infinity : b.h * (1 - r / (b.w / 2));
  }
  if (b.rot) { const [lx, lz] = boxLocal(b, x, z); return Math.abs(lx) <= b.w / 2 && Math.abs(lz) <= b.d / 2 ? b.h : -Infinity; }
  return Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.d / 2 ? b.h : -Infinity;
}

// A box may be turned about its centre (b.rot, radians, as three.js's
// rotation.y: its width w then runs along (cos rot, 0, -sin rot)). Its
// local coordinates of the point (x, z), and its axis-aligned extent.
export function boxLocal(b, x, z) {
  const dx = x - b.x, dz = z - b.z;
  if (!b.rot) return [dx, dz];
  const c = Math.cos(b.rot), s = Math.sin(b.rot);
  return [dx * c - dz * s, dx * s + dz * c];
}
export function boxExtent(b) {
  if (!b.rot) return [b.w / 2, b.d / 2];
  const c = Math.abs(Math.cos(b.rot)), s = Math.abs(Math.sin(b.rot));
  return [(c * b.w + s * b.d) / 2, (s * b.w + c * b.d) / 2];
}

// Build a world from a course description.
//  course.start   {x, z}        take-off pad (ground)
//  course.gates   [{x, y, z, quiz?}]  ring centres in order
//  course.stops   [{id, kind, name, x, z, roof}]  delivery rooftops (optional)
//  course.finish  {x, z, roof, kind?, size?}  landing pad: hospital roof, or
//                 kind "hub" = back on the ground pad at the start
//  course.corridor  half width (m) of the lane kept clear along the route
//  course.plazas  [{x, z, w, d}]  open squares the route crosses
//  course.quizPlaza  {before, after, half}  size of the square at each quiz gate
//
// The map's district (city) is a street grid: avenues run north-south
// (x lines), streets east-west (z lines), and each block is cut into lots
// that stand wall to wall, like a real downtown. Buildings near the route
// are taller than the gates, so the route runs between them; only the
// route's own lane, its squares and the pads are kept open.
export const DEFAULT_CITY = {
  seed: 310,
  grid: { avenue: { spacing: 100, width: 24 }, street: { spacing: 70, width: 18 } },
  lots: { frontage: [16, 30], split: 40 },
  near: [26, 52], far: [16, 40], nearDist: 110,
  tower: { chance: 0.1, h: [64, 108] },
  parkChance: 0.05,
};
export const STOP_SIZE = 22;        // m  footprint of a restaurant / home building
const STOP_CLEARANCE = 16;          // m  nothing this close to a stop stands above its roof
const LANE = 7;                     // m  default half width of the cleared lane
const QUIZ_PLAZA = { before: 80, after: 18, half: 25 }; // open square around a quiz gate (A/B/C rings)

// Where a stop that stands on a landmark goes: on the flat top of one of
// the landmark's solids (city.landmarks, by `kind`), read from the map at
// build time, so a landmark that is moved or resized carries its pad with
// it. Every point of a solid's top is tried on a 0.5 m grid; a point
// qualifies when the top is flat (within `tol` metres: a bridge's humped
// deck is built of slices) and open to the sky for `clear` metres round
// it (nothing of any landmark stands higher there, a raised solid
// overhead included) and the roof is at most `maxRoof` (the winch zone
// must fit under the 120 m ceiling). Of those, the stop takes the one
// nearest `near` if it names a point, else the highest roof, then the most
// open point. Returns { x, z, roof, clear } or null.
export function landmarkPad(landmarks, { kind, near = null, clear = 1.5, tol = 0.05, maxRoof = ALTITUDE_CEILING - 8 }) {
  const own = landmarks.filter((b) => b.kind === kind && b.shape !== "pyramid" && !b.rot && b.h <= maxRoof);
  let best = null;
  for (const b of own) {
    const R = 8;
    const nearby = landmarks.filter((o) => o.shape !== "pyramid" && Math.abs(o.x - b.x) <= boxExtent(o)[0] + b.w / 2 + R && Math.abs(o.z - b.z) <= boxExtent(o)[1] + b.d / 2 + R);
    // the highest solid surface over (x, z), counting raised solids as columns
    const top = (x, z) => { let t = 0; for (const o of nearby) { const [lx, lz] = boxLocal(o, x, z); if (Math.abs(lx) <= o.w / 2 && Math.abs(lz) <= o.d / 2) t = Math.max(t, o.h); } return t; };
    const flat = (x, z) => Math.abs(top(x, z) - b.h) < tol;
    // how far the flat, open top reaches round (x, z), up to R
    const openTo = (x, z) => {
      for (let r = 0.5; r <= R; r += 0.5) for (let a = 0; a < 16; a++) {
        const px = x + r * Math.cos((a * Math.PI) / 8), pz = z + r * Math.sin((a * Math.PI) / 8);
        if (!flat(px, pz)) return r - 0.5;
      }
      return R;
    };
    const ix = Math.min(clear, b.w / 2), iz = Math.min(clear, b.d / 2);
    for (let x = b.x - b.w / 2 + ix; x <= b.x + b.w / 2 - ix + 1e-9; x += 0.5) {
      for (let z = b.z - b.d / 2 + iz; z <= b.z + b.d / 2 - iz + 1e-9; z += 0.5) {
        if (!flat(x, z)) continue;
        const c = openTo(x, z);
        if (c < clear) continue;
        const cand = { x, z, roof: b.h, clear: c };
        const key = near ? [-Math.hypot(x - near.x, z - near.z), c] : [b.h, c, -Math.hypot(x - b.x, z - b.z)];
        if (!best || key[0] > best.key[0] + 1e-9 || (Math.abs(key[0] - best.key[0]) <= 1e-9 && (key[1] > best.key[1] + 1e-9 || (Math.abs(key[1] - best.key[1]) <= 1e-9 && (key[2] ?? 0) > (best.key[2] ?? 0))))) best = { cand, key };
      }
    }
  }
  return best ? best.cand : null;
}

// Resolve a course's stops to positions: a stop on a landmark
// (`landmark: kind`), at the finish (`at: "finish"`: the hospital roof or
// the hub pad), on open ground (`ground: true`, roof 0) or, as Dinner
// Rush's restaurants and homes, on a building of its own (x, z, roof).
export function resolveStops(course, landmarks) {
  return (course.stops ?? []).map((s) => {
    const st = { ...s };
    if (s.landmark) {
      const pad = landmarkPad(landmarks, { kind: s.landmark, near: s.near ?? null, clear: s.clear ?? 1.5, tol: s.tol ?? 0.05 });
      if (!pad) throw new Error(`Stop ${s.id}: no flat, open top on a "${s.landmark}" landmark`);
      Object.assign(st, { x: pad.x, z: pad.z, roof: pad.roof, padClear: pad.clear, own: false });
    } else if (s.at === "finish") {
      Object.assign(st, { x: course.finish.x, z: course.finish.z, roof: course.finish.roof, own: false });
    } else if (s.ground) {
      Object.assign(st, { roof: 0, own: false });
    } else if (s.point) {
      st.own = false;                             // a place, not a pad (the water level: a dive point, a diver in a cave)
    } else st.own = true;                         // a building of its own
    return st;
  });
}

// Which leg a gate stands on: gate.leg = how many pickup/drop-off tasks come
// before it (a gate on the way to the pickup: 0; between the pickup and
// the drop-off: 1). A gate course with no legs given carries one parcel:
// every gate is on the leg from the pickup to the drop-off.
export const gateLeg = (course, g) => g.leg ?? ((course.stops ?? []).length ? 1 : 0);

export function buildWorld(course, { map = null, corridor = course.corridor ?? (course.stops && (course.courier || !course.gates?.length) ? 0 : LANE) } = {}) {
  const city = { ...DEFAULT_CITY, ...(map?.city ?? {}) };
  // A map with a sea (src/sim/sea.js): the ground is its heightfield
  // (land above the water level, seabed below), rock may hold caves, and
  // a solid with no y0 reaches down into the ground. Without a sea the
  // ground is flat at 0 and every query below is exactly as before.
  const sea = map?.sea ? prepareSea(map.sea) : null;
  const floorAt = sea ? (x, z) => sea.floor.at(x, z) : () => 0;
  const base = sea ? -Infinity : 0;        // the bottom of a solid with no y0
  const isUnderwater = (pos) => !!sea && pos.y < sea.level && floorAt(pos.x, pos.z) < sea.level;
  const rand = mulberry32(city.seed);
  const landmarks = (city.landmarks ?? []).map((l) => ({ ...l, d: l.d ?? l.w }));
  const stops = resolveStops(course, landmarks);
  // The flight in order: each stop (in task order) after the gates on the
  // leg to it (gateLeg), then the gates after the last stop.
  const gated = (course.gates ?? []).length > 0;
  // a courier route (Dinner Rush): flown over the rooftops between its pads
  const courier = stops.length > 0 && (!gated || !!course.courier);
  const seq = [];
  stops.forEach((st, i) => { for (const g of course.gates ?? []) if (gateLeg(course, g) === i) seq.push({ gate: g }); seq.push({ stop: st }); });
  for (const g of course.gates ?? []) if (gateLeg(course, g) >= stops.length) seq.push({ gate: g });
  const gates = [];
  // each gate faces the way you arrive: from the stop or gate before it,
  // or from the take-off pad for the first
  let prev = { x: course.start.x, y: 10, z: course.start.z };
  const flown = [];
  for (const item of seq) {
    if (item.stop) { prev = { x: item.stop.x, y: item.stop.roof, z: item.stop.z }; flown.push(prev); continue; }
    const g = item.gate, i = course.gates.indexOf(g);
    const dx = g.x - prev.x, dz = g.z - prev.z;
    const L = Math.hypot(dx, dz);
    // (a route may fix a gate's facing: g.facing, a unit {x, z}; the water level's trident gate)
    const normal = g.facing ? { x: g.facing.x, y: 0, z: g.facing.z } : { x: dx / L, y: 0, z: dz / L };          // direction of travel
    const side = { x: -normal.z, y: 0, z: normal.x };        // left-right axis
    const rings = g.quiz === undefined
      ? [{ x: g.x, y: g.y, z: g.z, label: null }]
      : ["A", "B", "C"].map((label, k) => ({
        x: g.x + side.x * (k - 1) * QUIZ_SPACING,
        y: g.y,
        z: g.z + side.z * (k - 1) * QUIZ_SPACING,
        label,
        option: k,
      }));
    gates[i] = { index: i, center: { x: g.x, y: g.y, z: g.z }, normal, side, rings, quiz: g.quiz, leg: gateLeg(course, g) };
    prev = g;
  }
  if (gates.some((g, i) => i && g.leg < gates[i - 1].leg)) throw new Error("gates must be listed in the order they are flown");

  const hub = course.finish.kind === "hub";
  const finish = { ...course.finish, y: course.finish.roof };
  const pathPoints = [
    { x: course.start.x, z: course.start.z },
    ...seq.map((it) => (it.stop ? { x: it.stop.x, z: it.stop.z } : { x: it.gate.x, z: it.gate.z })),
    { x: finish.x, z: finish.z },
  ];
  const segments = [];
  for (let i = 0; i < pathPoints.length - 1; i++) segments.push([pathPoints[i], pathPoints[i + 1]]);
  // The district is laid out round course.cityPath (default: the path
  // flown): its extent, and which blocks count as near the route (taller,
  // finer lots). A race that now flies only part of its city's first lap
  // keeps that city lot for lot (its landmarks stand on those roofs).
  const cityPts = course.cityPath ?? pathPoints;
  const citySegs = [];
  for (let i = 0; i < cityPts.length - 1; i++) citySegs.push([cityPts[i], cityPts[i + 1]]);

  // Landmark buildings: the hospital (landing roof) and delivery stops.
  const hs = finish.size ?? 46;
  const hospital = hub ? null : { x: finish.x, z: finish.z, w: hs, d: hs, h: finish.roof, kind: "hospital" };
  const buildings = hospital ? [hospital] : [];
  for (const st of stops) if (st.own) buildings.push({ x: st.x, z: st.z, w: STOP_SIZE, d: STOP_SIZE, h: st.roof, kind: st.kind, stopId: st.id });

  const water = city.water ?? null;
  const river = city.river ?? null; // { x0, x1 }: a band of water running north-south
  for (const l of landmarks) buildings.push({ ...l });

  // Open places: quiz squares (the three A/B/C rings need room to choose),
  // squares named by the route, the take-off yard and the hospital grounds.
  const capsules = [];                                     // [a, b, radius]
  // A route with gates close together can ask for a shorter square
  // (course.quizPlaza), so the streets between them keep their buildings.
  const QP = { ...QUIZ_PLAZA, ...(course.quizPlaza ?? {}) };
  for (const g of gates) if (g.quiz !== undefined) {
    const n = g.normal;
    capsules.push([{ x: g.center.x - n.x * QP.before, z: g.center.z - n.z * QP.before }, { x: g.center.x + n.x * QP.after, z: g.center.z + n.z * QP.after }, QP.half]);
  }
  // the take-off yard runs a little way up the first leg: rivals start
  // side by side (up to 16 m apart) and need room to fall in line
  if (gates.length) {
    const s0 = course.start, f0 = pathPoints[1], L0 = Math.hypot(f0.x - s0.x, f0.z - s0.z) || 1;
    const n = { x: (f0.x - s0.x) / L0, z: (f0.z - s0.z) / L0 };     // toward the first objective
    const yard = course.yard ?? 60;   // a route with no rivals can keep a short yard
    capsules.push([{ x: s0.x, z: s0.z }, { x: s0.x + n.x * yard, z: s0.z + n.z * yard }, 20]);
  }
  const plazas = course.plazas ?? [];
  const overlap = (x, z, w, d, o, pad = 0) => Math.abs(x - o.x) < (w + o.w) / 2 + pad && Math.abs(z - o.z) < (d + o.d) / 2 + pad;
  const rectPointDist = (x, z, w, d, px, pz) => Math.hypot(Math.max(Math.abs(px - x) - w / 2, 0), Math.max(Math.abs(pz - z) - d / 2, 0));
  const pathDist = (x, z, w, d) => { let m = Infinity; for (const [a, b] of citySegs) m = Math.min(m, rectSegDist(x, z, w, d, a, b)); return m; };
  const startClear = city.startClear ?? 30;
  // Why a lot stays empty (null: it may be built on)
  const blockedBy = (x, z, w, d) => {
    if (water && x + w / 2 > water.xMin) return "water";
    if (river && x + w / 2 > river.x0 - 6 && x - w / 2 < river.x1 + 6) return "water";
    if (city.townRadius && Math.hypot(x - course.start.x, z - course.start.z) > city.townRadius) return "sand";
    for (const lm of landmarks) if (overlap(x, z, w, d, lm, lm.clearance ?? 12)) return "open";   // clearance 0: lots may stand right up to it (a billboard across a street)
    if (rectPointDist(x, z, w, d, course.start.x, course.start.z) < startClear) return "open";
    if (hospital && overlap(x, z, w, d, hospital, city.hospitalClear ?? 7)) return "open";
    for (const st of stops) if ((st.own || st.ground) && overlap(x, z, w, d, { x: st.x, z: st.z, w: STOP_SIZE, d: STOP_SIZE }, 2)) return "open";
    if (corridor > 0) for (const [a, b] of segments) if (rectSegDist(x, z, w, d, a, b) < corridor) return "open";
    for (const [a, b, r] of capsules) if (rectSegDist(x, z, w, d, a, b) < r) return "open";
    for (const p of plazas) if (overlap(x, z, w, d, p)) return "open";
    return null;
  };
  // Delivery maps: the legs between rooftops are flown at about 30 m, so
  // nothing on a leg stands higher than legCap, and nothing next to a stop
  // stands above its roof (you let down onto it from above).
  const heightCap = (x, z, w, d) => {
    let cap = Infinity;
    if (courier) {
      for (const [a, b] of segments) if (rectSegDist(x, z, w, d, a, b) < 30) cap = Math.min(cap, city.legCap ?? 26);
      for (const st of stops) if (overlap(x, z, w, d, { x: st.x, z: st.z, w: STOP_SIZE, d: STOP_SIZE }, STOP_CLEARANCE)) cap = Math.min(cap, st.roof - 1.5);
    }
    return cap;
  };

  // Map extent: the route's bounding box plus a margin of city.
  const M = city.margin ?? 320;
  const minX = Math.min(...cityPts.map((p) => p.x)) - M, maxX = Math.max(...cityPts.map((p) => p.x)) + M;
  const minZ = Math.min(...cityPts.map((p) => p.z)) - M, maxZ = Math.max(...cityPts.map((p) => p.z)) + M;
  const emptyCells = []; // scenery only (squares, parks, sand); no effect on flight
  const A = city.grid.avenue, S = city.grid.street;
  const ax = [], sz = [];
  for (let x = Math.floor((minX - (A.offset ?? 0)) / A.spacing) * A.spacing + (A.offset ?? 0); x <= maxX + A.spacing; x += A.spacing) ax.push(x);
  for (let z = Math.floor((minZ - (S.offset ?? 0)) / S.spacing) * S.spacing + (S.offset ?? 0); z <= maxZ + S.spacing; z += S.spacing) sz.push(z);
  const streets = { x: ax.map((c) => ({ c, half: A.width / 2 })), z: sz.map((c) => ({ c, half: S.width / 2 })) };
  const lotCfg = city.lots ?? DEFAULT_CITY.lots;
  const near = city.near, far = city.far, nearDist = city.nearDist ?? 110, tower = city.tower ?? { chance: 0 };
  const coarse = city.coarseDist ?? 260;          // beyond this, fewer and bigger lots (far scenery)

  const addLot = (x0, x1, z0, z1, dist) => {
    // draw every random number first so a skipped lot never shifts the city
    const hr = rand(), tr = rand(), sr = rand(), setN = rand() < 0.3 ? rand() * 2.5 : 0, setS = rand() < 0.3 ? rand() * 2.5 : 0;
    z0 += setN; z1 -= setS;
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
    if (w < 6 || d < 6) return;
    const why = blockedBy(x, z, w, d);
    if (why) { if (why !== "water") emptyCells.push({ x, z, w, d, kind: why }); return; }
    // nearer the route: taller (the street walls you fly between)
    const k = Math.min(1, Math.max(0, (dist - nearDist) / 160));
    const lo = near[0] + (far[0] - near[0]) * k, hi = near[1] + (far[1] - near[1]) * k;
    let h = lo + hr * (hi - lo);
    if (tr < tower.chance) h = tower.h[0] + hr * (tower.h[1] - tower.h[0]);
    if (city.supertall && tr > 1 - city.supertall && dist < 160) h = 125 + hr * 50;   // above the 120 m ceiling: fly around
    h = Math.min(h, heightCap(x, z, w, d));
    if (h < 6) { emptyCells.push({ x, z, w, d, kind: "open" }); return; }
    if (h > 70 && sr < 0.6 && Math.min(w, d) > 24) {
      // 1916-zoning "wedding cake": a full-lot base and a slimmer tower
      const s = Math.min(6, Math.min(w, d) * 0.18);
      buildings.push({ x, z, w, d, h: Math.min(h - 12, Math.max(40, h * (0.42 + sr * 0.25))), kind: "block" });
      buildings.push({ x, z, w: w - 2 * s, d: d - 2 * s, h, kind: "block" });
    } else buildings.push({ x, z, w, d, h, kind: "block" });
  };

  for (let i = 0; i < ax.length - 1; i++) for (let j = 0; j < sz.length - 1; j++) {
    const bx0 = ax[i] + A.width / 2, bx1 = ax[i + 1] - A.width / 2;
    const bz0 = sz[j] + S.width / 2, bz1 = sz[j + 1] - S.width / 2;
    const bx = (bx0 + bx1) / 2, bz = (bz0 + bz1) / 2, bw = bx1 - bx0, bd = bz1 - bz0;
    const dist = pathDist(bx, bz, bw, bd);
    const park = rand();
    if (park < (city.parkChance ?? 0) && dist > 30 && !blockedBy(bx, bz, bw, bd)) { emptyCells.push({ x: bx, z: bz, w: bw, d: bd, kind: "park" }); continue; }
    // a deep block is two rows of lots back to back, each facing its street
    const rows = bd > lotCfg.split ? [[bz0, bz0 + bd * (0.45 + rand() * 0.1)], null] : [[bz0, bz1]];
    if (rows[1] === null) rows[1] = [rows[0][1], bz1];
    for (const [z0, z1] of rows) {
      const fr = dist > coarse ? [lotCfg.frontage[1], lotCfg.frontage[1] * 1.4] : lotCfg.frontage;
      const n = Math.max(1, Math.round(bw / (fr[0] + rand() * (fr[1] - fr[0]))));
      const cuts = [bx0];
      for (let k = 1; k < n; k++) cuts.push(bx0 + (bw * (k + (rand() - 0.5) * 0.45)) / n);
      cuts.push(bx1);
      for (let k = 0; k < n; k++) addLot(cuts[k] + (k ? 0.25 : 0), cuts[k + 1] - (k < n - 1 ? 0.25 : 0), z0 + (z0 === bz0 ? 0 : 0.25), z1 - (z1 === bz1 ? 0 : 0.25), dist);
    }
  }

  // Rows of low flat stone tombs (mastabas) beside the big pyramids, as
  // in the real pyramid fields. Solid, and kept off the route.
  const tombRand = mulberry32(city.seed + 7919);
  for (const l of landmarks.filter((x) => x.shape === "pyramid" && x.w > 150)) {
    for (const side of [-1, 1]) for (let i = 0; i < 3; i++) for (let j = -3; j <= 3; j++) {
      const w = 18, d = 11, h = 4 + tombRand() * 3;
      const x = l.x + side * (l.w / 2 + 34 + i * 26), z = l.z + j * 26;
      if (pathDist(x, z, w, d) < 24 || rectPointDist(x, z, w, d, course.start.x, course.start.z) < startClear) continue;
      if (river && x + w / 2 > river.x0 - 6 && x - w / 2 < river.x1 + 6) continue;
      if (landmarks.some((m) => m !== l && overlap(x, z, w, d, m, 10))) continue;
      buildings.push({ x, z, w, d, h, kind: "mastaba" });
    }
  }

  // Desert maps: a ring of flat-topped rock mesas well outside the city.
  if (city.rocks) {
    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
    const R = Math.max(maxX - minX, maxZ - minZ) / 2 + 220;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + rand() * 0.2;
      const s = 90 + rand() * 120;
      buildings.push({ x: cx + Math.cos(a) * R, z: cz + Math.sin(a) * R, w: s, d: s * (0.6 + rand() * 0.6), h: 45 + rand() * 70, kind: "rock" });
    }
  }

  // Spatial index for the per-step queries (every drone, every step):
  // each cell lists the buildings whose footprint (plus the drone's
  // radius) reaches into it, so a query looks at a handful, not thousands.
  const CELL = 40;
  let index = null, indexed = -1;
  const near_ = (x, z) => {
    if (indexed !== buildings.length) {
      index = new Map(); indexed = buildings.length;
      for (const b of buildings) {
        const m = DRONE_RADIUS + 0.01;
        const [ex, ez] = b.rot ? boxExtent(b) : [b.w / 2, b.d / 2];
        const i0 = Math.floor((b.x - ex - m) / CELL), i1 = Math.floor((b.x + ex + m) / CELL);
        const j0 = Math.floor((b.z - ez - m) / CELL), j1 = Math.floor((b.z + ez + m) / CELL);
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = i * 100003 + j; let l = index.get(k); if (!l) index.set(k, (l = [])); l.push(b); }
      }
    }
    return index.get(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL)) ?? [];
  };

  const world = {
    course, gates, finish, stops, buildings, pathPoints, start: course.start, water, river, hub, streets, corridor,
    grid: { minX, maxX, minZ, maxZ, block: Math.min(A.spacing, S.spacing) }, emptyCells,

    // ---- the sea (null on a map without one)
    sea,
    // ground height at (x, z): the land or seabed (0 everywhere without a sea)
    floorAt,
    seabedAt: floorAt,
    // is the point under the water surface (and over water, not inside land)?
    isUnderwater,
    // how far below the surface the point is (0 above it, or without a sea)
    depthAt: (pos) => (isUnderwater(pos) ? sea.level - pos.y : 0),
    // depth of the water column at (x, z) (0 on land, or without a sea)
    waterDepthAt(x, z) { return sea ? Math.max(0, sea.level - floorAt(x, z)) : 0; },

    // Highest roof under (x, z) that the drone is above (1 m tolerance
    // for landing penetration); terrain is flat at 0.
    // A sloped face (pyramid) is ground only where the drone was already
    // at or above it before this step (`yPrev`): landing on it, or flying
    // downhill. Flying into it is a wall (collide), never a free ramp.
    groundHeight(x, z, y = Infinity, yPrev = y) {
      let g = sea ? floorAt(x, z) : 0;
      // rock (caves): its highest surface at or below the drone (1 m tolerance)
      if (sea?.rock) g = Math.max(g, sea.rock.topBelow(x, z, y + 1.0));
      for (const b of near_(x, z)) {
        const top = solidTop(b, x, z);
        if (b.shape === "pyramid" ? top <= yPrev + 0.05 : top <= y + 1.0) g = Math.max(g, top);
      }
      return g;
    },

    // Is the point (x, y, z) inside anything solid (within `pad` m)? The
    // ground, a building, a pyramid's slope, or a raised solid between its
    // y0 and h. (groundHeight(x, z) with no height counts a raised solid as a
    // full column, which is right for landing but wrong for "is this point
    // free": the camera uses this to stay out of walls but fly under arches.)
    solidAt(x, y, z, pad = 0) {
      if (y < (sea ? floorAt(x, z) : 0) + pad) return true;
      if (sea?.rock && sea.rock.solidAt(x, y, z, pad)) return true;
      for (const b of near_(x, z)) {
        if (b.shape === "pyramid") { if (y < solidTop(b, x, z) + pad) return true; continue; }
        // (boxLocal's rotation, inline: no array per solid per call; the chase
        // camera's spring arm asks this hundreds of times a frame, and among
        // the drowned city's ruins that was ~330 KB of garbage a frame)
        const dx = x - b.x, dz = z - b.z;
        let lx = dx, lz = dz;
        if (b.rot) { const c = Math.cos(b.rot), s = Math.sin(b.rot); lx = dx * c - dz * s; lz = dx * s + dz * c; }
        if (Math.abs(lx) <= b.w / 2 + pad && Math.abs(lz) <= b.d / 2 + pad && y < b.h + pad && y > (b.y0 ?? base) - pad) return true;
      }
      return false;
    },

    // Push the drone out of building walls and below the ceiling.
    // Returns true if a wall was touched this step. The world is shared
    // by every drone, so each drone counts its own bumps (DroneSim).
    // info (optional): filled with what was touched: info.what, the
    // solid's kind ("building" without one) or "rock" (a cave's rock), and
    // info.vertical, true when only a floor or a ceiling stopped the drone
    // (no wall): the water level tells a knock from resting on rock.
    collide(prev, flight, info = null) {
      let hit = false;
      const touched = (what, vertical) => {
        if (!info) return;
        if (!vertical && info.vertical !== false) { info.what = what; info.vertical = false; }   // a wall outranks a floor or a ceiling
        else if (!info.what) { info.what = what; info.vertical = vertical; }
      };
      const p = flight.pos;
      for (const b of near_(p.x, p.z)) {
        let inside, top = b.h;
        let allow = 1.0;                                   // landing penetration on flat roofs
        if (b.shape === "pyramid") {
          // the drone's centre against the sloped face, almost no allowance
          // (groundHeight no longer snaps a drone that flies into the face)
          const r = Math.max(Math.abs(p.x - b.x), Math.abs(p.z - b.z));
          inside = r <= b.w / 2;
          top = b.h * (1 - r / (b.w / 2));
          allow = 0.05;
        } else if (b.rot) {
          const [lx, lz] = boxLocal(b, p.x, p.z);
          inside = Math.abs(lx) <= b.w / 2 + DRONE_RADIUS && Math.abs(lz) <= b.d / 2 + DRONE_RADIUS;
        } else inside = Math.abs(p.x - b.x) <= b.w / 2 + DRONE_RADIUS && Math.abs(p.z - b.z) <= b.d / 2 + DRONE_RADIUS;
        // Sea maps: a solid with a y0 (a lintel, a cave roof, a hull) is a
        // ceiling to a drone that comes up under it: it stops below it.
        if (sea && b.y0 != null && inside && b.shape !== "pyramid" && prev.y + DRONE_HALF_HEIGHT <= b.y0 + 1e-9 && p.y + DRONE_HALF_HEIGHT > b.y0 && p.y < top) {
          p.y = b.y0 - DRONE_HALF_HEIGHT;
          if (flight.vel.y > 0) flight.vel.y = 0;
          hit = true;
          touched(b.kind ?? "building", true);
          continue;
        }
        // a raised solid: clear underneath it (the drone is about 0.3 m tall)
        if ((sea ? b.y0 != null : b.y0 > 0) && p.y + DRONE_HALF_HEIGHT < b.y0) inside = false;
        if (inside && p.y < top - allow) {
          p.x = prev.x; p.z = prev.z;
          flight.vel.x = 0; flight.vel.z = 0;
          hit = true;
          touched(b.kind ?? "building", false);
        }
      }
      // rock (caves): the drone's box (radius sideways, its 0.3 m height)
      // may not enter a solid cell. A move that only fails sideways is a
      // wall; one that only fails vertically, a floor or a ceiling.
      if (sea?.rock) {
        const R = sea.rock, r = DRONE_RADIUS;
        const touches = (x, y, z) => R.boxHits(x - r, x + r, y + 0.05, y + DRONE_HALF_HEIGHT, z - r, z + r);
        if (touches(p.x, p.y, p.z)) {
          if (!touches(prev.x, p.y, prev.z)) { p.x = prev.x; p.z = prev.z; flight.vel.x = 0; flight.vel.z = 0; touched("rock", false); }
          else if (!touches(p.x, prev.y, p.z)) { p.y = prev.y; flight.vel.y = 0; touched("rock", true); }
          else { p.x = prev.x; p.y = prev.y; p.z = prev.z; flight.vel.x = 0; flight.vel.y = 0; flight.vel.z = 0; touched("rock", false); }
          hit = true;
        }
      }
      if (p.y > ALTITUDE_CEILING) { p.y = ALTITUDE_CEILING; if (flight.vel.y > 0) flight.vel.y = 0; }
      return hit;
    },
  };
  return world;
}

// Which ring of a gate (if any) the segment a->b passed through.
// Returns the ring object or null. Standard plane-crossing test.
export function ringCrossed(gate, a, b) {
  const n = gate.normal;
  const da = (a.x - gate.center.x) * n.x + (a.z - gate.center.z) * n.z;
  const db = (b.x - gate.center.x) * n.x + (b.z - gate.center.z) * n.z;
  if (!(da < 0 && db >= 0)) return null; // must cross forwards
  const t = da / (da - db);
  const p = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), z: a.z + t * (b.z - a.z) };
  for (const ring of gate.rings) {
    if (Math.hypot(p.x - ring.x, p.y - ring.y, p.z - ring.z) <= RING_RADIUS) return ring;
  }
  return null;
}

export function onPad(world, pos) {
  const f = world.finish;
  return Math.hypot(pos.x - f.x, pos.z - f.z) <= PAD_RADIUS && Math.abs(pos.y - f.roof) < 0.01;
}
