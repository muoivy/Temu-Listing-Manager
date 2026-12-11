import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=name=>readFile(new URL(`../${name}`,import.meta.url),'utf8');
test('Inactive editing uses the existing Editor queue',async()=>{
 const [html,ui,engine]=await Promise.all([read('public/dashboard.html'),read('src/dashboard/index.ts'),read('src/background/engine.ts')]);
 assert.match(html,/id="ops-inactive-edit"/);
 assert.match(ui,/openInitialListing\('Inactive'\)/);
 assert.match(ui,/send\(\{type:'SCAN_SELLER'.*view\}/);
 assert.equal((ui.match(/type:'CREATE_AND_START'/g)??[]).length,1);
 assert.match(engine,/draft\.targetView=command\.targetView/);
});
test('Inactive target scan excludes Review blocked reason without requiring Base approval',async()=>{
 const [adapter,engine,bg]=await Promise.all([read('src/content/adapter.ts'),read('src/background/engine.ts'),read('src/background/index.ts')]);
 assert.match(adapter,/readSellerOperationsPage\('Inactive'\)/);
 assert.match(adapter,/inactiveEditTarget\(r,index\)/);
 assert.match(adapter,/nextSellerOperationsPage\('Inactive'/);
 assert.match(engine,/this\.state\.targetView!=='Inactive' && !target\.approvedBasePrice/);
 assert.match(engine,/this\.state\.completionHistory\[current\.goodsId\]/);
 assert.match(bg,/const snapshot:TargetSnapshot=\{view,windowId/);
 assert.match(bg,/eligibleInactiveEditTargets\(inactiveRows\)/);
 assert.match(engine,/target\.inactiveReviewChecked!==true/);
});
