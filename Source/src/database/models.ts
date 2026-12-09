import {AppError} from '../shared/errors';
import {normalizeTemuProductImageUrl} from '../assets/paths';
import type {SourceProduct,ScanSession} from '../shared/types';
import {ACTIVE_SCAN_MODE,sortScannedRows} from '../scanner/scan-mode';
export interface ScanPayload {
  scanId?:unknown;mallId?:unknown;shopName?:unknown;pageUrl?:unknown;capturedAt?:unknown;
  products?:unknown;seeMoreClicks?:unknown;sortMode?:unknown;
  scanComplete?:unknown;scanWarning?:unknown;
}
export function isTemuShopUrl(value:string):boolean {
  try {const u=new URL(value);return u.protocol==='https:' && (u.hostname==='temu.com'||u.hostname.endsWith('.temu.com')) && (u.pathname.endsWith('/mall.html')||/-m-\d+\.html$/i.test(u.pathname)||u.searchParams.has('mall_id'));}catch{return false;}
}
export function pageMallId(value:string):string {
  try{const u=new URL(value);return u.searchParams.get('mall_id')||u.pathname.match(/-m-(\d+)\.html/i)?.[1]||'';}catch{return '';}
}
const trim=(input:unknown,max=500)=>String(input??'').replace(/\s+/g,' ').trim().slice(0,max);
/** Validate the USD price text supplied by the public product-card scanner.
 * Never infer a price from another part of the card (e.g. market price).
 */
export function normalizeVisiblePrice(input:unknown):{price:number|null;priceText:string} {
  const priceText=trim(input,60);
  if(!/^\$\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/.test(priceText))return {price:null,priceText:''};
  const price=Number(priceText.replace(/[$,\s]/g,''));
  return Number.isFinite(price)&&price>=0?{price,priceText}:{price:null,priceText:''};
}
const https=(input:unknown):string=>{
  try{const u=new URL(String(input));return u.protocol==='https:'?u.href:'';}catch{return '';}
};
export function normalizeScan(raw:ScanPayload,senderUrl:string):{session:ScanSession;products:SourceProduct[]} {
  if(!isTemuShopUrl(senderUrl))throw new AppError('SCAN_ORIGIN_INVALID','Scan results must come from a Temu shop tab.');
  const mallId=trim(raw.mallId,40);if(!/^\d{1,40}$/.test(mallId)||pageMallId(senderUrl)!==mallId) throw new AppError('SCAN_MALL_MISMATCH','The scan does not belong to the current Temu shop tab.');
  if(raw.sortMode!==ACTIVE_SCAN_MODE)throw new AppError('SCAN_MODE_INVALID','Expected an All items research scan.');
  const results=Array.isArray(raw.products)?raw.products:[];
  if(results.length>15000)throw new AppError('SCAN_TOO_LARGE','Scan contains too many products.');
  const scanId=typeof raw.scanId==='string'&&/^[0-9a-z-]{20,64}$/i.test(raw.scanId)?raw.scanId:crypto.randomUUID();
  const capturedAt=typeof raw.capturedAt==='string'&&Number.isFinite(Date.parse(raw.capturedAt))?raw.capturedAt:new Date().toISOString();
  const shopName=trim(raw.shopName,150)||`Mall ${mallId}`;
  const products:SourceProduct[]=[];const keys=new Set<string>();
  for(const row of results) {
    if(!row||typeof row!=='object')continue;
    const p=row as Record<string,unknown>;
    const sourceGoodsId=trim(p.goodsId,40);const sold=Number(p.sold);
    if(!/^\d{1,40}$/.test(sourceGoodsId)||!Number.isFinite(sold)||sold<0)continue;
    const title=trim(p.title,2000);const productUrl=https(p.productUrl);
    const extractedImageUrl=https(p.imageUrl);
    let imageUrl=extractedImageUrl;
    if(extractedImageUrl) {
      try {imageUrl=normalizeTemuProductImageUrl(extractedImageUrl);} catch {imageUrl='';}
    }
    if(!title||!productUrl||!/(^|\.)temu\.com$/i.test(new URL(productUrl).hostname))continue;
    const key=`${mallId}:${sourceGoodsId}`;if(keys.has(key))continue;keys.add(key);
    const {price,priceText}=normalizeVisiblePrice(p.priceText);
    products.push({key,mallId,sourceGoodsId,shopName,scanId,rank:Number(p.rank)||0,sold,soldText:trim(p.soldText,60),title,imageUrl,price,priceText,productUrl,scannedAt:capturedAt,scanMode:ACTIVE_SCAN_MODE});
  }
  const ordered=sortScannedRows(products);
  ordered.forEach((p,i)=>{p.rank=i+1;});
  if(!ordered.length)throw new AppError('NO_PRODUCTS','No shop products were found.');
  const complete=raw.scanComplete!==false;
  const warning=complete?'':trim(raw.scanWarning,500)||'See more did not finish; these scan results may be incomplete.';
  return {session:{scanId,mallId,shopName,pageUrl:senderUrl,capturedAt,scanMode:ACTIVE_SCAN_MODE,productsCount:ordered.length,productsWithSold:ordered.filter(p=>p.sold>0).length,seeMoreClicks:Math.max(0,Math.min(1000,Number(raw.seeMoreClicks)||0)),complete,warning},products:ordered};
}
export function validateSelectionOrder(products:SourceProduct[]):SourceProduct[] {
  if(new Set(products.map(p=>p.key)).size!==products.length)throw new AppError('DUPLICATE_SOURCE','Duplicate products were selected.');
  if(new Set(products.map(p=>p.mallId)).size>1)throw new AppError('MULTIPLE_SHOPS','Select products from one competitor shop at a time.');
  return [...products]; // Dashboard sends a frozen priority order for this batch.
}
