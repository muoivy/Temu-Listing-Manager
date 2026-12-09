import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {loadTs} from './helper.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {categoryReadinessForRow,annotateSellerCategoryReadiness,readyCategoryGoodsIds,normalizedListingTitle}
  =loadTs(path.join(root,'src/seller/category-readiness.ts'));
const {confirmedReceiptInputs}=loadTs(path.join(root,'src/listings/history.ts'));
const MALL='741070853918431',OTHER_MALL='741070853918432';
const FULL_TITLE='Peppermint Hot Cocoa Mix - Rich Chocolate Mint Flavor for Cozy Winter Nights';
const receipt={key:`${MALL}:610722788546068`,sellerMallId:MALL,sourceGoodsId:'610722788546068',
  sourceKey:'1234567890001:610722788546068',targetGoodsId:'610804392907696',
  submittedAt:'2026-11-20T08:00:00.000Z',legacyImported:false,submittedTitle:FULL_TITLE};
const row={goodsId:receipt.targetGoodsId,skuIds:['160842230302945'],productTitle:FULL_TITLE,category:'Office Desks',
  status:'Incomplete',substatus:'Product to be completed',basePrice:'$99.00',priceApproved:true,quantity:'0',page:1,orderIndex:0};
const source={key:receipt.sourceKey,title:FULL_TITLE};
const readiness=(r=row,h=[receipt],s=[source])=>categoryReadinessForRow(r,MALL,h,s);
const snapshot=(products,operation='category',view='Incomplete')=>({operation,view,sellerMallId:MALL,
  mallIdVerified:false,tabId:42,windowId:12,capturedAt:new Date().toISOString(),
  pagesScanned:1,totalRows:products.length,products,complete:true});

test('Only a confirmed Initial Listing receipt with exact Target Goods + Mall, Seller-ready status and matching title can be Category Ready',()=>{
  const ready=readiness();
  assert.equal(ready.status,'ready');
  assert.equal(ready.sourceGoodsId,receipt.sourceGoodsId);
  assert.match(ready.reason,/matching Seller title/);
  assert.equal(normalizedListingTitle('Peppermint Hot Cocoa Mix – Rich Chocolate Mint Flavor'),
    normalizedListingTitle('peppermint hot cocoa mix - RICH Chocolate Mint Flavor'));
  assert.equal(readiness({...row,productTitle:'  Peppermint Hot Cocoa Mix — Rich Chocolate Mint Flavor for Cozy Winter Nights  '}).status,'ready');
});
test('Never mistake a pre-edit bait product for a completed Initial Listing, even if Seller Status and Base Price are identical',()=>{
  assert.equal(readiness(row,[]).status,'not-listed');
  assert.equal(readiness(row,[{...receipt,sellerMallId:OTHER_MALL}]).status,'not-listed');
  assert.equal(readiness(row,[{...receipt,targetGoodsId:'600000000001111'}]).status,'not-listed');
  assert.equal(readiness(row,[{...receipt,legacyImported:true}]).status,'not-listed');
  assert.equal(readiness(row,[{...receipt,legacyImported:undefined}]).status,'not-listed');
});
test('Confirmed Submit is not Temu approval: In process waits; wrong status or unapproved Base Price blocks',()=>{
  assert.equal(readiness({...row,substatus:'In process'}).status,'waiting');
  assert.equal(readiness({...row,substatus:'Under review'}).status,'verify');
  assert.equal(readiness({...row,status:'Inactive'}).status,'verify');
  assert.equal(readiness({...row,priceApproved:false}).status,'verify');
  assert.equal(readiness({...row,productTitle:'Old Office Desk Name'}).status,'verify');
});
test('Immutable submitted title wins over mutable Product Library; historical receipt can fall back to a surviving source title',()=>{
  assert.equal(readiness(row,[receipt],[{...source,title:'Research title updated later'}]).status,'ready');
  const old={...receipt,submittedTitle:undefined};
  assert.equal(readiness(row,[old],[source]).status,'ready');
  assert.equal(readiness(row,[old],[]).status,'verify');
  assert.equal(readiness({...row,productTitle:''}).status,'verify');
});
test('Conflicting target mappings are marked for manual verification instead of silently picking the first',()=>{
  const second={...receipt,sourceGoodsId:'600123456789',sourceKey:'other:source'};
  assert.equal(readiness(row,[receipt,second]).status,'verify');
});
test('Category gating is per Goods ID, not per SKU; readiness is never injected into Price or Stock snapshots',()=>{
  const variants=[row,{...row,skuIds:['160842230302946'],orderIndex:1},
    {...row,goodsId:'610804392939050',skuIds:['160842230302947'],orderIndex:2}];
  const annotated=annotateSellerCategoryReadiness(snapshot(variants),[receipt],[source]);
  assert.equal(annotated.products[0].categoryReadiness.status,'ready');
  assert.equal(annotated.products[1].categoryReadiness.status,'ready');
  assert.equal(annotated.products[2].categoryReadiness.status,'not-listed');
  assert.deepEqual(readyCategoryGoodsIds(annotated.products),[receipt.targetGoodsId]);
  const inconsistent={...annotated,products:[annotated.products[0],{
    ...annotated.products[1],categoryReadiness:{status:'waiting',reason:'In process'}
  }]};
  assert.deepEqual(readyCategoryGoodsIds(inconsistent.products),[]);
  const partial=annotateSellerCategoryReadiness(snapshot([
    row,{...row,skuIds:['222'],priceApproved:false,orderIndex:1}
  ]),[receipt],[source]);
  assert.deepEqual(partial.products.map(p=>p.categoryReadiness.status),['verify','verify']);
  const mixed=annotateSellerCategoryReadiness(snapshot([
    row,{...row,skuIds:['333'],substatus:'In process',orderIndex:1}
  ]),[receipt],[source]);
  assert.deepEqual(mixed.products.map(p=>p.categoryReadiness.status),['verify','verify']);
  assert.strictEqual(annotateSellerCategoryReadiness(snapshot([row],'price','Inactive'),[receipt],[source]).products[0].categoryReadiness,undefined);
  assert.strictEqual(annotateSellerCategoryReadiness(snapshot([row],'stock','Inactive'),[receipt],[source]).products[0].categoryReadiness,undefined);
});
test('New confirmed CompletionRecord stores the submitted title for later Category recognition without the Product Library',()=>{
  const input=confirmedReceiptInputs([],{[receipt.targetGoodsId]:{
    goodsId:receipt.targetGoodsId,sourceKey:receipt.sourceKey,completedAt:receipt.submittedAt,
    sellerMallId:MALL,submittedTitle:FULL_TITLE
  }});
  assert.equal(input.length,1);
  assert.equal(input[0].submittedTitle,FULL_TITLE);
  assert.equal(categoryReadinessForRow(row,MALL,[{...input[0],key:'receipt'}],[]).status,'ready');
});
test('Dashboard clamps Seller titles to two lines and exposes all workflow stages',async()=>{
  const [css,html,dashboard,background]=await Promise.all([
    'src/dashboard/dashboard.css','public/dashboard.html','src/dashboard/index.ts','src/background/index.ts'
  ].map(file=>readFile(path.join(root,file),'utf8')));
  assert.match(css,/\.ops-product-title\{[^}]*-webkit-line-clamp:2/);
  assert.match(css,/\.ops-product-title\{[^}]*overflow:hidden/);
  assert.match(html,/id="ops-stage-filter"/);
  assert.match(dashboard,/SELLER_WORKFLOW_OPTIONS/);
  assert.match(dashboard,/filterSellerWorkflow/);
  assert.match(background,/reconcileProductReceipts\(\)/);
  assert.match(background,/annotateSellerCategoryReadiness\(snapshot,receipts,sourceProducts\)/);
  assert.match(html,/id="initial-listing-workspace"/);
  assert.doesNotMatch(html,/id="initial-listing-panel"/);
});
