# Xác minh bản phát hành Temu Listing Manager v1.3.17

## v1.3.17 — Gửi Base Price trong Inactive (2026-12-04)

- Build bằng Node.js 24.22.3, TypeScript 6.0.3. `release:check` đạt; package, lockfile, manifest, version trên các trang và adapter handshake đều là **1.3.17**.
- Bộ kiểm thử đầy đủ: **422 ca; 417 đạt, 0 lỗi, 5 bỏ qua**. Năm ca bỏ qua là collector DOM trình duyệt opt-in như baseline.
- **67 ca mới**: 8 planner, 21 engine, 4 service/preflight, 7 Dashboard UI và 27 price editor/DOM. Các tests DOM dùng jsdom 26.1.0; dependency này chỉ dùng phát triển, không nằm trong bundle extension.
- Kiểm thử tích hợp đi qua **planner → PriceUpdateEngine → TemuAdapter → DOM**, dùng dòng Inactive thật từ attachment cùng fixtures popup. Giá nguồn $32.85 cho Base $35.12; Submit và Confirm mỗi nút chỉ bấm một lần; receipt đã lưu trước lúc click OK.
- Kiểm tra nhánh có/không Confirm, sai Goods ID/SKU/Mall, sai giá, sai popup, tên dài, nút disabled, bút hover, token tiền sai, mất phản hồi, reload worker, pause/resume, lệnh trùng và thao tác Cancel/OK thủ công. Giá không được nhân/chia promotion thêm.
- Kiểm tra riêng lỗi pre-dispatch sau khi lưu intent: biết chắc chưa click thì cho Retry, không biến thành trạng thái chưa rõ; lỗi sau dispatch vẫn giữ checkpoint chưa rõ và không gửi lại.
- Dashboard chạy trong jsdom với Chrome mock: khôi phục đúng Mall, giữ lựa chọn qua poll/filter, Start gửi đúng item IDs, bỏ phản hồi Overview cũ, ưu tiên price checkpoint và không hiển thị dữ liệu Mall khác.
- Scope check đối chiếu byte với v1.3.16 sau chuẩn hóa version: toàn bộ pricing, Source Research, Teebiz, database/listings, Initial Listing engine/policy, các hàm editor/upload/Submit cũ, selector/reader, Collector và Chrome permissions giữ nguyên. Các bundle pricing.js/source-research.js/teebiz.js và assets tương ứng giữ nguyên.
- Kiểm tra TypeScript strict cho các module mới cùng dependencies **đạt**. Kiểm tra ba entry lớn vẫn có đúng 3 lỗi baseline đã đối chiếu lại ở v1.3.16: hai truy cập thuộc tính count và tên sellerIncompleteState chưa import trong nhánh PROBE cũ. Không sửa các lỗi không thuộc phạm vi; build hiện dùng transpileModule như baseline.
- Chưa chạy trình duyệt Chromium thực tế hoặc gửi giá trên tài khoản Temu thật. DOM test xác nhận logic theo mẫu HTML, không chứng minh backend Temu hoặc mọi thay đổi markup ngoài mẫu. File hướng dẫn PRICE_UPDATE_V1317.md nêu giới hạn một SKU/Goods và cách xử lý kết quả chưa rõ.

## v1.3.16 — Promotion của shop mình và ba bước giá (2026-12-04)

- Build bằng Node.js 24.22.3, TypeScript 6.0.3; `release:check` đạt. Package, lockfile, manifest, page version và adapter handshake cùng phiên bản 1.3.16.
- Bộ kiểm thử đầy đủ: **355 ca; 350 đạt, 0 lỗi, 5 bỏ qua**. Bao gồm **20 ca core giá đối thủ** và **8 ca điều khiển UI với DOM/Chrome Storage mô phỏng**. Năm ca collector DOM trình duyệt là opt-in, không bật ở lượt này.
- Đã kiểm tra defaults promotion 15%/phí $3/chênh lệch $0: giá đối thủ $32.85 cho **Base $35.12 → sau promotion $29.85 → giá khách dự kiến $32.85**. Kiểm tra thêm promotion20%, không promotion, chênh lệch âm/dương, làm tròn, phí có phần thập phân, dữ liệu không hợp lệ và giá nhập tay.
- Test UI xác nhận: đọc cấu hình cũ không ghi đè; thay giá mẫu không báo cấu hình chưa lưu; Reset là bản nháp; Save cập nhật đúng key V2; thay form trong lúc Save đang chờ vẫn báo chưa lưu; Save không che lỗi giá mẫu.
- Đối chiếu byte với v1.3.15 sau chuẩn hóa số phiên bản: Source Research JS/HTML/CSS, content.js, collector.js, teebiz.js, dashboard.css và manifest giữ nguyên. Source trong background/content/database/teebiz/source-research, Cost engine/page, HTML Cost phía dưới và CSS ngoài phần competitor cũng giữ nguyên. Background bundle chỉ nhận thay đổi module giá dùng chung và version.
- Giữ nguyên storage key/schema, Base nhập tay và cấu hình hợp lệ đã lưu; không ghi cấu hình khi khởi tạo hoặc Reset. Cấu hình mới chỉ được ghi khi người dùng bấm Lưu.
- Chưa kiểm tra trực quan bằng Chromium hoặc listing/Submit trên tài khoản Temu thực tế. Kiểm tra Chromium cục bộ không khởi chạy được vì môi trường có launcher nhưng thiếu binary; các kiểm thử tự động ở trên không phải kiểm thử giao diện trên trình duyệt thật.

## v1.3.15 — Chỉ áp dụng công thức đã chọn (2026-12-04)

- Build bằng Node.js 24.22.3, TypeScript 6.0.3; `release:check` đạt, package/lockfile/manifest/adapter đều là 1.3.15.
- Bộ kiểm thử: **345 ca; 340 đạt, 0 lỗi, 5 bỏ qua**. Năm ca DOM trình duyệt của collector vẫn là ca opt-in không bật trong lượt này; không chạy listing/Submit trên tài khoản Temu thực tế.
- Đã kiểm tra công thức mặc định cho giá đối thủ $32.85 trả $29.85; chuyển model promotion 15% trả **$35.12**, preview giá khách thấy sau phí giả định $3 là **$32.85**. Thay thành 20% và Save/Reload giữ đúng phần trăm đã lưu.
- Tìm kiếm code/UI xác nhận không còn constant UPLIFT, phép nhân thêm 1.15 hoặc nhãn cố định đã tăng 15%. Giá nhập tay giữ nguyên; shared pricing function áp dụng đúng một model.
- Đối chiếu byte các module Source Research, Editor, Collector, Teebiz, CSS, quyền Chrome và logic Seller/Queue/Cost với v1.3.14: giữ nguyên sau khi chuẩn hóa số phiên bản.
- Không migration hoặc tự đổi cấu hình đang lưu; hướng dẫn đi kèm yêu cầu chọn công thức khuyến mãi, nhập 15%, phí $3, chênh lệch $0 rồi Lưu thiết lập giá đối thủ.

## v1.3.14 — Giá Base tự tính tăng 15% (2026-12-04)

- Build thành công bằng Node.js 24.22.3 và TypeScript 6.0.3; `release:check` xác nhận đủ file extension, Manifest V3 và phiên bản handshake 1.3.14.
- Bộ kiểm thử: **344 ca; 339 đạt, 0 lỗi, 5 bỏ qua**. Năm ca DOM trình duyệt của collector chỉ chạy khi bật `TEMU_RUN_BROWSER_TESTS=1` và có Chromium; lượt xác minh này không bật các ca đó.
- Kiểm tra giá theo ảnh người dùng: đối thủ $26.78 → Base $27.35; $29.21 → $30.15; $24.69 → $24.95; $21.59 → $21.38. Kiểm tra thêm cấu hình đã lưu, mô hình promotion, manual override, làm tròn, giá thiếu và giới hạn giá.
- Đối chiếu `dist` với bản extension v1.3.13 đính kèm: `source-research.js/html`, `content.js`, `collector.js`, `teebiz.js`, CSS và manifest giống nhau sau khi chuẩn hóa số phiên bản. Khác biệt trong background chỉ là module giá dùng chung và version; Queue/Submit không thay đổi.
- Source Research được phục hồi từ bundle v1.3.13 có output build khớp byte sau chuẩn hóa version; các test bao phủ All keywords, dropdown tự tải, CSV theo keyword và race khi đổi lựa chọn.
- Không chạy listing hoặc Submit trên tài khoản Temu thực tế. Các kiểm thử offline không chứng minh mọi selector còn tương thích với website đang hoạt động.


## v1.3.12 — Keyword Research IndexedDB

- 3 ô quét trang; IndexedDB tách biệt theo từ khóa, Fetch từ DB, xóa một từ khóa, checkpoint đa trang và migration Chrome Storage cũ.
- Test `source-research-keyword-db.test.mjs` + `source-research-flow.test.mjs`: cùng từ khóa không trùng key, hai nguồn ghi đồng thời, chuyển từ khóa không mất kết quả, Fetch không request mạng, xóa riêng, reload tab và import hai keyword cũ.
- `npm run verify`: kiểm tra hồi quy và Manifest V3.
- Không chỉnh Seller/Queue/Temu DB và không thay quyền Chrome.

## v1.3.11 — Quét nhiều trang Amazon/Walmart

- Thêm lập kế hoạch trang, kiểm tra URL/page, hợp nhất Product IDs, checkpoint mỗi trang và trạng thái Stop/lỗi từng nguồn.
- Thêm 4 ô cấu hình trong trang Source Research; vẫn giữ 6 cột bảng, Sort, CSV và không ảnh hưởng các module Seller/Temu.
- Test `source-research-pagination.test.mjs` và `source-research-flow.test.mjs`: HTTP 503 trang 2 giữ checkpoint trang 1, Walmart tiếp tục độc lập, Stop không gọi trang sau và snapshot v1.3.10 vẫn đọc được.
- Xem `docs/PAGINATED_SOURCE_RESEARCH_V1311.md`.

## v1.3.10 — HTML CSP pre-sanitize

- Đọc HTML Amazon/Walmart qua same-origin fetch nhưng loại inline event handlers, script, iframe, resource tags trước `DOMParser`; không sửa Chrome CSP hay host permissions.
- Các adapter vẫn lấy Main Price và URL ảnh chính xác qua data attribute inert. Các module Temu/Seller giữ nguyên.
- Chi tiết: `docs/HTML_SAFETY_V1310.md`.

## v1.3.8 — Search same-origin qua tab đồng bộ

- Không còn `background-fetch.ts`; thay bằng `tab-search.ts` và `search-html.ts`, chỉ chỉnh Source Research.
- `chrome.scripting.executeScript` đọc ngầm Search HTML từ đúng tab đã đồng bộ. Không mở/chuyển/Reload tab, không thay DOM; có lệnh abort trong tab qua Stop.
- Vẫn từ chối HTTP 503/captcha, JS shell, redirect sai keyword, HTML quá giới hạn, thiếu toàn bộ giá; không ghi đè kết quả cũ.
- Kiểm thử bởi `tests/source-research-background.test.mjs`, Amazon/Walmart adapter fixtures và toàn bộ `npm run verify`.
- Chưa có xác nhận trực tiếp truy cập Amazon/Walmart trên phiên người dùng.

## Lịch sử v1.3.7 — Background Search không động vào tab Amazon/Walmart

- `npm run verify`: **302 passed / 0 failed / 5 skipped** (307 tests), `npm run build` và `release:check` đều đạt.
- Kiểm tra trực tiếp hai HTML Product Card do người dùng gửi bằng Chromium DOMParser: Amazon `B01COSHFG2` $1.98 / 8,786 ratings / 10K+ bought/tháng, Walmart `10321646` Now $2.08 / 3,921 ratings. Chưa thực hiện end-to-end fetch vào live retailer do phụ thuộc mạng và quyền truy cập.

- Test `tests/source-research-background.test.mjs`: fetch HTTPS, đọc giá Amazon $1.98 / Walmart $2.08, xác minh đúng Search URL + keyword, không nhận redirect/HTTP deny/HTML thiếu Product Card hoặc giá, hủy yêu cầu bằng AbortController.
- Source Research không còn dùng các API `chrome.tabs.create`, `chrome.tabs.update`, `chrome.scripting.executeScript` hoặc `chrome.tabs.sendMessage` trong luồng quét; `Đồng bộ tab` chỉ gọi `tabs.query`/`tabs.get`.
- Bộ đọc HTML tĩnh chỉ hoạt động khi các trang trả Product Card được render từ server; không khẳng định quét thành công trên website đang chạy nếu trả HTML shell/chặn truy cập.
- Core Seller/Queue, Temu Collector, Pricing, Teebiz, Product Library, IndexedDB không thay đổi.

## Lịch sử v1.3.0 — Source Search Research độc lập

- Baseline **full source v1.2.13**. Module mới nằm trong `src/source-research`, `public/source-research.html` và một nút mở trang từ Dashboard 01. Background/Seller Queue, Temu collector, Price engine, Teebiz, IndexedDB v2, Mall Sync không bị chỉnh logic.
- Từ v1.3.7 chỉ build `source-research.js` từ TS, không còn source-research-content.js; Chrome Manifest giữ nguyên quyền hiện tại và tên **Temu Listing Manager**.
- Chỉ yêu cầu runtime host access Amazon/Walmart trong thao tác **Quét sản phẩm**. Nếu không được cấp hoặc website chặn, báo lỗi, không bypass.
- DOM fixture Amazon `B01COSHFG2` $1.98, Walmart `10321646` Now $2.08; test bỏ Amazon Fresh `img[alt="Amazon Fresh"]`, giá coupon/Was/Unit Price, keyword mismatch, duplicate IDs.
- Đọc được sample HTML do người dùng cung cấp bằng parser HTML khi phát triển; **chưa thực thi end-to-end trên Chrome có tab Amazon/Walmart đã đăng nhập**, cần kiểm tra tay trên website thực tế.
- Kết quả Source Research lưu trong `chrome.storage.local` riêng và không nhập vào Temu Product Library hoặc ảnh/Queue hiện tại.

## Phạm vi v1.2.9 — Giá đối thủ hiển thị

- Baseline: full source v1.2.8. Chỉ sửa `public/collector.js` (giới hạn từng card/đọc giá/lazy load), `src/background/index.ts` (thông báo số giá), `src/dashboard/index.ts` (đếm sản phẩm có giá), tests và version metadata.
- Không đổi Seller Queue, Editor/Upload/Submit, Mall Sync, Teebiz, công thức Pricing, IndexedDB `DB_NAME`/`DB_VERSION`, hay quyền Chrome.
- Giới hạn vùng đọc giá vào **một Goods ID**, ưu tiên thẻ hiển thị `[data-type="price"] > span`; không lấy giá gạch ngang, aria-hidden trang trí trùng lặp, hoặc giá khác trong cùng hàng sản phẩm.
- Nếu Temu thiếu giá sau lần quét, vẫn giữ danh sách sản phẩm đã đọc, nhưng hiển thị **N/M sản phẩm có giá** và cảnh báo cụ thể; không tạo giá ước tính khi không có giá đối thủ.

## Kiểm thử v1.2.9

- `npm run verify`: **262 passed, 0 failed, 5 skipped** (267 bài gồm Chromium tùy chọn).
- `npm run build`, `npm run release:check` và xác minh ZIP: hoàn thành.
- `tests/collector-price-cards.test.mjs` kiểm tra root-card, giá ở sibling của ảnh/tooltip, link fallback, nhiều Goods ID trong cùng list, giá gạch ngang/ẩn, giá không xác định, giữ giá đã thấy trong cùng scan và tái đọc khi lazy-load.
- **Chưa kiểm thử trực tiếp trang Temu đang hoạt động.** Hãy đối chiếu ít nhất 3 giá theo Goods ID trên shop thực tế; nếu Temu thay đổi cấu trúc giá khác DOM fixture, không đoán một giá khác để lấp trống.

## Phạm vi kế thừa v1.2.8

- Baseline: source v1.2.7. Chỉ cập nhật `database/indexed-db.ts`, `background/index.ts` (báo lỗi lưu scan), `dashboard/index.ts` (hiển thị lỗi), `shared/ui-vi.ts`, tests và metadata phiên bản.
- Không tạo database mới không cần thiết, không sửa `DB_NAME`, `DB_VERSION=2`, không tự xóa/khôi phục các bản ghi đã mất. Dữ liệu còn trong IndexedDB và `chrome.storage.local` được giữ nguyên.
- Không sửa Seller Editor/Submit/QueueEngine, pricing, Teebiz, bộ quét Temu, Mall Sync hoặc quyền Chrome.

## Phạm vi trước đó (v1.2.7)

- Baseline: **full source v1.2.6**. Gộp phần theo dõi Queue vào **một bảng Seller Goods ID**, chuyển Queue controls/progress lên trên bảng và xóa bảng phụ `#queue-rows`.
- Không đổi `src/background/engine.ts`, Editor, Upload, Submit, Mall Sync, Pricing, Teebiz hay IndexedDB.
- Thêm module dựng dữ liệu giao diện `src/dashboard/initial-queue-overlay.ts`, chỉ đọc trạng thái theo **Goods ID Seller đích**, không theo STT hay Goods ID nguồn; bảo vệ dữ liệu giữa Mall, phân biệt mục chưa gán, bỏ qua, xung đột, thành công/lỗi và receipt lịch sử.
- Hỗ trợ khôi phục danh sách target từ checkpoint đang lưu khi snapshot scan Seller không còn; không tự tạo batch hoặc Submit mới.

## Kiểm thử

- `npm run verify`: **257 passed, 0 failed, 5 skipped** (262 bài tổng cộng). Build, kiểm tra phiên bản Manifest/adapter và các extension assets thành công.
- Cấu trúc HTML kiểm tra có duy nhất `#seller-ops-rows`, không còn `#queue-rows` và Queue nằm trước bộ lọc/metrics/bảng Seller.
- Test độc lập kiểm tra gán nguồn theo đúng Goods ID, không gán nguồn Pending theo STT, phát hiện sai Mall, bảo vệ Receipt cũ, ghi nhận skip và cảnh báo xung đột, không sửa AppState.
- Chrome headless hoặc phiên Seller Temu đang đăng nhập chưa được test trực quan trong môi trường này. Hãy thử với 1–2 mục trước batch lớn và xác nhận trạng thái dòng theo Goods ID khi Queue chạy.

## Nâng cấp an toàn

- Xuất Backup JSON và bảo đảm Queue không đang thao tác. Chép `dist/` vào **cùng thư mục Load unpacked** với Extension ID cũ, Reload Chrome và refresh Dashboard/Seller.
- Đối chiếu trạng thái khi chạy/pause/retry, khi trang 2 có item đích, và sau Reset Queue. Các Receipt Submit xác nhận vẫn phải được giữ.

## Kiểm thử riêng lỗi Delete IndexedDB

- Mô phỏng xóa database khi background vẫn giữ cached handle, nhưng `onversionchange` **không** được phát: transaction đầu thất bại trước khi tạo, extension mở lại và `saveScan()` hoàn tất.
- Mô phỏng `onversionchange` sau xóa: connection mới tự tạo bốn stores và đọc lại Source Products + Scan Sessions.
- Simulate `blocked`: trả `DATABASE_BLOCKED` và lần truy cập tiếp theo có thể mở lại.
- Simulate giao dịch bị hỏng sau khi bắt đầu: trả `DATABASE_WRITE_FAILED`, không tự replay transaction.
- Quét lại bình thường giữ metadata Source cũ (`usedAt`, Teebiz), không tự xóa DB và không tạo thêm lần Open nếu kết nối vẫn hợp lệ.
- Tests chạy với IndexedDB mock trong Node. Chưa kiểm thử trực tiếp Chrome đã đăng nhập hay trường hợp DevTools xóa DB trên phiên Chrome thực tế; do đó hướng dẫn người dùng thử quét shop và kiểm tra nhật ký.

- Đồng bộ Receipt cache theo `databaseConnectionRevision()` khi IndexedDB vừa bị thay mới, từ đó có thể ghi lại **confirmed receipts còn trong checkpoint** vào ledger nếu nguồn vẫn có; không giả vờ khôi phục các receipts đã mất hoàn toàn.

## v1.2.13 — Seller metadata tab Incomplete/Inactive

- Tái sử dụng duy nhất `recordFromRow()` trong `operations-reader.ts` cho `readSellerOperationsPage` và `readTargetPage` (initial target scan). Không thay đổi xác định eligible dựa trên status/green price.
- Product cell được xác định bằng Goods ID trong chính cell, kể cả nhãn dính liền (`...Office DesksGoods ID: ...`). Khác Goods ID không được cấp Title/Category/SKU.
- Parser không trộn SKU ID với Contribution SKU ID; Inactive nhiều SKU cùng Goods vẫn hiển thị mỗi SKU theo đúng dòng.
- Nếu metadata không đọc được, không bịa dữ liệu; người dùng quét lại trên Temu để kiểm tra.
- Build và test chạy offline; DOM trên Seller Temu đăng nhập cần người dùng xác nhận với ít nhất một dòng Incomplete và một dòng Inactive.
