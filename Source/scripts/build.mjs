import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFile,writeFile,rm,mkdir,cp} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {loadTypeScript} from './tooling/typescript.mjs';
import {assertReleaseVersion} from './tooling/release-metadata.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const dist=path.join(root,'dist');
const ts=loadTypeScript();

/** Do not build a release whose public manifest and content-script handshake
 * have drifted to different versions. */
await assertReleaseVersion(root);

/** Minimal local-only bundler for this MV3 extension. No remote imports,
 * eval or external runtime dependencies are accepted. */
async function simpleBundle(entry) {
  const modules=new Map();

  async function visit(input) {
    const file=path.resolve(input);
    if(modules.has(file))return modules.get(file).id;
    const id=modules.size;
    const original=await readFile(file,'utf8');
    const result=ts.transpileModule(original,{
      fileName:file,
      reportDiagnostics:true,
      compilerOptions:{
        target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.CommonJS,
        verbatimModuleSyntax:false,
      },
    });
    const errors=(result.diagnostics??[]).filter(d=>d.category===ts.DiagnosticCategory.Error);
    if(errors.length)throw new Error(`${file}: TypeScript syntax/transpile error: ${errors.map(d=>ts.flattenDiagnosticMessageText(d.messageText,' ')).join(' | ')}`);
    const compiled=result.outputText;
    const dependencies={};
    modules.set(file,{id,code:compiled,deps:dependencies});
    for(const match of compiled.matchAll(/\brequire\(["']([^"']+)["']\)/g)) {
      const spec=match[1];
      if(!spec.startsWith('.'))throw new Error(`External runtime import ${spec} in ${file}`);
      dependencies[spec]=await visit(path.resolve(path.dirname(file),`${spec}.ts`));
    }
    return id;
  }

  const entryId=await visit(entry);
  const chunks=[...modules.values()].map(x=>`${JSON.stringify(x.id)}:function(require,module,exports){\n${x.code}\n}`);
  const map={};
  for(const {id,deps} of modules.values())map[id]=deps;
  return `/* Built locally from modular TypeScript; sources are in src/ */\n(()=>{\n'use strict';\nconst modules={${chunks.join(',\n')}};\nconst deps=${JSON.stringify(map)};\nconst cache={};\nfunction load(id){if(cache[id])return cache[id].exports;const m={exports:{}};cache[id]=m;modules[id]((s)=>{const dep=deps[id][s];if(dep===undefined)throw Error('Missing module '+s);return load(dep);},m,m.exports);return m.exports;}\nload(${entryId});\n})();\n`;
}

await rm(dist,{recursive:true,force:true});
await mkdir(dist,{recursive:true});
await cp(path.join(root,'public'),dist,{recursive:true});
await cp(path.join(root,'src/dashboard/dashboard.css'),path.join(dist,'dashboard.css'));
await cp(path.join(root,'src/pricing/pricing.css'),path.join(dist,'pricing.css'));
await cp(path.join(root,'src/source-research/source-research.css'),path.join(dist,'source-research.css'));
await cp(path.join(root,'src/dashboard/gallery-manager.css'),path.join(dist,'gallery-manager.css'));

const entries=[
  ['src/background/index.ts','background.js'],
  ['src/content/index.ts','content.js'],
  ['src/dashboard/index.ts','dashboard.js'],
  ['src/pricing/page.ts','pricing.js'],
  ['src/source-research/page.ts','source-research.js'],
  ['src/popup/index.ts','product-capture.js'],
];
for(const [source,name] of entries) {
  const output=path.join(dist,name);
  await writeFile(output,await simpleBundle(path.join(root,source)));
  const check=spawnSync(process.execPath,['--check',output],{encoding:'utf8'});
  if(check.status!==0)throw new Error(`${name}: ${check.stderr}`);
  const code=await readFile(output,'utf8');
  if(/\beval\s*\(|\bnew Function\s*\(/.test(code))
    throw new Error(`Dynamic code execution found in ${name}`);
}
console.log(`Built Temu Listing Manager v${(await assertReleaseVersion(root))} into dist/.`);
