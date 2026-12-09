import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {paginate,pageNumbers,LIBRARY_PAGE_SIZE}=loadTs(path.join(root,'src/dashboard/pagination.ts'));
const dashboard=fs.readFileSync(path.join(root,'src/dashboard/index.ts'),'utf8');
const html=fs.readFileSync(path.join(root,'public/dashboard.html'),'utf8');
const css=fs.readFileSync(path.join(root,'src/dashboard/dashboard.css'),'utf8');

test('library paginates at 25, with stable cross-page row order',()=>{
  assert.equal(LIBRARY_PAGE_SIZE,25);
  const items=Array.from({length:53},(_,i)=>i+1);
  assert.deepEqual(paginate(items,1).rows,items.slice(0,25));
  assert.deepEqual(paginate(items,2).rows,items.slice(25,50));
  assert.deepEqual(paginate(items,3).rows,items.slice(50));
  assert.equal(paginate(items,3).totalPages,3);
  assert.equal(paginate(items,3).from,51);
  assert.equal(paginate(items,3).to,53);
  assert.equal(paginate(items,999).page,3);
  assert.equal(paginate(items,0).page,1);
  assert.equal(paginate([],99).page,1);
  assert.equal(paginate([],99).from,0);
});
test('page controls display first, last, neighbors and ellipsis only when needed',()=>{
  assert.deepEqual(pageNumbers(1,1),[1]);
  assert.deepEqual(pageNumbers(2,3),[1,2,3]);
  assert.deepEqual(pageNumbers(6,14),[1,'...',5,6,7,'...',14]);
});
test('pagination only changes table rendering, not selected queue',()=>{
  assert.match(html,/id="scan-all"/);
  assert.match(html,/id="library-prev"/);
  assert.match(html,/id="library-next"/);
  assert.match(html,/id="library-page-numbers"/);
  assert.match(dashboard,/for\(const p of pageProducts\)/);
  assert.match(dashboard,/for\(const row of rows\)selection\.add\(row\.key\)/);
  assert.match(dashboard,/sortLibraryProducts\(allProducts\.filter\(p=>chosen\.has\(p\.key\)\),currentFilters\(\)\.sort\)/);
  assert.match(dashboard,/for\(const p of pageProducts\)selection\.delete\(p\.key\)/);
  assert.match(dashboard,/else if\(count==='page'\)\{/);
  assert.match(dashboard,/const selection=deleteMode\?deleteChosen:chosen/); // avoid dangling else nesting into the per-row if
  assert.match(css,/\.products-table th:nth-child\(3\)\{width:84px\}/);
  assert.match(css,/\.sold\{[^}]*white-space:nowrap/);
});
