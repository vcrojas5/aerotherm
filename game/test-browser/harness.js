// Browser test harness: serves dist/ on a local port, drives the
// installed Google Chrome with puppeteer-core (no browser download),
// and records every console error and uncaught page error.
//
//   npm run build && npm run test:browser
//
// Chrome is found at CHROME_PATH or the usual install locations; when
// none is found the browser tests are skipped with a message.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
// AEROTHERM_DIST: test another build folder (default dist/)
const DIST = process.env.AEROTHERM_DIST ?? join(ROOT, "dist");
const SUPPORT = join(ROOT, "test-browser", "support");

const CANDIDATES = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
].filter(Boolean);
export const CHROME = CANDIDATES.find((p) => existsSync(p)) ?? null;
export const SKIP = CHROME ? false : "Google Chrome not found (set CHROME_PATH)";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };

// Static server for dist/ plus the test support scripts under /support/
function serve() {
  const server = createServer(async (req, res) => {
    const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const base = url.startsWith("/support/") ? SUPPORT : DIST;
    const rel = normalize(url.replace(/^\/support\//, "/")).replace(/^(\.\.[/\\])+/, "");
    const file = join(base, rel === "/" ? "aerotherm-game.html" : rel);
    if (!file.startsWith(base)) { res.writeHead(403).end(); return; }
    try {
      const body = await readFile(file);
      res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

export async function launch({ headless = true } = {}) {
  if (!existsSync(join(DIST, "aerotherm-game.html"))) throw new Error("dist/aerotherm-game.html is missing: run `npm run build` first.");
  const server = await serve();
  const browser = await puppeteer.launch({ executablePath: CHROME, headless, args: ["--autoplay-policy=no-user-gesture-required"] });
  const url = `http://127.0.0.1:${server.address().port}/aerotherm-game.html`;
  return {
    url,
    browser,
    // intro: false (the default) turns off the level intro's camera
    // flyover (render/intro.js), so a test that starts a flight gets the
    // start lights straight away, as before the intro existed. The intro
    // has its own tests (intro.test.js), which pass intro: true.
    // cutscenes: false (the default) likewise skips the "Did you know?"
    // cards on Begin (ui/cutscene.js has its own tests), and howto: false
    // the "How to play" card on the start line (test-browser/howto.test.js),
    // and reveal: false the city reveal after a won flight (render/reveal.js;
    // test-browser/reveal.test.js), so the results follow 2.2 s after the finish.
    async page({ width = 1280, height = 800, dpr = 1, storage = null, intro = false, cutscenes = false, howto = false, reveal = false } = {}) {
      const page = await browser.newPage();
      await page.setViewport({ width, height, deviceScaleFactor: dpr });
      const errors = [];
      page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
      page.on("pageerror", (e) => errors.push(String(e?.message ?? e)));
      if (storage !== null) {
        await page.evaluateOnNewDocument((s) => { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, storage);
      }
      await page.goto(url, { waitUntil: "load" });
      await page.waitForFunction(() => window.__aerotherm?.game && document.querySelector("#screen section"), { timeout: 20000 });
      if (!intro) await page.evaluate(() => window.__aerotherm.setIntros(false));
      if (!cutscenes) await page.evaluate(() => window.__aerotherm.setCutscenes(false));
      if (!howto) await page.evaluate(() => window.__aerotherm.setHowtos(false));
      if (!reveal) await page.evaluate(() => window.__aerotherm.setReveals?.(false));
      page.errors = errors;
      return page;
    },
    async close() {
      // don't let a slow browser shutdown or keep-alive sockets hold the run open
      await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 10000))]);
      browser.process()?.kill("SIGKILL");
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
    },
  };
}

// Load the keyboard pilot into the page (window.__kb)
export async function addPilot(page) {
  await page.addScriptTag({ url: "/support/kbpilot.browser.js" });
  await page.waitForFunction(() => !!window.__kb);
}

// Open a mission's briefing through the real menus and press Start.
export async function startMission(page, id, { setup } = {}) {
  // through the real screens: delivery map -> pin -> Begin -> Start flight
  // missions unlock in map order; tests open any of them (the Settings switch)
  await page.evaluate((id) => { window.__aerotherm.progress.setUnlockAll(true); window.__aerotherm.toMenu(); window.__aerotherm.screens.roadmap(id); }, id);
  await page.click('#screen [data-a="begin"]');
  if (setup) await page.evaluate(setup);
  await page.click('#screen [data-act="go"]');
  // with the intro on (page({ intro: true })), the flight starts in "intro"
  await page.waitForFunction(() => ["play", "intro"].includes(window.__aerotherm.game.state));
}

// Rectangles of the visible HUD panels, for overlap checks
export function hudBoxes(page) {
  return page.evaluate(() => {
    const vis = (e) => { if (!e || e.hidden) return false; const cs = getComputedStyle(e); if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity === 0) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    // class names from src/ui/hud.js
    const sel = { clock: ".hud-top-left", objective: ".hud-objective", thermal: ".thermal", strip: ".strip", chart: ".panel.chart", radar: ".panel.radar", side: ".panel.side", quiz: ".panel.quiz", toasts: ".toasts", status: ".statusbar", alert: ".hud-alert", act: ".hud-act", racepos: ".race-pos" };
    const out = {};
    for (const [k, s] of Object.entries(sel)) {
      const e = [...document.querySelectorAll(`#hud ${s}`)].find(vis);
      if (e) { const r = e.getBoundingClientRect(); out[k] = { x: r.left, y: r.top, w: r.width, h: r.height }; }
    }
    return out;
  });
}
