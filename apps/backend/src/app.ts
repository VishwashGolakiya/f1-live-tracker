import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import websocket from '@fastify/websocket';
import Fastify from 'fastify';
import pino from 'pino';
import { corsOrigins, env } from './config/env.js';
import { OpenF1Provider } from './providers/openf1Provider.js';
import { SimulatorProvider } from './providers/simulatorProvider.js';
import type { Provider } from './providers/types.js';
import { registerHttpRoutes } from './routes/http.js';
import { RaceStore } from './store/raceStore.js';
import { WsGateway } from './ws/wsGateway.js';

export const buildApp = async () => {
  const app = Fastify({ logger: pino({ level: env.LOG_LEVEL }) });
  await app.register(cors, { origin: corsOrigins });
  await app.register(helmet);
  await app.register(rateLimit, { max: 100, timeWindow: '1 minute' });
  await app.register(websocket);

  const simulator = new SimulatorProvider(env.SIM_SEED);
  let provider: Provider = simulator;

  if (env.PROVIDER === 'openf1') {
    try {
      provider = new OpenF1Provider(simulator.getInitialState());
      provider.start(() => undefined);
    } catch (error) {
      app.log.warn({ error }, 'OpenF1 unavailable, falling back to simulator');
      provider = simulator;
    }
  }

  const store = new RaceStore(provider.getInitialState(), env.REPLAY_MINUTES);
  const ws = new WsGateway(app, store);
  registerHttpRoutes(app, store);
  ws.register();

  provider.start((delta, ts) => {
    store.applyDelta(delta, ts);
    ws.broadcast(delta);
  });

  app.addHook('onClose', () => {
    provider.stop();
  });

  return app;
};
