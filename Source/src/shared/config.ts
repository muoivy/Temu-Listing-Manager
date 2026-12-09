export const APP_VERSION='1.3.24';
export const STATE_KEY='topSalesManagerStateV1';
export const DEFAULT_TIMING={stepDelayMs:3_000,itemDelayMs:5_000} as const;
export const IMAGES_PER_ITEM=1;
export const TEMU_ORIGIN='https://seller.temu.com';
export const MAX_IMAGE_BYTES=5*1024*1024;
export const MIN_IMAGE_EDGE=480;
export const MAX_TITLE_LENGTH=500;
export const DEFAULT_SELLER_MALL_ID='741070853918431';
export const DB_NAME='temu-top-sales-manager-v1';
export const DB_VERSION=2;
export const LOCAL_ROOT_KEY='root';
export const STEP_LABELS={
  preflight:'Dùng Goods ID Seller đã lưu',open:'Mở trang chỉnh sửa Seller',description:'Chỉnh sửa tên sản phẩm',image:'Tải ảnh chính',
  details:'Từ mô tả sang chi tiết sản phẩm',variations:'Từ chi tiết sang biến thể',offer:'Từ biến thể sang giá bán',
  safety:'Từ giá bán sang tuân thủ',submit:'Gửi Submit sản phẩm',confirm:'Xác nhận Submit trong Editor',close:'Đóng trang chỉnh sửa',done:'Hoàn thành'
} as const;
