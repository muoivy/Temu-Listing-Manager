/* Built locally from modular TypeScript; sources are in src/ */
(()=>{
'use strict';
const modules={0:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const extractor_1 = require("../product-capture/extractor");
const model_1 = require("../product-capture/model");
const element = (id) => document.getElementById(id);
let tabId, fields;
function status(text, kind = '') {
    const node = element('state');
    node.className = kind;
    node.textContent = text;
}
function show(fieldsToShow, url) {
    const normalized = (0, model_1.normalizeProductCapture)(fieldsToShow, url);
    element('preview').hidden = false;
    element('product-name').textContent = normalized.title;
    element('shop-name').textContent = normalized.shopName;
    element('goods-id').textContent = normalized.sourceGoodsId;
    element('mall-id').textContent = normalized.mallId;
    element('price').textContent = normalized.priceText ?? '';
    element('image-count').textContent = String(normalized.imageUrls?.length ?? 0);
    const image = element('product-image');
    image.src = normalized.imageUrl;
    image.referrerPolicy = 'no-referrer';
}
async function currentTab() {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const active = tabs.find(t => t.id !== undefined);
    if (!active)
        throw new Error('Không tìm thấy tab đang mở.');
    return active;
}
async function inspect() {
    try {
        const active = await currentTab();
        if (!active.url || !(0, model_1.isTemuDetailPage)(active.url))
            throw new Error('Mở một trang chi tiết sản phẩm trên www.temu.com để Get.');
        tabId = active.id;
        const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tabId }, world: 'MAIN', func: extractor_1.extractCurrentTemuProduct });
        if (!result)
            throw new Error('Trang Temu chưa tải xong dữ liệu sản phẩm. Hãy reload trang.');
        fields = result;
        show(fields, active.url);
        element('get-product').disabled = false;
        status('Sẵn sàng: dữ liệu chỉ gồm ID, Title, Shop, giá và Gallery.');
    }
    catch (error) {
        status(error instanceof Error ? error.message : String(error), 'error');
    }
}
async function capture() {
    const button = element('get-product');
    if (!fields || tabId === undefined)
        return;
    button.disabled = true;
    try {
        // Product tab could navigate after the popup preview. The background validates again.
        const current = await chrome.tabs.get(tabId);
        if (!current.url)
            throw new Error('Tab đã đóng hoặc không còn đường dẫn sản phẩm.');
        (0, model_1.normalizeProductCapture)(fields, current.url);
        const response = await chrome.runtime.sendMessage({ channel: 'top-sales-manager/product-capture', type: 'SAVE_CAPTURE', tabId, fields });
        if (!response?.ok)
            throw new Error(response?.error?.message ?? 'Không thể lưu sản phẩm.');
        status(response.result === 'updated' ? 'Đã cập nhật sản phẩm hiện có; giữ nguyên ảnh đã chọn và giá nhập tay.' : 'Đã lưu sản phẩm mới vào Product Library.', 'success');
    }
    catch (error) {
        status(error instanceof Error ? error.message : String(error), 'error');
    }
    finally {
        button.disabled = false;
    }
}
async function openDashboard() {
    const url = chrome.runtime.getURL('dashboard.html');
    const tabs = await chrome.tabs.query({ url });
    const existing = tabs.find(t => t.id !== undefined);
    if (existing?.id !== undefined) {
        await chrome.tabs.update(existing.id, { active: true });
        if (existing.windowId !== undefined)
            await chrome.windows.update(existing.windowId, { focused: true });
    }
    else
        await chrome.tabs.create({ url });
    window.close();
}
element('get-product').addEventListener('click', () => { void capture(); });
element('open-dashboard').addEventListener('click', () => { void openDashboard(); });
void inspect();

},
1:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.extractCurrentTemuProduct = extractCurrentTemuProduct;
/** Self-contained for chrome.scripting.executeScript({world:'MAIN'}).
 * Only returns allowlisted, public-facing product data; never return rawData,
 * cookies, payment data, user information or network/session secrets.
 * Keep this function free from imported helpers and external closures.
 */
function extractCurrentTemuProduct() {
    const page = window.rawData;
    const store = page?.store ?? {};
    const goods = (store.goods ?? {});
    const moduleMap = (store.moduleMap ?? {});
    const mallModule = (moduleMap.mallModule ?? {});
    const mallData = mallModule.data?.mallData ?? {};
    const goodsId = String(goods.goodsId ?? '');
    const urlGoodsId = window.location.pathname.match(/-g-(\d{1,40})\.html$/i)?.[1] ?? '';
    const sameGoods = goodsId === urlGoodsId;
    // Do not use stale SSR state after a Temu SPA navigation.
    const safeGoods = sameGoods ? goods : {};
    const mallId = String(safeGoods.mallId ?? '');
    const moduleMallId = String(mallData.mallId ?? '');
    const gallery = Array.isArray(safeGoods.gallery)
        ? safeGoods.gallery.map((value, index) => {
            const row = value && typeof value === 'object' ? value : {};
            return { url: typeof row.url === 'string' ? row.url : '', priority: typeof row.priority === 'number' && Number.isInteger(row.priority) ? row.priority : index };
        }).filter(x => x.url).sort((a, b) => a.priority - b.priority).map(x => x.url).slice(0, 60)
        : [];
    const visiblePrice = document.querySelector('#goods_price ._14At0Pe5')?.textContent?.trim() ?? '';
    const visibleTitle = document.querySelector('h1 ._25g_jM0z')?.getAttribute('aria-label')
        || document.querySelector('h1 ._25g_jM0z')?.textContent?.trim() || '';
    return {
        pageUrl: window.location.href,
        goodsId: urlGoodsId === goodsId ? goodsId : '',
        // If two independent IDs disagree, send no ID and let the validator refuse.
        mallId: mallId && moduleMallId && mallId !== moduleMallId ? '' : mallId || moduleMallId,
        mallName: String(mallData.mallName ?? ''),
        title: String(visibleTitle || safeGoods.goodsName || ''),
        priceText: String(visiblePrice || safeGoods.minOnSalePriceStr || ''),
        gallery
    };
}

},
2:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.detailGoodsId = detailGoodsId;
exports.isTemuDetailPage = isTemuDetailPage;
exports.cleanGalleryUrls = cleanGalleryUrls;
exports.normalizeProductCapture = normalizeProductCapture;
const errors_1 = require("../shared/errors");
const models_1 = require("../database/models");
const paths_1 = require("../assets/paths");
const text = (value, length) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, length);
const digits = (value) => text(value, 42);
function detailGoodsId(url) {
    try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'https:' || !['temu.com', 'www.temu.com'].includes(parsed.hostname))
            return '';
        return parsed.pathname.match(/-g-(\d{1,40})\.html$/i)?.[1] ?? '';
    }
    catch {
        return '';
    }
}
function isTemuDetailPage(url) { return Boolean(detailGoodsId(url)); }
function cleanGalleryUrls(input) {
    if (!Array.isArray(input))
        return [];
    const result = [];
    for (const value of input.slice(0, 120)) {
        if (typeof value !== 'string' || value.length > 3000)
            continue;
        try {
            const normalized = (0, paths_1.normalizeTemuProductImageUrl)(value);
            const host = new URL(normalized).hostname.toLowerCase();
            // Image data is provided by the public Temu page; do not permit arbitrary hosts.
            if (!/^(?:img(?:-\d+|-eu(?:-\d+)?)?\.kwcdn\.com|img(?:-eu)?\.temucdn\.com)$/.test(host))
                continue;
            if (!result.includes(normalized))
                result.push(normalized);
            if (result.length >= 60)
                break;
        }
        catch { /* Ignore invalid or non-raster content. */ }
    }
    return result;
}
function normalizeProductCapture(fields, realTabUrl, now = new Date().toISOString()) {
    const goodsId = detailGoodsId(realTabUrl);
    if (!goodsId || detailGoodsId(text(fields.pageUrl, 2048)) !== goodsId)
        throw new errors_1.AppError('CAPTURE_PAGE_MISMATCH', 'Tab hiện tại không còn là trang chi tiết sản phẩm đã đọc. Hãy tải lại trang và Get lần nữa.');
    if (digits(fields.goodsId) !== goodsId)
        throw new errors_1.AppError('CAPTURE_GOODS_MISMATCH', 'Goods ID của trang và dữ liệu sản phẩm không khớp. Không lưu để tránh lấy nhầm sản phẩm.');
    const mallId = digits(fields.mallId);
    if (!/^\d{1,40}$/.test(mallId))
        throw new errors_1.AppError('CAPTURE_MALL_MISSING', 'Không tìm thấy Mall ID đáng tin cậy trên trang sản phẩm.');
    const shopName = text(fields.mallName, 150);
    if (!shopName)
        throw new errors_1.AppError('CAPTURE_SHOP_MISSING', 'Không tìm thấy tên shop bán sản phẩm.');
    const title = text(fields.title, 2000);
    if (!title)
        throw new errors_1.AppError('CAPTURE_TITLE_MISSING', 'Chưa đọc được tên sản phẩm.');
    const { price, priceText } = (0, models_1.normalizeVisiblePrice)(fields.priceText);
    if (price === null)
        throw new errors_1.AppError('CAPTURE_PRICE_MISSING', 'Chưa đọc được giá USD hợp lệ từ sản phẩm. Hãy kiểm tra biến thể và tải lại trang.');
    const imageUrls = cleanGalleryUrls(fields.gallery);
    if (!imageUrls.length)
        throw new errors_1.AppError('CAPTURE_GALLERY_EMPTY', 'Không tìm thấy hình ảnh chính thuộc gallery sản phẩm.');
    const productUrl = new URL(realTabUrl);
    productUrl.search = '';
    productUrl.hash = '';
    return {
        key: `${mallId}:${goodsId}`, mallId, sourceGoodsId: goodsId, shopName,
        scanId: `capture-${crypto.randomUUID()}`, rank: 0, sold: 0, soldText: '',
        title, imageUrl: imageUrls[0], imageUrls,
        price, priceText, productUrl: productUrl.href, scannedAt: now,
        captureMethod: 'product-detail', capturedAt: now
    };
}

},
3:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppError = void 0;
exports.toIssue = toIssue;
class AppError extends Error {
    code;
    detail;
    retryable;
    constructor(code, message, detail, retryable = true) {
        super(message);
        this.code = code;
        this.detail = detail;
        this.retryable = retryable;
        this.name = 'AppError';
    }
}
exports.AppError = AppError;
function toIssue(error, step) {
    if (error instanceof AppError)
        return { code: error.code, message: error.message, detail: error.detail, retryable: error.retryable, step };
    if (error && typeof error === 'object' && 'code' in error && 'message' in error)
        return { ...error, step: step ?? error.step };
    return { code: 'UNEXPECTED_ERROR', message: error instanceof Error ? error.message : String(error), retryable: true, step };
}

},
4:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isTemuShopUrl = isTemuShopUrl;
exports.pageMallId = pageMallId;
exports.normalizeVisiblePrice = normalizeVisiblePrice;
exports.normalizeScan = normalizeScan;
exports.validateSelectionOrder = validateSelectionOrder;
const errors_1 = require("../shared/errors");
const paths_1 = require("../assets/paths");
const scan_mode_1 = require("../scanner/scan-mode");
function isTemuShopUrl(value) {
    try {
        const u = new URL(value);
        return u.protocol === 'https:' && (u.hostname === 'temu.com' || u.hostname.endsWith('.temu.com')) && (u.pathname.endsWith('/mall.html') || /-m-\d+\.html$/i.test(u.pathname) || u.searchParams.has('mall_id'));
    }
    catch {
        return false;
    }
}
function pageMallId(value) {
    try {
        const u = new URL(value);
        return u.searchParams.get('mall_id') || u.pathname.match(/-m-(\d+)\.html/i)?.[1] || '';
    }
    catch {
        return '';
    }
}
const trim = (input, max = 500) => String(input ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
/** Validate the USD price text supplied by the public product-card scanner.
 * Never infer a price from another part of the card (e.g. market price).
 */
function normalizeVisiblePrice(input) {
    const priceText = trim(input, 60);
    if (!/^\$\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/.test(priceText))
        return { price: null, priceText: '' };
    const price = Number(priceText.replace(/[$,\s]/g, ''));
    return Number.isFinite(price) && price >= 0 ? { price, priceText } : { price: null, priceText: '' };
}
const https = (input) => {
    try {
        const u = new URL(String(input));
        return u.protocol === 'https:' ? u.href : '';
    }
    catch {
        return '';
    }
};
function normalizeScan(raw, senderUrl) {
    if (!isTemuShopUrl(senderUrl))
        throw new errors_1.AppError('SCAN_ORIGIN_INVALID', 'Scan results must come from a Temu shop tab.');
    const mallId = trim(raw.mallId, 40);
    if (!/^\d{1,40}$/.test(mallId) || pageMallId(senderUrl) !== mallId)
        throw new errors_1.AppError('SCAN_MALL_MISMATCH', 'The scan does not belong to the current Temu shop tab.');
    if (raw.sortMode !== scan_mode_1.ACTIVE_SCAN_MODE)
        throw new errors_1.AppError('SCAN_MODE_INVALID', 'Expected an All items research scan.');
    const results = Array.isArray(raw.products) ? raw.products : [];
    if (results.length > 15000)
        throw new errors_1.AppError('SCAN_TOO_LARGE', 'Scan contains too many products.');
    const scanId = typeof raw.scanId === 'string' && /^[0-9a-z-]{20,64}$/i.test(raw.scanId) ? raw.scanId : crypto.randomUUID();
    const capturedAt = typeof raw.capturedAt === 'string' && Number.isFinite(Date.parse(raw.capturedAt)) ? raw.capturedAt : new Date().toISOString();
    const shopName = trim(raw.shopName, 150) || `Mall ${mallId}`;
    const products = [];
    const keys = new Set();
    for (const row of results) {
        if (!row || typeof row !== 'object')
            continue;
        const p = row;
        const sourceGoodsId = trim(p.goodsId, 40);
        const sold = Number(p.sold);
        if (!/^\d{1,40}$/.test(sourceGoodsId) || !Number.isFinite(sold) || sold < 0)
            continue;
        const title = trim(p.title, 2000);
        const productUrl = https(p.productUrl);
        const extractedImageUrl = https(p.imageUrl);
        let imageUrl = extractedImageUrl;
        if (extractedImageUrl) {
            try {
                imageUrl = (0, paths_1.normalizeTemuProductImageUrl)(extractedImageUrl);
            }
            catch {
                imageUrl = '';
            }
        }
        if (!title || !productUrl || !/(^|\.)temu\.com$/i.test(new URL(productUrl).hostname))
            continue;
        const key = `${mallId}:${sourceGoodsId}`;
        if (keys.has(key))
            continue;
        keys.add(key);
        const { price, priceText } = normalizeVisiblePrice(p.priceText);
        products.push({ key, mallId, sourceGoodsId, shopName, scanId, rank: Number(p.rank) || 0, sold, soldText: trim(p.soldText, 60), title, imageUrl, price, priceText, productUrl, scannedAt: capturedAt, scanMode: scan_mode_1.ACTIVE_SCAN_MODE });
    }
    const ordered = (0, scan_mode_1.sortScannedRows)(products);
    ordered.forEach((p, i) => { p.rank = i + 1; });
    if (!ordered.length)
        throw new errors_1.AppError('NO_PRODUCTS', 'No shop products were found.');
    const complete = raw.scanComplete !== false;
    const warning = complete ? '' : trim(raw.scanWarning, 500) || 'See more did not finish; these scan results may be incomplete.';
    return { session: { scanId, mallId, shopName, pageUrl: senderUrl, capturedAt, scanMode: scan_mode_1.ACTIVE_SCAN_MODE, productsCount: ordered.length, productsWithSold: ordered.filter(p => p.sold > 0).length, seeMoreClicks: Math.max(0, Math.min(1000, Number(raw.seeMoreClicks) || 0)), complete, warning }, products: ordered };
}
function validateSelectionOrder(products) {
    if (new Set(products.map(p => p.key)).size !== products.length)
        throw new errors_1.AppError('DUPLICATE_SOURCE', 'Duplicate products were selected.');
    if (new Set(products.map(p => p.mallId)).size > 1)
        throw new errors_1.AppError('MULTIPLE_SHOPS', 'Select products from one competitor shop at a time.');
    return [...products]; // Dashboard sends a frozen priority order for this batch.
}

},
5:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateLocalPath = validateLocalPath;
exports.validateImageUrl = validateImageUrl;
exports.imageOriginPattern = imageOriginPattern;
exports.normalizeTemuProductImageUrl = normalizeTemuProductImageUrl;
const errors_1 = require("../shared/errors");
const IMAGE_EXTENSION = /\.(?:jpe?g|png|webp|bmp|avif)$/i;
/** Resolve a filename under root/Goods ID; keep existing GoodsID/path references compatible. */
function validateLocalPath(value, goodsId) {
    if (!/^\d{1,30}$/.test(goodsId))
        throw new errors_1.AppError('GOODS_ID_INVALID', 'Goods ID must be digits stored as plain text.');
    const path = value.trim();
    if (!path)
        return [];
    if (/^[\\/]|^[A-Za-z]:|^[a-z][a-z0-9+.-]*:/i.test(path) || /[\u0000-\u001f]/.test(path)) {
        throw new errors_1.AppError('IMAGE_PATH_INVALID', 'For LOCAL, use one image filename per line. The Goods ID folder is added automatically.', 'Example: 01-main.png');
    }
    const parts = path.replace(/\\/g, '/').split('/');
    if (parts.some(part => !part || part === '.' || part === '..')) {
        throw new errors_1.AppError('IMAGE_PATH_INVALID', 'Image filenames and legacy paths cannot contain empty, "." or ".." segments.');
    }
    if (parts.length === 1)
        parts.unshift(goodsId);
    else if (parts[0] !== goodsId)
        throw new errors_1.AppError('IMAGE_FOLDER_MISMATCH', 'A legacy image path must start with this row’s Goods ID. You can enter just the filename instead.', path);
    if (!IMAGE_EXTENSION.test(parts[parts.length - 1]))
        throw new errors_1.AppError('IMAGE_FORMAT_UNSUPPORTED', 'Use JPG, JPEG, PNG, WEBP, BMP or AVIF images.', path);
    return parts;
}
function isPublicHostname(hostname) {
    const host = hostname.toLowerCase().replace(/\.$/, '');
    if (host === 'localhost' || /\.(?:localhost|local|internal|lan|home|test|invalid)$/.test(host))
        return false;
    // Do not resolve arbitrary local network names or permit literal IP endpoints.
    if (!host.includes('.') || host.startsWith('[') || /^\d+(?:\.\d+){3}$/.test(host))
        return false;
    return /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(host);
}
function validateImageUrl(value) {
    let url;
    try {
        url = new URL(value);
    }
    catch {
        throw new errors_1.AppError('IMAGE_URL_INVALID', 'An image URL is invalid. Use a direct HTTPS image link.');
    }
    if (url.protocol !== 'https:' || url.username || url.password || !isPublicHostname(url.hostname) || (url.port && url.port !== '443')) {
        throw new errors_1.AppError('IMAGE_URL_INVALID', 'Image URLs must use HTTPS on a public hostname, without credentials or a custom port.');
    }
    return url;
}
function imageOriginPattern(value) { return `${validateImageUrl(value).origin}/*`; }
/**
 * Temu product-card thumbnails may use a kwcdn imageView2 transformation to
 * request a resized AVIF while the source file is a full-size PNG/JPEG.
 * Drop ONLY the known, unsigned transformation on the known image host and an
 * explicit raster-image pathname. Never strip arbitrary URL query strings:
 * other hosts and even other kwcdn URLs may require signed parameters.
 */
function normalizeTemuProductImageUrl(value) {
    const url = validateImageUrl(value);
    const isTemuImageHost = url.hostname.toLowerCase() === 'img.kwcdn.com';
    const hasRasterPath = /\.(?:png|jpe?g|webp|bmp)$/i.test(url.pathname);
    const isImageViewTransformation = /^\?imageView2(?:\/|$)/i.test(url.search);
    if (isTemuImageHost && hasRasterPath && isImageViewTransformation) {
        url.search = '';
    }
    url.hash = '';
    return url.href;
}

},
6:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ACTIVE_SCAN_MODE = void 0;
exports.sortScannedRows = sortScannedRows;
exports.ACTIVE_SCAN_MODE = 'All items';
function sortScannedRows(rows) {
    return [...rows].sort((a, b) => a.rank - b.rank || a.sourceGoodsId.localeCompare(b.sourceGoodsId));
}

}};
const deps={"0":{"../product-capture/extractor":1,"../product-capture/model":2},"1":{},"2":{"../shared/errors":3,"../database/models":4,"../assets/paths":5},"3":{},"4":{"../shared/errors":3,"../assets/paths":5,"../scanner/scan-mode":6},"5":{"../shared/errors":3},"6":{}};
const cache={};
function load(id){if(cache[id])return cache[id].exports;const m={exports:{}};cache[id]=m;modules[id]((s)=>{const dep=deps[id][s];if(dep===undefined)throw Error('Missing module '+s);return load(dep);},m,m.exports);return m.exports;}
load(0);
})();
