# v1.3.11 — Source Research: quét nhiều trang Search

## Phạm vi

Chỉ tác động workspace `01 / NGHIÊN CỨU NGUỒN HÀNG → Multi-Source Search`.
Không thay đổi Seller Queue/Submit, Temu Collector, Teebiz, Pricing hoặc IndexedDB.
Không tạo/điều hướng/Reload tab Amazon/Walmart; các lệnh HTTP Search chạy cùng nguồn
trong tab đã đồng bộ qua `chrome.scripting.executeScript` (ISOLATED world).

## Thiết lập trang

| Ô nhập | Mặc định | Ý nghĩa |
|---|---:|---|
| Trang bắt đầu | 1 | Trang Search đầu tiên được yêu cầu |
| Số trang | 3 | Số yêu cầu trang tối đa trong mỗi nguồn |
| Bước trang | 1 | Khoảng cách giữa hai trang cần quét |
| Trang tối đa | 60 | Giới hạn số trang được phép yêu cầu (không phải số trang website bảo đảm có) |

Ví dụ: **Bắt đầu 5, Số trang 3, Bước 2, Tối đa 10** → các trang **5, 7, 9**.
Nếu bước tiếp theo vượt trang tối đa, chỉ quét các trang còn hợp lệ.
Tất cả giá trị phải là số nguyên 1–60 và Trang bắt đầu không được lớn hơn Trang tối đa.

## URL Search và đối chiếu phản hồi

- Amazon: `https://www.amazon.com/s?k=<encoded-keyword>&page=N` với N > 1.
- Walmart: `https://www.walmart.com/search?q=<encoded-keyword>&page=N` với N > 1.
- Trang 1 không cần tham số `page` nhằm giữ tương thích với v1.3.10.
- Kiểm tra phản hồi vẫn từ đúng origin, đúng endpoint, đúng từ khóa và **đúng trang yêu cầu**.
  Nếu trang web trả trang 1 cho yêu cầu trang N hoặc redirect sang trang khác, không ghép dữ liệu đó.
- Nếu trang mới chỉ chứa các Product ID đã gặp và không có sản phẩm mới, báo lỗi
  có thể website đang trả lại trang cũ. Không ghi nhận như một trang thành công.

## Dữ liệu, checkpoint và hủy

- Amazon và Walmart chạy độc lập; trong mỗi nguồn quét tuần tự trang theo kế hoạch.
- Mỗi trang đi qua các adapter hiện có: Main Price, Ratings, Bought/tháng (Amazon),
  loại Amazon Fresh và Currently unavailable, bỏ dữ liệu thiếu Product Card/giá.
- Gộp sản phẩm theo Product ID **trong cùng một nguồn**; giữ vị trí đầu tiên.
  Nếu item cũ thiếu giá và một trang sau có giá chính xác, có thể bổ sung giá.
- Mỗi trang hoàn tất lưu checkpoint vào khóa **đã có** `temuSourceSearchSnapshotsV1`
  trong `chrome.storage.local`. Metadata `completedPages`, `requestedPages`, `complete`,
  `searchPage`, `pageRank` là tùy chọn để đọc được snapshots v1.3.10.
- Khi Stop hay một trang thất bại, các trang đã lưu vẫn còn; không tự tiếp tục,
  không báo đã quét hết trang. Bấm Quét lại sẽ thực hiện từ kế hoạch đã nhập.
- Giới hạn an toàn 5.000 sản phẩm/nguồn (thay vì im lặng cắt dữ liệu). Nếu đạt giới hạn,
  dừng nguồn với lỗi và giữ checkpoint trước đó.
- Khoảng nghỉ khoảng 1,1 giây giữa hai lần yêu cầu trên cùng nguồn, có thể hủy bằng Stop.
- Trạng thái riêng mỗi nguồn thể hiện trang hiện tại, số trang đã hoàn thành, tổng sản phẩm và lỗi.
- CSV giữ các cột cũ, thêm **Search Page** và **Page Rank** ở cuối.

## Giới hạn

Amazon và Walmart vẫn có thể trả HTTP 401/403/429/503, CAPTCHA, trang rỗng hoặc
một trang bị cắt về kết quả cũ. Các trường hợp này được báo lỗi, không vượt xác minh.
Trang tối đa 60 là **giới hạn yêu cầu trong extension**, không bảo đảm website có 60 trang.
Cần giữ workspace Research mở trong quá trình quét; chưa kiểm thử end-to-end trên
các phiên Amazon/Walmart thực tế của người dùng.

## Kiểm thử

- `tests/source-research-pagination.test.mjs`: kế hoạch trang, URL, validate, gộp/khử trùng, cap.
- `tests/source-research-flow.test.mjs`: chạy bundle thực với Chrome/DOM giả lập,
  3 trang/2 nguồn, Stop giữ checkpoint, Amazon HTTP 503 trang 2 không chặn Walmart,
  và snapshot schema v1.3.10 vẫn đọc được.
- `npm run verify`: test + build + MV3 release check.
