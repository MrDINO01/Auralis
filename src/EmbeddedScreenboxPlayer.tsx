/**
 * Screenbox player integration — native React/Tauri port of player interaction
 * and layout concepts found in upstream Screenbox's PlayerPage.xaml,
 * PlayerControls.xaml, PlayerControlsViewModel.cs and PlayQueueContext.cs.
 * Upstream copyright belongs to Screenbox contributors, GPL-3.0.
 * Media rendering uses WebView2's HTMLMediaElement, NOT LibVLCSharp.
 * This component runs inside Auralis; it doesn't launch a companion window.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { convertFileSrc } from '@tauri-apps/api/core';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Captions, ChevronDown, ChevronRight, FastForward, Gauge, Info, ListMusic, Maximize2, Minimize2, Music2, Pause, Play, Repeat, Repeat1, Rewind, Shuffle, SkipBack, SkipForward, Volume2, VolumeX, X } from 'lucide-react';
import { nextQueueIndex, previousQueueIndex, readableMediaTime, type ScreenboxRepeat } from './screenboxQueue';
import './embeddedScreenbox.css';

export type ScreenboxFile = {
  path: string;
  kind: 'audio' | 'video';
  name: string;
  extension: string;
  size: number;
};

type Props = {
  initialFile: ScreenboxFile;
  library: ScreenboxFile[];
  onClose: () => void;
  onCopyPath?: (path: string) => void;
  onProgress?: (path: string, time: number, duration: number) => void;
};

const RATES = [.5, .75, 1, 1.25, 1.5, 1.75, 2];
const cap = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));

export default function EmbeddedScreenboxPlayer({ initialFile, library, onClose, onCopyPath, onProgress }: Props) {
  const playlist = useMemo(() => {
    const filtered = library.filter(x => x.kind === initialFile.kind);
    return filtered.some(x => x.path === initialFile.path) ? filtered : [initialFile, ...filtered];
  }, [library, initialFile]);
  const [currentPath, setCurrentPath] = useState(initialFile.path);
  const currentIndex = playlist.findIndex(x => x.path === currentPath);
  const file = playlist[currentIndex] || initialFile;
  const video = file.kind === 'video';
  const elementRef = useRef<HTMLMediaElement | null>(null);
  const rootRef = useRef<HTMLElement | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedRef = useRef(-1);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(() => { const saved = Number(localStorage.getItem('auralis-screenbox-volume') ?? '.8'); return Number.isFinite(saved) ? cap(saved, 0, 1) : .8; });
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [repeat, setRepeat] = useState<ScreenboxRepeat>('off');
  const [shuffle, setShuffle] = useState(false);
  const [queueVisible, setQueueVisible] = useState(false);
  const [queueSearch, setQueueSearch] = useState('');
  const [menuVisible, setMenuVisible] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [subtitlePath, setSubtitlePath] = useState('');
  const [subtitlesEnabled, setSubtitlesEnabled] = useState(true);
  const [error, setError] = useState('');
  const source = useMemo(() => convertFileSrc(file.path), [file.path]);
  const queueItems = useMemo(() => {
    const query = queueSearch.trim().toLocaleLowerCase();
    if (query) return playlist.map((item, index) => ({item, index})).filter(entry => entry.item.name.toLocaleLowerCase().includes(query)).slice(0, 150);
    const start = Math.max(0, currentIndex - 60);
    return playlist.slice(start, start + 150).map((item, index) => ({item, index: index + start}));
  }, [playlist, queueSearch, currentIndex]);

  const reveal = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => { if (video && playing && !queueVisible && !menuVisible) setControlsVisible(false); }, 2400);
  }, [video, playing, queueVisible, menuVisible]);

  useEffect(() => {
    const el = elementRef.current;
    if (!el) return;
    el.volume = cap(volume, 0, 1);
    el.muted = muted;
    el.playbackRate = rate;
  }, [currentPath, muted, rate, volume]);
  useEffect(() => {
    localStorage.setItem('auralis-screenbox-volume', String(volume));
  }, [volume]);
  useEffect(() => {
    setTime(0); setDuration(0); setError(''); setPlaying(false); setSubtitlePath(''); lastSavedRef.current = -1;
  }, [currentPath]);
  useEffect(() => {
    if (!video) return;
    try { const data = JSON.parse(localStorage.getItem('auralis-video-progress') || '{}'); const record = data[file.path];
      if (record && record.time > 3 && record.time < record.duration - 8 && elementRef.current) elementRef.current.currentTime = record.time;
    } catch { /* empty or malformed library history */ }
  }, [file.path, video, duration]);

  const persistProgress = useCallback((position: number, total: number) => {
    if (!video || !Number.isFinite(position) || !Number.isFinite(total) || total <= 0) return;
    onProgress?.(file.path, position, total);
    // Same key as the existing Auralis video player, so Continue Watching works.
    try {
      const history = JSON.parse(localStorage.getItem('auralis-video-progress') || '{}');
      if (position >= total - 6) delete history[file.path];
      else history[file.path] = { time: position, duration: total, updatedAt: Date.now() };
      localStorage.setItem('auralis-video-progress', JSON.stringify(history));
    } catch { /* history is optional */ }
  }, [file.path, video, onProgress]);

  const choose = useCallback((index: number) => {
    if (index < 0 || index >= playlist.length) { setPlaying(false); return; }
    setCurrentPath(playlist[index].path);
    setQueueVisible(false);
    reveal();
  }, [playlist, reveal]);
  const next = useCallback(() => choose(nextQueueIndex(playlist.length, currentIndex, shuffle, repeat)), [choose, currentIndex, playlist.length, repeat, shuffle]);
  const previous = useCallback(() => {
    const el = elementRef.current;
    if (el && el.currentTime > 4) { el.currentTime = 0; return; }
    choose(previousQueueIndex(playlist.length, currentIndex, repeat));
  }, [choose, currentIndex, playlist.length, repeat]);
  const toggle = useCallback(() => {
    const el = elementRef.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => setError('Playback was blocked or this codec is unsupported. Try MP4 (H.264/AAC) or the Format Studio.'));
    else el.pause();
    reveal();
  }, [reveal]);
  const seek = useCallback((delta: number) => {
    const el = elementRef.current;
    if (el && Number.isFinite(el.duration)) el.currentTime = cap(el.currentTime + delta, 0, el.duration);
    reveal();
  }, [reveal]);
  const toggleFullscreen = useCallback(async () => {
    if (document.fullscreenElement) { await document.exitFullscreen().catch(() => {}); }
    else if (rootRef.current?.requestFullscreen) { await rootRef.current.requestFullscreen().catch(async () => { await getCurrentWindow().setFullscreen(true).catch(() => {}); }); }
    else await getCurrentWindow().setFullscreen(true).catch(() => {});
    reveal();
  }, [reveal]);
  const close = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    elementRef.current?.pause();
    onClose();
  }, [onClose]);
  const selectSubtitle = useCallback(async () => {
    try {
      const selected = await openDialog({ multiple: false, filters: [{ name: 'Subtitles', extensions: ['vtt'] }] });
      if (typeof selected === 'string') { setSubtitlePath(convertFileSrc(selected)); setSubtitlesEnabled(true); }
    } catch { setError('Could not open subtitles. Select a WebVTT (.vtt) file.'); }
  }, []);
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.altKey || event.ctrlKey || event.metaKey) return;
      switch (event.key.toLowerCase()) {
        case 'escape': event.preventDefault(); close(); break;
        case ' ': event.preventDefault(); toggle(); break;
        case 'arrowleft': event.preventDefault(); seek(-5); break;
        case 'arrowright': event.preventDefault(); seek(5); break;
        case 'arrowup': event.preventDefault(); setVolume(v => cap(v + .05, 0, 1)); break;
        case 'arrowdown': event.preventDefault(); setVolume(v => cap(v - .05, 0, 1)); break;
        case 'm': setMuted(x => !x); break;
        case 'f': void toggleFullscreen(); break;
      }
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [close, seek, toggle, toggleFullscreen]);
  useEffect(() => () => { if (hideTimerRef.current) clearTimeout(hideTimerRef.current); }, []);
  useEffect(() => {
    const listener = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', listener);
    return () => document.removeEventListener('fullscreenchange', listener);
  }, []);
  const finish = () => {
    persistProgress(duration, duration);
    const index = nextQueueIndex(playlist.length, currentIndex, shuffle, repeat);
    if (index >= 0) choose(index);
    else setPlaying(false);
  };
  const progress = duration > 0 ? cap(time / duration * 100, 0, 100) : 0;
  return createPortal(<div className="screenbox-in-app-backdrop" role="presentation">
    <section ref={rootRef} className={`screenbox-in-app ${video ? 'is-video' : 'is-audio'} ${controlsVisible ? 'show-controls' : 'hide-controls'}`} role="dialog" aria-modal="true" aria-label={`Auralis integrated media player: ${file.name}`} onMouseMove={reveal} onClick={reveal}>
      <header className="sb-topline">
        <div className="sb-brand"><img src="/auralis-icon.png" alt="Auralis"/><div><strong>{file.name.replace(/\.[^.]+$/, '')}</strong><small>{video ? 'Video' : 'Music'} · {file.extension.toUpperCase()} · Integrated player</small></div></div>
        <div className="sb-header-actions"><button type="button" aria-label="Toggle play queue" title="Play queue" onClick={() => { setQueueVisible(x=>!x); setControlsVisible(true); }}><ListMusic size={19}/></button><button type="button" title="Copy file path" onClick={() => onCopyPath?.(file.path)}><Info size={19}/></button><button type="button" aria-label="Fullscreen" title="Fullscreen (F)" onClick={() => void toggleFullscreen()}>{fullscreen ? <Minimize2 size={19}/> : <Maximize2 size={19}/>}</button><button type="button" className="sb-close" title="Close (Esc)" aria-label="Close player" onClick={close}><X size={20}/></button></div>
      </header>
      <div className="sb-player-content">
        {video ? <video key={file.path} ref={el => { elementRef.current = el; }} src={source} playsInline preload="metadata" autoPlay onLoadedMetadata={e => { const el=e.currentTarget; setDuration(el.duration||0); el.playbackRate=rate; el.volume=volume; }} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onTimeUpdate={e => { const el=e.currentTarget; setTime(el.currentTime); const bucket = Math.floor(el.currentTime / 3); if (bucket !== lastSavedRef.current) { lastSavedRef.current = bucket; persistProgress(el.currentTime, el.duration); } }} onEnded={finish} onError={() => setError('This file could not be decoded by Windows WebView2. Convert it to a supported MP4 format using Format Studio.')} onDoubleClick={() => void toggleFullscreen()}>{subtitlePath && subtitlesEnabled && <track key={subtitlePath} src={subtitlePath} kind="subtitles" label="External subtitles" srcLang="en" default/>}</video> : <><div className="sb-audio-art"><img src="/auralis-icon.png" alt="Auralis artwork"/><div className="sb-audio-title"><Music2 size={17}/><strong>{file.name.replace(/\.[^.]+$/, '')}</strong></div></div><audio key={file.path} ref={el => { elementRef.current = el; }} src={source} autoPlay preload="metadata" onLoadedMetadata={e => { setDuration(e.currentTarget.duration||0); e.currentTarget.volume=volume; e.currentTarget.playbackRate=rate; }} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onTimeUpdate={e => setTime(e.currentTarget.currentTime)} onEnded={finish} onError={() => setError('Audio codec not supported by Windows WebView2. Try converting with Format Studio.')}/></>}
        {error && <div className="sb-player-error" role="alert"><Info size={23}/>{error}<button onClick={() => setError('')}>Dismiss</button></div>}
        {!playing && !error && <button type="button" className="sb-center-play" onClick={toggle} aria-label="Play"><Play fill="currentColor" size={29}/></button>}
      </div>
      <footer className="sb-bottom-controls">
        <div className="sb-timeline"><span>{readableMediaTime(time)}</span><input type="range" aria-label="Seek media" min={0} max={duration||0} step={0.1} value={Math.min(time,duration||0)} onChange={e => { if (elementRef.current) { const n=Number(e.target.value); elementRef.current.currentTime=n; setTime(n); } }} style={{'--sb-progress': `${progress}%`} as React.CSSProperties}/><span>{readableMediaTime(duration)}</span></div>
        <div className="sb-actions"><div className="sb-action-start"><button type="button" aria-label="Shuffle" aria-pressed={shuffle} className={shuffle ? 'sb-active' : ''} onClick={()=>setShuffle(x=>!x)}><Shuffle size={18}/></button><button type="button" aria-label="Skip back 10 seconds" onClick={()=>seek(-10)}><Rewind size={18}/></button></div><div className="sb-transport"><button type="button" aria-label="Previous media" onClick={previous}><SkipBack size={20}/></button><button type="button" className="sb-main-play" onClick={toggle} aria-label={playing?'Pause':'Play'}>{playing?<Pause size={22} fill="currentColor"/>:<Play size={22} fill="currentColor"/>}</button><button type="button" aria-label="Next media" onClick={next}><SkipForward size={20}/></button></div><div className="sb-action-end"><button type="button" aria-label="Skip forward 10 seconds" onClick={()=>seek(10)}><FastForward size={18}/></button><button type="button" aria-label={`Repeat mode: ${repeat}`} aria-pressed={repeat!=='off'} onClick={()=>setRepeat(x=>x==='off'?'all':x==='all'?'one':'off')}>{repeat==='one'?<Repeat1 size={18}/>:<Repeat size={18}/>}</button><div className="sb-menu-holder"><button type="button" onClick={()=>setMenuVisible(x=>!x)} aria-label="More playback options" aria-expanded={menuVisible}><Gauge size={18}/><ChevronDown size={12}/></button>{menuVisible && <div className="sb-options">{RATES.map(value=><button key={value} className={rate===value?'selected':''} onClick={()=>{setRate(value);setMenuVisible(false);}}>{value}× speed</button>)}{video && <button onClick={()=>{void selectSubtitle();setMenuVisible(false);}}><Captions size={15}/>Load .vtt subtitle</button>}{video && subtitlePath && <button onClick={()=>setSubtitlesEnabled(v=>!v)}>Subtitles {subtitlesEnabled?'on':'off'}</button>}</div>}</div><button type="button" onClick={()=>setMuted(x=>!x)} aria-label="Mute or unmute">{muted||volume===0?<VolumeX size={18}/>:<Volume2 size={18}/>}</button><input className="sb-volume" aria-label="Volume" type="range" min={0} max={1} step={.01} value={muted?0:volume} onChange={e=>{setVolume(Number(e.target.value));setMuted(false);}}/></div></div>
      </footer>
      {queueVisible && <aside className="sb-queue" aria-label="Media play queue"><div className="sb-queue-header"><strong>Play queue</strong><button title="Close queue" onClick={()=>setQueueVisible(false)}><X size={18}/></button></div><p>{playlist.length} {video?'videos':'songs'} · Your local library</p><input className="sb-queue-search" value={queueSearch} onChange={event=>setQueueSearch(event.target.value)} placeholder="Search play queue" aria-label="Search play queue"/><div className="sb-queue-list">{queueItems.map(({item,index})=><button key={item.path} className={item.path===file.path?'active':''} onClick={()=>choose(index)}><span>{index+1}</span><strong title={item.name}>{item.name.replace(/\.[^.]+$/,'')}</strong>{item.path===file.path?<Play size={14}/>:<ChevronRight size={14}/>}</button>)}</div></aside>}
    </section>
  </div>, document.body);
}
