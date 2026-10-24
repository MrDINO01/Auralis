import { useMemo, useState } from 'react';
import { invoke, convertFileSrc } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import { Activity, AudioLines, CheckCircle2, Clapperboard, Download, Film, Image as ImageIcon, LoaderCircle, Scissors, Search, SlidersHorizontal, VolumeX, X } from 'lucide-react';
import './mediaStudio.css';

type Media = { name:string; path:string; kind:'photo'|'video'|'audio'|'other'; extension:string; size:number };
type Operation='trim_video'|'resize_video'|'rotate_video'|'mute_video'|'extract_audio'|'gif'|'snapshot'|'contact_sheet'|'trim_audio'|'normalize_audio'|'waveform';
type Preset={id:Operation;name:string;description:string;extension:'mp4'|'mp3'|'gif'|'png';requiresTime?:boolean;requiresDuration?:boolean;requiresWidth?:boolean};
const VIDEO:Preset[]=[
 {id:'trim_video',name:'Trim clip',description:'Export a selected section as a new MP4.',extension:'mp4',requiresTime:true,requiresDuration:true},
 {id:'resize_video',name:'Resize video',description:'Create a smaller or larger H.264 MP4.',extension:'mp4',requiresWidth:true},
 {id:'rotate_video',name:'Rotate 90°',description:'Rotate the picture clockwise into a new MP4.',extension:'mp4'},
 {id:'mute_video',name:'Remove audio',description:'Keep the original picture track where compatible.',extension:'mp4'},
 {id:'extract_audio',name:'Extract MP3',description:'Save the soundtrack as a separate file.',extension:'mp3'},
 {id:'gif',name:'Create GIF',description:'Make a short looping animation (maximum 30 seconds).',extension:'gif',requiresTime:true,requiresDuration:true},
 {id:'snapshot',name:'Export video frame',description:'Save a PNG image from the chosen time.',extension:'png',requiresTime:true},
 {id:'contact_sheet',name:'Contact sheet',description:'Export a single PNG with a 4 × 3 thumbnail overview.',extension:'png'},
];
const AUDIO:Preset[]=[
 {id:'trim_audio',name:'Trim recording',description:'Save only the selected section as an MP3.',extension:'mp3',requiresTime:true,requiresDuration:true},
 {id:'normalize_audio',name:'Normalize loudness',description:'Create a new MP3 with FFmpeg loudness normalization.',extension:'mp3'},
 {id:'waveform',name:'Export waveform',description:'Save a waveform picture as a PNG.',extension:'png'},
];
type ExportRecord={source:string;output:string;operation:string;createdAt:number};
const HISTORY_KEY='auralis-studio-exports-v2';
function loadHistory():ExportRecord[]{try{const entries:unknown=JSON.parse(localStorage.getItem(HISTORY_KEY)||'[]');return Array.isArray(entries)?entries.filter((v):v is ExportRecord=>!!v&&typeof v.output==='string'&&typeof v.source==='string'&&typeof v.operation==='string'&&typeof v.createdAt==='number').slice(0,25):[];}catch{return [];}}
const clean=(s:string)=>s.replace(/\.[^.]+$/,'').replace(/[<>:"/\\|?*]/g,'_').slice(0,80);
const formatSize=(size:number)=>size<1048576?`${(size/1024).toFixed(0)} KB`:`${(size/1048576).toFixed(1)} MB`;

/** Each operation is fixed and validates its settings in both the UI and Rust backend.
 * Originals are read-only; FFmpeg is invoked without a shell and with -n (no overwrite).
 */
export default function MediaStudio({files,category}:{files:Media[];category:'video'|'audio'}){
 const candidates=useMemo(()=>files.filter(f=>f.kind===category),[files,category]);
 const operations=category==='video'?VIDEO:AUDIO;
 const [selected,setSelected]=useState('');const [query,setQuery]=useState('');
 const [operation,setOperation]=useState<Operation>(operations[0].id);
 const [start,setStart]=useState('0');const [duration,setDuration]=useState('15');const [width,setWidth]=useState('1280');
 const [busy,setBusy]=useState(false);const [status,setStatus]=useState('Choose a file and an operation.');
 const [lastOutput,setLastOutput]=useState('');
 const [history,setHistory]=useState(loadHistory);
 const file=candidates.find(f=>f.path===selected);
 const preset=operations.find(p=>p.id===operation)||operations[0];
 const results=useMemo(()=>{const term=query.trim().toLocaleLowerCase();return candidates.filter(f=>!term||`${f.name} ${f.path}`.toLocaleLowerCase().includes(term)).slice(0,80);},[candidates,query]);
 const startValue=Number(start), durationValue=Number(duration), widthValue=Number(width);
 const valid=!!file&&Number.isFinite(startValue)&&startValue>=0&&startValue<=86400&&Number.isFinite(durationValue)&&durationValue>=.1&&durationValue<=7200&&(!preset.requiresDuration||operation!=='gif'||durationValue<=30);
 const run=async()=>{
  if(!file||busy||!valid)return;
  const suggested=`${clean(file.name)}-${preset.id.replaceAll('_','-')}.${preset.extension}`;
  try{
   const path=await save({title:`Auralis Studio — ${preset.name}`,defaultPath:suggested,filters:[{name:`${preset.extension.toUpperCase()} file`,extensions:[preset.extension]}]});
   if(!path)return;
   setBusy(true);setStatus('Processing locally using FFmpeg…');setLastOutput('');
   const output=await invoke<string>('process_media',{inputPath:file.path,outputPath:path,operation:preset.id,startSeconds:startValue,durationSeconds:durationValue,targetWidth:widthValue});
   setLastOutput(output);setStatus(`Completed: ${output}`);
   setHistory(prev=>{const updated=[{source:file.path,output,operation:preset.id,createdAt:Date.now()},...prev].slice(0,25);try{localStorage.setItem(HISTORY_KEY,JSON.stringify(updated));}catch{/* history is optional */}return updated;});
  }catch(err){setStatus(`Could not finish: ${String(err)}`);}finally{setBusy(false);}
 };
 return <div className="media-studio-root">
   <section className="nova-panel"><div className="nova-panel-head"><div><span className="nova-eyebrow">AURALIS / LOCAL CREATIVE STUDIO</span><h3>{category==='video'?'Video Studio':'Audio Studio'}</h3></div>{category==='video'?<Clapperboard size={21}/>:<AudioLines size={21}/>}</div><p className="nova-muted">Edit and export locally through the bundled FFmpeg engine. The original media files are never overwritten. Every export requires choosing a new filename.</p></section>
   <div className="media-studio-grid">
    <section className="nova-panel media-studio-browser"><div className="nova-panel-head"><h3>Choose source</h3><Search size={18}/></div><label className="media-studio-search"><Search size={15}/><input aria-label="Search media files" placeholder="Find local media…" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button type="button" onClick={()=>setQuery('')} aria-label="Clear search"><X size={14}/></button>}</label><div className="media-studio-file-list">{results.map(item=><button type="button" key={item.path} className={item.path===selected?'selected':''} onClick={()=>setSelected(item.path)} title={item.path}>{item.kind==='video'?<Film size={17}/>:<AudioLines size={17}/>}<span><strong>{item.name}</strong><small>{item.extension.toUpperCase()} · {formatSize(item.size)}</small></span></button>)}{!results.length&&<p className="nova-muted">No matching indexed files. Add files to the media library first.</p>}</div></section>
    <section className="nova-panel media-studio-editor"><div className="nova-panel-head"><h3>Export tools</h3><SlidersHorizontal size={18}/></div>
      {file&&<div className="media-studio-preview">{category==='video'?<video key={file.path} src={convertFileSrc(file.path)} controls preload="metadata" playsInline/>:<audio key={file.path} src={convertFileSrc(file.path)} controls preload="metadata"/>}<p title={file.path}>{file.name}</p></div>}
      <div className="media-studio-options" role="group" aria-label="Export operation">{operations.map(item=><button key={item.id} type="button" aria-pressed={preset.id===item.id} className={preset.id===item.id?'selected':''} onClick={()=>{setOperation(item.id);setLastOutput('');}}>{item.id==='trim_video'||item.id==='trim_audio'?<Scissors size={16}/>:item.id==='mute_video'?<VolumeX size={16}/>:item.extension==='png'||item.extension==='gif'?<ImageIcon size={16}/>:<Activity size={16}/>}<span>{item.name}</span></button>)}</div>
      <p className="nova-muted">{preset.description}</p>
      {(preset.requiresTime||preset.requiresDuration||preset.requiresWidth)&&<div className="media-studio-fields">{preset.requiresTime&&<label>Start time (seconds)<input type="number" min="0" max="86400" step="0.1" value={start} onChange={e=>setStart(e.target.value)}/></label>}{preset.requiresDuration&&<label>Duration (seconds)<input type="number" min="0.1" max={operation==='gif'?'30':'7200'} step="0.1" value={duration} onChange={e=>setDuration(e.target.value)}/></label>}{preset.requiresWidth&&<label>Output width<select value={width} onChange={e=>setWidth(e.target.value)}>{[640,854,1280,1920,2560,3840].map(n=><option key={n} value={n}>{n} px</option>)}</select></label>}</div>}
      <div className="media-studio-actions"><button type="button" className="nova-primary" disabled={!valid||busy} onClick={()=>void run()}>{busy?<LoaderCircle size={16} className="spin"/>:<Download size={16}/>} {busy?'Working…':`Export new ${preset.extension.toUpperCase()}…`}</button>{lastOutput&&<CheckCircle2 size={20}/>}</div><p className="media-studio-status" role="status">{status}</p>{history.length>0&&<details className="media-studio-history"><summary>Recent exports ({history.length})</summary>{history.filter(item=>category==='video'?VIDEO.some(v=>v.id===item.operation):AUDIO.some(a=>a.id===item.operation)).slice(0,8).map(item=><div key={`${item.createdAt}:${item.output}`} title={item.output}><strong>{item.operation.replaceAll('_',' ')}</strong><span>{item.output}</span></div>)}</details>}<p className="nova-muted">Preview availability depends on WebView2 codecs. Export processing uses FFmpeg instead.</p>
    </section>
   </div>
 </div>;
}
