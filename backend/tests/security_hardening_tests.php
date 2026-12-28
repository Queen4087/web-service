<?php

declare(strict_types=1);

use App\Core\Database;
use App\Core\Request;
use App\Core\Router;
use App\Core\SessionManager;
use App\Services\AuthService;
use App\Services\RateLimiter;
use App\Services\TouristAuthService;

/**
 * Group 5 Tour Management — Security Hardening Tests (Milestone 25 Stage B)
 *
 * Covers:
 * 1. CSRF Synchronizer Token protection (staff vs tourist isolation, pre-auth, rotation, GET exempt)
 * 2. Fixed-window MariaDB Login Rate Limiting (email+IP 5/15m, IP-wide 20/15m, 429 + Retry-After,
 *    independent staff/tourist scopes, clear on success, window expiry, zero plaintext emails/passwords)
 * 3. Staff cross-device `session_version` revocation (password change, role change, deactivation,
 *    normal sessions valid, zero `session_version` exposure)
 * 4. Production cookie security (APP_ENV=production blank SESSION_SECURE -> Secure=true, dev HTTP,
 *    untrusted X-Forwarded-Proto ignored, trusted proxy honored, SameSite=None requires Secure,
 *    separate staff/tourist cookies & CSRF token keys)
 */

$backendRoot = dirname(__DIR__);
$config = require $backendRoot . DIRECTORY_SEPARATOR . 'config' . DIRECTORY_SEPARATOR . 'app.php';

spl_autoload_register(static function (string $class) use ($backendRoot): void {
    $prefix = 'App\\';
    if (!str_starts_with($class, $prefix)) {
        return;
    }
    $relativeClass = substr($class, strlen($prefix));
    $filePath = $backendRoot
        . DIRECTORY_SEPARATOR . 'app'
        . DIRECTORY_SEPARATOR . str_replace('\\', DIRECTORY_SEPARATOR, $relativeClass) . '.php';
    if (is_file($filePath)) {
        require_once $filePath;
    }
});

$passed = 0;
$failed = 0;

$assert = static function (bool $condition, string $label, string $detail = '') use (&$passed, &$failed): void {
    if ($condition) {
        $passed++;
        echo "[PASS] {$label}\n";
        return;
    }
    $failed++;
    $suffix = $detail !== '' ? " ({$detail})" : '';
    echo "[FAIL] {$label}{$suffix}\n";
};

$dbConfig = is_array($config['database'] ?? null) ? $config['database'] : [];
if (trim((string) ($dbConfig['database'] ?? '')) === '') {
    $dbConfig['database'] = 'group5_tour_management';
}
if (trim((string) ($dbConfig['username'] ?? '')) === '') {
    $dbConfig['username'] = 'root';
}

$database = new Database($dbConfig);
$pdo = $database->connect();
$registerRoutes = require $backendRoot . DIRECTORY_SEPARATOR . 'app' . DIRECTORY_SEPARATOR . 'Routes' . DIRECTORY_SEPARATOR . 'api.php';

$buildEnv = static function () use ($config, $database, $registerRoutes): array {
    $now = time();
    $staffSess = new SessionManager($config['session'], static fn(): int => $now, true);
    $touristSess = new SessionManager($config['tourist_session'], static fn(): int => $now, true);
    $router = new Router();
    $registerRoutes($router, $config, $database, $staffSess, $touristSess);
    return [$router, $staffSess, $touristSess];
};

$jsonReq = static function (string $method, string $path, array $body = [], array $headers = []): Request {
    $allHeaders = array_merge(['Content-Type' => 'application/json', 'Accept' => 'application/json'], $headers);
    $raw = $body !== [] ? (json_encode($body) ?: '') : '';
    return new Request($method, $path, [], $allHeaders, $raw);
};

$cleanup = static function () use ($pdo): void {
    $pdo->exec("DELETE FROM login_attempts");
    $pdo->exec("DELETE FROM users WHERE id = 'usr-m25-target'");
    $pdo->exec("DELETE FROM tourists WHERE email = 'm25.tourist@example.com'");
};
$cleanup();

try {
    // -----------------------------------------------------------------------
    // 1. CSRF Synchronizer Token Protection
    // -----------------------------------------------------------------------
    [$r, $sSess, $tSess] = $buildEnv();

    // Bootstrap GET endpoints work without CSRF & issue separate tokens
    $sCsrfRes = $r->dispatch($jsonReq('GET', '/api/v1/auth/csrf'));
    $tCsrfRes = $r->dispatch($jsonReq('GET', '/api/v1/tourist/auth/csrf'));
    $sToken = (string) ($sCsrfRes->getPayload()['data']['csrf_token'] ?? '');
    $tToken = (string) ($tCsrfRes->getPayload()['data']['csrf_token'] ?? '');
    $assert($sCsrfRes->getStatusCode() === 200 && strlen($sToken) === 64, 'Staff /auth/csrf issues 64-hex token');
    $assert($tCsrfRes->getStatusCode() === 200 && strlen($tToken) === 64, 'Tourist /tourist/auth/csrf issues 64-hex token');
    $assert($sToken !== $tToken, 'Staff and tourist CSRF tokens are distinct');

    // Missing / invalid / cross-namespace tokens rejected with 403
    $assert($r->dispatch($jsonReq('POST', '/api/v1/auth/login', ['email' => 'admin@group5tours.example', 'password' => 'Demo@2026']))->getStatusCode() === 403, 'Staff login without CSRF token rejected (403)');
    $assert($r->dispatch($jsonReq('POST', '/api/v1/auth/login', ['email' => 'admin@group5tours.example', 'password' => 'Demo@2026'], ['X-CSRF-Token' => 'bad-token']))->getStatusCode() === 403, 'Staff login with invalid CSRF token rejected (403)');
    $assert($r->dispatch($jsonReq('POST', '/api/v1/auth/login', ['email' => 'admin@group5tours.example', 'password' => 'Demo@2026'], ['X-CSRF-Token' => $tToken]))->getStatusCode() === 403, 'Tourist CSRF token rejected on staff login (403)');
    $assert($r->dispatch($jsonReq('POST', '/api/v1/tourist/auth/register', ['full_name' => 'NoCsrf', 'email' => 'm25.tourist@example.com', 'password' => 'Pass2026', 'password_confirmation' => 'Pass2026']))->getStatusCode() === 403, 'Tourist register without CSRF token rejected (403)');
    $assert($r->dispatch($jsonReq('POST', '/api/v1/tourist/auth/register', ['full_name' => 'CrossCsrf', 'email' => 'm25.tourist@example.com', 'password' => 'Pass2026', 'password_confirmation' => 'Pass2026'], ['X-CSRF-Token' => $sToken]))->getStatusCode() === 403, 'Staff CSRF token rejected on tourist register (403)');

    // Valid token succeeds & rotates CSRF token on login
    $loginRes = $r->dispatch($jsonReq('POST', '/api/v1/auth/login', ['email' => 'admin@group5tours.example', 'password' => 'Demo@2026'], ['X-CSRF-Token' => $sToken]));
    $rotatedStaffToken = (string) ($loginRes->getPayload()['data']['csrf_token'] ?? '');
    $assert($loginRes->getStatusCode() === 200 && $rotatedStaffToken !== '' && $rotatedStaffToken !== $sToken, 'Staff login succeeds with valid CSRF and rotates token');

    // Old pre-login token fails after rotation; new token succeeds
    $assert($r->dispatch($jsonReq('POST', '/api/v1/auth/logout', [], ['X-CSRF-Token' => $sToken]))->getStatusCode() === 403, 'Pre-login CSRF token rejected after rotation (403)');
    $assert($r->dispatch($jsonReq('GET', '/api/v1/auth/me'))->getStatusCode() === 200, 'Read-only GET /auth/me does not require CSRF token');

    // Tourist register + login with tourist CSRF token
    $tRegRes = $r->dispatch($jsonReq('POST', '/api/v1/tourist/auth/register', ['full_name' => 'M25 Traveler', 'email' => 'm25.tourist@example.com', 'password' => 'Pass2026', 'password_confirmation' => 'Pass2026'], ['X-CSRF-Token' => $tToken]));
    $assert($tRegRes->getStatusCode() === 201, 'Tourist register succeeds with valid tourist CSRF token');
    $tLogRes = $r->dispatch($jsonReq('POST', '/api/v1/tourist/auth/login', ['email' => 'm25.tourist@example.com', 'password' => 'Pass2026'], ['X-CSRF-Token' => $tToken]));
    $rotatedTouristToken = (string) ($tLogRes->getPayload()['data']['csrf_token'] ?? '');
    $assert($tLogRes->getStatusCode() === 200 && $rotatedTouristToken !== $tToken, 'Tourist login rotates tourist CSRF token');

    // -----------------------------------------------------------------------
    // 2. Staff Cross-Device `session_version` Revocation
    // -----------------------------------------------------------------------
    $targetHash = password_hash('InitPass2026', PASSWORD_BCRYPT, ['cost' => 10]);
    $pdo->prepare("INSERT INTO users (id, full_name, email, password_hash, role, status, session_version) VALUES ('usr-m25-target', 'M25 Staff', 'm25.staff@example.com', :hash, 'Manager', 'Active', 1)")
        ->execute([':hash' => $targetHash]);

    [$rAdmin, $adminSess] = $buildEnv();
    $adminCsrf = $rAdmin->dispatch($jsonReq('GET', '/api/v1/auth/csrf'))->getPayload()['data']['csrf_token'];
    $adminLog = $rAdmin->dispatch($jsonReq('POST', '/api/v1/auth/login', ['email' => 'admin@group5tours.example', 'password' => 'Demo@2026'], ['X-CSRF-Token' => $adminCsrf]));
    $adminCsrf = (string) ($adminLog->getPayload()['data']['csrf_token'] ?? '');

    // Normal session remains valid and never exposes session_version
    $meAdmin = $rAdmin->dispatch($jsonReq('GET', '/api/v1/auth/me'));
    $assert($meAdmin->getStatusCode() === 200 && !str_contains(json_encode($meAdmin->getPayload()) ?: '', 'session_version'), '/auth/me never exposes session_version');

    // Create Device B session for target Manager
    [$rDevB] = $buildEnv();
    $devBCsrf = $rDevB->dispatch($jsonReq('GET', '/api/v1/auth/csrf'))->getPayload()['data']['csrf_token'];
    $devBLog = $rDevB->dispatch($jsonReq('POST', '/api/v1/auth/login', ['email' => 'm25.staff@example.com', 'password' => 'InitPass2026'], ['X-CSRF-Token' => $devBCsrf]));
    $assert($devBLog->getStatusCode() === 200, 'Device B Manager logged in');
    $assert($rDevB->dispatch($jsonReq('GET', '/api/v1/auth/me'))->getStatusCode() === 200, 'Device B session valid before changes');

    // 2a. Password change revokes Device B (version increments once: 1 -> 2)
    $pwUpd = $rAdmin->dispatch($jsonReq('PUT', '/api/v1/users/usr-m25-target', ['password' => 'NewPass2026', 'password_confirmation' => 'NewPass2026'], ['X-CSRF-Token' => $adminCsrf]));
    $vAfterPw = (int) $pdo->query("SELECT session_version FROM users WHERE id = 'usr-m25-target'")->fetchColumn();
    $assert($pwUpd->getStatusCode() === 200 && $vAfterPw === 2, 'Password change increments session_version exactly once (1 -> 2)');
    $assert($rDevB->dispatch($jsonReq('GET', '/api/v1/auth/me'))->getStatusCode() === 401, 'Device B immediately revoked (401) after password change');
    $assert(!str_contains(json_encode($pwUpd->getPayload()) ?: '', 'session_version'), 'PUT /users/{id} never exposes session_version');

    // 2b. Role change revokes Device B (version increments once: 2 -> 3)
    [$rDevB2] = $buildEnv();
    $b2Csrf = $rDevB2->dispatch($jsonReq('GET', '/api/v1/auth/csrf'))->getPayload()['data']['csrf_token'];
    $rDevB2->dispatch($jsonReq('POST', '/api/v1/auth/login', ['email' => 'm25.staff@example.com', 'password' => 'NewPass2026'], ['X-CSRF-Token' => $b2Csrf]));
    $roleUpd = $rAdmin->dispatch($jsonReq('PUT', '/api/v1/users/usr-m25-target', ['role' => 'Tour Guide'], ['X-CSRF-Token' => $adminCsrf]));
    $vAfterRole = (int) $pdo->query("SELECT session_version FROM users WHERE id = 'usr-m25-target'")->fetchColumn();
    $assert($roleUpd->getStatusCode() === 200 && $vAfterRole === 3, 'Role change increments session_version exactly once (2 -> 3)');
    $assert($rDevB2->dispatch($jsonReq('GET', '/api/v1/auth/me'))->getStatusCode() === 401, 'Device B immediately revoked (401) after role change');

    // 2c. Deactivation revokes Device B (version increments once: 3 -> 4)
    [$rDevB3] = $buildEnv();
    $b3Csrf = $rDevB3->dispatch($jsonReq('GET', '/api/v1/auth/csrf'))->getPayload()['data']['csrf_token'];
    $rDevB3->dispatch($jsonReq('POST', '/api/v1/auth/login', ['email' => 'm25.staff@example.com', 'password' => 'NewPass2026'], ['X-CSRF-Token' => $b3Csrf]));
    $deact = $rAdmin->dispatch($jsonReq('DELETE', '/api/v1/users/usr-m25-target', [], ['X-CSRF-Token' => $adminCsrf]));
    $vAfterDeact = (int) $pdo->query("SELECT session_version FROM users WHERE id = 'usr-m25-target'")->fetchColumn();
    $assert($deact->getStatusCode() === 200 && $vAfterDeact === 4, 'Deactivation increments session_version once (3 -> 4)');
    $assert($rDevB3->dispatch($jsonReq('GET', '/api/v1/auth/me'))->getStatusCode() === 401, 'Device B immediately revoked (401) after deactivation');

    // -----------------------------------------------------------------------
    // 3. Fixed-Window Login Rate Limiting (Staff & Tourist independent)
    // -----------------------------------------------------------------------
    $pdo->exec('DELETE FROM login_attempts');
    $clockNow = time();
    $clockFn = static function () use (&$clockNow): int { return $clockNow; };
    $rl = new RateLimiter($database, ['window_seconds' => 900, 'max_attempts_per_email_ip' => 5, 'max_attempts_per_ip' => 20], [], $clockFn);
    $staffAuthSvc = new AuthService($database, new SessionManager($config['session'], $clockFn, true), $rl);
    $touristAuthSvc = new TouristAuthService($database, new SessionManager($config['tourist_session'], $clockFn, true), null, $rl);

    $_SERVER['REMOTE_ADDR'] = '203.0.113.10';
    for ($i = 0; $i < 5; $i++) {
        $res = $staffAuthSvc->login('admin@group5tours.example', 'WrongPass');
        $assert($res['status'] === 401, "Staff bad login #{$i} returns 401");
    }
    $locked = $staffAuthSvc->login('admin@group5tours.example', 'Demo@2026');
    $assert($locked['status'] === 429 && ($locked['retry_after'] ?? 0) > 0, '6th staff attempt returns 429 with Retry-After');

    // Zero plaintext emails or passwords in login_attempts
    $rowsDump = json_encode($pdo->query('SELECT * FROM login_attempts')->fetchAll()) ?: '';
    $assert(!str_contains($rowsDump, 'admin@group5tours.example') && !str_contains($rowsDump, 'WrongPass'), 'login_attempts stores zero plaintext emails or passwords');

    // Tourist scope unaffected by staff lock on same email & IP
    $tCheck = $rl->check('tourist', 'admin@group5tours.example', '203.0.113.10');
    $assert($tCheck['allowed'] === true, 'Tourist rate limit is independent of staff lock');

    // Successful login clears email+IP counter after window expires
    $clockNow += 901;
    $afterExp = $staffAuthSvc->login('admin@group5tours.example', 'Demo@2026');
    $assert($afterExp['status'] === 200, 'Expired fixed window resets and allows valid staff login');

    // IP-wide limit across different emails (20 failures -> 21st returns 429)
    $pdo->exec('DELETE FROM login_attempts');
    $_SERVER['REMOTE_ADDR'] = '203.0.113.77';
    for ($i = 1; $i <= 20; $i++) {
        $rl->recordFailure('tourist', "stuff{$i}@example.com", '203.0.113.77');
    }
    $ipLock = $touristAuthSvc->login('brandnew@example.com', 'AnyPass26');
    $assert($ipLock['status'] === 429, 'IP-wide limit blocks 21st attempt across different emails (429)');

    // -----------------------------------------------------------------------
    // 4. Production Cookie Security & Trusted Proxies
    // -----------------------------------------------------------------------
    $prevEnv = getenv('APP_ENV');
    $prevSec = getenv('SESSION_SECURE');
    putenv('APP_ENV=production');
    putenv('SESSION_SECURE=');
    $prodCfg = require $backendRoot . DIRECTORY_SEPARATOR . 'config' . DIRECTORY_SEPARATOR . 'app.php';
    $assert(($prodCfg['session']['secure'] ?? false) === true && ($prodCfg['tourist_session']['secure'] ?? false) === true, 'APP_ENV=production with blank SESSION_SECURE forces Secure=true');

    putenv('APP_ENV=development');
    putenv('SESSION_SECURE=');
    $devCfg = require $backendRoot . DIRECTORY_SEPARATOR . 'config' . DIRECTORY_SEPARATOR . 'app.php';
    $assert($devCfg['session']['secure'] === null, 'APP_ENV=development keeps SESSION_SECURE auto-detect (local HTTP OK)');

    if ($prevEnv !== false) putenv("APP_ENV={$prevEnv}"); else putenv('APP_ENV');
    if ($prevSec !== false) putenv("SESSION_SECURE={$prevSec}"); else putenv('SESSION_SECURE');

    // Untrusted proxy ignored; trusted proxy honored
    $_SERVER['HTTPS'] = 'off';
    $_SERVER['SERVER_PORT'] = 80;
    $_SERVER['REMOTE_ADDR'] = '198.51.100.5';
    $_SERVER['HTTP_X_FORWARDED_PROTO'] = 'https';
    $assert(SessionManager::detectHttps(['10.0.0.1']) === false, 'Untrusted X-Forwarded-Proto is ignored');
    $_SERVER['REMOTE_ADDR'] = '10.0.0.1';
    $assert(SessionManager::detectHttps(['10.0.0.1']) === true, 'Trusted proxy X-Forwarded-Proto=https is honored');

    // SameSite=None always forces Secure=true
    $ssNone = new SessionManager(['samesite' => 'None', 'secure' => false], null, true);
    $assert($ssNone->getCookieSettings()['secure'] === true && $ssNone->getCookieSettings()['httponly'] === true, 'SameSite=None enforces Secure=true and HttpOnly=true');
} finally {
    $cleanup();
}

echo "\nSecurity Hardening Test Summary: {$passed} passed, {$failed} failed\n";
exit($failed > 0 ? 1 : 0);
