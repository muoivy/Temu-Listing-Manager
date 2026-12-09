import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {QueueEngine}=loadTs(path.join(root,'background/engine.ts'));
const {initialState}=loadTs(path.join(root,'data/state.ts'));

async function uncertainSubmitFixture(){
  let stored=initialState(), now=Date.UTC(2026,10,19), confirmed=false;
  const sent=[];
  const deps={
    read:async()=>structuredClone(stored),write:async value=>{stored=structuredClone(value);},
    prepareImage:async()=>({sha256:'a'.repeat(64),name:'main.jpg',mime:'image/jpeg',base64:'AQID',size:3,width:500,height:500}),
    ensureAnchor:async()=>11,openWork:async()=>22,workTabExists:async()=>true,
    send:async(tabId,req)=>{
      sent.push({tabId,type:req.action.type});
      if(req.action.type==='INSPECT_LISTING')return {ok:true,data:{eligible:true}};
      if(req.action.type==='CHECK_SUBMISSION')return confirmed ? {ok:true,data:{evidence:{
        kind:tabId===11?'listing-status':'success-message',
        text:tabId===11?`Goods ID 301: In process`:'Product submitted successfully',
        goodsId:'301',url:tabId===11?'https://seller.temu.com/products.html':'https://seller.temu.com/product-info.html?goods_id=301',
        observedAt:new Date(now).toISOString()
      }}} : {ok:true,data:{text:'No confirmation yet'}};
      return {ok:true,data:{clicked:true}};
    },
    closeWork:async()=> 'closed',lease:async fn=>fn(),
    delay:async ms=>{now+=Math.max(ms,10000);},
    now:()=>now,uuid:()=>String(++now)
  };
  const engine=new QueueEngine(deps);
  await engine.command({type:'LOAD_BATCH',batchId:'batch-a',sellerMallId:'741070853918431',
    items:[{sourceKey:'source:1',sourceOrder:0,goodsId:'',productName:'Source item',imageSource:'URL',images:['https://img.kwcdn.com/main.jpg']}],
    targets:[{goodsId:'301',orderIndex:0,eligible:true,statusText:'Product to be completed',approvedBasePrice:true,page:2}]});
  await engine.command({type:'SET_TIMING',timing:{stepDelayMs:1000,itemDelayMs:1000}});
  return {engine,sent,allow:()=>{confirmed=true;}};
}

test('uncertain Submit is never sent again; Check result confirms and Resume closes without new Submit',async()=>{
  const f=await uncertainSubmitFixture();
  await f.engine.command({type:'START',windowId:1});await f.engine.settled();
  let state=await f.engine.snapshot();
  assert.equal(state.status,'Paused');
  assert.equal(state.items[0].status,'Error');
  assert.equal(state.items[0].submitAttempted,true);
  assert.equal(state.items[0].submitConfirmed,false);
  assert.equal(f.sent.filter(x=>x.type==='SUBMIT').length,1);
  await assert.rejects(()=>f.engine.command({type:'RETRY'}),{code:'CHECK_RESULT_REQUIRED'});
  assert.equal(f.sent.filter(x=>x.type==='SUBMIT').length,1);
  f.allow();
  state=await f.engine.command({type:'CHECK_RESULT'});
  assert.equal(state.status,'Paused');
  assert.equal(state.items[0].submitConfirmed,true);
  assert.equal(state.items[0].step,'close');
  assert.equal(state.items[0].status,'Paused');
  await f.engine.command({type:'RESUME'});await f.engine.settled();
  state=await f.engine.snapshot();
  assert.equal(state.status,'Completed');
  assert.equal(state.items[0].status,'Success');
  assert.equal(f.sent.filter(x=>x.type==='SUBMIT').length,1);
});

test('Check result without positive status preserves uncertain Submit and does not retry',async()=>{
  const f=await uncertainSubmitFixture();
  await f.engine.command({type:'START',windowId:1});await f.engine.settled();
  const before=f.sent.filter(x=>x.type==='SUBMIT').length;
  const state=await f.engine.command({type:'CHECK_RESULT'});
  assert.equal(state.status,'Paused');
  assert.equal(state.items[0].submitConfirmed,false);
  assert.equal(f.sent.filter(x=>x.type==='SUBMIT').length,before);
});
