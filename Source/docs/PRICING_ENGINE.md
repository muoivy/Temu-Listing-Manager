## Competitor Suggested Base (v0.3.5)

This is a separate **estimate**, not part of the Excel/Cost-based Pricing Engine below.

Default: `Suggested Base = CEIL_USD(Competitor Price - Estimated Add-on - Target Difference)`.
- Estimated Add-on defaults to **$3** (operator-observed approximate range $2-$4).
- Target Difference defaults to **$0**; positive means a cheaper planned buyer display price than the competitor.
- Optional promotion-aware formula (off by default): `CEIL_USD((Competitor Price - Add-on - Difference) / (1 - Promotion Percentage / 100))`.
- Both models assume a pricing relationship that Temu may change; neither guarantees Cost recovery, margin or final public buyer price.
- Config key: `topSalesManagerCompetitorPricingSettingsV2` (Chrome local storage). Manual per-product Suggested Base remains in IndexedDB, takes precedence, and survives rescans or setting changes.
- No direct Seller editing in this release.

---

# Pricing Engine integration guide (v0.2.0)

This calculator is a **standalone pricing screen** accessible from the existing Dashboard.
It does **not** change any SourceProduct, Seller Goods ID, Seller Queue job, Seller Edit form, promotion setup, or Submit state.

## Workbook parity and exact arithmetic

From the user-supplied Temu Pricing Calculator screenshot and follow-up E26/E30 formulas:

| Cell | Definition | Default |
|---|---|---|
| B3 | Product cost | $5.94 (manual input) |
| B4 | Shipping per order | $5.00 |
| B5 | Warehouse & handling | $4.75 |
| B6 | Risk % of cost | 30% |
| B7 | Profit MIN % of cost | 30% |
| B8 | Profit MAX % of cost | 50% |
| B9 | ROAS MIN | 3 |
| B10 | ROAS MAX | 6 |
| B11 | B3 * B6 | riskAmount |
| B12 | B3+B4+B5+B11 | baseCost |
| B13 | B3 * B7 | minProfit |
| B14 | B3 * B8 | maxProfit |
| B16 | (B12+B13)/(1-1/B10) | minimum profit, maximum ROAS |
| B17 | (B12+B13)/(1-1/B9) | minimum profit, minimum ROAS |
| B18 | (B12+B14)/(1-1/B10) | maximum profit, maximum ROAS |
| B19 | (B12+B14)/(1-1/B9) | maximum profit, minimum ROAS |
| B20 | B12+B13 | no ads / minimum profit |
| B21 | B12+B14 | no ads / maximum profit |
| B24 | MIN(B16:B19) | suggested MIN |
| B25 | MAX(B16:B19) | suggested MAX |
| E26 | B24 * 1.3, then apply max gap $3 cap | Base Price input for Seller |
| E30 | E26 * 0.7, rounded to cents | expected price after 30% promotion |

Given default controls, `B24 = 1.92 * Cost + 11.70`.

Pricing guardrail: `base = MAX(B24 * multiplier, (B24 - maxGap) / (1 - discount))`.
E26 is **rounded UP** to 2 USD decimals, and if Excel-style E30 rounding would leave the price below the raw/unrounded B24 by more than `maxGap`, E26 is increased by cents to satisfy the cap.

Example: `Cost 5.94 -> B24 23.10 -> E26 30.04 -> E30 21.03`; `Cost 20 -> B24 50.10 -> E26 67.29 -> E30 47.10 -> gap 3.00`.

**Caution:** The $3 gap protects a pricing rule, not positive net profit. ROAS MIN can produce negative estimated contribution after ads. The UI shows the estimate for both ROAS scenarios and displays an explicit warning where applicable. This module must not be used to claim guaranteed profits.

## Architecture

- `src/pricing/engine.ts`: pure `calculateTemuPrice(cost, settings)`; deterministic and testable without DOM, networking or Chrome. Validation is also pure.
- `src/pricing/engine.ts`: `calculateBatchPrices([{sourceKey, cost}], settings)` prepares future batch pricing; it does not mutate input products, database, Queue or Seller.
- `src/pricing/page.ts`: the isolated Chrome extension tab UI, input validation, copy and persisted settings.
- `src/pricing/pricing.css`: screen-specific styles; existing Dashboard CSS unchanged.
- `public/pricing.html`: separate page, linked from Dashboard's Pricing Calculator button.
- `scripts/build.mjs`: bundles `pricing.js` and copies `pricing.css` into `dist/`, alongside the existing scripts.

Persisted settings: `chrome.storage.local['topSalesManagerPricingSettingsV1']` and last Cost at `topSalesManagerPricingLastCostV1`. No IndexedDB schema change. Existing Dashboard backups currently do not export these standalone settings. This should be added if configuration backup/restore becomes part of a future release.

## Planned future hookup (NOT in v0.2.0)

1. Record a **verified Cost per Source Product** / SKU; do not reuse competitor Temu Price as Cost.
2. Read SourceProduct and Cost from database, call `calculateBatchPrices` once per candidate with the saved Pricing Settings.
3. Present Source Goods ID, Cost, competitor Price, E26, E30, profit estimate, and price-gap diagnostics for review, then bind to a frozen listing batch after user confirmation.
4. Add a scoped, testable Seller `Base Price` adapter with DOM selectors/verification and a rollback/checkpoint policy; do not overwrite the currently proven Editor steps until tested.
5. Respect multi-Seller-Mall duplicate protection and keep pricing state independent from Submit receipts. Handle missing Cost by blocking price auto-fill rather than guessing.

When migrating the baseline to a new version, keep extension ID and Chrome profile by updating the **same unpacked extension folder**.
