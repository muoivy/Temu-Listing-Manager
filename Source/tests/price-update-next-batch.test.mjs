import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helper.mjs';
const {PriceUpdateEngine}=loadTs(new URL('../src/background/price-update-engine.ts',import.meta.url).pathname);
const ui=loadTs(new URL('../src/dashboard/price-update-ui.ts',import.meta.url).pathname);
const clock=Date.parse('2026-12-07T01:00:00Z');
const product=(goodsId,skuId)=>({id:`300:${goodsId}:${skuId}:0`,goodsId,skuId,skuIds:[skuId],sourceKey:`100:${goodsId}`,sourceGoodsId:goodsId,
  productTitle:`Product ${goodsId}`,oldBasePrice:99,newBasePrice:35.12,priceOrigin:'estimated',page:1,status:'ready',reason:'Ready',step:'prepare',submitAttempted:false,confirmAttempted:false});
const evidence=t=>({kind:'processing-popup',sellerMallId:t.sellerMallId,goodsId:t.goodsId,skuId:t.skuId,productTitle:t.productTitle,oldBasePrice:t.oldBasePrice,newBasePrice:t.newBasePrice,observedAt:new Date(clock).toISOString(),text:'A new base price you applied is being processed'});
const ok=(state,extra={})=>({ok:true,data:{priceResult:{state,...extra}}});
async function until(engine,status){for(let i=0;i<300;i++){const state=await engine.snapshot();if(state.status===status){await new Promise(setImmediate);return state;}await new Promise(setImmediate);}throw Error('Timeout '+status);}
test('two sequential batches work on one snapshot, with no rescan and no duplicate send',async()=>{
  let stored;const actions=[];let ids=0;let time=clock;
  const engine=new PriceUpdateEngine({load:async()=>stored,save:async s=>{stored=structuredClone(s);},verify:async()=>{},
    send:async(_p,_r,_c,action)=>{actions.push([action.type,action.target.goodsId]);return action.type==='PRICE_PREPARE'?ok('prepared'):
      action.type==='PRICE_SUBMIT'?ok('submitted',{evidence:evidence(action.target)}):ok('dismissed');},
    lease:job=>job(),delay:async()=>{},now:()=>time,uuid:()=>`id-${++ids}`,timing:async()=>({stepDelayMs:0,itemDelayMs:0})});
  const a=product('400','500'),b=product('401','501');
  const plan={id:'plan-1',inactiveRestrictionsVersion:1,sellerMallId:'300',tabId:12,windowId:1,capturedAt:new Date(time).toISOString(),
    settings:{model:'promotion-plus-add-on',estimatedAddOnUsd:3,targetDifferenceUsd:0,promotionPercent:15},items:[a,b]};
  await engine.prepare(plan);
  await engine.start(plan.id,[a.id]);
  let completed=await until(engine,'Completed');
  assert.equal(completed.receipts.length,1);assert.equal(completed.plan.items[0].status,'submitted');
  assert.equal(completed.plan.items[1].status,'ready');
  await assert.rejects(engine.start(plan.id,[a.id]),e=>e.code==='PRICE_SELECTION_INVALID');
  const initial=ui.reconcilePriceSelection(completed,'300','',new Set([a.id]));
  assert.deepEqual([...initial.selected],[b.id]);
  assert.equal(ui.priceControlState(completed,'300',initial.selected).start,true);
  assert.deepEqual([...ui.reconcilePriceSelection(completed,'300',initial.key,new Set()).selected],[], 'operator deselection survives refresh');
  time+=60*60*1000;
  await engine.start(plan.id,[b.id]);
  completed=await until(engine,'Completed');
  assert.equal(completed.receipts.length,2);
  assert.deepEqual(actions.filter(([op])=>op==='PRICE_SUBMIT').map(([,id])=>id),['400','401']);
  assert.equal(completed.plan.items[0].status,'submitted');
  assert.equal(completed.plan.items[1].status,'submitted');
  assert.equal(ui.priceControlState(completed,'300',new Set()).start,false);
});
