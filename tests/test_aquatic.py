"""Checks on the hybrid air / water / air model (aerotherm_model/aquatic.py),
following the validation plan of docs/aquatic_model.md §10.3. The spec's
numbers come from analysis/aquatic_reference_cases.py; tolerances are
half the last printed digit unless stated."""

import math
from dataclasses import replace

import numpy as np
import pytest

from aerotherm_model import model, aquatic as aq
from aerotherm_model.aquatic import (
    DUBAI, DUBAI_FEBRUARY, REFIT, REFIT_UNFILLED, REFIT_FANS, NONE, CIRCUIT, PROP, CAL, SeaParameters, WaterInput,
    rates_hybrid, simulate_hybrid, steady_water, water_propulsion, propeller_operating_point, swim, dubai_system,
    refit_mass, hover_throttle, first_crossing, seawater,
)
from aerotherm_model.model import CoolingControl
from aerotherm_model.parameters import SYSTEM, BATTERY, MOTOR, ESC, FAN, HEATSINK, FLIGHT_PROFILE, aircraft_mass

CONTROLS = [
    CoolingControl("passive", 0.0),
    CoolingControl("constant", 1.0),
    CoolingControl("adaptive", 1.0, 45.0, 70.0),
    CoolingControl("adaptive", 0.5, 55.0, 80.0),
]
SYS_D = dubai_system()
RHO_W = seawater(33.0, 40.0)["rho"]
THR_REFIT = hover_throttle(refit_mass(REFIT))


def near(value, expected, tol):
    assert abs(value - expected) <= tol, f"{value} vs {expected} (tol {tol})"


@pytest.fixture(scope="module")
def cycle():
    """RC-8: 150 s air at the refit hover -> 120 s swim at 0.5 m/s -> 150 s air."""
    seg = [("Air 1", "air", 150.0, THR_REFIT), ("Swim", "water", 120.0, swim(0.5)), ("Air 2", "air", 150.0, THR_REFIT)]
    return dict(
        seg=seg,
        film=simulate_hybrid(seg, system=SYS_D),
        dry=simulate_hybrid(seg, refit=replace(REFIT, film_thickness=0.0), system=SYS_D),
        pod=simulate_hybrid(seg[:2] + [("Air 2", "air", 150.0, hover_throttle(refit_mass(REFIT) - 2.0))],
                            refit=replace(REFIT, pod=False), system=SYS_D),
    )


def at(df, t, col):
    return float(df.loc[np.isclose(df.time_s, t), col].iloc[0])


# ============================================================ 1. regression (§1.3)

@pytest.mark.parametrize("control", CONTROLS, ids=lambda c: f"{c.mode}-{c.speed}")
def test_air_path_of_her_drone_is_model_rates_exactly(control):
    for system in (SYSTEM, SYS_D):
        for T in ([25.0] * 4, [40.0, 70.0, 80.0, 60.0], [30.0, 90.0, 50.0, 85.0], [44.0, 64.5, 86.2, 62.4]):
            for thr in (0.5, 0.5697, 0.65, 0.85, 1.0):
                her = model.rates(T, thr, control, system)
                hyb = rates_hybrid(np.r_[T, np.zeros(6)], "air", thr, control, refit=NONE, system=system)
                for k, v in her.items():
                    if isinstance(v, float) and math.isnan(v):
                        assert math.isnan(hyb[k]), k
                    else:
                        assert hyb[k] == v, (k, hyb[k], v)   # bit for bit, stronger than 1e-12


@pytest.mark.parametrize("control", [CONTROLS[0], CONTROLS[1]], ids=["passive", "continuous"])
def test_simulate_hybrid_is_simulate_over_her_profile(control):
    a = model.simulate(control=control)
    b = simulate_hybrid(FLIGHT_PROFILE, refit=NONE, control=control)
    assert np.array_equal(a.time_s, b.time_s)
    for col in ["battery_C", "esc_C", "motor_C", "sink_C", "soc", "energy_residual_J"]:
        assert np.max(np.abs(a[col] - b[col])) < 1e-6, col
    assert (b.motor_film_g == 0).all() and (b.sink_film_g == 0).all()


# ============================================================ 2. properties (§2.2, RC-1)

def test_pure_water_at_25C_against_IAPWS():
    w = seawater(25.0, 0.0)
    near(w["rho"] / 997.05 - 1, 0, 5e-4)
    near(w["mu"] / 8.90e-4 - 1, 0, 1e-3)
    near(aq.psat_water(25.0) / 3169.9 - 1, 0, 1e-3)
    near(aq.hfg_water(25.0) / 2441.7e3 - 1, 0, 5e-4)
    # Sharqawy Eq. 53 as printed (a3 = -4.846e-2) is 5 % high: we use the full ASHRAE value
    T = 298.15
    printed = math.exp(-5.8002206e3 / T + 1.3914993 - 4.846e-2 * T + 4.1764768e-5 * T**2 - 1.4452093e-8 * T**3
                       + 6.5459673 * math.log(T))
    assert printed / 3169.9 > 1.04


def test_rc1_seawater_33C_40gkg():
    t, s = 33.0, 0.040
    rw = 9.999e2 + 2.034e-2 * t - 6.162e-3 * t**2 + 2.261e-5 * t**3 - 4.657e-8 * t**4
    rho = rw + s * (8.020e2 - 2.001 * t + 1.677e-2 * t**2 - 3.060e-5 * t**3 - 1.613e-5 * s * t**2)
    w = seawater(33.0, 40.0)
    assert abs(w["rho"] / rho - 1) < 1e-9
    near(rw, 994.62, 0.005)
    near(w["rho"], 1024.74, 0.005)
    near(w["cp"], 3979, 0.5)
    near(w["k"], 0.6191, 5e-5)
    near(w["mu"], 8.189e-4, 5e-8)
    near(w["Pr"], 5.26, 0.005)
    near(w["beta"], 3.50e-4, 5e-7)
    near(w["nu"], 7.99e-7, 5e-10)
    winter = seawater(21.0, 40.0)
    near(winter["rho"], 1028.5, 0.05)
    near(winter["Pr"], 7.01, 0.005)
    near(w["rho"] / seawater(33.0, 35.0)["rho"] - 1, 0.0037, 5e-5)       # Gulf floats 0.37 % more
    near((aq.hydrostatic_pressure(10.5) - 101325) / 1e3, 105.6, 0.05)
    near(aq.hydrostatic_pressure(10.5) / 1e5, 2.07, 0.005)
    near(aq.psat_water(27.2) / aq.psat_water(41.9), 0.442, 5e-4)         # RH 44.2 %


# ============================================================ 3. continuity calibration (§4.5)

def test_circuit_times_k_cal_reproduces_her_heats_at_hover():
    her = model.rates([25.0] * 4, CAL["hover_throttle"], CoolingControl())
    assert abs(CAL["k_cal"] * CAL["motor_heat_circuit"] - her["motor_heat_W"]) < 1e-9
    assert abs(CAL["R_esc"] * CAL["hover_current"]**2 - her["esc_heat_W"]) < 1e-9
    near(CAL["k_cal"], 1.643, 5e-4)
    near(CAL["R_esc"] * 1000, 39.7, 0.05)
    near(CAL["hover_current"], 11.05, 0.005)
    near(CAL["motor_heat_circuit"], 23.86, 0.005)
    assert aq.continuity_calibration(replace(CIRCUIT, calibrated=False))["k_cal"] == 1.0


# ============================================================ 4. similarity (RC-2, §4.1-4.2)

def test_rc2_same_thrust_scaling():
    rho_a = SYSTEM.air_density
    near(CAL["hover_rpm"] * math.sqrt(rho_a / RHO_W), 164.0, 0.05)
    near(math.sqrt(RHO_W / rho_a), 29.4, 0.05)
    near(PROP["CT"], 0.0838, 5e-5)
    near(PROP["CP"], 0.0228, 5e-5)
    near(PROP["torque_per_thrust"] * 1000, 16.52, 0.005)
    near(PROP["current_per_thrust"], 0.692, 5e-4)
    for T in (1.6, 6.4, 13.99, 41.0):
        w = propeller_operating_point(T, RHO_W, 25.0)
        a = propeller_operating_point(T, rho_a, 25.0)
        assert abs(w["torque_Nm"] - a["torque_Nm"]) < 1e-15            # same torque
        assert abs(w["phase_current_A"] - a["phase_current_A"]) < 1e-12  # same current, same copper heat
        assert abs(w["rpm"] / a["rpm"] - math.sqrt(rho_a / RHO_W)) < 1e-12
        assert abs(w["shaft_W"] / a["shaft_W"] - math.sqrt(rho_a / RHO_W)) < 1e-12   # power 1/29.4
    w = water_propulsion(CAL["hover_thrust"], 25.0)                        # §4.2 table
    near(w["torque_Nm"], 0.231, 5e-4)
    near(w["phase_current_A"], 10.98, 0.005)
    near(w["shaft_W"], 4.0, 0.05)
    near(w["motor_heat_W"], 14.2, 0.05)
    near(w["esc_heat_W"], 4.79, 0.005)
    near(w["branch_power_W"], 23.0, 0.05)


def test_zero_thrust_means_no_speed_current_or_heat():
    w = water_propulsion(0.0, 60.0)
    for k in ("rpm", "phase_current_A", "motor_heat_W", "esc_heat_W", "branch_power_W", "shaft_W"):
        assert w[k] == 0.0, k
    r = rates_hybrid(np.r_[[33.0] * 4, np.zeros(6)], "water", WaterInput(0.0))
    assert r["chemical_power_W"] == 0.0 and r["battery_heat_W"] == 0.0


# ============================================================ 5. limits (§4.4)

def test_current_limit_and_cavitation():
    Tmax = aq.max_water_thrust()
    near(Tmax, 41.5, 0.05)
    op = water_propulsion(Tmax, 25.0)
    assert abs(op["phase_current_A"] - 30.0) < 1e-9
    near(op["rpm"], 287, 0.5)
    near(op["duty"], 0.123, 5e-4)
    with pytest.raises(ValueError, match="continuous rating"):
        water_propulsion(Tmax * 1.001, 25.0)
    with pytest.raises(ValueError, match="magnitude"):
        water_propulsion(-1.0)
    with pytest.raises(ValueError, match="continuous rating"):
        simulate_hybrid([("water", 10.0, WaterInput(45.0))])
    near(aq.cavitation_number(164.0, 0.2), 17.94, 0.005)
    near(aq.cavitation_number(287.0, 0.2), 5.86, 0.005)
    assert aq.cavitation_number(0.0, 0.2) == math.inf
    assert aq.cavitation_number(567.0, 0.2) == pytest.approx(1.5, abs=0.01)
    assert aq.in_ventilation_zone(0.1) and not aq.in_ventilation_zone(0.2)
    near(aq.spin_up_torque(5466.0)[1], 10400, 10)
    near(aq.max_swim_speed(), 2.54, 0.005)


# ============================================================ 6. reference cases RC-3 to RC-9

def test_rc3_power_to_hold_depth():
    assert rates_hybrid(np.r_[[33.0] * 4, np.zeros(6)], "water", WaterInput(0.0))["chemical_power_W"] == 0.0
    m = aircraft_mass() - 4 * FAN.mass + 4 * REFIT.potting_mass_per_motor
    V = (aq.outside_solids_volume() - REFIT.ballast_mass / 2000.0) + BATTERY.length * BATTERY.width * BATTERY.height \
        + 0.0003 + 0.002
    deficit = m - V * RHO_W
    near(deficit, 1.81, 0.005)
    s = steady_water(WaterInput(deficit * SYSTEM.gravity / 4))
    near(s["op"]["rpm"], 94, 0.5)
    near(s["op"]["phase_current_A"], 4.36, 0.005)
    near(s["op"]["motor_heat_W"], 2.67, 0.005)
    near(s["op"]["esc_heat_W"], 0.76, 0.005)
    near(s["total_power_W"], 16.6, 0.05)


@pytest.mark.parametrize("wi, rpm, I, Qm, G, Tm, Qe, Te, P", [
    (swim(0.5), 56, 2.41, 0.96, 3.04, 33.3, 0.23, 33.1, 5.4),
    (swim(1.0), 113, 5.73, 4.35, 3.74, 34.2, 1.31, 33.7, 27.6),
    (WaterInput(aq.max_water_thrust()), 287, 30.0, 113.4, 4.55, 57.9, 35.8, 57.7, 679),
], ids=["swim 0.5", "swim 1.0", "30 A"])
def test_rc4_steady_temperatures_in_33C_water(wi, rpm, I, Qm, G, Tm, Qe, Te, P):
    s = steady_water(wi)
    op = s["op"]
    near(op["rpm"], rpm, 0.5)
    near(op["phase_current_A"], I, 0.005)
    near(op["motor_heat_W"], Qm, 0.05 if Qm > 100 else 0.005)
    near(s["motor_G"], G, 0.005)
    near(s["motor_C"], Tm, 0.05)
    near(op["esc_heat_W"], Qe, 0.05 if Qe > 10 else 0.005)
    near(s["esc_C"], Te, 0.05)
    near(s["total_power_W"], P, 0.5 if P > 100 else 0.05)
    assert s["motor_C"] < MOTOR.temp_limit and s["esc_C"] < ESC.temp_limit


def test_rc5_cool_down_after_a_dive():
    df = simulate_hybrid([("water", 160.0, WaterInput(0.0))], initial=[33.0, 85.0, 80.0, 81.0], output_step=0.1)

    def reach(col, x):
        return float(df.time_s[df[col] <= x].iloc[0])
    # the potted motor node carries the epoxy's heat capacity (W18)
    for x, t in ((60, 19.1), (45, 51.1), (40, 75.6), (35, 144.5)):
        near(reach("motor_C", x), t, 0.5)
    for x, t in ((60, 11.8), (45, 24.7), (35, 56.6)):
        near(reach("esc_C", x), t, 0.5)
    # the can surface, not the stator, sets natural convection: about 20 K below at the start
    near(df.motor_surface_C.iloc[0], 59.3, 0.05)
    tau_air = MOTOR.thermal_capacitance / (MOTOR.h_natural * MOTOR.surface_area)
    near(tau_air * math.log((80 - 41.9) / (45 - 41.9)), 2946, 0.5)
    assert df.energy_residual_J.abs().max() < 1e-4


def test_rc6_dubai_air_leg_with_her_engine():
    sm = model.summarize(model.simulate(control=CoolingControl("passive", 0.0), system=SYS_D))
    near(sm["esc_C"], 98.7, 0.05)
    assert not sm["thermal_limits_met"]
    df = simulate_hybrid([("air", 420.0, round(THR_REFIT, 4))], refit=replace(REFIT, potting="none"), system=SYS_D)
    assert first_crossing(df, "esc_C", 85.0) == 328.0
    assert first_crossing(df, "motor_C", 80.0) == 162.0
    fans = simulate_hybrid([("air", 600.0, round(THR_REFIT, 4))], refit=replace(REFIT_FANS, potting="none"),
                           control=CoolingControl("constant", 1.0), system=SYS_D)
    assert first_crossing(fans, "esc_C", 85.0) == 550.0


def _time_to_80(thr, R, Ta):
    p, T, rpm = model.propulsion(thr)
    G = 1 / (1 / model.rotating_motor_convection(T, rpm)["conductance"] + R)
    Tss = Ta + p * ESC.efficiency * (1 - MOTOR.efficiency) / G
    C = MOTOR.thermal_capacitance + (aq.potting_capacitance(REFIT) if R > 0 else 0.0)   # W18
    return Tss, (C / G * math.log((Tss - Ta) / (Tss - 80)) if Tss > 80 else None)


def test_rc7_motor_time_to_limit_in_air_and_the_model_agrees():
    Rf, Ru = aq.seal_resistance(REFIT), aq.seal_resistance(REFIT_UNFILLED)
    near(Rf, 0.166, 5e-4)
    near(Ru, 0.829, 5e-4)
    thr_np = hover_throttle(refit_mass(REFIT) - 2.0)
    for Ta, filled, bare in ((35.0, 184, None), (38.0, 144, None), (41.9, 112, 161), (45.0, 94, 111)):
        near(_time_to_80(THR_REFIT, Rf, Ta)[1], filled, 0.5)
        t = _time_to_80(THR_REFIT, 0.0, Ta)[1]
        assert (t is None) if bare is None else abs(t - bare) <= 0.5
        assert _time_to_80(thr_np, Rf, Ta)[1] is None
    assert _time_to_80(THR_REFIT, Rf, 30.0)[1] is None
    near(_time_to_80(THR_REFIT, Rf, 41.9)[0], 91.3, 0.05)
    near(_time_to_80(THR_REFIT, Ru, 41.9)[0], 128.3, 0.05)
    near(_time_to_80(THR_REFIT, Ru, 41.9)[1], 77, 0.5)
    near(_time_to_80(thr_np, Rf, 41.9)[0], 74.6, 0.05)
    # the integrator agrees with the closed form (112.2 s: first logged second 113)
    df = simulate_hybrid([("air", 130.0, THR_REFIT)], system=SYS_D)
    assert first_crossing(df, "motor_C", 80.0) == 113.0


def test_rc8_air_water_air_cycle(cycle):
    film, dry, pod = cycle["film"], cycle["dry"], cycle["pod"]
    table = {150: (44.0, 64.5, 84.4, 62.4), 160: (43.9, 47.9, 69.2, 34.7), 210: (43.9, 33.3, 39.5, 33.0),
             270: (43.8, 33.1, 34.1, 33.0), 330: (44.6, 41.4, 53.8, 38.9), 420: (45.8, 47.4, 79.8, 44.4)}
    for t, values in table.items():
        for col, v in zip(("battery_C", "esc_C", "motor_C", "sink_C"), values):
            near(at(film, t, col), v, 0.05 + 1e-9)
    # with the film the motor is still under 80 C when the 150 s leg ends; 300 s legs find both crossings
    assert first_crossing(film, "motor_C", 80.0, after=270.0) is None
    assert first_crossing(dry, "motor_C", 80.0, after=270.0) - 270 == 124.0
    long = cycle["seg"][:2] + [("Air 2", "air", 300.0, THR_REFIT)]
    assert first_crossing(simulate_hybrid(long, system=SYS_D), "motor_C", 80.0, after=270.0) - 270 == 152.0
    assert first_crossing(simulate_hybrid(long, refit=replace(REFIT, film_thickness=0.0), system=SYS_D),
                          "motor_C", 80.0, after=270.0) - 270 == 124.0
    near(at(dry, 420, "esc_C"), 57.2, 0.05)
    near(at(pod, 420, "motor_C"), 62.1, 0.05)
    assert first_crossing(pod, "motor_C", 80.0, after=270.0) is None
    near(at(film, 420, "battery_C") - 41.9, 3.9, 0.05)
    assert first_crossing(film, "esc_C", 85.0) is None


def test_rc9_evaporation_and_wet_bulb():
    near(aq.wet_bulb(DUBAI, SYS_D), 30.15, 0.005)
    near(aq.lewis_number(), 0.85, 5e-4)
    p, T, rpm = model.propulsion(THR_REFIT)
    h = model.rotating_motor_convection(T, rpm)["h"]
    near(h, 288, 0.5)
    m2, hm = aq.evaporation_flux(45.0, h, DUBAI, SYS_D)
    near(hm, 0.2697, 5e-4)
    near(aq.hfg_water(45.0) * m2 / 1e3, 25.3, 0.05)
    near(1e-4 * 1000 / m2, 9.5, 0.05)
    near(1e-4 * 1000 / aq.evaporation_flux(60.0, h, DUBAI, SYS_D)[0], 3.6, 0.05)
    near(aq.wet_film_mass("motor") * 1000, 0.80, 0.005)
    near(aq.wet_film_mass("sink") * 1000, 1.19, 0.005)


def test_rc10_entry_and_rules():
    m = refit_mass(REFIT)
    near(aq.entry_impact(2.0, 0.10, m)[1], 0.8, 0.05)
    near(aq.entry_impact(2.0, 0.20, m)[1], 3.1, 0.05)
    near(aq.entry_impact(5.0, 0.20, m)[1], 19.7, 0.05)


# ============================================================ 7. First Law (§10.3.7)

def test_first_law_closes_over_every_hybrid_run(cycle):
    for df in (cycle["film"], cycle["dry"], cycle["pod"]):
        assert df.energy_residual_J.abs().max() < 1e-4
    df = simulate_hybrid([("air", 60.0, THR_REFIT), ("water", 60.0, WaterInput(aq.max_water_thrust(), 1.0)),
                          ("surface", 30.0, None), ("air", 60.0, 1.0)], refit=REFIT_FANS, system=SYS_D)
    assert df.energy_residual_J.abs().max() < 1e-4
    # the latent heat is in the rejected heat: drying sinks the film's enthalpy into it
    assert (cycle["film"].sink_latent_W > 0).any()


# ============================================================ 8. physics trends

def test_water_cools_every_node_better_than_air():
    y = np.r_[[50.0, 70.0, 80.0, 65.0], np.zeros(6)]
    air = rates_hybrid(y, "air", THR_REFIT, system=SYS_D)
    water = rates_hybrid(y, "water", swim(0.5), system=SYS_D)
    assert water["motor_h_W_m2K"] > air["motor_h_W_m2K"]
    assert water["sink_h_W_m2K"] > 100 * HEATSINK.h_natural
    assert water["battery_conductance_W_K"] > air["battery_conductance_W_K"]
    assert water["sink_conductance_W_K"] > 50 * HEATSINK.h_natural * HEATSINK.surface_area


def test_trends_potting_sea_temperature_and_prop_uncertainty():
    wi = WaterInput(30.0)
    steady = {k: steady_water(wi, r)["motor_C"] for k, r in
              (("none", replace(REFIT, potting="none")), ("filled", REFIT), ("unfilled", REFIT_UNFILLED))}
    assert steady["none"] < steady["filled"] < steady["unfilled"]           # T_m falls as k_pot rises
    hot = steady_water(wi, sea=SeaParameters(sea_temp=36.0))["motor_C"]
    cold = steady_water(wi, sea=DUBAI_FEBRUARY)["motor_C"]
    assert cold < steady["filled"] < hot                                       # hotter sea, hotter parts
    near(hot - steady["filled"], 3.0, 0.3)                                    # W3: +-3 K follows the sea
    # W4: k_CT = 0.73 raises the current per newton by 1/0.73 and the copper heat towards x1.9
    lo = water_propulsion(30.0, 25.0, circuit=replace(CIRCUIT, ct_factor=0.73))
    hi = water_propulsion(30.0, 25.0)
    near((lo["phase_current_A"] - 1.3) / (hi["phase_current_A"] - 1.3), 1 / 0.73, 1e-12)
    assert 1.7 < lo["motor_heat_W"] / hi["motor_heat_W"] < 1.9
    # unfilled potting runs hotter than filled in air too
    a = simulate_hybrid([("air", 120.0, THR_REFIT)], refit=REFIT_UNFILLED, system=SYS_D)
    b = simulate_hybrid([("air", 120.0, THR_REFIT)], system=SYS_D)
    assert (a.motor_C.iloc[1:] > b.motor_C.iloc[1:]).all()


def test_films_never_negative_and_evaporation_stops_at_zero(cycle):
    df = cycle["film"]
    assert (df.motor_film_g >= 0).all() and (df.sink_film_g >= 0).all()
    gone = df[(df.time_s > 270) & (df.motor_film_g == 0)]
    assert len(gone) and (gone.motor_latent_W == 0).all() and (gone.motor_evaporation_kg_s == 0).all()
    wet = df[(df.time_s > 270) & (df.motor_film_g > 0)]
    assert (wet.motor_latent_W > 0).all()
    # the wet can sits below the dry one: free cooling while it lasts
    assert at(df, 300, "motor_C") < at(cycle["dry"], 300, "motor_C") - 9
    # films only after leaving the water, cleared when going under
    assert (df[df.time_s < 270].motor_film_g == 0).all()


def test_gauges_are_continuous_across_the_surface(cycle):
    # no jump: each medium starts from exactly the state the last one ended in
    # (the sink then falls ~15 K in its first second under water: tau ~ 1.4 s,
    # a fast but smooth relaxation, not a step)
    film = cycle["film"]
    for n, t in ((1, 150), (2, 270)):
        upto = simulate_hybrid(cycle["seg"][:n], system=SYS_D)
        for col in ("battery_C", "esc_C", "motor_C", "sink_C", "battery_energy_used_J", "rejected_heat_J"):
            assert at(film, t, col) == pytest.approx(float(upto[col].iloc[-1]), rel=1e-12, abs=1e-12), (t, col)


# ============================================================ 9. parameter checks and edge cases

def test_budget_neutral_buoyancy_hull_and_ballast():
    m = refit_mass(REFIT)
    near(m, 7.085, 5e-4)
    near(THR_REFIT, 0.6943, 5e-5)
    near(4 * model.propulsion(THR_REFIT)[0], 922, 0.5)
    near(aq.thrust_to_weight(m), 1.479, 5e-4)
    tank = REFIT.tank_volume * RHO_W
    assert abs(RHO_W * aq.displaced_volume(REFIT) - m) < tank                 # closes within the tank
    assert abs(aq.net_buoyancy(REFIT)) < 0.01
    near(aq.outside_solids_volume() * 1000, 0.914, 5e-4)
    near(aq.hull_volume() * 1000, 3.632, 5e-4)
    near(m / RHO_W * 1000, 6.914, 5e-4)
    contents = BATTERY.length * BATTERY.width * BATTERY.height + REFIT.tank_volume + 0.0003
    assert aq.hull_internal_volume() >= contents
    assert math.hypot(BATTERY.width, BATTERY.height) < REFIT.hull_id
    seasonal = m / RHO_W - m / seawater(21.0, 40.0)["rho"]
    near(seasonal * 1e6, 25, 0.5)
    assert REFIT.tank_volume / 2 >= seasonal                                   # ballast covers the season
    near(aq.net_buoyancy(REFIT, 1.0) - aq.net_buoyancy(REFIT, 0.5), -2.01, 0.005)   # full tank
    near(aq.net_buoyancy(REFIT, 0.0) - aq.net_buoyancy(REFIT, 0.5), 2.01, 0.005)    # blown
    with pytest.raises(ValueError):
        aq.displaced_volume(REFIT, 1.5)


def test_pod_dropped_under_water():
    near(REFIT.pod_volume * RHO_W - 2.0, 0.426, 5e-4)
    net = aq.net_buoyancy(replace(REFIT, pod=False), 0.0)        # even with the tank blown
    assert net < 0
    near(-net, 4.18 - 2.01, 0.01)
    s = steady_water(WaterInput(-net / 4))                        # thrust makes up the rest: about 2.5 W,
    near(s["total_power_W"], 2.5, 0.05)                           # mostly the no-load current I0
    near(hover_throttle(refit_mass(REFIT) - 2.0), 0.5085, 5e-5)


def test_refused_configurations():
    y = np.r_[[33.0] * 4, np.zeros(6)]
    with pytest.raises(ValueError, match="pressure hull"):
        rates_hybrid(y, "water", swim(0.5), refit=NONE)
    with pytest.raises(ValueError, match="pressure hull"):
        rates_hybrid(y, "surface", None, refit=NONE)
    with pytest.raises(ValueError, match="Unknown medium"):
        rates_hybrid(y, "space", 0.6)
    with pytest.raises(ValueError, match="potting"):
        aq.seal_resistance(replace(REFIT, potting="silicone"))
    with pytest.raises(ValueError, match="Unknown medium"):
        simulate_hybrid([("Leg", "lava", 10.0, 0.6)])
    with pytest.raises(ValueError):
        rates_hybrid(y, "air", 0.3)                               # her no-extrapolation rule stays


def test_surface_float_motors_clear_hull_wet():
    y = np.r_[[45.0, 60.0, 70.0, 55.0], np.zeros(6)]
    r = rates_hybrid(y, "surface", None, system=SYS_D)
    assert r["chemical_power_W"] == 0.0
    assert r["motor_h_W_m2K"] == MOTOR.h_natural                  # stopped, in the air
    assert r["sink_environment_C"] == DUBAI.sea_temp and r["motor_environment_C"] == SYS_D.ambient_temp
    y2 = aq.apply_transition(np.r_[y[:4], np.zeros(6)], "water", "surface")
    assert y2[8] == aq.wet_film_mass("motor") and y2[9] == 0.0
    y3 = aq.apply_transition(y2, "surface", "air")
    assert y3[8] == y2[8] and y3[9] == aq.wet_film_mass("sink")


# ============================================================ 10. motors stopped, cave air, pump, potting (W3, W17, W18)

@pytest.mark.parametrize("control", CONTROLS, ids=lambda c: f"{c.mode}-{c.speed}")
def test_motors_stopped_in_air_is_her_model_with_zero_propulsion(control, monkeypatch):
    """MOTORS_STOPPED is model.rates with zero branch power, thrust and rpm, key for key (model.py untouched:
    the zero propulsion is substituted here only, to check the hand-built rates against her code)."""
    for system in (SYSTEM, SYS_D):
        for T in ([25.0] * 4, [40.0, 70.0, 80.0, 60.0], [30.0, 90.0, 50.0, 85.0]):
            mine = rates_hybrid(np.r_[T, np.zeros(6)], "air", aq.MOTORS_STOPPED, control, refit=NONE, system=system)
            with monkeypatch.context() as m:
                real = model.propulsion
                m.setattr(model, "propulsion", lambda thr, system=SYSTEM: (0.0, 0.0, 0.0) if thr == 0 else real(thr, system))
                her = model.rates(T, 0.0, control, system)
            for k, v in her.items():
                if isinstance(v, float) and math.isnan(v):
                    assert math.isnan(mine[k]), k
                else:
                    assert mine[k] == v, (k, mine[k], v)
    with pytest.raises(ValueError):
        model.propulsion(0.0)                                     # her own rule is unchanged


def test_motors_stopped_natural_convection_only_and_first_law():
    y = np.r_[[45.0, 60.0, 70.0, 55.0], np.zeros(6)]
    r = rates_hybrid(y, "air", aq.MOTORS_STOPPED, system=SYS_D)
    assert r["terminal_power_W"] == 0.0 and r["rpm"] == 0.0 and r["motor_h_W_m2K"] == MOTOR.h_natural
    df = simulate_hybrid([("Hover", "air", 60.0, THR_REFIT), ("Parked", "air", 120.0, aq.MOTORS_STOPPED)], system=SYS_D)
    assert df.energy_residual_J.abs().max() < 1e-4
    assert df.motor_C.iloc[-1] < df.motor_C[df.time_s == 60.0].iloc[0]     # it cools, slowly
    assert df.battery_energy_used_J.iloc[-1] == df.battery_energy_used_J[df.time_s == 60.0].iloc[0]


def test_cave_air_pocket_saturated_no_wet_bulb_depression():
    cave = aq.cave_air(DUBAI)
    assert cave == dict(air_temp=33.0, rh=1.0)
    sys_c = replace(SYS_D, ambient_temp=33.0)
    near(aq.wet_bulb(DUBAI, sys_c, 1.0), 33.0, 1e-9)               # RH 100 %: wet-bulb = dry-bulb
    near(aq.relative_humidity(DUBAI, SYS_D), 0.442, 5e-4)          # the open air, from its dew point (§2.1)
    near(aq.relative_humidity(DUBAI, sys_c, 1.0), 1.0, 1e-12)
    # a film at the air temperature does not evaporate (even 0.36 K above: seawater's 0.98 lowering)
    assert aq.evaporation_flux(33.0, 288.0, DUBAI, sys_c, 1.0)[0] == 0.0
    assert aq.evaporation_flux(33.3, 288.0, DUBAI, sys_c, 1.0)[0] == 0.0
    assert aq.evaporation_flux(34.0, 288.0, DUBAI, sys_c, 1.0)[0] > 0.0    # a hotter part still dries
    # rh=None keeps the dew-point path bit for bit; an explicit rh equal to it agrees
    rh = aq.relative_humidity(DUBAI, SYS_D)
    assert aq.evaporation_flux(45.0, 288.0, DUBAI, SYS_D)[0] == pytest.approx(
        aq.evaporation_flux(45.0, 288.0, DUBAI, SYS_D, rh)[0], rel=1e-12)
    # per step: the cave air replaces the ambient for the air path only
    y = np.r_[[45.0, 60.0, 70.0, 55.0], np.zeros(4), aq.wet_film_mass("motor"), aq.wet_film_mass("sink")]
    r = rates_hybrid(y, "air", aq.AirInput(THR_REFIT, **cave), system=SYS_D)
    ref = rates_hybrid(y, "air", THR_REFIT, system=replace(SYS_D, ambient_temp=33.0))
    assert r["motor_environment_C"] == 33.0 and r["air_relative_humidity"] == 1.0
    assert r["motor_latent_W"] < ref["motor_latent_W"]                    # wetter air, less evaporation
    assert r["battery_rejection_W"] == ref["battery_rejection_W"]
    s = rates_hybrid(y, "surface", aq.SurfaceInput(0.0, **cave), system=SYS_D)
    assert s["motor_environment_C"] == 33.0 and s["sink_environment_C"] == DUBAI.sea_temp
    with pytest.raises(ValueError, match="Relative humidity"):
        rates_hybrid(y, "air", aq.AirInput(THR_REFIT, 33.0, 1.2), system=SYS_D)
    # an AirInput with no override is the plain throttle, bit for bit
    a, b = rates_hybrid(y, "air", aq.AirInput(THR_REFIT), system=SYS_D), rates_hybrid(y, "air", THR_REFIT, system=SYS_D)
    assert all((a[k] == b[k]) or (isinstance(a[k], float) and math.isnan(a[k])) for k in b)
    # a dive into the pocket closes the First Law and dries the motors more slowly than the open air
    seg = [("Air", "air", 60.0, THR_REFIT), ("Swim", "water", 60.0, swim(0.5))]
    cav = simulate_hybrid(seg + [("Pocket", "air", 60.0, aq.AirInput(THR_REFIT, **cave))], system=SYS_D)
    opn = simulate_hybrid(seg + [("Open", "air", 60.0, THR_REFIT)], system=SYS_D)
    assert cav.energy_residual_J.abs().max() < 1e-4
    assert at(cav, 150, "motor_film_g") > at(opn, 150, "motor_film_g")
    assert at(cav, 180, "motor_C") < at(opn, 180, "motor_C")              # but the 33 C air keeps it cooler


def test_ballast_pump_power_w17():
    y = np.r_[[44.0, 33.5, 33.5, 33.1], np.zeros(6)]
    base = rates_hybrid(y, "water", swim(0.5), system=SYS_D)
    wi = swim(0.5)
    pumping = rates_hybrid(y, "water", WaterInput(wi.thrust, wi.speed, wi.depth, 1.0), system=SYS_D)
    near(pumping["pump_power_W"], 6.0, 1e-12)
    near(pumping["terminal_power_W"] - base["terminal_power_W"], 6.0, 1e-12)
    near(pumping["battery_current_A"], pumping["terminal_power_W"] / BATTERY.voltage, 1e-12)
    near(pumping["battery_heat_W"], pumping["battery_current_A"]**2 * BATTERY.resistance, 1e-15)
    near(pumping["ambient_rejection_W"] - base["ambient_rejection_W"], 6.0, 1e-12)   # straight to the sea
    for k in ("motor_heat_W", "esc_heat_W", "motor_rejection_W", "sink_rejection_W"):
        assert pumping[k] == base[k]                                      # no node is heated by the pump
    half = rates_hybrid(y, "surface", aq.SurfaceInput(0.5), system=SYS_D)
    near(half["pump_power_W"], 3.0, 1e-12)
    # a full tank (400 ml at 20 ml/s, SW4): 20 s, 120 J, First Law closed, the battery barely notices
    df = simulate_hybrid([("Pump", "water", 20.0, WaterInput(0.0, 0.0, 0.2, 1.0))], system=SYS_D,
                         initial=[44.0, 33.0, 33.0, 33.0])
    qb = (6.0 / BATTERY.voltage)**2 * BATTERY.resistance                    # the pack's own I^2 R
    near(df.battery_energy_used_J.iloc[-1], 20.0 * (6.0 + qb), 1e-6)
    assert df.energy_residual_J.abs().max() < 1e-4
    assert df.battery_heat_W.max() < 0.005
    with pytest.raises(ValueError, match="ballast"):
        rates_hybrid(y, "water", WaterInput(1.0, 0.5, 0.2, 1.0), refit=replace(REFIT, ballast=False))
    with pytest.raises(ValueError, match="between 0 and 1"):
        rates_hybrid(y, "water", WaterInput(1.0, 0.5, 0.2, 1.5))


def test_potting_heat_capacity_w18():
    near(aq.potting_capacitance(REFIT), 11.0, 1e-12)
    assert aq.potting_capacitance(NONE) == 0.0 and aq.potting_capacitance(replace(REFIT, potting="none")) == 0.0
    caps = aq.capacitances(refit=REFIT)
    near(caps[2], MOTOR.thermal_capacitance + 11.0, 1e-12)
    assert (aq.capacitances() == aq.capacitances(refit=NONE)).all()      # her drone: her nodes
    near(aq.seal_resistance(REFIT) * aq.potting_capacitance(REFIT), 1.82, 0.005)   # lumps with the stator
    # the stored energy uses it, so the First Law still closes
    df = simulate_hybrid([("air", 60.0, THR_REFIT)], system=SYS_D)
    assert df.energy_residual_J.abs().max() < 1e-4
