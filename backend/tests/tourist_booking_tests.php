<?php

declare(strict_types=1);

use App\Core\Database;
use App\Core\Request;
use App\Core\Router;
use App\Core\SessionManager;

/**
 * Group 5 Tour Management — Tourist Booking REST API Tests (Milestone 21)
 *
 * Covers authentication & staff/tourist isolation, strict SQL ownership (IDOR),
 * authoritative server-side pricing, live tourist identity snapshot, row-locked
 * capacity prevention & synchronization, cancellation policy, payment & refund
 * ledger preservation, backward compatibility, SQL injection handling, and
 * `bookings.tourist_id` foreign-key (`ON DELETE SET NULL`) integrity.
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
        || str_contains($encoded, 'recorded_by_user_id')
    );
};

$testEmails = [
    'tb.alice@example.com',
    'tb.bob@example.com',
    'tb.nophone@example.com',
    'tb.fkdelete@example.com',
];
$testScheduleIds = [
    'SCH-M21-CANCELLED',
    'SCH-M21-PAST',
    'SCH-M21-TODAY',
    'SCH-M21-DRAFTPKG',
];
$createdBookingIds = [];
$createdPaymentIds = [];

$cleanup = static function () use ($pdo, $testEmails, $testScheduleIds, &$createdBookingIds, &$createdPaymentIds): void {
    foreach ($createdPaymentIds as $pid) {
        $pdo->prepare('DELETE FROM booking_payments WHERE id = :id')->execute([':id' => $pid]);
    }
    foreach ($createdBookingIds as $bid) {
        $pdo->prepare('DELETE FROM booking_payments WHERE booking_id = :id')->execute([':id' => $bid]);
        $pdo->prepare('DELETE FROM bookings WHERE id = :id')->execute([':id' => $bid]);
    }
    foreach ($testScheduleIds as $sid) {
        $pdo->prepare('DELETE FROM booking_payments WHERE booking_id IN (SELECT id FROM bookings WHERE schedule_id = :sid)')->execute([':sid' => $sid]);
        $pdo->prepare('DELETE FROM bookings WHERE schedule_id = :sid')->execute([':sid' => $sid]);
        $pdo->prepare('DELETE FROM tour_schedules WHERE id = :id')->execute([':id' => $sid]);
    }
    foreach ($testEmails as $email) {
        $pdo->prepare('DELETE FROM tourists WHERE email = :email')->execute([':email' => $email]);
    }
    // Re-sync seeded schedules' cached occupancy after test cleanup.
    foreach (['SCH-2026-001', 'SCH-2026-002', 'SCH-2026-003', 'SCH-2026-004'] as $sid) {
        $stmt = $pdo->prepare(
            "UPDATE tour_schedules
             SET booked_participants = (
                 SELECT COALESCE(SUM(CASE WHEN booking_status <> 'Cancelled' THEN participants ELSE 0 END), 0)
                 FROM bookings WHERE schedule_id = :sid_sum
             )
             WHERE id = :sid"
        );
        $stmt->execute([':sid_sum' => $sid, ':sid' => $sid]);
    }
};

$cleanup();

$initialBookingsCount = (int) $pdo->query('SELECT COUNT(*) FROM bookings')->fetchColumn();
$initialPaymentsCount = (int) $pdo->query('SELECT COUNT(*) FROM booking_payments')->fetchColumn();
$initialTouristsCount = (int) $pdo->query('SELECT COUNT(*) FROM tourists')->fetchColumn();
$initialSch2Booked = (int) $pdo->query("SELECT booked_participants FROM tour_schedules WHERE id = 'SCH-2026-002'")->fetchColumn();
$initialSch3Booked = (int) $pdo->query("SELECT booked_participants FROM tour_schedules WHERE id = 'SCH-2026-003'")->fetchColumn();

try {
    // -----------------------------------------------------------------------
    // Setup test tourists & extra edge-case schedules
    // -----------------------------------------------------------------------
    [$routerA, , ] = $buildEnv();
    $aliceReg = $routerA->dispatch($jsonReq('POST', '/api/v1/tourist/auth/register', [
        'full_name' => 'Alice Tadesse',
        'email' => 'tb.alice@example.com',
        'phone' => '+251 911 100 101',
        'password' => 'Alice2026',
        'password_confirmation' => 'Alice2026',
    ]));
    $aliceId = (string) ($aliceReg->getPayload()['data']['tourist']['id'] ?? '');
    $assert($aliceReg->getStatusCode() === 201 && $aliceId !== '', 'Setup: Alice tourist registered');

    $aliceLogin = $routerA->dispatch($jsonReq('POST', '/api/v1/tourist/auth/login', [
        'email' => 'tb.alice@example.com',
        'password' => 'Alice2026',
    ]));
    $assert($aliceLogin->getStatusCode() === 200, 'Setup: Alice logged in');

    [$routerB, , ] = $buildEnv();
    $bobReg = $routerB->dispatch($jsonReq('POST', '/api/v1/tourist/auth/register', [
        'full_name' => 'Bob Bekele',
        'email' => 'tb.bob@example.com',
        'phone' => '+251 911 200 202',
        'password' => 'BobPass2026',
        'password_confirmation' => 'BobPass2026',
    ]));
    $bobId = (string) ($bobReg->getPayload()['data']['tourist']['id'] ?? '');
    $bobLogin = $routerB->dispatch($jsonReq('POST', '/api/v1/tourist/auth/login', [
        'email' => 'tb.bob@example.com',
        'password' => 'BobPass2026',
    ]));
    $assert($bobReg->getStatusCode() === 201 && $bobLogin->getStatusCode() === 200, 'Setup: Bob registered and logged in');

    [$routerStaff, , ] = $buildEnv();
    $staffLogin = $routerStaff->dispatch($jsonReq('POST', '/api/v1/auth/login', [
        'email' => 'admin@group5tours.example',
        'password' => 'Demo@2026',
    ]));
    $assert($staffLogin->getStatusCode() === 200, 'Setup: Admin staff logged in');

    $today = date('Y-m-d');
    $yesterday = date('Y-m-d', strtotime('-1 day'));
    $tomorrow = date('Y-m-d', strtotime('+1 day'));
    $nextMonth = date('Y-m-d', strtotime('+30 days'));
    $nextMonthEnd = date('Y-m-d', strtotime('+33 days'));

    $pdo->prepare(
        "INSERT INTO tour_schedules (id, package_id, guide_id, departure_date, return_date, max_participants, booked_participants, status)
         VALUES
         ('SCH-M21-CANCELLED', 'pkg-lake-tana-discovery', 'guide-dawit-tadesse', :next1, :next1_end, 10, 0, 'Cancelled'),
         ('SCH-M21-PAST', 'pkg-lake-tana-discovery', 'guide-dawit-tadesse', :past_dep, :past_ret, 10, 0, 'Upcoming'),
         ('SCH-M21-TODAY', 'pkg-lake-tana-discovery', 'guide-dawit-tadesse', :today_dep, :today_ret, 10, 0, 'Upcoming'),
         ('SCH-M21-DRAFTPKG', 'pkg-eastern-culture', 'guide-dawit-tadesse', :next2, :next2_end, 10, 0, 'Upcoming')"
    )->execute([
        ':next1' => $nextMonth,
        ':next1_end' => $nextMonthEnd,
        ':past_dep' => date('Y-m-d', strtotime('-5 days')),
        ':past_ret' => $yesterday,
        ':today_dep' => $today,
        ':today_ret' => $tomorrow,
        ':next2' => $nextMonth,
        ':next2_end' => $nextMonthEnd,
    ]);

    // -----------------------------------------------------------------------
    // 1. Authentication & Cross-Namespace Isolation
    // -----------------------------------------------------------------------
    [$routerAnon, , ] = $buildEnv();
    $assert($routerAnon->dispatch($jsonReq('GET', '/api/v1/tourist/bookings'))->getStatusCode() === 401, 'Unauthenticated GET /tourist/bookings returns 401');
    $assert($routerAnon->dispatch($jsonReq('POST', '/api/v1/tourist/bookings', ['schedule_id' => 'SCH-2026-002', 'participants' => 1]))->getStatusCode() === 401, 'Unauthenticated POST /tourist/bookings returns 401');
    $assert($routerAnon->dispatch($jsonReq('GET', '/api/v1/tourist/bookings/BK-2026-1001'))->getStatusCode() === 401, 'Unauthenticated GET /tourist/bookings/{id} returns 401');
    $assert($routerAnon->dispatch($jsonReq('POST', '/api/v1/tourist/bookings/BK-2026-1001/cancel'))->getStatusCode() === 401, 'Unauthenticated POST /tourist/bookings/{id}/cancel returns 401');

    // Staff session cannot access tourist endpoints; tourist session cannot access staff endpoints.
    $assert($routerStaff->dispatch($jsonReq('GET', '/api/v1/tourist/bookings'))->getStatusCode() === 401, 'Staff session cannot access /api/v1/tourist/bookings (401)');
    $assert($routerA->dispatch($jsonReq('GET', '/api/v1/bookings'))->getStatusCode() === 401, 'Tourist session cannot access staff GET /api/v1/bookings (401)');
    $assert($routerA->dispatch($jsonReq('POST', '/api/v1/bookings', ['schedule_id' => 'SCH-2026-002']))->getStatusCode() === 401, 'Tourist session cannot access staff POST /api/v1/bookings (401)');

    // -----------------------------------------------------------------------
    // 2. Booking Creation: Valid, Spoofing Prevention & Validation
    // -----------------------------------------------------------------------
    // SCH-2026-002: pkg-simien-adventure ($980.00), max=10, booked=6 -> 4 available
    $createA = $routerA->dispatch($jsonReq('POST', '/api/v1/tourist/bookings', [
        'schedule_id' => 'SCH-2026-002',
        'participants' => 2,
        'notes' => 'Window seat preferred on transfer.',
        // Attempted spoofing — all MUST be ignored:
        'tourist_id' => $bobId,
        'customer_name' => 'Spoofed Name',
        'customer_email' => 'spoof@evil.example',
        'customer_phone' => '+1 000 000 0000',
        'unit_price' => 1.00,
        'total_amount' => 2.00,
        'booking_status' => 'Confirmed',
        'payment_status' => 'Paid',
        'id' => 'BK-SPOOF-9999',
        'booking_date' => '2020-01-01',
    ]));
    $bookingA = $createA->getPayload()['data']['booking'] ?? [];
    $bookingAId = (string) ($bookingA['id'] ?? '');
    if ($bookingAId !== '') {
        $createdBookingIds[] = $bookingAId;
    }

    $assert($createA->getStatusCode() === 201 && $bookingAId !== '', 'Valid tourist booking created with HTTP 201');
    $assert($bookingAId !== 'BK-SPOOF-9999', 'Client-supplied booking id is ignored');
    $assert(
        ($bookingA['customer_name'] ?? '') === 'Alice Tadesse'
        && ($bookingA['customer_email'] ?? '') === 'tb.alice@example.com'
        && ($bookingA['customer_phone'] ?? '') === '+251 911 100 101',
        'Customer snapshot uses live authenticated tourist account fields'
    );
    $ownerRow = $pdo->prepare('SELECT tourist_id FROM bookings WHERE id = :id');
    $ownerRow->execute([':id' => $bookingAId]);
    $assert((string) $ownerRow->fetchColumn() === $aliceId, 'Client-supplied tourist_id cannot impersonate another tourist');
    $assert(
        (float) ($bookingA['unit_price'] ?? 0) === 980.00
        && (float) ($bookingA['total_amount'] ?? 0) === 1960.00,
        'Server computes authoritative package price (980.00 * 2 = 1960.00) ignoring spoofed amounts'
    );
    $assert(
        ($bookingA['booking_status'] ?? '') === 'Pending'
        && ($bookingA['payment_status'] ?? '') === 'Unpaid'
        && ($bookingA['booking_date'] ?? '') === $today
        && ($bookingA['can_cancel'] ?? false) === true,
        'New booking starts Pending/Unpaid with today date and can_cancel=true'
    );
    $assert(!$containsSensitive($createA->getPayload()), 'Booking response exposes no password hash, session_version, or internal staff user ID');
    $assert(!array_key_exists('notes', $bookingA['schedule'] ?? []), 'Booking response omits internal staff schedule notes');

    // Capacity synchronized after creation: 6 + 2 = 8
    $bookedAfterA = (int) $pdo->query("SELECT booked_participants FROM tour_schedules WHERE id = 'SCH-2026-002'")->fetchColumn();
    $assert($bookedAfterA === $initialSch2Booked + 2, 'Schedule booked_participants synced after booking creation (6 -> 8)');

    // Reject overbooking (remaining = 2, requesting 3)
    $overbook = $routerB->dispatch($jsonReq('POST', '/api/v1/tourist/bookings', [
        'schedule_id' => 'SCH-2026-002',
        'participants' => 3,
    ]));
    $assert($overbook->getStatusCode() === 409, 'Overbooking rejected with HTTP 409');
    $assert(
        (int) $pdo->query("SELECT booked_participants FROM tour_schedules WHERE id = 'SCH-2026-002'")->fetchColumn() === $initialSch2Booked + 2,
        'Failed overbooking leaves schedule occupancy unchanged'
    );

    // Fill exact remaining 2 seats with Bob
    $createB = $routerB->dispatch($jsonReq('POST', '/api/v1/tourist/bookings', [
        'schedule_id' => 'SCH-2026-002',
        'participants' => 2,
    ]));
    $bookingBId = (string) ($createB->getPayload()['data']['booking']['id'] ?? '');
    if ($bookingBId !== '') {
        $createdBookingIds[] = $bookingBId;
    }
    $assert($createB->getStatusCode() === 201 && $bookingBId !== '', 'Bob fills exact remaining 2 spaces (201)');
    $assert(
        (int) $pdo->query("SELECT booked_participants FROM tour_schedules WHERE id = 'SCH-2026-002'")->fetchColumn() === 10,
        'Schedule reaches full capacity (10/10)'
    );

    // Full schedule rejects 1 more participant
    $fullRes = $routerA->dispatch($jsonReq('POST', '/api/v1/tourist/bookings', [
        'schedule_id' => 'SCH-2026-002',
        'participants' => 1,
    ]));
    $assert($fullRes->getStatusCode() === 409, 'Full schedule rejects additional booking with HTTP 409');

    // Ineligible schedules rejected
    $assert($routerA->dispatch($jsonReq('POST', '/api/v1/tourist/bookings', ['schedule_id' => 'SCH-NOPE', 'participants' => 1]))->getStatusCode() === 422, 'Nonexistent schedule rejected (422)');
    $assert($routerA->dispatch($jsonReq('POST', '/api/v1/tourist/bookings', ['schedule_id' => 'SCH-M21-CANCELLED', 'participants' => 1]))->getStatusCode() === 409, 'Cancelled schedule rejected (409)');
    $assert($routerA->dispatch($jsonReq('POST', '/api/v1/tourist/bookings', ['schedule_id' => 'SCH-2026-004', 'participants' => 1]))->getStatusCode() === 409, 'Completed schedule rejected (409)');
    $assert($routerA->dispatch($jsonReq('POST', '/api/v1/tourist/bookings', ['schedule_id' => 'SCH-2026-001', 'participants' => 1]))->getStatusCode() === 409, 'Ongoing schedule rejected (409)');
    $assert($routerA->dispatch($jsonReq('POST', '/api/v1/tourist/bookings', ['schedule_id' => 'SCH-M21-PAST', 'participants' => 1]))->getStatusCode() === 409, 'Past-departure Upcoming schedule rejected (409)');
    $assert($routerA->dispatch($jsonReq('POST', '/api/v1/tourist/bookings', ['schedule_id' => 'SCH-M21-DRAFTPKG', 'participants' => 1]))->getStatusCode() === 409, 'Non-Active package schedule rejected (409)');

    // Invalid participant counts rejected
    $assert($routerA->dispatch($jsonReq('POST', '/api/v1/tourist/bookings', ['schedule_id' => 'SCH-2026-003', 'participants' => 0]))->getStatusCode() === 422, 'Participants=0 rejected (422)');
    $assert($routerA->dispatch($jsonReq('POST', '/api/v1/tourist/bookings', ['schedule_id' => 'SCH-2026-003', 'participants' => -3]))->getStatusCode() === 422, 'Negative participants rejected (422)');
    $assert($routerA->dispatch($jsonReq('POST', '/api/v1/tourist/bookings', ['schedule_id' => 'SCH-2026-003', 'participants' => 1.5]))->getStatusCode() === 422, 'Float participants rejected (422)');
    $assert($routerA->dispatch($jsonReq('POST', '/api/v1/tourist/bookings', ['schedule_id' => 'SCH-2026-003', 'participants' => 'two']))->getStatusCode() === 422, 'Non-numeric participants rejected (422)');
    $assert($routerA->dispatch($jsonReq('POST', '/api/v1/tourist/bookings', ['schedule_id' => 'SCH-2026-003', 'participants' => true]))->getStatusCode() === 422, 'Boolean participants rejected (422)');

    // Tourist with NULL phone can still create a booking (empty string snapshot)
    [$routerNP, , ] = $buildEnv();
    $npReg = $routerNP->dispatch($jsonReq('POST', '/api/v1/tourist/auth/register', [
        'full_name' => 'NoPhone Traveler',
        'email' => 'tb.nophone@example.com',
        'password' => 'NoPhone2026',
        'password_confirmation' => 'NoPhone2026',
    ]));
    $routerNP->dispatch($jsonReq('POST', '/api/v1/tourist/auth/login', [
        'email' => 'tb.nophone@example.com',
        'password' => 'NoPhone2026',
    ]));
    $npCreate = $routerNP->dispatch($jsonReq('POST', '/api/v1/tourist/bookings', [
        'schedule_id' => 'SCH-2026-003',
        'participants' => 1,
    ]));
    $npBooking = $npCreate->getPayload()['data']['booking'] ?? [];
    if (!empty($npBooking['id'])) {
        $createdBookingIds[] = (string) $npBooking['id'];
    }
    $assert(
        $npReg->getStatusCode() === 201
        && $npCreate->getStatusCode() === 201
        && ($npBooking['customer_phone'] ?? 'non-empty') === '',
        'Tourist without phone number can book cleanly (customer_phone snapshots as empty string)'
    );

    // Confirm failed creation attempts left no stray booking rows
    $countAfterCreates = (int) $pdo->query('SELECT COUNT(*) FROM bookings')->fetchColumn();
    $assert($countAfterCreates === $initialBookingsCount + 3, 'Failed booking attempts left no partial rows in database');

    // -----------------------------------------------------------------------
    // 3. Ownership Isolation (IDOR Protection), Listing, Filtering, Sorting
    // -----------------------------------------------------------------------
    $aliceShowOwn = $routerA->dispatch($jsonReq('GET', "/api/v1/tourist/bookings/{$bookingAId}"));
    $assert($aliceShowOwn->getStatusCode() === 200 && ($aliceShowOwn->getPayload()['data']['booking']['id'] ?? '') === $bookingAId, 'Alice can view her own booking');

    $aliceViewBob = $routerA->dispatch($jsonReq('GET', "/api/v1/tourist/bookings/{$bookingBId}"));
    $aliceViewNonExistent = $routerA->dispatch($jsonReq('GET', '/api/v1/tourist/bookings/BK-DOES-NOT-EXIST'));
    $assert(
        $aliceViewBob->getStatusCode() === 404
        && $aliceViewBob->getPayload()['message'] === $aliceViewNonExistent->getPayload()['message'],
        'Alice viewing Bob booking returns identical 404 as nonexistent (no IDOR oracle)'
    );

    $aliceViewStaff = $routerA->dispatch($jsonReq('GET', '/api/v1/tourist/bookings/BK-2026-1001'));
    $assert($aliceViewStaff->getStatusCode() === 404, 'Alice cannot view staff/walk-in booking with tourist_id=NULL (404)');

    $aliceCancelBob = $routerA->dispatch($jsonReq('POST', "/api/v1/tourist/bookings/{$bookingBId}/cancel"));
    $assert($aliceCancelBob->getStatusCode() === 404, 'Alice cannot cancel Bob booking (404)');

    $aliceList = $routerA->dispatch($jsonReq('GET', '/api/v1/tourist/bookings', [], ['page' => '1', 'per_page' => '10', 'sort' => 'created_at', 'order' => 'desc']));
    $aliceItems = $aliceList->getPayload()['data']['items'] ?? [];
    $assert(
        $aliceList->getStatusCode() === 200
        && count($aliceItems) === 1
        && ($aliceItems[0]['id'] ?? '') === $bookingAId,
        'GET /tourist/bookings lists ONLY authenticated tourist bookings'
    );

    // Filters & invalid query parameters
    $aliceFilteredEmpty = $routerA->dispatch($jsonReq('GET', '/api/v1/tourist/bookings', [], ['booking_status' => 'Confirmed']));
    $assert($aliceFilteredEmpty->getStatusCode() === 200 && count($aliceFilteredEmpty->getPayload()['data']['items'] ?? []) === 0, 'booking_status filter returns accurate empty set');

    $aliceBadSort = $routerA->dispatch($jsonReq('GET', '/api/v1/tourist/bookings', [], ['sort' => 'id; DROP TABLE bookings;--']));
    $assert($aliceBadSort->getStatusCode() === 422, 'SQL injection attempt in sort parameter rejected (422)');

    $sqliShow = $routerA->dispatch($jsonReq('GET', "/api/v1/tourist/bookings/' OR '1'='1"));
    $assert($sqliShow->getStatusCode() === 404, 'SQL injection attempt in booking ID safely returns 404');

    // -----------------------------------------------------------------------
    // 4. Cancellation Policy, Capacity Release & Payment Preservation
    // -----------------------------------------------------------------------
    // Staff records a partial payment of $500.00 on Alice's booking before cancellation.
    $payRes = $routerStaff->dispatch($jsonReq('POST', '/api/v1/payments', [
        'booking_id' => $bookingAId,
        'amount' => '500.00',
        'payment_type' => 'Payment',
        'payment_method' => 'Bank Transfer',
        'notes' => 'Pre-cancellation deposit (M21 test)',
    ]));
    $payId = (string) ($payRes->getPayload()['data']['payment']['id'] ?? '');
    if ($payId !== '') {
        $createdPaymentIds[] = $payId;
    }
    $assert($payRes->getStatusCode() === 201 && $payId !== '', 'Setup: Staff records $500.00 deposit on Alice booking');

    // Alice cancels her booking
    $cancelA = $routerA->dispatch($jsonReq('POST', "/api/v1/tourist/bookings/{$bookingAId}/cancel"));
    $cancelledBooking = $cancelA->getPayload()['data']['booking'] ?? [];
    $cancelMeta = $cancelA->getPayload()['data']['cancellation'] ?? [];
    $assert(
        $cancelA->getStatusCode() === 200
        && ($cancelledBooking['booking_status'] ?? '') === 'Cancelled'
        && ($cancelledBooking['can_cancel'] ?? true) === false
        && ($cancelMeta['previous_status'] ?? '') === 'Pending'
        && ($cancelMeta['released_seats'] ?? 0) === 2
        && ($cancelMeta['automatic_refund'] ?? true) === false,
        'Alice cancels booking cleanly before departure (2 seats released, no auto-refund)'
    );

    // Capacity released exactly once: 10 -> 8
    $bookedAfterCancel = (int) $pdo->query("SELECT booked_participants FROM tour_schedules WHERE id = 'SCH-2026-002'")->fetchColumn();
    $assert($bookedAfterCancel === 8, 'Schedule booked_participants released accurately after cancellation (10 -> 8)');

    // Payment record preserved & summary accurate
    $assert(
        ($cancelledBooking['payment_status'] ?? '') === 'Partially Paid'
        && ($cancelledBooking['payment_summary']['payments_count'] ?? 0) === 1
        && (float) ($cancelledBooking['payment_summary']['total_paid'] ?? 0) === 500.00
        && (float) ($cancelledBooking['payment_summary']['net_collected'] ?? 0) === 500.00
        && (float) ($cancelledBooking['payment_summary']['outstanding_balance'] ?? -1) === 0.00,
        'Payment record preserved and payment_summary accurate after cancellation'
    );

    // Repeated cancellation rejected safely without changing occupancy or payments
    $cancelRepeat = $routerA->dispatch($jsonReq('POST', "/api/v1/tourist/bookings/{$bookingAId}/cancel"));
    $assert($cancelRepeat->getStatusCode() === 409, 'Repeated cancellation rejected with HTTP 409');
    $assert(
        (int) $pdo->query("SELECT booked_participants FROM tour_schedules WHERE id = 'SCH-2026-002'")->fetchColumn() === 8,
        'Repeated cancellation does not double-release seats (remains 8)'
    );

    // Staff records manual refund of $500.00 on cancelled booking -> payment_status becomes Refunded
    $refundRes = $routerStaff->dispatch($jsonReq('POST', '/api/v1/payments', [
        'booking_id' => $bookingAId,
        'amount' => '500.00',
        'payment_type' => 'Refund',
        'payment_method' => 'Bank Transfer',
        'notes' => 'Manual refund after tourist cancellation',
    ]));
    $refundId = (string) ($refundRes->getPayload()['data']['payment']['id'] ?? '');
    if ($refundId !== '') {
        $createdPaymentIds[] = $refundId;
    }
    $aliceAfterRefund = $routerA->dispatch($jsonReq('GET', "/api/v1/tourist/bookings/{$bookingAId}"));
    $refundSummary = $aliceAfterRefund->getPayload()['data']['booking']['payment_summary'] ?? [];
    $assert(
        $refundRes->getStatusCode() === 201
        && ($aliceAfterRefund->getPayload()['data']['booking']['payment_status'] ?? '') === 'Refunded'
        && ($refundSummary['payments_count'] ?? 0) === 2
        && (float) ($refundSummary['total_refunded'] ?? 0) === 500.00
        && (float) ($refundSummary['net_collected'] ?? -1) === 0.00,
        'Staff refund on cancelled tourist booking updates tourist payment_summary to Refunded'
    );

    // Test cancellation on departure date (today) & Ongoing schedule & Completed booking
    $pdo->prepare(
        "INSERT INTO bookings (id, schedule_id, tourist_id, customer_name, customer_email, customer_phone, participants, booking_date, unit_price, total_amount, booking_status, payment_status)
         VALUES
         ('BK-M21-TODAY', 'SCH-M21-TODAY', :tid1, 'Alice Tadesse', 'tb.alice@example.com', '+251 911 100 101', 1, :d1, 420.00, 420.00, 'Confirmed', 'Unpaid'),
         ('BK-M21-ONGOING', 'SCH-2026-001', :tid2, 'Alice Tadesse', 'tb.alice@example.com', '+251 911 100 101', 1, :d2, 1480.00, 1480.00, 'Confirmed', 'Unpaid'),
         ('BK-M21-DONE', 'SCH-2026-003', :tid3, 'Alice Tadesse', 'tb.alice@example.com', '+251 911 100 101', 1, :d3, 420.00, 420.00, 'Completed', 'Unpaid')"
    )->execute([
        ':tid1' => $aliceId, ':d1' => $today,
        ':tid2' => $aliceId, ':d2' => $today,
        ':tid3' => $aliceId, ':d3' => $today,
    ]);
    array_push($createdBookingIds, 'BK-M21-TODAY', 'BK-M21-ONGOING', 'BK-M21-DONE');

    $assert($routerA->dispatch($jsonReq('POST', '/api/v1/tourist/bookings/BK-M21-TODAY/cancel'))->getStatusCode() === 409, 'Cancellation on departure date (today) rejected (409)');
    $assert($routerA->dispatch($jsonReq('POST', '/api/v1/tourist/bookings/BK-M21-ONGOING/cancel'))->getStatusCode() === 409, 'Cancellation on Ongoing schedule rejected (409)');
    $assert($routerA->dispatch($jsonReq('POST', '/api/v1/tourist/bookings/BK-M21-DONE/cancel'))->getStatusCode() === 409, 'Cancellation of Completed booking rejected (409)');

    // -----------------------------------------------------------------------
    // 5. Backward Compatibility & Foreign Key Constraints
    // -----------------------------------------------------------------------
    // Staff-created walk-in booking succeeds with tourist_id = NULL
    $staffCreate = $routerStaff->dispatch($jsonReq('POST', '/api/v1/bookings', [
        'schedule_id' => 'SCH-2026-003',
        'customer_name' => 'Walk-in Guest',
        'customer_email' => 'walkin@example.com',
        'customer_phone' => '+251 900 555 666',
        'participants' => 1,
        'booking_status' => 'Confirmed',
    ]));
    $staffBookingId = (string) ($staffCreate->getPayload()['data']['booking']['id'] ?? '');
    if ($staffBookingId !== '') {
        $createdBookingIds[] = $staffBookingId;
    }
    $staffTidStmt = $pdo->prepare('SELECT tourist_id FROM bookings WHERE id = :id');
    $staffTidStmt->execute([':id' => $staffBookingId]);
    $staffTid = $staffTidStmt->fetchColumn();
    $assert($staffCreate->getStatusCode() === 201 && $staffTid === null, 'Staff-created booking still works with tourist_id = NULL');

    // Foreign key rejects bogus tourist_id
    $fkBlocked = false;
    try {
        $pdo->prepare(
            "INSERT INTO bookings (id, schedule_id, tourist_id, customer_name, customer_email, customer_phone, participants, booking_date, unit_price, total_amount, booking_status, payment_status)
             VALUES ('BK-M21-BADFK', 'SCH-2026-003', 'tr-nonexistent', 'Bad FK', 'bad@example.com', '+251900000000', 1, :d, 420.00, 420.00, 'Pending', 'Unpaid')"
        )->execute([':d' => $today]);
    } catch (PDOException $e) {
        $fkBlocked = (string) $e->getCode() === '23000';
    }
    $assert($fkBlocked, 'Foreign key fk_bookings_tourist rejects nonexistent tourist_id');

    // ON DELETE SET NULL preserves booking when tourist row is deleted
    $fkReg = $routerAnon->dispatch($jsonReq('POST', '/api/v1/tourist/auth/register', [
        'full_name' => 'Temp FK User',
        'email' => 'tb.fkdelete@example.com',
        'phone' => '+251 911 999 888',
        'password' => 'TempFk2026',
        'password_confirmation' => 'TempFk2026',
    ]));
    $fkTid = (string) ($fkReg->getPayload()['data']['tourist']['id'] ?? '');
    $pdo->prepare(
        "INSERT INTO bookings (id, schedule_id, tourist_id, customer_name, customer_email, customer_phone, participants, booking_date, unit_price, total_amount, booking_status, payment_status)
         VALUES ('BK-M21-FKTEST', 'SCH-2026-003', :tid, 'Temp FK User', 'tb.fkdelete@example.com', '+251 911 999 888', 1, :d, 420.00, 420.00, 'Cancelled', 'Unpaid')"
    )->execute([':tid' => $fkTid, ':d' => $today]);
    $createdBookingIds[] = 'BK-M21-FKTEST';

    $pdo->prepare('DELETE FROM tourists WHERE id = :id')->execute([':id' => $fkTid]);
    $afterDelStmt = $pdo->prepare('SELECT tourist_id FROM bookings WHERE id = :id');
    $afterDelStmt->execute([':id' => 'BK-M21-FKTEST']);
    $afterDelVal = $afterDelStmt->fetchColumn();
    $assert($afterDelVal === null, 'ON DELETE SET NULL preserves booking row and sets tourist_id to NULL');
} finally {
    $cleanup();
}

// Verify seeded state restored intact
$assert((int) $pdo->query('SELECT COUNT(*) FROM bookings')->fetchColumn() === $initialBookingsCount, 'Seeded bookings count unchanged after cleanup');
$assert((int) $pdo->query('SELECT COUNT(*) FROM booking_payments')->fetchColumn() === $initialPaymentsCount, 'Seeded booking_payments count unchanged after cleanup');
$assert((int) $pdo->query('SELECT COUNT(*) FROM tourists')->fetchColumn() === $initialTouristsCount, 'Seeded tourists count unchanged after cleanup');
$assert((int) $pdo->query("SELECT booked_participants FROM tour_schedules WHERE id = 'SCH-2026-002'")->fetchColumn() === $initialSch2Booked, 'SCH-2026-002 booked_participants restored');
$assert((int) $pdo->query("SELECT booked_participants FROM tour_schedules WHERE id = 'SCH-2026-003'")->fetchColumn() === $initialSch3Booked, 'SCH-2026-003 booked_participants restored');

echo "\nTotal: {$passed} passed, {$failed} failed.\n";
exit($failed > 0 ? 1 : 0);
