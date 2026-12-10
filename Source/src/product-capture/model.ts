import {AppError} from '../shared/errors';
import {normalizeVisiblePrice} from '../database/models';
import {normalizeTemuProductImageUrl} from '../assets/paths';
import type {SourceProduct} from '../shared/types';

export interface CapturedPageFields {
  pageUrl:unknown;goodsId:unknown;mallId:unknown;mallName:unknown;
  title:unknown;priceText:unknown;
  gallery:unknown;
}
const text=(value:unknown,length:number)=>String(value??'').replace(/\s+/g,' ').trim().slice(0,length);
const digits=(value:unknown)=>text(value,42);
export function detailGoodsId(url:string):string {
  try {
    const parsed=new URL(url);
    if(parsed.protocol!=='https:'||!['temu.com','www.temu.com'].includes(parsed.hostname))return '';
    return parsed.pathname.match(/-g-(\d{1,40})\.html$/i)?.[1]??'';
  }catch {return '';}
}
export function isTemuDetailPage(url:string):boolean{return Boolean(detailGoodsId(url));}
export function cleanGalleryUrls(input:unknown):string[] {
  if(!Array.isArray(input))return [];
  const result:string[]=[];
  for(const value of input.slice(0,120)) {
    if(typeof value!=='string'||value.length>3000)continue;
    try {
      const normalized=normalizeTemuProductImageUrl(value);
      const host=new URL(normalized).hostname.toLowerCase();
      // Image data is provided by the public Temu page; do not permit arbitrary hosts.
      if(!/^(?:img(?:-\d+|-eu(?:-\d+)?)?\.kwcdn\.com|img(?:-eu)?\.temucdn\.com)$/.test(host))continue;
      if(!result.includes(normalized))result.push(normalized);
      if(result.length>=60)break;
    }catch {/* Ignore invalid or non-raster content. */}
  }
  return result;
}
export function normalizeProductCapture(fields:CapturedPageFields,realTabUrl:string,now=new Date().toISOString()):SourceProduct {
  const goodsId=detailGoodsId(realTabUrl);
  if(!goodsId || detailGoodsId(text(fields.pageUrl,2048))!==goodsId)
    throw new AppError('CAPTURE_PAGE_MISMATCH','Tab hiện tại không còn là trang chi tiết sản phẩm đã đọc. Hãy tải lại trang và Get lần nữa.');
  if(digits(fields.goodsId)!==goodsId)
    throw new AppError('CAPTURE_GOODS_MISMATCH','Goods ID của trang và dữ liệu sản phẩm không khớp. Không lưu để tránh lấy nhầm sản phẩm.');
  const mallId=digits(fields.mallId);
  if(!/^\d{1,40}$/.test(mallId))throw new AppError('CAPTURE_MALL_MISSING','Không tìm thấy Mall ID đáng tin cậy trên trang sản phẩm.');
  const shopName=text(fields.mallName,150);
  if(!shopName)throw new AppError('CAPTURE_SHOP_MISSING','Không tìm thấy tên shop bán sản phẩm.');
  const title=text(fields.title,2000);
  if(!title)throw new AppError('CAPTURE_TITLE_MISSING','Chưa đọc được tên sản phẩm.');
  const {price,priceText}=normalizeVisiblePrice(fields.priceText);
  if(price===null)throw new AppError('CAPTURE_PRICE_MISSING','Chưa đọc được giá USD hợp lệ từ sản phẩm. Hãy kiểm tra biến thể và tải lại trang.');
  const imageUrls=cleanGalleryUrls(fields.gallery);
  if(!imageUrls.length)throw new AppError('CAPTURE_GALLERY_EMPTY','Không tìm thấy hình ảnh chính thuộc gallery sản phẩm.');
  const productUrl=new URL(realTabUrl);productUrl.search='';productUrl.hash='';
  return {
    key:`${mallId}:${goodsId}`,mallId,sourceGoodsId:goodsId,shopName,
    scanId:`capture-${crypto.randomUUID()}`,rank:0,sold:0,soldText:'',
    title,imageUrl:imageUrls[0]!,imageUrls,
    price,priceText,productUrl:productUrl.href,scannedAt:now,
    captureMethod:'product-detail',capturedAt:now
  };
}
