// Real frame-rate measurement in a visible Chrome window.
//
//   npm run build && npm run perf
//
// For each level, the built-in computer pilot
// flies the mission in real time (requestAnimationFrame, nothing
// stepped by hand) and the page records every frame interval for
// `SECONDS`. Prints mean FPS, the 95th-percentile frame time and the
// share of frames slower than 1/30 s. A visible window is used because
// background or headless tabs throttle or skip frames.

import { launch, startMission, SKIP } from "./harness.js";

const SECONDS = Number(process.env.PERF_SECONDS ?? 10);
// a Retina-class screen by default (device pixel ratio 2): High then renders at 1.5x
const SIZE = { width: Number(process.env.PERF_W ?? 1440), height: Number(process.env.PERF_H ?? 900), dpr: Number(process.env.PERF_DPR ?? 2) };
const RUNS = [["first-delivery", "Downtown"], ["cool-budget", "Mesa Heights"], ["dinner-rush", "Harbor at Night"], ["street-race", "Downtown, night"], ["canyon-run", "Midtown"], ["pyramid-run", "Pyramid Valley"], ["fan-failure", "Mesa, late sun"]];

if (SKIP) { console.log(`perf skipped: ${SKIP}`); process.exit(0); }
const h = await launch({ headless: false });
const page = await h.page(SIZE);
const rows = [];
// one rendering setup for every computer (no graphics setting any more)
for (const quality of ["high"]) {
  for (const [id, map] of RUNS) {
    await startMission(page, id);
    const r = await page.evaluate(async (seconds) => {
      const A = window.__aerotherm;
      A.realtime();
      A.autopilot(true);
      await new Promise((res) => setTimeout(res, 4500)); // countdown and take-off
      const dts = [];
      await new Promise((res) => {
        let last = performance.now(); const end = last + seconds * 1000;
        const f = (now) => { dts.push(now - last); last = now; if (now < end) requestAnimationFrame(f); else res(); };
        requestAnimationFrame(f);
      });
      A.autopilot(false);
      const s = [...dts].sort((a, b) => a - b);
      const mean = dts.reduce((a, b) => a + b, 0) / dts.length;
      return { frames: dts.length, fps: 1000 / mean, p95: s[Math.floor(s.length * 0.95)], slow: dts.filter((d) => d > 1000 / 30).length / dts.length, pr: A.scene.renderer.getPixelRatio(), calls: A.scene.renderer.info.render.calls, tris: A.scene.renderer.info.render.triangles };
    }, SECONDS);
    rows.push({ quality, map, ...r });
    console.log(`${quality.padEnd(4)}  ${map.padEnd(16)} ${r.fps.toFixed(1).padStart(5)} fps   p95 ${r.p95.toFixed(1).padStart(5)} ms   slow ${(r.slow * 100).toFixed(1).padStart(4)} %   render scale ${r.pr}x   ${r.calls} draw calls, ${(r.tris / 1000).toFixed(0)}k triangles`);
  }
}
const errors = page.errors;
await h.close();
if (errors.length) { console.error("console errors:", errors); process.exit(1); }
