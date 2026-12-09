import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {validLibraryDeleteKeys,assertLibraryDeleteAvailable,MAX_LIBRARY_DELETE}=loadTs(path.join(root,'src/library/deletion.ts'));
const dashboard=fs.readFileSync(path.join(root,'src/dashboard/index.ts'),'utf8');
const background=fs.readFileSync(path.join(root,'src/background/index.ts'),'utf8');
const database=fs.readFileSync(path.join(root,'src/database/indexed-db.ts'),'utf8');
const html=fs.readFileSync(path.join(root,'public/dashboard.html'),'utf8');
const css=fs.readFileSync(path.join(root,'src/dashboard/dashboard.css'),'utf8');

test('delete selection accepts valid distinct source keys and rejects wrong IDs',()=>{
  assert.deepEqual(validLibraryDeleteKeys(['741070853918431:610239604690591','741070853918431:610177327688054']),
    ['741070853918431:610239604690591','741070853918431:610177327688054']);
  for(const bad of [null,[],['abc'],['123'],['123:456','123:456'],['123:456','bad:567'],Array.from({length:MAX_LIBRARY_DELETE+1},(_,i)=>`1:${i+1}`)])
    assert.throws(()=>validLibraryDeleteKeys(bad),/Choose/);
});

test('delete does not run while Seller queue or research scan is active',()=>{
  for(const status of ['Running','Pausing','Paused','Ready'])
    assert.throws(()=>assertLibraryDeleteAvailable(status,'idle'),/queue/);
  assert.throws(()=>assertLibraryDeleteAvailable('Idle','running'),/scan/);
  for(const status of ['Idle','Completed'])assert.doesNotThrow(()=>assertLibraryDeleteAvailable(status,'success'));
});

test('Product Library removal has a dedicated, visible action and mode, without reusing listing selection',()=>{
  assert.match(html,/id="delete-mode"/);
  assert.match(html,/id="delete-selected"/);
  assert.match(dashboard,/const deleteChosen=new Set<string>\(\);let deleteMode=false/);
  assert.match(dashboard,/const selected=deleteMode\?deleteChosen:chosen/);
  assert.match(dashboard,/const selection=deleteMode\?deleteChosen:chosen/);
  assert.match(dashboard,/chosen\.delete\(p\.key\)/);
  assert.match(dashboard,/if\(!deleteMode\)saveChosen\(\)/);
  assert.match(dashboard,/DELETE_LIBRARY_PRODUCTS/);
  assert.match(dashboard,/deleteMode=false;lastFingerprint=''/);
  assert.match(css,/\.button\.danger-filled/);
  assert.match(background,/case 'DELETE_LIBRARY_PRODUCTS':return removeLibraryProducts\(command.sourceKeys\)/);
});

test('delete only touches products store, preserves Seller receipts and queued state',()=>{
  const begin=database.indexOf('export async function deleteLibraryProducts(');
  const end=database.indexOf('export async function scanSessions(',begin);
  assert.ok(begin>0&&end>begin);
  const fn=database.slice(begin,end);
  assert.match(fn,/beginTransaction\(PRODUCTS,'readwrite'\)/);
  assert.match(fn,/store\.delete\(key\)/);
  assert.doesNotMatch(fn,/(?:LISTINGS|BATCHES|SESSIONS)/);
  const api=background.slice(background.indexOf('async function removeLibraryProducts('),background.indexOf('async function route('));
  assert.match(api,/await reconcileProductReceipts\(\)/);
  assert.match(api,/assertLibraryDeleteAvailable\(/);
  assert.doesNotMatch(api,/engine\.command\(/);
});

test('bulk-delete confirms irreversible local cleanup and preserves historical Submit receipts',()=>{
  assert.match(dashboard,/window\.confirm\(`Xóa \$\{entries\.length\} sản phẩm đã chọn/);
  assert.match(dashboard,/LỊCH SỬ SUBMIT ĐÃ XÁC NHẬN CỦA MỌI SHOP SẼ ĐƯỢC GIỮ NGUYÊN/);
  assert.match(dashboard,/await send\(\{type:'DELETE_LIBRARY_PRODUCTS',sourceKeys:entries\.map\(p=>p\.key\)\}\)/);
  assert.match(dashboard,/saveChosen\(\);deleteChosen\.clear\(\);deleteMode=false/);
});
