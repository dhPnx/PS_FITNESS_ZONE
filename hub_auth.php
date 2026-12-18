<?php
// Fitness Hub member accounts (email + password). GET ?action=me | POST {action: signup|login|logout}
require __DIR__ . '/hub_lib.php';
$pdo = db();
require_once __DIR__ . '/oidc.php';
if (($_GET['action'] ?? '') === 'me') json_out(['ok' => true, 'user' => hub_user_json(hub_user($pdo)),
    'providers' => ['firebase' => !empty($PS['firebase']['projectId']) && !empty($PS['firebase']['apiKey']) ? array_intersect_key($PS['firebase'], array_flip(['apiKey', 'authDomain', 'projectId', 'appId'])) : null]]);

$b = hub_input();
$action = $b['action'] ?? '';
$email = strtolower(trim((string)($b['email'] ?? '')));
$pw = (string)($b['password'] ?? '');

if ($action === 'signup') {
    $name = hub_clean_text((string)($b['name'] ?? ''), 40);
    if (mb_strlen($name) < 2) fail(400, 'Please enter your name (at least 2 letters) - it is shown on your comments.');
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 190) fail(400, 'Please enter a valid email address.');
    if (mb_strlen($pw) < 8) fail(400, 'Password must be at least 8 characters.');
    if (strlen($pw) > 200) fail(400, 'Password is too long.');
    $s = $pdo->prepare('SELECT id FROM hub_users WHERE email = ?'); $s->execute([$email]);
    if ($s->fetch()) fail(409, 'That email already has an account. Try signing in.');
    $pdo->prepare('INSERT INTO hub_users (name, email, pass_hash, created_at) VALUES (?,?,?,?)')
        ->execute([$name, $email, password_hash($pw, PASSWORD_DEFAULT), date('Y-m-d H:i:s')]);
    $uid = (int)$pdo->lastInsertId();
    hub_login_user($pdo, $uid);
    json_out(['ok' => true, 'user' => ['uid' => (string)$uid, 'name' => $name, 'email' => $email, 'photo' => '', 'provider' => 'password']]);
}
if ($action === 'login') {
    $s = $pdo->prepare('SELECT * FROM hub_users WHERE email = ?'); $s->execute([$email]); $u = $s->fetch();
    if ($u && (int)$u['lock_until'] > time()) fail(429, 'Too many wrong passwords. Please wait a minute and try again.');
    if ($u && password_verify($pw, $u['pass_hash'])) {
        $pdo->prepare('UPDATE hub_users SET fails = 0, lock_until = 0 WHERE id = ?')->execute([$u['id']]);
        hub_login_user($pdo, (int)$u['id']);
        json_out(['ok' => true, 'user' => hub_user_json($u)]);
    }
    if ($u) {
        $n = (int)$u['fails'] + 1;
        $pdo->prepare('UPDATE hub_users SET fails = ?, lock_until = ? WHERE id = ?')->execute([$n >= 5 ? 0 : $n, $n >= 5 ? time() + 60 : 0, $u['id']]);
    }
    usleep(400000);
    fail(401, 'Wrong email or password.');
}
if ($action === 'firebase') {                       // Google / Apple sign-in done by Firebase; we check Firebase's signed token ourselves
    $pid = (string)($PS['firebase']['projectId'] ?? '');
    try {
        $claims = verify_id_token($pdo, 'firebase', (string)($b['token'] ?? ''), $pid, (string)$PS['firebase_jwks_url'], ['https://securetoken.google.com/' . $pid]);
    } catch (RuntimeException $e) { fail(401, $e->getMessage()); }
    $fp = (string)($claims['firebase']['sign_in_provider'] ?? '');
    $action = $fp === 'google.com' ? 'google' : ($fp === 'apple.com' ? 'apple' : '');
    if ($action === '') fail(401, 'This sign-in method is not allowed.');
    $sub = (string)$claims['sub']; $email = strtolower((string)$claims['email']);
    $name = hub_clean_text((string)($claims['name'] ?? ($b['name'] ?? '')), 40);
    if (mb_strlen($name) < 2) $name = hub_clean_text(ucfirst(strstr($email, '@', true) ?: 'Member'), 40);
    $s = $pdo->prepare('SELECT user_id FROM hub_identities WHERE provider = ? AND sub = ?'); $s->execute([$action, $sub]); $row = $s->fetch();
    if ($row) $uid = (int)$row['user_id'];
    else {
        $s = $pdo->prepare('SELECT id FROM hub_users WHERE email = ?'); $s->execute([$email]); $u = $s->fetch();   // same verified email = same member
        if ($u) $uid = (int)$u['id'];
        else {
            $pdo->prepare('INSERT INTO hub_users (name, email, pass_hash, created_at) VALUES (?,?,?,?)')
                ->execute([$name, $email, password_hash(bin2hex(random_bytes(24)), PASSWORD_DEFAULT), date('Y-m-d H:i:s')]);
            $uid = (int)$pdo->lastInsertId();
        }
        $pdo->prepare('INSERT INTO hub_identities (provider, sub, user_id) VALUES (?,?,?)')->execute([$action, $sub, $uid]);
    }
    hub_login_user($pdo, $uid);
    $s = $pdo->prepare('SELECT id, name, email FROM hub_users WHERE id = ?'); $s->execute([$uid]);
    $user = hub_user_json($s->fetch()); $user['provider'] = $action;
    json_out(['ok' => true, 'user' => $user]);
}
if ($action === 'logout') { hub_logout($pdo); json_out(['ok' => true]); }
fail(400, 'Unknown action.');
