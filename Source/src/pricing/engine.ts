/** Pure Pricing Engine based on the user's Temu Pricing Calculator workbook.
 * No DOM, storage, network, or Seller automation side effects.
 * Dollar and percent inputs are plain numbers; percentages use 30 for 30%.
 */
export interface PricingSettings {
  shipping: number;
  warehouseHandling: number;
  riskPercent: number;
  profitMinPercent: number;
  profitMaxPercent: number;
  roasMin: number;
  roasMax: number;
  baseMultiplier: number;
  promotionPercent: number;
  maxPriceGap: number;
}

export const PRICING_SETTINGS_KEY = 'topSalesManagerPricingSettingsV1';
export const PRICING_LAST_COST_KEY = 'topSalesManagerPricingLastCostV1';

export const DEFAULT_PRICING_SETTINGS: Readonly<PricingSettings> = Object.freeze({
  shipping: 5,
  warehouseHandling: 4.75,
  riskPercent: 30,
  profitMinPercent: 30,
  profitMaxPercent: 50,
  roasMin: 3,
  roasMax: 6,
  baseMultiplier: 1.3,
  promotionPercent: 30,
  maxPriceGap: 3
});

export interface PricingResult {
  cost: number;
  riskAmount: number;
  baseCost: number;
  minProfit: number;
  maxProfit: number;
  scenarios: {
    profitMinRoasMax: number; // Excel B16
    profitMinRoasMin: number; // Excel B17
    profitMaxRoasMax: number; // Excel B18
    profitMaxRoasMin: number; // Excel B19
  };
  organicMin: number;       // Excel B20
  organicMax: number;       // Excel B21
  suggestedMin: number;     // Excel B24
  suggestedMax: number;     // Excel B25
  normalBasePrice: number;  // Excel original E26 = B24 * 1.3 (before guardrail)
  basePrice: number;        // Seller E26: guardrail applied; rounded UP to cents
  promotionPrice: number;   // Excel E30 = E26 * (1 - 30%)
  gapBelowMin: number;      // B24 - E30; floor at zero
  guardrailRaised: boolean;
  profitAtRoasMax: number;  // Illustration only, after promotion and ads
  profitAtRoasMin: number;
}

const roundCents = (amount: number): number => Math.round((amount + Number.EPSILON) * 100) / 100;
const ceilCents = (amount: number): number => Math.ceil(amount * 100 - 1e-9) / 100;

function numberField(value: unknown, name: string, min: number, max: number, strict=false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || (strict ? value <= min : value < min) || value > max) {
    throw new Error(`INVALID_PRICING_SETTING: ${name} must be ${strict ? 'greater than' : 'at least'} ${min} and at most ${max}.`);
  }
  return value;
}

export function validatePricingSettings(input: unknown): PricingSettings {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('INVALID_PRICING_SETTINGS');
  const c = input as Partial<PricingSettings>;
  const shipping = numberField(c.shipping, 'Shipping', 0, 100000);
  const warehouseHandling = numberField(c.warehouseHandling, 'Warehouse & handling', 0, 100000);
  const riskPercent = numberField(c.riskPercent, 'Risk (%)', 0, 100);
  const profitMinPercent = numberField(c.profitMinPercent, 'Profit MIN (%)', 0, 1000);
  const profitMaxPercent = numberField(c.profitMaxPercent, 'Profit MAX (%)', 0, 1000);
  const roasMin = numberField(c.roasMin, 'ROAS MIN', 1, 100, true);
  const roasMax = numberField(c.roasMax, 'ROAS MAX', 1, 100, true);
  const baseMultiplier = numberField(c.baseMultiplier, 'Base multiplier', 0, 100, true);
  const promotionPercent = numberField(c.promotionPercent, 'Promotion (%)', 0, 99.9);
  const maxPriceGap = numberField(c.maxPriceGap, 'Max price gap', 0, 3);
  if (profitMaxPercent < profitMinPercent) throw new Error('INVALID_PRICING_SETTING: Profit MAX must not be below Profit MIN.');
  if (roasMax < roasMin) throw new Error('INVALID_PRICING_SETTING: ROAS MAX must not be below ROAS MIN.');
  return {shipping,warehouseHandling,riskPercent,profitMinPercent,profitMaxPercent,
    roasMin,roasMax,baseMultiplier,promotionPercent,maxPriceGap};
}

/** Calculate seller Base Price using unrounded internal Excel cells.
 * The minimum post-promotion price is B24 minus the configured dollar gap.
 * Rounding up the Base Price must never leave a > maxGap shortfall after
 * rounding the displayed promotion price to cents.
 */
export function calculateTemuPrice(cost: number, settings: PricingSettings=DEFAULT_PRICING_SETTINGS): PricingResult {
  if (!Number.isFinite(cost) || cost <= 0 || cost > 1000000) throw new Error('INVALID_COST: Enter a Cost greater than $0.');
  const c=validatePricingSettings(settings);
  const riskAmount=cost*c.riskPercent/100;                         // B11
  const baseCost=cost+c.shipping+c.warehouseHandling+riskAmount;   // B12
  const minProfit=cost*c.profitMinPercent/100;                     // B13
  const maxProfit=cost*c.profitMaxPercent/100;                     // B14
  const scenarioRaw={
    profitMinRoasMax:(baseCost+minProfit)/(1-1/c.roasMax),        // B16
    profitMinRoasMin:(baseCost+minProfit)/(1-1/c.roasMin),        // B17
    profitMaxRoasMax:(baseCost+maxProfit)/(1-1/c.roasMax),        // B18
    profitMaxRoasMin:(baseCost+maxProfit)/(1-1/c.roasMin)         // B19
  };
  const values=Object.values(scenarioRaw);
  const minRaw=Math.min(...values);                                // B24 (unrounded)
  const maxRaw=Math.max(...values);                                // B25 (unrounded)
  const normalBase=minRaw*c.baseMultiplier;                        // E26 original
  const saleFraction=1-c.promotionPercent/100;
  const minBase=(minRaw-c.maxPriceGap)/saleFraction;
  let baseCents=Math.round(ceilCents(Math.max(normalBase,minBase))*100);
  let promotionPrice=roundCents(baseCents/100*saleFraction);
  // A 0.01 roundoff at E30 can otherwise cross the $3 limit by fractions of a cent.
  for (let i=0;promotionPrice+1e-9<minRaw-c.maxPriceGap && i<1001;i++) {
    baseCents++;
    promotionPrice=roundCents(baseCents/100*saleFraction);
  }
  if(promotionPrice+1e-9<minRaw-c.maxPriceGap) throw new Error('PRICE_GUARDRAIL_NOT_MET');
  const basePrice=baseCents/100;
  return {
    cost:roundCents(cost),riskAmount:roundCents(riskAmount),baseCost:roundCents(baseCost),
    minProfit:roundCents(minProfit),maxProfit:roundCents(maxProfit),
    scenarios: {
      profitMinRoasMax:roundCents(scenarioRaw.profitMinRoasMax),
      profitMinRoasMin:roundCents(scenarioRaw.profitMinRoasMin),
      profitMaxRoasMax:roundCents(scenarioRaw.profitMaxRoasMax),
      profitMaxRoasMin:roundCents(scenarioRaw.profitMaxRoasMin)
    },
    organicMin:roundCents(baseCost+minProfit),organicMax:roundCents(baseCost+maxProfit),
    suggestedMin:roundCents(minRaw),suggestedMax:roundCents(maxRaw),
    normalBasePrice:roundCents(normalBase),basePrice,promotionPrice,
    gapBelowMin:roundCents(Math.max(0,minRaw-promotionPrice)),
    guardrailRaised:basePrice>ceilCents(normalBase)+1e-9,
    profitAtRoasMax:roundCents(promotionPrice*(1-1/c.roasMax)-baseCost),
    profitAtRoasMin:roundCents(promotionPrice*(1-1/c.roasMin)-baseCost)
  };
}

/** Batch-ready pure API. Does not modify Product Library, Seller or Queue. */
export interface PricingBatchInput { sourceKey: string; cost: number; }
export interface PricingBatchResult extends PricingResult { sourceKey: string; }
export function calculateBatchPrices(rows: readonly PricingBatchInput[], settings: PricingSettings=DEFAULT_PRICING_SETTINGS): PricingBatchResult[] {
  const keys=new Set<string>();
  return rows.map(row=>{
    if (!row.sourceKey || keys.has(row.sourceKey)) throw new Error('DUPLICATE_OR_MISSING_PRICING_SOURCE');
    keys.add(row.sourceKey);
    return {sourceKey:row.sourceKey,...calculateTemuPrice(row.cost,settings)};
  });
}
