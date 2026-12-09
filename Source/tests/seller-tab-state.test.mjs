import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {sellerIncompleteState,sellerProductsTabState}=loadTs(path.join(root,'seller/tab-state.ts'));
function makeView(selected,attributes={}) {
  const labels=['All','Active','Inactive','Incomplete','Draft','Deleted'];
  let doc;
  const tabs=labels.map((text,index)=>{
    const attrs=text==='Incomplete'?attributes:{};
    return {textContent:text,className:'seller-navigation-label',isConnected:true,parentElement:null,ownerDocument:null,
      getClientRects:()=>[{}],getBoundingClientRect:()=>({top:30,left:index*95,height:24,width:85}),
      getAttribute:(key)=>attrs[key]??null,hasAttribute:(key)=>Object.hasOwn(attrs,key),
      closest:()=>null,querySelectorAll:()=>[],contains:(el)=>el===undefined};
  });
  doc={querySelectorAll:()=>tabs,defaultView:{getComputedStyle:(el,pseudo)=>{
    const active=el.textContent===selected;
    return {display:'block',visibility:'visible',opacity:'1',color:active?'rgb(0, 0, 0)':'rgb(145, 145, 145)',
      borderBottomWidth:'0px',borderBottomStyle:'none',borderBottomColor:'transparent',
      content:pseudo&&active?'""':'none',height:pseudo&&active?'4px':'0px',width:pseudo&&active?'30px':'0px',
      backgroundColor:pseudo&&active?'rgb(30, 30, 30)':'transparent'};
  }}};
  tabs.forEach(tab=>tab.ownerDocument=doc);
  return doc;
}
test('detects the underlined black Incomplete tab even without aria-selected or active class',()=>{
  assert.equal(sellerIncompleteState(makeView('Incomplete')),'active');
});
test('does not mistake the visible Incomplete label for an active tab when Active is underlined',()=>{
  assert.equal(sellerIncompleteState(makeView('Active')),'inactive');
});
test('requires positive evidence when no Seller tab has a selected style',()=>{
  assert.equal(sellerIncompleteState(makeView('none')),'unknown');
});
test('respects explicit selected state on the Incomplete tab',()=>{
  assert.equal(sellerIncompleteState(makeView('none',{'aria-selected':'true'})),'active');
});

test('detects All tab as selected before Seller submission lookup',()=>{
  assert.equal(sellerProductsTabState('All',makeView('All')),'active');
  assert.equal(sellerProductsTabState('Incomplete',makeView('All')),'inactive');
});
test('does not mistake visible All label for selected when Incomplete is active',()=>{
  assert.equal(sellerProductsTabState('All',makeView('Incomplete')),'inactive');
});
