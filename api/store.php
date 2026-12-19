<?php
// Converts between the app's objects and database rows, and reads/writes them.
require_once __DIR__ . '/bootstrap.php';

function to_local_dt(string $iso): DateTime {
    try { $d = new DateTime($iso); } catch (Throwable $e) { throw new InvalidArgumentException('Bad date/time: ' . $iso); }
    return $d->setTimezone(new DateTimeZone(date_default_timezone_get()));
}

function item_to_row(string $coll, array $item, bool $isNew): array {
    $def = ps_collections()[$coll];
    $row = []; $extra = [];
    foreach ($item as $k => $v) {
        if (!isset($def['cols'][$k])) { if ($k !== '' && $k[0] !== '_') $extra[$k] = $v; continue; }
        [$col, $type] = $def['cols'][$k]; $max = $def['cols'][$k][2] ?? 0;
        if ($v === null || $v === '') { $row[$col] = ($type === 'str' && in_array($col, ['name', 'plan', 'type'], true)) ? '' : null; continue; }
        switch ($type) {
            case 'str': $row[$col] = mb_substr((string)$v, 0, $max ?: 255); break;
            case 'int': $row[$col] = (int)$v; break;
            case 'num': $row[$col] = round((float)$v, 2); break;
            case 'date':
                if (!preg_match('#^(\d{2})/(\d{2})/(\d{4})$#', (string)$v, $m) || !checkdate((int)$m[2], (int)$m[1], (int)$m[3]))
                    throw new InvalidArgumentException('Bad date (use DD/MM/YYYY): ' . $v);
                $row[$col] = "$m[3]-$m[2]-$m[1]"; break;
            case 'dt': $row[$col] = to_local_dt((string)$v)->format('Y-m-d H:i:s.v'); break;
        }
    }
    if (empty($item[$def['key']])) throw new InvalidArgumentException("Missing {$def['key']} in $coll");
    if ($coll === 'logs') {
        if (empty($row['logged_at'])) $row['logged_at'] = (new DateTime())->format('Y-m-d H:i:s.v');
        $row['log_date'] = substr($row['logged_at'], 0, 10);
        $row['log_time'] = substr($row['logged_at'], 11, 8);
        if (!isset($row['name'])) $row['name'] = '';
        if (!isset($row['type'])) $row['type'] = 'Unknown';
    }
    if ($coll === 'members') { $row['updated_at'] = date('Y-m-d H:i:s'); if ($isNew) $row['created_at'] = $row['updated_at']; }
    $row['extra'] = $extra ? json_encode($extra, JSON_UNESCAPED_UNICODE) : null;
    return $row;
}

function row_to_item(string $coll, array $r): array {
    $def = ps_collections()[$coll]; $o = [];
    foreach ($def['cols'] as $k => $c) {
        [$col, $type] = $c; $v = $r[$col] ?? null;
        if ($k === '_pos') continue;
        if ($v === null) { if (in_array($k, ['memberId', 'icon', 'email', 'phone'], true) || $type === 'str') $o[$k] = ($k === 'memberId' ? '-' : ''); continue; }
        switch ($type) {
            case 'int': $o[$k] = (int)$v; break;
            case 'num': $o[$k] = (float)$v; break;
            case 'date': $o[$k] = substr($v, 8, 2) . '/' . substr($v, 5, 2) . '/' . substr($v, 0, 4); break;
            case 'dt': $o[$k] = (new DateTime($v))->format('Y-m-d\TH:i:s.vP'); break;
            default: $o[$k] = (string)$v;
        }
    }
    if (!empty($r['extra'])) { $x = json_decode($r['extra'], true); if (is_array($x)) $o += $x; }
    if ($coll === 'members') { if (($o['email'] ?? '') === '') unset($o['email']); if (($o['phone'] ?? '') === '') unset($o['phone']); }
    return $o;
}

function fetch_collection(PDO $pdo, string $coll, array $opt = []): array {
    $def = ps_collections()[$coll]; $t = $def['table']; $w = ''; $p = [];
    $order = ['members' => 'created_at, id', 'logs' => 'logged_at DESC, id DESC', 'drinks' => 'pos, id', 'prices' => 'pos, id', 'staff' => 'pos, code'][$coll];
    if (!empty($opt['since'])) { $w = ' WHERE logged_at >= ?'; $p[] = $opt['since']; }
    $s = $pdo->prepare("SELECT * FROM $t$w ORDER BY $order"); $s->execute($p);
    return array_map(fn($r) => row_to_item($coll, $r), $s->fetchAll());
}

function save_item(PDO $pdo, string $coll, array $item, ?array $existing = null): void {
    $def = ps_collections()[$coll]; $t = $def['table']; $key = $def['key'];
    $keyCol = $def['cols'][$key][0];
    if ($existing === null) {
        $s = $pdo->prepare("SELECT * FROM $t WHERE $keyCol = ?"); $s->execute([$item[$key]]); $existing = $s->fetch() ?: null;
    }
    $row = item_to_row($coll, $item, $existing === null);
    if ($existing !== null) {
        unset($row[$keyCol]);
        $sets = implode(', ', array_map(fn($c) => "$c = ?", array_keys($row)));
        $pdo->prepare("UPDATE $t SET $sets WHERE $keyCol = ?")->execute([...array_values($row), $item[$key]]);
    } else {
        $cols = implode(', ', array_keys($row)); $q = implode(', ', array_fill(0, count($row), '?'));
        $pdo->prepare("INSERT INTO $t ($cols) VALUES ($q)")->execute(array_values($row));
    }
}

function delete_item(PDO $pdo, string $coll, string $id): void {
    $def = ps_collections()[$coll]; $keyCol = $def['cols'][$def['key']][0];
    $pdo->prepare("DELETE FROM {$def['table']} WHERE $keyCol = ?")->execute([$id]);
}
