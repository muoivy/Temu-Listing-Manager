# v1.3.12 — Quản lý Source Research theo từ khóa

## Giao diện

- Source Research chỉ hiển thị: Trang bắt đầu (1), Số trang (3), Bước trang (1). Dãy trang 1,2,3 từ ví dụ mặc định; 2/3/2 → 2,4,6.
- Không có ô Trang tối đa. `MAX_RESEARCH_PAGE=60` là giới hạn kỹ thuật nội bộ; nếu dãy trang vượt 60, báo lỗi và không bắt đầu quét. Không quét lặng lẽ một phần cấu hình.
- `Từ khóa trong DB` chứa các keyword đã lưu theo thời gian cập nhật (mới nhất trước) và tổng sản phẩm Amazon/Walmart. `Fetch từ DB` chỉ đọc IndexedDB và hiển thị bảng, không liên hệ website.
- `Xóa từ khóa` yêu cầu xác nhận; chỉ xóa đúng một record. Không xóa DB Temu, SKU, Seller hay source keyword khác.

## Storage

- Database độc lập: `temu-source-keyword-research-v1`, version 1, object store `keywords`, keyPath `key`.
- Mỗi record: `key` (trim + gộp khoảng trắng + lower-case), `keyword`, `createdAt`, `updatedAt`, `snapshots.amazon`, `snapshots.walmart`, `paging` (startPage/pageCount/pageStep).
- Tất cả insert/update snapshot thực hiện trong một transaction `readwrite` để không bị mất dữ liệu khi Amazon/Walmart quét song song.
- Checkpoint được commit sau **mỗi trang** hợp lệ. Lỗi HTTP 503, sai trang, hết thời gian, CAPTCHA, hoặc người dùng bấm Dừng không xóa các trang đã commit.
- Chỉ dùng `chrome.storage.local` cho lastSelectedKeyword và migration v1.3.11. Product Library Temu sử dụng DB khác, không bị đổi version, name, object stores.

## Chuyển dữ liệu cũ

- Khi trang Source Research mở lần đầu, nếu có `temuSourceSearchSnapshotsV1` (`schema:1`), migrate từng nguồn theo chính `snapshot.keyword` (có thể khác `lastKeyword`).
- Không overwrite snapshot đã có trong IndexedDB mới, tránh làm mất lần quét mới hơn.
- Chỉ xóa key cũ từ Chrome Storage sau khi mọi transaction migration đã commit thành công; thất bại giữ nguyên bản cũ để thử lại.
- Cấu hình cũ `maxPage` bị bỏ; ba trường còn lại vẫn được giữ khi hợp lệ, không hợp lệ sẽ dùng mặc định 1/3/1.

## Lưu ý

- Keyword Fetch chỉ đọc dữ liệu đã thu thập, không cập nhật giá theo thời gian thực. Muốn giá mới, nhập keyword và quét lại.
- Mỗi nguồn tối đa 5000 sản phẩm/keyword theo giới hạn an toàn từ v1.3.11; lỗi dung lượng database sẽ được báo, không tự xóa dữ liệu cũ.
- Nút quét vẫn yêu cầu tab Amazon/Walmart đã đồng bộ và quyền website. Fetch từ DB **không** cần đồng bộ tab.
- Quét mới cùng keyword dùng lại snapshot cũ cho đến khi có trang mới hợp lệ; nó không chạm đến record của các keyword khác.
- Công cụ không bypass CAPTCHA, xác minh hoặc các hạn chế truy cập của website.
