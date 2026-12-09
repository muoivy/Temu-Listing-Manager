/** Exercises the actual IndexedDB module with atomic readwrite transactions. */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
import {FakeSourceKeywordIndexedDB} from './helpers/fake-source-keyword-idb.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const db=new FakeSourceKeywordIndexedDB();
globalThis.indexedDB=db;
const api=loadTs(path.join(root,'src/source-research/keyword-db.ts'));
const shot=(source,keyword,title,price=1.99)=>({source,keyword,capturedAt:'date',products:[{source,productId:source==='amazon'?'B000000001':'10321646',title,productUrl:source==='amazon'?'https://www.amazon.com/dp/B000000001':'https://www.walmart.com/ip/10321646',imageUrl:'',mainPriceUsd:price,rank:1,sponsored:false}],seenCards:1,skippedFresh:0,missingPrice:0,complete:true});
const page={startPage:1,pageCount:3,pageStep:1};

test('Keyword records are case-insensitive and concurrent site checkpoints preserve both sources',async()=>{
  assert.equal(api.keywordKey('  Campbell  Soup  '),'campbell soup');
  await api.ensureKeyword('Campbell Soup',page);
  await Promise.all([
    api.saveSourceSnapshot('Campbell Soup','amazon',shot('amazon','Campbell Soup','A')),
    api.saveSourceSnapshot('campbell soup','walmart',shot('walmart','campbell soup','W')),
  ]);
  const record=await api.loadKeyword('CAMPBELL soup');
  assert.equal(record.snapshots.amazon.products[0].title,'A');
  assert.equal(record.snapshots.walmart.products[0].title,'W');
  assert.equal((await api.listKeywords()).length,1,'No duplicate case variants');
});

test('New keyword retains old keyword and deleting a single record does not destroy the other',async()=>{
  await api.ensureKeyword('popcorn',page);
  await api.saveSourceSnapshot('popcorn','amazon',shot('amazon','popcorn','Popcorn',3.99));
  assert.equal((await api.loadKeyword('Campbell Soup')).snapshots.amazon.products[0].title,'A');
  assert.equal((await api.loadKeyword('popcorn')).snapshots.amazon.products[0].title,'Popcorn');
  await api.deleteKeyword('popcorn');
  assert.equal(await api.loadKeyword('popcorn'),undefined);
  assert.equal((await api.loadKeyword('campbell soup')).snapshots.walmart.products[0].title,'W');
});

test('Legacy v1 storage snapshots for two different keywords migrate independently, never overwrite newer DB data',async()=>{
  await api.importLegacyResearch({schema:1,lastKeyword:'soup',paging:{startPage:1,pageCount:3,pageStep:1,maxPage:60},snapshots:{
    amazon:shot('amazon','soup','Legacy Soup'),walmart:shot('walmart','popcorn','Legacy Popcorn'),
  }});
  assert.equal((await api.loadKeyword('soup')).snapshots.amazon.products[0].title,'Legacy Soup');
  assert.equal((await api.loadKeyword('popcorn')).snapshots.walmart.products[0].title,'Legacy Popcorn');
  await api.saveSourceSnapshot('soup','amazon',shot('amazon','soup','Updated Soup'));
  await api.importLegacyResearch({schema:1,lastKeyword:'soup',snapshots:{amazon:shot('amazon','soup','Legacy Soup')}});
  assert.equal((await api.loadKeyword('soup')).snapshots.amazon.products[0].title,'Updated Soup','Legacy migration cannot replace newer data');
  assert.deepEqual(api.migratePageSettings({startPage:5,pageCount:3,pageStep:2,maxPage:10}),{startPage:5,pageCount:3,pageStep:2});
  assert.deepEqual(api.migratePageSettings({startPage:59,pageCount:3,pageStep:2,maxPage:60}),page,'Invalid old plan uses defaults');
});

test('Mismatch source/keyword is rejected before writing; database values remain intact',async()=>{
  await assert.rejects(api.saveSourceSnapshot('soup','amazon',shot('walmart','soup','Wrong')),/khác/);
  await assert.rejects(api.saveSourceSnapshot('soup','amazon',shot('amazon','popcorn','Wrong')),/khác/);
  assert.equal((await api.loadKeyword('soup')).snapshots.amazon.products[0].title,'Updated Soup');
});
