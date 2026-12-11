import test,{afterEach} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';
import {loadTs} from './helper.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {PriceEditor}=loadTs(path.join(root,'src/content/price-editor.ts'));
const fixture=name=>fs.readFileSync(path.join(root,'tests/fixtures',name),'utf8');
const rowHtml=fixture('temu-inactive-price-row.html');
const editHtml=fixture('temu-price-edit.html');
const confirmHtml=fixture('temu-price-confirm.html');
const processingHtml=fixture('temu-price-processing.html');
const target={sellerMallId:'741070853862651',goodsId:'610572464653021',skuId:'158918084937322',
  productTitle:'Strawberry Fruit and Yogurt Snacks Value Pack, 20 Individually Wrapped 0.7 Oz Packs, Sweet and Creamy Fruit Flavored Snack Bites',
  sourceKey:'741070853842947:610395297310988',oldBasePrice:99,newBasePrice:35.12};
const JOURNAL='topSalesManagerPriceEditorJournalV1';
let active;
const globalKeys=['window','document','location','sessionStorage','MutationObserver','Event','MouseEvent','HTMLInputElement','HTMLElement','Element'];
const prior=new Map(globalKeys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
afterEach(()=>{
  active?.window.close();active=undefined;
  for(const key of globalKeys){const descriptor=prior.get(key);if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}
});
function mount(options={}) {
  const headers=['','Product name','Status','Shipping method','Quantity','Base price','Sales','Retail price','Other price','Campaign','Actions'];
  const dom=new JSDOM(`<body><nav><button role="tab" aria-selected="false">All</button><button role="tab" aria-selected="false">Active</button><button id="inactive" role="tab" aria-selected="true">Inactive</button><button role="tab" aria-selected="false">Incomplete</button></nav><table id="products"><thead><tr>${headers.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${rowHtml}</tbody></table><div id="total">1 SKU(s) in total</div></body>`,{url:'https://seller.temu.com/products.html'});
  active=dom;
  const computedStyle=dom.window.getComputedStyle.bind(dom.window);
  dom.window.getComputedStyle=el=>computedStyle(el); // jsdom has no pseudo-element layout.

  // jsdom has no layout engine. Connected visible DOM receives geometry; real
  // display/visibility/opacity are still evaluated by production isVisible().
  dom.window.Element.prototype.getClientRects=function(){return this.isConnected?[{width:100,height:20,top:0,left:0}]:[];};
  dom.window.Element.prototype.getBoundingClientRect=function(){return {width:100,height:20,top:0,left:0,bottom:20,right:100};};
  dom.window.HTMLElement.prototype.scrollIntoView=function(){};
  Object.defineProperty(dom.window.HTMLElement.prototype,'innerText',{configurable:true,get(){
    const rendered=node=>{
      if(node.nodeType===3)return node.textContent;
      if(['STYLE','SCRIPT'].includes(node.nodeName))return '';
      const text=[...node.childNodes].map(rendered).join('');
      return /^(DIV|P|TR|TD|TH|TABLE|NAV|BUTTON|H1|H2|H3)$/.test(node.nodeName)?'\n'+text+'\n':text;
    };
    return rendered(this);
  }});
  for(const key of globalKeys)Object.defineProperty(globalThis,key,{configurable:true,writable:true,value:dom.window[key]});
  const calls={pencil:0,submit:0,confirm:0,ok:0,cancel:0,other:0,input:[]};
  const htmlNode=html=>{const box=document.createElement('div');box.innerHTML=html;return box.querySelector('[data-testid="beast-core-modal"]');};
  const clearModals=()=>document.querySelectorAll('[data-testid="beast-core-modal"]').forEach(x=>x.remove());
  const button=(modal,name)=>[...modal.querySelectorAll('[role="button"],button')].find(x=>x.textContent.trim()===name);
  function result() {
    clearModals();const modal=htmlNode(options.processingHtml??processingHtml);document.body.append(modal);
    button(modal,'OK').addEventListener('click',()=>{calls.ok++;if(!options.keepResult)clearModals();});return modal;
  }
  function confirmation() {
    const modal=htmlNode(options.confirmHtml??confirmHtml);document.body.append(modal);
    button(modal,'Confirm').addEventListener('click',()=>{calls.confirm++;if(!options.noResult)result();});return modal;
  }
  function edit() {
    const modal=htmlNode(options.editHtml??editHtml);document.body.append(modal);
    modal.querySelector('input').addEventListener('input',e=>calls.input.push(e.target.value));
    button(modal,'Submit').addEventListener('click',()=>{
      calls.submit++;
      if(options.onSubmit)options.onSubmit({modal,calls,result,confirmation,clearModals});
      else if(options.confirmation)confirmation();
      else if(!options.noResult)result();
    });
    button(modal,'Cancel').addEventListener('click',()=>{calls.cancel++;clearModals();});return modal;
  }
  document.querySelector('[class*="priceEditIcon-"]').addEventListener('click',()=>{calls.pencil++;edit();});
  for(const el of document.querySelectorAll('#products [role="button"]'))el.addEventListener('click',()=>calls.other++);
  const editor=new PriceEditor({timeoutMs:450,stableMs:0});
  const act=(type,t=target,run='price-run')=>editor.execute(run,{type,target:t});
  return {dom,editor,act,calls,edit,result,confirmation,button,clearModals};
}
async function prepared(page) {
  const result=await page.act('PRICE_PREPARE');
  assert.equal(result.ok,true,JSON.stringify(result));
  assert.equal(result.data.priceResult.state,'prepared');
  return result;
}

test('real Inactive row opens only its Base pencil, fills frozen price, Submit and OK are separate checkpoints',async()=>{
  const p=mount();await prepared(p);
  assert.equal(p.calls.pencil,1);assert.equal(p.calls.other,0);assert.deepEqual(p.calls.input,['35.12']);
  assert.equal(p.calls.submit,0);assert.equal(document.querySelector('#newPrice input').value,'35.12');
  const sent=await p.act('PRICE_SUBMIT');
  assert.equal(sent.ok,true,JSON.stringify(sent));assert.equal(sent.data.priceResult.state,'submitted');
  assert.equal(sent.data.priceResult.evidence.kind,'processing-popup');
  assert.equal(sent.data.priceResult.evidence.newBasePrice,35.12);assert.equal(sent.data.priceResult.evidence.goodsId,target.goodsId);
  assert.equal(sent.data.priceResult.evidence.skuId,target.skuId);assert.equal(p.calls.submit,1);assert.equal(p.calls.ok,0);
  const check=await p.act('PRICE_CHECK');assert.equal(check.data.priceResult.state,'submitted');assert.equal(p.calls.ok,0);
  const closed=await p.act('PRICE_DISMISS');assert.equal(closed.ok,true,JSON.stringify(closed));assert.equal(p.calls.ok,1);
  assert.equal(closed.data.priceResult.state,'dismissed');
});

test('optional Confirm is scoped to exact Goods ID/SKU and frozen current/new price',async()=>{
  const p=mount({confirmation:true});await prepared(p);
  const submit=await p.act('PRICE_SUBMIT');assert.equal(submit.ok,true,JSON.stringify(submit));
  assert.equal(submit.data.priceResult.state,'confirmation-required');assert.equal(p.calls.confirm,0);
  const check=await p.act('PRICE_CHECK');assert.equal(check.data.priceResult.state,'confirmation-required');assert.equal(p.calls.confirm,0);
  const done=await p.act('PRICE_CONFIRM');assert.equal(done.ok,true,JSON.stringify(done));
  assert.equal(done.data.priceResult.state,'submitted');assert.equal(p.calls.confirm,1);assert.equal(p.calls.ok,0);
});

test('wrong SKU, changed current Base and a second SKU row cannot open any editor',async()=>{
  const p=mount();
  for(const changed of [{...target,skuId:'123'},{...target,oldBasePrice:98}]){
    const result=await p.act('PRICE_PREPARE',changed);assert.equal(result.ok,false);assert.equal(result.data.clicked,false);
  }
  const row=document.querySelector('#products tbody tr');
  const duplicate=row.cloneNode(true);duplicate.innerHTML=duplicate.innerHTML.replaceAll(target.skuId,'158918084937333');row.parentElement.append(duplicate);
  document.querySelector('#total').textContent='2 SKU(s) in total';
  const result=await p.act('PRICE_PREPARE');assert.equal(result.ok,false);assert.equal(p.calls.pencil,0);
});

test('an already open unowned edit popup is never filled, submitted or canceled',async()=>{
  const p=mount();p.edit();
  const result=await p.act('PRICE_PREPARE');assert.equal(result.ok,false);assert.equal(result.error.code,'PRICE_EDITOR_NOT_OWNED');
  assert.equal(document.querySelector('#newPrice input').value,'');
  const cancel=await p.act('PRICE_CANCEL');assert.equal(cancel.ok,false);assert.equal(p.calls.cancel,0);
});

test('mismatched product or old price in popup is rejected before entering a new Base',async()=>{
  const p=mount({editHtml:editHtml.replace('$99.00','$98.00')});
  const result=await p.act('PRICE_PREPARE');assert.equal(result.ok,false);assert.equal(result.error.code,'PRICE_MODAL_CURRENT_MISMATCH');
  assert.deepEqual(p.calls.input,[]);assert.equal(p.calls.submit,0);
});

test('user changes to input or tab after preview cannot be submitted',async()=>{
  const p=mount();await prepared(p);document.querySelector('#newPrice input').value='1.00';
  const changed=await p.act('PRICE_SUBMIT');assert.equal(changed.ok,false);assert.equal(changed.data.clicked,false);assert.equal(p.calls.submit,0);
  document.querySelector('#newPrice input').value='35.12';
  document.querySelector('#inactive').setAttribute('aria-selected','false');
  const moved=await p.act('PRICE_SUBMIT');assert.equal(moved.ok,false);assert.equal(p.calls.submit,0);
});

test('wrong Confirm identity is not clicked even if it offers exactly the requested amount',async()=>{
  const p=mount({confirmation:true,confirmHtml:confirmHtml.replace(target.skuId,'158918084937999')});await prepared(p);
  const result=await p.act('PRICE_SUBMIT');assert.equal(result.ok,false);assert.equal(result.data.clicked,true);
  assert.equal(result.error.code,'PRICE_CONFIRM_ID_MISMATCH');assert.equal(p.calls.confirm,0);
  const repeat=await p.act('PRICE_SUBMIT');assert.equal(repeat.ok,false);assert.equal(repeat.data.clicked,true);assert.equal(p.calls.submit,1);
});

test('wrong New base price in processing result is never reported or closed as success',async()=>{
  const p=mount({processingHtml:processingHtml.replace('$35.12','$35.13')});await prepared(p);
  const result=await p.act('PRICE_SUBMIT');assert.equal(result.ok,false);assert.equal(result.data.clicked,true);
  assert.equal(result.error.code,'PRICE_RESULT_AMOUNT_MISMATCH');assert.equal(p.calls.ok,0);
  const check=await p.act('PRICE_CHECK');assert.equal(check.ok,false);assert.equal(p.calls.ok,0);
});

test('a closed form alone does not prove success and timeout never triggers automatic resubmission',async()=>{
  const p=mount({onSubmit:({clearModals})=>clearModals()});await prepared(p);
  const result=await p.act('PRICE_SUBMIT');assert.equal(result.ok,false);assert.equal(result.data.clicked,true);assert.equal(result.error.code,'PRICE_RESULT_UNKNOWN');
  const check=await p.act('PRICE_CHECK');assert.equal(check.ok,true);assert.equal(check.data.priceResult.state,'not-observed');
  const retry=await p.act('PRICE_SUBMIT');assert.equal(retry.ok,false);assert.equal(retry.data.clicked,true);assert.equal(p.calls.submit,1);
});

test('checkpoint survives adapter recreation and Confirm cannot be replayed after uncertain response',async()=>{
  const p=mount({confirmation:true,noResult:true});await prepared(p);await p.act('PRICE_SUBMIT');
  const failed=await p.act('PRICE_CONFIRM');assert.equal(failed.ok,false);assert.equal(failed.data.clicked,true);assert.equal(p.calls.confirm,1);
  const replacement=new PriceEditor({timeoutMs:50,stableMs:0});
  const result=await replacement.execute('price-run',{type:'PRICE_CONFIRM',target});assert.equal(result.ok,false);assert.equal(result.data.clicked,true);assert.equal(p.calls.confirm,1);
});

test('read-only Check can recover a matching confirmation after Submit response was lost',async()=>{
  const p=mount({confirmation:true});await prepared(p);await p.act('PRICE_SUBMIT');
  const journal=JSON.parse(sessionStorage.getItem(JOURNAL));journal.phase='submit-intent';sessionStorage.setItem(JOURNAL,JSON.stringify(journal));
  const before=sessionStorage.getItem(JOURNAL);
  const checked=await p.act('PRICE_CHECK');assert.equal(checked.data.priceResult.state,'confirmation-required');assert.equal(sessionStorage.getItem(JOURNAL),before);
  const confirmed=await p.act('PRICE_CONFIRM');assert.equal(confirmed.ok,true,JSON.stringify(confirmed));assert.equal(p.calls.confirm,1);
});

test('processing popup title and price alone cannot claim another run product as submitted',async()=>{
  const p=mount();p.result();
  const check=await p.act('PRICE_CHECK');assert.equal(check.ok,true);assert.equal(check.data.priceResult.state,'not-observed');
  const dismiss=await p.act('PRICE_DISMISS');assert.equal(dismiss.ok,false);assert.equal(p.calls.ok,0);
});

test('read-only Check can verify new approved price by exact live Goods ID and SKU without a popup',async()=>{
  const p=mount();const cell=document.querySelector('#products tbody tr').cells[5];cell.innerHTML=cell.innerHTML.replace('$99.00','$35.12');
  const checked=await p.act('PRICE_CHECK');assert.equal(checked.ok,true,JSON.stringify(checked));
  assert.equal(checked.data.priceResult.state,'submitted');assert.equal(checked.data.priceResult.evidence.kind,'current-price');
  assert.deepEqual(p.calls,{pencil:0,submit:0,confirm:0,ok:0,cancel:0,other:0,input:[]});
});

test('Reset may cancel only a verified owned form before Submit, preserving uncertain requests',async()=>{
  const p=mount();await prepared(p);const canceled=await p.act('PRICE_CANCEL');assert.equal(canceled.ok,true);assert.equal(p.calls.cancel,1);
  await prepared(p);await p.act('PRICE_SUBMIT');
  const unsafe=await p.act('PRICE_CANCEL');assert.equal(unsafe.ok,false);assert.equal(p.calls.cancel,1);assert.equal(p.calls.ok,0);
});

test('late OK cleanup failure keeps processing evidence and cleanup can be retried without resubmission',async()=>{
  const p=mount({keepResult:true});await prepared(p);await p.act('PRICE_SUBMIT');
  const failed=await p.act('PRICE_DISMISS');assert.equal(failed.ok,false);assert.equal(failed.error.code,'PRICE_RESULT_CLOSE_UNKNOWN');
  const check=await p.act('PRICE_CHECK');assert.equal(check.data.priceResult.state,'submitted');assert.equal(p.calls.submit,1);
  p.clearModals();const clean=await p.act('PRICE_DISMISS');assert.equal(clean.ok,true);assert.equal(p.calls.submit,1);
});

test('corrupt journal cannot clear write uncertainty or authorize a new Submit',async()=>{
  const p=mount();await prepared(p);sessionStorage.setItem(JOURNAL,'{broken');
  const submit=await p.act('PRICE_SUBMIT');assert.equal(submit.ok,false);assert.equal(submit.error.code,'PRICE_JOURNAL_UNCERTAIN');assert.equal(p.calls.submit,0);
});


test('disabled Submit is a proven pre-click failure and leaves journal safe to retry',async()=>{
  const p=mount();await prepared(p);
  const button=p.button(document.querySelector('[data-testid="beast-core-modal"]'),'Submit');button.setAttribute('aria-disabled','true');
  const blocked=await p.act('PRICE_SUBMIT');assert.equal(blocked.ok,false);assert.equal(blocked.error.code,'CONTROL_DISABLED');assert.equal(blocked.data.clicked,false);
  assert.equal(JSON.parse(sessionStorage.getItem(JOURNAL)).submitAttempted,false);assert.equal(p.calls.submit,0);
  button.removeAttribute('aria-disabled');const retry=await p.act('PRICE_SUBMIT');assert.equal(retry.ok,true);assert.equal(p.calls.submit,1);
});

test('disabled Confirm never persists a false commit attempt',async()=>{
  const p=mount({confirmation:true});await prepared(p);await p.act('PRICE_SUBMIT');
  const modal=[...document.querySelectorAll('[data-testid="beast-core-modal"]')].at(-1);
  const button=p.button(modal,'Confirm');button.setAttribute('aria-disabled','true');
  const blocked=await p.act('PRICE_CONFIRM');assert.equal(blocked.ok,false);assert.equal(blocked.data.clicked,false);assert.equal(p.calls.confirm,0);
  assert.equal(JSON.parse(sessionStorage.getItem(JOURNAL)).confirmAttempted,false);
  button.removeAttribute('aria-disabled');const retry=await p.act('PRICE_CONFIRM');assert.equal(retry.ok,true);assert.equal(p.calls.confirm,1);
});

test('normal hover events may reveal the exact Base pencil without touching another edit icon',async()=>{
  const p=mount();const icon=document.querySelector('[class*="priceEditIcon-"]');icon.style.display='none';
  icon.closest('td').addEventListener('mouseover',()=>{icon.style.display='';});
  await prepared(p);assert.equal(p.calls.pencil,1);assert.equal(p.calls.other,0);
});

test('a hidden price pencil that does not respond to hover is never force clicked',async()=>{
  const p=mount();document.querySelector('[class*="priceEditIcon-"]').style.display='none';
  const blocked=await p.act('PRICE_PREPARE');assert.equal(blocked.ok,false);assert.equal(blocked.error.code,'PRICE_PENCIL_HIDDEN');assert.equal(p.calls.pencil,0);
});

for(const malformed of ['$35.129','$3,5.00'])test(`complete currency tokens reject malformed result ${malformed}`,async()=>{
  const p=mount({processingHtml:processingHtml.replace('$35.12',malformed)});
  const t={...target,newBasePrice:35};
  const ready=await p.act('PRICE_PREPARE',t);assert.equal(ready.ok,true);
  const result=await p.act('PRICE_SUBMIT',t);assert.equal(result.ok,false);assert.equal(result.error.code,'PRICE_RESULT_AMOUNT_MISMATCH');assert.equal(p.calls.ok,0);
});

test('full product title is checked rather than accepting a shared 500-character prefix',async()=>{
  const prefix='Long product '.repeat(45);
  const p=mount({editHtml:editHtml.replace(target.productTitle,prefix+'wrong ending')});
  const name=document.querySelector('#products [class="name-2QKVC"]');name.textContent=prefix+'correct ending';
  // Baseline row reader intentionally caps title metadata at 500 characters;
  // a longer modal must not be silently treated as an exact full-title match.
  const t={...target,productTitle:(prefix+'correct ending').slice(0,500)};
  const result=await p.act('PRICE_PREPARE',t);assert.equal(result.ok,false);assert.equal(result.error.code,'PRICE_MODAL_PRODUCT_MISMATCH');assert.equal(p.calls.submit,0);
});

test('planner → durable engine → TemuAdapter → real DOM preserves receipt before OK and sends each commit once',async()=>{
  const p=mount({confirmation:true});
  const {readSellerOperationsPage}=loadTs(path.join(root,'src/seller/operations-reader.ts'));
  const {buildPriceUpdatePlan}=loadTs(path.join(root,'src/seller/price-update-plan.ts'));
  const {DEFAULT_COMPETITOR_PRICING}=loadTs(path.join(root,'src/pricing/competitor.ts'));
  const {PriceUpdateEngine}=loadTs(path.join(root,'src/background/price-update-engine.ts'));
  const {TemuAdapter}=loadTs(path.join(root,'src/content/adapter.ts'));
  const read=readSellerOperationsPage('Inactive');
  const now=Date.now(),date=new Date(now).toISOString();
  const source={key:target.sourceKey,mallId:target.sourceKey.split(':')[0],sourceGoodsId:target.sourceKey.split(':')[1],title:target.productTitle,price:32.85};
  const receipt={key:`${target.sellerMallId}:${source.sourceGoodsId}`,sellerMallId:target.sellerMallId,sourceKey:source.key,sourceGoodsId:source.sourceGoodsId,
    targetGoodsId:target.goodsId,submittedTitle:target.productTitle,submittedAt:date,legacyImported:false};
  const snapshot={operation:'price',view:'Inactive',sellerMallId:target.sellerMallId,tabId:12,windowId:1,mallIdVerified:true,capturedAt:date,pagesScanned:1,totalRows:1,complete:true,products:read.products};
  const plan=buildPriceUpdatePlan(snapshot,[receipt],[source],DEFAULT_COMPETITOR_PRICING,[],now);
  assert.equal(plan.items[0].status,'ready');assert.equal(plan.items[0].newBasePrice,35.12);
  let durable,task,n=0,receiptAtOk=false;
  const adapter=new TemuAdapter();
  document.body.addEventListener('click',event=>{
    const element=event.target.closest('[role="button"]');
    if(element?.textContent.trim()==='OK')receiptAtOk=Boolean(durable?.receipts.some(r=>r.goodsId===target.goodsId&&r.skuId===target.skuId&&r.newBasePrice===35.12));
  },true);
  const engine=new PriceUpdateEngine({load:async()=>undefined,save:async value=>{durable=structuredClone(value);},verify:async()=>{},
    send:async(saved,runId,commandId,action)=>{
      const item=durable.plan.items[0];
      if(action.type==='PRICE_SUBMIT')assert.equal(item.submitAttempted,true,'Submit intent must already be durable');
      if(action.type==='PRICE_CONFIRM')assert.equal(item.confirmAttempted,true,'Confirm intent must already be durable');
      if(action.type==='PRICE_DISMISS')assert.equal(durable.receipts.length,1,'Receipt must precede OK');
      return adapter.execute({channel:'top-sales-manager/content',runId,commandId,action});
    },lease:job=>{task=job();return task;},delay:async()=>{},now:()=>now,uuid:()=>`cross-layer-${++n}`,timing:async()=>({stepDelayMs:0,itemDelayMs:0})});
  await engine.prepare(plan);await engine.start(plan.id,[plan.items[0].id]);await task;
  const final=await engine.snapshot();
  assert.equal(final.status,'Completed',JSON.stringify(final.issue));assert.equal(final.receipts.length,1);assert.equal(final.plan.items[0].status,'submitted');
  assert.equal(p.calls.submit,1);assert.equal(p.calls.confirm,1);assert.equal(p.calls.ok,1);assert.equal(receiptAtOk,true);
  adapter.dispose();
});


test('Cancel is a no-op for the next untouched item after the previous journal was dismissed',async()=>{
  const p=mount();await prepared(p);await p.act('PRICE_SUBMIT');await p.act('PRICE_DISMISS');
  const next={...target,goodsId:'610572464653999',skuId:'158918084937999'};
  const result=await p.act('PRICE_CANCEL',next);assert.equal(result.ok,true,JSON.stringify(result));
  assert.equal(result.data.priceResult.state,'dismissed');assert.equal(p.calls.cancel,0);assert.equal(p.calls.submit,1);
});

test('cleanup after recovered evidence can finish if the user already closed OK while old Base is pending',async()=>{
  const p=mount();await prepared(p);await p.act('PRICE_SUBMIT');
  const journal=JSON.parse(sessionStorage.getItem(JOURNAL));journal.phase='submit-intent';sessionStorage.setItem(JOURNAL,JSON.stringify(journal));
  const checked=await p.act('PRICE_CHECK');assert.equal(checked.data.priceResult.state,'submitted');
  // The queue persists that matching receipt before calling DISMISS. Simulate
  // the operator pressing OK in the meantime; the live row still says $99.
  p.clearModals();const result=await p.act('PRICE_DISMISS');assert.equal(result.ok,true,JSON.stringify(result));
  assert.equal(result.data.priceResult.state,'dismissed');assert.equal(p.calls.submit,1);assert.equal(p.calls.ok,0);
});

test('another run or target cannot cancel an owned form or dismiss its pending result',async()=>{
  const p=mount();await prepared(p);
  const wrongTarget={...target,skuId:'158918084937999'};
  for(const [t,run] of [[target,'different-run'],[wrongTarget,'price-run']]){
    const result=await p.act('PRICE_CANCEL',t,run);assert.equal(result.ok,false);assert.equal(p.calls.cancel,0);
  }
  await p.act('PRICE_SUBMIT');
  for(const [t,run] of [[target,'different-run'],[wrongTarget,'price-run']]){
    const result=await p.act('PRICE_DISMISS',t,run);assert.equal(result.ok,false);assert.equal(p.calls.ok,0);
  }
});

test('result popup with Temu permanently mounted spin-mask is accepted, OK clicked and next item can proceed',async()=>{
  const popup=processingHtml.replace('<div class="customBtns-vnaHY">',
    '<div data-testid="beast-core-spin-mask" class="Spn_spinningMask_123" style="background:rgba(255,255,255,.7)"></div><div class="customBtns-vnaHY">');
  const p=mount({processingHtml:popup});await prepared(p);
  const sent=await p.act('PRICE_SUBMIT');
  assert.equal(sent.ok,true,JSON.stringify(sent));
  assert.equal(sent.data.priceResult.state,'submitted');
  assert.equal(p.calls.ok,0);
  const closed=await p.act('PRICE_DISMISS');
  assert.equal(closed.ok,true,JSON.stringify(closed));
  assert.equal(p.calls.ok,1);
  assert.equal(closed.data.priceResult.state,'dismissed');
});

test('processing popup still loading its data is not treated as a failed price update',async()=>{
  const p=mount({processingHtml:processingHtml.replace('class="priceWrap-PHc5e"','class="priceWrap-PHc5e" style="display:none"')});
  await prepared(p);
  const sent=await p.act('PRICE_SUBMIT');
  assert.equal(sent.ok,false);
  assert.equal(sent.error.code,'PRICE_RESULT_UNKNOWN');
  assert.equal(sent.data.clicked,true);
  assert.equal(p.calls.ok,0);
});

test('next item refreshes Inactive via All once after previous result was acknowledged',async()=>{
  const p=mount();await prepared(p);
  assert.equal((await p.act('PRICE_SUBMIT')).ok,true);
  assert.equal((await p.act('PRICE_DISMISS')).ok,true);
  let allClicks=0,inactiveClicks=0;
  const all=document.querySelector('[role="tab"]');
  const inactive=document.querySelector('#inactive');
  const setSelected=tab=>{
    for(const el of document.querySelectorAll('[role="tab"]'))el.setAttribute('aria-selected',String(el===tab));
  };
  all.addEventListener('click',()=>{allClicks++;setSelected(all);});
  inactive.addEventListener('click',()=>{inactiveClicks++;setSelected(inactive);});
  const next={...target,goodsId:'610572464653022',skuId:'158918084937323',sourceKey:'741070853842947:610395297310989'};
  const attempt=await p.act('PRICE_PREPARE',next);
  assert.equal(attempt.ok,false);
  assert.equal(attempt.error.code,'PRICE_TARGET_NOT_FOUND');
  assert.equal(allClicks,1);
  assert.equal(inactiveClicks,1);
  assert.equal(p.calls.submit,1,'refresh must never submit a second price');
});

test('no refresh happens before the first item or while a result popup remains open',async()=>{
  const p=mount();let allClicks=0;
  document.querySelector('[role="tab"]').addEventListener('click',()=>allClicks++);
  await prepared(p);
  assert.equal(allClicks,0);
  assert.equal((await p.act('PRICE_SUBMIT')).ok,true);
  const next={...target,goodsId:'610572464653022',skuId:'158918084937323',sourceKey:'741070853842947:610395297310989'};
  const attempt=await p.act('PRICE_PREPARE',next);
  assert.equal(attempt.ok,false);
  assert.equal(allClicks,0);
  assert.equal(p.calls.submit,1);
});

test('A Review blocked reason on the current Inactive row prevents opening the price editor',async()=>{
  const p=mount();
  const row=document.querySelector('#products tbody tr');
  const status=row.cells[2];
  status.querySelector('[class*="subTag-"]').textContent='Review blocked reason';
  const result=await p.act('PRICE_PREPARE');
  assert.equal(result.ok,false);assert.equal(result.data.clicked,false);
  assert.equal(result.error.code,'PRICE_INACTIVE_BLOCKED');
  assert.equal(p.calls.pencil,0);assert.equal(p.calls.submit,0);
});

test('A visible Apply in this row Base Price cell prevents price editing before opening any popup',async()=>{
  const p=mount();
  const base=document.querySelector('#products tbody tr [class*="supplyPrice-"]');
  const offer=document.createElement('div');
  offer.className='box-1sOr6';
  offer.innerHTML='<div class="price-2LaMu">$26.23</div><div class="textButton-31ia9" role="button"><span>Apply</span></div>';
  base.closest('td').append(offer);
  const result=await p.act('PRICE_PREPARE');
  assert.equal(result.ok,false);assert.equal(result.data.clicked,false);
  assert.equal(result.error.code,'PRICE_INACTIVE_BLOCKED');
  assert.equal(p.calls.pencil,0);assert.equal(p.calls.submit,0);
});
