// The guide reads the same objective and waypoint as the instruments.
// Re-evaluate on every step so a missed pad or early release is recoverable.
import { bearing } from "../render/guide.js";

const tip = (id, key, title, body) => ({ id, key, title, body });

function diagram(key) {
  if (!key) return "";
  const cap = (k, span = 1) => {
    const lit = k === key;
    return `<i style="flex:${span}" class="${lit ? "lit" : ""}">${lit || "↑↓←→".includes(k) ? k : ""}</i>`;
  };
  if ("↑↓←→".includes(key[0])) {
    return `<div class="guide-arrows" aria-hidden="true">${["↑","←","↓","→"].map(k => cap(k)).join("")}</div>`;
  }
  const row = cells => `<div>${cells.join("")}</div>`;
  const blank = n => Array.from({ length: n }, () => cap(""));
  return `<div class="guide-board" aria-hidden="true">${[
    row([cap(""), cap(""), cap("2"), ...blank(10), cap("", 2)]),
    row([cap("", 1.5), ...blank(12), cap("", 1.5)]),
    row([cap("", 1.8), ...blank(11), cap("", 2.2)]),
    row([cap("Shift", 2.4), ...blank(4), cap("B"), ...blank(5), cap("", 2.6)]),
    row([...blank(4), cap("Space", 7), ...blank(4)]),
  ].join("")}</div>`;
}

function turn(hud, input, angle) {
  const right = angle > 0;
  const dir = right ? "right" : "left";
  return tip("turn", right ? "→" : "←", `Hold the ${dir} arrow`,
    `${input.mouseEnabled ? "Or move the mouse " + dir + " without clicking. " : ""}Stop turning when the marker is straight ahead.`);
}

function waterTip(s, dive, distance, speed) {
  const { stage, p } = dive;
  if (stage === "dive" && p.mode === "air" && distance < 6 && speed > 1)
    return tip("stop", "", "Release the arrow keys", "Stop over the marker before lowering the drone onto the water.");
  if (stage === "dive" && p.mode === "air" && distance < 6)
    return tip("enter", "Shift", "Tap Shift to lower gently", "Let go between taps. Enter the water at less than 2 m/s.");
  if (p.mode === "water" && stage !== "breach" && stage !== "shaft" && dive.coachState().floating && p.body.net > 0)
    return p.ballast === "flood" ? tip("fill", "", "Wait for the tank to fill", "Leave B alone. The added water will pull you down.")
      : tip("flood", "B", "Press B once to dive", "Find B above the spacebar. Water fills the tank and makes the drone heavier.");
  switch (stage) {
    case "cave": return tip(stage, "↑", "Follow the yellow line", "Hold ↑ to swim. Turn with ← or →. Use Shift to go deeper and Space to rise.");
    case "hole": return tip(stage, "↑", "Tap ↑ to ease through", "Keep the yellow line in the middle of the hole. Let go to slow down.");
    case "shaft":
      if (p.ballast === "flood" && p.fill > 0.05) return tip("empty", "B", "Press B to empty the tank", "Pumping out the water makes it easier to rise into the air pocket.");
      return tip(stage, "Space", "Hold Space to surface", "Keep holding through the surface. Let go once you reach the air pocket.");
    case "pod":
      if (s.hold > 0) return tip("handover", "", "Stay still by the diver", "Release the keys. Wait for the handover bar to fill.");
      if (distance < 2) return tip(stage, "Shift", "Hold Shift to land", "Set down beside the diver. Release the keys and wait for the handover.");
      break;
    case "pool":
      if (distance < 2 && p.flight.airborne) return tip(stage, "Shift", "Hold Shift over the pool", "Go back underwater. The way out runs below the ledge.");
      break;
    case "arch":
      if (p.depth < 3) return tip("arch-down", "Shift", "Hold Shift to dive", "Go down to 4 m before swimming out through the arch.");
      return tip(stage, "↑", "Swim through the arch", "Follow the line about 4 m below the surface. Stay underwater until you clear the rock.");
    case "breach": return p.ballast === "flood" && p.fill > 0.05
      ? tip("empty", "B", "Press B to empty the tank", "Pumping out water makes the drone lighter for takeoff.")
      : tip(stage, "Space", "Keep holding Space", "Rise all the way through the surface. Let go once you’re flying.");
  }
  return null;
}

export function flightTip(s, hud, input) {
  const p = s.player, f = p.flight, { pos, vel } = f;
  const free = s.mission.free, dive = hud.dive;
  const target = hud.lastTarget;
  const distance = target ? Math.hypot(target.x - pos.x, target.z - pos.z) : Infinity;
  const task = !free && !dive && s.currentTask;
  const speed = Math.hypot(vel.x, vel.z);
  const water = p.mode === "water";
  const rising = input.down.has("Space");
  const goal = free ? null : s.objective();
  const gate = goal?.kind === "gate";
  if (task && s.inZone(task.stop)) {
    const loading = task.kind === "pickup";
    return tip(loading ? "pickup" : "delivery", "", "Let go of the keys",
      `Stay still for ${s.mission.delivery.hold} seconds. The bar fills as the winch ${loading ? "picks up" : "lowers"} the package.`);
  }
  if (dive) {
    const action = waterTip(s, dive, distance, speed);
    if (action) return action;
  }
  if (!f.airborne && !water)
    return tip("controls", "Space", hud.lastCount && hud.lastCount !== "GO!" ? "Wait for GO, then hold Space" : "Hold the spacebar to lift off", "Find the long key at the bottom of your keyboard. Press it and keep it down.");
  if (free) {
    if (pos.y < 4) return tip("climb", "Space", "Rise a little higher", "Keep holding Space. Watch the altitude at the bottom of the screen.");
    if (rising || vel.y > 1) return tip("release", "Space", "Let go of the spacebar", "The drone will level off. Watch the graph as the motors cool or heat up.");
    return tip("lab", "↑", "Hold ↑ to fly forward", "Turn with ← or →. Press L to change conditions, G to switch graphs or Enter to end the test.");
  }

  const angle = bearing(f.yaw, pos, target);
  const radius = task ? s.zoneRadius(task.stop) : dive ? 2 : 3;
  const landing = goal.kind === "finish" || dive?.stage === "pod";
  const airPad = !water && (task || landing || dive);
  const roof = task ? task.stop.roof : target.y - 2;
  // Cruise clear of the takeoff roof before descending toward a lower
  // gate. In the cave the ceiling is low, so stay just above the ledge.
  const floor = s.world.groundHeight(pos.x, pos.z, pos.y);
  const pocket = dive?.stage === "pod" || dive?.stage === "pool";
  const height = pocket ? s.mission.dive.seat.y + 1.3
    : dive?.stage === "dive" ? 16
    : gate ? Math.max(target.y, floor + 3)
    : task ? roof + 5 : Math.max(4, target.y + 2);
  const close = distance <= radius;
  if (airPad && close && pos.y >= roof) {
    if (speed > 1.5) return tip("settle", "", "Release the arrow keys", "Let the drone slow down over the pad.");
    if (landing || pos.y - roof > s.mission.delivery.zone.maxHeight)
      return tip("land", "Shift", "Hold Shift to descend", landing ? "Keep holding until the drone touches the landing pad." : "Lower the drone over the pad. Let go when the winch starts.");
    return tip("settle", "", "Let go and hover", "Wait for the drone to slow down so the winch can start.");
  }
  if (!water && pos.y < height - 1 && !(vel.y > 0.6 && pos.y > height - 2)) {
    return tip("climb", "Space", rising ? "Keep holding the spacebar" : "Hold Space to climb",
      `Aim for ${Math.round(height)} m. Watch Altitude at the bottom. Let go a little early because you’ll coast up.`);
  }
  if (!water && (rising || vel.y > 1) && pos.y >= height - 2)
    return tip("release", "Space", "Let go of the spacebar", "You’ll rise a little farther, then level off. Leave Space up to hold your height.");
  if (hud.turn && !close) return turn(hud, input, angle);
  if (gate && !water && floor >= target.y)
    return tip("clear", "↑", "Fly clear of the roof", "Hold ↑ to leave the pad. Wait until you’re over open space before going lower.");
  if (gate && (water || floor < target.y) && Math.abs(target.y - pos.y) > (water ? 1 : 3)) {
    const up = target.y > pos.y;
    return tip("align", up ? "Space" : "Shift", up ? "Hold Space to rise" : "Hold Shift to go lower", "Let go when you’re level with the rings. Keep the opening in front of you.");
  }
  if (water && p.margins().some(m => m.label === "Motor" && m.margin < 8))
    return tip("cool", "", "Release ↑ to cool down", "Less motor current means less heat. Watch the motor temperature on the left.");
  if (gate && !hud.quiz.hidden)
    return tip("quiz", "↑", water ? "Swim through your answer" : "Fly through your answer", "Read the question. Aim at the A, B or C ring with ← or →, then hold ↑ to pass through it.");
  if (airPad && speed > 3 && distance < speed * speed / 9 + speed)
    return tip("brake", "↓", "Release ↑ and tap ↓", "Slow down before the marker. Let go of ↓ before you start moving backward.");
  if (s.mission.id === "cool-budget" && p.strategy === "Passive" && p.fanHealth() > 0)
    return tip("fans", "2", "Press 2 for Auto fans", "Use the number row above the letters. Auto saves cooling charge compared with Max.");
  if (s.mission.boost && !s.playerRacer.boostLocked && speed > 10 && distance > 60 &&
      p.margins().some(m => m.label === "Motor" && m.margin > 8))
    return tip("boost", "B", "Hold B with ↑ to boost", "Use short bursts on straight sections. Release B before turns or when motors get hot.");
  if (water) return tip("swim", "↑", "Hold ↑ to swim ahead", "Turn with ← or →. Press Z to change playback speed. Watch the depth gauge.");
  if (airPad && distance < 18)
    return tip("approach", "↑", "Tap ↑ to inch forward", "Line up with the marker. Release the keys directly above it.");
  return tip("forward", "↑", "Hold ↑ to fly forward", s.fanFailureAnnounced
    ? "Fly level to limit heat. The fans have stopped. Turn with ← or →."
    : "Find the arrows at the bottom right of your keyboard. Turn with ← or →. Release ↑ to slow down.");
}

export class Tutorial {
  constructor(hud, session, input, onDone) {
    this.hud = hud;
    this.s = session;
    this.input = input;
    this.onDone = onDone;
    this.card = document.createElement("div");
    this.card.className = "coach";
    this.card.setAttribute("role", "status");
    hud.obj.append(this.card);
    this.finished = false;
    this.stepId = "controls";
  }

  update() {
    if (this.finished) return;
    if (this.s.player.finished || this.s.done) {
      if (this.s.mission.id === "first-delivery" && this.s.player.status === "delivered") this.onDone();
      this.remove();
      return;
    }
    this.card.hidden = !!this.hud.side;
    if (this.card.hidden) return;
    const { id, key, title, body } = flightTip(this.s, this.hud, this.input);
    const signature = [id, key, title, body].join("|");
    if (this.last === signature) return;
    this.last = signature;
    this.stepId = id;
    this.card.dataset.step = id;
    if (id === "controls") this.takingOff = true;
    if (id !== "climb" && id !== "controls" && id !== "release") this.takingOff = false;
    const label = {
      controls: "Takeoff · 1 of 3",
      climb: this.takingOff ? "Takeoff · 2 of 3" : "Climb",
      release: this.takingOff ? "Takeoff · 3 of 3" : "Level off",
      turn: "Steering", align: "Line up", pickup: "Pickup", delivery: "Delivery", brake: "Slow down", quiz: "Quiz gate",
    }[id] ?? "Flight guide";
    this.card.innerHTML = `<div class="coach-step">${label}</div><div class="coach-title">${title}</div>
      <div class="coach-body">${body}</div>${diagram(key)}`;
  }

  remove() { this.finished = true; this.card.remove(); }
}
