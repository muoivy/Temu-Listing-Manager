# Source Search Scanner v1.3.0 — Kiến trúc và phạm vi lịch sử

**Lưu ý:** Luồng v1.3.0 tạo/đọc tab Search đã được thay bằng yêu cầu HTTPS nền ở **v1.3.7**; xem `docs/BACKGROUND_SEARCH_V137.md`. Các mô tả bên dưới là tài liệu lịch sử.

## Phạm vi

- `01 / NGHIÊN CỨU` vẫn có chức năng Quét shop đối thủ Temu và Product Library/Seller giữ nguyên.
- Nút **Mở Multi-Source Search** mở `source-research.html` riêng, nhập keyword, bật/tắt Amazon và Walmart. Instacart có nhãn Coming Soon và không được quét.
- Tạo URL bằng `URLSearchParams`: `https://www.amazon.com/s?k=<keyword>` và `https://www.walmart.com/search?q=<keyword>`.
- Tự phát hiện tab theo domain, ưu tiên tab riêng đã tạo trước hoặc trang Search trùng URL, nếu không sẽ tạo **tab mới active:false**. Không chuyển hướng các tab chi tiết sản phẩm/account/shopping khác.
- Chỉ đọc những Product Card trong DOM của **trang Search đầu tiên**, không tự phân trang, không mở product detail, không fetch trực tiếp các API ẩn.

## Các module

- `src/source-research/model.ts`: schema sản phẩm, URL builder, validate giá USD, giới hạn 120 sản phẩm/nguồn.
- `src/source-research/amazon.ts`: `data-asin`, `[data-cy="title-recipe"]`, `img.s-image`, `data-csa-c-price-to-pay`, canonical `/dp/ASIN`. Bỏ card chứa ảnh `alt="Amazon Fresh"` hoặc nhãn `Currently unavailable.` (v1.3.2). Không dùng coupon, `$/ounce` hay giá phụ.
- `src/source-research/walmart.ts`: `data-dca-id`, `data-automation-id="product-title"`, `productTileImage`, a11y text `Price Now $2.08 Was $2.48`. Chỉ lấy giá chính `Now`/`Price`; không lấy Was/Unit Price.
- `src/source-research/content.ts`: Content Script theo yêu cầu, lắng nghe `TEMU_SOURCE_RESEARCH_CAPTURE_V1`. Kiểm tra domain, path và keyword hiện tại; từ chối khi tab redirect hoặc có CAPTCHA. Chờ card render tối đa khoảng 8,4 giây.
- `src/source-research/page.ts`: điều phối 2 nguồn độc lập, xin quyền Chrome ngay từ thao tác nút, quét tab nền, hiển thị, ghi kết quả, xuất CSV và dừng.

## Dữ liệu và an toàn

- `chrome.storage.local['temuSourceSearchSnapshotsV1']`: bản ghi snapshot gần nhất theo từng nguồn, gồm keyword và thời điểm, kết quả. Ghi theo hàng đợi tuần tự để không mất kết quả khi Amazon/Walmart hoàn tất đồng thời.
- `chrome.storage.local['temuSourceSearchDedicatedTabsV1']`: Tab ID của các tab Search dành riêng; kiểm tra lại domain trước khi sử dụng.
- **Không** thay đổi `DB_NAME=temu-top-sales-manager-v1`, DB version 2, Seller states, Queue checkpoints, Submit receipts, các bộ đọc Temu.
- Không có cơ chế vượt CAPTCHA, anti-bot, login hoặc rate-limit. Nếu website không cho phép, báo lỗi và dừng nguồn đó.
- Giá Main Price trên Search là ảnh chụp tại thời điểm tra cứu; không bảo đảm Cost/giá checkout/stock, có thể thay đổi theo khu vực và tài khoản.

## Kiểm tra thủ công

1. Cập nhật cùng thư mục Load unpacked. Reload extension; mở Dashboard và bấm Mở Multi-Source Search.
2. Nhập `Campbell's Chunky Soup`, chọn Amazon/Walmart và cấp quyền đúng website khi Chrome yêu cầu.
3. Kiểm tra các tab Search mở ở background, không thay thế tab Seller hay Temu competitor. Nếu browser không tải nền được, quan sát trạng thái per-site.
4. Amazon: tìm ASIN `B01COSHFG2`, giá `$1.98` nếu trang Search thực tế còn hiển thị mức giá mẫu; card có logo Amazon Fresh hoặc nhãn Currently unavailable không xuất hiện trong danh sách (quét lại để loại dữ liệu cũ).
5. Walmart: tìm Item ID `10321646` và kiểm tra cột giá là `$2.08` **nếu giá hiển thị vẫn đúng như mẫu**, không phải giá gạch ngang `$2.48`.
6. Chạy lại từng nguồn độc lập; đóng Source Research rồi mở lại để kiểm tra snapshot và xuất CSV.
7. Trở lại `01 / Quét shop Temu`, `02 / Thư viện`, `03 / Seller` để xác minh toàn bộ chức năng cũ và dữ liệu/Queue còn nguyên.

**Giới hạn kiểm thử phát hành:** Build Node và fixture DOM đã kiểm thử; chưa thể khẳng định truy cập/thu thập thành công trên website live đang đăng nhập của người dùng.
