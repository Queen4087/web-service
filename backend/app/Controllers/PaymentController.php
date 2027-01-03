<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Database;
use App\Core\Request;
use App\Core\Response;
use App\Core\Validator;
use DateTimeImmutable;
use PDO;
use PDOException;

/**
 * Payments Management REST API Controller (Milestone 18).
 * Treats `booking_payments` as an immutable financial ledger:
 * - Integer-cent arithmetic (zero floating-point comparison drift)
 * - Row-locked booking balance & refund checks inside PDO transactions
 * - Authoritative `bookings.payment_status` synchronization
 * - Refunds stored as separate `payment_type = 'Refund'` ledger rows
 * - Physical DELETE blocked (HTTP 409) to preserve financial audit history
 */
final class PaymentController
{
    private const DEFAULT_PAGE = 1;
    private const DEFAULT_PER_PAGE = 10;
    private const MAX_PER_PAGE = 100;

    private const MAX_AMOUNT_CENTS = 9999999999; // 99,999,999.99

    private const VALID_PAYMENT_TYPES = ['Payment', 'Refund'];
    private const VALID_PAYMENT_METHODS = ['Cash', 'Bank Transfer', 'Mobile Money', 'Card', 'Other'];
    private const VALID_PAYMENT_STATUSES = ['Pending', 'Completed', 'Failed', 'Voided'];
    private const VALID_CREATE_STATUSES = ['Pending', 'Completed'];

    /** @var array<string, string> Explicit whitelist of sortable columns */
    private const SORT_COLUMNS = [
        'id' => 'bp.id',
        'transaction_reference' => 'bp.transaction_reference',
        'booking_id' => 'bp.booking_id',
        'amount' => 'bp.amount',
        'payment_type' => 'bp.payment_type',
        'payment_method' => 'bp.payment_method',
        'payment_status' => 'bp.payment_status',
        'paid_at' => 'bp.paid_at',
        'created_at' => 'bp.created_at',
    ];

    /** Fields that can never be altered once a ledger record is inserted */
    private const IMMUTABLE_FIELDS = [
        'id',
        'booking_id',
        'transaction_reference',
        'amount',
        'payment_type',
        'payment_method',
        'paid_at',
        'recorded_by_user_id',
    ];

    private Database $database;
    private Validator $validator;

    public function __construct(Database $database, ?Validator $validator = null)
    {
        $this->database = $database;
        $this->validator = $validator ?? new Validator();
    }

    /**
     * GET /api/v1/payments
     * Single-query paginated financial ledger (no N+1).
     */
    public function index(Request $request): Response
    {
        $pageParam = $request->getQueryParam('page');
        $perPageParam = $request->getQueryParam('per_page');
        $searchParam = trim((string) ($request->getQueryParam('search', '') ?? ''));
        $bookingParam = trim((string) ($request->getQueryParam('booking_id', '') ?? ''));
        $methodParam = trim((string) ($request->getQueryParam('payment_method', '') ?? ''));
        $typeParam = trim((string) ($request->getQueryParam('payment_type', '') ?? ''));
        $statusParam = trim((string) ($request->getQueryParam('payment_status', '') ?? ''));
        $dateFromParam = trim((string) ($request->getQueryParam('date_from', '') ?? ''));
        $dateToParam = trim((string) ($request->getQueryParam('date_to', '') ?? ''));
        $sortParam = strtolower(trim((string) ($request->getQueryParam('sort', 'paid_at') ?? 'paid_at')));
        $orderParam = strtolower(trim((string) ($request->getQueryParam('order', 'desc') ?? 'desc')));

        $errors = [];

        $page = self::DEFAULT_PAGE;
        if ($pageParam !== null && $pageParam !== '') {
            if (!$this->isPositiveIntString($pageParam)) {
                $errors['page'] = ['The page parameter must be an integer greater than or equal to 1.'];
            } else {
                $page = (int) $pageParam;
            }
        }

        $perPage = self::DEFAULT_PER_PAGE;
        if ($perPageParam !== null && $perPageParam !== '') {
            if (!$this->isPositiveIntString($perPageParam)) {
                $errors['per_page'] = ['The per_page parameter must be an integer greater than or equal to 1.'];
            } else {
                $perPage = min(self::MAX_PER_PAGE, (int) $perPageParam);
            }
        }

        if ($methodParam !== '' && !in_array($methodParam, self::VALID_PAYMENT_METHODS, true)) {
            $errors['payment_method'] = ['Invalid payment_method filter.'];
        }

        if ($typeParam !== '' && !in_array($typeParam, self::VALID_PAYMENT_TYPES, true)) {
            $errors['payment_type'] = ['Invalid payment_type filter. Allowed values: Payment, Refund.'];
        }

        if ($statusParam !== '' && !in_array($statusParam, self::VALID_PAYMENT_STATUSES, true)) {
            $errors['payment_status'] = ['Invalid payment_status filter.'];
        }

        if ($dateFromParam !== '' && !$this->isValidIsoDate($dateFromParam)) {
            $errors['date_from'] = ['The date_from filter must be a valid YYYY-MM-DD date.'];
        }

        if ($dateToParam !== '' && !$this->isValidIsoDate($dateToParam)) {
            $errors['date_to'] = ['The date_to filter must be a valid YYYY-MM-DD date.'];
        }

        if ($dateFromParam !== '' && $dateToParam !== '' && !isset($errors['date_from']) && !isset($errors['date_to']) && $dateFromParam > $dateToParam) {
            $errors['date_from'][] = 'The date_from filter cannot be later than date_to.';
        }

        if ($sortParam === '' || !array_key_exists($sortParam, self::SORT_COLUMNS)) {
            $errors['sort'] = ['Invalid sort column. Allowed values: ' . implode(', ', array_keys(self::SORT_COLUMNS)) . '.'];
        }

        if (!in_array($orderParam, ['asc', 'desc'], true)) {
            $errors['order'] = ['Invalid sort order. Allowed values: asc, desc.'];
        }

        if ($errors !== []) {
            return Response::error('Invalid query parameters.', 422, ['errors' => $errors]);
        }

        $whereClauses = [];
        $params = [];

        if ($searchParam !== '') {
            $escaped = addcslashes($searchParam, '\\%_');
            $likeValue = '%' . $escaped . '%';
            $whereClauses[] = "(bp.id LIKE :search_id ESCAPE '\\\\' OR bp.transaction_reference LIKE :search_ref ESCAPE '\\\\' OR bp.booking_id LIKE :search_booking ESCAPE '\\\\' OR b.customer_name LIKE :search_name ESCAPE '\\\\')";
            $params[':search_id'] = ['value' => $likeValue, 'type' => PDO::PARAM_STR];
            $params[':search_ref'] = ['value' => $likeValue, 'type' => PDO::PARAM_STR];
            $params[':search_booking'] = ['value' => $likeValue, 'type' => PDO::PARAM_STR];
            $params[':search_name'] = ['value' => $likeValue, 'type' => PDO::PARAM_STR];
        }

        if ($bookingParam !== '') {
            $whereClauses[] = 'bp.booking_id = :booking_id';
            $params[':booking_id'] = ['value' => $bookingParam, 'type' => PDO::PARAM_STR];
        }

        if ($methodParam !== '') {
            $whereClauses[] = 'bp.payment_method = :payment_method';
            $params[':payment_method'] = ['value' => $methodParam, 'type' => PDO::PARAM_STR];
        }

        if ($typeParam !== '') {
            $whereClauses[] = 'bp.payment_type = :payment_type';
            $params[':payment_type'] = ['value' => $typeParam, 'type' => PDO::PARAM_STR];
        }

        if ($statusParam !== '') {
            $whereClauses[] = 'bp.payment_status = :payment_status';
            $params[':payment_status'] = ['value' => $statusParam, 'type' => PDO::PARAM_STR];
        }

        if ($dateFromParam !== '') {
            $whereClauses[] = 'bp.paid_at >= :date_from';
            $params[':date_from'] = ['value' => $dateFromParam . ' 00:00:00', 'type' => PDO::PARAM_STR];
        }

        if ($dateToParam !== '') {
            $whereClauses[] = 'bp.paid_at <= :date_to';
            $params[':date_to'] = ['value' => $dateToParam . ' 23:59:59', 'type' => PDO::PARAM_STR];
        }

        $whereSql = $whereClauses !== [] ? (' WHERE ' . implode(' AND ', $whereClauses)) : '';
        $sortColumn = self::SORT_COLUMNS[$sortParam];
        $sortDirection = strtoupper($orderParam) === 'DESC' ? 'DESC' : 'ASC';
        $offset = ($page - 1) * $perPage;

        $pdo = $this->database->getConnection();

        $countSql = 'SELECT COUNT(*)
                     FROM booking_payments bp
                     INNER JOIN bookings b ON b.id = bp.booking_id' . $whereSql;
        $countStmt = $pdo->prepare($countSql);
        foreach ($params as $key => $spec) {
            $countStmt->bindValue($key, $spec['value'], $spec['type']);
        }
        $countStmt->execute();
        $total = (int) $countStmt->fetchColumn();

        $sql = 'SELECT bp.id, bp.booking_id, bp.transaction_reference, bp.amount,
                       bp.payment_type, bp.payment_method, bp.payment_status,
                       bp.paid_at, bp.recorded_by_user_id, bp.notes,
                       bp.created_at, bp.updated_at,
                       b.customer_name, b.customer_email, b.total_amount AS booking_total_amount,
                       b.booking_status, b.payment_status AS booking_payment_status,
                       u.full_name AS recorder_name, u.email AS recorder_email, u.role AS recorder_role
                FROM booking_payments bp
                INNER JOIN bookings b ON b.id = bp.booking_id
                LEFT JOIN users u ON u.id = bp.recorded_by_user_id'
            . $whereSql
            . " ORDER BY {$sortColumn} {$sortDirection}, bp.id DESC"
            . ' LIMIT :limit OFFSET :offset';

        $stmt = $pdo->prepare($sql);
        foreach ($params as $key => $spec) {
            $stmt->bindValue($key, $spec['value'], $spec['type']);
        }
        $stmt->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
        $stmt->execute();

        $items = array_map([$this, 'formatPayment'], $stmt->fetchAll());
        $totalPages = $total > 0 ? (int) ceil($total / $perPage) : 0;

        return Response::success('Payments retrieved successfully.', [
            'items' => $items,
            'pagination' => [
                'page' => $page,
                'per_page' => $perPage,
                'total' => $total,
                'total_pages' => $totalPages,
                'has_next' => $page < $totalPages,
                'has_prev' => $page > 1 && $totalPages > 0,
            ],
            'filters' => [
                'search' => $searchParam !== '' ? $searchParam : null,
                'booking_id' => $bookingParam !== '' ? $bookingParam : null,
                'payment_method' => $methodParam !== '' ? $methodParam : null,
                'payment_type' => $typeParam !== '' ? $typeParam : null,
                'payment_status' => $statusParam !== '' ? $statusParam : null,
                'date_from' => $dateFromParam !== '' ? $dateFromParam : null,
                'date_to' => $dateToParam !== '' ? $dateToParam : null,
                'sort' => $sortParam,
                'order' => $orderParam,
            ],
        ]);
    }

    /**
     * GET /api/v1/payments/{id}
     * Returns payment record plus full booking financial summary.
     */
    public function show(Request $request): Response
    {
        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid payment ID.', 400);
        }

        $pdo = $this->database->getConnection();
        $payment = $this->findPaymentById($pdo, $id);
        if ($payment === null) {
            return Response::error('Payment record not found.', 404);
        }

        $payment['booking_financial_summary'] = $this->fetchBookingFinancialSummary($pdo, $payment['booking_id']);

        return Response::success('Payment retrieved successfully.', [
            'payment' => $payment,
        ]);
    }

    /**
     * POST /api/v1/payments
     * Records a Payment or separate Refund transaction atomically inside a
     * booking-locked PDO transaction and synchronizes `bookings.payment_status`.
     */
    public function store(Request $request): Response
    {
        $user = $request->getUser();
        $recordedByUserId = is_array($user) && isset($user['id']) ? (string) $user['id'] : null;

        $body = $request->getBody();
        $normalized = $this->normalizeCreatePayload($body);
        $errors = $this->validateCreateFields($normalized);

        $amountCents = $this->parseAmountToCents($body['amount'] ?? null);
        if ($amountCents === null) {
            $errors['amount'] = ['The amount field must be a positive decimal number with at most 2 decimal places.'];
        } elseif ($amountCents <= 0 || $amountCents > self::MAX_AMOUNT_CENTS) {
            $errors['amount'] = ['The amount field must be greater than 0.00 and not exceed 99999999.99.'];
        }

        if ($errors !== []) {
            return Response::error('Validation failed.', 422, ['errors' => $errors]);
        }

        $pdo = $this->database->getConnection();
        $pdo->beginTransaction();

        try {
            $bkStmt = $pdo->prepare(
                'SELECT id, total_amount, booking_status, payment_status FROM bookings WHERE id = :id FOR UPDATE'
            );
            $bkStmt->execute([':id' => (string) $normalized['booking_id']]);
            $booking = $bkStmt->fetch();

            if (!is_array($booking)) {
                $pdo->rollBack();
                return Response::error('Referenced booking does not exist.', 422);
            }

            $bookingId = (string) $booking['id'];
            $bookingStatus = (string) $booking['booking_status'];
            $bookingTotalCents = $this->decimalStringToCents((string) $booking['total_amount']);

            $ledger = $this->fetchLedgerTotalsCents($pdo, $bookingId);
            $netCollectedCents = $ledger['total_paid_cents'] - $ledger['total_refunded_cents'];
            $outstandingCents = $bookingStatus === 'Cancelled'
                ? 0
                : max(0, $bookingTotalCents - $netCollectedCents);
            $refundableCents = max(0, $netCollectedCents);

            $paymentType = (string) $normalized['payment_type'];
            $paymentStatus = (string) $normalized['payment_status'];

            // Enforce balance caps against authoritative ledger totals.
            if ($paymentType === 'Payment') {
                if ($bookingStatus === 'Cancelled') {
                    $pdo->rollBack();
                    return Response::error('Cannot record a new payment on a Cancelled booking.', 409);
                }

                if ($outstandingCents <= 0) {
                    $pdo->rollBack();
                    return Response::error('This booking is already fully paid.', 409, [
                        'outstanding_balance' => 0.00,
                    ]);
                }

                if ($amountCents > $outstandingCents) {
                    $pdo->rollBack();
                    return Response::error(
                        sprintf(
                            'Payment amount (%s) exceeds outstanding balance (%s).',
                            $this->formatCents($amountCents),
                            $this->formatCents($outstandingCents)
                        ),
                        409,
                        ['outstanding_balance' => $this->centsToFloat($outstandingCents)]
                    );
                }
            } else {
                // Refund
                if ($refundableCents <= 0) {
                    $pdo->rollBack();
                    return Response::error('No refundable balance is available for this booking.', 409, [
                        'refundable_balance' => 0.00,
                    ]);
                }

                if ($amountCents > $refundableCents) {
                    $pdo->rollBack();
                    return Response::error(
                        sprintf(
                            'Refund amount (%s) exceeds refundable balance (%s).',
                            $this->formatCents($amountCents),
                            $this->formatCents($refundableCents)
                        ),
                        409,
                        ['refundable_balance' => $this->centsToFloat($refundableCents)]
                    );
                }
            }

            $id = $normalized['id'] ?? $this->generateUniqueId($pdo);
            $txnRef = $normalized['transaction_reference'] ?? $this->generateUniqueTransactionReference($pdo, $paymentType);

            $insStmt = $pdo->prepare(
                'INSERT INTO booking_payments
                    (id, booking_id, transaction_reference, amount, payment_type,
                     payment_method, payment_status, paid_at, recorded_by_user_id, notes)
                 VALUES
                    (:id, :booking_id, :transaction_reference, :amount, :payment_type,
                     :payment_method, :payment_status, :paid_at, :recorded_by_user_id, :notes)'
            );
            $insStmt->execute([
                ':id' => $id,
                ':booking_id' => $bookingId,
                ':transaction_reference' => $txnRef,
                ':amount' => $this->formatCents($amountCents),
                ':payment_type' => $paymentType,
                ':payment_method' => $normalized['payment_method'],
                ':payment_status' => $paymentStatus,
                ':paid_at' => $normalized['paid_at'],
                ':recorded_by_user_id' => $recordedByUserId,
                ':notes' => $normalized['notes'],
            ]);

            $this->syncBookingPaymentStatus($pdo, $bookingId, $bookingTotalCents);
            $pdo->commit();
        } catch (PDOException $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }

            if ($this->isDuplicateConstraintError($e)) {
                return Response::error('A payment with this ID or transaction_reference already exists.', 409);
            }
            if ($this->isForeignKeyConstraintError($e)) {
                return Response::error('Referenced booking or user account does not exist.', 422);
            }
            throw $e;
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        $created = $this->findPaymentById($pdo, $id);
        if ($created !== null) {
            $created['booking_financial_summary'] = $this->fetchBookingFinancialSummary($pdo, $created['booking_id']);
        }

        return Response::success(
            $paymentType === 'Refund' ? 'Refund recorded successfully.' : 'Payment recorded successfully.',
            ['payment' => $created],
            201
        );
    }

    /**
     * PUT /api/v1/payments/{id}
     * Enforces ledger immutability: rejects changes to booking, reference, amount,
     * type, method, timestamp, recorder, or settled (`Completed`) transactions (409).
     * Allows updating `notes` or settling/voiding a `Pending` transaction.
     */
    public function update(Request $request): Response
    {
        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid payment ID.', 400);
        }

        $body = $request->getBody();
        if ($body === []) {
            return Response::error('At least one updatable field is required.', 422);
        }

        $pdo = $this->database->getConnection();
        $pdo->beginTransaction();

        try {
            $lockStmt = $pdo->prepare('SELECT * FROM booking_payments WHERE id = :id FOR UPDATE');
            $lockStmt->execute([':id' => $id]);
            $existing = $lockStmt->fetch();

            if (!is_array($existing)) {
                $pdo->rollBack();
                return Response::error('Payment record not found.', 404);
            }

            // Block any mutation of immutable financial attributes.
            foreach (self::IMMUTABLE_FIELDS as $immutableField) {
                if (!array_key_exists($immutableField, $body)) {
                    continue;
                }

                $incoming = $body[$immutableField];
                $current = $existing[$immutableField];

                if ($immutableField === 'amount') {
                    $incomingCents = $this->parseAmountToCents($incoming);
                    $currentCents = $this->decimalStringToCents((string) $current);
                    if ($incomingCents === $currentCents) {
                        continue;
                    }
                } elseif ((string) $incoming === (string) $current) {
                    continue;
                }

                $pdo->rollBack();
                return Response::error(
                    sprintf(
                        'Financial ledger transactions are immutable: "%s" cannot be modified. Record a separate Refund or Payment transaction instead.',
                        $immutableField
                    ),
                    409
                );
            }

            $oldStatus = (string) $existing['payment_status'];
            $newStatus = array_key_exists('payment_status', $body)
                ? $this->trimIfString($body['payment_status'])
                : $oldStatus;

            if (!is_string($newStatus) || !in_array($newStatus, self::VALID_PAYMENT_STATUSES, true)) {
                $pdo->rollBack();
                return Response::error('Validation failed.', 422, [
                    'errors' => ['payment_status' => ['Invalid payment_status value.']],
                ]);
            }

            if ($newStatus !== $oldStatus && $oldStatus !== 'Pending') {
                $pdo->rollBack();
                return Response::error(
                    sprintf(
                        'Cannot alter status of a %s financial transaction. Record a separate Refund or compensating transaction instead.',
                        $oldStatus
                    ),
                    409
                );
            }

            $newNotes = array_key_exists('notes', $body)
                ? $this->nullableTrimmedString($body['notes'])
                : ($existing['notes'] !== null ? (string) $existing['notes'] : null);

            if ($newNotes !== null && (!is_string($newNotes) || mb_strlen($newNotes, 'UTF-8') > 500)) {
                $pdo->rollBack();
                return Response::error('Validation failed.', 422, [
                    'errors' => ['notes' => ['The notes field must be a string of at most 500 characters.']],
                ]);
            }

            $bookingId = (string) $existing['booking_id'];
            $bkStmt = $pdo->prepare(
                'SELECT id, total_amount, booking_status FROM bookings WHERE id = :id FOR UPDATE'
            );
            $bkStmt->execute([':id' => $bookingId]);
            $booking = $bkStmt->fetch();
            $bookingTotalCents = is_array($booking) ? $this->decimalStringToCents((string) $booking['total_amount']) : 0;

            // If settling a Pending transaction to Completed, enforce balance limits!
            if ($oldStatus === 'Pending' && $newStatus === 'Completed' && is_array($booking)) {
                $ledger = $this->fetchLedgerTotalsCents($pdo, $bookingId);
                $netCollectedCents = $ledger['total_paid_cents'] - $ledger['total_refunded_cents'];
                $amountCents = $this->decimalStringToCents((string) $existing['amount']);
                $type = (string) $existing['payment_type'];

                if ($type === 'Payment') {
                    $outstandingCents = ((string) $booking['booking_status'] === 'Cancelled')
                        ? 0
                        : max(0, $bookingTotalCents - $netCollectedCents);
                    if ($amountCents > $outstandingCents) {
                        $pdo->rollBack();
                        return Response::error('Cannot settle pending payment: amount exceeds current outstanding balance.', 409);
                    }
                } else {
                    if ($amountCents > max(0, $netCollectedCents)) {
                        $pdo->rollBack();
                        return Response::error('Cannot settle pending refund: amount exceeds current refundable balance.', 409);
                    }
                }
            }

            $updStmt = $pdo->prepare(
                'UPDATE booking_payments SET payment_status = :status, notes = :notes WHERE id = :id'
            );
            $updStmt->execute([
                ':status' => $newStatus,
                ':notes' => $newNotes,
                ':id' => $id,
            ]);

            if ($newStatus !== $oldStatus && is_array($booking)) {
                $this->syncBookingPaymentStatus($pdo, $bookingId, $bookingTotalCents);
            }

            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        $updated = $this->findPaymentById($pdo, $id);
        if ($updated !== null) {
            $updated['booking_financial_summary'] = $this->fetchBookingFinancialSummary($pdo, $updated['booking_id']);
        }

        return Response::success('Payment record updated successfully.', [
            'payment' => $updated,
        ]);
    }

    /**
     * DELETE /api/v1/payments/{id}
     * Financial ledger records are immutable and must NEVER be physically deleted.
     */
    public function destroy(Request $request): Response
    {
        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid payment ID.', 400);
        }

        $pdo = $this->database->getConnection();
        $stmt = $pdo->prepare('SELECT id, payment_status FROM booking_payments WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();

        if (!is_array($row)) {
            return Response::error('Payment record not found.', 404);
        }

        return Response::error(
            'Financial ledger records are immutable and cannot be deleted. Record a separate Refund transaction (or void a Pending payment via PUT) to preserve audit history.',
            409,
            [
                'id' => (string) $row['id'],
                'payment_status' => (string) $row['payment_status'],
            ]
        );
    }

    /**
     * @return array{total_paid_cents: int, total_refunded_cents: int, payments_count: int}
     */
    private function fetchLedgerTotalsCents(PDO $pdo, string $bookingId): array
    {
        $stmt = $pdo->prepare(
            "SELECT
                COUNT(*) AS payments_count,
                COALESCE(SUM(CASE WHEN payment_type = 'Payment' AND payment_status = 'Completed' THEN amount ELSE 0 END), 0) AS total_paid,
                COALESCE(SUM(CASE WHEN payment_type = 'Refund' AND payment_status = 'Completed' THEN amount ELSE 0 END), 0) AS total_refunded
             FROM booking_payments
             WHERE booking_id = :booking_id"
        );
        $stmt->execute([':booking_id' => $bookingId]);
        $row = $stmt->fetch();

        return [
            'payments_count' => (int) ($row['payments_count'] ?? 0),
            'total_paid_cents' => $this->decimalStringToCents((string) ($row['total_paid'] ?? '0.00')),
            'total_refunded_cents' => $this->decimalStringToCents((string) ($row['total_refunded'] ?? '0.00')),
        ];
    }

    /**
     * Authoritative booking payment status synchronization using integer cents.
     */
    private function syncBookingPaymentStatus(PDO $pdo, string $bookingId, int $bookingTotalCents): string
    {
        $ledger = $this->fetchLedgerTotalsCents($pdo, $bookingId);
        $netCents = $ledger['total_paid_cents'] - $ledger['total_refunded_cents'];

        if ($netCents <= 0) {
            $newStatus = $ledger['total_refunded_cents'] > 0 ? 'Refunded' : 'Unpaid';
        } elseif ($netCents >= $bookingTotalCents) {
            $newStatus = 'Paid';
        } else {
            $newStatus = 'Partially Paid';
        }

        if ($newStatus === 'Paid') {
            $curStmt = $pdo->prepare('SELECT booking_status, ticket_number, ticket_issued_at FROM bookings WHERE id = :id LIMIT 1');
            $curStmt->execute([':id' => $bookingId]);
            $curRow = $curStmt->fetch();

            $shouldConfirm = is_array($curRow) && (string) $curRow['booking_status'] === 'Pending';
            $hasTicket = is_array($curRow) && $curRow['ticket_number'] !== null && (string) $curRow['ticket_number'] !== '';

            if (!$hasTicket && is_array($curRow) && (string) $curRow['booking_status'] !== 'Cancelled') {
                $ticketNumber = $this->generateUniqueTicketNumber($pdo);
                $ticketIssuedAt = date('Y-m-d H:i:s');
                $stmt = $pdo->prepare(
                    "UPDATE bookings
                     SET payment_status = :status,
                         booking_status = CASE WHEN booking_status = 'Pending' THEN 'Confirmed' ELSE booking_status END,
                         ticket_number = :ticket_number,
                         ticket_issued_at = :ticket_issued_at
                     WHERE id = :id"
                );
                $stmt->execute([
                    ':status' => $newStatus,
                    ':ticket_number' => $ticketNumber,
                    ':ticket_issued_at' => $ticketIssuedAt,
                    ':id' => $bookingId,
                ]);
                return $newStatus;
            }

            if ($shouldConfirm) {
                $stmt = $pdo->prepare(
                    "UPDATE bookings SET payment_status = :status, booking_status = 'Confirmed' WHERE id = :id"
                );
                $stmt->execute([':status' => $newStatus, ':id' => $bookingId]);
                return $newStatus;
            }
        }

        $stmt = $pdo->prepare('UPDATE bookings SET payment_status = :status WHERE id = :id');
        $stmt->execute([':status' => $newStatus, ':id' => $bookingId]);

        return $newStatus;
    }

    private function generateUniqueTicketNumber(PDO $pdo): string
    {
        $year = date('Y');
        $alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
        $maxIdx = strlen($alphabet) - 1;
        $checkStmt = $pdo->prepare('SELECT 1 FROM bookings WHERE ticket_number = :num LIMIT 1');

        for ($attempt = 0; $attempt < 15; $attempt++) {
            $suffix = '';
            for ($i = 0; $i < 6; $i++) {
                $suffix .= $alphabet[random_int(0, $maxIdx)];
            }
            $candidate = sprintf('TKT-%s-%s', $year, $suffix);
            $checkStmt->execute([':num' => $candidate]);
            if ($checkStmt->fetchColumn() === false) {
                return $candidate;
            }
        }

        return sprintf('TKT-%s-%s', $year, strtoupper(bin2hex(random_bytes(4))));
    }

    /**
     * @return array<string, mixed>
     */
    private function fetchBookingFinancialSummary(PDO $pdo, string $bookingId): array
    {
        $bkStmt = $pdo->prepare(
            'SELECT id, total_amount, booking_status, payment_status, ticket_number, ticket_issued_at FROM bookings WHERE id = :id LIMIT 1'
        );
        $bkStmt->execute([':id' => $bookingId]);
        $booking = $bkStmt->fetch();

        $totalCents = is_array($booking) ? $this->decimalStringToCents((string) $booking['total_amount']) : 0;
        $bookingStatus = is_array($booking) ? (string) $booking['booking_status'] : '';
        $ledger = $this->fetchLedgerTotalsCents($pdo, $bookingId);
        $netCents = $ledger['total_paid_cents'] - $ledger['total_refunded_cents'];
        $outstandingCents = $bookingStatus === 'Cancelled' ? 0 : max(0, $totalCents - $netCents);

        return [
            'booking_id' => $bookingId,
            'booking_total_amount' => $this->centsToFloat($totalCents),
            'booking_status' => $bookingStatus,
            'booking_payment_status' => is_array($booking) ? (string) $booking['payment_status'] : '',
            'ticket_number' => is_array($booking) && $booking['ticket_number'] !== null ? (string) $booking['ticket_number'] : null,
            'ticket_issued_at' => is_array($booking) && $booking['ticket_issued_at'] !== null ? (string) $booking['ticket_issued_at'] : null,
            'payments_count' => $ledger['payments_count'],
            'total_paid' => $this->centsToFloat($ledger['total_paid_cents']),
            'total_refunded' => $this->centsToFloat($ledger['total_refunded_cents']),
            'net_collected' => $this->centsToFloat($netCents),
            'outstanding_balance' => $this->centsToFloat($outstandingCents),
        ];
    }

    /**
     * @param array<string, mixed> $body
     * @return array<string, mixed>
     */
    private function normalizeCreatePayload(array $body): array
    {
        $rawId = array_key_exists('id', $body) && is_string($body['id']) ? trim($body['id']) : null;
        if ($rawId === '') {
            $rawId = null;
        }

        $rawTxnRef = array_key_exists('transaction_reference', $body) && is_string($body['transaction_reference'])
            ? trim($body['transaction_reference'])
            : null;
        if ($rawTxnRef === '') {
            $rawTxnRef = null;
        }

        $rawType = array_key_exists('payment_type', $body) ? $this->trimIfString($body['payment_type']) : 'Payment';
        $rawMethod = array_key_exists('payment_method', $body) ? $this->trimIfString($body['payment_method']) : 'Bank Transfer';
        $rawStatus = array_key_exists('payment_status', $body) ? $this->trimIfString($body['payment_status']) : 'Completed';
        $rawPaidAt = array_key_exists('paid_at', $body) ? $this->normalizeDateTimeInput($body['paid_at']) : date('Y-m-d H:i:s');

        return [
            'id' => $rawId,
            'booking_id' => $this->trimIfString($body['booking_id'] ?? null),
            'transaction_reference' => $rawTxnRef,
            'payment_type' => $rawType === '' ? 'Payment' : $rawType,
            'payment_method' => $rawMethod === '' ? 'Bank Transfer' : $rawMethod,
            'payment_status' => $rawStatus === '' ? 'Completed' : $rawStatus,
            'paid_at' => $rawPaidAt,
            'notes' => array_key_exists('notes', $body) ? $this->nullableTrimmedString($body['notes']) : null,
        ];
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, array<int, string>>
     */
    private function validateCreateFields(array $data): array
    {
        $rules = [
            'booking_id' => 'required|string|maxLength:64',
            'payment_type' => 'required|string',
            'payment_method' => 'required|string',
            'payment_status' => 'required|string',
            'notes' => 'string|maxLength:500',
        ];

        if ($data['id'] !== null) {
            $rules['id'] = 'string|minLength:2|maxLength:64';
        }
        if ($data['transaction_reference'] !== null) {
            $rules['transaction_reference'] = 'string|minLength:3|maxLength:100';
        }

        $this->validator->validate($data, $rules);
        $errors = $this->validator->errors();

        if ($data['id'] !== null && preg_match('/^[a-zA-Z0-9_-]+$/', (string) $data['id']) !== 1) {
            $errors['id'][] = 'The id field may only contain letters, numbers, hyphens, and underscores.';
        }

        if (!is_string($data['payment_type']) || !in_array($data['payment_type'], self::VALID_PAYMENT_TYPES, true)) {
            $errors['payment_type'][] = 'The payment_type field must be Payment or Refund.';
        }

        if (!is_string($data['payment_method']) || !in_array($data['payment_method'], self::VALID_PAYMENT_METHODS, true)) {
            $errors['payment_method'][] = 'The payment_method must be Cash, Bank Transfer, Mobile Money, Card, or Other.';
        }

        if (!is_string($data['payment_status']) || !in_array($data['payment_status'], self::VALID_CREATE_STATUSES, true)) {
            $errors['payment_status'][] = 'New payment records must use status Pending or Completed.';
        }

        if ($data['paid_at'] === null) {
            $errors['paid_at'][] = 'The paid_at field must be a valid date or datetime (YYYY-MM-DD or YYYY-MM-DD HH:MM:SS).';
        }

        return $errors;
    }

    /**
     * @return array<string, mixed>|null
     */
    private function findPaymentById(PDO $pdo, string $id): ?array
    {
        $stmt = $pdo->prepare(
            'SELECT bp.id, bp.booking_id, bp.transaction_reference, bp.amount,
                    bp.payment_type, bp.payment_method, bp.payment_status,
                    bp.paid_at, bp.recorded_by_user_id, bp.notes,
                    bp.created_at, bp.updated_at,
                    b.customer_name, b.customer_email, b.total_amount AS booking_total_amount,
                    b.booking_status, b.payment_status AS booking_payment_status,
                    u.full_name AS recorder_name, u.email AS recorder_email, u.role AS recorder_role
             FROM booking_payments bp
             INNER JOIN bookings b ON b.id = bp.booking_id
             LEFT JOIN users u ON u.id = bp.recorded_by_user_id
             WHERE bp.id = :id
             LIMIT 1'
        );
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();

        return is_array($row) ? $this->formatPayment($row) : null;
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function formatPayment(array $row): array
    {
        $recorder = null;
        if ($row['recorded_by_user_id'] !== null && $row['recorder_email'] !== null) {
            $recorder = [
                'id' => (string) $row['recorded_by_user_id'],
                'full_name' => (string) $row['recorder_name'],
                'email' => (string) $row['recorder_email'],
                'role' => (string) $row['recorder_role'],
            ];
        }

        return [
            'id' => (string) $row['id'],
            'booking_id' => (string) $row['booking_id'],
            'transaction_reference' => (string) $row['transaction_reference'],
            'amount' => $this->centsToFloat($this->decimalStringToCents((string) $row['amount'])),
            'payment_type' => (string) $row['payment_type'],
            'payment_method' => (string) $row['payment_method'],
            'payment_status' => (string) $row['payment_status'],
            'paid_at' => (string) $row['paid_at'],
            'recorded_by_user_id' => $row['recorded_by_user_id'] !== null ? (string) $row['recorded_by_user_id'] : null,
            'recorded_by' => $recorder,
            'notes' => $row['notes'] !== null ? (string) $row['notes'] : null,
            'booking' => [
                'id' => (string) $row['booking_id'],
                'customer_name' => (string) $row['customer_name'],
                'customer_email' => (string) $row['customer_email'],
                'total_amount' => $this->centsToFloat($this->decimalStringToCents((string) $row['booking_total_amount'])),
                'booking_status' => (string) $row['booking_status'],
                'payment_status' => (string) $row['booking_payment_status'],
            ],
            'created_at' => (string) $row['created_at'],
            'updated_at' => (string) $row['updated_at'],
        ];
    }

    /**
     * Parses a monetary input strictly into integer cents without floating-point drift.
     */
    private function parseAmountToCents(mixed $value): ?int
    {
        if (is_bool($value) || $value === null || is_array($value)) {
            return null;
        }

        $str = is_int($value) ? (string) $value : (is_float($value) ? number_format($value, 2, '.', '') : trim((string) $value));
        if (is_float($value) && !is_finite($value)) {
            return null;
        }

        if (preg_match('/^(\d+)(?:\.(\d{1,2}))?$/', $str, $m) !== 1) {
            return null;
        }

        $whole = (int) $m[1];
        $frac = isset($m[2]) ? str_pad($m[2], 2, '0', STR_PAD_RIGHT) : '00';
        return ($whole * 100) + (int) $frac;
    }

    private function decimalStringToCents(string $decimal): int
    {
        $trimmed = trim($decimal);
        $negative = str_starts_with($trimmed, '-');
        if ($negative) {
            $trimmed = substr($trimmed, 1);
        }

        if (preg_match('/^(\d+)(?:\.(\d+))?$/', $trimmed, $m) !== 1) {
            return 0;
        }

        $whole = (int) $m[1];
        $frac = isset($m[2]) ? substr(str_pad($m[2], 2, '0', STR_PAD_RIGHT), 0, 2) : '00';
        $cents = ($whole * 100) + (int) $frac;
        return $negative ? -$cents : $cents;
    }

    private function formatCents(int $cents): string
    {
        $sign = $cents < 0 ? '-' : '';
        $abs = abs($cents);
        return sprintf('%s%d.%02d', $sign, intdiv($abs, 100), $abs % 100);
    }

    private function centsToFloat(int $cents): float
    {
        return (float) $this->formatCents($cents);
    }

    private function normalizeDateTimeInput(mixed $value): ?string
    {
        if (!is_string($value)) {
            return null;
        }

        $trimmed = trim($value);
        if ($trimmed === '') {
            return date('Y-m-d H:i:s');
        }

        if ($this->isValidIsoDate($trimmed)) {
            return $trimmed . ' ' . date('H:i:s');
        }

        foreach (['Y-m-d H:i:s', 'Y-m-d\TH:i:s', 'Y-m-d\TH:i:s\Z'] as $fmt) {
            $dt = DateTimeImmutable::createFromFormat($fmt, $trimmed);
            if ($dt !== false && $dt->format($fmt) === $trimmed) {
                return $dt->format('Y-m-d H:i:s');
            }
        }

        return null;
    }

    private function generateUniqueId(PDO $pdo): string
    {
        $year = date('Y');
        $stmt = $pdo->prepare('SELECT id FROM booking_payments WHERE id LIKE :prefix FOR UPDATE');
        $stmt->execute([':prefix' => "PAY-{$year}-%"]);
        $maxNum = 0;

        foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $existingId) {
            if (preg_match('/(\d+)$/', (string) $existingId, $matches) === 1) {
                $maxNum = max($maxNum, (int) $matches[1]);
            }
        }

        $candidate = sprintf('PAY-%s-%04d', $year, $maxNum + 1);
        $checkStmt = $pdo->prepare('SELECT 1 FROM booking_payments WHERE id = :id LIMIT 1');
        $checkStmt->execute([':id' => $candidate]);
        if ($checkStmt->fetchColumn() === false) {
            return $candidate;
        }

        return sprintf('PAY-%s-%s', $year, strtoupper(bin2hex(random_bytes(3))));
    }

    private function generateUniqueTransactionReference(PDO $pdo, string $paymentType): string
    {
        $year = date('Y');
        $suffix = $paymentType === 'Refund' ? '-R' : '-P';
        return sprintf('TXN-%s-%s%s', $year, strtoupper(bin2hex(random_bytes(4))), $suffix);
    }

    private function isValidIsoDate(string $date): bool
    {
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) !== 1) {
            return false;
        }

        $dt = DateTimeImmutable::createFromFormat('Y-m-d', $date);
        return $dt !== false && $dt->format('Y-m-d') === $date;
    }

    private function isPositiveIntString(mixed $value): bool
    {
        if (is_int($value)) {
            return $value >= 1;
        }

        if (is_string($value)) {
            $trimmed = trim($value);
            return preg_match('/^\d+$/', $trimmed) === 1 && (int) $trimmed >= 1;
        }

        return false;
    }

    private function trimIfString(mixed $value): mixed
    {
        return is_string($value) ? trim($value) : $value;
    }

    private function nullableTrimmedString(mixed $value): mixed
    {
        if ($value === null) {
            return null;
        }

        if (!is_string($value)) {
            return $value;
        }

        $trimmed = trim($value);
        return $trimmed === '' ? null : $trimmed;
    }

    private function isDuplicateConstraintError(PDOException $e): bool
    {
        $sqlState = (string) $e->getCode();
        $driverCode = isset($e->errorInfo[1]) ? (int) $e->errorInfo[1] : 0;
        return $sqlState === '23000' && ($driverCode === 1062 || $driverCode === 0);
    }

    private function isForeignKeyConstraintError(PDOException $e): bool
    {
        $sqlState = (string) $e->getCode();
        $driverCode = isset($e->errorInfo[1]) ? (int) $e->errorInfo[1] : 0;
        return $sqlState === '23000' && in_array($driverCode, [1451, 1452], true);
    }
}
