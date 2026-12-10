> Hieu luc v1.3.26: Day la tai lieu cai dat lich su. Xem README.md de biet cac chuc nang hien tai (khong con Chinh sua danh muc va Cap nhat ton kho).

# Hướng dẫn nâng cấp Temu Listing Manager v1.3.17

## Cập nhật giá Inactive

1. Cập nhật extension vào **cùng thư mục Load unpacked**, bấm Reload rồi làm mới Dashboard và tab Seller Products để nạp adapter 1.3.17.
2. Kiểm tra đúng shop/Mall ID, bấm **Cập nhật giá**. Bảng tải Inactive và nối từng dòng với nguồn đã Submit.
3. Xem **Base lúc quét → Base đề xuất** và lý do các dòng bị chặn. Các dòng đủ điều kiện được chọn sẵn; có thể bỏ chọn và chạy một mục đầu tiên để đối chiếu trên Seller.
4. Bấm **Gửi cập nhật giá (N)**. Extension thực hiện bút giá → nhập Base → Submit → Confirm nếu có → kiểm tra kết quả → OK.
5. Dòng **Đã gửi giá · Chờ Temu xử lý** nghĩa là Temu đã nhận yêu cầu; thời điểm giá có hiệu lực phụ thuộc Temu. Không gửi lại yêu cầu đang chờ.
6. Nếu báo **Chưa rõ kết quả**, dùng **Kiểm tra kết quả**. Chỉ Tiếp tục khi đã có bằng chứng; không xóa checkpoint để ép Submit lại.

Lượt này hỗ trợ tự chạy cho **mỗi Goods ID có một SKU**. Nhiều SKU chưa rõ nhóm màu, nguồn thiếu hoặc liên kết chưa được xác minh sẽ hiển thị lý do và không được chọn. Xem thêm `docs/PRICE_UPDATE_V1317.md`.

## Bảng tính giá đã có

**Thiết lập sau cập nhật:** mở **Bảng tính giá → Điều chỉnh giá theo đối thủ**. Nếu chưa có thiết lập, mặc định đã là **promotion shop mình 15%**, **phí dự kiến $3**, **chênh lệch $0**. Nếu đã lưu cấu hình trước đây, extension giữ cấu hình đó; để chuyển về các giá trị này, bấm **Mặc định: phí $3 · promo 15%**, rồi **Lưu & áp dụng vào Thư viện**.

**Kiểm tra giá:** nhập giá đối thủ mẫu **$32.85**. Với phí $3/promotion 15%/chênh lệch $0, preview lần lượt là **Base $35.12 → Sau promotion $29.85 → Giá khách thấy dự kiến $32.85**. Mức promotion ở đây là của shop mình, không phải suy đoán promotion đối thủ. Phí là giả định có thể chỉnh.

**Giá mẫu và cấu hình:** đổi giá mẫu chỉ tính thử; đổi mô hình/phí/chênh lệch/promotion cần bấm Lưu để Thư viện dùng cấu hình mới. Giá nhập tay giữ nguyên; sản phẩm đã lưu không cần quét lại.

1. Xuất **Sao lưu JSON**, hoàn tất hoặc tạm dừng Queue an toàn.
2. Giải nén `temu-listing-manager-v1.3.17-extension.zip` và chép nội dung vào **thư mục extension cũ** đang Load unpacked. Giữ nguyên đường dẫn thư mục đang dùng và không Remove extension.
3. Mở `chrome://extensions` → Reload; làm mới Dashboard và `https://seller.temu.com/products.html`.
4. Tại mục **03 / QUẢN LÝ SELLER**, extension tự đồng bộ tên Shop/Mall ID từ trang Temu; bấm **Đồng bộ shop** khi cần cập nhật ngay.
5. **Có thể mở nhiều tab Seller Products** cùng shop, không phải đóng tab dư. Extension giữ tab đang đọc; nếu tab đó đóng, sẽ chọn một tab Seller còn mở, xác minh Mall ID và quét lại từ đầu nếu đang quét danh sách.
6. Xác minh **DATG** (`741070854014183`) và **Fillinus Thov** (`741070854014177`) khi dùng Temu **Switch stores**. Cùng URL/Tab ID không có nghĩa cùng shop; mọi dữ liệu Seller phải gắn với Mall ID thực tế.
7. Bấm **Chỉnh sửa sản phẩm** (nút đầu tiên tại 03 / ĐĂNG BÁN). Nếu chưa có batch, extension quét **toàn bộ Incomplete** và hiển thị mục đủ điều kiện, tìm kiếm và phân trang 25 dòng. Nếu đã có batch đang chạy/tạm dừng, extension mở lại dữ liệu đã lưu để bảo toàn checkpoint. Bấm nút này **không tự Edit hoặc Submit**.
8. **Queue nằm TRÊN bảng sản phẩm:** các nút **Đăng lên shop của tôi / Tạm dừng / Tiếp tục / Thử lại / Kiểm tra kết quả / Xóa hàng đợi**, thanh tiến độ và phần trễ/chẩn đoán xuất hiện ngay dưới bốn nút chức năng, phía trên bộ lọc và danh sách Seller. **Không còn bảng Queue thứ hai phía dưới**. Chọn nguồn tại **02 / LỰA CHỌN**, quay lại nút **Chỉnh sửa sản phẩm** rồi bấm **Đăng lên shop của tôi** và xác nhận. Khi batch Running/Ready/Paused, mở nút này để xem checkpoint cũ, không tự quét lại.
9. **Theo dõi trực tiếp từng mục:** tại dòng Goods ID tương ứng trong bảng Seller, kiểm tra nguồn đã phân công, trạng thái Queue, bước xử lý và lỗi. Không gán nhầm một nguồn Pending chưa có Goods ID cho mục Seller chỉ vì cùng thứ tự. Có thể tìm Goods ID hoặc chuyển trang trong bảng để xem mục cụ thể.
10. Nếu Dashboard reload giữa batch mà snapshot Seller đã hết hạn/mất, bảng sẽ hiển thị target từ checkpoint (kèm thông báo dữ liệu từ checkpoint); vẫn cần xác minh shop và trạng thái Seller trước khi tiếp tục.
11. Chạy thử **Chỉnh sửa danh mục** (chỉ đọc Incomplete), **Cập nhật giá** và **Cập nhật tồn kho** (chỉ đọc Inactive) rồi đối chiếu Goods ID/SKU ID/số dòng với Temu.



## Quét ngầm Amazon/Walmart v1.3.8 — Không tải lại tab

- Đồng bộ Amazon/Walmart trang chủ, sau đó nhập từ khóa. Kết quả Search được tải bằng `fetch` cùng nguồn trong tab đã mở; URL và giao diện tab giữ nguyên.
- Nếu Amazon còn trả HTTP 503 thì đó là hạn chế truy cập Search của website; không có đảm bảo từ bên extension. Không dùng cách vượt xác minh.
- Không tự mở tab, chuyển URL hay reload. Không thay đổi Seller/Temu hoặc dữ liệu đã lưu. Xem `docs/SYNCED_TAB_SEARCH_V138.md`.

## Lịch sử v1.3.7 — HTML fetch từ trang extension

1. Mở tab `https://www.amazon.com/` và `https://www.walmart.com/` thông thường, **không cần tìm kiếm thủ công**. Tại Dashboard → `01 / NGHIÊN CỨU` → **Mở Multi-Source Search**.
2. Bấm **Đồng bộ tab**: hai nguồn hiển thị `Đã đồng bộ`. Chức năng chỉ kiểm tra những tab đã mở, **không chuyển URL hoặc Reload**. Không cần tab phụ.
3. Nhập từ khóa, chọn nguồn đang mở rồi bấm **Quét sản phẩm**, chấp thuận cấp quyền Amazon/Walmart khi Chrome hỏi. Extension gửi HTTP `GET` đến `/s?k=...` và `/search?q=...` **từ trang Multi-Source Research**, tải/đọc HTML nền bằng adapter cũ.
4. Nếu trang trả về Product Card hợp lệ, kết quả được hiển thị và lưu vào Chrome Storage như trước. Nếu website chặn (403/429/503/CAPTCHA), trả trang shell cần JavaScript, redirect tới đăng nhập hoặc không có Main Price, **báo lỗi theo nguồn và không tự mở tab phụ**. Kết quả cũ vẫn lưu; bạn có thể thử lại khi website cho phép.
5. Bấm **Dừng** để hủy các yêu cầu mạng đang chạy. **Giữ trang Multi-Source Search mở** trong thời gian quét (không phải tác vụ nền chạy sau khi đóng trang Research). Các tab Amazon/Walmart giữ nguyên từ đầu đến cuối.
6. Do yêu cầu HTTPS nền độc lập với tab (`credentials:'omit'`), giá/tồn kho/danh sách có thể khác những gì tài khoản/vị trí đang hiển thị trong tab Amazon/Walmart. Không tự vượt CAPTCHA hoặc giới hạn truy cập.

## Menu sắp xếp chung dạng gọn v1.3.6

- Mở `01 / NGHIÊN CỨU` → **Mở Multi-Source Search**. Phía bên phải tiêu đề "Kết quả sản phẩm nguồn" có một menu **Sắp xếp: Thứ tự tìm kiếm** (bên cạnh bộ chọn nguồn và nút Xuất CSV).
- Chọn `Giá: thấp → cao` / `Giá: cao → thấp`, `Ratings: nhiều → ít` / `Ratings: ít → nhiều`: cả hai nguồn áp dụng cùng tiêu chí, nhưng vẫn nhóm Amazon rồi Walmart khi xem Tất cả.
- Chọn `Bought/tháng` hai chiều: chỉ Amazon đổi thứ tự; Walmart giữ thứ tự Search vì không có số lượt mua/tháng. Ratings = lượt đánh giá, không phải số sao.
- Chọn **Sắp xếp: Thứ tự tìm kiếm** để trở về thứ tự Search gốc; **Xuất CSV** sử dụng thứ tự đang nhìn thấy. Không xóa hoặc sửa dữ liệu đã lưu; không phải quét lại chỉ vì đổi menu.

## Lịch sử sử dụng v1.3.0 (luồng tab Search cũ, không áp dụng từ v1.3.7)

1. Giữ nguyên extension đang `Load unpacked`, chép đè file bản mới vào **cùng thư mục**, Reload từ `chrome://extensions`, Refresh Dashboard.
2. Tại mục `01 / NGHIÊN CỨU`, bấm **Mở Multi-Source Search**. Chức năng quét Temu vẫn ở panel ban đầu, không cần xóa hoặc quét lại.
3. Nhập từ khóa ví dụ `Campbell's Chunky Soup`. Chọn Amazon và/hoặc Walmart. Instacart là `Coming Soon`.
4. Bấm **Quét sản phẩm** và cho phép Chrome truy cập domain tương ứng khi được hỏi. Nút **Đồng bộ tab** chỉ phát hiện tab; không quét và không làm thay đổi tab khác.
5. Scanner tạo hoặc sử dụng tab Search, đọc card đầu trang và hiển thị Title, ảnh, Main Price, Product ID, link. Kết quả lưu dưới một khóa Chrome Storage riêng; **02 / THƯ VIỆN TEMU và Seller không thay đổi**.
6. Nếu chỉ một sàn lỗi, thử quét lại sàn đó bằng cách bỏ tích sàn đã thành công. Nếu có CAPTCHA hoặc yêu cầu đăng nhập, xử lý thủ công trực tiếp tại website rồi thử lại; không bypass các cơ chế này.
7. **Xuất CSV** tải danh sách hiện tại; **Xóa kết quả** chỉ xóa dữ liệu Source Research, không xóa sản phẩm Temu, Shop, Queue hay lịch sử Submit.

Giới hạn: bản này đọc sản phẩm trên trang Search đầu tiên; không tự phân trang, không mở trang chi tiết, chưa tính giá Cost hoặc tạo Listing từ kết quả nguồn.

## Điều kiện an toàn

- Nếu không có tab `products.html` hợp lệ hoặc Mall ID chưa ổn định, các thao tác Seller bị khóa đến khi nhận diện được.
- Nếu tab đang quét đóng, chỉ dùng tab dự phòng có **cùng Mall ID**, không ghép kết quả dở dang. Nếu không có tab phù hợp, dừng và báo lỗi.
- Batch Initial Listing đã bắt đầu luôn khóa theo Mall ID cũ, không tự chuyển shop khi Temu Switch stores; hệ thống xác minh lại Mall trước mỗi bước.
- Nếu Submit chưa xác nhận, **không nhấn lại Submit**; dùng **Kiểm tra kết quả** sau khi về đúng shop.
- Product Library, lịch sử Submitted, thông số Pricing và IndexedDB được giữ nguyên, không reset dữ liệu.

## Việt hóa

Dashboard, bộ quét, trạng thái hàng đợi, menu/bộ lọc, cảnh báo và Bảng tính giá hiển thị bằng tiếng Việt. Tên sản phẩm, tên shop, các mã trạng thái Temu (`Incomplete`, `Inactive`) và các định danh kỹ thuật vẫn ở dạng gốc để tránh sai logic.

## Giới hạn

Bản v1.3.17 có luồng cập nhật Base Price trong Inactive cho các dòng một SKU đã đối chiếu đúng nguồn/đích. Danh mục và Tồn kho vẫn chỉ đọc. Các mục nhiều SKU, mapping thiếu hoặc kết quả gửi chưa rõ sẽ dừng với lý do; không tự ghép theo tên hoặc gửi lại yêu cầu chưa xác minh.

## Nếu bạn vừa xóa IndexedDB của extension

1. Không xóa database lần nữa. Đóng tab shop quét và Dashboard cũ, Reload extension từ `chrome://extensions`, mở lại Dashboard và trang đối thủ.
2. Cài v1.3.8 bằng cách **chép đè vào thư mục đang Load unpacked**, Reload và Refresh. Không gỡ extension (có thể làm mất `chrome.storage.local`, gồm Queue checkpoint).
3. Vào `01 / NGHIÊN CỨU`, quét lại shop đối thủ. Cơ chế mới sẽ thử mở lại kết nối IndexedDB nếu phát hiện handle cũ không còn hợp lệ. Vào `02 / LỰA CHỌN` kiểm tra số item và shop.
4. Nếu lỗi lại, đọc mã `DATABASE_*` và chi tiết ở trạng thái quét hoặc popup bộ quét; không khắc phục bằng cách xóa thêm dữ liệu.
5. **Cảnh báo:** xóa IndexedDB sẽ xóa cả `listingHistory` đã lưu trong đó. Khôi phục kết nối mới không thể khôi phục lịch sử từ database cũ. Một số Submit receipts có thể vẫn còn ở `chrome.storage.local`; kiểm tra lịch sử/chống trùng trước khi thực hiện Initial Listing mới. Bản hiện tại chỉ có **xuất Backup JSON**, chưa có thao tác Import Backup tự động.

## Kiểm tra Giá đối thủ sau quét shop (v1.2.9)

1. Reload Chrome extension và refresh lại **tab shop đối thủ** (đây là tab `www.temu.com`, không phải `seller.temu.com`). Đảm bảo đang xem trang Items và các mức giá USD của từng card đã hiển thị.
2. Trên Dashboard chọn đúng tab đối thủ, bấm **Quét tất cả**. Sau khi hoàn tất, kiểm tra thông báo `Giá đối thủ: N/M sản phẩm` trên Overlay và trạng thái Dashboard. Nếu `N<M`, đối chiếu lại những sản phẩm thiếu giá; có thể Temu chưa render xong hoặc đã thay markup.
3. Mở **02 / LỰA CHỌN** và kiểm tra cột **Giá đối thủ** cùng **Giá Base đề xuất**. Ví dụ từ ảnh người dùng: card giá `$17.82`, `$26.10`, `$44.94` phải được đối chiếu theo đúng Goods ID (không dựa theo thứ tự nếu bộ lọc thay đổi).
4. Extension chỉ dùng giá hiển thị có đủ bằng chứng từ card, không thay bằng giá market/giá gạch ngang. Giá Base là ước tính, không phải giá nhập hay lợi nhuận đã xác minh.
5. **Không cần xóa IndexedDB** để sửa giá. Quét lại shop cùng Mall ID sẽ cập nhật kết quả mà vẫn giữ giá Base thủ công và lịch sử Submitted hiện có. Dữ liệu Teebiz cũ không còn được extension sử dụng.

## Kiểm tra độ trễ và phiên bản v1.2.12

- Đảm bảo mở **Temu Listing Manager** (không phải extension khác tên **Temu Sync Data 1.8.9**). Kiểm tra Manifest hoặc số `v1.2.12` trên Dashboard.
- Sau khi Reload, khi Queue đang trống/Chưa chạy, hai ô `Thiết lập độ trễ & chẩn đoán` hiển thị lần lượt **3** và **5** giây, kể cả nếu Chrome từng lưu mặc định cũ 5/10.
- Nếu Queue đang chạy/tạm dừng, hai ô tiếp tục hiển thị cấu hình đã lưu của batch. Chỉ thay đổi khi an toàn, không xóa dữ liệu IndexedDB hoặc Queue để ép mặc định.
- Nếu đã tùy chỉnh thông số, bấm **Lưu độ trễ**; các giá trị tùy chỉnh được giữ cho lần sau.
