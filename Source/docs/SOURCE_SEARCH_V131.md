# Multi-Source Search v1.3.1 — Amazon/Walmart Metrics & Filters

## Phạm vi

Chỉ sửa chức năng Source Research độc lập, trên baseline v1.3.0. Không thay đổi bộ quét Temu, Product Library, Pricing, Teebiz, Seller Queue, Submit, schema IndexedDB hay quyền Chrome.

## Metrics

- Amazon lấy `ratingCount` ưu tiên aria-label có số đánh giá chính xác, `ratingAverage` từ `out of 5 stars`, `boughtPastMonthText` và `boughtPastMonthMin` từ label `10K+ bought in past month`. Dấu `+` nghĩa là tối thiểu, không phải số lượng chính xác.
- Walmart lấy `ratingCount` từ `[data-testid="product-reviews"][data-value]`, và rating average từ vùng Ratings. Không suy đoán Bought/tháng; cột này để trống.
- Chỉ đọc trong đúng Product Card; không lấy dữ liệu từ panel của extension khác, coupon, savings, giá gạch ngang hoặc đơn giá/ounce.
- Chỉ số thiếu được lưu `null`/empty, không thay bằng 0. Khi số lượt đánh giá chỉ có dạng rút gọn (8.7K), UI đánh dấu xấp xỉ (`≈`).

## Bộ lọc

- Amazon: Price Min / Price Max (USD); Bought/tháng tối thiểu; Ratings tối thiểu.
- Walmart: Price Min / Price Max (USD); Ratings tối thiểu.
- Các bộ lọc là độc lập theo sàn. Chọn `Tất cả nguồn` hiển thị tập hợp các kết quả đã lọc của cả hai. Nút `Xóa bộ lọc` reset số, không xóa sản phẩm.
- Không có giá/số Bought/số ratings sẽ không đạt điều kiện tương ứng. Bought 10K+ đủ ngưỡng 5000 nhưng không chứng minh đủ ngưỡng 12000.
- CSV xuất danh sách **sau bộ lọc**, gồm các trường metadata mới.

## Nâng cấp

1. Sao lưu dữ liệu; không gỡ extension hoặc xóa Chrome Storage/IndexedDB.
2. Giải nén ZIP Extension vào đúng thư mục đang `Load unpacked`, Reload extension trong `chrome://extensions` và Refresh Dashboard.
3. Mở `01 / NGHIÊN CỨU → Multi-Source Search`, tìm lại từ khóa và quét lại Amazon/Walmart để có metrics mới. Snapshot cũ v1.3.0 vẫn đọc được nhưng không có chỉ số vừa bổ sung.
4. Thử lọc riêng từng sàn, đối chiếu mẫu Amazon $1.98 / 8,786 ratings / 10K+ Bought và Walmart $2.08 / 3,921 ratings.

Giới hạn: bài test chạy với DOM mô phỏng và mẫu HTML user cung cấp; cần thử trực tiếp trong Chrome với các tab đang được cho phép truy cập và vị trí mua sắm thực tế.
