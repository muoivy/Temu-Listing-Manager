import {ORIGINAL_IMAGE_SRC} from './html-safety';
import {SOURCE_CONFIG,MAX_PRODUCTS_PER_SOURCE,normalizeText,dollarAmount,imageUrl,type SearchProduct,type CaptureResult} from './model';
import {countFromLabel,ratingAverageFromLabel,ratingCountFromLabel} from './metrics';

const CARD='[role="group"][data-dca-ctx="itemTile"][data-dca-id]';
const ITEM_ID=/^\d{5,18}$/;
/** Walmart's accessibility text distinguishes current price from Was and unit price. */
export function walmartCurrentPrice(card:Element):number|null {
  const accessible=normalizeText(card.querySelector('[data-testid="unified-global-product-price-a11y-text"]')?.textContent);
  // Examples: "Price Now $2.08 Was $2.48 11.1 ¢/oz" and "Price $3.99".
  const match=accessible.match(/\b(?:Price\s+(?:Now\s+|Current\s+)?|Now\s+)\$\s*(\d{1,5}(?:,\d{3})*(?:\.\d{2})?)/i);
  if(match)return dollarAmount(match[1]);
  // Only known current-price metadata; never fall through to a struck Was price.
  for(const el of card.querySelectorAll('[data-testid="price-wrap"] [itemprop="price"], [data-testid="unified-global-product-price"] [itemprop="price"]')){
    const value=dollarAmount(el.getAttribute('content')||el.getAttribute('value')||el.textContent);
    if(value!==null)return value;
  }
  return null;
}
/** Walmart displays number of reviews in product-reviews[data-value]; do not
 * infer Amazon-style monthly sales from Walmart shipping/pickup information. */
function walmartRatings(card:Element):Pick<SearchProduct,'ratingCount'|'ratingCountApproximate'|'ratingAverage'> {
  const reviews=card.querySelector('[data-testid="product-reviews"]');
  let ratingCount=countFromLabel(reviews?.getAttribute('data-value'));
  let ratingCountApproximate=false;
  if(ratingCount===null){
    const text=normalizeText(reviews?.textContent);
    ratingCount=countFromLabel(text);
    ratingCountApproximate=ratingCount!==null&&/[KMB]/i.test(text);
  }
  const ratings=card.querySelector('[data-testid="product-ratings"]');
  if(ratingCount===null)ratingCount=ratingCountFromLabel(ratings?.textContent);
  let ratingAverage:number|null=null;
  if(ratings){
    for(const element of ratings.querySelectorAll('.ld_Ec, [aria-label]')){
      ratingAverage=ratingAverageFromLabel(element.getAttribute('aria-label')||element.textContent);
      if(ratingAverage!==null)break;
    }
    if(ratingAverage===null)ratingAverage=ratingAverageFromLabel(ratings.textContent);
  }
  return {ratingCount,ratingCountApproximate,ratingAverage};
}
export function scanWalmartDocument(root:ParentNode):CaptureResult {
  const cards=[...root.querySelectorAll(CARD)];
  const seen=new Set<string>(),products:SearchProduct[]=[];
  for(const card of cards){
    const id=normalizeText(card.getAttribute('data-dca-id'));
    if(!ITEM_ID.test(id)||seen.has(id))continue;
    seen.add(id);
    const title=normalizeText(card.querySelector('[data-automation-id="product-title"]')?.textContent ||
      card.querySelector('[data-test-id="gpt-global-product-title"]')?.textContent);
    if(!title)continue;
    const image=card.querySelector('img[data-testid="productTileImage"]');
    products.push({source:'walmart',productId:id,title,
      imageUrl:imageUrl(image?.getAttribute(ORIGINAL_IMAGE_SRC)||image?.getAttribute('src'),SOURCE_CONFIG.walmart.origin),
      productUrl:`https://www.walmart.com/ip/${id}`,
      mainPriceUsd:walmartCurrentPrice(card),rank:products.length+1,
      sponsored:Boolean(card.querySelector('[data-testid="sponsored-label"],[aria-label="Sponsored"]')),
      ...walmartRatings(card),
    });
    if(products.length>=MAX_PRODUCTS_PER_SOURCE)break;
  }
  return {source:'walmart',products,seenCards:cards.length,skippedFresh:0,
    missingPrice:products.filter(p=>p.mainPriceUsd===null).length};
}
