> **Historical reference:** This document captures architecture decisions from prior releases. For the current v1.3.26 product behavior, see `README.md` and `docs/SELLER_SHOP_WORKSPACE.md`. The old Category Correction and Stock Update modes were removed in v1.3.26; mentions below document past releases only.

# Current architecture — v1.2.4 stable baseline

This document describes **what exists now** including the v1.2.3 live Mall-synced read-only Seller Operations and workflow-stage filters. See `docs/SELLER_SHOP_WORKSPACE.md` for the current Mall auto-sync identity and safety model. Future write queues are only plans.

## Boundaries

```text
Competitor Temu shop tab (shop UI)
    -> public/collector.js [DOM extraction, shop scope, See more, excludes Top picks]
    -> background/index.ts [validation + research authorization]
    -> database/models.ts [normalize Source Goods ID + shop Mall ID]
    -> database/indexed-db.ts [products + scanSessions]

Dedicated Dashboard tab
    -> library/filter-sort.ts [pure filtering, sorting; 25 rows/page in UI]
    -> pricing/competitor.ts [Suggested Base estimate / manual override]
    -> background/index.ts [trusted command router]
    -> background/engine.ts [durable sequential Seller Queue]
    -> background/chrome-gateway.ts [work-tab ownership]
    -> content/adapter.ts [Seller Editor DOM actions + Submit proof]

03 / LISTING → Seller Operations (read-only, in Dashboard)
    -> background/seller-operations.ts [explicit Chrome tab identity + scan orchestration]
    -> seller/operations-reader.ts [selected Incomplete/Inactive + visible row data]
    -> seller/tab-state.ts + pagination.ts [verified nav and complete paging]
    -> dashboard/index.ts [isolated temporary preview; no DB writes]

Separate Pricing Calculator tab
    -> pricing/engine.ts [pure Cost-Based calculation]
    -> pricing/competitor.ts [separate competitor model]
```

## Immutable identities and important guarantees

1. **Source product identity:** `competitorMallId:sourceGoodsId`. Source products do not become Seller targets just because titles match.
2. **Seller target identity:** Seller Goods ID from a complete `Read Seller Incomplete` scan, with original page/row order. Eligible only when `Product to be completed` and green Base price check are both verified.
3. **Per-Mall duplicate protection:** `sellerMallId:sourceGoodsId`; a completed receipt for one Seller Mall does not block other Malls. Original legacy receipts are preserved.
4. **Frozen batch:** Save source order, Seller Mall ID and target order at batch start; the user changing Library filters later must not change an in-progress Queue.
5. **One outstanding Submit attempt:** A click is not success. The owned Editor must provide a matching explicit `Submission successful` acknowledgement. If uncertain, pause safely; no automatic repeat Submit.
6. **Image upload:** Wait for Main Image preview to be ready, Save the carousel and verify result before advancing.
7. **Fail closed:** A missing/ambiguous DOM control, uncertain pagination or changed Seller Editor never authorizes a random click or a false Success.
8. **Privacy/storage:** Shop research, Seller receipts and manual overrides remain local; removed legacy lookup is no longer accessed.
9. **State compatibility:** `AppState.schemaVersion = 2`, IndexedDB `DB_VERSION = 2`, `DB_NAME = temu-top-sales-manager-v1`. Version 1.0.1 does **not** mutate these keys.

## Shared types and extension points

- `src/shared/types.ts`: actual `SourceProduct`, `SellerTarget`, `AppState`, `QueueItem`, `SubmissionEvidence`, `DashboardCommand` contracts. These remain backward-compatible in v1.1.0.
- `src/seller/tab-state.ts`, `seller/pagination.ts` are shared safe navigation helpers; `seller/target-scanner.ts` is the existing Initial Listing reader, while `seller/operations.ts` and `seller/operations-reader.ts` provide a separate read-only Inactive/Incomplete product snapshot.
- `src/listings/history.ts`: immutable link between Source Goods ID, Seller Mall ID and Target Goods ID; future Price/Category/Stock tools can use **verified** mappings without guessing by Title.
- `src/pricing/competitor.ts`: isolated Suggested Base calculation; **not** proof of profit. Future Price Update should freeze the estimate per target before writing.
- `src/background/chrome-gateway.ts`: tab ownership and a lease around Chrome tab operations; future operation workers should not manipulate the same Seller tab concurrently.

## v1.1.0 read-only Seller Operations invariants

- Three separate buttons: Category reads `Incomplete`, Price and Stock independently read `Inactive`. They only click Seller navigation tabs and pagination; they do not click product/price/stock/Edit controls.
- The Dashboard automatically resolves the sole open Chrome Seller Products tab (zero/multiple tabs fail closed). Every page read reconfirms the same tab ID, window and supported URL. The tab is never created, activated or reloaded by Operations.
- Read all rows across pages, verify page progression and total count, reject missing/duplicate Goods IDs, and do not publish partial results. A verified zero-product tab is allowed.
- Seller Mall identity is sourced from **the current Temu Products page global** and double-checked at each sensitive request. It is not independently authenticated against the Seller backend. Never authorize future writes solely from stale UI state.
- The snapshot remains only in memory. No new IndexedDB tables, queue checkpoint modifications, schema/version bumps or automatic cross-step triggers.
- Initial Listing Queue remains available inside the collapsible legacy panel; its `SCAN_SELLER` command may now explicitly use the automatically resolved Seller Products tab.

## What must not be coupled in future releases

- Do not graft Category/Price/Stock actions into the current `QueueEngine` `description/image/submit` steps.
- Do not overload the competitor `Scan All Items` state or the old Incomplete Seller-target snapshot for new Seller inventory scans.
- Do not use `SourceProduct.usedAt` as a global dedupe lock. Use the per-Mall history.
- Do not reuse Submit acknowledgement as evidence of Category approval, Price approval, inventory validity or public Active state.
- Do not infer seller Mall identity from the user-entered Mall ID alone when multiple Seller accounts are open. Future read/operation flows need an independent identity check.

## Build, release and tests

- `package.json.version` is the release value; `npm run release:set-version -- x.y.z` updates Manifest, APP_VERSION handshake and HTML indicators together.
- `scripts/tooling/release-metadata.mjs` is the release consistency guard used by the build and verification scripts.
- `scripts/tooling/typescript.mjs` loads local TypeScript or a globally available compiler, without machine-specific `/opt/nvm/...` assumptions.
- `npm run verify` runs offline regressions, builds `dist/` and checks the Chrome asset set/version coherence.
- Tests in `tests/` exercise DOM helpers and state logic; Chromium-dependent tests can skip when headless Chrome is unavailable. Live Temu testing is still required.

Historical architecture and old transition notes are archived in `docs/legacy/ARCHITECTURE-up-to-v0.3.5.md`.

## Branding v1.1.0

The public display name is **Temu Listing Manager**. `DB_NAME`, storage keys, internal scan-mode labels and messages are intentionally unchanged for backwards compatibility. Future Seller Operations modules must not modify existing queue/storage contracts merely to rebrand the extension.

## v1.1.1 Seller Operations row identity

Inactive can render one visible row per SKU, including multiple rows with the same Goods ID. The read-only Operations scanner has a separate SKU-aware identity guard: rows are distinguished by `goodsId + skuIds[]`; repeated overlapping SKU identifiers for the same Goods ID, or repeated Goods IDs with missing SKU identifiers, are errors. `rowSignature` and page signatures include SKU IDs to prevent false same-page detection when a page changes but Goods IDs remain identical. Initial Listing scanner continues to select targets by Goods ID; the two flows must not be conflated. No database migration and no write actions.

## v1.1.2 single-page Inactive footer

Temu Inactive reports a row total as `N SKU(s) in total` (rather than `N product(s) in total`). `sellerTotalRows` now recognizes both footer labels without mistaking the `25 each page` selector for a page number or total. The read-only Operations scan finishes only when the scanned SKU row count matches the declared total, or when pagination is independently verified. Multi-page and duplicate SKU safeguards are unchanged.

## v1.1.3 Category Correction candidate identification

`Seller Operations Category scan → background/index.ts → reconcileProductReceipts → seller/category-readiness.ts → dashboard/index.ts`

- Durable Seller-target linkage already exists in `listingHistory`, keyed by `(sellerMallId,sourceGoodsId)` and storing a `targetGoodsId` created only after verified Submit. `QueueEngine.finishItem` now additionally freezes `submittedTitle` inside `CompletionRecord`; reconciliation copies it to future listing receipts. Older confirmed receipts remain unchanged and use Library title fallback when available.
- `category-readiness.ts` evaluates **Target Goods ID**, selected Seller Mall, **confirmed nonlegacy receipt**, `Incomplete / Product to be completed`, green Base Price and matching full Seller title. `In process` remains waiting. Unknown/ambiguous cases fail closed and appear as needs verification or not initial listed; they do not enter the Ready-only view.
- Category is **Goods-level**, whereas Price/Stock views are **SKU-level**; no duplicated Goods ID is emitted as multiple future category actions. The `readyCategoryGoodsIds` helper returns unique ready Goods IDs and rejects mixed-variant readiness.
- Read-only Category results are temporary in Dashboard memory. Any future Category *write* pipeline must reverify the live Seller tab, account identity, recommended Category choice and submission evidence. A matching title is an extra consistency signal, **not verified moderation approval**.
- There are **no new IndexedDB stores, no database migration and no change to Chrome permissions**. Existing Seller Queue and Editor behavior is unchanged except for recording optional immutable `submittedTitle` after confirmed completion.

## v1.2.1 dynamic Mall identity / same-tab Switch stores

- `src/background/seller-mall-sync.ts` is the **only** Seller Mall reader. It executes a self-contained function in `MAIN` world to extract `window.rawData.store.layoutData.mallData.mallInfo.{mallId,mallName}`, validates the result, samples twice and revalidates Tab ID/Window ID/Products URL before and after. No manual Tab→Mall binding is stored or trusted.
- `src/seller/products-tab.ts` is the shared Seller Products locator. A Tab ID is not shop identity; one tab may change `mallId` without URL change.
- `Dashboard → SELLER_OP_TABS` re-checks identity every ~4 seconds while idle and on manual Sync; a detected Mall change clears transient Seller operations and selections and refreshes per-Mall Submitted/Category history. When identity is unavailable, history is not attributed to any previous Mall.
- Before and after each Seller Operations page navigation and each Initial Listing target page read, the Background re-reads and compares the Mall with the request. No partial snapshot crosses a shop switch.
- `QueueEngine`'s optional `verifySellerMall` dependency checks the original saved Products anchor and batch Mall **before each step**, including before Submit intent is recorded. A mismatch pauses Queue without automatically moving the batch to another Mall. Resume/Retry/Check result verify the locked Mall too.
- Chrome storage keys and IndexedDB schema remain unchanged; historical manual binding keys from v1.2.0 are ignored.

## v1.2.2 single Seller Products tab resolution

`src/dashboard/seller-session-selection.ts` resolves the only Seller Products tab (exactly 1 candidate); 0 or 2+ candidates return no selected session. `src/dashboard/index.ts` binds the read-only Workspace to that tab, shows the live Mall Name/ID and manual Sync button, and retains four-second automatic identity refresh. No tab dropdown or manual mapping logic remains. Underlying Content/Background per-Mall checks, Queue safeguards, research and storage are unchanged.

## v1.2.3 Multi-tab Seller selection and Vietnamese UI

- `src/dashboard/seller-session-selection.ts`: pure helper selects a tab with live verified Mall, preserves current active tab, prefers same-Mall fallback on close, never blocks on multiple Products tabs.
- `src/background/seller-mall-sync.ts`: obtains live Mall ID from `window.rawData`; `replacementSellerTab` verifies each fallback tab independently; a wrong-Mall tab cannot take over a saved batch.
- `src/background/index.ts`: restart read-only Seller Ops and Initial Listing target scans from page 1 if selected tab actually closes, only on a matching-Mall tab. Never merge partial scans.
- `src/background/chrome-gateway.ts`: for queued Initial Listing, re-anchor the verification tab only when the old tab is truly closed and another matching-Mall tab is available in the same Chrome window; batch identity and frozen target Goods IDs are immutable.
- `src/shared/ui-vi.ts`: Vietnamese UI-only state/notice/error mapping. Persisted enum values and protocol messages stay unchanged. Dashboard and Pricing templates/scripts are localized.

## Lịch sử v1.2.4 (đã thay thế trong v1.2.6) — Chỉnh sửa sản phẩm / Initial Listing quick action

- `03 / ĐĂNG BÁN` có bốn nút; **ops-initial** là nút chuyển giao diện đến `initial-listing-panel` hiện có (mở `details`, cuộn đến, đánh dấu nút đã chọn). Ba nút còn lại điều khiển scan *chỉ đọc* tại Incomplete/Inactive.
- Logic điều hướng chỉ nằm ở `src/dashboard/index.ts` (`showInitialListingQueue`, `selectSellerAction`), không thêm DashboardCommand, Background action, Queue, extension permissions hay dữ liệu lưu mới.
- Chỉ `scan-seller` mới quét danh sách Seller mục tiêu, chỉ `start` sau xác nhận mới gọi `CREATE_AND_START`. Bộ bảo vệ Mall ID và cơ chế `Pause / Resume / Retry / Check result` được giữ nguyên.
- Nếu cần thêm chức năng trong tương lai, thêm button ở `seller-operation-buttons` và module chuyên biệt riêng; **không** nhân bản Initial Listing Queue.

## Lịch sử v1.2.5 (đã thay thế trong v1.2.6) — Chỉnh sửa sản phẩm: hiển thị kết quả trực tiếp trong Seller Workspace

- Nút `ops-initial` tại `public/dashboard.html` gọi `runInitialSellerScan()` trong `src/dashboard/index.ts` (cùng handler với nút `scan-seller` bên dưới), thay cho `showInitialListingQueue()` của v1.2.4. **Không cuộn xuống Queue.**
- `runInitialSellerScan()` chỉ gọi Dashboard command `SCAN_SELLER`, lệnh đã có để phân trang, lọc `Product to be completed` + green Base Price, và lưu `TargetSnapshot`. Không có command mới hoặc engine ghi dữ liệu mới. Chỉ Start của Queue mới gọi `CREATE_AND_START` sau xác nhận.
- `src/dashboard/initial-target-preview.ts` chuyển danh sách `SellerTarget[]` đủ điều kiện thành `SellerOperationProduct[]` để dùng chung UI bảng, tìm kiếm, phân trang 25 dòng. Không làm thay đổi `SellerTarget`/Engine/Submit/Status.
- `src/seller/target-scanner.ts` lấy optional `productTitle`, `skuIds`, `category`, `basePrice`, `quantity` bằng chính `recordFromRow()` của `operations-reader.ts` khi đọc từng DOM row; metadata **chỉ phục vụ hiển thị**, lỗi metadata không ảnh hưởng điều kiện eligibility hoặc hàng đợi. Snapshot đã lưu từ các bản cũ không có metadata vẫn dùng được.
- Các nguồn dữ liệu Category/Price/Stock của `SELLER_OP_SCAN` vẫn hoàn toàn độc lập với Initial Listing; bốn thao tác chỉ dùng chung vùng hiển thị. Mỗi lần chuyển Mall tự xóa preview để tránh hiển thị nhầm shop. Bộ kiểm tra tab/Mall của Background và Queue giữ nguyên.

## v1.2.6 — One Workspace / One Queue (historical layout, superseded by v1.2.7)

- `public/dashboard.html`: `#seller-operations` chứa bốn nút chức năng và vùng kết quả chung. Ngay sau bảng Seller là một `#initial-listing-workspace[hidden]` chứa **Queue Engine controls, progress, retry diagnostics and source queue table**. Không còn `#initial-listing-panel`, `#scan-seller`, `#target-preview` hoặc `#target-rows`: bảng kết quả dùng `#seller-ops-rows` để thể hiện Seller targets đủ điều kiện, không nhân bản dữ liệu.
- `src/dashboard/index.ts` chỉ có một `runInitialSellerScan` thực hiện `SCAN_SELLER` khi Idle/Completed và một handler `start` thực hiện `CREATE_AND_START` sau xác nhận. Hàm `openInitialListing` nhận biết Running/Pausing/Ready/Paused để **chỉ mở checkpoint**, không chạy quét mới làm thay đổi danh sách đích, hàng đợi hoặc trạng thái Submit.
- `renderQueue` luôn nhận state/targets từ `OVERVIEW` và cập nhật Queue dù đang ẩn. Khi Dashboard reload giữa một batch đang chạy/tạm dừng, vùng Queue tự hiển thị; chuyển sang tab Seller dự phòng cùng Mall vẫn có quyền truy cập nút Pause và Retry. Nếu Mall đổi khi đang Running/Pausing, hiển thị cảnh báo và nút Pause nhưng không cho tiếp tục ở Mall khác.
- `selectSellerAction` là điểm chuyển UI duy nhất, ẩn `#initial-listing-workspace` khi chọn Category/Price/Stock; không xóa checkpoint trong storage. Background `SCAN_SELLER`, `CREATE_AND_START`, Editor, Upload, Submit, pricing, IndexedDB và quyền Chrome **không thay đổi**.

## v1.2.7 — One Seller Goods ID table with inline Queue state

- UI order inside `#seller-operations`: four action buttons → `#seller-ops-status` → **`#initial-listing-workspace` with Queue controls/progress/delay diagnostics** (only when `ops-initial` is selected) → search/metrics → **one `#seller-ops-rows` table**. The duplicate `#queue-rows` and `.queue-table` no longer exist. Category, Price and Stock continue to use this same table in their separate read-only modes.
- `src/dashboard/initial-queue-overlay.ts` derives a read-only map from the one durable `AppState`: **target Seller Goods ID → assigned QueueItem / SkippedTarget / confirmed receipt**. It never attributes unassigned sources to a target by index, never associates data from a different Seller Mall, and treats duplicate assignments as conflicts. Existing engine mapping and checkpoint persistence remain authoritative.
- `renderQueue` updates summary/progress every `OVERVIEW`, and the Goods ID rows are repainted on a changed `AppState.revision`, preserving active search filters/page. `renderSellerOperations` displays assigned Source name and Queue status/step/error on each actual Seller target row. A Goods ID that has no assigned Queue source is not marked as Submitted.
- Saved batches are restored from `AppState.targets` if their separate complete Seller scan snapshot is missing. This is explicitly labeled **checkpoint-only data**, never presented as newly verified Seller scan. A running/paused Queue belonging to another Mall is still blocked and not merged into the selected shop.
- No new Dashboard commands, write adapter, storage schema, permission, or extra queue were added. The existing seller-scoped Source→Target Submit contract is unchanged.

## v1.2.8 — IndexedDB connection recovery without destructive reset

- `src/database/indexed-db.ts` caches one database connection per service worker. `onversionchange` and `onclose` invalidate it. A synchronous `db.transaction(...)` failure with `InvalidStateError`/`NotFoundError` means no transaction has started; the database handle is invalidated and reopened **once**.
- In-flight requests and transactions are **not replayed automatically**, because a commit outcome can be ambiguous. SaveScan remains atomic within `products` + `scanSessions` transaction.
- `onupgradeneeded` recreates missing schema stores when the entire DB has been externally deleted; it never invokes `indexedDB.deleteDatabase()` and retains `DB_NAME` / `DB_VERSION=2`.
- Storage-specific `AppError` codes are propagated through Background `TEMU_SCAN_RESULT` and displayed on the Dashboard and competitor overlay, including original IndexedDB error names in diagnostics.
- No guarantee to restore deleted `listingHistory`: Source Library can be rescanned; loss of historical Seller receipts requires separate audit/backup and must not be silently treated as 'never submitted'.

- `databaseConnectionRevision()` tăng khi connection bị invalidated. Bộ đồng bộ `synchronizedReceipts` trong background sẽ xóa cache khi revision đổi để ghi lại những confirmed receipts còn trong checkpoint qua hàm idempotent; không thể phục hồi dữ liệu đã xóa không còn nguồn.
