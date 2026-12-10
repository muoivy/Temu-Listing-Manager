import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=p=>readFile(path.join(root,p),'utf8');
test('Obsolete category/stock actions cannot appear in UI or runtime',async()=>{
 const [html,script,css,background,ops]=await Promise.all([
  read('public/dashboard.html'),read('src/dashboard/index.ts'),read('src/dashboard/dashboard.css'),
  read('src/background/index.ts'),read('src/seller/operations.ts')]);
 for(const name of ['ops-category','ops-stock']){
  assert.doesNotMatch(html,new RegExp(name));assert.doesNotMatch(script,new RegExp(name));
 }
 assert.doesNotMatch(css,/ops-category-filter|ops-category-gate/);
 assert.match(html,/id="ops-initial"/);assert.match(html,/id="ops-inactive-edit"/);assert.match(html,/id="ops-price"/);
 assert.doesNotMatch(script,/categoryReadiness|stock-candidate|category-ready/);
 assert.doesNotMatch(background,/annotateSellerCategoryReadiness|readyCategoryGoodsIds/);
 assert.match(background,/command.operation!=='price'/);
 assert.match(ops,/export type SellerOperation='price'/);
});
