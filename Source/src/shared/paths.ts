import { AppError } from './errors';
import { TEMU_ORIGIN } from './config';
export function productUrl(goodsId: string): string {
  if (!/^\d+$/.test(goodsId)) throw new AppError('INVALID_GOODS_ID','Goods ID must contain digits only.');
  const url = new URL('/product-info.html', TEMU_ORIGIN);
  url.search = new URLSearchParams({add_method:'1',click_type:'1',goods_id:goodsId,tab:'1'}).toString();
  return url.href;
}
export function isProductsUrl(value?: string): boolean {
  try { const url = new URL(value ?? ''); return url.origin === TEMU_ORIGIN && url.pathname === '/products.html'; } catch { return false; }
}
export function matchesOwnedWorkTab(value: string | undefined, goodsId: string): boolean {
  try { const url = new URL(value ?? ''); return url.origin === TEMU_ORIGIN &&
    (url.pathname === '/products.html' || (url.pathname === '/product-info.html' && url.searchParams.get('goods_id') === goodsId));
  } catch { return false; }
}
