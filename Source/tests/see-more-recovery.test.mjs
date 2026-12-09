import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const collector=fs.readFileSync(path.join(root,'public/collector.js'),'utf8');
const background=fs.readFileSync(path.join(root,'src/background/index.ts'),'utf8');
const {normalizeScan}=loadTs(path.join(root,'src/database/models.ts'));
const mall='741070853842947',page=`https://www.temu.com/mall.html?mall_id=${mall}`;
const product=id=>({goodsId:id,title:`Product ${id}`,rank:1,sold:5,priceText:'$19.33',productUrl:`https://www.temu.com/goods.html?goods_id=${id}`,imageUrl:'https://img.kwcdn.com/image/a.png'});

test('See more re-observes the live document; a detached React list can no longer force a false timeout',()=>{
  assert.match(collector,/function getShopProductCards\(primary\)/);
  assert.match(collector,/function getShopProductLists\(primary\)/);
  assert.match(collector,/function hasAnyNewIds\(beforeIds\)/);
  assert.match(collector,/observer\.observe\(document\.body,/);
  assert.match(collector,/listElement=findPrimaryProductList\(\) \|\| listElement/);
  assert.match(collector,/behavior: 'instant'/);
  assert.doesNotMatch(collector,/getProductCards\(listElement\)\.map\(getGoodsIdFromCard\)/);
});

test('Non-responsive See more preserves found items with an explicit partial flag',()=>{
  assert.match(collector,/scanComplete: !incompleteReason/);
  assert.match(collector,/scanWarning: incompleteReason/);
  assert.match(collector,/See more chưa tải được sản phẩm mới/);
  assert.match(background,/status:session\.complete===false\?'partial':'success'/);
  const {session,products}=normalizeScan({mallId:mall,sortMode:'All items',scanComplete:false,
    scanWarning:'See more timed out',products:[product('610239604690591')]},page);
  assert.equal(session.complete,false);
  assert.equal(session.warning,'See more timed out');
  assert.equal(products.length,1);
});

test('Completed legacy scans remain backward-compatible and retain Complete status',()=>{
  const {session}=normalizeScan({mallId:mall,sortMode:'All items',products:[product('610239604690591')]},page);
  assert.equal(session.complete,true);
  assert.equal(session.warning,'');
});

test('Partial result warning is capped, preserving bounds of stored scan session text',()=>{
  const {session}=normalizeScan({mallId:mall,sortMode:'All items',scanComplete:false,
    scanWarning:'x'.repeat(2000),products:[product('610239604690591')]},page);
  assert.equal(session.warning?.length,500);
});
