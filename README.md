# F1 Live Tracker

Production-ready monorepo for a real-time Formula 1 race tracker with simulator-based telemetry, WebSocket streaming, replay, and Docker deployment.

## Quick start

```bash
pnpm install
pnpm dev
```

- Frontend: http://localhost:5173
- Backend: http://localhost:8080

## Scripts

- `pnpm dev` - run backend + frontend in watch mode
- `pnpm build` - build shared, backend, frontend
- `pnpm test` - run all tests
- `pnpm lint` - type-check lint pass
- `pnpm docker:up` - local production stack with docker compose

## Architecture

- `packages/shared`: domain models, zod schemas, formatting utils
- `apps/backend`: Fastify + WebSocket gateway + simulator provider + replay buffer + metrics
- `apps/frontend`: React + Zustand + Canvas track map + leaderboard + replay controls
- `nginx`: reverse proxy for `/api` and `/ws`

## Environment variables

Backend (`apps/backend`):

- `PORT=8080`
- `PROVIDER=simulator|openf1`
- `CORS_ORIGINS=http://localhost:5173,http://localhost`
- `REPLAY_MINUTES=10`
- `LOG_LEVEL=info`
- `SIM_SEED=f1-live-tracker`

## Simulator behavior

The simulator emits:

- position deltas at 10Hz
- timing deltas at 2Hz
- session deltas at 1Hz
- periodic race events (pit in/out, fastest lap, flag changes)

Drivers are moved on a deterministic spline-like loop using a seeded random initializer.

## Replay model

Backend stores deltas in an in-memory ring buffer (`REPLAY_MINUTES`, default 10). Frontend replay mode loads frame windows from `/api/replay` and applies the same state merge path as live deltas.

## Health and metrics

- `GET /healthz`
- `GET /readyz`
- `GET /metrics` (Prometheus format)

## Add a new provider

1. Implement `Provider` interface in `apps/backend/src/providers/types.ts`.
2. Return an initial `RaceState`.
3. Push deltas through `start(onDelta)`.
4. Wire selection/fallback in `apps/backend/src/app.ts`.

## Docker deployment

```bash
docker compose up --build
```

Open http://localhost. Nginx proxies:

- `/` -> frontend static container
- `/api` -> backend
- `/ws` -> backend websocket endpoint
