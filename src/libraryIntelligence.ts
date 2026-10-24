/** Pure, read-only operations for an indexed local media library. No file is changed. */
export type MediaEntry = { name:string; path:string; kind:'photo'|'video'|'audio'|'other'; extension:string; size:number; modified?:number|null };
export type MediaNote = { tags:string[]; rating:number; note:string; favorite?:boolean; flag?:'pick'|'reject'|'none'; color?:string };
export type FilterSpec = { text:string; kind:string; minRating:number; favoriteOnly:boolean; extension:string; from:string; to:string; minSizeMb:number; maxSizeMb:number; sort:'recent'|'oldest'|'name'|'largest'|'smallest' };
const DEFAULT:FilterSpec={text:'',kind:'all',minRating:0,favoriteOnly:false,extension:'',from:'',to:'',minSizeMb:0,maxSizeMb:0,sort:'recent'};
export const defaultFilter=()=>({...DEFAULT});
export function filterLibrary(entries:MediaEntry[],notes:Record<string,MediaNote>,filter:FilterSpec,limit=250):MediaEntry[]{
 const words=filter.text.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
 const start=filter.from?new Date(`${filter.from}T00:00:00`).getTime()/1000:0;
 const finish=filter.to?new Date(`${filter.to}T23:59:59`).getTime()/1000:Infinity;
 const min=Math.max(0,filter.minSizeMb)*1048576;
 const max=filter.maxSizeMb>0?filter.maxSizeMb*1048576:Infinity;
 const found=entries.filter(f=>{
   const note=notes[f.path];
   if(filter.kind!=='all'&&f.kind!==filter.kind) return false;
   if(filter.extension&&f.extension.toLowerCase().replace(/^\./,'')!==filter.extension.toLowerCase().replace(/^\./,'')) return false;
   if(filter.minRating>0&&(note?.rating||0)<filter.minRating) return false;
   if(filter.favoriteOnly&&!note?.favorite) return false;
   if(f.size<min||f.size>max) return false;
   if((filter.from||filter.to)&&(!f.modified||f.modified<start||f.modified>finish)) return false;
   const haystack=`${f.name} ${f.path} ${f.extension} ${(note?.tags||[]).join(' ')} ${note?.note||''}`.toLocaleLowerCase();
   return words.every(w=>haystack.includes(w));
 });
 const sort=filter.sort;
 found.sort((a,b)=>sort==='largest'?b.size-a.size:sort==='smallest'?a.size-b.size:sort==='oldest'?(a.modified||0)-(b.modified||0):sort==='name'?a.name.localeCompare(b.name):(b.modified||0)-(a.modified||0));
 return found.slice(0,Math.max(0,limit));
}
export type CandidateGroup={key:string;files:MediaEntry[];size:number};
/** Potential duplicates share byte length AND filename stem, not confirmed hashes. */
export function duplicateCandidates(entries:MediaEntry[],maxGroups=50):CandidateGroup[]{
 const buckets=new Map<string,MediaEntry[]>();
 for(const f of entries){if(f.size===0)continue;const stem=f.name.replace(/\.[^.]+$/,'').toLocaleLowerCase().replace(/\s*\(\d+\)$/,'').replace(/[-_ ]?copy(?:[-_ ]?\d+)?$/,'').trim();const key=`${f.size}:${stem}`;const bucket=buckets.get(key)||[];bucket.push(f);buckets.set(key,bucket);}
 return [...buckets].filter(([,files])=>files.length>1&&new Set(files.map(f=>f.path)).size>1).map(([key,files])=>({key,files,size:files[0].size})).sort((a,b)=>b.size*(b.files.length-1)-a.size*(a.files.length-1)).slice(0,maxGroups);
}
export type SessionGroup={key:string;date:string;kind:MediaEntry['kind'];files:MediaEntry[]};
/** Groups dated files into chronological sessions without editing or copying them. */
export function groupSessions(entries:MediaEntry[],maximum=35):SessionGroup[]{
 const sessions=new Map<string,SessionGroup>();
 for(const file of entries){if(!file.modified)continue;const date=new Date(file.modified*1000).toISOString().slice(0,10);const key=`${date}:${file.kind}`;let group=sessions.get(key);if(!group){group={key,date,kind:file.kind,files:[]};sessions.set(key,group);}group.files.push(file);}
 return [...sessions.values()].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,maximum);
}
export function escapeCsv(value:unknown):string{
 const safe=String(value??'').replace(/^\s*[=+@\-]/,m=>`'${m}`);return `"${safe.replace(/"/g,'""')}"`;
}
export function buildInventoryCsv(entries:MediaEntry[],notes:Record<string,MediaNote>):string{
 const lines=[['Filename','Type','Format','Size bytes','Modified UTC','Favorite','Rating','Tags','Notes','Path'].map(escapeCsv).join(',')];
 for(const f of entries){const note=notes[f.path];const date=f.modified?new Date(f.modified*1000).toISOString():'';lines.push([f.name,f.kind,f.extension,f.size,date,note?.favorite?'Yes':'No',note?.rating||0,(note?.tags||[]).join('; '),note?.note||'',f.path].map(escapeCsv).join(','));}
 return '\ufeff'+lines.join('\r\n');
}
