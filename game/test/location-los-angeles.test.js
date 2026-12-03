// Los Angeles (src/locations/los-angeles.js), Dinner Rush's city: the
// landmarks are solid where they are drawn, the openings the guide leads
// through are really open (flown with the real DroneSim), the straight
// lines between pads stay under the 26 m cruise, and the route and the
// scenery are built from the same numbers.

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld, solidTop, landmarkPad, DRONE_RADIUS, ALTITUDE_CEILING } from "../src/sim/world.js";
import { MAPS } from "../src/sim/maps.js";
import { missionById, ROUTE_LA_DELIVERY } from "../src/sim/missions.js";
import { DroneSim } from "../src/sim/droneSim.js";
import {
  LA_STOPS, WHEEL, DONUT, VENICE_SIGN, CLAPPER, ARCH, PIER, SURFBOARDS, SIGN, HILLS, TACO, HOTDOG, FREEWAY,
  letterLayout, hillHeight, spokeAngles, palmSpots, PALM_CROWN, freewayRamps, rampColumns, rampTop, RAMP_SLICES, USC, LA_LANDMARKS,
} from "../src/locations/los-angeles.js";

const m = missionById("dinner-rush");
const LA = MAPS["los-angeles"];
const world = buildWorld(m.route, { map: LA });
const DT = 1 / 60;

// Fly straight at a fixed height: yaw 0 heads north (-z), PI south, -PI/2 east, PI/2 west.
function fly({ x, y, z, yaw, seconds = 4, forward = 1 }) {
  const d = new DroneSim({ start: { x, y: 0, z, yaw } });
  d.flight.pos.y = y; d.flight.airborne = true;
  for (let t = 0; t < seconds; t += DT) d.step({ forward, climb: 0, right: 0, yaw: 0 }, DT, world);
  return d;
}
// the guide (render/fx.js) runs from roof + 8 at one pad to roof + 8 at the next
const guideY = (a, b, t) => a.roof + 8 + (b.roof - a.roof) * t;
// where the straight leg a -> b crosses the plane z = zc (or x = xc)
const crossZ = (a, b, zc) => { const t = (zc - a.z) / (b.z - a.z); return { t, x: a.x + t * (b.x - a.x) }; };
const crossX = (a, b, xc) => { const t = (xc - a.x) / (b.x - a.x); return { t, z: a.z + t * (b.z - a.z) }; };
const S = LA_STOPS;

test("Dinner Rush flies in Los Angeles; the route's pads are the map's", () => {
  assert.equal(m.map, "los-angeles");
  assert.equal(m.victoria.code, "FT-04");
  assert.deepEqual(ROUTE_LA_DELIVERY.stops.map((s) => s.id), ["burger", "usc", "r1", "h1", "r2", "h2", "r3", "h3"]);
  for (const s of ROUTE_LA_DELIVERY.stops) if (LA_STOPS[s.id]) assert.deepEqual(s, LA_STOPS[s.id]);
  // Prof. Penkova's order: picked up on Out-N-Back Burger's roof, dropped on
  // the pad on USC's engineering roof, both read off the map by kind
  for (const [id, kind] of [["burger", "burger-pad"], ["usc", "usc-pad"]]) {
    const st = world.stops.find((s) => s.id === id), pad = world.buildings.find((b) => b.kind === kind);
    assert.ok(pad && Math.abs(st.x - pad.x) <= pad.w / 2 && Math.abs(st.z - pad.z) <= pad.d / 2 && st.roof === pad.h, id);
  }
  const prof = m.delivery.orders.find((o) => o.to === "usc");
  assert.equal(prof.from, "burger"); assert.match(world.stops.find((s) => s.id === "usc").name, /Penkova/); assert.match(prof.item, /AME 310/);
  assert.equal(m.route.finish.kind, "hub");
  assert.equal(m.delivery.pod, 1.6);
  for (const o of m.delivery.orders) assert.equal(o.promise, 45);
});

test("compact: the district is under 0.85 x 1.3 km, the route about 2.6 km", () => {
  const G = world.grid;
  // (Prof. Penkova's order reaches USC, south-east of the freeway stack)
  assert.ok(G.maxX - G.minX < 850 && G.maxZ - G.minZ < 1300, `${G.maxX - G.minX} x ${G.maxZ - G.minZ}`);
  const pts = world.pathPoints;
  let L = 0; for (let i = 0; i < pts.length - 1; i++) L += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
  // Prof. Penkova's order first: out to USC and back across town
  assert.ok(L > 2400 && L < 2700, `route ${L.toFixed(0)} m`);
});

// The test pilot moves on along a leg only once it is 26 m up and cruises at
// 32 m; a roof stops a drone only more than 1 m below its top (world.js
// lets a drone settle 1 m into a roof), so a solid up to 26 m is clear.
test("every straight leg between pads is clear for the 25-34 m cruise (raised solids count only where they are)", () => {
  // a box blocks a drone at height y when y0 - 0.3 <= y < h - 1 (world.js collide)
  const blocks = (b, x, z) => {
    if (b.shape === "pyramid") return solidTop(b, x, z) > 25;
    if (Math.abs(x - b.x) > b.w / 2 + DRONE_RADIUS || Math.abs(z - b.z) > b.d / 2 + DRONE_RADIUS) return false;
    return (b.y0 ?? 0) - 0.3 <= 34 && b.h - 1 > 25;
  };
  const pts = [{ ...m.route.start, roof: 0 }, ...world.stops, { ...m.route.finish }];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z);
    for (let d = 0; d <= L; d += 1) {
      const x = a.x + ((b.x - a.x) * d) / L, z = a.z + ((b.z - a.z) * d) / L;
      for (const off of [-3, -1.5, 0, 1.5, 3]) {
        const px = x + (-(b.z - a.z) / L) * off, pz = z + ((b.x - a.x) / L) * off;
        const hit = world.buildings.filter((bb) => blocks(bb, px, pz));
        assert.equal(hit.length, 0, `leg ${i} at (${px.toFixed(1)}, ${pz.toFixed(1)}): ${hit.map((h) => h.kind).join(", ")}`);
      }
    }
  }
});

test("nothing stands over a pad, and the cut-out zone round each pad is clear", () => {
  for (const s of world.stops) {
    for (let r = 0; r <= 6; r += 1) for (let a = 0; a < 6.28; a += 0.4) {
      const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r;
      const above = world.buildings.filter((b) => b.stopId !== s.id && solidTop(b, x, z) > s.roof);
      assert.equal(above.length, 0, `${s.name}: ${above.map((b) => b.kind).join(", ")} over the pad at r ${r}`);
    }
  }
});

test("the giant Ferris wheel: the taco-to-lifeguard leg goes through it, at cruise height and at the guide's", () => {
  assert.ok(2 * WHEEL.R >= 70 && WHEEL.hub + WHEEL.R > 75, `${2 * WHEEL.R} m across, top ${WHEEL.hub + WHEEL.R} m`);
  const r0 = WHEEL.R - WHEEL.band;
  const c = crossZ(S.r1, S.h1, WHEEL.z), dx = c.x - WHEEL.x;
  assert.ok(Math.abs(dx - 20) < 0.01, `crosses ${dx.toFixed(1)} m east of the hub`);
  // every height from the guide's (pad roof + 8) to the top of the test pilot's cruise is inside the
  // rim, between the spokes at 0 and -60 degrees, clear of them by more than the drone's size
  for (let y = guideY(S.r1, S.h1, c.t); y <= 34; y += 0.5) {
    const r = Math.hypot(dx, y - WHEEL.hub), ang = (Math.atan2(y - WHEEL.hub, dx) * 180) / Math.PI;
    assert.ok(r < r0 - 1, `y ${y.toFixed(1)}: ${r.toFixed(1)} m from the hub, rim from ${r0} m`);
    assert.ok(ang < -2.5 && ang > -57.5, `y ${y.toFixed(1)}: ${ang.toFixed(1)} degrees`);
  }
  // fly it at both heights: north to south, no bump
  for (const y of [guideY(S.r1, S.h1, c.t), 30]) {
    const d = fly({ x: c.x, y, z: WHEEL.z - 22, yaw: Math.PI });
    assert.equal(d.bumps, 0, `at ${y.toFixed(1)} m`);
    assert.ok(d.flight.pos.z > WHEEL.z + 10, `through (${d.flight.pos.z.toFixed(1)})`);
  }
  // the rim band, the hub and a spoke are solid
  for (const [x, yy] of [[WHEEL.x + WHEEL.R - WHEEL.band / 2, WHEEL.hub], [WHEEL.x, WHEEL.hub], [WHEEL.x, WHEEL.hub - WHEEL.R + 1.5]]) {
    const hit = fly({ x, y: yy, z: WHEEL.z - 22, yaw: Math.PI });
    assert.ok(hit.bumps >= 1 && hit.flight.pos.z < WHEEL.z, `solid at (${(x - WHEEL.x).toFixed(1)}, ${yy.toFixed(1)})`);
  }
  // a spoke (0.8 m thick): like any roof (world.js) it stops a drone more than 1 m below its top and
  // lifts one that meets it higher up; nothing passes through it
  const sx = WHEEL.x + 15, sy = WHEEL.hub;
  for (let dy = -0.6; dy <= 0.6; dy += 0.2) {
    const d = fly({ x: sx, y: sy + dy, z: WHEEL.z - 22, yaw: Math.PI });
    assert.ok((d.bumps >= 1 && d.flight.pos.z < WHEEL.z) || d.flight.pos.y >= sy + WHEEL.spokeW / 2 - 0.01, `spoke at ${dy.toFixed(1)}: z ${d.flight.pos.z.toFixed(1)} y ${d.flight.pos.y.toFixed(2)}`);
  }
  // the six spokes are 60 degrees apart, one level with the hub
  assert.deepEqual(spokeAngles().map((a) => Math.round((a * 180) / Math.PI)), [0, 60, 120, 180, 240, 300]);
});

test("the VENICE sign hangs over Windward Ave: the lifeguard-to-donut leg runs up the street under it", () => {
  assert.equal(S.h1.z, S.r2.z);
  assert.equal(VENICE_SIGN.z, S.h1.z);
  const y = guideY(S.h1, S.r2, crossX(S.h1, S.r2, VENICE_SIGN.x).t);
  assert.ok(y > VENICE_SIGN.y0 && y < VENICE_SIGN.h + 1, `the guide (${y.toFixed(1)} m) meets the sign: under it or over`);
  const under = fly({ x: VENICE_SIGN.x - 30, y: VENICE_SIGN.y0 - 3, z: VENICE_SIGN.z, yaw: -Math.PI / 2 });
  assert.equal(under.bumps, 0); assert.ok(under.flight.pos.x > VENICE_SIGN.x + 5);
  const into = fly({ x: VENICE_SIGN.x - 30, y: (VENICE_SIGN.y0 + VENICE_SIGN.h) / 2, z: VENICE_SIGN.z, yaw: -Math.PI / 2 });
  assert.ok(into.bumps >= 1 && into.flight.pos.x < VENICE_SIGN.x);
});

test("the giant donut (23 m across): leave the drive-in through the hole, toward the lofts", () => {
  const c = crossZ(S.r2, S.h2, DONUT.z), y = guideY(S.r2, S.h2, c.t), hole = DONUT.R - DONUT.r;
  assert.ok(Math.abs(c.x - DONUT.x) < 0.01 && Math.abs(y - DONUT.cy) < hole - 1.5, `leg at x ${c.x.toFixed(1)}, guide ${y.toFixed(1)} m, hole ${DONUT.cy} +/- ${hole} m`);
  assert.ok(2 * (DONUT.R + DONUT.r) > 22);
  const through = fly({ x: DONUT.x, y, z: DONUT.z + 8, yaw: 0, seconds: 1.9 });
  assert.equal(through.bumps, 0); assert.ok(through.flight.pos.z < DONUT.z - 3, `${through.flight.pos.z.toFixed(1)}`);
  const dough = fly({ x: DONUT.x, y: DONUT.cy + DONUT.R, z: DONUT.z + 8, yaw: 0, seconds: 1.9 });
  assert.ok(dough.bumps >= 1 && dough.flight.pos.z > DONUT.z);
  assert.ok(DONUT.cy + DONUT.R + DONUT.r < 25, "its top is under the cruise");
});

test("lights, camera, action: the clapperboard over Hollywood Blvd, on the lofts-to-hot-dogs leg", () => {
  assert.equal(CLAPPER.x, S.h2.x); assert.equal(CLAPPER.x, S.r3.x);
  const y = guideY(S.h2, S.r3, (CLAPPER.z - S.h2.z) / (S.r3.z - S.h2.z));
  assert.ok(y < CLAPPER.y0 - 0.5 && y > CLAPPER.y0 - 3, `guide ${y.toFixed(1)} m, slate from ${CLAPPER.y0} m`);
  // start in the Boulevard, fly north under the slate to the stand's forecourt
  const under = fly({ x: CLAPPER.x, y: y, z: CLAPPER.z + 5, yaw: 0, seconds: 2.5 });
  assert.equal(under.bumps, 0); assert.ok(under.flight.pos.z < CLAPPER.z - 4);
  const into = fly({ x: CLAPPER.x, y: CLAPPER.y0 + 2, z: CLAPPER.z + 5, yaw: 0, seconds: 2.5 });
  assert.ok(into.bumps >= 1 && into.flight.pos.z > CLAPPER.z);
  // between the legs: 17 m of street
  assert.ok(CLAPPER.span - 1 > 16);
});

test("HOLLYWOOD: letters 1.8 times real size on the slope above the villa; fly a gap and an O", () => {
  const L = letterLayout();
  assert.equal(L.map((l) => l.ch).join(""), "HOLLYWOOD");
  const span = L[8].x0 + L[8].W - L[0].x0;
  assert.ok(span > 1.8 * 106 && span < 1.8 * 138, `end to end ${span.toFixed(1)} m (real: 350-450 ft, times 1.8)`);
  assert.ok(Math.abs(SIGN.H - 13.7 * 1.8) < 1e-9 && SIGN.gap > 8);
  for (const l of L) {
    assert.ok(l.W >= 9.4 * 1.8 - 1e-9 && l.W <= 12 * 1.8 + 1e-9, `${l.ch} ${l.W} m wide`);
    assert.ok(Math.abs(l.base - hillHeight(l.x0 + l.W / 2, l.z)) < 3, `${l.ch} stands on the slope`);
    assert.ok(l.base > S.h3.roof, `${l.ch} stands above the villa`);
  }
  // off every delivery leg: nobody has to thread it, everybody sees it
  const pts = [m.route.start, ...world.stops, m.route.finish];
  for (let i = 0; i < pts.length - 1; i++) assert.ok(crossZ(pts[i], pts[i + 1], SIGN.z).t < 0 || crossZ(pts[i], pts[i + 1], SIGN.z).t > 1);
  // fly north through the gap between Y and W, and through the first O's hole
  const gapX = (L[4].x0 + L[4].W + L[5].x0) / 2;
  const g = fly({ x: gapX, y: L[4].base + 12, z: SIGN.z + 20, yaw: 0, seconds: 3 });
  assert.equal(g.bumps, 0); assert.ok(g.flight.pos.z < SIGN.z - 4, `past the letters (${g.flight.pos.z.toFixed(1)})`);
  const O = L[1];
  const o = fly({ x: O.x0 + O.W / 2, y: O.base + SIGN.H / 2, z: SIGN.z + 20, yaw: 0, seconds: 3 });
  assert.equal(o.bumps, 0); assert.ok(o.flight.pos.z < SIGN.z - 4);
  // the strokes are solid
  const Lh = L[2];
  const hit = fly({ x: Lh.x0 + SIGN.s / 2, y: Lh.base + 14, z: SIGN.z + 20, yaw: 0, seconds: 3 });
  assert.ok(hit.bumps >= 1 && hit.flight.pos.z > SIGN.z);
});

test("Santa Monica Pier: fly under the entrance arch and under the deck between the pilings", () => {
  const arch = fly({ x: ARCH.x + 12, y: ARCH.y0 - 1.5, z: ARCH.z, yaw: Math.PI / 2, seconds: 3 });
  assert.equal(arch.bumps, 0); assert.ok(arch.flight.pos.x < ARCH.x - 5);
  const sign = fly({ x: ARCH.x + 12, y: (ARCH.y0 + ARCH.h) / 2, z: ARCH.z, yaw: Math.PI / 2, seconds: 3 });
  assert.ok(sign.bumps >= 1 && sign.flight.pos.x > ARCH.x);
  // under the deck, between piling rows (z -83.5 and -76.5), west from the beach end
  const under = fly({ x: -300, y: 1.4, z: PIER.z, yaw: Math.PI / 2, seconds: 4 });
  assert.equal(under.bumps, 0); assert.ok(under.flight.pos.x < -320);
  assert.equal(world.groundHeight(-330, PIER.z, PIER.deck + 2), PIER.deck, "you can land on the deck");
});

test("giant surfboards: fly between them; the taco and the hot dog sit off the pads", () => {
  const z = SURFBOARDS.z + SURFBOARDS.step / 2;
  const between = fly({ x: SURFBOARDS.x + 20, y: 8, z, yaw: Math.PI / 2, seconds: 4 });
  assert.equal(between.bumps, 0); assert.ok(between.flight.pos.x < SURFBOARDS.x - 5);
  const board = fly({ x: SURFBOARDS.x + 20, y: 8, z: SURFBOARDS.z, yaw: Math.PI / 2, seconds: 4 });
  assert.ok(board.bumps >= 1);
  // more than the winch zone's radius (5 m) plus the drone from the pad centres
  assert.ok(Math.abs(TACO.x - S.r1.x) - TACO.t / 2 > 5.5);
  assert.ok(Math.abs(HOTDOG.z - S.r3.z) - HOTDOG.bun > 5.5);
});

test("hills: the drawn faces are the solid faces; the sign's slope and the villa sit low enough", () => {
  for (const [x, z] of [[0, -505], [-200, -650], [150, -700], [-60, -662]]) {
    const top = Math.max(0, ...world.buildings.filter((b) => b.shape === "pyramid").map((b) => solidTop(b, x, z)));
    assert.ok(Math.abs(top - hillHeight(x, z)) < 1e-9);
  }
  assert.ok(HILLS.every((h) => h.w <= 150), "no pyramid wide enough to get tomb fields");
  assert.ok(HILLS.every((h) => h.h < ALTITUDE_CEILING), "every peak can be flown over");
  for (let x = -11; x <= 11; x += 1) for (let z = S.h3.z - 11; z <= S.h3.z + 11; z += 1) assert.ok(hillHeight(x, z) <= S.h3.roof - 2);
  // round the villa's walls the slope is at least 4 m below its roof: it shows as a house on the hill
  for (let k = -11; k <= 11; k++) for (const [x, z] of [[k, S.h3.z - 11], [k, S.h3.z + 11], [-11, S.h3.z + k], [11, S.h3.z + k]]) assert.ok(hillHeight(x, z) < S.h3.roof - 4);
  // no city lots on the hills
  assert.ok(!world.buildings.some((b) => b.kind === "block" && b.z < -386 + b.d / 2));
});

test("the freeways: the east-west deck at 8 m, the north-south one at 17 m; the lofts leg crosses the stack above them", () => {
  const fw = world.buildings.filter((b) => b.kind === "la-freeway");
  assert.ok(Math.max(...fw.map((b) => b.h)) < 25);
  // under the east-west deck along the north-south avenue (x = 0) at street level
  const under = fly({ x: FREEWAY.nsX + 3.5, y: 4, z: 30, yaw: 0, seconds: 4 });
  assert.equal(under.bumps, 0); assert.ok(under.flight.pos.z < -10, `${under.flight.pos.z.toFixed(1)}`);
});

// The user saw the old ramps as deck slabs "floating, stepping oddly in
// mid-air": each ramp is now one even slope from the deck's end to the
// street, drawn as a sloped slab, its solids thin slices under it.
test("the freeway ramps slope evenly from each deck to the street: no floating steps, slices under 1 m apart", () => {
  for (const [T, ew] of [[FREEWAY.ewY + FREEWAY.thick, true], [FREEWAY.nsY + FREEWAY.thick, false]]) {
    const slices = freewayRamps().filter((r) => (ew ? r.z === FREEWAY.ewZ && r.x < FREEWAY.ewX0 : r.x === FREEWAY.nsX && r.z < FREEWAY.nsZ0))
      .sort((a, b) => (ew ? b.x - a.x : b.z - a.z));          // from the deck's end outward
    assert.equal(slices.length, RAMP_SLICES);
    let prevTop = T + 1.0;
    slices.forEach((r, i) => {
      const s0 = ew ? FREEWAY.ewX0 - (r.x + r.w / 2) : FREEWAY.nsZ0 - (r.z + r.d / 2), s1 = s0 + (ew ? r.w : r.d);
      // the drawn surface over this slice lies inside the slice (between its top and its bottom)
      for (const s of [s0, (s0 + s1) / 2, s1]) { const y = rampTop(T, s); assert.ok(y <= r.h - 0.99 && y >= (r.y0 ?? 0), `${ew ? "EW" : "NS"} slice ${i}: surface ${y.toFixed(2)} in ${r.y0}..${r.h}`); }
      // contiguous: each slice starts where the last ended, and steps down under 1 m (the drone is lifted over it)
      if (i > 0) assert.ok(Math.abs(s0 - (i * FREEWAY.rampLen) / RAMP_SLICES) < 1e-9);
      assert.ok(prevTop - r.h >= 0 && prevTop - r.h < 1, `step ${(prevTop - r.h).toFixed(2)} m`);
      prevTop = r.h;
    });
    // it starts level with the deck and ends on the street
    assert.ok(Math.abs(slices[0].h - (T + 1.0)) < 1e-9);
    assert.ok(rampTop(T, FREEWAY.rampLen) === 0 && slices.at(-1).y0 === 0);
  }
  // every pier under a ramp reaches the slab's underside
  for (const c of rampColumns()) {
    const s = c.ew ? FREEWAY.ewX0 - c.x : FREEWAY.nsZ0 - c.z, T = c.ew ? FREEWAY.ewY + FREEWAY.thick : FREEWAY.nsY + FREEWAY.thick;
    assert.ok(Math.abs(c.h - (rampTop(T, s) - FREEWAY.thick)) < 1e-9 && c.h > 2.5);
  }
  // the solids are in the world
  const fw = world.buildings.filter((b) => b.kind === "la-freeway");
  assert.ok(fw.length >= 2 * RAMP_SLICES + rampColumns().length);
});

test("tall palms (the fan palms of Ocean Front Walk) are solid and stay under the cruise", () => {
  const spots = palmSpots();
  assert.ok(spots.length > 80);
  for (const p of spots) assert.ok(p.h + PALM_CROWN.up < 25, "crown under 25 m");
  const p = spots.find((q) => q.z > 200);
  const d = fly({ x: p.x, y: p.h - 5, z: p.z + 15, yaw: 0, seconds: 3 });
  assert.ok(d.bumps >= 1, "a trunk is solid");
});

test("the coast and the hills are zero-height zones far off the radar: nothing to hit, no lots", () => {
  const zones = world.buildings.filter((b) => b.kind === "la-coast" || b.kind === "la-hillzone");
  assert.equal(zones.length, 3);
  for (const z of zones) {
    assert.equal(z.h, 0);
    for (const s of [...world.stops, m.route.start]) assert.ok(Math.abs(z.x - s.x) > 1000, "its centre is off the HUD radar (which draws a building by its centre within 380 m)");
  }
  // no lot west of Ocean Front Walk
  assert.ok(!world.buildings.some((b) => b.kind === "block" && b.x - b.w / 2 < -168));
  // the landmark count stays reasonable for the per-step collision index
  assert.ok(LA.city.landmarks.length < 1500, `${LA.city.landmarks.length}`);
});

// USC (the user: "implement USC in LA, on the side": Tommy Trojan, Doheny,
// Bovard, the Trojan helmet, Viterbi, and a pad for Prof. Penkova's
// AME 310 delivery). It stands clear of the old LA pieces, and its pad is
// a flat, open rooftop the route can find by kind.
test("USC: a campus of its own south-east of the stack, clear of the pier, the wheel, the freeways and Hollywood", () => {
  const U = USC, inCampus = (b) => b.x + b.w / 2 > U.x0 && b.x - b.w / 2 < U.x1 && b.z + b.d / 2 > U.z0 && b.z - b.d / 2 < U.z1;
  for (const b of LA_LANDMARKS) {
    if (b.h <= 0 || b.shape === "pyramid") continue;
    if (inCampus(b)) assert.ok(b.kind.startsWith("usc-") || b.kind === "la-palm", `${b.kind} at (${b.x}, ${b.z}) is inside the campus`);
    if (b.kind.startsWith("usc-")) assert.ok(inCampus(b) && b.h < ALTITUDE_CEILING - 60, `${b.kind} stays on campus, under 60 m`);
  }
  // the freeways' landscaped verges stay outside it
  assert.ok(U.z0 > FREEWAY.ewZ + FREEWAY.w / 2 + 20 && U.x0 > FREEWAY.nsX + FREEWAY.w / 2 + 20);
  // the pieces are all there
  for (const k of ["usc-gate", "usc-doheny", "usc-vkc", "usc-bovard", "usc-viterbi", "usc-pad", "usc-tommy", "usc-helmet"]) assert.ok(LA_LANDMARKS.some((b) => b.kind === k), k);
  // no lots or streets on campus: its zone's centre is far off the radar
  const zone = LA_LANDMARKS.find((b) => b.kind === "usc-campus");
  assert.ok(zone.h === 0 && zone.x - zone.w / 2 === U.x0 && Math.abs(zone.x) > 1000);
  assert.ok(!world.buildings.some((b) => b.kind === "block" && b.x > U.x0 && b.x < U.x1 && b.z > U.z0 && b.z < U.z1));
});

test("USC: the pad on the engineering roof is flat, open to the sky, the size of a stop's winch zone, and found by kind", () => {
  const U = USC, pads = LA_LANDMARKS.filter((b) => b.kind === "usc-pad");
  assert.equal(pads.length, 1);
  const p = pads[0], bldg = LA_LANDMARKS.find((b) => b.kind === "usc-viterbi");
  assert.ok(p.w >= 14 && p.d >= 14 && Math.abs(p.h - (bldg.h + U.pad.t)) < 1e-9 && p.y0 === bldg.h, "a 16 m deck on the roof");
  const found = landmarkPad(LA_LANDMARKS, { kind: "usc-pad" });
  assert.ok(found && found.clear >= 7 && Math.abs(found.x - U.pad.x) < 0.01 && Math.abs(found.z - U.pad.z) < 0.01, JSON.stringify(found));
  // open sky over the whole deck, and nothing over 20 m within 20 m of its centre
  for (const b of world.buildings) {
    if (b.kind === "usc-pad" || b.kind === "usc-viterbi" || b.shape === "pyramid" || b.h <= 0 || b.stopId === "usc") continue;
    const dx = Math.max(0, Math.abs(b.x - p.x) - b.w / 2), dz = Math.max(0, Math.abs(b.z - p.z) - b.d / 2);
    if (Math.hypot(dx, dz) < p.w / 2) assert.ok(false, `${b.kind} over the pad`);
    if (Math.hypot(dx, dz) < 20) assert.ok(b.h <= p.h + 4, `${b.kind} ${b.h} m tall beside the pad`);
  }
  // the towers stand well away from it
  for (const k of ["usc-bovard", "usc-vkc", "usc-doheny"]) for (const b of LA_LANDMARKS.filter((q) => q.kind === k)) assert.ok(Math.hypot(b.x - p.x, b.z - p.z) > 60, k);
});
