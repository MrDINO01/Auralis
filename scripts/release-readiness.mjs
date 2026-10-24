import {readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');
const lines=readFileSync(resolve(root,'V2-FEATURE-TRACKER.md'),'utf8').split(/\r?\n/);
const features=[];
for(const line of lines){
 const m=line.match(/^- \*\*(\d{3})\. ([^*]+)\*\* — (.*)$/);
 if(!m)continue;
 const status=/^Implemented\b/i.test(m[3])?'source-supported':/^Partial\b/i.test(m[3])?'partial':'planned';
 features.push({id:Number(m[1]),name:m[2].trim(),status,detail:m[3]});
}
if(features.length!==285||features.some((f,i)=>f.id!==i+1))throw Error(`Tracker must contain IDs 001–285 without gaps; found ${features.length}`);
const counts={sourceSupported:features.filter(x=>x.status==='source-supported').length,partial:features.filter(x=>x.status==='partial').length,planned:features.filter(x=>x.status==='planned').length};
const report={version:JSON.parse(readFileSync(resolve(root,'package.json'),'utf8')).version,counts,verifiedWindowsInstaller:false,verifiedRuntimeFeatures:0,features};
writeFileSync(resolve(root,'RELEASE-READINESS.json'),JSON.stringify(report,null,2)+'\n');
console.log(`Auralis feature audit: ${counts.sourceSupported} marked implemented in source, ${counts.partial} partial, ${counts.planned} planned. Windows QA not performed.`);
const strict=process.argv.includes('--stable');
if(strict&&(counts.partial||counts.planned||!report.verifiedWindowsInstaller)){
 console.error('BLOCKED: Cannot mark this package stable while 285 features are incomplete or Windows verification is missing.');process.exitCode=1;
}
