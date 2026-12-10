import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFile,access} from 'node:fs/promises';
import {assertReleaseVersion,CORE_SCRIPTS} from './tooling/release-metadata.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const version=await assertReleaseVersion(root);
const dist=path.join(root,'dist');
const manifest=JSON.parse(await readFile(path.join(dist,'manifest.json'),'utf8'));
if(manifest.version!==version)throw new Error(`Built manifest version ${manifest.version} != release ${version}`);
const required=[...CORE_SCRIPTS,'dashboard.html','dashboard.css','pricing.html','pricing.css','source-research.html','source-research.css','source-research.js',
  'product-capture.html','product-capture.css','product-capture.js','gallery-manager.css',
  ...Object.values(manifest.icons??{}),
  ...(manifest.content_scripts??[]).flatMap(item=>item.js??[]),
  manifest.background?.service_worker];
for(const file of new Set(required.filter(Boolean))){
  await access(path.join(dist,file)).catch(()=>{throw new Error(`Missing Chrome extension asset: ${file}`);});
}
for(const file of ['content.js','background.js']) {
  const content=await readFile(path.join(dist,file),'utf8');
  if(!content.includes(`APP_VERSION = '${version}'`) && !content.includes(`APP_VERSION = "${version}"`))
    throw new Error(`Stale adapter version in ${file}. Rebuild source.`);
}
console.log(`Release v${version} verified: MV3 manifest, all extension assets, and versioned adapter handshake.`);
