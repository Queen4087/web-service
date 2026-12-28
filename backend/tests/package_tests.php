<?php

declare(strict_types=1);

use App\Core\Database;
use App\Core\Request;
use App\Core\Router;
use App\Core\SessionManager;

/**
 * Group 5 Tour Management — Tour Packages Management REST API Tests (Milestone 14)
 *
 * Covers all 29+ required CRUD, RBAC, pagination, filtering, sorting whitelist,
 * destination ordering, itinerary ordering, validation, transaction rollback,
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

$tempPkgIds = [
    'pkg-m14-simple',
    'pkg-m14-multi',
    'pkg-m14-dup-test',
    'pkg-m14-rollback-rel',
    'pkg-m14-rollback-itin',
];

$cleanup = static function () use ($pdo, $tempPkgIds): void {
    foreach ($tempPkgIds as $pkgId) {
        $pdo->prepare('DELETE FROM package_itineraries WHERE package_id = :id')->execute([':id' => $pkgId]);
        $pdo->prepare('DELETE FROM package_destinations WHERE package_id = :id')->execute([':id' => $pkgId]);
        $pdo->prepare('DELETE FROM tour_packages WHERE id = :id')->execute([':id' => $pkgId]);
    }
};

$cleanup();
$initialPkgCount = (int) $pdo->query('SELECT COUNT(*) FROM tour_packages')->fetchColumn();
$initialDestLinkCount = (int) $pdo->query('SELECT COUNT(*) FROM package_destinations')->fetchColumn();
$initialItinCount = (int) $pdo->query('SELECT COUNT(*) FROM package_itineraries')->fetchColumn();

try {
    // -----------------------------------------------------------------------
    // 1. Unauthenticated requests return HTTP 401
    // -----------------------------------------------------------------------
    [$unauthRouter] = $buildEnv();
    $assert($unauthRouter->dispatch($jsonReq('GET', '/api/v1/packages'))->getStatusCode() === 401, 'Unauthenticated GET /packages returns 401');
    $assert($unauthRouter->dispatch($jsonReq('GET', '/api/v1/packages/pkg-northern-history'))->getStatusCode() === 401, 'Unauthenticated GET /packages/{id} returns 401');
    $assert($unauthRouter->dispatch($jsonReq('POST', '/api/v1/packages', ['name' => 'X']))->getStatusCode() === 401, 'Unauthenticated POST /packages returns 401');
    $assert($unauthRouter->dispatch($jsonReq('PUT', '/api/v1/packages/pkg-northern-history', ['name' => 'X']))->getStatusCode() === 401, 'Unauthenticated PUT /packages/{id} returns 401');
    $assert($unauthRouter->dispatch($jsonReq('DELETE', '/api/v1/packages/pkg-northern-history'))->getStatusCode() === 401, 'Unauthenticated DELETE /packages/{id} returns 401');

    // -----------------------------------------------------------------------
    // 2, 3, 4. Role Authorization (Admin OK, Manager OK, Tour Guide 403)
    // -----------------------------------------------------------------------
    [$adminRouter] = $buildEnv();
    $assert($login($adminRouter, 'admin@group5tours.example') === 200, 'Admin login succeeds');
    $adminListRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/packages'));
    $assert($adminListRes->getStatusCode() === 200, 'Admin can list packages (200)');

    [$mgrRouter] = $buildEnv();
    $assert($login($mgrRouter, 'manager@group5tours.example') === 200, 'Manager login succeeds');
    $assert($mgrRouter->dispatch($jsonReq('GET', '/api/v1/packages'))->getStatusCode() === 200, 'Manager can list packages (200)');

    [$guideRouter] = $buildEnv();
    $assert($login($guideRouter, 'kedir.mohammed@group5tours.example') === 200, 'Tour Guide login succeeds');
    $assert($guideRouter->dispatch($jsonReq('GET', '/api/v1/packages', [], [], ['X-User-Role' => 'Admin']))->getStatusCode() === 403, 'Tour Guide GET /packages returns 403');
    $assert($guideRouter->dispatch($jsonReq('GET', '/api/v1/packages/pkg-northern-history'))->getStatusCode() === 403, 'Tour Guide GET /packages/{id} returns 403');
    $assert($guideRouter->dispatch($jsonReq('POST', '/api/v1/packages', ['name' => 'X', 'role' => 'Admin']))->getStatusCode() === 403, 'Tour Guide POST /packages returns 403');
    $assert($guideRouter->dispatch($jsonReq('PUT', '/api/v1/packages/pkg-northern-history', ['name' => 'X']))->getStatusCode() === 403, 'Tour Guide PUT /packages/{id} returns 403');
    $assert($guideRouter->dispatch($jsonReq('DELETE', '/api/v1/packages/pkg-northern-history'))->getStatusCode() === 403, 'Tour Guide DELETE /packages/{id} returns 403');

    // -----------------------------------------------------------------------
    // 5. Pagination defaults & max per_page cap
    // -----------------------------------------------------------------------
    $listData = $adminListRes->getPayload()['data'] ?? [];
    $pagination = $listData['pagination'] ?? [];
    $assert(
        ($pagination['page'] ?? 0) === 1
            && ($pagination['per_page'] ?? 0) === 10
            && ($pagination['total'] ?? 0) === $initialPkgCount,
        'Pagination defaults to page=1, per_page=10 with accurate total'
    );

    $capRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/packages', [], ['per_page' => '999']));
    $assert(($capRes->getPayload()['data']['pagination']['per_page'] ?? 0) === 100, 'Maximum per_page is capped at 100');

    $page2Res = $adminRouter->dispatch($jsonReq('GET', '/api/v1/packages', [], ['page' => '2', 'per_page' => '2']));
    $assert(
        $page2Res->getStatusCode() === 200
            && ($page2Res->getPayload()['data']['pagination']['page'] ?? 0) === 2
            && count($page2Res->getPayload()['data']['items'] ?? []) === 2,
        'Page 2 with per_page=2 returns correct slice'
    );

    // -----------------------------------------------------------------------
    // 6, 7, 8. Search, filtering (status, price, duration), sorting whitelist
    // -----------------------------------------------------------------------
    $searchRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/packages', [], ['search' => 'Simien']));
    $searchItems = $searchRes->getPayload()['data']['items'] ?? [];
    $assert(
        $searchRes->getStatusCode() === 200
            && count($searchItems) === 1
            && ($searchItems[0]['id'] ?? '') === 'pkg-simien-adventure',
        'Search by package name returns Simien Mountains Adventure only'
    );

    $statusFilterRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/packages', [], ['status' => 'Draft']));
    $draftItems = $statusFilterRes->getPayload()['data']['items'] ?? [];
    $assert(count($draftItems) === 1 && ($draftItems[0]['id'] ?? '') === 'pkg-eastern-culture', 'Filter by status=Draft returns Eastern Ethiopia Cultural Tour');

    $priceFilterRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/packages', [], ['min_price' => '500', 'max_price' => '1000']));
    $priceItems = $priceFilterRes->getPayload()['data']['items'] ?? [];
    $assert(count($priceItems) === 2, 'Filter by price range 500..1000 returns 2 packages', 'count=' . count($priceItems));

    $durationFilterRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/packages', [], ['min_duration' => '5', 'max_duration' => '7']));
    $durItems = $durationFilterRes->getPayload()['data']['items'] ?? [];
    $assert(count($durItems) === 2, 'Filter by duration range 5..7 returns 2 packages', 'count=' . count($durItems));

    $badRangeRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/packages', [], ['min_price' => '1200', 'max_price' => '500']));
    $assert($badRangeRes->getStatusCode() === 422, 'Invalid price range (min > max) returns 422');

    $sortDescRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/packages', [], ['sort' => 'price', 'order' => 'desc']));
    $topPkgId = $sortDescRes->getPayload()['data']['items'][0]['id'] ?? '';
    $assert($topPkgId === 'pkg-northern-history', 'Sorting by price DESC places Northern Ethiopia Historical Tour first');

    $badSortRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/packages', [], ['sort' => 'price; DROP TABLE tour_packages;--']));
    $assert($badSortRes->getStatusCode() === 422, 'Non-whitelisted sort column rejected with 422');

    // -----------------------------------------------------------------------
    // 9, 10, 11, 12. Retrieve package details with ordered destinations & itinerary
    // -----------------------------------------------------------------------
    $detailRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/packages/pkg-northern-history'));
    $pkg = $detailRes->getPayload()['data']['package'] ?? [];
    $destIds = array_column($pkg['destinations'] ?? [], 'id');
    $dayNumbers = array_column($pkg['itinerary'] ?? [], 'day_number');

    $assert($detailRes->getStatusCode() === 200 && ($pkg['id'] ?? '') === 'pkg-northern-history', 'GET existing package returns 200');
    $assert($destIds === ['dest-lalibela', 'dest-axum'], 'Package details include ordered destinations (Lalibela then Axum)', implode(',', $destIds));
    $assert($dayNumbers === [1, 2, 3, 4, 5, 6, 7], 'Package details include all 7 itinerary days in order', implode(',', $dayNumbers));
    $assert(($pkg['itinerary'][0]['destination']['name'] ?? '') === 'Lalibela', 'Itinerary day includes resolved destination details');
    $assert($adminRouter->dispatch($jsonReq('GET', '/api/v1/packages/pkg-nonexistent-99'))->getStatusCode() === 404, 'GET nonexistent package returns 404');

    // -----------------------------------------------------------------------
    // 13, 14, 15, 16, 17. Create validation & duplicate rejection
    // -----------------------------------------------------------------------
    $simpleCreate = $adminRouter->dispatch($jsonReq('POST', '/api/v1/packages', [
        'id' => 'pkg-m14-simple',
        'name' => '  Bale Wildlife Expedition  ',
        'short_description' => 'Guided highland safari across Sanetti Plateau and Harenna Forest.',
        'full_description' => 'Track endemic wildlife across Bale Mountains National Park with experienced naturalist guides and lodge stays.',
        'cover_image' => 'assets/images/bale-mountains.jpg',
        'duration_days' => 4,
        'price' => 1150.50,
        'max_participants' => 8,
        'status' => 'Draft',
        'destination_count' => 999, // Client-submitted derived count must be ignored
    ]));
    $createdSimple = $simpleCreate->getPayload()['data']['package'] ?? [];
    $assert(
        $simpleCreate->getStatusCode() === 201
            && ($createdSimple['name'] ?? '') === 'Bale Wildlife Expedition'
            && ($createdSimple['destination_count'] ?? -1) === 0,
        'POST valid package returns 201, trims name, and ignores spoofed destination_count'
    );

    $missingRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/packages', ['name' => 'Only Name']));
    $assert($missingRes->getStatusCode() === 422, 'POST missing required fields returns 422');

    $invalidNumsRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/packages', [
        'name' => 'Invalid Numeric Package',
        'short_description' => 'Short valid description text.',
        'full_description' => 'Long enough valid description text for package validation.',
        'cover_image' => 'javascript:alert(1)',
        'duration_days' => 0,
        'price' => -50,
        'max_participants' => 0,
        'status' => 'Published',
    ]));
    $numErrs = $invalidNumsRes->getPayload()['data']['errors'] ?? [];
    $assert(
        $invalidNumsRes->getStatusCode() === 422
            && isset($numErrs['duration_days'], $numErrs['price'], $numErrs['max_participants'], $numErrs['cover_image'], $numErrs['status']),
        'POST invalid price, duration, capacity, image, and status returns 422',
        implode(', ', array_keys($numErrs))
    );

    $dupNameRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/packages', [
        'id' => 'pkg-m14-dup-test',
        'name' => 'Bale Wildlife Expedition',
        'short_description' => 'Duplicate name attempt description.',
        'full_description' => 'Duplicate name attempt full description for conflict verification.',
        'cover_image' => 'assets/images/bale-mountains.jpg',
        'duration_days' => 3,
        'price' => 500,
        'max_participants' => 10,
        'status' => 'Draft',
    ]));
    $assert($dupNameRes->getStatusCode() === 409, 'POST duplicate package name returns 409');

    $badDestRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/packages', [
        'id' => 'pkg-m14-rollback-rel',
        'name' => 'Rollback Bad Destination Tour',
        'short_description' => 'Should fail validation and leave no DB rows.',
        'full_description' => 'Should reject nonexistent destination IDs without creating any partial package record.',
        'cover_image' => 'assets/images/konso.jpg',
        'duration_days' => 3,
        'price' => 600,
        'max_participants' => 10,
        'status' => 'Draft',
        'destinations' => [
            ['destination_id' => 'dest-konso', 'stop_order' => 1],
            ['destination_id' => 'dest-does-not-exist', 'stop_order' => 2],
        ],
    ]));
    $assert($badDestRes->getStatusCode() === 422, 'POST nonexistent destination ID returns 422');
    $chkNoPartial = (int) $pdo->query("SELECT COUNT(*) FROM tour_packages WHERE id = 'pkg-m14-rollback-rel'")->fetchColumn();
    $assert($chkNoPartial === 0, 'No partial package row exists after invalid destination rejection');

    // -----------------------------------------------------------------------
    // 18 & 19. Create package with multiple ordered destinations & itinerary days
    // -----------------------------------------------------------------------
    $multiRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/packages', [
        'id' => 'pkg-m14-multi',
        'name' => 'Southern Heritage & Wildlife Loop',
        'short_description' => 'Combine Konso cultural terraces with Bale Mountains highlands.',
        'full_description' => 'A curated southern circuit pairing UNESCO-listed Konso dry-stone terraces with Afro-alpine wildlife in Bale Mountains.',
        'cover_image' => 'assets/images/konso.jpg',
        'duration_days' => 3,
        'price' => 890,
        'max_participants' => 12,
        'status' => 'Active',
        'destinations' => [
            ['destination_id' => 'dest-bale-mountains', 'stop_order' => 2],
            ['destination_id' => 'dest-konso', 'stop_order' => 1],
        ],
        'itineraries' => [
            [
                'day_number' => 2,
                'title' => 'Transfer to Bale Highlands',
                'description' => 'Scenic drive toward Dinsho with wildlife observation stops.',
                'destination_id' => 'dest-bale-mountains',
            ],
            [
                'day_number' => 1,
                'title' => 'Konso Terraces Exploration',
                'description' => 'Guided walk through fortified villages and dry-stone terraces.',
                'destination_id' => 'dest-konso',
            ],
            [
                'day_number' => 3,
                'title' => 'Departure Briefing',
                'description' => 'Morning wrap-up and return transfer without specific stop.',
                'destination_id' => null,
            ],
        ],
    ]));
    $multiPkg = $multiRes->getPayload()['data']['package'] ?? [];
    $assert(
        $multiRes->getStatusCode() === 201
            && array_column($multiPkg['destinations'] ?? [], 'id') === ['dest-konso', 'dest-bale-mountains']
            && ($multiPkg['destination_count'] ?? 0) === 2,
        'POST package with multiple destinations preserves stop_order ordering'
    );
    $assert(
        array_column($multiPkg['itinerary'] ?? [], 'day_number') === [1, 2, 3]
            && isset($multiPkg['itinerary'][2])
            && array_key_exists('destination', $multiPkg['itinerary'][2])
            && $multiPkg['itinerary'][2]['destination'] === null
            && ($multiPkg['itinerary_count'] ?? 0) === 3,
        'POST package with multiple itinerary days preserves day_number ordering and nullable destination'
    );

    // -----------------------------------------------------------------------
    // 20, 21, 22, 23, 24, 25. Update info, destinations, itineraries & rollbacks
    // -----------------------------------------------------------------------
    $updRes = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/packages/pkg-m14-multi', [
        'price' => 940.00,
        'status' => 'Inactive',
        'destination_ids' => ['dest-lake-tana', 'dest-harar-jugol'],
        'itineraries' => [
            [
                'day_number' => 1,
                'title' => 'Lake Tana Morning Cruise',
                'description' => 'Visit island monasteries and reed boat craftsmen.',
                'destination_id' => 'dest-lake-tana',
            ],
            [
                'day_number' => 2,
                'title' => 'Harar Old Town Walk',
                'description' => 'Explore the fortified lanes and spice markets of Harar.',
                'destination_id' => 'dest-harar-jugol',
            ],
        ],
    ]));
    $updPkg = $updRes->getPayload()['data']['package'] ?? [];
    $assert(
        $updRes->getStatusCode() === 200
            && (float) ($updPkg['price'] ?? 0) === 940.00
            && ($updPkg['status'] ?? '') === 'Inactive',
        'PUT updates package information cleanly (200)'
    );
    $assert(
        array_column($updPkg['destinations'] ?? [], 'id') === ['dest-lake-tana', 'dest-harar-jugol'],
        'PUT replaces package destination relationships in order'
    );
    $assert(
        count($updPkg['itinerary'] ?? []) === 2
            && ($updPkg['itinerary'][0]['title'] ?? '') === 'Lake Tana Morning Cruise',
        'PUT replaces package itinerary days cleanly'
    );

    // Failed PUT with duplicate destination link must preserve existing data
    $badUpdDestRes = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/packages/pkg-m14-multi', [
        'name' => 'Should Not Persist',
        'destination_ids' => ['dest-lalibela', 'dest-lalibela'],
    ]));
    $assert($badUpdDestRes->getStatusCode() === 422, 'PUT rejects duplicate destination IDs (422)');
    $afterBadUpd = $adminRouter->dispatch($jsonReq('GET', '/api/v1/packages/pkg-m14-multi'))->getPayload()['data']['package'] ?? [];
    $assert(
        ($afterBadUpd['name'] ?? '') === 'Southern Heritage & Wildlife Loop'
            && array_column($afterBadUpd['destinations'] ?? [], 'id') === ['dest-lake-tana', 'dest-harar-jugol'],
        'Existing package & destinations remain unchanged after failed relationship update'
    );

    // Failed PUT with duplicate itinerary day must preserve existing data
    $badUpdItinRes = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/packages/pkg-m14-multi', [
        'name' => 'Should Not Persist Either',
        'itineraries' => [
            ['day_number' => 1, 'title' => 'Day One A', 'description' => 'Valid day description one.'],
            ['day_number' => 1, 'title' => 'Day One B', 'description' => 'Duplicate day number should fail.'],
        ],
    ]));
    $assert($badUpdItinRes->getStatusCode() === 422, 'PUT rejects duplicate itinerary day numbers (422)');
    $afterBadItin = $adminRouter->dispatch($jsonReq('GET', '/api/v1/packages/pkg-m14-multi'))->getPayload()['data']['package'] ?? [];
    $assert(
        ($afterBadItin['name'] ?? '') === 'Southern Heritage & Wildlife Loop'
            && count($afterBadItin['itinerary'] ?? []) === 2,
        'Existing package & itinerary remain unchanged after failed itinerary update'
    );

    // DB-level transaction rollback check (simulate mid-transaction failure on itinerary insert)
    $pdo->beginTransaction();
    try {
        $pdo->prepare(
            'INSERT INTO tour_packages (id, name, short_description, full_description, cover_image, duration_days, price, max_participants, status)
             VALUES (:id, :name, :short, :full, :img, 2, 100.00, 10, :status)'
        )->execute([
            ':id' => 'pkg-m14-rollback-itin',
            ':name' => 'Mid-Tx Rollback Test',
            ':short' => 'Valid package inserted before failing itinerary.',
            ':full' => 'Valid package inserted inside transaction before forced FK failure.',
            ':img' => 'assets/images/lalibela.jpg',
            ':status' => 'Draft',
        ]);
        $pdo->prepare(
            'INSERT INTO package_destinations (package_id, destination_id, stop_order)
             VALUES (:pkg, :dest, 1)'
        )->execute([':pkg' => 'pkg-m14-rollback-itin', ':dest' => 'dest-lalibela']);
        // Intentionally violate FK constraint on itinerary insert
        $pdo->prepare(
            'INSERT INTO package_itineraries (package_id, day_number, title, description, destination_id)
             VALUES (:pkg, 1, :title, :desc, :dest)'
        )->execute([
            ':pkg' => 'pkg-m14-rollback-itin',
            ':title' => 'Broken FK Day',
            ':desc' => 'Triggers FK error and forces full rollback.',
            ':dest' => 'dest-does-not-exist',
        ]);
        $pdo->commit();
    } catch (\PDOException) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
    }
    $rbPkg = (int) $pdo->query("SELECT COUNT(*) FROM tour_packages WHERE id = 'pkg-m14-rollback-itin'")->fetchColumn();
    $rbRel = (int) $pdo->query("SELECT COUNT(*) FROM package_destinations WHERE package_id = 'pkg-m14-rollback-itin'")->fetchColumn();
    $assert($rbPkg === 0 && $rbRel === 0, 'Transaction rollback leaves zero package or destination rows on itinerary FK failure');

    $assert($adminRouter->dispatch($jsonReq('PUT', '/api/v1/packages/pkg-missing-999', ['status' => 'Active']))->getStatusCode() === 404, 'PUT nonexistent package returns 404');

    // -----------------------------------------------------------------------
    // 26 & 27. Delete unused package (200) vs schedule-referenced package (409)
    // -----------------------------------------------------------------------
    $delUnused = $adminRouter->dispatch($jsonReq('DELETE', '/api/v1/packages/pkg-m14-multi'));
    $assert($delUnused->getStatusCode() === 200, 'DELETE unused package returns 200');
    $assert($adminRouter->dispatch($jsonReq('GET', '/api/v1/packages/pkg-m14-multi'))->getStatusCode() === 404, 'Deleted package returns 404');
    $orphanedDests = (int) $pdo->query("SELECT COUNT(*) FROM package_destinations WHERE package_id = 'pkg-m14-multi'")->fetchColumn();
    $orphanedItins = (int) $pdo->query("SELECT COUNT(*) FROM package_itineraries WHERE package_id = 'pkg-m14-multi'")->fetchColumn();
    $assert($orphanedDests === 0 && $orphanedItins === 0, 'No orphaned destination or itinerary rows remain after package deletion');

    $delRef = $adminRouter->dispatch($jsonReq('DELETE', '/api/v1/packages/pkg-northern-history'));
    $assert(
        $delRef->getStatusCode() === 409 && ($delRef->getPayload()['data']['schedule_count'] ?? 0) >= 1,
        'DELETE package referenced by tour_schedules returns 409'
    );
    $assert($adminRouter->dispatch($jsonReq('GET', '/api/v1/packages/pkg-northern-history'))->getStatusCode() === 200, 'Schedule-referenced package remains intact after 409');

    // -----------------------------------------------------------------------
    // 28. SQL injection resistance
    // -----------------------------------------------------------------------
    $sqliSearch = $adminRouter->dispatch($jsonReq('GET', '/api/v1/packages', [], ['search' => "' OR '1'='1' --"]));
    $assert($sqliSearch->getStatusCode() === 200 && count($sqliSearch->getPayload()['data']['items'] ?? []) === 0, 'SQL injection in package search returns 0 rows safely');

    $sqliId = $adminRouter->dispatch($jsonReq('GET', '/api/v1/packages/' . rawurlencode("pkg-northern-history' OR '1'='1")));
    $assert($sqliId->getStatusCode() === 404, 'SQL injection in package path ID returns 404 safely');
} finally {
    $cleanup();
}

// ---------------------------------------------------------------------------
// 29. Verify original seeded counts remain unchanged after all tests & cleanup
// ---------------------------------------------------------------------------
$finalPkgCount = (int) $pdo->query('SELECT COUNT(*) FROM tour_packages')->fetchColumn();
$finalDestLinkCount = (int) $pdo->query('SELECT COUNT(*) FROM package_destinations')->fetchColumn();
$finalItinCount = (int) $pdo->query('SELECT COUNT(*) FROM package_itineraries')->fetchColumn();

$assert(
    $finalPkgCount === $initialPkgCount
        && $finalDestLinkCount === $initialDestLinkCount
        && $finalItinCount === $initialItinCount,
    "Original seeded package, destination-link, and itinerary counts unchanged ({$finalPkgCount}, {$finalDestLinkCount}, {$finalItinCount})"
);

echo "\nTour Package API Test Summary: {$passed} passed, {$failed} failed\n";
exit($failed === 0 ? 0 : 1);
