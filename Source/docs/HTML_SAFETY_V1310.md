# v1.3.10 — Source Search HTML Safety / CSP

## Báo lỗi trên Chrome

- `Executing inline event handler violates the following Content Security Policy directive ...`.
- Context: `source-research.html`, Stack Trace `source-research.js` tại `DOMParser.parseFromString`.
- Nguyên nhân: phản hồi HTML Search từ Amazon/Walmart chứa script, inline handlers `onerror`, `onload` và tài nguyên nhúng. HTML thô được phân tích trong trang Chrome Extension MV3 có CSP nghiêm ngặt. Đây không phải quyền truy cập host và không nên được xử lý bằng `unsafe-inline`.

## Thay đổi

1. Giữ nguyên xác minh URL/keyword/MIME và giới hạn HTML 16 MB.
2. `makeSearchHtmlInert()` quét HTML theo cấu trúc tag có nhận diện dấu nháy; loại `script`, `style`, `iframe`, `object`, `link`, `meta`, `embed` và các thuộc tính `on*`/`srcdoc` trước khi gọi DOMParser.
3. Chuyển image `src`/`srcset` thành thuộc tính dữ liệu để tránh DOMParser tự tải URL ảnh. Amazon/Walmart Adapters dùng thuộc tính mới khi chuẩn hóa `imageUrl`, có fallback `src` để hỗ trợ DOM fixture/logic cũ.
4. Không render HTML đầu vào vào trang extension, không nới lỏng CSP. Chỉ parse tài liệu không gắn vào live DOM và đọc card bằng selector cũ.
5. Dữ liệu nguồn lưu trong `chrome.storage.local` giữ nguyên; không cần migration hoặc xóa cache/IndexedDB. Không thay đổi luồng quét ngầm qua tab người dùng.

## Kiểm thử

- `tests/source-research-html-safety.test.mjs` kiểm tra HTML có script/speculationrules, SVG handler, iframe, meta, hidden token, inline attrs; giữ lại dữ liệu card và URL ảnh.
- Xác minh thủ công sanitizer trên `amazon-search.html` và `walmart-search.html` do người dùng cung cấp: Amazon vẫn có `data-asin=B01COSHFG2`, `data-csa-c-price-to-pay=1.98`; Walmart `data-dca-id=10321646`, accessibility price `Price Now $2.08 Was $2.48`.
- **Giới hạn:** Việc kiểm tra DOM sau làm sạch trên Chrome thực tế của người dùng vẫn cần thử. HTTP 503, CAPTCHA và HTML chỉ có JS shell là lỗi riêng, không được sửa bằng kỹ thuật vượt chặn.
