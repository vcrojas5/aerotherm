"""The numbers the aquatic investigations (analysis/aquatic_investigations.py,
results/aquatic_investigations/) and docs/aquatic_model.md §10.5 rely on,
recomputed here on small grids."""

from dataclasses import replace

import numpy as np
import pytest

from analysis import aquatic_investigations as inv
from aerotherm_model import aquatic as aq


def test_av3_water_cooldown_matches_the_analytical_solutions():
    r = inv.av3_cooldown()
    # props stopped: quadrature of the model's own nonlinear rejection
    assert r["err_cooldown"] < 1e-6
    assert (r["table"].difference_s.abs() < 1e-3).all()
    t = dict(zip(r["table"].target_C, r["table"].analytical_s))
    assert t[45.0] == pytest.approx(51.04, abs=0.01) and t[35.0] == pytest.approx(144.50, abs=0.01)
    # swim 0.8 m/s (W19: her props direct reach 0.97 m/s at most): linear nodes, closed form (the battery's I^2R follows the copper resistance: < 1e-3 C)
    assert r["constants"]["constant_sink_h"]
    assert max(r["err_swim"][k] for k in ("ESC", "Motor", "Heat sink")) < 1e-6
    # the battery's I^2R follows the pack current, which follows the motors' copper resistance as they
    # cool from 80 C: at 0.8 m/s (a 16 A pack current, W19) the closed form with constant q_b is 0.03 C off
    assert r["err_swim"]["Battery"] < 0.05
    assert r["constants"]["Tss_motor"] == pytest.approx(44.42, abs=0.01)


def test_av4_game_rk4_is_fourth_order_and_converged_at_0p1_s():
    t = inv.av4_convergence(ivp_steps=(1.0,), rk4_steps=(0.2, 0.1))
    rk = t[t.method.str.startswith("fixed")]
    e01 = float(rk[np.isclose(rk.step_s, 0.1)].max_temperature_difference_C.iloc[0])
    assert e01 < 1e-4                                         # far inside the 0.02 C parity tolerance
    assert 3.5 < float(rk.observed_order.iloc[-1]) < 4.6
    assert float(t[t.method.str.startswith("solve")].max_temperature_difference_C.iloc[0]) < 1e-4


def test_av5_equal_temperature_cases_are_exact_equilibria():
    t = inv.av5_equal_temperature()
    eq = t[t.equilibrium_expected]
    assert len(eq) == 4 and (eq.max_dTdt_C_s == 0).all() and (eq.max_heat_flow_W == 0).all()
    assert (eq.film_evaporation_kg_s == 0).all()              # saturated cave air: no evaporation
    wet_open = t[~t.equilibrium_expected].iloc[0]
    assert wet_open.max_dTdt_C_s > 0.1                         # 44 % RH air dries and cools a wet part


def test_av12_baseline_and_two_sensitivities():
    base = inv.sensitivity_outputs()
    assert base["steady_motor_swim_C"] == pytest.approx(44.42, abs=0.01)      # swim 0.8 m/s (was 1.5, W19)
    assert base["motor_to_80_air_s"] == 113.0
    assert base["motor_to_80_after_exit_s"] == 150.0
    hot = inv.sensitivity_outputs(sea=replace(aq.DUBAI, sea_temp=36.0))
    assert hot["steady_motor_swim_C"] - base["steady_motor_swim_C"] == pytest.approx(3.0, abs=0.05)   # W3
    assert hot["motor_to_80_air_s"] == base["motor_to_80_air_s"]                                       # air only


def test_av13_correlations_inside_their_ranges_except_beckers_prandtl_in_february():
    cases, summary = inv.av13_correlations(speeds=(0.5, 0.75, 0.9), seas=(21.0, 33.0, 36.0))
    s = summary.set_index("correlation")
    # W19: swimming, the props (and her direct-drive cans) turn ~3.8x faster than the static model's, so
    # above about 0.78 m/s Becker's Re < 46 000 is extrapolated (+15 % at 0.9 m/s, flagged)
    re_out = cases[(cases.mechanism == "rotation") & (cases.Re_rotation > 46000)]
    assert set(re_out.case) == {"swim 0.90 m/s"}
    assert s.loc["Becker rotation [A13]", "cases_outside"] == len(re_out)
    assert s.loc["Churchill–Chu Ra [A11]", "cases_outside"] == 0
    assert s.loc["Flat plate Re_L, laminar [A10]", "cases_outside"] == 0
    out = cases[(cases.mechanism == "rotation") & (cases.Pr > 6.4)]
    assert len(out) and (out.sea_C == 21.0).all()               # Pr 7.0 > 6.4, flagged (W6)


def test_ai4_envelope_air_legs_and_the_sea_set_it():
    t = inv.ai4_envelope(air_times=(60.0, 120.0), speeds=(0.5, 0.9), seas=(30.0, 36.0))
    m = t.set_index(["sea_C", "air_time_s", "swim_speed_m_s"]).minimum_margin_C
    assert (t[t.sea_C == 36.0].feasible == False).all()              # noqa: E712  the wet exit from a 36 C sea
    assert m[(30.0, 60.0, 0.5)] > 0 and m[(30.0, 120.0, 0.5)] < 0     # the first air leg past ~112 s
    for v in (0.5, 0.9):
        assert m[(30.0, 60.0, v)] > m[(36.0, 60.0, v)]                 # a warmer sea, less margin
        assert m[(30.0, 60.0, v)] > m[(30.0, 120.0, v)]
    assert (t.limiting_part == "Motor").all()


def test_ai8_second_law_nonnegative_and_steady_state_closes():
    s, summary, df, steady = inv.ai8_entropy()
    assert s.total_entropy_generation_W_K.min() > 0
    for col in [c for c in s.columns if c.endswith("_W_K")]:
        assert s[col].min() >= -1e-12, col                       # every mechanism, evaporation included
    assert steady["rate_W_K"] == pytest.approx(steady["loss_over_Tsea_W_K"], rel=1e-6)
    m = summary.set_index("phase").mean_rate_W_K
    assert m["Swim"] < m["Air leg 1"] / 3        # W19: the 0.5 m/s swim dissipates 70 W, not the old 5 W


def test_ai9_wet_exit_buys_28_s():
    wet, dry, hit = inv.ai9_cycle()
    assert hit == {"wet": 150.0, "dry": 122.0}
    assert wet.energy_residual_J.abs().max() < 1e-4
