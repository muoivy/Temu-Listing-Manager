/**
 * Look up an exact Goods ID on Temu Seller Products, across every page of the
 * currently rendered Incomplete table. This is deliberately independent of
 * the research scanner and of QueueEngine's durable target reservations.
 *
 * A target's page from the original scan is only a historical hint: rows can
 * move between pages after earlier listings have been submitted. Navigate by
 * Goods ID on each preflight (including Retry after the anchor is reloaded).
 */
import {AppError} from '../shared/errors';
import type {PaginationView} from './pagination';
import {advancePage,firstPage,paginationView} from './pagination';
import {pageSignature} from './target-scanner';
import {findListingRow} from '../content/selectors';

export interface ListingPageAccess<Row> {
  find:(goodsId:string)=>Row|undefined;
  signature:()=>string;
  visibleRows:()=>number;
  view:()=>Pick<PaginationView,'present'|'currentPage'|'totalRows'|'hasNext'|'uncertain'>;
  first:()=>Promise<void>;
  advance:(signature:string)=>Promise<void>;
}

/** No text search fallback: Temu sometimes ignores synthetic Enter events.
 * Instead, traverse the verified numbered pager exactly like Seller Scan.
 * A missing target must pause the queue, never silently consume its source.
 */
export async function findSellerListingAcrossPages<Row>(
  goodsId:string,access:ListingPageAccess<Row>,maxPages=200
):Promise<Row> {
  if(!/^\d{1,40}$/.test(goodsId))throw new AppError('INVALID_GOODS_ID','A valid Seller Goods ID is required.');
  // First search the current page (which may already be page 2 after manual
  // intervention). If it matches, navigating would be unnecessary.
  const visible=access.find(goodsId);
  if(visible)return visible;
  await access.first();
  const seen=new Set<string>();
  const uniqueIds=new Set<string>();
  for(let scanned=1;scanned<=maxPages;scanned++) {
    const signature=access.signature();
    if(!signature)throw new AppError('SELLER_ROWS_NOT_READY','Seller Incomplete rows are not available for listing lookup.','Check that the product table has loaded.');
    if(seen.has(signature))throw new AppError('SELLER_PAGE_REPEATED','Seller pagination repeated a previously scanned set of Goods IDs.','The listing was not edited. Refresh Seller Products and Retry.');
    seen.add(signature);
    for(const id of signature.split('|').filter(Boolean)) {
      if(uniqueIds.has(id))throw new AppError('SELLER_ROWS_DUPLICATED',
        'Seller pagination displayed the same Goods ID on multiple pages.',
        'The listing was not edited. Refresh Seller Products and Retry.');
      uniqueIds.add(id);
    }
    const row=access.find(goodsId);
    if(row)return row;
    const page=access.view();
    if(!page.present) {
      if(page.totalRows===undefined || page.totalRows>access.visibleRows())
        throw new AppError('SELLER_PAGINATION_UNCERTAIN',
          'Cannot locate the Seller page controls while searching for this Goods ID.',
          'No product was edited. Keep the Incomplete tab open and Retry.');
      break; // The complete one-page table was checked.
    }
    if(page.uncertain)
      throw new AppError('SELLER_PAGINATION_UNCERTAIN','Could not confirm the active Seller page during listing lookup.',
        'No product was edited. Check Seller Products pagination before Retry.');
    if(!page.hasNext) {
      if(page.totalRows!==undefined && uniqueIds.size<page.totalRows)
        throw new AppError('SELLER_PAGINATION_INCOMPLETE',
          `Only ${uniqueIds.size} of ${page.totalRows} Seller rows could be verified during lookup.`,
          'No Edit was attempted; refresh Seller Products and Retry.');
      break;
    }
    await access.advance(signature);
    if(scanned===maxPages)
      throw new AppError('SELLER_PAGE_LIMIT','The Seller page limit was reached before this Goods ID was found.');
  }
  throw new AppError('LISTING_NOT_FOUND',`Goods ID ${goodsId} was not found after checking every visible Incomplete page.`,
    `Checked ${seen.size} page(s). The item may have been removed or changed status since the Seller scan. No Edit or Submit was attempted.`);
}

export async function locateSellerListing(goodsId:string):Promise<HTMLTableRowElement> {
  return findSellerListingAcrossPages(goodsId,{
    find:id=>findListingRow(id),
    signature:()=>pageSignature(),
    visibleRows:()=>pageSignature().split('|').filter(Boolean).length,
    view:()=>paginationView(),
    first:()=>firstPage(()=>pageSignature()),
    advance:signature=>advancePage(()=>pageSignature(),signature)
  });
}
