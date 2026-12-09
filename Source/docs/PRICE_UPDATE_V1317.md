# Cập nhật Base Price trong Inactive — v1.3.17

## Phạm vi

Phát triển trên full source v1.3.16. Chức năng Cập nhật giá dùng bảng Seller hiện có; phần tính Base ở Thư viện và Bảng tính giá giữ nguyên. Chức năng mới ghi Base Price trên Products / Inactive sau khi người dùng xem bảng đối chiếu, chọn dòng và bấm Gửi cập nhật giá. Chức năng này không tự tạo chương trình promotion.

## Dữ liệu đối chiếu

1. Quét đầy đủ Inactive của đúng Mall đang mở, lấy Seller Goods ID, SKU ID, tiêu đề và Base đang có.
2. Tìm duy nhất một listingHistory của Mall + targetGoodsId. Chỉ dùng receipt Initial Listing đã xác nhận; dữ liệu legacy chưa được xác minh bị chặn.
3. Tìm sourceKey trong Thư viện. Dùng submittedTitle để đối chiếu thêm tên Seller, còn quan hệ nguồn/đích dựa trên ID.
4. Gọi basePriceForLibraryProduct: giữ giá nhập tay nếu có, còn lại tính theo cấu hình đối thủ đã lưu. Không áp thêm 15%.
5. Chốt giá vào bản xem trước; khi bắt đầu kiểm tra lại nguồn/cấu hình và tuổi dữ liệu tối đa 15 phút. Sau Start, các giá đã chốt không thay đổi giữa lượt chạy.

Sản phẩm thiếu nguồn, không có giá, liên kết trùng/sai/legacy, sai trạng thái Seller hoặc nhiều SKU được giữ trong bảng kèm lý do. Mỗi Goods ID có nhiều SKU hiện chưa tự chạy vì popup Temu nói thay đổi có thể áp dụng cho các SKU cùng màu; chưa có bằng chứng cấu trúc nhóm màu để suy đoán phạm vi.

## Luồng trên Seller

- Tìm đúng Goods ID/SKU trong Inactive, kiểm tra Base hiện tại và trạng thái tích xanh trước khi mở form.
- Chỉ bấm bút trong ô Base Price của dòng đó. Các bút số lượng/vận chuyển không tham gia.
- Form Edit base price phải đúng tên sản phẩm, giá cũ và ô New base price. Nhập số tiền USD đúng hai chữ số thập phân.
- Lưu checkpoint Submit trước khi bấm Submit. Nếu popup Confirm price adjustment xuất hiện, kiểm tra Goods ID, SKU và giá cũ/mới rồi lưu checkpoint Confirm trước khi bấm Confirm.
- Popup xử lý phải khớp tên và số tiền, đồng thời thuộc form do đúng lượt chạy mở. Chỉ thấy popup đóng hoặc toast chung không được coi là thành công.
- Lưu receipt chứa Mall/Goods/SKU/giá cũ/giá mới/thời gian/bằng chứng trước khi bấm OK. Trạng thái là Đã gửi giá · Chờ Temu xử lý.

Trong HTML người dùng cung cấp, Temu cũng thông báo các đề nghị giá khác của sản phẩm sẽ bị mất hiệu lực khi đặt Base mới. Giao diện Gửi cập nhật giá hiển thị lưu ý này để người dùng biết phạm vi thao tác.

## Tiến độ và khôi phục

Hàng đợi giá lưu riêng trong chrome.storage.local, khóa topSalesManagerPriceUpdateStateV1; không đổi schema IndexedDB hoặc completionHistory của Initial Listing. Tab Seller lưu journal ngắn hạn của đúng form trong sessionStorage để liên kết các popup với lượt chạy.

- Tạm dừng: chờ thao tác đang diễn ra trả kết quả rồi dừng ở checkpoint trước bước tiếp theo.
- Tiếp tục: tiếp tục đúng mục/bước đã lưu, xác minh lại Mall và tab.
- Thử lại bước an toàn: dành cho lỗi trước ghi hoặc bước đóng OK đã có receipt; không gửi lại yêu cầu chưa rõ kết quả.
- Kiểm tra kết quả: chỉ đọc popup đúng lượt chạy hoặc giá đã hiển thị đúng Goods/SKU. Không tự bấm Submit/Confirm. Nếu tìm được popup Confirm chưa bấm, Tiếp tục có thể hoàn tất Confirm đã xác minh.
- Xóa hàng đợi: giữ receipts; hủy đúng form đã chuẩn bị nhưng chưa Submit bằng Cancel. Không xóa yêu cầu chưa rõ kết quả hoặc bỏ bước OK còn chưa hoàn tất.
- Khi worker/extension được tải lại giữa lượt, phục hồi ở trạng thái Tạm dừng; không tự tiếp tục ghi. Bản xem trước/tiến độ thuộc Mall khác không được áp sang shop hiện tại.

Nếu giá đã gửi còn đang xử lý, quét lại vẫn hiển thị trạng thái chờ. Chỉ khi quan sát đúng giá mới và tích xanh mới coi yêu cầu trước đã có hiệu lực để lập lần thay giá tiếp theo. Các trường hợp Temu từ chối hoặc thay đổi ngoài extension cần đối chiếu thực tế; không tự xóa lịch sử để gửi lại.

## Mã nguồn chính

- src/seller/price-update-types.ts: contract, plan, checkpoint và receipt.
- src/seller/price-update-plan.ts: nối lịch sử nguồn/đích, kiểm tra điều kiện và chốt giá.
- src/background/price-update-engine.ts: thứ tự thao tác, persistence, pause/recovery.
- src/background/price-update-service.ts: nối Chrome Storage, Mall, nguồn giá và gateway hiện có.
- src/content/price-editor.ts: DOM của bút giá và các popup.
- src/dashboard/price-update-ui.ts và src/dashboard/index.ts: bảng đối chiếu và điều khiển.

## Kiểm chứng

HTML dòng Inactive lấy từ Pasted text(9).txt. Fixtures popup dựa trên HTML Edit/Processing và screenshot Confirm người dùng cung cấp. Kiểm thử jsdom xác minh DOM, các cú click, số tiền, nhận diện popup và checkpoint; jsdom không mô phỏng layout hoặc backend Temu. Kết quả đầy đủ ghi trong RELEASE_VERIFICATION.md.

Chưa chạy cập nhật giá trên tài khoản Seller thật. Khi cập nhật extension, Refresh tab Seller Products để nạp đúng adapter trước khi chạy. Các thay đổi markup hoặc phản hồi khác mẫu sẽ dừng với lý do để kiểm tra.
