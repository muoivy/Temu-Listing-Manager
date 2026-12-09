import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {isUploadVisual,mainImagePreview,isMainImageUploadBusy,imagePreviewDiagnostic}=loadTs(path.join(root,'content/upload-state.ts'));

const tile={left:140,top:270,width:247,height:247};
const adjacent={left:400,top:270,width:118,height:118};
const doc={defaultView:{getComputedStyle:(node)=>({display:node.hiddenCss?'none':'block',visibility:'visible',opacity:'1'})}};
function node(rect,{ariaHidden=false,hiddenCss=false}={}){
  return {isConnected:true,hiddenCss,ownerDocument:doc,parentElement:null,
    hasAttribute:()=>false,getAttribute:(name)=>name==='aria-hidden'&&ariaHidden?'true':null,
    getBoundingClientRect:()=>rect,getClientRects:()=>[rect]};
}
function preview(rect=tile,options={}){
  return {...node(rect,options),complete:true,naturalWidth:1254,naturalHeight:1254,src:'blob:https://seller.temu.com/image',currentSrc:'blob:https://seller.temu.com/image'};
}
function modal(images=[],busy=[]){
  const box={...node({left:90,top:40,width:1200,height:780}),
    matches:()=>false,
    querySelectorAll:(selector)=>selector==='img[src]'?images:busy};
  for(const child of [...images,...busy])child.parentElement=box;
  return box;
}

test('ARIA-hidden preview is visibly rendered and can confirm a decoded Main image',()=>{
  const img=preview(tile,{ariaHidden:true});
  assert.equal(isUploadVisual(img),true);
  assert.strictEqual(mainImagePreview(modal([img]),tile),img);
});

test('image inside ARIA-hidden wrapper is still a visible upload preview',()=>{
  const img=preview();const box=modal([img]);
  const wrapper=node(tile,{ariaHidden:true});wrapper.parentElement=box;img.parentElement=wrapper;
  assert.strictEqual(mainImagePreview(box,tile),img);
});

test('CSS-hidden or undecoded images never confirm Main preview',()=>{
  const hidden=preview(tile,{hiddenCss:true});
  assert.equal(isUploadVisual(hidden),false);
  assert.equal(mainImagePreview(modal([hidden]),tile),undefined);
  const unloaded=preview();unloaded.naturalWidth=0;
  assert.equal(mainImagePreview(modal([unloaded]),tile),undefined);
});

test('busy animation only in the next empty tile does not block Main image readiness',()=>{
  const otherSpinner=node(adjacent);
  const box=modal([preview()], [otherSpinner]);
  assert.equal(isMainImageUploadBusy(box,tile),false);
  assert.ok(mainImagePreview(box,tile));
  assert.match(imagePreviewDiagnostic(box,tile),/Main tile busy: false/);
});

test('busy spinner in Main image tile blocks Save',()=>{
  const spinner=node({left:248,top:370,width:28,height:28});
  const box=modal([preview()], [spinner]);
  assert.equal(isMainImageUploadBusy(box,tile),true);
  assert.match(imagePreviewDiagnostic(box,tile),/Main tile busy: true/);
});

test('busy overlay across whole modal blocks Main image even if preview exists',()=>{
  const overlay=node({left:90,top:40,width:1200,height:780});
  assert.equal(isMainImageUploadBusy(modal([preview()],[overlay]),tile),true);
});

test('invisible spinner in Main image tile does not block Save',()=>{
  const spinner=node({left:248,top:370,width:28,height:28},{hiddenCss:true});
  assert.equal(isMainImageUploadBusy(modal([preview()],[spinner]),tile),false);
});
