import { useMemo, useState } from 'react';
import { ArrowRight, BarChart3, Download, Film, HardDrive, Image as PhotoIcon, Music2, Search } from 'lucide-react';
import './insights.css';

type Media = { name: string; path: string; kind: 'photo' | 'video' | 'audio' | 'other'; extension: string; size: number; modified?: number | null };
type Kind = Media['kind'] | 'all';
import { summarizeLibrary } from './libraryAnalysis';

const money = (bytes: number) => bytes >= 1073741824 ? `${(bytes / 1073741824).toFixed(2)} GB` : bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : bytes >= 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${bytes} B`;
const csvEscape = (raw: unknown): string => {
  // Prevent formula execution in Excel when the user opens their exported inventory.
  const text = String(raw ?? '').replace(/^\s*([=+\-@])/, "'$&");
  return `"${text.replace(/"/g, '""')}"`;
};
const exportCsv = (files: Media[]) => {
  const header = ['Name', 'Type', 'Format', 'Size (bytes)', 'Last modified UTC', 'Full path'];
  const rows = [header.join(','), ...files.map(f => [f.name, f.kind, f.extension, f.size, f.modified ? new Date(f.modified * 1000).toISOString() : '', f.path].map(csvEscape).join(','))];
  const blob = new Blob(['\ufeff', rows.join('\r\n')], {type:'text/csv;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `auralis-media-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
};


const icon = (kind: Media['kind']) => kind==='photo'?<PhotoIcon size={17}/>:kind==='video'?<Film size={17}/>:kind==='audio'?<Music2 size={17}/>:<HardDrive size={17}/>;

export default function LibraryInsights({files, onOpen}: {files:Media[];onOpen:(file:Media)=>void}) {
  const [kind, setKind] = useState<Kind>('all');
  const [query, setQuery] = useState('');
  const summary = useMemo(()=>summarizeLibrary(files),[files]);
  const current = useMemo(()=>files.filter(f=>kind==='all'||f.kind===kind),[files,kind]);
  const shown = useMemo(()=>{
    const term=query.trim().toLocaleLowerCase();
    if(!term) return summary.largest.filter(f=>kind==='all'||f.kind===kind);
    // Cap visual output; a 10,000-file library should not create 10,000 DOM rows.
    return current.filter(f=>`${f.name} ${f.extension} ${f.path}`.toLocaleLowerCase().includes(term)).sort((a,b)=>b.size-a.size).slice(0,12);
  },[current,kind,query,summary.largest]);
  const maxSize=Math.max(summary.formats[0]?.bytes||0,1);
  return <div className="nova-insights">
    <div className="nova-panel nova-insights-intro">
      <div className="nova-panel-head"><div><span className="nova-eyebrow">LIBRARY / INSIGHTS</span><h3>Understand your collection</h3></div><BarChart3 size={22}/></div>
      <p className="nova-muted">A read-only view of the files you've already imported. Analyze formats and storage without rescanning your drive.</p>
      <div className="nova-insights-summary"><div><strong>{files.length.toLocaleString()}</strong><small>indexed files</small></div><div><strong>{money(summary.total)}</strong><small>total indexed size</small></div><div><strong>{summary.formats.length}</strong><small>largest file formats</small></div></div>
      <button className="nova-secondary" type="button" disabled={!files.length} onClick={()=>exportCsv(current)}><Download size={16}/> Export {kind==='all'?'library':kind} inventory (.csv)</button>
    </div>
    <div className="nova-two-columns">
      <section className="nova-panel">
        <div className="nova-panel-head"><div><span className="nova-eyebrow">STORAGE</span><h3>Media by category</h3></div><HardDrive size={19}/></div>
        <div className="nova-insights-kinds" role="group" aria-label="Filter media category">
          {(['all','photo','video','audio','other'] as const).map(k=><button key={k} type="button" className={kind===k?'active':''} aria-pressed={kind===k} onClick={()=>setKind(k)}>{k==='all'?'All':k==='photo'?'Photos':k==='video'?'Videos':k==='audio'?'Music':'Other'}</button>)}
        </div>
        {(['photo','video','audio','other'] as const).map(k=><div className="nova-storage-row" key={k}>
          <div><span>{k==='photo'?'Photos':k==='video'?'Videos':k==='audio'?'Music':'Other'} · {summary.byKind[k].count.toLocaleString()}</span><strong>{money(summary.byKind[k].bytes)}</strong></div>
          <div className="nova-storage-track"><div style={{width:`${summary.total?100*summary.byKind[k].bytes/summary.total:0}%`}}/></div>
        </div>)}
      </section>
      <section className="nova-panel">
        <div className="nova-panel-head"><div><span className="nova-eyebrow">FORMAT ANALYSIS</span><h3>What's using storage</h3></div><BarChart3 size={19}/></div>
        {summary.formats.length?summary.formats.map(f=><div className="nova-storage-row" key={f.extension}>
          <div><span>.{f.extension.toLowerCase()} · {f.files.toLocaleString()} files</span><strong>{money(f.bytes)}</strong></div>
          <div className="nova-storage-track"><div style={{width:`${100*f.bytes/maxSize}%`}}/></div>
        </div>):<div className="nova-empty">Import media to see your format breakdown.</div>}
      </section>
    </div>
    <section className="nova-panel">
      <div className="nova-panel-head"><div><span className="nova-eyebrow">LARGE FILES</span><h3>Find files quickly</h3></div><Search size={19}/></div>
      <label className="nova-insights-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search file names, extensions, or folders" aria-label="Search indexed media" /></label>
      {shown.length?<div className="nova-insights-files">{shown.map(f=><button type="button" key={f.path} onClick={()=>onOpen(f)} title={f.path}><span className="nova-insights-kind">{icon(f.kind)}</span><span className="nova-insights-filename"><strong>{f.name}</strong><small>{f.path}</small></span><span className="nova-insights-size">{money(f.size)}</span><ArrowRight size={15}/></button>)}</div>:<p className="nova-muted">No matching indexed files. Try a different search.</p>}
      <p className="nova-muted">Displays at most 12 items. Use Export to save the full inventory of the selected category.</p>
    </section>
  </div>;
}
