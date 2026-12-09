import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {normalizeScan}=loadTs(path.join(root,'src/database/models.ts'));
const {sortScannedRows,ACTIVE_SCAN_MODE}=loadTs(path.join(root,'src/scanner/scan-mode.ts'));
const collector=fs.readFileSync(path.join(root,'public/collector.js'),'utf8');
const bg=fs.readFileSync(path.join(root,'src/background/index.ts'),'utf8');
const shop='https://www.temu.com/mall.html?mall_id=741070853842947';
const product=(i,sold,rank)=>({goodsId:String(600000000000000+i),title:`Product #${i}`,rank,sold,soldText:sold?`${sold} sold`:'',priceText:'$18.25',productUrl:`https://www.temu.com/goods.html?goods_id=${600000000000000+i}`,imageUrl:`https://img.kwcdn.com/image/${i}.png`});

test('Scan All Item accepts zero/unknown Sold labels and preserves visual order rather than sold ranking',()=>{
  const {session,products}=normalizeScan({mallId:'741070853842947',shopName:'Demo',sortMode:'All items',
    products:[product(1,0,1),product(2,150,2),product(3,0,3),product(4,12,4)]},shop);
  assert.deepEqual(products.map(p=>p.sourceGoodsId),[1,2,3,4].map(i=>String(600000000000000+i)));
  assert.deepEqual(products.map(p=>p.sold),[0,150,0,12]);
  assert.equal(session.productsWithSold,2);
  assert.equal(session.productsCount,4);
  assert.equal(session.scanMode,'All items');
  assert.ok(products.every(p=>p.scanMode==='All items'));
  assert.deepEqual(products.map(p=>p.rank),[1,2,3,4]);
});

test('One scanner keeps all products regardless of Sold and does not change their visual order',()=>{
  const {session,products}=normalizeScan({mallId:'741070853842947',sortMode:'All items',
    products:[product(1,0,1),product(2,10,2),product(3,20,3)]},shop);
  assert.deepEqual(products.map(p=>p.sold),[0,10,20]);
  assert.equal(session.productsWithSold,2);
  assert.equal(session.productsCount,3);
  assert.equal(session.scanMode,ACTIVE_SCAN_MODE);
});

test('Scan All accepts 26+ items and no Top Sales URL filter, including no sold items',()=>{
  const products=Array.from({length:53},(_,i)=>product(i+1,i%6===0?15:0,i+1));
  const result=normalizeScan({mallId:'741070853842947',sortMode:'All items',products},shop);
  assert.equal(result.products.length,53);
  assert.equal(result.session.productsWithSold,9);
  assert.equal(result.products[52].rank,53);
});

test('normalization rejects untrusted or mismatched scan modes, and duplicate source IDs',()=>{
  const products=[product(2,0,1),product(2,100,2),product(3,0,3)];
  assert.deepEqual(normalizeScan({mallId:'741070853842947',sortMode:'All items',products},shop).products.map(p=>p.sourceGoodsId),[String(600000000000002),String(600000000000003)]);
  assert.throws(()=>normalizeScan({mallId:'741070853842947',sortMode:'other',products},shop),/Expected an All items research scan/);
  assert.throws(()=>normalizeScan({mallId:'2222',sortMode:'All items',products},shop),/scan does not belong/);
  assert.throws(()=>normalizeScan({mallId:'741070853842947',sortMode:'All items',products:[]},shop),/No shop products/);
});

test('Collector supports one all-items handshake and never requires Top Sales mode',()=>{
  assert.match(collector,/TEMU_SCAN_CONFIG/);
  assert.match(collector,/const expectedAllItems = readShopItemTotal\(\)/);
  assert.match(collector,/if \(!seeMoreButton\)/);
  assert.match(collector,/const clickLimit=MAX_SEE_MORE_CLICKS/);
  assert.match(collector,/sortMode: 'All items'/);
  assert.doesNotMatch(collector,/detectTopSales|const allItems = mode|MAX_ALL_ITEMS_CLICKS/);
  assert.match(bg,/if\(session\.scanMode!=='All items'\)/);
  assert.match(bg,/if\(scan\.status==='running'\)throw new AppError\('SCAN_RUNNING'/);
  assert.deepEqual(sortScannedRows([{sold:0,rank:1,sourceGoodsId:'1'},{sold:8,rank:2,sourceGoodsId:'2'}]).map(x=>x.sourceGoodsId),['1','2']);
});
