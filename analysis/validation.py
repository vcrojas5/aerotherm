
"""
AME 310 - Fall 2026
Victoria Rojas

Thermodynamic Modeling and Optimization of UAV
Thermal Management Systems Under Variable Flight Conditions

File: validation.py

Version 2.0

Purpose:
    Verify the integrated UAV thermal management model
    using conservation relationships, analytical solutions,
    numerical convergence, manufacturer comparisons,
    limiting cases, and system-wide sensitivity analysis.

    Numerical verification is distinguished from
    experimental validation.
"""

from dataclasses import replace
from pathlib import Path

import numpy as np
import pandas as pd
import matplotlib.pyplot as plt

from scipy.linalg import expm

from aerotherm_model.parameters import (
    SYSTEM,
    BATTERY,
    MOTOR,
    ESC,
    FAN,
    HEATSINK,
    FLIGHT_PROFILE,
    REFERENCE_MOTOR_TEMP,
    REFERENCE_TEST_DURATION
)

from aerotherm_model.model import (
    CoolingControl,
    propulsion,
    motor_convection,
    rotating_motor_convection,
    heatsink_cooling,
    rates,
    simulate,
    summarize
)


# ============================================================
# 1. OUTPUT DIRECTORY AND SETTINGS
# ============================================================

OUT = (
    Path(__file__).resolve().parents[1]
    / "results"
    / "validation"
)

OUT.mkdir(exist_ok=True)

CONTROL = CoolingControl(
    mode="constant",
    speed=1.0
)

RESULTS = []


# ============================================================
# 2. GENERAL VERIFICATION UTILITIES
# ============================================================

def record_test(name, metric, value, tolerance):

    passed = bool(
        np.isfinite(value)
        and abs(value) <= tolerance
    )

    status = "PASS" if passed else "FAIL"

    RESULTS.append({

        "test": name,

        "metric": metric,

        "value": value,

        "tolerance": tolerance,

        "status": status

    })

    print(f"\n{name}")

    print(f"{metric}: {value:.8e}")

    print(f"Tolerance: {tolerance:.8e}")

    print(f"Result: {status}")

    return passed


def save_figure(fig, filename):

    fig.tight_layout()

    fig.savefig(
        OUT / filename,
        dpi=300,
        bbox_inches="tight"
    )

    plt.close(fig)


def constant_temperature_response(
    time,
    heat,
    conductance,
    capacitance,
    ambient,
    initial
):

    if conductance <= 0:

        return (
            initial
            + heat * time / capacitance
        )

    steady = ambient + heat / conductance

    return (
        steady
        + (initial - steady)
        * np.exp(
            -conductance * time / capacitance
        )
    )


def get_motor_properties(
    thrust,
    rpm,
    motor=MOTOR,
    system=SYSTEM
):

    if motor.convection_model == "rotating":

        result = rotating_motor_convection(
            thrust,
            rpm,
            system=system,
            motor=motor
        )

        return (
            result["h"],
            result["area"],
            result["conductance"],
            result["within_range"]
        )

    elif motor.convection_model == "cylinder":

        vi, velocity, re, h = motor_convection(
            thrust,
            system=system,
            motor=motor
        )

        area = motor.surface_area

        return h, area, h * area, None

    raise ValueError(
        "Unknown motor convection model."
    )


# ============================================================
# 3. V1 - INTEGRATED FIRST LAW VERIFICATION
# ============================================================

def validate_energy(df):

    residual = (

        df["battery_energy_used_J"]

        - df["shaft_energy_J"]

        - df["cooling_energy_J"]

        - df["rejected_heat_J"]

        - df["stored_thermal_J"]
    )

    error = float(
        residual.abs().max()
    )

    total_energy = float(
        df["battery_energy_used_J"].iloc[-1]
    )

    relative_error = (
        100.0 * error / total_energy
    )

    record_test(

        "V1 Energy conservation",

        "Maximum energy residual (J)",

        error,

        1e-4
    )

    print(
        f"Relative residual: "
        f"{relative_error:.8e}%"
    )

    fig, ax = plt.subplots(figsize=(9, 4.5))

    ax.plot(
        df.time_s / 60,
        residual,
        color="navy",
        linewidth=1.5
    )

    ax.axhline(
        0,
        color="black",
        linestyle="--"
    )

    ax.set(

        xlabel="Flight time (min)",

        ylabel="Energy residual (J)",

        title="Version 2: Integrated First Law residual"
    )

    ax.grid(alpha=0.25)

    save_figure(
        fig,
        "V1_energy_conservation.png"
    )


# ============================================================
# 4. V2 - SSSF MASS CONSERVATION
# ============================================================

def validate_mass(df):

    residual = (

        df["air_mass_flow_in_kg_s"]

        - df["air_mass_flow_out_kg_s"]
    )

    record_test(

        "V2 Mass conservation",

        "Maximum mass-flow residual (kg/s)",

        float(residual.abs().max()),

        1e-12
    )

    print(
        "Mass continuity is enforced by construction."
    )

    print(
        "This check does not independently establish "
        "the installed airflow."
    )


# ============================================================
# 5. V3 - ANALYTICAL MOTOR VERIFICATION
# ============================================================

def validate_motor_analytical():

    throttle = 0.65

    duration = 600.0

    df = simulate(

        profile=[
            ("Constant load", duration, throttle)
        ],

        control=CONTROL
    )

    power, thrust, rpm = propulsion(
        throttle
    )

    heat = (

        power

        * ESC.efficiency

        * (1.0 - MOTOR.efficiency)
    )

    h, area, G, valid = get_motor_properties(

        thrust,

        rpm
    )

    t = df.time_s.to_numpy()

    exact = constant_temperature_response(

        t,

        heat,

        G,

        MOTOR.thermal_capacitance,

        SYSTEM.ambient_temp,

        SYSTEM.initial_temp
    )

    numerical = df.motor_C.to_numpy()

    error = numerical - exact

    record_test(

        "V3 Analytical motor verification",

        "Maximum temperature error (C)",

        float(np.max(np.abs(error))),

        0.01
    )

    print(
        f"Motor convection model: "
        f"{MOTOR.convection_model}"
    )

    print(
        f"Motor conductance: {G:.6f} W/K"
    )

    print(
        f"Motor thermal time constant: "
        f"{MOTOR.thermal_capacitance/G:.4f} s"
    )

    print(
        f"Within nominal correlation domain: {valid}"
    )

    pd.DataFrame({

        "time_s": t,

        "numerical_C": numerical,

        "analytical_C": exact,

        "error_C": error

    }).to_csv(

        OUT / "V3_motor_analytical.csv",

        index=False
    )

    fig, axes = plt.subplots(

        2, 1,

        figsize=(9, 7),

        sharex=True
    )

    axes[0].plot(

        t/60,

        exact,

        color="navy",

        linewidth=2,

        label="Analytical solution"
    )

    axes[0].plot(

        t/60,

        numerical,

        linestyle="none",

        marker="o",

        color="darkorange",

        markevery=30,

        markersize=4,

        label="Numerical solution"
    )

    axes[0].set(

        ylabel="Motor temperature (C)",

        title="Version 2 motor analytical verification"
    )

    axes[0].legend()

    axes[1].plot(

        t/60,

        error,

        color="darkred"
    )

    axes[1].set(

        xlabel="Time (min)",

        ylabel="Temperature error (C)"
    )

    for ax in axes:

        ax.grid(alpha=0.25)

    save_figure(

        fig,

        "V3_motor_analytical.png"
    )


# ============================================================
# 6. V4 - NUMERICAL CONVERGENCE
# ============================================================

def validate_convergence():

    steps = [4.0, 2.0, 1.0, 0.5, 0.25]

    columns = [

        "battery_C",

        "esc_C",

        "motor_C",

        "sink_C"
    ]

    solutions = {}

    for step in steps:

        solutions[step] = simulate(

            control=CONTROL,

            output_step=1.0,

            max_step=step
        )

    reference = (
        solutions[0.25][columns].to_numpy()
    )

    rows = []

    for step in steps:

        df = solutions[step]

        error = float(

            np.max(

                np.abs(

                    df[columns].to_numpy()

                    - reference
                )
            )
        )

        summary = summarize(df)

        rows.append({

            "max_step_s": step,

            "max_temperature_difference_C": error,

            **summary
        })

    table = pd.DataFrame(rows)

    table.to_csv(

        OUT / "V4_convergence.csv",

        index=False
    )

    baseline_error = float(

        table.loc[

            table.max_step_s == 1.0,

            "max_temperature_difference_C"

        ].iloc[0]
    )

    record_test(

        "V4 Numerical convergence",

        "Baseline vs refined temperature error (C)",

        baseline_error,

        0.01
    )

    print(

        table[[

            "max_step_s",

            "max_temperature_difference_C"

        ]].to_string(index=False)
    )

    fig, ax = plt.subplots(figsize=(8, 4.5))

    plot_data = table[
        table.max_step_s != 0.25
    ]

    ax.plot(

        plot_data.max_step_s,

        plot_data.max_temperature_difference_C,

        marker="o",

        color="navy"
    )

    ax.set(

        xlabel="Maximum integration step (s)",

        ylabel="Maximum temperature difference (C)",

        title="Version 2 numerical convergence"
    )

    ax.grid(alpha=0.25)

    save_figure(

        fig,

        "V4_numerical_convergence.png"
    )


# ============================================================
# 7. V5 - EQUAL-TEMPERATURE LIMITING CASE
# ============================================================

def validate_equal_temperature():

    y = np.array(

        [SYSTEM.ambient_temp]*4

        + [0.0]*4
    )

    result = rates(

        y,

        0.65,

        CONTROL
    )

    heat_transfer = [

        result["battery_rejection_W"],

        result["esc_to_sink_W"],

        result["motor_rejection_W"],

        result["sink_rejection_W"]
    ]

    record_test(

        "V5 Equal-temperature limiting case",

        "Maximum heat-transfer rate (W)",

        float(np.max(np.abs(heat_transfer))),

        1e-10
    )


# ============================================================
# 8. V6 - MANUFACTURER MOTOR COMPARISON
# ============================================================

def validate_manufacturer():

    power, thrust, rpm = propulsion(1.0)

    heat = (

        power

        * ESC.efficiency

        * (1.0 - MOTOR.efficiency)
    )

    t = np.linspace(

        0,

        REFERENCE_TEST_DURATION,

        601
    )

    rows = []

    fig, ax = plt.subplots(figsize=(9, 5))

    for name in ["cylinder", "rotating"]:

        modified_motor = replace(

            MOTOR,

            convection_model=name
        )

        h, area, G, valid = get_motor_properties(

            thrust,

            rpm,

            motor=modified_motor
        )

        temperature = constant_temperature_response(

            t,

            heat,

            G,

            modified_motor.thermal_capacitance,

            SYSTEM.ambient_temp,

            SYSTEM.initial_temp
        )

        endpoint = float(temperature[-1])

        difference = abs(

            endpoint - REFERENCE_MOTOR_TEMP
        )

        rows.append({

            "model": name,

            "predicted_temperature_C": endpoint,

            "reference_temperature_C":
                REFERENCE_MOTOR_TEMP,

            "absolute_discrepancy_C": difference,

            "convection_h_W_m2K": h,

            "convection_area_m2": area,

            "conductance_W_K": G,

            "correlation_in_range": valid
        })

        ax.plot(

            t/60,

            temperature,

            linewidth=2,

            label=name.capitalize() + " model"
        )

    table = pd.DataFrame(rows)

    old_error = table.iloc[0].absolute_discrepancy_C

    new_error = table.iloc[1].absolute_discrepancy_C

    reduction = (

        100.0

        * (old_error - new_error)

        / old_error
    )

    print("\nV6 - MANUFACTURER COMPARISON")

    print(table.to_string(index=False))

    print(

        f"Discrepancy reduction: {reduction:.2f}%"
    )

    print(
        "Manufacturer test conditions are incomplete."
    )

    print(
        "The remaining discrepancy prevents a claim "
        "of experimental validation."
    )

    RESULTS.append({

        "test": "V6 Manufacturer comparison",

        "metric": "Version 2 absolute discrepancy (C)",

        "value": float(new_error),

        "tolerance": np.nan,

        "status": "DISCREPANCY"
    })

    table.to_csv(

        OUT / "V6_manufacturer_comparison.csv",

        index=False
    )

    ax.scatter(

        [REFERENCE_TEST_DURATION/60],

        [REFERENCE_MOTOR_TEMP],

        s=80,

        color="darkred",

        zorder=5,

        label="Manufacturer endpoint"
    )

    ax.set(

        xlabel="Operating time (min)",

        ylabel="Motor temperature (C)",

        title="Manufacturer comparison: model refinement"
    )

    ax.legend()

    ax.grid(alpha=0.25)

    save_figure(

        fig,

        "V6_manufacturer_comparison.png"
    )


# ============================================================
# 9. V7 - MOTOR PARAMETER SENSITIVITY
# ============================================================

def validate_motor_sensitivity():

    efficiencies = [

        0.60, 0.70, 0.75,

        0.80, 0.85, 0.90
    ]

    factors = [

        0.25, 0.50, 1.00,

        1.50, 2.00
    ]

    rows = []

    print("\nV7 - MOTOR SENSITIVITY")

    for efficiency in efficiencies:

        for factor in factors:

            motor = replace(

                MOTOR,

                efficiency=efficiency,

                local_airflow_factor=factor
            )

            df = simulate(

                motor=motor,

                control=CONTROL,

                max_step=2.0
            )

            peak = float(df.motor_C.max())

            power, thrust, rpm = propulsion(1.0)

            h, area, G, valid = get_motor_properties(

                thrust,

                rpm,

                motor=motor
            )

            heat = (

                power

                * ESC.efficiency

                * (1.0 - efficiency)
            )

            reference_test = (
                constant_temperature_response(

                    REFERENCE_TEST_DURATION,

                    heat,

                    G,

                    motor.thermal_capacitance,

                    SYSTEM.ambient_temp,

                    SYSTEM.initial_temp
                )
            )

            rows.append({

                "motor_efficiency": efficiency,

                "airflow_factor": factor,

                "mission_peak_temperature_C": peak,

                "full_throttle_temperature_C":
                    reference_test,

                "reference_difference_C":
                    reference_test - REFERENCE_MOTOR_TEMP,

                "motor_threshold_met":
                    peak <= motor.temp_limit,

                "reference_correlation_in_range":
                    valid,

                "mission_correlation_in_range":

                    bool(

                        df["motor_correlation_in_range"]

                        .eq(True)

                        .all()
                    )

                    if motor.convection_model == "rotating"

                    else None
            })

    table = pd.DataFrame(rows)

    table.to_csv(

        OUT / "V7_motor_sensitivity.csv",

        index=False
    )

    passed = int(

        table.motor_threshold_met.sum()
    )

    print(f"Cases evaluated: {len(table)}")

    print(

        f"Cases meeting motor threshold: "

        f"{passed}/{len(table)}"
    )

    print(

        f"Minimum predicted mission peak: "

        f"{table.mission_peak_temperature_C.min():.2f} C"
    )

    print(

        f"Maximum predicted mission peak: "

        f"{table.mission_peak_temperature_C.max():.2f} C"
    )

    RESULTS.append({

        "test": "V7 Motor sensitivity",

        "metric": "Cases meeting motor threshold",

        "value": passed,

        "tolerance": np.nan,

        "status": "INVESTIGATED"
    })

    pivot = table.pivot(

        index="motor_efficiency",

        columns="airflow_factor",

        values="mission_peak_temperature_C"
    )

    fig, ax = plt.subplots(figsize=(9, 6))

    image = ax.imshow(

        pivot.to_numpy(),

        cmap="coolwarm",

        aspect="auto",

        origin="lower"
    )

    ax.set_xticks(

        np.arange(len(pivot.columns)),

        labels=[

            f"{v:.2f}"

            for v in pivot.columns
        ]
    )

    ax.set_yticks(

        np.arange(len(pivot.index)),

        labels=[

            f"{v*100:.0f}%"

            for v in pivot.index
        ]
    )

    for i in range(len(pivot.index)):

        for j in range(len(pivot.columns)):

            ax.text(

                j,

                i,

                f"{pivot.iloc[i, j]:.1f}",

                ha="center",

                va="center",

                fontsize=9
            )

    ax.set(

        xlabel="Local airflow factor",

        ylabel="Motor efficiency",

        title="Version 2 motor temperature sensitivity"
    )

    colorbar = fig.colorbar(image, ax=ax)

    colorbar.set_label(

        "Peak mission motor temperature (C)"
    )

    save_figure(

        fig,

        "V7_motor_sensitivity_heatmap.png"
    )


# ============================================================
# 10. V8 - ANALYTICAL BATTERY VERIFICATION
# ============================================================

def validate_battery_analytical():

    throttle = 0.65

    df = simulate(

        profile=[
            ("Constant load", 600.0, throttle)
        ],

        control=CONTROL
    )

    power, thrust, rpm = propulsion(throttle)

    cooling_power = (

        SYSTEM.n_fans

        * FAN.rated_power

        / FAN.converter_efficiency
    )

    terminal_power = (

        SYSTEM.n_motors * power

        + cooling_power
    )

    current = terminal_power / BATTERY.voltage

    heat = current**2 * BATTERY.resistance

    G = (

        BATTERY.h_natural

        * BATTERY.surface_area
    )

    exact = constant_temperature_response(

        df.time_s.to_numpy(),

        heat,

        G,

        BATTERY.thermal_capacitance,

        SYSTEM.ambient_temp,

        SYSTEM.initial_temp
    )

    numerical = df.battery_C.to_numpy()

    error = numerical - exact

    record_test(

        "V8 Analytical battery verification",

        "Maximum battery temperature error (C)",

        float(np.max(np.abs(error))),

        0.01
    )

    print(

        f"Battery thermal time constant: "

        f"{BATTERY.thermal_capacitance/G:.3f} s"
    )

    pd.DataFrame({

        "time_s": df.time_s,

        "numerical_C": numerical,

        "analytical_C": exact,

        "error_C": error

    }).to_csv(

        OUT / "V8_battery_analytical.csv",

        index=False
    )

    fig, ax = plt.subplots(figsize=(9, 5))

    ax.plot(

        df.time_s/60,

        exact,

        label="Analytical solution",

        linewidth=2
    )

    ax.plot(

        df.time_s/60,

        numerical,

        linestyle="none",

        marker="o",

        markevery=30,

        label="Numerical solution"
    )

    ax.set(

        xlabel="Time (min)",

        ylabel="Battery temperature (C)",

        title="Battery analytical verification"
    )

    ax.legend()

    ax.grid(alpha=0.25)

    save_figure(

        fig,

        "V8_battery_analytical.png"
    )


# ============================================================
# 11. V9 - COUPLED ESC AND HEAT SINK VERIFICATION
# ============================================================

def validate_esc_sink_analytical():

    throttle = 0.65

    df = simulate(

        profile=[
            ("Constant load", 600.0, throttle)
        ],

        control=CONTROL
    )

    power, thrust, rpm = propulsion(throttle)

    Q = power * (1.0 - ESC.efficiency)

    Ce = ESC.thermal_capacitance

    Ch = HEATSINK.thermal_capacitance

    R = ESC.contact_resistance

    Ta = SYSTEM.ambient_temp

    # Calculate heat sink conductance using
    # a unit temperature difference.

    cooling = heatsink_cooling(

        Ta + 1.0,

        Ta,

        1.0
    )

    G = float(cooling[0])

    # Coupled linear energy equations:
    #
    # Ce*dTe/dt = Q - (Te-Th)/R
    #
    # Ch*dTh/dt = (Te-Th)/R - G*(Th-Ta)

    A = np.array([

        [
            -1.0/(R*Ce),

            1.0/(R*Ce)
        ],

        [
            1.0/(R*Ch),

            -(1.0/R + G)/Ch
        ]
    ])

    b = np.array([

        Q/Ce,

        0.0
    ])

    # Temperature differences above ambient.

    steady = np.linalg.solve(-A, b)

    initial = np.array([

        SYSTEM.initial_temp - Ta,

        SYSTEM.initial_temp - Ta
    ])

    analytical = np.array([

        steady

        + expm(A*t) @ (initial - steady)

        + Ta

        for t in df.time_s.to_numpy()
    ])

    numerical = df[[

        "esc_C",

        "sink_C"

    ]].to_numpy()

    error = numerical - analytical

    record_test(

        "V9 Coupled ESC and heat sink verification",

        "Maximum coupled temperature error (C)",

        float(np.max(np.abs(error))),

        0.01
    )

    pd.DataFrame({

        "time_s": df.time_s,

        "esc_numerical_C": numerical[:, 0],

        "esc_analytical_C": analytical[:, 0],

        "sink_numerical_C": numerical[:, 1],

        "sink_analytical_C": analytical[:, 1]

    }).to_csv(

        OUT / "V9_esc_sink_analytical.csv",

        index=False
    )

    fig, ax = plt.subplots(figsize=(9, 5))

    ax.plot(

        df.time_s/60,

        analytical[:, 0],

        color="darkorange",

        label="ESC analytical"
    )

    ax.plot(

        df.time_s/60,

        numerical[:, 0],

        linestyle="none",

        marker="o",

        markevery=30,

        color="black",

        label="ESC numerical"
    )

    ax.plot(

        df.time_s/60,

        analytical[:, 1],

        color="navy",

        label="Heat sink analytical"
    )

    ax.plot(

        df.time_s/60,

        numerical[:, 1],

        linestyle="none",

        marker="s",

        markevery=30,

        color="green",

        label="Heat sink numerical"
    )

    ax.set(

        xlabel="Time (min)",

        ylabel="Temperature (C)",

        title="Coupled ESC and heat sink verification"
    )

    ax.legend()

    ax.grid(alpha=0.25)

    save_figure(

        fig,

        "V9_esc_sink_analytical.png"
    )


# ============================================================
# 12. V10 - STEADY-FLOW COOLING ENERGY VERIFICATION
# ============================================================

def validate_sssf(df):

    active = df[

        df.air_mass_flow_in_kg_s > 0

    ].copy()

    if active.empty:

        raise ValueError(
            "No active cooling samples available."
        )

    # Reconstruct forced-flow heat absorption.

    heat_air = (

        active.air_mass_flow_in_kg_s

        * SYSTEM.air_cp

        * (
            active.air_outlet_C

            - SYSTEM.ambient_temp
        )
    )

    # At the full-speed baseline, confirm that
    # forced convection dominates the natural
    # convection conductance.

    g_nat = (

        HEATSINK.h_natural

        * HEATSINK.surface_area
    )

    full_speed = heatsink_cooling(

        SYSTEM.ambient_temp + 1.0,

        SYSTEM.ambient_temp,

        1.0
    )

    g_air = (

        full_speed[1]

        * SYSTEM.air_cp

        * (
            full_speed[2]

            - SYSTEM.ambient_temp
        )
    )

    if g_air < g_nat:

        raise ValueError(

            "Forced convection does not dominate "

            "the selected baseline."
        )

    error = (

        active.sink_rejection_W

        - heat_air
    )

    record_test(

        "V10 SSSF cooling energy balance",

        "Maximum airflow energy residual (W)",

        float(error.abs().max()),

        1e-8
    )

    print(

        f"Maximum cooling air outlet temperature: "

        f"{active.air_outlet_C.max():.4f} C"
    )

    pd.DataFrame({

        "time_s": active.time_s,

        "sink_heat_rejection_W":
            active.sink_rejection_W,

        "air_heat_absorption_W": heat_air,

        "energy_residual_W": error

    }).to_csv(

        OUT / "V10_sssf_energy_balance.csv",

        index=False
    )

    fig, ax = plt.subplots(figsize=(9, 5))

    ax.plot(

        active.time_s/60,

        active.sink_rejection_W,

        linewidth=2,

        label="Heat sink heat rejection"
    )

    ax.plot(

        active.time_s/60,

        heat_air,

        linestyle="none",

        marker="o",

        markevery=30,

        label="Air enthalpy increase"
    )

    ax.set(

        xlabel="Flight time (min)",

        ylabel="Heat-transfer rate (W)",

        title="Steady-flow cooling energy verification"
    )

    ax.legend()

    ax.grid(alpha=0.25)

    save_figure(

        fig,

        "V10_sssf_energy_balance.png"
    )


# ============================================================
# 13. V11 - AIRFLOW TEMPERATURE BOUNDS
# ============================================================

def validate_air_temperature_bounds(df):

    active = df[

        df.air_mass_flow_in_kg_s > 0

    ].copy()

    lower = np.minimum(

        SYSTEM.ambient_temp,

        active.sink_C
    )

    upper = np.maximum(

        SYSTEM.ambient_temp,

        active.sink_C
    )

    violation = np.maximum(

        lower - active.air_outlet_C,

        active.air_outlet_C - upper
    )

    error = float(

        np.maximum(violation, 0.0).max()
    )

    record_test(

        "V11 Cooling air temperature bounds",

        "Maximum temperature-bound violation (C)",

        error,

        1e-8
    )


# ============================================================
# 14. V12 - SYSTEM-WIDE UNCERTAINTY SCREENING
# ============================================================

def validate_system_sensitivity():

    baseline = summarize(

        simulate(control=CONTROL)
    )

    cases = [

        (
            "Motor efficiency",
            "motor",
            "efficiency",
            0.60,
            0.90
        ),

        (
            "Motor local airflow",
            "motor",
            "local_airflow_factor",
            0.25,
            2.00
        ),

        (
            "ESC efficiency",
            "esc",
            "efficiency",
            0.90,
            0.99
        ),

        (
            "Battery resistance",
            "battery",
            "resistance",
            0.006,
            0.024
        ),

        (
            "Battery specific heat",
            "battery",
            "cp",
            900.0,
            1300.0
        ),

        (
            "Motor specific heat",
            "motor",
            "cp",
            400.0,
            700.0
        ),

        (
            "ESC specific heat",
            "esc",
            "cp",
            600.0,
            1000.0
        ),

        (
            "Installed fan airflow",
            "fan",
            "airflow_factor",
            0.40,
            1.00
        ),

        (
            "Converter efficiency",
            "fan",
            "converter_efficiency",
            0.85,
            0.95
        ),

        (
            "Thermal pad thickness",
            "esc",
            "interface_thickness",
            0.0003,
            0.0012
        )
    ]

    objects = {

        "battery": BATTERY,

        "motor": MOTOR,

        "esc": ESC,

        "fan": FAN
    }

    rows = []

    print("\nV12 - SYSTEM-WIDE UNCERTAINTY")

    for label, component, field, low, high in cases:

        for bound, value in [

            ("Lower", low),

            ("Upper", high)
        ]:

            modified = replace(

                objects[component],

                **{field: value}
            )

            parameters = {

                component: modified
            }

            try:

                df = simulate(

                    control=CONTROL,

                    max_step=2.0,

                    **parameters
                )

                summary = summarize(

                    df,

                    battery=parameters.get(
                        "battery", BATTERY
                    ),

                    motor=parameters.get(
                        "motor", MOTOR
                    ),

                    esc=parameters.get(
                        "esc", ESC
                    )
                )

            except ValueError as error:

                rows.append({

                    "parameter": label,

                    "bound": bound,

                    "value": value,

                    "status": str(error)
                })

                continue

            rows.append({

                "parameter": label,

                "bound": bound,

                "value": value,

                "status": "Simulated",

                **summary,

                "battery_change_C":

                    summary["battery_C"]

                    - baseline["battery_C"],

                "esc_change_C":

                    summary["esc_C"]

                    - baseline["esc_C"],

                "motor_change_C":

                    summary["motor_C"]

                    - baseline["motor_C"],

                "sink_change_C":

                    summary["sink_C"]

                    - baseline["sink_C"],

                "correlation_in_range_fraction":

                    df["motor_correlation_in_range"]

                    .eq(True)

                    .mean()
            })

    table = pd.DataFrame(rows)

    table.to_csv(

        OUT / "V12_system_sensitivity.csv",

        index=False
    )

    successful = table[

        table.status == "Simulated"
    ]

    print(

        f"Successfully simulated: "

        f"{len(successful)}/{len(table)}"
    )

    print(

        successful[[

            "parameter",

            "bound",

            "battery_C",

            "esc_C",

            "motor_C",

            "sink_C",

            "thermal_limits_met"

        ]].to_string(index=False)
    )

    RESULTS.append({

        "test": "V12 System-wide uncertainty screening",

        "metric": "Successfully simulated cases",

        "value": len(successful),

        "tolerance": np.nan,

        "status": "INVESTIGATED"
    })

    columns = [

        "battery_change_C",

        "esc_change_C",

        "motor_change_C",

        "sink_change_C"
    ]

    component_labels = [

        "Battery",

        "ESC",

        "Motor",

        "Heat sink"
    ]

    if not successful.empty:

        values = successful[columns].to_numpy()

        labels = (

            successful.parameter

            + " - "

            + successful.bound
        )

        limit = max(

            1.0,

            np.abs(values).max()
        )

        fig, ax = plt.subplots(figsize=(10, 10))

        image = ax.imshow(

            values,

            cmap="coolwarm",

            aspect="auto",

            vmin=-limit,

            vmax=limit
        )

        ax.set_xticks(

            np.arange(4),

            labels=component_labels
        )

        ax.set_yticks(

            np.arange(len(labels)),

            labels=labels
        )

        for i in range(len(values)):

            for j in range(4):

                ax.text(

                    j,

                    i,

                    f"{values[i, j]:+.1f}",

                    ha="center",

                    va="center",

                    fontsize=8
                )

        ax.set_title(

            "System-wide temperature sensitivity"
        )

        colorbar = fig.colorbar(image, ax=ax)

        colorbar.set_label(

            "Peak temperature change from baseline (C)"
        )

        save_figure(

            fig,

            "V12_system_sensitivity_heatmap.png"
        )


# ============================================================
# 15. CORRELATION APPLICABILITY REPORT
# ============================================================

def report_correlation_domain(df):

    rows = []

    for phase, duration, throttle in FLIGHT_PROFILE:

        power, thrust, rpm = propulsion(throttle)

        result = rotating_motor_convection(

            thrust,

            rpm
        )

        rows.append({

            "phase": phase,

            "duration_s": duration,

            "throttle": throttle,

            "Re_axial": result["Re_axial"],

            "Re_rotational":
                result["Re_rotational"],

            "aspect_ratio":
                result["aspect_ratio"],

            "within_nominal_range":
                result["within_range"]
        })

    table = pd.DataFrame(rows)

    valid_duration = table.loc[

        table.within_nominal_range,

        "duration_s"

    ].sum()

    total_duration = table.duration_s.sum()

    percent = (

        100.0

        * valid_duration

        / total_duration
    )

    print("\nCORRELATION APPLICABILITY")

    print(table.to_string(index=False))

    print(

        f"Mission duration within nominal "

        f"correlation domain: {percent:.2f}%"
    )

    print(

        "In-range status does not establish "

        "accuracy of the estimated local airflow."
    )

    table.to_csv(

        OUT / "correlation_applicability.csv",

        index=False
    )


# ============================================================
# 16. EXECUTE COMPLETE VERIFICATION
# ============================================================

if __name__ == "__main__":

    print("=" * 70)

    print("AME 310 - UAV THERMAL MANAGEMENT")

    print("MODEL VERIFICATION AND VALIDATION - VERSION 2")

    print("=" * 70)

    baseline = simulate(

        control=CONTROL
    )

    validate_energy(baseline)

    validate_mass(baseline)

    validate_motor_analytical()

    validate_convergence()

    validate_equal_temperature()

    validate_manufacturer()

    validate_motor_sensitivity()

    validate_battery_analytical()

    validate_esc_sink_analytical()

    validate_sssf(baseline)

    validate_air_temperature_bounds(baseline)

    validate_system_sensitivity()

    report_correlation_domain(baseline)

    summary = pd.DataFrame(RESULTS)

    summary.to_csv(

        OUT / "validation_summary.csv",

        index=False
    )

    passed = int(

        summary.status.eq("PASS").sum()
    )

    failed = int(

        summary.status.eq("FAIL").sum()
    )

    print("\n" + "=" * 70)

    print("FINAL VERIFICATION SUMMARY")

    print("=" * 70)

    print(summary.to_string(index=False))

    print(

        f"\nNumerical verification tests passed: "

        f"{passed}/{passed + failed}"
    )

    print(

        f"Numerical verification failures: {failed}"
    )

    print("\nResults saved to:")

    print(OUT)

    print(

        "\nNumerical verification does not establish "

        "experimental accuracy."

    )

    print(

        "Manufacturer discrepancy and parameter "

        "uncertainties must be disclosed."

    )

    print("=" * 70)
