"""The plunge dive (aerotherm_model/plunge.py, docs/aquatic_model.md §5.9):
each equation checked by hand or against a closed form, the First Law
closed, and the AquaMAV against its paper [A5]."""

import math
from dataclasses import replace

import pytest

from aerotherm_model import plunge as p
from aerotherm_model.aquatic import DUBAI, SeaParameters, seawater

G = 9.81
FRESH = SeaParameters(sea_temp=20.0, salinity=0.0)
RHO_SEA = seawater(DUBAI.sea_temp, DUBAI.salinity)["rho"]


def no_air_drag(d):
    return replace(d, cd_air=0.0)


# ---------------------------------------------------------------- the pieces

@pytest.mark.parametrize("fineness, k1", [(1.0, 0.5), (2.0, 0.210), (4.0, 0.082), (6.0, 0.045), (10.0, 0.021)])
def test_lamb_axial_added_mass_matches_his_table(fineness, k1):
    # Lamb, Hydrodynamics §373 (also Newman, Marine Hydrodynamics, Fig. 4.8)
    assert p.prolate_axial_added_mass(fineness) == pytest.approx(k1, abs=6e-4)


def test_air_density_is_the_ideal_gas_and_isa_at_15_c():
    assert p.air_density(15.0) == pytest.approx(1.2250, abs=5e-5)
    assert p.air_density(33.0) == pytest.approx(101325 / (287.05 * 306.15), rel=1e-12)


def test_boyle_buoyancy_work_is_the_integral_of_the_buoyancy():
    d = replace(p.AQUAMAV, air_volume=1.0e-3)
    z, n = 7.3, 20000
    h = z / n
    num = sum(RHO_SEA * G * p.displaced_volume(d, (i + 0.5) * h, RHO_SEA) * h for i in range(n))
    assert p.buoyancy_work(d, z, RHO_SEA) == pytest.approx(num, rel=1e-8)
    # the air is squeezed: half its volume at 1 atm of water
    z_half = DUBAI.p_atm / (RHO_SEA * G)
    assert p.displaced_volume(d, z_half, RHO_SEA) - d.volume_body == pytest.approx(0.5e-3, rel=1e-12)


# ---------------------------------------------------------------- air phase

@pytest.mark.parametrize("h, v0", [(0.5, 0.0), (10.0, 0.0), (30.0, 5.0)])
def test_air_phase_without_drag_is_free_fall(h, v0):
    d = no_air_drag(p.AQUAMAV)
    a = p.air_phase(d, h, v0, 90.0)
    assert a["speed"] == pytest.approx(math.sqrt(v0**2 + 2 * G * h), rel=1e-9)
    t = (-v0 + math.sqrt(v0**2 + 2 * G * h)) / G
    assert a["time"] == pytest.approx(t, abs=1e-9)
    assert a["drag_work"] == 0.0


def test_air_phase_reaches_the_terminal_speed_and_closes_the_energy():
    d = p.AQUAMAV
    rho = p.air_density(15.0)
    v_t = math.sqrt(2 * d.mass * G / (rho * d.cd_air * d.ref_area_air))
    a = p.air_phase(d, 2000.0, 0.0, 90.0, air_temp=15.0)
    assert a["speed"] == pytest.approx(v_t, rel=1e-6)
    # m g h = 1/2 m v^2 + W_drag
    e = d.mass * G * 2000.0
    assert 0.5 * d.mass * a["speed"] ** 2 + a["drag_work"] == pytest.approx(e, rel=1e-9)


def test_air_phase_energy_closes_on_a_slanted_dive():
    d = p.AQUAMAV
    a = p.air_phase(d, 40.0, 12.0, 30.0, air_temp=15.0)
    e = d.mass * G * 40.0 + 0.5 * d.mass * 12.0**2
    assert 0.5 * d.mass * a["speed"] ** 2 + a["drag_work"] == pytest.approx(e, rel=1e-9)
    # gravity pulls the path toward the vertical
    assert 30.0 < a["angle"] < 90.0


# ---------------------------------------------------------------- entry and water phase

def test_entry_conserves_momentum_and_loses_the_added_mass_share():
    d = replace(p.AQUAMAV, added_mass_coeff=0.3)
    w = p.water_phase(d, 10.0, 90.0)
    m, ma = d.mass, w["added_mass"]
    assert ma == pytest.approx(0.3 * RHO_SEA * d.volume_body, rel=1e-12)
    assert (m + ma) * w["v1"] == pytest.approx(m * 10.0, rel=1e-12)
    assert w["slam_loss"] == pytest.approx(0.5 * m * 100.0 * ma / (m + ma), rel=1e-12)


@pytest.mark.parametrize("v", [3.0, 9.1, 20.0, 36.6])
@pytest.mark.parametrize("angle", [60.0, 90.0])
@pytest.mark.parametrize("added", [True, False])
def test_water_phase_matches_the_closed_form(v, angle, added):
    d = p.AQUAMAV
    w = p.water_phase(d, v, angle, added_mass=added)
    assert w["stopped"]
    assert w["depth"] == pytest.approx(p.stop_depth_closed_form(d, v, angle, added_mass=added), rel=1e-7)


@pytest.mark.parametrize("v", [5.0, 20.0, 36.6])
def test_water_phase_closes_the_first_law(v):
    d = replace(p.AQUAMAV, air_volume=0.5e-4)   # compressible air too
    w = p.water_phase(d, v, 75.0)
    ke = 0.5 * (d.mass + w["added_mass"]) * w["v1"] ** 2
    assert abs(w["residual"]) < 1e-8 * ke


def test_whole_dive_entropy_is_the_dissipation_over_temperature():
    d = p.AQUAMAV
    r = p.plunge(d, 20.0, 10.0, 90.0, air_temp=41.9)
    a, w = r["air"], r["water"]
    s = a["drag_work"] / (41.9 + 273.15) + (w["slam_loss"] + w["drag_work"]) / (DUBAI.sea_temp + 273.15)
    assert r["entropy_generated"] == pytest.approx(s, rel=1e-12)
    # all the energy is accounted for: start = air drag + slam + water drag + buoyancy work - gravity work in water
    total = a["drag_work"] + w["slam_loss"] + w["drag_work"] + w["buoyancy_work"] - w["gravity_work"]
    assert total == pytest.approx(r["energy_start"], rel=1e-8)


# ---------------------------------------------------------------- AquaMAV against [A5]

def test_aquamav_data_are_the_papers():
    d = p.AQUAMAV
    assert d.mass == 0.2013                            # Table 1
    assert (d.cd_water, d.cd_air, d.ref_area_water) == (0.0312, 0.0410, 0.056)   # Tables 2-3
    assert d.volume_body * 1000.0 == pytest.approx(0.265)   # Table 4, fresh water
    assert d.air_volume == 0.0


def test_aquamav_floats():
    # 265 g of water displaced against 201.3 g: it comes back up ([A5] Table 4)
    assert RHO_SEA * p.AQUAMAV.volume_body > p.AQUAMAV.mass


def test_aquamav_terminal_dive_speed_is_inside_the_papers_bracket():
    # [A5] §6.1: 36.6 m/s with the folded wing's residual lift, 39.9 m/s with none
    a = p.air_phase(p.AQUAMAV, 2000.0, 10.0, 90.0, air_temp=15.0)
    assert 36.6 < a["speed"] < 39.9


@pytest.mark.parametrize("v", [5.0, 9.1, 20.0, 36.6])
def test_aquamav_stops_within_a_metre(v):
    # [A5] §6.2: "arrest the vehicle within approximately 1 m"
    assert p.water_phase(p.AQUAMAV, v, 90.0)["depth"] < 1.0


def test_aquamav_speed_barely_buys_depth():
    # [A5] §6.2: "Increasing the impact speed yields no significant increase in dive depth"
    d10 = p.water_phase(p.AQUAMAV, 10.0, 90.0)["depth"]
    d35 = p.water_phase(p.AQUAMAV, 35.0, 90.0)["depth"]
    assert d35 / d10 < 1.6 and d35 - d10 < 0.35


def test_aquamav_against_the_papers_simulation():
    # [A5] Fig. 14b, 90 deg curve, digitised (fresh water, no added mass,
    # the paper's wind-tunnel coefficients): 0.81, 0.98, 1.08 m at 10, 20,
    # 30 m/s. With the flume-measured C_D (Table 3) the model is shallower,
    # the direction the paper itself expects (§7.1: more drag in water);
    # a single C_D of 0.0215 reproduces its curve within 6 % over 10-35 m/s.
    paper = {10: 0.810, 15: 0.907, 20: 0.980, 25: 1.032, 30: 1.077, 35: 1.117}
    ours = {v: p.stop_depth_closed_form(p.AQUAMAV, v, 90.0, FRESH, added_mass=False) for v in paper}
    for v, z in paper.items():
        assert 0.65 * z < ours[v] < z
    fit = replace(p.AQUAMAV, cd_water=0.0215)
    for v, z in paper.items():
        assert p.stop_depth_closed_form(fit, v, 90.0, FRESH, added_mass=False) == pytest.approx(z, rel=0.065)


def test_aquamav_added_mass_barely_matters():
    # PD4: its fineness is an estimate; any slender value moves the depth a few per cent
    base = p.water_phase(p.AQUAMAV, 20.0, 90.0)["depth"]
    for ca in (0.0, p.prolate_axial_added_mass(6.0), p.prolate_axial_added_mass(20.0)):
        z = p.water_phase(replace(p.AQUAMAV, added_mass_coeff=ca), 20.0, 90.0)["depth"]
        assert abs(z / base - 1.0) < 0.04


def test_aquamav_entry_speed_against_the_papers_dive_simulation():
    # [A5] Fig. 13a: from level flight at 8-18 m/s, every start reaches about
    # 33.7 m/s at the water from 100 m (read off the figure). Without the
    # folded wing's residual lift (PD2) our path is steeper and shorter
    # (Fig. 13b-c), but the speed, set by drag, agrees within 4 %.
    for v0 in (8.0, 10.0, 18.0):
        a = p.air_phase(p.AQUAMAV, 100.0, v0, 0.0, air_temp=15.0)
        assert a["speed"] == pytest.approx(33.7, rel=0.04)
        assert a["angle"] > 59.0          # [A5]: -59 to -67 deg; ours steeper (no lift)


# ---------------------------------------------------------------- the gannet

GAN = p.gannet()
SEA, AIR = p.BASS_ROCK, p.BASS_ROCK_AIR


def test_gannet_drag_area_is_the_fit_to_the_11_m_ceiling():
    assert p.fit_gannet_drag_area() == pytest.approx(p.GANNET_DRAG_AREA, rel=1e-5)
    r = p.plunge(GAN, 45.0, 0.0, 90.0, SEA, AIR)
    assert r["depth"] == pytest.approx(11.0, abs=2e-3)


def test_gannet_falling_30_m_enters_at_the_published_24_m_s():
    # [A26] (after Lee & Reddish 1981): up to 24 m/s
    assert p.plunge(GAN, 30.0, 0.0, 90.0, SEA, AIR)["entry_speed"] == pytest.approx(24.0, abs=0.3)


def test_gannet_mean_descent_speed_matches_the_loggers():
    # [B9]: 2.87 +- 1.53 m/s descending on momentum (Cape gannets)
    for h in (10.0, 20.0, 37.0, 45.0):
        w = p.plunge(GAN, h, 0.0, 90.0, SEA, AIR)["water"]
        assert 2.87 - 1.53 < w["depth"] / w["time"] < 2.87 + 1.53


def test_gannet_starting_higher_than_40_m_adds_little_depth():
    # [B8]: dives started above 40 m gain little extra depth
    z40, z105 = (p.plunge(GAN, h, 0.0, 90.0, SEA, AIR)["depth"] for h in (40.0, 105.0))
    assert z105 - z40 < 2.5 and z105 / z40 < 1.25


def test_gannet_drag_coefficient_is_between_smooth_and_feathered_models():
    # [B12]: a feathered 20 deg cone, C_D ~ 0.3 on its frontal area; feathers
    # about double a smooth body's. The fitted gannet sits between.
    assert 0.12 < GAN.cd_water < 0.30


def test_gannet_stays_buoyant_at_its_deepest_and_floats_back_up():
    # [B9]: the birds glide back up on their buoyancy
    rho = seawater(SEA.sea_temp, SEA.salinity)["rho"]
    assert rho * p.displaced_volume(GAN, 11.0, rho, SEA) > GAN.mass


@pytest.mark.parametrize("air_per_kg", [0.05e-3, 0.1e-3, 0.2e-3, 0.4e-3])
def test_gannet_conclusions_hold_across_the_air_volume_estimate(air_per_kg):
    # PD8 is an estimate: refit the drag for each air volume; the depth from
    # 20 m moves at most 0.5 m (6 %), and the gannet always dives > 10x the AquaMAV
    cda = p.fit_gannet_drag_area(air_per_kg)
    g = p.gannet(cda, air_per_kg)
    base = p.plunge(GAN, 20.0, 0.0, 90.0, SEA, AIR)["depth"]
    z = p.plunge(g, 20.0, 0.0, 90.0, SEA, AIR)["depth"]
    assert abs(z - base) < 0.06 * base
    mav = p.plunge(p.AQUAMAV, 20.0, 10.0, 0.0, SEA, AIR)["depth"]
    assert z > 10.0 * mav


def test_same_drag_area_fourteen_times_the_mass():
    # [A5] §7.2: the gannet's advantage is its mass. Its fitted drag area is
    # within 25 % of the AquaMAV's measured one.
    mav = p.AQUAMAV.cd_water * p.AQUAMAV.ref_area_water
    assert p.GANNET_DRAG_AREA / mav == pytest.approx(1.0, abs=0.25)
    assert GAN.mass / p.AQUAMAV.mass > 14.0


def test_gannet_first_law_closes():
    r = p.plunge(GAN, 37.0, 0.0, 90.0, SEA, AIR)
    a, w = r["air"], r["water"]
    total = a["drag_work"] + w["slam_loss"] + w["drag_work"] + w["buoyancy_work"] - w["gravity_work"]
    assert total == pytest.approx(r["energy_start"], rel=1e-9)
