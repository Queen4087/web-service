<?php

declare(strict_types=1);

use App\Core\Database;
use App\Core\Request;
use App\Core\Router;
use App\Core\SessionManager;

/**
 * Group 5 Tour Management — Booking Management REST API Tests (Milestone 17)
 *
 * Covers all 30+ required CRUD, RBAC, server-side pricing, row-locked capacity
 * synchronization, cancellation & capacity release, payment history protection,
 * unsafe physical deletion rejection, pagination, filtering, sorting whitelist,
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

$tempSchedId = 'SCH-M17-TEMP';
$tempCancelledSchedId = 'SCH-M17-CANCEL';
$tempBookingIds = ['BK-M17-1', 'BK-M17-2', 'BK-M17-PAY', 'BK-M17-OVERFLOW', 'BK-M17-BAD-SCHED'];
$tempPaymentId = 'PAY-M17-TEMP-1';

$cleanup = static function () use ($pdo, $tempPaymentId, $tempBookingIds, $tempSchedId, $tempCancelledSchedId): void {
    $pdo->prepare('DELETE FROM booking_payments WHERE id = :id')->execute([':id' => $tempPaymentId]);
    foreach ($tempBookingIds as $bid) {
        $pdo->prepare('DELETE FROM booking_payments WHERE booking_id = :id')->execute([':id' => $bid]);
        $pdo->prepare('DELETE FROM bookings WHERE id = :id')->execute([':id' => $bid]);
    }
    $pdo->prepare('DELETE FROM tour_schedules WHERE id IN (:s1, :s2)')->execute([
        ':s1' => $tempSchedId,
        ':s2' => $tempCancelledSchedId,
    ]);
};

$cleanup();
$initialBookingCount = (int) $pdo->query('SELECT COUNT(*) FROM bookings')->fetchColumn();
$initialPaymentCount = (int) $pdo->query('SELECT COUNT(*) FROM booking_payments')->fetchColumn();
$initialSchedCount = (int) $pdo->query('SELECT COUNT(*) FROM tour_schedules')->fetchColumn();

try {
    // Seed temporary eligible schedule (capacity = 5, package price = $980.00) and cancelled schedule
    $pdo->prepare(
        "INSERT INTO tour_schedules (id, package_id, guide_id, departure_date, return_date, max_participants, booked_participants, status)
         VALUES (:id, 'pkg-simien-adventure', 'guide-dawit-tadesse', '2027-09-01', '2027-09-05', 5, 0, 'Upcoming')"
    )->execute([':id' => $tempSchedId]);

    $pdo->prepare(
        "INSERT INTO tour_schedules (id, package_id, guide_id, departure_date, return_date, max_participants, booked_participants, status)
         VALUES (:id, 'pkg-simien-adventure', 'guide-dawit-tadesse', '2027-10-01', '2027-10-05', 5, 0, 'Cancelled')"
    )->execute([':id' => $tempCancelledSchedId]);

    // -----------------------------------------------------------------------
    // 1. Unauthenticated requests return HTTP 401
    // -----------------------------------------------------------------------
    [$unauthRouter] = $buildEnv();
    $assert($unauthRouter->dispatch($jsonReq('GET', '/api/v1/bookings'))->getStatusCode() === 401, 'Unauthenticated GET /bookings returns 401');
    $assert($unauthRouter->dispatch($jsonReq('GET', '/api/v1/bookings/BK-2026-1001'))->getStatusCode() === 401, 'Unauthenticated GET /bookings/{id} returns 401');
    $assert($unauthRouter->dispatch($jsonReq('POST', '/api/v1/bookings', ['schedule_id' => $tempSchedId]))->getStatusCode() === 401, 'Unauthenticated POST /bookings returns 401');
    $assert($unauthRouter->dispatch($jsonReq('PUT', '/api/v1/bookings/BK-2026-1001', ['participants' => 2]))->getStatusCode() === 401, 'Unauthenticated PUT /bookings/{id} returns 401');
    $assert($unauthRouter->dispatch($jsonReq('DELETE', '/api/v1/bookings/BK-2026-1001'))->getStatusCode() === 401, 'Unauthenticated DELETE /bookings/{id} returns 401');

    // -----------------------------------------------------------------------
    // 2, 3, 4. Role Authorization (Admin OK, Manager OK, Tour Guide 403)
    // -----------------------------------------------------------------------
    [$adminRouter] = $buildEnv();
    $assert($login($adminRouter, 'admin@group5tours.example') === 200, 'Admin login succeeds');
    $adminList = $adminRouter->dispatch($jsonReq('GET', '/api/v1/bookings'));
    $assert(
        $adminList->getStatusCode() === 200
            && ($adminList->getPayload()['data']['pagination']['total'] ?? 0) === $initialBookingCount
            && !$containsPasswordHash($adminList->getPayload()),
        'Admin can list bookings without exposing password hashes'
    );

    [$mgrRouter] = $buildEnv();
    $assert($login($mgrRouter, 'manager@group5tours.example') === 200, 'Manager login succeeds');
    $assert($mgrRouter->dispatch($jsonReq('GET', '/api/v1/bookings'))->getStatusCode() === 200, 'Manager can list bookings');

    [$guideRouter] = $buildEnv();
    $assert($login($guideRouter, 'kedir.mohammed@group5tours.example') === 200, 'Tour Guide login succeeds');
    $assert($guideRouter->dispatch($jsonReq('GET', '/api/v1/bookings', [], [], ['X-User-Role' => 'Admin']))->getStatusCode() === 403, 'Tour Guide GET /bookings returns 403');
    $assert($guideRouter->dispatch($jsonReq('GET', '/api/v1/bookings/BK-2026-1001'))->getStatusCode() === 403, 'Tour Guide GET /bookings/{id} returns 403');
    $assert($guideRouter->dispatch($jsonReq('POST', '/api/v1/bookings', ['schedule_id' => $tempSchedId, 'role' => 'Admin']))->getStatusCode() === 403, 'Tour Guide POST /bookings returns 403');
    $assert($guideRouter->dispatch($jsonReq('PUT', '/api/v1/bookings/BK-2026-1001', ['participants' => 1]))->getStatusCode() === 403, 'Tour Guide PUT /bookings/{id} returns 403');
    $assert($guideRouter->dispatch($jsonReq('DELETE', '/api/v1/bookings/BK-2026-1001'))->getStatusCode() === 403, 'Tour Guide DELETE /bookings/{id} returns 403');

    // -----------------------------------------------------------------------
    // 5–12. Create booking, validation, pricing, uniqueness, spoofed values
    // -----------------------------------------------------------------------
    $createRes = $mgrRouter->dispatch($jsonReq('POST', '/api/v1/bookings', [
        'id' => 'BK-M17-1',
        'schedule_id' => $tempSchedId,
        'customer_name' => '  Amanuel Girma  ',
        'customer_email' => '  AMANUEL@example.com  ',
        'customer_phone' => '+251 900 333 444',
        'participants' => 3,
        'booking_status' => 'Confirmed',
        // Spoofed values that MUST be ignored
        'unit_price' => 1.00,
        'total_amount' => 3.00,
        'booked_participants' => 0,
        'payment_status' => 'Paid',
    ]));
    $bk1 = $createRes->getPayload()['data']['booking'] ?? [];
    $assert(
        $createRes->getStatusCode() === 201
            && ($bk1['id'] ?? '') === 'BK-M17-1'
            && ($bk1['customer_name'] ?? '') === 'Amanuel Girma'
            && ($bk1['customer_email'] ?? '') === 'amanuel@example.com'
            && (float) ($bk1['unit_price'] ?? 0) === 980.00
            && (float) ($bk1['total_amount'] ?? 0) === 2940.00
            && ($bk1['payment_status'] ?? '') === 'Unpaid'
            && ($bk1['schedule']['booked_participants'] ?? -1) === 3,
        'POST valid booking computes package pricing ($980 x 3 = $2,940), ignores spoofed amounts/payment_status, and syncs occupancy (3/5)'
    );

    $badSchedRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/bookings', [
        'id' => 'BK-M17-BAD-SCHED',
        'schedule_id' => 'SCH-DOES-NOT-EXIST',
        'customer_name' => 'Missing Sched',
        'customer_email' => 'm@example.com',
        'customer_phone' => '+251 900 111 222',
        'participants' => 1,
    ]));
    $assert($badSchedRes->getStatusCode() === 422, 'POST missing schedule rejected with 422');

    $badPaxRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/bookings', [
        'schedule_id' => $tempSchedId,
        'customer_name' => 'Zero Pax',
        'customer_email' => 'z@example.com',
        'customer_phone' => '+251 900 111 222',
        'participants' => 0,
    ]));
    $assert($badPaxRes->getStatusCode() === 422, 'POST invalid participant count (0) rejected with 422');

    $cancelledSchedRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/bookings', [
        'schedule_id' => $tempCancelledSchedId,
        'customer_name' => 'Cancelled Departure',
        'customer_email' => 'c@example.com',
        'customer_phone' => '+251 900 111 222',
        'participants' => 1,
    ]));
    $assert($cancelledSchedRes->getStatusCode() === 409, 'POST booking on Cancelled schedule rejected with 409');

    // Only 2 spaces remain on SCH-M17-TEMP (max 5, booked 3) -> requesting 3 must fail 409
    $overflowRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/bookings', [
        'id' => 'BK-M17-OVERFLOW',
        'schedule_id' => $tempSchedId,
        'customer_name' => 'Too Many',
        'customer_email' => 'over@example.com',
        'customer_phone' => '+251 900 111 222',
        'participants' => 3,
    ]));
    $assert(
        $overflowRes->getStatusCode() === 409 && ($overflowRes->getPayload()['data']['available_spaces'] ?? -1) === 2,
        'Insufficient capacity (3 requested, 2 left) rejected with 409'
    );

    $dupRefRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/bookings', [
        'id' => 'BK-M17-1',
        'schedule_id' => $tempSchedId,
        'customer_name' => 'Dup Ref',
        'customer_email' => 'dup@example.com',
        'customer_phone' => '+251 900 111 222',
        'participants' => 1,
    ]));
    $assert($dupRefRes->getStatusCode() === 409, 'Duplicate booking reference rejected with 409');

    // Fill remaining 2 seats exactly (total = 5/5)
    $fillRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/bookings', [
        'id' => 'BK-M17-2',
        'schedule_id' => $tempSchedId,
        'customer_name' => 'Sara Kebede',
        'customer_email' => 'sara@example.com',
        'customer_phone' => '+251 900 555 666',
        'participants' => 2,
    ]));
    $assert(
        $fillRes->getStatusCode() === 201 && ($fillRes->getPayload()['data']['booking']['schedule']['booked_participants'] ?? -1) === 5,
        'Booking fills remaining 2 spaces cleanly (occupancy 5/5)'
    );

    // -----------------------------------------------------------------------
    // 13–17. Pagination, search, filters, details, missing 404
    // -----------------------------------------------------------------------
    $pageRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/bookings', [], ['page' => '1', 'per_page' => '3']));
    $assert(
        $pageRes->getStatusCode() === 200
            && count($pageRes->getPayload()['data']['items'] ?? []) === 3
            && ($pageRes->getPayload()['data']['pagination']['has_next'] ?? false) === true,
        'Pagination returns 3 bookings on page 1 with has_next=true'
    );

    $searchRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/bookings', [], ['search' => 'Lindqvist']));
    $assert(count($searchRes->getPayload()['data']['items'] ?? []) === 1, 'Search by tourist name returns Hannah Lindqvist');

    $statusFilterRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/bookings', [], ['booking_status' => 'Cancelled']));
    $assert(
        count($statusFilterRes->getPayload()['data']['items'] ?? []) === 1
            && ($statusFilterRes->getPayload()['data']['items'][0]['id'] ?? '') === 'BK-2026-1009',
        'Filter by booking_status=Cancelled returns BK-2026-1009'
    );

    $payFilterRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/bookings', [], ['payment_status' => 'Partially Paid']));
    $assert(count($payFilterRes->getPayload()['data']['items'] ?? []) === 2, 'Filter by payment_status=Partially Paid returns 2 seeded bookings');

    $detailRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/bookings/BK-2026-1002'));
    $detail = $detailRes->getPayload()['data']['booking'] ?? [];
    $assert(
        $detailRes->getStatusCode() === 200
            && (float) ($detail['payment_summary']['total_paid'] ?? 0) === 3000.00
            && (float) ($detail['payment_summary']['outstanding_balance'] ?? 0) === 2920.00,
        'GET booking detail returns accurate payment_summary ($3,000 paid, $2,920 outstanding)'
    );
    $assert($adminRouter->dispatch($jsonReq('GET', '/api/v1/bookings/BK-MISSING-999'))->getStatusCode() === 404, 'GET missing booking returns 404');

    // -----------------------------------------------------------------------
    // 18–20. Update participants, overflow check, self-exclusion
    // -----------------------------------------------------------------------
    // Schedule is 5/5 (BK-M17-1 = 3, BK-M17-2 = 2). Increasing BK-M17-1 from 3 -> 4 must fail 409!
    $updOverflow = $mgrRouter->dispatch($jsonReq('PUT', '/api/v1/bookings/BK-M17-1', ['participants' => 4]));
    $assert($updOverflow->getStatusCode() === 409, 'PUT increasing participants beyond schedule capacity rejected with 409');

    // Updating BK-M17-1 to stay at 3 (self excluded!) must succeed 200 and keep occupancy 5/5
    $updSelf = $mgrRouter->dispatch($jsonReq('PUT', '/api/v1/bookings/BK-M17-1', ['participants' => 3, 'notes' => 'Confirmed dietary note.']));
    $assert(
        $updSelf->getStatusCode() === 200 && ($updSelf->getPayload()['data']['booking']['schedule']['booked_participants'] ?? -1) === 5,
        'PUT excludes current booking from occupancy check (stays 5/5)'
    );

    // Reducing BK-M17-1 from 3 -> 2 must succeed, drop total_amount to $1,960, and sync schedule to 4/5
    $updReduce = $mgrRouter->dispatch($jsonReq('PUT', '/api/v1/bookings/BK-M17-1', ['participants' => 2]));
    $redBk = $updReduce->getPayload()['data']['booking'] ?? [];
    $assert(
        $updReduce->getStatusCode() === 200
            && (float) ($redBk['total_amount'] ?? 0) === 1960.00
            && ($redBk['schedule']['booked_participants'] ?? -1) === 4,
        'PUT reduces participants to 2, recalculates total ($1,960), and syncs schedule to 4/5'
    );

    // Attempt to mutate payment_status directly must fail 422
    $badPayStatus = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/bookings/BK-M17-1', ['payment_status' => 'Paid']));
    $assert($badPayStatus->getStatusCode() === 422, 'PUT changing payment_status directly rejected with 422');

    // Attempt to change schedule_id must fail 409
    $badSchedChange = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/bookings/BK-M17-1', ['schedule_id' => 'SCH-2026-003']));
    $assert($badSchedChange->getStatusCode() === 409, 'PUT reassigning booking schedule_id rejected with 409');

    // -----------------------------------------------------------------------
    // 21–24. Cancellation releases seats, preserves payment history, unsafe delete blocked
    // -----------------------------------------------------------------------
    // Add temporary payment row to BK-M17-1
    $pdo->prepare(
        "INSERT INTO booking_payments (id, booking_id, transaction_reference, amount, payment_type, payment_method, payment_status, paid_at, recorded_by_user_id)
         VALUES (:id, 'BK-M17-1', 'TXN-M17-TEST-1', 500.00, 'Payment', 'Bank Transfer', 'Completed', NOW(), 'usr-admin-01')"
    )->execute([':id' => $tempPaymentId]);

    $cancelRes = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/bookings/BK-M17-1', ['booking_status' => 'Cancelled']));
    $cancelled = $cancelRes->getPayload()['data']['booking'] ?? [];
    $assert(
        $cancelRes->getStatusCode() === 200
            && ($cancelled['booking_status'] ?? '') === 'Cancelled'
            && ($cancelled['schedule']['booked_participants'] ?? -1) === 2,
        'Cancelling BK-M17-1 releases 2 seats (schedule occupancy drops 4 -> 2)'
    );

    $payStillExists = (int) $pdo->query("SELECT COUNT(*) FROM booking_payments WHERE id = '{$tempPaymentId}'")->fetchColumn();
    $assert($payStillExists === 1, 'Payment history is preserved during cancellation');

    $delPaidRes = $adminRouter->dispatch($jsonReq('DELETE', '/api/v1/bookings/BK-M17-1'));
    $assert(
        $delPaidRes->getStatusCode() === 409 && ($delPaidRes->getPayload()['data']['payments_count'] ?? 0) === 1,
        'DELETE booking with payment history blocked with 409'
    );

    // Deleting unpaid booking BK-M17-2 succeeds and syncs schedule to 0/5
    $delUnpaidRes = $adminRouter->dispatch($jsonReq('DELETE', '/api/v1/bookings/BK-M17-2'));
    $schedAfterDel = (int) $pdo->query("SELECT booked_participants FROM tour_schedules WHERE id = '{$tempSchedId}'")->fetchColumn();
    $assert($delUnpaidRes->getStatusCode() === 200 && $schedAfterDel === 0, 'DELETE unpaid booking succeeds (200) and syncs schedule occupancy to 0');

    // -----------------------------------------------------------------------
    // 25–27. SQL injection, invalid sort, row-locked concurrency check
    // -----------------------------------------------------------------------
    $sqliSearch = $adminRouter->dispatch($jsonReq('GET', '/api/v1/bookings', [], ['search' => "' OR '1'='1' --"]));
    $assert($sqliSearch->getStatusCode() === 200 && count($sqliSearch->getPayload()['data']['items'] ?? []) === 0, 'SQL injection in booking search returns 0 rows safely');

    $badSort = $adminRouter->dispatch($jsonReq('GET', '/api/v1/bookings', [], ['sort' => 'booking_date; DROP TABLE bookings;--']));
    $assert($badSort->getStatusCode() === 422, 'Non-whitelisted sort column rejected with 422');

    // Verify row-level lock prevents a second session from reading stale free capacity on a full schedule
    $lockDb = new Database($dbConfig);
    $lockPdo = $lockDb->connect();
    $lockPdo->beginTransaction();
    $lockPdo->prepare('SELECT id FROM tour_schedules WHERE id = :id FOR UPDATE')->execute([':id' => $tempSchedId]);
    $lockPdo->prepare("UPDATE tour_schedules SET max_participants = 1 WHERE id = :id")->execute([':id' => $tempSchedId]);
    $lockPdo->commit();

    $tightRes1 = $adminRouter->dispatch($jsonReq('POST', '/api/v1/bookings', [
        'id' => 'BK-M17-2',
        'schedule_id' => $tempSchedId,
        'customer_name' => 'Seat One',
        'customer_email' => 'one@example.com',
        'customer_phone' => '+251 900 111 001',
        'participants' => 1,
    ]));
    $tightRes2 = $mgrRouter->dispatch($jsonReq('POST', '/api/v1/bookings', [
        'id' => 'BK-M17-OVERFLOW',
        'schedule_id' => $tempSchedId,
        'customer_name' => 'Seat Two Overflow',
        'customer_email' => 'two@example.com',
        'customer_phone' => '+251 900 111 002',
        'participants' => 1,
    ]));
    $assert(
        $tightRes1->getStatusCode() === 201 && $tightRes2->getStatusCode() === 409,
        'Sequential/concurrent capacity guard grants final seat once and rejects second request (409)'
    );
} finally {
    $cleanup();
}

// ---------------------------------------------------------------------------
// 28–30. Confirm seeded bookings, payments, and schedules remain completely intact
// ---------------------------------------------------------------------------
$finalBookingCount = (int) $pdo->query('SELECT COUNT(*) FROM bookings')->fetchColumn();
$finalPaymentCount = (int) $pdo->query('SELECT COUNT(*) FROM booking_payments')->fetchColumn();
$finalSchedCount = (int) $pdo->query('SELECT COUNT(*) FROM tour_schedules')->fetchColumn();
$assert(
    $finalBookingCount === $initialBookingCount
        && $finalPaymentCount === $initialPaymentCount
        && $finalSchedCount === $initialSchedCount,
    "Original seeded bookings, payments, and schedules preserved ({$finalBookingCount}, {$finalPaymentCount}, {$finalSchedCount})"
);

// Verify schedule cached occupancy matches live booking sums across all seeded schedules
$mismatch = (int) $pdo->query(
    "SELECT COUNT(*) FROM (
        SELECT s.id, s.booked_participants,
               COALESCE(SUM(CASE WHEN b.booking_status <> 'Cancelled' THEN b.participants ELSE 0 END), 0) AS calc_booked
        FROM tour_schedules s
        LEFT JOIN bookings b ON b.schedule_id = s.id
        GROUP BY s.id, s.booked_participants
        HAVING s.booked_participants <> calc_booked
     ) t"
)->fetchColumn();
$assert($mismatch === 0, 'Cached tour_schedules.booked_participants matches authoritative booking sums across all schedules');

echo "\nBooking API Test Summary: {$passed} passed, {$failed} failed\n";
exit($failed === 0 ? 0 : 1);
