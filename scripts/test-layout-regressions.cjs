const fs=require('node:fs');
const assert=require('node:assert/strict');
const src=fs.readFileSync('src/App.tsx','utf8');
const css=fs.readFileSync('src/auralisPolish.css','utf8');
const entry=fs.readFileSync('src/main.tsx','utf8');
assert(entry.indexOf('import "./styles.css"') < entry.indexOf('import "./auralisPolish.css"'), 'Polish stylesheet must load after legacy CSS');
for (const snippet of [
 'createPortal(<div className={`app-shell auralis-modal-host',
 '<VideoPlayerModal file={videoPlayerFile}',
 '<PhotoViewerModal file={selectedMedia}',
 'import { createPortal } from "react-dom";',
]) assert(src.includes(snippet), `Missing overlay fix: ${snippet}`);
assert.equal((src.match(/createPortal\(<div className=\{`app-shell auralis-modal-host/g)||[]).length,2,'Both viewers must use root-level portals');
assert(!src.includes('scrollControlVisible'),'Back to top component must not be present');
for(const snippet of [
 '.app-shell.auralis-modal-host',
 '.photo-viewer-nav.next',
 '.video-player-controls',
 '.path-input-wrap > button',
 '.ov-nav-compact .brand-mark',
 '.video-timeline input[type="range"]',
]) assert(css.includes(snippet),`Missing layout contract: ${snippet}`);
assert.equal((css.match(/\{/g)||[]).length,(css.match(/\}/g)||[]).length,'Unbalanced CSS blocks');
console.log('UI layout regressions passed: modal portals, theme scope, compact logo, slim player, file actions, removed back-to-top.');
