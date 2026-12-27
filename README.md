# RaceLab

RaceLab is a local browser app for replaying Formula 1 Grands Prix and exploring alternative pit strategies. Pick a completed race from 2023 onward, follow the cars on a 2D circuit map, inspect timing and telemetry, then ask how a different pit lap or tyre might have changed the result.

## Screenshots

### Race replay

![Race replay with the circuit map and timing tower](docs/screenshots/race-replay.png)

### Strategy lab

![Strategy lab showing pit strategy choices and simulated outcomes](docs/screenshots/strategy-lab.png)

## What you can do

- **Replay a race:** Follow recorded car positions on a circuit map with a timing tower, race clock, playback speed control, and timeline scrubbing.
- **Inspect a driver:** Select a car to see speed, gear, RPM, throttle, brake, DRS, and tyre data when OpenF1 has samples for that moment.
- **Explore race events:** Open the race control panel to see messages around the current replay time.
- **Change a pit call:** Choose a driver, branch lap, new pit lap, and tyre compound. The strategy lab runs 1,000 simulated continuations and shows estimated finish, win, and podium chances, plus one possible alternate order by lap.
- **Start watching early:** Race timing and the opening replay segments load first. Later two-minute segments download when you watch or seek; use **Download full race** to save the entire race locally.

## Run locally

You need Docker Desktop running on your computer.

```bash
docker compose up -d --build
```

Open **http://localhost:8080**. Select a Grand Prix from the race library. The first load needs an internet connection to fetch historical data from OpenF1. Already downloaded segments are stored in `data/` and reused after a restart.

To stop the app without removing downloaded races:

```bash
docker compose down
```

The health endpoint is `http://localhost:8080/api/health`.

## How the strategy lab works

Scrub to the lap where you want to change a decision, select a driver, and open **Strategy lab**. Set the replacement pit lap and tyre, then run the scenario. The backend fits a lap pace model to the race data available before that branch and samples 1,000 continuations for the field. Recorded external events, such as race control conditions, stay fixed.

**These probabilities are experimental and uncalibrated.** They describe this model's possible outcomes, not what would certainly have happened. The model does not fully represent traffic, overtaking, damage, penalties, tyre inventory, or every team decision. Very early branch points and sessions with missing data may not have enough observations to simulate.

## Project structure

| Path | Purpose |
| --- | --- |
| `frontend/` | React and TypeScript replay interface |
| `backend/` | FastAPI replay, OpenF1 importer, and probabilistic simulator |
| `data/` | Local race cache, excluded from Git |
| `docker-compose.yml` | Runs the API and web app together |

Race data is fetched from the [OpenF1 historical API](https://openf1.org/docs/). This is an unofficial project and is not affiliated with Formula 1. The initial release covers completed Grands Prix from 2023 onward; Sprint races and live tracking are not included.
