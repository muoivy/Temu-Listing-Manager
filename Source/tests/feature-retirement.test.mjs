import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=(file)=>fs.readFileSync(path.join(root,file),'utf8');

test('retired link lookup is absent from Dashboard controls, filters, CSS and background IPC',()=>{
  for(const file of ['public/dashboard.html','src/dashboard/index.ts','src/dashboard/dashboard.css','src/background/index.ts','src/shared/types.ts','src/library/filter-sort.ts'])
    assert.doesNotMatch(read(file),/teebiz|teebiz-login|source-filter|OPEN_TEEBIZ/i,file);
  const html=read('public/dashboard.html');
  assert.doesNotMatch(html,/<th>Link nguồn<\/th>/);
  assert.match(html,/<th>Giá Base đề xuất<\/th>/);
  assert.match(html,/colspan="7"/);
});

test('retired lookup bundle and dedicated permission are absent from release',()=>{
  const manifest=JSON.parse(read('dist/manifest.json'));
  assert.ok(![...(manifest.optional_host_permissions??[]),...(manifest.host_permissions??[])].some(x=>x.includes('teebiz')));
  assert.equal(fs.existsSync(path.join(root,'dist/teebiz.js')),false);
  assert.equal(fs.existsSync(path.join(root,'src/teebiz')),false);
  assert.ok(!read('dist/background.js').toLowerCase().includes('teebiz'));
  assert.ok(!read('dist/dashboard.js').toLowerCase().includes('teebiz'));
});
