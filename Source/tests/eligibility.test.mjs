import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {isEligibleRow,hasApprovedBasePrice,initialListingPriceEvidence}=loadTs(path.join(root,'content/selectors.ts'));
function visible(text=''){
  return {textContent:text,isConnected:true,parentElement:null,childNodes:[],getClientRects:()=>[{}],hasAttribute:()=>false,
    getAttribute:()=>null,ownerDocument:{defaultView:{getComputedStyle:()=>({display:'block',visibility:'visible',opacity:'1',fill:'rgb(10,136,0)'})}}};
}
function mockRow(statusText,priceCheck){
  const status=visible(statusText),label=visible(statusText);
  status.querySelectorAll=()=>[label];
  const svg=visible();svg.getAttribute=name=>name==='fill'?priceCheck?'#0a8800':'#cccccc':null;svg.querySelector=()=>({});
  svg.ownerDocument.defaultView.getComputedStyle=()=>({display:'block',visibility:'visible',opacity:'1',fill:priceCheck?'rgb(10,136,0)':'rgb(204,204,204)'});
  const price=visible('Price not important');price.querySelectorAll=()=>[svg];
  const statusMarker={closest:()=>status},priceMarker={closest:()=>price};
  return {closest:()=>null,querySelector:selector=>selector.includes('statusTagWrapper-')?statusMarker:selector.includes('supplyPrice-')?priceMarker:null};
}
test('Seller target is eligible only when exact Product to be completed plus green check',()=>{
  assert.equal(isEligibleRow(mockRow('Product to be completed',true)),true);
  assert.equal(isEligibleRow(mockRow('Product to be completed',false)),false);
  assert.equal(isEligibleRow(mockRow('In process',true)),false);
  assert.equal(isEligibleRow(mockRow('Product to be completed - pending',true)),false);
});
test('Green Base price icon is enough; the price text amount is not used as eligibility',()=>{
  assert.equal(hasApprovedBasePrice(mockRow('Product to be completed',true)),true);
});

function editableRow({status='Product to be completed',main='Incomplete',base='$150.00',edit=true,disabled=false}={}) {
  const visible=(text='')=>({textContent:text,isConnected:true,parentElement:null,childNodes:[],
    getClientRects:()=>[{}],hasAttribute:()=>false,getAttribute:()=>null,
    ownerDocument:{defaultView:{getComputedStyle:()=>({display:'block',visibility:'visible',opacity:'1',fill:'rgb(0,0,0)'})}}});
  const marker=visible(status);marker.querySelectorAll=()=>status==='Product to be completed'?[visible(status)]:[];
  const mainEl=visible(main);marker.querySelector=()=>mainEl;
  const priceCell=visible(base);priceCell.querySelectorAll=()=>[];
  const button=visible('Edit');button.closest=()=>disabled?{hasAttribute:()=>true,getAttribute:()=>null}:null;
  button.classList=disabled?['disabled']:[];
  const actions=visible('Edit More');actions.querySelectorAll=()=>edit?[button]:[];
  const row={cells:[{},actions],closest:()=>null,querySelector(selector){
    if(selector.includes('statusTagWrapper-'))return {closest:()=>marker};
    if(selector.includes('supplyPrice-'))return {closest:()=>priceCell};
    return null;
  }};
  return row;
}
test('Incomplete without green icon accepts only numeric Base and enabled Edit action in same row',()=>{
  const row=editableRow();
  assert.equal(initialListingPriceEvidence(row),'edit-action');
  assert.equal(isEligibleRow(row),true);
  assert.equal(isEligibleRow(editableRow({edit:false})),false);
  assert.equal(isEligibleRow(editableRow({disabled:true})),false);
  assert.equal(isEligibleRow(editableRow({base:'Unfilled'})),false);
  assert.equal(isEligibleRow(editableRow({base:'$0.00'})),false);
  assert.equal(isEligibleRow(editableRow({status:'In process'})),false);
  assert.equal(isEligibleRow(editableRow({main:'Inactive'})),false);
});
