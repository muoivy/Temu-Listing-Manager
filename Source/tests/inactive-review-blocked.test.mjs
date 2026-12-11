import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {loadTs} from './helper.mjs';

const base=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {parseVisibleSellerStatus}=loadTs(path.join(base,'seller/operations-reader.ts'));
const {hasReviewBlockedReason,inactiveEditTarget,eligibleInactiveEditTargets}=
  loadTs(path.join(base,'seller/inactive-edit-policy.ts'));

const sellerRow=(goodsId,substatus='',skuId='101')=>({
  goodsId,skuIds:[skuId],productTitle:'Premium Pork Sausage',category:'Chicken Sausages',
  status:'Inactive',substatus,basePrice:'$16.89',priceApproved:true,priceOfferApply:false,
  quantity:'100',page:1,orderIndex:0
});

test('actual Temu status text Review blocked reason is parsed inside Inactive column, not title',()=>{
  for(const text of [
    'Inactive Review blocked reason New version updated 12/09/2026 04:46:30',
    'InactiveReview blocked reasonNew version updated',
    'Inactive\nReview   blocked\nreason\nNew version updated'
  ]){
    assert.equal(parseVisibleSellerStatus(text).substatus,'Review blocked reason');
    assert.equal(hasReviewBlockedReason(text),true);
  }
  assert.equal(parseVisibleSellerStatus('Inactive New version updated').substatus,'');
  assert.equal(hasReviewBlockedReason('Inactive New version updated'),false);
});

test('blocked Inactive row is never a listing target, despite Edit button and green base price',()=>{
  const row=sellerRow('610884923542761','Review blocked reason','158900905055006');
  const target=inactiveEditTarget(row,0);
  assert.equal(target.goodsId,row.goodsId);
  assert.equal(target.inactiveReviewChecked,true);
  assert.equal(target.eligible,false);
  assert.deepEqual(eligibleInactiveEditTargets([target]),[]);
  const normal=inactiveEditTarget(sellerRow('222','New version updated'),1);
  assert.equal(normal.eligible,true);
  assert.deepEqual(eligibleInactiveEditTargets([target,normal]).map(x=>x.goodsId),['222']);
});

test('a later blocked SKU of the same Goods ID disqualifies the entire SKU group',()=>{
  const first=inactiveEditTarget(sellerRow('333','','111'),0);
  const next=inactiveEditTarget(sellerRow('444','','222'),1);
  const blocked=inactiveEditTarget(sellerRow('333','Review blocked reason','333'),2);
  const last=inactiveEditTarget(sellerRow('555','','444'),3);
  const result=eligibleInactiveEditTargets([first,next,blocked,last]);
  assert.deepEqual(result.map(x=>x.goodsId),['444','555']);
  assert.deepEqual(result.map(x=>x.orderIndex),[1,3]);
});

test('duplicate unblocked SKU rows are queued once and stale saved targets cannot bypass the new check',()=>{
  const first=inactiveEditTarget(sellerRow('600','','101'),0);
  const duplicate=inactiveEditTarget(sellerRow('600','','102'),1);
  const stale={...inactiveEditTarget(sellerRow('700','','103'),2),inactiveReviewChecked:undefined};
  assert.deepEqual(eligibleInactiveEditTargets([first,duplicate,stale]).map(x=>x.goodsId),['600']);
});

test('Inactive restrictions are shared with Product Edit and Price Update',async()=>{
  const adapter=await readFile(new URL('../src/content/adapter.ts',import.meta.url),'utf8');
  const background=await readFile(new URL('../src/background/index.ts',import.meta.url),'utf8');
  const engine=await readFile(new URL('../src/background/engine.ts',import.meta.url),'utf8');
  assert.match(adapter,/case 'SCAN_TARGET_PAGE':[\s\S]*?inactiveEditTarget\(r,index\)/);
  assert.match(adapter,/case 'READ_SELLER_OP_PAGE': return/);
  assert.match(background,/eligibleInactiveEditTargets\(inactiveRows\)/);
  assert.match(background,/snapshot\?\.view==='Inactive' && snapshot\.targets\.some\(t=>/);
  assert.match(background,/t\.inactiveReviewChecked!==true/);
  assert.match(background,/typeof t\.inactivePriceOfferBlocked!=='boolean'/);
  const pricePlan=await readFile(new URL('../src/seller/price-update-plan.ts',import.meta.url),'utf8');
  assert.match(pricePlan,/inactiveRestrictionsByGoodsId/);
  assert.match(engine,/INACTIVE_EDIT_RESCAN_REQUIRED/);
});
