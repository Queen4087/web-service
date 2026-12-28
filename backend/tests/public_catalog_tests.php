<?php

declare(strict_types=1);

use App\Core\Database;
use App\Core\Request;
use App\Core\Router;
use App\Core\SessionManager;

/**
 * Group 5 Tour Management — Public Catalog REST API Tests (Milestone 22B)
 *
 * Verifies anonymous read-only access, Active/Upcoming/non-past/non-full filters,
 * ordered destinations & itineraries, live occupancy-derived available_spaces,
 * zero sensitive staff field exposure, read-only 405 checks, SQLi handling,
 * and preservation of staff route authentication.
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

$now = time();
$staffSess = new SessionManager($config['session'], static fn(): int => $now, true);
$touristSess = new SessionManager($config['tourist_session'], static fn(): int => $now, true);
$router = new Router();
$registerRoutes($router, $config, $database, $staffSess, $touristSess);

$req = static function (string $method, string $path, array $query = []): Request {
    return new Request($method, $path, $query, ['Accept' => 'application/json'], '');
};

$containsSensitive = static function (mixed $payload): bool {
    $json = json_encode($payload);
    if (!is_string($json)) {
        return false;
    }
    foreach ([
        'password_hash',
        '$2y$',
        'session_version',
        'user_id',
        'recorded_by_user_id',
        '@group5tours.example',
        '+251 900 104',
        '"notes"',
        'total_paid',
        'outstanding_balance',
    ] as $needle) {
        if (str_contains($json, $needle)) {
            return true;
        }
    }
    return false;
};

$testScheduleIds = ['SCH-PUB-FULL', 'SCH-PUB-PAST', 'SCH-PUB-CANCELLED', 'SCH-PUB-DRAFT'];
$testBookingId = 'BK-PUB-FILL';

$cleanup = static function () use ($pdo, $testScheduleIds, $testBookingId): void {
    $pdo->prepare('DELETE FROM bookings WHERE id = :id')->execute([':id' => $testBookingId]);
    foreach ($testScheduleIds as $sid) {
        $pdo->prepare('DELETE FROM bookings WHERE schedule_id = :sid')->execute([':sid' => $sid]);
        $pdo->prepare('DELETE FROM tour_schedules WHERE id = :id')->execute([':id' => $sid]);
    }
};

$cleanup();

try {
    // 1. Staff endpoints remain strictly protected (401)
    $assert($router->dispatch($req('GET', '/api/v1/destinations'))->getStatusCode() === 401, 'Staff GET /destinations still returns 401');
    $assert($router->dispatch($req('GET', '/api/v1/packages'))->getStatusCode() === 401, 'Staff GET /packages still returns 401');
    $assert($router->dispatch($req('GET', '/api/v1/schedules'))->getStatusCode() === 401, 'Staff GET /schedules still returns 401');

    // 2. Public Destinations
    $dRes = $router->dispatch($req('GET', '/api/v1/public/destinations'));
    $dData = $dRes->getPayload()['data'] ?? [];
    $dIds = array_column($dData['items'] ?? [], 'id');
    $assert($dRes->getStatusCode() === 200, 'Anonymous GET /public/destinations returns 200');
    $assert(count($dIds) === 7, 'Only 7 Active destinations returned (excludes Inactive Awash)');
    $assert(!in_array('dest-awash', $dIds, true), 'Inactive dest-awash is excluded');
    $assert(is_array($dData['regions'] ?? null) && in_array('Amhara Region', $dData['regions'], true), 'Active regions list included');
    $assert(!$containsSensitive($dRes->getPayload()), 'Public destinations expose zero sensitive fields');

    $dFilter = $router->dispatch($req('GET', '/api/v1/public/destinations', ['region' => 'Amhara Region', 'search' => 'Lalibela']));
    $assert($dFilter->getStatusCode() === 200 && count($dFilter->getPayload()['data']['items'] ?? []) === 1, 'Destination region + search filters work');

    $dPage = $router->dispatch($req('GET', '/api/v1/public/destinations', ['page' => '1', 'per_page' => '3']));
    $assert(
        $dPage->getStatusCode() === 200
        && count($dPage->getPayload()['data']['items'] ?? []) === 3
        && ($dPage->getPayload()['data']['pagination']['total_pages'] ?? 0) === 3,
        'Destination pagination works accurately'
    );

    $dBadSort = $router->dispatch($req('GET', '/api/v1/public/destinations', ['sort' => 'name; DROP TABLE destinations']));
    $assert($dBadSort->getStatusCode() === 422, 'Destination sort SQLi attempt rejected (422)');

    // 3. Public Packages
    $pRes = $router->dispatch($req('GET', '/api/v1/public/packages'));
    $pItems = $pRes->getPayload()['data']['items'] ?? [];
    $pIds = array_column($pIds = $pItems, 'id');
    $assert($pRes->getStatusCode() === 200, 'Anonymous GET /public/packages returns 200');
    $assert(count($pIds) === 3, 'Only 3 Active packages returned (excludes Draft Eastern Culture)');
    $assert(!in_array('pkg-eastern-culture', $pIds, true), 'Draft package excluded from listing');
    $assert(!$containsSensitive($pRes->getPayload()), 'Public packages expose zero sensitive fields');

    $pSearch = $router->dispatch($req('GET', '/api/v1/public/packages', ['search' => 'Simien']));
    $assert($pSearch->getStatusCode() === 200 && count($pSearch->getPayload()['data']['items'] ?? []) === 1, 'Package search filters correctly');

    // Draft package detail returns 404
    $pDraft = $router->dispatch($req('GET', '/api/v1/public/packages/pkg-eastern-culture'));
    $assert($pDraft->getStatusCode() === 404, 'Draft package detail returns 404');

    // Active package detail includes ordered destinations & itinerary
    $pDetail = $router->dispatch($req('GET', '/api/v1/public/packages/pkg-northern-history'));
    $pkg = $pDetail->getPayload()['data']['package'] ?? [];
    $destNames = array_column($pkg['destinations'] ?? [], 'name');
    $itinDays = array_column($pkg['itineraries'] ?? [], 'day_number');
    $assert($pDetail->getStatusCode() === 200, 'Active package detail returns 200');
    $assert($destNames === ['Lalibela', 'Axum'], 'Package destinations ordered by stop_order');
    $assert($itinDays === [1, 2, 3, 4, 5, 6, 7], 'Package itinerary ordered by day_number');
    $assert(!$containsSensitive($pDetail->getPayload()), 'Package detail exposes zero sensitive fields');

    // 4. Public Schedules: edge-case filtering (full, past, cancelled, draft package)
    $future1 = date('Y-m-d', strtotime('+20 days'));
    $future1End = date('Y-m-d', strtotime('+23 days'));
    $past1 = date('Y-m-d', strtotime('-5 days'));
    $past1End = date('Y-m-d', strtotime('-2 days'));
    $today = date('Y-m-d');

    $pdo->prepare(
        "INSERT INTO tour_schedules (id, package_id, guide_id, departure_date, return_date, max_participants, booked_participants, status, notes)
         VALUES
         ('SCH-PUB-FULL', 'pkg-lake-tana-discovery', 'guide-dawit-tadesse', :f1, :f1e, 2, 2, 'Upcoming', 'INTERNAL SECRET NOTE'),
         ('SCH-PUB-PAST', 'pkg-lake-tana-discovery', 'guide-dawit-tadesse', :p1, :p1e, 10, 0, 'Upcoming', 'INTERNAL NOTE'),
         ('SCH-PUB-CANCELLED', 'pkg-lake-tana-discovery', 'guide-dawit-tadesse', :f2, :f2e, 10, 0, 'Cancelled', 'INTERNAL NOTE'),
         ('SCH-PUB-DRAFT', 'pkg-eastern-culture', 'guide-dawit-tadesse', :f3, :f3e, 10, 0, 'Upcoming', 'INTERNAL NOTE')"
    )->execute([
        ':f1' => $future1, ':f1e' => $future1End,
        ':p1' => $past1, ':p1e' => $past1End,
        ':f2' => $future1, ':f2e' => $future1End,
        ':f3' => $future1, ':f3e' => $future1End,
    ]);
    $pdo->prepare(
        "INSERT INTO bookings (id, schedule_id, customer_name, customer_email, customer_phone, participants, booking_date, unit_price, total_amount, booking_status, payment_status)
         VALUES (:id, 'SCH-PUB-FULL', 'Fill Guest', 'fill@example.com', '+251900000000', 2, :d, 420.00, 840.00, 'Confirmed', 'Unpaid')"
    )->execute([':id' => $testBookingId, ':d' => $today]);

    $sRes = $router->dispatch($req('GET', '/api/v1/public/schedules'));
    $sItems = $sRes->getPayload()['data']['items'] ?? [];
    $sIds = array_column($sItems, 'id');
    $assert($sRes->getStatusCode() === 200, 'Anonymous GET /public/schedules returns 200');
    $assert(in_array('SCH-2026-002', $sIds, true) && in_array('SCH-2026-003', $sIds, true), 'Eligible upcoming schedules included');
    $assert(!in_array('SCH-2026-001', $sIds, true), 'Ongoing schedule excluded');
    $assert(!in_array('SCH-2026-004', $sIds, true), 'Completed schedule excluded');
    $assert(!in_array('SCH-PUB-FULL', $sIds, true), 'Full schedule excluded using live booking occupancy');
    $assert(!in_array('SCH-PUB-PAST', $sIds, true), 'Past-departure schedule excluded');
    $assert(!in_array('SCH-PUB-CANCELLED', $sIds, true), 'Cancelled schedule excluded');
    $assert(!in_array('SCH-PUB-DRAFT', $sIds, true), 'Draft-package schedule excluded');
    $assert(!$containsSensitive($sRes->getPayload()), 'Public schedules expose ZERO guide email, phone, user_id, notes, or financials');

    $sch2 = array_values(array_filter($sItems, static fn(array $s): bool => $s['id'] === 'SCH-2026-002'))[0] ?? [];
    $assert(($sch2['available_spaces'] ?? -1) === 4, 'SCH-2026-002 available_spaces calculated accurately (10 - 6 = 4)');

    // 5. Read-only HTTP methods return 405
    $assert($router->dispatch($req('POST', '/api/v1/public/destinations'))->getStatusCode() === 405, 'POST /public/destinations returns 405');
    $assert($router->dispatch($req('DELETE', '/api/v1/public/packages/pkg-northern-history'))->getStatusCode() === 405, 'DELETE /public/packages/{id} returns 405');
    $assert($router->dispatch($req('PUT', '/api/v1/public/schedules'))->getStatusCode() === 405, 'PUT /public/schedules returns 405');
    $assert($router->dispatch($req('GET', '/api/v1/public/packages/\' OR \'1\'=\'1'))->getStatusCode() === 404, 'SQLi in package ID safely returns 404');
} finally {
    $cleanup();
}

echo "\nPublic Catalog API Test Summary: {$passed} passed, {$failed} failed\n";
exit($failed > 0 ? 1 : 0);
