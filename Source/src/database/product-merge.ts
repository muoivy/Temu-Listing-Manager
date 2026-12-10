import type {SourceProduct} from '../shared/types';
import {cleanGalleryUrls} from '../product-capture/model';
import {validateImageUrl} from '../assets/paths';

export function galleryForProduct(product:SourceProduct):string[] {
  const all=cleanGalleryUrls(product.imageUrls??[]);
  if(product.imageUrl && !all.includes(product.imageUrl)) {
    try {validateImageUrl(product.imageUrl);all.push(product.imageUrl);}catch {/* Invalid legacy URL. */}
  }
  return all;
}
export function selectedGalleryForProduct(product:SourceProduct):string[] {
  const all=galleryForProduct(product);
  const chosen=product.imageSelection?.includedUrls;
  if(!chosen)return all;
  const included=new Set(chosen);
  return all.filter(url=>included.has(url));
}
/** Converge both collectors into one existing Product record; selections are
 * operator-owned, while the full gallery is additive and never loses images.
 * A later shop scan cannot reset a deliberately selected Main Image or Base.
 */
export function mergeProduct(existing:SourceProduct|undefined,incoming:SourceProduct):SourceProduct {
  if(!existing)return {...incoming,imageUrls:galleryForProduct(incoming)};
  const newerCapture=incoming.captureMethod==='product-detail';
  // For an older card-only scan (one thumbnail), the detailed gallery is
  // authoritative. Do not carry an unrelated/stale thumbnail into the 6 photos.
  const legacyCardOnly=newerCapture&&!existing.imageSelection&&!existing.captureMethod
    && galleryForProduct(existing).length<=1;
  const gallery=legacyCardOnly?[]:[...galleryForProduct(existing)];
  for(const url of galleryForProduct(incoming))if(!gallery.includes(url))gallery.push(url);
  const selected=existing.imageSelection;
  const main=selected?.mainUrl && gallery.includes(selected.mainUrl)
    ?selected.mainUrl
    :newerCapture?incoming.imageUrl:existing.imageUrl||incoming.imageUrl;
  const imageUrl=main&&gallery.includes(main)?main:gallery[0]??'';
  return {
    ...existing,
    ...incoming,
    // A detail capture is not a shop scan: it must not erase historical rank or sold data.
    scanId:newerCapture?existing.scanId:incoming.scanId,
    rank:newerCapture?existing.rank:incoming.rank,
    sold:newerCapture?existing.sold:incoming.sold,
    soldText:newerCapture?existing.soldText:incoming.soldText,
    scanMode:newerCapture?existing.scanMode:incoming.scanMode,
    scannedAt:newerCapture?existing.scannedAt:incoming.scannedAt,
    captureMethod:newerCapture?'product-detail':existing.captureMethod,
    capturedAt:newerCapture?incoming.capturedAt:existing.capturedAt,
    imageUrls:gallery,
    imageSelection:selected,
    imageUrl,
    pricing:existing.pricing,usedAt:existing.usedAt,targetGoodsId:existing.targetGoodsId
  };
}
export function withImageSelection(product:SourceProduct,includedUrls:unknown,mainUrl:unknown,now:string):SourceProduct {
  const gallery=galleryForProduct(product);
  if(!Array.isArray(includedUrls)||includedUrls.length>gallery.length||!includedUrls.every(x=>typeof x==='string'))
    throw new Error('Danh sách ảnh đã chọn không hợp lệ.');
  const chosen=new Set(includedUrls as string[]);
  const selected=gallery.filter(url=>chosen.has(url));
  if(selected.length===0||chosen.size!==selected.length)throw new Error('Cần giữ ít nhất một ảnh thuộc gallery sản phẩm.');
  if(typeof mainUrl!=='string'||!selected.includes(mainUrl))throw new Error('Main Image phải là một ảnh đang được chọn.');
  return {...product,imageUrl:mainUrl,imageSelection:{includedUrls:selected,mainUrl,updatedAt:now}};
}
