import type {CapturedPageFields} from './model';
/** Self-contained for chrome.scripting.executeScript({world:'MAIN'}).
 * Only returns allowlisted, public-facing product data; never return rawData,
 * cookies, payment data, user information or network/session secrets.
 * Keep this function free from imported helpers and external closures.
 */
export function extractCurrentTemuProduct():CapturedPageFields {
  const page=(window as unknown as {rawData?:{store?:Record<string,unknown>}}).rawData;
  const store=page?.store??{};
  const goods=(store.goods??{}) as Record<string,unknown>;
  const moduleMap=(store.moduleMap??{}) as Record<string,unknown>;
  const mallModule=(moduleMap.mallModule??{}) as {data?:{mallData?:Record<string,unknown>}};
  const mallData=mallModule.data?.mallData??{};
  const goodsId=String(goods.goodsId??'');
  const urlGoodsId=window.location.pathname.match(/-g-(\d{1,40})\.html$/i)?.[1]??'';
  const sameGoods=goodsId===urlGoodsId;
  // Do not use stale SSR state after a Temu SPA navigation.
  const safeGoods=sameGoods?goods:{};
  const mallId=String(safeGoods.mallId??'');
  const moduleMallId=String(mallData.mallId??'');
  const gallery=Array.isArray(safeGoods.gallery)
    ?safeGoods.gallery.map((value:unknown,index:number)=>{
      const row=value&&typeof value==='object'?value as {url?:unknown;priority?:unknown}:{};
      return {url:typeof row.url==='string'?row.url:'',priority:typeof row.priority==='number'&&Number.isInteger(row.priority)?row.priority:index};
    }).filter(x=>x.url).sort((a,b)=>a.priority-b.priority).map(x=>x.url).slice(0,60)
    :[];
  const visiblePrice=document.querySelector('#goods_price ._14At0Pe5')?.textContent?.trim()??'';
  const visibleTitle=document.querySelector('h1 ._25g_jM0z')?.getAttribute('aria-label')
    ||document.querySelector('h1 ._25g_jM0z')?.textContent?.trim()||'';
  return {
    pageUrl:window.location.href,
    goodsId:urlGoodsId===goodsId?goodsId:'',
    // If two independent IDs disagree, send no ID and let the validator refuse.
    mallId:mallId&&moduleMallId&&mallId!==moduleMallId?'':mallId||moduleMallId,
    mallName:String(mallData.mallName??''),
    title:String(visibleTitle||safeGoods.goodsName||''),
    priceText:String(visiblePrice||safeGoods.minOnSalePriceStr||''),
    gallery
  };
}
