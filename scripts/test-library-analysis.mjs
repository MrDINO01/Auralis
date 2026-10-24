import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { strict as assert } from 'node:assert';
const require=createRequire(import.meta.url);
const ts=require('typescript');
const source=readFileSync(join(import.meta.dirname,'../src/libraryAnalysis.ts'),'utf8');
const transpiled=ts.transpileModule(source,{fileName:'libraryAnalysis.ts',compilerOptions:{target:ts.ScriptTarget.ES2021,module:ts.ModuleKind.CommonJS}}).outputText;
const module={exports:{}};
new Function('module','exports',transpiled)(module,module.exports);
const {summarizeLibrary}=module.exports;
const entries=[
  {name:'a.jpg',path:'A',kind:'photo',extension:'jpg',size:100,modified:0},
  {name:'b.jpg',path:'B',kind:'photo',extension:'jpg',size:200,modified:0},
  {name:'c.mp4',path:'C',kind:'video',extension:'mp4',size:300,modified:0},
  {name:'d.mp3',path:'D',kind:'audio',extension:'mp3',size:400,modified:0},
];
const copy=JSON.stringify(entries);
const result=summarizeLibrary(entries);
assert.equal(result.total,1000);
assert.deepEqual(result.byKind.photo,{count:2,bytes:300});
assert.equal(result.byKind.video.bytes,300);
assert.equal(result.byKind.audio.count,1);
assert.equal(result.formats.find(x=>x.extension==='JPG').files,2);
assert.equal(result.largest[0].name,'d.mp3');
assert.equal(result.largest.length,4);
assert.equal(JSON.stringify(entries),copy,'Must not mutate user file metadata');
const empty=summarizeLibrary([]);
assert.equal(empty.total,0);
assert.equal(empty.largest.length,0);
const large=Array.from({length:12500},(_,i)=>({name:`photo${i}.jpg`,path:`P${i}`,kind:'photo',extension:'jpg',size:i+1}));
const start=performance.now();
const benchmark=summarizeLibrary(large);
const elapsed=performance.now()-start;
assert.equal(benchmark.byKind.photo.count,12500);
assert.equal(benchmark.largest.length,12);
assert.equal(benchmark.largest[0].size,12500);
assert.equal(benchmark.largest[11].size,12489);
console.log(`Library analysis tests passed (12,500 simulated files in ${elapsed.toFixed(1)} ms; machine-dependent).`);
