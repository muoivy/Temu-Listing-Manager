import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const engine=loadTs(path.join(root,'src/pricing/engine.ts'));
const {calculateTemuPrice,calculateBatchPrices,validatePricingSettings,DEFAULT_PRICING_SETTINGS}=engine;
const approx=(actual,expected,tol=0.001)=>assert.ok(Math.abs(actual-expected)<=tol,`${actual} expected ${expected}`);

test('Excel defaults reproduce B11 B12 B13 B14 B16-B25 E26 E30 for Cost $5.94',()=>{
  const r=calculateTemuPrice(5.94);
  assert.deepEqual([r.riskAmount,r.baseCost,r.minProfit,r.maxProfit],[1.78,17.47,1.78,2.97]);
  assert.deepEqual(Object.values(r.scenarios),[23.10,28.88,24.53,30.66]);
  assert.equal(r.organicMin,19.25);assert.equal(r.organicMax,20.44);
  assert.equal(r.suggestedMin,23.10);assert.equal(r.suggestedMax,30.66);
  assert.equal(r.basePrice,30.04);assert.equal(r.promotionPrice,21.03);
  assert.equal(r.gapBelowMin,2.07);assert.equal(r.guardrailRaised,false);
});

test('range of Costs retains original 1.3x rule until 3 USD gap guardrail triggers',()=>{
  const cases=[
    [10,30.90,40.17,28.12,2.78,false],
    [15,40.50,53.58,37.51,2.99,true],
    [20,50.10,67.29,47.10,3.00,true],
  ];
  for(const [cost,min,base,promo,gap,raised] of cases){
    const r=calculateTemuPrice(cost);
    assert.equal(r.suggestedMin,min);
    assert.equal(r.basePrice,base);
    assert.equal(r.promotionPrice,promo);
    assert.equal(r.gapBelowMin,gap);
    assert.equal(r.guardrailRaised,raised);
  }
});

test('every computed result obeys promotion gap even near fractional cent rounding',()=>{
  for(let cost=0.01;cost<=500;cost+=0.47){
    const r=calculateTemuPrice(cost);
    const baseCost=cost*1.3+9.75;
    const rawMin=(baseCost+cost*0.3)/(1-1/6);
    assert.ok(r.promotionPrice>=rawMin-3-1e-8,`gap >3 at cost ${cost}`);
    assert.equal(r.basePrice,Math.round(r.basePrice*100)/100);
  }
});

test('custom discount, multiplier and guardrail settings are respected',()=>{
  const c=validatePricingSettings({...DEFAULT_PRICING_SETTINGS,baseMultiplier:1.12,promotionPercent:35,maxPriceGap:1.25,shipping:6});
  const r=calculateTemuPrice(22,c);
  assert.equal(r.promotionPrice,Math.round((r.basePrice*.65+Number.EPSILON)*100)/100);
  assert.ok(r.gapBelowMin<=1.25+1e-8);
  assert.ok(r.suggestedMin>0);
  assert.equal(r.guardrailRaised,true);
});

test('invalid Cost or settings fail closed, including discount 100% and reversed ROAS',()=>{
  for(const cost of [0,-1,NaN,Infinity,-Infinity,1000001]) assert.throws(()=>calculateTemuPrice(cost));
  assert.throws(()=>validatePricingSettings({...DEFAULT_PRICING_SETTINGS,promotionPercent:100}));
  assert.throws(()=>validatePricingSettings({...DEFAULT_PRICING_SETTINGS,maxPriceGap:3.01}));
  assert.throws(()=>validatePricingSettings({...DEFAULT_PRICING_SETTINGS,roasMax:2}));
  assert.throws(()=>validatePricingSettings({...DEFAULT_PRICING_SETTINGS,profitMaxPercent:10}));
  assert.throws(()=>validatePricingSettings({...DEFAULT_PRICING_SETTINGS,riskPercent:'30'}));
  assert.throws(()=>validatePricingSettings(null));
});

test('pricing engine batch API is independent and does not modify source rows',()=>{
  const rows=[{sourceKey:'shopA:101',cost:5.94},{sourceKey:'shopA:202',cost:20}];
  const copy=JSON.parse(JSON.stringify(rows));
  const result=calculateBatchPrices(rows);
  assert.deepEqual(rows,copy);
  assert.deepEqual(result.map(r=>[r.sourceKey,r.basePrice]),[['shopA:101',30.04],['shopA:202',67.29]]);
  assert.throws(()=>calculateBatchPrices([rows[0],rows[0]]));
  assert.throws(()=>calculateBatchPrices([{sourceKey:'',cost:10}]));
});

test('Pricing tab is standalone, attached to Dashboard but not Seller queue',()=>{
  const dashboard=fs.readFileSync(path.join(root,'public/dashboard.html'),'utf8');
  const pricing=fs.readFileSync(path.join(root,'public/pricing.html'),'utf8');
  const dashboardTs=fs.readFileSync(path.join(root,'src/dashboard/index.ts'),'utf8');
  const build=fs.readFileSync(path.join(root,'scripts/build.mjs'),'utf8');
  assert.match(dashboard,/id="open-pricing"/);
  assert.match(dashboardTs,/chrome\.runtime\.getURL\('pricing\.html'\)/);
  assert.match(pricing,/id="cost"/);
  assert.match(pricing,/id="base-price"/);
  assert.match(pricing,/id="save-settings"/);
  assert.match(pricing,/src="pricing\.js"/);
  assert.match(build,/src\/pricing\/page\.ts/);
  assert.doesNotMatch(pricing,/src="(background|content|collector|teebiz)\.js"/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root,'public/manifest.json'),'utf8')).version,JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version);
});
