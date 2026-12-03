// The HUD's drone diagram in Chrome: on screen in both views, every part
// coloured against its own limit, the part closest to its limit named and
// outlined, the state word, the fans (spinning, failed), the fan controls
// that say what each setting does and costs, and no overlap with the other
// HUD panels at 1440x900 and 1280x800.
//
//   npm run build && node --test test-browser/dronediagram.test.js

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, addPilot, startMission, hudBoxes, SKIP } from "./harness.js";

const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
// part temperatures [battery, ESC, motor, sink] set straight into the model state, then a moment of flight
const setTemps = (page, t) => page.evaluate((t) => { const p = window.__aerotherm.game.session.player; t.forEach((v, i) => { p.y[i] = v; }); window.__aerotherm.advance(0.5); }, t);
const read = (page) => page.evaluate(() => {
  const d = document.querySelector("#hud .drone-dia"), cs = getComputedStyle(d), r = d.getBoundingClientRect();
  const part = (k) => { const g = d.querySelector(`.dd-${k}`); return { cls: g.getAttribute("class"), c: g.style.getPropertyValue("--c") }; };
  return {
    shown: cs.display !== "none" && r.width > 0, rows: getComputedStyle(d.querySelector(".dd-rows")).display !== "none",
    hot: d.querySelector(".dd-hot").textContent, state: d.querySelector(".dd-state").textContent,
    motors: part("motors"), escs: part("escs"), battery: part("battery"),
    svg: d.querySelector(".dd-svg").getAttribute("class"), fans: d.querySelector(".dd-fpct").textContent,
    vals: [...d.querySelectorAll(".dd-row .dd-v")].map((e) => e.textContent),
  };
});

describe("drone diagram", { skip: SKIP, timeout: 6 * 60 * 1000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  test("every part is coloured against its own limit; the closest is named, outlined, and sets the state word", async () => {
    const page = await h.page({ width: 1440, height: 900 });
    await addPilot(page);
    await startMission(page, "cool-budget");
    await page.evaluate(() => window.__kb.fly(4, { corners: 8, seed: 7919 }));
    await setTemps(page, [30, 50, 50, 45]);
    let d = await read(page);
    assert.ok(d.shown && d.rows, "Engineer view: the drone and its numbers");
    assert.equal(d.state, "OK");
    assert.match(d.hot, /^Battery \d+ \/ 55 °C$/, "the battery (25 °C left) is closer to its limit than the motors (30 left)");
    assert.match(d.battery.cls, /\btop\b/);
    const coolEsc = d.escs.c;
    // the ESCs near their 85 °C limit: named, Hot, outlined, a hotter colour
    await setTemps(page, [30, 81.5, 50, 70]);
    d = await read(page);
    assert.match(d.hot, /^ESC 8[12] \/ 85 °C$/);
    assert.equal(d.state, "Hot");
    assert.match(d.escs.cls, /\btop hot\b/);
    assert.doesNotMatch(d.motors.cls, /\btop\b/);
    assert.notEqual(d.escs.c, coolEsc);
    assert.equal(d.vals.length, 5, "motors, ESCs, battery, heat sinks, air");
    // the prompt says the fans help (they are off, and this level runs on a charge: Auto)
    const act = await page.$eval("#hud .hud-act", (a) => (a.hidden ? "" : a.textContent));
    assert.match(act, /ESCs hot.*Fans help.*Auto/);
    // Critical under 3 °C
    await setTemps(page, [30, 83.2, 50, 70]);
    assert.equal((await read(page)).state, "Critical");
    // the simple view keeps the drone (not the rows)
    await page.keyboard.press("KeyI"); await page.evaluate(() => window.__aerotherm.advance(0.2));
    d = await read(page);
    assert.ok(d.shown && !d.rows, JSON.stringify(d));
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("hot motors: the prompt says the fans can't cool them", async () => {
    const page = await h.page({ width: 1280, height: 800 });
    await addPilot(page);
    await startMission(page, "street-race");
    await page.evaluate(() => window.__kb.fly(5, { corners: 8, seed: 7919 }));
    await setTemps(page, [40, 60, 77, 55]);
    const d = await read(page);
    assert.match(d.hot, /^Motor 7[78] \/ 80 °C$/);
    assert.match(d.motors.cls, /\btop\b/);
    const act = await page.$eval("#hud .hud-act", (a) => (a.hidden ? "" : a.textContent));
    assert.match(act, /Motors hot.*Fans can't cool motors/);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("fans: spinning when on, marked failed when they fail; the controls say what each setting does and costs", async () => {
    const page = await h.page({ width: 1440, height: 900 });
    await addPilot(page);
    await startMission(page, "fan-failure");
    await page.keyboard.press("Digit3");
    await page.evaluate(() => window.__kb.fly(3, { corners: 8, seed: 7919 }));
    let d = await read(page);
    assert.match(d.svg, /fans-on/);
    assert.equal(d.fans, "Fans 100 %");
    assert.equal(await page.$eval("#hud .fan-what", (e) => e.textContent), "Full speed all flight · 1.9 W");
    // the failure comes 10 s after take-off
    for (let i = 0; i < 40 && !(await page.evaluate(() => window.__aerotherm.game.session.player.fanHealthAt(window.__aerotherm.game.session.player.t) < 1)); i++) await page.evaluate(() => window.__kb.fly(0.5, { corners: 8, seed: 7919 }));
    await page.evaluate(() => window.__aerotherm.advance(0.2));
    d = await read(page);
    assert.match(d.svg, /fans-dead/);
    assert.equal(d.fans, "Fans failed");
    assert.match(await page.$eval("#hud .fan-what", (e) => e.textContent), /^Failed/);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  for (const [w, hgt] of [[1440, 900], [1280, 800]]) {
    test(`no overlap with the other panels at ${w}x${hgt}, in both views, with the prompt up`, async () => {
      const page = await h.page({ width: w, height: hgt });
      await addPilot(page);
      await startMission(page, "street-race");
      await page.evaluate(() => window.__kb.fly(6, { corners: 8, seed: 5 }));
      for (const view of ["engineer", "simple"]) {
        await setTemps(page, [40, 60, 77.5, 55]);
        const b = await hudBoxes(page);
        assert.ok(b.thermal, `${view}: the diagram is on screen`);
        const keys = Object.keys(b);
        for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
          const o = overlap(b[keys[i]], b[keys[j]]);
          assert.ok(o < 1, `${w}x${hgt} ${view}: ${keys[i]} overlaps ${keys[j]} by ${o.toFixed(0)} px²`);
        }
        if (view === "engineer") { await page.keyboard.press("KeyI"); await page.evaluate(() => window.__aerotherm.advance(0.2)); }
      }
      assert.deepEqual(page.errors, []);
      await page.close();
    });
  }
});
