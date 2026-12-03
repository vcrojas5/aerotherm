"""
AME 310 - Fall 2026
Victoria Rojas

AEROTHERM
Final engineering justification
"""

from pathlib import Path

import numpy as np
import pandas as pd

from aerotherm_model.parameters import (
    SYSTEM,
    BATTERY,
    MOTOR,
    ESC,
    FAN,
    HEATSINK
)

from aerotherm_model.model import (
    CoolingControl,
    simulate,
    summarize
)

from aerotherm_model.live_engine import FlightTest


OUT = Path(__file__).resolve().parents[1] / "results" / "final_analysis"

OUT.mkdir(exist_ok=True)

print("=" * 65)
print("AEROTHERM - FINAL ENGINEERING ANALYSIS")
print("=" * 65)


# ============================================================
# 1. LUMPED CAPACITANCE SCREENING
# ============================================================

baseline = simulate(
    control=CoolingControl(
        mode="constant",
        speed=1.0
    )
)

# Heat sink characteristic length

sink_volume = HEATSINK.mass / HEATSINK.density

sink_area = HEATSINK.surface_area

sink_Lc = sink_volume / sink_area

sink_h = float(
    baseline.sink_h_W_m2K.max()
)

sink_Bi = (
    sink_h * sink_Lc
    / HEATSINK.conductivity
)

# Fin transverse conduction screening

fin_Bi = (
    sink_h
    * HEATSINK.fin_thickness / 2
    / HEATSINK.conductivity
)

# Battery effective conductivity requirement

battery_volume = (
    BATTERY.length
    * BATTERY.width
    * BATTERY.height
)

battery_Lc = (
    battery_volume
    / BATTERY.surface_area
)

battery_k_required = (
    BATTERY.h_natural
    * battery_Lc
    / 0.1
)

# Motor effective conductivity requirement

motor_volume = (
    np.pi
    * MOTOR.diameter**2
    / 4
    * MOTOR.height
)

motor_area = (
    np.pi
    * MOTOR.diameter
    * MOTOR.height
)

motor_Lc = motor_volume / motor_area

motor_h = float(
    baseline.motor_h_W_m2K.max()
)

motor_k_required = (
    motor_h
    * motor_Lc
    / 0.1
)

biot = pd.DataFrame([

    {
        "component": "Aluminum heat sink",
        "Lc_m": sink_Lc,
        "h_W_m2K": sink_h,
        "k_W_mK": HEATSINK.conductivity,
        "Bi": sink_Bi,
        "k_required_W_mK": sink_h * sink_Lc / 0.1
    },

    {
        "component": "Fin transverse direction",
        "Lc_m": HEATSINK.fin_thickness / 2,
        "h_W_m2K": sink_h,
        "k_W_mK": HEATSINK.conductivity,
        "Bi": fin_Bi,
        "k_required_W_mK":
            sink_h
            * HEATSINK.fin_thickness / 2
            / 0.1
    },

    {
        "component": "Battery",
        "Lc_m": battery_Lc,
        "h_W_m2K": BATTERY.h_natural,
        "k_W_mK": np.nan,
        "Bi": np.nan,
        "k_required_W_mK": battery_k_required
    },

    {
        "component": "Motor envelope",
        "Lc_m": motor_Lc,
        "h_W_m2K": motor_h,
        "k_W_mK": np.nan,
        "Bi": np.nan,
        "k_required_W_mK": motor_k_required
    }
])

print("\nF1 - LUMPED CAPACITANCE SCREENING")

print(
    biot.to_string(index=False)
)

print(
    "\nBattery and motor effective "
    "conductivities are unknown."
)

print(
    "Required conductivity values are "
    "screening estimates, not measured properties."
)

print(
    "Fin transverse Biot number does not "
    "establish longitudinal fin uniformity."
)

print(
    "ESC internal temperature uniformity "
    "cannot be established from available data."
)

biot.to_csv(
    OUT / "F1_biot_screening.csv",
    index=False
)


# ============================================================
# 2. COMBINED GEOMETRY AND CONTROLLER
# ============================================================

records = []

for ambient in [25, 35, 40]:

    configurations = [

        (
            "Baseline continuous",
            8, 15, "Continuous"
        ),

        (
            "Baseline optimized",
            8, 15, "Optimized"
        ),

        (
            "Lightweight optimized",
            10, 10, "Optimized"
        )
    ]

    for name, fins, height, strategy in configurations:

        flight = FlightTest(

            ambient=ambient,

            duration_min=10,

            strategy=strategy,

            n_fins=fins,

            fin_height_mm=height
        )

        result = flight.evaluate()

        records.append({

            "configuration": name,

            "ambient_C": ambient,

            "fin_count": fins,

            "fin_height_mm": height,

            **result
        })

combined = pd.DataFrame(records)

print("\nF2 - COMBINED DESIGN COMPARISON")

print(

    combined[[

        "configuration",
        "ambient_C",
        "total_sink_mass_g",
        "peak_esc_C",
        "peak_motor_C",
        "minimum_margin_C",
        "cooling_energy_Wh",
        "final_soc_percent",
        "feasible"

    ]].to_string(index=False)
)

combined.to_csv(
    OUT / "F2_combined_design.csv",
    index=False
)


# ============================================================
# 3. CONTROLLED COOLING INTERRUPTION
# ============================================================

records = []

for name, recovery in [

    ("Continuous reference", None),

    ("120 s interruption, 50% recovery", 0.5),

    ("120 s interruption, 100% recovery", 1.0),

    ("Unrecovered interruption", 0.0)
]:

    flight = FlightTest(

        ambient=35,

        duration_min=10,

        strategy="Continuous"
    )

    if recovery is not None:

        flight.intervene(
            180,
            0.0
        )

        flight.intervene(
            300,
            recovery
        )

    result = flight.evaluate()

    records.append({

        "configuration": name,

        "final_esc_C":
            float(flight.data.esc_C.iloc[-1]),

        **result
    })

    filename = {

        "Continuous reference":
            "continuous",

        "120 s interruption, 50% recovery":
            "recovery_50",

        "120 s interruption, 100% recovery":
            "recovery_100",

        "Unrecovered interruption":
            "unrecovered"

    }[name]

    flight.data.to_csv(

        OUT / f"F3_{filename}.csv",

        index=False
    )

failure = pd.DataFrame(records)

print("\nF3 - COOLING INTERRUPTION COMPARISON")

print(

    failure[[

        "configuration",
        "peak_esc_C",
        "final_esc_C",
        "minimum_margin_C",
        "cooling_energy_Wh",
        "final_soc_percent",
        "feasible"

    ]].to_string(index=False)
)

failure.to_csv(
    OUT / "F3_interruption_summary.csv",
    index=False
)


# ============================================================
# 4. FAN COMMAND MODEL
# ============================================================

records = []

for speed in [0, 0.1, 0.2, 0.25, 0.5, 0.75, 1.0]:

    records.append({

        "normalized_speed": speed,

        "estimated_rpm":
            FAN.max_rpm * speed,

        "installed_flow_m3_s_per_fan":
            FAN.installed_max_flow * speed,

        "system_cooling_power_W":

            SYSTEM.n_fans

            * FAN.rated_power

            * speed**3

            / FAN.converter_efficiency
    })

fan_screen = pd.DataFrame(records)

print("\nF4 - IDEALIZED FAN COMMAND MODEL")

print(
    fan_screen.to_string(index=False)
)

print(
    "\nNormalized speed is not equivalent "
    "to PWM duty cycle."
)

print(
    "Low-speed operation and cubic power "
    "scaling require hardware validation."
)

fan_screen.to_csv(
    OUT / "F4_fan_model.csv",
    index=False
)


# ============================================================
# 5. FINAL SUMMARY
# ============================================================

print("\n" + "=" * 65)

print("FINAL ENGINEERING ANALYSIS COMPLETE")

print("=" * 65)

print(
    f"Results saved to:\n{OUT}"
)

print(
    "\nAll findings remain conditional "
    "on model assumptions."
)

print(
    "Numerical verification does not "
    "establish experimental accuracy."
)