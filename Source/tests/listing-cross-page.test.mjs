import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {findSellerListingAcrossPages}=loadTs(path.join(root,'seller/listing-locator.ts'));
function fixture(pages,{start=0,missingPager=false,unknownPager=false,totalRows}={}) {
  let current=start,firsts=0;
  const visits=[];
  const total=totalRows ?? pages.flat().length;
  const api={
    find:id=>pages[current].find(row=>row.id===id),
    signature:()=>pages[current].map(row=>row.id).join('|'),
    visibleRows:()=>pages[current].length,
    view:()=>({present:!missingPager,currentPage:missingPager?undefined:current+1,
      totalRows:total,hasNext:!missingPager && current<pages.length-1,uncertain:unknownPager}),
    first:async()=>{firsts++;current=0;visits.push('first');},
    advance:async(signature)=>{
      assert.equal(signature,api.signature());
      assert(current<pages.length-1);current++;visits.push(current+1);
    }
  };
  return {api,visits,get firsts(){return firsts;},get page(){return current+1;}};
}
const rows=(n,start)=>Array.from({length:n},(_,i)=>({id:String(start+i),name:`target${start+i}`}));
test('Retry can reload Products onto page 1 and autonomously find a target on page 2 of 54 rows',async()=>{
  const pages=[rows(25,1000),rows(25,1025),rows(4,1050)];
  const f=fixture(pages);
  const row=await findSellerListingAcrossPages('1030',f.api);
  assert.equal(row.name,'target1030');assert.equal(f.page,2);
  assert.deepEqual(f.visits,['first',2]);
});
test('works on page 3 and never assumes the target snapshot page is still correct',async()=>{
  const pages=[rows(25,2000),rows(25,2025),rows(4,2050)];
  const f=fixture(pages);
  assert.equal((await findSellerListingAcrossPages('2052',f.api)).id,'2052');
  assert.equal(f.page,3);assert.deepEqual(f.visits,['first',2,3]);
});
test('manual navigation to page 2 is accepted if the exact Goods ID is already visible',async()=>{
  const f=fixture([rows(25,3000),rows(6,3025)],{start:1});
  assert.equal((await findSellerListingAcrossPages('3027',f.api)).id,'3027');
  assert.equal(f.firsts,0);assert.deepEqual(f.visits,[]);
});
test('a single verified 100-items page needs no pagination',async()=>{
  const f=fixture([rows(54,4000)],{missingPager:true});
  assert.equal((await findSellerListingAcrossPages('4053',f.api)).id,'4053');
  assert.equal(f.firsts,0);
});
test('a genuinely missing Goods ID is reported only after every Seller page is checked',async()=>{
  const f=fixture([rows(25,5000),rows(25,5025),rows(4,5050)]);
  await assert.rejects(findSellerListingAcrossPages('9999999',f.api),e=>{
    assert.equal(e.code,'LISTING_NOT_FOUND');assert.match(e.detail,/Checked 3 page/);return true;
  });
  assert.deepEqual(f.visits,['first',2,3]);
});
test('missing pagination when 54 Seller rows are declared must NOT produce LISTING_NOT_FOUND',async()=>{
  const f=fixture([rows(25,6000)],{missingPager:true,totalRows:54});
  await assert.rejects(findSellerListingAcrossPages('9999999',f.api),e=>e.code==='SELLER_PAGINATION_UNCERTAIN');
});
test('stale Next or incomplete page totals cause an explicit safe pause, not target consumption',async()=>{
  const f=fixture([rows(25,7000),rows(4,7025)],{totalRows:54});
  await assert.rejects(findSellerListingAcrossPages('9999999',f.api),e=>e.code==='SELLER_PAGINATION_INCOMPLETE');
});
test('repeated Goods IDs across pages are rejected to prevent wrong target selection',async()=>{
  const f=fixture([rows(25,8000),rows(25,8010)]);
  await assert.rejects(findSellerListingAcrossPages('9999999',f.api),e=>e.code==='SELLER_ROWS_DUPLICATED');
});
test('active-page ambiguity stops lookup before clicking an unverified Next arrow',async()=>{
  const f=fixture([rows(25,9000),rows(4,9025)],{unknownPager:true});
  await assert.rejects(findSellerListingAcrossPages('9999999',f.api),e=>e.code==='SELLER_PAGINATION_UNCERTAIN');
  assert.deepEqual(f.visits,['first']);
});
test('queue no longer preflights Goods ID by reloading the Seller table; pagination stays for explicit manual review',()=>{
  const engine=readFileSync(path.join(root,'background/engine.ts'),'utf8');
  const adapter=readFileSync(path.join(root,'content/adapter.ts'),'utf8');
  assert.doesNotMatch(engine,/type:'INSPECT_LISTING'/);
  assert.doesNotMatch(adapter,/case 'INSPECT_LISTING'/);
  assert.match(engine,/const candidate=this.state.targets\[this.state.targetCursor\]/);
  assert.match(engine,/await this.deps.openWork\(owner\)/);
  assert.match(engine,/if\(allowManualProductsLookup\)/);
});
