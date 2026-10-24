import { useEffect, useMemo, useRef, useState } from 'react';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { ArrowRight, Check, ChevronDown, Clapperboard, Copy, FileAudio, FileImage, FolderOpen, Heart, Image as ImageIcon, Keyboard, Music2, Search, X } from 'lucide-react';

type Media = { name: string; path: string; kind: 'photo' | 'video' | 'audio' | 'other'; extension: string; size: number; modified?: number | null };
type Action = { id: string; title: string; detail: string; icon: 'search' | 'photo' | 'video' | 'music' | 'folder' | 'settings'; run: () => void };

const glyph = (icon: Action['icon']) => icon === 'photo' ? <ImageIcon size={17}/> : icon === 'video' ? <Clapperboard size={17}/> : icon === 'music' ? <Music2 size={17}/> : icon === 'folder' ? <FolderOpen size={17}/> : icon === 'settings' ? <Keyboard size={17}/> : <Search size={17}/>;

/** Keyboard-first navigation, bounded results, no background indexing or file IO. */
export function CommandPalette({ actions, files, onOpenFile, onClose }: { actions: Action[]; files: Media[]; onOpenFile: (file: Media) => void; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { inputRef.current?.focus(); }, []);
  const results = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    const matches = actions.filter(item => !term || `${item.title} ${item.detail}`.toLocaleLowerCase().includes(term)).map(item => ({key: `act-${item.id}`, title: item.title, detail: item.detail, icon: item.icon, run: item.run}));
    if (!term) return matches;
    const media = files.filter(file => `${file.name} ${file.extension} ${file.path}`.toLocaleLowerCase().includes(term)).slice(0, 24).map(file => ({key: `media-${file.path}`, title: file.name, detail: file.path, icon: (file.kind === 'photo' ? 'photo' : file.kind === 'video' ? 'video' : file.kind === 'audio' ? 'music' : 'folder') as Action['icon'], run: () => onOpenFile(file)}));
    return [...matches, ...media].slice(0, 36);
  }, [query, actions, files, onOpenFile]);
  const launch = (index: number) => { const result = results[index]; if (result) { onClose(); result.run(); } };
  return <div className="ov-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }} role="presentation">
    <section className="ov-command" role="dialog" aria-modal="true" aria-label="Auralis command palette" onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } if (e.key === 'ArrowDown') {e.preventDefault(); setActive(a => Math.min(results.length-1, a+1));} if (e.key === 'ArrowUp') {e.preventDefault(); setActive(a => Math.max(0,a-1));} if (e.key === 'Enter') {e.preventDefault(); launch(active);} }}>
      <div className="ov-command-search"><Search size={21}/><input ref={inputRef} value={query} onChange={e => {setQuery(e.target.value); setActive(0);}} placeholder="Search your media or run a command…" aria-label="Search commands and indexed files" /><kbd>ESC</kbd></div>
      <div className="ov-results" role="listbox" aria-label="Search results">
        {results.length ? results.map((item,index) => <button key={item.key} type="button" role="option" aria-selected={index===active} className={`ov-result ${index===active?'active':''}`} onMouseEnter={()=>setActive(index)} onClick={()=>launch(index)}><span className="ov-result-glyph">{glyph(item.icon)}</span><span className="ov-result-copy"><strong>{item.title}</strong><small>{item.detail}</small></span><ArrowRight size={15}/></button>) : <p className="ov-no-results">No matching commands or indexed media.</p>}
      </div><div className="ov-command-foot"><span><kbd>↑</kbd><kbd>↓</kbd> navigate</span><span><kbd>↵</kbd> open</span><span><kbd>Esc</kbd> close</span></div>
    </section>
  </div>;
}

export function MediaInsights({ files, onFilter, onOpen, onCompare }: { files: Media[]; onFilter: (kind: 'all'|'photo'|'video'|'audio'|'favorites') => void; onOpen: (file: Media) => void; onCompare: () => void }) {
  const summary = useMemo(() => ({photos: files.filter(f=>f.kind==='photo').length, videos: files.filter(f=>f.kind==='video').length, music: files.filter(f=>f.kind==='audio').length, bytes: files.reduce((total,f)=>total+f.size,0)}), [files]);
  const recent = useMemo(() => [...files].sort((a,b)=>(b.modified??0)-(a.modified??0)).slice(0,6), [files]);
  const formatBytes = (n: number) => n>=1073741824?`${(n/1073741824).toFixed(1)} GB`: `${(n/1048576).toFixed(0)} MB`;
  return <div className="ov-library-overview">
    <div className="ov-library-overview-head"><div><span className="ov-kicker">MEDIA SPACE / LIBRARY 2.0</span><h2>Your collection, beautifully organized.</h2><p>A quick look at your indexed media, with one-click access to your favorites and recent files.</p></div><span className="ov-library-total">{files.length.toLocaleString()}<small>indexed files</small></span></div>
    <div className="ov-stats">
      <button onClick={()=>onFilter('photo')}><FileImage size={21}/><strong>{summary.photos.toLocaleString()}</strong><span>Photos</span></button>
      <button onClick={()=>onFilter('video')}><Clapperboard size={21}/><strong>{summary.videos.toLocaleString()}</strong><span>Videos</span></button>
      <button onClick={()=>onFilter('audio')}><FileAudio size={21}/><strong>{summary.music.toLocaleString()}</strong><span>Music tracks</span></button>
      <button onClick={()=>onFilter('favorites')}><Heart size={21}/><strong>{formatBytes(summary.bytes)}</strong><span>Indexed size · Favorites ↗</span></button>
    </div>
    {recent.length > 0 && <div className="ov-recent"><div className="ov-recent-title"><strong>Recently modified</strong><div className="ov-recent-actions"><button onClick={onCompare} disabled={summary.photos<2}>Compare photos</button><button onClick={()=>onFilter('all')}>See all <ArrowRight size={13}/></button></div></div><div className="ov-recent-track">{recent.map(file=><button key={file.path} title={file.path} className="ov-recent-item" onClick={()=>onOpen(file)}><span className={`ov-mini-icon type-${file.kind}`}>{file.kind==='video'?<Clapperboard size={16}/>:file.kind==='photo'?<ImageIcon size={16}/>:<Music2 size={16}/>}</span><span><strong>{file.name}</strong><small>{file.modified ? new Date(file.modified*1000).toLocaleDateString() : file.extension.toUpperCase()}</small></span></button>)}</div></div>}
  </div>;
}

export function FileInspector({ file, onClose, onCopy, onOpen }: { file: Media; onClose: () => void; onCopy:(path:string)=>void; onOpen:(file:Media)=>void }) {
  const [probe, setProbe] = useState<{ streams?: Array<Record<string, unknown>>; format?: Record<string, unknown> } | null>(null);
  const [probeError, setProbeError] = useState('');
  useEffect(() => {
    let alive = true;
    setProbe(null); setProbeError('');
    invoke<{ streams?: Array<Record<string, unknown>>; format?: Record<string, unknown> }>('probe_local_media', { path: file.path })
      .then(info => { if (alive) setProbe(info); })
      .catch(error => { if (alive) setProbeError(String(error)); });
    return () => { alive = false; };
  }, [file.path]);
  const technical: Array<[string, string]> = [];
  if (probe) {
    const streams = probe.streams || [];
    const video = streams.find(stream => stream.codec_type === 'video');
    const audio = streams.find(stream => stream.codec_type === 'audio');
    const text = (v: unknown) => v === undefined || v === null ? '' : String(v);
    if (video) {
      if (video.codec_name) technical.push(['Video codec', text(video.codec_name).toUpperCase()]);
      if (video.width && video.height) technical.push(['Resolution', `${video.width} × ${video.height}`]);
      if (video.avg_frame_rate && video.avg_frame_rate !== '0/0') {
        const [a,b] = text(video.avg_frame_rate).split('/').map(Number);
        if (a && b) technical.push(['Frame rate', `${(a/b).toFixed(2)} FPS`]);
      }
    }
    if (audio) {
      if (audio.codec_name) technical.push(['Audio codec', text(audio.codec_name).toUpperCase()]);
      if (audio.sample_rate) technical.push(['Sample rate', `${audio.sample_rate} Hz`]);
      if (audio.channels) technical.push(['Audio channels', text(audio.channels)]);
    }
    if (probe.format?.duration) technical.push(['Duration', `${Number(probe.format.duration).toFixed(1)} s`]);
    // Expose available embedded tags, including camera metadata if the file contains it.
    const tags = [probe.format?.tags, video?.tags, audio?.tags].filter(value => value && typeof value === 'object') as Record<string, unknown>[];
    const wantedTags: Record<string, string> = { artist: 'Artist', album: 'Album', genre: 'Genre', date: 'Date', creation_time: 'Created', make: 'Camera make', model: 'Camera model', lens_model: 'Lens', exposure_time: 'Shutter', iso: 'ISO' };
    const seen = new Set<string>();
    for (const tagsSet of tags) for (const [key, value] of Object.entries(tagsSet)) {
      const canonical = key.toLowerCase().replace(/[ -]/g, '_');
      if (!wantedTags[canonical] || seen.has(canonical)) continue;
      technical.push([wantedTags[canonical], text(value).slice(0, 130)]);
      seen.add(canonical);
    }
  }
  const detail: Array<[string,string]> = [['Name',file.name],['Type',file.kind.toUpperCase()],['Format',file.extension.toUpperCase()],['Size',`${(file.size/1048576).toFixed(2)} MB`],['Last modified',file.modified?new Date(file.modified*1000).toLocaleString():'Not available'],['Location',file.path]];
  return <div className="ov-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><section className="ov-inspector" role="dialog" aria-modal="true" aria-label="Media information"><header><div><span className="ov-kicker">FILE INSPECTOR</span><h3>Media details</h3></div><button className="ov-icon-button" onClick={onClose} aria-label="Close inspector"><X size={18}/></button></header><div className="ov-inspector-preview">{file.kind==='photo'?<img src={convertFileSrc(file.path)} alt={file.name}/>:file.kind==='video'?<Clapperboard size={52}/>:<Music2 size={52}/>}</div><div className="ov-detail-grid">{[...detail, ...technical].map(([label,value])=><div key={label}><span>{label}</span><strong title={value}>{value}</strong></div>)}</div>{probeError && <p className="ov-probe-warning">Advanced details unavailable (FFprobe may not be installed).</p>}{!probeError && !probe && <p className="ov-probe-warning">Reading technical metadata…</p>}<div className="ov-dialog-actions"><button onClick={()=>onCopy(file.path)}><Copy size={16}/> Copy path</button><button onClick={()=>{onClose();onOpen(file);}}>Open file <ArrowRight size={15}/></button></div></section></div>;
}

/** Side-by-side inspection of two local photographs; source files are never changed. */
export function PhotoCompare({ photos, onClose }: { photos: Media[]; onClose: ()=>void }) {
  const [left,setLeft]=useState(0); const [right,setRight]=useState(Math.min(1,photos.length-1)); const [zoom,setZoom]=useState<'contain'|'cover'>('contain');
  const candidates=useMemo(()=>photos.slice(0,1500),[photos]);
  if (candidates.length<2) return null;
  return <div className="ov-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><section className="ov-comparison" role="dialog" aria-modal="true" aria-label="Compare two photos"><header><div><span className="ov-kicker">PHOTO LAB / COMPARE</span><h3>Compare photographs</h3><p>Side-by-side, without changing your originals.</p></div><button className="ov-icon-button" onClick={onClose} aria-label="Close comparison"><X size={18}/></button></header><div className="ov-comparison-controls"><label>Left photo <select value={left} onChange={e=>setLeft(Number(e.target.value))}>{candidates.map((file,i)=><option key={file.path} value={i}>{file.name}</option>)}</select></label><label>Right photo <select value={right} onChange={e=>setRight(Number(e.target.value))}>{candidates.map((file,i)=><option key={file.path} value={i}>{file.name}</option>)}</select></label><button onClick={()=>setZoom(mode=>mode==='contain'?'cover':'contain')}>{zoom==='contain'?'Fill frames':'Fit images'} <ChevronDown size={13}/></button></div><div className="ov-comparison-panes">{[candidates[left],candidates[right]].map((file,i)=><figure key={`${i}-${file.path}`}><img src={convertFileSrc(file.path)} style={{objectFit:zoom}} alt={file.name}/><figcaption>{file.name}</figcaption></figure>)}</div><footer><Check size={15}/> Read-only comparison · First 1,500 photos available for selection</footer></section></div>;
}
