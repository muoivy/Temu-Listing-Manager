import {AppError} from '../shared/errors';
import type {SellerTarget} from '../shared/types';
import {clickControl,isBusy,isVisible,normalizeText,waitFor} from '../content/dom';
import {initialListingPriceEvidence,hasRequiredStatus,incompleteTab,rowGoodsId,statusCell,productSearchInput} from '../content/selectors';
import {sellerIncompleteState} from './tab-state';
import {advancePage,firstPage,paginationView} from './pagination';
import {recordFromRow} from './operations-reader';

let scanTabActivated=false;
function onIncompleteTab(doc:Document):boolean {
  const state=sellerIncompleteState(doc);
  return state==='active'||(doc===document&&scanTabActivated&&state==='unknown');
}
function targetRows(doc:Document):HTMLTableRowElement[] {
  const found=new Set<string>();
  return [...doc.querySelectorAll<HTMLTableRowElement>('tr[data-testid="beast-core-table-body-tr"],tbody tr')].filter(row=>{
    if(!isVisible(row))return false;
    const id=rowGoodsId(row);if(!id||found.has(id))return false;
    found.add(id);return true;
  });
}
export function pageSignature(doc:Document=document):string {return targetRows(doc).map(row=>rowGoodsId(row)).join('|');}
export async function ensureIncompleteForScan():Promise<void> {
  const tab=incompleteTab();
  if(!tab)throw new AppError('INCOMPLETE_TAB_NOT_FOUND','Cannot find the Incomplete navigation tab in Seller Products.');
  if(sellerIncompleteState()==='active'){scanTabActivated=true;return;}
  clickControl(tab);
  await waitFor(()=>{
    const state=sellerIncompleteState();
    if(state==='inactive')return undefined;
    const rows=targetRows(document),table=rows[0]?.closest('table');
    return rows.length && (!table||!isBusy(table)) ? true : undefined;
  },{timeoutMs:20_000,stableMs:750,code:'INCOMPLETE_SWITCH_UNVERIFIED',
    message:'Could not verify Seller Incomplete after selecting its tab. Reload Seller Products and try again.'});
  scanTabActivated=true;
}
export async function resetTargetScanPage():Promise<void> {
  await ensureIncompleteForScan();
  const input=productSearchInput();
  if(input?.value.trim())throw new AppError('SELLER_FILTER_ACTIVE','Clear the Goods ID / product search field before scanning all Incomplete rows.');
  await waitFor(()=>targetRows(document).length>0?true:undefined,{timeoutMs:20_000,stableMs:350,code:'SELLER_ROWS_NOT_READY',message:'Seller table has not loaded.'});
  await firstPage(()=>pageSignature());
}
export function readTargetPage(doc:Document=document,page=1):{
  targets:SellerTarget[];pageSignature:string;hasNext:boolean;paginationUncertain:boolean;
  currentPage?:number;totalRows?:number;
} {
  if(!onIncompleteTab(doc))throw new AppError('INCOMPLETE_TAB_REQUIRED','Seller Incomplete is not selected. Select Incomplete and scan again.');
  const input=productSearchInput(doc);
  if(input?.value.trim())throw new AppError('SELLER_FILTER_ACTIVE','Clear the Goods ID / product search field before scanning Seller targets.');
  const rows=targetRows(doc);
  if(!rows.length)throw new AppError('NO_SELLER_ROWS','No Seller rows were detected on this page. Check table loading and filters.');
  const pagination=paginationView(doc);
  const targets=rows.map((row,index)=>{
    const goodsId=rowGoodsId(row)!;
    const status=statusCell(row);
    const hasStatus=hasRequiredStatus(row);
    const priceEvidence=initialListingPriceEvidence(row);
    const approved=Boolean(priceEvidence);
    // Reuse the read-only Seller product extractor. Optional title, SKU,
    // category and price are shown in the new initial-workspace table; they
    // must NEVER affect eligibility or prevent a proven Goods ID from queuing.
    let display:ReturnType<typeof recordFromRow>|undefined;
    try {display=recordFromRow(row,goodsId,page,index);}catch {/* Metadata is optional. */}
    return {goodsId,orderIndex:index,eligible:hasStatus&&approved,
      statusText:hasStatus?'Product to be completed':normalizeText(status?.textContent).slice(0,120),
      approvedBasePrice:approved,initialPriceEvidence:priceEvidence,page,
      productTitle:display?.productTitle,skuIds:display?.skuIds,category:display?.category,
      basePrice:display?.basePrice,quantity:display?.quantity};
  });
  return {targets,pageSignature:targets.map(p=>p.goodsId).join('|'),hasNext:pagination.hasNext,
    paginationUncertain:pagination.uncertain||(!pagination.present&&pagination.totalRows===undefined),currentPage:pagination.currentPage,totalRows:pagination.totalRows};
}
export async function nextTargetPage(expectedSignature:string):Promise<boolean> {
  if(!onIncompleteTab(document))throw new AppError('INCOMPLETE_TAB_REQUIRED','Seller left the Incomplete tab.');
  const before=paginationView();
  if(!before.hasNext)return false;
  await advancePage(()=>pageSignature(),expectedSignature);
  return true;
}
