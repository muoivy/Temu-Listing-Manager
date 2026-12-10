import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=path=>fs.readFileSync(`${root}/${path}`,'utf8');

test('three Seller operation labels match tab, while button IDs remain stable',()=>{
  const html=read('public/dashboard.html');
  for(const [id,title,subtitle] of [
    ['ops-initial','Chỉnh sửa sản phẩm (tab Incomplete)','Quét &amp; hàng đợi'],
    ['ops-inactive-edit','Chỉnh sửa sản phẩm (tab Inactive)','Quét &amp; hàng đợi'],
    ['ops-price','Chỉnh sửa giá (tab Inactive)','Quét &amp; cập nhật'],
  ]){
    const escaped=title.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    assert.match(html,new RegExp(`id="${id}"[^>]*><span>${escaped}</span><small>${subtitle}</small>`));
    assert.equal(html.split(`id="${id}"`).length-1,1);
  }
});

test('Library row keeps a compact gallery action and native product controls',()=>{
  const js=read('src/dashboard/index.ts');
  const css=read('src/dashboard/dashboard.css');
  const galleryCss=read('src/dashboard/gallery-manager.css');
  assert.match(js,/const meta=elem\('div','library-product-meta'\)/);
  assert.match(js,/const tools=elem\('div','library-product-tools'\)/);
  assert.match(js,/tools\.append\(galleryButton\)/);
  assert.match(js,/galleryButton\.addEventListener\('click',\(\)=>galleryManager\?\.open\(p\)\)/);
  assert.match(js,/selectedGalleryForProduct\(p\)/);
  assert.match(js,/galleryButton\.append\(document\.createTextNode\(kept===galleryCount/);
  assert.match(js,/box\.addEventListener\('change'/);
  assert.match(js,/const input=document\.createElement\('input'\)/);
  assert.match(js,/type:'SET_SUGGESTED_BASE'/);
  assert.match(css,/\.products-table \.library-item-row\.is-selected td\{/);
  assert.match(css,/\.products-table \.library-product-column\{/);
  assert.match(galleryCss,/\.gallery-open-button\{[^}]*width:auto;max-width:max-content/);
  assert.doesNotMatch(galleryCss,/\.gallery-open-button::before/);
});
