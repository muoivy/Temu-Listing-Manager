import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const collector=fs.readFileSync(path.join(root,'public/collector.js'),'utf8');
const start=collector.indexOf('  function containsDifferentGoodsId(');
const end=collector.indexOf('  function extractMallId(',start);
assert(start>=0&&end>start,'Scanner card price helpers are present');
const segment=collector.slice(start,end);
const cardStart=collector.indexOf('  function getProductCards(');
const cardEnd=collector.indexOf('  const RECOMMENDATION_HEADING =',cardStart);
assert(cardStart>=0&&cardEnd>cardStart,'Collector list-to-card selection exists');
const cardSegment=collector.slice(cardStart,cardEnd);

class N {
  constructor(tag,attrs={},text='') {
    this.tagName=tag.toUpperCase();this.attrs=attrs;this.rawText=text;
    this.children=[];this.parentElement=null;
  }
  append(...children){for(const child of children){child.parentElement=this;this.children.push(child);}return this;}
  get textContent(){return this.rawText+this.children.map(c=>c.textContent).join('');}
  get href(){return this.attrs.href;}
  getAttribute(name){return this.attrs[name]??null;}
  getClientRects(){return this.attrs.hidden?[]:[{width:100,height:20}];}
  contains(target){return this===target||this.children.some(c=>c.contains(target));}
  matches(selector){
    switch(selector){
      case '[data-tooltip^="goodContainer-"]':return (this.attrs['data-tooltip']||'').startsWith('goodContainer-');
      case 'a[href*="goods_id="]':return this.tagName==='A'&&(this.href||'').includes('goods_id=');
      case 'a[href*="-g-"]':return this.tagName==='A'&&(this.href||'').includes('-g-');
      case 'a[href]':return this.tagName==='A'&&Boolean(this.href);
      case 'img':return this.tagName==='IMG';
      case '[data-type="price"]':return this.attrs['data-type']==='price';
      case '[data-type="price"] > span':return this.tagName==='SPAN'&&this.parentElement?.attrs['data-type']==='price';
      case '[aria-hidden="true"]':return this.attrs['aria-hidden']==='true';
      case '[data-type="price"] [aria-hidden="true"]':return this.attrs['aria-hidden']==='true'&&!!this.closest('[data-type="price"]');
      case '[role="group"]':return this.attrs.role==='group';
      case '[data-tooltip-title]':return 'data-tooltip-title' in this.attrs;
      case 'span':case 'strong':case 'b':case 'div':return this.tagName===selector.toUpperCase();
      case 'del':case 's':case 'strike':return this.tagName===selector.toUpperCase();
      case '[data-type="market-price"]':case '[data-type="origin-price"]':return this.attrs['data-type']===selector.match(/"([^"]+)"/)?.[1];
      case 'img[src]':return this.tagName==='IMG'&&Boolean(this.attrs.src);
      default:
        if(selector.startsWith('[data-tooltip^="goodContainer-')&&selector.endsWith('"]'))return (this.attrs['data-tooltip']||'').startsWith('goodContainer-');
        throw new Error('Unsupported fixture selector '+selector);
    }
  }
  querySelectorAll(selector){
    const parts=selector.split(',').map(s=>s.trim());const result=[];
    const walk=parent=>{for(const child of parent.children){if(parts.some(p=>child.matches(p)))result.push(child);walk(child);}};
    walk(this);return result;
  }
  querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
  closest(selector){
    const parts=selector.split(',').map(s=>s.trim());
    let node=this;while(node){if(parts.some(part=>node.matches(part)))return node;node=node.parentElement;}
    return null;
  }
}
const node=(tag,attrs={},text='')=>new N(tag,attrs,text);
function setup(){
  const context={
    normalizeText:x=>String(x??'').replace(/\s+/g,' ').trim(),
    parseSold:()=>({value:0,text:''}),
    isVisible:()=>true,
    uniqueElements:items=>[...new Set(items)],
    sortCardsByVisualPosition:cards=>cards,
    parseCurrency:x=>Number(String(x||'').replace(/[$,]/g,''))||null,
    collectNodeText:n=>n.textContent,
    extractStockText:()=>'',
    pickBestImage:()=> 'https://img.kwcdn.com/image/mock.jpg',
    buildFallbackProductUrl:id=>`https://www.temu.com/goods.html?goods_id=${id}`,
    location:{origin:'https://www.temu.com'},URL,
    getComputedStyle:n=>({display:n.attrs.hidden?'none':'block',visibility:'visible',textDecorationLine:n.attrs.struck?'line-through':'none'})
  };
  vm.createContext(context);
  vm.runInContext(segment+cardSegment+ '\nthis.priceTools={getProductCards,findCardRootFromElement,findCardRootFromLink,parseProductCard,readVisiblePriceText,containsDifferentGoodsId};',context);
  return context.priceTools;
}
function tile(goods,amount,{market=null,decorated=false,marked=true}={}){
  const card=node('article',{'role':'group'});
  const seed=node('div',{'data-tooltip':`goodContainer-${goods}`,'data-tooltip-title':`Product ${goods}`});
  const link=node('a',{href:`https://www.temu.com/goods.html?goods_id=${goods}`, 'aria-label':`Product ${goods}`},'Product');
  link.append(node('img',{src:`https://img.kwcdn.com/${goods}.jpg`}));seed.append(link);
  const details=node('div');
  if(marked){
    const price=node('div',{'data-type':'price'});
    if(decorated){
      price.append(node('div',{'aria-hidden':'true'}).append(node('span',{},'$'),node('span',{},amount.replace('$','').split('.')[0]),node('span',{},'.'+amount.split('.')[1])));
    }else price.append(node('span',{},amount));
    details.append(price);
  }else details.append(node('span',{},amount));
  if(market)details.append(node('del').append(node('span',{},market)));
  card.append(seed,details);
  return {card,seed,details};
}

test('Temu tooltip lives in image wrapper but price is sibling: same-card root expands safely and returns price',()=>{
  const x=setup();const list=node('section');const a=tile('610316108843707','$17.82');const b=tile('610590986742143','$26.10');
  list.append(a.card,b.card);
  assert.notEqual(a.seed.querySelector('[data-type="price"]'),a.details.querySelector('[data-type="price"]'));
  const rootA=x.findCardRootFromElement(a.seed,list,'610316108843707');
  const rootB=x.findCardRootFromElement(b.seed,list,'610590986742143');
  const fullCards=x.getProductCards(list);
  assert.equal(fullCards.length,2);
  assert.strictEqual(fullCards[0],a.card);
  assert.strictEqual(fullCards[1],b.card);
  assert.strictEqual(rootA,a.card);
  assert.strictEqual(rootB,b.card);
  assert.equal(x.readVisiblePriceText(rootA),'$17.82');
  assert.equal(x.readVisiblePriceText(rootB),'$26.10');
  assert.equal(x.parseProductCard(rootA,0).priceText,'$17.82');
  assert.equal(x.parseProductCard(rootB,1).price,26.10);
});

test('Fallback to product link uses same single-Goods ancestor; does not include other card price',()=>{
  const x=setup();const list=node('section');const a=tile('610316108843707','$17.82');const b=tile('610590986742143','$26.10');
  list.append(a.card,b.card);
  const link=a.seed.querySelector('a[href]');
  assert.strictEqual(x.findCardRootFromLink(link,list),a.card);
  assert.equal(x.readVisiblePriceText(x.findCardRootFromLink(link,list)),'$17.82');
  const missing=tile('610239604715598','$0.00',{marked:false});missing.details.children=[];list.append(missing.card);
  const root=x.findCardRootFromElement(missing.seed,list,'610239604715598');
  assert.equal(x.readVisiblePriceText(root),'');
  assert.notStrictEqual(root,list); // The shared grid must never be used as a card root.
  assert.equal(x.containsDifferentGoodsId(list,'610239604715598'),true);
});

test('Exact price in data-type wins over struck market price and hidden decorated duplicate',()=>{
  const x=setup();const a=tile('610316108843707','$17.82',{market:'$99.00'});
  const decorated=a.details.querySelector('[data-type="price"]');
  decorated.append(node('div',{'aria-hidden':'true'}).append(node('span',{},'$'),node('span',{},'17'),node('span',{},'.82')));
  assert.equal(x.readVisiblePriceText(a.card),'$17.82');
  const b=tile('610316108843708','$29.93',{decorated:true,market:'$39.99'});
  assert.equal(x.readVisiblePriceText(b.card),'$29.93');
});

test('Unmarked price fallback accepts only one visible amount, excludes strikethrough or ambiguity',()=>{
  const x=setup();
  const a=tile('610316108843707','$17.82',{marked:false,market:'$44.99'});
  assert.equal(x.readVisiblePriceText(a.card),'$17.82');
  const b=tile('610316108843708','$17.82',{marked:false});
  b.details.append(node('span',{},'$19.00'));
  assert.equal(x.readVisiblePriceText(b.card),'');
  const hidden=tile('610316108843709','$17.82',{marked:false});
  hidden.details.children[0].attrs.hidden=true;
  assert.equal(x.readVisiblePriceText(hidden.card),'');
});

test('Scanner keeps earlier price while a later See More render omits it and rechecks price hydration before saving',()=>{
  assert.match(collector,/priceText: product\.priceText \|\| existing\?\.priceText \|\| ''/);
  assert.match(collector,/for \(let attempt = 0; attempt < 3; attempt \+= 1\)/);
  assert.match(collector,/getShopProductCards\(list\)/);
  assert.match(collector,/existing\.price = parseCurrency\(priceText\)/);
});
