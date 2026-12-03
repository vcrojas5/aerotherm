// The cooling charge (a mission's fan energy budget) and the protections
// that trip at a limit (thermal cut-out, battery cut-off): the drone then
// falls. Neither changes the thermal model: the charge only switches the
// fans off through the fan-health input, and a cut-out stops the motors.

import { test } from "node:test";
import assert from "node:assert/strict";
import { makeParams, aircraftMass } from "../src/physics/params.js";
import { rates, MOTORS_STOPPED } from "../src/physics/thermal.js";
import { FLIGHT } from "../src/physics/flight.js";
import { DroneSim, STATUS } from "../src/sim/droneSim.js";
import { Session, DT } from "../src/sim/session.js";
import { missionById } from "../src/sim/missions.js";

// level cruise at `alt` m (climb first), the way every other test flies
const cruise = (d, alt = 30, fwd = 0.8) => ({ climb: d.flight.pos.y < alt ? 1 : 0, forward: d.flight.pos.y > alt - 4 ? fwd : 0 });
const make = (o = {}) => new DroneSim({ params: makeParams({ system: { payload_mass: o.payload ?? 2.5 } }), strategy: "Continuous", ambient: 35, ...o });

test("cooling charge: it drains by exactly the cooling energy the model integrates, and changes nothing else", () => {
  const charged = make({ coolingCharge: 0.010 }), free = make();
  assert.equal(charged.chargeLeftWh, 0.010);
  assert.equal(free.chargeLeftWh, null);
  while (!charged.chargeEmpty) {
    charged.step(cruise(charged), DT); free.step(cruise(free), DT);
    // the same physics step for step until the charge runs out
    assert.deepEqual(charged.y, free.y);
    if (!charged.chargeEmpty) assert.ok(Math.abs(charged.chargeLeftWh - (0.010 - free.y[6] / 3600)) < 1e-15);
  }
  // 10 mWh at full fan power (4 x 0.42 W / 0.90) lasts about 19 s
  const fullW = (4 * 0.42) / 0.9;
  assert.ok(Math.abs(charged.chargeEmptyAt - (0.010 * 3600) / fullW) < 0.1, `empty at ${charged.chargeEmptyAt} s`);
  // it stops within one step's fan energy of the charge
  assert.ok(charged.coolingEnergyWh - 0.010 >= 0 && charged.coolingEnergyWh - 0.010 < (fullW * DT) / 3600 + 1e-15);
  assert.equal(charged.chargeLeftWh, 0);
});

test("cooling charge: at zero the fans stop for good (the fan-failure input), and the ESC then heats faster", () => {
  const charged = make({ coolingCharge: 0.005, ambient: 40 }), free = make({ ambient: 40 });
  for (let t = 0; t < 120; t += DT) { charged.step(cruise(charged), DT); free.step(cruise(free), DT); }
  assert.ok(charged.chargeEmpty && charged.chargeEmptyAt < 15);
  assert.equal(charged.fanHealth(), 0);
  assert.equal(charged.fanHealthAt(charged.t), 1, "the fans are not broken, just unpowered");
  assert.equal(charged.lastRates.fan_speed, 0);
  assert.equal(charged.lastRates.cooling_power_W, 0);
  // exactly the model's own rates with the fans' health at 0
  assert.deepEqual(charged.lastRates, rates(charged.y, charged.lastRates.throttle, charged.control, charged.P, { ambient: 40, fanHealth: 0 }));
  // a strategy change can't restart them, and no more energy is drawn
  const used = charged.coolingEnergyWh;
  charged.setStrategy("Continuous");
  const esc0 = charged.temps[1], escFree0 = free.temps[1];
  for (let t = 0; t < 60; t += DT) { charged.step(cruise(charged), DT); free.step(cruise(free), DT); }
  assert.equal(charged.coolingEnergyWh, used);
  assert.equal(charged.lastRates.fan_speed, 0);
  const rise = charged.temps[1] - esc0, riseFree = free.temps[1] - escFree0;
  assert.ok(rise > riseFree + 0.5, `ESC rise in a minute: ${rise.toFixed(2)} °C without fans vs ${riseFree.toFixed(2)} °C on Max`);
  // the First Law still closes
  assert.ok(Math.abs(charged.energyResidual) < 1e-6 * charged.y[4]);
});

test("cooling charge: a relay's earlier leg is not charged to this flight; the session announces an empty charge once", () => {
  const relay = { ...missionById("fan-failure"), coolingCharge: 0.02 };
  const s = new Session(relay);
  assert.ok(s.player.coolingEnergyWh > 0, "the earlier leg ran its fans");
  assert.equal(s.player.chargeLeftWh, 0.02);
  const m = missionById("cool-budget");
  const c = new Session(m, { strategy: "Continuous" });
  assert.equal(c.player.chargeLeftWh, m.coolingCharge);
  while (!c.player.chargeEmpty) c.step(cruise(c.player, 20, 0.5));
  for (let t = 0; t < 5; t += DT) c.step(cruise(c.player, 20, 0.5));
  assert.equal(c.events.filter((e) => e.type === "charge-empty").length, 1);
  // only the player has a charge
  assert.equal(new Session(missionById("street-race")).racers[1].drone.chargeLeftWh, null);
});

test("thermal cut-out: the motors stop and the drone falls to the ground under gravity and drag", () => {
  // fans off on a 44 °C day: the ESCs reach their limit in level cruise
  const d = make({ strategy: "Passive", ambient: 44 });
  while (!d.finished) d.step(cruise(d, 40), DT);
  assert.equal(d.status, STATUS.OVERHEATED);
  assert.equal(d.failure.component, "ESC");
  assert.ok(d.falling, "it was in the air");
  assert.equal(d.flight.thrust.y, 0);
  assert.equal(d.lastRates.rpm, 0, "motors stopped");
  assert.ok(d.failure.rates.rpm > 0, "the explanation keeps the rates from when it tripped");
  const h = d.flight.pos.y, y = d.y.slice(), t = d.t;
  // stepping it as if flying changes nothing: a cut-out drone does not fly
  d.step({ climb: 1, forward: 1 }, DT);
  assert.equal(d.flight.pos.y, h);
  let steps = 0;
  while (d.falling) { d.stepFall(DT); steps++; }
  assert.equal(d.flight.pos.y, 0);
  assert.equal(d.flight.airborne, false);
  assert.deepEqual(d.y, y, "the thermal state is left as it was");
  assert.equal(d.t, t, "the mission clock stopped at the cut-out");
  // free fall bounds: no faster than a vacuum fall, and drag only slows it a little from 40 m
  const g = d.P.system.gravity, tVac = Math.sqrt((2 * h) / g), vVac = Math.sqrt(2 * g * h);
  assert.ok(Math.abs(d.crash.height - h) < 1e-9);
  assert.ok(d.crash.t >= tVac - DT && d.crash.t < tVac * 1.15, `fell ${h.toFixed(1)} m in ${d.crash.t.toFixed(2)} s (vacuum ${tVac.toFixed(2)} s)`);
  assert.ok(d.crash.speed <= vVac + 0.5 && d.crash.speed > 0.85 * vVac, `impact ${d.crash.speed.toFixed(1)} m/s (vacuum ${vVac.toFixed(1)})`);
  // terminal speed from the same drag area: sqrt(2 m g / (rho CdA))
  const vt = Math.sqrt((2 * aircraftMass(d.P) * g) / (d.P.system.air_density * FLIGHT.cdA));
  assert.ok(d.crash.speed < vt);
});

test("battery cut-off: at the reserve the power is cut (fans too) and the drone falls", () => {
  // a light drone on a cool day flies until the battery reaches its 20 % reserve
  const d = make({ strategy: "Optimized", ambient: 20, payload: 1.6 });
  while (!d.finished) d.step(cruise(d, 30, 0.9), DT);
  assert.equal(d.status, STATUS.BATTERY);
  assert.equal(d.failure.kind, "battery");
  assert.ok(d.soc < d.P.battery.minimum_soc && d.soc > d.P.battery.minimum_soc - 0.001);
  assert.ok(d.powerLost);
  assert.equal(d.lastRates.rpm, 0);
  assert.equal(d.lastRates.fan_speed, 0, "no power for the fans either");
  assert.deepEqual(d.lastRates, rates(d.y, MOTORS_STOPPED, d.control, d.P, { ambient: 20, fanHealth: 0 }));
  assert.ok(d.falling);
  while (d.falling) d.stepFall(DT);
  assert.equal(d.flight.pos.y, 0);
  assert.ok(d.crash.height > 25);
});

test("in a mission: cut-out, fall and crash come in order, and the mission ends only on impact", () => {
  const m = missionById("cool-budget");
  const s = new Session(m, { strategy: "Passive" });
  let failedAt = null, sawFalling = false;
  const seen = [];
  while (!s.done && s.time < 400) {
    // fly the first leg level at 20 m (fans off, hot hand-over)
    const p = s.player;
    s.step({ climb: p.flight.pos.y < 20 ? 1 : 0, forward: p.flight.pos.y > 16 ? 0.4 : 0, yaw: 0, right: 0 });
    for (const e of s.events.splice(0)) seen.push(e.type);
    if (p.failure && failedAt === null) failedAt = s.time;
    if (p.falling) { sawFalling = true; assert.equal(s.done, false, "still falling: not over yet"); }
  }
  assert.ok(sawFalling);
  const order = seen.filter((t) => ["player-failed", "player-crashed", "finished"].includes(t));
  assert.deepEqual(order, ["player-failed", "player-crashed", "finished"]);
  const p = s.player;
  assert.equal(p.failure.component, "ESC");
  assert.equal(p.flight.pos.y, s.world.groundHeight(p.flight.pos.x, p.flight.pos.z, p.flight.pos.y + 0.01));
  assert.equal(s.result.crash, p.crash);
  assert.equal(s.result.delivered, false);
  assert.ok(s.result.stars.every((x) => !x.earned));
});

test("a rival that overheats cuts out and falls too, in flight and while the results are completed", () => {
  const s = new Session(missionById("street-race"));
  const blaze = s.racers[1];
  // fly until Blaze is up the first straight, then put its motors just past the limit
  while (blaze.drone.flight.pos.y < 15) s.step({});
  blaze.drone.y[2] = blaze.drone.P.motor.temp_limit + 0.5;
  const seen = [];
  for (let t = 0; t < 10 && !blaze.drone.crash; t += DT) { s.step({}); seen.push(...s.events.splice(0).map((e) => e.type)); }
  assert.equal(blaze.drone.failure?.component, "Motor");
  assert.ok(blaze.drone.crash && blaze.drone.crash.height > 10, `fell ${blaze.drone.crash?.height}`);
  assert.equal(blaze.drone.flight.pos.y, s.world.groundHeight(blaze.drone.flight.pos.x, blaze.drone.flight.pos.z, blaze.drone.flight.pos.y + 0.01));
  assert.ok(seen.indexOf("rival-failed") < seen.indexOf("rival-crashed"));
  // the headless finish also lands a falling rival
  const s2 = new Session(missionById("street-race"));
  const frost = s2.racers[2];
  while (frost.drone.flight.pos.y < 15) s2.step({});
  frost.drone.y[2] = frost.drone.P.motor.temp_limit + 0.5;
  s2.step({});
  assert.ok(frost.drone.falling);
  s2.finish();
  assert.ok(!frost.drone.falling && frost.drone.crash);
  assert.equal(s2.result.racers.find((r) => r.name === "Frost").crash, frost.drone.crash);
});
