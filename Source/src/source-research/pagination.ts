/** Independent pagination and cross-page deduplication for Source Research.
 * No Temu Library / Seller storage imports. */
import {type CaptureResult,type SourceSnapshot,type SearchProduct} from './model';

export interface ResearchPageSettings {
  startPage:number;
  pageCount:number;
  pageStep:number;
}
export const DEFAULT_PAGE_SETTINGS:Readonly<ResearchPageSettings>={
  startPage:1,pageCount:3,pageStep:1,
};
export const MAX_RESEARCH_PAGE=60;
// 60 pages can have thousands of cards. Cap snapshots instead of exhausting
// chrome.storage.local; a limit error leaves previous pages as a checkpoint.
export const MAX_SAVED_PRODUCTS_PER_SOURCE=5000;

export function planResearchPages(settings:ResearchPageSettings):number[] {
  const {startPage,pageCount,pageStep}=settings;
  for(const [label,value] of Object.entries({startPage,pageCount,pageStep})){
    if(!Number.isSafeInteger(value)||value<1||value>MAX_RESEARCH_PAGE)
      throw new Error(`${label} phải là số nguyên từ 1 đến ${MAX_RESEARCH_PAGE}.`);
  }
  const endPage=startPage+(pageCount-1)*pageStep;
  if(endPage>MAX_RESEARCH_PAGE)
    throw new Error(`Kế hoạch vượt giới hạn an toàn trang ${MAX_RESEARCH_PAGE}. Hãy giảm số trang hoặc bước trang.`);
  return Array.from({length:pageCount},(_,index)=>startPage+index*pageStep);
}

export function mergePageCapture(
  previous:SourceSnapshot|undefined,
  pageCapture:CaptureResult,
  page:number,
  plannedPages:readonly number[],
  keyword:string,
  capturedAt:string,
):SourceSnapshot {
  if(!plannedPages.includes(page))throw new Error('Trang ngoài kế hoạch quét.');
  if(previous&&(previous.keyword!==keyword||previous.source!==pageCapture.source))
    throw new Error('Kết quả quét thuộc nguồn/từ khóa khác.');
  if(previous?.completedPages?.includes(page))throw new Error(`Trang ${page} đã quét trong phiên hiện tại.`);
  const merged:SearchProduct[]=previous?.products.slice()??[];
  const indexById=new Map(merged.map((p,i)=>[p.productId,i]));
  let added=0;
  for(const product of pageCapture.products){
    const index=indexById.get(product.productId);
    if(index!==undefined){
      // Keep first position; an exact later listing can fill a missing price.
      if(merged[index]!.mainPriceUsd===null&&product.mainPriceUsd!==null)
        merged[index]={...merged[index]!,mainPriceUsd:product.mainPriceUsd};
      continue;
    }
    if(merged.length>=MAX_SAVED_PRODUCTS_PER_SOURCE)
      throw new Error(`Vượt giới hạn lưu an toàn ${MAX_SAVED_PRODUCTS_PER_SOURCE} sản phẩm/nguồn. Các trang đã quét vẫn được giữ.`);
    const next:SearchProduct={...product,searchPage:page,pageRank:product.rank,rank:merged.length+1};
    indexById.set(product.productId,merged.length);merged.push(next);added++;
  }
  // If a later URL returns only previously seen IDs, it could be the same page
  // served again despite its page= parameter. Refuse false multi-page success.
  if(previous&&pageCapture.products.length>0&&added===0)
    throw new Error(`Trang ${page} không có Product ID mới; website có thể trả lại trang cũ.`);
  return {
    source:pageCapture.source,keyword,capturedAt,
    products:merged,seenCards:(previous?.seenCards??0)+pageCapture.seenCards,
    skippedFresh:(previous?.skippedFresh??0)+pageCapture.skippedFresh,
    skippedUnavailable:(previous?.skippedUnavailable??0)+(pageCapture.skippedUnavailable??0),
    missingPrice:merged.filter(p=>p.mainPriceUsd===null).length,
    requestedPages:[...plannedPages],completedPages:[...(previous?.completedPages??[]),page],
    complete:false,
  };
}
