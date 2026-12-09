# Seller Operations — v1.2.4 auto Mall-scoped read-only phase + planned write workflows

> Cập nhật v1.3.17: **Price Update đã có luồng ghi Base trong Inactive** theo bản xem trước và receipt riêng; xem [PRICE_UPDATE_V1317.md](PRICE_UPDATE_V1317.md). Phần Phase 1 và kế hoạch dưới đây là lịch sử; Category/Stock vẫn chỉ đọc. Multi-SKU chưa rõ nhóm màu chưa tự cập nhật.


## Goal

Separate Seller maintenance from Initial Listing: **Read Seller Products**, **Run Category Correction**, **Run Price Update**, **Run Stock Update**. Each action has its own button, progress/diagnostic status, eligibility criteria, Pause/Resume and durable checkpoint. Finishing one action **never automatically starts another**.

## Phase 1 — read-only Seller products (IMPLEMENTED in v1.1.0)

- A dedicated panel within **03 / LISTING** displays **open seller.temu.com Products tabs** in a selector (not competitor shop tabs), including window and tab IDs.
- Operator chooses the correct Chrome tab and confirms a one-time session link to its Seller Mall ID. **Authentication/Mall identity is not yet provable from the Seller DOM**; display an explicit warning and require human verification. No product writes are enabled.
- **Category Correction** reads **Incomplete**; **Price Update** and **Stock Update** each read **Inactive** on demand. Automatically click the intended navigation tab and page links only. Scan all pages and return the view to page 1. Never modify listing values. Never overload the existing Initial Listing target snapshot.
- For each visible Seller Goods ID, return the operator Mall, chosen Chrome tab, Goods ID, SKU ID(s), visible title, category, status/substatus, Base price and green-check indicator, quantity, page/order and captured time. Missing values remain blank or marked unknown.
- Product data is **read-only** in Phase 1. Reject partial/ambiguous scans; show results only after completion. Results are temporarily held in Dashboard memory, no IndexedDB migration or write. The three button labels are future actions but currently **load products only**.

## Independent operational queues — future releases

| Button | Source tab | Input and checks | Completion evidence |
| --- | --- | --- | --- |
| **Category Correction** | `Incomplete` | Distinguish `In process` (skip) from eligible `Product to be completed`; inspect correct product and Temu recommendation, review ambiguous categories before submit. | Confirm Category change request accepted; await separate review. |
| **Price Update** | `Inactive` | Resolve target Goods ID to the exact Source ID and previously approved/edited Suggested Base; require valid SKU mapping, verified money input and explicit operator approval if Cost unknown. | Confirm Price update accepted; separate `pending` vs `approved` review state. |
| **Stock Update** | `Inactive` | Require Price-approved state and real quantity for the correct Seller SKU/warehouse; never invent stock. | Confirm quantity update accepted and later verify `Active` independently. |

## Data and concurrency

- New Seller snapshot schema/store should be **separate** from existing `TargetSnapshot` and `AppState` of Initial Listing. Any IndexedDB additions require a deliberate additive migration with tests and a DB_VERSION bump.
- Future operation receipts keyed by **Seller Mall + Seller Goods ID + operation type + operation attempt**, with SKU-level keys for inventory/price variants. Keep original Source Goods ID association through existing `listingHistory`.
- Allow at most one mutating operation per Seller Mall/session at once; never run Category/Price/Stock in parallel over the same Seller tab.
- Record `not_started`, `eligible`, `running`, `submitted_for_review`, `approved`, `blocked`, `error` with evidence and timestamps. Avoid claiming a listing is public until the separate `Active` check succeeds.
- Chrome tab transitions can be transiently rejected. Future per-operation tab retries may retry **only** safe navigation/focus, never a Submit/price/stock write after an uncertain result.

## Implementation sequence

1. Read-only tab selection + Seller snapshot; verify actual Seller Mall ID and the two Temu tabs.
2. Category adapter + separate Category Queue, with robust UI confirmation and category-match validation.
3. Price adapter + batch price snapshot and reviewer input; no guaranteed-margin claims for unknown Cost.
4. Stock adapter + SKU/warehouse inventory confirmation.
5. Active/review status monitor, explicit run status and audit export.

**Phase 1 is shipped in v1.1.0 as read-only scanning only.** Category/Price/Stock edits, their durable write queues and Active verification are still unimplemented. Preserve the existing Editor and Submit baseline throughout those additions.

### v1.1.1 SKU-aware Seller rows

Price and Stock reading preserves separate rows for each Seller SKU even when multiple variants share one Goods ID. This is **not** a write workflow. Future price and inventory automation must use the composite Goods ID + SKU ID identity to target variants precisely. Unreadable/duplicated SKU identities are rejected, not guessed.

### v1.1.2 one-page Inactive footer support

Inactive shows SKU row totals such as `8 SKU(s) in total`, even when all 8 variants share one Goods ID. Both Price Update and Stock Update read all SKU rows, accept one verified page without Next, and never change stock/price.

### v1.1.3 — Distinguish bait from post-Initial Listing Category candidates

- **Never** use `Incomplete / Product to be completed` plus green Base Price alone to decide that Category Correction can run: bait products and reviewed edited products can share that exact display.
- The extension already stores **confirmed Initial Listing** relationships by `(Seller Mall ID, Source Goods ID) → Target Goods ID`. v1.1.3 saves an **immutable submitted Title** in newly confirmed completion records, and uses the old Product Library title only as a conservative fallback for previously confirmed records.
- Read-only `Category Correction` joins `Incomplete` rows to confirmed records by **selected Seller Mall ID + Target Goods ID**. A matching record with status `In process` is **Waiting for Temu**; other rows are only **Category Ready** when status is back to `Product to be completed`, Base Price is green and the full Seller Title matches the submitted title (allowing punctuation/spacing differences, not fuzzy text). Missing/legacy/conflicting records are never automatically ready.
- Multi-SKU rows with a shared Goods ID are evaluated as **one category candidate**, not separate category requests. A Goods ID is ready only when all its variants agree. The UI defaults to showing only ready rows and can reveal every excluded row with reasons; no Category submit is implemented yet.
- Approval may still require checking the actual Category popup; this gate is **not evidence of final Temu approval**. The chosen Mall ID is not authenticated against the selected Seller tab, so future write automation must add an independent identity check.
- CSS clamps the **Seller Operations Title** to two lines + ellipsis while keeping the complete title in a tooltip. Price Update and Stock Update remain unmodified read-only scans of `Inactive`.


### v1.2.0 — Multi-shop workspace baseline

See `docs/SELLER_SHOP_WORKSPACE.md`. Removed always-visible Mall input; tab link is session-scoped; all scan/start routes validate the linked Mall in the background. Stage cards now show all Incomplete/Inactive states and search within the selected Mall. The three operations remain read-only.

### v1.2.1 automatic Seller Mall detection

- The Seller Products page provides `mallId` and `mallName` in `window.rawData.store.layoutData.mallData.mallInfo`. A MAIN-world reader obtains just those two fields; a URL/Tab ID alone is never a shop identifier.
- Dashboard automatically switches Mall-scoped history/selection when Temu **Switch stores** changes identity in the same tab. Invalid or changing identity blocks all Seller operations; do not reuse old saved manual bindings.
- Initial Listing target scan and Queue stay locked to the Mall captured from Temu. Any mismatch across pages or before a Queue step fails closed. These safeguards are required before implementing Category, Price or Stock **write** actions.

### v1.2.2 UI simplification

No Seller Shop Tab dropdown is needed when the browser has one Seller Products page. The Dashboard shows live Mall ID/name read from that tab; zero valid Seller Products tabs leave operations disabled; multiple tabs are supported with verified live Mall ID. Sync remains automatic when Temu Switch stores changes the Mall without changing the URL.

### v1.2.4 — Initial Listing trong hàng nút 03

Nút **Chỉnh sửa sản phẩm** xuất hiện bên trái Danh mục, chỉ mở panel Initial Listing hiện có ở phần dưới. Nó không tự quét/chỉnh sửa khi click; các thao tác Queue cũ và bộ kiểm tra Mall ID không thay đổi. Các nút Category, Price, Stock vẫn chỉ đọc; trạng thái được phân biệt rõ trên giao diện. Đây là bước chuẩn hóa điều hướng, không xây dựng engine mới.
