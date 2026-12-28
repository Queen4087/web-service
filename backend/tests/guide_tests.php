<?php

declare(strict_types=1);

use App\Core\Database;
use App\Core\Request;
use App\Core\Router;
use App\Core\SessionManager;

/**
 * Group 5 Tour Management — Tour Guides Management REST API Tests (Milestone 15)
 *
 * Covers all 31+ required CRUD, RBAC, pagination, search, JSON array validation,
 * language/specialty filtering, user-account linking/unlinking, duplicate constraints,
 * schedule FK deletion protection, and SQL injection checks against live MariaDB/MySQL.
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
    if (!is_string($encoded)) {
        return false;
    }
    return str_contains($encoded, 'password_hash') || str_contains($encoded, '$2y$');
};

$tempGuideIds = ['guide-m15-temp', 'guide-m15-linked', 'guide-m15-dup-test', 'guide-m15-role-test'];
$tempUserId = 'usr-m15-temp-guide';

$cleanup = static function () use ($pdo, $tempGuideIds, $tempUserId): void {
    foreach ($tempGuideIds as $id) {
        $pdo->prepare('DELETE FROM tour_guides WHERE id = :id')->execute([':id' => $id]);
    }
    $pdo->prepare('DELETE FROM users WHERE id = :id')->execute([':id' => $tempUserId]);
};

$cleanup();
$initialGuideCount = (int) $pdo->query('SELECT COUNT(*) FROM tour_guides')->fetchColumn();
$initialUserCount = (int) $pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();

try {
    // Create a temporary unlinked Tour Guide staff user account for linking tests
    $tempHash = password_hash('TempGuide!123', PASSWORD_BCRYPT, ['cost' => 10]);
    $pdo->prepare(
        'INSERT INTO users (id, full_name, email, password_hash, role, status)
         VALUES (:id, :name, :email, :hash, :role, :status)'
    )->execute([
        ':id' => $tempUserId,
        ':name' => 'Temp Guide User',
        ':email' => 'temp.guide.m15@group5tours.example',
        ':hash' => $tempHash,
        ':role' => 'Tour Guide',
        ':status' => 'Active',
    ]);

    // -----------------------------------------------------------------------
    // 1. Unauthenticated requests return HTTP 401
    // -----------------------------------------------------------------------
    [$unauthRouter] = $buildEnv();
    $assert($unauthRouter->dispatch($jsonReq('GET', '/api/v1/guides'))->getStatusCode() === 401, 'Unauthenticated GET /guides returns 401');
    $assert($unauthRouter->dispatch($jsonReq('GET', '/api/v1/guides/guide-abebe-kassa'))->getStatusCode() === 401, 'Unauthenticated GET /guides/{id} returns 401');
    $assert($unauthRouter->dispatch($jsonReq('POST', '/api/v1/guides', ['full_name' => 'X']))->getStatusCode() === 401, 'Unauthenticated POST /guides returns 401');
    $assert($unauthRouter->dispatch($jsonReq('PUT', '/api/v1/guides/guide-abebe-kassa', ['full_name' => 'X']))->getStatusCode() === 401, 'Unauthenticated PUT /guides/{id} returns 401');
    $assert($unauthRouter->dispatch($jsonReq('DELETE', '/api/v1/guides/guide-abebe-kassa'))->getStatusCode() === 401, 'Unauthenticated DELETE /guides/{id} returns 401');

    // -----------------------------------------------------------------------
    // 2, 3, 4. RBAC (Admin OK, Manager OK, Tour Guide 403)
    // -----------------------------------------------------------------------
    [$adminRouter] = $buildEnv();
    $assert($login($adminRouter, 'admin@group5tours.example') === 200, 'Admin login succeeds');
    $adminListRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/guides'));
    $assert($adminListRes->getStatusCode() === 200, 'Admin can list guides (200)');

    [$mgrRouter] = $buildEnv();
    $assert($login($mgrRouter, 'manager@group5tours.example') === 200, 'Manager login succeeds');
    $assert($mgrRouter->dispatch($jsonReq('GET', '/api/v1/guides'))->getStatusCode() === 200, 'Manager can list guides (200)');

    [$guideRouter] = $buildEnv();
    $assert($login($guideRouter, 'kedir.mohammed@group5tours.example') === 200, 'Tour Guide login succeeds');
    $assert($guideRouter->dispatch($jsonReq('GET', '/api/v1/guides', [], [], ['X-User-Role' => 'Admin']))->getStatusCode() === 403, 'Tour Guide GET /guides returns 403');
    $assert($guideRouter->dispatch($jsonReq('GET', '/api/v1/guides/guide-abebe-kassa'))->getStatusCode() === 403, 'Tour Guide GET /guides/{id} returns 403');
    $assert($guideRouter->dispatch($jsonReq('POST', '/api/v1/guides', ['full_name' => 'Nope', 'role' => 'Admin']))->getStatusCode() === 403, 'Tour Guide POST /guides returns 403');
    $assert($guideRouter->dispatch($jsonReq('PUT', '/api/v1/guides/guide-abebe-kassa', ['full_name' => 'Nope']))->getStatusCode() === 403, 'Tour Guide PUT /guides/{id} returns 403');
    $assert($guideRouter->dispatch($jsonReq('DELETE', '/api/v1/guides/guide-abebe-kassa'))->getStatusCode() === 403, 'Tour Guide DELETE /guides/{id} returns 403');

    // -----------------------------------------------------------------------
    // 5, 6, 7, 8. Pagination, search, filters (status, availability, language, specialty), sort whitelist
    // -----------------------------------------------------------------------
    $listData = $adminListRes->getPayload()['data'] ?? [];
    $pagination = $listData['pagination'] ?? [];
    $assert(
        ($pagination['page'] ?? 0) === 1
            && ($pagination['per_page'] ?? 0) === 10
            && ($pagination['total'] ?? 0) === $initialGuideCount,
        'Pagination defaults to page=1, per_page=10 with accurate total'
    );
    $assert(!$containsPasswordHash($adminListRes->getPayload()), 'GET /guides never exposes password_hash');

    $capRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/guides', [], ['per_page' => '500']));
    $assert(($capRes->getPayload()['data']['pagination']['per_page'] ?? 0) === 100, 'Maximum per_page capped at 100');

    $searchNameRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/guides', [], ['search' => 'Kedir']));
    $assert(count($searchNameRes->getPayload()['data']['items'] ?? []) === 1, 'Search by guide name returns Kedir Mohammed');

    $searchEmailRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/guides', [], ['search' => 'hiwot.g@']));
    $assert(count($searchEmailRes->getPayload()['data']['items'] ?? []) === 1, 'Search by guide email returns Hiwot Gebremichael');

    $statusFilterRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/guides', [], ['status' => 'Inactive']));
    $assert(
        count($statusFilterRes->getPayload()['data']['items'] ?? []) === 1
            && ($statusFilterRes->getPayload()['data']['items'][0]['id'] ?? '') === 'guide-bethlehem-worku',
        'Filter by status=Inactive returns Bethlehem Worku'
    );

    $availFilterRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/guides', [], ['availability' => 'On Tour']));
    $assert(
        count($availFilterRes->getPayload()['data']['items'] ?? []) === 1
            && ($availFilterRes->getPayload()['data']['items'][0]['id'] ?? '') === 'guide-kedir-mohammed',
        'Filter by availability=On Tour returns Kedir Mohammed'
    );

    $langFilterRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/guides', [], ['language' => 'arabic']));
    $langItems = $langFilterRes->getPayload()['data']['items'] ?? [];
    $assert(
        count($langItems) === 1 && ($langItems[0]['id'] ?? '') === 'guide-kedir-mohammed',
        'Filter by language=arabic matches JSON array case-insensitively',
        'count=' . count($langItems)
    );

    $specFilterRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/guides', [], ['specialty' => 'Archaeology']));
    $specItems = $specFilterRes->getPayload()['data']['items'] ?? [];
    $assert(
        count($specItems) === 1 && ($specItems[0]['id'] ?? '') === 'guide-hiwot-gebremichael',
        'Filter by specialty=Archaeology matches JSON array',
        'count=' . count($specItems)
    );

    $sortDescRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/guides', [], ['sort' => 'years_experience', 'order' => 'desc']));
    $assert(
        ($sortDescRes->getPayload()['data']['items'][0]['id'] ?? '') === 'guide-dawit-tadesse',
        'Sorting by years_experience DESC places Dawit Tadesse (14 yrs) first'
    );

    $badSortRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/guides', [], ['sort' => 'full_name; DROP TABLE tour_guides;--']));
    $assert($badSortRes->getStatusCode() === 422, 'Non-whitelisted sort column rejected with 422');

    // -----------------------------------------------------------------------
    // 9 & 10. Retrieve existing guide (with linked user & schedule summary) & nonexistent
    // -----------------------------------------------------------------------
    $showRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/guides/guide-abebe-kassa'));
    $shown = $showRes->getPayload()['data']['guide'] ?? [];
    $assert(
        $showRes->getStatusCode() === 200
            && is_array($shown['languages'] ?? null)
            && is_array($shown['specialties'] ?? null)
            && ($shown['user']['id'] ?? '') === 'usr-guide-02'
            && isset($shown['schedules_summary']['total'])
            && !$containsPasswordHash($showRes->getPayload()),
        'GET existing guide returns arrays, sanitized linked user, schedule summary, and no hash'
    );
    $assert($adminRouter->dispatch($jsonReq('GET', '/api/v1/guides/guide-nonexistent-99'))->getStatusCode() === 404, 'GET nonexistent guide returns 404');

    // -----------------------------------------------------------------------
    // 11–17. Create valid guide, validation errors, duplicate email, JSON array rules
    // -----------------------------------------------------------------------
    $baseGuidePayload = [
        'id' => 'guide-m15-temp',
        'full_name' => '  Yonas Hailu  ',
        'email' => '  YONAS.HAILU@group5tours.example  ',
        'phone' => '+251 900 555 101',
        'profile_image' => 'assets/images/guide-abebe.jpg',
        'bio' => 'Experienced Rift Valley guide specializing in eco-tourism and photography routes.',
        'years_experience' => 7,
        'languages' => ['  Amharic  ', 'English', 'amharic', 'French'],
        'specialties' => ['Eco-Tourism', 'Photography Tours', 'eco-tourism'],
        'certifications' => 'Rift Valley Licensed Guide #ET-999',
        'availability' => 'Available',
        'status' => 'Active',
    ];
    $createRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/guides', $baseGuidePayload));
    $created = $createRes->getPayload()['data']['guide'] ?? [];
    $assert(
        $createRes->getStatusCode() === 201
            && ($created['full_name'] ?? '') === 'Yonas Hailu'
            && ($created['email'] ?? '') === 'yonas.hailu@group5tours.example'
            && ($created['languages'] ?? []) === ['Amharic', 'English', 'French']
            && ($created['specialties'] ?? []) === ['Eco-Tourism', 'Photography Tours'],
        'POST valid guide returns 201, trims/lowercases email, and deduplicates languages & specialties'
    );

    $assert($adminRouter->dispatch($jsonReq('POST', '/api/v1/guides', ['full_name' => 'Only']))->getStatusCode() === 422, 'POST missing required fields returns 422');

    $badEmailRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/guides', array_merge($baseGuidePayload, [
        'id' => 'guide-m15-dup-test',
        'email' => 'not-an-email',
    ])));
    $assert($badEmailRes->getStatusCode() === 422, 'POST invalid email returns 422');

    $dupEmailRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/guides', array_merge($baseGuidePayload, [
        'id' => 'guide-m15-dup-test',
        'email' => 'yonas.hailu@group5tours.example',
    ])));
    $assert($dupEmailRes->getStatusCode() === 409, 'POST duplicate email returns 409');

    $badLangRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/guides', array_merge($baseGuidePayload, [
        'id' => 'guide-m15-dup-test',
        'email' => 'bad.lang@group5tours.example',
        'languages' => ['Amharic', '   ', 123],
    ])));
    $assert($badLangRes->getStatusCode() === 422 && isset($badLangRes->getPayload()['data']['errors']['languages']), 'POST rejects empty/non-string items in languages array (422)');

    $badSpecRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/guides', array_merge($baseGuidePayload, [
        'id' => 'guide-m15-dup-test',
        'email' => 'bad.spec@group5tours.example',
        'specialties' => [str_repeat('S', 90)],
    ])));
    $assert($badSpecRes->getStatusCode() === 422 && isset($badSpecRes->getPayload()['data']['errors']['specialties']), 'POST rejects excessively long specialty items (422)');

    $badJsonStructRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/guides', array_merge($baseGuidePayload, [
        'id' => 'guide-m15-dup-test',
        'email' => 'bad.json@group5tours.example',
        'languages' => '["Amharic",',
        'specialties' => ['a' => 'assoc-not-list'],
    ])));
    $assert(
        $badJsonStructRes->getStatusCode() === 422
            && isset($badJsonStructRes->getPayload()['data']['errors']['languages'], $badJsonStructRes->getPayload()['data']['errors']['specialties']),
        'POST rejects raw malformed JSON string and non-list objects for languages/specialties (422)'
    );

    // -----------------------------------------------------------------------
    // 18–22. User Account Linking rules
    // -----------------------------------------------------------------------
    $linkedCreateRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/guides', array_merge($baseGuidePayload, [
        'id' => 'guide-m15-linked',
        'email' => 'linked.guide.m15@group5tours.example',
        'user_id' => $tempUserId,
    ])));
    $linkedGuide = $linkedCreateRes->getPayload()['data']['guide'] ?? [];
    $assert(
        $linkedCreateRes->getStatusCode() === 201 && ($linkedGuide['user']['id'] ?? '') === $tempUserId,
        'POST links valid Tour Guide user account cleanly (201)'
    );

    // Verify AuthService resolves newly linked guide_id on login!
    [$tempGuideSessionRouter] = $buildEnv();
    $tempAuthLogin = $tempGuideSessionRouter->dispatch($jsonReq('POST', '/api/v1/auth/login', [
        'email' => 'temp.guide.m15@group5tours.example',
        'password' => 'TempGuide!123',
    ]));
    $assert(
        $tempAuthLogin->getStatusCode() === 200
            && ($tempAuthLogin->getPayload()['data']['user']['guide_id'] ?? '') === 'guide-m15-linked',
        'AuthService resolves newly linked guide_id seamlessly on login'
    );

    $adminLinkRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/guides', array_merge($baseGuidePayload, [
        'id' => 'guide-m15-role-test',
        'email' => 'admin.link@group5tours.example',
        'user_id' => 'usr-admin-01',
    ])));
    $assert($adminLinkRes->getStatusCode() === 422, 'POST rejects linking an Admin account as a guide (422)');

    $mgrLinkRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/guides', array_merge($baseGuidePayload, [
        'id' => 'guide-m15-role-test',
        'email' => 'mgr.link@group5tours.example',
        'user_id' => 'usr-manager-01',
    ])));
    $assert($mgrLinkRes->getStatusCode() === 422, 'POST rejects linking a Manager account as a guide (422)');

    $missingUserRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/guides', array_merge($baseGuidePayload, [
        'id' => 'guide-m15-role-test',
        'email' => 'ghost.user@group5tours.example',
        'user_id' => 'usr-does-not-exist',
    ])));
    $assert($missingUserRes->getStatusCode() === 422, 'POST rejects nonexistent user_id (422)');

    $dupUserRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/guides', array_merge($baseGuidePayload, [
        'id' => 'guide-m15-role-test',
        'email' => 'dup.user@group5tours.example',
        'user_id' => $tempUserId,
    ])));
    $assert($dupUserRes->getStatusCode() === 409, 'POST rejects linking one user to multiple guide profiles (409)');

    // -----------------------------------------------------------------------
    // 23–26. Update guide info, arrays, unlink user safely, nonexistent -> 404
    // -----------------------------------------------------------------------
    $updRes = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/guides/guide-m15-linked', [
        'years_experience' => 10,
        'availability' => 'Unavailable',
        'languages' => ['Amharic', 'German'],
        'specialties' => ['Wildlife & Birding'],
    ]));
    $updGuide = $updRes->getPayload()['data']['guide'] ?? [];
    $assert(
        $updRes->getStatusCode() === 200
            && ($updGuide['years_experience'] ?? 0) === 10
            && ($updGuide['availability'] ?? '') === 'Unavailable',
        'PUT updates guide profile fields cleanly (200)'
    );
    $assert(
        ($updGuide['languages'] ?? []) === ['Amharic', 'German']
            && ($updGuide['specialties'] ?? []) === ['Wildlife & Birding'],
        'PUT updates languages and specialties arrays cleanly'
    );

    $badUpdAdmin = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/guides/guide-m15-linked', ['user_id' => 'usr-admin-01']));
    $assert($badUpdAdmin->getStatusCode() === 422, 'PUT rejects linking Admin account (422)');
    $stillLinked = $adminRouter->dispatch($jsonReq('GET', '/api/v1/guides/guide-m15-linked'))->getPayload()['data']['guide'] ?? [];
    $assert(($stillLinked['user_id'] ?? '') === $tempUserId, 'Existing user link preserved after failed PUT');

    $unlinkRes = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/guides/guide-m15-linked', ['user_id' => null]));
    $unlinked = $unlinkRes->getPayload()['data']['guide'] ?? [];
    $assert(
        $unlinkRes->getStatusCode() === 200
            && $unlinked['user_id'] === null
            && $unlinked['user'] === null,
        'PUT with user_id=null safely unlinks user account'
    );

    $assert($adminRouter->dispatch($jsonReq('PUT', '/api/v1/guides/guide-missing-xyz', ['status' => 'Inactive']))->getStatusCode() === 404, 'PUT nonexistent guide returns 404');

    // -----------------------------------------------------------------------
    // 27, 28, 29. Delete schedule-referenced (409), delete unused (200), user preserved
    // -----------------------------------------------------------------------
    $delRefRes = $adminRouter->dispatch($jsonReq('DELETE', '/api/v1/guides/guide-abebe-kassa'));
    $assert(
        $delRefRes->getStatusCode() === 409 && ($delRefRes->getPayload()['data']['schedule_count'] ?? 0) >= 1,
        'DELETE guide referenced by tour_schedules returns 409'
    );

    // Re-link temp user to guide-m15-linked, delete guide-m15-linked, verify user still exists
    $adminRouter->dispatch($jsonReq('PUT', '/api/v1/guides/guide-m15-linked', ['user_id' => $tempUserId]));
    $delUnusedRes = $adminRouter->dispatch($jsonReq('DELETE', '/api/v1/guides/guide-m15-linked'));
    $assert($delUnusedRes->getStatusCode() === 200, 'DELETE unused guide returns 200');
    $userStillExists = (int) $pdo->query("SELECT COUNT(*) FROM users WHERE id = '{$tempUserId}'")->fetchColumn();
    $assert($userStillExists === 1, 'Associated staff user account is NOT deleted when guide profile is deleted');

    // -----------------------------------------------------------------------
    // 30. SQL injection resistance
    // -----------------------------------------------------------------------
    $sqliSearch = $adminRouter->dispatch($jsonReq('GET', '/api/v1/guides', [], ['search' => "' OR '1'='1' --"]));
    $assert($sqliSearch->getStatusCode() === 200 && count($sqliSearch->getPayload()['data']['items'] ?? []) === 0, 'SQL injection in guide search returns 0 rows safely');

    $sqliLang = $adminRouter->dispatch($jsonReq('GET', '/api/v1/guides', [], ['language' => "' OR 1=1 --"]));
    $assert($sqliLang->getStatusCode() === 200 && count($sqliLang->getPayload()['data']['items'] ?? []) === 0, 'SQL injection in language JSON filter returns 0 rows safely');

    $sqliId = $adminRouter->dispatch($jsonReq('GET', '/api/v1/guides/' . rawurlencode("guide-abebe-kassa' OR '1'='1")));
    $assert($sqliId->getStatusCode() === 404, 'SQL injection in guide path ID returns 404 safely');
} finally {
    $cleanup();
}

// ---------------------------------------------------------------------------
// 31. Verify original seeded counts unchanged after all tests & cleanup
// ---------------------------------------------------------------------------
$finalGuideCount = (int) $pdo->query('SELECT COUNT(*) FROM tour_guides')->fetchColumn();
$finalUserCount = (int) $pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
$assert(
    $finalGuideCount === $initialGuideCount && $finalUserCount === $initialUserCount,
    "Original seeded guide and user counts unchanged ({$finalGuideCount}, {$finalUserCount})"
);

echo "\nTour Guide API Test Summary: {$passed} passed, {$failed} failed\n";
exit($failed === 0 ? 0 : 1);
