// When a quiz gate's question card appears (src/ui/quizCue.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { QUIZ_CUE as C, quizLead, quizShowDistance, quizCardOn } from "../src/ui/quizCue.js";
import { buildQuestions } from "../src/sim/quiz.js";
import { FLIGHT } from "../src/physics/flight.js";

test("quiz cue: every question gets reading time plus time to choose, within the limits", () => {
  for (const [id, q] of Object.entries(buildQuestions())) {
    const chars = q.prompt.length + q.options.join("").length;
    const lead = quizLead(q);
    assert.ok(lead >= C.minLead && lead <= C.maxLead, `${id}: ${lead}`);
    // a question that is quick to read is not held to the cap
    if (chars / C.cps + C.choose < C.maxLead) assert.ok(Math.abs(lead - Math.max(C.minLead, chars / C.cps + C.choose)) < 1e-9, id);
  }
  // longer questions get more warning
  assert.ok(quizLead({ prompt: "x".repeat(150), options: ["a", "b", "c"] }) > quizLead({ prompt: "x".repeat(40), options: ["a", "b", "c"] }));
});

test("quiz cue: distance grows with closing speed, clamped to [minDist, maxDist]", () => {
  assert.equal(quizShowDistance(8, 0), C.minDist);           // hovering: shown close in
  assert.equal(quizShowDistance(8, -10), C.minDist);         // flying away counts as hovering
  assert.equal(quizShowDistance(8, 10), 80);                 // 8 s at 10 m/s
  assert.equal(quizShowDistance(10, FLIGHT.maxHorizontalSpeed), C.maxDist); // never the whole leg
  // at full speed and the cap, there is still at least the minimum lead to read
  assert.ok(C.maxDist / FLIGHT.maxHorizontalSpeed >= C.minLead, "maxDist leaves >= minLead seconds at top speed");
});

test("quiz cue: hidden far away, shown near, and no flicker once shown", () => {
  const lead = 8;
  assert.equal(quizCardOn({ dist: 200, closing: 16, lead, shown: false }), false);
  assert.equal(quizCardOn({ dist: 140, closing: 16, lead, shown: false }), false);
  assert.equal(quizCardOn({ dist: 125, closing: 16, lead, shown: false }), true);
  assert.equal(quizCardOn({ dist: 90, closing: 5, lead, shown: false }), false);  // slow: 60 m
  assert.equal(quizCardOn({ dist: 55, closing: 0, lead, shown: false }), true);
  // once up, slowing down or backing off a little keeps it up
  assert.equal(quizCardOn({ dist: 150, closing: -3, lead, shown: true }), true);
  assert.equal(quizCardOn({ dist: C.hideDist + 1, closing: -3, lead, shown: true }), false);
});
