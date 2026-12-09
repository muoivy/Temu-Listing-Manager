# Multi-Source Search v1.3.8 — tìm kiếm cùng nguồn trong tab đã đồng bộ

## Mục tiêu

- Mở `https://www.amazon.com/` và `https://www.walmart.com/` ở Chrome, bấm **Đồng bộ tab** trong Multi-Source Search.
- Nhập từ khóa và bấm **Quét sản phẩm**: extension chạy `fetch()` **cùng origin** từ ngữ cảnh tab đó bằng `chrome.scripting.executeScript` trong `ISOLATED` world.
- **Không** `tabs.create`, `tabs.update`, `tabs.reload` hoặc sửa DOM; tab chủ vẫn giữ URL/trạng thái hiển thị. Chrome phải giữ tab và trang Research mở đến khi quét xong.

## Vì sao đổi từ v1.3.7?

- v1.3.7 gửi `fetch` từ `chrome-extension://` với `credentials:'omit'`; một số trang Search, đặc biệt Amazon, trả HTTP 503 dù tab người dùng đang đăng nhập/mở bình thường.
- v1.3.8 sử dụng một `fetch` same-origin trong tab đã đồng bộ (`credentials:'same-origin'`): hành vi yêu cầu chịu quy tắc CORS của website và có thể dùng session cookie của chính website nếu trình duyệt cho phép. Extension **không đọc/ghi/thu thập cookie hoặc token**.
- Đây chỉ là một hướng truy cập khác được kiểm soát, **không đảm bảo Amazon hết 503**. Nếu website vẫn trả 401/403/429/503, chuyển hướng sang login/captcha, chỉ trả JS shell hoặc HTML không có Price, extension báo lỗi và giữ snapshot cũ. Không tự mở tab dự phòng hoặc vượt bước xác minh.

## Luồng an toàn

1. Người dùng cấp host permission Amazon/Walmart khi Chrome hỏi.
2. Trước khi inject, xác nhận Tab ID còn tồn tại và URL thuộc đúng nguồn.
3. Trong hàm đã inject, xác nhận `location.origin` trùng domain nguồn và URL Search chỉ truy cập origin đó. **Không** dùng URL tùy ý từ trang làm đích fetch.
4. GET Search same-origin, có timeout và giới hạn HTML **16 MB**, không truyền body lỗi HTTP và không chuyển dữ liệu sang website khác.
5. Chuyển HTML tạm về Research page, kiểm tra URL Search/keyword/MIME/challenge, phân tích DOM bằng **Amazon/Walmart Adapter hiện có**. Không đưa HTML, cookie hay token vào Storage; chỉ lưu các trường sản phẩm đã chuẩn hóa.
6. Khi bấm **Dừng**, gửi lệnh abort tới chính tab đó qua một lần executeScript độc lập, đồng thời không chấp nhận response cũ.

## Tính năng giữ nguyên

- Amazon: giá chính, ratings, bought/tháng, bỏ Fresh/Currently unavailable.
- Walmart: giá Now/current, ratings, không lấy Was/Unit Price.
- Cùng Storage key `temuSourceSearchSnapshotsV1`, sort chung, CSV và link Title.
- Temu Collector, Seller Queue/Submit, Product Library, Pricing, Teebiz và IndexedDB không thay đổi.

## Kiểm tra trên Chrome thật

1. Reload Temu Listing Manager **v1.3.8**, Refresh Dashboard và Multi-Source Research.
2. Mở Amazon và Walmart trang chủ, đồng bộ tab, tìm `soup`.
3. Xác nhận URL của hai tab không đổi; bảng kết quả hiển thị giá hợp lệ hoặc lỗi rõ ràng theo nguồn.
4. Khi Amazon tiếp tục báo HTTP 503, đó là giới hạn quyền truy cập/Search server trong phiên đang dùng; không cố vượt CAPTCHA. Có thể tạm quét Walmart hoặc chuyển sang chế độ xem trang Search thủ công ở một bản khác nếu người dùng chấp nhận.
5. Không xóa IndexedDB, Chrome Storage hoặc Queue checkpoint để khắc phục lỗi website.

**Chưa kiểm thử trực tiếp trên tài khoản Amazon/Walmart của người dùng**. Các test hiện có là DOM fixture và mô phỏng API Chrome, không thể bảo đảm website thực tế cho phép same-origin Search fetch.
