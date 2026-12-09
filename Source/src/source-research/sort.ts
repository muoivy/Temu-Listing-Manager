/** One shared display-only sort for Amazon and Walmart. Never mutate saved snapshots. */
import type {SearchProduct} from './model';

export type SourceSortMode='default'|'price-asc'|'price-desc'|'ratings-asc'|'ratings-desc'|'bought-asc'|'bought-desc';

const allowedModes:readonly SourceSortMode[]=[
  'default','price-asc','price-desc','ratings-asc','ratings-desc','bought-asc','bought-desc',
];

export function validSourceSort(selection:string):SourceSortMode {
  return allowedModes.includes(selection as SourceSortMode)?selection as SourceSortMode:'default';
}

/** Missing/unverified metrics always sort last for either direction. */
function sortValue(product:SearchProduct,mode:SourceSortMode):number|null {
  const raw=mode.startsWith('price-')?product.mainPriceUsd:
    mode.startsWith('ratings-')?product.ratingCount:product.boughtPastMonthMin;
  return typeof raw==='number'&&Number.isFinite(raw)&&raw>=0?raw:null;
}

function compareByMode(a:SearchProduct,b:SearchProduct,mode:SourceSortMode):number {
  const x=sortValue(a,mode),y=sortValue(b,mode);
  if(x===null)return y===null?0:1;
  if(y===null)return -1;
  return mode.endsWith('-asc')?x-y:y-x;
}

/** The same price/ratings criterion applies independently to both sources.
 * Bought/month is Amazon-only; Walmart preserves Search order for that mode.
 * Stable ties preserve scan order, and rank/IDs remain untouched. */
export function sortResearchProducts(products:readonly SearchProduct[],selectedMode:SourceSortMode):SearchProduct[] {
  const mode=validSourceSort(selectedMode);
  const result:SearchProduct[]=[];
  for(const source of ['amazon','walmart'] as const){
    const items=products.filter(product=>product.source===source);
    if(mode!=='default' && (source==='amazon'||!mode.startsWith('bought-')))
      items.sort((a,b)=>compareByMode(a,b,mode));
    result.push(...items);
  }
  return result;
}
