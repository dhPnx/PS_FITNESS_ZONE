/* ==========================================================
   FITNESS HUB
   - Only the admin can upload photos / videos (Admin Panel > Fitness Hub Manager).
   - Everyone (members and walk-ins) can view, like, comment and share.
   With the XAMPP database running (api/*.php) everything is stored on the server:
   photos/videos in the uploads folder, posts / accounts / likes / comments in MySQL.
   Without the server (plain file preview) it falls back to this browser's storage.
   ========================================================== */
const HUB_DB = 'ps_fitness_hub_db';
const HUB_STORE = 'posts';
const KEY_HUB_SOCIAL = 'ps_fitness_hub_social_v1';
const KEY_HUB_VISITOR = 'ps_fitness_hub_visitor_v1';
const KEY_HUB_NAME = 'ps_fitness_hub_name_v1';
const HUB_MAX_FILE_BYTES = 100 * 1024 * 1024 * 1024;   // 100 GB per file (the real limit is free space on this device)
const HUB_RATIOS = ['auto', '4/5', '9/16', '1/1', '4/3', '16/9'];
const HUB_FITS = ['contain', 'cover'];
const HUB_MAX_FILES = 10;

let hubPosts = [];            // [{id,type,mime,title,caption,ts,pinned,blob,url}]
let hubSocial = (() => {      // { postId: { likes:[visitorId], comments:[{id,name,member,text,ts}], shares:n } }
    try { const v = JSON.parse(localStorage.getItem(KEY_HUB_SOCIAL)); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
    catch (e) { return {}; }
})();
let hubFilter = 'all', hubSort = 'latest', hubOpenId = null, hubReady = false, hubDbError = false;
const visitorId = (() => {
    try {
        let v = localStorage.getItem(KEY_HUB_VISITOR);
        if (!v) { v = 'V' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); localStorage.setItem(KEY_HUB_VISITOR, v); }
        return v;
    } catch (e) { return 'V-session'; }
})();

/* ---------- who is using the Hub ---------- */
let hubUser = null;              // signed-in account {uid,name,photo,email,provider} (online mode only)
let hubEmails = {};              // commentId -> email (admin only)
const hubWatchers = {};          // postId -> unsubscribe
const cloud = () => window.hubCloud || null;
const hubMyId = () => (hubUser ? hubUser.uid : visitorId);
const hubIsCloudAdmin = () => !!(cloud() && isAdminLoggedIn);   // the gym admin (admin password) can see emails and moderate
const hubCanModerate = () => isAdminLoggedIn || hubIsCloudAdmin();

/* ---------- IndexedDB ---------- */
function hubDb() {
    return new Promise((resolve, reject) => {
        if (!window.indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
        const req = indexedDB.open(HUB_DB, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(HUB_STORE, { keyPath: 'id' });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}
function hubTx(mode, fn) {
    return hubDb().then(db => new Promise((resolve, reject) => {
        const tx = db.transaction(HUB_STORE, mode), st = tx.objectStore(HUB_STORE);
        const out = fn(st);
        tx.oncomplete = () => { db.close(); resolve(out && out.result !== undefined ? out.result : undefined); };
        tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error('Storage error')); };
    }));
}
const hubPutDb = rec => hubTx('readwrite', st => st.put(rec));
const hubDeleteDb = id => hubTx('readwrite', st => st.delete(id));
const hubLoadDb = () => hubTx('readonly', st => st.getAll());

function saveHubSocial() { if (cloud()) return true; try { localStorage.setItem(KEY_HUB_SOCIAL, JSON.stringify(hubSocial)); return true; } catch (e) { return false; } }
function social(id) {
    const s = hubSocial[id] || (hubSocial[id] = { likes: [], comments: [], shares: 0 });
    s.likes = s.likes || []; s.comments = s.comments || []; s.shares = s.shares || 0;
    return s;
}

// Posts coming from the MySQL database (server mode).
function applyServerPosts(list) {
    hubPosts = list.map(p => ({ ...p }));
    const ids = new Set(hubPosts.map(p => p.id));
    Object.keys(hubWatchers).forEach(id => { if (!ids.has(id)) { hubWatchers[id](); delete hubWatchers[id]; } });
    hubDbError = false; hubReady = true;
    startHubWatchers();
    if (!$('view-hub').classList.contains('hidden')) renderHub();
    renderHubAdminList();
}

async function loadHub() {
    try { await window.hubCloudPromise; } catch (e) {}
    if (cloud()) { hubReady = true; return; }          // server mode: onHubCloudReady feeds the posts
    try {
        const rows = await hubLoadDb();
        hubPosts.forEach(p => p.url && URL.revokeObjectURL(p.url));
        hubPosts = rows.map(r => ({ ...r, url: URL.createObjectURL(r.blob) }));
        hubDbError = false;
    } catch (e) { console.error('Hub load failed', e); hubPosts = []; hubDbError = true; }
    hubReady = true;
    startHubWatchers();
}

/* ---------- helpers ---------- */
const hubCount = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : String(n);
function hubAgo(iso) {
    const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return 'Just now';
    if (s < 3600) return Math.floor(s / 60) + 'm ago';
    if (s < 86400) return Math.floor(s / 3600) + 'h ago';
    if (s < 604800) return Math.floor(s / 86400) + 'd ago';
    return new Date(iso).toLocaleDateString();
}
const hubIsMember = name => members.some(m => m.name.toLowerCase() === name.toLowerCase() || m.id.toLowerCase() === name.toLowerCase());
function hubInitials(n) { return String(n).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?'; }
function hubAvatar(name, cls) {
    const hue = Array.from(String(name)).reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
    return `<div class="${cls} rounded-full flex items-center justify-center font-black text-white shrink-0" style="background:hsl(${hue} 50% 32%)">${esc(hubInitials(name))}</div>`;
}

function sortedHubPosts() {
    let list = hubPosts.filter(p => hubFilter === 'all' || p.type === hubFilter);
    const likes = p => social(p.id).likes.length;
    list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)
        || (hubSort === 'liked' ? likes(b) - likes(a) : 0)
        || new Date(b.ts) - new Date(a.ts));
    return list;
}

/* ---------- Fitness Hub page ---------- */
async function showHub() {
    if (!hubReady) await loadHub();
    renderHub();
    // Wait (briefly) for the online sign-in service so the signed-in name shows straight away.
    try { await Promise.race([window.hubCloudPromise || Promise.resolve(null), new Promise(r => setTimeout(r, 4000))]); } catch (e) {}
    if (cloud()) { try { await Promise.race([cloud().authReady, new Promise(r => setTimeout(r, 3000))]); } catch (e) {} }
    updateHubUserUI();
    // Every time the Hub is opened (click, reload, coming back from another page) ask them to sign in, unless already signed in.
    if (!hubUser) openHubLogin();
}

// Called by hub-cloud.js once the database server is ready.
window.onHubCloudReady = c => {
    if (!c) return;
    c.onPosts(applyServerPosts);
    c.onAuth(u => {
        hubUser = u; hubEmails = {};
        updateHubUserUI(); renderHub();
        if (hubOpenId) { renderHubComposer(); loadHubEmails(); }
        if (u) closeHubLogin(true);
    });
    startHubWatchers();
};

function startHubWatchers() {
    const c = cloud(); if (!c) return;
    hubPosts.forEach(p => {
        if (hubWatchers[p.id]) return;
        hubWatchers[p.id] = c.watch(p.id, data => {
            const s = social(p.id);
            s.likes = data.likes; s.comments = data.comments; s.shares = data.shares || 0;
            refreshHubActions(p.id);
            if (hubOpenId === p.id) {
                renderHubComments();
                if (hubIsCloudAdmin() && data.comments.some(c => !hubEmailTried[c.id])) loadHubEmails();   // new comment: fetch its email too
            }
        });
    });
}

let hubEmailTried = {};
async function loadHubEmails() {
    if (!hubOpenId || !hubIsCloudAdmin()) return;
    const id = hubOpenId, ids = social(id).comments.map(c => c.id);
    ids.forEach(x => { hubEmailTried[x] = true; });
    const got = await cloud().getEmails(id);
    if (hubOpenId !== id) return;
    hubEmails = { ...hubEmails, ...got };
    renderHubComments();
}

function setHubFilter(f) { hubFilter = f; renderHub(); }
function setHubSort(s) { hubSort = s; renderHub(); }

function renderHub() {
    $('hub-filters').querySelectorAll('button').forEach(b => { b.className = 'hub-tab' + (b.dataset.f === hubFilter ? ' hub-tab-on' : ''); });
    $('hub-sorts').querySelectorAll('button').forEach(b => {
        b.className = 'px-3 py-1.5 rounded-lg text-[11px] font-black ' + (b.dataset.s === hubSort ? 'bg-green-500 text-black' : 'text-gray-400 hover:text-white');
    });
    let likes = 0, comments = 0;
    hubPosts.forEach(p => { likes += social(p.id).likes.length; comments += social(p.id).comments.length; });
    $('hub-stat-posts').innerText = hubPosts.length;
    $('hub-stat-likes').innerText = hubCount(likes);
    $('hub-stat-comments').innerText = hubCount(comments);

    const list = sortedHubPosts();
    const feed = $('hub-feed');
    if (hubDbError) {
        feed.innerHTML = '<div class="col-span-full text-center py-16 text-sm text-red-300">Your browser blocked storage for the Fitness Hub (private mode?). Open the site in a normal window.</div>';
    } else if (list.length === 0) {
        feed.innerHTML = `<div class="col-span-full hub-empty text-center py-16 px-6 rounded-3xl border border-dashed border-gray-700">
            <i class="fa-solid fa-dumbbell text-5xl text-green-500/70"></i>
            <p class="mt-4 text-lg font-black text-white">${hubPosts.length ? 'Nothing in this filter yet' : 'The Hub is warming up'}</p>
            <p class="text-xs text-gray-400 mt-1">${hubPosts.length ? 'Try another filter.' : 'New photos and videos from the PS FITNESS ZONE team will appear here soon.'}</p></div>`;
    } else {
        feed.innerHTML = list.map(hubCardHtml).join('');
        hubWatchVideos();
    }
}

function hubFrameRatio(p) {
    if (p.ratio && p.ratio !== 'auto') return p.ratio;
    if (p.w && p.h) return Math.min(16 / 9, Math.max(9 / 16, p.w / p.h)).toFixed(4);   // original shape, clamped to something sensible
    return '4/5';
}

let hubObserver = null;
// Only one feed video plays at a time, and a video pauses when you scroll away from it.
function hubWatchVideos() {
    if (hubObserver) hubObserver.disconnect();
    if (!('IntersectionObserver' in window)) return;
    hubObserver = new IntersectionObserver(es => es.forEach(en => { if (!en.isIntersecting) en.target.pause(); }), { threshold: 0.25 });
    document.querySelectorAll('#hub-feed video').forEach(v => hubObserver.observe(v));
}
document.addEventListener('play', e => {
    if (e.target.tagName !== 'VIDEO') return;
    document.querySelectorAll('#hub-feed video').forEach(v => { if (v !== e.target) v.pause(); });
}, true);

function hubMediaTag(p) {
    const contain = (p.fit || 'contain') === 'contain';
    const fitCls = contain ? 'object-contain' : 'object-cover';
    if (p.type === 'video') {
        return (contain ? '<div class="absolute inset-0 bg-gradient-to-br from-gray-800 to-black"></div>' : '')
            + `<video src="${p.url}#t=0.1" controls playsinline preload="metadata" class="relative w-full h-full ${fitCls} bg-black"></video>`;
    }
    return (contain ? `<img src="${p.url}" alt="" aria-hidden="true" class="absolute inset-0 w-full h-full object-cover blur-2xl opacity-50 scale-110">` : '')
        + `<img src="${p.url}" alt="${esc(p.title || 'PS FITNESS ZONE')}" loading="lazy" class="relative w-full h-full ${fitCls}">`;
}

function hubActionBtns(p, large) {
    const s = social(p.id), liked = s.likes.includes(hubMyId());
    const base = large ? 'px-4 py-2.5 text-sm' : 'px-2.5 py-1.5 text-xs';
    const id = esc(p.id);
    return `<button onclick="toggleHubLike('${id}', event)" class="hub-act ${base} ${liked ? 'hub-act-on' : ''}" aria-label="Like"><i class="fa-${liked ? 'solid' : 'regular'} fa-heart"></i><span>${hubCount(s.likes.length)}</span></button>
        <button onclick="openHubPost('${id}')" class="hub-act ${base}" aria-label="Comments"><i class="fa-regular fa-comment"></i><span>${hubCount(s.comments.length)}</span></button>
        <button onclick="shareHubPost('${id}', event)" class="hub-act ${base}" aria-label="Share"><i class="fa-regular fa-paper-plane"></i><span>${hubCount(s.shares)}</span></button>`;
}

const hubDate = iso => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

// Text-style action row (Like / Comment / Share) under each feed post.
function hubFeedActs(p) {
    const s = social(p.id), liked = s.likes.includes(hubMyId()), id = esc(p.id);
    return `<button onclick="toggleHubLike('${id}', event)" class="hub-link ${liked ? 'hub-link-on' : ''}" aria-label="Like"><i class="fa-${liked ? 'solid' : 'regular'} fa-heart"></i> Like${s.likes.length ? ` <span>${hubCount(s.likes.length)}</span>` : ''}</button>
        <span class="text-gray-700">&middot;</span>
        <button onclick="openHubPost('${id}')" class="hub-link" aria-label="Comments"><i class="fa-regular fa-comment"></i> Comment${s.comments.length ? ` <span>${hubCount(s.comments.length)}</span>` : ''}</button>
        <span class="text-gray-700">&middot;</span>
        <button onclick="shareHubPost('${id}', event)" class="hub-link" aria-label="Share"><i class="fa-regular fa-paper-plane"></i> Share${s.shares ? ` <span>${hubCount(s.shares)}</span>` : ''}</button>`;
}

function toggleHubMore(id) {
    const el = $('cap-' + id), btn = $('more-' + id);
    const open = el.classList.toggle('line-clamp-3');
    btn.innerHTML = open ? '<i class="fa-solid fa-arrow-down"></i> Read full post...' : '<i class="fa-solid fa-arrow-up"></i> Show less';
}

function hubCardHtml(p) {
    const id = esc(p.id);
    const long = (p.caption || '').length > 140 || (p.caption || '').split('\n').length > 3;
    const click = p.type === 'video' ? '' : `onclick="openHubPost('${id}')"`;
    return `<article class="hub-card" data-id="${id}">
        <div class="flex items-center gap-3 p-4 pb-3">
            <img src="assets/images/logo.png" alt="" class="w-12 h-12 rounded-lg object-cover ring-1 ring-yellow-500/40 shrink-0">
            <div class="min-w-0 flex-1">
                <p class="text-sm font-semibold text-gray-200 truncate">PS FITNESS ZONE <i class="fa-solid fa-caret-right text-[10px] text-gray-600 mx-1"></i><span class="text-gray-400">Fitness Hub</span></p>
                <p class="text-xs text-gray-500">${hubDate(p.ts)}${p.pinned ? ' &middot; <span class="text-amber-400 font-bold"><i class="fa-solid fa-thumbtack"></i> Pinned</span>' : ''}</p>
            </div>
            <span class="hub-public"><i class="fa-solid fa-globe"></i> PUBLIC</span>
        </div>
        ${p.title ? `<h3 class="px-4 text-xl sm:text-2xl font-bold text-white leading-snug break-words">${esc(p.title)}</h3>` : ''}
        <div class="hub-media relative overflow-hidden bg-black mt-3 ${p.type === 'video' ? '' : 'cursor-pointer'}" style="aspect-ratio:${hubFrameRatio(p)};max-height:85vh;width:100%" ${click}>
            ${hubMediaTag(p)}
        </div>
        ${p.caption ? `<div class="px-4 pt-3"><p id="cap-${id}" class="text-sm text-gray-300 whitespace-pre-line break-words ${long ? 'line-clamp-3' : ''}">${esc(p.caption)}</p>
            ${long ? `<button id="more-${id}" onclick="toggleHubMore('${id}')" class="hub-more mt-2"><i class="fa-solid fa-arrow-down"></i> Read full post...</button>` : ''}</div>` : ''}
        <div class="flex items-center gap-2 px-4 py-3 mt-1 border-t border-gray-800/80 text-sm font-bold text-gray-400" id="acts-${id}">${hubFeedActs(p)}</div>
    </article>`;
}

function refreshHubActions(id) {
    const p = hubPosts.find(x => x.id === id); if (!p) return;
    const a = $('acts-' + id); if (a) a.innerHTML = hubFeedActs(p);
    if (hubOpenId === id) { $('hub-post-actions').innerHTML = hubActionBtns(p, true); }
    let likes = 0, comments = 0;
    hubPosts.forEach(x => { likes += social(x.id).likes.length; comments += social(x.id).comments.length; });
    $('hub-stat-likes').innerText = hubCount(likes);
    $('hub-stat-comments').innerText = hubCount(comments);
}

/* ---------- like / share ---------- */
function toggleHubLike(id, ev) {
    if (ev) ev.stopPropagation();
    if (cloud() && !hubUser) { openHubLogin('Sign in to like posts.'); return; }
    const s = social(id), me = hubMyId(), i = s.likes.indexOf(me);
    if (i >= 0) s.likes.splice(i, 1); else s.likes.push(me);
    const adding = i < 0;
    if (cloud()) {
        cloud().setLike(id, me, adding).catch(err => {
            const k = s.likes.indexOf(me); if (adding && k >= 0) s.likes.splice(k, 1); else if (!adding && k < 0) s.likes.push(me);
            refreshHubActions(id); showNotification('Could not save your like', err.message, true);
        });
    }
    saveHubSocial();
    refreshHubActions(id);
    if (adding) {
        document.querySelectorAll(`#acts-${id} button[aria-label=Like] i, #hub-post-actions button[aria-label=Like] i`).forEach(el => { el.classList.remove('hub-beat'); void el.offsetWidth; el.classList.add('hub-beat'); });
    }
}

async function shareHubPost(id, ev) {
    if (ev) ev.stopPropagation();
    const p = hubPosts.find(x => x.id === id); if (!p) return;
    const text = `${p.title || 'PS FITNESS ZONE'}${p.caption ? ' - ' + p.caption : ''} | PS FITNESS ZONE Fitness Hub`;
    try {
        if (navigator.share) {
            const data = { title: 'PS FITNESS ZONE', text };
            const shareSize = p.blob ? p.blob.size : (p.size || 0);
            let shareBlob = p.blob; if (!shareBlob && shareSize && shareSize <= 50 * 1048576) { try { shareBlob = await (await fetch(p.url)).blob(); } catch (e) {} }
            if (shareBlob) try { const f = new File([shareBlob], (p.title || 'ps-fitness').replace(/[^\w-]+/g, '_') + (p.type === 'video' ? '.mp4' : '.jpg'), { type: p.mime }); if (navigator.canShare && navigator.canShare({ files: [f] })) data.files = [f]; } catch (e) {}
            await navigator.share(data);
        } else if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text);
            showNotification('Copied', 'Post text copied. Paste it anywhere to share!');
        } else { showNotification('Share unavailable', 'Your browser cannot share from here.', true); return; }
        social(id).shares++;
        if (cloud()) cloud().share(id); else saveHubSocial();
        refreshHubActions(id);
    } catch (e) { /* cancelled */ }
}

/* ---------- post viewer + comments ---------- */
function openHubPost(id) {
    const p = hubPosts.find(x => x.id === id); if (!p) return;
    hubOpenId = id;
    $('hub-post-media').innerHTML = p.type === 'video'
        ? `<video src="${p.url}" controls autoplay playsinline class="w-full h-full max-h-[75vh] lg:max-h-[85vh] object-contain bg-black"></video>`
        : `<img src="${p.url}" alt="${esc(p.title || '')}" class="w-full h-full max-h-[75vh] lg:max-h-[85vh] object-contain">`;
    $('hub-post-title').innerText = p.title || 'PS FITNESS ZONE';
    $('hub-post-time').innerText = hubAgo(p.ts);
    $('hub-post-caption').innerText = p.caption || '';
    $('hub-post-actions').innerHTML = hubActionBtns(p, true);
    hubEmails = {}; hubEmailTried = {};
    renderHubComposer();
    renderHubComments();
    loadHubEmails();
    $('modal-hub-post').classList.remove('hidden');
}

function closeHubPost() {
    const v = $('hub-post-media').querySelector('video'); if (v) v.pause();
    $('hub-post-media').innerHTML = '';
    hubOpenId = null;
    $('modal-hub-post').classList.add('hidden');
}

const hubSafePhoto = u => (/^https:\/\//i.test(u || '') ? u : '');
const PROVIDER_ICON = { google: 'fa-brands fa-google', apple: 'fa-brands fa-apple', password: 'fa-solid fa-envelope' };

function hubAvatarFor(c, size) {
    const photo = hubSafePhoto(c.photo);
    if (photo) return `<img src="${esc(photo)}" alt="" referrerpolicy="no-referrer" class="${size} rounded-full object-cover shrink-0 ring-2 ring-gray-800">`;
    return hubAvatar(c.name, size + ' text-xs ring-2 ring-gray-800');
}

function renderHubComments() {
    if (!hubOpenId) return;
    const list = social(hubOpenId).comments;
    const box = $('hub-comments');
    $('hub-comments-count').innerText = list.length;
    const me = hubMyId();
    box.innerHTML = list.length === 0
        ? `<div class="text-center py-8"><div class="w-14 h-14 mx-auto rounded-full bg-green-500/10 border border-green-500/30 flex items-center justify-center text-green-400 text-xl"><i class="fa-regular fa-comments"></i></div>
            <p class="mt-3 text-sm font-black text-white">No comments yet</p><p class="text-xs text-gray-500 mt-0.5">Be the first to cheer the team on!</p></div>`
        : list.map(c => {
            const mine = (c.uid && hubUser && c.uid === hubUser.uid) || (!c.uid && c.owner === visitorId);
            const canDel = mine || hubCanModerate();
            const email = hubEmails[c.id];
            return `<div class="hubc" data-cid="${esc(c.id)}">
                ${hubAvatarFor(c, 'w-9 h-9')}
                <div class="min-w-0 flex-1">
                    <div class="hubc-bubble">
                        <div class="flex items-center gap-1.5 flex-wrap">
                            <span class="text-[13px] font-extrabold text-white">${esc(c.name)}</span>
                            ${mine ? '<span class="hubc-tag bg-green-500/20 text-green-400">YOU</span>' : ''}
                            ${c.uid ? `<i class="${PROVIDER_ICON[c.provider] || 'fa-solid fa-circle-check'} text-[10px] text-gray-500" title="Signed in with ${esc(c.provider || 'account')}"></i>` : (c.member ? '<span class="hubc-tag bg-green-500/20 text-green-400">MEMBER</span>' : '<span class="hubc-tag bg-gray-700 text-gray-300">GUEST</span>')}
                        </div>
                        ${email ? `<p class="text-[10px] text-amber-400/90 font-mono mt-0.5"><i class="fa-solid fa-envelope mr-1"></i>${esc(email)}</p>` : ''}
                        <p class="text-[13px] text-gray-100 break-words mt-1 leading-snug">${esc(c.text)}</p>
                    </div>
                    <div class="flex items-center gap-3 mt-1 ml-2 text-[11px] text-gray-500">
                        <span>${hubAgo(c.ts)}</span>
                        ${canDel ? `<button onclick="deleteHubComment('${esc(c.id)}')" class="hubc-del" aria-label="Delete comment"><i class="fa-solid fa-trash-can mr-1"></i>Delete</button>` : ''}
                    </div>
                </div>
            </div>`;
        }).join('');
    box.scrollTop = box.scrollHeight;
}

const HUB_EMOJI = ['🔥', '💪', '👏', '❤️', '😍'];
function addHubEmoji(e) { const i = $('hub-comment-input'); if (!i) return; i.value = (i.value + e).slice(0, 200); i.focus(); updateHubCount(); }
function updateHubCount() { const i = $('hub-comment-input'), c = $('hub-comment-chars'); if (i && c) c.innerText = i.value.length + '/200'; }

function renderHubComposer() {
    const box = $('hub-composer'); if (!box) return;
    if (cloud() && !hubUser) {
        box.innerHTML = `<div class="hubc-signin">
            <div class="w-10 h-10 rounded-full bg-green-500/15 border border-green-500/40 flex items-center justify-center text-green-400 shrink-0"><i class="fa-solid fa-lock"></i></div>
            <div class="min-w-0 flex-1"><p class="text-sm font-black text-white">Join the conversation</p><p class="text-[11px] text-gray-400">Sign in with your email to comment.</p></div>
            <button onclick="openHubLogin('Sign in to comment.')" class="px-4 py-2 rounded-xl bg-green-500 hover:bg-green-400 text-black text-xs font-black shrink-0">Sign in</button></div>`;
        return;
    }
    let who = '';
    if (hubUser) {
        who = `<div class="flex items-center gap-2 mb-2">${hubAvatarFor(hubUser, 'w-7 h-7')}<p class="text-xs text-gray-300 min-w-0 truncate">Commenting as <b class="text-white">${esc(hubUser.name)}</b></p></div>`;
    } else {
        let saved = ''; try { saved = localStorage.getItem(KEY_HUB_NAME) || ''; } catch (e) {}
        who = `<input type="text" id="hub-name" maxlength="30" value="${esc(saved)}" placeholder="Your name (member or guest)" class="hubc-input w-full mb-2">`;
    }
    box.innerHTML = `<form onsubmit="handleHubComment(event)" class="hubc-composer">
        ${who}
        <div class="flex gap-1.5 mb-2">${HUB_EMOJI.map(e => `<button type="button" onclick="addHubEmoji('${e}')" class="hubc-emoji" aria-label="Add ${e}">${e}</button>`).join('')}
            <span id="hub-comment-chars" class="ml-auto text-[10px] text-gray-600 self-center">0/200</span></div>
        <div class="flex gap-2">
            <input type="text" id="hub-comment-input" maxlength="200" autocomplete="off" oninput="updateHubCount()" placeholder="Write a comment..." class="hubc-input flex-1">
            <button type="submit" class="w-11 shrink-0 rounded-xl bg-green-500 hover:bg-green-400 text-black" aria-label="Send"><i class="fa-solid fa-paper-plane"></i></button>
        </div>
        <p id="hub-comment-error" class="hidden text-xs text-red-400 font-bold mt-2"></p>
    </form>`;
}

async function handleHubComment(e) {
    e.preventDefault();
    const err = $('hub-comment-error');
    const text = $('hub-comment-input').value.trim().slice(0, 200);
    const fail = m => { err.innerText = m; err.classList.remove('hidden'); };
    if (cloud()) {
        if (!hubUser) { openHubLogin('Sign in to comment.'); return; }
        if (!text) { fail('Please write a comment.'); return; }
        err.classList.add('hidden');
        const postId = hubOpenId, s = social(postId);
        const c = { id: 'C' + Date.now() + Math.floor(Math.random() * 1000), uid: hubUser.uid, name: hubUser.name, photo: hubSafePhoto(hubUser.photo), text, ts: Date.now(), provider: hubUser.provider };
        s.comments.push(c); $('hub-comment-input').value = ''; updateHubCount(); renderHubComments(); refreshHubActions(postId);
        try { await cloud().addComment(postId, c, hubUser.email); }
        catch (x) { s.comments = s.comments.filter(k => k.id !== c.id); renderHubComments(); refreshHubActions(postId); showNotification('Comment not posted', x.message, true); }
        return;
    }
    const name = ($('hub-name').value || '').trim().slice(0, 30);
    if (!name) { fail('Please enter your name.'); $('hub-name').focus(); return; }
    if (!text) { fail('Please write a comment.'); return; }
    err.classList.add('hidden');
    try { localStorage.setItem(KEY_HUB_NAME, name); } catch (x) {}
    social(hubOpenId).comments.push({ id: 'C' + Date.now() + Math.floor(Math.random() * 1000), name, member: hubIsMember(name), owner: visitorId, text, ts: new Date().toISOString() });
    if (!saveHubSocial()) { social(hubOpenId).comments.pop(); fail('Storage is full. Could not save your comment.'); return; }
    $('hub-comment-input').value = ''; updateHubCount();
    renderHubComments();
    refreshHubActions(hubOpenId);
}

async function deleteHubComment(cid) {
    if (!hubOpenId) return;
    const s = social(hubOpenId), c = s.comments.find(x => x.id === cid); if (!c) return;
    const mine = (c.uid && hubUser && c.uid === hubUser.uid) || (!c.uid && c.owner === visitorId);
    if (!mine && !hubCanModerate()) return;
    if (!confirm('Delete this comment?')) return;
    const before = s.comments.slice();
    s.comments = s.comments.filter(x => x.id !== cid);
    renderHubComments(); refreshHubActions(hubOpenId);
    if (cloud() && c.uid) {
        try { await cloud().deleteComment(hubOpenId, cid); }
        catch (x) { s.comments = before; renderHubComments(); refreshHubActions(hubOpenId); showNotification('Could not delete', x.message, true); }
    } else saveHubSocial();
}

/* ---------- login box ---------- */
let hubLoginMode = 'signin';
function openHubLogin(msg) {
    const online = !!cloud();
    $('hub-login-note').innerText = msg || '';
    $('hub-login-note').classList.toggle('hidden', !msg);
    $('hub-login-offline').classList.toggle('hidden', online);
    $('hub-login-error').classList.add('hidden');
    ['hub-email-form'].forEach(id => $(id).classList.toggle('opacity-40', !online));
    setHubLoginMode(hubLoginMode);
    $('modal-hub-login').classList.remove('hidden');
    if (online) hubSocialSetup();
}
function closeHubLogin() {
    $('modal-hub-login').classList.add('hidden');   // "Continue as guest" only closes it; it shows again next time the Hub is opened
}
function setHubLoginMode(m) {
    hubLoginMode = m;
    $('hub-signup-name-wrap').classList.toggle('hidden', m !== 'signup');
    $('hub-forgot').classList.toggle('hidden', m !== 'signin');
    $('hub-email-submit').innerText = m === 'signup' ? 'CREATE ACCOUNT' : 'SIGN IN WITH EMAIL';
    $('hub-mode-signin').className = 'hub-mode ' + (m === 'signin' ? 'hub-mode-on' : '');
    $('hub-mode-signup').className = 'hub-mode ' + (m === 'signup' ? 'hub-mode-on' : '');
}
function hubLoginError(msg, ok) {
    const el = $('hub-login-error'); el.innerText = msg; el.classList.remove('hidden');
    el.className = 'text-xs font-bold mt-3 text-center ' + (ok ? 'text-green-400' : 'text-red-400');
}
function hubNeedsSetup() {
    if (cloud()) return false;
    hubLoginError('Sign-in needs the gym database. Start XAMPP (Apache + MySQL), open api/setup.php once, then open the site through http://localhost/ . You can continue as guest.');
    return true;
}
// ---- Google / Apple sign-in through Firebase (login only; our own server checks Firebase's token, see api/oidc.php) ----
const FB_VER = '10.12.5';
let hubFb = null;
async function hubFirebaseInit(cfg) {
    if (hubFb) return hubFb;
    const base = `https://www.gstatic.com/firebasejs/${FB_VER}/`;
    const [appM, authM] = await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js')]);
    const app = appM.initializeApp(cfg);
    hubFb = { auth: authM.getAuth(app), m: authM };
    return hubFb;
}
function hubSocialSetup() {
    const box = $('hub-providers'); if (box) box.classList.remove('hidden');   // Google + Apple buttons are always shown
}
function hubSocialNotReady() {
    hubLoginError('Google / Apple sign-in is not switched on yet. The owner must add the Firebase settings in api/config.php (see FIREBASE-LOGIN-SETUP.txt). Please use email for now.');
}
async function hubFirebaseLogin(kind) {
    if (hubNeedsSetup()) return;
    const cfg = (cloud().providers || {}).firebase;
    if (!cfg) return hubSocialNotReady();
    $('hub-login-error').classList.add('hidden');
    const btn = $(kind === 'google' ? 'hub-btn-google' : 'hub-btn-google'); btn.disabled = true; btn.style.opacity = '.6';
    try {
        const fb = await hubFirebaseInit(cfg);
        const m = fb.m;
        let provider;
        if (kind === 'google') { provider = new m.GoogleAuthProvider(); provider.addScope('email'); provider.addScope('profile'); }
        else { provider = new m.OAuthProvider('apple.com'); provider.addScope('email'); provider.addScope('name'); }
        const res = await m.signInWithPopup(fb.auth, provider);
        const token = await res.user.getIdToken();
        await cloud().signInFirebase(token, res.user.displayName || '');
        try { await m.signOut(fb.auth); } catch (e) {}          // our own session is used from here on
    } catch (e) {
        const code = (e && e.code) || '';
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') { /* person closed the window */ }
        else if (code === 'auth/unauthorized-domain') hubLoginError('This website address is not allowed in Firebase yet. Owner: Firebase console > Authentication > Settings > Authorized domains > add this address.');
        else if (code === 'auth/operation-not-allowed') hubLoginError((kind === 'google' ? 'Google' : 'Apple') + ' sign-in is not enabled in Firebase yet (Authentication > Sign-in method).');
        else if (code === 'auth/popup-blocked') hubLoginError('The browser blocked the sign-in window. Allow pop-ups for this site and try again.');
        else if (/Failed to fetch|dynamically imported|Importing a module|NetworkError/i.test(String(e && e.message))) hubLoginError('Could not reach Google/Firebase. Check the internet connection.');
        else hubLoginError((e && e.message) || 'Sign-in failed.');
    } finally { btn.disabled = false; btn.style.opacity = ''; }
}

async function handleHubEmailAuth(e) {
    e.preventDefault();
    if (hubNeedsSetup()) return;
    const email = $('hub-email').value.trim(), pw = $('hub-password').value, name = $('hub-signup-name').value.trim();
    if (hubLoginMode === 'signup' && !name) { hubLoginError('Please enter your name - it is shown on your comments.'); return; }
    const btn = $('hub-email-submit'), label = btn.innerText;
    btn.disabled = true; btn.innerText = 'PLEASE WAIT...';
    try { await (hubLoginMode === 'signup' ? cloud().signUp(name, email, pw) : cloud().signIn(email, pw)); }
    catch (x) { hubLoginError(x.message); }
    btn.disabled = false; btn.innerText = label;
}
async function hubForgotPassword() {
    if (hubNeedsSetup()) return;
    const email = $('hub-email').value.trim();
    if (!email) { hubLoginError('Type your email above first, then press "Forgot password?".'); return; }
    try { await cloud().reset(email); hubLoginError('Password reset email sent. Check your inbox.', true); }
    catch (x) { hubLoginError(x.message); }
}
async function hubSignOut() {
    try { await cloud().signOut(); showNotification('Signed out', 'See you at the gym!'); } catch (e) { showNotification('Error', e.message, true); }
}

function updateHubUserUI() {
    const prof = $('hub-profile');
    if (prof) {
        const on = !!(cloud() && hubUser);
        prof.classList.toggle('hidden', !on);
        if (on) {
            $('hub-profile-btn').innerHTML = hubAvatarFor(hubUser, 'w-9 h-9');
            $('hub-profile-avatar').innerHTML = hubAvatarFor(hubUser, 'w-10 h-10');
            $('hub-profile-name').textContent = hubUser.name || '';
            $('hub-profile-email').textContent = hubUser.email || '';
        } else $('hub-profile-menu').classList.add('hidden');
    }
    const el = $('hub-user-chip'); if (!el) return;
    if (!cloud() || hubUser) { el.innerHTML = ''; return; }
    el.innerHTML = `<button onclick="openHubLogin()" class="px-4 py-2 rounded-full bg-green-500 hover:bg-green-400 text-black text-xs font-black"><i class="fa-solid fa-right-to-bracket mr-1"></i>Sign in to like &amp; comment</button>`;
}
function toggleHubProfile(ev) {
    if (ev) ev.stopPropagation();
    $('hub-profile-menu').classList.toggle('hidden');
}
document.addEventListener('click', e => {
    const m = $('hub-profile-menu'), p = $('hub-profile');
    if (m && p && !p.contains(e.target)) m.classList.add('hidden');
});

/* ---------- Admin: upload & manage ---------- */
const fmtBytes = n => n >= 1073741824 ? (n / 1073741824).toFixed(2) + ' GB' : n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';

function onHubFilesChosen(input) {
    const n = input.files.length;
    const total = Array.from(input.files).reduce((s, f) => s + f.size, 0);
    $('hub-file-name').innerText = n === 0 ? 'Original quality supported. Up to 100 GB per file (limited by free disk space on the server).'
        : n === 1 ? `${input.files[0].name} (${fmtBytes(total)})` : `${n} files selected (${fmtBytes(total)})`;
}

function hubError(msg) { const el = $('hub-upload-error'); el.innerText = msg; el.classList.toggle('hidden', !msg); }

async function renderHubStorage() {
    const el = $('hub-storage'); if (!el) return;
    if (cloud()) {
        try {
            const st = await cloud().stats();
            let plan = '';
            if (st.plan && st.plan.quota > 0) {
                const pct = Math.min(100, Math.round(st.used / st.plan.quota * 100));
                const col = pct >= 95 ? 'bg-red-500' : pct >= 80 ? 'bg-amber-400' : 'bg-green-500';
                plan = `<span class="block mt-2 mb-1 text-gray-300 font-bold">Storage plan: ${fmtBytes(st.used)} of ${fmtBytes(st.plan.quota)} used (${pct}%)${pct >= 80 ? ' &middot; <span class="text-amber-300">running low - contact your service provider to add more storage</span>' : ''}</span><span class="block h-2 w-full max-w-md rounded-full bg-gray-800 overflow-hidden"><span class="block h-2 ${col}" style="width:${pct}%"></span></span>`;
            }
            if (st.plan && st.plan.status === 'suspended') plan += '<span class="block mt-2 text-red-400 font-bold">Uploads are paused for this account. Please contact your service provider.</span>';
            el.innerHTML = `<i class="fa-solid fa-hard-drive mr-1"></i> Server storage: ${fmtBytes(st.used)} used by ${st.posts} post${st.posts === 1 ? '' : 's'}${st.free != null ? ' &middot; ' + fmtBytes(st.free) + ' free on the server disk' : ''} &middot; ${st.members} member account${st.members === 1 ? '' : 's'}${plan}`;
        } catch (e) { el.innerText = ''; }
        return;
    }
    try {
        const est = await navigator.storage.estimate();
        const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
        el.innerHTML = `<i class="fa-solid fa-hard-drive mr-1"></i> Browser storage: ${fmtBytes(est.usage || 0)} used &middot; about ${fmtBytes(Math.max(0, (est.quota || 0) - (est.usage || 0)))} available${persisted ? ' &middot; <span class="text-green-400">protected</span>' : ''}`;
    } catch (e) { el.innerText = ''; }
}

function hubCompressImage(file, maxDim, quality) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file), img = new Image();
        img.onload = () => {
            const r = Math.min(1, maxDim / Math.max(img.width, img.height));
            const c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(img.width * r)); c.height = Math.max(1, Math.round(img.height * r));
            const ctx = c.getContext('2d');
            ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
            ctx.drawImage(img, 0, 0, c.width, c.height);
            URL.revokeObjectURL(url);
            c.toBlob(b => b ? resolve({ blob: b, w: c.width, h: c.height }) : reject(new Error('Could not compress image')), 'image/jpeg', quality);
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Not a readable image')); };
        img.src = url;
    });
}

// Reads the pixel size of a photo or video file without loading it into memory.
function hubProbe(file, isVideo) {
    return new Promise(resolve => {
        const url = URL.createObjectURL(file);
        const el = isVideo ? document.createElement('video') : new Image();
        const done = (w, h) => { URL.revokeObjectURL(url); el.removeAttribute && el.removeAttribute('src'); resolve({ w: w || 0, h: h || 0 }); };
        if (isVideo) { el.preload = 'metadata'; el.muted = true; el.onloadedmetadata = () => done(el.videoWidth, el.videoHeight); }
        else el.onload = () => done(el.naturalWidth, el.naturalHeight);
        el.onerror = () => done(0, 0);
        setTimeout(() => done(0, 0), 15000);
        el.src = url;
    });
}

async function handleHubUpload(e) {
    e.preventDefault();
    if (!isAdminLoggedIn) { showNotification('Admin only', 'Only admins can upload to the Fitness Hub.', true); return; }
    hubError('');
    const files = Array.from($('hub-file').files);
    if (files.length === 0) { hubError('Please choose at least one photo or video.'); return; }
    if (files.length > HUB_MAX_FILES) { hubError(`Please upload at most ${HUB_MAX_FILES} files at a time.`); return; }
    const bad = files.find(f => !/^(image|video)\//.test(f.type));
    if (bad) { hubError(`"${bad.name}" is not a photo or video.`); return; }
    const big = files.find(f => f.size > HUB_MAX_FILE_BYTES);
    if (big) { hubError(`"${big.name}" is larger than 100 GB.`); return; }

    // Local mode only: ask the browser to keep the files and check there is room (the server checks its own disk).
    if (!cloud()) try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (x) {}
    if (!cloud()) try {
        const est = await navigator.storage.estimate();
        const free = (est.quota || Infinity) - (est.usage || 0);
        const need = files.reduce((s, f) => s + f.size, 0);
        if (need > free) { hubError(`Not enough free storage in this browser: ${fmtBytes(Math.max(0, free))} available, but ${fmtBytes(need)} selected. Free up disk space or upload fewer files.`); renderHubStorage(); return; }
    } catch (x) { /* estimate unsupported: just try */ }

    const btn = $('hub-upload-btn');
    btn.disabled = true;
    const title = $('hub-title').value.trim(), caption = $('hub-caption').value.trim(), pinned = $('hub-pin').checked;
    const ratio = HUB_RATIOS.includes($('hub-ratio').value) ? $('hub-ratio').value : 'auto';
    const fit = HUB_FITS.includes($('hub-fit').value) ? $('hub-fit').value : 'contain';
    const quality = $('hub-quality').value;
    let ok = 0, failed = [];
    for (let i = 0; i < files.length; i++) {
        const f = files[i];
        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> SAVING ${i + 1}/${files.length} (${fmtBytes(f.size)})...`;
        try {
            const isVideo = f.type.startsWith('video/');
            let blob = f, dims;
            if (!isVideo && quality !== 'original') {
                const r = await hubCompressImage(f, quality === 'hd' ? 3840 : 1280, quality === 'hd' ? 0.92 : 0.82);
                blob = r.blob; dims = { w: r.w, h: r.h };
            } else dims = await hubProbe(f, isVideo);
            const rec = {
                id: 'H' + Date.now() + Math.floor(Math.random() * 1000), type: isVideo ? 'video' : 'image', mime: blob.type || f.type,
                title: files.length > 1 && title ? `${title} ${i + 1}` : title, caption, ts: new Date().toISOString(), pinned,
                ratio, fit, w: dims.w, h: dims.h, blob
            };
            if (cloud()) {
                await cloud().uploadPost(blob, { name: f.name, title: rec.title, caption, pinned, ratio, fit, w: dims.w, h: dims.h },
                    pr => { btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> UPLOADING ${i + 1}/${files.length} &middot; ${Math.round(pr * 100)}%`; });
            } else {
                await hubPutDb(rec);
                hubPosts.push({ ...rec, url: URL.createObjectURL(blob) });
            }
            ok++;
        } catch (err) {
            console.error(err);
            failed.push(f.name + (err && err.name === 'QuotaExceededError' ? ' (storage full)' : err && err.message && cloud() ? ' (' + err.message + ')' : ''));
        }
    }
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> PUBLISH TO FITNESS HUB';
    if (failed.length) hubError('Could not save: ' + failed.join(', '));
    if (ok) {
        $('hub-file').value = ''; $('hub-title').value = ''; $('hub-caption').value = ''; $('hub-pin').checked = false; onHubFilesChosen($('hub-file'));
        showNotification('Published', `${ok} item${ok === 1 ? '' : 's'} added to the Fitness Hub.`);
    }
    startHubWatchers();
    renderHubAdminList();
    renderHub();
}

function renderHubAdminList() {
    const box = $('hub-admin-list');
    if (!box) return;
    renderHubStorage();
    const list = hubPosts.slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || new Date(b.ts) - new Date(a.ts));
    box.innerHTML = list.length === 0
        ? '<p class="col-span-full text-xs text-gray-500 text-center py-4">Nothing published yet.</p>'
        : list.map(p => {
            const s = social(p.id), id = esc(p.id);
            return `<div class="flex items-center gap-3 p-2.5 rounded-xl bg-black/40 border border-gray-800">
                <div class="w-16 h-16 rounded-lg overflow-hidden bg-black shrink-0 relative">${p.type === 'video' ? `<video src="${p.url}#t=0.1" muted preload="metadata" class="w-full h-full object-cover"></video><i class="fa-solid fa-play absolute inset-0 m-auto w-fit h-fit text-white text-xs drop-shadow"></i>` : `<img src="${p.url}" alt="" class="w-full h-full object-cover">`}</div>
                <div class="min-w-0 flex-1">
                    <p class="text-xs font-black text-white truncate">${esc(p.title || '(no title)')}</p>
                    <p class="text-[10px] text-gray-500">${hubAgo(p.ts)} &middot; ${fmtBytes(p.size || (p.blob ? p.blob.size : 0))}${p.w ? ' &middot; ' + p.w + '&times;' + p.h : ''}</p>
                    <p class="text-[10px] text-gray-400 mt-0.5"><i class="fa-solid fa-heart text-red-400"></i> ${s.likes.length} &nbsp;<i class="fa-solid fa-comment text-cyan-400"></i> ${s.comments.length} &nbsp;<i class="fa-solid fa-paper-plane text-green-400"></i> ${s.shares}</p>
                    <div class="flex gap-1.5 mt-1.5">
                        <select onchange="updateHubPost('${id}','ratio',this.value)" class="hub-sel hub-sel-sm" title="Frame shape">${[['auto','Original'],['4/5','Portrait 4:5'],['9/16','Tall 9:16'],['1/1','Square 1:1'],['4/3','Landscape 4:3'],['16/9','Landscape 16:9']].map(([v, l]) => `<option value="${v}" ${(p.ratio || 'auto') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
                        <select onchange="updateHubPost('${id}','fit',this.value)" class="hub-sel hub-sel-sm" title="Fit"><option value="contain" ${(p.fit || 'contain') === 'contain' ? 'selected' : ''}>Whole</option><option value="cover" ${p.fit === 'cover' ? 'selected' : ''}>Fill</option></select>
                    </div>
                </div>
                <div class="flex flex-col gap-1.5 shrink-0">
                    <button onclick="toggleHubPin('${id}')" class="px-2 py-1 rounded-md text-[10px] font-black ${p.pinned ? 'bg-amber-500 text-black' : 'bg-gray-800 text-gray-300'}" title="Pin to top"><i class="fa-solid fa-thumbtack"></i></button>
                    <button onclick="deleteHubPost('${id}')" class="px-2 py-1 rounded-md text-[10px] font-black bg-red-500/15 text-red-400 hover:bg-red-500/30" title="Delete"><i class="fa-solid fa-trash-can"></i></button>
                </div>
            </div>`;
        }).join('');
}

// Admin: change how a post is framed (portrait / square / landscape, whole or filled) at any time.
async function updateHubPost(id, key, val) {
    if (!isAdminLoggedIn) return;
    const p = hubPosts.find(x => x.id === id); if (!p) return;
    if (key === 'ratio' && !HUB_RATIOS.includes(val)) return;
    if (key === 'fit' && !HUB_FITS.includes(val)) return;
    const old = p[key];
    p[key] = val;
    try { if (cloud()) await cloud().updatePost(id, { [key]: val }); else { const { url, ...rec } = p; await hubPutDb(rec); } } catch (e) { p[key] = old; showNotification('Error', e.message || 'Could not update the post.', true); }
    renderHubAdminList(); renderHub();
}

async function toggleHubPin(id) {
    if (!isAdminLoggedIn) return;
    const p = hubPosts.find(x => x.id === id); if (!p) return;
    p.pinned = !p.pinned;
    try { if (cloud()) await cloud().updatePost(id, { pinned: p.pinned }); else { const { url, ...rec } = p; await hubPutDb(rec); } } catch (e) { p.pinned = !p.pinned; showNotification('Error', e.message || 'Could not update the post.', true); }
    renderHubAdminList(); renderHub();
}

async function deleteHubPost(id) {
    if (!isAdminLoggedIn) return;
    const p = hubPosts.find(x => x.id === id);
    if (!p || !confirm(`Delete "${p.title || 'this post'}"? Its likes and comments will be removed too.`)) return;
    try { if (cloud()) await cloud().deletePost(id); else await hubDeleteDb(id); } catch (e) { showNotification('Error', e.message || 'Could not delete the post.', true); return; }
    if (!cloud()) URL.revokeObjectURL(p.url);
    hubPosts = hubPosts.filter(x => x.id !== id);
    if (hubWatchers[id]) { hubWatchers[id](); delete hubWatchers[id]; }
    delete hubSocial[id]; saveHubSocial();
    if (hubOpenId === id) closeHubPost();
    renderHubAdminList(); renderHub();
    showNotification('Deleted', 'Post removed from the Fitness Hub.');
}

// Load posts once the page is ready so the admin list is populated as soon as the panel opens.
window.addEventListener('load', () => { loadHub().then(() => { renderHubAdminList(); }); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && hubOpenId) closeHubPost(); });
