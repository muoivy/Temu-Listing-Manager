import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helper.mjs';
const {buildPriceUpdatePlan,parseSellerBasePrice}=loadTs(new URL('../src/seller/price-update-plan.ts',import.meta.url).pathname);
const {DEFAULT_COMPETITOR_PRICING}=loadTs(new URL('../src/pricing/competitor.ts',import.meta.url).pathname);
const now=Date.parse('2026-12-04T03:00:00Z'),date=new Date(now).toISOString();
const title='Strawberry Fruit and Yogurt Snacks Value Pack, 20 Packs';
const source={key:'100:200',mallId:'100',sourceGoodsId:'200',title,price:32.85};
const receipt={key:'300:200',sellerMallId:'300',sourceGoodsId:'200',sourceKey:source.key,targetGoodsId:'400',submittedAt:date,legacyImported:false,submittedTitle:title};
const row={goodsId:'400',skuIds:['500'],productTitle:title,status:'Inactive',substatus:'',basePrice:'$99.00',priceApproved:true,priceOfferApply:false,page:1,orderIndex:0};
const snapshot=(rows=[row],extra={})=>({operation:'price',view:'Inactive',sellerMallId:'300',mallIdVerified:true,tabId:12,windowId:1,capturedAt:date,pagesScanned:1,products:structuredClone(rows),complete:true,...extra});
const plan=(rows=[row],receipts=[receipt],sources=[source],settings=DEFAULT_COMPETITOR_PRICING,history=[])=>buildPriceUpdatePlan(snapshot(rows),structuredClone(receipts),structuredClone(sources),settings,history,now);
const item=(...args)=>plan(...args).items[0];

test('joins by Seller Mall + target Goods ID to sourceKey and computes current library Base once',()=>{
  const p=plan();assert.equal(p.sellerMallId,'300');assert.equal(p.items.length,1);
  assert.deepEqual({...p.items[0],id:'ignored'},{id:'ignored',goodsId:'400',skuId:'500',skuIds:['500'],productTitle:title,oldBasePrice:99,newBasePrice:35.12,page:1,status:'ready',reason:'Đã khớp nguồn, shop và SKU; sẵn sàng gửi giá Base đề xuất.',step:'prepare',submitAttempted:false,confirmAttempted:false,sourceKey:'100:200',sourceGoodsId:'200',priceOrigin:'estimated'});
});
test('manual Base overrides automatic promotion calculation without another percent adjustment',()=>{
  const i=item([row],[receipt],[{...source,pricing:{manualBasePrice:29.24,updatedAt:date}}]);
  assert.equal(i.status,'ready');assert.equal(i.newBasePrice,29.24);assert.equal(i.priceOrigin,'manual');
});
test('same title, wrong Mall and legacy history never manufacture a mapping',()=>{
  for(const receipts of [[],[{...receipt,sellerMallId:'999'}],[{...receipt,legacyImported:true}],[{...receipt,legacyImported:undefined}]])assert.equal(item([row],receipts).status,'blocked');
  assert.match(item([row],[]).reason,/liên kết/);
});
test('conflicting target mappings, missing source and title mismatch stay blocked',()=>{
  assert.match(item([row],[receipt,{...receipt,sourceKey:'100:201',sourceGoodsId:'201'}]).reason,/nhiều liên kết/);
  assert.match(item([row],[receipt],[]).reason,/không còn/);
  assert.match(item([{...row,productTitle:'A different item'}]).reason,/Tên Seller/);
  assert.equal(item([row],[receipt],[{...source,title:'Updated research title'}]).status,'ready','immutable submitted title wins over later scan title');
});
test('one Goods with multiple SKU rows or multiple SKU IDs is blocked as an entire product',()=>{
  for(const rows of [[row,{...row,skuIds:['501']}],[{...row,skuIds:['500','501']}],[row,{...row}]]){
    for(const i of plan(rows).items){assert.equal(i.status,'blocked');assert.match(i.reason,/nhiều SKU/);}
  }
});
test('missing SKU, invalid old/new prices, non-Inactive and unapproved prices cannot run',()=>{
  for(const r of [{...row,skuIds:[]},{...row,basePrice:'$99.00 $45.00'},{...row,status:'Active'},{...row,priceApproved:false},{...row,substatus:'In process'}])assert.equal(item([r]).status,'blocked');
  assert.equal(item([row],[receipt],[{...source,price:null}]).status,'blocked');
  assert.equal(item([row],[receipt],[{...source,pricing:{manualBasePrice:0,updatedAt:date}}]).status,'blocked');
});
test('accepted pending request blocks re-submit even if the suggested Base changes',()=>{
  const r={sellerMallId:'300',goodsId:'400',skuId:'500',newBasePrice:35.12,oldBasePrice:99,recordedAt:date};
  assert.equal(item([row],[receipt],[source],DEFAULT_COMPETITOR_PRICING,[r]).status,'pending');
  assert.equal(item([row],[receipt],[source],{...DEFAULT_COMPETITOR_PRICING,promotionPercent:20},[r]).status,'pending');
  const effective={...row,basePrice:'$35.12'};
  assert.equal(item([effective],[receipt],[source],DEFAULT_COMPETITOR_PRICING,[r]).status,'unchanged');
  assert.equal(item([effective],[receipt],[source],{...DEFAULT_COMPETITOR_PRICING,promotionPercent:20},[r]).status,'ready');
});
test('malformed snapshots rejected and visible price parser accepts only one valid USD amount',()=>{
  for(const extra of [{operation:'unsupported'},{view:'Incomplete'},{complete:false},{mallIdVerified:false},{sellerMallId:'bad'},{tabId:0},{capturedAt:'invalid'}])assert.throws(()=>buildPriceUpdatePlan(snapshot([row],extra),[receipt],[source],DEFAULT_COMPETITOR_PRICING,[],now));
  assert.equal(parseSellerBasePrice('$1,234.56'),1234.56);
  for(const input of ['$0.00','99.00','$-1','$1.234','$99 $100','--'])assert.equal(parseSellerBasePrice(input),null);
});
