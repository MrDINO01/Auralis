const fs=require('fs'); const path=require('path');
const ts=require('typescript');
const root=path.resolve(__dirname,'..');
const files=fs.readdirSync(path.join(root,'src')).filter(f=>/\.(tsx?|jsx?)$/.test(f));
let errors=0;
for(const file of files){const filename=path.join(root,'src',file);const source=fs.readFileSync(filename,'utf8');const parsed=ts.createSourceFile(filename,source,ts.ScriptTarget.ES2020,true,file.endsWith('tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
 const diagnostics=parsed.parseDiagnostics||[];
 for(const d of diagnostics){console.error(`${file}:${parsed.getLineAndCharacterOfPosition(d.start||0).line+1} ${ts.flattenDiagnosticMessageText(d.messageText,' ')}`);errors++;}
}
if(errors)process.exit(1);
console.log(`Syntax verification passed for ${files.length} JS/TS files.`);
