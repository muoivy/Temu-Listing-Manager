import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');

test('New name is consistent in Chrome Manifest, Dashboard, Pricing and collector',()=>{
  const manifest=JSON.parse(read('public/manifest.json'));
  assert.equal(manifest.name,'Temu Listing Manager');
  assert.equal(manifest.action.default_title,'Open Temu Listing Manager');
  for(const file of ['public/dashboard.html','public/pricing.html','public/collector.js']){
    assert.match(read(file),/Temu Listing Manager|Temu Listing <span>Manager<\/span>/);
    assert.doesNotMatch(read(file),/Temu Top Sales <span>Manager<\/span>|Temu Top Sales Listing Manager/);
  }
});

test('Existing database identity and Chrome permissions remain backwards-compatible',()=>{
  const config=read('src/shared/config.ts');
  const manifest=JSON.parse(read('public/manifest.json'));
  assert.match(config,/DB_NAME\s*=\s*['"]temu-top-sales-manager-v1['"]/);
  assert.match(config,/DB_VERSION\s*=\s*2/);
  assert.deepEqual(manifest.permissions,['storage','scripting','tabs']);
  assert.deepEqual(manifest.host_permissions,['https://seller.temu.com/*','https://temu.com/*','https://*.temu.com/*']);
});

test('Diagnostic identity is rebranded without changing log payload structure',()=>{
  const log=read('src/background/log.ts');
  assert.match(log,/app:'Temu Listing Manager'/);
  assert.match(log,/sellerMallId:state.sellerMallId/);
  assert.match(log,/batchId:state.batchId/);
});
