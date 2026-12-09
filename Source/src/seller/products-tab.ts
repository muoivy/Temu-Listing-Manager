import {TEMU_ORIGIN} from '../shared/config';

/** A Chrome tab is only a reading surface, never a shop identity. */
export function isSellerProductsUrl(value:string|undefined):boolean {
  try {const url=new URL(value??'');return url.origin===TEMU_ORIGIN && url.pathname==='/products.html';}
  catch{return false;}
}
export async function openSellerProductsTabs():Promise<{id:number;windowId:number;title:string;url:string}[]> {
  const tabs=await chrome.tabs.query({});
  return tabs.filter(tab=>tab.id!==undefined && tab.windowId!==undefined && isSellerProductsUrl(tab.url) &&
    (!tab.pendingUrl||isSellerProductsUrl(tab.pendingUrl)))
    .map(tab=>({id:tab.id!,windowId:tab.windowId,title:tab.title??'Seller Products',url:tab.url!}));
}
