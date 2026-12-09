# Temu Listing Manager — v1.3.24 (Gỡ hoàn toàn Teebiz)

## Thay đổi v1.3.23

- Xóa chức năng Teebiz khỏi toàn bộ đường chạy: buttons, progress, source-link filter/column, background commands, lookup worker/parser, recovery/alarm, script build và quyền truy cập chuyên dụng.
- **Multi-Source Search (Amazon/Walmart) vẫn hoạt động**, tách biệt khỏi Teebiz cũ. Link sản phẩm Temu và liên kết Seller ID vẫn giữ nguyên.
- Giữ nguyên IndexedDB, lịch sử Submit theo Mall, hàng đợi Listing/Price, giá Base nhập tay, công thức đề xuất và các sản phẩm đã quét. Không xóa dữ liệu Chrome trong quá trình nâng cấp.
- Dữ liệu metadata Teebiz **cũ** có thể còn tồn tại trong các bản ghi đã lưu trước đây. Bản mới không dùng, không hiển thị và không ghi thêm metadata đó; không tự động xóa database/historical backup để tránh mất dữ liệu.
- **Cập nhật đúng thư mục extension cũ:** xóa riêng file `teebiz.js` nếu vẫn còn, chép đè các file từ gói extension mới, rồi Reload ở `chrome://extensions` và làm mới Dashboard/Seller.
- Không tạo bản extension mới từ đường dẫn khác nếu muốn duy trì Chrome extension ID và IndexedDB cũ.

---

# Temu Listing Manager — v1.3.22 (Nhận diện Incomplete không có tích xanh)

Tiếp nối **full source v1.3.18**, giữ các tính năng Source Research của **v1.3.13**. Tại **03 / ĐĂNG BÁN → Chỉnh sửa sản phẩm**, giữ **một bảng Seller Goods ID**; hàng đợi/tiến độ/nút điều khiển nằm phía trên bảng, trạng thái gắn với đúng Goods ID đích.

## Điểm mới v1.3.22 — Nhận diện item Incomplete không có tích xanh

- Khi quét Chỉnh sửa sản phẩm, một dòng `Incomplete / Product to be completed` có thể được chọn nếu Base có giá USD hợp lệ và nút `Edit` khả dụng ở cột Actions của chính dòng đó, ngay cả khi Temu không hiển thị tích xanh.
- Ưu tiên nhánh tích xanh như trước; nhánh không tích xanh lưu dấu hiệu riêng `initialPriceEvidence=edit-action` để giao diện không hiển thị nhầm là đã có tích xanh.
- Vẫn loại `In process`, thiếu giá, giá không hợp lệ, thiếu nút Edit hay Edit bị vô hiệu. Editor vẫn kiểm tra Goods ID/form trước khi sửa và Submit. **Không** thay đổi điều kiện tích xanh của cập nhật giá Inactive.

## Điểm mới v1.3.17 — Cập nhật giá Inactive

- **Cập nhật giá** tải đầy đủ Inactive, nối lịch sử Initial Listing theo **Seller Mall ID + Seller Goods ID → sourceKey**, rồi hiển thị **Base lúc quét → Base đề xuất** ngay trong bảng Seller hiện có. Tên sản phẩm chỉ là bước đối chiếu thêm, không dùng để tự ghép nguồn.
- Chọn các dòng đủ điều kiện và bấm **Gửi cập nhật giá**. Extension tìm đúng bút sửa Base của Goods ID/SKU, nhập giá, bấm **Submit**, xử lý **Confirm price adjustment** khi xuất hiện, kiểm tra popup kết quả và bấm **OK**.
- Giá gửi bằng đúng giá Base được xem trước: giá nhập tay ưu tiên, còn lại dùng chung công thức/cấu hình v1.3.16. Không áp thêm promotion hoặc phí lần nữa. Bản giá quá 15 phút hoặc nguồn/cấu hình đã thay đổi phải tải lại trước khi chạy; giá trong batch đã bắt đầu được giữ cố định.
- Kết quả popup **A new base price you applied is being processed** được ghi là **Đã gửi giá · Chờ Temu xử lý**. Lưu bằng chứng giá trước khi đóng OK; chưa coi đó là Temu đã duyệt hoặc giá đã có hiệu lực.
- Hàng đợi giá riêng có Tạm dừng, Tiếp tục, Thử lại bước an toàn, Kiểm tra kết quả và Xóa hàng đợi. Lưu checkpoint trước Submit/Confirm; nếu mất phản hồi thì giữ trạng thái chưa rõ, không tự gửi lại. Reset giữ lịch sử yêu cầu đã nhận.
- Bản này tự chạy cho **Goods ID có đúng một SKU xác định**. Các sản phẩm nhiều SKU bị chặn với lý do rõ vì popup Temu có thể áp giá cho tất cả SKU cùng màu. Chưa suy đoán nhóm màu hoặc giá từng biến thể từ tên.
- Giữ nguyên bảng tính giá v1.3.16, Initial Listing engine, Source Research, các chức năng còn lại và quyền Chrome. Trạng thái giá lưu bằng khóa riêng; Sao lưu JSON có thêm phần tiến độ/lịch sử cập nhật giá.
- Hướng dẫn vận hành và giới hạn: `docs/PRICE_UPDATE_V1317.md`. Các kiểm thử DOM dùng jsdom với HTML người dùng cung cấp, không truy cập tài khoản Seller thật.

## Lịch sử v1.3.16 — Làm rõ Base, promotion và giá khách thấy

- Trong **Bảng tính giá → Điều chỉnh giá theo đối thủ**, mức promotion là **phần trăm shop mình sẽ chạy**. Giá đối thủ đã quét là mốc giá khách thấy để đặt mục tiêu; không cần suy ra promotion hoặc Base gốc của đối thủ.
- Khi chưa có thiết lập, mặc định dùng **promotion 15%**, **phí cộng thêm dự kiến $3**, **chênh lệch $0**. Công thức chung vẫn là `(Giá đối thủ − phí − chênh lệch) ÷ (1 − promotion của shop mình)`, làm tròn Base lên cent. Chế độ **Không chạy promotion** vẫn được giữ.
- Preview hiển thị đủ **Base cần nhập Seller → Giá sau promotion, chưa phí → Giá khách thấy dự kiến**. Ví dụ **$32.85 → Base $35.12 → sau giảm 15% $29.85 → sau phí ước tính $3: $32.85**.
- Nút **Lưu & áp dụng vào Thư viện** áp dụng cấu hình cho các giá tự tính. Đổi giá ví dụ chỉ để xem thử, không làm cấu hình thành chưa lưu. Nút **Mặc định: phí $3 · promo 15%** đưa biểu mẫu về mặc định; cần bấm Lưu để áp dụng.
- Cấu hình đã lưu trước đây và Base nhập tay được giữ. Muốn chuyển cấu hình cũ sang phí $3/promotion 15%, bấm nút Mặc định rồi Lưu; dữ liệu sản phẩm không cần quét lại.
- Giữ chung một module tính giá cho preview và Thư viện; không thêm lớp tăng/giảm 15% thứ hai. Phí $3 là giả định có thể chỉnh; giá hiển thị là ước tính theo các thông số đã nhập.

## Lịch sử v1.3.15 — Dùng công thức khuyến mãi đã có

- Bỏ hệ số tăng cố định **1,15** đã thêm ở v1.3.14. Cột **Giá Base đề xuất** và preview dùng đúng một công thức chung từ phần **Bảng tính giá → Điều chỉnh giá theo đối thủ**.
- Chọn **Giá Base sau khuyến mãi + phí Temu cộng thêm**, đặt **Mức giảm giá = 15**, **Phí cộng thêm = 3**, **Chênh lệch = 0**, rồi bấm **Lưu thiết lập giá đối thủ**. Công thức là **(Giá đối thủ − 3) ÷ 0,85**, làm tròn lên 2 chữ số. Ví dụ **$32.85 → $35.12** trước promotion; sau giảm 15% còn khoảng **$29.85**; cộng phí ước tính $3 thì giá khách thấy dự kiến khoảng **$32.85**.
- Chế độ **chưa giảm giá** vẫn tính `Giá đối thủ − phí − chênh lệch`; khi chọn chế độ đó, ô Promotion bị khóa và không tham gia phép tính. Mức promotion có thể thay đổi bằng điều khiển hiện có, không cố định trong code.
- Giữ cấu hình đã lưu và các giá nhập thủ công. Không tự chuyển chế độ hoặc đổi 30% đang lưu thành 15%; người dùng chọn và lưu cấu hình muốn áp dụng. Dashboard đang mở tự nhận cấu hình mới qua Chrome Storage; dữ liệu đã quét không cần quét lại.
- Giữ nguyên Source Research, Seller Queue/Upload/Submit, Cost/ROAS, Teebiz, quyền Chrome và database/storage key. Không có luồng tự điền giá vào Seller.

## Lịch sử v1.3.14 — Tăng cố định 15% (đã thay thế trong v1.3.15)

- Tại **02 / LỰA CHỌN → Thư viện sản phẩm**, Giá Base đề xuất tự tính mới bằng **Giá Base tự tính trước đây × 1,15**, tiếp tục làm tròn lên 2 chữ số thập phân. Với thiết lập mặc định: **(Giá đối thủ − 3 USD) × 1,15**. Ví dụ giá đối thủ $26.78 → Base cũ $23.78 → Base mới **$27.35**.
- Áp dụng đúng một lần trong hàm tính dùng chung; mỗi lần tải lại đều tính từ **giá đối thủ gốc**, không cộng dồn lên kết quả đã tăng. Sản phẩm đã lưu tự cập nhật khi mở lại Dashboard, không cần quét lại.
- **Giá Base nhập thủ công được giữ nguyên.** Nút **Tự tính** xóa giá nhập tay và trở về công thức mới. Thiết lập phí/chênh lệch/mô hình khuyến mãi đã lưu vẫn được dùng; không đổi storage key hoặc schema.
- Preview trong **Bảng tính giá → Điều chỉnh giá theo đối thủ** dùng cùng công thức. Bảng Cost/ROAS và luồng Seller Queue/Upload/Submit giữ nguyên; giá đề xuất vẫn chưa tự gửi vào Seller Editor.
- Giữ đầy đủ tính năng v1.3.13: **Tất cả từ khóa**, tự tải khi đổi keyword, CSV đúng keyword từng dòng và bảo vệ lựa chọn khi đổi nhanh. Mã nguồn tương ứng đã có trong `src/source-research/`.
- Đây là phép **tăng 15%** theo yêu cầu. Tăng 15% rồi giảm 15% cho kết quả bằng **97,75%** mức ban đầu trước làm tròn; không phải công thức bù ngược toàn bộ giảm giá.
- Công cụ build được cố định ở **TypeScript 6.0.3**, tương thích API `transpileModule` mà bundler/test hiện tại dùng. Khai báo 7.0.2 của source cũ không cung cấp API này khi import theo cách hiện tại; xem [tài liệu Compiler API của Microsoft](https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API). Dùng `npm ci` với lockfile đi kèm để cài đúng dependency.

## Chức năng v1.3.13 được đồng bộ vào source

- Dropdown **Từ khóa trong DB** tự tải dữ liệu và có **Tất cả từ khóa**; không cần nút Fetch riêng.
- Khi xem nhiều keyword, từng dòng và CSV giữ đúng keyword nguồn; cùng Product ID thuộc hai keyword vẫn được giữ riêng.
- Giữ lựa chọn Tất cả từ khóa khi mở lại; kết quả tải cũ không ghi đè lựa chọn mới khi đổi keyword nhanh. Database, parser và cơ chế quét nhiều trang giữ nguyên.




## Điểm mới v1.3.12 — Database theo từ khóa

- Tại **01 / NGHIÊN CỨU NGUỒN HÀNG → Multi-Source Search**, chỉ còn 3 trường: **Trang bắt đầu, Số trang, Bước trang** (mặc định 1/3/1). Giới hạn an toàn số trang 60 do extension kiểm tra nội bộ; nếu cấu hình vượt quá sẽ báo lỗi trước khi quét.
- **Quét sản phẩm:** mọi từ khóa được lưu độc lập vào IndexedDB `temu-source-keyword-research-v1`, cùng kết quả của từng sàn, số trang đã quét và thời gian cập nhật. Đổi từ khóa KHÔNG xóa các từ khóa trước; quét song song Amazon/Walmart không ghi đè nhau.
- **Từ khóa trong DB:** chọn từ khóa đã lưu → bấm **Fetch từ DB** để tải kết quả về bảng, ngay cả khi chưa đồng bộ Amazon/Walmart. Fetch **không** gửi Search hoặc Reload trang nguồn. Có **Xóa từ khóa** với hộp thoại xác nhận, chỉ xóa record đang chọn.
- Khi cập nhật từ v1.3.11, extension chuyển các snapshot Chrome Storage cũ vào DB mới một lần và bỏ key cũ sau khi commit. Không xóa/đổi Temu Product Library, Seller Queue và IndexedDB gốc.
- Giữ Main Price, Ratings, Bought/tháng, loại Amazon Fresh/Currently unavailable, Sort, CSV, checkpoint sau mỗi trang, nút Stop và cơ chế quét ngầm trong tab đã đồng bộ. Cần **giữ trang Research mở trong lúc quét**.
- Giới hạn quét trang là rào an toàn kỹ thuật, không bảo đảm website thực tế trả đủ dữ liệu. Amazon/Walmart vẫn có thể trả 503 hoặc yêu cầu xác minh; không vượt anti-bot.
- Chi tiết: `docs/SOURCE_KEYWORD_LIBRARY_V1312.md`.

## Điểm mới v1.3.11 — Quét nhiều trang nguồn hàng

- Tại **01 / NGHIÊN CỨU NGUỒN HÀNG → Multi-Source Search**, nhập từ khóa và bốn thiết lập: **Trang bắt đầu = 1**, **Số trang = 3**, **Bước trang = 1**, **Trang tối đa = 60**. Mặc định quét trang 1, 2, 3 cho mỗi nguồn được chọn. Ví dụ 5/3/2/10 → 5, 7, 9.
- Các yêu cầu `page=N` được thực hiện **trong tab Amazon/Walmart đã đồng bộ**, không điều hướng, Reload hay tạo tab mới. Không bắt buộc quét cả hai sàn; lỗi một nguồn không ngắt nguồn còn lại.
- Đọc toàn bộ Product Cards hợp lệ từng trang, giữ nguyên cách lấy Main Price, Ratings, Bought/tháng và loại Amazon Fresh/Currently unavailable. Gộp kết quả theo Product ID duy nhất, giữ thứ tự quét và ghi số trang trong dòng sản phẩm/CSV.
- Sau mỗi trang, lưu checkpoint vào Chrome Storage cũ. Khi **Dừng** hoặc website lỗi ở trang sau, các trang đã quét vẫn còn, trạng thái hiển thị **chưa hoàn tất**. Giữ dữ liệu v1.3.10, không tạo IndexedDB/schema mới, không ảnh hưởng Seller Queue và phần Temu cũ.
- Trang tối đa 60 là giới hạn **yêu cầu**, không bảo đảm website có 60 trang. Amazon/Walmart vẫn có thể trả HTTP 503, CAPTCHA hoặc HTML không có kết quả. Không vượt hạn chế truy cập.
- Chi tiết cơ chế và test: `docs/PAGINATED_SOURCE_RESEARCH_V1311.md`.

## Điểm mới v1.3.10 — HTML Parser an toàn, không báo lỗi CSP inline handlers

- Sửa lỗi DevTools `Executing inline event handler violates Content Security Policy` tại `source-research.js` / `parseHtml` khi HTML Search chứa script và inline `onload`/`onerror`.
- HTML Amazon/Walmart được loại markup có thể thực thi và tài nguyên nhúng **trước** `DOMParser` trong trang nghiên cứu, thay vì parse HTML thô rồi mới làm sạch. Giữ `data-*`, text, ảnh và cấu trúc Product Card dùng để lấy dữ liệu.
- `img.src`/`img.srcset` chuyển thành `data-source-scan-original-src` / `data-source-scan-original-srcset` trong tài liệu nội bộ; Amazon/Walmart Adapters dùng lại URL ảnh gốc từ thuộc tính inert.
- **Không** bật `unsafe-inline`, không cho trang web thực thi JavaScript trong extension. Không chỉnh Seller Queue/Temu Collector/Teebiz/Pricing/IndexedDB hay thay đổi quyền Chrome.
- CSP parser fix không làm Amazon/Walmart ngừng trả HTTP 503 nếu website đang chặn Search; đó là vấn đề truy cập riêng. Cần Reload Extension và Refresh Source Research để thay JS trong tab cũ.

## Điểm mới v1.3.9 — Tối giản khu Amazon/Walmart/Instacart

- Tại `01 / NGHIÊN CỨU NGUỒN HÀNG → Multi-Source Search`, mỗi sàn chỉ còn **một box**: lựa chọn sàn, mô tả ngắn, tình trạng đồng bộ tab và trạng thái quét/lỗi trong cùng box.
- Bỏ hàng status riêng dưới ba box. Instacart vẫn `Coming Soon`.
- Lỗi riêng từng nguồn chuyển sang màu đỏ ngay trong box. Các ID trạng thái vẫn giữ nguyên để cơ chế đồng bộ và quét cũ hoạt động bình thường.
- Chỉ thay đổi giao diện Source Research; không đổi chức năng quét, sắp xếp, xuất CSV, dữ liệu hiện có hay Seller/Temu.

## Điểm mới v1.3.8 — Khắc phục nhược điểm fetch Amazon HTTP 503

- Sau khi **Đồng bộ tab** Amazon/Walmart, bấm **Quét sản phẩm**: extension dùng `fetch` cùng nguồn ngay trong tab đã mở. Không điều hướng, Reload, tạo tab Search hay sửa DOM của website.
- Khác bản v1.3.7 (extension-page fetch, bỏ session), yêu cầu Search mới chạy trong ngữ cảnh origin đang mở (`credentials:'same-origin'`). Chrome có thể gửi cookie phiên phù hợp nhưng extension không đọc hoặc lưu cookie/token. Điều này **có thể giúp** trường hợp Amazon trả HTTP 503 cho yêu cầu từ extension, nhưng không bảo đảm website sẽ cho phép.
- Giữ nguyên bộ đọc giá, Amazon Fresh/Unavailable, Ratings, Bought/tháng, sort và CSV; không xóa hoặc trộn dữ liệu đã lưu.
- Nếu Amazon/Walmart vẫn trả 503, CAPTCHA, trang không có Product Card hoặc thiếu toàn bộ Main Price, vẫn báo lỗi từng nguồn, không tự mở tab mới và không ghi đè snapshot cũ. Nút Dừng hủy yêu cầu trong tab.
- Chi tiết bảo mật, giới hạn và cách kiểm tra: `docs/SYNCED_TAB_SEARCH_V138.md`.

## Lịch sử v1.3.7 — Background Search từ trang extension (đã thay ở v1.3.8)

- Mở trang chủ `https://www.amazon.com/` và `https://www.walmart.com/`; tại **01 → Multi-Source Search**, nhấn **Đồng bộ tab**. Chức năng này **chỉ nhận diện tab**, không yêu cầu tab đang ở trang Search.
- Nhập keyword, chọn Amazon và/hoặc Walmart rồi bấm **Quét sản phẩm**; cấp quyền website qua Chrome khi được yêu cầu. Extension gửi một yêu cầu **HTTPS riêng** cho mỗi trang Search từ trang Multi-Source Search và đọc HTML trả về; các tab Amazon/Walmart đang mở **không được tạo, điều hướng, Reload hay inject script**.
- Dùng lại Amazon/Walmart Adapter đã có (Main Price, Ratings, Bought/tháng, loại Amazon Fresh/Currently unavailable). Hai nguồn chạy độc lập, lưu snapshot riêng trong `chrome.storage.local`, giữ nguyên sắp xếp/CSV.
- **Không tự fallback mở tab phụ.** Nếu nguồn trả trang yêu cầu xác minh, HTTP 403/429/503, HTML không có Product Card hoặc toàn bộ card không có Main Price, báo lỗi và không ghi đè snapshot thành công trước đó. Bấm **Dừng** hủy yêu cầu còn đang chạy.
- Đây là **HTML fetch**, không phải trình duyệt nền render JavaScript. Amazon/Walmart có thể từ chối hoặc không có đầy đủ card trong phản hồi; cần kiểm thử thực tế, không bảo đảm kết quả bằng việc nhìn trong tab đã đăng nhập. Yêu cầu nền **không dùng cookies phiên trong tab** (`credentials:'omit'`). **Giữ trang Multi-Source Search mở đến khi quét xong.** Không dùng kỹ thuật bypass CAPTCHA/anti-bot.
- Chỉ sửa Source Research (và build/test/docs/version). Không sửa Temu Collector, Seller/Queue/Submit, Product Library, Pricing, Teebiz hay IndexedDB; không thay đổi quyền Chrome. **Không xóa database và không cần cài lại Extension ID.**

## Điểm mới v1.3.6 — Sắp xếp nhỏ gọn, ở bên phải bảng kết quả

- Không còn ô khung lớn có tiêu đề `Sắp xếp sản phẩm`, nhãn nguồn và mô tả dài. Một Select `Sắp xếp: Thứ tự tìm kiếm` được đặt trên cùng hàng `Kết quả sản phẩm nguồn`, bên phải cùng các điều khiển Hiển thị/CSV/Xóa kết quả.
- Chế độ **Thứ tự tìm kiếm** là lệnh Đặt lại, nên không cần nút Reset riêng. Vẫn đủ các tùy chọn sắp xếp Giá, Ratings và Bought/tháng; Bought/tháng chỉ sắp xếp Amazon.
- Trên cửa sổ hẹp, nhóm điều khiển xuống hàng khi cần để không tràn giao diện.
- Chỉ thay đổi HTML/CSS của Source Research, bỏ handler của nút Reset và test phù hợp. Không thay đổi scanner, dữ liệu và các chức năng Seller.

## Điểm mới v1.3.5 — Bảng kết quả gọn hơn

- Trong trang Multi-Source Search, bỏ cột **Nguồn** và **Link**. Bảng còn **STT | Sản phẩm | Giá chính (USD) | Bought/tháng | Ratings | Product ID**.
- Bấm trực tiếp **Title sản phẩm** để mở nguồn Amazon/Walmart trong tab mới. URL được kiểm tra HTTPS và đúng domain trước khi gắn vào Title; Title xuống dòng bình thường.
- Giữ tên nguồn và vị trí Search ở dòng phụ dưới Title. **CSV vẫn có Source và Product URL**, không mất link nguồn khi xuất dữ liệu.
- Chỉ chỉnh phần hiển thị `Source Research` và version/test; không tác động dữ liệu đã lưu, adapter Amazon/Walmart, thao tác Search, Sort, Temu/Seller/Queue/Submit hay IndexedDB. **Không cần quét lại** để dùng giao diện mới.

## Điểm mới v1.3.4 — Gộp thành một menu sắp xếp chung

- Trên trang Multi-Source Search, bỏ hai menu Select `amazon-sort` và `walmart-sort`, thay bằng **một menu** `source-sort`.
- Chọn **Giá** hoặc **Ratings**: cùng một lựa chọn sắp xếp cả Amazon lẫn Walmart, mỗi nguồn vẫn được nhóm riêng và bảo toàn thứ tự Search khi giá trị bằng nhau.
- Chọn **Bought/tháng**: chỉ sắp xếp Amazon vì Walmart không có trường này; Walmart giữ nguyên thứ tự Search. `Ratings` là số lượt đánh giá.
- **Đặt lại** trở về thứ tự Search. Danh sách và CSV luôn dùng cùng thứ tự sắp xếp; không ghi đè snapshot, không xóa sản phẩm hoặc thay đổi dữ liệu lưu.
- Chỉ thay đổi UI và sorter của Source Research, tests, version và tài liệu. Không chỉnh các adapter Amazon/Walmart, Seller Queue, Temu Collector, Pricing, Teebiz, Product Library hay IndexedDB.

## Điểm mới v1.3.3 — Sắp xếp thay cho bộ lọc số

- Trên trang **Multi-Source Research**, bộ lọc số đã được thay hoàn toàn bằng 2 menu **Select**, mỗi sàn một menu độc lập.
- **Amazon:** Thứ tự tìm kiếm / Giá thấp–cao / Giá cao–thấp / Ratings nhiều–ít / Ratings ít–nhiều / Bought-tháng nhiều–ít / Bought-tháng ít–nhiều.
- **Walmart:** tương tự về Giá và Ratings, không có Bought/tháng.
- **Ratings** là **số lượt đánh giá**, không phải điểm sao trung bình. `10K+ bought` là ngưỡng tối thiểu, không phải số mua chính xác. Sản phẩm thiếu chỉ số được xếp cuối, không bị loại bỏ.
- Tất cả nguồn: Amazon và Walmart được sắp xếp riêng rồi hiển thị theo nhóm. **Xuất CSV** theo đúng thứ tự đang hiển thị. Nút **Đặt lại** phục hồi thứ tự tìm kiếm gốc.
- Vẫn giữ nguyên mọi dữ liệu nguồn đã lưu; **không cần quét lại** để dùng Select sắp xếp với các sản phẩm có sẵn dữ liệu ratings/bought.
- Bản này chỉ sửa `src/source-research/page.ts`, `sort.ts`, CSS/HTML trang Source Research, các bài test liên quan và version/tài liệu. **Không thay đổi** Seller, Queue, Submit, Temu Collector, Product Library, Pricing, Teebiz, IndexedDB hay Chrome permissions.

## Điểm mới v1.3.2 — Bỏ qua Amazon Currently unavailable

- **Amazon Search**: bỏ qua card mang `aria-label="Currently unavailable."` hoặc caption `Currently unavailable.`; không lưu Product Card vào kết quả nghiên cứu hoặc CSV.
- Tiếp tục bỏ Amazon Fresh, đọc Main Price, Ratings và Bought/tháng; Walmart không bị thay đổi.
- Thống kê riêng số lượng sản phẩm hết hàng bị bỏ qua. Vẫn giữ bản ghi đã lưu v1.3.1, cần **quét lại Amazon** để áp dụng bộ lọc mới cho kết quả cũ.
- Không thay đổi module Seller, Queue, Submit, Temu Scanner, Pricing, Product Library hoặc IndexedDB.

## Lịch sử v1.3.1 — Bought/tháng, Ratings và bộ lọc số (đã được thay ở v1.3.3)

- **Amazon:** đọc số lượt ratings chính xác từ nhãn truy cập (`8,786`), điểm sao (`4.6/5`) và bought in past month (`10K+` = **ít nhất 10.000**), ngoài Main Price `$1.98`.
- **Walmart:** đọc số lượt ratings từ `data-value` (`3,921`) và điểm sao (`4.6/5`), ngoài Main Price `$2.08`. **Không có bought/tháng trên Walmart** trong các mẫu đã cung cấp; hiển thị `—`.
- **Bộ lọc riêng cho từng sàn:** Amazon (Price Min/Max, Bought ≥, Ratings ≥), Walmart (Price Min/Max, Ratings ≥). Bộ lọc hoạt động cả khi chọn **Tất cả nguồn**, không làm một sàn lọc sai sàn khác. CSV xuất **chỉ những dòng đang hiển thị sau lọc**, kèm Bought/Rating.
- Nếu một card thiếu metrics, các trường này để trống, không lấy nhầm giá, không gán 0. Trường metadata mới tương thích dữ liệu đã lưu từ v1.3.0; **quét lại** để cập nhật ratings/bought cho các sản phẩm cũ.
- Không đổi module Seller/Queue/Submit, Temu Collector, Product Library, Pricing, Teebiz, IndexedDB hoặc Chrome permissions. Instacart vẫn Coming Soon.

## Lịch sử v1.3.0 — Search bằng tab nền (đã thay ở v1.3.7)

- Tại `01 / NGHIÊN CỨU`, nhấn **Mở Multi-Source Search**. Đây là một trang riêng, không thay đổi chức năng Quét tất cả Temu cũ.
- Nhập keyword, chọn Amazon/Walmart, bấm **Quét sản phẩm**, cấp quyền truy cập đúng hai domain khi Chrome yêu cầu. Scanner điều hướng tab Search hiện có phù hợp hoặc tạo một tab nền riêng cho mỗi website.
- Chỉ quét card trên **trang kết quả đầu tiên** đang render; mỗi site chạy độc lập. Nếu một nguồn lỗi, nguồn khác vẫn được giữ.
- Amazon: lấy giá **Main Price** (`$1.98` trong HTML mẫu), bỏ **Amazon Fresh** dựa trên logo bên trong Product Card, không dùng coupon/price per unit/giá phụ. Walmart: lấy giá **Now** (`$2.08` trong HTML mẫu), không dùng Was/Unit Price.
- Kết quả chỉ gồm Product ID, Title, ảnh, giá chính USD, URL và vị trí; lưu riêng trong `chrome.storage.local` dưới `temuSourceSearchSnapshotsV1`, có thể xuất CSV. **Chưa** nhập vào Product Library Temu, chưa ước tính Cost hay Pricing.
- Instacart **Coming Soon**; không tự quét hay thao tác site.
- Không tự vượt CAPTCHA hoặc login. Nếu website đổi HTML hoặc không trả Product Card, extension báo lỗi rõ. Cần kiểm thử trên tab Chrome đã được phép truy cập thực tế.

Chi tiết: `docs/SOURCE_SEARCH_V130.md`.


## Điểm mới v1.2.13 — Metadata Incomplete/Inactive

- Cả bốn nút vẫn nằm trong `03 / ĐĂNG BÁN`. **Chỉnh sửa sản phẩm** và **Chỉnh sửa danh mục** đọc tab `Incomplete`; **Cập nhật giá** và **Cập nhật tồn kho** đọc tab `Inactive`.
- Bộ đọc chung xác định cell của đúng **Goods ID** trước khi đọc **Title, SKU ID, Category**; hỗ trợ nhãn Temu bị nối liền trong `textContent`. Đọc sai hoặc không đủ chứng cứ sẽ để trống thay vì suy đoán.
- Sau khi cập nhật, bấm lại nút tương ứng để quét và làm mới metadata. Các snapshot cũ không được tự gán metadata mới.
- Không đổi Queue, Submit, Pricing, Teebiz hay database; không bổ sung quyền Chrome.

## Điểm mới v1.2.12 — Độ trễ và nhận diện đúng extension

- Mặc định mới: **3 giây giữa các bước**, **5 giây giữa các sản phẩm**.
- Nếu Queue đang **Chưa chạy và trống**, cấu hình mặc định cũ `5s / 10s` lưu từ các phiên bản trước sẽ được cập nhật một lần sang `3s / 5s` khi Reload.
- Nếu Queue đang chạy/tạm dừng hoặc đã có batch, giữ nguyên độ trễ đã lưu để không thay đổi nhịp Submit giữa chừng. Sau khi xóa Queue an toàn, mặc định mới mới được áp dụng.
- Nhấn **Lưu độ trễ** đánh dấu đó là cấu hình do người dùng chọn. Cấu hình tùy chỉnh được giữ qua các lần cập nhật tiếp theo.
- **Lưu ý:** Nếu Chrome hiển thị **Temu Sync Data 1.8.9**, đó là extension khác. Hãy tìm đúng **Temu Listing Manager v1.2.12** tại `chrome://extensions` hoặc kiểm tra số phiên bản ở góc phải trên Dashboard.
- Không cần xóa IndexedDB hoặc dữ liệu Chrome Storage để áp dụng bản sửa. Luôn cập nhật bằng cách chép đè vào đúng thư mục extension hiện tại và nhấn Reload.

## Điểm mới v1.2.10 — Seller Workspace gọn hơn

## Điểm mới v1.2.11 — Tối giản thêm Seller Workspace

- Làm gọn thêm riêng hai khu **Shop hiện tại** và **Hàng đợi chỉnh sửa** trong `03 / ĐĂNG BÁN`.
- Khu Shop hiện tại chỉ giữ badge shop, nút đồng bộ và một dòng meta rất ngắn về tab Seller/cập nhật.
- Khu Hàng đợi chỉnh sửa chỉ giữ tiêu đề ngắn, trạng thái quét ngắn, queue state ngắn, tiến độ ngắn và ẩn `Mall queue` khi chưa có batch.
- Không thay đổi hành vi quét, queue, submit hay lưu dữ liệu.

- Rút gọn phần mô tả ở `03 / ĐĂNG BÁN`, `Shop hiện tại`, trạng thái quét và phần `Hàng đợi chỉnh sửa` để giao diện ngắn gọn, chỉ giữ thông tin cần thiết.
- Các thông báo dài trong khu Seller Workspace được rút gọn thành trạng thái ngắn: số mục đủ điều kiện, số dòng/trang quét, shop hiện tại và trạng thái queue.
- Đổi mặc định trong `Thiết lập độ trễ & chẩn đoán` thành **3 giây giữa các bước** và **5 giây giữa các sản phẩm**.
- Giữ nguyên logic quét shop đối thủ, Queue/Submit, Mall Sync, Pricing, Teebiz và IndexedDB.

## Điểm mới v1.2.9 — Giá đối thủ / Suggested Base

- **Khắc phục giá trống sau khi quét shop:** ở một số layout Temu, tooltip chứa `Goods ID`/ảnh nằm trong một thẻ nhỏ, còn giá hiển thị nằm ở thẻ anh em. Scanner trước chỉ đọc vùng tooltip. Bản này tìm **card nhỏ nhất chứa cả ảnh và giá của đúng một Goods ID**, từ chối leo lên grid có sản phẩm khác.
- **Đọc giá an toàn:** ưu tiên `[data-type="price"] > span` gốc. Khi Temu thay markup, chỉ nhận một mức USD rõ ràng trong cùng card, bỏ giá gạch ngang/ẩn hoặc dữ liệu không xác định; không mượn giá của item bên cạnh, không suy ra từ phí khuyến mãi hay giá Seller.
- **Giữ giá đã thấy trong một lần quét:** khi Temu cập nhật card bằng See more hoặc lazy-load, việc mất span tạm thời không xóa giá vừa đọc được. Trước khi lưu có một lượt đọc lại tối đa 3 lần cho những item chưa có giá. Không ghi đè bằng một giá cũ từ lần quét trước vì giá có thể đã đổi.
- **Thông báo minh bạch:** sau khi lưu báo `Giá đối thủ: N/M sản phẩm`. Nếu còn giá chưa đọc được, overlay giữ cảnh báo (không giả vờ giá đã thu thập đủ). `02 / LỰA CHỌN` hiển thị thêm số lượng có giá; Suggested Base tiếp tục dùng đúng `price` đã xác minh.
- **Không thay đổi** Mall Sync, Queue Engine, Editor, Submit, Stock/Category, Teebiz, IndexedDB schema hoặc quyền Chrome. Các bài test DOM giả lập kiểm tra card có tooltip và giá ở hai nhánh, nhiều card liền kề, giá chồng lớp/strike, fallback và price hydration.

**Cách kiểm tra giá:** cập nhật v1.2.9 vào thư mục extension đã cài, Reload, refresh Dashboard + trang shop đối thủ, quét lại shop. Kiểm tra báo cáo số sản phẩm có giá; mở `02 / LỰA CHỌN` và đối chiếu ít nhất 3 mức giá trong Temu (ví dụ `$17.82`, `$26.10`, `$44.94` từ ảnh mẫu). Giá Base đề xuất chỉ có khi giá đối thủ được xác minh hoặc người dùng nhập tay; không tự đoán giá vốn.

## Điểm mới v1.2.8

- **Tự phục hồi kết nối IndexedDB**: khi database bị xóa từ Chrome DevTools hoặc kết nối bị đóng, thử mở lại kết nối (một lần trước khi tạo giao dịch), và nếu database thực sự trống thì tự tạo lại 4 object stores `products`, `scanSessions`, `batches`, `listingHistory` theo schema cũ (`DB_VERSION=2`). **Không tự xóa database và không thay đổi schema.**
- **Chỉ thử lại khi giao dịch chưa tạo** (`InvalidStateError` hoặc `NotFoundError`). Không tự replay các giao dịch lưu đã bắt đầu, tránh ghi nhận thành công sai, trùng receipt, hoặc ghi đúp dữ liệu.
- **Lịch sử Submit:** khi IndexedDB đổi kết nối, đồng bộ lại các receipt còn trong `chrome.storage.local` bằng thao tác ghi idempotent (không ghi đè). Các lịch sử đã xóa không có bản sao lưu vẫn không thể tự phục hồi.
- **Lỗi có mã rõ ràng**: `DATABASE_CONNECTION_CLOSED`, `DATABASE_BLOCKED`, `DATABASE_QUOTA_EXCEEDED`, `DATABASE_WRITE_FAILED`... Dashboard hiển thị chi tiết lỗi quét và popup của shop nhận đúng mã lỗi thay vì `UNKNOWN` chung chung.
- Thêm kiểm thử riêng với IndexedDB giả lập cho các trường hợp xóa database khi worker còn giữ kết nối, sự kiện `versionchange`, bị `blocked`, lỗi lưu giữa giao dịch và quét lại giữ metadata cũ. Không thay đổi bộ quét shop, Queue/Editor/Submit, Mall Sync, Pricing hay Teebiz.

**Quan trọng nếu bạn đã xóa IndexedDB trước đó:** việc khôi phục kết nối **không khôi phục dữ liệu đã bị xóa**. Lịch sử chống Listing trùng trong `listingHistory` có thể đã mất; một phần có thể còn trong Queue checkpoint ở `chrome.storage.local`. Không chạy lại batch Listing cũ trước khi xác minh lịch sử Submitted hoặc đối chiếu dữ liệu sao lưu. Không tiếp tục xóa IndexedDB để khắc phục lỗi này.

## Tính năng kế thừa từ v1.2.7

- Di chuyển toàn bộ **Đăng lên shop của tôi, Tạm dừng, Tiếp tục, Thử lại, Kiểm tra kết quả, Xóa hàng đợi**, thanh tiến độ và phần thiết lập độ trễ/chẩn đoán lên trên bộ lọc và bảng Seller.
- **Xóa bảng Queue thứ hai** (`queue-rows`). Bảng duy nhất `seller-ops-rows` hiển thị trạng thái Queue đúng theo **Seller Target Goods ID** đã gán, tên sản phẩm nguồn, số thứ tự nguồn, bước đang thực hiện, lỗi (bao gồm mã lỗi) và kết quả Submit.
- Các sản phẩm nguồn `Pending` chưa nhận Goods ID không được gán giả theo thứ tự Seller. Các mục bị bỏ qua, trùng phân công và các Receipt đã xác nhận được trình bày riêng. Không suy đoán sản phẩm đã Submit từ title hoặc STT.
- Dashboard tự cập nhật các dòng khi **checkpoint revision** thay đổi, giữ nguyên tìm kiếm, phân trang và vị trí xem. Nếu bản scan Seller cũ không còn nhưng Queue có danh sách target đã lưu, bảng sử dụng target từ **checkpoint** và ghi rõ chưa có bản quét đầy đủ, không báo sai là mới quét thành công.
- Giữ nguyên duy nhất một `QueueEngine`, `SCAN_SELLER`, `CREATE_AND_START`, Submit và lịch sử chống trùng. Không thêm IndexedDB migration, quyền Chrome hoặc thao tác Seller tự động mới.

## Các tính năng và giới hạn đã có


Nâng cấp trực tiếp từ **full source v1.2.5**. Giữ nguyên nghiên cứu shop đối thủ, Product Library, Teebiz, Pricing, Mall Sync, Seller Operations và duy nhất một Queue/Submit.

## Lịch sử v1.2.6

- Nút **Chỉnh sửa sản phẩm** ở vị trí đầu tiên trong **03 / ĐĂNG BÁN** hiển thị toàn bộ workflow ngay dưới bốn nút: danh sách Seller Incomplete đủ điều kiện, tìm kiếm/phân trang 25 dòng, **Hàng đợi chỉnh sửa**, các nút **Đăng lên shop của tôi / Tạm dừng / Tiếp tục / Thử lại / Kiểm tra kết quả / Xóa hàng đợi**, tiến độ và Nhật ký chẩn đoán.
- **Xóa hoàn toàn panel riêng “Đăng bán ban đầu · Hàng đợi Seller Incomplete” ở cuối 03** và bảng mục tiêu Seller bị lặp. Nút **Chỉnh sửa sản phẩm** là nút quét duy nhất; không còn một nút Quét Seller thứ hai. Bộ quét Background `SCAN_SELLER` và `TargetSnapshot` vẫn chỉ có **một**.
- Khi Queue **Idle hoặc Completed**, nhấn Chỉnh sửa sản phẩm sẽ quét Seller theo đúng điều kiện `Product to be completed` và giá Base tích xanh, hiển thị kết quả và Queue trong một màn hình. Nhấn nút này **không tự chỉnh sửa hoặc Submit**.
- Khi Queue đang ở trạng thái **Running / Pausing / Ready / Paused**, nhấn Chỉnh sửa sản phẩm **mở checkpoint hiện tại, không quét lại và không thay danh sách đích**. Sau khi Reload Dashboard, Queue đang chạy/tạm dừng tự hiển thị để vẫn có các nút Tạm dừng, Thử lại, Kiểm tra kết quả. Nếu tab Seller dự phòng cùng Mall thay thế tab cũ, Queue vẫn hiển thị.
- Chọn sản phẩm nguồn tại **02 / LỰA CHỌN**, bấm **Đăng lên shop của tôi** và xác nhận để thực thi Edit/Upload/Submit. Hành vi Resume/Retry/Check result, chống trùng, Mall ID lock và checkpoint **không đổi**.
- Ba nút **Chỉnh sửa danh mục**, **Cập nhật giá** và **Cập nhật tồn kho** vẫn chỉ đọc Incomplete/Inactive. Chuyển nút chỉ đổi nội dung hiển thị; không nhân bản Queue hoặc làm mất dữ liệu lưu.
- **Không đổi IndexedDB/schema, quyền Chrome, Queue Engine, Editor, Upload, Submit, Pricing hay Teebiz**; chỉ cập nhật Dashboard/UI và test.

## Các khả năng đã có từ các bản trước

1. **Cho phép nhiều tab `https://seller.temu.com/products.html`:** Không cần chọn tab. Dashboard tự chọn một tab đang đọc được Mall ID; ưu tiên giữ tab đang dùng, nếu bị đóng sẽ chọn tab còn lại có Mall ID phù hợp, chỉ dựa trên `window.rawData.store.layoutData.mallData.mallInfo`, không đoán shop theo URL hoặc Tab ID.
2. **Tab dự phòng:** Category, Price, Stock là quét chỉ đọc. Nếu tab đóng giữa khi quét, Background xác minh Mall ID rồi **quét lại từ trang 1** trên tab dự phòng, không ghép kết quả dở dang. Initial Listing quét mục tiêu cũng quét lại từ đầu khi tab đóng; Queue đã lưu chỉ chuyển tab xác thực khi tab cũ thực sự đóng và tab mới thuộc **cùng Mall/cùng cửa sổ**. Không đổi Mall ID của batch, không tự Submit lại.
3. **Việt hóa Dashboard, bộ quét và bảng tính giá:** Menu, nút, trạng thái, bộ lọc, phân trang, thông báo và lỗi được trình bày bằng tiếng Việt. Các mã kỹ thuật như `Incomplete`, `Inactive`, Goods ID, SKU ID, ROAS, Submit, khóa lưu trữ, bộ chọn DOM và protocol được giữ nguyên vì cần thiết cho dữ liệu và tương thích.
4. **Không có tab hợp lệ / Mall ID không ổn định:** Tạm khóa Seller Operations. Không tự chuyển dữ liệu sang Mall khác. Nếu các tab thuộc nhiều Mall khác nhau, luôn kiểm tra lại Mall ID trước thao tác và chỉ cho phép tiếp tục một batch trên đúng Mall của nó.

## Các tính năng hiện có

- **01 / NGHIÊN CỨU:** Quét sản phẩm shop đối thủ, lưu Product Library; lọc sản phẩm bán chạy.
- **02 / LỰA CHỌN:** Tìm kiếm, lọc, phân trang 25 sản phẩm, link nguồn Teebiz, Giá Base đề xuất, xóa sản phẩm nghiên cứu, bảo vệ lịch sử Submitted theo từng Mall.
- **03 / QUẢN LÝ SELLER:** Đồng bộ tên shop/Mall ID trực tiếp, xem Category Correction (`Incomplete`), Price Update và Stock Update (`Inactive`) ở chế độ **chỉ đọc**; xác định trạng thái theo Goods ID/SKU ID, In process, Category Ready và điều kiện Base Price/Stock.
- **03 / CHỈNH SỬA SẢN PHẨM:** Quét Seller Incomplete và hiển thị danh sách + Queue trong cùng màn hình ngay dưới bốn nút, quản lý checkpoint, Pause/Resume/Retry, upload ảnh và xác minh Submit.
- **04 / BẢNG TÍNH GIÁ:** Tính từ Cost, ROAS và giá đối thủ, áp dụng công thức/giả định đã lưu, chưa tự động sửa giá Seller.

## Nâng cấp an toàn

1. Kết thúc hoặc tạm dừng an toàn Queue, sau đó **Sao lưu JSON**.
2. Giải nén `temu-listing-manager-v1.3.0-extension.zip`, **chép nội dung bên trong vào đúng thư mục extension cũ** đang được Chrome `Load unpacked` — không tạo thêm thư mục lồng, không gỡ extension, không đổi đường dẫn.
3. Vào `chrome://extensions` → **Reload**, Refresh Dashboard và `seller.temu.com/products.html`.
4. Mở 2–3 tab `products.html` cùng shop và bấm **Đồng bộ shop**. Chạy Đọc Incomplete và Inactive thử nghiệm. Đóng tab đang dùng, Sync lại và xác nhận nó đã tự chuyển sang tab còn mở.
5. Thử Switch stores trên Temu, xác nhận tên/Mall ID mới được nhận đúng và không mang snapshot/lịch sử Submitted của shop cũ.

## Các bất biến cần giữ khi phát triển tiếp

- Chỉ **Mall ID đọc trực tiếp** từ trang Temu mới là khóa phân vùng dữ liệu; Tab ID không phải định danh shop.
- Một Queue/batch chỉ thuộc một Mall ID. Trước các bước có thể sửa Seller phải xác minh lại Mall; không lấy tab sai Mall để chạy thay.
- Dùng `goodsId + skuId` để nhận diện dòng Inactive có nhiều variants; Category dùng Goods ID theo lịch sử Submit đã xác nhận.
- Không tự cập nhật Category/Price/Stock trong v1.2.9. Các nút này chỉ đọc, **không** bấm Save hoặc Submit.
- Dữ liệu IndexedDB `temu-top-sales-manager-v1` và phiên bản schema `2` không thay đổi, không thêm quyền Chrome mới.

**Giới hạn kiểm thử:** Test offline/build thành công không thay thế việc kiểm thử trên Seller Temu đang đăng nhập. Hãy kiểm tra thực tế thao tác chuyển tab/danh tính shop trước khi chạy batch lớn.

Tài liệu chi tiết: `docs/INSTALL-VI.md`, `docs/SELLER_SHOP_WORKSPACE.md`, `docs/ARCHITECTURE.md`.

### v1.3.18: Gửi tiếp cập nhật giá
Sau khi một batch cập nhật giá hoàn thành, chọn các sản phẩm còn Ready và bấm **Gửi cập nhật giá** trên cùng bảng. Không cần quét Inactive lại giữa các batch. Tiến độ và receipt của batch trước được giữ, không tự xác nhận Temu đã duyệt.

### Inactive price queue refresh (v1.3.21)
When multiple products are selected, the queue acknowledges the verified per-item processing popup, then refreshes the Products list via All -> Inactive before locating the next Goods ID/SKU. It does not poll for Temu approval. A refresh failure pauses the queue, preserving the already accepted price receipt; Resume/Retry does not resubmit that price.


### Chỉnh sửa Inactive (v1.3.24)
Trong Quản lý Seller, chọn **Chỉnh sửa sản phẩm · Inactive** để quét toàn bộ Goods ID của tab Inactive, không lọc Status/Base Price. Chọn nguồn trong Thư viện và nhấn Đăng lên shop của tôi như Incomplete. Hai chế độ dùng chung Queue và lịch sử; thử 1 sản phẩm vì Temu có thể thay đổi các bước Editor theo trạng thái.
