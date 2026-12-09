import {requireSellerShopTab,replacementSellerTab,sellerTabIsClosed} from './seller-mall-sync';
import { readState, writeState } from '../data/state';
import { prepareMainImage } from '../assets/images';
import { APP_VERSION, TEMU_ORIGIN } from '../shared/config';
import { AppError, toIssue } from '../shared/errors';
import { isProductsUrl, matchesOwnedWorkTab, productUrl } from '../shared/paths';
import type { ContentRequest, ContentResult, TabCleanup } from '../shared/types';
import type { AnchorOptions, EngineDependencies, WorkOwner } from './engine';

const OWNERSHIP_KEY='topSalesManagerOwnedTabs';
interface OwnedTab extends WorkOwner {tabId:number;createdAt:string;sessionId:string;}
let epoch:Promise<string>|undefined;
function sessionId():Promise<string> {
  return epoch ??= (async()=>{
    const stored=await chrome.storage.session.get('topSalesManagerBrowserSession');
    if(typeof stored.topSalesManagerBrowserSession==='string') return stored.topSalesManagerBrowserSession;
    const value=crypto.randomUUID();await chrome.storage.session.set({topSalesManagerBrowserSession:value});return value;
  })();
}
const delay=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
function timeout<T>(promise:Promise<T>,ms:number,code:string,message:string):Promise<T> {
  let timer:ReturnType<typeof setTimeout>;
  return Promise.race([promise,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new AppError(code,message)),ms);})]).finally(()=>clearTimeout(timer));
}
async function getTab(tabId:number):Promise<chrome.tabs.Tab> {
  try{return await chrome.tabs.get(tabId);}catch{throw new AppError('WORK_TAB_CLOSED','The required Chrome tab is no longer open.');}
}
function supportedUrl(value?:string):boolean {
  try {const url=new URL(value??'');return url.origin===TEMU_ORIGIN && ['/products.html','/product-info.html'].includes(url.pathname);}catch{return false;}
}
async function readyTab(tabId:number):Promise<chrome.tabs.Tab> {
  const deadline=Date.now()+45_000;
  while(Date.now()<deadline) {
    const tab=await getTab(tabId);
    if(tab.pendingUrl && supportedUrl(tab.pendingUrl) && !supportedUrl(tab.url)) {await delay(300);continue;}
    if(!tab.url || tab.url==='about:blank') {await delay(300);continue;}
    if(tab.status==='complete') {
      if(!supportedUrl(tab.url)) throw new AppError('TEMU_PAGE_REQUIRED','Sign in to Temu Seller Center, then return to Products or the product editor.');
      return tab;
    }
    await delay(300);
  }
  throw new AppError('PAGE_LOAD_TIMEOUT','The Temu page did not finish loading. Keep the tab open and try again.');
}
async function ensureContent(tabId:number):Promise<void> {
  await readyTab(tabId);
  const probe:ContentRequest={channel:'top-sales-manager/content',runId:'probe',commandId:'probe',action:{type:'PING'}};
  try {
    const response=await timeout(chrome.tabs.sendMessage(tabId,probe) as Promise<ContentResult>,5000,'CONTENT_NOT_READY','Content script is not ready.');
    if(response?.ok && response.data?.text===APP_VERSION) return;
  }catch{/* Only a read-only probe is retried. Mutation commands are never replayed here. */}
  try {await chrome.scripting.executeScript({target:{tabId},files:['content.js'],world:'ISOLATED'});}
  catch {throw new AppError('CONTENT_INJECTION_FAILED','Cannot connect to this Temu page. Reload the page, then retry.');}
  const response=await timeout(chrome.tabs.sendMessage(tabId,probe) as Promise<ContentResult>,5000,'CONTENT_NOT_READY','The page adapter did not start. Reload the page and retry.');
  if(!response?.ok) throw new AppError('CONTENT_NOT_READY','The page adapter did not start. Reload the page and retry.');
  if(response.data?.text!==APP_VERSION) throw new AppError('CONTENT_VERSION_MISMATCH','This page still has an older extension adapter. Refresh the Products page, then use Check result for any unresolved Submit.');
}
function assertEditorTab(tab:chrome.tabs.Tab,goodsId:string):void {
  const sameEditor=(value?:string):boolean=>{
    try {const url=new URL(value??'');return url.origin===TEMU_ORIGIN && url.pathname==='/product-info.html' && url.searchParams.get('goods_id')===goodsId;}
    catch {return false;}
  };
  if(!sameEditor(tab.url) || (tab.pendingUrl && !sameEditor(tab.pendingUrl)))
    throw new AppError('EDITOR_TAB_CHANGED',`The processing tab is not editing Goods ID ${goodsId}.`,'The extension will not modify this tab or open another product.');
}

/** Read the rendered editor form, NOT just ?tab=1. Temu sometimes restores
 * tab 5 during hydration even when Chrome originally opened a tab=1 URL. */
async function editorFormStep(tabId:number,goodsId:string):Promise<number|undefined> {
  assertEditorTab(await readyTab(tabId),goodsId);
  await ensureContent(tabId);
  const probe:ContentRequest={channel:'top-sales-manager/content',runId:'probe',commandId:'probe-form',action:{type:'PING'}};
  const result=await timeout(chrome.tabs.sendMessage(tabId,probe) as Promise<ContentResult>,5_000,
    'EDITOR_FORM_NOT_READY','Cannot read the current Temu editor step.');
  if(!result?.ok || result.data?.text!==APP_VERSION) throw new AppError('CONTENT_VERSION_MISMATCH','The Temu editor adapter is not up to date. Reload the editor tab.');
  return result.data?.currentTab;
}

async function formStepAfterHydration(tabId:number,goodsId:string,timeoutMs:number):Promise<number|undefined> {
  const deadline=Date.now()+timeoutMs;
  while(Date.now()<deadline) {
    try {const step=await editorFormStep(tabId,goodsId);if(step!==undefined) return step;}
    catch(error) {
      if(!(error instanceof AppError) || !['EDITOR_FORM_NOT_READY','CONTENT_NOT_READY','PAGE_LOAD_TIMEOUT','CONTENT_INJECTION_FAILED'].includes(error.code)) throw error;
    }
    await delay(350);
  }
  return undefined;
}

/** Double-check that the visible tab-1 form is stable before any title edit. */
async function waitForDescription(tabId:number,goodsId:string,timeoutMs:number):Promise<boolean> {
  const deadline=Date.now()+timeoutMs;
  let stableSince=0;
  while(Date.now()<deadline) {
    let step:number|undefined;
    try {step=await editorFormStep(tabId,goodsId);}
    catch(error) {
      if(!(error instanceof AppError) || !['EDITOR_FORM_NOT_READY','CONTENT_NOT_READY','PAGE_LOAD_TIMEOUT','CONTENT_INJECTION_FAILED'].includes(error.code)) throw error;
    }
    if(step===1) {
      stableSince ||= Date.now();
      if(Date.now()-stableSince>=700) return true;
    } else stableSince=0;
    await delay(300);
  }
  return false;
}

/** One-time initial editor normalization. Safe to repeat on a resumed
 * description step; NEVER runs after Submit or touches other Goods IDs. */
async function ensureDescriptionForm(tabId:number,goodsId:string):Promise<void> {
  const current=await formStepAfterHydration(tabId,goodsId,20_000);
  if(current===undefined) throw new AppError('EDITOR_FORM_NOT_READY','Temu has not rendered an identifiable product form.','The queue is paused; check the editor tab before retrying.');
  if(current===1 && await waitForDescription(tabId,goodsId,1_800)) return;

  // Prefer the visible five-step navigation to avoid discarding any UI state.
  // A full-page navigation can disconnect the message port; verify the final
  // form instead of assuming failure or replaying the business command.
  try {
    await ensureContent(tabId);
    const request:ContentRequest={channel:'top-sales-manager/content',runId:'navigation',commandId:`tab-one:${goodsId}`,action:{type:'NAVIGATE_DESCRIPTION',goodsId}};
    const result=await timeout(chrome.tabs.sendMessage(tabId,request) as Promise<ContentResult>,6_000,
      'EDITOR_NAVIGATION_INTERRUPTED','Temu changed the page while switching to Product description.');
    if(result?.ok && result.data?.clicked && await waitForDescription(tabId,goodsId,8_000)) return;
    if(result?.ok && result.data?.currentTab===1 && await waitForDescription(tabId,goodsId,1_800)) return;
    // No safe navigation control was identified: fall back to the known route.
  }catch(error) {
    if(error instanceof AppError && ['EDITOR_TAB_CHANGED','GOODS_ID_MISMATCH','CONTENT_VERSION_MISMATCH'].includes(error.code)) throw error;
    // Navigation may unload the adapter before its acknowledgement; we check
    // the real page after that uncertain but harmless navigation attempt.
    if(await waitForDescription(tabId,goodsId,5_000)) return;
  }

  // Temu's supported editor URLs include ?tab=1. Do not alter goods_id,
  // add_method, click_type, or any unrelated query parameter.
  for(let attempt=0;attempt<2;attempt++) {
    const tab=await readyTab(tabId);
    assertEditorTab(tab,goodsId);
    const target=new URL(tab.url!);target.searchParams.set('tab','1');
    if(target.href===tab.url) await chrome.tabs.reload(tabId);
    else await chrome.tabs.update(tabId,{url:target.href});
    await delay(500);
    if(await waitForDescription(tabId,goodsId,12_000)) return;
  }
  throw new AppError('DESCRIPTION_TAB_UNAVAILABLE','Temu keeps opening another editor step instead of Product description.',
    'No Product name or images were changed. The queue is paused; leave this editor tab open for inspection.');
}

async function send(tabId:number,request:ContentRequest):Promise<ContentResult> {
  try{await ensureContent(tabId);if(request.action.type==='DESCRIBE') await ensureDescriptionForm(tabId,request.action.goodsId);}catch(error){
    // No mutation request has been sent when the adapter connection itself fails.
    if(['SUBMIT','PRICE_SUBMIT','PRICE_CONFIRM'].includes(request.action.type)) return{ok:false,data:{clicked:false},error:toIssue(error)};
    throw error;
  }
  try {
    const result=await timeout(chrome.tabs.sendMessage(tabId,request) as Promise<ContentResult>,request.action.type==='CHECK_SUBMISSION'?30_000:180_000,'MESSAGE_TIMEOUT','The page operation did not return in time. Check its current state before retrying.');
    if(!result || typeof result.ok!=='boolean') throw new AppError('CONTENT_RESPONSE_INVALID','The page adapter returned an invalid response.');
    return result;
  }catch(error) {
    if(error instanceof AppError) throw error;
    throw new AppError('COMMAND_INTERRUPTED','The page changed or disconnected while processing the command. Its result must be checked before retrying.');
  }
}
async function owners():Promise<OwnedTab[]> {
  const result=await chrome.storage.local.get(OWNERSHIP_KEY);
  return Array.isArray(result[OWNERSHIP_KEY]) ? result[OWNERSHIP_KEY] as OwnedTab[] : [];
}
async function openWork(owner:WorkOwner):Promise<number> {
  const records=await owners(),currentSession=await sessionId();
  const previous=records.find(row=>row.runId===owner.runId && row.itemKey===owner.itemKey && row.goodsId===owner.goodsId && row.sessionId===currentSession);
  if(previous) {
    try {
      const tab=await chrome.tabs.get(previous.tabId),url=new URL(tab.pendingUrl??tab.url??'');
      if(url.origin===TEMU_ORIGIN && url.pathname==='/product-info.html' && url.searchParams.get('goods_id')===owner.goodsId) return previous.tabId;
    }catch{/* The recorded tab no longer exists; create a new owned tab. */}
  }
  const tab=await chrome.tabs.create({windowId:owner.windowId,url:productUrl(owner.goodsId),active:true});
  if(tab.id===undefined) throw new AppError('TAB_CREATE_FAILED','Chrome could not create the processing tab.');
  records.push({...owner,tabId:tab.id,createdAt:new Date().toISOString(),sessionId:currentSession});
  await chrome.storage.local.set({[OWNERSHIP_KEY]:records});
  // Return the ID immediately so it is durable before waiting for page hydration.
  return tab.id;
}
async function closeWork(tabId:number,owner:WorkOwner):Promise<TabCleanup> {
  const records=await owners();
  const record=records.find(row=>row.tabId===tabId && row.runId===owner.runId && row.itemKey===owner.itemKey && row.goodsId===owner.goodsId);
  let tab:chrome.tabs.Tab|undefined;
  try{tab=await chrome.tabs.get(tabId);}catch{/* Already closed after confirmed submission. */}
  let outcome:TabCleanup='already-closed';
  if(tab) {
    if(!record) throw new AppError('TAB_OWNERSHIP_UNKNOWN','The extension cannot verify ownership of this tab; it will not close it.');
    // Reloading the extension also clears storage.session. A verified Submit
    // must not get stuck on the old epoch, and an old ID must never close a
    // current (possibly unrelated) tab. Leave it open and report that outcome.
    if(record.sessionId!==await sessionId()) outcome='kept-open';
    else {
      if(!matchesOwnedWorkTab(tab.url,owner.goodsId) || (tab.pendingUrl && !matchesOwnedWorkTab(tab.pendingUrl,owner.goodsId))) throw new AppError('TAB_CHANGED','The processing tab now shows or is opening another page. Close it manually, then retry the closing step.');
      try {await chrome.tabs.remove(tabId);outcome='closed';}
      catch(error) {
        // A real close can race the cleanup click. Absence is only cleanup,
        // never used by the coordinator as submission evidence.
        try {await chrome.tabs.get(tabId);}catch{tab=undefined;}
        if(tab) throw error;
      }
    }
  }
  // Preserve the old-epoch record for an idempotent retry if the worker stops
  // before saving its cleanup checkpoint. It cannot authorize a current tab.
  if(outcome==='kept-open') return outcome;
  await chrome.storage.local.set({[OWNERSHIP_KEY]:records.filter(row=>!(row.tabId===tabId && row.runId===owner.runId))});
  return outcome;
}
async function ensureAnchor(windowId:number,options:AnchorOptions={}):Promise<number> {
  const existing=await chrome.tabs.query({windowId,url:`${TEMU_ORIGIN}/products.html*`});
  const eligible=existing.filter(tab=>tab.id!==options.excludeTabId && isProductsUrl(tab.url));
  const found=eligible.find(tab=>tab.id===options.preferredTabId)??eligible[0];
  if(found?.id!==undefined) {
    if(options.refresh) {
      // Recheck immediately before reload so a user navigating an anchor into
      // an edit form cannot lose unsaved data through this verification path.
      const current=await getTab(found.id);
      if(!isProductsUrl(current.url) || (current.pendingUrl && !isProductsUrl(current.pendingUrl))) throw new AppError('PAGE_NAVIGATED','The Products verification tab changed. Retrying on another Products tab.');
      await chrome.tabs.reload(found.id);
    }
    return found.id;
  }
  const tab=await chrome.tabs.create({windowId,url:`${TEMU_ORIGIN}/products.html`,active:false});
  if(tab.id===undefined) throw new AppError('ANCHOR_TAB_FAILED','Cannot open the Products page.');
  return tab.id;
}
/** Keep only a bounded, explicitly started operation alive; there is no idle keep-alive. */
async function lease<T>(job:()=>Promise<T>):Promise<T> {
  const heartbeat=setInterval(()=>{void chrome.runtime.getPlatformInfo().catch(()=>undefined);},20_000);
  try{return await job();}finally{clearInterval(heartbeat);}
}
export const chromeDependencies:EngineDependencies={
  verifySellerMall:async(mallId,windowId)=>{
    // Use the ORIGINAL saved target Products tab. An editor tab does not prove
    // which Mall is active; the Products page is the only identity anchor.
    const saved=await chrome.storage.local.get('topSalesManagerTargetSnapshot');
    const target=saved.topSalesManagerTargetSnapshot as {tabId?:number;windowId?:number;sellerMallId?:string}|undefined;
    if(!target?.tabId||target.windowId!==windowId||target.sellerMallId!==mallId)
      throw new AppError('SELLER_MALL_ANCHOR_LOST','Cannot verify the locked Seller Mall for this batch; stop before changing products.');
    if(await sellerTabIsClosed(target.tabId)){
      const replacement=await replacementSellerTab({sellerMallId:mallId,windowId,excludeTabId:target.tabId});
      if(!replacement)throw new AppError('SELLER_MALL_ANCHOR_LOST','Tab Seller đã đóng và không tìm thấy tab dự phòng cùng shop để xác minh Mall ID.');
      // Only change the read-only identity anchor; never alter the batch Mall,
      // targets, submission ledger, Goods IDs or Chrome-owned editor tabs.
      await chrome.storage.local.set({'topSalesManagerTargetSnapshot':{...target,tabId:replacement.tabId}});
      return;
    }
    await requireSellerShopTab({tabId:target.tabId,windowId,sellerMallId:mallId});
  },
  read:readState,write:writeState,prepareImage:prepareMainImage,ensureAnchor,openWork,send,closeWork,lease,delay,
  now:()=>Date.now(),uuid:()=>crypto.randomUUID(),
  readSubmissionTab:async(tabId,owner)=>{
    try {
      const tab=await chrome.tabs.get(tabId),records=await owners();
      return tab.windowId===owner.windowId && records.some(row=>
        row.tabId===tabId && row.windowId===owner.windowId && row.runId===owner.runId
        && row.itemKey===owner.itemKey && row.goodsId===owner.goodsId)
        && matchesOwnedWorkTab(tab.url,owner.goodsId)
        && (!tab.pendingUrl || matchesOwnedWorkTab(tab.pendingUrl,owner.goodsId));
    }catch{return false;}
  },
  workTabExists:async(tabId,goodsId,editorOnly=false)=>{
    try {
      const currentSession=await sessionId(),records=await owners();
      const tab=await chrome.tabs.get(tabId);
      return records.some(row=>row.tabId===tabId && row.goodsId===goodsId && row.sessionId===currentSession)
        && matchesOwnedWorkTab(tab.url,goodsId) && (!tab.pendingUrl || matchesOwnedWorkTab(tab.pendingUrl,goodsId))
        && (!editorOnly || (!isProductsUrl(tab.url) && !isProductsUrl(tab.pendingUrl)));
    }catch{return false;}
  }
};
