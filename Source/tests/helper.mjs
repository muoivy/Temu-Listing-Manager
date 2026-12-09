import fs from 'node:fs';
import path from 'node:path';
import {loadTypeScript} from '../scripts/tooling/typescript.mjs';
const ts=loadTypeScript();
const cache=new Map();
export function loadTs(file){
  file=path.resolve(file.endsWith('.ts')?file:`${file}.ts`);
  if(cache.has(file))return cache.get(file).exports;
  const mod={exports:{}};cache.set(file,mod);
  const content=fs.readFileSync(file,'utf8');
  const js=ts.transpileModule(content,{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const localRequire=spec=>{if(!spec.startsWith('.'))throw Error(`Unsupported import ${spec}`);return loadTs(path.resolve(path.dirname(file),spec));};
  new Function('require','module','exports',js+'\n//# sourceURL='+file)(localRequire,mod,mod.exports);
  return mod.exports;
}
