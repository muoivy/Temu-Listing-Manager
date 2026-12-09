import {ORIGINAL_IMAGE_SRC} from './html-safety';
import {SOURCE_CONFIG,MAX_PRODUCTS_PER_SOURCE,normalizeText,dollarAmount,imageUrl,type SearchProduct,type CaptureResult} from './model';
import {boughtPastMonthFromLabel,countFromLabel,ratingAverageFromLabel,ratingCountFromLabel} from './metrics';

const ASIN=/^[A-Z0-9]{10}$/;
const CARD='[data-component-type="s-search-result"][data-asin]';
/** Recognition is scoped to the card, never to page text or the word Fresh in a product title. */
export function isAmazonFreshCard(card:Element):boolean {
  return [...card.querySelectorAll('img[alt]')]
    .some(img=>normalizeText(img.getAttribute('alt')).toLowerCase()==='amazon fresh');
}
/** Availability is a card-local status, not a product title or a page-wide banner.
 * Use the exact accessibility label, falling back to the visible small caption. */
const CURRENTLY_UNAVAILABLE=/^currently\s+unavailable\.?$/i;
export function isAmazonUnavailableCard(card:Element):boolean {
  for(const element of card.querySelectorAll('[aria-label]')){
    if(CURRENTLY_UNAVAILABLE.test(normalizeText(element.getAttribute('aria-label'))))return true;
  }
  for(const element of card.querySelectorAll('span.a-size-small')){
    if(CURRENTLY_UNAVAILABLE.test(normalizeText(element.textContent)))return true;
  }
  return false;
}
function amazonMainPrice(card:Element):number|null {
  const recipe=card.querySelector('[data-cy="price-recipe"]');
  if(!recipe)return null;
  // Data instrumented as price-to-pay excludes coupon, crossed-out and $/oz.
  const current=recipe.querySelector('[data-csa-c-buying-option-type="NEW"][data-csa-c-price-to-pay]');
  const offers=current?[current]:[...recipe.querySelectorAll('[data-csa-c-price-to-pay]')];
  for(const element of offers){
    const value=dollarAmount(element.getAttribute('data-csa-c-price-to-pay'));
    if(value!==null)return value;
  }
  // Conservative fallback: only the main a-price's a-offscreen, not coupon/unit price.
  const spans=recipe.querySelectorAll('.a-price:not(.a-text-price) > .a-offscreen');
  for(const span of spans){
    if(span.closest('.s-coupon-tile-container,[data-component-type="s-coupon-component"]'))continue;
    const value=dollarAmount(span.textContent);
    if(value!==null)return value;
  }
  return null;
}
function amazonTitle(card:Element):string {
  const titleArea=card.querySelector('[data-cy="title-recipe"]');
  if(!titleArea)return '';
  const main=titleArea.querySelector('a[href*="/dp/"] h2')??titleArea.querySelector('a h2');
  const raw=normalizeText(main?.getAttribute('aria-label')||main?.textContent);
  if(!raw)return '';
  const brand=normalizeText(titleArea.querySelector('.a-row.a-color-secondary h2')?.textContent);
  return brand&&!raw.toLowerCase().startsWith(brand.toLowerCase())?`${brand} ${raw}`:raw;
}
/** Review count is read from the precise accessible label when possible (8,786),
 * not the rounded visual (8.7K). Bought/month is explicitly a lower bound. */
function amazonMetrics(card:Element):Pick<SearchProduct,'ratingCount'|'ratingCountApproximate'|'ratingAverage'|'boughtPastMonthMin'|'boughtPastMonthText'> {
  const block=card.querySelector('[data-cy="reviews-block"]');
  if(!block)return {ratingCount:null,ratingCountApproximate:false,ratingAverage:null,boughtPastMonthMin:null,boughtPastMonthText:''};
  let ratingCount:number|null=null,ratingAverage:number|null=null,ratingCountApproximate=false;
  for(const element of block.querySelectorAll('[aria-label]')){
    if(ratingCount===null)ratingCount=ratingCountFromLabel(element.getAttribute('aria-label'));
    if(ratingAverage===null)ratingAverage=ratingAverageFromLabel(element.getAttribute('aria-label'));
    if(ratingCount!==null&&ratingAverage!==null)break;
  }
  if(ratingCount===null){
    const reviewLink=block.querySelector('a[href*="#customerReviews"]');
    const countText=normalizeText(reviewLink?.textContent).replace(/^\(|\)$/g,'');
    ratingCount=countFromLabel(countText);
    ratingCountApproximate=ratingCount!==null&&/[KMB]/i.test(countText);
  }
  if(ratingAverage===null){
    for(const element of block.querySelectorAll('.a-icon-alt')){
      ratingAverage=ratingAverageFromLabel(element.textContent);
      if(ratingAverage!==null)break;
    }
  }
  let boughtPastMonthMin:number|null=null,boughtPastMonthText='';
  for(const element of block.querySelectorAll('span')){
    const bought=boughtPastMonthFromLabel(element.textContent);
    if(bought){boughtPastMonthMin=bought.min;boughtPastMonthText=bought.label;break;}
  }
  return {ratingCount,ratingCountApproximate,ratingAverage,boughtPastMonthMin,boughtPastMonthText};
}
export function scanAmazonDocument(root:ParentNode):CaptureResult {
  const cards=[...root.querySelectorAll(CARD)];
  const products:SearchProduct[]=[],seen=new Set<string>();
  let fresh=0,unavailable=0;
  for(const card of cards){
    const asin=normalizeText(card.getAttribute('data-asin')).toUpperCase();
    if(!ASIN.test(asin)||seen.has(asin))continue;
    if(isAmazonFreshCard(card)){fresh++;continue;}
    if(isAmazonUnavailableCard(card)){unavailable++;continue;}
    const title=amazonTitle(card);
    const image=card.querySelector('[data-cy="image-container"] img.s-image')??card.querySelector('img.s-image');
    // No title means an unfinished ad/placeholder, never invent the product name.
    if(!title)continue;
    // Deduplicate accepted products, not excluded Fresh/unavailable duplicates.
    seen.add(asin);
    products.push({
      source:'amazon',productId:asin,title,
      imageUrl:imageUrl(image?.getAttribute(ORIGINAL_IMAGE_SRC)||image?.getAttribute('src')||image?.getAttribute('data-src'),SOURCE_CONFIG.amazon.origin),
      productUrl:`https://www.amazon.com/dp/${asin}`,
      mainPriceUsd:amazonMainPrice(card),
      rank:products.length+1,
      sponsored:Boolean(card.querySelector('[aria-label="Sponsored"],.puis-sponsored-label-text,[data-cy="sponsored"]')),
      ...amazonMetrics(card),
    });
    if(products.length>=MAX_PRODUCTS_PER_SOURCE)break;
  }
  return {source:'amazon',products,seenCards:cards.length,skippedFresh:fresh,
    skippedUnavailable:unavailable,missingPrice:products.filter(p=>p.mainPriceUsd===null).length};
}
