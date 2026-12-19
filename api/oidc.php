<?php
// Verifies Google / Apple "ID tokens" (signed JWTs) on the server. No Firebase, no libraries: PHP's openssl only.
function b64url_dec(string $s): string { return base64_decode(strtr($s, '-_', '+/') . str_repeat('=', (4 - strlen($s) % 4) % 4)); }

function der_len(int $n): string { if ($n < 128) return chr($n); $b = ltrim(pack('N', $n), "\0"); return chr(0x80 | strlen($b)) . $b; }
function der_int(string $bin): string { $bin = ltrim($bin, "\0"); if ($bin === '' || ord($bin[0]) > 127) $bin = "\0" . $bin; return "\x02" . der_len(strlen($bin)) . $bin; }
function der_seq(string $c): string { return "\x30" . der_len(strlen($c)) . $c; }
function jwk_to_pem(array $jwk): string {
    $rsa = der_seq(der_int(b64url_dec($jwk['n'])) . der_int(b64url_dec($jwk['e'])));
    $algo = der_seq("\x06\x09\x2A\x86\x48\x86\xF7\x0D\x01\x01\x01" . "\x05\x00");
    $spki = der_seq($algo . "\x03" . der_len(strlen($rsa) + 1) . "\0" . $rsa);
    return "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($spki), 64, "\n") . "-----END PUBLIC KEY-----\n";
}
function http_get_json(string $url): ?array {
    $body = null;
    if (function_exists('curl_init')) {
        $ch = curl_init($url); curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10, CURLOPT_FOLLOWLOCATION => true]);
        $r = curl_exec($ch); if ($r !== false && curl_getinfo($ch, CURLINFO_HTTP_CODE) === 200) $body = $r; curl_close($ch);
    }
    if ($body === null) { $r = @file_get_contents($url, false, stream_context_create(['http' => ['timeout' => 10]])); if ($r !== false) $body = $r; }
    $d = $body ? json_decode($body, true) : null;
    return is_array($d) ? $d : null;
}
function jwks_keys(PDO $pdo, string $name, string $url, bool $force): array {
    $cached = json_decode((string)setting_get($pdo, "jwks_$name"), true); $at = (int)setting_get($pdo, "jwks_{$name}_at");
    if (!$force && is_array($cached) && $at > time() - 6 * 3600) return $cached;
    $d = http_get_json($url);
    if ($d && !empty($d['keys'])) { setting_set($pdo, "jwks_$name", json_encode($d['keys'])); setting_set($pdo, "jwks_{$name}_at", (string)time()); return $d['keys']; }
    return is_array($cached) ? $cached : [];
}
// Returns the token's claims, or throws RuntimeException with a message that is safe to show.
function verify_id_token(PDO $pdo, string $provider, string $jwt, string $clientId, string $jwksUrl, array $issuers): array {
    if ($clientId === '') throw new RuntimeException(ucfirst($provider) . ' sign-in is not set up yet.');
    $parts = explode('.', $jwt);
    if (count($parts) !== 3) throw new RuntimeException('Invalid sign-in token.');
    $head = json_decode(b64url_dec($parts[0]), true); $claims = json_decode(b64url_dec($parts[1]), true); $sig = b64url_dec($parts[2]);
    if (!is_array($head) || !is_array($claims) || ($head['alg'] ?? '') !== 'RS256' || empty($head['kid'])) throw new RuntimeException('Invalid sign-in token.');
    $key = null;
    foreach ([false, true] as $force) {
        foreach (jwks_keys($pdo, $provider, $jwksUrl, $force) as $k) if (($k['kid'] ?? '') === $head['kid'] && ($k['kty'] ?? '') === 'RSA') { $key = $k; break; }
        if ($key) break;
    }
    if (!$key) throw new RuntimeException('Could not check the ' . ucfirst($provider) . ' sign-in (is the server online?).');
    if (openssl_verify($parts[0] . '.' . $parts[1], $sig, jwk_to_pem($key), OPENSSL_ALGO_SHA256) !== 1) throw new RuntimeException('Sign-in could not be verified.');
    if (!in_array($claims['iss'] ?? '', $issuers, true)) throw new RuntimeException('Sign-in token is from the wrong issuer.');
    $aud = $claims['aud'] ?? ''; if (is_array($aud)) $aud = in_array($clientId, $aud, true) ? $clientId : '';
    if ($aud !== $clientId) throw new RuntimeException('Sign-in token is for a different app.');
    if ((int)($claims['exp'] ?? 0) < time() - 60) throw new RuntimeException('Sign-in expired. Please try again.');
    if (empty($claims['sub'])) throw new RuntimeException('Invalid sign-in token.');
    $ev = $claims['email_verified'] ?? false;
    if (empty($claims['email']) || !($ev === true || $ev === 'true')) throw new RuntimeException('Your email is not verified or was not shared.');
    return $claims;
}
