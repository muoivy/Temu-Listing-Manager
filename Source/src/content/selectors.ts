import { AppError } from '../shared/errors';
import { clickControl, exactElements, isDisabled, isVisible, normalizeText, unique } from './dom';

export const FORM_SELECTOR='#publish-form-wrapper';
export const CAROUSEL_ID='goodsBasic.goodsGallery.goodsCarouselImage';
export const FORM_NAMES=['Product description','Product details','Variations','Offer','Safety and compliance'] as const;

export function formRoot(doc: Document = document): HTMLFormElement {
  return unique([...doc.querySelectorAll<HTMLFormElement>(FORM_SELECTOR)].filter(isVisible),'FORM_NOT_READY','visible product form');
}

export function detectFormTab(doc: Document = document): number | undefined {
  const roots=[...doc.querySelectorAll(FORM_SELECTOR)].filter(isVisible);
  if(roots.length!==1) return undefined;
  const headings=[...roots[0]!.querySelectorAll('h2')].filter(isVisible).map(el=>normalizeText(el.textContent));
  const matches=FORM_NAMES.flatMap((name,index)=>headings.includes(name)?[index+1]:[]);
  return matches.length===1?matches[0]:undefined;
}

export function productNameInput(doc: Document = document): HTMLInputElement {
  const inputs=[...doc.querySelectorAll<HTMLInputElement>('[id="goodsBasic.goodsName"] input[data-testid="beast-core-input-htmlInput"]')].filter(isVisible);
  return unique(inputs,'PRODUCT_NAME_NOT_FOUND','Product name input');
}

/** Temu sometimes renders the Brand form item without id="brand". Locate the
 * explicit no-brand option in the visible editor form instead of relying on a
 * generated field ID or a checkbox's position. Never choose "Fill in later". */
export interface NoBrandCheckboxControl {
  control: HTMLElement;
  input?: HTMLInputElement;
  checked: () => boolean;
}

const NO_BRAND_LABEL='This product does not have a brand';

function linkedCheckbox(label: HTMLLabelElement, doc: Document): HTMLInputElement | undefined {
  const nested=label.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if(nested) return nested;
  const referenced=label.htmlFor ? doc.getElementById(label.htmlFor) : null;
  return referenced?.matches('input[type="checkbox"]') ? referenced as HTMLInputElement : undefined;
}

function brandControlForText(text: HTMLElement, root: HTMLElement, doc: Document): NoBrandCheckboxControl | undefined {
  const label=text.closest<HTMLLabelElement>('label');
  const direct=label ? linkedCheckbox(label,doc) : undefined;
  const role=text.closest<HTMLElement>('[role="checkbox"], [data-testid="beast-core-checkbox"]');
  let control:HTMLElement|undefined;
  let input:HTMLInputElement|undefined;

  if(label && (direct || label.getAttribute('role')==='checkbox' || label.hasAttribute('data-checked'))) {
    control=label;
    input=direct;
  } else if(role) {
    control=role;
    input=role.querySelector<HTMLInputElement>('input[type="checkbox"]') ?? undefined;
  } else {
    // Some builds place the label text next to an input rather than inside a
    // <label>. Only consider an ancestor containing exactly ONE checkbox.
    for(let ancestor=text.parentElement;ancestor && ancestor!==root;ancestor=ancestor.parentElement) {
      const inputs=[...ancestor.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
      const roles=[...ancestor.querySelectorAll<HTMLElement>('[role="checkbox"]')];
      if(roles.length===1 && inputs.every(item=>roles[0]!.contains(item))) {
        control=roles[0];input=inputs[0];break;
      }
      if(inputs.length===1 && roles.length===0) {
        control=inputs[0];input=inputs[0];break;
      }
    }
  }
  if(!control) return undefined;
  const target=control;
  const targetInput=input;
  return {control:target,input:targetInput,checked:()=>Boolean(targetInput?.checked || target.getAttribute('data-checked')==='true' || target.getAttribute('aria-checked')==='true' || target.querySelector('[role="checkbox"][aria-checked="true"], [data-checked="true"]'))};
}

export function noBrandCheckbox(doc: Document = document): NoBrandCheckboxControl {
  const root=formRoot(doc);
  const phrase=(value:string|null|undefined)=>normalizeText(value).toLowerCase()===NO_BRAND_LABEL.toLowerCase();
  const matching=[...root.querySelectorAll<HTMLElement>('label,span,div,[role="checkbox"]')]
    .filter(el=>isVisible(el) && phrase(el.textContent));
  // React may wrap the exact same text in a label + nested span. Use the
  // innermost text, then resolve its associated checkbox.
  const leaves=matching.filter(el=>!matching.some(child=>child!==el && el.contains(child)));
  const controls=new Map<HTMLElement,NoBrandCheckboxControl>();
  for(const el of leaves) {
    const found=brandControlForText(el,root,doc);
    if(found) controls.set(found.control,found);
  }
  if(controls.size===0) throw new AppError('NO_BRAND_NOT_FOUND','The "This product does not have a brand" checkbox is not ready.','Temu may still be loading the Brand field.');
  return unique([...controls.values()],'NO_BRAND_AMBIGUOUS','visible no-brand checkbox');
}

/** Visible labels are clicked normally; hidden native inputs are clicked only
 * when that uniquely identified input belongs to the exact no-brand option. */
export function clickNoBrandCheckbox(checkbox:NoBrandCheckboxControl):void {
  if(checkbox.control.matches('input[type="checkbox"]')) {
    if(isDisabled(checkbox.control)) throw new AppError('NO_BRAND_DISABLED','Temu disabled the no-brand checkbox.');
    checkbox.control.click();
  } else clickControl(checkbox.control);
}

export function carouselField(doc: Document = document): HTMLElement {
  const field=doc.getElementById(CAROUSEL_ID);
  if(!field || !isVisible(field)) throw new AppError('CAROUSEL_FIELD_NOT_FOUND','The Product carousel images field was not found.');
  return field;
}

export function carouselCount(doc: Document = document): number | undefined {
  const field=doc.getElementById(CAROUSEL_ID);
  // textContent concatenates adjacent block elements; the label can directly
  // precede "0 Images" without a word boundary.
  const match=normalizeText(field?.textContent).match(/(\d+)\s*Images?\b/i);
  return match ? Number(match[1]) : undefined;
}

export function carouselLauncher(doc: Document = document): HTMLElement {
  const field=carouselField(doc);
  const known=[...field.querySelectorAll<HTMLElement>('[class*="goods_carousel_imgsPopBtn"]')].filter(isVisible);
  return unique(known,'CAROUSEL_LAUNCHER_NOT_FOUND','carousel image launcher');
}

export function carouselModal(doc: Document = document): HTMLElement | undefined {
  const candidates=[...doc.querySelectorAll<HTMLElement>('[data-testid="beast-core-modal"], [role="dialog"]')].filter(el=>isVisible(el) && [...el.querySelectorAll('div,h2,h3')].some(child=>normalizeText(child.textContent)==='Upload carousel images'));
  // Some implementations add role=dialog to an inner node. Keep the outermost
  // matching dialog so the upload area and its own Save button share one scope.
  const outer=candidates.filter(el=>!candidates.some(other=>other!==el && other.contains(el)));
  if(outer.length>1) throw new AppError('MULTIPLE_IMAGE_MODALS','More than one carousel upload dialog is visible.');
  return outer[0];
}

export function mainImageInput(modal: HTMLElement): HTMLInputElement {
  const labels=exactElements(modal,'div,span','Main image').filter(el=>![...el.children].some(child=>normalizeText(child.textContent)==='Main image'));
  const uploads=labels.map(label=>label.closest<HTMLElement>('[data-testid="beast-core-upload"]')).filter((el): el is HTMLElement=>Boolean(el));
  const uniqueUploads=[...new Set(uploads)];
  const upload=unique(uniqueUploads,'MAIN_IMAGE_INPUT_NOT_FOUND','Main image upload area');
  const directInputs=[...upload.children].filter(el=>el.matches('input[type="file"]')) as HTMLInputElement[];
  const input=unique(directInputs,'MAIN_IMAGE_INPUT_NOT_FOUND','Main image file input');
  if(isDisabled(input)) throw new AppError('MAIN_IMAGE_DISABLED','The Main image upload input is disabled.');
  return input;
}

export function mainImageSlot(input: HTMLInputElement): HTMLElement {
  const slot=input.closest<HTMLElement>('[class*="uploadWrapper-"]');
  if(!slot) throw new AppError('MAIN_IMAGE_SLOT_NOT_FOUND','The Main image slot could not be identified.');
  return slot;
}

export function rowGoodsId(row: Element): string | undefined {
  // Do not rely on row.innerText/layout or block-element whitespace. Temu puts
  // the numeric value in a nested span and the next metadata label can be
  // concatenated immediately after it by textContent.
  const elements=[row,...row.querySelectorAll('td,div,span')];
  const labels=elements.filter(el=>/^Goods\s*ID\s*:/i.test(normalizeText([...el.childNodes].filter(node=>node.nodeType===3).map(node=>node.textContent).join(' '))));
  const ids=labels.map(el=>normalizeText(el.textContent).match(/^Goods\s*ID\s*:\s*(\d+)/i)?.[1]).filter((id):id is string=>Boolean(id));
  const distinct=[...new Set(ids)];
  return distinct.length===1?distinct[0]:undefined;
}

export function findListingRow(goodsId: string, doc: Document = document): HTMLTableRowElement | undefined {
  const rows=[...doc.querySelectorAll<HTMLTableRowElement>('tr[data-testid="beast-core-table-body-tr"], tbody tr')].filter(row=>isVisible(row) && rowGoodsId(row)===goodsId);
  if(rows.length>1) throw new AppError('AMBIGUOUS_LISTING','More than one visible row matches this Goods ID.',goodsId);
  return rows[0];
}

function headerCell(row: HTMLTableRowElement, prefix: RegExp): HTMLTableCellElement | undefined {
  const table=row.closest('table');
  if(!table) return undefined;
  const headers=[...table.querySelectorAll<HTMLTableCellElement>('thead tr:last-child th, thead tr:last-child td')];
  let index=0;
  for(const header of headers) {
    if(prefix.test(normalizeText(header.textContent))) return row.cells[index];
    index+=header.colSpan || 1;
  }
  return undefined;
}

export function statusCell(row: HTMLTableRowElement): HTMLTableCellElement | undefined {
  return headerCell(row,/^Status\b/i) ?? row.querySelector<HTMLElement>('[class*="statusTagWrapper-"]')?.closest('td') ?? undefined;
}

export function basePriceCell(row: HTMLTableRowElement): HTMLTableCellElement | undefined {
  return headerCell(row,/^Base price\b/i) ?? row.querySelector<HTMLElement>('[class*="supplyPrice-"]')?.closest('td') ?? undefined;
}

export function hasApprovedBasePrice(row: HTMLTableRowElement): boolean {
  const cell=basePriceCell(row);
  if(!cell) return false; // Only the green check is required, not the numeric price text.
  return [...cell.querySelectorAll('svg')].filter(isVisible).some(svg=>{
    const fill=(svg.getAttribute('fill') ?? '').trim().toLowerCase();
    const computed=svg.ownerDocument.defaultView?.getComputedStyle(svg).fill?.replace(/\s+/g,'');
    return (fill==='#0a8800' || computed==='rgb(10,136,0)') && svg.querySelector('path')!==null;
  });
}

export function hasRequiredStatus(row:HTMLTableRowElement):boolean {
  const cell=statusCell(row);
  return Boolean(cell && exactElements(cell,'div,span','Product to be completed').length>0);
}

/** In some Seller shops the initial bait item has a numeric Base price but no
 * green icon. The Incomplete row's own enabled Edit action supplies independent
 * evidence that the item can enter the initial listing editor. This fallback is
 * ONLY for Initial Listing: Inactive price updates still require the green tick.
 * A visible Edit link is a candidate signal, never proof that Submit will work;
 * the editor must still validate its Goods ID and the actual form. */
export function initialListingPriceEvidence(row:HTMLTableRowElement):'green-check'|'edit-action'|undefined {
  if(!hasRequiredStatus(row))return undefined;
  const status=statusCell(row);
  const main=status?.querySelector?.<HTMLElement>('[class*="mainStatusSpan-"]');
  if(main && normalizeText(main.textContent)!=='Incomplete')return undefined;
  if(/\b(?:In process|Under review|Pending review|Reviewing|Rejected)\b/i.test(normalizeText(status?.textContent)))return undefined;
  if(hasApprovedBasePrice(row))return 'green-check';
  const base=basePriceCell(row);
  if(!base)return undefined;
  // Exactly one normal, positive USD Base amount; no unfilled/pending price.
  const text=normalizeText(base.textContent);
  if(!/^\$\s*[\d,]+(?:\.\d{1,2})?$/.test(text))return undefined;
  const value=Number(text.replace(/[$,\s]/g,''));
  if(!Number.isFinite(value)||value<=0)return undefined;
  // Do not accidentally accept a price/stock/delivery pencil: the Edit label
  // must be in the final Actions table cell of THIS Goods ID row.
  const actions=row.cells?.[row.cells.length-1];
  if(!actions)return undefined;
  const edits=[...actions.querySelectorAll<HTMLElement>('button,[role="button"],a,[class*="firstBtn-"]')]
    .filter(el=>isVisible(el)&&!isDisabled(el)&&normalizeText(el.textContent)==='Edit');
  return edits.length===1?'edit-action':undefined;
}
export function isEligibleRow(row:HTMLTableRowElement):boolean {
  return initialListingPriceEvidence(row)!==undefined;
}

export function approvedListingStatus(row: HTMLTableRowElement): string | undefined {
  const cell=statusCell(row);
  if(!cell || !isVisible(cell)) return undefined;
  const mainElement=cell.querySelector('[class*="mainStatusSpan-"]');
  const main=mainElement && isVisible(mainElement)?normalizeText(mainElement.textContent):'';
  // Temu can keep the main status "Incomplete" after accepting Submit and
  // change only its substatus to "In process". This is submission evidence,
  // not a claim that the listing has already been approved or published.
  const accepted=/^(?:Active|Under review|Pending review|In review|Reviewing|Submitted for review|In process)$/i;
  if(accepted.test(main)) return main;
  // Do not scan the entire row: product names and sidebar help may contain
  // these words. Only exact short labels inside the Status column count.
  const labels=[...cell.querySelectorAll('span,div')].filter(isVisible).map(el=>normalizeText(el.textContent)).filter(text=>accepted.test(text));
  return labels[0];
}

export function incompleteTab(doc: Document = document): HTMLElement | undefined {
  const candidates=exactElements(doc,'[role="tab"], [data-testid*="tab"], button, a, span, div','Incomplete').filter(el=>!el.closest('table, [data-testid="beast-core-table-body-tr"], #publish-form-wrapper'));
  const leaf=candidates.filter(el=>!candidates.some(other=>other!==el && el.contains(other)));
  if(leaf.length>1) throw new AppError('INCOMPLETE_TAB_AMBIGUOUS','Cannot identify the Incomplete navigation tab.');
  return leaf[0]?.closest<HTMLElement>('[role="tab"],button,a,[data-testid="beast-core-tabs-tab"]') ?? leaf[0];
}

export function productSearchInput(doc: Document = document): HTMLInputElement | undefined {
  const matches=[...doc.querySelectorAll<HTMLInputElement>('input[placeholder]')].filter(input=>isVisible(input) && /search product name.*(?:sku|goods\s*id)/i.test(input.placeholder));
  if(matches.length>1) throw new AppError('SEARCH_INPUT_AMBIGUOUS','More than one product search field was found.');
  return matches[0];
}
