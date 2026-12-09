import type {AppState,CompletionRecord,QueueItem,SellerTarget,SkippedTarget} from '../shared/types';

/** Read-only projection of the ONE persisted Initial Listing queue onto the
 * Seller target table. Target identity is its exact Goods ID, never row order
 * or competitor source ID. No queue/target/checkpoint data is written here. */
export type InitialQueueOverlay =
  | {kind:'assigned';item:QueueItem}
  | {kind:'skipped';skipped:SkippedTarget}
  | {kind:'submitted-earlier';receipt:CompletionRecord}
  | {kind:'conflict';reason:string};

export function initialQueueOverlayByGoodsId(
  targets:readonly SellerTarget[],state:AppState|undefined,mallId:string
):Map<string,InitialQueueOverlay> {
  const result=new Map<string,InitialQueueOverlay>();
  if(!mallId || !state)return result;
  const targetsByGoods=new Set(targets.filter(t=>t.eligible).map(t=>t.goodsId));
  const sameBatch=state.sellerMallId===mallId;

  // A QueueItem starts with goodsId='' and receives an actual Seller target
  // only at preflight. Never attach pending sources to target rows by index.
  if(sameBatch)for(const item of state.items){
    if(!item.goodsId || !targetsByGoods.has(item.goodsId))continue;
    const prev=result.get(item.goodsId);
    result.set(item.goodsId,prev
      ?{kind:'conflict',reason:`Nhiều sản phẩm nguồn được gắn vào cùng Goods ID ${item.goodsId}. Hãy kiểm tra checkpoint.`}
      :{kind:'assigned',item});
  }
  if(sameBatch)for(const skipped of state.skippedTargets){
    if(!targetsByGoods.has(skipped.goodsId))continue;
    if(result.has(skipped.goodsId)){
      result.set(skipped.goodsId,{kind:'conflict',reason:`Goods ID ${skipped.goodsId} xuất hiện trong cả Queue và danh sách bỏ qua.`});
    } else result.set(skipped.goodsId,{kind:'skipped',skipped});
  }

  // Confirmed completions may outlive Reset Queue. Scope by the *receipt*'s
  // Mall ID; completionHistory can contain past batches from other shops.
  for(const goodsId of targetsByGoods){
    if(result.has(goodsId))continue;
    const receipt=state.completionHistory[goodsId];
    if(receipt?.sellerMallId===mallId && Number.isFinite(Date.parse(receipt.completedAt)))
      result.set(goodsId,{kind:'submitted-earlier',receipt});
  }
  return result;
}
