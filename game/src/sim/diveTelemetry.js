// ============================================================
// The water level's telemetry (T) and energy-balance notes (H), for the
// hybrid drone in every medium: air, the surface and under water.
// No DOM: src/ui/diveHud.js renders what this returns, and
// test/diveTelemetry.test.js checks the numbers against direct calls.
//
// Every value is read from the model, never re-derived:
//  - the drone's lastRates, which is aquatic.js ratesHybrid(y, medium,
//    input, cfg) for its current thermal state (y, the medium and input
//    of its last thermal step: hybridDrone.js flushThermal);
//  - the convection details (which correlation won, its Re, Pr, Ra) from
//    the same functions ratesHybrid calls (motorConvectionWater,
//    sinkConvectionWater, seawater), at the state ratesHybrid used.
// The medium shown is the rates' own (r.medium), so the text always
// matches the numbers, even in the 0.1 s after a change of medium
// before the thermal model has stepped in the new one.
// ============================================================

import {
  seawater, motorConvectionWater, sinkConvectionWater, wetBulb, storedThermal, CIRCUIT, REFITS, sealResistance,
} from "../physics/aquatic.js";
import { propellerDiskArea, escContactResistance, sinkSurfaceArea } from "../physics/params.js";
import { engineeringGrade } from "./grade.js";

const fx = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : "–");
const signed = (x, d = 2) => (Number.isFinite(x) ? `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(d)}` : "–");
const int = (x) => (Number.isFinite(x) ? Math.round(x).toLocaleString("en-US") : "–");

// Correlation names, by the mechanism motorConvectionWater picked (W6)
export const MOTOR_WATER_CORRELATION = {
  rotation: "rotating can, Becker",
  crossflow: "crossflow, Churchill–Bernstein",
  natural: "natural, Churchill–Chu",
};

// The convection details behind the rates the drone is showing (water or
// surface): the same calls ratesHybrid makes, at the same state.
export function seaSide(p, r = p.lastRates) {
  const cfg = p.cfg, { system, motor, heatsink } = cfg.P, sea = cfg.sea;
  const Tw = sea.sea_temp, Th = p.y[3];
  const out = { seaTemp: Tw, W: seawater(Tw, sea.salinity) };
  if (r.medium === "water") {
    // motorConvectionWater at the can's surface temperature that ratesHybrid solved for
    const m = motorConvectionWater(r.rpm, r.thrust_N, r.motor_surface_C, sea, system, motor);
    const film = seawater(0.5 * (r.motor_surface_C + Tw), sea.salinity);
    out.motor = {
      ...m,
      name: MOTOR_WATER_CORRELATION[m.mechanism],
      Re: m.mechanism === "rotation" ? m.Re_rotational : m.mechanism === "crossflow" ? m.Re_crossflow : null,
      Pr: m.mechanism === "natural" ? film.Pr : out.W.Pr,
    };
    out.sink = sinkConvectionWater(Th, r.swim_speed_m_s, sea, system, heatsink);
  } else if (r.medium === "surface") {
    out.sink = sinkConvectionWater(Th, 0.0, sea, system, heatsink);
  }
  if (out.sink) {
    const s = out.sink;
    s.forced = s.h_forced >= s.h_natural && s.h_forced > 0;
    s.name = s.forced ? (s.laminar ? "flat plate, laminar" : "flat plate, turbulent") : "natural, Bar-Cohen–Rohsenow";
    s.Pr = s.forced ? out.W.Pr : seawater(0.5 * (Th + Tw), sea.salinity).Pr;
  }
  return out;
}

// Seawater film and its evaporation (W16): per part and for the whole drone
export function wetState(p, r = p.lastRates) {
  const n = p.P.system;
  const filmM = p.y[8] ?? 0, filmS = p.y[9] ?? 0;
  const latentW = n.n_motors * (r.motor_latent_W ?? 0) + n.n_heatsinks * (r.sink_latent_W ?? 0);
  const evapKgS = n.n_motors * (r.motor_evaporation_kg_s ?? 0) + n.n_heatsinks * (r.sink_evaporation_kg_s ?? 0);
  return { wet: filmM > 0 || filmS > 0, filmM, filmS, latentW, evapKgS, wetBulb: wetBulb(p.cfg.sea, p.cfg.P.system) };
}

// The engineering score "if you landed now" (the same grade the results
// screen gives: a drone with no fans has no cooling points to earn)
export function liveGrade(p) {
  const margins = p.margins();
  const minMargin = Math.min(...margins.map((m) => m.limitValue - p.peak[m.index]));
  return engineeringGrade({
    minMarginC: minMargin, finalSocPercent: 100 * p.soc, coolingWh: p.coolingEnergyWh, timeS: p.t,
    feasible: p.failure === null, completed: true, P: p.P, fansFitted: p.fansFitted !== false,
  });
}
export const gradeLine = (g) => (g.cooling === null
  ? { k: `Thermal ${g.thermal.toFixed(0)}/50 · reserve ${g.reserve.toFixed(0)}/30 · no fans`, v: g.score, u: "/100" }
  : { k: `Thermal ${g.thermal.toFixed(0)}/50 · reserve ${g.reserve.toFixed(0)}/30 · cooling ${g.cooling.toFixed(0)}/20`, v: g.score, u: "/100" });

// The telemetry panel: [{ title, rows: [{ id, k, v, u, n }] }]
// (n: the raw number behind v, for the tests)
export function diveTelemetry(p) {
  const r = p.lastRates;
  if (!r) return [];
  const P = p.P, cfg = p.cfg, n = P.system.n_motors, medium = r.medium ?? p.hMedium ?? p.medium;
  const row = (id, k, n, v, u = "") => ({ id, k, n, v, u });
  const seal = cfg.R_seal, pad = escContactResistance(P.esc);
  const wet = wetState(p, r);
  const out = [];

  // ---- propulsion
  if (medium === "water") {
    out.push({ title: "Propulsion in water (per motor)", rows: [
      row("phase_current_A", "Phase current", r.phase_current_A, fx(r.phase_current_A), ` A of ${CIRCUIT.max_current}`),
      row("duty", "PWM duty", r.duty, fx(r.duty * 100, 0), " %"),
      row("rpm", "Prop speed", r.rpm, int(r.rpm), " rpm"),
      row("thrust_N", "Thrust", r.thrust_N, fx(r.thrust_N), " N"),
      row("torque_Nm", "Torque", r.torque_Nm, fx(r.torque_Nm, 3), " N·m"),
      row("cavitation_number", "Cavitation number at the tip", r.cavitation_number, fx(r.cavitation_number), ""),
    ] });
  } else if (medium === "surface") {
    out.push({ title: "Propulsion", rows: [row("rpm", "Motors", 0, "stopped", " · props clear of the water")] });
  } else {
    const f = p.flight;
    const thrustAct = Math.hypot(f.thrust.x, f.thrust.y, f.thrust.z) / n;
    const air = [
      row("throttle", "Throttle", r.throttle, Math.round(r.throttle * 100), " %"),
      row("rpm", "Speed", r.rpm, r.rpm ? int(r.rpm) : 0, " rpm"),
      row("thrust_N", "Thrust", thrustAct, fx(thrustAct, 1), " N"),
      row("disk", "Disk pressure jump T/A", thrustAct / propellerDiskArea(P.system), fx(thrustAct / propellerDiskArea(P.system), 0), " Pa"),
    ];
    // momentum theory only for a rotor that is turning in the air
    if (thrustAct > 0) air.push(row("powerRatio", "Power vs hover (momentum theory)", f.powerRatio ?? 1, Math.round((f.powerRatio ?? 1) * 100), " %"));
    air.push(row("induced", "Prop wash on motor", r.induced_velocity_m_s, fx(r.induced_velocity_m_s), " m/s"));
    out.push({ title: "Propulsion (per rotor)", rows: air });
  }

  out.push({ title: "Electrical", rows: [
    row("terminal_power_W", "Battery power", r.terminal_power_W, Math.round(r.terminal_power_W), " W"),
    row("battery_current_A", "Battery current", r.battery_current_A, fx(r.battery_current_A), " A"),
    row("soc", "State of charge", p.soc * 100, fx(p.soc * 100, 1), " %"),
    row("energy", "Energy used", p.batteryEnergyWh, fx(p.batteryEnergyWh, 2), " Wh"),
  ] });

  out.push({ title: "Heat generated", rows: [
    row("motor_heat_W", medium === "water" ? "Each motor (I²R + no-load)" : "Each motor", r.motor_heat_W, fx(r.motor_heat_W, 2), " W"),
    row("esc_heat_W", medium === "water" ? "Each ESC (∝ I²)" : "Each ESC", r.esc_heat_W, fx(r.esc_heat_W, 2), " W"),
    row("battery_heat_W", "Battery I²R", r.battery_heat_W, fx(r.battery_heat_W, 2), " W"),
  ] });

  // ---- heat paths, named by where each part's heat goes
  const motorTo = medium === "water" ? "sea" : "air";
  const sinkTo = medium === "air" ? "air" : "sea";
  const motorRe = medium === "air" && r.motor_Re ? ` (Re ${int(r.motor_Re)})` : "";
  out.push({ title: "Heat removed", rows: [
    row("motor_rejection_W", `Motor → ${motorTo}${motorRe}`, r.motor_rejection_W, fx(r.motor_rejection_W, 2), " W"),
    ...(seal > 0 ? [row("seal_resistance", "through the potting, each", seal, fx(seal, 3), " K/W")] : []),
    row("esc_to_sink_W", `ESC → sink (pad ${pad.toFixed(2)} K/W)`, r.esc_to_sink_W, fx(r.esc_to_sink_W, 2), " W"),
    row("sink_rejection_W", `Sink → ${sinkTo}`, r.sink_rejection_W, fx(r.sink_rejection_W, 2), " W"),
    row("battery_rejection_W", `Battery → ${sinkTo} via hull`, r.battery_rejection_W, fx(r.battery_rejection_W, 2), " W"),
  ] });

  // ---- the outside: the sea's convection, or the air's cooling
  if (medium === "water" || medium === "surface") {
    const s = seaSide(p, r);
    const rows = [row("sea_temp", "Sea", s.seaTemp, fx(s.seaTemp), " °C")];
    if (medium === "surface") rows.push(row("ambient", "Air", P.system.ambient_temp, fx(P.system.ambient_temp), " °C"));
    if (s.motor) {
      rows.push(row("motor_h_W_m2K", "Motor h", r.motor_h_W_m2K, int(r.motor_h_W_m2K), ` W/m²K · ${s.motor.name}`));
      if (s.motor.Re !== null) rows.push(row("motor_Re", s.motor.mechanism === "rotation" ? "Motor Re (rotational)" : "Motor Re (crossflow)", s.motor.Re, int(s.motor.Re), ""));
      else rows.push(row("motor_Ra", "Motor Ra", s.motor.Ra, s.motor.Ra.toExponential(1), ""));
      rows.push(row("motor_Pr", "Motor Pr", s.motor.Pr, fx(s.motor.Pr, 2), ""));
    } else {
      rows.push(row("motor_h_W_m2K", "Motor h (in air)", r.motor_h_W_m2K, fx(r.motor_h_W_m2K, 1), " W/m²K · natural"));
    }
    rows.push(row("motor_surface_C", "Motor can surface", r.motor_surface_C, fx(r.motor_surface_C), " °C"));
    rows.push(row("sink_h_W_m2K", "Sink h", r.sink_h_W_m2K, int(r.sink_h_W_m2K), ` W/m²K · ${s.sink.name}`));
    if (s.sink.forced) rows.push(row("sink_Re", "Sink Re (fin length)", s.sink.Re_L, int(s.sink.Re_L), ""));
    else rows.push(row("sink_Ra", "Sink Ra (fin gap)", s.sink.Ra_s, s.sink.Ra_s.toExponential(1), ""));
    rows.push(row("sink_Pr", "Sink Pr", s.sink.Pr, fx(s.sink.Pr, 2), ""));
    rows.push(row("fin_efficiency", "Fin efficiency", r.fin_efficiency, fx(r.fin_efficiency, 2), ""));
    out.push({ title: medium === "water" ? "Sea-side convection" : "Floating: sinks in the sea", rows });
  } else if (p.fansFitted) {
    out.push({ title: "Cooling air (each heat sink)", rows: [
      row("fan_speed", "Fan speed", r.fan_speed, Math.round(r.fan_speed * 100), " %"),
      row("cooling_power_W", "Fan power (all four)", r.cooling_power_W, fx(r.cooling_power_W, 3), " W"),
      row("air_mass_flow", "Air mass flow", r.air_mass_flow_kg_s * 1000, fx(r.air_mass_flow_kg_s * 1000, 2), " g/s"),
      row("sink_Re", "Channel Reynolds number", r.sink_Re, r.sink_Re ? int(r.sink_Re) : "–", r.sink_Re ? " laminar" : ""),
      row("sink_h_W_m2K", "h in the channel", r.sink_h_W_m2K, r.sink_h_W_m2K ? fx(r.sink_h_W_m2K) : "–", r.sink_h_W_m2K ? " W/m²K" : ""),
      row("air_outlet_C", "Air out", r.air_outlet_C, Number.isFinite(r.air_outlet_C) ? fx(r.air_outlet_C) : "–", Number.isFinite(r.air_outlet_C) ? " °C" : ""),
    ] });
  } else {
    out.push({ title: "Heat sinks in air (no fans)", rows: [
      row("ambient", "Air", P.system.ambient_temp, fx(P.system.ambient_temp), " °C"),
      row("sink_h_natural", "Sink h", P.heatsink.h_natural, fx(P.heatsink.h_natural), " W/m²K · natural"),
    ] });
  }

  // ---- drying after a wet exit (W16)
  if (wet.wet) {
    out.push({ title: "Drying (seawater film)", rows: [
      row("film_motor_g", "Film on each motor", wet.filmM * 1000, fx(wet.filmM * 1000, 2), " g"),
      row("film_sink_g", "Film on each sink", wet.filmS * 1000, fx(wet.filmS * 1000, 2), " g"),
      row("latent_W", "Latent heat (all parts)", wet.latentW, fx(wet.latentW, 2), " W"),
      row("evaporation", "Evaporation", wet.evapKgS * 60000, fx(wet.evapKgS * 60000, 2), " g/min"),
      row("wet_bulb", "Wet-bulb", wet.wetBulb, fx(wet.wetBulb), " °C"),
    ] });
  }

  // ---- buoyancy and mass: the net force only means something in the water
  const b = p.body;
  const trim = [];
  if (medium !== "air") {
    trim.push(row("depth", "Depth", p.depth, fx(p.depth), " m"));
    trim.push(row("net_buoyancy_N", "Net buoyancy", b.net, signed(b.net), " N"));
  }
  trim.push(row("tank_ml", "Tank", p.fill * p.refit.tank_volume * 1e6, `${Math.round(p.fill * p.refit.tank_volume * 1e6)} ml`, ` of ${Math.round(p.refit.tank_volume * 1e6)} · ${p.ballast}`));
  trim.push(row("mass", "Mass in the air", p.massAir, fx(p.massAir, 2), " kg"));
  out.push({ title: "Ballast", rows: trim });

  const stored = storedThermal(p.y, cfg, p.h.T0);
  out.push({ title: "First Law, whole drone", rows: [
    row("stored", "Heat stored in parts", stored / 1000, fx(stored / 1000, 2), " kJ"),
    row("residual", "Energy residual", p.energyResidual, p.energyResidual.toExponential(1), " J"),
  ] });
  const gl = gradeLine(liveGrade(p));
  out.push({ title: "Engineering score if you landed now", rows: [row("score", gl.k, gl.v, gl.v, gl.u)] });
  return out;
}

// The energy-balance notes (H) for the hybrid drone, in the rates' medium:
// a few short lines, each a number from the model.
export function diveBalanceNotes(p) {
  const r = p.lastRates;
  if (!r) return [];
  const P = p.P, medium = r.medium ?? p.hMedium ?? p.medium, seal = p.cfg.R_seal;
  const wet = wetState(p, r);
  const lines = [];
  if (medium === "water") {
    const s = seaSide(p, r);
    lines.push(`Under water each motor is a torque source: <b>${fx(r.phase_current_A)} A</b> at ${Math.round(r.rpm)} rpm. Its heat is copper I²R plus the no-load loss, not 25 % of the power.`);
    lines.push(`The sea takes it off the can at h = <b>${int(r.motor_h_W_m2K)} W/m²K</b> (${s.motor.name}), through the potting's ${fx(seal, 2)} K/W. The sinks' fins: h = <b>${int(r.sink_h_W_m2K)} W/m²K</b> (${s.sink.name}).`);
  } else if (medium === "surface") {
    lines.push(`Floating, props clear: the motors are stopped in the air (h = ${fx(r.motor_h_W_m2K, 1)} W/m²K). The heat sinks in the end caps sit in the ${fx(p.cfg.sea.sea_temp, 0)} °C sea: h = <b>${int(r.sink_h_W_m2K)} W/m²K</b>.`);
  } else {
    if (r.throttle > 0 && r.branch_power_W > 0) lines.push(`Each motor gets ${(r.branch_power_W * P.esc.efficiency).toFixed(0)} W and wastes ${Math.round((1 - P.motor.efficiency) * 100)} %. Propeller wash at <b>${fx(r.induced_velocity_m_s)} m/s</b> carries it away, through the potting's ${fx(seal, 2)} K/W.`);
    else lines.push(`Motors stopped: only natural convection, through the potting's ${fx(seal, 2)} K/W.`);
    if (p.fansFitted) {
      const outlet = Number.isFinite(r.air_outlet_C) ? `${r.air_outlet_C.toFixed(1)} °C` : "no forced flow";
      lines.push(`Fans at <b>${Math.round(r.fan_speed * 100)} %</b> push ${(r.air_mass_flow_kg_s * 1000).toFixed(2)} g/s of air through each heat sink. Steady-flow balance: air leaves at <b>${outlet}</b>.`);
    } else {
      // (a sink still cool from the sea, under the air's temperature, takes heat in)
      const q = r.sink_rejection_W - (r.sink_latent_W ?? 0);
      lines.push(`No fans: natural convection only (h = ${fx(P.heatsink.h_natural)} W/m²K in ${fx(P.system.ambient_temp)} °C air). Each heat sink ${q >= 0 ? `sheds <b>${fx(q, 2)} W</b>` : `is cooler than the air and takes in <b>${fx(-q, 2)} W</b>`}.`);
    }
  }
  if (wet.wet && medium !== "water") lines.push(`Still wet: the film's evaporation takes <b>${fx(wet.latentW, 2)} W</b> of latent heat off the parts (wet-bulb ${fx(wet.wetBulb)} °C).`);
  if (r.battery_current_A > 0) lines.push(`Battery current ${fx(r.battery_current_A)} A gives I²R = ${fx(r.battery_heat_W, 2)} W.`);
  else lines.push("Battery current 0 A: no I²R heat.");
  return lines;
}

// ------------------------------------------------------------ a cut-out, explained
// What the results screen says after a thermal cut-out on the water level
// (screens.js whatHappened adds it after "Motor thermal cut-out at 80 °C,
// 2:41 into the flight: the motors stopped."). From the rates at the
// moment it tripped (failure.rates, ratesHybrid in that medium).
// null: nothing water-specific to say (the air text applies).
export function diveFailureDetail(p) {
  const f = p.failure;
  if (!f || f.kind !== "thermal" || !p.cfg || !f.rates) return null;
  const r = f.rates, medium = r.medium, cfg = p.cfg, P = p.P;
  const seal = cfg.R_seal, filled = sealResistanceOf("filled", cfg);
  const potting = `the ${cfg.refit.potting} potting's ${fx(seal, 2)} K/W`;
  if (f.component === "Motor" && medium === "water") {
    const hot = r.motor_rejection_W >= r.motor_heat_W;
    const advice = hot ? "It went under already hot: keep the air legs short."
      : cfg.refit.potting === "unfilled" ? `Ease off the stick, or use the standard filled potting (${fx(filled, 2)} K/W).`
        : "Ease off the stick: less thrust draws less current, and the heat goes as I².";
    return `Each motor drew ${fx(r.phase_current_A)} A at ${Math.round(r.rpm)} rpm and made ${fx(r.motor_heat_W, 0)} W of heat. The sea took ${fx(r.motor_rejection_W, 0)} W off the can (h = ${int(r.motor_h_W_m2K)} W/m²K) through ${potting}. ${advice}`;
  }
  if (f.component === "Motor") {
    const sp = Math.hypot(f.vel?.x ?? 0, f.vel?.z ?? 0);
    return `Each motor turned ${fx(r.motor_heat_W, 0)} W into heat at ${Math.round(r.throttle * 100)} % throttle; the propeller wash removed ${fx(r.motor_rejection_W, 0)} W through ${potting}. ${sp < 4 ? "Hovering is the hottest way to fly. " : ""}Keep the air legs short: under water the sea cools the motors.`;
  }
  if (f.component === "ESC" && medium === "water") {
    return `Each ESC made ${fx(r.esc_heat_W)} W (it grows as the current squared: ${fx(r.phase_current_A)} A) while its heat sink shed ${fx(r.sink_rejection_W)} W into the sea. Ease off the stick.`;
  }
  if (f.component === "ESC" && !p.fansFitted) {
    // the sinks' conductance at this temperature: still air vs the sea, from the model
    const Th = p.y[3];
    const sea = sinkConvectionWater(Th, 0, cfg.sea, P.system, P.heatsink).conductance;
    const air = P.heatsink.h_natural * sinkSurfaceArea(P.heatsink);
    return `Each ESC made ${fx(r.esc_heat_W)} W while its heat sink shed ${fx(r.sink_rejection_W)} W in still air: the sealed drone has no fans. Dive to cool: at this temperature the sea takes ${Math.round(sea / air)}× more heat off the fins.`;
  }
  return null;
}
const sealResistanceOf = (kit, cfg) => sealResistance(REFITS[kit], cfg.circuit);
