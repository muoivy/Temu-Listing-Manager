/* Built locally from modular TypeScript; sources are in src/ */
(()=>{
'use strict';
const modules={0:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const competitor_settings_ui_1 = require("./competitor-settings-ui");
const engine_1 = require("./engine");
const $ = (id) => document.getElementById(id);
const inputKeys = Object.keys(engine_1.DEFAULT_PRICING_SETTINGS);
const numberField = (id) => {
    const value = $(id).value.trim();
    if (value === '')
        throw new Error(`Hãy nhập ${id}.`);
    const parsed = Number(value);
    if (!Number.isFinite(parsed))
        throw new Error(`Giá trị ${id} không hợp lệ.`);
    return parsed;
};
const format = (value) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
let currentResult = null;
let settingsSaved = true;
function setSettings(config) {
    for (const key of inputKeys)
        $(key).value = String(config[key]);
}
function getSettings() {
    const entries = inputKeys.map(key => [key, numberField(key)]);
    return (0, engine_1.validatePricingSettings)(Object.fromEntries(entries));
}
function updateStatus(message, error = false) {
    const status = $('settings-status');
    status.textContent = message;
    status.classList.toggle('error-message', error);
}
function showResults(result, config) {
    const amounts = {
        'base-price': result?.basePrice ?? null,
        'promo-price': result?.promotionPrice ?? null,
        'gap-value': result?.gapBelowMin ?? null,
        'suggested-min': result?.suggestedMin ?? null,
        'suggested-max': result?.suggestedMax ?? null,
        'risk-amount': result?.riskAmount ?? null,
        'base-cost': result?.baseCost ?? null,
        'profit-min': result?.minProfit ?? null,
        'profit-max': result?.maxProfit ?? null,
        'organic-min': result?.organicMin ?? null,
        'organic-max': result?.organicMax ?? null,
        'scenario-b16': result?.scenarios.profitMinRoasMax ?? null,
        'scenario-b17': result?.scenarios.profitMinRoasMin ?? null,
        'scenario-b18': result?.scenarios.profitMaxRoasMax ?? null,
        'scenario-b19': result?.scenarios.profitMaxRoasMin ?? null,
        'base-detail': result?.basePrice ?? null,
        'promo-detail': result?.promotionPrice ?? null,
        'profit-roas-max': result?.profitAtRoasMax ?? null,
        'profit-roas-min': result?.profitAtRoasMin ?? null
    };
    for (const [id, value] of Object.entries(amounts)) {
        const target = $(id);
        target.textContent = value === null ? '—' : format(value);
        if (id === 'profit-roas-max' || id === 'profit-roas-min') {
            target.classList.toggle('negative', value !== null && value < 0);
            target.classList.toggle('positive', value !== null && value >= 0);
        }
    }
    const guard = $('guardrail-status');
    guard.className = 'guardrail' + (result ? ' ' + (result.guardrailRaised ? 'adjusted' : 'ok') : '');
    guard.textContent = !result ? 'Giá trị nhập không hợp lệ' : result.guardrailRaised
        ? `Đã nâng Base Price để chênh lệch không quá ${format(config.maxPriceGap)}`
        : `Trong giới hạn ${format(config.maxPriceGap)}`;
    $('copy-base').disabled = !result;
    const warning = $('profit-warning');
    warning.textContent = result && result.profitAtRoasMin < 0
        ? 'Cảnh báo: kịch bản ROAS MIN đang ước tính LỖ. Chênh lệch giá tối đa $3 không bảo đảm có lãi, cần xác minh ROAS và chi phí thực tế.'
        : 'Lợi nhuận là ước tính theo ROAS giả định. Chênh lệch giá tối đa $3 không bảo đảm có lãi ở mọi kịch bản.';
    warning.classList.toggle('loss-warning', Boolean(result && result.profitAtRoasMin < 0));
}
function calculate() {
    try {
        const cost = numberField('cost');
        const cfg = getSettings();
        currentResult = (0, engine_1.calculateTemuPrice)(cost, cfg);
        showResults(currentResult, cfg);
        if (!settingsSaved)
            updateStatus('Bạn có thay đổi chưa lưu. Nhấn Lưu thiết lập để giữ các giá trị này.');
    }
    catch (e) {
        currentResult = null;
        showResults(null, null);
        updateStatus(e instanceof Error ? e.message : String(e), true);
    }
}
async function openDashboard() {
    const url = chrome.runtime.getURL('dashboard.html');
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
    catch {
        window.location.href = 'dashboard.html';
    }
}
async function saveSettings() {
    try {
        const cfg = getSettings();
        const cost = numberField('cost');
        (0, engine_1.calculateTemuPrice)(cost, cfg);
        await chrome.storage.local.set({ [engine_1.PRICING_SETTINGS_KEY]: cfg, [engine_1.PRICING_LAST_COST_KEY]: cost });
        settingsSaved = true;
        updateStatus('Đã lưu thông số tính giá và giá vốn gần nhất vào Chrome.');
    }
    catch (e) {
        updateStatus(e instanceof Error ? e.message : String(e), true);
    }
}
function wire() {
    for (const id of ['cost', ...inputKeys]) {
        $(id).addEventListener('input', () => { settingsSaved = false; calculate(); });
    }
    $('save-settings').addEventListener('click', () => { void saveSettings(); });
    $('reset-defaults').addEventListener('click', () => {
        setSettings({ ...engine_1.DEFAULT_PRICING_SETTINGS });
        settingsSaved = false;
        calculate();
        if (currentResult)
            updateStatus('Đã khôi phục thông số mặc định trên form. Bấm Lưu thiết lập để lưu.');
    });
    $('copy-base').addEventListener('click', () => {
        void (async () => {
            if (!currentResult)
                return;
            try {
                await navigator.clipboard.writeText(currentResult.basePrice.toFixed(2));
                updateStatus(`Đã sao chép giá Base ${format(currentResult.basePrice)} (không kèm dấu $).`);
            }
            catch {
                updateStatus('Không thể sao chép tự động. Hãy chọn và sao chép giá Base trên màn hình.', true);
            }
        })();
    });
    $('open-dashboard').addEventListener('click', () => { void openDashboard(); });
}
async function main() {
    setSettings({ ...engine_1.DEFAULT_PRICING_SETTINGS });
    wire();
    await (0, competitor_settings_ui_1.initCompetitorPricingSettings)();
    try {
        const stored = await chrome.storage.local.get([engine_1.PRICING_SETTINGS_KEY, engine_1.PRICING_LAST_COST_KEY]);
        if (stored[engine_1.PRICING_SETTINGS_KEY]) {
            try {
                setSettings((0, engine_1.validatePricingSettings)(stored[engine_1.PRICING_SETTINGS_KEY]));
            }
            catch {
                updateStatus('Thiết lập tính giá cũ không hợp lệ; đã dùng mặc định.', true);
            }
        }
        const savedCost = stored[engine_1.PRICING_LAST_COST_KEY];
        if (typeof savedCost === 'number' && Number.isFinite(savedCost) && savedCost > 0)
            $('cost').value = String(savedCost);
        calculate();
        settingsSaved = true;
    }
    catch {
        calculate();
        updateStatus('Không thể đọc cấu hình đã lưu. Đang sử dụng thông số mặc định.', true);
    }
}
void main();

},
1:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.initCompetitorPricingSettings = initCompetitorPricingSettings;
/** UI only: competitor price assumptions are separate from Cost-based Excel settings. */
const competitor_1 = require("./competitor");
const $ = (id) => document.getElementById(id);
const money = (number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(number);
let appliedSettings = { ...competitor_1.DEFAULT_COMPETITOR_PRICING };
let hasStoredSettings = false;
let loadFailed = false;
const readNumber = (id, label) => {
    const raw = $(id).value.trim();
    if (!raw)
        throw new Error(`Hãy nhập ${label}.`);
    const n = Number(raw);
    if (!Number.isFinite(n))
        throw new Error(`${label} phải là số hợp lệ.`);
    return n;
};
function renderValues(s) {
    $('competitor-model').value = s.model;
    $('competitor-add-on').value = String(s.estimatedAddOnUsd);
    $('competitor-target-difference').value = String(s.targetDifferenceUsd);
    $('competitor-promotion').value = String(s.promotionPercent);
}
function values() {
    const input = {
        model: $('competitor-model').value,
        estimatedAddOnUsd: readNumber('competitor-add-on', 'phí Temu cộng thêm dự kiến'),
        targetDifferenceUsd: readNumber('competitor-target-difference', 'chênh lệch giá mục tiêu'),
        promotionPercent: readNumber('competitor-promotion', 'promotion của shop mình')
    };
    try {
        return (0, competitor_1.validateCompetitorPricingSettings)(input);
    }
    catch {
        throw new Error('Kiểm tra cách tính và thông số: phí từ $0 đến $1,000; chênh lệch từ -$1,000 đến $1,000; promotion từ 0% đến dưới 100%.');
    }
}
function status(msg, error = false) {
    const el = $('competitor-settings-status');
    el.textContent = msg;
    el.classList.toggle('error-message', error);
}
function sameSettings(a, b) {
    return a.model === b.model && a.estimatedAddOnUsd === b.estimatedAddOnUsd
        && a.targetDifferenceUsd === b.targetDifferenceUsd && a.promotionPercent === b.promotionPercent;
}
function settingsStatus(s, justSaved = false) {
    if (loadFailed)
        return 'Chưa đọc được thiết lập đã lưu; đang xem thử thông số trên form. Bấm Lưu để áp dụng vào Thư viện.';
    if (!sameSettings(s, appliedSettings))
        return 'Chưa lưu thay đổi. Thư viện vẫn dùng thông số đang áp dụng; bấm Lưu & áp dụng vào Thư viện để cập nhật.';
    if (hasStoredSettings)
        return `${justSaved ? 'Đã lưu và áp dụng vào Thư viện.' : 'Đang dùng thiết lập đã lưu.'} Giá Base tự tính dùng thông số này; giá nhập tay giữ nguyên.`;
    return 'Đang dùng mặc định: phí $3, promotion shop mình 15%. Giá Base tự tính trong Thư viện dùng thông số này; giá nhập tay giữ nguyên.';
}
function calculatePreview(justSaved = false) {
    const result = $('competitor-base-preview');
    const afterPromotion = $('competitor-after-promotion-preview');
    const display = $('competitor-buyer-preview');
    const formula = $('competitor-formula-preview');
    const promotionLabel = $('competitor-after-promotion-label');
    const mode = $('competitor-model').value;
    $('competitor-promotion').disabled = mode !== 'promotion-plus-add-on';
    result.textContent = '--';
    afterPromotion.textContent = '--';
    display.textContent = '--';
    formula.textContent = '';
    promotionLabel.textContent = mode === 'promotion-plus-add-on' ? '2 · Sau promotion · chưa phí' : '2 · Không chạy promotion · chưa phí';
    let s;
    try {
        s = values();
    }
    catch (error) {
        status(`${error instanceof Error ? error.message : String(error)} Chưa áp dụng thay đổi vào Thư viện.`, true);
        return;
    }
    const configStatus = settingsStatus(s, justSaved);
    try {
        const price = readNumber('competitor-example-price', 'giá đối thủ hiển thị mẫu');
        const base = (0, competitor_1.suggestedBaseFromCompetitor)(price, s);
        if (base === null)
            throw new Error('Không thể tính mẫu: giá đối thủ phải lớn hơn 0; sau khi trừ phí và chênh lệch, Base phải lớn hơn 0 và không vượt $1,000,000.');
        result.textContent = money(base);
        afterPromotion.textContent = money((0, competitor_1.estimatedBaseAfterPromotion)(base, s));
        display.textContent = money((0, competitor_1.estimatedBuyerPriceFromBase)(base, s));
        const deduction = s.targetDifferenceUsd === 0 ? '' : ` − ${s.targetDifferenceUsd < 0 ? `(${money(s.targetDifferenceUsd)})` : money(s.targetDifferenceUsd)}`;
        const beforePromotion = `${money(price)} − ${money(s.estimatedAddOnUsd)}${deduction}`;
        if (s.model === 'promotion-plus-add-on') {
            promotionLabel.textContent = `2 · Sau promotion ${s.promotionPercent}% · chưa phí`;
            formula.textContent = `Base = (${beforePromotion}) ÷ (1 − ${s.promotionPercent}%) = ${money(base)} · làm tròn lên.`;
        }
        else {
            formula.textContent = `Base = ${beforePromotion} = ${money(base)} · làm tròn lên.`;
        }
        status(configStatus, loadFailed);
    }
    catch (error) {
        status(`${configStatus} ${error instanceof Error ? error.message : String(error)}`, true);
    }
}
async function initCompetitorPricingSettings() {
    appliedSettings = { ...competitor_1.DEFAULT_COMPETITOR_PRICING };
    hasStoredSettings = false;
    loadFailed = false;
    renderValues(appliedSettings);
    for (const id of ['competitor-model', 'competitor-add-on', 'competitor-target-difference', 'competitor-promotion', 'competitor-example-price']) {
        const el = $(id);
        el.addEventListener('input', () => calculatePreview());
        el.addEventListener('change', () => calculatePreview());
    }
    $('competitor-save').addEventListener('click', () => {
        void (async () => {
            try {
                const config = values();
                await chrome.storage.local.set({ [competitor_1.COMPETITOR_PRICING_SETTINGS_KEY]: config });
                appliedSettings = { ...config };
                hasStoredSettings = true;
                loadFailed = false;
                calculatePreview(true);
            }
            catch (error) {
                status(error instanceof Error ? error.message : String(error), true);
            }
        })();
    });
    $('competitor-reset').addEventListener('click', () => {
        renderValues({ ...competitor_1.DEFAULT_COMPETITOR_PRICING });
        calculatePreview();
    });
    try {
        const stored = await chrome.storage.local.get(competitor_1.COMPETITOR_PRICING_SETTINGS_KEY);
        if (stored[competitor_1.COMPETITOR_PRICING_SETTINGS_KEY]) {
            appliedSettings = (0, competitor_1.validateCompetitorPricingSettings)(stored[competitor_1.COMPETITOR_PRICING_SETTINGS_KEY]);
            hasStoredSettings = true;
            renderValues(appliedSettings);
        }
    }
    catch {
        loadFailed = true;
    }
    calculatePreview();
}

},
2:function(require,module,exports){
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
3:function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_PRICING_SETTINGS = exports.PRICING_LAST_COST_KEY = exports.PRICING_SETTINGS_KEY = void 0;
exports.validatePricingSettings = validatePricingSettings;
exports.calculateTemuPrice = calculateTemuPrice;
exports.calculateBatchPrices = calculateBatchPrices;
exports.PRICING_SETTINGS_KEY = 'topSalesManagerPricingSettingsV1';
exports.PRICING_LAST_COST_KEY = 'topSalesManagerPricingLastCostV1';
exports.DEFAULT_PRICING_SETTINGS = Object.freeze({
    shipping: 5,
    warehouseHandling: 4.75,
    riskPercent: 30,
    profitMinPercent: 30,
    profitMaxPercent: 50,
    roasMin: 3,
    roasMax: 6,
    baseMultiplier: 1.3,
    promotionPercent: 30,
    maxPriceGap: 3
});
const roundCents = (amount) => Math.round((amount + Number.EPSILON) * 100) / 100;
const ceilCents = (amount) => Math.ceil(amount * 100 - 1e-9) / 100;
function numberField(value, name, min, max, strict = false) {
    if (typeof value !== 'number' || !Number.isFinite(value) || (strict ? value <= min : value < min) || value > max) {
        throw new Error(`INVALID_PRICING_SETTING: ${name} must be ${strict ? 'greater than' : 'at least'} ${min} and at most ${max}.`);
    }
    return value;
}
function validatePricingSettings(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input))
        throw new Error('INVALID_PRICING_SETTINGS');
    const c = input;
    const shipping = numberField(c.shipping, 'Shipping', 0, 100000);
    const warehouseHandling = numberField(c.warehouseHandling, 'Warehouse & handling', 0, 100000);
    const riskPercent = numberField(c.riskPercent, 'Risk (%)', 0, 100);
    const profitMinPercent = numberField(c.profitMinPercent, 'Profit MIN (%)', 0, 1000);
    const profitMaxPercent = numberField(c.profitMaxPercent, 'Profit MAX (%)', 0, 1000);
    const roasMin = numberField(c.roasMin, 'ROAS MIN', 1, 100, true);
    const roasMax = numberField(c.roasMax, 'ROAS MAX', 1, 100, true);
    const baseMultiplier = numberField(c.baseMultiplier, 'Base multiplier', 0, 100, true);
    const promotionPercent = numberField(c.promotionPercent, 'Promotion (%)', 0, 99.9);
    const maxPriceGap = numberField(c.maxPriceGap, 'Max price gap', 0, 3);
    if (profitMaxPercent < profitMinPercent)
        throw new Error('INVALID_PRICING_SETTING: Profit MAX must not be below Profit MIN.');
    if (roasMax < roasMin)
        throw new Error('INVALID_PRICING_SETTING: ROAS MAX must not be below ROAS MIN.');
    return { shipping, warehouseHandling, riskPercent, profitMinPercent, profitMaxPercent,
        roasMin, roasMax, baseMultiplier, promotionPercent, maxPriceGap };
}
/** Calculate seller Base Price using unrounded internal Excel cells.
 * The minimum post-promotion price is B24 minus the configured dollar gap.
 * Rounding up the Base Price must never leave a > maxGap shortfall after
 * rounding the displayed promotion price to cents.
 */
function calculateTemuPrice(cost, settings = exports.DEFAULT_PRICING_SETTINGS) {
    if (!Number.isFinite(cost) || cost <= 0 || cost > 1000000)
        throw new Error('INVALID_COST: Enter a Cost greater than $0.');
    const c = validatePricingSettings(settings);
    const riskAmount = cost * c.riskPercent / 100; // B11
    const baseCost = cost + c.shipping + c.warehouseHandling + riskAmount; // B12
    const minProfit = cost * c.profitMinPercent / 100; // B13
    const maxProfit = cost * c.profitMaxPercent / 100; // B14
    const scenarioRaw = {
        profitMinRoasMax: (baseCost + minProfit) / (1 - 1 / c.roasMax), // B16
        profitMinRoasMin: (baseCost + minProfit) / (1 - 1 / c.roasMin), // B17
        profitMaxRoasMax: (baseCost + maxProfit) / (1 - 1 / c.roasMax), // B18
        profitMaxRoasMin: (baseCost + maxProfit) / (1 - 1 / c.roasMin) // B19
    };
    const values = Object.values(scenarioRaw);
    const minRaw = Math.min(...values); // B24 (unrounded)
    const maxRaw = Math.max(...values); // B25 (unrounded)
    const normalBase = minRaw * c.baseMultiplier; // E26 original
    const saleFraction = 1 - c.promotionPercent / 100;
    const minBase = (minRaw - c.maxPriceGap) / saleFraction;
    let baseCents = Math.round(ceilCents(Math.max(normalBase, minBase)) * 100);
    let promotionPrice = roundCents(baseCents / 100 * saleFraction);
    // A 0.01 roundoff at E30 can otherwise cross the $3 limit by fractions of a cent.
    for (let i = 0; promotionPrice + 1e-9 < minRaw - c.maxPriceGap && i < 1001; i++) {
        baseCents++;
        promotionPrice = roundCents(baseCents / 100 * saleFraction);
    }
    if (promotionPrice + 1e-9 < minRaw - c.maxPriceGap)
        throw new Error('PRICE_GUARDRAIL_NOT_MET');
    const basePrice = baseCents / 100;
    return {
        cost: roundCents(cost), riskAmount: roundCents(riskAmount), baseCost: roundCents(baseCost),
        minProfit: roundCents(minProfit), maxProfit: roundCents(maxProfit),
        scenarios: {
            profitMinRoasMax: roundCents(scenarioRaw.profitMinRoasMax),
            profitMinRoasMin: roundCents(scenarioRaw.profitMinRoasMin),
            profitMaxRoasMax: roundCents(scenarioRaw.profitMaxRoasMax),
            profitMaxRoasMin: roundCents(scenarioRaw.profitMaxRoasMin)
        },
        organicMin: roundCents(baseCost + minProfit), organicMax: roundCents(baseCost + maxProfit),
        suggestedMin: roundCents(minRaw), suggestedMax: roundCents(maxRaw),
        normalBasePrice: roundCents(normalBase), basePrice, promotionPrice,
        gapBelowMin: roundCents(Math.max(0, minRaw - promotionPrice)),
        guardrailRaised: basePrice > ceilCents(normalBase) + 1e-9,
        profitAtRoasMax: roundCents(promotionPrice * (1 - 1 / c.roasMax) - baseCost),
        profitAtRoasMin: roundCents(promotionPrice * (1 - 1 / c.roasMin) - baseCost)
    };
}
function calculateBatchPrices(rows, settings = exports.DEFAULT_PRICING_SETTINGS) {
    const keys = new Set();
    return rows.map(row => {
        if (!row.sourceKey || keys.has(row.sourceKey))
            throw new Error('DUPLICATE_OR_MISSING_PRICING_SOURCE');
        keys.add(row.sourceKey);
        return { sourceKey: row.sourceKey, ...calculateTemuPrice(row.cost, settings) };
    });
}

}};
const deps={"0":{"./competitor-settings-ui":1,"./engine":3},"1":{"./competitor":2},"2":{},"3":{}};
const cache={};
function load(id){if(cache[id])return cache[id].exports;const m={exports:{}};cache[id]=m;modules[id]((s)=>{const dep=deps[id][s];if(dep===undefined)throw Error('Missing module '+s);return load(dep);},m,m.exports);return m.exports;}
load(0);
})();
