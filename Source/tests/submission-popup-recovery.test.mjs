import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {QueueEngine}=loadTs(path.join(root,'background/engine.ts'));
const {initialState}=loadTs(path.join(root,'data/state.ts'));

test('after extension reload, Check result reads old owned popup and Resume completes without Products search or second Submit',async()=>{
  let saved=initialState(),now=Date.UTC(2026,10,20),canReadSuccess=false,anchors=0,readChecks=0;
  const sent=[];
  const deps={
    read:async()=>structuredClone(saved),write:async state=>{saved=structuredClone(state);},
    prepareImage:async()=>({sha256:'d'.repeat(64),name:'main.png',mime:'image/png',base64:'AQID',size:3,width:600,height:600}),
    ensureAnchor:async()=>{anchors++;return 999;},openWork:async()=>18,
    // Simulates extension.reload() clearing the session owner epoch.
    workTabExists:async()=>false,
    readSubmissionTab:async(tabId,owner)=>{readChecks++;return tabId===18 && owner.goodsId==='105';},
    send:async(tabId,request)=>{
      sent.push({tabId,action:request.action.type});
      if(request.action.type==='CHECK_SUBMISSION')return canReadSuccess ? {ok:true,data:{evidence:{
        kind:'success-message',text:'Submission successful. Your submission is being processed.',
        goodsId:'105',url:'https://seller.temu.com/products.html',observedAt:new Date(now).toISOString()
      }}} : {ok:true,data:{text:'No confirmation yet'}};
      return {ok:true,data:{clicked:true}};
    },
    closeWork:async()=> 'kept-open',lease:async work=>work(),
    delay:async ms=>{now+=Math.max(ms,5000);},now:()=>now,uuid:()=>String(++now)
  };
  const engine=new QueueEngine(deps);
  await engine.command({type:'LOAD_BATCH',batchId:'b-1',sellerMallId:'741070853918431',
    items:[{goodsId:'',sourceKey:'source-a',sourceOrder:0,productName:'Product A',imageSource:'URL',images:['https://img.kwcdn.com/a.png']}],
    targets:[{goodsId:'105',orderIndex:0,page:2,eligible:true,approvedBasePrice:true,statusText:'Product to be completed'}]});
  await engine.command({type:'SET_TIMING',timing:{stepDelayMs:1000,itemDelayMs:1000}});
  await engine.command({type:'START',windowId:5});await engine.settled();
  let state=await engine.snapshot();
  assert.equal(state.status,'Paused');assert.equal(state.items[0].error?.code,'SUBMIT_RESULT_UNKNOWN');
  assert.equal(sent.filter(x=>x.action==='SUBMIT').length,1);
  assert.equal(readChecks,0,'An old-session tab is never authorized for automatic processing');
  canReadSuccess=true;
  state=await engine.command({type:'CHECK_RESULT'});
  assert.equal(state.items[0].submitConfirmed,true);
  assert.equal(state.items[0].step,'close');
  assert.equal(anchors,0,'Explicit editor popup evidence prevents any Products lookup');
  assert.ok(readChecks>0);
  await engine.command({type:'RESUME'});await engine.settled();
  state=await engine.snapshot();
  assert.equal(state.status,'Completed');
  assert.equal(state.items[0].status,'Success');
  assert.equal(state.items[0].tabCleanup,'kept-open');
  assert.equal(sent.filter(x=>x.action==='SUBMIT').length,1);
});
