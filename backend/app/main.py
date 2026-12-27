import asyncio
from fastapi import FastAPI, HTTPException, Query
from pydantic import BaseModel, Field
from . import store
from .simulation import simulate

app = FastAPI(title="F1 Race Replay", version="0.1.0")
scenario_jobs: dict[str, dict] = {}


class ScenarioRequest(BaseModel):
    session_key: int
    driver_number: str
    branch_lap: int
    pit_lap: int
    compound: str
    runs: int = Field(default=1000, ge=100, le=3000)
    seed: int = 42


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/races")
async def races():
    try:
        return [{"session_key": s["session_key"], "year": s.get("year"), "country_name": s.get("country_name"),
                 "circuit_short_name": s.get("circuit_short_name"), "date_start": s.get("date_start"), "session_name": s.get("session_name")}
                for s in await store.catalog()]
    except Exception as exc:
        raise HTTPException(502, f"Race catalog unavailable: {exc}") from exc


@app.post("/api/races/{key}/prepare")
async def prepare(key: int):
    current = store.status(key)
    if current["status"] == "not_imported" or current["status"] == "error":
        store._jobs[key] = {"status": "importing", "step": "queued"}
        asyncio.create_task(store.prepare_race(key))
    return store.status(key)


@app.get("/api/races/{key}/status")
def race_status(key: int):
    return store.status(key)


@app.get("/api/races/{key}/manifest")
async def manifest(key: int):
    try:
        return await store.manifest(key)
    except FileNotFoundError:
        raise HTTPException(404, "Import this race first")


@app.post("/api/races/{key}/download")
async def download(key: int):
    if store.status(key)["status"] != "ready":
        raise HTTPException(409, "Open this race first")
    if store._downloads.get(key, {}).get("status") != "running":
        store._downloads[key] = {"status": "running"}
        asyncio.create_task(store.download_full(key))
    return store.status(key)


@app.get("/api/races/{key}/frames")
async def frames(key: int, start: float = Query(ge=0), end: float = Query(gt=0), step: float = Query(default=1, ge=0.25, le=5)):
    if end <= start or end - start > 120:
        raise HTTPException(400, "Request a window of at most 120 seconds")
    try:
        return await store.frames(key, start, end, step)
    except FileNotFoundError:
        raise HTTPException(404, "Import this race first")


@app.post("/api/scenarios")
async def scenario(request: ScenarioRequest):
    import uuid
    try:
        race = await store.load(request.session_key)
    except FileNotFoundError:
        raise HTTPException(404, "Import this race first")
    job_id = str(uuid.uuid4())
    scenario_jobs[job_id] = {"status": "running"}

    async def work():
        try:
            result = await asyncio.to_thread(simulate, race, request.driver_number, request.branch_lap,
                                             request.pit_lap, request.compound.upper(), request.runs, request.seed)
            scenario_jobs[job_id] = {"status": "ready", "result": result}
        except Exception as exc:
            scenario_jobs[job_id] = {"status": "error", "message": str(exc)}
    asyncio.create_task(work())
    return {"job_id": job_id}


@app.get("/api/scenarios/{job_id}")
def scenario_status(job_id: str):
    if job_id not in scenario_jobs:
        raise HTTPException(404, "Scenario not found")
    return scenario_jobs[job_id]
