/** Run the real bundled Source Research page with a fake Chrome/DOM environment.
 * This exercises the multi-page control -> transport -> checkpoint -> render path
 * without contacting Amazon, Walmart, or changing any browser tabs. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {FakeSourceKeywordIndexedDB} from './helpers/fake-source-keyword-idb.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const script=await readFile(path.join(root,'dist/source-research.js'),'utf8');
const KEY='temuSourceSearchSnapshotsV1';
const SELECTED_KEY='temuSourceResearchSelectedKeywordV1';
const keyOf=text=>text.toLowerCase();

class UIElement {
  constructor(tag='div'){
    this.tag=tag;this.textContent='';this.className='';this.value='';this.checked=false;this.disabled=false;
    this.children=[];this.listeners=new Map();this.classList={add:()=>{},remove:()=>{},toggle:()=>{}};
  }
  addEventListener(name,fn){this.listeners.set(name,fn);}
  fire(name,event={preventDefault(){}}){return this.listeners.get(name)?.(event);}
  replaceChildren(...items){this.children=items;}
  append(...items){this.children.push(...items);}
  add(item){this.children.push(item);}
  remove(){}
  click(){}
}
function mockAmazonCard(i){
  const asin=`B${String(i).padStart(9,'0')}`;
  const leaf=(text='',attr={})=>({textContent:text,getAttribute:key=>attr[key]??null});
  const recipe={querySelector:sel=>sel.includes('data-csa-c-price-to-pay')?leaf('',{'data-csa-c-price-to-pay':'1.98'}):null,
    querySelectorAll:()=>[]};
  const title={querySelector:sel=>sel.includes('h2')?leaf(`Soup from page ${i}`,{'aria-label':`Soup from page ${i}`}):null};
  return {getAttribute:key=>key==='data-asin'?asin:null,
    querySelector:sel=>sel==='[data-cy="title-recipe"]'?title:sel==='[data-cy="price-recipe"]'?recipe:null,
    querySelectorAll:()=>[]};
}
function mockWalmartCard(i){
  const leaf=text=>({textContent:text,getAttribute:()=>null});
  return {getAttribute:key=>key==='data-dca-id'?String(10000000+i):null,
    querySelector:sel=>sel==='[data-automation-id="product-title"]'?leaf(`Walmart soup page ${i}`):
      sel==='[data-testid="unified-global-product-price-a11y-text"]'?leaf('Price Now $2.08 Was $2.48'):null,
    querySelectorAll:()=>[]};
}
class SearchParser {
  parseFromString(content){
    const found=/MOCK_(amazon|walmart)_(\d+)/.exec(content);
    assert.ok(found,'Fake Search HTML is expected to contain a source/page marker');
    const source=found[1],page=Number(found[2]);
    return {querySelectorAll:selector=>{
      if(source==='amazon'&&selector==='[data-component-type="s-search-result"][data-asin]')return [mockAmazonCard(page)];
      if(source==='walmart'&&selector==='[role="group"][data-dca-ctx="itemTile"][data-dca-id]')return [mockWalmartCard(page)];
      return [];
    }};
  }
}
async function makeHarness({failSite='',failPage=0,initialStorage={},persistedDb}={}){
  const els=new Map();
  const get=id=>{
    if(!els.has(id))els.set(id,new UIElement());
    return els.get(id);
  };
  get('keyword').value='soup';
  get('page-start').value='1';get('page-count').value='3';get('page-step').value='1';
  get('site-amazon').checked=true;get('site-walmart').checked=true;
  get('filter-source').value='all';get('source-sort').value='default';
  const tabs=[{id:55,url:'https://www.amazon.com/',active:false},{id:56,url:'https://www.walmart.com/',active:true}];
  const calls=[],downloads=[];const storage={...initialStorage};const indexedDB=persistedDb??new FakeSourceKeywordIndexedDB();
  class HarnessURL extends URL {
    static createObjectURL(blob){downloads.push(blob);return 'blob:source-research-test';}
    static revokeObjectURL(){}
  }
  const schedule=(callback,delay,...args)=>{
    const timer=setTimeout(callback,delay,...args);
    if(delay===10000)timer.unref?.(); // CSV cleanup must not keep a completed test running.
    return timer;
  };
  const chrome={
    tabs:{query:async()=>tabs,get:async id=>tabs.find(t=>t.id===id)},
    scripting:{executeScript:async details=>{
      // All actions are read-only injected requests; never tab navigation.
      assert.equal(details.world,'ISOLATED');
      assert.ok([55,56].includes(details.target.tabId));
      const options=details.args[0];
      if(typeof options==='string')return [{result:false}];
      const url=new URL(options.url);const site=url.hostname.includes('amazon')?'amazon':'walmart';
      const page=Number(url.searchParams.get('page')||1);
      calls.push({site,page,url:options.url});
      if(site===failSite&&page===failPage)return [{result:{ok:false,status:503,url:options.url,
        contentType:'text/html',html:''}}];
      return [{result:{ok:true,status:200,url:options.url,
        contentType:'text/html',html:`<html><body>MOCK_${site}_${page}</body></html>`}}];
    }},
    storage:{local:{get:async()=>({...storage}),set:async obj=>Object.assign(storage,structuredClone(obj)),
      remove:async key=>delete storage[key]}},
    permissions:{request:async()=>true},
    runtime:{getURL:path=>`chrome-extension://test/${path}`},
  };
  const context=vm.createContext({chrome,document:{getElementById:get,createElement:tag=>new UIElement(tag),
    body:{append:()=>{}}},window:{location:{assign:()=>{}},confirm:()=>true},
    URL:HarnessURL,Date,Promise,AbortController,DOMParser:SearchParser,TextEncoder,TextDecoder,
    structuredClone,crypto:webcrypto,setTimeout:schedule,clearTimeout,console,Blob,indexedDB,DOMException,Option:class {constructor(text,value){this.text=text;this.value=value;}}});
  vm.runInContext(script,context,{filename:'source-research.js'});
  // main() is asynchronous: let it read saved state and attach event handlers.
  for(let i=0;i<80&&!get('search-form').listeners.has('submit');i++)
    await new Promise(resolve=>setTimeout(resolve,10));
  assert.ok(get('search-form').listeners.has('submit'),'Source Research startup should attach submit event');
  for(let i=0;i<80&&!get('amazon-tab').textContent.startsWith('Đã đồng bộ');i++)
    await new Promise(resolve=>setTimeout(resolve,10));
  assert.match(get('amazon-tab').textContent,/Đã đồng bộ/);
  return {get,calls,downloads,storage,chrome,indexedDB,records:indexedDB.rows};
}
async function waitFor(predicate,timeout=7000,debug){
  const start=Date.now();
  while(Date.now()-start<timeout){
    if(predicate())return;
    await new Promise(r=>setTimeout(r,20));
  }
  if(debug)console.log('Debug Scan:',debug());
  assert.fail('Timed out awaiting Source Research scan state');
}

test('Research page scans Amazon+Walmart page 1,2,3 without creating or navigating tabs, and stores cross-page metadata',async()=>{
  const h=await makeHarness();
  h.get('keyword').value='soup';
  h.get('search-form').fire('submit');
  await waitFor(()=>h.get('research-message').textContent.startsWith('Đã hoàn tất'),7000,()=>({msg:h.get('research-message').textContent,a:h.get('amazon-progress').textContent,w:h.get('walmart-progress').textContent,calls:h.calls,store:h.records.get("soup")}));
  assert.deepEqual(h.calls.filter(c=>c.site==='amazon').map(c=>c.page),[1,2,3]);
  assert.deepEqual(h.calls.filter(c=>c.site==='walmart').map(c=>c.page),[1,2,3]);
  const state=h.records.get("soup");
  assert.ok(state);
  for(const s of ['amazon','walmart']){
    const snapshot=state.snapshots[s];
    assert.equal(snapshot.complete,true);
    assert.deepEqual(Array.from(snapshot.requestedPages),[1,2,3]);
    assert.deepEqual(Array.from(snapshot.completedPages),[1,2,3]);
    assert.equal(snapshot.products.length,3);
    assert.deepEqual(Array.from(snapshot.products.map(x=>x.searchPage)),[1,2,3]);
    assert.deepEqual(Array.from(snapshot.products.map(x=>x.rank)),[1,2,3]);
  }
  assert.match(h.get('amazon-progress').textContent,/Hoàn tất 3\/3 trang/);
  assert.match(h.get('walmart-progress').textContent,/Hoàn tất 3\/3 trang/);
});

test('Stopping during page gap keeps completed page checkpoint and does not launch next page',async()=>{
  const h=await makeHarness();
  h.get('site-walmart').checked=false;
  h.get('keyword').value='soup';
  h.get('search-form').fire('submit');
  await waitFor(()=>h.records.get("soup")?.snapshots?.amazon?.completedPages?.length===1,7000,()=>({msg:h.get('research-message').textContent,a:h.get('amazon-progress').textContent,calls:h.calls,store:h.records.get("soup")}));
  h.get('stop-search').fire('click');
  await new Promise(resolve=>setTimeout(resolve,1300));
  assert.deepEqual(h.calls.map(c=>c.page),[1]);
  assert.deepEqual(Array.from(h.records.get("soup").snapshots.amazon.completedPages),[1]);
  assert.equal(h.records.get("soup").snapshots.amazon.complete,false);
  assert.match(h.get('research-message').textContent,/Đã dừng/);
});


test('Page-2 HTTP 503 keeps page-1 Amazon checkpoint while Walmart completes independently',async()=>{
  const h=await makeHarness({failSite:'amazon',failPage:2});
  h.get('keyword').value='soup';
  h.get('search-form').fire('submit');
  await waitFor(()=>h.get('research-message').textContent.includes('nguồn hoàn tất'));
  const amazon=h.records.get("soup").snapshots.amazon,walmart=h.records.get("soup").snapshots.walmart;
  assert.deepEqual(Array.from(amazon.completedPages),[1]);
  assert.equal(amazon.complete,false);
  assert.equal(amazon.products.length,1);
  assert.match(amazon.error,/Trang 2.*HTTP 503/);
  assert.match(h.get('amazon-progress').textContent,/Lỗi: Trang 2/);
  assert.deepEqual(Array.from(walmart.completedPages),[1,2,3]);
  assert.equal(walmart.complete,true);
  assert.deepEqual(h.calls.filter(x=>x.site==='amazon').map(x=>x.page),[1,2]);
  assert.deepEqual(h.calls.filter(x=>x.site==='walmart').map(x=>x.page),[1,2,3]);
});

test('Version-1 saved Source Research snapshots remain readable and use new default page settings',async()=>{
  const old={schema:1,lastKeyword:'soup',snapshots:{amazon:{source:'amazon',keyword:'soup',capturedAt:'date',products:[{
    source:'amazon',productId:'B000000001',title:'Prior soup',productUrl:'https://www.amazon.com/dp/B000000001',
    imageUrl:'',mainPriceUsd:1.98,rank:1,sponsored:false}],seenCards:1,skippedFresh:0,missingPrice:0}}};
  const h=await makeHarness({initialStorage:{[KEY]:old}});
  assert.equal(h.get('keyword').value,'soup');
  assert.equal(h.get('page-start').value,'1');
  assert.equal(h.get('page-count').value,'3');
  assert.equal(h.get('page-step').value,'1');
  assert.match(h.get('results-summary').textContent,/1 hiển thị \/ 1 sản phẩm/);
  assert.equal(h.records.get('soup').snapshots.amazon.products[0].title,'Prior soup');
  assert.equal(h.storage[KEY],undefined,'Legacy storage removed only after successful migration');
});

test('Searching another keyword does not replace the first; dropdown selection loads DB without a new Search request',async()=>{
  const h=await makeHarness();
  h.get('page-count').value='1';
  h.get('keyword').value='soup';
  h.get('search-form').fire('submit');
  await waitFor(()=>h.get('research-message').textContent.startsWith('Đã hoàn tất'));
  const soup=structuredClone(h.records.get('soup'));
  assert.equal(soup.snapshots.amazon.products.length,1);
  assert.equal(soup.snapshots.walmart.products.length,1);

  h.get('keyword').value='Popcorn';
  h.get('search-form').fire('submit');
  await waitFor(()=>h.records.has('popcorn') && h.get('research-message').textContent.startsWith('Đã hoàn tất'));
  assert.equal(h.records.get('soup').snapshots.amazon.products.length,1,'Old keyword kept');
  assert.equal(h.records.get('popcorn').snapshots.walmart.products.length,1,'New keyword saved');
  const requests=h.calls.length;
  h.get('saved-keywords').value='soup';
  h.get('saved-keywords').fire('change');
  await waitFor(()=>h.get('research-message').textContent.includes('Đã tải từ DB: "soup"'));
  assert.match(h.get('results-summary').textContent,/"soup"/);
  assert.equal(h.get('keyword').value,'soup');
  assert.equal(h.calls.length,requests,'DB selection must not contact Amazon/Walmart');
  assert.equal(h.get('source-product-rows').children.length,2);

  // Simulate closing and reopening the Source Research page with same IndexedDB.
  const reopened=await makeHarness({initialStorage:h.storage,persistedDb:h.indexedDB});
  assert.equal(reopened.get('keyword').value,'soup');
  assert.match(reopened.get('results-summary').textContent,/"soup"/);
  assert.equal(reopened.get('source-product-rows').children.length,2);
  assert.equal(reopened.calls.length,0,'Reload reads only IndexedDB');

  reopened.get('saved-keywords').value='popcorn';
  reopened.get('saved-keywords').fire('change');
  await waitFor(()=>reopened.get('research-message').textContent.includes('Đã tải từ DB: "Popcorn"'));
  assert.match(reopened.get('results-summary').textContent,/"Popcorn"/);
  assert.equal(reopened.calls.length,0);
});

test('Deleting one saved keyword leaves every other keyword and their product snapshots intact',async()=>{
  const h=await makeHarness();
  h.get('page-count').value='1';
  for(const word of ['soup','popcorn']){
    h.get('keyword').value=word;
    h.get('search-form').fire('submit');
    await waitFor(()=>h.records.has(word)&&h.get('research-message').textContent.startsWith('Đã hoàn tất'));
  }
  assert.equal(h.records.size,2);
  h.get('saved-keywords').value='soup';
  h.get('saved-keywords').fire('change');
  await waitFor(()=>h.get('research-message').textContent.includes('Đã tải từ DB: "soup"'));
  h.get('delete-keyword').fire('click');
  await waitFor(()=>h.get('research-message').textContent.startsWith('Đã xóa từ khóa'));
  assert.equal(h.records.has('soup'),false);
  assert.equal(h.records.size,1);
  assert.equal(h.records.get('popcorn').snapshots.amazon.products.length,1);
  assert.match(h.get('results-summary').textContent,/Tất cả 1 từ khóa/);
  assert.equal(h.get('delete-keyword').disabled,true,'All keywords view cannot delete multiple records');
  h.get('saved-keywords').value='popcorn';
  h.get('saved-keywords').fire('change');
  await waitFor(()=>h.get('research-message').textContent.includes('Đã tải từ DB: "popcorn"'));
  assert.equal(h.get('source-product-rows').children.length,2);
});

test('Old Chrome Storage can contain different Amazon and Walmart keywords; both migrate to separate DB records',async()=>{
  const snapshot=(source,word,id)=>({source,keyword:word,capturedAt:'date',products:[{
    source,productId:id,title:word+' '+source,productUrl:source==='amazon'?`https://www.amazon.com/dp/${id}`:`https://www.walmart.com/ip/${id}`,
    imageUrl:'',mainPriceUsd:2.99,rank:1,sponsored:false,
  }],seenCards:1,skippedFresh:0,missingPrice:0});
  const legacy={schema:1,lastKeyword:'soup',snapshots:{amazon:snapshot('amazon','soup','B000000001'),
    walmart:snapshot('walmart','popcorn','10321646')},paging:{startPage:1,pageCount:3,pageStep:1,maxPage:60}};
  const h=await makeHarness({initialStorage:{[KEY]:legacy}});
  assert.equal(h.records.size,2);
  assert.equal(h.records.get('soup').snapshots.amazon.products[0].title,'soup amazon');
  assert.equal(h.records.get('popcorn').snapshots.walmart.products[0].title,'popcorn walmart');
  assert.equal(h.storage[KEY],undefined,'Legacy key removed only after DB import');
  h.get('saved-keywords').value='popcorn';
  h.get('saved-keywords').fire('change');
  await waitFor(()=>h.get('research-message').textContent.includes('Đã tải từ DB: "popcorn"'));
  assert.equal(h.get('source-product-rows').children.length,1);
});

function savedKeywordDb(){
  const db=new FakeSourceKeywordIndexedDB();
  for(const [index,keyword] of ['soup','Popcorn'].entries()){
    const snapshots={};
    for(const source of ['amazon','walmart']){
      const id=source==='amazon'?'B000000001':'10321646';
      snapshots[source]={source,keyword,capturedAt:'date',complete:true,seenCards:1,skippedFresh:0,missingPrice:0,
        products:[{source,productId:id,title:`${keyword} ${source}`,imageUrl:'',
          productUrl:source==='amazon'?`https://www.amazon.com/dp/${id}`:`https://www.walmart.com/ip/${id}`,
          mainPriceUsd:index+2,rank:1,sponsored:false}]};
    }
    db.rows.set(keyOf(keyword),{key:keyOf(keyword),keyword,createdAt:1,updatedAt:index+1,snapshots});
  }
  return db;
}

test('All keywords keeps repeated product IDs per keyword, filters and exports correct keywords, and survives reopening',async()=>{
  const db=savedKeywordDb(),before=structuredClone([...db.rows]);
  const h=await makeHarness({persistedDb:db,initialStorage:{[SELECTED_KEY]:'soup'}});
  h.get('saved-keywords').value='';
  h.get('saved-keywords').fire('change');
  await waitFor(()=>h.get('research-message').textContent.startsWith('Đang xem tất cả 2 từ khóa'));
  assert.equal(h.get('source-product-rows').children.length,4,'The same product under two keywords remains two distinct results');
  assert.equal(h.get('delete-keyword').disabled,true);
  assert.equal(h.storage[SELECTED_KEY],'');
  h.get('filter-source').value='amazon';
  h.get('filter-source').fire('change');
  h.get('source-sort').value='price-asc';
  h.get('source-sort').fire('change');
  assert.equal(h.get('source-product-rows').children.length,2);
  h.get('export-csv').fire('click');
  assert.equal(h.downloads.length,1);
  const lines=(await h.downloads[0].text()).trim().split('\r\n');
  assert.equal(lines.length,3,'CSV follows the active marketplace filter');
  assert.match(lines[1],/^"Amazon","soup",/);
  assert.match(lines[2],/^"Amazon","Popcorn",/);
  assert.equal(h.calls.length,0);
  assert.deepEqual([...db.rows],before,'Viewing, filtering, sorting and export do not rewrite saved snapshots');
  const reopened=await makeHarness({persistedDb:db,initialStorage:h.storage});
  assert.match(reopened.get('results-summary').textContent,/Tất cả 2 từ khóa/);
  assert.equal(reopened.get('source-product-rows').children.length,4);
  assert.equal(reopened.get('saved-keywords').value,'');
  assert.equal(reopened.get('delete-keyword').disabled,true);
  assert.equal(reopened.calls.length,0);
});

test('A rapid keyword selection discards the stale DB reply before it can rewrite selection',async()=>{
  const h=await makeHarness({persistedDb:savedKeywordDb(),initialStorage:{[SELECTED_KEY]:'soup'}});
  const writes=[],save=h.chrome.storage.local.set;
  h.chrome.storage.local.set=async value=>{writes.push(structuredClone(value));return save(value);};
  h.get('saved-keywords').value='soup';
  h.get('saved-keywords').fire('change');
  h.get('saved-keywords').value='popcorn';
  h.get('saved-keywords').fire('change');
  await waitFor(()=>h.get('research-message').textContent.startsWith('Đã tải từ DB: "Popcorn"'));
  assert.equal(h.get('keyword').value,'Popcorn');
  assert.equal(h.storage[SELECTED_KEY],'Popcorn');
  assert.deepEqual(writes.map(value=>value[SELECTED_KEY]),['Popcorn']);
  assert.equal(h.calls.length,0);
});

test('Selection writes stay ordered when an older Chrome storage write finishes slowly',async t=>{
  const h=await makeHarness({persistedDb:savedKeywordDb(),initialStorage:{[SELECTED_KEY]:'Popcorn'}});
  const writes=[],save=h.chrome.storage.local.set;
  let releaseFirst;
  const firstWrite=new Promise(resolve=>{releaseFirst=resolve;});
  t.after(()=>releaseFirst());
  h.chrome.storage.local.set=async value=>{
    writes.push(structuredClone(value));
    if(writes.length===1)await firstWrite;
    return save(value);
  };
  h.get('saved-keywords').value='soup';
  h.get('saved-keywords').fire('change');
  await waitFor(()=>writes.length===1);
  h.get('saved-keywords').value='popcorn';
  h.get('saved-keywords').fire('change');
  await waitFor(()=>h.get('keyword').value==='Popcorn');
  assert.equal(writes.length,1,'Later selection waits for the earlier storage write');
  releaseFirst();
  await waitFor(()=>h.get('research-message').textContent.startsWith('Đã tải từ DB: "Popcorn"'));
  assert.deepEqual(writes.map(value=>value[SELECTED_KEY]),['soup','Popcorn']);
  assert.equal(h.storage[SELECTED_KEY],'Popcorn');
  assert.match(h.get('results-summary').textContent,/"Popcorn"/);
  assert.equal(h.calls.length,0);
});
