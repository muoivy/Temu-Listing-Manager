import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {keywordProducts,allKeywordProducts}=loadTs(path.join(root,'src/source-research/keyword-view.ts'));
const product=(source,id)=>({source,productId:id,title:`${source} product`,imageUrl:'',
  productUrl:source==='amazon'?`https://www.amazon.com/dp/${id}`:`https://www.walmart.com/ip/${id}`,
  mainPriceUsd:2.99,rank:1,sponsored:false});
const shot=(source,keyword,products)=>({source,keyword,products,capturedAt:'date',
  seenCards:products.length,skippedFresh:0,missingPrice:0});

test('Keyword projection ignores another keyword and cards from the wrong marketplace without mutating saved data',()=>{
  const snapshots={amazon:shot('amazon','SOUP',[product('amazon','B000000001'),product('walmart','10321646')]),
    walmart:shot('walmart','popcorn',[product('walmart','10321646')])};
  const before=structuredClone(snapshots);
  const rows=keywordProducts('Soup',snapshots);
  assert.deepEqual(rows.map(row=>[row.source,row.productId,row.keyword]),[['amazon','B000000001','Soup']]);
  assert.deepEqual(snapshots,before);
  assert.notStrictEqual(rows[0],snapshots.amazon.products[0]);
  assert.deepEqual(keywordProducts('',snapshots),[]);
});

test('All keyword projection keeps the same product under different keywords and ignores mismatched record keys',()=>{
  const shared=product('amazon','B000000001');
  const records=[
    {key:'soup',keyword:'Soup',snapshots:{amazon:shot('amazon','Soup',[shared])}},
    {key:'popcorn',keyword:'Popcorn',snapshots:{amazon:shot('amazon','Popcorn',[shared])}},
    {key:'wrong-key',keyword:'Tea',snapshots:{amazon:shot('amazon','Tea',[shared])}},
  ];
  const before=structuredClone(records);
  const rows=allKeywordProducts(records);
  assert.deepEqual(rows.map(row=>[row.productId,row.keyword]),[['B000000001','Soup'],['B000000001','Popcorn']]);
  assert.deepEqual(records,before);
});
