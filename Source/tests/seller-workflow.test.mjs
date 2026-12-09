import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const dir=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {sellerWorkflowStage,workflowCounts,filterSellerWorkflow}=loadTs(path.join(dir,'seller/operations-workflow.ts'));
const row=(goodsId,skuId,extra={})=>({goodsId,skuIds:[skuId],productTitle:'Peppermint Hot Cocoa Mix',category:'Hot Cocoa',
 status:'Incomplete',substatus:'Product to be completed',basePrice:'$99.00',priceApproved:true,quantity:'0',page:1,orderIndex:0,...extra});
test('No confirmed receipt remains untracked, not falsely Category Ready or proven bait',()=>{
  const item=row('111','991',{categoryReadiness:{status:'not-listed',reason:'No confirmed receipt'}});
  assert.equal(sellerWorkflowStage(item,'category'),'untracked');
  assert.equal(sellerWorkflowStage(row('111','991',{categoryReadiness:{status:'ready',reason:'confirmed'}}),'category'),'category-ready');
  assert.equal(sellerWorkflowStage(row('111','991',{categoryReadiness:{status:'waiting',reason:'In process'}}),'category'),'initial-review');
});
test('Multi-variant Category status counts one Goods while Price and Stock counts each SKU',()=>{
  const rows=[row('111','1',{categoryReadiness:{status:'ready',reason:'x'}}),
    row('111','2',{categoryReadiness:{status:'ready',reason:'x'}}),
    row('222','1',{categoryReadiness:{status:'not-listed',reason:'x'}})];
  assert.deepEqual(workflowCounts(rows,'category'),{'category-ready':1,untracked:1});
  assert.deepEqual(workflowCounts(rows,'price'),{'price-green':3});
  assert.deepEqual(workflowCounts(rows,'stock'),{'stock-candidate':3});
});
test('Mixed SKU/category states need verification; unknown stock never auto-approved',()=>{
  const mixed=[row('123','a',{categoryReadiness:{status:'ready',reason:'x'}}),row('123','b',{categoryReadiness:{status:'waiting',reason:'x'}})];
  assert.deepEqual(workflowCounts(mixed,'category'),{'needs-verification':1});
  assert.equal(sellerWorkflowStage(row('123','a',{quantity:''}),'stock'),'stock-unknown-quantity');
  assert.equal(sellerWorkflowStage(row('123','a',{quantity:'2'}),'stock'),'stock-has-quantity');
  assert.equal(sellerWorkflowStage(row('123','a',{priceApproved:false}),'stock'),'stock-price-not-green');
  assert.equal(sellerWorkflowStage(row('123','a',{priceApproved:false}),'price'),'price-not-green');
});
test('Filters are scoped to the current read-only snapshot, search Goods and SKU exactly as text',()=>{
  const rows=[row('111','100'),row('111','200'),row('222','300')];
  assert.deepEqual(filterSellerWorkflow(rows,'stock','stock-candidate','200').map(p=>p.skuIds[0]),['200']);
  assert.equal(filterSellerWorkflow(rows,'stock','','missing').length,0);
  assert.equal(filterSellerWorkflow(rows,'stock','','hot cocoa').length,3);
});
