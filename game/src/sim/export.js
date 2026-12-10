// ============================================================
// Flight data export (CSV), one row per second of flight, with the
// same column names as the website's Flight Test export
// (live_engine.STATE_COLUMNS) plus the game's flight columns.
// ============================================================

export const CSV_COLUMNS = [
  "time_s", "battery_C", "esc_C", "motor_C", "sink_C",
  "battery_energy_used_J", "shaft_energy_J", "cooling_energy_J", "rejected_heat_J",
  "throttle", "fan_speed", "soc_percent", "terminal_power_W", "battery_current_A",
  "motor_heat_W", "esc_heat_W", "battery_heat_W", "payload_kg", "ambient_C",
  "altitude_m", "speed_m_s", "energy_residual_J",
];

// The water level adds its own columns (the hybrid drone, aquatic.js):
//   medium           air / water / surface: the medium of the row's rates
//   depth_m          below the surface (0 out of the water)
//   sea_temp_C       the sea (W3)
//   thrust_N         thrust per motor (the air table's at that throttle, or
//                    the swim's demand under water)
//   phase_current_A  motor phase current (water only: blank in the air,
//                    where her model has no circuit)
//   rpm              prop speed
//   film_g           seawater film on each motor (W16)
//   tank_ml          water in the ballast tank
//   net_buoyancy_N   buoyancy minus weight in water (+ floats up)
//   latent_W         heat taken by the film's evaporation, whole drone
// and in water or floating, where her throttle table does not apply,
// throttle is blank (not 0), and ambient_C is the sea's temperature.
// A drone with no fans (the sealed refit) leaves fan_speed blank.
export const DIVE_CSV_COLUMNS = [
  ...CSV_COLUMNS,
  "medium", "depth_m", "sea_temp_C", "thrust_N", "phase_current_A", "rpm",
  "film_g", "tank_ml", "net_buoyancy_N", "latent_W",
];

const num = (x, d) => (Number.isFinite(x) ? x.toFixed(d) : "");

export function flightCsv(drone, { mission = "", strategy = "" } = {}) {
  const dive = !!drone.sea;
  const lines = [
    `# AeroTherm flight export: ${mission}, ${dive ? `refit ${drone.refitName}${drone.fansFitted ? `, fans ${strategy}` : " (no fans)"}, sea ${drone.sea.sea_temp} C` : `cooling ${strategy}`}, start ${drone.T0} C. One row per second; *_J columns are cumulative.`,
    (dive ? DIVE_CSV_COLUMNS : CSV_COLUMNS).join(","),
  ];
  for (const h of drone.history) {
    const y = h.y ?? [...h.temps, 0, 0, 0, 0];
    const r = h.rates ?? {};
    const w = dive ? h.dive ?? {} : null;
    const wet = dive && (w.medium ?? h.medium) !== "air";
    const row = [
      num(h.t, 2), num(y[0], 4), num(y[1], 4), num(y[2], 4), num(y[3], 4),
      num(y[4], 1), num(y[5], 1), num(y[6], 3), num(y[7], 1),
      wet ? "" : num(h.throttle, 4), dive && !drone.fansFitted ? "" : num(h.fan, 4), num(h.soc * 100, 3), num(h.power, 2), num(r.current, 3),
      num(r.motorHeat, 3), num(r.escHeat, 3), num(r.batteryHeat, 3), num(h.payload, 2), num(wet ? drone.sea.sea_temp : h.ambient, 1),
      num(h.alt, 2), num(h.speed, 2), num(h.residual, 6),
    ];
    if (dive) {
      row.push(
        w.medium ?? h.medium ?? "", num(h.depth, 2), num(drone.sea.sea_temp, 1), num(w.thrust, 3), (w.medium ?? h.medium) === "water" ? num(w.phaseI, 3) : "", num(w.rpm, 1),
        num((y[8] ?? 0) * 1000, 4), num((h.fill ?? 0) * drone.refit.tank_volume * 1e6, 1), num(w.net, 3), num(w.latent, 3),
      );
    }
    lines.push(row.join(","));
  }
  return lines.join("\n") + "\n";
}

export function csvFilename(missionId, date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `aerotherm_${missionId}_${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}.csv`;
}

// The Murre Sprint's race (sim/murreRace.js MurreRace history): one row per
// thermal step (0.1 s), the same names as the flight export where the
// quantity is the same. murre_m: where the bird was (at `birdSpeed`).
export const RACE_CSV_COLUMNS = [
  "time_s", "distance_m", "murre_m", "speed_m_s", "thrust_N", "phase_current_A",
  "terminal_power_W", "battery_current_A", "heat_W", "battery_C", "esc_C", "motor_C", "sink_C", "battery_energy_used_J",
];
export function raceCsv(race, { label = "", birdSpeed = 1.6, distance = 50 } = {}) {
  const lines = [
    `# AeroTherm Murre Sprint export: ${label}, sea ${race.sea.sea_temp} C, ${distance} m lane. One row per 0.1 s; battery_energy_used_J is cumulative; thrust_N and phase_current_A are per motor.`,
    RACE_CSV_COLUMNS.join(","),
  ];
  for (const h of race.history) {
    lines.push([
      num(h.t, 2), num(Math.min(h.d, distance), 3), num(Math.min(distance, birdSpeed * h.t), 3), num(h.speed, 3), num(h.thrust, 3), num(h.phaseA, 3),
      num(h.power, 2), num(h.current, 3), num(h.heat, 2), num(h.temps[0], 4), num(h.temps[1], 4), num(h.temps[2], 4), num(h.temps[3], 4), num(h.energy, 1),
    ].join(","));
  }
  return lines.join("\n") + "\n";
}
