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
 * Booking Management REST API Controller (Milestone 17).
 * Uses row-locked PDO transactions to prevent overbooking, keeps
 * `tour_schedules.booked_participants` strictly synchronized with non-cancelled
 * bookings, derives package pricing server-side, and protects payment history.
 */
final class BookingController
{
    private const DEFAULT_PAGE = 1;
    private const DEFAULT_PER_PAGE = 10;
    private const MAX_PER_PAGE = 100;

    private const VALID_BOOKING_STATUSES = ['Pending', 'Confirmed', 'Completed', 'Cancelled'];
    private const VALID_CREATE_STATUSES = ['Pending', 'Confirmed'];
    private const VALID_PAYMENT_STATUSES = ['Unpaid', 'Partially Paid', 'Paid', 'Refunded'];
    private const INELIGIBLE_SCHEDULE_STATUSES = ['Cancelled', 'Completed'];

    /** @var array<string, string> Explicit whitelist of sortable columns */
    private const SORT_COLUMNS = [
        'id' => 'b.id',
        'booking_date' => 'b.booking_date',
        'customer_name' => 'b.customer_name',
        'participants' => 'b.participants',
        'total_amount' => 'b.total_amount',
        'booking_status' => 'b.booking_status',
        'payment_status' => 'b.payment_status',
        'departure_date' => 's.departure_date',
        'created_at' => 'b.created_at',
        'updated_at' => 'b.updated_at',
    ];

    private Database $database;
    private Validator $validator;

    public function __construct(Database $database, ?Validator $validator = null)
    {
        $this->database = $database;
        $this->validator = $validator ?? new Validator();
    }

    /**
     * GET /api/v1/bookings
     * Single-query paginated list (no N+1) with search, filters, and whitelisted sort.
     */
    public function index(Request $request): Response
    {
        $pageParam = $request->getQueryParam('page');
        $perPageParam = $request->getQueryParam('per_page');
        $searchParam = trim((string) ($request->getQueryParam('search', '') ?? ''));
        $scheduleParam = trim((string) ($request->getQueryParam('schedule_id', '') ?? ''));
        $bookingStatusParam = trim((string) ($request->getQueryParam('booking_status', '') ?? ''));
        $paymentStatusParam = trim((string) ($request->getQueryParam('payment_status', '') ?? ''));
        $dateFromParam = trim((string) ($request->getQueryParam('date_from', '') ?? ''));
        $dateToParam = trim((string) ($request->getQueryParam('date_to', '') ?? ''));
        $sortParam = strtolower(trim((string) ($request->getQueryParam('sort', 'booking_date') ?? 'booking_date')));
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

        if ($bookingStatusParam !== '' && !in_array($bookingStatusParam, self::VALID_BOOKING_STATUSES, true)) {
            $errors['booking_status'] = ['The booking_status filter must be Pending, Confirmed, Completed, or Cancelled.'];
        }

        if ($paymentStatusParam !== '' && !in_array($paymentStatusParam, self::VALID_PAYMENT_STATUSES, true)) {
            $errors['payment_status'] = ['The payment_status filter must be Unpaid, Partially Paid, Paid, or Refunded.'];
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
            $whereClauses[] = "(b.id LIKE :search_id ESCAPE '\\\\' OR b.customer_name LIKE :search_name ESCAPE '\\\\' OR b.customer_email LIKE :search_email ESCAPE '\\\\' OR b.customer_phone LIKE :search_phone ESCAPE '\\\\')";
            $params[':search_id'] = ['value' => $likeValue, 'type' => PDO::PARAM_STR];
            $params[':search_name'] = ['value' => $likeValue, 'type' => PDO::PARAM_STR];
            $params[':search_email'] = ['value' => $likeValue, 'type' => PDO::PARAM_STR];
            $params[':search_phone'] = ['value' => $likeValue, 'type' => PDO::PARAM_STR];
        }

        if ($scheduleParam !== '') {
            $whereClauses[] = 'b.schedule_id = :schedule_id';
            $params[':schedule_id'] = ['value' => $scheduleParam, 'type' => PDO::PARAM_STR];
        }

        if ($bookingStatusParam !== '') {
            $whereClauses[] = 'b.booking_status = :booking_status';
            $params[':booking_status'] = ['value' => $bookingStatusParam, 'type' => PDO::PARAM_STR];
        }

        if ($paymentStatusParam !== '') {
            $whereClauses[] = 'b.payment_status = :payment_status';
            $params[':payment_status'] = ['value' => $paymentStatusParam, 'type' => PDO::PARAM_STR];
        }

        if ($dateFromParam !== '') {
            $whereClauses[] = 'b.booking_date >= :date_from';
            $params[':date_from'] = ['value' => $dateFromParam, 'type' => PDO::PARAM_STR];
        }

        if ($dateToParam !== '') {
            $whereClauses[] = 'b.booking_date <= :date_to';
            $params[':date_to'] = ['value' => $dateToParam, 'type' => PDO::PARAM_STR];
        }

        $whereSql = $whereClauses !== [] ? (' WHERE ' . implode(' AND ', $whereClauses)) : '';
        $sortColumn = self::SORT_COLUMNS[$sortParam];
        $sortDirection = strtoupper($orderParam) === 'DESC' ? 'DESC' : 'ASC';
        $offset = ($page - 1) * $perPage;

        $pdo = $this->database->getConnection();

        $countSql = 'SELECT COUNT(*)
                     FROM bookings b
                     INNER JOIN tour_schedules s ON s.id = b.schedule_id
                     INNER JOIN tour_packages p ON p.id = s.package_id' . $whereSql;
        $countStmt = $pdo->prepare($countSql);
        foreach ($params as $key => $spec) {
            $countStmt->bindValue($key, $spec['value'], $spec['type']);
        }
        $countStmt->execute();
        $total = (int) $countStmt->fetchColumn();

        $sql = "SELECT b.id, b.schedule_id, b.customer_name, b.customer_email, b.customer_phone,
                       b.participants, b.booking_date, b.unit_price, b.total_amount,
                       b.booking_status, b.payment_status, b.ticket_number, b.ticket_issued_at, b.notes, b.created_at, b.updated_at,
                       s.departure_date, s.return_date, s.max_participants AS schedule_max_participants,
                       s.booked_participants AS schedule_booked_participants, s.status AS schedule_status,
                       p.id AS package_id, p.name AS package_name, p.duration_days AS package_duration_days,
                       p.price AS package_price,
                       (SELECT COUNT(*) FROM booking_payments bp WHERE bp.booking_id = b.id) AS payments_count,
                       (SELECT COALESCE(SUM(CASE WHEN bp.payment_type = 'Payment' AND bp.payment_status = 'Completed' THEN bp.amount ELSE 0 END), 0)
                        FROM booking_payments bp WHERE bp.booking_id = b.id) AS total_paid,
                       (SELECT COALESCE(SUM(CASE WHEN bp.payment_type = 'Refund' AND bp.payment_status = 'Completed' THEN bp.amount ELSE 0 END), 0)
                        FROM booking_payments bp WHERE bp.booking_id = b.id) AS total_refunded
                FROM bookings b
                INNER JOIN tour_schedules s ON s.id = b.schedule_id
                INNER JOIN tour_packages p ON p.id = s.package_id"
            . $whereSql
            . " ORDER BY {$sortColumn} {$sortDirection}, b.id ASC"
            . ' LIMIT :limit OFFSET :offset';

        $stmt = $pdo->prepare($sql);
        foreach ($params as $key => $spec) {
            $stmt->bindValue($key, $spec['value'], $spec['type']);
        }
        $stmt->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
        $stmt->execute();

        $items = array_map([$this, 'formatBooking'], $stmt->fetchAll());
        $totalPages = $total > 0 ? (int) ceil($total / $perPage) : 0;

        return Response::success('Bookings retrieved successfully.', [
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
                'schedule_id' => $scheduleParam !== '' ? $scheduleParam : null,
                'booking_status' => $bookingStatusParam !== '' ? $bookingStatusParam : null,
                'payment_status' => $paymentStatusParam !== '' ? $paymentStatusParam : null,
                'date_from' => $dateFromParam !== '' ? $dateFromParam : null,
                'date_to' => $dateToParam !== '' ? $dateToParam : null,
                'sort' => $sortParam,
                'order' => $orderParam,
            ],
        ]);
    }

    /**
     * GET /api/v1/bookings/{id}
     */
    public function show(Request $request): Response
    {
        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid booking ID.', 400);
        }

        $pdo = $this->database->getConnection();
        $booking = $this->findBookingById($pdo, $id);
        if ($booking === null) {
            return Response::error('Booking not found.', 404);
        }

        return Response::success('Booking retrieved successfully.', [
            'booking' => $booking,
        ]);
    }

    /**
     * POST /api/v1/bookings
     * Row-locks the target schedule, derives package pricing server-side, validates
     * capacity inside a transaction, inserts booking, and syncs cached occupancy.
     */
    public function store(Request $request): Response
    {
        $body = $request->getBody();
        $normalized = $this->normalizeCreatePayload($body);
        $errors = $this->validateCreateFields($normalized);

        if ($errors !== []) {
            return Response::error('Validation failed.', 422, ['errors' => $errors]);
        }

        $pdo = $this->database->getConnection();
        $pdo->beginTransaction();

        try {
            $schedStmt = $pdo->prepare(
                'SELECT s.id, s.package_id, s.max_participants, s.status,
                        p.price AS package_price
                 FROM tour_schedules s
                 INNER JOIN tour_packages p ON p.id = s.package_id
                 WHERE s.id = :id
                 FOR UPDATE'
            );
            $schedStmt->execute([':id' => (string) $normalized['schedule_id']]);
            $schedule = $schedStmt->fetch();

            if (!is_array($schedule)) {
                $pdo->rollBack();
                return Response::error('Referenced tour schedule does not exist.', 422);
            }

            if (in_array((string) $schedule['status'], self::INELIGIBLE_SCHEDULE_STATUSES, true)) {
                $pdo->rollBack();
                return Response::error(
                    sprintf('Cannot create booking for a %s tour schedule.', (string) $schedule['status']),
                    409
                );
            }

            $currentBooked = $this->calculateScheduleOccupancy($pdo, (string) $schedule['id']);
            $maxParticipants = (int) $schedule['max_participants'];
            $availableSpaces = max(0, $maxParticipants - $currentBooked);
            $requestedParticipants = (int) $normalized['participants'];

            if ($requestedParticipants > $availableSpaces) {
                $pdo->rollBack();
                return Response::error(
                    sprintf(
                        'Insufficient schedule capacity. Requested %d participant%s, only %d space%s remaining.',
                        $requestedParticipants,
                        $requestedParticipants === 1 ? '' : 's',
                        $availableSpaces,
                        $availableSpaces === 1 ? '' : 's'
                    ),
                    409,
                    [
                        'max_participants' => $maxParticipants,
                        'booked_participants' => $currentBooked,
                        'available_spaces' => $availableSpaces,
                    ]
                );
            }

            // Always derive pricing from authoritative package price; ignore client amounts.
            $unitPrice = round((float) $schedule['package_price'], 2);
            $totalAmount = round($unitPrice * $requestedParticipants, 2);
            $id = $normalized['id'] ?? $this->generateUniqueId($pdo);

            $insStmt = $pdo->prepare(
                'INSERT INTO bookings
                    (id, schedule_id, customer_name, customer_email, customer_phone,
                     participants, booking_date, unit_price, total_amount,
                     booking_status, payment_status, notes)
                 VALUES
                    (:id, :schedule_id, :customer_name, :customer_email, :customer_phone,
                     :participants, :booking_date, :unit_price, :total_amount,
                     :booking_status, :payment_status, :notes)'
            );
            $insStmt->execute([
                ':id' => $id,
                ':schedule_id' => $schedule['id'],
                ':customer_name' => $normalized['customer_name'],
                ':customer_email' => $normalized['customer_email'],
                ':customer_phone' => $normalized['customer_phone'],
                ':participants' => $requestedParticipants,
                ':booking_date' => $normalized['booking_date'],
                ':unit_price' => number_format($unitPrice, 2, '.', ''),
                ':total_amount' => number_format($totalAmount, 2, '.', ''),
                ':booking_status' => $normalized['booking_status'],
                ':payment_status' => 'Unpaid', // Payment status is driven by payment ledger only
                ':notes' => $normalized['notes'],
            ]);

            $this->syncScheduleBookedParticipants($pdo, (string) $schedule['id']);
            $pdo->commit();
        } catch (PDOException $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }

            if ($this->isDuplicateConstraintError($e)) {
                return Response::error('A booking with this reference ID already exists.', 409);
            }
            if ($this->isForeignKeyConstraintError($e)) {
                return Response::error('Referenced tour schedule does not exist.', 422);
            }
            throw $e;
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        $created = $this->findBookingById($pdo, $id);

        return Response::success('Booking created successfully.', [
            'booking' => $created,
        ], 201);
    }

    /**
     * PUT /api/v1/bookings/{id}
     * Supports updating tourist info, participants, booking_date, booking_status
     * (including Cancelled to release seats while preserving payment history), and notes.
     * Never modifies payment_status or booking_payments rows.
     */
    public function update(Request $request): Response
    {
        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid booking ID.', 400);
        }

        $body = $request->getBody();
        if ($body === []) {
            return Response::error('At least one updatable field is required.', 422);
        }

        $pdo = $this->database->getConnection();
        $pdo->beginTransaction();

        try {
            $lockStmt = $pdo->prepare('SELECT * FROM bookings WHERE id = :id FOR UPDATE');
            $lockStmt->execute([':id' => $id]);
            $existing = $lockStmt->fetch();

            if (!is_array($existing)) {
                $pdo->rollBack();
                return Response::error('Booking not found.', 404);
            }

            if (
                array_key_exists('schedule_id', $body)
                && trim((string) $body['schedule_id']) !== (string) $existing['schedule_id']
            ) {
                $pdo->rollBack();
                return Response::error(
                    'Cannot reassign an existing booking to a different schedule. Cancel and create a new booking instead.',
                    409
                );
            }

            if (
                array_key_exists('payment_status', $body)
                && trim((string) $body['payment_status']) !== (string) $existing['payment_status']
            ) {
                $pdo->rollBack();
                return Response::error(
                    'payment_status cannot be changed directly through the bookings endpoint.',
                    422
                );
            }

            $merged = [
                'customer_name' => array_key_exists('customer_name', $body)
                    ? $this->trimIfString($body['customer_name'])
                    : (string) $existing['customer_name'],
                'customer_email' => array_key_exists('customer_email', $body)
                    ? (is_string($body['customer_email']) ? strtolower(trim($body['customer_email'])) : $body['customer_email'])
                    : (string) $existing['customer_email'],
                'customer_phone' => array_key_exists('customer_phone', $body)
                    ? $this->trimIfString($body['customer_phone'])
                    : (string) $existing['customer_phone'],
                'participants' => array_key_exists('participants', $body)
                    ? $body['participants']
                    : (int) $existing['participants'],
                'booking_date' => array_key_exists('booking_date', $body)
                    ? $this->trimIfString($body['booking_date'])
                    : (string) $existing['booking_date'],
                'booking_status' => array_key_exists('booking_status', $body)
                    ? $this->trimIfString($body['booking_status'])
                    : (string) $existing['booking_status'],
                'notes' => array_key_exists('notes', $body)
                    ? $this->nullableTrimmedString($body['notes'])
                    : ($existing['notes'] !== null ? (string) $existing['notes'] : null),
            ];

            $errors = $this->validateUpdateFields($merged);
            if ($errors !== []) {
                $pdo->rollBack();
                return Response::error('Validation failed.', 422, ['errors' => $errors]);
            }

            $scheduleId = (string) $existing['schedule_id'];
            $schedStmt = $pdo->prepare('SELECT id, max_participants, status FROM tour_schedules WHERE id = :id FOR UPDATE');
            $schedStmt->execute([':id' => $scheduleId]);
            $schedule = $schedStmt->fetch();

            if (!is_array($schedule)) {
                $pdo->rollBack();
                return Response::error('Linked tour schedule not found.', 409);
            }

            $oldStatus = (string) $existing['booking_status'];
            $newStatus = (string) $merged['booking_status'];
            $newParticipants = (int) $merged['participants'];

            // Reactivating a cancelled booking requires an eligible schedule.
            if (
                $oldStatus === 'Cancelled'
                && $newStatus !== 'Cancelled'
                && in_array((string) $schedule['status'], self::INELIGIBLE_SCHEDULE_STATUSES, true)
            ) {
                $pdo->rollBack();
                return Response::error(
                    sprintf('Cannot reactivate booking on a %s tour schedule.', (string) $schedule['status']),
                    409
                );
            }

            // Exclude current booking when computing remaining schedule occupancy.
            $otherBooked = $this->calculateScheduleOccupancy($pdo, $scheduleId, $id);
            $newSelfContribution = $newStatus === 'Cancelled' ? 0 : $newParticipants;
            $maxParticipants = (int) $schedule['max_participants'];

            if ($otherBooked + $newSelfContribution > $maxParticipants) {
                $pdo->rollBack();
                $remaining = max(0, $maxParticipants - $otherBooked);
                return Response::error(
                    sprintf(
                        'Insufficient schedule capacity. Available capacity excluding this booking is %d.',
                        $remaining
                    ),
                    409,
                    [
                        'max_participants' => $maxParticipants,
                        'other_booked_participants' => $otherBooked,
                        'available_spaces' => $remaining,
                    ]
                );
            }

            // Preserve historical unit_price locked at booking creation time.
            $unitPrice = round((float) $existing['unit_price'], 2);
            $newTotalAmount = round($unitPrice * $newParticipants, 2);

            // Prevent shrinking active booking total below net collected payments.
            if ($newStatus !== 'Cancelled') {
                $netCollected = $this->fetchNetCollectedPayments($pdo, $id);
                if ($newTotalAmount < $netCollected) {
                    $pdo->rollBack();
                    return Response::error(
                        sprintf(
                            'Cannot reduce total_amount (%.2f) below net collected payments (%.2f).',
                            $newTotalAmount,
                            $netCollected
                        ),
                        409
                    );
                }
            }

            $updStmt = $pdo->prepare(
                'UPDATE bookings
                 SET customer_name = :customer_name,
                     customer_email = :customer_email,
                     customer_phone = :customer_phone,
                     participants = :participants,
                     booking_date = :booking_date,
                     total_amount = :total_amount,
                     booking_status = :booking_status,
                     notes = :notes
                 WHERE id = :id'
            );
            $updStmt->execute([
                ':customer_name' => $merged['customer_name'],
                ':customer_email' => $merged['customer_email'],
                ':customer_phone' => $merged['customer_phone'],
                ':participants' => $newParticipants,
                ':booking_date' => $merged['booking_date'],
                ':total_amount' => number_format($newTotalAmount, 2, '.', ''),
                ':booking_status' => $newStatus,
                ':notes' => $merged['notes'],
                ':id' => $id,
            ]);

            $this->syncScheduleBookedParticipants($pdo, $scheduleId);
            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        $updated = $this->findBookingById($pdo, $id);

        return Response::success('Booking updated successfully.', [
            'booking' => $updated,
        ]);
    }

    /**
     * DELETE /api/v1/bookings/{id}
     * Preserves financial audit history: rejects deletion with HTTP 409 whenever
     * any `booking_payments` rows exist (cancel via PUT instead).
     */
    public function destroy(Request $request): Response
    {
        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid booking ID.', 400);
        }

        $pdo = $this->database->getConnection();
        $pdo->beginTransaction();

        try {
            $lockStmt = $pdo->prepare('SELECT id, schedule_id FROM bookings WHERE id = :id FOR UPDATE');
            $lockStmt->execute([':id' => $id]);
            $existing = $lockStmt->fetch();

            if (!is_array($existing)) {
                $pdo->rollBack();
                return Response::error('Booking not found.', 404);
            }

            $payStmt = $pdo->prepare('SELECT COUNT(*) FROM booking_payments WHERE booking_id = :id');
            $payStmt->execute([':id' => $id]);
            $paymentsCount = (int) $payStmt->fetchColumn();

            if ($paymentsCount > 0) {
                $pdo->rollBack();
                return Response::error(
                    sprintf(
                        'Cannot delete booking because %d payment record%s %s. Cancel the booking via PUT to preserve payment history.',
                        $paymentsCount,
                        $paymentsCount === 1 ? '' : 's',
                        $paymentsCount === 1 ? 'exists' : 'exist'
                    ),
                    409,
                    ['payments_count' => $paymentsCount]
                );
            }

            $scheduleId = (string) $existing['schedule_id'];
            $schedLock = $pdo->prepare('SELECT id FROM tour_schedules WHERE id = :id FOR UPDATE');
            $schedLock->execute([':id' => $scheduleId]);

            $pdo->prepare('DELETE FROM bookings WHERE id = :id')->execute([':id' => $id]);
            $this->syncScheduleBookedParticipants($pdo, $scheduleId);

            $pdo->commit();

            return Response::success('Booking deleted successfully.', [
                'deleted' => true,
                'id' => $id,
            ]);
        } catch (PDOException $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }

            if ($this->isForeignKeyConstraintError($e)) {
                return Response::error(
                    'Cannot delete booking because payment history still references it.',
                    409
                );
            }

            throw $e;
        }
    }

    /**
     * Authoritative occupancy formula shared with TourScheduleController:
     * sums `participants` across all non-Cancelled bookings.
     */
    private function calculateScheduleOccupancy(PDO $pdo, string $scheduleId, ?string $excludeBookingId = null): int
    {
        $sql = "SELECT COALESCE(SUM(CASE WHEN booking_status <> 'Cancelled' THEN participants ELSE 0 END), 0)
                FROM bookings
                WHERE schedule_id = :schedule_id";
        $params = [':schedule_id' => $scheduleId];

        if ($excludeBookingId !== null) {
            $sql .= ' AND id <> :exclude_id';
            $params[':exclude_id'] = $excludeBookingId;
        }

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        return (int) $stmt->fetchColumn();
    }

    /**
     * Keeps cached `tour_schedules.booked_participants` strictly synchronized.
     */
    private function syncScheduleBookedParticipants(PDO $pdo, string $scheduleId): int
    {
        $booked = $this->calculateScheduleOccupancy($pdo, $scheduleId);
        $stmt = $pdo->prepare('UPDATE tour_schedules SET booked_participants = :booked WHERE id = :id');
        $stmt->execute([':booked' => $booked, ':id' => $scheduleId]);
        return $booked;
    }

    private function fetchNetCollectedPayments(PDO $pdo, string $bookingId): float
    {
        $stmt = $pdo->prepare(
            "SELECT COALESCE(SUM(CASE WHEN payment_type = 'Payment' THEN amount ELSE -amount END), 0)
             FROM booking_payments
             WHERE booking_id = :booking_id AND payment_status = 'Completed'"
        );
        $stmt->execute([':booking_id' => $bookingId]);
        return round((float) $stmt->fetchColumn(), 2);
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

        $rawStatus = array_key_exists('booking_status', $body) ? $this->trimIfString($body['booking_status']) : 'Pending';
        $rawDate = array_key_exists('booking_date', $body) ? $this->trimIfString($body['booking_date']) : date('Y-m-d');

        return [
            'id' => $rawId,
            'schedule_id' => $this->trimIfString($body['schedule_id'] ?? null),
            'customer_name' => $this->trimIfString($body['customer_name'] ?? null),
            'customer_email' => is_string($body['customer_email'] ?? null) ? strtolower(trim($body['customer_email'])) : ($body['customer_email'] ?? null),
            'customer_phone' => $this->trimIfString($body['customer_phone'] ?? null),
            'participants' => $body['participants'] ?? null,
            'booking_date' => $rawDate === '' ? date('Y-m-d') : $rawDate,
            'booking_status' => $rawStatus === '' ? 'Pending' : $rawStatus,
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
            'schedule_id' => 'required|string|maxLength:64',
            'customer_name' => 'required|string|minLength:2|maxLength:150',
            'customer_email' => 'required|string|email|maxLength:191',
            'customer_phone' => 'required|string|minLength:7|maxLength:40',
            'participants' => 'required|integer',
            'booking_date' => 'required|string',
            'booking_status' => 'required|string',
            'notes' => 'string|maxLength:2000',
        ];

        if ($data['id'] !== null) {
            $rules['id'] = 'string|minLength:2|maxLength:64';
        }

        $this->validator->validate($data, $rules);
        $errors = $this->validator->errors();

        if ($data['id'] !== null && preg_match('/^[a-zA-Z0-9_-]+$/', (string) $data['id']) !== 1) {
            $errors['id'][] = 'The id field may only contain letters, numbers, hyphens, and underscores.';
        }

        if (!isset($errors['customer_phone']) && is_string($data['customer_phone']) && preg_match('/^[+\d][\d\s\-()]{5,39}$/', $data['customer_phone']) !== 1) {
            $errors['customer_phone'][] = 'The customer_phone field must be a valid phone number.';
        }

        if (!isset($errors['participants']) && (int) $data['participants'] < 1) {
            $errors['participants'][] = 'The participants field must be at least 1.';
        }

        if (!isset($errors['booking_date']) && !$this->isValidIsoDate((string) $data['booking_date'])) {
            $errors['booking_date'][] = 'The booking_date field must be a valid YYYY-MM-DD date.';
        }

        if (!is_string($data['booking_status']) || !in_array($data['booking_status'], self::VALID_CREATE_STATUSES, true)) {
            $errors['booking_status'][] = 'New bookings must start with status Pending or Confirmed.';
        }

        return $errors;
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, array<int, string>>
     */
    private function validateUpdateFields(array $data): array
    {
        $this->validator->validate($data, [
            'customer_name' => 'required|string|minLength:2|maxLength:150',
            'customer_email' => 'required|string|email|maxLength:191',
            'customer_phone' => 'required|string|minLength:7|maxLength:40',
            'participants' => 'required|integer',
            'booking_date' => 'required|string',
            'booking_status' => 'required|string',
            'notes' => 'string|maxLength:2000',
        ]);
        $errors = $this->validator->errors();

        if (!isset($errors['customer_phone']) && is_string($data['customer_phone']) && preg_match('/^[+\d][\d\s\-()]{5,39}$/', $data['customer_phone']) !== 1) {
            $errors['customer_phone'][] = 'The customer_phone field must be a valid phone number.';
        }

        if (!isset($errors['participants']) && (int) $data['participants'] < 1) {
            $errors['participants'][] = 'The participants field must be at least 1.';
        }

        if (!isset($errors['booking_date']) && !$this->isValidIsoDate((string) $data['booking_date'])) {
            $errors['booking_date'][] = 'The booking_date field must be a valid YYYY-MM-DD date.';
        }

        if (!is_string($data['booking_status']) || !in_array($data['booking_status'], self::VALID_BOOKING_STATUSES, true)) {
            $errors['booking_status'][] = 'The booking_status field must be Pending, Confirmed, Completed, or Cancelled.';
        }

        return $errors;
    }

    /**
     * @return array<string, mixed>|null
     */
    private function findBookingById(PDO $pdo, string $id): ?array
    {
        $stmt = $pdo->prepare(
            "SELECT b.id, b.schedule_id, b.customer_name, b.customer_email, b.customer_phone,
                    b.participants, b.booking_date, b.unit_price, b.total_amount,
                    b.booking_status, b.payment_status, b.ticket_number, b.ticket_issued_at, b.notes, b.created_at, b.updated_at,
                    s.departure_date, s.return_date, s.max_participants AS schedule_max_participants,
                    s.booked_participants AS schedule_booked_participants, s.status AS schedule_status,
                    p.id AS package_id, p.name AS package_name, p.duration_days AS package_duration_days,
                    p.price AS package_price,
                    (SELECT COUNT(*) FROM booking_payments bp WHERE bp.booking_id = b.id) AS payments_count,
                    (SELECT COALESCE(SUM(CASE WHEN bp.payment_type = 'Payment' AND bp.payment_status = 'Completed' THEN bp.amount ELSE 0 END), 0)
                     FROM booking_payments bp WHERE bp.booking_id = b.id) AS total_paid,
                    (SELECT COALESCE(SUM(CASE WHEN bp.payment_type = 'Refund' AND bp.payment_status = 'Completed' THEN bp.amount ELSE 0 END), 0)
                     FROM booking_payments bp WHERE bp.booking_id = b.id) AS total_refunded
             FROM bookings b
             INNER JOIN tour_schedules s ON s.id = b.schedule_id
             INNER JOIN tour_packages p ON p.id = s.package_id
             WHERE b.id = :id
             LIMIT 1"
        );
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();

        return is_array($row) ? $this->formatBooking($row) : null;
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function formatBooking(array $row): array
    {
        $totalAmount = round((float) $row['total_amount'], 2);
        $totalPaid = round((float) ($row['total_paid'] ?? 0), 2);
        $totalRefunded = round((float) ($row['total_refunded'] ?? 0), 2);
        $netCollected = round($totalPaid - $totalRefunded, 2);
        $outstandingBalance = ((string) $row['booking_status'] === 'Cancelled')
            ? 0.00
            : round(max(0.0, $totalAmount - $netCollected), 2);

        return [
            'id' => (string) $row['id'],
            'schedule_id' => (string) $row['schedule_id'],
            'customer_name' => (string) $row['customer_name'],
            'customer_email' => (string) $row['customer_email'],
            'customer_phone' => (string) $row['customer_phone'],
            'participants' => (int) $row['participants'],
            'booking_date' => (string) $row['booking_date'],
            'unit_price' => round((float) $row['unit_price'], 2),
            'total_amount' => $totalAmount,
            'booking_status' => (string) $row['booking_status'],
            'payment_status' => (string) $row['payment_status'],
            'ticket_number' => $row['ticket_number'] !== null ? (string) $row['ticket_number'] : null,
            'ticket_issued_at' => $row['ticket_issued_at'] !== null ? (string) $row['ticket_issued_at'] : null,
            'notes' => $row['notes'] !== null ? (string) $row['notes'] : null,
            'payment_summary' => [
                'payments_count' => (int) ($row['payments_count'] ?? 0),
                'total_paid' => $totalPaid,
                'total_refunded' => $totalRefunded,
                'net_collected' => $netCollected,
                'outstanding_balance' => $outstandingBalance,
            ],
            'schedule' => [
                'id' => (string) $row['schedule_id'],
                'departure_date' => (string) $row['departure_date'],
                'return_date' => (string) $row['return_date'],
                'max_participants' => (int) $row['schedule_max_participants'],
                'booked_participants' => (int) $row['schedule_booked_participants'],
                'status' => (string) $row['schedule_status'],
            ],
            'package' => [
                'id' => (string) $row['package_id'],
                'name' => (string) $row['package_name'],
                'duration_days' => (int) $row['package_duration_days'],
                'price' => round((float) $row['package_price'], 2),
            ],
            'created_at' => (string) $row['created_at'],
            'updated_at' => (string) $row['updated_at'],
        ];
    }

    private function generateUniqueId(PDO $pdo): string
    {
        $year = date('Y');
        $stmt = $pdo->prepare('SELECT id FROM bookings WHERE id LIKE :prefix FOR UPDATE');
        $stmt->execute([':prefix' => "BK-{$year}-%"]);
        $maxNum = 1000;

        foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $existingId) {
            if (preg_match('/(\d+)$/', (string) $existingId, $matches) === 1) {
                $maxNum = max($maxNum, (int) $matches[1]);
            }
        }

        $candidate = sprintf('BK-%s-%d', $year, $maxNum + 1);
        $checkStmt = $pdo->prepare('SELECT 1 FROM bookings WHERE id = :id LIMIT 1');
        $checkStmt->execute([':id' => $candidate]);
        if ($checkStmt->fetchColumn() === false) {
            return $candidate;
        }

        return sprintf('BK-%s-%s', $year, strtoupper(bin2hex(random_bytes(3))));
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
