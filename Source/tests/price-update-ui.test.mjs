import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {loadTs} from './helper.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const ui=loadTs(path.join(root,'src/dashboard/price-update-ui.ts'));
const mall='741070853862651',otherMall='741070854014177';
const item=(id,extra={})=>({id,goodsId:`6105724646530${id}`,skuId:`1589180849373${id}`,skuIds:[`1589180849373${id}`],productTitle:`Item ${id}`,sourceKey:`90:100${id}`,sourceGoodsId:`100${id}`,oldBasePrice:99,newBasePrice:35.12,priceOrigin:'estimated',page:1,status:'ready',reason:'Đã đối chiếu nguồn',step:'prepare',submitAttempted:false,confirmAttempted:false,...extra});
const state=(extra={})=>({schema:1,revision:1,status:'Ready',selectedIds:[],pauseRequested:false,receipts:[],updatedAt:new Date().toISOString(),plan:{id:'plan1',inactiveRestrictionsVersion:1,sellerMallId:mall,tabId:101,windowId:1,capturedAt:new Date().toISOString(),settings:{model:'promotion-plus-add-on',estimatedAddOnUsd:3,targetDifferenceUsd:0,promotionPercent:15},items:[item('1'),item('2'),item('3',{status:'blocked',reason:'Nhiều SKU cùng sản phẩm'})]},...extra});

test('Only current Mall receives preview and eligible selection, never a same-title other shop',()=>{
  const current=state();
  assert.equal(ui.pricePlanForMall(current,otherMall),undefined);
  assert.equal(ui.pricePlanForMall(current,''),undefined);
  assert.deepEqual([...ui.reconcilePriceSelection(current,otherMall,'',new Set()).selected],[]);
  assert.deepEqual([...ui.reconcilePriceSelection(current,mall,'',new Set()).selected],['1','2']);
  assert.equal(ui.priceControlState(current,otherMall,new Set(['1'])).start,false);
});
test('Polling preserves deselection; only a new plan resets eligible defaults',()=>{
  const current=state();
  const first=ui.reconcilePriceSelection(current,mall,'',new Set());
  const second=ui.reconcilePriceSelection({...current,revision:2},mall,first.key,new Set(['2']));
  assert.deepEqual([...second.selected],['2']);
  const fresh=ui.reconcilePriceSelection({...current,plan:{...current.plan,id:'plan2'}},mall,first.key,second.selected);
  assert.deepEqual([...fresh.selected],['1','2']);
  assert.equal(ui.filterPriceItems(current.plan.items,'','1002')[0].id,'2','Source Goods ID is searchable');
  assert.deepEqual([...second.selected],['2'],'Filtering never changes the selected batch');
});
test('Frozen run selection comes from checkpoint and cannot include newly eligible rows',()=>{
  const current=state({status:'Running',runId:'r1',selectedIds:['2']});
  const selection=ui.reconcilePriceSelection(current,mall,'',new Set(['1','2']));
  assert.deepEqual([...selection.selected],['2']);
  const controls=ui.priceControlState(current,mall,selection.selected);
  assert.equal(controls.start,false);assert.equal(controls.select,false);assert.equal(controls.pause,true);
  assert.equal(ui.priceQueueLocksSeller(current),true);
});
test('Unknown write allows Check, not Resume/Retry; verified Confirm and cleanup have separate recovery',()=>{
  const current=state({status:'Paused',runId:'r1',selectedIds:['1']});
  current.plan.items=[item('1',{step:'submit',status:'uncertain',submitAttempted:true})];
  let controls=ui.priceControlState(current,mall,new Set(['1']));
  assert.equal(controls.check,true);assert.equal(controls.resume,false);assert.equal(controls.retry,false);assert.equal(controls.reset,false);
  current.plan.items=[item('1',{step:'confirm',status:'running',submitAttempted:true,confirmAttempted:false})];
  controls=ui.priceControlState(current,mall,new Set(['1']));
  assert.equal(controls.check,false);assert.equal(controls.resume,true);assert.equal(controls.reset,false);
  current.plan.items=[item('1',{step:'confirm',status:'uncertain',submitAttempted:true,confirmAttempted:true})];
  assert.equal(ui.priceControlState(current,mall,new Set(['1'])).check,true);
  current.plan.items=[item('1',{step:'dismiss',status:'error',submitAttempted:true,confirmAttempted:true,evidence:{kind:'processing-popup'}})];
  controls=ui.priceControlState(current,mall,new Set(['1']));
  assert.equal(controls.retry,true);assert.equal(controls.check,false);assert.equal(controls.reset,false);
});
test('Initial Listing in-flight or unknown Submit blocks starting price, but an idle ready checkpoint does not',()=>{
  assert.equal(ui.initialListingBlocksPrice(undefined),false);
  assert.equal(ui.initialListingBlocksPrice({status:'Ready',items:[]}),false);
  assert.equal(ui.initialListingBlocksPrice({status:'Running',items:[]}),true);
  assert.equal(ui.initialListingBlocksPrice({status:'Paused',items:[],inFlight:{commandId:'x'}}),true);
  assert.equal(ui.initialListingBlocksPrice({status:'Paused',items:[{submitAttempted:true,submitConfirmed:false}]}),true);
  assert.equal(ui.initialListingBlocksPrice({status:'Paused',items:[{submitAttempted:true,submitConfirmed:true}]}),false);
});
test('Processing receipt is labeled waiting, never approved; Pause remains available after Mall switch',()=>{
  assert.match(ui.priceItemLabel(item('1',{status:'submitted',evidence:{kind:'processing-popup'}})),/Chờ Temu xử lý/);
  assert.doesNotMatch(ui.priceItemLabel(item('1',{status:'submitted',evidence:{kind:'processing-popup'}})),/đã duyệt|có hiệu lực/i);
  assert.equal(ui.priceItemLabel(item('1',{status:'submitted',evidence:{kind:'current-price'}})),'Đã xác minh giá hiện tại');
  const running=state({status:'Running',runId:'r1'});
  assert.equal(ui.priceControlState(running,otherMall,new Set()).pause,true);
  assert.equal(ui.priceControlState(running,otherMall,new Set()).resume,false);
});

test('Actual Dashboard restores one price table, preserves selection through poll, and sends only selected IDs',async()=>{
  const html=await readFile(path.join(root,'public/dashboard.html'),'utf8');
  const dom=new JSDOM(html,{url:'https://extension.test/dashboard.html'});
  const keys=['window','document','HTMLInputElement','Option','chrome','setInterval'];
  const previous=new Map(keys.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  const commands=[];let periodic;let priceState=state();let currentMall=mall;let currentTabId=101;let stalePrice;
  const initState={schemaVersion:2,revision:1,status:'Idle',items:[],targets:[],targetCursor:0,skippedTargets:[],pauseRequested:false,runItemKeys:[],timing:{stepDelayMs:3000,itemDelayMs:5000},completionHistory:{},updatedAt:new Date().toISOString()};
  const overview=()=>{const price=stalePrice??priceState;stalePrice=undefined;return {ok:true,state:structuredClone(initState),products:[],sessions:[],submittedSourceGoodsIds:[],priceUpdate:structuredClone(price)};};
  const waitFor=async(predicate)=>{for(let i=0;i<100;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,5));}throw Error('Dashboard did not reach expected state: '+dom.window.document.getElementById('banner').textContent);};
  try{
    globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.HTMLInputElement=dom.window.HTMLInputElement;globalThis.Option=dom.window.Option;
    globalThis.setInterval=callback=>{periodic=callback;return 1;};
    globalThis.chrome={storage:{local:{get:async()=>({}),set:async()=>{}},onChanged:{addListener(){}}},runtime:{getURL:p=>`https://extension.test/${p}`,sendMessage:async({command})=>{
      commands.push(structuredClone(command));
      if(command.type==='SHOP_TABS')return {ok:true,tabs:[]};
      if(command.type==='SELLER_OP_TABS')return {ok:true,sellerTabs:[{id:currentTabId,windowId:1,syncState:'ready',identity:{sellerMallId:currentMall,shopLabel:'Test shop',observedAt:new Date().toISOString()}}]};
      if(command.type==='OVERVIEW')return overview();
      if(command.type==='PRICE_UPDATE_START'){
        priceState={...priceState,status:'Running',runId:'test-run',selectedIds:command.itemIds,revision:priceState.revision+1};
        return {ok:true,priceUpdate:structuredClone(priceState)};
      }
      throw Error('Unexpected command '+command.type);
    }}};
    loadTs(path.join(root,'src/dashboard/index.ts'));
    await waitFor(()=>periodic&&!document.getElementById('price-update-workspace').hidden);
    const table=document.getElementById('seller-ops-rows');
    assert.equal(document.querySelectorAll('#seller-ops-rows').length,1);
    assert.equal(table.children.length,3);
    assert.match(table.textContent,/99\.00/);assert.match(table.textContent,/35\.12/);
    const first=table.querySelector('[data-price-item-id="1"]');
    first.checked=false;first.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
    assert.equal(document.getElementById('price-update-start').textContent,'Gửi cập nhật giá (1)');
    priceState.revision++;periodic();
    await waitFor(()=>commands.filter(command=>command.type==='OVERVIEW').length>=3);
    await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(table.querySelector('[data-price-item-id="1"]').checked,false);
    document.getElementById('price-update-start').click();
    await waitFor(()=>commands.some(command=>command.type==='PRICE_UPDATE_START')&&document.getElementById('price-update-pause').disabled===false);
    const start=commands.find(command=>command.type==='PRICE_UPDATE_START');
    assert.deepEqual(start.itemIds,['2']);assert.equal(start.planId,'plan1');
    assert.equal(document.getElementById('start').disabled,true,'Initial Listing cannot start during price run');
    assert.equal(document.getElementById('ops-inactive-edit').disabled,true);
    assert.equal(table.querySelector('[data-price-item-id="2"]').disabled,true);
    // A slow poll from before Start must not put the UI back into editable Ready state.
    stalePrice=state();const oldOverviewCount=commands.filter(command=>command.type==='OVERVIEW').length;periodic();
    await waitFor(()=>commands.filter(command=>command.type==='OVERVIEW').length>oldOverviewCount);
    await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(document.getElementById('price-update-start').disabled,true);
    assert.equal(document.getElementById('price-update-pause').disabled,false);
    // If an older Initial Listing checkpoint coexists, restoring a Seller tab keeps price controls reachable.
    initState.status='Ready';initState.batchId='old-initial';initState.sellerMallId=mall;currentTabId=102;periodic();
    await waitFor(()=>document.getElementById('seller-tab-note').textContent.includes('102'));
    await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(document.getElementById('price-update-workspace').hidden,false);
    assert.equal(document.getElementById('initial-listing-workspace').hidden,true);
    for(const id of ['start','resume','retry','check-result'])assert.equal(document.getElementById(id).disabled,true);
    currentMall=otherMall;periodic();
    await waitFor(()=>document.getElementById('seller-shop-badge').textContent.includes(otherMall));
    await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(document.querySelectorAll('[data-price-item-id]').length,0,'No price rows from previous Mall leak into new shop');
    assert.equal(document.getElementById('price-update-pause').disabled,false,'Pause remains reachable on wrong shop');
    assert.equal(commands.some(command=>command.type==='CREATE_AND_START'),false);
  }finally{
    for(const key of keys){const descriptor=previous.get(key);if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}
    dom.window.close();
  }
});
