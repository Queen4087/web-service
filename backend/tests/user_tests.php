<?php

declare(strict_types=1);

use App\Core\Database;
use App\Core\Request;
use App\Core\Router;
use App\Core\SessionManager;

/**
 * Group 5 Tour Management — Users & Staff Account Management API Tests (Milestone 19)
 *
 * Covers all 30+ required security, RBAC, CRUD, bcrypt hashing, zero hash leak,
 * self-protection, last-active-Admin protection, safe deactivation, AuthService
 * session invalidation, Tour Guide linking, historical payment preservation,
 * SQL injection protection, and seeded data preservation checks.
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
    $session = new SessionManager(
        array_merge(is_array($config['session'] ?? null) ? $config['session'] : [], [
            'lifetime' => 3600,
            'idle_timeout' => 1800,
        ]),
        static fn(): int => $now,
        true
    );
    $router = new Router();
    $registerRoutes($router, $config, $database, $session);
    return [new CsrfTestRouter($router, $session), $session];
};

$jsonReq = static function (string $method, string $path, array $body = [], array $query = [], array $headers = []): Request {
    $allHeaders = array_merge(['Content-Type' => 'application/json'], $headers);
    $rawBody = $body !== [] ? (json_encode($body) ?: '') : '';
    return new Request($method, $path, $query, $allHeaders, $rawBody);
};

$login = static function (CsrfTestRouter|Router $router, string $email, string $password = 'Demo@2026') use ($jsonReq): int {
    return $router->dispatch($jsonReq('POST', '/api/v1/auth/login', [
        'email' => $email,
        'password' => $password,
    ]))->getStatusCode();
};

$containsPasswordHash = static function (mixed $value): bool {
    $encoded = json_encode($value);
    return is_string($encoded) && (str_contains($encoded, 'password_hash') || str_contains($encoded, '$2y$'));
};

$tempUserIds = ['usr-m19-admin2', 'usr-m19-mgr', 'usr-m19-guide', 'usr-m19-dup'];
$tempGuideId = 'guide-m19-unlinked';

$cleanup = static function () use ($pdo, $tempUserIds, $tempGuideId): void {
    $pdo->prepare('DELETE FROM tour_guides WHERE id = :id')->execute([':id' => $tempGuideId]);
    foreach ($tempUserIds as $uid) {
        $pdo->prepare('UPDATE tour_guides SET user_id = NULL WHERE user_id = :uid')->execute([':uid' => $uid]);
        $pdo->prepare('DELETE FROM users WHERE id = :id')->execute([':id' => $uid]);
    }
};

$cleanup();
$initialUserCount = (int) $pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
$initialGuideCount = (int) $pdo->query('SELECT COUNT(*) FROM tour_guides')->fetchColumn();
$initialPaymentCount = (int) $pdo->query('SELECT COUNT(*) FROM booking_payments')->fetchColumn();

try {
    // Seed one unlinked temporary guide profile for linking tests
    $pdo->prepare(
        "INSERT INTO tour_guides (id, user_id, full_name, email, phone, bio, years_experience, languages_json, specialties_json, availability, status)
         VALUES (:id, NULL, 'M19 Unlinked Guide', 'm19.guide.profile@group5tours.example', '+251 900 777 888', 'Temporary guide profile for Milestone 19 linking tests.', 4, '[\"Amharic\",\"English\"]', '[\"Eco-Tourism\"]', 'Available', 'Active')"
    )->execute([':id' => $tempGuideId]);

    // -----------------------------------------------------------------------
    // 1. Unauthenticated requests return HTTP 401
    // -----------------------------------------------------------------------
    [$unauthRouter] = $buildEnv();
    $assert($unauthRouter->dispatch($jsonReq('GET', '/api/v1/users'))->getStatusCode() === 401, 'Unauthenticated GET /users returns 401');
    $assert($unauthRouter->dispatch($jsonReq('GET', '/api/v1/users/usr-admin-01'))->getStatusCode() === 401, 'Unauthenticated GET /users/{id} returns 401');
    $assert($unauthRouter->dispatch($jsonReq('POST', '/api/v1/users', ['email' => 'a@b.com']))->getStatusCode() === 401, 'Unauthenticated POST /users returns 401');
    $assert($unauthRouter->dispatch($jsonReq('PUT', '/api/v1/users/usr-manager-01', ['full_name' => 'X']))->getStatusCode() === 401, 'Unauthenticated PUT /users/{id} returns 401');
    $assert($unauthRouter->dispatch($jsonReq('DELETE', '/api/v1/users/usr-manager-01'))->getStatusCode() === 401, 'Unauthenticated DELETE /users/{id} returns 401');

    // -----------------------------------------------------------------------
    // 2, 3, 4. Authorization (Admin ONLY; Manager & Tour Guide 403)
    // -----------------------------------------------------------------------
    [$adminRouter] = $buildEnv();
    $assert($login($adminRouter, 'admin@group5tours.example') === 200, 'Admin login succeeds');
    $adminList = $adminRouter->dispatch($jsonReq('GET', '/api/v1/users'));
    $assert(
        $adminList->getStatusCode() === 200
            && ($adminList->getPayload()['data']['pagination']['total'] ?? 0) === $initialUserCount
            && !$containsPasswordHash($adminList->getPayload()),
        'Admin can list users without exposing password hashes'
    );

    [$mgrRouter] = $buildEnv();
    $assert($login($mgrRouter, 'manager@group5tours.example') === 200, 'Manager login succeeds');
    $assert($mgrRouter->dispatch($jsonReq('GET', '/api/v1/users', [], [], ['X-User-Role' => 'Admin']))->getStatusCode() === 403, 'Manager GET /users returns 403 (ignores spoofed header)');
    $assert($mgrRouter->dispatch($jsonReq('POST', '/api/v1/users', ['email' => 'x@example.com', 'role' => 'Admin']))->getStatusCode() === 403, 'Manager POST /users returns 403');
    $assert($mgrRouter->dispatch($jsonReq('PUT', '/api/v1/users/usr-manager-01', ['role' => 'Admin']))->getStatusCode() === 403, 'Manager PUT /users/{id} (role escalation) returns 403');
    $assert($mgrRouter->dispatch($jsonReq('DELETE', '/api/v1/users/usr-guide-01'))->getStatusCode() === 403, 'Manager DELETE /users/{id} returns 403');

    [$guideRouter] = $buildEnv();
    $assert($login($guideRouter, 'kedir.mohammed@group5tours.example') === 200, 'Tour Guide login succeeds');
    $assert($guideRouter->dispatch($jsonReq('GET', '/api/v1/users'))->getStatusCode() === 403, 'Tour Guide GET /users returns 403');
    $assert($guideRouter->dispatch($jsonReq('GET', '/api/v1/users/usr-guide-01'))->getStatusCode() === 403, 'Tour Guide GET /users/{id} returns 403');
    $assert($guideRouter->dispatch($jsonReq('POST', '/api/v1/users', ['email' => 'g@example.com']))->getStatusCode() === 403, 'Tour Guide POST /users returns 403');
    $assert($guideRouter->dispatch($jsonReq('PUT', '/api/v1/users/usr-guide-01', ['full_name' => 'No']))->getStatusCode() === 403, 'Tour Guide PUT /users/{id} returns 403');
    $assert($guideRouter->dispatch($jsonReq('DELETE', '/api/v1/users/usr-guide-01'))->getStatusCode() === 403, 'Tour Guide DELETE /users/{id} returns 403');

    // -----------------------------------------------------------------------
    // 5–11. Listing, pagination, search, role/status filter, show, missing 404
    // -----------------------------------------------------------------------
    $pageRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/users', [], ['page' => '1', 'per_page' => '2']));
    $assert(
        $pageRes->getStatusCode() === 200
            && count($pageRes->getPayload()['data']['items'] ?? []) === 2
            && ($pageRes->getPayload()['data']['pagination']['has_next'] ?? false) === true,
        'Pagination returns 2 users on page 1 with has_next=true'
    );

    $searchRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/users', [], ['search' => 'Selamawit']));
    $assert(count($searchRes->getPayload()['data']['items'] ?? []) === 1, 'Search by name returns Selamawit Bekele');

    $roleFilterRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/users', [], ['role' => 'Tour Guide']));
    $assert(count($roleFilterRes->getPayload()['data']['items'] ?? []) === 2, 'Filter by role=Tour Guide returns 2 seeded guides');

    $statusFilterRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/users', [], ['status' => 'Active']));
    $assert(count($statusFilterRes->getPayload()['data']['items'] ?? []) === $initialUserCount, 'Filter by status=Active returns all seeded active users');

    $showAdminRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/users/usr-admin-01'));
    $adminDto = $showAdminRes->getPayload()['data']['user'] ?? [];
    $assert(
        $showAdminRes->getStatusCode() === 200
            && ($adminDto['recorded_payments_count'] ?? 0) >= 1
            && !$containsPasswordHash($showAdminRes->getPayload()),
        'GET /users/usr-admin-01 returns recorded_payments_count without password_hash'
    );
    $assert($adminRouter->dispatch($jsonReq('GET', '/api/v1/users/usr-missing-999'))->getStatusCode() === 404, 'GET nonexistent user returns 404');

    // -----------------------------------------------------------------------
    // 12–20. Create Admin/Manager/Guide, validation, hashing, invalid role
    // -----------------------------------------------------------------------
    $createAdminRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/users', [
        'id' => 'usr-m19-admin2',
        'full_name' => '  Second Admin  ',
        'email' => '  ADMIN2.M19@group5tours.example  ',
        'password' => 'StrongPass9',
        'password_confirmation' => 'StrongPass9',
        'role' => 'Admin',
        'status' => 'Active',
    ]));
    $assert(
        $createAdminRes->getStatusCode() === 201
            && ($createAdminRes->getPayload()['data']['user']['email'] ?? '') === 'admin2.m19@group5tours.example'
            && !$containsPasswordHash($createAdminRes->getPayload()),
        'POST creates Admin account (201), normalizes email, never leaks hash'
    );

    // Verify stored hash in DB is genuine bcrypt and matches plaintext via password_verify()
    $storedHash = (string) $pdo->query("SELECT password_hash FROM users WHERE id = 'usr-m19-admin2'")->fetchColumn();
    $assert(
        str_starts_with($storedHash, '$2y$') && password_verify('StrongPass9', $storedHash),
        'Created user password is stored as verifiable bcrypt hash (zero plaintext)'
    );

    $createMgrRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/users', [
        'id' => 'usr-m19-mgr',
        'full_name' => 'M19 Manager',
        'email' => 'mgr.m19@group5tours.example',
        'password' => 'MgrPass123',
        'role' => 'Manager',
    ]));
    $assert($createMgrRes->getStatusCode() === 201 && ($createMgrRes->getPayload()['data']['user']['role'] ?? '') === 'Manager', 'POST creates Manager account (201)');

    $createGuideRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/users', [
        'id' => 'usr-m19-guide',
        'full_name' => 'M19 Guide Account',
        'email' => 'guide.m19@group5tours.example',
        'password' => 'GuidePass1',
        'role' => 'Tour Guide',
        'guide_id' => $tempGuideId,
    ]));
    $createdGuideUser = $createGuideRes->getPayload()['data']['user'] ?? [];
    $assert(
        $createGuideRes->getStatusCode() === 201
            && ($createdGuideUser['guide_id'] ?? '') === $tempGuideId
            && ($createdGuideUser['guide']['id'] ?? '') === $tempGuideId,
        'POST creates Tour Guide account and links to existing unlinked guide profile'
    );

    $assert($adminRouter->dispatch($jsonReq('POST', '/api/v1/users', [
        'id' => 'usr-m19-dup',
        'full_name' => 'Bad Email',
        'email' => 'not-an-email',
        'password' => 'ValidPass1',
        'role' => 'Manager',
    ]))->getStatusCode() === 422, 'POST invalid email rejected with 422');

    $assert($adminRouter->dispatch($jsonReq('POST', '/api/v1/users', [
        'id' => 'usr-m19-dup',
        'full_name' => 'Dup Email',
        'email' => 'admin@group5tours.example',
        'password' => 'ValidPass1',
        'role' => 'Manager',
    ]))->getStatusCode() === 409, 'POST duplicate email rejected with 409');

    $assert($adminRouter->dispatch($jsonReq('POST', '/api/v1/users', [
        'id' => 'usr-m19-dup',
        'full_name' => 'Weak Pass',
        'email' => 'weak@group5tours.example',
        'password' => 'short',
        'role' => 'Manager',
    ]))->getStatusCode() === 422, 'POST weak password rejected with 422');

    $assert($adminRouter->dispatch($jsonReq('POST', '/api/v1/users', [
        'id' => 'usr-m19-dup',
        'full_name' => 'Mismatch Pass',
        'email' => 'mismatch@group5tours.example',
        'password' => 'StrongPass9',
        'password_confirmation' => 'Different9',
        'role' => 'Manager',
    ]))->getStatusCode() === 422, 'POST password_confirmation mismatch rejected with 422');

    $assert($adminRouter->dispatch($jsonReq('POST', '/api/v1/users', [
        'id' => 'usr-m19-dup',
        'full_name' => 'Bad Role',
        'email' => 'badrole@group5tours.example',
        'password' => 'StrongPass9',
        'role' => 'SuperAdmin',
    ]))->getStatusCode() === 422, 'POST invalid role rejected with 422');

    $assert($adminRouter->dispatch($jsonReq('POST', '/api/v1/users', [
        'id' => 'usr-m19-dup',
        'full_name' => 'Direct Hash',
        'email' => 'hash@group5tours.example',
        'password' => 'StrongPass9',
        'password_hash' => '$2y$10$fake',
        'role' => 'Manager',
    ]))->getStatusCode() === 422, 'POST setting password_hash directly rejected with 422');

    // -----------------------------------------------------------------------
    // 22–26. Self-protection, deactivation, login block, session invalidation, last Admin
    // -----------------------------------------------------------------------
    $assert($adminRouter->dispatch($jsonReq('PUT', '/api/v1/users/usr-admin-01', ['role' => 'Manager']))->getStatusCode() === 409, 'Admin cannot change their own role (409)');
    $assert($adminRouter->dispatch($jsonReq('PUT', '/api/v1/users/usr-admin-01', ['status' => 'Inactive']))->getStatusCode() === 409, 'Admin cannot deactivate own account via PUT (409)');
    $assert($adminRouter->dispatch($jsonReq('DELETE', '/api/v1/users/usr-admin-01'))->getStatusCode() === 409, 'Admin cannot deactivate own account via DELETE (409)');

    // Log in as usr-m19-mgr in a separate session, then deactivate via Admin -> session invalidated!
    [$tempMgrSessionRouter] = $buildEnv();
    $assert($login($tempMgrSessionRouter, 'mgr.m19@group5tours.example', 'MgrPass123') === 200, 'Newly created Manager can log in');
    $assert($tempMgrSessionRouter->dispatch($jsonReq('GET', '/api/v1/auth/me'))->getStatusCode() === 200, 'Active Manager session accesses /auth/me');

    $deactRes = $adminRouter->dispatch($jsonReq('DELETE', '/api/v1/users/usr-m19-mgr'));
    $assert(
        $deactRes->getStatusCode() === 200
            && ($deactRes->getPayload()['data']['deactivated'] ?? false) === true
            && ($deactRes->getPayload()['data']['deleted_physically'] ?? true) === false
            && ($deactRes->getPayload()['data']['user']['status'] ?? '') === 'Inactive',
        'DELETE safely deactivates user account without physical deletion'
    );

    $assert($tempMgrSessionRouter->dispatch($jsonReq('GET', '/api/v1/auth/me'))->getStatusCode() === 401, 'Existing session is invalidated immediately after account deactivation (401)');
    $assert($login($tempMgrSessionRouter, 'mgr.m19@group5tours.example', 'MgrPass123') === 403, 'Inactive user login is rejected with 403');

    // Last-active-Admin check: deactivate usr-m19-admin2 first, then test usr-admin-01 protection
    $adminRouter->dispatch($jsonReq('DELETE', '/api/v1/users/usr-m19-admin2'));
    [$admin2Check] = $buildEnv();
    $assert($login($admin2Check, 'admin2.m19@group5tours.example', 'StrongPass9') === 403, 'Deactivated second Admin cannot log in');

    // Now usr-admin-01 is the ONLY active Admin -> even using another active Admin session check via direct SQL/role test
    $pdo->prepare("UPDATE users SET status = 'Active' WHERE id = 'usr-m19-admin2'")->execute();
    [$admin2Router] = $buildEnv();
    $login($admin2Router, 'admin2.m19@group5tours.example', 'StrongPass9');
    $assert($admin2Router->dispatch($jsonReq('PUT', '/api/v1/users/usr-admin-01', ['role' => 'Manager']))->getStatusCode() === 200, 'Second Admin can demote first Admin when >= 2 active Admins exist');
    // Now usr-m19-admin2 is the ONLY active Admin -> cannot demote or deactivate itself!
    $assert($admin2Router->dispatch($jsonReq('PUT', '/api/v1/users/usr-m19-admin2', ['role' => 'Manager']))->getStatusCode() === 409, 'Last active Admin cannot be demoted (409)');
    $assert($admin2Router->dispatch($jsonReq('DELETE', '/api/v1/users/usr-m19-admin2'))->getStatusCode() === 409, 'Last active Admin cannot be deactivated (409)');
    // Restore usr-admin-01 to Admin immediately and re-authenticate because demotion revoked prior session (session_version++)
    $assert($adminRouter->dispatch($jsonReq('GET', '/api/v1/auth/me'))->getStatusCode() === 401, 'Demoted Admin session is immediately revoked (401)');
    $pdo->prepare("UPDATE users SET role = 'Admin', status = 'Active' WHERE id = 'usr-admin-01'")->execute();
    $assert($login($adminRouter, 'admin@group5tours.example', 'Demo@2026') === 200, 'Restored Admin can sign back in with fresh session');

    // -----------------------------------------------------------------------
    // 27–30. Guide linking conflict, historical payment preservation, SQLi, invalid bodies
    // -----------------------------------------------------------------------
    $demoteLinkedGuide = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/users/usr-m19-guide', ['role' => 'Manager']));
    $assert($demoteLinkedGuide->getStatusCode() === 409, 'Cannot change role of linked Tour Guide without unlinking guide_id first (409)');

    $unlinkGuideRes = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/users/usr-m19-guide', ['guide_id' => null]));
    $unlinkedUser = $unlinkGuideRes->getPayload()['data']['user'] ?? [];
    $assert(
        $unlinkGuideRes->getStatusCode() === 200
            && array_key_exists('guide_id', $unlinkedUser)
            && $unlinkedUser['guide_id'] === null
            && $unlinkedUser['guide'] === null,
        'PUT guide_id=null unlinks guide profile safely'
    );

    $paymentCheck = (int) $pdo->query("SELECT COUNT(*) FROM booking_payments WHERE recorded_by_user_id = 'usr-admin-01'")->fetchColumn();
    $assert($paymentCheck >= 1, 'Historical payment recorder relationships remain intact');

    $sqliSearch = $adminRouter->dispatch($jsonReq('GET', '/api/v1/users', [], ['search' => "' OR '1'='1' --"]));
    $assert($sqliSearch->getStatusCode() === 200 && count($sqliSearch->getPayload()['data']['items'] ?? []) === 0, 'SQL injection in user search returns 0 rows safely');

    $assert($adminRouter->dispatch($jsonReq('PUT', '/api/v1/users/usr-m19-mgr', []))->getStatusCode() === 422, 'PUT empty body rejected with 422');
    $assert($adminRouter->dispatch($jsonReq('PUT', '/api/v1/users/usr-m19-mgr', ['id' => 'usr-other']))->getStatusCode() === 422, 'PUT modifying user ID rejected with 422');
} finally {
    // Always restore usr-admin-01 safety in case of mid-test exception
    $pdo->prepare("UPDATE users SET role = 'Admin', status = 'Active' WHERE id = 'usr-admin-01'")->execute();
    $cleanup();
}

// Confirm seeded counts untouched
$finalUserCount = (int) $pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
$finalGuideCount = (int) $pdo->query('SELECT COUNT(*) FROM tour_guides')->fetchColumn();
$finalPaymentCount = (int) $pdo->query('SELECT COUNT(*) FROM booking_payments')->fetchColumn();
$assert(
    $finalUserCount === $initialUserCount
        && $finalGuideCount === $initialGuideCount
        && $finalPaymentCount === $initialPaymentCount,
    "Original seeded user, guide, and payment counts preserved ({$finalUserCount}, {$finalGuideCount}, {$finalPaymentCount})"
);

echo "\nUser API Test Summary: {$passed} passed, {$failed} failed\n";
exit($failed === 0 ? 0 : 1);
