import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {normalizeTemuProductImageUrl}=loadTs(path.join(root,'assets/paths.ts'));
const {normalizeScan}=loadTs(path.join(root,'database/models.ts'));
const original='https://img.kwcdn.com/local-goods-image/21ae9603b8/196d0f83-d0ad-4e2e-8511-e77890a48cfa_1254x1254.png';
const transformed=original+'?imageView2/2/w/500/q/70/format/avif';

test('removes known resized AVIF imageView2 transform from Temu PNG product image',()=>{
  assert.equal(normalizeTemuProductImageUrl(transformed),original);
  assert.equal(normalizeTemuProductImageUrl(original),original);
});

test('never removes arbitrary or signed query parameters or transforms other image hosts',()=>{
  assert.equal(normalizeTemuProductImageUrl(original+'?token=abc&expires=777'),original+'?token=abc&expires=777');
  assert.equal(normalizeTemuProductImageUrl('https://static.example.com/a.png?imageView2/2/w/500'), 'https://static.example.com/a.png?imageView2/2/w/500');
  assert.equal(normalizeTemuProductImageUrl('https://img.kwcdn.com/live/photo?id=99&imageView2/2/w/500'),'https://img.kwcdn.com/live/photo?id=99&imageView2/2/w/500');
});

test('newly scanned Top Sales products store canonical image URL for later upload',()=>{
  const {products}=normalizeScan({mallId:'1199',sortMode:'All items',products:[{
    goodsId:'100',title:'Example product',sold:30,soldText:'30 sold',
    productUrl:'https://www.temu.com/goods.html?goods_id=100',imageUrl:transformed
  }]},'https://www.temu.com/mall.html?mall_id=1199');
  assert.equal(products[0].imageUrl,original);
});
