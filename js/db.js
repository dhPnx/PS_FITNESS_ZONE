/* ==========================================================
   PS FITNESS ZONE - database connection (XAMPP / MySQL via the PHP files in /api)
   - Sends only what changed to the server (api/sync.php) and checks every 10 s for changes made on other devices.
   - If the PHP server is not found (file:// or no XAMPP) the app keeps working in local mode (browser storage only).
   ========================================================== */
const PSDB = (() => {
    const KEYS = { members: 'id', logs: 'id', drinks: 'id', prices: 'id', staff: 'code' };
    const LISTS = ['drinks', 'prices', 'staff'];          // order matters -> stored as _pos
    const FLAG = 'ps_db_mode';
    const S = { online: false, snap: null, version: 0, pushing: false, again: false, dirty: false, timer: null, poll: null,
                getState: null, applyState: null, onAuthLost: null, status: 'local', msg: '' };

    const dbMode = () => { try { return localStorage.getItem(FLAG) === '1'; } catch (e) { return false; } };

    async function api(path, body) {
        let res;
        try {
            res = await fetch('api/' + path, body === undefined ? { credentials: 'same-origin', cache: 'no-store' }
                : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-PS-Client': '1' }, body: JSON.stringify(body) });
        } catch (e) { const err = new Error('Cannot reach the database server.'); err.net = true; throw err; }
        let data = null;
        try { data = await res.json(); } catch (e) { const err = new Error('The PHP database server was not found (is XAMPP running?).'); err.net = true; err.status = res.status; throw err; }
        if (!res.ok || data.ok === false) { const err = new Error(data.error || 'Server error'); err.status = res.status; throw err; }
        return data;
    }

    /* ---------- status pill ---------- */
    function pill() {
        let el = document.getElementById('db-status');
        if (!el) {
            el = document.createElement('div'); el.id = 'db-status';
            el.className = 'fixed bottom-3 left-3 z-40 px-3 py-1.5 rounded-full text-[11px] font-bold border backdrop-blur pointer-events-none';
            document.body.appendChild(el);
        }
        return el;
    }
    function setStatus(kind, msg) {
        S.status = kind; S.msg = msg || '';
        const el = pill();
        const map = {
            ok: ['border-green-500/40 bg-green-500/10 text-green-400', '● Database connected'],
            saving: ['border-cyan-500/40 bg-cyan-500/10 text-cyan-300', '● Saving...'],
            error: ['border-amber-500/50 bg-amber-500/15 text-amber-300', '⚠ ' + (msg || 'Not saved - retrying')],
            offline: ['border-red-500/50 bg-red-500/15 text-red-300', '⚠ Database offline - start XAMPP (changes are kept on this device)'],
            local: ['border-gray-600 bg-gray-800/80 text-gray-400', '● Local mode (no database found)']
        };
        const m = map[kind] || map.local;
        el.className = 'fixed bottom-3 left-3 z-40 px-3 py-1.5 rounded-full text-[11px] font-bold border backdrop-blur pointer-events-none ' + m[0];
        el.innerText = m[1];
        window.dispatchEvent(new CustomEvent('psdb-status', { detail: { kind, msg } }));
    }

    /* ---------- snapshot + diff ---------- */
    const prep = (coll, arr) => (LISTS.includes(coll) ? arr.map((x, i) => ({ ...x, _pos: i })) : arr.map(x => ({ ...x })));
    const stable = o => JSON.stringify(o, Object.keys(o).sort());
    function makeSnap(cur) {
        const snap = {};
        for (const c in KEYS) { const m = new Map(); prep(c, cur[c] || []).forEach(it => m.set(String(it[KEYS[c]]), stable(it))); snap[c] = m; }
        return snap;
    }
    function diff(cur) {
        const ch = {}; let n = 0;
        for (const c in KEYS) {
            const k = KEYS[c], old = (S.snap && S.snap[c]) || new Map(), up = [], del = [], seen = new Set();
            prep(c, cur[c] || []).forEach(it => { const id = String(it[k]); seen.add(id); if (old.get(id) !== stable(it)) up.push(it); });
            old.forEach((_, id) => { if (!seen.has(id)) del.push(id); });
            if (up.length || del.length) { ch[c] = { upsert: up, delete: del }; n += up.length + del.length; }
        }
        return { ch, n };
    }
    const setBaseline = cur => { S.snap = makeSnap(cur); S.dirty = false; };

    /* ---------- saving ---------- */
    function queueSave() {
        if (!S.snap) return;
        clearTimeout(S.timer);
        S.timer = setTimeout(flush, 150);
    }
    async function flush() {
        if (!S.snap || !S.getState) return;
        if (S.pushing) { S.again = true; return; }
        const cur = S.getState(), { ch, n } = diff(cur);
        if (!n) { S.dirty = false; return; }
        const next = makeSnap(cur);
        S.pushing = true; S.dirty = true;
        if (S.online) setStatus('saving');
        try {
            const r = await api('sync.php', { changes: ch });
            S.snap = next; S.version = r.version; S.dirty = false;
            if (S.online) setStatus('ok');
        } catch (e) {
            if (e.status === 401 && S.onAuthLost) { S.onAuthLost(); S.snap = next; S.dirty = false; }   // login expired: those admin changes are dropped
            else if (e.net) { S.online = false; setStatus('offline'); }
            else setStatus('error', e.message);
        } finally {
            S.pushing = false;
            if (S.again) { S.again = false; flush(); }
        }
    }

    /* ---------- loading / polling ---------- */
    async function load() { const d = await api('state.php'); S.version = d.version; return d; }
    async function tick() {
        try {
            const p = await api('ping.php');
            if (!S.online) {                                   // connection came back
                if (S.dirty) await flush();                    // upload what was done while offline
                S.applyState(await load()); S.online = true; setStatus('ok'); return;
            }
            if (S.dirty) { await flush(); return; }
            if (p.version !== S.version && !S.pushing) S.applyState(await load());
        } catch (e) {
            if (S.online || S.status !== 'local') { S.online = false; setStatus('offline'); }
        }
    }

    async function init(getState, applyState, onAuthLost) {
        S.getState = getState; S.applyState = applyState; S.onAuthLost = onAuthLost;
        try {
            await api('ping.php');
        } catch (e) {
            if (dbMode()) {                                    // used with a database before: keep trying
                setBaseline(getState()); setStatus('offline'); S.poll = setInterval(tick, 10000);
            } else setStatus('local');
            return false;
        }
        try { await api('auth.php', { action: 'logout' }); } catch (e) {}      // every page load starts locked
        const d = await load();
        try {                                                   // keep the old browser-only data once, so it can be imported
            if (!dbMode()) ['members', 'logs', 'staff_qrs', 'prices', 'drinks'].forEach(n => {
                const v = localStorage.getItem('ps_fitness_' + n + '_v6'); if (v) localStorage.setItem('ps_legacy_' + n, v);
            });
            localStorage.setItem(FLAG, '1');
        } catch (e) {}
        S.online = true;
        applyState(d);
        setStatus('ok');
        S.poll = setInterval(tick, 10000);
        return true;
    }

    return {
        init, queueSave, flush, load, api, setBaseline, setStatus, dbMode,
        get online() { return S.online; },
        login: pw => api('auth.php', { action: 'login', password: pw }),
        logout: () => api('auth.php', { action: 'logout' }),
        changePassword: (o, n) => api('auth.php', { action: 'change_password', oldPassword: o, newPassword: n }),
        verifyStaff: code => api('verify_staff.php', { code })
    };
})();
