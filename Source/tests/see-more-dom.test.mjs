import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
// Opt-in only: some CI/container environments hang even on about:blank.
const chromium=process.env.TEMU_RUN_BROWSER_TESTS==='1' ? ['/usr/bin/chromium','/usr/bin/chromium-browser'].find(fs.existsSync) : undefined;
const collectorUrl='file://'+path.join(root,'public/collector.js');
const makePage=(scenario,mode)=>`<!doctype html><meta charset="utf-8"><title>Demo Temu Shop</title>
<style>.js-goods-list{display:grid;grid-template-columns:repeat(5,160px);gap:10px;padding:10px;border:1px solid #aaa}.product{height:140px;border:1px solid #aaa}button{height:45px;width:160px;display:block;margin:15px auto;}</style>
<h1>Demo Temu Shop</h1><div id="root"><div class="js-goods-list" id="original"></div><button id="see-more">See more</button></div>
<div id="result">WAITING</div><script>
const scenario=${JSON.stringify(scenario)},mode=${JSON.stringify(mode)};
const gid=i=>'610239604690'+String(i).padStart(3,'0');
function card(i){const d=document.createElement('div');d.className='product';d.setAttribute('role','group');d.setAttribute('data-tooltip','goodContainer-'+gid(i));
d.innerHTML='<a href="https://www.temu.com/goods.html?goods_id='+gid(i)+'" aria-label="Product '+i+'">Product '+i+'</a><div data-type="price"><span>$12.99</span></div>'+(i<6?'5 sold':'');return d;}
function add(list,indices){for(const i of indices)list.append(card(i));}
add(document.querySelector('#original'),[1,2,3,4,5]);
const btn=document.querySelector('#see-more');let clicked=0;
btn.addEventListener('click',()=>{clicked++;
  if(scenario==='stuck')return;
  setTimeout(()=>{const old=document.querySelector('#original');if(scenario==='replace'){
     const next=document.createElement('div');next.className='js-goods-list';next.id='replacement';add(next,[6,7]);old.replaceWith(next);
  }else if(scenario==='sibling'){
    const next=document.createElement('div');next.className='js-goods-list';next.id='continuation';add(next,[6,7]);btn.before(next);
  }else add(old,[6,7]);btn.remove();},scenario==='delayed'?800:100);
});
window.chrome={runtime:{id:'test-extension',onMessage:{addListener(){},removeListener(){}},sendMessage(msg){
 if(msg.type==='TEMU_SCAN_CONFIG')return Promise.resolve({ok:true,mode});
 if(msg.type==='TEMU_SCAN_RESULT') {const payload=msg.payload;document.querySelector('#result').textContent='RESULT:'+JSON.stringify({count:payload.products.length,ids:payload.products.map(x=>x.goodsId),complete:payload.scanComplete,warning:payload.scanWarning});return Promise.resolve({ok:true});}
 if(msg.type==='TEMU_SCAN_ERROR'){document.querySelector('#result').textContent='ERROR:'+msg.error;return Promise.resolve({ok:true});}
 return Promise.resolve({ok:true});
}}};
</script><script src="${collectorUrl}"></script>`;
function runFixture(scenario,mode='all_items'){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'temu-scanner-v024-'));
  try {
    const file=path.join(dir,'fixture.html');fs.writeFileSync(file,makePage(scenario,mode));
    const url='file://'+file+'?mall_id=741070853842947'+(mode==='top_sales'?'&filter_items=1:1':'');
    const output=execFileSync(chromium,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--no-first-run','--virtual-time-budget=7500','--dump-dom',url],{timeout:15000,encoding:'utf8',stdio:['ignore','pipe','ignore']});
    const match=output.match(/<div id="result">([^<]+)<\/div>/);
    assert.ok(match,`Missing result in ${scenario} DOM`);
    const msg=match[1].replace(/&quot;/g,'"').replace(/&amp;/g,'&');
    assert.ok(msg.startsWith('RESULT:'),`${scenario}: ${msg.slice(0,250)}`);
    return JSON.parse(msg.slice(7));
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
}
for(const scenario of ['append','replace','sibling','delayed']){
  test(`live DOM: See more ${scenario} adds all 7 products without a stale-list timeout`,{skip:!chromium},()=>{
    const result=runFixture(scenario);
    assert.equal(result.count,7);
    assert.equal(result.complete,true);
    assert.deepEqual(result.ids.slice(0,5),[1,2,3,4,5].map(i=>'610239604690'+String(i).padStart(3,'0')));
  });
}
test('live DOM: all-item scan keeps cards without Sold labels after expanding',{skip:!chromium},()=>{
  const result=runFixture('replace');
  assert.equal(result.complete,true);
  assert.equal(result.count,7);
});
