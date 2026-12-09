import type {SellerTarget} from '../shared/types';
import type {SellerOperationProduct} from '../seller/operations';

/** Read-only adapter for the one existing SCAN_SELLER result.
 * It MUST NOT create a second target queue or change eligibility/order.
 * Fields missing in older saved snapshots remain blank, never guessed. */
export function initialTargetPreviewRows(targets:readonly SellerTarget[]):SellerOperationProduct[] {
  return targets.filter(target=>target.eligible).map(target=>({
    goodsId:target.goodsId,
    skuIds:target.skuIds??[],
    productTitle:target.productTitle??'',
    category:target.category??'',
    status:target.statusText==='Inactive'?'Inactive':'Incomplete',substatus:target.statusText==='Inactive'?'':target.statusText,
    basePrice:target.basePrice??'',
    priceApproved:target.approvedBasePrice,
    initialPriceEvidence:target.initialPriceEvidence,
    quantity:target.quantity??'',
    page:target.page,
    orderIndex:target.orderIndex
  }));
}
/** Search never modifies the queued Seller targets. */
export function filterInitialTargetRows(rows:readonly SellerOperationProduct[],query:string):SellerOperationProduct[] {
  const text=query.trim().toLocaleLowerCase('en-US');
  return !text?[...rows]:rows.filter(row=>
    [row.goodsId,row.productTitle,row.category,...row.skuIds]
      .some(value=>value.toLocaleLowerCase('en-US').includes(text)));
}
