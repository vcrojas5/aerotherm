"""Fast checks on the thermal model (aerotherm_model/model.py).

The tolerances are the ones analysis/validation.py uses.
"""

from dataclasses import replace

import pytest

from aerotherm_model import model, parameters as P
from aerotherm_model.model import CoolingControl, simulate, summarize


@pytest.fixture(scope="module")
def baseline():
    """The baseline mission with the fans at full speed."""
    return simulate(control=CoolingControl("constant", 1.0))


def test_baseline_mission_completes_within_limits(baseline):
    summary = summarize(baseline)
    assert summary["thermal_limits_met"]
    assert summary["battery_reserve_met"]
    # every component starts at the ambient temperature
    first = baseline.iloc[0]
    for col in ["battery_C", "esc_C", "motor_C", "sink_C"]:
        assert first[col] == pytest.approx(P.SYSTEM.initial_temp)


def test_first_law_closes(baseline):
    # V1: battery energy = shaft work + stored heat + rejected heat
    assert baseline.energy_residual_J.abs().max() < 1e-4


def test_fans_cool_the_esc(baseline):
    passive = simulate(control=CoolingControl("passive", 0.0))
    assert passive.esc_C.max() > baseline.esc_C.max()
    assert passive.cooling_energy_J.iloc[-1] == 0.0


@pytest.mark.parametrize("throttle", [0.49, 1.01])
def test_throttle_outside_motor_data_is_refused(throttle):
    with pytest.raises(ValueError):
        model.propulsion(throttle)


def test_turbulent_heat_sink_is_refused():
    # the laminar channel correlation only holds for Re < 2300
    sink = replace(P.HEATSINK, n_fins=4, fin_height=0.010)
    with pytest.raises(ValueError):
        model.heatsink_cooling(60.0, 25.0, 1.0, P.SYSTEM, P.FAN, sink)
