import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {normalizeScan,normalizeVisiblePrice}=loadTs(path.join(root,'src/database/models.ts'));
const sellerShop='https://www.temu.com/mall.html?mall_id=1199&filter_items=1:1';
const product=(id,extra={})=>({goodsId:id,title:`Example item ${id}`,sold:14,soldText:'14 sold',
  productUrl:`https://www.temu.com/goods.html?goods_id=${id}`,
  imageUrl:`https://img.kwcdn.com/${id}.png`,rank:Number(id),...extra});

test('visible USD price is normalized as one price, without market price or discount',()=>{
  const {products}=normalizeScan({mallId:'1199',sortMode:'All items',products:[
    product('100',{price:27.33,priceText:'$27.33',marketPrice:99.99,marketPriceText:'$99.99',discount:'-70%'}),
    product('200',{price:1234.5,priceText:'$1,234.50'})
  ]},sellerShop);
  assert.equal(products.find(p=>p.sourceGoodsId==='100').price,27.33);
  assert.equal(products.find(p=>p.sourceGoodsId==='100').priceText,'$27.33');
  assert.equal(products.find(p=>p.sourceGoodsId==='200').price,1234.5);
  assert.equal(products.find(p=>p.sourceGoodsId==='200').priceText,'$1,234.50');
  assert.equal('marketPrice' in products[0],false);
  assert.equal('discount' in products[0],false);
});

test('price is optional and missing/unrecognized values are not guessed',()=>{
  assert.deepEqual(normalizeVisiblePrice(undefined),{price:null,priceText:''});
  assert.deepEqual(normalizeVisiblePrice(''),{price:null,priceText:''});
  assert.deepEqual(normalizeVisiblePrice('$27.33 $27.33'),{price:null,priceText:''});
  assert.deepEqual(normalizeVisiblePrice('Sale $27.33'),{price:null,priceText:''});
  assert.deepEqual(normalizeVisiblePrice('$-8.00'),{price:null,priceText:''});
  assert.deepEqual(normalizeVisiblePrice('$0.00'),{price:0,priceText:'$0.00'});
  const {products}=normalizeScan({mallId:'1199',sortMode:'All items',products:[product('300')]},sellerShop);
  assert.equal(products[0].price,null);
  assert.equal(products[0].priceText,'');
});

test('collector reads direct span under data-type=price, not decorated duplicate or another dollar amount',()=>{
  const source=fs.readFileSync(path.join(root,'public/collector.js'),'utf8');
  const found=source.match(/  function readVisiblePriceText\(card\) \{([\s\S]*?)\n  \}/);
  assert.ok(found,'Collector price adapter must be defined');
  const readVisiblePriceText=new Function('normalizeText',`return function readVisiblePriceText(card) {${found[1]}\n}`)(
    value=>String(value||'').replace(/\s+/g,' ').trim()
  );
  const selected=[];
  const card={querySelector(selector){
    selected.push(selector);
    if(selector==='[data-type="price"] > span')return {textContent:'$27.33'};
    throw new Error('Unexpected selector: '+selector);
  }};
  assert.equal(readVisiblePriceText(card),'$27.33');
  assert.deepEqual(selected,['[data-type="price"] > span']);
  assert.equal(readVisiblePriceText({querySelector:()=>null}), '');
});

test('Product Library keeps competitor Price and an editable Suggested Base column',()=>{
  const html=fs.readFileSync(path.join(root,'public/dashboard.html'),'utf8');
  assert.match(html,/<th>Đã bán<\/th><th>Giá đối thủ<\/th><th>Giá Base đề xuất<\/th><th title="Thứ tự sản phẩm trong lần quét gần nhất">Xếp hạng \/ Thứ tự<\/th>/);
  assert.match(html,/id="product-rows"><tr><td colspan="7"/);
  const dashboard=fs.readFileSync(path.join(root,'src/dashboard/index.ts'),'utf8');
  assert.match(dashboard,/tr\.append\(t1,t2,t3,tPrice,tSuggested,t4,t5\)/);
  assert.match(dashboard,/Chưa lưu được giá\. Hãy quét lại shop/);
});
