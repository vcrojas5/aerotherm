
"""
AME 310 - Fall 2026
Victoria Rojas

Thermodynamic Modeling and Optimization of UAV
Thermal Management Systems Under Variable Flight Conditions

File: optimization.py
Version: 1.0

I5: Heat sink geometry optimization
I6: Cooling controller optimization
I8: Second Law analysis

Optimization is conditional on the modeled thermal
network, prescribed propulsion loads, and airflow
assumptions.
"""

from dataclasses import replace
from pathlib import Path

import numpy as np
import pandas as pd
import matplotlib.pyplot as plt

from scipy.integrate import trapezoid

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
# 1. SETTINGS
# ============================================================

OUT = (
    Path(__file__).resolve().parents[1]
    / "results"
    / "optimization"
)

OUT.mkdir(exist_ok=True)

DESIGN_MARGIN = 5.0

DESIGN_AMBIENTS = [25.0, 35.0, 40.0]

FULL_COOLING = CoolingControl(
    mode="constant",
    speed=1.0
)

BASELINE_ADAPTIVE = CoolingControl(
    mode="adaptive",
    speed=1.0,
    start_temp=45.0,
    full_temp=70.0
)

plt.rcParams.update({
    "font.size": 11,
    "axes.spines.top": False,
    "axes.spines.right": False,
    "figure.dpi": 120
})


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


def evaluate_design(
    ambient,
    control,
    heatsink=HEATSINK,
    motor=MOTOR,
    esc=ESC,
    battery=BATTERY,
    fan=FAN
):

    system = replace(
        SYSTEM,
        ambient_temp=float(ambient),
        initial_temp=float(ambient)
    )

    df = simulate(
        control=control,
        system=system,
        heatsink=heatsink,
        motor=motor,
        esc=esc,
        battery=battery,
        fan=fan,
        output_step=1.0,
        max_step=2.0
    )

    summary = summarize(
        df,
        battery=battery,
        motor=motor,
        esc=esc
    )

    margins = {

        "battery_margin_C":
            battery.temp_limit
            - summary["battery_C"],

        "motor_margin_C":
            motor.temp_limit
            - summary["motor_C"],

        "esc_margin_C":
            esc.temp_limit
            - summary["esc_C"]
    }

    summary.update(margins)

    summary["minimum_margin_C"] = min(
        margins.values()
    )

    summary["nominal_feasible"] = bool(
        summary["thermal_limits_met"]
        and summary["battery_reserve_met"]
    )

    summary["design_margin_met"] = bool(
        summary["nominal_feasible"]
        and summary["minimum_margin_C"]
        >= DESIGN_MARGIN
    )

    summary["esc_design_margin_met"] = bool(
        summary["nominal_feasible"]
        and summary["esc_margin_C"]
        >= DESIGN_MARGIN
    )

    summary["maximum_sink_Re"] = float(
        df.sink_Re.max()
    )

    return df, summary


def pareto_mask(values):

    """
    All objectives are minimized.

    A design is dominated if another design is
    at least as good in every objective and
    strictly better in at least one objective.
    """

    values = np.asarray(values, dtype=float)

    efficient = np.ones(
        len(values),
        dtype=bool
    )

    for i, candidate in enumerate(values):

        dominated = np.any(

            np.all(
                values <= candidate,
                axis=1
            )

            &

            np.any(
                values < candidate,
                axis=1
            )
        )

        efficient[i] = not dominated

    return efficient


# ============================================================
# 3. I5 - HEAT SINK GEOMETRY OPTIMIZATION
# ============================================================

def optimize_geometry():

    print("\nI5 - HEAT SINK GEOMETRY OPTIMIZATION")

    fin_counts = [4, 6, 8, 10, 12]

    fin_heights_mm = [5, 10, 15, 20, 25]

    speed_options = [0.25, 0.50, 1.00]

    rows = []

    for count in fin_counts:

        for height_mm in fin_heights_mm:

            sink = replace(

                HEATSINK,

                n_fins=count,

                fin_height=height_mm / 1000
            )

            for speed in speed_options:

                control = CoolingControl(

                    mode="constant",

                    speed=speed
                )

                record = {

                    "n_fins": count,

                    "fin_height_mm": height_mm,

                    "fan_speed": speed,

                    "single_sink_mass_g":
                        1000 * sink.mass,

                    "total_sink_mass_g":
                        1000
                        * SYSTEM.n_heatsinks
                        * sink.mass,

                    "fin_spacing_mm":
                        1000 * sink.fin_spacing,

                    "surface_area_m2":
                        sink.surface_area,

                    "flow_area_m2":
                        sink.flow_area,

                    "hydraulic_diameter_mm":
                        1000 * sink.hydraulic_diameter
                }

                try:

                    df, result = evaluate_design(

                        ambient=35.0,

                        control=control,

                        heatsink=sink
                    )

                except ValueError as error:

                    rows.append({

                        **record,

                        "status": "Outside model domain",

                        "reason": str(error)
                    })

                    continue

                rows.append({

                    **record,

                    **result,

                    "status": "Simulated"
                })

    table = pd.DataFrame(rows)

    table["pareto_optimal"] = False

    valid = table[

        (table.status == "Simulated")

        &

        (table.design_margin_met == True)

    ].copy()

    objectives = [

        "total_sink_mass_g",

        "cooling_Wh",

        "esc_C"
    ]

    if not valid.empty:

        mask = pareto_mask(

            valid[objectives].to_numpy()
        )

        table.loc[

            valid.index[mask],

            "pareto_optimal"

        ] = True

    table.to_csv(

        OUT / "I5_geometry_all_designs.csv",

        index=False
    )

    pareto = table[table.pareto_optimal]

    pareto.to_csv(

        OUT / "I5_geometry_pareto_front.csv",

        index=False
    )

    baseline_mass = (

        1000

        * SYSTEM.n_heatsinks

        * HEATSINK.mass
    )

    print(f"Geometry cases: {len(table)}")

    print(

        f"Successfully simulated: "

        f"{table.status.eq('Simulated').sum()}"
    )

    print(

        f"Cases satisfying 5 C margin: "

        f"{len(valid)}"
    )

    print(

        f"Pareto-optimal candidates: "

        f"{len(pareto)}"
    )

    print(

        f"Baseline total heat sink mass: "

        f"{baseline_mass:.2f} g"
    )

    columns = [

        "n_fins",

        "fin_height_mm",

        "fan_speed",

        "total_sink_mass_g",

        "esc_C",

        "cooling_Wh",

        "minimum_margin_C"
    ]

    if not pareto.empty:

        print("\nPARETO CANDIDATES")

        print(

            pareto[columns]

            .sort_values("total_sink_mass_g")

            .to_string(index=False)
        )

    fig, ax = plt.subplots(
        figsize=(10, 6)
    )

    simulated = table[

        table.status == "Simulated"
    ]

    scatter = ax.scatter(

        simulated.total_sink_mass_g,

        simulated.esc_C,

        c=100 * simulated.fan_speed,

        cmap="viridis",

        s=55,

        alpha=0.7
    )

    if not pareto.empty:

        ax.scatter(

            pareto.total_sink_mass_g,

            pareto.esc_C,

            facecolors="none",

            edgecolors="black",

            linewidths=1.5,

            s=130,

            label="Pareto-optimal candidates"
        )

    ax.axhline(

        ESC.temp_limit - DESIGN_MARGIN,

        color="darkorange",

        linestyle="--",

        label="5 C ESC design margin"
    )

    ax.axhline(

        ESC.temp_limit,

        color="darkred",

        linestyle=":",

        label="ESC temperature limit"
    )

    ax.axvline(

        baseline_mass,

        color="gray",

        linestyle="--",

        label="Baseline heat sink mass"
    )

    ax.set(

        xlabel="Total heat sink mass (g)",

        ylabel="Peak ESC temperature (C)",

        title="I5: Heat sink mass and thermal trade-off"
    )

    colorbar = fig.colorbar(
        scatter,
        ax=ax
    )

    colorbar.set_label(
        "Commanded fan speed (%)"
    )

    ax.legend(fontsize=9)

    ax.grid(alpha=0.2)

    save_figure(

        fig,

        "I5_geometry_pareto_front.png"
    )

    print(

        "Geometry screening assumes prescribed "

        "installed airflow at each fan command."
    )

    print(

        "Pressure-drop and propulsion-mass feedback "

        "are not included."
    )

    return table


# ============================================================
# 4. I6 - COOLING CONTROLLER OPTIMIZATION
# ============================================================

def optimize_controller():

    print("\nI6 - COOLING CONTROLLER OPTIMIZATION")

    candidates = []

    for speed in [

        0.0,

        0.10,

        0.25,

        0.50,

        0.75,

        1.00
    ]:

        candidates.append(

            CoolingControl(

                mode="constant",

                speed=speed
            )
        )

    for start in [35.0, 45.0, 55.0, 65.0]:

        for full in [60.0, 70.0, 80.0]:

            if full <= start:

                continue

            for speed in [0.50, 0.75, 1.00]:

                candidates.append(

                    CoolingControl(

                        mode="adaptive",

                        speed=speed,

                        start_temp=start,

                        full_temp=full
                    )
                )

    rows = []

    for design_id, control in enumerate(candidates):

        for ambient in DESIGN_AMBIENTS:

            try:

                df, result = evaluate_design(

                    ambient=ambient,

                    control=control
                )

            except ValueError as error:

                rows.append({

                    "design_id": design_id,

                    "ambient_C": ambient,

                    "status": "Outside model domain",

                    "reason": str(error)
                })

                continue

            rows.append({

                "design_id": design_id,

                "mode": control.mode,

                "speed": control.speed,

                "start_temp_C":
                    control.start_temp,

                "full_temp_C":
                    control.full_temp,

                "ambient_C": ambient,

                "status": "Simulated",

                **result
            })

    table = pd.DataFrame(rows)

    table.to_csv(

        OUT / "I6_controller_all_cases.csv",

        index=False
    )

    valid = table[

        table.status == "Simulated"
    ]

    aggregated = []

    for design_id, group in valid.groupby(
        "design_id"
    ):

        if len(group) != len(DESIGN_AMBIENTS):

            continue

        first = group.iloc[0]

        aggregated.append({

            "design_id": design_id,

            "mode": first["mode"],

            "speed": first["speed"],

            "start_temp_C": first["start_temp_C"],

            "full_temp_C": first["full_temp_C"],

            "mean_cooling_Wh":
                group.cooling_Wh.mean(),

            "maximum_cooling_Wh":
                group.cooling_Wh.max(),

            "worst_esc_C":
                group.esc_C.max(),

            "worst_motor_C":
                group.motor_C.max(),

            "minimum_soc":
                group.final_soc.min(),

            "minimum_esc_margin_C":
                group.esc_margin_C.min(),

            "minimum_system_margin_C":
                group.minimum_margin_C.min(),

            "all_nominal_feasible":

                bool(
                    group.nominal_feasible.all()
                ),

            "all_system_margins_met":

                bool(
                    group.design_margin_met.all()
                ),

            "all_esc_margins_met":

                bool(
                    group.esc_design_margin_met.all()
                )
        })

    designs = pd.DataFrame(aggregated)

    designs.to_csv(

        OUT / "I6_controller_design_summary.csv",

        index=False
    )

    feasible = designs[

        designs.all_nominal_feasible

        &

        designs.all_esc_margins_met
    ].copy()

    # The ESC controller does not directly cool
    # the motors. Therefore, the 5 C controller
    # design target applies specifically to ESC
    # temperature, while every component must
    # still meet its nominal limit.

    feasible = feasible.sort_values([

        "mean_cooling_Wh",

        "worst_esc_C"
    ])

    feasible.to_csv(

        OUT / "I6_controller_feasible_ranked.csv",

        index=False
    )

    print(

        f"Controller configurations: "

        f"{len(candidates)}"
    )

    print(f"Simulation cases: {len(table)}")

    print(

        f"Candidates meeting all nominal limits "

        f"and the ESC design margin: "

        f"{len(feasible)}"
    )

    print(

        f"Candidates meeting 5 C margin "

        f"on every component: "

        f"{designs.all_system_margins_met.sum()}"
    )

    if feasible.empty:

        print(

            "No controller satisfies "

            "the selected design criteria."
        )

        return None

    best = feasible.iloc[0]

    print("\nBEST SCREENED CONTROLLER")

    print(best.to_string())

    best.to_frame().T.to_csv(

        OUT / "I6_selected_controller.csv",

        index=False
    )

    fig, ax = plt.subplots(
        figsize=(10, 6)
    )

    for mode, group in designs.groupby("mode"):

        ax.scatter(

            group.mean_cooling_Wh,

            group.worst_esc_C,

            s=50,

            alpha=0.65,

            label=mode.capitalize()
        )

    ax.scatter(

        best.mean_cooling_Wh,

        best.worst_esc_C,

        marker="*",

        s=250,

        color="darkred",

        label="Selected controller"
    )

    ax.axhline(

        ESC.temp_limit - DESIGN_MARGIN,

        color="black",

        linestyle="--",

        label="5 C ESC design margin"
    )

    ax.set(

        xlabel="Mean cooling energy (Wh)",

        ylabel="Worst-case peak ESC temperature (C)",

        title="I6: Controller design trade-off"
    )

    ax.legend()

    ax.grid(alpha=0.2)

    save_figure(

        fig,

        "I6_controller_tradeoff.png"
    )

    optimized = CoolingControl(

        mode=str(best["mode"]),

        speed=float(best["speed"]),

        start_temp=float(best["start_temp_C"]),

        full_temp=float(best["full_temp_C"])
    )

    comparisons = []

    for ambient in DESIGN_AMBIENTS:

        for name, control in [

            ("Continuous", FULL_COOLING),

            ("Original adaptive", BASELINE_ADAPTIVE),

            ("Optimized", optimized)
        ]:

            df, result = evaluate_design(

                ambient=ambient,

                control=control
            )

            comparisons.append({

                "ambient_C": ambient,

                "controller": name,

                **result
            })

    comparison = pd.DataFrame(comparisons)

    comparison.to_csv(

        OUT / "I6_controller_comparison.csv",

        index=False
    )

    print("\nCONTROLLER COMPARISON")

    print(comparison[[

        "ambient_C",

        "controller",

        "esc_C",

        "motor_C",

        "cooling_Wh",

        "minimum_margin_C"

    ]].to_string(index=False))

    fig, axes = plt.subplots(
        1, 2,
        figsize=(12, 5)
    )

    for name, group in comparison.groupby(
        "controller"
    ):

        axes[0].plot(

            group.ambient_C,

            group.esc_C,

            marker="o",

            linewidth=2,

            label=name
        )

        axes[1].plot(

            group.ambient_C,

            group.cooling_Wh,

            marker="o",

            linewidth=2,

            label=name
        )

    axes[0].axhline(

        ESC.temp_limit - DESIGN_MARGIN,

        color="black",

        linestyle="--"
    )

    axes[0].set(

        xlabel="Ambient temperature (C)",

        ylabel="Peak ESC temperature (C)",

        title="Thermal performance"
    )

    axes[1].set(

        xlabel="Ambient temperature (C)",

        ylabel="Cooling energy (Wh)",

        title="Cooling energy consumption"
    )

    for ax in axes:

        ax.legend(fontsize=8)

        ax.grid(alpha=0.2)

    fig.suptitle(

        "I6: Optimized controller comparison"
    )

    save_figure(

        fig,

        "I6_optimized_controller_comparison.png"
    )

    return optimized


# ============================================================
# 5. I8 - SECOND LAW ANALYSIS
# ============================================================

def entropy_analysis(optimized=None):

    print("\nI8 - SECOND LAW ANALYSIS")

    strategies = {

        "Passive": CoolingControl(

            mode="passive",

            speed=0.0
        ),

        "Continuous": FULL_COOLING,

        "Adaptive": BASELINE_ADAPTIVE
    }

    if optimized is not None:

        strategies["Optimized"] = optimized

    rows = []

    for name, control in strategies.items():

        df = simulate(

            control=control,

            output_step=1.0,

            max_step=1.0
        )

        t = df.time_s.to_numpy()

        # Absolute temperatures in Kelvin.

        Ta = SYSTEM.ambient_temp + 273.15

        Tb = df.battery_C.to_numpy() + 273.15

        Te = df.esc_C.to_numpy() + 273.15

        Tm = df.motor_C.to_numpy() + 273.15

        Th = df.sink_C.to_numpy() + 273.15

        # Thermal dissipation associated with
        # electrical and mechanical losses.
        #
        # Electrical work carries no entropy.
        # The lumped irreversible conversion to
        # heat is approximated by Q_loss / T.

        s_battery_dissipation = (

            df.battery_heat_W.to_numpy()

            / Tb
        )

        s_esc_dissipation = (

            SYSTEM.n_escs

            * df.esc_heat_W.to_numpy()

            / Te
        )

        s_motor_dissipation = (

            SYSTEM.n_motors

            * df.motor_heat_W.to_numpy()

            / Tm
        )

        # Heat transfer across finite
        # temperature differences.

        s_battery_ambient = (

            df.battery_rejection_W.to_numpy()

            * (1.0/Ta - 1.0/Tb)
        )

        s_motor_ambient = (

            SYSTEM.n_motors

            * df.motor_rejection_W.to_numpy()

            * (1.0/Ta - 1.0/Tm)
        )

        s_esc_sink = (

            SYSTEM.n_escs

            * df.esc_to_sink_W.to_numpy()

            * (1.0/Th - 1.0/Te)
        )

        # Heat sink to cooling air and eventual
        # equilibration with the ambient.
        #
        # This treats the sink-to-environment
        # process as a combined thermal pathway.

        s_sink_ambient = (

            SYSTEM.n_heatsinks

            * df.sink_rejection_W.to_numpy()

            * (1.0/Ta - 1.0/Th)
        )

        mechanisms = {

            "Battery dissipation":
                s_battery_dissipation,

            "ESC dissipation":
                s_esc_dissipation,

            "Motor dissipation":
                s_motor_dissipation,

            "Battery heat rejection":
                s_battery_ambient,

            "Motor heat rejection":
                s_motor_ambient,

            "ESC thermal interface":
                s_esc_sink,

            "Heat sink to environment":
                s_sink_ambient
        }

        total = np.zeros_like(t)

        for mechanism, rate in mechanisms.items():

            total += rate

            entropy = float(

                trapezoid(rate, t)
            )

            rows.append({

                "strategy": name,

                "mechanism": mechanism,

                "entropy_generated_J_K": entropy,

                "exergy_destroyed_J":
                    Ta * entropy,

                "minimum_rate_W_K":
                    float(rate.min())
            })

        tolerance = 1e-9

        minimum_rate = float(total.min())

        print(f"\n{name}")

        print(

            f"Modeled entropy generation: "

            f"{trapezoid(total, t):.4f} J/K"
        )

        print(

            f"Modeled exergy destruction: "

            f"{Ta * trapezoid(total, t):.4f} J"
        )

        print(

            f"Nonnegative total entropy check: "

            f"{minimum_rate >= -tolerance}"
        )

        negative_mechanisms = [

            mechanism

            for mechanism, rate in mechanisms.items()

            if np.min(rate) < -tolerance
        ]

        print(

            "Negative mechanism checks: "

            f"{negative_mechanisms}"
        )

        output = pd.DataFrame({

            "time_s": t,

            "total_entropy_generation_W_K":
                total
        })

        for mechanism, rate in mechanisms.items():

            output[mechanism + "_W_K"] = rate

        output.to_csv(

            OUT / f"I8_{name.lower()}_entropy.csv",

            index=False
        )

    table = pd.DataFrame(rows)

    table.to_csv(

        OUT / "I8_entropy_generation_summary.csv",

        index=False
    )

    totals = table.groupby("strategy")[[

        "entropy_generated_J_K",

        "exergy_destroyed_J"

    ]].sum()

    totals.to_csv(

        OUT / "I8_entropy_totals.csv"
    )

    print("\nSECOND LAW SUMMARY")

    print(totals.to_string())

    pivot = table.pivot(

        index="strategy",

        columns="mechanism",

        values="entropy_generated_J_K"
    )

    fig, ax = plt.subplots(

        figsize=(11, 6)
    )

    pivot.plot(

        kind="bar",

        stacked=True,

        ax=ax,

        colormap="tab20c"
    )

    ax.set(

        xlabel="Cooling strategy",

        ylabel="Modeled entropy generation (J/K)",

        title="I8: Irreversibility by mechanism"
    )

    ax.tick_params(axis="x", rotation=0)

    ax.legend(

        loc="upper center",

        bbox_to_anchor=(0.5, -0.15),

        ncol=2,

        fontsize=9
    )

    ax.grid(axis="y", alpha=0.2)

    save_figure(

        fig,

        "I8_entropy_generation_breakdown.png"
    )

    print(

        "Second Law results describe selected "

        "modeled irreversible mechanisms."
    )

    print(

        "This is not a complete aircraft exergy "

        "balance. Battery electrochemistry, fan "

        "dissipation, propeller aerodynamics, and "

        "other irreversibilities are omitted."
    )


# ============================================================
# 6. EXECUTE OPTIMIZATION AND SECOND LAW ANALYSIS
# ============================================================

if __name__ == "__main__":

    print("=" * 70)

    print("AME 310 - UAV THERMAL MANAGEMENT")

    print("DESIGN OPTIMIZATION AND SECOND LAW")

    print("=" * 70)

    geometry = optimize_geometry()

    optimized = optimize_controller()

    entropy_analysis(optimized)

    print("\n" + "=" * 70)

    print("INVESTIGATIONS I5, I6 AND I8 COMPLETE")

    print("=" * 70)

    print("\nResults saved to:")

    print(OUT)

    print(

        "\nOptimality is conditional on the "

        "discrete candidate set, prescribed loads, "

        "and modeling assumptions."
    )

    print("=" * 70)
