<?php
require __DIR__ . '/bootstrap.php';
$pdo = db();
if (($_GET['action'] ?? '') === 'status') json_out(['ok' => true, 'admin' => is_admin(), 'defaultPassword' => is_admin() && setting_get($pdo, 'admin_default') === '1']);
$b = require_post();
$action = $b['action'] ?? '';
start_session();

if ($action === 'login') {
    $lock = (int)(setting_get($pdo, 'login_lock_until') ?? 0);
    if ($lock > time()) fail(429, 'Too many wrong passwords. Try again in ' . ($lock - time()) . ' seconds.');
    $hash = setting_get($pdo, 'admin_hash') ?? '';
    if ($hash !== '' && password_verify((string)($b['password'] ?? ''), $hash)) {
        session_regenerate_id(true);
        $_SESSION['admin'] = true; $_SESSION['admin_at'] = time();
        setting_set($pdo, 'login_fails', '0');
        json_out(['ok' => true, 'defaultPassword' => setting_get($pdo, 'admin_default') === '1']);
    }
    $n = (int)(setting_get($pdo, 'login_fails') ?? 0) + 1;
    setting_set($pdo, 'login_fails', (string)$n);
    if ($n >= 5) { setting_set($pdo, 'login_lock_until', (string)(time() + 60)); setting_set($pdo, 'login_fails', '0'); }
    usleep(400000);
    fail(401, 'Wrong password.');
}
if ($action === 'logout') { $_SESSION = []; session_destroy(); json_out(['ok' => true]); }
if ($action === 'change_password') {
    require_admin();
    $old = (string)($b['oldPassword'] ?? ''); $new = (string)($b['newPassword'] ?? '');
    if (!password_verify($old, setting_get($pdo, 'admin_hash') ?? '')) fail(403, 'Current password is wrong.');
    if (mb_strlen($new) < 8) fail(400, 'New password must be at least 8 characters.');
    if ($new === 'admin123') fail(400, 'Choose a different password.');
    setting_set($pdo, 'admin_hash', password_hash($new, PASSWORD_DEFAULT));
    setting_set($pdo, 'admin_default', '0');
    json_out(['ok' => true]);
}
fail(400, 'Unknown action.');
