import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helper.mjs';
const {PriceUpdateEngine}=loadTs(new URL('../src/background/price-update-engine.ts',import.meta.url).pathname);
const now=Date.parse('2026-12-04T03:00:00Z'),date=new Date(now).toISOString();
const title='Strawberry Fruit and Yogurt Snacks Value Pack, 20 Packs';
const item={id:'300:400:500:0',goodsId:'400',skuId:'500',skuIds:['500'],productTitle:title,sourceKey:'100:200',sourceGoodsId:'200',oldBasePrice:99,newBasePrice:35.12,priceOrigin:'estimated',page:1,status:'ready',reason:'ready',step:'prepare',submitAttempted:false,confirmAttempted:false};
const plan=()=>({id:'plan-1',sellerMallId:'300',tabId:12,windowId:1,capturedAt:date,settings:{model:'promotion-plus-add-on',estimatedAddOnUsd:3,targetDifferenceUsd:0,promotionPercent:15},items:[structuredClone(item)]});
const evidence=t=>({kind:'processing-popup',sellerMallId:t.sellerMallId,goodsId:t.goodsId,skuId:t.skuId,productTitle:t.productTitle,oldBasePrice:t.oldBasePrice,newBasePrice:t.newBasePrice,observedAt:date,text:'A new base price you applied is being processed'});
const ok=(state,extra={})=>({ok:true,data:{priceResult:{state,...extra}}});
const submitted=t=>ok('submitted',{evidence:evidence(t)});
function harness(options={}){
  let stored=options.stored?structuredClone(options.stored):undefined,uuid=0;
  const calls=[],saves=[];
  const deps={load:async()=>structuredClone(stored),save:async next=>{
    if(options.save)await options.save(next,stored);
    stored=structuredClone(next);saves.push(structuredClone(next));
  },verify:async p=>{if(options.verify)await options.verify(p);},send:async(p,run,command,action)=>{
    calls.push({type:action.type,target:structuredClone(action.target),checkpoint:structuredClone(stored)});
    if(options.send)return await options.send(action,stored,calls);
    return action.type==='PRICE_PREPARE'?ok('prepared'):action.type==='PRICE_SUBMIT'||action.type==='PRICE_CONFIRM'?submitted(action.target):action.type==='PRICE_CHECK'?ok('not-observed'):ok('dismissed');
  },lease:async job=>await job(),delay:async()=>{},now:()=>now,uuid:()=>`id-${++uuid}`,timing:async()=>({stepDelayMs:0,itemDelayMs:0})};
  return {engine:new PriceUpdateEngine(deps),calls,saves,stored:()=>stored,deps};
}
async function waitFor(h,status){
  for(let i=0;i<300;i++){
    const state=await h.engine.snapshot();if(state.status===status){await new Promise(r=>setImmediate(r));return state;}
    await new Promise(r=>setImmediate(r));
  }
  assert.fail(`No ${status} state: ${JSON.stringify(await h.engine.snapshot())}`);
}
async function run(h){await h.engine.prepare(plan());await h.engine.start('plan-1',[item.id]);}

test('direct Submit path persists intent before click and receipt before OK',async()=>{
  const h=harness();await run(h);const state=await waitFor(h,'Completed');
  assert.deepEqual(h.calls.map(c=>c.type),['PRICE_PREPARE','PRICE_SUBMIT','PRICE_DISMISS']);
  assert.equal(h.calls[1].checkpoint.plan.items[0].submitAttempted,true);
  assert.equal(h.calls[2].checkpoint.receipts.length,1);
  assert.equal(h.calls[2].checkpoint.plan.items[0].step,'dismiss');
  assert.equal(state.plan.items[0].status,'submitted');assert.equal(state.receipts[0].newBasePrice,35.12);
  assert.equal(state.receipts.length,1);
  await h.engine.reset();assert.equal((await h.engine.snapshot()).receipts.length,1);
});
test('optional Confirm is handled exactly once with durable confirmation intent',async()=>{
  const h=harness({send:async(a,s)=>{
    if(a.type==='PRICE_PREPARE')return ok('prepared');
    if(a.type==='PRICE_SUBMIT')return ok('confirmation-required');
    if(a.type==='PRICE_CONFIRM'){assert.equal(s.plan.items[0].confirmAttempted,true);return submitted(a.target);}
    return ok('dismissed');
  }});await run(h);await waitFor(h,'Completed');
  assert.deepEqual(h.calls.map(c=>c.type),['PRICE_PREPARE','PRICE_SUBMIT','PRICE_CONFIRM','PRICE_DISMISS']);
});
test('lost Submit response pauses as uncertain and never retries or resets the write',async()=>{
  const h=harness({send:async a=>a.type==='PRICE_PREPARE'?ok('prepared'):a.type==='PRICE_CHECK'?ok('not-observed'):Promise.reject(Error('disconnected'))});
  await run(h);let s=await waitFor(h,'Paused');assert.equal(s.plan.items[0].status,'uncertain');
  await assert.rejects(h.engine.retry(),/Không có bước lỗi|chưa rõ/);await assert.rejects(h.engine.resume(),/Kiểm tra kết quả/);
  await assert.rejects(h.engine.reset(),/chưa rõ/);
  s=await h.engine.checkResult();assert.equal(s.plan.items[0].status,'uncertain');
  assert.equal(h.calls.filter(c=>c.type==='PRICE_SUBMIT').length,1);
});
test('Check recovers processing evidence and Resume only acknowledges OK',async()=>{
  const h=harness({send:async a=>a.type==='PRICE_PREPARE'?ok('prepared'):a.type==='PRICE_SUBMIT'?Promise.reject(Error('lost')):a.type==='PRICE_CHECK'?submitted(a.target):ok('dismissed')});
  await run(h);await waitFor(h,'Paused');let s=await h.engine.checkResult();assert.equal(s.plan.items[0].step,'dismiss');assert.equal(s.receipts.length,1);
  await h.engine.resume();await waitFor(h,'Completed');
  assert.equal(h.calls.filter(c=>c.type==='PRICE_SUBMIT').length,1);assert.equal(h.calls.filter(c=>c.type==='PRICE_DISMISS').length,1);
});
test('Check can recover a verified confirmation popup without replaying Submit',async()=>{
  const h=harness({send:async a=>a.type==='PRICE_PREPARE'?ok('prepared'):a.type==='PRICE_SUBMIT'?Promise.reject(Error('lost')):a.type==='PRICE_CHECK'?ok('confirmation-required'):a.type==='PRICE_CONFIRM'?submitted(a.target):ok('dismissed')});
  await run(h);await waitFor(h,'Paused');const s=await h.engine.checkResult();assert.equal(s.plan.items[0].step,'confirm');assert.equal(s.plan.items[0].confirmAttempted,false);
  await h.engine.resume();await waitFor(h,'Completed');
  assert.equal(h.calls.filter(c=>c.type==='PRICE_SUBMIT').length,1);assert.equal(h.calls.filter(c=>c.type==='PRICE_CONFIRM').length,1);
});
test('lost Confirm response is never replayed even when a confirmation popup remains',async()=>{
  const h=harness({send:async a=>a.type==='PRICE_PREPARE'?ok('prepared'):a.type==='PRICE_SUBMIT'||a.type==='PRICE_CHECK'?ok('confirmation-required'):Promise.reject(Error('lost confirm'))});
  await run(h);await waitFor(h,'Paused');const s=await h.engine.checkResult();assert.equal(s.plan.items[0].status,'uncertain');
  await assert.rejects(h.engine.resume(),/Kiểm tra kết quả/);assert.equal(h.calls.filter(c=>c.type==='PRICE_CONFIRM').length,1);
});
test('an explicit no-click failure may retry that exact step',async()=>{
  let attempts=0;
  const h=harness({send:async a=>{
    if(a.type==='PRICE_PREPARE')return ok('prepared');
    if(a.type==='PRICE_SUBMIT'&&++attempts===1)return {ok:false,data:{clicked:false},error:{code:'INPUT_DISABLED',message:'Disabled',retryable:true}};
    return a.type==='PRICE_SUBMIT'?submitted(a.target):ok('dismissed');
  }});await run(h);const s=await waitFor(h,'Paused');assert.equal(s.plan.items[0].status,'error');assert.equal(s.plan.items[0].submitAttempted,false);
  await h.engine.retry();await waitFor(h,'Completed');assert.equal(attempts,2);
});
test('failed durable intent prevents Submit entirely',async()=>{
  let fail=true;
  const h=harness({save:async s=>{if(fail&&s.plan?.items[0].submitAttempted){fail=false;throw Error('storage full');}}});
  await run(h);await waitFor(h,'Paused');assert.equal(h.calls.filter(c=>c.type==='PRICE_SUBMIT').length,0);
});
test('failed evidence persistence keeps popup open and requires Check instead of another Submit',async()=>{
  let fail=true;
  const h=harness({save:async s=>{if(fail&&s.receipts.length){fail=false;throw Error('receipt storage full');}}});
  await run(h);const s=await waitFor(h,'Paused');assert.equal(s.plan.items[0].status,'uncertain');assert.equal(s.receipts.length,0);
  assert.equal(h.calls.filter(c=>c.type==='PRICE_DISMISS').length,0);assert.equal(h.calls.filter(c=>c.type==='PRICE_SUBMIT').length,1);
});
test('Pause while preparing settles the form without submitting; Resume continues once',async()=>{
  let release,entered;
  const ready=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
  const h=harness({send:async a=>{if(a.type==='PRICE_PREPARE'){entered();await gate;return ok('prepared');}return a.type==='PRICE_SUBMIT'?submitted(a.target):ok('dismissed');}});
  await run(h);await ready;await h.engine.pause();release();await waitFor(h,'Paused');assert.equal(h.calls.length,1);
  await h.engine.resume();await waitFor(h,'Completed');assert.equal(h.calls.filter(c=>c.type==='PRICE_SUBMIT').length,1);
});
test('Reset cancels only an owned pre-submit form before dropping its plan',async()=>{
  let release,entered;
  const ready=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
  const h=harness({send:async a=>{if(a.type==='PRICE_PREPARE'){entered();await gate;return ok('prepared');}if(a.type==='PRICE_CANCEL')return ok('dismissed');throw Error('unexpected write');}});
  await run(h);await ready;await h.engine.pause();release();await waitFor(h,'Paused');
  await assert.rejects(h.engine.prepare(plan()),/form giá/);
  await h.engine.reset();assert.equal((await h.engine.snapshot()).status,'Idle');assert.equal(h.calls.at(-1).type,'PRICE_CANCEL');
});
test('worker recovery pauses durable unknown intent and never starts itself',async()=>{
  const p=plan();p.items[0]={...p.items[0],status:'running',step:'confirm',submitAttempted:true,confirmAttempted:true};
  const h=harness({stored:{schema:1,revision:4,status:'Running',plan:p,runId:'run-old',selectedIds:[item.id],currentItemId:item.id,pauseRequested:false,receipts:[],updatedAt:date}});
  const s=await h.engine.snapshot();assert.equal(s.status,'Paused');assert.equal(s.plan.items[0].status,'uncertain');assert.equal(h.calls.length,0);
});
test('worker recovery after durable evidence only resumes OK, preserving the receipt',async()=>{
  const p=plan(),e=evidence({sellerMallId:'300',...item});p.items[0]={...p.items[0],status:'submitted',step:'dismiss',submitAttempted:true,evidence:e};
  const h=harness({stored:{schema:1,revision:4,status:'Running',plan:p,runId:'run-old',selectedIds:[item.id],currentItemId:item.id,pauseRequested:false,receipts:[{...e,sourceKey:'100:200',runId:'run-old',recordedAt:date}],updatedAt:date}});
  assert.equal((await h.engine.snapshot()).status,'Paused');await h.engine.resume();const s=await waitFor(h,'Completed');assert.deepEqual(h.calls.map(c=>c.type),['PRICE_DISMISS']);assert.equal(s.receipts.length,1);
});
test('wrong SKU or new price evidence is not accepted and never dismissed',async()=>{
  for(const extra of [{skuId:'999'},{newBasePrice:29.24}]){
    const h=harness({send:async a=>a.type==='PRICE_PREPARE'?ok('prepared'):ok('submitted',{evidence:{...evidence(a.target),...extra}})});
    await run(h);const s=await waitFor(h,'Paused');assert.equal(s.plan.items[0].status,'uncertain');assert.equal(s.receipts.length,0);assert.equal(h.calls.length,2);
  }
});
test('cleanup error can retry OK without repeating accepted price request',async()=>{
  let dismiss=0;
  const h=harness({send:async a=>a.type==='PRICE_PREPARE'?ok('prepared'):a.type==='PRICE_SUBMIT'?submitted(a.target):++dismiss===1?{ok:false,error:{code:'OK_DISABLED',message:'OK disabled',retryable:true}}:ok('dismissed')});
  await run(h);const s=await waitFor(h,'Paused');assert.equal(s.receipts.length,1);assert.equal(s.plan.items[0].status,'error');
  await h.engine.retry();await waitFor(h,'Completed');assert.equal(h.calls.filter(c=>c.type==='PRICE_SUBMIT').length,1);assert.equal(dismiss,2);
});
test('expired plan, non-ready selection and changed shop cannot start a write',async()=>{
  const h=harness();let p=plan();p.capturedAt=new Date(now-16*60_000).toISOString();await h.engine.prepare(p);await assert.rejects(h.engine.start(p.id,[item.id]),/15 phút/);
  await h.engine.prepare(plan());await assert.rejects(h.engine.start('plan-1',['unknown']),/Chỉ chọn/);assert.equal(h.calls.length,0);
  const other=harness({verify:async()=>{throw Error('Mall changed');}});await other.engine.prepare(plan());await assert.rejects(other.engine.start('plan-1',[item.id]),/Mall changed/);assert.equal(other.calls.length,0);
});


test('Reset keeps prepared context when Cancel is not confirmed',async()=>{
  const p=plan();p.items[0]={...p.items[0],status:'running',step:'submit'};
  const h=harness({stored:{schema:1,revision:3,status:'Paused',plan:p,runId:'run-old',selectedIds:[item.id],currentItemId:item.id,pauseRequested:false,receipts:[],updatedAt:date},send:async()=>({ok:false,error:{code:'FOREIGN_DIALOG',message:'Another dialog is visible',retryable:true}})});
  await assert.rejects(h.engine.reset(),e=>e.code==='FOREIGN_DIALOG'&&/Another dialog/.test(e.message));const s=await h.engine.snapshot();
  assert.equal(s.plan.id,'plan-1');assert.equal(s.currentItemId,item.id);assert.equal(s.status,'Paused');
});
test('Pause arriving during the shop check stops before durable Submit authorization',async()=>{
  let count=0,entered,release;
  const gate=new Promise(r=>release=r),ready=new Promise(r=>entered=r);
  // start verify, prepare loop verify, prepare send before/after verify, then submit loop verify.
  const h=harness({verify:async()=>{if(++count===5){entered();await gate;}}});
  await run(h);await ready;await h.engine.pause();release();const s=await waitFor(h,'Paused');
  assert.equal(s.plan.items[0].submitAttempted,false);assert.equal(h.calls.filter(c=>c.type==='PRICE_SUBMIT').length,0);
});

test('multiple products run sequentially in plan order with immutable per-item prices',async()=>{
  const h=harness(),p=plan();
  p.items.push({...structuredClone(item),id:'300:401:501:1',goodsId:'401',skuId:'501',skuIds:['501'],sourceKey:'100:201',sourceGoodsId:'201',newBasePrice:42.18});
  await h.engine.prepare(p);p.items[0].newBasePrice=1;p.items[1].newBasePrice=2;
  await h.engine.start('plan-1',['300:401:501:1',item.id]);const s=await waitFor(h,'Completed');
  assert.deepEqual(h.calls.filter(c=>c.type==='PRICE_SUBMIT').map(c=>[c.target.goodsId,c.target.skuId,c.target.newBasePrice]),[['400','500',35.12],['401','501',42.18]]);
  assert.deepEqual(h.calls.map(c=>c.type),['PRICE_PREPARE','PRICE_SUBMIT','PRICE_DISMISS','PRICE_PREPARE','PRICE_SUBMIT','PRICE_DISMISS']);
  assert.equal(s.receipts.length,2);assert.ok(s.plan.items.every(i=>i.step==='done'));
});


test('pre-dispatch shop failure after durable intent remains retryable and sends no duplicate Submit',async()=>{
  let verification=0;
  // Start, prepare loop, prepare pre/post, submit loop, submit pre-dispatch.
  const h=harness({verify:async()=>{if(++verification===6)throw Error('Mall temporarily unavailable before send');}});
  await run(h);const stopped=await waitFor(h,'Paused');
  assert.equal(stopped.plan.items[0].status,'error');assert.equal(stopped.plan.items[0].submitAttempted,false);
  assert.ok(h.saves.some(s=>s.plan?.items[0].submitAttempted),'intent was durable before the verification failure');
  assert.equal(h.calls.filter(c=>c.type==='PRICE_SUBMIT').length,0);
  await assert.rejects(h.engine.checkResult(),/chưa gửi giá/);
  await h.engine.retry();await waitFor(h,'Completed');
  assert.equal(h.calls.filter(c=>c.type==='PRICE_SUBMIT').length,1);
});
test('an explicit no-click response is not masked by a later shop verification failure',async()=>{
  let failed=false,postFailureChecks=0;
  const h=harness({verify:async()=>{if(failed){postFailureChecks++;throw Error('shop changed after no-click response');}},send:async a=>{
    if(a.type==='PRICE_PREPARE')return ok('prepared');
    if(a.type==='PRICE_SUBMIT'){failed=true;return {ok:false,data:{clicked:false},error:{code:'CONTENT_NOT_READY',message:'Adapter unavailable before command dispatch',retryable:true}};}
    return ok('dismissed');
  }});
  await run(h);const stopped=await waitFor(h,'Paused');
  assert.equal(stopped.plan.items[0].status,'error');assert.equal(stopped.plan.items[0].submitAttempted,false);
  assert.equal(stopped.issue.code,'CONTENT_NOT_READY');assert.equal(postFailureChecks,0);
});
