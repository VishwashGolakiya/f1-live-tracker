import { useCallback, useEffect, useRef, useState } from 'react';
import Track from './Track';
import type { Car, CatalogRace, Frame, Manifest, ScenarioResult } from './types';

type ImportStatus = {status: string; step?: string; current?: number; total?: number; cached_segments?: number; total_segments?: number; cache?: string; download?: string; download_error?: string; message?: string};
type Panel = 'telemetry' | 'control' | 'strategy' | null;

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(await response.text());
  return response.json() as Promise<T>;
}
const clock = (seconds: number) => `${Math.floor(seconds / 3600).toString().padStart(2, '0')}:${Math.floor(seconds / 60 % 60).toString().padStart(2, '0')}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`;
const formatGap = (gap: number | string | null) => gap == null ? '—' : typeof gap === 'number' ? gap === 0 ? 'LEADER' : `+${gap.toFixed(1)}` : gap;

export default function App() {
  const [catalog, setCatalog] = useState<CatalogRace[]>([]);
  const [catalogError, setCatalogError] = useState('');
  const [year, setYear] = useState<number | 'all'>('all');
  const [search, setSearch] = useState('');
  const [key, setKey] = useState<number | null>(null);
  const [status, setStatus] = useState<ImportStatus>({status: 'not_imported'});
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [frames, setFrames] = useState<Frame[]>([]);
  const frameCache = useRef<Map<number, Frame[]>>(new Map());
  const [framesLoading, setFramesLoading] = useState(false);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [selected, setSelected] = useState('');
  const [panel, setPanel] = useState<Panel>(null);
  const [compound, setCompound] = useState('SOFT');
  const [pitLap, setPitLap] = useState(2);
  const [scenario, setScenario] = useState<ScenarioResult | null>(null);
  const [scenarioLap, setScenarioLap] = useState(0);
  const [scenarioStatus, setScenarioStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => { request<CatalogRace[]>('/api/races').then(setCatalog).catch(e => setCatalogError(String(e))); }, []);
  useEffect(() => {
    if (key == null) return;
    const id = window.setInterval(() => request<ImportStatus>(`/api/races/${key}/status`).then(setStatus).catch(e => setError(String(e))), 2500);
    return () => clearInterval(id);
  }, [key]);
  useEffect(() => {
    if (key == null || status.status !== 'ready' || manifest) return;
    request<Manifest>(`/api/races/${key}/manifest`).then(m => {
      setManifest(m);
      setTime(Math.ceil(m.start_time));
      setSelected(Object.keys(m.drivers)[0] || '');
    }).catch(e => setError(String(e)));
  }, [key, status.status, manifest]);

  const openRace = async (raceKey: number) => {
    setKey(raceKey); setStatus({status: 'importing', step: 'queued'}); setManifest(null); setFrames([]);
    frameCache.current.clear(); setTime(0); setPlaying(false); setScenario(null); setPanel(null); setError('');
    try { setStatus(await request<ImportStatus>(`/api/races/${raceKey}/prepare`, {method: 'POST'})); }
    catch (e) { setError(String(e)); }
  };

  const windowStart = Math.floor(time / 60) * 60;
  useEffect(() => {
    if (!manifest || key == null) return;
    const cached = frameCache.current.get(windowStart);
    if (cached) { setFrames(cached); setFramesLoading(false); return; }
    const end = Math.min(manifest.duration, windowStart + 60);
    if (end <= windowStart) return;
    let cancelled = false;
    setFramesLoading(true);
    request<Frame[]>(`/api/races/${key}/frames?start=${windowStart}&end=${end}&step=1`).then(data => {
      frameCache.current.set(windowStart, data);
      if (frameCache.current.size > 8) frameCache.current.delete(frameCache.current.keys().next().value!);
      if (!cancelled) { setFrames(data); setFramesLoading(false); }
    }).catch(e => { if (!cancelled) { setError(String(e)); setFramesLoading(false); } });
    return () => { cancelled = true; };
  }, [key, manifest, windowStart]);
  useEffect(() => {
    if (!manifest || key == null || framesLoading) return;
    const next = windowStart + 60;
    if (next >= manifest.duration || frameCache.current.has(next)) return;
    const end = Math.min(manifest.duration, next + 60);
    request<Frame[]>(`/api/races/${key}/frames?start=${next}&end=${end}&step=1`).then(data => frameCache.current.set(next, data)).catch(() => {});
  }, [key, manifest, windowStart, framesLoading]);
  useEffect(() => {
    if (!playing || !manifest) return;
    let id = 0, last = performance.now();
    const tick = (now: number) => { const delta = Math.min(0.1, (now - last) / 1000); last = now; setTime(t => Math.min(manifest.duration, t + delta * speed)); id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, speed, manifest]);
  useEffect(() => { if (manifest && time >= manifest.duration) setPlaying(false); }, [time, manifest]);

  const index = frames.findIndex(f => f.t >= time);
  const before = index > 0 ? frames[index - 1] : frames[0];
  const after = index >= 0 ? frames[index] : frames[frames.length - 1];
  const blend = before && after && after.t > before.t ? Math.max(0, Math.min(1, (time - before.t) / (after.t - before.t))) : 0;
  const cars: Record<string, Car> = {};
  if (before && !framesLoading) for (const [n, car] of Object.entries(before.cars)) {
    const next = after?.cars[n];
    cars[n] = {...car, x: car.x != null && next?.x != null ? car.x + (next.x - car.x) * blend : car.x,
      y: car.y != null && next?.y != null ? car.y + (next.y - car.y) * blend : car.y};
  }
  const rows = Object.values(cars).sort((a, b) => (a.position ?? 99) - (b.position ?? 99));
  const focus = cars[selected];
  const branchLap = focus?.lap ?? 2;
  const years = [...new Set(catalog.map(r => r.year))].sort((a, b) => b - a);
  const races = catalog.filter(r => (year === 'all' || r.year === year) && `${r.country_name} ${r.circuit_short_name}`.toLowerCase().includes(search.toLowerCase()));
  const chosen = catalog.find(r => r.session_key === key);
  const actual = manifest?.results.find(r => String(r.driver_number) === selected);
  const prediction = scenario?.results[selected];
  const scenarioFrame = scenario?.representative.find(row => row.lap === scenarioLap);
  const event = before?.events.at(-1);
  const selectDriver = useCallback((n: string) => setSelected(n), []);

  const runScenario = async () => {
    if (key == null || !selected) return;
    setScenario(null); setScenarioStatus('running'); setError('');
    try {
      const job = await request<{job_id: string}>('/api/scenarios', {method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({session_key: key, driver_number: selected, branch_lap: branchLap,
          pit_lap: Math.max(branchLap, pitLap), compound, runs: 1000})});
      const poll = window.setInterval(async () => {
        try {
          const result = await request<{status: string; result?: ScenarioResult; message?: string}>(`/api/scenarios/${job.job_id}`);
          if (result.status !== 'running') {
            clearInterval(poll); setScenarioStatus(result.status);
            if (result.result) { setScenario(result.result); setScenarioLap(result.result.branch_lap); }
            if (result.message) setError(result.message);
          }
        } catch (e) { clearInterval(poll); setScenarioStatus('error'); setError(String(e)); }
      }, 1000);
    } catch (e) { setScenarioStatus('error'); setError(String(e)); }
  };
  const downloadRace = async () => {
    if (key == null) return;
    try { setStatus(await request<ImportStatus>(`/api/races/${key}/download`, {method: 'POST'})); }
    catch (e) { setError(String(e)); }
  };

  return <div className="app-shell">
    <header className="app-header"><div className="brand"><span className="brand-mark">R</span><div><strong>RACE<span>LAB</span></strong><small>REPLAY / STRATEGY</small></div></div><span className="header-label">HISTORICAL GRAND PRIX <b>2023—NOW</b></span><span className="local-indicator"><i/> LOCAL</span></header>
    <div className="workspace">
      <aside className="library"><div className="section-label">THE GRID <span>{catalog.length} RACES</span></div><h2>Race library</h2><div className="library-filters"><input aria-label="Search races" placeholder="Search circuit or country" value={search} onChange={e => setSearch(e.target.value)}/><select aria-label="Season" value={year} onChange={e => setYear(e.target.value === 'all' ? 'all' : Number(e.target.value))}><option value="all">All seasons</option>{years.map(y => <option key={y}>{y}</option>)}</select></div>{catalogError && <p className="inline-error">{catalogError}</p>}<div className="race-list">{races.map(r => <button key={r.session_key} className={`race-pick ${key === r.session_key ? 'active' : ''}`} onClick={() => openRace(r.session_key)}><span className="race-year">{r.year}</span><strong>{r.country_name}</strong><small>{r.circuit_short_name}</small><span className="race-arrow">›</span></button>)}</div><div className="library-footer">DATA BY <a href="https://openf1.org/" target="_blank" rel="noreferrer">OPENF1</a></div></aside>
      <main className="main-area">
        {!manifest ? <div className="welcome"><span className="section-label">RACE REPLAY</span><h1>{chosen ? chosen.country_name : 'Every lap. Every decision.'}</h1><p>{status.status === 'importing' ? 'Getting the opening lap ready. The rest loads as you watch.' : status.status === 'error' ? status.message : 'Choose a Grand Prix to explore the race on track.'}</p>{status.status === 'importing' && <div className="import-card"><div className="spinner"/><div><strong>{status.step || 'Preparing race'}</strong><small>{status.total ? `${status.current || 0} of ${status.total} opening segments` : 'Loading race timing and driver data'}</small></div></div>}{status.status === 'error' && key != null && <button className="action-button" onClick={() => openRace(key)}>Retry import</button>}</div> : <>
          <div className="race-head"><div><span className="section-label">{chosen?.year} / GRAND PRIX</span><h1>{chosen?.country_name}<span> / {chosen?.circuit_short_name}</span></h1></div><div className="head-actions"><span className="cache-status">{status.download === 'running' ? `Saving ${status.cached_segments ?? 0}/${status.total_segments ?? '—'}` : status.cache === 'complete' || status.download === 'complete' ? 'Saved offline' : `${status.cached_segments ?? 1}/${status.total_segments ?? '—'} segments saved`}</span><button className="subtle-button" disabled={status.download === 'running' || status.download === 'complete' || status.cache === 'complete'} onClick={downloadRace}>Download full race</button></div></div>
          <div className="race-body"><section className="stage"><div className="stage-top"><span><i className="live-dot"/> RECORDED REPLAY</span><span>LAP {focus?.lap ?? '—'}</span></div><Track manifest={manifest} cars={cars} selected={selected} onSelect={selectDriver}/>{framesLoading && <div className="stage-loading"><div className="spinner"/> Loading this part of the race</div>}<div className="stage-bottom"><div><span className="stage-clock">{clock(Math.max(0, time - manifest.start_time))}</span><small>RACE TIME</small></div><div className="stage-event">{event?.message || 'Race in progress'}</div></div></section>
            <section className="timing"><div className="timing-title"><div><span className="section-label">LIVE ORDER</span><h2>Timing tower</h2></div><span>{rows.length} CARS</span></div><div className="timing-columns"><span>POS</span><span>DRIVER</span><span>GAP</span><span>TYRE</span></div><div className="timing-list">{rows.map(c => <button key={c.number} className={`timing-row ${c.number === selected ? 'selected' : ''}`} onClick={() => setSelected(c.number)}><b>{c.position ?? '—'}</b><span className="driver-name"><i style={{background: `#${c.color.replace('#', '')}`}}/>{c.name}</span><span>{formatGap(c.gap)}</span><em className={`tyre ${c.compound?.toLowerCase() || ''}`}>{c.compound?.slice(0, 1) || '—'}</em></button>)}</div><div className="timing-footer">SELECT A DRIVER FOR DETAILS</div></section></div>
          <div className="replay-controls"><button className="play-button" aria-label={playing ? 'Pause replay' : 'Play replay'} onClick={() => setPlaying(p => !p)}>{playing ? 'Ⅱ' : '▶'}</button><button className="skip-button" onClick={() => setTime(t => Math.max(Math.ceil(manifest.start_time), t - 10))}>−10s</button><input aria-label="Replay timeline" type="range" min={Math.ceil(manifest.start_time)} max={manifest.duration} step={1} value={time} onChange={e => setTime(Number(e.target.value))}/><button className="skip-button" onClick={() => setTime(t => Math.min(manifest.duration, t + 10))}>+10s</button><select aria-label="Playback speed" value={speed} onChange={e => setSpeed(Number(e.target.value))}>{[0.5, 1, 2, 4, 8].map(v => <option key={v} value={v}>{v}×</option>)}</select><span className="control-end">{clock(manifest.duration - manifest.start_time)}</span></div>
          <div className="detail-actions"><button className={panel === 'telemetry' ? 'active' : ''} onClick={() => setPanel(panel === 'telemetry' ? null : 'telemetry')}>Telemetry <span>↗</span></button><button className={panel === 'control' ? 'active' : ''} onClick={() => setPanel(panel === 'control' ? null : 'control')}>Race control <span>↗</span></button><button className={`strategy-trigger ${panel === 'strategy' ? 'active' : ''}`} onClick={() => setPanel(panel === 'strategy' ? null : 'strategy')}>Strategy lab <span>→</span></button></div>
          {panel && <section className="detail-panel"><div className="panel-head"><div><span className="section-label">{panel === 'strategy' ? 'COUNTERFACTUAL' : panel === 'control' ? 'RACE EVENTS' : 'DRIVER DATA'}</span><h2>{panel === 'strategy' ? 'Change the call' : panel === 'control' ? 'Race control' : `${focus?.name || 'Select a driver'} telemetry`}</h2></div><button aria-label="Close panel" onClick={() => setPanel(null)}>×</button></div>
            {panel === 'telemetry' && <div className="telemetry-grid"><div className="speed-readout"><small>SPEED / KM/H</small><strong>{focus?.speed ?? '—'}</strong></div><div className="telemetry-stat"><small>GEAR</small><strong>{focus?.gear ?? '—'}</strong></div><div className="telemetry-stat"><small>RPM</small><strong>{focus?.rpm ?? '—'}</strong></div><div className="telemetry-stat"><small>DRS</small><strong>{focus?.drs != null && focus.drs >= 10 ? 'ON' : 'OFF'}</strong></div><div className="throttle-readout"><div><small>THROTTLE</small><strong>{focus?.throttle ?? '—'}%</strong></div><div className="meter"><i style={{width: `${focus?.throttle ?? 0}%`}}/></div></div><div className="telemetry-stat"><small>BRAKE</small><strong>{focus?.brake ? 'ON' : 'OFF'}</strong></div><div className="telemetry-stat"><small>TYRE</small><strong>{focus?.compound || '—'}</strong></div></div>}
            {panel === 'control' && <div className="event-list">{before?.events.length ? before.events.map((e, i) => <div key={i}><span>{clock(e.t)}</span><strong>{e.message || e.category}</strong></div>) : <p>No race control message at this moment.</p>}</div>}
            {panel === 'strategy' && <><p className="panel-intro">Branch from the selected lap. Change a pit stop, then compare 1,000 possible finishes.</p><div className="strategy-form"><label>DRIVER<select value={selected} onChange={e => setSelected(e.target.value)}>{Object.values(manifest.drivers).map(d => <option key={d.driver_number} value={d.driver_number}>{d.name_acronym || d.full_name}</option>)}</select></label><label>BRANCH LAP<input value={branchLap} readOnly/></label><label>NEW PIT LAP<input type="number" min={branchLap} max={manifest.max_lap} value={Math.max(branchLap, pitLap)} onChange={e => setPitLap(Number(e.target.value))}/></label><label>NEW TYRE<select value={compound} onChange={e => setCompound(e.target.value)}>{['SOFT','MEDIUM','HARD','INTERMEDIATE','WET'].map(c => <option key={c}>{c}</option>)}</select></label><button className="action-button" disabled={scenarioStatus === 'running' || branchLap < 2} onClick={runScenario}>{scenarioStatus === 'running' ? 'Simulating…' : 'Run scenario →'}</button></div>{prediction && <><div className="result-grid"><div><small>ACTUAL</small><strong>P{actual?.position ?? '—'}</strong></div><div><small>AVERAGE</small><strong>P{prediction.mean_finish}</strong></div><div><small>WIN CHANCE</small><strong>{(prediction.win * 100).toFixed(1)}%</strong></div><div><small>PODIUM</small><strong>{(prediction.podium * 100).toFixed(1)}%</strong></div></div><div className="scenario-view"><div><strong>One possible alternate race</strong><span>Lap {scenarioLap}</span></div><input aria-label="Alternate race lap" type="range" min={scenario!.branch_lap} max={scenario!.representative.at(-1)?.lap || scenario!.branch_lap} value={scenarioLap} onChange={e => setScenarioLap(Number(e.target.value))}/><div className="scenario-order">{scenarioFrame?.order.map((n, i) => <span key={n} className={n === selected ? 'highlight' : ''}>P{i + 1} {manifest.drivers[n]?.name_acronym || n} <small>{scenarioFrame.gaps[n]?.toFixed(1)}s</small></span>)}</div></div><p className="model-note">Experimental estimates. {scenario?.model.notes.join('. ')}.</p></>}</>}
          </section>}
          <div className="data-footnote">Positions are approximate · Source: OpenF1 historical data · {manifest.quality.location?.toLocaleString() || 0} opening location samples</div>
        </>}{error && <div className="global-error">{error}<button onClick={() => setError('')} aria-label="Dismiss error">×</button></div>}
      </main>
    </div>
  </div>;
}



