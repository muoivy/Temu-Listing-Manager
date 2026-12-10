import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {sellerWorkflowStage,workflowCounts,filterSellerWorkflow}=loadTs(path.join(root,'seller/operations-workflow.ts'));
const row=(goodsId,skuId,extra={})=>({goodsId,skuIds:[skuId],productTitle:'Peppermint Hot Cocoa Mix',category:'Hot Cocoa',
 status:'Inactive',substatus:'',basePrice:'$99.00',priceApproved:true,quantity:'0',page:1,orderIndex:0,...extra});
test('Price read-only stages use only Base Price approval, not category/quantity state',()=>{
 assert.equal(sellerWorkflowStage(row('111','1')),'price-green');
 assert.equal(sellerWorkflowStage(row('222','2',{priceApproved:false})),'price-not-green');
 assert.equal(sellerWorkflowStage(row('333','3',{quantity:'unknown'})),'price-green');
});
test('Price preview counts SKU rows, not unique Goods IDs',()=>{
 const rows=[row('111','100'),row('111','200'),row('222','300',{priceApproved:false})];
 assert.deepEqual(workflowCounts(rows),{'price-green':2,'price-not-green':1});
 assert.deepEqual(filterSellerWorkflow(rows,'price-not-green','').map(p=>p.goodsId),['222']);
 assert.deepEqual(filterSellerWorkflow(rows,'','200').map(p=>p.skuIds[0]),['200']);
 assert.deepEqual(filterSellerWorkflow(rows,'','hot cocoa').length,3);
});
