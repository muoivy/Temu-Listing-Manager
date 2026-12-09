import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {checkScanPage}=loadTs(path.join(root,'seller/scan-policy.ts'));
const base={page:1,scannedRows:25,newRows:25,expectedTotal:31,currentPage:1,hasNext:true,paginationUncertain:false,maxPages:200};
test('page 1 of 31 rows requires paging, not silently saving only 25',()=>{
  assert.equal(checkScanPage(base),'advance');
  assert.throws(()=>checkScanPage({...base,hasNext:false}),/only 25 were read/i);
});
test('page 2 completes only when all reported Seller rows have been read',()=>{
  assert.equal(checkScanPage({...base,page:2,currentPage:2,scannedRows:31,newRows:6,hasNext:false}),'done');
  assert.throws(()=>checkScanPage({...base,page:2,currentPage:2,scannedRows:30,newRows:5,hasNext:false}),/only 30 were read/i);
});
test('rejects uncertain navigation, stale page, unexpected totals and page cap',()=>{
  assert.throws(()=>checkScanPage({...base,paginationUncertain:true}),/could not be verified/i);
  assert.throws(()=>checkScanPage({...base,currentPage:2}),/Expected Seller page 1/i);
  assert.throws(()=>checkScanPage({...base,scannedRows:32}),/total changed/i);
  assert.throws(()=>checkScanPage({...base,maxPages:1}),/more than 1 pages/i);
});
test('single page with no pagination is complete when page rows match total',()=>{
  assert.equal(checkScanPage({...base,scannedRows:10,newRows:10,expectedTotal:10,hasNext:false,currentPage:undefined}),'done');
});

test('known full count closes one-page scan even when optional pagination markup is ambiguous',()=>{
  for(const count of [1,10,23,25]) {
    assert.equal(checkScanPage({...base,page:1,currentPage:undefined,newRows:count,scannedRows:count,
      expectedTotal:count,hasNext:false,paginationUncertain:true}),'done');
  }
});
test('missing rows still fail safely when expected count is larger than the first page',()=>{
  assert.throws(()=>checkScanPage({...base,scannedRows:25,expectedTotal:31,hasNext:false,
    currentPage:undefined,paginationUncertain:true}),/could not be verified/i);
  assert.throws(()=>checkScanPage({...base,scannedRows:25,expectedTotal:31,hasNext:false,
    currentPage:undefined,paginationUncertain:false}),/only 25 were read/i);
});
