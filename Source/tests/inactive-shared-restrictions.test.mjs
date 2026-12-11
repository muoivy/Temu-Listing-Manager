import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {loadTs} from './helper.mjs';

const rules=loadTs(new URL('../src/seller/inactive-restrictions.ts',import.meta.url).pathname);
const listing=loadTs(new URL('../src/seller/inactive-edit-policy.ts',import.meta.url).pathname);
const {buildPriceUpdatePlan}=loadTs(new URL('../src/seller/price-update-plan.ts',import.meta.url).pathname);
const {DEFAULT_COMPETITOR_PRICING}=loadTs(new URL('../src/pricing/competitor.ts',import.meta.url).pathname);
const at='2026-12-11T00:00:00.000Z';
const title='3 Pack Rainbow Marshmallows, Colorful Mini Candy';
const source={key:'100:200',mallId:'100',sourceGoodsId:'200',title,price:32.85};
const receipt={key:'300:400',sellerMallId:'300',sourceGoodsId:'200',sourceKey:'100:200',targetGoodsId:'400',submittedAt:at,legacyImported:false,submittedTitle:title};
const row=(goodsId='400',extra={})=>({goodsId,skuIds:['500'],productTitle:title,status:'Inactive',substatus:'Out of stock',
  basePrice:'$99.00',priceApproved:true,priceOfferApply:false,quantity:'0',page:1,orderIndex:0,...extra});
const snapshot=products=>({operation:'price',view:'Inactive',sellerMallId:'300',mallIdVerified:true,tabId:12,windowId:1,
  capturedAt:at,pagesScanned:2,products,complete:true});
const plan=products=>buildPriceUpdatePlan(snapshot(products),[receipt],[source],DEFAULT_COMPETITOR_PRICING,[],Date.parse(at));

function assertSamePolicyOnOneRow(candidate,expectedPattern){
  const edit=listing.inactiveEditTarget(candidate,0);
  assert.equal(edit.eligible,false);
  assert.deepEqual(listing.eligibleInactiveEditTargets([edit]),[]);
  const price=plan([candidate]);
  assert.equal(price.items.length,1);
  assert.equal(price.items[0].status,'blocked');
  assert.match(price.items[0].reason,expectedPattern);
}

test('Both Inactive queues reject Review blocked reason even with a green Base price',()=>{
  assertSamePolicyOnOneRow(row('400',{substatus:'Review blocked reason',priceApproved:true}),/Review blocked reason/);
});

test('Both Inactive queues reject an unaccepted Base Price suggestion with Apply',()=>{
  assertSamePolicyOnOneRow(row('400',{priceOfferApply:true,priceApproved:true}),/Apply/);
});

test('Both queues reject an unverified Apply check instead of trusting old scan data',()=>{
  const stale=row();delete stale.priceOfferApply;
  const edit=listing.inactiveEditTarget(stale,0);
  assert.equal(edit.eligible,false);
  assert.deepEqual(listing.eligibleInactiveEditTargets([edit]),[]);
  const price=plan([stale]);
  assert.equal(price.items[0].status,'blocked');
  assert.match(price.items[0].reason,/quét lại/);
});

test('One blocked SKU on another page rejects the entire Goods ID in both queues',()=>{
  const first=row('400',{skuIds:['500'],page:1});
  const second=row('400',{skuIds:['501'],page:2,priceOfferApply:true});
  const all=[first,second];
  assert.deepEqual(listing.eligibleInactiveEditTargets(all.map(listing.inactiveEditTarget)),[]);
  const price=plan(all);
  assert.equal(price.items.length,2);
  assert.ok(price.items.every(item=>item.status==='blocked'));
  assert.ok(price.items.every(item=>/Apply/.test(item.reason)));
});

test('A normal Inactive row stays eligible for both workflows',()=>{
  const normal=row('400');
  assert.equal(listing.inactiveEditTarget(normal,0).eligible,true);
  assert.equal(plan([normal]).items[0].status,'ready');
  assert.equal(plan([normal]).inactiveRestrictionsVersion,rules.INACTIVE_RESTRICTIONS_VERSION);
});

test('The price planner and live price editor call the shared policy, old saved previews cannot start',async()=>{
  const [planSrc,editorSrc,serviceSrc]=await Promise.all([
    readFile(new URL('../src/seller/price-update-plan.ts',import.meta.url),'utf8'),
    readFile(new URL('../src/content/price-editor.ts',import.meta.url),'utf8'),
    readFile(new URL('../src/background/price-update-service.ts',import.meta.url),'utf8')
  ]);
  assert.match(planSrc,/inactiveRestrictionsByGoodsId\(snapshot\.products\)/);
  assert.match(editorSrc,/const restriction=inactiveRowRestriction\(record\)/);
  assert.match(serviceSrc,/plan\.inactiveRestrictionsVersion!==INACTIVE_RESTRICTIONS_VERSION/);
});

test('Dashboard never enables sending unverified price previews from older versions',()=>{
  const ui=loadTs(new URL('../src/dashboard/price-update-ui.ts',import.meta.url).pathname);
  const old=plan([row('400')]);
  delete old.inactiveRestrictionsVersion;
  const state={status:'Ready',plan:old,selectedIds:[],receipts:[]};
  assert.equal(ui.priceControlState(state,'300',new Set(old.items.map(i=>i.id))).start,false);
  assert.deepEqual([...ui.reconcilePriceSelection(state,'300','',new Set()).selected],[]);
});
