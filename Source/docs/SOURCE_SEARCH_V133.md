# Multi-Source Research — v1.3.3 Sort Select

Mục đích: thay bộ lọc ngưỡng số của v1.3.1/v1.3.2 bằng menu Select sắp xếp theo từng nguồn. Đây là thao tác trên snapshot **read-only**, không sửa bộ quét Search và không chuyển dữ liệu sang Product Library.

## UI

- `amazon-sort`: `default`, `price-asc`, `price-desc`, `ratings-desc`, `ratings-asc`, `bought-desc`, `bought-asc`.
- `walmart-sort`: `default`, `price-asc`, `price-desc`, `ratings-desc`, `ratings-asc`. Không có Bought/tháng.
- `filter-source`: Tất cả/Amazon/Walmart; `reset-source-sorts` đưa hai dropdown về `default`.
- Bảng hiển thị STT theo thứ tự hiện tại. Vị trí trong trang Search ban đầu nằm dưới Title, và trường `Rank` trong CSV vẫn lấy từ snapshot.

## Logic

- `src/source-research/sort.ts` chứa hàm thuần `sortResearchProducts` và kiểm tra chế độ hợp lệ. Dữ liệu 2 sàn được xếp riêng, nhóm Amazon rồi Walmart trong chế độ Tất cả.
- Sản phẩm không có Price, Ratings hay Bought được xếp cuối cho cả tăng và giảm; số 0 có thật khác dữ liệu không có. Giá trị bằng nhau giữ thứ tự Search gốc.
- `Ratings` là **lượt đánh giá (`ratingCount`)**, không phải điểm sao (`ratingAverage`). Bought/tháng dùng cận dưới `boughtPastMonthMin`: `10K+` = ít nhất 10000, không phải chính xác 10000.
- Không loại sản phẩm; hàm sorting không mutate snapshot, không ghi storage. CSV lấy cùng danh sách `visibleProducts()` sau sắp xếp.

## Tương thích

- Giữ `temuSourceSearchSnapshotsV1`, schema 1, message/permissions/adapter y nguyên.
- Không cần re-scan vì thay đổi chỉ là sắp xếp. Với sản phẩm v1.3.0 không có rating/bought, muốn có chỉ số đó cần quét lại.
- Không sửa `src/background`, `src/dashboard`, `src/content`, `src/seller`, `public/collector.js`, pricing, Teebiz hoặc IndexedDB.

## Test

`npm run verify` kiểm thử sorter và hồi quy extension. Kiểm thử ở máy người dùng: mở Source Research, đổi từng dropdown và xác nhận số lượng sản phẩm không đổi, chỉ thứ tự đổi; CSV có cùng thứ tự đang hiển thị. Không tuyên bố đã kiểm thử trên session Amazon/Walmart thực tế.
