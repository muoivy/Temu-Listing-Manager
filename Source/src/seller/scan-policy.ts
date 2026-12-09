import {AppError} from '../shared/errors';

/** Verify completeness before persisting any Seller target snapshot. */
export interface ScanPageCheck {
  page:number;scannedRows:number;newRows:number;expectedTotal?:number;
  currentPage?:number;hasNext:boolean;paginationUncertain:boolean;maxPages:number;
}
export function checkScanPage(value:ScanPageCheck):'advance'|'done' {
  const {page,scannedRows,newRows,expectedTotal,currentPage,hasNext,paginationUncertain,maxPages}=value;
  if(!newRows)throw new AppError('SELLER_EMPTY_PAGE','Seller returned a page without product rows; nothing was saved.');
  if(currentPage!==undefined&&currentPage!==page)throw new AppError('SELLER_PAGE_OUT_OF_ORDER',`Expected Seller page ${page}, but Temu reports page ${currentPage}. Scan aborted.`);
  if(expectedTotal!==undefined&&scannedRows>expectedTotal)throw new AppError('SELLER_TOTAL_CHANGED','The Seller total changed during scanning; scan again.');
  // A verified full count is enough to finish: Temu hides the paginator
  // for <=25 rows, and page-size controls must not block a complete scan.
  if(expectedTotal!==undefined&&scannedRows===expectedTotal)return 'done';
  if(paginationUncertain)throw new AppError('SELLER_PAGINATION_UNCERTAIN','The next-page control or active page could not be verified. No partial target queue was saved.');
  if(hasNext){
    if(page>=maxPages)throw new AppError('SELLER_PAGE_LIMIT',`Seller has more than ${maxPages} pages. No partial target queue was saved.`);
    return 'advance';
  }
  if(expectedTotal!==undefined&&scannedRows!==expectedTotal)throw new AppError('SELLER_PAGES_INCOMPLETE',`Temu shows ${expectedTotal} products but only ${scannedRows} were read. No partial queue was saved.`);
  return 'done';
}
