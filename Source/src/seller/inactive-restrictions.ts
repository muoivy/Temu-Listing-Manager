import type {SellerOperationProduct} from './operations';

/** Shared safety policy for every write initiated from Seller Products > Inactive.
 * Product editing and Base Price updating must evaluate the same row evidence.
 * The version is stored on new Price plans to reject pre-policy previews. */
export const INACTIVE_RESTRICTIONS_VERSION=1;

export type InactiveRestrictionCode='review-blocked'|'price-suggestion-apply'|'not-checked';
export interface InactiveRestriction {code:InactiveRestrictionCode;reason:string;}
export type InactiveRestrictionRow=Pick<SellerOperationProduct,'goodsId'|'substatus'|'priceOfferApply'>;

export function hasReviewBlockedReason(text:string):boolean {
  return typeof text==='string'&&/review\s*blocked\s*reason/i.test(text);
}

/** An exact visible Apply control must be read from the row's BASE PRICE cell
 * by operations-reader. Never match a site-wide Apply button. */
export function inactiveRowRestriction(row:Pick<InactiveRestrictionRow,'substatus'|'priceOfferApply'>):InactiveRestriction|undefined {
  if(hasReviewBlockedReason(row.substatus))return {
    code:'review-blocked',reason:'Review blocked reason: Temu đang chặn đánh giá sản phẩm; không chỉnh sửa trong tab Inactive.'
  };
  if(row.priceOfferApply===true)return {
    code:'price-suggestion-apply',reason:'Giá Base có đề xuất kèm nút Apply; không chỉnh sửa sản phẩm hoặc giá trong tab Inactive.'
  };
  if(row.priceOfferApply!==false)return {
    code:'not-checked',reason:'Chưa xác minh trạng thái Apply trong ô Base Price; hãy quét lại tab Inactive.'
  };
  return undefined;
}

/** The scope of both operations is Goods ID. If even one of its SKU rows is
 * blocked, reject the entire Goods ID regardless of row/page order. */
export function inactiveRestrictionsByGoodsId(rows:readonly InactiveRestrictionRow[]):Map<string,InactiveRestriction> {
  const restricted=new Map<string,InactiveRestriction>();
  for(const row of rows){
    const rule=inactiveRowRestriction(row);
    if(rule&&!restricted.has(row.goodsId))restricted.set(row.goodsId,rule);
  }
  return restricted;
}
