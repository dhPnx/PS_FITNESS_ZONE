/* Fitness Hub - connection to the MySQL database through the PHP files in /api (XAMPP).
   Handles member accounts (email + password), posts, media upload, likes and comments.
   If the PHP server is not reachable (file:// or XAMPP not running) it resolves to null and the Hub runs in local mode. */
window.hubCloudPromise = (async () => {
    const SELF = 'X-PS-Client';
    async function call(path, body) {
        let res;
        try {
            res = await fetch('api/' + path, body === undefined ? { credentials: 'same-origin', cache: 'no-store' }
                : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', [SELF]: '1' }, body: JSON.stringify(body) });
        } catch (e) { const err = new Error('No connection to the server.'); err.net = true; throw err; }
        let data = null;
        try { data = await res.json(); } catch (e) { const err = new Error('The PHP server was not found (is XAMPP running?).'); err.net = true; throw err; }
        if (!res.ok || data.ok === false) { const err = new Error(data.error || 'Server error'); err.status = res.status; err.data = data; throw err; }
        return data;
    }

    // Is the server there?
    let me;
    try { me = await call('hub_auth.php?action=me'); } catch (e) { return null; }

    let user = me.user || null, authCbs = [], postCbs = [], watchers = {}, feed = { v: -1, posts: [], social: {} }, resolveAuth;
    const authReady = new Promise(r => { resolveAuth = r; });
    const emitAuth = () => authCbs.forEach(cb => cb(user));
    const emitFeed = () => {
        postCbs.forEach(cb => cb(feed.posts));
        Object.keys(watchers).forEach(id => { const s = feed.social[id]; if (s) watchers[id].forEach(cb => cb({ likes: s.likes, comments: s.comments, shares: s.shares })); });
    };
    async function refresh(force) {
        try {
            const d = await call('hub.php?action=feed&v=' + (force ? -1 : feed.v));
            if (d.unchanged) return;
            feed = { v: d.v, posts: d.posts, social: d.social || {} };
            emitFeed();
        } catch (e) { /* offline: keep what we have */ }
    }
    setInterval(() => { if (document.visibilityState === 'visible') refresh(false); }, 8000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(false); });

    const hub = {
        server: true,
        authReady,
        onAuth(cb) { authCbs.push(cb); Promise.resolve().then(() => { cb(user); resolveAuth(); }); return () => { authCbs = authCbs.filter(x => x !== cb); }; },
        providers: me.providers || {},
        isAdminEmail: () => false,
        async signIn(email, password) { const d = await call('hub_auth.php', { action: 'login', email, password }); user = d.user; emitAuth(); return user; },
        async signUp(name, email, password) { const d = await call('hub_auth.php', { action: 'signup', name, email, password }); user = d.user; emitAuth(); return user; },
        async signInFirebase(token, name) { const d = await call('hub_auth.php', { action: 'firebase', token, name }); user = d.user; emitAuth(); return user; },
        async signOut() { await call('hub_auth.php', { action: 'logout' }); user = null; emitAuth(); },
        async reset() { throw new Error('Password reset by email is not available. Please ask the gym team to reset your password.'); },

        refresh,
        onPosts(cb) { postCbs.push(cb); if (feed.v >= 0) cb(feed.posts); },
        watch(postId, cb) {
            (watchers[postId] = watchers[postId] || []).push(cb);
            const s = feed.social[postId]; if (s) cb({ likes: s.likes, comments: s.comments, shares: s.shares });
            return () => { watchers[postId] = (watchers[postId] || []).filter(x => x !== cb); };
        },
        async setLike(postId, uid, on) { await call('hub.php', { action: 'like', post: postId, on: !!on }); refresh(true); },
        async addComment(postId, c) { const d = await call('hub.php', { action: 'comment', post: postId, text: c.text }); refresh(true); return d.comment; },
        async deleteComment(postId, cid) { await call('hub.php', { action: 'delete_comment', id: cid }); refresh(true); },
        async share(postId) { try { await call('hub.php', { action: 'share', post: postId }); refresh(true); } catch (e) { /* not important */ } },
        async getEmails(postId) { try { return (await call('hub.php?action=emails&post=' + encodeURIComponent(postId))).emails || {}; } catch (e) { return {}; } },
        async updatePost(id, fields) { await call('hub.php', { action: 'update_post', post: id, ...fields }); await refresh(true); },
        async deletePost(id) { await call('hub.php', { action: 'delete_post', post: id }); await refresh(true); },
        async stats(refresh) { return call('hub.php?action=stats' + (refresh ? '&refresh=1' : '')); },

        // Sends a photo/video in 4 MB pieces (each piece is retried a few times) and creates the post.
        async uploadPost(blob, meta, onProgress) {
            const st = await call('hub_upload.php?action=start', { name: meta.name || 'file', size: blob.size, mime: blob.type });
            const chunk = st.chunk || 4194304; let offset = 0;
            try {
                while (offset < blob.size) {
                    const part = blob.slice(offset, offset + chunk);
                    let tries = 0;
                    for (;;) {
                        try {
                            const res = await fetch(`api/hub_upload.php?action=chunk&id=${st.id}&offset=${offset}`, { method: 'POST', credentials: 'same-origin', headers: { [SELF]: '1', 'Content-Type': 'application/octet-stream' }, body: part });
                            const d = await res.json();
                            if (res.status === 409 && typeof d.have === 'number') { offset = d.have; break; }          // resume where the server is
                            if (!res.ok || d.ok === false) throw new Error(d.error || 'Upload error');
                            offset = d.have; break;
                        } catch (e) { if (++tries >= 4) throw e; await new Promise(r => setTimeout(r, 800 * tries)); }
                    }
                    if (onProgress) onProgress(Math.min(1, offset / blob.size));
                }
                const d = await call('hub_upload.php?action=complete', { id: st.id, meta });
                await refresh(true);
                return d.post;
            } catch (e) {
                try { await call('hub_upload.php?action=abort', { id: st.id }); } catch (x) {}
                throw e;
            }
        }
    };
    window.hubCloud = hub;
    await refresh(true);
    return hub;
})().then(h => { if (window.onHubCloudReady) window.onHubCloudReady(h); return h; });
