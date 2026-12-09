/**
 * Page-number pagination adapter for Temu Seller's client-side table.
 * No URL assumptions. Every navigation must be confirmed against the rendered
 * page number or a changed Goods ID signature before a snapshot is accepted.
 */
import {AppError} from '../shared/errors';
import {clickControl,isDisabled,isVisible,normalizeText,waitFor} from '../content/dom';

interface PageButton {number:number;control:HTMLElement;selected:boolean;}
export interface PaginationView {
  present:boolean;
  currentPage?:number;
  next?:HTMLElement;
  first?:HTMLElement;
  hasNext:boolean;
  uncertain:boolean;
  totalRows?:number;
  maxPageShown?:number;
}

const PAGE_ROOT='[class*="pagination" i], [data-testid*="pagination" i], nav[aria-label*="page" i]';
const PAGE_CONTROLS='button,a,[role="button"],li,[class*="pagination-item" i],[class*="pagination-next" i],[data-testid*="pagination" i]';
const PAGE_SELECTED=/(?:^|[-_\s])(?:active|selected|current)(?:$|[-_\s])/i;
const PAGE_NEXT=/(?:^|[-_\s])next(?:$|[-_\s])|next\s*page|page\s*next/i;
const PAGE_PREV=/(?:^|[-_\s])(?:prev|previous)(?:$|[-_\s])|previous\s*page|page\s*previous/i;
// The '25 each page' dropdown often contains a numeric button inside a class
// named pagination-options. It is not a page number.
const PAGE_SIZE=/(?:pagination[-_](?:options?|sizes?|page[-_]?size)|page[-_]?size|size[-_]?changer)/i;
function tokens(el:Element):string {
  return [typeof (el as HTMLElement).className==='string'?(el as HTMLElement).className:'',
    el.getAttribute('aria-label'),el.getAttribute('title'),el.getAttribute('data-testid'),el.getAttribute('data-label')]
    .filter(Boolean).join(' ');
}
function parentTo(el:HTMLElement,stop:Element):HTMLElement[] {
  const arr:HTMLElement[]=[];
  for(let cur:HTMLElement|null=el;cur;cur=cur.parentElement){arr.push(cur);if(cur===stop)break;}
  return arr;
}
function rgbOrange(value:string|undefined):boolean {
  const parts=(value??'').match(/rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/i);
  if(!parts)return false;
  const [r,g,b]=parts.slice(1).map(Number);
  return r!>=195 && g!>=48 && g!<=170 && b!<=85 && r!>=g!+65;
}
function pageIsSelected(el:HTMLElement,root:Element):boolean {
  for(const current of parentTo(el,root)) {
    if(current.getAttribute('aria-current')==='page' || current.getAttribute('aria-selected')==='true' || current.getAttribute('data-active')==='true')return true;
    if(PAGE_SELECTED.test(tokens(current)))return true;
    try {const s=current.ownerDocument.defaultView?.getComputedStyle(current);
      if(s && (rgbOrange(s.backgroundColor) || rgbOrange(s.borderColor)))return true;
    }catch{/* unstyled test documents */}
  }
  return false;
}
function clickable(el:HTMLElement,root:Element):HTMLElement {
  // In Temu/Ant Design pagination the click handler may be attached to the li
  // rather than the inner a/span. Prefer its page-specific list item.
  for(const parent of parentTo(el,root)) {
    if(parent.tagName==='LI' && /pagination/i.test(tokens(parent)))return parent;
    if(parent.tagName==='BUTTON'||parent.tagName==='A'||parent.getAttribute('role')==='button')return parent;
    if(/pagination-item/i.test(tokens(parent)))return parent;
  }
  return el;
}
function isPageSizeControl(el:HTMLElement,root:HTMLElement):boolean {
  return parentTo(el,root).some(node=>PAGE_SIZE.test(tokens(node)));
}
function hasPagerArrows(root:HTMLElement):boolean {
  return [...root.querySelectorAll<HTMLElement>('button,a,[role="button"],li,[class*="pagination-next" i],[class*="pagination-prev" i]')]
    .some(el=>PAGE_NEXT.test(tokens(el))||PAGE_PREV.test(tokens(el)));
}
function numberButtons(root:HTMLElement):PageButton[] {
  const found=new Map<number,PageButton>();
  const candidates=[root,...root.querySelectorAll<HTMLElement>(PAGE_CONTROLS)];
  for(const el of candidates){
    if(!isVisible(el)||isPageSizeControl(el,root))continue;
    const text=normalizeText(el.textContent);
    if(!/^\d{1,4}$/.test(text))continue;
    const number=Number(text);
    if(number<1)continue;
    const control=clickable(el,root);
    if(control===root && root.querySelectorAll('button,a,li').length>0)continue;
    const existing=found.get(number);
    if(!existing || (!existing.selected&&pageIsSelected(control,root)))found.set(number,{number,control,selected:pageIsSelected(control,root)});
  }
  return [...found.values()].sort((a,b)=>a.number-b.number);
}
function findRoot(doc:Document):HTMLElement|undefined {
  const candidates=[...doc.querySelectorAll<HTMLElement>(PAGE_ROOT)].filter(isVisible);
  // A standalone page-size selector is NOT a paginator. Temu hides page
  // navigation entirely when the total fits on one page (25 by default).
  // One numbered page is accepted only when actual Prev/Next controls exist.
  const possible=candidates.map(el=>({el,buttons:numberButtons(el)}))
    .filter(p=>p.buttons.length>=2 || (p.buttons.length===1&&hasPagerArrows(p.el)));
  possible.sort((a,b)=>a.buttons.length-b.buttons.length || depth(b.el)-depth(a.el));
  return possible[0]?.el;
}
function depth(el:Element):number {let n=0;for(let p=el.parentElement;p;p=p.parentElement)n++;return n;}
function nextArrow(root:HTMLElement,lastNumber?:HTMLElement):HTMLElement|undefined {
  // Prefer semantic next arrow (including class names on parent <li>).
  const candidates=[...root.querySelectorAll<HTMLElement>('button,a,[role="button"],li,[class*="pagination-next" i]')].filter(isVisible);
  const named=candidates.filter(el=>PAGE_NEXT.test(tokens(el)));
  const matching=named.filter(el=>!named.some(other=>other!==el&&el.contains(other)));
  if(matching.length===1)return clickable(matching[0]!,root);
  if(matching.length>1)return undefined;
  if(!lastNumber)return undefined;
  // Icon-only next button immediately after the last numeric page. It must
  // contain an icon and not have any numeric label, so page-size controls or
  // unrelated actions cannot be mistaken for the Next arrow.
  const descendants=[...root.querySelectorAll<HTMLElement>('button,a,[role="button"],li')].filter(isVisible);
  const lastIndex=descendants.findIndex(el=>el===lastNumber||el.contains(lastNumber));
  if(lastIndex<0)return undefined;
  const following=descendants.slice(lastIndex+1).filter(el=>
    !/^\d{1,4}$/.test(normalizeText(el.textContent)) &&
    Boolean(el.querySelector('svg,i,[class*="arrow" i]')||/[>›→]/.test(normalizeText(el.textContent))) &&
    !/\b(?:prev|previous|back)\b/i.test(tokens(el)));
  const candidatesAfter=following.filter(el=>!following.some(other=>other!==el&&el.contains(other)));
  return candidatesAfter.length===1?clickable(candidatesAfter[0]!,root):undefined;
}
/** The total count is independent of the page controls in Temu's table footer.
 * Inactive lists SKU rows (e.g. "8 SKU(s) in total"), while Incomplete may
 * label the same row count "N product(s) in total". Both are row totals; the
 * SKU count must not be mistaken for the number of distinct Goods IDs. */
export function sellerTotalRows(doc:Document):number|undefined {
  // innerText separates rendered footer columns; textContent may concatenate
  // adjacent elements, e.g. '8 SKU(s) in total25 each page'.
  const raw=normalizeText((doc.body as HTMLElement | null)?.innerText || doc.body?.textContent);
  const match=raw.match(/\b([\d,]+)\s*(?:(?:product|sku)\s*\(s\)|products?|skus?)\s*in\s*total(?![a-z])/i)
    ?? raw.match(/\btotal\s*:\s*([\d,]+)\s*(?:(?:product|sku)\s*\(s\)|products?|skus?)\b/i);
  if(!match)return undefined;
  const n=Number(match[1]!.replaceAll(',',''));
  return Number.isSafeInteger(n)&&n>=0?n:undefined;
}
export function paginationView(doc:Document=document):PaginationView {
  const totalRows=sellerTotalRows(doc),root=findRoot(doc);
  if(!root){return {present:false,hasNext:false,uncertain:false,totalRows};}
  const buttons=numberButtons(root),selected=buttons.filter(p=>p.selected);
  const currentPage=selected.length===1?selected[0]!.number:undefined;
  const maxPageShown=buttons.at(-1)?.number;
  const numericNext=currentPage!==undefined?buttons.find(p=>p.number===currentPage+1)?.control:undefined;
  const arrow=nextArrow(root,buttons.at(-1)?.control);
  // If the site explicitly presents a disabled Next button, it is the last page.
  // When the numbered pages are visible, the next number is safer than a
  // custom icon; otherwise use the semantic arrow.
  const next=numericNext??arrow;
  const hasNext=Boolean(next&&!isDisabled(next));
  const atKnownLast=currentPage!==undefined&&maxPageShown===currentPage;
  const uncertain=Boolean(selected.length>1||currentPage===undefined || (!next&&!atKnownLast));
  return {present:true,currentPage,next,first:buttons.find(p=>p.number===1)?.control,
    hasNext,uncertain,totalRows,maxPageShown};
}

export async function firstPage(signature:()=>string):Promise<void> {
  const view=paginationView();
  if(!view.present)return;
  if(view.currentPage===1)return;
  if(!view.first)throw new AppError('SELLER_FIRST_PAGE_UNKNOWN','Cannot find page 1. Set the Seller table to page 1 before scanning.');
  const previous=signature();clickControl(view.first);
  await waitFor(()=>{
    const current=paginationView();const after=signature();
    return current.currentPage===1 && Boolean(after) && after!==previous ? true : undefined;
  },{timeoutMs:20_000,stableMs:450,code:'SELLER_FIRST_PAGE_TIMEOUT',message:'Temu did not confirm returning to Seller page 1. Scan was not saved.'});
}
export async function advancePage(signature:()=>string,expectedSignature:string):Promise<void> {
  if(signature()!==expectedSignature)throw new AppError('SELLER_LIST_CHANGED','Seller rows changed before advancing. Scan again.');
  const state=paginationView();
  if(state.uncertain)throw new AppError('SELLER_PAGINATION_UNCERTAIN','Cannot verify Seller current page and Next control. Scan aborted.');
  if(!state.hasNext||!state.next)throw new AppError('SELLER_NEXT_UNAVAILABLE','No verified next page is available.');
  clickControl(state.next);
  await waitFor(()=>{
    const current=signature();const now=paginationView();
    return current&&current!==expectedSignature&&
      (state.currentPage===undefined||now.currentPage===state.currentPage+1||now.currentPage===undefined)?true:undefined;
  },{timeoutMs:20_000,stableMs:450,code:'SELLER_NEXT_TIMEOUT',message:'Next Seller page did not load. Snapshot was not saved.'});
}
