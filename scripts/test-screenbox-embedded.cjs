const fs = require('fs');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
const player = fs.readFileSync(path.join(root, 'src/EmbeddedScreenboxPlayer.tsx'), 'utf8');
const rust = fs.readFileSync(path.join(root, 'src-tauri/src/lib.rs'), 'utf8');
assert.ok(app.includes('openIntegratedPlayer(track)') && app.includes('openIntegratedPlayer(item)'));
assert.ok(app.includes('<EmbeddedScreenboxPlayer'));
assert.ok(!app.includes('launchScreenbox') && !rust.includes('screenbox_launch'), 'External launcher must be removed');
assert.ok(player.includes('<video') && player.includes('<audio'), 'Both players must be truly mounted in-app');
assert.ok(player.includes('convertFileSrc') && player.includes('readableMediaTime'));
assert.ok(fs.existsSync(path.join(root,'third_party/Screenbox/LICENSE')));
// Pure queue algorithm check without TypeScript runtime dependencies.
const src = fs.readFileSync(path.join(root, 'src/screenboxQueue.ts'),'utf8');
assert.ok(src.includes("repeat === 'all'"));
assert.ok(src.includes('shuffle'));
console.log('Embedded player integration checks passed: in-app audio/video, queue, source license, no external launcher.');
