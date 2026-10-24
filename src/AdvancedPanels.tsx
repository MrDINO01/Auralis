import { useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Activity, CheckCircle2, Copy, Files, FolderOpen, LoaderCircle, RefreshCw, ShieldCheck, X } from 'lucide-react';

type Media = { path: string; name: string; kind: 'photo' | 'video' | 'audio' | 'other'; size: number; modified?: number | null };

/** Month/year navigation filters the existing virtualized photo grid instead of rendering hundreds of groups. */
export function PhotoTimeline({ photos, value, onChange }: { photos: Media[]; value: string; onChange: (key: string) => void }) {
  const dates = useMemo(() => {
    const counts = new Map<string, number>();
    for (const photo of photos) {
      const month = photo.modified ? new Date(photo.modified * 1000) : null;
      const key = month && !Number.isNaN(month.getTime()) ? `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}` : 'unknown';
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return [...counts].sort((a, b) => b[0].localeCompare(a[0]));
  }, [photos]);
  return <div className="ov-timeline" aria-label="Photo timeline">
    <span className="ov-kicker">PHOTO TIMELINE</span>
    <button type="button" aria-pressed={!value} className={!value ? 'selected' : ''} onClick={() => onChange('')}>All dates <small>{photos.length}</small></button>
    {dates.map(([key, count]) => <button type="button" key={key} aria-pressed={value === key} className={value === key ? 'selected' : ''} onClick={() => onChange(key)}>{key === 'unknown' ? 'Unknown date' : new Date(`${key}-01T12:00:00`).toLocaleDateString(undefined, { year: 'numeric', month: 'short' })}<small>{count}</small></button>)}
  </div>;
}

/** Uses a native exact byte-for-byte check; never removes or modifies media. */
export function DuplicateFinder({ files, onClose, onCopy }: { files: Media[]; onClose: () => void; onCopy: (path: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<string[][] | null>(null);
  const [error, setError] = useState('');
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const scan = async () => {
    setBusy(true); setError('');
    try {
      const groups = await invoke<string[][]>('find_exact_duplicates', { paths: files.map(f => f.path) });
      if (mounted.current) setResults(groups);
    } catch (e) { if (mounted.current) setError(String(e)); }
    finally { if (mounted.current) setBusy(false); }
  };
  const count = results?.reduce((sum, group) => sum + group.length - 1, 0) ?? 0;
  return <div className="ov-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><section className="ov-advanced-dialog" role="dialog" aria-modal="true" aria-label="Duplicate media finder">
    <header><div><span className="ov-kicker">LIBRARY HEALTH</span><h3>Exact duplicate finder</h3><p>Checks actual file contents. Nothing is ever deleted.</p></div><button className="ov-icon-button" aria-label="Close" onClick={onClose}><X size={17}/></button></header>
    <div className="ov-advanced-content"><div className="ov-scan-intro"><ShieldCheck size={25}/><span>{files.length.toLocaleString()} indexed files · Scans take longer for very large videos. Auralis only reads files.</span></div>
      <button className="ov-action-primary" onClick={() => void scan()} disabled={busy || files.length < 2 || files.length > 20000}>{busy ? <LoaderCircle size={16} className="spin"/> : <RefreshCw size={16}/>} {busy ? 'Comparing file contents…' : results ? 'Scan again' : 'Find exact duplicates'}</button>
      {files.length > 20000 && <p className="ov-warning">The scanner accepts a maximum of 20,000 files per batch. Filter your gallery first.</p>}
      {error && <p className="ov-warning" role="alert">{error}</p>}
      {results && <><p className="ov-result-count"><CheckCircle2 size={16}/> {count ? `${count} duplicate ${count === 1 ? 'copy' : 'copies'} across ${results.length} groups` : 'No exact duplicates detected among accessible files.'}</p>
        <div className="ov-duplicate-results">{results.map((group, idx) => <div className="ov-duplicate-group" key={idx}><strong><Files size={15}/> Matching group {idx + 1} · {group.length} identical files</strong>{group.map((path, position) => <div key={path}><span title={path}>{position === 0 ? 'Reference' : 'Duplicate'} · {path}</span><button title="Copy path" onClick={() => onCopy(path)}><Copy size={14}/></button></div>)}</div>)}</div></>}
    </div></section></div>;
}

/** Lightweight approximate animation frame monitor; active only while this dialog is open. */
export function PerformanceDiagnostics({ indexed, onClose }: { indexed: number; onClose: () => void }) {
  const [fps, setFps] = useState<number | null>(null);
  const [longTasks, setLongTasks] = useState(0);
  useEffect(() => {
    let running = true; let raf = 0; let last = performance.now(); let frames = 0;
    const frame = (time: number) => {
      if (!running) return;
      frames++;
      if (time - last >= 1000) { setFps(Math.round(frames * 1000 / (time - last))); frames = 0; last = time; }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    let observer: PerformanceObserver | null = null;
    try { observer = new PerformanceObserver(list => setLongTasks(prev => prev + list.getEntries().length)); observer.observe({ entryTypes: ['longtask'] }); } catch { /* unsupported WebView */ }
    return () => { running = false; cancelAnimationFrame(raf); observer?.disconnect(); };
  }, []);
  const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
  return <div className="ov-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><section className="ov-advanced-dialog ov-diagnostics" role="dialog" aria-modal="true" aria-label="Performance diagnostics"><header><div><span className="ov-kicker">AURALIS / DIAGNOSTICS</span><h3>Performance monitor</h3><p>Live measurements while this panel is open.</p></div><button className="ov-icon-button" aria-label="Close" onClick={onClose}><X size={17}/></button></header><div className="ov-diagnostic-stats"><div><Activity size={20}/><strong>{fps ?? '—'}</strong><span>Approx. frames/s</span></div><div><FolderOpen size={20}/><strong>{indexed.toLocaleString()}</strong><span>Indexed media</span></div><div><Activity size={20}/><strong>{longTasks}</strong><span>Long tasks observed</span></div>{heap !== undefined && <div><Activity size={20}/><strong>{Math.round(heap / 1048576)} MB</strong><span>JS heap estimate</span></div>}</div><p className="ov-diagnostic-foot">These are live browser measurements, not a certified benchmark. FPS may be capped by your display and drops when the app is minimized.</p></section></div>;
}
