import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const dir=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const service=loadTs(path.join(dir,'background/seller-mall-sync.ts'));
const a={id:101,windowId:1,url:'https://seller.temu.com/products.html',title:'Temu Seller'};
const b={id:202,windowId:2,url:'https://seller.temu.com/products.html',title:'Another Products'};
const datg={mallId:'741070854014183',mallName:'DATG'};
const fillinus={mallId:'741070854014177',mallName:'Fillinus Thov'};
function fixture(){
  const tabs=[a,b];let current=datg;let scripts=0;
  globalThis.chrome={
    tabs:{query:async()=>structuredClone(tabs),get:async id=>{
      const found=tabs.find(t=>t.id===id);if(!found)throw Error('Tab missing');return structuredClone(found);
    }},
    scripting:{executeScript:async payload=>{
      assert.equal(payload.world,'MAIN');assert.equal(payload.target.allFrames,false);
      assert([101,202].includes(payload.target.tabId));
      scripts++;
      globalThis.window={rawData:{store:{layoutData:{mallData:{mallInfo:current}}}}};
      const result=payload.func();
      return [{frameId:0,result}];
    }}
  };
  return {switchTo:shop=>{current=shop;}, setError:()=>{current={mallId:'bad',mallName:'Invalid'};},
    scripts:()=>scripts,close:()=>delete globalThis.chrome,clear:()=>{delete globalThis.window;delete globalThis.chrome;},
    remove:()=>{tabs.splice(0,tabs.length);}};
}
test('MAIN world parser returns only the current Mall ID and Mall name, never the rest of rawData',()=>{
  globalThis.window={rawData:{store:{layoutData:{mallData:{mallInfo:{...datg,secretToken:'should not be returned'}}}}}};
  assert.deepEqual(service.readTemuMallIdentityInMainWorld(),datg);
  globalThis.window.rawData.store.layoutData.mallData.mallInfo=fillinus;
  assert.deepEqual(service.readTemuMallIdentityInMainWorld(),fillinus);
  delete globalThis.window;
});
test('Switch stores changes Mall ID on the same URL and Tab ID without manual linking',async()=>{
  const f=fixture();
  try {
    const first=await service.requireSellerShopTab({tabId:101,windowId:1,sellerMallId:datg.mallId});
    assert.equal(first.sellerMallId,datg.mallId);
    assert.equal(first.shopLabel,'DATG');
    assert.equal(first.identitySource,'temu-page');
    f.switchTo(fillinus);
    const second=await service.requireSellerShopTab({tabId:101,windowId:1,sellerMallId:fillinus.mallId});
    assert.equal(second.sellerMallId,fillinus.mallId);
    await assert.rejects(()=>service.requireSellerShopTab({tabId:101,windowId:1,sellerMallId:datg.mallId}),/SELLER_SHOP_CHANGED|Seller tab is now Fillinus Thov/);
    assert(f.scripts()>=6);
  } finally {f.clear();}
});
test('Unrecognized or changing Mall IDs fail closed, do not return stale identity',async()=>{
  const f=fixture();
  try {
    f.setError();
    await assert.rejects(()=>service.requireSellerShopTab({tabId:101,windowId:1}),/SELLER_MALL_NOT_READY|not exposed/);
    const tabs=await service.sellerTabsWithLiveMall();
    assert.equal(tabs.tabs.length,2);
    assert(tabs.tabs.every(t=>t.syncState==='unavailable'&&!t.identity));
    assert(tabs.tabs.every(t=>t.syncError.includes('SELLER_MALL_NOT_READY')));
  } finally {f.clear();}
});
test('A navigating or closed tab cannot masquerade as its former Seller shop',async()=>{
  const f=fixture();
  try {
    await assert.rejects(()=>service.requireSellerShopTab({tabId:101,windowId:2}),/no longer the same Seller Products page/);
    f.remove();
    await assert.rejects(()=>service.requireSellerShopTab({tabId:101,windowId:1}),/Seller Products tab was closed/);
  }finally{f.clear();}
});

test('Mall switch between consecutive MAIN world samples is not treated as a stable shop',async()=>{
  const f=fixture();let reads=0;
  const execute=globalThis.chrome.scripting.executeScript;
  globalThis.chrome.scripting.executeScript=async payload=>{
    reads++;
    if(reads===2)f.switchTo(fillinus);
    return execute(payload);
  };
  try {await assert.rejects(()=>service.requireSellerShopTab({tabId:101,windowId:1}),/switching stores/);}
  finally{f.clear();}
});
test('Never persist a manual Tab ID to Mall mapping in local or session storage',async()=>{
  const src=await import('node:fs/promises').then(fs=>fs.readFile(path.join(dir,'background/seller-mall-sync.ts'),'utf8'));
  assert.doesNotMatch(src,/chrome\.storage\.(?:session|local)\.set\s*\(/);
  assert.match(src,/world:'MAIN'/);
  assert.match(src,/window as unknown as \{rawData/);
});

test('Multiple Products tabs can read same live Mall, and closed active tab falls back to another verified matching Mall',async()=>{
  const tabs=[{...a},{...b,id:202,windowId:1},{id:303,windowId:1,url:'https://seller.temu.com/products.html',title:'Different Mall'}];
  const identities=new Map([[101,datg],[202,datg],[303,fillinus]]);
  const previous=globalThis.chrome;
  globalThis.chrome={tabs:{query:async()=>tabs.map(t=>({...t})),get:async id=>{
    const current=tabs.find(t=>t.id===id);
    if(!current)throw new Error('Closed tab');return {...current};
  }},scripting:{executeScript:async payload=>{
    globalThis.window={rawData:{store:{layoutData:{mallData:{mallInfo:identities.get(payload.target.tabId)}}}}};
    return [{result:payload.func()}];
  }}};
  try {
    const scan=await service.sellerTabsWithLiveMall();
    assert.equal(scan.tabs.length,3);
    assert.equal(scan.tabs.filter(t=>t.identity?.sellerMallId===datg.mallId).length,2);
    assert.equal(scan.tabs.filter(t=>t.identity?.sellerMallId===fillinus.mallId).length,1);
    // Active tab closed during scan. The recovery must require the same Mall.
    tabs.splice(tabs.findIndex(t=>t.id===101),1);
    assert.equal(await service.sellerTabIsClosed(101),true);
    const fallback=await service.replacementSellerTab({sellerMallId:datg.mallId,excludeTabId:101,windowId:1});
    assert.equal(fallback?.tabId,202);
    assert.equal(fallback?.sellerMallId,datg.mallId);
    tabs.splice(tabs.findIndex(t=>t.id===202),1);
    assert.equal(await service.replacementSellerTab({sellerMallId:datg.mallId,excludeTabId:101,windowId:1}),undefined);
  }finally {delete globalThis.window;globalThis.chrome=previous;}
});

test('A tab that changed Mall is not accepted as recovery for another Mall',async()=>{
  const tabs=[{...a},{...b,id:202,windowId:1}];
  const identities=new Map([[101,datg],[202,fillinus]]);
  const previous=globalThis.chrome;
  globalThis.chrome={tabs:{query:async()=>tabs,get:async id=>{
    const t=tabs.find(x=>x.id===id);if(!t)throw Error('Closed');return t;
  }},scripting:{executeScript:async req=>{
    globalThis.window={rawData:{store:{layoutData:{mallData:{mallInfo:identities.get(req.target.tabId)}}}}};
    return [{result:req.func()}];
  }}};
  try {
    assert.equal(await service.replacementSellerTab({sellerMallId:datg.mallId,excludeTabId:101,windowId:1}),undefined);
    assert.equal((await service.replacementSellerTab({sellerMallId:fillinus.mallId,excludeTabId:101,windowId:1}))?.tabId,202);
  }finally{delete globalThis.window;globalThis.chrome=previous;}
});
