// ============================================================
// Badges (achievements) and the paint skins they unlock.
// Each badge says what it takes and what it teaches. Skins change
// paint only: the simulated drone is identical under every skin.
// ============================================================

import { MISSIONS } from "./missions.js";
import { ALL_QUIZ_IDS } from "./quiz.js";
import { LESSONS } from "./lessons.js";
import { FT05 } from "./flightTest.js";

// A level's name as the map shows it (levels can be renamed)
const titleOf = (id) => MISSIONS.find((m) => m.id === id)?.title ?? id;
// The quiz questions some level asks: Thermo Scholar asks for these.
// (quiz.js keeps a question bank; a question no level flies can't be
// answered in a flight, so it can't be required.)
export const LEVEL_QUIZ_IDS = ALL_QUIZ_IDS.filter((id) => MISSIONS.some((m) => m.quiz.includes(id)));

export const BADGES = [
  { id: "liftoff", name: "Lift-off", icon: "wing", how: "Fly for 5 seconds.", teaches: "Hover thrust equals weight: every flight starts by lifting the full mass." },
  { id: "signed-for", name: "Signed For", icon: "box", how: `Complete ${titleOf("first-delivery")}.`, teaches: "A whole flight from take-off to landing, with every part under its limit." },
  { id: "clean-line", name: "Clean Line", icon: "line", how: "Finish a mission without touching a building.", teaches: "Bumps cost time, and time aloft is heat." },
  { id: "gate-ace", name: "Gate Ace", icon: "check", how: "Answer every quiz gate in a mission correctly.", teaches: "The quiz numbers come from the same model that heats your drone." },
  { id: "thermo-scholar", name: "Thermo Scholar", icon: "book", how: `Answer all ${LEVEL_QUIZ_IDS.length} quiz questions correctly at least once.`, teaches: "Heat sources, fan laws, the First Law, steady flow, Bernoulli and hot air." },
  { id: "street-king", name: "Street King", icon: "flame", how: `Win the ${titleOf("street-race")}.`, teaches: "Drag power grows with the cube of speed: boost where it pays, and the motors survive." },
  { id: "five-star", name: "Five-Star Courier", icon: "bag", how: `Deliver every ${titleOf("dinner-rush")} order on time.`, teaches: "Each pickup is a step change in mass, and the hover throttle follows it." },
  { id: "limp-home", name: "Limp Home", icon: "fanoff", how: `Complete ${titleOf("fan-failure")}.`, teaches: "Without fans an ESC only sheds heat by natural convection, so flying efficiently buys time." },
  { id: "cool-head", name: "Cool Head", icon: "snow", how: "Complete a mission with every part at least 20 °C below its limit.", teaches: "Thermal margin is the difference between a part's limit and its peak temperature." },
  { id: "full-marks", name: "Full Marks", icon: "gauge", how: "Earn an engineering score of 100.", teaches: "The website's score: 50 points thermal margin, 30 battery reserve, 20 cooling energy." },
  { id: "fan-free", name: "Fan-Free", icon: "fan", how: "Complete a mission without using any fan energy.", teaches: "Fans only cool the ESC heat sinks, and an ESC takes minutes to heat up." },
  { id: "every-gram", name: "Every Gram Counts", icon: "sliders", how: `Deliver any level with four heat sinks of ${FT05.massTargetG} g or less (set them up before take-off).`, teaches: "Victoria's FT-05: a lighter sink means less weight to lift, if the ESCs still stay under their limit." },
  { id: "translational", name: "Translational Lift", icon: "arrow", how: "Fly at 10 m/s or faster for 30 seconds in one flight.", teaches: "Forward flight needs less power than hovering: the rotors meet fresh air." },
  { id: "hard-way", name: "Learned the Hard Way", icon: "warn", how: "Push a part past its temperature limit.", teaches: "Limits are real: the mission ends the moment one is crossed." },
  { id: "experimenter", name: "Experimenter", icon: "flask", how: "Change conditions three times in one Test Lab flight.", teaches: "Change one thing at a time and watch which temperature responds." },
  { id: "lab-scientist", name: "Lab Scientist", icon: "chart", how: "Finish three Test Lab flights.", teaches: "Comparing runs shows how each input moves the result." },
  { id: "engineer", name: "Engineer", icon: "wrench", how: "Assemble the drone in the Hangar.", teaches: "Where each part sits decides how it is cooled." },
  { id: "perfect-fit", name: "Perfect Fit", icon: "puzzle", how: "Assemble the drone without a single wrong placement.", teaches: "Props alternate spin direction; the fan blows through the heat-sink fins." },
  { id: "bernoulli", name: "Bernoulli Buff", icon: "wave", how: "Finish the Bernoulli lesson.", teaches: "A rotor lowers the pressure above it and raises it below." },
  { id: "graduate", name: "Graduate", icon: "cap", how: "Finish every Flight School lesson.", teaches: "The whole energy path from battery to air." },
  { id: "star-collector", name: "Star Collector", icon: "star", how: "Earn 10 mission stars.", teaches: "Stars reward margin, efficiency and knowledge, not only speed." },
  { id: "mission-master", name: "Mission Master", icon: "crown", how: `Earn all ${MISSIONS.length * 3} mission stars.`, teaches: "Every map, every condition, every limit respected." },
];

export const badgeById = (id) => BADGES.find((b) => b.id === id);

// Badges earned by one finished flight. `progress` is read after the
// flight was recorded (stars, quiz record and test runs included).
export function badgesForFlight({ mission, result, progress }) {
  const r = result;
  const got = [];
  const done = r.delivered;
  if ((r.stats?.airTime ?? 0) >= 5) got.push("liftoff");
  if (done && mission.id === "first-delivery") got.push("signed-for");
  if (done && !mission.free && r.bumps === 0) got.push("clean-line");
  if (done && r.quizTotal >= 3 && r.quizCorrect === r.quizTotal) got.push("gate-ace");
  if (done && mission.id === "street-race" && r.place === 1) got.push("street-king");
  if (done && mission.id === "dinner-rush" && r.orders.length > 0 && r.orders.every((o) => o.onTime)) got.push("five-star");
  if (done && mission.id === "fan-failure") got.push("limp-home");
  if (done && r.minMargin >= 20) got.push("cool-head");
  if (r.grade?.score === 100) got.push("full-marks");
  // (a drone with no fans, the water level's sealed refit, saved nothing by not running them)
  if (done && !mission.free && r.coolingWh === 0 && r.fansFitted !== false) got.push("fan-free");
  // FT-05: the four sinks actually flown, at or under the website's target
  if (done && !mission.free && r.sinkMassG <= FT05.massTargetG + 1e-9) got.push("every-gram");
  if ((r.stats?.fastTime ?? 0) >= 30) got.push("translational");
  if (r.failure?.kind === "thermal") got.push("hard-way");
  if (mission.free && r.labChanges >= 3) got.push("experimenter");
  got.push(...badgesFromProgress(progress));
  return [...new Set(got)];
}

// Badges that depend only on saved progress (lessons, hangar, totals).
export function badgesFromProgress(progress) {
  const got = [];
  const quiz = new Set(progress.quizCorrectIds());
  if (LEVEL_QUIZ_IDS.every((id) => quiz.has(id))) got.push("thermo-scholar");
  if (progress.testRunCount() >= 3) got.push("lab-scientist");
  const h = progress.hangar();
  if (h.done) got.push("engineer");
  if (h.perfect) got.push("perfect-fit");
  const lessons = progress.lessonsDone();
  if (lessons.bernoulli) got.push("bernoulli");
  if (LESSONS.every((l) => lessons[l.id])) got.push("graduate");
  const stars = progress.totalStars();
  if (stars >= 10) got.push("star-collector");
  if (stars >= MISSIONS.length * 3) got.push("mission-master");
  return got;
}

// Paint only. `need` = number of badges to unlock.
export const SKINS = [
  { id: "courier", name: "Courier red", color: 0xc34b30, accent: 0xf2efe8, need: 0 },
  { id: "graphite", name: "Graphite", color: 0x3a3f47, accent: 0x5fd3f3, need: 2 },
  { id: "arctic", name: "Arctic white", color: 0xe9eef2, accent: 0x2a6fdb, need: 4 },
  { id: "harbor", name: "Harbor teal", color: 0x13848a, accent: 0xf2c14e, need: 7 },
  { id: "sunset", name: "Desert sunset", color: 0xe07a2f, accent: 0x5b2a86, need: 10 },
  { id: "gold", name: "Thermal gold", color: 0xd4a017, accent: 0x1a1a1a, need: 15 },
];

export const skinById = (id) => SKINS.find((s) => s.id === id) ?? SKINS[0];
export const skinUnlocked = (skin, badgeCount) => badgeCount >= skin.need;
