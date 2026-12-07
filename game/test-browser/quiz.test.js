// Quiz gate cards in real Chrome: the question waits until its gate is
// near (src/ui/quizCue.js), the objective says one is coming meanwhile,
// and the card never covers the gate's A/B/C rings (projected with the
// game's own camera) or stacks with the tutorial card. Every level that
// has quiz gates is flown by the keyboard pilot, start to finish.
//
//   npm run build && npm run test:browser

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, addPilot, startMission, SKIP } from "./harness.js";
import { QUIZ_CUE } from "../src/ui/quizCue.js";

const LEVELS = ["first-delivery", "cool-budget", "dinner-rush", "street-race", "fan-failure"];

// Fly the level to the end, sampling every ~0.2 s of game time. Runs in
// the page; returns one record per quiz gate passed.
function flyAndSample(maxSeconds) {
  const A = window.__aerotherm, s = A.game.session, cam = A.scene.camera, V = cam.position.constructor;
  const W = innerWidth, H = innerHeight;
  const vis = (e) => { if (!e || e.hidden) return null; const cs = getComputedStyle(e); if (cs.display === "none" || cs.visibility === "hidden") return null; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? r : null; };
  const area = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  // the on-screen box of a gate's rings (16 points round each circle) and their letters
  const ringBox = (g) => {
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity, any = false;
    const add = (x, y, z, pad) => {
      const v = new V(x, y, z).project(cam);
      if (v.z > 1 || v.z < -1) return;
      const px = (v.x + 1) / 2 * W, py = (1 - v.y) / 2 * H;
      if (px < -50 || px > W + 50 || py < -50 || py > H + 50) return;
      any = true; l = Math.min(l, px - pad); r = Math.max(r, px + pad); t = Math.min(t, py - pad); b = Math.max(b, py + pad);
    };
    for (const ring of g.rings) {
      for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, c = Math.cos(a) * 5.3, u = Math.sin(a) * 5.3; add(ring.x + g.side.x * c, ring.y + u, ring.z + g.side.z * c, 0); }
      add(ring.x, ring.y - 6.6, ring.z, 18);       // the letter under the ring
    }
    return any ? { left: Math.max(0, l), right: Math.min(W, r), top: Math.max(0, t), bottom: Math.min(H, b) } : null;
  };
  // the answer marks alone (each ring's centre and the letter under it): what the strip, the card
  // shrunk when the rings fill the view, must never cover
  const markBoxes = (g) => {
    const out = [];
    for (const ring of g.rings) for (const [y, pad] of [[ring.y, 22], [ring.y - 6.6, 18]]) {
      const v = new V(ring.x, y, ring.z).project(cam);
      if (v.z > 1 || v.z < -1) continue;
      const px = (v.x + 1) / 2 * W, py = (1 - v.y) / 2 * H;
      out.push({ left: px - pad, right: px + pad, top: py - pad, bottom: py + pad });
    }
    return out;
  };
  const out = window.__qzOut ?? (window.__qzOut = { gates: {}, ringHits: [], coachHits: [], t: 0 });
  let t = 0;
  while (t < maxSeconds && !s.done && A.game.state === "play") {
    t += window.__kb.fly(0.2, { corners: 8 }) || 0.2;
    const g = s.nextGate;
    if (!g || g.quiz === undefined || s.done) continue;
    const p = s.player.flight.pos, d = Math.hypot(g.center.x - p.x, g.center.z - p.z);
    const rec = out.gates[g.index] ?? (out.gates[g.index] = { index: g.index, firstShown: null, firstAtPad: false, maxShown: 0, shownSec: 0, comingUp: false, comingUpWhileShown: false });
    const card = vis(document.querySelector("#hud .panel.quiz"));
    const tip = document.querySelector("#hud .hud-objective .quiz-tip");
    if (card) {
      if (rec.firstShown === null) { rec.firstShown = d; rec.firstAtPad = s.hold > 0; }
      rec.maxShown = Math.max(rec.maxShown, d);
      rec.shownSec += 0.2;
      if (tip?.classList.contains("soon")) rec.comingUpWhileShown = true;
      // the full card stays off the rings; the strip (rings filling the view) off their answer marks
      const mini = document.querySelector("#hud .panel.quiz").classList.contains("mini");
      const boxes = mini ? markBoxes(g) : [ringBox(g)].filter(Boolean);
      for (const box of boxes) if (area(box, card) > 1) out.ringHits.push({ gate: g.index, d: Math.round(d), mini, card: [card.left, card.top, card.right, card.bottom].map(Math.round), box: [box.left, box.top, box.right, box.bottom].map(Math.round) });
      const coach = vis(document.querySelector("#hud .coach"));
      if (coach && area(coach, card) > 1) out.coachHits.push({ gate: g.index, d: Math.round(d) });
    } else if (tip?.classList.contains("soon") && /Question coming up/.test(tip.textContent)) rec.comingUp = true;
  }
  out.t += t;
  return { done: s.done, status: s.player.status, quizGates: s.world.gates.filter((x) => x.quiz !== undefined).length, out };
}

describe("Quiz gate cards", { skip: SKIP, timeout: 30 * 60 * 1000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  // (one size: 1440x900 and 1280x800 are both 16:10, so the smaller is the stricter test of the same layout)
  for (const [w, hgt] of [[1280, 800]]) {
    test(`every quiz level at ${w}x${hgt}: the card waits for the gate, never covers its rings or the tutorial`, async (t) => {
      let levelsWithQuiz = 0;
      for (const id of LEVELS) {
        // storage {}: a new player, so First Delivery runs its tutorial too
        const page = await h.page({ width: w, height: hgt, storage: {} });
        await addPilot(page);
        await startMission(page, id);
        if (id === "cool-budget") await page.keyboard.press("Digit2");
        let r;
        for (let i = 0; i < 30; i++) {
          r = await page.evaluate(flyAndSample, 20);
          if (r.done || !r.quizGates) break;
        }
        if (!r.quizGates) { await page.close(); continue; }
        levelsWithQuiz++;
        const where = `${id} ${w}x${hgt}`;
        assert.equal(r.status, "delivered", `${where}: flown to the end`);
        const gates = Object.values(r.out.gates);
        assert.equal(gates.length, r.quizGates, `${where}: every quiz gate was approached`);
        for (const g of gates) {
          const at = `${where} gate ${g.index + 1}`;
          assert.ok(g.firstShown !== null, `${at}: the question was shown`);
          // hidden far away: it first appears inside the activation range
          assert.ok(g.firstShown <= QUIZ_CUE.maxDist + 4, `${at}: first shown ${g.firstShown.toFixed(0)} m out (max ${QUIZ_CUE.maxDist})`);
          assert.ok(g.maxShown <= QUIZ_CUE.hideDist + 4, `${at}: shown ${g.maxShown.toFixed(0)} m out`);
          // ...but early enough to read and pick a ring
          // (or already while the winch worked at the pad before a short leg: stopped, time to read)
          assert.ok(g.firstShown >= QUIZ_CUE.minDist - 6 || g.firstAtPad, `${at}: first shown only ${g.firstShown.toFixed(0)} m out`);
          assert.ok(g.shownSec >= 3, `${at}: up for only ${g.shownSec.toFixed(1)} s`);
          assert.equal(g.comingUpWhileShown, false, `${at}: the objective still said "coming up" with the card up`);
        }
        // the objective said a question was coming for gates first seen from afar
        assert.ok(gates.some((g) => g.comingUp), `${where}: "Question coming up" never shown`);
        t.diagnostic(`${where}: ${gates.map((g) => `gate ${g.index + 1} shown from ${g.firstShown?.toFixed(0)} m for ${g.shownSec.toFixed(1)} s`).join("; ")}`);
        assert.deepEqual(r.out.ringHits, [], `${where}: the card covered the rings`);
        assert.deepEqual(r.out.coachHits, [], `${where}: the tutorial card overlapped the quiz card`);
        assert.deepEqual(page.errors, [], `${where}: console errors`);
        await page.close();
      }
      assert.ok(levelsWithQuiz >= 2, `levels with quiz gates: ${levelsWithQuiz}`);
    });
  }
});
