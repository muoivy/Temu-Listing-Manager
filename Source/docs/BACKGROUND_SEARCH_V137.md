# Background Search v1.3.7 — Amazon & Walmart

## Cơ chế

- Người dùng mở homepage Amazon và/hoặc Walmart; nút **Đồng bộ tab** chỉ nhận diện những tab hiện có bằng `chrome.tabs.query()` và nhớ Tab ID trong bộ nhớ trang Research. Tab ID chỉ dùng để xác minh nguồn còn mở bằng `chrome.tabs.get()`.
- Sau khi bấm **Quét sản phẩm** và cấp quyền domain, `source-research.html` dùng `fetch()` trực tiếp đến `https://www.amazon.com/s?k=<keyword>` và `https://www.walmart.com/search?q=<keyword>`, `credentials: 'omit'`, `cache: 'no-store'`, `referrerPolicy: 'no-referrer'`.
- Trả lời HTML được phân tích bằng `DOMParser` trong **trang extension** (không chạy JavaScript của website). Tiếp tục dùng `scanAmazonDocument()` và `scanWalmartDocument()` để đọc Main Price, Title, ID, Ratings, Bought/month và loại Amazon Fresh/Currently unavailable.
- Các HTTP request có timeout 40s và giới hạn HTML 16MiB, phân tích theo nguồn độc lập. Nút Dừng abort cả hai yêu cầu. Nếu website trả lỗi truy cập, redirect sai Keyword, HTML không có card hoặc chỉ có giá trống, báo lỗi, không thay thế snapshot thành công trước đó.
- Không dùng `chrome.tabs.create`, `chrome.tabs.update`, `chrome.scripting.executeScript`, `chrome.tabs.sendMessage` để quét. Không tự mở tab nếu HTTP request thất bại.

## Giới hạn

- Đồng bộ tab **không** chia sẻ cookie hoặc phiên đăng nhập với yêu cầu HTTPS nền. Giá/stock có thể khác theo tài khoản, vị trí hoặc Store.
- Nếu Search page render kết quả chỉ bằng JavaScript phía client, chỉ có HTML shell hoặc website từ chối các yêu cầu `fetch`, extension không thể tái tạo kết quả đang hiển thị trong tab bằng chế độ không mở/nạp trang. Sẽ báo lỗi; **không bypass** hoặc giả lập một kết quả.
- Chrome extension pages có thể thực hiện cross-origin fetch khi có host permission do người dùng cấp. Cần giữ trang Multi-Source Research mở tới khi công việc hoàn thành; chưa phải job độc lập chạy sau khi đóng trang.
- Không thay đổi User Chrome Tabs, Cookie, các dữ liệu Temu/Seller hoặc IndexedDB. Storage `temuSourceSearchSnapshotsV1` tương thích với v1.3.6; dữ liệu tab riêng cũ không bị xóa nhưng không còn được đọc.

## Kiểm tra thủ công

1. Cập nhật v1.3.7 vào đúng thư mục extension đang `Load unpacked`, Reload. Mở Amazon và Walmart ở homepage.
2. Bấm Đồng bộ tab, ghi nhận Tab ID/URL của hai tab. Chạy tìm `Campbell's Chunky Soup` ở trang Multi-Source Search.
3. Đối chiếu sau quét: hai tab gốc vẫn ở homepage, không Reload, không mở tab phụ. Kết quả nếu có phải giữ đúng Main Price và chỉ số từ card.
4. Thử khi một nguồn chưa có tab: thông báo thiếu tab; khi website trả HTTP 403/429, HTML shell hoặc CAPTCHA: báo lỗi, không có kết quả giả và không mở tab.
5. Dùng Dừng khi đang tải, xác nhận trạng thái và tab còn nguyên; so sánh CSV/thứ tự Sort và sản phẩm đã lưu của phiên trước.
