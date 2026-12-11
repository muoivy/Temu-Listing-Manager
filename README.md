# Temu Listing Manager v1.3.30

## Cấu trúc
- `Extension/`: Bản cài đặt Chrome, chứa trực tiếp `manifest.json`.
- `Source/`: Toàn bộ mã nguồn TypeScript, tài liệu, kiểm thử và bản build `dist/`.

## Cập nhật
1. Chép đè `Extension/`, `Source/` và `README.md` vào Git repository đang dùng. Giữ nguyên `.git/`.
2. Mở `chrome://extensions` → **Reload**, sau đó làm mới Dashboard và Seller Products.
3. **Quét lại tab Inactive một lần** trước khi tạo lượt chỉnh sửa sản phẩm/giá mới để áp dụng bộ lọc an toàn.

## Thay đổi v1.3.30
- Dùng chung hai quy tắc cho **Chỉnh sửa sản phẩm (Inactive)** và **Chỉnh sửa giá (Inactive)**: bỏ qua `Review blocked reason` và đề xuất giảm Base Price kèm nút `Apply`.
- Chỉ một SKU bị chặn cũng sẽ loại toàn bộ Goods ID khỏi hàng đợi.
- Chỉnh sửa giá kiểm tra lại trạng thái trực tiếp trước khi bấm sửa; không gửi từ bản giá cũ chưa xác minh.
- Giữ nguyên Incomplete, Product Library, Pricing, Gallery, lịch sử Submit và cập nhật giá.

## Build từ source
```bash
cd Source
npm ci
npm run build
npm run release:check
```

**Lưu ý:** Gói ZIP không chứa dữ liệu Chrome Storage/IndexedDB. Nếu một yêu cầu đã gửi mà chưa rõ kết quả, cần xác minh trước khi Reset hàng đợi.
