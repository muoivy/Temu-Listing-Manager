/** Read-only submission confirmation lookup. No editing or Submit controls.
 * A Goods ID that disappeared from a page/search is NOT success evidence.
 * Only an explicit approved status in the exact Goods ID row is accepted. */
import {AppError} from '../shared/errors';
import {clickControl,isBusy,waitFor} from '../content/dom';
import {sellerProductsTabControl,sellerProductsTabState} from './tab-state';
import {findSellerListingAcrossPages} from './listing-locator';
import {pageSignature} from './target-scanner';
import {paginationView,advancePage,firstPage} from './pagination';
import {findListingRow,approvedListingStatus} from '../content/selectors';

export type SubmissionView='Incomplete'|'All';
export interface SubmissionAccess<Row> {
  select:(view:SubmissionView)=>Promise<void>;
  find:(goodsId:string)=>Promise<Row>;
  status:(row:Row)=>string|undefined;
}
/** Looking in Incomplete matters: Temu often leaves a submitted row there
 * with substatus "In process" instead of moving it to Active. Then check All. */
export async function findConfirmedSubmission<Row>(goodsId:string,access:SubmissionAccess<Row>):Promise<{row:Row;status:string;view:SubmissionView}|undefined> {
  for(const view of ['Incomplete','All'] as const){
    await access.select(view);
    let row:Row;
    try{row=await access.find(goodsId);}
    catch(error){if(error instanceof AppError&&error.code==='LISTING_NOT_FOUND')continue;throw error;}
    const status=access.status(row);
    if(status)return {row,status,view};
  }
  return undefined;
}
export async function selectSubmissionView(view:SubmissionView):Promise<void> {
  if(sellerProductsTabState(view)==='active')return;
  const control=sellerProductsTabControl(view);
  if(!control)throw new AppError('SUBMISSION_TAB_NOT_FOUND',`Cannot identify the ${view} Seller Products tab.`);
  clickControl(control);
  await waitFor(()=>{
    if(sellerProductsTabState(view)!=='active')return undefined;
    const table=document.querySelector('table');
    return !isBusy(table??document.body)?true:undefined;
  },{timeoutMs:20_000,stableMs:350,code:'SUBMISSION_TAB_UNVERIFIED',message:`Temu did not confirm switching to ${view} for submission verification.`});
}
/** Never confuse a zero-row, explicitly loaded Incomplete tab with an
 * unrendered table. Neither state is evidence of successful submission. */
export function submissionPageState(signature:string,totalRows:number|undefined,busy:boolean):'rows'|'empty'|undefined {
  if(busy)return undefined;
  if(signature)return 'rows';
  if(totalRows===0)return 'empty';
  return undefined;
}
export async function findSubmissionRowAcrossPages(goodsId:string):Promise<HTMLTableRowElement> {
  // After a successful Submit the Incomplete tab may have ZERO rows. This is
  // not evidence of success, but it should not prevent checking the All tab.
  // Wait for a rendered table or a confirmed 0-total rather than mistaking
  // asynchronous tab navigation for an empty list.
  const ready=await waitFor(()=>submissionPageState(pageSignature(),paginationView().totalRows,
    isBusy(document.querySelector('table')??document.body)),
    {timeoutMs:20_000,stableMs:500,code:'SUBMISSION_ROWS_NOT_READY',
    message:'Seller Products did not finish loading the selected tab. Submission remains unverified.'});
  if(ready==='empty')throw new AppError('LISTING_NOT_FOUND',
    `No products are present in this Seller view while checking Goods ID ${goodsId}.`);
  return findSellerListingAcrossPages(goodsId,{
    find:id=>findListingRow(id),
    signature:()=>pageSignature(),
    visibleRows:()=>pageSignature().split('|').filter(Boolean).length,
    view:()=>paginationView(),
    first:()=>firstPage(()=>pageSignature()),
    advance:signature=>advancePage(()=>pageSignature(),signature)
  });
}
export function approvedSubmissionRowStatus(row:HTMLTableRowElement):string|undefined {
  return approvedListingStatus(row);
}
