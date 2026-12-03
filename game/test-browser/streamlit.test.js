// The game embedded in Victoria's Streamlit site (page 05). Needs the
// site running; skipped unless STREAMLIT_URL is set, e.g.
//
//   (in aerotherm/) streamlit run aerotherm.py
//   STREAMLIT_URL=http://localhost:8501 npm run test:browser

import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";
import { CHROME, SKIP } from "./harness.js";

const URL_ = process.env.STREAMLIT_URL;

test("page 05 embeds the game: downloads and full screen allowed, saves work, keys fly the drone", { skip: SKIP || (!URL_ && "set STREAMLIT_URL to run"), timeout: 180000 }, async () => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: true });
  try {
    const p = await b.newPage();
    await p.setViewport({ width: 1440, height: 1000 });
    const errs = []; p.on("pageerror", (e) => errs.push(e.message));
    await p.goto(URL_, { waitUntil: "networkidle2", timeout: 60000 });
    await p.waitForFunction(() => [...document.querySelectorAll("label")].some((e) => e.textContent.includes("05 / FLIGHT GAME")), { timeout: 60000 });
    await p.evaluate(() => [...document.querySelectorAll("label")].find((e) => e.textContent.includes("05 / FLIGHT GAME")).click());
    await p.waitForSelector("iframe", { timeout: 60000 });
    let frame = null;
    for (let i = 0; i < 60 && !frame; i++) {
      for (const f of p.frames()) { try { if (await f.evaluate(() => !!window.__aerotherm?.game)) frame = f; } catch { /* not ready */ } }
      if (!frame) await new Promise((r) => setTimeout(r, 500));
    }
    assert.ok(frame, "game frame found");
    const attrs = await p.evaluate(() => { const f = document.querySelector("iframe"); return { sandbox: f.getAttribute("sandbox") ?? "", allow: f.getAttribute("allow") ?? "", h: f.getBoundingClientRect().height }; });
    assert.match(attrs.sandbox, /allow-downloads/);
    assert.match(attrs.sandbox, /allow-same-origin/);
    assert.match(attrs.allow, /fullscreen/);
    assert.ok(attrs.h >= 700);
    await p.evaluate(() => document.querySelector("iframe").scrollIntoView({ block: "center" }));
    const box = await (await p.$("iframe")).boundingBox();
    await p.mouse.click(box.x + box.width * 0.75, box.y + box.height * 0.5);
    // this test is about the embed and the class board: skip the cards, the
    // flyover and the How to play card (each has its own tests)
    await frame.evaluate(() => { const a = window.__aerotherm; a.setIntros(false); a.setCutscenes(false); a.setHowtos(false); });
    await frame.evaluate(() => { window.__aerotherm.screens.roadmap("first-delivery"); document.querySelector('#screen [data-a="begin"]').click(); });
    await frame.evaluate(() => { const t = document.querySelector('#screen input[data-k="tutorial"]'); if (t?.checked) t.click(); document.querySelector('#screen [data-act="go"]').click(); });
    await p.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.4);
    // every level starts with the start lights: fly after GO
    await frame.waitForFunction(() => { const g = window.__aerotherm.game; return g.state === "play" && (g.countdown === null || g.countdown <= 0); }, { timeout: 20000 });
    await p.keyboard.down("Space"); await new Promise((r) => setTimeout(r, 2500)); await p.keyboard.up("Space");
    const inside = await frame.evaluate(() => ({ alt: window.__aerotherm.game.session.player.flight.pos.y, fs: document.fullscreenEnabled, ls: (() => { try { localStorage.setItem("aerotherm-probe", "1"); localStorage.removeItem("aerotherm-probe"); return true; } catch { return false; } })() }));
    assert.ok(inside.alt > 3, `climbed to ${inside.alt} m with the real Space key`);
    assert.equal(inside.fs, true);
    assert.equal(inside.ls, true);
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});

// The class leaderboard (src/net/classboard.js + aerotherm.py). Two
// players in separate browser profiles save scores; each sees the
// other's, and the site's JSON file holds both. Writes scores, so it
// only runs when AEROTHERM_SCORES_FILE names the file the test site
// was started with:
//
//   AEROTHERM_SCORES_FILE=/tmp/s.json streamlit run aerotherm.py --server.port 8517
//   STREAMLIT_URL=http://localhost:8517 AEROTHERM_SCORES_FILE=/tmp/s.json npm run test:browser
const SCORES = process.env.AEROTHERM_SCORES_FILE;

async function openGame(ctx) {
  const p = await ctx.newPage();
  await p.setViewport({ width: 1440, height: 1000 });
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(`${URL_.replace(/\/$/, "")}/?page=game`, { waitUntil: "networkidle2", timeout: 60000 });
  let frame = null;
  for (let i = 0; i < 90 && !frame; i++) {
    for (const f of p.frames()) { try { if (await f.evaluate(() => !!window.__aerothermClassboard?.boards() && !!window.__aerotherm?.game)) frame = f; } catch { /* not ready */ } }
    if (!frame) await new Promise((r) => setTimeout(r, 500));
  }
  assert.ok(frame, "game frame with the class board found");
  return { p, frame, errs };
}

const until = async (what, fn, ms = 30000) => {
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - t0 > ms) assert.fail(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 250));
  }
};

const fileBoard = (id) => { try { return JSON.parse(readFileSync(SCORES, "utf8")).boards[id] ?? []; } catch { return []; } };

test("class leaderboard: two players see each other's saved scores, and the site keeps both", { skip: SKIP || (!URL_ && "set STREAMLIT_URL to run") || (!SCORES && "set AEROTHERM_SCORES_FILE to the test site's score file to run"), timeout: 240000 }, async () => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: true });
  try {
    const id = "first-delivery";
    const run = Date.now().toString(36).slice(-6);
    // above anything already in the file, so both rows make the top 8
    const top = Math.max(0, ...fileBoard(id).map((e) => e.total));
    const date = new Date().toISOString().slice(0, 10);
    const entryA = { name: `Ana ${run}`, total: Math.min(99990, top + 1), time: 151.25, stars: 2, strategy: "Optimized", grade: 77, date };
    const entryB = { name: `Ben ${run}`, total: Math.min(99995, top + 2), time: 140.5, stars: 3, strategy: "Passive", grade: 81, date };

    const A = await openGame(await b.createBrowserContext());
    const B = await openGame(await b.createBrowserContext());
    for (const X of [A, B]) await X.frame.evaluate((m) => { window.__mark = m; }, run);
    await A.frame.evaluate(() => { window.__changes = []; window.__aerothermClassboard.onChange((bs) => window.__changes.push(Object.keys(bs ?? {}).length)); });

    // A saves; the site answers "ok" and the file has the row
    const nA = await A.frame.evaluate((e) => window.__aerothermClassboard.submit("first-delivery", e), entryA);
    assert.match(nA, /^[A-Za-z0-9-]{8,64}$/);
    assert.equal(await until("A's score accepted", () => A.frame.evaluate((n) => window.__aerothermClassboard.statusOf(n) === "ok" && "ok", nA)), "ok");
    assert.ok(fileBoard(id).some((e) => e.name === entryA.name && e.total === entryA.total));

    // B saves, and B's board then has A's score too
    const nB = await B.frame.evaluate((e) => window.__aerothermClassboard.submit("first-delivery", e), entryB);
    await until("B's score accepted", () => B.frame.evaluate((n) => window.__aerothermClassboard.statusOf(n) === "ok", nB));
    const seenByB = await until("B sees A", () => B.frame.evaluate((names) => { const l = window.__aerothermClassboard.boardFor("first-delivery"); return names.every((n) => l.some((e) => e.name === n)) && l; }, [entryA.name, entryB.name]));
    assert.deepEqual(seenByB.slice(0, 2).map((e) => e.name), [entryB.name, entryA.name], "best first");
    assert.deepEqual(seenByB[1], entryA, "A's row comes back as sent");

    // A picks up B's score without doing anything (the page refreshes the boards every 15 s)
    await until("A sees B", () => A.frame.evaluate((n) => window.__aerothermClassboard.boardFor("first-delivery").some((e) => e.name === n), entryB.name), 45000);
    assert.ok((await A.frame.evaluate(() => window.__changes.length)) >= 2, "onChange fired for the new boards");

    // the site's own table under the game lists both (st.dataframe draws
    // on a canvas; its accessible grid cells carry the text)
    for (const X of [A, B]) {
      await until("table lists both", () => X.p.evaluate((names) => {
        const cells = [...document.querySelectorAll('[data-testid="stDataFrame"] [role="gridcell"]')].map((c) => c.textContent);
        return names.every((n) => cells.includes(n));
      }, [entryA.name, entryB.name]), 30000);
    }

    // a bad score is refused and never stored
    const bad = await A.frame.evaluate(() => [
      window.__aerothermClassboard.submit("no-such-mission", { name: "x", total: 5, time: 10 }),
      window.__aerothermClassboard.submit("first-delivery", { name: "Cheat", total: 1e9, time: 10 }),
    ]);
    for (const n of bad) await until("bad score refused", () => A.frame.evaluate((x) => window.__aerothermClassboard.statusOf(x) === "rejected", n));
    assert.ok(!fileBoard(id).some((e) => e.name === "Cheat"));

    // the file holds both scores, and neither game was reloaded by the reruns
    const rows = fileBoard(id);
    assert.ok(rows.some((e) => e.name === entryA.name) && rows.some((e) => e.name === entryB.name));
    for (const X of [A, B]) assert.equal(await X.frame.evaluate(() => window.__mark), run);
    assert.deepEqual([...A.errs, ...B.errs], []);
  } finally { await b.close(); }
});
