import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const safety=loadTs(path.join(root,'src/source-research/html-safety.ts'));
const search=loadTs(path.join(root,'src/source-research/search-html.ts'));

test('HTML from marketplaces is made inert before DOMParser receives it',()=>{
  const input=`<!doctype html><html><head>
    <script type="speculationrules">{"prefetch":[{"urls":["/bad"]}]}</script>
    <script src="https://other.invalid/code.js" onload="alert(1)"></script>
    <link rel="preload" href="https://other.invalid/x.js"><meta http-equiv="refresh" content="0; url=https://other.invalid">
    <style>body { background: url(https://other.invalid/tracker) }</style>
    </head><body onload="steal()">
    <div data-component-type="s-search-result" data-asin="B01COSHFG2" onclick="steal()" data-title='title > price'>
    <a href="javascript:alert(1)" onfocus='steal()'>Poisoned link</a>
    <img class="s-image" alt="Soup > Can" src="https://m.media-amazon.com/images/I/can.jpg" srcset="https://example.com/2.jpg 2x" onerror='steal()'>
    <svg onload="steal()"><title>rating</title></svg>
    <iframe src="https://other.invalid" onload="steal()"><img src="https://other.invalid/bad.jpg"></iframe>
    <input type="hidden" name="anti-csrftoken-a2z" value="private-token">
    <span data-csa-c-price-to-pay="1.98">$1.98</span>
    </div></body></html>`;
  let passed='';
  const reply={ok:true,status:200,url:'https://www.amazon.com/s?k=soup',contentType:'text/html',html:input};
  // The parser spy proves sanitization happens at the call boundary, rather
  // than trying to remove handlers after the browser has already parsed them.
  assert.throws(()=>search.validateAndScanSearchHtml('amazon','soup',reply,(safe)=>{
    passed=safe;
    return {querySelectorAll:()=>[],title:'Search',body:{textContent:''}};
  }),/không có Product Card/);
  assert.match(passed,/data-asin="B01COSHFG2"/);
  assert.match(passed,/data-title='title > price'/);
  assert.match(passed,/data-csa-c-price-to-pay="1.98"/);
  assert.match(passed,/alt="Soup > Can"/);
  assert.match(passed,/data-source-scan-original-src="https:\/\/m\.media-amazon\.com\/images\/I\/can\.jpg"/);
  assert.match(passed,/data-source-scan-original-srcset="https:\/\/example\.com\/2\.jpg 2x"/);
  assert.doesNotMatch(passed,/\s+on(?:load|error|focus|click)\s*=/i);
  assert.doesNotMatch(passed,/<script|<style|<iframe|<link|<meta|<input/i);
  assert.doesNotMatch(passed,/javascript:|private-token|other\.invalid/i);
  assert.doesNotMatch(passed,/<img\s[^>]*\s(?:src|srcset)\s*=/i);
});

test('Sanitizer preserves Search Card attributes and literal text containing handler-like words',()=>{
  const source=`<div data-cy="title-recipe"><h2 aria-label="Onclick=Special > Current $1.98">Onerror price</h2></div>
    <span data-csa-c-price-to-pay="1.98" onpointerenter = "ignore()" data-asin="B01COSHFG2"></span>
    <img alt="Brand name onerror=Safe" loading="lazy" src='//m.media-amazon.com/valid.png' OnError='bad()'/>`;
  const output=safety.makeSearchHtmlInert(source);
  assert.match(output,/aria-label="Onclick=Special > Current \$1\.98"/);
  assert.match(output,/Onerror price/);
  assert.match(output,/data-csa-c-price-to-pay="1\.98"/);
  assert.match(output,/data-asin="B01COSHFG2"/);
  assert.match(output,/alt="Brand name onerror=Safe"/);
  assert.match(output,/data-source-scan-original-src='\/\/m\.media-amazon\.com\/valid\.png'/);
  assert.doesNotMatch(output,/onpointerenter\s*=|OnError\s*=/);
});

test('Safe parser retains image source for adapters and omits active remote img.src',()=>{
  const source=`<div><img src="/p.jpg" srcset="/p2.jpg 2x" data-src="/lazy.jpg" alt="Product"></div>`;
  const result=safety.makeSearchHtmlInert(source);
  assert.match(result,/data-source-scan-original-src="\/p.jpg"/);
  assert.match(result,/data-source-scan-original-srcset="\/p2.jpg 2x"/);
  assert.match(result,/data-src="\/lazy.jpg"/);
  assert.doesNotMatch(result,/\ssrc\s*=/);
  assert.doesNotMatch(result,/\ssrcset\s*=/);
});


test('Amazon and Walmart adapters use retained image URL without requiring a live img.src',()=>{
  const amazon=loadTs(path.join(root,'src/source-research/amazon.ts'));
  const walmart=loadTs(path.join(root,'src/source-research/walmart.ts'));
  class FakeElement {
    constructor(text='',attrs={}){this.textContent=text;this.attrs=attrs;this.one=new Map();this.many=new Map();}
    getAttribute(name){return this.attrs[name]??null;}
    querySelector(name){return this.one.get(name)??null;}
    querySelectorAll(name){return this.many.get(name)??[];}
    withOne(name,value){this.one.set(name,value);return this;}
    withMany(name,value){this.many.set(name,value);return this;}
  }
  const amazonArea=new FakeElement().withOne('a[href*="/dp/"] h2',new FakeElement('Soup'));
  const amazonPrice=new FakeElement().withMany('[data-csa-c-price-to-pay]',[
    new FakeElement('',{'data-csa-c-price-to-pay':'1.98'}),
  ]);
  const amazonCard=new FakeElement('',{'data-asin':'B01COSHFG2'})
    .withOne('[data-cy="title-recipe"]',amazonArea)
    .withOne('[data-cy="price-recipe"]',amazonPrice)
    .withOne('[data-cy="image-container"] img.s-image',new FakeElement('',{
      'data-source-scan-original-src':'//m.media-amazon.com/images/I/can.jpg',
    }));
  const amazonRoot=new FakeElement().withMany('[data-component-type="s-search-result"][data-asin]',[amazonCard]);
  const a=amazon.scanAmazonDocument(amazonRoot);
  assert.equal(a.products.length,1);
  assert.equal(a.products[0].imageUrl,'https://m.media-amazon.com/images/I/can.jpg');
  assert.equal(a.products[0].mainPriceUsd,1.98);
  const walmartCard=new FakeElement('',{'data-dca-id':'10321646'})
    .withOne('[data-automation-id="product-title"]',new FakeElement('Soup Can'))
    .withOne('[data-testid="unified-global-product-price-a11y-text"]',new FakeElement('Price Now $2.08 Was $2.48'))
    .withOne('img[data-testid="productTileImage"]',new FakeElement('',{
      'data-source-scan-original-src':'/products/can.jpg',
    }));
  const walmartRoot=new FakeElement().withMany('[role="group"][data-dca-ctx="itemTile"][data-dca-id]',[walmartCard]);
  const w=walmart.scanWalmartDocument(walmartRoot);
  assert.equal(w.products.length,1);
  assert.equal(w.products[0].imageUrl,'https://www.walmart.com/products/can.jpg');
  assert.equal(w.products[0].mainPriceUsd,2.08);
});

test('Marketplaces cannot request a relaxed extension CSP to parse Search HTML',()=>{
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'public/manifest.json'),'utf8'));
  assert.doesNotMatch(JSON.stringify(manifest.content_security_policy||{}),/unsafe-inline|unsafe-eval/);
});
