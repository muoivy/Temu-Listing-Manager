import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {isPrimaryTileRect,mainImagePreview,imagePreviewDiagnostic}=loadTs(path.join(root,'content/upload-state.ts'));
const {retryStepForIssue}=loadTs(path.join(root,'background/policy.ts'));
const main={left:79,top:301,width:247,height:247};
function image(rect,{src='blob:https://seller.temu.com/1234',complete=true,width=1254}={}){
  const doc={defaultView:{getComputedStyle:()=>({display:'block',visibility:'visible',opacity:'1'})}};
  const img={isConnected:true,parentElement:null,ownerDocument:doc,complete,naturalWidth:width,naturalHeight:width,src,currentSrc:src,
    getBoundingClientRect:()=>rect,getClientRects:()=>[rect],hasAttribute:()=>false,getAttribute:()=>null};
  return img;
}
function modal(images){const el={isConnected:true,parentElement:null,hasAttribute:()=>false,getAttribute:()=>null,getClientRects:()=>[main],ownerDocument:images[0]?.ownerDocument,matches:()=>false,querySelectorAll:(selector)=>selector==='img[src]'?images:[]};for(const img of images)img.parentElement=el;return el;}
test('Main image preview is identified by first slot bounds even after React replaces uploadWrapper',()=>{
  const preview=image({left:80,top:302,width:245,height:245});
  const other=image({left:337,top:302,width:119,height:119});
  const box=modal([other,preview]);
  assert.strictEqual(mainImagePreview(box,main),preview);
  assert.match(imagePreviewDiagnostic(box,main),/Main tile matches: 1/);
  assert.match(imagePreviewDiagnostic(box,main),/blob/);
});
test('an adjacent empty or populated carousel tile must never count as ready Main image',()=>{
  const other=image({left:337,top:302,width:119,height:119}, {src:'https://cdn.example.com/pic.png'});
  assert.equal(mainImagePreview(modal([other]),main),undefined);
  assert.equal(isPrimaryTileRect({left:337,top:302,width:119,height:119},main),false);
});
test('not-yet-decoded preview and tiny overlay icon must not confirm upload',()=>{
  assert.equal(mainImagePreview(modal([image({left:80,top:302,width:245,height:245},{complete:false})]),main),undefined);
  assert.equal(mainImagePreview(modal([image({left:80,top:302,width:245,height:245},{width:0})]),main),undefined);
  assert.equal(isPrimaryTileRect({left:95,top:313,width:25,height:25},main),false);
});
test('preview readiness does not rely on remote image URL or observing a spinner',()=>{
  const preview=image({left:80,top:302,width:245,height:245},{src:'data:image/png;base64,AAA'});
  assert.equal(mainImagePreview(modal([preview]),main),preview);
});
test('only pre-Save preview timeout may rewind to description for safe retry',()=>{
  const base={step:'image',status:'Error',submitAttempted:false};
  assert.equal(retryStepForIssue({...base,error:{code:'UPLOAD_NOT_CONFIRMED'}}),'description');
  assert.equal(retryStepForIssue({...base,error:{code:'IMAGE_SAVE_NOT_CONFIRMED'}}),'image');
  assert.equal(retryStepForIssue({...base,submitAttempted:true,error:{code:'UPLOAD_NOT_CONFIRMED'}}),'confirm');
});
