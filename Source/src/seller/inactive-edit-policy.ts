import type {SellerTarget} from '../shared/types';
import type {SellerOperationProduct} from './operations';
import {inactiveRowRestriction,inactiveRestrictionsByGoodsId} from './inactive-restrictions';

// Kept as a public re-export for existing reader/tests; the implementation is
// shared with the price-update queue via inactive-restrictions.ts.
export {hasReviewBlockedReason} from './inactive-restrictions';

/** Adapt verified Inactive Seller metadata into the existing Product Edit queue. */
export function inactiveEditTarget(row:SellerOperationProduct,index:number):SellerTarget {
  const restriction=inactiveRowRestriction(row);
  return {goodsId:row.goodsId,orderIndex:index,eligible:!restriction,
    statusText:restriction?.code==='review-blocked'?'Review blocked reason'
      :restriction?.code==='price-suggestion-apply'?'Base price suggestion: Apply'
      :restriction?.code==='not-checked'?'Base Price Apply check missing':'Inactive',
    approvedBasePrice:false,inactiveReviewChecked:true,inactivePriceOfferBlocked:row.priceOfferApply,
    page:row.page,productTitle:row.productTitle,skuIds:row.skuIds,
    category:row.category,basePrice:row.basePrice,quantity:row.quantity};
}

/** Never queue a Goods ID whose ANY SKU is blocked, including later pages. */
export function eligibleInactiveEditTargets(rows:readonly SellerTarget[]):SellerTarget[] {
  const restrictions=inactiveRestrictionsByGoodsId(rows.map(row=>({
    goodsId:row.goodsId,substatus:row.statusText,priceOfferApply:row.inactivePriceOfferBlocked
  })));
  const blocked=new Set(rows.filter(row=>!row.eligible||row.inactiveReviewChecked!==true)
    .map(row=>row.goodsId));
  for(const id of restrictions.keys())blocked.add(id);
  const seen=new Set<string>();
  return rows.filter(row=>{
    if(blocked.has(row.goodsId)||seen.has(row.goodsId))return false;
    seen.add(row.goodsId);return true;
  });
}
