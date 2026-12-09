import type {SellerOperation,SellerOperationProduct} from './operations';

/** Read-only stage labels. Never turn an estimate into a write permission. */
export type SellerWorkflowStage=
  'category-ready'|'initial-review'|'untracked'|'needs-verification'|
  'price-green'|'price-not-green'|
  'stock-candidate'|'stock-unknown-quantity'|'stock-has-quantity'|'stock-price-not-green';
export function sellerWorkflowStage(row:SellerOperationProduct,operation:SellerOperation):SellerWorkflowStage {
  if(operation==='category'){
    switch(row.categoryReadiness?.status){
      case 'ready':return 'category-ready';
      case 'waiting':return 'initial-review';
      case 'not-listed':return 'untracked';
      default:return 'needs-verification';
    }
  }
  if(operation==='price')return row.priceApproved?'price-green':'price-not-green';
  if(!row.priceApproved)return 'stock-price-not-green';
  if(!/^\d[\d,]*$/.test(row.quantity))return 'stock-unknown-quantity';
  return Number(row.quantity.replace(/,/g,''))===0?'stock-candidate':'stock-has-quantity';
}
export const SELLER_WORKFLOW_LABELS:Record<SellerWorkflowStage,string>={
  'category-ready':'Sẵn sàng sửa danh mục',
  'initial-review':'Đang duyệt / Chờ Temu',
  'untracked':'Có thể là item mồi / Chưa theo dõi',
  'needs-verification':'Cần xác minh',
  'price-green':'Giá Base tích xanh / Kiểm tra giá đích',
  'price-not-green':'Giá Base chưa tích xanh / Cần kiểm tra',
  'stock-candidate':'Hết hàng / Giá Base tích xanh',
  'stock-unknown-quantity':'Không đọc được số lượng',
  'stock-has-quantity':'Đã có tồn kho',
  'stock-price-not-green':'Chờ giá Base tích xanh'
};
export const SELLER_WORKFLOW_OPTIONS:Record<SellerOperation,readonly SellerWorkflowStage[]>={
  category:['category-ready','initial-review','untracked','needs-verification'],
  price:['price-green','price-not-green'],
  stock:['stock-candidate','stock-price-not-green','stock-unknown-quantity','stock-has-quantity']
};
/** Count unique Goods IDs for category; individual SKU rows for price/stock.
 * If one Goods has mixed SKU signals, the worst/ambiguous state wins. */
export function workflowCounts(rows:readonly SellerOperationProduct[],operation:SellerOperation):Record<string,number> {
  const values:Record<string,number>={};
  if(operation==='category'){
    const groups=new Map<string,Set<SellerWorkflowStage>>();
    for(const row of rows){const s=groups.get(row.goodsId)??new Set();s.add(sellerWorkflowStage(row,operation));groups.set(row.goodsId,s);}
    for(const stages of groups.values()){
      const stage=stages.size===1?[...stages][0]!:'needs-verification';
      values[stage]=(values[stage]??0)+1;
    }
  }else for(const row of rows){const stage=sellerWorkflowStage(row,operation);values[stage]=(values[stage]??0)+1;}
  return values;
}
export function filterSellerWorkflow(rows:readonly SellerOperationProduct[],operation:SellerOperation,stage:string,query:string):SellerOperationProduct[] {
  const needle=query.trim().toLocaleLowerCase('en-US');
  return rows.filter(row=>(!stage||sellerWorkflowStage(row,operation)===stage) &&
    (!needle||[row.goodsId,row.productTitle,row.category,...row.skuIds].some(s=>s.toLocaleLowerCase('en-US').includes(needle))));
}
