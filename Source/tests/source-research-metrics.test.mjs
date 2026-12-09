import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const metrics=loadTs(path.join(root,'src/source-research/metrics.ts'));
const sorter=loadTs(path.join(root,'src/source-research/sort.ts'));
const amazon=loadTs(path.join(root,'src/source-research/amazon.ts'));
const walmart=loadTs(path.join(root,'src/source-research/walmart.ts'));
globalThis.location={href:'https://www.amazon.com/s?k=soup'};
class El {
  constructor(text='',attrs={}){this.textContent=text;this.attrs=attrs;this.one=new Map();this.many=new Map();}
  getAttribute(key){return this.attrs[key]??null;}
  querySelector(key){return this.one.get(key)??null;}
  querySelectorAll(key){return this.many.get(key)??[];}
  withOne(key,value){this.one.set(key,value);return this;}
  withMany(key,values){this.many.set(key,values);return this;}
}
function amazonCard({asin='B01COSHFG2',ratings='8,786 ratings',stars='4.6 out of 5 stars, rating details',bought='10K+ bought in past month'}={}){
  const review=new El()
    .withMany('[aria-label]',[new El('',{'aria-label':stars}),new El('',{'aria-label':ratings})])
    .withMany('span',bought?[new El(bought)]:[]);
  const titleArea=new El().withOne('a[href*="/dp/"] h2',new El('Chunky Soup, 18.8 oz Can',{'aria-label':'Chunky Soup, 18.8 oz Can'}))
    .withOne('.a-row.a-color-secondary h2',new El("Campbell's"));
  const price=new El().withMany('[data-csa-c-price-to-pay]',[new El('',{'data-csa-c-price-to-pay':'1.98'})]);
  return new El('',{'data-asin':asin})
    .withMany('img[alt]',[new El('',{alt:'Campbell soup'})])
    .withOne('[data-cy="title-recipe"]',titleArea)
    .withOne('[data-cy="price-recipe"]',price)
    .withOne('[data-cy="reviews-block"]',review);
}
function walmartCard({item='10321646',ratings='3921',stars='4.6 out of 5 Stars'}={}){
  const ratingContainer=new El(stars).withMany('.ld_Ec, [aria-label]',[new El(stars)]);
  return new El('',{'data-dca-id':item})
    .withOne('[data-automation-id="product-title"]',new El("Campbell's Chunky Steak & Potato Soup, 18.8 oz Can"))
    .withOne('[data-testid="unified-global-product-price-a11y-text"]',new El('Price Now $2.08 Was $2.48 11.1 ¢/oz'))
    .withOne('[data-testid="product-reviews"]',ratings===null?null:new El(ratings,{'data-value':ratings}))
    .withOne('[data-testid="product-ratings"]',ratingContainer);
}

test('precise count, compact K/M and bought-month labels are parsed without converting ratings into price',()=>{
  assert.equal(metrics.countFromLabel('8,786'),8786);
  assert.equal(metrics.countFromLabel('8.7K'),8700);
  assert.equal(metrics.countFromLabel('10K+'),10000);
  assert.equal(metrics.countFromLabel('1.5M+'),1500000);
  assert.equal(metrics.ratingCountFromLabel('8,786 ratings'),8786);
  assert.equal(metrics.ratingCountFromLabel('4.6 out of 5 stars, rating details'),null);
  assert.equal(metrics.ratingAverageFromLabel('4.6 out of 5 stars'),4.6);
  assert.deepEqual(metrics.boughtPastMonthFromLabel('10K+ bought in past month'),{label:'10K+ bought in past month',min:10000});
  assert.deepEqual(metrics.boughtPastMonthFromLabel('200+ bought in past month'),{label:'200+ bought in past month',min:200});
  assert.equal(metrics.boughtPastMonthFromLabel('10K+ bought previously'),null);
  assert.equal(metrics.boughtPastMonthFromLabel('FREE delivery 29 mins'),null);
});
test('Amazon reads exact 8,786 ratings, 4.6 stars, 10K+ bought and unchanged $1.98',()=>{
  const rootEl=new El().withMany('[data-component-type="s-search-result"][data-asin]',[amazonCard()]);
  const result=amazon.scanAmazonDocument(rootEl);
  assert.equal(result.products.length,1);
  assert.deepEqual(result.products[0].ratingCount,8786);
  assert.equal(result.products[0].ratingAverage,4.6);
  assert.equal(result.products[0].boughtPastMonthMin,10000);
  assert.equal(result.products[0].boughtPastMonthText,'10K+ bought in past month');
  assert.equal(result.products[0].mainPriceUsd,1.98);
});
test('Amazon missing reviews/bought remains unknown, not zero or invented',()=>{
  const rootEl=new El().withMany('[data-component-type="s-search-result"][data-asin]',[
    amazonCard({ratings:'No customer reviews',stars:'N/A',bought:''}),
  ]);
  const p=amazon.scanAmazonDocument(rootEl).products[0];
  assert.equal(p.ratingCount,null);
  assert.equal(p.ratingAverage,null);
  assert.equal(p.boughtPastMonthMin,null);
  assert.equal(p.boughtPastMonthText,'');
});
test('Walmart reads exact 3,921 ratings and 4.6 stars without inventing monthly purchases',()=>{
  const rootEl=new El().withMany('[role="group"][data-dca-ctx="itemTile"][data-dca-id]',[walmartCard()]);
  const p=walmart.scanWalmartDocument(rootEl).products[0];
  assert.equal(p.mainPriceUsd,2.08);
  assert.equal(p.ratingCount,3921);
  assert.equal(p.ratingAverage,4.6);
  assert.equal(p.boughtPastMonthMin,undefined);
});
test('one shared selector validates all six modes and leaves Walmart in Search order for Bought',()=>{
  assert.equal(sorter.validSourceSort('default'),'default');
  assert.equal(sorter.validSourceSort('price-asc'),'price-asc');
  assert.equal(sorter.validSourceSort('ratings-desc'),'ratings-desc');
  assert.equal(sorter.validSourceSort('bought-desc'),'bought-desc');
  assert.equal(sorter.validSourceSort('unknown-sort'),'default');
});

test('all sort choices are stable, preserve product count, and push missing values last',()=>{
  const data=[
    {source:'amazon',productId:'A1',mainPriceUsd:1.98,ratingCount:8786,boughtPastMonthMin:10000,rank:1},
    {source:'amazon',productId:'A2',mainPriceUsd:null,ratingCount:null,boughtPastMonthMin:null,rank:2},
    {source:'amazon',productId:'A3',mainPriceUsd:6,ratingCount:300,boughtPastMonthMin:200,rank:3},
    {source:'amazon',productId:'A4',mainPriceUsd:1.98,ratingCount:8786,boughtPastMonthMin:10000,rank:4},
    {source:'walmart',productId:'W1',mainPriceUsd:2.08,ratingCount:3921,rank:1},
    {source:'walmart',productId:'W2',mainPriceUsd:null,ratingCount:null,rank:2},
    {source:'walmart',productId:'W3',mainPriceUsd:15,ratingCount:500,rank:3},
  ];
  const ids=mode=>sorter.sortResearchProducts(data,mode).map(p=>p.productId);
  assert.deepEqual(ids('default'),['A1','A2','A3','A4','W1','W2','W3']);
  assert.deepEqual(ids('price-asc'),['A1','A4','A3','A2','W1','W3','W2']);
  assert.deepEqual(ids('price-desc'),['A3','A1','A4','A2','W3','W1','W2']);
  assert.deepEqual(ids('ratings-desc'),['A1','A4','A3','A2','W1','W3','W2']);
  assert.deepEqual(ids('ratings-asc'),['A3','A1','A4','A2','W3','W1','W2']);
  assert.deepEqual(ids('bought-desc'),['A1','A4','A3','A2','W1','W2','W3']);
  assert.deepEqual(ids('bought-asc'),['A3','A1','A4','A2','W1','W2','W3']);
  assert.equal(ids('price-asc').length,data.length);
  assert.equal(ids('bought-desc').length,data.length);
  assert.equal(data[0].productId,'A1');
  assert.equal(data[1].productId,'A2'); // no mutation of stored snapshots
  assert.equal(data[0].rank,1);
  assert.equal(data.length,7);
});

test('sorts do not drop products with missing metrics or interpret no ratings as zero',()=>{
  const data=[
    {source:'amazon',productId:'A0',mainPriceUsd:2.50,ratingCount:0,boughtPastMonthMin:0},
    {source:'amazon',productId:'AX',mainPriceUsd:null,ratingCount:null,boughtPastMonthMin:null},
    {source:'amazon',productId:'A1',mainPriceUsd:1.98,ratingCount:80,boughtPastMonthMin:1000},
  ];
  const sort=(mode)=>sorter.sortResearchProducts(data,mode).map(p=>p.productId);
  assert.deepEqual(sort('ratings-asc'),['A0','A1','AX']);
  assert.deepEqual(sort('ratings-desc'),['A1','A0','AX']);
  assert.deepEqual(sort('bought-asc'),['A0','A1','AX']);
  assert.deepEqual(sort('price-desc'),['A0','A1','AX']);
});

test('Source Research UI has exactly one shared sort; CSV and table use same ordered data',()=>{
  const html=fs.readFileSync(path.join(root,'public/source-research.html'),'utf8');
  const page=fs.readFileSync(path.join(root,'src/source-research/page.ts'),'utf8');
  const research=html.match(/<div class="results-head"[\s\S]*?<div class="table-frame"/)?.[0]??'';
  const actionArea=research.match(/<div class="results-actions">([\s\S]*?)<\/div><\/div>/)?.[1]??'';
  const css=fs.readFileSync(path.join(root,'src/source-research/source-research.css'),'utf8');
  assert.match(actionArea,/id="source-sort" class="source-sort-select"/);
  assert.equal((actionArea.match(/id="source-sort"/g)??[]).length,1);
  assert.doesNotMatch(html,/source-sort-toolbar|source-sort-help|id="reset-source-sorts"/);
  assert.doesNotMatch(page,/reset-source-sorts/);
  assert.doesNotMatch(html,/id="amazon-sort"|id="walmart-sort"/);
  assert.match(actionArea,/aria-label="Sắp xếp sản phẩm Amazon và Walmart"/);
  assert.match(actionArea,/Bought\/tháng.*Amazon/);
  assert.match(actionArea,/Ratings/);
  assert.match(actionArea,/Giá: thấp/);
  assert.match(actionArea,/option value="default">Sắp xếp: Thứ tự tìm kiếm/);
  assert.match(css,/\.results-actions\{justify-content:flex-end;flex-wrap:wrap;/);
  assert.match(css,/\.source-sort-select\{height:40px;width:225px;/);
  assert.doesNotMatch(html,/amazon-price-min|amazon-price-max|amazon-bought-min|amazon-ratings-min|walmart-price-min|walmart-price-max|walmart-ratings-min/);
  // No numeric Price/Ratings/Bought filters. v1.3.11 deliberately adds
  // numeric page controls in the Search form, not in the sort toolbar.
  const resultsToolbar=html.split('<div class="results-actions">')[1]?.split('</div></div>')[0]||'';
  assert.doesNotMatch(resultsToolbar,/type="number"/);
  assert.match(page,/sortResearchProducts\(siteProducts\(\),readSourceSort\(\)\)/);
  assert.match(page,/\$<HTMLSelectElement>\('source-sort'\)\.addEventListener\('change',renderProducts\)/);
  assert.match(page,/function exportCsv\(\):void\{\s*const products=visibleProducts\(\);/);
  assert.match(page,/function renderProducts\(\):void\s*\{[\s\S]*?const rows=visibleProducts\(\);/);
  assert.match(page,/Rating Count/);
  assert.doesNotMatch(page,/CREATE_AND_START|SCAN_SELLER|SCAN_SHOP|indexedDB|DELETE_LIBRARY_PRODUCTS/);
});
