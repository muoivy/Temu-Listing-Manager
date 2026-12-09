import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {paginationView,sellerTotalRows}=loadTs(path.join(root,'seller/pagination.ts'));
function createDom(active=1,withPageSize=false){
  let document;
  function matches(el,one){
    one=one.trim();
    if(one==='button'||one==='a'||one==='li'||one==='svg'||one==='i')return el.tagName===one.toUpperCase();
    if(one==='[role="button"]')return el.getAttribute('role')==='button';
    if(one==='nav[aria-label*="page" i]')return el.tagName==='NAV'&&/page/i.test(el.getAttribute('aria-label')||'');
    const cls=one.match(/\[class\*="([^"]+)" i\]/i);
    if(cls)return el.className.toLowerCase().includes(cls[1].toLowerCase());
    const testid=one.match(/\[data-testid\*="([^"]+)" i\]/i);
    if(testid)return (el.getAttribute('data-testid')||'').includes(testid[1]);
    if(one==='[aria-label*="pagination" i]')return /pagination/i.test(el.getAttribute('aria-label')||'');
    return false;
  }
  function domNode(tag,className='',children=[],attributes={},text=''){
    const node={tagName:tag.toUpperCase(),className,children:[],parentElement:null,ownerDocument:null,isConnected:true,attributes,
      get textContent(){return text+this.children.map(c=>c.textContent).join('');},
      get classList(){return this.className.split(/\s+/).filter(Boolean);},
      hasAttribute(k){return Object.hasOwn(this.attributes,k);},getAttribute(k){return this.attributes[k]??null;},
      getClientRects(){return [{}];},
      querySelectorAll(selector){const parts=selector.split(',').map(x=>x.trim());const found=[];const walk=node=>{
        for(const child of node.children){if(parts.some(s=>matches(child,s)))found.push(child);walk(child);}
      };walk(this);return found;},
      querySelector(selector){return this.querySelectorAll(selector)[0]||null;},
      closest(selector){for(let n=this;n;n=n.parentElement){
        if(selector.includes('disabled')&&n.hasAttribute('disabled'))return n;
        if(selector.includes('aria-disabled')&&n.getAttribute('aria-disabled')==='true')return n;
        if(selector.includes('inert')&&n.hasAttribute('inert'))return n;
      }return null;},
      click(){},scrollIntoView(){}
    };
    for(const child of children){child.parentElement=node;node.children.push(child);}
    return node;
  }
  const body=domNode('body','',[
    domNode('div','footer',[domNode('span','',[],{},'31 product(s) in total'),
      domNode('ul','beast-core-pagination',[
        domNode('li','beast-core-pagination-prev',[domNode('button','',[],{},'‹')]),
        ...[1,2].map(n=>domNode('li','beast-core-pagination-item'+(n===active?' beast-core-pagination-item-active':''),[domNode('a','',[],{},String(n))])),
        domNode('li','beast-core-pagination-next'+(active===2?' disabled':''),[domNode('button','',[domNode('svg')],active===2?{disabled:''}:{},'')]),
        ...(withPageSize?[domNode('li','beast-core-pagination-options',[domNode('button','beast-core-select-selector',[],{},'25')])]:[])
      ])])
  ]);
  document={body,defaultView:{getComputedStyle:()=>({display:'block',visibility:'visible',opacity:'1',backgroundColor:'rgba(0, 0, 0, 0)',borderColor:'rgb(200,200,200)'})},querySelectorAll(selector){return body.querySelectorAll(selector);}};
  function owner(el){el.ownerDocument=document;for(const c of el.children)owner(c);}owner(body);
  return document;
}
test('recognizes Temu numbered pages and icon-only Next without URL changes',()=>{
  const p1=paginationView(createDom(1));
  assert.equal(p1.present,true);
  assert.equal(p1.currentPage,1);
  assert.equal(p1.hasNext,true);
  assert.equal(p1.totalRows,31);
  assert.equal(p1.uncertain,false);
  assert(p1.first);assert(p1.next);
  const p2=paginationView(createDom(2));
  assert.equal(p2.currentPage,2);
  assert.equal(p2.hasNext,false);
  assert.equal(p2.uncertain,false);
});
test('extracts Seller total product count from table footer',()=>{
  assert.equal(sellerTotalRows(createDom(1)),31);
});

test('ignores 25 each page dropdown inside a multi-page pager',()=>{
  const first=paginationView(createDom(1,true));
  assert.equal(first.present,true);
  assert.equal(first.currentPage,1);
  assert.equal(first.maxPageShown,2);
  assert.equal(first.hasNext,true);
  assert.equal(first.uncertain,false);
  const last=paginationView(createDom(2,true));
  assert.equal(last.currentPage,2);
  assert.equal(last.maxPageShown,2);
  assert.equal(last.hasNext,false);
  assert.equal(last.uncertain,false);
});

test('23 Seller items with only 25 each page dropdown is not pagination',()=>{
  const doc=createDom(1);
  const body=doc.body;
  // Replace the test footer with a real Temu one-page footer: total + page size,
  // but no page numbers and no previous/next arrows.
  const footer=body.children[0];
  const total=footer.children[0];
  total.children=[];
  Object.defineProperty(total,'textContent',{get:()=> '23 product(s) in total'});
  const options=footer.children[1];
  options.className='beast-core-pagination-options';
  options.children=[];
  const select={...options,tagName:'BUTTON',className:'beast-core-select-selector',children:[],parentElement:options,attributes:{},
    get textContent(){return '25';}};
  options.children.push(select);
  // Do not let the synthetic node's self-referential spread affect DOM traversal.
  assert.equal(sellerTotalRows(doc),23);
  const view=paginationView(doc);
  assert.equal(view.present,false);
  assert.equal(view.hasNext,false);
  assert.equal(view.totalRows,23);
  assert.equal(view.uncertain,false);
});

test('Inactive single page: 8 SKU(s) in total and 25 each page is a verified complete count',()=>{
  // Real Seller Inactive uses SKU(s), not product(s), in the footer and hides
  // numbered navigation when fewer than 25 SKU rows are present.
  const doc=createDom(1);
  const footer=doc.body.children[0];
  const total=footer.children[0];
  Object.defineProperty(total,'textContent',{get:()=> '8 SKU(s) in total'});
  const options=footer.children[1];
  options.className='beast-core-pagination-options';
  options.children=[];
  const select={...options,tagName:'BUTTON',className:'beast-core-select-selector',children:[],
    parentElement:options,ownerDocument:doc,isConnected:true,attributes:{},get textContent(){return '25';}};
  options.children.push(select);
  assert.equal(sellerTotalRows(doc),8);
  const view=paginationView(doc);
  assert.equal(view.present,false);
  assert.equal(view.currentPage,undefined);
  assert.equal(view.hasNext,false);
  assert.equal(view.uncertain,false);
  assert.equal(view.totalRows,8);
});

test('Seller footer parses product and SKU counts but does not confuse 25 each page with a total',()=>{
  for(const [value,expected] of [
    ['8 SKU(s) in total 25 each page',8],
    ['8 SKUs in total',8],
    ['1 SKU in total',1],
    ['0 SKU(s) in total',0],
    ['1,234 SKU(s) in total',1234],
    ['23 product(s) in total',23],
    ['23 products in total',23],
    ['Total: 23 products',23],
    ['Total: 8 SKUs',8],
  ]){
    const doc={body:{innerText:value},querySelectorAll:()=>[]};
    assert.equal(sellerTotalRows(doc),expected,value);
  }
  assert.equal(sellerTotalRows({body:{innerText:'25 each page'},querySelectorAll:()=>[]}),undefined);
});
