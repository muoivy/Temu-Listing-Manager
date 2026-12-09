import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const htmlReader=loadTs(path.join(root,'src/source-research/search-html.ts'));
const tabSearch=loadTs(path.join(root,'src/source-research/tab-search.ts'));

class El {
  constructor(text='',attrs={}){this.textContent=text;this.attrs=attrs;this.one=new Map();this.many=new Map();}
  getAttribute(name){return this.attrs[name]??null;}
  querySelector(selector){return this.one.get(selector)??null;}
  querySelectorAll(selector){return this.many.get(selector)??[];}
  closest(){return null;}
  withOne(selector,element){this.one.set(selector,element);return this;}
  withMany(selector,elements){this.many.set(selector,elements);return this;}
}
function amazonRoot(){
  const title=new El().withOne('a[href*="/dp/"] h2',new El('Chunky Soup, 18.8 oz Can',{'aria-label':'Chunky Soup, 18.8 oz Can'}))
    .withOne('.a-row.a-color-secondary h2',new El("Campbell's"));
  const price=new El().withMany('[data-csa-c-price-to-pay]',[new El('',{'data-csa-c-price-to-pay':'1.98'})]);
  const card=new El('',{'data-asin':'B01COSHFG2'}).withOne('[data-cy="title-recipe"]',title)
    .withOne('[data-cy="price-recipe"]',price).withMany('img[alt]',[new El('',{alt:'Soup can'})])
    .withMany('[aria-label]',[]).withMany('span.a-size-small',[]);
  return new El().withMany('[data-component-type="s-search-result"][data-asin]',[card]);
}
function walmartRoot(){
  const card=new El('',{'data-dca-id':'10321646'})
    .withOne('[data-automation-id="product-title"]',new El("Campbell's Chunky Steak & Potato Soup, 18.8 oz Can"))
    .withOne('[data-testid="unified-global-product-price-a11y-text"]',new El('Price Now $2.08 Was $2.48 11.1 ¢/oz'));
  return new El().withMany('[role="group"][data-dca-ctx="itemTile"][data-dca-id]',[card]);
}
const keyword="Campbell's Chunky Soup";
const amazonUrl='https://www.amazon.com/s?k=Campbell%27s+Chunky+Soup';
const walmartUrl='https://www.walmart.com/search?q=Campbell%27s+Chunky+Soup';
const html='<html><title>Search</title><body>Product Card</body></html>';
const okay=(url)=>({ok:true,status:200,url,contentType:'text/html',html});
const response=(url,code=200,content=html,headers={})=>{
  const reply=new Response(content,{status:code,headers:{'content-type':'text/html',...headers}});
  Object.defineProperty(reply,'url',{value:url});return reply;
};

// Exact parsing logic continues to use v1.3.7 adapters: only transport changed.
test('Synced-tab HTML reader parses Amazon $1.98 and Walmart Now $2.08',()=>{
  const amazon=htmlReader.validateAndScanSearchHtml('amazon',keyword,okay(amazonUrl),amazonRoot);
  assert.equal(amazon.products[0].mainPriceUsd,1.98);
  assert.equal(amazon.products[0].productId,'B01COSHFG2');
  const walmart=htmlReader.validateAndScanSearchHtml('walmart',keyword,okay(walmartUrl),walmartRoot);
  assert.equal(walmart.products[0].mainPriceUsd,2.08);
  assert.equal(walmart.products[0].productId,'10321646');
});

test('Response validation refuses different keyword, login redirects, non-HTML and 503',()=>{
  assert.equal(htmlReader.isExpectedSearchResponse(amazonUrl,'amazon',keyword),true);
  assert.equal(htmlReader.isExpectedSearchResponse('https://www.amazon.com/s?k=another','amazon',keyword),false);
  assert.throws(()=>htmlReader.validateAndScanSearchHtml('amazon',keyword,okay('https://www.amazon.com/ap/signin'),amazonRoot),/chuyển hướng khỏi/);
  assert.throws(()=>htmlReader.validateAndScanSearchHtml('amazon',keyword,{...okay(amazonUrl),contentType:'application/json'},amazonRoot),/HTML Search hợp lệ/);
  assert.throws(()=>htmlReader.validateAndScanSearchHtml('amazon',keyword,{ok:false,status:503,url:amazonUrl,html:'',contentType:''},amazonRoot),/HTTP 503/);
  assert.throws(()=>htmlReader.validateAndScanSearchHtml('amazon',keyword,{...okay(amazonUrl),html:'x'.repeat(17*1024*1024)},amazonRoot),/giới hạn/);
});

test('Missing product cards, CAPTCHA and all missing main prices are errors',()=>{
  assert.throws(()=>htmlReader.validateAndScanSearchHtml('amazon',keyword,okay(amazonUrl),
    ()=>({title:'Search',body:{textContent:'Needs JS'},querySelectorAll:()=>[]})),/không có Product Card/);
  assert.throws(()=>htmlReader.validateAndScanSearchHtml('amazon',keyword,okay(amazonUrl),
    ()=>({title:'Robot Check',body:{textContent:'Verify you are human'},querySelectorAll:()=>[]})),/yêu cầu xác minh/);
  const noPrice=()=>{const root=amazonRoot();root.querySelectorAll('[data-component-type="s-search-result"][data-asin]')[0]
    .one.delete('[data-cy="price-recipe"]');return root;};
  assert.throws(()=>htmlReader.validateAndScanSearchHtml('amazon',keyword,okay(amazonUrl),noPrice),/Main Price/);
});

test('Site-context fetch uses the already open retail origin with same-origin session and never navigates',async()=>{
  const savedFetch=globalThis.fetch,savedLocation=globalThis.location;
  let called=0,init,url;
  globalThis.location={origin:'https://www.amazon.com',href:'https://www.amazon.com/'};
  globalThis.fetch=async(request,options)=>{called++;url=request;init=options;return response(amazonUrl);};
  try{
    const result=await tabSearch.fetchSearchWithinSyncedTab({origin:'https://www.amazon.com',url:amazonUrl,
      requestId:'test-current-origin',timeoutMs:1000,maxBytes:16*1024*1024});
    assert.equal(result.ok,true);assert.equal(result.url,amazonUrl);
    assert.equal(called,1);assert.equal(url,amazonUrl);
    assert.equal(init.credentials,'same-origin');assert.equal(init.cache,'no-store');
    assert.equal(init.method,'GET');assert.equal(init.redirect,'follow');
    assert.equal(globalThis.location.href,'https://www.amazon.com/');
    assert.deepEqual(Object.keys(globalThis.__temuListingManagerSearchRequestsV138||{}),[]);
  }finally{globalThis.fetch=savedFetch;globalThis.location=savedLocation;}
});

test('If a tab changes to another origin, no request is sent',async()=>{
  const savedFetch=globalThis.fetch,savedLocation=globalThis.location;
  globalThis.location={origin:'https://other.com',href:'https://other.com/'};
  globalThis.fetch=async()=>{throw Error('Must not fetch');};
  try {
    const result=await tabSearch.fetchSearchWithinSyncedTab({origin:'https://www.amazon.com',url:amazonUrl,
      requestId:'wrong-site',timeoutMs:1000,maxBytes:16*1024*1024});
    assert.equal(result.ok,false);assert.match(result.error,/website khác/);
  }finally{globalThis.fetch=savedFetch;globalThis.location=savedLocation;}
});

test('HTTP 503 from same-origin retailer fetch is reported rather than bypassed',async()=>{
  const savedFetch=globalThis.fetch,savedLocation=globalThis.location;
  globalThis.location={origin:'https://www.amazon.com',href:'https://www.amazon.com/'};
  globalThis.fetch=async()=>response(amazonUrl,503,'Service unavailable');
  try {
    const reply=await tabSearch.fetchSearchWithinSyncedTab({origin:'https://www.amazon.com',url:amazonUrl,
      requestId:'denied',timeoutMs:1000,maxBytes:16*1024*1024});
    assert.equal(reply.ok,false);assert.equal(reply.status,503);assert.equal(reply.html,'');
    assert.throws(()=>htmlReader.validateAndScanSearchHtml('amazon',keyword,reply,amazonRoot),/HTTP 503/);
  }finally{globalThis.fetch=savedFetch;globalThis.location=savedLocation;}
});

test('Response body length is limited before transfer to extension',async()=>{
  const savedFetch=globalThis.fetch,savedLocation=globalThis.location;
  globalThis.location={origin:'https://www.amazon.com',href:'https://www.amazon.com/'};
  globalThis.fetch=async()=>response(amazonUrl,200,'ok',{'content-length':'20000000'});
  try{
    const reply=await tabSearch.fetchSearchWithinSyncedTab({origin:'https://www.amazon.com',url:amazonUrl,
      requestId:'huge',timeoutMs:1000,maxBytes:16*1024*1024});
    assert.equal(reply.ok,false);assert.match(reply.error,/giới hạn/);assert.equal(reply.html,'');
  }finally{globalThis.fetch=savedFetch;globalThis.location=savedLocation;}
});

test('Tab orchestration injects self-contained Search fetch only into the synchronized tab',async()=>{
  let calls=0,detail;
  const result=await tabSearch.scanUsingSyncedTab('walmart',keyword,220,{
    getTab:async(id)=>{assert.equal(id,220);return {id,url:'https://www.walmart.com/'};},
    execute:async injected=>{calls++;detail=injected;return [{result:okay(walmartUrl)}];},
    parseHtml:walmartRoot,
  });
  assert.equal(calls,1);assert.equal(detail.target.tabId,220);assert.equal(detail.world,'ISOLATED');
  assert.equal(detail.func,tabSearch.fetchSearchWithinSyncedTab);
  assert.equal(detail.args[0].url,walmartUrl);
  assert.equal(result.products[0].mainPriceUsd,2.08);
  await assert.rejects(tabSearch.scanUsingSyncedTab('walmart',keyword,220,{
    getTab:async()=>({id:220,url:'https://www.amazon.com/'}),execute:async()=>{throw Error('Must not inject');}
  }),/đồng bộ lại/);
});

test('Stop triggers a real abort in the same isolated-world tab request',async()=>{
  const savedFetch=globalThis.fetch,savedLocation=globalThis.location;
  globalThis.location={origin:'https://www.amazon.com',href:'https://www.amazon.com/'};
  let arrived;const started=new Promise(r=>arrived=r);
  globalThis.fetch=(_url,options)=>new Promise((_resolve,reject)=>{
    arrived();
    options.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true});
  });
  const stop=new AbortController();let aborted=false;
  try {
    const task=tabSearch.scanUsingSyncedTab('amazon',keyword,221,{
      signal:stop.signal,getTab:async()=>({id:221,url:'https://www.amazon.com/'}),
      execute:async detail=>{
        if(detail.func===tabSearch.cancelSyncedTabSearch){
          aborted=await detail.func(...detail.args);return [{result:aborted}];
        }
        return [{result:await detail.func(...detail.args)}];
      },parseHtml:amazonRoot,
    });
    await started;
    stop.abort();
    await assert.rejects(task,/Đã dừng tìm kiếm/);
    assert.equal(aborted,true);
  }finally{globalThis.fetch=savedFetch;globalThis.location=savedLocation;}
});

test('Source scanner never creates, updates or reloads tabs; Seller scripts remain unchanged',()=>{
  const page=fs.readFileSync(path.join(root,'src/source-research/page.ts'),'utf8');
  const transport=fs.readFileSync(path.join(root,'src/source-research/tab-search.ts'),'utf8');
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'public/manifest.json'),'utf8'));
  assert.match(page,/scanUsingSyncedTab\(source,keyword,syncedId/);
  assert.match(page,/chrome\.tabs\.get\(syncedId\)/);
  assert.match(page,/activeAbort\?\.abort\(\)/);
  for(const code of [page,transport])assert.doesNotMatch(code,/chrome\.tabs\.(?:create|update|reload|remove)\(/);
  assert.match(transport,/chrome\.scripting\.executeScript/);
  assert.doesNotMatch(transport,/chrome\.cookies|document\.body\.innerHTML/);
  assert.equal(manifest.content_scripts.length,1);
  assert.equal(manifest.content_scripts[0].matches.every(v=>v.includes('seller.temu.com')),true);
});
