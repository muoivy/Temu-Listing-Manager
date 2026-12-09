## v0.3.2 — Snapshot-driven Seller Edit and owned-Editor Submit proof

- `src/background/engine.ts` owns the **single queue path** for Seller target
  reservations: the order and eligible flags come from the verified Incomplete
  snapshot in `AppState.targets`. There are no repeated Products-page preflight
  reads in a normal run; each target opens via `openWork` and is checked by
  `assertProduct(goodsId)` in the owned Editor tab.
- `src/content/adapter.ts` keeps the Submit-intent journal and MutationObserver
  that captures a fresh, explicit success notification. `CHECK_SUBMISSION`
  with `lookup=false` reads only the watcher/journal; it does **not** promote a
  status from the Products table. `src/background/engine.ts` accepts automatic
  evidence only from the owned work tab with kind `success-message`.
- A normal Submit never requests or refreshes an anchor Products tab. The
  prior cross-page read-only lookup (`seller/submission-locator.ts`) remains
  available **only** when the user explicitly clicks `Check result` for a
  paused, uncertain Submit (and for legacy v0.3.1 recovery).
- Unverified Submit stays Paused and cannot be retried; previously completed
  receipts are never rewritten. A changed/inaccessible editor after the
  original snapshot pauses instead of silently marking success or switching
  to another Goods ID.
- Durable storage remains AppState schemaVersion 2; optional historic
  `refreshListing` values do not control the new queue path. No database
  migration or new Chrome permissions.


# v0.2.8 Research and selection boundary

`public/collector.js` is the single full-shop DOM adapter. It never applies
Sold/Price/Source/Submitted filters. It validates shop scope, excludes
`Top picks for you`, expands shop See more when possible and sends a scan
snapshot to `normalizeScan()` for origin and Goods ID validation.

`src/library/filter-sort.ts` is a pure, extensible presentation layer. It
uses the persisted `SourceProduct` rows without schema mutations and resolves
Submitted against the selected Seller Mall ID. Missing Sold or Price is
explicit; sort tie breaks are stable by Mall and scan order.

`src/dashboard/index.ts` owns transient filters and cross-page checkbox
selection, with independent deletion selection. `Sort By` is snapped at
**batch creation**, not changed after a job starts. The backend
`validateSelectionOrder()` checks duplicate/mixed-shop sources and retains the
verified submitted order in its durable QueueEngine batch.

These seams allow future research filters and inventory matching without
editing the collector, IndexedDB schema or Seller Editor. Old scan metadata
with `scanMode: "Top sales"` is retained for historical records but cannot
start a new Sold-only scan.

---

## Product Library cleanup (v0.2.3)

- `src/library/deletion.ts`: pure validation for the selected competitor Source keys and a safety policy that blocks deletion while Seller Queue, scan or Teebiz jobs could access those records.
- `src/dashboard/index.ts`: independent, transient `deleteChosen` checkbox selection in Delete mode, preserving the existing listing `chosen` set and per-Mall Submitted locks. Pagination/filters operate on the current mode. The user must explicitly confirm the selected removal count.
- `src/background/index.ts`: `DELETE_LIBRARY_PRODUCTS` only, from the trusted Dashboard origin, serialized with other Dashboard commands; reconciliation of old Seller receipts happens **before** removal.
- `src/database/indexed-db.ts`: deletes only from the `products` store within one validated transaction. The `listingHistory`, `batches`, `scanSessions` stores and durable Seller engine state are never deleted. No IndexedDB schema version change.
- Re-scan may add the deleted Source Goods ID back to the Library; immutable per-Mall Submitted receipts still prevent duplicate listing on affected Mall IDs.

## Research modes and selection pagination (v0.2.2)

- `src/scanner/scan-mode.ts`: scan mode definitions and pure normalization sorting for Top Sales vs All Items.
- `public/collector.js`: one scan adapter, mode requested from the background service worker before starting. Top Sales requires verified sort and Sold > 0; All Items accepts no-Sold cards and continues See more until the listing is exhausted (or safe limit). Verification/CAPTCHA must be resolved manually; no bypass is attempted.
- `src/background/index.ts`: mode-specific scanner authorization via `TEMU_SCAN_CONFIG`, `TEMU_SCAN_PROGRESS`, `TEMU_SCAN_RESULT`. Only one research scan may run at a time. A mismatched mode is rejected before IndexedDB changes.
- `src/database/models.ts`: Mode-specific validation, sold-only vs all-items filtering and ordering. `SourceProduct.scanMode` and `ScanSession.scanMode/productsCount` are additive optional fields; no new IndexedDB store or version migration.
- `src/dashboard/pagination.ts`: page slice (25), page numbers and clamping. `visibleProducts` always means *all filtered* products, `pageProducts` means at most 25 rendered records. Teebiz actions, Select All, Top N and Listing Queue remain based on the full filtered or explicitly selected sets.
- `Scan All Item` depends on what Temu exposes in the chosen shop list. If the shop shows category-specific results, the operator must switch to All products. A complete scan does not bypass restrictions or guarantee undisclosed/virtualized data.

# Architecture v0.1.5

```
Temu Shop Tab --inject collector.js---> Background scan validation
                                    |-> IndexedDB products / scanSessions
Chrome Dashboard Tab -------- Manager Commands / Product Selection
                                    |-> Seller Target Scanner (content script)
                                    |-> Seller Target Snapshot
                                    |-> LOAD_BATCH selected sources
                                    |-> QueueEngine (durable state)
                                          |-> Seller Products INSPECT_LISTING
                                          |-> Product Editor + Tab 1 recovery
                                          |-> DESCRIPTION -> UPLOAD -> TABS 2-5
                                          |-> SUBMIT -> CHECK_SUBMISSION -> CLOSE
                                          |-> completionHistory -> IndexedDB used receipt
```

## Module responsibilities

| Module | Responsibility |
|---|---|
| `public/collector.js` | Adapted Top Sales v1.0.4 collector. No Sheets POST. Returns DOM scan payload. |
| `src/database/models.ts` | Normalize scan input, verify Mall ID/source URL, sort/validate products. |
| `src/database/indexed-db.ts` | Product/scan/batch persistence, sync completion receipts, JSON export. |
| `src/seller/target-scanner.ts` | Read Seller rows with exact Status and green Base price validation. |
| `src/seller/pagination.ts` | SPA pagination adapter: page number, icon-only next, navigation confirmation and reset to page 1. |
| `src/seller/scan-policy.ts` | Reject incomplete/ambiguous Seller scans before saving any target snapshot. |
| `src/content/adapter.ts` | Adapted v0.3.2 Seller editor, preflight, upload and Submit proof. |
| `src/background/engine.ts` | Single-item ordered queue, source reservation, skip target, durable step checkpoint, recovery. |
| `src/background/chrome-gateway.ts` | Seller Chrome tab ownership and editor Tab 1 recovery. |
| `src/background/index.ts` | One command router for Dashboard, collector, Seller evidence; lifecycle and image permissions. |
| `src/dashboard/` | Full-page browser tab UI, product list selection and queue progress. |

## Seller target discovery (v0.1.3)

- A full Seller scan is explicit and is performed before the batch starts.
- `RESET_TARGET_PAGE` returns the visible table to page 1.
- `SCAN_TARGET_PAGE` captures the current page plus the optional Seller footer total, current page number, Next and pagination ambiguity.
- `NEXT_TARGET_PAGE` advances the Temu SPA page and waits for Goods IDs to change (URL is irrelevant).
- The Background aggregates rows with a cross-page duplicate guard and compares the count to the Seller total when available.
- Only `eligible=true` rows enter the durable target snapshot, preserving original page and global row order. Ineligible rows are counted but never reserved.
- A snapshot is usable for new batches only if `complete=true`; legacy v0.1.2 snapshot requires a fresh scan.
- Any unresolved selector, page limit, duplicate ID, unexpected total or navigation timeout fails closed; no partial snapshot is persisted.
- Preflight re-checks the current Seller row (including page-2 goods IDs via targeted search) before opening the Editor.

## Source/Target separation

- `sourceKey = mallId:sourceGoodsId`: unique research product; rank and sold belong to competitor scan.
- `QueueItem.key`: immutable source+batch identity. `goodsId` is initially empty.
- `SellerTarget.goodsId`: Seller ID discovered by target snapshot, never manually mapped.
- Before *preflight*, engine reserves one target and increments durable `targetCursor`.
- On known invalid target, reserve/skip is recorded and current source retains its place.
- On verified Submit, target is completed, and source receipt is recorded.
- Uncertain Submit is never replayed; queue pauses until verified.

## Error classes

- Safe skip: clearly recognized `LISTING_IN_PROCESS`, `LISTING_NOT_EDITABLE`, `LISTING_NOT_ELIGIBLE` or invalid snapshot row.
- Pause: `LISTING_NOT_FOUND`, changed DOM, image preflight error, unexpected editor tab, timeout, unclear Submit, unsafe tab ownership.
- Target exhaustion: Pause with source preserved (not Success).

## Upgrading

1. Keep old extension installed separately.
2. Bump project version in `public/manifest.json`, `package.json`, and `src/shared/config.ts` together.
3. Add/modify adapters without changing `QueueEngine` submit-proof contract.
4. `IndexedDB DB_VERSION` requires additive `onupgradeneeded` migration when adding stores.
5. Do not change `schemaVersion` of durable AppState without explicit migration and tests.
6. Add regression tests before changing Seller selectors, image upload or submit flow.

## Planned extension seams

- `ProductLibrary` can support image metadata/preflight and multi-image gallery.
- `SellerTargetScanner` can support additional known pagination controls / server APIs if authorized.
- `SellerEditor` can support brand policies and pre-populated gallery handling.
- Backup import/restore must validate schema and receipts before replacing active state.
- Batch history UI may be added without changing source vs target identity.


### Seller page-size vs pagination (v0.1.4)

`src/seller/pagination.ts` is solely responsible for recognizing true Seller page navigation.
Temu may render a `25 each page` dropdown while hiding the numbered paginator for <=25 items.
A numeric page-size control is explicitly excluded from page-number discovery.
`src/seller/scan-policy.ts` accepts a scan as complete whenever the unique scanned
row count matches Temu's verified footer total, even if pagination metadata is
absent/ambiguous. It still fails closed on partial snapshots and inconsistent totals.
This change does not introduce a parallel scanner or duplicate queue logic.

### Competitor Price (v0.1.5)

`public/collector.js` reads **only** the direct child `span` of `[data-type="price"]`, ignoring the `aria-hidden` duplicate styling and other price concepts. `src/database/models.ts` validates the displayed USD text and persists `{price,priceText}` on each `SourceProduct`. Data lives in the existing IndexedDB `products` store (an additive optional field; no store/schema migration needed). Old records show an em dash until refreshed by a new scan. `saveScan()` continues preserving `usedAt` and `targetGoodsId` on matching product keys. Dashboard renders this field between Sold and Rank; it is strictly research metadata and is **never sent to Seller Editor**.

### Teebiz Source Link adapter (v0.1.7)

`src/teebiz/parser.ts` is the pure DOM model adapter for Teebiz's signed-in Listings table. It identifies columns by headers, matches exact `goods_id:` in the product cell, and reads href(s) from `open source`, falling back to `.btn-edit-source[data-source-link]` when needed. A missing link yields `links:[]`; a missing table yields `not_ready` and is **not** treated as no source. Password/login pages are rejected.

`src/teebiz/content.ts` runs in an isolated world after an approved navigation and answers read-only messages. `src/teebiz/lookup.ts` owns a dedicated tab, durable `chrome.storage.local` lookup job, `chrome.storage.session` tab id and alarm-driven wakeup. It never imports or calls `QueueEngine` or seller page adapters.

Data stays in the existing `products` IndexedDB object store as optional `SourceProduct.teebiz` (`links/status/checkedAt`), so no schema migration is needed. `saveScan()` preserves old source metadata in addition to success receipts. Dashboard's Source Link cell uses safe `http(s)` external links, and is truly blank when Teebiz has no verified source.

The Teebiz tab uses the user's signed-in Chrome session: no credentials are stored, no login bypass is attempted. A login expiry pauses the lookup for user intervention. Live DOM verification remains a post-install test.

## v0.1.9 Per-Mall listing ledger

- `src/listings/history.ts`: canonical Seller Mall + source Goods ID keys, validation, legacy conversion and submission filtering.
- `src/database/indexed-db.ts`: IndexedDB upgrade 1 -> 2, append-only `listingHistory` store and Mall index, backup export.
- `src/background/index.ts`: one-time legacy migration and confirmed-receipt reconciliation, server-side duplicate check; binds Seller snapshots and batches to a Mall.
- `src/background/engine.ts`: locks Seller Mall in durable batch state and stamps confirmed receipts; original five-tab edit algorithm is unchanged.
- `src/dashboard/index.ts`: Mall-scoped selection state, dedicated Seller Mall field, and revalidation before starting.

Existing v0.1.8 `usedAt` metadata remains available only for one-time migration; it is not used as the multi-shop selection lock. Existing `completionHistory` keyed by target Goods ID still protects a target against repeat Submit. The new ledger prevents repeat use of a **source** Goods ID in the same **Seller** Mall. These are distinct safeguards.


## v0.2.0 — Isolated Pricing Calculator

See [PRICING_ENGINE.md](PRICING_ENGINE.md) for formula provenance, defaults, guardrail logic, new `pricing.html` entrypoint, independent Chrome local storage keys and the future batch pricing integration interface. There is no call from the Pricing page to Seller Queue or Editor, and the extension permissions / IndexedDB schema stay unchanged.


## v0.2.1 — Competitor Suggested Base (independent, no Seller write)

- Pure estimation: `src/pricing/competitor.ts` (`suggestedBaseFromCompetitor`, `validateBaseOverride`, `basePriceForLibraryProduct`). Defaults since v0.3.5: $3 estimated platform add-on, $0 target buyer-price difference, Base + add-on model (no promotion); a promotion-aware mode exists but is opt-in. Auto assumptions use independent Chrome local storage V2 and do not affect Manual overrides. Output remains an estimate without known Cost.
- Data: `SourceProduct.pricing?: {manualBasePrice,updatedAt}` in the existing `products` IndexedDB store. No schema migration required. `saveScan()` retains `pricing` from previous record; Teebiz update uses spread-preserving metadata. Backups include this optional field automatically.
- Controller: `DashboardCommand.SET_SUGGESTED_BASE` -> `saveSuggestedBaseOverride` validates USD cents and writes a single product. `null` removes override.
- UI: Product Library adds 8th table column directly after Price; field toggles Auto/Manual. Periodic Overview fingerprint includes manual price so changes reflect without unnecessary rerenders.
- Does NOT extend InputItem, QueueItem, Seller Editor, Seller Base Price setter or any Submit logic. Future wiring requires explicit user confirmation and seller-side DOM verification.

## Submission verification (v0.3.1)

`src/seller/submission-locator.ts` is a read-only adapter shared by the content
worker. It uses the common `seller/listing-locator.ts` and
`seller/pagination.ts` helpers but never invokes `DESCRIBE`, `UPLOAD_MAIN`,
`ADVANCE` or `SUBMIT`. The search field is not used for finding a submitted
Goods ID. The adapter checks Incomplete first and All second, and verifies
an exact Goods ID with an explicitly allowed status. Missing rows, zero-row
tables, stale filters and uncertain page navigation do not constitute success.

`CHECK_RESULT` is a QueueEngine command available exclusively for a paused,
unverified Submit. It runs read-only `CHECK_SUBMISSION`; when evidence passes
ownership, Goods ID and timestamp checks, it commits `submitConfirmed` and
moves the item to the existing `close` checkpoint. The operator can then
Resume; the original `SUBMIT` command will never be issued a second time.
The original run ID, queue item key, Mall ID and historical receipts persist.
