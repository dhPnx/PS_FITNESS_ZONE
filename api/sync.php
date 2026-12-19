<?php
// Receives only what changed: {changes:{members:{upsert:[...],delete:[ids]}, logs:{...}, ...}}
require __DIR__ . '/store.php';
$pdo = db(); $admin = is_admin();
$b = require_post();
$changes = is_array($b['changes'] ?? null) ? $b['changes'] : [];
$defs = ps_collections();
$pdo->beginTransaction();
try {
    $count = 0;
    foreach ($changes as $coll => $ch) {
        if (!isset($defs[$coll]) || !is_array($ch)) continue;
        $up = is_array($ch['upsert'] ?? null) ? $ch['upsert'] : [];
        $del = is_array($ch['delete'] ?? null) ? $ch['delete'] : [];
        $key = $defs[$coll]['key']; $t = $defs[$coll]['table']; $kc = $defs[$coll]['cols'][$key][0];
        if (!$admin) {
            // The public kiosk may only (a) add attendance/walk-in logs and (b) lower drink stock.
            if (!in_array($coll, ['logs', 'drinks'], true) || $del) throw new RuntimeException('Admin login required for this change.', 401);
            if (count($up) > 25) throw new RuntimeException('Too many changes at once.', 400);
        }
        foreach ($up as $item) {
            if (!is_array($item) || empty($item[$key])) continue;
            $s = $pdo->prepare("SELECT * FROM $t WHERE $kc = ?"); $s->execute([$item[$key]]); $ex = $s->fetch() ?: null;
            if (!$admin) {
                if ($coll === 'logs') {
                    if ($ex !== null) continue;                      // existing logs are never changed by the kiosk
                    if (!in_array($item['type'] ?? '', ['Walk-In', 'Drinks', 'Member', 'Not Found'], true)) throw new RuntimeException('Bad log type.', 400);
                } else {                                              // drinks
                    if ($ex === null) throw new RuntimeException('Admin login required to add drinks.', 401);
                    $newQty = min((int)$ex['qty'], max(0, (int)($item['qty'] ?? 0)));
                    $item = row_to_item('drinks', $ex); $item['qty'] = $newQty; $item['_pos'] = (int)$ex['pos'];
                }
            }
            save_item($pdo, $coll, $item, $ex);
            $count++;
        }
        foreach ($del as $id) { delete_item($pdo, $coll, (string)$id); $count++; }
    }
    $v = $count ? bump_version($pdo) : (int)(setting_get($pdo, 'data_version') ?? 0);
    $pdo->commit();
    json_out(['ok' => true, 'version' => $v, 'changed' => $count]);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    $c = $e->getCode(); $http = in_array($c, [400, 401, 403], true) ? $c : 400;
    fail($http, $e instanceof PDOException ? 'Database error while saving.' : $e->getMessage());
}
