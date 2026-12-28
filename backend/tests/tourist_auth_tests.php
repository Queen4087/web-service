<?php

declare(strict_types=1);

use App\Core\Database;
use App\Core\Request;
use App\Core\Router;
use App\Core\SessionManager;

/**
 * Group 5 Tour Management — Tourist Registration & Authentication Tests (Milestone 20)
 *
 * Verifies complete staff/tourist isolation, separate session cookie/key namespaces,
 * registration validation, bcrypt hashing, zero hash/session_version exposure,
 * profile updates, password changes, atomic `session_version` cross-device revocation,
 * inactive account rejection, SQL injection protection, and seeded data integrity.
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

$buildEnv = static function () use ($config, $database, $registerRoutes): array {
    $now = time();
    $staffSession = new SessionManager(
        array_merge(is_array($config['session'] ?? null) ? $config['session'] : [], [
            'lifetime' => 3600,
            'idle_timeout' => 1800,
        ]),
        static fn(): int => $now,
        true
    );
    $touristSession = new SessionManager(
        array_merge(is_array($config['tourist_session'] ?? null) ? $config['tourist_session'] : [], [
            'lifetime' => 3600,
            'idle_timeout' => 1800,
        ]),
        static fn(): int => $now,
        true
    );
    $router = new Router();
    $registerRoutes($router, $config, $database, $staffSession, $touristSession);
    return [new CsrfTestRouter($router, $staffSession, $touristSession), $staffSession, $touristSession];
};

$jsonReq = static function (string $method, string $path, array $body = [], array $query = [], array $headers = []): Request {
    $allHeaders = array_merge(['Content-Type' => 'application/json'], $headers);
    $rawBody = $body !== [] ? (json_encode($body) ?: '') : '';
    return new Request($method, $path, $query, $allHeaders, $rawBody);
};

$containsSensitive = static function (mixed $value): bool {
    $encoded = json_encode($value);
    return is_string($encoded) && (
        str_contains($encoded, 'password_hash')
        || str_contains($encoded, '$2y$')
        || str_contains($encoded, 'session_version')
    );
};

$testEmails = [
    'tourist1.m20@example.com',
    'tourist1.updated@example.com',
    'tourist2.m20@example.com',
];

$cleanup = static function () use ($pdo, $testEmails): void {
    foreach ($testEmails as $email) {
        $pdo->prepare('DELETE FROM tourists WHERE email = :email')->execute([':email' => $email]);
    }
};

$cleanup();
$initialUsersCount = (int) $pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
$initialTouristsCount = (int) $pdo->query('SELECT COUNT(*) FROM tourists')->fetchColumn();
$initialBookingsCount = (int) $pdo->query('SELECT COUNT(*) FROM bookings')->fetchColumn();

try {
    // -----------------------------------------------------------------------
    // 0. Session cookie isolation check
    // -----------------------------------------------------------------------
    $staffCookie = (new SessionManager($config['session']))->getName();
    $touristCookie = (new SessionManager($config['tourist_session']))->getName();
    $assert(
        $staffCookie === 'G5_TOUR_SESSID' && $touristCookie === 'G5_TOURIST_SESSID' && $staffCookie !== $touristCookie,
        'Staff and tourist sessions use distinct cookie names'
    );

    // -----------------------------------------------------------------------
    // 1–7. Tourist registration validation, hashing, no sensitive leaks
    // -----------------------------------------------------------------------
    [$router, $staffSess, $touristSess] = $buildEnv();

    $regRes = $router->dispatch($jsonReq('POST', '/api/v1/tourist/auth/register', [
        'full_name' => '  Hana Alemu  ',
        'email' => '  TOURIST1.M20@example.com  ',
        'phone' => '+251 911 223 344',
        'password' => 'Travel2026',
        'password_confirmation' => 'Travel2026',
    ]));
    $t1 = $regRes->getPayload()['data']['tourist'] ?? [];
    $t1Id = (string) ($t1['id'] ?? '');
    $assert(
        $regRes->getStatusCode() === 201
            && str_starts_with($t1Id, 'tr-')
            && ($t1['full_name'] ?? '') === 'Hana Alemu'
            && ($t1['email'] ?? '') === 'tourist1.m20@example.com'
            && !$containsSensitive($regRes->getPayload()),
        'Tourist registration succeeds (201), normalizes email, and hides hash/session_version'
    );

    $storedHash = (string) $pdo->query("SELECT password_hash FROM tourists WHERE email = 'tourist1.m20@example.com'")->fetchColumn();
    $assert(
        str_starts_with($storedHash, '$2y$') && password_verify('Travel2026', $storedHash),
        'Tourist password stored as verifiable bcrypt hash (zero plaintext)'
    );

    // Duplicate email
    $assert($router->dispatch($jsonReq('POST', '/api/v1/tourist/auth/register', [
        'full_name' => 'Dup Tourist',
        'email' => 'tourist1.m20@example.com',
        'password' => 'Travel2026',
        'password_confirmation' => 'Travel2026',
    ]))->getStatusCode() === 409, 'Duplicate email registration rejected with 409');

    // Invalid email
    $assert($router->dispatch($jsonReq('POST', '/api/v1/tourist/auth/register', [
        'full_name' => 'Bad Email',
        'email' => 'not-an-email',
        'password' => 'Travel2026',
        'password_confirmation' => 'Travel2026',
    ]))->getStatusCode() === 422, 'Invalid email rejected with 422');

    // Weak password
    $assert($router->dispatch($jsonReq('POST', '/api/v1/tourist/auth/register', [
        'full_name' => 'Weak Pass',
        'email' => 'tourist2.m20@example.com',
        'password' => 'lettersonly',
        'password_confirmation' => 'lettersonly',
    ]))->getStatusCode() === 422, 'Weak password without number rejected with 422');

    // Password confirmation mismatch
    $assert($router->dispatch($jsonReq('POST', '/api/v1/tourist/auth/register', [
        'full_name' => 'Mismatch',
        'email' => 'tourist2.m20@example.com',
        'password' => 'Travel2026',
        'password_confirmation' => 'Other2026',
    ]))->getStatusCode() === 422, 'Password confirmation mismatch rejected with 422');

    // Role escalation attempt during registration
    $assert($router->dispatch($jsonReq('POST', '/api/v1/tourist/auth/register', [
        'full_name' => 'Hacker',
        'email' => 'tourist2.m20@example.com',
        'password' => 'Travel2026',
        'password_confirmation' => 'Travel2026',
        'role' => 'Admin',
    ]))->getStatusCode() === 422, 'Role injection during tourist registration rejected with 422');

    // Register a second tourist for cross-account & duplicate update checks
    $reg2 = $router->dispatch($jsonReq('POST', '/api/v1/tourist/auth/register', [
        'full_name' => 'Omar Hassan',
        'email' => 'tourist2.m20@example.com',
        'password' => 'Journey99',
        'password_confirmation' => 'Journey99',
    ]));
    $assert($reg2->getStatusCode() === 201, 'Second tourist registered cleanly (201)');

    // -----------------------------------------------------------------------
    // 8–12. Login, wrong password, unknown email, session regeneration, logout
    // -----------------------------------------------------------------------
    $assert($router->dispatch($jsonReq('GET', '/api/v1/tourist/auth/me'))->getStatusCode() === 401, 'Unauthenticated GET /tourist/auth/me returns 401');

    $wrongPass = $router->dispatch($jsonReq('POST', '/api/v1/tourist/auth/login', [
        'email' => 'tourist1.m20@example.com',
        'password' => 'WrongPass1',
    ]));
    $unknownEmail = $router->dispatch($jsonReq('POST', '/api/v1/tourist/auth/login', [
        'email' => 'ghost@example.com',
        'password' => 'Travel2026',
    ]));
    $assert($wrongPass->getStatusCode() === 401 && $unknownEmail->getStatusCode() === 401, 'Wrong password and unknown email return 401');
    $assert(($wrongPass->getPayload()['message'] ?? '') === ($unknownEmail->getPayload()['message'] ?? 'diff'), 'Generic login error prevents email enumeration');

    $touristSess->start();
    $preLoginId = $touristSess->getId();
    $loginRes = $router->dispatch($jsonReq('POST', '/api/v1/tourist/auth/login', [
        'email' => 'tourist1.m20@example.com',
        'password' => 'Travel2026',
    ]));
    $postLoginId = $touristSess->getId();
    $assert($loginRes->getStatusCode() === 200 && !$containsSensitive($loginRes->getPayload()), 'Tourist login succeeds (200) without exposing hash/session_version');
    $assert($touristSess->wasRegenerated() && $postLoginId !== '' && $postLoginId !== $preLoginId, 'Tourist session ID regenerated on login');

    $snap = $touristSess->snapshot();
    $assert(
        isset($snap['_tourist_user'])
            && !isset($snap['_auth_user'])
            && array_keys($snap['_tourist_user']) === ['id', 'session_version'],
        'Tourist session uses isolated _tourist_user key with minimal fields'
    );

    // -----------------------------------------------------------------------
    // 13–18. Profile read/update, validation, role/ID spoofing protection
    // -----------------------------------------------------------------------
    $meRes = $router->dispatch($jsonReq('GET', '/api/v1/tourist/auth/me'));
    $assert(
        $meRes->getStatusCode() === 200
            && ($meRes->getPayload()['data']['tourist']['id'] ?? '') === $t1Id
            && !$containsSensitive($meRes->getPayload()),
        'Authenticated GET /tourist/auth/me returns own sanitized profile'
    );

    $updRes = $router->dispatch($jsonReq('PUT', '/api/v1/tourist/auth/me', [
        'full_name' => 'Hana Alemu Updated',
        'phone' => '+251 922 000 111',
    ]));
    $assert(
        $updRes->getStatusCode() === 200
            && ($updRes->getPayload()['data']['tourist']['full_name'] ?? '') === 'Hana Alemu Updated',
        'PUT /tourist/auth/me updates safe personal fields'
    );

    $assert($router->dispatch($jsonReq('PUT', '/api/v1/tourist/auth/me', ['phone' => 'bad']))->getStatusCode() === 422, 'Invalid phone rejected with 422');
    $assert($router->dispatch($jsonReq('PUT', '/api/v1/tourist/auth/me', ['email' => 'tourist2.m20@example.com']))->getStatusCode() === 409, 'Updating email to another tourist email rejected with 409');
    $assert($router->dispatch($jsonReq('PUT', '/api/v1/tourist/auth/me', ['role' => 'Admin']))->getStatusCode() === 422, 'Role modification via tourist profile rejected with 422');
    $assert($router->dispatch($jsonReq('PUT', '/api/v1/tourist/auth/me', ['status' => 'Inactive']))->getStatusCode() === 422, 'Status modification via tourist profile rejected with 422');
    $assert($router->dispatch($jsonReq('PUT', '/api/v1/tourist/auth/me', ['id' => 'tr-other']))->getStatusCode() === 422, 'Tourist ID spoofing via profile rejected with 422');
    $assert($router->dispatch($jsonReq('PUT', '/api/v1/tourist/auth/me', ['session_version' => 999]))->getStatusCode() === 422, 'session_version tampering via profile rejected with 422');

    // Spoofed header attempting to read another tourist returns ONLY authenticated tourist
    $spoofMe = $router->dispatch($jsonReq('GET', '/api/v1/tourist/auth/me', [], [], ['X-Tourist-Id' => 'tr-fake']));
    $assert(($spoofMe->getPayload()['data']['tourist']['id'] ?? '') === $t1Id, 'X-Tourist-Id header cannot spoof tourist identity');

    // -----------------------------------------------------------------------
    // 19–22. Complete Staff <-> Tourist Isolation
    // -----------------------------------------------------------------------
    $assert($router->dispatch($jsonReq('GET', '/api/v1/destinations'))->getStatusCode() === 401, 'Authenticated tourist session CANNOT access /destinations (401)');
    $assert($router->dispatch($jsonReq('GET', '/api/v1/users'))->getStatusCode() === 401, 'Authenticated tourist session CANNOT access /users (401)');
    $assert($router->dispatch($jsonReq('GET', '/api/v1/auth/me'))->getStatusCode() === 401, 'Authenticated tourist session CANNOT access staff /auth/me (401)');

    // Staff attempting tourist login fails
    $assert($router->dispatch($jsonReq('POST', '/api/v1/tourist/auth/login', [
        'email' => 'admin@group5tours.example',
        'password' => 'Demo@2026',
    ]))->getStatusCode() === 401, 'Staff account CANNOT log in through tourist login (401)');

    // Tourist attempting staff login fails
    $assert($router->dispatch($jsonReq('POST', '/api/v1/auth/login', [
        'email' => 'tourist1.m20@example.com',
        'password' => 'Travel2026',
    ]))->getStatusCode() === 401, 'Tourist account CANNOT log in through staff login (401)');

    // Separate staff login still works cleanly while tourist session cannot access tourist endpoints with staff cookie
    [$staffOnlyRouter] = $buildEnv();
    $staffLogin = $staffOnlyRouter->dispatch($jsonReq('POST', '/api/v1/auth/login', [
        'email' => 'admin@group5tours.example',
        'password' => 'Demo@2026',
    ]));
    $assert($staffLogin->getStatusCode() === 200, 'Staff login remains completely functional');
    $assert($staffOnlyRouter->dispatch($jsonReq('GET', '/api/v1/tourist/auth/me'))->getStatusCode() === 401, 'Authenticated staff session CANNOT access /tourist/auth/me (401)');

    // -----------------------------------------------------------------------
    // 23–24. Inactive tourist login & active session invalidation
    // -----------------------------------------------------------------------
    $pdo->prepare("UPDATE tourists SET status = 'Inactive' WHERE id = :id")->execute([':id' => $t1Id]);
    $assert($router->dispatch($jsonReq('GET', '/api/v1/tourist/auth/me'))->getStatusCode() === 401, 'Deactivated tourist active session invalidated immediately (401)');
    $assert($router->dispatch($jsonReq('POST', '/api/v1/tourist/auth/login', [
        'email' => 'tourist1.m20@example.com',
        'password' => 'Travel2026',
    ]))->getStatusCode() === 403, 'Inactive tourist login rejected with 403');
    $pdo->prepare("UPDATE tourists SET status = 'Active' WHERE id = :id")->execute([':id' => $t1Id]);

    // -----------------------------------------------------------------------
    // 25–30 & 32. Password change + CROSS-DEVICE session_version revocation!
    // -----------------------------------------------------------------------
    [$deviceA] = $buildEnv();
    [$deviceB] = $buildEnv();

    $assert($deviceA->dispatch($jsonReq('POST', '/api/v1/tourist/auth/login', [
        'email' => 'tourist1.m20@example.com',
        'password' => 'Travel2026',
    ]))->getStatusCode() === 200, 'Device A logs in cleanly');

    $assert($deviceB->dispatch($jsonReq('POST', '/api/v1/tourist/auth/login', [
        'email' => 'tourist1.m20@example.com',
        'password' => 'Travel2026',
    ]))->getStatusCode() === 200, 'Device B logs in cleanly (simultaneous session)');

    $assert($deviceA->dispatch($jsonReq('POST', '/api/v1/tourist/auth/change-password', [
        'current_password' => 'WrongCurrent1',
        'new_password' => 'NewTravel2027',
        'new_password_confirmation' => 'NewTravel2027',
    ]))->getStatusCode() === 401, 'Password change rejects incorrect current password (401)');

    $assert($deviceA->dispatch($jsonReq('POST', '/api/v1/tourist/auth/change-password', [
        'current_password' => 'Travel2026',
        'new_password' => 'short',
        'new_password_confirmation' => 'short',
    ]))->getStatusCode() === 422, 'Password change rejects weak new password (422)');

    $assert($deviceA->dispatch($jsonReq('POST', '/api/v1/tourist/auth/change-password', [
        'current_password' => 'Travel2026',
        'new_password' => 'NewTravel2027',
        'new_password_confirmation' => 'Mismatch2027',
    ]))->getStatusCode() === 422, 'Password change rejects confirmation mismatch (422)');

    $prevVersion = (int) $pdo->query("SELECT session_version FROM tourists WHERE id = '{$t1Id}'")->fetchColumn();
    $chgRes = $deviceA->dispatch($jsonReq('POST', '/api/v1/tourist/auth/change-password', [
        'current_password' => 'Travel2026',
        'new_password' => 'NewTravel2027',
        'new_password_confirmation' => 'NewTravel2027',
    ]));
    $newVersion = (int) $pdo->query("SELECT session_version FROM tourists WHERE id = '{$t1Id}'")->fetchColumn();

    $assert($chgRes->getStatusCode() === 200 && $newVersion === $prevVersion + 1, 'Password change succeeds (200) and atomically increments session_version');
    $assert($deviceA->dispatch($jsonReq('GET', '/api/v1/tourist/auth/me'))->getStatusCode() === 401, 'Current session (Device A) is destroyed after password change (401)');

    $devBRes = $deviceB->dispatch($jsonReq('GET', '/api/v1/tourist/auth/me'));
    $assert(
        $devBRes->getStatusCode() === 401 && str_contains((string) ($devBRes->getPayload()['message'] ?? ''), 'revoked'),
        'Other active session (Device B) is immediately revoked via session_version mismatch (401)'
    );

    $assert($deviceA->dispatch($jsonReq('POST', '/api/v1/tourist/auth/login', [
        'email' => 'tourist1.m20@example.com',
        'password' => 'Travel2026',
    ]))->getStatusCode() === 401, 'Old password rejected after change (401)');

    $assert($deviceA->dispatch($jsonReq('POST', '/api/v1/tourist/auth/login', [
        'email' => 'tourist1.m20@example.com',
        'password' => 'NewTravel2027',
    ]))->getStatusCode() === 200, 'New password accepted on fresh login (200)');

    // Logout
    $assert($deviceA->dispatch($jsonReq('POST', '/api/v1/tourist/auth/logout'))->getStatusCode() === 200, 'Tourist logout returns 200');
    $assert($deviceA->dispatch($jsonReq('GET', '/api/v1/tourist/auth/me'))->getStatusCode() === 401, 'GET /tourist/auth/me returns 401 after logout');

    // -----------------------------------------------------------------------
    // 31 & 33. SQL injection & malformed requests
    // -----------------------------------------------------------------------
    $assert($router->dispatch($jsonReq('POST', '/api/v1/tourist/auth/login', [
        'email' => "' OR '1'='1",
        'password' => "' OR '1'='1",
    ]))->getStatusCode() === 422, 'SQL injection email rejected cleanly at validation layer');

    $assert($router->dispatch($jsonReq('POST', '/api/v1/tourist/auth/register', []))->getStatusCode() === 422, 'Empty registration payload returns 422');
    $assert($router->dispatch($jsonReq('PUT', '/api/v1/tourist/auth/me', []))->getStatusCode() === 401, 'Empty unauthenticated profile update returns 401');
} finally {
    $cleanup();
}

// Verify zero seeded data modified
$finalUsersCount = (int) $pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
$finalTouristsCount = (int) $pdo->query('SELECT COUNT(*) FROM tourists')->fetchColumn();
$finalBookingsCount = (int) $pdo->query('SELECT COUNT(*) FROM bookings')->fetchColumn();
$assert(
    $finalUsersCount === $initialUsersCount
        && $finalTouristsCount === $initialTouristsCount
        && $finalBookingsCount === $initialBookingsCount,
    "Original seeded users, tourists, and bookings counts preserved ({$finalUsersCount}, {$finalTouristsCount}, {$finalBookingsCount})"
);

echo "\nTourist Auth API Test Summary: {$passed} passed, {$failed} failed\n";
exit($failed === 0 ? 0 : 1);
