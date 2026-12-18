<?php
// Shared helpers for the Fitness Hub API: member accounts (own login, no Firebase), cookies, upload folders.
require_once __DIR__ . '/bootstrap.php';

const HUB_COOKIE = 'psfz_hub';
const HUB_SESSION_DAYS = 30;
const HUB_MAX_BYTES = 107374182400;            // 100 GB per file
const HUB_TYPES = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/gif' => 'gif',
                   'video/mp4' => 'mp4', 'video/webm' => 'webm', 'video/quicktime' => 'mov', 'video/x-m4v' => 'm4v'];

function hub_root(): string { return dirname(__DIR__) . '/uploads'; }
function hub_dirs(): array {
    $root = hub_root(); $media = $root . '/hub'; $tmp = $root . '/tmp';
    foreach ([$root, $media, $tmp] as $d) if (!is_dir($d)) @mkdir($d, 0775, true);
    // Media may be viewed but never executed; the temp folder is closed.
    $rules = [
        $root . '/.htaccess' => "Options -Indexes\n<IfModule mod_php.c>\n    php_flag engine off\n</IfModule>\n<IfModule mod_php7.c>\n    php_flag engine off\n</IfModule>\n<IfModule mod_php8.c>\n    php_flag engine off\n</IfModule>\nRemoveHandler .php .phtml .php3 .php4 .php5 .php7 .phps\nRemoveType .php .phtml\n<FilesMatch \"(?i)\\.(php|phtml|phar|pl|cgi|sh|html?|js)$\">\n    Require all denied\n</FilesMatch>\n",
        $tmp . '/.htaccess' => "Require all denied\n",
    ];
    foreach ($rules as $f => $c) if (!is_file($f)) @file_put_contents($f, $c);
    return [$media, $tmp];
}

function hub_input(): array { return require_post(); }

function hub_set_cookie(string $value, int $expires): void {
    setcookie(HUB_COOKIE, $value, ['expires' => $expires, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax', 'secure' => !empty($_SERVER['HTTPS'])]);
}
function hub_login_user(PDO $pdo, int $uid): void {
    $tok = bin2hex(random_bytes(32));
    $pdo->prepare('DELETE FROM hub_sessions WHERE expires < ?')->execute([time()]);
    $pdo->prepare('INSERT INTO hub_sessions (token_hash, user_id, expires) VALUES (?,?,?)')->execute([hash('sha256', $tok), $uid, time() + HUB_SESSION_DAYS * 86400]);
    hub_set_cookie($tok, time() + HUB_SESSION_DAYS * 86400);
}
function hub_logout(PDO $pdo): void {
    $tok = $_COOKIE[HUB_COOKIE] ?? '';
    if ($tok !== '') $pdo->prepare('DELETE FROM hub_sessions WHERE token_hash = ?')->execute([hash('sha256', $tok)]);
    hub_set_cookie('', time() - 3600);
}
// The signed-in member (or null).
function hub_user(PDO $pdo): ?array {
    static $cache = false; if ($cache !== false) return $cache;
    $tok = $_COOKIE[HUB_COOKIE] ?? '';
    if (!preg_match('/^[a-f0-9]{64}$/', $tok)) return $cache = null;
    $s = $pdo->prepare('SELECT u.id, u.name, u.email FROM hub_sessions s JOIN hub_users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires > ?');
    $s->execute([hash('sha256', $tok), time()]);
    return $cache = ($s->fetch() ?: null);
}
function hub_user_json(?array $u): ?array {
    return $u ? ['uid' => (string)$u['id'], 'name' => $u['name'], 'email' => $u['email'], 'photo' => '', 'provider' => 'password'] : null;
}
function hub_require_user(PDO $pdo): array { $u = hub_user($pdo); if (!$u) fail(401, 'Please sign in first.'); return $u; }

function hub_bump(PDO $pdo): int {
    $n = (int)(setting_get($pdo, 'hub_version') ?? 0) + 1; setting_set($pdo, 'hub_version', (string)$n); return $n;
}
function hub_iso(string $dt): string { return (new DateTime($dt))->format('Y-m-d\TH:i:sP'); }
function hub_post_json(array $r): array {
    return ['id' => $r['id'], 'type' => $r['type'], 'mime' => $r['mime'], 'title' => $r['title'], 'caption' => (string)$r['caption'],
        'ts' => hub_iso($r['created_at']), 'pinned' => (bool)(int)$r['pinned'], 'ratio' => $r['ratio'], 'fit' => $r['fit'],
        'w' => (int)$r['w'], 'h' => (int)$r['h'], 'size' => (int)$r['size'], 'url' => 'uploads/hub/' . $r['file']];
}
function hub_clean_text(string $s, int $max): string {
    $s = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', '', $s) ?? '';
    return mb_substr(trim($s), 0, $max);
}


// ---------------------------------------------------------------------------------------------
// Storage plan. The quota is controlled from the provider's Owner Console through a hidden,
// signed server-to-server link (HMAC). Customers cannot change it and never see the link.
// ---------------------------------------------------------------------------------------------
function hub_used_bytes(PDO $pdo): int { return (int)$pdo->query('SELECT COALESCE(SUM(size),0) FROM hub_posts')->fetchColumn(); }

function hub_http_post_json(string $url, array $data, int $timeout = 4): ?array {
    $body = json_encode($data); $raw = null;
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $timeout,
            CURLOPT_CONNECTTIMEOUT => $timeout, CURLOPT_HTTPHEADER => ['Content-Type: application/json'], CURLOPT_FOLLOWLOCATION => false]);
        $raw = curl_exec($ch); curl_close($ch);
    } elseif (ini_get('allow_url_fopen')) {
        $ctx = stream_context_create(['http' => ['method' => 'POST', 'header' => "Content-Type: application/json\r\n", 'content' => $body, 'timeout' => $timeout, 'ignore_errors' => true]]);
        $raw = @file_get_contents($url, false, $ctx);
    }
    $j = is_string($raw) ? json_decode($raw, true) : null;
    return is_array($j) ? $j : null;
}

/** Current plan: ['quota' => bytes (0 = unlimited), 'status' => active|suspended, 'linked' => bool]. Cached 60 s. */
function hub_quota(PDO $pdo, bool $force = false): array {
    global $PS; $st = $PS['storage'] ?? [];
    $url = rtrim((string)($st['owner_url'] ?? ''), '/'); $key = (string)($st['license_key'] ?? ''); $secret = (string)($st['secret'] ?? '');
    if ($url === '' || $key === '' || $secret === '') {
        return ['quota' => (int)round(((float)($st['default_gb'] ?? 0)) * 1073741824), 'status' => 'active', 'linked' => false, 'synced' => null];
    }
    $at = (int)(setting_get($pdo, 'stor_at') ?? 0); $tried = (int)(setting_get($pdo, 'stor_try') ?? 0);
    $fresh = $at > 0 && time() - $at < 60;
    if (($force || !$fresh) && time() - $tried >= ($force ? 3 : 20)) {
        setting_set($pdo, 'stor_try', (string)time());
        $ts = time(); $used = hub_used_bytes($pdo);
        $r = hub_http_post_json($url . '/api/license.php', ['key' => $key, 'ts' => $ts, 'used' => $used, 'sig' => hash_hmac('sha256', "$key|$ts|$used", $secret)]);
        if ($r && !empty($r['ok']) && (int)($r['ts'] ?? 0) === $ts) {
            $q = (int)($r['quota'] ?? 0); $s = (string)($r['status'] ?? 'suspended');
            if (hash_equals(hash_hmac('sha256', "$key|$q|$s|$ts", $secret), (string)($r['sig'] ?? ''))) {
                setting_set($pdo, 'stor_quota', (string)$q); setting_set($pdo, 'stor_status', $s === 'active' ? 'active' : 'suspended'); setting_set($pdo, 'stor_at', (string)time());
            }
        }
    }
    $q = setting_get($pdo, 'stor_quota');
    if ($q === null) return ['quota' => (int)round(((float)($st['default_gb'] ?? 0)) * 1073741824), 'status' => 'active', 'linked' => true, 'synced' => null];   // never reached the provider yet
    return ['quota' => (int)$q, 'status' => setting_get($pdo, 'stor_status') === 'suspended' ? 'suspended' : 'active', 'linked' => true, 'synced' => (int)(setting_get($pdo, 'stor_at') ?? 0)];
}
function hub_fmt_bytes(float $b): string {
    foreach (['bytes', 'KB', 'MB', 'GB', 'TB'] as $i => $u) { if ($b < 1024 || $u === 'TB') return ($i ? round($b, 2) : (int)$b) . ' ' . $u; $b /= 1024; }
    return '';
}
/** Fails the request (HTTP 413 / 403) if $extra more bytes may not be stored. */
function hub_require_room(PDO $pdo, int $extra): void {
    $q = hub_quota($pdo);
    if ($q['status'] === 'suspended') fail(403, 'Uploads are paused for this account. Please contact your service provider.');
    if ($q['quota'] > 0) {
        $used = hub_used_bytes($pdo);
        if ($used + $extra > $q['quota']) fail(413, 'Storage is full (' . hub_fmt_bytes($used) . ' of ' . hub_fmt_bytes($q['quota']) . ' used). Please contact your service provider to add more storage.');
    }
}
