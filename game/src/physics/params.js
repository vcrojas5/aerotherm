// ============================================================
// AeroTherm game: physical parameters
//
// A line-for-line mirror of parameters.py (Victoria Rojas,
// AME 310, Fall 2026). Every value and source ID (S#) below is
// copied from that file; parameters.py remains the reference.
//
// Units: SI (m, kg, s, W, J) and degrees Celsius.
// test/parity.test.js checks these values and the derived
// properties against the Python originals.
// ============================================================

// ------------------------------------------------------------
// 1. Manufacturer motor performance data
// Source S1: T-Motor MN4014 KV400, 22.2 V, 15 x 5 CF propeller
// ------------------------------------------------------------

export const THROTTLE_DATA = [0.50, 0.65, 0.75, 0.85, 1.00];
export const CURRENT_DATA = [5.7, 9.1, 12.0, 15.8, 18.7];            // A per branch
export const POWER_DATA = [126.54, 202.02, 266.40, 350.76, 415.14];  // W per branch
export const THRUST_DATA = [1.250, 1.630, 1.950, 2.370, 2.620];      // kgf per motor
export const RPM_DATA = [4500, 5200, 5800, 6400, 6700];              // rpm

export const THROTTLE_MIN = THROTTLE_DATA[0];
export const THROTTLE_MAX = THROTTLE_DATA[THROTTLE_DATA.length - 1];

// ------------------------------------------------------------
// 2. System and environment
// ------------------------------------------------------------

export function makeSystem(overrides = {}) {
  return {
    n_motors: 4,
    n_escs: 4,
    n_fans: 4,
    n_heatsinks: 4,
    gravity: 9.81,
    newtons_per_kgf: 9.80665,
    air_density: 1.184,
    air_cp: 1005.0,
    air_mu: 1.85e-5,
    air_k: 0.0263,
    air_prandtl: 0.71,
    ambient_temp: 25.0,
    initial_temp: 25.0,
    frame_mass: 0.689,            // S14
    motor_installed_mass: 0.171,  // S1
    propeller_mass: 0.021,        // S13
    avionics_mass: 0.250,
    wiring_mass: 0.150,
    mounting_mass: 0.200,
    payload_mass: 2.000,
    wheelbase: 0.650,             // S14
    propeller_diameter: 0.381,    // S1/S13
    propeller_pitch: 0.127,       // S1/S13
    ...overrides,
  };
}

export const propellerDiskArea = (sys) => Math.PI * sys.propeller_diameter ** 2 / 4.0;

// ------------------------------------------------------------
// 3. Battery: Tattu 6S 10000 mAh (S3, S7)
// ------------------------------------------------------------

export function makeBattery(overrides = {}) {
  return {
    voltage: 22.2,
    capacity: 10.0,         // Ah
    mass: 1.36,
    cells: 6,
    discharge_rating: 30.0,
    length: 0.177,
    width: 0.066,
    height: 0.058,
    cp: 1100.0,             // S5, S8
    resistance: 0.012,      // ohm, whole pack (assumed)
    temp_limit: 55.0,
    initial_soc: 1.0,
    minimum_soc: 0.20,
    h_natural: 5.0,
    ...overrides,
  };
}

export const batteryEnergyJ = (b) => b.voltage * b.capacity * 3600.0;
export const batteryCapacitance = (b) => b.mass * b.cp;
export const batterySurfaceArea = (b) =>
  2.0 * (b.length * b.width + b.length * b.height + b.width * b.height);

// ------------------------------------------------------------
// 4. Motor: T-Motor MN4014 KV400 (S1)
// ------------------------------------------------------------

export function makeMotor(overrides = {}) {
  return {
    mass: 0.150,
    diameter: 0.0447,
    height: 0.0345,
    kv: 400.0,
    cp: 500.0,
    efficiency: 0.75,       // S9, assumed baseline
    temp_limit: 80.0,
    h_natural: 8.0,
    local_airflow_factor: 1.0,
    convection_model: "rotating",
    ...overrides,
  };
}

export const motorCapacitance = (m) => m.mass * m.cp;
export const motorSurfaceArea = (m) =>
  Math.PI * m.diameter * m.height + Math.PI * m.diameter ** 2 / 2.0;

// ------------------------------------------------------------
// 5. ESC: T-Motor AIR 40A (S6, S11), Bergquist pad (S12)
// ------------------------------------------------------------

export function makeEsc(overrides = {}) {
  return {
    rated_current: 40.0,
    mass: 0.026,
    cp: 800.0,
    efficiency: 0.97,       // S9, S10
    temp_limit: 85.0,
    interface_conductivity: 3.0,
    interface_thickness: 0.0006,
    interface_length: 0.020,
    interface_width: 0.020,
    ...overrides,
  };
}

export const escCapacitance = (e) => e.mass * e.cp;
export const escContactResistance = (e) =>
  e.interface_thickness / (e.interface_conductivity * e.interface_length * e.interface_width);

// ------------------------------------------------------------
// 6. Cooling fan: Noctua NF-A4x20 5V PWM (S4)
// ------------------------------------------------------------

export function makeFan(overrides = {}) {
  return {
    voltage: 5.0,
    max_rpm: 5000.0,
    max_flow_m3h: 9.4,
    rated_power: 0.42,
    max_power: 0.50,
    max_pressure: 2.26 * 9.80665,
    mass: 0.020,
    length: 0.040,
    width: 0.040,
    thickness: 0.020,
    airflow_factor: 0.70,
    converter_efficiency: 0.90,
    ...overrides,
  };
}

export const fanInstalledMaxFlow = (f) => f.airflow_factor * (f.max_flow_m3h / 3600.0);

// ------------------------------------------------------------
// 7. Aluminum heat sink
// ------------------------------------------------------------

export function makeHeatsink(overrides = {}) {
  return {
    length: 0.040,
    width: 0.040,
    base_thickness: 0.003,
    n_fins: 8,
    fin_height: 0.015,
    fin_thickness: 0.001,
    density: 2700.0,
    cp: 900.0,
    conductivity: 205.0,
    h_natural: 5.0,
    ...overrides,
  };
}

export function sinkVolume(h) {
  return h.length * h.width * h.base_thickness + h.n_fins * h.length * h.fin_height * h.fin_thickness;
}
export const sinkMass = (h) => h.density * sinkVolume(h);
export const sinkCapacitance = (h) => sinkMass(h) * h.cp;

export function sinkSurfaceArea(h) {
  const exposedBase = h.length * h.width - h.n_fins * h.length * h.fin_thickness;
  const baseEdges = 2.0 * (h.length + h.width) * h.base_thickness;
  const finSides = 2.0 * h.n_fins * h.length * h.fin_height;
  const finEnds = 2.0 * h.n_fins * h.fin_thickness * h.fin_height;
  const finTips = h.n_fins * h.length * h.fin_thickness;
  return exposedBase + baseEdges + finSides + finEnds + finTips;
}

export function sinkFinSpacing(h) {
  if (h.n_fins < 2) throw new Error("At least two fins are required.");
  const spacing = (h.width - h.n_fins * h.fin_thickness) / (h.n_fins - 1);
  if (spacing <= 0) throw new Error("Invalid heat sink geometry.");
  return spacing;
}

export const sinkFlowArea = (h) => (h.n_fins - 1) * sinkFinSpacing(h) * h.fin_height;

export function sinkHydraulicDiameter(h) {
  const s = sinkFinSpacing(h);
  return (2.0 * s * h.fin_height) / (s + h.fin_height);
}

// ------------------------------------------------------------
// 9. Aircraft mass budget (mirrors aircraft_mass in parameters.py)
// ------------------------------------------------------------

export function aircraftMass(P, includePayload = true) {
  const { system: s, battery: b, esc: e, fan: f, heatsink: h } = P;
  let mass =
    s.frame_mass +
    b.mass +
    s.n_motors * s.motor_installed_mass +
    s.n_escs * e.mass +
    s.n_motors * s.propeller_mass +
    s.n_fans * f.mass +
    s.n_heatsinks * sinkMass(h) +
    s.avionics_mass +
    s.wiring_mass +
    s.mounting_mass;
  if (includePayload) mass += s.payload_mass;
  return mass;
}

// ------------------------------------------------------------
// Bundle of every parameter group, the unit the model consumes.
// ------------------------------------------------------------

export function makeParams(overrides = {}) {
  return {
    system: makeSystem(overrides.system),
    battery: makeBattery(overrides.battery),
    motor: makeMotor(overrides.motor),
    esc: makeEsc(overrides.esc),
    fan: makeFan(overrides.fan),
    heatsink: makeHeatsink(overrides.heatsink),
  };
}
