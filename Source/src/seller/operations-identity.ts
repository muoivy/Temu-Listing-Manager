import {AppError} from '../shared/errors';
import type {SellerOperationProduct} from './operations';

type SellerRowIdentity=Pick<SellerOperationProduct,'goodsId'|'skuIds'>;

/** Identifies a rendered SKU row, not just its parent Goods ID. The Seller
 * Inactive table can legitimately show many rows for one Goods ID. */
export function sellerOperationRowSignature(row:SellerRowIdentity):string {
  return `${row.goodsId}/${row.skuIds.join(',')||'NO_SKU'}`;
}

/** Preserve all SKU variants while failing closed if we cannot distinguish
 * two rows of the same product. Works both within and across Seller pages. */
export class SellerOperationIdentityGuard {
  private readonly seen=new Map<string,{skus:Set<string>;missingSku:boolean}>();

  add(row:SellerRowIdentity):void {
    const {goodsId,skuIds}=row;
    if(!/^\d{1,40}$/.test(goodsId))
      throw new AppError('SELLER_ID_MISSING','A Seller row has no readable Goods ID. No partial results were accepted.');
    if(skuIds.some(id=>!/^\d{1,40}$/.test(id)))
      throw new AppError('SELLER_SKU_ID_INVALID',`Goods ID ${goodsId} has an invalid SKU ID. No partial results were accepted.`);
    if(new Set(skuIds).size!==skuIds.length)
      throw new AppError('SELLER_DUPLICATE_SKU_ID',`Goods ID ${goodsId} repeats a SKU ID within one row.`);
    const previous=this.seen.get(goodsId);
    if(!previous){this.seen.set(goodsId,{skus:new Set(skuIds),missingSku:skuIds.length===0});return;}
    if(previous.missingSku||skuIds.length===0)
      throw new AppError('SELLER_SKU_ID_REQUIRED',`Goods ID ${goodsId} appears on multiple rows but a SKU ID is missing. Cannot distinguish variants safely.`);
    for(const sku of skuIds){
      if(previous.skus.has(sku))
        throw new AppError('SELLER_DUPLICATE_SKU_ID',`Goods ID ${goodsId} + SKU ID ${sku} appears more than once. No partial results were accepted.`);
    }
    for(const sku of skuIds)previous.skus.add(sku);
  }
}
