import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {viewForSellerOperation,decideSellerOperationPage}=loadTs(path.join(root,'src/seller/operations.ts'));
const {sellerProductsTabState,sellerProductsTabControl}=loadTs(path.join(root,'src/seller/tab-state.ts'));
const {parseVisibleSellerSkuIds,parseVisibleSellerStatus}=loadTs(path.join(root,'src/seller/operations-reader.ts'));
const {SellerOperationIdentityGuard,sellerOperationRowSignature}=loadTs(path.join(root,'src/seller/operations-identity.ts'));

test('Seller row parsing separates real SKU ID from Contribution SKU ID and preserves review substatus',()=>{
  assert.deepEqual(parseVisibleSellerSkuIds('Goods ID: 610804392907696 SKU ID: 160842230302945 Contribution SKU ID: 2325022205'),['160842230302945']);
  assert.deepEqual(parseVisibleSellerSkuIds('SKU ID: 123 SKU ID: 456 SKU ID: 123'),['123','456']);
  assert.deepEqual(parseVisibleSellerSkuIds('Contribution SKU ID: 88'),[]);
  assert.deepEqual(parseVisibleSellerStatus('Incomplete Product to be completed 11/19/2026'),{status:'Incomplete',substatus:'Product to be completed'});
  assert.deepEqual(parseVisibleSellerStatus('Incomplete In process 11/19/2026'),{status:'Incomplete',substatus:'In process'});
  assert.deepEqual(parseVisibleSellerStatus('Inactive'),{status:'Inactive',substatus:''});
});

test('Multi-variant identity uses Goods ID and SKU ID, not Goods ID alone',()=>{
  const guard=new SellerOperationIdentityGuard();
  const goodsId='610525220023592';
  const skus=['162594576924796','162594576940988','162594576957372'];
  for(const sku of skus)guard.add({goodsId,skuIds:[sku]});
  assert.notEqual(sellerOperationRowSignature({goodsId,skuIds:[skus[0]]}),
    sellerOperationRowSignature({goodsId,skuIds:[skus[1]]}));
  assert.throws(()=>guard.add({goodsId,skuIds:[skus[0]]}),/SKU ID 162594576924796 appears more than once/);
  guard.add({goodsId:'610804392907696',skuIds:[]});
});
test('A repeated Goods ID without readable SKU is ambiguous; overlapping multi-SKU rows also fail',()=>{
  const missingFirst=new SellerOperationIdentityGuard();
  missingFirst.add({goodsId:'222',skuIds:[]});
  assert.throws(()=>missingFirst.add({goodsId:'222',skuIds:['123']}),/SKU ID is missing/);
  const missingSecond=new SellerOperationIdentityGuard();
  missingSecond.add({goodsId:'222',skuIds:['123']});
  assert.throws(()=>missingSecond.add({goodsId:'222',skuIds:[]}),/SKU ID is missing/);
  const overlapping=new SellerOperationIdentityGuard();
  overlapping.add({goodsId:'222',skuIds:['123','456']});
  assert.throws(()=>overlapping.add({goodsId:'222',skuIds:['456','789']}),/SKU ID 456 appears more than once/);
  assert.throws(()=>new SellerOperationIdentityGuard().add({goodsId:'not-an-id',skuIds:[]}),/no readable Goods ID/);
});

test('Price-only Seller scan reads Inactive and refuses obsolete operation names',()=>{
  assert.equal(viewForSellerOperation('price'),'Inactive');
  for(const removed of ['category','stock'])assert.throws(()=>viewForSellerOperation(removed),/Only Base Price Update/);
});
test('Seller Operations pagination: complete totals, advance when needed, accept verified empty shops',()=>{
  const common={page:1,hasNext:true,currentPage:1,paginationUncertain:false,maxPages:200};
  assert.equal(decideSellerOperationPage({...common,count:25,scanned:25,totalRows:50}),'advance');
  assert.equal(decideSellerOperationPage({...common,count:25,scanned:25,totalRows:25}),'done');
  assert.equal(decideSellerOperationPage({...common,page:1,count:0,scanned:0,totalRows:0,hasNext:false}),'done');
  assert.throws(()=>decideSellerOperationPage({...common,count:0,scanned:0,totalRows:10}),/No verified product rows/);
});
test('Inactive with 8 SKU rows, no page numbers and a verified 8 SKU total is complete',()=>{
  assert.equal(decideSellerOperationPage({page:1,count:8,scanned:8,totalRows:8,
    hasNext:false,paginationUncertain:false,maxPages:200}),'done');
  // Once Temu confirms the full count, optional/missing paginator markup does
  // not invalidate the result. A genuinely incomplete scan still fails.
  assert.equal(decideSellerOperationPage({page:1,count:8,scanned:8,totalRows:8,
    hasNext:false,paginationUncertain:true,maxPages:200}),'done');
  assert.throws(()=>decideSellerOperationPage({page:1,count:7,scanned:7,totalRows:8,
    hasNext:false,paginationUncertain:true,maxPages:200}),/Could not verify/);
});
test('Never accept a partial Seller scan or duplicate/repeated pagination',()=>{
  const page={page:2,count:4,scanned:29,totalRows:30,hasNext:false,currentPage:2,paginationUncertain:false,maxPages:200};
  assert.throws(()=>decideSellerOperationPage(page),/only 29 were read/);
  assert.throws(()=>decideSellerOperationPage({...page,scanned:31}),/count changed/);
  assert.throws(()=>decideSellerOperationPage({...page,hasNext:true,paginationUncertain:true}),/Could not verify/);
  assert.throws(()=>decideSellerOperationPage({...page,currentPage:1}),/Expected page 2/);
  assert.throws(()=>decideSellerOperationPage({...page,page:200,currentPage:200,hasNext:true}),/More than 200/);
});
function fakeTabView(active){
  let doc;
  const labels=['All','Active','Inactive','Incomplete','Draft','Deleted'];
  const tabs=labels.map((text,index)=>({textContent:text,tagName:'SPAN',className:'nav-label',isConnected:true,ownerDocument:null,parentElement:null,
    getAttribute:()=>null,hasAttribute:()=>false,closest:()=>null,querySelectorAll:()=>[],
    getClientRects:()=>[{}],getBoundingClientRect:()=>({top:10,height:20,left:index*90,width:80})}));
  doc={querySelectorAll:()=>tabs,defaultView:{getComputedStyle:(el,pseudo)=>{
    const selected=el.textContent===active;
    return {display:'block',visibility:'visible',opacity:'1',color:selected?'rgb(0, 0, 0)':'rgb(148, 148, 148)',
      borderBottomWidth:'0px',borderBottomStyle:'none',borderBottomColor:'transparent',
      content:pseudo&&selected?'""':'none',height:pseudo&&selected?'4px':'0px',width:pseudo&&selected?'32px':'0px',
      backgroundColor:pseudo&&selected?'rgb(30, 30, 30)':'transparent'};
  }}};
  for(const item of tabs)item.ownerDocument=doc;
  return doc;
}
test('Inactive is detected only when its navigation entry is selected (not merely visible)',()=>{
  const inactive=fakeTabView('Inactive');
  assert.equal(sellerProductsTabState('Inactive',inactive),'active');
  assert.equal(sellerProductsTabState('Incomplete',inactive),'inactive');
  assert.equal(sellerProductsTabControl('Inactive',inactive).textContent,'Inactive');
  assert.equal(sellerProductsTabState('Inactive',fakeTabView('Incomplete')),'inactive');
  assert.equal(sellerProductsTabState('Inactive',fakeTabView('none')),'unknown');
});
test('Dashboard only exposes Incomplete/Inactive edit and Price Update, not removed actions',async()=>{
  const html=await readFile(path.join(root,'public/dashboard.html'),'utf8');
  for(const id of ['ops-initial','ops-inactive-edit','ops-price'])assert.match(html,new RegExp(`id="${id}"`));
  for(const id of ['ops-category','ops-stock'])assert.doesNotMatch(html,new RegExp(`id="${id}"`));
  assert.match(html,/id="price-update-workspace"/);
  assert.match(html,/id="initial-listing-workspace"/);
  assert.match(html,/id="seller-ops-rows"/);
  assert.doesNotMatch(html,/id="initial-listing-panel"|id="queue-rows"/);
});
test('Price Seller scan never calls product-edit, Submit or mutation APIs',async()=>{
  const src=await readFile(path.join(root,'src/seller/operations-reader.ts'),'utf8');
  const background=await readFile(path.join(root,'src/background/seller-operations.ts'),'utf8');
  assert.doesNotMatch(src,/(?:\.value\s*=|setTextInput|submit\(|UPLOAD_MAIN|\.dispatchEvent\()/);
  assert.doesNotMatch(background,/chrome\.tabs\.(?:create|update|reload|remove)\s*\(/);
  assert.doesNotMatch(background,/chrome\.storage\.(?:local|sync|session)\.(?:set|remove)\s*\(/);
  assert.match(background,/await verifySelectedTab\(tabId,windowId\)/);
  assert.match(background,/mallIdVerified:true/);
});
