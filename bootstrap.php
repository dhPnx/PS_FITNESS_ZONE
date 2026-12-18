<?php
// Shared helpers for every API file: config, database connection, JSON output, admin session.
declare(strict_types=1);
$PS = require __DIR__ . '/config.php';
if (is_file(__DIR__ . '/config.local.php')) $PS = array_merge($PS, require __DIR__ . '/config.local.php');
date_default_timezone_set($PS['timezone']);
require_once __DIR__ . '/schema.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function json_out($data, int $code = 200): void {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}
function fail(int $code, string $msg): void { json_out(['ok' => false, 'error' => $msg], $code); }

function db(bool $createDb = false): PDO {
    global $PS;
    static $pdo = null;
    if ($pdo && !$createDb) return $pdo;
    try {
        if ($PS['db_driver'] === 'sqlite') {
            $pdo = new PDO('sqlite:' . $PS['sqlite_file']);
        } else {
            $base = "mysql:host={$PS['db_host']};port={$PS['db_port']};charset=utf8mb4";
            $opt = [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                    PDO::ATTR_EMULATE_PREPARES => false, PDO::MYSQL_ATTR_FOUND_ROWS => true];
            if ($createDb) {
                $pdo = new PDO($base, $PS['db_user'], $PS['db_pass'], $opt);
                $n = str_replace('`', '', $PS['db_name']);
                $pdo->exec("CREATE DATABASE IF NOT EXISTS `$n` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
            }
            $pdo = new PDO($base . ';dbname=' . $PS['db_name'], $PS['db_user'], $PS['db_pass'], $opt);
            $pdo->exec("SET time_zone = '" . date('P') . "'");
            return $pdo;
        }
        $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    } catch (Throwable $e) {
        fail(503, 'Database not reachable. Start MySQL in XAMPP, then open api/setup.php once.');
    }
    return $pdo;
}

/* ---------- admin session ---------- */
function start_session(): void {
    global $PS;
    if (session_status() === PHP_SESSION_ACTIVE) return;
    session_name('psfz_admin');
    session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax',
        'secure' => !empty($_SERVER['HTTPS'])]);
    session_start();
    if (!empty($_SESSION['admin_at']) && time() - $_SESSION['admin_at'] > $PS['session_hours'] * 3600) $_SESSION = [];
}
function is_admin(): bool { start_session(); return !empty($_SESSION['admin']); }
function require_admin(): void { if (!is_admin()) fail(401, 'Admin login required.'); }
function require_post(): array {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') fail(405, 'POST only.');
    if (($_SERVER['HTTP_X_PS_CLIENT'] ?? '') !== '1') fail(403, 'Bad request.');   // blocks cross-site form posts
    $body = json_decode(file_get_contents('php://input') ?: '', true);
    return is_array($body) ? $body : [];
}

function setting_get(PDO $pdo, string $k): ?string {
    $s = $pdo->prepare('SELECT v FROM settings WHERE k = ?'); $s->execute([$k]);
    $r = $s->fetch(); return $r ? $r['v'] : null;
}
function setting_set(PDO $pdo, string $k, string $v): void {
    $u = $pdo->prepare('UPDATE settings SET v = ? WHERE k = ?'); $u->execute([$v, $k]);
    if ($u->rowCount() === 0) { $i = $pdo->prepare('INSERT INTO settings (k, v) VALUES (?, ?)'); $i->execute([$k, $v]); }
}
function bump_version(PDO $pdo): int {
    $n = (int)(setting_get($pdo, 'data_version') ?? 0) + 1;
    setting_set($pdo, 'data_version', (string)$n);
    return $n;
}
