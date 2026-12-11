/* Built locally from modular TypeScript; sources are in src/ */
(()=>{
'use strict';
const modules={0:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const operations_workflow_1 = require("../seller/operations-workflow");
const config_1 = require("../shared/config");
const ui_vi_1 = require("../shared/ui-vi");
const paths_1 = require("../assets/paths");
const competitor_1 = require("../pricing/competitor");
const price_update_ui_1 = require("./price-update-ui");
const pagination_1 = require("./pagination");
const seller_session_selection_1 = require("./seller-session-selection");
const initial_target_preview_1 = require("./initial-target-preview");
const initial_queue_overlay_1 = require("./initial-queue-overlay");
const gallery_manager_1 = require("./gallery-manager");
const product_merge_1 = require("../database/product-merge");
const filter_sort_1 = require("../library/filter-sort");
const $ = (id) => document.getElementById(id);
let latest = { ok: true };
let allProducts = [];
let visibleProducts = [];
let pageProducts = [];
let libraryPage = 1;
let competitorSettings = { ...competitor_1.DEFAULT_COMPETITOR_PRICING };
const chosen = new Set();
// Independent, transient checkbox selection for deleting research rows.
// Never mix it with the durable Seller listing selection.
const deleteChosen = new Set();
let deleteMode = false;
let galleryManager;
let selectedShop = '';
let sellerMallId = '';
let submittedIds = new Set();
let busy = false;
let lastFingerprint = '';
let sellerOpsSnapshot;
let sellerOpsPage = 1;
let lastInlineQueueRevision = '';
let priceViewActive = false;
let priceSelectionKey = '';
let lastPriceRevision = '';
const priceChosen = new Set();
let sellerWorkspaceChosenByUser = false;
/** The initial Seller target preview is derived from the existing saved Queue
 * targets. It does not create another listing queue or another scan command. */
let initialSellerPreview;
let sellerOpsStage = '';
let sellerOpsQuery = '';
let sellerTabsCache = [];
let activeSellerTabId;
const selectedSellerTab = () => sellerTabsCache.find(tab => tab.id === activeSellerTabId && tab.identity);
const selectedSellerMall = () => selectedSellerTab()?.identity;
const SELLER_OP_PAGE_SIZE = 25;
// Three workspace actions share one UI. The initial action calls SCAN_SELLER,
// but only the original confirmed Start button may create an editing batch.
const SELLER_ACTION_BUTTONS = ['ops-initial', 'ops-inactive-edit', 'ops-price'];
const selectedKey = 'topSalesManagerDashboardSelection';
const isSubmitted = (p) => submittedIds.has(p.sourceGoodsId);
const formatN = (n) => new Intl.NumberFormat('en-US').format(n);
const txt = (id, value) => { $(id).textContent = String(value ?? ''); };
const message = (value, kind = 'normal') => {
    const node = $('banner');
    node.textContent = value;
    node.className = 'banner' + (kind === 'normal' ? '' : ` ${kind}`);
};
const safeHref = (value) => { try {
    const u = new URL(value);
    return u.protocol === 'https:' && (u.hostname === 'temu.com' || u.hostname.endsWith('.temu.com')) ? u.href : '';
}
catch {
    return '';
} };
const elem = (tag, cls, text) => { const e = document.createElement(tag); if (cls)
    e.className = cls; if (text !== undefined)
    e.textContent = text; return e; };
const saveChosen = () => { void chrome.storage.local.set({ [selectedKey]: [...chosen] }); };
async function send(command) {
    try {
        const response = await chrome.runtime.sendMessage({ channel: 'top-sales-manager/dashboard', command });
        if (!response || typeof response.ok !== 'boolean')
            throw new Error('Không nhận được phản hồi từ extension. Hãy tải lại extension.');
        if (!response.ok)
            throw new Error((0, ui_vi_1.issueVi)(response.error?.code, response.error?.message));
        return response;
    }
    catch (error) {
        throw new Error(error instanceof Error ? error.message : String(error));
    }
}
async function action(fn) {
    if (busy)
        return;
    busy = true;
    disableButtons();
    try {
        await fn();
    }
    catch (error) {
        message(error instanceof Error ? error.message : String(error), 'error');
    }
    finally {
        busy = false;
        disableButtons();
    }
}
function disableButtons() {
    const s = latest.state;
    const running = s?.status === 'Running' || s?.status === 'Pausing';
    const priceLocked = (0, price_update_ui_1.priceQueueLocksSeller)(latest.priceUpdate);
    const bound = Boolean(selectedSellerMall());
    const correctBatch = !s?.sellerMallId || s.sellerMallId === sellerMallId;
    for (const id of ['reload-seller-tabs', 'ops-initial', 'ops-inactive-edit', 'ops-price'])
        $(id).disabled = busy || running || (priceLocked && id !== 'ops-price') || (id === 'reload-seller-tabs' && ['Paused', 'Ready'].includes(s?.status ?? '')) || (id !== 'reload-seller-tabs' && !bound);
    for (const id of ['scan-all', 'start', 'reset', 'save-delays', 'backup', 'export-log'])
        ($(id)).disabled = busy || (id === 'scan-all' && latest.scan?.status === 'running') || ((id === 'start' || id === 'reset') && running) || (id === 'start' && !bound);
    $('start').disabled ||= priceLocked;
    $('pause').disabled = busy || s?.status !== 'Running';
    $('resume').disabled = busy || priceLocked || !correctBatch || s?.status !== 'Paused' || s.items.some(i => i.status === 'Error');
    $('retry').disabled = busy || priceLocked || !correctBatch || s?.status !== 'Paused' || !s.items.some(i => i.status === 'Error' && !i.submitAttempted);
    $('check-result').disabled = busy || priceLocked || !correctBatch || s?.status !== 'Paused' || !s.items.some(i => i.submitAttempted && !i.submitConfirmed && i.status === 'Error');
    const deleteBlocked = priceLocked || ['Running', 'Pausing', 'Paused', 'Ready'].includes(s?.status ?? '') || latest.scan?.status === 'running';
    $('delete-mode').disabled = busy || deleteBlocked;
    $('delete-selected').disabled = busy || deleteBlocked || !deleteMode || deleteChosen.size === 0;
    // A saved checkpoint must be resumed/retried, never overwritten by a new Start.
    $('start').disabled ||= deleteMode || !correctBatch || Boolean(s?.batchId && ['Running', 'Pausing', 'Ready', 'Paused'].includes(s.status));
    const opsRows = priceViewActive ? (0, price_update_ui_1.filterPriceItems)((0, price_update_ui_1.pricePlanForMall)(latest.priceUpdate, sellerMallId)?.items ?? [], sellerOpsStage, sellerOpsQuery) : sellerOpsSnapshot
        ? (0, operations_workflow_1.filterSellerWorkflow)(sellerOpsSnapshot.products, sellerOpsStage, sellerOpsQuery)
        : initialSellerPreview ? (0, initial_target_preview_1.filterInitialTargetRows)((0, initial_target_preview_1.initialTargetPreviewRows)(initialSellerPreview.targets), sellerOpsQuery) : [];
    const opsTotalPages = Math.max(1, Math.ceil(opsRows.length / SELLER_OP_PAGE_SIZE));
    $('ops-prev').disabled = busy || sellerOpsPage <= 1;
    $('ops-next').disabled = busy || sellerOpsPage >= opsTotalPages;
    renderPriceControls();
}
function currentFilters() {
    return {
        shopId: selectedShop,
        query: $('search-products').value,
        sold: $('sold-filter').value,
        minimumSold: (0, filter_sort_1.readOptionalNumber)($('minimum-sold').value),
        minimumPrice: (0, filter_sort_1.readOptionalNumber)($('minimum-price').value),
        maximumPrice: (0, filter_sort_1.readOptionalNumber)($('maximum-price').value),
        listing: $('listing-filter').value,
        sort: $('sort-products').value
    };
}
function filtered() {
    const filters = currentFilters();
    const invalid = filters.minimumPrice !== null && filters.maximumPrice !== null && filters.minimumPrice > filters.maximumPrice;
    const warning = $('filter-warning');
    warning.hidden = !invalid;
    warning.textContent = invalid ? 'Giá thấp nhất không được lớn hơn giá cao nhất. Hãy sửa khoảng giá để xem kết quả.' : '';
    return invalid ? [] : (0, filter_sort_1.filterLibraryProducts)(allProducts, filters, submittedIds);
}
function updateFilterSummary() {
    const soldCount = visibleProducts.filter(p => p.sold > 0).length;
    const pricedCount = visibleProducts.filter(p => typeof p.price === 'number' && Number.isFinite(p.price)).length;
    txt('filter-summary', `${formatN(visibleProducts.length)} phù hợp / ${formatN(allProducts.length)} tổng cộng · ${formatN(soldCount)} có lượt bán · ${formatN(pricedCount)} có giá`);
}
function updateSelectedCount() {
    let selectionChanged = false;
    const allowedKeys = new Set(allProducts.filter(p => !isSubmitted(p)).map(p => p.key));
    for (const key of [...chosen])
        if (!allowedKeys.has(key)) {
            chosen.delete(key);
            selectionChanged = true;
        }
    if (selectionChanged)
        saveChosen();
    const validKeys = new Set(allProducts.map(p => p.key));
    for (const key of [...deleteChosen])
        if (!validKeys.has(key))
            deleteChosen.delete(key);
    const count = chosen.size;
    txt('stat-selected', formatN(count));
    txt('selection-badge', deleteMode ? `${deleteChosen.size} sẽ xóa` : `${count} đã chọn`);
    txt('library-selection-hint', deleteMode
        ? 'Chế độ xóa: chọn sản phẩm trên mọi trang theo bộ lọc hiện tại. Các lựa chọn này KHÔNG dùng để đăng bán.'
        : 'Chế độ đăng bán: Chọn tất cả kết quả lọc sẽ chọn trên mọi trang. Những mục đã chọn vẫn được giữ khi thay đổi bộ lọc.');
    txt('delete-mode', deleteMode ? 'Hủy xóa' : 'Xóa sản phẩm');
    txt('delete-selected', `Xóa mục đã chọn (${deleteChosen.size})`);
    $('delete-selected').hidden = !deleteMode;
    txt('start', `Đăng lên shop của tôi (${count})`);
    const visible = deleteMode ? pageProducts : pageProducts.filter(p => !isSubmitted(p) && Boolean(p.imageUrl));
    const selected = deleteMode ? deleteChosen : chosen;
    const check = $('select-visible');
    check.checked = Boolean(visible.length) && visible.every(p => selected.has(p.key));
    check.indeterminate = visible.some(p => selected.has(p.key)) && !check.checked;
    check.title = deleteMode ? 'Chọn sản phẩm đã quét trong trang để xóa' : 'Chọn sản phẩm có thể đăng trong trang này';
    disableButtons();
}
function renderProducts() {
    visibleProducts = filtered();
    updateFilterSummary();
    const pageView = (0, pagination_1.paginate)(visibleProducts, libraryPage, pagination_1.LIBRARY_PAGE_SIZE);
    libraryPage = pageView.page;
    pageProducts = pageView.rows;
    const body = $('product-rows');
    body.replaceChildren();
    if (!visibleProducts.length) {
        const row = elem('tr'), td = elem('td', 'empty', 'Không có sản phẩm phù hợp. Hãy quét shop đối thủ hoặc điều chỉnh bộ lọc.');
        td.setAttribute('colspan', '7');
        row.append(td);
        body.append(row);
    }
    const fragment = document.createDocumentFragment();
    for (const p of pageProducts) {
        const tr = elem('tr', 'library-item-row');
        const t1 = elem('td'), box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = deleteMode ? deleteChosen.has(p.key) : (chosen.has(p.key) && !isSubmitted(p));
        tr.classList.toggle('is-selected', box.checked);
        tr.classList.toggle('is-submitted', isSubmitted(p));
        box.disabled = !deleteMode && (isSubmitted(p) || !p.imageUrl);
        box.title = deleteMode ? 'Chọn để xóa khỏi Thư viện sản phẩm' : box.disabled ? 'Không thể đăng sản phẩm này vào shop hiện tại' : 'Chọn để đăng lên Seller';
        box.setAttribute('aria-label', `Chọn sản phẩm: ${p.title}`);
        box.addEventListener('change', () => {
            const selected = deleteMode ? deleteChosen : chosen;
            box.checked ? selected.add(p.key) : selected.delete(p.key);
            tr.classList.toggle('is-selected', box.checked);
            if (!deleteMode)
                saveChosen();
            updateSelectedCount();
        });
        t1.append(box);
        // Library cards stay within the existing Seller-compatible table.
        // Keep product actions inline: a gallery button must not stretch to a full-width row.
        const t2 = elem('td', 'library-product-column'), flex = elem('div', 'product-cell'), image = document.createElement('img');
        image.className = 'thumb';
        image.alt = '';
        image.loading = 'lazy';
        image.referrerPolicy = 'no-referrer';
        try {
            if (p.imageUrl.startsWith('https://'))
                image.src = p.imageUrl;
        }
        catch { /* Keep placeholder */ }
        const copy = elem('div', 'product-copy');
        const link = document.createElement('a');
        link.className = 'product-title';
        link.textContent = p.title;
        link.title = p.title;
        const href = safeHref(p.productUrl);
        if (href) {
            link.href = href;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
        }
        else
            link.removeAttribute('href');
        const meta = elem('div', 'library-product-meta');
        meta.append(elem('span', 'library-shop-name', p.shopName), elem('span', 'library-meta-separator', '·'), elem('span', 'product-id', `Goods ID ${p.sourceGoodsId}`));
        const tools = elem('div', 'library-product-tools');
        if (p.captureMethod === 'product-detail')
            tools.append(elem('span', 'capture-source-badge', 'Get từ chi tiết'));
        const galleryCount = (0, product_merge_1.galleryForProduct)(p).length;
        if (galleryCount) {
            const kept = (0, product_merge_1.selectedGalleryForProduct)(p).length;
            const galleryButton = document.createElement('button');
            galleryButton.type = 'button';
            galleryButton.className = 'gallery-open-button';
            galleryButton.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m3 16 5-5 4 4 3-3 6 6"/></svg>';
            galleryButton.append(document.createTextNode(kept === galleryCount ? `${galleryCount} ảnh` : `${kept}/${galleryCount} ảnh`));
            galleryButton.setAttribute('aria-label', `Mở bộ ảnh sản phẩm (${kept} trong ${galleryCount} ảnh được giữ)`);
            galleryButton.title = 'Xem ảnh, chọn Main Image và loại ảnh không cần dùng khi Listing';
            galleryButton.addEventListener('click', () => galleryManager?.open(p));
            tools.append(galleryButton);
        }
        copy.append(link, meta, tools);
        flex.append(image, copy);
        t2.append(flex);
        const t3 = elem('td', 'sold', p.soldText || (p.sold > 0 ? `${formatN(p.sold)} đã bán` : '—'));
        if (!p.soldText && p.sold === 0)
            t3.title = 'Sản phẩm đối thủ không hiển thị số lượt bán.';
        const hasPrice = typeof p.price === 'number' && Number.isFinite(p.price);
        const tPrice = elem('td', hasPrice ? 'price' : 'price missing', hasPrice ? (p.priceText || new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(p.price)) : '—');
        if (!hasPrice)
            tPrice.title = 'Chưa lưu được giá. Hãy quét lại shop để lấy giá đang hiển thị.';
        const computed = (0, competitor_1.basePriceForLibraryProduct)(p.price, p.pricing?.manualBasePrice, competitorSettings);
        const tSuggested = elem('td', 'suggested-base-cell');
        const control = elem('div', 'base-input-wrap');
        const dollar = elem('span', 'base-dollar', '$');
        const input = document.createElement('input');
        input.type = 'number';
        input.min = '0.01';
        input.max = '1000000';
        input.step = '0.01';
        input.inputMode = 'decimal';
        input.className = 'base-price-input' + (computed.origin === 'manual' ? ' manual' : '');
        input.value = computed.value === null ? '' : computed.value.toFixed(2);
        input.placeholder = '—';
        input.title = computed.origin === 'manual' ? 'Giá Base đã nhập thủ công.' : computed.origin === 'estimated' ? 'Giá Base cần nhập Seller, tính theo promotion và phí trong thiết lập giá đối thủ đã lưu; làm tròn lên 2 chữ số, chưa đối chiếu giá vốn.' : 'Không thể ước tính tự động; nhập giá Base thủ công nếu biết.';
        input.setAttribute('aria-label', `Giá Base đề xuất cho ${p.title}`);
        input.addEventListener('change', () => {
            void action(async () => {
                const raw = input.value.trim();
                const next = raw === '' ? null : (0, competitor_1.validateBaseOverride)(Number(raw));
                await send({ type: 'SET_SUGGESTED_BASE', sourceKey: p.key, basePrice: next });
                await refresh();
                message(next === null ? 'Đã đưa giá Base đề xuất về chế độ tự tính.' : 'Đã lưu giá Base nhập thủ công.', 'success');
            });
        });
        control.append(dollar, input);
        tSuggested.append(control);
        const notes = elem('div', 'base-price-meta');
        const origin = elem('span', `base-origin ${computed.origin}`, computed.origin === 'manual' ? 'Thủ công' : computed.origin === 'estimated' ? 'Ước tính' : 'Chưa có ước tính');
        const reset = document.createElement('button');
        reset.type = 'button';
        reset.className = 'base-reset';
        reset.textContent = 'Tự tính';
        reset.title = 'Xóa giá nhập tay và dùng giá ước tính từ đối thủ.';
        reset.disabled = computed.origin !== 'manual';
        reset.addEventListener('click', () => {
            void action(async () => {
                await send({ type: 'SET_SUGGESTED_BASE', sourceKey: p.key, basePrice: null });
                await refresh();
                message('Đã đưa giá Base đề xuất về chế độ tự tính.', 'success');
            });
        });
        notes.append(origin, reset);
        tSuggested.append(notes);
        const directOnly = p.captureMethod === 'product-detail' && p.rank === 0;
        const t4 = elem('td', 'rank', directOnly ? 'Get' : `#${p.rank}`);
        t4.title = directOnly ? 'Được Get trực tiếp từ trang chi tiết sản phẩm.' : 'Thứ tự sản phẩm trên shop tại lần quét gần nhất.';
        const t5 = elem('td'), status = elem('span', isSubmitted(p) ? 'pill used' : !p.imageUrl ? 'pill warn' : 'pill', isSubmitted(p) ? 'Đã Submit' : !p.imageUrl ? 'Thiếu hình ảnh' : 'Có thể đăng');
        t5.append(status);
        tr.append(t1, t2, t3, tPrice, tSuggested, t4, t5);
        fragment.append(tr);
    }
    body.append(fragment);
    txt('list-count', `Đang hiển thị ${pageView.from}–${pageView.to} / ${formatN(pageView.total)} sản phẩm${selectedShop ? ' của shop này' : ''}. ${formatN(deleteMode ? deleteChosen.size : chosen.size)} đã chọn ${deleteMode ? 'để xóa' : 'để đăng'} trên tất cả trang.`);
    renderLibraryPagination(pageView.page, pageView.totalPages);
    updateSelectedCount();
}
/** Pagination never changes checkbox selection, shop filter, or listing queue. */
function renderLibraryPagination(page, totalPages) {
    const container = $('library-page-numbers');
    container.replaceChildren();
    $('library-prev').disabled = page === 1;
    $('library-next').disabled = page === totalPages;
    txt('library-page-status', `Trang ${page} / ${totalPages} · ${pagination_1.LIBRARY_PAGE_SIZE} sản phẩm/trang`);
    for (const n of (0, pagination_1.pageNumbers)(page, totalPages)) {
        if (n === '...') {
            container.append(elem('span', 'page-ellipsis', '…'));
            continue;
        }
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = String(n);
        button.className = 'button page-number' + (n === page ? ' current' : '');
        if (n === page)
            button.setAttribute('aria-current', 'page');
        button.addEventListener('click', () => goLibraryPage(n));
        container.append(button);
    }
}
function goLibraryPage(page) {
    libraryPage = page;
    renderProducts();
    $('library-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function renderShops() {
    const shops = new Map();
    for (const p of allProducts)
        shops.set(p.mallId, p.shopName);
    const select = $('shop-filter'), current = selectedShop;
    select.replaceChildren();
    select.add(new Option('Tất cả shop đã lưu', ''));
    for (const [id, label] of shops)
        select.add(new Option(`${label} (${id})`, id));
    if (current && shops.has(current))
        select.value = current;
    else if (shops.size === 1) {
        selectedShop = [...shops.keys()][0];
        select.value = selectedShop;
    }
    else {
        selectedShop = '';
        select.value = '';
    }
}
function renderQueue(state, targets, scan) {
    const eligible = scan?.complete ? (targets?.filter(t => t.eligible).length ?? 0)
        : state?.batchId && state.sellerMallId === sellerMallId
            ? state.targets.filter(t => t.eligible).length : 0;
    txt('stat-eligible', formatN(eligible));
    txt('target-status', scan?.complete
        ? `${eligible} mục · ${formatN(scan.rowsScanned)} dòng / ${scan.pagesScanned} trang${scan.totalRows !== undefined ? ` · Tổng ${scan.totalRows}` : ''}`
        : state?.batchId && state.sellerMallId === sellerMallId && state.targets.length
            ? `${state.targets.filter(t => t.eligible).length} mục đã lưu`
            : 'Chưa quét Seller Incomplete.');
    const items = state?.items ?? [], success = items.filter(i => i.status === 'Success').length, issues = items.filter(i => i.status === 'Error').length;
    txt('stat-submitted', formatN(success));
    txt('queue-state', `${ui_vi_1.QUEUE_STATE_VI[state?.status ?? 'Idle'] ?? 'Chưa chạy'} · ${items.length} nguồn`);
    txt('queue-note', state?.issue ? (0, ui_vi_1.issueVi)(state.issue.code, state.issue.message) : (0, ui_vi_1.noticeVi)(state?.notice) || (issues ? `${issues} mục lỗi` : 'Chọn nguồn rồi đăng lên shop.'));
    const total = items.length, pct = total ? success / total * 100 : 0;
    $('progress-bar').style.width = `${pct}%`;
    txt('progress-label', `${success} / ${total} đã Submit · ${state?.skippedTargets.length ?? 0} bỏ qua`);
    const active = items.find(i => i.status === 'Running' || i.status === 'Error' || i.status === 'Paused');
    txt('step-label', active ? `${config_1.STEP_LABELS[active.step]}${active.error ? ' — ' + active.error.code : ''}` : 'Chưa chạy');
    // The Seller Goods ID table is now the only per-item view. Its rows are
    // re-rendered on a changed checkpoint, not on every 4-second Mall sync.
    if (document.activeElement !== $('step-delay'))
        $('step-delay').value = String((state?.timing.stepDelayMs ?? 3000) / 1000);
    if (document.activeElement !== $('item-delay'))
        $('item-delay').value = String((state?.timing.itemDelayMs ?? 5000) / 1000);
    const revisionKey = JSON.stringify([sellerMallId, state?.batchId, state?.revision, state?.status,
        state?.items.length, state?.skippedTargets.length]);
    if (initialSellerPreview && initialSellerPreview.sellerMallId === sellerMallId &&
        revisionKey !== lastInlineQueueRevision) {
        lastInlineQueueRevision = revisionKey;
        renderSellerOperations();
    }
}
function updateOverview(result) {
    // A polling response started before a button action must not restore an older price checkpoint.
    if (latest.priceUpdate && result.priceUpdate && result.priceUpdate.revision < latest.priceUpdate.revision)
        result = { ...result, priceUpdate: latest.priceUpdate };
    latest = result;
    allProducts = result.products ?? [];
    synchronizePriceSelection();
    submittedIds = new Set(result.submittedSourceGoodsIds ?? []);
    const estimatedFee = competitorSettings.estimatedAddOnUsd.toFixed(2);
    const difference = competitorSettings.targetDifferenceUsd.toFixed(2);
    const formula = competitorSettings.model === 'base-plus-add-on'
        ? `Không chạy promotion: Giá Base tự tính = Giá đối thủ - $${estimatedFee} phí cộng thêm dự kiến - $${difference} mức chênh lệch mục tiêu.`
        : `Giá Base trước promotion = (Giá đối thủ - $${estimatedFee} phí cộng thêm dự kiến - $${difference} mức chênh lệch mục tiêu) / (1 - ${competitorSettings.promotionPercent}% promotion shop mình).`;
    txt('competitor-formula-note', formula + ' Làm tròn lên 2 chữ số. Chỉ ước tính; giá Temu hiển thị và lợi nhuận thực tế có thể khác. Giữ nguyên giá thủ công; chưa gửi đến Seller Editor.');
    txt('stat-products', formatN(allProducts.length));
    txt('library-mall-status', selectedSellerMall()
        ? `Shop Seller hiện tại: ${selectedSellerMall().shopLabel} · Mall ${sellerMallId} (đọc trực tiếp từ Temu). ${submittedIds.size} Goods ID nguồn đã Submit vào shop này.`
        : 'Chưa nhận diện Mall ID. Vẫn có thể nghiên cứu sản phẩm nhưng chưa áp dụng trạng thái Đã Submit theo shop; chức năng Seller sẽ tạm khóa.');
    txt('batch-mall-status', result.state?.batchId ? `Mall queue: ${result.state.sellerMallId ?? 'Chưa rõ'}` : '');
    $('batch-mall-status').hidden = !result.state?.batchId;
    const scanLabel = ui_vi_1.SCAN_STATE_VI[result.scan?.status ?? 'idle'] ?? 'Chưa quét';
    const scanDetail = result.scan?.status === 'error'
        ? result.scan.message?.slice(0, 550)
        : result.scan?.message ? `${result.scan.count ?? 0} sản phẩm${result.scan.status === 'partial' ? ' · Kết quả chưa đầy đủ' : ''}` : '';
    txt('scan-status', `${scanLabel}${scanDetail ? ` · ${scanDetail}` : ''}`);
    $('scan-status').classList.toggle('scan-partial', result.scan?.status === 'partial');
    const fingerprint = JSON.stringify([competitorSettings, sellerMallId, [...submittedIds].sort().join('|'), allProducts.length, allProducts.map(p => `${p.key}:${p.scanId}:${p.capturedAt ?? ''}:${p.title}:${p.price ?? ''}:${p.imageUrl}:${p.imageSelection?.updatedAt ?? ''}:${p.pricing?.manualBasePrice ?? ''}`).join('|')]);
    // Do not destroy a focused Base Price input during an asynchronous refresh.
    // The pending fingerprint will be applied after the input loses focus.
    const editingSuggestedBase = document.activeElement instanceof HTMLInputElement && document.activeElement.classList.contains('base-price-input');
    if (fingerprint !== lastFingerprint && !editingSuggestedBase) {
        renderShops();
        renderProducts();
        lastFingerprint = fingerprint;
    }
    else
        updateSelectedCount();
    renderQueue(result.state, result.targets, result.sellerScan);
    // Without the removed bottom Queue panel, refresh/reload must still expose
    // Pause/Resume/Retry. Do not auto-display a batch belonging to another Mall.
    if (!sellerWorkspaceChosenByUser && !sellerOpsSnapshot && !initialSellerPreview && !priceViewActive && !(0, price_update_ui_1.priceQueueLocksSeller)(result.priceUpdate) &&
        result.state?.batchId && result.state.sellerMallId === sellerMallId && sellerMallId &&
        ['Running', 'Pausing', 'Ready', 'Paused'].includes(result.state.status))
        displaySavedInitialListing(result.state, result.sellerScan, result.targets ?? []);
    if (result.state?.batchId && ['Running', 'Pausing'].includes(result.state.status) &&
        result.state.sellerMallId !== sellerMallId) {
        // Keep Pause visible on a live run even during an accidental Switch stores.
        // Do not attach targets from the old Mall to the currently viewed shop.
        sellerOpsSnapshot = undefined;
        initialSellerPreview = undefined;
        selectSellerAction(result.state?.targetView === 'Inactive' ? 'ops-inactive-edit' : 'ops-initial');
        txt('seller-ops-status', `CẢNH BÁO: Queue đang chạy thuộc Mall ${result.state.sellerMallId}, không phải shop hiện tại ${sellerMallId || 'chưa xác định'}. Hãy Tạm dừng và quay về đúng shop. Không tiếp tục bằng Mall ID khác.`);
        $('seller-ops-status').className = 'seller-ops-status error';
    }
    const priceState = result.priceUpdate;
    const pricePlan = (0, price_update_ui_1.pricePlanForMall)(priceState, sellerMallId);
    if (!sellerWorkspaceChosenByUser && !sellerOpsSnapshot && !initialSellerPreview && !priceViewActive && pricePlan
        && ['Ready', 'Running', 'Pausing', 'Paused', 'Completed'].includes(priceState.status))
        displaySavedPriceUpdate();
    if ((0, price_update_ui_1.priceQueueLocksSeller)(priceState) && priceState?.plan?.sellerMallId !== sellerMallId) {
        sellerOpsSnapshot = undefined;
        initialSellerPreview = undefined;
        selectSellerAction('ops-price');
        txt('seller-ops-status', `Hàng đợi giá thuộc Mall ${priceState?.plan?.sellerMallId}. Hãy tạm dừng và trở về đúng shop để tiếp tục.`);
        $('seller-ops-status').className = 'seller-ops-status error';
    }
    const priceRevision = JSON.stringify([sellerMallId, priceState?.plan?.id, priceState?.revision, priceState?.status]);
    if (priceViewActive && priceRevision !== lastPriceRevision) {
        lastPriceRevision = priceRevision;
        renderSellerOperations();
    }
    if (result.note && result.note.includes('Pagination'))
        message(result.note, 'normal');
    disableButtons();
}
async function refresh(showAlert = false) {
    const requestedMall = sellerMallId;
    const response = await send({ type: 'OVERVIEW', sellerMallId: requestedMall || undefined });
    if (requestedMall !== sellerMallId)
        return;
    updateOverview(response);
    if (showAlert)
        message(`Đã cập nhật. ${response.products?.length ?? 0} sản phẩm trong dữ liệu cục bộ.`, 'success');
}
async function loadShopTabs() {
    const data = await send({ type: 'SHOP_TABS' }), select = $('shop-tabs'), previous = select.value;
    select.replaceChildren();
    for (const tab of data.tabs ?? [])
        select.add(new Option(`${tab.title.slice(0, 65)} — ${new URL(tab.url).hostname}`, String(tab.id)));
    if (previous && [...select.options].some(o => o.value === previous))
        select.value = previous;
    if (!select.options.length)
        select.add(new Option('Hãy mở tab shop đối thủ Temu', ''));
}
function synchronizePriceSelection() {
    const next = (0, price_update_ui_1.reconcilePriceSelection)(latest.priceUpdate, sellerMallId, priceSelectionKey, priceChosen);
    priceSelectionKey = next.key;
    priceChosen.clear();
    for (const id of next.selected)
        priceChosen.add(id);
}
function renderPriceControls() {
    const state = latest.priceUpdate, plan = (0, price_update_ui_1.pricePlanForMall)(state, sellerMallId);
    const initialRunning = (0, price_update_ui_1.initialListingBlocksPrice)(latest.state);
    const controls = (0, price_update_ui_1.priceControlState)(state, sellerMallId, priceChosen, busy, initialRunning);
    for (const [id, key] of [['price-update-start', 'start'], ['price-update-pause', 'pause'], ['price-update-resume', 'resume'],
        ['price-update-retry', 'retry'], ['price-update-check', 'check'], ['price-update-reset', 'reset']])
        $(id).disabled = !controls[key];
    for (const id of ['price-select-all', 'price-clear-selection'])
        $(id).disabled = !controls.select;
    for (const checkbox of document.querySelectorAll('[data-price-item-id]'))
        checkbox.disabled = !controls.select || plan?.items.find(item => item.id === checkbox.dataset.priceItemId)?.status !== 'ready';
    txt('price-update-start', `Gửi cập nhật giá (${controls.selectedReady.length})`);
    txt('price-update-state', price_update_ui_1.PRICE_QUEUE_LABELS[state?.status ?? 'Idle']);
    const items = plan?.items ?? [], selected = new Set(['Ready', 'Completed'].includes(state?.status ?? '') ? [...priceChosen] : state?.selectedIds ?? []);
    // Progress belongs to the last submitted batch while Completed; the
    // selection controls meanwhile allow choosing untouched Ready items.
    const progressIds = state?.status === 'Completed' ? new Set(state.selectedIds) : selected;
    const selectedItems = items.filter(item => progressIds.has(item.id));
    const sent = selectedItems.filter(item => item.status === 'submitted').length;
    txt('price-update-progress', `${sent} / ${selectedItems.length} mục đã xác nhận gửi`);
    $('price-update-progress-bar').style.width = `${selectedItems.length ? sent / selectedItems.length * 100 : 0}%`;
    const current = items.find(item => item.id === state?.currentItemId);
    txt('price-update-step', current ? `${current.goodsId} · ${price_update_ui_1.PRICE_STEP_LABELS[current.step]}` : 'Chưa có bước đang chạy');
    const filteredIds = new Set((0, price_update_ui_1.filterPriceItems)(items, sellerOpsStage, sellerOpsQuery).map(item => item.id));
    const hidden = selectedItems.filter(item => !filteredIds.has(item.id)).length;
    txt('price-selection-note', `${selectedItems.length} đã chọn${hidden ? ` · ${hidden} mục đang ngoài bộ lọc vẫn được giữ trong lựa chọn` : ''}`);
    let note = !plan ? 'Bấm Cập nhật giá để tải Inactive và đối chiếu sản phẩm nguồn.' :
        `Mall ${plan.sellerMallId} · Bản giá lúc ${new Date(plan.capturedAt).toLocaleString('vi-VN')}. Giá trong batch được giữ cố định; đổi Base ở Thư viện thì tải lại bản giá trước khi gửi.`;
    if (state?.plan && state.plan.sellerMallId !== sellerMallId)
        note = `Hàng đợi giá thuộc Mall ${state.plan.sellerMallId}. Trở về đúng shop để kiểm tra hoặc tiếp tục; Tạm dừng vẫn dùng được khi đang chạy.`;
    else if (state?.issue)
        note = (0, ui_vi_1.issueVi)(state.issue.code, state.issue.message);
    else if (current?.error)
        note = (0, ui_vi_1.issueVi)(current.error.code, current.error.message);
    else if (plan && !(0, price_update_ui_1.pricePlanIsCurrent)(plan) && ['Ready', 'Completed'].includes(state?.status ?? ''))
        note = 'Bảng giá cũ chưa kiểm tra Review blocked reason và giá đề xuất Apply. Bấm Chỉnh sửa giá (tab Inactive) để quét lại trước khi gửi.';
    else if (state?.status === 'Completed')
        note = `Đã gửi ${sent} mục trong lượt trước. Chọn và gửi tiếp ${items.filter(item => item.status === 'ready').length} mục còn lại mà không cần quét lại. Giá sẽ được kiểm tra trực tiếp trên Seller trước khi sửa; không xác nhận Temu đã duyệt.`;
    txt('price-update-note', note);
    $('price-update-note').classList.toggle('error-message', Boolean(state?.issue || current?.error || state?.plan && state.plan.sellerMallId !== sellerMallId || plan && !(0, price_update_ui_1.pricePlanIsCurrent)(plan) && ['Ready', 'Completed'].includes(state?.status ?? '')));
}
function displaySavedPriceUpdate() {
    initialSellerPreview = undefined;
    if (sellerOpsSnapshot?.operation !== 'price' || sellerOpsSnapshot.sellerMallId !== sellerMallId)
        sellerOpsSnapshot = undefined;
    sellerOpsPage = 1;
    sellerOpsStage = '';
    sellerOpsQuery = '';
    $('ops-search').value = '';
    synchronizePriceSelection();
    selectSellerAction('ops-price');
    updateOperationFilters('price');
    renderSellerOperations();
    txt('seller-ops-status', `Hàng đợi giá hiện có · ${price_update_ui_1.PRICE_QUEUE_LABELS[latest.priceUpdate?.status ?? 'Idle']}.`);
    $('seller-ops-status').className = 'seller-ops-status';
}
function renderPriceOperations() {
    const state = latest.priceUpdate, plan = (0, price_update_ui_1.pricePlanForMall)(state, sellerMallId), items = plan?.items ?? [];
    const rows = (0, price_update_ui_1.filterPriceItems)(items, sellerOpsStage, sellerOpsQuery), page = (0, pagination_1.paginate)(rows, sellerOpsPage, SELLER_OP_PAGE_SIZE);
    sellerOpsPage = page.page;
    const body = $('seller-ops-rows');
    body.replaceChildren();
    const controls = (0, price_update_ui_1.priceControlState)(state, sellerMallId, priceChosen, busy, (0, price_update_ui_1.initialListingBlocksPrice)(latest.state));
    if (!rows.length) {
        const tr = elem('tr'), td = elem('td', 'empty', plan ? 'Không có mục phù hợp. Bấm Hiện tất cả để xem các mục bị chặn và lý do.' : 'Chưa có bản giá cho shop hiện tại. Bấm Cập nhật giá để tải và đối chiếu Inactive.');
        td.setAttribute('colspan', '7');
        tr.append(td);
        body.append(tr);
    }
    for (const item of page.rows) {
        const tr = elem('tr', priceChosen.has(item.id) ? 'price-ops-row-selected' : '');
        tr.dataset.goodsId = item.goodsId;
        tr.dataset.skuId = item.skuId;
        const rank = elem('td', 'rank'), choice = elem('label', 'price-row-choice'), checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.dataset.priceItemId = item.id;
        checkbox.checked = priceChosen.has(item.id);
        checkbox.disabled = !controls.select || item.status !== 'ready';
        checkbox.setAttribute('aria-label', `Chọn cập nhật giá Goods ID ${item.goodsId}, SKU ${item.skuId || 'chưa xác định'}`);
        checkbox.addEventListener('change', () => {
            if (!(0, price_update_ui_1.priceControlState)(latest.priceUpdate, sellerMallId, priceChosen, busy, (0, price_update_ui_1.initialListingBlocksPrice)(latest.state)).select || item.status !== 'ready')
                return;
            if (checkbox.checked)
                priceChosen.add(item.id);
            else
                priceChosen.delete(item.id);
            tr.classList.toggle('price-ops-row-selected', checkbox.checked);
            renderPriceControls();
        });
        choice.append(checkbox, elem('span', '', `${items.indexOf(item) + 1} / ${item.page}`));
        rank.append(choice);
        tr.append(rank);
        const product = elem('td'), title = elem('div', 'ops-product-title', item.productTitle);
        title.title = item.productTitle;
        product.append(title, elem('div', 'ops-goods-id', `Goods ID: ${item.goodsId}`));
        const source = elem('div', 'price-row-mapping', item.sourceGoodsId ? `Nguồn đối thủ: ${item.sourceGoodsId}` : 'Chưa ghép được nguồn đã Submit');
        source.title = item.sourceKey ?? item.reason;
        product.append(source);
        tr.append(product);
        tr.append(elem('td', '', item.skuIds.join(', ') || item.skuId || '—'));
        const original = sellerOpsSnapshot?.sellerMallId === sellerMallId ? sellerOpsSnapshot.products.find(row => row.goodsId === item.goodsId && (item.skuId ? row.skuIds.includes(item.skuId) : true)) : undefined;
        tr.append(elem('td', '', original?.category || '—'));
        const status = elem('td'), style = item.status === 'ready' ? 'ready' : ['error', 'uncertain', 'blocked'].includes(item.status) ? 'warn' : 'muted';
        status.append(elem('span', 'pill', 'Inactive'), elem('div', `ops-stage-badge ${style}`, (0, price_update_ui_1.priceItemLabel)(item)));
        if (item.status === 'running')
            status.append(elem('div', 'price-row-detail', price_update_ui_1.PRICE_STEP_LABELS[item.step]));
        const reason = item.error ? (0, ui_vi_1.issueVi)(item.error.code, item.error.message) : item.reason;
        if (reason) {
            const detail = elem('div', `price-row-detail${item.error ? ' error' : ''}`, reason);
            detail.title = reason;
            status.append(detail);
        }
        tr.append(status);
        const base = elem('td'), old = elem('div', 'price-old-value', item.oldBasePrice === null ? '—' : `$${item.oldBasePrice.toFixed(2)}`);
        base.append(old, elem('div', 'ops-goods-id', 'Base lúc quét'));
        base.append(elem('div', 'price-proposed-value', item.newBasePrice === null ? '→ —' : `→ $${item.newBasePrice.toFixed(2)}`));
        base.append(elem('div', 'ops-goods-id', item.priceOrigin === 'manual' ? 'Base nhập tay' : 'Base đề xuất'));
        tr.append(base, elem('td', '', original?.quantity || '—'));
        body.append(tr);
    }
    txt('ops-page-label', `Trang ${page.page} / ${page.totalPages}`);
    $('ops-prev').disabled = busy || page.page <= 1;
    $('ops-next').disabled = busy || page.page >= page.totalPages;
    const metrics = $('ops-workflow-metrics');
    metrics.replaceChildren();
    for (const [status, label] of [['', 'Tất cả dòng'], ['ready', 'Sẵn sàng cập nhật'], ['submitted', 'Đã gửi giá'], ['blocked', 'Chưa đủ điều kiện']]) {
        const count = status ? items.filter(item => item.status === status).length : items.length;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `ops-metric ${sellerOpsStage === status ? 'current' : ''} ${status === 'ready' ? 'good' : status === 'blocked' ? 'warn' : ''}`;
        button.append(elem('strong', '', String(count)), elem('small', '', label));
        button.addEventListener('click', () => { sellerOpsStage = status; sellerOpsPage = 1; $('ops-stage-filter').value = status; renderSellerOperations(); });
        metrics.append(button);
    }
    metrics.hidden = !plan;
    $('seller-ops-summary').hidden = !plan;
    txt('ops-count', `${rows.length} hiển thị / ${items.length} dòng đối chiếu · ${new Set(items.map(item => item.goodsId)).size} Goods ID`);
    txt('ops-pages', `${new Set(items.map(item => item.page)).size} trang Seller`);
    txt('ops-substatus', 'Ghép bằng Mall ID + Goods ID nguồn/đích');
    txt('ops-price-status', `${items.filter(item => item.status === 'pending' || item.status === 'submitted').length} yêu cầu đã gửi / đang xử lý`);
    txt('ops-page-note', plan ? `Mall ${plan.sellerMallId} · Inactive · Base đề xuất trong bảng là bản giá đã đối chiếu. Lựa chọn được giữ khi đổi bộ lọc hoặc chuyển trang.` : 'Chưa có bản giá của shop này.');
    renderPriceControls();
}
/** All four action buttons share a single visual selection; this is navigation
 * only and is intentionally independent of queue running/paused states. */
function selectSellerAction(selected) {
    for (const id of SELLER_ACTION_BUTTONS) {
        const button = $(id), active = id === selected;
        button.classList.toggle('current', active);
        button.setAttribute('aria-pressed', String(active));
    }
    // One Queue lives inside this workspace; do not duplicate it below 03.
    $('initial-listing-workspace').hidden = selected !== 'ops-initial' && selected !== 'ops-inactive-edit';
    priceViewActive = selected === 'ops-price';
    $('price-update-workspace').hidden = !priceViewActive;
    renderPriceControls();
}
/** Seller Operations keeps its snapshot separate from both queues. Never merge results from two tabs,
 * or infer that a missing local receipt proves the product has never been edited. */
function clearSellerOperations(note = 'Mở Seller Products rồi chọn chức năng.') {
    sellerOpsSnapshot = undefined;
    initialSellerPreview = undefined;
    sellerOpsPage = 1;
    sellerOpsStage = '';
    sellerOpsQuery = '';
    lastInlineQueueRevision = '';
    $('ops-stage-filter').value = '';
    $('ops-search').value = '';
    $('ops-filters').hidden = true;
    $('ops-stage-field').hidden = false;
    $('ops-workflow-metrics').hidden = true;
    selectSellerAction(undefined);
    txt('seller-ops-status', note);
    $('seller-ops-status').className = 'seller-ops-status';
    $('batch-mall-status').hidden = true;
    txt('batch-mall-status', '');
    $('seller-ops-summary').hidden = true;
    renderSellerOperations();
}
function updateOperationFilters() {
    const selection = $('ops-stage-filter');
    selection.replaceChildren(new Option('Tất cả giai đoạn xử lý', ''));
    for (const [name, label] of Object.entries(price_update_ui_1.PRICE_ITEM_LABELS))
        selection.add(new Option(label, name));
    $('ops-stage-field').hidden = false;
    selection.value = sellerOpsStage;
    $('ops-filters').hidden = false;
}
function renderSellerOperations() {
    if (priceViewActive) {
        renderPriceOperations();
        return;
    }
    const snap = sellerOpsSnapshot, initial = initialSellerPreview;
    const allRows = snap?.products ?? (initial ? (0, initial_target_preview_1.initialTargetPreviewRows)(initial.targets) : []);
    const rows = snap ? (0, operations_workflow_1.filterSellerWorkflow)(allRows, sellerOpsStage, sellerOpsQuery)
        : initial ? (0, initial_target_preview_1.filterInitialTargetRows)(allRows, sellerOpsQuery) : [];
    const page = (0, pagination_1.paginate)(rows, sellerOpsPage, SELLER_OP_PAGE_SIZE);
    // Join by actual Seller Goods ID assigned by QueueEngine, never source rank.
    const queueByGoods = initial ? (0, initial_queue_overlay_1.initialQueueOverlayByGoodsId)(initial.targets, latest.state, initial.sellerMallId) : undefined;
    sellerOpsPage = page.page;
    const body = $('seller-ops-rows');
    body.replaceChildren();
    if (!rows.length) {
        const row = elem('tr'), cell = elem('td', 'empty', initial && !initial.targets.length
            ? initial.view === 'Inactive' ? 'Không có sản phẩm Inactive đủ điều kiện. Các Goods ID có Review blocked reason hoặc giá đề xuất kèm Apply đã bị loại.' : 'Đã quét đủ Seller Incomplete nhưng không có mục nào đạt Product to be completed + giá Base có tích xanh hoặc có nút Edit hợp lệ.'
            : initial ? 'Không có mục đủ điều kiện phù hợp. Hãy xóa từ khóa tìm kiếm để xem toàn bộ.'
                : snap ? 'Không có sản phẩm phù hợp với bộ lọc. Bấm Hiện tất cả để xem toàn bộ.'
                    : 'Chưa tải sản phẩm Seller. Hãy kết nối shop và chọn chức năng.');
        cell.setAttribute('colspan', '7');
        row.append(cell);
        body.append(row);
    }
    else
        for (const p of page.rows) {
            const tr = elem('tr');
            tr.dataset.goodsId = p.goodsId;
            const queueEntry = initial ? queueByGoods?.get(p.goodsId) : undefined;
            const assigned = queueEntry?.kind === 'assigned' ? queueEntry.item : undefined;
            tr.dataset.queueState = queueEntry?.kind === 'assigned' ? assigned.status : (queueEntry?.kind ?? 'unassigned');
            tr.append(elem('td', 'rank', `${p.orderIndex + 1} / ${p.page}`));
            const prod = elem('td'), title = elem('div', 'ops-product-title', p.productTitle || 'Chưa đọc được tên sản phẩm');
            title.title = p.productTitle;
            prod.append(title, elem('div', 'ops-goods-id', `Goods ID: ${p.goodsId}`));
            if (assigned) {
                const source = elem('div', 'ops-row-source', `Nguồn #${assigned.sourceOrder + 1}: ${assigned.productName}`);
                source.title = assigned.productName;
                prod.append(source);
            }
            tr.append(prod);
            tr.append(elem('td', '', p.skuIds.join(', ') || '—'));
            tr.append(elem('td', '', p.category || '—'));
            const status = elem('td');
            status.append(elem('span', `pill ${p.substatus === 'In process' ? 'warn' : ''}`, p.status || 'Chưa rõ'));
            if (p.substatus)
                status.append(elem('div', 'ops-goods-id', p.substatus));
            if (initial) {
                const statusBadge = elem('span', 'ops-stage-badge ready', initial.view === 'Inactive' ? 'Có thể chỉnh sửa · Inactive' : 'Đủ điều kiện chỉnh sửa');
                statusBadge.title = initial.view === 'Inactive' ? 'Không yêu cầu tích xanh Base Price; các Goods ID có Review blocked reason hoặc giá đề xuất kèm Apply đã bị loại từ lúc quét. Editor vẫn cần xác minh đúng Goods ID và form.' : p.initialPriceEvidence === 'edit-action'
                    ? 'Product to be completed + giá Base hợp lệ + nút Edit. Chưa có tích xanh; Editor vẫn kiểm tra form trước khi sửa.'
                    : 'Product to be completed + giá Base tích xanh. Điều kiện này không đồng nghĩa đã Submit.';
                status.append(statusBadge);
                const queueBox = elem('div', 'ops-row-queue');
                if (queueEntry?.kind === 'assigned') {
                    const item = queueEntry.item;
                    const stateClass = item.status === 'Success' ? 'success' : item.status === 'Error' ? 'error' : item.status === 'Running' ? 'running' : 'pending';
                    queueBox.append(elem('span', `ops-queue-badge ${stateClass}`, `Queue: ${ui_vi_1.ITEM_STATE_VI[item.status] ?? item.status}`));
                    const stepText = config_1.STEP_LABELS[item.step] ?? item.step;
                    if (item.status !== 'Pending' && stepText)
                        queueBox.append(elem('div', 'ops-row-queue-step', `Bước: ${stepText}`));
                    if (item.error) {
                        const errorText = (0, ui_vi_1.issueVi)(item.error.code, item.error.message);
                        const error = elem('div', 'ops-row-queue-error', errorText);
                        error.title = `${item.error.code}: ${item.error.message}`;
                        queueBox.append(error);
                    }
                }
                else if (queueEntry?.kind === 'skipped') {
                    queueBox.append(elem('span', 'ops-queue-badge skipped', 'Queue: Bỏ qua'));
                    const detail = elem('div', 'ops-row-queue-step', queueEntry.skipped.reason);
                    detail.title = queueEntry.skipped.reason;
                    queueBox.append(detail);
                }
                else if (queueEntry?.kind === 'submitted-earlier') {
                    queueBox.append(elem('span', 'ops-queue-badge success', 'Đã Submit trước đó'));
                }
                else if (queueEntry?.kind === 'conflict') {
                    queueBox.append(elem('span', 'ops-queue-badge error', 'Queue: Dữ liệu xung đột'));
                    const error = elem('div', 'ops-row-queue-error', queueEntry.reason);
                    error.title = queueEntry.reason;
                    queueBox.append(error);
                }
                else if (latest.state?.sellerMallId === initial.sellerMallId && latest.state.items.length) {
                    queueBox.append(elem('span', 'ops-queue-badge unassigned', 'Chưa phân công nguồn'));
                }
                if (queueBox.hasChildNodes())
                    status.append(queueBox);
            }
            if (snap) {
                const stage = (0, operations_workflow_1.sellerWorkflowStage)(p), label = operations_workflow_1.SELLER_WORKFLOW_LABELS[stage];
                const pill = elem('span', `ops-stage-badge ${stage === 'price-not-green' ? 'warn' : 'ready'}`, label);
                pill.title = 'Chỉ là trạng thái xem trước; chưa tự động xác nhận Temu đã áp dụng giá.';
                status.append(pill);
            }
            tr.append(status);
            const base = elem('td', '', p.basePrice || '—');
            base.append(elem('div', 'ops-goods-id', initial?.view === 'Inactive' ? 'Không lọc theo Base Price' : p.initialPriceEvidence === 'edit-action' ? 'Có nút Edit · không tích xanh' : p.priceApproved ? '✓ Giá Base tích xanh' : 'Chưa tích xanh / Không xác định'));
            tr.append(base, elem('td', '', p.quantity || '—'));
            body.append(tr);
        }
    txt('ops-page-label', `Trang ${page.page} / ${page.totalPages}`);
    $('ops-prev').disabled = busy || page.page <= 1;
    $('ops-next').disabled = busy || page.page >= page.totalPages;
    if (snap) {
        const counts = (0, operations_workflow_1.workflowCounts)(allRows);
        const metrics = $('ops-workflow-metrics');
        metrics.replaceChildren();
        for (const [stage, label] of [['', 'Tất cả sản phẩm'], ...operations_workflow_1.SELLER_WORKFLOW_OPTIONS.map(value => [value, operations_workflow_1.SELLER_WORKFLOW_LABELS[value]])]) {
            const count = stage ? (counts[stage] ?? 0) : allRows.length;
            const button = document.createElement('button');
            button.type = 'button';
            button.className = `ops-metric ${stage === sellerOpsStage ? 'current' : ''} ${stage === 'price-green' ? 'good' : ''}`;
            button.append(elem('strong', '', formatN(count)), elem('small', '', label));
            button.title = 'Đếm theo số dòng SKU';
            button.addEventListener('click', () => { sellerOpsStage = stage; sellerOpsPage = 1; $('ops-stage-filter').value = stage; renderSellerOperations(); });
            metrics.append(button);
        }
        metrics.hidden = false;
        txt('ops-count', `${formatN(rows.length)} hiển thị / ${formatN(allRows.length)} dòng SKU/Seller · ${formatN(new Set(allRows.map(p => p.goodsId)).size)} Goods ID`);
        txt('ops-pages', `${snap.pagesScanned} trang Seller`);
        txt('ops-substatus', 'Giá: đếm trạng thái theo SKU');
        txt('ops-price-status', `Giá Base tích xanh: ${allRows.filter(p => p.priceApproved).length} · Còn lại: ${allRows.filter(p => !p.priceApproved).length}`);
        $('seller-ops-summary').hidden = false;
        txt('ops-page-note', `Shop ${selectedSellerMall()?.shopLabel ?? 'Chưa rõ'} · Mall ${snap.sellerMallId} (đọc từ Temu) · Tab ${snap.tabId} · ${snap.view} · ${new Date(snap.capturedAt).toLocaleString()} · Chỉ đọc. Bộ lọc không chỉnh sửa sản phẩm.`);
    }
    else if (initial) {
        const scan = initial.scan;
        const metrics = $('ops-workflow-metrics');
        metrics.replaceChildren();
        const metricData = scan ? [
            [allRows.length, initial.view === 'Inactive' ? 'Goods ID Inactive' : 'Đủ điều kiện chỉnh sửa', 'good'],
            [scan.rowsScanned, 'Tổng dòng đã quét', ''],
            [scan.skippedCount, 'Không đủ điều kiện', 'warn']
        ] : [[allRows.length, 'Goods ID trong checkpoint', 'good']];
        for (const [count, label, cls] of metricData) {
            const tile = elem('div', `ops-metric ops-metric-static ${cls}`);
            tile.append(elem('strong', '', formatN(count)), elem('small', '', label));
            metrics.append(tile);
        }
        metrics.hidden = false;
        txt('ops-count', `${formatN(rows.length)} hiển thị / ${formatN(allRows.length)} mục đủ điều kiện · ${formatN(new Set(allRows.map(p => p.goodsId)).size)} Goods ID`);
        txt('ops-pages', scan ? `${scan.pagesScanned} trang ${initial.view ?? 'Incomplete'}` : 'Bản quét trước không khả dụng');
        txt('ops-substatus', scan ? `Đã quét ${scan.rowsScanned} dòng · Bỏ qua ${scan.skippedCount} dòng` : 'Chỉ hiển thị checkpoint đã lưu; không xác nhận số dòng đã quét');
        txt('ops-price-status', initial.view === 'Inactive' ? 'Không yêu cầu tích xanh; loại Review blocked / Apply' : `Giá tích xanh: ${allRows.filter(p => p.initialPriceEvidence !== 'edit-action').length} · Giá hợp lệ + Edit: ${allRows.filter(p => p.initialPriceEvidence === 'edit-action').length}`);
        $('seller-ops-summary').hidden = false;
        txt('ops-page-note', `Shop ${initial.shopLabel} · Mall ${initial.sellerMallId} · ${scan ? 'Đã quét' : 'Checkpoint đã lưu'}.`);
    }
    else
        txt('ops-page-note', 'Chưa quét Seller của shop này. Kết quả tạm thời và độc lập với hàng đợi đăng bán ban đầu.');
}
function renderSelectedSellerShop() {
    const tab = selectedSellerTab(), current = tab?.identity;
    const label = $('seller-tab-note'), badge = $('seller-shop-badge');
    badge.className = `seller-shop-badge${!current ? ' unavailable' : ''}`;
    if (!tab) {
        label.textContent = 'Mở seller.temu.com/products.html.';
        badge.textContent = 'Chưa kết nối Seller · Mở Seller Products';
    }
    else if (!current) {
        label.textContent = `Tab ${tab.id} · ${tab.syncError ?? 'Đang chờ cập nhật shop'}`;
        badge.textContent = 'Chưa xác định shop · Đang chờ Temu';
    }
    else {
        label.textContent = `Tab ${tab.id} · Cập nhật ${new Date(current.observedAt).toLocaleTimeString('vi-VN')}`;
        badge.textContent = `● ${current.shopLabel}   |   Mall ${current.sellerMallId}`;
    }
    disableButtons();
}
async function applySelectedSellerTab() {
    const current = selectedSellerMall(), previous = sellerMallId;
    const next = current?.sellerMallId ?? '';
    // A Chrome tab may switch stores without changing its Tab ID or URL.
    // Scope local selections and snapshots strictly by the observed Mall ID.
    if (previous !== next) {
        sellerMallId = next;
        submittedIds.clear();
        chosen.clear();
        saveChosen();
        lastFingerprint = '';
        sellerWorkspaceChosenByUser = false;
        clearSellerOperations(next
            ? `Đã chuyển sang ${current.shopLabel} (Mall ${next}). Chọn chức năng để tải dữ liệu.`
            : 'Không đọc được Mall ID hiện tại. Hãy chờ Temu hoàn tất chuyển shop.');
        const state = latest.state;
        if (state?.batchId && state.sellerMallId !== next) {
            message(`Shop hiện tại là ${current?.shopLabel ?? 'Chưa xác định'}. Batch đăng bán ban đầu đã khóa theo Mall ${state.sellerMallId}; không thể tiếp tục tại shop này.`, 'error');
        }
        await refresh();
    }
    renderSelectedSellerShop();
}
async function loadSellerTabs() {
    const data = await send({ type: 'SELLER_OP_TABS' });
    sellerTabsCache = data.sellerTabs ?? [];
    // Keep the active tab while available. If closed, select another live
    // Products tab, preferring the same Mall. URL or Tab ID never proves Mall.
    const previousTabId = activeSellerTabId;
    const candidate = (0, seller_session_selection_1.chooseSellerProductsTab)(sellerTabsCache, activeSellerTabId, sellerMallId);
    activeSellerTabId = candidate?.id;
    if (previousTabId !== undefined && activeSellerTabId !== previousTabId &&
        candidate?.identity?.sellerMallId === sellerMallId) {
        const checkpoint = latest.state;
        clearSellerOperations('Đã chuyển sang tab Seller khác cùng shop. Bấm chức năng để tải lại dữ liệu.');
        // After removing the old bottom panel, an active run must still expose
        // Pause/Retry on its inline Queue even if the selected tab was closed.
        if (checkpoint?.batchId && checkpoint.sellerMallId === sellerMallId && !(0, price_update_ui_1.priceQueueLocksSeller)(latest.priceUpdate) &&
            ['Running', 'Pausing', 'Ready', 'Paused'].includes(checkpoint.status))
            displaySavedInitialListing(checkpoint, latest.sellerScan, latest.targets ?? []);
        else if ((0, price_update_ui_1.pricePlanForMall)(latest.priceUpdate, sellerMallId) && (0, price_update_ui_1.priceQueueLocksSeller)(latest.priceUpdate))
            displaySavedPriceUpdate();
    }
    await applySelectedSellerTab();
}
/** Display the ONE existing Queue directly under the four action buttons.
 * A live checkpoint must not be replaced by an implicit Seller re-scan. */
function displaySavedInitialListing(state, scan, targets) {
    if (state.sellerMallId !== sellerMallId || !selectedSellerMall() || !sellerMallId)
        throw new Error('Hàng đợi thuộc Mall ID khác. Hãy chuyển về đúng shop để xem và tiếp tục.');
    sellerOpsSnapshot = undefined;
    // The durable Queue target assignment is authoritative for a saved batch.
    // A scan snapshot might be absent or belong to a later Seller re-scan;
    // never lose the inline Goods ID / Error view when restoring a checkpoint.
    const savedTargets = state.targets.length ? state.targets : targets;
    const sameScan = Boolean((latest.targetView ?? 'Incomplete') === (state.targetView ?? 'Incomplete') && scan?.complete && savedTargets.length === targets.length &&
        savedTargets.every((target, index) => target.goodsId === targets[index]?.goodsId));
    initialSellerPreview = savedTargets.length ? {
        sellerMallId, shopLabel: selectedSellerMall().shopLabel, tabId: selectedSellerTab()?.id ?? 0,
        targets: savedTargets, scan: sameScan ? scan : undefined, view: state.targetView ?? 'Incomplete'
    } : undefined;
    sellerOpsPage = 1;
    sellerOpsStage = '';
    sellerOpsQuery = '';
    $('ops-search').value = '';
    $('ops-stage-field').hidden = true;
    $('ops-filters').hidden = !initialSellerPreview;
    selectSellerAction(state.targetView === 'Inactive' ? 'ops-inactive-edit' : 'ops-initial');
    renderSellerOperations();
    txt('seller-ops-status', `Hàng đợi ${state.targetView ?? 'Incomplete'} hiện có · ${state.items.length} nguồn · ${ui_vi_1.QUEUE_STATE_VI[state.status] ?? state.status}.`);
    $('seller-ops-status').className = 'seller-ops-status';
}
async function openInitialListing(view = 'Incomplete') {
    if ((0, price_update_ui_1.priceQueueLocksSeller)(latest.priceUpdate))
        throw new Error('Hoàn tất hoặc xử lý hàng đợi giá trước khi mở luồng chỉnh sửa sản phẩm.');
    sellerWorkspaceChosenByUser = true;
    const state = latest.state;
    // Protect ready/paused checkpoints and make Pause/Retry accessible after a reload.
    if (state?.batchId && ['Running', 'Pausing', 'Ready', 'Paused'].includes(state.status)) {
        displaySavedInitialListing(state, latest.sellerScan, latest.targets ?? []);
        return;
    }
    await runInitialSellerScan(view);
}
/** The top button is the SINGLE Seller eligibility scanner. It uses the
 * original SCAN_SELLER snapshot and never calls CREATE_AND_START or Submit. */
async function runInitialSellerScan(view = 'Incomplete') {
    clearSellerOperations();
    const tab = selectedSellerTab(), currentMall = selectedSellerMall();
    if (!tab || !currentMall)
        throw new Error('Không nhận diện được Mall ID. Hãy đồng bộ shop trước.');
    const win = await chrome.windows.getCurrent();
    if (win.id !== tab.windowId)
        throw new Error('Đăng bán ban đầu cần tab Seller và Dashboard ở cùng cửa sổ Chrome.');
    const mallId = currentMall.sellerMallId;
    txt('seller-ops-status', `Đang quét ${view} của ${currentMall.shopLabel} · Mall ${mallId}...`);
    try {
        const result = await send({ type: 'SCAN_SELLER', windowId: win.id, sellerMallId: mallId, tabId: tab.id, view });
        if (!result.sellerScan?.complete || !result.targets)
            throw new Error('Seller chưa xác nhận quét hoàn tất. Không hiển thị dữ liệu chưa đủ.');
        // A Seller tab can switch accounts while the URL remains unchanged.
        await loadSellerTabs();
        if (selectedSellerMall()?.sellerMallId !== mallId)
            throw new Error('Shop Seller đã thay đổi trong lúc quét. Dữ liệu không được hiển thị.');
        await refresh();
        if (sellerMallId !== mallId)
            throw new Error('Mall ID đã thay đổi trước khi hoàn tất. Hãy quét lại đúng shop.');
        initialSellerPreview = { sellerMallId: mallId, shopLabel: currentMall.shopLabel,
            tabId: selectedSellerTab()?.id ?? tab.id, targets: result.targets, scan: result.sellerScan, view };
        sellerOpsPage = 1;
        sellerOpsStage = '';
        sellerOpsQuery = '';
        $('ops-search').value = '';
        $('ops-stage-field').hidden = true;
        $('ops-filters').hidden = false;
        renderSellerOperations();
        selectSellerAction(view === 'Inactive' ? 'ops-inactive-edit' : 'ops-initial');
        txt('seller-ops-status', `Chỉnh sửa sản phẩm · ${result.targets.length} mục · ${result.sellerScan.rowsScanned} dòng / ${result.sellerScan.pagesScanned} trang.`);
        $('seller-ops-status').className = 'seller-ops-status success';
        message(`Đã quét Seller ${view}: ${result.targets.length} mục đủ điều kiện.`, 'success');
    }
    catch (error) {
        clearSellerOperations(`Không thể quét Seller ${view}: ${error instanceof Error ? error.message : String(error)}.`);
        $('seller-ops-status').className = 'seller-ops-status error';
        throw error;
    }
}
async function runSellerOperations() {
    const tab = selectedSellerTab(), currentMall = selectedSellerMall();
    if (!tab || !currentMall)
        throw new Error('Không xác định được Seller Mall ID. Mở Seller Products rồi bấm Đồng bộ shop.');
    const { id: tabId, windowId } = tab, shopMall = currentMall.sellerMallId;
    txt('seller-ops-status', `Đang đọc Inactive của ${currentMall.shopLabel} · Mall ${shopMall}...`);
    try {
        const result = await send({ type: 'SELLER_OP_SCAN', tabId, windowId, sellerMallId: shopMall, operation: 'price' });
        if (!result.sellerOperations?.complete)
            throw new Error('Chưa có kết quả quét Seller đầy đủ.');
        // A closed tab can be replaced by another verified tab of the same Mall.
        if (result.sellerOperations.tabId !== tabId)
            await loadSellerTabs();
        if (selectedSellerMall()?.sellerMallId !== shopMall || selectedSellerTab()?.id !== result.sellerOperations.tabId)
            throw new Error('Shop hoặc tab Seller đã đổi trong lúc quét. Kết quả được từ chối để bảo vệ dữ liệu.');
        sellerOpsSnapshot = result.sellerOperations;
        sellerOpsPage = 1;
        sellerOpsStage = '';
        sellerOpsQuery = '';
        if (!result.priceUpdate?.plan || result.priceUpdate.plan.sellerMallId !== shopMall)
            throw new Error('Chưa nhận được bản đối chiếu giá của đúng shop.');
        latest.priceUpdate = result.priceUpdate;
        synchronizePriceSelection();
        updateOperationFilters();
        selectSellerAction('ops-price');
        renderSellerOperations();
        txt('seller-ops-status', `Cập nhật giá · ${formatN(new Set(sellerOpsSnapshot.products.map(p => p.goodsId)).size)} Goods ID · ${sellerOpsSnapshot.pagesScanned} trang.`);
        $('seller-ops-status').className = 'seller-ops-status success';
        message(`${currentMall.shopLabel}: đã tải ${sellerOpsSnapshot.products.length} dòng Seller.`, 'success');
    }
    catch (error) {
        clearSellerOperations(`Seller Inactive quét lỗi: ${error instanceof Error ? error.message : String(error)}.`);
        $('seller-ops-status').className = 'seller-ops-status error';
        throw error;
    }
}
function changeSelection(count) {
    const selection = deleteMode ? deleteChosen : chosen;
    if (count === 'clear')
        selection.clear();
    else if (count === 'uncheck')
        for (const p of pageProducts)
            selection.delete(p.key);
    else if (count === 'page') {
        for (const p of pageProducts)
            if (deleteMode || (!isSubmitted(p) && Boolean(p.imageUrl)))
                selection.add(p.key);
    }
    else {
        const rows = filtered().filter(p => deleteMode || (!isSubmitted(p) && Boolean(p.imageUrl)));
        for (const row of rows)
            selection.add(row.key);
    }
    if (!deleteMode)
        saveChosen();
    renderProducts();
}
function download(text, name, type = 'application/json') {
    const blob = new Blob([text], { type }), href = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = href;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 15_000);
}
async function permissionsForSelection(products) {
    const origins = [...new Set(products.map(p => (0, paths_1.imageOriginPattern)(p.imageUrl)))];
    // Request immediately in the button's user activation. Do not await a
    // preceding permissions.contains call; the activation could expire.
    const granted = await chrome.permissions.request({ origins });
    if (!granted)
        throw new Error('Cần cấp quyền truy cập nguồn ảnh để tải ảnh chính. Chưa bắt đầu đăng bán.');
}
function wire() {
    // Open the independent Source Research page. No Temu/Seller state is shared.
    $('open-source-research').addEventListener('click', () => {
        void (async () => {
            const url = chrome.runtime.getURL('source-research.html');
            const open = await chrome.tabs.query({ url });
            const tab = open.find(t => typeof t.id === 'number');
            if (tab?.id) {
                await chrome.tabs.update(tab.id, { active: true });
                if (typeof tab.windowId === 'number')
                    await chrome.windows.update(tab.windowId, { focused: true });
            }
            else
                await chrome.tabs.create({ url, active: true });
        })().catch(error => message(error instanceof Error ? error.message : String(error), 'error'));
    });
    $('open-pricing').addEventListener('click', () => {
        void (async () => {
            const url = chrome.runtime.getURL('pricing.html');
            try {
                const tabs = await chrome.tabs.query({ url });
                const existing = tabs.find(tab => typeof tab.id === 'number');
                if (existing?.id) {
                    await chrome.tabs.update(existing.id, { active: true });
                    if (typeof existing.windowId === 'number')
                        await chrome.windows.update(existing.windowId, { focused: true });
                }
                else
                    await chrome.tabs.create({ url, active: true });
            }
            catch (error) {
                message(error instanceof Error ? error.message : String(error), 'error');
            }
        })();
    });
    $('delete-mode').addEventListener('click', () => {
        deleteMode = !deleteMode;
        deleteChosen.clear();
        renderProducts();
    });
    $('delete-selected').addEventListener('click', () => {
        void action(async () => {
            if (!deleteMode || !deleteChosen.size)
                throw new Error('Bật chế độ xóa và chọn ít nhất một sản phẩm trong Thư viện.');
            const entries = allProducts.filter(p => deleteChosen.has(p.key));
            if (entries.length !== deleteChosen.size)
                throw new Error('Dữ liệu Thư viện đã thay đổi. Hãy làm mới lựa chọn và thử lại.');
            const preview = entries.slice(0, 3).map(p => `• [${p.shopName}] ${p.title.slice(0, 85)}`).join('\n');
            const shops = new Map();
            for (const p of entries)
                shops.set(p.mallId, (shops.get(p.mallId) ?? 0) + 1);
            const scope = [...shops].map(([mall, count]) => `Mall ${mall}: ${count}`).join('\n');
            if (!window.confirm(`Xóa ${entries.length} sản phẩm đã chọn khỏi Thư viện cục bộ?\n\nTheo shop:\n${scope}\n\n${preview}${entries.length > 3 ? '\n• ...' : ''}\n\nThao tác sẽ xóa tên, hình ảnh và giá Base nhập tay đã lưu. Có thể quét lại để lấy sản phẩm.\n\nLỊCH SỬ SUBMIT ĐÃ XÁC NHẬN CỦA MỌI SHOP SẼ ĐƯỢC GIỮ NGUYÊN.\nKhông xóa hoặc chỉnh sửa sản phẩm nào trực tiếp trên Temu Seller.\n\nTiếp tục?`))
                return;
            const result = await send({ type: 'DELETE_LIBRARY_PRODUCTS', sourceKeys: entries.map(p => p.key) });
            for (const p of entries)
                chosen.delete(p.key);
            saveChosen();
            deleteChosen.clear();
            deleteMode = false;
            lastFingerprint = '';
            await refresh();
            message(`Đã xóa ${result.deletedCount ?? entries.length} sản phẩm khỏi Thư viện. Đã giữ nguyên lịch sử Submit.`, 'success');
        });
    });
    $('refresh').addEventListener('click', () => { void action(() => refresh(true)); });
    $('reload-tabs').addEventListener('click', () => { void action(async () => { await loadShopTabs(); message('Đã cập nhật danh sách tab shop.', 'success'); }); });
    $('reload-seller-tabs').addEventListener('click', () => {
        void action(async () => {
            await loadSellerTabs();
            if (selectedSellerMall())
                message(`Đã đồng bộ ${selectedSellerMall().shopLabel} · Mall ${sellerMallId} từ trang Temu Products.`, 'success');
            else
                message('Chưa nhận diện được shop. Kiểm tra tab Seller Products và bấm Đồng bộ shop.', 'error');
        });
    });
    $('ops-stage-filter').addEventListener('change', e => {
        sellerOpsStage = e.target.value;
        sellerOpsPage = 1;
        renderSellerOperations();
    });
    $('ops-search').addEventListener('input', e => {
        sellerOpsQuery = e.target.value;
        sellerOpsPage = 1;
        renderSellerOperations();
    });
    $('ops-clear-filters').addEventListener('click', () => {
        sellerOpsStage = '';
        sellerOpsQuery = '';
        sellerOpsPage = 1;
        $('ops-stage-filter').value = '';
        $('ops-search').value = '';
        renderSellerOperations();
    });
    // One button opens the complete inline Queue. Idle: scan; paused/ready:
    // show the checkpoint without modifying its target snapshot.
    $('ops-initial').addEventListener('click', () => { void action(() => openInitialListing('Incomplete')); });
    $('ops-inactive-edit').addEventListener('click', () => { void action(() => openInitialListing('Inactive')); });
    $('ops-price').addEventListener('click', () => { sellerWorkspaceChosenByUser = true; void action(() => runSellerOperations()); });
    $('price-update-start').addEventListener('click', () => {
        void action(async () => {
            const state = latest.priceUpdate, plan = (0, price_update_ui_1.pricePlanForMall)(state, sellerMallId);
            if (!plan)
                throw new Error('Chưa có bản giá của shop hiện tại. Hãy tải lại Cập nhật giá.');
            const chosenIds = plan.items.filter(item => item.status === 'ready' && priceChosen.has(item.id)).map(item => item.id);
            if (!chosenIds.length)
                throw new Error('Chọn ít nhất một dòng đủ điều kiện để cập nhật giá.');
            const result = await send({ type: 'PRICE_UPDATE_START', planId: plan.id, itemIds: chosenIds });
            if (result.priceUpdate)
                latest.priceUpdate = result.priceUpdate;
            synchronizePriceSelection();
            await refresh();
            renderSellerOperations();
            message('Đã bắt đầu cập nhật các giá đã chọn. Theo dõi kết quả từng Goods ID / SKU trong bảng.', 'success');
        });
    });
    for (const [id, type, label] of [
        ['price-update-pause', 'PRICE_UPDATE_PAUSE', 'Đã yêu cầu tạm dừng tại bước an toàn.'],
        ['price-update-resume', 'PRICE_UPDATE_RESUME', 'Đã yêu cầu tiếp tục hàng đợi giá.'],
        ['price-update-retry', 'PRICE_UPDATE_RETRY', 'Đã yêu cầu thử lại bước an toàn.'],
        ['price-update-check', 'PRICE_UPDATE_CHECK', 'Đã kiểm tra bằng chứng cập nhật giá; xem trạng thái từng dòng.'],
        ['price-update-reset', 'PRICE_UPDATE_RESET', 'Đã xóa hàng đợi giá. Lịch sử yêu cầu đã gửi được giữ lại.']
    ]) {
        $(id).addEventListener('click', () => {
            void action(async () => {
                const result = await send({ type });
                if (result.priceUpdate)
                    latest.priceUpdate = result.priceUpdate;
                synchronizePriceSelection();
                await refresh();
                renderSellerOperations();
                message(label, 'normal');
            });
        });
    }
    $('price-select-all').addEventListener('click', () => {
        if (!(0, price_update_ui_1.priceControlState)(latest.priceUpdate, sellerMallId, priceChosen, busy, (0, price_update_ui_1.initialListingBlocksPrice)(latest.state)).select)
            return;
        priceChosen.clear();
        for (const item of (0, price_update_ui_1.pricePlanForMall)(latest.priceUpdate, sellerMallId)?.items ?? [])
            if (item.status === 'ready')
                priceChosen.add(item.id);
        renderSellerOperations();
    });
    $('price-clear-selection').addEventListener('click', () => {
        if (!(0, price_update_ui_1.priceControlState)(latest.priceUpdate, sellerMallId, priceChosen, busy, (0, price_update_ui_1.initialListingBlocksPrice)(latest.state)).select)
            return;
        priceChosen.clear();
        renderSellerOperations();
    });
    $('ops-prev').addEventListener('click', () => { sellerOpsPage--; renderSellerOperations(); });
    $('ops-next').addEventListener('click', () => { sellerOpsPage++; renderSellerOperations(); });
    const startResearchScan = () => {
        void action(async () => {
            const tabId = Number($('shop-tabs').value);
            if (!tabId)
                throw new Error('Hãy mở và chọn tab shop đối thủ Temu trước.');
            const res = await send({ type: 'SCAN_SHOP', tabId });
            message((0, ui_vi_1.noticeVi)(res.note) ?? 'Đã bắt đầu quét.', 'normal');
            await refresh();
        });
    };
    $('scan-all').addEventListener('click', startResearchScan);
    $('library-prev').addEventListener('click', () => goLibraryPage(libraryPage - 1));
    $('library-next').addEventListener('click', () => goLibraryPage(libraryPage + 1));
    $('cancel-scan').addEventListener('click', () => {
        void action(async () => {
            const tabId = Number($('shop-tabs').value);
            if (!tabId)
                throw new Error('Hãy chọn đúng tab đang quét.');
            await send({ type: 'STOP_SCAN', tabId });
            message('Đã yêu cầu dừng.', 'normal');
        });
    });
    $('shop-filter').addEventListener('change', () => { selectedShop = $('shop-filter').value; libraryPage = 1; renderProducts(); });
    const rerenderFiltered = () => { libraryPage = 1; renderProducts(); };
    $('search-products').addEventListener('input', rerenderFiltered);
    for (const id of ['sold-filter', 'sort-products', 'listing-filter'])
        $(id).addEventListener('change', rerenderFiltered);
    for (const id of ['minimum-sold', 'minimum-price', 'maximum-price'])
        $(id).addEventListener('input', rerenderFiltered);
    $('reset-filters').addEventListener('click', () => {
        selectedShop = filter_sort_1.DEFAULT_LIBRARY_FILTERS.shopId;
        $('shop-filter').value = '';
        $('search-products').value = '';
        $('sold-filter').value = filter_sort_1.DEFAULT_LIBRARY_FILTERS.sold;
        $('sort-products').value = filter_sort_1.DEFAULT_LIBRARY_FILTERS.sort;
        $('listing-filter').value = filter_sort_1.DEFAULT_LIBRARY_FILTERS.listing;
        for (const id of ['minimum-sold', 'minimum-price', 'maximum-price'])
            $(id).value = '';
        rerenderFiltered();
    });
    $('select-visible').addEventListener('change', e => changeSelection(e.target.checked ? 'page' : 'uncheck'));
    for (const [id, actionCount] of [['select-all', 'all'], ['clear-selection', 'clear']])
        $(id).addEventListener('click', () => changeSelection(actionCount));
    $('start').addEventListener('click', () => {
        void action(async () => {
            if ((0, price_update_ui_1.priceQueueLocksSeller)(latest.priceUpdate))
                throw new Error('Hoàn tất hoặc xử lý hàng đợi giá trước khi chạy chỉnh sửa sản phẩm.');
            if (deleteMode)
                throw new Error('Thoát chế độ xóa trước khi đăng bán.');
            if (!selectedSellerMall() || selectedSellerMall().sellerMallId !== sellerMallId)
                throw new Error('Mall ID chưa nhận diện hoặc đã thay đổi. Hãy đồng bộ shop trước.');
            const selected = (0, filter_sort_1.sortLibraryProducts)(allProducts.filter(p => chosen.has(p.key)), currentFilters().sort);
            if (selected.some(p => isSubmitted(p)))
                throw new Error(`Có sản phẩm đã Submit vào Seller Mall ${sellerMallId}. Hãy làm mới trước khi đăng.`);
            if (!selected.length)
                throw new Error('Hãy tích chọn ít nhất một sản phẩm nguồn.');
            if (new Set(selected.map(p => p.mallId)).size !== 1)
                throw new Error('Mỗi batch chỉ chọn sản phẩm từ một shop đối thủ.');
            const eligible = latest.targets?.filter(t => t.eligible).length ?? 0;
            const targetView = latest.targetView ?? 'Incomplete';
            if (initialSellerPreview?.view && initialSellerPreview.view !== targetView)
                throw new Error('Chế độ quét không khớp. Hãy mở lại Chỉnh sửa sản phẩm ở đúng tab.');
            if (!eligible)
                throw new Error(`Cần quét Seller ${targetView} trước, chưa có sản phẩm đích đủ điều kiện.`);
            if (!latest.sellerScan?.complete)
                throw new Error(`Chưa quét đầy đủ Seller ${targetView}. Hãy bấm Chỉnh sửa sản phẩm · ${targetView} để quét lại.`);
            const capacity = Math.min(selected.length, eligible), remaining = Math.max(0, selected.length - eligible);
            const visibleKeys = new Set(visibleProducts.map(p => p.key));
            const hiddenSelected = selected.filter(p => !visibleKeys.has(p.key)).length;
            if (!window.confirm(`Shop Seller hiện tại: ${selectedSellerMall().shopLabel} · Mall ${sellerMallId} (đọc trực tiếp từ trang Temu).\n\nĐã quét Seller: ${latest.sellerScan.rowsScanned} dòng trên ${latest.sellerScan.pagesScanned} trang.\nSản phẩm Seller đủ điều kiện: ${eligible}.\nSản phẩm đã chọn: ${selected.length}.\nThứ tự ưu tiên: ${$('sort-products').selectedOptions[0]?.textContent ?? 'Thứ tự hiển thị trên shop'} (cố định trong batch này).${hiddenSelected ? '\n\nLƯU Ý: ' + hiddenSelected + ' sản phẩm đã chọn đang bị ẩn bởi bộ lọc nhưng VẪN được đưa vào batch.' : ''}\n\nTối đa ${capacity} sản phẩm sẽ được Submit trong đợt này.${remaining ? '\n' + remaining + ' nguồn còn lại sẽ không dùng nếu hết sản phẩm đích.' : ''}\n\nChỉ sử dụng thông tin sản phẩm chính xác và hình ảnh có quyền sử dụng.\n\nBắt đầu đăng bán theo thứ tự ngay bây giờ?`))
                return;
            await permissionsForSelection(selected);
            const win = await chrome.windows.getCurrent();
            const response = await send({ type: 'CREATE_AND_START', sourceKeys: selected.map(p => p.key), windowId: win.id, sellerMallId });
            message((0, ui_vi_1.noticeVi)(response.note) ?? 'Batch đã bắt đầu.', 'success');
            await refresh();
        });
    });
    $('check-result').addEventListener('click', () => {
        void action(async () => {
            const result = await send({ type: 'CHECK_RESULT' });
            await refresh();
            const active = result.state?.items.find(i => i.key === result.state?.currentItemKey);
            message(active?.submitConfirmed ? 'Đã xác minh Submit. Bấm Tiếp tục để hoàn tất an toàn.' : 'Chưa xác minh được Submit. Không gửi lại; giữ hàng đợi tạm dừng và kiểm tra tại Seller Incomplete / All.', active?.submitConfirmed ? 'success' : 'error');
        });
    });
    for (const cmd of ['PAUSE', 'RESUME', 'RETRY', 'RESET_QUEUE']) {
        const id = cmd === 'RESET_QUEUE' ? 'reset' : cmd.toLowerCase();
        $(id).addEventListener('click', () => {
            void action(async () => {
                if (cmd === 'RESET_QUEUE' && !window.confirm('Xóa hàng đợi hiện tại? Sản phẩm đã lưu và lịch sử Submit xác nhận vẫn được giữ.'))
                    return;
                await send({ type: cmd });
                await refresh();
                message(`${({ PAUSE: 'Tạm dừng', RESUME: 'Tiếp tục', RETRY: 'Thử lại', RESET_QUEUE: 'Xóa hàng đợi' })[cmd]} đã yêu cầu. Kiểm tra trạng thái hàng đợi bên dưới.`, 'success');
            });
        });
    }
    $('save-delays').addEventListener('click', () => {
        void action(async () => {
            const step = Number($('step-delay').value), item = Number($('item-delay').value);
            await send({ type: 'SET_TIMING', timing: { stepDelayMs: step * 1000, itemDelayMs: item * 1000 } });
            await refresh();
            message('Đã lưu thời gian trễ.', 'success');
        });
    });
    $('backup').addEventListener('click', () => { void action(async () => { const r = await send({ type: 'EXPORT_BACKUP' }); download(r.backup ?? '{}', `temu-products-backup-${new Date().toISOString().slice(0, 10)}.json`); }); });
    $('export-log').addEventListener('click', () => { void action(async () => { const r = await send({ type: 'EXPORT_LOG' }); download(r.log ?? '{}', `temu-listing-log-${new Date().toISOString().slice(0, 10)}.json`); }); });
}
async function main() {
    galleryManager = (0, gallery_manager_1.attachGalleryManager)(async (key, urls, mainUrl) => {
        await send({ type: 'SAVE_IMAGE_SELECTION', sourceKey: key, includedUrls: urls, mainUrl });
        await refresh();
        message('Đã lưu bộ ảnh sử dụng cho Listing. Main Image đã cập nhật.', 'success');
    });
    wire();
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !changes[competitor_1.COMPETITOR_PRICING_SETTINGS_KEY])
            return;
        try {
            competitorSettings = changes[competitor_1.COMPETITOR_PRICING_SETTINGS_KEY].newValue
                ? (0, competitor_1.validateCompetitorPricingSettings)(changes[competitor_1.COMPETITOR_PRICING_SETTINGS_KEY].newValue)
                : { ...competitor_1.DEFAULT_COMPETITOR_PRICING };
        }
        catch {
            competitorSettings = { ...competitor_1.DEFAULT_COMPETITOR_PRICING };
        }
        lastFingerprint = '';
        if (!busy)
            void refresh().catch(() => undefined);
    });
    const data = await chrome.storage.local.get([selectedKey, competitor_1.COMPETITOR_PRICING_SETTINGS_KEY]);
    if (data[competitor_1.COMPETITOR_PRICING_SETTINGS_KEY]) {
        try {
            competitorSettings = (0, competitor_1.validateCompetitorPricingSettings)(data[competitor_1.COMPETITOR_PRICING_SETTINGS_KEY]);
        }
        catch {
            competitorSettings = { ...competitor_1.DEFAULT_COMPETITOR_PRICING };
        }
    }
    for (const key of Array.isArray(data[selectedKey]) ? data[selectedKey] : [])
        if (typeof key === 'string')
            chosen.add(key);
    await loadShopTabs();
    await refresh();
    await loadSellerTabs();
    // Refresh both the live Mall identity and its scoped Library/history; an
    // unchanged Products URL/Tab ID does NOT imply an unchanged shop.
    let syncing = false;
    setInterval(() => {
        if (busy || syncing)
            return;
        syncing = true;
        void (async () => {
            try {
                await loadSellerTabs();
                await refresh();
            }
            catch { /* Keep the previous UI until next sync. */ }
            finally {
                syncing = false;
            }
        })();
    }, 4000);
}
void main().catch(error => message(error instanceof Error ? error.message : String(error), 'error'));

},
1:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SELLER_WORKFLOW_OPTIONS = exports.SELLER_WORKFLOW_LABELS = void 0;
exports.sellerWorkflowStage = sellerWorkflowStage;
exports.workflowCounts = workflowCounts;
exports.filterSellerWorkflow = filterSellerWorkflow;
exports.SELLER_WORKFLOW_LABELS = {
    'price-green': 'Giá Base tích xanh / Kiểm tra giá đích',
    'price-not-green': 'Giá Base chưa tích xanh / Cần kiểm tra'
};
exports.SELLER_WORKFLOW_OPTIONS = ['price-green', 'price-not-green'];
function sellerWorkflowStage(row) {
    return row.priceApproved ? 'price-green' : 'price-not-green';
}
function workflowCounts(rows) {
    const counts = {};
    for (const row of rows) {
        const stage = sellerWorkflowStage(row);
        counts[stage] = (counts[stage] ?? 0) + 1;
    }
    return counts;
}
function filterSellerWorkflow(rows, stage, query) {
    const needle = query.trim().toLocaleLowerCase('en-US');
    return rows.filter(row => (!stage || sellerWorkflowStage(row) === stage) &&
        (!needle || [row.goodsId, row.productTitle, row.category, ...row.skuIds].some(s => s.toLocaleLowerCase('en-US').includes(needle))));
}

},
2:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STEP_LABELS = exports.LOCAL_ROOT_KEY = exports.DB_VERSION = exports.DB_NAME = exports.DEFAULT_SELLER_MALL_ID = exports.MAX_TITLE_LENGTH = exports.MIN_IMAGE_EDGE = exports.MAX_IMAGE_BYTES = exports.TEMU_ORIGIN = exports.IMAGES_PER_ITEM = exports.DEFAULT_TIMING = exports.STATE_KEY = exports.APP_VERSION = void 0;
exports.APP_VERSION = '1.3.30';
exports.STATE_KEY = 'topSalesManagerStateV1';
exports.DEFAULT_TIMING = { stepDelayMs: 3_000, itemDelayMs: 5_000 };
exports.IMAGES_PER_ITEM = 1;
exports.TEMU_ORIGIN = 'https://seller.temu.com';
exports.MAX_IMAGE_BYTES = 5 * 1024 * 1024;
exports.MIN_IMAGE_EDGE = 480;
exports.MAX_TITLE_LENGTH = 500;
exports.DEFAULT_SELLER_MALL_ID = '741070853918431';
exports.DB_NAME = 'temu-top-sales-manager-v1';
exports.DB_VERSION = 2;
exports.LOCAL_ROOT_KEY = 'root';
exports.STEP_LABELS = {
    preflight: 'Dùng Goods ID Seller đã lưu', open: 'Mở trang chỉnh sửa Seller', description: 'Chỉnh sửa tên sản phẩm', image: 'Tải ảnh chính',
    details: 'Từ mô tả sang chi tiết sản phẩm', variations: 'Từ chi tiết sang biến thể', offer: 'Từ biến thể sang giá bán',
    safety: 'Từ giá bán sang tuân thủ', submit: 'Gửi Submit sản phẩm', confirm: 'Xác nhận Submit trong Editor', close: 'Đóng trang chỉnh sửa', done: 'Hoàn thành'
};

},
3:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SCAN_STATE_VI = exports.ITEM_STATE_VI = exports.QUEUE_STATE_VI = void 0;
exports.issueVi = issueVi;
exports.noticeVi = noticeVi;
/** Vietnamese UI presentation only. Technical protocol codes, page selectors,
 * Mall/Goods/SKU identities and persisted data values are never translated. */
exports.QUEUE_STATE_VI = {
    Idle: 'Chưa chạy', Ready: 'Sẵn sàng', Running: 'Đang chạy', Pausing: 'Đang tạm dừng',
    Paused: 'Đã tạm dừng', Completed: 'Hoàn thành', Error: 'Lỗi'
};
exports.ITEM_STATE_VI = {
    Pending: 'Chờ xử lý', Running: 'Đang chạy', Paused: 'Tạm dừng', Error: 'Lỗi', Success: 'Thành công'
};
exports.SCAN_STATE_VI = {
    idle: 'Chưa quét', running: 'Đang quét', success: 'Hoàn tất', partial: 'Chưa đầy đủ', error: 'Lỗi'
};
const ISSUE_VI = {
    SELLER_TAB_CLOSED: 'Tab Seller đã đóng. Hãy mở một tab Seller Products đúng shop để tiếp tục.',
    SELLER_TAB_CHANGED: 'Tab Seller đã chuyển sang trang khác. Không chấp nhận dữ liệu cũ.',
    SELLER_TAB_REQUIRED: 'Cần mở trang seller.temu.com/products.html trong Chrome.',
    SELLER_MALL_NOT_READY: 'Mall ID chưa có trên trang Temu hoặc trang chưa tải xong. Hãy chờ rồi đồng bộ lại.',
    SELLER_MALL_READ_FAILED: 'Không đọc được Mall ID từ trang Temu. Hãy tải lại Seller Products.',
    SELLER_MALL_SWITCHING: 'Temu đang chuyển shop. Chờ hoàn tất trước khi thao tác.',
    SELLER_SHOP_CHANGED: 'Shop đã thay đổi. Dữ liệu và Queue vẫn khóa theo Mall ID ban đầu.',
    SELLER_TAB_UNAVAILABLE: 'Không tìm thấy tab Seller Products hợp lệ.',
    SELLER_PAGINATION_UNCERTAIN: 'Không xác minh được phân trang. Không lưu kết quả thiếu.',
    SELLER_PAGE_OUT_OF_ORDER: 'Thứ tự trang Seller không đúng, đã dừng để bảo vệ dữ liệu.',
    SELLER_ROWS_NOT_READY: 'Danh sách sản phẩm Seller chưa tải xong.',
    SELLER_DUPLICATE_SKU_ID: 'Phát hiện trùng SKU ID trong cùng Goods ID, cần kiểm tra.',
    SELLER_DUPLICATE_GOODS_ID: 'Phát hiện Goods ID trùng bất thường, cần kiểm tra.',
    SELLER_SKU_ID_REQUIRED: 'Có nhiều dòng cùng Goods ID nhưng thiếu SKU ID để phân biệt.',
    SELLER_ID_MISSING: 'Có dòng sản phẩm không đọc được Goods ID.',
    SELLER_TOTAL_CHANGED: 'Tổng số sản phẩm Seller thay đổi trong lúc quét.',
    SELLER_PAGES_INCOMPLETE: 'Số dòng quét không khớp tổng Temu công bố.',
    SELLER_NEXT_UNVERIFIED: 'Không xác nhận được nút sang trang Seller.',
    SELLER_MALL_ANCHOR_LOST: 'Không thể xác minh shop của batch từ tab Seller còn mở.',
    BATCH_MALL_LOCKED: 'Batch đang khóa theo một Mall ID khác. Không thực hiện thao tác.',
    LISTING_RUN_ACTIVE: 'Hàng đợi đăng bán đang chạy. Tạm dừng trước khi quét Seller Operations.',
    SCAN_RUNNING: 'Đang có phiên quét sản phẩm khác.',
    SCAN_NOT_RUNNING: 'Hiện không có phiên quét đang chạy.',
    SCAN_NOT_REQUESTED: 'Chưa có yêu cầu quét từ Dashboard.',
    SCAN_MODE_MISMATCH: 'Chế độ quét không đúng.',
    SCAN_INJECTION_FAILED: 'Không thể chạy bộ quét trên tab Temu.',
    DATABASE_BLOCKED: 'IndexedDB bị khóa bởi tab cũ hoặc DevTools. Đóng tab cũ, Reload extension và quét lại.',
    DATABASE_CONNECTION_CLOSED: 'Kết nối IndexedDB cũ đã bị đóng. Extension sẽ mở lại khi lưu; nếu lỗi tiếp diễn hãy Reload.',
    DATABASE_SCHEMA_MISSING: 'Thiếu bảng dữ liệu IndexedDB. Reload extension và kiểm tra phiên bản trước khi thao tác.',
    DATABASE_VERSION_CONFLICT: 'Phiên bản IndexedDB không tương thích. Không tự xóa dữ liệu.',
    DATABASE_QUOTA_EXCEEDED: 'Chrome không đủ dung lượng lưu dữ liệu. Hãy giải phóng dung lượng, không xóa lịch sử Listing.',
    DATABASE_ACCESS_DENIED: 'Chrome đang chặn IndexedDB của extension.',
    DATABASE_TRANSACTION_ABORTED: 'Giao dịch IndexedDB đã bị hủy; chưa xác nhận lưu dữ liệu quét.',
    DATABASE_WRITE_FAILED: 'Chrome báo lỗi khi lưu IndexedDB. Hãy xem thông báo lỗi kỹ thuật.',
    DATABASE_OPERATION_FAILED: 'Lỗi lưu dữ liệu IndexedDB. Hãy xem thông báo chi tiết.',
    SELLER_SCAN_REQUIRED: 'Chưa có kết quả quét Seller Incomplete đầy đủ cho shop hiện tại.',
    SELLER_SCAN_STALE: 'Dữ liệu quét Seller đã quá hạn. Hãy quét lại trước khi đăng.',
    NO_ELIGIBLE_TARGETS: 'Không có sản phẩm Seller đủ điều kiện để đăng bán.',
    CONTENT_NOT_READY: 'Trang Temu chưa sẵn sàng. Hãy tải lại trang.',
    CONTENT_VERSION_MISMATCH: 'Tab Temu đang dùng adapter phiên bản cũ. Hãy Refresh trang.',
    UPLOAD_NOT_CONFIRMED: 'Ảnh chính đã tải nhưng chưa xác nhận trạng thái sẵn sàng. Kiểm tra popup trước khi thử lại.',
    SUBMIT_RESULT_UNKNOWN: 'Không xác minh được kết quả Submit. Không gửi lại để tránh trùng.',
    SUBMIT_NOT_CONFIRMED: 'Submit chưa được xác nhận. Cần kiểm tra trước khi tiếp tục.',
    BRAND_FIELD_NOT_FOUND: 'Không tìm thấy trường Brand ở trang chỉnh sửa.',
    LISTING_NOT_FOUND: 'Không tìm thấy Goods ID trong danh sách Seller tương ứng.',
    IMAGE_MISSING: 'Sản phẩm nguồn thiếu URL ảnh chính hợp lệ.',
    IMAGE_TOO_LARGE: 'Ảnh vượt giới hạn dung lượng Temu cho phép.',
    QUEUE_PAUSED: 'Hàng đợi đã tạm dừng.',
    COMMAND_INTERRUPTED: 'Trang đã đổi hoặc mất kết nối khi thực hiện. Cần kiểm tra trạng thái trước khi thử lại.',
    UNKNOWN_COMMAND: 'Extension chưa hỗ trợ thao tác này.'
};
function issueVi(code, detail) {
    const key = code ?? 'UNKNOWN';
    if (ISSUE_VI[key])
        return `${key}: ${ISSUE_VI[key]}`;
    // Preserve a short, useful original error when no registered mapping exists;
    // the old UNKNOWN message hid the only clue after an IndexedDB deletion.
    if ((key === 'UNKNOWN' || key === 'UNEXPECTED_ERROR') && detail)
        return `${key}: ${detail.slice(0, 260)}`;
    // Preserve diagnostic code; never invent a successful result from a raw error.
    const goods = detail?.match(/\bGoods ID\s*(\d{10,40})\b/i)?.[1];
    return `${key}: Đã xảy ra lỗi trong quá trình xử lý${goods ? ` (Goods ID ${goods})` : ''}. Xem Nhật ký chẩn đoán để biết chi tiết.`;
}
/** Only the Dashboard presentation is localized. Queue checkpoints and
 * technical protocol values retain their original stable English values. */
function noticeVi(input) {
    if (!input)
        return input;
    const exact = {
        'Queue cleared; completed Seller receipts and saved research products are retained.': 'Đã xóa hàng đợi; lịch sử Submit xác nhận và sản phẩm nghiên cứu vẫn được giữ.',
        'Queue paused. Resolve the error shown under the item before continuing.': 'Hàng đợi đã tạm dừng. Hãy xử lý lỗi của sản phẩm trước khi tiếp tục.',
        'Seller targets exhausted. Unused source products are preserved; scan additional Seller rows to resume.': 'Đã hết sản phẩm Seller đủ điều kiện. Nguồn chưa dùng vẫn được giữ; quét thêm sản phẩm Seller để tiếp tục.',
        'Submission confirmed. Processing tab closed.': 'Đã xác nhận Submit. Tab xử lý đã đóng.',
        'Submission confirmed. Processing tab was already closed.': 'Đã xác nhận Submit. Tab xử lý đã đóng từ trước.',
        'Submission confirmed. The previous tab was left open because its ownership changed; close it manually if still present.': 'Đã xác nhận Submit. Tab cũ được giữ mở do quyền sở hữu tab thay đổi; có thể đóng thủ công.'
    };
    if (exact[input])
        return exact[input];
    const saved = input.match(/^Saved (\d+) selected products and (\d+) Seller target rows\.$/);
    if (saved)
        return `Đã lưu ${saved[1]} sản phẩm nguồn và ${saved[2]} dòng đích Seller.`;
    const added = input.match(/^Added (\d+) new Seller target rows\.$/);
    if (added)
        return `Đã bổ sung ${added[1]} dòng đích Seller.`;
    const partial = input.match(/^Started (\d+) selected sources for Seller Mall (\d+) with (\d+) eligible targets\.$/);
    if (partial)
        return `Đã bắt đầu ${partial[1]} sản phẩm nguồn cho Mall ${partial[2]}, với ${partial[3]} sản phẩm Seller đủ điều kiện.`;
    if (input.startsWith('Goods ID ') && input.includes('still unverified'))
        return 'Chưa xác minh được kết quả Submit; không gửi lại. Hãy kiểm tra Seller rồi dùng Kiểm tra kết quả.';
    if (input.startsWith('Goods ID ') && input.includes('matching submission evidence'))
        return 'Đã tìm được bằng chứng Submit. Bấm Tiếp tục để hoàn tất an toàn; không gửi Submit lại.';
    return input;
}

},
4:function(require,module,exports){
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
5:function(require,module,exports){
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
6:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_COMPETITOR_PRICING = exports.COMPETITOR_PRICING_SETTINGS_KEY = void 0;
exports.validateCompetitorPricingSettings = validateCompetitorPricingSettings;
exports.estimatedBaseAfterPromotion = estimatedBaseAfterPromotion;
exports.estimatedBuyerPriceFromBase = estimatedBuyerPriceFromBase;
exports.suggestedBaseFromCompetitor = suggestedBaseFromCompetitor;
exports.validateBaseOverride = validateBaseOverride;
exports.basePriceForLibraryProduct = basePriceForLibraryProduct;
/** Separate V2 key: legacy 1.271 assumptions must never be silently reused. */
exports.COMPETITOR_PRICING_SETTINGS_KEY = 'topSalesManagerCompetitorPricingSettingsV2';
exports.DEFAULT_COMPETITOR_PRICING = Object.freeze({
    model: 'promotion-plus-add-on',
    estimatedAddOnUsd: 3,
    targetDifferenceUsd: 0,
    promotionPercent: 15
});
const ceilUsd = (value) => Math.ceil(value * 100 - 1e-9) / 100;
const roundUsd = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
function validateCompetitorPricingSettings(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input))
        throw new Error('INVALID_COMPETITOR_PRICING_SETTINGS');
    const c = input;
    if (c.model !== 'base-plus-add-on' && c.model !== 'promotion-plus-add-on')
        throw new Error('INVALID_COMPETITOR_PRICING_SETTINGS: Unknown price model.');
    if (typeof c.estimatedAddOnUsd !== 'number' || !Number.isFinite(c.estimatedAddOnUsd)
        || c.estimatedAddOnUsd < 0 || c.estimatedAddOnUsd > 1000)
        throw new Error('INVALID_COMPETITOR_PRICING_SETTINGS: Estimated add-on must be between $0 and $1,000.');
    if (typeof c.targetDifferenceUsd !== 'number' || !Number.isFinite(c.targetDifferenceUsd)
        || c.targetDifferenceUsd < -1000 || c.targetDifferenceUsd > 1000)
        throw new Error('INVALID_COMPETITOR_PRICING_SETTINGS: Target difference must be between -$1,000 and $1,000.');
    if (typeof c.promotionPercent !== 'number' || !Number.isFinite(c.promotionPercent)
        || c.promotionPercent < 0 || c.promotionPercent >= 100)
        throw new Error('INVALID_COMPETITOR_PRICING_SETTINGS: Promotion must be between 0% and below 100%.');
    return {
        model: c.model,
        estimatedAddOnUsd: c.estimatedAddOnUsd,
        targetDifferenceUsd: c.targetDifferenceUsd,
        promotionPercent: c.promotionPercent
    };
}
const promotionFraction = (settings) => settings.model === 'promotion-plus-add-on' ? (1 - settings.promotionPercent / 100) : 1;
/** Keep the unrounded amount for adding the fee before the final buyer-price rounding. */
function baseAfterPromotionRaw(basePrice, settings) {
    if (typeof basePrice !== 'number' || !Number.isFinite(basePrice) || basePrice <= 0)
        return null;
    return basePrice * promotionFraction(settings);
}
/** Our Seller Base after our configured promotion, before the estimated add-on fee. */
function estimatedBaseAfterPromotion(basePrice, settings = exports.DEFAULT_COMPETITOR_PRICING) {
    const c = validateCompetitorPricingSettings(settings);
    const afterPromotion = baseAfterPromotionRaw(basePrice, c);
    return afterPromotion === null ? null : roundUsd(afterPromotion);
}
/** Price shown to buyer (estimate) from a Seller Base, in the configured model. */
function estimatedBuyerPriceFromBase(basePrice, settings = exports.DEFAULT_COMPETITOR_PRICING) {
    const c = validateCompetitorPricingSettings(settings);
    const afterPromotion = baseAfterPromotionRaw(basePrice, c);
    return afterPromotion === null ? null : roundUsd(afterPromotion + c.estimatedAddOnUsd);
}
/** Returns null for missing Price or if the assumed fee makes the desired Base nonpositive.
 * Base-plus-add-on: Competitor Price - Add-on - desired buyer undercut.
 * Promotion-plus-add-on (default): (Competitor Price - Add-on - undercut)/(1-our promotion).
 * Apply only the selected model, then round up to cents. Always derive from the
 * original competitor Price so refreshing/rescanning cannot compound a change.
 */
function suggestedBaseFromCompetitor(competitorPrice, settings = exports.DEFAULT_COMPETITOR_PRICING) {
    const c = validateCompetitorPricingSettings(settings);
    if (typeof competitorPrice !== 'number' || !Number.isFinite(competitorPrice) || competitorPrice <= 0)
        return null;
    const buyerTarget = competitorPrice - c.estimatedAddOnUsd - c.targetDifferenceUsd;
    const fraction = promotionFraction(c);
    const raw = buyerTarget / fraction;
    if (!Number.isFinite(raw) || raw <= 0 || raw > 1000000)
        return null;
    return ceilUsd(raw);
}
/** Manual overrides must be cents and survive rescans and shared setting changes. */
function validateBaseOverride(input) {
    if (typeof input !== 'number' || !Number.isFinite(input) || input <= 0 || input > 1000000
        || Math.abs(input * 100 - Math.round(input * 100)) > 1e-6)
        throw new Error('INVALID_BASE_OVERRIDE: Enter a positive USD Base Price with at most 2 decimal places.');
    return Math.round(input * 100) / 100;
}
function basePriceForLibraryProduct(competitorPrice, manualOverride, settings = exports.DEFAULT_COMPETITOR_PRICING) {
    if (manualOverride !== undefined && manualOverride !== null)
        return { value: validateBaseOverride(manualOverride), origin: 'manual' };
    const suggested = suggestedBaseFromCompetitor(competitorPrice, settings);
    return { value: suggested, origin: suggested === null ? 'missing' : 'estimated' };
}

},
7:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PRICE_STEP_LABELS = exports.PRICE_QUEUE_LABELS = exports.PRICE_ITEM_LABELS = void 0;
exports.pricePlanIsCurrent = pricePlanIsCurrent;
exports.pricePlanForMall = pricePlanForMall;
exports.initialListingBlocksPrice = initialListingBlocksPrice;
exports.priceHasUncertainResult = priceHasUncertainResult;
exports.priceQueueLocksSeller = priceQueueLocksSeller;
exports.priceItemLabel = priceItemLabel;
exports.filterPriceItems = filterPriceItems;
exports.reconcilePriceSelection = reconcilePriceSelection;
exports.priceControlState = priceControlState;
const inactive_restrictions_1 = require("../seller/inactive-restrictions");
exports.PRICE_ITEM_LABELS = {
    ready: 'Sẵn sàng cập nhật', blocked: 'Chưa đủ điều kiện', unchanged: 'Giá đã đúng',
    pending: 'Đã có yêu cầu · Chờ Temu xử lý', running: 'Đang cập nhật',
    submitted: 'Đã gửi giá · Chờ Temu xử lý', error: 'Lỗi · Đã tạm dừng', uncertain: 'Chưa rõ kết quả · Cần kiểm tra'
};
exports.PRICE_QUEUE_LABELS = {
    Idle: 'Chưa có bản giá', Ready: 'Sẵn sàng', Running: 'Đang chạy', Pausing: 'Đang tạm dừng', Paused: 'Tạm dừng', Completed: 'Đã xử lý hết mục đã chọn'
};
exports.PRICE_STEP_LABELS = {
    prepare: 'Mở form và nhập giá', submit: 'Gửi giá', confirm: 'Xác nhận điều chỉnh', dismiss: 'Đóng thông báo kết quả', done: 'Đã xử lý'
};
function pricePlanIsCurrent(plan) {
    return plan?.inactiveRestrictionsVersion === inactive_restrictions_1.INACTIVE_RESTRICTIONS_VERSION;
}
function pricePlanForMall(state, mallId) {
    return mallId && state?.plan?.sellerMallId === mallId ? state.plan : undefined;
}
function initialListingBlocksPrice(state) {
    return Boolean(state && (['Running', 'Pausing'].includes(state.status) || state.inFlight
        || state.items.some(item => item.submitAttempted && !item.submitConfirmed)));
}
function priceHasUncertainResult(state) {
    return Boolean(state?.plan?.items.some(item => item.status === 'uncertain'
        || !item.evidence && (item.step === 'submit' && item.submitAttempted || item.step === 'confirm' && item.confirmAttempted)));
}
/** A paused run may still own a price dialog or an unresolved submission. */
function priceQueueLocksSeller(state) {
    return Boolean(state && (['Running', 'Pausing'].includes(state.status)
        || state.status === 'Paused' && state.runId || priceHasUncertainResult(state)));
}
function priceItemLabel(item) {
    return item.status === 'submitted' && item.evidence?.kind === 'current-price'
        ? 'Đã xác minh giá hiện tại' : exports.PRICE_ITEM_LABELS[item.status];
}
function filterPriceItems(items, status, query) {
    const needle = query.trim().toLocaleLowerCase('en-US');
    return items.filter(item => (!status || item.status === status) && (!needle ||
        [item.goodsId, item.skuId, ...item.skuIds, item.sourceGoodsId ?? '', item.productTitle]
            .some(value => value.toLocaleLowerCase('en-US').includes(needle))));
}
/** Keep user selection through polling; a new preview starts with eligible rows selected. */
function reconcilePriceSelection(state, mallId, previousKey, selected) {
    const plan = pricePlanForMall(state, mallId);
    if (!plan)
        return { key: '', selected: new Set() };
    const key = `${mallId}:${plan.id}:${state.status === 'Completed' ? 'completed' : 'active'}`;
    if (!['Ready', 'Completed'].includes(state.status))
        return { key, selected: new Set(state.selectedIds) };
    const ready = new Set(pricePlanIsCurrent(plan) ? plan.items.filter(item => item.status === 'ready').map(item => item.id) : []);
    // The Completed transition changes the selection key exactly once. This
    // chooses untouched rows without overriding subsequent user deselection.
    return { key, selected: key === previousKey ? new Set([...selected].filter(id => ready.has(id))) : ready };
}
function priceControlState(state, mallId, selected, busy = false, initialRunning = false) {
    const plan = pricePlanForMall(state, mallId), items = plan?.items ?? [];
    const selectedReady = items.filter(item => item.status === 'ready' && selected.has(item.id));
    const uncertain = priceHasUncertainResult(state);
    const paused = state?.status === 'Paused';
    const blocked = busy || initialRunning;
    return {
        selectedReady,
        select: !blocked && pricePlanIsCurrent(plan) && ['Ready', 'Completed'].includes(state?.status ?? ''),
        start: !blocked && pricePlanIsCurrent(plan) && ['Ready', 'Completed'].includes(state?.status ?? '') && selectedReady.length > 0,
        pause: !busy && state?.status === 'Running',
        resume: !blocked && Boolean(plan) && paused && !uncertain && !items.some(item => item.status === 'error'),
        retry: !blocked && Boolean(plan) && paused && !uncertain && items.some(item => item.status === 'error'),
        check: !blocked && Boolean(plan) && paused && uncertain,
        reset: !blocked && Boolean(plan) && !['Running', 'Pausing'].includes(state?.status ?? '') && !uncertain && !items.some(item => item.submitAttempted && !item.evidence || item.evidence && item.step !== 'done')
    };
}

},
8:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.INACTIVE_RESTRICTIONS_VERSION = void 0;
exports.hasReviewBlockedReason = hasReviewBlockedReason;
exports.inactiveRowRestriction = inactiveRowRestriction;
exports.inactiveRestrictionsByGoodsId = inactiveRestrictionsByGoodsId;
/** Shared safety policy for every write initiated from Seller Products > Inactive.
 * Product editing and Base Price updating must evaluate the same row evidence.
 * The version is stored on new Price plans to reject pre-policy previews. */
exports.INACTIVE_RESTRICTIONS_VERSION = 1;
function hasReviewBlockedReason(text) {
    return typeof text === 'string' && /review\s*blocked\s*reason/i.test(text);
}
/** An exact visible Apply control must be read from the row's BASE PRICE cell
 * by operations-reader. Never match a site-wide Apply button. */
function inactiveRowRestriction(row) {
    if (hasReviewBlockedReason(row.substatus))
        return {
            code: 'review-blocked', reason: 'Review blocked reason: Temu đang chặn đánh giá sản phẩm; không chỉnh sửa trong tab Inactive.'
        };
    if (row.priceOfferApply === true)
        return {
            code: 'price-suggestion-apply', reason: 'Giá Base có đề xuất kèm nút Apply; không chỉnh sửa sản phẩm hoặc giá trong tab Inactive.'
        };
    if (row.priceOfferApply !== false)
        return {
            code: 'not-checked', reason: 'Chưa xác minh trạng thái Apply trong ô Base Price; hãy quét lại tab Inactive.'
        };
    return undefined;
}
/** The scope of both operations is Goods ID. If even one of its SKU rows is
 * blocked, reject the entire Goods ID regardless of row/page order. */
function inactiveRestrictionsByGoodsId(rows) {
    const restricted = new Map();
    for (const row of rows) {
        const rule = inactiveRowRestriction(row);
        if (rule && !restricted.has(row.goodsId))
            restricted.set(row.goodsId, rule);
    }
    return restricted;
}

},
9:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LIBRARY_PAGE_SIZE = void 0;
exports.paginate = paginate;
exports.pageNumbers = pageNumbers;
/** Local-only Product Library pagination. Selection and listing queues still work
 * on the full filtered list; only table rendering is limited to 25 rows. */
exports.LIBRARY_PAGE_SIZE = 25;
function paginate(items, requestedPage, pageSize = exports.LIBRARY_PAGE_SIZE) {
    if (!Number.isInteger(pageSize) || pageSize < 1)
        throw new Error('INVALID_PAGE_SIZE');
    const total = items.length, totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Number.isFinite(requestedPage) ? Math.max(1, Math.min(totalPages, Math.trunc(requestedPage))) : 1;
    const start = (page - 1) * pageSize;
    return { rows: items.slice(start, start + pageSize), page, totalPages, total, from: total === 0 ? 0 : start + 1, to: Math.min(total, start + pageSize) };
}
/** Concise page numbers: first/last plus one neighbor on each side. */
function pageNumbers(page, totalPages) {
    const pages = [...new Set([1, totalPages, page - 1, page, page + 1].filter(n => n >= 1 && n <= totalPages))].sort((a, b) => a - b);
    const result = [];
    for (let i = 0; i < pages.length; i++) {
        if (i && pages[i] - pages[i - 1] > 1)
            result.push('...');
        result.push(pages[i]);
    }
    return result;
}

},
10:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.chooseSellerProductsTab = chooseSellerProductsTab;
function chooseSellerProductsTab(tabs, preferredTabId, preferredMallId) {
    const ready = tabs.filter(tab => tab.identity && tab.syncState !== 'unavailable');
    if (!ready.length)
        return undefined;
    // Reuse the same tab if it exists. A Switch stores event on this tab will
    // be handled by the dashboard as a Mall switch, never a stale cached link.
    const previous = ready.find(tab => tab.id === preferredTabId);
    if (previous)
        return previous;
    // On tab close, prefer another tab with the same live Mall identity.
    return ready.find(tab => tab.identity?.sellerMallId === preferredMallId) ?? ready[0];
}

},
11:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.initialTargetPreviewRows = initialTargetPreviewRows;
exports.filterInitialTargetRows = filterInitialTargetRows;
/** Read-only adapter for the one existing SCAN_SELLER result.
 * It MUST NOT create a second target queue or change eligibility/order.
 * Fields missing in older saved snapshots remain blank, never guessed. */
function initialTargetPreviewRows(targets) {
    return targets.filter(target => target.eligible).map(target => ({
        goodsId: target.goodsId,
        skuIds: target.skuIds ?? [],
        productTitle: target.productTitle ?? '',
        category: target.category ?? '',
        status: target.statusText === 'Inactive' ? 'Inactive' : 'Incomplete', substatus: target.statusText === 'Inactive' ? '' : target.statusText,
        basePrice: target.basePrice ?? '',
        priceApproved: target.approvedBasePrice,
        initialPriceEvidence: target.initialPriceEvidence,
        quantity: target.quantity ?? '',
        page: target.page,
        orderIndex: target.orderIndex
    }));
}
/** Search never modifies the queued Seller targets. */
function filterInitialTargetRows(rows, query) {
    const text = query.trim().toLocaleLowerCase('en-US');
    return !text ? [...rows] : rows.filter(row => [row.goodsId, row.productTitle, row.category, ...row.skuIds]
        .some(value => value.toLocaleLowerCase('en-US').includes(text)));
}

},
12:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.initialQueueOverlayByGoodsId = initialQueueOverlayByGoodsId;
function initialQueueOverlayByGoodsId(targets, state, mallId) {
    const result = new Map();
    if (!mallId || !state)
        return result;
    const targetsByGoods = new Set(targets.filter(t => t.eligible).map(t => t.goodsId));
    const sameBatch = state.sellerMallId === mallId;
    // A QueueItem starts with goodsId='' and receives an actual Seller target
    // only at preflight. Never attach pending sources to target rows by index.
    if (sameBatch)
        for (const item of state.items) {
            if (!item.goodsId || !targetsByGoods.has(item.goodsId))
                continue;
            const prev = result.get(item.goodsId);
            result.set(item.goodsId, prev
                ? { kind: 'conflict', reason: `Nhiều sản phẩm nguồn được gắn vào cùng Goods ID ${item.goodsId}. Hãy kiểm tra checkpoint.` }
                : { kind: 'assigned', item });
        }
    if (sameBatch)
        for (const skipped of state.skippedTargets) {
            if (!targetsByGoods.has(skipped.goodsId))
                continue;
            if (result.has(skipped.goodsId)) {
                result.set(skipped.goodsId, { kind: 'conflict', reason: `Goods ID ${skipped.goodsId} xuất hiện trong cả Queue và danh sách bỏ qua.` });
            }
            else
                result.set(skipped.goodsId, { kind: 'skipped', skipped });
        }
    // Confirmed completions may outlive Reset Queue. Scope by the *receipt*'s
    // Mall ID; completionHistory can contain past batches from other shops.
    for (const goodsId of targetsByGoods) {
        if (result.has(goodsId))
            continue;
        const receipt = state.completionHistory[goodsId];
        if (receipt?.sellerMallId === mallId && Number.isFinite(Date.parse(receipt.completedAt)))
            result.set(goodsId, { kind: 'submitted-earlier', receipt });
    }
    return result;
}

},
13:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.attachGalleryManager = attachGalleryManager;
const product_merge_1 = require("../database/product-merge");
const paths_1 = require("../assets/paths");
const $ = (id) => document.getElementById(id);
const node = (tag, cls, text) => {
    const value = document.createElement(tag);
    if (cls)
        value.className = cls;
    if (text !== undefined)
        value.textContent = text;
    return value;
};
/** A single reusable editor in Product Library. No separate image DB or listing queue. */
function attachGalleryManager(save) {
    let product;
    let all = [];
    let selected = new Set();
    let main = '';
    let saving = false;
    const wrapper = $('image-gallery-modal');
    const grid = $('image-gallery-grid');
    const info = $('image-gallery-info');
    const status = $('image-gallery-status');
    const saveButton = $('image-gallery-save');
    function update() {
        grid.replaceChildren();
        if (!product)
            return;
        for (let index = 0; index < all.length; index++) {
            const url = all[index], included = selected.has(url), isMain = main === url;
            const cell = node('article', `gallery-tile${included ? '' : ' excluded'}${isMain ? ' main-image' : ''}`);
            const image = document.createElement('img');
            image.alt = `Ảnh sản phẩm ${index + 1}`;
            image.loading = 'lazy';
            image.referrerPolicy = 'no-referrer';
            try {
                image.src = (0, paths_1.validateImageUrl)(url).href;
            }
            catch { /* No untrusted protocols. */ }
            const head = node('div', 'gallery-tile-heading');
            head.append(node('span', 'gallery-index-label', `Ảnh ${index + 1}`));
            if (isMain)
                head.append(node('span', 'gallery-main-label', 'Main image'));
            const actions = node('div', 'gallery-tile-actions');
            const choose = document.createElement('button');
            choose.type = 'button';
            choose.className = 'gallery-main-button' + (isMain ? ' current' : '');
            choose.textContent = isMain ? 'Ảnh chính' : included ? 'Chọn ảnh chính' : 'Đã loại';
            choose.disabled = saving || !included || isMain;
            choose.title = isMain ? 'Đây là ảnh chính hiện tại' : included ? 'Đặt ảnh này làm Main image khi listing' : 'Ảnh này đang bị loại khỏi bộ listing';
            choose.addEventListener('click', () => { main = url; status.textContent = ''; update(); });
            const include = document.createElement('button');
            include.type = 'button';
            include.className = 'gallery-icon-button' + (included ? ' remove' : ' restore');
            include.innerHTML = included ? '&#128465;' : '&#8634;';
            include.title = included ? 'Loại ảnh khỏi bộ Listing (có thể khôi phục)' : 'Khôi phục ảnh vào bộ Listing';
            include.setAttribute('aria-label', `${included ? 'Loại' : 'Khôi phục'} ảnh ${index + 1}`);
            include.disabled = saving || (included && selected.size === 1);
            include.addEventListener('click', () => {
                if (included) {
                    selected.delete(url);
                    if (main === url)
                        main = all.find(x => selected.has(x)) ?? '';
                }
                else {
                    selected.add(url);
                    if (!main)
                        main = url;
                }
                status.textContent = '';
                update();
            });
            actions.append(choose, include);
            cell.append(image, head, actions);
            grid.append(cell);
        }
        info.textContent = `${selected.size} / ${all.length} ảnh được giữ · ${all.length - selected.size} ảnh đã loại`;
        saveButton.disabled = saving || !main || selected.size === 0;
    }
    function close() { if (saving)
        return; wrapper.hidden = true; product = undefined; }
    $('image-gallery-close').addEventListener('click', close);
    $('image-gallery-cancel').addEventListener('click', close);
    $('image-gallery-restore').addEventListener('click', () => {
        selected = new Set(all);
        if (!selected.has(main))
            main = all[0] ?? '';
        status.textContent = '';
        update();
    });
    saveButton.addEventListener('click', () => {
        void (async () => {
            if (!product || saving)
                return;
            saving = true;
            status.textContent = 'Đang lưu lựa chọn ảnh…';
            update();
            try {
                const urls = all.filter(url => selected.has(url));
                await save(product.key, urls, main);
                saving = false;
                close();
            }
            catch (error) {
                saving = false;
                status.textContent = error instanceof Error ? error.message : String(error);
                update();
            }
        })();
    });
    wrapper.addEventListener('click', event => { if (event.target === wrapper)
        close(); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && !wrapper.hidden)
        close(); });
    return { open(value) {
            if (saving)
                return;
            product = value;
            all = (0, product_merge_1.galleryForProduct)(value);
            selected = new Set((0, product_merge_1.selectedGalleryForProduct)(value));
            main = value.imageSelection?.mainUrl ?? value.imageUrl;
            if (!selected.has(main))
                main = all.find(x => selected.has(x)) ?? '';
            $('image-gallery-title').textContent = value.title;
            status.textContent = '';
            wrapper.hidden = false;
            update();
            $('image-gallery-close').focus();
        }, close };
}

},
14:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.galleryForProduct = galleryForProduct;
exports.selectedGalleryForProduct = selectedGalleryForProduct;
exports.mergeProduct = mergeProduct;
exports.withImageSelection = withImageSelection;
const model_1 = require("../product-capture/model");
const paths_1 = require("../assets/paths");
function galleryForProduct(product) {
    const all = (0, model_1.cleanGalleryUrls)(product.imageUrls ?? []);
    if (product.imageUrl && !all.includes(product.imageUrl)) {
        try {
            (0, paths_1.validateImageUrl)(product.imageUrl);
            all.push(product.imageUrl);
        }
        catch { /* Invalid legacy URL. */ }
    }
    return all;
}
function selectedGalleryForProduct(product) {
    const all = galleryForProduct(product);
    const chosen = product.imageSelection?.includedUrls;
    if (!chosen)
        return all;
    const included = new Set(chosen);
    return all.filter(url => included.has(url));
}
/** Converge both collectors into one existing Product record; selections are
 * operator-owned, while the full gallery is additive and never loses images.
 * A later shop scan cannot reset a deliberately selected Main Image or Base.
 */
function mergeProduct(existing, incoming) {
    if (!existing)
        return { ...incoming, imageUrls: galleryForProduct(incoming) };
    const newerCapture = incoming.captureMethod === 'product-detail';
    // For an older card-only scan (one thumbnail), the detailed gallery is
    // authoritative. Do not carry an unrelated/stale thumbnail into the 6 photos.
    const legacyCardOnly = newerCapture && !existing.imageSelection && !existing.captureMethod
        && galleryForProduct(existing).length <= 1;
    const gallery = legacyCardOnly ? [] : [...galleryForProduct(existing)];
    for (const url of galleryForProduct(incoming))
        if (!gallery.includes(url))
            gallery.push(url);
    const selected = existing.imageSelection;
    const main = selected?.mainUrl && gallery.includes(selected.mainUrl)
        ? selected.mainUrl
        : newerCapture ? incoming.imageUrl : existing.imageUrl || incoming.imageUrl;
    const imageUrl = main && gallery.includes(main) ? main : gallery[0] ?? '';
    return {
        ...existing,
        ...incoming,
        // A detail capture is not a shop scan: it must not erase historical rank or sold data.
        scanId: newerCapture ? existing.scanId : incoming.scanId,
        rank: newerCapture ? existing.rank : incoming.rank,
        sold: newerCapture ? existing.sold : incoming.sold,
        soldText: newerCapture ? existing.soldText : incoming.soldText,
        scanMode: newerCapture ? existing.scanMode : incoming.scanMode,
        scannedAt: newerCapture ? existing.scannedAt : incoming.scannedAt,
        captureMethod: newerCapture ? 'product-detail' : existing.captureMethod,
        capturedAt: newerCapture ? incoming.capturedAt : existing.capturedAt,
        imageUrls: gallery,
        imageSelection: selected,
        imageUrl,
        pricing: existing.pricing, usedAt: existing.usedAt, targetGoodsId: existing.targetGoodsId
    };
}
function withImageSelection(product, includedUrls, mainUrl, now) {
    const gallery = galleryForProduct(product);
    if (!Array.isArray(includedUrls) || includedUrls.length > gallery.length || !includedUrls.every(x => typeof x === 'string'))
        throw new Error('Danh sách ảnh đã chọn không hợp lệ.');
    const chosen = new Set(includedUrls);
    const selected = gallery.filter(url => chosen.has(url));
    if (selected.length === 0 || chosen.size !== selected.length)
        throw new Error('Cần giữ ít nhất một ảnh thuộc gallery sản phẩm.');
    if (typeof mainUrl !== 'string' || !selected.includes(mainUrl))
        throw new Error('Main Image phải là một ảnh đang được chọn.');
    return { ...product, imageUrl: mainUrl, imageSelection: { includedUrls: selected, mainUrl, updatedAt: now } };
}

},
15:function(require,module,exports){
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
16:function(require,module,exports){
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
17:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ACTIVE_SCAN_MODE = void 0;
exports.sortScannedRows = sortScannedRows;
exports.ACTIVE_SCAN_MODE = 'All items';
function sortScannedRows(rows) {
    return [...rows].sort((a, b) => a.rank - b.rank || a.sourceGoodsId.localeCompare(b.sourceGoodsId));
}

},
18:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_LIBRARY_FILTERS = void 0;
exports.readOptionalNumber = readOptionalNumber;
exports.hasSold = hasSold;
exports.sortLibraryProducts = sortLibraryProducts;
exports.filterLibraryProducts = filterLibraryProducts;
exports.DEFAULT_LIBRARY_FILTERS = {
    shopId: '', query: '', sold: 'all', minimumSold: null, minimumPrice: null, maximumPrice: null,
    listing: 'all', sort: 'sold_desc'
};
function readOptionalNumber(input) {
    if (!input.trim())
        return null;
    const value = Number(input);
    return Number.isFinite(value) && value >= 0 ? value : null;
}
function hasSold(p) {
    return Number.isFinite(p.sold) && p.sold > 0;
}
function validPrice(p) {
    return typeof p.price === 'number' && Number.isFinite(p.price) && p.price >= 0 ? p.price : null;
}
function shopOrder(a, b) {
    return a.mallId.localeCompare(b.mallId) || a.rank - b.rank || a.sourceGoodsId.localeCompare(b.sourceGoodsId);
}
/** Sorting remains deterministic even for missing Sold/Price and cross-shop datasets. */
function sortLibraryProducts(products, sort) {
    return [...products].sort((a, b) => {
        switch (sort) {
            case 'sold_desc': return b.sold - a.sold || shopOrder(a, b);
            case 'sold_asc': return a.sold - b.sold || shopOrder(a, b);
            case 'price_asc': return (validPrice(a) ?? Infinity) - (validPrice(b) ?? Infinity) || shopOrder(a, b);
            case 'price_desc': return (validPrice(b) ?? -Infinity) - (validPrice(a) ?? -Infinity) || shopOrder(a, b);
            case 'recent': return (Date.parse(b.capturedAt ?? b.scannedAt) || 0) - (Date.parse(a.capturedAt ?? a.scannedAt) || 0) || shopOrder(a, b);
            case 'shop_order':
            default: return shopOrder(a, b);
        }
    });
}
/** All filters operate on the stored Library; they never mutate or delete a product. */
function filterLibraryProducts(products, f, submittedIds) {
    const query = f.query.trim().toLocaleLowerCase();
    const matches = products.filter(p => {
        if (f.shopId && p.mallId !== f.shopId)
            return false;
        if (query && !`${p.title} ${p.sourceGoodsId} ${p.shopName}`.toLocaleLowerCase().includes(query))
            return false;
        if (f.sold === 'has_sold' && !hasSold(p))
            return false;
        if (f.sold === 'no_sold' && hasSold(p))
            return false;
        if (f.minimumSold !== null && p.sold < f.minimumSold)
            return false;
        const price = validPrice(p);
        if (f.minimumPrice !== null && (price === null || price < f.minimumPrice))
            return false;
        if (f.maximumPrice !== null && (price === null || price > f.maximumPrice))
            return false;
        const submitted = submittedIds.has(p.sourceGoodsId);
        if (f.listing === 'submitted' && !submitted)
            return false;
        if (f.listing === 'available' && submitted)
            return false;
        return true;
    });
    return sortLibraryProducts(matches, f.sort);
}

}};
const deps={"0":{"../seller/operations-workflow":1,"../shared/config":2,"../shared/ui-vi":3,"../assets/paths":4,"../pricing/competitor":6,"./price-update-ui":7,"./pagination":9,"./seller-session-selection":10,"./initial-target-preview":11,"./initial-queue-overlay":12,"./gallery-manager":13,"../database/product-merge":14,"../library/filter-sort":18},"1":{},"2":{},"3":{},"4":{"../shared/errors":5},"5":{},"6":{},"7":{"../seller/inactive-restrictions":8},"8":{},"9":{},"10":{},"11":{},"12":{},"13":{"../database/product-merge":14,"../assets/paths":4},"14":{"../product-capture/model":15,"../assets/paths":4},"15":{"../shared/errors":5,"../database/models":16,"../assets/paths":4},"16":{"../shared/errors":5,"../assets/paths":4,"../scanner/scan-mode":17},"17":{},"18":{}};
const cache={};
function load(id){if(cache[id])return cache[id].exports;const m={exports:{}};cache[id]=m;modules[id]((s)=>{const dep=deps[id][s];if(dep===undefined)throw Error('Missing module '+s);return load(dep);},m,m.exports);return m.exports;}
load(0);
})();
