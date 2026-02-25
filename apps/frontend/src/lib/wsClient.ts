import { outboundSchema } from '@f1-tracker/shared';
import { useRaceStore } from '../store/raceStore';

export const startWsClient = () => {
  let ws: WebSocket | undefined;
  let retryMs = 500;
  let heartbeat: ReturnType<typeof setInterval> | undefined;

  const connect = () => {
    useRaceStore.getState().setConnectionStatus('connecting');
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);

    ws.onopen = () => {
      retryMs = 500;
      useRaceStore.getState().setConnectionStatus('connected');
      ws?.send(JSON.stringify({ type: 'subscribe', rate: 'NORMAL' }));
      heartbeat = setInterval(() => ws?.send(JSON.stringify({ type: 'ping', timestampMs: Date.now() })), 15_000);
    };

    ws.onmessage = (event) => {
      const data = outboundSchema.safeParse(JSON.parse(event.data));
      if (!data.success) return;
      const store = useRaceStore.getState();
      if (data.data.type === 'snapshot') store.setSnapshot(data.data.data);
      if (data.data.type === 'delta' && store.replay.mode === 'live') store.applyDelta(data.data.data);
    };

    ws.onclose = () => {
      if (heartbeat) clearInterval(heartbeat);
      useRaceStore.getState().setConnectionStatus('disconnected');
      setTimeout(connect, retryMs);
      retryMs = Math.min(30_000, retryMs * 2);
    };
  };

  connect();

  return () => {
    if (heartbeat) clearInterval(heartbeat);
    ws?.close();
  };
};
