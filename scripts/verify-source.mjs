import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname, resolve, extname } from 'node:path';
const root = resolve(import.meta.dirname, '..');
const getJson = path => JSON.parse(readFileSync(join(root,path),'utf8'));
const pkg = getJson('package.json');
const lock = getJson('package-lock.json');
const tauri = getJson('src-tauri/tauri.conf.json');
const cargo = readFileSync(join(root,'src-tauri/Cargo.toml'),'utf8');
const version = pkg.version;
if (lock.version !== version || lock.packages[''].version !== version || tauri.version !== version || !cargo.includes(`version = "${version}"`)) throw new Error('Package, lockfile, Rust and Tauri versions do not match.');
for (const path of ['src/App.tsx','src/NovaHub.tsx','src/EchoMusicPanel.tsx','src/musicInterop.ts','src/auralisMaterial.css','src/auralisInteractions.ts','src/BooksHub.tsx','src/main.tsx','src-tauri/icons/icon.ico','src-tauri/icons/32x32.png','src-tauri/icons/128x128.png']) if (!existsSync(join(root,path))) throw new Error(`Missing required file: ${path}`);
const src = join(root,'src'); let checked = 0;
function checkDir(dir) {
 for (const entry of readdirSync(dir,{withFileTypes:true})) {
  const file = join(dir,entry.name);
  if (entry.isDirectory()) {checkDir(file);continue;}
  if (!/\.(tsx?|jsx?)$/.test(entry.name) || entry.name.endsWith('.d.ts')) continue;
  const text = readFileSync(file,'utf8');
  for (const [,spec] of text.matchAll(/(?:from\s*|import\s*\()\s*['"](\.[^'"]+)['"]/g)) {
    const target = resolve(dirname(file),spec);
    if (!['','.ts','.tsx','.js','.jsx','.json','.css'].some(s=>existsSync(target+s)) && !['index.ts','index.tsx','index.js'].some(s=>existsSync(join(target,s)))) throw new Error(`Unresolved local import ${spec} in ${file}`);
  }
  checked++;
 }
}
checkDir(src);
console.log(`Auralis ${version}: source preflight passed (${checked} JS/TS modules, version sync, icons and local imports).`);
