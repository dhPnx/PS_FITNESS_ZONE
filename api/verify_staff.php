<?php
// Checks a scanned staff QR code on the server, so the list of staff codes never reaches the kiosk browser.
require __DIR__ . '/store.php';
$pdo = db(); $b = require_post();
$code = strtoupper(trim((string)($b['code'] ?? '')));
if ($code === '') json_out(['ok' => false]);
$s = $pdo->prepare('SELECT code, name FROM staff_badges WHERE UPPER(code) = ?'); $s->execute([$code]);
$r = $s->fetch();
if (!$r) { usleep(300000); json_out(['ok' => false]); }
json_out(['ok' => true, 'code' => $r['code'], 'name' => $r['name']]);
