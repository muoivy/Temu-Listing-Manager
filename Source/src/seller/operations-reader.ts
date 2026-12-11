import {hasReviewBlockedReason} from './inactive-restrictions';
import {AppError} from '../shared/errors';
import type {SellerOperationPage,SellerOperationProduct,SellerProductsView} from './operations';
import {SellerOperationIdentityGuard,sellerOperationRowSignature} from './operations-identity';
import {clickControl,exactElements,isBusy,isVisible,normalizeText,waitFor} from '../content/dom';
import {basePriceCell,hasApprovedBasePrice,productSearchInput,rowGoodsId,statusCell} from '../content/selectors';
import {sellerProductsTabControl,sellerProductsTabState} from './tab-state';
import {advancePage,firstPage,paginationView,sellerTotalRows} from './pagination';

const ROWS='tr[data-testid="beast-core-table-body-tr"],tbody tr';
const EMPTY_TABLE=/^(?:no\s+(?:data|products?|results?|records?)|nothing\s+found|0\s+product\(s\)\s+in\s+total)$/i;

function visibleTableRows(doc:Document):HTMLTableRowElement[] {
  return [...doc.querySelectorAll<HTMLTableRowElement>(ROWS)].filter(row=>{
    if(!isVisible(row))return false;
    // A real empty table may still render one colspan placeholder <tr>.
    return !(row.cells.length===1 && row.cells[0]!.colSpan>1 && EMPTY_TABLE.test(normalizeText(row.textContent)));
  });
}
function rowSignature(doc:Document):string {
  return visibleTableRows(doc).map(row=>{
    const goodsId=rowGoodsId(row)??'';
    const product=productCell(row,goodsId);
    return sellerOperationRowSignature({goodsId:goodsId||'MISSING_ID',skuIds:skuIds(product)});
  }).join('|');
}
function headerCell(row:HTMLTableRowElement,pattern:RegExp):HTMLTableCellElement|undefined {
  const table=row.closest('table');
  if(!table)return undefined;
  const headers=[...table.querySelectorAll<HTMLTableCellElement>('thead tr:last-child th,thead tr:last-child td')];
  let index=0;
  for(const header of headers){
    if(pattern.test(normalizeText(header.textContent)))return row.cells[index];
    index+=header.colSpan||1;
  }
  return undefined;
}
/** Reading the plain text of a Temu cell can concatenate adjacent spans:
 * `...Office DesksGoods ID: 610...SKU ID: 172...`. A word boundary before
 * Goods/SKU drops those labels. The contribution IDs are different IDs and
 * must not be mistaken for actual product/SKU identifiers. */
export function parseVisibleSellerGoodsIds(text:string):string[] {
  const withoutContribution=text.replace(/Contribution\s+Goods\s*ID\s*:\s*\d{1,40}/gi,' ');
  return [...new Set([...withoutContribution.matchAll(/Goods\s*ID\s*:\s*(\d{1,40})/gi)]
    .map(m=>m[1]!) )];
}
/** Incomplete and Inactive may render different column offsets or split the
 * header into several tables. The row's verified Goods ID, not the second TD
 * or a guessed CSS class, determines the scope for title/SKU/category reads.
 * Return no cell rather than borrowing metadata from another product. */
function productCell(row:HTMLTableRowElement,goodsId:string):HTMLTableCellElement|undefined {
  const cells=[...row.cells];
  const matches=goodsId?cells.filter(cell=>rowGoodsId(cell)===goodsId ||
    parseVisibleSellerGoodsIds(cell.textContent??'').includes(goodsId)):[];
  if(matches.length===1)return matches[0];
  const labelled=headerCell(row,/^Product name\b/i);
  if(matches.length>1)return labelled && matches.includes(labelled)?labelled:undefined;
  if(cells.some(cell=>parseVisibleSellerGoodsIds(cell.textContent??'').some(id=>id!==goodsId)))
    return undefined; // Never borrow a different Goods ID's title or SKU.
  if(labelled)return labelled;
  return cells[1]; // Last resort for a table without a visible Goods ID label.
}
function content(el:Element|undefined):string {
  if(!el)return '';
  return normalizeText((el as HTMLElement).innerText||el.textContent);
}
function plausibleProductTitle(value:string):boolean {
  return value.length>=3 && !/^(?:Default(?:\s|$)|Category\s*:|Goods\s*ID\s*:|SKU\s*ID\s*:|Contribution\s*(?:Goods|SKU)\s*(?:ID)?\s*:|Copy(?:\s|$)|Edit(?:\s|$)|More(?:\s|$)|Product image(?:\s|$))/i.test(value);
}
/** Recover a full product title from visible, potentially concatenated table
 * text. In both Seller tabs metadata may be rendered without separating spaces
 * in textContent (e.g. `TitleDefaultCategory: ...Goods ID: ...`). */
export function parseVisibleSellerTitle(raw:string):string {
  const separators=/(?:Default\s*(?=Category\s*:|Goods\s*ID\s*:|SKU\s*ID\s*:)|Category\s*:|Goods\s*ID\s*:|SKU\s*ID\s*:|Contribution\s*(?:Goods|SKU)\s*(?:ID)?\s*:)/i;
  for(const line of raw.split(/\n+/).map(normalizeText).filter(Boolean)){
    const prefix=(line.split(separators)[0]??'').trim();
    if(plausibleProductTitle(prefix))return prefix.slice(0,500);
  }
  return '';
}
function firstProductTitle(cell:Element|undefined):string {
  if(!cell)return '';
  // Prefer the title from a named product node when Temu truncates its visible
  // text with CSS. Do not accept a metadata label or a category as a title.
  const named=[...cell.querySelectorAll<HTMLElement>('[class*="goodsName"],[class*="productName"],[class*="goods-name"],[data-testid*="goods-name"],[data-testid*="product-name"]')]
    .filter(isVisible).map(el=>normalizeText(el.getAttribute('title')||el.textContent))
    .filter(plausibleProductTitle).filter(v=>!/(?:Goods\s*ID|SKU\s*ID|Category)\s*:/i.test(v));
  if(named.length)return named[0]!.slice(0,500);
  const exact=[...cell.querySelectorAll<HTMLElement>('a[title],span[title],div[title],a[aria-label],span[aria-label],div[aria-label]')]
    .filter(isVisible).map(el=>normalizeText(el.getAttribute('title')||el.getAttribute('aria-label')))
    .filter(v=>v.length>=8 && plausibleProductTitle(v) && !/(?:Goods\s*ID|SKU\s*ID|Category)\s*:/i.test(v));
  if(exact.length) return exact.sort((a,b)=>b.length-a.length)[0]!.slice(0,500);
  return parseVisibleSellerTitle((cell as HTMLElement).innerText||cell.textContent||'');
}
function categoryText(cell:Element|undefined):string {
  const text=content(cell);
  return text.match(/Category\s*:\s*(.*?)(?=\s*(?:Goods\s*ID|SKU\s*ID|Contribution\s*(?:Goods|SKU)\s*:)|$)/i)?.[1]?.trim().slice(0,180)??'';
}
export function parseVisibleSellerSkuIds(text:string):string[] {
  // SKU ID must not match Contribution SKU ID, a separate identifier.
  // No leading/trailing word boundary: spans may produce `123SKU ID: 456`.
  return [...new Set([...text.matchAll(/(Contribution\s+)?SKU\s*ID\s*:\s*(\d{1,40})/gi)]
    .filter(m=>!m[1]).map(m=>m[2]!) )];
}
function skuIds(cell:Element|undefined):string[] {
  return parseVisibleSellerSkuIds(content(cell));
}
export function parseVisibleSellerStatus(text:string):{status:string;substatus:string} {
  const status=text.match(/\b(?:Incomplete|Inactive|Active)\b/i)?.[0]??'';
  const substatus=hasReviewBlockedReason(text)?'Review blocked reason'
    :text.match(/\b(?:Product to be completed|In process|Under review|Pending review|Reviewing|Rejected)\b/i)?.[0]??'';
  return {status,substatus};
}
function statusParts(cell:Element|undefined):{status:string;substatus:string} {
  return parseVisibleSellerStatus(content(cell));
}
/** Only the Base Price cell matters. Temu's unaccepted price suggestion has
 * a second dollar amount and a visible 'Apply' control beside it. A plain
 * price pencil, another column's Apply button, or the product title are NOT
 * grounds for excluding the Seller product. */
export function hasPendingBasePriceApply(row:HTMLTableRowElement):boolean {
  const cell=basePriceCell(row);
  if(!cell)return false;
  // Exact leaf text survives Temu's concatenated textContent (e.g. $26.23Apply).
  // The label may live in a clickable DIV instead of an actual BUTTON.
  return exactElements(cell,'button,[role="button"],a,span,div','Apply').length>0;
}
/** Shared row presentation extractor; no Seller DOM changes. Initial Listing
 * uses it only for optional preview metadata, not for eligibility. */
export function recordFromRow(row:HTMLTableRowElement,goodsId:string,page:number,index:number):SellerOperationProduct {
  const product=productCell(row,goodsId);
  const base=basePriceCell(row);
  const status=statusParts(statusCell(row));
  const price=content(base).match(/\$\s*[\d,]+(?:\.\d{1,2})?/)?.[0]?.replace(/\s+/g,'')??'';
  const quantityCell=headerCell(row,/^Quantity options?\b/i);
  const quantityText=content(quantityCell);
  const quantity=quantityText.match(/^\s*([\d,]+)(?=\s|$)/)?.[1]?.trim()??'';
  return {goodsId,skuIds:skuIds(product),productTitle:firstProductTitle(product),category:categoryText(product),
    status:status.status,substatus:status.substatus,basePrice:price,priceApproved:hasApprovedBasePrice(row),
    priceOfferApply:hasPendingBasePriceApply(row),
    quantity,page,orderIndex:index};
}
/** Only navigation tabs and pagination are clicked; product fields are never written. */
export async function ensureSellerOperationsView(view:SellerProductsView,doc:Document=document):Promise<void> {
  const control=sellerProductsTabControl(view,doc);
  if(!control)throw new AppError('SELLER_NAV_NOT_FOUND',`Seller Products ${view} tab was not found.`);
  if(sellerProductsTabState(view,doc)==='active')return;
  const previous=rowSignature(doc);
  clickControl(control);
  await waitFor(()=>{
    if(sellerProductsTabState(view,doc)!=='active')return undefined;
    const rows=visibleTableRows(doc),total=sellerTotalRows(doc);
    const table=doc.querySelector('table');
    if(table&&isBusy(table))return undefined;
    const now=rowSignature(doc);
    return (rows.length>0 && (now!==previous || !previous)) || (rows.length===0 && total===0) ? true : undefined;
  },{timeoutMs:24_000,stableMs:650,code:'SELLER_NAV_UNVERIFIED',
    message:`Could not verify that Seller Products switched to ${view} and loaded its rows.`});
}
function assertView(view:SellerProductsView,doc:Document=document):void {
  if(sellerProductsTabState(view,doc)!=='active')
    throw new AppError('SELLER_VIEW_MISMATCH',`Seller Products is not verifiably on ${view}. The result was rejected.`);
}
function assertNoFilters(doc:Document):void {
  const search=productSearchInput(doc);
  if(search?.value.trim())throw new AppError('SELLER_FILTER_ACTIVE','Clear the product/SKU/Goods ID search before reading all Seller pages.');
  for(const input of doc.querySelectorAll<HTMLInputElement>('input[placeholder]')) {
    if(!isVisible(input))continue;
    if(/^(?:Retail price|Base price|Quantity)$/i.test(input.placeholder.trim()) && input.value.trim())
      throw new AppError('SELLER_FILTER_ACTIVE',`Clear the ${input.placeholder} filter before scanning.`);
  }
}
export async function prepareSellerOperationsRead(view:SellerProductsView):Promise<void> {
  await ensureSellerOperationsView(view);
  assertNoFilters(document);
  await waitFor(()=>{
    const rows=visibleTableRows(document),total=sellerTotalRows(document);
    const table=document.querySelector('table');
    return (!table||!isBusy(table))&&(rows.length>0||total===0) ? true : undefined;
  },{timeoutMs:24_000,stableMs:400,code:'SELLER_ROWS_NOT_READY',message:`Seller ${view} table did not finish loading.`});
  await firstPage(()=>rowSignature(document));
  assertView(view);
}
export function readSellerOperationsPage(view:SellerProductsView,doc:Document=document):SellerOperationPage {
  assertView(view,doc);
  assertNoFilters(doc);
  const rows=visibleTableRows(doc);
  const totalRows=sellerTotalRows(doc);
  if(!rows.length&&totalRows!==0)throw new AppError('SELLER_ROWS_NOT_READY','Seller rows are empty, but Temu has not confirmed an empty product list.');
  const identities=new SellerOperationIdentityGuard();
  const products=rows.map((row,index)=>{
    const id=rowGoodsId(row);
    if(!id)throw new AppError('SELLER_ID_MISSING','A Seller row has no readable Goods ID. The scan was stopped.');
    const product=recordFromRow(row,id,1,index);
    identities.add(product);
    return product;
  });
  const paging=paginationView(doc);
  return {products,pageSignature:products.map(sellerOperationRowSignature).join('|'),hasNext:paging.hasNext,
    paginationUncertain:paging.uncertain||(!paging.present && paging.totalRows===undefined),
    currentPage:paging.currentPage,totalRows};
}
export async function nextSellerOperationsPage(view:SellerProductsView,signature:string):Promise<boolean> {
  assertView(view);
  const paging=paginationView();
  if(!paging.hasNext)return false;
  await advancePage(()=>rowSignature(document),signature);
  assertView(view);
  return true;
}
export async function restoreSellerOperationsFirstPage(view:SellerProductsView):Promise<void> {
  assertView(view);
  await firstPage(()=>rowSignature(document));
}
