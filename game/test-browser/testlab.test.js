// Browser tests for the Test Lab's Flight Test (src/ui/labSim.js): the
// project website's presets run as charts, the verdict and score match
// src/sim/flightTest.js run in Node on the same inputs, interventions,
// compare runs, the advanced inputs, and the 3D test flight still starts
// with the lab's conditions. Real clicks and real pointer moves.
//
//   npm run build && npm run test:browser

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, SKIP } from "./harness.js";
import { runFlightTest } from "../src/sim/flightTest.js";

const RETURNING = { "aerotherm.v1": JSON.stringify({ hangar: { done: true }, tutorialDone: true }) };

async function openLab(page) {
  await page.evaluate(() => { window.__aerotherm.toMenu(); window.__aerotherm.screens.roadmap(); });
  await page.click('#screen .sec-tabs [data-a="lab"]');
  await page.waitForSelector("#screen .ls-results canvas");
}
const lab = (page, fn, arg) => page.evaluate(fn, arg);
const playState = (page) => lab(page, () => window.__aerotherm.screens.lab.play());
const waitDone = (page) => page.waitForFunction(() => window.__aerotherm.screens.lab.play()?.done === true, { timeout: 10000 });
// what the page ran, and the same inputs run here in Node
async function pageAndNode(page) {
  const run = await lab(page, () => { const r = window.__aerotherm.screens.lab.current(); return { inputs: r.inputs, events: r.events, result: r.result && { feasible: r.result.feasible, score: r.result.score, minMargin: r.result.minMargin, finalSocPercent: r.result.finalSocPercent, violations: r.result.violations, peak: r.result.peak, n: r.result.samples.length } }; });
  const node = runFlightTest({ ...run.inputs, events: run.events });
  return { run, node };
}
// pixels of a colour drawn in a chart canvas (the lines really are there)
const inkOf = (page, chart, rgb) => page.$eval(`#screen canvas[data-c="${chart}"]`, (c, rgb) => {
  const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 120 && Math.abs(d[i] - rgb[0]) < 30 && Math.abs(d[i + 1] - rgb[1]) < 30 && Math.abs(d[i + 2] - rgb[2]) < 30) n++;
  return n;
}, rgb);
const ESC_RGB = [0xa7, 0xe0, 0x5a];   // PART_COLORS.esc
const FAN_RGB = [0x5f, 0xd3, 0xf3];   // the Fans chart's command line
const verdict = (page) => page.$eval("#screen .ls-verdict", (v) => ({ cls: v.className, title: v.querySelector(".ls-stamp b").textContent, line: v.querySelector(".ls-stamp span").textContent, score: v.querySelector(".ls-total b").textContent, nums: v.querySelector(".ls-nums").textContent }));

describe("Test Lab: the website's Flight Test", { skip: SKIP, timeout: 6 * 60 * 1000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  test("every preset runs as charts, and its verdict and score are the model's", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING });
    await openLab(page);
    // first visit: Free simulation (the website's default), already run so the charts aren't empty
    assert.equal(await page.$eval("#screen .ls-preset[aria-checked=true]", (b) => b.dataset.p), "LAB");
    assert.equal((await playState(page)).done, true);
    assert.ok(await inkOf(page, "temps", ESC_RGB) > 300, "ESC line drawn");
    // fits the 1440x900 screen: no scrolling inside the sheet
    assert.deepEqual(await page.$eval("#screen .sheet", (s) => [s.scrollHeight - s.clientHeight, s.scrollWidth - s.clientWidth]), [0, 0]);

    const expect = { LAB: [false, "Reserve"], "FT-01": [true, null], "FT-02": [false, "ESC"], "FT-04": [true, null], "FT-05": [true, null] };
    for (const [id, [pass, part]] of Object.entries(expect)) {
      await page.click(`#screen .ls-preset[data-p="${id}"]`);
      if (id !== "LAB") {
        // a preset fixes the conditions, like the website's disabled sliders
        assert.equal(await page.$eval('#screen input[data-k="ambient"]', (i) => i.disabled), true, `${id} locks the air`);
        assert.equal((await playState(page)), null, "the setup changed: ready to run");
      }
      const t0 = Date.now();
      await page.click('#screen [data-act="run"]');
      const mid = await playState(page);
      assert.equal(mid.done, false, "it plays, not jumps");
      await waitDone(page);
      const ms = Date.now() - t0;
      assert.ok(ms > 1200 && ms < 4000, `${id} played in ${ms} ms (about 2 s)`);
      const { run, node } = await pageAndNode(page);
      assert.equal(run.result.feasible, pass, `${id} pass/fail`);
      assert.equal(run.result.feasible, node.feasible);
      assert.equal(run.result.score.total, node.score.total, `${id} score`);
      assert.ok(Math.abs(run.result.minMargin - node.minMargin) < 1e-9 && Math.abs(run.result.finalSocPercent - node.finalSocPercent) < 1e-9, "same numbers as the model in Node");
      assert.equal(run.result.n, node.durationS + 1);
      const v = await verdict(page);
      assert.equal(v.title, pass ? "Test complete" : "Test failed");
      assert.equal(v.score, String(node.score.total), "the score shown");
      if (!pass) {
        assert.equal(node.violations[0].part, part);
        assert.match(v.line, new RegExp(`${node.violations[0].name} at \\d+:\\d\\d`), v.line);
      }
      assert.match(v.nums, new RegExp(`${node.finalSocPercent.toFixed(1)} %`), "final charge shown");
      if (id === "FT-05") assert.match(v.nums, /goal ≤ 95.04 g.*103\.7 g/, "FT-05's lightweight objective (baseline sinks are too heavy)");
      assert.ok(await inkOf(page, "temps", ESC_RGB) > 300, `${id}: chart drawn`);
      // the tile keeps the best result
      assert.equal(await page.$eval(`#screen .ls-preset[data-p="${id}"] .ls-best`, (b) => b.textContent), pass ? String(node.score.total) : "fail");
    }
    // compare: the runs are listed, newest first, the latest five; earlier ones toggle as dotted overlays
    const chips = await page.$$eval("#screen .ls-runchip", (c) => c.map((b) => [b.textContent.trim().replace(/\s+/g, " "), b.getAttribute("aria-pressed")]));
    assert.equal(chips.length, 5);
    assert.match(chips[0][0], /FT-05 65$/);
    assert.equal(chips[0][1], "true");
    const prev = await page.$('#screen .ls-runchip:not(.now)[aria-pressed="true"]');
    assert.ok(prev, "the run before is overlaid");
    const inkWith = await inkOf(page, "temps", ESC_RGB);
    await prev.click();
    const inkWithout = await inkOf(page, "temps", ESC_RGB);
    assert.ok(inkWithout < inkWith - 50, `overlay off removes its dotted ESC line: ${inkWith} -> ${inkWithout}`);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("FT-03: the cooling fails at 3:00 and the operator's command is the website's intervention", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING });
    await openLab(page);
    await page.click('#screen .ls-preset[data-p="FT-03"]');
    await page.click('#screen [data-act="run"]');
    await page.waitForFunction(() => !document.querySelector("#screen .ls-pop").hidden, { timeout: 8000 });
    const paused = await playState(page);
    assert.deepEqual([paused.cursor, paused.done], [180, false], "playback stops at T+180 s");
    assert.match(await page.$eval("#screen .ls-pop", (p) => p.textContent), /Cooling lost\s*3:00/);
    assert.equal((await verdict(page)).title, "Cooling lost");
    // fans back to full at 3:00
    await page.click('#screen .ls-pop [data-fan="1"]');
    await waitDone(page);
    let { run, node } = await pageAndNode(page);
    assert.deepEqual(run.events, [{ t: 180, fan: 1 }], "answered at once: the command replaces the loss, as in FlightTest.intervene");
    assert.equal(run.result.feasible, true);
    assert.equal(run.result.score.total, node.score.total);
    // run again and let it fail: the fans stay off
    await page.click('#screen [data-act="run"]');
    await page.waitForFunction(() => !document.querySelector("#screen .ls-pop").hidden, { timeout: 8000 });
    await page.click('#screen .ls-pop [data-pop="continue"]');
    await waitDone(page);
    ({ run, node } = await pageAndNode(page));
    assert.deepEqual(run.events, [{ t: 180, fan: 0 }]);
    assert.equal(run.result.feasible, false);
    assert.equal(node.violations[0].part, "ESC");
    assert.equal((await verdict(page)).title, "Test failed");
    // the marker is drawn on the chart and listed by the hover tooltip's time
    // now answer late, at about 4:00, by clicking the chart there (history before stays the same)
    const box = await (await page.$('#screen canvas[data-c="temps"]')).boundingBox();
    const xAt = await page.$eval('#screen canvas[data-c="temps"]', (c) => { const W = c.clientWidth; return 38 + (240 / 600) * (W - 38 - 76); });
    await page.mouse.click(box.x + xAt, box.y + box.height / 2);
    await page.waitForFunction(() => !document.querySelector("#screen .ls-pop").hidden);
    const t = Number(await page.$eval("#screen .ls-pop", (p) => p.dataset.t));
    assert.ok(Math.abs(t - 240) <= 2, `clicked at ${t} s`);
    await page.click('#screen .ls-pop [data-fan="1"]');
    await waitDone(page);
    ({ run, node } = await pageAndNode(page));
    assert.deepEqual(run.events, [{ t: 180, fan: 0 }, { t, fan: 1 }]);
    assert.equal(run.result.feasible, node.feasible);
    assert.equal(run.result.score.total, node.score.total);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("hover reads the values; Fans chart; advanced inputs; a setup the model refuses", async () => {
    const page = await h.page({ width: 1280, height: 800, storage: RETURNING });
    await openLab(page);
    assert.equal(await page.$eval("#screen .sheet", (s) => s.scrollWidth - s.clientWidth), 0, "no sideways scroll at 1280x800");
    const box = await (await page.$('#screen canvas[data-c="temps"]')).boundingBox();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    const tip = await page.$eval('#screen .ls-temps .ls-tip', (t) => ({ hidden: t.hidden, text: t.textContent }));
    assert.equal(tip.hidden, false);
    assert.match(tip.text, /^\d+:\d\dBattery[\d.]+ °CESC[\d.]+ °CMotor[\d.]+ °CHeat sink[\d.]+ °C$/);
    await page.mouse.move(box.x + box.width * 0.5, box.y - 40);
    assert.equal(await page.$eval('#screen .ls-temps .ls-tip', (t) => t.hidden), true, "leaving the chart hides it");
    // fans chart: Free simulation's Auto fans stay under half speed
    await page.click('#screen [data-flow="fan"]');
    assert.ok(await inkOf(page, "flow", FAN_RGB) > 100, "fan command drawn");
    // advanced inputs: a less efficient ESC overheats it
    await page.click('#screen .ls-cond [data-pane="parts"]');
    await page.$eval('#screen input[data-q="esc_efficiency"]', (i) => { i.value = 0.9; i.dispatchEvent(new Event("input", { bubbles: true })); });
    assert.equal(await page.$eval('#screen input[data-q="esc_efficiency"] + output', (o) => o.textContent), "90 %");
    assert.equal(await page.$eval("#screen .ls-dot", (d) => d.hidden), false, "Parts marked as changed");
    await page.click('#screen [data-act="run"]');
    await waitDone(page);
    const { run, node } = await pageAndNode(page);
    assert.equal(run.inputs.parts.esc_efficiency, 0.9);
    assert.equal(run.result.feasible, false);
    assert.equal(node.violations[0].part, "ESC");
    // installed fan airflow up to 1.0 with the fans on full: the website refuses it (laminar range)
    await page.click('#screen [data-act="parts-reset"]');
    await page.$eval('#screen input[data-q="fan_airflow"]', (i) => { i.value = 1; i.dispatchEvent(new Event("input", { bubbles: true })); });
    await page.click('#screen .ls-cond [data-pane="flight"]');
    await page.click('#screen .lab-fans .choice[data-s="Continuous"]');
    await page.click('#screen [data-act="run"]');
    await waitDone(page);
    assert.match(await page.$eval("#screen .ls-ready", (r) => r.textContent), /can't simulate this setup: Heat sink channel Reynolds number exceeds laminar model range/);
    assert.throws(() => runFlightTest({ ambient: 25, durationMin: 15, strategy: "Continuous", parts: { fan_airflow: 1 } }), /laminar/, "the model in Node refuses it too");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("reduced motion: a run shows at once", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING });
    await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
    await openLab(page);
    await page.click('#screen .ls-preset[data-p="FT-01"]');
    await page.click('#screen [data-act="run"]');
    assert.equal((await playState(page)).done, true);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("Start test flight still flies the lab's conditions and heat sink in 3D", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING });
    await openLab(page);
    await page.evaluate(() => {
      const set = (sel, v) => { const i = document.querySelector("#screen " + sel); i.value = v; i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true })); };
      set('input[data-k="ambient"]', 38); set('input[data-k="payload"]', 3.0);
      set('input[data-d="n_fins"]', 12); set('input[data-d="fin_height_mm"]', 25); set('input[data-d="pad_thickness_mm"]', 0.3);
    });
    await page.click('#screen .lab-fans .choice[data-s="Continuous"]');
    await page.click('#screen [data-act="go"]');
    await page.waitForFunction(() => window.__aerotherm.game.state === "play");
    const s = await page.evaluate(() => { const g = window.__aerotherm.game.session; return { id: g.mission.id, ambient: g.ambient, payload: g.payload, strategy: g.player.strategy, fins: g.player.P.heatsink.n_fins, fin: g.player.P.heatsink.fin_height }; });
    assert.deepEqual(s, { id: "test-range", ambient: 38, payload: 3, strategy: "Continuous", fins: 12, fin: 0.025 });
    assert.equal(await page.evaluate(() => window.__aerotherm.screens.sinkView), null, "the lab's 3D view was freed");
    // a preset's conditions fly too
    await page.evaluate(() => window.__aerotherm.toMenu());
    await openLab(page);
    await page.click('#screen .ls-preset[data-p="FT-02"]');
    await page.click('#screen [data-act="go"]');
    await page.waitForFunction(() => window.__aerotherm.game.state === "play");
    const s2 = await page.evaluate(() => { const g = window.__aerotherm.game.session; return [g.ambient, g.player.strategy]; });
    assert.deepEqual(s2, [40, "Passive"]);
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});
