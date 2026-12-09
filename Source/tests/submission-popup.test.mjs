import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {findSubmissionSuccessModal}=loadTs(path.join(root,'content/submission-modal.ts'));
const {TemuAdapter}=loadTs(path.join(root,'content/adapter.ts'));

class Element {
  constructor(tag,text='',hidden=false) {
    this.tagName=tag.toUpperCase();this.localText=text;this.hidden=hidden;
    this.children=[];this.parentElement=null;this.ownerDocument=null;this.isConnected=true;
    this.attrs={};this.events=[];this.classList=[];
  }
  append(...nodes){for(const node of nodes){node.parentElement=this;this.children.push(node);}return this;}
  get textContent(){return this.localText+this.children.map(el=>el.textContent).join('');}
  hasAttribute(key){return key==='hidden'?this.hidden:this.attrs[key]!==undefined;}
  getAttribute(key){return this.attrs[key]??null;}
  getClientRects(){return this.hidden?[]:[{width:100,height:40}];}
  matches(selector){return selector.split(',').some(s=>{
    s=s.trim();if(['h1','h2','h3','h4','h5','h6','strong','span','div','p','button'].includes(s))return this.tagName.toLowerCase()===s;
    if(s==='[role="heading"]')return this.attrs.role==='heading';
    if(s==='[role="button"]')return this.attrs.role==='button';
    return false;
  });}
  querySelectorAll(selector){const found=[];const scan=node=>{for(const child of node.children){if(child.matches(selector))found.push(child);scan(child);}};scan(this);return found;}
  closest(selector){for(let item=this;item;item=item.parentElement){if(item.matches(selector))return item;}return null;}
  scrollIntoView(){}
  click(){this.ownerDocument.log.push('click');this.events.push('click');}
}
function dom({title='Submission successful',body="Your submission is being processed. The content shown on the 'Edit product' page will remain unchanged until the update is complete.",button='Got it',hidden=false}={}) {
  const heading=new Element('div',title),paragraph=new Element('p',body),ack=new Element('button',button);
  const modal=new Element('div','',hidden).append(heading,paragraph,ack);
  const document={body:new Element('div').append(modal),log:[],defaultView:{getComputedStyle:()=>({display:'block',visibility:'visible',opacity:'1'})},
    querySelectorAll(selector){const b=this.body;return [...(b.matches(selector)?[b]:[]),...b.querySelectorAll(selector)];},
    querySelector(){return null;}};
  function link(node){node.ownerDocument=document;for(const child of node.children)link(child);}link(document.body);
  return {document,heading,modal,ack};
}
function mockedContext({journal=true,wrongJournal=false,storageFails=false,redirected=true}={}) {
  const {document,ack}=dom();const key='topSalesManagerSubmission:run-current:6102';
  const store=journal?{[key]:{runId:wrongJournal?'other-run':'run-current',goodsId:'6102',commandId:'submit-a',intentAt:'2026-11-20T00:00:00.000Z'}}:{};
  globalThis.document=document;
  globalThis.location={origin:'https://seller.temu.com',pathname:redirected?'/products.html':'/product-info.html',search:redirected?'':'?goods_id=6102',href:redirected?'https://seller.temu.com/products.html':'https://seller.temu.com/product-info.html?goods_id=6102'};
  globalThis.chrome={storage:{local:{get:async key=>({[key]:store[key]}),set:async next=>{
    if(storageFails)throw Error('disk full');document.log.push('saved');Object.assign(store,next);
  }}},runtime:{sendMessage:async msg=>{document.log.push('event');return {ok:true};}}};
  return {document,ack,store};
}
function check(adapter,runId='run-current'){
  return adapter.execute({channel:'top-sales-manager/content',runId,commandId:'check1',action:{type:'CHECK_SUBMISSION',goodsId:'6102'}});
}

test('finds the actual non-ARIA Temu popup by title, description and Got it',()=>{
  const {document,ack}=dom();const found=findSubmissionSuccessModal(document);
  assert.equal(found?.acknowledge,ack);
  assert.match(found?.text??'',/Submission successful/);
});

test('visually displayed dialog is accepted even inside an aria-hidden animation container',()=>{
  const {document,modal,ack}=dom();modal.attrs['aria-hidden']='true';
  assert.equal(findSubmissionSuccessModal(document)?.acknowledge,ack);
});

test('an incomplete popup with title and Got it but no processing confirmation is never proof',()=>{
  const {document}=dom({body:'Please review the details before submitting.'});
  assert.equal(findSubmissionSuccessModal(document),undefined);
});

test('never accepts generic success toast, wrong button, hidden dialog or incomplete message',()=>{
  for(const options of [
    {title:'Product saved successfully'},
    {body:'A different operation completed. The update is complete.'},
    {button:'Submit'},
    {hidden:true}
  ])assert.equal(findSubmissionSuccessModal(dom(options).document),undefined);
});

test('redirect to Products: save evidence, click Got it, notify background; no Seller search',async()=>{
  const f=mockedContext();const adapter=new TemuAdapter();
  try{
    const response=await check(adapter);
    assert.equal(response.ok,true);
    assert.equal(response.data.evidence.kind,'success-message');
    assert.equal(response.data.evidence.goodsId,'6102');
    assert.equal(response.data.evidence.url,'https://seller.temu.com/products.html');
    assert.deepEqual(f.document.log,['saved','click','event']);
    assert.ok(f.store['topSalesManagerSubmission:run-current:6102'].evidence);
    assert.equal(f.ack.events.length,1);
    // Same run and Goods ID: the durable receipt, not the removed dialog,
    // makes subsequent read-only checks idempotent.
    f.ack.isConnected=false;
    const again=await adapter.execute({channel:'top-sales-manager/content',runId:'run-current',commandId:'check2',action:{type:'CHECK_SUBMISSION',goodsId:'6102'}});
    assert.equal(again.data.evidence.goodsId,'6102');
    assert.equal(f.ack.events.length,1);
  }finally{adapter.dispose();}
});

test('does not dismiss a success popup without the current run/Goods ID Submit journal',async()=>{
  const f=mockedContext({journal:false});const adapter=new TemuAdapter();
  try{
    const response=await check(adapter);
    assert.equal(response.ok,true);
    assert.equal(response.data.evidence,undefined);
    assert.deepEqual(f.document.log,[]);
  }finally{adapter.dispose();}
});

test('mismatched journal cannot authorize a click or successful completion',async()=>{
  const f=mockedContext({wrongJournal:true});const adapter=new TemuAdapter();
  try{
    const response=await check(adapter);
    assert.equal(response.ok,false);
    assert.equal(response.error.code,'SUBMISSION_JOURNAL_UNCERTAIN');
    assert.equal(f.ack.events.length,0);
  }finally{adapter.dispose();}
});

test('a storage failure keeps the explicit popup open and prevents false success',async()=>{
  const f=mockedContext({storageFails:true});const adapter=new TemuAdapter();
  try{
    const response=await check(adapter);
    assert.equal(response.ok,false);
    assert.equal(response.error.code,'SUBMISSION_EVIDENCE_NOT_SAVED');
    assert.equal(f.ack.events.length,0);
  }finally{adapter.dispose();}
});
