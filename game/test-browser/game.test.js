// End-to-end tests in real Chrome (GPU rendering, the built single-file
// game). Every flight is played by the keyboard pilot pressing real keys;
// nothing here calls into the simulation to move the drone.
//
//   npm run build && npm run test:browser

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch, addPilot, startMission, hudBoxes, SKIP } from "./harness.js";
const STORAGE_KEY = "aerotherm.v1";

const MISSION_IDS = ["first-delivery", "cool-budget", "dinner-rush", "street-race", "fan-failure"];
// every map is a street grid: a player brakes for corners
const FLY = { corners: 8 };
const FLY_OPTS = {};
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

describe("AeroTherm in Chrome", { skip: SKIP, timeout: 15 * 60 * 1000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  test("loads with WebGL and no console errors; every menu section opens", async () => {
    const page = await h.page();
    const gl = await page.evaluate(() => { const r = window.__aerotherm.scene.renderer; return r.getContext() instanceof WebGL2RenderingContext; });
    assert.ok(gl, "WebGL2");
    // corner toolbar on the start screen, and paint from the delivery map
    for (const sec of ["badges", "settings"]) {
      await page.evaluate(() => window.__aerotherm.toMenu());
      await page.click(`#screen [data-go="${sec}"]`);
      const title = await page.$eval("#screen section h2", (e) => e.textContent).catch(() => "");
      assert.ok(title.length > 0, `${sec} opened a screen`);
      await page.click('#screen [data-a="close"]');
    }
    await page.evaluate(() => window.__aerotherm.screens.roadmap());
    await page.click('#screen [data-go="paint"]');
    assert.equal(await page.$eval("#screen section h2", (e) => e.textContent), "Paint");
    // every Flight School lesson opens (from the delivery map)
    const openLearn = async () => { await page.evaluate(() => { window.__aerotherm.toMenu(); window.__aerotherm.screens.roadmap(); }); await page.click('#screen [data-a="learn"]'); };
    await openLearn();
    const lessons = await page.$$eval("#screen [data-l]", (b) => b.map((x) => x.dataset.l));
    assert.ok(lessons.length >= 5, `lessons: ${lessons}`);
    for (const id of lessons) {
      await openLearn();
      await page.click(`#screen [data-l="${id}"]`);
      await new Promise((r) => setTimeout(r, 200));
    }
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  // real key presses end to end on two levels (the fans prompt's and the four orders'); every level is
  // flown to its finish in Chrome by test-browser/reveal.test.js, and with keys in Node (playability)
  for (const id of ["cool-budget", "dinner-rush"]) {
    test(`${id}: played to the end with real key presses`, async () => {
      const page = await h.page({ width: 1280, height: 800 });
      await addPilot(page);
      await startMission(page, id);
      // Cool on a Budget hands over with the fans off: this player turns them to Auto
      if (id === "cool-budget") await page.keyboard.press("Digit2");
      let state;
      for (let i = 0; i < 16; i++) {
        state = await page.evaluate((o) => { window.__kb.fly(60, { seed: 7919, ...o }); const s = window.__aerotherm.game.session; return { done: s.done, status: s.player.status, t: s.player.t }; }, { ...FLY, ...FLY_OPTS[id] });
        if (state.done) break;
      }
      assert.equal(state.status, "delivered", JSON.stringify(state));
      // the results screen follows a moment later
      await page.evaluate(() => window.__aerotherm.advance(3));
      await page.waitForFunction(() => window.__aerotherm.game.state === "results");
      const verdict = await page.$eval("#screen .verdict", (e) => e.textContent);
      assert.match(verdict, /Delivered|orders delivered/);
      assert.deepEqual(page.errors, [], `${id} console errors`);
      await page.close();
    });
  }

  test("the step-by-step tutorial finishes when the player does each step", async () => {
    const page = await h.page({ storage: {} });
    await addPilot(page);
    await page.evaluate(() => { window.__aerotherm.toMenu(); window.__aerotherm.screens.roadmap("first-delivery"); });
    await page.click('#screen [data-a="begin"]');
    assert.equal(await page.$eval('#screen input[data-k="tutorial"]', (e) => e.checked), true, "tutorial is on for a new player");
    await page.click('#screen [data-act="go"]');
    await page.waitForFunction(() => window.__aerotherm.game.state === "play");
    // The prompt should teach just one key while keeping the chart.
    await page.evaluate(() => window.__aerotherm.advance(0.5));
    const pad = await page.evaluate(() => {
      const visible = sel => !!document.querySelector(sel)?.offsetWidth;
      return { keys: [...document.querySelectorAll(".coach .lit")].map(e => e.innerText.toLowerCase()),
        prompt: visible("#hud .prompt"), chart: visible(".panel.chart"), step: window.__aerotherm.game.tutorial.stepId };
    });
    assert.deepEqual(pad, { keys: ["space"], prompt: false, chart: true, step: "controls" });
    const seen = [];
    // The checks use live DOM layout, not WebGL pixels. Skip GPU draws between samples.
    await page.evaluate(() => { window.__aerotherm.scene.render = () => {}; });
    for (let i = 0; i < 500; i++) {
      const step = await page.evaluate(() => { const t = window.__aerotherm.game.tutorial; return t && !t.finished ? t.stepId : null; });
      if (step === null) break;
      if (!seen.includes(step)) seen.push(step);
      const clash = await page.evaluate(() => {
        const c = document.querySelector("#hud .coach"), q = document.querySelector("#hud .panel.quiz");
        if (!c || !q || q.hidden) return 0;
        const a = c.getBoundingClientRect(), b = q.getBoundingClientRect();
        return Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)) * Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
      });
      assert.equal(clash, 0, `coach card overlaps the quiz card at step ${step}`);
      await page.evaluate(() => window.__kb.fly(0.5, { seed: 31, corners: 8 }));
    }
    const done = await page.evaluate(() => ({ finished: window.__aerotherm.game.tutorial?.finished, saved: window.__aerotherm.progress.tutorialDone(), status: window.__aerotherm.game.session.player.status }));
    for (const name of ["controls", "climb", "forward", "pickup", "turn", "quiz", "delivery"])
      assert.ok(seen.includes(name), `expected ${name}, saw ${seen}`);
    assert.equal(done.status, "delivered");
    assert.equal(done.finished, true);
    assert.equal(done.saved, true);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("mouse movement only turns in flight, arrows and pause switches work independently", async () => {
    const page = await h.page({ storage: {} });
    await page.evaluate(() => window.__aerotherm.advance(0));
    await startMission(page, "first-delivery");
    const advance = (t = 0.25) => page.evaluate(t => {
      const a = window.__aerotherm;
      a.advance(t);
      const { pos, yaw } = a.game.session.player.flight;
      return { ...pos, yaw, step: a.game.tutorial?.stepId };
    }, t);
    const pad = await advance(4);
    await page.mouse.move(500, 410);
    assert.deepEqual(await advance(), pad);
    await page.keyboard.down("Space");
    assert.equal((await advance(1)).step, "climb");
    await page.keyboard.up("Space");
    const start = await advance(3);
    assert.equal(start.step, "climb", "early release should still prompt a climb");
    await page.mouse.move(500, 330);
    assert.equal((await advance()).yaw, start.yaw);
    await page.mouse.move(545, 330);
    const right = await advance();
    assert.ok(right.yaw < start.yaw);
    assert.equal(right.x, start.x);
    assert.equal(right.z, start.z);
    await page.mouse.move(500, 330);
    assert.ok(Math.abs((await advance()).yaw - start.yaw) < 1e-6);
    await page.keyboard.press("Escape");
    await page.click('[data-a="mouse"]');
    await page.click('[data-a="guide"]');
    await page.click('[data-a="resume"]');
    await page.mouse.move(760, 330);
    const off = await advance();
    assert.ok(Math.abs(off.yaw - start.yaw) < 1e-6);
    assert.equal(await page.$(".coach"), null);
    await page.keyboard.down("ArrowLeft");
    assert.ok((await advance()).yaw > off.yaw);
    await page.keyboard.up("ArrowLeft");
    await page.keyboard.press("Escape");
    await page.click('[data-a="guide"]');
    await page.click('[data-a="resume"]');
    assert.equal((await advance()).step, "climb");
    await page.keyboard.press("KeyT");
    await advance();
    assert.equal(await page.$eval(".coach", c => c.hidden), true);
    await page.keyboard.press("KeyT");
    await advance();
    assert.equal(await page.$eval(".coach", c => c.hidden), false);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  for (const [w, hgt] of [[1024, 768], [1280, 720], [1440, 900], [1920, 1080]]) {
    test(`HUD panels don't overlap at ${w}x${hgt}`, async () => {
      const page = await h.page({ width: w, height: hgt });
      await addPilot(page);
      await startMission(page, "street-race");
      await page.evaluate(() => window.__kb.fly(25, { seed: 5, corners: 8 }));
      for (const side of [null, "KeyT", "KeyH", "KeyI", "KeyG", "KeyT"]) {
        if (side) { await page.keyboard.press(side); await page.evaluate(() => window.__aerotherm.advance(0.5)); }
        const b = await hudBoxes(page);
        const keys = Object.keys(b);
        for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
          const o = overlap(b[keys[i]], b[keys[j]]);
          assert.ok(o < 1, `${w}x${hgt} ${side ?? "default"}: ${keys[i]} overlaps ${keys[j]} by ${o.toFixed(0)} px²`);
        }
        for (const [k, r] of Object.entries(b)) assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= w + 1 && r.y + r.h <= hgt + 1, `${k} off screen: ${JSON.stringify(r)}`);
        if (side && side !== "KeyI") await page.keyboard.press(side);   // flights start in Engineer view; after I the rest run in the simple view
      }
      await page.close();
    });
  }

  // The water level's HUD adds cells (the ballast, the medium, the depth;
  // the motor current in place of the throttle): the same checks in the
  // air, floating and under water, plus every status-bar cell inside the
  // bar and clear of the others.
  for (const [w, hgt] of [[1024, 768], [1280, 720], [1440, 900]]) {
    test(`water level HUD panels don't overlap at ${w}x${hgt}`, async () => {
      const page = await h.page({ width: w, height: hgt });
      await page.evaluate(() => { const A = window.__aerotherm; A.setHowtos(false); A.setCutscenes(false); A.beginFlight(A.missionById("deep-dive"), { refit: "filled" }); A.advance(0.5); A.divePilot(true, { seed: 7919 }); });
      // fly with the dive pilot until `pred`; a card that holds the flight (the slow-water card) is closed with its button
      const flyTo = async (pred, max = 240) => {
        for (let t = 0; t < max; t += 0.25) {
          if (await page.evaluate(pred)) return true;
          const st = await page.evaluate(() => { window.__aerotherm.advance(0.25); return window.__aerotherm.game.state; });
          if (st === "howto") await page.evaluate(() => { const b = [...document.querySelectorAll("#screen button")].filter((x) => x.offsetParent); b.at(-1)?.click(); });
          else if (st !== "play") return false;
        }
        return false;
      };
      const phases = [
        ["air", () => window.__aerotherm.game.session.player.flight.pos.y > 8],
        ["surface", () => window.__aerotherm.game.session.player.medium === "surface"],
        ["under water", () => { const p = window.__aerotherm.game.session.player; return p.medium === "water" && p.depth > 5; }],
      ];
      for (const [name, pred] of phases) {
        assert.ok(await flyTo(pred), `${w}x${hgt}: reached ${name}`);
        for (const side of [null, "KeyT", "KeyH", "KeyI", "KeyG", "KeyT"]) {
          if (side) { await page.keyboard.press(side); await page.evaluate(() => window.__aerotherm.advance(1 / 60)); }
          const b = await hudBoxes(page);
          const keys = Object.keys(b);
          for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
            const o = overlap(b[keys[i]], b[keys[j]]);
            assert.ok(o < 1, `${w}x${hgt} ${name} ${side ?? "default"}: ${keys[i]} overlaps ${keys[j]} by ${o.toFixed(0)} px²`);
          }
          for (const [k, r] of Object.entries(b)) assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= w + 1 && r.y + r.h <= hgt + 1, `${name} ${k} off screen: ${JSON.stringify(r)}`);
          // the status bar's own cells (simple view): inside the bar, none on top of another
          const cells = await page.evaluate(() => {
            const bar = document.querySelector("#hud .statusbar");
            const vis = (e) => { if (!e || e.hidden) return false; const cs = getComputedStyle(e); return cs.display !== "none" && cs.visibility !== "hidden" && e.getBoundingClientRect().width > 0; };
            if (!vis(bar)) return null;
            const R = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, c: e.className }; };
            return { bar: R(bar), cells: [...bar.children].filter(vis).map(R) };
          });
          if (cells) {
            for (const c of cells.cells) assert.ok(c.x >= cells.bar.x - 1 && c.x + c.w <= cells.bar.x + cells.bar.w + 1, `${w}x${hgt} ${name}: status cell ${c.c} outside the bar`);
            for (let i = 0; i < cells.cells.length; i++) for (let j = i + 1; j < cells.cells.length; j++) {
              assert.ok(overlap(cells.cells[i], cells.cells[j]) < 1, `${w}x${hgt} ${name}: status cells ${cells.cells[i].c} and ${cells.cells[j].c} overlap`);
            }
          }
          if (side && side !== "KeyI") await page.keyboard.press(side);
        }
        // back to the Engineer view for the next phase
        await page.evaluate(() => window.__aerotherm.hud.setEngineer(true));
      }
      assert.deepEqual(page.errors, []);
      await page.close();
    });
  }

  // ------------------------------------------------------------ fans, cooling charge, cut-outs
  const flyUntil = async (page, fn, max = 300, step = 0.5) => {
    for (let t = 0; t < max; t += step) { if (await page.evaluate(fn)) return true; await page.evaluate((s) => window.__kb.fly(s, { corners: 8, seed: 7919 }), step); }
    return page.evaluate(fn);
  };

  test("HUD controls take real mouse clicks: status-bar fans, the view switch and the Engineer fan keys", async () => {
    const page = await h.page({ width: 1440, height: 900 });
    await startMission(page, "first-delivery");
    const strat = () => page.evaluate(() => window.__aerotherm.game.session.player.strategy);
    const clickAt = async (sel) => {
      const p = await page.evaluate((sel) => { const b = document.querySelector(sel); const r = b.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; return { x, y, top: document.elementFromPoint(x, y) === b || b.contains(document.elementFromPoint(x, y)) }; }, sel);
      assert.ok(p.top, `${sel} is the element under the mouse`);
      await page.mouse.click(p.x, p.y);
      await page.evaluate(() => window.__aerotherm.advance(0.1));
    };
    await clickAt('#hud .fan-keys [data-s="Continuous"]'); assert.equal(await strat(), "Continuous", "Engineer fan key");
    await clickAt('#hud .fan-keys [data-s="Passive"]'); assert.equal(await strat(), "Passive");
    await page.keyboard.press("KeyI"); await page.evaluate(() => window.__aerotherm.advance(0.1));
    await clickAt('#hud .sb-fans [data-s="Optimized"]'); assert.equal(await strat(), "Optimized", "status-bar fan button");
    await clickAt('#hud .sb-eng');
    assert.equal(await page.evaluate(() => window.__aerotherm.hud.engineer), true, "the Engineer view button");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("Cool on a Budget: the charge meter drains on Max; when it is empty a banner flashes, collapses, and the fans grey out", async () => {
    const page = await h.page({ width: 1440, height: 900 });
    await addPilot(page);
    await startMission(page, "cool-budget");
    const meter = () => page.evaluate(() => ({
      strip: document.querySelector("#hud .strip .cell.cool .v").textContent, bar: parseFloat(document.querySelector("#hud .strip .meter.charge i").style.width),
      left: window.__aerotherm.game.session.player.chargeLeftWh,
    }));
    await page.evaluate(() => window.__kb.fly(3, { corners: 8, seed: 7919 }));
    const m0 = await meter();
    assert.match(m0.strip, /^25mWh left$/, "full charge in the Engineer view");
    await page.keyboard.press("Digit3");
    await page.evaluate(() => window.__kb.fly(15, { corners: 8, seed: 7919 }));
    const m1 = await meter();
    assert.ok(m1.left < 0.025 - 0.006 && m1.bar < 76, `draining on Max: ${JSON.stringify(m1)}`);
    const mwh = m1.left * 1000;
    assert.equal(m1.strip, `${mwh < 9.95 ? mwh.toFixed(1) : Math.round(mwh)}mWh left`);
    // the simple view shows the same meter next to the fans
    await page.keyboard.press("KeyI"); await page.evaluate(() => window.__aerotherm.advance(0.1));
    const sb = await page.evaluate(() => { const c = document.querySelector("#hud .sb-charge"); return { vis: !c.hidden && getComputedStyle(c).display !== "none", txt: c.querySelector(".sb-cval").textContent }; });
    assert.ok(sb.vis && /mWh left/.test(sb.txt), JSON.stringify(sb));
    // before it runs out, the HUD says to switch to Auto
    assert.ok(await flyUntil(page, () => document.querySelector("#hud .hud-act:not([hidden])")?.textContent.includes("Charge low"), 40, 0.25), "charge-low prompt");
    assert.ok(await flyUntil(page, () => window.__aerotherm.game.session.player.chargeEmpty, 40, 0.25));
    await page.evaluate(() => window.__aerotherm.advance(0.3));
    const empty = await page.evaluate(() => ({
      banner: document.querySelector("#hud .hud-alert .t")?.textContent, tag: document.querySelector("#hud .sb-cval").textContent,
      disabled: [...document.querySelectorAll("#hud .sb-fans [data-s]")].every((b) => b.disabled), fan: window.__aerotherm.game.session.player.lastRates.fan_speed,
    }));
    assert.deepEqual(empty, { banner: "Cooling charge empty", tag: "Empty", disabled: true, fan: 0 });
    // 3 s after it appeared it shrinks into the charge meter, leaving the view clear
    await page.evaluate(() => window.__aerotherm.advance(2.9));
    const target = await page.evaluate(() => { const a = document.querySelector("#hud .hud-alert"), c = document.querySelector("#hud .sb-charge"); return { out: a.classList.contains("out"), dx: parseFloat(a.style.getPropertyValue("--dx")), landed: c.classList.contains("landed") }; });
    assert.equal(target.out, true, "collapsing");
    assert.equal(target.landed, true, "into the charge meter");
    await page.evaluate(() => window.__aerotherm.advance(0.6));
    assert.equal(await page.$("#hud .hud-alert"), null, "the banner is gone");
    // the fan keys do nothing now
    await page.keyboard.press("Digit2"); await page.evaluate(() => window.__aerotherm.advance(0.1));
    assert.equal(await page.evaluate(() => window.__aerotherm.game.session.player.lastRates.fan_speed), 0);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("Cool on a Budget, fans left off: the prompt says to turn them up; then a thermal cut-out, a fall, and the results", async () => {
    const page = await h.page({ width: 1280, height: 720 });
    await addPilot(page);
    await startMission(page, "cool-budget");
    // (the hand-over ESCs start at 71.8 °C: the wind prompt and "ESCs heating"
    // come first, the heat beep's 77 °C and "ESCs hot" about 75 s in)
    assert.ok(await flyUntil(page, () => { const a = document.querySelector("#hud .hud-act"); return !a.hidden && /ESCs hot/.test(a.textContent); }, 120), "the prompt shows");
    const act = await page.$eval("#hud .hud-act", (a) => a.textContent);
    assert.match(act, /ESCs hot.*Fans help.*2.*Auto.*Max drains the charge/);
    // the prompt doesn't cover the other panels (both views)
    for (const view of ["engineer", "simple"]) {
      const b = await hudBoxes(page);
      assert.ok(b.act, `${view}: prompt visible`);
      for (const [k, r] of Object.entries(b)) if (k !== "act") assert.ok(overlap(b.act, r) < 1, `${view}: the prompt overlaps ${k}`);
      if (view === "engineer") { await page.keyboard.press("KeyI"); await page.evaluate(() => window.__aerotherm.advance(0.1)); }
    }
    assert.ok(await flyUntil(page, () => !!window.__aerotherm.game.session.player.failure, 200, 0.25), "the ESCs cut out");
    const cut = await page.evaluate(() => { const p = window.__aerotherm.game.session.player; return { title: document.querySelector("#hud .hud-cutout .t")?.textContent, cls: document.getElementById("hud").className, falling: p.falling, rpm: p.lastRates.rpm, y: p.flight.pos.y }; });
    assert.equal(cut.title, "ESC thermal cut-out");
    assert.match(cut.cls, /\bcut\b/);
    assert.ok(cut.falling && cut.rpm === 0 && cut.y > 5, JSON.stringify(cut));
    assert.equal(await page.evaluate(() => window.__aerotherm.game.state), "play", "the sequence plays before the results");
    for (let i = 0; i < 60 && !(await page.evaluate(() => !!window.__aerotherm.game.session.player.crash)); i++) await page.evaluate(() => window.__aerotherm.advance(0.1));
    const crash = await page.evaluate(() => ({ crash: window.__aerotherm.game.session.player.crash, y: window.__aerotherm.game.session.player.flight.pos.y, d2: document.querySelector("#hud .hud-cutout .d2").textContent }));
    assert.ok(crash.crash && crash.crash.height > 5, JSON.stringify(crash));
    assert.match(crash.d2, /^It fell \d+ m\.$/);
    await page.evaluate(() => window.__aerotherm.advance(3.2));
    await page.waitForFunction(() => window.__aerotherm.game.state === "results");
    const res = await page.evaluate(() => ({ h2: document.querySelector("#screen h2").textContent, verdict: document.querySelector("#screen .verdict").textContent }));
    assert.equal(res.h2, "ESC thermal cut-out");
    assert.match(res.verdict, /^ESC thermal cut-out at 85 °C, \d:\d\d into the flight: the motors stopped and the drone fell \d+ m\. .*The fans were off\./);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("Fan Failure: the alarm banner shrinks into a 'Fans failed' tag on the fan control after about 3 s", async () => {
    const page = await h.page({ width: 1440, height: 900 });
    await addPilot(page);
    await startMission(page, "fan-failure");
    assert.ok(await flyUntil(page, () => !!document.querySelector("#hud .hud-alert"), 40, 0.25));
    assert.equal(await page.$eval("#hud .hud-alert .t", (e) => e.textContent), "Cooling fans failed");
    await page.evaluate(() => window.__aerotherm.advance(2.4));
    assert.ok(await page.$("#hud .hud-alert:not(.out)"), "still showing before 3 s");
    await page.evaluate(() => window.__aerotherm.advance(1.4));
    assert.equal(await page.$("#hud .hud-alert"), null, "gone after about 3.5 s");
    const st = await page.evaluate(() => ({ cell: document.querySelector("#hud .strip .cell.failed .v")?.textContent, keys: [...document.querySelectorAll("#hud .fan-keys button")].every((b) => b.disabled) }));
    assert.match(st.cell, /FAILED/); assert.ok(st.keys);
    await page.keyboard.press("KeyI"); await page.evaluate(() => window.__aerotherm.advance(0.1));
    assert.equal(await page.$eval("#hud .sb-fans .sb-failed", (e) => getComputedStyle(e).display !== "none" && e.textContent), "Fans failed");
    // and it stays gone for the rest of the flight
    await page.evaluate(() => window.__kb.fly(30, { corners: 8, seed: 7919 }));
    assert.equal(await page.$("#hud .hud-alert"), null);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("battery cut-off: the power goes, the HUD lights drop out, the drone falls, and the results say why", async () => {
    const page = await h.page({ width: 1280, height: 720 });
    await addPilot(page);
    await startMission(page, "first-delivery");
    await page.evaluate(() => window.__kb.fly(10, { corners: 8, seed: 7919 }));
    // play-test shortcut: drain the battery to just above its reserve (the
    // battery's own run-down is covered by test/cooling.test.js)
    await page.evaluate(() => { const p = window.__aerotherm.game.session.player; const E = p.P.battery.voltage * p.P.battery.capacity * 3600; p.y[4] = (p.P.battery.initial_soc - p.P.battery.minimum_soc - 0.0003) * E; });
    assert.ok(await flyUntil(page, () => !!window.__aerotherm.game.session.player.failure, 20, 0.1));
    await page.evaluate(() => window.__aerotherm.advance(0.2));
    await new Promise((r) => setTimeout(r, 1500));   // the flicker-out is a 1.2 s CSS animation (real time)
    const st = await page.evaluate(() => { const p = window.__aerotherm.game.session.player; return { kind: p.failure.kind, cls: document.getElementById("hud").className, title: document.querySelector("#hud .hud-cutout .t").textContent, strip: +getComputedStyle(document.querySelector("#hud .strip")).opacity, fan: p.lastRates.fan_speed }; });
    assert.equal(st.kind, "battery"); assert.equal(st.title, "Battery cut-off"); assert.equal(st.fan, 0);
    assert.match(st.cls, /lights-out/);
    assert.ok(st.strip < 0.3, `HUD panels dark (${st.strip})`);
    for (let i = 0; i < 60 && !(await page.evaluate(() => !!window.__aerotherm.game.session.player.crash)); i++) await page.evaluate(() => window.__aerotherm.advance(0.1));
    await page.evaluate(() => window.__aerotherm.advance(3.2));
    await page.waitForFunction(() => window.__aerotherm.game.state === "results");
    assert.match(await page.$eval("#screen .verdict", (e) => e.textContent), /^Battery cut-off at the 20 % reserve, .*the power was cut and the drone fell \d+ m\.(?: .+)?$/);
    // the next flight starts with the lights on
    await startMission(page, "first-delivery");
    assert.doesNotMatch(await page.evaluate(() => document.getElementById("hud").className), /lights-out|cut/);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("GPU memory stays flat when loading the maps again and again", async () => {
    const page = await h.page();
    const mem = () => page.evaluate(() => { const m = window.__aerotherm.scene.renderer.info.memory; return { g: m.geometries, t: m.textures }; });
    const loadAll = async () => { for (const id of ["first-delivery", "fan-failure", "dinner-rush"]) { await startMission(page, id); await page.evaluate(() => window.__aerotherm.advance(0.2)); } };
    await loadAll();
    const first = await mem();
    for (let i = 0; i < 3; i++) await loadAll();
    const last = await mem();
    assert.ok(last.g <= first.g + 5 && last.t <= first.t + 2, `first ${JSON.stringify(first)} last ${JSON.stringify(last)}`);
    await page.close();
  });

  test("flight data downloads as a CSV with the documented columns", async () => {
    const dir = await mkdtemp(join(tmpdir(), "aerotherm-csv-"));
    try {
      const page = await h.page();
      const cdp = await page.createCDPSession();
      await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dir });
      await addPilot(page);
      await startMission(page, "first-delivery");
      await page.evaluate(() => { for (let i = 0; i < 8 && !window.__aerotherm.game.session.done; i++) window.__kb.fly(60, { seed: 7919, corners: 8 }); window.__aerotherm.advance(3); });
      await page.waitForFunction(() => window.__aerotherm.game.state === "results");
      const btn = await page.$$eval("#screen button", (bs) => bs.findIndex((b) => /Download flight data/.test(b.textContent)));
      assert.ok(btn >= 0, "download button");
      await page.$$eval("#screen button", (bs, i) => bs[i].click(), btn);
      let files = [];
      for (let i = 0; i < 50 && !files.some((f) => f.endsWith(".csv")); i++) { await new Promise((r) => setTimeout(r, 100)); files = await readdir(dir); }
      const csv = files.find((f) => f.endsWith(".csv"));
      assert.match(csv ?? "", /^aerotherm_first-delivery_\d{8}_\d{4}\.csv$/);
      const text = await readFile(join(dir, csv), "utf8");
      const lines = text.trim().split(/\r?\n/).filter((l) => !l.startsWith("#"));
      const [head, ...rows] = lines;
      assert.ok(head.startsWith("time_s,battery_C,esc_C,motor_C,sink_C"), head);
      assert.ok(rows.length > 60, `${rows.length} rows`);
      await page.close();
    } finally { await rm(dir, { recursive: true, force: true }); }
  });

  test("3D hangar: Start opens it, the drone is built by dragging parts with the mouse, then the delivery map opens", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: {} });
    await page.click('#screen [data-go="go"]');                       // "Start" for a new player
    await page.waitForSelector(".hangar3d canvas");
    assert.equal(await page.$(".hg-skip"), null, "a first build can't be skipped");
    await new Promise((r) => setTimeout(r, 400));
    const hv = () => page.evaluate(() => { const v = window.__aerotherm.screens.hangarView; return v ? { step: v.step, mistakes: v.mistakes, finished: v.finished, open: v.openSlots } : null; });
    const drag = async (from, to) => {
      await page.mouse.move(from.x, from.y); await page.mouse.down();
      for (let k = 1; k <= 12; k++) await page.mouse.move(from.x + ((to.x - from.x) * k) / 12, from.y + ((to.y - from.y) * k) / 12);
      await page.mouse.up(); await new Promise((r) => setTimeout(r, 450));
    };
    const pile = (i) => page.evaluate((i) => window.__aerotherm.screens.hangarView.pileScreen(i), i);
    const slot = (id) => page.evaluate((id) => window.__aerotherm.screens.hangarView.slotScreen(id), id);
    const seen = [];
    let wrongTried = false;
    for (let guard = 0; guard < 40; guard++) {
      const st = await hv();
      if (!st || st.finished) break;
      if (st.step && !seen.includes(st.step)) seen.push(st.step);
      // between steps the bench is briefly empty while the next parts come out
      const ready = await page.evaluate(() => { const v = window.__aerotherm.screens.hangarView; return [0, 1].some((i) => (v.pileScreen(i)?.left ?? 0) > 0); });
      if (!st.open.length || !ready) { await new Promise((r) => setTimeout(r, 300)); continue; }
      // pick a pile, and (once) try a prop on the wrong motor first
      let pi = 0, target = st.open[0];
      if (st.step === "prop") {
        const p0 = await pile(0), p1 = await pile(1);
        const piles = [p0, p1].filter((p) => p && p.left > 0);
        const want = piles[0];
        pi = want === p0 ? 0 : 1;
        if (!wrongTried) { wrongTried = true; const bad = st.open.find((o) => o.dir !== want.dir); await drag(want, await slot(bad.id)); assert.equal((await hv()).mistakes, 1, "a prop on the wrong motor counts as a mistake"); }
        target = st.open.find((o) => o.dir === want.dir);
      }
      await drag(await pile(pi), await slot(target.id));
    }
    const end = await hv();
    assert.deepEqual(seen, ["motor", "prop", "battery", "esc", "sink", "fan", "pod"]);
    assert.equal(end.finished, true);
    assert.equal(end.mistakes, 1);
    assert.deepEqual(await page.evaluate(() => window.__aerotherm.progress.hangar()), { done: true, perfect: false });
    // the finish button leads to the delivery map
    await page.waitForSelector('.hg-panel [data-a="go"]');
    await page.click('.hg-panel [data-a="go"]');
    await page.waitForSelector("#screen .rm-map");
    assert.equal(await page.$$eval("#screen .rm-pin", (p) => p.length), 6);   // six places (Atlantis, the water level, last)
    assert.equal(await page.$(".hangar3d"), null, "the hangar is closed and disposed");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("delivery map: pins open a one-card brief and Fly starts the mission", async () => {
    const page = await h.page({ storage: { [STORAGE_KEY]: JSON.stringify({ hangar: { done: true, perfect: true } }) } });
    // Start always opens the build; a returning player can skip it
    await page.click('#screen [data-go="go"]');
    await page.waitForSelector(".hangar3d");
    await page.click('[data-a="skip"]');
    await page.waitForSelector("#screen .rm-map");
    assert.equal(await page.$(".hg-skip"), null, "the skip button goes away with the hangar");
    assert.equal(await page.$(".hangar3d"), null);
    const next = await page.$eval("#screen .rm-pin.next", (g) => g.dataset.id);
    assert.equal(next, "first-delivery");
    // you travel the map: only the first delivery is open
    assert.deepEqual(await page.$$eval("#screen .rm-pin:not(.locked)", (p) => p.map((g) => g.dataset.id)), ["first-delivery"]);
    await page.click('#screen .rm-pin[data-id="street-race"]');
    assert.match(await page.$eval("#screen .rm-card h2", (e) => e.textContent), /Paris/);
    assert.equal(await page.$('#screen [data-a="begin"]'), null, "a locked delivery can't be flown");
    assert.match(await page.$eval("#screen .rm-locked", (e) => e.textContent), /Los Angeles/);
    await page.click('#screen [data-a="go-next"]');                  // jumps back to the open one
    assert.equal(await page.$eval("#screen .rm-pin.sel", (g) => g.dataset.id), "first-delivery");
    // the Settings switch opens every delivery
    await page.click('#screen [data-go="settings"]');
    await page.click('#screen [data-a="unlock"]');
    await page.click('#screen [data-a="close"]');
    await page.click('#screen .rm-pin[data-id="street-race"]');
    await page.click('#screen [data-a="begin"]');
    await page.click('#screen [data-act="go"]');
    await page.waitForFunction(() => window.__aerotherm.game.state === "play" && window.__aerotherm.game.session.mission.id === "street-race");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("Design Lab: a Test Lab flight with a custom heat sink is recorded and compared with a baseline run", async () => {
    const page = await h.page({ storage: {} });
    const fly = async (design) => {
      await page.evaluate(() => { window.__aerotherm.toMenu(); window.__aerotherm.screens.roadmap(); });
      await page.click('#screen [data-a="lab"]');
      await page.evaluate((d) => {
        const set = (sel, v) => { const i = document.querySelector("#screen " + sel); i.value = v; i.dispatchEvent(new Event("input", { bubbles: true })); };
        set('input[data-k="ambient"]', 35); set('input[data-k="payload"]', 3.0);
        for (const [k, v] of Object.entries(d)) set(`input[data-d="${k}"]`, v);
        document.querySelector('#screen .choice[data-s="Continuous"]').click();
      }, design);
      await page.click('#screen [data-act="go"]');
      await page.waitForFunction(() => window.__aerotherm.game.state === "play");
      await page.keyboard.down("Space"); await page.evaluate(() => window.__aerotherm.advance(4)); await page.keyboard.up("Space");
      await page.keyboard.down("KeyW"); await page.evaluate(() => { for (let i = 0; i < 12; i++) window.__aerotherm.advance(10); }); await page.keyboard.up("KeyW");
      const nf = await page.evaluate(() => window.__aerotherm.game.session.player.P.heatsink.n_fins);
      await page.keyboard.press("Enter");
      await page.evaluate(() => window.__aerotherm.advance(3));
      await page.waitForFunction(() => window.__aerotherm.game.state === "results");
      return nf;
    };
    assert.equal(await fly({ n_fins: 8, fin_height_mm: 15, pad_thickness_mm: 0.6 }), 8);
    assert.equal(await fly({ n_fins: 12, fin_height_mm: 25, pad_thickness_mm: 0.3 }), 12);
    const rows = await page.$$eval("#screen table.compare tr", (trs) => trs.map((t) => [...t.cells].map((c) => c.textContent.trim())));
    const head = rows[0], col = head.indexOf("Heat sink"), esc = head.indexOf("ESC peak");
    assert.ok(col > 0, `columns ${head}`);
    assert.deepEqual(rows.slice(1).map((r) => r[col]), ["baseline", "12×25 / 0.3"]);
    const [base, big] = rows.slice(1).map((r) => parseFloat(r[esc]));
    assert.ok(big < base - 5, `ESC peak baseline ${base} vs big sink ${big}`);
    assert.equal(await page.$eval('#screen [data-cmp="1"]', (b) => b.getAttribute("aria-pressed")), "true", "ESC chart shown by default");
    const runs = await page.evaluate(() => window.__aerotherm.progress.testRuns().map((r) => r.design));
    assert.deepEqual(runs, [null, { n_fins: 12, fin_height_mm: 25, pad_thickness_mm: 0.3 }]);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("pausing: the on-screen button, P and Esc pause; leaving full screen and losing focus pause too", async () => {
    const page = await h.page({ storage: { "aerotherm.v1": JSON.stringify({ hangar: { done: true }, tutorialDone: true }) } });
    await startMission(page, "first-delivery");
    const st = () => page.evaluate(() => window.__aerotherm.game.state);
    await page.click("#hud .hud-pause"); assert.equal(await st(), "paused", "the pause button pauses");
    await page.keyboard.press("Escape"); assert.equal(await st(), "play", "Esc resumes");
    await page.keyboard.press("KeyP"); assert.equal(await st(), "paused"); await page.keyboard.press("KeyP");
    await page.evaluate(() => window.dispatchEvent(new Event("blur"))); assert.equal(await st(), "paused", "losing focus pauses");
    await page.keyboard.press("Escape");
    await page.evaluate(() => document.dispatchEvent(new Event("fullscreenchange"))); assert.equal(await st(), "paused", "leaving full screen pauses");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("X-ray: the button and the X key show the drone's insides with live part tags, and a new flight starts without it", async () => {
    const page = await h.page({ storage: { "aerotherm.v1": JSON.stringify({ hangar: { done: true }, tutorialDone: true }) } });
    await startMission(page, "first-delivery");
    await page.evaluate(() => { window.__aerotherm.autopilot(true); window.__aerotherm.advance(15); });
    const st = () => page.evaluate(() => {
      const s = window.__aerotherm.scene, vis = (e) => !!e && getComputedStyle(e).opacity !== "0";
      return { xray: s.player.xray, pressed: document.querySelector("#hud .hud-xray").getAttribute("aria-pressed"), veil: document.querySelector(".xray-veil")?.classList.contains("on") ?? false,
        tags: [...document.querySelectorAll(".xray-tag.on")].map((t) => t.textContent.replace(/\s+/g, " ").trim()),
        camDist: s.camera.position.distanceTo(s.player.group.position) };
    });
    const before = await st();
    assert.equal(before.xray, false); assert.equal(before.veil, false);
    await page.click("#hud .hud-xray");                                  // a real mouse click on the button
    await page.evaluate(() => window.__aerotherm.advance(2));
    const on = await st();
    assert.equal(on.xray, true); assert.equal(on.pressed, "true"); assert.equal(on.veil, true);
    assert.equal(on.tags.length, 3, `three part tags: ${on.tags}`);
    for (const t of on.tags) assert.match(t, /^(Motor|ESC|Battery) ?\d+\.\d °C \/ \d+$/);
    assert.ok(on.camDist < before.camDist * 0.6, `camera moves in (${before.camDist.toFixed(1)} -> ${on.camDist.toFixed(1)} m)`);
    await page.keyboard.press("KeyX");
    await page.evaluate(() => window.__aerotherm.advance(0.5));
    const off = await st();
    assert.equal(off.xray, false); assert.equal(off.pressed, "false"); assert.equal(off.veil, false); assert.equal(off.tags.length, 0);
    await page.keyboard.press("KeyX");                                   // on again, then a new flight
    await startMission(page, "first-delivery");
    const fresh = await st();
    assert.equal(fresh.xray, false); assert.equal(fresh.veil, false); assert.equal(fresh.pressed, "false");
    assert.match(await page.$eval("#hud .keys-hint", (e) => e.textContent), /x-ray/i);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("one rendering setup: shadows on, no bloom, no graphics setting", async () => {
    const page = await h.page({ storage: {} });
    await startMission(page, "dinner-rush");
    const r = await page.evaluate(() => { const s = window.__aerotherm.scene; window.__aerotherm.advance(0.1); return { shadows: s.renderer.shadowMap.enabled, composer: "composer" in s, calls: s.renderer.info.render.calls }; });
    assert.equal(r.shadows, true); assert.equal(r.composer, false);
    assert.ok(r.calls > 20, `draw calls ${r.calls}`);
    await page.evaluate(() => window.__aerotherm.toMenu());
    await page.click('#screen [data-go="settings"]');
    assert.equal(await page.$('#screen [data-q]'), null, "no graphics switch in Settings");
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});
