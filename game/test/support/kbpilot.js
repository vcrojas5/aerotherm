// Keyboard-only test pilot for the playability tests. The pilot itself
// lives in src/sim/autopilot.js (the level setup's test flight flies the
// same one); see there for how it plays.
export { kbRun, autoFly } from "../../src/sim/autopilot.js";
export const fmt = (r) => `${r.status}${r.failure ? "@" + r.failure.t.toFixed(0) : ""} t${r.time.toFixed(0)} motor ${r.peakMargins.find((m) => m.label === "Motor").peak.toFixed(1)} place ${r.place} stars ${r.stars.map((x) => +x.earned).join("")} bumps ${r.bumps} ${r.racers.length > 1 ? r.racers.map((x) => `${x.name}:${x.time?.toFixed(0) ?? x.status}`).join(" ") : ""}`;

