/**
 * Read-only carousel upload evidence. React can remount the first upload tile
 * after file assignment, so identify the Main preview by its ORIGINAL visual
 * bounds (captured before assignment), not by the next empty upload input.
 *
 * A preview image can be visually rendered while its wrapper is aria-hidden
 * for accessibility. ARIA visibility is not CSS visibility: use a deliberately
 * visual-only check for upload evidence, without changing the global
 * isVisible() semantics used for actionable controls elsewhere.
 */

export interface RectBounds {left:number;top:number;width:number;height:number;}

export function readRect(el:Element):RectBounds {
  const r=el.getBoundingClientRect();
  return {left:r.left,top:r.top,width:r.width,height:r.height};
}

export function isUploadVisual(element:Element):boolean {
  if(!element.isConnected) return false;
  const view=element.ownerDocument.defaultView;
  for(let node:Element|null=element;node;node=node.parentElement) {
    if(node.hasAttribute('hidden')) return false;
    const style=view?.getComputedStyle(node);
    if(style && (style.display==='none' || style.visibility==='hidden' || style.visibility==='collapse' || style.opacity==='0')) return false;
    // Do not reject aria-hidden: it suppresses accessibility exposure, but
    // can legitimately wrap a visible photo preview or a loading spinner.
  }
  return element.getClientRects().length>0;
}

function overlapArea(a:RectBounds,b:RectBounds):number {
  if(![a.left,a.top,a.width,a.height,b.left,b.top,b.width,b.height].every(Number.isFinite)) return 0;
  if(a.width<=0||a.height<=0||b.width<=0||b.height<=0) return 0;
  const w=Math.max(0,Math.min(a.left+a.width,b.left+b.width)-Math.max(a.left,b.left));
  const h=Math.max(0,Math.min(a.top+a.height,b.top+b.height)-Math.max(a.top,b.top));
  return w*h;
}

export function isPrimaryTileRect(candidate:RectBounds, primary:RectBounds):boolean {
  if(candidate.width<80 || candidate.height<80 || primary.width<100 || primary.height<100) return false;
  if(candidate.width<primary.width*0.50 || candidate.height<primary.height*0.50) return false;
  // Require substantial occupancy of the original large Main image tile.
  // A small icon or an adjacent tile is not proof of a Main image upload.
  return overlapArea(candidate,primary)>=primary.width*primary.height*0.40;
}

/** Only a decoded, visibly rendered preview in the FIRST tile counts. */
export function mainImagePreview(modal:HTMLElement,primary:RectBounds):HTMLImageElement|undefined {
  return [...modal.querySelectorAll<HTMLImageElement>('img[src]')].find(image=>
    isUploadVisual(image) && image.complete && image.naturalWidth>0 && image.naturalHeight>0 &&
    isPrimaryTileRect(readRect(image),primary)
  );
}

const BUSY_SELECTOR='[aria-busy="true"], [data-testid="beast-core-spin-mask"], [data-testid="beast-core-spin-spinner"], [class*="UPD_uploading"]';

/**
 * A carousel dialog has multiple independently updating tiles. A spinner in
 * another (empty) tile is NOT evidence the Main image is still uploading.
 * A spinner or blocking overlay overlapping the first tile IS a blocker.
 */
export function isMainImageUploadBusy(modal:HTMLElement,primary:RectBounds):boolean {
  const busyNodes:Element[]=[
    ...(modal.matches(BUSY_SELECTOR)?[modal]:[]),
    ...modal.querySelectorAll(BUSY_SELECTOR)
  ];
  return busyNodes.some(node=>isUploadVisual(node) && overlapArea(readRect(node),primary)>0);
}

export function imagePreviewDiagnostic(modal:HTMLElement,primary:RectBounds):string {
  const images=[...modal.querySelectorAll<HTMLImageElement>('img[src]')];
  const decoded=images.filter(img=>isUploadVisual(img) && img.complete && img.naturalWidth>0 && img.naturalHeight>0);
  const primaryMatches=decoded.filter(img=>isPrimaryTileRect(readRect(img),primary));
  const types=primaryMatches.map(img=>{try{return new URL(img.currentSrc||img.src,'https://seller.temu.com/').protocol.replace(':','');}catch{return 'unknown';}});
  return `Decoded images in dialog: ${decoded.length}; Main tile matches: ${primaryMatches.length}; image URL types: ${types.join(', ') || 'none'}; Main tile busy: ${isMainImageUploadBusy(modal,primary)}.`;
}
