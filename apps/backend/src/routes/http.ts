import type { FastifyInstance } from 'fastify';
import { register } from 'prom-client';
import type { RaceStore } from '../store/raceStore.js';

export const registerHttpRoutes = (app: FastifyInstance, store: RaceStore): void => {
  app.get('/healthz', async () => ({ status: 'ok' }));
  app.get('/readyz', async () => ({ status: 'ready' }));
  app.get('/metrics', async (_req, reply) => {
    reply.type(register.contentType);
    return register.metrics();
  });

  app.get('/api/state', async () => store.getState());
  app.get<{ Querystring: { fromMs: number; toMs: number } }>('/api/replay', async (req) => {
    const from = Number(req.query.fromMs);
    const to = Number(req.query.toMs);
    return { frames: store.replayRange(from, to) };
  });
};
