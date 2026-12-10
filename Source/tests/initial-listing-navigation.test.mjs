import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>readFile(path.join(root,file),'utf8');

test('Three Seller buttons; Queue controls move ABOVE the single Seller table, no separate per-item table',async()=>{
  const html=await read('public/dashboard.html');
  const ids=['ops-initial','ops-inactive-edit','ops-price'];
  const positions=ids.map(id=>html.indexOf(`id="${id}"`));
  assert(positions.every(position=>position>0));
  assert.deepEqual(positions,[...positions].sort((a,b)=>a-b));
  assert.match(html,/id="ops-initial"[^>]*aria-controls="initial-listing-workspace"/);
  assert.match(html,/id="ops-initial"[^>]*>\s*<span>Chỉnh sửa sản phẩm \(tab Incomplete\)<\/span><small>Quét &amp; hàng đợi<\/small>/);
  assert.equal((html.match(/id="initial-listing-workspace"/g)??[]).length,1);
  assert.match(html,/id="initial-listing-workspace"[^>]*hidden/);
  assert.doesNotMatch(html,/id="initial-listing-panel"|Đăng bán ban đầu · Hàng đợi Seller Incomplete/);
  assert.doesNotMatch(html,/id="scan-seller"|id="target-preview"|id="target-rows"|id="target-summary"/);
  const controls=html.indexOf('id="initial-listing-workspace"');
  const sellerTable=html.indexOf('id="seller-ops-rows"');
  const lastButton=html.indexOf('id="ops-price"');
  const closing=html.indexOf('  </section>\n  <section class="hint">');
  assert(lastButton<controls && controls<sellerTable && sellerTable<closing);
  for(const id of ['batch-mall-status','target-status','start','pause','resume','retry','check-result','reset',
    'progress-bar','progress-label','step-label','step-delay','item-delay','save-delays','export-log']){
    assert.equal((html.match(new RegExp(`id="${id}"`,'g'))??[]).length,1,`Must retain one ${id} in the inline Queue`);
    assert(html.indexOf(`id="${id}"`)>controls,`Queue ${id} must be within inline workspace`);
  }
  assert.match(html,/id="ops-stage-field"/);
});

test('Chỉnh sửa sản phẩm opens its entire workflow: idle scans with the original SCAN_SELLER, not Submit',async()=>{
  const js=await read('src/dashboard/index.ts');
  const begin=js.indexOf("async function runInitialSellerScan(view:'Incomplete'|'Inactive'='Incomplete'):Promise<void> {");
  const end=js.indexOf('async function runSellerOperations(',begin);
  assert(begin>0 && end>begin);
  const scan=js.slice(begin,end);
  assert.match(scan,/send\(\{type:'SCAN_SELLER'/);
  assert.match(scan,/result\.sellerScan\?\.complete/);
  assert.match(scan,/initialSellerPreview=\{/);
  assert.match(scan,/renderSellerOperations\(\)/);
  assert.match(scan,/selectSellerAction\(view==='Inactive'\?'ops-inactive-edit':'ops-initial'\)/);
  assert.match(js,/\$<HTMLButtonElement>\('ops-initial'\)\.addEventListener\('click',\(\)=>\{void action\(\(\)=>openInitialListing\('Incomplete'\)\);\}\)/);
  assert.match(js,/async function openInitialListing\(view:'Incomplete'\|'Inactive'='Incomplete'\)/);
  assert.match(js,/await runInitialSellerScan\(view\)/);
  assert.doesNotMatch(scan,/CREATE_AND_START|Submit\(|scrollIntoView\(/);
  assert.equal((js.match(/send\(\{type:'SCAN_SELLER'/g)??[]).length,1);
  assert.equal((js.match(/\$<HTMLButtonElement>\('start'\)\.addEventListener\('click'/g)??[]).length,1);
  assert.equal((js.match(/send\(\{type:'CREATE_AND_START'/g)??[]).length,1);
});

test('Ready/Paused/Running checkpoints are displayed without rescanning or overwriting during reopen or refresh',async()=>{
  const js=await read('src/dashboard/index.ts');
  const open=js.slice(js.indexOf("async function openInitialListing(view:'Incomplete'|'Inactive'='Incomplete'):Promise<void> {"),js.indexOf('/** The top button is the SINGLE Seller eligibility scanner.'));
  assert.match(open,/\['Running','Pausing','Ready','Paused'\]\.includes\(state\.status\)/);
  assert.match(open,/displaySavedInitialListing\(state,latest\.sellerScan,latest\.targets\?\?\[\]\)/);
  assert.match(js,/if\(!sellerWorkspaceChosenByUser && !sellerOpsSnapshot && !initialSellerPreview &&/);
  assert.match(js,/displaySavedInitialListing\(result\.state,result\.sellerScan,result\.targets\?\?\[\]\)/);
  assert.match(js,/checkpoint\?\.batchId&&checkpoint\.sellerMallId===sellerMallId/);
  assert.match(js,/sellerWorkspaceChosenByUser=false/);
  assert.match(js,/if\(result\.state\?\.batchId && \['Running','Pausing'\]\.includes\(result\.state\.status\)/);
  assert.match(js,/\$<HTMLButtonElement>\('start'\)\.disabled \|\|= deleteMode\|\|!correctBatch\|\|Boolean\(s\?\.batchId/);
});

test('Three mutually exclusive Seller actions preserve Price Update and the original inline Initial Listing queue',async()=>{
  const [css,js,html]=await Promise.all([read('src/dashboard/dashboard.css'),read('src/dashboard/index.ts'),read('public/dashboard.html')]);
  assert.match(css,/\.seller-operation-buttons\{[^}]*grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css,/@media\(max-width:1100px\)\{\.seller-operation-buttons\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css,/@media\(max-width:650px\)\{\.seller-operation-buttons\{grid-template-columns:1fr/);
  assert.match(css,/\.initial-listing-workspace\[hidden\]\{display:none!important\}/);
  assert.match(js,/const SELLER_ACTION_BUTTONS=\['ops-initial','ops-inactive-edit','ops-price'\]/);
  assert.match(js,/\$<HTMLElement>\('initial-listing-workspace'\)\.hidden=selected!=='ops-initial'&&selected!=='ops-inactive-edit'/);
  assert.match(js,/button\.setAttribute\('aria-pressed',String\(active\)\)/);
  assert.match(js,/selectSellerAction\('ops-price'\)/);
  assert.match(js,/initial\?initialTargetPreviewRows\(initial\.targets\):\[\]/);
  assert.match(js,/filterInitialTargetRows\(allRows,sellerOpsQuery\)/);
  assert.match(js,/ops-workflow-metrics/);
  assert.match(js,/clearSellerOperations\(next/);
  assert.match(html,/Chỉnh sửa giá \(tab Inactive\)<\/span><small>Quét &amp; cập nhật/);
  assert.doesNotMatch(html,/ops-category|ops-stock/);
  assert.match(html,/Đăng lên shop của tôi/);
  assert.doesNotMatch(html,/id="queue-rows"/);
});
