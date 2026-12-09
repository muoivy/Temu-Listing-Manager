/** Vietnamese UI presentation only. Technical protocol codes, page selectors,
 * Mall/Goods/SKU identities and persisted data values are never translated. */
export const QUEUE_STATE_VI:Record<string,string>={
  Idle:'Chưa chạy',Ready:'Sẵn sàng',Running:'Đang chạy',Pausing:'Đang tạm dừng',
  Paused:'Đã tạm dừng',Completed:'Hoàn thành',Error:'Lỗi'
};
export const ITEM_STATE_VI:Record<string,string>={
  Pending:'Chờ xử lý',Running:'Đang chạy',Paused:'Tạm dừng',Error:'Lỗi',Success:'Thành công'
};
export const SCAN_STATE_VI:Record<string,string>={
  idle:'Chưa quét',running:'Đang quét',success:'Hoàn tất',partial:'Chưa đầy đủ',error:'Lỗi'
};
const ISSUE_VI:Record<string,string>={
  SELLER_TAB_CLOSED:'Tab Seller đã đóng. Hãy mở một tab Seller Products đúng shop để tiếp tục.',
  SELLER_TAB_CHANGED:'Tab Seller đã chuyển sang trang khác. Không chấp nhận dữ liệu cũ.',
  SELLER_TAB_REQUIRED:'Cần mở trang seller.temu.com/products.html trong Chrome.',
  SELLER_MALL_NOT_READY:'Mall ID chưa có trên trang Temu hoặc trang chưa tải xong. Hãy chờ rồi đồng bộ lại.',
  SELLER_MALL_READ_FAILED:'Không đọc được Mall ID từ trang Temu. Hãy tải lại Seller Products.',
  SELLER_MALL_SWITCHING:'Temu đang chuyển shop. Chờ hoàn tất trước khi thao tác.',
  SELLER_SHOP_CHANGED:'Shop đã thay đổi. Dữ liệu và Queue vẫn khóa theo Mall ID ban đầu.',
  SELLER_TAB_UNAVAILABLE:'Không tìm thấy tab Seller Products hợp lệ.',
  SELLER_PAGINATION_UNCERTAIN:'Không xác minh được phân trang. Không lưu kết quả thiếu.',
  SELLER_PAGE_OUT_OF_ORDER:'Thứ tự trang Seller không đúng, đã dừng để bảo vệ dữ liệu.',
  SELLER_ROWS_NOT_READY:'Danh sách sản phẩm Seller chưa tải xong.',
  SELLER_DUPLICATE_SKU_ID:'Phát hiện trùng SKU ID trong cùng Goods ID, cần kiểm tra.',
  SELLER_DUPLICATE_GOODS_ID:'Phát hiện Goods ID trùng bất thường, cần kiểm tra.',
  SELLER_SKU_ID_REQUIRED:'Có nhiều dòng cùng Goods ID nhưng thiếu SKU ID để phân biệt.',
  SELLER_ID_MISSING:'Có dòng sản phẩm không đọc được Goods ID.',
  SELLER_TOTAL_CHANGED:'Tổng số sản phẩm Seller thay đổi trong lúc quét.',
  SELLER_PAGES_INCOMPLETE:'Số dòng quét không khớp tổng Temu công bố.',
  SELLER_NEXT_UNVERIFIED:'Không xác nhận được nút sang trang Seller.',
  SELLER_MALL_ANCHOR_LOST:'Không thể xác minh shop của batch từ tab Seller còn mở.',
  BATCH_MALL_LOCKED:'Batch đang khóa theo một Mall ID khác. Không thực hiện thao tác.',
  LISTING_RUN_ACTIVE:'Hàng đợi đăng bán đang chạy. Tạm dừng trước khi quét Seller Operations.',
  SCAN_RUNNING:'Đang có phiên quét sản phẩm khác.',
  SCAN_NOT_RUNNING:'Hiện không có phiên quét đang chạy.',
  SCAN_NOT_REQUESTED:'Chưa có yêu cầu quét từ Dashboard.',
  SCAN_MODE_MISMATCH:'Chế độ quét không đúng.',
  SCAN_INJECTION_FAILED:'Không thể chạy bộ quét trên tab Temu.',
  DATABASE_BLOCKED:'IndexedDB bị khóa bởi tab cũ hoặc DevTools. Đóng tab cũ, Reload extension và quét lại.',
  DATABASE_CONNECTION_CLOSED:'Kết nối IndexedDB cũ đã bị đóng. Extension sẽ mở lại khi lưu; nếu lỗi tiếp diễn hãy Reload.',
  DATABASE_SCHEMA_MISSING:'Thiếu bảng dữ liệu IndexedDB. Reload extension và kiểm tra phiên bản trước khi thao tác.',
  DATABASE_VERSION_CONFLICT:'Phiên bản IndexedDB không tương thích. Không tự xóa dữ liệu.',
  DATABASE_QUOTA_EXCEEDED:'Chrome không đủ dung lượng lưu dữ liệu. Hãy giải phóng dung lượng, không xóa lịch sử Listing.',
  DATABASE_ACCESS_DENIED:'Chrome đang chặn IndexedDB của extension.',
  DATABASE_TRANSACTION_ABORTED:'Giao dịch IndexedDB đã bị hủy; chưa xác nhận lưu dữ liệu quét.',
  DATABASE_WRITE_FAILED:'Chrome báo lỗi khi lưu IndexedDB. Hãy xem thông báo lỗi kỹ thuật.',
  DATABASE_OPERATION_FAILED:'Lỗi lưu dữ liệu IndexedDB. Hãy xem thông báo chi tiết.',
  SELLER_SCAN_REQUIRED:'Chưa có kết quả quét Seller Incomplete đầy đủ cho shop hiện tại.',
  SELLER_SCAN_STALE:'Dữ liệu quét Seller đã quá hạn. Hãy quét lại trước khi đăng.',
  NO_ELIGIBLE_TARGETS:'Không có sản phẩm Seller đủ điều kiện để đăng bán.',
  CONTENT_NOT_READY:'Trang Temu chưa sẵn sàng. Hãy tải lại trang.',
  CONTENT_VERSION_MISMATCH:'Tab Temu đang dùng adapter phiên bản cũ. Hãy Refresh trang.',
  UPLOAD_NOT_CONFIRMED:'Ảnh chính đã tải nhưng chưa xác nhận trạng thái sẵn sàng. Kiểm tra popup trước khi thử lại.',
  SUBMIT_RESULT_UNKNOWN:'Không xác minh được kết quả Submit. Không gửi lại để tránh trùng.',
  SUBMIT_NOT_CONFIRMED:'Submit chưa được xác nhận. Cần kiểm tra trước khi tiếp tục.',
  BRAND_FIELD_NOT_FOUND:'Không tìm thấy trường Brand ở trang chỉnh sửa.',
  LISTING_NOT_FOUND:'Không tìm thấy Goods ID trong danh sách Seller tương ứng.',
  IMAGE_MISSING:'Sản phẩm nguồn thiếu URL ảnh chính hợp lệ.',
  IMAGE_TOO_LARGE:'Ảnh vượt giới hạn dung lượng Temu cho phép.',
  QUEUE_PAUSED:'Hàng đợi đã tạm dừng.',
  COMMAND_INTERRUPTED:'Trang đã đổi hoặc mất kết nối khi thực hiện. Cần kiểm tra trạng thái trước khi thử lại.',
  UNKNOWN_COMMAND:'Extension chưa hỗ trợ thao tác này.'
};
export function issueVi(code:string|undefined,detail?:string):string {
  const key=code??'UNKNOWN';
  if(ISSUE_VI[key])return `${key}: ${ISSUE_VI[key]}`;
  // Preserve a short, useful original error when no registered mapping exists;
  // the old UNKNOWN message hid the only clue after an IndexedDB deletion.
  if((key==='UNKNOWN'||key==='UNEXPECTED_ERROR')&&detail)
    return `${key}: ${detail.slice(0,260)}`;
  // Preserve diagnostic code; never invent a successful result from a raw error.
  const goods=detail?.match(/\bGoods ID\s*(\d{10,40})\b/i)?.[1];
  return `${key}: Đã xảy ra lỗi trong quá trình xử lý${goods?` (Goods ID ${goods})`:''}. Xem Nhật ký chẩn đoán để biết chi tiết.`;
}
export function categoryReasonVi(reason:string|undefined):string {
  if(!reason)return 'Không đủ dữ liệu để xác minh trạng thái danh mục.';
  if(reason.includes('No confirmed Initial Listing'))return 'Chưa có bằng chứng Submit của Initial Listing cho Goods ID này trong shop hiện tại.';
  if(reason.includes('legacy or unverified'))return 'Chỉ có lịch sử cũ hoặc chưa xác nhận; không tự coi là đã chỉnh sửa.';
  if(reason.includes('more than one confirmed'))return 'Có nhiều bản ghi Submit trỏ đến cùng Goods ID; cần đối chiếu thủ công.';
  if(reason.includes('still reviewing'))return 'Temu vẫn đang duyệt sản phẩm (In process).';
  if(reason.includes('not in the expected'))return 'Trạng thái chưa phải Incomplete / Product to be completed.';
  if(reason.includes('no verified green'))return 'Giá Base chưa xác nhận tích xanh.';
  if(reason.includes('Saved submitted title'))return 'Thiếu tiêu đề đã Submit hoặc tiêu đề Seller đầy đủ để đối chiếu.';
  if(reason.includes('Seller title does not match'))return 'Tiêu đề Seller không trùng tiêu đề đã Submit. Có thể chưa duyệt xong hoặc có thay đổi.';
  if(reason.includes('SKU variants'))return 'Các biến thể trong cùng Goods ID không thống nhất trạng thái; cần kiểm tra.';
  if(reason.includes('Confirmed Initial Listing'))return 'Đã xác nhận Submit và đối chiếu tiêu đề, trạng thái cùng giá Base tích xanh.';
  return 'Cần kiểm tra thêm lịch sử Submit và trạng thái Seller trước khi xử lý danh mục.';
}

/** Only the Dashboard presentation is localized. Queue checkpoints and
 * technical protocol values retain their original stable English values. */
export function noticeVi(input:string|undefined):string|undefined {
  if(!input)return input;
  const exact:Record<string,string>={
    'Queue cleared; completed Seller receipts and saved research products are retained.':'Đã xóa hàng đợi; lịch sử Submit xác nhận và sản phẩm nghiên cứu vẫn được giữ.',
    'Queue paused. Resolve the error shown under the item before continuing.':'Hàng đợi đã tạm dừng. Hãy xử lý lỗi của sản phẩm trước khi tiếp tục.',
    'Seller targets exhausted. Unused source products are preserved; scan additional Seller rows to resume.':'Đã hết sản phẩm Seller đủ điều kiện. Nguồn chưa dùng vẫn được giữ; quét thêm sản phẩm Seller để tiếp tục.',
    'Submission confirmed. Processing tab closed.':'Đã xác nhận Submit. Tab xử lý đã đóng.',
    'Submission confirmed. Processing tab was already closed.':'Đã xác nhận Submit. Tab xử lý đã đóng từ trước.',
    'Submission confirmed. The previous tab was left open because its ownership changed; close it manually if still present.':'Đã xác nhận Submit. Tab cũ được giữ mở do quyền sở hữu tab thay đổi; có thể đóng thủ công.'
  };
  if(exact[input])return exact[input];
  const saved=input.match(/^Saved (\d+) selected products and (\d+) Seller target rows\.$/);
  if(saved)return `Đã lưu ${saved[1]} sản phẩm nguồn và ${saved[2]} dòng đích Seller.`;
  const added=input.match(/^Added (\d+) new Seller target rows\.$/);
  if(added)return `Đã bổ sung ${added[1]} dòng đích Seller.`;
  const partial=input.match(/^Started (\d+) selected sources for Seller Mall (\d+) with (\d+) eligible targets\.$/);
  if(partial)return `Đã bắt đầu ${partial[1]} sản phẩm nguồn cho Mall ${partial[2]}, với ${partial[3]} sản phẩm Seller đủ điều kiện.`;
  if(input.startsWith('Goods ID ')&&input.includes('still unverified'))return 'Chưa xác minh được kết quả Submit; không gửi lại. Hãy kiểm tra Seller rồi dùng Kiểm tra kết quả.';
  if(input.startsWith('Goods ID ')&&input.includes('matching submission evidence'))return 'Đã tìm được bằng chứng Submit. Bấm Tiếp tục để hoàn tất an toàn; không gửi Submit lại.';
  return input;
}
