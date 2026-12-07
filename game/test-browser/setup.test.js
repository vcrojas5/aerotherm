// Browser tests for the level setup's trade-offs and test flight
// (src/ui/setup.js), used the way a player uses them: real clicks,
// real key presses on the sliders.
//
//   npm run build && npm run test:browser

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, SKIP } from "./harness.js";

const RETURNING = { "aerotherm.v1": JSON.stringify({ hangar: { done: true }, tutorialDone: true }) };

async function openSetup(page, id) {
  await page.evaluate((id) => { window.__aerotherm.progress.setUnlockAll(true); window.__aerotherm.toMenu(); window.__aerotherm.screens.roadmap(id); }, id);
  await page.click('#screen [data-a="begin"]');
  await page.waitForSelector("#screen .setup-sheet");
}
// Begin on a level: true (and back to the map) when it opens the
// waterproof refit workshop instead of this setup (the water level)
async function opensRefit(page, id) {
  await page.evaluate((id) => { window.__aerotherm.progress.setUnlockAll(true); window.__aerotherm.toMenu(); window.__aerotherm.screens.roadmap(id); }, id);
  await page.click('#screen [data-a="begin"]');
  await page.waitForSelector("#screen .setup-sheet, .refit3d, .dsel");
  // (the water level opens its drone select, then the refit workshop: its own setup)
  if (await page.$(".dsel")) { await page.click('.dsel [data-a="exit"]'); await page.waitForSelector("#screen .roadmap-sheet"); return true; }
  if (!(await page.$(".refit3d"))) return false;
  await page.click('.refit3d [data-a="exit"]');
  await page.waitForSelector("#screen .roadmap-sheet");
  return true;
}
// every fan option has its autopilot result on screen
const fansReady = (page) => page.waitForFunction(() => [...document.querySelectorAll("#screen .su-fan")].every((b) => !b.classList.contains("wait") && b.querySelector(".sf-wh").textContent), { timeout: 30000 });
const fanText = (page) => page.$$eval("#screen .su-fan", (bs) => Object.fromEntries(bs.map((b) => [b.dataset.s, { esc: b.querySelector(".sf-esc").textContent, wh: b.querySelector(".sf-wh").textContent, cut: b.classList.contains("cut") }])));
async function flyTest(page) {
  const t0 = Date.now();
  await page.click('#screen [data-act="trial"]');
  await page.waitForFunction(() => document.querySelector("#screen .su-verdict")?.textContent.length > 0, { timeout: 15000 });
  return Date.now() - t0;
}
const verdict = (page) => page.evaluate(() => ({
  cls: document.querySelector("#screen .su-verdict").className,
  text: document.querySelector("#screen .su-verdict").textContent,
  ready: document.querySelector("#screen .su-ready").textContent,
  stats: document.querySelectorAll("#screen .su-stats .bf-mini").length,
  trial: window.__aerotherm.screens.setupState.trial,
}));
async function setSlider(page, k, value) {
  await page.focus(`#screen input[data-d="${k}"]`);
  for (let i = 0; i < 12; i++) {
    const v = Number(await page.$eval(`#screen input[data-d="${k}"]`, (e) => e.value));
    if (Math.abs(v - value) < 1e-9) return;
    await page.keyboard.press(v < value ? "ArrowRight" : "ArrowLeft");
  }
  throw new Error(`slider ${k} did not reach ${value}`);
}

describe("level setup: trade-offs and the test flight", { skip: SKIP, timeout: 8 * 60 * 1000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  test("Cool on a Budget: each fan option shows its outcome; the test flight fails with fans off and passes on Auto", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING });
    await openSetup(page, "cool-budget");
    // before any test flight: no verdict, the chart invites one, Start is available
    assert.equal(await page.$eval("#screen .su-verdict", (e) => e.textContent), "");
    assert.equal(await page.$eval("#screen .su-empty", (e) => !e.hidden), true);
    assert.equal(await page.$eval('#screen [data-act="go"]', (b) => b.disabled), false, "Start never waits for a test flight");
    await fansReady(page);
    const fans = await fanText(page);
    // (the test pilot on the shortened city route, handed over with the ESCs
    // at 78 °C: fans off cut out at 1:37, Auto delivers in 2:31, Max empties
    // the charge at 0:48 and cuts out at 2:19; src/sim/trial.js, test/playability.test.js)
    assert.ok(fans.Passive.cut && /ESC cut 1:\d\d/.test(fans.Passive.esc), JSON.stringify(fans.Passive));
    assert.ok(!fans.Optimized.cut && /ESC \d\d°/.test(fans.Optimized.esc) && /mWh/.test(fans.Optimized.wh), JSON.stringify(fans.Optimized));
    assert.ok(fans.Continuous.cut && /^25 mWh$/.test(fans.Continuous.wh), `Max drains the whole charge: ${JSON.stringify(fans.Continuous)}`);

    // fans off (the hand-over setting): the test flight cuts out
    const ms = await flyTest(page);
    let v = await verdict(page);
    assert.match(v.cls, /fail/);
    assert.match(v.text, /ESC cut out at 1:\d\d/);
    assert.match(v.ready, /Failed the test/);
    assert.equal(v.stats, 4);
    assert.ok(v.trial.ms < 1000 && ms < 4000, `headless run ${v.trial.ms.toFixed(0)} ms, click to verdict ${ms} ms`);
    // the chart was drawn (not blank)
    const inked = await page.$eval("#screen .su-chart canvas", (c) => { const g = c.getContext("2d"), d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return n / (c.width * c.height); });
    assert.ok(inked > 0.01, `chart ink ${inked}`);
    // change the fans: the old test no longer applies
    await page.click('#screen .su-fan[data-s="Optimized"]');
    assert.match((await verdict(page)).ready, /Setup changed/);
    await flyTest(page);
    v = await verdict(page);
    assert.match(v.cls, /pass/);
    assert.match(v.text, /Delivered in 2:\d\d/);
    assert.match(v.ready, /Ready/);
    assert.equal(await page.$eval('#screen [data-act="trial"]', (b) => b.textContent.trim()), "Fly again");
    // Start flies exactly what was tested
    await page.click('#screen [data-act="go"]');
    await page.waitForFunction(() => window.__aerotherm.game.state === "play");
    const flown = await page.evaluate(() => ({ s: window.__aerotherm.game.session.player.strategy, d: window.__aerotherm.game.session.design, view: window.__aerotherm.screens.sinkView }));
    assert.deepEqual(flown, { s: "Optimized", d: null, view: null });
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("heat sinks: the sliders' trade-off lines and the mass follow; a big sink is flown in the level; a refused one can't be", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING });
    await openSetup(page, "fan-failure");
    await fansReady(page);
    const sink = () => page.evaluate(() => ({
      why: Object.fromEntries([...document.querySelectorAll("#screen [data-why]")].map((p) => [p.dataset.why, p.textContent])),
      g: document.querySelector("#screen .su-g").textContent, dg: document.querySelector("#screen .su-dg").textContent,
      kind: document.querySelector("#screen .su-kind").textContent, bad: !document.querySelector("#screen .design-bad").hidden,
      go: document.querySelector('#screen [data-act="go"]').disabled, run: document.querySelector('#screen [data-act="trial"]').disabled,
      esc0: parseFloat(document.querySelector("#screen .bf-relay .bf-mini b").textContent),
      view: window.__aerotherm.screens.sinkView?.state,
    }));
    const s0 = await sink();
    assert.deepEqual([s0.g, s0.dg, s0.kind, s0.bad], ["103.7 g", "baseline", "Baseline", false]);
    assert.match(s0.why.n_fins, /^4\.6 mm gaps → h \d+ W\/m²K/);
    assert.match(s0.why.pad_thickness_mm, /^0\.50 K\/W/);
    // the baseline fan-failure test flight passes close to the ESC limit
    await flyTest(page);
    const base = (await verdict(page)).trial;
    assert.equal(base.passed, true);
    // biggest sink, thinnest pad, by keyboard on the sliders
    await setSlider(page, "n_fins", 12);
    await setSlider(page, "fin_height_mm", 25);
    await setSlider(page, "pad_thickness_mm", 0.3);
    const s1 = await sink();
    assert.deepEqual([s1.g, s1.dg, s1.kind], ["181.4 g", "+77.8 g", "Custom"]);
    assert.match(s1.why.n_fins, /^2\.5 mm gaps → h \d+/);
    assert.ok(parseFloat(s1.why.n_fins.match(/h (\d+)/)[1]) > parseFloat(s0.why.n_fins.match(/h (\d+)/)[1]), "narrower gaps, higher h");
    assert.match(s1.why.fin_height_mm, /^267 cm²/);
    assert.match(s1.why.pad_thickness_mm, /^0\.25 K\/W/);
    assert.match(await page.$eval("#screen .su-lift", (e) => e.textContent), /^\+\d+\.\d W motor heat in a hover$/);
    assert.deepEqual([s1.view.nFins, s1.view.finMm, s1.view.padMm], [12, 25, 0.3], "the 3D sink follows");
    assert.ok(s1.esc0 < s0.esc0, `the relay drone had the big sinks too: hands over ESC ${s1.esc0} vs ${s0.esc0}`);
    assert.match((await verdict(page)).ready, /Setup changed/);
    await fansReady(page);
    await flyTest(page);
    const big = (await verdict(page)).trial;
    assert.ok(big.passed && big.peaks.esc < base.peaks.esc - 8, `big sink ESC ${big.peaks.esc} vs ${base.peaks.esc}`);
    // a refused design: 4 fins x 15 mm (Re over 2300) can't be tested or flown
    await setSlider(page, "n_fins", 4);
    await setSlider(page, "fin_height_mm", 15);
    const s2 = await sink();
    assert.deepEqual([s2.bad, s2.go, s2.run, s2.kind], [true, true, true, "Outside the model"]);
    await page.click('#screen [data-act="go"]').catch(() => {});
    assert.notEqual(await page.evaluate(() => window.__aerotherm.game.state), "play");
    // back to a big sink and fly it: the level's session has it, rivals don't matter here
    await setSlider(page, "n_fins", 12);
    await setSlider(page, "fin_height_mm", 25);
    await page.click('#screen [data-act="go"]');
    await page.waitForFunction(() => window.__aerotherm.game.state === "play");
    const flown = await page.evaluate(() => ({ d: window.__aerotherm.game.session.design, fins: window.__aerotherm.game.session.player.P.heatsink.n_fins }));
    assert.deepEqual(flown, { d: { n_fins: 12, fin_height_mm: 25, pad_thickness_mm: 0.3 }, fins: 12 });
    // the reset button returns to the baseline next time
    await openSetup(page, "first-delivery");
    assert.equal(await page.$eval("#screen .su-g", (e) => e.textContent), "181.4 g", "the chosen sinks stay chosen");
    await page.click('#screen [data-act="reset"]');
    assert.equal(await page.$eval("#screen .su-g", (e) => e.textContent), "103.7 g");
    assert.equal(await page.$eval('#screen input[data-d="n_fins"]', (e) => e.value), "8");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("every level fits at 1440x900 and 1280x800 before and after a test flight, with nothing clipped or overlapping", async () => {
    for (const [w, hh] of [[1440, 900], [1280, 800]]) {
      const page = await h.page({ width: w, height: hh, storage: RETURNING });
      const ids = await page.evaluate(() => { window.__aerotherm.progress.setUnlockAll(true); window.__aerotherm.toMenu(); window.__aerotherm.screens.roadmap(); return [...document.querySelectorAll("#screen .rm-pin")].map((g) => g.dataset.id); });
      assert.ok(!ids.includes("every-gram"), "the FT-05 workshop is not a level any more");
      for (const id of ids) {
        if (await opensRefit(page, id)) continue;   // the water level's setup is the refit workshop (refit.test.js)
        await openSetup(page, id);
        for (const phase of ["before", "after"]) {
          if (phase === "after") { await flyTest(page); await new Promise((r) => setTimeout(r, 100)); }
          const r = await page.evaluate(() => {
            const s = document.querySelector("#screen .setup-sheet"), box = (e) => e.getBoundingClientRect();
            const cols = [...s.querySelectorAll(".su-grid > .bf-col")].map(box);
            const overlap = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
            // every child of a column stays inside it
            const escapes = [...s.querySelectorAll(".su-grid > .bf-col")].flatMap((c) => [...c.children].filter((k) => { const a = box(k), b = box(c); return a.width && (a.left < b.left - 1 || a.right > b.right + 1 || a.bottom > b.bottom + 1); }).map((k) => k.className));
            const go = box(s.querySelector('[data-act="go"]'));
            return {
              scroll: s.scrollHeight - s.clientHeight, hOverflow: s.scrollWidth - s.clientWidth,
              colOverlap: cols.some((a, i) => cols.some((b, j) => i < j && overlap(a, b))), escapes,
              goVisible: go.top >= 0 && go.bottom <= innerHeight && go.width > 150,
              statsOverlapGo: [...s.querySelectorAll(".su-stats .bf-mini, .su-verdict")].some((e) => e.textContent && overlap(box(e), go)),
            };
          });
          const where = `${id} ${w}x${hh} ${phase}`;
          assert.equal(r.scroll, 0, `${where}: fits without scrolling`);
          assert.equal(r.hOverflow, 0, where);
          assert.equal(r.colOverlap, false, where);
          assert.deepEqual(r.escapes, [], `${where}: content inside its column`);
          assert.equal(r.goVisible, true, where);
          assert.equal(r.statsOverlapGo, false, where);
        }
      }
      assert.deepEqual(page.errors, []);
      await page.close();
    }
  });

  test("leaving the setup frees its 3D view and stops the background runs", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING });
    for (let i = 0; i < 18; i++) {
      await openSetup(page, i % 2 ? "dinner-rush" : "street-race");
      await page.evaluate(() => { window.__lastView = window.__aerotherm.screens.sinkView; });
      await page.click('#screen [data-act="back"]');
      await page.waitForSelector("#screen .rm-map");
      const st = await page.evaluate(() => ({ disposed: window.__lastView.disposed, inDom: window.__lastView.canvas.isConnected, current: window.__aerotherm.screens.sinkView, state: window.__aerotherm.screens.setupState }));
      assert.deepEqual(st, { disposed: true, inDom: false, current: null, state: null }, `visit ${i}`);
    }
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});
