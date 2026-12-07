// Browser tests for two screens: the Test Lab's live 3D heat sink and
// the level setup that "Begin" opens. Every control is used the way a
// player uses it (real mouse clicks, real drags, real key presses).
//
//   npm run build && npm run test:browser

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, SKIP } from "./harness.js";

const RETURNING = { "aerotherm.v1": JSON.stringify({ hangar: { done: true }, tutorialDone: true }) };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Drag a range input's thumb with the mouse from one end to the other,
// reading `probe` at every step (the pointer never leaves the slider).
async function dragSlider(page, sel, probe, { from = 0, to = 1, steps = 16 } = {}) {
  const b = await (await page.$(sel)).boundingBox();
  const y = b.y + b.height / 2, x = (f) => b.x + 6 + (b.width - 12) * f;
  await page.mouse.move(x(from), y);
  await page.mouse.down();
  const seen = [];
  for (let k = 0; k <= steps; k++) {
    await page.mouse.move(x(from + ((to - from) * k) / steps), y);
    seen.push(await page.evaluate(probe));
  }
  await page.mouse.up();
  return seen;
}

describe("Test Lab and level setup screens", { skip: SKIP, timeout: 6 * 60 * 1000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  test("Test Lab: the heat sink is a live 3D view that follows every slider", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING });
    await page.evaluate(() => { window.__aerotherm.toMenu(); window.__aerotherm.screens.roadmap(); });
    await page.click('#screen .sec-tabs [data-a="lab"]');
    await page.waitForSelector("#screen .sink3d canvas");
    await sleep(300);
    const view = () => page.evaluate(() => window.__aerotherm.screens.sinkView?.state ?? null);
    const snap = () => page.evaluate(() => window.__aerotherm.screens.sinkView.snapshot());
    // the old flat drawing is gone; one WebGL canvas, drawn with the baseline sink
    assert.equal(await page.$("#screen .lab-card svg.sink-view"), null, "no 2D drawing left");
    assert.equal(await page.$$eval("#screen .sink3d canvas", (c) => c.length), 1);
    const s0 = await view();
    assert.deepEqual([s0.nFins, s0.finMm, s0.padMm, s0.fan], [8, 15, 0.6, "Optimized"]);
    assert.equal(s0.channels, 7, "air channels between 8 fins");
    const px0 = await snap();
    assert.ok(px0.covered > 0.03 && px0.metal > 0.003, `the parts are drawn: ${JSON.stringify(px0)}`);
    // mark the canvas: a redraw of the screen must reuse it, not make a new WebGL context
    await page.$eval("#screen .sink3d canvas", (c) => { c.__mark = 1; });

    // drag the fin-count thumb with the mouse: it moves the whole way, and the 3D sink follows during the drag
    const seen = await dragSlider(page, '#screen input[data-d="n_fins"]', () => ({
      v: Number(document.querySelector('#screen input[data-d="n_fins"]').value),
      label: document.querySelector('#screen input[data-d="n_fins"] + output').textContent,
      fins: window.__aerotherm.screens.sinkView.state.nFins,
    }));
    const vals = [...new Set(seen.map((x) => x.v))];
    assert.deepEqual(vals, [4, 6, 8, 10, 12], `slider went through every value: ${JSON.stringify(seen)}`);
    assert.ok(seen.every((x) => x.fins === x.v && x.label === String(x.v)), "the label and the 3D fins follow the thumb while dragging");
    await sleep(200);
    const s1 = await view();
    assert.equal(s1.nFins, 12);
    assert.equal(s1.channels, 11);
    assert.ok(s1.sinkTriangles > s0.sinkTriangles, "more fins, more geometry");
    assert.equal(await page.$eval("#screen .sink3d canvas", (c) => c.__mark), 1, "same canvas after the redraw on release");
    assert.match(await page.$eval("#screen .lab-chips b", (b) => b.textContent), /^168 cm²$/, "numbers redrawn on release");

    // fewer fins cover less of the picture than more fins
    await dragSlider(page, '#screen input[data-d="n_fins"]', () => 0, { from: 1, to: 0, steps: 8 });
    const s4 = await view(), px4 = await snap();
    await dragSlider(page, '#screen input[data-d="n_fins"]', () => 0, { from: 0, to: 1, steps: 8 });
    const px12 = await snap();
    assert.equal(s4.nFins, 4);
    assert.ok(px12.metal > px4.metal * 1.15, `12 fins show more aluminium than 4: ${px4.metal} vs ${px12.metal}`);

    // fin height and pad thickness by keyboard on the focused slider (real key presses)
    await page.focus('#screen input[data-d="fin_height_mm"]');
    const tall0 = await snap();
    await page.keyboard.press("ArrowRight");
    await sleep(100);
    assert.equal((await view()).finMm, 20);
    const tall1 = await snap();
    assert.ok(tall1.covered > tall0.covered, `taller fins cover more: ${tall0.covered} -> ${tall1.covered}`);
    await page.focus('#screen input[data-d="pad_thickness_mm"]');
    await page.keyboard.press("ArrowRight");
    await sleep(100);
    assert.equal((await view()).padMm, 0.7);

    // the fan buttons drive the fan and the air streaks in the view
    await page.click('#screen .lab-fans .choice[data-s="Passive"]');
    assert.equal((await view()).fan, "Passive");
    await page.click('#screen .lab-fans .choice[data-s="Continuous"]');
    assert.equal((await view()).fan, "Continuous");
    assert.equal(await page.$eval("#screen .sink3d canvas", (c) => c.__mark), 1, "still the same canvas");
    // twenty more slider moves: the view's own GPU memory stays flat (old sinks are freed)
    const gpu0 = (await view()).gpu;
    for (let i = 0; i < 10; i++) await dragSlider(page, '#screen input[data-d="n_fins"]', () => 0, { from: i % 2, to: 1 - (i % 2), steps: 4 });
    await sleep(100);
    const gpu1 = (await view()).gpu;
    assert.ok(gpu1.geometries <= gpu0.geometries + 1 && gpu1.textures <= gpu0.textures, `view GPU memory ${JSON.stringify(gpu0)} -> ${JSON.stringify(gpu1)}`);

    // drag across the view: it turns (the picture changes) and the page doesn't move
    const sb = await (await page.$("#screen .sink3d")).boundingBox();
    const before = await page.evaluate(() => { const v = window.__aerotherm.screens.sinkView; return v.snapshot(); });
    await page.mouse.move(sb.x + sb.width * 0.3, sb.y + sb.height / 2); await page.mouse.down();
    for (let k = 1; k <= 10; k++) await page.mouse.move(sb.x + sb.width * (0.3 + 0.04 * k), sb.y + sb.height / 2);
    await page.mouse.up();
    const after = await snap();
    assert.ok(Math.abs(after.covered - before.covered) > 0.002 || Math.abs(after.metal - before.metal) > 0.002, `orbit changed the view: ${JSON.stringify([before, after])}`);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("Test Lab: the 3D view is freed when the screen changes (tab, start flight, many visits)", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING });
    const openLab = async () => {
      await page.evaluate(() => { window.__aerotherm.toMenu(); window.__aerotherm.screens.roadmap(); });
      await page.click('#screen .sec-tabs [data-a="lab"]');
      await page.waitForSelector("#screen .sink3d canvas");
      await page.evaluate(() => { window.__lastView = window.__aerotherm.screens.sinkView; });
    };
    const freed = () => page.evaluate(() => {
      const v = window.__lastView, gl = v.canvas.getContext("webgl2");
      return { disposed: v.disposed, lost: gl ? gl.isContextLost() : true, inDom: v.canvas.isConnected, current: window.__aerotherm.screens.sinkView };
    });
    // leaving by another tab
    await openLab();
    await page.click('#screen .sec-tabs [data-a="challenge"]');
    await page.waitForSelector("#screen .rm-map");
    assert.deepEqual(await freed(), { disposed: true, lost: true, inDom: false, current: null });
    // leaving by starting the flight
    await openLab();
    await page.click('#screen [data-act="go"]');
    await page.waitForFunction(() => window.__aerotherm.game.state === "play");
    assert.deepEqual(await freed(), { disposed: true, lost: true, inDom: false, current: null });
    // many visits (more than Chrome's 16 live WebGL contexts): each view is
    // freed, so Chrome never has to drop an old context
    const warnings = [];
    page.on("console", (m) => { if (/WebGL|context/i.test(m.text())) warnings.push(m.text()); });
    for (let i = 0; i < 20; i++) {
      await openLab();
      await page.click('#screen .sec-tabs [data-a="learn"]');
      assert.equal((await freed()).disposed, true, `visit ${i}`);
    }
    assert.equal(await page.$$eval("canvas", (c) => c.filter((x) => x.classList.contains("sink3d-canvas")).length), 0, "no 3D sink canvas left anywhere");
    assert.deepEqual(warnings.filter((t) => /too many/i.test(t)), [], "no WebGL context was dropped");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("level setup: every level on the map opens a compact setup screen", async () => {
    for (const [w, hgt] of [[1440, 900], [1024, 768], [1920, 1080]]) {
      const page = await h.page({ width: w, height: hgt, storage: RETURNING });
      await page.evaluate(() => { window.__aerotherm.progress.setUnlockAll(true); window.__aerotherm.toMenu(); window.__aerotherm.screens.roadmap(); });
      const ids = await page.$$eval("#screen .rm-pin", (p) => p.map((g) => g.dataset.id));
      assert.ok(ids.length >= 5, `levels on the map: ${ids}`);
      for (const id of ids) {
        await page.evaluate((id) => window.__aerotherm.screens.roadmap(id), id);
        await page.click('#screen [data-a="begin"]');
        // the water level's setup is the waterproof refit workshop (refit.test.js)
        await page.waitForSelector("#screen .brief-sheet, .refit3d, .dsel");
        // (the water level: its drone select, then its refit workshop, are its setup)
        if (await page.$(".dsel")) { await page.click('.dsel [data-a="exit"]'); await page.waitForSelector("#screen .roadmap-sheet"); continue; }
        if (await page.$(".refit3d")) { await page.click('.refit3d [data-a="exit"]'); await page.waitForSelector("#screen .roadmap-sheet"); continue; }
        const r = await page.evaluate(() => {
          const s = document.querySelector("#screen .brief-sheet"), go = s.querySelector('[data-act="go"]').getBoundingClientRect();
          return {
            title: s.querySelector("h2").textContent,
            tiles: s.querySelectorAll(".bf-tile").length,
            stars: s.querySelectorAll(".bf-stars li").length,
            fans: s.querySelectorAll('.bf-fans .choice[data-s]').length,
            pressed: s.querySelectorAll('.bf-fans .choice[aria-pressed="true"]').length,
            tutorial: !!s.querySelector('input[data-k="tutorial"]'),
            relay: s.querySelectorAll(".bf-relay .bf-mini").length,
            rivals: [...s.querySelectorAll(".bf-rival .bf-av")].map((a) => getComputedStyle(a).backgroundColor),
            scroll: s.scrollHeight - s.clientHeight,
            hOverflow: s.scrollWidth - s.clientWidth,
            goVisible: go.top >= 0 && go.bottom <= innerHeight && go.right <= innerWidth && go.width > 150,
            oldBits: !!s.querySelector(".facts, .choices, ul.brief, table.board"),
          };
        });
        const where = `${id} at ${w}x${hgt}`;
        assert.ok(r.title.length > 0, where);
        assert.ok(r.tiles >= 3 && r.tiles <= 4, `${where}: ${r.tiles} tiles`);
        assert.equal(r.stars, 3, where);
        assert.equal(r.fans, 4, where);
        assert.equal(r.pressed, 1, where);
        assert.equal(r.tutorial, id === "first-delivery", `${where}: tutorial switch only on the first delivery`);
        if (id === "fan-failure") assert.equal(r.relay, 4, `${where}: hand-over state`);
        assert.ok(r.rivals.every((c) => c !== "rgba(0, 0, 0, 0)"), `${where}: rival colours ${r.rivals}`);
        assert.equal(r.hOverflow, 0, `${where}: no sideways overflow`);
        assert.equal(r.goVisible, true, `${where}: Start flight fully on screen`);
        assert.equal(r.oldBits, false, `${where}: old fact tables and lists are gone`);
        if (w >= 1440) assert.equal(r.scroll, 0, `${where}: fits without scrolling`);
        // the back button returns to the map with this level still selected
        await page.click('#screen [data-act="back"]');
        await page.waitForSelector("#screen .rm-map");
        assert.equal(await page.$eval("#screen .rm-pin.sel", (g) => g.dataset.id), id, where);
      }
      assert.deepEqual(page.errors, []);
      await page.close();
    }
  });

  test("level setup: the fan setting chosen with the mouse is the one flown", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING });
    const open = async (id) => {
      await page.evaluate((id) => { window.__aerotherm.progress.setUnlockAll(true); window.__aerotherm.toMenu(); window.__aerotherm.screens.roadmap(id); }, id);
      await page.click('#screen [data-a="begin"]');
      await page.waitForSelector("#screen .brief-sheet");
    };
    const ids = await page.evaluate(() => { window.__aerotherm.toMenu(); window.__aerotherm.screens.roadmap(); return [...document.querySelectorAll("#screen .rm-pin")].map((g) => g.dataset.id); });
    const id = ids.includes("street-race") ? "street-race" : ids[1];
    for (const choice of ["Passive", "Continuous", "Adaptive", "Optimized"]) {
      await open(id);
      const note0 = await page.$eval("#screen .bf-note", (p) => p.textContent);
      await page.click(`#screen .bf-fans .choice[data-s="${choice}"]`);
      const st = await page.evaluate(() => ({
        pressed: [...document.querySelectorAll('#screen .bf-fans .choice[aria-pressed="true"]')].map((b) => b.dataset.s),
        checked: [...document.querySelectorAll('#screen .bf-fans .choice[aria-checked="true"]')].map((b) => b.dataset.s),
        note: document.querySelector("#screen .bf-note").textContent,
      }));
      assert.deepEqual(st.pressed, [choice]);
      assert.deepEqual(st.checked, [choice]);
      if (choice !== "Optimized") assert.notEqual(st.note, note0, "the note describes the new setting");
      await page.click('#screen [data-act="go"]');
      await page.waitForFunction(() => window.__aerotherm.game.state === "play");
      const flown = await page.evaluate(() => ({ id: window.__aerotherm.game.session.mission.id, s: window.__aerotherm.game.session.player.strategy }));
      assert.deepEqual(flown, { id, s: choice });
    }
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("level setup: the first delivery's tutorial switch is clicked like a switch and is honoured", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: {} });
    await page.evaluate(() => { window.__aerotherm.toMenu(); window.__aerotherm.screens.roadmap("first-delivery"); });
    await page.click('#screen [data-a="begin"]');
    const checked = () => page.$eval('#screen input[data-k="tutorial"]', (e) => e.checked);
    assert.equal(await checked(), true, "on for a new player");
    await page.click("#screen .bf-toggle .bf-switch");                  // the drawn switch
    assert.equal(await checked(), false);
    await page.click("#screen .bf-toggle b");                           // its label text toggles it too
    assert.equal(await checked(), true);
    await page.click("#screen .bf-toggle .bf-switch");
    assert.equal(await checked(), false);
    await page.click('#screen [data-act="go"]');
    await page.waitForFunction(() => window.__aerotherm.game.state === "play");
    assert.equal(await page.evaluate(() => window.__aerotherm.game.tutorial), null, "switched off: no tutorial");
    // and on: the tutorial runs
    await page.evaluate(() => { window.__aerotherm.toMenu(); window.__aerotherm.screens.roadmap("first-delivery"); });
    await page.click('#screen [data-a="begin"]');
    if (!(await checked())) await page.click("#screen .bf-toggle .bf-switch");
    await page.click('#screen [data-act="go"]');
    await page.waitForFunction(() => window.__aerotherm.game.state === "play");
    assert.equal(await page.evaluate(() => !!window.__aerotherm.game.tutorial), true);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("level setup: pilot tips open and close; the relay level shows its hand-over state", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING });
    const ids = await page.evaluate(() => { window.__aerotherm.progress.setUnlockAll(true); window.__aerotherm.toMenu(); window.__aerotherm.screens.roadmap(); return [...document.querySelectorAll("#screen .rm-pin")].map((g) => g.dataset.id); });
    await page.evaluate((id) => window.__aerotherm.screens.roadmap(id), ids[0]);
    await page.click('#screen [data-a="begin"]');
    if (await page.$("#screen .bf-tips")) {
      assert.equal(await page.$eval("#screen .bf-tips", (d) => d.open), false, "tips start folded");
      await page.click("#screen .bf-tips summary");
      const open = await page.$eval("#screen .bf-tips", (d) => ({ open: d.open, items: d.querySelectorAll("li").length }));
      assert.equal(open.open, true);
      assert.ok(open.items >= 1);
      await page.click("#screen .bf-tips summary");
      assert.equal(await page.$eval("#screen .bf-tips", (d) => d.open), false);
    }
    if (ids.includes("fan-failure")) {
      await page.evaluate(() => window.__aerotherm.screens.roadmap("fan-failure"));
      await page.click('#screen [data-a="begin"]');
      const relay = await page.$$eval("#screen .bf-relay .bf-mini", (m) => m.map((x) => [x.querySelector("span").textContent, parseFloat(x.querySelector("b").textContent)]));
      assert.deepEqual(relay.map((x) => x[0]), ["ESC", "Motor", "Battery", "Charge"]);
      const amb = parseFloat(await page.$eval("#screen .bf-tile b", (b) => b.textContent));
      assert.ok(relay[0][1] > amb + 5, `the ESC starts hot: ${relay[0][1]} °C in ${amb} °C air`);
      assert.ok(relay[3][1] > 0 && relay[3][1] < 100, `charge ${relay[3][1]} %`);
    }
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});
