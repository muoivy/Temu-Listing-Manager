/* Built locally from modular TypeScript; sources are in src/ */
(()=>{
'use strict';
const modules={0:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const adapter_1 = require("./adapter");
const config_1 = require("../shared/config");
const scope = globalThis;
if (window === window.top && scope.__topSalesManagerContent?.version !== config_1.APP_VERSION && !scope.__topSalesLegacyGuard) {
    // The legacy v0.1.0 marker has no listener reference to remove safely. Its
    // page must refresh; the gateway refuses a mismatched PING before mutation.
    const previous = scope.__topSalesManagerContent;
    if (previous) {
        chrome.runtime.onMessage.removeListener(previous.listener);
        previous.adapter.dispose();
    }
    const adapter = new adapter_1.TemuAdapter();
    const listener = (message, sender, sendResponse) => {
        if (sender.id !== chrome.runtime.id || !message || typeof message !== 'object' || message.channel !== 'top-sales-manager/content')
            return false;
        void adapter.execute(message).then(sendResponse);
        return true;
    };
    scope.__topSalesManagerContent = { version: config_1.APP_VERSION, adapter, listener };
    chrome.runtime.onMessage.addListener(listener);
}

},
1:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TemuAdapter = void 0;
exports.isExplicitSubmissionSuccess = isExplicitSubmissionSuccess;
exports.assertSellerLocation = assertSellerLocation;
exports.validateImagePayload = validateImagePayload;
exports.payloadToFile = payloadToFile;
const inactive_edit_policy_1 = require("../seller/inactive-edit-policy");
const config_1 = require("../shared/config");
const errors_1 = require("../shared/errors");
const dom_1 = require("./dom");
const navigation_1 = require("./navigation");
const price_editor_1 = require("./price-editor");
const submission_modal_1 = require("./submission-modal");
const upload_state_1 = require("./upload-state");
const target_scanner_1 = require("../seller/target-scanner");
const submission_locator_1 = require("../seller/submission-locator");
const pagination_1 = require("../seller/pagination");
const operations_reader_1 = require("../seller/operations-reader");
const selectors_1 = require("./selectors");
const SUCCESS_SELECTOR = '[role="alert"], [role="status"], [aria-live="polite"], [aria-live="assertive"], [data-testid*="message"], [data-testid*="notification"], [class*="Toast_"], [class*="toast-"], [class*="Message_"]';
function isExplicitSubmissionSuccess(text) {
    const value = (0, dom_1.normalizeText)(text);
    if (value.length > 600 || /\b(?:not|failed|failure|error|unable|unsuccessful)\b/i.test(value))
        return false;
    return /\b(?:product|listing)\s+(?:information\s+)?(?:has\s+been\s+|was\s+|is\s+)?(?:successfully\s+submitted|submitted\s+successfully|submitted\s+for\s+review)\b/i.test(value)
        || /^(?:submission\s+(?:was\s+)?successful|submitted\s+successfully|successfully\s+submitted)(?:[\s.!]|$)/i.test(value)
        || /\byour\s+(?:product|listing)\s+has\s+been\s+submitted\b/i.test(value);
}
function assertSellerLocation(loc, goodsId) {
    if (loc.origin !== config_1.TEMU_ORIGIN || !['/products.html', '/product-info.html'].includes(loc.pathname)) {
        throw new errors_1.AppError('UNSUPPORTED_PAGE', 'Open the Temu Seller Products or Edit product page.');
    }
    if (goodsId && loc.pathname === '/product-info.html' && new URLSearchParams(loc.search).get('goods_id') !== goodsId) {
        throw new errors_1.AppError('GOODS_ID_MISMATCH', 'This browser tab belongs to a different Goods ID.', 'No changes were made.', false);
    }
}
function assertProduct(goodsId, expectedTab) {
    assertSellerLocation(location, goodsId);
    if (location.pathname !== '/product-info.html')
        throw new errors_1.AppError('WRONG_PRODUCT_PAGE', 'The edit product page is not open.');
    if (expectedTab && (0, selectors_1.detectFormTab)() !== expectedTab)
        throw new errors_1.AppError('UNEXPECTED_FORM_STEP', `Expected form step ${expectedTab}.`, `Current form step: ${(0, selectors_1.detectFormTab)() ?? 'not ready'}.`);
}
function evidenceUrl() {
    const source = new URL(location.href);
    const clean = new URL(source.pathname, source.origin);
    for (const key of ['goods_id', 'tab']) {
        const value = source.searchParams.get(key);
        if (value)
            clean.searchParams.set(key, value);
    }
    return clean.href;
}
const journalKey = (runId, goodsId) => `topSalesManagerSubmission:${runId}:${goodsId}`;
async function readSubmissionJournal(runId, goodsId) {
    const key = journalKey(runId, goodsId);
    const stored = await chrome.storage.local.get(key);
    const value = stored[key];
    if (value === undefined)
        return undefined;
    // A corrupt or mismatched persisted record is uncertainty, not proof that
    // Submit was never attempted. In particular it cannot authorize a negative
    // acknowledgement that would clear the worker's submission guard.
    if (!value || typeof value !== 'object' || value.runId !== runId || value.goodsId !== goodsId || !value.intentAt || !value.commandId) {
        throw new errors_1.AppError('SUBMISSION_JOURNAL_UNCERTAIN', 'The stored Submit attempt could not be verified.', 'The product must be reviewed before another Submit is allowed.', false);
    }
    return value;
}
function visibleNotifications() {
    return new Map([...document.querySelectorAll(SUCCESS_SELECTOR)].map(el => [el, { text: (0, dom_1.normalizeText)(el.textContent), visible: (0, dom_1.isVisible)(el) }]));
}
function validateRequest(request) {
    if (request.channel !== 'top-sales-manager/content' || !request.action || typeof request.action.type !== 'string')
        throw new errors_1.AppError('INVALID_COMMAND', 'Invalid automation command.', undefined, false);
    if (['PING', 'PROBE_SELLER_TAB', 'RESET_TARGET_PAGE', 'SCAN_TARGET_PAGE', 'NEXT_TARGET_PAGE',
        'PREPARE_SELLER_OP', 'READ_SELLER_OP_PAGE', 'NEXT_SELLER_OP_PAGE', 'RESTORE_SELLER_OP_PAGE'].includes(request.action.type))
        return;
    if (typeof request.runId !== 'string' || !request.runId || request.runId.length > 200 || typeof request.commandId !== 'string' || !request.commandId || request.commandId.length > 300)
        throw new errors_1.AppError('INVALID_COMMAND', 'The automation command has no valid run identity.', undefined, false);
    if (['PRICE_PREPARE', 'PRICE_SUBMIT', 'PRICE_CONFIRM', 'PRICE_CHECK', 'PRICE_DISMISS', 'PRICE_CANCEL'].includes(request.action.type))
        return;
    if (!('goodsId' in request.action) || !/^\d{1,40}$/.test(request.action.goodsId))
        throw new errors_1.AppError('INVALID_GOODS_ID', 'A valid Goods ID is required.', undefined, false);
}
class TemuAdapter {
    priceEditor = new price_editor_1.PriceEditor();
    uploads = new Map();
    watchers = new Map();
    completedCommands = new Map();
    pendingCommands = new Map();
    submissionLookups = new Set();
    mutatingCommand;
    dispose() {
        for (const watcher of this.watchers.values()) {
            watcher.observer.disconnect();
            clearTimeout(watcher.timer);
        }
        this.watchers.clear();
    }
    execute(request) {
        const key = `${request.runId}:${request.commandId}`;
        const cached = this.completedCommands.get(key);
        if (cached && request.action.type !== 'CHECK_SUBMISSION' && request.action.type !== 'PRICE_CHECK' && request.action.type !== 'PING')
            return Promise.resolve(cached);
        const pending = this.pendingCommands.get(key);
        if (pending)
            return pending;
        const task = this.run(request).catch(error => ({ ok: false, error: (0, errors_1.toIssue)(error) })).then(result => {
            this.pendingCommands.delete(key);
            if (result.ok && !['CHECK_SUBMISSION', 'PRICE_CHECK', 'PING'].includes(request.action.type)) {
                this.completedCommands.set(key, result);
                if (this.completedCommands.size > 80)
                    this.completedCommands.delete(this.completedCommands.keys().next().value);
            }
            return result;
        });
        this.pendingCommands.set(key, task);
        return task;
    }
    async run(request) {
        validateRequest(request);
        assertSellerLocation(location, 'goodsId' in request.action ? request.action.goodsId : undefined);
        const readOnly = ['PING', 'CHECK_SUBMISSION', 'PRICE_CHECK', 'PROBE_SELLER_TAB'].includes(request.action.type);
        if (!readOnly && this.mutatingCommand)
            throw new errors_1.AppError('AUTOMATION_BUSY', 'Another automation action is still running.');
        if (!readOnly)
            this.mutatingCommand = request.commandId;
        try {
            const action = request.action;
            switch (action.type) {
                case 'PING': return { ok: true, data: { text: config_1.APP_VERSION, currentTab: (0, selectors_1.detectFormTab)() } };
                case 'PROBE_SELLER_TAB': return { ok: true, data: { sellerTabState: sellerIncompleteState() } };
                case 'RESET_TARGET_PAGE':
                    if (action.view === 'Inactive')
                        await (0, operations_reader_1.prepareSellerOperationsRead)('Inactive');
                    else
                        await (0, target_scanner_1.resetTargetScanPage)();
                    return { ok: true, data: { clicked: true } };
                case 'SCAN_TARGET_PAGE': {
                    if (action.view === 'Inactive') {
                        const p = (0, operations_reader_1.readSellerOperationsPage)('Inactive');
                        const targets = p.products.map((r, index) => (0, inactive_edit_policy_1.inactiveEditTarget)(r, index));
                        return { ok: true, data: { targets, pageSignature: p.pageSignature, hasNext: p.hasNext, paginationUncertain: p.paginationUncertain, currentPage: p.currentPage, totalRows: p.totalRows } };
                    }
                    await (0, target_scanner_1.ensureIncompleteForScan)();
                    await (0, dom_1.waitFor)(() => [...document.querySelectorAll('tr[data-testid="beast-core-table-body-tr"],tbody tr')].some(dom_1.isVisible), { timeoutMs: 20_000, stableMs: 350, code: 'SELLER_ROWS_NOT_READY', message: 'Seller table rows did not load in time.' });
                    const p = (0, target_scanner_1.readTargetPage)();
                    return { ok: true, data: { targets: p.targets, pageSignature: p.pageSignature, hasNext: p.hasNext, paginationUncertain: p.paginationUncertain, currentPage: p.currentPage, totalRows: p.totalRows } };
                }
                case 'NEXT_TARGET_PAGE': return { ok: true, data: { clicked: action.view === 'Inactive' ? await (0, operations_reader_1.nextSellerOperationsPage)('Inactive', action.expectedSignature) : await (0, target_scanner_1.nextTargetPage)(action.expectedSignature) } };
                case 'PREPARE_SELLER_OP':
                    await (0, operations_reader_1.prepareSellerOperationsRead)(action.view);
                    return { ok: true, data: { clicked: true } };
                case 'READ_SELLER_OP_PAGE': return { ok: true, data: { operationPage: (0, operations_reader_1.readSellerOperationsPage)(action.view) } };
                case 'NEXT_SELLER_OP_PAGE': return { ok: true, data: { clicked: await (0, operations_reader_1.nextSellerOperationsPage)(action.view, action.expectedSignature) } };
                case 'RESTORE_SELLER_OP_PAGE':
                    await (0, operations_reader_1.restoreSellerOperationsFirstPage)(action.view);
                    return { ok: true, data: { clicked: true } };
                case 'PRICE_PREPARE':
                case 'PRICE_SUBMIT':
                case 'PRICE_CONFIRM':
                case 'PRICE_CHECK':
                case 'PRICE_DISMISS':
                case 'PRICE_CANCEL':
                    return await this.priceEditor.execute(request.runId, action);
                case 'DESCRIBE': return await this.describe(action.goodsId, action.productName);
                case 'NAVIGATE_DESCRIPTION': return this.navigateDescription(action.goodsId);
                case 'UPLOAD_MAIN': return await this.uploadMain(request.runId, action.goodsId, action.image);
                case 'ADVANCE': return await this.advance(action.goodsId, action.fromTab);
                case 'SUBMIT': return await this.submit(request.runId, request.commandId, action.goodsId);
                case 'CHECK_SUBMISSION': return await this.checkSubmission(request.runId, action.goodsId, action.lookup === true);
                default: throw new errors_1.AppError('UNKNOWN_COMMAND', 'This automation action is not supported.', undefined, false);
            }
        }
        finally {
            if (!readOnly)
                this.mutatingCommand = undefined;
        }
    }
    /** Navigation is separate from DESCRIBE. It never changes a product field,
     * and a full-page redirect may interrupt the reply without causing a retry
     * of the business action. The background checks the actual form afterward. */
    navigateDescription(goodsId) {
        assertProduct(goodsId);
        const currentTab = (0, selectors_1.detectFormTab)();
        if (currentTab === 1)
            return { ok: true, data: { clicked: false, currentTab: 1, text: 'Product description is already visible.' } };
        if (!currentTab)
            throw new errors_1.AppError('EDITOR_FORM_NOT_READY', 'The Temu editor form has not loaded.');
        const control = (0, navigation_1.descriptionStepControl)();
        if (!control)
            return { ok: true, data: { clicked: false, currentTab, text: 'No unambiguous step navigation control; use the URL fallback.' } };
        (0, dom_1.clickControl)(control);
        return { ok: true, data: { clicked: true, currentTab, text: 'Requested Product description from the editor step navigation.' } };
    }
    async describe(goodsId, productName) {
        if (typeof productName !== 'string' || !productName.trim() || productName.length > config_1.MAX_TITLE_LENGTH)
            throw new errors_1.AppError('INVALID_PRODUCT_NAME', `Product name must contain 1–${config_1.MAX_TITLE_LENGTH} characters.`, undefined, false);
        assertProduct(goodsId);
        await (0, dom_1.waitFor)(() => (0, selectors_1.detectFormTab)() === 1, { timeoutMs: 25_000, code: 'DESCRIPTION_NOT_READY', message: 'Product description did not load.' });
        if ((0, selectors_1.carouselModal)())
            throw new errors_1.AppError('UPLOAD_DIALOG_STILL_OPEN', 'Close the unfinished Upload carousel images dialog with Cancel before Retry.', 'The same item will be retried; no product is consumed.');
        const input = (0, selectors_1.productNameInput)();
        if (input.maxLength > 0 && productName.length > input.maxLength)
            throw new errors_1.AppError('PRODUCT_NAME_TOO_LONG', `Temu allows a maximum of ${input.maxLength} characters for this name.`, undefined, false);
        if (input.value !== productName)
            (0, dom_1.setTextInput)(input, productName);
        // The editor heading can appear before Temu mounts the Brand checkbox.
        // Wait for the exact option rather than assuming the old #brand field ID.
        const brand = await (0, dom_1.waitFor)(() => {
            try {
                return (0, selectors_1.noBrandCheckbox)();
            }
            catch (error) {
                if (error instanceof errors_1.AppError && ['NO_BRAND_NOT_FOUND', 'FORM_NOT_READY'].includes(error.code))
                    return undefined;
                throw error;
            }
        }, { timeoutMs: 12_000, code: 'BRAND_FIELD_NOT_READY', message: 'The no-brand checkbox did not load in Product description.' });
        if (!brand.checked())
            (0, selectors_1.clickNoBrandCheckbox)(brand);
        await (0, dom_1.waitFor)(() => {
            assertProduct(goodsId, 1);
            const checkbox = (0, selectors_1.noBrandCheckbox)();
            return (0, selectors_1.productNameInput)().value === productName && checkbox.checked();
        }, { timeoutMs: 8_000, stableMs: 350, code: 'DESCRIPTION_NOT_APPLIED', message: 'Temu did not retain the Product name or no-brand checkbox change.' });
        return { ok: true, data: { currentTab: 1 } };
    }
    async uploadMain(runId, goodsId, image) {
        assertProduct(goodsId, 1);
        validateImagePayload(image);
        const key = `${runId}:${goodsId}`;
        let record = this.uploads.get(key);
        if (record && record.sha256 !== image.sha256)
            throw new errors_1.AppError('IMAGE_CHANGED_DURING_RUN', 'The selected image changed during this run.', 'Reload the input only after resolving the current item.', false);
        let modal = (0, selectors_1.carouselModal)();
        const count = (0, selectors_1.carouselCount)();
        if (count === undefined)
            throw new errors_1.AppError('CAROUSEL_COUNT_UNKNOWN', 'Cannot read the current carousel image count.');
        if (count > 0) {
            if (count === 1 && record && ['ready', 'saving', 'saved'].includes(record.phase) && !modal) {
                record.phase = 'saved';
                return { ok: true, data: { currentTab: 1, text: 'Main image already saved by this run.' } };
            }
            throw new errors_1.AppError('IMAGE_STATE_UNCERTAIN', 'The carousel already contains images that this page session cannot verify.', 'The extension will not overwrite them. Inspect the item; if appropriate remove the unverified carousel images before retrying.');
        }
        if (!modal) {
            // Closing an unfinished dialog and seeing 0 Images is an explicit clean
            // state. Re-open it instead of replaying into an unknown existing slot.
            if (record && record.phase !== 'saved') {
                this.uploads.delete(key);
                record = undefined;
            }
            (0, dom_1.clickControl)((0, selectors_1.carouselLauncher)());
            modal = await (0, dom_1.waitFor)(() => (0, selectors_1.carouselModal)(), { timeoutMs: 10_000, code: 'CAROUSEL_MODAL_NOT_OPEN', message: 'The carousel upload dialog did not open.' });
        }
        const errorsBefore = (0, dom_1.notificationTexts)();
        let primary;
        if (!record) {
            // Only assign a file to an EMPTY Main image tile. If an unfinished
            // preview survived a reload, do not overwrite or silently re-upload it.
            let input;
            try {
                input = (0, selectors_1.mainImageInput)(modal);
            }
            catch (error) {
                if ([...modal.querySelectorAll('img[src]')].some(img => (0, dom_1.isVisible)(img)))
                    throw new errors_1.AppError('MAIN_IMAGE_PREVIEW_UNVERIFIED', 'An image preview is already in the open upload dialog, but its ownership was not preserved.', 'Cancel the dialog, then Retry the current item. Do not use Clear queue.');
                throw error;
            }
            const slot = (0, selectors_1.mainImageSlot)(input);
            if (slot.querySelector('img[src], [data-state="succ"], [data-status="done"]'))
                throw new errors_1.AppError('MAIN_IMAGE_NOT_EMPTY', 'The Main image slot is not empty.', 'Cancel the dialog before retrying; the extension will not add another image.');
            primary = await (0, dom_1.waitFor)(() => {
                const bounds = (0, upload_state_1.readRect)(slot);
                return bounds.width >= 100 && bounds.height >= 100 ? bounds : false;
            }, { timeoutMs: 8_000, stableMs: 250, code: 'MAIN_IMAGE_SLOT_LAYOUT_NOT_READY', message: 'The Main image tile is not laid out yet; no file was assigned.' });
            const file = payloadToFile(image);
            const transfer = new DataTransfer();
            transfer.items.add(file);
            input.files = transfer.files;
            const assigned = input.files?.item(0);
            if (input.files?.length !== 1 || !assigned || assigned.size !== file.size || assigned.name !== file.name)
                throw new errors_1.AppError('UPLOAD_FILE_ASSIGN_FAILED', 'Chrome did not attach the Main image to Temu\'s file input.', 'Cancel the upload dialog and Retry; no source item was consumed.');
            record = { sha256: image.sha256, phase: 'assigned', primary };
            this.uploads.set(key, record);
            input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
            input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
        }
        else {
            // React may remove the original uploadWrapper entirely after upload.
            // Keep the captured coordinates instead of picking the next empty tile.
            primary = record.primary;
        }
        let debug = 'Main image preview not observed yet.';
        try {
            await (0, dom_1.waitFor)(() => {
                assertProduct(goodsId, 1);
                (0, dom_1.throwNewPageError)(errorsBefore);
                const current = (0, selectors_1.carouselModal)();
                if (!current)
                    throw new errors_1.AppError('UPLOAD_DIALOG_CLOSED', 'The upload dialog closed before the image was confirmed.');
                const validations = (0, dom_1.visibleValidationErrors)(current);
                if (validations.length)
                    throw new errors_1.AppError('IMAGE_VALIDATION_ERROR', 'Temu rejected the carousel image.', validations.join(' | '));
                const mainBusy = (0, upload_state_1.isMainImageUploadBusy)(current, primary);
                const preview = (0, upload_state_1.mainImagePreview)(current, primary);
                const saves = [...current.querySelectorAll('button, [role="button"]')].filter(el => (0, dom_1.normalizeText)(el.textContent) === 'Save' && (0, dom_1.isVisible)(el));
                const saveReady = saves.length === 1 && !(0, dom_1.isDisabled)(saves[0]);
                debug = `${(0, upload_state_1.imagePreviewDiagnostic)(current, primary)} Other dialog busy: ${(0, dom_1.isBusy)(current)}; Save enabled: ${saveReady}.`;
                // A local blob: URL remains common even AFTER a successful server
                // upload. Do not require an https: preview, success data-attribute or
                // observed spinner transition. The actual commit is validated AFTER
                // clicking Save by requiring modal closure AND carouselCount() === 1.
                // Ignore spinners in other carousel tiles. A decoded Main preview,
                // no Main-tile spinner/overlay, and one enabled Save button are still
                // required. The saved carousel is verified AFTER the Save click.
                return Boolean(preview) && !mainBusy && saveReady;
            }, { timeoutMs: 70_000, stableMs: 1300, code: 'UPLOAD_NOT_CONFIRMED', message: 'Main image preview did not become ready for Save.' });
        }
        catch (error) {
            const issue = (0, errors_1.toIssue)(error);
            if (issue.code === 'UPLOAD_NOT_CONFIRMED')
                throw new errors_1.AppError('UPLOAD_NOT_CONFIRMED', 'The Main image did not reach a confirmed ready-to-save state.', `${debug} Cancel the dialog before Retry; do not clear the batch.`);
            throw error;
        }
        record.phase = 'ready';
        const readyModal = (0, selectors_1.carouselModal)();
        if (!readyModal)
            throw new errors_1.AppError('UPLOAD_DIALOG_CLOSED', 'The carousel upload dialog closed unexpectedly.');
        const save = (0, dom_1.namedButton)(readyModal, 'Save');
        record.phase = 'saving';
        (0, dom_1.clickControl)(save);
        await (0, dom_1.waitFor)(() => {
            (0, dom_1.throwNewPageError)(errorsBefore);
            const current = (0, selectors_1.carouselModal)();
            if (current) {
                const errors = (0, dom_1.visibleValidationErrors)(current);
                if (errors.length)
                    throw new errors_1.AppError('IMAGE_SAVE_REJECTED', 'Temu rejected saving the image.', errors.join(' | '));
                return false;
            }
            return (0, selectors_1.carouselCount)() === 1;
        }, { timeoutMs: 20_000, stableMs: 350, code: 'IMAGE_SAVE_NOT_CONFIRMED', message: 'Temu did not confirm one saved carousel image.', detail: 'The product tab was kept open. Inspect the image dialog before retrying.' });
        record.phase = 'saved';
        return { ok: true, data: { currentTab: 1, text: 'One Main image saved.' } };
    }
    async advance(goodsId, fromTab) {
        if (![1, 2, 3, 4].includes(fromTab))
            throw new errors_1.AppError('INVALID_STEP', 'Invalid form navigation step.', undefined, false);
        assertProduct(goodsId);
        const target = fromTab + 1;
        if ((0, selectors_1.detectFormTab)() === target)
            return { ok: true, data: { currentTab: target, text: 'Already on the expected next step.' } };
        if ((0, selectors_1.detectFormTab)() !== fromTab)
            throw new errors_1.AppError('UNEXPECTED_FORM_STEP', `Expected form step ${fromTab} before Next.`, `Current step: ${(0, selectors_1.detectFormTab)() ?? 'not ready'}.`);
        if ((0, selectors_1.carouselModal)())
            throw new errors_1.AppError('DIALOG_STILL_OPEN', 'Save or close the carousel upload dialog before continuing.');
        const form = (0, selectors_1.formRoot)();
        const errorsBefore = (0, dom_1.notificationTexts)();
        (0, dom_1.clickControl)((0, dom_1.namedButton)(form, 'Next'));
        await (0, dom_1.waitFor)(() => {
            assertProduct(goodsId);
            if ((0, selectors_1.detectFormTab)() === target)
                return true;
            (0, dom_1.throwNewPageError)(errorsBefore);
            const current = document.querySelector('#publish-form-wrapper');
            const errors = current ? (0, dom_1.visibleValidationErrors)(current) : [];
            if (errors.length)
                throw new errors_1.AppError('FORM_VALIDATION_ERROR', `Temu could not continue from step ${fromTab}.`, errors.join(' | '));
            return false;
        }, { timeoutMs: 30_000, code: 'NEXT_NOT_CONFIRMED', message: `Temu did not advance from step ${fromTab} to ${target}.`, detail: 'Check required fields and any dialog or validation message on the product page.' });
        return { ok: true, data: { currentTab: target } };
    }
    async submit(runId, commandId, goodsId) {
        const previous = await readSubmissionJournal(runId, goodsId);
        if (previous)
            return { ok: true, data: { clicked: true, evidence: previous.evidence, text: 'A Submit attempt is already recorded; no second click was sent.' } };
        let submit;
        try {
            // This read-only block is the ONLY source of clicked:false. Storage was
            // successfully read and contains no intent; no journal or DOM side
            // effect has occurred. The worker may safely release its intent guard
            // when the seller fixes a disabled button or a pre-submit validation.
            assertProduct(goodsId, 5);
            const form = (0, selectors_1.formRoot)();
            submit = (0, dom_1.namedButton)(form, 'Submit');
            if ((0, dom_1.isDisabled)(submit))
                throw new errors_1.AppError('SUBMIT_DISABLED', 'Temu has disabled Submit. Check the form requirements.');
            const errors = (0, dom_1.visibleValidationErrors)(form);
            if (errors.length)
                throw new errors_1.AppError('SUBMIT_VALIDATION_ERROR', 'Resolve the form validation errors before submitting.', errors.join(' | '));
        }
        catch (error) {
            const knownPreClickErrors = new Set(['UNEXPECTED_FORM_STEP', 'WRONG_PRODUCT_PAGE', 'FORM_NOT_READY', 'CONTROL_NOT_FOUND', 'SUBMIT_DISABLED', 'SUBMIT_VALIDATION_ERROR', 'GOODS_ID_MISMATCH', 'UNSUPPORTED_PAGE']);
            if (error instanceof errors_1.AppError && knownPreClickErrors.has(error.code))
                return { ok: false, data: { clicked: false }, error: (0, errors_1.toIssue)(error, 'submit') };
            throw error;
        }
        const watcher = this.observeSubmission(runId, commandId, goodsId);
        const journal = { runId, goodsId, commandId, intentAt: new Date().toISOString() };
        // Durable intent is written BEFORE the side effect. A restart must prefer
        // an uncertain result over risking a duplicate Submit.
        await chrome.storage.local.set({ [journalKey(runId, goodsId)]: journal });
        assertProduct(goodsId, 5);
        if (!(0, dom_1.isVisible)(submit) || (0, dom_1.isDisabled)(submit) || !submit.isConnected)
            throw new errors_1.AppError('SUBMIT_STATE_CHANGED', 'Submit changed while preparing the request.', 'The attempt is locked for verification; it will not be clicked automatically again.', false);
        watcher.armed = true;
        (0, dom_1.clickControl)(submit);
        return { ok: true, data: { clicked: true, currentTab: 5, text: 'Submit clicked once. Waiting for explicit confirmation.' } };
    }
    observeSubmission(runId, commandId, goodsId) {
        const key = `${runId}:${goodsId}`;
        const existing = this.watchers.get(key);
        if (existing) {
            existing.observer.disconnect();
            clearTimeout(existing.timer);
        }
        const baseline = visibleNotifications();
        const watcher = { armed: false, observer: undefined, timer: undefined };
        const inspect = () => {
            if (!watcher.armed || watcher.evidence)
                return;
            if (location.pathname === '/product-info.html' && new URLSearchParams(location.search).get('goods_id') !== goodsId)
                return;
            for (const [element, current] of visibleNotifications()) {
                const old = baseline.get(element);
                const fresh = !old || !old.visible || old.text !== current.text;
                // A partially rendered modal may show its title before its content
                // and Got it button. Only the dedicated modal check may accept it.
                if (/^submission successful\b/i.test(current.text))
                    continue;
                if (current.visible && fresh && isExplicitSubmissionSuccess(current.text)) {
                    const evidence = { kind: 'success-message', text: current.text.slice(0, 600), url: evidenceUrl(), observedAt: new Date().toISOString(), goodsId };
                    watcher.evidence = evidence;
                    watcher.observer.disconnect();
                    clearTimeout(watcher.timer);
                    void this.persistEvidence(runId, commandId, goodsId, evidence);
                    break;
                }
            }
        };
        watcher.observer = new MutationObserver(inspect);
        watcher.observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true });
        watcher.timer = setTimeout(() => watcher.observer.disconnect(), 90_000);
        this.watchers.set(key, watcher);
        return watcher;
    }
    async persistEvidence(runId, commandId, goodsId, evidence, acknowledge) {
        try {
            const previous = await readSubmissionJournal(runId, goodsId);
            const journal = previous ?? { runId, goodsId, commandId, intentAt: evidence.observedAt };
            await chrome.storage.local.set({ [journalKey(runId, goodsId)]: { ...journal, evidence } });
        }
        catch {
            // Do not dismiss the only on-screen proof if its durable receipt could
            // not be saved; Check result can safely re-read the same modal later.
            if (acknowledge)
                throw new errors_1.AppError('SUBMISSION_EVIDENCE_NOT_SAVED', 'Submission succeeded, but its confirmation could not be saved. Leave the success popup open and use Check result.');
        }
        if (acknowledge) {
            // Once durable, Got it is safe. It must happen before notifying the
            // worker, which may close the processing tab immediately on success.
            try {
                acknowledge();
            }
            catch { /* Receipt is already durable; closing the owned tab is still safe. */ }
        }
        const event = { channel: 'top-sales-manager/evidence', runId, commandId, goodsId, evidence };
        try {
            await chrome.runtime.sendMessage(event);
        }
        catch { /* Persisted proof is read again by CHECK_SUBMISSION. */ }
    }
    /** Submission-result checks are intentionally different from preflight.
     * Never type a Goods ID into Temu's Search box here: this can leave the UI
     * displaying "No products found" while the row exists on another page.
     * Clear any leftover filter, then verify exact Goods ID/status in both
     * Incomplete and All using the already tested pagination adapter. */
    async submittedListingRow(runId, goodsId, lookup) {
        const current = (0, selectors_1.findListingRow)(goodsId);
        if (current && (0, selectors_1.approvedListingStatus)(current))
            return current;
        if (!lookup)
            return undefined;
        const key = `${runId}:${goodsId}`;
        if (this.submissionLookups.has(key) || this.mutatingCommand)
            return undefined;
        this.submissionLookups.add(key);
        try {
            const found = await (0, submission_locator_1.findConfirmedSubmission)(goodsId, {
                select: async (view) => {
                    // Select the view FIRST: a search left by v0.3.0 may show zero
                    // rows, so trying to verify its removal before switching can
                    // deadlock the lookup. Then clear the search in the new view.
                    await (0, submission_locator_1.selectSubmissionView)(view);
                    await this.clearSubmissionFilter();
                },
                find: submission_locator_1.findSubmissionRowAcrossPages,
                status: submission_locator_1.approvedSubmissionRowStatus
            });
            return found?.row;
        }
        finally {
            // v0.3.0 never removed this key: subsequent Check result / Retry probes
            // silently stopped traversing pages for the same Goods ID.
            this.submissionLookups.delete(key);
        }
    }
    async clearSubmissionFilter() {
        const input = (0, selectors_1.productSearchInput)();
        if (!input?.value.trim())
            return;
        const before = (0, target_scanner_1.pageSignature)(), beforeTotal = (0, pagination_1.paginationView)().totalRows;
        (0, dom_1.setTextInput)(input, '');
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, composed: true }));
        input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, composed: true }));
        await (0, dom_1.waitFor)(() => {
            const after = (0, target_scanner_1.pageSignature)(), nowTotal = (0, pagination_1.paginationView)().totalRows;
            const table = document.querySelector('table');
            if (input.value.trim() || !after || (0, dom_1.isBusy)(table ?? document.body))
                return undefined;
            // Search text disappearing is not proof the filtered table reloaded.
            return (after !== before || nowTotal !== beforeTotal) ? true : undefined;
        }, { timeoutMs: 15_000, stableMs: 450, code: 'SUBMISSION_FILTER_CLEAR_UNVERIFIED',
            message: 'Cannot confirm that Temu cleared the Seller search filter. No Submit will be repeated.' });
    }
    async checkSubmission(runId, goodsId, lookup = false) {
        // A Products fallback must independently verify its freshly loaded row.
        // Stored proof may originate in a different tab; it is valid for ordinary
        // recovery, but cannot stand in for this fallback's current DOM evidence.
        const journal = await readSubmissionJournal(runId, goodsId);
        if (!lookup && journal) {
            const success = (0, submission_modal_1.findSubmissionSuccessModal)();
            if (success) {
                // The work tab is owned by exactly this run/Goods ID. Its durable
                // Submit intent must exist before a popup can be accepted as proof,
                // even if Temu has redirected the editor to /products.html.
                const evidence = { kind: 'success-message', text: success.text,
                    url: evidenceUrl(), observedAt: new Date().toISOString(), goodsId };
                await this.persistEvidence(runId, journal.commandId, goodsId, evidence, () => {
                    if (success.acknowledge.isConnected && !(0, dom_1.isDisabled)(success.acknowledge))
                        success.acknowledge.click();
                });
                return { ok: true, data: { evidence } };
            }
        }
        const observed = lookup ? undefined : this.watchers.get(`${runId}:${goodsId}`)?.evidence;
        if (observed)
            return { ok: true, data: { evidence: observed } };
        if (!lookup && journal?.evidence)
            return { ok: true, data: { evidence: journal.evidence } };
        if (lookup && location.pathname === '/products.html') {
            const row = await this.submittedListingRow(runId, goodsId, true);
            const status = row ? (0, selectors_1.approvedListingStatus)(row) : undefined;
            if (status) {
                const evidence = { kind: 'listing-status', text: `Goods ID ${goodsId}: ${status}`, url: evidenceUrl(), observedAt: new Date().toISOString(), goodsId };
                await this.persistEvidence(runId, journal?.commandId ?? 'verify-result', goodsId, evidence);
                return { ok: true, data: { evidence } };
            }
        }
        const current = document.querySelector('#publish-form-wrapper');
        const errors = current ? (0, dom_1.visibleValidationErrors)(current) : [];
        if (errors.length)
            return { ok: false, error: { code: 'SUBMIT_VALIDATION_ERROR', message: 'Temu shows validation errors after Submit.', detail: errors.join(' | '), retryable: false, step: 'confirm' } };
        // A redirect, closed modal, disappeared row or empty page is not proof.
        return { ok: true, data: { text: 'No explicit submission confirmation has been observed.' } };
    }
}
exports.TemuAdapter = TemuAdapter;
function validateImagePayload(image) {
    if (!image || typeof image.base64 !== 'string' || !image.base64 || image.base64.length > Math.ceil(config_1.MAX_IMAGE_BYTES * 4 / 3) + 8 || !Number.isInteger(image.size) || image.size <= 0 || image.size > config_1.MAX_IMAGE_BYTES)
        throw new errors_1.AppError('INVALID_IMAGE_PAYLOAD', 'The image payload is missing or exceeds the size limit.', undefined, false);
    if (!/^image\/(?:png|jpeg|webp|bmp|avif)$/.test(image.mime) || !/^[a-f\d]{64}$/i.test(image.sha256))
        throw new errors_1.AppError('INVALID_IMAGE_PAYLOAD', 'The image payload type or fingerprint is invalid.', undefined, false);
    if (!image.name || /[\/\\\x00]/.test(image.name))
        throw new errors_1.AppError('INVALID_IMAGE_NAME', 'The image filename is invalid.', undefined, false);
}
function payloadToFile(image) {
    let binary;
    try {
        binary = atob(image.base64);
    }
    catch {
        throw new errors_1.AppError('INVALID_IMAGE_PAYLOAD', 'The image payload cannot be decoded.', undefined, false);
    }
    if (binary.length !== image.size)
        throw new errors_1.AppError('IMAGE_PAYLOAD_SIZE_MISMATCH', 'The image payload length does not match the prepared file.', undefined, false);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++)
        bytes[i] = binary.charCodeAt(i);
    return new File([bytes], image.name, { type: image.mime, lastModified: Date.now() });
}

},
2:function(require,module,exports){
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
3:function(require,module,exports){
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
4:function(require,module,exports){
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
exports.normalizeText = void 0;
exports.isVisible = isVisible;
exports.isDisabled = isDisabled;
exports.exactElements = exactElements;
exports.unique = unique;
exports.namedButton = namedButton;
exports.clickControl = clickControl;
exports.setTextInput = setTextInput;
exports.waitFor = waitFor;
exports.visibleValidationErrors = visibleValidationErrors;
exports.notificationTexts = notificationTexts;
exports.throwNewPageError = throwNewPageError;
exports.isBusy = isBusy;
const errors_1 = require("../shared/errors");
const normalizeText = (value) => (value ?? '').replace(/\s+/g, ' ').trim();
exports.normalizeText = normalizeText;
function isVisible(element) {
    if (!element.isConnected)
        return false;
    const view = element.ownerDocument.defaultView;
    for (let node = element; node; node = node.parentElement) {
        if (node.hasAttribute('hidden') || node.getAttribute('aria-hidden') === 'true')
            return false;
        const style = view?.getComputedStyle(node);
        if (style && (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || style.opacity === '0'))
            return false;
    }
    return element.getClientRects().length > 0;
}
function isDisabled(element) {
    if (element.closest('[disabled], [aria-disabled="true"], [inert]'))
        return true;
    // tabindex=-1 is normal for Temu's div[role=button]. CBX_groupDisabled is
    // also present on enabled checkbox decorations, so do not fuzzy-match it.
    return [...element.classList].some(token => /(?:^|[_-])disabled(?:[_-]|$)/i.test(token));
}
function exactElements(scope, selector, text, visible = true) {
    return [...scope.querySelectorAll(selector)].filter(el => (0, exports.normalizeText)(el.textContent) === text && (!visible || isVisible(el)));
}
function unique(values, code, label) {
    if (values.length !== 1)
        throw new errors_1.AppError(code, `Cannot identify exactly one ${label}.`, `Found ${values.length}; Temu's page structure may have changed.`);
    return values[0];
}
function namedButton(scope, text) {
    return unique(exactElements(scope, 'button, [role="button"]', text), 'CONTROL_NOT_FOUND', `"${text}" control`);
}
function clickControl(element) {
    if (!isVisible(element))
        throw new errors_1.AppError('CONTROL_NOT_VISIBLE', 'The requested control is not visible.');
    if (isDisabled(element))
        throw new errors_1.AppError('CONTROL_DISABLED', 'The requested control is disabled.', (0, exports.normalizeText)(element.textContent));
    element.scrollIntoView?.({ block: 'center', inline: 'nearest' });
    element.click();
}
function setTextInput(input, value) {
    if (isDisabled(input) || input.readOnly)
        throw new errors_1.AppError('INPUT_DISABLED', 'The requested text field is not editable.');
    const view = input.ownerDocument.defaultView;
    const setter = Object.getOwnPropertyDescriptor(view?.HTMLInputElement.prototype ?? HTMLInputElement.prototype, 'value')?.set;
    if (!setter)
        throw new errors_1.AppError('INPUT_SETTER_UNAVAILABLE', 'Cannot update this input using its native setter.');
    input.focus();
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    input.blur();
}
/** Wait for observed state, with a small polling fallback for properties/SPA URL
 * changes which do not generate DOM mutations. No fixed-delay automation. */
function waitFor(read, options = {}) {
    const { timeoutMs = 25_000, stableMs = 0, code = 'PAGE_TIMEOUT', message = 'Timed out waiting for Temu to update.', detail } = options;
    return new Promise((resolve, reject) => {
        let settled = false;
        let validSince = 0;
        let observer;
        let poll;
        let timeout;
        const finish = (value, error) => {
            if (settled)
                return;
            settled = true;
            observer?.disconnect();
            if (poll)
                clearInterval(poll);
            if (timeout)
                clearTimeout(timeout);
            if (error)
                reject(error);
            else
                resolve(value);
        };
        const check = () => {
            if (settled)
                return;
            try {
                const value = read();
                if (value !== false && value !== null && value !== undefined) {
                    validSince ||= Date.now();
                    if (Date.now() - validSince >= stableMs)
                        finish(value);
                }
                else
                    validSince = 0;
            }
            catch (error) {
                finish(undefined, error);
            }
        };
        observer = new MutationObserver(check);
        if (document.documentElement)
            observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
        poll = setInterval(check, 150);
        timeout = setTimeout(() => finish(undefined, new errors_1.AppError(code, message, detail)), timeoutMs);
        check();
    });
}
function visibleValidationErrors(scope) {
    const selector = '[data-testid="beast-core-form-item-error"], [class*="Form_itemError"], [class*="Form_errorMessage"], [class*="Form_error_"], [aria-invalid="true"]';
    const messages = [...scope.querySelectorAll(selector)].filter(isVisible).map(element => {
        if (element.matches('[aria-invalid="true"]')) {
            const describedBy = element.getAttribute('aria-describedby');
            const description = describedBy?.split(/\s+/).map(id => element.ownerDocument.getElementById(id)?.textContent ?? '').join(' ');
            return (0, exports.normalizeText)(description || element.closest('[data-testid="beast-core-form-item"]')?.textContent || 'A required field is invalid.');
        }
        return (0, exports.normalizeText)(element.textContent);
    }).filter(Boolean);
    return [...new Set(messages)].map(text => text.slice(0, 500));
}
const NOTIFICATION_SELECTOR = '[role="alert"], [role="status"], [aria-live="assertive"], [data-testid*="message"], [data-testid*="notification"], [class*="Toast_"], [class*="toast-"], [class*="Message_"]';
function notificationTexts(doc = document) {
    return new Set([...doc.querySelectorAll(NOTIFICATION_SELECTOR)].filter(isVisible).map(el => (0, exports.normalizeText)(el.textContent)).filter(text => text.length > 0 && text.length <= 600));
}
function throwNewPageError(previous, doc = document) {
    for (const text of notificationTexts(doc)) {
        if (!previous.has(text) && /\b(?:error|failed|failure|unable|cannot|can't|invalid|required|not uploaded|try again)\b/i.test(text)) {
            throw new errors_1.AppError('TEMU_ERROR', text.slice(0, 500));
        }
    }
}
function isBusy(scope) {
    return [...scope.querySelectorAll('[aria-busy="true"], [data-testid="beast-core-spin-mask"], [data-testid="beast-core-spin-spinner"], [class*="UPD_uploading"]')].some(isVisible);
}

},
7:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.descriptionStepControl = descriptionStepControl;
const dom_1 = require("./dom");
/** Locate the label in the FIVE-STEP editor navigation, never in the product
 * form or seller assistant. Temu has several other "Product description" labels.
 * If the header is ambiguous, leave navigation to the verified URL fallback. */
function descriptionStepControl(doc = document) {
    const candidates = [...doc.querySelectorAll('[role="tab"], button, a, span, div')]
        .filter(el => (0, dom_1.isVisible)(el) && (0, dom_1.normalizeText)(el.textContent) === 'Product description'
        && !el.closest('#publish-form-wrapper, [data-testid="beast-core-modal"], [role="dialog"]'));
    const candidatesInStepper = candidates.filter(el => {
        for (let node = el.parentElement, level = 0; node && node !== doc.body && level < 9; node = node.parentElement, level++) {
            const text = (0, dom_1.normalizeText)(node.textContent);
            if (text.length <= 350 && text.includes('Product description') && text.includes('Product details')
                && text.includes('Variations') && text.includes('Offer') && text.includes('Safety and compliance'))
                return true;
        }
        return false;
    });
    const leaf = candidatesInStepper.filter(el => !candidatesInStepper.some(other => other !== el && el.contains(other)));
    // Click the leaf label: the event bubbles to Temu's tab handler without
    // guessing the hashed class name or clicking a different action.
    return leaf.length === 1 ? leaf[0] : undefined;
}

},
8:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PriceEditor = void 0;
const config_1 = require("../shared/config");
const errors_1 = require("../shared/errors");
const operations_reader_1 = require("../seller/operations-reader");
const operations_1 = require("../seller/operations");
const inactive_restrictions_1 = require("../seller/inactive-restrictions");
const tab_state_1 = require("../seller/tab-state");
const selectors_1 = require("./selectors");
const dom_1 = require("./dom");
const JOURNAL_KEY = 'topSalesManagerPriceEditorJournalV1';
const MODALS = '[data-testid="beast-core-modal"],[role="dialog"]';
const PROCESSING_TITLE = 'A new base price you applied is being processed';
const MAX_PAGES = 200;
const titleKey = (value) => (0, dom_1.normalizeText)(value).normalize('NFKC').toLocaleLowerCase('en-US');
const sameTitle = (a, b) => titleKey(a) === titleKey(b);
const cents = (n) => Math.round(n * 100);
function moneyValues(text) {
    const tokens = [...text.matchAll(/\$\s*([+-]?[\d,.]+)/g)];
    // Validate every complete currency token. A malformed decimal/grouping must
    // never degrade into its integer prefix or a different amount.
    if (tokens.length !== (text.match(/\$/g) ?? []).length)
        return [];
    const pattern = /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/;
    if (tokens.some(m => !pattern.test(m[1])))
        return [];
    return tokens.map(m => Number(m[1].replace(/,/g, '')));
}
function money(text) {
    const values = moneyValues(text);
    return values.length === 1 && Number.isFinite(values[0]) ? values[0] : undefined;
}
function readyButton(scope, label) {
    const button = (0, dom_1.namedButton)(scope, label);
    if ((0, dom_1.isDisabled)(button))
        throw new errors_1.AppError('CONTROL_DISABLED', `Nút ${label} chưa sẵn sàng. Chưa gửi yêu cầu giá.`);
    return button;
}
function isValidMoney(value) {
    return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1_000_000 && Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}
function validateTarget(target, runId) {
    if (typeof runId !== 'string' || !runId || runId.length > 200 || !target || typeof target !== 'object'
        || ![target.sellerMallId, target.goodsId, target.skuId].every(id => typeof id === 'string' && /^\d{1,40}$/.test(id))
        || typeof target.productTitle !== 'string' || target.productTitle.trim().length < 3 || target.productTitle.length > 2000
        || typeof target.sourceKey !== 'string' || !/^\d{1,40}:\d{1,40}$/.test(target.sourceKey)
        || !isValidMoney(target.oldBasePrice) || !isValidMoney(target.newBasePrice))
        throw new errors_1.AppError('PRICE_TARGET_INVALID', 'Dữ liệu định danh hoặc giá cập nhật không hợp lệ.', undefined, false);
}
function targetKey(t) {
    return JSON.stringify([t.sellerMallId, t.goodsId, t.skuId, t.sourceKey, t.productTitle, t.oldBasePrice, t.newBasePrice, t.variantLabel ?? '']);
}
function sameOwner(j, runId, target) {
    return Boolean(j && j.runId === runId && targetKey(j.target) === targetKey(target));
}
function readJournal() {
    let raw;
    try {
        raw = sessionStorage.getItem(JOURNAL_KEY);
    }
    catch {
        throw new errors_1.AppError('PRICE_JOURNAL_UNAVAILABLE', 'Không đọc được checkpoint sửa giá trong tab Seller.');
    }
    if (raw === null)
        return undefined;
    try {
        const j = JSON.parse(raw);
        validateTarget(j.target, j.runId);
        if (j.schema !== 1 || !['opening', 'prepared', 'submit-intent', 'confirmation', 'confirm-intent', 'processing', 'dismissed'].includes(j.phase)
            || typeof j.submitAttempted !== 'boolean' || typeof j.confirmAttempted !== 'boolean' || !Number.isFinite(Date.parse(j.observedAt)))
            throw Error('Invalid journal');
        return j;
    }
    catch {
        throw new errors_1.AppError('PRICE_JOURNAL_UNCERTAIN', 'Checkpoint sửa giá không hợp lệ. Không tự gửi lại giá.', undefined, false);
    }
}
function saveJournal(j) {
    try {
        sessionStorage.setItem(JOURNAL_KEY, JSON.stringify({ ...j, observedAt: new Date().toISOString() }));
    }
    catch {
        throw new errors_1.AppError('PRICE_JOURNAL_UNAVAILABLE', 'Không lưu được checkpoint trước thao tác giá; đã dừng.');
    }
}
function modals(doc = document) {
    const candidates = [...doc.querySelectorAll(MODALS)].filter(dom_1.isVisible);
    return candidates.filter(el => !candidates.some(other => other !== el && other.contains(el)));
}
function hasExact(scope, text) {
    return [...scope.querySelectorAll('h1,h2,h3,div,p,span')].some(el => (0, dom_1.isVisible)(el) && (0, dom_1.normalizeText)(el.textContent) === text);
}
function uniqueModal(predicate) {
    const found = modals().filter(predicate);
    if (found.length > 1)
        throw new errors_1.AppError('PRICE_MODAL_AMBIGUOUS', 'Có nhiều popup giá cùng loại. Hãy kiểm tra tab Seller.');
    return found[0];
}
function editModal() {
    return uniqueModal(modal => Boolean(modal.querySelector('[data-edit-price-modal="true"]')) && hasExact(modal, 'Edit base price'));
}
function confirmModal() {
    return uniqueModal(modal => hasExact(modal, 'Confirm price adjustment'));
}
function processingModal() {
    return uniqueModal(modal => hasExact(modal, PROCESSING_TITLE));
}
function assertAllowedModals(allowed) {
    if (modals().some(modal => !allowed.includes(modal)))
        throw new errors_1.AppError('PRICE_FOREIGN_MODAL', 'Có popup khác đang mở trên Seller. Không tự bấm nút trong popup chưa xác định.');
}
function assertInactive() {
    if (location.origin !== config_1.TEMU_ORIGIN || location.pathname !== '/products.html')
        throw new errors_1.AppError('PRICE_PRODUCTS_REQUIRED', 'Cập nhật giá chỉ chạy trên trang Seller Products.');
    if ((0, tab_state_1.sellerProductsTabState)('Inactive') !== 'active')
        throw new errors_1.AppError('PRICE_INACTIVE_REQUIRED', 'Tab Inactive không còn được chọn; đã dừng cập nhật giá.');
}
function productRows(target) {
    return [...document.querySelectorAll('tr[data-testid="beast-core-table-body-tr"],tbody tr')]
        .filter(row => (0, dom_1.isVisible)(row) && !row.closest(MODALS) && (0, selectors_1.rowGoodsId)(row) === target.goodsId);
}
function liveRow(target, requireOldPrice) {
    assertInactive();
    const rows = productRows(target);
    if (rows.length !== 1)
        throw new errors_1.AppError('PRICE_ROW_AMBIGUOUS', 'Không xác định được duy nhất dòng Goods ID cần sửa giá.');
    const row = rows[0], record = (0, operations_reader_1.recordFromRow)(row, target.goodsId, 1, 0);
    // Live pre-click guard: status/pricing may change AFTER a preview was scanned.
    // Also protects legacy saved plans when they are resumed after an upgrade.
    const restriction = (0, inactive_restrictions_1.inactiveRowRestriction)(record);
    if (restriction)
        throw new errors_1.AppError('PRICE_INACTIVE_BLOCKED', restriction.reason);
    if (record.skuIds.length !== 1 || record.skuIds[0] !== target.skuId)
        throw new errors_1.AppError('PRICE_SKU_MISMATCH', 'SKU trên Seller không khớp mục đã chọn. Không áp giá cho nhóm SKU chưa xác định.');
    if (record.status !== 'Inactive' || !sameTitle(record.productTitle, target.productTitle))
        throw new errors_1.AppError('PRICE_ROW_CHANGED', 'Tên hoặc trạng thái sản phẩm Seller đã thay đổi. Hãy tải lại dữ liệu giá.');
    if (requireOldPrice) {
        const current = money(record.basePrice);
        if (current === undefined || cents(current) !== cents(target.oldBasePrice) || !record.priceApproved)
            throw new errors_1.AppError('PRICE_CURRENT_CHANGED', 'Giá Base hiện tại hoặc trạng thái duyệt giá đã thay đổi. Hãy tải lại trước khi cập nhật.');
    }
    return row;
}
function exactProductTitle(scope, target, kind) {
    const selector = kind === 'edit' ? '[class*="goodName-"],[class*="goodNameWrap-"]' : '[class*="nameWrap-"] [class*="name-"]';
    const titles = [...scope.querySelectorAll(selector)].filter(dom_1.isVisible)
        .map(el => (0, dom_1.normalizeText)(el.getAttribute('title') || el.textContent));
    if (titles.length !== 1 || !sameTitle(titles[0], target.productTitle))
        throw new errors_1.AppError('PRICE_MODAL_PRODUCT_MISMATCH', 'Sản phẩm trong popup giá không khớp dòng Goods ID/SKU đã chọn.');
    if (target.variantLabel) {
        const spec = scope.querySelector(kind === 'edit' ? '[class*="specName-"]' : '[class*="sku-"]');
        if (!spec || (0, dom_1.normalizeText)(spec.textContent) !== (0, dom_1.normalizeText)(target.variantLabel))
            throw new errors_1.AppError('PRICE_MODAL_VARIANT_MISMATCH', 'Biến thể trong popup không khớp mục đã chọn.');
    }
}
function editOldPrice(modal) {
    const candidates = [...modal.querySelectorAll('[class*="priceRow-"]')]
        .filter(el => (0, dom_1.isVisible)(el) && (0, dom_1.normalizeText)(el.textContent).startsWith('Current base price'));
    return candidates.length === 1 ? money(candidates[0].textContent ?? '') : undefined;
}
function verifyEdit(modal, target) {
    if ((0, dom_1.isBusy)(modal))
        throw new errors_1.AppError('PRICE_MODAL_BUSY', 'Popup giá đang tải dữ liệu.');
    exactProductTitle(modal, target, 'edit');
    const old = editOldPrice(modal);
    if (old === undefined || cents(old) !== cents(target.oldBasePrice))
        throw new errors_1.AppError('PRICE_MODAL_CURRENT_MISMATCH', 'Giá hiện tại trong popup khác giá đã chốt trên bảng.');
    const inputs = [...modal.querySelectorAll('[data-edit-price-modal="true"] [data-field="newPrice"] input[data-testid="beast-core-inputNumber-htmlInput"]')].filter(dom_1.isVisible);
    if (inputs.length !== 1)
        throw new errors_1.AppError('PRICE_INPUT_MISSING', 'Không xác định được duy nhất ô New base price.');
    return inputs[0];
}
function verifyConfirmation(modal, target) {
    if ((0, dom_1.isBusy)(modal))
        throw new errors_1.AppError('PRICE_MODAL_BUSY', 'Popup xác nhận giá đang tải.');
    const text = (0, dom_1.normalizeText)(modal.textContent);
    const goods = (0, operations_reader_1.parseVisibleSellerGoodsIds)(text), skus = (0, operations_reader_1.parseVisibleSellerSkuIds)(text);
    if (goods.length !== 1 || goods[0] !== target.goodsId || skus.length !== 1 || skus[0] !== target.skuId)
        throw new errors_1.AppError('PRICE_CONFIRM_ID_MISMATCH', 'Goods ID hoặc SKU ID trong Confirm price adjustment không khớp.');
    // The supplied confirmation shows Product info / Current base price / New
    // base price, then the old, new and optional reduction amounts in that order.
    if (!/Current base price/.test(text) || !/New base price/.test(text))
        throw new errors_1.AppError('PRICE_CONFIRM_AMOUNT_MISSING', 'Không đọc được nhãn giá trong popup xác nhận.');
    const amounts = moneyValues(text);
    if (amounts.length < 2 || amounts.length > 3 || cents(amounts[0]) !== cents(target.oldBasePrice) || cents(amounts[1]) !== cents(target.newBasePrice))
        throw new errors_1.AppError('PRICE_CONFIRM_AMOUNT_MISMATCH', 'Giá trong popup xác nhận không khớp giá đã chọn.');
    (0, dom_1.namedButton)(modal, 'Confirm');
}
function processingValues(modal) {
    const labels = ['Current base price:', 'New base price:', 'Date applied:'];
    for (const node of modal.querySelectorAll('div')) {
        const children = [...node.children];
        if (children.length !== 3 || children.some((el, i) => (0, dom_1.normalizeText)(el.textContent) !== labels[i]))
            continue;
        const parent = node.parentElement;
        if (!parent)
            continue;
        const siblings = [...parent.children].filter(el => el !== node && el.children.length === 3);
        if (siblings.length !== 1)
            continue;
        const values = [...siblings[0].children].map(el => (0, dom_1.normalizeText)(el.textContent));
        const old = money(values[0]), next = money(values[1]);
        if (old !== undefined && next !== undefined && /^\d{4}[/-]\d{2}[/-]\d{2}\s+\d{2}:\d{2}(?::\d{2})?$/.test(values[2]))
            return { old, next, appliedAt: values[2] };
    }
    return undefined;
}
/** Temu can leave its spin overlay/spinner DOM mounted even after the final
 * processing receipt is completely rendered. These nodes must not veto an
 * otherwise complete receipt. Validation of the *exact* product, old/new
 * prices and owning journal still happens in processingEvidence(), before
 * the background persists a receipt and before any OK click. */
function resultContentReady(modal) {
    if (!(0, dom_1.isVisible)(modal) || !hasExact(modal, PROCESSING_TITLE))
        return false;
    if (!processingValues(modal))
        return false;
    return [...modal.querySelectorAll('button,[role="button"]')]
        .some(el => (0, dom_1.isVisible)(el) && (0, dom_1.normalizeText)(el.textContent) === 'OK' && !(0, dom_1.isDisabled)(el));
}
function processingEvidence(modal, target) {
    if (!resultContentReady(modal))
        throw new errors_1.AppError('PRICE_MODAL_BUSY', 'Temu đang tải kết quả yêu cầu giá.');
    exactProductTitle(modal, target, 'processing');
    const values = processingValues(modal);
    if (!values || cents(values.old) !== cents(target.oldBasePrice) || cents(values.next) !== cents(target.newBasePrice))
        throw new errors_1.AppError('PRICE_RESULT_AMOUNT_MISMATCH', 'Giá trong thông báo xử lý không khớp yêu cầu vừa gửi.');
    (0, dom_1.namedButton)(modal, 'OK');
    return { kind: 'processing-popup', sellerMallId: target.sellerMallId, goodsId: target.goodsId, skuId: target.skuId,
        productTitle: target.productTitle, oldBasePrice: values.old, newBasePrice: values.next,
        observedAt: new Date().toISOString(), appliedAt: values.appliedAt, text: PROCESSING_TITLE };
}
function currentPriceEvidence(target) {
    if (modals().length)
        return undefined;
    const row = liveRow(target, false), cell = (0, selectors_1.basePriceCell)(row), value = cell ? money(cell.textContent ?? '') : undefined;
    if (value === undefined || cents(value) !== cents(target.newBasePrice) || !(0, selectors_1.hasApprovedBasePrice)(row))
        return undefined;
    return { kind: 'current-price', sellerMallId: target.sellerMallId, goodsId: target.goodsId, skuId: target.skuId,
        productTitle: target.productTitle, oldBasePrice: target.oldBasePrice, newBasePrice: value, observedAt: new Date().toISOString(),
        text: 'The exact Seller Goods ID and SKU show the requested approved base price.' };
}
/** One target-owned editor on a Products tab. Background persists financial
 * intent before each action and its receipt before requesting PRICE_DISMISS. */
class PriceEditor {
    timeoutMs;
    stableMs;
    constructor(options = {}) { this.timeoutMs = options.timeoutMs ?? 30_000; this.stableMs = options.stableMs ?? 180; }
    async execute(runId, action) {
        let clicked = false;
        try {
            validateTarget(action.target, runId);
            const journal = readJournal();
            if (sameOwner(journal, runId, action.target)) {
                if (action.type === 'PRICE_SUBMIT')
                    clicked = journal.submitAttempted;
                if (action.type === 'PRICE_CONFIRM')
                    clicked = journal.confirmAttempted;
                if (action.type === 'PRICE_PREPARE')
                    clicked = journal.submitAttempted || journal.confirmAttempted;
            }
            const markClicked = () => { clicked = true; };
            let result;
            switch (action.type) {
                case 'PRICE_PREPARE':
                    result = await this.prepare(runId, action.target);
                    break;
                case 'PRICE_SUBMIT':
                    result = await this.submit(runId, action.target, markClicked);
                    break;
                case 'PRICE_CONFIRM':
                    result = await this.confirm(runId, action.target, markClicked);
                    break;
                case 'PRICE_CHECK':
                    result = this.check(runId, action.target);
                    break;
                case 'PRICE_DISMISS':
                    result = await this.dismiss(runId, action.target, markClicked);
                    break;
                case 'PRICE_CANCEL':
                    result = await this.cancel(runId, action.target, markClicked);
                    break;
                default: throw new errors_1.AppError('PRICE_ACTION_INVALID', 'Thao tác cập nhật giá không được hỗ trợ.');
            }
            return { ok: true, data: { clicked, priceResult: { ...result, clicked } } };
        }
        catch (error) {
            const issue = (0, errors_1.toIssue)(error);
            if (issue.code === 'PRICE_JOURNAL_UNCERTAIN' && ['PRICE_SUBMIT', 'PRICE_CONFIRM', 'PRICE_PREPARE'].includes(action.type))
                clicked = true;
            return { ok: false, data: { clicked }, error: issue };
        }
    }
    owner(runId, target) {
        const j = readJournal();
        if (!sameOwner(j, runId, target))
            throw new errors_1.AppError('PRICE_EDITOR_NOT_OWNED', 'Popup giá không thuộc mục hiện tại của hàng đợi.');
        return j;
    }
    /** Refresh only between successfully acknowledged products, never before an
     * owned processing receipt has been persisted and dismissed. This is an
     * operator-requested, single All -> Inactive round trip, NOT polling. */
    async refreshInactiveBetweenItems() {
        assertInactive();
        assertAllowedModals([]);
        if (location.origin !== config_1.TEMU_ORIGIN || location.pathname !== '/products.html')
            throw new errors_1.AppError('PRICE_PRODUCTS_REQUIRED', 'Seller Products tab has changed.');
        const all = (0, tab_state_1.sellerProductsTabControl)('All');
        if (!all || !(0, dom_1.isVisible)(all))
            throw new errors_1.AppError('PRICE_REFRESH_TAB_MISSING', 'Không tìm thấy tab All để làm mới danh sách Seller.');
        (0, dom_1.clickControl)(all);
        await (0, dom_1.waitFor)(() => (0, tab_state_1.sellerProductsTabState)('All') === 'active' && (0, tab_state_1.sellerProductsTabState)('Inactive') !== 'active' ? true : undefined, { timeoutMs: this.timeoutMs, stableMs: 450, code: 'PRICE_REFRESH_ALL_FAILED', message: 'Không xác minh được Seller đã chuyển sang All; đã tạm dừng an toàn.' });
        const inactive = (0, tab_state_1.sellerProductsTabControl)('Inactive');
        if (!inactive || !(0, dom_1.isVisible)(inactive))
            throw new errors_1.AppError('PRICE_REFRESH_TAB_MISSING', 'Không tìm thấy tab Inactive sau khi chuyển All.');
        (0, dom_1.clickControl)(inactive);
        await (0, dom_1.waitFor)(() => {
            if ((0, tab_state_1.sellerProductsTabState)('Inactive') !== 'active' || (0, tab_state_1.sellerProductsTabState)('All') === 'active')
                return undefined;
            const table = document.querySelector('table');
            if (!table || (0, dom_1.isBusy)(table))
                return undefined;
            const rows = [...document.querySelectorAll('tr[data-testid="beast-core-table-body-tr"]')].filter(dom_1.isVisible);
            return rows.length > 0 ? true : undefined;
        }, { timeoutMs: this.timeoutMs, stableMs: 650, code: 'PRICE_REFRESH_INACTIVE_FAILED', message: 'Tab Inactive chưa tải lại danh sách sau khi chuyển All; hàng đợi đã tạm dừng.' });
        assertInactive();
        assertAllowedModals([]);
    }
    async prepare(runId, target) {
        // Do not navigate away from a confirmation, result, or another user's form.
        const previous = readJournal(), current = editModal();
        if (sameOwner(previous, runId, target) && previous.submitAttempted)
            throw new errors_1.AppError('PRICE_ALREADY_ATTEMPTED', 'Giá đã được gửi hoặc chưa rõ kết quả. Hãy dùng Kiểm tra kết quả.');
        if (current) {
            if (!sameOwner(previous, runId, target) || !['opening', 'prepared'].includes(previous.phase))
                throw new errors_1.AppError('PRICE_EDITOR_NOT_OWNED', 'Có form sửa giá khác đang mở. Hãy kiểm tra trên Seller.');
            assertAllowedModals([current]);
            liveRow(target, true);
            const input = verifyEdit(current, target);
            (0, dom_1.setTextInput)(input, target.newBasePrice.toFixed(2));
            saveJournal({ ...previous, phase: 'prepared' });
            return { state: 'prepared' };
        }
        assertAllowedModals([]);
        if (previous && previous.phase !== 'dismissed' && (previous.submitAttempted || previous.confirmAttempted))
            throw new errors_1.AppError('PRICE_PREVIOUS_UNRESOLVED', 'Tab Seller còn một yêu cầu giá chưa xác minh. Không mở yêu cầu mới.');
        // A previous item's successful OK is the only safe checkpoint for a
        // navigation refresh. The next item's live row/old price are revalidated
        // below before opening any pencil, regardless of the refreshed DOM.
        if (previous?.phase === 'dismissed' && previous.runId === runId && targetKey(previous.target) !== targetKey(target))
            await this.refreshInactiveBetweenItems();
        await (0, operations_reader_1.prepareSellerOperationsRead)('Inactive');
        let found = false, scanned = 0, totalRows;
        for (let page = 1; page <= MAX_PAGES; page++) {
            const snapshot = (0, operations_reader_1.readSellerOperationsPage)('Inactive');
            if (snapshot.totalRows !== undefined) {
                if (totalRows !== undefined && totalRows !== snapshot.totalRows)
                    throw new errors_1.AppError('PRICE_LIST_CHANGED', 'Danh sách Inactive thay đổi trong lúc tìm sản phẩm.');
                totalRows = snapshot.totalRows;
            }
            const matches = snapshot.products.filter(row => row.goodsId === target.goodsId);
            if (matches.length) {
                if (matches.length !== 1 || matches[0].skuIds.length !== 1 || matches[0].skuIds[0] !== target.skuId)
                    throw new errors_1.AppError('PRICE_SKU_MISMATCH', 'Goods ID có nhiều SKU hoặc SKU đã thay đổi; cần xác minh phạm vi áp giá.');
                found = true;
                break;
            }
            scanned += snapshot.products.length;
            const decision = (0, operations_1.decideSellerOperationPage)({ page, count: snapshot.products.length, scanned, totalRows, currentPage: snapshot.currentPage,
                hasNext: snapshot.hasNext, paginationUncertain: snapshot.paginationUncertain, maxPages: MAX_PAGES });
            if (decision === 'done')
                break;
            if (!await (0, operations_reader_1.nextSellerOperationsPage)('Inactive', snapshot.pageSignature))
                break;
        }
        if (!found)
            throw new errors_1.AppError('PRICE_TARGET_NOT_FOUND', 'Không tìm thấy đúng Goods ID/SKU trong tab Inactive.');
        const row = liveRow(target, true), cell = (0, selectors_1.basePriceCell)(row);
        const candidates = cell ? [...cell.querySelectorAll('[class*="priceEditIcon-"]')] : [];
        if (candidates.length !== 1)
            throw new errors_1.AppError('PRICE_PENCIL_MISSING', 'Không xác định được duy nhất nút bút sửa Base price trên đúng dòng.');
        // Some Seller rows reveal their price pencil through hover event handlers.
        // Request that normal UI state; never force style or click an invisible icon.
        if (cell && !(0, dom_1.isVisible)(candidates[0])) {
            for (const node of [row, cell, candidates[0]]) {
                node.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
                node.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
            }
            await (0, dom_1.waitFor)(() => { liveRow(target, true); return (0, dom_1.isVisible)(candidates[0]) ? true : undefined; }, { timeoutMs: this.timeoutMs, code: 'PRICE_PENCIL_HIDDEN', message: 'Nút bút sửa Base price chưa hiện trên dòng Seller.' });
        }
        const pencils = candidates.filter(dom_1.isVisible);
        if (pencils.length !== 1)
            throw new errors_1.AppError('PRICE_PENCIL_HIDDEN', 'Nút sửa Base price không hiển thị.');
        const journal = { schema: 1, runId, target: { ...target }, phase: 'opening', submitAttempted: false, confirmAttempted: false, observedAt: new Date().toISOString() };
        saveJournal(journal);
        assertAllowedModals([]);
        liveRow(target, true);
        (0, dom_1.clickControl)(pencils[0]);
        const modal = await (0, dom_1.waitFor)(() => {
            assertInactive();
            const candidate = editModal();
            if (!candidate || (0, dom_1.isBusy)(candidate))
                return undefined;
            assertAllowedModals([candidate]);
            verifyEdit(candidate, target);
            return candidate;
        }, { timeoutMs: this.timeoutMs, stableMs: this.stableMs, code: 'PRICE_EDITOR_TIMEOUT', message: 'Popup Edit base price không hiển thị đúng sản phẩm.' });
        liveRow(target, true);
        const input = verifyEdit(modal, target);
        (0, dom_1.setTextInput)(input, target.newBasePrice.toFixed(2));
        await (0, dom_1.waitFor)(() => {
            assertInactive();
            const active = editModal();
            if (active !== modal)
                return undefined;
            const value = verifyEdit(active, target).value.trim();
            return /^\d+(?:\.\d{1,2})?$/.test(value) && cents(Number(value)) === cents(target.newBasePrice) ? true : undefined;
        }, { timeoutMs: this.timeoutMs, stableMs: this.stableMs, code: 'PRICE_INPUT_UNVERIFIED', message: 'Temu chưa giữ đúng giá mới trong ô New base price.' });
        saveJournal({ ...journal, phase: 'prepared' });
        return { state: 'prepared' };
    }
    async submit(runId, target, markClicked) {
        const journal = this.owner(runId, target);
        if (journal.submitAttempted)
            throw new errors_1.AppError('PRICE_ALREADY_ATTEMPTED', 'Không gửi lại Submit khi chưa xác minh kết quả lần trước.');
        if (journal.phase !== 'prepared')
            throw new errors_1.AppError('PRICE_NOT_PREPARED', 'Chưa chuẩn bị đúng form và giá cần gửi.');
        liveRow(target, true);
        const modal = editModal();
        if (!modal)
            throw new errors_1.AppError('PRICE_EDITOR_MISSING', 'Form sửa giá không còn mở.');
        assertAllowedModals([modal]);
        const input = verifyEdit(modal, target), value = input.value.trim();
        if (!/^\d+(?:\.\d{1,2})?$/.test(value) || cents(Number(value)) !== cents(target.newBasePrice))
            throw new errors_1.AppError('PRICE_INPUT_CHANGED', 'Giá trong form đã thay đổi. Không Submit giá khác với bảng đã chọn.');
        const errors = (0, dom_1.visibleValidationErrors)(modal);
        if (errors.length)
            throw new errors_1.AppError('PRICE_VALIDATION_ERROR', errors.join(' · '));
        const button = readyButton(modal, 'Submit'), before = (0, dom_1.notificationTexts)();
        saveJournal({ ...journal, phase: 'submit-intent', submitAttempted: true });
        markClicked();
        (0, dom_1.clickControl)(button);
        return this.awaitResult(runId, target, before, true);
    }
    async confirm(runId, target, markClicked) {
        const journal = this.owner(runId, target);
        if (journal.confirmAttempted)
            throw new errors_1.AppError('PRICE_CONFIRM_ALREADY_ATTEMPTED', 'Không nhấn Confirm lần nữa khi kết quả chưa rõ.');
        if (!journal.submitAttempted || !['confirmation', 'submit-intent'].includes(journal.phase))
            throw new errors_1.AppError('PRICE_CONFIRM_NOT_OWNED', 'Chưa xác minh popup xác nhận của yêu cầu hiện tại.');
        liveRow(target, true);
        const modal = confirmModal();
        if (!modal)
            throw new errors_1.AppError('PRICE_CONFIRM_MISSING', 'Không tìm thấy popup Confirm price adjustment của yêu cầu.');
        const edit = editModal();
        assertAllowedModals(edit ? [edit, modal] : [modal]);
        verifyConfirmation(modal, target);
        const button = readyButton(modal, 'Confirm'), before = (0, dom_1.notificationTexts)();
        saveJournal({ ...journal, phase: 'confirm-intent', confirmAttempted: true });
        markClicked();
        (0, dom_1.clickControl)(button);
        return this.awaitResult(runId, target, before, false);
    }
    async awaitResult(runId, target, before, allowConfirmation) {
        return (0, dom_1.waitFor)(() => {
            assertInactive();
            (0, dom_1.throwNewPageError)(before);
            const journal = this.owner(runId, target), result = processingModal(), confirmation = confirmModal(), edit = editModal();
            if (result) {
                if (!resultContentReady(result))
                    return undefined;
                assertAllowedModals([result, ...(edit ? [edit] : [])]);
                const evidence = processingEvidence(result, target);
                saveJournal({ ...journal, phase: 'processing' });
                return { state: 'submitted', evidence };
            }
            if (confirmation && allowConfirmation) {
                if ((0, dom_1.isBusy)(confirmation))
                    return undefined;
                assertAllowedModals([confirmation, ...(edit ? [edit] : [])]);
                verifyConfirmation(confirmation, target);
                saveJournal({ ...journal, phase: 'confirmation' });
                return { state: 'confirmation-required' };
            }
            if (edit) {
                const errors = (0, dom_1.visibleValidationErrors)(edit);
                if (errors.length)
                    throw new errors_1.AppError('PRICE_VALIDATION_ERROR', errors.join(' · '));
            }
            assertAllowedModals([...(edit ? [edit] : []), ...(confirmation ? [confirmation] : [])]);
            return undefined;
        }, { timeoutMs: this.timeoutMs, stableMs: this.stableMs, code: 'PRICE_RESULT_UNKNOWN', message: 'Chưa xác minh được kết quả yêu cầu giá. Không tự gửi lại Submit/Confirm.' });
    }
    check(runId, target) {
        assertInactive();
        const journal = readJournal();
        // A processing popup has no Goods/SKU IDs. It is evidence only when this
        // tab's prior exact-row action owns it; title equality alone is insufficient.
        if (sameOwner(journal, runId, target) && journal.submitAttempted) {
            const result = processingModal(), confirmation = confirmModal(), edit = editModal();
            if (result && resultContentReady(result)) {
                assertAllowedModals([result, ...(edit ? [edit] : [])]);
                return { state: 'submitted', evidence: processingEvidence(result, target) };
            }
            if (confirmation && !(0, dom_1.isBusy)(confirmation) && !journal.confirmAttempted) {
                assertAllowedModals([confirmation, ...(edit ? [edit] : [])]);
                verifyConfirmation(confirmation, target);
                return { state: 'confirmation-required' };
            }
        }
        if (!modals().length) {
            const evidence = currentPriceEvidence(target);
            if (evidence)
                return { state: 'submitted', evidence };
        }
        return { state: 'not-observed' };
    }
    async cancel(runId, target, markClicked) {
        assertInactive();
        const journal = readJournal(), modal = editModal();
        if (!modal) {
            assertAllowedModals([]);
            if (journal && journal.phase !== 'dismissed' && (!sameOwner(journal, runId, target) || journal.submitAttempted || journal.confirmAttempted))
                throw new errors_1.AppError('PRICE_CANCEL_UNSAFE', 'Còn checkpoint yêu cầu giá chưa xác minh; không tự xóa.');
            if (sameOwner(journal, runId, target) && !journal.submitAttempted && !journal.confirmAttempted)
                saveJournal({ ...journal, phase: 'dismissed' });
            return { state: 'dismissed' };
        }
        if (!sameOwner(journal, runId, target))
            throw new errors_1.AppError('PRICE_EDITOR_NOT_OWNED', 'Form giá đang mở không thuộc hàng đợi hiện tại.');
        if (journal.submitAttempted || journal.confirmAttempted)
            throw new errors_1.AppError('PRICE_CANCEL_UNSAFE', 'Không hủy form đã có thao tác gửi giá.');
        assertAllowedModals([modal]);
        liveRow(target, true);
        const value = verifyEdit(modal, target).value.trim();
        if (value !== '' && (!/^\d+(?:\.\d{1,2})?$/.test(value) || cents(Number(value)) !== cents(target.newBasePrice)))
            throw new errors_1.AppError('PRICE_INPUT_CHANGED', 'Form giá đã được thay đổi ngoài hàng đợi; hãy kiểm tra trước khi hủy.');
        markClicked();
        (0, dom_1.clickControl)((0, dom_1.namedButton)(modal, 'Cancel'));
        await (0, dom_1.waitFor)(() => { assertInactive(); return !(0, dom_1.isVisible)(modal) && !modals().length ? true : undefined; }, { timeoutMs: this.timeoutMs, stableMs: this.stableMs, code: 'PRICE_CANCEL_UNVERIFIED', message: 'Chưa xác minh form sửa giá đã được hủy.' });
        saveJournal({ ...journal, phase: 'dismissed' });
        return { state: 'dismissed' };
    }
    async dismiss(runId, target, markClicked) {
        assertInactive();
        const journal = readJournal(), result = processingModal();
        if (!result) {
            assertAllowedModals([]);
            if (sameOwner(journal, runId, target) && journal.submitAttempted) {
                // PRICE_DISMISS is an acknowledgement from the background after it
                // durably saved matching evidence. A user may already have clicked OK
                // between a read-only PRICE_CHECK and this cleanup action.
                saveJournal({ ...journal, phase: 'dismissed' });
                return { state: 'dismissed' };
            }
            if (currentPriceEvidence(target))
                return { state: 'dismissed' };
            throw new errors_1.AppError('PRICE_RESULT_NOT_OWNED', 'Chưa có kết quả đúng mục để đóng popup.');
        }
        if (!sameOwner(journal, runId, target) || !journal.submitAttempted)
            throw new errors_1.AppError('PRICE_RESULT_NOT_OWNED', 'Không đóng thông báo giá không thuộc yêu cầu hiện tại.');
        const edit = editModal();
        assertAllowedModals([result, ...(edit ? [edit] : [])]);
        // The durable background receipt is already saved before this action.
        // Recheck exact title and both prices; never dismiss an unknown popup.
        processingEvidence(result, target);
        markClicked();
        (0, dom_1.clickControl)(readyButton(result, 'OK'));
        const closed = () => { assertInactive(); return !(0, dom_1.isVisible)(result) && !modals().length ? true : undefined; };
        try {
            await (0, dom_1.waitFor)(closed, { timeoutMs: 3500, stableMs: this.stableMs, code: 'PRICE_OK_STILL_OPEN', message: 'Popup kết quả vẫn đang mở sau khi nhấn OK.' });
        }
        catch (error) {
            if (!(error instanceof errors_1.AppError) || error.code !== 'PRICE_OK_STILL_OPEN')
                throw error;
            // OK only acknowledges a previously persisted price receipt; a single
            // bounded retry is safe. Never repeat Submit or Confirm here.
            if (!(0, dom_1.isVisible)(result))
                throw error;
            if (processingModal() !== result)
                throw error;
            assertAllowedModals([result, ...(editModal() ? [editModal()] : [])]);
            processingEvidence(result, target);
            (0, dom_1.clickControl)(readyButton(result, 'OK'));
            await (0, dom_1.waitFor)(closed, { timeoutMs: this.timeoutMs, stableMs: this.stableMs, code: 'PRICE_RESULT_CLOSE_UNKNOWN', message: 'Đã ghi nhận yêu cầu giá nhưng popup OK chưa đóng sau hai lần xác nhận.' });
        }
        saveJournal({ ...journal, phase: 'dismissed' });
        return { state: 'dismissed' };
    }
}
exports.PriceEditor = PriceEditor;

},
9:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseVisibleSellerGoodsIds = parseVisibleSellerGoodsIds;
exports.parseVisibleSellerTitle = parseVisibleSellerTitle;
exports.parseVisibleSellerSkuIds = parseVisibleSellerSkuIds;
exports.parseVisibleSellerStatus = parseVisibleSellerStatus;
exports.hasPendingBasePriceApply = hasPendingBasePriceApply;
exports.recordFromRow = recordFromRow;
exports.ensureSellerOperationsView = ensureSellerOperationsView;
exports.prepareSellerOperationsRead = prepareSellerOperationsRead;
exports.readSellerOperationsPage = readSellerOperationsPage;
exports.nextSellerOperationsPage = nextSellerOperationsPage;
exports.restoreSellerOperationsFirstPage = restoreSellerOperationsFirstPage;
const inactive_restrictions_1 = require("./inactive-restrictions");
const errors_1 = require("../shared/errors");
const operations_identity_1 = require("./operations-identity");
const dom_1 = require("../content/dom");
const selectors_1 = require("../content/selectors");
const tab_state_1 = require("./tab-state");
const pagination_1 = require("./pagination");
const ROWS = 'tr[data-testid="beast-core-table-body-tr"],tbody tr';
const EMPTY_TABLE = /^(?:no\s+(?:data|products?|results?|records?)|nothing\s+found|0\s+product\(s\)\s+in\s+total)$/i;
function visibleTableRows(doc) {
    return [...doc.querySelectorAll(ROWS)].filter(row => {
        if (!(0, dom_1.isVisible)(row))
            return false;
        // A real empty table may still render one colspan placeholder <tr>.
        return !(row.cells.length === 1 && row.cells[0].colSpan > 1 && EMPTY_TABLE.test((0, dom_1.normalizeText)(row.textContent)));
    });
}
function rowSignature(doc) {
    return visibleTableRows(doc).map(row => {
        const goodsId = (0, selectors_1.rowGoodsId)(row) ?? '';
        const product = productCell(row, goodsId);
        return (0, operations_identity_1.sellerOperationRowSignature)({ goodsId: goodsId || 'MISSING_ID', skuIds: skuIds(product) });
    }).join('|');
}
function headerCell(row, pattern) {
    const table = row.closest('table');
    if (!table)
        return undefined;
    const headers = [...table.querySelectorAll('thead tr:last-child th,thead tr:last-child td')];
    let index = 0;
    for (const header of headers) {
        if (pattern.test((0, dom_1.normalizeText)(header.textContent)))
            return row.cells[index];
        index += header.colSpan || 1;
    }
    return undefined;
}
/** Reading the plain text of a Temu cell can concatenate adjacent spans:
 * `...Office DesksGoods ID: 610...SKU ID: 172...`. A word boundary before
 * Goods/SKU drops those labels. The contribution IDs are different IDs and
 * must not be mistaken for actual product/SKU identifiers. */
function parseVisibleSellerGoodsIds(text) {
    const withoutContribution = text.replace(/Contribution\s+Goods\s*ID\s*:\s*\d{1,40}/gi, ' ');
    return [...new Set([...withoutContribution.matchAll(/Goods\s*ID\s*:\s*(\d{1,40})/gi)]
            .map(m => m[1]))];
}
/** Incomplete and Inactive may render different column offsets or split the
 * header into several tables. The row's verified Goods ID, not the second TD
 * or a guessed CSS class, determines the scope for title/SKU/category reads.
 * Return no cell rather than borrowing metadata from another product. */
function productCell(row, goodsId) {
    const cells = [...row.cells];
    const matches = goodsId ? cells.filter(cell => (0, selectors_1.rowGoodsId)(cell) === goodsId ||
        parseVisibleSellerGoodsIds(cell.textContent ?? '').includes(goodsId)) : [];
    if (matches.length === 1)
        return matches[0];
    const labelled = headerCell(row, /^Product name\b/i);
    if (matches.length > 1)
        return labelled && matches.includes(labelled) ? labelled : undefined;
    if (cells.some(cell => parseVisibleSellerGoodsIds(cell.textContent ?? '').some(id => id !== goodsId)))
        return undefined; // Never borrow a different Goods ID's title or SKU.
    if (labelled)
        return labelled;
    return cells[1]; // Last resort for a table without a visible Goods ID label.
}
function content(el) {
    if (!el)
        return '';
    return (0, dom_1.normalizeText)(el.innerText || el.textContent);
}
function plausibleProductTitle(value) {
    return value.length >= 3 && !/^(?:Default(?:\s|$)|Category\s*:|Goods\s*ID\s*:|SKU\s*ID\s*:|Contribution\s*(?:Goods|SKU)\s*(?:ID)?\s*:|Copy(?:\s|$)|Edit(?:\s|$)|More(?:\s|$)|Product image(?:\s|$))/i.test(value);
}
/** Recover a full product title from visible, potentially concatenated table
 * text. In both Seller tabs metadata may be rendered without separating spaces
 * in textContent (e.g. `TitleDefaultCategory: ...Goods ID: ...`). */
function parseVisibleSellerTitle(raw) {
    const separators = /(?:Default\s*(?=Category\s*:|Goods\s*ID\s*:|SKU\s*ID\s*:)|Category\s*:|Goods\s*ID\s*:|SKU\s*ID\s*:|Contribution\s*(?:Goods|SKU)\s*(?:ID)?\s*:)/i;
    for (const line of raw.split(/\n+/).map(dom_1.normalizeText).filter(Boolean)) {
        const prefix = (line.split(separators)[0] ?? '').trim();
        if (plausibleProductTitle(prefix))
            return prefix.slice(0, 500);
    }
    return '';
}
function firstProductTitle(cell) {
    if (!cell)
        return '';
    // Prefer the title from a named product node when Temu truncates its visible
    // text with CSS. Do not accept a metadata label or a category as a title.
    const named = [...cell.querySelectorAll('[class*="goodsName"],[class*="productName"],[class*="goods-name"],[data-testid*="goods-name"],[data-testid*="product-name"]')]
        .filter(dom_1.isVisible).map(el => (0, dom_1.normalizeText)(el.getAttribute('title') || el.textContent))
        .filter(plausibleProductTitle).filter(v => !/(?:Goods\s*ID|SKU\s*ID|Category)\s*:/i.test(v));
    if (named.length)
        return named[0].slice(0, 500);
    const exact = [...cell.querySelectorAll('a[title],span[title],div[title],a[aria-label],span[aria-label],div[aria-label]')]
        .filter(dom_1.isVisible).map(el => (0, dom_1.normalizeText)(el.getAttribute('title') || el.getAttribute('aria-label')))
        .filter(v => v.length >= 8 && plausibleProductTitle(v) && !/(?:Goods\s*ID|SKU\s*ID|Category)\s*:/i.test(v));
    if (exact.length)
        return exact.sort((a, b) => b.length - a.length)[0].slice(0, 500);
    return parseVisibleSellerTitle(cell.innerText || cell.textContent || '');
}
function categoryText(cell) {
    const text = content(cell);
    return text.match(/Category\s*:\s*(.*?)(?=\s*(?:Goods\s*ID|SKU\s*ID|Contribution\s*(?:Goods|SKU)\s*:)|$)/i)?.[1]?.trim().slice(0, 180) ?? '';
}
function parseVisibleSellerSkuIds(text) {
    // SKU ID must not match Contribution SKU ID, a separate identifier.
    // No leading/trailing word boundary: spans may produce `123SKU ID: 456`.
    return [...new Set([...text.matchAll(/(Contribution\s+)?SKU\s*ID\s*:\s*(\d{1,40})/gi)]
            .filter(m => !m[1]).map(m => m[2]))];
}
function skuIds(cell) {
    return parseVisibleSellerSkuIds(content(cell));
}
function parseVisibleSellerStatus(text) {
    const status = text.match(/\b(?:Incomplete|Inactive|Active)\b/i)?.[0] ?? '';
    const substatus = (0, inactive_restrictions_1.hasReviewBlockedReason)(text) ? 'Review blocked reason'
        : text.match(/\b(?:Product to be completed|In process|Under review|Pending review|Reviewing|Rejected)\b/i)?.[0] ?? '';
    return { status, substatus };
}
function statusParts(cell) {
    return parseVisibleSellerStatus(content(cell));
}
/** Only the Base Price cell matters. Temu's unaccepted price suggestion has
 * a second dollar amount and a visible 'Apply' control beside it. A plain
 * price pencil, another column's Apply button, or the product title are NOT
 * grounds for excluding the Seller product. */
function hasPendingBasePriceApply(row) {
    const cell = (0, selectors_1.basePriceCell)(row);
    if (!cell)
        return false;
    // Exact leaf text survives Temu's concatenated textContent (e.g. $26.23Apply).
    // The label may live in a clickable DIV instead of an actual BUTTON.
    return (0, dom_1.exactElements)(cell, 'button,[role="button"],a,span,div', 'Apply').length > 0;
}
/** Shared row presentation extractor; no Seller DOM changes. Initial Listing
 * uses it only for optional preview metadata, not for eligibility. */
function recordFromRow(row, goodsId, page, index) {
    const product = productCell(row, goodsId);
    const base = (0, selectors_1.basePriceCell)(row);
    const status = statusParts((0, selectors_1.statusCell)(row));
    const price = content(base).match(/\$\s*[\d,]+(?:\.\d{1,2})?/)?.[0]?.replace(/\s+/g, '') ?? '';
    const quantityCell = headerCell(row, /^Quantity options?\b/i);
    const quantityText = content(quantityCell);
    const quantity = quantityText.match(/^\s*([\d,]+)(?=\s|$)/)?.[1]?.trim() ?? '';
    return { goodsId, skuIds: skuIds(product), productTitle: firstProductTitle(product), category: categoryText(product),
        status: status.status, substatus: status.substatus, basePrice: price, priceApproved: (0, selectors_1.hasApprovedBasePrice)(row),
        priceOfferApply: hasPendingBasePriceApply(row),
        quantity, page, orderIndex: index };
}
/** Only navigation tabs and pagination are clicked; product fields are never written. */
async function ensureSellerOperationsView(view, doc = document) {
    const control = (0, tab_state_1.sellerProductsTabControl)(view, doc);
    if (!control)
        throw new errors_1.AppError('SELLER_NAV_NOT_FOUND', `Seller Products ${view} tab was not found.`);
    if ((0, tab_state_1.sellerProductsTabState)(view, doc) === 'active')
        return;
    const previous = rowSignature(doc);
    (0, dom_1.clickControl)(control);
    await (0, dom_1.waitFor)(() => {
        if ((0, tab_state_1.sellerProductsTabState)(view, doc) !== 'active')
            return undefined;
        const rows = visibleTableRows(doc), total = (0, pagination_1.sellerTotalRows)(doc);
        const table = doc.querySelector('table');
        if (table && (0, dom_1.isBusy)(table))
            return undefined;
        const now = rowSignature(doc);
        return (rows.length > 0 && (now !== previous || !previous)) || (rows.length === 0 && total === 0) ? true : undefined;
    }, { timeoutMs: 24_000, stableMs: 650, code: 'SELLER_NAV_UNVERIFIED',
        message: `Could not verify that Seller Products switched to ${view} and loaded its rows.` });
}
function assertView(view, doc = document) {
    if ((0, tab_state_1.sellerProductsTabState)(view, doc) !== 'active')
        throw new errors_1.AppError('SELLER_VIEW_MISMATCH', `Seller Products is not verifiably on ${view}. The result was rejected.`);
}
function assertNoFilters(doc) {
    const search = (0, selectors_1.productSearchInput)(doc);
    if (search?.value.trim())
        throw new errors_1.AppError('SELLER_FILTER_ACTIVE', 'Clear the product/SKU/Goods ID search before reading all Seller pages.');
    for (const input of doc.querySelectorAll('input[placeholder]')) {
        if (!(0, dom_1.isVisible)(input))
            continue;
        if (/^(?:Retail price|Base price|Quantity)$/i.test(input.placeholder.trim()) && input.value.trim())
            throw new errors_1.AppError('SELLER_FILTER_ACTIVE', `Clear the ${input.placeholder} filter before scanning.`);
    }
}
async function prepareSellerOperationsRead(view) {
    await ensureSellerOperationsView(view);
    assertNoFilters(document);
    await (0, dom_1.waitFor)(() => {
        const rows = visibleTableRows(document), total = (0, pagination_1.sellerTotalRows)(document);
        const table = document.querySelector('table');
        return (!table || !(0, dom_1.isBusy)(table)) && (rows.length > 0 || total === 0) ? true : undefined;
    }, { timeoutMs: 24_000, stableMs: 400, code: 'SELLER_ROWS_NOT_READY', message: `Seller ${view} table did not finish loading.` });
    await (0, pagination_1.firstPage)(() => rowSignature(document));
    assertView(view);
}
function readSellerOperationsPage(view, doc = document) {
    assertView(view, doc);
    assertNoFilters(doc);
    const rows = visibleTableRows(doc);
    const totalRows = (0, pagination_1.sellerTotalRows)(doc);
    if (!rows.length && totalRows !== 0)
        throw new errors_1.AppError('SELLER_ROWS_NOT_READY', 'Seller rows are empty, but Temu has not confirmed an empty product list.');
    const identities = new operations_identity_1.SellerOperationIdentityGuard();
    const products = rows.map((row, index) => {
        const id = (0, selectors_1.rowGoodsId)(row);
        if (!id)
            throw new errors_1.AppError('SELLER_ID_MISSING', 'A Seller row has no readable Goods ID. The scan was stopped.');
        const product = recordFromRow(row, id, 1, index);
        identities.add(product);
        return product;
    });
    const paging = (0, pagination_1.paginationView)(doc);
    return { products, pageSignature: products.map(operations_identity_1.sellerOperationRowSignature).join('|'), hasNext: paging.hasNext,
        paginationUncertain: paging.uncertain || (!paging.present && paging.totalRows === undefined),
        currentPage: paging.currentPage, totalRows };
}
async function nextSellerOperationsPage(view, signature) {
    assertView(view);
    const paging = (0, pagination_1.paginationView)();
    if (!paging.hasNext)
        return false;
    await (0, pagination_1.advancePage)(() => rowSignature(document), signature);
    assertView(view);
    return true;
}
async function restoreSellerOperationsFirstPage(view) {
    assertView(view);
    await (0, pagination_1.firstPage)(() => rowSignature(document));
}

},
10:function(require,module,exports){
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
11:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FORM_NAMES = exports.CAROUSEL_ID = exports.FORM_SELECTOR = void 0;
exports.formRoot = formRoot;
exports.detectFormTab = detectFormTab;
exports.productNameInput = productNameInput;
exports.noBrandCheckbox = noBrandCheckbox;
exports.clickNoBrandCheckbox = clickNoBrandCheckbox;
exports.carouselField = carouselField;
exports.carouselCount = carouselCount;
exports.carouselLauncher = carouselLauncher;
exports.carouselModal = carouselModal;
exports.mainImageInput = mainImageInput;
exports.mainImageSlot = mainImageSlot;
exports.rowGoodsId = rowGoodsId;
exports.findListingRow = findListingRow;
exports.statusCell = statusCell;
exports.basePriceCell = basePriceCell;
exports.hasApprovedBasePrice = hasApprovedBasePrice;
exports.hasRequiredStatus = hasRequiredStatus;
exports.initialListingPriceEvidence = initialListingPriceEvidence;
exports.isEligibleRow = isEligibleRow;
exports.approvedListingStatus = approvedListingStatus;
exports.incompleteTab = incompleteTab;
exports.productSearchInput = productSearchInput;
const errors_1 = require("../shared/errors");
const dom_1 = require("./dom");
exports.FORM_SELECTOR = '#publish-form-wrapper';
exports.CAROUSEL_ID = 'goodsBasic.goodsGallery.goodsCarouselImage';
exports.FORM_NAMES = ['Product description', 'Product details', 'Variations', 'Offer', 'Safety and compliance'];
function formRoot(doc = document) {
    return (0, dom_1.unique)([...doc.querySelectorAll(exports.FORM_SELECTOR)].filter(dom_1.isVisible), 'FORM_NOT_READY', 'visible product form');
}
function detectFormTab(doc = document) {
    const roots = [...doc.querySelectorAll(exports.FORM_SELECTOR)].filter(dom_1.isVisible);
    if (roots.length !== 1)
        return undefined;
    const headings = [...roots[0].querySelectorAll('h2')].filter(dom_1.isVisible).map(el => (0, dom_1.normalizeText)(el.textContent));
    const matches = exports.FORM_NAMES.flatMap((name, index) => headings.includes(name) ? [index + 1] : []);
    return matches.length === 1 ? matches[0] : undefined;
}
function productNameInput(doc = document) {
    const inputs = [...doc.querySelectorAll('[id="goodsBasic.goodsName"] input[data-testid="beast-core-input-htmlInput"]')].filter(dom_1.isVisible);
    return (0, dom_1.unique)(inputs, 'PRODUCT_NAME_NOT_FOUND', 'Product name input');
}
const NO_BRAND_LABEL = 'This product does not have a brand';
function linkedCheckbox(label, doc) {
    const nested = label.querySelector('input[type="checkbox"]');
    if (nested)
        return nested;
    const referenced = label.htmlFor ? doc.getElementById(label.htmlFor) : null;
    return referenced?.matches('input[type="checkbox"]') ? referenced : undefined;
}
function brandControlForText(text, root, doc) {
    const label = text.closest('label');
    const direct = label ? linkedCheckbox(label, doc) : undefined;
    const role = text.closest('[role="checkbox"], [data-testid="beast-core-checkbox"]');
    let control;
    let input;
    if (label && (direct || label.getAttribute('role') === 'checkbox' || label.hasAttribute('data-checked'))) {
        control = label;
        input = direct;
    }
    else if (role) {
        control = role;
        input = role.querySelector('input[type="checkbox"]') ?? undefined;
    }
    else {
        // Some builds place the label text next to an input rather than inside a
        // <label>. Only consider an ancestor containing exactly ONE checkbox.
        for (let ancestor = text.parentElement; ancestor && ancestor !== root; ancestor = ancestor.parentElement) {
            const inputs = [...ancestor.querySelectorAll('input[type="checkbox"]')];
            const roles = [...ancestor.querySelectorAll('[role="checkbox"]')];
            if (roles.length === 1 && inputs.every(item => roles[0].contains(item))) {
                control = roles[0];
                input = inputs[0];
                break;
            }
            if (inputs.length === 1 && roles.length === 0) {
                control = inputs[0];
                input = inputs[0];
                break;
            }
        }
    }
    if (!control)
        return undefined;
    const target = control;
    const targetInput = input;
    return { control: target, input: targetInput, checked: () => Boolean(targetInput?.checked || target.getAttribute('data-checked') === 'true' || target.getAttribute('aria-checked') === 'true' || target.querySelector('[role="checkbox"][aria-checked="true"], [data-checked="true"]')) };
}
function noBrandCheckbox(doc = document) {
    const root = formRoot(doc);
    const phrase = (value) => (0, dom_1.normalizeText)(value).toLowerCase() === NO_BRAND_LABEL.toLowerCase();
    const matching = [...root.querySelectorAll('label,span,div,[role="checkbox"]')]
        .filter(el => (0, dom_1.isVisible)(el) && phrase(el.textContent));
    // React may wrap the exact same text in a label + nested span. Use the
    // innermost text, then resolve its associated checkbox.
    const leaves = matching.filter(el => !matching.some(child => child !== el && el.contains(child)));
    const controls = new Map();
    for (const el of leaves) {
        const found = brandControlForText(el, root, doc);
        if (found)
            controls.set(found.control, found);
    }
    if (controls.size === 0)
        throw new errors_1.AppError('NO_BRAND_NOT_FOUND', 'The "This product does not have a brand" checkbox is not ready.', 'Temu may still be loading the Brand field.');
    return (0, dom_1.unique)([...controls.values()], 'NO_BRAND_AMBIGUOUS', 'visible no-brand checkbox');
}
/** Visible labels are clicked normally; hidden native inputs are clicked only
 * when that uniquely identified input belongs to the exact no-brand option. */
function clickNoBrandCheckbox(checkbox) {
    if (checkbox.control.matches('input[type="checkbox"]')) {
        if ((0, dom_1.isDisabled)(checkbox.control))
            throw new errors_1.AppError('NO_BRAND_DISABLED', 'Temu disabled the no-brand checkbox.');
        checkbox.control.click();
    }
    else
        (0, dom_1.clickControl)(checkbox.control);
}
function carouselField(doc = document) {
    const field = doc.getElementById(exports.CAROUSEL_ID);
    if (!field || !(0, dom_1.isVisible)(field))
        throw new errors_1.AppError('CAROUSEL_FIELD_NOT_FOUND', 'The Product carousel images field was not found.');
    return field;
}
function carouselCount(doc = document) {
    const field = doc.getElementById(exports.CAROUSEL_ID);
    // textContent concatenates adjacent block elements; the label can directly
    // precede "0 Images" without a word boundary.
    const match = (0, dom_1.normalizeText)(field?.textContent).match(/(\d+)\s*Images?\b/i);
    return match ? Number(match[1]) : undefined;
}
function carouselLauncher(doc = document) {
    const field = carouselField(doc);
    const known = [...field.querySelectorAll('[class*="goods_carousel_imgsPopBtn"]')].filter(dom_1.isVisible);
    return (0, dom_1.unique)(known, 'CAROUSEL_LAUNCHER_NOT_FOUND', 'carousel image launcher');
}
function carouselModal(doc = document) {
    const candidates = [...doc.querySelectorAll('[data-testid="beast-core-modal"], [role="dialog"]')].filter(el => (0, dom_1.isVisible)(el) && [...el.querySelectorAll('div,h2,h3')].some(child => (0, dom_1.normalizeText)(child.textContent) === 'Upload carousel images'));
    // Some implementations add role=dialog to an inner node. Keep the outermost
    // matching dialog so the upload area and its own Save button share one scope.
    const outer = candidates.filter(el => !candidates.some(other => other !== el && other.contains(el)));
    if (outer.length > 1)
        throw new errors_1.AppError('MULTIPLE_IMAGE_MODALS', 'More than one carousel upload dialog is visible.');
    return outer[0];
}
function mainImageInput(modal) {
    const labels = (0, dom_1.exactElements)(modal, 'div,span', 'Main image').filter(el => ![...el.children].some(child => (0, dom_1.normalizeText)(child.textContent) === 'Main image'));
    const uploads = labels.map(label => label.closest('[data-testid="beast-core-upload"]')).filter((el) => Boolean(el));
    const uniqueUploads = [...new Set(uploads)];
    const upload = (0, dom_1.unique)(uniqueUploads, 'MAIN_IMAGE_INPUT_NOT_FOUND', 'Main image upload area');
    const directInputs = [...upload.children].filter(el => el.matches('input[type="file"]'));
    const input = (0, dom_1.unique)(directInputs, 'MAIN_IMAGE_INPUT_NOT_FOUND', 'Main image file input');
    if ((0, dom_1.isDisabled)(input))
        throw new errors_1.AppError('MAIN_IMAGE_DISABLED', 'The Main image upload input is disabled.');
    return input;
}
function mainImageSlot(input) {
    const slot = input.closest('[class*="uploadWrapper-"]');
    if (!slot)
        throw new errors_1.AppError('MAIN_IMAGE_SLOT_NOT_FOUND', 'The Main image slot could not be identified.');
    return slot;
}
function rowGoodsId(row) {
    // Do not rely on row.innerText/layout or block-element whitespace. Temu puts
    // the numeric value in a nested span and the next metadata label can be
    // concatenated immediately after it by textContent.
    const elements = [row, ...row.querySelectorAll('td,div,span')];
    const labels = elements.filter(el => /^Goods\s*ID\s*:/i.test((0, dom_1.normalizeText)([...el.childNodes].filter(node => node.nodeType === 3).map(node => node.textContent).join(' '))));
    const ids = labels.map(el => (0, dom_1.normalizeText)(el.textContent).match(/^Goods\s*ID\s*:\s*(\d+)/i)?.[1]).filter((id) => Boolean(id));
    const distinct = [...new Set(ids)];
    return distinct.length === 1 ? distinct[0] : undefined;
}
function findListingRow(goodsId, doc = document) {
    const rows = [...doc.querySelectorAll('tr[data-testid="beast-core-table-body-tr"], tbody tr')].filter(row => (0, dom_1.isVisible)(row) && rowGoodsId(row) === goodsId);
    if (rows.length > 1)
        throw new errors_1.AppError('AMBIGUOUS_LISTING', 'More than one visible row matches this Goods ID.', goodsId);
    return rows[0];
}
function headerCell(row, prefix) {
    const table = row.closest('table');
    if (!table)
        return undefined;
    const headers = [...table.querySelectorAll('thead tr:last-child th, thead tr:last-child td')];
    let index = 0;
    for (const header of headers) {
        if (prefix.test((0, dom_1.normalizeText)(header.textContent)))
            return row.cells[index];
        index += header.colSpan || 1;
    }
    return undefined;
}
function statusCell(row) {
    return headerCell(row, /^Status\b/i) ?? row.querySelector('[class*="statusTagWrapper-"]')?.closest('td') ?? undefined;
}
function basePriceCell(row) {
    return headerCell(row, /^Base price\b/i) ?? row.querySelector('[class*="supplyPrice-"]')?.closest('td') ?? undefined;
}
function hasApprovedBasePrice(row) {
    const cell = basePriceCell(row);
    if (!cell)
        return false; // Only the green check is required, not the numeric price text.
    return [...cell.querySelectorAll('svg')].filter(dom_1.isVisible).some(svg => {
        const fill = (svg.getAttribute('fill') ?? '').trim().toLowerCase();
        const computed = svg.ownerDocument.defaultView?.getComputedStyle(svg).fill?.replace(/\s+/g, '');
        return (fill === '#0a8800' || computed === 'rgb(10,136,0)') && svg.querySelector('path') !== null;
    });
}
function hasRequiredStatus(row) {
    const cell = statusCell(row);
    return Boolean(cell && (0, dom_1.exactElements)(cell, 'div,span', 'Product to be completed').length > 0);
}
/** In some Seller shops the initial bait item has a numeric Base price but no
 * green icon. The Incomplete row's own enabled Edit action supplies independent
 * evidence that the item can enter the initial listing editor. This fallback is
 * ONLY for Initial Listing: Inactive price updates still require the green tick.
 * A visible Edit link is a candidate signal, never proof that Submit will work;
 * the editor must still validate its Goods ID and the actual form. */
function initialListingPriceEvidence(row) {
    if (!hasRequiredStatus(row))
        return undefined;
    const status = statusCell(row);
    const main = status?.querySelector?.('[class*="mainStatusSpan-"]');
    if (main && (0, dom_1.normalizeText)(main.textContent) !== 'Incomplete')
        return undefined;
    if (/\b(?:In process|Under review|Pending review|Reviewing|Rejected)\b/i.test((0, dom_1.normalizeText)(status?.textContent)))
        return undefined;
    if (hasApprovedBasePrice(row))
        return 'green-check';
    const base = basePriceCell(row);
    if (!base)
        return undefined;
    // Exactly one normal, positive USD Base amount; no unfilled/pending price.
    const text = (0, dom_1.normalizeText)(base.textContent);
    if (!/^\$\s*[\d,]+(?:\.\d{1,2})?$/.test(text))
        return undefined;
    const value = Number(text.replace(/[$,\s]/g, ''));
    if (!Number.isFinite(value) || value <= 0)
        return undefined;
    // Do not accidentally accept a price/stock/delivery pencil: the Edit label
    // must be in the final Actions table cell of THIS Goods ID row.
    const actions = row.cells?.[row.cells.length - 1];
    if (!actions)
        return undefined;
    const edits = [...actions.querySelectorAll('button,[role="button"],a,[class*="firstBtn-"]')]
        .filter(el => (0, dom_1.isVisible)(el) && !(0, dom_1.isDisabled)(el) && (0, dom_1.normalizeText)(el.textContent) === 'Edit');
    return edits.length === 1 ? 'edit-action' : undefined;
}
function isEligibleRow(row) {
    return initialListingPriceEvidence(row) !== undefined;
}
function approvedListingStatus(row) {
    const cell = statusCell(row);
    if (!cell || !(0, dom_1.isVisible)(cell))
        return undefined;
    const mainElement = cell.querySelector('[class*="mainStatusSpan-"]');
    const main = mainElement && (0, dom_1.isVisible)(mainElement) ? (0, dom_1.normalizeText)(mainElement.textContent) : '';
    // Temu can keep the main status "Incomplete" after accepting Submit and
    // change only its substatus to "In process". This is submission evidence,
    // not a claim that the listing has already been approved or published.
    const accepted = /^(?:Active|Under review|Pending review|In review|Reviewing|Submitted for review|In process)$/i;
    if (accepted.test(main))
        return main;
    // Do not scan the entire row: product names and sidebar help may contain
    // these words. Only exact short labels inside the Status column count.
    const labels = [...cell.querySelectorAll('span,div')].filter(dom_1.isVisible).map(el => (0, dom_1.normalizeText)(el.textContent)).filter(text => accepted.test(text));
    return labels[0];
}
function incompleteTab(doc = document) {
    const candidates = (0, dom_1.exactElements)(doc, '[role="tab"], [data-testid*="tab"], button, a, span, div', 'Incomplete').filter(el => !el.closest('table, [data-testid="beast-core-table-body-tr"], #publish-form-wrapper'));
    const leaf = candidates.filter(el => !candidates.some(other => other !== el && el.contains(other)));
    if (leaf.length > 1)
        throw new errors_1.AppError('INCOMPLETE_TAB_AMBIGUOUS', 'Cannot identify the Incomplete navigation tab.');
    return leaf[0]?.closest('[role="tab"],button,a,[data-testid="beast-core-tabs-tab"]') ?? leaf[0];
}
function productSearchInput(doc = document) {
    const matches = [...doc.querySelectorAll('input[placeholder]')].filter(input => (0, dom_1.isVisible)(input) && /search product name.*(?:sku|goods\s*id)/i.test(input.placeholder));
    if (matches.length > 1)
        throw new errors_1.AppError('SEARCH_INPUT_AMBIGUOUS', 'More than one product search field was found.');
    return matches[0];
}

},
12:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sellerProductsTabState = sellerProductsTabState;
exports.sellerIncompleteState = sellerIncompleteState;
exports.sellerProductsTabControl = sellerProductsTabControl;
const dom_1 = require("../content/dom");
const selectors_1 = require("../content/selectors");
const NAV_LABELS = ['All', 'Active', 'Inactive', 'Incomplete', 'Draft', 'Deleted'];
const TAB_LABEL_SELECTOR = '[role="tab"], [data-testid*="tab"], button, a, span, div';
const SELECTED_TOKEN = /(?:^|[-_\s])(?:is[-_])?(?:active|selected|current)(?:$|[-_\s])/i;
function labelFor(text, doc) {
    const found = (0, dom_1.exactElements)(doc, TAB_LABEL_SELECTOR, text).filter(el => !el.closest('table, [data-testid="beast-core-table-body-tr"], #publish-form-wrapper'));
    // A label can have nested wrappers with the same text. Use the leaf whose
    // computed text color and underline are actually rendered by the browser.
    return found.find(el => !found.some(other => other !== el && el.contains(other)));
}
function ancestors(node) {
    const result = [];
    for (let current = node; current && result.length < 6; current = current.parentElement) {
        const contents = (0, dom_1.normalizeText)(current.textContent);
        // Never interpret a CSS class on the entire navigation strip as an active
        // class belonging to the individual tab.
        if (NAV_LABELS.filter(word => new RegExp(`(?:^|\\s)${word}(?:\\s|$)`, 'i').test(contents)).length > 1)
            break;
        result.push(current);
    }
    return result;
}
function explicitState(node) {
    for (const el of ancestors(node)) {
        if (el.getAttribute('aria-selected') === 'true' || el.getAttribute('data-active') === 'true' || el.getAttribute('data-selected') === 'true' || el.getAttribute('data-state') === 'active' ||
            ['page', 'step', 'true'].includes(el.getAttribute('aria-current') ?? '') || SELECTED_TOKEN.test(typeof el.className === 'string' ? el.className : ''))
            return 'active';
        if (el.getAttribute('aria-selected') === 'false' || el.getAttribute('data-active') === 'false' || el.getAttribute('data-selected') === 'false' || el.getAttribute('data-state') === 'inactive')
            return 'inactive';
    }
    return undefined;
}
function rgbLuma(raw) {
    const match = (raw ?? '').match(/rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/i);
    if (!match)
        return undefined;
    return 0.2126 * Number(match[1]) + 0.7152 * Number(match[2]) + 0.0722 * Number(match[3]);
}
function styleFor(node, pseudo) {
    try {
        return node.ownerDocument.defaultView?.getComputedStyle(node, pseudo ?? null) ?? undefined;
    }
    catch {
        return undefined;
    }
}
function underline(node) {
    for (const el of ancestors(node)) {
        const normal = styleFor(el);
        if (normal && parseFloat(normal.borderBottomWidth) >= 2 && normal.borderBottomStyle !== 'none' && normal.borderBottomColor !== 'transparent')
            return true;
        for (const kind of ['::after', '::before']) {
            const pseudo = styleFor(el, kind);
            if (!pseudo || ['none', 'normal'].includes(pseudo.content) || pseudo.display === 'none')
                continue;
            const width = parseFloat(pseudo.width), height = parseFloat(pseudo.height);
            const bg = pseudo.backgroundColor;
            if (width >= 8 && height >= 2 && height <= 10 && bg && !['transparent', 'rgba(0, 0, 0, 0)'].includes(bg))
                return true;
        }
    }
    return false;
}
function siblings(label, doc, selectedLabel) {
    const rect = label.getBoundingClientRect();
    const center = rect.top + rect.height / 2;
    return NAV_LABELS.filter(word => word !== selectedLabel).flatMap(word => {
        const el = labelFor(word, doc);
        if (!el)
            return [];
        const other = el.getBoundingClientRect();
        return Math.abs(other.top + other.height / 2 - center) < 24 ? [el] : [];
    });
}
/**
 * Temu can mark the selected Products tab using a CSS underline and dark text
 * without aria-selected, data-active, or a literal `active` class. Never infer
 * selection from the mere presence of the word "Incomplete" in the page.
 */
/** Detect the active Products navigation item without relying on URL changes.
 * The original Incomplete logic remains the same; All shares the same robust
 * underline/class/color checks. Never treat a visible label as selected. */
function sellerProductsTabState(tabName, doc = document) {
    const label = labelFor(tabName, doc);
    const control = tabName === 'Incomplete' ? (0, selectors_1.incompleteTab)(doc) : label;
    if (!label || !control || !(0, dom_1.isVisible)(control))
        return 'unknown';
    const selected = explicitState(label);
    if (selected === 'active')
        return 'active';
    const peers = siblings(label, doc, tabName);
    if (peers.some(peer => explicitState(peer) === 'active'))
        return 'inactive';
    const targetUnderlined = underline(label);
    const peerUnderlined = peers.filter(underline);
    if (targetUnderlined && peerUnderlined.length === 0)
        return 'active';
    if (!targetUnderlined && peerUnderlined.length === 1)
        return 'inactive';
    const targetLuma = rgbLuma(styleFor(label)?.color);
    const peerColors = peers.map(peer => rgbLuma(styleFor(peer)?.color)).filter((x) => x !== undefined);
    if (targetLuma !== undefined && peerColors.length >= 3) {
        const darkerThan = peerColors.filter(value => value - targetLuma >= 32).length;
        if (darkerThan >= 3 && peerColors.every(value => value > targetLuma + 20))
            return 'active';
        const brighterThan = peerColors.filter(value => targetLuma - value >= 32).length;
        if (brighterThan === 1 && peerColors.every(value => value >= targetLuma - 10 || targetLuma - value >= 32))
            return 'inactive';
    }
    if (selected === 'inactive')
        return 'inactive';
    return 'unknown';
}
function sellerIncompleteState(doc = document) {
    return sellerProductsTabState('Incomplete', doc);
}
function sellerProductsTabControl(tabName, doc = document) {
    if (tabName === 'Incomplete')
        return (0, selectors_1.incompleteTab)(doc);
    const label = labelFor(tabName, doc);
    return label?.closest('[role="tab"],button,a,[data-testid="beast-core-tabs-tab"]') ?? label;
}

},
13:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sellerTotalRows = sellerTotalRows;
exports.paginationView = paginationView;
exports.firstPage = firstPage;
exports.advancePage = advancePage;
/**
 * Page-number pagination adapter for Temu Seller's client-side table.
 * No URL assumptions. Every navigation must be confirmed against the rendered
 * page number or a changed Goods ID signature before a snapshot is accepted.
 */
const errors_1 = require("../shared/errors");
const dom_1 = require("../content/dom");
const PAGE_ROOT = '[class*="pagination" i], [data-testid*="pagination" i], nav[aria-label*="page" i]';
const PAGE_CONTROLS = 'button,a,[role="button"],li,[class*="pagination-item" i],[class*="pagination-next" i],[data-testid*="pagination" i]';
const PAGE_SELECTED = /(?:^|[-_\s])(?:active|selected|current)(?:$|[-_\s])/i;
const PAGE_NEXT = /(?:^|[-_\s])next(?:$|[-_\s])|next\s*page|page\s*next/i;
const PAGE_PREV = /(?:^|[-_\s])(?:prev|previous)(?:$|[-_\s])|previous\s*page|page\s*previous/i;
// The '25 each page' dropdown often contains a numeric button inside a class
// named pagination-options. It is not a page number.
const PAGE_SIZE = /(?:pagination[-_](?:options?|sizes?|page[-_]?size)|page[-_]?size|size[-_]?changer)/i;
function tokens(el) {
    return [typeof el.className === 'string' ? el.className : '',
        el.getAttribute('aria-label'), el.getAttribute('title'), el.getAttribute('data-testid'), el.getAttribute('data-label')]
        .filter(Boolean).join(' ');
}
function parentTo(el, stop) {
    const arr = [];
    for (let cur = el; cur; cur = cur.parentElement) {
        arr.push(cur);
        if (cur === stop)
            break;
    }
    return arr;
}
function rgbOrange(value) {
    const parts = (value ?? '').match(/rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/i);
    if (!parts)
        return false;
    const [r, g, b] = parts.slice(1).map(Number);
    return r >= 195 && g >= 48 && g <= 170 && b <= 85 && r >= g + 65;
}
function pageIsSelected(el, root) {
    for (const current of parentTo(el, root)) {
        if (current.getAttribute('aria-current') === 'page' || current.getAttribute('aria-selected') === 'true' || current.getAttribute('data-active') === 'true')
            return true;
        if (PAGE_SELECTED.test(tokens(current)))
            return true;
        try {
            const s = current.ownerDocument.defaultView?.getComputedStyle(current);
            if (s && (rgbOrange(s.backgroundColor) || rgbOrange(s.borderColor)))
                return true;
        }
        catch { /* unstyled test documents */ }
    }
    return false;
}
function clickable(el, root) {
    // In Temu/Ant Design pagination the click handler may be attached to the li
    // rather than the inner a/span. Prefer its page-specific list item.
    for (const parent of parentTo(el, root)) {
        if (parent.tagName === 'LI' && /pagination/i.test(tokens(parent)))
            return parent;
        if (parent.tagName === 'BUTTON' || parent.tagName === 'A' || parent.getAttribute('role') === 'button')
            return parent;
        if (/pagination-item/i.test(tokens(parent)))
            return parent;
    }
    return el;
}
function isPageSizeControl(el, root) {
    return parentTo(el, root).some(node => PAGE_SIZE.test(tokens(node)));
}
function hasPagerArrows(root) {
    return [...root.querySelectorAll('button,a,[role="button"],li,[class*="pagination-next" i],[class*="pagination-prev" i]')]
        .some(el => PAGE_NEXT.test(tokens(el)) || PAGE_PREV.test(tokens(el)));
}
function numberButtons(root) {
    const found = new Map();
    const candidates = [root, ...root.querySelectorAll(PAGE_CONTROLS)];
    for (const el of candidates) {
        if (!(0, dom_1.isVisible)(el) || isPageSizeControl(el, root))
            continue;
        const text = (0, dom_1.normalizeText)(el.textContent);
        if (!/^\d{1,4}$/.test(text))
            continue;
        const number = Number(text);
        if (number < 1)
            continue;
        const control = clickable(el, root);
        if (control === root && root.querySelectorAll('button,a,li').length > 0)
            continue;
        const existing = found.get(number);
        if (!existing || (!existing.selected && pageIsSelected(control, root)))
            found.set(number, { number, control, selected: pageIsSelected(control, root) });
    }
    return [...found.values()].sort((a, b) => a.number - b.number);
}
function findRoot(doc) {
    const candidates = [...doc.querySelectorAll(PAGE_ROOT)].filter(dom_1.isVisible);
    // A standalone page-size selector is NOT a paginator. Temu hides page
    // navigation entirely when the total fits on one page (25 by default).
    // One numbered page is accepted only when actual Prev/Next controls exist.
    const possible = candidates.map(el => ({ el, buttons: numberButtons(el) }))
        .filter(p => p.buttons.length >= 2 || (p.buttons.length === 1 && hasPagerArrows(p.el)));
    possible.sort((a, b) => a.buttons.length - b.buttons.length || depth(b.el) - depth(a.el));
    return possible[0]?.el;
}
function depth(el) { let n = 0; for (let p = el.parentElement; p; p = p.parentElement)
    n++; return n; }
function nextArrow(root, lastNumber) {
    // Prefer semantic next arrow (including class names on parent <li>).
    const candidates = [...root.querySelectorAll('button,a,[role="button"],li,[class*="pagination-next" i]')].filter(dom_1.isVisible);
    const named = candidates.filter(el => PAGE_NEXT.test(tokens(el)));
    const matching = named.filter(el => !named.some(other => other !== el && el.contains(other)));
    if (matching.length === 1)
        return clickable(matching[0], root);
    if (matching.length > 1)
        return undefined;
    if (!lastNumber)
        return undefined;
    // Icon-only next button immediately after the last numeric page. It must
    // contain an icon and not have any numeric label, so page-size controls or
    // unrelated actions cannot be mistaken for the Next arrow.
    const descendants = [...root.querySelectorAll('button,a,[role="button"],li')].filter(dom_1.isVisible);
    const lastIndex = descendants.findIndex(el => el === lastNumber || el.contains(lastNumber));
    if (lastIndex < 0)
        return undefined;
    const following = descendants.slice(lastIndex + 1).filter(el => !/^\d{1,4}$/.test((0, dom_1.normalizeText)(el.textContent)) &&
        Boolean(el.querySelector('svg,i,[class*="arrow" i]') || /[>›→]/.test((0, dom_1.normalizeText)(el.textContent))) &&
        !/\b(?:prev|previous|back)\b/i.test(tokens(el)));
    const candidatesAfter = following.filter(el => !following.some(other => other !== el && el.contains(other)));
    return candidatesAfter.length === 1 ? clickable(candidatesAfter[0], root) : undefined;
}
/** The total count is independent of the page controls in Temu's table footer.
 * Inactive lists SKU rows (e.g. "8 SKU(s) in total"), while Incomplete may
 * label the same row count "N product(s) in total". Both are row totals; the
 * SKU count must not be mistaken for the number of distinct Goods IDs. */
function sellerTotalRows(doc) {
    // innerText separates rendered footer columns; textContent may concatenate
    // adjacent elements, e.g. '8 SKU(s) in total25 each page'.
    const raw = (0, dom_1.normalizeText)(doc.body?.innerText || doc.body?.textContent);
    const match = raw.match(/\b([\d,]+)\s*(?:(?:product|sku)\s*\(s\)|products?|skus?)\s*in\s*total(?![a-z])/i)
        ?? raw.match(/\btotal\s*:\s*([\d,]+)\s*(?:(?:product|sku)\s*\(s\)|products?|skus?)\b/i);
    if (!match)
        return undefined;
    const n = Number(match[1].replaceAll(',', ''));
    return Number.isSafeInteger(n) && n >= 0 ? n : undefined;
}
function paginationView(doc = document) {
    const totalRows = sellerTotalRows(doc), root = findRoot(doc);
    if (!root) {
        return { present: false, hasNext: false, uncertain: false, totalRows };
    }
    const buttons = numberButtons(root), selected = buttons.filter(p => p.selected);
    const currentPage = selected.length === 1 ? selected[0].number : undefined;
    const maxPageShown = buttons.at(-1)?.number;
    const numericNext = currentPage !== undefined ? buttons.find(p => p.number === currentPage + 1)?.control : undefined;
    const arrow = nextArrow(root, buttons.at(-1)?.control);
    // If the site explicitly presents a disabled Next button, it is the last page.
    // When the numbered pages are visible, the next number is safer than a
    // custom icon; otherwise use the semantic arrow.
    const next = numericNext ?? arrow;
    const hasNext = Boolean(next && !(0, dom_1.isDisabled)(next));
    const atKnownLast = currentPage !== undefined && maxPageShown === currentPage;
    const uncertain = Boolean(selected.length > 1 || currentPage === undefined || (!next && !atKnownLast));
    return { present: true, currentPage, next, first: buttons.find(p => p.number === 1)?.control,
        hasNext, uncertain, totalRows, maxPageShown };
}
async function firstPage(signature) {
    const view = paginationView();
    if (!view.present)
        return;
    if (view.currentPage === 1)
        return;
    if (!view.first)
        throw new errors_1.AppError('SELLER_FIRST_PAGE_UNKNOWN', 'Cannot find page 1. Set the Seller table to page 1 before scanning.');
    const previous = signature();
    (0, dom_1.clickControl)(view.first);
    await (0, dom_1.waitFor)(() => {
        const current = paginationView();
        const after = signature();
        return current.currentPage === 1 && Boolean(after) && after !== previous ? true : undefined;
    }, { timeoutMs: 20_000, stableMs: 450, code: 'SELLER_FIRST_PAGE_TIMEOUT', message: 'Temu did not confirm returning to Seller page 1. Scan was not saved.' });
}
async function advancePage(signature, expectedSignature) {
    if (signature() !== expectedSignature)
        throw new errors_1.AppError('SELLER_LIST_CHANGED', 'Seller rows changed before advancing. Scan again.');
    const state = paginationView();
    if (state.uncertain)
        throw new errors_1.AppError('SELLER_PAGINATION_UNCERTAIN', 'Cannot verify Seller current page and Next control. Scan aborted.');
    if (!state.hasNext || !state.next)
        throw new errors_1.AppError('SELLER_NEXT_UNAVAILABLE', 'No verified next page is available.');
    (0, dom_1.clickControl)(state.next);
    await (0, dom_1.waitFor)(() => {
        const current = signature();
        const now = paginationView();
        return current && current !== expectedSignature &&
            (state.currentPage === undefined || now.currentPage === state.currentPage + 1 || now.currentPage === undefined) ? true : undefined;
    }, { timeoutMs: 20_000, stableMs: 450, code: 'SELLER_NEXT_TIMEOUT', message: 'Next Seller page did not load. Snapshot was not saved.' });
}

},
14:function(require,module,exports){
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
15:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.findSubmissionSuccessModal = findSubmissionSuccessModal;
const dom_1 = require("./dom");
function visuallyRendered(element) {
    if (!element.isConnected || !element.getClientRects().length)
        return false;
    const view = element.ownerDocument.defaultView;
    for (let node = element; node; node = node.parentElement) {
        if (node.hasAttribute('hidden'))
            return false;
        const style = view?.getComputedStyle(node);
        if (style && (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || style.opacity === '0'))
            return false;
    }
    // Temu can put a visible popup inside an aria-hidden animation wrapper.
    // Accessibility attributes are not proof that a rendered control is hidden.
    return true;
}
function findSubmissionSuccessModal(doc = document) {
    const headings = [...doc.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"],strong,span,div,p')]
        .filter(el => (0, dom_1.normalizeText)(el.textContent) === 'Submission successful' && visuallyRendered(el));
    for (const heading of headings) {
        for (let root = heading.parentElement, level = 0; root && root !== doc.body && level < 10; root = root.parentElement, level++) {
            const text = (0, dom_1.normalizeText)(root.textContent);
            if (text.length > 1200)
                break; // Never treat a whole page as a confirmation modal.
            if (!/your submission is being processed\b/i.test(text) || !/the update is complete\b/i.test(text))
                continue;
            const buttons = [...root.querySelectorAll('button,[role="button"]')]
                .filter(el => (0, dom_1.normalizeText)(el.textContent) === 'Got it' && visuallyRendered(el));
            if (buttons.length !== 1)
                continue;
            return { acknowledge: buttons[0], text: text.slice(0, 600) };
        }
    }
    return undefined;
}

},
16:function(require,module,exports){
"use strict";
/**
 * Read-only carousel upload evidence. React can remount the first upload tile
 * after file assignment, so identify the Main preview by its ORIGINAL visual
 * bounds (captured before assignment), not by the next empty upload input.
 *
 * A preview image can be visually rendered while its wrapper is aria-hidden
 * for accessibility. ARIA visibility is not CSS visibility: use a deliberately
 * visual-only check for upload evidence, without changing the global
 * isVisible() semantics used for actionable controls elsewhere.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.readRect = readRect;
exports.isUploadVisual = isUploadVisual;
exports.isPrimaryTileRect = isPrimaryTileRect;
exports.mainImagePreview = mainImagePreview;
exports.isMainImageUploadBusy = isMainImageUploadBusy;
exports.imagePreviewDiagnostic = imagePreviewDiagnostic;
function readRect(el) {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
}
function isUploadVisual(element) {
    if (!element.isConnected)
        return false;
    const view = element.ownerDocument.defaultView;
    for (let node = element; node; node = node.parentElement) {
        if (node.hasAttribute('hidden'))
            return false;
        const style = view?.getComputedStyle(node);
        if (style && (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || style.opacity === '0'))
            return false;
        // Do not reject aria-hidden: it suppresses accessibility exposure, but
        // can legitimately wrap a visible photo preview or a loading spinner.
    }
    return element.getClientRects().length > 0;
}
function overlapArea(a, b) {
    if (![a.left, a.top, a.width, a.height, b.left, b.top, b.width, b.height].every(Number.isFinite))
        return 0;
    if (a.width <= 0 || a.height <= 0 || b.width <= 0 || b.height <= 0)
        return 0;
    const w = Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left));
    const h = Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));
    return w * h;
}
function isPrimaryTileRect(candidate, primary) {
    if (candidate.width < 80 || candidate.height < 80 || primary.width < 100 || primary.height < 100)
        return false;
    if (candidate.width < primary.width * 0.50 || candidate.height < primary.height * 0.50)
        return false;
    // Require substantial occupancy of the original large Main image tile.
    // A small icon or an adjacent tile is not proof of a Main image upload.
    return overlapArea(candidate, primary) >= primary.width * primary.height * 0.40;
}
/** Only a decoded, visibly rendered preview in the FIRST tile counts. */
function mainImagePreview(modal, primary) {
    return [...modal.querySelectorAll('img[src]')].find(image => isUploadVisual(image) && image.complete && image.naturalWidth > 0 && image.naturalHeight > 0 &&
        isPrimaryTileRect(readRect(image), primary));
}
const BUSY_SELECTOR = '[aria-busy="true"], [data-testid="beast-core-spin-mask"], [data-testid="beast-core-spin-spinner"], [class*="UPD_uploading"]';
/**
 * A carousel dialog has multiple independently updating tiles. A spinner in
 * another (empty) tile is NOT evidence the Main image is still uploading.
 * A spinner or blocking overlay overlapping the first tile IS a blocker.
 */
function isMainImageUploadBusy(modal, primary) {
    const busyNodes = [
        ...(modal.matches(BUSY_SELECTOR) ? [modal] : []),
        ...modal.querySelectorAll(BUSY_SELECTOR)
    ];
    return busyNodes.some(node => isUploadVisual(node) && overlapArea(readRect(node), primary) > 0);
}
function imagePreviewDiagnostic(modal, primary) {
    const images = [...modal.querySelectorAll('img[src]')];
    const decoded = images.filter(img => isUploadVisual(img) && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0);
    const primaryMatches = decoded.filter(img => isPrimaryTileRect(readRect(img), primary));
    const types = primaryMatches.map(img => { try {
        return new URL(img.currentSrc || img.src, 'https://seller.temu.com/').protocol.replace(':', '');
    }
    catch {
        return 'unknown';
    } });
    return `Decoded images in dialog: ${decoded.length}; Main tile matches: ${primaryMatches.length}; image URL types: ${types.join(', ') || 'none'}; Main tile busy: ${isMainImageUploadBusy(modal, primary)}.`;
}

},
17:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pageSignature = pageSignature;
exports.ensureIncompleteForScan = ensureIncompleteForScan;
exports.resetTargetScanPage = resetTargetScanPage;
exports.readTargetPage = readTargetPage;
exports.nextTargetPage = nextTargetPage;
const errors_1 = require("../shared/errors");
const dom_1 = require("../content/dom");
const selectors_1 = require("../content/selectors");
const tab_state_1 = require("./tab-state");
const pagination_1 = require("./pagination");
const operations_reader_1 = require("./operations-reader");
let scanTabActivated = false;
function onIncompleteTab(doc) {
    const state = (0, tab_state_1.sellerIncompleteState)(doc);
    return state === 'active' || (doc === document && scanTabActivated && state === 'unknown');
}
function targetRows(doc) {
    const found = new Set();
    return [...doc.querySelectorAll('tr[data-testid="beast-core-table-body-tr"],tbody tr')].filter(row => {
        if (!(0, dom_1.isVisible)(row))
            return false;
        const id = (0, selectors_1.rowGoodsId)(row);
        if (!id || found.has(id))
            return false;
        found.add(id);
        return true;
    });
}
function pageSignature(doc = document) { return targetRows(doc).map(row => (0, selectors_1.rowGoodsId)(row)).join('|'); }
async function ensureIncompleteForScan() {
    const tab = (0, selectors_1.incompleteTab)();
    if (!tab)
        throw new errors_1.AppError('INCOMPLETE_TAB_NOT_FOUND', 'Cannot find the Incomplete navigation tab in Seller Products.');
    if ((0, tab_state_1.sellerIncompleteState)() === 'active') {
        scanTabActivated = true;
        return;
    }
    (0, dom_1.clickControl)(tab);
    await (0, dom_1.waitFor)(() => {
        const state = (0, tab_state_1.sellerIncompleteState)();
        if (state === 'inactive')
            return undefined;
        const rows = targetRows(document), table = rows[0]?.closest('table');
        return rows.length && (!table || !(0, dom_1.isBusy)(table)) ? true : undefined;
    }, { timeoutMs: 20_000, stableMs: 750, code: 'INCOMPLETE_SWITCH_UNVERIFIED',
        message: 'Could not verify Seller Incomplete after selecting its tab. Reload Seller Products and try again.' });
    scanTabActivated = true;
}
async function resetTargetScanPage() {
    await ensureIncompleteForScan();
    const input = (0, selectors_1.productSearchInput)();
    if (input?.value.trim())
        throw new errors_1.AppError('SELLER_FILTER_ACTIVE', 'Clear the Goods ID / product search field before scanning all Incomplete rows.');
    await (0, dom_1.waitFor)(() => targetRows(document).length > 0 ? true : undefined, { timeoutMs: 20_000, stableMs: 350, code: 'SELLER_ROWS_NOT_READY', message: 'Seller table has not loaded.' });
    await (0, pagination_1.firstPage)(() => pageSignature());
}
function readTargetPage(doc = document, page = 1) {
    if (!onIncompleteTab(doc))
        throw new errors_1.AppError('INCOMPLETE_TAB_REQUIRED', 'Seller Incomplete is not selected. Select Incomplete and scan again.');
    const input = (0, selectors_1.productSearchInput)(doc);
    if (input?.value.trim())
        throw new errors_1.AppError('SELLER_FILTER_ACTIVE', 'Clear the Goods ID / product search field before scanning Seller targets.');
    const rows = targetRows(doc);
    if (!rows.length)
        throw new errors_1.AppError('NO_SELLER_ROWS', 'No Seller rows were detected on this page. Check table loading and filters.');
    const pagination = (0, pagination_1.paginationView)(doc);
    const targets = rows.map((row, index) => {
        const goodsId = (0, selectors_1.rowGoodsId)(row);
        const status = (0, selectors_1.statusCell)(row);
        const hasStatus = (0, selectors_1.hasRequiredStatus)(row);
        const priceEvidence = (0, selectors_1.initialListingPriceEvidence)(row);
        const approved = Boolean(priceEvidence);
        // Reuse the read-only Seller product extractor. Optional title, SKU,
        // category and price are shown in the new initial-workspace table; they
        // must NEVER affect eligibility or prevent a proven Goods ID from queuing.
        let display;
        try {
            display = (0, operations_reader_1.recordFromRow)(row, goodsId, page, index);
        }
        catch { /* Metadata is optional. */ }
        return { goodsId, orderIndex: index, eligible: hasStatus && approved,
            statusText: hasStatus ? 'Product to be completed' : (0, dom_1.normalizeText)(status?.textContent).slice(0, 120),
            approvedBasePrice: approved, initialPriceEvidence: priceEvidence, page,
            productTitle: display?.productTitle, skuIds: display?.skuIds, category: display?.category,
            basePrice: display?.basePrice, quantity: display?.quantity };
    });
    return { targets, pageSignature: targets.map(p => p.goodsId).join('|'), hasNext: pagination.hasNext,
        paginationUncertain: pagination.uncertain || (!pagination.present && pagination.totalRows === undefined), currentPage: pagination.currentPage, totalRows: pagination.totalRows };
}
async function nextTargetPage(expectedSignature) {
    if (!onIncompleteTab(document))
        throw new errors_1.AppError('INCOMPLETE_TAB_REQUIRED', 'Seller left the Incomplete tab.');
    const before = (0, pagination_1.paginationView)();
    if (!before.hasNext)
        return false;
    await (0, pagination_1.advancePage)(() => pageSignature(), expectedSignature);
    return true;
}

},
18:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.findConfirmedSubmission = findConfirmedSubmission;
exports.selectSubmissionView = selectSubmissionView;
exports.submissionPageState = submissionPageState;
exports.findSubmissionRowAcrossPages = findSubmissionRowAcrossPages;
exports.approvedSubmissionRowStatus = approvedSubmissionRowStatus;
/** Read-only submission confirmation lookup. No editing or Submit controls.
 * A Goods ID that disappeared from a page/search is NOT success evidence.
 * Only an explicit approved status in the exact Goods ID row is accepted. */
const errors_1 = require("../shared/errors");
const dom_1 = require("../content/dom");
const tab_state_1 = require("./tab-state");
const listing_locator_1 = require("./listing-locator");
const target_scanner_1 = require("./target-scanner");
const pagination_1 = require("./pagination");
const selectors_1 = require("../content/selectors");
/** Looking in Incomplete matters: Temu often leaves a submitted row there
 * with substatus "In process" instead of moving it to Active. Then check All. */
async function findConfirmedSubmission(goodsId, access) {
    for (const view of ['Incomplete', 'All']) {
        await access.select(view);
        let row;
        try {
            row = await access.find(goodsId);
        }
        catch (error) {
            if (error instanceof errors_1.AppError && error.code === 'LISTING_NOT_FOUND')
                continue;
            throw error;
        }
        const status = access.status(row);
        if (status)
            return { row, status, view };
    }
    return undefined;
}
async function selectSubmissionView(view) {
    if ((0, tab_state_1.sellerProductsTabState)(view) === 'active')
        return;
    const control = (0, tab_state_1.sellerProductsTabControl)(view);
    if (!control)
        throw new errors_1.AppError('SUBMISSION_TAB_NOT_FOUND', `Cannot identify the ${view} Seller Products tab.`);
    (0, dom_1.clickControl)(control);
    await (0, dom_1.waitFor)(() => {
        if ((0, tab_state_1.sellerProductsTabState)(view) !== 'active')
            return undefined;
        const table = document.querySelector('table');
        return !(0, dom_1.isBusy)(table ?? document.body) ? true : undefined;
    }, { timeoutMs: 20_000, stableMs: 350, code: 'SUBMISSION_TAB_UNVERIFIED', message: `Temu did not confirm switching to ${view} for submission verification.` });
}
/** Never confuse a zero-row, explicitly loaded Incomplete tab with an
 * unrendered table. Neither state is evidence of successful submission. */
function submissionPageState(signature, totalRows, busy) {
    if (busy)
        return undefined;
    if (signature)
        return 'rows';
    if (totalRows === 0)
        return 'empty';
    return undefined;
}
async function findSubmissionRowAcrossPages(goodsId) {
    // After a successful Submit the Incomplete tab may have ZERO rows. This is
    // not evidence of success, but it should not prevent checking the All tab.
    // Wait for a rendered table or a confirmed 0-total rather than mistaking
    // asynchronous tab navigation for an empty list.
    const ready = await (0, dom_1.waitFor)(() => submissionPageState((0, target_scanner_1.pageSignature)(), (0, pagination_1.paginationView)().totalRows, (0, dom_1.isBusy)(document.querySelector('table') ?? document.body)), { timeoutMs: 20_000, stableMs: 500, code: 'SUBMISSION_ROWS_NOT_READY',
        message: 'Seller Products did not finish loading the selected tab. Submission remains unverified.' });
    if (ready === 'empty')
        throw new errors_1.AppError('LISTING_NOT_FOUND', `No products are present in this Seller view while checking Goods ID ${goodsId}.`);
    return (0, listing_locator_1.findSellerListingAcrossPages)(goodsId, {
        find: id => (0, selectors_1.findListingRow)(id),
        signature: () => (0, target_scanner_1.pageSignature)(),
        visibleRows: () => (0, target_scanner_1.pageSignature)().split('|').filter(Boolean).length,
        view: () => (0, pagination_1.paginationView)(),
        first: () => (0, pagination_1.firstPage)(() => (0, target_scanner_1.pageSignature)()),
        advance: signature => (0, pagination_1.advancePage)(() => (0, target_scanner_1.pageSignature)(), signature)
    });
}
function approvedSubmissionRowStatus(row) {
    return (0, selectors_1.approvedListingStatus)(row);
}

},
19:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.findSellerListingAcrossPages = findSellerListingAcrossPages;
exports.locateSellerListing = locateSellerListing;
/**
 * Look up an exact Goods ID on Temu Seller Products, across every page of the
 * currently rendered Incomplete table. This is deliberately independent of
 * the research scanner and of QueueEngine's durable target reservations.
 *
 * A target's page from the original scan is only a historical hint: rows can
 * move between pages after earlier listings have been submitted. Navigate by
 * Goods ID on each preflight (including Retry after the anchor is reloaded).
 */
const errors_1 = require("../shared/errors");
const pagination_1 = require("./pagination");
const target_scanner_1 = require("./target-scanner");
const selectors_1 = require("../content/selectors");
/** No text search fallback: Temu sometimes ignores synthetic Enter events.
 * Instead, traverse the verified numbered pager exactly like Seller Scan.
 * A missing target must pause the queue, never silently consume its source.
 */
async function findSellerListingAcrossPages(goodsId, access, maxPages = 200) {
    if (!/^\d{1,40}$/.test(goodsId))
        throw new errors_1.AppError('INVALID_GOODS_ID', 'A valid Seller Goods ID is required.');
    // First search the current page (which may already be page 2 after manual
    // intervention). If it matches, navigating would be unnecessary.
    const visible = access.find(goodsId);
    if (visible)
        return visible;
    await access.first();
    const seen = new Set();
    const uniqueIds = new Set();
    for (let scanned = 1; scanned <= maxPages; scanned++) {
        const signature = access.signature();
        if (!signature)
            throw new errors_1.AppError('SELLER_ROWS_NOT_READY', 'Seller Incomplete rows are not available for listing lookup.', 'Check that the product table has loaded.');
        if (seen.has(signature))
            throw new errors_1.AppError('SELLER_PAGE_REPEATED', 'Seller pagination repeated a previously scanned set of Goods IDs.', 'The listing was not edited. Refresh Seller Products and Retry.');
        seen.add(signature);
        for (const id of signature.split('|').filter(Boolean)) {
            if (uniqueIds.has(id))
                throw new errors_1.AppError('SELLER_ROWS_DUPLICATED', 'Seller pagination displayed the same Goods ID on multiple pages.', 'The listing was not edited. Refresh Seller Products and Retry.');
            uniqueIds.add(id);
        }
        const row = access.find(goodsId);
        if (row)
            return row;
        const page = access.view();
        if (!page.present) {
            if (page.totalRows === undefined || page.totalRows > access.visibleRows())
                throw new errors_1.AppError('SELLER_PAGINATION_UNCERTAIN', 'Cannot locate the Seller page controls while searching for this Goods ID.', 'No product was edited. Keep the Incomplete tab open and Retry.');
            break; // The complete one-page table was checked.
        }
        if (page.uncertain)
            throw new errors_1.AppError('SELLER_PAGINATION_UNCERTAIN', 'Could not confirm the active Seller page during listing lookup.', 'No product was edited. Check Seller Products pagination before Retry.');
        if (!page.hasNext) {
            if (page.totalRows !== undefined && uniqueIds.size < page.totalRows)
                throw new errors_1.AppError('SELLER_PAGINATION_INCOMPLETE', `Only ${uniqueIds.size} of ${page.totalRows} Seller rows could be verified during lookup.`, 'No Edit was attempted; refresh Seller Products and Retry.');
            break;
        }
        await access.advance(signature);
        if (scanned === maxPages)
            throw new errors_1.AppError('SELLER_PAGE_LIMIT', 'The Seller page limit was reached before this Goods ID was found.');
    }
    throw new errors_1.AppError('LISTING_NOT_FOUND', `Goods ID ${goodsId} was not found after checking every visible Incomplete page.`, `Checked ${seen.size} page(s). The item may have been removed or changed status since the Seller scan. No Edit or Submit was attempted.`);
}
async function locateSellerListing(goodsId) {
    return findSellerListingAcrossPages(goodsId, {
        find: id => (0, selectors_1.findListingRow)(id),
        signature: () => (0, target_scanner_1.pageSignature)(),
        visibleRows: () => (0, target_scanner_1.pageSignature)().split('|').filter(Boolean).length,
        view: () => (0, pagination_1.paginationView)(),
        first: () => (0, pagination_1.firstPage)(() => (0, target_scanner_1.pageSignature)()),
        advance: signature => (0, pagination_1.advancePage)(() => (0, target_scanner_1.pageSignature)(), signature)
    });
}

}};
const deps={"0":{"./adapter":1,"../shared/config":4},"1":{"../seller/inactive-edit-policy":2,"../shared/config":4,"../shared/errors":5,"./dom":6,"./navigation":7,"./price-editor":8,"./submission-modal":15,"./upload-state":16,"../seller/target-scanner":17,"../seller/submission-locator":18,"../seller/pagination":13,"../seller/operations-reader":9,"./selectors":11},"2":{"./inactive-restrictions":3},"3":{},"4":{},"5":{},"6":{"../shared/errors":5},"7":{"./dom":6},"8":{"../shared/config":4,"../shared/errors":5,"../seller/operations-reader":9,"../seller/operations":14,"../seller/inactive-restrictions":3,"../seller/tab-state":12,"./selectors":11,"./dom":6},"9":{"./inactive-restrictions":3,"../shared/errors":5,"./operations-identity":10,"../content/dom":6,"../content/selectors":11,"./tab-state":12,"./pagination":13},"10":{"../shared/errors":5},"11":{"../shared/errors":5,"./dom":6},"12":{"../content/dom":6,"../content/selectors":11},"13":{"../shared/errors":5,"../content/dom":6},"14":{"../shared/errors":5},"15":{"./dom":6},"16":{},"17":{"../shared/errors":5,"../content/dom":6,"../content/selectors":11,"./tab-state":12,"./pagination":13,"./operations-reader":9},"18":{"../shared/errors":5,"../content/dom":6,"./tab-state":12,"./listing-locator":19,"./target-scanner":17,"./pagination":13,"../content/selectors":11},"19":{"../shared/errors":5,"./pagination":13,"./target-scanner":17,"../content/selectors":11}};
const cache={};
function load(id){if(cache[id])return cache[id].exports;const m={exports:{}};cache[id]=m;modules[id]((s)=>{const dep=deps[id][s];if(dep===undefined)throw Error('Missing module '+s);return load(dep);},m,m.exports);return m.exports;}
load(0);
})();
