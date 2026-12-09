import {AppError} from '../shared/errors';
import {requireSellerMallId} from '../listings/history';
import {chromeDependencies} from './chrome-gateway';
import {isSellerProductsUrl,openSellerProductsTabs} from '../seller/products-tab';
import {viewForSellerOperation,decideSellerOperationPage} from '../seller/operations';
import {SellerOperationIdentityGuard} from '../seller/operations-identity';
import type {SellerOperation,SellerOperationProduct,SellerOperationSnapshot} from '../seller/operations';
import type {ContentRequest,ContentResult} from '../shared/types';

const MAX_PAGES=200;
export {openSellerProductsTabs};
async function verifySelectedTab(tabId:number,windowId:number):Promise<void> {
  let tab:chrome.tabs.Tab;
  try {tab=await chrome.tabs.get(tabId);}catch {throw new AppError('SELLER_TAB_CLOSED','Selected Seller Products tab was closed. Use Find Seller tabs.');}
  if(tab.windowId!==windowId || !isSellerProductsUrl(tab.url) || (tab.pendingUrl && !isSellerProductsUrl(tab.pendingUrl)))
    throw new AppError('SELLER_TAB_CHANGED','The selected Chrome tab is no longer the original Seller Products page. Nothing was saved.');
}
/** Independent from Initial Listing target/Queue: no DB changes and no Seller edits. */
export async function readSellerOperations(options:{tabId:number;windowId:number;sellerMallId:string;operation:SellerOperation},verifyShop?:()=>Promise<void>):Promise<SellerOperationSnapshot> {
  const mallId=requireSellerMallId(options.sellerMallId);
  const {tabId,windowId,operation}=options;
  if(!Number.isSafeInteger(tabId)||tabId<=0||!Number.isSafeInteger(windowId)||windowId<0)
    throw new AppError('SELLER_TAB_REQUIRED','Select an open Seller Products tab using the dropdown.');
  const view=viewForSellerOperation(operation);
  await verifySelectedTab(tabId,windowId);
  return chromeDependencies.lease(async()=>{
    const send=async(action:ContentRequest['action']):Promise<ContentResult>=>{
      await verifySelectedTab(tabId,windowId);
      if(verifyShop)await verifyShop();
      const request:ContentRequest={channel:'top-sales-manager/content',runId:'seller-operations-read',
        commandId:`operations:${crypto.randomUUID()}`,action};
      const result=await chromeDependencies.send(tabId,request);
      if(verifyShop)await verifyShop();
      if(!result.ok)throw result.error??new AppError('SELLER_READ_FAILED',`Could not read Seller ${view}.`);
      return result;
    };
    await send({type:'PREPARE_SELLER_OP',view});
    const products:SellerOperationProduct[]=[];
    const identities=new SellerOperationIdentityGuard();
    let totalRows:number|undefined,pagesScanned=0;
    for(let page=1;page<=MAX_PAGES;page++) {
      const result=await send({type:'READ_SELLER_OP_PAGE',view});
      const data=result.data;
      if(!data?.operationPage)throw new AppError('SELLER_READ_INVALID','Seller page did not return an Operations snapshot.');
      const item=data.operationPage;
      if(item.totalRows!==undefined){
        if(totalRows!==undefined&&totalRows!==item.totalRows)
          throw new AppError('SELLER_TOTAL_CHANGED','Seller total count changed during the scan. No data was accepted.');
        totalRows=item.totalRows;
      }
      const list=item.products;
      for(const product of list) {
        identities.add(product);
        products.push({...product,page,orderIndex:products.length});
      }
      pagesScanned=page;
      const decision=decideSellerOperationPage({page,count:list.length,scanned:products.length,totalRows,
        currentPage:item.currentPage,hasNext:item.hasNext,paginationUncertain:item.paginationUncertain,maxPages:MAX_PAGES});
      if(decision==='done')break;
      if(!item.pageSignature)throw new AppError('SELLER_PAGE_SIGNATURE_MISSING','No page signature for safe pagination.');
      const moved=await send({type:'NEXT_SELLER_OP_PAGE',view,expectedSignature:item.pageSignature});
      if(!moved.data?.clicked)throw new AppError('SELLER_NEXT_UNVERIFIED','Seller did not confirm moving to the next page.');
    }
    // The scan is already complete; restoring page 1 is convenience only.
    try {await send({type:'RESTORE_SELLER_OP_PAGE',view});}catch{/* leave data untouched */}
    if(verifyShop)await verifyShop();
    return {operation,view,sellerMallId:mallId,mallIdVerified:true,tabId,windowId,
      capturedAt:new Date().toISOString(),pagesScanned,totalRows,products,complete:true};
  });
}
