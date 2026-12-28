<?php

declare(strict_types=1);

use App\Core\Database;
use App\Core\Request;
use App\Core\Router;
use App\Core\SessionManager;

/**
 * Group 5 Tour Management — Reports & Analytics REST API Tests (Milestone 23)
 *
 * Verifies exact ledger math (completed vs pending/failed/voided, partial payments,
 * multiple refunds, per-booking outstanding balance, cancelled booking treatment),
 * booking/package/occupancy/guide reports, role scoping (Admin, Manager, Tour Guide),
 * zero private contact leaks, date validation, SQLi protection, and read-only safety.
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
    $staffSess = new SessionManager($config['session'], static fn(): int => $now, true);
    $touristSess = new SessionManager($config['tourist_session'], static fn(): int => $now, true);
    $router = new Router();
    $registerRoutes($router, $config, $database, $staffSess, $touristSess);
    return [new CsrfTestRouter($router, $staffSess, $touristSess), $staffSess, $touristSess];
};

$jsonReq = static function (string $method, string $path, array $body = [], array $query = []): Request {
    $raw = $body !== [] ? (json_encode($body) ?: '') : '';
    return new Request($method, $path, $query, ['Content-Type' => 'application/json', 'Accept' => 'application/json'], $raw);
};

$containsPrivate = static function (mixed $payload): bool {
    $json = json_encode($payload);
    if (!is_string($json)) {
        return false;
    }
    foreach (['password_hash', '$2y$', 'session_version', '@group5tours.example', '+251 900 104', 'customer_phone', 'customer_email'] as $needle) {
        if (str_contains($json, $needle)) {
            return true;
        }
    }
    return false;
};

// Track synthetic edge-case records added & removed in finally
$cleanup = static function () use ($pdo): void {
    $pdo->exec("DELETE FROM booking_payments WHERE id LIKE 'PAY-M23-%'");
    $pdo->exec("DELETE FROM bookings WHERE id LIKE 'BK-M23-%'");
    $pdo->exec("DELETE FROM tour_schedules WHERE id LIKE 'SCH-M23-%'");
    $pdo->exec("DELETE FROM tour_packages WHERE id LIKE 'pkg-m23-%'");
};
$cleanup();

$initialBookings = (int) $pdo->query('SELECT COUNT(*) FROM bookings')->fetchColumn();
$initialPayments = (int) $pdo->query('SELECT COUNT(*) FROM booking_payments')->fetchColumn();

try {
    // 1. Unauthenticated access -> 401 on every endpoint
    [$anon] = $buildEnv();
    foreach (['dashboard', 'financial', 'bookings', 'packages', 'occupancy', 'guides'] as $ep) {
        $assert($anon->dispatch($jsonReq('GET', "/api/v1/reports/{$ep}"))->getStatusCode() === 401, "Unauth GET /reports/{$ep} returns 401");
    }

    // Authenticate Admin, Manager, Tour Guide (Kedir -> guide-kedir-mohammed)
    [$admin] = $buildEnv();
    $admin->dispatch($jsonReq('POST', '/api/v1/auth/login', ['email' => 'admin@group5tours.example', 'password' => 'Demo@2026']));

    [$manager] = $buildEnv();
    $manager->dispatch($jsonReq('POST', '/api/v1/auth/login', ['email' => 'manager@group5tours.example', 'password' => 'Demo@2026']));

    [$guide] = $buildEnv();
    $guide->dispatch($jsonReq('POST', '/api/v1/auth/login', ['email' => 'kedir.mohammed@group5tours.example', 'password' => 'Demo@2026']));

    // 2. Baseline Seeded Dashboard Overview (Admin & Manager)
    $dashRes = $admin->dispatch($jsonReq('GET', '/api/v1/reports/dashboard', [], ['from' => '2026-01-01', 'to' => '2026-12-31']));
    $dash = $dashRes->getPayload()['data'] ?? [];
    $assert($dashRes->getStatusCode() === 200, 'Admin GET /reports/dashboard returns 200');
    $assert(($dash['destinations']['active'] ?? -1) === 7, 'Dashboard active destinations = 7');
    $assert(($dash['packages']['active'] ?? -1) === 3, 'Dashboard active packages = 3');
    $assert(($dash['guides']['active'] ?? -1) === 5, 'Dashboard active guides = 5');
    $assert(($dash['bookings']['total'] ?? -1) === 9 && ($dash['bookings']['cancelled'] ?? -1) === 1 && ($dash['bookings']['active_reservations'] ?? -1) === 8, 'Dashboard booking counts match seed (9 total, 1 cancelled, 8 active)');
    $assert(($dash['schedules']['total'] ?? -1) === 4 && ($dash['schedules']['upcoming'] ?? -1) === 2, 'Dashboard schedule counts match seed (4 total, 2 upcoming)');
    $assert(isset($dash['financial']) && (float) $dash['financial']['net_collected'] === 23700.00 && (float) $dash['financial']['outstanding_balance'] === 8300.00, 'Dashboard financial block exact on seed ($23,700 net, $8,300 outstanding)', json_encode($dash['financial'] ?? []));
    $assert(!$containsPrivate($dashRes->getPayload()), 'Dashboard exposes zero private contact/auth data');

    // 3. Seeded Financial Report exact math
    $finRes = $admin->dispatch($jsonReq('GET', '/api/v1/reports/financial', [], ['from' => '2026-01-01', 'to' => '2026-12-31']));
    $finSum = $finRes->getPayload()['data']['summary'] ?? [];
    $assert($finRes->getStatusCode() === 200, 'Admin GET /reports/financial returns 200');
    $assert(
        (float) $finSum['completed_payments_total'] === 25660.00
        && (float) $finSum['completed_refunds_total'] === 1960.00
        && (float) $finSum['net_collected'] === 23700.00
        && (float) $finSum['outstanding_balance'] === 8300.00,
        'Seeded financial totals exact (25660 - 1960 = 23700 net, 8300 outstanding)',
        json_encode($finSum)
    );
    $assert((float) $finSum['gross_active_booking_value'] === 32000.00, 'Gross active booking value (32000) separated from collected cash');
    $assert($manager->dispatch($jsonReq('GET', '/api/v1/reports/financial'))->getStatusCode() === 200, 'Manager can access /reports/financial (view_financials)');

    // 4. Tour Guide RBAC restrictions (strictly scoped, NO financials!)
    $gDash = $guide->dispatch($jsonReq('GET', '/api/v1/reports/dashboard'))->getPayload()['data'] ?? [];
    $assert(($gDash['scope'] ?? '') === 'guide' && !array_key_exists('financial', $gDash), 'Guide dashboard scoped to guide with NO financial block');
    $assert(($gDash['schedules']['total'] ?? -1) === 1, 'Guide dashboard counts only Kedir assigned schedule (1)');
    $assert($guide->dispatch($jsonReq('GET', '/api/v1/reports/financial'))->getStatusCode() === 403, 'Guide denied /reports/financial (403)');
    $assert($guide->dispatch($jsonReq('GET', '/api/v1/reports/bookings'))->getStatusCode() === 403, 'Guide denied /reports/bookings (403)');
    $assert($guide->dispatch($jsonReq('GET', '/api/v1/reports/packages'))->getStatusCode() === 403, 'Guide denied /reports/packages (403)');

    $gOcc = $guide->dispatch($jsonReq('GET', '/api/v1/reports/occupancy', [], ['from' => '2026-01-01', 'to' => '2027-12-31']))->getPayload()['data']['items'] ?? [];
    $assert(count($gOcc) === 1 && ($gOcc[0]['schedule_id'] ?? '') === 'SCH-2026-001', 'Guide /reports/occupancy returns ONLY own assigned schedule');

    $gGuides = $guide->dispatch($jsonReq('GET', '/api/v1/reports/guides', [], ['from' => '2026-01-01', 'to' => '2027-12-31']))->getPayload()['data']['items'] ?? [];
    $assert(count($gGuides) === 1 && ($gGuides[0]['guide_id'] ?? '') === 'guide-kedir-mohammed', 'Guide /reports/guides returns ONLY own profile');

    // 5. Edge-Case Financial Ledger Accuracy (partial payments, multiple refunds, pending/failed/voided, cancelled booking)
    $pdo->exec(
        "INSERT INTO tour_packages (id, name, short_description, full_description, cover_image, duration_days, price, max_participants, status)
         VALUES ('pkg-m23-zero', 'Zero Booking Test Package', 'Empty package.', 'Testing zero bookings.', 'assets/images/lalibela.jpg', 2, 250.00, 10, 'Active')"
    );
    $pdo->exec(
        "INSERT INTO tour_schedules (id, package_id, guide_id, departure_date, return_date, max_participants, booked_participants, status)
         VALUES ('SCH-M23-EDGE', 'pkg-lake-tana-discovery', 'guide-dawit-tadesse', '2026-06-10', '2026-06-12', 10, 0, 'Upcoming')"
    );
    // Active booking total $1000 + Cancelled booking total $500 (with retained deposit $200)
    $pdo->exec(
        "INSERT INTO bookings (id, schedule_id, customer_name, customer_email, customer_phone, participants, booking_date, unit_price, total_amount, booking_status, payment_status)
         VALUES
         ('BK-M23-ACT', 'SCH-M23-EDGE', 'Active Guest', 'act@example.com', '+251900000001', 2, '2026-06-01', 500.00, 1000.00, 'Confirmed', 'Partially Paid'),
         ('BK-M23-CXL', 'SCH-M23-EDGE', 'Cancelled Guest', 'cxl@example.com', '+251900000002', 1, '2026-06-02', 500.00, 500.00, 'Cancelled', 'Partially Paid')"
    );
    // Multiple payments + multiple refunds + Pending + Failed + Voided
    $pdo->exec(
        "INSERT INTO booking_payments (id, booking_id, transaction_reference, amount, payment_type, payment_method, payment_status, paid_at)
         VALUES
         ('PAY-M23-01', 'BK-M23-ACT', 'TXN-M23-01', 400.00, 'Payment', 'Card', 'Completed', '2026-06-01 10:00:00'),
         ('PAY-M23-02', 'BK-M23-ACT', 'TXN-M23-02', 300.00, 'Payment', 'Bank Transfer', 'Completed', '2026-06-02 10:00:00'),
         ('PAY-M23-03', 'BK-M23-ACT', 'TXN-M23-03', 100.00, 'Refund', 'Card', 'Completed', '2026-06-03 10:00:00'),
         ('PAY-M23-04', 'BK-M23-ACT', 'TXN-M23-04', 50.00, 'Refund', 'Card', 'Completed', '2026-06-04 10:00:00'),
         ('PAY-M23-05', 'BK-M23-ACT', 'TXN-M23-05', 999.00, 'Payment', 'Cash', 'Pending', '2026-06-05 10:00:00'),
         ('PAY-M23-06', 'BK-M23-ACT', 'TXN-M23-06', 888.00, 'Payment', 'Cash', 'Failed', '2026-06-05 11:00:00'),
         ('PAY-M23-07', 'BK-M23-ACT', 'TXN-M23-07', 777.00, 'Payment', 'Cash', 'Voided', '2026-06-05 12:00:00'),
         ('PAY-M23-08', 'BK-M23-CXL', 'TXN-M23-08', 200.00, 'Payment', 'Bank Transfer', 'Completed', '2026-06-02 12:00:00')"
    );

    $edgeFin = $admin->dispatch($jsonReq('GET', '/api/v1/reports/financial', [], ['from' => '2026-06-01', 'to' => '2026-06-30']))->getPayload()['data']['summary'] ?? [];
    // Completed payments = 400 + 300 + 200 = 900; Refunds = 100 + 50 = 150; Net = 750;
    // Active BK outstanding = 1000 - (400 + 300 - 100 - 50) = 450 (Cancelled BK retained $200 does NOT reduce Active BK balance!)
    $assert(
        (float) $edgeFin['completed_payments_total'] === 900.00
        && (float) $edgeFin['completed_refunds_total'] === 150.00
        && (float) $edgeFin['net_collected'] === 750.00
        && (float) $edgeFin['outstanding_balance'] === 450.00
        && (int) $edgeFin['pending_entries_count'] === 1
        && (int) $edgeFin['failed_entries_count'] === 1
        && (int) $edgeFin['voided_entries_count'] === 1,
        'Edge-case financial report excludes Pending/Failed/Voided & computes per-booking balance accurately',
        json_encode($edgeFin)
    );

    // 6. Bookings Report (filters & pagination)
    $bkRep = $admin->dispatch($jsonReq('GET', '/api/v1/reports/bookings', [], ['from' => '2026-06-01', 'to' => '2026-06-30', 'per_page' => '1', 'page' => '1']));
    $bkData = $bkRep->getPayload()['data'] ?? [];
    $assert(
        $bkRep->getStatusCode() === 200
        && ($bkData['summary']['total'] ?? 0) === 2
        && ($bkData['summary']['active_participants'] ?? 0) === 2
        && count($bkData['items'] ?? []) === 1
        && ($bkData['pagination']['total_pages'] ?? 0) === 2,
        'Bookings report summarizes and paginates accurately'
    );
    $assert(!$containsPrivate($bkRep->getPayload()), 'Bookings report exposes zero private customer phone/email');

    // 7. Packages Report includes zero-booking package
    $pkgRep = $admin->dispatch($jsonReq('GET', '/api/v1/reports/packages', [], ['from' => '2026-06-01', 'to' => '2026-06-30']));
    $pkgItems = $pkgRep->getPayload()['data']['items'] ?? [];
    $zeroPkg = array_values(array_filter($pkgItems, static fn(array $p): bool => $p['package_id'] === 'pkg-m23-zero'))[0] ?? null;
    $assert(is_array($zeroPkg) && $zeroPkg['bookings_count'] === 0 && $zeroPkg['total_participants'] === 0, 'Packages report includes packages with zero bookings');

    // 8. Occupancy Report excludes cancelled booking seats & handles zero errors
    $occRep = $admin->dispatch($jsonReq('GET', '/api/v1/reports/occupancy', [], ['from' => '2026-06-01', 'to' => '2026-06-30']))->getPayload()['data']['items'] ?? [];
    $edgeOcc = array_values(array_filter($occRep, static fn(array $s): bool => $s['schedule_id'] === 'SCH-M23-EDGE'))[0] ?? [];
    $assert(
        ($edgeOcc['booked_participants'] ?? -1) === 2
        && ($edgeOcc['available_spaces'] ?? -1) === 8
        && (float) ($edgeOcc['occupancy_percent'] ?? -1) === 20.0,
        'Occupancy report excludes cancelled booking seats (2/10 = 20%)'
    );

    // 9. Guides Report exposes zero private contact info
    $guidesRep = $admin->dispatch($jsonReq('GET', '/api/v1/reports/guides', [], ['from' => '2026-01-01', 'to' => '2027-12-31']));
    $assert($guidesRep->getStatusCode() === 200 && !$containsPrivate($guidesRep->getPayload()), 'Guides report returns 200 and exposes zero private contact info');

    // 10. Invalid date range / SQLi validation
    $assert($admin->dispatch($jsonReq('GET', '/api/v1/reports/financial', [], ['from' => '2026-12-31', 'to' => '2026-01-01']))->getStatusCode() === 422, 'Inverted date range rejected (422)');
    $assert($admin->dispatch($jsonReq('GET', '/api/v1/reports/bookings', [], ['from' => 'not-a-date']))->getStatusCode() === 422, 'Invalid date format rejected (422)');
    $assert($admin->dispatch($jsonReq('GET', '/api/v1/reports/bookings', [], ['package_id' => "' OR '1'='1"]))->getStatusCode() === 200, 'SQLi in package_id handled safely via prepared statement');
    $assert($admin->dispatch($jsonReq('POST', '/api/v1/reports/financial'))->getStatusCode() === 405, 'Write method POST /reports/financial returns 405');
} finally {
    $cleanup();
}

// Confirm reporting did not alter existing bookings/payments counts
$assert((int) $pdo->query('SELECT COUNT(*) FROM bookings')->fetchColumn() === $initialBookings, 'Bookings count unchanged after reporting tests');
$assert((int) $pdo->query('SELECT COUNT(*) FROM booking_payments')->fetchColumn() === $initialPayments, 'Payments count unchanged after reporting tests');

echo "\nReport API Test Summary: {$passed} passed, {$failed} failed\n";
exit($failed > 0 ? 1 : 0);
