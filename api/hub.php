<?php
// Fitness Hub content: feed (posts + likes + comments), like, comment, share, admin edit/delete.
require __DIR__ . '/hub_lib.php';
$pdo = db();

if (($_GET['action'] ?? '') === 'feed') {
    $ver = (int)(setting_get($pdo, 'hub_version') ?? 0);
    if (isset($_GET['v']) && (int)$_GET['v'] === $ver && !isset($_GET['force'])) json_out(['ok' => true, 'v' => $ver, 'unchanged' => true]);
    $posts = []; $social = [];
    foreach ($pdo->query('SELECT * FROM hub_posts ORDER BY created_at DESC') as $r) { $posts[] = hub_post_json($r); $social[$r['id']] = ['likes' => [], 'comments' => [], 'shares' => (int)$r['shares']]; }
    foreach ($pdo->query('SELECT post_id, user_id FROM hub_likes') as $r) if (isset($social[$r['post_id']])) $social[$r['post_id']]['likes'][] = (string)$r['user_id'];
    $q = 'SELECT c.id, c.post_id, c.user_id, c.text, c.ts, u.name, (SELECT provider FROM hub_identities i WHERE i.user_id = c.user_id LIMIT 1) AS provider FROM hub_comments c LEFT JOIN hub_users u ON u.id = c.user_id ORDER BY c.ts, c.id';
    foreach ($pdo->query($q) as $r) if (isset($social[$r['post_id']]))
        $social[$r['post_id']]['comments'][] = ['id' => $r['id'], 'uid' => (string)$r['user_id'], 'name' => $r['name'] ?? 'Member', 'photo' => '', 'text' => $r['text'], 'ts' => (int)$r['ts'], 'provider' => $r['provider'] ?: 'password'];
    json_out(['ok' => true, 'v' => $ver, 'posts' => $posts, 'social' => (object)$social]);
}
if (($_GET['action'] ?? '') === 'emails') {          // admin only: who wrote each comment
    require_admin();
    $s = $pdo->prepare('SELECT c.id, u.email FROM hub_comments c JOIN hub_users u ON u.id = c.user_id WHERE c.post_id = ?');
    $s->execute([(string)($_GET['post'] ?? '')]);
    $m = []; foreach ($s->fetchAll() as $r) $m[$r['id']] = $r['email'];
    json_out(['ok' => true, 'emails' => (object)$m]);
}
if (($_GET['action'] ?? '') === 'stats') {            // admin only: storage used / free on the server
    require_admin(); [$media] = hub_dirs();
    $used = (int)$pdo->query('SELECT COALESCE(SUM(size),0) FROM hub_posts')->fetchColumn();
    $free = @disk_free_space($media);
    json_out(['ok' => true, 'used' => $used, 'free' => $free === false ? null : (float)$free, 'posts' => (int)$pdo->query('SELECT COUNT(*) FROM hub_posts')->fetchColumn(),
              'members' => (int)$pdo->query('SELECT COUNT(*) FROM hub_users')->fetchColumn()] + ['plan' => (function () use ($pdo) { $q = hub_quota($pdo, !empty($_GET['refresh'])); return ['quota' => $q['quota'], 'status' => $q['status'], 'linked' => $q['linked']]; })()]);
}

$b = hub_input();
$action = $b['action'] ?? '';
$post = (string)($b['post'] ?? '');
$postExists = function (string $id) use ($pdo): bool { $s = $pdo->prepare('SELECT 1 FROM hub_posts WHERE id = ?'); $s->execute([$id]); return (bool)$s->fetch(); };

if ($action === 'like') {
    $u = hub_require_user($pdo);
    if (!$postExists($post)) fail(404, 'That post no longer exists.');
    if (!empty($b['on'])) {
        $s = $pdo->prepare('SELECT 1 FROM hub_likes WHERE post_id = ? AND user_id = ?'); $s->execute([$post, $u['id']]);
        if (!$s->fetch()) $pdo->prepare('INSERT INTO hub_likes (post_id, user_id, created_at) VALUES (?,?,?)')->execute([$post, $u['id'], date('Y-m-d H:i:s')]);
    } else $pdo->prepare('DELETE FROM hub_likes WHERE post_id = ? AND user_id = ?')->execute([$post, $u['id']]);
    json_out(['ok' => true, 'v' => hub_bump($pdo)]);
}
if ($action === 'comment') {
    $u = hub_require_user($pdo);
    if (!$postExists($post)) fail(404, 'That post no longer exists.');
    $text = hub_clean_text((string)($b['text'] ?? ''), 200);
    if ($text === '') fail(400, 'Please write a comment.');
    $s = $pdo->prepare('SELECT COUNT(*) FROM hub_comments WHERE user_id = ? AND ts > ?'); $s->execute([$u['id'], (int)(microtime(true) * 1000) - 60000]);
    if ((int)$s->fetchColumn() >= 10) fail(429, 'Slow down a little - too many comments in a minute.');
    $id = 'C' . bin2hex(random_bytes(8));
    $ts = (int)(microtime(true) * 1000);
    $pdo->prepare('INSERT INTO hub_comments (id, post_id, user_id, text, ts) VALUES (?,?,?,?,?)')->execute([$id, $post, $u['id'], $text, $ts]);
    json_out(['ok' => true, 'v' => hub_bump($pdo), 'comment' => ['id' => $id, 'uid' => (string)$u['id'], 'name' => $u['name'], 'photo' => '', 'text' => $text, 'ts' => $ts, 'provider' => 'password']]);
}
if ($action === 'delete_comment') {
    $id = (string)($b['id'] ?? '');
    $s = $pdo->prepare('SELECT user_id FROM hub_comments WHERE id = ?'); $s->execute([$id]); $c = $s->fetch();
    if (!$c) json_out(['ok' => true]);
    $u = hub_user($pdo);
    if (!is_admin() && !($u && (int)$u['id'] === (int)$c['user_id'])) fail(403, 'Only the author or the gym admin can delete this comment.');
    $pdo->prepare('DELETE FROM hub_comments WHERE id = ?')->execute([$id]);
    json_out(['ok' => true, 'v' => hub_bump($pdo)]);
}
if ($action === 'share') {
    if (!$postExists($post)) fail(404, 'That post no longer exists.');
    $pdo->prepare('UPDATE hub_posts SET shares = shares + 1 WHERE id = ?')->execute([$post]);
    json_out(['ok' => true, 'v' => hub_bump($pdo)]);
}
if ($action === 'update_post') {                      // admin: frame shape, fit, pin, title, caption
    require_admin();
    $sets = []; $vals = [];
    if (isset($b['ratio'])) { if (!in_array($b['ratio'], ['auto', '4/5', '9/16', '1/1', '4/3', '16/9'], true)) fail(400, 'Bad frame shape.'); $sets[] = 'ratio = ?'; $vals[] = $b['ratio']; }
    if (isset($b['fit']))   { if (!in_array($b['fit'], ['contain', 'cover'], true)) fail(400, 'Bad fit.'); $sets[] = 'fit = ?'; $vals[] = $b['fit']; }
    if (isset($b['pinned'])) { $sets[] = 'pinned = ?'; $vals[] = $b['pinned'] ? 1 : 0; }
    if (isset($b['title']))  { $sets[] = 'title = ?'; $vals[] = hub_clean_text((string)$b['title'], 200); }
    if (isset($b['caption'])) { $sets[] = 'caption = ?'; $vals[] = hub_clean_text((string)$b['caption'], 2000); }
    if (!$sets) fail(400, 'Nothing to change.');
    $vals[] = $post;
    $pdo->prepare('UPDATE hub_posts SET ' . implode(', ', $sets) . ' WHERE id = ?')->execute($vals);
    json_out(['ok' => true, 'v' => hub_bump($pdo)]);
}
if ($action === 'delete_post') {
    require_admin();
    $s = $pdo->prepare('SELECT file FROM hub_posts WHERE id = ?'); $s->execute([$post]); $r = $s->fetch();
    if (!$r) json_out(['ok' => true]);
    $pdo->beginTransaction();
    foreach (['hub_likes', 'hub_comments'] as $t) $pdo->prepare("DELETE FROM $t WHERE post_id = ?")->execute([$post]);
    $pdo->prepare('DELETE FROM hub_posts WHERE id = ?')->execute([$post]);
    $pdo->commit();
    [$media] = hub_dirs(); $f = $media . '/' . basename($r['file']);
    if (is_file($f)) @unlink($f);
    json_out(['ok' => true, 'v' => hub_bump($pdo)]);
}
fail(400, 'Unknown action.');
