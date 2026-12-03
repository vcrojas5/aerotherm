// ============================================================
// Coaching for the fans and the wind: the short "what to do now" lines
// the HUD's action prompt shows (hud.js updateAct) besides its heat
// warnings. Pure functions of the simulated state (no DOM), so the
// rules are unit-tested (test/coach.test.js).
//
// They only claim what the models compute:
//  - The fans blow through the ESC heat sinks only (thermal.js,
//    heatsinkCooling). The motors are cooled by their own propeller's
//    airflow (motor convection from the rotor's induced velocity) and
//    the battery by natural convection: for those, only less power helps.
//  - The thermal model has NO term for the wind cooling any part. The
//    wind changes the flying (flight.js F8): a deflected stick flies the
//    air, so into the wind the drone covers fewer metres per second at
//    the same power, and makes more heat per metre (more seconds aloft);
//    with the wind behind it, fewer. Nothing here says the wind cools.
//    (Measured with stepFlight, 2.1 kg, full stick: 32 J/m in calm air,
//    51 J/m into a 6 m/s headwind, 23 J/m with it behind; easing off the
//    stick into a headwind costs more per metre, 67 J/m at 85 % stick,
//    so the advice into the wind is to keep full speed.)
// ============================================================

export const FULL_STICK_SPEED = 16; // m/s, FLIGHT.maxHorizontalSpeed

const keys = (...ks) => ks.map(([k, n]) => `<kbd>${k}</kbd>${n}`).join(" ");
export const AUTO = keys(["2", "Auto"]);
export const MAX = keys(["3", "Max"]);

// The wind where the drone is, relative to how it flies, or null in
// calm air. along: the wind's component along the ground track (or the
// nose when hovering), + = from behind (tailwind), - = headwind.
// rel: the direction the wind blows TO, in radians clockwise from the
// nose (0 = toward the nose's heading, a tailwind for a drone flying
// forward; pi = blowing at the nose, a headwind), for the radar arrow.
export function windAt(p) {
  const w = p.windNow;
  if (!w) return null;
  const f = p.flight, v = f.vel;
  const speed = Math.hypot(w.x, w.z), ground = Math.hypot(v.x, v.z);
  const air = Math.hypot(v.x - w.x, v.z - w.z);
  // unit vector of travel: the ground track when moving, else the nose
  let ux = -Math.sin(f.yaw), uz = -Math.cos(f.yaw);
  if (ground > 1.5) { ux = v.x / ground; uz = v.z / ground; }
  const along = w.x * ux + w.z * uz;
  // nose frame: forward (-sin yaw, -cos yaw), right (cos yaw, -sin yaw)
  const fw = -Math.sin(f.yaw) * w.x - Math.cos(f.yaw) * w.z, rt = Math.cos(f.yaw) * w.x - Math.sin(f.yaw) * w.z;
  const rel = Math.atan2(rt, fw);
  return { x: w.x, z: w.z, speed, ground, air, along, cross: Math.sqrt(Math.max(0, speed * speed - along * along)), rel };
}

// What the radar's wind label says, from the nose-relative direction.
export function windWord(rel) {
  const a = Math.abs(rel);
  return a < Math.PI / 4 ? "tailwind" : a > (3 * Math.PI) / 4 ? "headwind" : "crosswind";
}

// One coaching line, or null. s:
//   wind        windAt(p) or null
//   escMargin   ESC limit minus ESC temperature, deg C
//   escSoon     seconds until the forecast puts the ESCs at their limit (Infinity: never)
//   fan         fan speed now, 0-1
//   fansWork    false when the fans are broken or the cooling charge is empty
//   strategy    the fan setting ("Passive", "Optimized", "Continuous", ...)
//   charge      true on a level with a cooling charge (and some left)
//   firstFlight true until the drone has been airborne for a few seconds
// The returned { id, head, act, why, tmp, level } has level "warn"
// (shown while it holds) or "tip" (shown once when it starts; hud.js).
export function coach(s) {
  const w = s.wind, fanIdle = s.fansWork && s.fan < 0.05;
  const fanKey = s.charge ? AUTO : MAX;
  // flying a leg (not lifting off or creeping) into a wind that costs a
  // quarter or more extra time per metre (air speed / ground speed)
  const head = w && w.ground > 6 && w.air > 10 && w.along < -3 && w.air / w.ground >= 1.25;
  const tail = w && w.ground > 6 && w.along > 3;
  // the same number as the radar's wind indicator: the wind's speed at the drone
  const windTmp = w ? `${Math.round(w.speed)} m/s wind` : "";
  // ESCs on their way to the limit with the fans idle: say so before the
  // heat beep (8 deg C), while a fan setting still has time to work
  if (fanIdle && s.escMargin < 12 && s.escSoon < 120) {
    return { id: "esc-heating", head: "ESCs heating", act: `Fans help: ${fanKey}`, why: head ? "Headwind: more heat per block · fans cool the ESCs only" : "Fans cool the ESCs only", tmp: `${Math.round(s.escMargin)}° under the limit`, level: "warn" };
  }
  // Max on a cooling charge when the ESCs no longer need it
  if (s.charge && s.strategy === "Continuous" && s.escMargin >= 6 && (tail || s.escMargin >= 10)) {
    return { id: tail ? "tailwind-auto" : "max-not-needed", head: tail ? "Tailwind" : "Max not needed", act: `${AUTO} saves charge`, why: tail ? "Shorter leg, less heat · Max drains it 8× faster" : "Max drains the charge at least 8× faster than Auto", tmp: tail ? windTmp : `${Math.round(s.escMargin)}° under the limit`, level: "tip" };
  }
  if (head) {
    return { id: "headwind", head: "Headwind", act: fanIdle && s.escMargin < 12 ? `Keep full speed · fans ${fanKey}` : "Keep full speed", why: "Slower over the ground: more heat per block", tmp: windTmp, level: "tip" };
  }
  if (w && s.firstFlight && w.speed > 1) {
    return { id: "wind-intro", head: "Wind", act: "It pushes you: steer into it", why: "Let go of the sticks to hold your position", tmp: `${Math.round(w.speed)} m/s wind`, level: "tip" };
  }
  return null;
}
