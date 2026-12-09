# Temu Listing Manager v1.3.24

## Chức năng chính
- Quét shop đối thủ Temu, quản lý Thư viện sản phẩm và Giá Base đề xuất.
- Chỉnh sửa sản phẩm trong tab Incomplete và Inactive: đổi title, ảnh chính, qua các bước và Submit.
- Cập nhật Base Price trong tab Inactive; hàng đợi, lịch sử theo Seller Mall ID và chống gửi trùng.
- Nghiên cứu sản phẩm Amazon/Walmart. Đã loại bỏ Teebiz.

## Cài đặt trên Chrome
1. Giải nén file **extension.zip**.
2. Mở `chrome://extensions` > bật **Developer mode** > **Load unpacked**.
3. Chọn thư mục `temu-listing-manager-v1.3.24/dist` (chứa `manifest.json`).
4. Khi nâng cấp từ bản cũ, chép đè vào **đúng thư mục extension đang dùng** rồi bấm **Reload** để giữ Chrome extension ID và dữ liệu.

## Full source
- Gói **source.zip** gồm `src/`, `public/`, `tests/`, `scripts/`, `docs/` và `dist/`.
- Cài dependencies: `npm install`
- Build: `npm run build`
- Kiểm thử: `npm test`
- Kiểm tra phát hành: `npm run release:check`

## Lưu ý
- File ZIP **không chứa dữ liệu thực tế trong Chrome Storage/IndexedDB**; hãy sao lưu dữ liệu trình duyệt riêng khi cần.
- Không xóa Storage/IndexedDB hoặc cài extension sang thư mục mới nếu muốn giữ lịch sử.
- Tự động hóa phụ thuộc giao diện Temu; nên thử một sản phẩm trước khi chạy hàng loạt.
