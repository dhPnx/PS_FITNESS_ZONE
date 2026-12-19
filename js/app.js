/* ==========================================================
   PS FITNESS ZONE - Attendance & Staff Audit System
   Data is stored in the MySQL database (XAMPP, see api/ and js/db.js). Browser storage is only a local cache / fallback.
   ========================================================== */

const KEY_MEMBERS = 'ps_fitness_members_v6';
const KEY_LOGS = 'ps_fitness_logs_v6';
const KEY_STAFF_QRS = 'ps_fitness_staff_qrs_v6';
const KEY_PRICES = 'ps_fitness_prices_v6';
const KEY_DRINKS = 'ps_fitness_drinks_v6';
const ADMIN_PASSCODE = 'preview-only';   // only used when no database server is running (local preview mode). The REAL admin password is stored hashed in the database, never in this file.

const PLAN_MONTHS = {
    '1 Month Membership': 1,
    '3+1 Month Membership': 4,
    '5+1 Month Membership': 6,
    '1 YEAR+4 Month Membership': 16
};

/* ---------- Date helpers (DD/MM/YYYY) ---------- */
function pad2(n) { return String(n).padStart(2, '0'); }

function formatDateToDdMmYyyy(d) {
    return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function parseDdMmYyyyToDate(str) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((str || '').trim());
    if (!m) return null;
    const d = new Date(+m[3], +m[2] - 1, +m[1]);
    if (d.getFullYear() !== +m[3] || d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[1]) return null;
    return d;
}

function getOffsetDateDdMmYyyy(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return formatDateToDdMmYyyy(d);
}

function addMonths(date, months) {
    const day = date.getDate();
    const d = new Date(date.getFullYear(), date.getMonth() + months, 1);
    const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, lastDay));
    return d;
}

function daysUntil(expiryStr) {
    const exp = parseDdMmYyyyToDate(expiryStr);
    if (!exp) return -9999;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return Math.round((exp - today) / 86400000);
}

function isMemberActive(expiryStr) { return daysUntil(expiryStr) >= 0; }

function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ---------- Seed data ---------- */
const initialMembersDB = [];

const initialWalkinPrices = [
    { id: 'P-101', name: 'Standard Walk-In', amount: 7.00 }
];
// Built-in option for customers who already paid entry and only want drinks (not editable, not in Admin price rates).
const DRINKS_ONLY = { id: 'DRINKS-ONLY', name: 'Drinks', amount: 0 };
const isDrinkLog = l => l.type === 'Drinks' || l.statusInfo === 'Drinks Only';   // drinks bought without entry

const initialStaffQRs = [];   // starts empty: add your staff in Admin > Authorized Staff QRs

const initialLogsDB = [];

function loadJSON(key, fallback) {
    try {
        const v = JSON.parse(localStorage.getItem(key));
        return Array.isArray(v) ? v : fallback;
    } catch (e) { return fallback; }
}

let members = loadJSON(KEY_MEMBERS, initialMembersDB);
let authorizedStaff = loadJSON(KEY_STAFF_QRS, initialStaffQRs);
// One-time clean-up: remove the old sample staff (Ravi / Alex / Sarah) that earlier versions saved in this browser.
try {
    if (!localStorage.getItem('ps_fitness_staff_cleaned_v1')) {
        const SAMPLE = ['STAFF-RAVI', 'STAFF-ALEX', 'STAFF-SARAH'];
        authorizedStaff = authorizedStaff.filter(s => !SAMPLE.includes(String(s.code).toUpperCase()));
        localStorage.setItem(KEY_STAFF_QRS, JSON.stringify(authorizedStaff));
        localStorage.setItem('ps_fitness_staff_cleaned_v1', '1');
    }
} catch (e) {}
let attendanceLogs = loadJSON(KEY_LOGS, initialLogsDB);
let walkinPrices = loadJSON(KEY_PRICES, initialWalkinPrices);
// One-time: remove the Student Pass and Day Pass + Locker options.
try {
    if (!localStorage.getItem('ps_fitness_prices_trim_v1')) {
        walkinPrices = walkinPrices.filter(p => !/^(student pass|day pass)/i.test(String(p.name).trim()) && p.id !== 'P-102' && p.id !== 'P-103');
        localStorage.setItem(KEY_PRICES, JSON.stringify(walkinPrices));
        localStorage.setItem('ps_fitness_prices_trim_v1', '1');
    }
} catch (e) {}
if (walkinPrices.length === 0) walkinPrices = initialWalkinPrices.slice();

// Drinks sold at the gym (price in RM). Quantity starts at 0 - set real stock in Admin Panel > Drinks Inventory.
const initialDrinks = [
    { id: 'D-101', name: 'Gorilla Turbo Zero (Fruit Overload) 250ml', qty: 0, price: 4.00, icon: 'energy' },
    { id: 'D-102', name: 'Gorilla Turbo (Fruit Overload) 250ml', qty: 0, price: 4.00, icon: 'energy' },
    { id: 'D-103', name: 'Gorilla Shredd 325ml', qty: 0, price: 5.00, icon: 'energy' },
    { id: 'D-104', name: 'Gorilla Fuel 325ml', qty: 0, price: 3.00, icon: 'energy' },
    { id: 'D-105', name: 'Gorilla Hurricane (Bold Pomelo) 325ml', qty: 0, price: 5.00, icon: 'fruit' },
    { id: 'D-106', name: '100 Plus Zero Sugar', qty: 0, price: 2.50, icon: 'sport' },
    { id: 'D-107', name: 'Milo', qty: 0, price: 2.00, icon: 'malt' },
    { id: 'D-108', name: 'Revive', qty: 0, price: 2.00, icon: 'bottle' },
    { id: 'D-109', name: 'Red Bull', qty: 0, price: 3.50, icon: 'energy' },
    { id: 'D-110', name: '100 Plus (Bottle)', qty: 0, price: 3.00, icon: 'sport' }
];
let drinks = loadJSON(KEY_DRINKS, initialDrinks);
// One-time update of drinks saved by older versions: add any missing drinks and set the prices above.
try {
    if (!localStorage.getItem('ps_fitness_drinks_prices_v1')) {
        const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
        initialDrinks.forEach(seed => {
            const old = drinks.find(d => norm(d.name) === norm(seed.name));
            if (old) { old.price = seed.price; if (old.qty === 20) old.qty = 0; }   // 20 was the untouched sample stock
            else {
                let id = seed.id;
                if (drinks.some(d => d.id === id)) id = 'D-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
                drinks.push({ ...seed, id });
            }
        });
        drinks.forEach(d => { if (typeof d.price !== 'number') d.price = 0; });
        const seen = new Set();   // repair any duplicate ids
        drinks.forEach(d => { if (seen.has(d.id)) d.id = 'D-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); seen.add(d.id); });
        localStorage.setItem(KEY_DRINKS, JSON.stringify(drinks));
        localStorage.setItem('ps_fitness_drinks_prices_v1', '1');
    }
} catch (e) {}

let selectedPaymentMethodType = 'Cash';
let selectedWalkinPriceObj = walkinPrices[0];
let pendingWalkInCustomer = null;
let activeMemberCheckin = null;
let lastExpiredMemberAttempt = null;
let html5QrScannerInstance = null;
let isCameraActive = false;
let lastScannedStaffCode = '';
let activeLogCategoryFilter = 'all';
let isAdminLoggedIn = false;
let expiryWindowDays = 7;

function saveState() {
    try {
        localStorage.setItem(KEY_MEMBERS, JSON.stringify(members));
        localStorage.setItem(KEY_STAFF_QRS, JSON.stringify(authorizedStaff));
        localStorage.setItem(KEY_LOGS, JSON.stringify(attendanceLogs));
        localStorage.setItem(KEY_PRICES, JSON.stringify(walkinPrices));
        localStorage.setItem(KEY_DRINKS, JSON.stringify(drinks));
    } catch (e) { console.error('Could not save data', e); }
    if (typeof PSDB !== 'undefined') PSDB.queueSave();
}

/* ---------- Database glue (js/db.js) ---------- */
function currentState() { return { members, logs: attendanceLogs, drinks, prices: walkinPrices, staff: authorizedStaff }; }

function applyServerState(d) {
    members = d.members || [];
    attendanceLogs = d.logs || [];
    drinks = d.drinks || [];
    authorizedStaff = d.staff || [];
    walkinPrices = (d.prices && d.prices.length) ? d.prices : initialWalkinPrices.slice();
    try {   // local cache (used only if the database is offline)
        localStorage.setItem(KEY_MEMBERS, JSON.stringify(members));
        localStorage.setItem(KEY_STAFF_QRS, JSON.stringify(authorizedStaff));
        localStorage.setItem(KEY_LOGS, JSON.stringify(attendanceLogs));
        localStorage.setItem(KEY_PRICES, JSON.stringify(walkinPrices));
        localStorage.setItem(KEY_DRINKS, JSON.stringify(drinks));
    } catch (e) {}
    PSDB.setBaseline(currentState());
    clampWalkinCart();
    renderWalkinPriceDropdown();
    renderAdminPriceRatesList();
    renderLiveStream();
    updateDashboardStats();
    renderMembersTable();
    renderLogsTable();
    renderAuthorizedStaffList();
    renderDrinks();
    updateInsideNow();
}

function dbAuthLost() {
    isAdminLoggedIn = false;
    showNotification('Admin session ended', 'Please log in again. The last admin change was not saved.', true);
    PSDB.load().then(applyServerState).catch(() => {});
    if (!$('view-admin').classList.contains('hidden')) switchView('kiosk');
}

const $ = id => document.getElementById(id);

window.addEventListener('DOMContentLoaded', () => {
    saveState();
    renderWalkinPriceDropdown();
    renderAdminPriceRatesList();
    renderLiveStream();
    updateDashboardStats();
    renderMembersTable();
    renderLogsTable();
    renderAuthorizedStaffList();
    setKioskMode('walkin');
    renderDrinks();
    updateInsideNow();
    setInterval(updateInsideNow, 60000);
    setInterval(checkDayRollover, 20000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkDayRollover(); });
    const grid = $('heatmap-grid');
    grid.addEventListener('mousemove', showHeatTip);
    grid.addEventListener('click', showHeatTip);
    grid.addEventListener('mouseleave', hideHeatTip);
    PSDB.init(currentState, applyServerState, dbAuthLost).catch(err => { console.error(err); PSDB.setStatus('error', 'Database error: ' + err.message); });
});

/* ---------- Generic UI helpers ---------- */
function closeModal(id) {
    $(id).classList.add('hidden');
    if (id === 'modal-staff-qr-gateway') stopCameraStaffScanner();
}

let toastTimer = null;
// Counts a dashboard number up to its new value (e.g. "RM 12.50" or "7"). Falls back to instant text.
const statTimers = {};
function animateStat(id, text) {
    const el = $(id);
    const m = text.match(/^(\D*)(\d+(?:\.\d+)?)(.*)$/);
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    cancelAnimationFrame(statTimers[id]);
    if (!m || reduce) { el.innerText = text; return; }
    const prefix = m[1], target = parseFloat(m[2]), suffix = m[3];
    const dec = (m[2].split('.')[1] || '').length;
    const from = parseFloat((el.dataset.val || '0')) || 0;
    el.dataset.val = target;
    const t0 = performance.now(), dur = 700;
    const step = now => {
        const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
        el.innerText = prefix + (from + (target - from) * e).toFixed(dec) + suffix;
        if (k < 1) statTimers[id] = requestAnimationFrame(step); else el.innerText = text;
    };
    statTimers[id] = requestAnimationFrame(step);
}

function showNotification(title, msg, isError = false) {
    const box = $('custom-alert-box');
    box.classList.remove('border-green-500', 'border-red-500');
    box.classList.add(isError ? 'border-red-500' : 'border-green-500');
    $('custom-alert-icon').innerHTML = isError
        ? '<i class="fa-solid fa-circle-exclamation text-red-500"></i>'
        : '<i class="fa-solid fa-circle-check text-green-500"></i>';
    $('custom-alert-title').innerText = title;
    $('custom-alert-msg').innerText = msg;
    box.classList.remove('translate-y-20', 'opacity-0');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => box.classList.add('translate-y-20', 'opacity-0'), 3500);
}

const NAV_ACTIVE = 'flex items-center space-x-2 px-3 sm:px-4 py-2 rounded-lg text-xs font-bold transition-all duration-200 bg-green-500 text-black shadow-md';
const NAV_IDLE = 'flex items-center space-x-2 px-3 sm:px-4 py-2 rounded-lg text-xs font-bold text-gray-400 hover:text-white transition-all duration-200';

function switchView(view) {
    if (view === 'admin' && !isAdminLoggedIn) { promptAdminPassword(); return; }
    ['kiosk', 'hub', 'admin'].forEach(v => {
        $('view-' + v).classList.toggle('hidden', v !== view);
        const btn = $('nav-' + v);
        if (btn) btn.className = v === view ? NAV_ACTIVE : NAV_IDLE;
    });
    if (view === 'admin') {
        updateDashboardStats(); renderMembersTable(); renderLogsTable(); renderAuthorizedStaffList(); renderLiveStream();
        if (typeof renderHubAdminList === 'function') renderHubAdminList();
    }
    if (view === 'hub') showHub();
    updateInsideNow();
}

/* ---------- Admin login ---------- */
function promptAdminPassword() {
    if (isAdminLoggedIn) { switchView('admin'); return; }
    $('admin-pass-input').value = '';
    $('admin-pass-error').classList.add('hidden');
    $('modal-admin-password').classList.remove('hidden');
    setTimeout(() => $('admin-pass-input').focus(), 50);
}

async function handleAdminPasswordSubmit(e) {
    e.preventDefault();
    const pw = $('admin-pass-input').value;
    const errEl = $('admin-pass-error');
    const defaultMsg = 'Wrong password. Try again.';
    let ok = false, usingDefault = false;
    if (PSDB.online) {                                   // real login on the server
        try { const r = await PSDB.login(pw); ok = true; usingDefault = !!r.defaultPassword; }
        catch (err) { errEl.innerText = err.message || defaultMsg; errEl.classList.remove('hidden'); return; }
        try { applyServerState(await PSDB.load()); } catch (err) {}      // admin sees the full data
    } else if (PSDB.dbMode()) {
        errEl.innerText = 'Database is offline. Start MySQL in XAMPP, then try again.'; errEl.classList.remove('hidden'); return;
    } else ok = pw === ADMIN_PASSCODE;                   // local mode (no database installed)
    if (ok) {
        isAdminLoggedIn = true;
        $('admin-pass-input').value = '';
        closeModal('modal-admin-password');
        switchView('admin');
        showNotification(usingDefault ? 'Change the default password' : 'Welcome', usingDefault ? 'Open Admin > Database & Security and set your own password.' : 'Admin panel unlocked.', usingDefault);
    } else {
        errEl.innerText = defaultMsg; errEl.classList.remove('hidden');
    }
}

async function logoutAdmin() {
    isAdminLoggedIn = false;
    if (PSDB.online) { try { await PSDB.logout(); applyServerState(await PSDB.load()); } catch (e) {} }
    switchView('kiosk');
    showNotification('Logged Out', 'Admin panel locked.');
}

/* ---------- Kiosk mode ---------- */
function setKioskMode(mode) {
    const walkin = mode === 'walkin';
    $('form-kiosk-walkin').classList.toggle('hidden', !walkin);
    $('form-kiosk-member').classList.toggle('hidden', walkin);
    $('mode-btn-walkin').className = 'py-3 px-4 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition-all ' +
        (walkin ? 'bg-brand-cyan text-black shadow-lg' : 'text-gray-400 hover:text-white');
    $('mode-btn-member').className = 'py-3 px-4 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition-all ' +
        (!walkin ? 'bg-green-500 text-black shadow-lg' : 'text-gray-400 hover:text-white');
}

/* ---------- Walk-in pricing ---------- */
function renderWalkinPriceDropdown() {
    const select = $('walkin-price-tier-select');
    select.innerHTML = walkinPrices.map(p => `<option value="${esc(p.id)}">${esc(p.name)} - RM ${p.amount.toFixed(2)}</option>`).join('')
        + `<option value="${DRINKS_ONLY.id}">${DRINKS_ONLY.name} (no entry)</option>`;
    if (selectedWalkinPriceObj.id !== DRINKS_ONLY.id && !walkinPrices.some(p => p.id === selectedWalkinPriceObj.id)) selectedWalkinPriceObj = walkinPrices[0];
    select.value = selectedWalkinPriceObj.id;
    updateWalkinPriceSelection();
}

/* ---------- Walk-in drinks (optional add-on) ---------- */
let walkinCart = {};   // drinkId -> quantity
let walkinPrevTier = null;   // entry option to restore if the drinks are removed again
const drinkById = id => drinks.find(d => d.id === id);
function clampWalkinCart() {
    Object.keys(walkinCart).forEach(id => {
        const d = drinkById(id);
        if (!d || d.qty <= 0) delete walkinCart[id];
        else walkinCart[id] = Math.min(walkinCart[id], d.qty);
        if (walkinCart[id] <= 0) delete walkinCart[id];
    });
}
function walkinCartItems() { clampWalkinCart(); return Object.entries(walkinCart).map(([id, q]) => ({ d: drinkById(id), q })); }

function changeWalkinDrink(id, delta) {
    // + / - : normal walk-in (entry + drinks), the category stays as chosen
    const d = drinkById(id); if (!d) return;
    const next = Math.max(0, Math.min(d.qty, (walkinCart[id] || 0) + delta));
    if (next === 0) delete walkinCart[id]; else walkinCart[id] = next;
    renderWalkinDrinks();
}

// Tapping the drink itself: customer already walked in, so switch to "Drinks" (no entry fee) and add one.
function pickDrinkOnly(id) {
    const d = drinkById(id); if (!d || d.qty <= 0) return;
    const sel = $('walkin-price-tier-select');
    if (sel.value !== DRINKS_ONLY.id) {
        walkinPrevTier = sel.value;
        sel.value = DRINKS_ONLY.id;
    }
    walkinCart[id] = Math.min(d.qty, (walkinCart[id] || 0) + 1);
    renderWalkinDrinks();
}

function renderWalkinDrinks() {
    const box = $('walkin-drinks-grid'); if (!box) return;
    clampWalkinCart();
    $('walkin-drinks-wrap').classList.toggle('hidden', drinks.length === 0);
    box.innerHTML = drinks.map(d => {
        const q = walkinCart[d.id] || 0, out = d.qty <= 0, id = esc(d.id);
        return `<div ${out ? '' : `onclick="pickDrinkOnly('${id}')" role="button" tabindex="0" title="Tap to buy this drink only"`} class="flex items-center gap-2.5 p-2.5 rounded-xl border-2 transition ${out ? '' : 'cursor-pointer hover:border-brand-cyan/60 active:scale-[.98]'} ${q ? 'border-brand-cyan bg-brand-cyan/10' : 'border-gray-800 bg-black/40'} ${out ? 'opacity-45' : ''}">
            <div class="w-9 h-9 shrink-0 rounded-lg bg-brand-cyan/10 border border-brand-cyan/30 flex items-center justify-center text-brand-cyan"><i class="fa-solid ${DRINK_ICONS[d.icon] || DRINK_ICONS.bottle}"></i></div>
            <div class="min-w-0 flex-1">
                <p class="text-[11px] font-bold text-white leading-tight">${esc(d.name)}</p>
                <p class="text-[11px] font-mono font-black text-brand-cyan">${rm(priceOf(d))} <span class="text-gray-500 font-sans font-bold">${out ? '&middot; Sold out' : d.qty <= 5 ? '&middot; ' + d.qty + ' left' : ''}</span></p>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
                <button type="button" onclick="event.stopPropagation(); changeWalkinDrink('${id}', -1)" ${q ? '' : 'disabled'} class="w-7 h-7 rounded-lg bg-gray-800 text-white font-black disabled:opacity-30" aria-label="Remove one">&minus;</button>
                <span class="w-5 text-center font-mono font-black text-white text-sm">${q}</span>
                <button type="button" onclick="event.stopPropagation(); changeWalkinDrink('${id}', 1)" ${out || q >= d.qty ? 'disabled' : ''} class="w-7 h-7 rounded-lg bg-brand-cyan text-black font-black disabled:opacity-30" aria-label="Add one">+</button>
            </div>
        </div>`;
    }).join('');
    updateWalkinPriceSelection();
}

function updateWalkinPriceSelection() {
    const selVal = $('walkin-price-tier-select').value;
    const found = selVal === DRINKS_ONLY.id ? DRINKS_ONLY : walkinPrices.find(p => p.id === selVal);
    if (found) selectedWalkinPriceObj = found;
    if (selVal !== DRINKS_ONLY.id) walkinPrevTier = null;   // person chose an entry option themselves
    const items = walkinCartItems();
    const total = selectedWalkinPriceObj.amount + items.reduce((s, i) => s + priceOf(i.d) * i.q, 0);
    const amtStr = rm(total), n = items.reduce((s, i) => s + i.q, 0);
    $('kiosk-walkin-price-badge').innerText = (n || selectedWalkinPriceObj.id === DRINKS_ONLY.id) ? `${amtStr} Total` : `${amtStr} Per Entry`;
    $('pay-cash-label').innerText = `Cash (${amtStr})`;
    $('pay-qr-text').innerText = `QR Payment (${amtStr})`;
    $('qr-modal-amount-display').innerText = amtStr;
    $('walkin-total-box').innerHTML = `<div class="flex justify-between text-xs text-gray-300"><span>${esc(selectedWalkinPriceObj.name)}</span><span class="font-mono font-bold">${rm(selectedWalkinPriceObj.amount)}</span></div>`
        + items.map(i => `<div class="flex justify-between text-xs text-gray-400"><span>${esc(i.d.name)} &times; ${i.q}</span><span class="font-mono">${rm(priceOf(i.d) * i.q)}</span></div>`).join('')
        + `<div class="flex justify-between items-center pt-2 mt-1 border-t border-gray-700"><span class="text-xs font-black text-white uppercase">Total${n ? ` (entry + ${n} drink${n > 1 ? 's' : ''})` : ''}</span><span class="text-lg font-mono font-black text-brand-cyan">${amtStr}</span></div>`;
}

function selectPaymentMethod(type) {
    selectedPaymentMethodType = type;
    const cash = type === 'Cash';
    const on = 'cursor-pointer border-2 border-brand-cyan bg-brand-cyan/10 p-3.5 rounded-xl flex flex-col items-center justify-center text-center transition';
    const off = 'cursor-pointer border-2 border-gray-700 bg-black/40 p-3.5 rounded-xl flex flex-col items-center justify-center text-center transition hover:border-gray-600';
    $('pay-card-cash').className = cash ? on : off;
    $('pay-card-qr').className = cash ? off : on;
    $('pay-qr-text').className = 'text-xs font-black ' + (cash ? 'text-gray-300' : 'text-white');
    $('pay-qr-icon').className = 'fa-solid fa-qrcode text-xl mb-1 ' + (cash ? 'text-gray-400' : 'text-brand-cyan');
    $('qr-payment-modal-box').classList.toggle('hidden', cash);
    $('walkin-submit-text').innerText = cash ? 'PROCEED TO STAFF SCAN' : 'COMPLETE QR CHECK-IN';
}

function renderAdminPriceRatesList() {
    const c = $('admin-price-rates-list');
    c.innerHTML = walkinPrices.map(p => `
        <div class="p-2.5 bg-black/60 border border-gray-800 rounded-xl flex items-center justify-between">
            <div>
                <span class="text-xs font-bold text-white block">${esc(p.name)}</span>
                <span class="text-[11px] font-mono font-bold text-brand-cyan">RM ${p.amount.toFixed(2)}</span>
            </div>
            <div class="flex items-center space-x-1">
                <button onclick="openEditPriceModal('${esc(p.id)}')" class="text-gray-400 hover:text-brand-cyan p-1 transition" title="Edit"><i class="fa-solid fa-pen-to-square text-xs"></i></button>
                <button onclick="deletePriceTier('${esc(p.id)}')" class="text-gray-500 hover:text-red-400 p-1 transition" title="Delete"><i class="fa-solid fa-trash-can text-xs"></i></button>
            </div>
        </div>`).join('');
}

function openAddPriceModal() {
    $('price-edit-id').value = '';
    $('price-input-name').value = '';
    $('price-input-amount').value = '';
    $('modal-price-title').innerText = 'Add Walk-In Price Option';
    $('modal-manage-price').classList.remove('hidden');
}

function openEditPriceModal(id) {
    const p = walkinPrices.find(t => t.id === id);
    if (!p) return;
    $('price-edit-id').value = p.id;
    $('price-input-name').value = p.name;
    $('price-input-amount').value = p.amount;
    $('modal-price-title').innerText = 'Edit Walk-In Price Option';
    $('modal-manage-price').classList.remove('hidden');
}

function handleSavePriceTier(e) {
    e.preventDefault();
    const editId = $('price-edit-id').value;
    const name = $('price-input-name').value.trim();
    const amount = parseFloat($('price-input-amount').value);
    if (!name || isNaN(amount) || amount < 0) return;
    if (editId) {
        const t = walkinPrices.find(p => p.id === editId);
        if (t) { t.name = name; t.amount = amount; }
        showNotification('Price Updated', `Updated ${name} to RM ${amount.toFixed(2)}`);
    } else {
        walkinPrices.push({ id: 'P-' + Date.now(), name, amount });
        showNotification('Price Added', `Added ${name} (RM ${amount.toFixed(2)})`);
    }
    saveState();
    renderWalkinPriceDropdown();
    renderAdminPriceRatesList();
    closeModal('modal-manage-price');
}

function deletePriceTier(id) {
    if (walkinPrices.length <= 1) { showNotification('Cannot Delete', 'You must keep at least one walk-in price option.', true); return; }
    walkinPrices = walkinPrices.filter(p => p.id !== id);
    saveState();
    renderWalkinPriceDropdown();
    renderAdminPriceRatesList();
    showNotification('Price Removed', 'Walk-in price tier deleted.');
}

/* ---------- Logging ---------- */
function addLogEntry(entry) {
    attendanceLogs.unshift({ id: 'LOG-' + Date.now() + Math.floor(Math.random() * 100), timestamp: new Date().toISOString(), ...entry });
    saveState();
    renderLiveStream();
    updateDashboardStats();
    renderLogsTable();
}

/* Gym day: the Live Entrance Ticker and the "Today" heatmap start fresh every day at 11:00 pm (display only; nothing is deleted). */
const DAY_RESET_HOUR = 23;
function gymDayStart(now = new Date()) {
    const d = new Date(now);
    d.setHours(DAY_RESET_HOUR, 0, 0, 0);
    if (now < d) d.setDate(d.getDate() - 1);
    return d;
}
let lastGymDayKey = gymDayStart().getTime();
function checkDayRollover() {
    const k = gymDayStart().getTime();
    if (k !== lastGymDayKey) { lastGymDayKey = k; renderLiveStream(); renderHeatmap(); }
}

function renderLiveStream() {
    const since = gymDayStart().getTime();
    const recent = attendanceLogs.filter(l => new Date(l.timestamp).getTime() >= since).slice(0, 10);
    const html = recent.length === 0
        ? '<p class="text-xs text-gray-500">No entries yet today. (Resets daily at 11:00 pm.)</p>'
        : recent.map(l => {
            const nf = l.type === 'Not Found';
            const mem = l.type === 'Member';
            const expired = (l.statusInfo || '').includes('Expired');
            const color = nf || expired ? 'border-red-500/40 text-red-400' : mem ? 'border-green-500/40 text-green-400' : 'border-brand-cyan/40 text-brand-cyan';
            const icon = nf ? 'fa-user-slash' : mem ? 'fa-id-card' : 'fa-shoe-prints';
            const t = new Date(l.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            return `<div class="ticker-card shrink-0 bg-black/50 border ${color} rounded-xl px-3 py-2">
                <div class="flex items-center gap-2 text-[10px] font-bold uppercase"><i class="fa-solid ${icon}"></i>${esc(l.type)}<span class="ml-auto font-mono text-gray-500">${t}</span></div>
                <div class="text-xs font-bold text-white mt-1 truncate max-w-[160px]">${esc(l.name)}</div>
            </div>`;
        }).join('');
    ['kiosk-live-stream', 'admin-live-stream'].forEach(id => { const el = $(id); if (el) el.innerHTML = html; });
}

/* ---------- Walk-in flow ---------- */
// Takes the chosen drinks out of stock (called once the walk-in is confirmed).
function sellWalkinDrinks(items) {
    items.forEach(i => { const d = drinkById(i.id); if (d) d.qty = Math.max(0, d.qty - i.q); });
    saveState();
    walkinCart = {};
    renderDrinks();
}
const drinksText = items => items.map(i => `${i.name} x${i.q}`).join(', ');

function handleWalkInSubmit(e) {
    e.preventDefault();
    const name = $('walkin-name-input').value.trim();
    if (!name) return;
    const items = walkinCartItems().map(i => ({ id: i.d.id, name: i.d.name, price: priceOf(i.d), q: i.q }));
    const drinksOnly = selectedWalkinPriceObj.id === DRINKS_ONLY.id;
    if (drinksOnly && items.length === 0) { showNotification('Choose a Drink', 'Add at least one drink, or pick an entry option.', true); return; }
    const drinksSum = items.reduce((s, i) => s + i.price * i.q, 0), nDrinks = items.reduce((s, i) => s + i.q, 0);
    const total = selectedWalkinPriceObj.amount + drinksSum;
    const amtStr = rm(total);
    const label = drinksOnly ? `Drinks Only: ${nDrinks} drink${nDrinks > 1 ? 's' : ''}` : nDrinks ? `${selectedWalkinPriceObj.name} + ${nDrinks} drink${nDrinks > 1 ? 's' : ''}` : selectedWalkinPriceObj.name;
    const payInfo = `${selectedPaymentMethodType} ${amtStr} (${label})`;
    const extra = drinksOnly ? ` | Drinks only (entry already paid): ${drinksText(items)}` : nDrinks ? ` | Entry ${rm(selectedWalkinPriceObj.amount)} + Drinks ${rm(drinksSum)}: ${drinksText(items)}` : '';

    if (selectedPaymentMethodType === 'QR') {
        addLogEntry({
            type: drinksOnly ? 'Drinks' : 'Walk-In', name, memberId: '-', statusInfo: drinksOnly ? 'Drinks Only' : 'Walk-In Visitor',
            paymentInfo: payInfo, counterStaff: 'Direct Customer Check-In',
            details: `${amtStr} QR Paid at counter${extra}`
        });
        sellWalkinDrinks(items);
        $('walkin-modal-name').innerText = name;
        $('walkin-modal-pay').innerText = `Payment: ${payInfo}`;
        $('walkin-modal-staff').innerText = 'Authorized: Direct Customer QR Payment';
        $('walkin-modal-drinks').innerText = nDrinks ? 'Drinks: ' + drinksText(items) : '';
        $('modal-walkin-success').classList.remove('hidden');
        $('form-kiosk-walkin').reset();
        selectPaymentMethod('Cash');
        updateWalkinPriceSelection();
    } else {
        pendingWalkInCustomer = { name, paymentMethod: payInfo, amount: total, items, extra, drinksOnly };
        $('gateway-cust-name').innerText = name;
        $('gateway-cust-pay').innerText = payInfo;
        $('staff-qr-error-alert').classList.add('hidden');
        $('scanned-code-status').innerText = 'No badge scanned yet';
        lastScannedStaffCode = '';
        $('modal-staff-qr-gateway').classList.remove('hidden');
        startCameraStaffScanner();
    }
}

/* ---------- Staff QR scanner ---------- */
function setCamButton(active) {
    $('cam-toggle-btn').innerHTML = active
        ? '<i class="fa-solid fa-video-slash text-red-400"></i> <span>Close Camera</span>'
        : '<i class="fa-solid fa-camera text-brand-cyan"></i> <span>Open Camera</span>';
}

function startCameraStaffScanner() {
    if (isCameraActive) return;
    if (typeof Html5Qrcode === 'undefined') {
        showNotification('Scanner Unavailable', 'QR library failed to load. Check your internet connection.', true);
        return;
    }
    $('qr-reader').innerHTML = '';
    html5QrScannerInstance = new Html5Qrcode('qr-reader');
    html5QrScannerInstance.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
            lastScannedStaffCode = decodedText.trim().toUpperCase();
            $('scanned-code-status').innerText = 'Scanned: ' + lastScannedStaffCode;
            executeStaffVerification();
        },
        () => { /* ignore scan misses */ }
    ).then(() => { isCameraActive = true; setCamButton(true); })
     .catch(err => {
        console.error(err);
        isCameraActive = false;
        setCamButton(false);
        const n = (err && err.name) || '';
        const why = n === 'NotAllowedError' || n === 'PermissionDeniedError' ? 'Camera permission is blocked. Click the camera/lock icon in the address bar and choose Allow, then press Open Camera.'
            : n === 'NotFoundError' || n === 'OverconstrainedError' || /no camera|not found|requested device/i.test(String(err)) ? 'No camera was found on this computer.'
            : n === 'NotReadableError' ? 'The camera is being used by another program or tab. Close it and try again.'
            : 'Camera could not be opened (needs https or localhost).';
        $('qr-reader').innerHTML = '<div class="px-4 text-center"><p>' + why + '</p><p class="mt-2 text-brand-cyan font-bold">No camera? Use "Upload Badge Picture" below.</p></div>';
     });
}

function stopCameraStaffScanner() {
    if (html5QrScannerInstance && isCameraActive) {
        html5QrScannerInstance.stop().then(() => html5QrScannerInstance.clear()).catch(() => {});
    }
    isCameraActive = false;
    setCamButton(false);
}

function toggleCameraStaffScanner() {
    if (isCameraActive) stopCameraStaffScanner(); else startCameraStaffScanner();
}

async function executeStaffVerification() {
    if (!pendingWalkInCustomer) return;
    if (!lastScannedStaffCode) { showNotification('Scan Required', 'Please scan a staff QR badge using the camera scanner.', true); return; }

    let staff = null;
    if (PSDB.online) {            // the list of staff codes stays on the server
        try { const r = await PSDB.verifyStaff(lastScannedStaffCode); if (r.ok) staff = { code: r.code, name: r.name }; }
        catch (err) { showNotification('Database Problem', err.message, true); return; }
    } else staff = authorizedStaff.find(s => s.code.toUpperCase() === lastScannedStaffCode) || null;
    if (!staff) { $('staff-qr-error-alert').classList.remove('hidden'); lastScannedStaffCode = ''; return; }

    stopCameraStaffScanner();
    $('modal-staff-qr-gateway').classList.add('hidden');
    const staffInfoStr = `${staff.name} (${staff.code})`;

    $('walkin-modal-name').innerText = pendingWalkInCustomer.name;
    $('walkin-modal-pay').innerText = `Payment: ${pendingWalkInCustomer.paymentMethod}`;
    $('walkin-modal-staff').innerText = `Authorized Staff: ${staffInfoStr}`;
    const sold = pendingWalkInCustomer.items || [];
    $('walkin-modal-drinks').innerText = sold.length ? 'Drinks: ' + drinksText(sold) : '';

    addLogEntry({
        type: pendingWalkInCustomer.drinksOnly ? 'Drinks' : 'Walk-In', name: pendingWalkInCustomer.name, memberId: '-', statusInfo: pendingWalkInCustomer.drinksOnly ? 'Drinks Only' : 'Walk-In Visitor',
        paymentInfo: pendingWalkInCustomer.paymentMethod, counterStaff: staffInfoStr,
        details: `RM ${pendingWalkInCustomer.amount.toFixed(2)} Cash authorized by ${staff.name}${pendingWalkInCustomer.extra || ''}`
    });
    sellWalkinDrinks(sold);

    $('modal-walkin-success').classList.remove('hidden');
    $('form-kiosk-walkin').reset();
    selectPaymentMethod('Cash');
    updateWalkinPriceSelection();
    pendingWalkInCustomer = null;
    lastScannedStaffCode = '';
}

/* ---------- Authorized staff (admin) ---------- */
function renderAuthorizedStaffList() {
    const c = $('authorized-staff-list');
    if (authorizedStaff.length === 0) {
        c.innerHTML = '<p class="text-xs text-gray-500 py-2 text-center border border-gray-800 rounded-xl bg-black/40">No staff QR imported yet.</p>';
        return;
    }
    c.innerHTML = authorizedStaff.map(s => `
        <div class="p-2.5 bg-black/60 border border-gray-800 rounded-xl flex items-center justify-between">
            <div class="flex items-center gap-2.5">
                <div class="w-7 h-7 rounded-lg bg-green-500/15 border border-green-500/30 flex items-center justify-center text-green-400"><i class="fa-solid fa-qrcode text-xs"></i></div>
                <div><span class="text-xs font-bold text-white block">${esc(s.name)}</span><span class="text-[10px] font-mono text-gray-400">${esc(s.code)}</span></div>
            </div>
            <button onclick="removeStaff('${esc(s.code)}')" class="text-gray-500 hover:text-red-400 p-1 transition" title="Remove"><i class="fa-solid fa-trash-can text-xs"></i></button>
        </div>`).join('');
}

function removeStaff(code) {
    authorizedStaff = authorizedStaff.filter(s => s.code !== code);
    saveState();
    renderAuthorizedStaffList();
    showNotification('Staff Removed', `${code} can no longer authorize cash check-ins.`);
}

/* ---------- Reading a QR from a picture (works for plain and branded / logo QR images) ---------- */
function loadImageFromFile(file) {
    return new Promise((res, rej) => {
        const url = URL.createObjectURL(file), img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); res(img); };
        img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Could not open that image file.')); };
        img.src = url;
    });
}
function otsuBinarize(imgData) {      // turns the picture into pure black / white (helps coloured, low-contrast QR designs)
    const d = imgData.data, n = d.length / 4, hist = new Array(256).fill(0), g = new Uint8Array(n);
    for (let i = 0; i < n; i++) { const v = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) | 0; g[i] = v; hist[v]++; }
    let sum = 0; for (let t = 0; t < 256; t++) sum += t * hist[t];
    let sB = 0, wB = 0, best = 0, thr = 127;
    for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = n - wB; if (!wF) break; sB += t * hist[t];
        const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF); if (v > best) { best = v; thr = t; } }
    for (let i = 0; i < n; i++) { const v = g[i] > thr ? 255 : 0; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
    return imgData;
}
async function decodeQrFromFile(file) {
    // 1) the browser's own detector, when it has one
    try {
        if ('BarcodeDetector' in window) {
            const bmp = await createImageBitmap(file);
            const found = await new BarcodeDetector({ formats: ['qr_code'] }).detect(bmp);
            if (found.length && found[0].rawValue) return found[0].rawValue;
        }
    } catch (e) { /* fall through */ }
    // 2) jsQR on several sizes, with a little blur (joins QR designs made of round dots) and extra empty border
    //    (many designed QR images have no quiet zone). Cheap attempts first, thorough ones after.
    if (typeof jsQR !== 'undefined') {
        const img = await loadImageFromFile(file);
        const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height, longest = Math.max(w0, h0);
        const attempt = (target, padRatio, fill, blur, bin) => {
            const scale = Math.min(target, longest) / longest, w = Math.max(60, Math.round(w0 * scale)), h = Math.max(60, Math.round(h0 * scale));
            const px = Math.round(Math.max(w, h) * padRatio), cw = w + px * 2, ch = h + px * 2;
            const c = document.createElement('canvas'); c.width = cw; c.height = ch;
            const x = c.getContext('2d', { willReadFrequently: true });
            if (fill) { x.fillStyle = fill; x.fillRect(0, 0, cw, ch); }
            x.filter = blur ? `blur(${(blur * cw / 400).toFixed(2)}px)` : 'none';
            x.drawImage(img, px, px, w, h);
            x.filter = 'none';
            let d = x.getImageData(0, 0, cw, ch);
            if (bin) d = otsuBinarize(d);
            const r = jsQR(d.data, cw, ch, { inversionAttempts: 'attemptBoth' });
            return r && r.data ? r.data : null;
        };
        const passes = [
            [[900, 0, null, 0, false], [500, 0, null, 0, false], [900, 0.1, '#ffffff', 0, false], [500, 0.1, '#000000', 0, false]],
            [[400, 0, null, 3, false], [260, 0, null, 3, false], [200, 0, null, 2, false], [320, 0, null, 4, false], [520, 0, null, 3, false], [160, 0, null, 3, false]],
            [[900, 0, null, 0, true], [500, 0.1, '#ffffff', 0, true], [400, 0.1, '#ffffff', 3, false], [400, 0.1, '#000000', 3, false], [260, 0.15, '#ffffff', 3, true], [1300, 0, null, 0, false], [300, 0.25, '#ffffff', 2, false]],
        ];
        for (const pass of passes) {
            for (const a of pass) { const r = attempt(...a); if (r) return r; }
            await new Promise(r => setTimeout(r, 0));      // keep the page responsive
        }
    }
    // 3) the scanner library's file reader as a last resort
    try {
        if (typeof Html5Qrcode !== 'undefined') {
            let holder = document.getElementById('qr-file-holder');
            if (!holder) { holder = document.createElement('div'); holder.id = 'qr-file-holder'; holder.style.display = 'none'; document.body.appendChild(holder); }
            const t = await new Html5Qrcode('qr-file-holder').scanFile(file, false);
            if (t) return t;
        }
    } catch (e) { /* not found */ }
    return null;
}

// Name from a file name like  GYM_STAFF(DENESH).png  ->  Denesh
function staffNameFromFile(fileName) {
    const m = String(fileName).replace(/\.[a-z0-9]+$/i, '').match(/staff[^a-z0-9]*([a-z][a-z .'-]*)/i);
    const raw = m ? m[1].trim() : '';
    return raw ? raw.toLowerCase().replace(/(^|[ .'-])([a-z])/g, (x, a, b) => a + b.toUpperCase()) : '';
}

async function handleImportStaffQrImage(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    showNotification('Reading QR...', files.length > 1 ? `Reading ${files.length} pictures, please wait.` : 'Please wait a moment.');
    const added = [], problems = [];
    for (const file of files) {
        let text = null;
        try { text = await decodeQrFromFile(file); } catch (e) { problems.push(`${file.name}: ${e.message}`); continue; }
        if (!text) { problems.push(`${file.name}: no QR found`); continue; }
        const code = text.trim().toUpperCase();
        if (authorizedStaff.some(s => s.code.toUpperCase() === code)) { problems.push(`${file.name}: already added`); continue; }
        let name = staffNameFromFile(file.name);
        if (!name) {
            const guess = code.replace(/^STAFF-/, '').toLowerCase().replace(/^./, c => c.toUpperCase());
            name = (prompt('Enter staff name for this QR code:', /^HTTPS?:/i.test(code) ? '' : guess) || '').trim();
            if (!name) { problems.push(`${file.name}: no name given`); continue; }
        }
        authorizedStaff.push({ code, name });
        added.push(name);
    }
    if (added.length) { saveState(); renderAuthorizedStaffList(); }
    if (added.length) showNotification('Staff Authorized', `${added.join(', ')} added.` + (problems.length ? ' Skipped: ' + problems.join('; ') : ''));
    else showNotification('No Staff Added', problems.join('; ') || 'Nothing to add.', true);
}

// Staff badge from a picture instead of the camera (for PCs without a webcam)
async function handleVerifyStaffFromImage(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    $('scanned-code-status').innerText = 'Reading badge picture...';
    let text = null;
    try { text = await decodeQrFromFile(file); } catch (e) { $('scanned-code-status').innerText = e.message; return; }
    if (!text) { $('scanned-code-status').innerText = 'Could not read a QR from that picture.'; return; }
    lastScannedStaffCode = text.trim().toUpperCase();
    $('scanned-code-status').innerText = 'Scanned: ' + lastScannedStaffCode;
    executeStaffVerification();
}

/* ---------- Member check-in ---------- */
function findMembers(q) {
    q = q.trim().toLowerCase();
    if (!q) return [];
    return members.filter(m => m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q));
}

function liveSearchMember(value) {
    const box = $('member-suggestions');
    const preview = $('member-preview-box');
    activeMemberCheckin = null;
    preview.classList.add('hidden');
    const list = findMembers(value).slice(0, 6);
    if (!value.trim() || list.length === 0) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    box.innerHTML = list.map(m => `
        <button type="button" onclick="selectMemberSuggestion('${esc(m.id)}')" class="w-full text-left px-4 py-2.5 hover:bg-gray-700 flex justify-between items-center text-xs">
            <span class="font-bold text-white">${esc(m.name)}</span><span class="font-mono text-green-400">${esc(m.id)}</span>
        </button>`).join('');
    box.classList.remove('hidden');
}

function selectMemberSuggestion(id) {
    const m = members.find(x => x.id === id);
    if (!m) return;
    activeMemberCheckin = m;
    $('member-search-input').value = m.name;
    $('member-suggestions').classList.add('hidden');

    const days = daysUntil(m.expiryDate);
    const active = days >= 0;
    $('prev-name').innerText = m.name;
    $('prev-id').innerText = 'ID: ' + m.id;
    $('prev-expiry').innerText = m.expiryDate;
    $('prev-days-remaining').innerText = active ? `${days} day(s) left` : `Expired ${Math.abs(days)} day(s) ago`;
    const badge = $('prev-status-badge');
    badge.innerText = active ? 'Active' : 'Expired';
    badge.className = 'px-2.5 py-1 rounded-full text-[10px] font-black uppercase ' +
        (active ? 'bg-green-500/20 text-green-400 border border-green-500/30' : 'bg-red-500/20 text-red-400 border border-red-500/30');
    $('member-preview-box').classList.remove('hidden');
}

function handleMemberCheckIn(e) {
    e.preventDefault();
    const q = $('member-search-input').value.trim();
    if (!q) return;

    let m = activeMemberCheckin;
    if (!m) {
        m = members.find(x => x.id.toLowerCase() === q.toLowerCase() || x.name.toLowerCase() === q.toLowerCase());
        if (!m) {
            const partial = findMembers(q);
            if (partial.length === 1) m = partial[0];
        }
    }

    $('member-suggestions').classList.add('hidden');

    if (!m) {
        addLogEntry({ type: 'Not Found', name: q, memberId: '-', statusInfo: 'Not Found', paymentInfo: '-', counterStaff: '-', details: 'Searched: ' + q });
        $('notfound-modal-query').innerText = q.toUpperCase();
        $('modal-member-notfound').classList.remove('hidden');
        return;
    }

    const days = daysUntil(m.expiryDate);
    if (days >= 0) {
        addLogEntry({ type: 'Member', name: m.name, memberId: m.id, statusInfo: 'Active Member', paymentInfo: '-', counterStaff: '-', details: 'Pass valid till ' + m.expiryDate });
        $('green-modal-name').innerText = m.name.toUpperCase();
        $('green-modal-id').innerText = 'ID: ' + m.id;
        $('green-modal-expiry').innerText = m.expiryDate;
        $('green-modal-days').innerText = `${days} Day(s)`;
        $('modal-member-green').classList.remove('hidden');
    } else {
        lastExpiredMemberAttempt = m;
        addLogEntry({ type: 'Member', name: m.name, memberId: m.id, statusInfo: 'Expired Member', paymentInfo: '-', counterStaff: '-', details: 'Expired on ' + m.expiryDate });
        $('red-modal-name').innerText = m.name.toUpperCase();
        $('red-modal-id').innerText = 'ID: ' + m.id;
        $('red-modal-expiry').innerText = m.expiryDate;
        $('modal-member-red').classList.remove('hidden');
    }
    $('form-kiosk-member').reset();
    $('member-preview-box').classList.add('hidden');
    activeMemberCheckin = null;
}

function renewMemberQuickModal() {
    if (!lastExpiredMemberAttempt) return;
    renewMemberDirect(lastExpiredMemberAttempt.id, true);
    closeModal('modal-member-red');
    lastExpiredMemberAttempt = null;
}

/* ---------- Dashboard ---------- */
function updateDashboardStats() {
    renderExpiryAlerts();
    renderHeatmap();
    updateInsideNow();
    const todayStr = new Date().toDateString();
    const todayLogs = attendanceLogs.filter(l => new Date(l.timestamp).toDateString() === todayStr);
    const walkins = todayLogs.filter(l => l.type === 'Walk-In' || isDrinkLog(l));   // drinks sales count in revenue
    const membersCount = todayLogs.filter(l => l.type === 'Member' && !l.statusInfo.includes('Expired')).length;

    let cash = 0, qr = 0;
    const staffMap = {};
    walkins.forEach(l => {
        const match = (l.paymentInfo || '').match(/RM\s*([\d.]+)/);
        const amount = match ? parseFloat(match[1]) : 7;
        if (l.paymentInfo.startsWith('Cash')) {
            cash += amount;
            const key = l.counterStaff || 'Unassigned Staff';
            staffMap[key] = (staffMap[key] || 0) + amount;
        } else if (l.paymentInfo.startsWith('QR')) {
            qr += amount;
        }
    });

    animateStat('stat-total-today', String(todayLogs.filter(l => l.type !== 'Not Found').length));
    animateStat('stat-members-today', String(membersCount));
    animateStat('stat-walkins-today', String(walkins.length));
    animateStat('stat-revenue-today', String(`RM ${(cash + qr).toFixed(2)}`));
    animateStat('stat-cash-income', String(`RM ${cash.toFixed(2)}`));
    animateStat('stat-qr-income', String(`RM ${qr.toFixed(2)}`));

    const keys = Object.keys(staffMap);
    $('staff-cash-breakdown-list').innerHTML = keys.length === 0
        ? '<div class="col-span-full text-center py-4 text-xs text-gray-500 border border-gray-800 rounded-xl bg-black/40">No cash collections recorded today yet.</div>'
        : keys.map(s => `
            <div class="bg-black/60 border border-brand-cyan/30 p-3.5 rounded-xl flex items-center justify-between">
                <div class="flex items-center gap-2.5">
                    <div class="w-8 h-8 rounded-lg bg-brand-cyan/20 border border-brand-cyan/40 flex items-center justify-center text-brand-cyan font-bold text-xs"><i class="fa-solid fa-user-check"></i></div>
                    <div><h4 class="text-xs font-bold text-white">${esc(s)}</h4><span class="text-[10px] text-gray-400 font-mono">Cash Total Collected</span></div>
                </div>
                <span class="text-sm font-black text-brand-cyan">RM ${staffMap[s].toFixed(2)}</span>
            </div>`).join('');
}

/* ---------- Tables ---------- */
function renderMembersTable() {
    const f = ($('admin-search-input').value || '').toLowerCase();
    const list = members.filter(m => m.name.toLowerCase().includes(f) || m.id.toLowerCase().includes(f));
    $('table-members-body').innerHTML = list.length === 0
        ? '<tr><td colspan="6" class="px-6 py-6 text-center text-gray-500">No members found.</td></tr>'
        : list.map(m => {
            const active = isMemberActive(m.expiryDate);
            return `<tr class="hover:bg-gray-800/40 transition">
                <td class="px-6 py-3.5 font-mono text-green-400 font-bold">${esc(m.id)}</td>
                <td class="px-6 py-3.5 font-extrabold text-white">${esc(m.name)}${m.email ? `<div class="text-[10px] font-semibold text-gray-500">${esc(m.email)}</div>` : ''}</td>
                <td class="px-6 py-3.5 text-gray-300">${esc(m.plan)}</td>
                <td class="px-6 py-3.5 font-mono text-[11px] ${active ? 'text-gray-200' : 'text-red-400 font-bold'}">${esc(m.expiryDate)}</td>
                <td class="px-6 py-3.5"><span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${active ? 'bg-green-500/20 text-green-400 border border-green-500/30' : 'bg-red-500/20 text-red-400 border border-red-500/30'}">${active ? 'Active' : 'Expired'}</span></td>
                <td class="px-6 py-3.5 text-right space-x-2">
                    <button onclick="renewMemberDirect('${esc(m.id)}')" class="px-2.5 py-1 bg-green-500/10 hover:bg-green-500/20 text-green-400 border border-green-500/30 rounded-lg text-[10px] font-bold transition">Renew +1 Mo</button>
                    <button onclick="deleteMember('${esc(m.id)}')" class="text-gray-500 hover:text-red-400 p-1 transition" title="Delete"><i class="fa-solid fa-trash-can text-sm"></i></button>
                </td></tr>`;
        }).join('');
}

function setLogCategoryFilter(cat) {
    activeLogCategoryFilter = cat;
    const on = 'px-2.5 py-1 rounded-lg text-[11px] font-bold bg-green-500 text-black';
    const off = 'px-2.5 py-1 rounded-lg text-[11px] font-bold text-gray-400 hover:text-white bg-gray-800';
    $('filter-log-all').className = cat === 'all' ? on : off;
    $('filter-log-member').className = cat === 'member' ? on : off;
    $('filter-log-walkin').className = cat === 'walkin' ? on : off;
    $('filter-log-drinks').className = cat === 'drinks' ? on : off;
    $('filter-log-notfound').className = cat === 'notfound'
        ? 'px-2.5 py-1 rounded-lg text-[11px] font-bold bg-red-500 text-white'
        : 'px-2.5 py-1 rounded-lg text-[11px] font-bold text-red-400 hover:text-red-300 bg-red-500/10 border border-red-500/20';
    renderLogsTable();
}

function renderLogsTable() {
    const f = ($('admin-search-input').value || '').toLowerCase();
    const list = attendanceLogs.filter(l => {
        const hit = l.name.toLowerCase().includes(f) || (l.memberId || '').toLowerCase().includes(f) ||
            l.type.toLowerCase().includes(f) || (l.counterStaff || '').toLowerCase().includes(f);
        if (!hit) return false;
        if (activeLogCategoryFilter === 'member') return l.type === 'Member';
        if (activeLogCategoryFilter === 'walkin') return l.type === 'Walk-In' && !isDrinkLog(l);
        if (activeLogCategoryFilter === 'drinks') return isDrinkLog(l);
        if (activeLogCategoryFilter === 'notfound') return l.type === 'Not Found';
        return true;
    });

    $('table-logs-body').innerHTML = list.length === 0
        ? '<tr><td colspan="6" class="px-6 py-6 text-center text-gray-500">No logs found.</td></tr>'
        : list.map(log => {
            const isMem = log.type === 'Member', nf = log.type === 'Not Found';
            const expired = (log.statusInfo || '').includes('Expired');
            const d = new Date(log.timestamp);
            const time = d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const badgeCls = nf ? 'bg-red-500 text-white'
                : expired ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                : isMem ? 'bg-green-500/20 text-green-400 border border-green-500/30'
                : 'bg-brand-cyan/20 text-brand-cyan border border-brand-cyan/30';
            return `<tr class="hover:bg-gray-800/40 transition ${nf ? 'bg-red-500/5' : ''}">
                <td class="px-6 py-3.5 font-mono text-gray-400 text-[11px]">${esc(time)}</td>
                <td class="px-6 py-3.5 font-bold ${nf ? 'text-red-400' : 'text-white'}">${esc(log.name)}</td>
                <td class="px-6 py-3.5"><span class="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${nf ? 'bg-red-500/20 text-red-400 border border-red-500/30' : isMem ? 'bg-gray-800 text-gray-200' : 'bg-brand-cyan/20 text-brand-cyan'}">${esc(log.type)}</span></td>
                <td class="px-6 py-3.5"><span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${badgeCls}">${nf ? 'NOT FOUND / UNREGISTERED' : esc(isMem ? log.statusInfo : log.paymentInfo)}</span></td>
                <td class="px-6 py-3.5 text-gray-300 text-[11px]">${log.counterStaff && log.counterStaff !== '-' ? `<span class="font-bold text-brand-cyan">${esc(log.counterStaff)}</span>` : `<span class="${nf ? 'text-red-400/80 font-mono' : ''}">${esc(log.details)}</span>`}</td>
                <td class="px-6 py-3.5 text-right"><button onclick="deleteLog('${esc(log.id)}')" class="text-gray-500 hover:text-red-400 p-1 transition"><i class="fa-solid fa-trash-can text-sm"></i></button></td>
            </tr>`;
        }).join('');
}

function switchAdminSubTab(tab) {
    const m = tab === 'members';
    $('subtab-members').classList.toggle('hidden', !m);
    $('subtab-logs').classList.toggle('hidden', m);
    const on = 'px-4 py-2 rounded-xl text-xs font-bold transition bg-gray-800 text-green-400 border border-gray-700 flex items-center gap-1.5';
    const off = 'px-4 py-2 rounded-xl text-xs font-bold text-gray-400 hover:text-white transition flex items-center gap-1.5';
    $('tab-btn-members').className = m ? on : off;
    $('tab-btn-logs').className = m ? off : on;
}

function filterAdminTables() { renderMembersTable(); renderLogsTable(); }

/* ---------- Member admin actions ---------- */
function renewMemberDirect(id, silent) {
    const m = members.find(x => x.id === id);
    if (!m) return;
    const cur = parseDdMmYyyyToDate(m.expiryDate) || new Date();
    const base = cur < new Date() ? new Date() : cur;   // expired members renew from today
    m.expiryDate = formatDateToDdMmYyyy(addMonths(base, 1));
    saveState();
    renderMembersTable();
    updateDashboardStats();
    showNotification('Member Renewed', `${m.name} renewed until ${m.expiryDate}`);
}

function deleteMember(id) {
    const m = members.find(x => x.id === id);
    if (!m || !confirm(`Delete member ${m.name} (${m.id})?`)) return;
    members = members.filter(x => x.id !== id);
    saveState();
    renderMembersTable();
    updateDashboardStats();
    showNotification('Deleted', 'Member removed from database.');
}

function deleteLog(id) {
    attendanceLogs = attendanceLogs.filter(l => l.id !== id);
    saveState();
    renderLogsTable();
    renderLiveStream();
    updateDashboardStats();
    showNotification('Log Deleted', 'Entrance log removed.');
}

/* ---------- Add member modal ---------- */
function openAddMemberModal() {
    $('admin-mem-name').value = '';
    $('admin-mem-email').value = '';
    $('admin-mem-phone').value = '';
    $('admin-mem-start-text').value = formatDateToDdMmYyyy(new Date());
    $('admin-mem-plan').value = '1 Month Membership';
    recalculateExpiryFromInputs();
    $('modal-add-member').classList.remove('hidden');
}

function formatDdMmYyyyInput(input) {
    let v = input.value.replace(/\D/g, '').slice(0, 8);
    if (v.length > 4) v = v.slice(0, 2) + '/' + v.slice(2, 4) + '/' + v.slice(4);
    else if (v.length > 2) v = v.slice(0, 2) + '/' + v.slice(2);
    input.value = v;
    recalculateExpiryFromInputs();
}

function triggerDatePicker() {
    const p = $('hidden-native-datepicker');
    if (p.showPicker) { try { p.showPicker(); return; } catch (e) { /* fall through */ } }
    p.focus(); p.click();
}

function syncNativePickerToText(el) {
    if (!el.value) return;
    const [y, m, d] = el.value.split('-');
    $('admin-mem-start-text').value = `${d}/${m}/${y}`;
    recalculateExpiryFromInputs();
}

function recalculateExpiryFromInputs() {
    const start = parseDdMmYyyyToDate($('admin-mem-start-text').value);
    const months = PLAN_MONTHS[$('admin-mem-plan').value] || 1;
    $('admin-mem-expiry-display').value = start ? formatDateToDdMmYyyy(addMonths(start, months)) : '';
}

function handleSaveMemberForm(e) {
    e.preventDefault();
    const name = $('admin-mem-name').value.trim();
    const plan = $('admin-mem-plan').value;
    const expiryDate = $('admin-mem-expiry-display').value;
    const email = $('admin-mem-email').value.trim(), phone = $('admin-mem-phone').value.trim();
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { showNotification('Invalid Email', 'Please check the email address.', true); return; }
    if (!name) return;
    if (!expiryDate) { showNotification('Invalid Date', 'Please provide a valid start date (DD/MM/YYYY).', true); return; }

    let id;
    do { id = 'M' + Math.floor(1000 + Math.random() * 9000); } while (members.some(m => m.id === id));
    members.push({ id, name, plan, expiryDate, ...(email ? { email } : {}), ...(phone ? { phone } : {}) });
    saveState();
    renderMembersTable();
    updateDashboardStats();
    closeModal('modal-add-member');
    showNotification('Member Saved', `Member ${name} registered! ID: ${id}`);
}

/* ---------- Excel export ---------- */
function exportToExcel() {
    if (attendanceLogs.length === 0) { showNotification('No Data', 'There are no attendance logs to export.', true); return; }
    if (typeof XLSX === 'undefined') { showNotification('Library Missing', 'SheetJS failed to load. Check internet connection.', true); return; }

    const rows = attendanceLogs.map(log => {
        const d = new Date(log.timestamp);
        let planType = 'Walk-In Pass', expiry = '-';
        if (log.type === 'Member') {
            const m = members.find(x => x.id === log.memberId);
            planType = m ? m.plan : 'Gym Pass';
            expiry = m ? m.expiryDate : '-';
        } else if (log.type === 'Not Found') planType = 'Unregistered Visitor';
        return {
            'Date & Time': d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            'Visitor Name / ID': log.name + (log.memberId && log.memberId !== '-' ? ` (${log.memberId})` : ''),
            'Category / Type': log.type,
            'Payment Method': log.paymentInfo,
            'Collected By / Verified Staff': log.counterStaff,
            'Email': (log.type === 'Member' && (members.find(x => x.id === log.memberId) || {}).email) || '',
            'Plan / Membership Type': planType,
            'Membership Expiry Date': expiry,
            'Attendance Status': log.statusInfo
        };
    });

    try {
        const ws = XLSX.utils.json_to_sheet(rows);
        ws['!cols'] = [22, 28, 16, 34, 28, 22, 12, 26, 22, 20].map(w => ({ wch: w }));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Attendance & Revenue Audit');
        const filename = `PS_FITNESS_Attendance_Report_${new Date().toISOString().slice(0, 10)}.xlsx`;
        XLSX.writeFile(wb, filename);
        showNotification('Excel Exported', `Report downloaded as ${filename}`);
    } catch (err) {
        console.error(err);
        showNotification('Export Error', 'Failed to generate Excel file.', true);
    }
}


/* ==========================================================
   INSIDE NOW (header counter)
   A visitor counts as "inside" for INSIDE_WINDOW_MIN after check-in.
   ========================================================== */
const INSIDE_WINDOW_MIN = 120;

function isCountedVisit(l) {
    return (l.type === 'Walk-In' && !isDrinkLog(l)) || (l.type === 'Member' && !(l.statusInfo || '').includes('Expired'));
}

function updateInsideNow() {
    const el = $('inside-now-count');
    if (!el) return;
    const cutoff = Date.now() - INSIDE_WINDOW_MIN * 60000;
    const seen = new Set();
    attendanceLogs.forEach(l => {
        if (isCountedVisit(l) && !l.checkoutTime && new Date(l.timestamp).getTime() >= cutoff) {
            seen.add(l.type === 'Member' ? l.memberId : l.id);
        }
    });
    el.innerText = seen.size;
}

/* ==========================================================
   ADMIN: QUICK EXPIRY ALERTS
   ========================================================== */
function setExpiryWindow(n) { expiryWindowDays = n; renderExpiryAlerts(); }

function renderExpiryAlerts() {
    const box = $('expiry-alerts-list');
    if (!box) return;
    [3, 7, 14].forEach(n => {
        $('exp-btn-' + n).className = n === expiryWindowDays
            ? 'px-2.5 py-1 rounded-md text-[11px] font-black bg-amber-500 text-black'
            : 'px-2.5 py-1 rounded-md text-[11px] font-black bg-gray-800 text-gray-400 hover:text-white';
    });
    const list = members
        .map(m => ({ m, days: daysUntil(m.expiryDate) }))
        .filter(x => x.days >= 0 && x.days <= expiryWindowDays)
        .sort((a, b) => a.days - b.days);

    if (list.length === 0) {
        box.innerHTML = `<div class="text-center py-6 text-xs text-gray-500 border border-gray-800 rounded-xl bg-black/40">
            <i class="fa-solid fa-circle-check text-green-500 text-lg mb-1 block"></i>No memberships expiring in the next ${expiryWindowDays} days.</div>`;
        return;
    }
    box.innerHTML = list.map(({ m, days }) => {
        const today = days === 0;
        const label = today ? 'Today' : days === 1 ? 'Tomorrow' : `${days} days`;
        const badge = today ? 'bg-red-500/20 text-red-400 border-red-500/40' : 'bg-amber-500/20 text-amber-400 border-amber-500/40';
        return `<div class="bg-black/60 border ${today ? 'border-red-500/40' : 'border-amber-500/30'} rounded-xl p-3.5 flex items-center justify-between gap-3">
            <div class="min-w-0">
                <p class="text-sm font-black text-white truncate">${esc(m.name)} <span class="text-[10px] font-mono font-normal text-gray-400">(${esc(m.id)})</span></p>
                <p class="text-xs text-gray-400 mt-0.5">Expires: ${esc(m.expiryDate)}</p>
            </div>
            <div class="flex flex-col items-end gap-1.5 shrink-0">
                <span class="px-2.5 py-1 rounded-lg text-[11px] font-black border ${badge}">${label}</span>
                <button onclick="renewMemberDirect('${esc(m.id)}')" class="text-[10px] font-bold text-green-400 hover:text-green-300">Renew +1 Mo</button>
            </div>
        </div>`;
    }).join('');
}

/* ==========================================================
   ADMIN: PEAK HOURS HEATMAP
   ========================================================== */
const HM_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
// Opening hours: Mon-Sat 09:00-22:30, Sunday 09:00-19:00.
const HM_START = 9, HM_END = 22;
const OPEN_HOURS = { weekday: [9, 22.5], sunday: [9, 19] };   // [open, close] in hours
let heatmapRange = 'today';   // today | week | all
function setHeatmapRange(r) { heatmapRange = r; renderHeatmap(); }
function hmClosed(dayIdx, hour) {
    const [o, c] = dayIdx === 6 ? OPEN_HOURS.sunday : OPEN_HOURS.weekday;
    return hour + 1 <= o || hour >= c;   // the whole hour is outside opening time
}

function renderHeatmap() {
    const grid = $('heatmap-grid');
    if (!grid) return;
    const cols = HM_END - HM_START + 1;
    const counts = Array.from({ length: 7 }, () => Array(cols).fill(0));
    let since = 0;
    if (heatmapRange === 'today') since = gymDayStart().getTime();
    else if (heatmapRange === 'week') { const m = new Date(); m.setHours(0, 0, 0, 0); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); since = m.getTime(); }
    attendanceLogs.forEach(l => {
        if (!isCountedVisit(l)) return;
        const d = new Date(l.timestamp), h = d.getHours();
        if (d.getTime() < since || h < HM_START || h > HM_END) return;
        counts[(d.getDay() + 6) % 7][h - HM_START]++;
    });
    ['today', 'week', 'all'].forEach(r => {
        const b = $('hm-range-' + r);
        if (b) b.className = 'px-3 py-1.5 rounded-md text-[11px] font-black ' + (heatmapRange === r ? 'bg-green-500 text-black' : 'text-gray-400 hover:text-white');
    });
    const max = Math.max(4, ...counts.flat());   // floor of 4 keeps a single visit from looking like a "peak"
    const style = `display:grid;grid-template-columns:36px repeat(${cols},minmax(28px,1fr));gap:6px;align-items:center;`;

    let html = `<div style="${style}"><span class="text-[11px] font-mono text-gray-500">Day</span>`;
    for (let h = HM_START; h <= HM_END; h++) html += `<span class="text-[11px] font-mono text-gray-500 text-center">${pad2(h)}</span>`;
    html += '</div>';

    HM_DAYS.forEach((day, di) => {
        html += `<div style="${style}margin-top:6px"><span class="text-[11px] font-mono text-gray-500">${day}</span>`;
        counts[di].forEach((c, ci) => {
            const hr = HM_START + ci;
            if (c === 0 && hmClosed(di, hr)) { html += `<div class="hm-cell hm-closed" data-tip="${day} ${pad2(hr)}:00 &middot; Closed"></div>`; return; }
            const lvl = c === 0 ? 0 : Math.ceil(c / max * 4);
            const tip = `${day} ${pad2(hr)}:00 &middot; ${c} check-in${c === 1 ? '' : 's'}`;
            html += `<div class="hm-cell hm-${lvl}" data-tip="${tip}">${c > 0 ? c : ''}</div>`;
        });
        html += '</div>';
    });
    grid.innerHTML = html;
}

function showHeatTip(e) {
    const cell = e.target.closest('.hm-cell');
    const tip = $('heatmap-tooltip');
    if (!cell) { tip.classList.add('hidden'); return; }
    tip.innerHTML = cell.dataset.tip;
    tip.style.left = (e.clientX + 12) + 'px';
    tip.style.top = (e.clientY + 14) + 'px';
    tip.classList.remove('hidden');
}
function hideHeatTip() { $('heatmap-tooltip').classList.add('hidden'); }

/* ==========================================================
   DRINKS (kiosk = read-only, admin = full control)
   ========================================================== */
const DRINK_ICONS = { bottle: 'fa-bottle-water', energy: 'fa-bolt', glass: 'fa-glass-water', malt: 'fa-mug-hot', fruit: 'fa-lemon', sport: 'fa-droplet' };
const priceOf = d => Number(d.price) || 0;
const rm = n => 'RM ' + Number(n).toFixed(2);

function stockInfo(q) {
    if (q <= 0) return { label: 'Sold out', cls: 'bg-red-500/20 text-red-400 border-red-500/40' };
    if (q <= 5) return { label: `Low &middot; ${q} left`, cls: 'bg-amber-500/20 text-amber-400 border-amber-500/40' };
    return { label: `${q} in stock`, cls: 'bg-green-500/15 text-green-400 border-green-500/30' };
}

function renderDrinks() {
    const kiosk = $('kiosk-drinks-grid'), admin = $('admin-drinks-grid');
    if (kiosk) {
        kiosk.innerHTML = drinks.length === 0
            ? '<p class="col-span-full text-xs text-gray-500 text-center py-3">No drinks listed right now.</p>'
            : drinks.map(d => {
                const s = stockInfo(d.qty);
                return `<div class="flex items-center gap-3 px-3 py-2.5 bg-black/50 border border-gray-800 rounded-xl ${d.qty <= 0 ? 'opacity-60' : ''}">
                    <div class="w-9 h-9 shrink-0 rounded-lg bg-brand-cyan/10 border border-brand-cyan/30 flex items-center justify-center text-brand-cyan"><i class="fa-solid ${DRINK_ICONS[d.icon] || DRINK_ICONS.bottle}"></i></div>
                    <div class="min-w-0 flex-1">
                        <p class="text-xs font-bold text-white leading-snug">${esc(d.name)}</p>
                        <div class="mt-1 flex items-center gap-2 flex-wrap"><span class="text-[11px] font-black text-brand-cyan font-mono">${rm(priceOf(d))}</span><span class="inline-block px-2 py-0.5 rounded-md text-[10px] font-black border ${s.cls}">${s.label}</span></div>
                    </div>
                </div>`;
            }).join('');
    }
    if (admin) {
        admin.innerHTML = drinks.length === 0
            ? '<p class="col-span-full text-xs text-gray-500 text-center py-4 border border-gray-800 rounded-xl bg-black/40">No drinks yet. Click "Add Drink".</p>'
            : drinks.map(d => {
                const s = stockInfo(d.qty);
                return `<div class="p-3.5 bg-black/60 border border-gray-800 rounded-xl">
                    <div class="flex items-start gap-3">
                        <div class="w-9 h-9 shrink-0 rounded-lg bg-brand-cyan/10 border border-brand-cyan/30 flex items-center justify-center text-brand-cyan"><i class="fa-solid ${DRINK_ICONS[d.icon] || DRINK_ICONS.bottle}"></i></div>
                        <div class="flex-1 min-w-0"><p class="text-xs font-bold text-white leading-snug">${esc(d.name)}</p><p class="text-[11px] font-black text-brand-cyan font-mono mt-0.5">${rm(priceOf(d))}</p></div>
                        <div class="flex gap-1 shrink-0">
                            <button onclick="openEditDrinkModal('${esc(d.id)}')" class="text-gray-400 hover:text-brand-cyan p-1" title="Edit"><i class="fa-solid fa-pen-to-square text-xs"></i></button>
                            <button onclick="deleteDrink('${esc(d.id)}')" class="text-gray-500 hover:text-red-400 p-1" title="Delete"><i class="fa-solid fa-trash-can text-xs"></i></button>
                        </div>
                    </div>
                    <div class="mt-3 flex items-center justify-between">
                        <span class="px-2 py-0.5 rounded-md text-[10px] font-black border ${s.cls}">${s.label}</span>
                        <div class="flex items-center gap-2">
                            <button onclick="adjustDrinkQty('${esc(d.id)}', -1)" class="w-7 h-7 rounded-lg bg-gray-800 hover:bg-gray-700 text-white font-black" title="Decrease">&minus;</button>
                            <span class="w-8 text-center font-mono font-black text-white">${d.qty}</span>
                            <button onclick="adjustDrinkQty('${esc(d.id)}', 1)" class="w-7 h-7 rounded-lg bg-gray-800 hover:bg-gray-700 text-white font-black" title="Increase">+</button>
                        </div>
                    </div>
                </div>`;
            }).join('');
    }
    if (typeof renderWalkinDrinks === 'function') renderWalkinDrinks();
}

// Icon picker: tiles that show the icon itself (no words).
function setDrinkIcon(key) {
    $('drink-input-icon').value = key;
    document.querySelectorAll('#drink-icon-picker button').forEach(b => {
        const on = b.dataset.icon === key;
        b.className = 'w-11 h-11 rounded-xl border-2 flex items-center justify-center text-lg transition ' + (on ? 'border-brand-cyan bg-brand-cyan/15 text-brand-cyan scale-105' : 'border-gray-700 bg-black/40 text-gray-400 hover:text-white hover:border-gray-500');
        b.setAttribute('aria-pressed', on);
    });
}

function openAddDrinkModal() {
    if (!isAdminLoggedIn) return;
    $('drink-edit-id').value = '';
    $('drink-input-name').value = '';
    $('drink-input-qty').value = '';
    $('drink-input-price').value = '';
    setDrinkIcon('bottle');
    $('modal-drink-title').innerHTML = '<i class="fa-solid fa-bottle-water text-brand-cyan"></i> Add Drink';
    $('modal-manage-drink').classList.remove('hidden');
}

function openEditDrinkModal(id) {
    if (!isAdminLoggedIn) return;
    const d = drinks.find(x => x.id === id);
    if (!d) return;
    $('drink-edit-id').value = d.id;
    $('drink-input-name').value = d.name;
    $('drink-input-qty').value = d.qty;
    $('drink-input-price').value = priceOf(d).toFixed(2);
    setDrinkIcon(DRINK_ICONS[d.icon] ? d.icon : 'bottle');
    $('modal-drink-title').innerHTML = '<i class="fa-solid fa-pen-to-square text-brand-cyan"></i> Edit Drink';
    $('modal-manage-drink').classList.remove('hidden');
}

function handleSaveDrink(e) {
    e.preventDefault();
    if (!isAdminLoggedIn) return;
    const id = $('drink-edit-id').value;
    const name = $('drink-input-name').value.trim();
    const qty = Math.max(0, Math.floor(Number($('drink-input-qty').value)));
    const icon = $('drink-input-icon').value;
    const price = Math.round(parseFloat($('drink-input-price').value) * 100) / 100;
    if (!name || isNaN(qty)) return;
    if (isNaN(price) || price < 0) { showNotification('Check price', 'Enter the price in RM (0 or more).', true); return; }
    if (id) {
        const d = drinks.find(x => x.id === id);
        if (d) { d.name = name; d.qty = qty; d.icon = icon; d.price = price; }
        showNotification('Drink Updated', `${name}: ${qty} in stock.`);
    } else {
        drinks.push({ id: 'D-' + Date.now(), name, qty, price, icon });
        showNotification('Drink Added', `${name} added (${qty}).`);
    }
    saveState();
    renderDrinks();
    closeModal('modal-manage-drink');
}

function adjustDrinkQty(id, delta) {
    if (!isAdminLoggedIn) return;
    const d = drinks.find(x => x.id === id);
    if (!d) return;
    d.qty = Math.max(0, d.qty + delta);
    saveState();
    renderDrinks();
}

function deleteDrink(id) {
    if (!isAdminLoggedIn) return;
    const d = drinks.find(x => x.id === id);
    if (!d || !confirm(`Delete "${d.name}" from the drinks list?`)) return;
    drinks = drinks.filter(x => x.id !== id);
    saveState();
    renderDrinks();
    showNotification('Drink Deleted', `${d.name} removed.`);
}


/* ==========================================================
   DATABASE & SECURITY card (admin)
   ========================================================== */
function renderEverything() {
    clampWalkinCart();
    renderWalkinPriceDropdown(); renderAdminPriceRatesList(); renderLiveStream(); updateDashboardStats();
    renderMembersTable(); renderLogsTable(); renderAuthorizedStaffList(); renderDrinks(); updateInsideNow();
}

window.addEventListener('psdb-status', ev => {
    const el = $('db-card-status'); if (!el) return;
    const k = ev.detail.kind;
    el.innerText = k === 'ok' ? 'Connected' : k === 'saving' ? 'Saving' : k === 'offline' ? 'Offline' : k === 'error' ? 'Problem' : 'Local mode';
    el.className = 'text-[10px] font-black uppercase px-2 py-0.5 rounded-full ' +
        (k === 'ok' ? 'bg-green-500/20 text-green-400' : k === 'saving' ? 'bg-cyan-500/20 text-cyan-300' : k === 'local' ? 'bg-gray-800 text-gray-400' : 'bg-amber-500/20 text-amber-300');
});

async function changeAdminPassword(e) {
    e.preventDefault();
    if (!isAdminLoggedIn) return;
    if (!PSDB.online) { showNotification('Database Offline', 'Passwords are stored in the database. Start XAMPP first.', true); return; }
    try {
        await PSDB.changePassword($('pw-old').value, $('pw-new').value);
        $('pw-old').value = ''; $('pw-new').value = '';
        showNotification('Password Changed', 'Use the new password next time you open the Admin Panel.');
    } catch (err) { showNotification('Password Not Changed', err.message, true); }
}

function restoreBackupFile(ev) {
    const file = ev.target.files && ev.target.files[0]; ev.target.value = '';
    if (!file || !isAdminLoggedIn) return;
    const reader = new FileReader();
    reader.onload = () => {
        let d;
        try { d = JSON.parse(reader.result); } catch (err) { showNotification('Invalid File', 'This is not a PS FITNESS ZONE backup (.json).', true); return; }
        if (!d || d.app !== 'ps-fitness-zone' || !Array.isArray(d.members) || !Array.isArray(d.logs)) { showNotification('Invalid File', 'This is not a PS FITNESS ZONE backup (.json).', true); return; }
        if (!confirm(`Restore this backup?\n\nIt will REPLACE the current data with:\n${d.members.length} members, ${d.logs.length} logs, ${(d.drinks || []).length} drinks.`)) return;
        members = d.members; attendanceLogs = d.logs;
        drinks = Array.isArray(d.drinks) ? d.drinks : drinks; walkinPrices = Array.isArray(d.prices) && d.prices.length ? d.prices : walkinPrices;
        authorizedStaff = Array.isArray(d.staff) ? d.staff : authorizedStaff;
        saveState(); renderEverything();
        showNotification('Backup Restored', 'The database now matches the backup file.');
    };
    reader.readAsText(file);
}

function importLegacyBrowserData() {
    if (!isAdminLoggedIn) return;
    if (!PSDB.online) { showNotification('Database Offline', 'Start XAMPP and reload the page first.', true); return; }
    const read = k => { try { const v = JSON.parse(localStorage.getItem('ps_legacy_' + k)); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
    const add = (target, list, key) => { let n = 0; list.forEach(it => { if (it && it[key] && !target.some(x => x[key] === it[key])) { target.push(it); n++; } }); return n; };
    const m = add(members, read('members'), 'id'), l = add(attendanceLogs, read('logs'), 'id'), st = add(authorizedStaff, read('staff_qrs'), 'code');
    if (!m && !l && !st) { showNotification('Nothing to Import', 'No old browser-only data was found (or it was already imported).', true); return; }
    attendanceLogs.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    saveState(); renderEverything();
    showNotification('Imported', `${m} members, ${l} logs and ${st} staff badges copied to the database.`);
}
