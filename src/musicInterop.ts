/** Local-only playlist and lyrics helpers shared by the desktop music UI. */
export type InteropTrack = {name:string;path:string;kind:'photo'|'video'|'audio'|'other';extension:string;size:number};
export type LrcLine = {time:number;lyric:string};
export function parseTimestampedLyrics(text:string):LrcLine[]{
  const lines:LrcLine[]=[];
  for(const line of text.split(/\r?\n/).slice(0,5000)){
    const lyric=line.replace(/\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/g,'').trim();
    for(const match of line.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)){
      const time=Number(match[1])*60+Number(match[2])+Number('0.'+(match[3]||'0').padEnd(3,'0'));
      if(Number.isFinite(time))lines.push({time,lyric});
    }
  }
  return lines.sort((a,b)=>a.time-b.time);
}
function normalizePath(value:string){return value.trim().replace(/^file:\/\/+/, '').replace(/\\/g,'/').toLowerCase();}
export function resolveM3U(text:string,tracks:InteropTrack[]):InteropTrack[]{
  const byPath=new Map(tracks.filter(x=>x.kind==='audio').map(t=>[normalizePath(t.path),t]));
  const byName=new Map<string,InteropTrack[]>();
  for(const t of tracks.filter(x=>x.kind==='audio')){
    const name=t.name.toLowerCase();byName.set(name,[...(byName.get(name)||[]),t]);
  }
  const selected=new Map<string,InteropTrack>();
  for(const line of text.split(/\r?\n/).slice(0,10000)){
    const path=line.trim();if(!path||path.startsWith('#')||/^[a-z][a-z0-9+.-]*:\/\//i.test(path))continue;
    const normalized=normalizePath(path);
    const name=normalized.split('/').pop()||'';
    const exact=byPath.get(normalized);
    const candidates=byName.get(name)||[];
    const match=exact || (candidates.length===1?candidates[0]:undefined);
    if(match)selected.set(match.path,match);
  }
  return [...selected.values()];
}
