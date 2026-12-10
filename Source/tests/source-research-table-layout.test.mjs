import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const htmlFile=new URL('../public/source-research.html',import.meta.url);
const pageFile=new URL('../src/source-research/page.ts',import.meta.url);
const cssFile=new URL('../src/source-research/source-research.css',import.meta.url);

test('Source Research displays six columns without separate Source or Link headers',async()=>{
  const html=await readFile(htmlFile,'utf8');
  const headers=[...html.matchAll(/<th>([^<]+)<\/th>/g)].map(m=>m[1]);
  assert.deepEqual(headers,['STT','Sản phẩm','Giá chính (USD)','Bought/tháng','Ratings','Product ID']);
  assert.match(html,/id="source-product-rows"><tr><td colspan="6"/);
  assert.doesNotMatch(html,/<th>\s*(?:Nguồn|Link)\s*<\/th>/);
  assert.match(html,/id="research-version">v\d+\.\d+\.\d+<\/span>/);
});

test('Source Research title opens original product in new tab; no redundant link cell',async()=>{
  const page=await readFile(pageFile,'utf8');
  const render=page.split('function renderProducts():void {')[1]?.split('function checkCapture(')[0]??'';
  assert.ok(render,'Product renderer is present');
  assert.match(render,/td\.colSpan=6/);
  assert.match(render,/makeElement\('a','product-name product-link',product\.title\)/);
  assert.match(render,/name\.href=url\.href;name\.target='_blank';name\.rel='noopener noreferrer'/);
  assert.match(render,/url\.protocol==='https:'\s*&&\s*url\.origin===SOURCE_CONFIG\[product\.source\]\.origin/);
  assert.match(render,/SOURCE_CONFIG\[product\.source\]\.label}/);
  assert.match(render,/viewingAllKeywords\?` · Từ khóa: \$\{product\.keyword}`:''/);
  assert.doesNotMatch(render,/Xem nguồn|linkCell|source-label/);
  // Exported CSV continues to carry the original source and URL (table layout only).
  assert.match(page,/\['Source','Keyword','Rank','Product ID','Title'/);
  assert.match(page,/p\.imageUrl,p\.productUrl/);
  const css=await readFile(cssFile,'utf8');
  assert.match(css,/\.product-link:hover,\.product-link:focus-visible/);
  assert.match(css,/\.product-link\{[^}]*white-space:normal/);
});
