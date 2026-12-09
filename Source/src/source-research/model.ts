/** Completely separate research model. Never writes Temu Library or Seller state. */
export type SourceSite='amazon'|'walmart';
export interface SearchProduct {
  source:SourceSite;
  productId:string;
  title:string;
  imageUrl:string;
  productUrl:string;
  mainPriceUsd:number|null;
  rank:number;
  sponsored:boolean;
  /** Page on the marketplace Search results where this card first appeared. */
  searchPage?:number;
  /** Original rank in that page; rank is the order across the merged scan. */
  pageRank?:number;
  /** Number of customer ratings, when explicitly displayed. */
  ratingCount?:number|null;
  /** True if count came from a shortened display such as 8.7K rather than exact aria/data-value. */
  ratingCountApproximate?:boolean;
  /** Average stars out of 5, when explicitly displayed. */
  ratingAverage?:number|null;
  /** Amazon bought-in-past-month label, e.g. "10K+ bought in past month". */
  boughtPastMonthText?:string;
  /** Lower bound for Amazon bought-in-past-month labels; NOT an exact count. */
  boughtPastMonthMin?:number|null;
}
export interface CaptureResult {
  source:SourceSite;
  products:SearchProduct[];
  seenCards:number;
  skippedFresh:number;
  /** Amazon 'Currently unavailable' cards excluded during capture (optional for saved v1.3.1 snapshots). */
  skippedUnavailable?:number;
  missingPrice:number;
}
export interface SourceSnapshot extends CaptureResult {
  keyword:string;
  capturedAt:string;
  /** Optional metadata for v1.3.11 pagination; old snapshots remain readable. */
  requestedPages?:number[];
  completedPages?:number[];
  complete?:boolean;
  error?:string;
}
export interface ResearchStorage {
  schema:1;
  lastKeyword:string;
  snapshots:Partial<Record<SourceSite,SourceSnapshot>>;
  paging?:{startPage:number;pageCount:number;pageStep:number;maxPage:number};
}
export const SOURCE_RESEARCH_KEY='temuSourceSearchSnapshotsV1';
export const MAX_PRODUCTS_PER_SOURCE=120;
export const SOURCE_SITES:SourceSite[]=['amazon','walmart'];
export const SOURCE_CONFIG:Record<SourceSite,{label:string;origin:string;searchPath:string;param:string}>={
  amazon:{label:'Amazon',origin:'https://www.amazon.com',searchPath:'/s',param:'k'},
  walmart:{label:'Walmart',origin:'https://www.walmart.com',searchPath:'/search',param:'q'},
};
export function normalizeKeyword(input:string):string {
  const value=String(input??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim();
  if(!value||value.length>120)throw new Error('Nhập từ khóa từ 1 đến 120 ký tự.');
  return value;
}
export function searchUrl(source:SourceSite,keyword:string,page=1):string {
  const config=SOURCE_CONFIG[source],url=new URL(config.searchPath,config.origin);
  url.searchParams.set(config.param,normalizeKeyword(keyword));
  if(!Number.isSafeInteger(page)||page<1||page>60)throw new Error('Trang Search phải từ 1 đến 60.');
  // Page 1 keeps the original URL, page N uses the retailer's public pagination parameter.
  if(page>1)url.searchParams.set('page',String(page));
  return url.toString();
}
export function isSourceSearchUrl(urlText:string,source:SourceSite):boolean {
  try {
    const url=new URL(urlText),config=SOURCE_CONFIG[source];
    return url.origin===config.origin && url.pathname===config.searchPath && Boolean(url.searchParams.get(config.param));
  }catch{return false;}
}
export function normalizeText(value:string|null|undefined):string {
  return String(value??'').replace(/\s+/g,' ').trim();
}
export function dollarAmount(value:string|null|undefined):number|null {
  const text=normalizeText(value);
  if(!/^\$?\s*\d{1,5}(?:,\d{3})*(?:\.\d{2})?$/.test(text))return null;
  const amount=Number(text.replace(/[$,\s]/g,''));
  return Number.isFinite(amount)&&amount>0&&amount<100_000?amount:null;
}
export function imageUrl(value:string|null|undefined,baseUrl:string):string {
  if(!value||!value.trim())return '';
  // Parsing still runs on the extension page; the Search response comes from a synced retail tab.
  // Resolve protocol-relative / root-relative images against the site origin,
  // never chrome-extension:// or a neighboring marketplace.
  try {const url=new URL(value,baseUrl);return url.protocol==='https:'?url.href:'';}
  catch{return '';}
}
