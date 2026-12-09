import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const model=loadTs(path.join(root,'src/source-research/model.ts'));
const amazon=loadTs(path.join(root,'src/source-research/amazon.ts'));
const walmart=loadTs(path.join(root,'src/source-research/walmart.ts'));

globalThis.location={href:'https://www.amazon.com/s?k=soup'};
class El {
  constructor(text='',attrs={}){this.textContent=text;this.attrs=attrs;this.one=new Map();this.many=new Map();this.parent=null;}
  getAttribute(attr){return this.attrs[attr]??null;}
  querySelector(selector){return this.one.get(selector)??null;}
  querySelectorAll(selector){return this.many.get(selector)??[];}
  closest(selector){return this.parent?.closest?.(selector)??null;}
  withOne(selector,element){this.one.set(selector,element);return this;}
  withMany(selector,elements){this.many.set(selector,elements);return this;}
}
function aCard(id,{price='1.98',coupon='1.68',brand="Campbell's",title='Chunky Soup, Pub-Style Chicken Pot Pie Soup, 18.8 oz Can',fresh=false,missingPrice=false,unavailable=false,unavailableTextOnly=false}={}){
  const recipe=new El().withMany('[data-csa-c-price-to-pay]',missingPrice?[]:[new El('',{'data-csa-c-price-to-pay':price})]);
  const couponElement=new El('$'+coupon);
  couponElement.parent={closest:(selector)=>selector.includes('s-coupon')?{}:null};
  recipe.withMany('.a-price:not(.a-text-price) > .a-offscreen',missingPrice?[couponElement]:[]);
  const area=new El().withOne('a[href*="/dp/"] h2',new El(title,{'aria-label':title})).withOne('.a-row.a-color-secondary h2',new El(brand));
  const card=new El('',{'data-asin':id}).withOne('[data-cy="title-recipe"]',area)
    .withOne('[data-cy="price-recipe"]',recipe).withOne('[data-cy="image-container"] img.s-image',new El('',{src:'https://m.media-amazon.com/images/I/abc.jpg'}));
  card.withMany('img[alt]',fresh?[new El('',{alt:'Amazon Fresh'})]:[new El('',{alt:'soup can'})]);
  card.withMany('[aria-label]',unavailable?[new El('',{'aria-label':'Currently unavailable.'})]:[]);
  card.withMany('span.a-size-small',unavailableTextOnly?[new El('Currently unavailable.')]:[]);
  return card;
}
function wCard(id,{priceText='Price Now $2.08 Was $2.48 11.1 ¢/oz',title="Campbell's Chunky Steak & Potato Soup, 18.8 oz Can"}={}){
  return new El('',{'data-dca-id':id})
    .withOne('[data-automation-id="product-title"]',new El(title))
    .withOne('img[data-testid="productTileImage"]',new El('',{src:'https://i5.walmartimages.com/test.jpeg'}))
    .withOne('[data-testid="unified-global-product-price-a11y-text"]',new El(priceText))
    .withMany('[data-testid="price-wrap"] [itemprop="price"], [data-testid="unified-global-product-price"] [itemprop="price"]',[]);
}
const amazonRoot=(cards)=>new El().withMany('[data-component-type="s-search-result"][data-asin]',cards);
const walmartRoot=(cards)=>new El().withMany('[role="group"][data-dca-ctx="itemTile"][data-dca-id]',cards);

test('Source keyword URLs use exact marketplace search endpoint and correct escaping',()=>{
  assert.equal(model.searchUrl('amazon',"Campbell's Chunky Soup"),"https://www.amazon.com/s?k=Campbell%27s+Chunky+Soup".replace('%27',"%27"));
  assert.equal(model.searchUrl('walmart',"Campbell's Chunky Soup"),"https://www.walmart.com/search?q=Campbell%27s+Chunky+Soup".replace('%27',"%27"));
  assert.ok(model.isSourceSearchUrl('https://www.amazon.com/s?k=soup','amazon'));
  assert.ok(model.isSourceSearchUrl('https://www.walmart.com/search?q=soup','walmart'));
  assert.equal(model.isSourceSearchUrl('https://www.amazon.com/dp/B01COSHFG2','amazon'),false);
  assert.throws(()=>model.searchUrl('amazon','  '),/Nhập từ khóa/);
  assert.equal(model.SOURCE_SITES.includes('instacart'),false);
  assert.equal(model.imageUrl('','https://www.amazon.com'), '');
  assert.equal(model.imageUrl('//i5.walmartimages.com/test.jpeg','https://www.walmart.com'), 'https://i5.walmartimages.com/test.jpeg');
  assert.equal(model.imageUrl('/images/pic.jpg','https://www.amazon.com'), 'https://www.amazon.com/images/pic.jpg');
  assert.equal(model.imageUrl('javascript:alert(1)','https://www.amazon.com'), '');
});
test('Amazon uses price to pay $1.98, exact ASIN, complete brand+title; ignores coupon and per-ounce pricing',()=>{
  const data=amazon.scanAmazonDocument(amazonRoot([aCard('B01COSHFG2')]));
  assert.equal(data.seenCards,1);assert.equal(data.skippedFresh,0);assert.equal(data.missingPrice,0);
  assert.equal(data.products.length,1);
  const product=data.products[0];
  assert.equal(product.productId,'B01COSHFG2');
  assert.equal(product.mainPriceUsd,1.98);
  assert.equal(product.title,"Campbell's Chunky Soup, Pub-Style Chicken Pot Pie Soup, 18.8 oz Can");
  assert.equal(product.productUrl,'https://www.amazon.com/dp/B01COSHFG2');
});
test('Amazon Fresh is excluded only with card logo (not with word Fresh in title); duplicates are removed',()=>{
  const data=amazon.scanAmazonDocument(amazonRoot([
    aCard('B00099XPH2',{fresh:true,title:'Chicken & Mini Round Noodles Soup'}),
    aCard('B01COSHFG2'),aCard('B01COSHFG2',{price:'2.49'}),
    aCard('B000R36GI0',{title:'Fresh Garden Soup'}),
  ]));
  assert.equal(data.skippedFresh,1);
  assert.deepEqual(data.products.map(p=>p.productId),['B01COSHFG2','B000R36GI0']);
  assert.deepEqual(data.products.map(p=>p.rank),[1,2]);
});
test('Amazon skips Currently unavailable cards from accessibility status, even if they have a price',()=>{
  const data=amazon.scanAmazonDocument(amazonRoot([
    aCard('B000R36GI0',{unavailable:true,price:'3.49'}),
    aCard('B01COSHFG2',{price:'1.98'}),
  ]));
  assert.equal(amazon.isAmazonUnavailableCard(aCard('B000R36GI0',{unavailable:true})),true);
  assert.equal(data.seenCards,2);
  assert.equal(data.skippedUnavailable,1);
  assert.equal(data.skippedFresh,0);
  assert.equal(data.missingPrice,0);
  assert.deepEqual(data.products.map(p=>p.productId),['B01COSHFG2']);
  assert.equal(data.products[0].rank,1);
});
test('Amazon handles the visible Currently unavailable caption and never excludes unrelated titles',()=>{
  const data=amazon.scanAmazonDocument(amazonRoot([
    aCard('B000R36GI0',{unavailableTextOnly:true,missingPrice:true}),
    aCard('B01COSHFG2',{title:'A book titled Currently unavailable, 18.8 oz'}),
    aCard('B00099XPH2',{fresh:true}),
  ]));
  assert.equal(data.skippedUnavailable,1);
  assert.equal(data.skippedFresh,1);
  assert.deepEqual(data.products.map(p=>p.productId),['B01COSHFG2']);
  assert.equal(data.missingPrice,0);
});
test('Amazon can keep the available listing when an unavailable duplicate ASIN appeared first',()=>{
  const data=amazon.scanAmazonDocument(amazonRoot([
    aCard('B01COSHFG2',{unavailable:true}),
    aCard('B01COSHFG2',{price:'1.98'}),
    aCard('B01COSHFG2',{price:'2.99'}),
  ]));
  assert.equal(data.skippedUnavailable,1);
  assert.equal(data.products.length,1);
  assert.equal(data.products[0].mainPriceUsd,1.98);
});
test('Amazon without main-price is never assigned Coupon Price',()=>{
  const data=amazon.scanAmazonDocument(amazonRoot([aCard('B01COSHFG2',{missingPrice:true})]));
  assert.equal(data.products.length,1);
  assert.equal(data.products[0].mainPriceUsd,null);
  assert.equal(data.missingPrice,1);
});
test('Walmart reads Now $2.08, never Was $2.48 or ¢/oz; canonical ID and title',()=>{
  const data=walmart.scanWalmartDocument(walmartRoot([wCard('10321646')]));
  assert.equal(data.products.length,1);
  const product=data.products[0];
  assert.equal(product.productId,'10321646');
  assert.equal(product.mainPriceUsd,2.08);
  assert.equal(product.productUrl,'https://www.walmart.com/ip/10321646');
  assert.equal(product.title,"Campbell's Chunky Steak & Potato Soup, 18.8 oz Can");
});
test('Walmart normal Price $3.99 and incomplete a11y price fallback safely',()=>{
  const data=walmart.scanWalmartDocument(walmartRoot([
    wCard('10321646',{priceText:'Price $3.99'}),
    wCard('10321646',{priceText:'Price $900.00'}),
    wCard('10321647',{priceText:'Was $2.48 11.1 ¢/oz'}),
  ]));
  assert.deepEqual(data.products.map(p=>p.mainPriceUsd),[3.99,null]);
  assert.equal(data.missingPrice,1);
});
test('New Search Research is separate from Temu scanner, Seller state and Product Library',()=>{
  const html=fs.readFileSync(path.join(root,'public/dashboard.html'),'utf8');
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'public/manifest.json'),'utf8'));
  const page=fs.readFileSync(path.join(root,'src/source-research/page.ts'),'utf8');
  const background=fs.readFileSync(path.join(root,'src/background/index.ts'),'utf8');
  assert.match(html,/id="open-source-research"/);
  assert.match(page,/SOURCE_RESEARCH_KEY/);
  assert.doesNotMatch(page,/CREATE_AND_START|SCAN_SELLER|SCAN_SHOP|indexedDB|DELETE_LIBRARY_PRODUCTS/);
  assert.doesNotMatch(background,/TEMU_SOURCE_RESEARCH_CAPTURE_V1/);
  assert.equal(manifest.name,'Temu Listing Manager');
  assert.equal(manifest.content_scripts.length,1);
  assert.equal(manifest.content_scripts[0].matches.every(x=>x.includes('seller.temu.com')),true);
});

