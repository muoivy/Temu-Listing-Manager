import type {SellerOperationProduct} from './operations';

/** Price-only, read-only workflow labels. The image/title Seller editor uses its own queue. */
export type SellerWorkflowStage='price-green'|'price-not-green';
export const SELLER_WORKFLOW_LABELS:Record<SellerWorkflowStage,string>={
  'price-green':'Giá Base tích xanh / Kiểm tra giá đích',
  'price-not-green':'Giá Base chưa tích xanh / Cần kiểm tra'
};
export const SELLER_WORKFLOW_OPTIONS:readonly SellerWorkflowStage[]=['price-green','price-not-green'];
export function sellerWorkflowStage(row:SellerOperationProduct):SellerWorkflowStage {
  return row.priceApproved?'price-green':'price-not-green';
}
export function workflowCounts(rows:readonly SellerOperationProduct[]):Record<string,number> {
  const counts:Record<string,number>={};
  for(const row of rows){const stage=sellerWorkflowStage(row);counts[stage]=(counts[stage]??0)+1;}
  return counts;
}
export function filterSellerWorkflow(rows:readonly SellerOperationProduct[],stage:string,query:string):SellerOperationProduct[] {
  const needle=query.trim().toLocaleLowerCase('en-US');
  return rows.filter(row=>(!stage||sellerWorkflowStage(row)===stage) &&
    (!needle||[row.goodsId,row.productTitle,row.category,...row.skuIds].some(s=>s.toLocaleLowerCase('en-US').includes(needle))));
}
