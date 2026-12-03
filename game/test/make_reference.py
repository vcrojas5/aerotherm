"""
Generate reference values from the validated Python model
(model.py / parameters.py) for the JavaScript parity tests.

Run from the aerotherm/ folder:
    python game/test/make_reference.py

Writes game/test/reference.json. Nothing in model.py or
parameters.py is modified; this only calls them.
"""

import json
import sys
from dataclasses import replace
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from aerotherm_model import model  # noqa: E402
from aerotherm_model import parameters as P  # noqa: E402
from aerotherm_model.model import CoolingControl  # noqa: E402

CONTROLLERS = {
    "Passive": CoolingControl(mode="passive", speed=0.0),
    "Continuous": CoolingControl(mode="constant", speed=1.0),
    "Adaptive": CoolingControl(mode="adaptive", speed=1.0, start_temp=45.0, full_temp=70.0),
    "Optimized": CoolingControl(mode="adaptive", speed=0.5, start_temp=55.0, full_temp=80.0),
    "HalfFan": CoolingControl(mode="constant", speed=0.5),
}


def clean(value):
    """Make numpy / NaN values JSON-serialisable."""
    if isinstance(value, (np.floating, float)):
        v = float(value)
        return None if np.isnan(v) else v
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.bool_, bool)):
        return bool(value)
    return value


def control_json(c):
    return dict(mode=c.mode, speed=c.speed, start_temp=c.start_temp, full_temp=c.full_temp)


def derived(system, battery, motor, esc, fan, sink):
    return dict(
        propeller_disk_area=system.propeller_disk_area,
        battery_energy_j=battery.energy_j,
        battery_capacitance=battery.thermal_capacitance,
        battery_surface_area=battery.surface_area,
        motor_capacitance=motor.thermal_capacitance,
        motor_surface_area=motor.surface_area,
        esc_capacitance=esc.thermal_capacitance,
        esc_contact_resistance=esc.contact_resistance,
        fan_installed_max_flow=fan.installed_max_flow,
        sink_mass=sink.mass,
        sink_capacitance=sink.thermal_capacitance,
        sink_surface_area=sink.surface_area,
        sink_fin_spacing=sink.fin_spacing,
        sink_flow_area=sink.flow_area,
        sink_hydraulic_diameter=sink.hydraulic_diameter,
        aircraft_mass=P.aircraft_mass(system, battery, esc, fan, sink),
        aircraft_mass_no_payload=P.aircraft_mass(system, battery, esc, fan, sink, include_payload=False),
        # estimate_hover_throttle() always uses the default heat sink
        # mass, so the hover throttle is interpolated here from the
        # actual aircraft mass (same method, same published data).
        hover_throttle=float(np.interp(
            P.aircraft_mass(system, battery, esc, fan, sink) * system.gravity
            / system.n_motors / system.newtons_per_kgf,
            P.THRUST_DATA, P.THROTTLE_DATA)),
        hover_throttle_python_default=P.estimate_hover_throttle(system),
    )


def rate_cases():
    """Pointwise rates() comparisons over a spread of states."""
    rng = np.random.default_rng(310)
    keys = [
        "branch_power_W", "thrust_N", "rpm", "fan_speed", "cooling_power_W",
        "propulsion_power_W", "terminal_power_W", "battery_current_A",
        "battery_heat_W", "esc_heat_W", "motor_heat_W", "shaft_power_W",
        "esc_to_sink_W", "battery_rejection_W", "motor_rejection_W",
        "sink_rejection_W", "ambient_rejection_W", "induced_velocity_m_s",
        "motor_h_W_m2K", "motor_conductance_W_K", "sink_Re", "sink_h_W_m2K",
        "fin_efficiency", "air_outlet_C", "chemical_power_W",
    ]
    cases = []
    throttles = [0.50, 0.57, 0.65, 0.70, 0.75, 0.85, 0.93, 1.00]
    for i in range(160):
        throttle = throttles[i % len(throttles)]
        name = list(CONTROLLERS)[i % len(CONTROLLERS)]
        control = CONTROLLERS[name]
        ambient = float(rng.choice([0.0, 25.0, 40.0, 50.0]))
        y = list(ambient + rng.uniform(-2.0, 90.0, 4)) + [0.0] * 4
        motor_model = "cylinder" if i % 7 == 0 else "rotating"
        sink_over = {}
        if i % 5 == 0:
            sink_over = dict(n_fins=int(rng.integers(4, 13)), fin_height=float(rng.choice([0.010, 0.015, 0.020])))
        system = replace(P.SYSTEM, ambient_temp=ambient, initial_temp=ambient)
        motor = replace(P.MOTOR, convection_model=motor_model)
        sink = replace(P.HEATSINK, **sink_over)
        r = model.rates(np.array(y), throttle, control, system, P.BATTERY, motor, P.ESC, P.FAN, sink)
        cases.append(dict(
            y=y, throttle=throttle, control=control_json(control), ambient=ambient,
            motor_model=motor_model, sink=sink_over,
            expected={k: clean(r[k]) for k in keys},
            correlation_in_range=clean(r["motor_correlation_in_range"]),
        ))
    return cases


def trace_cases():
    """Full transient simulations, sampled every second."""
    scenarios = []
    profile = [list(p) for p in P.FLIGHT_PROFILE]
    for name in CONTROLLERS:
        scenarios.append(dict(name=f"baseline_{name}", control=name, ambient=25.0, profile=profile))
    scenarios += [
        dict(name="hot40_Passive", control="Passive", ambient=40.0, profile=profile),
        dict(name="hot40_Optimized", control="Optimized", ambient=40.0, profile=profile),
        dict(name="cold0_Adaptive", control="Adaptive", ambient=0.0, profile=profile),
        dict(name="fullthrottle_Continuous", control="Continuous", ambient=25.0,
             profile=[["Climb", 240.0, 1.0], ["Hover", 120.0, 0.57]]),
        dict(name="fins6_h15_Continuous", control="Continuous", ambient=25.0, profile=profile,
             sink=dict(n_fins=6, fin_height=0.015)),
        dict(name="fins12_h20_Adaptive", control="Adaptive", ambient=35.0, profile=profile,
             sink=dict(n_fins=12, fin_height=0.020)),
        dict(name="cylinder_motor_Continuous", control="Continuous", ambient=25.0, profile=profile,
             motor=dict(convection_model="cylinder")),
    ]
    out = []
    for sc in scenarios:
        system = replace(P.SYSTEM, ambient_temp=sc["ambient"], initial_temp=sc["ambient"])
        sink = replace(P.HEATSINK, **sc.get("sink", {}))
        motor = replace(P.MOTOR, **sc.get("motor", {}))
        df = model.simulate(
            [tuple(p) for p in sc["profile"]], CONTROLLERS[sc["control"]],
            system, P.BATTERY, motor, P.ESC, P.FAN, sink,
        )
        cols = ["time_s", "battery_C", "esc_C", "motor_C", "sink_C",
                "battery_energy_used_J", "shaft_energy_J", "cooling_energy_J",
                "rejected_heat_J", "energy_residual_J", "soc"]
        out.append(dict(
            **{k: v for k, v in sc.items()},
            control_params=control_json(CONTROLLERS[sc["control"]]),
            rows={c: [clean(v) for v in df[c].to_numpy()] for c in cols},
        ))
    return out


def error_cases():
    """Inputs the Python model rejects; the port must reject them too."""
    errors = []

    def expect(label, fn):
        try:
            fn()
        except (ValueError, RuntimeError) as exc:
            errors.append(dict(label=label, message=str(exc)))
            return
        raise AssertionError(f"{label}: Python did not raise")

    expect("throttle_below_data", lambda: model.propulsion(0.49))
    expect("throttle_above_data", lambda: model.propulsion(1.01))
    expect("one_fin", lambda: replace(P.HEATSINK, n_fins=1).fin_spacing)
    expect("fins_fill_width", lambda: replace(P.HEATSINK, n_fins=40).fin_spacing)
    expect("adaptive_bad_range", lambda: model.fan_speed(50.0, CoolingControl("adaptive", 1.0, 70.0, 45.0)))
    expect("fan_speed_above_one", lambda: model.fan_speed(50.0, CoolingControl("constant", 1.2)))
    expect("laminar_limit_4fins_10mm", lambda: model.heatsink_cooling(
        60.0, 25.0, 1.0, P.SYSTEM, P.FAN, replace(P.HEATSINK, n_fins=4, fin_height=0.010)))
    from aerotherm_model import live_engine
    expect("design_flight_8fins_5mm_continuous", lambda: live_engine.FlightTest(
        ambient=30.0, duration_min=4.0, strategy="Continuous", n_fins=8, fin_height_mm=5.0))
    return errors


def grade_cases():
    """Engineering grade from the website's live flight test
    (live_engine.FlightTest.evaluate), for the game's grade port."""
    from aerotherm_model import live_engine
    cases = []
    configs = [
        dict(ambient=25.0, duration_min=4.0, strategy="Optimized"),
        dict(ambient=25.0, duration_min=10.0, strategy="Continuous"),
        dict(ambient=35.0, duration_min=10.0, strategy="Adaptive"),
        dict(ambient=40.0, duration_min=12.0, strategy="Passive"),
        dict(ambient=15.0, duration_min=20.0, strategy="Continuous"),
        dict(ambient=30.0, duration_min=6.0, strategy="Optimized", throttle_offset=0.1),
    ]
    for cfg in configs:
        test = live_engine.FlightTest(**cfg)
        ev = {k: clean(v) for k, v in test.evaluate().items()}
        df = test.data
        cases.append(dict(
            config=cfg,
            phases=[dict(name=ph["name"], start=ph["start"], end=ph["end"], throttle=ph["throttle"]) for ph in test.phases],
            evaluate=ev,
            # intermediates the score formula consumes
            minimum_margin_C=float(df.minimum_margin_C.min()),
            final_soc_percent=float(df.soc_percent.iloc[-1]),
            cooling_energy_Wh=float(df.cooling_energy_Wh.iloc[-1]),
            time_s=float(df.time_s.iloc[-1]),
            feasible=bool(not (df.thermal_violation.any() or df.reserve_violation.any())),
        ))
    return cases


# The website's design sliders (aerotherm.py "Thermal hardware"):
# fin count 4-12 step 2, fin height 5-25 mm step 5, pad 0.3-1.2 mm.
DESIGN_FINS = [4, 6, 8, 10, 12]
DESIGN_HEIGHTS_MM = [5, 10, 15, 20, 25]


def design_cases():
    """Heat-sink designs: which ones the laminar model accepts at full
    fan speed (Re < 2300), their derived geometry, and website flight
    tests (FlightTest with design overrides) for the game's Design Lab."""
    from aerotherm_model import live_engine
    grid = []
    for n in DESIGN_FINS:
        for h in DESIGN_HEIGHTS_MM:
            sink = replace(P.HEATSINK, n_fins=n, fin_height=h / 1000)
            try:
                out = model.heatsink_cooling(60.0, 25.0, 1.0, P.SYSTEM, P.FAN, sink)
                valid, message = True, None
            except ValueError as exc:
                out, valid, message = None, False, str(exc)
            grid.append(dict(
                n_fins=n, fin_height_mm=h, valid=valid, message=message,
                full_fan=None if out is None else dict(zip(["q", "mdot", "T_out", "re", "h", "eta_fin"], [clean(v) for v in out])),
                derived=derived(P.SYSTEM, P.BATTERY, P.MOTOR, P.ESC, P.FAN, sink),
            ))
    flights = []
    configs = [
        dict(ambient=25.0, duration_min=4.0, strategy="Optimized", n_fins=12, fin_height_mm=20.0, pad_thickness_mm=0.6),
        dict(ambient=35.0, duration_min=10.0, strategy="Continuous", n_fins=6, fin_height_mm=25.0, pad_thickness_mm=1.2),
        dict(ambient=40.0, duration_min=12.0, strategy="Adaptive", n_fins=10, fin_height_mm=15.0, pad_thickness_mm=0.3),
        dict(ambient=30.0, duration_min=8.0, strategy="Passive", n_fins=4, fin_height_mm=25.0, pad_thickness_mm=0.9),
        dict(ambient=38.0, duration_min=10.0, strategy="Continuous", n_fins=8, fin_height_mm=10.0, pad_thickness_mm=0.6),
    ]
    for cfg in configs:
        test = live_engine.FlightTest(**cfg)
        ev = {k: clean(v) for k, v in test.evaluate().items()}
        df = test.data
        flights.append(dict(
            config=cfg,
            phases=[dict(name=ph["name"], start=ph["start"], end=ph["end"], throttle=ph["throttle"]) for ph in test.phases],
            evaluate=ev,
            minimum_margin_C=float(df.minimum_margin_C.min()),
            final_soc_percent=float(df.soc_percent.iloc[-1]),
            cooling_energy_Wh=float(df.cooling_energy_Wh.iloc[-1]),
            peak_esc_C=float(df.esc_C.max()),
            peak_motor_C=float(df.motor_C.max()),
            time_s=float(df.time_s.iloc[-1]),
            feasible=bool(not (df.thermal_violation.any() or df.reserve_violation.any())),
        ))
    return dict(grid=grid, flights=flights)


def main():
    ref = dict(
        grades=grade_cases(),
        designs=design_cases(),
        derived_baseline=derived(P.SYSTEM, P.BATTERY, P.MOTOR, P.ESC, P.FAN, P.HEATSINK),
        derived_fins12=derived(P.SYSTEM, P.BATTERY, P.MOTOR, P.ESC, P.FAN,
                               replace(P.HEATSINK, n_fins=12, fin_height=0.020)),
        rates=rate_cases(),
        traces=trace_cases(),
        errors=error_cases(),
    )
    path = Path(__file__).with_name("reference.json")
    path.write_text(json.dumps(ref))
    print(f"Wrote {path} ({path.stat().st_size // 1024} KB): "
          f"{len(ref['rates'])} rate cases, {len(ref['traces'])} traces, {len(ref['errors'])} error cases, "
          f"{len(ref['designs']['grid'])} designs ({sum(d['valid'] for d in ref['designs']['grid'])} valid), "
          f"{len(ref['designs']['flights'])} design flights")


if __name__ == "__main__":
    main()
