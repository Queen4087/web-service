<?php

declare(strict_types=1);

use App\Core\Database;
use App\Core\Request;
use App\Core\Router;
use App\Core\SessionManager;

/**
 * Group 5 Tour Management — Tour Scheduling REST API Tests (Milestone 16)
 *
 * Covers all 30+ required CRUD, RBAC, Tour Guide scoping, date validation,
 * guide overlap (including inclusive boundaries & update self-exclusion),
 * package capacity bounds, booking preservation, deletion protection,
 * pagination, sorting whitelist, and SQL injection checks against MariaDB/MySQL.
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

$tempScheduleIds = [
    'SCH-M16-TEST-1',
    'SCH-M16-TEST-2',
    'SCH-M16-OVERLAP',
    'SCH-M16-BOUNDARY',
    'SCH-M16-CANCELLED',
];

$cleanup = static function () use ($pdo, $tempScheduleIds): void {
    foreach ($tempScheduleIds as $id) {
        $pdo->prepare('DELETE FROM tour_schedules WHERE id = :id')->execute([':id' => $id]);
    }
};

$cleanup();
$initialSchedCount = (int) $pdo->query('SELECT COUNT(*) FROM tour_schedules')->fetchColumn();
$initialBookingCount = (int) $pdo->query('SELECT COUNT(*) FROM bookings')->fetchColumn();

try {
    // -----------------------------------------------------------------------
    // 1. Unauthenticated requests return HTTP 401
    // -----------------------------------------------------------------------
    [$unauthRouter] = $buildEnv();
    $assert($unauthRouter->dispatch($jsonReq('GET', '/api/v1/schedules'))->getStatusCode() === 401, 'Unauthenticated GET /schedules returns 401');
    $assert($unauthRouter->dispatch($jsonReq('GET', '/api/v1/schedules/SCH-2026-001'))->getStatusCode() === 401, 'Unauthenticated GET /schedules/{id} returns 401');
    $assert($unauthRouter->dispatch($jsonReq('POST', '/api/v1/schedules', ['package_id' => 'x']))->getStatusCode() === 401, 'Unauthenticated POST /schedules returns 401');
    $assert($unauthRouter->dispatch($jsonReq('PUT', '/api/v1/schedules/SCH-2026-001', ['status' => 'Ongoing']))->getStatusCode() === 401, 'Unauthenticated PUT /schedules/{id} returns 401');
    $assert($unauthRouter->dispatch($jsonReq('DELETE', '/api/v1/schedules/SCH-2026-001'))->getStatusCode() === 401, 'Unauthenticated DELETE /schedules/{id} returns 401');

    // -----------------------------------------------------------------------
    // 2–8. RBAC — Admin, Manager, Tour Guide scoping & write blocks
    // -----------------------------------------------------------------------
    [$adminRouter] = $buildEnv();
    $assert($login($adminRouter, 'admin@group5tours.example') === 200, 'Admin login succeeds');
    $adminList = $adminRouter->dispatch($jsonReq('GET', '/api/v1/schedules'));
    $assert(
        $adminList->getStatusCode() === 200
            && ($adminList->getPayload()['data']['pagination']['total'] ?? 0) === $initialSchedCount
            && !$containsPasswordHash($adminList->getPayload()),
        'Admin can list all schedules without exposing password hashes'
    );

    [$mgrRouter] = $buildEnv();
    $assert($login($mgrRouter, 'manager@group5tours.example') === 200, 'Manager login succeeds');
    $assert($mgrRouter->dispatch($jsonReq('GET', '/api/v1/schedules'))->getStatusCode() === 200, 'Manager can list all schedules');

    // Tour Guide: Kedir Mohammed (assigned to SCH-2026-001 only)
    [$guideRouter] = $buildEnv();
    $assert($login($guideRouter, 'kedir.mohammed@group5tours.example') === 200, 'Tour Guide login succeeds');

    $guideList = $guideRouter->dispatch($jsonReq('GET', '/api/v1/schedules'));
    $guideItems = $guideList->getPayload()['data']['items'] ?? [];
    $assert(
        $guideList->getStatusCode() === 200
            && count($guideItems) === 1
            && ($guideItems[0]['id'] ?? '') === 'SCH-2026-001',
        'Tour Guide lists ONLY their own assigned schedule (SCH-2026-001)'
    );

    $guideBypass = $guideRouter->dispatch($jsonReq('GET', '/api/v1/schedules', [], ['guide_id' => 'guide-abebe-kassa']));
    $assert($guideBypass->getStatusCode() === 403, 'Tour Guide cannot bypass scope with ?guide_id=other-guide (403)');

    $assert($guideRouter->dispatch($jsonReq('GET', '/api/v1/schedules/SCH-2026-001'))->getStatusCode() === 200, 'Tour Guide can view own schedule details (200)');
    $assert($guideRouter->dispatch($jsonReq('GET', '/api/v1/schedules/SCH-2026-003'))->getStatusCode() === 403, 'Tour Guide cannot view another guide schedule (403)');
    $assert($guideRouter->dispatch($jsonReq('POST', '/api/v1/schedules', ['package_id' => 'pkg-simien-adventure', 'role' => 'Admin']))->getStatusCode() === 403, 'Tour Guide cannot create schedules (403)');
    $assert($guideRouter->dispatch($jsonReq('PUT', '/api/v1/schedules/SCH-2026-001', ['status' => 'Completed']))->getStatusCode() === 403, 'Tour Guide cannot update schedules via admin endpoint (403)');
    $assert($guideRouter->dispatch($jsonReq('DELETE', '/api/v1/schedules/SCH-2026-001'))->getStatusCode() === 403, 'Tour Guide cannot delete schedules (403)');

    // -----------------------------------------------------------------------
    // 9–14. Create validation (valid, bad package, bad guide, inactive guide, bad dates, bad status)
    // -----------------------------------------------------------------------
    $createRes = $mgrRouter->dispatch($jsonReq('POST', '/api/v1/schedules', [
        'id' => 'SCH-M16-TEST-1',
        'package_id' => 'pkg-lake-tana-discovery',
        'guide_id' => 'guide-abebe-kassa',
        'departure_date' => '2027-03-01',
        'return_date' => '2027-03-03',
        'max_participants' => 14,
        'booked_participants' => 99, // Must be ignored (always derived from bookings)
        'status' => 'Upcoming',
        'notes' => 'Spring lakeside departure (test).',
    ]));
    $created = $createRes->getPayload()['data']['schedule'] ?? [];
    $assert(
        $createRes->getStatusCode() === 201
            && ($created['id'] ?? '') === 'SCH-M16-TEST-1'
            && ($created['booked_participants'] ?? -1) === 0
            && ($created['available_spaces'] ?? -1) === 14,
        'Manager creates valid schedule (201) and ignores spoofed booked_participants'
    );

    $badPkgRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/schedules', [
        'package_id' => 'pkg-does-not-exist',
        'guide_id' => 'guide-abebe-kassa',
        'departure_date' => '2027-04-01',
        'return_date' => '2027-04-03',
    ]));
    $assert($badPkgRes->getStatusCode() === 422, 'Invalid package_id rejected with 422');

    $badGuideRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/schedules', [
        'package_id' => 'pkg-lake-tana-discovery',
        'guide_id' => 'guide-does-not-exist',
        'departure_date' => '2027-04-01',
        'return_date' => '2027-04-03',
    ]));
    $assert($badGuideRes->getStatusCode() === 422, 'Invalid guide_id rejected with 422');

    $inactiveGuideRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/schedules', [
        'package_id' => 'pkg-lake-tana-discovery',
        'guide_id' => 'guide-bethlehem-worku', // Inactive seeded guide
        'departure_date' => '2027-04-01',
        'return_date' => '2027-04-03',
    ]));
    $assert($inactiveGuideRes->getStatusCode() === 422, 'Inactive guide assignment rejected with 422');

    $badDateRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/schedules', [
        'package_id' => 'pkg-lake-tana-discovery',
        'guide_id' => 'guide-abebe-kassa',
        'departure_date' => '2027-02-30',
        'return_date' => '2027-03-02',
    ]));
    $assert($badDateRes->getStatusCode() === 422, 'Invalid calendar date (2027-02-30) rejected with 422');

    $reversedDatesRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/schedules', [
        'package_id' => 'pkg-lake-tana-discovery',
        'guide_id' => 'guide-abebe-kassa',
        'departure_date' => '2027-04-10',
        'return_date' => '2027-04-05',
    ]));
    $assert($reversedDatesRes->getStatusCode() === 422, 'Return date earlier than departure date rejected with 422');

    $badStatusRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/schedules', [
        'package_id' => 'pkg-lake-tana-discovery',
        'guide_id' => 'guide-abebe-kassa',
        'departure_date' => '2027-04-01',
        'return_date' => '2027-04-03',
        'status' => 'Archived',
    ]));
    $assert($badStatusRes->getStatusCode() === 422, 'Invalid status value rejected with 422');

    // -----------------------------------------------------------------------
    // 15–18. Guide overlap prevention (inclusive boundary, non-overlap, update exclusion)
    // -----------------------------------------------------------------------
    $overlapRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/schedules', [
        'id' => 'SCH-M16-OVERLAP',
        'package_id' => 'pkg-simien-adventure',
        'guide_id' => 'guide-abebe-kassa',
        'departure_date' => '2027-03-02',
        'return_date' => '2027-03-06',
    ]));
    $assert($overlapRes->getStatusCode() === 409 && ($overlapRes->getPayload()['data']['conflicting_schedule']['id'] ?? '') === 'SCH-M16-TEST-1', 'Overlapping guide assignment rejected with 409');

    $boundaryRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/schedules', [
        'id' => 'SCH-M16-BOUNDARY',
        'package_id' => 'pkg-simien-adventure',
        'guide_id' => 'guide-abebe-kassa',
        'departure_date' => '2027-03-03', // Touches return_date 2027-03-03 inclusively
        'return_date' => '2027-03-05',
    ]));
    $assert($boundaryRes->getStatusCode() === 409, 'Inclusive same-day boundary overlap rejected with 409');

    $nonOverlapRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/schedules', [
        'id' => 'SCH-M16-TEST-2',
        'package_id' => 'pkg-simien-adventure',
        'guide_id' => 'guide-abebe-kassa',
        'departure_date' => '2027-03-04', // Day after 2027-03-03
        'return_date' => '2027-03-08',
    ]));
    $assert($nonOverlapRes->getStatusCode() === 201, 'Non-overlapping assignment for same guide succeeds (201)');

    // Updating SCH-M16-TEST-2 to overlap SCH-M16-TEST-1 must fail 409
    $updOverlapRes = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/schedules/SCH-M16-TEST-2', [
        'departure_date' => '2027-03-03',
    ]));
    $assert($updOverlapRes->getStatusCode() === 409, 'PUT overlapping same guide with another schedule rejected with 409');

    // Updating SCH-M16-TEST-1 within its own date window must exclude itself (200)
    $selfExcludeRes = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/schedules/SCH-M16-TEST-1', [
        'notes' => 'Updated notes without changing dates.',
        'return_date' => '2027-03-03',
    ]));
    $assert($selfExcludeRes->getStatusCode() === 200, 'Current schedule is excluded from its own overlap check on PUT');

    // Cancelled schedules do NOT block overlap
    $cancelledRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/schedules', [
        'id' => 'SCH-M16-CANCELLED',
        'package_id' => 'pkg-simien-adventure',
        'guide_id' => 'guide-abebe-kassa',
        'departure_date' => '2027-03-01',
        'return_date' => '2027-03-03',
        'status' => 'Cancelled',
    ]));
    $assert($cancelledRes->getStatusCode() === 201, 'Cancelled schedule does not trigger overlap conflict');

    // -----------------------------------------------------------------------
    // 19–22. Invalid ID, duplicate ID, update, missing 404
    // -----------------------------------------------------------------------
    $badIdRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/schedules', [
        'id' => 'bad id with spaces!',
        'package_id' => 'pkg-lake-tana-discovery',
        'guide_id' => 'guide-abebe-kassa',
        'departure_date' => '2027-06-01',
        'return_date' => '2027-06-03',
    ]));
    $assert($badIdRes->getStatusCode() === 422, 'Invalid schedule ID characters rejected with 422');

    $dupIdRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/schedules', [
        'id' => 'SCH-M16-TEST-1',
        'package_id' => 'pkg-lake-tana-discovery',
        'guide_id' => 'guide-dawit-tadesse',
        'departure_date' => '2027-07-01',
        'return_date' => '2027-07-03',
    ]));
    $assert($dupIdRes->getStatusCode() === 409, 'Duplicate schedule ID rejected with 409');

    $updRes = $mgrRouter->dispatch($jsonReq('PUT', '/api/v1/schedules/SCH-M16-TEST-1', [
        'max_participants' => 16,
        'status' => 'Ongoing',
    ]));
    $updSched = $updRes->getPayload()['data']['schedule'] ?? [];
    $assert(
        $updRes->getStatusCode() === 200
            && ($updSched['max_participants'] ?? 0) === 16
            && ($updSched['status'] ?? '') === 'Ongoing',
        'Manager successfully updates schedule capacity and status (200)'
    );

    $assert($adminRouter->dispatch($jsonReq('GET', '/api/v1/schedules/SCH-MISSING-999'))->getStatusCode() === 404, 'GET missing schedule returns 404');
    $assert($adminRouter->dispatch($jsonReq('PUT', '/api/v1/schedules/SCH-MISSING-999', ['status' => 'Cancelled']))->getStatusCode() === 404, 'PUT missing schedule returns 404');
    $assert($adminRouter->dispatch($jsonReq('DELETE', '/api/v1/schedules/SCH-MISSING-999'))->getStatusCode() === 404, 'DELETE missing schedule returns 404');

    // -----------------------------------------------------------------------
    // 23–26. Package capacity, booking-safe updates, booked deletion 409 vs unbooked 200
    // -----------------------------------------------------------------------
    $overPkgCapRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/schedules', [
        'package_id' => 'pkg-simien-adventure', // package capacity = 10
        'guide_id' => 'guide-hiwot-gebremichael',
        'departure_date' => '2027-08-01',
        'return_date' => '2027-08-05',
        'max_participants' => 15,
    ]));
    $assert($overPkgCapRes->getStatusCode() === 422, 'Schedule capacity exceeding package capacity rejected (422)');

    // SCH-2026-001 has 8 booked participants -> reducing to 5 must fail 409
    $belowBookedRes = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/schedules/SCH-2026-001', [
        'max_participants' => 5,
    ]));
    $assert($belowBookedRes->getStatusCode() === 409, 'Reducing max_participants below booked participants rejected with 409');

    $changePkgWithBookingsRes = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/schedules/SCH-2026-001', [
        'package_id' => 'pkg-lake-tana-discovery',
    ]));
    $assert($changePkgWithBookingsRes->getStatusCode() === 409, 'Changing package_id on booked schedule rejected with 409');

    $delBookedRes = $adminRouter->dispatch($jsonReq('DELETE', '/api/v1/schedules/SCH-2026-001'));
    $assert(
        $delBookedRes->getStatusCode() === 409 && ($delBookedRes->getPayload()['data']['booking_count'] ?? 0) >= 1,
        'Booked schedule cannot be deleted (409)'
    );

    $delUnbookedRes = $adminRouter->dispatch($jsonReq('DELETE', '/api/v1/schedules/SCH-M16-TEST-2'));
    $assert($delUnbookedRes->getStatusCode() === 200, 'Unbooked schedule deleted cleanly (200)');

    // -----------------------------------------------------------------------
    // 27–29. SQL injection, invalid sorting, pagination & filters
    // -----------------------------------------------------------------------
    $sqliSearch = $adminRouter->dispatch($jsonReq('GET', '/api/v1/schedules', [], ['search' => "' OR '1'='1' --"]));
    $assert($sqliSearch->getStatusCode() === 200 && count($sqliSearch->getPayload()['data']['items'] ?? []) === 0, 'SQL injection in schedule search returns 0 rows safely');

    $sqliId = $adminRouter->dispatch($jsonReq('GET', '/api/v1/schedules/' . rawurlencode("SCH-2026-001' OR '1'='1")));
    $assert($sqliId->getStatusCode() === 404, 'SQL injection in schedule path ID returns 404 safely');

    $badSort = $adminRouter->dispatch($jsonReq('GET', '/api/v1/schedules', [], ['sort' => 'departure_date; DROP TABLE tour_schedules;--']));
    $assert($badSort->getStatusCode() === 422, 'Non-whitelisted sort column rejected with 422');

    $pageRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/schedules', [], ['page' => '1', 'per_page' => '2', 'sort' => 'departure_date', 'order' => 'asc']));
    $assert(
        $pageRes->getStatusCode() === 200
            && count($pageRes->getPayload()['data']['items'] ?? []) === 2
            && ($pageRes->getPayload()['data']['pagination']['has_next'] ?? false) === true,
        'Pagination returns 2 schedules on page 1 with has_next=true'
    );
} finally {
    $cleanup();
}

// ---------------------------------------------------------------------------
// 30. Verify seeded schedule & booking counts remain intact
// ---------------------------------------------------------------------------
$finalSchedCount = (int) $pdo->query('SELECT COUNT(*) FROM tour_schedules')->fetchColumn();
$finalBookingCount = (int) $pdo->query('SELECT COUNT(*) FROM bookings')->fetchColumn();
$assert(
    $finalSchedCount === $initialSchedCount && $finalBookingCount === $initialBookingCount,
    "Original seeded schedule and booking counts unchanged ({$finalSchedCount}, {$finalBookingCount})"
);

echo "\nTour Schedule API Test Summary: {$passed} passed, {$failed} failed\n";
exit($failed === 0 ? 0 : 1);
