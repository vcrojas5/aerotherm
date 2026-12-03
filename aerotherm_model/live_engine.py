
"""
AME 310 - Fall 2026
Victoria Rojas

AEROTHERM
Experimental UAV Thermodynamics Laboratory

State-preserving live mission engine.
"""

from dataclasses import replace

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
    FLIGHT_PROFILE
)

from aerotherm_model.model import (
    CoolingControl,
    rates,
    simulate
)


# ============================================================
# 1. STATE DEFINITIONS
# ============================================================

STATE_COLUMNS = [
    "battery_C",
    "esc_C",
    "motor_C",
    "sink_C",
    "battery_energy_used_J",
    "shaft_energy_J",
    "cooling_energy_J",
    "rejected_heat_J"
]


# ============================================================
# 2. FLIGHT TEST SIMULATOR
# ============================================================

class FlightTest:

    def __init__(
        self,
        ambient=25.0,
        duration_min=10.0,
        throttle_offset=0.0,
        strategy="Optimized",
        n_fins=8,
        fin_height_mm=15.0,
        motor_efficiency=0.75,
        esc_efficiency=0.97,
        battery_resistance=0.012,
        motor_airflow=1.0,
        fan_airflow=0.7,
        pad_thickness_mm=0.6
    ):

        self.ambient = float(ambient)

        self.duration = int(
            round(duration_min * 60)
        )

        if self.duration <= 0:
            raise ValueError(
                "Mission duration must be positive."
            )

        self.system = replace(
            SYSTEM,
            ambient_temp=self.ambient,
            initial_temp=self.ambient
        )

        self.battery = replace(
            BATTERY,
            resistance=battery_resistance
        )

        self.motor = replace(
            MOTOR,
            efficiency=motor_efficiency,
            local_airflow_factor=motor_airflow
        )

        self.esc = replace(
            ESC,
            efficiency=esc_efficiency,
            interface_thickness=pad_thickness_mm / 1000
        )

        self.fan = replace(
            FAN,
            airflow_factor=fan_airflow
        )

        self.sink = replace(
            HEATSINK,
            n_fins=int(n_fins),
            fin_height=fin_height_mm / 1000
        )

        self.controllers = {

            "Passive": CoolingControl(
                mode="passive",
                speed=0.0
            ),

            "Continuous": CoolingControl(
                mode="constant",
                speed=1.0
            ),

            "Adaptive": CoolingControl(
                mode="adaptive",
                speed=1.0,
                start_temp=45.0,
                full_temp=70.0
            ),

            "Optimized": CoolingControl(
                mode="adaptive",
                speed=0.5,
                start_temp=55.0,
                full_temp=80.0
            )
        }

        self.initial_control = (
            self.controllers[strategy]
        )

        self.phases = []

        total_original = sum(
            p[1] for p in FLIGHT_PROFILE
        )

        elapsed = 0.0

        for name, duration, throttle in FLIGHT_PROFILE:

            new_duration = (
                duration
                * self.duration
                / total_original
            )

            self.phases.append({

                "name": name,

                "start": elapsed,

                "end": elapsed + new_duration,

                "throttle": float(
                    np.clip(
                        throttle + throttle_offset,
                        0.50,
                        1.00
                    )
                )
            })

            elapsed += new_duration

        self.phases[-1]["end"] = float(
            self.duration
        )

        self.events = []

        self.initial_state = np.array(
            [self.ambient] * 4 + [0.0] * 4,
            dtype=float
        )

        self.data = self.integrate_remaining(
            0.0,
            self.initial_state
        )

        self.original_data = self.data.copy()


    # --------------------------------------------------------
    # Determine active mission phase
    # --------------------------------------------------------

    def phase_at(self, t):

        for phase in self.phases:

            if phase["start"] <= t < phase["end"]:

                return phase

        return self.phases[-1]


    # --------------------------------------------------------
    # Determine active operator command
    # --------------------------------------------------------

    def control_at(self, t):

        control = self.initial_control

        for event in self.events:

            if event["time_s"] <= t:

                control = event["control"]

            else:

                break

        return control


    # --------------------------------------------------------
    # Interface to the existing thermodynamic model
    # --------------------------------------------------------

    def calculate_rates(
        self,
        state,
        throttle,
        control
    ):

        return rates(
            state,
            throttle,
            control,
            system=self.system,
            battery=self.battery,
            motor=self.motor,
            esc=self.esc,
            fan=self.fan,
            heatsink=self.sink
        )


    # --------------------------------------------------------
    # Governing transient equations
    # --------------------------------------------------------

    def derivative(
        self,
        state,
        throttle,
        control
    ):

        r = self.calculate_rates(
            state,
            throttle,
            control
        )

        return np.array([

            (
                r["battery_heat_W"]
                - r["battery_rejection_W"]
            ) / self.battery.thermal_capacitance,

            (
                r["esc_heat_W"]
                - r["esc_to_sink_W"]
            ) / self.esc.thermal_capacitance,

            (
                r["motor_heat_W"]
                - r["motor_rejection_W"]
            ) / self.motor.thermal_capacitance,

            (
                r["esc_to_sink_W"]
                - r["sink_rejection_W"]
            ) / self.sink.thermal_capacitance,

            r["chemical_power_W"],

            r["shaft_power_W"],

            r["cooling_power_W"],

            r["ambient_rejection_W"]

        ])


    # --------------------------------------------------------
    # Record physical state and engineering telemetry
    # --------------------------------------------------------

    def make_record(
        self,
        t,
        state
    ):

        phase = self.phase_at(t)

        control = self.control_at(t)

        r = self.calculate_rates(
            state,
            phase["throttle"],
            control
        )

        stored = (

            self.battery.thermal_capacitance
            * (state[0] - self.ambient)

            + self.system.n_escs
            * self.esc.thermal_capacitance
            * (state[1] - self.ambient)

            + self.system.n_motors
            * self.motor.thermal_capacitance
            * (state[2] - self.ambient)

            + self.system.n_heatsinks
            * self.sink.thermal_capacitance
            * (state[3] - self.ambient)
        )

        residual = (
            state[4]
            - state[5]
            - state[6]
            - state[7]
            - stored
        )

        soc = (
            self.battery.initial_soc
            - state[4] / self.battery.energy_j
        )

        margins = [

            self.battery.temp_limit - state[0],

            self.esc.temp_limit - state[1],

            self.motor.temp_limit - state[2]
        ]

        return {

            **r,

            **dict(zip(STATE_COLUMNS, state)),

            "time_s": float(t),

            "phase": phase["name"],

            "throttle": phase["throttle"],

            "soc": soc,

            "soc_percent": 100 * soc,

            "stored_thermal_J": stored,

            "energy_residual_J": residual,

            "cooling_energy_Wh":
                state[6] / 3600,

            "battery_energy_used_Wh":
                state[4] / 3600,

            "battery_margin_C": margins[0],

            "esc_margin_C": margins[1],

            "motor_margin_C": margins[2],

            "minimum_margin_C": min(margins),

            "thermal_violation":
                min(margins) < 0,

            "reserve_violation":
                soc < self.battery.minimum_soc
        }


    # --------------------------------------------------------
    # Integrate remaining mission from an existing state
    # --------------------------------------------------------

    def integrate_remaining(
        self,
        start,
        initial_state
    ):

        boundaries = {

            float(start),

            float(self.duration)
        }

        for phase in self.phases:

            if start < phase["start"] < self.duration:

                boundaries.add(phase["start"])

            if start < phase["end"] < self.duration:

                boundaries.add(phase["end"])

        for event in self.events:

            if start < event["time_s"] < self.duration:

                boundaries.add(event["time_s"])

        boundaries = sorted(boundaries)

        state = np.array(
            initial_state,
            dtype=float
        )

        rows = [
            self.make_record(start, state)
        ]

        for left, right in zip(
            boundaries[:-1],
            boundaries[1:]
        ):

            midpoint = (left + right) / 2

            phase = self.phase_at(midpoint)

            throttle = phase["throttle"]

            control = self.control_at(midpoint)

            times = np.arange(
                np.ceil(left),
                right,
                1.0
            )

            times = np.unique(
                np.concatenate([
                    [left],
                    times,
                    [right]
                ])
            )

            solution = solve_ivp(

                lambda t, y: self.derivative(
                    y,
                    throttle,
                    control
                ),

                (left, right),

                state,

                t_eval=times,

                max_step=1.0,

                rtol=1e-7,

                atol=1e-8
            )

            if not solution.success:

                raise RuntimeError(
                    solution.message
                )

            for i, t in enumerate(solution.t):

                rows.append(
                    self.make_record(
                        t,
                        solution.y[:, i]
                    )
                )

            state = solution.y[:, -1].copy()

        return (

            pd.DataFrame(rows)

            .drop_duplicates(
                subset="time_s",
                keep="last"
            )

            .sort_values("time_s")

            .reset_index(drop=True)
        )


    # --------------------------------------------------------
    # Obtain state at any recorded mission time
    # --------------------------------------------------------

    def sample(self, t):

        index = int(
            np.argmin(
                np.abs(
                    self.data.time_s.to_numpy() - t
                )
            )
        )

        return self.data.iloc[index]


    # --------------------------------------------------------
    # Mid-mission operator intervention
    # --------------------------------------------------------

    def intervene(
        self,
        t,
        fan_speed
    ):

        if not 0 <= fan_speed <= 1:

            raise ValueError(
                "Fan command must be between 0 and 1."
            )

        sample = self.sample(t)

        t = float(sample.time_s)

        if t >= self.duration:

            raise ValueError(
                "Mission has already ended."
            )

        initial = sample[
            STATE_COLUMNS
        ].to_numpy(dtype=float)

        history = self.data[
            self.data.time_s < t
        ].copy()

        previous_events = self.events.copy()

        try:

            self.events = [

                event

                for event in self.events

                if event["time_s"] < t
            ]

            self.events.append({

                "time_s": t,

                "fan_speed": float(fan_speed),

                "control": CoolingControl(

                    mode="constant",

                    speed=float(fan_speed)
                )
            })

            future = self.integrate_remaining(
                t,
                initial
            )

        except Exception:

            self.events = previous_events

            raise

        self.data = pd.concat(

            [history, future],

            ignore_index=True
        )

        return self.data


    # --------------------------------------------------------
    # Evaluate completed or partial mission
    # --------------------------------------------------------

    def evaluate(self, t=None):

        if t is None:

            t = self.duration

        df = self.data[
            self.data.time_s <= t
        ]

        if df.empty:

            df = self.data.iloc[:1]

        final = df.iloc[-1]

        margin = float(
            df.minimum_margin_C.min()
        )

        reserve = float(
            final.soc_percent
        )

        cooling = float(
            final.cooling_energy_Wh
        )

        feasible = not bool(

            df.thermal_violation.any()

            or df.reserve_violation.any()
        )

        completed = bool(
            final.time_s >= self.duration
        )

        baseline_cooling = (

            self.system.n_fans

            * self.fan.rated_power

            / self.fan.converter_efficiency

            * final.time_s / 3600
        )

        thermal_score = (

            np.clip(margin / 15, 0, 1)

            * 50
        )

        reserve_score = (

            np.clip(
                (reserve - 20) / 30,
                0,
                1
            )

            * 30
        )

        cooling_score = 0.0

        if baseline_cooling > 0:

            cooling_score = (

                np.clip(
                    1 - cooling / baseline_cooling,
                    0,
                    1
                )

                * 20
            )

        score = int(round(

            thermal_score

            + reserve_score

            + cooling_score
        ))

        if not feasible or not completed:

            score = 0

        return {

            "completed": completed,

            "feasible": feasible,

            "score": score,

            "minimum_margin_C": margin,

            "final_soc_percent": reserve,

            "cooling_energy_Wh": cooling,

            "battery_energy_used_Wh":
                float(final.battery_energy_used_Wh),

            "peak_battery_C":
                float(df.battery_C.max()),

            "peak_esc_C":
                float(df.esc_C.max()),

            "peak_motor_C":
                float(df.motor_C.max()),

            "peak_sink_C":
                float(df.sink_C.max()),

            "total_sink_mass_g":

                1000
                * self.system.n_heatsinks
                * self.sink.mass,

            "maximum_energy_residual_J":
                float(df.energy_residual_J.abs().max())
        }


# ============================================================
# 3. VERIFICATION
# ============================================================

def verify_live_engine():

    print("=" * 65)
    print("AEROTHERM - LIVE ENGINE VERIFICATION")
    print("=" * 65)

    # L1: Original solver agreement

    original = simulate(
        control=CoolingControl(
            mode="constant",
            speed=1.0
        )
    )

    flight = FlightTest(
        strategy="Continuous"
    )

    columns = [
        "battery_C",
        "esc_C",
        "motor_C",
        "sink_C",
        "soc"
    ]

    errors = []

    for col in columns:

        reference = np.interp(

            flight.data.time_s,

            original.time_s,

            original[col]
        )

        errors.append(

            np.max(

                np.abs(
                    flight.data[col] - reference
                )
            )
        )

    error = float(max(errors))

    l1 = error < 0.01

    print("\nL1 - Existing solver agreement")
    print(f"Maximum state difference: {error:.8e}")
    print("PASS" if l1 else "FAIL")

    # L2: Exact preservation of earlier records

    flight = FlightTest(
        ambient=35.0,
        strategy="Passive"
    )

    old = flight.data.copy()

    flight.intervene(
        t=240,
        fan_speed=1.0
    )

    before = old[
        old.time_s < 240
    ].reset_index(drop=True)

    after = flight.data[
        flight.data.time_s < 240
    ].reset_index(drop=True)

    l2 = before.equals(after)

    print("\nL2 - Previous history preservation")
    print(f"Earlier records identical: {l2}")
    print("PASS" if l2 else "FAIL")

    # L3: State continuity at intervention

    old_state = old.loc[
        old.time_s == 240,
        STATE_COLUMNS
    ].to_numpy(dtype=float)

    new_state = flight.data.loc[
        flight.data.time_s == 240,
        STATE_COLUMNS
    ].to_numpy(dtype=float)

    continuity_error = float(

        np.max(
            np.abs(old_state - new_state)
        )
    )

    l3 = continuity_error < 1e-8

    print("\nL3 - Intervention state continuity")
    print(f"State difference: {continuity_error:.8e}")
    print("PASS" if l3 else "FAIL")

    # L4: Cooling response

    old_final = float(
        old.esc_C.iloc[-1]
    )

    new_final = float(
        flight.data.esc_C.iloc[-1]
    )

    l4 = new_final < old_final

    print("\nL4 - Cooling intervention response")

    print(
        f"Without intervention: {old_final:.4f} C"
    )

    print(
        f"With intervention: {new_final:.4f} C"
    )

    print("PASS" if l4 else "FAIL")

    # L5: First Law

    residual = float(

        flight.data.energy_residual_J.abs().max()
    )

    l5 = residual < 1e-4

    print("\nL5 - First Law conservation")

    print(
        f"Maximum residual: {residual:.8e} J"
    )

    print("PASS" if l5 else "FAIL")

    # L6: Second operator intervention

    previous = flight.data.copy()

    flight.intervene(
        t=400,
        fan_speed=0.25
    )

    previous_history = previous[
        previous.time_s < 400
    ].reset_index(drop=True)

    current_history = flight.data[
        flight.data.time_s < 400
    ].reset_index(drop=True)

    l6 = previous_history.equals(
        current_history
    )

    print("\nL6 - Multiple intervention history")
    print("PASS" if l6 else "FAIL")

    tests = [
        l1, l2, l3, l4, l5, l6
    ]

    print("\n" + "=" * 65)

    print(
        f"LIVE ENGINE TESTS PASSED: "
        f"{sum(tests)}/{len(tests)}"
    )

    print("=" * 65)

    if not all(tests):

        raise RuntimeError(
            "Live engine verification failed."
        )


if __name__ == "__main__":

    verify_live_engine()
