"""Progressive, resumable historical race cache and replay frames."""
import asyncio
import gzip
import json
import math
import os
from collections import OrderedDict
from datetime import datetime, timezone
from pathlib import Path
from .openf1 import completed, get_rows, parse_time

DATA_DIR = Path(os.getenv("DATA_DIR", "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)
WINDOW = 120
_catalog: list[dict] = []
_catalog_at = 0.0
_loaded: dict[int, dict] = {}
_segments: OrderedDict[tuple[int, int], dict] = OrderedDict()
_locks: dict[tuple[int, int], asyncio.Lock] = {}
_jobs: dict[int, dict] = {}
_downloads: dict[int, dict] = {}


def _directory(key: int) -> Path:
    return DATA_DIR / str(key)


def _metadata_path(key: int) -> Path:
    return _directory(key) / "metadata.json.gz"


def _segment_path(key: int, index: int) -> Path:
    return _directory(key) / "segments" / f"{index:04d}.json.gz"


def _legacy_path(key: int) -> Path:
    return DATA_DIR / f"{key}.json.gz"


def _read(path: Path) -> dict:
    with gzip.open(path, "rt", encoding="utf-8") as handle:
        return json.load(handle)


def _write(path: Path, value: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    with gzip.open(temporary, "wt", encoding="utf-8") as handle:
        json.dump(value, handle, separators=(",", ":"))
    temporary.replace(path)


async def catalog() -> list[dict]:
    global _catalog, _catalog_at
    now = asyncio.get_running_loop().time()
    if _catalog and now - _catalog_at < 3600:
        return _catalog
    years = range(2023, datetime.now(timezone.utc).year + 1)
    results = await asyncio.gather(*(get_rows("sessions", {"year": year, "session_type": "Race"}) for year in years))
    _catalog = sorted((row for group in results for row in group if row.get("session_name") == "Race" and completed(row)),
                      key=lambda row: row.get("date_start", ""), reverse=True)
    _catalog_at = now
    return _catalog


def status(key: int) -> dict:
    if _jobs.get(key, {}).get("status") == "importing":
        return _jobs[key]
    if _legacy_path(key).exists():
        return {"status": "ready", "cache": "complete", "download": "complete"}
    metadata = _metadata_path(key)
    if metadata.exists():
        race = _loaded.get(key) or _read(metadata)
        total = math.ceil(race["duration"] / WINDOW)
        cached = sum(_segment_path(key, index).exists() for index in range(total))
        opening_index = race.get("opening_index", 0)
        opening_path = _segment_path(key, opening_index)
        opening_ready = opening_path.exists() and (_read(opening_path)["quality"]["location"] > 0 if "opening_index" not in race else True)
        if opening_ready:
            download = _downloads.get(key, {}).get("status", "complete" if cached == total else "idle")
            return {"status": "ready", "cached_segments": cached, "total_segments": total, "download": download,
                    "download_error": _downloads.get(key, {}).get("message")}
    return _jobs.get(key, {"status": "not_imported"})


async def load(key: int) -> dict:
    if key in _loaded:
        return _loaded[key]
    path = _metadata_path(key)
    if not path.exists():
        path = _legacy_path(key)
    if not path.exists():
        raise FileNotFoundError(key)
    _loaded.clear()
    race = _read(path)
    if path == _legacy_path(key):
        race["legacy"] = True
        last_lap = max((row["t"] + float(row.get("lap_duration") or 0)
                        for rows in race["streams"]["laps"].values() for row in rows), default=0)
        if last_lap:
            race["duration"] = min(race["duration"], last_lap + 90)
    _loaded[key] = race
    return race


def _normalize_metadata(raw: dict) -> dict:
    if not raw["drivers"] or not raw["laps"]:
        raise ValueError("This session has no race timing data")
    start = parse_time(raw["session"]["date_start"])
    end = parse_time(raw["session"]["date_end"])
    streams = {name: {} for name in ("location", "car_data", "position", "intervals", "laps")}
    for name in ("position", "intervals", "laps"):
        for row in raw[name]:
            number = str(row.get("driver_number", ""))
            stamp = parse_time(row.get("date") or row.get("date_start"))
            if number and stamp:
                row["t"] = round(stamp - start, 3)
                streams[name].setdefault(number, []).append(row)
        for rows in streams[name].values():
            rows.sort(key=lambda row: row["t"])
    last_lap = max((row["t"] + float(row.get("lap_duration") or 0)
                    for rows in streams["laps"].values() for row in rows), default=0)
    duration = min(end - start, last_lap + 90) if last_lap else end - start
    events = sorted(({"t": parse_time(row["date"]) - start, **row} for row in raw["race_control"] if row.get("date")),
                    key=lambda row: row["t"])
    return {"session": raw["session"], "start": start, "duration": max(0, duration),
            "drivers": {str(row["driver_number"]): row for row in raw["drivers"]}, "streams": streams,
            "stints": raw["stints"], "pit": raw["pit"], "results": raw["session_result"], "events": events,
            "weather": raw["weather"], "quality": {name: sum(map(len, streams[name].values())) for name in streams}}


def _legacy_circuit(race: dict) -> None:
    candidates = sorted(
        ((number, row) for number, rows in race["streams"]["laps"].items() for row in rows
         if row.get("lap_number") in (1, 2, 3, 4, 5)
         and isinstance(row.get("lap_duration"), (int, float)) and 50 < row["lap_duration"] < 200
         and row["t"] >= 0),
        key=lambda pair: (pair[1]["lap_number"], pair[1]["t"]),
    )
    if not candidates:
        race["start_time"] = 0
        return
    number, lap = candidates[0]
    start, end = lap["t"], lap["t"] + lap["lap_duration"]
    by_driver = {driver: [point for point in rows if start <= point["t"] <= end]
                 for driver, rows in race["streams"]["location"].items()}
    points = by_driver.get(number, [])
    if len(points) < 100:
        points = max(by_driver.values(), key=len, default=[])
    track = [[point["x"], point["y"]] for point in points[::3]
             if point.get("x") is not None and point.get("y") is not None]
    if len(track) >= 30:
        xs, ys = [point[0] for point in track], [point[1] for point in track]
        race.update({"track": track, "bounds": [min(xs), max(xs), min(ys), max(ys)], "start_time": math.ceil(start)})


async def prepare_race(key: int) -> None:
    try:
        path = _metadata_path(key)
        if not path.exists():
            _jobs[key] = {"status": "importing", "step": "race timing"}
            session = next((row for row in await catalog() if row.get("session_key") == key), None)
            if not session:
                raise ValueError("Completed Grand Prix session not found")
            endpoints = ("drivers", "laps", "stints", "pit", "position", "intervals", "race_control", "weather", "session_result")
            responses = await asyncio.gather(*(get_rows(endpoint, {"session_key": key}) for endpoint in endpoints))
            race = _normalize_metadata({"session": session, **dict(zip(endpoints, responses))})
            _write(path, race)
            _loaded.clear()
            _loaded[key] = race
        else:
            race = await load(key)
        _jobs[key] = {"status": "importing", "step": "drawing circuit", "current": 0, "total": 1}
        await prepare_circuit(key, race)
        _jobs[key] = {"status": "ready"}
    except Exception as exc:
        _jobs[key] = {"status": "error", "message": str(exc)}


def _remember(key: tuple[int, int], segment: dict) -> dict:
    _segments[key] = segment
    _segments.move_to_end(key)
    while len(_segments) > 4:
        _segments.popitem(last=False)
    return segment


async def get_segment(key: int, index: int, race: dict | None = None) -> dict:
    race = race or await load(key)
    if race.get("legacy"):
        return {"streams": {name: race["streams"][name] for name in ("location", "car_data")}}
    total = math.ceil(race["duration"] / WINDOW)
    if index < 0 or index >= total:
        raise ValueError("Segment outside race")
    cache_key = (key, index)
    if cache_key in _segments:
        _segments.move_to_end(cache_key)
        return _segments[cache_key]
    lock = _locks.setdefault(cache_key, asyncio.Lock())
    async with lock:
        if cache_key in _segments:
            return _segments[cache_key]
        path = _segment_path(key, index)
        if path.exists():
            return _remember(cache_key, _read(path))
        start = race["start"] + index * WINDOW
        end = min(race["start"] + race["duration"], start + WINDOW)
        stamp = lambda timestamp: datetime.fromtimestamp(timestamp, timezone.utc).isoformat()
        params = {"session_key": key, "date>": stamp(start - 1), "date<": stamp(end)}
        location, telemetry = await asyncio.gather(get_rows("location", params), get_rows("car_data", params))
        streams = {"location": {}, "car_data": {}}
        for name, rows, fields in (("location", location, ("x", "y")),
                                   ("car_data", telemetry, ("speed", "throttle", "brake", "n_gear", "rpm", "drs"))):
            for row in rows:
                number = str(row.get("driver_number", ""))
                if not number or not row.get("date"):
                    continue
                compact = {"t": round(parse_time(row["date"]) - race["start"], 3)}
                compact.update((field, row.get(field)) for field in fields)
                streams[name].setdefault(number, []).append(compact)
            for points in streams[name].values():
                points.sort(key=lambda point: point["t"])
        segment = {"index": index, "streams": streams,
                   "quality": {name: sum(map(len, streams[name].values())) for name in streams}}
        _write(path, segment)
        return _remember(cache_key, segment)


async def prepare_circuit(key: int, race: dict) -> None:
    if race.get("track") and race.get("bounds"):
        return
    candidates = sorted(
        ((number, row) for number, rows in race["streams"]["laps"].items() for row in rows
         if row.get("lap_number") in (1, 2, 3, 4, 5)
         and isinstance(row.get("lap_duration"), (int, float)) and 50 < row["lap_duration"] < 200
         and row["t"] >= 0),
        key=lambda pair: (pair[1]["lap_number"], pair[1]["t"]),
    )
    if not candidates:
        raise ValueError("No complete recorded lap is available to draw this circuit")
    number, lap = candidates[0]
    lap_start = lap["t"]
    lap_end = lap_start + lap["lap_duration"]
    total = math.ceil(race["duration"] / WINDOW)
    opening_index = min(int(lap_start // WINDOW), total - 1)
    last_index = min(int(lap_end // WINDOW), total - 1)
    indices = list(range(opening_index, last_index + 1))
    segments = await asyncio.gather(*(get_segment(key, index, race) for index in indices))
    by_driver: dict[str, list[dict]] = {}
    for segment in segments:
        for driver, points in segment["streams"]["location"].items():
            by_driver.setdefault(driver, []).extend(point for point in points if lap_start <= point["t"] <= lap_end)
    points = by_driver.get(number, [])
    if len(points) < 100:
        points = max(by_driver.values(), key=len, default=[])
    points.sort(key=lambda point: point["t"])
    track = [[point["x"], point["y"]] for point in points[::3]
             if point.get("x") is not None and point.get("y") is not None]
    if len(track) < 30:
        raise ValueError("Insufficient location samples to draw this circuit")
    xs, ys = [point[0] for point in track], [point[1] for point in track]
    race.update({"track": track, "bounds": [min(xs), max(xs), min(ys), max(ys)],
                 "start_time": math.ceil(lap_start), "opening_index": opening_index})
    _write(_metadata_path(key), race)


async def manifest(key: int) -> dict:
    race = await load(key)
    max_lap = max((int(row.get("lap_number") or 0) for rows in race["streams"]["laps"].values() for row in rows), default=0)
    if race.get("legacy"):
        if "start_time" not in race:
            _legacy_circuit(race)
        return {**{name: race[name] for name in ("session", "duration", "drivers", "bounds", "track", "quality", "results", "stints", "pit")}, "max_lap": max_lap, "start_time": race.get("start_time", 0)}
    await prepare_circuit(key, race)
    opening_index = race["opening_index"]
    segment = await get_segment(key, opening_index, race)
    quality = {**race["quality"], **segment["quality"]}
    return {"session": race["session"], "duration": race["duration"], "drivers": race["drivers"],
            "max_lap": max_lap, "start_time": race["start_time"],
            "bounds": race["bounds"], "track": race["track"],
            "quality": quality, "results": race["results"], "stints": race["stints"], "pit": race["pit"]}


def latest(rows: list[dict], t: float) -> dict | None:
    lo, hi = 0, len(rows)
    while lo < hi:
        mid = (lo + hi) // 2
        if rows[mid]["t"] <= t:
            lo = mid + 1
        else:
            hi = mid
    return rows[lo - 1] if lo else None


def frame(race: dict, t: float, segment: dict | None = None, previous: dict | None = None) -> dict:
    cars = {}
    segment_streams = segment["streams"] if segment else race["streams"]
    for number, driver in race["drivers"].items():
        loc = latest(segment_streams.get("location", {}).get(number, []), t)
        telemetry = latest(segment_streams.get("car_data", {}).get(number, []), t)
        if previous:
            if not loc:
                candidate = latest(previous["streams"]["location"].get(number, []), t)
                loc = candidate if candidate and t - candidate["t"] <= 2 else None
            if not telemetry:
                candidate = latest(previous["streams"]["car_data"].get(number, []), t)
                telemetry = candidate if candidate and t - candidate["t"] <= 2 else None
        pos = latest(race["streams"]["position"].get(number, []), t)
        interval = latest(race["streams"]["intervals"].get(number, []), t)
        lap = latest(race["streams"]["laps"].get(number, []), t)
        stint = next((row for row in race["stints"] if str(row.get("driver_number")) == number and lap
                      and row.get("lap_start", 0) <= lap.get("lap_number", 0) <= row.get("lap_end", 0)), None)
        if loc or pos:
            cars[number] = {"number": number, "name": driver.get("name_acronym") or driver.get("full_name") or number,
                            "color": driver.get("team_colour", "888888"),
                            "x": loc.get("x") if loc else None, "y": loc.get("y") if loc else None,
                            "position": pos.get("position") if pos else None,
                            "gap": interval.get("gap_to_leader") if interval else None,
                            "lap": lap.get("lap_number") if lap else None,
                            "compound": stint.get("compound") if stint else None,
                            "speed": telemetry.get("speed") if telemetry else None,
                            "throttle": telemetry.get("throttle") if telemetry else None,
                            "brake": telemetry.get("brake") if telemetry else None,
                            "gear": telemetry.get("n_gear") if telemetry else None,
                            "rpm": telemetry.get("rpm") if telemetry else None,
                            "drs": telemetry.get("drs") if telemetry else None}
    return {"t": t, "cars": cars, "events": [row for row in race["events"] if t - 5 <= row["t"] <= t]}


async def frames(key: int, start: float, end: float, step: float) -> list[dict]:
    race = await load(key)
    if race.get("legacy"):
        segments = {}
    else:
        indices = range(int(start // WINDOW), min(int(end // WINDOW) + 1, math.ceil(race["duration"] / WINDOW)))
        needed = list(indices)
        previous_index = needed[0] - 1
        if previous_index >= 0 and _segment_path(key, previous_index).exists():
            needed.insert(0, previous_index)
        loaded = await asyncio.gather(*(get_segment(key, index, race) for index in needed))
        segments = dict(zip(needed, loaded))
    count = min(481, int((end - start) / step) + 1)
    return [frame(race, round(start + i * step, 2),
                  segments.get(min(int((start + i * step) // WINDOW), math.ceil(race["duration"] / WINDOW) - 1)),
                  segments.get(int((start + i * step) // WINDOW) - 1))
            for i in range(count) if start + i * step <= race["duration"]]


async def download_full(key: int) -> None:
    try:
        race = await load(key)
        if race.get("legacy"):
            _downloads[key] = {"status": "complete"}
            return
        total = math.ceil(race["duration"] / WINDOW)
        _downloads[key] = {"status": "running"}
        for index in range(total):
            await get_segment(key, index, race)
        _downloads[key] = {"status": "complete"}
    except Exception as exc:
        _downloads[key] = {"status": "error", "message": str(exc)}
