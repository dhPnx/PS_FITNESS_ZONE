<?php
// Run once in the browser: http://localhost/ps-fitness/api/setup.php  - creates the database, tables and starting data.
require __DIR__ . '/hub_lib.php';
const PS_START_ADMIN_PASSWORD = 'ChangeMe-12345';   // starting admin password (stored hashed in the database)
header('Content-Type: text/html; charset=utf-8');
$log = [];
try {
    $pdo = db(true);
    // Live-website safety: once installed, setup can only be re-run from the server PC itself.
    $isLocal = in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true);
    try { $already = setting_get($pdo, 'admin_hash') !== null; } catch (Throwable $e) { $already = false; }
    if ($already && !$isLocal) { http_response_code(403); exit('Setup is locked. It is already installed.'); }
    foreach (ps_schema($PS['db_driver']) as $sql) $pdo->exec($sql);
    $log[] = 'Tables are ready.';
    hub_dirs(); $log[] = 'Upload folders are ready (uploads/hub for Fitness Hub photos and videos).';
    if (setting_get($pdo, 'admin_hash') === null) {
        setting_set($pdo, 'admin_hash', password_hash(PS_START_ADMIN_PASSWORD, PASSWORD_DEFAULT));
        setting_set($pdo, 'admin_default', '0');
        $log[] = 'Admin password set. Click the logo to log in. (You can change it in Admin Panel > Database & Security.)';
    } elseif (isset($_GET['reset_admin']) && in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true)) {
        // Forgot the admin password? Open  http://localhost/ps-fitness/api/setup.php?reset_admin=1  ON THE SERVER PC to set it back.
        setting_set($pdo, 'admin_hash', password_hash(PS_START_ADMIN_PASSWORD, PASSWORD_DEFAULT));
        setting_set($pdo, 'admin_default', '0'); setting_set($pdo, 'login_fails', '0'); setting_set($pdo, 'login_lock_until', '0');
        $log[] = 'Admin password was reset to the starting password.';
    }
    if (setting_get($pdo, 'data_version') === null) setting_set($pdo, 'data_version', '1');
    if (setting_get($pdo, 'seeded') === null) {
        $now = date('Y-m-d H:i:s');
        $pdo->prepare('INSERT INTO walkin_prices (id, name, amount, pos) VALUES (?,?,?,?)')->execute(['P-101', 'Standard Walk-In', 7.00, 0]);
        $drinks = [['D-101','Gorilla Turbo Zero (Fruit Overload) 250ml',4.00,'energy'],['D-102','Gorilla Turbo (Fruit Overload) 250ml',4.00,'energy'],
            ['D-103','Gorilla Shredd 325ml',5.00,'energy'],['D-104','Gorilla Fuel 325ml',3.00,'energy'],['D-105','Gorilla Hurricane (Bold Pomelo) 325ml',5.00,'fruit'],
            ['D-106','100 Plus Zero Sugar',2.50,'sport'],['D-107','Milo',2.00,'malt'],['D-108','Revive',2.00,'bottle'],['D-109','Red Bull',3.50,'energy'],['D-110','100 Plus (Bottle)',3.00,'sport']];
        $st = $pdo->prepare('INSERT INTO drinks (id, name, qty, price, icon, pos) VALUES (?,?,?,?,?,?)');
        foreach ($drinks as $i => $d) $st->execute([$d[0], $d[1], 0, $d[2], $d[3], $i]);
        setting_set($pdo, 'seeded', '1');
        $log[] = 'Added the Standard Walk-In rate and 10 drinks (stock 0).';
    } else $log[] = 'Starting data already exists (nothing changed).';
    $ok = true;
} catch (Throwable $e) { $ok = false; $log[] = 'FAILED: ' . $e->getMessage(); }
?><!doctype html><meta charset="utf-8"><title>PS FITNESS ZONE - Database setup</title>
<body style="font-family:system-ui;background:#0b1220;color:#e5e7eb;max-width:640px;margin:40px auto;padding:0 16px">
<h2><?= $ok ? '✅ Database ready' : '❌ Setup problem' ?></h2>
<ul><?php foreach ($log as $l) echo '<li>' . htmlspecialchars($l) . '</li>'; ?></ul>
<?php if ($ok): ?><p><a style="color:#22d3ee" href="../index.html">Open PS FITNESS ZONE</a></p><?php
else: ?><p>Check that <b>MySQL</b> is started in the XAMPP Control Panel and that <code>api/config.php</code> has the right user/password.</p><?php endif; ?>
</body>
