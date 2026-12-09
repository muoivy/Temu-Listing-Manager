import {exactElements, isVisible, normalizeText} from '../content/dom';
import {incompleteTab} from '../content/selectors';

export type SellerTabState = 'active' | 'inactive' | 'unknown';
const NAV_LABELS=['All','Active','Inactive','Incomplete','Draft','Deleted'] as const;
const TAB_LABEL_SELECTOR='[role="tab"], [data-testid*="tab"], button, a, span, div';
const SELECTED_TOKEN=/(?:^|[-_\s])(?:is[-_])?(?:active|selected|current)(?:$|[-_\s])/i;

function labelFor(text:string,doc:Document):HTMLElement|undefined {
  const found=exactElements<HTMLElement>(doc,TAB_LABEL_SELECTOR,text).filter(el=>
    !el.closest('table, [data-testid="beast-core-table-body-tr"], #publish-form-wrapper'));
  // A label can have nested wrappers with the same text. Use the leaf whose
  // computed text color and underline are actually rendered by the browser.
  return found.find(el=>!found.some(other=>other!==el&&el.contains(other)));
}
function ancestors(node:HTMLElement):HTMLElement[] {
  const result:HTMLElement[]=[];
  for(let current:HTMLElement|null=node;current&&result.length<6;current=current.parentElement) {
    const contents=normalizeText(current.textContent);
    // Never interpret a CSS class on the entire navigation strip as an active
    // class belonging to the individual tab.
    if(NAV_LABELS.filter(word=>new RegExp(`(?:^|\\s)${word}(?:\\s|$)`,'i').test(contents)).length>1) break;
    result.push(current);
  }
  return result;
}
function explicitState(node:HTMLElement):SellerTabState|undefined {
  for(const el of ancestors(node)) {
    if(el.getAttribute('aria-selected')==='true' || el.getAttribute('data-active')==='true' || el.getAttribute('data-selected')==='true' || el.getAttribute('data-state')==='active' ||
       ['page','step','true'].includes(el.getAttribute('aria-current')??'') || SELECTED_TOKEN.test(typeof el.className==='string'?el.className:''))return 'active';
    if(el.getAttribute('aria-selected')==='false' || el.getAttribute('data-active')==='false' || el.getAttribute('data-selected')==='false' || el.getAttribute('data-state')==='inactive')return 'inactive';
  }
  return undefined;
}
function rgbLuma(raw:string|undefined):number|undefined {
  const match=(raw??'').match(/rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/i);
  if(!match)return undefined;
  return 0.2126*Number(match[1])+0.7152*Number(match[2])+0.0722*Number(match[3]);
}
function styleFor(node:Element,pseudo?:string):CSSStyleDeclaration|undefined {
  try{return node.ownerDocument.defaultView?.getComputedStyle(node,pseudo??null)??undefined;}catch{return undefined;}
}
function underline(node:HTMLElement):boolean {
  for(const el of ancestors(node)) {
    const normal=styleFor(el);
    if(normal && parseFloat(normal.borderBottomWidth)>=2 && normal.borderBottomStyle!=='none' && normal.borderBottomColor!=='transparent')return true;
    for(const kind of ['::after','::before']) {
      const pseudo=styleFor(el,kind);
      if(!pseudo || ['none','normal'].includes(pseudo.content) || pseudo.display==='none')continue;
      const width=parseFloat(pseudo.width),height=parseFloat(pseudo.height);
      const bg=pseudo.backgroundColor;
      if(width>=8 && height>=2 && height<=10 && bg && !['transparent','rgba(0, 0, 0, 0)'].includes(bg))return true;
    }
  }
  return false;
}
function siblings(label:HTMLElement,doc:Document,selectedLabel:string):HTMLElement[] {
  const rect=label.getBoundingClientRect();const center=rect.top+rect.height/2;
  return NAV_LABELS.filter(word=>word!==selectedLabel).flatMap(word=>{
    const el=labelFor(word,doc);
    if(!el)return [];
    const other=el.getBoundingClientRect();
    return Math.abs(other.top+other.height/2-center)<24 ? [el] : [];
  });
}
/**
 * Temu can mark the selected Products tab using a CSS underline and dark text
 * without aria-selected, data-active, or a literal `active` class. Never infer
 * selection from the mere presence of the word "Incomplete" in the page.
 */
/** Detect the active Products navigation item without relying on URL changes.
 * The original Incomplete logic remains the same; All shares the same robust
 * underline/class/color checks. Never treat a visible label as selected. */
export function sellerProductsTabState(tabName:'All'|'Incomplete'|'Inactive',doc:Document=document):SellerTabState {
  const label=labelFor(tabName,doc);
  const control=tabName==='Incomplete'?incompleteTab(doc):label;
  if(!label || !control || !isVisible(control))return 'unknown';
  const selected=explicitState(label);
  if(selected==='active')return 'active';
  const peers=siblings(label,doc,tabName);
  if(peers.some(peer=>explicitState(peer)==='active'))return 'inactive';
  const targetUnderlined=underline(label);
  const peerUnderlined=peers.filter(underline);
  if(targetUnderlined&&peerUnderlined.length===0)return 'active';
  if(!targetUnderlined&&peerUnderlined.length===1)return 'inactive';
  const targetLuma=rgbLuma(styleFor(label)?.color);
  const peerColors=peers.map(peer=>rgbLuma(styleFor(peer)?.color)).filter((x):x is number=>x!==undefined);
  if(targetLuma!==undefined&&peerColors.length>=3){
    const darkerThan=peerColors.filter(value=>value-targetLuma>=32).length;
    if(darkerThan>=3 && peerColors.every(value=>value>targetLuma+20))return 'active';
    const brighterThan=peerColors.filter(value=>targetLuma-value>=32).length;
    if(brighterThan===1 && peerColors.every(value=>value>=targetLuma-10 || targetLuma-value>=32))return 'inactive';
  }
  if(selected==='inactive')return 'inactive';
  return 'unknown';
}
export function sellerIncompleteState(doc:Document=document):SellerTabState {
  return sellerProductsTabState('Incomplete',doc);
}
export function sellerProductsTabControl(tabName:'All'|'Incomplete'|'Inactive',doc:Document=document):HTMLElement|undefined {
  if(tabName==='Incomplete')return incompleteTab(doc);
  const label=labelFor(tabName,doc);
  return label?.closest<HTMLElement>('[role="tab"],button,a,[data-testid="beast-core-tabs-tab"]') ?? label;
}
