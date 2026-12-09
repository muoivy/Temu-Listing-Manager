import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const policy=loadTs(path.join(root,'listings/history.ts'));
const {QueueEngine}=loadTs(path.join(root,'background/engine.ts'));
const {initialState}=loadTs(path.join(root,'data/state.ts'));
const DEFAULT='741070853918431';
const OTHER='741070853918432';
const oldProduct=(sourceGoodsId,usedAt='2026-11-18T10:00:00Z')=>({
 key:`741070853842947:${sourceGoodsId}`,mallId:'741070853842947',sourceGoodsId,shopName:'Competitor',scanId:'scan',
 rank:1,sold:10,soldText:'10',title:'Example',imageUrl:'https://img.kwcdn.com/main.jpg',productUrl:'https://www.temu.com/example',scannedAt:usedAt,usedAt,targetGoodsId:'610572464658661'
});
const receipt={goodsId:'610572464658661',sourceKey:'741070853842947:610239604690591',completedAt:'2026-11-18T10:00:00Z'};
test('history key is scoped by Seller Mall and Source Goods ID, not competitor Mall ID',()=>{
 assert.equal(policy.listingHistoryKey(DEFAULT,'610239604690591'),`${DEFAULT}:610239604690591`);
 assert.notEqual(policy.listingHistoryKey(DEFAULT,'610239604690591'),policy.listingHistoryKey(OTHER,'610239604690591'));
 assert.throws(()=>policy.listingHistoryKey('abc','610239604690591'),/Seller Mall ID/);
});
test('legacy v0.1.8 completed receipt and usedAt migrate ONCE to the user-confirmed Seller Mall',()=>{
 const products=[oldProduct('610239604690591')];
 const migrated=policy.legacyReceiptInputs(products,{[receipt.goodsId]:receipt});
 assert.equal(migrated.length,1);
 assert.equal(migrated[0].sourceGoodsId,'610239604690591');
 assert.equal(migrated[0].sellerMallId,DEFAULT);
 assert.equal(migrated[0].targetGoodsId,receipt.goodsId);
 assert.equal(migrated[0].legacyImported,true);
});
test('legacy usedAt product can be imported even if target receipt was already cleared from queue',()=>{
 const migrated=policy.legacyReceiptInputs([oldProduct('610239604690591')],{});
 assert.equal(migrated.length,1);
 assert.equal(migrated[0].targetGoodsId,'610572464658661');
});
test('legacy history with an absent product falls back to the source-key trailing Goods ID',()=>{
 const result=policy.legacyReceiptInputs([],{[receipt.goodsId]:receipt});
 assert.equal(result[0].sourceGoodsId,'610239604690591');
});
test('new explicit Mall receipts are NOT re-imported into the default Mall during legacy migration',()=>{
 const newReceipt={...receipt,sellerMallId:OTHER};
 assert.deepEqual(policy.legacyReceiptInputs([], {[receipt.goodsId]:newReceipt}),[]);
});
test('confirmed receipts attribute new submissions to the LOCKED batch Mall regardless of UI selection',()=>{
 const inputs=policy.confirmedReceiptInputs([],{[receipt.goodsId]:{...receipt,sellerMallId:OTHER}});
 assert.equal(inputs.length,1);
 assert.equal(inputs[0].sellerMallId,OTHER);
 assert.equal(inputs[0].legacyImported,false);
});
test('Mall A Submitted can be selected for Mall B but is locked for Mall A',()=>{
 const history=[{...policy.confirmedReceiptInputs([],{[receipt.goodsId]:receipt})[0],key:policy.listingHistoryKey(DEFAULT,'610239604690591')}];
 assert.equal(policy.submittedSourceIds(history,DEFAULT).has('610239604690591'),true);
 assert.equal(policy.submittedSourceIds(history,OTHER).has('610239604690591'),false);
});
test('Products from separate competitor shops with the same Source Goods ID share one Mall-scoped lock',()=>{
 const r={key:policy.listingHistoryKey(DEFAULT,'12345'),sellerMallId:DEFAULT,sourceGoodsId:'12345',sourceKey:'99:12345',targetGoodsId:'456',submittedAt:'2026-11-18T10:00:00Z'};
 assert.equal(policy.submittedSourceIds([r],DEFAULT).has('12345'),true);
});
test('source scans preserve old data but status is NOT decided by the global usedAt field',()=>{
 const dashboard=fs.readFileSync(path.join(root,'dashboard/index.ts'),'utf8');
 assert.match(dashboard,/const isSubmitted=\(p:SourceProduct\)=>submittedIds\.has\(p\.sourceGoodsId\)/);
 assert.doesNotMatch(dashboard,/box\.disabled=Boolean\(p\.usedAt\)/);
 assert.match(dashboard,/sellerMallId.*SCAN_SELLER|SCAN_SELLER.*sellerMallId/);
});
test('IndexedDB upgrades a separate listingHistory store and includes receipts in backup',()=>{
 const db=fs.readFileSync(path.join(root,'database/indexed-db.ts'),'utf8');
 const cfg=fs.readFileSync(path.join(root,'shared/config.ts'),'utf8');
 assert.match(cfg,/DB_VERSION=2/);
 assert.match(db,/createObjectStore\(LISTINGS/);
 assert.match(db,/createIndex\('sellerMallId'/);
 assert.match(db,/listingHistory},null,2/);
});
test('legacy migration checkpoint is only saved after the receipts database transaction commits',()=>{
 const source=fs.readFileSync(path.join(root,'background/index.ts'),'utf8');
 const a=source.indexOf('await saveListingHistory(imported);');
 const b=source.indexOf('await chrome.storage.local.set({[LEGACY_MIGRATION_KEY]');
 assert(a>0&&b>a);
});
test('QueueEngine persists Seller Mall ID with confirmed Submit receipt and clears the lock after Reset',async()=>{
 let stored=initialState(),now=Date.UTC(2026,10,18);
 const deps={read:async()=>structuredClone(stored),write:async v=>{stored=structuredClone(v)},
 prepareImage:async()=>({sha256:'test',name:'img.png',mime:'image/png',base64:'AQ==',size:1,width:500,height:500}),
 ensureAnchor:async()=>11,openWork:async()=>22,workTabExists:async()=>true,
 send:async(_id,req)=>req.action.type==='CHECK_SUBMISSION'?{ok:true,data:{evidence:{kind:'success-message',text:'Submitted',goodsId:req.action.goodsId,url:`https://seller.temu.com/product-info.html?goods_id=${req.action.goodsId}`,observedAt:new Date(now).toISOString()}}}:{ok:true,data:{eligible:true,clicked:true}},
 closeWork:async()=> 'closed',lease:async f=>f(),delay:async ms=>{now+=ms},now:()=>now,uuid:()=>String(++now)};
 const engine=new QueueEngine(deps);
 await engine.command({type:'LOAD_BATCH',batchId:'b2',sellerMallId:OTHER,items:[{sourceKey:'99:12345',goodsId:'',sourceOrder:0,productName:'Example',imageSource:'URL',images:['https://img.kwcdn.com/main.png']}],targets:[{goodsId:'555',eligible:true,orderIndex:0,page:1,statusText:'Product to be completed',approvedBasePrice:true}]});
 assert.equal((await engine.snapshot()).sellerMallId,OTHER);
 await engine.command({type:'SET_TIMING',timing:{stepDelayMs:1000,itemDelayMs:1000}});
 await engine.command({type:'START',windowId:1});await engine.settled();
 const finished=await engine.snapshot();
 assert.equal(finished.status,'Completed');
 assert.equal(finished.completionHistory['555'].sellerMallId,OTHER);
 await engine.command({type:'RESET_QUEUE'});
 const after=await engine.snapshot();
 assert.equal(after.sellerMallId,undefined);
 assert.equal(after.completionHistory['555'].sellerMallId,OTHER);
});
test('all 23 v0.1.8 submitted Source Goods IDs migrate for Mall A while staying available for Mall B',()=>{
 const products=Array.from({length:23},(_,i)=>oldProduct(String(610239604690591+i)));
 const history=Object.fromEntries(products.map((p,i)=>{
   const targetGoodsId=String(620200000000000+i);
   return [targetGoodsId,{goodsId:targetGoodsId,sourceKey:p.key,completedAt:p.usedAt}];
 }));
 const migrated=policy.legacyReceiptInputs(products,history);
 assert.equal(migrated.length,23);
 const indexed=migrated.map(r=>({...r,key:policy.listingHistoryKey(r.sellerMallId,r.sourceGoodsId)}));
 assert.equal(policy.submittedSourceIds(indexed,DEFAULT).size,23);
 assert.equal(policy.submittedSourceIds(indexed,OTHER).size,0);
 assert.equal(new Set(indexed.map(r=>r.key)).size,23);
});
test('backend rejects duplicate source by Seller Mall ledger before LOAD_BATCH',()=>{
 const bg=fs.readFileSync(path.join(root,'background/index.ts'),'utf8');
 assert.match(bg,/alreadySubmitted\.has\(p\.sourceGoodsId\)/);
 assert.match(bg,/SOURCE_DUPLICATE_GOODS_ID/);
 assert.match(bg,/snap\.sellerMallId!==mallId/);
 assert.match(bg,/sellerMallId:mallId,targetView:snap\.view\?\?'Incomplete',items,targets:snap\.targets/);
});
