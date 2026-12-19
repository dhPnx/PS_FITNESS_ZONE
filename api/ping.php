<?php
require __DIR__ . '/bootstrap.php';
try {
    $pdo = db();
    $v = setting_get($pdo, 'data_version');
    if ($v === null && setting_get($pdo, 'admin_hash') === null) fail(503, 'Database is empty. Open api/setup.php once.');
    json_out(['ok' => true, 'version' => (int)$v, 'admin' => is_admin()]);
} catch (PDOException $e) {
    fail(503, 'Tables missing. Open api/setup.php once.');
}
