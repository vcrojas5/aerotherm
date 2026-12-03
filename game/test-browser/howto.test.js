// "How to play" card on the start line (ui/howtoCard.js): first flight of
// a level only, holds the clock, closes on Space, and is in the pause menu.

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, SKIP } from "./harness.js";

const RETURNING = { "aerotherm.v1": JSON.stringify({ hangar: { done: true }, tutorialDone: true }) };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

describe("How to play card", { skip: SKIP, timeout: 3 * 60 * 1000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  const begin = async (page, id) => {
    await page.evaluate((id) => { window.__aerotherm.progress.setUnlockAll(true); window.__aerotherm.toMenu(); window.__aerotherm.screens.roadmap(id); }, id);
    await page.click('#screen [data-a="begin"]');
    await page.click('#screen [data-act="go"]');
  };
  const state = (page) => page.evaluate(() => ({ st: window.__aerotherm.game.state, t: window.__aerotherm.game.session?.time ?? 0, card: !!document.querySelector(".howto"), cd: window.__aerotherm.game.countdown }));

  test("first flight of a level: the card holds the start, Space starts the lights; not shown again", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING, howto: true });
    await begin(page, "street-race");
    await page.waitForSelector(".howto .ht-card");
    const a = await state(page);
    assert.equal(a.st, "howto");
    const text = await page.$eval(".howto", (e) => e.innerText);
    assert.match(text, /How to play/i);
    assert.match(text, /Motors over 80/);
    assert.match(text, /fans can't cool the motors/);
    await sleep(800);
    const b = await state(page);
    assert.equal(b.t, a.t, "no physics while the card is up");
    // pressing keys that fly the drone does nothing while it is up
    await page.keyboard.press("KeyX");
    assert.equal(await page.evaluate(() => window.__aerotherm.scene.player.xray), false, "keys don't reach the game");
    await page.keyboard.press("Space");
    await sleep(200);
    const c = await state(page);
    assert.equal(c.card, false);
    assert.equal(c.st, "play");
    assert.ok(c.cd !== null && c.cd > 0, "the start lights begin");
    assert.equal(await page.evaluate(() => window.__aerotherm.progress.howtoSeen("street-race")), true);
    // the second time you fly it: straight to the lights
    await begin(page, "street-race");
    await sleep(300);
    const d = await state(page);
    assert.equal(d.card, false);
    assert.equal(d.st, "play");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("pause menu: How to play opens the card, Esc goes back to the pause menu", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING, howto: true });
    await page.evaluate(() => window.__aerotherm.progress.markHowtoSeen("street-race"));
    await begin(page, "street-race");
    await page.waitForFunction(() => window.__aerotherm.game.state === "play");
    await page.keyboard.press("KeyP");
    await page.waitForSelector('#screen [data-a="howto"]');
    await page.click('#screen [data-a="howto"]');
    await page.waitForSelector(".howto .ht-card");
    assert.match(await page.$eval(".howto", (e) => e.innerText), /Boost/);
    assert.equal(await page.evaluate(() => window.__aerotherm.game.state), "paused");
    await sleep(400);
    await page.keyboard.press("Escape");
    await page.waitForSelector('#screen [data-a="resume"]');
    assert.equal(await page.$(".howto"), null);
    assert.equal(await page.evaluate(() => window.__aerotherm.game.state), "paused", "still paused, menu back");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("First Delivery with the tutorial on: the tutorial does this job, no card", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: { "aerotherm.v1": JSON.stringify({ hangar: { done: true } }) }, howto: true });
    await begin(page, "first-delivery");
    await page.waitForFunction(() => window.__aerotherm.game.state === "play");
    assert.equal(await page.$(".howto"), null);
    await page.close();
  });
});
