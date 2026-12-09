# Chỉnh sửa sản phẩm · Inactive (v1.3.24)

- Chế độ thứ hai dùng chung **một** queue Editor và lịch sử Submit của Incomplete.
- Quét Inactive bằng Seller Operations reader: yêu cầu đúng tab/mall, trang và ID hợp lệ, không lọc substatus hay tích xanh Base.
- Bản quét lưu `view=Inactive`; batch lưu `targetView=Inactive`, dùng khi resume/reload.
- Mỗi Goods ID chỉ được đặt vào queue một lần kể cả khi Temu tách nhiều SKU trong bảng.
- Chỉ lưu Submit khi có bằng chứng rõ ràng; vẫn Pause nếu Editor không cho phép thao tác hoặc không có xác nhận. Không tái sử dụng các Goods ID đã hoàn thành.
- Cập nhật giá Inactive là luồng độc lập, không bị thay đổi.

**Thử nghiệm thực tế:** Cần chạy từng sản phẩm trước để xác nhận editor Inactive có cùng 5 tab, no-brand và Submit như editor Incomplete.
