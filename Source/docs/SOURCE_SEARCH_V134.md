# Multi-Source Search — v1.3.4 Shared Sort

## Giao diện

- Chỉ một Select `source-sort` (không còn `amazon-sort`, `walmart-sort`), nút `reset-source-sorts` và `filter-source` Tất cả/Amazon/Walmart.
- Các lựa chọn: default, price-asc, price-desc, ratings-desc, ratings-asc, bought-desc, bought-asc.
- Amazon/Walmart cùng sắp xếp Giá hoặc Ratings, nhưng vẫn chia thành từng nhóm nguồn khi xem Tất cả. Bought chỉ sắp xếp Amazon, Walmart giữ thứ tự Search.
- Giá trị thiếu xếp cuối theo cả hai chiều; số 0 thực khác null/undefined. Sản phẩm có cùng chỉ số giữ thứ tự Search ban đầu.

## Dữ liệu và mức độ an toàn

- Cùng hàm `visibleProducts()` phục vụ hiển thị và CSV, chỉ sorting trên bản sao, không mutate dữ liệu lưu.
- Chrome Storage `temuSourceSearchSnapshotsV1`, schema 1 và các adapter Search giữ nguyên.
- Không thay đổi Temu/Seller, Queue, Submit, Product Library, Pricing, Teebiz, IndexedDB, Chrome permissions.

## Kiểm thử

- `npm run verify` và `npm run release:check`, gồm kiểm thử 7 chế độ sắp xếp, ổn định khi trùng giá trị, null dữ liệu, Bought chỉ Amazon, UI đúng một Select, bảng/CSV dùng chung danh sách.
- Chưa xác nhận trực tiếp trên session Chrome của người dùng.
