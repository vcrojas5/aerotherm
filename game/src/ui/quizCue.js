// ============================================================
// When a quiz gate's question card appears. Games show a contextual
// prompt only inside an activation range (Roblox's ProximityPrompt
// MaxActivationDistance, Unreal's interaction prompts) and keep the
// centre of the screen for the action, so the card waits until the
// gate is near instead of covering the street (and its landmarks)
// for the whole leg.
//
// "Near" is measured in time as well as distance: the card must be up
// long enough to read the question and its three answers and then
// slide over to a ring. Reading time follows the subtitle standard for
// adults (Netflix and BBC: 15–20 characters per second; 20 is used,
// the fast end, since the options are short and parallel), plus a
// fixed time to choose and line up with a ring 16 m to the side.
//
// Pure functions: unit-tested in test/quizcue.test.js.
// ============================================================

export const QUIZ_CUE = {
  cps: 20,          // characters per second read (subtitle standard, fast end)
  choose: 2.5,      // s  to decide and slide over to a ring
  minLead: 6,       // s  never less warning than this
  maxLead: 10,      // s  never more (a long question at full speed would fill the leg)
  minDist: 60,      // m  always shown this close (a slow or hovering drone)
  maxDist: 130,     // m  never shown farther (the street ahead stays clear)
  hideDist: 185,    // m  once shown, it goes again only beyond this (no flicker)
};

// Seconds of warning a question needs: reading time plus choosing time.
export function quizLead(q, C = QUIZ_CUE) {
  const chars = (q.prompt?.length ?? 0) + (q.options ?? []).reduce((a, o) => a + String(o).length, 0);
  return Math.min(C.maxLead, Math.max(C.minLead, chars / C.cps + C.choose));
}

// Distance (m) at which the card appears for a drone closing on the gate
// at `closing` m/s (the velocity component toward it; <= 0 counts as 0).
export function quizShowDistance(lead, closing, C = QUIZ_CUE) {
  return Math.min(C.maxDist, Math.max(C.minDist, Math.max(0, closing) * lead));
}

// Should the card show? `shown` is whether it showed last frame for
// this gate (hysteresis: once up, it stays until hideDist).
export function quizCardOn({ dist, closing, lead, shown }, C = QUIZ_CUE) {
  if (shown) return dist <= C.hideDist;
  return dist <= quizShowDistance(lead, closing, C);
}
