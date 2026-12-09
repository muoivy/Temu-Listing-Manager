# v0.3.5 — Competitor Add-on Suggested Base (current workflow)

## v0.3.5 — Competitor-based Auto Suggested Base

- Baseline: v0.3.4 (28-item Seller Submit workflow preserved).
- **Default Auto:** `ROUNDUP(Competitor Price - $3.00, 2)`. The $3 Temu add-on is an **estimated** amount, not a verified fixed platform fee. The assumed range is roughly $2-$4 and can be configured per Chrome profile.
- **Pricing Calculator > Competitor Price Adjustment** uses an independent Chrome storage key `topSalesManagerCompetitorPricingSettingsV2`. Change the add-on, optional buyer-price difference (positive makes the planned buyer price cheaper), and price model. Press **Save Competitor Settings** to recalculate Auto values in the Product Library.
- Optional promotion-aware model: `ROUNDUP((Competitor Price - Add-on - Target Difference) / (1 - Promotion %), 2)`. This mode is **OFF by default**. Explicitly enable it only if it reflects the price Temu shows in the relevant campaign. Cost-based Excel Pricing settings remain separate and unchanged.
- Manual Suggested Base overrides always win, survive rescans and do not change when settings change. Auto resumes after pressing Auto. If the competitor has no Price or the fee assumption produces an invalid/nonpositive Base, the estimate stays blank.
- **No new permissions, no IndexedDB migration and no modification of Seller Editor, Queue, Image Upload, Submit, Teebiz or per-Mall Submitted history.** The Suggested Base column is still a research estimate and **is not automatically entered into Seller**. Unknown Cost means profit cannot be guaranteed.

---


After submitting in the Temu Seller Editor, the extension now explicitly
recognizes the popup with heading **Submission successful**, the confirmation
**Your submission is being processed**, and its **Got it** button, including
when Temu redirects the owned Editor tab back to Seller Products.

**Normal batch:** The extension reads this popup in the same owned work tab,
requires the current run's stored Submit intent, writes durable success proof,
clicks **Got it**, marks the item **Success**, then processes the next saved
Seller Goods ID. It does **not** search Seller Products or resubmit.
Temu's popup confirms receipt of the update for processing; it does not imply
that review has completed or the listing is already Active.

**Paused at `SUBMIT_RESULT_UNKNOWN` after v0.3.3:** Do not press Retry or
Clear queue. Export **Backup JSON** while Paused; leave the **successful popup
and its processing tab open**. Copy the updated files into the same unpacked
extension folder and Reload at `chrome://extensions`. Reopen the Dashboard,
**do not refresh the processing tab containing the popup**, and click
**Check result**. A matching popup from the recorded owned tab can confirm the
original attempt without submitting again, even across extension Reload.
When confirmed, click **Resume**; if ownership belongs to the old session,
the processing tab may be kept open and can be closed manually. If the popup
has disappeared with no durable proof, do not treat the absence as success.

No new Chrome permissions, database schema migrations, or changes to the
research, pricing, Teebiz, upload or multi-shop duplicate modules.

---

# v0.3.3 — Brand checkbox hotfix (current workflow)

Tab 1 now locates the exact no-brand option by visible label text instead of
requiring `#brand`. It waits for the field to load, checks the intended
checkbox (never "Fill in later"), and confirms the checked state before
Main Image Upload. All queue, submission, Teebiz, pricing and Product Library
behavior from v0.3.2 is retained.

**To resume a batch paused with `BRAND_FIELD_NOT_FOUND`:** Back up the queue,
copy the updated files into the same unpacked extension folder, Reload at
`chrome://extensions`, refresh Dashboard, then click **Retry** on the
paused item. Do not clear the queue. If the item has a genuine brand, do not
use a no-brand setting; handle it separately.

---

# v0.3.2 — Direct Editor Queue (previous workflow)

**The normal Listing process no longer searches Seller Products before or
immediately after every item.** First open Seller Products → **Incomplete**,
click **Read Seller Incomplete**, and check the eligible Goods ID snapshot.
When selecting source products and starting a batch, the Queue reserves Seller
Goods IDs in that saved page/row order and opens
`https://seller.temu.com/product-info.html?...&goods_id=<ID>&tab=1` directly
for each item. The Editor itself checks the Goods ID and form step before
changing Product Title, uploading Main Image and submitting.

**After Submit:** the owned Editor watches for a new, explicit Temu
submission-success message, saves it to the durable submission journal and
notifies the Queue. The Queue advances when that proof is accepted. It does
**not** reload Products, type a Goods ID into Search or page through Incomplete
or All after each Submit. A click or an editor redirect alone is **not** proof.

If Temu does not expose a recognizable success notification, the Queue pauses
at `SUBMIT_RESULT_UNKNOWN` without attempting Submit again. For previously
paused attempts, `Check result` is the **optional operator-initiated**,
read-only recovery tool and can examine Seller Products; it is not part of the
normal batch path. Existing Submitted receipts, Seller Mall history and
Product Library remain intact. This design prioritizes no false Success and
no duplicate Submit. Confirm the actual Editor acknowledgement on 1–2 items
before running a large batch on this version.

**Current build:** v0.3.5. The sections below document earlier releases.

---

# Temu Top Sales Listing Manager v0.3.1

## Submission verification across Seller pages (baseline v0.3.0)

After Submit, v0.3.0 could look for the target's Goods ID with a synthetic Search in the Seller Products **All** tab. On a paginated listing that may produce `No products found` even when the item was accepted. That screen is **not** a safe declaration of success or failure.

v0.3.1 uses a dedicated read-only verification adapter, `src/seller/submission-locator.ts`:

- First inspect the exact Goods ID across **every page of Incomplete**. If its substatus has changed to **In process** or another explicitly approved post-Submit review status, this can confirm the attempt. If Incomplete has 0 products, continue to All rather than stopping.
- If necessary, switch to **All** and locate that exact Goods ID across numbered pages via `seller/pagination.ts`. Never rely on the search box, the saved preflight page number, or the fact that a row disappeared.
- Clear leftover text filters from a prior version only with a verified table change; if Temu cannot confirm that the unfiltered table loaded, retain uncertainty and Pause.
- A row still showing `Product to be completed`, or a missing row, is **not** success evidence. Only an exact matching Goods ID with an approved post-Submit status or an explicit fresh Submit-success message is accepted.
- Add **Check result** for an already-Paused, unverified Submit. This performs only verification and **never clicks Submit**. When it finds proof, click **Resume** to finish cleanup and continue the existing Queue. **Retry** is blocked when Submit was already attempted but not confirmed.
- Submission receipts, seller target reservations, image upload, pricing, Product Library, Teebiz and duplicate protection by Seller Mall are retained. No database migration or additional Chrome permissions.

### Recover your current 50-item batch

1. Keep the Queue Paused on the uncertain item (#26 / Goods ID `610572464662372`). Do not press Retry, Clear queue or Submit manually; do not create a new batch.
2. Export **Backup JSON**, then replace the unpacked v0.3.0 files **inside the same extension directory** with v0.3.1. Do not remove/reinstall the extension or lose its Chrome extension ID.
3. On `chrome://extensions`, click **Reload**; refresh Dashboard and Seller Products. Allow the page to load. You may keep **25 items per page**.
4. At 03 / LISTING press **Check result** (not Retry). The extension checks the saved Goods ID in Incomplete, then All, traversing paginated tables. If a matching accepted status is verified, press **Resume**. Earlier Success receipts remain intact and Submit is not repeated.
5. If Check result still cannot verify the status, the queue remains Paused. Examine the Goods ID manually in Seller Center or obtain Temu confirmation before any new action. Export Diagnostic Log for investigation; do not assume the attempt failed.

**Testing:** 155 Node tests pass, 5 optional Chromium tests skip. Live Seller verification is not possible in this environment and must be confirmed on the authenticated Temu account.

---

# Temu Top Sales Listing Manager v0.3.0

## Seller cross-page listing hotfix (baseline v0.2.9)

The Seller **Read Seller Incomplete** scan already collects eligible targets
across all pages. v0.2.9 could not reliably *edit* them because the
`INSPECT_LISTING` preflight checked only the currently displayed 25 rows and
then tried a synthetic search. After **Retry**, the Seller Products anchor can
reload onto page 1 even when an operator previously selected page 2; manually
selecting page 2 therefore did not fix the saved batch. Selecting **100 items
per page** happened to work by placing the target in the first visible table.

**v0.3.0 resolves this without changing the Seller page size:**

- `src/seller/listing-locator.ts` is a separate, reusable exact-Goods-ID
  navigator. It reads the currently rendered Incomplete rows and, if needed,
  returns to page 1 and uses `seller/pagination.ts` to advance to the exact ID
  on page 2, 3, etc. Navigation is confirmed by actual Goods ID signatures,
  **not** by URL changes or the item's historical page number.
- Every queued preflight and Retry performs this lookup. It still checks the
  exact `Product to be completed` Status plus green Base price before an edit.
- If pagination changes or cannot be verified, the operation pauses with a
  specific error. It never substitutes another Goods ID or marks a source
  `Submitted` on the basis of a failed lookup. The former text-search fallback
  is not used for normal preflight.
- Existing 25 / 100 item page-size settings are supported; with one verified
  page no navigation is needed. The helper permits up to 200 pages, matching
  the Seller target scanner's cap.
- If an old search filter is active, the adapter tries to clear it and waits
  for the **table rows or reported total** to actually change. An unverified
  clear pauses the queue rather than falsely claiming the listing is missing.
- Submission confirmation, all image-upload safety checks, durable queue
  checkpoints, source pricing, Teebiz, Product Library and Mall-specific
  duplicate protection are unchanged. No new Chrome permissions and no
  IndexedDB migrations.

### Upgrade a paused batch safely

1. Do **not** use Clear queue or run a new Seller target scan. If a batch is
   `Running`, pause it and wait for the `Paused` state first.
2. If possible export **Backup JSON**. Copy the files of this release over
   the same unpacked extension folder (preserving its Chrome extension ID).
3. Click **Reload** for this extension at `chrome://extensions`, and refresh
   the Dashboard and Seller Products tab. Leave Seller Products on
   **Incomplete**; 25 items per page is fine.
4. In the saved `Paused` queue, if the active item has
   `LISTING_NOT_FOUND`/`Error`, click **Retry** (not Resume). The browser may
   reload page 1 again; v0.3.0 will navigate to the matching Goods ID before
   continuing. Earlier `Success` receipts remain recorded.
5. Do not manually click **Submit** for the currently errored listing. If the
   item is truly missing from all Incomplete pages or changed state, the queue
   will pause with evidence instead of editing a different product.

Node tests now include cross-page lookups from page 1, a resumed item on page
2, page 3, 100-per-page with no pagination, missing or repeated page IDs and
uncertain/incomplete pagination. Browser-specific Temu navigation must still
be verified on the user's logged-in Seller account.

---

# Temu Top Sales Listing Manager v0.2.9

## Current workflow — Unified Scanner & Product Filters

The competitor research UI has **one** action: **Scan All Items**. It collects
all product cards the open shop makes available, whether or not a Sold count
appears. The existing shop-only See more handler continues to exclude `Top
picks for you`, and supports explicit PARTIAL results when Temu does not load
all reported items. An unavailable/empty shop is still reported distinctly.

**Product Library** (25 rows/page) now provides:

- Competitor shop and Title/Goods ID search;
- Sold status (All / Has Sold > 0 / No Sold shown), plus Minimum Sold;
- Price minimum and maximum in USD (products without Price do not meet an
  active price bound);
- Source Link (All / Has link / No link), using previously saved Teebiz data;
- Listing status (All / Available / Submitted) for the **selected Seller Mall**;
- Sort By: Sold high-low, Sold low-high, original shop display order,
  Price low-high, Price high-low or recently scanned;
- **Select all filtered** across every result page, **Clear selection** (only
  unchecks), **Reset filters** (never unchecks), and a separate Delete mode.

The default ordering is **Sold: high to low**, determined from the recorded
Sold numbers. This is a research ranking, **not** Temu's proprietary Top Sales
ranking. Missing Sold is *not* proof of zero sales. Products with no Price
remain visible unless a price boundary is active.

Selected checkboxes persist across pages and filter changes. The displayed
selected count includes items currently hidden by a filter. At batch creation,
the extension orders *all selected items* by the currently chosen Sort By
(setting ties deterministically), saves the exact order into the batch, and
never reorders that batch during execution. A batch still requires exactly
one competitor shop, a complete eligible Seller target snapshot and an operator
confirmation for the destination Seller Mall. Already Submitted products stay
locked per Seller Mall.

### Upgrade from v0.2.7

1. Complete the current Seller batch, and export **Backup JSON** if useful.
2. Unzip the extension ZIP into the *same* existing unpacked extension folder
   used by Chrome. Do not remove/re-add it under a new extension ID.
3. Open `chrome://extensions` and click **Reload**, then refresh Dashboard and
   the competitor shop tab.
4. Use **Scan All Items** in the competitor shop Items/All products view. Filter
   by **Has Sold** or a **Minimum Sold** count in Product Library when desired.

No IndexedDB schema migration or new Chrome permission is required. Existing
products, historical Top Sales sessions, manual Suggested Base overrides,
Teebiz Source Links, selected Source Goods IDs, Seller listing receipts and
per-Mall duplicate protection are preserved. The old Scan Top Sales button and
Top 10/20/50 selection shortcuts are removed **only from the active UI/code**.
Historical release notes below describe older versions, not current buttons.

**Verification:** 128 Node tests pass; 5 optional Chromium scraper DOM tests
are skipped by default. A mocked Dashboard Chromium test exercised Sold/Source/
Submitted filters, pagination 25+25+4 and cross-page selection. Live Temu shop
See more behavior still requires confirmation in the user's Chrome session.

---

## Historical release notes (v0.2.7 and earlier)

## v0.2.7 — Shop unavailable / empty notification

Open a competitor shop and press either **Scan All Item** or **Scan Top Sales**. If Temu shows the explicit `This store is unavailable.` message, the extension reports `SHOP_UNAVAILABLE` rather than attempting to scan the unrelated `Top picks for you` recommendations. If Temu confirms the shop has no items, it reports `SHOP_EMPTY`. It does not treat a temporarily missing product list as proof of an empty store.

Both cases stop the scan, keep all existing research and listing history, and display the reason both in the page overlay and the Research Dashboard. The collector still excludes `Top picks for you` and preserves the old See more scanning behavior for actual shops.

Update by extracting into the **same** unpacked extension directory and reloading via `chrome://extensions`. Refresh Dashboard and competitor tab after upgrading.

---

## v0.2.6 — Ignore "Top picks for you" (baseline v0.2.5)

The shop may show a second **Top picks for you** catalog, with its own **See more** button, immediately below the real shop items. The collector now defines a strict visual boundary at the recommendations heading, and only reads cards and clicks See more **above** that heading.

- **Scan All Item:** includes shop products whether or not they show Sold; excludes every product under Top picks for you.
- **Scan Top Sales:** keeps Sold > 0 and requires Top sales sorting; also excludes recommendations.
- If the shop reports 94 items but only 60 shop products can be read because its own See more fails, preserve **60 as PARTIAL**, rather than silently including recommendation items or claiming completion.
- When Temu blocks synthetic click events, the existing manual See more assist remains available for **the shop's own** See more only.
- All saved research products, Source Links, pricing, per-Mall history and Seller listing logic are unchanged.

Install by overwriting the existing **unpacked extension directory** and reloading at `chrome://extensions`, keeping the extension ID. Refresh the shop page and dashboard before scanning. For the first live test, compare the count with the seller's `Search all N items` label and check that no recommendation cards appear in Product Library.

**Testing note:** the section boundary is verified on simulated DOM shapes; Temu's live HTML may differ, so confirm on your shop. No added Chrome permissions.

---

## See more auto-click improvement (baseline v0.2.4)

This release addresses a live report of **Scan All Item stopping at 60/94 products** even though the orange **See more** button remained visible. The user could click it manually and then successfully scan the remaining items.

### Changes limited to competitor research

- Detect the shop's declared item total from the **`Search all 94 items`** input. In Scan All mode, the scan is considered complete when all 94 unique Source Goods IDs are actually collected. If the shop reports 94 and only 60 are visible, we will never claim that 60/94 is a complete scan.
- Find See more controls rendered as ordinary buttons/links **or** plain `div`/`span` controls. Prefer the control immediately after the main shop grid and ignore recommendation sections and cart/sidebar widgets.
- After scrolling into view, click the actual visible element under the button center (`elementFromPoint`) rather than the outer text wrapper. Wait for **new Goods IDs** across the live page DOM. If the first click produced no new IDs, attempt one pointer/mouse event sequence on the live element.
- **If Temu blocks simulated clicks**, the scanner pauses for up to 30 seconds and displays a message to **click See more manually once**; when the new cards appear, it continues scanning **without restarting Scan All Item**. If nothing new loads, preserve the found products as an explicitly incomplete `PARTIAL SCAN` instead of claiming all items were read.
- No new browser permissions. **No `debugger` permission:** that Chrome permission is powerful, cannot be requested optionally, and was not added solely for this issue. Script-generated clicks are not guaranteed to work on sites requiring trusted user input.

No changes were made to Seller Queue, Seller Editor/Submit, Teebiz Source Lookup, Suggested Base Pricing, deletion, per-Mall duplicate prevention, or IndexedDB schema.

### Upgrade and live test

1. Ensure any Seller batch is finished or safely paused; optionally export **Backup JSON**.
2. Extract this release into the **same unpacked extension folder** to keep your Chrome extension ID and IndexedDB.
3. In `chrome://extensions` click **Reload**, then refresh the competitor shop and Dashboard.
4. Open the shop's **Items / All products** page with the input `Search all 94 items`, and click **Scan All Item**. Watch progress `60/94 → ... → 94/94`.
5. If the scanner asks you to click See more, click it **while the scanner is still running** and the scanner will continue when new product cards appear. Only treat `success` as complete when the collected count matches the shop total.

**Testing:** 106 automated Node tests pass, including 7 new See-more activation/completeness cases. Five optional Chromium DOM tests could not be completed in this sandbox due to Chromium headless hanging, so live Temu behavior still needs confirmation in your Chrome profile.

---

# Temu Top Sales Listing Manager v0.2.4

## Hotfix — See more during competitor research (baseline v0.2.3)

The previous version could click **See more**, then wait on an old `.js-goods-list` element even after Temu replaced that element or inserted the next batch as an additional list. This could incorrectly raise "Đã bấm See more nhưng không thấy sản phẩm mới" and leave the Product Library empty.

- **Scan All Item** and **Scan Top Sales** now look for live product-list fragments while waiting. New cards are identified by previously unseen Source Goods ID, not by the old container reference or just its card count.
- Before each click, scroll to the button instantly and reacquire the live button. If the page auto-loads products during scrolling, collect those first rather than clicking again immediately.
- Wait for the page to load, then retry a non-responsive See more **once** if the button is still present. Never keep clicking without verified new IDs.
- If the button still does not yield new items, **save the already-discovered products as a PARTIAL SCAN** with an explicit warning in the shop overlay and `01 / RESEARCH`. The Library displays those items; do not interpret the partial count as the entire shop. Reload the shop and scan again to complete it. Cancelling a scan intentionally still discards the unfinished scan.
- Full scans continue to be stored as complete, and the existing Source Goods ID deduplication, per-Mall Submitted history, Teebiz URLs, manual Suggested Base and Seller Queue remain unchanged. No new permissions, database version, or external API required.

### Upgrade from v0.2.3

Finish any running Seller batch, optionally export **Backup JSON**, then overwrite the files of the current unpacked extension in its **existing Chrome Load unpacked directory**. Reload it at `chrome://extensions`, refresh both the Dashboard and competitor tab, and run **Scan All Item** again in the shop's Items view. Check the `01 / RESEARCH` status: `success` means the expansion completed according to the live page, whereas `partial` means some products were preserved but See more did not finish. For Scan Top Sales, continue to select **Sort by → Top sales** first.

**Testing:** 99 automated Node tests pass; 5 optional DOM-in-Chromium tests are included but were not runnable on the current headless browser environment. The live Temu shop must be verified in your own Chrome profile; the collector cannot override network blocks, anti-bot challenges or unavailable product rows.

---

# Historical v0.2.3 README

## NEW — Delete selected products from Product Library (02 / SELECTION)

- Open **Delete items** in the Product Library. This switches the Library checkboxes into a dedicated **Delete mode**, independent from the usual Seller listing selection. It also allows selecting items with `Submitted` or `Missing image` status, without unlocking them for listing.
- Select the products to remove using row checkboxes, the current-page header checkbox (up to 25), or **Select all** for the current Shop/Search filter across every Library page. Top 10/20/50 also select research rows in Delete mode. You can move between pages without losing the Delete selection.
- Click the red **Delete selected (N)** button, read the confirmation carefully and approve removal. **Cancel deletion** exits without deleting anything. The existing **Clear** still only unchecks items in the current mode; it never deletes a database record.
- Deleted products disappear from the **local Product Library** and lose their scanned metadata, Teebiz source URLs, and manual Suggested Base overrides. They can be re-added by scanning the competitor shop again. This does **not** delete items from the competitor's shop or your Temu Seller shop.
- **Confirmed Seller submission receipts / multi-Mall duplicate protection remain untouched**, even if the deleted research item was Submitted. Re-scanning the same Source Goods ID will show it as Submitted for the Mall(s) where a confirmed receipt exists. Existing scan-session audit records are retained; they reflect the original scan, not current Library inventory.
- Deletion is blocked while a Seller batch is active/paused/ready, a competitor scan is running, or a Teebiz lookup is running. Finish/clear the operation first. A completed or idle Seller queue does not prevent Library cleanup.
- No new Chrome permissions, no IndexedDB schema migration and no change to the Seller Editor/Submit flow.

### Updating an existing v0.2.2 extension

1. Finish any active Seller batch and **Backup JSON** if you want to keep a restorable copy of research records before deleting them.
2. Extract the extension ZIP into the **same unpacked Chrome extension folder** as the previous version (do not reinstall under a different ID).
3. Reload at `chrome://extensions` and refresh the Dashboard. Under 02 / SELECTION, click **Delete items** to choose research records for removal.

---

# Temu Top Sales Listing Manager v0.2.2

## NEW — Scan All Item + Product Library pagination (25 products/page)

### 01 / RESEARCH — Two independent scan modes

- **Scan Top Sales** (unchanged): Select **Sort by → Top sales** on a competitor's shop; reads only products displaying `Sold > 0`, stops once zero-/no-Sold products are reached in the ranked list and stores products in descending Sold order.
- **Scan All Item** (new): Open the competitor shop's **All products** view, then click the new button beside Scan Top Sales. No Top-sales sorting is required. The scanner reads product cards in visible web order, including those without a Sold label. It clicks the shop's **See more** button as many times as needed until that control disappears, also briefly scrolling to allow lazy-loaded content to appear. It deduplicates products by the competitor Mall ID and Goods ID. All Items is a research scan, not a Seller-side action.
- **Stop** cancels either scan. A failed/stopped scan, exhausted safety limit or missing list does **not** save partial results. The All-Items mode includes a safety ceiling of 1,000 `See more` clicks and 15,000 normalized product records; this is not a guarantee that Temu exposes its entire catalog in the page DOM. If you have a filtered category open, Scan All reads that *current product view*, not invisible categories.
- A successful rescan updates matching products but **does not erase** existing Product Library entries, Submitted listing receipts, Teebiz source links or manually edited Suggested Base values. A stored product's `rank` means Sold rank for a Top Sales scan or *observed shop order* for an All Items scan. The UI labels the column **Rank / Order**. `Sold` displays `—` when no Sold label was shown; this is not a claim that real sales equal zero.
- Scan progress is shown in the shop tab overlay and Dashboard, without Google Sheets or a new permission. Scans run in one shop tab at a time.

### 02 / SELECTION — Pagination

- The Product Library shows **25 products on each page**, with Previous / Next and compact page numbers. Page changes do not delete or alter saved products.
- The table header checkbox selects **only the current page**, up to 25 items. **Select all** selects all eligible products matching the active shop/search filters, across **every page**; Top 10/20/50 similarly operate on the **full filtered list**, not just the current page. **Clear** clears all selected checkboxes across pages.
- Search and Shop filters reset the display to page 1. Selected records stay selected across pagination/search, but Submitted items remain locked for the currently chosen Seller Mall. Teebiz **Find Source Links** still processes all filtered research results rather than only the visible page (up to its existing limit of 500).
- Price, Suggested Base, manually edited prices, Source Link, Multi-shop duplicate protection, `03 / LISTING` and Seller Editor/Submit are unchanged. **Suggested Base remains an estimate, not an automatically applied Seller Base price.**

### Upgrade from v0.2.1

1. Finish any active Seller batch first; export **Backup JSON** if desired.
2. Extract the **extension** ZIP, copying the files into the **same Load unpacked folder** as v0.2.1. Do not uninstall and do not create a second extension ID.
3. In `chrome://extensions`, click **Reload**; refresh the Dashboard and competitor shop tabs.
4. Test **Scan All Item** on a small shop and verify the library pages are 25 / 25 / remainder. Then try a larger shop, watching the See more count.

**QA:** Offline Node tests and a Chromium mock-DOM check cover zero-Sold entries, See more expansion, both scan modes, pagination, cross-page selection and search. Live Temu shop selectors and full-catalog access still require confirmation in your Chrome profile.

---

# Temu Top Sales Listing Manager v0.2.1

## NEW — Suggested Base in 02 / SELECTION

The Product Library now displays an editable **Suggested Base** field immediately after the competitor's **Price**. The initial estimate is calculated per product:

`Historical (v0.2.1-v0.3.4 only): Suggested Base = ROUNDUP(Competitor Price / (0.70 × 1.271), 2)`

This is a historical model, replaced in v0.3.5. The factor 0.70 modeled a planned 30% promotion and 1.271 was a small-sample public buyer-price markup estimate. It may change by campaign/market and is **not** a guarantee of margin or profitability. No Cost is inferred. If competitor Price is missing/zero, the automatic estimate is blank.

Click a Suggested Base amount and type a new positive USD amount (up to 2 cents digits). After leaving the input, the **Manual** result is stored in the existing IndexedDB Product Library and remains after Reload/rescan. Click **Auto** on a manually edited row to clear the override and recompute using the current competitor Price. The editable value is independent of Seller Mall; any eventual Seller Base Price automation would need a separate confirmed batch binding.

**NOT auto-applied to Seller Center:** The new column is a pricing reference only. It cannot edit a Seller listing price in v0.2.1. Existing Seller Batch, Submit Verification, Teebiz Source, Multi-Mall dedupe, Cost-Based Pricing Calculator and state are retained. No new Chrome permissions or IndexedDB version upgrade are needed.

### Updating an installed unpacked extension

1. Finish/pause any ongoing Seller batch and use **Backup JSON** before the upgrade.
2. Extract the **extension** ZIP and overwrite the files in the **same directory** already selected by Chrome's `Load unpacked`; do not uninstall/reinstall under another Extension ID.
3. Visit `chrome://extensions` > **Reload** and refresh Dashboard and Pricing tabs. Product Library data and Submitted receipts remain in the same profile.
4. Verify `02 / SELECTION` shows **Price | Suggested Base | Source Link**. Previously scanned records with Price get a Suggested Base automatically; no new shop scan is required.

For the full architecture and earlier versions, see docs/ARCHITECTURE.md and CHANGELOG.md.

---

## Historical v0.2.0 README

## NEW — Standalone Pricing Calculator (v0.2.0)

Developed directly on the stable **v0.1.9** baseline. This version adds a **Pricing Calculator** button in the Dashboard header. Clicking it opens `pricing.html` in a **separate Chrome tab**, without replacing the Research, Product Library, Teebiz or Seller Listing screens.

- Enter **Product Cost** (Excel B3) to immediately calculate **Suggested MIN (B24)**, **Base Price for Seller (E26)**, and **price after Promotion (E30)**. Example: Cost **$5.94** → B24 **$23.10** → E26 **$30.04** → E30 **$21.03**.
- Defaults match the supplied workbook: Shipping $5, Warehouse $4.75, Risk 30%, Profit MIN 30%, Profit MAX 50%, ROAS MIN 3 / MAX 6; E26 multiplier 1.3 and Promotion 30%.
- **Max gap of $3:** never let the rounded post-promotion price fall more than $3 below B24. If necessary, increase Base Price above B24*1.3 and round **up** to cents.
- Customize all defaults, click **Save Settings**, optionally **Reset Defaults**, and **Copy Base Price**. Settings and last Cost are saved in Chrome local storage separately from the Seller Queue.
- Read the full B11–B25 calculation breakdown and estimated profit at ROAS MAX/MIN (including warning when minimum ROAS would be loss-making).
- Pure, batch-ready API `src/pricing/engine.ts` includes `calculateTemuPrice()` and `calculateBatchPrices()` for future Product Library / Seller listing pricing. **v0.2.0 does not auto-fill Seller Base Price or change any existing listing.** It is currently a standalone calculator only.
- For implementation details and future integration path see `docs/PRICING_ENGINE.md`.

**Upgrade:** Finish any active Seller batch before updating. Back up first if desired, overwrite the existing unpacked extension folder, reload in `chrome://extensions` and refresh the Dashboard. Do **not** uninstall or create another extension ID. No IndexedDB migration is required for Pricing.

---

# Temu Top Sales Listing Manager v0.1.9

Extension Chrome Manifest V3 doc lap, ket hop hai source user cung cap:

- **Temu Shop Top Sales v1.0.4**: giu thuat toan quet shop, xac nhan `Sort by -> Top sales`, filter `Sold > 0`, xu ly `See more`, chong trung, thu tu ranking.
- **Listing Queue for Temu v0.3.2**: giu co che editor 5 tab, dieu huong Tab 1, upload Main Image, Submit Verification, Pause/Resume/Retry, recovery va tab ownership.

**Khong co Google Sheets, Apps Script, Side Panel hoac nhap Goods ID thu cong.** Du lieu scan luu vao IndexedDB, Dashboard mo bang mot tab Chrome rieng.

## v0.1.9 - Multi-shop duplicate protection

This release is built on **v0.1.8**. It does not change the already proven Top Sales Scanner, Teebiz Source Link, Seller page scan or Seller Editor.

1. **After completing any active Seller batch**, update the files in the **same Chrome extension folder**, use `chrome://extensions` -> Reload, then refresh the Dashboard. Do not uninstall the extension or create a new extension ID.
2. `03 / LISTING` has a **Seller Mall ID** field, default `741070853918431` (the shop specified for the previous listing history). Choose your actual Seller Mall here, **before** Read Seller Incomplete. The extension does not yet verify that the logged-in Seller Center tab belongs to this Mall; you must confirm the same shop is open.
3. `02 / SELECTION` now marks a product **Submitted** only if its **Source Goods ID** has already been submitted to the **selected Seller Mall ID**. Same Source Goods ID is allowed in another Seller Mall, even when old `usedAt` exists in the Product Library. An individual Mall cannot reuse the same Source Goods ID.
4. Read Seller Incomplete is scoped to the chosen Mall. Changing Mall clears the checkboxes and requires reading Seller targets again. A running/paused/ready batch keeps its original Mall ID. An already completed batch retains its old Mall tag for history.
5. On first start, the old v0.1.8 `usedAt` and confirmed Submit receipts are **migrated once** into `listingHistory` for Seller Mall `741070853918431`, preserving the 23 completed items reported for that shop. The original queue `completionHistory` and `usedAt` values are **not erased**. If historical items belong to a different Seller Mall, stop and reconcile that attribution before new runs; the extension cannot infer past Mall IDs.
6. A second duplicate check runs inside the background before a batch can start. An attempt to list a Source Goods ID that already has a confirmed receipt in this Mall is rejected regardless of checkbox state. Multiple source products with the same Source Goods ID cannot be selected for one batch.
7. A newly confirmed Submit is recorded with Source Goods ID, Seller Mall ID, target Seller Goods ID and completion timestamp. These records survive **Clear queue**, scan updates, Teebiz lookup and Chrome restarts. **Backup JSON** includes all per-Mall listing receipts.

**Limit:** This detects verified submits made by this extension (including migrated v0.1.8 receipts), not products listed manually in Seller Center before the extension was used. Matching goods IDs do not prove the same product if a competitor lists the identical item under a different Goods ID.

## Cai dat (Ubuntu / Windows)

1. Giai nen `temu-top-sales-listing-manager-v0.1.9-extension.zip` vao mot thu muc co dinh.
2. Chrome -> `chrome://extensions` -> bat **Developer mode** -> **Load unpacked**.
3. Chon thu muc vua giai nen (thu muc chua `manifest.json`).
4. Click icon **Temu Top Sales Listing Manager**; Dashboard se mo bang tab rieng.
5. Khong xoa thu muc extension khi dang su dung. De giu ID va local storage, update ban moi bang cach ghi de cung thu muc roi chon Reload.

**Khong chinh sua hay ghi de thu muc Listing Queue v0.3.2 hien co.** Day la extension doc lap.

## Quy trinh su dung

1. Mo shop doi thu tren Temu, chon `Sort by -> Top sales` va cho trang load.
2. Trong Dashboard, chon competitor tab, bam **Scan Top Sales**. Scanner giu logic goc va luu cac item co `Sold > 0` vao database.
3. Chon shop trong Product Library, xem anh/Title co link/Sold/**Price**/Rank, danh dau checkbox hoac **Top 10/20/50**. Price chi doc tu `data-type="price" > span` tren product card, khong lay market price/discount.
4. Mo `https://seller.temu.com/products.html` trong **cung cua so Chrome**, chuyen sang tab **Incomplete** va xoa cac bo loc tim kiem.
5. Dashboard -> **Read Seller Incomplete**. Extension tu dua bang ve trang 1, doc lan luot qua tat ca trang bang nut so trang / mui ten, luu **chi target du dieu kien** vao Seller Queue. Xem tong item, so trang va danh sach target trong muc **Eligible Seller Queue**.
6. Bam **Listing to My Shop (N)**, xac nhan, cap quyen doc host anh neu Chrome hoi. Extension dung thu tu Top Sales da chon de Edit lan luot tung Seller target hop le tu trang 1 den trang cuoi. Khong Edit nhieu hon so Top Sales da chon. Neu het target truoc, Queue Pause va giu lai source chua xu ly.
7. Theo doi Queue, co the Pause/Resume/Retry, xuat log va Backup JSON.

**NEN THU TRUOC VOI 1 SOURCE PRODUCT VA 1 SELLER LISTING hop le.** Khoi dau can giam thieu rui ro do giao dien Temu thay doi.

## Logic Seller target

Chi lam viec tren **tab Incomplete**:

- **Status** co nhan chinh xac `Product to be completed`.
- **Base price** co check SVG xanh (`#0a8800` / computed green tuong ung).

Hai dieu kien phai dong thoi dung. Khong can gia tien co gia tri nhat dinh va khong dung nhan cha `Incomplete` lam dieu kien Status.

- Khi Read Seller: item khong dung hai dieu kien se **khong duoc dua vao Seller Queue**.
- Khi bat dau Edit: neu target da doi trang thai khong con hop le thi Skip target, giu nguyen Source Product hien tai.
- Item `In process` -> Skip truoc Edit, khong bao Success.
- Khong doc duoc trang/khong tim duoc row -> Pause, khong tu suy doan.
- Submit thanh cong **va** xac nhan duoc -> ghi Success, danh dau Source Product da dung.
- Het target -> Paused, source chua xu ly van o queue.
- Chrome dong service worker/tab edit mat ket noi -> khoi phuc checkpoint / Retry, khong click Submit lan hai khi ket qua chua ro.

Goods ID **chi duoc doc va su dung noi bo** de xac minh dung Seller item. Khong mapping Goods ID cua shop doi thu voi shop minh.

## Kieu du lieu va gioi han

- Product Library: IndexedDB `temu-top-sales-manager-v1` (`products`, `scanSessions`, `batches`). `price` (numeric) va `priceText` (VD `$27.33`) duoc luu cung moi san pham, ho tro backup JSON.
- **Du lieu da quet truoc v0.1.5** khong co gia trong IndexedDB: cot Price hien `—`. Ban can quay lai tab shop doi thu, chon **Top sales** va bam **Scan Top Sales** lai de nap gia. Quet lai khong xoa danh dau `Submitted`. Khong suy ra gia tu Sale/Market Price hoac Seller Base price.
- Durable active queue, receipts, selected checkboxes, latest Target Snapshot: `chrome.storage.local` voi cac key rieng cua project.
- Batch hien tai xu ly 1 item o moi thoi diem; khong co parallel edits.
- Scanner goc bam toi da **10 lan See more**. Seller Scanner (tu v0.1.4) ho tro danh sach 1 trang va phan trang SPA (URL khong doi), nhan dien so trang/Next, va quay ve trang 1. Co gioi han bao ve **200 trang**; vuot gioi han hoac khong xac nhan duoc phan trang, so row hay trang dang mo thi **khong luu snapshot khong hoan chinh**.
- Chi luu target hop le theo thu tu trang/dong; van ghi tong so dong quet, so bo qua va so trang de doi chieu voi Temu.
- URL image tu scanner co the la thumbnail. Editor goc yeu cau Main Image **vuong 1:1, min 480 x 480, max 5 MB**. Anh khong dat yeu cau se Pause, Source Product chua bi danh dau used.
- Ban v0.1.1 gia dinh Main Image Tab 1 dang trong. Van giu co che bao ve cua v0.3.2: neu gap anh da co va khong xac minh duoc, engine Pause thay vi tu ghi de.
- Editor goc v0.3.2 co logic auto check **This product does not have a brand**. Neu list san pham co brand, can thiet ke che do Brand truoc khi thao tac tren item do.
- Scanner DOM, Seller DOM va selector co the thay doi khi Temu cap nhat UI.
- **Luồng editor v0.1.2 da duoc nguoi dung xac nhan Submit thanh cong mot item**; co che phan trang Seller v0.1.3 **da duoc nguoi dung xac nhan quet du 31 rows / 2 pages**. v0.1.4 sua loi quet trang don; v0.1.5 chi mo rong Price, khong thay doi Seller Editor.

## Bao mat va tuan thu

Extension khong luu/dong bo Google Sheets, khong can backend, khong vuot CAPTCHA hay xac minh, khong trich xuat credential. Scanner dung o trang xac minh. Khong su dung Title/Images khong duoc cap quyen, khong bien listing thanh thong tin sai ve san pham/category. Xac nhan Submit khong co nghia Temu da duyet/publish.

Local data thuoc Chrome profile. **Go bo extension hoac xoa profile co the xoa database**; nen xuat Backup JSON thuong xuyen. v0.1 ho tro Export, **chua ho tro Restore**; khong xem Backup la co che khoi phuc da duoc hoan thien.

## Build tu source

Yeu cau Node.js >=22, npm.

```bash
npm install
npm run verify
```

`npm run verify` chay unit test va build. Output `dist/` co the Load unpacked. TypeScript package duoc khai bao trong `devDependencies`. Trinh build co fallback su dung TypeScript global trong moi truong kiem thu offline.

## Thay doi v0.1.1 (Seller Incomplete scan hotfix)

- Khac phuc `INCOMPLETE_TAB_REQUIRED` khi tab Incomplete dang duoc chon bang CSS underline va mau chu, nhung HTML khong co aria-selected/data-active/class active.
- Nhan dien trang thai tab theo uu tien: marker selected ro rang -> underline CSS -> mau text tuong phan voi cac tab cung hang -> marker not-selected, neu con bat dinh thi dieu huong truc tiep.
- Neu trang thai tab khong the doc truc tiep, scanner click dung Incomplete, doi bang on dinh roi moi doc row. Khong tu mo Editor hoac Submit o buoc scan.
- Khi mo nhieu Seller Products tabs, uu tien tab da duoc xac nhan Incomplete, khong lay tab dau tien theo ket qua tabs.query. Neu mo nhieu tab ma khong xac dinh duoc, bao loi thay vi lay nham.
- Quet chi duoc phep khi doi tuong trang thai Incomplete duoc xac nhan hoac da dieu huong truc tiep toi Incomplete; cac dieu kien `Product to be completed` va Base price tich xanh khong thay doi.
- Cap nhat cung thu muc extension ban cu, Reload extension va Refresh Seller tab. Khong go extension de tranh mat local database.

## Trang thai QA v0.1.1

- Unit test: 15/15 pass (bao gom CSS-only Incomplete state va chon dung Seller tab khi mo nhieu tab).
- Static: syntax `background.js`, `content.js`, `dashboard.js` pass (`node --check`).
- Bundler transpile TypeScript: pass. `tsc --noEmit` day du can cai devDependencies (`npm install`); kiem thu offline nay khong thay the typecheck day du.
- Live Temu Selector & Submit: **chua kiem thu**, can check 1-2 item thuc te truoc khi chay batch lon.

Chi tiet module va regression cases trong `docs/ARCHITECTURE.md` va `docs/TEST_PLAN.md`.


## Thay doi v0.1.2 (Temu image URL normalization)

- Khi ket qua scan la anh `https://img.kwcdn.com/*.png?imageView2/...`, chi bo known query `imageView2` va giu anh .png goc; khong xoa query token/signed URL cua host khac.
- Khi tai anh cho Seller, xu ly lai duong dan cu da luu trong IndexedDB, khong can scan lai shop chi de loai bo imageView2.
- Truoc khi dispatch `input`/`change` cho Main Image, xac minh Chrome da gan file dung cho input.files; neu loi ghi `UPLOAD_FILE_ASSIGN_FAILED`.
- **Quan trong:** `UPLOAD_NOT_CONFIRMED` van co the xay ra neu Temu khong chap nhan synthetic change hoac giao dien thay doi; chua kiem thu tren Temu live.
- **Retry batch cu:** fingerprint anh cu (AVIF) co the khac anh PNG moi, bao ve IMAGE_CHANGED se dung; voi batch chi mot item va chua Submit, kiem tra/cancel upload modal, sau do Clear queue va tao batch moi. Khong clear Product Library.


## Thay doi v0.1.3 (Seller multi-page target queue)

- `Read Seller Incomplete` tu ve trang 1, duyet tung trang bang UI Temu, khong can URL thay doi.
- Co pagination adapter rieng: phan biet trang dang chon, nut so trang, Next SVG / icon va disabled state.
- So sanh danh sach Goods ID truoc va sau khi chuyen trang; neu khong xac nhan duoc trang moi thi dung loi an toan.
- Neu Temu hien `31 product(s) in total` nhung moi doc duoc 25, bao `SELLER_PAGES_INCOMPLETE` thay vi luu snapshot thieu 6 item.
- Chi luu cac item du dieu kien (`Product to be completed` + Base price tich xanh), cung `page` va `orderIndex` toan cuc.
- Dashboard co bang xem truoc **Eligible Seller Queue**, tong so dong, so trang, so da loc, so eligible.
- Da Submitted thi tu xoa checkbox khoi lua chon cho batch ke tiep; khong xoa lich su Product Library.
- Khong thay doi workflow Tab 1 / Upload / Submit / Verify cua v0.1.2. Database key, extension permissions va schemaVersion duoc giu nguyen.
- Bo test v0.1.4 da bao gom truong hop mot trang va nhieu trang; v0.1.5 bo sung test Price. Da xac nhan quet 31 item/2 trang tren tai khoan Temu.

**Cap nhat v0.1.3 (lich su):** Giai nen v0.1.3 va ghi de vao **dung thu muc extension v0.1.2** (khong Load unpacked folder moi); Reload trong `chrome://extensions` va Refresh tab Seller & Dashboard. Nen hoan tat / tam dung batch cu truoc khi nang cap. Neu da luu target snapshot tren v0.1.2, nhan **Read Seller Incomplete** lai de lay snapshot moi co `complete=true`.


## Thay doi v0.1.5 (Current Price trong Product Library)

- Quet gia hien thi tu `[data-type="price"] > span`, bo qua gia duoc render lap lai trong `aria-hidden`.
- Luu `price` (number) va `priceText` (VD `$27.33`) trong IndexedDB, hien cot **Price** ben canh **Sold**.
- Gia thieu/khong doc duoc -> `—`. Scan lai shop de cap nhat cot Price cho san pham da luu tu ban cu.
- Nguoi dung da Submitted van duoc bao toan tren lan scan lai. Gia chi la du lieu nghien cuu, **khong tu edit Seller Base price**.

## Thay doi v0.1.4 (single-page Seller Incomplete)

- Temu mac dinh hien 25 item moi trang. Neu tong item <=25, Temu co the an hoan toan cac nut chuyen trang va chi hien `25 each page`.
- Scanner khong duoc nham `25` trong dropdown page-size thanh so trang.
- Khi da doc dung bang tong item hien thi o footer (`23 product(s) in total`...), ket qua duoc chap nhan ma khong can active page hay nut Next.
- Neu tong > so item da doc, scanner van bat buoc kiem tra phan trang va khong luu Queue thieu target.
- Khong thay doi kiem tra `Product to be completed` + Base price tich xanh, khoi phuc Queue, Edit/Upload/Submit hay database.
- Nhan **Read Seller Incomplete** lai sau khi update. Du kien: `23 Seller rows scanned on 1 page(s) · N eligible queued`.
- QA offline: **30/30 tests pass**; chua chay live Selenium/Chrome tren Seller account trong moi truong nay.


**Cap nhat v0.1.4 tu v0.1.3 (lich su):** Giai nen `v0.1.4-extension.zip`, ghi de cac file trong **cung thu muc dang Load unpacked**, sau do `chrome://extensions` -> **Reload**. Refresh tab Seller va Dashboard; bam **Read Seller Incomplete** de scan lai. Khong uninstall, khong xoa database.

**Cap nhat v0.1.5 tu v0.1.4:** Giai nen `temu-top-sales-listing-manager-v0.1.5-extension.zip` va chep de vao **dung thu muc ban v0.1.4 da Load unpacked**. Vao `chrome://extensions` -> Reload, refresh Dashboard va trang shop Temu, sau do **Scan Top Sales** lai de bo sung Price vao Product Library. Khong go extension va khong xoa database.


## v0.1.7 - Teebiz Source Link (read-only)

**New in 02 / SELECTION:** a **Source Link** column between Price and Rank. It only shows URLs found on the signed-in Teebiz listings page; **a product without a Teebiz link displays a genuinely empty cell**, not a guessed Amazon/Walmart URL.

1. Finish any Seller batch that is currently Running/Paused before updating the extension files. Update in the **same directory** to preserve Chrome extension ID, IndexedDB and previous Submit receipts; reload Chrome extension and dashboard.
2. In `02 / SELECTION`, click **Open Teebiz / Login**, approve access to `teebiz.net` if Chrome asks, and sign in **manually**. Extension never reads or saves password/cookies.
3. Return to Dashboard, choose the relevant shop (and optionally filter Title), click **Find Source Links (N)**. The lookup acts on the currently visible list, including already Submitted products. It does **not** require ticking listing checkboxes and does not start Seller editing.
4. A single dedicated Teebiz browser tab is navigated sequentially to `https://teebiz.net/temu/listings?keyword=<SOURCE_GOODS_ID>` for each product. Lookup uses Source Goods ID from the competitor shop, **not** Seller target Goods ID.
5. Each result must match exactly `goods_id:` in the **product** column. Only `open source` anchor hrefs in the **source** column are saved; `button.btn-edit-source[data-source-link]` is a fallback. A result with no verified external link stays blank. Multiple different URLs are preserved separately, without picking a random variation.
6. Progress and cursor are saved to `chrome.storage.local` under `topSalesManagerTeebizLookupV1`, separate from Seller Queue. Chrome's `alarms` can revive interrupted work. Click Stop or Resume lookup when needed; expired login becomes `login_required` and opens Teebiz for re-login. Network/DOM errors are distinct from `not_found` and never produce a false empty result.
7. Lookup info is stored as optional `teebiz` metadata on the existing IndexedDB `products` records. A new Top Sales scan preserves links and Submit receipts. A deliberate recheck updates source links from Teebiz; no Price or Cost fields are inferred.

Notes: The website after login is not accessible in automated offline tests here, so the exact live Teebiz flow still requires verification in your Chrome profile. Source lookup is **read-only** and never edits Teebiz or Seller. Use only accounts/data your company authorizes. Avoid using the dedicated Teebiz tab manually while lookup is running.

## v0.1.6 - Hotfix UPLOAD_NOT_CONFIRMED (batch-safe)

**Phạm vi:** Chỉ sửa logic xác nhận ảnh Main Image và Retry sau lỗi PRE-SAVE. Không sửa Top Sales Scanner, Price, Seller pagination/eligibility, IndexedDB, queue thứ tự, Submit Verification, hoặc schema. **Tính năng tra Source Link từ Teebiz đã được thống nhất nhưng chưa được đưa vào hotfix này**, nhằm giữ ổn định batch đang chạy.

### Vì sao trước đây lỗi khi ảnh đã hiện trong Main image?

- Temu có thể thay toàn bộ `uploadWrapper` Main Image bằng một preview sau khi nhận file. Code v0.1.5 có trường hợp theo dõi **ô trống kế tiếp**, không theo ảnh mới hiển thị.
- Ảnh có thể hiện dưới URL `blob:`/`data:` sau khi đã upload; v0.1.5 đôi khi đòi ảnh `https:`, một data-attribute success, hoặc phải quan sát được spinner. Nếu upload quá nhanh/DOM đổi, các điều kiện này không đạt và báo `UPLOAD_NOT_CONFIRMED` sau timeout.
- v0.1.6 ghi nhận tọa độ ô Main Image trước lúc gán file, tìm ảnh preview đã decode đúng tại ô đó **sau** React render lại, chờ hết busy và Save bật ổn định; sau khi bấm Save **vẫn bắt buộc** kiểm tra dialog đóng **và** carousel có đúng 1 ảnh. Không đánh dấu success từ preview đơn thuần.

### Tiếp tục batch 23 item đang Paused, không Reset

Chỉ áp dụng nếu lỗi đang là `UPLOAD_NOT_CONFIRMED` (trước nút Save) và chưa Submit item đang lỗi:

1. **Giữ nguyên Queue**, không bấm `Clear queue` hoặc tạo batch mới.
2. Tại editor đang dừng, bấm **Cancel** trong dialog `Upload carousel images` (**không** bấm Save). Đóng **chỉ tab Edit** đang lỗi; không đóng tab Seller Products/Dashboard. Không xóa các sản phẩm đã Submitted.
3. Chép đè file trong ZIP extension v0.1.6 vào **đúng thư mục extension v0.1.5 hiện tại**, giữ cùng extension ID. Vào `chrome://extensions` -> `Reload`.
4. Reload Dashboard và Seller Products. Kiểm tra queue vẫn `Paused` và lịch sử các item đã Submit còn nguyên.
5. Bấm **Retry**. Engine sẽ kiểm tra lại Seller target hiện tại, mở editor mới và thực hiện lại Product Name/Main Image. **Không dùng nút Listing to My Shop để tạo batch khác**.
6. Nếu lỗi lặp lại, giữ Queue Paused và xuất Diagnostic Log. Không bấm Save/Submit thủ công khi quá trình còn do extension quản lý.

Nếu lỗi là `IMAGE_SAVE_NOT_CONFIRMED` hoặc `SUBMIT_RESULT_UNKNOWN`, đây là các trạng thái **khác**: không thực hiện các bước Retry pre-save trên mà phải kiểm tra kết quả trên Temu thực tế trước.

**Kiểm thử:** 39/39 offline đạt (bao gồm 5 regression tests mới về Main Image preview/Retry). Chưa thể xác nhận live DOM của Temu qua môi trường này; cần chạy thử một sản phẩm sau khi nâng cấp.


## v0.1.8 - Compact Product Library UI

- Tieu de san pham trong `02 / SELECTION` gioi han hien thi toi da 2 dong; Title goc van giu day du trong database, lien ket va tooltip khi hover.
- Cot `Sold` duoc giu do rong rieng va khong xuong dong (`11 sold` cung mot dong).
- Khi cua so qua hep, bang se co thanh cuon ngang thay vi ep cot Sold.
- Khong thay doi Teebiz Source Link lookup (da duoc xac nhan tren tai khoan), cac nguon chua co link van trong.
- Cap nhat bang cach chep de vao cung thu muc extension dang su dung, Reload extension, sau do Refresh dashboard. Khong uninstall, khong reset database.


## v0.2.9 — Main Image readiness hotfix (reliability-only)

- The uploaded Main preview can be visually displayed inside an `aria-hidden` wrapper. Detect it by **computed CSS visibility and decoded pixels**, not accessibility visibility, while retaining the original first-tile bounds.
- A spinner on a **different carousel tile** must not block an already-ready Main image. Upload-busy checks now use the Main tile's visual area; any Main tile spinner or blocking overlay still prevents Save.
- Keep the existing 1.3 s stable-ready check, exact enabled Save button, modal-closed and `carouselCount()===1` confirmation. No blind Save, no automatic re-upload after ambiguous Save.
- Timeout diagnostic now includes whether the **Main tile** is busy and whether other parts of the popup are busy.
- **Upgrade only after the current Seller batch finishes.** Reloading during an active batch can interrupt page processing. Backup state before upgrading.
- These are targeted code fixes and offline regressions; actual Temu popup DOM and intermittent behavior need validation in Chrome.
