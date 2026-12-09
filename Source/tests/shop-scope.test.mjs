import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'public/collector.js'), 'utf8');

function isolate(name) {
  const start = source.indexOf(`  function ${name}(`);
  assert.ok(start > 0, `Missing collector function: ${name}`);
  const end = source.indexOf('\n  function ', start + 5);
  assert.ok(end > start, `Cannot isolate collector function: ${name}`);
  return source.slice(start, end);
}
const names = ['getShopRecommendationBoundary', 'isBeforeShopRecommendations',
  'getShopProductLists', 'getShopProductCards', 'findShopSeeMoreButton',
  'findPrimaryProductList', 'isRecommendationList', 'isInsideRecommendationSection', 'findSeeMoreButton',
  'isSeeMoreText', 'seeMoreCandidates'];
const block = source.slice(source.indexOf('  const RECOMMENDATION_HEADING'),
  source.indexOf('  function getShopRecommendationBoundary'));

function el(name, top, bottom, extra={}) {
  return {
    name, isConnected: true, textContent: extra.text ?? '',
    cards: extra.cards || [],
    children: [], parentElement: null,
    getBoundingClientRect() {return {top, bottom, left:0, right:200, width:200,height:bottom-top};},
    getAttribute(k) {return k==='aria-label' ? (extra.aria || null) : null;},
    hasAttribute:()=>false,
    querySelectorAll(q) {
      if (q.includes('goodContainer-')) return this.cards;
      return [];
    }
  };
}
function scenario({plainTitle=false, sameList=false, recommendationsOnly=false, noShopSeeMore=false}={}) {
  const heading=el('Top picks for you',550,590,{text:'Top picks for you'});
  const first = el('main1',120,270);
  const second = el('main2',290,405);
  const rec = el('recommended',640,800);
  const shopList = el('shop grid',100,sameList?850:410,
    {cards:sameList?[first,second,rec]:[first,second]});
  const suggestionList = el('suggestion grid',610,820,{cards:[rec]});
  const shopButton = el('shop See more',430,480,{text:'See more',aria:'See more'});
  const suggestionButton = el('recommendation See more',840,890,{text:'See more',aria:'See more'});
  const lists = recommendationsOnly ? [suggestionList] : sameList ? [shopList] : [shopList,suggestionList];
  const doc = {
    querySelectorAll(q) {
      if (q === '.js-goods-list') return lists;
      if (q === 'h1, h2, h3, h4, h5, h6, [role="heading"]') return plainTitle ? []:[heading];
      if (q === 'div, span, p, strong') return plainTitle ? [heading]:[];
      if (q.startsWith('[aria-label="See more"')) return noShopSeeMore ? [suggestionButton] : [shopButton,suggestionButton];
      return [];
    }
  };
  const context={
    document:doc, window:{scrollY:0,scrollX:0},
    isVisible:()=>true,
    getNearestPrecedingHeading:()=>null,findNearbySeeMoreButton:()=>false,
    findSortAnchors:()=>[], getRawProductCount:list=>list.cards.length,
    getProductCards:list=>list.cards,
    sortCardsByVisualPosition:cards=>cards,
    getComputedStyle:()=>({cursor:'pointer'}),
    uniqueElements:els=>[...new Set(els)],
    normalizeText:value=>String(value||'').replace(/\s+/g,' ').trim(),
  };
  vm.createContext(context);
  vm.runInContext(block+'\n'+names.map(isolate).join('\n')+
    `\nthis.scope={${names.join(',')}};`,context);
  return {scope:context.scope, shopList,suggestionList,shopButton,suggestionButton,heading,first,second,rec};
}

test('Recommendation cards and See more are excluded from shop scanning even with matching .js-goods-list',()=>{
  const {scope,shopList,shopButton,suggestionButton,rec,first,second}=scenario();
  assert.equal(scope.getShopRecommendationBoundary(),550);
  assert.deepEqual(Array.from(scope.getShopProductCards(shopList)),[first,second]);
  assert.equal(scope.findShopSeeMoreButton(shopList),shopButton);
  assert.notEqual(scope.findShopSeeMoreButton(shopList),suggestionButton);
  assert.equal(scope.findPrimaryProductList(),shopList);
  assert.ok(!scope.getShopProductCards(shopList).includes(rec));
});
test('A plain div heading still forms a hard recommendation boundary',()=>{
  const {scope,shopList,first,second}=scenario({plainTitle:true});
  assert.equal(scope.getShopRecommendationBoundary(),550);
  assert.deepEqual(Array.from(scope.getShopProductCards(shopList)),[first,second]);
});
test('Cards after Top picks are excluded even when seller and recommendations share ONE container',()=>{
  const {scope,shopList,shopButton,rec}=scenario({sameList:true});
  const result=scope.getShopProductCards(shopList);
  assert.equal(result.length,2);
  assert.ok(!result.includes(rec));
  assert.equal(scope.findSeeMoreButton(shopList),shopButton);
});
test('Recommendation See more is NEVER used when the shop has no own See more',()=>{
  const {scope,shopList}=scenario({noShopSeeMore:true});
  assert.equal(scope.findShopSeeMoreButton(shopList),null);
});
test('Recommendation-only grid cannot be selected as shop product list',()=>{
  const {scope}=scenario({recommendationsOnly:true});
  assert.equal(scope.findPrimaryProductList(),null);
});
test('Top picks is excluded from the only supported full-shop scan',()=>{
  assert.match(source,/getShopProductCards\(listElement\)/);
  assert.match(source,/sortMode: 'All items'/);
  assert.doesNotMatch(source,/const allItems = mode|\.filter\(item => allItems/);
  assert.match(source,/isBeforeShopRecommendations\(element, boundary\)/);
  assert.match(source,/getShopProductLists\(primary\)/);
});

test('A common ancestor containing a LATER Top picks heading must not mark the earlier shop list as recommendations',()=>{
  const {scope,shopList,suggestionList,heading}=scenario();
  const wrapper={parentElement:null,querySelectorAll:q=>q.startsWith(':scope >') ? [heading] : []};
  shopList.parentElement=wrapper;
  suggestionList.parentElement=wrapper;
  assert.equal(scope.isInsideRecommendationSection(shopList),false);
  assert.equal(scope.isInsideRecommendationSection(suggestionList),true);
});
