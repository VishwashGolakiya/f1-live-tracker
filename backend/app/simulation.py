"""Data-fitted stochastic pit strategy simulation.

This is an exploratory counterfactual, not a physical racing simulator.
Only target-race observations before the branch are used for fitting.
"""
from collections import defaultdict
from statistics import median
import numpy as np
from .store import frame

COMPOUNDS = ("SOFT", "MEDIUM", "HARD", "INTERMEDIATE", "WET")


def _stint(race: dict, number: str, lap: int) -> dict | None:
    return next((s for s in race["stints"] if str(s.get("driver_number")) == number
                 and s.get("lap_start", 0) <= lap <= s.get("lap_end", 0)), None)


def _flags_by_lap(race: dict) -> dict[int, str]:
    flags = {}
    current = "GREEN"
    for event in race["events"]:
        lap = event.get("lap_number")
        text = (event.get("message") or "").upper()
        if "SAFETY CAR" in text:
            current = "SC" if "DEPLOY" in text or "SAFETY CAR" == text else "GREEN"
        elif "RED FLAG" in text:
            current = "RED"
        elif "GREEN" in text:
            current = "GREEN"
        if lap:
            flags[int(lap)] = current
    return flags


def simulate(race: dict, driver_number: str, branch_lap: int, pit_lap: int,
             compound: str, runs: int = 1000, seed: int = 42) -> dict:
    numbers = list(race["drivers"])
    max_lap = max((int(row.get("lap_number") or 0) for rows in race["streams"]["laps"].values() for row in rows), default=0)
    if driver_number not in numbers or branch_lap < 2 or branch_lap >= max_lap:
        raise ValueError("Choose a valid driver and lap before the finish")
    if pit_lap < branch_lap or pit_lap > max_lap:
        raise ValueError("Pit lap must be between the branch lap and the finish")
    if compound not in COMPOUNDS:
        raise ValueError("Unsupported tyre compound")
    if not 100 <= runs <= 3000:
        raise ValueError("Runs must be between 100 and 3000")

    # Build the checkpoint from recorded position/gap just before the decision.
    lap_starts = [r["t"] for rows in race["streams"]["laps"].values() for r in rows if r.get("lap_number") == branch_lap]
    if not lap_starts:
        raise ValueError("No recorded timing for this lap")
    checkpoint = frame(race, median(lap_starts))
    active = {n: c for n, c in checkpoint["cars"].items() if isinstance(c.get("position"), int)}
    if driver_number not in active or len(active) < 2:
        raise ValueError("Insufficient field position data at the selected lap")
    order = sorted(active, key=lambda n: active[n]["position"])
    def numeric_gap(value):
        try:
            return float(value)
        except (TypeError, ValueError):
            return None

    gaps = {n: numeric_gap(active[n].get("gap")) for n in order}
    gaps = {n: value if value is not None else i * 1.5 for i, (n, value) in enumerate(gaps.items())}
    leader_gap = min(gaps.values())
    gaps = {n: v - leader_gap for n, v in gaps.items()}

    # A local model fitted only to laps available before the branch.
    per_driver: dict[str, list[float]] = defaultdict(list)
    observations = []
    for n in order:
        for lap in race["streams"]["laps"].get(n, []):
            lap_no = int(lap.get("lap_number") or 0)
            duration = lap.get("lap_duration")
            if lap_no >= branch_lap or not isinstance(duration, (int, float)) or not 50 < duration < 180:
                continue
            stint = _stint(race, n, lap_no)
            if not stint:
                continue
            per_driver[n].append(float(duration))
            observations.append((n, lap_no, float(duration), stint))
    if len(observations) < 40:
        raise ValueError("Too little clean lap data before this decision")
    base = {n: median(per_driver[n]) if per_driver[n] else median([x[2] for x in observations]) for n in order}
    x, y = [], []
    for n, lap_no, duration, stint in observations:
        age = max(0, lap_no - int(stint.get("lap_start") or lap_no) + int(stint.get("tyre_age_at_start") or 0))
        tyre = stint.get("compound", "MEDIUM")
        x.append([1, min(age, 50), int(tyre == "SOFT"), int(tyre == "HARD"), int(tyre in ("INTERMEDIATE", "WET"))])
        y.append(duration - base[n])
    features = np.array(x, dtype=float)
    targets = np.array(y, dtype=float)
    coef = np.linalg.lstsq(features, targets, rcond=None)[0]
    residual = targets - features @ coef
    noise = max(0.35, float(np.std(residual)))
    pit_durations = [float(p.get("pit_duration")) for p in race["pit"] if isinstance(p.get("pit_duration"), (int, float))]
    pit_loss = median(pit_durations) if pit_durations else 22.0
    pit_loss = max(12.0, min(45.0, pit_loss))
    flags = _flags_by_lap(race)
    rng = np.random.default_rng(seed)
    finish_counts = {n: [0] * len(order) for n in order}
    sample_history = None
    for run in range(runs):
        elapsed = dict(gaps)
        tyres = {}
        ages = {}
        for n in order:
            stint = _stint(race, n, branch_lap)
            tyres[n] = stint.get("compound", "MEDIUM") if stint else "MEDIUM"
            ages[n] = branch_lap - int(stint.get("lap_start") or branch_lap) + int(stint.get("tyre_age_at_start") or 0) if stint else 1
        history = []
        flag = next((flags[lap] for lap in sorted(flags, reverse=True) if lap <= branch_lap), "GREEN")
        for lap_no in range(branch_lap, max_lap + 1):
            flag = flags.get(lap_no, flag)
            for n in order:
                forced_pit = n == driver_number and lap_no == pit_lap
                # Empirical hazard: older tyres and Safety Car periods invite stops.
                age = ages[n]
                pit_chance = 0 if n == driver_number else min(0.35, max(0, (age - 12) * 0.006) + (0.12 if flag == "SC" else 0))
                if forced_pit or rng.random() < pit_chance:
                    elapsed[n] += pit_loss * (0.6 if flag == "SC" else 1) + rng.normal(0, 1.2)
                    tyres[n] = compound if forced_pit else ("HARD" if max_lap - lap_no > 20 else "SOFT")
                    ages[n] = 0
                tyre = tyres[n]
                features_now = np.array([1, min(ages[n], 50), int(tyre == "SOFT"), int(tyre == "HARD"), int(tyre in ("INTERMEDIATE", "WET"))])
                lap_time = base[n] + float(features_now @ coef) + rng.normal(0, noise)
                elapsed[n] += max(40, lap_time) * (1.45 if flag == "SC" else 1)
                ages[n] += 1
            ranking = sorted(order, key=lambda n: elapsed[n])
            if run == 0:
                history.append({"lap": lap_no, "order": ranking.copy(), "gaps": {n: round(elapsed[n] - elapsed[ranking[0]], 2) for n in ranking}})
        ranking = sorted(order, key=lambda n: elapsed[n])
        for place, n in enumerate(ranking):
            finish_counts[n][place] += 1
        if run == 0:
            sample_history = history
    results = {n: {"win": round(counts[0] / runs, 4), "podium": round(sum(counts[:3]) / runs, 4),
                   "positions": [round(c / runs, 4) for c in counts],
                   "mean_finish": round(sum((i + 1) * c for i, c in enumerate(counts)) / runs, 2)} for n, counts in finish_counts.items()}
    return {"driver_number": driver_number, "branch_lap": branch_lap, "pit_lap": pit_lap, "compound": compound,
            "runs": runs, "seed": seed, "results": results, "representative": sample_history,
            "actual_results": race["results"], "model": {"training_laps": len(observations), "lap_noise_seconds": round(noise, 2),
            "pit_loss_seconds": round(pit_loss, 2), "status": "experimental",
            "notes": ["Only pre-decision laps train this race model", "Recorded external events remain fixed", "Probabilities are exploratory and are not calibrated to real counterfactual outcomes"]}}
