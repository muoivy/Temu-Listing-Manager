import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {DEFAULT_LIBRARY_FILTERS,filterLibraryProducts,sortLibraryProducts,readOptionalNumber}=loadTs(path.join(root,'src/library/filter-sort.ts'));
const dashboard=fs.readFileSync(path.join(root,'src/dashboard/index.ts'),'utf8');
const html=fs.readFileSync(path.join(root,'public/dashboard.html'),'utf8');
const background=fs.readFileSync(path.join(root,'src/background/index.ts'),'utf8');
const collector=fs.readFileSync(path.join(root,'public/collector.js'),'utf8');
const product=(id,mall,rank,sold,price,source=false)=>({
  key:`${mall}:${id}`, mallId:mall,shopName:`Shop ${mall}`,sourceGoodsId:String(id),
  title:`Sample Item ${id}`,rank,sold,soldText:sold>0?`${sold} sold`:'',price,
  scannedAt:'2026-11-19T08:00:00.000Z',productUrl:'https://www.temu.com/goods.html?goods_id='+id,
  imageUrl:'https://img.kwcdn.com/sample.png'
});
const list=[product(101,'1',1,0,null),product(102,'1',2,12,19.33,true),product(103,'1',3,200,52.99),product(104,'1',4,3,25,true),product(105,'2',1,35,12)];
const ids=rows=>rows.map(x=>x.sourceGoodsId);
const f=overrides=>({...DEFAULT_LIBRARY_FILTERS,...overrides});
const submit=new Set(['102']);

test('Has Sold and No Sold shown are distinct, and missing Sold remains in full Catalog',()=>{
  assert.equal(filterLibraryProducts(list,f({sold:'all'}),submit).length,5);
  assert.deepEqual(ids(filterLibraryProducts(list,f({sold:'has_sold'}),submit)),['103','105','102','104']);
  assert.deepEqual(ids(filterLibraryProducts(list,f({sold:'no_sold'}),submit)),['101']);
  assert.deepEqual(ids(filterLibraryProducts(list,f({minimumSold:13}),submit)),['103','105']);
});
test('numeric sold threshold, price range and missing prices never create guessed values',()=>{
  assert.deepEqual(ids(filterLibraryProducts(list,f({minimumSold:12,maximumPrice:25}),submit)),['105','102']);
  assert.deepEqual(ids(filterLibraryProducts(list,f({minimumPrice:20,maximumPrice:54,sort:'price_asc'}),submit)),['104','103']);
  assert.equal(readOptionalNumber(''),null);
  assert.equal(readOptionalNumber('banana'),null);
  assert.equal(readOptionalNumber('-4'),null);
  assert.equal(readOptionalNumber('0'),0);
});
test('Per-Mall Submitted filters preserve the original Library and do not depend on link lookup',()=>{
  assert.deepEqual(ids(filterLibraryProducts(list,f({listing:'submitted'}),submit)),['102']);
  assert.deepEqual(ids(filterLibraryProducts(list,f({listing:'available'}),submit)),['103','105','104','101']);
  assert.deepEqual(ids(filterLibraryProducts(list,f({shopId:'2',minimumSold:1}),submit)),['105']);
  assert.equal(list[0].sold,0);
});
test('all sort modes have stable tie-breaks and do not mutate inputs',()=>{
  assert.deepEqual(ids(sortLibraryProducts(list,'sold_desc')),['103','105','102','104','101']);
  assert.deepEqual(ids(sortLibraryProducts(list,'sold_asc')),['101','104','102','105','103']);
  assert.deepEqual(ids(sortLibraryProducts(list,'price_asc')),['105','102','104','103','101']);
  assert.deepEqual(ids(sortLibraryProducts(list,'price_desc')),['103','104','102','105','101']);
  assert.deepEqual(ids(sortLibraryProducts(list,'shop_order')),['101','102','103','104','105']);
  assert.deepEqual(ids(list),['101','102','103','104','105']);
});
test('only one scanner button and no unused Top N buttons or Sold-only scan paths',()=>{
  assert.match(html,/id="scan-all"/);
  assert.doesNotMatch(html,/id="scan"|id="select-10"|id="select-20"|id="select-50"/);
  assert.match(html,/id="sold-filter"/);
  assert.match(html,/id="minimum-sold"/);
  assert.match(html,/id="minimum-price"/);
  assert.match(html,/id="maximum-price"/);
  assert.doesNotMatch(html,/id="source-filter"/);
  assert.match(html,/id="listing-filter"/);
  assert.match(html,/id="reset-filters"/);
  assert.match(dashboard,/filterLibraryProducts\(allProducts,filters,submittedIds\)/);
  assert.doesNotMatch(dashboard,/select-10|select-20|select-50|startResearchScan\('top_sales'\)/);
  assert.doesNotMatch(collector,/detectTopSales|const allItems = mode/);
  assert.match(background,/case 'SCAN_SHOP':return scanShop\(command.tabId\)/);
});
test('queue snapshots order sent from current Sort By, independent of hidden selections',()=>{
  assert.match(dashboard,/const selected=sortLibraryProducts\(allProducts.filter\(p=>chosen.has\(p.key\)\),currentFilters\(\)\.sort\)/);
  assert.match(background,/const chosen=validateSelectionOrder\(selected as SourceProduct\[\]\)/);
  assert.match(background,/sourceOrder:index/);
  assert.match(dashboard,/for\(const row of rows\)selection.add\(row.key\)/);
});
