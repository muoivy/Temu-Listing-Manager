import type {SourceProduct} from '../shared/types';

/** UI-only research filters. No fields in IndexedDB depend on these controls. */
export type SoldFilter = 'all' | 'has_sold' | 'no_sold';
export type ListingFilter = 'all' | 'available' | 'submitted';
export type LibrarySort = 'sold_desc' | 'sold_asc' | 'shop_order' | 'price_asc' | 'price_desc' | 'recent';
export interface LibraryFilters {
  shopId: string;
  query: string;
  sold: SoldFilter;
  minimumSold: number | null;
  minimumPrice: number | null;
  maximumPrice: number | null;
  listing: ListingFilter;
  sort: LibrarySort;
}
export const DEFAULT_LIBRARY_FILTERS: LibraryFilters = {
  shopId:'', query:'', sold:'all', minimumSold:null, minimumPrice:null, maximumPrice:null,
  listing:'all', sort:'sold_desc'
};
export function readOptionalNumber(input: string): number | null {
  if (!input.trim()) return null;
  const value = Number(input);
  return Number.isFinite(value) && value >= 0 ? value : null;
}
export function hasSold(p: SourceProduct): boolean {
  return Number.isFinite(p.sold) && p.sold > 0;
}
function validPrice(p: SourceProduct): number | null {
  return typeof p.price === 'number' && Number.isFinite(p.price) && p.price >= 0 ? p.price : null;
}
function shopOrder(a: SourceProduct,b: SourceProduct):number {
  return a.mallId.localeCompare(b.mallId) || a.rank-b.rank || a.sourceGoodsId.localeCompare(b.sourceGoodsId);
}
/** Sorting remains deterministic even for missing Sold/Price and cross-shop datasets. */
export function sortLibraryProducts(products: SourceProduct[],sort: LibrarySort):SourceProduct[] {
  return [...products].sort((a,b)=>{
    switch(sort){
      case 'sold_desc':return b.sold-a.sold || shopOrder(a,b);
      case 'sold_asc':return a.sold-b.sold || shopOrder(a,b);
      case 'price_asc':return (validPrice(a)??Infinity)-(validPrice(b)??Infinity) || shopOrder(a,b);
      case 'price_desc':return (validPrice(b)??-Infinity)-(validPrice(a)??-Infinity) || shopOrder(a,b);
      case 'recent':return (Date.parse(b.capturedAt??b.scannedAt)||0)-(Date.parse(a.capturedAt??a.scannedAt)||0) || shopOrder(a,b);
      case 'shop_order':default:return shopOrder(a,b);
    }
  });
}
/** All filters operate on the stored Library; they never mutate or delete a product. */
export function filterLibraryProducts(products:SourceProduct[],f:LibraryFilters,submittedIds:ReadonlySet<string>):SourceProduct[]{
  const query=f.query.trim().toLocaleLowerCase();
  const matches=products.filter(p=>{
    if(f.shopId && p.mallId!==f.shopId)return false;
    if(query && !`${p.title} ${p.sourceGoodsId} ${p.shopName}`.toLocaleLowerCase().includes(query))return false;
    if(f.sold==='has_sold' && !hasSold(p))return false;
    if(f.sold==='no_sold' && hasSold(p))return false;
    if(f.minimumSold!==null && p.sold<f.minimumSold)return false;
    const price=validPrice(p);
    if(f.minimumPrice!==null && (price===null || price<f.minimumPrice))return false;
    if(f.maximumPrice!==null && (price===null || price>f.maximumPrice))return false;
    const submitted=submittedIds.has(p.sourceGoodsId);
    if(f.listing==='submitted' && !submitted)return false;
    if(f.listing==='available' && submitted)return false;
    return true;
  });
  return sortLibraryProducts(matches,f.sort);
}
