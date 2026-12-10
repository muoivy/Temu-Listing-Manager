import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const dbApi=loadTs(path.join(root,'src/database/indexed-db.ts'));
const {DB_NAME,DB_VERSION}=loadTs(path.join(root,'src/shared/config.ts'));
const failure=(name,message=name)=>new DOMException(message,name);
const makeProduct=id=>({key:`123:${id}`,mallId:'123',sourceGoodsId:id,
  title:`Product ${id}`,scanId:'scan-123',rank:1,sold:1,scannedAt:'2026-11-23T03:00:00Z'});
const makeSession=id=>({scanId:id,mallId:'123',capturedAt:'2026-11-23T03:00:00Z',productsCount:1});

class FakeTransaction {
  constructor(db,names){this.db=db;this.names=Array.isArray(names)?names:[names];this.count=0;this.finishId=null;this.finished=false;this.oncomplete=null;this.onabort=null;this.onerror=null;this.error=null;}
  schedule(action){
    if(this.finished)throw failure('TransactionInactiveError');
    if(this.finishId!==null)clearTimeout(this.finishId);
    this.finishId=null;this.count++;
    const request={result:undefined,error:null,onsuccess:null,onerror:null};
    setTimeout(()=>{
      try {
        if(this.db.failNextRequest){this.db.failNextRequest=false;throw failure('UnknownError','Injected write failure');}
        request.result=action();request.onsuccess?.();
      }
      catch(error){request.error=error;request.onerror?.();this.error=error;this.onabort?.();}
      this.count--;
      if(this.count===0)this.finishId=setTimeout(()=>{
        this.finished=true;
        if(this.error)this.onabort?.();else this.oncomplete?.();
      },1);
    },0);
    return request;
  }
  objectStore(name){
    if(!this.names.includes(name)||!this.db.stores.has(name))throw failure('NotFoundError');
    const store=this.db.stores.get(name),tx=this;
    return {
      get:key=>tx.schedule(()=>store.rows.get(key)),
      getAll:()=>tx.schedule(()=>[...store.rows.values()]),
      put:record=>tx.schedule(()=>{store.rows.set(record[store.keyPath],structuredClone(record));return record[store.keyPath];}),
      delete:key=>tx.schedule(()=>store.rows.delete(key)),
      index:indexName=>{
        if(!store.indexes.has(indexName))throw failure('NotFoundError');
        return {getAll:match=>tx.schedule(()=>[...store.rows.values()].filter(x=>x[indexName]===match))};
      }
    };
  }
}
class FakeDatabase {
  constructor(){this.stores=new Map();this.closed=false;this.failNextRequest=false;this.onversionchange=null;this.onclose=null;}
  get objectStoreNames(){return {contains:name=>this.stores.has(name)};}
  createObjectStore(name,{keyPath}){
    if(this.stores.has(name))throw failure('ConstraintError');
    const store={keyPath,rows:new Map(),indexes:new Set()};this.stores.set(name,store);
    return {createIndex:index=>store.indexes.add(index)};
  }
  transaction(names){
    if(this.closed)throw failure('InvalidStateError','The database connection is closing.');
    for(const name of Array.isArray(names)?names:[names])if(!this.stores.has(name))throw failure('NotFoundError');
    return new FakeTransaction(this,names);
  }
  close(){this.closed=true;}
}
class FakeIndexedDB {
  current=null;openCalls=0;blocked=false;
  open(name,version){
    assert.equal(name,DB_NAME);assert.equal(version,DB_VERSION);
    this.openCalls++;
    const request={result:null,error:null,onupgradeneeded:null,onsuccess:null,onerror:null,onblocked:null};
    setTimeout(()=>{
      if(this.blocked){request.onblocked?.();return;}
      const isNew=!this.current;
      this.current??=new FakeDatabase();request.result=this.current;
      if(isNew)request.onupgradeneeded?.();
      request.onsuccess?.();
    },0);
    return request;
  }
  externalDelete(notify){
    const old=this.current;
    if(!old)return;
    old.closed=true;
    this.current=null;
    if(notify)old.onversionchange?.({oldVersion:2,newVersion:null});
  }
}
let storage;
function installFakeStorage(){
  storage=new FakeIndexedDB();globalThis.indexedDB=storage;
}
function disconnect(){
  storage?.current?.onversionchange?.({oldVersion:2,newVersion:null});
  delete globalThis.indexedDB;
}

test('Deleted IndexedDB with NO versionchange event: fresh research scan automatically reopens and recreates all four stores',async()=>{
  installFakeStorage();
  try {
    assert.deepEqual(await dbApi.productsAll(),[]);
    assert.equal(storage.openCalls,1);
    // Simulate deletion while MV3 worker still holds a cached, closed DB.
    const revisionBefore=dbApi.databaseConnectionRevision();
    storage.externalDelete(false);
    await dbApi.saveScan(makeSession('a'),[makeProduct('500')]);
    assert.equal(storage.openCalls,2,'must create a new connection after a stale handle throws InvalidStateError');
    assert(dbApi.databaseConnectionRevision()>revisionBefore,'other modules must invalidate in-memory receipt caches');
    assert.deepEqual([...storage.current.stores.keys()].sort(),['batches','listingHistory','products','scanSessions']);
    assert.deepEqual((await dbApi.productsAll()).map(x=>x.sourceGoodsId),['500']);
    assert.equal((await dbApi.scanSessions()).length,1);
  } finally {disconnect();}
});

test('Explicit versionchange after external Delete Database: next scan reopens fresh store and preserves read/write semantics',async()=>{
  installFakeStorage();
  try {
    await dbApi.saveScan(makeSession('a'),[makeProduct('111')]);
    storage.externalDelete(true);
    await dbApi.saveScan(makeSession('b'),[makeProduct('222')]);
    assert.deepEqual((await dbApi.productsAll()).map(x=>x.sourceGoodsId),['222']);
    assert.equal(storage.openCalls,2);
  }finally {disconnect();}
});

test('Unexpected or blocked database open returns specific error codes instead of UNKNOWN',async()=>{
  installFakeStorage();
  try {
    storage.blocked=true;
    await assert.rejects(()=>dbApi.productsAll(),e=>e.code==='DATABASE_BLOCKED');
    storage.blocked=false;
    const list=await dbApi.productsAll();
    assert.deepEqual(list,[]);
  }finally {disconnect();}
});

test('Database never wipes existing stores for a normal new scan and retains previous source metadata',async()=>{
  installFakeStorage();
  try {
    await dbApi.saveScan(makeSession('a'),[makeProduct('333')]);
    // Older metadata is normally added by the Seller ledger after the first scan.
    Object.assign(storage.current.stores.get('products').rows.get('123:333'),{
      usedAt:'2026-11-01T00:00:00Z'
    });
    await dbApi.saveScan(makeSession('b'),[{...makeProduct('333'),title:'Updated'}]);
    const products=await dbApi.productsAll();
    assert.equal(products.length,1);
    assert.equal(products[0].title,'Updated');
    assert.equal(products[0].usedAt,'2026-11-01T00:00:00Z');
    assert.equal((await dbApi.scanSessions()).length,2);
    assert.equal(storage.openCalls,1,'normal scans should reuse the valid connection');
  }finally {disconnect();}
});


test('A failing in-flight IndexedDB transaction surfaces the original code WITHOUT silently replaying its writes',async()=>{
  installFakeStorage();
  try {
    await dbApi.productsAll();
    storage.current.failNextRequest=true;
    await assert.rejects(()=>dbApi.saveScan(makeSession('failure'),[makeProduct('666')]),error=>
      error.code==='DATABASE_WRITE_FAILED' && /Chrome báo lỗi lưu/.test(error.message));
    assert.equal(storage.openCalls,1,'Do not retry transactions after a request or commit may have started');
  }finally {disconnect();}
});

test('Database errors are actionable in Vietnamese; unknown raw errors do not suppress original diagnostics',()=>{
  const {issueVi}=loadTs(path.join(root,'src/shared/ui-vi.ts'));
  assert.match(issueVi('DATABASE_BLOCKED'),/Reload extension/);
  assert.match(issueVi('DATABASE_QUOTA_EXCEEDED'),/dung lượng/);
  assert.match(issueVi('UNEXPECTED_ERROR','InvalidStateError: database connection is closing'),/InvalidStateError/);
});


test('Receipt synchronization revalidates cached history after a DB connection replacement',async()=>{
  const {readFileSync}=await import('node:fs');
  const src=readFileSync(path.join(root,'src/background/index.ts'),'utf8');
  assert.match(src,/reconciledConnectionRevision!==databaseConnectionRevision\(\)/);
  assert.match(src,/synchronizedReceipts\.clear\(\)/);
  assert.match(src,/await saveListingHistory\(pending\)/);
  const db=readFileSync(path.join(root,'src/database/indexed-db.ts'),'utf8');
  assert.doesNotMatch(db,/indexedDB\.deleteDatabase\s*\(/);
});


test('Single Get, image selection, rescan and repeat Get share exactly one durable Product record',async()=>{
  installFakeStorage();
  const img0='https://img.kwcdn.com/local-goods-image/test/main.png';
  const img1='https://img.kwcdn.com/local-goods-image/test/second.png';
  const img2='https://img.kwcdn.com/local-goods-image/test/third.png';
  const cap={...makeProduct('777'),imageUrl:img0,imageUrls:[img0,img1,img2],mallId:'123',shopName:'Shop Test',productUrl:'https://www.temu.com/item-g-777.html',captureMethod:'product-detail',capturedAt:'2026-12-10T10:00:00Z',price:25.29,priceText:'$25.29'};
  try{
    assert.equal(await dbApi.saveCapturedProduct(cap),'added');
    await dbApi.saveSuggestedBaseOverride(cap.key,35.12);
    await dbApi.saveImageSelection(cap.key,[img0,img2],img2);
    let row=(await dbApi.productsAll())[0];
    assert.equal(row.imageUrl,img2);assert.deepEqual(row.imageSelection.includedUrls,[img0,img2]);
    await dbApi.saveScan(makeSession('new-scan'),[{...makeProduct('777'),imageUrl:img0,price:27.00,priceText:'$27.00'}]);
    row=(await dbApi.productsAll())[0];
    assert.equal(row.imageUrl,img2);assert.deepEqual(row.imageUrls,[img0,img1,img2]);
    assert.equal(row.pricing.manualBasePrice,35.12);
    assert.equal(row.captureMethod,'product-detail');
    assert.equal(await dbApi.saveCapturedProduct({...cap,price:26.99,priceText:'$26.99'}),'updated');
    const all=await dbApi.productsAll();assert.equal(all.length,1);
    assert.equal(all[0].price,26.99);assert.equal(all[0].imageUrl,img2);
    assert.equal(all[0].pricing.manualBasePrice,35.12);
    await assert.rejects(()=>dbApi.saveImageSelection(cap.key,[],img0),error=>error.code==='GALLERY_SELECTION_INVALID');
  }finally{disconnect();}
});
