/* Built locally from modular TypeScript; sources are in src/ */
(()=>{
'use strict';
const modules={0:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/** Independent browser-only Search Research workspace; no Seller/Temu imports. */
const config_1 = require("../shared/config");
const model_1 = require("./model");
const tab_search_1 = require("./tab-search");
const pagination_1 = require("./pagination");
const sort_1 = require("./sort");
const keyword_view_1 = require("./keyword-view");
const keyword_db_1 = require("./keyword-db");
const $ = (id) => {
    const element = document.getElementById(id);
    if (!element)
        throw new Error(`Research UI element not found: ${id}`);
    return element;
};
const blank = () => ({ lastKeyword: '', snapshots: {}, paging: { ...pagination_1.DEFAULT_PAGE_SETTINGS } });
let store = blank();
let viewingAllKeywords = false;
let savedKeywordRecords = [];
let keywordSelectionRevision = 0;
let activeRun = 0, scanning = false;
let syncedTabs = {};
let activeAbort = null;
const status = { amazon: 'Chưa quét', walmart: 'Chưa quét' };
const matchingTab = (tab, site) => {
    try {
        return new URL(tab.url ?? '').origin === model_1.SOURCE_CONFIG[site].origin;
    }
    catch {
        return false;
    }
};
function setMessage(message, kind = 'normal') {
    const element = $('research-message');
    element.textContent = message;
    element.className = `research-message ${kind === 'normal' ? '' : kind}`;
}
function setStatus(source, message) {
    status[source] = message;
    const indicator = $(`${source}-progress`);
    indicator.textContent = message;
    indicator.classList.toggle('error', message.startsWith('Lỗi:'));
}
function setScanning(value) {
    scanning = value;
    $('run-search').disabled = value;
    $('stop-search').disabled = !value;
    $('keyword').disabled = value;
    $('site-amazon').disabled = value;
    $('site-walmart').disabled = value;
    for (const id of ['page-start', 'page-count', 'page-step'])
        $(id).disabled = value;
    $('saved-keywords').disabled = value;
    updateDeleteButton();
}
function readPageSettings() {
    return { startPage: Number($('page-start').value),
        pageCount: Number($('page-count').value),
        pageStep: Number($('page-step').value) };
}
function updatePagePlan() {
    const el = $('page-plan-summary');
    try {
        const pages = (0, pagination_1.planResearchPages)(readPageSettings());
        const display = pages.length <= 12 ? pages.join(', ') : `${pages.slice(0, 6).join(', ')}, …, ${pages.at(-1)}`;
        el.textContent = `Sẽ quét ${pages.length} trang/nguồn: ${display}`;
        el.classList.remove('error');
        return pages;
    }
    catch (error) {
        el.textContent = error instanceof Error ? error.message : String(error);
        el.classList.add('error');
        return [];
    }
}
async function pauseBeforeNextPage(signal) {
    if (signal.aborted)
        throw new Error('Đã dừng tìm kiếm.');
    // A small gap avoids issuing dozens of navigation-free requests at once.
    await new Promise((resolve, reject) => {
        const stop = () => { clearTimeout(timer); signal.removeEventListener('abort', stop); reject(new Error('Đã dừng tìm kiếm.')); };
        const timer = setTimeout(() => { signal.removeEventListener('abort', stop); resolve(); }, 1100);
        signal.addEventListener('abort', stop, { once: true });
    });
}
async function refreshTabs() {
    // Only read tabs here; the scan later uses isolated-world same-origin fetch without navigation.
    const tabs = await chrome.tabs.query({});
    for (const source of model_1.SOURCE_SITES) {
        const matching = tabs.filter(tab => matchingTab(tab, source) && typeof tab.id === 'number');
        const selected = matching.find(tab => tab.id === syncedTabs[source]) ?? matching.find(tab => tab.active) ?? matching[0];
        if (selected && typeof selected.id === 'number')
            syncedTabs[source] = selected.id;
        else
            delete syncedTabs[source];
        $(`${source}-tab`).textContent = selected
            ? `Đã đồng bộ · ${matching.length} tab đang mở · Tab ${selected.id} (giữ nguyên)`
            : 'Chưa kết nối · mở trang chủ rồi bấm Đồng bộ tab';
    }
    return tabs;
}
function setDbStatus(message) { $('keyword-db-status').textContent = message; }
function updateDeleteButton() {
    // Empty value always means 'Tất cả từ khóa' (or no saved keywords).
    const selected = $('saved-keywords').value;
    $('delete-keyword').disabled = scanning || !selected;
    $('delete-keyword').title = selected ? 'Xóa từ khóa đang chọn' : 'Chọn một từ khóa cụ thể để xóa';
}
function applyPageInputs(settings) {
    for (const [id, value] of [['page-start', settings.startPage], ['page-count', settings.pageCount],
        ['page-step', settings.pageStep]])
        $(id).value = String(value);
    updatePagePlan();
}
function applyKeywordRecord(record) {
    viewingAllKeywords = false;
    savedKeywordRecords = [];
    store = { lastKeyword: record.keyword, snapshots: record.snapshots ?? {}, paging: (0, keyword_db_1.migratePageSettings)(record.paging) };
    $('keyword').value = record.keyword;
    applyPageInputs(store.paging);
    for (const source of model_1.SOURCE_SITES) {
        const shot = store.snapshots[source];
        setStatus(source, shot ? `${shot.complete ? 'Đã lưu' : 'Lưu dở'} · ${shot.products.length} sản phẩm${shot.completedPages?.length ? ` · ${shot.completedPages.length}/${shot.requestedPages?.length ?? shot.completedPages.length} trang` : ''}${shot.error ? ' · Có lỗi trang quét' : ''}`
            : 'Chưa có kết quả lưu');
    }
    renderProducts();
}
function applyAllKeywords(records) {
    viewingAllKeywords = true;
    savedKeywordRecords = records;
    for (const source of model_1.SOURCE_SITES) {
        const matching = records.filter(record => record.snapshots[source]);
        const count = matching.reduce((sum, record) => sum + (record.snapshots[source]?.products.length ?? 0), 0);
        setStatus(source, `Trong DB: ${count} sản phẩm · ${matching.length} từ khóa`);
    }
    renderProducts();
}
async function refreshKeywordOptions(preferred) {
    const dropdown = $('saved-keywords'), previous = dropdown.value;
    const records = await (0, keyword_db_1.listKeywords)();
    dropdown.replaceChildren(new Option(records.length ? `Tất cả từ khóa (${records.length})` : 'Chưa có từ khóa', ''));
    for (const entry of records) {
        const count = model_1.SOURCE_SITES.reduce((sum, source) => sum + (entry.snapshots[source]?.products.length ?? 0), 0);
        dropdown.add(new Option(`${entry.keyword} · ${count} sản phẩm`, entry.key));
    }
    dropdown.value = '';
    if (!viewingAllKeywords) {
        for (const candidate of [preferred, previous, store.lastKeyword].filter(Boolean)) {
            const matched = records.find(row => row.key === candidate || row.key === (0, keyword_db_1.keywordKey)(candidate));
            if (matched) {
                dropdown.value = matched.key;
                break;
            }
        }
    }
    else {
        savedKeywordRecords = records;
        renderProducts();
    }
    setDbStatus(records.length ? `${records.length} từ khóa đã lưu · Chọn để xem ngay` : 'Chưa có từ khóa được lưu.');
    updateDeleteButton();
}
let selectionWriteQueue = Promise.resolve();
function saveSelectedKeyword(keyword) {
    // Serialize UI selection writes; a slower earlier write cannot override the
    // latest chosen keyword when the user switches rapidly.
    const write = selectionWriteQueue.then(() => chrome.storage.local.set({ [keyword_db_1.SOURCE_LAST_KEYWORD_KEY]: keyword }));
    selectionWriteQueue = write.catch(() => { });
    return write;
}
async function selectKeywordFromDb(value) {
    if (scanning)
        return;
    const revision = ++keywordSelectionRevision;
    if (!value) {
        const records = await (0, keyword_db_1.listKeywords)();
        if (revision !== keywordSelectionRevision || scanning)
            return;
        applyAllKeywords(records);
        await saveSelectedKeyword('');
        if (revision !== keywordSelectionRevision || scanning)
            return;
        setMessage(`Đang xem tất cả ${records.length} từ khóa · ${siteProducts().length} sản phẩm đã lưu. Không gửi yêu cầu Search.`, 'success');
    }
    else {
        const record = await (0, keyword_db_1.loadKeyword)(value);
        if (revision !== keywordSelectionRevision || scanning)
            return;
        if (!record)
            throw new Error('Từ khóa không còn trong DB. Hãy chọn lại.');
        applyKeywordRecord(record);
        await saveSelectedKeyword(record.keyword);
        if (revision !== keywordSelectionRevision || scanning)
            return;
        setMessage(`Đã tải từ DB: "${record.keyword}" · ${siteProducts().length} sản phẩm. Không gửi yêu cầu Search.`, 'success');
    }
    updateDeleteButton();
}
function siteProducts() {
    return viewingAllKeywords ? (0, keyword_view_1.allKeywordProducts)(savedKeywordRecords) : (0, keyword_view_1.keywordProducts)(store.lastKeyword, store.snapshots);
}
function readSourceSort() {
    return (0, sort_1.validSourceSort)($('source-sort').value);
}
function visibleProducts() {
    const selected = $('filter-source').value;
    const products = (0, sort_1.sortResearchProducts)(siteProducts(), readSourceSort());
    return selected === 'all' ? products : products.filter(p => p.source === selected);
}
function formatCount(value) {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
        ? value.toLocaleString('en-US') : '—';
}
function shortBoughtText(value) {
    return value?.replace(/\s+bought in (?:the )?past month$/i, '').trim() || '—';
}
function makeElement(tag, className = '', text = '') {
    const element = document.createElement(tag);
    element.className = className;
    if (text)
        element.textContent = text;
    return element;
}
function renderProducts() {
    const all = siteProducts();
    const sortMode = readSourceSort();
    const selectedSource = $('filter-source').value;
    // Walmart does not publish Bought/month; its Search order stays unchanged.
    const sortingActive = sortMode !== 'default' && !(selectedSource === 'walmart' && sortMode.startsWith('bought-'));
    const rows = visibleProducts();
    const body = $('source-product-rows');
    body.replaceChildren();
    const snap = model_1.SOURCE_SITES.filter(source => store.snapshots[source] && store.lastKeyword && (0, keyword_db_1.keywordKey)(store.snapshots[source].keyword) === (0, keyword_db_1.keywordKey)(store.lastKeyword))
        .map(source => {
        const shot = store.snapshots[source];
        const pages = shot.completedPages?.length;
        return `${model_1.SOURCE_CONFIG[source].label}: ${shot.products.length}${pages ? ` (${pages}/${shot.requestedPages?.length ?? pages} trang${shot.complete ? '' : ' · chưa đủ'})` : ''}`;
    }).join(' · ');
    const fresh = store.snapshots.amazon && store.lastKeyword && (0, keyword_db_1.keywordKey)(store.snapshots.amazon.keyword) === (0, keyword_db_1.keywordKey)(store.lastKeyword) ? store.snapshots.amazon.skippedFresh : 0;
    const unavailable = store.snapshots.amazon && store.lastKeyword && (0, keyword_db_1.keywordKey)(store.snapshots.amazon.keyword) === (0, keyword_db_1.keywordKey)(store.lastKeyword) ? (store.snapshots.amazon.skippedUnavailable ?? 0) : 0;
    $('results-summary').textContent = viewingAllKeywords
        ? `Tất cả ${savedKeywordRecords.length} từ khóa · ${rows.length} hiển thị / ${all.length} sản phẩm · Amazon: ${all.filter(p => p.source === 'amazon').length} · Walmart: ${all.filter(p => p.source === 'walmart').length}${sortingActive ? ' · Đang sắp xếp' : ''}`
        : store.lastKeyword
            ? `"${store.lastKeyword}" · ${rows.length} hiển thị / ${all.length} sản phẩm${snap ? ` · ${snap}` : ''}${fresh ? ` · Bỏ qua ${fresh} Amazon Fresh` : ''}${unavailable ? ` · Bỏ qua ${unavailable} Currently unavailable` : ''}${sortingActive ? ' · Đang sắp xếp' : ''}`
            : 'Chưa có dữ liệu quét.';
    if (!rows.length) {
        const tr = makeElement('tr'), td = makeElement('td', 'empty', viewingAllKeywords
            ? 'Chưa có sản phẩm trong DB thuộc nguồn đang chọn.'
            : store.lastKeyword ? 'Chưa có sản phẩm thuộc nguồn đang chọn hoặc từ khóa này.' : 'Chưa có sản phẩm. Nhập từ khóa rồi bấm Quét sản phẩm.');
        td.colSpan = 6;
        tr.append(td);
        body.append(tr);
        return;
    }
    for (const [index, product] of rows.entries()) {
        const tr = makeElement('tr');
        tr.append(makeElement('td', '', String(index + 1)));
        const main = makeElement('td'), info = makeElement('div', 'source-product');
        if (product.imageUrl) {
            const image = makeElement('img', 'source-thumbnail');
            image.loading = 'lazy';
            image.referrerPolicy = 'no-referrer';
            image.src = product.imageUrl;
            image.alt = product.title;
            info.append(image);
        }
        const titleBox = makeElement('div'), name = makeElement('a', 'product-name product-link', product.title);
        // Reuse the scanned product URL on its title, without a redundant Link column.
        // The check is also applied to previously stored snapshots loaded on startup.
        try {
            const url = new URL(product.productUrl);
            if (url.protocol === 'https:' && url.origin === model_1.SOURCE_CONFIG[product.source].origin) {
                name.href = url.href;
                name.target = '_blank';
                name.rel = 'noopener noreferrer';
            }
        }
        catch { /* A missing/invalid saved URL leaves non-navigating title text. */ }
        const meta = makeElement('div', 'source-meta', `${product.sponsored ? 'Sponsored · ' : ''}${model_1.SOURCE_CONFIG[product.source].label}${viewingAllKeywords ? ` · Từ khóa: ${product.keyword}` : ''} · Vị trí Search #${product.pageRank ?? product.rank} · Trang ${product.searchPage ?? 1}`);
        titleBox.append(name, meta);
        info.append(titleBox);
        main.append(info);
        tr.append(main);
        tr.append(makeElement('td', product.mainPriceUsd === null ? 'money missing' : 'money', product.mainPriceUsd === null ? 'Chưa có giá' : `$${product.mainPriceUsd.toFixed(2)}`));
        const bought = makeElement('td');
        bought.append(makeElement('div', 'metric-value', product.source === 'amazon' ? shortBoughtText(product.boughtPastMonthText) : '—'));
        if (product.source === 'amazon' && product.boughtPastMonthMin !== undefined && product.boughtPastMonthMin !== null)
            bought.append(makeElement('div', 'metric-subline', 'bought/tháng (≥)'));
        tr.append(bought);
        const ratings = makeElement('td');
        ratings.append(makeElement('div', 'metric-value', (product.ratingCountApproximate ? '≈' : '') + formatCount(product.ratingCount)));
        if (product.ratingAverage !== undefined && product.ratingAverage !== null)
            ratings.append(makeElement('div', 'metric-subline metric-rating', `★ ${product.ratingAverage.toFixed(1)} / 5`));
        tr.append(ratings);
        tr.append(makeElement('td', '', product.productId));
        body.append(tr);
    }
}
function checkCapture(result, source) {
    const reply = result;
    if (!reply?.ok || !reply.data)
        throw new Error(reply?.error || 'Content Script không trả kết quả.');
    const data = reply.data;
    if (data.source !== source || !Array.isArray(data.products))
        throw new Error('Dữ liệu trả về không hợp lệ.');
    // Never allow untrusted page text to generate javascript: links in extension UI.
    const products = data.products.filter(p => {
        try {
            const url = new URL(p.productUrl), image = p.imageUrl ? new URL(p.imageUrl) : undefined;
            return p.source === source && typeof p.productId === 'string' && typeof p.title === 'string' &&
                url.protocol === 'https:' && url.origin === model_1.SOURCE_CONFIG[source].origin &&
                (!image || image.protocol === 'https:') &&
                (p.mainPriceUsd === null || (typeof p.mainPriceUsd === 'number' && Number.isFinite(p.mainPriceUsd) && p.mainPriceUsd > 0));
        }
        catch {
            return false;
        }
    }).slice(0, 120).map(p => {
        const validCount = (value) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000_000 ? value : null;
        const ratingAverage = typeof p.ratingAverage === 'number' && Number.isFinite(p.ratingAverage) && p.ratingAverage >= 0 && p.ratingAverage <= 5
            ? p.ratingAverage : null;
        return { ...p, ratingCount: validCount(p.ratingCount), ratingCountApproximate: p.ratingCountApproximate === true, ratingAverage,
            boughtPastMonthMin: source === 'amazon' ? validCount(p.boughtPastMonthMin) : null,
            boughtPastMonthText: source === 'amazon' && typeof p.boughtPastMonthText === 'string' ? p.boughtPastMonthText.slice(0, 80) : '' };
    });
    return { source, products, seenCards: Math.max(0, Number(data.seenCards) || 0),
        skippedFresh: Math.max(0, Number(data.skippedFresh) || 0),
        skippedUnavailable: Math.max(0, Number(data.skippedUnavailable) || 0),
        missingPrice: products.filter(p => p.mainPriceUsd === null).length };
}
async function scanSource(source, keyword, pages, run, signal) {
    let checkpoint;
    let currentPage = pages[0] ?? 1;
    try {
        const syncedId = syncedTabs[source];
        if (typeof syncedId !== 'number')
            throw new Error(`Chưa đồng bộ tab ${model_1.SOURCE_CONFIG[source].label}. Mở trang chủ rồi bấm Đồng bộ tab.`);
        const tab = await chrome.tabs.get(syncedId).catch(() => undefined);
        if (!tab || !matchingTab(tab, source))
            throw new Error(`Tab ${model_1.SOURCE_CONFIG[source].label} đã đóng hoặc đổi website. Hãy Đồng bộ tab lại.`);
        if (activeRun !== run)
            return;
        for (const [index, page] of pages.entries()) {
            if (signal.aborted || activeRun !== run)
                return;
            currentPage = page;
            setStatus(source, `Đang quét ${index + 1}/${pages.length} · Trang ${page}…`);
            const captured = await (0, tab_search_1.scanUsingSyncedTab)(source, keyword, syncedId, {
                page, signal,
                onStage: message => {
                    if (activeRun === run)
                        setStatus(source, `Đang quét ${index + 1}/${pages.length} · ${message}`);
                },
            });
            if (signal.aborted || activeRun !== run)
                return;
            const data = checkCapture({ ok: true, data: captured }, source);
            checkpoint = (0, pagination_1.mergePageCapture)(checkpoint, data, page, pages, keyword, new Date().toISOString());
            // Checkpoint each completed page, so Stop or page failures never discard
            // the already captured unique products. Never mix with older scans.
            await (0, keyword_db_1.saveSourceSnapshot)(keyword, source, checkpoint);
            if (activeRun !== run)
                return;
            store.snapshots[source] = checkpoint;
            if (signal.aborted)
                return;
            renderProducts();
            const suffix = `${checkpoint.products.length} sản phẩm · ${checkpoint.missingPrice} chưa có giá`;
            setStatus(source, `Đang quét · ${checkpoint.completedPages.length}/${pages.length} trang · ${suffix}`);
            if (index < pages.length - 1)
                await pauseBeforeNextPage(signal);
        }
        if (signal.aborted || activeRun !== run)
            return;
        checkpoint = { ...checkpoint, complete: true, error: undefined };
        await (0, keyword_db_1.saveSourceSnapshot)(keyword, source, checkpoint);
        if (signal.aborted || activeRun !== run)
            return;
        store.snapshots[source] = checkpoint;
        setStatus(source, `Hoàn tất ${pages.length}/${pages.length} trang · ${checkpoint.products.length} sản phẩm · ${checkpoint.missingPrice} chưa có giá${checkpoint.skippedFresh ? ` · Bỏ qua ${checkpoint.skippedFresh} Fresh` : ''}${checkpoint.skippedUnavailable ? ` · Bỏ qua ${checkpoint.skippedUnavailable} Currently unavailable` : ''}`);
        renderProducts();
    }
    catch (error) {
        if (activeRun !== run || signal.aborted)
            return;
        const detail = error instanceof Error ? error.message : String(error);
        const completed = checkpoint?.completedPages?.length ?? 0;
        if (checkpoint) {
            checkpoint = { ...checkpoint, complete: false, error: `Trang ${currentPage}: ${detail}` };
            try {
                await (0, keyword_db_1.saveSourceSnapshot)(keyword, source, checkpoint);
                store.snapshots[source] = checkpoint;
            }
            catch (storageError) {
                setMessage(`Lỗi lưu checkpoint: ${String(storageError)}`, 'error');
            }
            renderProducts();
        }
        setStatus(source, `Lỗi: Trang ${currentPage} · ${detail}${completed ? ` · Đã giữ ${completed}/${pages.length} trang (${checkpoint.products.length} sản phẩm)` : ''}`);
    }
}
async function searchWithPermission(sourceSites, keyword, pages, settings) {
    const run = ++activeRun, controller = new AbortController();
    keywordSelectionRevision++; // Invalidate any pending DB selection.
    activeAbort = controller;
    setScanning(true);
    try {
        // Keep previous keyword snapshots in a distinct IndexedDB record. For a
        // repeated keyword, show previous results until a new page is saved.
        const record = await (0, keyword_db_1.ensureKeyword)(keyword, settings);
        if (activeRun !== run)
            return;
        viewingAllKeywords = false;
        savedKeywordRecords = [];
        store = { lastKeyword: keyword, snapshots: record.snapshots ?? {}, paging: { ...settings } };
        await saveSelectedKeyword(keyword);
        await refreshKeywordOptions(keyword);
        if (activeRun !== run)
            return;
        setMessage(`Đang tìm "${keyword}" · ${pages.length} trang/nguồn. Các tab Amazon/Walmart giữ nguyên.`);
        renderProducts();
        await Promise.all(sourceSites.map(source => scanSource(source, keyword, pages, run, controller.signal)));
        if (activeRun === run) {
            await refreshKeywordOptions(keyword);
            const failed = sourceSites.filter(source => status[source].startsWith('Lỗi:'));
            setMessage(failed.length ? `${sourceSites.length - failed.length}/${sourceSites.length} nguồn hoàn tất · ${failed.map(s => model_1.SOURCE_CONFIG[s].label).join(', ')} lỗi. Các trang đã quét được giữ trong DB, không tự mở tab.` :
                `Đã hoàn tất ${sourceSites.length} nguồn · ${siteProducts().length} sản phẩm từ ${pages.length} trang/nguồn, đã lưu theo từ khóa.`, failed.length ? 'error' : 'success');
        }
    }
    finally {
        if (activeAbort === controller)
            activeAbort = null;
        if (activeRun === run) {
            setScanning(false);
            void refreshTabs();
        }
    }
}
function exportCsv() {
    const products = visibleProducts();
    if (!products.length) {
        setMessage('Không có kết quả để xuất CSV.', 'error');
        return;
    }
    // Prefix spreadsheet-formula leading characters to avoid Excel/Sheets formula injection.
    const csvSafe = (value) => {
        const text = String(value ?? '');
        const escaped = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
        return '"' + escaped.replace(/"/g, '""') + '"';
    };
    const lines = [['Source', 'Keyword', 'Rank', 'Product ID', 'Title', 'Main Price USD', 'Bought Past Month', 'Bought Past Month Min', 'Rating Count', 'Rating Count Approximate', 'Average Stars', 'Image URL', 'Product URL', 'Search Page', 'Page Rank'].map(csvSafe).join(',')];
    for (const p of products)
        lines.push([model_1.SOURCE_CONFIG[p.source].label, p.keyword, p.rank, p.productId, p.title, p.mainPriceUsd,
            p.source === 'amazon' ? p.boughtPastMonthText ?? '' : '', p.source === 'amazon' ? p.boughtPastMonthMin ?? '' : '',
            p.ratingCount ?? '', p.ratingCountApproximate ? 'Yes' : '', p.ratingAverage ?? '', p.imageUrl, p.productUrl, p.searchPage ?? 1, p.pageRank ?? p.rank].map(csvSafe).join(','));
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url;
    a.download = `source-research-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}
async function main() {
    $('research-version').textContent = `v${config_1.APP_VERSION}`;
    $('go-dashboard').addEventListener('click', () => { window.location.assign(chrome.runtime.getURL('dashboard.html')); });
    $('sync-tabs').addEventListener('click', () => { void refreshTabs().then(() => setMessage('Đã đồng bộ các tab nguồn đang mở.')).catch(e => setMessage(String(e), 'error')); });
    $('filter-source').addEventListener('change', renderProducts);
    $('source-sort').addEventListener('change', renderProducts);
    for (const id of ['page-start', 'page-count', 'page-step'])
        $(id).addEventListener('input', updatePagePlan);
    $('stop-search').addEventListener('click', () => {
        // Signal the in-tab AbortController: do not merely ignore the reply.
        activeAbort?.abort();
        activeAbort = null;
        activeRun++;
        setScanning(false);
        setMessage('Đã dừng tìm kiếm. Các trang quét thành công đã lưu trong DB; tab đang mở không thay đổi.');
        void refreshKeywordOptions().catch(e => setMessage(String(e), 'error'));
        for (const s of model_1.SOURCE_SITES)
            if (status[s].startsWith('Đang'))
                setStatus(s, 'Đã dừng');
    });
    $('saved-keywords').addEventListener('change', () => {
        if (scanning)
            return;
        updateDeleteButton();
        const selected = $('saved-keywords').value;
        void selectKeywordFromDb(selected).catch(e => setMessage(e instanceof Error ? e.message : String(e), 'error'));
    });
    $('delete-keyword').addEventListener('click', () => {
        void (async () => {
            if (scanning)
                return;
            const key = $('saved-keywords').value;
            if (!key) {
                setMessage('Hãy chọn một từ khóa cụ thể để xóa.', 'error');
                return;
            }
            const record = await (0, keyword_db_1.loadKeyword)(key);
            if (!record) {
                await refreshKeywordOptions();
                return;
            }
            if (!window.confirm(`Xóa từ khóa "${record.keyword}" và kết quả Amazon/Walmart của từ khóa này trong DB? Không ảnh hưởng các từ khóa khác hay Product Library Temu.`))
                return;
            keywordSelectionRevision++;
            await (0, keyword_db_1.deleteKeyword)(key);
            store = blank();
            $('keyword').value = '';
            const remaining = await (0, keyword_db_1.listKeywords)();
            applyAllKeywords(remaining);
            await saveSelectedKeyword('');
            await refreshKeywordOptions();
            setMessage(`Đã xóa từ khóa "${record.keyword}". Hiển thị ${remaining.length} từ khóa còn lại.`, 'success');
        })().catch(e => setMessage(e instanceof Error ? e.message : String(e), 'error'));
    });
    $('export-csv').addEventListener('click', exportCsv);
    $('search-form').addEventListener('submit', event => {
        event.preventDefault();
        if (scanning)
            return;
        let keyword, pages, settings;
        try {
            keyword = (0, model_1.normalizeKeyword)($('keyword').value);
            settings = readPageSettings();
            pages = (0, pagination_1.planResearchPages)(settings);
        }
        catch (e) {
            setMessage(e instanceof Error ? e.message : String(e), 'error');
            return;
        }
        const selected = model_1.SOURCE_SITES.filter(s => $(`site-${s}`).checked);
        if (!selected.length) {
            setMessage('Hãy chọn ít nhất Amazon hoặc Walmart.', 'error');
            return;
        }
        const unsynced = selected.filter(source => typeof syncedTabs[source] !== 'number');
        if (unsynced.length) {
            setMessage(`Chưa đồng bộ: ${unsynced.map(s => model_1.SOURCE_CONFIG[s].label).join(', ')}. Hãy mở trang chủ và bấm Đồng bộ tab.`, 'error');
            return;
        }
        // Called synchronously from user submit; the browser owns permission prompt.
        const origins = selected.map(s => `${model_1.SOURCE_CONFIG[s].origin}/*`);
        void chrome.permissions.request({ origins }).then(granted => {
            if (!granted) {
                setMessage('Chưa cấp quyền truy cập trang Search; không quét.', 'error');
                return;
            }
            void searchWithPermission(selected, keyword, pages, settings).catch(e => { setScanning(false); setMessage(String(e), 'error'); });
        }).catch(e => setMessage(String(e), 'error'));
    });
    const saved = await chrome.storage.local.get([model_1.SOURCE_RESEARCH_KEY, keyword_db_1.SOURCE_LAST_KEYWORD_KEY]);
    const legacy = saved[model_1.SOURCE_RESEARCH_KEY];
    if (legacy?.schema === 1 && legacy.snapshots && typeof legacy.lastKeyword === 'string') {
        // Preserve all available legacy snapshots, including different keywords
        // saved for Amazon and Walmart. Remove the old key only after DB commit.
        await (0, keyword_db_1.importLegacyResearch)(legacy);
        if (!saved[keyword_db_1.SOURCE_LAST_KEYWORD_KEY] && legacy.lastKeyword)
            await saveSelectedKeyword(legacy.lastKeyword);
        await chrome.storage.local.remove(model_1.SOURCE_RESEARCH_KEY);
    }
    const words = await (0, keyword_db_1.listKeywords)();
    // Persist the explicit 'All keywords' choice as an empty string. An absent
    // key (first install) still opens the latest saved individual keyword.
    const savedSelection = saved[keyword_db_1.SOURCE_LAST_KEYWORD_KEY];
    if (savedSelection === '' && Object.prototype.hasOwnProperty.call(saved, keyword_db_1.SOURCE_LAST_KEYWORD_KEY) && words.length) {
        applyAllKeywords(words);
        applyPageInputs(pagination_1.DEFAULT_PAGE_SETTINGS);
        await refreshKeywordOptions();
    }
    else {
        const selected = savedSelection || legacy?.lastKeyword || words[0]?.keyword;
        let record;
        if (selected) {
            try {
                record = await (0, keyword_db_1.loadKeyword)(selected);
            }
            catch { }
        }
        record ??= words[0];
        if (record)
            applyKeywordRecord(record);
        else {
            applyPageInputs(pagination_1.DEFAULT_PAGE_SETTINGS);
            renderProducts();
        }
        await refreshKeywordOptions(record?.key);
    }
    await refreshTabs();
}
void main().catch(e => setMessage(e instanceof Error ? e.message : String(e), 'error'));

},
1:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STEP_LABELS = exports.LOCAL_ROOT_KEY = exports.DB_VERSION = exports.DB_NAME = exports.DEFAULT_SELLER_MALL_ID = exports.MAX_TITLE_LENGTH = exports.MIN_IMAGE_EDGE = exports.MAX_IMAGE_BYTES = exports.TEMU_ORIGIN = exports.IMAGES_PER_ITEM = exports.DEFAULT_TIMING = exports.STATE_KEY = exports.APP_VERSION = void 0;
exports.APP_VERSION = '1.3.24';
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
2:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SOURCE_CONFIG = exports.SOURCE_SITES = exports.MAX_PRODUCTS_PER_SOURCE = exports.SOURCE_RESEARCH_KEY = void 0;
exports.normalizeKeyword = normalizeKeyword;
exports.searchUrl = searchUrl;
exports.isSourceSearchUrl = isSourceSearchUrl;
exports.normalizeText = normalizeText;
exports.dollarAmount = dollarAmount;
exports.imageUrl = imageUrl;
exports.SOURCE_RESEARCH_KEY = 'temuSourceSearchSnapshotsV1';
exports.MAX_PRODUCTS_PER_SOURCE = 120;
exports.SOURCE_SITES = ['amazon', 'walmart'];
exports.SOURCE_CONFIG = {
    amazon: { label: 'Amazon', origin: 'https://www.amazon.com', searchPath: '/s', param: 'k' },
    walmart: { label: 'Walmart', origin: 'https://www.walmart.com', searchPath: '/search', param: 'q' },
};
function normalizeKeyword(input) {
    const value = String(input ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!value || value.length > 120)
        throw new Error('Nhập từ khóa từ 1 đến 120 ký tự.');
    return value;
}
function searchUrl(source, keyword, page = 1) {
    const config = exports.SOURCE_CONFIG[source], url = new URL(config.searchPath, config.origin);
    url.searchParams.set(config.param, normalizeKeyword(keyword));
    if (!Number.isSafeInteger(page) || page < 1 || page > 60)
        throw new Error('Trang Search phải từ 1 đến 60.');
    // Page 1 keeps the original URL, page N uses the retailer's public pagination parameter.
    if (page > 1)
        url.searchParams.set('page', String(page));
    return url.toString();
}
function isSourceSearchUrl(urlText, source) {
    try {
        const url = new URL(urlText), config = exports.SOURCE_CONFIG[source];
        return url.origin === config.origin && url.pathname === config.searchPath && Boolean(url.searchParams.get(config.param));
    }
    catch {
        return false;
    }
}
function normalizeText(value) {
    return String(value ?? '').replace(/\s+/g, ' ').trim();
}
function dollarAmount(value) {
    const text = normalizeText(value);
    if (!/^\$?\s*\d{1,5}(?:,\d{3})*(?:\.\d{2})?$/.test(text))
        return null;
    const amount = Number(text.replace(/[$,\s]/g, ''));
    return Number.isFinite(amount) && amount > 0 && amount < 100_000 ? amount : null;
}
function imageUrl(value, baseUrl) {
    if (!value || !value.trim())
        return '';
    // Parsing still runs on the extension page; the Search response comes from a synced retail tab.
    // Resolve protocol-relative / root-relative images against the site origin,
    // never chrome-extension:// or a neighboring marketplace.
    try {
        const url = new URL(value, baseUrl);
        return url.protocol === 'https:' ? url.href : '';
    }
    catch {
        return '';
    }
}

},
3:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fetchSearchWithinSyncedTab = fetchSearchWithinSyncedTab;
exports.cancelSyncedTabSearch = cancelSyncedTabSearch;
exports.scanUsingSyncedTab = scanUsingSyncedTab;
/**
 * Same-origin Search request using the existing synced Amazon/Walmart browser tab.
 * This does not open/reload/navigate the tab, read its cookies, modify its DOM or
 * try to evade access checks. The site can still reject same-origin fetch (503).
 * Only the returned HTML is parsed by the existing adapters in the extension page.
 */
const model_1 = require("./model");
const search_html_1 = require("./search-html");
const DEFAULT_TIMEOUT_MS = 40_000;
/** Self-contained: Chrome serializes this function for isolated-world injection. */
async function fetchSearchWithinSyncedTab(args) {
    const blank = (error, status = 0) => ({ ok: false, status, url: '', contentType: '', html: '', error });
    try {
        const target = new URL(args.url);
        if (location.origin !== args.origin || target.origin !== args.origin || !/^https:$/.test(target.protocol))
            return blank('Tab đã chuyển sang website khác hoặc URL Search không hợp lệ.');
    }
    catch {
        return blank('URL Search không hợp lệ.');
    }
    const namespace = '__temuListingManagerSearchRequestsV138';
    const shared = globalThis;
    const registry = (shared[namespace] ??= Object.create(null));
    const controller = new AbortController();
    // A newer request for the same ID should never overlap its predecessor.
    registry[args.requestId]?.abort();
    registry[args.requestId] = controller;
    const timeout = setTimeout(() => controller.abort(), args.timeoutMs);
    try {
        const response = await fetch(args.url, {
            method: 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'follow',
            headers: { Accept: 'text/html,application/xhtml+xml' }, signal: controller.signal,
        });
        const result = { ok: response.ok, status: response.status, url: response.url,
            contentType: response.headers.get('content-type') || '', html: '' };
        if (!response.ok)
            return result;
        // Never forward a redirect to a different origin to the extension page.
        try {
            if (new URL(response.url).origin !== args.origin)
                return blank('Trang tìm kiếm chuyển sang website khác.');
        }
        catch {
            return blank('URL trả về không hợp lệ.');
        }
        const length = Number(response.headers.get('content-length'));
        if (Number.isFinite(length) && length > args.maxBytes)
            return blank('HTML Search vượt giới hạn 16 MB.');
        if (!response.body) {
            const html = await response.text();
            if (new TextEncoder().encode(html).byteLength > args.maxBytes)
                return blank('HTML Search vượt giới hạn 16 MB.');
            result.html = html;
            return result;
        }
        const reader = response.body.getReader(), decoder = new TextDecoder();
        let received = 0;
        const parts = [];
        try {
            while (true) {
                const { done, value } = await reader.read();
                if (done)
                    break;
                received += value.byteLength;
                if (received > args.maxBytes) {
                    await reader.cancel().catch(() => undefined);
                    return blank('HTML Search vượt giới hạn 16 MB.');
                }
                parts.push(decoder.decode(value, { stream: true }));
            }
            parts.push(decoder.decode());
            result.html = parts.join('');
            return result;
        }
        finally {
            reader.releaseLock();
        }
    }
    catch (error) {
        return blank(controller.signal.aborted ? 'Yêu cầu tìm kiếm đã bị dừng hoặc quá thời gian.' :
            `Lỗi mạng trong tab đang mở: ${error instanceof Error ? error.message : String(error)}`);
    }
    finally {
        clearTimeout(timeout);
        if (registry[args.requestId] === controller)
            delete registry[args.requestId];
    }
}
/** Self-contained cancellation in the same isolated world as the fetch. */
function cancelSyncedTabSearch(requestId) {
    const shared = globalThis;
    const registry = shared['__temuListingManagerSearchRequestsV138'];
    const controller = registry?.[requestId];
    if (!controller)
        return false;
    controller.abort();
    return true;
}
async function scanUsingSyncedTab(source, keyword, tabId, options = {}) {
    if (options.signal?.aborted)
        throw new Error('Đã dừng tìm kiếm.');
    const origin = model_1.SOURCE_CONFIG[source].origin;
    const getTab = options.getTab ?? (id => chrome.tabs.get(id));
    const tab = await getTab(tabId);
    try {
        if (!tab || new URL(tab.url || '').origin !== origin)
            throw Error();
    }
    catch {
        throw new Error(`Tab ${model_1.SOURCE_CONFIG[source].label} không còn đúng website. Hãy đồng bộ lại.`);
    }
    const execute = options.execute ?? ((details) => chrome.scripting.executeScript(details));
    const requestId = crypto.randomUUID();
    const stop = () => {
        // A separate scripting call can abort the in-flight same-origin network request.
        // No tab navigation or DOM change is performed, even during Stop.
        void execute({ target: { tabId }, world: 'ISOLATED', func: cancelSyncedTabSearch, args: [requestId] }).catch(() => undefined);
    };
    options.signal?.addEventListener('abort', stop, { once: true });
    try {
        if (options.signal?.aborted)
            throw new Error('Đã dừng tìm kiếm.');
        const page = options.page ?? 1;
        options.onStage?.(`Đang tải Search trang ${page} qua tab đã đồng bộ (không tải lại)…`);
        const executions = await execute({ target: { tabId }, world: 'ISOLATED',
            func: fetchSearchWithinSyncedTab,
            args: [{ origin, url: (0, model_1.searchUrl)(source, keyword, page), requestId,
                    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS, maxBytes: search_html_1.MAX_SEARCH_HTML_BYTES }] });
        if (options.signal?.aborted)
            throw new Error('Đã dừng tìm kiếm.');
        const reply = executions[0]?.result;
        if (!reply)
            throw new Error('Tab không trả kết quả tìm kiếm. Có thể tab đã đóng hoặc không được cấp quyền.');
        options.onStage?.('Đang đọc sản phẩm từ HTML tìm kiếm…');
        return (0, search_html_1.validateAndScanSearchHtml)(source, keyword, reply, options.parseHtml, page);
    }
    catch (error) {
        if (options.signal?.aborted)
            throw new Error('Đã dừng tìm kiếm.');
        // Permission/context errors aren't website HTTP errors; expose both clearly.
        const text = error instanceof Error ? error.message : String(error);
        if (/Cannot access contents|Missing host permission|Cannot access a chrome/i.test(text))
            throw new Error(`Không có quyền đọc tab ${model_1.SOURCE_CONFIG[source].label}. Hãy cấp quyền website rồi đồng bộ lại.`);
        throw error;
    }
    finally {
        options.signal?.removeEventListener('abort', stop);
    }
}

},
4:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_SEARCH_HTML_BYTES = void 0;
exports.isExpectedSearchResponse = isExpectedSearchResponse;
exports.validateAndScanSearchHtml = validateAndScanSearchHtml;
/** Shared validation and DOM extraction for Search HTML returned by an approved
 * same-origin request in an existing synced marketplace tab. */
const model_1 = require("./model");
const amazon_1 = require("./amazon");
const walmart_1 = require("./walmart");
const html_safety_1 = require("./html-safety");
exports.MAX_SEARCH_HTML_BYTES = 16 * 1024 * 1024;
/** No accept on CAPTCHA redirects, changed keyword, cross-domain or non-HTML. */
function isExpectedSearchResponse(urlText, source, keyword, page = 1) {
    if (!(0, model_1.isSourceSearchUrl)(urlText, source))
        return false;
    try {
        const url = new URL(urlText);
        const value = url.searchParams.get(model_1.SOURCE_CONFIG[source].param) || '';
        const rawPage = url.searchParams.get('page');
        const actualPage = rawPage === null ? 1 : Number(rawPage);
        return Number.isSafeInteger(actualPage) && actualPage === page &&
            (0, model_1.normalizeKeyword)(value).toLowerCase() === (0, model_1.normalizeKeyword)(keyword).toLowerCase();
    }
    catch {
        return false;
    }
}
function validateAndScanSearchHtml(source, keyword, reply, parseHtml = (content) => new DOMParser().parseFromString(content, 'text/html'), page = 1) {
    if (!reply.ok) {
        if ([401, 403, 429, 503].includes(reply.status))
            throw new Error(`${model_1.SOURCE_CONFIG[source].label} từ chối yêu cầu ngay trong tab đã đồng bộ (HTTP ${reply.status}). Không mở tab hoặc vượt xác minh.`);
        throw new Error(reply.error || `${model_1.SOURCE_CONFIG[source].label} không trả kết quả tìm kiếm (HTTP ${reply.status || 'không xác định'}).`);
    }
    if (!isExpectedSearchResponse(reply.url, source, keyword, page))
        throw new Error(`Website chuyển hướng khỏi trang Search hoặc trả sai từ khóa/trang ${page}; không ghép nhầm dữ liệu.`);
    const type = reply.contentType.toLowerCase();
    if (type && !type.includes('text/html') && !type.includes('application/xhtml+xml'))
        throw new Error('Website không trả HTML Search hợp lệ.');
    if (!reply.html || new TextEncoder().encode(reply.html).length > exports.MAX_SEARCH_HTML_BYTES)
        throw new Error('HTML Search trống hoặc vượt giới hạn 16 MB.');
    // Never expose raw third-party inline handlers/scripts to the extension CSP.
    // DOMParser is inert for scripts but may still report event-handler CSP errors.
    const root = parseHtml((0, html_safety_1.makeSearchHtmlInert)(reply.html));
    const capture = source === 'amazon' ? (0, amazon_1.scanAmazonDocument)(root) : (0, walmart_1.scanWalmartDocument)(root);
    if (!capture.seenCards) {
        const document = root;
        const sample = ((document.title || '') + ' ' + (document.body?.textContent || '').slice(0, 1600));
        if (/captcha|robot check|automated access|access denied|verify.*human|unusual traffic/i.test(sample))
            throw new Error('Website yêu cầu xác minh hoặc chặn trang Search. Không tự mở tab hay vượt xác minh.');
        throw new Error('HTML trả về không có Product Card. Trang có thể cần JavaScript hoặc chặn tìm kiếm ngầm.');
    }
    if (!capture.products.length && capture.seenCards > capture.skippedFresh + (capture.skippedUnavailable ?? 0))
        throw new Error('HTML Search có card nhưng không đọc được thông tin sản phẩm.');
    if (capture.products.length && capture.missingPrice === capture.products.length)
        throw new Error('Không đọc được Main Price của các sản phẩm; giữ nguyên dữ liệu đã lưu.');
    return capture;
}

},
5:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isAmazonFreshCard = isAmazonFreshCard;
exports.isAmazonUnavailableCard = isAmazonUnavailableCard;
exports.scanAmazonDocument = scanAmazonDocument;
const html_safety_1 = require("./html-safety");
const model_1 = require("./model");
const metrics_1 = require("./metrics");
const ASIN = /^[A-Z0-9]{10}$/;
const CARD = '[data-component-type="s-search-result"][data-asin]';
/** Recognition is scoped to the card, never to page text or the word Fresh in a product title. */
function isAmazonFreshCard(card) {
    return [...card.querySelectorAll('img[alt]')]
        .some(img => (0, model_1.normalizeText)(img.getAttribute('alt')).toLowerCase() === 'amazon fresh');
}
/** Availability is a card-local status, not a product title or a page-wide banner.
 * Use the exact accessibility label, falling back to the visible small caption. */
const CURRENTLY_UNAVAILABLE = /^currently\s+unavailable\.?$/i;
function isAmazonUnavailableCard(card) {
    for (const element of card.querySelectorAll('[aria-label]')) {
        if (CURRENTLY_UNAVAILABLE.test((0, model_1.normalizeText)(element.getAttribute('aria-label'))))
            return true;
    }
    for (const element of card.querySelectorAll('span.a-size-small')) {
        if (CURRENTLY_UNAVAILABLE.test((0, model_1.normalizeText)(element.textContent)))
            return true;
    }
    return false;
}
function amazonMainPrice(card) {
    const recipe = card.querySelector('[data-cy="price-recipe"]');
    if (!recipe)
        return null;
    // Data instrumented as price-to-pay excludes coupon, crossed-out and $/oz.
    const current = recipe.querySelector('[data-csa-c-buying-option-type="NEW"][data-csa-c-price-to-pay]');
    const offers = current ? [current] : [...recipe.querySelectorAll('[data-csa-c-price-to-pay]')];
    for (const element of offers) {
        const value = (0, model_1.dollarAmount)(element.getAttribute('data-csa-c-price-to-pay'));
        if (value !== null)
            return value;
    }
    // Conservative fallback: only the main a-price's a-offscreen, not coupon/unit price.
    const spans = recipe.querySelectorAll('.a-price:not(.a-text-price) > .a-offscreen');
    for (const span of spans) {
        if (span.closest('.s-coupon-tile-container,[data-component-type="s-coupon-component"]'))
            continue;
        const value = (0, model_1.dollarAmount)(span.textContent);
        if (value !== null)
            return value;
    }
    return null;
}
function amazonTitle(card) {
    const titleArea = card.querySelector('[data-cy="title-recipe"]');
    if (!titleArea)
        return '';
    const main = titleArea.querySelector('a[href*="/dp/"] h2') ?? titleArea.querySelector('a h2');
    const raw = (0, model_1.normalizeText)(main?.getAttribute('aria-label') || main?.textContent);
    if (!raw)
        return '';
    const brand = (0, model_1.normalizeText)(titleArea.querySelector('.a-row.a-color-secondary h2')?.textContent);
    return brand && !raw.toLowerCase().startsWith(brand.toLowerCase()) ? `${brand} ${raw}` : raw;
}
/** Review count is read from the precise accessible label when possible (8,786),
 * not the rounded visual (8.7K). Bought/month is explicitly a lower bound. */
function amazonMetrics(card) {
    const block = card.querySelector('[data-cy="reviews-block"]');
    if (!block)
        return { ratingCount: null, ratingCountApproximate: false, ratingAverage: null, boughtPastMonthMin: null, boughtPastMonthText: '' };
    let ratingCount = null, ratingAverage = null, ratingCountApproximate = false;
    for (const element of block.querySelectorAll('[aria-label]')) {
        if (ratingCount === null)
            ratingCount = (0, metrics_1.ratingCountFromLabel)(element.getAttribute('aria-label'));
        if (ratingAverage === null)
            ratingAverage = (0, metrics_1.ratingAverageFromLabel)(element.getAttribute('aria-label'));
        if (ratingCount !== null && ratingAverage !== null)
            break;
    }
    if (ratingCount === null) {
        const reviewLink = block.querySelector('a[href*="#customerReviews"]');
        const countText = (0, model_1.normalizeText)(reviewLink?.textContent).replace(/^\(|\)$/g, '');
        ratingCount = (0, metrics_1.countFromLabel)(countText);
        ratingCountApproximate = ratingCount !== null && /[KMB]/i.test(countText);
    }
    if (ratingAverage === null) {
        for (const element of block.querySelectorAll('.a-icon-alt')) {
            ratingAverage = (0, metrics_1.ratingAverageFromLabel)(element.textContent);
            if (ratingAverage !== null)
                break;
        }
    }
    let boughtPastMonthMin = null, boughtPastMonthText = '';
    for (const element of block.querySelectorAll('span')) {
        const bought = (0, metrics_1.boughtPastMonthFromLabel)(element.textContent);
        if (bought) {
            boughtPastMonthMin = bought.min;
            boughtPastMonthText = bought.label;
            break;
        }
    }
    return { ratingCount, ratingCountApproximate, ratingAverage, boughtPastMonthMin, boughtPastMonthText };
}
function scanAmazonDocument(root) {
    const cards = [...root.querySelectorAll(CARD)];
    const products = [], seen = new Set();
    let fresh = 0, unavailable = 0;
    for (const card of cards) {
        const asin = (0, model_1.normalizeText)(card.getAttribute('data-asin')).toUpperCase();
        if (!ASIN.test(asin) || seen.has(asin))
            continue;
        if (isAmazonFreshCard(card)) {
            fresh++;
            continue;
        }
        if (isAmazonUnavailableCard(card)) {
            unavailable++;
            continue;
        }
        const title = amazonTitle(card);
        const image = card.querySelector('[data-cy="image-container"] img.s-image') ?? card.querySelector('img.s-image');
        // No title means an unfinished ad/placeholder, never invent the product name.
        if (!title)
            continue;
        // Deduplicate accepted products, not excluded Fresh/unavailable duplicates.
        seen.add(asin);
        products.push({
            source: 'amazon', productId: asin, title,
            imageUrl: (0, model_1.imageUrl)(image?.getAttribute(html_safety_1.ORIGINAL_IMAGE_SRC) || image?.getAttribute('src') || image?.getAttribute('data-src'), model_1.SOURCE_CONFIG.amazon.origin),
            productUrl: `https://www.amazon.com/dp/${asin}`,
            mainPriceUsd: amazonMainPrice(card),
            rank: products.length + 1,
            sponsored: Boolean(card.querySelector('[aria-label="Sponsored"],.puis-sponsored-label-text,[data-cy="sponsored"]')),
            ...amazonMetrics(card),
        });
        if (products.length >= model_1.MAX_PRODUCTS_PER_SOURCE)
            break;
    }
    return { source: 'amazon', products, seenCards: cards.length, skippedFresh: fresh,
        skippedUnavailable: unavailable, missingPrice: products.filter(p => p.mainPriceUsd === null).length };
}

},
6:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ORIGINAL_IMAGE_SRCSET = exports.ORIGINAL_IMAGE_SRC = void 0;
exports.makeSearchHtmlInert = makeSearchHtmlInert;
/**
 * Amazon/Walmart search HTML is third-party input, not an extension document.
 * DOMParser('text/html') disables <script> execution, but event-handler
 * attributes on elements (notably images and SVG) can still trigger MV3 CSP
 * reports when parsed or when resources fire events. Remove executable/resource
 * markup BEFORE passing it to the browser's HTML parser. Never loosen CSP.
 *
 * Keep data-* attributes, text, alt text and product-card structure untouched.
 * A parsed image must not fetch its remote URL: keep the string in a data
 * attribute which our read-only adapters use instead of img.src.
 */
const CONTAINERS_TO_SKIP = new Set(['script', 'style', 'iframe', 'object', 'video', 'audio']);
const TAGS_TO_SKIP = new Set(['base', 'link', 'meta', 'embed', 'source', 'track', 'input']);
const ORIGINAL_IMAGE_SRC = 'data-source-scan-original-src';
exports.ORIGINAL_IMAGE_SRC = ORIGINAL_IMAGE_SRC;
const ORIGINAL_IMAGE_SRCSET = 'data-source-scan-original-srcset';
exports.ORIGINAL_IMAGE_SRCSET = ORIGINAL_IMAGE_SRCSET;
function tagEnd(markup, start) {
    let quote = '';
    for (let pos = start + 1; pos < markup.length; pos++) {
        const char = markup[pos];
        if (quote) {
            if (char === quote)
                quote = '';
        }
        else if (char === '"' || char === "'")
            quote = char;
        else if (char === '>')
            return pos;
    }
    return -1;
}
/** Remove HTML event handlers and active URL-bearing attributes from one tag. */
function inertStartTag(tag, name, prefixEnd) {
    const chunks = [tag.slice(0, prefixEnd)];
    const end = tag.length - 1;
    let cursor = prefixEnd;
    while (cursor < end) {
        const whitespaceStart = cursor;
        while (cursor < end && /\s/.test(tag[cursor]))
            cursor++;
        if (cursor >= end)
            break;
        if (tag[cursor] === '/') {
            chunks.push(tag.slice(whitespaceStart, end));
            break;
        }
        const attributeStart = cursor;
        while (cursor < end && !/[\s=/>]/.test(tag[cursor]))
            cursor++;
        if (cursor === attributeStart) {
            cursor++;
            continue;
        }
        const attribute = tag.slice(attributeStart, cursor), lower = attribute.toLowerCase();
        while (cursor < end && /\s/.test(tag[cursor]))
            cursor++;
        let rawValue = '';
        if (tag[cursor] === '=') {
            cursor++;
            while (cursor < end && /\s/.test(tag[cursor]))
                cursor++;
            const valueStart = cursor;
            if (tag[cursor] === '"' || tag[cursor] === "'") {
                const quote = tag[cursor++];
                while (cursor < end && tag[cursor] !== quote)
                    cursor++;
                if (cursor < end)
                    cursor++;
            }
            else {
                while (cursor < end && !/[\s>]/.test(tag[cursor]))
                    cursor++;
            }
            rawValue = tag.slice(valueStart, cursor).replace(/^["']|["']$/g, '');
        }
        const rawAttribute = tag.slice(attributeStart, cursor);
        // These are never needed by the Search Adapters. Do not parse executable
        // handlers, srcdoc documents or CSS resource URLs in an extension page.
        if (/^on[a-z]/i.test(lower) || lower === 'srcdoc' || lower === 'style' || lower === 'formaction' || lower === 'action')
            continue;
        if ((lower === 'href' || lower === 'xlink:href') && /^\s*(?:javascript|vbscript)\s*:/i.test(rawValue))
            continue;
        if (name === 'img' && lower === 'src') {
            chunks.push(tag.slice(whitespaceStart, attributeStart), ORIGINAL_IMAGE_SRC, rawAttribute.slice(attribute.length));
            continue;
        }
        if (name === 'img' && lower === 'srcset') {
            chunks.push(tag.slice(whitespaceStart, attributeStart), ORIGINAL_IMAGE_SRCSET, rawAttribute.slice(attribute.length));
            continue;
        }
        chunks.push(tag.slice(whitespaceStart, cursor));
    }
    chunks.push('>');
    return chunks.join('');
}
/**
 * A linear, quote-aware HTML pre-pass. It is not a general-purpose HTML
 * sanitizer and MUST NOT be used to insert remote HTML into the live DOM.
 * Its sole output is passed to an inert DOMParser and queried read-only.
 */
function makeSearchHtmlInert(markup) {
    const parts = [];
    let cursor = 0;
    while (cursor < markup.length) {
        const open = markup.indexOf('<', cursor);
        if (open < 0) {
            parts.push(markup.slice(cursor));
            break;
        }
        parts.push(markup.slice(cursor, open));
        if (markup.startsWith('<!--', open)) {
            const end = markup.indexOf('-->', open + 4);
            cursor = end < 0 ? markup.length : end + 3;
            continue;
        }
        const match = /^<\s*(\/?)\s*([a-z][a-z0-9:-]*)/i.exec(markup.slice(open, open + 96));
        if (!match) {
            parts.push('<');
            cursor = open + 1;
            continue;
        }
        const end = tagEnd(markup, open);
        if (end < 0)
            break; // malformed, incomplete tag: fail closed
        const closing = Boolean(match[1]), name = match[2].toLowerCase();
        if (!closing && (CONTAINERS_TO_SKIP.has(name) || TAGS_TO_SKIP.has(name))) {
            cursor = end + 1;
            if (CONTAINERS_TO_SKIP.has(name) && !markup.slice(open, end + 1).trimEnd().endsWith('/>')) {
                const closingTag = new RegExp(`<\\/\\s*${name}\\s*>`, 'gi');
                closingTag.lastIndex = cursor;
                const endMatch = closingTag.exec(markup);
                cursor = endMatch ? closingTag.lastIndex : markup.length;
            }
            continue;
        }
        if (closing) {
            if (!CONTAINERS_TO_SKIP.has(name))
                parts.push(markup.slice(open, end + 1));
        }
        else {
            parts.push(inertStartTag(markup.slice(open, end + 1), name, match[0].length));
        }
        cursor = end + 1;
    }
    return parts.join('');
}

},
7:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.countFromLabel = countFromLabel;
exports.ratingCountFromLabel = ratingCountFromLabel;
exports.ratingAverageFromLabel = ratingAverageFromLabel;
exports.boughtPastMonthFromLabel = boughtPastMonthFromLabel;
/** Search-card metrics are observations, not verified sales or a source of cost. */
const model_1 = require("./model");
/** Parse precise counts (8,786), or abbreviated counts (8.7K / 10K+).
 * The plus notation denotes a LOWER BOUND, never an exact sales number. */
function countFromLabel(input) {
    const text = (0, model_1.normalizeText)(input);
    const match = /^(\d+(?:,\d{3})*|\d+)(?:\.(\d{1,2}))?\s*([KMB])?\+?$/i.exec(text);
    if (!match || (match[2] && !match[3]))
        return null;
    const base = Number(match[1].replace(/,/g, '') + (match[2] ? '.' + match[2] : ''));
    const factor = match[3]?.toUpperCase() === 'B' ? 1_000_000_000 : match[3]?.toUpperCase() === 'M' ? 1_000_000 : match[3]?.toUpperCase() === 'K' ? 1_000 : 1;
    const count = Math.round(base * factor);
    return Number.isSafeInteger(count) && count >= 0 ? count : null;
}
function ratingCountFromLabel(value) {
    const label = (0, model_1.normalizeText)(value);
    const match = /(?:^|\s|\()([\d,.]+\s*[KMB]?)\s*(?:ratings?|reviews?)(?:\b|$)/i.exec(label);
    return match ? countFromLabel(match[1]) : null;
}
function ratingAverageFromLabel(value) {
    const label = (0, model_1.normalizeText)(value);
    const match = /\b([0-5](?:\.\d{1,2})?)\s+out of\s+5\s+stars?\b/i.exec(label);
    if (!match)
        return null;
    const rating = Number(match[1]);
    return Number.isFinite(rating) && rating >= 0 && rating <= 5 ? rating : null;
}
function boughtPastMonthFromLabel(value) {
    const text = (0, model_1.normalizeText)(value);
    const match = /^([\d,.]+\s*[KMB]?\+?)\s+bought in (?:the )?past month$/i.exec(text);
    if (!match)
        return null;
    const min = countFromLabel(match[1]);
    return min === null ? null : { label: text, min };
}

},
8:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.walmartCurrentPrice = walmartCurrentPrice;
exports.scanWalmartDocument = scanWalmartDocument;
const html_safety_1 = require("./html-safety");
const model_1 = require("./model");
const metrics_1 = require("./metrics");
const CARD = '[role="group"][data-dca-ctx="itemTile"][data-dca-id]';
const ITEM_ID = /^\d{5,18}$/;
/** Walmart's accessibility text distinguishes current price from Was and unit price. */
function walmartCurrentPrice(card) {
    const accessible = (0, model_1.normalizeText)(card.querySelector('[data-testid="unified-global-product-price-a11y-text"]')?.textContent);
    // Examples: "Price Now $2.08 Was $2.48 11.1 ¢/oz" and "Price $3.99".
    const match = accessible.match(/\b(?:Price\s+(?:Now\s+|Current\s+)?|Now\s+)\$\s*(\d{1,5}(?:,\d{3})*(?:\.\d{2})?)/i);
    if (match)
        return (0, model_1.dollarAmount)(match[1]);
    // Only known current-price metadata; never fall through to a struck Was price.
    for (const el of card.querySelectorAll('[data-testid="price-wrap"] [itemprop="price"], [data-testid="unified-global-product-price"] [itemprop="price"]')) {
        const value = (0, model_1.dollarAmount)(el.getAttribute('content') || el.getAttribute('value') || el.textContent);
        if (value !== null)
            return value;
    }
    return null;
}
/** Walmart displays number of reviews in product-reviews[data-value]; do not
 * infer Amazon-style monthly sales from Walmart shipping/pickup information. */
function walmartRatings(card) {
    const reviews = card.querySelector('[data-testid="product-reviews"]');
    let ratingCount = (0, metrics_1.countFromLabel)(reviews?.getAttribute('data-value'));
    let ratingCountApproximate = false;
    if (ratingCount === null) {
        const text = (0, model_1.normalizeText)(reviews?.textContent);
        ratingCount = (0, metrics_1.countFromLabel)(text);
        ratingCountApproximate = ratingCount !== null && /[KMB]/i.test(text);
    }
    const ratings = card.querySelector('[data-testid="product-ratings"]');
    if (ratingCount === null)
        ratingCount = (0, metrics_1.ratingCountFromLabel)(ratings?.textContent);
    let ratingAverage = null;
    if (ratings) {
        for (const element of ratings.querySelectorAll('.ld_Ec, [aria-label]')) {
            ratingAverage = (0, metrics_1.ratingAverageFromLabel)(element.getAttribute('aria-label') || element.textContent);
            if (ratingAverage !== null)
                break;
        }
        if (ratingAverage === null)
            ratingAverage = (0, metrics_1.ratingAverageFromLabel)(ratings.textContent);
    }
    return { ratingCount, ratingCountApproximate, ratingAverage };
}
function scanWalmartDocument(root) {
    const cards = [...root.querySelectorAll(CARD)];
    const seen = new Set(), products = [];
    for (const card of cards) {
        const id = (0, model_1.normalizeText)(card.getAttribute('data-dca-id'));
        if (!ITEM_ID.test(id) || seen.has(id))
            continue;
        seen.add(id);
        const title = (0, model_1.normalizeText)(card.querySelector('[data-automation-id="product-title"]')?.textContent ||
            card.querySelector('[data-test-id="gpt-global-product-title"]')?.textContent);
        if (!title)
            continue;
        const image = card.querySelector('img[data-testid="productTileImage"]');
        products.push({ source: 'walmart', productId: id, title,
            imageUrl: (0, model_1.imageUrl)(image?.getAttribute(html_safety_1.ORIGINAL_IMAGE_SRC) || image?.getAttribute('src'), model_1.SOURCE_CONFIG.walmart.origin),
            productUrl: `https://www.walmart.com/ip/${id}`,
            mainPriceUsd: walmartCurrentPrice(card), rank: products.length + 1,
            sponsored: Boolean(card.querySelector('[data-testid="sponsored-label"],[aria-label="Sponsored"]')),
            ...walmartRatings(card),
        });
        if (products.length >= model_1.MAX_PRODUCTS_PER_SOURCE)
            break;
    }
    return { source: 'walmart', products, seenCards: cards.length, skippedFresh: 0,
        missingPrice: products.filter(p => p.mainPriceUsd === null).length };
}

},
9:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_SAVED_PRODUCTS_PER_SOURCE = exports.MAX_RESEARCH_PAGE = exports.DEFAULT_PAGE_SETTINGS = void 0;
exports.planResearchPages = planResearchPages;
exports.mergePageCapture = mergePageCapture;
exports.DEFAULT_PAGE_SETTINGS = {
    startPage: 1, pageCount: 3, pageStep: 1,
};
exports.MAX_RESEARCH_PAGE = 60;
// 60 pages can have thousands of cards. Cap snapshots instead of exhausting
// chrome.storage.local; a limit error leaves previous pages as a checkpoint.
exports.MAX_SAVED_PRODUCTS_PER_SOURCE = 5000;
function planResearchPages(settings) {
    const { startPage, pageCount, pageStep } = settings;
    for (const [label, value] of Object.entries({ startPage, pageCount, pageStep })) {
        if (!Number.isSafeInteger(value) || value < 1 || value > exports.MAX_RESEARCH_PAGE)
            throw new Error(`${label} phải là số nguyên từ 1 đến ${exports.MAX_RESEARCH_PAGE}.`);
    }
    const endPage = startPage + (pageCount - 1) * pageStep;
    if (endPage > exports.MAX_RESEARCH_PAGE)
        throw new Error(`Kế hoạch vượt giới hạn an toàn trang ${exports.MAX_RESEARCH_PAGE}. Hãy giảm số trang hoặc bước trang.`);
    return Array.from({ length: pageCount }, (_, index) => startPage + index * pageStep);
}
function mergePageCapture(previous, pageCapture, page, plannedPages, keyword, capturedAt) {
    if (!plannedPages.includes(page))
        throw new Error('Trang ngoài kế hoạch quét.');
    if (previous && (previous.keyword !== keyword || previous.source !== pageCapture.source))
        throw new Error('Kết quả quét thuộc nguồn/từ khóa khác.');
    if (previous?.completedPages?.includes(page))
        throw new Error(`Trang ${page} đã quét trong phiên hiện tại.`);
    const merged = previous?.products.slice() ?? [];
    const indexById = new Map(merged.map((p, i) => [p.productId, i]));
    let added = 0;
    for (const product of pageCapture.products) {
        const index = indexById.get(product.productId);
        if (index !== undefined) {
            // Keep first position; an exact later listing can fill a missing price.
            if (merged[index].mainPriceUsd === null && product.mainPriceUsd !== null)
                merged[index] = { ...merged[index], mainPriceUsd: product.mainPriceUsd };
            continue;
        }
        if (merged.length >= exports.MAX_SAVED_PRODUCTS_PER_SOURCE)
            throw new Error(`Vượt giới hạn lưu an toàn ${exports.MAX_SAVED_PRODUCTS_PER_SOURCE} sản phẩm/nguồn. Các trang đã quét vẫn được giữ.`);
        const next = { ...product, searchPage: page, pageRank: product.rank, rank: merged.length + 1 };
        indexById.set(product.productId, merged.length);
        merged.push(next);
        added++;
    }
    // If a later URL returns only previously seen IDs, it could be the same page
    // served again despite its page= parameter. Refuse false multi-page success.
    if (previous && pageCapture.products.length > 0 && added === 0)
        throw new Error(`Trang ${page} không có Product ID mới; website có thể trả lại trang cũ.`);
    return {
        source: pageCapture.source, keyword, capturedAt,
        products: merged, seenCards: (previous?.seenCards ?? 0) + pageCapture.seenCards,
        skippedFresh: (previous?.skippedFresh ?? 0) + pageCapture.skippedFresh,
        skippedUnavailable: (previous?.skippedUnavailable ?? 0) + (pageCapture.skippedUnavailable ?? 0),
        missingPrice: merged.filter(p => p.mainPriceUsd === null).length,
        requestedPages: [...plannedPages], completedPages: [...(previous?.completedPages ?? []), page],
        complete: false,
    };
}

},
10:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validSourceSort = validSourceSort;
exports.sortResearchProducts = sortResearchProducts;
const allowedModes = [
    'default', 'price-asc', 'price-desc', 'ratings-asc', 'ratings-desc', 'bought-asc', 'bought-desc',
];
function validSourceSort(selection) {
    return allowedModes.includes(selection) ? selection : 'default';
}
/** Missing/unverified metrics always sort last for either direction. */
function sortValue(product, mode) {
    const raw = mode.startsWith('price-') ? product.mainPriceUsd :
        mode.startsWith('ratings-') ? product.ratingCount : product.boughtPastMonthMin;
    return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? raw : null;
}
function compareByMode(a, b, mode) {
    const x = sortValue(a, mode), y = sortValue(b, mode);
    if (x === null)
        return y === null ? 0 : 1;
    if (y === null)
        return -1;
    return mode.endsWith('-asc') ? x - y : y - x;
}
/** The same price/ratings criterion applies independently to both sources.
 * Bought/month is Amazon-only; Walmart preserves Search order for that mode.
 * Stable ties preserve scan order, and rank/IDs remain untouched. */
function sortResearchProducts(products, selectedMode) {
    const mode = validSourceSort(selectedMode);
    const result = [];
    for (const source of ['amazon', 'walmart']) {
        const items = products.filter(product => product.source === source);
        if (mode !== 'default' && (source === 'amazon' || !mode.startsWith('bought-')))
            items.sort((a, b) => compareByMode(a, b, mode));
        result.push(...items);
    }
    return result;
}

},
11:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.keywordProducts = keywordProducts;
exports.allKeywordProducts = allKeywordProducts;
/** Read-only projection of saved keyword results. Never writes to IndexedDB
 * and never merges identical products across different search keywords. */
const model_1 = require("./model");
const keyword_db_1 = require("./keyword-db");
function keywordProducts(keyword, snapshots) {
    if (!keyword)
        return [];
    const key = (0, keyword_db_1.keywordKey)(keyword);
    const result = [];
    for (const source of model_1.SOURCE_SITES) {
        const snapshot = snapshots[source];
        if (!snapshot || (0, keyword_db_1.keywordKey)(snapshot.keyword) !== key || !Array.isArray(snapshot.products))
            continue;
        for (const product of snapshot.products) {
            if (product?.source !== source)
                continue;
            result.push({ ...product, keyword });
        }
    }
    return result;
}
function allKeywordProducts(records) {
    return records.flatMap(record => record.key === (0, keyword_db_1.keywordKey)(record.keyword)
        ? keywordProducts(record.keyword, record.snapshots) : []);
}

},
12:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SOURCE_LAST_KEYWORD_KEY = exports.SOURCE_KEYWORD_DB = void 0;
exports.keywordKey = keywordKey;
exports.migratePageSettings = migratePageSettings;
exports.listKeywords = listKeywords;
exports.loadKeyword = loadKeyword;
exports.ensureKeyword = ensureKeyword;
exports.saveSourceSnapshot = saveSourceSnapshot;
exports.importLegacyResearch = importLegacyResearch;
exports.deleteKeyword = deleteKeyword;
/** Dedicated IndexedDB for source-keyword research. It is NOT the Temu product
 * database, and uses no Seller state or Temu Library storage. Each keyword is
 * updated in one readwrite transaction so simultaneous site scans cannot
 * overwrite one another. */
const model_1 = require("./model");
const pagination_1 = require("./pagination");
exports.SOURCE_KEYWORD_DB = 'temu-source-keyword-research-v1';
const DB_VERSION = 1;
const STORE = 'keywords';
exports.SOURCE_LAST_KEYWORD_KEY = 'temuSourceResearchSelectedKeywordV1';
function keywordKey(input) {
    return (0, model_1.normalizeKeyword)(input).toLocaleLowerCase('en-US');
}
/** Old page-max was a UI limit, not a scanner requirement. Preserve only the
 * three actual criteria; fall back to defaults if an old plan exceeds 60. */
function migratePageSettings(value) {
    if (!value || typeof value !== 'object')
        return { ...pagination_1.DEFAULT_PAGE_SETTINGS };
    const raw = value;
    const settings = { startPage: raw.startPage, pageCount: raw.pageCount, pageStep: raw.pageStep };
    try {
        (0, pagination_1.planResearchPages)(settings);
        return settings;
    }
    catch {
        return { ...pagination_1.DEFAULT_PAGE_SETTINGS };
    }
}
let opening;
function openDatabase() {
    if (opening)
        return opening;
    opening = new Promise((resolve, reject) => {
        const request = indexedDB.open(exports.SOURCE_KEYWORD_DB, DB_VERSION);
        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(STORE))
                db.createObjectStore(STORE, { keyPath: 'key' });
        };
        request.onsuccess = () => {
            const db = request.result;
            db.onversionchange = () => { db.close(); opening = undefined; };
            db.onclose = () => { opening = undefined; };
            resolve(db);
        };
        request.onerror = () => reject(request.error ?? new Error('Không mở được database từ khóa.'));
        request.onblocked = () => reject(new Error('Database từ khóa đang bị phiên khác chặn cập nhật.'));
    }).catch(error => { opening = undefined; throw error; });
    return opening;
}
function transactionDone(db, mode, action) {
    return new Promise((resolve, reject) => {
        let transaction;
        try {
            transaction = db.transaction(STORE, mode);
        }
        catch (error) {
            opening = undefined;
            reject(error);
            return;
        }
        let value;
        transaction.oncomplete = () => resolve(value);
        transaction.onerror = () => reject(transaction.error ?? new Error('Giao dịch database thất bại.'));
        transaction.onabort = () => reject(transaction.error ?? new Error('Giao dịch database bị hủy.'));
        try {
            action(transaction.objectStore(STORE), v => { value = v; });
        }
        catch (error) {
            try {
                transaction.abort();
            }
            catch { }
            reject(error);
        }
    });
}
async function run(mode, action) {
    let db = await openDatabase();
    try {
        return await transactionDone(db, mode, action);
    }
    catch (error) {
        // A deleted IndexedDB can leave an open but invalid connection. Retry once.
        if (error instanceof DOMException && ['InvalidStateError', 'NotFoundError', 'TransactionInactiveError'].includes(error.name)) {
            db.close();
            opening = undefined;
            db = await openDatabase();
            return transactionDone(db, mode, action);
        }
        throw error;
    }
}
async function listKeywords() {
    const items = await run('readonly', (table, done) => {
        const req = table.getAll();
        req.onsuccess = () => done(req.result);
    });
    return items.sort((a, b) => b.updatedAt - a.updatedAt || a.keyword.localeCompare(b.keyword));
}
async function loadKeyword(keyword) {
    const key = keywordKey(keyword);
    return run('readonly', (table, done) => {
        const req = table.get(key);
        req.onsuccess = () => done(req.result);
    });
}
/** Atomic read/modify/write: the other marketplace is kept on every update. */
function updateKeyword(keyword, mutate) {
    const normalized = (0, model_1.normalizeKeyword)(keyword), key = keywordKey(normalized);
    return run('readwrite', (table, done) => {
        const req = table.get(key);
        req.onsuccess = () => {
            const now = Date.now();
            const original = req.result ?? {
                key, keyword: normalized, createdAt: now, updatedAt: now, snapshots: {}, paging: { ...pagination_1.DEFAULT_PAGE_SETTINGS },
            };
            const updated = mutate({ ...original, keyword: normalized, updatedAt: now });
            table.put(updated);
            done(updated);
        };
    });
}
function ensureKeyword(keyword, paging) {
    (0, pagination_1.planResearchPages)(paging);
    return updateKeyword(keyword, current => ({ ...current, paging: { ...paging } }));
}
function saveSourceSnapshot(keyword, source, snapshot) {
    if (keywordKey(snapshot.keyword) !== keywordKey(keyword) || snapshot.source !== source)
        return Promise.reject(new Error('Không thể lưu kết quả thuộc từ khóa hoặc nguồn khác.'));
    return updateKeyword(keyword, current => ({ ...current, snapshots: { ...current.snapshots, [source]: snapshot } }));
}
/** Import the old Chrome Storage v1 snapshot once, without overwriting a
 * newer IndexedDB record. The old snapshot map could contain 2 keywords. */
async function importLegacyResearch(legacy) {
    if (!legacy || legacy.schema !== 1)
        return;
    const settings = migratePageSettings(legacy.paging);
    let preferred = '';
    try {
        preferred = (0, model_1.normalizeKeyword)(legacy.lastKeyword);
    }
    catch { }
    if (preferred)
        await ensureKeyword(preferred, settings);
    for (const source of model_1.SOURCE_SITES) {
        const shot = legacy.snapshots?.[source];
        if (!shot || shot.source !== source || !Array.isArray(shot.products))
            continue;
        let keyword = '';
        try {
            keyword = (0, model_1.normalizeKeyword)(shot.keyword || preferred);
        }
        catch {
            continue;
        }
        await updateKeyword(keyword, current => current.snapshots[source]
            ? current : { ...current, snapshots: { ...current.snapshots, [source]: shot }, paging: { ...settings } });
    }
}
async function deleteKeyword(keyword) {
    const key = keywordKey(keyword);
    await run('readwrite', (table) => { table.delete(key); });
}

}};
const deps={"0":{"../shared/config":1,"./model":2,"./tab-search":3,"./pagination":9,"./sort":10,"./keyword-view":11,"./keyword-db":12},"1":{},"2":{},"3":{"./model":2,"./search-html":4},"4":{"./model":2,"./amazon":5,"./walmart":8,"./html-safety":6},"5":{"./html-safety":6,"./model":2,"./metrics":7},"6":{},"7":{"./model":2},"8":{"./html-safety":6,"./model":2,"./metrics":7},"9":{},"10":{},"11":{"./model":2,"./keyword-db":12},"12":{"./model":2,"./pagination":9}};
const cache={};
function load(id){if(cache[id])return cache[id].exports;const m={exports:{}};cache[id]=m;modules[id]((s)=>{const dep=deps[id][s];if(dep===undefined)throw Error('Missing module '+s);return load(dep);},m,m.exports);return m.exports;}
load(0);
})();
