import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {loadTs} from './helper.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {initialQueueOverlayByGoodsId}=loadTs(path.join(root,'src/dashboard/initial-queue-overlay.ts'));
const mall='741070854014183',otherMall='741070854014177';
const target=id=>({goodsId:id,eligible:true,orderIndex:0,page:1,statusText:'Product to be completed',approvedBasePrice:true});
const makeItem=(goodsId,sourceOrder,status='Running',step='image')=>({
  key:`source:${sourceOrder}`,goodsId,sourceOrder,productName:`Nguồn ${sourceOrder}`,
  status,step,sourceKey:`source_${sourceOrder}`,submitAttempted:false,submitConfirmed:false
});
const makeState=(fields={})=>({
  sellerMallId:mall,items:[],skippedTargets:[],completionHistory:{},status:'Idle',revision:1,...fields
});

test('Overlay joins queue to exact Target Goods ID, not Seller row index or competitor source order',()=>{
  const targets=[target('610100000000001'),target('610100000000002'),target('610100000000003')];
  const items=[makeItem('610100000000003',0,'Running'),makeItem('610100000000001',2,'Success','done'),makeItem('',1,'Pending','preflight')];
  const targetsBefore=JSON.stringify(targets),state=makeState({items}),stateBefore=JSON.stringify(state);
  const overlays=initialQueueOverlayByGoodsId(targets,state,mall);
  assert.equal(overlays.get('610100000000003').item.sourceOrder,0);
  assert.equal(overlays.get('610100000000001').item.sourceOrder,2);
  assert.equal(overlays.get('610100000000001').item.status,'Success');
  assert.equal(overlays.has('610100000000002'),false,'Unassigned Pending source must not be attached by row index');
  assert.equal(JSON.stringify(targets),targetsBefore);
  assert.equal(JSON.stringify(state),stateBefore,'read-only overlay may not modify Queue state');
});
test('Real error and skipped target appear at only the matching Seller Goods ID',()=>{
  const item={...makeItem('610100000000001',0,'Error','submit'),error:{code:'SUBMIT_RESULT_UNKNOWN',message:'Result unknown',retryable:false}};
  const overlays=initialQueueOverlayByGoodsId([target('610100000000001'),target('610100000000002')],makeState({
    items:[item],skippedTargets:[{goodsId:'610100000000002',orderIndex:1,reason:'Pricing under assessment',skippedAt:new Date().toISOString()}]
  }),mall);
  assert.equal(overlays.get('610100000000001').kind,'assigned');
  assert.equal(overlays.get('610100000000001').item.error.code,'SUBMIT_RESULT_UNKNOWN');
  assert.equal(overlays.get('610100000000002').kind,'skipped');
});
test('Mall isolation blocks queue leakage when switching Seller shops, even on the same Tab ID',()=>{
  const targets=[target('610100000000001')];
  const state=makeState({items:[makeItem('610100000000001',0)]});
  assert.equal(initialQueueOverlayByGoodsId(targets,state,otherMall).size,0);
  assert.equal(initialQueueOverlayByGoodsId(targets,state,'').size,0);
});
test('Confirmed history survives Reset but is displayed only for same Mall (never marks a different shop)',()=>{
  const goodsId='610100000000001';
  const receipt={goodsId,completedAt:'2026-11-20T11:00:00Z',sellerMallId:mall,submittedTitle:'New title'};
  const state=makeState({items:[],sellerMallId:undefined,status:'Idle',completionHistory:{[goodsId]:receipt}});
  assert.equal(initialQueueOverlayByGoodsId([target(goodsId)],state,mall).get(goodsId).kind,'submitted-earlier');
  assert.equal(initialQueueOverlayByGoodsId([target(goodsId)],state,otherMall).size,0);
  const unverified=makeState({items:[],completionHistory:{[goodsId]:{...receipt,completedAt:'invalid'}}});
  assert.equal(initialQueueOverlayByGoodsId([target(goodsId)],unverified,mall).size,0);
});
test('Corrupt checkpoint assigning same Goods ID to two source products is shown as conflict',()=>{
  const goodsId='610100000000001';
  const state=makeState({items:[makeItem(goodsId,0),makeItem(goodsId,1,'Success','done')]});
  assert.equal(initialQueueOverlayByGoodsId([target(goodsId)],state,mall).get(goodsId).kind,'conflict');
});
test('Target marked skipped and assigned is a conflict, never blindly called Success',()=>{
  const goodsId='610100000000001';
  const state=makeState({items:[makeItem(goodsId,0,'Success','done')],skippedTargets:[{
    goodsId,orderIndex:0,reason:'Conflicting target',skippedAt:'2026-11-20T11:00:00Z'
  }]});
  assert.equal(initialQueueOverlayByGoodsId([target(goodsId)],state,mall).get(goodsId).kind,'conflict');
});
test('Noneligible or absent targets are not displayed as queue records',()=>{
  const targets=[{...target('610100000000001'),eligible:false},target('610100000000002')];
  const state=makeState({items:[makeItem('610100000000001',0),makeItem('610100000000099',1)]});
  assert.equal(initialQueueOverlayByGoodsId(targets,state,mall).size,0);
});
test('Dashboard uses ONE target table, Queue controls above it, and inline rows reflect checkpoint revision',async()=>{
  const read=file=>readFile(path.join(root,file),'utf8');
  const [html,js,css]=await Promise.all(['public/dashboard.html','src/dashboard/index.ts','src/dashboard/dashboard.css'].map(read));
  const ids=['queue-state','queue-note','start','pause','resume','retry','check-result','reset',
    'progress-bar','progress-label','step-label','step-delay','item-delay','save-delays','export-log'];
  for(const id of ids)assert.equal((html.match(new RegExp(`id="${id}"`,'g'))??[]).length,1,id);
  assert.equal((html.match(/id="seller-ops-rows"/g)??[]).length,1);
  assert.doesNotMatch(html,/id="queue-rows"|class="queue-table"/);
  const controls=html.indexOf('id="initial-listing-workspace"');
  const filters=html.indexOf('id="ops-filters"');
  const metrics=html.indexOf('id="ops-workflow-metrics"');
  const sellerTable=html.indexOf('id="seller-ops-rows"');
  assert(0<controls && controls<filters && filters<metrics && metrics<sellerTable,'Queue must be above one table');
  assert.match(js,/initialQueueOverlayByGoodsId\(initial\.targets,latest\.state,initial\.sellerMallId\)/);
  assert.match(js,/tr\.dataset\.goodsId=p\.goodsId/);
  assert.match(js,/item\.error\.code,item\.error\.message/);
  assert.match(js,/const revisionKey=JSON\.stringify\(/);
  assert.match(js,/revisionKey!==lastInlineQueueRevision/);
  assert.match(js,/renderSellerOperations\(\)/);
  assert.doesNotMatch(js,/\$<HTMLTableSectionElement>\('queue-rows'\)/);
  assert.match(css,/\.ops-row-queue\{/);
  assert.match(css,/\.ops-row-source\{/);
});
