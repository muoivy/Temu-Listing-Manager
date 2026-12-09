import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {QueueEngine}=loadTs(path.join(root,'background/engine.ts'));
const {initialState}=loadTs(path.join(root,'data/state.ts'));

function fixture({items=3,workEvidence=true,manualEvidence=false}={}) {
  let state=initialState(),now=Date.UTC(2026,10,19),tab=31,anchorCalls=0;
  const calls=[],opened=[],confirmed=[];
  const deps={
    read:async()=>structuredClone(state),write:async next=>{state=structuredClone(next);},
    prepareImage:async()=>({sha256:'c'.repeat(64),name:'main.png',mime:'image/png',base64:'AQID',size:3,width:500,height:500}),
    ensureAnchor:async()=>{anchorCalls++;return 7;},
    openWork:async owner=>{opened.push(owner.goodsId);return tab++;},
    workTabExists:async()=>true,
    send:async(tabId,req)=>{
      const {type,goodsId}=req.action;
      calls.push({type,tabId,goodsId,lookup:req.action.lookup});
      if(type==='SUBMIT') {confirmed.push(goodsId);return {ok:true,data:{clicked:true}};}
      if(type==='CHECK_SUBMISSION') {
        if(tabId===7 && manualEvidence)return {ok:true,data:{evidence:{kind:'listing-status',goodsId,text:`Goods ID ${goodsId}: Under review`,url:'https://seller.temu.com/products.html',observedAt:new Date(now).toISOString()}}};
        if(tabId!==7 && workEvidence)return {ok:true,data:{evidence:{kind:'success-message',goodsId,text:'Product submitted successfully',url:`https://seller.temu.com/product-info.html?goods_id=${goodsId}`,observedAt:new Date(now).toISOString()}}};
        return {ok:true,data:{text:'Not yet confirmed'}};
      }
      return {ok:true,data:{clicked:true}};
    },
    closeWork:async()=> 'closed',lease:async fn=>fn(),
    delay:async ms=>{now+=ms;},now:()=>now,uuid:()=>String(++now)
  };
  const engine=new QueueEngine(deps);
  const source=Array.from({length:items},(_,i)=>({goodsId:'',sourceKey:`competitor:source-${i}`,sourceOrder:i,productName:`Product ${i}`,imageSource:'URL',images:['https://img.kwcdn.com/abc.png']}));
  const targets=Array.from({length:items},(_,i)=>({goodsId:String(90000+i),orderIndex:i,eligible:true,approvedBasePrice:true,statusText:'Product to be completed',page:Math.floor(i/25)+1}));
  return {engine,source,targets,calls,opened,confirmed,get anchorCalls(){return anchorCalls;}};
}
async function loadAndRun(f){
  await f.engine.command({type:'LOAD_BATCH',batchId:'direct-batch',sellerMallId:'741070853918431',items:f.source,targets:f.targets});
  await f.engine.command({type:'SET_TIMING',timing:{stepDelayMs:1000,itemDelayMs:1000}});
  await f.engine.command({type:'START',windowId:1});
  await f.engine.settled();
  return f.engine.snapshot();
}

test('50 source items open saved Goods IDs sequentially across 3 pages, no per-item Products lookup',async()=>{
  const f=fixture({items:50});const state=await loadAndRun(f);
  assert.equal(state.status,'Completed');
  assert.equal(state.targetCursor,50);
  assert.equal(state.items.filter(i=>i.status==='Success').length,50);
  assert.deepEqual(f.opened,f.targets.map(t=>t.goodsId));
  assert.deepEqual(f.confirmed,f.targets.map(t=>t.goodsId));
  assert.equal(f.anchorCalls,0,'No Seller Products refresh or pagination during normal batch');
  assert.equal(f.calls.filter(c=>c.type==='INSPECT_LISTING').length,0);
  assert.equal(f.calls.filter(c=>c.type==='CHECK_SUBMISSION'&&c.tabId===7).length,0);
  assert.equal(Object.keys(state.completionHistory).length,50);
});

test('when editor has no success proof, pause safely without opening or searching Seller Products',async()=>{
  const f=fixture({items:2,workEvidence:false});const state=await loadAndRun(f);
  assert.equal(state.status,'Paused');
  assert.equal(state.items[0].submitAttempted,true);
  assert.equal(state.items[0].submitConfirmed,false);
  assert.equal(state.items[0].error?.code,'SUBMIT_RESULT_UNKNOWN');
  assert.equal(state.items[1].status,'Pending');
  assert.equal(f.anchorCalls,0);
  assert.deepEqual(f.opened,['90000']);
  assert.deepEqual(f.confirmed,['90000']);
  await assert.rejects(f.engine.command({type:'RETRY'}),{code:'CHECK_RESULT_REQUIRED'});
  assert.deepEqual(f.confirmed,['90000'],'Retry must never click Submit a second time');
});

test('explicit Check result remains the only opt-in path for old unverified submissions',async()=>{
  const f=fixture({items:1,workEvidence:false,manualEvidence:true});
  let state=await loadAndRun(f);
  assert.equal(state.status,'Paused');assert.equal(f.anchorCalls,0);
  state=await f.engine.command({type:'CHECK_RESULT'});
  assert.equal(state.items[0].submitConfirmed,true);
  assert.equal(state.items[0].step,'close');
  assert.equal(f.anchorCalls,1,'Products fallback is only activated by Check result');
  await f.engine.command({type:'RESUME'});await f.engine.settled();
  state=await f.engine.snapshot();
  assert.equal(state.status,'Completed');
  assert.deepEqual(f.confirmed,['90000']);
});

test('normal content confirmation cannot accept an old Products-list status as success',()=>{
  const adapter=readFileSync(path.join(root,'content/adapter.ts'),'utf8');
  const engine=readFileSync(path.join(root,'background/engine.ts'),'utf8');
  assert.match(adapter,/if\(lookup && location\.pathname==='\/products\.html'\)/);
  assert.match(engine,/result\.data\?\.evidence\?\.kind==='success-message'/);
  assert.match(engine,/if\(allowManualProductsLookup\)/);
  assert.doesNotMatch(engine.slice(engine.indexOf("if(item.step==='preflight')"),engine.indexOf('const owner=this.owner(item);')),/ensureAnchor|INSPECT_LISTING/);
});
