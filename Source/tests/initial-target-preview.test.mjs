import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {initialTargetPreviewRows,filterInitialTargetRows}=loadTs(path.join(root,'src/dashboard/initial-target-preview.ts'));
const source=fs.readFileSync(path.join(root,'src/seller/target-scanner.ts'),'utf8');
const product=(i,extras={})=>({goodsId:String(610000000000000+i),page:i<=25?1:2,orderIndex:i-1,
  eligible:i%4!==0,statusText:i%4!==0?'Product to be completed':'In process',approvedBasePrice:i%4!==0,
  ...extras});

test('Initial preview contains ONLY eligible Seller target Goods IDs in original page/order; no second queue',()=>{
  const targets=Array.from({length:52},(_,i)=>product(i+1));
  const before=JSON.stringify(targets);
  const rows=initialTargetPreviewRows(targets);
  assert.equal(rows.length,39);
  assert.deepEqual(rows.map(r=>r.goodsId),targets.filter(t=>t.eligible).map(t=>t.goodsId));
  assert.deepEqual(rows.map(r=>r.page),targets.filter(t=>t.eligible).map(t=>t.page));
  assert.deepEqual(rows.map(r=>r.orderIndex),targets.filter(t=>t.eligible).map(t=>t.orderIndex));
  assert(rows.every(r=>r.priceApproved && r.status==='Incomplete' && r.substatus==='Product to be completed'));
  assert.equal(JSON.stringify(targets),before,'preview adapter must not modify durable targets');
});

test('Initial preview reuses optional Seller title/SKU/category/price without relying on them for queue eligibility',()=>{
  const row=initialTargetPreviewRows([product(1,{productTitle:'Dog Food 12 oz',skuIds:['123456789'],category:'Dog Food',basePrice:'$99.00',quantity:'0'})])[0];
  assert.equal(row.productTitle,'Dog Food 12 oz');
  assert.equal(row.skuIds[0],'123456789');
  assert.equal(row.category,'Dog Food');
  assert.equal(row.basePrice,'$99.00');
  assert.equal(row.quantity,'0');
  assert.deepEqual(filterInitialTargetRows([row],'dog food'),[row]);
  assert.deepEqual(filterInitialTargetRows([row],'123456789'),[row]);
  assert.deepEqual(filterInitialTargetRows([row],'610000000000001'),[row]);
  assert.deepEqual(filterInitialTargetRows([row],'missing'),[]);
});

test('Older saved Seller scans without extra metadata still display Goods IDs and eligible status',()=>{
  const row=initialTargetPreviewRows([product(1)])[0];
  assert.equal(row.productTitle,'');assert.equal(row.category,'');
  assert.deepEqual(row.skuIds,[]);
  assert.equal(row.goodsId,'610000000000001');
  assert.equal(row.priceApproved,true);
  assert.equal(filterInitialTargetRows([row], '610000000000001').length,1);
});

test('Seller eligibility logic is unchanged; new row metadata extractor is display-only and error tolerant',()=>{
  assert.match(source,/const hasStatus=hasRequiredStatus\(row\)/);
  assert.match(source,/const priceEvidence=initialListingPriceEvidence\(row\)/);
  assert.match(source,/eligible:hasStatus&&approved/);
  assert.match(source,/display=recordFromRow\(row,goodsId,page,index\)/);
  assert.match(source,/try \{display=recordFromRow/);
  assert.match(source,/productTitle:display\?\.productTitle/);
});
