<?php
// Returns all data for the app. Not logged in (kiosk): no staff codes, no member email/phone, no payment details, recent logs only.
require __DIR__ . '/store.php';
$pdo = db(); $admin = is_admin();
$out = ['ok' => true, 'admin' => $admin, 'version' => (int)(setting_get($pdo, 'data_version') ?? 0)];
if ($admin) {
    foreach (['members', 'logs', 'drinks', 'prices', 'staff'] as $c) $out[$c] = fetch_collection($pdo, $c);
} else {
    $since = (new DateTime('-' . (int)$PS['public_log_days'] . ' days'))->format('Y-m-d H:i:s');
    $out['members'] = array_map(function ($m) { unset($m['email'], $m['phone']); return $m; }, fetch_collection($pdo, 'members'));
    $out['logs'] = array_map(function ($l) { $l['paymentInfo'] = ''; $l['details'] = ''; $l['counterStaff'] = ''; return $l; }, fetch_collection($pdo, 'logs', ['since' => $since]));
    $out['drinks'] = fetch_collection($pdo, 'drinks');
    $out['prices'] = fetch_collection($pdo, 'prices');
    $out['staff'] = [];
}
json_out($out);
