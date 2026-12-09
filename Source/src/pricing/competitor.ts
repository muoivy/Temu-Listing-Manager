/** Competitor-based Suggested Base estimation. Never uses Cost or Seller side effects.
 * The default model applies our planned promotion to Seller Base, then adds an estimated fixed fee.
 * It is a hypothesis, not an observed guaranteed fee or a profit floor.
 */
export type CompetitorPriceModel = 'base-plus-add-on' | 'promotion-plus-add-on';

export interface CompetitorPricingAssumptions {
  model: CompetitorPriceModel;
  estimatedAddOnUsd: number;
  targetDifferenceUsd: number;
  promotionPercent: number;
}

/** Separate V2 key: legacy 1.271 assumptions must never be silently reused. */
export const COMPETITOR_PRICING_SETTINGS_KEY = 'topSalesManagerCompetitorPricingSettingsV2';

export const DEFAULT_COMPETITOR_PRICING: Readonly<CompetitorPricingAssumptions> = Object.freeze({
  model: 'promotion-plus-add-on',
  estimatedAddOnUsd: 3,
  targetDifferenceUsd: 0,
  promotionPercent: 15
});

const ceilUsd = (value: number): number => Math.ceil(value * 100 - 1e-9) / 100;
const roundUsd = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

export function validateCompetitorPricingSettings(input: unknown): CompetitorPricingAssumptions {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('INVALID_COMPETITOR_PRICING_SETTINGS');
  const c = input as Partial<CompetitorPricingAssumptions>;
  if (c.model !== 'base-plus-add-on' && c.model !== 'promotion-plus-add-on')
    throw new Error('INVALID_COMPETITOR_PRICING_SETTINGS: Unknown price model.');
  if (typeof c.estimatedAddOnUsd !== 'number' || !Number.isFinite(c.estimatedAddOnUsd)
    || c.estimatedAddOnUsd < 0 || c.estimatedAddOnUsd > 1000)
    throw new Error('INVALID_COMPETITOR_PRICING_SETTINGS: Estimated add-on must be between $0 and $1,000.');
  if (typeof c.targetDifferenceUsd !== 'number' || !Number.isFinite(c.targetDifferenceUsd)
    || c.targetDifferenceUsd < -1000 || c.targetDifferenceUsd > 1000)
    throw new Error('INVALID_COMPETITOR_PRICING_SETTINGS: Target difference must be between -$1,000 and $1,000.');
  if (typeof c.promotionPercent !== 'number' || !Number.isFinite(c.promotionPercent)
    || c.promotionPercent < 0 || c.promotionPercent >= 100)
    throw new Error('INVALID_COMPETITOR_PRICING_SETTINGS: Promotion must be between 0% and below 100%.');
  return {
    model: c.model,
    estimatedAddOnUsd: c.estimatedAddOnUsd,
    targetDifferenceUsd: c.targetDifferenceUsd,
    promotionPercent: c.promotionPercent
  };
}

const promotionFraction = (settings: CompetitorPricingAssumptions): number =>
  settings.model === 'promotion-plus-add-on' ? (1 - settings.promotionPercent / 100) : 1;

/** Keep the unrounded amount for adding the fee before the final buyer-price rounding. */
function baseAfterPromotionRaw(
  basePrice: number | null | undefined,
  settings: CompetitorPricingAssumptions
): number | null {
  if (typeof basePrice !== 'number' || !Number.isFinite(basePrice) || basePrice <= 0) return null;
  return basePrice * promotionFraction(settings);
}

/** Our Seller Base after our configured promotion, before the estimated add-on fee. */
export function estimatedBaseAfterPromotion(
  basePrice: number | null | undefined,
  settings: CompetitorPricingAssumptions = DEFAULT_COMPETITOR_PRICING
): number | null {
  const c = validateCompetitorPricingSettings(settings);
  const afterPromotion = baseAfterPromotionRaw(basePrice, c);
  return afterPromotion === null ? null : roundUsd(afterPromotion);
}

/** Price shown to buyer (estimate) from a Seller Base, in the configured model. */
export function estimatedBuyerPriceFromBase(
  basePrice: number | null | undefined,
  settings: CompetitorPricingAssumptions = DEFAULT_COMPETITOR_PRICING
): number | null {
  const c = validateCompetitorPricingSettings(settings);
  const afterPromotion = baseAfterPromotionRaw(basePrice, c);
  return afterPromotion === null ? null : roundUsd(afterPromotion + c.estimatedAddOnUsd);
}

/** Returns null for missing Price or if the assumed fee makes the desired Base nonpositive.
 * Base-plus-add-on: Competitor Price - Add-on - desired buyer undercut.
 * Promotion-plus-add-on (default): (Competitor Price - Add-on - undercut)/(1-our promotion).
 * Apply only the selected model, then round up to cents. Always derive from the
 * original competitor Price so refreshing/rescanning cannot compound a change.
 */
export function suggestedBaseFromCompetitor(
  competitorPrice: number | null | undefined,
  settings: CompetitorPricingAssumptions = DEFAULT_COMPETITOR_PRICING
): number | null {
  const c = validateCompetitorPricingSettings(settings);
  if (typeof competitorPrice !== 'number' || !Number.isFinite(competitorPrice) || competitorPrice <= 0) return null;
  const buyerTarget = competitorPrice - c.estimatedAddOnUsd - c.targetDifferenceUsd;
  const fraction = promotionFraction(c);
  const raw = buyerTarget / fraction;
  if (!Number.isFinite(raw) || raw <= 0 || raw > 1000000) return null;
  return ceilUsd(raw);
}

/** Manual overrides must be cents and survive rescans and shared setting changes. */
export function validateBaseOverride(input: number): number {
  if (typeof input !== 'number' || !Number.isFinite(input) || input <= 0 || input > 1000000
    || Math.abs(input * 100 - Math.round(input * 100)) > 1e-6)
    throw new Error('INVALID_BASE_OVERRIDE: Enter a positive USD Base Price with at most 2 decimal places.');
  return Math.round(input * 100) / 100;
}

export function basePriceForLibraryProduct(
  competitorPrice: number | null | undefined,
  manualOverride?: number | null,
  settings: CompetitorPricingAssumptions = DEFAULT_COMPETITOR_PRICING
): {value:number|null;origin:'manual'|'estimated'|'missing'} {
  if (manualOverride !== undefined && manualOverride !== null)
    return {value:validateBaseOverride(manualOverride),origin:'manual'};
  const suggested=suggestedBaseFromCompetitor(competitorPrice,settings);
  return {value:suggested,origin:suggested===null?'missing':'estimated'};
}
