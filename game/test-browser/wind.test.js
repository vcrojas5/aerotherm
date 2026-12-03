// The wind in Chrome (San Francisco's sea breeze, flight.js F8): the
// radar's wind indicator, and the action prompt's fan and wind coaching
// (src/ui/coach.js) appearing in the situations it is written for, as a
// player at the keyboard meets them. Calm levels show neither.
//
//   npm run build && npm run test:browser

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, addPilot, startMission, hudBoxes, SKIP } from "./harness.js";

const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const FLY = { corners: 8, seed: 7919 };

// What the HUD shows now: the action prompt and the wind indicator
const read = (page) => page.evaluate(() => {
  const vis = (e) => e && !e.hidden && getComputedStyle(e).display !== "none";
  const a = document.querySelector("#hud .hud-act"), w = document.querySelector("#hud .radar-wind");
  const s = window.__aerotherm.game.session, p = s.player;
  return {
    t: s.time, done: s.done, strategy: p.strategy,
    act: vis(a) ? { head: a.querySelector(".a b")?.textContent, text: a.innerText, level: [...a.classList].find((c) => ["warn", "danger", "tip"].includes(c)) } : null,
    wind: vis(w) ? { text: w.innerText, rot: w.querySelector("svg").style.transform } : null,
    windNow: p.windNow, yaw: p.flight.yaw,
  };
});

describe("Wind in Chrome", { skip: SKIP, timeout: 10 * 60 * 1000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  test("San Francisco: the wind indicator shows the live wind relative to the nose; no overlap at 1440x900 and 1280x800", async () => {
    for (const [w, hgt] of [[1440, 900], [1280, 800]]) {
      const page = await h.page({ width: w, height: hgt });
      await addPilot(page);
      await startMission(page, "cool-budget");
      await page.evaluate((o) => window.__kb.fly(12, o), FLY);
      const r = await read(page);
      assert.ok(r.wind, "wind indicator visible");
      assert.match(r.wind.text, /^\d+\s*m\/s\s*(tailwind|headwind|crosswind|gust)$/, r.wind.text);
      // the number is the wind at the drone; the arrow is its direction relative to the nose
      const sp = Math.hypot(r.windNow.x, r.windNow.z);
      assert.ok(Math.abs(Number(r.wind.text.match(/\d+/)[0]) - sp) <= 1, `${r.wind.text} vs ${sp.toFixed(2)}`);
      const fw = -Math.sin(r.yaw) * r.windNow.x - Math.cos(r.yaw) * r.windNow.z, rt = Math.cos(r.yaw) * r.windNow.x - Math.sin(r.yaw) * r.windNow.z;
      const deg = Number(r.wind.rot.match(/-?\d+/)[0]), want = (Math.atan2(rt, fw) * 180) / Math.PI;
      assert.ok(Math.abs(((deg - want + 540) % 360) - 180) <= 15, `arrow ${deg} deg vs ${want.toFixed(0)} deg`);
      // in both views, nothing overlaps (the indicator lives in the radar panel)
      for (const view of ["simple", "engineer"]) {
        if (view === "engineer") { await page.keyboard.press("KeyI"); await page.evaluate(() => window.__aerotherm.advance(0.3)); }
        const b = await hudBoxes(page);
        const ww = await page.evaluate(() => { const r2 = document.querySelector("#hud .radar-wind")?.getBoundingClientRect(); return r2 && { x: r2.left, y: r2.top, w: r2.width, h: r2.height }; });
        if (b.radar) assert.ok(ww && ww.x >= b.radar.x - 0.5 && ww.x + ww.w <= b.radar.x + b.radar.w + 0.5 && ww.y + ww.h <= b.radar.y + b.radar.h + 0.5, `wind chip inside the radar panel ${JSON.stringify(ww)} ${JSON.stringify(b.radar)}`);
        const keys = Object.keys(b);
        for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) assert.ok(overlap(b[keys[i]], b[keys[j]]) < 1, `${w}x${hgt} ${view}: ${keys[i]} overlaps ${keys[j]}`);
        for (const [k, q] of Object.entries(b)) assert.ok(q.x >= 0 && q.y >= 0 && q.x + q.w <= w + 1 && q.y + q.h <= hgt + 1, `${k} off screen`);
      }
      assert.deepEqual(page.errors, []);
      await page.close();
    }
  });

  test("San Francisco: the coaching comes in the right situations, and a player who follows it lands", async () => {
    const page = await h.page({ width: 1440, height: 900 });
    await addPilot(page);
    await startMission(page, "cool-budget");
    assert.equal((await read(page)).strategy, "Passive", "handed over with the fans off");
    const seen = [];
    let switched = false, maxed = false;
    for (let i = 0; i < 1000; i++) {
      await page.evaluate((o) => window.__kb.fly(0.5, o), FLY);
      const r = await read(page);
      if (r.act && seen.at(-1)?.head !== r.act.head) seen.push({ ...r.act, t: Math.round(r.t), strategy: r.strategy });
      // the player does what the prompt says: Auto when the ESCs heat up...
      if (!switched && /ESCs (heating|hot)/.test(r.act?.head ?? "")) { assert.match(r.act.text, /2\s*Auto/); await page.keyboard.press("Digit2"); switched = true; }
      // ...and, later, tries Max for a while, to be told to go back to Auto.
      // On the city route the ESCs stay within 8 °C of the limit all flight
      // (handed over at 78 °C), so the line that sends a Max player back is
      // "Charge low: Switch to Auto 2" (hud.js, at 35 % of the charge left:
      // t ≈ 121 s after Max at 100 s), not coach.js's "Auto saves charge",
      // which needs the ESCs 10 °C under the limit or a tailwind with 6 °C.
      // The player follows whichever comes.
      if (switched && !maxed && r.t > 100) { await page.keyboard.press("Digit3"); maxed = true; }
      if (maxed && /Auto saves charge|Switch to Auto/.test(r.act?.text ?? "") && r.strategy === "Continuous") await page.keyboard.press("Digit2");
      if (r.done) break;
    }
    const heads = seen.map((x) => x.head);
    const first = (re) => seen.find((x) => re.test(x.head));
    // the wind intro, as a tip, in the first half minute
    const intro = first(/^Wind$/);
    assert.ok(intro && intro.level === "tip" && /pushes you/.test(intro.text) && intro.t < 40, JSON.stringify(seen));
    // the fans: the ESC warning came while the fans were off, naming 2 Auto
    const esc = first(/ESCs (heating|hot)/);
    assert.ok(esc && esc.strategy === "Passive" && /2\s*Auto/.test(esc.text), JSON.stringify(seen));
    // the headwind leg (west along the Marina) brings its line
    const hw = first(/^Headwind$/);
    assert.ok(hw && /Keep full speed/.test(hw.text) && /m\/s wind/.test(hw.text), JSON.stringify(heads));
    // on Max: told to go back to Auto to save the charge (the charge running
    // low, or the ESCs cooled / a tailwind), in time to land (asserted below)
    assert.ok(seen.some((x) => /Auto saves charge|Switch to Auto/.test(x.text) && x.strategy === "Continuous"), JSON.stringify(seen));
    // never a claim that the wind cools the drone
    assert.ok(seen.every((x) => !/wind (cools|cooling)|breeze cools/i.test(x.text)));
    const res = await page.evaluate(() => window.__aerotherm.game.session.result?.status ?? window.__aerotherm.game.session.player.status);
    assert.equal(res, "delivered", JSON.stringify(seen));
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("a calm level shows no wind indicator and no wind lines", async () => {
    const page = await h.page({ width: 1280, height: 800 });
    await addPilot(page);
    await startMission(page, "first-delivery");
    assert.equal(await page.evaluate(() => window.__aerotherm.game.session.wind), null);
    for (let i = 0; i < 40; i++) {
      await page.evaluate((o) => window.__kb.fly(0.5, o), FLY);
      const r = await read(page);
      assert.equal(r.wind, null);
      assert.ok(!/^(Wind|Headwind|Tailwind)$/.test(r.act?.head ?? ""), r.act?.head);
    }
    assert.equal(await page.$("#hud .radar-wind"), null);
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});
