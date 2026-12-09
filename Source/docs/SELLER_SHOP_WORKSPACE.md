# Seller Shop Workspace — v1.2.6 Multi-tab Seller Auto Sync

## Identity model

- A Chrome Tab ID identifies a **browser surface**, not a Seller shop. The same `seller.temu.com/products.html` tab may display different shops after Temu **Switch stores** without URL or tab ID changes.
- The canonical key is a valid `mallId` from the current tab's `window.rawData.store.layoutData.mallData.mallInfo`. The visible shop label is `mallName` from that same object. Never infer Mall ID from Title, Goods ID, local profile aliases, old manual link records or a fixed default.
- `src/background/seller-mall-sync.ts` runs a small self-contained reader in **MAIN** world (`chrome.scripting.executeScript`). It returns **only mallId and mallName**, not the full global/raw account data. The reader samples the same tab twice, 400 ms apart, and verifies tab ID, window ID and Products URL before and after each sample. If either value changes/is missing, **fail closed**.
- The Dashboard automatically selects a valid Seller Products tab, even when **multiple tabs** are open; it preserves the currently selected tab if available, and prefers another tab with the same *verified* Mall ID if the first tab closes. No dropdown is needed. Invalid or unreadable Mall ID disables operations; URL/Tab ID alone never verifies shop identity.
- The Dashboard polls the current Seller Products tab roughly every **4 seconds** while idle. The `Sync current shop` button requests an immediate check. On Mall change, clear only transient Seller scan/selection; preserve all indexed product research, historical per-Mall Submitted receipts and Queue state.
- A page-reported Mall ID is not a cryptographically authenticated login identity. Future write automation must separately validate every targeted Goods ID/SKU ID and live shop, and obey Temu review status.

## Safety invariants

- **Unrecognized shop = no operations**: invalid/missing `rawData` yields `syncState:'unavailable'`, no cached/Mall fallback. Product Library remains readable without applying an unrelated shop's Submitted status.
- **Seller Operations scan**: Category reads Incomplete, Price/Stock read Inactive. The Background checks `sellerMallId` before and after page reads and navigation. A mid-scan switch means the entire read-only snapshot is rejected, not partially used.
- **Initial Listing target scan**: verify the Mall before/after every page read and Next; only save a complete target snapshot with the live Mall ID.
- **Initial Listing Queue**: freeze Mall at LOAD_BATCH; `QueueEngine` calls `verifySellerMall` before every step and before persisting Submit intent. If its Products anchor tab was *closed*, the verifier may re-anchor only to another **same-window, same-Mall** Products tab, without changing batch Goods IDs, queue or submission evidence. If the old tab merely switched stores, it must fail closed. No automatic re-binding to another Mall.
- **Resume / Retry / Check result**: reject if original target scan or live Mall no longer matches the batch. Never automatically replay Submit after an unknown result.
- **Category readiness**: confirmed receipt must be keyed by the **current Mall ID and Target Goods ID**. No Category Ready inference from status/price alone; untracked items may have been manually edited.
- **Price/Stock**: preserve each SKU row under its Goods ID, and do not confuse multiple variants with duplicate Goods IDs.
- **Legacy storage**: `temuListingManagerTabBindingsV1` and shop profiles may still exist in Chrome storage from v1.2.0 but are **never consulted**. DB schema remains unchanged.

## Required manual QA on authenticated Temu

1. Keep one or several Products tabs open. Switch to DATG (`741070854014183`) and click Sync; verify Mall ID/name.
2. Click Switch stores → Fillinus Thov (`741070854014177`) without changing Tab ID/URL, then watch the Dashboard update automatically. Test the reverse switch too.
3. Verify Product Library's per-Mall Submitted statuses change with the shop. A Seller scan from one Mall must not appear as the live data of another Mall. No data is deleted from the global research library.
4. Run Category Correction on Incomplete and Price/Stock on Inactive; compare Goods ID, SKU count, status and pagination with Seller.
5. During a read-only multi-page scan, switch shops: no partial snapshot should be accepted. A brief missing Mall should disable operations until Temu finishes loading.
6. For a **test listing only**, interrupt an Initial Listing before Submit by switching Mall; the Queue should safely pause without submitting to another Mall. Do not perform this test on an active sale listing.

## Limitations

- The detection source is a Temu page global. A future Temu frontend redesign may remove or rename the field; the extension must display **Unavailable** and stop, not fall back to stale values.
- The live workspace sync is automatic, but **full Category/Price/Stock scans are still triggered by their respective buttons**. Switching Seller shops does not silently edit or auto-submit anything.
- No Product Category Submit, Base Price write, Stock write or automatic Active publication in this version.

## v1.2.3 — Nhiều tab và tự chuyển tab dự phòng

- Có thể mở nhiều `seller.temu.com/products.html` tab. Không dùng Tab ID làm Mall ID. Mỗi tab được lấy `mallId/mallName` trực tiếp trong MAIN world hai lần để tránh đang Switch stores.
- Dashboard ưu tiên tab đang dùng; nếu bị đóng, chọn tab còn hoạt động cùng Mall ID nếu có. Nếu chỉ có shop khác, Dashboard tự chuyển Workspace và xóa kết quả tạm; không tự thay đổi batch cũ.
- Các quét Category/Price/Stock là read-only: khi tab đóng giữa chừng, tìm tab dự phòng **cùng Mall ID**, rồi **quét lại toàn bộ** từ đầu. Quét Incomplete để tạo hàng đợi ban đầu cũng hoạt động tương tự trong cùng cửa sổ. Không ghép các trang từ các tab khác nhau.
- Queue đã tạo có thể thay thế tab *xác minh shop* chỉ khi tab cũ đã **đóng hẳn** và tab mới cùng cửa sổ và cùng Mall ID; nếu đang Switch stores trên tab chưa đóng, Queue vẫn dừng để tránh thao tác sai shop.
- Dashboard, Pricing, bộ quét và các thông báo được Việt hóa. Giá trị trạng thái Temu và khóa dữ liệu giữ nguyên.

### v1.2.5 — Mở nhanh Đăng bán ban đầu

Tại 03 / ĐĂNG BÁN, nút **Chỉnh sửa sản phẩm** đưa người dùng về Hàng đợi Seller Incomplete cũ. Không thay đổi liên kết Mall, fallback nhiều tab hay bộ kiểm tra identity trước mỗi bước Submit.

### v1.2.5 — Quét nhanh Incomplete ngay dưới bốn nút

- Nút **Chỉnh sửa sản phẩm** trực tiếp quét Seller Incomplete theo chính sách cũ và hiển thị danh sách **đủ điều kiện** ở bảng Seller Operations bên dưới. Không còn tự cuộn đến Hàng đợi.
- Cùng `SCAN_SELLER`, cùng TargetSnapshot, cùng Mall ID. Nếu scan không hoàn tất, không hiển thị tập hợp hàng đợi thiếu. Metadata chỉ đọc không chi phối điều kiện lọc Seller.
- Initial Listing Queue phía dưới vẫn quản lý lựa chọn nguồn, thực hiện chỉnh sửa/Upload/Submit sau bước xác nhận rõ ràng; các thao tác Category, Price, Stock vẫn chỉ đọc.

### v1.2.6 — Chỉnh sửa sản phẩm và Queue trong cùng Workspace

- Nút **Chỉnh sửa sản phẩm** quét Incomplete và cho xem danh sách đủ điều kiện ở bảng chung; Queue/Submit actions ngay bên dưới trong cùng Seller Workspace. Panel Queue tách rời không còn.
- Một bộ quét `SCAN_SELLER`, một TargetSnapshot, một Queue Engine; không quét lại khi có checkpoint Running/Ready/Paused; Queue tự mở sau Reload để không mất nút Pause/Retry.
- Các chức năng Category/Price/Stock vẫn chỉ đọc, nhấn các nút này không xóa Queue; tất cả tác vụ ghi tiếp tục kiểm tra Mall ID trước mỗi bước.
