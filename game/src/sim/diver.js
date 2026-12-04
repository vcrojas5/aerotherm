// ============================================================
// The lost cave diver (the water level). Not physics: a figure placed
// where the story puts them.
//
//  lost   out of gas, they surfaced in the air pocket (a dry chamber at
//         sea level inside the sea stack, src/locations/atlantis.js) and
//         sit on its ledge, their light on, unable to dive back out
//  safe   the rescue pod is handed over (a spare cylinder, a light, a
//         reel of line): they can wait there in air, or follow the line
//         out when they are ready. The drone does not tow a diver who has
//         been at 30 m up to the surface (decompression): it leaves alone.
// ============================================================

export class Diver {
  constructor({ seat, facing = Math.PI }) {
    if (!seat) throw new Error("The diver needs a seat (mission.dive.seat)");
    this.seat = { ...seat };
    this.pos = { ...seat };
    this.facing = facing;       // yaw (as flight.js: 0 faces -z); Math.PI faces +z (the pool)
    this.state = "lost";
    this.seated = true;
    this.t = 0;
  }

  get safe() { return this.state === "safe"; }
  get following() { return false; }
  heading() { return this.facing; }

  rescue() { if (this.state === "lost") this.state = "safe"; }

  step(dt) {
    this.t += dt;
    return this.pos;
  }
}
