<?php

declare(strict_types=1);

use App\Core\Database;
use App\Core\Request;
use App\Core\Router;
use App\Core\SessionManager;

/**
 * Group 5 Tour Management — Destinations Management REST API Tests (Milestone 13)
 *
 * Verifies all 23+ required CRUD, RBAC, pagination, search, sorting whitelist,
 * validation, duplicate conflict, foreign-key/itinerary protection, and SQL injection
 * checks against the live XAMPP MySQL/MariaDB database.
 * Uses controlled temporary records and restores clean seed state in finally blocks.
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

// Track temporary records created during this test run for guaranteed cleanup.
$tempDestIds = ['dest-m13-created', 'dest-m13-itin-only'];
$tempPkgId = 'pkg-m13-temp-itin';

$cleanup = static function () use ($pdo, $tempDestIds, $tempPkgId): void {
    $pdo->prepare('DELETE FROM package_itineraries WHERE package_id = :pkg')->execute([':pkg' => $tempPkgId]);
    $pdo->prepare('DELETE FROM package_destinations WHERE package_id = :pkg')->execute([':pkg' => $tempPkgId]);
    $pdo->prepare('DELETE FROM tour_packages WHERE id = :pkg')->execute([':pkg' => $tempPkgId]);
    foreach ($tempDestIds as $id) {
        $pdo->prepare('DELETE FROM destinations WHERE id = :id')->execute([':id' => $id]);
    }
};

$cleanup();

$initialTotalCount = (int) $pdo->query('SELECT COUNT(*) FROM destinations')->fetchColumn();

try {
    // -----------------------------------------------------------------------
    // 1 & 2. Endpoint protection — unauthenticated requests return HTTP 401
    // -----------------------------------------------------------------------
    [$unauthRouter] = $buildEnv();
    $assert($unauthRouter->dispatch($jsonReq('GET', '/api/v1/destinations'))->getStatusCode() === 401, 'Unauthenticated GET /destinations returns 401');
    $assert($unauthRouter->dispatch($jsonReq('GET', '/api/v1/destinations/dest-lalibela'))->getStatusCode() === 401, 'Unauthenticated GET /destinations/{id} returns 401');
    $assert($unauthRouter->dispatch($jsonReq('POST', '/api/v1/destinations', ['name' => 'X']))->getStatusCode() === 401, 'Unauthenticated POST /destinations returns 401');
    $assert($unauthRouter->dispatch($jsonReq('PUT', '/api/v1/destinations/dest-lalibela', ['name' => 'X']))->getStatusCode() === 401, 'Unauthenticated PUT /destinations/{id} returns 401');
    $assert($unauthRouter->dispatch($jsonReq('DELETE', '/api/v1/destinations/dest-lalibela'))->getStatusCode() === 401, 'Unauthenticated DELETE /destinations/{id} returns 401');

    // -----------------------------------------------------------------------
    // 3, 4, 5. RBAC — Admin allowed, Manager allowed, Tour Guide blocked (403)
    // -----------------------------------------------------------------------
    [$adminRouter] = $buildEnv();
    $assert($login($adminRouter, 'admin@group5tours.example') === 200, 'Admin login succeeds');
    $adminListRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/destinations'));
    $assert($adminListRes->getStatusCode() === 200, 'Admin can list destinations (200)');

    [$mgrRouter] = $buildEnv();
    $assert($login($mgrRouter, 'manager@group5tours.example') === 200, 'Manager login succeeds');
    $assert($mgrRouter->dispatch($jsonReq('GET', '/api/v1/destinations'))->getStatusCode() === 200, 'Manager can list destinations (200)');

    [$guideRouter] = $buildEnv();
    $assert($login($guideRouter, 'kedir.mohammed@group5tours.example') === 200, 'Tour Guide login succeeds');
    $assert($guideRouter->dispatch($jsonReq('GET', '/api/v1/destinations', [], [], ['X-User-Role' => 'Admin']))->getStatusCode() === 403, 'Tour Guide GET /destinations returns 403 (ignores spoofed header)');
    $assert($guideRouter->dispatch($jsonReq('GET', '/api/v1/destinations/dest-lalibela'))->getStatusCode() === 403, 'Tour Guide GET /destinations/{id} returns 403');
    $assert($guideRouter->dispatch($jsonReq('POST', '/api/v1/destinations', ['name' => 'Nope', 'role' => 'Admin']))->getStatusCode() === 403, 'Tour Guide POST /destinations returns 403 (ignores body role)');
    $assert($guideRouter->dispatch($jsonReq('PUT', '/api/v1/destinations/dest-lalibela', ['name' => 'Nope']))->getStatusCode() === 403, 'Tour Guide PUT /destinations/{id} returns 403');
    $assert($guideRouter->dispatch($jsonReq('DELETE', '/api/v1/destinations/dest-lalibela'))->getStatusCode() === 403, 'Tour Guide DELETE /destinations/{id} returns 403');

    // -----------------------------------------------------------------------
    // 6 & 7. Pagination defaults & max per-page enforcement
    // -----------------------------------------------------------------------
    $pagination = $adminListRes->getPayload()['data']['pagination'] ?? [];
    $items = $adminListRes->getPayload()['data']['items'] ?? [];
    $assert(
        ($pagination['page'] ?? 0) === 1
            && ($pagination['per_page'] ?? 0) === 10
            && ($pagination['total'] ?? 0) === $initialTotalCount
            && count($items) === min(10, $initialTotalCount),
        'Pagination defaults to page=1, per_page=10 with accurate total',
        json_encode($pagination) ?: ''
    );

    $maxCapRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/destinations', [], ['per_page' => '500']));
    $assert(
        $maxCapRes->getStatusCode() === 200
            && ($maxCapRes->getPayload()['data']['pagination']['per_page'] ?? 0) === 100,
        'Maximum per_page is capped at 100 when client requests 500'
    );

    $page2Res = $adminRouter->dispatch($jsonReq('GET', '/api/v1/destinations', [], ['page' => '2', 'per_page' => '3']));
    $p2Meta = $page2Res->getPayload()['data']['pagination'] ?? [];
    $assert(
        $page2Res->getStatusCode() === 200
            && ($p2Meta['page'] ?? 0) === 2
            && ($p2Meta['has_prev'] ?? false) === true
            && count($page2Res->getPayload()['data']['items'] ?? []) === 3,
        'Page 2 with per_page=3 returns correct slice and has_prev=true'
    );

    $badPageRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/destinations', [], ['page' => '0']));
    $assert($badPageRes->getStatusCode() === 422, 'Invalid page=0 returns 422');

    // -----------------------------------------------------------------------
    // 8 & 9. Search by name and search by region
    // -----------------------------------------------------------------------
    $searchNameRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/destinations', [], ['search' => 'Lalibela']));
    $searchNameItems = $searchNameRes->getPayload()['data']['items'] ?? [];
    $assert(
        $searchNameRes->getStatusCode() === 200
            && count($searchNameItems) === 1
            && ($searchNameItems[0]['id'] ?? '') === 'dest-lalibela',
        'Search by destination name returns Lalibela only'
    );

    $searchRegionRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/destinations', [], ['search' => 'Amhara']));
    $searchRegionItems = $searchRegionRes->getPayload()['data']['items'] ?? [];
    $assert(
        $searchRegionRes->getStatusCode() === 200 && count($searchRegionItems) === 3,
        'Search by region returns all 3 Amhara Region destinations',
        'count=' . count($searchRegionItems)
    );

    // -----------------------------------------------------------------------
    // 10. Sorting whitelist & order (asc / desc)
    // -----------------------------------------------------------------------
    $sortDescRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/destinations', [], ['sort' => 'name', 'order' => 'desc']));
    $descFirst = $sortDescRes->getPayload()['data']['items'][0]['name'] ?? '';
    $assert(
        $sortDescRes->getStatusCode() === 200 && $descFirst === 'Simien Mountains',
        'Sorting by name DESC places Simien Mountains first',
        "first={$descFirst}"
    );

    $sortBadRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/destinations', [], ['sort' => 'name; DROP TABLE destinations; --']));
    $assert($sortBadRes->getStatusCode() === 422, 'Non-whitelisted sort column rejected with 422');

    $orderBadRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/destinations', [], ['sort' => 'name', 'order' => 'sideways']));
    $assert($orderBadRes->getStatusCode() === 422, 'Invalid sort order rejected with 422');

    // -----------------------------------------------------------------------
    // 11 & 12. Retrieve existing vs nonexistent destination
    // -----------------------------------------------------------------------
    $showRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/destinations/dest-lalibela'));
    $shown = $showRes->getPayload()['data']['destination'] ?? [];
    $assert(
        $showRes->getStatusCode() === 200
            && ($shown['name'] ?? '') === 'Lalibela'
            && ($shown['package_count'] ?? -1) >= 1,
        'GET /destinations/dest-lalibela returns 200 with derived package_count'
    );

    $missingRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/destinations/dest-does-not-exist'));
    $assert($missingRes->getStatusCode() === 404, 'GET nonexistent destination returns 404');

    // -----------------------------------------------------------------------
    // 13, 14, 15, 16. Create valid, missing fields, invalid input, duplicate
    // -----------------------------------------------------------------------
    $validPayload = [
        'id' => 'dest-m13-created',
        'name' => '  Sof Omar Caves  ',
        'city' => '  Robe / Bale  ',
        'region' => 'Oromia Region',
        'short_description' => 'Dramatic subterranean limestone cave system carved by the Weyib River.',
        'full_description' => 'One of the longest cave systems in Africa, featuring soaring vaulted limestone chambers and scenic river crossings in southeastern Ethiopia.',
        'image_path' => 'assets/images/bale-mountains.jpg',
        'image_alt' => 'Entrance of Sof Omar limestone caves',
        'status' => 'Active',
    ];
    $createRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/destinations', $validPayload));
    $createdDest = $createRes->getPayload()['data']['destination'] ?? [];
    $assert(
        $createRes->getStatusCode() === 201
            && ($createdDest['id'] ?? '') === 'dest-m13-created'
            && ($createdDest['name'] ?? '') === 'Sof Omar Caves'
            && ($createdDest['city'] ?? '') === 'Robe / Bale',
        'POST valid destination returns 201 and trims text inputs'
    );

    $missingFieldsRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/destinations', ['name' => 'Partial']));
    $assert($missingFieldsRes->getStatusCode() === 422, 'POST missing required fields returns 422');

    $invalidInputRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/destinations', [
        'name' => 'A',
        'city' => 'Valid City',
        'region' => 'Oromia Region',
        'short_description' => 'Too',
        'full_description' => str_repeat('x', 5005),
        'image_path' => 'javascript:alert(1)',
        'status' => 'Pending',
    ]));
    $invErrors = $invalidInputRes->getPayload()['data']['errors'] ?? [];
    $assert(
        $invalidInputRes->getStatusCode() === 422
            && isset($invErrors['name'], $invErrors['short_description'], $invErrors['full_description'], $invErrors['image_path'], $invErrors['status']),
        'POST invalid/excessive/unsafe input returns 422 with field errors',
        implode(', ', array_keys($invErrors))
    );

    // Duplicate (name, region) conflict -> 409
    $dupRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/destinations', array_merge($validPayload, [
        'id' => 'dest-m13-dup-attempt',
        'name' => 'Sof Omar Caves',
    ])));
    $assert($dupRes->getStatusCode() === 409, 'POST duplicate destination (same name + region) returns 409');

    // -----------------------------------------------------------------------
    // 17 & 18. Update existing, conflict on duplicate, nonexistent -> 404
    // -----------------------------------------------------------------------
    $updateRes = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/destinations/dest-m13-created', [
        'status' => 'Inactive',
        'city' => 'Ginir / Bale',
    ]));
    $updatedDest = $updateRes->getPayload()['data']['destination'] ?? [];
    $assert(
        $updateRes->getStatusCode() === 200
            && ($updatedDest['status'] ?? '') === 'Inactive'
            && ($updatedDest['city'] ?? '') === 'Ginir / Bale'
            && ($updatedDest['name'] ?? '') === 'Sof Omar Caves',
        'PUT updates existing destination cleanly and returns 200'
    );

    // Attempt updating name+region to collide with existing seeded destination (Lalibela / Amhara Region)
    $dupUpdateRes = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/destinations/dest-m13-created', [
        'name' => 'Lalibela',
        'region' => 'Amhara Region',
    ]));
    $assert($dupUpdateRes->getStatusCode() === 409, 'PUT causing duplicate (name, region) returns 409');

    // Confirm failed update left original record intact
    $afterFailedUpd = $adminRouter->dispatch($jsonReq('GET', '/api/v1/destinations/dest-m13-created'));
    $assert(
        ($afterFailedUpd->getPayload()['data']['destination']['name'] ?? '') === 'Sof Omar Caves',
        'Existing record remains unchanged after failed 409 update'
    );

    $missingUpdRes = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/destinations/dest-missing-xyz', ['status' => 'Active']));
    $assert($missingUpdRes->getStatusCode() === 404, 'PUT nonexistent destination returns 404');

    // -----------------------------------------------------------------------
    // 19. Delete unused destination returns 200 and removes row
    // -----------------------------------------------------------------------
    $delUnusedRes = $adminRouter->dispatch($jsonReq('DELETE', '/api/v1/destinations/dest-m13-created'));
    $assert($delUnusedRes->getStatusCode() === 200, 'DELETE unused destination returns 200');
    $assert($adminRouter->dispatch($jsonReq('GET', '/api/v1/destinations/dest-m13-created'))->getStatusCode() === 404, 'Deleted destination is no longer retrievable (404)');

    $delMissingRes = $adminRouter->dispatch($jsonReq('DELETE', '/api/v1/destinations/dest-m13-created'));
    $assert($delMissingRes->getStatusCode() === 404, 'DELETE nonexistent destination returns 404');

    // -----------------------------------------------------------------------
    // 20. Return 409 when referenced by a package (seeded dest-lalibela)
    // -----------------------------------------------------------------------
    $delPkgRefRes = $adminRouter->dispatch($jsonReq('DELETE', '/api/v1/destinations/dest-lalibela'));
    $assert(
        $delPkgRefRes->getStatusCode() === 409 && ($delPkgRefRes->getPayload()['data']['package_count'] ?? 0) >= 1,
        'DELETE destination referenced by tour package returns 409'
    );
    $assert($adminRouter->dispatch($jsonReq('GET', '/api/v1/destinations/dest-lalibela'))->getStatusCode() === 200, 'Referenced destination Lalibela remains intact after 409');

    // -----------------------------------------------------------------------
    // 21. Return 409 when referenced by an itinerary day ONLY (no package_destinations row)
    // -----------------------------------------------------------------------
    $itinCreate = $adminRouter->dispatch($jsonReq('POST', '/api/v1/destinations', [
        'id' => 'dest-m13-itin-only',
        'name' => 'Temp Itinerary Stop',
        'city' => 'Temp City',
        'region' => 'Addis Ababa',
        'short_description' => 'Temporary stop linked only from package_itineraries.',
        'full_description' => 'Temporary stop created strictly to test HTTP 409 itinerary deletion protection.',
        'image_path' => 'assets/images/harar.jpg',
        'status' => 'Active',
    ]));
    $assert($itinCreate->getStatusCode() === 201, 'Created temporary itinerary-only destination');

    $pdo->prepare(
        'INSERT INTO tour_packages (id, name, short_description, full_description, cover_image, duration_days, price, max_participants, status)
         VALUES (:id, :name, :short, :full, :img, 2, 100.00, 10, :status)'
    )->execute([
        ':id' => $tempPkgId,
        ':name' => 'Temp M13 Test Package',
        ':short' => 'Temp test package for itinerary FK check.',
        ':full' => 'Temp test package created and cleaned up by destination_tests.php.',
        ':img' => 'assets/images/harar.jpg',
        ':status' => 'Draft',
    ]);

    $pdo->prepare(
        'INSERT INTO package_itineraries (package_id, day_number, title, description, destination_id)
         VALUES (:pkg, 1, :title, :desc, :dest)'
    )->execute([
        ':pkg' => $tempPkgId,
        ':title' => 'Temp Day 1',
        ':desc' => 'References temp destination without package_destinations link.',
        ':dest' => 'dest-m13-itin-only',
    ]);

    $delItinRefRes = $adminRouter->dispatch($jsonReq('DELETE', '/api/v1/destinations/dest-m13-itin-only'));
    $assert(
        $delItinRefRes->getStatusCode() === 409 && ($delItinRefRes->getPayload()['data']['itinerary_count'] ?? 0) === 1,
        'DELETE destination referenced by package_itineraries ONLY returns 409'
    );
    $assert($adminRouter->dispatch($jsonReq('GET', '/api/v1/destinations/dest-m13-itin-only'))->getStatusCode() === 200, 'Itinerary-referenced destination remains intact after 409');

    // -----------------------------------------------------------------------
    // 22. SQL injection resistance in search, region, and path ID
    // -----------------------------------------------------------------------
    $sqliSearchRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/destinations', [], ['search' => "' OR '1'='1' --"]));
    $assert(
        $sqliSearchRes->getStatusCode() === 200 && count($sqliSearchRes->getPayload()['data']['items'] ?? []) === 0,
        'SQL injection attempt in search returns 0 rows safely'
    );

    $sqliIdRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/destinations/' . rawurlencode("dest-lalibela' OR '1'='1")));
    $assert($sqliIdRes->getStatusCode() === 404, 'SQL injection attempt in path ID returns 404 safely');
} finally {
    $cleanup();
}

// ---------------------------------------------------------------------------
// 23. Confirm original seeded data remains untouched after all tests & cleanup
// ---------------------------------------------------------------------------
$finalTotalCount = (int) $pdo->query('SELECT COUNT(*) FROM destinations')->fetchColumn();
$assert(
    $finalTotalCount === $initialTotalCount,
    "Seeded destination count unchanged after tests and cleanup ({$finalTotalCount} === {$initialTotalCount})"
);

echo "\nDestination API Test Summary: {$passed} passed, {$failed} failed\n";
exit($failed === 0 ? 0 : 1);
