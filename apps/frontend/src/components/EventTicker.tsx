import { useRaceStore } from '../store/raceStore';

export const EventTicker = () => {
  const events = useRaceStore((s) => s.events);
  return (
    <div className="event-ticker">
      {events.map((event) => (
        <div key={`${event.timestampMs}-${event.message}`}>{new Date(event.timestampMs).toLocaleTimeString()} — {event.message}</div>
      ))}
    </div>
  );
};
