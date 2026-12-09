import {AppError} from '../shared/errors';

/** New read-only Seller Operations. The original Initial Listing target scan
 * and its stored snapshot are deliberately kept independent. */
export type SellerOperation='category'|'price'|'stock';
export type SellerProductsView='Incomplete'|'Inactive';
export interface CategoryReadiness {
  /** ready is a conservative precondition for opening the Category popup,
   * not proof that Temu already approved or that a category was changed. */
  status:'ready'|'waiting'|'verify'|'not-listed';
  reason:string;
  sourceGoodsId?:string;
  submittedAt?:string;
}
export interface SellerOperationProduct {
  goodsId:string;
  skuIds:string[];
  productTitle:string;
  category:string;
  status:string;
  substatus:string;
  basePrice:string;
  priceApproved:boolean;
  initialPriceEvidence?:'green-check'|'edit-action';
  quantity:string;
  page:number;
  orderIndex:number;
  categoryReadiness?:CategoryReadiness;
}
export interface SellerOperationPage {
  products:SellerOperationProduct[];
  pageSignature:string;
  hasNext:boolean;
  paginationUncertain:boolean;
  currentPage?:number;
  totalRows?:number;
}
export interface SellerOperationSnapshot {
  operation:SellerOperation;
  view:SellerProductsView;
  sellerMallId:string;
  /** This ID was read from the live Temu page global, not manually entered.
   * It is not an independent server-side authentication of the Seller account. */
  mallIdVerified:boolean;
  tabId:number;
  windowId:number;
  capturedAt:string;
  pagesScanned:number;
  totalRows?:number;
  products:SellerOperationProduct[];
  complete:true;
}
export function viewForSellerOperation(value:SellerOperation):SellerProductsView {
  switch(value) {
    case 'category':return 'Incomplete';
    case 'price':case 'stock':return 'Inactive';
    default:throw new AppError('SELLER_OPERATION_INVALID','Choose Category Correction, Price Update or Stock Update.');
  }
}
/** Require a complete snapshot: zero-item pages are valid only if Temu itself
 * explicitly reports zero products. Never accept silent partial pagination. */
export function decideSellerOperationPage(input:{page:number;count:number;scanned:number;totalRows?:number;
  currentPage?:number;hasNext:boolean;paginationUncertain:boolean;maxPages:number}):'advance'|'done' {
  const {page,count,scanned,totalRows,currentPage,hasNext,paginationUncertain,maxPages}=input;
  if(currentPage!==undefined&&currentPage!==page)throw new AppError('SELLER_PAGE_OUT_OF_ORDER',`Expected page ${page}, Seller shows page ${currentPage}.`);
  if(totalRows!==undefined&&scanned>totalRows)throw new AppError('SELLER_TOTAL_CHANGED','Seller product count changed during the scan.');
  if(count===0){
    if(page===1 && totalRows===0 && !hasNext)return 'done';
    throw new AppError('SELLER_ROWS_NOT_READY','No verified product rows on this page. No data was accepted.');
  }
  if(totalRows!==undefined && scanned===totalRows)return 'done';
  if(paginationUncertain)throw new AppError('SELLER_PAGINATION_UNCERTAIN','Could not verify the selected page or Next button. No partial result was accepted.');
  if(hasNext){
    if(page>=maxPages)throw new AppError('SELLER_PAGE_LIMIT',`More than ${maxPages} Seller pages detected.`);
    return 'advance';
  }
  if(totalRows!==undefined && scanned!==totalRows)throw new AppError('SELLER_PAGES_INCOMPLETE',`Seller reports ${totalRows} products, but only ${scanned} were read.`);
  return 'done';
}
