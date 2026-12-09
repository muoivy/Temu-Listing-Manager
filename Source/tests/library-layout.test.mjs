import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const css=fs.readFileSync(path.join(root,'src/dashboard/dashboard.css'),'utf8');
const code=fs.readFileSync(path.join(root,'src/dashboard/index.ts'),'utf8');
const html=fs.readFileSync(path.join(root,'public/dashboard.html'),'utf8');
test('Product Library reserves non-wrapping Sold column and caps visible title to two lines',()=>{
  assert.match(html,/class="products-table"/);
  assert.match(css,/\.products-table\{table-layout:fixed;min-width:1120px\}/);
  assert.match(css,/\.products-table th:nth-child\(3\)\{width:84px\}/);
  assert.match(css,/\.sold\{[^}]*white-space:nowrap\}/);
  assert.match(css,/\.product-title\{[^}]*-webkit-line-clamp:2/);
  assert.match(code,/link\.textContent=p\.title;link\.title=p\.title;/);
});
test('UI retains original product titles without the retired source-link column',()=>{
  assert.match(code,/const t3=elem\('td','sold',p\.soldText\|\|\(p\.sold>0/);
  assert.doesNotMatch(code,/teebiz|tSource/);
  assert.match(code,/const href=safeHref\(p\.productUrl\)/);
  assert.doesNotMatch(code,/link\.textContent=p\.title\.(?:slice|substring)\(/);
});
