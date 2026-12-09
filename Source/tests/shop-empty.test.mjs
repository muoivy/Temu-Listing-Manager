import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const collector=readFileSync(join(root,'public/collector.js'),'utf8');

function isolate(name) {
  const start=collector.indexOf(`  function ${name}(`);
  assert.ok(start>=0,`Missing ${name}`);
  const end=collector.indexOf('\n  function ',start+4);
  assert.ok(end>start,`Cannot isolate ${name}`);
  return collector.slice(start,end);
}
const helpers=['readShopItemTotal','detectUnavailableOrEmptyShop','assertShopHasProducts'];
function node(text,{top=100,visible=true,children=[]}={}){
  return {textContent:text,top,visible,children,isConnected:true,
    getBoundingClientRect(){return {top:this.top,bottom:this.top+50,height:50,width:400};}};
}
function makeScenario({notices=[],searchLabel=null,boundary=600,shopGridPresent=false}={}){
  const document={
    querySelectorAll(selector){
      if(selector==='input[placeholder], [role="searchbox"][aria-label]'){
        return searchLabel===null?[]:[{getAttribute:()=>searchLabel}];
      }
      if(selector.startsWith('div, span, p, h1')) return notices;
      return [];
    }
  };
  const context={document,
    normalizeText:v=>String(v||'').replace(/\s+/g,' ').trim(),
    getShopRecommendationBoundary:()=>boundary,
    findPrimaryProductList:()=>shopGridPresent?{cards:[1]}:null,
    isBeforeShopRecommendations:n=>n.top < boundary,
    isVisible:n=>n.visible,
  };
  vm.createContext(context);
  vm.runInContext(helpers.map(isolate).join('\n')+`\nthis.shopState={${helpers.join(',')}};`,context);
  return context.shopState;
}

test('Temu explicit This store is unavailable is classified, with the right error code',()=>{
  const notice=node('This store is unavailable.');
  const scan=makeScenario({notices:[notice]});
  assert.equal(scan.detectUnavailableOrEmptyShop().kind,'unavailable');
  assert.throws(()=>scan.assertShopHasProducts(),/SHOP_UNAVAILABLE:.*Top picks for you/);
});
test('Unavailable takes priority even when recommendations are rendered below it',()=>{
  const scan=makeScenario({notices:[node('This store is unavailable.',{top:90}),
    node('No products yet',{top:900})],boundary:600});
  assert.equal(scan.detectUnavailableOrEmptyShop().kind,'unavailable');
});
test('Explicit No products yet produces SHOP_EMPTY and does not scan recommendations',()=>{
  const scan=makeScenario({notices:[node('No products yet')]});
  assert.equal(scan.detectUnavailableOrEmptyShop().kind,'empty');
  assert.throws(()=>scan.assertShopHasProducts(),/SHOP_EMPTY:.*Top picks for you/);
});
test('Search all 0 items confirms truly empty shop in either mode',()=>{
  const scan=makeScenario({searchLabel:'Search all 0 items'});
  assert.equal(scan.readShopItemTotal(),0);
  assert.equal(scan.detectUnavailableOrEmptyShop().kind,'empty');
});
test('A stale Search all 0 items placeholder cannot override visible shop products',()=>{
  const scan=makeScenario({searchLabel:'Search all 0 items',shopGridPresent:true});
  assert.equal(scan.detectUnavailableOrEmptyShop(),null);
});
test('No explicit notice or item total is unknown, not an empty store',()=>{
  const scan=makeScenario({notices:[node('Top picks for you',{top:800})]});
  assert.equal(scan.detectUnavailableOrEmptyShop(),null);
  assert.doesNotThrow(()=>scan.assertShopHasProducts());
});
test('Hidden and below-recommendation notices are never interpreted as shop status',()=>{
  const scan=makeScenario({notices:[node('This store is unavailable.',{top:100,visible:false}),
    node('No products yet',{top:800})]});
  assert.equal(scan.detectUnavailableOrEmptyShop(),null);
});
test('Search all 94 items does not trigger empty state',()=>{
  const scan=makeScenario({searchLabel:'Search all 94 items'});
  assert.equal(scan.readShopItemTotal(),94);
  assert.equal(scan.detectUnavailableOrEmptyShop(),null);
});
test('Preflight checks unavailable before scanning, after loading and during scan',()=>{
  const preflight=collector.indexOf('    assertShopHasProducts();',collector.indexOf('  async function run('));
  const listWait=collector.indexOf('    let listElement = await waitForProductList',collector.indexOf('  async function run('));
  assert.ok(preflight>=0 && preflight<listWait);
  assert.match(collector,/if \(!listElement\) \{\s*assertShopHasProducts\(\);/);
  assert.match(collector,/const check = \(\) => \{\s*\/\/ Resolve early when Temu displays/);
  assert.match(collector,/if \(detectUnavailableOrEmptyShop\(\)\) \{ finish\(null\); return; \}/);
  assert.match(collector,/SHOP_PRODUCTS_NOT_READY:/);
  assert.match(collector,/SHOP_UNAVAILABLE:/);
  assert.match(collector,/SHOP_EMPTY:/);
});
