import { inboundSchema, type DeltaPayload, type OutboundMessage } from '@f1-tracker/shared';
import type { FastifyInstance } from 'fastify';
import type WebSocket from 'ws';
import type { RaceStore } from '../store/raceStore.js';

interface ClientState {
  socket: WebSocket;
  lastPongMs: number;
  subscribedDrivers?: Set<string>;
}

export class WsGateway {
  private clients = new Set<ClientState>();
  constructor(private readonly app: FastifyInstance, private readonly store: RaceStore) {}

  register(): void {
    this.app.get('/ws', { websocket: true }, (socket) => {
      const client: ClientState = { socket, lastPongMs: Date.now() };
      this.clients.add(client);
      this.send(client, { type: 'snapshot', data: this.store.getState() });

      socket.on('message', (raw) => {
        try {
          const input = inboundSchema.parse(JSON.parse(raw.toString()));
          if (input.type === 'ping') {
            client.lastPongMs = Date.now();
            this.send(client, { type: 'pong', timestampMs: Date.now() });
          }
          if (input.type === 'subscribe' && input.drivers?.length) {
            client.subscribedDrivers = new Set(input.drivers);
          }
        } catch {
          this.app.log.warn('Invalid websocket message received');
        }
      });

      socket.on('close', () => this.clients.delete(client));
    });

    setInterval(() => {
      const now = Date.now();
      for (const client of this.clients) {
        if (now - client.lastPongMs > 45_000) {
          client.socket.close(1008, 'pong timeout');
          this.clients.delete(client);
        }
      }
    }, 15_000);
  }

  broadcast(delta: DeltaPayload): void {
    for (const client of this.clients) {
      if (client.socket.readyState !== client.socket.OPEN) continue;
      const filtered = this.filterDelta(delta, client.subscribedDrivers);
      if (!filtered) continue;
      this.send(client, { type: 'delta', data: filtered });
    }
  }

  private filterDelta(delta: DeltaPayload, drivers?: Set<string>): DeltaPayload | null {
    if (!drivers) return delta;
    const positions = delta.positions?.filter((p) => drivers.has(p.driverId));
    const timing = delta.timing?.filter((t) => drivers.has(t.driverId));
    const events = delta.events?.filter((e) => !e.driverId || drivers.has(e.driverId));
    const out: DeltaPayload = { positions, timing, events, session: delta.session };
    if (!out.positions?.length && !out.timing?.length && !out.events?.length && !out.session) return null;
    return out;
  }

  private send(client: ClientState, msg: OutboundMessage): void {
    if (client.socket.bufferedAmount > 1_000_000) return;
    client.socket.send(JSON.stringify(msg));
  }
}
