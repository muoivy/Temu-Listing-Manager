# Temu Listing Manager v1.3.27

Chrome Extension (Manifest V3) dùng để nghiên cứu sản phẩm và quản lý listing Temu Seller.

## Chức năng
- Quét shop đối thủ hoặc Get từng sản phẩm trên trang chi tiết Temu.
- Product Library dùng chung IndexedDB, quản lý gallery, Main Image và giá Base đề xuất.
- Chỉnh sửa sản phẩm trên tab Incomplete và Inactive; dùng chung Listing Queue, lưu lịch sử và chống Submit trùng.
- Cập nhật Base Price trong Inactive với xác minh kết quả và Pause/Resume.
- v1.3.27: đặt lại tên ba nút Seller theo tab Incomplete/Inactive và tối ưu giao diện danh sách Product Library, giữ nguyên toàn bộ chức năng.
- v1.3.26: đã gỡ các chế độ chỉnh sửa danh mục và tồn kho; cột Danh mục/Số lượng chỉ dùng để hiển thị.

## Cài đặt Chrome
1. Giải nén gói, mở `Extension/` (chứa `manifest.json`).
2. Vào `chrome://extensions` -> bật **Developer mode** -> **Load unpacked** -> chọn `Extension/`.
3. Khi cập nhật bản cũ, chép đè `Extension/` vào đúng thư mục Chrome đang sử dụng, rồi **Reload** để giữ extension ID và dữ liệu.

## Source
`Source/src/`, `Source/public/`, `Source/tests/`, `Source/scripts/`, `Source/docs/`.

```bash
cd Source
npm ci
npm test
npm run build
npm run release:check
```

Bản build nằm trong `Source/dist/`; bản cài đặt đã đóng gói sẵn trong `Extension/`.

## Lưu ý
- File ZIP không chứa IndexedDB hay Chrome Storage của người dùng. Sao lưu JSON từ Dashboard riêng nếu cần.
- Các trường Danh mục / Số lượng trong bảng Seller chỉ phục vụ hiển thị, không có thao tác chỉnh sửa tương ứng.
- Thử với một sản phẩm trước khi chạy hàng loạt.
