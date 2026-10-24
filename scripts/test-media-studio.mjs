import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');
const rust=readFileSync(resolve(root,'src-tauri/src/lib.rs'),'utf8');
const tsx=readFileSync(resolve(root,'src/MediaStudio.tsx'),'utf8');
const analysis=readFileSync(resolve(root,'src/libraryAnalysis.ts'),'utf8');
const nova=readFileSync(resolve(root,'src/NovaHub.tsx'),'utf8');
const expected=['trim_video','resize_video','rotate_video','mute_video','extract_audio','gif','snapshot','contact_sheet','trim_audio','normalize_audio','waveform'];
for (const op of expected){
 assert.match(tsx,new RegExp(`id:'${op}'`),`${op} has no UI control`);
 assert.match(rust,new RegExp(`"${op}" if`),`${op} has no validated backend`);
}
assert.match(rust,/async fn process_media\(/);
assert.match(rust,/\n\s+process_media,\s*\n/,'command not registered in Tauri');
assert.match(rust,/"-nostdin"\.into\(\), "-n"\.into\(\)/,'FFmpeg must refuse overwrites');
assert.match(rust,/if output\.exists\(\)/,'must reject existing destination');
assert.match(rust,/if input == output/,'must reject same source/output');
assert.match(rust,/if !start\.is_finite\(\)/,'must validate time input');
assert.match(tsx,/save\(\{title:/,'must use Save dialog');
assert.match(nova,/tab==='videoedit'&&<MediaStudio/,'Video Studio must be accessible');
assert.match(nova,/tab==='audioedit'&&<MediaStudio/,'Audio Studio must be accessible');
assert.match(analysis,/Record<MediaEntry\['kind'\]/,'library media kind must use actual MediaEntry type');
assert.doesNotMatch(analysis,/Record<Media\['kind'\]/,'regression: undeclared Media type');
console.log(`Media Studio integration checks passed: ${expected.length} operations, source protection, routing and Beta 5 build fix.`);
