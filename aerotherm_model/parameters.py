
"""
AME 310 - Fall 2026
Victoria Rojas

Thermodynamic Modeling and Optimization of UAV
Thermal Management Systems Under Variable Flight Conditions

File: parameters.py

Purpose:
    Define the physical system, reference hardware,
    manufacturer performance data, material properties,
    modeling assumptions, and baseline flight conditions.

    All calculations use SI units unless otherwise specified.

Revision History:
    Date          Description
    --------------------------------------------------------
    2026-11-25    Initial research-based parameter definition
"""

from dataclasses import dataclass
import numpy as np


# ============================================================
# 1. MANUFACTURER MOTOR PERFORMANCE DATA
# ============================================================

# Source S1:
# T-Motor MN4014 KV400
# Supply voltage: 22.2 V
# Propeller: T-Motor 15 x 5 CF
#
# Electrical power is provisionally interpreted as the
# DC input to one ESC-motor propulsion branch.

THROTTLE_DATA = np.array([
    0.50, 0.65, 0.75, 0.85, 1.00
])

CURRENT_DATA = np.array([
    5.7, 9.1, 12.0, 15.8, 18.7
])  # A per branch

POWER_DATA = np.array([
    126.54, 202.02, 266.40, 350.76, 415.14
])  # W per branch

THRUST_DATA = np.array([
    1.250, 1.630, 1.950, 2.370, 2.620
])  # kgf per motor

RPM_DATA = np.array([
    4500, 5200, 5800, 6400, 6700
])  # rpm

# Manufacturer thermal comparison point.
# Ambient temperature and detailed test conditions unknown.

REFERENCE_MOTOR_TEMP = 46.0       # deg C
REFERENCE_TEST_DURATION = 600.0  # s
REFERENCE_TEST_THROTTLE = 1.0


# ============================================================
# 2. SYSTEM AND ENVIRONMENTAL PARAMETERS
# ============================================================

@dataclass
class SystemParameters:

    # Reference quadcopter configuration

    n_motors: int = 4
    n_escs: int = 4
    n_fans: int = 4
    n_heatsinks: int = 4

    # Physical constants

    gravity: float = 9.81        # m/s^2
    newtons_per_kgf: float = 9.80665

    # Approximate air properties at 25 deg C

    air_density: float = 1.184  # kg/m^3
    air_cp: float = 1005.0      # J/(kg K)
    air_mu: float = 1.85e-5     # Pa s
    air_k: float = 0.0263       # W/(m K)
    air_prandtl: float = 0.71

    # Baseline environmental conditions

    ambient_temp: float = 25.0  # deg C
    initial_temp: float = 25.0  # deg C

    # Aircraft mass budget

    frame_mass: float = 0.689          # kg, S14
    motor_installed_mass: float = 0.171  # kg, S1
    propeller_mass: float = 0.021      # kg, S13

    # Assumed installation allowances

    avionics_mass: float = 0.250       # kg
    wiring_mass: float = 0.150         # kg
    mounting_mass: float = 0.200       # kg
    payload_mass: float = 2.000        # kg

    # Representative aircraft geometry

    wheelbase: float = 0.650           # m, S14
    propeller_diameter: float = 0.381  # m, S1/S13
    propeller_pitch: float = 0.127     # m, S1/S13

    @property
    def propeller_disk_area(self):
        """Swept area of one propeller [m^2]."""

        return np.pi * self.propeller_diameter**2 / 4.0


# ============================================================
# 3. BATTERY PARAMETERS
# ============================================================

@dataclass
class BatteryParameters:

    # Reference battery:
    # Tattu 6S 10 Ah LiPo
    # Grepow model TAA100006S30AX
    # Sources S3 and S7

    voltage: float = 22.2       # V
    capacity: float = 10.0      # Ah
    mass: float = 1.36          # kg
    cells: int = 6
    discharge_rating: float = 30.0  # C-rate

    # Manufacturer dimensions, S7

    length: float = 0.177       # m
    width: float = 0.066        # m
    height: float = 0.058       # m

    # Literature-based estimate, S5 and S8

    cp: float = 1100.0          # J/(kg K)

    # Preliminary engineering assumptions

    resistance: float = 0.012  # ohm, whole pack
    temp_limit: float = 55.0    # deg C
    initial_soc: float = 1.0
    minimum_soc: float = 0.20

    h_natural: float = 5.0      # W/(m^2 K)

    @property
    def energy_wh(self):
        """Nominal stored electrical energy [Wh]."""

        return self.voltage * self.capacity

    @property
    def energy_j(self):
        """Nominal stored electrical energy [J]."""

        return self.energy_wh * 3600.0

    @property
    def thermal_capacitance(self):
        """Lumped thermal capacitance [J/K]."""

        return self.mass * self.cp

    @property
    def surface_area(self):
        """Total geometric surface area [m^2]."""

        L = self.length
        W = self.width
        H = self.height

        return 2.0 * (L*W + L*H + W*H)

    @property
    def rated_discharge_current(self):
        """Nominal current implied by reported C-rating [A]."""

        return self.capacity * self.discharge_rating


# ============================================================
# 4. BRUSHLESS DC MOTOR PARAMETERS
# ============================================================

@dataclass
class MotorParameters:

    # T-Motor MN4014 KV400
    # Manufacturer specifications, S1
    #
    # Mass excludes external cables for thermal calculations.

    mass: float = 0.150         # kg
    diameter: float = 0.0447    # m
    height: float = 0.0345      # m
    kv: float = 400.0           # rpm/V

    # Effective thermal properties and operating assumptions

    cp: float = 500.0           # J/(kg K)

    # Literature-informed assumption, S9
    # Not measured for the selected motor.

    efficiency: float = 0.75

    # Assumed design threshold

    temp_limit: float = 80.0    # deg C

    # Natural-convection baseline

    h_natural: float = 8.0      # W/(m^2 K)

    # Effective local motor airflow relative to
    # ideal rotor-induced velocity.
    #
    # Preliminary assumption; investigate sensitivity.

    local_airflow_factor: float = 1.0

    # Motor convection model selection:
    # "cylinder" = Version 1, Churchill-Bernstein
    # "rotating" = Version 2, Saemi et al.

    convection_model: str = "rotating"


    @property
    def thermal_capacitance(self):
        """Motor thermal capacitance [J/K]."""

        return self.mass * self.cp

    @property
    def surface_area(self):
        """Simplified cylindrical surface area [m^2]."""

        D = self.diameter
        H = self.height

        lateral_area = np.pi * D * H
        end_area = np.pi * D**2 / 2.0

        return lateral_area + end_area


# ============================================================
# 5. ELECTRONIC SPEED CONTROLLER PARAMETERS
# ============================================================

@dataclass
class ESCParameters:

    # T-Motor AIR 40A 2-6S
    # Current rating: S6
    # Product mass: S11
    #
    # S2 is used for ESC operating principles only.

    rated_current: float = 40.0  # A
    mass: float = 0.026          # kg

    # Effective specific heat assumption

    cp: float = 800.0            # J/(kg K)

    # Literature-informed assumption, S9 and S10

    efficiency: float = 0.97

    # Assumed design threshold

    temp_limit: float = 85.0     # deg C

    # Thermal interface material, S12

    interface_conductivity: float = 3.0  # W/(m K)

    # Proposed interface geometry

    interface_thickness: float = 0.0006  # m
    interface_length: float = 0.020     # m
    interface_width: float = 0.020      # m

    @property
    def interface_area(self):
        """Nominal thermal interface area [m^2]."""

        return self.interface_length * self.interface_width

    @property
    def contact_resistance(self):
        """
        Nominal conductive interface resistance [K/W].

        Excludes additional contact and spreading resistance.
        """

        return (
            self.interface_thickness
            / (
                self.interface_conductivity
                * self.interface_area
            )
        )

    @property
    def thermal_capacitance(self):
        """ESC thermal capacitance [J/K]."""

        return self.mass * self.cp


# ============================================================
# 6. COOLING FAN PARAMETERS
# ============================================================

@dataclass
class FanParameters:

    # Noctua NF-A4x20 5V PWM
    # Manufacturer specifications, S4

    voltage: float = 5.0
    max_rpm: float = 5000.0

    max_flow_m3h: float = 9.4

    rated_power: float = 0.42   # W
    max_power: float = 0.50     # W

    max_pressure: float = 2.26 * 9.80665  # Pa

    mass: float = 0.020         # kg

    length: float = 0.040       # m
    width: float = 0.040        # m
    thickness: float = 0.020    # m

    # Installed performance assumptions

    airflow_factor: float = 0.70
    converter_efficiency: float = 0.90

    @property
    def max_flow_m3s(self):
        """Maximum free-air volumetric flow [m^3/s]."""

        return self.max_flow_m3h / 3600.0

    @property
    def installed_max_flow(self):
        """Estimated installed full-speed flow [m^3/s]."""

        return self.airflow_factor * self.max_flow_m3s


# ============================================================
# 7. ALUMINUM HEAT SINK PARAMETERS
# ============================================================

@dataclass
class HeatSinkParameters:

    # Proposed rectangular aluminum heat sink geometry

    length: float = 0.040        # m
    width: float = 0.040         # m
    base_thickness: float = 0.003  # m

    n_fins: int = 8
    fin_height: float = 0.015    # m
    fin_thickness: float = 0.001 # m

    # Nominal aluminum properties.
    # Final material grade and source pending.

    density: float = 2700.0      # kg/m^3
    cp: float = 900.0            # J/(kg K)
    conductivity: float = 205.0  # W/(m K)

    # Preliminary natural convection estimate

    h_natural: float = 5.0       # W/(m^2 K)

    @property
    def volume(self):
        """Total aluminum volume [m^3]."""

        base_volume = (
            self.length
            * self.width
            * self.base_thickness
        )

        fin_volume = (
            self.n_fins
            * self.length
            * self.fin_height
            * self.fin_thickness
        )

        return base_volume + fin_volume

    @property
    def mass(self):
        """Heat sink mass [kg]."""

        return self.density * self.volume

    @property
    def thermal_capacitance(self):
        """Heat sink thermal capacitance [J/K]."""

        return self.mass * self.cp

    @property
    def surface_area(self):
        """
        Exposed geometric cooling area [m^2].

        Includes exposed top base surface, base edges,
        fin sides, fin ends, and fin tips.

        Excludes the bottom mounting surface.
        """

        exposed_base = (
            self.length * self.width
            - self.n_fins
            * self.length
            * self.fin_thickness
        )

        base_edges = (
            2.0
            * (self.length + self.width)
            * self.base_thickness
        )

        fin_sides = (
            2.0
            * self.n_fins
            * self.length
            * self.fin_height
        )

        fin_ends = (
            2.0
            * self.n_fins
            * self.fin_thickness
            * self.fin_height
        )

        fin_tips = (
            self.n_fins
            * self.length
            * self.fin_thickness
        )

        return (
            exposed_base
            + base_edges
            + fin_sides
            + fin_ends
            + fin_tips
        )

    @property
    def fin_spacing(self):
        """
        Clear spacing between adjacent fins [m].

        Assumes equal spacing and outer fins located
        at the base edges.
        """

        if self.n_fins < 2:
            raise ValueError("At least two fins are required.")

        spacing = (
            self.width
            - self.n_fins * self.fin_thickness
        ) / (self.n_fins - 1)

        if spacing <= 0:
            raise ValueError("Invalid heat sink geometry.")

        return spacing

    @property
    def flow_area(self):
        """Combined open fin-passage area [m^2]."""

        return (
            (self.n_fins - 1)
            * self.fin_spacing
            * self.fin_height
        )

    @property
    def hydraulic_diameter(self):
        """
        Equivalent rectangular-channel hydraulic diameter [m].

        Preliminary enclosed-channel approximation.
        """

        s = self.fin_spacing
        H = self.fin_height

        return 2.0 * s * H / (s + H)


# ============================================================
# 8. CREATE DEFAULT PARAMETER OBJECTS
# ============================================================

SYSTEM = SystemParameters()
BATTERY = BatteryParameters()
MOTOR = MotorParameters()
ESC = ESCParameters()
FAN = FanParameters()
HEATSINK = HeatSinkParameters()


# ============================================================
# 9. AIRCRAFT MASS AND STATIC PERFORMANCE
# ============================================================

def aircraft_mass(
    system=SYSTEM,
    battery=BATTERY,
    esc=ESC,
    fan=FAN,
    heatsink=HEATSINK,
    include_payload=True
):
    """
    Calculate total conceptual aircraft mass [kg].

    Includes component masses and installation allowances.
    """

    mass = (
        system.frame_mass
        + battery.mass
        + system.n_motors * system.motor_installed_mass
        + system.n_escs * esc.mass
        + system.n_motors * system.propeller_mass
        + system.n_fans * fan.mass
        + system.n_heatsinks * heatsink.mass
        + system.avionics_mass
        + system.wiring_mass
        + system.mounting_mass
    )

    if include_payload:
        mass += system.payload_mass

    return mass


def hover_thrust_per_motor(system=SYSTEM):
    """Required static hover thrust per motor [N]."""

    total_mass = aircraft_mass(system=system)

    return total_mass * system.gravity / system.n_motors


def estimate_hover_throttle(system=SYSTEM):
    """
    Estimate hover throttle using linear interpolation.

    Valid only within the published static thrust range.
    Extrapolation is not permitted.
    """

    required_thrust_kgf = (
        hover_thrust_per_motor(system)
        / system.newtons_per_kgf
    )

    if not (
        THRUST_DATA[0]
        <= required_thrust_kgf
        <= THRUST_DATA[-1]
    ):
        raise ValueError(
            "Required hover thrust is outside "
            "the manufacturer data range."
        )

    return float(
        np.interp(
            required_thrust_kgf,
            THRUST_DATA,
            THROTTLE_DATA
        )
    )


def thrust_to_weight_ratio(system=SYSTEM):
    """Maximum published static thrust-to-weight ratio."""

    maximum_thrust = (
        system.n_motors
        * THRUST_DATA[-1]
        * system.newtons_per_kgf
    )

    aircraft_weight = (
        aircraft_mass(system=system)
        * system.gravity
    )

    return maximum_thrust / aircraft_weight


# ============================================================
# 10. BASELINE FLIGHT PROFILE
# ============================================================

# Format:
# (flight phase, duration [s], throttle fraction)
#
# Prescribed thermal loading scenario.
# Not a validated aircraft trajectory.
# Payload remains constant throughout the mission.

FLIGHT_PROFILE = [
    ("Takeoff", 30.0, 0.85),
    ("Outbound", 210.0, 0.65),
    ("Stationary hover", 60.0, 0.57),
    ("Return", 270.0, 0.65),
    ("Landing", 30.0, 0.50)
]

BASELINE_DURATION = sum(
    phase[1] for phase in FLIGHT_PROFILE
)


# ============================================================
# 11. SENSITIVITY ANALYSIS PARAMETERS
# ============================================================

# Format: (lower bound, baseline, upper bound)
#
# Proposed engineering investigation ranges.
# Not experimentally measured uncertainty intervals.

SENSITIVITY_RANGES = {

    "motor_efficiency": (0.60, 0.75, 0.90),

    "esc_efficiency": (0.90, 0.97, 0.99),

    "battery_resistance": (0.006, 0.012, 0.024),

    "battery_cp": (900.0, 1100.0, 1300.0),

    "motor_cp": (400.0, 500.0, 700.0),

    "esc_cp": (600.0, 800.0, 1000.0),

    "contact_resistance": (0.25, 0.50, 1.00),

    "fan_airflow_factor": (0.40, 0.70, 1.00),

    "converter_efficiency": (0.85, 0.90, 0.95),

    "motor_local_airflow_factor": (0.25, 1.00, 2.00)
}


# ============================================================
# 12. PARAMETER CONSISTENCY CHECKS
# ============================================================

def verify_parameters():
    """
    Check basic physical and numerical consistency.

    These checks verify parameter definitions only.
    They do not constitute experimental model validation.
    """

    assert len(THROTTLE_DATA) == len(CURRENT_DATA)
    assert len(THROTTLE_DATA) == len(POWER_DATA)
    assert len(THROTTLE_DATA) == len(THRUST_DATA)
    assert len(THROTTLE_DATA) == len(RPM_DATA)

    assert np.all(np.diff(THROTTLE_DATA) > 0)
    assert np.all(np.diff(THRUST_DATA) > 0)

    assert np.allclose(
        BATTERY.voltage * CURRENT_DATA,
        POWER_DATA
    )

    assert SYSTEM.n_motors == SYSTEM.n_escs
    assert SYSTEM.n_escs == SYSTEM.n_heatsinks
    assert SYSTEM.n_fans == SYSTEM.n_heatsinks

    assert 0 < MOTOR.efficiency <= 1
    assert 0 < ESC.efficiency <= 1
    assert 0 < FAN.converter_efficiency <= 1
    assert 0 < FAN.airflow_factor <= 1

    assert BATTERY.mass > 0
    assert MOTOR.mass > 0
    assert ESC.mass > 0
    assert HEATSINK.mass > 0

    assert BATTERY.cp > 0
    assert MOTOR.cp > 0
    assert ESC.cp > 0
    assert HEATSINK.cp > 0

    assert BATTERY.resistance > 0
    assert ESC.contact_resistance > 0

    assert 0 <= BATTERY.minimum_soc < BATTERY.initial_soc <= 1

    assert HEATSINK.fin_spacing > 0
    assert HEATSINK.flow_area > 0
    assert HEATSINK.hydraulic_diameter > 0

    assert BASELINE_DURATION == 600.0

    for phase, duration, throttle in FLIGHT_PROFILE:

        assert duration > 0, f"Invalid duration: {phase}"

        assert (
            THROTTLE_DATA[0]
            <= throttle
            <= THROTTLE_DATA[-1]
        ), f"Throttle outside source data: {phase}"

    return True


# ============================================================
# 13. DISPLAY PARAMETER SUMMARY
# ============================================================

if __name__ == "__main__":

    verify_parameters()

    print("=" * 60)
    print("AME 310 - UAV THERMAL MANAGEMENT SYSTEM")
    print("REFERENCE SYSTEM PARAMETER SUMMARY")
    print("=" * 60)

    print("\n1. AIRCRAFT CONFIGURATION")

    print(f"Number of motors: {SYSTEM.n_motors}")
    print(f"Number of ESCs: {SYSTEM.n_escs}")
    print(f"Number of fans: {SYSTEM.n_fans}")
    print(f"Number of heat sinks: {SYSTEM.n_heatsinks}")

    print(
        f"Aircraft mass without payload: "
        f"{aircraft_mass(include_payload=False):.5f} kg"
    )

    print(
        f"Aircraft mass with payload: "
        f"{aircraft_mass():.5f} kg"
    )

    print(
        f"Required hover thrust per motor: "
        f"{hover_thrust_per_motor():.3f} N"
    )

    print(
        f"Estimated hover throttle: "
        f"{estimate_hover_throttle()*100:.2f}%"
    )

    print(
        f"Static thrust-to-weight ratio: "
        f"{thrust_to_weight_ratio():.3f}"
    )

    print("\n2. BATTERY")

    print(f"Nominal energy: {BATTERY.energy_wh:.2f} Wh")
    print(f"Nominal energy: {BATTERY.energy_j:.2f} J")

    print(
        f"Thermal capacitance: "
        f"{BATTERY.thermal_capacitance:.2f} J/K"
    )

    print(
        f"Surface area: "
        f"{BATTERY.surface_area:.6f} m^2"
    )

    print("\n3. MOTOR")

    print(f"Efficiency: {MOTOR.efficiency*100:.1f}%")

    print(
        f"Thermal capacitance: "
        f"{MOTOR.thermal_capacitance:.2f} J/K"
    )

    print(
        f"Surface area: "
        f"{MOTOR.surface_area:.6f} m^2"
    )

    print("\n4. ESC")

    print(f"Efficiency: {ESC.efficiency*100:.1f}%")

    print(
        f"Thermal capacitance: "
        f"{ESC.thermal_capacitance:.2f} J/K"
    )

    print(
        f"Nominal interface resistance: "
        f"{ESC.contact_resistance:.3f} K/W"
    )

    print("\n5. COOLING FAN")

    print(
        f"Maximum free airflow: "
        f"{FAN.max_flow_m3s:.8f} m^3/s"
    )

    print(
        f"Estimated installed airflow: "
        f"{FAN.installed_max_flow:.8f} m^3/s"
    )

    print("\n6. HEAT SINK")

    print(f"Mass: {HEATSINK.mass*1000:.2f} g")

    print(
        f"Thermal capacitance: "
        f"{HEATSINK.thermal_capacitance:.3f} J/K"
    )

    print(
        f"Surface area: "
        f"{HEATSINK.surface_area:.6f} m^2"
    )

    print(
        f"Fin spacing: "
        f"{HEATSINK.fin_spacing*1000:.3f} mm"
    )

    print(
        f"Flow area: "
        f"{HEATSINK.flow_area:.6f} m^2"
    )

    print(
        f"Hydraulic diameter: "
        f"{HEATSINK.hydraulic_diameter*1000:.3f} mm"
    )

    print("\n7. BASELINE FLIGHT PROFILE")

    for phase, duration, throttle in FLIGHT_PROFILE:

        print(
            f"{phase:20s} | "
            f"{duration:6.1f} s | "
            f"{throttle*100:5.1f}% throttle"
        )

    print(f"\nTotal duration: {BASELINE_DURATION:.0f} s")

    print("\n" + "=" * 60)
    print("All parameter consistency checks passed.")
    print("Parameter initialization successful.")
    print("=" * 60)
