
"""
AME 310 - Fall 2026
Victoria Rojas

Thermodynamic Modeling and Optimization of UAV
Thermal Management Systems Under Variable Flight Conditions

File: validation.py

Purpose:
    Verify numerical accuracy, conservation relationships,
    analytical agreement, numerical convergence, and
    investigate uncertainty in the preliminary motor model.

Revision History:
    Date          Description
    --------------------------------------------------------
    2026-11-25    Initial model verification and validation
"""

from dataclasses import replace
from pathlib import Path

import numpy as np
import pandas as pd
import matplotlib.pyplot as plt

from parameters import (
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

from model import (
    CoolingControl,
    propulsion,
    motor_convection,
    rates,
    simulate,
    summarize
)


# ============================================================
# 1. OUTPUT DIRECTORY
# ============================================================

OUT = (
    Path(__file__).resolve().parent
    / "validation_results"
)

OUT.mkdir(exist_ok=True)

CONTROL = CoolingControl(
    mode="constant",
    speed=1.0
)


# ============================================================
# 2. ENERGY CONSERVATION VERIFICATION
# ============================================================

def validate_energy(df):

    """
    Verify integrated First Law energy conservation.

    Battery energy depletion =
        Mechanical shaft work
        + Cooling system energy
        + Rejected thermal energy
        + Stored thermal energy
    """

    residual = (

        df["battery_energy_used_J"]

        - df["shaft_energy_J"]

        - df["cooling_energy_J"]

        - df["rejected_heat_J"]

        - df["stored_thermal_J"]
    )

    max_error = float(
        np.max(np.abs(residual))
    )

    total_energy = float(
        df["battery_energy_used_J"].iloc[-1]
    )

    relative_error = (
        max_error / total_energy * 100
    )

    tolerance = 1e-4  # J

    passed = max_error <= tolerance

    print("\nV1 - ENERGY CONSERVATION")

    print(
        f"Maximum absolute residual: "
        f"{max_error:.6e} J"
    )

    print(
        f"Relative residual: "
        f"{relative_error:.6e}%"
    )

    print(
        f"Result: {'PASS' if passed else 'FAIL'}"
    )

    # Plot conservation residual

    fig, ax = plt.subplots(figsize=(8, 4))

    ax.plot(
        df["time_s"]/60,
        residual,
        color="navy"
    )

    ax.axhline(
        0,
        color="black",
        linestyle="--"
    )

    ax.set(
        xlabel="Flight time (min)",
        ylabel="Energy residual (J)",
        title="Integrated First Law residual"
    )

    ax.grid(alpha=0.25)

    fig.tight_layout()

    fig.savefig(
        OUT / "V1_energy_conservation.png",
        dpi=300
    )

    plt.close(fig)

    return {

        "test": "V1 Energy conservation",

        "metric": "Maximum absolute residual (J)",

        "value": max_error,

        "tolerance": tolerance,

        "status": "PASS" if passed else "FAIL"
    }


# ============================================================
# 3. MASS CONSERVATION VERIFICATION
# ============================================================

def validate_mass(df):

    """
    Verify steady-flow continuity.

    Air mass accumulation is neglected.

    This balance is satisfied by construction and does
    not independently validate the actual installed airflow.
    """

    residual = (

        df["air_mass_flow_in_kg_s"]

        - df["air_mass_flow_out_kg_s"]
    )

    max_error = float(
        np.max(np.abs(residual))
    )

    tolerance = 1e-12  # kg/s

    passed = max_error <= tolerance

    print("\nV2 - MASS CONSERVATION")

    print(
        f"Maximum mass-flow residual: "
        f"{max_error:.6e} kg/s"
    )

    print(
        f"Result: {'PASS' if passed else 'FAIL'}"
    )

    print(
        "Continuity is enforced by the steady-flow assumption."
    )

    return {

        "test": "V2 Mass conservation",

        "metric": "Mass-flow residual (kg/s)",

        "value": max_error,

        "tolerance": tolerance,

        "status": "PASS" if passed else "FAIL"
    }


# ============================================================
# 4. ANALYTICAL MOTOR TEMPERATURE VERIFICATION
# ============================================================

def validate_analytical():

    """
    Compare numerical motor temperature with the exact
    analytical solution at constant operating conditions.

    Governing equation:

        C dT/dt = Q - hA(T - T_ambient)
    """

    throttle = 0.65

    duration = 600.0

    profile = [

        ("Constant throttle", duration, throttle)
    ]

    # Numerical solution

    df = simulate(

        profile=profile,

        control=CONTROL
    )

    # Constant electrical input and thrust

    power, thrust, rpm = propulsion(
        throttle
    )

    # Heat generation per motor

    q_motor = (

        power

        * ESC.efficiency

        * (1 - MOTOR.efficiency)
    )

    # Motor convection coefficient

    vi, velocity, re, h = motor_convection(
        thrust
    )

    # Thermal capacitance and conductance

    C = MOTOR.thermal_capacitance

    G = h * MOTOR.surface_area

    # Thermal time constant

    tau = C / G

    # Steady-state temperature

    T_ss = (

        SYSTEM.ambient_temp

        + q_motor/G
    )

    t = df["time_s"].to_numpy()

    T0 = SYSTEM.initial_temp

    # Exact analytical solution

    T_exact = (

        T_ss

        + (T0 - T_ss)

        * np.exp(-t/tau)
    )

    T_num = df["motor_C"].to_numpy()

    # Absolute error

    error = T_num - T_exact

    max_error = float(
        np.max(np.abs(error))
    )

    rmse = float(
        np.sqrt(np.mean(error**2))
    )

    tolerance = 0.01  # deg C

    passed = max_error <= tolerance

    print("\nV3 - ANALYTICAL VERIFICATION")

    print(f"Throttle: {throttle*100:.1f}%")

    print(
        f"Motor heat generation: "
        f"{q_motor:.4f} W"
    )

    print(
        f"Convection coefficient: "
        f"{h:.4f} W/(m^2 K)"
    )

    print(
        f"Thermal time constant: "
        f"{tau:.4f} s"
    )

    print(
        f"Maximum temperature error: "
        f"{max_error:.6e} deg C"
    )

    print(
        f"RMSE: {rmse:.6e} deg C"
    )

    print(
        f"Result: {'PASS' if passed else 'FAIL'}"
    )

    # Save numerical and analytical data

    pd.DataFrame({

        "time_s": t,

        "numerical_C": T_num,

        "analytical_C": T_exact,

        "error_C": error

    }).to_csv(

        OUT / "V3_analytical_comparison.csv",

        index=False
    )

    # Plot both solutions and numerical error

    fig, axes = plt.subplots(
        2, 1,
        figsize=(8, 7),
        sharex=True
    )

    axes[0].plot(

        t/60,

        T_exact,

        color="navy",

        linewidth=2,

        label="Analytical solution"
    )

    axes[0].plot(

        t/60,

        T_num,

        color="darkorange",

        linestyle="none",

        marker="o",

        markersize=3,

        markevery=30,

        label="Numerical solution"
    )

    axes[0].set(

        ylabel="Motor temperature (deg C)",

        title="Analytical and numerical motor response"
    )

    axes[0].legend()

    axes[0].grid(alpha=0.25)

    axes[1].plot(

        t/60,

        error,

        color="darkred"
    )

    axes[1].set(

        xlabel="Time (min)",

        ylabel="Temperature error (deg C)"
    )

    axes[1].grid(alpha=0.25)

    fig.tight_layout()

    fig.savefig(

        OUT / "V3_analytical_verification.png",

        dpi=300
    )

    plt.close(fig)

    return {

        "test": "V3 Analytical verification",

        "metric": "Maximum temperature error (C)",

        "value": max_error,

        "tolerance": tolerance,

        "status": "PASS" if passed else "FAIL"
    }


# ============================================================
# 5. NUMERICAL CONVERGENCE
# ============================================================

def validate_convergence():

    """
    Evaluate sensitivity to maximum integration time step.

    Keep output sampling constant so temperature histories
    can be compared at identical times.
    """

    step_sizes = [

        4.0,

        2.0,

        1.0,

        0.5,

        0.25
    ]

    results = []

    solutions = {}

    temperature_columns = [

        "battery_C",

        "esc_C",

        "motor_C",

        "sink_C"
    ]

    print("\nV4 - NUMERICAL CONVERGENCE")

    for dt in step_sizes:

        df = simulate(

            control=CONTROL,

            output_step=1.0,

            max_step=dt
        )

        solutions[dt] = df

        summary = summarize(df)

        results.append({

            "max_step_s": dt,

            "peak_battery_C": summary["battery_C"],

            "peak_esc_C": summary["esc_C"],

            "peak_motor_C": summary["motor_C"],

            "peak_sink_C": summary["sink_C"],

            "battery_used_Wh": summary["battery_used_Wh"],

            "energy_residual_J":
                summary["max_abs_energy_residual_J"]
        })

    # Use smallest step as reference

    reference = solutions[0.25]

    for row in results:

        dt = row["max_step_s"]

        difference = (

            solutions[dt][temperature_columns].to_numpy()

            - reference[temperature_columns].to_numpy()
        )

        row["max_temperature_difference_C"] = float(

            np.max(np.abs(difference))
        )

    table = pd.DataFrame(results)

    table.to_csv(

        OUT / "V4_convergence.csv",

        index=False
    )

    print(

        table.to_string(

            index=False,

            float_format=lambda x: f"{x:.8g}"
        )
    )

    baseline_error = float(

        table.loc[

            table["max_step_s"] == 1.0,

            "max_temperature_difference_C"

        ].iloc[0]
    )

    tolerance = 0.01  # deg C

    passed = baseline_error <= tolerance

    print(

        f"\nBaseline solver difference: "

        f"{baseline_error:.6e} deg C"
    )

    print(

        f"Result: {'PASS' if passed else 'FAIL'}"
    )

    # Convergence plot

    fig, ax = plt.subplots(figsize=(8, 4))

    plot_data = table[

        table["max_step_s"] != 0.25
    ]

    ax.plot(

        plot_data["max_step_s"],

        plot_data["max_temperature_difference_C"],

        marker="o",

        color="navy"
    )

    ax.set(

        xlabel="Maximum integration step (s)",

        ylabel="Maximum temperature difference (deg C)",

        title="Numerical convergence study"
    )

    ax.grid(alpha=0.25)

    fig.tight_layout()

    fig.savefig(

        OUT / "V4_numerical_convergence.png",

        dpi=300
    )

    plt.close(fig)

    return {

        "test": "V4 Numerical convergence",

        "metric": "Baseline vs refined solution (C)",

        "value": baseline_error,

        "tolerance": tolerance,

        "status": "PASS" if passed else "FAIL"
    }


# ============================================================
# 6. THERMAL EQUILIBRIUM LIMITING CASE
# ============================================================

def validate_equilibrium():

    """
    At ambient temperature, temperature differences
    and instantaneous heat-transfer rates must be zero.

    Electrical heat generation may still be nonzero.
    This is a heat-transfer limiting-case check,
    not a zero-power equilibrium simulation.
    """

    T = SYSTEM.ambient_temp

    y = np.array(

        [T]*4 + [0.0]*4
    )

    r = rates(

        y,

        0.65,

        CONTROL
    )

    heat_transfer = [

        r["battery_rejection_W"],

        r["motor_rejection_W"],

        r["esc_to_sink_W"],

        r["sink_rejection_W"]
    ]

    max_error = float(

        np.max(np.abs(heat_transfer))
    )

    tolerance = 1e-10  # W

    passed = max_error <= tolerance

    print("\nV5 - THERMAL EQUILIBRIUM")

    print(

        f"Maximum initial heat-transfer rate: "

        f"{max_error:.6e} W"
    )

    print(

        f"Result: {'PASS' if passed else 'FAIL'}"
    )

    return {

        "test": "V5 Thermal equilibrium",

        "metric": "Maximum heat transfer at equal T (W)",

        "value": max_error,

        "tolerance": tolerance,

        "status": "PASS" if passed else "FAIL"
    }


# ============================================================
# 7. MANUFACTURER MOTOR TEMPERATURE COMPARISON
# ============================================================

def validate_manufacturer():

    """
    Compare predicted motor temperature at full throttle
    after 600 seconds against the manufacturer-reported
    motor surface temperature.

    Source S1.

    The test ambient temperature and detailed installation
    conditions are unknown. This comparison is therefore
    limited and cannot establish experimental validation.
    """

    profile = [

        (

            "Manufacturer comparison",

            REFERENCE_TEST_DURATION,

            1.0
        )
    ]

    df = simulate(

        profile=profile,

        control=CONTROL
    )

    predicted = float(

        df["motor_C"].iloc[-1]
    )

    reference = REFERENCE_MOTOR_TEMP

    difference = predicted - reference

    # Examine the assumed motor heating and cooling

    p, thrust, rpm = propulsion(1.0)

    q_motor = (

        p

        * ESC.efficiency

        * (1 - MOTOR.efficiency)
    )

    vi, velocity, re, h = motor_convection(

        thrust
    )

    delta_T = (

        reference - SYSTEM.ambient_temp
    )

    # Approximate convection coefficient required to
    # sustain the reference temperature at steady state.

    if delta_T > 0:

        h_required_ss = (

            q_motor

            / (MOTOR.surface_area * delta_T)
        )

    else:

        h_required_ss = np.nan

    print("\nV6 - MANUFACTURER COMPARISON")

    print(

        f"Manufacturer reported temperature: "

        f"{reference:.2f} deg C"
    )

    print(

        f"Predicted final temperature: "

        f"{predicted:.2f} deg C"
    )

    print(

        f"Temperature difference: "

        f"{difference:.2f} deg C"
    )

    print(

        f"Predicted motor heat generation: "

        f"{q_motor:.2f} W"
    )

    print(

        f"Model convection coefficient: "

        f"{h:.2f} W/(m^2 K)"
    )

    print(

        f"Approximate required steady-state h: "

        f"{h_required_ss:.2f} W/(m^2 K)"
    )

    print(

        "Reference test conditions are incomplete."

    )

    print(

        "Result: MODEL DISCREPANCY; INVESTIGATION REQUIRED"
    )

    pd.DataFrame([{

        "reference_temperature_C": reference,

        "predicted_temperature_C": predicted,

        "difference_C": difference,

        "assumed_ambient_C": SYSTEM.ambient_temp,

        "motor_efficiency": MOTOR.efficiency,

        "heat_generation_W": q_motor,

        "model_h_W_m2K": h,

        "required_steady_h_W_m2K": h_required_ss

    }]).to_csv(

        OUT / "V6_manufacturer_comparison.csv",

        index=False
    )

    fig, ax = plt.subplots(figsize=(8, 5))

    ax.plot(

        df["time_s"]/60,

        df["motor_C"],

        color="navy",

        linewidth=2,

        label="Preliminary model"
    )

    ax.scatter(

        [REFERENCE_TEST_DURATION/60],

        [reference],

        color="darkred",

        s=75,

        zorder=5,

        label="Manufacturer reported endpoint"
    )

    ax.set(

        xlabel="Operating time (min)",

        ylabel="Motor temperature (deg C)",

        title="Full-throttle manufacturer comparison"
    )

    ax.legend()

    ax.grid(alpha=0.25)

    fig.tight_layout()

    fig.savefig(

        OUT / "V6_manufacturer_comparison.png",

        dpi=300
    )

    plt.close(fig)

    return {

        "test": "V6 Manufacturer comparison",

        "metric": "Temperature difference (C)",

        "value": difference,

        "tolerance": np.nan,

        "status": "DISCREPANCY"
    }


# ============================================================
# 8. MOTOR PARAMETER SENSITIVITY ANALYSIS
# ============================================================

def validate_motor_sensitivity():

    """
    Investigate how uncertain motor efficiency and
    effective local airflow influence motor temperature.

    The baseline model is not modified.

    Each combination is treated as a hypothetical case,
    not a measured or calibrated motor property.
    """

    efficiencies = [

        0.60,

        0.70,

        0.75,

        0.80,

        0.85,

        0.90
    ]

    airflow_factors = [

        0.25,

        0.50,

        1.00,

        1.50,

        2.00
    ]

    results = []

    print("\nV7 - MOTOR SENSITIVITY ANALYSIS")

    # Full-throttle manufacturer comparison

    p, thrust, rpm = propulsion(1.0)

    for efficiency in efficiencies:

        for factor in airflow_factors:

            # Create an independent parameter object

            modified_motor = replace(

                MOTOR,

                efficiency=efficiency,

                local_airflow_factor=factor
            )

            # Calculate heat generation

            q = (

                p

                * ESC.efficiency

                * (1 - efficiency)
            )

            # Calculate convection

            vi, velocity, re, h = motor_convection(

                thrust,

                motor=modified_motor
            )

            G = (

                h

                * modified_motor.surface_area
            )

            C = (

                modified_motor.thermal_capacitance
            )

            # Exact constant-load solution

            T_ss = (

                SYSTEM.ambient_temp

                + q/G
            )

            T_reference_test = (

                T_ss

                + (SYSTEM.initial_temp - T_ss)

                * np.exp(

                    -G*REFERENCE_TEST_DURATION/C
                )
            )

            # Simulate representative flight mission

            df = simulate(

                motor=modified_motor,

                control=CONTROL,

                max_step=2.0
            )

            peak_motor = float(

                df["motor_C"].max()
            )

            results.append({

                "motor_efficiency": efficiency,

                "airflow_factor": factor,

                "motor_h_W_m2K": h,

                "full_throttle_temperature_C":

                    T_reference_test,

                "reference_difference_C":

                    T_reference_test - REFERENCE_MOTOR_TEMP,

                "mission_peak_temperature_C":

                    peak_motor,

                "motor_threshold_met":

                    peak_motor <= MOTOR.temp_limit
            })

    table = pd.DataFrame(results)

    table.to_csv(

        OUT / "V7_motor_sensitivity.csv",

        index=False
    )

    # Determine range of predicted mission temperatures

    min_temp = float(

        table["mission_peak_temperature_C"].min()
    )

    max_temp = float(

        table["mission_peak_temperature_C"].max()
    )

    # Count cases meeting the motor design threshold

    cases_passed = int(

        table["motor_threshold_met"].sum()
    )

    print(

        f"Cases evaluated: {len(table)}"
    )

    print(

        f"Minimum mission peak temperature: "

        f"{min_temp:.2f} deg C"
    )

    print(

        f"Maximum mission peak temperature: "

        f"{max_temp:.2f} deg C"
    )

    print(

        f"Cases meeting motor threshold: "

        f"{cases_passed}/{len(table)}"
    )

    # Closest reference case within the tested grid.
    # This is not an independently validated parameter set.

    best_index = (

        table["reference_difference_C"].abs().idxmin()
    )

    closest = table.loc[best_index]

    print("\nClosest hypothetical manufacturer case:")

    print(closest.to_string())

    # --------------------------------------------------------
    # Sensitivity heat map
    # --------------------------------------------------------

    pivot = table.pivot(

        index="motor_efficiency",

        columns="airflow_factor",

        values="mission_peak_temperature_C"
    )

    fig, ax = plt.subplots(figsize=(9, 6))

    im = ax.imshow(

        pivot.to_numpy(),

        cmap="coolwarm",

        aspect="auto",

        origin="lower"
    )

    ax.set_xticks(

        np.arange(len(pivot.columns)),

        labels=[f"{v:.2f}" for v in pivot.columns]
    )

    ax.set_yticks(

        np.arange(len(pivot.index)),

        labels=[f"{100*v:.0f}%" for v in pivot.index]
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

        xlabel="Effective local motor airflow factor",

        ylabel="Motor electrical-to-mechanical efficiency",

        title="Sensitivity of peak mission motor temperature"
    )

    cbar = fig.colorbar(im, ax=ax)

    cbar.set_label("Peak motor temperature (deg C)")

    fig.tight_layout()

    fig.savefig(

        OUT / "V7_motor_sensitivity_heatmap.png",

        dpi=300
    )

    plt.close(fig)

    return {

        "test": "V7 Motor sensitivity",

        "metric": "Cases meeting motor threshold",

        "value": cases_passed,

        "tolerance": np.nan,

        "status": "INVESTIGATED"
    }


# ============================================================
# 9. EXECUTE COMPLETE VALIDATION PROCEDURE
# ============================================================

if __name__ == "__main__":

    print("=" * 65)

    print("AME 310 - UAV THERMAL MANAGEMENT")

    print("MODEL VERIFICATION AND VALIDATION - VERSION 1")

    print("=" * 65)

    baseline = simulate(

        control=CONTROL
    )

    validation_summary = [

        validate_energy(baseline),

        validate_mass(baseline),

        validate_analytical(),

        validate_convergence(),

        validate_equilibrium(),

        validate_manufacturer(),

        validate_motor_sensitivity()
    ]

    summary_table = pd.DataFrame(

        validation_summary
    )

    summary_table.to_csv(

        OUT / "validation_summary.csv",

        index=False
    )

    print("\n" + "=" * 65)

    print("VALIDATION SUMMARY")

    print("=" * 65)

    print(

        summary_table.to_string(index=False)
    )

    print("\nResults saved to:")

    print(OUT)

    print("\nValidation procedure complete.")

    print(

        "Numerical verification does not establish "

        "experimental accuracy."
    )

    print("=" * 65)
