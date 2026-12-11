## [1.3.30] - 2026-12-11 - Shared Inactive restrictions for Product Edit and Base Price Update

- Centralized the two Inactive do-not-edit rules in `src/seller/inactive-restrictions.ts`: `Review blocked reason` in the Status cell, and a visible exact `Apply` price offer scoped to the same row's Base Price cell.
- Both the Product Edit target scanner and the Base Price Update planner reject the entire Seller Goods ID if any of its SKU rows match either rule; blocked price rows remain visible as ineligible in the preview, never selectable for sending.
- Price Editor now rechecks the shared rule on the live Seller row before clicking the Base Price edit button or sending price changes. This protects against changes since the scan.
- Previous Price Update previews without `inactiveRestrictionsVersion` cannot start another batch, and the Dashboard disables their selection and Start controls until the user explicitly refreshes the Inactive preview. Saved receipts and history are preserved.
- Preserved Incomplete editing, pricing formulas, library/gallery, existing queue/receipt storage schemas, and Chrome permissions; added shared-policy and stale-preview regression tests.
- Offline validation: build/release check passed, 405 passing tests, 5 skipped; two DOM suites requiring `jsdom` could not run here. Not validated on a live Temu Seller session.

## [1.3.29] - 2026-12-11 - Skip Base Price Apply suggestions in Inactive Product Edit

- On Seller Products / Inactive, exclude Goods IDs where any SKU Base Price cell has a visible exact `Apply` offer for a proposed price. The original Base value or price pencil alone does not block a row.
- This rule combines with the existing `Review blocked reason` exclusion and applies to the full Goods ID before the Listing Queue is saved.
- New snapshots record a typed Apply-check result; older saved Inactive checkpoints are not reused. The queue also validates the check during preflight before opening the Editor.
- Keep Incomplete editing, the independent Price Update workflow, Product Library, data, and completion history unchanged. No schema or permission changes.
- Add regression coverage for supplied price markup, normal price rows, unrelated Apply controls, mixed SKU rows, and stale checkpoints.

## v1.3.28 — Loại Inactive review-blocked khỏi hàng đợi chỉnh sửa (2026-12-11)

- Chỉ trong **Chỉnh sửa sản phẩm (tab Inactive)**: đọc `Review blocked reason` từ đúng ô Status và loại Goods ID khỏi danh sách đủ điều kiện, kể cả khi dòng có Edit hoặc Base Price tích xanh.
- Nếu có nhiều SKU của cùng Goods ID, chỉ một dòng bị block là loại cả Goods ID; giữ nguyên thứ tự và số dòng đã quét, không thêm vào Listing Queue.
- Bản quét Inactive cũ không có bằng chứng đã kiểm tra review-blocked sẽ yêu cầu quét lại một lần trước khi tạo batch; hàng đợi cũ thiếu xác minh dừng an toàn trước khi mở Editor.
- Giữ nguyên Incomplete, Chỉnh sửa giá Inactive, Gallery, Get Product, Pricing, IndexedDB và lịch sử Submit. Không có thay đổi quyền extension.

## v1.3.27 — Product Library UI & Seller action labels (2026-12-10)

- Đổi nhãn ba nút Seller thành **Chỉnh sửa sản phẩm (tab Incomplete)**, **Chỉnh sửa sản phẩm (tab Inactive)** và **Chỉnh sửa giá (tab Inactive)**; giữ nguyên ID và handler.
- Thiết kế lại riêng các dòng Product Library: ảnh thumbnail lớn, title rõ, thông tin shop/Goods ID gọn, nguồn Get và nút Gallery nằm chung một hàng thay vì kéo dài toàn cột.
- Gallery hiển thị số ảnh còn sử dụng (ví dụ 4/6 ảnh), dòng được chọn có nền nhấn nhẹ; không thay đổi lựa chọn ảnh, giá Base, bộ lọc, hàng đợi hoặc lịch sử.
- Không thay đổi IndexedDB schema, Chrome permissions, Seller price/editor automation hoặc mapping chống trùng.

## v1.3.26 - Seller workspace cleanup

- Remove the Category Correction and Stock Update buttons, scanning modes, backend branches, eligibility gates, associated tests and unused styles.
- Preserve the shared Seller table metadata and Price Update scanner; move price matching title normalization to an independent module.
- Retain Incomplete/Inactive editing queues, history, Product Library, Gallery Manager, Single Product Get, and the Base Price workflow.
- No IndexedDB schema or saved listing history migration.

## v1.3.25 — Single Product Capture + Gallery Manager (2026-12-10)

- Thêm popup Get Product chỉ trên trang chi tiết Temu; tab khác vẫn mở Dashboard khi bấm icon.
- Collector allowlist lấy Goods ID, Mall ID, shop, title, USD price và gallery ảnh từ `window.rawData` (ngữ cảnh MAIN), không lưu rawData hay dữ liệu tài khoản.
- Product Capture và Shop Scanner dùng chung `products` IndexedDB, thống nhất merge/upsert, không ghi đè giá Base nhập tay, Submit receipts, Main Image hay ảnh đã chọn.
- Product Library có quản lý ảnh: loại/khôi phục, chọn Main Image, giữ gallery gốc; Editor vẫn chỉ dùng một Main Image như trước.
- Kiểm thử nguồn HTML thực tế dùng fixture chỉ chứa dữ liệu sản phẩm công khai, không kèm HTML/tokens tài khoản.
- Không thay đổi workflow Seller Incomplete, Inactive, Price Update, các queue và cơ chế chống trùng.

## v1.3.24 — Chỉnh sửa sản phẩm ở Inactive

- Thêm lựa chọn **Chỉnh sửa sản phẩm · Inactive** ở Seller workspace; vẫn sử dụng duy nhất một Queue Engine, một cơ chế Editor và lịch sử Submit.
- Quét Inactive qua Seller Operations reader có xác minh Mall/Tab/Pagination/Goods ID; không lọc `Product to be completed`, `In process` hoặc dấu tích xanh Base Price ở chế độ này.
- Lưu chế độ đích `targetView` trong checkpoint và target snapshot để Pause/Resume không sử dụng nhầm danh sách Incomplete.
- Đếm đủ các dòng SKU trong Inactive nhưng chỉ giữ một target mỗi Goods ID; giữ chống sửa lại Goods ID đã hoàn thành, xác minh Editor và Submit.
- Cập nhật giá trong Inactive, Source Research, Pricing và các tính năng khác không thay đổi.
- Chưa xác nhận live Temu rằng form Inactive có quy trình Submit giống Incomplete; cần kiểm thử một sản phẩm trước.

## v1.3.23 — Remove retired Teebiz integration

- Removed Teebiz-specific lookup UI, source-link column/filter, source parser/controller, background commands, alarm and dependency-specific permissions.
- Retained Temu seller mapping, Product Library, Source Research, Pricing and existing data/history. Old Teebiz metadata is left inert in existing Chrome storage to avoid destructive migration.
- On in-place update, delete the obsolete `teebiz.js` from the original extension directory; copying new files over old ones does not automatically delete outdated assets.

## v1.3.22 — Incomplete không có tích xanh

- Bổ sung nhận diện Initial Listing khi dòng `Incomplete` có `Product to be completed`, Base Price USD dương và nút Edit khả dụng trong Actions của cùng hàng dù thiếu tích xanh.
- Ghi riêng `initialPriceEvidence` (`green-check` hoặc `edit-action`), giao diện hiển thị rõ dấu hiệu thay thế; giữ thứ tự Goods ID và lịch sử/queue hiện tại.
- Không nới điều kiện cho Price Update Inactive, không dùng Contribution Goods/SKU thay ID thật; Item In process, Edit disabled, giá thiếu và không rõ đều bị loại. Editor vẫn xác minh Goods ID và form.
- Kiểm thử mock cho trường hợp giá $150 không tích xanh; chưa xác nhận live Temu với shop mẫu.

## v1.3.20 — Khắc phục popup OK giữ queue ở sản phẩm thứ hai

- Temu có thể để node spinner và spin-mask trong DOM dù màn hình đã hiển thị đầy đủ kết quả yêu cầu giá. Không dùng spinner làm điều kiện chặn vô thời hạn khi thông báo kết quả, 3 trường giá/ngày và nút OK đã xuất hiện.
- Vẫn xác minh chính xác title/variant, giá cũ, giá mới và checkpoint trong tab Seller trước khi ghi nhận kết quả hay bấm OK; receipt vẫn lưu trước bước đóng popup.
- Giữ cơ chế gửi lần lượt nhiều sản phẩm v1.3.18, không quét lại Temu, không tự gửi trùng, và không đổi logic tính giá / Seller mapping.
- Chưa xác minh trên Temu live; cần thử một batch hai sản phẩm và đối chiếu Nhật ký nếu còn dừng.

## v1.3.19 — Tiếp tục queue sau popup Temu đang xử lý giá

- Sửa bộ nhận diện popup “A new base price you applied is being processed”: Temu có thể giữ phần tử `beast-core-spin-mask` trong DOM ngay cả khi kết quả và nút OK đã hiển thị đầy đủ; không còn coi riêng sự tồn tại của mask là lỗi đang tải.
- Chỉ coi kết quả sẵn sàng khi không có spinner/aria-busy thực sự, đã có đủ Current base price, New base price, Date applied, và nút OK hiển thị/khả dụng.
- Trước khi đóng popup vẫn kiểm tra tên sản phẩm, biến thể và cả hai mức giá khớp target; lưu receipt trước khi gửi thao tác OK. Không Submit/Confirm lại nếu kết quả chưa rõ.
- Nếu kết quả đang dần tải, tiếp tục đợi trong thời gian giới hạn thay vì báo sai giá khi dữ liệu chưa hoàn chỉnh. Sau OK, engine giữ luồng chuyển sang sản phẩm tiếp theo của v1.3.18.
- Không đổi công thức Giá Base, mapping Mall/Goods/SKU, lịch sử, quyền Chrome, UI khác hoặc chế độ quét lại Seller.

## v1.3.18 — Batch cập nhật giá liên tiếp

- Sau khi một lượt cập nhật giá hoàn tất (Completed), cho phép chọn và gửi tiếp các dòng còn Ready trên cùng bảng đối chiếu, không cần quét lại Inactive.
- Không cho phép gửi lại dòng đã Submit; giữ nguyên receipt, run ID riêng cho từng lượt, và kiểm tra shop, mapping, giá nguồn, trạng thái và giá Seller trực tiếp trước khi sửa.
- Giữ giới hạn 15 phút cho lần gửi đầu; các lượt tiếp theo dùng cùng snapshot nhưng xác minh hàng Seller live trước mọi thao tác.
- UI lựa chọn mặc định các dòng Ready còn lại khi lượt trước Completed và giữ nguyên thao tác bỏ chọn của người dùng qua các lần refresh.

# Changelog

## [1.3.17] — 2026-12-04 — Tự động gửi Base Price trong Inactive

- Thêm planner nối nguồn/đích bằng lịch sử Submit theo Mall ID, Goods ID và SKU; preview giá hiện tại/giá mới và lý do chặn trong bảng Seller hiện có.
- Thêm adapter riêng cho bút Base Price → Edit base price → Submit → Confirm khi có → thông báo xử lý → OK, dựa trên HTML/screenshot đã cung cấp. Xác minh đúng sản phẩm, SKU và số tiền trước khi ghi.
- Dùng chung Base đề xuất/manual override của v1.3.16, không nhân/chia promotion thêm. Bản giá được chốt trước khi chạy, kiểm tra lại nguồn/cấu hình tại Start và giới hạn tuổi bản xem trước 15 phút.
- Thêm hàng đợi giá có checkpoint/receipts riêng, lưu ý định ghi trước Submit/Confirm và lưu kết quả trước OK. Kết quả chưa rõ chỉ được kiểm tra, không gửi lại. Pause/Resume/Retry/Reset giữ tiến độ đúng mục.
- Chặn mapping thiếu, trùng, legacy chưa xác minh, sai Mall, giá chưa duyệt và Goods có nhiều SKU chưa rõ nhóm màu. Giá đã đúng hoặc yêu cầu đã gửi đang xử lý không gửi lại.
- Giao diện phân biệt Đã gửi giá/Chờ Temu với giá đã xác minh. Reset giữ lịch sử; Backup JSON bao gồm trạng thái cập nhật giá. Danh mục/Tồn kho vẫn chỉ đọc.
- Giữ Initial Listing engine, công thức/cấu hình giá, Source Research và Chrome permissions; thêm jsdom 26.1.0 làm dependency kiểm thử DOM, không được bundle vào extension.

## [1.3.16] — 2026-12-04 — Hiển thị rõ promotion của shop mình

- Làm rõ nhãn promotion là mức shop mình dự định chạy; thêm bước giá sau promotion, chưa phí, giữa Base nhập Seller và giá khách thấy dự kiến.
- Thiết lập mặc định mới: promotion 15%, phí dự kiến $3, chênh lệch $0. Giữ nguyên cấu hình V2 hợp lệ đã lưu; không migration hoặc ghi đè thiết lập cũ.
- Tính giá theo công thức đã có `(giá đối thủ − phí − chênh lệch) / (1 − promotion)`; không thêm phép tăng/giảm cố định. Giá đối thủ $32.85 cho Base $35.12, sau giảm còn khoảng $29.85, sau phí là $32.85.
- Sửa trạng thái chưa lưu: chỉ thay các thiết lập tính giá mới làm biểu mẫu thành bản nháp; thay giá ví dụ không thay cấu hình áp dụng. Reset về phí $3/promotion 15% vẫn cần Lưu.
- Giữ giá nhập tay và dữ liệu đã quét; cập nhật mô tả công thức trong Thư viện. Lower Cost/ROAS, Source Research, Seller/Queue/Upload/Submit và quyền Chrome không thay đổi.

## [1.3.15] — 2026-12-04 — Dùng lại cấu hình Promotion, bỏ lớp tăng cố định

- Gỡ `COMPETITOR_BASE_UPLIFT_PERCENT` và phép nhân 1.15 khỏi hàm tính dùng chung; khôi phục hai công thức có sẵn: giá chưa promotion và giá tính ngược từ phần trăm promotion.
- Với cấu hình promotion 15%, phí $3, chênh lệch $0: giá đối thủ $32.85 cho Base **$35.12**; sau promotion còn khoảng $29.85, giá khách thấy ước tính sau phí là $32.85.
- Sửa mô tả, tooltip và preview để phản ánh đúng chế độ/phần trăm đã chọn. Không thêm điều khiển hoặc cơ chế tính giá thứ hai.
- Giữ cấu hình V2 đã lưu và Base nhập tay; người dùng chọn công thức khuyến mãi, nhập 15% rồi bấm Lưu để áp dụng. Không ghi đè lựa chọn cũ hoặc dữ liệu sản phẩm.
- Giữ nguyên Source Research v1.3.13, Queue/Upload/Submit, Cost/ROAS, Teebiz và quyền truy cập. Giữ TypeScript 6.0.3 cùng lockfile đã sửa ở v1.3.14.

## [1.3.14] — 2026-12-04 — Giá Base đề xuất tự tính tăng 15%

- Sửa tại hàm dùng chung `suggestedBaseFromCompetitor`: tính và làm tròn Base như phiên bản trước, sau đó nhân **1.15** và làm tròn lên cent. Mặc định tương ứng `(Giá đối thủ − $3) × 1.15`; không cộng dồn qua các lần render/refresh.
- Giữ nguyên Base nhập tay, cấu hình giá đối thủ đã lưu, giới hạn giá hợp lệ và cách xử lý giá thiếu. Không migration hoặc ghi đè dữ liệu sản phẩm.
- Đồng bộ công thức, mô tả và preview tại Thư viện sản phẩm và phần thiết lập giá theo đối thủ; không thay bảng Cost/ROAS hoặc tự điền giá vào Seller.
- Đồng bộ Source Research v1.3.13 từ bản extension đính kèm vào full source v1.3.12, giữ All keywords, dropdown tự tải, CSV theo từng keyword và bảo vệ lựa chọn khi tải bất đồng bộ.
- Giữ nguyên logic Seller/Queue/Upload/Submit, Temu Collector, Teebiz, quyền Chrome và các database/storage key hiện có.
- Sửa dependency build từ TypeScript 7.0.2 sang 6.0.3 để tương thích `transpileModule` của bundler hiện tại; kèm lockfile để có thể cài và build lại cùng phiên bản.

## [1.3.13] — Đồng bộ từ bản extension đính kèm

- Source Research thêm **Tất cả từ khóa**, tự tải khi đổi dropdown và ghi nhớ lựa chọn này; bỏ nút Fetch riêng.
- Thêm `keyword-view` để gộp kết quả hiển thị cùng keyword của từng dòng; CSV xuất đúng keyword và không khử trùng sản phẩm giữa các keyword khác nhau.
- Chặn kết quả tải cũ ghi đè lựa chọn keyword mới; xóa từng keyword rồi cập nhật các kết quả còn lại. Parser, IndexedDB và cơ chế Search không đổi.

## [1.3.12] — 2026-11-26 — Quản lý kết quả Amazon/Walmart theo từ khóa trong DB

- Bỏ ô **Trang tối đa** khỏi Source Research. Chỉ giữ **Trang bắt đầu, Số trang, Bước trang**; giới hạn số thứ tự trang 60 vẫn được xác thực nội bộ với thông báo rõ nếu kế hoạch vượt giới hạn, không âm thầm quét thiếu.
- Tạo **IndexedDB riêng `temu-source-keyword-research-v1`**, tách hoàn toàn khỏi `temu-top-sales-manager-v1` của Temu/Seller. Mỗi từ khóa (chuẩn hóa khoảng trắng, không phân biệt hoa-thường) có một record gồm 2 nguồn Amazon/Walmart và cấu hình trang; mỗi checkpoint trang được commit trong readwrite transaction.
- Thêm **Từ khóa trong DB / Fetch từ DB / Xóa từ khóa** ở khu kết quả. Fetch chỉ tải dữ liệu cục bộ, không điều hướng tab hoặc gọi Search. Xóa chỉ xóa một từ khóa và cần xác nhận.
- Khi quét từ khóa mới, kết quả từ khóa cũ vẫn giữ trong DB; quét lại từ khóa chỉ cập nhật kết quả nguồn đã quét thành công. Hỗ trợ hai marketplace cập nhật song song không lost-update.
- Tự di chuyển các snapshot v1.3.11 trong `chrome.storage.local` (`temuSourceSearchSnapshotsV1`) vào DB mới, kể cả khi hai nguồn thuộc hai từ khóa khác nhau. Chỉ xóa key cũ sau khi ghi thành công, không ghi đè kết quả DB mới.
- Không chỉnh Seller Queue, Temu Collector, Product Library, Pricing, Teebiz hoặc cơ chế Search same-origin; không đổi Chrome permissions.
- Kiểm thử Keyword DB transaction, import legacy, nhiều từ khóa, Fetch không request, xóa riêng, reload trang, stop/checkpoint và hồi quy; chi tiết `docs/SOURCE_KEYWORD_LIBRARY_V1312.md`.

## [1.3.11] — 2026-11-26 — Quét nhiều trang Amazon/Walmart theo kế hoạch

- Bổ sung 4 ô vào Source Research: **Trang bắt đầu** (1), **Số trang** (3), **Bước trang** (1), **Trang tối đa** (60). Lập danh sách trang chính xác theo thứ tự, ví dụ 5/3/2/10 → 5, 7, 9.
- Quét từng trang tuần tự trong mỗi nguồn bằng same-origin Search fetch của v1.3.10; Amazon/Walmart vẫn độc lập, không tạo/điều hướng/Reload tab đã mở.
- Kiểm tra URL phản hồi đúng `page=N`, endpoint và keyword; chặn kết quả trả lại trang cũ, khử trùng Product ID qua nhiều trang, giữ thứ tự và Page Rank.
- Checkpoint kết quả **sau mỗi trang**; Stop, HTTP 503 hay lỗi trang sau sẽ không xóa dữ liệu các trang đã quét. Trạng thái hiển thị tiến độ `x/y trang` trong box từng sàn; CSV thêm `Search Page`, `Page Rank`.
- Giữ key Chrome Storage `temuSourceSearchSnapshotsV1` / `schema:1`, đọc snapshot đời cũ; giới hạn an toàn 5000 sản phẩm/nguồn. Giữ Main Price, Amazon Fresh/Unavailable, ratings/bought, Sort, Seller Queue, Temu Collector, Product Library, Pricing và IndexedDB không thay đổi.
- Test mới cho dãy trang, xác minh phản hồi, khử trùng, Stop checkpoint, lỗi độc lập mỗi nguồn và migration; xem `docs/PAGINATED_SOURCE_RESEARCH_V1311.md`.

## [1.3.10] — 2026-11-26 — Không còn CSP inline-handler errors khi phân tích HTML tìm kiếm

- Nguyên nhân: Amazon/Walmart trả HTML có `<script>`, inline event handler (`onload`, `onerror`, `onclick`, v.v.) và thẻ tải tài nguyên. Khi `DOMParser.parseFromString()` đọc nguyên HTML trong trang Extension MV3, Chrome có thể báo lỗi CSP `Executing inline event handler violates ...` ở `source-research.js`.
- Thêm `src/source-research/html-safety.ts`: loại script/style/iframe/nhúng/stylesheet, các thuộc tính `on*`, `srcdoc`, CSS inline và form input **trước khi** truyền HTML vào DOMParser. Không dùng `unsafe-inline`, không thay đổi CSP của extension.
- Chuyển `img.src`/`img.srcset` trong tài liệu phân tích sang thuộc tính dữ liệu inert và cho Amazon/Walmart adapters đọc URL ảnh từ thuộc tính đó; ngăn DOMParser tự tải ảnh ngoài ý muốn mà vẫn giữ URL ảnh trong kết quả.
- Giữ logic quét same-origin qua tab đã đồng bộ, không tạo/điều hướng/Reload tab; các điều kiện từ chối HTTP 503/CAPTCHA/HTML lỗi, Main Price/Fresh/unavailable, Metrics, sort, CSV và Chrome Storage không đổi.
- Test mới xác nhận đã loại inline handlers trước DOMParser, không còn thẻ script/iframe/resources, giữ đúng Title/Price/ASIN/Walmart ID/ảnh và không hạ CSP. Kiểm tra thêm bằng HTML mẫu Amazon/Walmart đã cung cấp, chưa xác minh trên phiên Chrome người dùng.

## [1.3.9] — 2026-11-26 — Một box duy nhất cho từng marketplace

- Gộp hai hàng **lựa chọn nguồn** và **trạng thái nguồn** ở Multi-Source Search thành đúng ba box: Amazon, Walmart, Instacart (Coming Soon).
- Trong mỗi box Amazon/Walmart, checkbox, mô tả, tình trạng tab được đồng bộ và tiến độ/kết quả/lỗi quét đều hiển thị cùng nhau; lỗi có màu riêng để dễ nhận diện.
- Xóa hàng status lặp và CSS tương ứng; hiển thị ba box trên một hàng ở màn hình rộng, tự xuống một cột ở màn hình nhỏ.
- Chỉ chỉnh `source-research.html`, `source-research.css` và hàm cập nhật trạng thái UI trong `src/source-research/page.ts`; **không đổi** cơ chế quét trong tab, Amazon/Walmart adapters, dữ liệu Storage, CSV, Seller Queue hoặc Temu Collector.
- Bổ sung regression test kiểm tra cấu trúc một-box-mỗi-nguồn, các ID trình bày trạng thái vẫn chính xác và không còn panel trùng.

## [1.3.8] — 2026-11-26 — Search cùng nguồn từ tab đã đồng bộ (Amazon HTTP 503)

- Khắc phục hạn chế kỹ thuật của cơ chế yêu cầu `chrome-extension://` v1.3.7 bằng **same-origin Search fetch** trong tab Amazon/Walmart đã đồng bộ, dùng `chrome.scripting.executeScript` (`ISOLATED` world). Không gọi `tabs.create`, `tabs.update`, `tabs.reload` hoặc thay đổi DOM/tab đang xem.
- Chỉ truy cập đúng origin của tab; giữ session theo quy tắc của website mà không thu thập cookie hoặc token. Có thể hữu ích với HTTP 503 của yêu cầu nền nhưng **không bảo đảm** website sẽ cấp quyền Search.
- Tách bộ đọc/kiểm tra HTML thành `search-html.ts` và kênh truyền `tab-search.ts`; **loại bỏ** module `background-fetch.ts` cũ, không duy trì hai luồng quét chồng chéo.
- Khi Stop, yêu cầu in-tab được abort thật sự; giới hạn thời gian và tối đa 16 MB HTML; từ chối kết quả sai URL/từ khóa, HTTP 401/403/429/503, captcha, trang JS shell, dữ liệu không có Main Price. Không ghi đè kết quả tốt đã lưu khi lỗi.
- Giữ các Amazon/Walmart Adapter, bộ lọc, CSV và key Storage; không chỉnh Seller/Queue/Submit, Teebiz, Temu Collector, Pricing, Product Library hay IndexedDB. Không đổi quyền Chrome.
- Bổ sung kiểm thử same-origin fetch, tab bị đổi site, HTTPS 503, redirect, Stop, và chính sách không tạo/chuyển tab. Xem `docs/SYNCED_TAB_SEARCH_V138.md`.

## [1.3.7] — 2026-11-26 — Search nền bằng HTTPS, không động vào tab Amazon/Walmart

- Thay luồng `tabs.create` / `tabs.update` / `scripting.executeScript` / `tabs.sendMessage` của Source Research bằng module độc lập `src/source-research/background-fetch.ts`: yêu cầu HTTPS từ trang extension rồi đọc HTML bằng DOMParser (không chạy mã trang).
- `Đồng bộ tab` chỉ đọc các tab amazon.com và walmart.com đang mở (không đổi URL, Reload hay mở tab mới). Chỉ quét các nguồn đã đồng bộ và được người dùng cấp host permission.
- Quét Amazon/Walmart chạy song song, báo trạng thái riêng theo nguồn; nút **Dừng** thật sự hủy các yêu cầu qua AbortController. Kiểm tra HTTP status, redirect, keyword, MIME, kích thước HTML, trường hợp không có Product Card/giá hoặc website yêu cầu xác minh; lỗi không ghi đè snapshot nguồn đã lưu.
- Không tự mở tab fallback khi bị chặn hoặc HTML chỉ có shell JavaScript. Chế độ này chỉ đọc sản phẩm có trong HTML của yêu cầu nền, vì vậy không bảo đảm sẽ hoạt động trên các website cần JS/render/session. Trang Source Research cần được giữ mở đến khi quét hoàn tất.
- Bỏ Content Script Source Research đã không còn dùng; không thêm quyền Chrome, không đụng tới Seller/Queue/Submit, Temu Collector, Pricing, Teebiz, Product Library hay IndexedDB. Storage key dữ liệu nguồn giữ nguyên `temuSourceSearchSnapshotsV1`.
- Khi phân tích HTML trên trang extension, ảnh tương đối/protocol-relative được giải theo đúng origin Amazon/Walmart thay vì `chrome-extension://`; không lấy URL script/HTTP.
- Bổ sung test cho fetch nền Amazon $1.98 và Walmart $2.08, URL redirects, HTTP deny, HTML shell, mất giá và Stop abort; kiểm tra không có API tạo/chuyển tab trong đường quét.

## [1.3.6] — 2026-11-26 — Đưa menu sắp xếp sang bên phải, bỏ khung lớn

- Gộp ô Select `source-sort` vào hàng tiêu đề kết quả bên phải, cạnh bộ chọn nguồn và nút CSV/Xóa kết quả. Xóa khuôn khổ, tiêu đề và phần mô tả sắp xếp chiếm chiều cao.
- Bỏ nút Đặt lại riêng: chọn `Sắp xếp: Thứ tự tìm kiếm` trong Select để khôi phục thứ tự gốc.
- Giữ nguyên 7 chế độ sort (Giá, Ratings, Bought/tháng), nhóm Amazon/Walmart, CSV theo thứ tự đang hiển thị và tất cả snapshot cũ.
- Chỉ chỉnh giao diện Source Research, bỏ event handler dư thừa của Reset và cập nhật test/version. Không đổi Amazon/Walmart scanner, Temu Collector, Seller Queue, Pricing, Teebiz, IndexedDB hay Chrome permissions.

## [1.3.5] — 2026-11-26 — Đưa Product URL vào Title, rút bảng còn 6 cột

- Trong bảng kết quả Multi-Source Search, bỏ hai cột `Nguồn` và `Link`; còn 6 cột: STT, Sản phẩm, Giá chính (USD), Bought/tháng, Ratings, Product ID.
- Chuyển Product Title thành liên kết mở đúng trang Amazon/Walmart trong tab mới (`noopener noreferrer`); chỉ tạo liên kết cho URL HTTPS thuộc đúng domain nguồn, kể cả kết quả đã lưu trước đó.
- Vẫn hiển thị tên sàn và vị trí Search dưới Title để phân biệt nguồn khi chọn `Tất cả nguồn`. Tận dụng chiều ngang bảng để Title xuống dòng tự nhiên.
- Giữ nguyên các trường Source/Product URL trong CSV và snapshot Chrome Storage; không quét lại, không chỉnh scraper/adapter, sort, Seller Queue, Temu Collector, Pricing hay IndexedDB.
- Bổ sung kiểm thử hồi quy cấu trúc bảng, link Title, loại bỏ Link cell và không mất các trường CSV.

## [1.3.4] — 2026-11-26 — Một menu sắp xếp chung Amazon & Walmart

- Gộp hai Select Amazon/Walmart thành một Select `source-sort` trong Multi-Source Research.
- Sắp xếp giá/ratings cho cả hai nguồn theo một lựa chọn; dữ liệu vẫn nhóm theo nguồn và không thay đổi thứ tự Search trong trường hợp bằng nhau.
- Với chế độ Bought/tháng, chỉ sắp xếp Amazon; Walmart không có trường này nên giữ thứ tự Search gốc.
- Giữ Reset, Source filter và CSV nhất quán cùng danh sách hiển thị; không sửa dữ liệu/snapshot đã lưu.
- Chỉ cập nhật module Source Research, test giao diện/sorter và metadata phiên bản; không thay đổi Seller, Queue, Temu Collector, Pricing, Teebiz hay IndexedDB.

## [1.3.3] — 2026-11-26 — Select sắp xếp sản phẩm Amazon/Walmart

- Thay toàn bộ ô số Price Min/Max, Ratings ≥, Bought/tháng ≥ trong **Multi-Source Research** bằng hai dropdown **Sắp xếp Amazon / Sắp xếp Walmart**. Không còn lọc loại sản phẩm theo ngưỡng.
- Mỗi sàn có lựa chọn **Thứ tự Search**, **Giá thấp → cao / cao → thấp**, **số lượt Ratings ít → nhiều / nhiều → ít**. Riêng Amazon thêm **Bought/tháng ít → nhiều / nhiều → ít**; Walmart không có dữ liệu Bought/tháng nên không có tùy chọn này.
- Giữ đúng thứ tự gốc khi số liệu bằng nhau, xếp sản phẩm thiếu dữ liệu ở cuối cho cả hai chiều, và sắp xếp hai sàn **độc lập** khi xem Tất cả nguồn.
- Bảng hiển thị STT theo thứ tự mới; vị trí Search gốc vẫn được lưu và hiển thị dưới Title, đồng thời giữ nguyên cột Rank trong CSV. CSV xuất theo thứ tự đang chọn.
- Không xóa hay viết lại snapshot sản phẩm; không thay đổi Amazon/Walmart adapters, Main Price, ratings, bought, Amazon Fresh, Currently unavailable, Temu Collector, Seller, Queue, Pricing, IndexedDB hay quyền Chrome. Giữ nguyên `temuSourceSearchSnapshotsV1` để đọc dữ liệu cũ.

## [1.3.2] — 2026-11-26 — Bỏ qua Amazon Currently unavailable

- Amazon Search Adapter loại bỏ Product Card có `aria-label="Currently unavailable."` hoặc caption `Currently unavailable.` ngay khi đọc DOM; kiểm tra trong phạm vi card, không loại nhầm sản phẩm vì title có cùng cụm từ.
- Duy trì bộ lọc Amazon Fresh, Main Price, ratings/bought, trùng ASIN và các bộ lọc đã có. Nếu card hết hàng xuất hiện trước card còn hàng cùng ASIN, vẫn giữ card hợp lệ.
- Thống kê riêng số card `Currently unavailable` đã bỏ qua trong trạng thái quét và tổng quan Source Research; **không** ghi các card này vào snapshot mới hoặc CSV.
- Trường đếm `skippedUnavailable` là tùy chọn, đọc được snapshot v1.3.1 không cần migration. **Phải quét lại từ khóa Amazon** để loại các kết quả cũ đã lưu.
- Chỉ thay đổi `src/source-research/*`, tests, tài liệu và version. Không sửa Amazon/Walmart ngoài bộ lọc Amazon, Seller/Queue/Submit, Temu Collector, Product Library, Pricing, Teebiz, IndexedDB hay Chrome permissions.

## [1.3.1] — 2026-11-26 — Search metrics và bộ lọc riêng Amazon/Walmart

- Amazon Search: đọc **số lượt ratings** từ `aria-label` chính xác (ví dụ `8,786 ratings`), **điểm sao** và **bought in past month** (ví dụ `10K+`). Giữ nguyên Main Price, lọc Amazon Fresh và de-dup ASIN.
- Walmart Search: đọc **số lượt ratings** từ `data-testid="product-reviews"` / `data-value`, đọc điểm sao nếu có. Giữ nguyên `Now`/Main Price; không suy đoán bought/month từ shipping hoặc pickup.
- Trang Multi-Source Research: bổ sung cột **Bought/tháng** và **Ratings**; Amazon có bộ lọc **giá min/max, bought/tháng tối thiểu, ratings tối thiểu**; Walmart có **giá min/max, ratings tối thiểu**. Bộ lọc của hai sàn độc lập, tác động tới danh sách và CSV, có nút xóa bộ lọc.
- `10K+ bought` được hiểu là **ít nhất 10.000**; không phải doanh số xác thực hoặc giá Cost. Không có dữ liệu thì hiển thị `—`, không đặt 0. Số rating chỉ hiển thị gần đúng khi không có giá trị chính xác và được đánh dấu `≈`.
- Mở rộng record trong Chrome Storage phiên bản cũ bằng các trường **không bắt buộc**, tránh migration và không mất dữ liệu đã lưu. Kết quả v1.3.0 cần quét lại để có metrics.
- Thay đổi giới hạn trong `src/source-research/*`, `public/source-research.html`, tests/documentation/version. **Không sửa** Seller, Queue, Temu Collector, Product Library, Pricing, Teebiz, IndexedDB hoặc quyền Chrome.

## [1.3.0] — 2026-11-26 — Multi-Source Search Research (Amazon + Walmart)

- Thêm workspace **Source Research** độc lập (`source-research.html`, `source-research.js`, CSS và `source-research-content.js`), mở từ một nút mới trong `01 / NGHIÊN CỨU`. Bộ quét Temu cũ và UI Seller không bị thay thế.
- Nhập từ khóa một lần để tạo hai URL Search chính thức: `amazon.com/s?k=...` và `walmart.com/search?q=...`. Tự phát hiện tab đang mở; ưu tiên tab Search trùng từ khóa hoặc tab nghiên cứu đã tạo, nếu cần sẽ mở tab **không active** để không phá tab mua hàng. Không quét trang thứ hai, không mở detail page.
- Mỗi sàn có bộ đọc DOM độc lập: `src/source-research/amazon.ts` và `walmart.ts`. Amazon dùng `data-asin`, Title/Image và **Main Price** `data-csa-c-price-to-pay`, bỏ card chứa logo `img[alt="Amazon Fresh"]`. Walmart dùng Item ID, Title/Image và price a11y **Price Now**; không lấy giá Was/Unit Price/Coupon.
- Khử ID trùng trong cùng sàn, trả về rank và link canonical. Nếu không xác minh được main price sẽ để trống, không đoán. Instacart hiển thị **Coming Soon** và không chạy.
- Dữ liệu nghiên cứu lưu dưới `temuSourceSearchSnapshotsV1` riêng trong `chrome.storage.local` (tối đa 120 sản phẩm mỗi sàn), không ghi Temu IndexedDB, Queue checkpoints hoặc Product Library. Có tìm kiếm, đồng bộ tab, dừng nhận kết quả và xuất CSV.
- Giữ nguyên Chrome Manifest MV3 hiện có và quyền tùy chọn `https://*/*`; chỉ xin quyền Amazon/Walmart khi người dùng thực sự bấm **Quét sản phẩm**. Không bypass CAPTCHA, đăng nhập hay hạn chế website.
- Kiểm thử fixture Amazon `$1.98`, Walmart `Now $2.08`, Amazon Fresh, coupon, giá gạch ngang, trùng ID, URL khác keyword và ranh giới module. **Chưa kiểm thử trên session Amazon/Walmart thực tế của người dùng.**

## [1.2.13] — 2026-11-23 — Khôi phục Title, SKU ID và Category ở Incomplete/Inactive

- Sửa `src/seller/operations-reader.ts` để xác định ô sản phẩm theo **Goods ID thực trong từng cell** thay vì dựa vào `td` thứ hai hay dấu cách giữa các nhãn. Temu có thể ghép HTML textContent như `Office DesksGoods ID: ...SKU ID: ...` khiến regex cũ bỏ sót.
- Thống nhất bộ đọc Product Title, SKU ID, Category cho cả hai tab Seller: **Incomplete** (Chỉnh sửa sản phẩm/Danh mục) và **Inactive** (Giá/Tồn kho).
- Ưu tiên title đầy đủ từ thuộc tính trên phần tử sản phẩm; hỗ trợ nội dung text ghép liền; không lấy nhầm Goods ID/SKU ID/Contribution SKU ID hay metadata của một Goods ID khác.
- Bảo toàn điều kiện đủ tiêu chí Initial Listing, hàng đợi/Submit, nhận diện Mall ID, IndexedDB và toàn bộ hành vi các nút chức năng. Không tự thay đổi thông tin Seller.
- Bổ sung test regression cho bố cục Incomplete, Inactive/Multi-SKU, nhãn HTML dính liền, nhầm ID và metadata trống.


## [1.2.12] — 2026-11-23 — Đồng bộ mặc định độ trễ 3s / 5s cho dữ liệu cũ

- Phân biệt mặc định **3 giây / 5 giây** của Temu Listing Manager với cấu hình **5 giây / 10 giây** còn lưu trong `chrome.storage.local` từ phiên bản trước.
- Tự nâng cấp đúng cặp giá trị mặc định cũ `5s / 10s` sang `3s / 5s` khi Queue **Idle, không có batch và không có nguồn chờ**. Ghi lại lựa chọn đã nâng cấp để không lặp lại mỗi lần Reload.
- Giữ nguyên độ trễ của batch đang `Running`/`Paused`/`Ready`, không thay checkpoint hoặc tiến trình Submit. Nếu người dùng xóa Queue cũ an toàn, mới áp dụng mặc định mới.
- Các giá trị tùy chỉnh đã đánh dấu từ phiên bản này trở đi luôn được giữ. Với dữ liệu rất cũ chưa có dấu ghi nhận cấu hình riêng, không thể phân biệt một lựa chọn thủ công `5s / 10s` với mặc định cũ; bản nâng cấp chỉ xử lý đúng cặp đó trong Queue trống.
- Kiểm tra phiên bản và tên extension: `Temu Listing Manager v1.2.12` khác với extension `Temu Sync Data v1.8.9` đang xuất hiện trong ảnh Chrome của người dùng. Không thay đổi extension khác.
- Không thay đổi luồng nghiên cứu, quét Seller, Queue/Submit, Mall Sync, Pricing, Teebiz hoặc IndexedDB; schema Queue giữ nguyên phiên bản 2, chỉ bổ sung metadata tùy chọn cho timing.

## [1.2.11] — 2026-11-23 — Tối giản thêm Shop hiện tại và Hàng đợi chỉnh sửa

- Thu gọn riêng khu **Shop hiện tại**: rút ngắn label, rút gọn dòng trạng thái tab Seller, giảm khoảng cách hiển thị.
- Thu gọn riêng khu **Hàng đợi chỉnh sửa**: bỏ mô tả dài, rút gọn trạng thái queue, tiến độ và dòng tóm tắt mục đủ điều kiện.
- Ẩn dòng `Mall queue` khi chưa có batch đang lưu để khu vực queue gọn hơn.
- Không thay đổi logic Queue Engine, Seller scan, Submit, Mall Sync, Teebiz, Pricing hay IndexedDB.

## [1.2.10] — 2026-11-23 — Rút gọn khu Seller Workspace và đổi mặc định độ trễ

- Rút gọn phần mô tả tại `03 / ĐĂNG BÁN` và Seller Workspace: chỉ giữ thông tin ngắn gọn cần thiết cho shop hiện tại, trạng thái quét và hàng đợi.
- Thu gọn thông báo của `Chỉnh sửa sản phẩm`, `Danh mục`, `Giá`, `Tồn kho` và phần Hàng đợi để tránh các khối chữ dài trong giao diện.
- Đổi mặc định `Thiết lập độ trễ & chẩn đoán` thành **3 giây giữa các bước** và **5 giây giữa các sản phẩm**.
- Không thay đổi Queue Engine, Seller scan, Submit, Mall Sync, Teebiz, Pricing hay IndexedDB.

## [1.2.9] — 2026-11-23 — Khôi phục giá đối thủ trong bộ quét shop

- Sửa cách lấy card shop: mở rộng từ tooltip `goodContainer-{goodsId}` sang **card sản phẩm đầy đủ** nếu giá nằm trong phần tử anh em; từ chối ancestor chứa Goods ID khác để không lấy nhầm giá từ ô hàng xóm/Top picks.
- Giữ selector hiển thị `data-type="price" > span`, hỗ trợ markup trang trí `aria-hidden` khi cần; fallback chỉ chấp nhận giá USD đơn nhất và nhìn thấy, không dùng giá gạch ngang/giá ẩn/giá savings.
- Giữ giá đã xác minh trong **cùng lần quét** dù DOM rerender thiếu giá; đọc lại một số lần cuối để đợi giá lazy-load trước khi lưu IndexedDB.
- Báo chính xác `N/M sản phẩm có giá` sau mỗi phiên quét. Nếu thiếu giá, hiển thị cảnh báo và đếm số lượng có giá ở Thư viện; không báo sai giá Base đề xuất.
- Bổ sung unit tests DOM giả lập cho tooltip/price sibling, tách item, giá trang trí, fallback và cập nhật giá. Bảo toàn Seller Queue, Editor/Submit, Mall Sync, Teebiz, pricing công thức và IndexedDB, không đổi quyền Chrome.
- **Giới hạn:** đã kiểm thử bằng DOM fixture; chưa xác nhận trực tiếp HTML Shop Temu đang chạy. Nếu giá vẫn thiếu, cần DOM của một card thực tế để cập nhật chính xác selector, không suy đoán.


## [1.2.8] — 2026-11-23 — Khôi phục IndexedDB sau Delete Database

- Bổ sung tự làm mới kết nối IndexedDB cũ đã bị đóng, kể cả khi trình duyệt không phát sự kiện `versionchange`; mở lại trước khi tạo transaction nếu `InvalidStateError`/`NotFoundError` và thử lại duy nhất một lần.
- Khi DB bị xóa hoàn toàn, `onupgradeneeded` tái tạo `products`, `scanSessions`, `batches`, `listingHistory` theo schema hiện hành, **không** tự gọi `deleteDatabase`, không thay DB version và không xóa dữ liệu còn lại.
- Thêm ánh xạ lỗi IndexedDB cụ thể và hiển thị mã lỗi/chi tiết trong Dashboard và thông báo bộ quét, kể cả nếu cập nhật Scan Status bị lỗi thứ cấp. Không còn dùng `UNKNOWN` để che lỗi gốc.
- Không replay giao dịch đã bắt đầu hoặc có kết quả commit không rõ ràng; quét lại thủ công nếu lỗi giữa transaction.
- Đồng bộ lại receipt cache theo lần thay kết nối IndexedDB để phát hiện các receipts trong checkpoint nhưng đã mất khỏi DB, giúp ghi lại các xác nhận còn dữ liệu nguồn ở Chrome Storage. Không khôi phục được những bản ghi đã bị xóa hoàn toàn.
- Unit test giả lập xóa database trong lúc background còn kết nối, có/không có versionchange, Database blocked, lỗi giao dịch và bảo toàn nguồn/các metadata đã lưu.
- Giữ nguyên Seller Editor, Queue Engine, Submit, Mall Sync, Library logic, Pricing, Teebiz, dữ liệu IndexedDB phiên bản 2 và quyền Chrome. **Không thể khôi phục các bản ghi đã bị người dùng xóa khỏi IndexedDB** nếu không có bản sao lưu bên ngoài.


## [1.2.7] — 2026-11-21 — Queue trước bảng, trạng thái hiển thị trên từng Seller Goods ID

- Đưa **các nút điều khiển Queue, tiến độ, độ trễ và chẩn đoán** lên trên bộ lọc/thống kê và bảng sản phẩm tại **03 / Chỉnh sửa sản phẩm**.
- Xóa hoàn toàn bảng Queue phụ (`#queue-rows`, `.queue-table`) phía cuối. Dùng **một bảng Seller duy nhất** `#seller-ops-rows` cho quét Incomplete và trạng thái xử lý theo từng Goods ID.
- Bổ sung module `src/dashboard/initial-queue-overlay.ts` dạng **read-only**: ghép QueueItem và target theo **Goods ID Seller đã phân công**, hiển thị nguồn đã gán, bước đang chạy, Success/Error, mã lỗi, mục bị bỏ qua và receipt xác nhận còn lưu sau Reset; nếu dữ liệu không nhất quán thì đánh dấu xung đột. Không ghép theo STT hay Source Goods ID.
- `renderQueue` cập nhật trạng thái Queue và chỉ vẽ lại các dòng Seller khi **revision/checkpoint** thay đổi. Không làm mất trang/bộ lọc đang xem khi chạy nhiều sản phẩm.
- Khi mở lại checkpoint Running/Paused/Ready không còn snapshot quét Seller, dùng target từ `AppState.targets` đã lưu để xem trạng thái; hiển thị cảnh báo rõ nguồn dữ liệu từ checkpoint, **không tuyên bố một lần scan mới hoàn tất**.
- Giữ nguyên Queue Engine, Submit, Seller Editor/Upload, Mall Sync, Category/Price/Stock, Pricing và IndexedDB; không thay đổi Chrome permissions hay định dạng lưu trữ. Các thao tác viết vẫn đòi xác nhận Đăng lên shop.
- Bổ sung regression tests: mapping chính xác Goods ID, nguồn chưa phân công, sai Mall, bỏ qua, trùng mapping, receipt cũ, thứ tự DOM và cơ chế cập nhật theo revision.


## [1.2.6] — 2026-11-21 — Tích hợp toàn bộ Queue vào nút Chỉnh sửa sản phẩm

- Đưa Hàng đợi Seller Incomplete với Start/Pause/Resume/Retry/Check result/Reset, tiến độ và chẩn đoán **vào bên trong Seller Workspace** dưới bốn nút.
- Xóa panel Đăng bán ban đầu tách rời, bảng target trùng và nút Quét Seller Incomplete dư thừa. Dùng một lệnh `SCAN_SELLER`, một `TargetSnapshot`, một Queue Engine và một nút xác nhận Start.
- Nhấn Chỉnh sửa sản phẩm khi **Idle/Completed** sẽ quét đủ điều kiện; khi **Running/Pausing/Ready/Paused** chỉ hiển thị checkpoint đã lưu, không tự quét đè hoặc Submit.
- Giữ Queue hiện ra khi refresh trong lúc batch chạy/tạm dừng hoặc khi tab Seller đóng và được thay bằng tab dự phòng cùng Mall. Vẫn có nút Tạm dừng để xử lý khi người dùng lỡ Switch stores giữa lúc chạy.
- Bảo toàn cơ chế Mall ID lock, lựa chọn từ Product Library, Submit confirmation và lịch sử. Category/Price/Stock vẫn chỉ đọc; không thay engine, database, schema, quyền Chrome hoặc API Seller.
- Regression tests xác nhận chỉ một Queue, không có panel cũ và không thêm lệnh `CREATE_AND_START` hay `SCAN_SELLER` trùng.


## [1.2.5] — 2026-11-21 — Quét mục đủ điều kiện ngay trong Seller Workspace

- Đổi nút **Chỉnh sửa sản phẩm** từ điều hướng/cuộn xuống panel Queue thành **quét trực tiếp Seller Incomplete** bằng lệnh `SCAN_SELLER` hiện có; không tạo thêm scanner, không nhân bản Queue và không gọi Submit.
- Hiển thị ngay bảng bên dưới bốn nút: danh sách Goods ID **đủ điều kiện** theo thứ tự trang/dòng và phân trang 25 mục, kèm tìm kiếm, thông tin Seller và các ô tổng số đã quét / đủ / bỏ qua.
- Thêm bộ chuyển đổi read-only từ `SellerTarget` sang dữ liệu bảng và các trường metadata tự chọn (Title, SKU, Category, Base Price, Quantity) đọc từ cùng DOM; các metadata bổ sung **không** chi phối `eligible`, thứ tự hoặc việc lưu target checkpoint. Snapshot cũ vẫn tương thích.
- Giữ nút **Quét lại Seller Incomplete** ở panel cũ nhưng cùng gọi một helper với nút trên. Chỉ nút **Đăng lên shop của tôi** bên dưới mới kích hoạt batch sau khi được người dùng xác nhận.
- Reset kết quả xem trước khi chuyển Mall, từ chối quét chưa đầy đủ hoặc sai Mall; bảo vệ các tab Seller, lịch sử theo Mall, Queue, Pricing và IndexedDB như v1.2.4.
- Bổ sung tests quét/hiển thị đủ điều kiện, tìm kiếm, phân trang, metadata và đảm bảo không tự Submit.


## [1.2.4] — 2026-11-21 — Nút Chỉnh sửa sản phẩm trong Seller Operations

- Thêm nút **Chỉnh sửa sản phẩm / Đăng bán ban đầu · Incomplete** ở bên trái **Chỉnh sửa danh mục** trong khu vực 03. Không nhân bản Queue; chỉ mở, cuộn đến và chọn giao diện **Đăng bán ban đầu · Hàng đợi Seller Incomplete** hiện có.
- Nhấn nút mới **không** kích hoạt Quét Seller, Start, Upload hay Submit. Người dùng tiếp tục dùng các thao tác Queue cũ với xác nhận và chốt Mall ID. Có thể mở panel để xem Queue kể cả khi chưa kết nối Seller; các nút chỉnh sửa thực tế vẫn kiểm soát Mall ID như v1.2.3.
- Điều chỉnh mô tả UI để phân biệt Initial Listing có chức năng sửa sản phẩm với ba nút Danh mục/Giá/Tồn kho **chỉ đọc**.
- Bốn nút chung trạng thái giao diện, cập nhật thuộc tính aria, responsive 4/2/1 cột, giữ nguyên Product Library/Teebiz/Pricing, Editor/Queue Engine/Submit và IndexedDB.
- Bổ sung regression tests kiểm tra vị trí nút, chỉ mở Queue đã có và không tự kích hoạt Submit.


## [1.2.3] — 2026-11-21 — Nhiều Seller tab + giao diện tiếng Việt

- Cho phép nhiều Chrome tab Seller Products, tự giữ tab đang sử dụng; khi tab đó đóng, chọn tab khác đang mở và xác minh Mall ID trực tiếp từ Temu.
- Quét Seller Operations và danh sách Initial Listing sẽ chạy lại từ trang đầu trên tab dự phòng có cùng Mall ID, không ghép kết quả thiếu. Queue cũ có thể dùng tab xác minh dự phòng cùng cửa sổ và cùng Mall khi tab gốc bị đóng, không đổi Mall hoặc gửi lại Submit.
- Việt hóa toàn bộ màn hình Dashboard, Pricing, bộ quét và các trạng thái/thông báo thường gặp bằng module ngôn ngữ chung. Giữ nguyên mã kỹ thuật, selectors và storage keys để bảo toàn tính tương thích.
- Giữ nguyên module Editor, Upload, Submit, Product Library, Teebiz, Pricing Engine và IndexedDB. Không thêm quyền Chrome.
- Bổ sung regression tests cho nhiều tab, dự phòng đúng Mall và sai Mall.


## [1.2.2] — 2026-11-21 — Simplified single-tab Seller Workspace

- Remove the unnecessary **Seller Shop Tab dropdown** from 03 / LISTING. One compact **Current Seller · Auto Sync** header now displays live shop Name/Mall ID and offers **Sync current shop**.
- Auto-select the **only** open `seller.temu.com/products.html` tab. If no tab or more than one exists, show an explicit disconnected/ambiguous state and block Seller actions instead of guessing.
- Continue automatic Mall sync every ~4 seconds while idle; shop switching in the same Chrome tab still clears only transient state and loads the new Mall's Submitted history.
- Keep Category Correction / Price Update / Stock Update, existing Initial Listing Queue safeguards, Teebiz, Pricing, Product Library and storage schemas unchanged.
- Add regression tests for zero/one/multiple Seller tabs and the removal of the selector. No added permissions or Seller write automation.


## [1.2.0] — 2026-11-20 — Shop-scoped Seller Operations workspace

- Remove the independent Seller Mall ID textbox from 03 / LISTING; use the selected **Seller Shop Tab** as the normal shop selection control.
- Add explicit per-tab Seller Mall link + optional shop label, session-only tab binding and persistent profile suggestions. Since Temu page identity is not independently verified, a tab must be confirmed once; never silently infer Mall from a product Title, Goods ID or previously used shop.
- Enforce linked Seller Mall at the background for Category / Price / Stock read-only scans and the original Initial Listing target scan / CREATE_AND_START. Reject mismatched Mall or changed tab/window; respect active batch shop locks. Changing shops clears Seller Operations snapshot and research selection.
- Replace the category-ready-only default with **all-stage dashboard**, status counters, stage filters and search. Count Category by Goods ID and Price/Stock by SKU. Distinguish confirmed Category Ready, In process, untracked/possible bait and Needs verification without claiming an unknown item is definitely unedited.
- Keep SKU-aware pagination and two-line Seller titles; improve Product cell selection for Incomplete/Inactive layouts, preserving unknown fields when not safely extractable.
- Keep Editor, Upload, Submit, pricing and IndexedDB schema untouched. The three Operations buttons remain read-only; no category/price/stock write automation added.
- Add multi-shop binding/isolation and stage-classification regression tests. Optional Chromium UI checks may skip; signed-in Seller QA remains required.


## [1.1.3] — 2026-11-20 — Category readiness gate + two-line Seller titles

- Clamp long Seller Operations titles to **two lines with ellipsis**, preserving the full title on hover.
- Prevent bait/pre-edit rows from being classified as ready for Category Correction merely because they show **Incomplete / Product to be completed** and green Base Price.
- Correlate the Seller **Target Goods ID** with a per-Mall **confirmed Initial Listing receipt**; reject missing, legacy/unverified, wrong-Mall or conflicting receipts. A Source Goods ID is never mistaken for a Target Goods ID.
- When a confirmed Seller row is `In process`, mark it **Waiting for Temu**. After it returns to `Product to be completed`, require an approved/green Base Price and a normalized, full **Seller title match** before marking **Category Ready**. Other items are **Needs verification** or **Not Initial Listed**.
- Persist the original **submitted Title** in newly confirmed Queue completion records and per-Mall history, without changing IndexedDB/Queue schema versions. For older confirmed receipts, fall back conservatively to the Product Library title if available; never qualify an item with no trustworthy title.
- **Category Correction** defaults to **Show Category Ready only**. Uncheck to inspect all read-only Incomplete rows with status badges, hover reasons and counts; retain separate Price/Stock Inactive scans.
- Support multi-SKU Goods IDs with goods-level readiness (all SKU rows must agree). No automatic Category, Price, Stock or Submit action was added. Seller Mall ID still needs operator verification.
- Regression tests cover bait vs confirmed rows, Mall isolation, legacy receipts, `In process`, title changes, multi-variant conflicts and read-only UI. All prior Initial Listing/Submit workflows are preserved.


## [1.1.2] — 2026-11-20 — Single-page Inactive SKU footer detection

- Fix `SELLER_PAGINATION_UNCERTAIN` on Seller Inactive lists that show `8 SKU(s) in total` and a `25 each page` size selector, but no numbered pagination or Next control.
- Recognize both `N SKU(s) in total` (Inactive) and `N product(s) in total` (Incomplete/other Seller views), including text concatenated with page-size UI. Count **SKU rows**, not distinct Goods IDs.
- When the verified footer count matches scanned rows, accept the complete one-page preview for **Price Update** and **Stock Update** without requiring a pagination control. Still fail closed on missing/ambiguous counts, incomplete pages and duplicate Goods ID + SKU ID pairs.
- Add regression tests based on the real 8-SKU / 25-per-page Seller screenshot, preserving multi-page behavior and the existing Initial Listing Queue.
- No product changes, new permissions, IndexedDB migration or Queue changes; Seller Operations remains read-only.

## [1.1.1] — 2026-11-20 — Inactive multi-variant Seller scan fix

- Fix `SELLER_DUPLICATE_GOODS_ID` when **Price Update** or **Stock Update** reads multiple SKU variants that share a Goods ID in `Inactive` (also supports the same structure in `Incomplete`).
- Identify Seller table rows and pagination signatures by **Goods ID + SKU ID(s)** instead of Goods ID alone, so different variants survive across pages and page changes are detected even when Goods IDs repeat.
- Still reject identical Goods ID + SKU ID, overlapping SKU sets, or repeated Goods IDs without readable SKU IDs. No ambiguous or partial results are accepted.
- Show both **Seller row count** and **unique Goods ID count** in Seller Operations, so multi-variant products are not misrepresented as separate Goods IDs.
- Keep Initial Listing target-scan deduplication by Goods ID unchanged (it assigns one target product per Editor). No new Seller write operations, schema changes, or permission changes.
- Add SKU-identity, missing-SKU, cross-page and versioned offline regression tests. Validate live data on the user's authenticated Seller tabs before further write automation.


## [1.1.0] — 2026-11-20 — Seller Operations read-only skeleton

- Redesign 03 / LISTING with an open Seller Products Chrome tab selector, manual Seller Mall ID notice, and three independent buttons: **Category Correction (Incomplete)**, **Price Update (Inactive)**, **Stock Update (Inactive)**.
- Each button scans all Seller pages (up to 200), shows product/Goods ID/SKU/category/status/Base price/quantity and a 25-row-per-page preview; this phase performs **no Seller listing edits, price changes, category submissions, or stock writes**.
- Reuse the proven Seller tab-state and pagination helpers, extend active-tab detection to Inactive, and reject ambiguous views, missing IDs, duplicate IDs, incomplete counts and uncertain pagination.
- Scan only the explicitly selected Chrome Seller Products tab. The Seller Mall ID remains operator-entered and unverified against the authenticated Seller session; a warning is shown.
- Keep Initial Listing Queue, TargetSnapshot, Source Product Library, pricing, Teebiz, per-Mall Submitted receipts and IndexedDB schema intact. Existing Initial Listing UI is available in a collapsible section; its Seller scan accepts an explicit selected tab.
- Add offline regression/scan-policy tests and versioned release checks. Live authenticated Seller HTML must be validated on actual shops before implementing Category/Price/Stock edits.


## [1.0.1] — 2026-11-20 — Rename to Temu Listing Manager

- Rename the extension to **Temu Listing Manager** in Chrome Manifest, action tooltip, Dashboard header, Pricing page, scanner overlay and diagnostic app label.
- Rename the npm package and release archives to `temu-listing-manager`; the **existing unpacked installation directory must not be renamed**, so the Chrome extension ID stays the same.
- Preserve the existing IndexedDB name `temu-top-sales-manager-v1` and all storage keys, extension permissions, queue checkpoints, Seller Mall history, scan and pricing logic.
- Keep historical `Top sales` labels in scan data and legacy documentation where they are *functional/history* terms; do not migrate old records merely to change branding.
- No Seller Operations feature is enabled; Category/Price/Stock automation remains planned as separate modules.

## [1.0.0] — 2026-11-20 — Stable baseline / source cleanup

### Baseline and compatibility

- Promote the user-tested **v0.3.5** workflow to **v1.0.0** without enabling any new Seller actions.
- Keep the research scanner, Teebiz lookup, Product Library, Suggested Base and durable Seller Queue behavior unchanged.
- Preserve `DB_NAME`, IndexedDB schema `DB_VERSION = 2`, queue state schema `2`, Chrome storage keys, Seller Mall history and completion receipts. **No schema migrations.**
- Preserve all Chrome permissions; no new host permission or network provider added.

### Source/maintenance improvements

- Fix the release-version drift: v0.3.5 Manifest had `0.3.5` while `APP_VERSION` inside the content-script handshake was still `0.3.4`. All v1.0.0 entry points now agree.
- Consolidate compiler discovery for source build and offline tests; remove the hard-coded Node.js installation path.
- Add automated release-version validation (Manifest, package, content adapter, both UI pages) and built-asset verification.
- Add `release:set-version` for consistent future version bumps and release docs for clean Seller Operations extension points.
- Move historical, cumulative README/architecture/changelog to `docs/legacy/` to avoid contradictory instructions on the release's front page.
- Add release-focused offline tests. Existing operational modules were not modified.

### Not included yet

- Seller Operations `Read Seller Products` (Inactive + Incomplete), Category Correction, Price Update, Stock Update and Active-state verification. These will be separate manually triggered buttons and separate queues in future versions.

### Validation

- Offline unit/regression tests and package build executed; results recorded in `docs/RELEASE_VERIFICATION.md`.
- Live, authenticated Temu regression testing remains necessary; no claim that changing the version number itself validates the website's latest DOM.

Historical release notes: `docs/legacy/CHANGELOG-up-to-v0.3.5.md`.

## v1.3.21 - Refresh Inactive between confirmed price items
- After an owned processing receipt is durably recorded and the OK popup closes, the next item switches Seller Products **All -> Inactive** once before locating its Goods ID/SKU and validating live price.
- The refresh never runs while Submit/Confirm is unresolved or while a foreign modal is open. No background polling and no change to the competitor pricing formula.
- A processing receipt's OK acknowledgement can be retried once if the exact same verified modal remains open; financial Submit/Confirm are never retried automatically.
