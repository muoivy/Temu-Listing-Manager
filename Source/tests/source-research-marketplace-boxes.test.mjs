import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const root=new URL('../',import.meta.url);
const read=path=>readFile(new URL(path,root),'utf8');

test('Each marketplace has exactly one combined selection, connection, and progress box',async()=>{
  const html=await read('public/source-research.html');
  const cards=[...html.matchAll(/<label class="site-checkbox">([\s\S]*?)<\/label>/g)].map(match=>match[1]);
  assert.equal(cards.length,2,'Amazon and Walmart each have one selectable card');
  const [amazon,walmart]=cards;
  assert.match(amazon,/id="site-amazon"/);
  assert.match(amazon,/id="amazon-tab"/);
  assert.match(amazon,/id="amazon-progress"/);
  assert.doesNotMatch(amazon,/walmart-tab|walmart-progress/);
  assert.match(walmart,/id="site-walmart"/);
  assert.match(walmart,/id="walmart-tab"/);
  assert.match(walmart,/id="walmart-progress"/);
  assert.doesNotMatch(walmart,/amazon-tab|amazon-progress/);
  assert.equal((html.match(/class="site-checkbox inactive"/g)??[]).length,1,'Instacart has one coming-soon card');
  assert.doesNotMatch(html,/class="sites-status"|class="site-status"/,'No duplicate second status row');
  for(const id of ['site-amazon','site-walmart','amazon-tab','walmart-tab','amazon-progress','walmart-progress']){
    assert.equal((html.match(new RegExp(`id="${id}"`,'g'))??[]).length,1,`Unique ID: ${id}`);
  }
});

test('Per-source status logic still uses unchanged IDs and highlights errors in the same box',async()=>{
  const [page,css]=await Promise.all([
    read('src/source-research/page.ts'),read('src/source-research/source-research.css'),
  ]);
  assert.match(page,/\$\(`\$\{source\}-progress`\)/);
  assert.match(page,/classList\.toggle\('error',message\.startsWith\('Lỗi:'\)\)/);
  assert.match(page,/\$\(`\$\{source\}-tab`\)/);
  assert.match(css,/\.site-connection\{/);
  assert.match(css,/\.site-progress\.error\{/);
  assert.doesNotMatch(css,/\.sites-status\{|\.site-status\{/);
  assert.match(css,/@media\(max-width:900px\)[^\n]*\.marketplaces\{grid-template-columns:1fr\}/);
});
