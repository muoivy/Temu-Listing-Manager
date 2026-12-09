import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {readSellerOperations,openSellerProductsTabs}=loadTs(path.join(root,'background/seller-operations.ts'));
const {chromeDependencies}=loadTs(path.join(root,'background/chrome-gateway.ts'));
const originalSend=chromeDependencies.send,originalLease=chromeDependencies.lease;
const product=(id,sku='101')=>({goodsId:id,skuIds:sku?[sku]:[],productTitle:`Product ${id}`,category:'Test Category',
  status:'Inactive',substatus:'',basePrice:'$9.00',priceApproved:true,quantity:'0',page:1,orderIndex:0});
function mockChrome(tabs){
  globalThis.chrome={tabs:{get:async(id)=>{
    const found=tabs.find(x=>x.id===id);if(!found)throw new Error('No tab');return found;
  },query:async()=>tabs}};
  chromeDependencies.lease=async fn=>fn();
}
function restore(){
  chromeDependencies.send=originalSend;chromeDependencies.lease=originalLease;
  delete globalThis.chrome;
}
const tab={id:123,windowId:4,url:'https://seller.temu.com/products.html',status:'complete',title:'Products'};

test('read-only scanner follows selected Seller tab across two pages and restores page 1',async()=>{
  mockChrome([tab,{id:999,windowId:4,url:'https://seller.temu.com/products.html',title:'Another shop'}]);
  let current=0;const seen=[];
  chromeDependencies.send=async(id,request)=>{
    assert.equal(id,123);
    seen.push(request.action);
    switch(request.action.type){
      case 'PREPARE_SELLER_OP':return {ok:true,data:{clicked:true}};
      case 'READ_SELLER_OP_PAGE':{
        const pages=[['7001','7002'],['7003']];const ids=pages[current];
        return {ok:true,data:{operationPage:{products:ids.map(product),pageSignature:ids.join('|'),
          hasNext:current===0,paginationUncertain:false,currentPage:current+1,totalRows:3}}};
      }
      case 'NEXT_SELLER_OP_PAGE':current++;return {ok:true,data:{clicked:true}};
      case 'RESTORE_SELLER_OP_PAGE':return {ok:true,data:{clicked:true}};
      default:throw new Error('Unexpected command: '+request.action.type);
    }
  };
  try {
    const snapshot=await readSellerOperations({tabId:123,windowId:4,sellerMallId:'741070853918431',operation:'stock'});
    assert.equal(snapshot.complete,true);assert.equal(snapshot.view,'Inactive');
    assert.equal(snapshot.mallIdVerified,true);assert.equal(snapshot.pagesScanned,2);
    assert.deepEqual(snapshot.products.map(p=>[p.goodsId,p.page,p.orderIndex]),[['7001',1,0],['7002',1,1],['7003',2,2]]);
    assert.deepEqual(seen.map(x=>x.type),['PREPARE_SELLER_OP','READ_SELLER_OP_PAGE','NEXT_SELLER_OP_PAGE','READ_SELLER_OP_PAGE','RESTORE_SELLER_OP_PAGE']);
    assert(seen.filter(x=>'view' in x).every(x=>x.view==='Inactive'));
  }finally{restore();}
});

test('Category selected separately reads Incomplete and supports a verified zero-product tab',async()=>{
  mockChrome([tab]);const commands=[];
  chromeDependencies.send=async(_id,request)=>{
    commands.push(request.action);
    if(request.action.type==='READ_SELLER_OP_PAGE')return {ok:true,data:{operationPage:{products:[],pageSignature:'',hasNext:false,paginationUncertain:false,totalRows:0}}};
    return {ok:true,data:{clicked:true}};
  };
  try {
    const snap=await readSellerOperations({tabId:123,windowId:4,sellerMallId:'123456',operation:'category'});
    assert.equal(snap.view,'Incomplete');assert.equal(snap.products.length,0);
    assert(commands.filter(x=>'view' in x).every(x=>x.view==='Incomplete'));
  }finally{restore();}
});

test('Scanner fails closed on repeated Goods ID + SKU ID across pages, never returns a partial result',async()=>{
  mockChrome([tab]);let current=0;
  chromeDependencies.send=async(_id,request)=>{
    if(request.action.type==='NEXT_SELLER_OP_PAGE'){current++;return {ok:true,data:{clicked:true}};}
    if(request.action.type==='READ_SELLER_OP_PAGE')return {ok:true,data:{operationPage:{
      products:current?[product('111')]:[product('111'),product('222')],pageSignature:current?'111':'111|222',
      hasNext:!current,paginationUncertain:false,currentPage:current+1,totalRows:3
    }}};
    return {ok:true,data:{clicked:true}};
  };
  try {await assert.rejects(()=>readSellerOperations({tabId:123,windowId:4,sellerMallId:'123456',operation:'price'}),/Goods ID 111 \+ SKU ID 101 appears more than once/);}
  finally{restore();}
});


test('Inactive multi-variant Goods ID retains each distinct SKU across pages',async()=>{
  mockChrome([tab]);let current=0;const seen=[];
  const goods='610525220023592';
  const pages=[[product(goods,'162594576924796'),product(goods,'162594576940988')],
    [product(goods,'162594576957372'),product('610804392939050','1696382324100')]];
  chromeDependencies.send=async(_id,request)=>{
    seen.push(request.action.type);
    if(request.action.type==='NEXT_SELLER_OP_PAGE'){
      assert.equal(request.action.expectedSignature,
        pages[current].map(p=>`${p.goodsId}/${p.skuIds.join(',')}`).join('|'));
      current++;return {ok:true,data:{clicked:true}};
    }
    if(request.action.type==='READ_SELLER_OP_PAGE')return {ok:true,data:{operationPage:{
      products:pages[current],pageSignature:pages[current].map(p=>`${p.goodsId}/${p.skuIds.join(',')}`).join('|'),
      hasNext:current===0,paginationUncertain:false,currentPage:current+1,totalRows:4
    }}};
    return {ok:true,data:{clicked:true}};
  };
  try{
    for(const operation of ['price','stock']){
      current=0;const snap=await readSellerOperations({tabId:123,windowId:4,sellerMallId:'741070853918431',operation});
      assert.equal(snap.view,'Inactive');assert.equal(snap.pagesScanned,2);
      assert.equal(snap.products.length,4);
      assert.deepEqual(snap.products.filter(p=>p.goodsId===goods).map(p=>p.skuIds[0]),
        ['162594576924796','162594576940988','162594576957372']);
      assert.deepEqual(snap.products.map(p=>p.orderIndex),[0,1,2,3]);
    }
    assert.equal(seen.filter(s=>s==='NEXT_SELLER_OP_PAGE').length,2);
  }finally{restore();}
});

test('Inactive 8 SKU(s) in total on one page: Price and Stock return 8 rows without Next',async()=>{
  mockChrome([tab]);const seen=[];
  const goods='610525220023592';
  const products=Array.from({length:8},(_,i)=>product(goods,String(162594576924796+i)));
  chromeDependencies.send=async(_id,request)=>{
    seen.push(request.action.type);
    if(request.action.type==='NEXT_SELLER_OP_PAGE')throw new Error('Next must not be used when 8 SKU rows match total 8');
    if(request.action.type==='READ_SELLER_OP_PAGE')return {ok:true,data:{operationPage:{
      products,pageSignature:products.map(p=>`${p.goodsId}/${p.skuIds[0]}`).join('|'),
      hasNext:false,paginationUncertain:false,currentPage:undefined,totalRows:8
    }}};
    return {ok:true,data:{clicked:true}};
  };
  try {
    for(const operation of ['price','stock']){
      const snapshot=await readSellerOperations({tabId:123,windowId:4,sellerMallId:'741070853918431',operation});
      assert.equal(snapshot.view,'Inactive');
      assert.equal(snapshot.complete,true);
      assert.equal(snapshot.pagesScanned,1);
      assert.equal(snapshot.totalRows,8);
      assert.equal(snapshot.products.length,8);
      assert.equal(new Set(snapshot.products.map(p=>p.goodsId)).size,1);
      assert.equal(new Set(snapshot.products.map(p=>p.skuIds[0])).size,8);
    }
    assert.equal(seen.filter(type=>type==='READ_SELLER_OP_PAGE').length,2);
    assert.equal(seen.filter(type=>type==='NEXT_SELLER_OP_PAGE').length,0);
  }finally{restore();}
});

test('A repeated Goods ID without any SKU fails closed across pages',async()=>{
  mockChrome([tab]);let current=0;
  chromeDependencies.send=async(_id,request)=>{
    if(request.action.type==='NEXT_SELLER_OP_PAGE'){current++;return {ok:true,data:{clicked:true}};}
    if(request.action.type==='READ_SELLER_OP_PAGE')return {ok:true,data:{operationPage:{
      products:current?[product('111')]:[product('111','')],pageSignature:current?'111/101':'111/NO_SKU',
      hasNext:!current,paginationUncertain:false,currentPage:current+1,totalRows:2
    }}};
    return {ok:true,data:{clicked:true}};
  };
  try {await assert.rejects(()=>readSellerOperations({tabId:123,windowId:4,sellerMallId:'123456',operation:'stock'}),/SKU ID is missing/);}
  finally{restore();}
});

test('Rejects wrong selected window and tab navigation out of Seller Products',async()=>{
  mockChrome([tab]);let sent=0;
  chromeDependencies.send=async()=>{sent++;return {ok:true,data:{clicked:true}};};
  try {
    await assert.rejects(()=>readSellerOperations({tabId:123,windowId:88,sellerMallId:'123',operation:'category'}),/no longer the original Seller Products page/);
    assert.equal(sent,0);
    globalThis.chrome.tabs.get=async()=>({...tab,pendingUrl:'https://seller.temu.com/product-info.html?goods_id=777'});
    await assert.rejects(()=>readSellerOperations({tabId:123,windowId:4,sellerMallId:'123',operation:'category'}),/no longer the original Seller Products page/);
    assert.equal(sent,0);
  }finally{restore();}
});

test('Lists Seller Products tabs from multiple Chrome windows and excludes editor and competitor tabs',async()=>{
  mockChrome([tab,{id:55,windowId:9,url:'https://seller.temu.com/products.html?tab=2',title:'Second Seller'},
    {id:56,windowId:9,url:'https://seller.temu.com/product-info.html?goods_id=99'},
    {id:57,windowId:9,url:'https://www.temu.com/store.html'}]);
  try {assert.deepEqual((await openSellerProductsTabs()).map(x=>[x.id,x.windowId]),[[123,4],[55,9]]);}
  finally{restore();}
});

test('Read-only Seller scan aborts and exposes no mixed-shop snapshot when Mall changes between pages',async()=>{
  mockChrome([tab]);let current=0,guards=0;
  chromeDependencies.send=async(_id,request)=>{
    if(request.action.type==='NEXT_SELLER_OP_PAGE'){
      current++;return {ok:true,data:{clicked:true}};
    }
    if(request.action.type==='READ_SELLER_OP_PAGE')return {ok:true,data:{operationPage:{
      products:current?[product('444')]:[product('333')],pageSignature:current?'444/101':'333/101',
      hasNext:!current,paginationUncertain:false,currentPage:current+1,totalRows:2
    }}};
    return {ok:true,data:{clicked:true}};
  };
  try {
    await assert.rejects(()=>readSellerOperations({tabId:123,windowId:4,sellerMallId:'741070854014183',operation:'category'},async()=>{
      guards++;if(guards>4)throw new Error('SELLER_SHOP_CHANGED');
    }),/SELLER_SHOP_CHANGED/);
    assert(guards>4);
  }finally{restore();}
});
