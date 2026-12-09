/** Category Correction safety gate. This module ONLY annotates a read-only
 * Seller scan. Never infer successful review from a Submit receipt alone.
 * The Seller Mall ID is operator-selected and is NOT verified by the page.
 */
import type {ListingHistoryRecord,SourceProduct} from '../shared/types';
import type {CategoryReadiness,SellerOperationProduct,SellerOperationSnapshot} from './operations';

const validGoodsId=(id:string)=>/^\d{1,40}$/.test(id);
/** Normalize only display/punctuation differences; do not use fuzzy titles,
 * partial matches, product-category similarity, or machine-generated guesses. */
export function normalizedListingTitle(text:string):string {
  return text.normalize('NFKC').toLocaleLowerCase('en-US')
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
}

/** A Target Goods ID is NOT a competitor Source Goods ID. The ledger is the
 * only durable bridge between them, scoped to an explicit Seller Mall ID.
 * Legacy 'usedAt' imports are excluded because they may lack a confirmed Submit.
 */
function evaluateCategoryReadiness(
  row:SellerOperationProduct,matching:readonly ListingHistoryRecord[],
  sourceTitleForKey:(key:string)=>string|undefined
):CategoryReadiness {
  const confirmed=matching.filter(r=>r.legacyImported===false &&
    Number.isFinite(Date.parse(r.submittedAt)));
  if(!confirmed.length && row.substatus==='In process')return {status:'verify',reason:'Seller is In process but no confirmed Initial Listing receipt is available for this Mall. Cannot classify as an unedited bait item.'};
  if(!confirmed.length)return {status:'not-listed',reason:matching.length
    ?'Only a legacy or unverified listing record was found. Confirmed Initial Listing evidence is required.'
    :'No confirmed Initial Listing submission for this Goods ID in the selected Seller Mall.'};
  if(confirmed.length!==1)return {status:'verify',reason:'More than one confirmed Initial Listing record points to this Seller Goods ID. Review the mapping manually.'};
  const receipt=confirmed[0]!;
  const trace={sourceGoodsId:receipt.sourceGoodsId,submittedAt:receipt.submittedAt};
  if(row.status==='Incomplete' && row.substatus==='In process')
    return {...trace,status:'waiting',reason:'Temu is still reviewing the Initial Listing update (In process).'};
  if(row.status!=='Incomplete' || row.substatus!=='Product to be completed')
    return {...trace,status:'verify',reason:'Seller is not in the expected Incomplete / Product to be completed state.'};
  if(!row.priceApproved)
    return {...trace,status:'verify',reason:'Base Price has no verified green check. This item is not automatically eligible.'};
  const source=receipt.submittedTitle || sourceTitleForKey(receipt.sourceKey);
  const expected=source?normalizedListingTitle(source):'';
  const actual=normalizedListingTitle(row.productTitle);
  if(!expected || !actual)
    return {...trace,status:'verify',reason:'Saved submitted title or full Seller title is unavailable. Review the item manually.'};
  if(expected!==actual)
    return {...trace,status:'verify',reason:'Seller title does not match the title from Initial Listing. The update may be pending or different.'};
  return {...trace,status:'ready',reason:'Confirmed Initial Listing receipt and matching Seller title; Incomplete / Product to be completed with green Base Price. Verify the recommended category before future Submit.'};
}
export function categoryReadinessForRow(
  row:SellerOperationProduct,sellerMallId:string,
  receipts:readonly ListingHistoryRecord[],sources:readonly SourceProduct[]
):CategoryReadiness {
  return evaluateCategoryReadiness(row,receipts.filter(r=>r.sellerMallId===sellerMallId &&
    r.targetGoodsId===row.goodsId && validGoodsId(r.targetGoodsId)),
    key=>sources.find(p=>p.key===key)?.title);
}

/** Multi-variant SKUs have one Goods ID: Category is a Goods-level operation.
 * All rows for a Goods ID must agree; a mixed state is not automatically ready.
 */
export function annotateSellerCategoryReadiness(
  snapshot:SellerOperationSnapshot,receipts:readonly ListingHistoryRecord[],sources:readonly SourceProduct[]
):SellerOperationSnapshot {
  if(snapshot.operation!=='category'||snapshot.view!=='Incomplete')return snapshot;
  // Maps avoid O(rows × library/history) lookups on large multi-shop batches.
  const byTarget=new Map<string,ListingHistoryRecord[]>();
  const bySource=new Map(sources.map(p=>[p.key,p.title]));
  for(const receipt of receipts){
    if(receipt.sellerMallId!==snapshot.sellerMallId || !validGoodsId(receipt.targetGoodsId))continue;
    const group=byTarget.get(receipt.targetGoodsId)??[];
    group.push(receipt);byTarget.set(receipt.targetGoodsId,group);
  }
  const marked=snapshot.products.map(p=>({
    ...p,categoryReadiness:evaluateCategoryReadiness(p,byTarget.get(p.goodsId)??[],key=>bySource.get(key))
  }));
  const grouped=new Map<string,typeof marked>();
  for(const row of marked){
    const group=grouped.get(row.goodsId)??[];
    group.push(row);grouped.set(row.goodsId,group);
  }
  for(const rows of grouped.values()){
    if(rows.some(r=>r.categoryReadiness.status==='ready') && rows.some(r=>r.categoryReadiness.status!=='ready')){
      // Mixed per-SKU flags make the entire Goods ID ambiguous. Present one
      // consistent goods-level status instead of double-counting variants.
      for(const row of rows)row.categoryReadiness={
        ...row.categoryReadiness,status:'verify',reason:'SKU variants under this Goods ID have inconsistent review or title states.'
      };
    }
  }
  return {...snapshot,products:marked};
}
/** When Category write automation is added, enqueue each Goods ID only once. */
export function readyCategoryGoodsIds(rows:readonly SellerOperationProduct[]):string[] {
  const grouped=new Map<string,SellerOperationProduct[]>();
  for(const row of rows){
    const group=grouped.get(row.goodsId)??[];
    group.push(row);grouped.set(row.goodsId,group);
  }
  return [...grouped].filter(([,items])=>items.length>0 && items.every(row=>row.categoryReadiness?.status==='ready'))
    .map(([id])=>id);
}
