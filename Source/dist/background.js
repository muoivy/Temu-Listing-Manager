/* Built locally from modular TypeScript; sources are in src/ */
(()=>{
'use strict';
const modules={0:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const inactive_edit_policy_1 = require("../seller/inactive-edit-policy");
const engine_1 = require("./engine");
const price_update_service_1 = require("./price-update-service");
const seller_operations_1 = require("./seller-operations");
const seller_mall_sync_1 = require("./seller-mall-sync");
const tab_choice_1 = require("../seller/tab-choice");
const scan_policy_1 = require("../seller/scan-policy");
const chrome_gateway_1 = require("./chrome-gateway");
const log_1 = require("./log");
const models_1 = require("../database/models");
const indexed_db_1 = require("../database/indexed-db");
const model_1 = require("../product-capture/model");
const deletion_1 = require("../library/deletion");
const history_1 = require("../listings/history");
const config_1 = require("../shared/config");
const errors_1 = require("../shared/errors");
const engine = new engine_1.QueueEngine(chrome_gateway_1.chromeDependencies);
const priceUpdates = new price_update_service_1.PriceUpdateService(engine);
const TARGET_KEY = 'topSalesManagerTargetSnapshot';
const SCAN_KEY = 'topSalesManagerScanStatus';
const LEGACY_MIGRATION_KEY = 'topSalesManagerListingHistoryMigratedV1';
const MAX_SELLER_PAGES = 200;
let controllerPromise = Promise.resolve();
const serialize = (fn) => {
    const current = controllerPromise.catch(() => undefined).then(fn);
    controllerPromise = current;
    return current;
};
const uuid = () => crypto.randomUUID();
async function recoverTargetAnchor(target, mallId, windowId) {
    if (target.windowId !== windowId || target.sellerMallId !== mallId)
        throw new errors_1.AppError('BATCH_MALL_LOCKED', 'Snapshot Seller không thuộc Mall hoặc cửa sổ của batch hiện tại.');
    if (!await (0, seller_mall_sync_1.sellerTabIsClosed)(target.tabId)) {
        await (0, seller_mall_sync_1.requireSellerShopTab)({ tabId: target.tabId, windowId, sellerMallId: mallId });
        return target;
    }
    const replacement = await (0, seller_mall_sync_1.replacementSellerTab)({ sellerMallId: mallId, excludeTabId: target.tabId, windowId });
    if (!replacement)
        throw new errors_1.AppError('SELLER_MALL_ANCHOR_LOST', 'Tab Seller ban đầu đã đóng và không có tab dự phòng đúng Mall ID trong cùng cửa sổ.');
    const updated = { ...target, tabId: replacement.tabId };
    await chrome.storage.local.set({ [TARGET_KEY]: updated });
    return updated;
}
async function getTargetSnapshot() {
    const saved = await chrome.storage.local.get(TARGET_KEY);
    const snapshot = saved[TARGET_KEY];
    // v1.3.28 snapshots did not check Temu's suggested Base Price / Apply.
    // Never reuse older Inactive eligibility decisions after this rule change.
    if (snapshot?.view === 'Inactive' && snapshot.targets.some(t => t.inactiveReviewChecked !== true || typeof t.inactivePriceOfferBlocked !== 'boolean'))
        return undefined;
    return snapshot;
}
async function getScanStatus() {
    const data = await chrome.storage.local.get(SCAN_KEY), status = data[SCAN_KEY];
    const lastActivity = status?.lastProgressAt ?? status?.startedAt;
    // Full-catalog research can take a long time. Progress heartbeats
    // prevent marking a healthy scan as stale.
    if (status?.status === 'running' && lastActivity && Date.now() - Date.parse(lastActivity) > 90 * 60_000)
        return { status: 'error', tabId: status.tabId, message: 'Previous scan stopped reporting progress. Check the shop tab and scan again.' };
    return status ?? { status: 'idle' };
}
async function setScanStatus(data) { await chrome.storage.local.set({ [SCAN_KEY]: data }); }
/** Synchronize durable engine receipts with the per-Seller-Mall listing ledger.
 * All migrated v0.1.8 records are attributed ONLY to the user-confirmed
 * legacy Seller Mall ID. New receipts carry their batch's locked Mall ID. */
const synchronizedReceipts = new Set();
let reconciledConnectionRevision = (0, indexed_db_1.databaseConnectionRevision)();
async function reconcileProductReceipts() {
    const [state, products] = await Promise.all([engine.snapshot(), (0, indexed_db_1.productsAll)()]);
    // A user can delete IndexedDB while this MV3 worker remains alive. The
    // in-memory receipt cache may then refer to rows that no longer exist.
    // Recheck the durable ledger whenever the database connection is replaced;
    // saveListingHistory is idempotent and never overwrites confirmed receipts.
    if (reconciledConnectionRevision !== (0, indexed_db_1.databaseConnectionRevision)()) {
        synchronizedReceipts.clear();
        reconciledConnectionRevision = (0, indexed_db_1.databaseConnectionRevision)();
    }
    const migration = await chrome.storage.local.get(LEGACY_MIGRATION_KEY);
    if (!migration[LEGACY_MIGRATION_KEY]) {
        const imported = (0, history_1.legacyReceiptInputs)(products, state.completionHistory, config_1.DEFAULT_SELLER_MALL_ID);
        await (0, indexed_db_1.saveListingHistory)(imported);
        // Set the checkpoint ONLY after database commit, so reloads are safe.
        await chrome.storage.local.set({ [LEGACY_MIGRATION_KEY]: {
                sellerMallId: config_1.DEFAULT_SELLER_MALL_ID, count: imported.length, migratedAt: new Date().toISOString()
            } });
    }
    const confirmed = (0, history_1.confirmedReceiptInputs)(products, state.completionHistory, config_1.DEFAULT_SELLER_MALL_ID);
    const pending = confirmed.filter(r => !synchronizedReceipts.has(`${r.sellerMallId}:${r.sourceGoodsId}:${r.targetGoodsId}`));
    await (0, indexed_db_1.saveListingHistory)(pending);
    for (const r of pending)
        synchronizedReceipts.add(`${r.sellerMallId}:${r.sourceGoodsId}:${r.targetGoodsId}`);
}
async function overview(sellerMallId) {
    const mallId = sellerMallId === undefined ? undefined : (0, history_1.requireSellerMallId)(sellerMallId);
    await reconcileProductReceipts();
    const [state, products, sessions, snapshot, scan, history, migration, priceUpdate] = await Promise.all([
        engine.snapshot(), (0, indexed_db_1.productsAll)(), (0, indexed_db_1.scanSessions)(), getTargetSnapshot(), getScanStatus(),
        mallId ? (0, indexed_db_1.listingsForMall)(mallId) : Promise.resolve([]), chrome.storage.local.get(LEGACY_MIGRATION_KEY), priceUpdates.engine.snapshot()
    ]);
    return { ok: true, sellerMallId: mallId, submittedSourceGoodsIds: mallId ? [...(0, history_1.submittedSourceIds)(history, mallId)] : [],
        legacyImportedCount: Number(migration[LEGACY_MIGRATION_KEY]?.count ?? 0),
        state, products, sessions, priceUpdate, targetView: snapshot?.complete && snapshot.sellerMallId === mallId ? (snapshot.view ?? 'Incomplete') : undefined, targets: snapshot?.complete && snapshot.sellerMallId === mallId ? snapshot.targets : [],
        sellerScan: snapshot?.complete && snapshot.sellerMallId === mallId ? { complete: true, rowsScanned: snapshot.rowsScanned, eligibleCount: snapshot.targets.length,
            skippedCount: snapshot.skippedCount, pagesScanned: snapshot.pagesScanned, totalRows: snapshot.totalRows } : undefined, scan };
}
async function shopTabs() {
    const tabs = await chrome.tabs.query({});
    return { ok: true, tabs: tabs.filter(tab => tab.id !== undefined && (0, models_1.isTemuShopUrl)(tab.url ?? '')).map(tab => ({ id: tab.id, title: tab.title ?? 'Temu Shop', url: tab.url })) };
}
async function scanShop(tabId) {
    const tab = await chrome.tabs.get(tabId);
    if (!tab.url || !(0, models_1.isTemuShopUrl)(tab.url))
        throw new errors_1.AppError('SHOP_TAB_REQUIRED', 'Select an open Temu competitor shop tab.');
    const scan = await getScanStatus();
    if (scan.status === 'running')
        throw new errors_1.AppError('SCAN_RUNNING', 'A research scan is already running. Use Stop before starting another scan.');
    await setScanStatus({ status: 'running', tabId, startedAt: new Date().toISOString(), message: 'Scanning the full shop catalog (including products without Sold)...' });
    try {
        await chrome.scripting.executeScript({ target: { tabId }, files: ['collector.js'], world: 'ISOLATED' });
    }
    catch (error) {
        await setScanStatus({ status: 'error', tabId, message: String(error) });
        throw new errors_1.AppError('SCAN_INJECTION_FAILED', 'Could not run the scan on this Temu shop tab.');
    }
    return { ok: true, scan: await getScanStatus(), note: 'All Items scan started. Open the shop tab to see progress.' };
}
async function stopScan(tabId) {
    const scan = await getScanStatus();
    if (scan.status !== 'running' || scan.tabId !== tabId)
        throw new errors_1.AppError('SCAN_NOT_RUNNING', 'Choose the tab currently being scanned to stop it.');
    await chrome.scripting.executeScript({ target: { tabId }, world: 'ISOLATED', func: () => {
            window.__TEMU_TOP_SALES_SCANNER_CANCELLED__ = true;
        } });
    return { ok: true, note: 'Cancel requested. The scanner will stop at its next safe checkpoint.' };
}
async function scanSeller(windowId, sellerMallId, selectedTabId, view = 'Incomplete') {
    const mallId = (0, history_1.requireSellerMallId)(sellerMallId);
    if (!Number.isInteger(windowId) || windowId < 0)
        throw new errors_1.AppError('WINDOW_REQUIRED', 'Open the Dashboard from the same Chrome window as Seller Center.');
    const state = await engine.snapshot();
    if (state.status === 'Running' || state.status === 'Pausing')
        throw new errors_1.AppError('RUN_ACTIVE', 'Pause the active listing run before scanning Seller rows.');
    if (['Paused', 'Ready'].includes(state.status) && state.sellerMallId && state.sellerMallId !== mallId)
        throw new errors_1.AppError('BATCH_MALL_LOCKED', 'The unfinished batch belongs to a different Seller Mall ID. Resume or resolve that batch first.');
    const candidates = (await chrome.tabs.query({ windowId, url: 'https://seller.temu.com/products.html*' })).filter(t => t.id !== undefined);
    if (selectedTabId !== undefined && !candidates.some(t => t.id === selectedTabId))
        throw new errors_1.AppError('SELLER_TAB_CHANGED', 'The selected Seller tab is not an open Products tab in this Chrome window.');
    if (!candidates.length)
        throw new errors_1.AppError('SELLER_TAB_REQUIRED', 'Open seller.temu.com/products.html, switch to Incomplete, and try again.');
    // Do not choose the first matching Products tab: multiple Seller tabs can be
    // open in one window, and the first may be displaying All or Active.
    // An explicit tab choice is authoritative; never probe other Seller tabs
    // (possibly belonging to different shops) when the operator selected one.
    const tab = selectedTabId !== undefined ? candidates.find(t => t.id === selectedTabId) : (0, tab_choice_1.chooseSellerTab)(await Promise.all(candidates.map(async (candidate) => {
        try {
            const request = { channel: 'top-sales-manager/content', runId: 'target-scan', commandId: `probe:${uuid()}`, action: { type: 'PROBE_SELLER_TAB' } };
            const result = await chrome_gateway_1.chromeDependencies.send(candidate.id, request);
            return { tab: candidate, state: result.ok ? result.data?.sellerTabState ?? 'unknown' : 'unknown' };
        }
        catch {
            return { tab: candidate, state: 'unknown' };
        }
    })));
    return chrome_gateway_1.chromeDependencies.lease(async () => {
        // Never reuse an old/partial snapshot after a new scan was requested.
        // This does not touch the durable engine batch already being processed.
        await chrome.storage.local.remove(TARGET_KEY);
        const assertShop = () => (0, seller_mall_sync_1.requireSellerShopTab)({ tabId: tab.id, windowId, sellerMallId: mallId });
        await assertShop();
        const reset = { channel: 'top-sales-manager/content', runId: 'target-scan',
            commandId: `first:${uuid()}`, action: { type: 'RESET_TARGET_PAGE', view } };
        const prepared = await chrome_gateway_1.chromeDependencies.send(tab.id, reset);
        await assertShop();
        if (!prepared.ok)
            throw prepared.error ?? new errors_1.AppError('SELLER_FIRST_PAGE_FAILED', 'Could not reset Seller to page 1.');
        const eligible = [], inactiveRows = [], ids = new Set();
        let totalRows, rowsScanned = 0, pagesScanned = 0;
        for (let page = 1; page <= MAX_SELLER_PAGES; page++) {
            await assertShop();
            const request = { channel: 'top-sales-manager/content', runId: 'target-scan', commandId: `target-scan:${uuid()}`, action: { type: 'SCAN_TARGET_PAGE', view } };
            const result = await chrome_gateway_1.chromeDependencies.send(tab.id, request);
            await assertShop();
            if (!result.ok)
                throw result.error ?? new errors_1.AppError('SELLER_SCAN_FAILED', 'Seller page scan failed.');
            const data = result.data;
            if (!data?.targets?.length || !data.pageSignature)
                throw new errors_1.AppError('SELLER_SCAN_EMPTY', 'Could not read Seller targets on this page.');
            if (data.totalRows !== undefined) {
                if (totalRows !== undefined && totalRows !== data.totalRows)
                    throw new errors_1.AppError('SELLER_TOTAL_CHANGED', 'Seller total changed during scanning. Scan again.');
                totalRows = data.totalRows;
            }
            for (const item of data.targets) {
                if (!/^\d{1,40}$/.test(item.goodsId))
                    throw new errors_1.AppError('SELLER_ID_INVALID', 'A Seller row had no valid Goods ID; the scan was not saved.');
                if (view === 'Inactive') {
                    // Keep ALL SKU rows through the last page: a blocked SKU may appear
                    // after an editable one for the same Goods ID. Filter as a group.
                    inactiveRows.push({ ...item, page, orderIndex: rowsScanned });
                    rowsScanned++;
                    continue;
                }
                if (ids.has(item.goodsId))
                    throw new errors_1.AppError('SELLER_PAGE_REPEATED', 'Duplicate Seller Goods IDs were found across pages. Scan stopped to protect order.');
                ids.add(item.goodsId);
                if (item.eligible)
                    eligible.push({ ...item, page, orderIndex: rowsScanned });
                rowsScanned++;
            }
            pagesScanned = page;
            const decision = (0, scan_policy_1.checkScanPage)({ page, scannedRows: rowsScanned, newRows: data.targets.length, expectedTotal: totalRows,
                currentPage: data.currentPage, hasNext: Boolean(data.hasNext), paginationUncertain: Boolean(data.paginationUncertain), maxPages: MAX_SELLER_PAGES });
            if (decision === 'done')
                break;
            const next = { channel: 'top-sales-manager/content', runId: 'target-scan', commandId: `next:${uuid()}`, action: { type: 'NEXT_TARGET_PAGE', expectedSignature: data.pageSignature, view } };
            const moved = await chrome_gateway_1.chromeDependencies.send(tab.id, next);
            await assertShop();
            if (!moved.ok)
                throw moved.error ?? new errors_1.AppError('SELLER_NEXT_FAILED', 'Cannot advance Seller pagination.');
            if (!moved.data?.clicked)
                throw new errors_1.AppError('SELLER_NEXT_FAILED', 'Seller Next did not move; the target queue was not saved.');
        }
        if (!rowsScanned)
            throw new errors_1.AppError('SELLER_TARGETS_EMPTY', 'No Seller target rows found.');
        // Only eligible Seller IDs enter the queue. One blocked-review SKU or
        // one Base Price Apply suggestion excludes the entire Inactive Goods ID.
        const queueTargets = view === 'Inactive' ? (0, inactive_edit_policy_1.eligibleInactiveEditTargets)(inactiveRows) : eligible;
        const snapshot = { view, windowId, tabId: tab.id, sellerMallId: mallId, capturedAt: new Date().toISOString(),
            targets: queueTargets, rowsScanned, skippedCount: rowsScanned - queueTargets.length, pagesScanned, totalRows, complete: true };
        await (0, seller_mall_sync_1.requireSellerShopTab)({ tabId: tab.id, windowId, sellerMallId: mallId });
        await chrome.storage.local.set({ [TARGET_KEY]: snapshot });
        if (state.status === 'Paused' && state.targetView === view && state.notice?.includes('targets exhausted') && queueTargets.length)
            await engine.command({ type: 'ADD_TARGETS', targets: queueTargets });
        // Return Seller to page 1 so the next action begins from a predictable view.
        // A failure here must not invalidate the verified snapshot already saved.
        try {
            const restore = { channel: 'top-sales-manager/content', runId: 'target-scan', commandId: `restore:${uuid()}`, action: { type: 'RESET_TARGET_PAGE', view } };
            await chrome_gateway_1.chromeDependencies.send(tab.id, restore);
        }
        catch { /* Snapshot is already complete. */ }
        return { ok: true, targetView: view, targets: queueTargets, sellerScan: { rowsScanned, eligibleCount: queueTargets.length, skippedCount: rowsScanned - queueTargets.length, pagesScanned, totalRows, complete: true },
            note: `Scanned ${rowsScanned} Seller rows across ${pagesScanned} page(s); queued ${queueTargets.length} eligible targets (${rowsScanned - queueTargets.length} filtered).` };
    });
}
async function createAndStart(keys, windowId, sellerMallId) {
    const mallId = (0, history_1.requireSellerMallId)(sellerMallId);
    if (!Array.isArray(keys) || !keys.length || keys.length > 3000 || keys.some(k => typeof k !== 'string'))
        throw new errors_1.AppError('SELECTION_INVALID', 'Select between 1 and 3,000 unique source products.');
    await reconcileProductReceipts();
    const [products, history] = await Promise.all([(0, indexed_db_1.productsAll)(), (0, indexed_db_1.listingsForMall)(mallId)]);
    const alreadySubmitted = (0, history_1.submittedSourceIds)(history, mallId), lookup = new Map(products.map(p => [p.key, p]));
    if (new Set(keys).size !== keys.length)
        throw new errors_1.AppError('SELECTION_DUPLICATE', 'Source selection contains duplicates.');
    const selected = keys.map(k => lookup.get(k));
    if (selected.some(p => !p))
        throw new errors_1.AppError('SOURCE_MISSING', 'Some selected products no longer exist in the database.');
    const chosen = (0, models_1.validateSelectionOrder)(selected);
    if (new Set(chosen.map(p => p.sourceGoodsId)).size !== chosen.length)
        throw new errors_1.AppError('SOURCE_DUPLICATE_GOODS_ID', 'Only one product record per Source Goods ID can be submitted to this Seller Mall.');
    for (const p of chosen) {
        if (alreadySubmitted.has(p.sourceGoodsId))
            throw new errors_1.AppError('SOURCE_ALREADY_USED', `Goods ID ${p.sourceGoodsId} has already been submitted to Seller Mall ${mallId}.`);
        if (!p.imageUrl)
            throw new errors_1.AppError('IMAGE_MISSING', `No valid Main image URL: ${p.title.slice(0, 75)}`);
        if (p.title.length > 500)
            throw new errors_1.AppError('TITLE_TOO_LONG', 'Source title exceeds the Seller editor length limit.');
    }
    const snap = await getTargetSnapshot();
    if (!snap?.complete || snap.windowId !== windowId || snap.sellerMallId !== mallId)
        throw new errors_1.AppError('SELLER_SCAN_REQUIRED', 'Read all Seller Incomplete pages for the selected Seller Mall ID before starting.');
    if (Date.now() - Date.parse(snap.capturedAt) > 30 * 60_000)
        throw new errors_1.AppError('SELLER_SCAN_STALE', 'Seller target snapshot is over 30 minutes old. Scan again before starting.');
    if (!snap.targets.length)
        throw new errors_1.AppError('NO_ELIGIBLE_TARGETS', snap.view === 'Inactive' ? 'No Inactive Seller target rows were found.' : 'No Seller rows have Product to be completed and a verified green Base price or valid Edit action.');
    const batchId = uuid();
    const items = chosen.map((p, index) => ({ goodsId: '', sourceKey: p.key, sourceOrder: index, productName: p.title, imageSource: 'URL', images: [p.imageUrl] }));
    await engine.command({ type: 'LOAD_BATCH', batchId, sellerMallId: mallId, targetView: snap.view ?? 'Incomplete', items, targets: snap.targets });
    await (0, indexed_db_1.addBatch)({ id: batchId, createdAt: new Date().toISOString(), sellerMallId: mallId, sourceKeys: chosen.map(p => p.key), sellerTargetCount: snap.targets.length, status: 'created' });
    const state = await engine.command({ type: 'START', windowId });
    return { ok: true, state, note: `Started ${chosen.length} selected sources for Seller Mall ${mallId} with ${snap.targets.length} eligible targets.` };
}
async function removeLibraryProducts(rawKeys) {
    const keys = (0, deletion_1.validLibraryDeleteKeys)(rawKeys);
    const [state, scan] = await Promise.all([engine.snapshot(), getScanStatus()]);
    (0, deletion_1.assertLibraryDeleteAvailable)(state.status, scan.status);
    // Persist old receipts before their source records are removed from the Library.
    await reconcileProductReceipts();
    const deletedCount = await (0, indexed_db_1.deleteLibraryProducts)(keys);
    return { ok: true, deletedCount, note: `Deleted ${deletedCount} research product(s) from Product Library. Confirmed Seller listing history remains intact.` };
}
async function route(command) {
    if (['SELLER_OP_SCAN', 'SCAN_SELLER', 'CREATE_AND_START', 'RESUME', 'RETRY', 'CHECK_RESULT'].includes(command.type))
        await priceUpdates.assertOtherOperationAllowed();
    switch (command.type) {
        case 'PRICE_UPDATE_STATE': return { ok: true, priceUpdate: await priceUpdates.engine.snapshot() };
        case 'PRICE_UPDATE_START': return { ok: true, priceUpdate: await priceUpdates.start(command.planId, command.itemIds) };
        case 'PRICE_UPDATE_PAUSE': return { ok: true, priceUpdate: await priceUpdates.engine.pause() };
        case 'PRICE_UPDATE_RESUME': return { ok: true, priceUpdate: await priceUpdates.engine.resume() };
        case 'PRICE_UPDATE_RETRY': return { ok: true, priceUpdate: await priceUpdates.engine.retry() };
        case 'PRICE_UPDATE_CHECK': return { ok: true, priceUpdate: await priceUpdates.engine.checkResult() };
        case 'PRICE_UPDATE_RESET': return { ok: true, priceUpdate: await priceUpdates.engine.reset() };
        case 'OVERVIEW': return overview(command.sellerMallId);
        case 'SHOP_TABS': return shopTabs();
        case 'SELLER_OP_TABS': {
            const found = await (0, seller_mall_sync_1.sellerTabsWithLiveMall)();
            return { ok: true, sellerTabs: found.tabs };
        }
        case 'SELLER_OP_SCAN': {
            const state = await engine.snapshot();
            if (['Running', 'Pausing'].includes(state.status))
                throw new errors_1.AppError('LISTING_RUN_ACTIVE', 'Pause the Initial Listing Queue before scanning Seller Operations in a Seller tab.');
            // Confirmed receipt mapping is required for Price Update. Reject removed
            // operations before scanning so stale clients cannot invoke them.
            if (command.operation !== 'price')
                throw new errors_1.AppError('SELLER_OPERATION_INVALID', 'Only Base Price Update is supported.');
            await reconcileProductReceipts();
            // A closed Products tab is replaceable. Restart the read from page 1
            // on another tab with a verified identical Mall; NEVER merge partial rows.
            let active = { ...command };
            let snapshot;
            for (let attempt = 0; attempt < 2; attempt++) {
                try {
                    const linked = await (0, seller_mall_sync_1.requireSellerShopTab)(active);
                    const verifyShop = () => (0, seller_mall_sync_1.requireSellerShopTab)({ tabId: active.tabId, windowId: active.windowId, sellerMallId: linked.sellerMallId }).then(() => undefined);
                    snapshot = await (0, seller_operations_1.readSellerOperations)({ ...active, sellerMallId: linked.sellerMallId }, verifyShop);
                    await verifyShop(); // never return rows from a switched Mall
                    break;
                }
                catch (error) {
                    if (attempt !== 0 || !await (0, seller_mall_sync_1.sellerTabIsClosed)(active.tabId))
                        throw error;
                    const next = await (0, seller_mall_sync_1.replacementSellerTab)({ sellerMallId: command.sellerMallId, excludeTabId: active.tabId });
                    if (!next)
                        throw new errors_1.AppError('SELLER_TAB_CLOSED', 'Tab Seller đang quét đã đóng; không tìm thấy tab khác thuộc cùng Mall ID. Không lưu dữ liệu chưa đủ.');
                    active = { ...active, tabId: next.tabId, windowId: next.windowId };
                }
            }
            if (!snapshot)
                throw new errors_1.AppError('SELLER_READ_INVALID', 'Không nhận được danh sách Seller hợp lệ.');
            return { ok: true, sellerOperations: snapshot, priceUpdate: await priceUpdates.prepare(snapshot) };
        }
        case 'SCAN_SHOP': return scanShop(command.tabId);
        case 'STOP_SCAN': return stopScan(command.tabId);
        case 'SCAN_SELLER': {
            if (command.tabId === undefined)
                throw new errors_1.AppError('SELLER_TAB_REQUIRED', 'Choose a Seller Products tab with a detected Mall ID before scanning Initial Listing targets.');
            let tabId = command.tabId;
            // When a tab closes DURING an Incomplete scan, retry a full scan from
            // page one on a verified same-Mall tab; never merge partial target rows.
            for (let attempt = 0; attempt < 2; attempt++) {
                try {
                    if (await (0, seller_mall_sync_1.sellerTabIsClosed)(tabId))
                        throw new errors_1.AppError('SELLER_TAB_CLOSED', 'Tab Seller đang quét đã đóng.');
                    const link = await (0, seller_mall_sync_1.requireSellerShopTab)({ tabId, windowId: command.windowId, sellerMallId: command.sellerMallId });
                    return await scanSeller(command.windowId, link.sellerMallId, tabId, command.view ?? 'Incomplete');
                }
                catch (error) {
                    if (attempt !== 0 || !await (0, seller_mall_sync_1.sellerTabIsClosed)(tabId))
                        throw error;
                    const alternate = await (0, seller_mall_sync_1.replacementSellerTab)({ sellerMallId: command.sellerMallId, excludeTabId: tabId, windowId: command.windowId });
                    if (!alternate)
                        throw new errors_1.AppError('SELLER_TAB_CLOSED', 'Tab Seller đã đóng, không có tab dự phòng cùng Mall ID trong cửa sổ. Không lưu kết quả quét thiếu.');
                    tabId = alternate.tabId;
                }
            }
            throw new errors_1.AppError('SELLER_SCAN_FAILED', 'Không thể quét Seller từ các tab cùng shop.');
        }
        case 'CREATE_AND_START': {
            const target = await getTargetSnapshot();
            if (!target?.tabId)
                throw new errors_1.AppError('SELLER_SCAN_REQUIRED', 'Read Seller Incomplete from the current Seller Shop Tab first.');
            const anchor = await recoverTargetAnchor(target, command.sellerMallId, target.windowId);
            if (anchor.windowId !== command.windowId)
                throw new errors_1.AppError('BATCH_MALL_LOCKED', 'Cửa sổ Seller hiện tại khác cửa sổ đã quét.');
            return createAndStart(command.sourceKeys, command.windowId, command.sellerMallId);
        }
        case 'PAUSE':
        case 'RESET_QUEUE': return { ok: true, state: await engine.command({ type: command.type }) };
        case 'RESUME':
        case 'RETRY':
        case 'CHECK_RESULT': {
            const state = await engine.snapshot();
            if (!state.sellerMallId || state.windowId === undefined)
                throw new errors_1.AppError('BATCH_MALL_MISSING', 'The existing batch has no valid Seller Mall context.');
            const target = await getTargetSnapshot();
            if (!target?.tabId || target.sellerMallId !== state.sellerMallId || target.windowId !== state.windowId)
                throw new errors_1.AppError('BATCH_MALL_LOCKED', 'Saved target snapshot does not match the current batch Mall. No command was executed.');
            await recoverTargetAnchor(target, state.sellerMallId, state.windowId);
            return { ok: true, state: await engine.command({ type: command.type }) };
        }
        case 'SET_TIMING': return { ok: true, state: await engine.command({ type: 'SET_TIMING', timing: command.timing }) };
        case 'DELETE_LIBRARY_PRODUCTS': return removeLibraryProducts(command.sourceKeys);
        case 'SET_SUGGESTED_BASE':
            await (0, indexed_db_1.saveSuggestedBaseOverride)(command.sourceKey, command.basePrice);
            return { ok: true, note: 'Suggested Base saved.' };
        case 'SAVE_IMAGE_SELECTION':
            await (0, indexed_db_1.saveImageSelection)(command.sourceKey, command.includedUrls, command.mainUrl);
            return { ok: true, note: 'Đã lưu lựa chọn ảnh.' };
        case 'EXPORT_BACKUP': {
            const backup = JSON.parse(await (0, indexed_db_1.exportBackup)());
            backup.priceUpdate = await priceUpdates.engine.snapshot();
            return { ok: true, backup: JSON.stringify(backup, null, 2) };
        }
        case 'EXPORT_LOG': return { ok: true, log: (0, log_1.exportLog)(await engine.snapshot()) };
        default: throw new errors_1.AppError('UNKNOWN_COMMAND', 'Dashboard command is not supported.');
    }
}
async function handleScanResult(payload, sender, tabId) {
    const scan = await getScanStatus();
    if (scan.status !== 'running' || scan.tabId !== tabId)
        throw new errors_1.AppError('SCAN_NOT_REQUESTED', 'A scan was not started from this Dashboard.');
    const { session, products } = (0, models_1.normalizeScan)(payload, sender.tab?.url ?? '');
    if (session.scanMode !== 'All items')
        throw new errors_1.AppError('SCAN_MODE_MISMATCH', 'Only the All items scanner may save research results.');
    await (0, indexed_db_1.saveScan)(session, products);
    const pricedCount = products.filter(p => typeof p.price === 'number' && Number.isFinite(p.price)).length;
    const priceIncomplete = pricedCount < products.length;
    const priceInfo = `Giá đối thủ: ${pricedCount}/${products.length} sản phẩm`;
    const priceWarning = priceIncomplete ? ' · Một số giá chưa đọc được từ Temu; kiểm tra trang shop và quét lại nếu cần.' : '';
    const message = session.complete === false
        ? `Quét chưa đầy đủ: lưu ${products.length} sản phẩm. ${session.warning} · ${priceInfo}${priceWarning}`
        : `Đã lưu ${products.length} sản phẩm (${session.productsWithSold} có lượt bán). ${priceInfo}${priceWarning}`;
    await setScanStatus({ status: session.complete === false ? 'partial' : 'success', tabId, message, count: products.length, seeMoreClicks: session.seeMoreClicks });
    await chrome.tabs.sendMessage(tabId, { type: 'TEMU_SAVE_STATUS', ok: true, partial: session.complete === false, priceIncomplete, message }).catch(() => undefined);
    return { ok: true, count: products.length, complete: session.complete !== false };
}
async function handleScanError(reason, tabId) {
    const scan = await getScanStatus();
    if (scan.status === 'running' && scan.tabId === tabId)
        await setScanStatus({ ...scan, status: 'error', message: reason.slice(0, 500) });
    return { ok: true };
}
async function handleScanProgress(tabId, count, clicks) {
    const scan = await getScanStatus();
    if (scan.status !== 'running' || scan.tabId !== tabId)
        return { ok: false };
    const items = Math.max(0, Math.min(15_000, Number(count) || 0));
    const seeMoreClicks = Math.max(0, Math.min(1000, Number(clicks) || 0));
    await setScanStatus({ ...scan, lastProgressAt: new Date().toISOString(), count: items, seeMoreClicks,
        message: `All Items: ${items} items read · See more ${seeMoreClicks} times. Scan continues...` });
    return { ok: true };
}
/** Only detail tabs show Get Product; elsewhere the original icon still opens Dashboard. */
async function syncCapturePopup(tabId, url) {
    try {
        await chrome.action.setPopup({ tabId, popup: url && (0, model_1.isTemuDetailPage)(url) ? 'product-capture.html' : '' });
    }
    catch { /* The tab may have closed during navigation. */ }
}
chrome.tabs.onActivated.addListener(({ tabId }) => { void chrome.tabs.get(tabId).then(tab => syncCapturePopup(tabId, tab.url), () => undefined); });
chrome.tabs.onUpdated.addListener((tabId, changes, tab) => {
    if (changes.url !== undefined || changes.status === 'complete')
        void syncCapturePopup(tabId, tab.url);
});
chrome.runtime.onStartup.addListener(() => { void chrome.tabs.query({}).then(tabs => Promise.all(tabs.filter(t => t.id !== undefined).map(t => syncCapturePopup(t.id, t.url))), () => undefined); });
void chrome.tabs.query({}).then(tabs => Promise.all(tabs.filter(t => t.id !== undefined).map(t => syncCapturePopup(t.id, t.url))), () => undefined);
chrome.action.onClicked.addListener(() => {
    void (async () => {
        const url = chrome.runtime.getURL('dashboard.html');
        const existing = await chrome.tabs.query({ url });
        const tab = existing.find(t => t.id !== undefined);
        if (tab?.id !== undefined) {
            await chrome.tabs.update(tab.id, { active: true });
            if (tab.windowId !== undefined)
                await chrome.windows.update(tab.windowId, { focused: true });
        }
        else
            await chrome.tabs.create({ url, active: true });
    })().catch(() => undefined);
});
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || typeof message !== 'object' || sender.id !== chrome.runtime.id || !('channel' in message) && !('type' in message))
        return false;
    if (message.channel === 'top-sales-manager/product-capture') {
        if (sender.url !== chrome.runtime.getURL('product-capture.html'))
            return false;
        const data = message;
        if (data.type !== 'SAVE_CAPTURE' || !Number.isSafeInteger(data.tabId) || !data.fields)
            return false;
        void serialize(async () => {
            const tab = await chrome.tabs.get(data.tabId);
            if (!tab.url || !(0, model_1.isTemuDetailPage)(tab.url))
                throw new errors_1.AppError('CAPTURE_TAB_INVALID', 'Tab sản phẩm không còn mở trên Temu.');
            const product = (0, model_1.normalizeProductCapture)(data.fields, tab.url);
            const result = await (0, indexed_db_1.saveCapturedProduct)(product);
            return { ok: true, result };
        }).then(sendResponse, error => sendResponse({ ok: false, error: (0, errors_1.toIssue)(error) }));
        return true;
    }
    if (message.channel === 'top-sales-manager/dashboard') {
        if (sender.url !== chrome.runtime.getURL('dashboard.html') || !sender.tab)
            return false;
        const request = message;
        const valid = ['PRICE_UPDATE_STATE', 'PRICE_UPDATE_START', 'PRICE_UPDATE_PAUSE', 'PRICE_UPDATE_RESUME', 'PRICE_UPDATE_RETRY', 'PRICE_UPDATE_CHECK', 'PRICE_UPDATE_RESET', 'OVERVIEW', 'SHOP_TABS', 'SELLER_OP_TABS', 'SELLER_OP_SCAN', 'SCAN_SHOP', 'STOP_SCAN', 'SCAN_SELLER', 'CREATE_AND_START', 'PAUSE', 'RESUME', 'RETRY', 'CHECK_RESULT', 'RESET_QUEUE', 'SET_TIMING', 'EXPORT_BACKUP', 'EXPORT_LOG', 'SET_SUGGESTED_BASE', 'SAVE_IMAGE_SELECTION', 'DELETE_LIBRARY_PRODUCTS'];
        if (!request.command || !valid.includes(request.command.type))
            return false;
        void serialize(() => route(request.command)).then(sendResponse, error => sendResponse({ ok: false, error: (0, errors_1.toIssue)(error) }));
        return true;
    }
    if (message.channel === 'top-sales-manager/evidence' && sender.tab?.id !== undefined && sender.tab.url?.startsWith('https://seller.temu.com/')) {
        const request = message;
        if (!request.evidence || typeof request.runId !== 'string' || typeof request.goodsId !== 'string')
            return false;
        void engine.acceptEvidence(sender.tab.id, request.runId, request.goodsId, request.evidence).then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
        return true;
    }
    const type = message.type, tabId = sender.tab?.id;
    if (type === 'TEMU_SCAN_STARTED' && tabId !== undefined) {
        sendResponse({ ok: true });
        return false;
    }
    if (type === 'TEMU_SCAN_CONFIG' && tabId !== undefined && (0, models_1.isTemuShopUrl)(sender.tab?.url ?? '')) {
        void getScanStatus().then(scan => sendResponse(scan.status === 'running' && scan.tabId === tabId ? { ok: true } : { ok: false }), () => sendResponse({ ok: false }));
        return true;
    }
    if (type === 'TEMU_SCAN_PROGRESS' && tabId !== undefined && (0, models_1.isTemuShopUrl)(sender.tab?.url ?? '')) {
        const m = message;
        void serialize(() => handleScanProgress(tabId, m.count, m.seeMoreClicks)).then(sendResponse, () => sendResponse({ ok: false }));
        return true;
    }
    if (type === 'TEMU_SCAN_ERROR' && tabId !== undefined) {
        const reason = String(message.error ?? 'Unknown scan failure');
        void serialize(() => handleScanError(reason, tabId)).then(sendResponse, () => sendResponse({ ok: false }));
        return true;
    }
    if (type === 'TEMU_SCAN_RESULT' && tabId !== undefined) {
        void serialize(() => handleScanResult(message.payload, sender, tabId)).then(sendResponse, async (error) => {
            const issue = (0, errors_1.toIssue)(error);
            const detail = issue.detail ? ` · ${issue.detail}` : '';
            const reason = `${issue.code}: ${issue.message}${detail}`.slice(0, 550);
            // A second storage error must not hide the ORIGINAL scan-save error or
            // leave the collector stuck waiting for its Save Status acknowledgement.
            try {
                await setScanStatus({ status: 'error', tabId, message: reason });
            }
            catch { /* Surface original error anyway. */ }
            await chrome.tabs.sendMessage(tabId, { type: 'TEMU_SAVE_STATUS', ok: false, message: reason }).catch(() => undefined);
            sendResponse({ ok: false, error: issue });
        });
        return true;
    }
    return false;
});
chrome.tabs.onRemoved.addListener(tabId => {
    void engine.onTabRemoved(tabId);
    // A closed competitor tab cannot finish the current research scan.
    void serialize(async () => {
        const scan = await getScanStatus();
        if (scan.status === 'running' && scan.tabId === tabId)
            await setScanStatus({ ...scan, status: 'error', message: 'Competitor tab closed while scanning. Open the shop and scan again.' });
    });
});

},
1:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.hasReviewBlockedReason = void 0;
exports.inactiveEditTarget = inactiveEditTarget;
exports.eligibleInactiveEditTargets = eligibleInactiveEditTargets;
const inactive_restrictions_1 = require("./inactive-restrictions");
// Kept as a public re-export for existing reader/tests; the implementation is
// shared with the price-update queue via inactive-restrictions.ts.
var inactive_restrictions_2 = require("./inactive-restrictions");
Object.defineProperty(exports, "hasReviewBlockedReason", { enumerable: true, get: function () { return inactive_restrictions_2.hasReviewBlockedReason; } });
/** Adapt verified Inactive Seller metadata into the existing Product Edit queue. */
function inactiveEditTarget(row, index) {
    const restriction = (0, inactive_restrictions_1.inactiveRowRestriction)(row);
    return { goodsId: row.goodsId, orderIndex: index, eligible: !restriction,
        statusText: restriction?.code === 'review-blocked' ? 'Review blocked reason'
            : restriction?.code === 'price-suggestion-apply' ? 'Base price suggestion: Apply'
                : restriction?.code === 'not-checked' ? 'Base Price Apply check missing' : 'Inactive',
        approvedBasePrice: false, inactiveReviewChecked: true, inactivePriceOfferBlocked: row.priceOfferApply,
        page: row.page, productTitle: row.productTitle, skuIds: row.skuIds,
        category: row.category, basePrice: row.basePrice, quantity: row.quantity };
}
/** Never queue a Goods ID whose ANY SKU is blocked, including later pages. */
function eligibleInactiveEditTargets(rows) {
    const restrictions = (0, inactive_restrictions_1.inactiveRestrictionsByGoodsId)(rows.map(row => ({
        goodsId: row.goodsId, substatus: row.statusText, priceOfferApply: row.inactivePriceOfferBlocked
    })));
    const blocked = new Set(rows.filter(row => !row.eligible || row.inactiveReviewChecked !== true)
        .map(row => row.goodsId));
    for (const id of restrictions.keys())
        blocked.add(id);
    const seen = new Set();
    return rows.filter(row => {
        if (blocked.has(row.goodsId) || seen.has(row.goodsId))
            return false;
        seen.add(row.goodsId);
        return true;
    });
}

},
2:function(require,module,exports){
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
3:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.QueueEngine = void 0;
const errors_1 = require("../shared/errors");
const state_1 = require("../data/state");
const timing_1 = require("../shared/timing");
const policy_1 = require("./policy");
const paths_1 = require("../shared/paths");
const config_1 = require("../shared/config");
const history_1 = require("../listings/history");
const PACED_STEPS = new Set(['description', 'image', 'details', 'variations', 'offer', 'safety', 'submit']);
/** Durable, one-item-at-a-time coordinator. UI state is never the source of truth. */
class QueueEngine {
    deps;
    state;
    ready;
    writes = Promise.resolve();
    commands = Promise.resolve();
    pumping = false;
    loading = false;
    pumpTask = Promise.resolve();
    images = new Map();
    constructor(deps) {
        this.deps = deps;
        this.ready = this.initialize();
    }
    async initialize() {
        const loaded = await this.deps.read();
        this.state = (0, state_1.normalizeState)(loaded);
        let changed = JSON.stringify(loaded) !== JSON.stringify(this.state);
        if (this.state.status === 'Running' || this.state.status === 'Pausing') {
            const interrupted = this.state.inFlight;
            this.state.status = 'Paused';
            this.state.pauseRequested = false;
            const item = this.state.items.find(row => row.key === this.state.currentItemKey);
            if (item && item.status !== 'Success') {
                item.step = (0, policy_1.recoveryStep)(item);
                item.status = interrupted ? 'Error' : 'Paused';
                if (interrupted)
                    item.error = {
                        code: item.submitAttempted && !item.submitConfirmed ? 'SUBMIT_RESULT_UNKNOWN' : 'RUN_INTERRUPTED',
                        message: item.submitAttempted && !item.submitConfirmed
                            ? 'The previous submission was interrupted. Check its result; Submit will not be repeated.'
                            : 'Execution was interrupted. Review the open product tab, then retry from the saved step.',
                        step: item.step, retryable: true
                    };
            }
            this.state.inFlight = undefined;
            this.freezeWait(this.state);
            this.state.notice = 'Previous run paused after background restart. Review the saved step before continuing.';
            this.state.revision++;
            this.state.updatedAt = this.iso();
            changed = true;
        }
        if (changed)
            await this.deps.write(this.state);
    }
    iso() { return new Date(this.deps.now()).toISOString(); }
    commit(mutate) {
        const operation = this.writes.catch(() => undefined).then(async () => {
            const draft = structuredClone(this.state);
            mutate(draft);
            draft.revision++;
            draft.updatedAt = this.iso();
            await this.deps.write(draft);
            this.state = draft;
            return structuredClone(draft);
        });
        this.writes = operation;
        return operation;
    }
    async snapshot() { await this.ready; await this.writes.catch(() => undefined); return structuredClone(this.state); }
    async settled() { await this.pumpTask; await this.writes; }
    row(state = this.state) { return state.items.find(item => item.key === state.currentItemKey); }
    owner(item) {
        if (!this.state.runId || this.state.windowId === undefined)
            throw new errors_1.AppError('RUN_STATE_INVALID', 'The saved run is incomplete. Reload the dashboard.');
        return { runId: this.state.runId, itemKey: item.key, goodsId: item.goodsId, windowId: this.state.windowId };
    }
    command(command) {
        if (command.type === 'GET_STATE' || command.type === 'EXPORT_LOG')
            return this.executeCommand(command);
        const operation = this.commands.catch(() => undefined).then(() => this.executeCommand(command));
        this.commands = operation;
        return operation;
    }
    async executeCommand(command) {
        await this.ready;
        if (command.type === 'GET_STATE' || command.type === 'EXPORT_LOG')
            return this.snapshot();
        if (command.type === 'LOAD_BATCH') {
            if (this.pumping || this.state.status === 'Running' || this.state.status === 'Pausing')
                throw new errors_1.AppError('RUN_ACTIVE', 'Pause and settle the active run before creating another batch.');
            const blocked = (0, policy_1.resetQueueIssue)(this.state);
            if (blocked)
                throw new errors_1.AppError(blocked.code, blocked.message, blocked.detail, blocked.retryable);
            if (!command.items.length || !command.targets.length)
                throw new errors_1.AppError('BATCH_EMPTY', 'Select products and scan Seller targets before running.');
            const sourceKeys = new Set();
            for (const source of command.items) {
                if (!source.sourceKey || sourceKeys.has(source.sourceKey) || source.goodsId || !source.productName.trim() || !source.images[0])
                    throw new errors_1.AppError('BATCH_SOURCE_INVALID', 'The selected product list contains an invalid or duplicate source.');
                sourceKeys.add(source.sourceKey);
            }
            await this.commit(draft => {
                draft.targetView = command.targetView === 'Inactive' ? 'Inactive' : 'Incomplete';
                draft.batchId = command.batchId;
                draft.sellerMallId = (0, history_1.requireSellerMallId)(command.sellerMallId ?? config_1.DEFAULT_SELLER_MALL_ID);
                draft.items = command.items.map((source, index) => ({
                    ...source, key: `source:${source.sourceKey}:${command.batchId}`, sourceOrder: index, status: 'Pending',
                    step: 'preflight', submitAttempted: false, submitConfirmed: false
                }));
                draft.targets = command.targets.map(t => ({ ...t }));
                draft.targetCursor = 0;
                draft.skippedTargets = [];
                draft.status = 'Ready';
                draft.runId = undefined;
                draft.windowId = undefined;
                draft.anchorTabId = undefined;
                draft.currentItemKey = undefined;
                draft.inFlight = undefined;
                draft.pauseRequested = false;
                draft.runItemKeys = [];
                draft.waiting = undefined;
                draft.issue = undefined;
                draft.notice = `Saved ${command.items.length} selected products and ${command.targets.length} Seller target rows.`;
            });
            this.images.clear();
        }
        else if (command.type === 'RESET_QUEUE') {
            if (this.pumping || this.loading)
                throw new errors_1.AppError('RUN_ACTIVE', 'Wait for the current operation to finish before Reset.');
            const blocked = (0, policy_1.resetQueueIssue)(this.state);
            if (blocked)
                throw blocked;
            await this.commit(draft => {
                // Keep verified Submit receipts even after clearing the visible queue.
                draft.completionHistory = (0, state_1.normalizeState)(draft).completionHistory;
                draft.items = [];
                draft.targets = [];
                draft.targetCursor = 0;
                draft.skippedTargets = [];
                draft.batchId = undefined;
                draft.sellerMallId = undefined;
                draft.status = 'Idle';
                draft.runId = undefined;
                draft.windowId = undefined;
                draft.anchorTabId = undefined;
                draft.currentItemKey = undefined;
                draft.runItemKeys = [];
                draft.inFlight = undefined;
                draft.pauseRequested = false;
                draft.waiting = undefined;
                draft.issue = undefined;
                if (draft.timingPreset === 'legacy-default') {
                    // Legacy 5s/10s must not be altered while a real batch exists; after
                    // Reset the empty queue adopts the new 3s/5s default.
                    draft.timing = { stepDelayMs: 3_000, itemDelayMs: 5_000 };
                    draft.timingPreset = 'default-3-5';
                }
                draft.notice = 'Queue cleared; completed Seller receipts and saved research products are retained.';
            });
            this.images.clear();
        }
        else if (command.type === 'ADD_TARGETS') {
            if (this.pumping || !['Ready', 'Paused'].includes(this.state.status))
                throw new errors_1.AppError('TARGET_REFRESH_BUSY', 'Pause before updating Seller target rows.');
            const existing = new Set(this.state.targets.map(row => row.goodsId));
            const additional = command.targets.filter(row => !existing.has(row.goodsId));
            await this.commit(draft => { draft.targets.push(...additional); draft.notice = `Added ${additional.length} new Seller target rows.`; });
        }
        else if (command.type === 'SET_TIMING') {
            if (this.pumping || this.state.status === 'Running' || this.state.status === 'Pausing')
                throw new errors_1.AppError('RUN_ACTIVE', 'Pause the run before changing delays.');
            const timing = (0, timing_1.validateTiming)(command.timing);
            await this.commit(draft => { draft.timing = timing; draft.timingPreset = 'custom'; });
        }
        else if (command.type === 'START') {
            if (this.loading || this.pumping)
                throw new errors_1.AppError('RUN_ACTIVE', 'Another operation is still finishing.');
            (0, policy_1.assertStartable)(this.state);
            if (!Number.isInteger(command.windowId) || command.windowId < 0)
                throw new errors_1.AppError('WINDOW_REQUIRED', 'Open the panel in a Chrome window.');
            const chosen = (0, policy_1.choosePendingItems)(this.state), first = chosen[0];
            if (!first)
                throw new errors_1.AppError('NO_PENDING_ITEMS', 'No pending items are available.');
            await this.commit(draft => {
                draft.runId = this.deps.uuid();
                draft.windowId = command.windowId;
                draft.anchorTabId = undefined;
                draft.currentItemKey = first.key;
                draft.runItemKeys = chosen.map(item => item.key);
                draft.status = 'Running';
                draft.pauseRequested = false;
                draft.inFlight = undefined;
                draft.issue = undefined;
                draft.notice = undefined;
                draft.waiting = undefined;
                const item = draft.items.find(row => row.key === first.key);
                item.status = 'Running';
                item.error = undefined;
                item.step = 'preflight';
            });
            this.kick();
        }
        else if (command.type === 'CHECK_RESULT') {
            if (this.loading || this.pumping)
                throw new errors_1.AppError('RUN_ACTIVE', 'Finish the active step before checking its result.');
            const item = this.row();
            if (this.state.status !== 'Paused' || !item || !item.submitAttempted || item.submitConfirmed)
                throw new errors_1.AppError('CHECK_RESULT_NOT_AVAILABLE', 'Check result is only for a paused Submit with an unverified result.');
            // Explicit user-initiated recovery only: an old, uncertain Submit may
            // need a read-only Seller lookup. Normal batch progression never does.
            try {
                await this.confirmSubmission(item, this.owner(item), `check-result:${this.deps.uuid()}`, 30_000, true);
            }
            catch (error) {
                if ((0, errors_1.toIssue)(error).code !== 'SUBMIT_RESULT_UNKNOWN')
                    throw error;
                await this.commit(draft => { draft.notice = `Goods ID ${item.goodsId} is still unverified. No additional Submit was attempted. Inspect Seller status manually or use Check result again.`; });
                return this.snapshot();
            }
            await this.commit(draft => {
                const current = this.row(draft);
                if (!current.submitConfirmed)
                    throw new errors_1.AppError('SUBMIT_RESULT_UNKNOWN', 'Verification returned without acceptable evidence.');
                current.status = 'Paused';
                current.step = 'close';
                current.error = undefined;
                draft.notice = `Goods ID ${current.goodsId} has matching submission evidence. Use Resume to safely finish this item; Submit will not be repeated.`;
            });
        }
        else if (command.type === 'PAUSE') {
            if (this.state.status === 'Running')
                await this.commit(draft => { if (draft.status === 'Running') {
                    draft.pauseRequested = true;
                    draft.status = 'Pausing';
                    this.freezeWait(draft);
                } });
        }
        else if (command.type === 'RESUME' || command.type === 'RETRY') {
            if (this.pumping || this.loading)
                throw new errors_1.AppError('RUN_ACTIVE', 'The current operation is still settling.');
            const item = this.row();
            if (this.state.status !== 'Paused' || !item || !this.state.runId)
                throw new errors_1.AppError('NOT_RESUMABLE', 'Resume requires an interrupted batch with a saved active source.');
            if (command.type === 'RESUME' && item.status === 'Error')
                throw new errors_1.AppError('RETRY_REQUIRED', 'Resolve the item error, then use Retry item.');
            if (command.type === 'RETRY' && item.status !== 'Error')
                throw new errors_1.AppError('RESUME_REQUIRED', 'Use Resume for a manually paused item.');
            if (command.type === 'RETRY' && item.submitAttempted && !item.submitConfirmed)
                throw new errors_1.AppError('CHECK_RESULT_REQUIRED', 'Submit is unverified. Use Check result (read-only), not Retry; the product must not be submitted twice.');
            let step = command.type === 'RETRY' ? (0, policy_1.retryStepForIssue)(item) : (0, policy_1.recoveryStep)(item);
            let clearWorkTab = false;
            if (!item.submitAttempted && !item.submitConfirmed && item.workingTabId !== undefined && !await this.deps.workTabExists(item.workingTabId, item.goodsId, true)) {
                step = 'preflight';
                // An owned tab redirected to Products can be cleaned up after fresh
                // proof. A gone/untrusted ID is never reused to reopen an editor.
                clearWorkTab = !await this.deps.workTabExists(item.workingTabId, item.goodsId);
            }
            await this.commit(draft => {
                const current = this.row(draft);
                current.step = step;
                current.status = 'Running';
                current.error = undefined;
                if (clearWorkTab)
                    current.workingTabId = undefined;
                if (draft.waiting?.itemKey === current.key && draft.waiting.step === step) {
                    const remaining = draft.waiting.remainingMs ?? Math.max(0, Date.parse(draft.waiting.until) - this.deps.now());
                    draft.waiting.until = new Date(this.deps.now() + remaining).toISOString();
                    delete draft.waiting.remainingMs;
                }
                else
                    draft.waiting = undefined;
                draft.status = 'Running';
                draft.pauseRequested = false;
                draft.inFlight = undefined;
                draft.issue = undefined;
                draft.notice = undefined;
            });
            this.kick();
        }
        return this.snapshot();
    }
    kick() {
        if (this.pumping)
            return;
        this.pumping = true;
        this.pumpTask = this.deps.lease(() => this.loop()).catch(async (error) => {
            const item = this.row();
            if (item)
                await this.fail(item.key, error, item.step);
        }).finally(() => { this.pumping = false; });
    }
    async fail(key, error, step) {
        await this.commit(draft => {
            const item = draft.items.find(row => row.key === key);
            if (!item || item.status === 'Success')
                return;
            const issue = (0, errors_1.toIssue)(error, step);
            item.status = issue.code === 'TARGETS_EXHAUSTED' ? 'Paused' : 'Error';
            item.error = issue.code === 'TARGETS_EXHAUSTED' ? undefined : issue;
            item.step = (0, policy_1.recoveryStep)(item);
            draft.status = 'Paused';
            draft.pauseRequested = false;
            draft.inFlight = undefined;
            this.freezeWait(draft);
            draft.notice = (0, errors_1.toIssue)(error).code === 'TARGETS_EXHAUSTED' ? 'Seller targets exhausted. Unused source products are preserved; scan additional Seller rows to resume.' : 'Queue paused. Resolve the error shown under the item before continuing.';
        });
    }
    freezeWait(draft) {
        const wait = draft.waiting, current = this.row(draft);
        if (!wait)
            return;
        if (!current || wait.itemKey !== current.key || wait.step !== current.step) {
            draft.waiting = undefined;
            return;
        }
        if (wait.remainingMs === undefined)
            wait.remainingMs = Math.max(0, Date.parse(wait.until) - this.deps.now());
    }
    pauseCheckpoint(draft) {
        this.freezeWait(draft);
        this.row(draft).status = 'Paused';
        draft.status = 'Paused';
        draft.pauseRequested = false;
        draft.inFlight = undefined;
    }
    scheduleWait(draft, item, reason) {
        const duration = reason === 'item' ? draft.timing.itemDelayMs : draft.timing.stepDelayMs;
        draft.waiting = { itemKey: item.key, step: item.step, reason, until: new Date(this.deps.now() + duration).toISOString() };
    }
    /** The deadline is persisted once. Short waits keep Pause responsive without
     * writing storage every second; the panel renders its own local countdown. */
    async waitAtCheckpoint() {
        while (this.state.waiting) {
            const item = this.row(), wait = this.state.waiting;
            if (!item || wait.itemKey !== item.key || wait.step !== item.step)
                throw new errors_1.AppError('WAIT_STATE_INVALID', 'The saved delay does not match the current item and step.');
            if (this.state.status !== 'Running' && this.state.status !== 'Pausing')
                return false;
            if ((0, policy_1.mayPauseBefore)(item.step, this.state.pauseRequested, item)) {
                await this.commit(draft => this.pauseCheckpoint(draft));
                return false;
            }
            const remaining = Date.parse(wait.until) - this.deps.now();
            if (!Number.isFinite(remaining))
                throw new errors_1.AppError('WAIT_STATE_INVALID', 'The saved delay deadline is invalid.');
            if (remaining <= 0) {
                await this.commit(draft => { draft.waiting = undefined; });
                return true;
            }
            await this.deps.delay(Math.min(250, remaining));
        }
        return true;
    }
    finishItem(draft, current) {
        // A previous, durable completion receipt may be reused, but a new record
        // must only be created after THIS extension's own Submit + confirmation.
        const previousReceipt = draft.completionHistory[current.goodsId];
        if (!previousReceipt && (!current.submitAttempted || !current.submitConfirmed)) {
            throw new errors_1.AppError('SUBMIT_NOT_CONFIRMED', 'A new Success requires Submit and confirmation in this run.');
        }
        if (!current.submitConfirmed)
            throw new errors_1.AppError('SUBMIT_NOT_CONFIRMED', 'A completed item must have confirmed submission evidence.');
        current.status = 'Success';
        current.step = 'done';
        current.completedAt = draft.completionHistory[current.goodsId]?.completedAt ?? this.iso();
        current.error = undefined;
        draft.completionHistory[current.goodsId] ??= { goodsId: current.goodsId, sourceKey: current.sourceKey, completedAt: current.completedAt, sellerMallId: draft.sellerMallId ?? config_1.DEFAULT_SELLER_MALL_ID, evidence: current.evidence, submittedTitle: current.productName };
        draft.notice = current.tabCleanup === 'kept-open' ? 'Submission confirmed. The previous tab was left open because its ownership changed; close it manually if still present.'
            : current.tabCleanup === 'already-closed' ? 'Submission confirmed. Processing tab was already closed.' : 'Submission confirmed. Processing tab closed.';
        draft.waiting = undefined;
        const next = draft.runItemKeys.map(key => draft.items.find(row => row.key === key)).find(row => row?.status === 'Pending');
        if (next) {
            if (next.submitAttempted || next.submitConfirmed)
                throw new errors_1.AppError('UNFINISHED_SUBMISSION', 'A queued item already has submission progress and cannot be opened for editing.');
            draft.currentItemKey = next.key;
            next.status = 'Running';
            next.step = 'preflight';
            next.error = undefined;
            next.workingTabId = undefined;
            this.scheduleWait(draft, next, 'item');
        }
        else {
            draft.status = 'Completed';
            draft.pauseRequested = false;
        }
    }
    async loop() {
        while (this.state.status === 'Running' || this.state.status === 'Pausing') {
            const item = this.row();
            if (!item)
                throw new errors_1.AppError('RUN_STATE_INVALID', 'Current item is missing.');
            const runId = this.state.runId;
            const receipt = this.state.completionHistory[item.goodsId];
            if (receipt && !item.submitAttempted && !item.submitConfirmed) {
                await this.commit(draft => {
                    const current = this.row(draft);
                    current.submitConfirmed = true;
                    current.evidence = receipt.evidence;
                    current.completionReason = 'already-submitted';
                    current.error = undefined;
                    draft.inFlight = undefined;
                    draft.waiting = undefined;
                    if (current.workingTabId === undefined)
                        this.finishItem(draft, current);
                    else
                        current.step = 'close';
                });
                continue;
            }
            if ((0, policy_1.mayPauseBefore)(item.step, this.state.pauseRequested, item)) {
                await this.commit(draft => this.pauseCheckpoint(draft));
                return;
            }
            if (this.state.waiting && !await this.waitAtCheckpoint())
                return;
            const step = item.step;
            // Seller products.html keeps the same URL and Tab ID after Switch stores.
            // Verify the live Mall before touching an editor or persisting Submit intent.
            try {
                if (this.deps.verifySellerMall) {
                    if (!this.state.sellerMallId || this.state.windowId === undefined)
                        throw new errors_1.AppError('SELLER_MALL_MISSING', 'The active batch has no locked Seller Mall context.');
                    await this.deps.verifySellerMall(this.state.sellerMallId, this.state.windowId);
                }
            }
            catch (error) {
                await this.fail(item.key, error, step);
                return;
            }
            const commandId = `${runId}:${item.key}:${step}:${this.deps.uuid()}`;
            const checkpoint = await this.commit(draft => {
                const current = this.row(draft);
                if ((0, policy_1.mayPauseBefore)(current.step, draft.pauseRequested, current)) {
                    this.pauseCheckpoint(draft);
                    return;
                }
                draft.inFlight = { itemKey: item.key, step, commandId, startedAt: this.iso() };
                if (step === 'submit')
                    this.row(draft).submitAttempted = true;
            });
            if (checkpoint.status === 'Paused')
                return;
            try {
                await this.executeStep(structuredClone(this.row()), commandId);
                if (this.state.runId !== runId || this.row()?.status === 'Error')
                    return;
                await this.commit(draft => {
                    const current = this.row(draft);
                    draft.inFlight = undefined;
                    current.step = (0, policy_1.nextStep)(step);
                    if (current.step === 'done') {
                        current.completionReason ??= 'submitted';
                        this.finishItem(draft, current);
                    }
                    else if (PACED_STEPS.has(current.step))
                        this.scheduleWait(draft, current, 'step');
                });
            }
            catch (error) {
                await this.fail(item.key, error, step);
                return;
            }
        }
    }
    async call(tabId, action, commandId) {
        const result = await this.deps.send(tabId, { channel: 'top-sales-manager/content', runId: this.state.runId, commandId, action });
        if (!result.ok)
            throw result.error ?? new errors_1.AppError('CONTENT_ERROR', 'The page could not complete the requested step.');
        return result;
    }
    async image(item) {
        const cacheKey = `${this.state.runId}:${item.key}`;
        let image = this.images.get(cacheKey);
        if (!image) {
            image = await this.deps.prepareImage(item);
            if (item.imageFingerprint && item.imageFingerprint !== image.sha256)
                throw new errors_1.AppError('IMAGE_CHANGED', 'The image changed after this run started. Rescan the source product before starting a new run.');
            this.images.set(cacheKey, image);
        }
        return image;
    }
    async skipTarget(goodsId, orderIndex, reason) {
        await this.commit(draft => {
            const current = this.row(draft);
            if (current.goodsId !== goodsId || current.submitAttempted || current.workingTabId !== undefined)
                throw new errors_1.AppError('TARGET_SKIP_UNSAFE', 'Cannot skip a target after its edit has started.');
            draft.skippedTargets.push({ goodsId, orderIndex, reason, skippedAt: this.iso() });
            current.goodsId = '';
            current.imageFingerprint = undefined;
            draft.notice = `Skipped Seller ${goodsId}: ${reason}. Source remains queued.`;
        });
        this.images.delete(`${this.state.runId}:${this.row().key}`);
    }
    async executeStep(item, commandId) {
        if (this.state.completionHistory[item.goodsId] && !['confirm', 'close', 'done'].includes(item.step)) {
            throw new errors_1.AppError('ITEM_ALREADY_SUBMITTED', 'This Goods ID is already in completion history. Editing and Submit are blocked.');
        }
        if (item.step === 'preflight') {
            // The complete Incomplete snapshot was captured BEFORE this batch.
            // Its Goods IDs and order are durable; do not reload/search Products
            // before opening the editor. This avoids reindexing while Temu reviews
            // earlier submissions, without weakening the editor's own ID checks.
            while (true) {
                let current = this.row();
                if (!current.goodsId) {
                    const candidate = this.state.targets[this.state.targetCursor];
                    if (!candidate)
                        throw new errors_1.AppError('TARGETS_EXHAUSTED', 'No more Seller target rows. Remaining source products were not consumed.');
                    await this.commit(draft => { this.row(draft).goodsId = candidate.goodsId; draft.targetCursor++; });
                    current = this.row();
                }
                const target = this.state.targets.find(t => t.goodsId === current.goodsId);
                if (!target)
                    throw new errors_1.AppError('TARGET_RESERVATION_MISSING', 'The current target reservation was lost.');
                // Existing checkpoints may lack either safety check; do not open
                // an Editor from a stale Inactive queue, even on Resume/Retry.
                if (this.state.targetView === 'Inactive' &&
                    (target.inactiveReviewChecked !== true || typeof target.inactivePriceOfferBlocked !== 'boolean'))
                    throw new errors_1.AppError('INACTIVE_EDIT_RESCAN_REQUIRED', 'Hàng đợi Inactive cũ chưa kiểm tra Review blocked reason hoặc giá đề xuất Apply. Hãy xóa hàng đợi cũ và quét lại Inactive trước khi chỉnh sửa.');
                if (!target.eligible || (this.state.targetView === 'Inactive' && target.inactivePriceOfferBlocked === true)
                    || (this.state.targetView !== 'Inactive' && !target.approvedBasePrice) || this.state.completionHistory[current.goodsId]) {
                    await this.skipTarget(current.goodsId, target.orderIndex, !target.eligible || (this.state.targetView === 'Inactive' && target.inactivePriceOfferBlocked === true) || (this.state.targetView !== 'Inactive' && !target.approvedBasePrice)
                        ? 'Not eligible in saved snapshot' : 'Already submitted by this extension');
                    continue;
                }
                const image = await this.image(current);
                await this.commit(draft => { this.row(draft).imageFingerprint = image.sha256; });
                return;
            }
        }
        const owner = this.owner(item);
        if (item.step === 'open') {
            if (item.submitAttempted || item.submitConfirmed || this.state.completionHistory[item.goodsId])
                throw new errors_1.AppError('ITEM_ALREADY_SUBMITTED', 'This Goods ID already has submission progress. Its edit page will not be reopened.');
            const tabId = await this.deps.openWork(owner);
            await this.commit(draft => { this.row(draft).workingTabId = tabId; });
            return;
        }
        if (item.step === 'close') {
            if (!item.submitConfirmed)
                throw new errors_1.AppError('SUBMIT_RESULT_UNKNOWN', 'The processing tab will stay open until submission is confirmed.');
            if (item.workingTabId === undefined)
                throw new errors_1.AppError('OWNED_TAB_MISSING', 'The processing tab ownership record is missing.');
            // The Products anchor is never a cleanup target, including during recovery.
            const cleanup = item.workingTabId === this.state.anchorTabId ? 'kept-open' : await this.deps.closeWork(item.workingTabId, owner);
            await this.commit(draft => { this.row(draft).tabCleanup = cleanup; });
            this.images.delete(`${owner.runId}:${item.key}`);
            return;
        }
        if (item.step === 'done')
            return;
        if (item.step === 'confirm') {
            await this.confirmSubmission(item, owner, commandId);
            return;
        }
        if (item.workingTabId === undefined)
            throw new errors_1.AppError('WORK_TAB_MISSING', 'The processing tab is missing.');
        if (item.step === 'description')
            await this.call(item.workingTabId, { type: 'DESCRIBE', goodsId: item.goodsId, productName: item.productName }, commandId);
        else if (item.step === 'image')
            await this.call(item.workingTabId, { type: 'UPLOAD_MAIN', goodsId: item.goodsId, image: await this.image(item) }, commandId);
        else if (['details', 'variations', 'offer', 'safety'].includes(item.step)) {
            const fromTab = { details: 1, variations: 2, offer: 3, safety: 4 }[item.step];
            await this.call(item.workingTabId, { type: 'ADVANCE', goodsId: item.goodsId, fromTab }, commandId);
        }
        else if (item.step === 'submit') {
            // Intent is already durable. A lost response is handled by confirmation, never another click.
            try {
                const result = await this.deps.send(item.workingTabId, { channel: 'top-sales-manager/content', runId: owner.runId, commandId, action: { type: 'SUBMIT', goodsId: item.goodsId } });
                if (!result.ok) {
                    // Only the adapter's explicit pre-click acknowledgement permits retrying Submit.
                    if (result.data?.clicked === false)
                        await this.commit(draft => { this.row(draft).submitAttempted = false; });
                    throw result.error ?? new errors_1.AppError('SUBMIT_FAILED', 'The page could not submit the product.');
                }
            }
            catch (error) {
                const issue = (0, errors_1.toIssue)(error, 'submit');
                if (!this.row()?.submitAttempted)
                    throw error;
                if (!['COMMAND_INTERRUPTED', 'PAGE_NAVIGATED', 'MESSAGE_TIMEOUT', 'WORK_TAB_CLOSED'].includes(issue.code))
                    throw error;
            }
        }
    }
    async confirmSubmission(item, owner, commandId, timeoutMs = 60_000, allowManualProductsLookup = false) {
        if (!item.submitAttempted)
            throw new errors_1.AppError('SUBMIT_NOT_ATTEMPTED', 'No Submit attempt is recorded for this item.');
        const deadline = this.deps.now() + timeoutMs;
        let anchorId, refreshedAt = -Infinity;
        const transient = new Set(['COMMAND_INTERRUPTED', 'PAGE_NAVIGATED', 'MESSAGE_TIMEOUT', 'CONTENT_NOT_READY', 'PAGE_LOAD_TIMEOUT', 'WORK_TAB_CLOSED']);
        while (this.deps.now() < deadline) {
            if (this.row()?.submitConfirmed)
                return;
            // Evidence from the OWNED editor's post-Submit watcher or its durable
            // journal is authoritative. A click, redirect, disappearing row, or
            // previous Seller status is never sufficient for automatic Success.
            if (item.workingTabId !== undefined && (await this.deps.workTabExists(item.workingTabId, item.goodsId)
                || (allowManualProductsLookup && await this.deps.readSubmissionTab?.(item.workingTabId, owner)))) {
                try {
                    const result = await this.call(item.workingTabId, { type: 'CHECK_SUBMISSION', goodsId: item.goodsId }, `${commandId}:work`);
                    if (result.data?.evidence?.kind === 'success-message' && await this.recordEvidence(item.workingTabId, owner.runId, item.goodsId, result.data.evidence, 'work'))
                        return;
                }
                catch (error) {
                    if (this.row()?.submitConfirmed)
                        return;
                    if (!transient.has((0, errors_1.toIssue)(error).code))
                        throw error;
                }
            }
            if (this.row()?.submitConfirmed)
                return;
            // Legacy recovery / operator's explicit Check result ONLY. This branch
            // cannot run after a normal Submit. A separate Products page must not be
            // refreshed or searched for each item in a 50-product batch.
            if (allowManualProductsLookup) {
                try {
                    const refresh = anchorId === undefined || this.deps.now() - refreshedAt >= 10_000;
                    if (refresh) {
                        anchorId = await this.deps.ensureAnchor(owner.windowId, {
                            preferredTabId: anchorId ?? this.state.anchorTabId, excludeTabId: item.workingTabId, refresh: true
                        });
                        if (anchorId === item.workingTabId)
                            throw new errors_1.AppError('ANCHOR_TAB_CONFLICT', 'The Products verification tab must be separate from the processing tab.');
                        refreshedAt = this.deps.now();
                        await this.commit(draft => { draft.anchorTabId = anchorId; });
                    }
                    const result = await this.call(anchorId, { type: 'CHECK_SUBMISSION', goodsId: item.goodsId, lookup: true }, `${commandId}:manual-products`);
                    if (result.data?.evidence && await this.recordEvidence(anchorId, owner.runId, item.goodsId, result.data.evidence, 'anchor'))
                        return;
                }
                catch (error) {
                    if (this.row()?.submitConfirmed)
                        return;
                    if (!transient.has((0, errors_1.toIssue)(error).code))
                        throw error;
                    anchorId = undefined;
                }
            }
            await this.deps.delay(1500);
        }
        throw new errors_1.AppError('SUBMIT_RESULT_UNKNOWN', allowManualProductsLookup
            ? 'Submit is still unverified after a read-only Check result. Review the Seller item; no second Submit was sent.'
            : 'Submit was attempted, but no explicit confirmation arrived from the Editor. Queue paused safely; use Check result after reviewing the item. Submit will not be repeated.');
    }
    async recordEvidence(tabId, runId, goodsId, evidence, source) {
        const matches = (state) => {
            const item = this.row(state);
            return Boolean(item && item.submitAttempted && state.runId === runId && item.goodsId === goodsId && evidence.goodsId === goodsId
                && (source === 'work' ? item.workingTabId === tabId : state.anchorTabId === tabId && item.workingTabId !== tabId));
        };
        if (!matches(this.state) || !['success-message', 'listing-status'].includes(evidence.kind) || !evidence.text?.trim())
            return false;
        // Normal confirmation is editor-scoped. A prior Products-list status is
        // never allowed to mark an item Success through the owned-work channel.
        if (source === 'work' && evidence.kind !== 'success-message')
            return false;
        if (!(0, paths_1.matchesOwnedWorkTab)(evidence.url, goodsId))
            return false;
        if ((source === 'anchor' || evidence.kind === 'listing-status') && (evidence.kind !== 'listing-status' || !(0, paths_1.isProductsUrl)(evidence.url)))
            return false;
        const date = Date.parse(evidence.observedAt);
        if (!Number.isFinite(date) || date > this.deps.now() + 60_000)
            return false;
        let accepted = false;
        await this.commit(draft => {
            if (!matches(draft))
                return;
            const current = this.row(draft);
            current.submitConfirmed = true;
            current.evidence = { ...evidence, text: evidence.text.slice(0, 800) };
            accepted = true;
        });
        return accepted;
    }
    async acceptEvidence(tabId, runId, goodsId, evidence) {
        await this.ready;
        const item = this.row();
        if (!item || item.workingTabId !== tabId || !await this.deps.workTabExists(tabId, goodsId))
            return;
        // Unsolicited events are only trusted from the owned work tab. Anchor
        // evidence is accepted exclusively as the reply to our read-only check.
        await this.recordEvidence(tabId, runId, goodsId, evidence, 'work');
    }
    async onTabRemoved(tabId) {
        await this.ready;
        const item = this.row();
        if (!item || item.workingTabId !== tabId || item.status === 'Success')
            return;
        // A removal event can arrive before closeWork returns, including cleanup
        // of an already-submitted item that has no Submit attempt in this run.
        if (item.submitAttempted || item.submitConfirmed)
            return;
        if (this.state.status === 'Running' || this.state.status === 'Pausing')
            await this.fail(item.key, new errors_1.AppError('WORK_TAB_CLOSED', 'The processing tab was closed before the run completed.'), item.step);
    }
}
exports.QueueEngine = QueueEngine;

},
4:function(require,module,exports){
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
5:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.initialState = initialState;
exports.normalizeState = normalizeState;
exports.readState = readState;
exports.writeState = writeState;
const config_1 = require("../shared/config");
const errors_1 = require("../shared/errors");
const timing_1 = require("../shared/timing");
function initialState() {
    return { schemaVersion: 2, revision: 0, status: 'Idle', items: [], targets: [], targetCursor: 0, skippedTargets: [], pauseRequested: false, runItemKeys: [], timing: { ...config_1.DEFAULT_TIMING }, timingPreset: 'default-3-5', completionHistory: {}, updatedAt: new Date().toISOString() };
}
function normalizeState(state) {
    const history = {};
    if (state.completionHistory && typeof state.completionHistory === 'object' && !Array.isArray(state.completionHistory)) {
        for (const [id, record] of Object.entries(state.completionHistory))
            if (/^\d{1,40}$/.test(id) && record?.goodsId === id && Number.isFinite(Date.parse(record.completedAt)))
                history[id] = record;
    }
    for (const item of state.items) {
        if (item.status === 'Success' && item.submitConfirmed && /^\d{1,40}$/.test(item.goodsId) && !history[item.goodsId] && item.completedAt)
            history[item.goodsId] = { goodsId: item.goodsId, sourceKey: item.sourceKey, completedAt: item.completedAt, sellerMallId: state.sellerMallId ?? config_1.DEFAULT_SELLER_MALL_ID, evidence: item.evidence, submittedTitle: item.productName };
    }
    const normalizedTiming = (0, timing_1.normalizeTiming)(state.timing);
    const wasLegacyDefault = normalizedTiming.stepDelayMs === 5_000 && normalizedTiming.itemDelayMs === 10_000;
    const currentDefault = normalizedTiming.stepDelayMs === config_1.DEFAULT_TIMING.stepDelayMs && normalizedTiming.itemDelayMs === config_1.DEFAULT_TIMING.itemDelayMs;
    // Earlier versions saved 5s/10s to chrome.storage.local, so changing the
    // HTML and DEFAULT_TIMING alone cannot update already-installed extensions.
    // Never change an active/saved batch's pacing or an explicitly saved custom
    // preference. Legacy data offers no way to distinguish a manual 5s/10s value
    // from the previous default; upgrade that exact pair only for an empty Idle
    // queue. An explicit SET_TIMING always marks the setting as custom thereafter.
    const emptyIdle = state.status === 'Idle' && !state.batchId && state.items.length === 0 && state.runItemKeys.length === 0;
    let timing = normalizedTiming;
    let timingPreset = state.timingPreset;
    if (timingPreset !== 'custom' && (timingPreset === 'legacy-default' || (timingPreset === undefined && wasLegacyDefault))) {
        if (emptyIdle) {
            timing = { ...config_1.DEFAULT_TIMING };
            timingPreset = 'default-3-5';
        }
        else
            timingPreset = 'legacy-default';
    }
    else if (timingPreset !== 'custom' && timingPreset !== 'default-3-5') {
        timingPreset = currentDefault ? 'default-3-5' : 'custom';
    }
    return { ...state, targetView: state.targetView === 'Inactive' ? 'Inactive' : 'Incomplete', targets: Array.isArray(state.targets) ? state.targets : [], skippedTargets: Array.isArray(state.skippedTargets) ? state.skippedTargets : [], targetCursor: Number.isInteger(state.targetCursor) ? state.targetCursor : 0, completionHistory: history, timing, timingPreset };
}
async function readState() {
    const data = await chrome.storage.local.get(config_1.STATE_KEY), raw = data[config_1.STATE_KEY];
    if (raw === undefined)
        return initialState();
    if (!raw || raw.schemaVersion !== 2 || !Array.isArray(raw.items) || !Array.isArray(raw.targets) || !Array.isArray(raw.runItemKeys))
        throw new errors_1.AppError('STATE_FORMAT_UNSUPPORTED', 'Stored progress is not compatible with this version; it was not erased.', undefined, false);
    const normalized = normalizeState(raw);
    // Persist the one-time upgrade. Otherwise the service worker would keep
    // re-reading an obsolete 5s/10s checkpoint on every browser restart.
    if (JSON.stringify(raw) !== JSON.stringify(normalized))
        await chrome.storage.local.set({ [config_1.STATE_KEY]: normalized });
    return normalized;
}
async function writeState(state) { await chrome.storage.local.set({ [config_1.STATE_KEY]: normalizeState(state) }); }

},
6:function(require,module,exports){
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
7:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeTiming = normalizeTiming;
exports.validateTiming = validateTiming;
const config_1 = require("./config");
const errors_1 = require("./errors");
const isDelay = (value, max) => typeof value === 'number' && Number.isInteger(value) && value >= 1_000 && value <= max;
/** Legacy snapshots get useful defaults; out-of-range stored values are not trusted. */
function normalizeTiming(value) {
    const source = value && typeof value === 'object' ? value : {};
    return {
        stepDelayMs: isDelay(source.stepDelayMs, 60_000) ? source.stepDelayMs : config_1.DEFAULT_TIMING.stepDelayMs,
        itemDelayMs: isDelay(source.itemDelayMs, 300_000) ? source.itemDelayMs : config_1.DEFAULT_TIMING.itemDelayMs
    };
}
function validateTiming(value) {
    if (!value || typeof value !== 'object')
        throw new errors_1.AppError('TIMING_INVALID', 'Enter both delay values in seconds.');
    const source = value;
    if (!isDelay(source.stepDelayMs, 60_000) || !isDelay(source.itemDelayMs, 300_000)) {
        throw new errors_1.AppError('TIMING_INVALID', 'Step delay must be 1–60 seconds; item delay must be 1–300 seconds.');
    }
    return { stepDelayMs: source.stepDelayMs, itemDelayMs: source.itemDelayMs };
}

},
8:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STEP_ORDER = void 0;
exports.nextStep = nextStep;
exports.choosePendingItems = choosePendingItems;
exports.resetQueueIssue = resetQueueIssue;
exports.assertStartable = assertStartable;
exports.recoveryStep = recoveryStep;
exports.mayPauseBefore = mayPauseBefore;
exports.retryStepForIssue = retryStepForIssue;
const errors_1 = require("../shared/errors");
exports.STEP_ORDER = ['preflight', 'open', 'description', 'image', 'details', 'variations', 'offer', 'safety', 'submit', 'confirm', 'close', 'done'];
function nextStep(step) { return exports.STEP_ORDER[exports.STEP_ORDER.indexOf(step) + 1] ?? 'done'; }
function choosePendingItems(state) {
    const seen = new Set();
    return state.items.filter(item => {
        if (item.status !== 'Pending' || item.submitAttempted || item.submitConfirmed || (item.goodsId && state.completionHistory?.[item.goodsId]) || seen.has(item.sourceKey))
            return false;
        seen.add(item.sourceKey);
        return true;
    });
}
/** Reset clears the visible queue, never the durable completion receipts. */
function resetQueueIssue(state) {
    if (['Running', 'Pausing'].includes(state.status) || state.inFlight)
        return { code: 'RUN_ACTIVE', message: 'Pause the run and wait for the current action to finish before Reset.', retryable: false };
    if (state.items.some(item => item.submitAttempted && !item.submitConfirmed))
        return { code: 'SUBMIT_RESULT_UNKNOWN', message: 'Check the unresolved Submit result before Reset. Its progress must be retained.', retryable: false };
    if (state.items.some(item => item.submitConfirmed && item.status !== 'Success'))
        return { code: 'CLEANUP_PENDING', message: 'Finish the confirmed item with Retry before Reset.', retryable: false };
    if (state.items.some(item => item.workingTabId !== undefined && item.status !== 'Success'))
        return { code: 'WORK_ITEM_IN_PROGRESS', message: 'Finish the current product item before Reset. Its processing tab and saved step are retained.', retryable: false };
    return undefined;
}
function assertStartable(state) {
    if (['Running', 'Pausing'].includes(state.status))
        throw new errors_1.AppError('RUN_ACTIVE', 'A run is already in progress.');
    if (state.status === 'Paused' && state.currentItemKey && state.items.some(item => item.key === state.currentItemKey && item.status === 'Paused'))
        throw new errors_1.AppError('RESUME_REQUIRED', 'Resume the paused item before starting another item.');
    if (state.items.some(item => item.status === 'Error') || state.issue)
        throw new errors_1.AppError('QUEUE_HAS_ERRORS', 'Resolve queue errors before starting. Use Retry item for an interrupted run.');
    if (state.items.some(item => item.status !== 'Success' && (item.submitAttempted || item.submitConfirmed)))
        throw new errors_1.AppError('UNFINISHED_SUBMISSION', 'Finish checking the saved submission before starting another batch.');
    if (!choosePendingItems(state).length)
        throw new errors_1.AppError('NO_PENDING_ITEMS', 'No pending items are available.');
}
function recoveryStep(item) {
    if (item.status === 'Success')
        return 'done';
    if (item.submitConfirmed)
        return 'close';
    if (item.submitAttempted)
        return 'confirm';
    return item.step;
}
function mayPauseBefore(step, pauseRequested, item) {
    return pauseRequested && !((item.submitAttempted || item.submitConfirmed) && step !== 'done');
}
/** A pre-Save upload timeout may have left an unsaved preview. Once the user
 * cancels the dialog, redo the idempotent description step before re-uploading.
 * Save/Submit uncertainty must never be rewound and replayed. */
function retryStepForIssue(item) {
    if (item.step === 'image' && item.error?.code === 'UPLOAD_NOT_CONFIRMED' && !item.submitAttempted)
        return 'description';
    return recoveryStep(item);
}

},
9:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.productUrl = productUrl;
exports.isProductsUrl = isProductsUrl;
exports.matchesOwnedWorkTab = matchesOwnedWorkTab;
const errors_1 = require("./errors");
const config_1 = require("./config");
function productUrl(goodsId) {
    if (!/^\d+$/.test(goodsId))
        throw new errors_1.AppError('INVALID_GOODS_ID', 'Goods ID must contain digits only.');
    const url = new URL('/product-info.html', config_1.TEMU_ORIGIN);
    url.search = new URLSearchParams({ add_method: '1', click_type: '1', goods_id: goodsId, tab: '1' }).toString();
    return url.href;
}
function isProductsUrl(value) {
    try {
        const url = new URL(value ?? '');
        return url.origin === config_1.TEMU_ORIGIN && url.pathname === '/products.html';
    }
    catch {
        return false;
    }
}
function matchesOwnedWorkTab(value, goodsId) {
    try {
        const url = new URL(value ?? '');
        return url.origin === config_1.TEMU_ORIGIN &&
            (url.pathname === '/products.html' || (url.pathname === '/product-info.html' && url.searchParams.get('goods_id') === goodsId));
    }
    catch {
        return false;
    }
}

},
10:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validSellerMallId = validSellerMallId;
exports.requireSellerMallId = requireSellerMallId;
exports.listingHistoryKey = listingHistoryKey;
exports.sourceGoodsIdFromKey = sourceGoodsIdFromKey;
exports.submittedSourceIds = submittedSourceIds;
exports.legacyReceiptInputs = legacyReceiptInputs;
exports.confirmedReceiptInputs = confirmedReceiptInputs;
const config_1 = require("../shared/config");
const errors_1 = require("../shared/errors");
const ID = /^\d{1,40}$/;
function validSellerMallId(value) {
    return typeof value === 'string' && ID.test(value);
}
function requireSellerMallId(value) {
    if (!validSellerMallId(value))
        throw new errors_1.AppError('SELLER_MALL_INVALID', 'Seller Mall ID must be 1 to 40 digits.');
    return value;
}
function listingHistoryKey(sellerMallId, sourceGoodsId) {
    return `${requireSellerMallId(sellerMallId)}:${requireSellerMallId(sourceGoodsId)}`;
}
function sourceGoodsIdFromKey(key) {
    const match = /^\d{1,40}:(\d{1,40})$/.exec(key);
    return match?.[1];
}
function submittedSourceIds(receipts, sellerMallId) {
    requireSellerMallId(sellerMallId);
    return new Set(receipts.filter(r => r.sellerMallId === sellerMallId).map(r => r.sourceGoodsId));
}
/** One-time migration from global usedAt and target completionHistory.
 * Old versions had no Seller Mall ID; user confirmed their legacy receipts
 * belong to DEFAULT_SELLER_MALL_ID. Never change these original records. */
function legacyReceiptInputs(products, history, legacyMallId = config_1.DEFAULT_SELLER_MALL_ID) {
    requireSellerMallId(legacyMallId);
    const bySource = new Map(products.map(p => [p.key, p]));
    const records = new Map();
    for (const record of Object.values(history)) {
        if (record.sellerMallId || !record.sourceKey || !ID.test(record.goodsId) || !Number.isFinite(Date.parse(record.completedAt)))
            continue;
        const sourceGoodsId = bySource.get(record.sourceKey)?.sourceGoodsId ?? sourceGoodsIdFromKey(record.sourceKey);
        if (!sourceGoodsId)
            continue;
        const receipt = { sellerMallId: legacyMallId, sourceGoodsId, sourceKey: record.sourceKey,
            targetGoodsId: record.goodsId, submittedAt: record.completedAt, legacyImported: true };
        records.set(listingHistoryKey(legacyMallId, sourceGoodsId), receipt);
    }
    for (const product of products) {
        if (!product.usedAt || !Number.isFinite(Date.parse(product.usedAt)))
            continue;
        const key = listingHistoryKey(legacyMallId, product.sourceGoodsId);
        if (!records.has(key))
            records.set(key, { sellerMallId: legacyMallId, sourceGoodsId: product.sourceGoodsId,
                sourceKey: product.key, targetGoodsId: ID.test(product.targetGoodsId ?? '') ? product.targetGoodsId : '',
                submittedAt: product.usedAt, legacyImported: true });
    }
    return [...records.values()];
}
/** Read new receipts from confirmed QueueEngine records only. The Mall ID is
 * locked on the batch, not taken from the currently selected Dashboard Mall. */
function confirmedReceiptInputs(products, history, defaultMallId = config_1.DEFAULT_SELLER_MALL_ID) {
    const bySource = new Map(products.map(p => [p.key, p]));
    const results = [];
    for (const record of Object.values(history)) {
        if (!record.sourceKey || !ID.test(record.goodsId) || !Number.isFinite(Date.parse(record.completedAt)))
            continue;
        const sourceGoodsId = bySource.get(record.sourceKey)?.sourceGoodsId ?? sourceGoodsIdFromKey(record.sourceKey);
        if (!sourceGoodsId)
            continue;
        results.push({ sellerMallId: requireSellerMallId(record.sellerMallId ?? defaultMallId), sourceGoodsId,
            sourceKey: record.sourceKey, targetGoodsId: record.goodsId, submittedAt: record.completedAt,
            legacyImported: !record.sellerMallId, submittedTitle: record.submittedTitle });
    }
    return results;
}

},
11:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PriceUpdateService = void 0;
const price_update_engine_1 = require("./price-update-engine");
const chrome_gateway_1 = require("./chrome-gateway");
const seller_mall_sync_1 = require("./seller-mall-sync");
const indexed_db_1 = require("../database/indexed-db");
const price_update_plan_1 = require("../seller/price-update-plan");
const inactive_restrictions_1 = require("../seller/inactive-restrictions");
const price_update_types_1 = require("../seller/price-update-types");
const competitor_1 = require("../pricing/competitor");
const errors_1 = require("../shared/errors");
/** Reuses the existing verified Seller connection; price progress has its own durable key. */
class PriceUpdateService {
    initial;
    engine;
    constructor(initial) {
        this.initial = initial;
        this.engine = new price_update_engine_1.PriceUpdateEngine({
            load: async () => { const saved = await chrome.storage.local.get(price_update_types_1.PRICE_UPDATE_STORAGE_KEY); return saved[price_update_types_1.PRICE_UPDATE_STORAGE_KEY]; },
            save: async (state) => { await chrome.storage.local.set({ [price_update_types_1.PRICE_UPDATE_STORAGE_KEY]: state }); },
            verify: async (plan) => this.verify(plan),
            // The price engine verifies this context immediately before/after send.
            // Keep pre-send failures from the gateway's clicked:false result intact.
            send: (plan, runId, commandId, action) => chrome_gateway_1.chromeDependencies.send(plan.tabId, { channel: 'top-sales-manager/content', runId, commandId, action }),
            lease: job => chrome_gateway_1.chromeDependencies.lease(job),
            delay: ms => new Promise(resolve => setTimeout(resolve, ms)),
            now: () => Date.now(),
            uuid: () => crypto.randomUUID(),
            timing: async () => (await initial.snapshot()).timing
        });
    }
    async verify(plan) {
        const listing = await this.initial.snapshot();
        if (['Running', 'Pausing'].includes(listing.status) || listing.inFlight
            || listing.items.some(item => item.submitAttempted && !item.submitConfirmed))
            throw new errors_1.AppError('INITIAL_LISTING_ACTIVE', 'Hoàn tất hoặc tạm dừng hàng đợi Chỉnh sửa sản phẩm trước khi cập nhật giá.');
        await (0, seller_mall_sync_1.requireSellerShopTab)({ tabId: plan.tabId, windowId: plan.windowId, sellerMallId: plan.sellerMallId });
    }
    async assertOtherOperationAllowed() {
        const price = await this.engine.snapshot();
        if (['Running', 'Pausing', 'Paused'].includes(price.status))
            throw new errors_1.AppError('PRICE_UPDATE_ACTIVE', 'Hàng đợi giá đang chạy hoặc cần xử lý. Hoàn tất hàng đợi giá trước khi chuyển thao tác Seller.');
    }
    async settings() {
        const stored = await chrome.storage.local.get(competitor_1.COMPETITOR_PRICING_SETTINGS_KEY);
        if (stored[competitor_1.COMPETITOR_PRICING_SETTINGS_KEY] === undefined)
            return { ...competitor_1.DEFAULT_COMPETITOR_PRICING };
        try {
            return (0, competitor_1.validateCompetitorPricingSettings)(stored[competitor_1.COMPETITOR_PRICING_SETTINGS_KEY]);
        }
        catch {
            throw new errors_1.AppError('PRICE_SETTINGS_INVALID', 'Thiết lập giá không hợp lệ. Mở Bảng tính giá và lưu lại trước khi cập nhật Seller.');
        }
    }
    async prepare(snapshot) {
        await this.assertOtherOperationAllowed();
        const [history, sources, settings, state] = await Promise.all([
            (0, indexed_db_1.listingsForMall)(snapshot.sellerMallId), (0, indexed_db_1.productsAll)(), this.settings(), this.engine.snapshot()
        ]);
        const plan = (0, price_update_plan_1.buildPriceUpdatePlan)(snapshot, history, sources, settings, state.receipts);
        await this.verify(plan);
        return this.engine.prepare(plan);
    }
    async start(planId, itemIds) {
        const state = await this.engine.snapshot();
        const plan = state.plan;
        if (!plan || plan.id !== planId)
            throw new errors_1.AppError('PRICE_PLAN_CHANGED', 'Bảng giá xem trước đã thay đổi. Tải lại danh sách Inactive.');
        if (plan.inactiveRestrictionsVersion !== inactive_restrictions_1.INACTIVE_RESTRICTIONS_VERSION)
            throw new errors_1.AppError('PRICE_INACTIVE_RESCAN_REQUIRED', 'Bảng giá cũ chưa kiểm tra Review blocked reason và giá đề xuất Apply. Hãy quét lại tab Inactive trước khi gửi giá.');
        await this.verify(plan);
        const [settings, sources, history] = await Promise.all([this.settings(), (0, indexed_db_1.productsAll)(), (0, indexed_db_1.listingsForMall)(plan.sellerMallId)]);
        if (JSON.stringify(settings) !== JSON.stringify(plan.settings))
            throw new errors_1.AppError('PRICE_PLAN_STALE', 'Thiết lập giá đã thay đổi. Bấm Cập nhật giá để tải lại bảng xem trước.');
        if (!Array.isArray(itemIds) || !itemIds.length || itemIds.some(id => typeof id !== 'string'))
            throw new errors_1.AppError('PRICE_SELECTION_INVALID', 'Chọn ít nhất một dòng đủ điều kiện trong bảng giá.');
        const sourceMap = new Map(sources.map(source => [source.key, source]));
        for (const id of itemIds) {
            const item = plan.items.find(candidate => candidate.id === id);
            if (!item?.sourceKey)
                throw new errors_1.AppError('PRICE_SELECTION_INVALID', 'Mục đã chọn không thuộc bảng giá hiện tại.');
            const source = sourceMap.get(item.sourceKey);
            const matches = history.filter(receipt => receipt.sellerMallId === plan.sellerMallId && receipt.targetGoodsId === item.goodsId);
            if (!source || matches.length !== 1 || matches[0].legacyImported !== false || matches[0].sourceKey !== source.key)
                throw new errors_1.AppError('PRICE_MAPPING_CHANGED', 'Liên kết nguồn/Seller đã thay đổi hoặc thiếu dữ liệu. Tải lại bảng giá trước khi chạy.');
            const current = (0, competitor_1.basePriceForLibraryProduct)(source.price, source.pricing?.manualBasePrice, settings);
            if (current.value !== item.newBasePrice)
                throw new errors_1.AppError('PRICE_PLAN_STALE', 'Giá Base đề xuất đã thay đổi sau khi xem trước. Tải lại bảng giá trước khi chạy.');
        }
        return this.engine.start(planId, itemIds);
    }
}
exports.PriceUpdateService = PriceUpdateService;

},
12:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PriceUpdateEngine = void 0;
/** Independent, durable Inactive price queue. Seller listing/editor queues are
 * never reused as price receipts. Every server-write intent precedes its click. */
const errors_1 = require("../shared/errors");
const title_normalize_1 = require("../seller/title-normalize");
const competitor_1 = require("../pricing/competitor");
const copy = (value) => structuredClone(value);
const validId = (v) => typeof v === 'string' && /^\d{1,40}$/.test(v);
const validPrice = (v) => { try {
    return typeof v === 'number' && (0, competitor_1.validateBaseOverride)(v) === v;
}
catch {
    return false;
} };
const unknownWrite = (item) => !item.evidence && ((item.step === 'submit' && item.submitAttempted) || (item.step === 'confirm' && item.confirmAttempted));
const unresolved = (item) => item.status === 'uncertain' || (!item.evidence && item.submitAttempted);
const PLAN_TTL_MS = 15 * 60_000;
function validatePlan(plan) {
    if (!plan || typeof plan.id !== 'string' || !plan.id || !validId(plan.sellerMallId)
        || !Number.isSafeInteger(plan.tabId) || plan.tabId <= 0 || !Number.isSafeInteger(plan.windowId) || plan.windowId < 0
        || !Number.isFinite(Date.parse(plan.capturedAt)) || !Array.isArray(plan.items))
        throw new errors_1.AppError('PRICE_PLAN_INVALID', 'Bảng giá không hợp lệ; hãy quét lại Inactive.');
    if (new Set(plan.items.map(i => i.id)).size !== plan.items.length)
        throw new errors_1.AppError('PRICE_PLAN_INVALID', 'Bảng giá có khóa dòng trùng nhau.');
    for (const item of plan.items) {
        if (!item || typeof item.id !== 'string' || !item.id || !Array.isArray(item.skuIds)
            || !['ready', 'blocked', 'unchanged', 'pending', 'running', 'submitted', 'error', 'uncertain'].includes(item.status)
            || !['prepare', 'submit', 'confirm', 'dismiss', 'done'].includes(item.step)
            || typeof item.submitAttempted !== 'boolean' || typeof item.confirmAttempted !== 'boolean')
            throw new errors_1.AppError('PRICE_PLAN_INVALID', 'Dòng giá lưu trước đó không hợp lệ; không tự chạy.');
        if (['ready', 'running', 'submitted', 'error', 'uncertain'].includes(item.status))
            targetFor(plan, item);
    }
}
function targetFor(plan, item) {
    if (!validId(item.goodsId) || !validId(item.skuId) || item.skuIds.length !== 1 || item.skuIds[0] !== item.skuId
        || !item.sourceKey || !(0, title_normalize_1.normalizedListingTitle)(item.productTitle) || !validPrice(item.oldBasePrice) || !validPrice(item.newBasePrice))
        throw new errors_1.AppError('PRICE_TARGET_INVALID', 'Chưa đủ Goods ID, SKU ID, nguồn và giá để cập nhật.');
    return { sellerMallId: plan.sellerMallId, goodsId: item.goodsId, skuId: item.skuId, sourceKey: item.sourceKey,
        productTitle: item.productTitle, oldBasePrice: item.oldBasePrice, newBasePrice: item.newBasePrice };
}
function evidenceFor(target, evidence) {
    if (!evidence || !['processing-popup', 'current-price'].includes(evidence.kind)
        || evidence.sellerMallId !== target.sellerMallId || evidence.goodsId !== target.goodsId || evidence.skuId !== target.skuId
        || evidence.oldBasePrice !== target.oldBasePrice || evidence.newBasePrice !== target.newBasePrice
        || (0, title_normalize_1.normalizedListingTitle)(evidence.productTitle) !== (0, title_normalize_1.normalizedListingTitle)(target.productTitle)
        || !Number.isFinite(Date.parse(evidence.observedAt)) || typeof evidence.text !== 'string' || !evidence.text.trim())
        throw new errors_1.AppError('PRICE_EVIDENCE_MISMATCH', 'Thông báo kết quả không khớp đúng shop, sản phẩm, SKU và giá đã gửi.');
    return copy(evidence);
}
function outcomeOf(result) {
    return result.data?.priceResult;
}
class PriceUpdateEngine {
    deps;
    state;
    loaded;
    serial = Promise.resolve();
    pumping;
    checking = false;
    actionInFlight = false;
    constructor(deps) {
        this.deps = deps;
        this.state = this.empty();
    }
    iso() { return new Date(this.deps.now()).toISOString(); }
    empty() { return { schema: 1, revision: 0, status: 'Idle', selectedIds: [], pauseRequested: false, receipts: [], updatedAt: this.iso() }; }
    item() { return this.state.plan?.items.find(i => i.id === this.state.currentItemId); }
    async load() {
        this.loaded ??= (async () => {
            const raw = await this.deps.load();
            if (raw === undefined || raw === null)
                return;
            const value = raw;
            if (value.schema !== 1 || !Number.isSafeInteger(value.revision) || value.revision < 0
                || !['Idle', 'Ready', 'Running', 'Pausing', 'Paused', 'Completed'].includes(value.status)
                || !Array.isArray(value.receipts) || !Array.isArray(value.selectedIds)
                || value.selectedIds.some(v => typeof v !== 'string') || typeof value.pauseRequested !== 'boolean')
                throw new errors_1.AppError('PRICE_STATE_INVALID', 'Dữ liệu hàng đợi giá không hợp lệ; không tự xóa hoặc ghi đè lịch sử.');
            if (value.plan)
                validatePlan(value.plan);
            if (value.receipts.some(r => !validId(r.sellerMallId) || !validId(r.goodsId) || !validId(r.skuId)
                || !validPrice(r.oldBasePrice) || !validPrice(r.newBasePrice) || !Number.isFinite(Date.parse(r.recordedAt))
                || typeof r.sourceKey !== 'string' || typeof r.runId !== 'string'))
                throw new errors_1.AppError('PRICE_STATE_INVALID', 'Lịch sử cập nhật giá không hợp lệ; cần kiểm tra dữ liệu đã lưu.');
            if (value.currentItemId && !value.plan?.items.some(i => i.id === value.currentItemId))
                throw new errors_1.AppError('PRICE_STATE_INVALID', 'Mục đang xử lý không thuộc bảng giá đã lưu.');
            this.state = copy(value);
            if (['Running', 'Pausing'].includes(value.status)) {
                const next = copy(this.state), item = next.plan?.items.find(i => i.id === next.currentItemId);
                next.status = 'Paused';
                next.pauseRequested = false;
                if (item && unknownWrite(item)) {
                    item.status = 'uncertain';
                    item.reason = 'Phiên trước dừng sau khi gửi yêu cầu; cần Kiểm tra kết quả, không gửi lại.';
                    next.issue = { code: 'PRICE_RESULT_UNKNOWN', message: item.reason, retryable: false };
                }
                else
                    next.issue = { code: 'PRICE_RECOVERED_PAUSED', message: 'Đã khôi phục hàng đợi giá; bấm Tiếp tục để chạy từ checkpoint.', retryable: true };
                next.revision++;
                next.updatedAt = this.iso();
                await this.deps.save(copy(next));
                this.state = next;
            }
        })();
        return this.loaded;
    }
    async locked(job) {
        await this.load();
        const task = this.serial.catch(() => undefined).then(job);
        this.serial = task;
        return task;
    }
    /** Called only while holding serial; failed saves never advance memory. */
    async update(change) {
        const next = copy(this.state);
        change(next);
        next.revision++;
        next.updatedAt = this.iso();
        await this.deps.save(copy(next));
        this.state = next;
    }
    commit(change) { return this.locked(() => this.update(change)); }
    async snapshot() { return this.locked(async () => copy(this.state)); }
    async prepare(plan) {
        return this.locked(async () => {
            this.assertReplaceable();
            validatePlan(plan);
            if (plan.items.some(i => !['ready', 'blocked', 'unchanged', 'pending'].includes(i.status) || i.submitAttempted || i.confirmAttempted || i.evidence))
                throw new errors_1.AppError('PRICE_PLAN_INVALID', 'Bảng giá mới không được chứa checkpoint gửi giá cũ.');
            await this.update(s => { s.plan = copy(plan); s.status = 'Ready'; s.runId = undefined; s.selectedIds = []; s.currentItemId = undefined; s.pauseRequested = false; s.issue = undefined; });
            return copy(this.state);
        });
    }
    assertReplaceable(allowPrepared = false) {
        if (this.pumping || this.checking || this.actionInFlight || ['Running', 'Pausing'].includes(this.state.status))
            throw new errors_1.AppError('PRICE_RUN_ACTIVE', 'Tạm dừng hàng đợi giá và chờ thao tác hiện tại kết thúc.');
        if (this.state.plan?.items.some(i => unresolved(i)))
            throw new errors_1.AppError('PRICE_RESULT_UNKNOWN', 'Còn yêu cầu giá chưa rõ kết quả; dùng Kiểm tra kết quả trước.');
        if (this.state.plan?.items.some(i => i.evidence && i.step !== 'done'))
            throw new errors_1.AppError('PRICE_CLEANUP_PENDING', 'Hoàn tất bước OK của yêu cầu đã xác nhận trước khi thay hàng đợi.');
        if (!allowPrepared && this.state.runId && this.item()?.step !== 'done' && this.item())
            throw new errors_1.AppError('PRICE_PREPARED_PENDING', 'Còn form giá đang chuẩn bị. Bấm Xóa hàng đợi để đóng đúng form trước khi tải lại.');
    }
    async start(planId, itemIds) {
        const result = await this.locked(async () => {
            if (this.pumping || this.checking || !['Ready', 'Completed'].includes(this.state.status) || this.state.plan?.id !== planId)
                throw new errors_1.AppError('PRICE_PLAN_STALE', 'Bảng giá đang chạy hoặc không còn hợp lệ; hãy kiểm tra hàng đợi trước khi gửi.');
            const plan = this.state.plan;
            const age = this.deps.now() - Date.parse(plan.capturedAt);
            // The first batch needs a recent scan. Subsequent batches may use the same
            // preview: source/settings are revalidated by the service and the content
            // adapter checks the live Seller row, SKU, approval and old price before
            // touching the Edit button. No periodic rescanning is necessary.
            if ((this.state.status === 'Ready' && age > PLAN_TTL_MS) || age < -60_000)
                throw new errors_1.AppError('PRICE_PLAN_EXPIRED', 'Bảng giá đầu tiên đã quá 15 phút; hãy tải lại Inactive để đối chiếu giá.');
            if (!Array.isArray(itemIds) || !itemIds.length || new Set(itemIds).size !== itemIds.length
                || itemIds.some(id => !plan.items.some(i => i.id === id && i.status === 'ready')))
                throw new errors_1.AppError('PRICE_SELECTION_INVALID', 'Chỉ chọn các dòng sẵn sàng, mỗi dòng một lần.');
            const selected = plan.items.filter(i => itemIds.includes(i.id)).map(i => i.id);
            await this.deps.verify(copy(plan));
            await this.update(s => {
                s.runId = this.deps.uuid();
                s.status = 'Running';
                s.selectedIds = selected;
                s.currentItemId = selected[0];
                s.pauseRequested = false;
                s.issue = undefined;
                const item = s.plan.items.find(i => i.id === s.currentItemId);
                item.status = 'running';
            });
            return copy(this.state);
        });
        this.kick();
        return result;
    }
    async pause() {
        return this.locked(async () => {
            if (['Running', 'Pausing'].includes(this.state.status))
                await this.update(s => { s.pauseRequested = true; s.status = this.pumping ? 'Pausing' : 'Paused'; });
            return copy(this.state);
        });
    }
    async resume() {
        const result = await this.locked(async () => {
            if (this.pumping || this.checking || this.state.status !== 'Paused' || !this.state.plan || !this.state.runId)
                throw new errors_1.AppError('PRICE_RESUME_INVALID', 'Chưa có hàng đợi giá tạm dừng để tiếp tục.');
            const item = this.item();
            if (item && (item.status === 'uncertain' || unknownWrite(item)))
                throw new errors_1.AppError('PRICE_RESULT_UNKNOWN', 'Cần Kiểm tra kết quả; không gửi lại yêu cầu chưa rõ.');
            if (item?.status === 'error')
                throw new errors_1.AppError('PRICE_RETRY_REQUIRED', 'Kiểm tra lỗi rồi bấm Thử lại bước này.');
            await this.deps.verify(copy(this.state.plan));
            await this.update(s => { s.status = 'Running'; s.pauseRequested = false; s.issue = undefined; });
            return copy(this.state);
        });
        this.kick();
        return result;
    }
    async retry() {
        const result = await this.locked(async () => {
            if (this.pumping || this.checking || this.state.status !== 'Paused' || !this.state.plan || !this.state.runId)
                throw new errors_1.AppError('PRICE_RETRY_INVALID', 'Chỉ thử lại bước lỗi trong hàng đợi giá đã tạm dừng.');
            const item = this.item();
            if (!item || item.status !== 'error')
                throw new errors_1.AppError('PRICE_RETRY_INVALID', 'Không có bước lỗi được phép thử lại.');
            if (unknownWrite(item))
                throw new errors_1.AppError('PRICE_RESULT_UNKNOWN', 'Yêu cầu có thể đã được gửi; cần Kiểm tra kết quả.');
            await this.deps.verify(copy(this.state.plan));
            await this.update(s => { const i = s.plan.items.find(i => i.id === s.currentItemId); i.status = i.evidence ? 'submitted' : 'running'; i.error = undefined; s.status = 'Running'; s.pauseRequested = false; s.issue = undefined; });
            return copy(this.state);
        });
        this.kick();
        return result;
    }
    async reset() {
        return this.locked(async () => {
            this.assertReplaceable(true);
            const current = this.item();
            if (current && this.state.plan && this.state.runId && current.step !== 'done' && !current.submitAttempted && !current.evidence) {
                const result = await this.send({ type: 'PRICE_CANCEL', target: targetFor(this.state.plan, current) });
                if (!result.ok || outcomeOf(result)?.state !== 'dismissed')
                    throw result.error ?? new errors_1.AppError('PRICE_CANCEL_FAILED', 'Chưa đóng được form giá đang chuẩn bị; hàng đợi được giữ lại.');
            }
            await this.update(s => { s.status = 'Idle'; s.plan = undefined; s.runId = undefined; s.selectedIds = []; s.currentItemId = undefined; s.pauseRequested = false; s.issue = undefined; });
            return copy(this.state);
        });
    }
    kick() {
        if (this.pumping)
            return;
        this.pumping = this.deps.lease(() => this.loop()).catch(error => this.fail(error)).finally(() => { this.pumping = undefined; });
    }
    async fail(error, knownNoClick = false) {
        const issue = (0, errors_1.toIssue)(error);
        try {
            await this.commit(s => {
                const item = s.plan?.items.find(i => i.id === s.currentItemId);
                if (item) {
                    if (knownNoClick) {
                        if (item.step === 'submit')
                            item.submitAttempted = false;
                        if (item.step === 'confirm')
                            item.confirmAttempted = false;
                    }
                    const uncertain = unknownWrite(item);
                    item.status = uncertain ? 'uncertain' : 'error';
                    item.error = issue;
                    item.reason = uncertain ? 'Chưa rõ yêu cầu đã được Temu nhận hay chưa. Bấm Kiểm tra kết quả; không gửi lại.' : issue.message;
                }
                s.status = 'Paused';
                s.pauseRequested = false;
                s.issue = issue;
            });
        }
        catch {
            // Last durable intent remains authoritative after storage failure. Keep
            // this instance stopped as well; never dismiss evidence or send again.
            this.state.status = 'Paused';
            this.state.pauseRequested = false;
            this.state.issue = issue;
            const item = this.item();
            if (item) {
                item.status = unknownWrite(item) ? 'uncertain' : 'error';
                item.error = issue;
            }
        }
    }
    async send(action) {
        const plan = this.state.plan, runId = this.state.runId;
        try {
            await this.deps.verify(copy(plan));
        }
        catch (error) {
            // This verification failed before dispatch. The durable intent can be
            // cleared safely because no page command was sent by this action.
            return { ok: false, data: { clicked: false }, error: (0, errors_1.toIssue)(error) };
        }
        this.actionInFlight = true;
        try {
            const result = await this.deps.send(copy(plan), runId, `price:${action.type}:${this.deps.uuid()}`, copy(action));
            // Preserve explicit proof of no click (for example a failed content
            // connection). A later shop check must not turn it into an unknown write.
            if (!result.ok && (result.data?.clicked === false || outcomeOf(result)?.clicked === false))
                return result;
            await this.deps.verify(copy(plan));
            return result;
        }
        finally {
            this.actionInFlight = false;
        }
    }
    async accepted(target, evidence) {
        const observed = evidenceFor(target, evidence);
        await this.commit(s => {
            const item = s.plan.items.find(i => i.id === s.currentItemId);
            if (item.goodsId !== target.goodsId || item.skuId !== target.skuId)
                throw new errors_1.AppError('PRICE_CHECKPOINT_CHANGED', 'Mục đang xử lý đã thay đổi.');
            item.evidence = observed;
            item.status = 'submitted';
            item.step = 'dismiss';
            item.error = undefined;
            item.reason = observed.kind === 'current-price' ? 'Giá mới đã hiển thị và có tích xanh trên Seller.' : 'Đã gửi giá · Chờ Temu xử lý.';
            s.issue = undefined;
            const duplicate = s.receipts.some(r => r.runId === s.runId && r.sellerMallId === target.sellerMallId && r.goodsId === target.goodsId && r.skuId === target.skuId && r.newBasePrice === target.newBasePrice);
            if (!duplicate)
                s.receipts.push({ ...observed, sourceKey: target.sourceKey, runId: s.runId, recordedAt: this.iso() });
        });
    }
    async checkpointDelay(itemCompleted = false) {
        const configured = await this.deps.timing?.();
        const duration = itemCompleted ? (configured?.itemDelayMs ?? 5000) : (configured?.stepDelayMs ?? 3000);
        if (!Number.isFinite(duration) || duration <= 0)
            return;
        // Poll-sized slices allow Pause to be acknowledged without waiting a full
        // operator-configured delay. No write operation is retried by this timer.
        let remaining = Math.min(duration, itemCompleted ? 300_000 : 60_000);
        while (remaining > 0 && !this.state.pauseRequested) {
            const part = Math.min(remaining, 250);
            await this.deps.delay(part);
            remaining -= part;
        }
    }
    async loop() {
        while (['Running', 'Pausing'].includes(this.state.status)) {
            if (this.state.pauseRequested) {
                await this.commit(s => { s.status = 'Paused'; s.pauseRequested = false; });
                return;
            }
            const item = this.item(), plan = this.state.plan;
            if (!item || !plan || !this.state.runId)
                throw new errors_1.AppError('PRICE_CHECKPOINT_INVALID', 'Thiếu mục hoặc shop của hàng đợi giá.');
            if (item.status === 'uncertain' || unknownWrite(item))
                throw new errors_1.AppError('PRICE_RESULT_UNKNOWN', 'Yêu cầu giá chưa rõ kết quả; không được gửi lại.');
            const target = targetFor(plan, item), step = item.step;
            await this.deps.verify(copy(plan));
            if (step === 'submit' || step === 'confirm') {
                let proceed = false;
                await this.commit(s => {
                    // A Pause may arrive while the asynchronous shop check is running.
                    // Honor it before authorizing the next irreversible button click.
                    if (s.pauseRequested) {
                        s.status = 'Paused';
                        s.pauseRequested = false;
                        return;
                    }
                    const current = s.plan.items.find(i => i.id === s.currentItemId);
                    if (step === 'submit')
                        current.submitAttempted = true;
                    else
                        current.confirmAttempted = true;
                    proceed = true;
                });
                if (!proceed)
                    return;
            }
            const action = { type: step === 'prepare' ? 'PRICE_PREPARE' : step === 'submit' ? 'PRICE_SUBMIT' : step === 'confirm' ? 'PRICE_CONFIRM' : 'PRICE_DISMISS', target };
            let result;
            try {
                result = await this.send(action);
            }
            catch (error) {
                await this.fail(error);
                return;
            }
            if (!result.ok) {
                await this.fail(result.error ?? new errors_1.AppError('PRICE_ACTION_FAILED', 'Thao tác giá không hoàn tất.'), result.data?.clicked === false || outcomeOf(result)?.clicked === false);
                return;
            }
            const outcome = outcomeOf(result);
            if (!outcome) {
                await this.fail(new errors_1.AppError('PRICE_RESPONSE_INVALID', 'Không nhận được kết quả giá đã xác minh.'));
                return;
            }
            let completed = false;
            if (step === 'prepare' && outcome.state === 'prepared') {
                await this.commit(s => { const i = s.plan.items.find(i => i.id === s.currentItemId); i.step = 'submit'; i.status = 'running'; i.reason = 'Đã kiểm tra dòng và điền giá; chờ gửi.'; });
            }
            else if (step === 'submit' && outcome.state === 'confirmation-required') {
                await this.commit(s => { const i = s.plan.items.find(i => i.id === s.currentItemId); i.step = 'confirm'; i.status = 'running'; i.reason = 'Đang xác nhận điều chỉnh giá trên Temu.'; });
            }
            else if ((step === 'submit' || step === 'confirm') && outcome.state === 'submitted') {
                try {
                    await this.accepted(target, outcome.evidence);
                }
                catch (error) {
                    await this.fail(error);
                    return;
                }
            }
            else if (step === 'dismiss' && outcome.state === 'dismissed') {
                await this.commit(s => {
                    const i = s.plan.items.find(i => i.id === s.currentItemId);
                    if (!i.evidence)
                        throw new errors_1.AppError('PRICE_EVIDENCE_MISSING', 'Chưa lưu bằng chứng nhận giá; không hoàn tất mục này.');
                    i.step = 'done';
                    i.status = 'submitted';
                    i.error = undefined;
                    const next = s.selectedIds.map(id => s.plan.items.find(row => row.id === id)).find(row => row && row.step !== 'done');
                    if (next) {
                        s.currentItemId = next.id;
                        next.status = 'running';
                    }
                    else {
                        s.status = 'Completed';
                        s.currentItemId = undefined;
                        s.pauseRequested = false;
                        s.issue = undefined;
                    }
                });
                completed = true;
            }
            else {
                await this.fail(new errors_1.AppError('PRICE_RESPONSE_UNEXPECTED', 'Temu trả về trạng thái khác bước cập nhật giá đang chờ.'));
                return;
            }
            if (this.state.status === 'Completed')
                return;
            await this.checkpointDelay(completed);
        }
    }
    async checkResult() {
        const target = await this.locked(async () => {
            if (this.pumping || this.checking || this.state.status !== 'Paused' || !this.state.plan || !this.state.runId)
                throw new errors_1.AppError('PRICE_CHECK_BUSY', 'Chờ hàng đợi giá tạm dừng trước khi kiểm tra kết quả.');
            const item = this.item();
            if (!item || (!item.submitAttempted && !item.evidence))
                throw new errors_1.AppError('PRICE_NOT_SUBMITTED', 'Mục này chưa gửi giá; kiểm tra lỗi và dùng Thử lại.');
            this.checking = true;
            return targetFor(this.state.plan, item);
        });
        try {
            const result = await this.send({ type: 'PRICE_CHECK', target });
            if (!result.ok)
                throw result.error ?? new errors_1.AppError('PRICE_CHECK_FAILED', 'Chưa kiểm tra được kết quả giá.');
            const outcome = outcomeOf(result), item = this.item();
            if (outcome?.state === 'submitted')
                await this.accepted(target, outcome.evidence);
            else if (outcome?.state === 'confirmation-required' && !item.confirmAttempted && !item.evidence) {
                await this.commit(s => { const i = s.plan.items.find(i => i.id === s.currentItemId); i.step = 'confirm'; i.status = 'running'; i.submitAttempted = true; i.confirmAttempted = false; i.error = undefined; i.reason = 'Đã xác minh popup xác nhận; bấm Tiếp tục để Confirm.'; s.issue = undefined; });
            }
            else
                await this.commit(s => {
                    const i = s.plan.items.find(i => i.id === s.currentItemId);
                    if (!i.evidence) {
                        i.status = 'uncertain';
                        i.reason = 'Chưa có bằng chứng Temu nhận đúng giá. Giữ tạm dừng, không gửi lại.';
                    }
                    s.issue = { code: 'PRICE_RESULT_UNKNOWN', message: i.reason, retryable: false };
                });
            return await this.snapshot();
        }
        catch (error) {
            await this.fail(error);
            return await this.snapshot();
        }
        finally {
            this.checking = false;
        }
    }
}
exports.PriceUpdateEngine = PriceUpdateEngine;

},
13:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizedListingTitle = normalizedListingTitle;
/** Normalize only display/punctuation differences; do not use fuzzy titles,
 * partial matches, product-category similarity, or machine-generated guesses. */
function normalizedListingTitle(text) {
    return text.normalize('NFKC').toLocaleLowerCase('en-US')
        .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
}

},
14:function(require,module,exports){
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
15:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.chromeDependencies = void 0;
const seller_mall_sync_1 = require("./seller-mall-sync");
const state_1 = require("../data/state");
const images_1 = require("../assets/images");
const config_1 = require("../shared/config");
const errors_1 = require("../shared/errors");
const paths_1 = require("../shared/paths");
const OWNERSHIP_KEY = 'topSalesManagerOwnedTabs';
let epoch;
function sessionId() {
    return epoch ??= (async () => {
        const stored = await chrome.storage.session.get('topSalesManagerBrowserSession');
        if (typeof stored.topSalesManagerBrowserSession === 'string')
            return stored.topSalesManagerBrowserSession;
        const value = crypto.randomUUID();
        await chrome.storage.session.set({ topSalesManagerBrowserSession: value });
        return value;
    })();
}
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
function timeout(promise, ms, code, message) {
    let timer;
    return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new errors_1.AppError(code, message)), ms); })]).finally(() => clearTimeout(timer));
}
async function getTab(tabId) {
    try {
        return await chrome.tabs.get(tabId);
    }
    catch {
        throw new errors_1.AppError('WORK_TAB_CLOSED', 'The required Chrome tab is no longer open.');
    }
}
function supportedUrl(value) {
    try {
        const url = new URL(value ?? '');
        return url.origin === config_1.TEMU_ORIGIN && ['/products.html', '/product-info.html'].includes(url.pathname);
    }
    catch {
        return false;
    }
}
async function readyTab(tabId) {
    const deadline = Date.now() + 45_000;
    while (Date.now() < deadline) {
        const tab = await getTab(tabId);
        if (tab.pendingUrl && supportedUrl(tab.pendingUrl) && !supportedUrl(tab.url)) {
            await delay(300);
            continue;
        }
        if (!tab.url || tab.url === 'about:blank') {
            await delay(300);
            continue;
        }
        if (tab.status === 'complete') {
            if (!supportedUrl(tab.url))
                throw new errors_1.AppError('TEMU_PAGE_REQUIRED', 'Sign in to Temu Seller Center, then return to Products or the product editor.');
            return tab;
        }
        await delay(300);
    }
    throw new errors_1.AppError('PAGE_LOAD_TIMEOUT', 'The Temu page did not finish loading. Keep the tab open and try again.');
}
async function ensureContent(tabId) {
    await readyTab(tabId);
    const probe = { channel: 'top-sales-manager/content', runId: 'probe', commandId: 'probe', action: { type: 'PING' } };
    try {
        const response = await timeout(chrome.tabs.sendMessage(tabId, probe), 5000, 'CONTENT_NOT_READY', 'Content script is not ready.');
        if (response?.ok && response.data?.text === config_1.APP_VERSION)
            return;
    }
    catch { /* Only a read-only probe is retried. Mutation commands are never replayed here. */ }
    try {
        await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'], world: 'ISOLATED' });
    }
    catch {
        throw new errors_1.AppError('CONTENT_INJECTION_FAILED', 'Cannot connect to this Temu page. Reload the page, then retry.');
    }
    const response = await timeout(chrome.tabs.sendMessage(tabId, probe), 5000, 'CONTENT_NOT_READY', 'The page adapter did not start. Reload the page and retry.');
    if (!response?.ok)
        throw new errors_1.AppError('CONTENT_NOT_READY', 'The page adapter did not start. Reload the page and retry.');
    if (response.data?.text !== config_1.APP_VERSION)
        throw new errors_1.AppError('CONTENT_VERSION_MISMATCH', 'This page still has an older extension adapter. Refresh the Products page, then use Check result for any unresolved Submit.');
}
function assertEditorTab(tab, goodsId) {
    const sameEditor = (value) => {
        try {
            const url = new URL(value ?? '');
            return url.origin === config_1.TEMU_ORIGIN && url.pathname === '/product-info.html' && url.searchParams.get('goods_id') === goodsId;
        }
        catch {
            return false;
        }
    };
    if (!sameEditor(tab.url) || (tab.pendingUrl && !sameEditor(tab.pendingUrl)))
        throw new errors_1.AppError('EDITOR_TAB_CHANGED', `The processing tab is not editing Goods ID ${goodsId}.`, 'The extension will not modify this tab or open another product.');
}
/** Read the rendered editor form, NOT just ?tab=1. Temu sometimes restores
 * tab 5 during hydration even when Chrome originally opened a tab=1 URL. */
async function editorFormStep(tabId, goodsId) {
    assertEditorTab(await readyTab(tabId), goodsId);
    await ensureContent(tabId);
    const probe = { channel: 'top-sales-manager/content', runId: 'probe', commandId: 'probe-form', action: { type: 'PING' } };
    const result = await timeout(chrome.tabs.sendMessage(tabId, probe), 5_000, 'EDITOR_FORM_NOT_READY', 'Cannot read the current Temu editor step.');
    if (!result?.ok || result.data?.text !== config_1.APP_VERSION)
        throw new errors_1.AppError('CONTENT_VERSION_MISMATCH', 'The Temu editor adapter is not up to date. Reload the editor tab.');
    return result.data?.currentTab;
}
async function formStepAfterHydration(tabId, goodsId, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        try {
            const step = await editorFormStep(tabId, goodsId);
            if (step !== undefined)
                return step;
        }
        catch (error) {
            if (!(error instanceof errors_1.AppError) || !['EDITOR_FORM_NOT_READY', 'CONTENT_NOT_READY', 'PAGE_LOAD_TIMEOUT', 'CONTENT_INJECTION_FAILED'].includes(error.code))
                throw error;
        }
        await delay(350);
    }
    return undefined;
}
/** Double-check that the visible tab-1 form is stable before any title edit. */
async function waitForDescription(tabId, goodsId, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    let stableSince = 0;
    while (Date.now() < deadline) {
        let step;
        try {
            step = await editorFormStep(tabId, goodsId);
        }
        catch (error) {
            if (!(error instanceof errors_1.AppError) || !['EDITOR_FORM_NOT_READY', 'CONTENT_NOT_READY', 'PAGE_LOAD_TIMEOUT', 'CONTENT_INJECTION_FAILED'].includes(error.code))
                throw error;
        }
        if (step === 1) {
            stableSince ||= Date.now();
            if (Date.now() - stableSince >= 700)
                return true;
        }
        else
            stableSince = 0;
        await delay(300);
    }
    return false;
}
/** One-time initial editor normalization. Safe to repeat on a resumed
 * description step; NEVER runs after Submit or touches other Goods IDs. */
async function ensureDescriptionForm(tabId, goodsId) {
    const current = await formStepAfterHydration(tabId, goodsId, 20_000);
    if (current === undefined)
        throw new errors_1.AppError('EDITOR_FORM_NOT_READY', 'Temu has not rendered an identifiable product form.', 'The queue is paused; check the editor tab before retrying.');
    if (current === 1 && await waitForDescription(tabId, goodsId, 1_800))
        return;
    // Prefer the visible five-step navigation to avoid discarding any UI state.
    // A full-page navigation can disconnect the message port; verify the final
    // form instead of assuming failure or replaying the business command.
    try {
        await ensureContent(tabId);
        const request = { channel: 'top-sales-manager/content', runId: 'navigation', commandId: `tab-one:${goodsId}`, action: { type: 'NAVIGATE_DESCRIPTION', goodsId } };
        const result = await timeout(chrome.tabs.sendMessage(tabId, request), 6_000, 'EDITOR_NAVIGATION_INTERRUPTED', 'Temu changed the page while switching to Product description.');
        if (result?.ok && result.data?.clicked && await waitForDescription(tabId, goodsId, 8_000))
            return;
        if (result?.ok && result.data?.currentTab === 1 && await waitForDescription(tabId, goodsId, 1_800))
            return;
        // No safe navigation control was identified: fall back to the known route.
    }
    catch (error) {
        if (error instanceof errors_1.AppError && ['EDITOR_TAB_CHANGED', 'GOODS_ID_MISMATCH', 'CONTENT_VERSION_MISMATCH'].includes(error.code))
            throw error;
        // Navigation may unload the adapter before its acknowledgement; we check
        // the real page after that uncertain but harmless navigation attempt.
        if (await waitForDescription(tabId, goodsId, 5_000))
            return;
    }
    // Temu's supported editor URLs include ?tab=1. Do not alter goods_id,
    // add_method, click_type, or any unrelated query parameter.
    for (let attempt = 0; attempt < 2; attempt++) {
        const tab = await readyTab(tabId);
        assertEditorTab(tab, goodsId);
        const target = new URL(tab.url);
        target.searchParams.set('tab', '1');
        if (target.href === tab.url)
            await chrome.tabs.reload(tabId);
        else
            await chrome.tabs.update(tabId, { url: target.href });
        await delay(500);
        if (await waitForDescription(tabId, goodsId, 12_000))
            return;
    }
    throw new errors_1.AppError('DESCRIPTION_TAB_UNAVAILABLE', 'Temu keeps opening another editor step instead of Product description.', 'No Product name or images were changed. The queue is paused; leave this editor tab open for inspection.');
}
async function send(tabId, request) {
    try {
        await ensureContent(tabId);
        if (request.action.type === 'DESCRIBE')
            await ensureDescriptionForm(tabId, request.action.goodsId);
    }
    catch (error) {
        // No mutation request has been sent when the adapter connection itself fails.
        if (['SUBMIT', 'PRICE_SUBMIT', 'PRICE_CONFIRM'].includes(request.action.type))
            return { ok: false, data: { clicked: false }, error: (0, errors_1.toIssue)(error) };
        throw error;
    }
    try {
        const result = await timeout(chrome.tabs.sendMessage(tabId, request), request.action.type === 'CHECK_SUBMISSION' ? 30_000 : 180_000, 'MESSAGE_TIMEOUT', 'The page operation did not return in time. Check its current state before retrying.');
        if (!result || typeof result.ok !== 'boolean')
            throw new errors_1.AppError('CONTENT_RESPONSE_INVALID', 'The page adapter returned an invalid response.');
        return result;
    }
    catch (error) {
        if (error instanceof errors_1.AppError)
            throw error;
        throw new errors_1.AppError('COMMAND_INTERRUPTED', 'The page changed or disconnected while processing the command. Its result must be checked before retrying.');
    }
}
async function owners() {
    const result = await chrome.storage.local.get(OWNERSHIP_KEY);
    return Array.isArray(result[OWNERSHIP_KEY]) ? result[OWNERSHIP_KEY] : [];
}
async function openWork(owner) {
    const records = await owners(), currentSession = await sessionId();
    const previous = records.find(row => row.runId === owner.runId && row.itemKey === owner.itemKey && row.goodsId === owner.goodsId && row.sessionId === currentSession);
    if (previous) {
        try {
            const tab = await chrome.tabs.get(previous.tabId), url = new URL(tab.pendingUrl ?? tab.url ?? '');
            if (url.origin === config_1.TEMU_ORIGIN && url.pathname === '/product-info.html' && url.searchParams.get('goods_id') === owner.goodsId)
                return previous.tabId;
        }
        catch { /* The recorded tab no longer exists; create a new owned tab. */ }
    }
    const tab = await chrome.tabs.create({ windowId: owner.windowId, url: (0, paths_1.productUrl)(owner.goodsId), active: true });
    if (tab.id === undefined)
        throw new errors_1.AppError('TAB_CREATE_FAILED', 'Chrome could not create the processing tab.');
    records.push({ ...owner, tabId: tab.id, createdAt: new Date().toISOString(), sessionId: currentSession });
    await chrome.storage.local.set({ [OWNERSHIP_KEY]: records });
    // Return the ID immediately so it is durable before waiting for page hydration.
    return tab.id;
}
async function closeWork(tabId, owner) {
    const records = await owners();
    const record = records.find(row => row.tabId === tabId && row.runId === owner.runId && row.itemKey === owner.itemKey && row.goodsId === owner.goodsId);
    let tab;
    try {
        tab = await chrome.tabs.get(tabId);
    }
    catch { /* Already closed after confirmed submission. */ }
    let outcome = 'already-closed';
    if (tab) {
        if (!record)
            throw new errors_1.AppError('TAB_OWNERSHIP_UNKNOWN', 'The extension cannot verify ownership of this tab; it will not close it.');
        // Reloading the extension also clears storage.session. A verified Submit
        // must not get stuck on the old epoch, and an old ID must never close a
        // current (possibly unrelated) tab. Leave it open and report that outcome.
        if (record.sessionId !== await sessionId())
            outcome = 'kept-open';
        else {
            if (!(0, paths_1.matchesOwnedWorkTab)(tab.url, owner.goodsId) || (tab.pendingUrl && !(0, paths_1.matchesOwnedWorkTab)(tab.pendingUrl, owner.goodsId)))
                throw new errors_1.AppError('TAB_CHANGED', 'The processing tab now shows or is opening another page. Close it manually, then retry the closing step.');
            try {
                await chrome.tabs.remove(tabId);
                outcome = 'closed';
            }
            catch (error) {
                // A real close can race the cleanup click. Absence is only cleanup,
                // never used by the coordinator as submission evidence.
                try {
                    await chrome.tabs.get(tabId);
                }
                catch {
                    tab = undefined;
                }
                if (tab)
                    throw error;
            }
        }
    }
    // Preserve the old-epoch record for an idempotent retry if the worker stops
    // before saving its cleanup checkpoint. It cannot authorize a current tab.
    if (outcome === 'kept-open')
        return outcome;
    await chrome.storage.local.set({ [OWNERSHIP_KEY]: records.filter(row => !(row.tabId === tabId && row.runId === owner.runId)) });
    return outcome;
}
async function ensureAnchor(windowId, options = {}) {
    const existing = await chrome.tabs.query({ windowId, url: `${config_1.TEMU_ORIGIN}/products.html*` });
    const eligible = existing.filter(tab => tab.id !== options.excludeTabId && (0, paths_1.isProductsUrl)(tab.url));
    const found = eligible.find(tab => tab.id === options.preferredTabId) ?? eligible[0];
    if (found?.id !== undefined) {
        if (options.refresh) {
            // Recheck immediately before reload so a user navigating an anchor into
            // an edit form cannot lose unsaved data through this verification path.
            const current = await getTab(found.id);
            if (!(0, paths_1.isProductsUrl)(current.url) || (current.pendingUrl && !(0, paths_1.isProductsUrl)(current.pendingUrl)))
                throw new errors_1.AppError('PAGE_NAVIGATED', 'The Products verification tab changed. Retrying on another Products tab.');
            await chrome.tabs.reload(found.id);
        }
        return found.id;
    }
    const tab = await chrome.tabs.create({ windowId, url: `${config_1.TEMU_ORIGIN}/products.html`, active: false });
    if (tab.id === undefined)
        throw new errors_1.AppError('ANCHOR_TAB_FAILED', 'Cannot open the Products page.');
    return tab.id;
}
/** Keep only a bounded, explicitly started operation alive; there is no idle keep-alive. */
async function lease(job) {
    const heartbeat = setInterval(() => { void chrome.runtime.getPlatformInfo().catch(() => undefined); }, 20_000);
    try {
        return await job();
    }
    finally {
        clearInterval(heartbeat);
    }
}
exports.chromeDependencies = {
    verifySellerMall: async (mallId, windowId) => {
        // Use the ORIGINAL saved target Products tab. An editor tab does not prove
        // which Mall is active; the Products page is the only identity anchor.
        const saved = await chrome.storage.local.get('topSalesManagerTargetSnapshot');
        const target = saved.topSalesManagerTargetSnapshot;
        if (!target?.tabId || target.windowId !== windowId || target.sellerMallId !== mallId)
            throw new errors_1.AppError('SELLER_MALL_ANCHOR_LOST', 'Cannot verify the locked Seller Mall for this batch; stop before changing products.');
        if (await (0, seller_mall_sync_1.sellerTabIsClosed)(target.tabId)) {
            const replacement = await (0, seller_mall_sync_1.replacementSellerTab)({ sellerMallId: mallId, windowId, excludeTabId: target.tabId });
            if (!replacement)
                throw new errors_1.AppError('SELLER_MALL_ANCHOR_LOST', 'Tab Seller đã đóng và không tìm thấy tab dự phòng cùng shop để xác minh Mall ID.');
            // Only change the read-only identity anchor; never alter the batch Mall,
            // targets, submission ledger, Goods IDs or Chrome-owned editor tabs.
            await chrome.storage.local.set({ 'topSalesManagerTargetSnapshot': { ...target, tabId: replacement.tabId } });
            return;
        }
        await (0, seller_mall_sync_1.requireSellerShopTab)({ tabId: target.tabId, windowId, sellerMallId: mallId });
    },
    read: state_1.readState, write: state_1.writeState, prepareImage: images_1.prepareMainImage, ensureAnchor, openWork, send, closeWork, lease, delay,
    now: () => Date.now(), uuid: () => crypto.randomUUID(),
    readSubmissionTab: async (tabId, owner) => {
        try {
            const tab = await chrome.tabs.get(tabId), records = await owners();
            return tab.windowId === owner.windowId && records.some(row => row.tabId === tabId && row.windowId === owner.windowId && row.runId === owner.runId
                && row.itemKey === owner.itemKey && row.goodsId === owner.goodsId)
                && (0, paths_1.matchesOwnedWorkTab)(tab.url, owner.goodsId)
                && (!tab.pendingUrl || (0, paths_1.matchesOwnedWorkTab)(tab.pendingUrl, owner.goodsId));
        }
        catch {
            return false;
        }
    },
    workTabExists: async (tabId, goodsId, editorOnly = false) => {
        try {
            const currentSession = await sessionId(), records = await owners();
            const tab = await chrome.tabs.get(tabId);
            return records.some(row => row.tabId === tabId && row.goodsId === goodsId && row.sessionId === currentSession)
                && (0, paths_1.matchesOwnedWorkTab)(tab.url, goodsId) && (!tab.pendingUrl || (0, paths_1.matchesOwnedWorkTab)(tab.pendingUrl, goodsId))
                && (!editorOnly || (!(0, paths_1.isProductsUrl)(tab.url) && !(0, paths_1.isProductsUrl)(tab.pendingUrl)));
        }
        catch {
            return false;
        }
    }
};

},
16:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.readTemuMallIdentityInMainWorld = readTemuMallIdentityInMainWorld;
exports.readCurrentSellerMall = readCurrentSellerMall;
exports.requireSellerShopTab = requireSellerShopTab;
exports.sellerTabsWithLiveMall = sellerTabsWithLiveMall;
exports.replacementSellerTab = replacementSellerTab;
exports.sellerTabIsClosed = sellerTabIsClosed;
const errors_1 = require("../shared/errors");
const history_1 = require("../listings/history");
const products_tab_1 = require("../seller/products-tab");
/** Read from Temu's own page global in MAIN world. No DOM scraping or
 * persistence of credentials/cookies/other rawData is needed. This function
 * MUST be self-contained: Chrome serializes it into the site's JS world. */
function readTemuMallIdentityInMainWorld() {
    try {
        const raw = window.rawData;
        const info = raw?.store?.layoutData?.mallData?.mallInfo;
        const id = typeof info?.mallId === 'string' ? info.mallId.trim() :
            typeof info?.mallId === 'number' && Number.isSafeInteger(info.mallId) ? String(info.mallId) : '';
        const name = typeof info?.mallName === 'string' ? info.mallName.trim().replace(/\s+/g, ' ').slice(0, 100) : '';
        if (!/^\d{1,40}$/.test(id) || !name)
            return null;
        return { mallId: id, mallName: name };
    }
    catch {
        return null;
    }
}
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
async function ensureTab(tabId, windowId) {
    let tab;
    try {
        tab = await chrome.tabs.get(tabId);
    }
    catch {
        throw new errors_1.AppError('SELLER_TAB_CLOSED', 'The Seller Products tab was closed. Reopen it and sync again.');
    }
    if (tab.windowId !== windowId || !(0, products_tab_1.isSellerProductsUrl)(tab.url) ||
        (tab.pendingUrl && !(0, products_tab_1.isSellerProductsUrl)(tab.pendingUrl)))
        throw new errors_1.AppError('SELLER_TAB_CHANGED', 'The selected tab is no longer the same Seller Products page.');
}
async function sample(tabId, windowId) {
    await ensureTab(tabId, windowId);
    let result;
    try {
        result = await chrome.scripting.executeScript({ target: { tabId, allFrames: false }, world: 'MAIN',
            func: readTemuMallIdentityInMainWorld });
    }
    catch {
        throw new errors_1.AppError('SELLER_MALL_READ_FAILED', 'Cannot read current Seller Mall from Temu page data. Refresh Products and try again.');
    }
    await ensureTab(tabId, windowId);
    const info = result?.[0]?.result;
    if (!info || !/^\d{1,40}$/.test(info.mallId) || !info.mallName)
        throw new errors_1.AppError('SELLER_MALL_NOT_READY', 'Temu has not exposed a valid current Mall ID and name on Products yet. No shop was selected.');
    return { mallId: info.mallId, mallName: info.mallName };
}
/** Never trust tab ID as a Mall ID. Double-sample page state to avoid the
 * transition window while the user is switching Temu stores. Fail closed. */
async function readCurrentSellerMall(tabId, windowId) {
    if (!Number.isSafeInteger(tabId) || tabId <= 0 || !Number.isSafeInteger(windowId) || windowId < 0)
        throw new errors_1.AppError('SELLER_TAB_REQUIRED', 'Choose an open Seller Products tab.');
    const first = await sample(tabId, windowId);
    await delay(400);
    const second = await sample(tabId, windowId);
    if (first.mallId !== second.mallId || first.mallName !== second.mallName)
        throw new errors_1.AppError('SELLER_MALL_SWITCHING', 'Temu is switching stores. Wait for Products to finish loading; no Seller data was used.');
    return { tabId, windowId, sellerMallId: second.mallId, shopLabel: second.mallName,
        observedAt: new Date().toISOString(), identitySource: 'temu-page' };
}
/** Re-read current page on EVERY sensitive operation. No cached/manual Tab→Mall
 * binding can be reused after Switch stores on the same products.html URL. */
async function requireSellerShopTab(input) {
    const current = await readCurrentSellerMall(input.tabId, input.windowId);
    if (input.sellerMallId !== undefined && current.sellerMallId !== (0, history_1.requireSellerMallId)(input.sellerMallId))
        throw new errors_1.AppError('SELLER_SHOP_CHANGED', `Seller tab is now ${current.shopLabel} (Mall ${current.sellerMallId}), not Mall ${input.sellerMallId}. Existing queue and scan remain scoped to their original Mall.`);
    return current;
}
async function sellerTabsWithLiveMall() {
    const tabs = await (0, products_tab_1.openSellerProductsTabs)();
    return { tabs: await Promise.all(tabs.map(async (tab) => {
            try {
                return { ...tab, identity: await readCurrentSellerMall(tab.id, tab.windowId), syncState: 'ready' };
            }
            catch (error) {
                return { ...tab, syncState: 'unavailable',
                    syncError: error instanceof errors_1.AppError ? `${error.code}: ${error.message}` : 'Seller Mall is temporarily unavailable.' };
            }
        })) };
}
/** Recover from a CLOSED Products tab only. Rebind using another open tab
 * whose live Temu Mall ID is independently verified as the SAME Mall. Never
 * recover a tab that merely switched stores or navigated elsewhere. */
async function replacementSellerTab(input) {
    const mall = (0, history_1.requireSellerMallId)(input.sellerMallId);
    const available = (await (0, products_tab_1.openSellerProductsTabs)()).filter(tab => tab.id !== input.excludeTabId &&
        (input.windowId === undefined || tab.windowId === input.windowId));
    for (const tab of available) {
        try {
            const identity = await readCurrentSellerMall(tab.id, tab.windowId);
            if (identity.sellerMallId === mall)
                return identity;
        }
        catch { /* An inaccessible/newly loading tab cannot be used as a fallback. */ }
    }
    return undefined;
}
/** Query Chrome directly: do not use cached tab availability. */
async function sellerTabIsClosed(tabId) {
    try {
        await chrome.tabs.get(tabId);
        return false;
    }
    catch {
        return true;
    }
}

},
17:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isSellerProductsUrl = isSellerProductsUrl;
exports.openSellerProductsTabs = openSellerProductsTabs;
const config_1 = require("../shared/config");
/** A Chrome tab is only a reading surface, never a shop identity. */
function isSellerProductsUrl(value) {
    try {
        const url = new URL(value ?? '');
        return url.origin === config_1.TEMU_ORIGIN && url.pathname === '/products.html';
    }
    catch {
        return false;
    }
}
async function openSellerProductsTabs() {
    const tabs = await chrome.tabs.query({});
    return tabs.filter(tab => tab.id !== undefined && tab.windowId !== undefined && isSellerProductsUrl(tab.url) &&
        (!tab.pendingUrl || isSellerProductsUrl(tab.pendingUrl)))
        .map(tab => ({ id: tab.id, windowId: tab.windowId, title: tab.title ?? 'Seller Products', url: tab.url }));
}

},
18:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.detectImageMime = detectImageMime;
exports.validateImageDimensions = validateImageDimensions;
exports.requiredImageOrigins = requiredImageOrigins;
exports.bytesToBase64 = bytesToBase64;
exports.prepareMainImage = prepareMainImage;
const config_1 = require("../shared/config");
const errors_1 = require("../shared/errors");
const local_1 = require("./local");
const paths_1 = require("./paths");
const IMAGE_TIMEOUT_MS = 25_000;
function detectImageMime(bytes) {
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
        return 'image/jpeg';
    if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value))
        return 'image/png';
    const ascii = (from, to) => String.fromCharCode(...bytes.subarray(from, to));
    if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP')
        return 'image/webp';
    if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d)
        return 'image/bmp';
    if (bytes.length >= 16 && ascii(4, 8) === 'ftyp') {
        const boxLength = Math.min(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0), bytes.length, 256);
        if (['avif', 'avis'].includes(ascii(8, 12)))
            return 'image/avif';
        for (let offset = 16; offset + 4 <= boxLength; offset += 4)
            if (['avif', 'avis'].includes(ascii(offset, offset + 4)))
                return 'image/avif';
    }
    throw new errors_1.AppError('IMAGE_FORMAT_UNSUPPORTED', 'The file is not a supported image. Use JPG, PNG, WEBP, BMP or AVIF.', 'HTML pages and SVG files cannot be used as carousel images.');
}
function validateImageDimensions(width, height) {
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0)
        throw new errors_1.AppError('IMAGE_DECODE_FAILED', 'The image does not have readable dimensions.');
    if (width !== height)
        throw new errors_1.AppError('IMAGE_ASPECT_RATIO', 'The Main image must have a 1:1 aspect ratio.', `Actual size: ${width} × ${height}px. Prepare a square image.`);
    if (width < config_1.MIN_IMAGE_EDGE || height < config_1.MIN_IMAGE_EDGE)
        throw new errors_1.AppError('IMAGE_TOO_SMALL', `The Main image must be at least ${config_1.MIN_IMAGE_EDGE} × ${config_1.MIN_IMAGE_EDGE}px.`, `Actual size: ${width} × ${height}px.`);
    if (width * height > 64_000_000)
        throw new errors_1.AppError('IMAGE_DIMENSIONS_TOO_LARGE', 'The image exceeds the 64-megapixel processing limit. Resize it before uploading.');
}
function requiredImageOrigins(items) {
    return [...new Set(items.filter(item => item.imageSource === 'URL').flatMap(item => item.images.slice(0, config_1.IMAGES_PER_ITEM).map(paths_1.imageOriginPattern)))];
}
function safeReference(url) { return `${url.origin}${url.pathname}`; }
async function checkOrigin(url) {
    const origin = `${url.origin}/*`;
    if (!(await chrome.permissions.contains({ origins: [origin] }))) {
        throw new errors_1.AppError('IMAGE_HOST_PERMISSION', `Read access is required for ${url.hostname}.`, 'Grant access to the image host in the panel, then retry this item.');
    }
}
async function boundedBytes(response) {
    const declared = Number(response.headers.get('content-length') || 0);
    if (declared > config_1.MAX_IMAGE_BYTES)
        throw new errors_1.AppError('IMAGE_TOO_LARGE', 'The Main image exceeds the 5 MB limit.');
    if (!response.body)
        throw new errors_1.AppError('IMAGE_EMPTY', 'The image response was empty.');
    const reader = response.body.getReader(), parts = [];
    let size = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done)
                break;
            size += value.byteLength;
            if (size > config_1.MAX_IMAGE_BYTES) {
                await reader.cancel();
                throw new errors_1.AppError('IMAGE_TOO_LARGE', 'The Main image exceeds the 5 MB limit.');
            }
            parts.push(value);
        }
    }
    finally {
        reader.releaseLock();
    }
    if (!size)
        throw new errors_1.AppError('IMAGE_EMPTY', 'The image response was empty.');
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const part of parts) {
        bytes.set(part, offset);
        offset += part.length;
    }
    return bytes;
}
async function downloadImage(value, goodsId) {
    // Normalize at download time too: this covers products saved by previous
    // extension versions before the database stored canonical URLs.
    let current = (0, paths_1.validateImageUrl)((0, paths_1.normalizeTemuProductImageUrl)(value));
    await checkOrigin(current);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), IMAGE_TIMEOUT_MS);
    try {
        for (let redirects = 0; redirects <= 3; redirects++) {
            const response = await fetch(current.href, { credentials: 'omit', cache: 'no-store', redirect: 'manual', signal: controller.signal, referrerPolicy: 'no-referrer' });
            // Fetch can hide Location on an opaque redirect. Never follow an uninspectable destination.
            if (response.type === 'opaqueredirect')
                throw new errors_1.AppError('IMAGE_DIRECT_URL_REQUIRED', 'This image link redirects to another location. Use the final direct HTTPS image URL.', safeReference(current));
            if (response.status >= 300 && response.status < 400) {
                const location = response.headers.get('location');
                if (!location || redirects === 3)
                    throw new errors_1.AppError('IMAGE_DIRECT_URL_REQUIRED', 'The image link has too many redirects or no readable destination. Use a direct image URL.');
                current = (0, paths_1.validateImageUrl)(new URL(location, current).href);
                await checkOrigin(current);
                continue;
            }
            if (!response.ok)
                throw new errors_1.AppError('IMAGE_HTTP_ERROR', `The image host returned HTTP ${response.status}.`, safeReference(current));
            if (response.url) {
                current = (0, paths_1.validateImageUrl)(response.url);
                await checkOrigin(current);
            }
            const mime = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
            if (mime === 'text/html' || mime === 'application/xhtml+xml' || mime === 'image/svg+xml')
                throw new errors_1.AppError('IMAGE_URL_NOT_IMAGE', 'The URL returned a web page or SVG instead of a supported raster image.', safeReference(current));
            const bytes = await boundedBytes(response);
            const actualMime = detectImageMime(bytes);
            let fileName = `${goodsId}-01-main`;
            try {
                fileName = decodeURIComponent(current.pathname.split('/').pop() || fileName);
            }
            catch { /* Use a safe fallback if percent encoding is malformed. */ }
            return new File([bytes.buffer], fileName, { type: actualMime });
        }
        throw new errors_1.AppError('IMAGE_DIRECT_URL_REQUIRED', 'Use a direct HTTPS image URL.');
    }
    catch (error) {
        if (error instanceof errors_1.AppError)
            throw error;
        if (controller.signal.aborted)
            throw new errors_1.AppError('IMAGE_TIMEOUT', 'Downloading the Main image timed out.', safeReference(current));
        throw new errors_1.AppError('IMAGE_DOWNLOAD_FAILED', 'Could not download the Main image.', `Check host access and the direct image URL on ${current.hostname}.`);
    }
    finally {
        clearTimeout(timeout);
    }
}
function bytesToBase64(bytes) {
    const chunks = [];
    for (let offset = 0; offset < bytes.length; offset += 32_768)
        chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 32_768)));
    return btoa(chunks.join(''));
}
function uploadName(name, goodsId, mime) {
    const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/bmp': 'bmp', 'image/avif': 'avif' };
    const stem = name.replace(/\.[^.]*$/, '').replace(/[\u0000-\u001f\\/:*?"<>|]/g, '_').slice(0, 120) || `${goodsId}-01-main`;
    return `${stem}.${extensions[mime]}`;
}
async function prepareMainImage(item) {
    let file;
    if (item.imageSource === 'LOCAL')
        file = await (0, local_1.readLocalImage)(item.images[0] || '', item.goodsId);
    else if (item.imageSource === 'URL' && item.images[0])
        file = await downloadImage(item.images[0], item.goodsId);
    else
        throw new errors_1.AppError('IMAGE_SOURCE_INVALID', 'This item does not have a valid image source and reference.');
    if (!file.size)
        throw new errors_1.AppError('IMAGE_EMPTY', 'The Main image file is empty.');
    if (file.size > config_1.MAX_IMAGE_BYTES)
        throw new errors_1.AppError('IMAGE_TOO_LARGE', 'The Main image exceeds the 5 MB limit.');
    const buffer = await file.arrayBuffer(), bytes = new Uint8Array(buffer), mime = detectImageMime(bytes);
    if (typeof createImageBitmap !== 'function')
        throw new errors_1.AppError('IMAGE_DECODER_UNAVAILABLE', 'The browser cannot decode the Main image in the extension worker. Use a current desktop Chrome version.');
    let bitmap;
    try {
        bitmap = await createImageBitmap(new Blob([buffer], { type: mime }));
    }
    catch {
        throw new errors_1.AppError('IMAGE_DECODE_FAILED', 'The Main image could not be decoded. Re-export it as a valid PNG or JPG.');
    }
    const width = bitmap.width, height = bitmap.height;
    bitmap.close();
    validateImageDimensions(width, height);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
    return {
        name: uploadName(file.name, item.goodsId, mime), mime, base64: bytesToBase64(bytes), size: file.size, width, height,
        sha256: [...digest].map(value => value.toString(16).padStart(2, '0')).join('')
    };
}

},
19:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.chooseRootDirectory = chooseRootDirectory;
exports.getRootName = getRootName;
exports.checkRootPermission = checkRootPermission;
exports.readLocalImage = readLocalImage;
const config_1 = require("../shared/config");
const DB_NAME = 'temu-top-sales-local-files-v1';
const errors_1 = require("../shared/errors");
const paths_1 = require("./paths");
const STORE = 'handles';
function openDatabase() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, config_1.DB_VERSION);
        request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE))
            request.result.createObjectStore(STORE); };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(new errors_1.AppError('LOCAL_STORAGE_FAILED', 'Could not open the saved-folder database.'));
        request.onblocked = () => reject(new errors_1.AppError('LOCAL_STORAGE_BLOCKED', 'Close other extension pages and try choosing the folder again.'));
    });
}
async function readRoot() {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE, 'readonly');
        const request = transaction.objectStore(STORE).get(config_1.LOCAL_ROOT_KEY);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(new errors_1.AppError('LOCAL_STORAGE_FAILED', 'Could not read the selected root folder.'));
        transaction.oncomplete = () => db.close();
        transaction.onabort = () => { db.close(); reject(new errors_1.AppError('LOCAL_STORAGE_FAILED', 'Reading the selected folder was interrupted.')); };
    });
}
async function saveRoot(handle) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE, 'readwrite');
        transaction.objectStore(STORE).put(handle, config_1.LOCAL_ROOT_KEY);
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onabort = transaction.onerror = () => { db.close(); reject(new errors_1.AppError('LOCAL_STORAGE_FAILED', 'Could not remember the selected folder.')); };
    });
}
/** Invoke directly from the folder button's click handler so the picker has user activation. */
async function chooseRootDirectory() {
    const picker = globalThis.showDirectoryPicker;
    if (!picker)
        throw new errors_1.AppError('FOLDER_PICKER_UNAVAILABLE', 'This Chrome context does not support folder selection. Use the full-page extension Dashboard in desktop Chrome.');
    let handle;
    try {
        handle = await picker.call(globalThis, { id: 'listing-queue-root', mode: 'read' });
    }
    catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError')
            throw new errors_1.AppError('FOLDER_SELECTION_CANCELLED', 'Folder selection was cancelled.');
        throw new errors_1.AppError('FOLDER_PERMISSION_DENIED', 'Chrome did not allow access to the selected folder. Try choosing it again.');
    }
    const granted = await handle.queryPermission({ mode: 'read' });
    if (granted !== 'granted')
        throw new errors_1.AppError('FOLDER_PERMISSION_DENIED', 'Read access to the selected folder was not granted.');
    await saveRoot(handle);
    return { name: handle.name };
}
async function getRootName() { return (await readRoot())?.name; }
async function checkRootPermission() {
    const root = await readRoot();
    if (!root)
        return false;
    try {
        return (await root.queryPermission({ mode: 'read' })) === 'granted';
    }
    catch {
        return false;
    }
}
async function readLocalImage(path, goodsId) {
    const parts = (0, paths_1.validateLocalPath)(path, goodsId);
    const root = await readRoot();
    if (!root)
        throw new errors_1.AppError('ROOT_FOLDER_REQUIRED', 'Choose the root folder containing the Goods ID folders.');
    if ((await root.queryPermission({ mode: 'read' })) !== 'granted') {
        throw new errors_1.AppError('ROOT_PERMISSION_REQUIRED', 'Read access to the root folder is no longer granted.', 'Choose the root folder again in the panel.');
    }
    try {
        let directory = root;
        if (!parts.length) {
            const folder = await root.getDirectoryHandle(goodsId);
            const matches = [];
            for await (const [name, entry] of folder.entries()) {
                if (entry.kind === 'file' && /^01-main\.(?:jpe?g|png|webp|bmp|avif)$/i.test(name))
                    matches.push(name);
            }
            if (!matches.length)
                throw new errors_1.AppError('IMAGE_NOT_FOUND', 'No 01-main image was found in the Goods ID folder.', `${goodsId}/01-main.png`);
            if (matches.length !== 1)
                throw new errors_1.AppError('IMAGE_AMBIGUOUS', 'More than one 01-main image exists. Specify the exact file in the Images column.', matches.join(', '));
            return await (await folder.getFileHandle(matches[0])).getFile();
        }
        for (const folder of parts.slice(0, -1))
            directory = await directory.getDirectoryHandle(folder);
        return await (await directory.getFileHandle(parts[parts.length - 1])).getFile();
    }
    catch (error) {
        if (error instanceof errors_1.AppError)
            throw error;
        if (error instanceof DOMException && error.name === 'NotAllowedError')
            throw new errors_1.AppError('ROOT_PERMISSION_REQUIRED', 'Read access to the root folder was revoked. Choose it again.');
        throw new errors_1.AppError('IMAGE_NOT_FOUND', 'Cannot read the specified image under the selected root folder.', parts.length ? parts.join('/') : `${goodsId}/01-main.*`);
    }
}

},
20:function(require,module,exports){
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
21:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.databaseConnectionRevision = databaseConnectionRevision;
exports.saveScan = saveScan;
exports.saveCapturedProduct = saveCapturedProduct;
exports.saveImageSelection = saveImageSelection;
exports.productsAll = productsAll;
exports.saveSuggestedBaseOverride = saveSuggestedBaseOverride;
exports.deleteLibraryProducts = deleteLibraryProducts;
exports.scanSessions = scanSessions;
exports.addBatch = addBatch;
exports.listingsForMall = listingsForMall;
exports.allListingHistory = allListingHistory;
exports.saveListingHistory = saveListingHistory;
exports.exportBackup = exportBackup;
const config_1 = require("../shared/config");
const errors_1 = require("../shared/errors");
const history_1 = require("../listings/history");
const competitor_1 = require("../pricing/competitor");
const product_merge_1 = require("./product-merge");
const PRODUCTS = 'products', SESSIONS = 'scanSessions', BATCHES = 'batches', LISTINGS = 'listingHistory';
let connection;
let activeDatabase;
let connectionRevision = 0;
/** Allows the receipt synchronizer to re-check durable receipts after a DB reset. */
function databaseConnectionRevision() { return connectionRevision; }
/** When a user deletes this extension's IndexedDB through DevTools, a cached
 * IDBDatabase may be closed even though the MV3 service worker is still alive.
 * Only invalidate a connection owned by this module; never delete/rebuild an
 * existing database, which may contain irreplaceable Seller receipts. */
function invalidate(db) {
    if (activeDatabase !== db)
        return;
    activeDatabase = undefined;
    connection = undefined;
    connectionRevision++;
    try {
        db.close();
    }
    catch { /* It may already be closed. */ }
}
function errorName(error) {
    return error && typeof error === 'object' && 'name' in error ? String(error.name) : 'Error';
}
function errorDetail(error) {
    return error instanceof Error ? error.message.slice(0, 240) : String(error).slice(0, 240);
}
function storageError(error) {
    if (error instanceof errors_1.AppError)
        return error;
    const name = errorName(error), detail = `${name}: ${errorDetail(error)}`;
    const messages = {
        InvalidStateError: ['DATABASE_CONNECTION_CLOSED', 'Kết nối IndexedDB đã bị đóng. Hãy thử quét lại hoặc Reload extension.'],
        NotFoundError: ['DATABASE_SCHEMA_MISSING', 'IndexedDB thiếu bảng dữ liệu cần thiết. Hãy Reload extension để kiểm tra lại.'],
        VersionError: ['DATABASE_VERSION_CONFLICT', 'Phiên bản IndexedDB không tương thích. Không tự xóa dữ liệu; hãy kiểm tra bản extension.'],
        QuotaExceededError: ['DATABASE_QUOTA_EXCEEDED', 'Chrome không đủ dung lượng lưu IndexedDB. Hãy giải phóng bộ nhớ mà không xóa lịch sử Listing.'],
        SecurityError: ['DATABASE_ACCESS_DENIED', 'Chrome đang chặn quyền truy cập IndexedDB của extension.'],
        AbortError: ['DATABASE_TRANSACTION_ABORTED', 'Giao dịch IndexedDB bị hủy. Dữ liệu quét chưa được xác nhận đã lưu.'],
        UnknownError: ['DATABASE_WRITE_FAILED', 'Chrome báo lỗi lưu IndexedDB. Hãy xem mã lỗi trong Nhật ký chẩn đoán.']
    };
    const [code, message] = messages[name] ?? ['DATABASE_OPERATION_FAILED', 'Không thể truy cập dữ liệu IndexedDB của extension.'];
    return new errors_1.AppError(code, message, detail);
}
function isStaleTransactionError(error) {
    // Only retry BEFORE a transaction is created. Never retry an ambiguous
    // write/Commit error: an accepted Submit receipt must not be duplicated.
    return ['InvalidStateError', 'NotFoundError'].includes(errorName(error));
}
function req(request) {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(storageError(request.error || new Error('IndexedDB request failed')));
    });
}
function finished(tx) {
    return new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(storageError(tx.error || new Error('IndexedDB transaction failed')));
        tx.onabort = () => reject(storageError(tx.error || new DOMException('IndexedDB transaction aborted', 'AbortError')));
    });
}
function open() {
    if (connection)
        return connection;
    let cancelled = false;
    const opening = new Promise((resolve, reject) => {
        let request;
        try {
            request = indexedDB.open(config_1.DB_NAME, config_1.DB_VERSION);
        }
        catch (error) {
            reject(storageError(error));
            return;
        }
        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(PRODUCTS)) {
                const s = db.createObjectStore(PRODUCTS, { keyPath: 'key' });
                s.createIndex('mallId', 'mallId');
            }
            if (!db.objectStoreNames.contains(SESSIONS)) {
                const s = db.createObjectStore(SESSIONS, { keyPath: 'scanId' });
                s.createIndex('capturedAt', 'capturedAt');
            }
            if (!db.objectStoreNames.contains(BATCHES))
                db.createObjectStore(BATCHES, { keyPath: 'id' });
            if (!db.objectStoreNames.contains(LISTINGS)) {
                const store = db.createObjectStore(LISTINGS, { keyPath: 'key' });
                store.createIndex('sellerMallId', 'sellerMallId');
                store.createIndex('sourceGoodsId', 'sourceGoodsId');
            }
        };
        request.onsuccess = () => {
            const db = request.result;
            if (cancelled) {
                db.close();
                return;
            }
            activeDatabase = db;
            db.onversionchange = () => invalidate(db);
            db.onclose = () => invalidate(db);
            resolve(db);
        };
        request.onerror = () => reject(storageError(request.error || new Error('Could not open IndexedDB')));
        request.onblocked = () => {
            cancelled = true;
            reject(new errors_1.AppError('DATABASE_BLOCKED', 'IndexedDB đang bị tab cũ hoặc DevTools khóa. Hãy đóng tab cũ, Reload extension và thử lại.'));
        };
    });
    const cached = opening.catch(error => {
        if (connection === cached)
            connection = undefined;
        throw error;
    });
    connection = cached;
    return cached;
}
/** Recreate a connection after an external Delete Database or version change.
 * A second failure is surfaced unchanged with a useful diagnostic error code.
 * In-flight transactions are NEVER blindly replayed. */
async function beginTransaction(stores, mode) {
    const db = await open();
    try {
        return db.transaction(stores, mode);
    }
    catch (error) {
        if (!isStaleTransactionError(error))
            throw storageError(error);
        invalidate(db);
        const reopened = await open();
        try {
            return reopened.transaction(stores, mode);
        }
        catch (nextError) {
            throw storageError(nextError);
        }
    }
}
async function saveScan(session, products) {
    const tx = await beginTransaction([PRODUCTS, SESSIONS], 'readwrite');
    const done = finished(tx);
    void done.catch(() => undefined);
    const store = tx.objectStore(PRODUCTS);
    // Queued Get requests are resolved before writes, preserving any success receipt.
    const previous = await Promise.all(products.map(p => req(store.get(p.key))));
    for (let i = 0; i < products.length; i++) {
        const p = products[i], old = previous[i];
        store.put((0, product_merge_1.mergeProduct)(old, p));
    }
    tx.objectStore(SESSIONS).put(session);
    await done;
}
/** Save one product from its detail page into the SAME products store as shop scans.
 * The single read/write transaction prevents a capture/scan race overwriting
 * image choices, manual Base or Submit metadata. */
async function saveCapturedProduct(product) {
    const tx = await beginTransaction(PRODUCTS, 'readwrite');
    const done = finished(tx);
    void done.catch(() => undefined);
    const store = tx.objectStore(PRODUCTS);
    const existing = await req(store.get(product.key));
    store.put((0, product_merge_1.mergeProduct)(existing, product));
    await done;
    return existing ? 'updated' : 'added';
}
async function saveImageSelection(sourceKey, includedUrls, mainUrl) {
    if (typeof sourceKey !== 'string' || sourceKey.length > 150 || !/^\d{1,40}:\d{1,40}$/.test(sourceKey))
        throw new errors_1.AppError('SOURCE_KEY_INVALID', 'Khóa sản phẩm không hợp lệ.');
    const tx = await beginTransaction(PRODUCTS, 'readwrite');
    const done = finished(tx);
    void done.catch(() => undefined);
    const store = tx.objectStore(PRODUCTS);
    const existing = await req(store.get(sourceKey));
    if (!existing)
        throw new errors_1.AppError('SOURCE_MISSING', 'Sản phẩm không còn trong Thư viện.');
    let updated;
    try {
        updated = (0, product_merge_1.withImageSelection)(existing, includedUrls, mainUrl, new Date().toISOString());
    }
    catch (error) {
        throw new errors_1.AppError('GALLERY_SELECTION_INVALID', error instanceof Error ? error.message : 'Bộ ảnh không hợp lệ.');
    }
    store.put(updated);
    await done;
}
async function productsAll() {
    const tx = await beginTransaction(PRODUCTS, 'readonly');
    const items = await req(tx.objectStore(PRODUCTS).getAll());
    return items.sort((a, b) => b.scannedAt.localeCompare(a.scannedAt) || a.mallId.localeCompare(b.mallId) || a.rank - b.rank);
}
/** Operator override is stored on the source product so rescan, mall switches,
 * Submit receipts cannot delete it. Null resets to Auto.
 */
async function saveSuggestedBaseOverride(sourceKey, basePrice) {
    if (typeof sourceKey !== 'string' || !sourceKey || sourceKey.length > 150)
        throw new errors_1.AppError('SOURCE_KEY_INVALID', 'Invalid source key.');
    const validated = basePrice === null ? null : (0, competitor_1.validateBaseOverride)(basePrice);
    const tx = await beginTransaction(PRODUCTS, 'readwrite');
    const done = finished(tx);
    void done.catch(() => undefined);
    const store = tx.objectStore(PRODUCTS);
    const product = await req(store.get(sourceKey));
    if (!product)
        throw new errors_1.AppError('SOURCE_MISSING', 'Product not found when saving Suggested Base.');
    const pricing = validated === null ? undefined : { manualBasePrice: validated, updatedAt: new Date().toISOString() };
    store.put({ ...product, pricing });
    await done;
}
/** Delete research records only, in one IndexedDB transaction. Listing history,
 * completion receipts, scan-session audit records and Seller queues are untouched.
 * Require every requested key to exist; never report a partial deletion as success.
 */
async function deleteLibraryProducts(keys) {
    const tx = await beginTransaction(PRODUCTS, 'readwrite');
    const done = finished(tx);
    void done.catch(() => undefined);
    const store = tx.objectStore(PRODUCTS);
    const existing = await Promise.all(keys.map(key => req(store.get(key))));
    if (existing.some(product => !product)) {
        await done;
        throw new errors_1.AppError('LIBRARY_DELETE_STALE', 'Some selected products no longer exist. Refresh the Library and select again.');
    }
    for (const key of keys)
        store.delete(key);
    await done;
    return keys.length;
}
async function scanSessions() {
    const tx = await beginTransaction(SESSIONS, 'readonly');
    const items = await req(tx.objectStore(SESSIONS).getAll());
    return items.sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
}
async function addBatch(batch) {
    const tx = await beginTransaction(BATCHES, 'readwrite');
    const done = finished(tx);
    void done.catch(() => undefined);
    tx.objectStore(BATCHES).put(batch);
    await done;
}
/** Immutable receipts for a specific Seller Mall; source key is NOT a Seller target ID. */
async function listingsForMall(sellerMallId) {
    (0, history_1.requireSellerMallId)(sellerMallId);
    const tx = await beginTransaction(LISTINGS, 'readonly');
    return req(tx.objectStore(LISTINGS).index('sellerMallId').getAll(sellerMallId));
}
async function allListingHistory() {
    const tx = await beginTransaction(LISTINGS, 'readonly');
    return req(tx.objectStore(LISTINGS).getAll());
}
/** Idempotent insert. A previously confirmed Seller/source pair is never overwritten. */
async function saveListingHistory(receipts) {
    if (!receipts.length)
        return 0;
    const unique = new Map();
    for (const r of receipts) {
        const key = (0, history_1.listingHistoryKey)(r.sellerMallId, r.sourceGoodsId);
        if (!/^\d{1,40}$/.test(r.targetGoodsId) && r.targetGoodsId !== '')
            throw new errors_1.AppError('RECEIPT_TARGET_INVALID', 'Invalid target Goods ID in listing history.');
        if (!Number.isFinite(Date.parse(r.submittedAt)))
            throw new errors_1.AppError('RECEIPT_DATE_INVALID', 'Invalid Submit date in listing history.');
        if (!unique.has(key))
            unique.set(key, { ...r, key });
    }
    const tx = await beginTransaction(LISTINGS, 'readwrite');
    const done = finished(tx);
    void done.catch(() => undefined);
    const store = tx.objectStore(LISTINGS);
    const rows = [...unique.values()];
    const previous = await Promise.all(rows.map(r => req(store.get(r.key))));
    let added = 0;
    for (let i = 0; i < rows.length; i++)
        if (!previous[i]) {
            store.put(rows[i]);
            added++;
        }
    await done;
    return added;
}
async function exportBackup() {
    const [products, sessions, listingHistory] = await Promise.all([productsAll(), scanSessions(), allListingHistory()]);
    const tx = await beginTransaction(BATCHES, 'readonly');
    const batches = await req(tx.objectStore(BATCHES).getAll());
    return JSON.stringify({ format: 'temu-top-sales-manager-backup', version: 2, exportedAt: new Date().toISOString(), products, sessions, batches, listingHistory }, null, 2);
}

},
22:function(require,module,exports){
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
23:function(require,module,exports){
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
24:function(require,module,exports){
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
25:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ACTIVE_SCAN_MODE = void 0;
exports.sortScannedRows = sortScannedRows;
exports.ACTIVE_SCAN_MODE = 'All items';
function sortScannedRows(rows) {
    return [...rows].sort((a, b) => a.rank - b.rank || a.sourceGoodsId.localeCompare(b.sourceGoodsId));
}

},
26:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseSellerBasePrice = parseSellerBasePrice;
exports.buildPriceUpdatePlan = buildPriceUpdatePlan;
/** Build an inspectable price plan from the exact Initial Listing relationship.
 * A matching title alone never creates an association or authorizes a write. */
const errors_1 = require("../shared/errors");
const competitor_1 = require("../pricing/competitor");
const title_normalize_1 = require("./title-normalize");
const inactive_restrictions_1 = require("./inactive-restrictions");
const id = (value) => typeof value === 'string' && /^\d{1,40}$/.test(value);
function parseSellerBasePrice(value) {
    if (typeof value !== 'string' || !/^\$\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/.test(value.trim()))
        return null;
    const amount = Number(value.replace(/[$,\s]/g, ''));
    return Number.isFinite(amount) && amount > 0 && amount <= 1_000_000 ? amount : null;
}
function buildPriceUpdatePlan(snapshot, receipts, sources, settings, priceReceipts = [], now = Date.now()) {
    if (snapshot?.operation !== 'price' || snapshot.view !== 'Inactive' || !snapshot.complete || !snapshot.mallIdVerified
        || !id(snapshot.sellerMallId) || !Number.isSafeInteger(snapshot.tabId) || snapshot.tabId <= 0
        || !Number.isSafeInteger(snapshot.windowId) || snapshot.windowId < 0 || !Number.isFinite(Date.parse(snapshot.capturedAt)))
        throw new errors_1.AppError('PRICE_SNAPSHOT_INVALID', 'Cần quét đầy đủ Inactive của shop đã xác minh trước khi lập bảng giá.');
    if (!Number.isFinite(now) || Date.parse(snapshot.capturedAt) > now + 60_000)
        throw new errors_1.AppError('PRICE_SNAPSHOT_INVALID', 'Thời điểm dữ liệu Seller không hợp lệ; hãy quét lại.');
    const config = (0, competitor_1.validateCompetitorPricingSettings)(settings);
    const byTarget = new Map(), bySource = new Map();
    const goodsRows = new Map();
    const restrictedGoods = (0, inactive_restrictions_1.inactiveRestrictionsByGoodsId)(snapshot.products);
    for (const r of receipts) {
        if (r.sellerMallId !== snapshot.sellerMallId)
            continue;
        const group = byTarget.get(r.targetGoodsId) ?? [];
        group.push(r);
        byTarget.set(r.targetGoodsId, group);
    }
    for (const p of sources) {
        const group = bySource.get(p.key) ?? [];
        group.push(p);
        bySource.set(p.key, group);
    }
    for (const row of snapshot.products)
        goodsRows.set(row.goodsId, (goodsRows.get(row.goodsId) ?? 0) + 1);
    const items = snapshot.products.map((row, index) => {
        const skuId = row.skuIds.length === 1 ? row.skuIds[0] : '';
        const item = { id: `${snapshot.sellerMallId}:${row.goodsId}:${skuId || 'NO_SKU'}:${index}`,
            goodsId: row.goodsId, skuId, skuIds: [...row.skuIds], productTitle: row.productTitle,
            oldBasePrice: parseSellerBasePrice(row.basePrice), newBasePrice: null, page: row.page,
            status: 'blocked', reason: '', step: 'prepare', submitAttempted: false, confirmAttempted: false };
        const block = (reason) => { item.reason = reason; return item; };
        const restricted = restrictedGoods.get(row.goodsId);
        if (restricted)
            return block(restricted.reason);
        if (goodsRows.get(row.goodsId) !== 1 || row.skuIds.length > 1)
            return block('Sản phẩm có nhiều SKU. Popup có thể áp giá cho các SKU cùng màu; cần xác minh nhóm trước khi tự cập nhật.');
        if (!id(row.goodsId) || !id(skuId))
            return block('Thiếu Goods ID hoặc SKU ID rõ ràng; chưa thể chọn đúng dòng giá.');
        const links = byTarget.get(row.goodsId) ?? [];
        if (!links.length)
            return block('Chưa có liên kết Initial Listing đã xác nhận cho Goods ID này trong shop hiện tại.');
        if (links.length !== 1)
            return block('Có nhiều liên kết nguồn cùng trỏ tới Goods ID này; cần kiểm tra mapping.');
        const link = links[0];
        if (link.legacyImported !== false || !Number.isFinite(Date.parse(link.submittedAt)))
            return block('Liên kết cũ hoặc chưa có bằng chứng Submit xác nhận; cần kiểm tra mapping.');
        if (!id(link.sourceGoodsId) || !/^\d{1,40}:\d{1,40}$/.test(link.sourceKey)
            || link.sourceKey.split(':')[1] !== link.sourceGoodsId)
            return block('Khóa sản phẩm nguồn trong lịch sử không hợp lệ.');
        item.sourceKey = link.sourceKey;
        item.sourceGoodsId = link.sourceGoodsId;
        const sourceRows = bySource.get(link.sourceKey) ?? [];
        if (sourceRows.length !== 1)
            return block(sourceRows.length ? 'Khóa nguồn bị trùng; cần kiểm tra Thư viện.' : 'Sản phẩm nguồn không còn trong Thư viện; chưa có Base để áp dụng.');
        const source = sourceRows[0];
        if (source.sourceGoodsId !== link.sourceGoodsId || source.key !== `${source.mallId}:${source.sourceGoodsId}`)
            return block('Goods ID nguồn không khớp khóa đã lưu.');
        const expected = (0, title_normalize_1.normalizedListingTitle)(link.submittedTitle || source.title);
        if (!expected || !(0, title_normalize_1.normalizedListingTitle)(row.productTitle) || expected !== (0, title_normalize_1.normalizedListingTitle)(row.productTitle))
            return block('Tên Seller khác tên đã Submit; kiểm tra sản phẩm trước khi cập nhật giá.');
        try {
            const base = (0, competitor_1.basePriceForLibraryProduct)(source.price, source.pricing?.manualBasePrice, config);
            item.newBasePrice = base.value;
            if (base.origin !== 'missing')
                item.priceOrigin = base.origin;
        }
        catch {
            return block('Giá Base đề xuất không hợp lệ; kiểm tra giá nhập tay hoặc thiết lập tính giá.');
        }
        if (item.newBasePrice === null)
            return block('Chưa có Giá Base đề xuất hợp lệ từ sản phẩm nguồn.');
        if (row.status !== 'Inactive')
            return block('Dòng Seller không ở trạng thái Inactive.');
        if (item.oldBasePrice === null)
            return block('Không đọc được một giá Base hiện tại hợp lệ.');
        const previous = priceReceipts.filter(r => r.sellerMallId === snapshot.sellerMallId && r.goodsId === row.goodsId && r.skuId === skuId)
            .sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt))[0];
        if (previous && !(row.priceApproved && item.oldBasePrice === previous.newBasePrice)) {
            item.status = 'pending';
            item.reason = `Đã gửi giá $${previous.newBasePrice.toFixed(2)}; chờ Temu xử lý. Không gửi lặp.`;
            return item;
        }
        if (!row.priceApproved || /in process|under review|pending review|reviewing/i.test(row.substatus))
            return block('Giá Seller chưa có tích xanh hoặc đang chờ xử lý; kiểm tra trên Temu.');
        if (item.oldBasePrice === item.newBasePrice) {
            item.status = 'unchanged';
            item.reason = 'Giá Seller đã bằng Giá Base đề xuất.';
            return item;
        }
        item.status = 'ready';
        item.reason = 'Đã khớp nguồn, shop và SKU; sẵn sàng gửi giá Base đề xuất.';
        return item;
    });
    return { id: crypto.randomUUID(), sellerMallId: snapshot.sellerMallId, tabId: snapshot.tabId, windowId: snapshot.windowId,
        capturedAt: snapshot.capturedAt, inactiveRestrictionsVersion: inactive_restrictions_1.INACTIVE_RESTRICTIONS_VERSION, settings: { ...config }, items };
}

},
27:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PRICE_UPDATE_STORAGE_KEY = void 0;
exports.PRICE_UPDATE_STORAGE_KEY = 'topSalesManagerPriceUpdateStateV1';

},
28:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.openSellerProductsTabs = void 0;
exports.readSellerOperations = readSellerOperations;
const errors_1 = require("../shared/errors");
const history_1 = require("../listings/history");
const chrome_gateway_1 = require("./chrome-gateway");
const products_tab_1 = require("../seller/products-tab");
Object.defineProperty(exports, "openSellerProductsTabs", { enumerable: true, get: function () { return products_tab_1.openSellerProductsTabs; } });
const operations_1 = require("../seller/operations");
const operations_identity_1 = require("../seller/operations-identity");
const MAX_PAGES = 200;
async function verifySelectedTab(tabId, windowId) {
    let tab;
    try {
        tab = await chrome.tabs.get(tabId);
    }
    catch {
        throw new errors_1.AppError('SELLER_TAB_CLOSED', 'Selected Seller Products tab was closed. Use Find Seller tabs.');
    }
    if (tab.windowId !== windowId || !(0, products_tab_1.isSellerProductsUrl)(tab.url) || (tab.pendingUrl && !(0, products_tab_1.isSellerProductsUrl)(tab.pendingUrl)))
        throw new errors_1.AppError('SELLER_TAB_CHANGED', 'The selected Chrome tab is no longer the original Seller Products page. Nothing was saved.');
}
/** Independent from Initial Listing target/Queue: no DB changes and no Seller edits. */
async function readSellerOperations(options, verifyShop) {
    const mallId = (0, history_1.requireSellerMallId)(options.sellerMallId);
    const { tabId, windowId, operation } = options;
    if (!Number.isSafeInteger(tabId) || tabId <= 0 || !Number.isSafeInteger(windowId) || windowId < 0)
        throw new errors_1.AppError('SELLER_TAB_REQUIRED', 'Select an open Seller Products tab using the dropdown.');
    const view = (0, operations_1.viewForSellerOperation)(operation);
    await verifySelectedTab(tabId, windowId);
    return chrome_gateway_1.chromeDependencies.lease(async () => {
        const send = async (action) => {
            await verifySelectedTab(tabId, windowId);
            if (verifyShop)
                await verifyShop();
            const request = { channel: 'top-sales-manager/content', runId: 'seller-operations-read',
                commandId: `operations:${crypto.randomUUID()}`, action };
            const result = await chrome_gateway_1.chromeDependencies.send(tabId, request);
            if (verifyShop)
                await verifyShop();
            if (!result.ok)
                throw result.error ?? new errors_1.AppError('SELLER_READ_FAILED', `Could not read Seller ${view}.`);
            return result;
        };
        await send({ type: 'PREPARE_SELLER_OP', view });
        const products = [];
        const identities = new operations_identity_1.SellerOperationIdentityGuard();
        let totalRows, pagesScanned = 0;
        for (let page = 1; page <= MAX_PAGES; page++) {
            const result = await send({ type: 'READ_SELLER_OP_PAGE', view });
            const data = result.data;
            if (!data?.operationPage)
                throw new errors_1.AppError('SELLER_READ_INVALID', 'Seller page did not return an Operations snapshot.');
            const item = data.operationPage;
            if (item.totalRows !== undefined) {
                if (totalRows !== undefined && totalRows !== item.totalRows)
                    throw new errors_1.AppError('SELLER_TOTAL_CHANGED', 'Seller total count changed during the scan. No data was accepted.');
                totalRows = item.totalRows;
            }
            const list = item.products;
            for (const product of list) {
                identities.add(product);
                products.push({ ...product, page, orderIndex: products.length });
            }
            pagesScanned = page;
            const decision = (0, operations_1.decideSellerOperationPage)({ page, count: list.length, scanned: products.length, totalRows,
                currentPage: item.currentPage, hasNext: item.hasNext, paginationUncertain: item.paginationUncertain, maxPages: MAX_PAGES });
            if (decision === 'done')
                break;
            if (!item.pageSignature)
                throw new errors_1.AppError('SELLER_PAGE_SIGNATURE_MISSING', 'No page signature for safe pagination.');
            const moved = await send({ type: 'NEXT_SELLER_OP_PAGE', view, expectedSignature: item.pageSignature });
            if (!moved.data?.clicked)
                throw new errors_1.AppError('SELLER_NEXT_UNVERIFIED', 'Seller did not confirm moving to the next page.');
        }
        // The scan is already complete; restoring page 1 is convenience only.
        try {
            await send({ type: 'RESTORE_SELLER_OP_PAGE', view });
        }
        catch { /* leave data untouched */ }
        if (verifyShop)
            await verifyShop();
        return { operation, view, sellerMallId: mallId, mallIdVerified: true, tabId, windowId,
            capturedAt: new Date().toISOString(), pagesScanned, totalRows, products, complete: true };
    });
}

},
29:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.viewForSellerOperation = viewForSellerOperation;
exports.decideSellerOperationPage = decideSellerOperationPage;
const errors_1 = require("../shared/errors");
function viewForSellerOperation(value) {
    // Commands received at runtime are untrusted even if TypeScript narrows this union.
    if (value !== 'price')
        throw new errors_1.AppError('SELLER_OPERATION_INVALID', 'Only Base Price Update is supported.');
    return 'Inactive';
}
/** Require a complete snapshot: zero-item pages are valid only if Temu itself
 * explicitly reports zero products. Never accept silent partial pagination. */
function decideSellerOperationPage(input) {
    const { page, count, scanned, totalRows, currentPage, hasNext, paginationUncertain, maxPages } = input;
    if (currentPage !== undefined && currentPage !== page)
        throw new errors_1.AppError('SELLER_PAGE_OUT_OF_ORDER', `Expected page ${page}, Seller shows page ${currentPage}.`);
    if (totalRows !== undefined && scanned > totalRows)
        throw new errors_1.AppError('SELLER_TOTAL_CHANGED', 'Seller product count changed during the scan.');
    if (count === 0) {
        if (page === 1 && totalRows === 0 && !hasNext)
            return 'done';
        throw new errors_1.AppError('SELLER_ROWS_NOT_READY', 'No verified product rows on this page. No data was accepted.');
    }
    if (totalRows !== undefined && scanned === totalRows)
        return 'done';
    if (paginationUncertain)
        throw new errors_1.AppError('SELLER_PAGINATION_UNCERTAIN', 'Could not verify the selected page or Next button. No partial result was accepted.');
    if (hasNext) {
        if (page >= maxPages)
            throw new errors_1.AppError('SELLER_PAGE_LIMIT', `More than ${maxPages} Seller pages detected.`);
        return 'advance';
    }
    if (totalRows !== undefined && scanned !== totalRows)
        throw new errors_1.AppError('SELLER_PAGES_INCOMPLETE', `Seller reports ${totalRows} products, but only ${scanned} were read.`);
    return 'done';
}

},
30:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SellerOperationIdentityGuard = void 0;
exports.sellerOperationRowSignature = sellerOperationRowSignature;
const errors_1 = require("../shared/errors");
/** Identifies a rendered SKU row, not just its parent Goods ID. The Seller
 * Inactive table can legitimately show many rows for one Goods ID. */
function sellerOperationRowSignature(row) {
    return `${row.goodsId}/${row.skuIds.join(',') || 'NO_SKU'}`;
}
/** Preserve all SKU variants while failing closed if we cannot distinguish
 * two rows of the same product. Works both within and across Seller pages. */
class SellerOperationIdentityGuard {
    seen = new Map();
    add(row) {
        const { goodsId, skuIds } = row;
        if (!/^\d{1,40}$/.test(goodsId))
            throw new errors_1.AppError('SELLER_ID_MISSING', 'A Seller row has no readable Goods ID. No partial results were accepted.');
        if (skuIds.some(id => !/^\d{1,40}$/.test(id)))
            throw new errors_1.AppError('SELLER_SKU_ID_INVALID', `Goods ID ${goodsId} has an invalid SKU ID. No partial results were accepted.`);
        if (new Set(skuIds).size !== skuIds.length)
            throw new errors_1.AppError('SELLER_DUPLICATE_SKU_ID', `Goods ID ${goodsId} repeats a SKU ID within one row.`);
        const previous = this.seen.get(goodsId);
        if (!previous) {
            this.seen.set(goodsId, { skus: new Set(skuIds), missingSku: skuIds.length === 0 });
            return;
        }
        if (previous.missingSku || skuIds.length === 0)
            throw new errors_1.AppError('SELLER_SKU_ID_REQUIRED', `Goods ID ${goodsId} appears on multiple rows but a SKU ID is missing. Cannot distinguish variants safely.`);
        for (const sku of skuIds) {
            if (previous.skus.has(sku))
                throw new errors_1.AppError('SELLER_DUPLICATE_SKU_ID', `Goods ID ${goodsId} + SKU ID ${sku} appears more than once. No partial results were accepted.`);
        }
        for (const sku of skuIds)
            previous.skus.add(sku);
    }
}
exports.SellerOperationIdentityGuard = SellerOperationIdentityGuard;

},
31:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.chooseSellerTab = chooseSellerTab;
const errors_1 = require("../shared/errors");
/** Prefer a verified Incomplete Seller tab; never silently choose the first
 * Products tab when another tab may point to a different listing view. */
function chooseSellerTab(inspected) {
    if (!inspected.length)
        throw new errors_1.AppError('SELLER_TAB_REQUIRED', 'Open Seller Products in the same Chrome window as the Dashboard.');
    const active = inspected.filter(candidate => candidate.state === 'active');
    if (active.length > 1)
        throw new errors_1.AppError('MULTIPLE_INCOMPLETE_TABS', 'More than one Seller Products tab is on Incomplete. Close extra Seller tabs and scan again.');
    if (active.length === 1)
        return active[0].tab;
    const unknown = inspected.filter(candidate => candidate.state === 'unknown');
    if (unknown.length === 1)
        return unknown[0].tab;
    if (inspected.length === 1)
        return inspected[0].tab;
    throw new errors_1.AppError('SELLER_TAB_AMBIGUOUS', 'Multiple Seller Products tabs are open and none could be confirmed as Incomplete. Keep only the intended Seller tab open, then retry.');
}

},
32:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkScanPage = checkScanPage;
const errors_1 = require("../shared/errors");
function checkScanPage(value) {
    const { page, scannedRows, newRows, expectedTotal, currentPage, hasNext, paginationUncertain, maxPages } = value;
    if (!newRows)
        throw new errors_1.AppError('SELLER_EMPTY_PAGE', 'Seller returned a page without product rows; nothing was saved.');
    if (currentPage !== undefined && currentPage !== page)
        throw new errors_1.AppError('SELLER_PAGE_OUT_OF_ORDER', `Expected Seller page ${page}, but Temu reports page ${currentPage}. Scan aborted.`);
    if (expectedTotal !== undefined && scannedRows > expectedTotal)
        throw new errors_1.AppError('SELLER_TOTAL_CHANGED', 'The Seller total changed during scanning; scan again.');
    // A verified full count is enough to finish: Temu hides the paginator
    // for <=25 rows, and page-size controls must not block a complete scan.
    if (expectedTotal !== undefined && scannedRows === expectedTotal)
        return 'done';
    if (paginationUncertain)
        throw new errors_1.AppError('SELLER_PAGINATION_UNCERTAIN', 'The next-page control or active page could not be verified. No partial target queue was saved.');
    if (hasNext) {
        if (page >= maxPages)
            throw new errors_1.AppError('SELLER_PAGE_LIMIT', `Seller has more than ${maxPages} pages. No partial target queue was saved.`);
        return 'advance';
    }
    if (expectedTotal !== undefined && scannedRows !== expectedTotal)
        throw new errors_1.AppError('SELLER_PAGES_INCOMPLETE', `Temu shows ${expectedTotal} products but only ${scannedRows} were read. No partial queue was saved.`);
    return 'done';
}

},
33:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.exportLog = exportLog;
const config_1 = require("../shared/config");
const clean = (value) => value?.replace(/https:\/\/[^\s<>]+/g, '[URL]');
const issue = (v) => v ? { ...v, message: clean(v.message), detail: clean(v.detail) } : undefined;
function exportLog(state) {
    return JSON.stringify({ app: 'Temu Listing Manager', version: config_1.APP_VERSION, time: new Date().toISOString(), batchId: state.batchId, sellerMallId: state.sellerMallId, status: state.status,
        targetCount: state.targets.length, targetCursor: state.targetCursor, skippedTargets: state.skippedTargets, runId: state.runId,
        issue: issue(state.issue), items: state.items.map(item => ({ sourceKey: item.sourceKey, goodsId: item.goodsId, status: item.status, step: item.step, submitAttempted: item.submitAttempted, submitConfirmed: item.submitConfirmed, error: issue(item.error), completedAt: item.completedAt })) }, null, 2);
}

},
34:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_LIBRARY_DELETE = void 0;
exports.validLibraryDeleteKeys = validLibraryDeleteKeys;
exports.assertLibraryDeleteAvailable = assertLibraryDeleteAvailable;
const errors_1 = require("../shared/errors");
/** Separate library cleanup from Seller listing and its immutable receipts. */
const SOURCE_KEY = /^\d{1,40}:\d{1,40}$/;
exports.MAX_LIBRARY_DELETE = 15_000;
function validLibraryDeleteKeys(input) {
    if (!Array.isArray(input) || input.length < 1 || input.length > exports.MAX_LIBRARY_DELETE ||
        input.some(key => typeof key !== 'string' || !SOURCE_KEY.test(key)) ||
        new Set(input).size !== input.length)
        throw new errors_1.AppError('LIBRARY_DELETE_SELECTION_INVALID', `Choose 1–${exports.MAX_LIBRARY_DELETE.toLocaleString('en-US')} distinct Source products to delete.`);
    return input;
}
/** Disallow deletion while a live job may read or rewrite library products. */
function assertLibraryDeleteAvailable(queueStatus, scanStatus) {
    if (['Running', 'Pausing', 'Paused', 'Ready'].includes(queueStatus ?? ''))
        throw new errors_1.AppError('LIBRARY_DELETE_QUEUE_ACTIVE', 'Finish or clear the current Seller queue before deleting library products. Submitted history will be kept.');
    if (scanStatus === 'running')
        throw new errors_1.AppError('LIBRARY_DELETE_SCAN_ACTIVE', 'Stop or finish the competitor scan before deleting library products.');
}

}};
const deps={"0":{"../seller/inactive-edit-policy":1,"./engine":3,"./price-update-service":11,"./seller-operations":28,"./seller-mall-sync":16,"../seller/tab-choice":31,"../seller/scan-policy":32,"./chrome-gateway":15,"./log":33,"../database/models":24,"../database/indexed-db":21,"../product-capture/model":23,"../library/deletion":34,"../listings/history":10,"../shared/config":6,"../shared/errors":4},"1":{"./inactive-restrictions":2},"2":{},"3":{"../shared/errors":4,"../data/state":5,"../shared/timing":7,"./policy":8,"../shared/paths":9,"../shared/config":6,"../listings/history":10},"4":{},"5":{"../shared/config":6,"../shared/errors":4,"../shared/timing":7},"6":{},"7":{"./config":6,"./errors":4},"8":{"../shared/errors":4},"9":{"./errors":4,"./config":6},"10":{"../shared/config":6,"../shared/errors":4},"11":{"./price-update-engine":12,"./chrome-gateway":15,"./seller-mall-sync":16,"../database/indexed-db":21,"../seller/price-update-plan":26,"../seller/inactive-restrictions":2,"../seller/price-update-types":27,"../pricing/competitor":14,"../shared/errors":4},"12":{"../shared/errors":4,"../seller/title-normalize":13,"../pricing/competitor":14},"13":{},"14":{},"15":{"./seller-mall-sync":16,"../data/state":5,"../assets/images":18,"../shared/config":6,"../shared/errors":4,"../shared/paths":9},"16":{"../shared/errors":4,"../listings/history":10,"../seller/products-tab":17},"17":{"../shared/config":6},"18":{"../shared/config":6,"../shared/errors":4,"./local":19,"./paths":20},"19":{"../shared/config":6,"../shared/errors":4,"./paths":20},"20":{"../shared/errors":4},"21":{"../shared/config":6,"../shared/errors":4,"../listings/history":10,"../pricing/competitor":14,"./product-merge":22},"22":{"../product-capture/model":23,"../assets/paths":20},"23":{"../shared/errors":4,"../database/models":24,"../assets/paths":20},"24":{"../shared/errors":4,"../assets/paths":20,"../scanner/scan-mode":25},"25":{},"26":{"../shared/errors":4,"../pricing/competitor":14,"./title-normalize":13,"./inactive-restrictions":2},"27":{},"28":{"../shared/errors":4,"../listings/history":10,"./chrome-gateway":15,"../seller/products-tab":17,"../seller/operations":29,"../seller/operations-identity":30},"29":{"../shared/errors":4},"30":{"../shared/errors":4},"31":{"../shared/errors":4},"32":{"../shared/errors":4},"33":{"../shared/config":6},"34":{"../shared/errors":4}};
const cache={};
function load(id){if(cache[id])return cache[id].exports;const m={exports:{}};cache[id]=m;modules[id]((s)=>{const dep=deps[id][s];if(dep===undefined)throw Error('Missing module '+s);return load(dep);},m,m.exports);return m.exports;}
load(0);
})();
