"""Fast checks on the website's flight test engine
(aerotherm_model/live_engine.py), from its own L1-L6 checks."""

import numpy as np
import pytest

from aerotherm_model.live_engine import FlightTest
from aerotherm_model.model import CoolingControl, simulate


def test_flight_test_matches_the_original_solver():
    # L1: the live engine reproduces model.simulate()
    original = simulate(control=CoolingControl("constant", 1.0))
    flight = FlightTest(strategy="Continuous")
    for col in ["battery_C", "esc_C", "motor_C", "sink_C", "soc"]:
        reference = np.interp(flight.data.time_s, original.time_s, original[col])
        assert np.max(np.abs(flight.data[col] - reference)) < 0.01, col


def test_intervention_keeps_history_and_cools():
    # L2 + L4: turning the fans on at 240 s leaves the past alone
    # and ends the flight cooler
    flight = FlightTest(ambient=35.0, strategy="Passive")
    old = flight.data.copy()
    flight.intervene(t=240, fan_speed=1.0)
    before = old[old.time_s < 240].reset_index(drop=True)
    after = flight.data[flight.data.time_s < 240].reset_index(drop=True)
    assert before.equals(after)
    assert flight.data.esc_C.iloc[-1] < old.esc_C.iloc[-1]
    assert flight.data.energy_residual_J.abs().max() < 1e-4


def test_default_flight_test_score():
    result = FlightTest().evaluate()
    assert result["completed"] and result["feasible"]
    assert 0 <= result["score"] <= 100
    # pinned: the website's default test (and the game's grade
    # parity reference) scores 88
    assert result["score"] == 88
    assert result["maximum_energy_residual_J"] < 1e-4


def test_overheating_flight_scores_zero():
    result = FlightTest(ambient=40.0, duration_min=12.0, strategy="Passive").evaluate()
    assert not result["feasible"]
    assert result["score"] == 0
    assert result["minimum_margin_C"] < 0


def test_bad_duration_is_refused():
    with pytest.raises(ValueError):
        FlightTest(duration_min=0)
