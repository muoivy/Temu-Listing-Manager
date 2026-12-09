# v0.3.5 — Competitor Suggested Base Add-on model

- Replaced old automatic `Price / (0.70 * 1.271)` with a default `Price - 3 USD` estimate (Seller Base + estimated platform add-on, without promotion).
- Added configurable estimated add-on, buyer-price difference and an **optional** promotion-aware mode in the Pricing Calculator, saved in independent Chrome local storage V2.
- New settings recalculate Auto values across the existing Product Library; individual Manual overrides and their IndexedDB records remain unchanged.
- Shows current Auto formula in `02 / SELECTION` and offers a live example in the Pricing tab.
- No automatic Seller price edit and no change to Cost-based Excel calculator, Seller scanning/listing/Submit, Teebiz, duplicate history or data schemas.

# v0.3.4 — Direct Temu Submission Successful Popup Acknowledgement

**Baseline:** v0.3.3. Fixes intermittent `SUBMIT_RESULT_UNKNOWN` even when Temu visibly shows **Submission successful** / **Got it** after Submit.

- Add isolated `src/content/submission-modal.ts` to recognize the actual visible Temu popup by **exact heading**, the sentence **Your submission is being processed**, the **update is complete** explanation and a unique **Got it** button. It does not depend on hashed CSS classes, ARIA `role=dialog`, or the popup remaining inside the Editor route.
- On `CHECK_SUBMISSION` in the **owned work tab**, require the durable Submit intent for the **same run and Goods ID**. Save exact popup confirmation evidence **before** clicking Got it and sending it to the Queue. After success the existing engine marks `Success`, closes the work tab if ownership is current and automatically proceeds to the next saved target.
- Skip partial `Submission successful` popup titles in the generic toast watcher; only the complete popup can authorize this new path. Existing verified toast-success support remains for compatible Temu variants.
- If the Editor has redirected to `/products.html`, read the modal there **in the original work tab**, not by searching or paging Seller Products. There is **no automatic Seller Products lookup** after Submit.
- Preserve no-double-Submit safety: without an exact modal or another accepted success event, the queue remains Paused, not Success. `Retry` cannot send Submit again when an attempt is already recorded.
- For an older Paused batch after extension Reload, **Check result** first reads the original recorded work tab even if its session epoch is old, without granting it permissions for further edits or automatic closure. It can therefore accept a still-open confirmation popup and then allow Resume; the old tab is left open for manual cleanup. The old optional Seller Products fallback remains a manual-only recovery path if the popup has vanished.
- Existing Brand handling, image upload, Seller queue, Source Link, Pricing, Library, history, permissions and database schema are unchanged.

**Tests:** 176 Node cases passed (5 optional Chromium tests skipped), including modal DOM, the evidence/popup ordering, journal mismatch, storage failure and old-session read-only recovery. Browser behavior on Temu must still be confirmed in Chrome.

**Updating an unresolved batch:** Keep the Queue Paused and the original success popup/tab open; Backup JSON. Copy the extension build over the **same unpacked extension directory**, reload at `chrome://extensions`, reopen Dashboard **without refreshing the original work tab containing the popup**, then click **Check result**. If confirmed, click **Resume** to continue. Do not press Retry, manually Submit, or Clear queue for an unverified attempt.

---

# v0.3.3 — Resilient no-brand checkbox recognition (baseline v0.3.2)

- Fix `BRAND_FIELD_NOT_FOUND` in Seller Editor Tab 1. The previous locator
  required the legacy `id="brand"`, even when the actual no-brand checkbox
  was plainly visible in the Product description form.
- Find exactly one visible **This product does not have a brand** option by
  its full text, scoped to the current editor form. This deliberately excludes
  the adjacent **Fill in later** checkbox and unrelated Brand dropdown.
- Support a nested native checkbox, an external `<label for="...">` input,
  a text/input sibling wrapper, and a custom `[role="checkbox"]` component.
  Hidden duplicates are ignored; visible ambiguous options cause a safe stop.
- Wait up to 12 seconds for the option to render after the Product name field.
  Confirm that the checkbox is actually checked before advancing to Image
  Upload. Retain the existing Product name, image, Submit, pause and replay
  safeguards unchanged.
- Safe retry: when a batch is Paused at the Description step due to Brand
  failure, reloading the same extension installation preserves its Queue and
  retries that step. No prior Submit is repeated.
- New isolated DOM-structure regression tests. The code is tested offline;
  actual Seller Temu behavior must still be confirmed in Chrome.

> **Usage note:** Checking "does not have a brand" should only be used when
> the goods are genuinely unbranded. This hotfix preserves the current
> automation policy; it does not attempt to infer a product's brand.

---

# v0.3.2 — Snapshot-first Seller Queue & Editor Submit Acknowledgement

**Baseline:** v0.3.1. No IndexedDB schema, permissions, image-upload, pricing,
Teebiz, competitor scanner or per-Mall history changes.

- `Read Seller Incomplete` already captures and validates a complete ordered
  list of eligible Seller Goods IDs. The normal queue now reserves these saved
  Goods IDs and opens each **matching Editor URL directly** without refreshing
  Seller Products, searching Goods IDs or paging the Seller table again.
- Editor operation still verifies that `?goods_id` belongs to the reserved
  Goods ID. If the editor refuses changes or fails to load after a status
  change, the queue pauses safely instead of editing an unrelated product.
- Normal Submit confirmation is **editor-scoped**: an explicit new
  `Product submitted successfully` / equivalent success notification observed
  by the owned Editor adapter, or its persisted evidence journal, authorizes
  `Success`. Merely clicking Submit, redirecting, closing a tab or showing a
  pre-existing Incomplete status cannot authorize `Success`.
- No automatic Seller Products `Incomplete` / `All` lookup occurs after normal
  Submit. `Check result` remains an **explicit, read-only recovery** option for
  already-unverified attempts and old paused batches; it never clicks Submit.
- Existing durable targetCursor, run checkpoint, Submit-attempt journal,
  submission history, Close tab ownership checks and duplicate protection are
  retained. No restart/re-Submit of uncertain items.
- Added a 50-target / 3-page end-to-end mock regression (plus uncertainty and
  explicit manual recovery checks). Actual Temu Editor success notifications
  must be verified in Chrome before unattended batch use.

## Upgrading while a batch is Paused

1. Backup JSON from the existing Dashboard; keep the original extension
   directory (Chrome ID and local state must remain unchanged).
2. Install/copy v0.3.2 into the **same** directory and Reload extension.
3. An unresolved **previous** Submit stays unresolved; the upgrade does not
   manufacture proof. Use `Check result` only after reviewing the corresponding
   Goods ID. This may read the Seller table on explicit user request.
4. When evidence is accepted, Resume continues with the next saved target,
   without reopening the prior Editor or clicking Submit again.
5. If the Editor provides no success acknowledgement on a **new** run, the
   Queue pauses at `SUBMIT_RESULT_UNKNOWN`. No Seller lookup and no auto Retry.

---

# v0.3.1 — Submission Result Recovery

- Adds an explicit **Check result** action for paused, unverified Submit outcomes.
- Rechecks exact Goods ID in both Seller **Incomplete** and **All**, traversing pagination without using Temu's unreliable synthetic Search.
- Clears leftover search filters only after verifying the unfiltered table loaded.
- Fixes stuck submission lookup Set keys, so later checks can scan again.
- Disallows Retry of an unverified Submit; successful read-only verification permits Resume to close the owned tab and continue, never another Submit.
- Keeps all v0.3.0 queue receipts, target reservations, Teebiz, Pricing, Seller Editor and Main Image workflow.

## Important
If a Goods ID is absent or no matching post-Submit status can be verified, Queue stays Paused. **Do not** interpret "No products found" as proof of submission success or failure. Check the product manually and seek platform confirmation before attempting another Submit.

# v0.3.0 — Fix Seller Edit across Incomplete pages (baseline v0.2.9)

- Add standalone `src/seller/listing-locator.ts` for exact Seller Goods ID lookup
  across all verified Incomplete pages, including after Products reload on Retry.
- Reuse the existing client-side pagination adapter for preflight; do not depend
  on saved page indexes, manual selection of page 2 or the search box.
- Require changed Goods ID signature when returning to page 1 to avoid reading
  stale rows; fail safely if Next is missing, a page is repeated, or the live
  footer total cannot be reconciled.
- Preserve Status/green Base price verification and the existing durable queue,
  Editor, Main Image upload, Submit, Teebiz, Price and per-Mall receipts.
- New regression tests for 54 items/3 pages, 100 items/page and Retry from page
  1 into a page 2 target, plus ambiguous/missing pagination.

# v0.2.9 — Main Image upload readiness reliability

- Fix false negatives for visually rendered preview images inside aria-hidden containers.
- Scope carousel upload-busy detection to the original Main Image tile (including overlays); spinners in other image slots no longer block Save.
- Preserve first-slot geometry, decoded image verification, stable Save readiness and post-Save count verification.
- Add upload diagnostics and seven targeted regression tests.
- Keep all Research, Library, Teebiz, Pricing, Mall history, Queue and Submit modules unchanged.
- Do not reload in the middle of an active Seller batch.

# v0.2.8 — Unified full-shop scan + Product Library filters

- Removed the active Sold-only scanner, Scan Top Sales button, Top 10/20/50
  shortcuts and mode-specific branches. The single Scan All Items adapter still
  reads and stores Sold, Price, Title, Images and Goods IDs. Historical scan
  records remain readable as stored metadata.
- Introduced pure `src/library/filter-sort.ts`, separate from research
  collection, IndexedDB and Seller Queue: Shop, text, Sold, Minimum Sold,
  Price Range, Source Link, Seller Mall listing status and stable sorting.
- Added two-row filter UI with clear labels, matching count, Reset filters and
  Select all filtered. Pagination remains 25 rows with cross-page selection.
- Snapshot batch source ordering from Sort By at start. Backend validates and
  preserves that submitted order; running batches are not re-sorted.
- Preserved Teebiz, Pricing, Seller scan, Upload, Submit proof, per-Mall receipts
  and Delete mode. No new permissions, database stores or migrations.
- 128 Node tests passing; 5 optional Chromium DOM tests skipped. Mocked browser
  UI controls and pagination passed.

---

# v0.2.7 — Detect unavailable or empty competitor shops

Baseline: v0.2.6. The update changes only `public/collector.js`, version metadata, and tests/docs. No change to Seller Editor, listing Queue, Research Library, Teebiz, pricing, or duplicate ledger.

- Detect the explicit **This store is unavailable.** notice (including similar shop/store unavailable variants) before attempting Top Sales sort verification or waiting for a product grid.
- Detect explicit empty-store messages such as **No products yet** or the shop-owned **Search all 0 items** field. The two cases have different codes: `SHOP_UNAVAILABLE` versus `SHOP_EMPTY`. An unavailable shop is **not** assumed to have zero actual inventory.
- Ignore unrelated messages under **Top picks for you**; recommendations are not considered shop inventory.
- If there is no confirmed notice, keep `SHOP_PRODUCTS_NOT_READY` rather than incorrectly declaring the shop empty.
- On either confirmed state, both **Scan All Item** and **Scan Top Sales** stop and show the precise message on the shop overlay and in `01 / RESEARCH`. Existing Product Library data is untouched; no empty scan is persisted.
- The product-list waiter exits promptly if an unavailable/empty notice appears while Temu is loading.

Testing: see `tests/shop-empty.test.mjs`. Live Temu DOM behavior must still be verified in Chrome.

# v0.2.6 — Restrict competitor scan to shop items above Top picks for you

- Add a hard visual boundary at the **Top picks for you** heading (also supports plain div/span headings and analogous recommendation labels).
- Restrict product cards AND See more button candidates to the seller's product section **above** that boundary. Do not record recommendation items, even if the shop and recommendations share `.js-goods-list` wrappers.
- Preserve the v0.2.5 live DOM refresh, automatic/manual See more handling, partial-scan warnings and declared shop-count verification. If shop count is 94 and the accessible shop grid contains 60, return **partial**; never fill the remaining 34 from recommendations.
- No changes to Seller Queue/Editor, pricing, Teebiz, multi-Mall history, Product Library, permissions or IndexedDB schemas.
- Add targeted shop-scope regression tests for separate and shared grids, recommendation-only pages, plain-text headings and both See more controls.

---

# v0.2.5 — See more actual-target activation & shop count verification

- React/SPA-aware See more click: try the visible center-hit element, then a pointer/mouse fallback.
- Support native buttons, role controls and text-only div/span See more variants.
- Read the declared `Search all N items` count; do not mark a partial Scan All complete when fewer source Goods IDs are found.
- On a blocked synthetic click, allow one manual See more click while the scanner watches for new items; no rescan needed.
- Preserve confirmed partial records and their metadata. No changes to Seller, Teebiz, Pricing, Library or permissions.
- Add 7 pure/mock-DOM tests and retain all previous regression tests.

---

# v0.2.4 — Robust See more scan recovery (baseline v0.2.3)

- Re-detect current live `.js-goods-list` nodes on every expansion check; support React node replacement and adjacent lazy-loaded product-list fragments. Preserve Goods ID collection order and recommendation-section exclusion.
- Replace smooth scroll with instant scroll + live button re-detection; recognize scroll-triggered additions independently of button clicks.
- Retry a non-responsive `See more` at most once, subject to existing scan limits. If no new IDs appear, persist discovered products in **PARTIAL** state with warning, never falsely mark a full-shop scan complete or drop everything collected.
- Add optional ScanSession `complete` and `warning` metadata with validation, partial status in the Research Dashboard and an explicit warning overlay in the shop tab. Cancel continues to discard unfinished scans.
- Keep IndexedDB schema, Product Library, Teebiz, Pricing, per-Mall history, Seller Scanner, Editor and Submit untouched. No permissions added.
- Node regression: 99 passing; Chromium DOM checks are opt-in because the container headless browser did not start reliably.

# v0.2.3 — Product Library selected-item deletion (baseline v0.2.2)

- Dedicated Delete mode with independent multi-page checkbox selection and Delete selected (N) action in 02 / SELECTION. Existing Listing selection / Clear controls remain separate.
- Atomic IndexedDB research-product deletion through a new background command; require exact validated Source keys and confirmation. No data deletion on an error/stale selection.
- Keep immutable multi-Mall Submit receipts, Seller batches, current Queue progress and scan-session metadata intact.
- Block deletion during running/paused/ready Seller queue, Research scan and Teebiz lookup; allow cleaning completed/idle research records, including Submitted products.
- No new schema or permissions and no changes to scanner, Editor, Main Image upload, Submit Verification or Pricing Calculator.

# v0.2.2 — Scan All Item and paginated Product Library (baseline v0.2.1)

- Add `Scan All Item` to 01 / RESEARCH while retaining the current `Scan Top Sales` button and its Sold-only behavior.
- Pass the research scan mode from Dashboard → Background via a validated command and an injected collector configuration handshake. A single `public/collector.js` implementation handles both modes; there is **no duplicated scanner**.
- All Items collects products with/without Sold in observed web order, clicks See more until exhausted, supports lazy-loaded content and reports progress. Partial results from cancelled, failed or capped scans are not committed.
- Expand `normalizeScan` and typed ScanSession/SourceProduct with optional `scanMode`/`productsCount`, keeping existing IndexedDB name/version, product keys and all data receipts unchanged.
- Add `src/dashboard/pagination.ts` for deterministic pages of 25, filtered total, compact page links and clamping. Checkbox in table header selects the *current page*; Select All and Top N remain across filtered rows and Teebiz works on full filtered list.
- Display `—` where Sold was not present and rename top-sales-rank heading to `Rank / Order` to distinguish All Items page order from Top Sales rank.
- Only research scanner and dashboard/database normalization changed; no changes to Seller QueueEngine, Seller page scanner, image uploader, Submit verification, Teebiz adapter, Pricing Engine or multi-Mall history.
- Live shop coverage not yet verified; offline tests and browser UI simulations are required prior to running a large scan.

---

# v0.2.1 — Suggested Base Price (baseline v0.2.0)

- Add **Suggested Base** directly after the competitor **Price** in `02 / SELECTION` (8 columns total).
- New pure `src/pricing/competitor.ts` calculates `ceil_cents(Price / (0.70 * 1.271))` using the observed 30% promotion and estimated 27.1% public display markup from the supplied sample. Default target discount is 0%. This is a market-reference estimate, not a known Cost or guaranteed profit.
- Per-row manual edit with `Auto` reset. Manual value is saved as optional `SourceProduct.pricing` metadata in the **existing** IndexedDB products object store. Missing Price leaves the Auto estimate blank.
- Rescans preserve manually saved Suggested Base; automatic values always reflect the latest scanned Price. Teebiz updates, Seller Mall switches, `Clear queue`, and existing Submitted receipts are unaffected.
- Add `SET_SUGGESTED_BASE` message to the Dashboard's background controller, validated before database write. Source data stays independent of Seller Mall ID.
- Not wired to Seller Editor or Base Price automation in this release. Seller Queue, Submit, Image Upload, Teebiz, and per-Mall duplicate protection remain unchanged.
- UI/table regression and pure pricing tests added; offline environment cannot verify live Temu buyer markup changes.

---

# v0.2.0 — Standalone Pricing Calculator (baseline v0.1.9)

- Add independent full-page **Pricing Calculator** in a separate Chrome tab, accessible from the Dashboard toolbar.
- Implement reusable `pricing/engine.ts` with all Excel B11–B25 formulas and E26/E30 promotion pricing.
- Enforce post-promotion discount gap <= $3 below unrounded B24 using cent rounding and automatic upward Base Price adjustment.
- Add editable Cost, Shipping, Warehouse, Risk, Profit MIN/MAX, ROAS MIN/MAX, Base multiplier, Promotion, Max gap; persist settings and last Cost in `chrome.storage.local`.
- Display Suggested MIN/MAX, Base Price, price after discount, gap, complete Excel scenario breakdown, and profit/loss estimates; Copy Base Price button.
- Publish pure `calculateBatchPrices` API for future batch listing with per-product verified Cost; **no Seller price changes in this release**.
- Preserve original Product Library, Top Sales Scanner, Teebiz Source Link, Seller pagination, Upload/Submit, per-Mall duplicate ledger and queues. No IndexedDB schema change or new permissions.
- Add `tests/pricing-engine.test.mjs` and browser visual smoke test. Existing regression tests remain.

---

# v0.1.9 - Per-Seller-Mall duplicate protection (based on v0.1.8)

- Separate immutable IndexedDB `listingHistory` object store, keyed by `sellerMallId:sourceGoodsId`; database version bumped from 1 to 2 without deleting existing Product Library, Teebiz sources, scans, or queue.
- Seller Mall ID selector (default `741070853918431`), displayed in 03 / LISTING. Dashboard shows 02 / SELECTION availability for this selected Seller Mall. Source Goods IDs already Submitted for the selected Mall are disabled; available again for a different Mall.
- Full Seller target scan and batch creation are tagged with the selected Mall ID. The batch locks that ID, and verified submission receipts inherit the locked ID (never a later UI selection).
- Backend checks duplicate history again at start, rejects duplicate Source Goods IDs even under different competitor Mall keys, and does not depend on UI checkbox state for safety.
- One-time idempotent migration: old `completionHistory` receipts and legacy product `usedAt` values are attributed to the previously confirmed Mall `741070853918431`. Migration marker is written only after the new records commit. Old records are kept for recovery and auditing.
- New receipts are appended after Submit confirmation. Clear queue keeps them. Rescanning Top Sales / looking up Teebiz does not modify them. JSON Backup now includes the `listingHistory` store (format version 2).
- Original Top Sales parser, Teebiz Lookup, pagination, Editor/Upload/Submit/Retry and timing modules are not modified.
- This protects against duplicates submitted by this extension. Prior manual listings or source duplicates with different Goods IDs require a separate reconciliation feature.

# Changelog

## 0.1.8 - Product Library compact title / Sold column UI

- Keep the complete original product title as stored/linked; display a maximum of two lines with truncation in `02 / SELECTION`, and show the full title on hover.
- Give the Sold column a reserved width and `white-space: nowrap` so values such as `11 sold` remain on one line.
- Set predictable Product Library column widths at common dashboard widths; the table scrolls horizontally at narrower widths rather than compressing Sold.
- No changes to Top Sales Scan, Price, Teebiz Source Link lookup, IndexedDB schema, Seller target scanning, queue, Editor, upload or Submit.
- Extends offline UI regression tests; live dashboard rendering should be checked in Chrome.

## 0.1.7 - Teebiz Source Link lookup

- Dedicated `src/teebiz/parser.ts`, `content.ts` and `lookup.ts`; independent of Seller editor/queue.
- Manual one-time Teebiz login in Chrome, targeted optional host permission and one reusable lookup tab.
- Lookup exact competitor Goods IDs, read only `open source` or `data-source-link`; unique links per variation, blank if none.
- Durable lookup cursor with Stop/Resume, auth/error status and periodic MV3 alarm recovery.
- Add **Source Link** column to Product Library; preserve existing `usedAt`, scan history and queue on rescan.
- Version 0.1.7, regression fixtures for matching Goods ID, absent links, fallback, duplicate sources and invalid URLs.
- No changes to Seller Editor, image upload, pagination or Submit verification.

## 0.1.6 - Main Image preview recognition hotfix

- Fix `UPLOAD_NOT_CONFIRMED` when uploaded Main Image is visibly present but Temu remounts the upload tile in React. Record the first tile coordinates before assignment; inspect that same visual tile, not the next empty `uploadWrapper`.
- Accept fully decoded `blob:` and `data:` image previews when Save is enabled and no upload progress remains; wait for UI stability. Still verify Save by modal closure and `carouselCount() === 1`.
- Add more actionable upload diagnostics and safe pre-Save Retry path that re-runs the description step without resetting the batch.
- Keep the Top Sales scanner, Price, Seller pagination, source database and full Queue/Submit confirmation unchanged. Teebiz source-link lookup remains planned separately.
- 39/39 offline tests passed; live Temu upload not yet re-verified.


## 0.1.5 - Current Price in Product Library
- Read only the direct `[data-type="price"] > span` text on a competitor product card; ignore the duplicate `aria-hidden` decorative price.
- Persist one `price` value (USD number) and `priceText` (original display) in IndexedDB and export backups. No market price/discount fields are stored.
- Add a **Price** column between Sold and Top sales rank in the Product Library; unknown prices show `—` instead of a guessed value.
- Existing library records remain intact; rescan the competitor shop to populate prices on items collected by older versions. Used/Submitted receipts are preserved.
- Keep Seller pagination, queue order, image upload, editing and submit verification unchanged.
- Add price extraction, normalization, legacy-data and table regression tests.


## 0.1.4 - Single-page Seller scan (< =25 rows, no page navigation)
- Fix `SELLER_PAGINATION_UNCERTAIN` for Temu Incomplete lists that fit on one page and show only `25 each page`.
- Distinguish the page-size selector from true pagination page numbers and Prev/Next buttons.
- Read the rendered Seller footer total reliably even when sibling elements are concatenated in `textContent`.
- Accept a complete scan when unique Seller rows read match Temu's verified total; continue to reject partial multi-page scans.
- Keep full multi-page navigation, eligible filtering, global row order, Editor workflow, database keys, and Manifest permissions unchanged.
- Add one-page 23/25, page-size dropdown, and multi-page 31/2 regression tests. Offline suite: 30/30 passed.
- Live Seller one-page confirmation is still required after update.


## 0.1.3 - Full Seller pagination and eligible target queue
- Identify the active page from DOM/class/CSS and Next from page number or icon-only pagination controls, without relying on URL changes.
- Reset to page 1 and scan page by page, confirming each navigation with changed Seller Goods IDs.
- Cross-check all discovered rows against Temu's displayed total when available; refuse to save incomplete/ambiguous snapshots.
- Save only eligible Seller targets while tracking scanned/filtered/page counts for a Dashboard queue preview.
- Process targets in global Seller row order, consume a source only on verified Submit, preserve unconsumed sources when targets run out.
- Auto-unselect source products once marked Submitted. No changes to image upload or Editor Submit contract.
- Offline tests expanded to 26, including pagination DOM fixtures and two-page / source-exhaustion queue cases.
- Live Seller pagination has not yet been verified.

## 0.1.2 - Canonical Temu image URLs / upload assignment checks
- Strip only the known `?imageView2/...` CDN thumbnail transformation from `img.kwcdn.com` raster-image URLs before storing newly scanned products and before downloading older saved products.
- Preserve signed/other query strings and other domains.
- Verify the file input accepted the selected file before journaling upload assignment.
- Add URL normalization and scan persistence regression tests.
- No guarantee of live Temu upload compatibility; investigate if UPLOAD_NOT_CONFIRMED persists.

## 0.1.1 - Seller Incomplete detection hotfix

- Fix CSS-based active `Incomplete` tab detection (underlined/dark tab label).
- Safe fallback: explicitly navigate to Incomplete and wait for stable rows if active state is not exposed by DOM attributes.
- Probe multiple Seller Products tabs; do not accidentally select the first inactive tab.
- Keep source selection, IndexedDB, queue, Goods ID identity checks, and Submit workflow unchanged.
- Regression tests added for selected tab styles and multiple tabs.

## 0.1.0 - Initial integration

- Top Sales scanner, local database, extension Dashboard, dual source/target queue, Seller Editor integration.
