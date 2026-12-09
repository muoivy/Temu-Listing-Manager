import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const model=loadTs(path.join(root,'src/source-research/model.ts'));
const paginate=loadTs(path.join(root,'src/source-research/pagination.ts'));
const htmlReader=loadTs(path.join(root,'src/source-research/search-html.ts'));
const tabSearch=loadTs(path.join(root,'src/source-research/tab-search.ts'));
const keyword="Campbell's Chunky Soup";
const product=(source,id,price=1.98,rank=1)=>({source,productId:id,title:`Product ${id}`,
  mainPriceUsd:price,rank,sponsored:false,productUrl:`https://www.${source==='amazon'?'amazon':'walmart'}.com/${source==='amazon'?'dp':'ip'}/${id}`,
  imageUrl:''});
const capture=(source,products,extras={})=>({source,products,seenCards:products.length,
  skippedFresh:0,skippedUnavailable:0,missingPrice:products.filter(p=>p.mainPriceUsd===null).length,...extras});
const at=(source,id)=>source==='amazon'?`B${String(id).padStart(9,'0')}`:String(100000+id);

function amazonRoot(id='B000000001'){
  const title={getAttribute:()=>null,textContent:'Chicken Soup 18.8 oz',querySelector:()=>null};
  const area={querySelector:selector=>selector.includes('h2')?title:null};
  const price={querySelector:()=>null,querySelectorAll:()=>[{getAttribute:()=> '1.98'}]};
  const card={getAttribute:()=>id,querySelector:selector=>selector==='[data-cy="title-recipe"]'?area:selector==='[data-cy="price-recipe"]'?price:null,
    querySelectorAll:()=>[]};
  return {querySelectorAll:()=>[card]};
}
const okay=(url)=>({ok:true,status:200,url,contentType:'text/html',html:'<html>Results</html>'});

test('Page settings use exact start/count/step and internal 60-page safety cap',()=>{
  assert.deepEqual(paginate.DEFAULT_PAGE_SETTINGS,{startPage:1,pageCount:3,pageStep:1});
  assert.deepEqual(paginate.planResearchPages(paginate.DEFAULT_PAGE_SETTINGS),[1,2,3]);
  assert.deepEqual(paginate.planResearchPages({startPage:5,pageCount:3,pageStep:2}),[5,7,9]);
  assert.deepEqual(paginate.planResearchPages({startPage:59,pageCount:2,pageStep:1}),[59,60]);
  assert.deepEqual(paginate.planResearchPages({startPage:1,pageCount:60,pageStep:1}).length,60);
  for(const field of ['startPage','pageCount','pageStep']){
    for(const wrong of [0,-1,1.5,61,Infinity,NaN]){
      assert.throws(()=>paginate.planResearchPages({...paginate.DEFAULT_PAGE_SETTINGS,[field]:wrong}),/số nguyên/);
    }
  }
  assert.throws(()=>paginate.planResearchPages({startPage:59,pageCount:3,pageStep:2}),/giới hạn an toàn/);
});

test('Amazon and Walmart use page=N URL, page 1 keeps original URL, and validate each requested page',()=>{
  assert.equal(model.searchUrl('amazon',keyword,1),model.searchUrl('amazon',keyword));
  assert.equal(model.searchUrl('amazon',keyword,2),`https://www.amazon.com/s?k=Campbell%27s+Chunky+Soup&page=2`);
  assert.equal(model.searchUrl('walmart',keyword,3),`https://www.walmart.com/search?q=Campbell%27s+Chunky+Soup&page=3`);
  assert.throws(()=>model.searchUrl('walmart',keyword,61),/Trang Search/);
  assert.equal(htmlReader.isExpectedSearchResponse(model.searchUrl('amazon',keyword,2),'amazon',keyword,2),true);
  assert.equal(htmlReader.isExpectedSearchResponse(model.searchUrl('walmart',keyword,3),'walmart',keyword,3),true);
  assert.equal(htmlReader.isExpectedSearchResponse(model.searchUrl('amazon',keyword,1),'amazon',keyword,2),false);
  assert.equal(htmlReader.isExpectedSearchResponse(model.searchUrl('amazon',keyword,3),'amazon',keyword,2),false);
  assert.equal(htmlReader.isExpectedSearchResponse(model.searchUrl('walmart','other',3),'walmart',keyword,3),false);
});

test('Wrong returned page is never merged even when Product Cards exist',()=>{
  assert.throws(()=>htmlReader.validateAndScanSearchHtml('amazon',keyword,
    okay(model.searchUrl('amazon',keyword,1)),()=>amazonRoot(),2),/trang 2/);
  const data=htmlReader.validateAndScanSearchHtml('amazon',keyword,
    okay(model.searchUrl('amazon',keyword,2)),()=>amazonRoot(),2);
  assert.equal(data.products.length,1);
  assert.equal(data.products[0].mainPriceUsd,1.98);
});

test('Merges three pages in plan order with stable sequential ranks, original page/rank and no cross-page duplicate',()=>{
  const plan=[1,3,5];
  const one=paginate.mergePageCapture(undefined,capture('amazon',[product('amazon','B000000001',1.98,3),product('amazon','B000000002',3.49,7)]),1,plan,keyword,'date1');
  const two=paginate.mergePageCapture(one,capture('amazon',[product('amazon','B000000002',3.49,1),product('amazon','B000000003',5.29,2)],{seenCards:3,skippedFresh:1}),3,plan,keyword,'date2');
  const three=paginate.mergePageCapture(two,capture('amazon',[product('amazon','B000000004',8.01,1)],{skippedUnavailable:1}),5,plan,keyword,'date3');
  assert.deepEqual(three.products.map(p=>p.productId),['B000000001','B000000002','B000000003','B000000004']);
  assert.deepEqual(three.products.map(p=>p.rank),[1,2,3,4]);
  assert.deepEqual(three.products.map(p=>p.searchPage),[1,1,3,5]);
  assert.deepEqual(three.products.map(p=>p.pageRank),[3,7,2,1]);
  assert.deepEqual(three.completedPages,[1,3,5]);
  assert.deepEqual(three.requestedPages,plan);
  assert.equal(three.seenCards,6);
  assert.equal(three.skippedFresh,1);
  assert.equal(three.skippedUnavailable,1);
  assert.equal(three.complete,false);
  assert.equal(one.products.length,2);
});

test('Later duplicate with verified Main Price fills earlier missing price, without changing first position',()=>{
  const plan=[1,2];
  const first=paginate.mergePageCapture(undefined,capture('walmart',[
    product('walmart','10321646',null,1),product('walmart','10321647',2.99,2)]),1,plan,'soup','a');
  const next=paginate.mergePageCapture(first,capture('walmart',[
    product('walmart','10321646',2.08,1),product('walmart','10321648',4.99,2)]),2,plan,'soup','b');
  assert.equal(next.missingPrice,0);
  assert.deepEqual(next.products.map(p=>p.mainPriceUsd),[2.08,2.99,4.99]);
  assert.deepEqual(next.products.map(p=>p.searchPage),[1,1,2]);
});

test('Repeated page / wrong source / repeated checkpoint are rejected, previous checkpoint intact',()=>{
  const plan=[1,2,3];
  const before=paginate.mergePageCapture(undefined,capture('amazon',[
    product('amazon','B000000001',1.98)]),1,plan,'soup','a');
  assert.throws(()=>paginate.mergePageCapture(before,capture('amazon',[
    product('amazon','B000000001',1.98)]),2,plan,'soup','b'),/không có Product ID mới/);
  assert.throws(()=>paginate.mergePageCapture(before,capture('amazon',[]),1,plan,'soup','b'),/đã quét/);
  assert.throws(()=>paginate.mergePageCapture(before,capture('walmart',[]),2,plan,'soup','b'),/nguồn/);
  assert.throws(()=>paginate.mergePageCapture(before,capture('amazon',[]),20,plan,'soup','b'),/ngoài kế hoạch/);
  assert.equal(before.products.length,1);
  assert.deepEqual(before.completedPages,[1]);
});

test('Cap prevents unsafe snapshot size instead of silently truncating stored research',()=>{
  const plan=[1,2];
  const products=Array.from({length:paginate.MAX_SAVED_PRODUCTS_PER_SOURCE},(_,i)=>product('walmart',String(100000+i),1.99,i+1));
  const prior=paginate.mergePageCapture(undefined,capture('walmart',products),1,plan,'soup','a');
  assert.equal(prior.products.length,paginate.MAX_SAVED_PRODUCTS_PER_SOURCE);
  assert.throws(()=>paginate.mergePageCapture(prior,capture('walmart',[
    product('walmart','999999',1.98)]),2,plan,'soup','b'),/giới hạn lưu an toàn/);
  assert.deepEqual(prior.completedPages,[1]);
});

test('Synced-tab injection requests exact page 3 without tab navigation and stops if page 1 is returned',async()=>{
  const attempted=[];
  const url=model.searchUrl('amazon',keyword,3);
  const args={page:3,getTab:async()=>({id:77,url:'https://www.amazon.com/'}),
    parseHtml:()=>amazonRoot(),execute:async details=>{
      attempted.push(details);
      return [{result:okay(url)}];
    }};
  const output=await tabSearch.scanUsingSyncedTab('amazon',keyword,77,args);
  assert.equal(output.products.length,1);
  assert.equal(attempted[0].args[0].url,url);
  assert.equal(attempted[0].target.tabId,77);
  assert.equal(attempted[0].world,'ISOLATED');
  await assert.rejects(tabSearch.scanUsingSyncedTab('amazon',keyword,77,{...args,
    execute:async()=>[{result:okay(model.searchUrl('amazon',keyword,1))}]}),/trang 3/);
});

test('UI has only three page criteria, and source page is displayed and exported in CSV',async()=>{
  const [html,page,css]=await Promise.all(['public/source-research.html','src/source-research/page.ts',
    'src/source-research/source-research.css'].map(file=>readFile(path.join(root,file),'utf8')));
  for(const [id,value] of [['page-start',1],['page-count',3],['page-step',1]])
    assert.match(html,new RegExp(`id="${id}"[^>]+value="${value}"`));
  assert.match(html,/id="page-plan-summary"/);
  assert.doesNotMatch(html,/id="page-max"|Trang tối đa/);
  assert.match(page,/mergePageCapture\(checkpoint,data,page,pages,keyword/);
  assert.match(page,/await saveSourceSnapshot\(keyword,source,checkpoint\)/);
  assert.match(page,/source-product-rows/);
  assert.match(page,/product\.searchPage\?\?1/);
  assert.match(page,/'Search Page','Page Rank'/);
  assert.match(page,/paging:\{\.\.\.settings\}/);
  for(const code of [page,await readFile(path.join(root,'src/source-research/tab-search.ts'),'utf8')])
    assert.doesNotMatch(code,/chrome\.tabs\.(?:create|update|reload|remove)\(/);
  assert.match(css,/\.research-page-controls/);
});
