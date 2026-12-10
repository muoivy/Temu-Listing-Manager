import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {assertReleaseVersion,readReleaseMetadata} from '../scripts/tooling/release-metadata.mjs';
import {loadTypeScript} from '../scripts/tooling/typescript.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
test('Chrome Manifest, adapter handshake, package and both pages share one version',async()=>{
  const version=await assertReleaseVersion(root);
  assert.match(version,/^\d+\.\d+\.\d+$/);
  const release=await readReleaseMetadata(root);
  assert.equal(release.manifest.version,release.adapterVersion);
  assert.equal(release.pkg.version,release.manifest.version);
});
test('TypeScript can be resolved without machine-specific global paths',()=>{
  const ts=loadTypeScript();
  assert.equal(typeof ts.transpileModule,'function');
  const output=ts.transpileModule('export const count:number=3;',{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  }).outputText;
  assert.match(output,/count\s*=\s*3/);
});

test('version mismatch is rejected before producing an unsafe Chrome build',async()=>{
  const {mkdtemp,mkdir,writeFile,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const dir=await mkdtemp(path.join(tmpdir(),'temu-version-test-'));
  try {
    await mkdir(path.join(dir,'public'),{recursive:true});
    await mkdir(path.join(dir,'src/shared'),{recursive:true});
    await writeFile(path.join(dir,'package.json'),JSON.stringify({version:'1.0.0'}));
    await writeFile(path.join(dir,'public/manifest.json'),JSON.stringify({manifest_version:3,version:'1.0.0'}));
    await writeFile(path.join(dir,'src/shared/config.ts'),"export const APP_VERSION='0.3.4';\n");
    for(const file of ['dashboard.html','pricing.html'])
      await writeFile(path.join(dir,'public',file),'<span id="version">v1.0.0</span>');
    await writeFile(path.join(dir,'public/source-research.html'),'<span id="research-version">v1.0.0</span>');
    await assert.rejects(assertReleaseVersion(dir),/src\/shared\/config\.ts=0\.3\.4/);
  } finally {await rm(dir,{recursive:true,force:true});}
});
