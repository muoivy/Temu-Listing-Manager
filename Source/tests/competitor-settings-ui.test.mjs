import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const module=loadTs(path.join(root,'src/pricing/competitor-settings-ui.ts'));
const pricing=loadTs(path.join(root,'src/pricing/competitor.ts'));
const ids=['competitor-model','competitor-add-on','competitor-target-difference','competitor-promotion',
 'competitor-example-price','competitor-base-preview','competitor-after-promotion-preview','competitor-after-promotion-label',
 'competitor-buyer-preview','competitor-formula-preview','competitor-settings-status','competitor-save','competitor-reset'];
function mountPage(saved,examplePrice='32.85',storageOverrides={}){
  const nodes=new Map(ids.map(id=>[id,{
    value:'',textContent:'',disabled:false,
    listeners:new Map(),classList:{items:new Set(),toggle(name,on){on?this.items.add(name):this.items.delete(name);}},
    addEventListener(type,fn){const listeners=this.listeners.get(type)||[];listeners.push(fn);this.listeners.set(type,listeners);},
    fire(type){for(const fn of this.listeners.get(type)||[])fn();}
  }]));
  const node=id=>nodes.get(id);
  node('competitor-example-price').value=examplePrice;
  global.document={getElementById:id=>node(id)};
  global.chrome={storage:{local:{get:async key=>({[key]:saved[key]}),set:async object=>Object.assign(saved,object),...storageOverrides}}};
  return node;
}
const nextTurn=()=>new Promise(resolve=>setTimeout(resolve,0));
const preview=node=>['competitor-base-preview','competitor-after-promotion-preview','competitor-buyer-preview'].map(id=>node(id).textContent);
const status=node=>node('competitor-settings-status').textContent;

test('new defaults show our own 15% promotion and all three price stages without writing storage',async()=>{
  const saved={};
  const node=mountPage(saved);
  await module.initCompetitorPricingSettings();
  assert.equal(node('competitor-model').value,'promotion-plus-add-on');
  assert.equal(node('competitor-add-on').value,'3');
  assert.equal(node('competitor-promotion').value,'15');
  assert.equal(node('competitor-promotion').disabled,false);
  assert.deepEqual(preview(node),['$35.12','$29.85','$32.85']);
  assert.match(node('competitor-after-promotion-label').textContent,/15%/);
  assert.match(node('competitor-formula-preview').textContent,/\(\$32\.85 − \$3\.00\) ÷ \(1 − 15%\)/);
  assert.match(status(node),/Đang dùng mặc định/);
  assert.deepEqual(saved,{});
});

test('dirty settings reflect actual changes while the sample price remains preview only',async()=>{
  const saved={};
  const node=mountPage(saved);
  await module.initCompetitorPricingSettings();
  node('competitor-example-price').value='40';
  node('competitor-example-price').fire('input');
  assert.deepEqual(preview(node),['$43.53','$37.00','$40.00']);
  assert.match(status(node),/Đang dùng mặc định/);
  assert.doesNotMatch(status(node),/Chưa lưu/);
  node('competitor-promotion').fire('change');
  assert.doesNotMatch(status(node),/Chưa lưu/,'An unchanged value is not a pending change');
  node('competitor-add-on').value='4';
  node('competitor-add-on').fire('input');
  assert.match(status(node),/Chưa lưu thay đổi/);
  node('competitor-add-on').value='3.00';
  node('competitor-add-on').fire('input');
  assert.doesNotMatch(status(node),/Chưa lưu/,'Restoring the numeric value removes the dirty state');
  assert.deepEqual(saved,{});
});

test('Save applies only the selected competitor settings and repeated preview never compounds prices',async()=>{
  const saved={topSalesManagerPricingSettingsV1:{shipping:17}};
  const node=mountPage(saved);
  await module.initCompetitorPricingSettings();
  node('competitor-add-on').value='4';
  node('competitor-add-on').fire('input');
  assert.deepEqual(preview(node),['$33.95','$28.86','$32.86']);
  node('competitor-add-on').fire('input');
  assert.deepEqual(preview(node),['$33.95','$28.86','$32.86']);
  assert.equal(saved[pricing.COMPETITOR_PRICING_SETTINGS_KEY],undefined);
  node('competitor-save').fire('click');
  await nextTurn();
  assert.equal(saved[pricing.COMPETITOR_PRICING_SETTINGS_KEY].estimatedAddOnUsd,4);
  assert.equal(saved[pricing.COMPETITOR_PRICING_SETTINGS_KEY].promotionPercent,15);
  assert.deepEqual(saved.topSalesManagerPricingSettingsV1,{shipping:17});
  assert.match(status(node),/Đã lưu và áp dụng/);
});

test('saved promotion settings load unchanged, save the selected rate and survive page reload',async()=>{
  const saved={
    [pricing.COMPETITOR_PRICING_SETTINGS_KEY]:{
      model:'promotion-plus-add-on',estimatedAddOnUsd:3,targetDifferenceUsd:0,promotionPercent:15
    },
    topSalesManagerPricingSettingsV1:{shipping:17}
  };
  const initial=JSON.stringify(saved);
  let node=mountPage(saved);
  await module.initCompetitorPricingSettings();
  assert.equal(JSON.stringify(saved),initial,'Loading must not rewrite saved settings');
  assert.equal(node('competitor-model').value,'promotion-plus-add-on');
  assert.equal(node('competitor-promotion').value,'15');
  assert.equal(node('competitor-promotion').disabled,false);
  assert.deepEqual(preview(node),['$35.12','$29.85','$32.85']);
  node('competitor-promotion').fire('input');
  assert.equal(node('competitor-base-preview').textContent,'$35.12');

  node('competitor-promotion').value='20';
  node('competitor-promotion').fire('input');
  assert.deepEqual(preview(node),['$37.32','$29.86','$32.86']);
  assert.equal(saved[pricing.COMPETITOR_PRICING_SETTINGS_KEY].promotionPercent,15,'Preview alone must not save');
  node('competitor-save').fire('click');
  await nextTurn();
  assert.equal(saved[pricing.COMPETITOR_PRICING_SETTINGS_KEY].promotionPercent,20);
  assert.deepEqual(saved.topSalesManagerPricingSettingsV1,{shipping:17});

  node=mountPage(saved);
  await module.initCompetitorPricingSettings();
  assert.equal(node('competitor-model').value,'promotion-plus-add-on');
  assert.equal(node('competitor-promotion').value,'20');
  assert.equal(node('competitor-base-preview').textContent,'$37.32');
  node('competitor-model').value='base-plus-add-on';
  node('competitor-model').fire('change');
  assert.equal(node('competitor-promotion').disabled,true);
  assert.deepEqual(preview(node),['$29.85','$29.85','$32.85']);
  assert.match(node('competitor-after-promotion-label').textContent,/Không chạy promotion/);
  assert.equal(saved[pricing.COMPETITOR_PRICING_SETTINGS_KEY].model,'promotion-plus-add-on');
});

test('legacy no-promotion settings stay unchanged and Reset is a draft until Save',async()=>{
  const legacy={model:'base-plus-add-on',estimatedAddOnUsd:3,targetDifferenceUsd:0,promotionPercent:30};
  const saved={[pricing.COMPETITOR_PRICING_SETTINGS_KEY]:legacy};
  let node=mountPage(saved);
  await module.initCompetitorPricingSettings();
  assert.equal(node('competitor-model').value,'base-plus-add-on');
  assert.equal(node('competitor-promotion').value,'30');
  assert.equal(node('competitor-promotion').disabled,true);
  assert.deepEqual(preview(node),['$29.85','$29.85','$32.85']);
  assert.equal(saved[pricing.COMPETITOR_PRICING_SETTINGS_KEY],legacy);
  assert.match(status(node),/Đang dùng thiết lập đã lưu/);
  node('competitor-reset').fire('click');
  assert.equal(node('competitor-model').value,'promotion-plus-add-on');
  assert.equal(node('competitor-promotion').value,'15');
  assert.deepEqual(preview(node),['$35.12','$29.85','$32.85']);
  assert.match(status(node),/Chưa lưu thay đổi/);
  assert.equal(saved[pricing.COMPETITOR_PRICING_SETTINGS_KEY],legacy);
  node('competitor-save').fire('click');
  await nextTurn();
  node=mountPage(saved);
  await module.initCompetitorPricingSettings();
  assert.equal(node('competitor-promotion').value,'15');
  assert.equal(node('competitor-model').value,'promotion-plus-add-on');
});

test('invalid sample clears every result, and saving valid settings does not hide the sample error',async()=>{
  const saved={};
  const node=mountPage(saved);
  await module.initCompetitorPricingSettings();
  node('competitor-example-price').value='';
  node('competitor-example-price').fire('input');
  assert.deepEqual(preview(node),['--','--','--']);
  assert.equal(node('competitor-formula-preview').textContent,'');
  assert.match(status(node),/Hãy nhập giá đối thủ/);
  node('competitor-save').fire('click');
  await nextTurn();
  assert.equal(saved[pricing.COMPETITOR_PRICING_SETTINGS_KEY].promotionPercent,15);
  assert.deepEqual(preview(node),['--','--','--']);
  assert.match(status(node),/Hãy nhập giá đối thủ/);
  assert.equal(node('competitor-settings-status').classList.items.has('error-message'),true);
  node('competitor-example-price').value='3';
  node('competitor-example-price').fire('input');
  assert.deepEqual(preview(node),['--','--','--']);
  assert.match(status(node),/Không thể tính mẫu/);
});

test('invalid settings cannot be saved or leave stale price outputs',async()=>{
  const saved={};
  const node=mountPage(saved);
  await module.initCompetitorPricingSettings();
  node('competitor-promotion').value='100';
  node('competitor-promotion').fire('input');
  assert.deepEqual(preview(node),['--','--','--']);
  assert.equal(node('competitor-formula-preview').textContent,'');
  assert.match(status(node),/dưới 100%/);
  node('competitor-save').fire('click');
  await nextTurn();
  assert.deepEqual(saved,{});
  assert.equal(node('competitor-settings-status').classList.items.has('error-message'),true);
});

test('edits made during a pending save remain dirty against the configuration actually saved',async()=>{
  const saved={};let finish;
  const node=mountPage(saved,'32.85',{set:object=>new Promise(resolve=>{
    finish=()=>{Object.assign(saved,object);resolve();};
  })});
  await module.initCompetitorPricingSettings();
  node('competitor-promotion').value='20';
  node('competitor-promotion').fire('input');
  node('competitor-save').fire('click');
  node('competitor-promotion').value='25';
  node('competitor-promotion').fire('input');
  finish();await nextTurn();
  assert.equal(saved[pricing.COMPETITOR_PRICING_SETTINGS_KEY].promotionPercent,20);
  assert.equal(node('competitor-promotion').value,'25');
  assert.match(status(node),/Chưa lưu thay đổi/);
  assert.doesNotMatch(status(node),/Đã lưu và áp dụng/);
});
