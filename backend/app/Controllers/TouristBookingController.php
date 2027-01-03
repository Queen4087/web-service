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
 * Dedicated Tourist Self-Service Booking REST API Controller (Milestone 21).
 *
 * Security & Domain Guarantees:
 * - Protected strictly by TouristAuthMiddleware (separate session namespace from staff).
 * - Never trusts client-supplied `tourist_id`, customer snapshot fields, pricing,
 *   `booking_status`, or `payment_status`.
 * - Enforces ownership (`b.tourist_id = :tourist_id`) directly in every SQL query
 *   to eliminate IDOR and booking-existence disclosure.
 * - Uses row-locked PDO transactions (`FOR UPDATE`) to prevent overbooking and
 *   keep `tour_schedules.booked_participants` synchronized with non-cancelled bookings.
 * - Never creates, alters, or deletes `booking_payments` rows on cancellation.
 */
final class TouristBookingController
{
    private const DEFAULT_PAGE = 1;
    private const DEFAULT_PER_PAGE = 10;
    private const MAX_PER_PAGE = 100;

    private const VALID_BOOKING_STATUSES = ['Pending', 'Confirmed', 'Completed', 'Cancelled'];
    private const VALID_PAYMENT_STATUSES = ['Unpaid', 'Partially Paid', 'Paid', 'Refunded'];
    private const CANCELLABLE_BOOKING_STATUSES = ['Pending', 'Confirmed'];

    /** @var array<string, string> Explicit whitelist of sortable columns */
    private const SORT_COLUMNS = [
        'id' => 'b.id',
        'booking_date' => 'b.booking_date',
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
    /** @var array<int, array{role: string, name: string, phone: string}> */
    private array $paymentContacts;

    /**
     * @param array<int, array<string, mixed>> $paymentContacts
     */
    public function __construct(Database $database, ?Validator $validator = null, array $paymentContacts = [])
    {
        $this->database = $database;
        $this->validator = $validator ?? new Validator();
        $this->paymentContacts = $this->normalizePaymentContacts($paymentContacts);
    }

    /**
     * GET /api/v1/tourist/bookings
     * Lists ONLY bookings owned by the authenticated tourist.
     */
    public function index(Request $request): Response
    {
        $touristId = $this->getAuthenticatedTouristId($request);
        if ($touristId === null) {
            return Response::error('Tourist authentication required.', 401);
        }

        $pageParam = $request->getQueryParam('page');
        $perPageParam = $request->getQueryParam('per_page');
        $bookingStatusParam = trim((string) ($request->getQueryParam('booking_status', '') ?? ''));
        $paymentStatusParam = trim((string) ($request->getQueryParam('payment_status', '') ?? ''));
        $dateFromParam = trim((string) ($request->getQueryParam('date_from', '') ?? ''));
        $dateToParam = trim((string) ($request->getQueryParam('date_to', '') ?? ''));
        $sortParam = strtolower(trim((string) ($request->getQueryParam('sort', 'created_at') ?? 'created_at')));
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

        if (
            $dateFromParam !== ''
            && $dateToParam !== ''
            && !isset($errors['date_from'])
            && !isset($errors['date_to'])
            && $dateFromParam > $dateToParam
        ) {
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

        // Ownership is enforced unconditionally at the SQL WHERE level.
        $whereClauses = ['b.tourist_id = :tourist_id'];
        $params = [
            ':tourist_id' => ['value' => $touristId, 'type' => PDO::PARAM_STR],
        ];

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

        $whereSql = ' WHERE ' . implode(' AND ', $whereClauses);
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
                       b.booking_status, b.payment_status, b.ticket_number,
                       b.ticket_issued_at, b.notes, b.created_at, b.updated_at,
                       s.departure_date, s.return_date, s.status AS schedule_status,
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

        $today = date('Y-m-d');
        $items = array_map(
            fn(array $row): array => $this->formatBooking($row, $today),
            $stmt->fetchAll()
        );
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
     * GET /api/v1/tourist/bookings/{id}
     * Returns booking ONLY if owned by the authenticated tourist; otherwise 404.
     */
    public function show(Request $request): Response
    {
        $touristId = $this->getAuthenticatedTouristId($request);
        if ($touristId === null) {
            return Response::error('Tourist authentication required.', 401);
        }

        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid booking ID.', 400);
        }

        $pdo = $this->database->getConnection();
        $booking = $this->findOwnedBookingById($pdo, $id, $touristId);
        if ($booking === null) {
            // Identical response for nonexistent, staff-only, or another tourist's booking.
            return Response::error('Booking not found.', 404);
        }

        return Response::success('Booking retrieved successfully.', [
            'booking' => $booking,
        ]);
    }

    /**
     * POST /api/v1/tourist/bookings
     * Atomically creates a reservation owned by the authenticated tourist.
     * Ignores any client-submitted identity, pricing, or status fields.
     */
    public function store(Request $request): Response
    {
        $touristId = $this->getAuthenticatedTouristId($request);
        if ($touristId === null) {
            return Response::error('Tourist authentication required.', 401);
        }

        $body = $request->getBody();
        $scheduleId = is_string($body['schedule_id'] ?? null) ? trim($body['schedule_id']) : ($body['schedule_id'] ?? null);
        $participantsRaw = $body['participants'] ?? null;
        $notes = array_key_exists('notes', $body) ? $this->nullableTrimmedString($body['notes']) : null;

        $validationInput = [
            'schedule_id' => $scheduleId,
            'participants' => $participantsRaw,
            'notes' => $notes,
        ];

        $this->validator->validate($validationInput, [
            'schedule_id' => 'required|string|maxLength:64',
            'participants' => 'required|integer',
            'notes' => 'string|maxLength:2000',
        ]);
        $errors = $this->validator->errors();

        // Enforce strict integer (reject booleans, floats, decimals).
        if (!isset($errors['participants'])) {
            if (!is_int($participantsRaw) && !(is_string($participantsRaw) && preg_match('/^\d+$/', trim($participantsRaw)) === 1)) {
                $errors['participants'][] = 'The participants field must be a whole number.';
            } elseif ((int) $participantsRaw < 1) {
                $errors['participants'][] = 'The participants field must be at least 1.';
            }
        }

        if ($errors !== []) {
            return Response::error('Validation failed.', 422, ['errors' => $errors]);
        }

        $requestedParticipants = (int) $participantsRaw;
        $today = date('Y-m-d');
        $pdo = $this->database->getConnection();
        $pdo->beginTransaction();

        try {
            // 1. Load live authenticated tourist profile inside transaction.
            $touristStmt = $pdo->prepare(
                'SELECT id, full_name, email, phone, status
                 FROM tourists
                 WHERE id = :id
                 LIMIT 1'
            );
            $touristStmt->execute([':id' => $touristId]);
            $touristRow = $touristStmt->fetch();

            if (!is_array($touristRow) || ($touristRow['status'] ?? '') !== 'Active') {
                $pdo->rollBack();
                return Response::error('Tourist authentication required.', 401);
            }

            // 2. Lock the selected schedule row and read authoritative package price.
            $schedStmt = $pdo->prepare(
                'SELECT s.id, s.package_id, s.departure_date, s.return_date,
                        s.max_participants, s.status,
                        p.price AS package_price, p.status AS package_status
                 FROM tour_schedules s
                 INNER JOIN tour_packages p ON p.id = s.package_id
                 WHERE s.id = :id
                 FOR UPDATE'
            );
            $schedStmt->execute([':id' => (string) $scheduleId]);
            $schedule = $schedStmt->fetch();

            if (!is_array($schedule)) {
                $pdo->rollBack();
                return Response::error('Referenced tour schedule does not exist.', 422);
            }

            $scheduleStatus = (string) $schedule['status'];
            $packageStatus = (string) $schedule['package_status'];
            $departureDate = (string) $schedule['departure_date'];

            // 3. Reject ineligible schedules (Cancelled, Completed, Ongoing, past departure, or non-Active package).
            if ($scheduleStatus !== 'Upcoming') {
                $pdo->rollBack();
                return Response::error(
                    sprintf('Cannot book a %s tour schedule.', $scheduleStatus),
                    409
                );
            }

            if ($departureDate < $today) {
                $pdo->rollBack();
                return Response::error(
                    'This tour schedule has already departed and is no longer accepting bookings.',
                    409
                );
            }

            if ($packageStatus !== 'Active') {
                $pdo->rollBack();
                return Response::error(
                    'The tour package for this schedule is not currently available for booking.',
                    409
                );
            }

            // 4. Recalculate authoritative occupancy inside the lock.
            $currentBooked = $this->calculateScheduleOccupancy($pdo, (string) $schedule['id']);
            $maxParticipants = (int) $schedule['max_participants'];
            $availableSpaces = max(0, $maxParticipants - $currentBooked);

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

            // 5. Server-side integer-cent pricing from authoritative package price.
            $unitPriceCents = (int) round(((float) $schedule['package_price']) * 100);
            $totalAmountCents = $unitPriceCents * $requestedParticipants;
            $unitPriceFormatted = number_format($unitPriceCents / 100, 2, '.', '');
            $totalAmountFormatted = number_format($totalAmountCents / 100, 2, '.', '');

            // 6. Snapshot authenticated tourist's identity fields (`bookings.customer_phone` is NOT NULL).
            $customerName = (string) $touristRow['full_name'];
            $customerEmail = (string) $touristRow['email'];
            $customerPhone = $touristRow['phone'] !== null ? (string) $touristRow['phone'] : '';

            $id = $this->generateUniqueId($pdo);

            $insStmt = $pdo->prepare(
                'INSERT INTO bookings
                    (id, schedule_id, tourist_id, customer_name, customer_email, customer_phone,
                     participants, booking_date, unit_price, total_amount,
                     booking_status, payment_status, notes)
                 VALUES
                    (:id, :schedule_id, :tourist_id, :customer_name, :customer_email, :customer_phone,
                     :participants, :booking_date, :unit_price, :total_amount,
                     :booking_status, :payment_status, :notes)'
            );
            $insStmt->execute([
                ':id' => $id,
                ':schedule_id' => (string) $schedule['id'],
                ':tourist_id' => (string) $touristRow['id'],
                ':customer_name' => $customerName,
                ':customer_email' => $customerEmail,
                ':customer_phone' => $customerPhone,
                ':participants' => $requestedParticipants,
                ':booking_date' => $today,
                ':unit_price' => $unitPriceFormatted,
                ':total_amount' => $totalAmountFormatted,
                ':booking_status' => 'Pending',
                ':payment_status' => 'Unpaid',
                ':notes' => $notes,
            ]);

            $this->syncScheduleBookedParticipants($pdo, (string) $schedule['id']);
            $pdo->commit();
        } catch (PDOException $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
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

        $created = $this->findOwnedBookingById($pdo, $id, $touristId);

        return Response::success('Booking created successfully. Contact the Admin or Manager to complete manual payment and receive your downloadable ticket.', [
            'booking' => $created,
        ], 201);
    }

    /**
     * GET /api/v1/tourist/bookings/{id}/ticket
     * Returns the generated e-ticket for a paid, non-cancelled booking owned by the tourist.
     */
    public function ticket(Request $request): Response
    {
        $touristId = $this->getAuthenticatedTouristId($request);
        if ($touristId === null) {
            return Response::error('Tourist authentication required.', 401);
        }

        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid booking ID.', 400);
        }

        $pdo = $this->database->getConnection();
        $existsStmt = $pdo->prepare(
            'SELECT id, booking_status, payment_status, ticket_number
             FROM bookings
             WHERE id = :id AND tourist_id = :tourist_id
             LIMIT 1'
        );
        $existsStmt->execute([':id' => $id, ':tourist_id' => $touristId]);
        $row = $existsStmt->fetch();

        if (!is_array($row)) {
            return Response::error('Booking not found.', 404);
        }

        if ((string) $row['booking_status'] === 'Cancelled') {
            return Response::error('Cancelled bookings do not have an active ticket.', 409);
        }

        if ($row['ticket_number'] === null || (string) $row['ticket_number'] === '') {
            return Response::error('Ticket not yet generated. Once the Admin or Manager confirms your payment, your downloadable ticket will be ready.', 409);
        }

        $ticket = $this->buildTicketPayload($pdo, $id, $touristId);

        return Response::success('Ticket retrieved successfully.', [
            'ticket' => $ticket,
        ]);
    }

    /**
     * POST /api/v1/tourist/bookings/{id}/cancel
     * Cancels an owned upcoming booking strictly before its departure date.
     * Releases seats atomically while preserving all payment and refund records.
     */
    public function cancel(Request $request): Response
    {
        $touristId = $this->getAuthenticatedTouristId($request);
        if ($touristId === null) {
            return Response::error('Tourist authentication required.', 401);
        }

        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid booking ID.', 400);
        }

        $today = date('Y-m-d');
        $pdo = $this->database->getConnection();
        $pdo->beginTransaction();

        try {
            // 1. Lock booking row with ownership enforced in SQL.
            $lockStmt = $pdo->prepare(
                'SELECT id, schedule_id, participants, booking_status, payment_status
                 FROM bookings
                 WHERE id = :id AND tourist_id = :tourist_id
                 FOR UPDATE'
            );
            $lockStmt->execute([
                ':id' => $id,
                ':tourist_id' => $touristId,
            ]);
            $booking = $lockStmt->fetch();

            if (!is_array($booking)) {
                $pdo->rollBack();
                return Response::error('Booking not found.', 404);
            }

            // 2. Lock linked schedule row.
            $scheduleId = (string) $booking['schedule_id'];
            $schedStmt = $pdo->prepare(
                'SELECT id, departure_date, return_date, status
                 FROM tour_schedules
                 WHERE id = :id
                 FOR UPDATE'
            );
            $schedStmt->execute([':id' => $scheduleId]);
            $schedule = $schedStmt->fetch();

            if (!is_array($schedule)) {
                $pdo->rollBack();
                return Response::error('Linked tour schedule could not be found.', 409);
            }

            $previousStatus = (string) $booking['booking_status'];
            $scheduleStatus = (string) $schedule['status'];
            $departureDate = (string) $schedule['departure_date'];

            // 3. Enforce cancellation rules.
            if ($previousStatus === 'Cancelled') {
                $pdo->rollBack();
                return Response::error('This booking is already cancelled.', 409);
            }

            if (!in_array($previousStatus, self::CANCELLABLE_BOOKING_STATUSES, true)) {
                $pdo->rollBack();
                return Response::error(
                    sprintf('%s bookings cannot be cancelled.', $previousStatus),
                    409
                );
            }

            if ($scheduleStatus !== 'Upcoming') {
                $pdo->rollBack();
                return Response::error(
                    sprintf('This booking cannot be cancelled because the tour schedule is %s.', $scheduleStatus),
                    409
                );
            }

            if ($departureDate <= $today) {
                $pdo->rollBack();
                return Response::error(
                    'Bookings cannot be cancelled on or after the departure date. Please contact support for assistance.',
                    409
                );
            }

            // 4. Transition ONLY booking_status to Cancelled; preserve payment_status & ledger.
            $updStmt = $pdo->prepare(
                'UPDATE bookings
                 SET booking_status = :booking_status
                 WHERE id = :id AND tourist_id = :tourist_id'
            );
            $updStmt->execute([
                ':booking_status' => 'Cancelled',
                ':id' => $id,
                ':tourist_id' => $touristId,
            ]);

            // 5. Recalculate schedule occupancy to release reserved seats exactly once.
            $this->syncScheduleBookedParticipants($pdo, $scheduleId);
            $releasedSeats = (int) $booking['participants'];

            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        $updated = $this->findOwnedBookingById($pdo, $id, $touristId);

        return Response::success('Booking cancelled successfully.', [
            'booking' => $updated,
            'cancellation' => [
                'previous_status' => $previousStatus,
                'released_seats' => $releasedSeats,
                'automatic_refund' => false,
                'refund_note' => 'Payments are not refunded automatically. Any eligible refund is processed manually by our team.',
            ],
        ]);
    }

    /**
     * Authoritative occupancy formula shared with BookingController and TourScheduleController.
     */
    private function calculateScheduleOccupancy(PDO $pdo, string $scheduleId): int
    {
        $stmt = $pdo->prepare(
            "SELECT COALESCE(SUM(CASE WHEN booking_status <> 'Cancelled' THEN participants ELSE 0 END), 0)
             FROM bookings
             WHERE schedule_id = :schedule_id"
        );
        $stmt->execute([':schedule_id' => $scheduleId]);
        return (int) $stmt->fetchColumn();
    }

    private function syncScheduleBookedParticipants(PDO $pdo, string $scheduleId): int
    {
        $booked = $this->calculateScheduleOccupancy($pdo, $scheduleId);
        $stmt = $pdo->prepare('UPDATE tour_schedules SET booked_participants = :booked WHERE id = :id');
        $stmt->execute([':booked' => $booked, ':id' => $scheduleId]);
        return $booked;
    }

    /**
     * @return array<string, mixed>|null
     */
    private function findOwnedBookingById(PDO $pdo, string $id, string $touristId): ?array
    {
        $stmt = $pdo->prepare(
            "SELECT b.id, b.schedule_id, b.customer_name, b.customer_email, b.customer_phone,
                    b.participants, b.booking_date, b.unit_price, b.total_amount,
                    b.booking_status, b.payment_status, b.ticket_number,
                    b.ticket_issued_at, b.notes, b.created_at, b.updated_at,
                    s.departure_date, s.return_date, s.status AS schedule_status,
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
             WHERE b.id = :id AND b.tourist_id = :tourist_id
             LIMIT 1"
        );
        $stmt->execute([
            ':id' => $id,
            ':tourist_id' => $touristId,
        ]);
        $row = $stmt->fetch();

        return is_array($row) ? $this->formatBooking($row, date('Y-m-d')) : null;
    }

    /**
     * Safe tourist-facing booking DTO (excludes internal staff notes, auth data, and other tourists' counts).
     *
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function formatBooking(array $row, string $today): array
    {
        $totalAmount = round((float) $row['total_amount'], 2);
        $totalPaid = round((float) ($row['total_paid'] ?? 0), 2);
        $totalRefunded = round((float) ($row['total_refunded'] ?? 0), 2);
        $netCollected = round($totalPaid - $totalRefunded, 2);
        $bookingStatus = (string) $row['booking_status'];
        $scheduleStatus = (string) $row['schedule_status'];
        $departureDate = (string) $row['departure_date'];

        $outstandingBalance = $bookingStatus === 'Cancelled'
            ? 0.00
            : round(max(0.0, $totalAmount - $netCollected), 2);

        $canCancel = in_array($bookingStatus, self::CANCELLABLE_BOOKING_STATUSES, true)
            && $scheduleStatus === 'Upcoming'
            && $departureDate > $today;

        $ticketNumber = $row['ticket_number'] !== null ? (string) $row['ticket_number'] : null;
        $ticketIssuedAt = $row['ticket_issued_at'] !== null ? (string) $row['ticket_issued_at'] : null;
        $hasTicket = $ticketNumber !== null && $ticketNumber !== '' && $bookingStatus !== 'Cancelled';
        $needsManualPayment = !in_array($bookingStatus, ['Cancelled', 'Completed'], true)
            && $outstandingBalance > 0
            && (string) $row['payment_status'] !== 'Paid';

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
            'booking_status' => $bookingStatus,
            'payment_status' => (string) $row['payment_status'],
            'ticket_number' => $ticketNumber,
            'ticket_issued_at' => $ticketIssuedAt,
            'notes' => $row['notes'] !== null ? (string) $row['notes'] : null,
            'can_cancel' => $canCancel,
            'has_ticket' => $hasTicket,
            'payment_contacts' => $needsManualPayment ? $this->paymentContacts : [],
            'payment_summary' => [
                'payments_count' => (int) ($row['payments_count'] ?? 0),
                'total_paid' => $totalPaid,
                'total_refunded' => $totalRefunded,
                'net_collected' => $netCollected,
                'outstanding_balance' => $outstandingBalance,
            ],
            'schedule' => [
                'id' => (string) $row['schedule_id'],
                'departure_date' => $departureDate,
                'return_date' => (string) $row['return_date'],
                'status' => $scheduleStatus,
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

    private function getAuthenticatedTouristId(Request $request): ?string
    {
        $tourist = $request->getTourist();
        if (!is_array($tourist) || !isset($tourist['id']) || !is_string($tourist['id']) || $tourist['id'] === '') {
            return null;
        }

        return $tourist['id'];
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

    private function isForeignKeyConstraintError(PDOException $e): bool
    {
        $sqlState = (string) $e->getCode();
        $driverCode = isset($e->errorInfo[1]) ? (int) $e->errorInfo[1] : 0;
        return $sqlState === '23000' && in_array($driverCode, [1451, 1452], true);
    }

    /**
     * Filters configured manual-payment contacts strictly to Admin and Manager.
     *
     * @param array<int, array<string, mixed>> $contacts
     * @return array<int, array{role: string, name: string, phone: string}>
     */
    private function normalizePaymentContacts(array $contacts): array
    {
        $normalized = [];
        foreach ($contacts as $contact) {
            if (!is_array($contact)) {
                continue;
            }
            $role = trim((string) ($contact['role'] ?? ''));
            if (!in_array($role, ['Admin', 'Manager'], true)) {
                continue;
            }
            $phone = trim((string) ($contact['phone'] ?? ''));
            if ($phone === '') {
                continue;
            }
            $normalized[] = [
                'role' => $role,
                'name' => trim((string) ($contact['name'] ?? $role)),
                'phone' => $phone,
            ];
        }
        return $normalized;
    }

    /**
     * @return array<string, mixed>|null
     */
    private function buildTicketPayload(PDO $pdo, string $bookingId, string $touristId): ?array
    {
        $stmt = $pdo->prepare(
            "SELECT b.id, b.schedule_id, b.customer_name, b.customer_email, b.customer_phone,
                    b.participants, b.booking_date, b.unit_price, b.total_amount,
                    b.booking_status, b.payment_status,
                    b.ticket_number, b.ticket_issued_at, b.notes,
                    s.departure_date, s.return_date, s.status AS schedule_status,
                    p.id AS package_id, p.name AS package_name, p.duration_days AS package_duration_days,
                    g.full_name AS guide_name
             FROM bookings b
             INNER JOIN tour_schedules s ON s.id = b.schedule_id
             INNER JOIN tour_packages p ON p.id = s.package_id
             LEFT JOIN tour_guides g ON g.id = s.guide_id
             WHERE b.id = :id AND b.tourist_id = :tourist_id
             LIMIT 1"
        );
        $stmt->execute([':id' => $bookingId, ':tourist_id' => $touristId]);
        $row = $stmt->fetch();

        if (!is_array($row) || $row['ticket_number'] === null || (string) $row['ticket_number'] === '') {
            return null;
        }

        $destStmt = $pdo->prepare(
            'SELECT d.name
             FROM package_destinations pd
             INNER JOIN destinations d ON d.id = pd.destination_id
             WHERE pd.package_id = :package_id
             ORDER BY pd.stop_order ASC, d.name ASC'
        );
        $destStmt->execute([':package_id' => (string) $row['package_id']]);
        $destinations = array_values(array_map('strval', $destStmt->fetchAll(PDO::FETCH_COLUMN)));

        $payStmt = $pdo->prepare(
            "SELECT transaction_reference, amount, payment_method, payment_status, paid_at
             FROM booking_payments
             WHERE booking_id = :booking_id AND payment_type = 'Payment' AND payment_status = 'Completed'
             ORDER BY paid_at DESC, id DESC
             LIMIT 1"
        );
        $payStmt->execute([':booking_id' => $bookingId]);
        $paymentRow = $payStmt->fetch();

        $ticketNumber = (string) $row['ticket_number'];
        $verificationCode = strtoupper(substr(hash('sha256', $ticketNumber . '|' . $bookingId), 0, 12));

        return [
            'ticket_number' => $ticketNumber,
            'issued_at' => $row['ticket_issued_at'] !== null ? (string) $row['ticket_issued_at'] : null,
            'verification_code' => $verificationCode,
            'booking_id' => (string) $row['id'],
            'booking_status' => (string) $row['booking_status'],
            'payment_status' => (string) $row['payment_status'],
            'booking_date' => (string) $row['booking_date'],
            'participants' => (int) $row['participants'],
            'unit_price' => round((float) $row['unit_price'], 2),
            'total_amount' => round((float) $row['total_amount'], 2),
            'notes' => $row['notes'] !== null ? (string) $row['notes'] : null,
            'traveler' => [
                'full_name' => (string) $row['customer_name'],
                'email' => (string) $row['customer_email'],
                'phone' => (string) $row['customer_phone'],
            ],
            'tour' => [
                'package_id' => (string) $row['package_id'],
                'package_name' => (string) $row['package_name'],
                'duration_days' => (int) $row['package_duration_days'],
                'destinations' => $destinations,
                'guide_name' => $row['guide_name'] !== null ? (string) $row['guide_name'] : 'Assigned before departure',
                'departure_date' => (string) $row['departure_date'],
                'return_date' => (string) $row['return_date'],
                'schedule_status' => (string) $row['schedule_status'],
            ],
            'payment' => is_array($paymentRow) ? [
                'transaction_reference' => (string) $paymentRow['transaction_reference'],
                'payment_method' => (string) $paymentRow['payment_method'],
                'amount' => round((float) $paymentRow['amount'], 2),
                'paid_at' => (string) $paymentRow['paid_at'],
            ] : null,
        ];
    }
}
