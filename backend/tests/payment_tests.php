<?php

declare(strict_types=1);

use App\Core\Database;
use App\Core\Request;
use App\Core\Router;
use App\Core\SessionManager;

/**
 * Group 5 Tour Management — Payments Management REST API Tests (Milestone 18)
 *
 * Covers all 31+ required ledger, RBAC, integer-cent precision, overpayment,
 * booking payment_status synchronization, refund recording, immutability
 * (PUT/DELETE 409), Pending settlement, cross-controller consistency with
 * BookingController, pagination, filtering, sorting whitelist, SQL injection
 * protection, and seeded data preservation checks.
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

$tempSchedId = 'SCH-M18-TEMP';
$tempBookingId = 'BK-M18-TEMP';
$tempBookingRefundId = 'BK-M18-REF';
$tempBookingIds = [$tempBookingId, $tempBookingRefundId];
$tempPaymentIds = ['PAY-M18-1', 'PAY-M18-2', 'PAY-M18-PEND', 'PAY-M18-REF-P', 'PAY-M18-REF-R', 'PAY-M18-DUP', 'PAY-M18-OVER'];

$cleanup = static function () use ($pdo, $tempPaymentIds, $tempBookingIds, $tempSchedId): void {
    foreach ($tempPaymentIds as $pid) {
        $pdo->prepare('DELETE FROM booking_payments WHERE id = :id')->execute([':id' => $pid]);
    }
    foreach ($tempBookingIds as $bid) {
        $pdo->prepare('DELETE FROM booking_payments WHERE booking_id = :id')->execute([':id' => $bid]);
        $pdo->prepare('DELETE FROM bookings WHERE id = :id')->execute([':id' => $bid]);
    }
    $pdo->prepare('DELETE FROM tour_schedules WHERE id = :id')->execute([':id' => $tempSchedId]);
};

$cleanup();
$initialPaymentCount = (int) $pdo->query('SELECT COUNT(*) FROM booking_payments')->fetchColumn();
$initialBookingCount = (int) $pdo->query('SELECT COUNT(*) FROM bookings')->fetchColumn();

try {
    // Seed temporary schedule + two unpaid bookings (total = $1,000.00 each)
    $pdo->prepare(
        "INSERT INTO tour_schedules (id, package_id, guide_id, departure_date, return_date, max_participants, booked_participants, status)
         VALUES (:id, 'pkg-simien-adventure', 'guide-dawit-tadesse', '2027-11-01', '2027-11-05', 10, 2, 'Upcoming')"
    )->execute([':id' => $tempSchedId]);

    $pdo->prepare(
        "INSERT INTO bookings (id, schedule_id, customer_name, customer_email, customer_phone, participants, booking_date, unit_price, total_amount, booking_status, payment_status)
         VALUES
           (:b1, :s1, 'M18 Payer', 'm18.payer@example.com', '+251 900 100 001', 1, '2026-12-28', 1000.00, 1000.00, 'Confirmed', 'Unpaid'),
           (:b2, :s2, 'M18 Refunder', 'm18.refund@example.com', '+251 900 100 002', 1, '2026-12-28', 500.00, 500.00, 'Confirmed', 'Unpaid')"
    )->execute([
        ':b1' => $tempBookingId,
        ':s1' => $tempSchedId,
        ':b2' => $tempBookingRefundId,
        ':s2' => $tempSchedId,
    ]);

    // -----------------------------------------------------------------------
    // 1. Unauthenticated requests return HTTP 401
    // -----------------------------------------------------------------------
    [$unauthRouter] = $buildEnv();
    $assert($unauthRouter->dispatch($jsonReq('GET', '/api/v1/payments'))->getStatusCode() === 401, 'Unauthenticated GET /payments returns 401');
    $assert($unauthRouter->dispatch($jsonReq('GET', '/api/v1/payments/PAY-2026-0001'))->getStatusCode() === 401, 'Unauthenticated GET /payments/{id} returns 401');
    $assert($unauthRouter->dispatch($jsonReq('POST', '/api/v1/payments', ['booking_id' => $tempBookingId]))->getStatusCode() === 401, 'Unauthenticated POST /payments returns 401');
    $assert($unauthRouter->dispatch($jsonReq('PUT', '/api/v1/payments/PAY-2026-0001', ['notes' => 'x']))->getStatusCode() === 401, 'Unauthenticated PUT /payments/{id} returns 401');
    $assert($unauthRouter->dispatch($jsonReq('DELETE', '/api/v1/payments/PAY-2026-0001'))->getStatusCode() === 401, 'Unauthenticated DELETE /payments/{id} returns 401');

    // -----------------------------------------------------------------------
    // 2, 3, 4. RBAC (Admin OK, Manager OK, Tour Guide 403)
    // -----------------------------------------------------------------------
    [$adminRouter] = $buildEnv();
    $assert($login($adminRouter, 'admin@group5tours.example') === 200, 'Admin login succeeds');
    $adminList = $adminRouter->dispatch($jsonReq('GET', '/api/v1/payments'));
    $assert(
        $adminList->getStatusCode() === 200
            && ($adminList->getPayload()['data']['pagination']['total'] ?? 0) === $initialPaymentCount
            && !$containsPasswordHash($adminList->getPayload()),
        'Admin can list payments without exposing password hashes'
    );

    [$mgrRouter] = $buildEnv();
    $assert($login($mgrRouter, 'manager@group5tours.example') === 200, 'Manager login succeeds');
    $assert($mgrRouter->dispatch($jsonReq('GET', '/api/v1/payments'))->getStatusCode() === 200, 'Manager can list payments');

    [$guideRouter] = $buildEnv();
    $assert($login($guideRouter, 'kedir.mohammed@group5tours.example') === 200, 'Tour Guide login succeeds');
    $assert($guideRouter->dispatch($jsonReq('GET', '/api/v1/payments', [], [], ['X-User-Role' => 'Admin']))->getStatusCode() === 403, 'Tour Guide GET /payments returns 403');
    $assert($guideRouter->dispatch($jsonReq('GET', '/api/v1/payments/PAY-2026-0001'))->getStatusCode() === 403, 'Tour Guide GET /payments/{id} returns 403');
    $assert($guideRouter->dispatch($jsonReq('POST', '/api/v1/payments', ['booking_id' => $tempBookingId, 'role' => 'Admin']))->getStatusCode() === 403, 'Tour Guide POST /payments returns 403');
    $assert($guideRouter->dispatch($jsonReq('PUT', '/api/v1/payments/PAY-2026-0001', ['notes' => 'nope']))->getStatusCode() === 403, 'Tour Guide PUT /payments/{id} returns 403');
    $assert($guideRouter->dispatch($jsonReq('DELETE', '/api/v1/payments/PAY-2026-0001'))->getStatusCode() === 403, 'Tour Guide DELETE /payments/{id} returns 403');

    // -----------------------------------------------------------------------
    // 5–12. Validation & creation (missing booking, bad/zero/neg amount, bad method, dup ref, overpayment)
    // -----------------------------------------------------------------------
    $assert($adminRouter->dispatch($jsonReq('POST', '/api/v1/payments', [
        'booking_id' => 'BK-MISSING-999',
        'amount' => '100.00',
        'payment_method' => 'Card',
    ]))->getStatusCode() === 422, 'Missing booking rejected with 422');

    $assert($adminRouter->dispatch($jsonReq('POST', '/api/v1/payments', [
        'booking_id' => $tempBookingId,
        'amount' => 'abc',
        'payment_method' => 'Card',
    ]))->getStatusCode() === 422, 'Invalid non-numeric amount rejected with 422');

    $assert($adminRouter->dispatch($jsonReq('POST', '/api/v1/payments', [
        'booking_id' => $tempBookingId,
        'amount' => '10.123',
        'payment_method' => 'Card',
    ]))->getStatusCode() === 422, 'Amount with >2 decimal places rejected with 422');

    $assert($adminRouter->dispatch($jsonReq('POST', '/api/v1/payments', [
        'booking_id' => $tempBookingId,
        'amount' => 0,
        'payment_method' => 'Card',
    ]))->getStatusCode() === 422, 'Zero amount rejected with 422');

    $assert($adminRouter->dispatch($jsonReq('POST', '/api/v1/payments', [
        'booking_id' => $tempBookingId,
        'amount' => -25,
        'payment_method' => 'Card',
    ]))->getStatusCode() === 422, 'Negative amount rejected with 422');

    $assert($adminRouter->dispatch($jsonReq('POST', '/api/v1/payments', [
        'booking_id' => $tempBookingId,
        'amount' => '100.00',
        'payment_method' => 'Crypto',
    ]))->getStatusCode() === 422, 'Invalid payment method rejected with 422');

    // -----------------------------------------------------------------------
    // 13–15. Partial payment, multiple payments, full payment, decimal precision, overpayment
    // -----------------------------------------------------------------------
    $pay1Res = $mgrRouter->dispatch($jsonReq('POST', '/api/v1/payments', [
        'id' => 'PAY-M18-1',
        'booking_id' => $tempBookingId,
        'transaction_reference' => 'TXN-M18-UNIQUE-1',
        'amount' => '350.25',
        'payment_method' => 'Bank Transfer',
        'recorded_by_user_id' => 'usr-admin-01', // Spoofed recorder must be ignored -> Manager ID used
    ]));
    $pay1 = $pay1Res->getPayload()['data']['payment'] ?? [];
    $assert(
        $pay1Res->getStatusCode() === 201
            && ($pay1['recorded_by_user_id'] ?? '') === 'usr-manager-01'
            && ($pay1['booking_financial_summary']['booking_payment_status'] ?? '') === 'Partially Paid'
            && (float) ($pay1['booking_financial_summary']['outstanding_balance'] ?? 0) === 649.75,
        'Partial payment ($350.25) sets Partially Paid, outstanding=$649.75, and records session user'
    );

    $dupRefRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/payments', [
        'id' => 'PAY-M18-DUP',
        'booking_id' => $tempBookingId,
        'transaction_reference' => 'TXN-M18-UNIQUE-1',
        'amount' => '50.00',
        'payment_method' => 'Cash',
    ]));
    $assert($dupRefRes->getStatusCode() === 409, 'Duplicate transaction_reference rejected with 409');

    $overpayRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/payments', [
        'id' => 'PAY-M18-OVER',
        'booking_id' => $tempBookingId,
        'amount' => '649.76', // 1 cent over remaining $649.75!
        'payment_method' => 'Card',
    ]));
    $assert($overpayRes->getStatusCode() === 409, 'Overpayment by 1 cent ($649.76 vs $649.75) rejected with 409');

    $pay2Res = $adminRouter->dispatch($jsonReq('POST', '/api/v1/payments', [
        'id' => 'PAY-M18-2',
        'booking_id' => $tempBookingId,
        'amount' => '649.75',
        'payment_method' => 'Mobile Money',
    ]));
    $pay2Sum = $pay2Res->getPayload()['data']['payment']['booking_financial_summary'] ?? [];
    $assert(
        $pay2Res->getStatusCode() === 201
            && ($pay2Sum['booking_payment_status'] ?? '') === 'Paid'
            && (float) ($pay2Sum['net_collected'] ?? 0) === 1000.00
            && (float) ($pay2Sum['outstanding_balance'] ?? -1) === 0.00,
        'Second payment ($649.75) settles booking to Paid with $0.00 outstanding'
    );

    // Extra payment on already-paid booking rejected with 409
    $extraPayRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/payments', [
        'booking_id' => $tempBookingId,
        'amount' => '1.00',
        'payment_method' => 'Cash',
    ]));
    $assert($extraPayRes->getStatusCode() === 409, 'Payment on already-Paid booking rejected with 409');

    // Cross-controller consistency with BookingController GET /api/v1/bookings/{id}
    $bkDetail = $adminRouter->dispatch($jsonReq('GET', "/api/v1/bookings/{$tempBookingId}"))->getPayload()['data']['booking'] ?? [];
    $assert(
        ($bkDetail['payment_status'] ?? '') === 'Paid'
            && (float) ($bkDetail['payment_summary']['net_collected'] ?? 0) === 1000.00
            && (float) ($bkDetail['payment_summary']['outstanding_balance'] ?? -1) === 0.00,
        'BookingController summary matches PaymentController ledger identically'
    );

    // -----------------------------------------------------------------------
    // 16–19. Payment detail, pagination, filtering, missing 404
    // -----------------------------------------------------------------------
    $detRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/payments/PAY-M18-1'));
    $assert($detRes->getStatusCode() === 200 && ($detRes->getPayload()['data']['payment']['booking_id'] ?? '') === $tempBookingId, 'GET payment detail returns 200 with booking summary');
    $assert($adminRouter->dispatch($jsonReq('GET', '/api/v1/payments/PAY-MISSING-999'))->getStatusCode() === 404, 'GET missing payment returns 404');

    $pageRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/payments', [], ['page' => '1', 'per_page' => '3']));
    $assert($pageRes->getStatusCode() === 200 && count($pageRes->getPayload()['data']['items'] ?? []) === 3, 'Pagination returns 3 payments on page 1');

    $filterRes = $adminRouter->dispatch($jsonReq('GET', '/api/v1/payments', [], ['payment_type' => 'Refund']));
    $assert(count($filterRes->getPayload()['data']['items'] ?? []) === 1, 'Filter by payment_type=Refund returns seeded refund row');

    // -----------------------------------------------------------------------
    // 20–22. Immutability protection (PUT / DELETE 409) & notes annotation
    // -----------------------------------------------------------------------
    $immAmtRes = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/payments/PAY-M18-1', ['amount' => '100.00']));
    $assert($immAmtRes->getStatusCode() === 409, 'PUT altering completed payment amount blocked with 409');

    $immBkRes = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/payments/PAY-M18-1', ['booking_id' => $tempBookingRefundId]));
    $assert($immBkRes->getStatusCode() === 409, 'PUT altering payment booking_id blocked with 409');

    $immStatusRes = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/payments/PAY-M18-1', ['payment_status' => 'Voided']));
    $assert($immStatusRes->getStatusCode() === 409, 'PUT altering Completed payment_status blocked with 409');

    $notesRes = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/payments/PAY-M18-1', ['notes' => 'Verified bank receipt #123.']));
    $assert($notesRes->getStatusCode() === 200 && ($notesRes->getPayload()['data']['payment']['notes'] ?? '') === 'Verified bank receipt #123.', 'PUT allows updating non-financial notes annotation');

    $delRes = $adminRouter->dispatch($jsonReq('DELETE', '/api/v1/payments/PAY-M18-1'));
    $assert($delRes->getStatusCode() === 409, 'DELETE payment record blocked with 409 (immutable ledger)');

    $stillThere = (int) $pdo->query("SELECT COUNT(*) FROM booking_payments WHERE id = 'PAY-M18-1'")->fetchColumn();
    $assert($stillThere === 1, 'Payment record remains preserved after rejected DELETE');

    // Pending payment can be voided via PUT without affecting collected totals
    $pendRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/payments', [
        'id' => 'PAY-M18-PEND',
        'booking_id' => $tempBookingRefundId,
        'amount' => '500.00',
        'payment_method' => 'Bank Transfer',
        'payment_status' => 'Pending',
    ]));
    $assert(
        $pendRes->getStatusCode() === 201
            && ($pendRes->getPayload()['data']['payment']['booking_financial_summary']['booking_payment_status'] ?? '') === 'Unpaid',
        'Pending payment does not mark booking Paid before settlement'
    );
    $voidRes = $adminRouter->dispatch($jsonReq('PUT', '/api/v1/payments/PAY-M18-PEND', ['payment_status' => 'Voided']));
    $assert($voidRes->getStatusCode() === 200 && ($voidRes->getPayload()['data']['payment']['payment_status'] ?? '') === 'Voided', 'Pending payment can be marked Voided cleanly');

    // -----------------------------------------------------------------------
    // 23–25. Refunds (separate Refund row, cap check, Refunded status sync)
    // -----------------------------------------------------------------------
    $refP = $adminRouter->dispatch($jsonReq('POST', '/api/v1/payments', [
        'id' => 'PAY-M18-REF-P',
        'booking_id' => $tempBookingRefundId,
        'amount' => '500.00',
        'payment_method' => 'Card',
    ]));
    $assert($refP->getStatusCode() === 201 && ($refP->getPayload()['data']['payment']['booking_financial_summary']['booking_payment_status'] ?? '') === 'Paid', 'Initial $500 payment marks refund test booking Paid');

    $overRefundRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/payments', [
        'booking_id' => $tempBookingRefundId,
        'payment_type' => 'Refund',
        'amount' => '500.01',
        'payment_method' => 'Card',
    ]));
    $assert($overRefundRes->getStatusCode() === 409, 'Refund exceeding refundable balance rejected with 409');

    $refRes = $adminRouter->dispatch($jsonReq('POST', '/api/v1/payments', [
        'id' => 'PAY-M18-REF-R',
        'booking_id' => $tempBookingRefundId,
        'payment_type' => 'Refund',
        'amount' => '500.00',
        'payment_method' => 'Card',
        'notes' => 'Full refund test.',
    ]));
    $refSum = $refRes->getPayload()['data']['payment']['booking_financial_summary'] ?? [];
    $assert(
        $refRes->getStatusCode() === 201
            && ($refSum['booking_payment_status'] ?? '') === 'Refunded'
            && (float) ($refSum['net_collected'] ?? -1) === 0.00
            && (int) ($refSum['payments_count'] ?? 0) === 3, // Voided Pending + Payment + Refund
        'Separate Refund row preserves original payment and transitions booking to Refunded ($0 net)'
    );

    // -----------------------------------------------------------------------
    // 26–29. SQL injection & invalid sort protection
    // -----------------------------------------------------------------------
    $sqliSearch = $adminRouter->dispatch($jsonReq('GET', '/api/v1/payments', [], ['search' => "' OR '1'='1' --"]));
    $assert($sqliSearch->getStatusCode() === 200 && count($sqliSearch->getPayload()['data']['items'] ?? []) === 0, 'SQL injection in payment search returns 0 rows safely');

    $badSort = $adminRouter->dispatch($jsonReq('GET', '/api/v1/payments', [], ['sort' => 'amount; DROP TABLE booking_payments;--']));
    $assert($badSort->getStatusCode() === 422, 'Non-whitelisted sort column rejected with 422');
} finally {
    $cleanup();
}

// ---------------------------------------------------------------------------
// 30–31. Verify seeded payments and bookings remain intact
// ---------------------------------------------------------------------------
$finalPaymentCount = (int) $pdo->query('SELECT COUNT(*) FROM booking_payments')->fetchColumn();
$finalBookingCount = (int) $pdo->query('SELECT COUNT(*) FROM bookings')->fetchColumn();
$assert(
    $finalPaymentCount === $initialPaymentCount && $finalBookingCount === $initialBookingCount,
    "Original seeded payment and booking counts preserved ({$finalPaymentCount}, {$finalBookingCount})"
);

echo "\nPayment API Test Summary: {$passed} passed, {$failed} failed\n";
exit($failed === 0 ? 0 : 1);
