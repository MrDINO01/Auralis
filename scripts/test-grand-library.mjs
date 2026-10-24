import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const ts=require('typescript');
const compiled=ts.transpileModule(readFileSync(new URL('../src/libraryIntelligence.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2021,module:ts.ModuleKind.ESNext}}).outputText;
const {buildInventoryCsv,defaultFilter,duplicateCandidates,filterLibrary,groupSessions,escapeCsv}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const entries=[
 {name:'Holiday.jpg',path:'C:/trip/Holiday.jpg',kind:'photo',extension:'jpg',size:2048000,modified:1760000000},
 {name:'Holiday (1).jpg',path:'D:/backup/Holiday (1).jpg',kind:'photo',extension:'jpg',size:2048000,modified:1760000200},
 {name:'Fresh.jpg',path:'C:/trip/Fresh.jpg',kind:'photo',extension:'jpg',size:1200,modified:1760200000},
 {name:'=SUM(1+1).mp3',path:'C:/music/=SUM(1+1).mp3',kind:'audio',extension:'mp3',size:4000000,modified:1750000000},
 {name:'Concert.mp4',path:'C:/video/Concert.mp4',kind:'video',extension:'mp4',size:10000000,modified:1760000000},
];
const notes={'C:/trip/Holiday.jpg':{tags:['coast','family'],rating:5,note:'Sunset at sea',favorite:true}};
const all=filterLibrary(entries,notes,defaultFilter());assert.equal(all.length,5);
assert.equal(filterLibrary(entries,notes,{...defaultFilter(),kind:'photo'}).length,3);
assert.equal(filterLibrary(entries,notes,{...defaultFilter(),favoriteOnly:true}).length,1);
assert.equal(filterLibrary(entries,notes,{...defaultFilter(),minRating:5}).length,1);
assert.equal(filterLibrary(entries,notes,{...defaultFilter(),text:'sunset'}).length,1);
assert.equal(filterLibrary(entries,notes,{...defaultFilter(),text:'coast'}).length,1);
assert.equal(filterLibrary(entries,notes,{...defaultFilter(),extension:'mp4'}).length,1);
assert.equal(filterLibrary(entries,notes,{...defaultFilter(),minSizeMb:3}).length,2);
assert.equal(filterLibrary(entries,notes,{...defaultFilter(),maxSizeMb:0.01}).length,1);
assert.equal(filterLibrary(entries,notes,{...defaultFilter(),sort:'largest'})[0].name,'Concert.mp4');
const groups=duplicateCandidates(entries);assert.equal(groups.length,1);assert.equal(groups[0].files.length,2);
const sessions=groupSessions(entries);assert.ok(sessions.some(s=>s.kind==='photo'&&s.files.length===2));
assert.equal(escapeCsv('=SUM(1+1)'), '"\'=SUM(1+1)"');
const csv=buildInventoryCsv(entries,notes);assert.ok(csv.includes('"Sunset at sea"'));assert.ok(csv.includes('"\'=SUM(1+1).mp3"'));
const big=Array.from({length:20000},(_,i)=>({name:`Photo ${i}.jpg`,path:`C:/images/${i}.jpg`,kind:'photo',extension:'jpg',size:i+100,modified:1760000000+i}));
assert.equal(filterLibrary(big,{},defaultFilter()).length,250);
assert.equal(duplicateCandidates(big).length,0);
console.log('Passed grand library tests: search, favorites, rating, date, size, sorting, duplicate candidates, sessions, CSV injection handling, 20k-file index.');
