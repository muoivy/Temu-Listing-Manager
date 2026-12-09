import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'public/collector.js'), 'utf8');
const from = source.indexOf('  function readShopItemTotal() {');
const to = source.indexOf('  async function waitForNewProducts(', from);
assert.ok(from >= 0 && to > from, 'See more controller functions should be isolated');
const helpers = source.slice(from, to);

function makeFixture({plainDiv=false, blocked=false, count='Search all 94 items'}={}) {
  const calls = [];
  const listener = {
    isConnected: true,
    click() {calls.push('child.click');},
    dispatchEvent(event) {calls.push(event.type);return true;}
  };
  const rect = {top:220,bottom:272,left:200,right:440,width:240,height:52};
  const button = {
    isConnected:true,
    tagName:plainDiv?'DIV':'BUTTON',
    children:[],
    parentElement:null,
    textContent:'See more',
    scrollIntoView(){calls.push('scroll');},
    getBoundingClientRect:()=>rect,
    getAttribute:(name)=>name==='aria-label'?'See more':null,
    matches:()=>false,
    contains:(x)=>x===listener,
    hasAttribute:()=>false,
  };
  const list = {isConnected:true,getBoundingClientRect:()=>({top:0,bottom:190})};
  const placeholder = {getAttribute:()=>count};
  const doc = {
    querySelectorAll(q){
      if(q.includes('input[placeholder]'))return [placeholder];
      if(q==='span, div')return plainDiv?[button]:[];
      if(q.includes('button, a'))return plainDiv?[]:[button];
      return [];
    },
    elementFromPoint(){return blocked?{}:listener;}
  };
  const context={
    document:doc,window:{scrollY:0},innerWidth:1200,innerHeight:800,
    PointerEvent:class{constructor(type){this.type=type;}},
    MouseEvent:class{constructor(type){this.type=type;}},
    normalizeText:v=>String(v??'').trim(),
    isVisible:el=>Boolean(el?.isConnected),
    isInsideRecommendationSection:()=>false,
    getShopRecommendationBoundary:()=>null,
    isBeforeShopRecommendations:()=>true,
    getProductCards:()=>[],
    getComputedStyle:()=>({cursor:'pointer'}),
    uniqueElements:items=>[...new Set(items)],
    sleep:async()=>{},
    findPrimaryProductList:()=>list,
    findShopSeeMoreButton:null
  };
  vm.createContext(context);
  vm.runInContext(helpers + '\nthis.findShopSeeMoreButton=(list)=>findSeeMoreButton(list);\nthis.controller={readShopItemTotal,findSeeMoreButton,activateShopSeeMore};',context);
  return {calls,controller:context.controller,button,list};
}

test('reads actual total 94 only from shop search input',()=>{
  const {controller}=makeFixture();
  assert.equal(controller.readShopItemTotal(),94);
});
test('missing/malformed count is not guessed',()=>{
  for(const label of ['Search items','7 items in cart','Search all items']){
    const {controller}=makeFixture({count:label});
    assert.equal(controller.readShopItemTotal(),null);
  }
});
test('direct See more click hits the actual visible child, rather than a text wrapper',async()=>{
  const {calls,controller,list}=makeFixture();
  assert.equal(controller.findSeeMoreButton(list)?.tagName,'BUTTON');
  const result=await controller.activateShopSeeMore(list,'direct');
  assert.equal(result.activated,true);
  assert.deepEqual(calls,['scroll','child.click']);
});
test('non-semantic div See more can be found as fallback',async()=>{
  const {controller,list,calls}=makeFixture({plainDiv:true});
  assert.equal(controller.findSeeMoreButton(list)?.tagName,'DIV');
  assert.equal((await controller.activateShopSeeMore(list,'direct')).activated,true);
  assert.ok(calls.includes('child.click'));
});
test('pointer fallback emits mouse event sequence when direct click yields no new cards',async()=>{
  const {calls,controller,list}=makeFixture();
  assert.equal((await controller.activateShopSeeMore(list,'pointer')).activated,true);
  assert.deepEqual(calls,['scroll','pointerover','pointerdown','mousedown','pointerup','mouseup','child.click']);
});
test('covered or offscreen See more refuses to click a different element',async()=>{
  const {calls,controller,list}=makeFixture({blocked:true});
  const result=await controller.activateShopSeeMore(list,'direct');
  assert.equal(result.activated,false);
  assert.match(result.reason,/che|khung/);
  assert.ok(!calls.includes('child.click'));
});
test('Scan All uses 94-item completeness guard and manual-assist recovery instead of silently completing partial results',()=>{
  assert.match(source,/const expectedAllItems = readShopItemTotal\(\)/);
  assert.match(source,/collected\.size >= expectedAllItems/);
  assert.match(source,/Shop báo \$\{expectedAllItems\} items/);
  assert.match(source,/activateShopSeeMore\(listElement, 'direct'\)/);
  assert.match(source,/MANUAL_ASSIST_TIMEOUT_MS/);
  assert.match(source,/scanComplete: !incompleteReason/);
});
