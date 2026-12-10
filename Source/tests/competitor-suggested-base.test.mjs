import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const pricing=loadTs(path.join(root,'src/pricing/competitor.ts'));
const defaults=pricing.DEFAULT_COMPETITOR_PRICING;
const noPromotion=Object.freeze({...defaults,model:'base-plus-add-on'});
const cents=n=>Math.round((n+Number.EPSILON)*100)/100;

test('new defaults calculate our Base before our 15% promotion with an estimated $3 fee',()=>{
  assert.deepEqual({...defaults},{model:'promotion-plus-add-on',estimatedAddOnUsd:3,targetDifferenceUsd:0,promotionPercent:15});
  assert.equal(pricing.suggestedBaseFromCompetitor(32.85),35.12);
  assert.equal(pricing.estimatedBaseAfterPromotion(35.12),29.85);
  assert.equal(pricing.estimatedBuyerPriceFromBase(35.12),32.85);
});
test('explicit no-promotion method still subtracts the estimated fee without a multiplier',()=>{
  for(const [competitor,base] of [[32.85,29.85],[17.35,14.35],[19.33,16.33],[23.75,20.75],[30,27],[22.16,19.16],[27.96,24.96]]){
    assert.equal(pricing.suggestedBaseFromCompetitor(competitor,noPromotion),base);
    assert.equal(pricing.estimatedBaseAfterPromotion(base,noPromotion),base);
    assert.equal(pricing.estimatedBuyerPriceFromBase(base,noPromotion),competitor);
  }
});
test('our 15% promotion computes Base once and remains stable on refresh',()=>{
  const settings=Object.freeze({...defaults});
  const product=Object.freeze({price:32.85});
  for(let refresh=0;refresh<3;refresh++){
    assert.deepEqual(pricing.basePriceForLibraryProduct(product.price,null,settings),{value:35.12,origin:'estimated'});
    assert.equal(product.price,32.85);
    assert.equal(pricing.estimatedBuyerPriceFromBase(35.12,settings),32.85);
    assert.equal(pricing.estimatedBaseAfterPromotion(35.12,settings),29.85);
  }
});
test('existing V2 saved assumptions retain either model and custom values unchanged',()=>{
  for(const [config,expected] of [
    [{model:'base-plus-add-on',estimatedAddOnUsd:3,targetDifferenceUsd:0,promotionPercent:30},29.85],
    [{model:'promotion-plus-add-on',estimatedAddOnUsd:3,targetDifferenceUsd:0,promotionPercent:15},35.12],
    [{model:'promotion-plus-add-on',estimatedAddOnUsd:4,targetDifferenceUsd:1,promotionPercent:20},34.82]
  ]){
    const original=JSON.stringify(config),stored=JSON.parse(original);
    assert.deepEqual(pricing.validateCompetitorPricingSettings(stored),stored);
    assert.equal(pricing.suggestedBaseFromCompetitor(32.85,stored),expected);
    assert.equal(JSON.stringify(stored),original);
  }
});
test('range of additive fees $2-$4, independent of automatic promotion',()=>{
  for(const [fee,base] of [[2,23],[3,22],[4,21]]){
    const s={...noPromotion,estimatedAddOnUsd:fee};
    assert.equal(pricing.suggestedBaseFromCompetitor(25,s),base);
    assert.equal(pricing.estimatedBuyerPriceFromBase(base,s),cents(base+fee));
    assert.deepEqual(s,{...noPromotion,estimatedAddOnUsd:fee});
  }
});
test('target buyer difference can undercut or price above competitor',()=>{
  const lower={...defaults,targetDifferenceUsd:1};
  const higher={...defaults,targetDifferenceUsd:-2};
  assert.equal(pricing.suggestedBaseFromCompetitor(25,lower),24.71);
  assert.equal(pricing.estimatedBuyerPriceFromBase(24.71,lower),24);
  assert.equal(pricing.suggestedBaseFromCompetitor(25,higher),28.24);
  assert.equal(pricing.estimatedBuyerPriceFromBase(28.24,higher),27);
  assert.equal(pricing.suggestedBaseFromCompetitor(25,{...noPromotion,targetDifferenceUsd:1}),21);
  assert.equal(pricing.suggestedBaseFromCompetitor(25,{...noPromotion,targetDifferenceUsd:-2}),24);
});
test('the configured promotion belongs to our shop and drives both forward and inverse estimates',()=>{
  for(const [promotionPercent,base,afterPromotion,buyer] of [
    [0,22,22,25],
    [15,25.89,22.01,25.01],
    [20,27.5,22,25],
    [30,31.43,22,25]
  ]){
    const settings={...defaults,promotionPercent};
    assert.equal(pricing.suggestedBaseFromCompetitor(25,settings),base);
    assert.equal(pricing.estimatedBaseAfterPromotion(base,settings),afterPromotion);
    assert.equal(pricing.estimatedBuyerPriceFromBase(base,settings),buyer);
  }
  const changed={...defaults,promotionPercent:20,targetDifferenceUsd:1};
  assert.equal(pricing.suggestedBaseFromCompetitor(25,changed),26.25);
  assert.equal(pricing.estimatedBuyerPriceFromBase(26.25,changed),24);
  assert.equal(pricing.suggestedBaseFromCompetitor(23.75,{...defaults,promotionPercent:30,estimatedAddOnUsd:4}),28.22);
});
test('no-promotion mode ignores the retained promotion percentage',()=>{
  const settings={...noPromotion,promotionPercent:99};
  assert.equal(pricing.suggestedBaseFromCompetitor(32.85,settings),29.85);
  assert.equal(pricing.estimatedBaseAfterPromotion(29.85,settings),29.85);
  assert.equal(pricing.estimatedBuyerPriceFromBase(29.85,settings),32.85);
});
test('the buyer estimate adds fractional fees before rounding the raw promoted Base',()=>{
  const settings={...defaults,estimatedAddOnUsd:0.004};
  assert.equal(pricing.estimatedBaseAfterPromotion(35.12,settings),29.85);
  assert.equal(pricing.estimatedBuyerPriceFromBase(35.12,settings),29.86);
});
test('roundup protects against cent undercut due only to floating point math',()=>{
  for(const settings of [defaults,noPromotion,{...defaults,promotionPercent:30}]){
    for(const p of [3.01,3.2,5,12.39,15.31,19.33,23.82,25.13,28.48,100,103.53,199.99,1234.5]){
      const base=pricing.suggestedBaseFromCompetitor(p,settings);
      assert.ok(Number.isFinite(base));
      assert.equal(base,cents(base));
      assert.ok(pricing.estimatedBuyerPriceFromBase(base,settings)>=p-0.001);
    }
  }
});
test('missing or too-low competitor Price remains blank, not a fabricated negative or zero Base',()=>{
  for(const v of [null,undefined,0,-1,Infinity,NaN,0.01,1,2.99,3]){
    assert.equal(pricing.suggestedBaseFromCompetitor(v),null);
  }
  assert.equal(pricing.suggestedBaseFromCompetitor(1,{...defaults,estimatedAddOnUsd:0}),1.18);
  assert.equal(pricing.suggestedBaseFromCompetitor(1,{...noPromotion,estimatedAddOnUsd:0}),1);
});
test('missing or invalid Seller Base leaves both forward estimates blank',()=>{
  for(const v of [null,undefined,0,-1,Infinity,NaN,'35.12']){
    assert.equal(pricing.estimatedBaseAfterPromotion(v),null);
    assert.equal(pricing.estimatedBuyerPriceFromBase(v),null);
  }
});
test('auto Base respects the existing maximum manual/input price',()=>{
  assert.equal(pricing.suggestedBaseFromCompetitor(850003),1000000);
  assert.equal(pricing.suggestedBaseFromCompetitor(850003.01),null);
  assert.equal(pricing.suggestedBaseFromCompetitor(1000003,noPromotion),1000000);
  assert.equal(pricing.suggestedBaseFromCompetitor(1000003.01,noPromotion),null);
});
test('manual override beats Auto and stays after the fee configuration changes',()=>{
  assert.deepEqual(pricing.basePriceForLibraryProduct(19.33,25.5),{value:25.5,origin:'manual'});
  assert.deepEqual(pricing.basePriceForLibraryProduct(19.33,null),{value:19.22,origin:'estimated'});
  assert.deepEqual(pricing.basePriceForLibraryProduct(19.33,null,{...defaults,estimatedAddOnUsd:4}),{value:18.04,origin:'estimated'});
  assert.deepEqual(pricing.basePriceForLibraryProduct(19.33,25.5,{...defaults,estimatedAddOnUsd:4}),{value:25.5,origin:'manual'});
  assert.deepEqual(pricing.basePriceForLibraryProduct(null),{value:null,origin:'missing'});
  assert.deepEqual(pricing.basePriceForLibraryProduct(null,40.99),{value:40.99,origin:'manual'});
  const promotion={...defaults,model:'promotion-plus-add-on',promotionPercent:15};
  assert.deepEqual(pricing.basePriceForLibraryProduct(32.85,29.85,promotion),{value:29.85,origin:'manual'});
  assert.deepEqual(pricing.basePriceForLibraryProduct(32.85,null,promotion),{value:35.12,origin:'estimated'});
});
test('settings validation rejects malformed data, unsafe models and 100% discount',()=>{
  for(const v of [0,-1,1.001,Infinity,NaN,1000001])assert.throws(()=>pricing.validateBaseOverride(v),/INVALID_BASE_OVERRIDE/);
  assert.equal(pricing.validateBaseOverride(27.25),27.25);
  for(const s of [null,{}, {...defaults,model:'unsupported'}, {...defaults,estimatedAddOnUsd:-1}, {...defaults,targetDifferenceUsd:Infinity}, {...defaults,promotionPercent:100}, {...defaults,estimatedAddOnUsd:'3'}]){
    assert.throws(()=>pricing.validateCompetitorPricingSettings(s),/INVALID_COMPETITOR/);
  }
  assert.match(pricing.COMPETITOR_PRICING_SETTINGS_KEY,/V2$/);
  assert.throws(()=>pricing.suggestedBaseFromCompetitor(25,{...defaults,promotionPercent:100}),/INVALID_COMPETITOR/);
  assert.throws(()=>pricing.estimatedBaseAfterPromotion(25,{...defaults,promotionPercent:100}),/INVALID_COMPETITOR/);
  assert.throws(()=>pricing.estimatedBuyerPriceFromBase(25,{...defaults,promotionPercent:100}),/INVALID_COMPETITOR/);
});
test('rescan preserves manual pricing in IndexedDB',()=>{
  const indexed=fs.readFileSync(path.join(root,'src/database/indexed-db.ts'),'utf8');
  assert.match(indexed,/store\.put\(mergeProduct\(old,p\)\)/);
  const mergeSource=fs.readFileSync(path.join(root,'src/database/product-merge.ts'),'utf8');
  assert.match(mergeSource,/pricing:existing\.pricing/);
  assert.doesNotMatch(indexed,/updateTeebizSource/);
  assert.match(indexed,/store\.put\(\{\.\.\.product,pricing\}\)/);
  assert.match(indexed,/async function|export async function saveSuggestedBaseOverride/);
});
test('UI edits one Suggested Base after competitor Price without changing Seller',()=>{
  const html=fs.readFileSync(path.join(root,'public/dashboard.html'),'utf8');
  const ts=fs.readFileSync(path.join(root,'src/dashboard/index.ts'),'utf8');
  assert.match(html,/<th>Giá đối thủ<\/th><th>Giá Base đề xuất<\/th><th title=/);
  assert.match(html,/id="product-rows"><tr><td colspan="7"/);
  assert.match(html,/id="competitor-formula-note"/);
  assert.doesNotMatch(html,/0\.70\s*\u00d7\s*1\.271/);
  assert.match(ts,/const computed=basePriceForLibraryProduct\(p\.price,p\.pricing\?\.manualBasePrice,competitorSettings\)/);
  assert.match(ts,/type:'SET_SUGGESTED_BASE',sourceKey:p\.key,basePrice:next/);
  assert.match(ts,/type:'SET_SUGGESTED_BASE',sourceKey:p\.key,basePrice:null/);
  assert.match(ts,/p\.pricing\?\.manualBasePrice\?\?''/);
  assert.match(ts,/tr\.append\(t1,t2,t3,tPrice,tSuggested,t4,t5\)/);
  assert.match(ts,/chrome\.storage\.onChanged\.addListener/);
});
test('Competitor Pricing settings saved separately from unchanged Cost-based Pricing',()=>{
  const html=fs.readFileSync(path.join(root,'public/pricing.html'),'utf8');
  const ui=fs.readFileSync(path.join(root,'src/pricing/competitor-settings-ui.ts'),'utf8');
  const page=fs.readFileSync(path.join(root,'src/pricing/page.ts'),'utf8');
  const engine=fs.readFileSync(path.join(root,'src/pricing/engine.ts'),'utf8');
  assert.match(html,/id="competitor-model"/);
  assert.match(html,/id="competitor-add-on"/);
  assert.match(html,/id="competitor-target-difference"/);
  assert.match(html,/id="competitor-promotion"/);
  assert.match(html,/id="competitor-save"/);
  assert.match(html,/id="competitor-base-preview"/);
  assert.match(ui,/COMPETITOR_PRICING_SETTINGS_KEY/);
  assert.match(page,/initCompetitorPricingSettings/);
  assert.match(engine,/baseMultiplier: 1\.3/);
  assert.match(engine,/PRICING_SETTINGS_KEY = 'topSalesManagerPricingSettingsV1'/);
});
test('Seller engine, upload and Submit remain independent of Suggested Base Pricing',()=>{
  const content=fs.readFileSync(path.join(root,'src/content/adapter.ts'),'utf8');
  const engine=fs.readFileSync(path.join(root,'src/background/engine.ts'),'utf8');
  assert.doesNotMatch(content,/SET_SUGGESTED_BASE|suggestedBaseFromCompetitor|manualBasePrice/);
  assert.doesNotMatch(engine,/SET_SUGGESTED_BASE|suggestedBaseFromCompetitor|manualBasePrice/);
});
test('auto-refresh does not destroy focused Suggested Base editor',()=>{
  const ts=fs.readFileSync(path.join(root,'src/dashboard/index.ts'),'utf8');
  assert.match(ts,/editingSuggestedBase=document\.activeElement instanceof HTMLInputElement/);
  assert.match(ts,/fingerprint!==lastFingerprint&&!editingSuggestedBase/);
});
