import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {normalizeScan,validateSelectionOrder,isTemuShopUrl}=loadTs(path.join(root,'database/models.ts'));
test('Full shop normalization includes missing Sold, preserves visual order and Source IDs',()=>{
  const {session,products}=normalizeScan({mallId:'1199',sortMode:'All items',shopName:'Demo Shop',
    products:[
      {goodsId:'100',title:'Product A',sold:250,soldText:'250 sold',productUrl:'https://www.temu.com/goods.html?goods_id=100',imageUrl:'https://img.kwcdn.com/a.jpg',rank:3},
      {goodsId:'200',title:'Product B',sold:0,soldText:'0 sold',productUrl:'https://www.temu.com/goods.html?goods_id=200',imageUrl:'https://img.kwcdn.com/b.jpg',rank:1},
      {goodsId:'300',title:'Product C',sold:750,soldText:'750 sold',productUrl:'https://www.temu.com/goods.html?goods_id=300',imageUrl:'https://img.kwcdn.com/c.jpg',rank:2},
      {goodsId:'100',title:'Product A copy',sold:300,soldText:'300 sold',productUrl:'https://www.temu.com/goods.html?goods_id=100',imageUrl:'https://img.kwcdn.com/a.jpg',rank:4}
    ]},'https://www.temu.com/mall.html?mall_id=1199&filter_items=1:1');
  assert.equal(session.productsWithSold,2);assert.deepEqual(products.map(p=>p.sourceGoodsId),['200','300','100']);
  assert.deepEqual(products.map(p=>p.rank),[1,2,3]);assert.equal(products[0].key,'1199:200');
  assert.deepEqual(validateSelectionOrder([...products].reverse()).map(p=>p.key),[...products].reverse().map(p=>p.key));
});
test('rejects mismatch between scanned shop and source browser tab',()=>{
  assert.throws(()=>normalizeScan({mallId:'9876',sortMode:'All items',products:[]},'https://www.temu.com/mall.html?mall_id=1199'),/scan does not belong/);
  assert.equal(isTemuShopUrl('https://temu.com.evil.site/mall.html?mall_id=1199'),false);
});
