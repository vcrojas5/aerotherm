
"""
AME 310 - Fall 2026
Victoria Rojas

File: motor_refinement.py

Purpose:
    Compare the original stationary-cylinder convection
    model against a UAV-specific rotating motor correlation.

    Source S19:
    Saemi, Whitson and Benedict (2024)
    Aerospace, 11(5), 401.
    DOI: 10.3390/aerospace11050401

    This script evaluates a proposed model refinement.
    It does not modify the original simulation engine.
"""

from pathlib import Path

import numpy as np
import pandas as pd
import matplotlib.pyplot as plt

from aerotherm_model.parameters import (
    SYSTEM,
    MOTOR,
    ESC,
    THROTTLE_DATA,
    REFERENCE_MOTOR_TEMP,
    REFERENCE_TEST_DURATION,
    FLIGHT_PROFILE
)

from aerotherm_model.model import (
    propulsion,
    motor_convection
)


# ============================================================
# 1. OUTPUT DIRECTORY
# ============================================================

OUT = (
    Path(__file__).resolve().parents[1]
    / "results"
    / "motor_refinement"
)

OUT.mkdir(exist_ok=True)


# ============================================================
# 2. ROTATING MOTOR CONVECTION MODEL
# ============================================================

def rotating_motor_convection(
    thrust,
    rpm,
    system=SYSTEM,
    motor=MOTOR
):
    """
    UAV-specific motor convection correlation.

    S19, Equation 24.

    Local axial airflow is approximated using ideal
    rotor-induced velocity.

    Returns the convection coefficient and correlation
    applicability information.
    """

    D = motor.diameter
    L = motor.height

    rho = system.air_density
    mu = system.air_mu
    k = system.air_k

    # Motor aspect ratio

    AR = D / L

    # Rotor-induced velocity

    vi = np.sqrt(
        thrust
        / (
            2.0
            * rho
            * system.propeller_disk_area
        )
    )

    # Approximate local axial velocity

    velocity = (
        motor.local_airflow_factor * vi
    )

    # Angular velocity [rad/s]

    omega = (
        2.0 * np.pi * rpm / 60.0
    )

    # Axial Reynolds number

    Re_axial = (
        rho * velocity * D / mu
    )

    # Rotational Reynolds number

    Re_rot = (
        rho * omega * D**2
        / (4.0 * mu)
    )

    # S19, Equation 24

    Nu = (
        0.01
        * AR**1.56
        * Re_rot**0.66
        * Re_axial**0.39
    )

    # Convective heat-transfer coefficient

    h = Nu * k / D

    # S19 uses lateral cylindrical surface area

    area = np.pi * D * L

    # Effective thermal conductance

    G = h * area

    # Check published experimental ranges

    within_range = bool(

        0.9 <= AR <= 1.5

        and 20000 <= Re_axial <= 40000

        and 10000 <= Re_rot <= 20000
    )

    return {

        "aspect_ratio": AR,

        "induced_velocity_m_s": vi,

        "axial_velocity_m_s": velocity,

        "Re_axial": Re_axial,

        "Re_rotational": Re_rot,

        "Nu": Nu,

        "h_W_m2K": h,

        "area_m2": area,

        "conductance_W_K": G,

        "within_published_range": within_range
    }


# ============================================================
# 3. ANALYTICAL TRANSIENT TEMPERATURE
# ============================================================

def temperature_response(
    time,
    heat_generation,
    conductance,
    thermal_capacitance,
    ambient,
    initial
):
    """
    Exact solution for constant heat generation
    and thermal conductance.
    """

    if conductance <= 0:

        return (
            initial
            + heat_generation
            * time
            / thermal_capacitance
        )

    T_ss = (
        ambient
        + heat_generation/conductance
    )

    return (

        T_ss

        + (initial - T_ss)

        * np.exp(

            -conductance
            * time
            / thermal_capacitance
        )
    )


# ============================================================
# 4. COMPARE CONVECTION MODELS
# ============================================================

def compare_operating_points():

    rows = []

    for throttle in THROTTLE_DATA:

        power, thrust, rpm = propulsion(
            throttle
        )

        # Keep the original 75% motor efficiency.

        q_motor = (

            power

            * ESC.efficiency

            * (1.0 - MOTOR.efficiency)
        )

        # Original cylinder model

        vi, v, re, h_old = motor_convection(
            thrust
        )

        G_old = (
            h_old * MOTOR.surface_area
        )

        # Proposed rotating motor model

        new = rotating_motor_convection(
            thrust,
            rpm
        )

        G_new = new["conductance_W_K"]

        T_old = temperature_response(

            REFERENCE_TEST_DURATION,

            q_motor,

            G_old,

            MOTOR.thermal_capacitance,

            SYSTEM.ambient_temp,

            SYSTEM.initial_temp
        )

        T_new = temperature_response(

            REFERENCE_TEST_DURATION,

            q_motor,

            G_new,

            MOTOR.thermal_capacitance,

            SYSTEM.ambient_temp,

            SYSTEM.initial_temp
        )

        rows.append({

            "throttle_percent": throttle*100,

            "rpm": rpm,

            "motor_heat_W": q_motor,

            "old_h_W_m2K": h_old,

            "new_h_W_m2K": new["h_W_m2K"],

            "old_conductance_W_K": G_old,

            "new_conductance_W_K": G_new,

            "old_temperature_C": T_old,

            "new_temperature_C": T_new,

            **new
        })

    return pd.DataFrame(rows)


# ============================================================
# 5. FULL-THROTTLE REFERENCE COMPARISON
# ============================================================

def compare_manufacturer():

    power, thrust, rpm = propulsion(1.0)

    q = (

        power

        * ESC.efficiency

        * (1.0 - MOTOR.efficiency)
    )

    vi, v, re, h_old = motor_convection(
        thrust
    )

    G_old = h_old * MOTOR.surface_area

    new = rotating_motor_convection(
        thrust,
        rpm
    )

    G_new = new["conductance_W_K"]

    t = np.linspace(

        0,

        REFERENCE_TEST_DURATION,

        601
    )

    T_old = temperature_response(

        t,

        q,

        G_old,

        MOTOR.thermal_capacitance,

        SYSTEM.ambient_temp,

        SYSTEM.initial_temp
    )

    T_new = temperature_response(

        t,

        q,

        G_new,

        MOTOR.thermal_capacitance,

        SYSTEM.ambient_temp,

        SYSTEM.initial_temp
    )

    print("\nFULL-THROTTLE COMPARISON")

    print(
        f"Original motor temperature: "
        f"{T_old[-1]:.2f} C"
    )

    print(
        f"Rotating motor temperature: "
        f"{T_new[-1]:.2f} C"
    )

    print(
        f"Manufacturer reference: "
        f"{REFERENCE_MOTOR_TEMP:.2f} C"
    )

    print(
        f"Original absolute discrepancy: "
        f"{abs(T_old[-1] - REFERENCE_MOTOR_TEMP):.2f} C"
    )

    print(
        f"New absolute discrepancy: "
        f"{abs(T_new[-1] - REFERENCE_MOTOR_TEMP):.2f} C"
    )

    print(
        f"Axial Reynolds number: "
        f"{new['Re_axial']:.1f}"
    )

    print(
        f"Rotational Reynolds number: "
        f"{new['Re_rotational']:.1f}"
    )

    print(
        f"Within published range: "
        f"{new['within_published_range']}"
    )

    pd.DataFrame({

        "time_s": t,

        "original_model_C": T_old,

        "rotating_model_C": T_new

    }).to_csv(

        OUT / "motor_reference_comparison.csv",

        index=False
    )

    fig, ax = plt.subplots(figsize=(9, 5))

    ax.plot(

        t/60,

        T_old,

        label="Original cylinder model",

        linewidth=2
    )

    ax.plot(

        t/60,

        T_new,

        label="Proposed rotating motor model",

        linewidth=2
    )

    ax.scatter(

        [REFERENCE_TEST_DURATION/60],

        [REFERENCE_MOTOR_TEMP],

        color="darkred",

        s=80,

        zorder=5,

        label="Manufacturer reported endpoint"
    )

    ax.set(

        xlabel="Operating time (min)",

        ylabel="Motor temperature (C)",

        title="Motor convection model comparison"
    )

    ax.grid(alpha=0.25)

    ax.legend()

    fig.tight_layout()

    fig.savefig(

        OUT / "motor_reference_comparison.png",

        dpi=300
    )

    plt.close(fig)


# ============================================================
# 6. REPRESENTATIVE FLIGHT COMPARISON
# ============================================================

def compare_mission():

    T_old = SYSTEM.initial_temp
    T_new = SYSTEM.initial_temp

    elapsed = 0.0

    rows = []

    for phase, duration, throttle in FLIGHT_PROFILE:

        power, thrust, rpm = propulsion(
            throttle
        )

        q = (

            power

            * ESC.efficiency

            * (1.0 - MOTOR.efficiency)
        )

        vi, v, re, h_old = motor_convection(
            thrust
        )

        G_old = h_old * MOTOR.surface_area

        new = rotating_motor_convection(
            thrust,
            rpm
        )

        G_new = new["conductance_W_K"]

        t = np.linspace(

            0,

            duration,

            int(np.ceil(duration)) + 1
        )

        old_response = temperature_response(

            t,

            q,

            G_old,

            MOTOR.thermal_capacitance,

            SYSTEM.ambient_temp,

            T_old
        )

        new_response = temperature_response(

            t,

            q,

            G_new,

            MOTOR.thermal_capacitance,

            SYSTEM.ambient_temp,

            T_new
        )

        for i in range(len(t)):

            if rows and i == 0:
                continue

            rows.append({

                "time_s": elapsed + t[i],

                "phase": phase,

                "original_motor_C":
                    old_response[i],

                "rotating_motor_C":
                    new_response[i],

                "within_published_range":
                    new["within_published_range"]
            })

        T_old = old_response[-1]
        T_new = new_response[-1]

        elapsed += duration

    df = pd.DataFrame(rows)

    print("\nREPRESENTATIVE FLIGHT COMPARISON")

    print(

        f"Original peak motor temperature: "

        f"{df.original_motor_C.max():.2f} C"
    )

    print(

        f"Proposed peak motor temperature: "

        f"{df.rotating_motor_C.max():.2f} C"
    )

    print(

        f"Motor design threshold: "

        f"{MOTOR.temp_limit:.2f} C"
    )

    df.to_csv(

        OUT / "motor_mission_comparison.csv",

        index=False
    )

    fig, ax = plt.subplots(figsize=(9, 5))

    ax.plot(

        df.time_s/60,

        df.original_motor_C,

        linewidth=2,

        label="Original model"
    )

    ax.plot(

        df.time_s/60,

        df.rotating_motor_C,

        linewidth=2,

        label="Proposed rotating motor model"
    )

    ax.axhline(

        MOTOR.temp_limit,

        color="darkred",

        linestyle="--",

        label="Motor design threshold"
    )

    ax.set(

        xlabel="Flight time (min)",

        ylabel="Motor temperature (C)",

        title="Motor model refinement during flight"
    )

    ax.grid(alpha=0.25)

    ax.legend()

    fig.tight_layout()

    fig.savefig(

        OUT / "motor_mission_comparison.png",

        dpi=300
    )

    plt.close(fig)


# ============================================================
# 7. EXECUTE MODEL COMPARISON
# ============================================================

if __name__ == "__main__":

    print("=" * 65)

    print("AME 310 - UAV THERMAL MANAGEMENT")

    print("MOTOR THERMAL MODEL REFINEMENT")

    print("=" * 65)

    table = compare_operating_points()

    table.to_csv(

        OUT / "motor_convection_comparison.csv",

        index=False
    )

    display_columns = [

        "throttle_percent",

        "Re_axial",

        "Re_rotational",

        "old_h_W_m2K",

        "new_h_W_m2K",

        "old_temperature_C",

        "new_temperature_C",

        "within_published_range"
    ]

    print(

        table[display_columns].to_string(

            index=False,

            float_format=lambda x: f"{x:.2f}"
        )
    )

    compare_manufacturer()

    compare_mission()

    print("\nIMPORTANT LIMITATIONS")

    print(
        "The new correlation is evaluated using "
        "estimated local axial airflow."
    )

    print(
        "Cases outside published Reynolds ranges "
        "are extrapolations."
    )

    print(
        "Agreement with a single manufacturer endpoint "
        "does not establish independent validation."
    )

    print("\nResults saved to:")

    print(OUT)

    print("\nMotor refinement comparison complete.")

    print("=" * 65)
