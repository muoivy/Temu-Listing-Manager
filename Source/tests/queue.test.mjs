import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {QueueEngine}=loadTs(path.join(root,'background/engine.ts'));
const {initialState}=loadTs(path.join(root,'data/state.ts'));
function sellerTarget(goodsId,eligible,orderIndex){return {goodsId,eligible,orderIndex,page:1,statusText:eligible?'Product to be completed':'In process',approvedBasePrice:true};}
function makeEngine(options={}){
  let stored=initialState(),now=Date.UTC(2026,10,18);const submitted=[];const inspected=[];
  const deps={
    read:async()=>structuredClone(stored),write:async v=>{stored=structuredClone(v);},
    ...(options.verifySellerMall?{verifySellerMall:options.verifySellerMall}:{}),
    prepareImage:async()=>({sha256:'sha-test',name:'main.jpg',mime:'image/jpeg',base64:'AQID',size:3,width:500,height:500}),
    ensureAnchor:async()=>11,openWork:async owner=>{assert.match(owner.goodsId,/^\d+$/);return 22;},
    workTabExists:async()=>true,
    send:async(_tab,req)=>{
      const a=req.action;
      if(a.type==='SUBMIT')submitted.push(a.goodsId);
      if(a.type==='CHECK_SUBMISSION')return {ok:true,data:{evidence:{kind:'success-message',text:'Product submitted successfully',goodsId:a.goodsId,url:`https://seller.temu.com/product-info.html?goods_id=${a.goodsId}`,observedAt:new Date(now).toISOString()}}};
      return {ok:true,data:{clicked:true}};
    },
    closeWork:async()=> 'closed',lease:async fn=>fn(),delay:async(ms)=>{now+=ms;},now:()=>now,uuid:()=>String(++now)
  };
  return {engine:new QueueEngine(deps),get:()=>stored,submitted,inspected};
}
async function load(engine,targetRows,sourceCount=2){
  const items=Array.from({length:sourceCount},(_,i)=>({sourceKey:`1199:${i+1}`,sourceOrder:i,goodsId:'',productName:`Source ${i+1}`,imageSource:'URL',images:['https://img.kwcdn.com/main.jpg']}));
  await engine.command({type:'LOAD_BATCH',batchId:'batch-123',items,targets:targetRows});
  await engine.command({type:'SET_TIMING',timing:{stepDelayMs:1000,itemDelayMs:1000}});
}
test('skips ineligible Seller rows without consuming or reordering source products',async()=>{
  const {engine,submitted,inspected}=makeEngine();
  await load(engine,[sellerTarget('111',false,0),{...sellerTarget('222',true,1),approvedBasePrice:false},sellerTarget('333',true,2),sellerTarget('444',true,3)]);
  await engine.command({type:'START',windowId:1});await engine.settled();
  const state=await engine.snapshot();
  assert.equal(state.status,'Completed');assert.deepEqual(submitted,['333','444']);
  assert.deepEqual(inspected,[]); // No per-item Seller Products lookup
  assert.deepEqual(state.skippedTargets.map(t=>t.goodsId),['111','222']);
  assert.deepEqual(state.items.map(i=>i.goodsId),['333','444']);
  assert(state.items.every(i=>i.status==='Success'&&i.submitConfirmed));
  assert.equal(state.completionHistory['333'].sourceKey,'1199:1');assert.equal(state.completionHistory['444'].sourceKey,'1199:2');
});
test('pauses when Seller target rows run out and keeps unused source product',async()=>{
  const {engine,submitted}=makeEngine();await load(engine,[sellerTarget('111',false,0)],1);
  await engine.command({type:'START',windowId:1});await engine.settled();
  const state=await engine.snapshot();
  assert.equal(state.status,'Paused');assert.equal(state.items[0].status,'Paused');
  assert.equal(state.items[0].goodsId,'');assert.deepEqual(submitted,[]);assert.equal(state.targetCursor,1);
});
test('processes eligible Seller targets in global order across different pages',async()=>{
  const {engine,submitted}=makeEngine();
  const targets=[{...sellerTarget('501',true,3),page:1},{...sellerTarget('601',true,26),page:2}];
  await load(engine,targets,2);
  await engine.command({type:'START',windowId:1});await engine.settled();
  const state=await engine.snapshot();
  assert.equal(state.status,'Completed');
  assert.deepEqual(submitted,['501','601']);
  assert.deepEqual(state.items.map(item=>item.goodsId),['501','601']);
  assert.equal(state.targetCursor,2);
  assert.equal(state.skippedTargets.length,0);
});
test('does not reuse or mark source when eligible Seller targets are exhausted',async()=>{
  const {engine,submitted}=makeEngine();
  await load(engine,[{...sellerTarget('501',true,3),page:1}],2);
  await engine.command({type:'START',windowId:1});await engine.settled();
  const state=await engine.snapshot();
  assert.equal(state.status,'Paused');
  assert.deepEqual(submitted,['501']);
  assert.deepEqual(state.items.map(item=>item.status),['Success','Paused']);
  assert.equal(state.items[1].goodsId,'');
});

test('Automatic Mall guard pauses Initial Listing before Submit when Temu switches shops',async()=>{
  let checks=0;const observed=[];
  const {engine,submitted}=makeEngine({verifySellerMall:async(mallId,windowId)=>{
    observed.push({mallId,windowId});
    if(++checks>=4)throw new Error('Seller switched from DATG to Fillinus Thov');
  }});
  await load(engine,[sellerTarget('331',true,0)],1);
  await engine.command({type:'START',windowId:2});await engine.settled();
  const state=await engine.snapshot();
  assert.equal(state.status,'Paused');
  assert.deepEqual(submitted,[]);
  assert.equal(state.items[0].submitAttempted,false);
  assert(checks>=4);
  assert(observed.every(p=>p.mallId==='741070853918431'&&p.windowId===2));
});
test('Automatic Mall guard permits a single-shop batch and verifies all steps',async()=>{
  const checks=[];
  const {engine,submitted}=makeEngine({verifySellerMall:async(mallId,windowId)=>checks.push([mallId,windowId])});
  await load(engine,[sellerTarget('332',true,0)],1);
  await engine.command({type:'START',windowId:2});await engine.settled();
  assert.equal((await engine.snapshot()).status,'Completed');
  assert.deepEqual(submitted,['332']);
  assert(checks.length>=7);
});
