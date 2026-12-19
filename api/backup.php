<?php
// Admin only. ?format=json (default) or ?format=sql  - downloads every table.
require __DIR__ . '/store.php';
require_admin();
$pdo = db(); $fmt = ($_GET['format'] ?? 'json') === 'sql' ? 'sql' : 'json';
$stamp = date('Y-m-d_H-i');
if ($fmt === 'json') {
    $out = ['app' => 'ps-fitness-zone', 'exportedAt' => date('c'), 'version' => (int)(setting_get($pdo, 'data_version') ?? 0)];
    foreach (['members', 'logs', 'drinks', 'prices', 'staff'] as $c) $out[$c] = fetch_collection($pdo, $c);
    header('Content-Type: application/json; charset=utf-8');
    header("Content-Disposition: attachment; filename=\"ps-fitness-backup-$stamp.json\"");
    echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT); exit;
}
header('Content-Type: application/sql; charset=utf-8');
header("Content-Disposition: attachment; filename=\"ps-fitness-backup-$stamp.sql\"");
echo "-- PS FITNESS ZONE backup $stamp\nSET NAMES utf8mb4;\n\n";
$tables = array_map(fn($d) => $d['table'], array_values(ps_collections()));
foreach (['hub_users', 'hub_identities', 'hub_posts', 'hub_likes', 'hub_comments'] as $t) $tables[] = $t;   // Fitness Hub (media FILES are in the uploads folder - copy it too)
foreach ($tables as $t) {
     echo "DELETE FROM `$t`;\n";
    foreach ($pdo->query("SELECT * FROM $t") as $r) {
        $cols = implode(',', array_map(fn($c) => "`$c`", array_keys($r)));
        $vals = implode(',', array_map(fn($v) => $v === null ? 'NULL' : $pdo->quote((string)$v), array_values($r)));
        echo "INSERT INTO `$t` ($cols) VALUES ($vals);\n";
    }
    echo "\n";
}
