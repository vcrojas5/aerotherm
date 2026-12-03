
"""
AME 310 - Fall 2026
Victoria Rojas

Thermodynamic Modeling and Optimization of UAV
Thermal Management Systems Under Variable Flight Conditions

File: investigations.py
Version: 1.0

Purpose:
    System-level engineering investigations,
    thermal operating envelope, cooling strategy
    comparison, and cooling failure analysis.
"""

from dataclasses import replace
from pathlib import Path

import numpy as np
import pandas as pd
import matplotlib.pyplot as plt

from aerotherm_model.parameters import (
    SYSTEM,
    BATTERY,
    MOTOR,
    ESC,
    FAN,
    HEATSINK,
    FLIGHT_PROFILE
)

from aerotherm_model.model import (
    CoolingControl,
    simulate,
    summarize
)


# ============================================================
# 1. OUTPUT SETTINGS
# ============================================================

OUT = (
    Path(__file__).resolve().parents[1]
    / "results"
    / "investigations"
)

OUT.mkdir(exist_ok=True)

plt.rcParams.update({
    "font.family": "DejaVu Sans",
    "font.size": 11,
    "axes.titlesize": 13,
    "axes.labelsize": 11,
    "figure.dpi": 120,
    "axes.spines.top": False,
    "axes.spines.right": False
})

COLORS = {
    "Battery": "#2563EB",
    "ESC": "#DC2626",
    "Motor": "#D97706",
    "Heat sink": "#059669"
}

COMPONENTS = {
    "Battery": "battery_C",
    "ESC": "esc_C",
    "Motor": "motor_C",
    "Heat sink": "sink_C"
}

LIMITS = {
    "Battery": BATTERY.temp_limit,
    "ESC": ESC.temp_limit,
    "Motor": MOTOR.temp_limit
}

FULL_COOLING = CoolingControl(
    mode="constant",
    speed=1.0
)

PASSIVE_COOLING = CoolingControl(
    mode="passive",
    speed=0.0
)

ADAPTIVE_COOLING = CoolingControl(
    mode="adaptive",
    speed=1.0,
    start_temp=45.0,
    full_temp=70.0
)


# ============================================================
# 2. GENERAL UTILITIES
# ============================================================

def save_figure(fig, filename):

    fig.tight_layout()

    fig.savefig(
        OUT / filename,
        dpi=300,
        bbox_inches="tight"
    )

    plt.close(fig)


def add_phase_boundaries(ax, profile=FLIGHT_PROFILE):

    elapsed = 0.0

    for phase, duration, throttle in profile[:-1]:

        elapsed += duration

        ax.axvline(
            elapsed / 60,
            color="gray",
            linestyle=":",
            alpha=0.5
        )


def mission_summary(df):

    result = summarize(df)

    margins = {
        "battery_margin_C":
            BATTERY.temp_limit - result["battery_C"],

        "esc_margin_C":
            ESC.temp_limit - result["esc_C"],

        "motor_margin_C":
            MOTOR.temp_limit - result["motor_C"]
    }

    result.update(margins)

    result["minimum_thermal_margin_C"] = min(
        margins.values()
    )

    result["limiting_component"] = min(
        margins,
        key=margins.get
    ).replace("_margin_C", "")

    result["mission_feasible"] = bool(
        result["thermal_limits_met"]
        and result["battery_reserve_met"]
    )

    result["final_soc_percent"] = (
        100 * result["final_soc"]
    )

    result["correlation_in_range_sample_percent"] = (
        100
        * df["motor_correlation_in_range"]
        .eq(True)
        .mean()
    )

    result["duration_min"] = (
        df.time_s.iloc[-1] / 60
    )

    return result


def first_threshold_crossing(df):

    thresholds = {
        "Battery": (
            "battery_C",
            BATTERY.temp_limit
        ),

        "ESC": (
            "esc_C",
            ESC.temp_limit
        ),

        "Motor": (
            "motor_C",
            MOTOR.temp_limit
        )
    }

    events = []

    for component, (column, limit) in thresholds.items():

        indices = np.flatnonzero(
            df[column].to_numpy() >= limit
        )

        if len(indices) > 0:

            events.append((
                float(df.time_s.iloc[indices[0]]),
                component
            ))

    indices = np.flatnonzero(
        df.soc.to_numpy() <= BATTERY.minimum_soc
    )

    if len(indices) > 0:

        events.append((
            float(df.time_s.iloc[indices[0]]),
            "Battery reserve"
        ))

    if not events:

        return np.nan, "None"

    return min(events, key=lambda item: item[0])


def run_case(
    profile=FLIGHT_PROFILE,
    control=FULL_COOLING,
    system=SYSTEM,
    **kwargs
):

    df = simulate(
        profile=profile,
        control=control,
        system=system,
        max_step=2.0,
        output_step=1.0,
        **kwargs
    )

    summary = mission_summary(df)

    time, component = first_threshold_crossing(df)

    summary["first_limit_time_s"] = time
    summary["first_limit_component"] = component

    return df, summary


# ============================================================
# 3. I1 - COOLING STRATEGY COMPARISON
# ============================================================

def investigate_cooling_strategies():

    print("\nI1 - COOLING STRATEGY COMPARISON")

    strategies = {
        "Passive": PASSIVE_COOLING,
        "Continuous": FULL_COOLING,
        "Adaptive": ADAPTIVE_COOLING
    }

    solutions = {}
    rows = []

    for name, control in strategies.items():

        df, summary = run_case(
            control=control
        )

        solutions[name] = df

        rows.append({
            "strategy": name,
            **summary
        })

        df.to_csv(
            OUT / f"I1_{name.lower()}_timeseries.csv",
            index=False
        )

    table = pd.DataFrame(rows)

    continuous = table.loc[
        table.strategy == "Continuous",
        "cooling_Wh"
    ].iloc[0]

    table["cooling_energy_saving_percent"] = (
        100
        * (continuous - table.cooling_Wh)
        / continuous
    )

    table.to_csv(
        OUT / "I1_cooling_strategy_summary.csv",
        index=False
    )

    print(table[[
        "strategy",
        "battery_C",
        "esc_C",
        "motor_C",
        "sink_C",
        "cooling_Wh",
        "final_soc_percent",
        "mission_feasible"
    ]].to_string(index=False))

    fig, axes = plt.subplots(
        2, 2,
        figsize=(12, 8),
        sharex=True
    )

    strategy_colors = {
        "Passive": "#DC2626",
        "Continuous": "#2563EB",
        "Adaptive": "#059669"
    }

    for ax, (component, column) in zip(
        axes.flat,
        COMPONENTS.items()
    ):

        for name, df in solutions.items():

            ax.plot(
                df.time_s / 60,
                df[column],
                linewidth=2,
                color=strategy_colors[name],
                label=name
            )

        if component in LIMITS:

            ax.axhline(
                LIMITS[component],
                color="black",
                linestyle="--",
                label="Temperature limit"
            )

        add_phase_boundaries(ax)

        ax.set_title(component)
        ax.set_ylabel("Temperature (C)")
        ax.grid(alpha=0.2)

    axes[1, 0].set_xlabel("Mission time (min)")
    axes[1, 1].set_xlabel("Mission time (min)")

    axes[0, 0].legend(
        fontsize=8,
        loc="best"
    )

    fig.suptitle(
        "I1: Component temperatures under cooling strategies"
    )

    save_figure(
        fig,
        "I1_cooling_strategy_temperatures.png"
    )

    fig, ax = plt.subplots(figsize=(9, 4.5))

    for name, df in solutions.items():

        ax.plot(
            df.time_s / 60,
            100 * df.fan_speed,
            color=strategy_colors[name],
            linewidth=2,
            label=name
        )

    add_phase_boundaries(ax)

    ax.set(
        xlabel="Mission time (min)",
        ylabel="Commanded fan speed (%)",
        title="I1: Cooling controller response"
    )

    ax.set_ylim(-5, 105)
    ax.legend()
    ax.grid(alpha=0.2)

    save_figure(
        fig,
        "I1_fan_controller_response.png"
    )

    fig, ax = plt.subplots(figsize=(8, 4.5))

    bars = ax.bar(
        table.strategy,
        table.cooling_Wh,
        color=[
            strategy_colors[name]
            for name in table.strategy
        ]
    )

    ax.bar_label(
        bars,
        fmt="%.4f Wh",
        padding=4
    )

    ax.set(
        ylabel="Cooling energy consumption (Wh)",
        title="I1: Cooling energy comparison"
    )

    ax.set_ylim(
        0,
        max(table.cooling_Wh) * 1.25
    )

    ax.grid(axis="y", alpha=0.2)

    save_figure(
        fig,
        "I1_cooling_energy_comparison.png"
    )


# ============================================================
# 4. I2 - AMBIENT TEMPERATURE INVESTIGATION
# ============================================================

def investigate_ambient_temperature():

    print("\nI2 - AMBIENT TEMPERATURE INVESTIGATION")

    temperatures = np.arange(0, 51, 5)

    rows = []

    for ambient in temperatures:

        system = replace(
            SYSTEM,
            ambient_temp=float(ambient),
            initial_temp=float(ambient)
        )

        df, summary = run_case(
            system=system,
            control=FULL_COOLING
        )

        rows.append({
            "ambient_C": ambient,
            **summary
        })

    table = pd.DataFrame(rows)

    table.to_csv(
        OUT / "I2_ambient_temperature_summary.csv",
        index=False
    )

    print(table[[
        "ambient_C",
        "battery_C",
        "esc_C",
        "motor_C",
        "minimum_thermal_margin_C",
        "limiting_component",
        "mission_feasible"
    ]].to_string(index=False))

    fig, axes = plt.subplots(
        2, 2,
        figsize=(11, 8),
        sharex=True
    )

    for ax, (component, column) in zip(
        axes.flat,
        COMPONENTS.items()
    ):

        ax.plot(
            table.ambient_C,
            table[column],
            color=COLORS[component],
            marker="o",
            linewidth=2
        )

        if component in LIMITS:

            ax.axhline(
                LIMITS[component],
                color="black",
                linestyle="--",
                label="Temperature limit"
            )

            ax.legend(fontsize=9)

        ax.set_title(component)
        ax.set_ylabel("Peak temperature (C)")
        ax.grid(alpha=0.2)

    axes[1, 0].set_xlabel(
        "Ambient temperature (C)"
    )

    axes[1, 1].set_xlabel(
        "Ambient temperature (C)"
    )

    fig.suptitle(
        "I2: Ambient temperature sensitivity"
    )

    save_figure(
        fig,
        "I2_ambient_temperature_effects.png"
    )

    fig, ax = plt.subplots(figsize=(9, 5))

    for component in ["Battery", "ESC", "Motor"]:

        column = (
            component.lower()
            + "_margin_C"
        )

        ax.plot(
            table.ambient_C,
            table[column],
            marker="o",
            linewidth=2,
            color=COLORS[component],
            label=component
        )

    ax.axhline(
        0,
        color="black",
        linestyle="--"
    )

    ax.set(
        xlabel="Ambient temperature (C)",
        ylabel="Temperature safety margin (C)",
        title="I2: Component thermal margins"
    )

    ax.legend()
    ax.grid(alpha=0.2)

    save_figure(
        fig,
        "I2_thermal_safety_margins.png"
    )


# ============================================================
# 5. I3 - PROPULSION LOAD INVESTIGATION
# ============================================================

def investigate_propulsion_load():

    print("\nI3 - CONSTANT PROPULSION LOAD")

    throttles = [
        0.50,
        0.57,
        0.65,
        0.75,
        0.85,
        1.00
    ]

    durations = [
        120,
        300,
        600,
        900
    ]

    rows = []

    for duration in durations:

        for throttle in throttles:

            profile = [
                (
                    "Constant load",
                    duration,
                    throttle
                )
            ]

            df, summary = run_case(
                profile=profile
            )

            rows.append({
                "throttle": throttle,
                "load_percent": throttle * 100,
                "prescribed_duration_min":
                    duration / 60,
                **summary
            })

    table = pd.DataFrame(rows)

    table.to_csv(
        OUT / "I3_propulsion_load_summary.csv",
        index=False
    )

    print(table[[
        "load_percent",
        "prescribed_duration_min",
        "battery_C",
        "esc_C",
        "motor_C",
        "final_soc_percent",
        "first_limit_component",
        "mission_feasible"
    ]].to_string(index=False))

    fig, axes = plt.subplots(
        2, 2,
        figsize=(12, 8),
        sharex=True
    )

    for ax, (component, column) in zip(
        axes.flat,
        COMPONENTS.items()
    ):

        for duration in durations:

            subset = table[
                table.prescribed_duration_min
                == duration / 60
            ]

            ax.plot(
                subset.load_percent,
                subset[column],
                marker="o",
                linewidth=2,
                label=f"{duration / 60:g} min"
            )

        if component in LIMITS:

            ax.axhline(
                LIMITS[component],
                color="black",
                linestyle="--"
            )

        ax.set_title(component)
        ax.set_ylabel("Peak temperature (C)")
        ax.grid(alpha=0.2)

    axes[0, 0].legend(fontsize=9)

    axes[1, 0].set_xlabel(
        "Prescribed throttle (%)"
    )

    axes[1, 1].set_xlabel(
        "Prescribed throttle (%)"
    )

    fig.suptitle(
        "I3: Thermal effects of load and duration"
    )

    save_figure(
        fig,
        "I3_load_duration_temperature.png"
    )

    fig, ax = plt.subplots(figsize=(9, 5))

    for duration in durations:

        subset = table[
            table.prescribed_duration_min
            == duration / 60
        ]

        ax.plot(
            subset.load_percent,
            subset.final_soc_percent,
            marker="o",
            linewidth=2,
            label=f"{duration / 60:g} min"
        )

    ax.axhline(
        100 * BATTERY.minimum_soc,
        color="darkred",
        linestyle="--",
        label="Minimum reserve"
    )

    ax.axhline(
        0,
        color="black",
        linestyle=":"
    )

    ax.set(
        xlabel="Prescribed throttle (%)",
        ylabel="Calculated final battery energy (%)",
        title="I3: Battery energy feasibility"
    )

    ax.legend()
    ax.grid(alpha=0.2)

    save_figure(
        fig,
        "I3_load_duration_battery_reserve.png"
    )

    print(
        "Constant-load cases are prescribed bench-style "
        "scenarios, not validated aircraft flight paths."
    )

    print(
        "Negative SOC is a mathematical energy deficit, "
        "not a physically achievable battery state."
    )


# ============================================================
# 6. I4 - THERMAL OPERATING ENVELOPE
# ============================================================

def investigate_operating_envelope():

    print("\nI4 - THERMAL OPERATING ENVELOPE")

    ambients = np.arange(0, 51, 5)

    duration_factors = [
        0.50,
        0.75,
        1.00,
        1.25,
        1.50,
        1.75,
        2.00
    ]

    rows = []

    for ambient in ambients:

        system = replace(
            SYSTEM,
            ambient_temp=float(ambient),
            initial_temp=float(ambient)
        )

        for factor in duration_factors:

            profile = [

                (
                    phase,
                    duration * factor,
                    throttle
                )

                for phase, duration, throttle
                in FLIGHT_PROFILE
            ]

            df, summary = run_case(
                profile=profile,
                system=system
            )

            thermal = summary["thermal_limits_met"]
            energy = summary["battery_reserve_met"]

            if thermal and energy:
                status = "Feasible"
                code = 0

            elif not thermal and energy:
                status = "Thermal limit"
                code = 1

            elif thermal and not energy:
                status = "Energy limit"
                code = 2

            else:
                status = "Thermal and energy limits"
                code = 3

            rows.append({
                "ambient_C": ambient,
                "duration_factor": factor,
                "status": status,
                "status_code": code,
                **summary
            })

    table = pd.DataFrame(rows)

    table.to_csv(
        OUT / "I4_operating_envelope.csv",
        index=False
    )

    print(
        table.status.value_counts().to_string()
    )

    from matplotlib.colors import ListedColormap
    from matplotlib.patches import Patch

    cmap = ListedColormap([
        "#34D399",
        "#F59E0B",
        "#60A5FA",
        "#EF4444"
    ])

    pivot = table.pivot(
        index="ambient_C",
        columns="duration_min",
        values="status_code"
    )

    fig, ax = plt.subplots(figsize=(10, 7))

    ax.imshow(
        pivot.to_numpy(),
        cmap=cmap,
        vmin=-0.5,
        vmax=3.5,
        origin="lower",
        aspect="auto"
    )

    ax.set_xticks(
        np.arange(len(pivot.columns)),
        labels=[
            f"{v:g}"
            for v in pivot.columns
        ]
    )

    ax.set_yticks(
        np.arange(len(pivot.index)),
        labels=[
            f"{v:g}"
            for v in pivot.index
        ]
    )

    symbols = {
        0: "OK",
        1: "T",
        2: "E",
        3: "T+E"
    }

    for i in range(len(pivot.index)):

        for j in range(len(pivot.columns)):

            code = int(pivot.iloc[i, j])

            ax.text(
                j,
                i,
                symbols[code],
                ha="center",
                va="center",
                fontsize=9,
                color="black"
            )

    legend = [

        Patch(
            facecolor="#34D399",
            label="Feasible"
        ),

        Patch(
            facecolor="#F59E0B",
            label="Thermal limit"
        ),

        Patch(
            facecolor="#60A5FA",
            label="Energy limit"
        ),

        Patch(
            facecolor="#EF4444",
            label="Both limits"
        )
    ]

    ax.legend(
        handles=legend,
        loc="upper center",
        bbox_to_anchor=(0.5, -0.11),
        ncol=2
    )

    ax.set(
        xlabel="Prescribed mission duration (min)",
        ylabel="Ambient temperature (C)",
        title="I4: Modeled UAV thermal and energy envelope"
    )

    save_figure(
        fig,
        "I4_operating_envelope.png"
    )

    fig, ax = plt.subplots(figsize=(9, 5))

    feasible = table[
        table.mission_feasible
    ]

    maximum_duration = (
        feasible.groupby("ambient_C")
        .duration_min.max()
        .reindex(ambients)
    )

    ax.plot(
        maximum_duration.index,
        maximum_duration.to_numpy(),
        marker="o",
        linewidth=2,
        color="#059669"
    )

    ax.set(
        xlabel="Ambient temperature (C)",
        ylabel="Longest feasible tested duration (min)",
        title="I4: Feasible mission duration"
    )

    ax.grid(alpha=0.2)

    save_figure(
        fig,
        "I4_maximum_feasible_duration.png"
    )

    print(
        "Envelope classifications use nominal "
        "model parameters and selected constraints."
    )


# ============================================================
# 7. I7 - DEGRADED COOLING INVESTIGATION
# ============================================================

def investigate_cooling_degradation():

    print("\nI7 - DEGRADED COOLING INVESTIGATION")

    speeds = [
        0.00,
        0.10,
        0.25,
        0.50,
        0.75,
        1.00
    ]

    ambient_conditions = [
        25.0,
        35.0,
        40.0
    ]

    rows = []

    for ambient in ambient_conditions:

        system = replace(
            SYSTEM,
            ambient_temp=ambient,
            initial_temp=ambient
        )

        for speed in speeds:

            control = CoolingControl(
                mode="constant",
                speed=speed
            )

            df, summary = run_case(
                control=control,
                system=system
            )

            rows.append({
                "ambient_C": ambient,
                "fan_speed_fraction": speed,
                "fan_speed_percent": 100 * speed,
                **summary
            })

    table = pd.DataFrame(rows)

    table.to_csv(
        OUT / "I7_cooling_degradation.csv",
        index=False
    )

    print(table[[
        "ambient_C",
        "fan_speed_percent",
        "esc_C",
        "sink_C",
        "cooling_Wh",
        "mission_feasible"
    ]].to_string(index=False))

    fig, ax = plt.subplots(figsize=(9, 5))

    for ambient in ambient_conditions:

        subset = table[
            table.ambient_C == ambient
        ]

        ax.plot(
            subset.fan_speed_percent,
            subset.esc_C,
            marker="o",
            linewidth=2,
            label=f"Ambient: {ambient:g} C"
        )

    ax.axhline(
        ESC.temp_limit,
        color="darkred",
        linestyle="--",
        label="ESC temperature limit"
    )

    ax.set(
        xlabel="Commanded fan speed (%)",
        ylabel="Peak ESC temperature (C)",
        title="I7: Cooling degradation sensitivity"
    )

    ax.legend()
    ax.grid(alpha=0.2)

    save_figure(
        fig,
        "I7_cooling_degradation.png"
    )

    print(
        "This symmetric model represents degraded "
        "cooling across all four propulsion branches, "
        "not an isolated single-fan failure."
    )


# ============================================================
# 8. EXECUTE INVESTIGATIONS
# ============================================================

if __name__ == "__main__":

    print("=" * 70)
    print("AME 310 - UAV THERMAL MANAGEMENT")
    print("SYSTEM-LEVEL ENGINEERING INVESTIGATIONS")
    print("=" * 70)

    investigate_cooling_strategies()

    investigate_ambient_temperature()

    investigate_propulsion_load()

    investigate_operating_envelope()

    investigate_cooling_degradation()

    print("\n" + "=" * 70)

    print(
        "INVESTIGATIONS I1-I4 AND I7 COMPLETE"
    )

    print("=" * 70)

    print("\nResults saved to:")

    print(OUT)

    print(
        "\nPredicted feasibility is conditional "
        "on model assumptions, correlation "
        "applicability, and input parameters."
    )

    print("=" * 70)
