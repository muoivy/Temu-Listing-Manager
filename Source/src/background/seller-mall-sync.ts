import {AppError} from '../shared/errors';
import {requireSellerMallId} from '../listings/history';
import {isSellerProductsUrl,openSellerProductsTabs} from '../seller/products-tab';

/** Read from Temu's own page global in MAIN world. No DOM scraping or
 * persistence of credentials/cookies/other rawData is needed. This function
 * MUST be self-contained: Chrome serializes it into the site's JS world. */
export function readTemuMallIdentityInMainWorld():{mallId:string;mallName:string}|null {
  try {
    const raw=(window as unknown as {rawData?:{
      store?:{layoutData?:{mallData?:{mallInfo?:{mallId?:unknown;mallName?:unknown}}}}
    }}).rawData;
    const info=raw?.store?.layoutData?.mallData?.mallInfo;
    const id=typeof info?.mallId==='string' ? info.mallId.trim() :
      typeof info?.mallId==='number' && Number.isSafeInteger(info.mallId) ? String(info.mallId):'';
    const name=typeof info?.mallName==='string'?info.mallName.trim().replace(/\s+/g,' ').slice(0,100):'';
    if(!/^\d{1,40}$/.test(id)||!name)return null;
    return {mallId:id,mallName:name};
  }catch{return null;}
}

export interface SellerMallIdentity {
  tabId:number;windowId:number;
  sellerMallId:string;shopLabel:string;
  observedAt:string;
  /** ID and name originate from window.rawData in the selected Temu page. */
  identitySource:'temu-page';
}
export interface SellerMallTab {
  id:number;windowId:number;title:string;url:string;
  identity?:SellerMallIdentity;
  syncState:'ready'|'unavailable';syncError?:string;
}

const delay=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
async function ensureTab(tabId:number,windowId:number):Promise<void> {
  let tab:chrome.tabs.Tab;
  try {tab=await chrome.tabs.get(tabId);}catch{
    throw new AppError('SELLER_TAB_CLOSED','The Seller Products tab was closed. Reopen it and sync again.');
  }
  if(tab.windowId!==windowId||!isSellerProductsUrl(tab.url)||
    (tab.pendingUrl&&!isSellerProductsUrl(tab.pendingUrl)))
    throw new AppError('SELLER_TAB_CHANGED','The selected tab is no longer the same Seller Products page.');
}
async function sample(tabId:number,windowId:number):Promise<{mallId:string;mallName:string}> {
  await ensureTab(tabId,windowId);
  let result:chrome.scripting.InjectionResult<{mallId:string;mallName:string}|null>[];
  try {
    result=await chrome.scripting.executeScript({target:{tabId,allFrames:false},world:'MAIN',
      func:readTemuMallIdentityInMainWorld});
  }catch {throw new AppError('SELLER_MALL_READ_FAILED','Cannot read current Seller Mall from Temu page data. Refresh Products and try again.');}
  await ensureTab(tabId,windowId);
  const info=result?.[0]?.result;
  if(!info || !/^\d{1,40}$/.test(info.mallId) || !info.mallName)
    throw new AppError('SELLER_MALL_NOT_READY','Temu has not exposed a valid current Mall ID and name on Products yet. No shop was selected.');
  return {mallId:info.mallId,mallName:info.mallName};
}
/** Never trust tab ID as a Mall ID. Double-sample page state to avoid the
 * transition window while the user is switching Temu stores. Fail closed. */
export async function readCurrentSellerMall(tabId:number,windowId:number):Promise<SellerMallIdentity> {
  if(!Number.isSafeInteger(tabId)||tabId<=0||!Number.isSafeInteger(windowId)||windowId<0)
    throw new AppError('SELLER_TAB_REQUIRED','Choose an open Seller Products tab.');
  const first=await sample(tabId,windowId);
  await delay(400);
  const second=await sample(tabId,windowId);
  if(first.mallId!==second.mallId||first.mallName!==second.mallName)
    throw new AppError('SELLER_MALL_SWITCHING','Temu is switching stores. Wait for Products to finish loading; no Seller data was used.');
  return {tabId,windowId,sellerMallId:second.mallId,shopLabel:second.mallName,
    observedAt:new Date().toISOString(),identitySource:'temu-page'};
}
/** Re-read current page on EVERY sensitive operation. No cached/manual Tab→Mall
 * binding can be reused after Switch stores on the same products.html URL. */
export async function requireSellerShopTab(input:{tabId:number;windowId:number;sellerMallId?:string}):Promise<SellerMallIdentity> {
  const current=await readCurrentSellerMall(input.tabId,input.windowId);
  if(input.sellerMallId!==undefined&&current.sellerMallId!==requireSellerMallId(input.sellerMallId))
    throw new AppError('SELLER_SHOP_CHANGED',`Seller tab is now ${current.shopLabel} (Mall ${current.sellerMallId}), not Mall ${input.sellerMallId}. Existing queue and scan remain scoped to their original Mall.`);
  return current;
}
export async function sellerTabsWithLiveMall():Promise<{tabs:SellerMallTab[]}> {
  const tabs=await openSellerProductsTabs();
  return {tabs:await Promise.all(tabs.map(async tab=>{
    try{return {...tab,identity:await readCurrentSellerMall(tab.id,tab.windowId),syncState:'ready' as const};}
    catch(error){return {...tab,syncState:'unavailable' as const,
      syncError:error instanceof AppError?`${error.code}: ${error.message}`:'Seller Mall is temporarily unavailable.'};}
  }))};
}

/** Recover from a CLOSED Products tab only. Rebind using another open tab
 * whose live Temu Mall ID is independently verified as the SAME Mall. Never
 * recover a tab that merely switched stores or navigated elsewhere. */
export async function replacementSellerTab(input:{sellerMallId:string;excludeTabId?:number;windowId?:number}):Promise<SellerMallIdentity|undefined> {
  const mall=requireSellerMallId(input.sellerMallId);
  const available=(await openSellerProductsTabs()).filter(tab=>tab.id!==input.excludeTabId &&
    (input.windowId===undefined||tab.windowId===input.windowId));
  for(const tab of available){
    try {
      const identity=await readCurrentSellerMall(tab.id,tab.windowId);
      if(identity.sellerMallId===mall)return identity;
    }catch{/* An inaccessible/newly loading tab cannot be used as a fallback. */}
  }
  return undefined;
}
/** Query Chrome directly: do not use cached tab availability. */
export async function sellerTabIsClosed(tabId:number):Promise<boolean> {
  try {await chrome.tabs.get(tabId);return false;}catch{return true;}
}
