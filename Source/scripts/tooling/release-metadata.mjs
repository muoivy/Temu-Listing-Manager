import {readFile} from 'node:fs/promises';
import path from 'node:path';

export const VERSIONED_HTML=['public/dashboard.html','public/pricing.html','public/source-research.html'];
export const CORE_SCRIPTS=['background.js','collector.js','content.js','dashboard.js','pricing.js'];

export async function readReleaseMetadata(root) {
  const pkg=JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
  const manifest=JSON.parse(await readFile(path.join(root,'public/manifest.json'),'utf8'));
  const config=await readFile(path.join(root,'src/shared/config.ts'),'utf8');
  const match=config.match(/^export const APP_VERSION\s*=\s*['"]([^'"]+)['"];?\s*$/m);
  const html=await Promise.all(VERSIONED_HTML.map(async file=>({
    file,body:await readFile(path.join(root,file),'utf8')
  })));
  return {pkg,manifest,adapterVersion:match?.[1],html};
}

/** Prevent misleading builds: Chrome Manifest, adapter handshake, Dashboard and
 * package.json must ALWAYS report the same release version. */
export async function assertReleaseVersion(root) {
  const {pkg,manifest,adapterVersion,html}=await readReleaseMetadata(root);
  const version=pkg.version;
  if(typeof version!=='string'||!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version))
    throw new Error(`Invalid release semver: ${version}`);
  const sources={
    'public/manifest.json':manifest.version,
    'src/shared/config.ts':adapterVersion,
  };
  for(const {file,body} of html) {
    const id=file.endsWith('/source-research.html')?'research-version':'version';
    const pattern=new RegExp(`<span\\s+id=["']${id}["']>v([^<]+)<\\/span>`,'g');
    const matches=[...body.matchAll(pattern)];
    sources[file]=matches.length===1?matches[0][1]:undefined;
  }
  const mismatches=Object.entries(sources).filter(([,current])=>current!==version);
  if(mismatches.length)throw new Error(`Release version ${version} mismatch: ${mismatches.map(([file,value])=>`${file}=${value??'MISSING'}`).join(', ')}`);
  if(manifest.manifest_version!==3)throw new Error('Chrome Manifest V3 is required.');
  return version;
}
