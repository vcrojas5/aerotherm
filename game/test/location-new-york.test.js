// New York (src/locations/new-york.js): the map First Delivery is flown
// on. Checks the plan (compact, the landmarks where Midtown has them),
// that every set piece you fly through really is open where you fly and
// solid where it is drawn, and that keyboard pilots fly the level
// through those openings: quick ones without a single bump.

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld, solidTop, landmarkPad, DRONE_RADIUS, DRONE_HALF_HEIGHT, RING_RADIUS, ALTITUDE_CEILING } from "../src/sim/world.js";
import { MAPS } from "../src/sim/maps.js";
import { missionById } from "../src/sim/missions.js";
import { Session } from "../src/sim/session.js";
import { kbRun, autoFly } from "../src/sim/autopilot.js";
import { newYork, nyLandmarks, LIBERTY, BURGER, APPLE, MARQUEE, BRIDGE, ESB, TS, AVE, ST } from "../src/locations/new-york.js";

const mission = missionById("first-delivery");
const world = () => buildWorld(mission.route, { map: MAPS["new-york"] });
const STYLES = { quick: { react: 0.15, yawTol: 5 }, sloppy: { react: 0.35, yawTol: 10 } };
const SEEDS = [7919, 15838, 23757];

// Is a drone centred at (x, y, z) inside any solid (the same rule as world.collide)?
function hits(w, x, y, z) {
  for (const b of w.buildings) {
    if (b.shape === "pyramid") { if (y < solidTop(b, x, z)) return b; continue; }
    if (Math.abs(x - b.x) > b.w / 2 + DRONE_RADIUS || Math.abs(z - b.z) > b.d / 2 + DRONE_RADIUS) continue;
    if (b.y0 > 0 && y + DRONE_HALF_HEIGHT < b.y0) continue;
    if (y < b.h - 1.0) return b;
  }
  return null;
}

test("First Delivery is flown in New York; its quiz, stars and FT-01 tag are unchanged", () => {
  assert.equal(MAPS["new-york"], newYork);
  assert.equal(mission.map, "new-york");
  assert.deepEqual(mission.quiz, ["heat-source", "fan-law", "first-law", "bernoulli", "payload"]);
  assert.equal(mission.route.gates.filter((g) => g.quiz !== undefined).length, 5);
  assert.equal(mission.route.gates.length, 5, "every gate is a quiz gate");
  // the medicine is picked up on the deck at Lady Liberty's feet (read off
  // the map by the deck solid's kind) and dropped on the hospital roof
  const w = world(), [up, drop] = w.stops;
  const deck = w.buildings.find((b) => b.kind === "liberty-deck");
  assert.ok(Math.abs(up.x - deck.x) <= deck.w / 2 && Math.abs(up.z - deck.z) <= deck.d / 2 && up.roof === deck.h);
  assert.ok(drop.at === "finish" && drop.x === w.finish.x && drop.roof === w.finish.roof);
  assert.deepEqual(mission.delivery.orders.map((o) => [o.from, o.to]), [["liberty", "hospital"]]);
  assert.deepEqual(mission.victoria, { code: "FT-01", name: "Nominal conditions" });
  assert.equal(mission.ambient, 25);
  assert.equal(mission.stars.length, 3);
});

test("compact: the district is under 1.1 km across and the route about 1.1 km (up to the statue and back down 5th)", () => {
  const w = world(), G = w.grid;
  assert.ok(G.maxX - G.minX < 1100 && G.maxZ - G.minZ < 1100, `${G.maxX - G.minX} x ${G.maxZ - G.minZ}`);
  let len = 0;
  for (let i = 0; i < w.pathPoints.length - 1; i++) len += Math.hypot(w.pathPoints[i + 1].x - w.pathPoints[i].x, w.pathPoints[i + 1].z - w.pathPoints[i].z);
  assert.ok(len > 1000 && len < 1250, `route ${len.toFixed(0)} m`);
});

test("the plan keeps Midtown's order: Flatiron and Liberty south, the Empire State at 34th, Times Square on 7th, Central Park north", () => {
  const w = world(), k = (kind) => w.buildings.filter((b) => b.kind === kind);
  const c = (kind) => { const l = k(kind); return { x: l.reduce((a, b) => a + b.x, 0) / l.length, z: l.reduce((a, b) => a + b.z, 0) / l.length }; };
  assert.ok(c("flatiron").z > 0 && c("liberty").z < ST.s42 && c("liberty").z > ST.s45 && Math.abs(c("liberty").x - AVE.fifth) < 1, "Flatiron below 23rd, Liberty on Fifth Avenue between 42nd and 45th");
  assert.ok(c("esb").x < AVE.fifth && c("esb").z > ST.s34, "the Empire State: west of 5th, south of 34th");
  assert.ok(c("macys").z < ST.s34 && c("macys").x < AVE.sixth, "Macy's: north side of 34th, west of 6th");
  assert.ok(Math.abs(c("one-ts").x - AVE.seventh) < 40 && c("one-ts").z < ST.s42, "One Times Square on 7th, north of 42nd");
  assert.ok(c("st-pats").x > AVE.fifth && c("st-pats").z < ST.s50, "St Patrick's: east of 5th, north of 50th");
  assert.ok(c("chrysler").x > AVE.park && Math.abs(c("chrysler").z - ST.s42) < 50, "the Chrysler Building on 42nd, east of Park");
  const cp = k("central-park")[0];
  assert.ok(cp.z + cp.d / 2 <= ST.s59 && cp.x + cp.w / 2 <= AVE.fifth, "Central Park: north of 59th, west of 5th");
  // larger than life, and they tower over the route
  assert.ok(LIBERTY.torchTop > 80 && Math.max(...k("esb").map((b) => b.h)) > 250);
});

// The chase camera, measured in the game at 1440x900 (62 degree vertical
// field of view, pitched 9-11 degrees down behind the drone), sees about
// 20 degrees above level. Lady Liberty must fit under that from the pad
// and from the first leg, with nothing in the way down Fifth Avenue.
test("Lady Liberty stands at the head of Fifth Avenue: whole in view from the take-off pad and the first leg", () => {
  const w = world(), S = LIBERTY, TOP = 20 * Math.PI / 180;
  assert.ok(Math.abs(S.x - AVE.fifth) < 1 && S.face.z === 1 && S.face.x === 0, "in the avenue's axis, facing south down it");
  const own = (b) => b.kind === "liberty" || b.kind === "liberty-deck" || b.kind === "ny-plaza";
  for (const [z, y] of [[0, 0], [-20, 8], [-40, 18], [-60, 18]]) {
    const cam = { x: 0, y: y + 1.9, z: z + 3.6 }, d = cam.z - S.z;
    // her flame and her pedestal's foot are inside the view's top and bottom
    assert.ok(Math.atan2(S.torchTop - cam.y, d) < TOP, `torch in view from z=${z}, y=${y}`);
    // and nothing stands between the camera and her flame, crown or pedestal
    for (const ty of [S.torchTop - 1, S.figTop - 2, S.pedTop - 2, S.baseH + 2]) {
      for (let t = 0.02; t < 1; t += 0.01) {
        const x = cam.x + t * (S.x - cam.x), yy = cam.y + t * (ty - cam.y), zz = cam.z + t * (S.z + S.pedW / 2 + 1 - cam.z);
        const b = w.buildings.find((b) => !own(b) && b.h > 0.1 && Math.abs(x - b.x) < b.w / 2 && Math.abs(zz - b.z) < b.d / 2 && yy < b.h && yy > (b.y0 ?? 0));
        assert.equal(b, undefined, `the view from z=${z} to y=${ty} is blocked by ${b?.kind}`);
      }
    }
  }
  // still larger than life: the figure is bigger than the real 46 m one
  assert.ok(S.k >= 1.2 && S.torchTop > 80, "bigger than the real figure");
});

test("Lady Liberty's deck: one flat solid in front of her feet, open sky above, room for a landing pad", () => {
  const w = world(), S = LIBERTY, D = S.deck;
  const decks = w.buildings.filter((b) => b.kind === "liberty-deck");
  assert.equal(decks.length, 1);
  const k = decks[0];
  assert.equal(k.h, S.pedTop);
  assert.deepEqual([k.x, k.z, k.w, k.d], [D.x, D.z, D.w, D.d]);
  assert.ok(D.d >= 7 && D.w >= 7, "a 3 m pad and the drone fit on it");
  assert.ok(D.z > S.z, "in front of her (south, toward the pad)");
  // open sky: nothing over the deck (inset by the drone's radius) up to the ceiling
  for (let x = k.x - k.w / 2 + 1; x <= k.x + k.w / 2 - 1; x += 1) for (let z = k.z - k.d / 2 + 1; z <= k.z + k.d / 2 - 1; z += 1)
    for (let y = k.h + 0.5; y < ALTITUDE_CEILING; y += 2) assert.equal(hits(w, x, y, z), null, `(${x}, ${y}, ${z}) over the deck`);
  // ...and the deck itself is solid: you land on it
  assert.equal(hits(w, k.x, k.h - 1.5, k.z)?.kind, "liberty-deck");
  assert.equal(solidTop(k, k.x, k.z) ?? k.h, k.h);
  // world.js's own pad finder puts a stop there with room for the 5 m winch zone
  const pad = landmarkPad(nyLandmarks(), { kind: "liberty-deck" });
  assert.ok(pad && pad.roof === S.pedTop && pad.clear >= 5, JSON.stringify(pad));
  assert.ok(Math.abs(pad.x - D.x) <= D.w / 2 && Math.abs(pad.z - D.z) <= D.d / 2);
});

test("no two set pieces stand inside each other, and nothing stands in a street lot's place", () => {
  const L = nyLandmarks();
  const ov = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.01 && Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 0.01 && Math.max(a.y0 ?? 0, b.y0 ?? 0) < Math.min(a.h, b.h);
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const a = L[i], b = L[j];
    if (a.kind === b.kind || a.h <= 0.1 || b.h <= 0.1) continue;   // a lawn may lie under a statue
    assert.ok(!ov(a, b), `${a.kind} at (${a.x}, ${a.z}) overlaps ${b.kind} at (${b.x}, ${b.z})`);
  }
  // the city's own lots never overlap a set piece
  const w = world();
  for (const b of w.buildings.filter((x) => x.kind === "block")) for (const l of L.filter((x) => x.h > 0.1)) assert.ok(!ov(b, l), `a lot overlaps ${l.kind}`);
});

// The straight line between gates (the line the drone holds), checked
// against every solid with the drone's own size.
function lineClear(w, from, to, step = 1) {
  const L = Math.hypot(to.x - from.x, to.z - from.z), bad = [];
  for (let d = 0; d <= L; d += step) {
    const t = d / L, x = from.x + t * (to.x - from.x), z = from.z + t * (to.z - from.z), y = from.y + t * (to.y - from.y);
    for (const dy of [-1.2, 0, 1.2]) { const b = hits(w, x, y + dy, z); if (b) bad.push(`${b.kind} at (${x.toFixed(0)}, ${(y + dy).toFixed(1)}, ${z.toFixed(0)})`); }
  }
  return bad;
}

test("the fly-throughs are open on the flight line and solid around it (burger, marquee, apple, bridge arch)", () => {
  const w = world(), g = mission.route.gates;
  // each set piece really straddles its leg: the line goes through it, not past it
  const B = BURGER, A = APPLE, M = MARQUEE, Br = BRIDGE;
  assert.ok(Math.abs(B.z - g[0].z) < 0.01 && B.x < g[0].x && B.x > g[1].x, "the burger stands on the 34th St leg");
  assert.ok(Math.abs(A.x - g[1].x) < 0.01 && A.z < g[1].z && A.z > g[2].z, "the apple stands on the 7th Ave leg");
  assert.ok(M.x0 < g[1].x && M.x1 > g[1].x && M.z1 < g[1].z && M.z0 > g[2].z, "the marquee spans the 7th Ave leg");
  assert.ok(Math.abs(Br.line - g[2].z) < 0.01 && Br.x > g[2].x && Br.x < g[3].x, "the bridge arch is on the 50th St leg");
  // open along the whole line, with the drone's radius and 1.2 m up and down
  for (const [a, b] of [[g[0], g[1]], [g[1], g[2]], [g[2], g[3]]]) assert.deepEqual(lineClear(w, a, b), []);
  // ...and solid where it is drawn: the bottom of each opening, its top, its sides
  const at = (x, y, z) => hits(w, x, y, z)?.kind ?? null;
  assert.equal(at(B.x, B.stackTop - 2, B.z), "burger", "the burger's fillings under the gap");
  assert.equal(at(B.x, B.bunBottom + 2, B.z), "burger", "the top bun over it");
  assert.equal(at(B.x, 18, B.z + B.pick), "burger", "a pick at the side");
  assert.equal(at(B.x, 18, B.z), null, "the gap itself");
  assert.equal(at(A.x, A.tunnelY, A.z), null, "the apple's tunnel");
  assert.equal(at(A.x, A.tunnelY - A.tunnelR - 1.5, A.z), "apple", "below the tunnel");
  assert.equal(at(A.x, A.tunnelY + A.tunnelR + 1, A.z), "apple", "above the tunnel");
  assert.equal(at(A.x + A.tunnelR + 1.5, A.tunnelY, A.z), "apple", "beside the tunnel");
  assert.equal(at(AVE.seventh, M.y0 + 2, (M.z0 + M.z1) / 2), "marquee", "the marquee's sign");
  assert.equal(at(Br.x, 20, Br.line), null, "the arch");
  assert.equal(at(Br.x, 20, Br.line - Br.span / 2 - 2), "bridge", "the tower beside the arch");
  assert.equal(at(Br.x, Br.spring + 12, Br.line), "bridge", "the masonry over the arch");
  // the tunnel and the gap are big enough to see and to fly: at least twice the ring's size
  assert.ok(A.tunnelR >= RING_RADIUS * 1.5 && B.bunBottom - B.stackTop >= 2 * RING_RADIUS);
});

test("every ring of every quiz gate can be reached from 60 m out without touching anything", () => {
  const w = world();
  for (const g of w.gates.filter((x) => x.quiz !== undefined)) for (const r of g.rings) {
    // a pilot comes down the street's centre line and, 60 m out (or from
    // the gate before, if that is nearer), slides across to the ring's side
    // within 20 m (as the browser pilot does: it found Macy's corner here
    // once), then flies straight at the ring
    const prev = g.index ? w.gates[g.index - 1].center : w.stops[0];
    const run = Math.min(60, Math.hypot(g.center.x - prev.x, g.center.z - prev.z) - 6), side = Math.min(40, run - 20);
    const s = { x: g.center.x - g.normal.x * run, y: r.y, z: g.center.z - g.normal.z * run };
    const m = { x: r.x - g.normal.x * side, y: r.y, z: r.z - g.normal.z * side };
    assert.deepEqual([...lineClear(w, s, m), ...lineClear(w, m, { ...r })], [], `gate ${g.index} ring ${r.label}`);
  }
});

test("the Empire State, Times Square and the statue stand clear of the rings' squares", () => {
  const w = world();
  for (const g of w.gates) for (const r of g.rings) {
    assert.equal(hits(w, r.x, r.y, r.z), null, `ring ${g.index}${r.label} is open`);
    assert.ok(r.y + RING_RADIUS < ALTITUDE_CEILING);
  }
  assert.ok(ESB.x1 <= AVE.fifth - 25, "the Empire State leaves the square at 5th & 34th its A ring");
  assert.ok(TS.x1 - TS.x0 >= 60, "Times Square is wide enough for the A/B/C rings");
});

test("keyboard pilots fly New York: quick ones never bump, sloppy ones finish; about 2 minutes; stars mean the same", () => {
  for (const [name, style] of Object.entries(STYLES)) for (const seed of SEEDS) {
    const r = kbRun(mission, { corners: 8, ...style, seed });
    assert.equal(r.status, "delivered", `${name}/${seed}`);
    if (name === "quick") {
      assert.equal(r.bumps, 0, `quick/${seed} bumps`);
      assert.ok(r.time > 115 && r.time < 140, `quick/${seed} ${r.time} s`);
      assert.deepEqual(r.stars.map((s) => s.earned), [true, true, true]);
    } else {
      // (measured on 12 seeds: 129-153 s, one run in 12 grazes a wall 3 times)
      assert.ok(r.bumps <= 3, `sloppy/${seed} bumps ${r.bumps}`);
      assert.ok(r.time < 180, `sloppy/${seed} ${r.time} s`);
    }
    assert.equal(r.answers.length, 5, "all five quiz gates passed");
    assert.ok(r.orders[0].pickupT > 15 && r.orders[0].pickupT < 45, `picked up at the statue at ${r.orders[0].pickupT} s`);
  }
  // par is set from the quick pilot (the speed score's zero)
  assert.ok(Math.abs(mission.par - 129) < 1e-9);
  // wrong answers lose only the quiz star
  const wrong = kbRun(mission, { corners: 8, ...STYLES.quick, seed: SEEDS[0], answer: (q) => (q.answer + 1) % 3 });
  assert.deepEqual(wrong.stars.map((s) => s.earned), [true, false, true]);
});

test("the pilots really go through the burger, under the marquee, through the apple and the bridge arch", () => {
  for (const seed of SEEDS) {
    const trace = [];
    const step = Session.prototype.step;
    Session.prototype.step = function (i) { const p = this.player.flight.pos; trace.push([p.x, p.y, p.z]); return step.call(this, i); };
    try { autoFly(mission, { corners: 8, ...STYLES.sloppy, seed }); } finally { Session.prototype.step = step; }
    const through = (inside, open, what) => {
      const pts = trace.filter(inside);
      assert.ok(pts.length > 10, `${what}: flew through it (${seed})`);
      for (const p of pts) assert.ok(open(p), `${what}: (${p.map((v) => v.toFixed(1))}) in the opening`);
    };
    through(([x, , z]) => Math.abs(x - BURGER.x) < BURGER.r && Math.abs(z - BURGER.z) < BURGER.r, ([, y, z]) => y > BURGER.stackTop && y < BURGER.bunBottom && Math.abs(z - BURGER.z) < BURGER.pick - 2, "burger");
    through(([x, , z]) => Math.hypot(x - APPLE.x, z - APPLE.z) < APPLE.r * 0.8 && Math.abs(x - APPLE.x) < APPLE.r, ([x, y]) => Math.hypot(x - APPLE.x, y - APPLE.tunnelY) < APPLE.tunnelR - 1, "apple");
    through(([x, , z]) => Math.abs(x - BRIDGE.x) < BRIDGE.t / 2 && Math.abs(z - BRIDGE.line) < 30, ([, y, z]) => y < BRIDGE.spring && Math.abs(z - BRIDGE.line) < BRIDGE.span / 2 - 2, "bridge arch");
    through(([x, , z]) => z > MARQUEE.z0 && z < MARQUEE.z1 && x > MARQUEE.x0 && x < MARQUEE.x1, ([, y]) => y < MARQUEE.y0 - 2, "marquee");
  }
});
