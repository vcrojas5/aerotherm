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

const num = (x, d) => (Number.isFinite(x) ? x.toFixed(d) : "");

export function flightCsv(drone, { mission = "", strategy = "" } = {}) {
  const lines = [
    `# AeroTherm flight export: ${mission}, cooling ${strategy}, start ${drone.T0} C. One row per second; *_J columns are cumulative.`,
    CSV_COLUMNS.join(","),
  ];
  for (const h of drone.history) {
    const y = h.y ?? [...h.temps, 0, 0, 0, 0];
    const r = h.rates ?? {};
    lines.push([
      num(h.t, 2), num(y[0], 4), num(y[1], 4), num(y[2], 4), num(y[3], 4),
      num(y[4], 1), num(y[5], 1), num(y[6], 3), num(y[7], 1),
      num(h.throttle, 4), num(h.fan, 4), num(h.soc * 100, 3), num(h.power, 2), num(r.current, 3),
      num(r.motorHeat, 3), num(r.escHeat, 3), num(r.batteryHeat, 3), num(h.payload, 2), num(h.ambient, 1),
      num(h.alt, 2), num(h.speed, 2), num(h.residual, 6),
    ].join(","));
  }
  return lines.join("\n") + "\n";
}

export function csvFilename(missionId, date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `aerotherm_${missionId}_${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}.csv`;
}
