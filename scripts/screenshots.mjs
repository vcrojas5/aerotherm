// Re-captures the README screenshots in docs/images/.
//
//   node scripts/screenshots.mjs            # uses game/dist as built
//   node scripts/screenshots.mjs --build    # runs `npm run build` in game/ first
//
// Needs: `npm install` in game/ (puppeteer-core), Google Chrome (or
// CHROME_PATH), and Python with requirements.txt for the website shots.
// The website is started on a free port with `$PYTHON -m streamlit`
// (PYTHON defaults to python3), or set SITE_URL to use one already running.
// LEVEL=<mission id> picks the level for the flight and X-ray shots
// (default: the first pin on the delivery map); LEVEL_S=<seconds> is how
// far into the flight the autopilot gets before the shot (default 9);
// MENU_SCENE=<n> picks the start screen's backdrop (default 0, the first).

import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(ROOT, "docs", "images");
const GAME = join(ROOT, "game");
mkdirSync(OUT, { recursive: true });

if (process.argv.includes("--build")) execFileSync("npm", ["run", "build"], { cwd: GAME, stdio: "inherit" });

// the game's browser-test harness: serves game/dist and starts Chrome
const { launch, startMission, SKIP } = await import("../game/test-browser/harness.js");
if (SKIP) throw new Error(SKIP);

const VIEW = { width: 1440, height: 900 };
const RETURNING = { "aerotherm.v1": JSON.stringify({ hangar: { done: true }, tutorialDone: true }) };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function shot(page, name, opts = {}) {
  const path = join(OUT, `${name}.jpg`);
  await page.screenshot({ path, type: "jpeg", quality: 80, ...opts });
  console.log(`${path}  ${Math.round(statSync(path).size / 1024)} KB`);
}

// ------------------------------------------------------------ the game
async function gameShots(h) {
  {
    const page = await h.page({ ...VIEW, storage: RETURNING });

    // the start screen (the hero image); the menu backdrop changes city
    // each time the game returns to it, MENU_SCENE=<n> skips n of them
    await page.evaluate((n) => { for (let i = 0; i < n; i++) window.__aerotherm.toMenu(); }, Number(process.env.MENU_SCENE ?? 0));
    await sleep(2000);
    await shot(page, "game-hero");

    const level = process.env.LEVEL ?? await page.evaluate(() => {
      window.__aerotherm.progress.setUnlockAll(true);
      window.__aerotherm.screens.roadmap();
      return document.querySelector("#screen .rm-pin")?.dataset.id;
    });
    if (!level) throw new Error("no level pins on the delivery map");

    // the delivery (world) map
    await page.evaluate(() => window.__aerotherm.screens.roadmap());
    await sleep(800);
    await shot(page, "game-map");

    // a level in flight, flown by the game's autopilot
    await startMission(page, level);
    await page.evaluate((t) => { const A = window.__aerotherm; A.hud.setEngineer(false); A.autopilot(true); A.advance(t); }, Number(process.env.LEVEL_S ?? 9));
    await shot(page, "game-level");

    // X-ray view of the same flight, with the Engineer view
    await page.evaluate(() => window.__aerotherm.hud.setEngineer(true));
    await page.keyboard.press("KeyX");
    await page.evaluate(() => window.__aerotherm.advance(1.5));
    await sleep(1000);   // the part labels fade in with a CSS transition
    await shot(page, "game-xray");

    // Test Lab: the website's flight test, run in the game
    await page.evaluate(() => { const A = window.__aerotherm; A.autopilot(false); A.toMenu(); A.screens.roadmap(); });
    await page.click('#screen .sec-tabs [data-a="lab"]');
    await page.waitForSelector("#screen .ls-results canvas");
    await sleep(800);
    await shot(page, "game-testlab");

    if (page.errors.length) console.warn("game page errors:", page.errors);
    await page.close();
  }
}

// ------------------------------------------------------------ the website
const freePort = () => new Promise((resolve) => {
  const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

async function startSite() {
  if (process.env.SITE_URL) return { url: process.env.SITE_URL, stop() {} };
  const port = await freePort();
  const python = process.env.PYTHON ?? "python3";
  const proc = spawn(python, ["-m", "streamlit", "run", "aerotherm.py", "--server.headless", "true", "--server.port", String(port), "--client.toolbarMode", "viewer"], {
    cwd: ROOT, stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, AEROTHERM_SCORES_FILE: join(tmpdir(), "aerotherm-screenshot-scores.json") },
  });
  let log = "";
  proc.stderr.on("data", (d) => { log = (log + d).slice(-4000); });
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(`${url}/_stcore/health`)).ok) return { url, stop: () => proc.kill() }; } catch { /* starting */ }
    if (proc.exitCode !== null) break;
    await sleep(500);
  }
  proc.kill();
  throw new Error(`the website did not start (${python} -m streamlit run aerotherm.py); set PYTHON or SITE_URL\n${log}`);
}

async function websiteShots(h) {
  const site = await startSite();
  try {
    const page = await h.browser.newPage();
    await page.setViewport(VIEW);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(site.url, { waitUntil: "networkidle2", timeout: 60000 });
    // page 01: the flight test. Move the mission timeline to the end
    // (the first slider in the main area)
    // so the gauges and Fig. 01 show the whole flight.
    await page.setViewport({ ...VIEW, height: 2400 });
    await page.waitForSelector(".js-plotly-plot", { timeout: 60000 });
    // (newer Streamlit: a hidden range input; older: a role=slider thumb)
    await page.focus('[data-testid="stMain"] [data-testid="stSlider"] :is(input[type="range"], [role="slider"])');
    await page.keyboard.press("End");
    await sleep(1000);
    await page.waitForFunction(() => !document.querySelector('[data-testid="stStatusWidget"]'), { timeout: 60000 });
    await sleep(2500);
    const clip = await page.evaluate(() => {
      const heading = [...document.querySelectorAll('[data-testid="stMain"] *')].find((e) => e.children.length === 0 && /LIVE THERMAL INSTRUMENTATION/i.test(e.textContent));
      // Fig. 01, the first full-width chart (the gauges are small charts)
      const chart = [...document.querySelectorAll('[data-testid="stMain"] .js-plotly-plot')].find((c) => c.getBoundingClientRect().width > 800);
      const top = heading.getBoundingClientRect().top - 24, bottom = chart.getBoundingClientRect().bottom + 24;
      const main = document.querySelector('[data-testid="stMainBlockContainer"]').getBoundingClientRect();
      return { x: main.left, y: Math.max(0, top), width: main.width, height: bottom - top };
    });
    await shot(page, "website-flight-test", { clip });
    await page.setViewport(VIEW);

    if (errors.length) console.warn("website page errors:", errors);
    await page.close();
  } finally {
    site.stop();
  }
}

const h = await launch();
try {
  await gameShots(h);
  await websiteShots(h);
} finally {
  await h.close();
}
