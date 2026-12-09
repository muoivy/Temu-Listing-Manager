import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const load=file=>readFile(path.join(root,file),'utf8');
test('Auto-detected Seller session replaces the tab dropdown and manual Mall ID links',async()=>{
  const [html,js]=await Promise.all([load('public/dashboard.html'),load('src/dashboard/index.ts')]);
  assert.doesNotMatch(html,/id="seller-tabs"/);
  assert.doesNotMatch(js,/\$<HTMLSelectElement>\('seller-tabs'\)/);
  assert.match(html,/id="seller-shop-badge"/);
  assert.match(html,/Shop hiện tại/);
  assert.match(js,/chooseSellerProductsTab\(sellerTabsCache,activeSellerTabId,sellerMallId\)/);
  assert.match(html,/Đồng bộ shop/);
  for(const name of ['seller-mall-id','seller-shop-link','seller-link-button','seller-unlink-button','seller-known-malls'])
    assert.doesNotMatch(html,new RegExp(`id="${name}"`));
  assert.doesNotMatch(js,/SELLER_OP_LINK_TAB|SELLER_OP_UNLINK_TAB|sellerMallKey/);
  assert.match(js,/function renderSelectedSellerShop/);
  assert.match(js,/previous!==next/);
  assert.match(js,/chosen\.clear\(\);saveChosen\(\)/);
});
test('No missing static Dashboard HTML ids for JS UI references',async()=>{
  const [html,js]=await Promise.all([load('public/dashboard.html'),load('src/dashboard/index.ts')]);
  const ids=[...js.matchAll(/\$<[^>]+>\('([^']+)'\)/g)].map(m=>m[1]);
  const missing=[...new Set(ids.filter(id=>!html.includes(`id="${id}"`)))];
  assert.deepEqual(missing,[]);
});
test('All Seller operations and Initial Listing validate fresh Mall identity in Background',async()=>{
  const [background,engine,session]=await Promise.all([
    load('src/background/index.ts'),load('src/background/engine.ts'),load('src/background/seller-mall-sync.ts')]);
  assert.match(background,/case 'SELLER_OP_SCAN'[\s\S]*?requireSellerShopTab\(active\)/);
  assert.match(background,/case 'SCAN_SELLER'[\s\S]*?requireSellerShopTab/);
  assert.match(background,/case 'CREATE_AND_START'[\s\S]*?recoverTargetAnchor\(target,command\.sellerMallId,target\.windowId\)/);
  assert.match(engine,/await this\.deps\.verifySellerMall\(this\.state\.sellerMallId,this\.state\.windowId\)/);
  assert.match(session,/async function sample\(/);
  assert.doesNotMatch(background,/case 'SELLER_OP_LINK_TAB'|case 'SELLER_OP_UNLINK_TAB'/);
});

test('Multiple Seller Products tabs are supported, prefer selected and same-Mall fallback',()=>{
  const {chooseSellerProductsTab}=loadTs(path.join(root,'src/dashboard/seller-session-selection.ts'));
  const datg={id:101,windowId:3,identity:{sellerMallId:'741070854014183',shopLabel:'DATG'}};
  const another={...datg,id:102};
  const fillinus={id:103,windowId:3,identity:{sellerMallId:'741070854014177',shopLabel:'Fillinus Thov'}};
  const unavailable={id:104,windowId:3,syncState:'unavailable'};
  assert.equal(chooseSellerProductsTab([]),undefined);
  assert.strictEqual(chooseSellerProductsTab([datg]),datg);
  assert.strictEqual(chooseSellerProductsTab([datg,another],102,datg.identity.sellerMallId),another);
  assert.strictEqual(chooseSellerProductsTab([datg,another,fillinus],102,datg.identity.sellerMallId),another);
  // When the selected tab closes, choose another with matching Mall first.
  assert.strictEqual(chooseSellerProductsTab([fillinus,datg],102,datg.identity.sellerMallId),datg);
  // If all remaining valid Seller tabs point to a new Mall, the Workspace can switch safely.
  assert.strictEqual(chooseSellerProductsTab([fillinus],101,datg.identity.sellerMallId),fillinus);
  assert.equal(chooseSellerProductsTab([unavailable]),undefined);
});
test('Periodic Seller Mall detection remains active without a manual tab selector',async()=>{
  const js=await load('src/dashboard/index.ts');
  assert.match(js,/setInterval\(\(\)=>\{if\(busy\|\|syncing\)return/);
  assert.match(js,/if\(previous!==next\)\{/);
  assert.match(js,/submittedIds\.clear\(\)/);
  assert.match(js,/clearSellerOperations\(next/);
  assert.match(js,/chooseSellerProductsTab\(sellerTabsCache,activeSellerTabId,sellerMallId\)/);
  assert.doesNotMatch(js,/sellerTabsCache\.length>1/);
  assert.doesNotMatch(js,/new Option\([^)]*seller|\.selectedOptions\[0\].*seller-tabs/);
});
