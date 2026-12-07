"""
AME 310 - Fall 2026
Victoria Rojas

File: plunge.py

Purpose:
    The plunge dive (docs/aquatic_model.md §5.9): a body that folds its
    wings, falls through the air, hits the water and coasts down on its
    momentum until drag and buoyancy stop it. Two divers share the same
    equations: the AquaMAV drone [A5] and a northern gannet.

    The dive is an energy ledger, the First Law applied to the diver
    and the water around it:

        m g h + 1/2 m v_0^2 = 1/2 m v_e^2 + W_air          (air phase)
        1/2 m v_e^2 = 1/2 (m + m_a) v_1^2 + E_slam         (entry, momentum)
        1/2 (m + m_a) v_1^2 + m g z_max
                    = W_water + W_buoy(z_max)               (water phase)

    Every joule of drag work and slam loss ends as internal energy of
    the air or the sea, an irreversible process: the dive generates
    entropy S_gen = W_air / T_air + (E_slam + W_water) / T_sea
    (both reservoirs at constant temperature, so the exergy destroyed
    is T_0 S_gen with T_0 the dead state).

Equations (assumptions PD1-PD8 in §5.9):

    Air phase, a 2-D point mass with drag only (wings folded, PD2):
        m dv/dt = m g - 1/2 rho_a C_D,a S_a |v| v
    Entry (von Karman's momentum theory, PD4):
        (m + m_a) v_1 = m v_e
    Water phase, along the straight entry path at angle gamma (PD3):
        (m + m_a) dv/dt = (m g - rho_w g V(z)) sin(gamma) - 1/2 rho_w C_D S v^2
    Buoyant air compressed isothermally (Boyle, PD5):
        V(z) = V_body + V_air p_atm / (p_atm + rho_w g z)

Units: SI, deg C.

Revision History:
    Date          Description
    --------------------------------------------------------
    2026-12-06    The plunge dive: AquaMAV against a northern gannet
"""

import math
from dataclasses import dataclass, replace

from aerotherm_model.aquatic import DUBAI, SeaParameters, seawater
from aerotherm_model.parameters import SYSTEM

R_AIR = 287.05          # J/(kg K), dry air
KELVIN = 273.15

DT_AIR = 1e-3           # s, RK4 step in the air
DT_WATER = 1e-4         # s, RK4 step in the water (the stop takes 0.1-2 s)
MAX_TIME = 60.0         # s, either phase


# ============================================================
# 1. DIVERS
# ============================================================

@dataclass(frozen=True)
class Diver:
    """A plunge diver with its wings folded.

    volume_body is the incompressible displaced volume (tissue, hull);
    air_volume the air at the surface that compresses with depth (a
    bird's plumage and air sacs, PD5). The drag coefficients are on
    their own reference areas, as published.
    """

    name: str
    mass: float              # kg
    volume_body: float       # m^3
    air_volume: float        # m^3 at p_atm
    cd_water: float          # folded, in water
    ref_area_water: float    # m^2, the area cd_water is on
    cd_air: float            # folded, in air
    ref_area_air: float      # m^2, the area cd_air is on
    added_mass_coeff: float  # axial C_a: m_a = C_a rho_w V_0 (PD4)


# AquaMAV [A5]: Table 1 (201.3 g), Table 3 (wings folded: C_D 0.0312 in
# water, 0.0410 in air, both on the open wing area 0.056 m^2, Table 2),
# Table 4 (265 g of fresh water displaced, tank empty: 2.65e-4 m^3).
# Its hull is rigid: no compressible air (its tail tank fills through a
# check valve far slower than the dive, [A5] §6.2, so it stays empty).
# C_a from Lamb's prolate spheroid at the fineness ratio of PD4.
AQUAMAV = Diver(
    name="AquaMAV",
    mass=0.2013,
    volume_body=0.265 / 1000.0,
    air_volume=0.0,
    cd_water=0.0312,
    ref_area_water=0.056,
    cd_air=0.0410,
    ref_area_air=0.056,
    added_mass_coeff=float("nan"),   # set below, after Lamb's formula
)
# Its fuselage and boom are slender ([A5] Fig. 3: no dimensions are
# given); fineness 10 is an estimate from the photographs. The depth
# moves 2-4 % between fineness 6 and 20 and with no added mass at all
# (PD4, tests/test_plunge.py), so the estimate barely matters.
AQUAMAV_FINENESS = 10.0


# ============================================================
# 2. ADDED MASS (Lamb's prolate spheroid, axial motion)
# ============================================================

def prolate_axial_added_mass(fineness):
    """Axial added-mass coefficient k_1 = m_a / (rho V) of a prolate
    spheroid of length / diameter `fineness` (Lamb, Hydrodynamics,
    6th ed., §373): alpha_0 = 2 (1 - e^2)/e^3 (atanh(e) - e),
    k_1 = alpha_0 / (2 - alpha_0)."""
    if fineness <= 1.0:
        return 0.5                      # sphere
    e = math.sqrt(1.0 - 1.0 / fineness**2)
    a0 = 2.0 * (1.0 - e * e) / e**3 * (math.atanh(e) - e)
    return a0 / (2.0 - a0)


AQUAMAV = replace(AQUAMAV, added_mass_coeff=prolate_axial_added_mass(AQUAMAV_FINENESS))


# ============================================================
# 3. ENVIRONMENT
# ============================================================

def air_density(air_temp, p_atm=101325.0):
    """Dry air as an ideal gas [kg/m^3] (PD6)."""
    return p_atm / (R_AIR * (air_temp + KELVIN))


def displaced_volume(diver, depth, rho_w, sea=DUBAI, g=SYSTEM.gravity):
    """V(z) [m^3]: the body plus its air, compressed isothermally (PD5)."""
    z = max(depth, 0.0)
    return diver.volume_body + diver.air_volume * sea.p_atm / (sea.p_atm + rho_w * g * z)


def buoyancy_work(diver, depth, rho_w, sea=DUBAI, g=SYSTEM.gravity):
    """W_buoy(z) = integral_0^z rho_w g V(z') dz' [J], closed form."""
    p = sea.p_atm
    a = rho_w * g
    return a * diver.volume_body * depth + p * diver.air_volume * math.log((p + a * depth) / p)


# ============================================================
# 4. THE DIVE
# ============================================================

def _rk4(f, y, dt):
    k1 = f(y)
    k2 = f([a + 0.5 * dt * b for a, b in zip(y, k1)])
    k3 = f([a + 0.5 * dt * b for a, b in zip(y, k2)])
    k4 = f([a + dt * b for a, b in zip(y, k3)])
    return [a + dt / 6.0 * (p + 2 * q + 2 * r + s) for a, p, q, r, s in zip(y, k1, k2, k3, k4)]


def air_phase(diver, height, speed=0.0, angle=90.0, air_temp=15.0, p_atm=101325.0,
              g=SYSTEM.gravity, dt=DT_AIR):
    """Fall from `height` [m] above the water, starting at `speed` [m/s]
    along `angle` [deg below the horizontal], wings folded (PD2).

    Returns the entry speed and angle, the time and the drag work [J].
    """
    if height < 0:
        raise ValueError("height must be >= 0")
    rho = air_density(air_temp, p_atm)
    k = 0.5 * rho * diver.cd_air * diver.ref_area_air / diver.mass
    a = math.radians(angle)
    m = diver.mass

    # y = [x, z (height), vx, vz (up), drag work]
    def f(y):
        vx, vz = y[2], y[3]
        v = math.hypot(vx, vz)
        return [vx, vz, -k * v * vx, -g - k * v * vz, m * k * v**3]

    y = [0.0, height, speed * math.cos(a), -speed * math.sin(a), 0.0]
    t = 0.0
    while y[1] > 0.0:
        if t > MAX_TIME:
            raise RuntimeError("air phase did not reach the water")
        y_new = _rk4(f, y, dt)
        if y_new[1] <= 0.0:
            # Last partial step to the surface: the step whose RK4 end
            # lands on z = 0, found by bisection on the step size.
            lo, hi = 0.0, dt
            for _ in range(60):
                mid = 0.5 * (lo + hi)
                if _rk4(f, y, mid)[1] > 0.0:
                    lo = mid
                else:
                    hi = mid
            y = _rk4(f, y, hi)
            t += hi
            break
        y, t = y_new, t + dt
    vx, vz = y[2], y[3]
    v = math.hypot(vx, vz)
    return {
        "speed": v,
        "angle": math.degrees(math.atan2(-vz, vx)) if v > 0 else angle,
        "time": t,
        "horizontal": y[0],
        "drag_work": y[4],
        "rho_air": rho,
    }


def water_phase(diver, entry_speed, angle=90.0, sea=DUBAI, g=SYSTEM.gravity, dt=DT_WATER,
                added_mass=True):
    """Coast down from the entry until the speed along the path is zero.

    Returns the depth reached, the path length, the time, the speed just
    after the entry (v_1), the slam loss, the drag and buoyancy work, and
    the First Law residual [J].
    """
    sw = seawater(sea.sea_temp, sea.salinity)
    rho = sw["rho"]
    m = diver.mass
    V0 = displaced_volume(diver, 0.0, rho, sea, g)
    m_a = diver.added_mass_coeff * rho * V0 if added_mass else 0.0
    M = m + m_a
    s_g = math.sin(math.radians(angle))
    c = 0.5 * rho * diver.cd_water * diver.ref_area_water

    v1 = m * entry_speed / M                   # PD4, momentum
    e_slam = 0.5 * m * entry_speed**2 - 0.5 * M * v1**2

    # y = [s (path), v, drag work]
    def f(y):
        z = y[0] * s_g
        net = (m - rho * displaced_volume(diver, z, rho, sea, g)) * g * s_g
        return [y[1], (net - c * y[1] * abs(y[1])) / M, c * abs(y[1]) ** 3]

    y = [0.0, v1, 0.0]
    t = 0.0
    trace = [(0.0, 0.0, v1)]
    while y[1] > 0.0:
        if t > MAX_TIME:
            break                               # a sinker: no stop (reported)
        y_new = _rk4(f, y, dt)
        if y_new[1] <= 0.0:
            lo, hi = 0.0, dt
            for _ in range(60):
                mid = 0.5 * (lo + hi)
                if _rk4(f, y, mid)[1] > 0.0:
                    lo = mid
                else:
                    hi = mid
            y = _rk4(f, y, hi)
            t += hi
            y[1] = 0.0
            trace.append((t, y[0] * s_g, 0.0))
            break
        y, t = y_new, t + dt
        if len(trace) < 100000:
            trace.append((t, y[0] * s_g, y[1]))

    depth = y[0] * s_g
    w_buoy = buoyancy_work(diver, depth, rho, sea, g)
    ke1 = 0.5 * M * v1**2
    ke_end = 0.5 * M * y[1] ** 2
    residual = ke1 + m * g * depth - w_buoy - y[2] - ke_end
    return {
        "depth": depth,
        "path": y[0],
        "time": t,
        "stopped": y[1] <= 0.0,
        "v1": v1,
        "added_mass": m_a,
        "slam_loss": e_slam,
        "drag_work": y[2],
        "buoyancy_work": w_buoy,
        "gravity_work": m * g * depth,
        "residual": residual,
        "rho_water": rho,
        "trace": trace,
    }


def stop_depth_closed_form(diver, entry_speed, angle=90.0, sea=DUBAI, g=SYSTEM.gravity, added_mass=True):
    """The water phase's depth by hand, for a diver with no compressible
    air (constant buoyancy, buoyant): with b = (rho V - m) g sin(gamma)/M
    and k = rho C_D S / (2 M), d(v^2)/ds = -2b - 2k v^2, so
    s_max = ln(1 + k v_1^2 / b) / (2k) and z_max = s_max sin(gamma)."""
    if diver.air_volume != 0.0:
        raise ValueError("closed form needs constant buoyancy")
    rho = seawater(sea.sea_temp, sea.salinity)["rho"]
    V = diver.volume_body
    m = diver.mass
    M = m + (diver.added_mass_coeff * rho * V if added_mass else 0.0)
    s_g = math.sin(math.radians(angle))
    b = (rho * V - m) * g * s_g / M
    k = rho * diver.cd_water * diver.ref_area_water / (2.0 * M)
    v1 = m * entry_speed / M
    if b <= 0:
        raise ValueError("closed form is for a buoyant diver")
    return math.log(1.0 + k * v1**2 / b) / (2.0 * k) * s_g


def plunge(diver, height, speed=0.0, angle=90.0, sea=DUBAI, air_temp=None, g=SYSTEM.gravity,
           added_mass=True):
    """The whole dive: air, entry, water. air_temp defaults to the sea's."""
    t_air = sea.sea_temp if air_temp is None else air_temp
    air = air_phase(diver, height, speed, angle, t_air, sea.p_atm, g)
    water = water_phase(diver, air["speed"], air["angle"], sea, g, added_mass=added_mass)
    e_start = diver.mass * g * height + 0.5 * diver.mass * speed**2
    s_gen = air["drag_work"] / (t_air + KELVIN) + (water["slam_loss"] + water["drag_work"]) / (sea.sea_temp + KELVIN)
    return {
        "air": air,
        "water": water,
        "entry_speed": air["speed"],
        "entry_angle": air["angle"],
        "depth": water["depth"],
        "energy_start": e_start,
        "entropy_generated": s_gen,
    }


# ============================================================
# 5. THE NORTHERN GANNET AND ITS SEA (PD7-PD9)
# ============================================================

# Bass Rock, Firth of Forth, in August: sea 14 C (long-term August mean,
# [B10]), air 18 C (mean daily maximum, [B10]), salinity 34.5 g/kg (the
# North East Scotland range 34.44-34.82, [B11]). Only the sea's
# temperature and salinity (its density) and the pressure are used here.
BASS_ROCK = SeaParameters(sea_temp=14.0, salinity=34.5)
BASS_ROCK_AIR = 18.0                 # deg C

GANNET_MASS = 2.89                   # kg, Bass Rock adults, n = 40 [B7]
GANNET_AIR_PER_KG = 0.2e-3           # m^3/kg at the surface, PD8 (estimate, swept 0.05-0.4 L/kg)
GANNET_FINENESS = 6.0                # PD4 (estimate)

# PD9: no whole-gannet drag has been measured, so its drag area is the one
# that makes its deepest momentum-only dive the measured 11 m [B8]: a
# vertical fall from rest from 45 m (the top of the 5-45 m range in [A26];
# [B8]: starting higher adds little), Bass Rock sea and air. The same
# folded drag area is used in the air (its effect there is small: a
# 45 m fall loses 0.7 % of its speed to drag).
GANNET_CEILING_HEIGHT = 45.0         # m
GANNET_CEILING_DEPTH = 11.0          # m [B8]
GANNET_DRAG_AREA = 1.40543e-3        # m^2, fit_gannet_drag_area() (tests/test_plunge.py checks it)


def gannet(drag_area=None, air_per_kg=GANNET_AIR_PER_KG, fineness=GANNET_FINENESS, sea=BASS_ROCK):
    """The northern gannet as a Diver (PD7-PD9).

    Its tissue is taken neutral in the sea (PD7), so all its buoyancy is
    the air in its plumage and air sacs, which Boyle's law squeezes (PD5).
    The drag area is quoted on the frontal area of a prolate spheroid of
    its volume and fineness, the shape Lamb's added mass assumes."""
    m = GANNET_MASS
    rho = seawater(sea.sea_temp, sea.salinity)["rho"]
    v_body = m / rho
    v_air = air_per_kg * m
    diameter = (6.0 * (v_body + v_air) / (math.pi * fineness)) ** (1.0 / 3.0)
    area = math.pi * diameter**2 / 4.0
    cda = GANNET_DRAG_AREA if drag_area is None else drag_area
    return Diver(
        name="Northern gannet",
        mass=m,
        volume_body=v_body,
        air_volume=v_air,
        cd_water=cda / area,
        ref_area_water=area,
        cd_air=cda / area,
        ref_area_air=area,
        added_mass_coeff=prolate_axial_added_mass(fineness),
    )


def fit_gannet_drag_area(air_per_kg=GANNET_AIR_PER_KG, fineness=GANNET_FINENESS, sea=BASS_ROCK,
                         air_temp=BASS_ROCK_AIR, height=GANNET_CEILING_HEIGHT, depth=GANNET_CEILING_DEPTH):
    """PD9: the drag area [m^2] whose vertical dive from rest from `height`
    reaches `depth` (bisection on log C_D S; depth falls as drag rises)."""
    lo, hi = math.log(1e-5), math.log(0.1)
    for _ in range(48):
        mid = 0.5 * (lo + hi)
        d = gannet(math.exp(mid), air_per_kg, fineness, sea)
        if plunge(d, height, 0.0, 90.0, sea, air_temp)["depth"] > depth:
            lo = mid
        else:
            hi = mid
    return math.exp(0.5 * (lo + hi))
