## v0.3.2 — Direct Seller Editor / no automatic post-submit lookup

- [x] Mock 50-source queue on three Seller pages: all 50 Goods IDs opened in
  the recorded target order, no `INSPECT_LISTING`, no Products anchor.
- [x] Editor success notification records a confirmed Submit and moves on.
- [x] No editor proof: pause `SUBMIT_RESULT_UNKNOWN`, retain attempted Submit,
  keep the next item pending and never click Submit again.
- [x] The explicit `Check result` command is the only path permitted to run
  legacy read-only Seller Products cross-page lookup.
- [x] Product Library, Mall receipts, old completed items and existing storage
  formats remain unchanged.
- [ ] **Live Temu:** One item submits and produces recognizable success text
  in the owned Editor. Confirm no Seller Products reload after Submit.
- [ ] **Live Temu:** Multi-page Seller snapshot, then 3+ items in sequence.
  Confirm correct Goods IDs even while previous ones change review status.
- [ ] **Live Temu:** An Editor refusing a changed-status item pauses instead
  of editing a different target or silently recording Success.
- [ ] **Live Temu:** Previous `SUBMIT_RESULT_UNKNOWN` checkpoint reconciles
  safely through Check result; do not click Submit a second time.

## v0.3.1 — Submission verification with pagination

- [x] Unit: find exact Goods ID in Incomplete page 3 and verify In process.
- [x] Unit: missing Incomplete target but matching All page 2 is accepted only with explicit post-Submit status.
- [x] Unit: visible target lacking approved status, absent target and ambiguous pagination are NOT treated as Submit success.
- [x] Unit: an empty Incomplete table with verified 0 total can continue to All.
- [x] Engine: an interrupted Submit cannot be retried; Check result is read-only; verified result can Resume without an additional Submit.
- [x] Detect All / Incomplete navigation underlined tab state.
- [ ] **LIVE TEMU:** After an ordinary Submit, verify an item in Incomplete page 2/3 transitions and continues the batch.
- [ ] **LIVE TEMU:** Item moves out of Incomplete into paginated All: verify exact Goods ID/status, no `No products found` false negative.
- [ ] **LIVE TEMU:** On current paused item #26, Check result and Resume preserve the preceding Success receipts and do NOT click Submit again.
- [ ] **LIVE TEMU:** A truly missing item stays Paused and the diagnostic code explains whether pagination/filtering was uncertain.

## v0.3.0 Seller cross-page preflight

- Run `npm test` including `tests/listing-cross-page.test.mjs`.
- On a Seller account with 54 Incomplete rows and page size 25, read all Seller
  pages and create a small source batch that crosses page 1 to 2. Confirm the
  engine visibly selects the correct numbered page and opens the exact Goods ID.
- Pause with an error on page 2, refresh Seller Products so it returns to page
  1, then Retry: the engine must navigate by ID and preserve previous receipts.
- Repeat with page size 100 and with an item on page 3.
- Verify failure modes: disabled Next, manually active search filter, changed
  Goods ID status, and missing Goods ID. No unintended Edit or Submit allowed.

## v0.2.5 — See more actual click and 94/94 completeness

1. Open a live shop that shows `Search all 94 items` and has See more; start Scan All and verify 94 distinct Source Goods IDs are obtained or a **PARTIAL SCAN**, never a misleading complete count of 60.
2. Check the direct-center click and fallback pointer sequence on normal buttons and on unlabelled div/span controls.
3. Verify the scanner does not click a See more control hidden behind a different visible element or in recommendations.
4. If Temu ignores synthetic events, manually click See more **while scan is still running** and confirm the existing scan resumes without clearing Product Library.
5. Verify Scan Top Sales Sold-only behavior, Seller Queue, Teebiz, Pricing, submitted history and existing selected items remain unchanged.
6. Headless Chromium DOM test is opt-in; its result must be reported separately from Node tests.

---

## v0.2.4 — See more recovery

- [x] Source and normalization checks: React replacement/list continuation use live document, scanned goods remain unique, a timed-out See more has `complete=false` and a capped warning.
- [x] Scanner continues with Top Sales Sold-only and All Items mixed Sold/no-Sold modes.
- [x] A full/legacy successful scan is still `complete=true`; partial scan is not reported as success and does not wipe existing Submitted/Teebiz data.
- [x] 99 offline tests passed (5 optional Chromium DOM tests skipped because the headless Chromium process hung in this environment).
- [ ] **LIVE TEMU:** On a 94-item shop with See more, validate all 94 products are captured and Scan status is success.
- [ ] **LIVE TEMU:** If See more does not load, validate the Library contains at least the initially read products and the Research status is `partial`, not a misleading `success`.
- [ ] **LIVE TEMU:** On Sort by Top sales, validate Sold-only behavior and deterministic ranking after See more.
- [ ] **LIVE TEMU:** After a retry/rescan, confirmed Submitted history, Source Links and manually edited Suggested Base are unchanged.

---

## Product Library Delete mode (v0.2.3)

- [x] Validate Source product keys, reject invalid, duplicate or oversized deletion requests.
- [x] Safety policy: block while Seller queue Running, Pausing, Paused, Ready; research scan running; Teebiz lookup running.
- [x] Separate Delete mode selection from Seller listing; support current-page checkbox and full filtered Select All across 25-item pages.
- [x] Deletion requires confirmation, removes research rows only and preserves listing receipts / multi-Mall submitted state.
- [ ] Live Chrome/Temu: delete selected research records, refresh, confirm they are absent; rescan and confirm existing Submitted history is still enforced.
- [ ] Live Chrome: switch modes, confirm Listing selection does not accidentally become deletion selection.

## v0.2.2 research + Product Library pagination

Offline checks:
- [x] Top Sales continues to require Sold > 0, ranks by Sold and ignores no-Sold cards.
- [x] All Items reads Sold and no-Sold entries, preserves shop visual order and accepts non-Top-sales sort.
- [x] Scan mode handshake rejects unknown/mismatched modes, with no partial database writes.
- [x] 53 products are stored and presented in deterministic order; pages of 25 render as 25 / 25 / 3.
- [x] UI test with 54 products in Chromium: 25 / 25 / 4 rows, checkbox header selects current page only, selected state persists, Select Top 50 chooses across pages, search resets to page 1.
- [x] Mocked Chromium competitor shop: Top Sales saves two sold products, All Items continues through See more and saves five (including no-Sold).
- [x] Regression tests cover previous Price, Suggested Base, Teebiz lookup, Seller pagination and queue engine.

Live checks to perform in Chrome:
- [ ] Shop's All products view: press Scan All Item, verify item count and 25/page pagination for actual product cards.
- [ ] Scan a shop containing one or more See more buttons and products missing Sold, verify that all reachable cards are saved exactly once.
- [ ] Scan Top Sales again afterward; verify preexisting no-Sold library records remain and Submitted/Teebiz/manual prices are intact.
- [ ] Test Stop while a long shop scan is active: no partial result is committed.
- [ ] Verify Teebiz lookup still targets the full filtered set, irrespective of the currently selected Product Library page.

# QA Test Plan (manual live validation required)

## Already covered offline

1. Source `Sold > 0` filtering, source dedupe, sold descending order.
2. Scan mall ID verification and non-Temu host rejection.
3. Seller eligibility only for exact `Product to be completed` + Base price green check.
4. Price numeric text not required for eligibility.
5. Ineligible snapshot row does not consume source.
6. Row becoming `In process` between snapshot and preflight is skipped, source retained.
7. If targets exhausted, Pause and preserve remaining source.
8. On confirmed Submit, source 1 -> first eligible target; source 2 -> next eligible target.

## v0.1.1 Incomplete navigation regressions

- [x] Unit fixture: active Incomplete styled via CSS underline + dark text only (no aria-selected or active class).
- [x] Unit fixture: Active selected via CSS, Incomplete visible but not selected.
- [x] Unit fixture: no selected visual marker -> unknown, not guessed.
- [x] Multiple Seller Products tabs: prefer proven Incomplete tab over the first tab.
- [x] Multiple ambiguous Seller tabs: do not guess, give an actionable error.
- [ ] Live Temu CSS/DOM on user Seller account: must be verified after upgrading.
- [ ] Real Seller scan: confirm eligible/noneligible totals from Status and Base price.

## Required live tests (not run in this environment)

### Scan

- [ ] On competitor shop Top sales, scan 10+ products: Title, link, image, Sold, Rank in correct order.
- [ ] Rescan same shop: no duplicates; previously used products stay marked.
- [ ] Test a shop with Sold=0 cards and with `See more`.
- [ ] Test two shops; verify shop selection does not merge sources into one batch.

### Seller target discovery

- [ ] Open `Products -> Incomplete` with no search query. Verify exact row order.
- [ ] Rows with `Product to be completed + green tick` are eligible.
- [ ] `In process`, missing tick, other status => Skip.
- [ ] Multiple Seller pages; verify Next page selector, ordering and page boundary.
- [ ] Unknown pagination => show warning, no speculative navigation.

### Editor

- [ ] Test a single listing with empty Main Image. Verify Tab 1 when Temu opens editor at Tab 5.
- [ ] Verify Product name and Main image uploaded from authorized source.
- [ ] Verify Next tabs 2-5, Submit click and actual confirmation.
- [ ] Check `In process` target discovered after snapshot and before Edit is skipped without source consumption.
- [ ] Pause / Resume and browser restart mid-run, especially after Submit intent.
- [ ] Verify editor tab ownership guard does not close user-owned unrelated tab.
- [ ] Test invalid/thumbnail image (<480px or non-square), no source marked Success.

**Run with 1 selected item first, then 3, then a larger batch only after these checks pass.**

## v0.1.2 image URL & Main Image upload checks

- [x] Normalize known imageView2 AVIF transformation for img.kwcdn.com image-path URLs before storing new scans.
- [x] Normalize legacy saved source image URL again when downloading for upload.
- [x] Preserve unknown/signed query strings and different hosts.
- [x] Verify that file input contains the correct assigned File before journaling that assignment.
- [x] Regression suite and generated runtime syntax checks pass.
- [ ] Live Temu: open a compatible, authorized Incomplete item and verify the Main image preview appears as a PNG/JPEG and Save is confirmed.
- [ ] Live Temu: verify React upload UI responds to the file-input change event. If not, collect a DOM snapshot of the upload area to implement a compatible adapter.
- [ ] Live Temu: verify whether the modal requires 3+ carousel images, as its visible guidance states.


## v0.1.3 full pagination and eligible queue

- [x] Test policy: page 1 of 31 total with only 25 scanned must advance and never report Complete.
- [x] Test policy: page 2 with remaining 6 rows closes a two-page scan of 31.
- [x] Test policy: mismatch between total and scanned count, uncertain Next/active page, page cap and out-of-order pages all fail closed.
- [x] Mock DOM: page-number pagination with active item class, icon-only Next and disabled last-page button.
- [x] Queue tests: targets at global row 3 (page 1) then row 26 (page 2) are processed in order.
- [x] Queue tests: more Top Sales than eligible targets leaves remaining source Paused, not consumed.
- [x] Offline test suite: 26/26 pass; built JS bundles pass Node syntax validation.
- [ ] **Live Temu**: 31 rows, 25 per page. `Read Seller Incomplete` must show `31 scanned · 2 pages · N eligible queued`.
- [ ] Live Temu: begin scan while on page 2 and confirm it returns to page 1 before reading.
- [ ] Live Temu: ensure no duplicate IDs when pages change; confirm target queue order in Dashboard.
- [ ] Live Temu: test 1 target from page 2 and ensure Editor opens and Submit confirmation succeeds.
- [ ] Live Temu: if pagination control structure differs, collect sanitized HTML of footer and update only `seller/pagination.ts`.
- [ ] TypeScript typecheck with `npm install` dev dependencies; not available in offline container. `npm run verify` covers transpile/bundle and behavioral tests.


## v0.1.4 single-page pagination regression

- [x] Mock DOM: page-size `25` dropdown alone must not be considered page navigation.
- [x] Mock DOM: `25 each page` next to two numbered pages must not be counted as page 25.
- [x] Total extraction: `23 product(s) in total25 each page` (concatenated textContent) returns 23.
- [x] Policy: 1, 10, 23 and 25 rows matching total => complete, with or without a false pagination uncertainty.
- [x] Policy: total 31, only 25 scanned => fail rather than saving partial queue.
- [x] Existing multi-page, eligible filter, queue, image and Editor tests still pass (30/30).
- [ ] **Live Temu**: on Incomplete with 23 rows and no numbered pager, Read Seller Incomplete must show `23 scanned · 1 page · N eligible`.
- [ ] Live Temu: on Incomplete with exactly 25 rows and no numbered pager, full scan must finish.
- [ ] Live Temu: on Incomplete with 26+ rows, continue scanning Next pages and retain correct Seller row order.

## v0.1.5 competitor Price

- [x] Unit: `$27.33` and `$1,234.50` normalize to numeric 27.33 and 1234.50; no market price or discount stored.
- [x] Unit: missing/ambiguous price remains null and does not block collection.
- [x] Unit: scanner adapter selects only `[data-type="price"] > span` instead of duplicate `aria-hidden` text.
- [x] UI: Product Library has the new Price column and 6-column empty placeholder.
- [ ] Live Temu: scan a shop with known `$27.33` card, verify Price `$27.33` (not duplicated) in Product Library.
- [ ] Existing data: refresh old records by rescanning same shop; verify Submitted/used remains intact.
- [ ] Live Seller: run a controlled listing; ensure Price metadata does not alter Title, image, queue or Seller Base price.


## Regression v0.1.6 (Main Image preview)

- Preview in the large Main image tile is recognized even if React removes its former uploadWrapper.
- Following empty tiles must NOT be mistaken for Main image.
- Local `blob:`/`data:` URLs can represent a displayed preview; no remote URL/success attribute/spinner transition is required.
- Preview must be decoded, visible, overlap the recorded tile, be non-busy and have an enabled Save button for a stable period.
- A preview NEVER suffices to claim upload success; after clicking Save, modal must close and saved carousel count must equal one.
- Pre-Save `UPLOAD_NOT_CONFIRMED` Retry can repeat description and image safely after cancelling the modal. `IMAGE_SAVE_NOT_CONFIRMED` and Submit uncertainty must NOT be replayed automatically.
- No live Temu environment accessed in offline tests.

## Regression v0.1.7 (Teebiz Source Link)

- `npm run verify`: all offline tests including exact Teebiz Goods ID matching, URL `open source`, `data-source-link` fallback, missing source, multiple links and unsafe URL rejection.
- Real Chrome verification (requires authorized Teebiz login): click **Open Teebiz / Login**, sign in, then **Find Source Links** for 2-3 products. Confirm a known Goods ID matches Walmart and a Teebiz product without a link shows an empty Source Link cell.
- Confirm source lookup updates do not alter Selected checkbox state, Seller Queue progress or Submitted receipts. Rescan the same shop and confirm saved source links remain.
- Sign out of Teebiz; try lookup and verify `login_required` (not `not_found`). Sign back in and Resume; confirm cursor continues.
- Interrupt Dashboard/Service Worker while lookup is running; verify lookup cursor is durable, no duplicate source records are created, and alarm/restart completes the run.
- During any existing Seller batch, do not update/reload the extension until that batch has completed or has been safely paused and recorded.


## Regression v0.1.8 (Product Library layout)

- Full product titles remain in Product Library/queue data and hover tooltip; visual title is clamped to two lines.
- The Sold column retains a minimum fixed table width and `white-space: nowrap` for values such as `11 sold`, `1K+ sold`.
- Price, Source Link, Rank and Library Status keep their own columns, and smaller viewports permit horizontal scrolling.
- No changes to Teebiz lookup, Seller queue, target scanning or Editor.

## v0.1.9 acceptance tests

- Upgrade the same Chrome extension folder/profile from v0.1.8. Confirm the 23 verified receipts in Seller Mall `741070853918431` appear as Submitted, and previously acquired Teebiz sources remain. Export Backup JSON and inspect `listingHistory`.
- Change Seller Mall to a different valid ID; the same 23 Source Goods IDs should become Available there. Change back; they must be locked again.
- For Mall A, attempt to select/submit an already Submitted Source Goods ID; UI must disable it, and the background must reject a direct invalid batch command.
- Run a new submission on Mall B. Confirm only Mall B history is written and Mall A history remains unchanged; switching Mall while Running/Paused is prohibited.
- Verify Clear queue, rescanning Top Sales, Teebiz Source Lookup, Chrome reload and Backup preserve receipts.
- Only claim live Chrome validation after performing these steps in the authorized Seller account.


## v0.2.0 Pricing acceptance and regression checks

- [x] Offline: all v0.1.9 tests remain green.
- [x] Cost $5.94 -> B24 $23.10; E26 $30.04; E30 $21.03; gap $2.07.
- [x] Cost $10/$15/$20 -> Base Price 40.17/53.58/67.29 respectively; post-promo price never exceeds the $3 B24 shortfall.
- [x] Many random Costs test rounding safety; bad Cost and invalid settings reject.
- [x] Batch calculation is pure, preserves input rows, rejects duplicate source IDs.
- [x] Chrome headless browser smoke test with a mocked local storage bridge: Price screen displays correct initial and updated results, rejects empty Cost without copying; desktop and narrow screenshots reviewed.
- [ ] In actual Chrome extension, open Dashboard -> Pricing Calculator: confirm one separate tab opens and a second click focuses it.
- [ ] Change Shipping, Profit, Discount and Cost; click Save Settings, reload Pricing tab, ensure values are preserved.
- [ ] Copy Base Price and paste: number only, e.g. `30.04`.
- [ ] Reset Defaults and verify original workbook assumptions after Save.
- [ ] Verify Seller Queue, per-Mall duplicate ledger, Top Sales Library and Teebiz sources are unchanged after opening Pricing; no Seller Base Price auto-edit occurs.
- [ ] TypeScript project-wide `tsc --noEmit` requires npm `@types/chrome` and `@types/node` packages; packages could not be installed in this offline environment. Transpilation, Node syntax, tests and isolated pricing typechecks have passed.


## v0.2.1 Suggested Base

- [x] Historical v0.2.1 test replaced by v0.3.5: default Price minus $3, optional promotion model, settings validation, Manual precedence and no Seller mutations.
- [x] Missing/zero Price yields no auto estimate; invalid settings/override rejected.
- [x] Manual edit wins, and Auto resets to latest calculation.
- [x] Source rescans preserve stored manual overrides, without touching Teebiz or Submit metadata.
- [x] UI template has Price -> Suggested Base -> Source Link, correct 8-column table, stable Sold width.
- [x] Seller Editor and QueueEngine do not consume Suggested Base in this release.
- [ ] Live Chrome: update extension in same folder, confirm existing records with Price show auto estimate; enter manual price, refresh, rescan, and confirm persistence; click Auto.
- [ ] Live Chrome: check scan prices/markup vs current promotion before relying on estimated values.

### v0.2.9 Main Image readiness regressions

- A decoded preview wrapped in `aria-hidden` is still recognized if CSS-visible and located in the original Main tile.
- A CSS-hidden, undecoded, or adjacent preview is never accepted as Main.
- A spinner in a different empty tile cannot block the Main image; a Main spinner or modal overlay always blocks Save.
- After Save, the dialog must close and exactly 1 saved image must appear; otherwise pause with uncertainty.
- Verify in live Temu: first tile preview + Save button with background spinner; no duplicate upload, no accidental Submit.
