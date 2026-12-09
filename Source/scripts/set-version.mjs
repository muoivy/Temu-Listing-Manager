import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFile,writeFile} from 'node:fs/promises';
import {VERSIONED_HTML,assertReleaseVersion} from './tooling/release-metadata.mjs';

const version=process.argv[2];
if(!version||!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
  console.error('Usage: npm run release:set-version -- 1.1.0');
  process.exitCode=1;
} else {
  const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
  for(const file of ['package.json','public/manifest.json']) {
    const full=path.join(root,file),json=JSON.parse(await readFile(full,'utf8'));
    json.version=version;
    await writeFile(full,JSON.stringify(json,null,2)+'\n');
  }
  const configFile=path.join(root,'src/shared/config.ts');
  const config=await readFile(configFile,'utf8');
  if(!/^export const APP_VERSION\s*=\s*['"][^'"]+['"];?\s*$/m.test(config))throw new Error('APP_VERSION declaration missing');
  await writeFile(configFile,config.replace(/^export const APP_VERSION\s*=\s*['"][^'"]+['"];?/m,`export const APP_VERSION='${version}';`));
  for(const file of VERSIONED_HTML){
    const full=path.join(root,file),html=await readFile(full,'utf8');
    const id=file.endsWith('/source-research.html')?'research-version':'version';
    const pattern=new RegExp(`(<span\\s+id=["']${id}["']>)v[^<]+(<\\/span>)`);
    if(!pattern.test(html))throw new Error(`Missing version indicator in ${file}`);
    await writeFile(full,html.replace(pattern,`$1v${version}$2`));
  }
  await assertReleaseVersion(root);
  console.log(`Set v${version}. Update CHANGELOG.md and README.md before release; then run npm run verify.`);
}
