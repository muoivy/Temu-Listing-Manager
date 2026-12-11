import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {loadTs} from './helper.mjs';

const reader=loadTs(new URL('../src/seller/operations-reader.ts',import.meta.url).pathname);
const policy=loadTs(new URL('../src/seller/inactive-edit-policy.ts',import.meta.url).pathname);

// DOM-like visible leaf elements, limited to the SAME Seller Base Price TD.
// The real Temu markup uses a DIV textButton... containing <span>Apply</span>.
function leaf(text,hidden=false){
  const style={display:hidden?'none':'block',visibility:'visible',opacity:'1'};
  return {textContent:text,isConnected:true,
    ownerDocument:{defaultView:{getComputedStyle:()=>style}},parentElement:null,
    getClientRects:()=>[{}],hasAttribute:()=>false,getAttribute:()=>null};
}
function priceRow(priceLabels=[],elsewhere=[]){
  const priceCell={textContent:'$50.00 $26.23 '+priceLabels.join(''),
    querySelectorAll:()=>priceLabels.map(text=>leaf(text))};
  const marker={closest:target=>target==='td'?priceCell:null};
  const outside={textContent:elsewhere.join(''),querySelectorAll:()=>elsewhere.map(text=>leaf(text))};
  const row={
    cells:[outside,priceCell],closest:()=>null,
    querySelector:selector=>selector==='[class*="supplyPrice-"]'?marker:null
  };
  return row;
}
function sellerRow(goodsId,priceOfferApply,sku='101',substatus='Out of stock'){
  return {goodsId,skuIds:[sku],productTitle:'X-Large Outdoor Dog House',category:'Dog Houses',
    status:'Inactive',substatus,basePrice:'$50.00',priceApproved:false,
    priceOfferApply,quantity:'0',page:1,orderIndex:0};
}

test('real Seller markup: price $50.00 and suggested $26.23 with a visible exact Apply is blocked',()=>{
  const row=priceRow(['Apply']);
  const hasOffer=reader.hasPendingBasePriceApply(row);
  assert.equal(hasOffer,true);
  const target=policy.inactiveEditTarget(sellerRow('610335167739615',hasOffer,'174843823691926'),0);
  assert.equal(target.inactivePriceOfferBlocked,true);
  assert.equal(target.eligible,false);
  assert.match(target.statusText,/Apply/);
  assert.deepEqual(policy.eligibleInactiveEditTargets([target]),[]);
});

test('normal Inactive row with price pencil but without Apply remains eligible regardless of green tick',()=>{
  const row=priceRow([]);
  const target=policy.inactiveEditTarget(sellerRow('777',reader.hasPendingBasePriceApply(row)),0);
  assert.equal(target.inactivePriceOfferBlocked,false);
  assert.equal(target.eligible,true);
  assert.deepEqual(policy.eligibleInactiveEditTargets([target]).map(x=>x.goodsId),['777']);
});

test('Apply elsewhere in the row or a longer word inside price is not a price offer',()=>{
  assert.equal(reader.hasPendingBasePriceApply(priceRow([],['Apply'])),false);
  assert.equal(reader.hasPendingBasePriceApply(priceRow(['Applied'])),false);
  assert.equal(reader.hasPendingBasePriceApply(priceRow(['Apply now'])),false);
  assert.equal(reader.hasPendingBasePriceApply(priceRow(['apply'])),false);
});

test('single SKU with a suggested Apply excludes every SKU of the Goods ID, even on later pages',()=>{
  const clean=policy.inactiveEditTarget(sellerRow('300',false,'101'),0);
  const another=policy.inactiveEditTarget(sellerRow('400',false,'201'),1);
  const blocked=policy.inactiveEditTarget(sellerRow('300',true,'102'),2);
  const other=policy.inactiveEditTarget(sellerRow('500',false,'301'),3);
  assert.deepEqual(policy.eligibleInactiveEditTargets([clean,another,blocked,other]).map(x=>x.goodsId),['400','500']);
});

test('Review blocked reason and Apply offer both disqualify an Inactive Goods ID',()=>{
  const blockedReview=policy.inactiveEditTarget(sellerRow('100',false,'101','Review blocked reason'),0);
  const blockedBoth=policy.inactiveEditTarget(sellerRow('200',true,'101','Review blocked reason'),1);
  const normal=policy.inactiveEditTarget(sellerRow('300',false,'101','New version updated'),2);
  assert.deepEqual(policy.eligibleInactiveEditTargets([blockedReview,blockedBoth,normal]).map(x=>x.goodsId),['300']);
});

test('older Inactive snapshot without explicit price-offer check cannot enter listing queue',async()=>{
  const old=policy.inactiveEditTarget(sellerRow('700',false),0);
  delete old.inactivePriceOfferBlocked;
  assert.deepEqual(policy.eligibleInactiveEditTargets([old]),[]);
  const background=await readFile(new URL('../src/background/index.ts',import.meta.url),'utf8');
  const engine=await readFile(new URL('../src/background/engine.ts',import.meta.url),'utf8');
  assert.match(background,/typeof t\.inactivePriceOfferBlocked!=='boolean'/);
  assert.match(engine,/typeof target\.inactivePriceOfferBlocked!=='boolean'/);
  assert.match(engine,/INACTIVE_EDIT_RESCAN_REQUIRED/);
});

test('new check is shared by Product Edit target construction and Price Update plan',async()=>{
  const adapter=await readFile(new URL('../src/content/adapter.ts',import.meta.url),'utf8');
  const readerCode=await readFile(new URL('../src/seller/operations-reader.ts',import.meta.url),'utf8');
  const pricePlan=await readFile(new URL('../src/seller/price-update-plan.ts',import.meta.url),'utf8');
  assert.match(adapter,/case 'SCAN_TARGET_PAGE':[\s\S]*?inactiveEditTarget\(r,index\)/);
  assert.match(readerCode,/priceOfferApply:hasPendingBasePriceApply\(row\)/);
  assert.match(pricePlan,/inactiveRestrictionsByGoodsId/);
});
