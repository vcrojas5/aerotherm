"""
AME 310 - Fall 2026
Victoria Rojas

Thermodynamic Modeling and Optimization of UAV
Thermal Management Systems Under Variable Flight Conditions

File: aquatic.py

Purpose:
    Hybrid air -> water -> air extension of the validated thermal
    model, as specified in docs/aquatic_model.md (the contract; every
    section number below refers to it).

    model.py and parameters.py are imported read-only and are not
    modified. In every air leg the engine of record (model.rates) is
    called unchanged; the refit only adds terms around it (W1):

        - a potting resistance in series with her motor conductance,
        - the battery path through a sealed hull,
        - the fans removed (her passive heat-sink branch),
        - an evaporating seawater film after a wet exit.

    In water the S1 throttle table no longer applies, so the branch is
    driven by a thrust demand (thrust -> rpm, torque, phase current)
    and its losses by a continuity-calibrated equivalent circuit (§4.5).

State vector (model.simulate's y[0..7] unchanged, two states added):

    y[0] battery temperature              [deg C]
    y[1] ESC temperature                  [deg C]
    y[2] motor temperature                [deg C]
    y[3] heat sink temperature            [deg C]
    y[4] battery energy depleted          [J]
    y[5] shaft work                       [J]
    y[6] cooling (fan) energy             [J]
    y[7] heat rejected to the surroundings, latent heat included [J]
    y[8] seawater film on one motor       [kg]
    y[9] seawater film on one heat sink   [kg]

Inputs per medium (rates_hybrid's op, a segment's input):

    "air"      a throttle (her S1 table, 0.50-1.00), MOTORS_STOPPED, or
               AirInput(throttle, air_temp, rh, pump): the air around the
               drone for this step (a cave's air pocket, W3) and the
               ballast pump's running fraction (W17)
    "water"    WaterInput(thrust, speed, depth, pump)
    "surface"  None or SurfaceInput(pump, air_temp, rh)

Assumptions W1-W18 are listed in docs/aquatic_model.md §9 and cited
where they are used ("W#"). Two apply everywhere: her air properties
at 25 C are kept even in Dubai (W14), and there is no solar load and
no avionics or hotel load, as in her model (W15).
Units: SI and deg C, as in parameters.py.

Revision History:
    Date          Description
    --------------------------------------------------------
    2026-12-03    Implementation of the aquatic specification
    2026-12-03    Motors stopped in the air, per-step air conditions
                  (cave air pocket), ballast pump power (W17) and
                  potting heat capacity (W18)
"""

import math
from dataclasses import astuple, dataclass, replace
from functools import lru_cache

import numpy as np
import pandas as pd
from scipy.integrate import solve_ivp

from aerotherm_model import model
from aerotherm_model.model import CoolingControl, rotating_motor_convection, heatsink_cooling
from aerotherm_model.parameters import (
    SYSTEM,
    BATTERY,
    MOTOR,
    ESC,
    FAN,
    HEATSINK,
    THROTTLE_DATA,
    POWER_DATA,
    THRUST_DATA,
    RPM_DATA,
    aircraft_mass,
)

MEDIA = ("air", "water", "surface")

R_VAPOUR = 461.5         # J/(kg K), water vapour
D_AB_AIR = 2.6e-5        # m^2/s, water vapour in air at 298 K [A10, Table A.8]
PASSIVE = CoolingControl(mode="passive", speed=0.0)

# Motors stopped in the air (throttle exactly 0): zero electrical power,
# thrust and rpm, so her equations reduce to natural convection on the
# motor (h_natural) and her fan branch alone. The same value and meaning
# as thermal.js MOTORS_STOPPED in the game (a drone parked on a pad, or
# bobbing up out of the water with no thrust). model.propulsion refuses
# throttle 0 (no extrapolation), so these rates are built here from her
# own component functions (_her_rates_stopped).
MOTORS_STOPPED = 0.0

# Dubai International Airport, August mean daily maximum [A22]
DUBAI_AIR_TEMP = 41.9    # deg C


# ============================================================
# 1. ENVIRONMENT AND CONFIGURATION
# ============================================================

@dataclass(frozen=True)
class SeaParameters:
    """
    The water and the humidity of the air above it (§2).

    The AIR temperature is not here: it stays her engine's input,
    system.ambient_temp (use dubai_system() for the level), so the
    air path is model.rates itself (W1).
    """

    sea_temp: float = 33.0           # deg C, uniform with depth (W3)
    salinity: float = 40.0           # g/kg (W2)
    dew_point: float = 27.2          # deg C, Dubai August [A22]
    p_atm: float = 101325.0          # Pa
    vapour_pressure_ratio: float = 0.98   # p_v,sw / p_v,w at 40 g/kg [A8]


DUBAI = SeaParameters()
DUBAI_FEBRUARY = SeaParameters(sea_temp=21.0)   # off-season check (§2.2)


def dubai_system(air_temp=DUBAI_AIR_TEMP, system=SYSTEM):
    """Her SystemParameters at the Dubai air temperature, drone heat-soaked
    (initial = ambient, the live_engine.FlightTest convention, §2.1)."""
    return replace(system, ambient_temp=air_temp, initial_temp=air_temp)


@dataclass(frozen=True)
class MotorCircuitParameters:
    """
    Equivalent circuit of the T-Motor MN4014 KV400 for the water path
    (§4.4-4.5) [A15 = S1], and the propeller uncertainty factor (W4).
    """

    resistance: float = 0.067            # ohm, phase resistance at 25 C [A15]
    no_load_current: float = 1.3         # A at 10 V [A15], constant with speed (W5)
    temp_coefficient: float = 0.00393    # 1/K, annealed copper [A31]
    reference_temp: float = 25.0         # deg C
    max_current: float = 30.0            # A continuous [A15]
    pole_pairs: int = 12                 # 18N24P [A15]
    stator_diameter: float = 0.040       # m [A15]
    stator_height: float = 0.014         # m [A15]
    ct_factor: float = 1.0               # k_CT in [0.73, 1] (W4) [A1]
    calibrated: bool = True              # k_cal from continuity (W5); False: datasheet only
    j_zero: float = 0.40                 # advance ratio of zero thrust, 15x5 prop (W19) [A37]
    cq_drop: float = 0.55                # fraction of C_Q lost at j_zero (W19) [A37]


CIRCUIT = MotorCircuitParameters()


@dataclass(frozen=True)
class RefitParameters:
    """
    The waterproof refit (§5.1, §8). NONE is her drone unchanged.

    potting   "filled" (R1a, k 1.0 [A18]) | "unfilled" (R1b, k 0.2 [A19]) | "none"
    fans      False: R2, sealed ESC box, fans removed (her passive branch)
              True:  R2b IP68 fans kept (her forced-air path); stopped in water
    hull      "acrylic" (R3a) | "aluminium" (R3b) | "none" (her open drone)
    ballast   R4 piston tank fitted
    pod       the 2 kg payload, a sealed 2.367 L rescue pod, is carried
    film_thickness  water left on the motors and sinks after a wet exit (W16)
    pump_power      the ballast pump's draw while it runs (W17)
    potting_cp      the epoxy's specific heat: the potting is part of the motor node (W18)
    """

    name: str = "refit"
    potting: str = "filled"
    potting_thickness: float = 0.0005      # m, estimate (W12)
    potting_k_filled: float = 1.0          # W/(m K) [A18]
    potting_k_unfilled: float = 0.2        # W/(m K) [A19]
    potting_mass_per_motor: float = 0.010  # kg, 5 cm^3 at 2.0 g/cm^3 (estimate)
    potting_cp: float = 1100.0             # J/(kg K), epoxy, cited range 907-1400 [A35, A36] (W18)
    fans: bool = False
    hull: str = "acrylic"
    hull_od: float = 0.1143                # m [A17]
    hull_id: float = 0.1016                # m [A17]
    hull_length: float = 0.300             # m [A17]
    flange_length: float = 0.027           # m, each end [A17]
    hull_k_acrylic: float = 0.19           # W/(m K) [A20]
    hull_k_aluminium: float = 167.0        # W/(m K) [A21]
    hull_tube_mass_acrylic: float = 0.746  # kg [A17]
    hull_tube_mass_aluminium: float = 1.006  # kg [A17]
    flange_mass: float = 0.107             # kg each, two [A17]
    end_cap_mass: float = 0.150            # kg, both caps with sink mounts (estimate)
    penetrator_mass: float = 0.060         # kg (estimate)
    ballast: bool = True
    tank_volume: float = 0.0004            # m^3, neutral at half full (§5.2)
    ballast_mass: float = 0.250            # kg, tank + pump + valve (estimate)
    pump_power: float = 6.0                # W while pumping, Loon's ballast pump [A1] (W17)
    pod: bool = True
    pod_volume: float = 0.002367           # m^3, closes neutral buoyancy (§5.2)
    film_thickness: float = 1.0e-4         # m (W16), range 0.05-0.2 mm
    film_density: float = 1000.0           # kg/m^3, nominal (W16)
    drive: str = "direct"                  # "direct": her props on the motors | "geared": R5b two-speed gearbox (W20)
    gear_ratio: float = 1.0                # water gear, motor turns per prop turn (W20)
    gear_eta_water: float = 1.0            # water gear's efficiency (W20) [A38]
    gear_eta_air: float = 1.0              # direct (air) path's efficiency (W20) [A38]
    gearbox_mass: float = 0.0              # kg per motor [A38]
    servo_mass: float = 0.0                # kg per unit, the swivel servo (estimate, W20)
    prop_diameter: float = 0.0             # m, water props scaled from her 15x5 at the same P/D (W21); 0: her props
    coaxial: bool = False                  # the Naviator layout (R9, W22): a second motor and prop under each arm
    kappa_int: float = 1.2818              # coaxial induced-power interference factor (W22) [A40], used when coaxial


REFIT = RefitParameters(name="refit, filled potting")
REFIT_UNFILLED = replace(REFIT, name="refit, unfilled potting", potting="unfilled")
REFIT_FANS = replace(REFIT, name="refit, IP68 fans kept", fans=True)
REFIT_ALUMINIUM = replace(REFIT, name="refit, aluminium hull", hull="aluminium")
# R5b: the two-speed gearbox drive (W20), on any kit: with_drive(kit, "geared")
GEARED = dict(drive="geared", gear_ratio=5.0, gear_eta_water=0.787, gear_eta_air=0.949,
              gearbox_mass=0.045, servo_mass=0.040)


def with_drive(refit, drive):
    """The kit with her props on the motors ("direct"), the R5b gearbox drive ("geared"), or the
    Naviator layout ("coaxial", W22: a second motor and prop under each arm; fly it with
    naviator_system(system), 8 of her branches)."""
    if drive == "direct":
        return replace(refit, drive="direct", gear_ratio=1.0, gear_eta_water=1.0, gear_eta_air=1.0,
                       gearbox_mass=0.0, servo_mass=0.0, coaxial=False)
    if drive in ("geared", "coaxial") and refit.hull == "none":
        raise ValueError("Her unchanged drone has no water drive.")
    if drive == "geared":
        return replace(refit, coaxial=False, **GEARED)
    if drive == "coaxial":
        return replace(refit, drive="coaxial", gear_ratio=1.0, gear_eta_water=1.0, gear_eta_air=1.0,
                       gearbox_mass=0.0, servo_mass=0.0, coaxial=True)
    raise ValueError(f"Unknown drive: {drive!r} (expected 'direct', 'geared' or 'coaxial')")


def naviator_system(system=SYSTEM):
    """Her system with 8 branches (W22): each arm carries two of her motor + prop + ESC + sink
    branches, one over the other (the Rutgers Naviator's X8). Her model's branches stay symmetric."""
    return replace(system, n_motors=8, n_escs=8, n_fans=8, n_heatsinks=8)


def induced_power_ideal(thrust, rho, D, speed=0.0):
    """Momentum theory, one rotor in axial flow (W22): T v_i with
    v_i = -V/2 + sqrt((V/2)^2 + T/(2 rho A)), A the disk [W]; at rest T^1.5/sqrt(2 rho A)."""
    if thrust <= 0:
        return 0.0
    A = math.pi * D**2 / 4
    V = max(0.0, speed)
    return thrust * (-V / 2 + math.sqrt((V / 2) ** 2 + thrust / (2 * rho * A)))


REFIT_GEARED = with_drive(replace(REFIT, name="refit, geared drive"), "geared")
REFIT_NAVIATOR = with_drive(replace(REFIT, name="refit, Naviator layout (8 rotors)"), "coaxial")


def water_prop_system(system=SYSTEM, refit=None):
    """The system as the water props see it (W21): her parameters with the
    water props' diameter, when the refit fits geometrically similar props
    of another size (same P/D, so the same C_T(J), C_Q(J) and J0). Her prop
    coefficients are still derived from her own 15x5 data at her diameter
    (coefficients(system)); only the size they are applied at changes."""
    if refit is None or not refit.prop_diameter:
        return system
    return replace(system, propeller_diameter=refit.prop_diameter)
NONE = RefitParameters(
    name="her drone, unchanged", potting="none", fans=True, hull="none",
    ballast=False, film_thickness=0.0,
)


@dataclass(frozen=True)
class WaterInput:
    """Per-motor thrust demand under water and the swim speed (§4.3-4.4)."""

    thrust: float = 0.0       # N per motor, magnitude
    speed: float = 0.0        # m/s through the water (sink forced flow)
    depth: float = 0.2        # m, prop depth (cavitation number only)
    pump: float = 0.0         # fraction of the step the ballast pump runs, 0-1 (W17)
    advance: float = None     # m/s of water into the props along their axis (W19); None: speed


@dataclass(frozen=True)
class AirInput:
    """
    An air step: her throttle (or MOTORS_STOPPED), the air around the
    drone, and the ballast pump.

    air_temp  deg C; None: system.ambient_temp (the open air, W1)
    rh        relative humidity 0-1 of that air; None: the sea's dew
              point (§2.1). A cave's air pocket: cave_air() (W3).
    pump      fraction of the step the ballast pump runs (W17)
    """

    throttle: float = MOTORS_STOPPED
    air_temp: float = None
    rh: float = None
    pump: float = 0.0


@dataclass(frozen=True)
class SurfaceInput:
    """Floating (§5.5): the pump, and the air the motors sit in (as AirInput)."""

    pump: float = 0.0
    air_temp: float = None
    rh: float = None


def cave_air(sea=None):
    """
    The air pocket of a flooded cave (W3): at the sea temperature and
    saturated, RH 100 % (closed over water at that temperature), so a
    wet part does not evaporate there: the wet-bulb equals the dry-bulb.
    Returns the air_temp and rh keywords of AirInput / SurfaceInput.
    """
    sea = DUBAI if sea is None else sea
    return dict(air_temp=sea.sea_temp, rh=1.0)


def swim(speed, depth=0.2, system=SYSTEM, sea=DUBAI, CdA=0.05):
    """Neutrally buoyant level swim: thrust per motor = drag / n (§4.3, W10)."""
    return WaterInput(drag_force(speed, sea, CdA) / system.n_motors, speed, depth)


# ============================================================
# 2. SEAWATER AND MOIST-AIR PROPERTIES (§2, W2)
# ============================================================
# Sharqawy, Lienhard & Zubair (2010) [A8], with the authors' corrections.
# t in deg C (T68 ~ T90 within 0.01 K here), S in g/kg.

def rho_seawater(t, S):
    """Density, Eq. (8), +-0.1 % [kg/m^3]."""
    s = S / 1000.0
    rw = 9.999e2 + 2.034e-2 * t - 6.162e-3 * t**2 + 2.261e-5 * t**3 - 4.657e-8 * t**4
    return rw + s * (8.020e2 - 2.001 * t + 1.677e-2 * t**2 - 3.060e-5 * t**3 - 1.613e-5 * s * t**2)


def cp_seawater(t, S):
    """Specific heat, Eq. (9), +-0.28 % [J/(kg K)]."""
    T = t + 273.15
    A = 5.328 - 9.76e-2 * S + 4.04e-4 * S**2
    B = -6.913e-3 + 7.351e-4 * S - 3.15e-6 * S**2
    C = 9.6e-6 - 1.927e-6 * S + 8.23e-9 * S**2
    D = 2.5e-9 + 1.666e-9 * S - 7.125e-12 * S**2
    return 1000.0 * (A + B * T + C * T**2 + D * T**3)


def k_seawater(t, S):
    """Thermal conductivity, Eq. (13), +-3 % [W/(m K)]."""
    T = t + 273.15
    lg = math.log10(240 + 0.0002 * S) + 0.434 * (2.3 - (343.5 + 0.037 * S) / T) * (
        1 - T / (647 + 0.03 * S)) ** 0.333
    return 10**lg / 1000.0


def mu_water(t):
    """Pure-water dynamic viscosity, Eq. (23) [Pa s]."""
    return 4.2844e-5 + 1.0 / (0.157 * (t + 64.993) ** 2 - 91.296)


def mu_seawater(t, S):
    """Seawater dynamic viscosity, Eq. (22), +-1.5 % [Pa s]."""
    s = S / 1000.0
    A = 1.541 + 1.998e-2 * t - 9.52e-5 * t**2
    B = 7.974 - 7.561e-2 * t + 4.724e-4 * t**2
    return mu_water(t) * (1 + A * s + B * s**2)


def beta_seawater(t, S, dt=0.01):
    """Volumetric expansion coefficient: central difference of Eq. (8) [1/K]."""
    return -(rho_seawater(t + dt, S) - rho_seawater(t - dt, S)) / (2 * dt) / rho_seawater(t, S)


def psat_water(t):
    """
    Saturation pressure of pure water [Pa], ASHRAE Fundamentals (2005)
    ch. 6 [A9]. Full coefficients: Sharqawy Eq. (53) prints
    a3 = -4.846e-2, a transposition of -4.8640239e-2 (+5 % at 25 C).
    """
    T = t + 273.15
    a1, a2, a3 = -5.8002206e3, 1.3914993, -4.8640239e-2
    a4, a5, a6 = 4.1764768e-5, -1.4452093e-8, 6.5459673
    return math.exp(a1 / T + a2 + a3 * T + a4 * T**2 + a5 * T**3 + a6 * math.log(T))


def hfg_water(t):
    """
    Latent heat of pure water, Eq. (54) [J/kg].

    Used per kg of water VAPOUR. Sharqawy Eq. (37), h_fg,sw =
    h_fg,w (1 - S/1000), is per kg of seawater, not per kg evaporated.
    """
    return 2.501e6 - 2.369e3 * t + 2.678e-1 * t**2 - 8.103e-3 * t**3 - 2.079e-5 * t**4


@lru_cache(maxsize=4096)
def _seawater(t, S):
    rho, cp, k, mu = rho_seawater(t, S), cp_seawater(t, S), k_seawater(t, S), mu_seawater(t, S)
    return (("t", t), ("S", S), ("rho", rho), ("cp", cp), ("k", k), ("mu", mu), ("nu", mu / rho),
            ("alpha", k / (rho * cp)), ("Pr", mu * cp / k), ("beta", beta_seawater(t, S)))


def seawater(t, S):
    """Property set at (t, S): rho, cp, k, mu, nu, alpha, Pr, beta (a fresh dict)."""
    return dict(_seawater(t, S))


def hydrostatic_pressure(depth, sea=DUBAI, system=SYSTEM):
    """Absolute pressure at a depth [Pa]: p_atm + rho g z (§2.2)."""
    return sea.p_atm + seawater(sea.sea_temp, sea.salinity)["rho"] * system.gravity * depth


# ============================================================
# 3. CONVECTION CORRELATIONS (§3)
# ============================================================

def churchill_bernstein(Re, Pr):
    """Cylinder in crossflow [S15]; Re Pr > 0.2, gases and liquids."""
    return 0.3 + 0.62 * Re**0.5 * Pr**(1 / 3) / (1 + (0.4 / Pr)**(2 / 3))**0.25 * (
        1 + (Re / 282000)**(5 / 8))**(4 / 5)


def churchill_chu_cylinder(Ra, Pr):
    """Natural convection, horizontal cylinder [A11]; Ra <= 1e12."""
    return (0.60 + 0.387 * Ra**(1 / 6) / (1 + (0.559 / Pr)**(9 / 16))**(8 / 27))**2


def becker_rotation(Re, Pr):
    """Horizontal cylinder rotating in water [A13]; 1000 < Re < 46000, 2.2 < Pr < 6.4."""
    return 0.11 * Re**0.68 * Pr**0.4


def bar_cohen_channel(Ra_s, s, L):
    """Vertical isothermal parallel plates [A12]; Nu based on the spacing s."""
    x = Ra_s * s / L
    return (576 / x**2 + 2.873 / x**0.5) ** -0.5


def flat_plate(Re, Pr):
    """Average Nu on a flat plate [A10]; laminar below Re_L = 5e5."""
    if Re < 5e5:
        return 0.664 * Re**0.5 * Pr**(1 / 3)
    return (0.037 * Re**0.8 - 871) * Pr**(1 / 3)


def rayleigh(beta, dT, L, nu, alpha, g):
    return g * beta * abs(dT) * L**3 / (nu * alpha)


def motor_lateral_area(motor=MOTOR):
    """pi D L, her S19 convention, used for the motor in water too (§3.2)."""
    return math.pi * motor.diameter * motor.height


def stator_area(circuit=CIRCUIT):
    """Stator surface under the potting: lateral + one end (§3.4)."""
    return (math.pi * circuit.stator_diameter * circuit.stator_height
            + math.pi * circuit.stator_diameter**2 / 4)


def seal_resistance(refit=REFIT, circuit=CIRCUIT):
    """R_seal = t / (k A_stator) [K/W] (§3.4, W12); 0 without potting."""
    if refit.potting == "none":
        return 0.0
    k = {"filled": refit.potting_k_filled, "unfilled": refit.potting_k_unfilled}.get(refit.potting)
    if k is None:
        raise ValueError(f"Unknown potting: {refit.potting!r}")
    return refit.potting_thickness / (k * stator_area(circuit))


def motor_convection_water(rpm, thrust, T_s, sea=DUBAI, system=SYSTEM, motor=MOTOR):
    """
    Motor can in seawater: h = max(rotation, crossflow, natural) (§3.2, W6).

    rotation  Becker [A13], Re_w = omega D^2 / (2 nu), bulk properties
    crossflow Churchill-Bernstein [S15] at the ideal induced velocity
              v_i = sqrt(T / (2 rho_w A_disk)) (the swim speed is not
              added: conservative, and R_seal dominates G_m)
    natural   Churchill-Chu horizontal cylinder [A11], film properties
              at (T_s + T_sea)/2, where T_s is the can surface
    """
    W = seawater(sea.sea_temp, sea.salinity)
    D = motor.diameter
    omega = 2.0 * math.pi * rpm / 60.0
    Re_rot = omega * D**2 / (2.0 * W["nu"])
    h_rot = becker_rotation(Re_rot, W["Pr"]) * W["k"] / D if Re_rot > 0 else 0.0
    vi = math.sqrt(max(thrust, 0.0) / (2.0 * W["rho"] * system.propeller_disk_area))
    v = motor.local_airflow_factor * vi
    Re_x = v * D / W["nu"]
    h_cb = churchill_bernstein(Re_x, W["Pr"]) * W["k"] / D if Re_x > 0 else 0.0
    F = seawater(0.5 * (T_s + sea.sea_temp), sea.salinity)
    Ra = rayleigh(F["beta"], T_s - sea.sea_temp, D, F["nu"], F["alpha"], system.gravity)
    h_nat = churchill_chu_cylinder(Ra, F["Pr"]) * F["k"] / D
    h = max(h_rot, h_cb, h_nat)
    if h == h_rot:
        mechanism, ok = "rotation", 1000 < Re_rot < 46000 and 2.2 < W["Pr"] < 6.4
    elif h == h_cb:
        mechanism, ok = "crossflow", Re_x * W["Pr"] > 0.2
    else:
        mechanism, ok = "natural", Ra <= 1e12
    return dict(h=h, h_rotation=h_rot, h_crossflow=h_cb, h_natural=h_nat, Re_rotational=Re_rot,
                Re_crossflow=Re_x, Ra=Ra, induced_velocity=vi, velocity=v, mechanism=mechanism,
                in_range=bool(ok))


def fin_efficiency(h, heatsink=HEATSINK):
    """Her straight-fin efficiency tanh(mH)/(mH), m = sqrt(2h/(k t)) (§3.3)."""
    z = math.sqrt(2 * h / (heatsink.conductivity * heatsink.fin_thickness)) * heatsink.fin_height
    return math.tanh(z) / z if z > 0 else 1.0


def sink_conductance(h, heatsink=HEATSINK):
    """G_s = h [(A - A_fin) + eta A_fin], A her surface area, A_fin = 2 n L H (§3.3)."""
    A = heatsink.surface_area
    A_fin = 2 * heatsink.n_fins * heatsink.length * heatsink.fin_height
    eta = fin_efficiency(h, heatsink)
    return h * ((A - A_fin) + eta * A_fin), eta


def sink_convection_water(T_h, speed, sea=DUBAI, system=SYSTEM, heatsink=HEATSINK):
    """
    ESC heat sink, fins wet (§3.3): h = max(natural, forced).

    natural  Bar-Cohen & Rohsenow channel [A12], film properties, L = 40 mm
    forced   laminar flat plate [A10] at the swim speed, bulk properties
    """
    s = heatsink.fin_spacing
    L = heatsink.length
    F = seawater(0.5 * (T_h + sea.sea_temp), sea.salinity)
    Ra_s = rayleigh(F["beta"], T_h - sea.sea_temp, s, F["nu"], F["alpha"], system.gravity)
    h_nat = bar_cohen_channel(Ra_s, s, L) * F["k"] / s if Ra_s > 0 else 0.0
    W = seawater(sea.sea_temp, sea.salinity)
    Re_L = speed * L / W["nu"]
    h_forced = flat_plate(Re_L, W["Pr"]) * W["k"] / L if Re_L > 0 else 0.0
    h = max(h_nat, h_forced)
    G, eta = sink_conductance(h, heatsink)
    return dict(h=h, h_natural=h_nat, h_forced=h_forced, Ra_s=Ra_s, Re_L=Re_L, fin_efficiency=eta,
                conductance=G, laminar=bool(Re_L < 5e5))


def hull_conductance(medium, refit=REFIT, sea=DUBAI, system=SYSTEM, battery=BATTERY):
    """
    Battery -> internal air (her h = 5 on her pack area) -> hull wall ->
    outside (§7). Outside: her h = 5 in air; in water Churchill-Chu on
    the hull at film T_sea + 1 K and dT = 2 K (the wall dT is small
    because the internal air dominates; R_out is 0.5 % of the total).
    Without a hull: her open drone, h A in air.
    """
    G_her = battery.h_natural * battery.surface_area
    if refit.hull == "none":
        if medium != "air":
            raise ValueError("The open drone's battery cannot be submerged: it needs the pressure hull.")
        return G_her
    k_wall = {"acrylic": refit.hull_k_acrylic, "aluminium": refit.hull_k_aluminium}.get(refit.hull)
    if k_wall is None:
        raise ValueError(f"Unknown hull: {refit.hull!r}")
    A_out = math.pi * refit.hull_od * (refit.hull_length + 2 * refit.flange_length)
    A_in = math.pi * refit.hull_id * refit.hull_length
    t_wall = (refit.hull_od - refit.hull_id) / 2
    R_wall = t_wall / (k_wall * 0.5 * (A_out + A_in))
    if medium == "air":
        R_out = 1 / (battery.h_natural * A_out)
    else:
        F = seawater(sea.sea_temp + 1.0, sea.salinity)
        Ra = rayleigh(F["beta"], 2.0, refit.hull_od, F["nu"], F["alpha"], system.gravity)
        R_out = 1 / (churchill_chu_cylinder(Ra, F["Pr"]) * F["k"] / refit.hull_od * A_out)
    return 1 / (1 / G_her + R_wall + R_out)


# ============================================================
# 4. PROPULSION IN WATER (§4)
# ============================================================

def torque_constant(motor=MOTOR):
    """K_t = 60 / (2 pi K_v) [N m/A] (= 1 / K_v in rad/s per V)."""
    return 60.0 / (2.0 * math.pi * motor.kv)


def propeller_coefficients(system=SYSTEM, motor=MOTOR, esc=ESC):
    """
    C_T and C_P from her S1 table with her eta_m and eta_e (§4.1):
    T = C_T rho n^2 D^4, P_shaft = C_P rho n^3 D^5, n in rev/s.
    Means over the 5 test points; C_Q = C_P / (2 pi).
    """
    D, rho = system.propeller_diameter, system.air_density
    CT, CP = [], []
    for pwr, kgf, rpm in zip(POWER_DATA, THRUST_DATA, RPM_DATA):
        n = float(rpm) / 60.0
        CT.append(float(kgf) * system.newtons_per_kgf / (rho * n**2 * D**4))
        CP.append(float(pwr) * esc.efficiency * motor.efficiency / (rho * n**3 * D**5))
    ct = sum(CT) / len(CT)
    cp = sum(CP) / len(CP)
    cq = cp / (2 * math.pi)
    return dict(CT=ct, CP=cp, CQ=cq, torque_per_thrust=cq / ct * D,
                current_per_thrust=cq / ct * D / torque_constant(motor))


PROP = propeller_coefficients()


def continuity_calibration(circuit=CIRCUIT, system=SYSTEM, battery=BATTERY, motor=MOTOR, esc=ESC,
                           fan=FAN, heatsink=HEATSINK):
    """
    k_cal and R_esc (§4.5, W5): at her baseline hover point the circuit
    losses, times k_cal, equal her heats Q_m = p eta_e (1 - eta_m) and
    Q_e = p (1 - eta_e). Phase current from her shaft power:
    I_m = (P_shaft / omega) / K_t + I_0. Copper at its 25 C value.
    """
    m0 = aircraft_mass(system, battery, esc, fan, heatsink)
    thrust0 = m0 * system.gravity / system.n_motors
    thr0 = float(np.interp(thrust0 / system.newtons_per_kgf, THRUST_DATA, THROTTLE_DATA))
    p0, _, rpm0 = model.propulsion(thr0, system)
    omega0 = 2 * math.pi * rpm0 / 60
    shaft0 = p0 * esc.efficiency * motor.efficiency
    Im0 = shaft0 / omega0 / torque_constant(motor) + circuit.no_load_current
    qm_her = p0 * esc.efficiency * (1 - motor.efficiency)
    qe_her = p0 * (1 - esc.efficiency)
    qm_circuit = Im0**2 * circuit.resistance + circuit.no_load_current * rpm0 / motor.kv
    return dict(
        hover_throttle=thr0, hover_thrust=thrust0, hover_rpm=rpm0, hover_branch_power=p0,
        hover_torque=shaft0 / omega0, hover_current=Im0,
        motor_heat_her=qm_her, esc_heat_her=qe_her, motor_heat_circuit=qm_circuit,
        k_cal=qm_her / qm_circuit if circuit.calibrated else 1.0,
        R_esc=qe_her / Im0**2,
    )


CAL = continuity_calibration()


_COEFFICIENTS = {}


def coefficients(circuit=CIRCUIT, system=SYSTEM, battery=BATTERY, motor=MOTOR, esc=ESC, fan=FAN, heatsink=HEATSINK):
    """(PROP, CAL) for these parameters, cached on their values, so a
    changed motor or ESC efficiency carries into the water path."""
    key = tuple(astuple(p) for p in (circuit, system, battery, motor, esc, fan, heatsink))
    c = _COEFFICIENTS.get(key)
    if c is None:
        c = _COEFFICIENTS[key] = (propeller_coefficients(system, motor, esc),
                                  continuity_calibration(circuit, system, battery, motor, esc, fan, heatsink))
    return c


def _prop_speed(thrust, rho, D, ct, advance, j_zero):
    """Prop turns per second for a thrust T at an axial inflow V (W19):
    T = k_CT C_T rho n^2 D^4 (1 - J/J0), J = V/(nD), so
    a n^2 - b n - T = 0 with a = k_CT C_T rho D^4, b = a V/(J0 D)."""
    a = ct * rho * D**4
    b = a * max(0.0, advance) / (j_zero * D)
    return (b + math.sqrt(b * b + 4 * a * thrust)) / (2 * a)


def max_water_thrust(circuit=CIRCUIT, system=SYSTEM, motor=MOTOR, esc=ESC, speed=0.0, refit=None,
                     battery=BATTERY, T_m=None):
    """
    Most thrust per motor in water at an axial inflow `speed` [N] (§4.4,
    W19, W20): the prop speed n is raised until the motor reaches its
    30 A continuous current or its supply voltage (duty 1), whichever
    first; the thrust there is k_CT C_T rho n^2 D^4 (1 - J/J0).

    Direct drive at rest this is the §4.4 41.5 N (the current binds at
    287 rpm, duty 13 %). Through the water gear (R5b) the motor turns G
    times faster at 1/(G eta) of the torque, so the voltage can bind
    first. T_m: copper temperature for the voltage check (default: the
    motor's limit, the worst case).
    """
    rho = seawater(DUBAI.sea_temp, DUBAI.salinity)["rho"]
    prop = propeller_coefficients(system, motor, esc)
    D = water_prop_system(system, refit).propeller_diameter    # W21: the water props' size (her C_T, C_Q)
    ct = circuit.ct_factor * prop["CT"]
    G = 1.0 if refit is None else refit.gear_ratio
    eta = 1.0 if refit is None else refit.gear_eta_water
    kappa = refit.kappa_int if refit is not None and refit.coaxial else 1.0
    Kt = torque_constant(motor)
    T_m = motor.temp_limit if T_m is None else T_m
    R = circuit.resistance * (1 + circuit.temp_coefficient * (T_m - circuit.reference_temp))
    V = max(0.0, speed)

    def ok(n):
        J = V / (n * D)
        Q = prop["CQ"] * (1 - circuit.cq_drop * min(J, circuit.j_zero) / circuit.j_zero) * rho * n**2 * D**5
        if kappa != 1.0:    # W22: the coaxial pair's extra induced power, as torque on this rotor
            T = max(0.0, ct * rho * n**2 * D**4 * (1 - J / circuit.j_zero))
            Q += (kappa - 1.0) * induced_power_ideal(T, rho, D, V) / (2 * math.pi * n)
        I = Q / (G * eta * Kt) + circuit.no_load_current
        return I <= circuit.max_current and (2 * math.pi * n * G * Kt + I * R) <= battery.voltage

    lo, hi = 1e-6, 1.0
    while ok(hi):
        hi *= 2
    for _ in range(80):
        mid = 0.5 * (lo + hi)
        lo, hi = (mid, hi) if ok(mid) else (lo, mid)
    n = lo
    return max(0.0, ct * rho * n**2 * D**4 * (1 - V / (n * D) / circuit.j_zero))


def propeller_operating_point(thrust, rho, T_m=25.0, circuit=CIRCUIT, system=SYSTEM, battery=BATTERY,
                              motor=MOTOR, esc=ESC, fan=FAN, heatsink=HEATSINK, prop=None, cal=None,
                              speed=0.0, gear_ratio=1.0, gear_eta=1.0, kappa_int=1.0):
    """
    Per-motor operating point for a thrust T [N] in a fluid of density
    rho (§4.4). Works in air too, to show the similarity laws (RC-2):

        J = V/(nD),  T = k_CT C_T rho n^2 D^4 (1 - J/J0)            (W19)
        Q = C_Q (1 - c_q J/J0) rho n^2 D^5                           (W19)
        motor: omega_m = G omega,  Q_m = Q/(G eta)                   (W20)
        I_m = Q_m / K_t + I_0,              V_emf = omega_m K_t
        Q_m,heat = k_cal [I_m^2 R(T_m) + I_0 V_emf],  Q_e = R_esc I_m^2  (W13)
        P_branch = Q_m omega_m + Q_m,heat + Q_e

    V is the water's axial speed into the prop (the drone's speed along
    its thrust; 0 at rest, the §4.4 static case: Q = C_Q/(k_CT C_T) D T,
    unchanged). G = 1, eta = 1 is her motor on her prop (direct drive);
    the geared drive's loss (1 - eta) Q_m omega_m leaves at the flooded
    gearbox to the sea, so it is in the shaft power (work leaving the
    nodes), reported as gear_loss_W.

    The ESC is assumed to commutate and control torque down to about
    50 rpm (sensored or FOC, W7); the rpm is reported for that check.

    Zero thrust gives zero speed, current and heat. A thrust that needs
    more than the continuous current raises ValueError (no
    extrapolation, the rule model.propulsion applies to throttle).
    """
    if thrust < 0:
        raise ValueError("Thrust demand must be a magnitude (>= 0).")
    if prop is None or cal is None:
        p_, c_ = coefficients(circuit, system, battery, motor, esc, fan, heatsink)
        prop = p_ if prop is None else prop
        cal = c_ if cal is None else cal
    D = system.propeller_diameter
    ct = circuit.ct_factor * prop["CT"]
    driven = thrust > 0
    n = _prop_speed(thrust, rho, D, ct, speed, circuit.j_zero) if driven else 0.0
    J = max(0.0, speed) / (n * D) if driven else 0.0
    omega = 2 * math.pi * n
    Kt = torque_constant(motor)
    Q = prop["CQ"] * (1 - circuit.cq_drop * J / circuit.j_zero) * rho * n**2 * D**5
    # W22: in a coaxial pair each rotor needs (kappa_int - 1) more of its ideal induced power
    # (momentum theory, the pair in each other's flow), carried as torque at this rotor's speed
    p_int = (kappa_int - 1.0) * induced_power_ideal(thrust, rho, D, speed) if driven else 0.0
    Q += p_int / omega if driven else 0.0
    Qm = Q / (gear_ratio * gear_eta)
    omega_m = omega * gear_ratio
    I_m = Qm / Kt + (circuit.no_load_current if driven else 0.0)
    if I_m > circuit.max_current + 1e-9:
        raise ValueError(
            f"Thrust {thrust:.2f} N needs {I_m:.1f} A, over the motor's "
            f"{circuit.max_current:.0f} A continuous rating.")
    R = circuit.resistance * (1 + circuit.temp_coefficient * (T_m - circuit.reference_temp))
    V_emf = omega_m * Kt
    shaft = Qm * omega_m
    q_m = cal["k_cal"] * (I_m**2 * R + circuit.no_load_current * V_emf) if driven else 0.0
    q_e = cal["R_esc"] * I_m**2
    p = shaft + q_m + q_e
    return dict(
        thrust_N=thrust, rpm=60 * n, omega=omega, torque_Nm=Q, phase_current_A=I_m,
        back_emf_V=V_emf, shaft_W=shaft, motor_heat_W=q_m, esc_heat_W=q_e,
        branch_power_W=p, duty=(V_emf + I_m * R) / battery.voltage,
        electrical_rpm=60 * n * gear_ratio * circuit.pole_pairs, tip_speed=math.pi * D * n,
        advance_ratio=J, motor_rpm=60 * n * gear_ratio, gear_loss_W=shaft - Q * omega, prop_W=Q * omega,
        interference_W=p_int,
    )


def water_propulsion(thrust, T_m=25.0, sea=DUBAI, **kw):
    """propeller_operating_point in seawater at the sea temperature."""
    return propeller_operating_point(thrust, seawater(sea.sea_temp, sea.salinity)["rho"], T_m, **kw)


def cavitation_number(rpm, depth, sea=DUBAI, system=SYSTEM):
    """sigma_tip = (p_atm + rho g z - p_v) / (1/2 rho V_tip^2) (§4.4)."""
    W = seawater(sea.sea_temp, sea.salinity)
    V = math.pi * system.propeller_diameter * rpm / 60
    if V == 0:
        return math.inf
    p_v = sea.vapour_pressure_ratio * psat_water(sea.sea_temp)
    return (hydrostatic_pressure(depth, sea, system) - p_v) / (0.5 * W["rho"] * V**2)


def in_ventilation_zone(depth, system=SYSTEM):
    """W8: props within one radius of the surface: water thrust not modelled."""
    return 0 <= depth < system.propeller_diameter / 2


# ============================================================
# 5. WET EXIT: EVAPORATION (§6)
# ============================================================

def lewis_number(system=SYSTEM):
    """Le = alpha_air / D_AB = 0.85 (her air properties, §6.1)."""
    return system.air_k / (system.air_density * system.air_cp) / D_AB_AIR


def _check_rh(rh):
    if rh is not None and not 0.0 <= rh <= 1.0:
        raise ValueError("Relative humidity must be a fraction between 0 and 1.")


def vapour_pressure_air(sea=DUBAI, system=SYSTEM, rh=None):
    """Partial pressure of water vapour in the air [Pa]: rh p_sat(T_air), or p_sat(T_dew) without rh (§2.1)."""
    _check_rh(rh)
    return psat_water(sea.dew_point) if rh is None else rh * psat_water(system.ambient_temp)


def relative_humidity(sea=DUBAI, system=SYSTEM, rh=None):
    """The air's relative humidity [0-1]: rh itself, or p_sat(T_dew) / p_sat(T_air) (44.2 % in Dubai, §2.1)."""
    return vapour_pressure_air(sea, system, rh) / psat_water(system.ambient_temp)


def evaporation_flux(T_s, h, sea=DUBAI, system=SYSTEM, rh=None):
    """
    Seawater-film evaporation flux [kg/(m^2 s)] by the Chilton-Colburn
    analogy [A14]: h_m = h / (rho c_p Le^(2/3)),
    m'' = h_m [0.98 p_sat(T_s)/(R_v T_s) - p_v,air/(R_v T_air)],
    T_air = system.ambient_temp, p_v,air = p_sat(T_dew), or rh p_sat(T_air)
    when the air's relative humidity is given (a cave's pocket, W3).
    No condensation (m'' >= 0).
    """
    h_m = h / (system.air_density * system.air_cp * lewis_number(system) ** (2 / 3))
    rv_s = sea.vapour_pressure_ratio * psat_water(T_s) / (R_VAPOUR * (T_s + 273.15))
    rv_inf = vapour_pressure_air(sea, system, rh) / (R_VAPOUR * (system.ambient_temp + 273.15))
    return max(h_m * (rv_s - rv_inf), 0.0), h_m


def wet_bulb(sea=DUBAI, system=SYSTEM, rh=None):
    """Adiabatic seawater-film temperature: h (T_inf - T_w) = h_fg h_m (rho_v,s - rho_v,inf) (§6.2).
    Saturated air (rh = 1): no evaporation below the air temperature, so the wet-bulb is the dry-bulb."""
    lo, hi = 0.0, system.ambient_temp
    for _ in range(80):
        mid = 0.5 * (lo + hi)
        m2, _ = evaporation_flux(mid, 1.0, sea, system, rh)
        if system.ambient_temp - mid > hfg_water(mid) * m2:
            lo = mid
        else:
            hi = mid
    return 0.5 * (lo + hi)


def wet_film_mass(component, refit=REFIT, motor=MOTOR, heatsink=HEATSINK):
    """Water left on one motor or one sink after a wet exit (W16) [kg]."""
    area = {"motor": motor.surface_area, "sink": heatsink.surface_area}[component]
    return refit.film_thickness * refit.film_density * area


def _surface_temperature(T_node, R, q_out, lo, hi):
    """
    Solve (T_node - T_s)/R = q_out(T_s) for the surface temperature
    behind a series resistance R (q_out increasing in T_s). Bisection on
    a bracket widened until it holds the root, then 52 halvings: below
    1e-13 K, the same in Python and JavaScript.
    """
    def f(T):
        return (T_node - T) / R - q_out(T)
    for _ in range(100):
        if f(lo) >= 0:
            break
        lo -= 10.0
    for _ in range(100):
        if f(hi) <= 0:
            break
        hi += 10.0
    for _ in range(52):
        mid = 0.5 * (lo + hi)
        if f(mid) > 0:
            lo = mid
        else:
            hi = mid
    return 0.5 * (lo + hi)


def _motor_in_air(Tm, Ta, h, area, R_seal, film, sea, system, rh=None):
    """
    Motor node -> R_seal -> can surface -> air, with an optional film.
    Returns (total heat leaving the node, sensible, latent, evaporation
    rate, surface temperature). Without a film the series conductance
    1/(R_seal + 1/(h A)) is used directly; with one, the can temperature
    is solved, because evaporation happens at the surface (§3.4, §6.1).
    """
    G = h * area
    if film <= 0:
        if R_seal == 0:
            q = G * (Tm - Ta)
            return q, q, 0.0, 0.0, Tm
        Gs = 1 / (R_seal + 1 / G)
        q = Gs * (Tm - Ta)
        return q, q, 0.0, 0.0, Tm - q * R_seal

    def parts(T_s):
        m2, _ = evaporation_flux(T_s, h, sea, system, rh)
        mdot = m2 * area
        return G * (T_s - Ta), hfg_water(T_s) * mdot, mdot

    if R_seal == 0:
        T_s = Tm
    else:
        T_s = _surface_temperature(Tm, R_seal, lambda T: sum(parts(T)[:2]),
                                   min(Tm, Ta, sea.dew_point), max(Tm, Ta))
    sens, lat, mdot = parts(T_s)
    total = sens + lat if R_seal == 0 else (Tm - T_s) / R_seal
    return total, sens, lat, mdot, T_s


def _sink_in_air(Th, Ta, g_eff, area, film, sea, system, rh=None):
    """Sensible her own; latent from the film at h = g_eff / A (passive: her h_natural)."""
    if film <= 0:
        return 0.0, 0.0
    m2, _ = evaporation_flux(Th, g_eff / area, sea, system, rh)
    mdot = m2 * area
    return hfg_water(Th) * mdot, mdot


# ============================================================
# 6. MEDIUM-DEPENDENT RATES
# ============================================================

def _films(y):
    return (float(y[8]), float(y[9])) if len(y) > 8 else (0.0, 0.0)


def _her_rates_stopped(y, control, system=SYSTEM, battery=BATTERY, motor=MOTOR, esc=ESC, fan=FAN, heatsink=HEATSINK):
    """
    model.rates with the motors stopped (MOTORS_STOPPED): her equations,
    in her order, with branch power, thrust and rpm all zero. Built from
    her own component functions (fan_speed, rotating_motor_convection /
    motor_convection, heatsink_cooling); tests/test_aquatic.py checks it
    key by key against model.rates with a zero propulsion substituted.
    """
    Tb, Te, Tm, Th = y[:4]
    Ta = system.ambient_temp
    p, thrust, rpm = 0.0, 0.0, 0.0
    s = model.fan_speed(Te, control)
    p_cooling = system.n_fans * fan.rated_power * s**3 / fan.converter_efficiency
    p_prop = system.n_motors * p
    p_terminal = p_prop + p_cooling
    I = p_terminal / battery.voltage
    qb = I**2 * battery.resistance
    qe = p * (1 - esc.efficiency)
    qm = p * esc.efficiency * (1 - motor.efficiency)
    shaft = system.n_motors * p * esc.efficiency * motor.efficiency
    qeh = (Te - Th) / esc.contact_resistance
    qba = battery.h_natural * battery.surface_area * (Tb - Ta)
    if motor.convection_model == "rotating":
        c = rotating_motor_convection(thrust, rpm, system, motor)
        vi, v, rem, re_rot, hm = c["induced_velocity"], c["local_velocity"], c["Re_axial"], c["Re_rotational"], c["h"]
        G_motor, motor_area, valid = c["conductance"], c["area"], c["within_range"]
    elif motor.convection_model == "cylinder":
        vi, v, rem, hm = model.motor_convection(thrust, system, motor)
        re_rot = system.air_density * (2.0 * np.pi * rpm / 60.0) * motor.diameter**2 / (4.0 * system.air_mu)
        motor_area = motor.surface_area
        G_motor = hm * motor_area
        valid = None
    else:
        raise ValueError("Unknown motor convection model.")
    qma = G_motor * (Tm - Ta)
    qha, mdot, tout, reh, hh, ef = heatsink_cooling(Th, Ta, s, system, fan, heatsink)
    return dict(
        throttle=MOTORS_STOPPED, branch_power_W=p, thrust_N=thrust, rpm=rpm, fan_speed=s,
        cooling_power_W=p_cooling, propulsion_power_W=p_prop, terminal_power_W=p_terminal, battery_current_A=I,
        battery_heat_W=qb, esc_heat_W=qe, motor_heat_W=qm, shaft_power_W=shaft, esc_to_sink_W=qeh,
        battery_rejection_W=qba, motor_rejection_W=qma, sink_rejection_W=qha,
        ambient_rejection_W=qba + system.n_motors * qma + system.n_heatsinks * qha,
        induced_velocity_m_s=vi, motor_air_velocity_m_s=v, motor_Re=rem, motor_h_W_m2K=hm,
        motor_Re_rotational=re_rot, motor_convection_area_m2=motor_area, motor_conductance_W_K=G_motor,
        motor_correlation_in_range=valid, motor_convection_model=motor.convection_model, sink_Re=reh,
        sink_h_W_m2K=hh, fin_efficiency=ef, air_mass_flow_in_kg_s=mdot, air_mass_flow_out_kg_s=mdot,
        air_outlet_C=tout, chemical_power_W=p_terminal + qb,
    )


def her_rates(y, throttle, control, system=SYSTEM, battery=BATTERY, motor=MOTOR, esc=ESC, fan=FAN, heatsink=HEATSINK):
    """model.rates, extended to MOTORS_STOPPED (the game's parked or bobbing drone)."""
    if throttle == MOTORS_STOPPED:
        return _her_rates_stopped(y, control, system, battery, motor, esc, fan, heatsink)
    return model.rates(y, throttle, control, system, battery, motor, esc, fan, heatsink)


def coax_air_extra(thrust, refit=REFIT, system=SYSTEM, esc=ESC, motor=MOTOR):
    """W22 in air: the electrical power a rotor of a coaxial pair needs on top of her table's, for
    the same thrust: (kappa_int - 1) times its ideal induced power (momentum theory, hover form),
    through her ESC and motor efficiencies [W]. 0 for a single-rotor layout."""
    if not refit.coaxial:
        return 0.0
    return (refit.kappa_int - 1.0) * induced_power_ideal(thrust, system.air_density, system.propeller_diameter) \
        / (esc.efficiency * motor.efficiency)


def geared_air_throttle(throttle, refit=REFIT, system=SYSTEM, esc=ESC, motor=MOTOR):
    """
    The throttle on her table whose electrical power drives her prop
    through the geared drive's direct path (W20): the same thrust needs
    the motor to give P_shaft / eta_air, so P(thr_eff) = P(thr) / eta_air
    (her ESC and motor efficiencies unchanged); in a coaxial pair (W22)
    plus the interference power, coax_air_extra. Otherwise unchanged.
    Above her table (thr_eff > 1) the thrust is not available: raises.
    """
    if throttle == MOTORS_STOPPED or (refit.gear_eta_air >= 1.0 and not refit.coaxial):
        return throttle
    p, thrust, _ = model.propulsion(throttle, system)
    target = (p + coax_air_extra(thrust, refit, system, esc, motor)) / refit.gear_eta_air
    if target > POWER_DATA[-1] + 1e-9:
        raise ValueError("That thrust is beyond her motor data through the gearbox or the coaxial pair.")
    return float(np.interp(target, POWER_DATA, THROTTLE_DATA))


def geared_max_throttle(refit=REFIT, system=SYSTEM, esc=ESC, motor=MOTOR):
    """Her throttle whose thrust the drive can still give at full power (W20, W22)."""
    if refit.gear_eta_air >= 1.0 and not refit.coaxial:
        return THROTTLE_DATA[-1]
    if not refit.coaxial:
        return float(np.interp(POWER_DATA[-1] * refit.gear_eta_air, POWER_DATA, THROTTLE_DATA))
    lo, hi = THROTTLE_DATA[0], THROTTLE_DATA[-1]

    def need(thr):
        p, thrust, _ = model.propulsion(thr, system)
        return (p + coax_air_extra(thrust, refit, system, esc, motor)) / refit.gear_eta_air

    if need(hi) <= POWER_DATA[-1]:
        return hi
    for _ in range(80):
        mid = 0.5 * (lo + hi)
        lo, hi = (mid, hi) if need(mid) <= POWER_DATA[-1] else (lo, mid)
    return lo


def _rates_air(y, throttle, control, refit, sea, system, battery, motor, esc, fan, heatsink, rh=None):
    ctrl = control if refit.fans else PASSIVE   # R2: no fans, her passive branch
    thr_eff = geared_air_throttle(throttle, refit, system, esc, motor)
    r = her_rates(y[:4], thr_eff, ctrl, system, battery, motor, esc, fan, heatsink)
    if thr_eff != throttle:
        # her rates at the motor's real power; the thrust and rpm are the
        # prop's (the gear loss, P_shaft (1/eta - 1), leaves at the gearbox
        # to the air with the shaft work; her motor convection is taken at
        # the effective point, 1-2 % more rpm: slightly optimistic, W20).
        # A coaxial pair's interference power (W22) leaves in the wake, also with the shaft work.
        p0, thrust0, rpm0 = model.propulsion(throttle, system)
        extra = coax_air_extra(thrust0, refit, system, esc, motor)
        shaft_extra = system.n_motors * (r["branch_power_W"] - p0) * esc.efficiency * motor.efficiency
        # (split for the record only: no gearbox, all of it interference; no pair, all of it gear loss)
        if refit.gear_eta_air >= 1.0:
            interference = shaft_extra
        elif not refit.coaxial:
            interference = 0.0
        else:
            interference = system.n_motors * extra * esc.efficiency * motor.efficiency
        r = dict(r, throttle=throttle, thrust_N=thrust0, rpm=rpm0,
                 gear_loss_W=shaft_extra - interference if refit.gear_eta_air < 1.0 else 0.0, interference_W=interference)
    Tb, Te, Tm, Th = (float(v) for v in y[:4])
    Ta = system.ambient_temp
    film_m, film_s = _films(y)
    R_seal = seal_resistance(refit)

    qba = r["battery_rejection_W"]
    if refit.hull != "none":
        qba = hull_conductance("air", refit, sea, system, battery) * (Tb - Ta)

    qma, sens_m, lat_m, mdot_m, Ts = r["motor_rejection_W"], r["motor_rejection_W"], 0.0, 0.0, Tm
    if R_seal > 0 or film_m > 0:
        qma, sens_m, lat_m, mdot_m, Ts = _motor_in_air(
            Tm, Ta, r["motor_h_W_m2K"], r["motor_convection_area_m2"], R_seal, film_m, sea, system, rh)

    sens_h, lat_h, mdot_h = r["sink_rejection_W"], 0.0, 0.0
    if film_s > 0:
        g_eff = heatsink_cooling(Ta + 1.0, Ta, r["fan_speed"], system, fan, heatsink)[0]
        lat_h, mdot_h = _sink_in_air(Th, Ta, g_eff, heatsink.surface_area, film_s, sea, system, rh)
    qha = sens_h + lat_h

    out = dict(r)
    out.update(
        battery_rejection_W=qba,
        motor_rejection_W=qma,
        sink_rejection_W=qha,
        ambient_rejection_W=qba + system.n_motors * qma + system.n_heatsinks * qha,
    )
    out.update(_common_new_keys(
        "air", Ta, Ta, Ts, R_seal, sens_m, lat_m, mdot_m, sens_h, lat_h, mdot_h, film_m, film_s,
        hull_conductance("air", refit, sea, system, battery),
        r["motor_conductance_W_K"] if R_seal == 0 else 1 / (R_seal + 1 / r["motor_conductance_W_K"]),
        None))
    out["gear_loss_W"] = r.get("gear_loss_W", 0.0)
    out["interference_W"] = r.get("interference_W", 0.0)
    return out


def _common_new_keys(medium, T_motor_env, T_sink_env, Ts, R_seal, sens_m, lat_m, mdot_m, sens_h, lat_h,
                     mdot_h, film_m, film_s, G_batt, G_motor_total, op):
    keys = dict(
        medium=medium,
        motor_environment_C=T_motor_env,
        sink_environment_C=T_sink_env,
        motor_surface_C=Ts,
        seal_resistance_K_W=R_seal,
        motor_total_conductance_W_K=G_motor_total,
        battery_conductance_W_K=G_batt,
        motor_sensible_W=sens_m,
        motor_latent_W=lat_m,
        motor_evaporation_kg_s=mdot_m,
        sink_sensible_W=sens_h,
        sink_latent_W=lat_h,
        sink_evaporation_kg_s=mdot_h,
        motor_film_kg=film_m,
        sink_film_kg=film_s,
        phase_current_A=np.nan,
        torque_Nm=np.nan,
        back_emf_V=np.nan,
        duty=np.nan,
        cavitation_number=np.nan,
        swim_speed_m_s=0.0,
        sink_conductance_W_K=np.nan,
        advance_ratio=np.nan,
        motor_rpm=np.nan,
        gear_loss_W=0.0,
        interference_W=0.0,
    )
    if op is not None:
        keys.update(op)
    return keys


def _rates_water(y, wi, refit, sea, system, battery, motor, esc, fan, heatsink, circuit):
    if not isinstance(wi, WaterInput):
        wi = WaterInput(thrust=float(wi))
    Tb, Te, Tm, Th = (float(v) for v in y[:4])
    Tw = sea.sea_temp
    G_batt = hull_conductance("water", refit, sea, system, battery)
    # W21: the water props' size; her prop coefficients and calibration from her own system
    prop, cal = coefficients(circuit, system, battery, motor, esc, fan, heatsink)
    sys_w = water_prop_system(system, refit)
    op = water_propulsion(wi.thrust, Tm, sea, circuit=circuit, system=sys_w, battery=battery, motor=motor,
                          esc=esc, fan=fan, heatsink=heatsink, prop=prop, cal=cal,
                          speed=wi.speed if wi.advance is None else wi.advance,
                          gear_ratio=refit.gear_ratio, gear_eta=refit.gear_eta_water,
                          kappa_int=refit.kappa_int if refit.coaxial else 1.0)
    p = op["branch_power_W"]
    p_prop = system.n_motors * p
    I = p_prop / battery.voltage            # fans stopped in water (R2b), none in R2
    qb = I**2 * battery.resistance
    qeh = (Te - Th) / esc.contact_resistance
    qba = G_batt * (Tb - Tw)

    R_seal = seal_resistance(refit, circuit)
    A = motor_lateral_area(motor)

    def conv(T_s):
        # the outrunner's can turns at the motor's speed: G x the prop's through the gear (W20)
        return motor_convection_water(op["motor_rpm"], wi.thrust, T_s, sea, sys_w, motor)

    if R_seal == 0:
        Ts = Tm
    else:
        Ts = _surface_temperature(Tm, R_seal, lambda T: conv(T)["h"] * A * (T - Tw), min(Tm, Tw), max(Tm, Tw))
    c = conv(Ts)
    qma = c["h"] * A * (Ts - Tw) if R_seal == 0 else (Tm - Ts) / R_seal
    sink = sink_convection_water(Th, wi.speed, sea, system, heatsink)
    qha = sink["conductance"] * (Th - Tw)

    out = dict(
        throttle=np.nan,
        branch_power_W=p,
        thrust_N=wi.thrust,
        rpm=op["rpm"],
        fan_speed=0.0,
        cooling_power_W=0.0,
        propulsion_power_W=p_prop,
        terminal_power_W=p_prop,
        battery_current_A=I,
        battery_heat_W=qb,
        esc_heat_W=op["esc_heat_W"],
        motor_heat_W=op["motor_heat_W"],
        shaft_power_W=system.n_motors * op["shaft_W"],
        esc_to_sink_W=qeh,
        battery_rejection_W=qba,
        motor_rejection_W=qma,
        sink_rejection_W=qha,
        ambient_rejection_W=qba + system.n_motors * qma + system.n_heatsinks * qha,
        induced_velocity_m_s=c["induced_velocity"],
        motor_air_velocity_m_s=c["velocity"],
        motor_Re=c["Re_crossflow"],
        motor_h_W_m2K=c["h"],
        motor_Re_rotational=c["Re_rotational"],
        motor_convection_area_m2=A,
        motor_conductance_W_K=c["h"] * A,
        motor_correlation_in_range=c["in_range"],
        motor_convection_model="water:" + c["mechanism"],
        sink_Re=sink["Re_L"],
        sink_h_W_m2K=sink["h"],
        fin_efficiency=sink["fin_efficiency"],
        air_mass_flow_in_kg_s=0.0,
        air_mass_flow_out_kg_s=0.0,
        air_outlet_C=np.nan,
        chemical_power_W=p_prop + qb,
    )
    film_m, film_s = _films(y)
    out.update(_common_new_keys(
        "water", Tw, Tw, Ts, R_seal, qma, 0.0, 0.0, qha, 0.0, 0.0, film_m, film_s, G_batt,
        1 / (R_seal + 1 / (c["h"] * A)),
        dict(phase_current_A=op["phase_current_A"], torque_Nm=op["torque_Nm"], back_emf_V=op["back_emf_V"],
             duty=op["duty"], cavitation_number=cavitation_number(op["rpm"], wi.depth, sea, sys_w),
             swim_speed_m_s=wi.speed, sink_conductance_W_K=sink["conductance"],
             advance_ratio=op["advance_ratio"], motor_rpm=op["motor_rpm"],
             interference_W=system.n_motors * op["interference_W"],
             gear_loss_W=system.n_motors * op["gear_loss_W"])))
    return out


def _rates_surface(y, refit, sea, system, battery, motor, esc, heatsink, rh=None):
    """
    Floating with the props clear (§5.2, §5.5 float-and-fly): motors
    stopped and in the air (her natural-convection floor, any film
    evaporating), hull and end-cap sinks in the water, no power.
    """
    Tb, Te, Tm, Th = (float(v) for v in y[:4])
    Ta, Tw = system.ambient_temp, sea.sea_temp
    film_m, film_s = _films(y)
    G_batt = hull_conductance("water", refit, sea, system, battery)
    c = rotating_motor_convection(0.0, 0.0, system, motor)     # h = h_natural
    R_seal = seal_resistance(refit)
    qma, sens_m, lat_m, mdot_m, Ts = _motor_in_air(Tm, Ta, c["h"], c["area"], R_seal, film_m, sea, system, rh)
    sink = sink_convection_water(Th, 0.0, sea, system, heatsink)
    qha = sink["conductance"] * (Th - Tw)
    qeh = (Te - Th) / esc.contact_resistance
    qba = G_batt * (Tb - Tw)
    out = dict(
        throttle=np.nan, branch_power_W=0.0, thrust_N=0.0, rpm=0.0, fan_speed=0.0, cooling_power_W=0.0,
        propulsion_power_W=0.0, terminal_power_W=0.0, battery_current_A=0.0, battery_heat_W=0.0,
        esc_heat_W=0.0, motor_heat_W=0.0, shaft_power_W=0.0, esc_to_sink_W=qeh, battery_rejection_W=qba,
        motor_rejection_W=qma, sink_rejection_W=qha,
        ambient_rejection_W=qba + system.n_motors * qma + system.n_heatsinks * qha,
        induced_velocity_m_s=0.0, motor_air_velocity_m_s=0.0, motor_Re=0.0, motor_h_W_m2K=c["h"],
        motor_Re_rotational=0.0, motor_convection_area_m2=c["area"], motor_conductance_W_K=c["conductance"],
        motor_correlation_in_range=False, motor_convection_model="air:natural", sink_Re=0.0,
        sink_h_W_m2K=sink["h"], fin_efficiency=sink["fin_efficiency"], air_mass_flow_in_kg_s=0.0,
        air_mass_flow_out_kg_s=0.0, air_outlet_C=np.nan, chemical_power_W=0.0,
    )
    out.update(_common_new_keys(
        "surface", Ta, Tw, Ts, R_seal, sens_m, lat_m, mdot_m, qha, 0.0, 0.0, film_m, film_s, G_batt,
        c["conductance"] if R_seal == 0 else 1 / (R_seal + 1 / c["conductance"]),
        dict(sink_conductance_W_K=sink["conductance"])))
    return out


def rates_hybrid(y, medium, op, control=None, refit=REFIT, sea=DUBAI, system=SYSTEM, battery=BATTERY,
                 motor=MOTOR, esc=ESC, fan=FAN, heatsink=HEATSINK, circuit=CIRCUIT):
    """
    Instantaneous rates in a medium, with every key model.rates returns
    (same meaning: *_rejection_W is the total heat leaving that node,
    latent included) plus the new ones.

    medium "air":     op = throttle (her S1 table, 0.50-1.00), MOTORS_STOPPED,
                           or AirInput(throttle, air_temp, rh, pump)
           "water":   op = WaterInput (or a per-motor thrust [N])
           "surface": op = None or SurfaceInput(pump, air_temp, rh)
                      (floating, props clear, motors stopped)

    The air conditions (air_temp, rh) replace system.ambient_temp and the
    sea's dew point for this call only (a cave's air pocket, W3). The
    ballast pump (W17) draws refit.pump_power x pump from the battery
    (raising its current and I^2 R); the pump sits in the flooded tank
    outside the hull, so its whole draw leaves to the sea at once and is
    counted in the heat rejected to the surroundings (no node is heated).

    Regression (§1.3): rates_hybrid(y, "air", throttle, control,
    refit=NONE) returns model.rates(y, throttle, control) unchanged.
    """
    control = CoolingControl() if control is None else control
    core, air_temp, rh, pump = _split_input(medium, op)
    _check_rh(rh)
    if not 0.0 <= pump <= 1.0:
        raise ValueError("The pump's running fraction must be between 0 and 1.")
    if pump > 0 and not refit.ballast:
        raise ValueError("This refit has no ballast pump (R4).")
    if air_temp is not None:
        system = replace(system, ambient_temp=float(air_temp))
    if medium == "air":
        r = _rates_air(y, core, control, refit, sea, system, battery, motor, esc, fan, heatsink, rh)
    elif medium == "water":
        r = _rates_water(y, core, refit, sea, system, battery, motor, esc, fan, heatsink, circuit)
    else:
        r = _rates_surface(y, refit, sea, system, battery, motor, esc, heatsink, rh)
    p_pump = refit.pump_power * pump if pump > 0 else 0.0
    if p_pump > 0:
        r["terminal_power_W"] = r["terminal_power_W"] + p_pump
        I = r["terminal_power_W"] / battery.voltage
        r["battery_current_A"] = I
        r["battery_heat_W"] = I**2 * battery.resistance
        r["chemical_power_W"] = r["terminal_power_W"] + r["battery_heat_W"]
        r["ambient_rejection_W"] = r["ambient_rejection_W"] + p_pump
    r["pump_power_W"] = p_pump
    r["air_relative_humidity"] = np.nan if medium == "water" else relative_humidity(sea, system, rh)
    return r


def _split_input(medium, op):
    """(the medium's own input, air_temp, rh, pump fraction) from a segment input."""
    if medium == "air":
        if isinstance(op, AirInput):
            return op.throttle, op.air_temp, op.rh, float(op.pump)
        if isinstance(op, (WaterInput, SurfaceInput)) or op is None:
            raise ValueError("An air step needs a throttle, MOTORS_STOPPED or an AirInput.")
        return op, None, None, 0.0
    if medium == "water":
        if isinstance(op, (AirInput, SurfaceInput)):
            raise ValueError("A water step needs a WaterInput (or a thrust per motor).")
        wi = op if isinstance(op, WaterInput) else WaterInput(thrust=float(op))
        return wi, None, None, float(wi.pump)
    if medium == "surface":
        if isinstance(op, SurfaceInput):
            return None, op.air_temp, op.rh, float(op.pump)
        return None, None, None, 0.0
    raise ValueError(f"Unknown medium: {medium!r} (expected one of {MEDIA})")


def potting_capacitance(refit=REFIT):
    """Heat capacity of one motor's potting [J/K] (W18): 10 g x 1100 J/(kg K) = 11 J/K, 0 without."""
    return 0.0 if refit.potting == "none" else refit.potting_mass_per_motor * refit.potting_cp


def capacitances(battery=BATTERY, esc=ESC, motor=MOTOR, heatsink=HEATSINK, refit=None):
    """
    Node heat capacities [J/K]: hers, with the potting added to the motor
    node (W18). The layer's own time constant R_seal C_pot = 0.166 x 11 =
    1.8 s is far below the motor's (54 s in air), so it moves with the
    stator. refit=None: her four nodes unchanged.
    """
    pot = 0.0 if refit is None else potting_capacitance(refit)
    return np.array([battery.thermal_capacitance, esc.thermal_capacitance,
                     motor.thermal_capacitance + pot, heatsink.thermal_capacitance])


def derivative_hybrid(y, r, caps):
    """dy/dt from rates_hybrid output: her four node balances, her four
    energy accumulators, and the two film masses."""
    return np.array([
        (r["battery_heat_W"] - r["battery_rejection_W"]) / caps[0],
        (r["esc_heat_W"] - r["esc_to_sink_W"]) / caps[1],
        (r["motor_heat_W"] - r["motor_rejection_W"]) / caps[2],
        (r["esc_to_sink_W"] - r["sink_rejection_W"]) / caps[3],
        r["chemical_power_W"],
        r["shaft_power_W"],
        r["cooling_power_W"],
        r["ambient_rejection_W"],
        -r["motor_evaporation_kg_s"],
        -r["sink_evaporation_kg_s"],
    ])


# Which parts are under water in each medium (surface: hull and its
# end-cap sinks wet, top-mounted motors and props clear, §5.2).
SUBMERGED = {"air": (), "surface": ("sink",), "water": ("motor", "sink")}


def apply_transition(y, old_medium, new_medium, refit=REFIT, motor=MOTOR, heatsink=HEATSINK):
    """
    Medium change: a part that leaves the water carries a fresh film
    (W16); a part that goes under loses it. Temperatures and energies
    are continuous (no jump in the gauges).
    """
    y = np.array(y, dtype=float)
    if len(y) < 10:
        y = np.r_[y, np.zeros(10 - len(y))]
    for i, part in ((8, "motor"), (9, "sink")):
        was = old_medium is not None and part in SUBMERGED[old_medium]
        now = part in SUBMERGED[new_medium]
        if was and not now:
            y[i] = wet_film_mass(part, refit, motor, heatsink)
        elif now:
            y[i] = 0.0
    return y


# ============================================================
# 7. TRANSIENT SIMULATION OF A MIXED PROFILE
# ============================================================

def _parse_segment(seg):
    if len(seg) == 4:
        phase, medium, duration, op = seg
    elif len(seg) == 3:
        a, duration, op = seg
        phase, medium = (a, a) if a in MEDIA else (a, "air")
    else:
        raise ValueError(f"Segment must be (phase, medium, duration, input) or (medium|phase, duration, input): {seg}")
    if medium not in MEDIA:
        raise ValueError(f"Unknown medium: {medium!r}")
    return phase, medium, float(duration), op


def simulate_hybrid(segments, refit=REFIT, sea=DUBAI, control=None, system=SYSTEM, battery=BATTERY,
                    motor=MOTOR, esc=ESC, fan=FAN, heatsink=HEATSINK, circuit=CIRCUIT,
                    initial=None, output_step=1.0, max_step=1.0, rtol=1e-7, atol=1e-8):
    """
    Integrate a mixed air / water / surface profile with solve_ivp
    (her settings). segments: (phase, medium, duration, input) or
    (medium, duration, input) or her (phase, duration, throttle) for
    an air leg; input as rates_hybrid takes it (AirInput, WaterInput,
    SurfaceInput carry the cave air and the pump). Each segment is integrated on its own; a film reaching
    zero is a solver event, after which evaporation stops (§6.1).

    initial: optional (battery, ESC, motor, sink) start temperatures
    [deg C] (default: all at system.initial_temp, as in her simulate).
    Stored energy is counted from that start, so the First Law
    residual keeps its meaning.

    Over her FLIGHT_PROFILE with refit=NONE the film states stay zero
    and only y[0..7] are integrated, so the result is model.simulate's.
    Returns a DataFrame with her columns plus the new ones.
    """
    control = CoolingControl() if control is None else control
    if output_step <= 0 or max_step <= 0 or not segments:
        raise ValueError("Invalid simulation time settings or empty profile.")
    caps = capacitances(battery, esc, motor, heatsink, refit)
    counts = np.array([1, system.n_escs, system.n_motors, system.n_heatsinks])
    T0 = np.full(4, system.initial_temp) if initial is None else np.array(initial, dtype=float)
    if T0.shape != (4,):
        raise ValueError("initial must hold the four node temperatures.")
    y = np.r_[T0, np.zeros(6)]
    medium_prev = None
    rows = []
    t_start = 0.0
    kw = dict(control=control, refit=refit, sea=sea, system=system, battery=battery, motor=motor, esc=esc,
              fan=fan, heatsink=heatsink, circuit=circuit)

    for seg in segments:
        phase, medium, duration, op = _parse_segment(seg)
        if duration <= 0:
            raise ValueError("Flight phase duration must be positive.")
        y = apply_transition(y, medium_prev, medium, refit, motor, heatsink)
        medium_prev = medium
        times = np.linspace(t_start, t_start + duration, int(np.ceil(duration / output_step)) + 1)
        t_end = times[-1]

        out_t, out_y = [], []
        t = t_start
        while True:
            films_live = bool(y[8] > 0 or y[9] > 0)
            n = 10 if films_live else 8
            y0 = y[:n].copy()

            def rhs(tt, yy):
                full = np.r_[yy, y[n:]] if n < 10 else yy
                return derivative_hybrid(full, rates_hybrid(full, medium, op, **kw), caps)[:n]

            events = []
            if films_live:
                for i in (8, 9):
                    if y[i] > 0:
                        ev = (lambda i: lambda tt, yy: yy[i])(i)
                        ev.terminal, ev.direction = True, -1
                        events.append(ev)
            t_eval = times[(times >= t) & (times <= t_end)] if t == t_start else times[(times > t) & (times <= t_end)]
            sol = solve_ivp(rhs, (t, t_end), y0, t_eval=t_eval if len(t_eval) else None, events=events or None,
                            rtol=rtol, atol=atol, max_step=max_step)
            if not sol.success:
                raise RuntimeError(sol.message)
            if len(t_eval):
                out_t.extend(sol.t)
                out_y.extend(np.r_[col, y[n:]] if n < 10 else col for col in sol.y.T)
            if sol.status == 1:
                t_ev = max(te[0] for te in sol.t_events if len(te))
                y_ev = [ye[0] for ye in sol.y_events if len(ye)][0]
                y = np.r_[y_ev, y[n:]] if n < 10 else np.array(y_ev, dtype=float)
                for i in (8, 9):
                    if y[i] <= 1e-15:
                        y[i] = 0.0
                t = t_ev
                continue
            y_last = sol.y[:, -1]
            y = np.r_[y_last, y[n:]] if n < 10 else y_last.copy()
            break

        if rows:
            rows.pop()   # one sample at the boundary, with the new segment's rates
        for tt, yy in zip(out_t, out_y):
            yy = np.array(yy, dtype=float)
            yy[8:] = np.maximum(yy[8:], 0.0)
            r = rates_hybrid(yy, medium, op, **kw)
            stored = float(np.dot(caps * counts, yy[:4] - T0))
            rows.append(dict(
                time_s=tt, phase=phase, battery_C=yy[0], esc_C=yy[1], motor_C=yy[2], sink_C=yy[3],
                battery_energy_used_J=yy[4], shaft_energy_J=yy[5], cooling_energy_J=yy[6],
                rejected_heat_J=yy[7], stored_thermal_J=stored,
                energy_residual_J=yy[4] - (yy[5] + yy[6] + yy[7]) - stored,
                soc=battery.initial_soc - yy[4] / battery.energy_j,
                motor_film_g=yy[8] * 1000, sink_film_g=yy[9] * 1000, **r))
        t_start += duration
    return pd.DataFrame(rows)


def first_crossing(df, column, limit, after=None):
    """First logged time at which df[column] >= limit (optionally after a time), or None."""
    d = df if after is None else df[df.time_s > after]
    over = d[d[column] >= limit]
    return float(over.time_s.iloc[0]) if len(over) else None


# ============================================================
# 8. STEADY STATES (§10.1 RC-4)
# ============================================================

def _bisect_increasing(f, lo, hi, n=100):
    """Root of an increasing f on [lo, hi] (f(lo) <= 0 <= f(hi))."""
    for _ in range(n):
        mid = 0.5 * (lo + hi)
        if f(mid) > 0:
            hi = mid
        else:
            lo = mid
    return 0.5 * (lo + hi)


def steady_water(wi, refit=REFIT, sea=DUBAI, system=SYSTEM, motor=MOTOR, esc=ESC, heatsink=HEATSINK,
                 circuit=CIRCUIT):
    """Per-branch steady motor, ESC and sink temperatures under water."""
    if not isinstance(wi, WaterInput):
        wi = WaterInput(thrust=float(wi))
    Tw = sea.sea_temp
    y = np.array([Tw, Tw, Tw, Tw, 0, 0, 0, 0, 0, 0], dtype=float)

    def motor_balance(Tm):
        yy = y.copy()
        yy[2] = Tm
        r = rates_hybrid(yy, "water", wi, refit=refit, sea=sea, system=system, motor=motor, esc=esc,
                         heatsink=heatsink, circuit=circuit)
        return r["motor_rejection_W"] - r["motor_heat_W"]

    Tm = _bisect_increasing(motor_balance, Tw - 1.0, Tw + 400.0)
    prop, cal = coefficients(circuit, system, BATTERY, motor, esc, FAN, heatsink)
    op = water_propulsion(wi.thrust, Tm, sea, circuit=circuit, system=water_prop_system(system, refit), motor=motor,
                          esc=esc, heatsink=heatsink, prop=prop, cal=cal,
                          speed=wi.speed if wi.advance is None else wi.advance,
                          gear_ratio=refit.gear_ratio, gear_eta=refit.gear_eta_water,
                          kappa_int=refit.kappa_int if refit.coaxial else 1.0)
    q_e = op["esc_heat_W"]
    Th = _bisect_increasing(
        lambda T: sink_convection_water(T, wi.speed, sea, system, heatsink)["conductance"] * (T - Tw) - q_e,
        Tw, Tw + 400.0)
    yy = y.copy()
    yy[2] = Tm
    r = rates_hybrid(yy, "water", wi, refit=refit, sea=sea, system=system, motor=motor, esc=esc,
                     heatsink=heatsink, circuit=circuit)
    return dict(motor_C=Tm, sink_C=Th, esc_C=Th + q_e * esc.contact_resistance, op=op,
                motor_h=r["motor_h_W_m2K"], motor_G=r["motor_total_conductance_W_K"],
                sink_G=sink_convection_water(Th, wi.speed, sea, system, heatsink)["conductance"],
                total_power_W=system.n_motors * op["branch_power_W"])


# ============================================================
# 9. MASS, BUOYANCY, HYDROSTATICS, DRAG, ENTRY AND EXIT (§5)
# ============================================================

def refit_mass(refit=REFIT, system=SYSTEM, battery=BATTERY, esc=ESC, fan=FAN, heatsink=HEATSINK, water=0.0):
    """Mass of the configuration [kg] (§5.1), plus any retained water."""
    m = aircraft_mass(system, battery, esc, fan, heatsink, include_payload=refit.pod)
    if not refit.fans:
        m -= system.n_fans * fan.mass
    if refit.potting != "none":
        m += system.n_motors * refit.potting_mass_per_motor
    if refit.hull != "none":
        tube = {"acrylic": refit.hull_tube_mass_acrylic, "aluminium": refit.hull_tube_mass_aluminium}[refit.hull]
        m += tube + 2 * refit.flange_mass + refit.end_cap_mass + refit.penetrator_mass
    if refit.ballast:
        m += refit.ballast_mass
    m += system.n_motors * (refit.gearbox_mass + refit.servo_mass)      # R5b (W20)
    return m + water


def outside_solids_volume(refit=REFIT, system=SYSTEM, heatsink=HEATSINK):
    """Displacement outside the hull [m^3] (§5.2; densities are estimates)."""
    v = (system.frame_mass / 1550.0                         # carbon, tubes flooded
         + system.n_motors * 0.150 / 6000.0                 # motors, solid
         + system.n_motors * system.propeller_mass / 1500.0
         + system.n_heatsinks * heatsink.mass / 2700.0
         + system.wiring_mass / 3000.0
         + system.mounting_mass / 2000.0)
    if refit.ballast:
        v += refit.ballast_mass / 2000.0
    # R5b (W20): flooded gearbox (steel and plastic gears, 4000 kg/m^3) and
    # sealed servo (1800 kg/m^3), estimates
    v += system.n_motors * (refit.gearbox_mass / 4000.0 + refit.servo_mass / 1800.0)
    return v


def hull_volume(refit=REFIT):
    """Hull envelope: tube + two flanges as cylinders of the tube OD [m^3]."""
    if refit.hull == "none":
        return 0.0
    return math.pi / 4 * refit.hull_od**2 * (refit.hull_length + 2 * refit.flange_length)


def hull_internal_volume(refit=REFIT):
    return math.pi / 4 * refit.hull_id**2 * refit.hull_length


def displaced_volume(refit=REFIT, fill=0.5, system=SYSTEM, heatsink=HEATSINK):
    """Displaced volume [m^3]; the piston tank trims it, neutral at half full."""
    if refit.hull == "none":
        raise ValueError("Displacement is only budgeted for the hulled refit (§5.2).")
    if not 0 <= fill <= 1:
        raise ValueError("Tank fill must be between 0 and 1.")
    v = outside_solids_volume(refit, system, heatsink) + hull_volume(refit)
    if refit.pod:
        v += refit.pod_volume
    if refit.ballast:
        v -= (fill - 0.5) * refit.tank_volume
    return v


def net_buoyancy(refit=REFIT, fill=0.5, sea=DUBAI, system=SYSTEM, **kw):
    """Upward buoyancy minus weight in water [N] (W9). Positive: rises."""
    rho = seawater(sea.sea_temp, sea.salinity)["rho"]
    return (rho * displaced_volume(refit, fill, system) - refit_mass(refit, system, **kw)) * system.gravity


def drag_force(speed, sea=DUBAI, CdA=0.05):
    """Quadratic drag 1/2 rho CdA v^2 [N]; forward CdA 0.05 (her F4), vertical 0.10 (W10)."""
    return 0.5 * seawater(sea.sea_temp, sea.salinity)["rho"] * CdA * speed**2


def terminal_speed(net_force, sea=DUBAI, CdA=0.10):
    """Speed at which drag balances a net force [m/s] (§5.4)."""
    return math.sqrt(2 * abs(net_force) / (seawater(sea.sea_temp, sea.salinity)["rho"] * CdA))


def added_mass(refit=REFIT, sea=DUBAI, Ca=0.5):
    """m_a = C_a rho V (W11) [kg]."""
    return Ca * seawater(sea.sea_temp, sea.salinity)["rho"] * displaced_volume(refit)


def max_swim_speed(sea=DUBAI, system=SYSTEM, CdA=0.05, circuit=CIRCUIT, refit=None):
    """All motors flat out, thrust along the motion (§5.4, W19) [m/s]: the
    speed where n T_max(V) (the props' thrust falls as the water comes in
    faster, W19) meets the drag 1/2 rho CdA V^2. CdA 0.05: a level body
    (§5.4); the game's swim pitches the props flat on, 0.10 (SW2)."""
    rho = seawater(sea.sea_temp, sea.salinity)["rho"]
    lo, hi = 0.0, 10.0
    for _ in range(80):
        v = 0.5 * (lo + hi)
        if system.n_motors * max_water_thrust(circuit, system, speed=v, refit=refit) >= 0.5 * rho * CdA * v * v:
            lo = v
        else:
            hi = v
    return lo


def entry_impact(speed, radius, mass, sea=DUBAI, system=SYSTEM):
    """Flat-entry slam, order of magnitude (§5.6): m_a = 4/3 rho a^3, F = m_a v^2 / a.
    Returns (force [N], in g)."""
    m_a = 4.0 / 3.0 * seawater(sea.sea_temp, sea.salinity)["rho"] * radius**3
    F = m_a * speed**2 / radius
    return F, F / (mass * system.gravity)


def hover_throttle(mass, system=SYSTEM):
    """Her S1 table inverted for a hover at this mass; raises outside the data."""
    kgf = mass * system.gravity / system.n_motors / system.newtons_per_kgf
    if not THRUST_DATA[0] <= kgf <= THRUST_DATA[-1]:
        raise ValueError("Required hover thrust is outside the manufacturer data range.")
    return float(np.interp(kgf, THRUST_DATA, THROTTLE_DATA))


def thrust_to_weight(mass, system=SYSTEM, refit=None):
    """Maximum published static thrust over weight (through the geared
    drive's direct path, W20: the thrust at geared_max_throttle)."""
    top = THRUST_DATA[-1] if refit is None else float(np.interp(geared_max_throttle(refit, system), THROTTLE_DATA, THRUST_DATA))
    return system.n_motors * top * system.newtons_per_kgf / (mass * system.gravity)


def spin_up_torque(rpm, sea=DUBAI, system=SYSTEM, motor=MOTOR, esc=ESC):
    """Torque and current to keep turning at an AIR rpm in water (§4.4: stop the motors first)."""
    Q = propeller_coefficients(system, motor, esc)["CQ"] * seawater(sea.sea_temp, sea.salinity)["rho"] * (rpm / 60) ** 2 * system.propeller_diameter**5
    return Q, Q / torque_constant(motor)


def boyle_volume(volume, depth, sea=DUBAI, system=SYSTEM):
    """A flexible gas volume at depth (§5.3: why the tank must be rigid)."""
    return volume * sea.p_atm / hydrostatic_pressure(depth, sea, system)
