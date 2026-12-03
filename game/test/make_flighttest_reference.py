"""Reference runs of the project website's Flight Test (live_engine.py)
for test/flightTest.test.js: Victoria's FT-01..FT-05 presets and her
free simulation, the heat-sink designs the FT-05 bench offers around its
95.04 g target, every "Advanced properties" slider at both ends of its
range, the mission sliders at their ends, and operator interventions
(FT-03's cooling loss at T+180 s and the fan commands that answer it).

Run from the game folder:  python3 test/make_flighttest_reference.py
"""
import contextlib
import io
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.abspath(os.path.join(HERE, "..", "..")))

from aerotherm_model.live_engine import FlightTest  # noqa: E402

SERIES_AT = (0, 30, 60, 179, 180, 181, 240, 300, 450, 599, 600, 899, 900, 1200)


def run(interventions=(), **kw):
    out = {"input": kw, "interventions": [list(i) for i in interventions]}
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            f = FlightTest(**kw)
            for t, fan in interventions:
                f.intervene(t, fan)
    except Exception as error:  # the website's "Configuration cannot be simulated"
        out["error"] = f"{type(error).__name__}: {error}"
        return out
    e = f.evaluate()
    d = f.data
    n = f.system
    out.update({
        "feasible": bool(e["feasible"]),
        "score": int(e["score"]),
        "minimum_margin_C": e["minimum_margin_C"],
        "final_soc_percent": e["final_soc_percent"],
        "peak_esc_C": e["peak_esc_C"],
        "peak_motor_C": e["peak_motor_C"],
        "peak_battery_C": e["peak_battery_C"],
        "peak_sink_C": e["peak_sink_C"],
        "cooling_energy_Wh": e["cooling_energy_Wh"],
        "battery_energy_used_Wh": e["battery_energy_used_Wh"],
        "total_sink_mass_g": e["total_sink_mass_g"],
        "maximum_energy_residual_J": e["maximum_energy_residual_J"],
        "first_thermal_violation_s": (float(d.time_s[d.thermal_violation].iloc[0]) if d.thermal_violation.any() else None),
        "first_reserve_violation_s": (float(d.time_s[d.reserve_violation].iloc[0]) if d.reserve_violation.any() else None),
        "esc_at": {str(t): float(d.loc[d.time_s == t, "esc_C"].iloc[0]) for t in (60, 300, 600) if t <= f.duration},
        "series": {},
    })
    for t in SERIES_AT:
        if t > f.duration:
            continue
        row = d.loc[d.time_s == t].iloc[0]
        out["series"][str(t)] = {
            "battery": float(row.battery_C),
            "esc": float(row.esc_C),
            "motor": float(row.motor_C),
            "sink": float(row.sink_C),
            "soc": float(row.soc),
            "fan": float(row.fan_speed),
            "cooling_W": float(row.cooling_power_W),
            "heat_W": float(row.battery_heat_W + n.n_escs * row.esc_heat_W + n.n_motors * row.motor_heat_W),
            "rejected_W": float(row.ambient_rejection_W),
        }
    return out


runs = []
# --- original cases (FT-05 bench designs, FT-04 load), unchanged
for n, h in [(8, 15), (10, 10), (8, 10), (6, 15), (4, 25), (12, 10), (6, 20)]:
    for p in (0.3, 0.6, 1.2):
        runs.append(run(ambient=35, duration_min=10, strategy="Optimized",
                        n_fins=n, fin_height_mm=h, pad_thickness_mm=p))
for d, o in [(15, -0.08), (15, 0.0)]:
    runs.append(run(ambient=30, duration_min=d, throttle_offset=o, strategy="Optimized"))

# --- every preset on the Flight Test page, as the website starts it
PRESETS = {
    "LAB": dict(ambient=25, duration_min=15, throttle_offset=0.0, strategy="Optimized"),
    "FT-01": dict(ambient=25, duration_min=10, throttle_offset=0.0, strategy="Continuous"),
    "FT-02": dict(ambient=40, duration_min=10, throttle_offset=0.0, strategy="Passive"),
    "FT-03": dict(ambient=35, duration_min=10, throttle_offset=0.0, strategy="Continuous"),
    "FT-04": dict(ambient=30, duration_min=15, throttle_offset=-0.08, strategy="Optimized"),
    "FT-05": dict(ambient=35, duration_min=10, throttle_offset=0.0, strategy="Optimized"),
}
for kw in PRESETS.values():
    runs.append(run(**kw))

# --- FT-03 and FT-02 with the website's interventions
runs.append(run(interventions=[(180, 0.0)], **PRESETS["FT-03"]))                 # cooling lost, nobody acts
runs.append(run(interventions=[(180, 0.0), (240, 1.0)], **PRESETS["FT-03"]))     # fans back to full a minute later
runs.append(run(interventions=[(180, 0.0), (300, 0.5)], **PRESETS["FT-03"]))
runs.append(run(interventions=[(180, 0.0), (180, 0.75)], **PRESETS["FT-03"]))    # answered at once: replaces the loss
runs.append(run(interventions=[(300, 1.0)], **PRESETS["FT-02"]))
runs.append(run(interventions=[(120, 1.0), (420, 0.25)], **PRESETS["FT-02"]))

# --- "Advanced properties", each at both ends of its slider, on FT-01 and FT-02 conditions
ADVANCED = {
    "motor_efficiency": (0.60, 0.90),
    "esc_efficiency": (0.90, 0.99),
    "battery_resistance": (0.006, 0.024),
    "motor_airflow": (0.25, 2.0),
    "fan_airflow": (0.4, 1.0),
    "pad_thickness_mm": (0.3, 1.2),
}
for key, ends in ADVANCED.items():
    for v in ends:
        for base in ("FT-01", "FT-02"):
            runs.append(run(**PRESETS[base], **{key: v}))
# combined: a worse drone and a better one
runs.append(run(**PRESETS["LAB"], motor_efficiency=0.65, esc_efficiency=0.92, battery_resistance=0.02,
                motor_airflow=0.5, fan_airflow=0.5, n_fins=6, fin_height_mm=10, pad_thickness_mm=1.0))
runs.append(run(**PRESETS["FT-05"], motor_efficiency=0.85, esc_efficiency=0.99, battery_resistance=0.008,
                motor_airflow=1.5, fan_airflow=0.9, n_fins=10, fin_height_mm=10, pad_thickness_mm=0.3))
# installed airflow up with fans on: the fin channels leave the laminar range
runs.append(run(ambient=25, duration_min=10, strategy="Adaptive", fan_airflow=1.0))
runs.append(run(ambient=25, duration_min=10, strategy="Optimized", fan_airflow=1.0, n_fins=4, fin_height_mm=25))

# --- mission sliders at their ends
runs.append(run(ambient=0, duration_min=5, throttle_offset=-0.10, strategy="Passive"))
runs.append(run(ambient=50, duration_min=20, throttle_offset=0.10, strategy="Adaptive"))
runs.append(run(ambient=50, duration_min=5, throttle_offset=0.10, strategy="Continuous"))
runs.append(run(ambient=10, duration_min=20, throttle_offset=-0.03, strategy="Adaptive"))
runs.append(run(ambient=45, duration_min=13, throttle_offset=0.04, strategy="Optimized", n_fins=12, fin_height_mm=25))

with open(os.path.join(HERE, "flighttest_reference.json"), "w") as fh:
    json.dump(runs, fh, indent=1)
print(f"{len(runs)} runs written ({sum('error' in r for r in runs)} the website refuses)")
