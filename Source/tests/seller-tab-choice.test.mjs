import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {chooseSellerTab}=loadTs(path.join(root,'seller/tab-choice.ts'));
const t=(id,state)=>({tab:{id},state});
test('selects verified Incomplete Seller tab, not first Products tab',()=>{
  assert.equal(chooseSellerTab([t(1,'inactive'),t(2,'active'),t(3,'inactive')]).id,2);
});
test('falls back to the only unknown Seller tab when other tabs are confirmed inactive',()=>{
  assert.equal(chooseSellerTab([t(1,'inactive'),t(2,'unknown')]).id,2);
});
test('single Seller tab can be normalized by clicking Incomplete',()=>{
  assert.equal(chooseSellerTab([t(11,'inactive')]).id,11);
});
test('never guesses among multiple unverified Seller tabs',()=>{
  assert.throws(()=>chooseSellerTab([t(1,'unknown'),t(2,'unknown')]),/Multiple Seller Products tabs/);
});
test('never guesses among multiple verified Incomplete tabs',()=>{
  assert.throws(()=>chooseSellerTab([t(1,'active'),t(2,'active')]),/More than one Seller Products tab/);
});
