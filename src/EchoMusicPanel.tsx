import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronRight, Disc3, Download, FileMusic, ListMusic, Music2, Play, Puzzle, Search, Upload } from 'lucide-react';
import './echoMusic.css';
import { parseTimestampedLyrics, resolveM3U, type InteropTrack as Track } from './musicInterop';

const STORE_KEY='auralis-echo-track-lyrics-v1';
const MAX_LRC=256*1024;
const MAX_PLAYLIST=1024*1024;
function loadLyrics():Record<string,string>{
  try{const raw=JSON.parse(localStorage.getItem(STORE_KEY)||'{}') as unknown;
    if(!raw||typeof raw!=='object'||Array.isArray(raw))return {};
    return Object.fromEntries(Object.entries(raw).filter((item):item is [string,string]=>typeof item[1]==='string').slice(0,2000));
  }catch{return {};}
}
function downloadFile(filename:string,value:string,mime='text/plain'){
  const url=URL.createObjectURL(new Blob([value],{type:mime}));
  const link=document.createElement('a');link.href=url;link.download=filename;link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),2000);
}
export default function EchoMusicPanel({files,activeTrackPath,getPlaybackTime,onPlay,onOpenExtensions}:{
  files:Track[];activeTrackPath:string|null;getPlaybackTime:()=>number;onPlay:(file:Track)=>void;onOpenExtensions:()=>void;
}){
  const [lyrics,setLyrics]=useState(loadLyrics);
  const [trackPath,setTrackPath]=useState<string|null>(activeTrackPath);
  const [position,setPosition]=useState(0);
  const [search,setSearch]=useState('');
  const [playlist,setPlaylist]=useState<Track[]>([]);
  const [message,setMessage]=useState('');
  const lrcRef=useRef<HTMLInputElement>(null);
  const playlistRef=useRef<HTMLInputElement>(null);
  useEffect(()=>{if(activeTrackPath)setTrackPath(activeTrackPath);},[activeTrackPath]);
  useEffect(()=>{if(!activeTrackPath)return;const id=window.setInterval(()=>setPosition(getPlaybackTime()),300);return()=>window.clearInterval(id);},[activeTrackPath,getPlaybackTime]);
  const selectedFile=files.find(f=>f.path===trackPath);
  const timedLyrics=useMemo(()=>parseTimestampedLyrics(lyrics[trackPath||'']||''),[lyrics,trackPath]);
  const currentLine=useMemo(()=>{let index=-1;for(let i=0;i<timedLyrics.length;i++){if(timedLyrics[i].time>position)break;index=i;}return index;},[timedLyrics,position]);
  const filtered=useMemo(()=>files.filter(f=>f.name.toLowerCase().includes(search.toLowerCase())).slice(0,40),[files,search]);
  const onLyricsImport=async(file?:File)=>{
    if(!file)return;
    try{if(file.size>MAX_LRC)throw new Error('Maximum lyrics size is 256 KB.');
      const text=await file.text();if(!parseTimestampedLyrics(text).length)throw new Error('No LRC timestamps found.');
      const path=trackPath||activeTrackPath;if(!path)throw new Error('Select a music track first.');
      setLyrics(old=>{const value={...old,[path]:text};try{localStorage.setItem(STORE_KEY,JSON.stringify(value));}catch{setMessage('Device storage is full.');}return value;});
      setMessage(`Lyrics linked to ${selectedFile?.name||'the selected track'}.`);
    }catch(e){setMessage(e instanceof Error?e.message:String(e));}
  };
  const onPlaylistImport=async(file?:File)=>{
    if(!file)return;
    try{if(file.size>MAX_PLAYLIST)throw new Error('Maximum playlist size is 1 MB.');
      const resolved=resolveM3U(await file.text(),files);setPlaylist(resolved);
      setMessage(resolved.length?`Matched ${resolved.length} local songs. Nothing was copied or downloaded.`:'No matches in your indexed local library.');
    }catch(e){setMessage(e instanceof Error?e.message:String(e));}
  };
  return <section className="echo-panel" aria-label="Echo-inspired music tools">
    <header className="echo-panel-header"><div className="echo-panel-title"><Disc3 size={21}/><div><strong>Echo-inspired Music</strong><small>Local-first lyrics and playlist interoperability</small></div></div><button type="button" className="echo-manage" onClick={onOpenExtensions}><Puzzle size={15}/> Manage modules <ChevronRight size={14}/></button></header>
    <div className="echo-columns">
      <div className="echo-pane"><div className="echo-pane-heading"><Music2 size={16}/><strong>Linked lyrics</strong></div>
        <div className="echo-search"><Search size={14}/><input aria-label="Filter songs for lyrics" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Find a track…"/></div>
        <div className="echo-track-picker" role="listbox" aria-label="Pick song for lyrics">{filtered.map(t=><button type="button" role="option" aria-selected={t.path===trackPath} key={t.path} onClick={()=>{setTrackPath(t.path);setMessage('');}} className={t.path===trackPath?'selected':''}><FileMusic size={14}/><span title={t.name}>{t.name}</span>{t.path===trackPath&&<Check size={13}/>}</button>)}</div>
        <input type="file" ref={lrcRef} hidden accept=".lrc,text/plain" onChange={e=>{void onLyricsImport(e.target.files?.[0]);e.target.value='';}}/>
        <div className="echo-actions"><button disabled={!trackPath} onClick={()=>lrcRef.current?.click()}><Upload size={15}/> Import .lrc</button>{trackPath&&lyrics[trackPath]&&<button onClick={()=>downloadFile('auralis-lyrics.lrc',lyrics[trackPath])}><Download size={15}/> Export</button>}</div>
        <div className="echo-lyrics-window" aria-live="off">{timedLyrics.length?timedLyrics.slice(Math.max(0,currentLine-2),Math.max(8,currentLine+6)).map((line,i)=><button type="button" key={line.time+'-'+i} className={line.time<=position&&(!timedLyrics.some(next=>next.time>line.time&&next.time<=position))?'current':''} onClick={()=>setPosition(line.time)}><span>{Math.floor(line.time/60)}:{String(Math.floor(line.time%60)).padStart(2,'0')}</span>{line.lyric||'♪'}</button>):<p>Select a track and import its own timestamped .lrc file. Lyrics follow the active player when that track is playing.</p>}</div>
      </div>
      <div className="echo-pane"><div className="echo-pane-heading"><ListMusic size={16}/><strong>Playlist exchange</strong></div>
        <p className="echo-muted">Import an M3U playlist to match songs already indexed in Auralis. Unsupported URLs are ignored; media files are never moved.</p>
        <input type="file" ref={playlistRef} hidden accept=".m3u,.m3u8,text/plain" onChange={e=>{void onPlaylistImport(e.target.files?.[0]);e.target.value='';}}/>
        <div className="echo-actions"><button onClick={()=>playlistRef.current?.click()}><Upload size={15}/> Import M3U</button><button disabled={!playlist.length&&!files.length} onClick={()=>downloadFile('auralis-music.m3u',['#EXTM3U',...(playlist.length?playlist:files).map(f=>f.path)].join('\n'))}><Download size={15}/> Export M3U</button></div>
        <div className="echo-playlist-items">{playlist.length?playlist.slice(0,35).map(f=><button key={f.path} onClick={()=>onPlay(f)} title={'Play '+f.name}><Play size={14}/><span>{f.name}</span></button>):<p className="echo-muted">Your imported playlist will appear here.</p>}</div>
        <p className="echo-muted echo-disclaimer">Echo Nightly's Kotlin runtime and third-party Echo plugins are <strong>not embedded</strong> in this Windows app. These are Auralis-native features inspired by its modular approach.</p>
      </div>
    </div>
    {message&&<p className="echo-status" role="status">{message}</p>}
  </section>;
}
