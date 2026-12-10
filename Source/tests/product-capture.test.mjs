import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const product=loadTs(path.join(root,'src/product-capture/model.ts'));
const merge=loadTs(path.join(root,'src/database/product-merge.ts'));
const extractor=loadTs(path.join(root,'src/product-capture/extractor.ts'));
const realPublicFixture=JSON.parse(fs.readFileSync(path.join(root,'tests/fixtures/temu-detail-public.json'),'utf8'));
const PRODUCT_URL='https://www.temu.com/3-pack-ow-marshmallows-colorful-mini---g-610670175182141.html';
const imgs=[0,1,2,3,4,5].map(n=>`https://img.kwcdn.com/local-goods-image/demo/photo-${n}.png`);
const fields={pageUrl:PRODUCT_URL,goodsId:'610670175182141',mallId:'741070854090355',mallName:'Raxivenotu',title:'3 Pack Rainbow Marshmallows',priceText:'$25.29',gallery:imgs};

test('Only valid Temu detail URLs qualify; a shop, Seller and malicious lookalike URL do not',()=>{
  assert.equal(product.detailGoodsId(PRODUCT_URL),'610670175182141');
  for(const url of ['https://temu.com/mall.html?mall_id=741070854090355','https://seller.temu.com/products.html','https://www.temu.com.evil.test/x-g-610670175182141.html','http://www.temu.com/p-g-610670175182141.html']){
    assert.equal(product.isTemuDetailPage(url),false,url);
  }
});
test('Normalize captured product with verified Mall + Goods, USD price and six original images',()=>{
  const p=product.normalizeProductCapture(fields,PRODUCT_URL,'2026-12-10T02:00:00.000Z');
  assert.equal(p.key,'741070854090355:610670175182141');
  assert.equal(p.price,25.29);assert.equal(p.title,fields.title);assert.equal(p.shopName,'Raxivenotu');
  assert.equal(p.imageUrls.length,6);assert.equal(p.imageUrl,imgs[0]);
  assert.equal(p.captureMethod,'product-detail');assert.equal(p.rank,0);
});
test('Do not silently fabricate a Mall ID, Price, title or mismatched product',()=>{
  for(const patch of [{mallId:''},{goodsId:'123'},{priceText:'$6.32 today'},{title:''},{gallery:[]},{pageUrl:'https://temu.com/different-g-123.html'}]){
    assert.throws(()=>product.normalizeProductCapture({...fields,...patch},PRODUCT_URL));
  }
});
test('Reject unrelated/malicious gallery URLs, dedupe image transformations, and preserve order',()=>{
  const data=[`${imgs[0]}?imageView2/2/w/150/q/50/format/avif`,imgs[0],'http://notsecure.com/a.jpg','https://evil.test/a.jpg',imgs[1]];
  assert.deepEqual(product.cleanGalleryUrls(data),[imgs[0],imgs[1]]);
});
test('Capture can supplement a scanned row without losing sold counts, rank, manual Base or original scan timestamp',()=>{
  const capture=product.normalizeProductCapture(fields,PRODUCT_URL);
  const old={...capture,scanId:'scan-original',scannedAt:'2026-12-01T00:00:00.000Z',sold:13,soldText:'13 sold',rank:9,scanMode:'All items',captureMethod:undefined,capturedAt:undefined,pricing:{manualBasePrice:31.45,updatedAt:'2026-12-02'},targetGoodsId:'123456',usedAt:'2026-12-03'};
  const result=merge.mergeProduct(old,capture);
  assert.equal(result.sold,13);assert.equal(result.rank,9);assert.equal(result.scanId,'scan-original');
  assert.equal(result.scanMode,'All items');assert.equal(result.pricing.manualBasePrice,31.45);
  assert.equal(result.targetGoodsId,'123456');assert.equal(result.usedAt,'2026-12-03');
  assert.deepEqual(result.imageUrls,imgs);
});
test('Deleting an image is reversible; chosen Main image persists through future shop rescans and repeat capture',()=>{
  const cap=product.normalizeProductCapture(fields,PRODUCT_URL);
  const selected=merge.withImageSelection(cap,[imgs[0],imgs[2],imgs[3]],imgs[2],'2026-12-10T03:00:00Z');
  assert.equal(selected.imageUrl,imgs[2]);
  assert.deepEqual(merge.selectedGalleryForProduct(selected),[imgs[0],imgs[2],imgs[3]]);
  const rescan={...cap,scanId:'shop-scan',captureMethod:undefined,title:'Scanned Title',imageUrl:imgs[0],imageUrls:undefined};
  const afterScan=merge.mergeProduct(selected,rescan);
  assert.deepEqual(merge.selectedGalleryForProduct(afterScan),[imgs[0],imgs[2],imgs[3]]);
  assert.equal(afterScan.imageUrl,imgs[2]);
  const afterGet=merge.mergeProduct(afterScan,cap);
  assert.equal(afterGet.imageUrl,imgs[2]);
  assert.deepEqual(merge.selectedGalleryForProduct(afterGet),[imgs[0],imgs[2],imgs[3]]);
  assert.equal(afterGet.imageUrls.length,6);
  const restored=merge.withImageSelection(afterGet,imgs,imgs[0],'2026-12-10T03:05:00Z');
  assert.deepEqual(merge.selectedGalleryForProduct(restored),imgs);
  assert.throws(()=>merge.withImageSelection(afterGet,[],imgs[0],''));
  assert.throws(()=>merge.withImageSelection(afterGet,[imgs[0]],imgs[5],''));
});
test('MAIN-world extractor only returns allowed product fields, no account data or rawData',()=>{
  const oldWindow=globalThis.window,oldDocument=globalThis.document;
  globalThis.window={location:{href:PRODUCT_URL,pathname:new URL(PRODUCT_URL).pathname},rawData:{store:{goods:{goodsId:610670175182141,mallId:741070854090355,goodsName:fields.title,minOnSalePriceStr:'$25.29',gallery:imgs.map((url,priority)=>({url,priority}))},moduleMap:{mallModule:{data:{mallData:{mallId:'741070854090355',mallName:'Raxivenotu'}}}},userEmail:'private@example.com',paymentCard:'secret'}}};
  globalThis.document={querySelector:()=>null};
  try{
    const extracted=extractor.extractCurrentTemuProduct();
    assert.equal(extracted.gallery.length,6);
    assert.equal(extracted.mallId,'741070854090355');
    assert.equal(JSON.stringify(extracted).includes('private@example.com'),false);
    assert.deepEqual(Object.keys(extracted).sort(),['gallery','goodsId','mallId','mallName','pageUrl','priceText','title']);
  }finally{globalThis.window=oldWindow;globalThis.document=oldDocument;}
});

test('The exact public product fields from the provided Temu HTML normalize without the rest of the page',()=>{
  const extracted=product.normalizeProductCapture(realPublicFixture,realPublicFixture.pageUrl);
  assert.equal(extracted.sourceGoodsId,'610670175182141');
  assert.equal(extracted.mallId,'741070854090355');
  assert.equal(extracted.shopName,'Raxivenotu');
  assert.equal(extracted.price,25.29);
  assert.equal(extracted.imageUrls.length,6);
  assert(extracted.imageUrls.every(url=>url.startsWith('https://img.kwcdn.com/local-goods-image/')));
});

test('A card-only shop scan upgraded by detail Get uses the authoritative six-image gallery, not a stale thumbnail',()=>{
  const card={...product.normalizeProductCapture(fields,PRODUCT_URL),captureMethod:undefined,imageUrls:undefined,imageUrl:'https://img.kwcdn.com/local-goods-image/different-card.png'};
  const capture=product.normalizeProductCapture(fields,PRODUCT_URL);
  const result=merge.mergeProduct(card,capture);
  assert.deepEqual(result.imageUrls,imgs);
  assert.equal(result.imageUrl,imgs[0]);
});
