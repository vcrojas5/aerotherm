// ============================================================
// Computer-controlled rival pilots.
//
// A rival produces the same stick inputs a player could and flies
// the same DroneSim physics. Personality:
//   aggression   0..1  fraction of top horizontal speed it flies at
//   climbStyle   "rush"   climb at full rate whenever below the gate
//                "paced"  climb only as fast as needed to arrive at
//                         the gate's height (minimum climb power, F7)
//   cornerSpeed  0..1  lowest speed fraction it slows to near a gate
//                       (a racer carries speed through; a careful pilot brakes)
//   approach     m     how far out it starts to slow for a pad (a racer
//                       comes in hot and brakes late; a beginner eases in)
//   heatCaution  deg C   when the tightest thermal margin drops below
//                         this, a paced pilot spreads its climbs out
//                         even more (it never just slows down: in this
//                         model flying slower means more time aloft,
//                         so more heat, not less).
// ============================================================

const MAX_CLIMB = 4; // m/s, FLIGHT.maxClimbRate
const MAX_SPEED = 16; // m/s, FLIGHT.maxHorizontalSpeed (full stick)

export class AIPilot {
  constructor({ aggression = 0.85, climbStyle = "paced", heatCaution = 8, cornerSpeed = 0.4, approach = 70 } = {}) {
    this.aggression = aggression;
    this.approach = approach;
    this.cornerSpeed = cornerSpeed;
    this.climbStyle = climbStyle;
    this.heatCaution = heatCaution;
  }

  input(drone, target, landing = false) {
    const s = drone.flight;
    const dx = target.x - s.pos.x, dz = target.z - s.pos.z, dy = target.y - s.pos.y;
    const horiz = Math.hypot(dx, dz);

    // Heading toward the target (forward is (-sin yaw, -cos yaw))
    const desiredYaw = Math.atan2(-dx, -dz);
    let err = desiredYaw - s.yaw;
    err = Math.atan2(Math.sin(err), Math.cos(err));
    const yaw = clamp(err * 2.5, -1, 1);

    // Forward speed: slow for sharp turns and for the final approach
    const turnFactor = Math.max(0.2, Math.cos(err));
    let speedCmd = this.aggression * turnFactor;
    speedCmd = Math.min(speedCmd, landing ? Math.max(0.06, horiz / this.approach) : Math.max(this.cornerSpeed, horiz / 30));
    // brake before a sharp turn at the next gate (every map is a street
    // grid, where an overshoot means a wall)
    if (target.next && !landing) {
      const bx = target.next.x - target.x, bz = target.next.z - target.z;
      const cosT = (dx * bx + dz * bz) / ((horiz * Math.hypot(bx, bz)) || 1);
      const v = Math.hypot(s.vel.x, s.vel.z);
      if (cosT < 0.6 && horiz < 10 + v * 1.6) speedCmd = Math.min(speedCmd, 0.25);
    }

    // Like a real delivery drone: climb to cruise height before transiting.
    if (landing && s.pos.y < target.y + 2 && horiz > 10) speedCmd = Math.min(speedCmd, 0.08);
    const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw);
    const fwdErr = -sin * dx - cos * dz;
    const rightErr = cos * dx - sin * dz;
    const forward = clamp(speedCmd * Math.sign(fwdErr) * Math.min(1, Math.abs(fwdErr) / 4), -1, 1);
    const right = clamp((rightErr / Math.max(15, horiz)) * 1.5, -1, 1);

    // Vertical
    let climb;
    if (landing) {
      if (horiz < 3.5) climb = -1;                                   // over the pad: descend
      else if (s.pos.y < target.y + 2 && horiz > 10) climb = 1;      // well below cruise: climb out first
      else climb = clamp((target.y + 6 - s.pos.y) / 6, -1, 1) * (s.pos.y < target.y + 6 ? 0.5 : 1);
    } else if (dy <= 0) {
      climb = clamp(dy / 6, -1, 0);                                  // descending is free (F7)
    } else if (this.climbStyle === "rush") {
      climb = clamp(dy / 4, 0, 1);
    } else {
      // Climb rate needed to reach the gate height on arrival
      const vh = Math.max(4, Math.hypot(s.vel.x, s.vel.z));
      const tArrive = Math.max(1, (horiz - 8) / vh);
      let need = dy / tArrive;
      const minMargin = Math.min(...drone.margins().map((m) => m.margin));
      const hot = minMargin < this.heatCaution;
      need *= hot ? 1.0 : 1.25;                                      // small safety factor when cool
      climb = clamp(need / MAX_CLIMB, 0, 1);
    }
    // landed on a pad (a pickup on a statue's deck, a sphinx's head) with the
    // next gate lower down: lift off first, a landed drone can't fly down
    if (!landing && !s.airborne) climb = 1;
    // Wind (flight.js F8): a deflected stick flies the air, so the drone
    // drifts. A rival holds the stick into the wind: it adds the wind,
    // in stick units (16 m/s full deflection), against its course, so it
    // flies the ground track it would in calm air (and pays the airspeed's
    // drag and power). Calm air (no windNow): nothing changes.
    const w = drone.windNow;
    if (w && (w.x !== 0 || w.z !== 0)) {
      return { forward: clamp(forward + (sin * w.x + cos * w.z) / MAX_SPEED, -1, 1), right: clamp(right - (cos * w.x - sin * w.z) / MAX_SPEED, -1, 1), yaw, climb };
    }
    return { forward, right, yaw, climb };
  }
}

function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

// Personalities used by the missions.
export const RIVALS = {
  blaze: { name: "Blaze", color: 0xff5a36, aggression: 1.0, climbStyle: "rush", heatCaution: -Infinity, cornerSpeed: 0.8, approach: 55, strategy: "Passive",
    blurb: "Full speed through every gate, full-rate climbs, fans off." },
  frost: { name: "Frost", color: 0x39a0ff, aggression: 0.8, climbStyle: "paced", heatCaution: 10, strategy: "Optimized",
    blurb: "Steady pace, gentle climbs, Optimized fan controller." },
  volt: { name: "Volt", color: 0xf2c14e, aggression: 0.72, climbStyle: "paced", heatCaution: 8, cornerSpeed: 0.5, strategy: "Adaptive",
    blurb: "A little slower than Frost, fans on the Ramp controller." },
  // the one who always trails: a heavy-handed beginner who brakes hard
  drift: { name: "Drift", color: 0x6fdc8c, aggression: 0.5, climbStyle: "paced", heatCaution: 12, cornerSpeed: 0.25, strategy: "Optimized",
    blurb: "Takes it slow and brakes early for every corner." },
};
