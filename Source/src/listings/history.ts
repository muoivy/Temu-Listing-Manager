import {DEFAULT_SELLER_MALL_ID} from '../shared/config';
import {AppError} from '../shared/errors';
import type {CompletionRecord,ListingHistoryRecord,SourceProduct} from '../shared/types';

const ID=/^\d{1,40}$/;
export function validSellerMallId(value:unknown):value is string {
  return typeof value==='string' && ID.test(value);
}
export function requireSellerMallId(value:unknown):string {
  if(!validSellerMallId(value))throw new AppError('SELLER_MALL_INVALID','Seller Mall ID must be 1 to 40 digits.');
  return value;
}
export function listingHistoryKey(sellerMallId:string,sourceGoodsId:string):string {
  return `${requireSellerMallId(sellerMallId)}:${requireSellerMallId(sourceGoodsId)}`;
}
export function sourceGoodsIdFromKey(key:string):string|undefined {
  const match=/^\d{1,40}:(\d{1,40})$/.exec(key);
  return match?.[1];
}
export type ListingReceiptInput=Omit<ListingHistoryRecord,'key'>;
export function submittedSourceIds(receipts:readonly ListingHistoryRecord[],sellerMallId:string):Set<string> {
  requireSellerMallId(sellerMallId);
  return new Set(receipts.filter(r=>r.sellerMallId===sellerMallId).map(r=>r.sourceGoodsId));
}
/** One-time migration from global usedAt and target completionHistory.
 * Old versions had no Seller Mall ID; user confirmed their legacy receipts
 * belong to DEFAULT_SELLER_MALL_ID. Never change these original records. */
export function legacyReceiptInputs(products:readonly SourceProduct[],
  history:Record<string,CompletionRecord>,legacyMallId=DEFAULT_SELLER_MALL_ID):ListingReceiptInput[] {
  requireSellerMallId(legacyMallId);
  const bySource=new Map(products.map(p=>[p.key,p]));
  const records=new Map<string,ListingReceiptInput>();
  for(const record of Object.values(history)) {
    if(record.sellerMallId || !record.sourceKey || !ID.test(record.goodsId) || !Number.isFinite(Date.parse(record.completedAt)))continue;
    const sourceGoodsId=bySource.get(record.sourceKey)?.sourceGoodsId??sourceGoodsIdFromKey(record.sourceKey);
    if(!sourceGoodsId)continue;
    const receipt:ListingReceiptInput={sellerMallId:legacyMallId,sourceGoodsId,sourceKey:record.sourceKey,
      targetGoodsId:record.goodsId,submittedAt:record.completedAt,legacyImported:true};
    records.set(listingHistoryKey(legacyMallId,sourceGoodsId),receipt);
  }
  for(const product of products) {
    if(!product.usedAt || !Number.isFinite(Date.parse(product.usedAt)))continue;
    const key=listingHistoryKey(legacyMallId,product.sourceGoodsId);
    if(!records.has(key))records.set(key,{sellerMallId:legacyMallId,sourceGoodsId:product.sourceGoodsId,
      sourceKey:product.key,targetGoodsId:ID.test(product.targetGoodsId??'')?product.targetGoodsId!:'',
      submittedAt:product.usedAt,legacyImported:true});
  }
  return [...records.values()];
}

/** Read new receipts from confirmed QueueEngine records only. The Mall ID is
 * locked on the batch, not taken from the currently selected Dashboard Mall. */
export function confirmedReceiptInputs(products:readonly SourceProduct[],
  history:Record<string,CompletionRecord>,defaultMallId=DEFAULT_SELLER_MALL_ID):ListingReceiptInput[] {
  const bySource=new Map(products.map(p=>[p.key,p]));
  const results:ListingReceiptInput[]=[];
  for(const record of Object.values(history)) {
    if(!record.sourceKey || !ID.test(record.goodsId) || !Number.isFinite(Date.parse(record.completedAt)))continue;
    const sourceGoodsId=bySource.get(record.sourceKey)?.sourceGoodsId??sourceGoodsIdFromKey(record.sourceKey);
    if(!sourceGoodsId)continue;
    results.push({sellerMallId:requireSellerMallId(record.sellerMallId??defaultMallId),sourceGoodsId,
      sourceKey:record.sourceKey,targetGoodsId:record.goodsId,submittedAt:record.completedAt,
      legacyImported:!record.sellerMallId,submittedTitle:record.submittedTitle});
  }
  return results;
}
