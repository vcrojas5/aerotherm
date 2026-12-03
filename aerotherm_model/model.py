
"""
AME 310 - Fall 2026
Victoria Rojas

Thermodynamic Modeling and Optimization of UAV
Thermal Management Systems Under Variable Flight Conditions

File: model.py

Purpose:
    Implement the electrical power balance, transient thermal
    model, steady-flow cooling model, battery energy depletion,
    and numerical solution of the governing equations.

    All powers are in W, energies in J, times in s,
    and temperatures in degrees Celsius.

    One thermal node represents each identical propulsion branch.

Revision History:
    Date          Description
    --------------------------------------------------------
    2026-11-25    Initial thermodynamic simulation engine
"""

from dataclasses import dataclass

import numpy as np
import pandas as pd

from scipy.integrate import solve_ivp

from aerotherm_model.parameters import (
    SYSTEM,
    BATTERY,
    MOTOR,
    ESC,
    FAN,
    HEATSINK,
    THROTTLE_DATA,
    POWER_DATA,
    THRUST_DATA,
    RPM_DATA,
    FLIGHT_PROFILE
)
from aerotherm_model.parameters import MotorParameters


# ============================================================
# 1. COOLING CONTROL STRATEGIES
# ============================================================

@dataclass(frozen=True)
class CoolingControl:

    # Available modes:
    # passive, constant, adaptive

    mode: str = "constant"

    # Fraction of rated fan speed, not PWM duty cycle

    speed: float = 1.0

    # Assumed adaptive controller settings

    start_temp: float = 45.0  # deg C
    full_temp: float = 70.0   # deg C


# ============================================================
# 2. PROPULSION PERFORMANCE
# ============================================================

def propulsion(throttle, system=SYSTEM):
    """
    Interpolate manufacturer motor performance data.

    Source S1: T-Motor MN4014 KV400
    22.2 V supply and 15 x 5 CF propeller.

    Extrapolation outside published data is not permitted.

    Returns:
        Electrical branch power [W]
        Thrust per motor [N]
        Motor rotational speed [rpm]
    """

    if not THROTTLE_DATA[0] <= throttle <= THROTTLE_DATA[-1]:

        raise ValueError(
            "Throttle outside published data range."
        )

    return (
        float(
            np.interp(
                throttle,
                THROTTLE_DATA,
                POWER_DATA
            )
        ),

        float(
            np.interp(
                throttle,
                THROTTLE_DATA,
                THRUST_DATA
            )
        ) * system.newtons_per_kgf,

        float(
            np.interp(
                throttle,
                THROTTLE_DATA,
                RPM_DATA
            )
        )
    )


# ============================================================
# 3. FAN SPEED CONTROLLER
# ============================================================

def fan_speed(T_esc, control):
    """
    Determine fan speed fraction based on cooling strategy.
    """

    if not 0 <= control.speed <= 1:

        raise ValueError(
            "Fan speed must be a fraction between 0 and 1."
        )

    # Strategy 1: Passive cooling

    if control.mode == "passive":

        return 0.0

    # Strategy 2: Constant-speed active cooling

    if control.mode == "constant":

        return control.speed

    # Strategy 3: Temperature-controlled adaptive cooling

    if control.mode == "adaptive":

        if control.full_temp <= control.start_temp:

            raise ValueError(
                "Invalid adaptive temperature range."
            )

        return float(
            np.clip(
                (T_esc - control.start_temp)
                / (control.full_temp - control.start_temp),
                0,
                1
            )
        ) * control.speed

    raise ValueError("Unknown cooling mode.")


# ============================================================
# 4. MOTOR FORCED CONVECTION MODEL
# ============================================================

def motor_convection(
    thrust,
    system=SYSTEM,
    motor=MOTOR
):
    """
    Estimate motor convection using:

    1. Ideal rotor momentum theory
    2. Churchill-Bernstein cylinder crossflow correlation

    Sources S15 and S16.

    The cylinder correlation is a surrogate for the
    actual complex airflow surrounding the rotating motor.
    """

    # Ideal rotor-induced velocity [m/s]

    vi = np.sqrt(
        thrust
        / (
            2
            * system.air_density
            * system.propeller_disk_area
        )
    )

    # Effective local airflow velocity [m/s]

    v = motor.local_airflow_factor * vi

    # Reynolds number

    re = (
        system.air_density
        * v
        * motor.diameter
        / system.air_mu
    )

    # Prandtl number

    pr = system.air_prandtl

    # Churchill-Bernstein Nusselt number correlation

    nu = (
        0.3
        + (
            0.62
            * np.sqrt(re)
            * pr**(1/3)
            / (
                1 + (0.4/pr)**(2/3)
            )**0.25
        )
        * (
            1 + (re/282000)**(5/8)
        )**(4/5)
    )

    # Convective heat-transfer coefficient [W/(m^2 K)]

    h = (
        max(
            motor.h_natural,
            nu * system.air_k / motor.diameter
        )
        if v > 0
        else motor.h_natural
    )

    return vi, v, re, h


# ============================================================
# 4B. REFINED ROTATING MOTOR CONVECTION MODEL
# ============================================================

def rotating_motor_convection(
    thrust,
    rpm,
    system=SYSTEM,
    motor=MOTOR
):
    """
    Refined convection model for rotating UAV outrunner motors.

    Source S19:
    Saemi, Whitson and Benedict (2024), Equation 24.

    Local axial airflow is approximated using ideal
    rotor-induced velocity.

    The experimental correlation is used provisionally,
    including explicitly identified extrapolation cases.
    """

    D = motor.diameter
    L = motor.height

    # Ideal rotor-induced velocity [m/s]

    vi = np.sqrt(
        thrust / (
            2.0
            * system.air_density
            * system.propeller_disk_area
        )
    )

    # Estimated local axial airflow [m/s]

    v = motor.local_airflow_factor * vi

    # Angular velocity [rad/s]

    omega = 2.0 * np.pi * rpm / 60.0

    # Motor aspect ratio

    AR = D / L

    # Axial Reynolds number

    Re_axial = (
        system.air_density
        * v
        * D
        / system.air_mu
    )

    # Rotational Reynolds number

    Re_rotational = (
        system.air_density
        * omega
        * D**2
        / (4.0 * system.air_mu)
    )

    # S19, Equation 24

    Nu = (
        0.01
        * AR**1.56
        * Re_rotational**0.66
        * Re_axial**0.39
    )

    # Convective heat-transfer coefficient

    h = Nu * system.air_k / D

    # Natural convection lower bound

    h = max(h, motor.h_natural)

    # Lateral cylindrical surface area, S19

    area = np.pi * D * L

    # Thermal conductance [W/K]

    G = h * area

    # Nominal published experimental domain

    within_range = bool(
        0.9 <= AR <= 1.5
        and 20000 <= Re_axial <= 40000
        and 10000 <= Re_rotational <= 20000
    )

    return dict(

        induced_velocity=vi,

        local_velocity=v,

        Re_axial=Re_axial,

        Re_rotational=Re_rotational,

        aspect_ratio=AR,

        h=h,

        area=area,

        conductance=G,

        within_range=within_range
    )

# ============================================================
# 5. HEAT SINK AND SSSF AIRFLOW MODEL
# ============================================================

def heatsink_cooling(
    T_h,
    T_air,
    speed,
    system=SYSTEM,
    fan=FAN,
    heatsink=HEATSINK
):
    """
    Calculate heat rejection from one heat sink.

    Modeling methods:

    - Rectangular laminar-channel approximation
    - Shah-London Nusselt number correlation
    - Straight-fin efficiency
    - Effectiveness-NTU heat-transfer model
    - Steady-flow air energy balance

    Source S17.

    Natural and forced convection conductances are not
    directly added because their cooling surfaces overlap.
    """

    # Installed cooling-air mass flow rate [kg/s]

    mdot = (
        system.air_density
        * fan.installed_max_flow
        * speed
    )

    # Natural convection conductance [W/K]

    g_nat = (
        heatsink.h_natural
        * heatsink.surface_area
    )

    # Passive cooling case

    if mdot <= 0:

        return (
            g_nat * (T_h - T_air),
            0.0,
            np.nan,
            0.0,
            0.0,
            1.0
        )

    # Average channel airflow velocity [m/s]

    velocity = (
        mdot
        / (
            system.air_density
            * heatsink.flow_area
        )
    )

    # Channel Reynolds number

    re = (
        system.air_density
        * velocity
        * heatsink.hydraulic_diameter
        / system.air_mu
    )

    # Restrict model to laminar correlation range

    if re >= 2300:

        raise ValueError(
            "Heat sink channel Reynolds number "
            "exceeds laminar model range."
        )

    # Rectangular channel aspect ratio

    a = (
        min(
            heatsink.fin_spacing,
            heatsink.fin_height
        )
        / max(
            heatsink.fin_spacing,
            heatsink.fin_height
        )
    )

    # Shah-London rectangular-channel correlation

    nu = 7.541 * (
        1
        - 2.610*a
        + 4.970*a**2
        - 5.119*a**3
        + 2.702*a**4
        - 0.548*a**5
    )

    # Forced convection coefficient [W/(m^2 K)]

    h = (
        nu
        * system.air_k
        / heatsink.hydraulic_diameter
    )

    # --------------------------------------------------------
    # Fin efficiency
    # --------------------------------------------------------

    # Straight thin fins with approximately adiabatic tips

    z = (
        np.sqrt(
            2*h
            / (
                heatsink.conductivity
                * heatsink.fin_thickness
            )
        )
        * heatsink.fin_height
    )

    eta_fin = np.tanh(z)/z if z > 0 else 1.0

    # Exposed base area inside fin passages [m^2]

    A_base = (
        (heatsink.n_fins - 1)
        * heatsink.fin_spacing
        * heatsink.length
    )

    # Interior fin surface area [m^2]

    A_fins = (
        2
        * (heatsink.n_fins - 1)
        * heatsink.fin_height
        * heatsink.length
    )

    # Effective thermal conductance [W/K]

    UA = h * (
        A_base
        + eta_fin * A_fins
    )

    # Air heat-capacity rate [W/K]

    C_air = mdot * system.air_cp

    # Heat exchanger effectiveness

    effectiveness = -np.expm1(-UA/C_air)

    # Effective forced convection conductance [W/K]

    g_forced = effectiveness * C_air

    # Forced convection heat transfer [W]

    q_forced = (
        g_forced
        * (T_h - T_air)
    )

    # Avoid double-counting overlapping convection paths

    q_total = (
        max(g_nat, g_forced)
        * (T_h - T_air)
    )

    # SSSF energy balance:
    # Q = mdot * cp * (T_out - T_in)

    T_out = T_air + q_forced/C_air

    return (
        q_total,
        mdot,
        T_out,
        re,
        h,
        eta_fin
    )


# ============================================================
# 6. ELECTRICAL AND THERMAL ENERGY TRANSFER RATES
# ============================================================

def rates(
    y,
    throttle,
    control,
    system=SYSTEM,
    battery=BATTERY,
    motor=MOTOR,
    esc=ESC,
    fan=FAN,
    heatsink=HEATSINK
):
    """
    Calculate instantaneous electrical power,
    heat generation, heat rejection, and airflow
    at a specified operating condition.
    """

    # Current thermal state

    Tb, Te, Tm, Th = y[:4]

    # Ambient temperature

    Ta = system.ambient_temp

    # Motor performance at current throttle

    p, thrust, rpm = propulsion(
        throttle,
        system
    )

    # Fan operating speed

    s = fan_speed(Te, control)

    # --------------------------------------------------------
    # Fan electrical power
    # --------------------------------------------------------

    # Cubic fan power approximation, S18

    p_fan = (
        system.n_fans
        * fan.rated_power
        * s**3
    )

    # Account for DC-DC converter efficiency

    p_cooling = (
        p_fan
        / fan.converter_efficiency
    )

    # --------------------------------------------------------
    # Propulsion power and battery current
    # --------------------------------------------------------

    p_prop = (
        system.n_motors
        * p
    )

    p_terminal = (
        p_prop
        + p_cooling
    )

    I = (
        p_terminal
        / battery.voltage
    )

    # --------------------------------------------------------
    # Battery resistive heat generation
    # --------------------------------------------------------

    # Q_battery = I^2 R

    qb = (
        I**2
        * battery.resistance
    )

    # --------------------------------------------------------
    # ESC electrical losses, per ESC
    # --------------------------------------------------------

    # Q_ESC = P_in * (1 - efficiency_ESC)

    qe = (
        p
        * (1 - esc.efficiency)
    )

    # --------------------------------------------------------
    # Motor electrical losses, per motor
    # --------------------------------------------------------

    # Motor electrical input:
    # P_motor = P_branch * efficiency_ESC

    qm = (
        p
        * esc.efficiency
        * (1 - motor.efficiency)
    )

    # Total mechanical shaft power

    shaft = (
        system.n_motors
        * p
        * esc.efficiency
        * motor.efficiency
    )

    # --------------------------------------------------------
    # Heat transfer from ESC to heat sink
    # --------------------------------------------------------

    # Q = (T_ESC - T_sink) / R_thermal

    qeh = (
        (Te - Th)
        / esc.contact_resistance
    )

    # --------------------------------------------------------
    # Battery heat rejection
    # --------------------------------------------------------

    # Newton's law of cooling

    qba = (
        battery.h_natural
        * battery.surface_area
        * (Tb - Ta)
    )

    # --------------------------------------------------------
    # Motor heat rejection
    # --------------------------------------------------------

    
    if motor.convection_model == "rotating":

        convection = rotating_motor_convection(
            thrust,
            rpm,
            system,
            motor
        )

        vi = convection["induced_velocity"]

        v = convection["local_velocity"]

        rem = convection["Re_axial"]

        re_rot = convection["Re_rotational"]

        hm = convection["h"]

        G_motor = convection["conductance"]

        motor_area = convection["area"]

        correlation_valid = convection["within_range"]

    elif motor.convection_model == "cylinder":

        vi, v, rem, hm = motor_convection(
            thrust,
            system,
            motor
        )

        re_rot = (
            system.air_density
            * (2.0 * np.pi * rpm / 60.0)
            * motor.diameter**2
            / (4.0 * system.air_mu)
        )

        motor_area = motor.surface_area

        G_motor = hm * motor_area

        correlation_valid = None

    else:

        raise ValueError("Unknown motor convection model.")

    # Motor heat rejection [W]

    qma = G_motor * (Tm - Ta)


    # --------------------------------------------------------
    # Heat sink heat rejection
    # --------------------------------------------------------

    qha, mdot, tout, reh, hh, ef = heatsink_cooling(
        Th,
        Ta,
        s,
        system,
        fan,
        heatsink
    )

    # --------------------------------------------------------
    # Total heat rejection to the environment
    # --------------------------------------------------------

    q_ambient = (
        qba
        + system.n_motors * qma
        + system.n_heatsinks * qha
    )

    # Fan and converter energy ultimately exits as
    # mechanical or thermal energy outside the solid
    # thermal nodes. It is accounted for separately
    # to avoid double-counting.

    return dict(

        throttle=throttle,

        branch_power_W=p,

        thrust_N=thrust,

        rpm=rpm,

        fan_speed=s,

        cooling_power_W=p_cooling,

        propulsion_power_W=p_prop,

        terminal_power_W=p_terminal,

        battery_current_A=I,

        battery_heat_W=qb,

        esc_heat_W=qe,

        motor_heat_W=qm,

        shaft_power_W=shaft,

        esc_to_sink_W=qeh,

        battery_rejection_W=qba,

        motor_rejection_W=qma,

        sink_rejection_W=qha,

        ambient_rejection_W=q_ambient,

        induced_velocity_m_s=vi,

        motor_air_velocity_m_s=v,

        motor_Re=rem,

        motor_h_W_m2K=hm,

        motor_Re_rotational=re_rot,

        motor_convection_area_m2=motor_area,

        motor_conductance_W_K=G_motor,

        motor_correlation_in_range=correlation_valid,

        motor_convection_model=motor.convection_model,

        sink_Re=reh,

        sink_h_W_m2K=hh,

        fin_efficiency=ef,

        air_mass_flow_in_kg_s=mdot,

        air_mass_flow_out_kg_s=mdot,

        air_outlet_C=tout,

        chemical_power_W=p_terminal + qb
    )


# ============================================================
# 7. TRANSIENT THERMODYNAMIC SIMULATION
# ============================================================

def simulate(
    profile=FLIGHT_PROFILE,
    control=None,
    system=SYSTEM,
    battery=BATTERY,
    motor=MOTOR,
    esc=ESC,
    fan=FAN,
    heatsink=HEATSINK,
    output_step=1.0,
    max_step=1.0,
    rtol=1e-7,
    atol=1e-8
):
    """
    Solve the integrated transient thermodynamic model.

    Temperature states:

        y[0] = Battery temperature [deg C]
        y[1] = ESC temperature [deg C]
        y[2] = Motor temperature [deg C]
        y[3] = Heat sink temperature [deg C]

    Energy states:

        y[4] = Cumulative battery energy depletion [J]
        y[5] = Cumulative mechanical shaft work [J]
        y[6] = Cumulative cooling energy consumption [J]
        y[7] = Cumulative rejected thermal energy [J]

    Flight phases are integrated separately to account
    for discontinuous changes in throttle.

    Negative remaining battery energy indicates an
    infeasible demand. Battery cutoff is not yet modeled.

    Returns:
        Pandas DataFrame containing simulation results.
    """

    # Default cooling strategy

    control = (
        CoolingControl()
        if control is None
        else control
    )

    # Verify numerical settings

    if output_step <= 0 or max_step <= 0 or not profile:

        raise ValueError(
            "Invalid simulation time settings or empty profile."
        )

    # Check symmetric aircraft configuration

    if not (
        system.n_motors
        == system.n_escs
        == system.n_fans
        == system.n_heatsinks
    ):

        raise ValueError(
            "Symmetric branch counts must match."
        )

    # Initial component temperature

    T0 = system.initial_temp

    # Initial state vector

    y0 = np.array(
        [T0]*4 + [0.0]*4
    )

    # Thermal capacitances [J/K]

    caps = np.array([

        battery.thermal_capacitance,

        esc.thermal_capacitance,

        motor.thermal_capacitance,

        heatsink.thermal_capacitance
    ])

    # Model parameter arguments

    args = (
        control,
        system,
        battery,
        motor,
        esc,
        fan,
        heatsink
    )

    rows = []

    t_start = 0.0

    # --------------------------------------------------------
    # Integrate individual flight phases
    # --------------------------------------------------------

    for phase, duration, throttle in profile:

        if duration <= 0:

            raise ValueError(
                "Flight phase duration must be positive."
            )

        # ----------------------------------------------------
        # Governing differential equations
        # ----------------------------------------------------

        def rhs(t, y):

            r = rates(
                y,
                throttle,
                *args
            )

            return np.r_[

                np.array([

                    # Battery energy balance
                    # m_b c_b dT_b/dt = Q_b - Q_b,ambient

                    r["battery_heat_W"]
                    - r["battery_rejection_W"],

                    # ESC energy balance
                    # m_e c_e dT_e/dt = Q_e - Q_e,sink

                    r["esc_heat_W"]
                    - r["esc_to_sink_W"],

                    # Motor energy balance
                    # m_m c_m dT_m/dt = Q_m - Q_m,ambient

                    r["motor_heat_W"]
                    - r["motor_rejection_W"],

                    # Heat sink energy balance
                    # m_h c_h dT_h/dt = Q_e,sink - Q_h,ambient

                    r["esc_to_sink_W"]
                    - r["sink_rejection_W"]

                ]) / caps,

                # Cumulative battery energy depletion

                r["chemical_power_W"],

                # Cumulative mechanical work

                r["shaft_power_W"],

                # Cumulative cooling energy

                r["cooling_power_W"],

                # Cumulative heat rejection

                r["ambient_rejection_W"]
            ]

        # Output time points for current phase

        times = np.linspace(

            t_start,

            t_start + duration,

            int(
                np.ceil(duration/output_step)
            ) + 1
        )

        # Numerical integration

        sol = solve_ivp(

            rhs,

            (times[0], times[-1]),

            y0,

            t_eval=times,

            rtol=rtol,

            atol=atol,

            max_step=max_step
        )

        # Check solver status

        if not sol.success:

            raise RuntimeError(sol.message)

        # Keep only one sample at phase boundaries.
        # Use the new phase's instantaneous rates.

        if rows:

            rows.pop()

        # ----------------------------------------------------
        # Store simulation results
        # ----------------------------------------------------

        for t, y in zip(sol.t, sol.y.T):

            r = rates(
                y,
                throttle,
                *args
            )

            # Total change in stored thermal energy [J]

            thermal = np.dot(

                caps * np.array([

                    1,

                    system.n_escs,

                    system.n_motors,

                    system.n_heatsinks

                ]),

                y[:4] - T0
            )

            # Integrated First Law residual
            #
            # Battery energy depleted =
            # shaft work + cooling energy +
            # rejected heat + stored thermal energy

            residual = (
                y[4]
                - sum(y[5:8])
                - thermal
            )

            # Battery state of charge

            soc = (
                battery.initial_soc
                - y[4]/battery.energy_j
            )

            rows.append(

                dict(

                    time_s=t,

                    phase=phase,

                    battery_C=y[0],

                    esc_C=y[1],

                    motor_C=y[2],

                    sink_C=y[3],

                    battery_energy_used_J=y[4],

                    shaft_energy_J=y[5],

                    cooling_energy_J=y[6],

                    rejected_heat_J=y[7],

                    stored_thermal_J=thermal,

                    energy_residual_J=residual,

                    soc=soc,

                    **r
                )
            )

        # Use the final state as the initial condition
        # for the next flight phase.

        y0 = sol.y[:, -1]

        t_start += duration

    return pd.DataFrame(rows)


# ============================================================
# 8. SIMULATION PERFORMANCE SUMMARY
# ============================================================

def summarize(
    df,
    battery=BATTERY,
    motor=MOTOR,
    esc=ESC
):
    """
    Calculate mission performance indicators,
    peak temperatures, energy consumption,
    and conservation residuals.
    """

    # Maximum recorded component temperatures

    peaks = {

        k: float(df[k].max())

        for k in [

            "battery_C",

            "esc_C",

            "motor_C",

            "sink_C"
        ]
    }

    # Final simulation state

    end = df.iloc[-1]

    return dict(

        **peaks,

        cooling_Wh=(
            end.cooling_energy_J / 3600
        ),

        battery_used_Wh=(
            end.battery_energy_used_J / 3600
        ),

        final_soc=end.soc,

        max_abs_energy_residual_J=(
            df.energy_residual_J.abs().max()
        ),

        # Check modeled thermal design constraints

        thermal_limits_met=bool(

            peaks["battery_C"] <= battery.temp_limit

            and peaks["motor_C"] <= motor.temp_limit

            and peaks["esc_C"] <= esc.temp_limit
        ),

        # Check minimum battery reserve

        battery_reserve_met=bool(

            df.soc.min() >= battery.minimum_soc
        )
    )


# ============================================================
# 9. BASELINE SIMULATION AND RESULTS
# ============================================================

if __name__ == "__main__":

    import matplotlib.pyplot as plt

    from pathlib import Path

    # Run baseline mission with constant full-speed cooling

    df = simulate()

    print("BASELINE: CONSTANT FULL-SPEED COOLING")

    # Display simulation performance summary

    for key, value in summarize(df).items():

        print(f"{key}: {value}")

    # Create baseline results folder

    out = (
        Path(__file__).resolve().parents[1]
        / "results"
        / "baseline"
    )

    out.mkdir(parents=True, exist_ok=True)

    # Export simulation data

    df.to_csv(

        out / "baseline.csv",

        index=False
    )

    # --------------------------------------------------------
    # Generate baseline temperature plot
    # --------------------------------------------------------

    fig, ax = plt.subplots(
        figsize=(9, 5)
    )

    for col, label in [

        ("battery_C", "Battery"),

        ("esc_C", "ESC"),

        ("motor_C", "Motor"),

        ("sink_C", "Heat sink")

    ]:

        ax.plot(

            df.time_s/60,

            df[col],

            label=label
        )

    # Component temperature design thresholds

    for limit, label in [

        (BATTERY.temp_limit, "Battery limit"),

        (MOTOR.temp_limit, "Motor limit"),

        (ESC.temp_limit, "ESC limit")

    ]:

        ax.axhline(

            limit,

            linestyle="--",

            linewidth=0.8,

            label=label
        )

    # Plot formatting

    ax.set(

        xlabel="Flight time (min)",

        ylabel="Temperature (°C)",

        title="Preliminary baseline thermal response"
    )

    ax.grid(alpha=0.25)

    ax.legend(ncol=2)

    fig.tight_layout()

    # Save temperature figure

    fig.savefig(

        out / "baseline_temperature.png",

        dpi=200
    )

    print(f"Results saved to {out}")

    # Display plot

    plt.show()
