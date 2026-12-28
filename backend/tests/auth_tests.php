<?php

declare(strict_types=1);

use App\Core\Database;
use App\Core\Permissions;
use App\Core\Request;
use App\Core\Response;
use App\Core\Router;
use App\Core\SessionManager;
use App\Middleware\AuthMiddleware;
use App\Middleware\RoleMiddleware;
use App\Services\AuthService;

/**
 * Group 5 Tour Management — Authentication & Server-Side RBAC Tests (Milestone 12)
 *
 * Tests against the live XAMPP MySQL/MariaDB database using deterministic
 * in-memory sessions + injectable clock (no cookie/header interference in CLI).
 * Covers every Phase E requirement without mutating seeded data permanently.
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
require_once __DIR__ . DIRECTORY_SEPARATOR . 'CsrfTestRouter.php';

$buildEnv = static function (int &$clockTime) use ($config, $database, $registerRoutes): array {
    $session = new SessionManager(
        array_merge(is_array($config['session'] ?? null) ? $config['session'] : [], [
            'lifetime' => 3600,
            'idle_timeout' => 900,
        ]),
        static function () use (&$clockTime): int {
            return $clockTime;
        },
        true
    );
    $router = new Router();
    $registerRoutes($router, $config, $database, $session);
    return [new CsrfTestRouter($router, $session), $session];
};

$jsonReq = static function (string $method, string $path, array $body = [], array $headers = [], array $query = []): Request {
    $allHeaders = array_merge(['Content-Type' => 'application/json'], $headers);
    $rawBody = $body !== [] ? (json_encode($body) ?: '') : '';
    return new Request($method, $path, $query, $allHeaders, $rawBody);
};

$containsPasswordHash = static function (mixed $value): bool {
    $encoded = json_encode($value);
    if (!is_string($encoded)) {
        return false;
    }
    return str_contains($encoded, 'password_hash') || str_contains($encoded, '$2y$');
};

$now = 1766900000;

// ---------------------------------------------------------------------------
// 1. Session cookie security configuration defaults
// ---------------------------------------------------------------------------
$secSession = new SessionManager($config['session']);
$cookieSettings = $secSession->getCookieSettings();
$assert($cookieSettings['httponly'] === true, 'Session cookie enforces HttpOnly=true');
$assert(in_array($cookieSettings['samesite'], ['Lax', 'Strict'], true), 'Session cookie enforces SameSite=Lax/Strict');
$assert($cookieSettings['name'] === 'G5_TOUR_SESSID', 'Session uses custom cookie name G5_TOUR_SESSID');

$httpsSession = new SessionManager(['secure' => true, 'samesite' => 'None']);
$assert($httpsSession->getCookieSettings()['secure'] === true, 'Production HTTPS config enforces Secure=true');

// ---------------------------------------------------------------------------
// 2. Unauthenticated access rejected with HTTP 401
// ---------------------------------------------------------------------------
[$unauthRouter] = $buildEnv($now);
$assert($unauthRouter->dispatch($jsonReq('GET', '/api/v1/auth/me'))->getStatusCode() === 401, 'Unauthenticated GET /auth/me returns 401');
$assert($unauthRouter->dispatch($jsonReq('GET', '/api/v1/auth/permissions'))->getStatusCode() === 401, 'Unauthenticated GET /auth/permissions returns 401');
$assert($unauthRouter->dispatch($jsonReq('GET', '/api/v1/auth/access/admin'))->getStatusCode() === 401, 'Unauthenticated /auth/access/admin returns 401');
$assert($unauthRouter->dispatch($jsonReq('GET', '/api/v1/auth/access/management'))->getStatusCode() === 401, 'Unauthenticated /auth/access/management returns 401');
$assert($unauthRouter->dispatch($jsonReq('GET', '/api/v1/auth/access/guide'))->getStatusCode() === 401, 'Unauthenticated /auth/access/guide returns 401');

// Client-submitted spoofed headers without session must STILL return 401
$spoofUnauth = $unauthRouter->dispatch($jsonReq(
    'GET',
    '/api/v1/auth/access/admin',
    [],
    ['X-User-Id' => 'usr-admin-01', 'X-User-Role' => 'Admin'],
    ['role' => 'Admin', 'user_id' => 'usr-admin-01']
));
$assert($spoofUnauth->getStatusCode() === 401, 'Client-supplied role/user_id headers cannot bypass authentication');

// ---------------------------------------------------------------------------
// 3. Login validation, wrong password, unknown email (no enumeration)
// ---------------------------------------------------------------------------
[$loginRouter, $loginSession] = $buildEnv($now);

$valRes = $loginRouter->dispatch($jsonReq('POST', '/api/v1/auth/login', ['email' => 'bad-email', 'password' => '']));
$assert($valRes->getStatusCode() === 422, 'Login with invalid email and empty password returns 422');

$wrongPassRes = $loginRouter->dispatch($jsonReq('POST', '/api/v1/auth/login', [
    'email' => 'admin@group5tours.example',
    'password' => 'WrongPassword!123',
]));
$assert($wrongPassRes->getStatusCode() === 401, 'Incorrect password returns 401');

$unknownEmailRes = $loginRouter->dispatch($jsonReq('POST', '/api/v1/auth/login', [
    'email' => 'nobody@group5tours.example',
    'password' => 'Demo@2026',
]));
$assert($unknownEmailRes->getStatusCode() === 401, 'Unknown email returns 401');
$assert(
    ($wrongPassRes->getPayload()['message'] ?? '') === ($unknownEmailRes->getPayload()['message'] ?? 'diff'),
    'Wrong password and unknown email return identical generic error message (no enumeration)'
);
$assert(!$loginSession->has('_auth_user'), 'Failed login stores no user in session');

// ---------------------------------------------------------------------------
// 4. Successful Admin login, session regeneration, minimal session, no hash leak
// ---------------------------------------------------------------------------
$loginSession->start();
$preLoginSessionId = $loginSession->getId();

$adminLoginRes = $loginRouter->dispatch($jsonReq('POST', '/api/v1/auth/login', [
    'email' => 'ADMIN@group5tours.example',
    'password' => 'Demo@2026',
    'role' => 'Tour Guide', // Client-submitted role must be ignored
]));
$postLoginSessionId = $loginSession->getId();
$adminLoginPayload = $adminLoginRes->getPayload();

$assert($adminLoginRes->getStatusCode() === 200, 'Admin login returns 200');
$assert($loginSession->wasRegenerated() && $postLoginSessionId !== '' && $postLoginSessionId !== $preLoginSessionId, 'Session ID is regenerated after successful login');
$assert(($adminLoginPayload['data']['user']['role'] ?? '') === 'Admin', 'Login resolves authoritative Admin role from DB (ignores body role)');
$assert(!$containsPasswordHash($adminLoginPayload), 'Login response never exposes password_hash');

$sessionSnapshot = $loginSession->snapshot();
$assert(
    isset($sessionSnapshot['_auth_user'])
        && array_keys($sessionSnapshot['_auth_user']) === ['id', 'role', 'session_version']
        && !$containsPasswordHash($sessionSnapshot),
    'Session stores only minimal identity fields (id, role, session_version) and never stores password_hash'
);

// 5. Current-user (/auth/me) & permissions endpoint
$meRes = $loginRouter->dispatch($jsonReq('GET', '/api/v1/auth/me'));
$assert($meRes->getStatusCode() === 200 && ($meRes->getPayload()['data']['user']['email'] ?? '') === 'admin@group5tours.example', 'GET /auth/me returns authenticated Admin user');
$assert(!$containsPasswordHash($meRes->getPayload()), 'GET /auth/me never exposes password_hash');

$permRes = $loginRouter->dispatch($jsonReq('GET', '/api/v1/auth/permissions'));
$assert(
    $permRes->getStatusCode() === 200
        && in_array('manage_users', $permRes->getPayload()['data']['actions'] ?? [], true)
        && !$containsPasswordHash($permRes->getPayload()),
    'GET /auth/permissions returns Admin actions including manage_users without hash'
);

// 6. Admin authorization checks
$assert($loginRouter->dispatch($jsonReq('GET', '/api/v1/auth/access/admin'))->getStatusCode() === 200, 'Admin allowed on /auth/access/admin');
$assert($loginRouter->dispatch($jsonReq('GET', '/api/v1/auth/access/management'))->getStatusCode() === 200, 'Admin allowed on /auth/access/management');
$assert($loginRouter->dispatch($jsonReq('GET', '/api/v1/auth/access/guide'))->getStatusCode() === 403, 'Admin denied on guide-only /auth/access/guide (403)');

// 7. Logout destroys session completely
$logoutRes = $loginRouter->dispatch($jsonReq('POST', '/api/v1/auth/logout'));
$assert($logoutRes->getStatusCode() === 200, 'POST /auth/logout returns 200');
$assert(!$loginSession->isActive() && $loginSession->getId() === '', 'Session is destroyed after logout');
$assert($loginRouter->dispatch($jsonReq('GET', '/api/v1/auth/me'))->getStatusCode() === 401, 'GET /auth/me returns 401 after logout');

// ---------------------------------------------------------------------------
// 8. Manager login & authorization + client-submitted role spoof prevention
// ---------------------------------------------------------------------------
$now = 1766900000;
[$mgrRouter, $mgrSession] = $buildEnv($now);
$mgrLogin = $mgrRouter->dispatch($jsonReq('POST', '/api/v1/auth/login', [
    'email' => 'manager@group5tours.example',
    'password' => 'Demo@2026',
]));
$assert($mgrLogin->getStatusCode() === 200 && ($mgrLogin->getPayload()['data']['user']['role'] ?? '') === 'Manager', 'Manager login succeeds with Manager role');
$assert($mgrRouter->dispatch($jsonReq('GET', '/api/v1/auth/access/management'))->getStatusCode() === 200, 'Manager allowed on /auth/access/management');
$assert(
    $mgrRouter->dispatch($jsonReq(
        'GET',
        '/api/v1/auth/access/admin',
        ['role' => 'Admin'],
        ['X-User-Role' => 'Admin', 'X-Role' => 'Admin'],
        ['role' => 'Admin']
    ))->getStatusCode() === 403,
    'Manager blocked on /auth/access/admin even with spoofed Admin role in body/header/query (403)'
);
$assert($mgrRouter->dispatch($jsonReq('GET', '/api/v1/auth/access/guide'))->getStatusCode() === 403, 'Manager denied on /auth/access/guide (403)');

// Direct RoleMiddleware permission check for Manager
$mgrAuth = new AuthMiddleware(new AuthService($database, $mgrSession));
$manageUsersMw = RoleMiddleware::requirePermission('manage_users');
$managePackagesMw = RoleMiddleware::requirePermission('manage_packages');
$okHandler = static fn(Request $req): Response => Response::success('ok');

$assert(
    $mgrAuth->protect($manageUsersMw->protect($okHandler))($jsonReq('GET', '/test'))->getStatusCode() === 403,
    'Manager denied manage_users permission (403)'
);
$assert(
    $mgrAuth->protect($managePackagesMw->protect($okHandler))($jsonReq('GET', '/test'))->getStatusCode() === 200,
    'Manager allowed manage_packages permission (200)'
);

// ---------------------------------------------------------------------------
// 9. Tour Guide login, linked guide_id & strict authorization boundaries
// ---------------------------------------------------------------------------
$now = 1766900000;
[$guideRouter, $guideSession] = $buildEnv($now);
$guideLogin = $guideRouter->dispatch($jsonReq('POST', '/api/v1/auth/login', [
    'email' => 'kedir.mohammed@group5tours.example',
    'password' => 'Demo@2026',
]));
$guideUser = $guideLogin->getPayload()['data']['user'] ?? [];
$assert(
    $guideLogin->getStatusCode() === 200
        && ($guideUser['role'] ?? '') === 'Tour Guide'
        && ($guideUser['guide_id'] ?? '') === 'guide-kedir-mohammed',
    'Tour Guide login succeeds and resolves linked guide_id from tour_guides'
);
$assert($guideRouter->dispatch($jsonReq('GET', '/api/v1/auth/access/guide'))->getStatusCode() === 200, 'Tour Guide allowed on /auth/access/guide');
$assert($guideRouter->dispatch($jsonReq('GET', '/api/v1/auth/access/management'))->getStatusCode() === 403, 'Tour Guide denied on /auth/access/management (403)');
$assert($guideRouter->dispatch($jsonReq('GET', '/api/v1/auth/access/admin'))->getStatusCode() === 403, 'Tour Guide denied on /auth/access/admin (403)');

$guideAuth = new AuthMiddleware(new AuthService($database, $guideSession));
$assert(
    $guideAuth->protect(RoleMiddleware::requirePermission('view_financials')->protect($okHandler))($jsonReq('GET', '/test'))->getStatusCode() === 403,
    'Tour Guide denied view_financials permission (403)'
);
$assert(
    $guideAuth->protect(RoleMiddleware::requirePermission('update_own_tour_status')->protect($okHandler))($jsonReq('GET', '/test'))->getStatusCode() === 200,
    'Tour Guide allowed update_own_tour_status permission (200)'
);

// Tampered session role is detected and revokes the session (401)
$guideSession->set('_auth_user', ['id' => 'usr-guide-01', 'role' => 'Admin', 'session_version' => 1]);
$tamperedRes = $guideRouter->dispatch($jsonReq('GET', '/api/v1/auth/access/admin'));
$assert($tamperedRes->getStatusCode() === 401, 'Tampered session role revokes session immediately (401)');

// ---------------------------------------------------------------------------
// 10. Session expiration (idle timeout & absolute lifetime)
// ---------------------------------------------------------------------------
$idleClock = 1766900000;
[$idleRouter, $idleSession] = $buildEnv($idleClock);
$idleRouter->dispatch($jsonReq('POST', '/api/v1/auth/login', [
    'email' => 'admin@group5tours.example',
    'password' => 'Demo@2026',
]));
// Advance 500s (within 900s idle timeout) -> still valid & slides idle timer
$idleClock += 500;
$assert($idleRouter->dispatch($jsonReq('GET', '/api/v1/auth/me'))->getStatusCode() === 200, 'Session remains active before idle timeout');
// Advance 901s past last activity -> idle timeout triggers 401 and destroys session
$idleClock += 901;
$idleExpRes = $idleRouter->dispatch($jsonReq('GET', '/api/v1/auth/me'));
$assert(
    $idleExpRes->getStatusCode() === 401 && str_contains((string) ($idleExpRes->getPayload()['message'] ?? ''), 'expired'),
    'Idle-expired session returns 401 with expiration message and is destroyed'
);

$absClock = 1766900000;
[$absRouter] = $buildEnv($absClock);
$absRouter->dispatch($jsonReq('POST', '/api/v1/auth/login', [
    'email' => 'admin@group5tours.example',
    'password' => 'Demo@2026',
]));
// Keep touching every 600s until past absolute lifetime (3600s)
for ($i = 0; $i < 5; $i++) {
    $absClock += 600;
    $absRouter->dispatch($jsonReq('GET', '/api/v1/auth/me'));
}
$absClock += 601; // total = 3601s >= 3600s absolute lifetime
$absExpRes = $absRouter->dispatch($jsonReq('GET', '/api/v1/auth/me'));
$assert($absExpRes->getStatusCode() === 401, 'Session exceeding absolute lifetime returns 401 even with recent activity');

// ---------------------------------------------------------------------------
// 11. Inactive account rejection & live deactivation invalidation
// ---------------------------------------------------------------------------
$inactiveId = 'usr-test-inactive-m12';
$inactiveEmail = 'inactive.m12@group5tours.example';
$inactiveHash = password_hash('InactiveTest!9', PASSWORD_BCRYPT, ['cost' => 10]);

try {
    $ins = $pdo->prepare(
        'INSERT INTO users (id, full_name, email, password_hash, role, status)
         VALUES (:id, :name, :email, :hash, :role, :status)'
    );
    $ins->execute([
        ':id' => $inactiveId,
        ':name' => 'Inactive Tester',
        ':email' => $inactiveEmail,
        ':hash' => $inactiveHash,
        ':role' => 'Manager',
        ':status' => 'Inactive',
    ]);

    [$inactRouter] = $buildEnv($now);
    $inactRes = $inactRouter->dispatch($jsonReq('POST', '/api/v1/auth/login', [
        'email' => $inactiveEmail,
        'password' => 'InactiveTest!9',
    ]));
    $assert($inactRes->getStatusCode() === 403, 'Inactive account login is rejected with 403');

    // Activate, log in, then deactivate live -> next /auth/me must return 401
    $pdo->prepare('UPDATE users SET status = :s WHERE id = :id')->execute([':s' => 'Active', ':id' => $inactiveId]);
    $activeLogin = $inactRouter->dispatch($jsonReq('POST', '/api/v1/auth/login', [
        'email' => $inactiveEmail,
        'password' => 'InactiveTest!9',
    ]));
    $assert($activeLogin->getStatusCode() === 200, 'Re-activated test account can log in');

    $pdo->prepare('UPDATE users SET status = :s WHERE id = :id')->execute([':s' => 'Inactive', ':id' => $inactiveId]);
    $deactMe = $inactRouter->dispatch($jsonReq('GET', '/api/v1/auth/me'));
    $assert($deactMe->getStatusCode() === 401, 'Deactivating user immediately invalidates active session on next request');
} finally {
    $pdo->prepare('DELETE FROM users WHERE id = :id')->execute([':id' => $inactiveId]);
}

// ---------------------------------------------------------------------------
// 12. Invalid role handling in RBAC & RoleMiddleware
// ---------------------------------------------------------------------------
$assert(!Permissions::isValidRole('SuperAdmin'), 'Permissions rejects unknown role SuperAdmin');
$assert(!Permissions::hasRole('SuperAdmin', ['Admin']), 'Permissions::hasRole denies unknown role');
$assert(!Permissions::hasPermission('SuperAdmin', 'manage_users'), 'Permissions::hasPermission denies unknown role');
$assert(!Permissions::hasRole('', ['Admin', 'Manager', 'Tour Guide']), 'Permissions::hasRole denies empty role');

$fakeRoleReq = $jsonReq('GET', '/test');
$fakeRoleReq->setAttribute('user', ['id' => 'usr-x', 'role' => 'SuperAdmin']);
$fakeRoleRes = RoleMiddleware::allowRoles(['Admin'])->handle($fakeRoleReq, $okHandler);
$assert($fakeRoleRes->getStatusCode() === 403, 'RoleMiddleware rejects invalid/unrecognized role with 403');

echo "\nAuth & RBAC Test Summary: {$passed} passed, {$failed} failed\n";
exit($failed === 0 ? 0 : 1);
