import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {findConfirmedSubmission,submissionPageState}=loadTs(path.join(root,'seller/submission-locator.ts'));
const {findSellerListingAcrossPages}=loadTs(path.join(root,'seller/listing-locator.ts'));

function sellerFixture(views,{missingPager=false,unknownPager=false}={}) {
  let active='Incomplete',page=0;
  const visits=[];
  const seen=[];
  const access={
    select:async view=>{active=view;page=0;seen.push(view);},
    find:async goodsId=>findSellerListingAcrossPages(goodsId,{
      find:id=>(views[active][page]??[]).find(row=>row.goodsId===id),
      signature:()=> (views[active][page]??[]).map(row=>row.goodsId).join('|'),
      visibleRows:()=> (views[active][page]??[]).length,
      view:()=>({present:!missingPager,currentPage:page+1,
        hasNext:page<(views[active].length-1),uncertain:unknownPager,
        totalRows:views[active].flat().length}),
      first:async()=>{page=0;visits.push(`${active}:1`);},
      advance:async()=>{page++;visits.push(`${active}:${page+1}`);}
    }),
    status:row=>row.submitState||undefined
  };
  return {access,visits,seen};
}
const make=(ids,statuses={})=>ids.map(goodsId=>({goodsId,submitState:statuses[goodsId]}));

test('after Submit: verify exact Goods ID in Incomplete page 3 without text Search or All',async()=>{
  const views={Incomplete:[make(['101','102']),make(['103','104']),make(['105'],{'105':'In process'})],All:[make(['105'])]};
  const {access,seen,visits}=sellerFixture(views);
  const found=await findConfirmedSubmission('105',access);
  assert.equal(found?.status,'In process');assert.equal(found?.view,'Incomplete');
  assert.deepEqual(seen,['Incomplete']);assert.deepEqual(visits,['Incomplete:1','Incomplete:2','Incomplete:3']);
});

test('after Submit: verify Goods ID moved from Incomplete to All page 2',async()=>{
  const views={Incomplete:[make(['101','102']),make(['103','104'])],
    All:[make(['101','102']),make(['105'],{'105':'Under review'})]};
  const {access,seen,visits}=sellerFixture(views);
  const found=await findConfirmedSubmission('105',access);
  assert.equal(found?.status,'Under review');assert.equal(found?.view,'All');
  assert.deepEqual(seen,['Incomplete','All']);
  assert(visits.includes('All:2'));
});

test('visible Goods ID with Product to be completed does not authorize Submit success',async()=>{
  const views={Incomplete:[make(['105'])],All:[make(['105'])]};
  const {access,seen}=sellerFixture(views);
  assert.equal(await findConfirmedSubmission('105',access),undefined);
  assert.deepEqual(seen,['Incomplete','All']);
});

test('disappeared Goods ID is never accepted as evidence of successful Submit',async()=>{
  const views={Incomplete:[make(['101'])],All:[make(['102'])]};
  const {access}=sellerFixture(views);
  assert.equal(await findConfirmedSubmission('105',access),undefined);
});

test('uncertain pagination is not treated as an absent item or successful Submit',async()=>{
  const views={Incomplete:[make(['101']),make(['105'],{'105':'In process'})],All:[make(['105'])]};
  const {access}=sellerFixture(views,{unknownPager:true});
  await assert.rejects(()=>findConfirmedSubmission('105',access),{code:'SELLER_PAGINATION_UNCERTAIN'});
});

test('a confirmed empty Incomplete table permits checking All, but is never success',()=>{
  assert.equal(submissionPageState('',0,false),'empty');
  assert.equal(submissionPageState('',undefined,false),undefined);
  assert.equal(submissionPageState('',45,false),undefined);
  assert.equal(submissionPageState('101|102',45,true),undefined);
  assert.equal(submissionPageState('101|102',45,false),'rows');
});
