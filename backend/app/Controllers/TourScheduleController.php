<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Database;
use App\Core\Permissions;
use App\Core\Request;
use App\Core\Response;
use App\Core\Validator;
use DateTimeImmutable;
use PDO;
use PDOException;

/**
 * Tour Scheduling REST API Controller (Milestone 16).
 * Enforces guide overlap prevention (with row locking inside transactions),
 * package capacity bounds, live booking-derived occupancy, safe deletion checks,
 * and strict Tour Guide own-schedule scoping.
 */
final class TourScheduleController
{
    private const DEFAULT_PAGE = 1;
    private const DEFAULT_PER_PAGE = 10;
    private const MAX_PER_PAGE = 100;

    private const VALID_STATUSES = ['Upcoming', 'Ongoing', 'Completed', 'Cancelled'];

    /** @var array<string, string> Explicit whitelist of sortable columns */
    private const SORT_COLUMNS = [
        'id' => 's.id',
        'departure_date' => 's.departure_date',
        'return_date' => 's.return_date',
        'max_participants' => 's.max_participants',
        'booked_participants' => 'calc_booked_participants',
        'status' => 's.status',
        'created_at' => 's.created_at',
        'updated_at' => 's.updated_at',
        'package_name' => 'p.name',
        'guide_name' => 'g.full_name',
    ];

    private Database $database;
    private Validator $validator;

    public function __construct(Database $database, ?Validator $validator = null)
    {
        $this->database = $database;
        $this->validator = $validator ?? new Validator();
    }

    /**
     * GET /api/v1/schedules
     * Admin & Manager see all schedules; Tour Guide sees ONLY their own assigned schedules.
     */
    public function index(Request $request): Response
    {
        $user = $request->getUser();
        if (!is_array($user)) {
            return Response::error('Authentication required.', 401);
        }

        $role = (string) ($user['role'] ?? '');
        $canManageAll = Permissions::hasPermission($role, 'manage_schedules');
        $canViewOwn = Permissions::hasPermission($role, 'view_assigned_schedules');

        if (!$canManageAll && !$canViewOwn) {
            return Response::error('Forbidden: insufficient permissions for this action.', 403);
        }

        $authGuideId = isset($user['guide_id']) && is_string($user['guide_id']) && $user['guide_id'] !== ''
            ? $user['guide_id']
            : null;

        $pageParam = $request->getQueryParam('page');
        $perPageParam = $request->getQueryParam('per_page');
        $searchParam = trim((string) ($request->getQueryParam('search', '') ?? ''));
        $packageParam = trim((string) ($request->getQueryParam('package_id', '') ?? ''));
        $guideParam = trim((string) ($request->getQueryParam('guide_id', '') ?? ''));
        $statusParam = trim((string) ($request->getQueryParam('status', '') ?? ''));
        $dateFromParam = trim((string) ($request->getQueryParam('date_from', '') ?? ''));
        $dateToParam = trim((string) ($request->getQueryParam('date_to', '') ?? ''));
        $sortParam = strtolower(trim((string) ($request->getQueryParam('sort', 'departure_date') ?? 'departure_date')));
        $orderParam = strtolower(trim((string) ($request->getQueryParam('order', 'asc') ?? 'asc')));

        // Tour Guide can never query another guide's schedules via query parameters.
        if (!$canManageAll) {
            if ($guideParam !== '' && $guideParam !== $authGuideId) {
                return Response::error('Forbidden: tour guides may only view their own assigned schedules.', 403);
            }
            if ($authGuideId === null) {
                return Response::success('Tour schedules retrieved successfully.', [
                    'items' => [],
                    'pagination' => [
                        'page' => 1,
                        'per_page' => self::DEFAULT_PER_PAGE,
                        'total' => 0,
                        'total_pages' => 0,
                        'has_next' => false,
                        'has_prev' => false,
                    ],
                    'filters' => [
                        'search' => null,
                        'package_id' => null,
                        'guide_id' => null,
                        'status' => null,
                        'date_from' => null,
                        'date_to' => null,
                        'sort' => 'departure_date',
                        'order' => 'asc',
                    ],
                ]);
            }
            $effectiveGuideFilter = $authGuideId;
        } else {
            $effectiveGuideFilter = $guideParam !== '' ? $guideParam : null;
        }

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

        if ($statusParam !== '' && !in_array($statusParam, self::VALID_STATUSES, true)) {
            $errors['status'] = ['The status filter must be Upcoming, Ongoing, Completed, or Cancelled.'];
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
            $whereClauses[] = "(s.id LIKE :search_id ESCAPE '\\\\' OR p.name LIKE :search_pkg ESCAPE '\\\\' OR g.full_name LIKE :search_guide ESCAPE '\\\\')";
            $params[':search_id'] = ['value' => $likeValue, 'type' => PDO::PARAM_STR];
            $params[':search_pkg'] = ['value' => $likeValue, 'type' => PDO::PARAM_STR];
            $params[':search_guide'] = ['value' => $likeValue, 'type' => PDO::PARAM_STR];
        }

        if ($packageParam !== '') {
            $whereClauses[] = 's.package_id = :package_id';
            $params[':package_id'] = ['value' => $packageParam, 'type' => PDO::PARAM_STR];
        }

        if ($effectiveGuideFilter !== null) {
            $whereClauses[] = 's.guide_id = :guide_id';
            $params[':guide_id'] = ['value' => $effectiveGuideFilter, 'type' => PDO::PARAM_STR];
        }

        if ($statusParam !== '') {
            $whereClauses[] = 's.status = :status';
            $params[':status'] = ['value' => $statusParam, 'type' => PDO::PARAM_STR];
        }

        if ($dateFromParam !== '') {
            $whereClauses[] = 's.departure_date >= :date_from';
            $params[':date_from'] = ['value' => $dateFromParam, 'type' => PDO::PARAM_STR];
        }

        if ($dateToParam !== '') {
            $whereClauses[] = 's.departure_date <= :date_to';
            $params[':date_to'] = ['value' => $dateToParam, 'type' => PDO::PARAM_STR];
        }

        $whereSql = $whereClauses !== [] ? (' WHERE ' . implode(' AND ', $whereClauses)) : '';
        $sortColumn = self::SORT_COLUMNS[$sortParam];
        $sortDirection = strtoupper($orderParam) === 'DESC' ? 'DESC' : 'ASC';
        $offset = ($page - 1) * $perPage;

        $pdo = $this->database->getConnection();

        $countSql = 'SELECT COUNT(*)
                     FROM tour_schedules s
                     INNER JOIN tour_packages p ON p.id = s.package_id
                     INNER JOIN tour_guides g ON g.id = s.guide_id' . $whereSql;
        $countStmt = $pdo->prepare($countSql);
        foreach ($params as $key => $spec) {
            $countStmt->bindValue($key, $spec['value'], $spec['type']);
        }
        $countStmt->execute();
        $total = (int) $countStmt->fetchColumn();

        $sql = "SELECT s.id, s.package_id, s.guide_id, s.departure_date, s.return_date,
                       s.max_participants, s.booked_participants, s.status, s.notes,
                       s.created_at, s.updated_at,
                       p.name AS package_name, p.duration_days AS package_duration_days,
                       p.price AS package_price, p.max_participants AS package_max_participants,
                       p.status AS package_status,
                       g.full_name AS guide_name, g.email AS guide_email,
                       g.phone AS guide_phone, g.availability AS guide_availability,
                       g.status AS guide_status,
                       (SELECT COUNT(*) FROM bookings b WHERE b.schedule_id = s.id) AS booking_count,
                       (SELECT COALESCE(SUM(CASE WHEN b2.booking_status <> 'Cancelled' THEN b2.participants ELSE 0 END), 0)
                        FROM bookings b2 WHERE b2.schedule_id = s.id) AS calc_booked_participants
                FROM tour_schedules s
                INNER JOIN tour_packages p ON p.id = s.package_id
                INNER JOIN tour_guides g ON g.id = s.guide_id"
            . $whereSql
            . " ORDER BY {$sortColumn} {$sortDirection}, s.id ASC"
            . ' LIMIT :limit OFFSET :offset';

        $stmt = $pdo->prepare($sql);
        foreach ($params as $key => $spec) {
            $stmt->bindValue($key, $spec['value'], $spec['type']);
        }
        $stmt->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
        $stmt->execute();

        $items = array_map([$this, 'formatSchedule'], $stmt->fetchAll());
        $totalPages = $total > 0 ? (int) ceil($total / $perPage) : 0;

        return Response::success('Tour schedules retrieved successfully.', [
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
                'package_id' => $packageParam !== '' ? $packageParam : null,
                'guide_id' => $effectiveGuideFilter,
                'status' => $statusParam !== '' ? $statusParam : null,
                'date_from' => $dateFromParam !== '' ? $dateFromParam : null,
                'date_to' => $dateToParam !== '' ? $dateToParam : null,
                'sort' => $sortParam,
                'order' => $orderParam,
            ],
        ]);
    }

    /**
     * GET /api/v1/schedules/{id}
     * Admin & Manager can view any schedule; Tour Guide can ONLY view their own (403 otherwise).
     */
    public function show(Request $request): Response
    {
        $user = $request->getUser();
        if (!is_array($user)) {
            return Response::error('Authentication required.', 401);
        }

        $role = (string) ($user['role'] ?? '');
        $canManageAll = Permissions::hasPermission($role, 'manage_schedules');
        $canViewOwn = Permissions::hasPermission($role, 'view_assigned_schedules');

        if (!$canManageAll && !$canViewOwn) {
            return Response::error('Forbidden: insufficient permissions for this action.', 403);
        }

        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid schedule ID.', 400);
        }

        $pdo = $this->database->getConnection();
        $schedule = $this->findScheduleById($pdo, $id);
        if ($schedule === null) {
            return Response::error('Tour schedule not found.', 404);
        }

        if (!$canManageAll) {
            $authGuideId = isset($user['guide_id']) && is_string($user['guide_id']) ? $user['guide_id'] : '';
            if ($authGuideId === '' || $schedule['guide_id'] !== $authGuideId) {
                return Response::error('Forbidden: you may only view your own assigned schedules.', 403);
            }
        }

        $schedule['booking_summary'] = $this->fetchBookingSummary($pdo, $id);

        return Response::success('Tour schedule retrieved successfully.', [
            'schedule' => $schedule,
        ]);
    }

    /**
     * GET /api/v1/guide/packages
     * Read-only list of unique tour packages assigned to the authenticated Tour Guide,
     * including destinations, day-by-day itinerary, and the guide's own departures.
     */
    public function assignedPackages(Request $request): Response
    {
        $user = $request->getUser();
        if (!is_array($user)) {
            return Response::error('Authentication required.', 401);
        }

        $role = (string) ($user['role'] ?? '');
        if (!Permissions::hasPermission($role, 'view_assigned_schedules')) {
            return Response::error('Forbidden: insufficient permissions for this action.', 403);
        }

        $authGuideId = isset($user['guide_id']) && is_string($user['guide_id']) && $user['guide_id'] !== ''
            ? $user['guide_id']
            : null;

        if ($authGuideId === null) {
            return Response::success('Assigned packages retrieved successfully.', [
                'items' => [],
            ]);
        }

        $pdo = $this->database->getConnection();

        $schedStmt = $pdo->prepare(
            "SELECT s.id, s.package_id, s.departure_date, s.return_date,
                    s.max_participants, s.booked_participants, s.status, s.notes,
                    (SELECT COALESCE(SUM(CASE WHEN b2.booking_status <> 'Cancelled' THEN b2.participants ELSE 0 END), 0)
                     FROM bookings b2 WHERE b2.schedule_id = s.id) AS calc_booked_participants
             FROM tour_schedules s
             WHERE s.guide_id = :guide_id
             ORDER BY s.departure_date ASC, s.id ASC"
        );
        $schedStmt->execute([':guide_id' => $authGuideId]);
        $schedRows = $schedStmt->fetchAll();

        if ($schedRows === []) {
            return Response::success('Assigned packages retrieved successfully.', [
                'items' => [],
            ]);
        }

        $schedulesByPkg = [];
        $pkgIds = [];
        foreach ($schedRows as $sr) {
            $pid = (string) $sr['package_id'];
            if (!isset($schedulesByPkg[$pid])) {
                $schedulesByPkg[$pid] = [];
                $pkgIds[] = $pid;
            }
            $maxP = (int) $sr['max_participants'];
            $bookedP = (int) ($sr['calc_booked_participants'] ?? $sr['booked_participants'] ?? 0);
            $schedulesByPkg[$pid][] = [
                'id' => (string) $sr['id'],
                'departure_date' => (string) $sr['departure_date'],
                'return_date' => (string) $sr['return_date'],
                'max_participants' => $maxP,
                'booked_participants' => $bookedP,
                'available_spaces' => max(0, $maxP - $bookedP),
                'status' => (string) $sr['status'],
                'notes' => $sr['notes'] !== null ? (string) $sr['notes'] : null,
            ];
        }

        $placeholders = implode(', ', array_fill(0, count($pkgIds), '?'));

        $pkgStmt = $pdo->prepare(
            "SELECT id, name, short_description, full_description, cover_image,
                    duration_days, max_participants, status
             FROM tour_packages
             WHERE id IN ({$placeholders})
             ORDER BY name ASC"
        );
        $pkgStmt->execute($pkgIds);
        $pkgRows = $pkgStmt->fetchAll();

        $destStmt = $pdo->prepare(
            "SELECT pd.package_id, pd.stop_order, d.id, d.name, d.city, d.region, d.image_path
             FROM package_destinations pd
             INNER JOIN destinations d ON d.id = pd.destination_id
             WHERE pd.package_id IN ({$placeholders})
             ORDER BY pd.package_id ASC, pd.stop_order ASC, d.name ASC"
        );
        $destStmt->execute($pkgIds);
        $destByPkg = [];
        foreach ($destStmt->fetchAll() as $dr) {
            $destByPkg[(string) $dr['package_id']][] = [
                'id' => (string) $dr['id'],
                'name' => (string) $dr['name'],
                'city' => (string) $dr['city'],
                'region' => (string) $dr['region'],
                'image_path' => (string) $dr['image_path'],
                'stop_order' => (int) $dr['stop_order'],
            ];
        }

        $itinStmt = $pdo->prepare(
            "SELECT pi.package_id, pi.day_number, pi.title, pi.description,
                    pi.destination_id, d.name AS destination_name
             FROM package_itineraries pi
             LEFT JOIN destinations d ON d.id = pi.destination_id
             WHERE pi.package_id IN ({$placeholders})
             ORDER BY pi.package_id ASC, pi.day_number ASC, pi.id ASC"
        );
        $itinStmt->execute($pkgIds);
        $itinByPkg = [];
        foreach ($itinStmt->fetchAll() as $ir) {
            $itinByPkg[(string) $ir['package_id']][] = [
                'day_number' => (int) $ir['day_number'],
                'title' => (string) $ir['title'],
                'description' => (string) $ir['description'],
                'destination_id' => $ir['destination_id'] !== null ? (string) $ir['destination_id'] : null,
                'destination_name' => $ir['destination_name'] !== null ? (string) $ir['destination_name'] : null,
            ];
        }

        $items = array_map(static function (array $pkg) use ($destByPkg, $itinByPkg, $schedulesByPkg): array {
            $pid = (string) $pkg['id'];
            $assignedSchedules = $schedulesByPkg[$pid] ?? [];
            $destinations = $destByPkg[$pid] ?? [];
            $itinerary = $itinByPkg[$pid] ?? [];
            return [
                'id' => $pid,
                'name' => (string) $pkg['name'],
                'short_description' => (string) $pkg['short_description'],
                'full_description' => (string) $pkg['full_description'],
                'cover_image' => (string) $pkg['cover_image'],
                'duration_days' => (int) $pkg['duration_days'],
                'max_participants' => (int) $pkg['max_participants'],
                'status' => (string) $pkg['status'],
                'destinations' => $destinations,
                'destination_count' => count($destinations),
                'itinerary' => $itinerary,
                'itinerary_count' => count($itinerary),
                'assigned_schedules' => $assignedSchedules,
                'departure_count' => count($assignedSchedules),
            ];
        }, $pkgRows);

        return Response::success('Assigned packages retrieved successfully.', [
            'items' => $items,
        ]);
    }

    /**
     * POST /api/v1/schedules
     * Admin & Manager only (enforced by RoleMiddleware).
     */
    public function store(Request $request): Response
    {
        $body = $request->getBody();
        $normalized = $this->normalizeCreatePayload($body);
        $errors = $this->validateScheduleFields($normalized, true);

        if ($errors !== []) {
            return Response::error('Validation failed.', 422, ['errors' => $errors]);
        }

        $pdo = $this->database->getConnection();
        $pdo->beginTransaction();

        try {
            $pkgStmt = $pdo->prepare(
                'SELECT id, name, max_participants, status FROM tour_packages WHERE id = :id FOR UPDATE'
            );
            $pkgStmt->execute([':id' => (string) $normalized['package_id']]);
            $package = $pkgStmt->fetch();

            if (!is_array($package)) {
                $pdo->rollBack();
                return Response::error('Referenced tour package does not exist.', 422);
            }

            $guideStmt = $pdo->prepare(
                'SELECT id, full_name, status FROM tour_guides WHERE id = :id FOR UPDATE'
            );
            $guideStmt->execute([':id' => (string) $normalized['guide_id']]);
            $guide = $guideStmt->fetch();

            if (!is_array($guide)) {
                $pdo->rollBack();
                return Response::error('Referenced tour guide does not exist.', 422);
            }

            if ((string) $guide['status'] !== 'Active') {
                $pdo->rollBack();
                return Response::error('Cannot assign an inactive tour guide to a schedule.', 422);
            }

            $pkgCapacity = (int) $package['max_participants'];
            $maxParticipants = $normalized['max_participants'] !== null
                ? (int) $normalized['max_participants']
                : $pkgCapacity;

            if ($maxParticipants < 1 || $maxParticipants > $pkgCapacity) {
                $pdo->rollBack();
                return Response::error(
                    sprintf('max_participants must be between 1 and the package capacity (%d).', $pkgCapacity),
                    422,
                    ['errors' => ['max_participants' => [sprintf('Must be between 1 and %d.', $pkgCapacity)]]]
                );
            }

            // Check overlap only when the new schedule itself is not Cancelled.
            if ($normalized['status'] !== 'Cancelled') {
                $conflict = $this->findOverlappingSchedule(
                    $pdo,
                    (string) $normalized['guide_id'],
                    (string) $normalized['departure_date'],
                    (string) $normalized['return_date'],
                    null
                );

                if ($conflict !== null) {
                    $pdo->rollBack();
                    return Response::error(
                        sprintf(
                            'Guide is already assigned to overlapping schedule %s (%s to %s).',
                            $conflict['id'],
                            $conflict['departure_date'],
                            $conflict['return_date']
                        ),
                        409,
                        ['conflicting_schedule' => $conflict]
                    );
                }
            }

            $id = $normalized['id'] ?? $this->generateUniqueId($pdo, (string) $normalized['departure_date']);

            $insStmt = $pdo->prepare(
                'INSERT INTO tour_schedules
                    (id, package_id, guide_id, departure_date, return_date, max_participants, booked_participants, status, notes)
                 VALUES
                    (:id, :package_id, :guide_id, :departure_date, :return_date, :max_participants, 0, :status, :notes)'
            );
            $insStmt->execute([
                ':id' => $id,
                ':package_id' => $normalized['package_id'],
                ':guide_id' => $normalized['guide_id'],
                ':departure_date' => $normalized['departure_date'],
                ':return_date' => $normalized['return_date'],
                ':max_participants' => $maxParticipants,
                ':status' => $normalized['status'],
                ':notes' => $normalized['notes'],
            ]);

            $pdo->commit();
        } catch (PDOException $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }

            if ($this->isDuplicateConstraintError($e)) {
                return Response::error('A tour schedule with this ID already exists.', 409);
            }
            if ($this->isForeignKeyConstraintError($e)) {
                return Response::error('Referenced package or guide does not exist.', 422);
            }
            throw $e;
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        $created = $this->findScheduleById($pdo, $id);
        if ($created !== null) {
            $created['booking_summary'] = $this->fetchBookingSummary($pdo, $id);
        }

        return Response::success('Tour schedule created successfully.', [
            'schedule' => $created,
        ], 201);
    }

    /**
     * PUT /api/v1/schedules/{id}
     * Admin & Manager only (enforced by RoleMiddleware).
     */
    public function update(Request $request): Response
    {
        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid schedule ID.', 400);
        }

        $body = $request->getBody();
        if ($body === []) {
            return Response::error('At least one updatable field is required.', 422);
        }

        $pdo = $this->database->getConnection();
        $pdo->beginTransaction();

        try {
            $lockStmt = $pdo->prepare('SELECT * FROM tour_schedules WHERE id = :id FOR UPDATE');
            $lockStmt->execute([':id' => $id]);
            $existing = $lockStmt->fetch();

            if (!is_array($existing)) {
                $pdo->rollBack();
                return Response::error('Tour schedule not found.', 404);
            }

            $merged = [
                'id' => null,
                'package_id' => array_key_exists('package_id', $body)
                    ? $this->trimIfString($body['package_id'])
                    : (string) $existing['package_id'],
                'guide_id' => array_key_exists('guide_id', $body)
                    ? $this->trimIfString($body['guide_id'])
                    : (string) $existing['guide_id'],
                'departure_date' => array_key_exists('departure_date', $body)
                    ? $this->trimIfString($body['departure_date'])
                    : (string) $existing['departure_date'],
                'return_date' => array_key_exists('return_date', $body)
                    ? $this->trimIfString($body['return_date'])
                    : (string) $existing['return_date'],
                'max_participants' => array_key_exists('max_participants', $body)
                    ? $body['max_participants']
                    : (int) $existing['max_participants'],
                'status' => array_key_exists('status', $body)
                    ? $this->trimIfString($body['status'])
                    : (string) $existing['status'],
                'notes' => array_key_exists('notes', $body)
                    ? $this->nullableTrimmedString($body['notes'])
                    : ($existing['notes'] !== null ? (string) $existing['notes'] : null),
            ];

            $errors = $this->validateScheduleFields($merged, false);
            if ($errors !== []) {
                $pdo->rollBack();
                return Response::error('Validation failed.', 422, ['errors' => $errors]);
            }

            $bookingSummary = $this->fetchBookingSummary($pdo, $id);
            $changingPackage = (string) $merged['package_id'] !== (string) $existing['package_id'];

            if ($changingPackage && $bookingSummary['total_bookings'] > 0) {
                $pdo->rollBack();
                return Response::error(
                    'Cannot change package_id on a schedule that already has bookings.',
                    409,
                    ['booking_count' => $bookingSummary['total_bookings']]
                );
            }

            $pkgStmt = $pdo->prepare(
                'SELECT id, max_participants FROM tour_packages WHERE id = :id FOR UPDATE'
            );
            $pkgStmt->execute([':id' => (string) $merged['package_id']]);
            $package = $pkgStmt->fetch();

            if (!is_array($package)) {
                $pdo->rollBack();
                return Response::error('Referenced tour package does not exist.', 422);
            }

            $guideStmt = $pdo->prepare(
                'SELECT id, status FROM tour_guides WHERE id = :id FOR UPDATE'
            );
            $guideStmt->execute([':id' => (string) $merged['guide_id']]);
            $guide = $guideStmt->fetch();

            if (!is_array($guide)) {
                $pdo->rollBack();
                return Response::error('Referenced tour guide does not exist.', 422);
            }

            $changingGuide = (string) $merged['guide_id'] !== (string) $existing['guide_id'];
            if ($changingGuide && (string) $guide['status'] !== 'Active') {
                $pdo->rollBack();
                return Response::error('Cannot assign an inactive tour guide to a schedule.', 422);
            }

            $maxParticipants = (int) $merged['max_participants'];
            $pkgCapacity = (int) $package['max_participants'];
            if ($maxParticipants < 1 || $maxParticipants > $pkgCapacity) {
                $pdo->rollBack();
                return Response::error(
                    sprintf('max_participants must be between 1 and the package capacity (%d).', $pkgCapacity),
                    422,
                    ['errors' => ['max_participants' => [sprintf('Must be between 1 and %d.', $pkgCapacity)]]]
                );
            }

            $activeBooked = $bookingSummary['booked_participants'];
            if ($maxParticipants < $activeBooked) {
                $pdo->rollBack();
                return Response::error(
                    sprintf(
                        'Cannot reduce max_participants (%d) below already booked participants (%d).',
                        $maxParticipants,
                        $activeBooked
                    ),
                    409,
                    ['booked_participants' => $activeBooked]
                );
            }

            // Re-check guide overlap excluding the current schedule itself.
            if ($merged['status'] !== 'Cancelled') {
                $conflict = $this->findOverlappingSchedule(
                    $pdo,
                    (string) $merged['guide_id'],
                    (string) $merged['departure_date'],
                    (string) $merged['return_date'],
                    $id
                );

                if ($conflict !== null) {
                    $pdo->rollBack();
                    return Response::error(
                        sprintf(
                            'Guide is already assigned to overlapping schedule %s (%s to %s).',
                            $conflict['id'],
                            $conflict['departure_date'],
                            $conflict['return_date']
                        ),
                        409,
                        ['conflicting_schedule' => $conflict]
                    );
                }
            }

            $updStmt = $pdo->prepare(
                'UPDATE tour_schedules
                 SET package_id = :package_id,
                     guide_id = :guide_id,
                     departure_date = :departure_date,
                     return_date = :return_date,
                     max_participants = :max_participants,
                     booked_participants = :booked_participants,
                     status = :status,
                     notes = :notes
                 WHERE id = :id'
            );
            $updStmt->execute([
                ':package_id' => $merged['package_id'],
                ':guide_id' => $merged['guide_id'],
                ':departure_date' => $merged['departure_date'],
                ':return_date' => $merged['return_date'],
                ':max_participants' => $maxParticipants,
                ':booked_participants' => $activeBooked,
                ':status' => $merged['status'],
                ':notes' => $merged['notes'],
                ':id' => $id,
            ]);

            $pdo->commit();
        } catch (PDOException $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }

            if ($this->isForeignKeyConstraintError($e)) {
                return Response::error('Referenced package or guide does not exist.', 422);
            }
            throw $e;
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        $updated = $this->findScheduleById($pdo, $id);
        if ($updated !== null) {
            $updated['booking_summary'] = $this->fetchBookingSummary($pdo, $id);
        }

        return Response::success('Tour schedule updated successfully.', [
            'schedule' => $updated,
        ]);
    }

    /**
     * DELETE /api/v1/schedules/{id}
     * Atomic check rejecting deletion if any booking references this schedule (HTTP 409).
     */
    public function destroy(Request $request): Response
    {
        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid schedule ID.', 400);
        }

        $pdo = $this->database->getConnection();
        $pdo->beginTransaction();

        try {
            $lockStmt = $pdo->prepare('SELECT id FROM tour_schedules WHERE id = :id FOR UPDATE');
            $lockStmt->execute([':id' => $id]);
            if ($lockStmt->fetchColumn() === false) {
                $pdo->rollBack();
                return Response::error('Tour schedule not found.', 404);
            }

            $bkStmt = $pdo->prepare('SELECT COUNT(*) FROM bookings WHERE schedule_id = :id');
            $bkStmt->execute([':id' => $id]);
            $bookingCount = (int) $bkStmt->fetchColumn();

            if ($bookingCount > 0) {
                $pdo->rollBack();
                return Response::error(
                    sprintf(
                        'Cannot delete tour schedule because %d booking%s reference it.',
                        $bookingCount,
                        $bookingCount === 1 ? '' : 's'
                    ),
                    409,
                    ['booking_count' => $bookingCount]
                );
            }

            $delStmt = $pdo->prepare('DELETE FROM tour_schedules WHERE id = :id');
            $delStmt->execute([':id' => $id]);

            $pdo->commit();

            return Response::success('Tour schedule deleted successfully.', [
                'deleted' => true,
                'id' => $id,
            ]);
        } catch (PDOException $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }

            if ($this->isForeignKeyConstraintError($e)) {
                return Response::error(
                    'Cannot delete tour schedule because related bookings still reference it.',
                    409
                );
            }

            throw $e;
        }
    }

    /**
     * Checks for inclusive overlapping non-cancelled schedules for the same guide.
     *
     * @return array<string, string>|null
     */
    private function findOverlappingSchedule(
        PDO $pdo,
        string $guideId,
        string $departureDate,
        string $returnDate,
        ?string $excludeScheduleId
    ): ?array {
        $sql = "SELECT id, departure_date, return_date, status
                FROM tour_schedules
                WHERE guide_id = :guide_id
                  AND status <> 'Cancelled'
                  AND departure_date <= :return_date
                  AND return_date >= :departure_date";

        $params = [
            ':guide_id' => $guideId,
            ':departure_date' => $departureDate,
            ':return_date' => $returnDate,
        ];

        if ($excludeScheduleId !== null) {
            $sql .= ' AND id <> :exclude_id';
            $params[':exclude_id'] = $excludeScheduleId;
        }

        $sql .= ' LIMIT 1 FOR UPDATE';

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $row = $stmt->fetch();

        return is_array($row) ? [
            'id' => (string) $row['id'],
            'departure_date' => (string) $row['departure_date'],
            'return_date' => (string) $row['return_date'],
            'status' => (string) $row['status'],
        ] : null;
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

        $rawStatus = array_key_exists('status', $body) ? $this->trimIfString($body['status']) : 'Upcoming';

        return [
            'id' => $rawId,
            'package_id' => $this->trimIfString($body['package_id'] ?? null),
            'guide_id' => $this->trimIfString($body['guide_id'] ?? null),
            'departure_date' => $this->trimIfString($body['departure_date'] ?? null),
            'return_date' => $this->trimIfString($body['return_date'] ?? null),
            'max_participants' => array_key_exists('max_participants', $body) && $body['max_participants'] !== ''
                ? $body['max_participants']
                : null,
            'status' => $rawStatus === '' ? 'Upcoming' : $rawStatus,
            'notes' => array_key_exists('notes', $body) ? $this->nullableTrimmedString($body['notes']) : null,
        ];
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, array<int, string>>
     */
    private function validateScheduleFields(array $data, bool $isCreate): array
    {
        $rules = [
            'package_id' => 'required|string|maxLength:64',
            'guide_id' => 'required|string|maxLength:64',
            'departure_date' => 'required|string',
            'return_date' => 'required|string',
            'status' => 'required|string',
            'notes' => 'string|maxLength:2000',
        ];

        if ($isCreate && $data['id'] !== null) {
            $rules['id'] = 'string|minLength:2|maxLength:64';
        }

        if ($data['max_participants'] !== null) {
            $rules['max_participants'] = 'integer';
        }

        $this->validator->validate($data, $rules);
        $errors = $this->validator->errors();

        if ($isCreate && $data['id'] !== null && preg_match('/^[a-zA-Z0-9_-]+$/', (string) $data['id']) !== 1) {
            $errors['id'][] = 'The id field may only contain letters, numbers, hyphens, and underscores.';
        }

        if (!isset($errors['departure_date']) && !$this->isValidIsoDate((string) $data['departure_date'])) {
            $errors['departure_date'][] = 'The departure_date field must be a valid YYYY-MM-DD date.';
        }

        if (!isset($errors['return_date']) && !$this->isValidIsoDate((string) $data['return_date'])) {
            $errors['return_date'][] = 'The return_date field must be a valid YYYY-MM-DD date.';
        }

        if (
            !isset($errors['departure_date'])
            && !isset($errors['return_date'])
            && (string) $data['return_date'] < (string) $data['departure_date']
        ) {
            $errors['return_date'][] = 'The return_date cannot be earlier than departure_date.';
        }

        if ($data['max_participants'] !== null && !isset($errors['max_participants']) && (int) $data['max_participants'] < 1) {
            $errors['max_participants'][] = 'The max_participants field must be at least 1.';
        }

        if (!is_string($data['status']) || !in_array($data['status'], self::VALID_STATUSES, true)) {
            $errors['status'][] = 'The status field must be Upcoming, Ongoing, Completed, or Cancelled.';
        }

        return $errors;
    }

    /**
     * @return array<string, mixed>|null
     */
    private function findScheduleById(PDO $pdo, string $id): ?array
    {
        $stmt = $pdo->prepare(
            "SELECT s.id, s.package_id, s.guide_id, s.departure_date, s.return_date,
                    s.max_participants, s.booked_participants, s.status, s.notes,
                    s.created_at, s.updated_at,
                    p.name AS package_name, p.duration_days AS package_duration_days,
                    p.price AS package_price, p.max_participants AS package_max_participants,
                    p.status AS package_status,
                    g.full_name AS guide_name, g.email AS guide_email,
                    g.phone AS guide_phone, g.availability AS guide_availability,
                    g.status AS guide_status,
                    (SELECT COUNT(*) FROM bookings b WHERE b.schedule_id = s.id) AS booking_count,
                    (SELECT COALESCE(SUM(CASE WHEN b2.booking_status <> 'Cancelled' THEN b2.participants ELSE 0 END), 0)
                     FROM bookings b2 WHERE b2.schedule_id = s.id) AS calc_booked_participants
             FROM tour_schedules s
             INNER JOIN tour_packages p ON p.id = s.package_id
             INNER JOIN tour_guides g ON g.id = s.guide_id
             WHERE s.id = :id
             LIMIT 1"
        );
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();

        return is_array($row) ? $this->formatSchedule($row) : null;
    }

    /**
     * @return array<string, int>
     */
    private function fetchBookingSummary(PDO $pdo, string $scheduleId): array
    {
        $stmt = $pdo->prepare(
            "SELECT
                COUNT(*) AS total_bookings,
                COALESCE(SUM(CASE WHEN booking_status = 'Pending' THEN 1 ELSE 0 END), 0) AS pending_bookings,
                COALESCE(SUM(CASE WHEN booking_status = 'Confirmed' THEN 1 ELSE 0 END), 0) AS confirmed_bookings,
                COALESCE(SUM(CASE WHEN booking_status = 'Completed' THEN 1 ELSE 0 END), 0) AS completed_bookings,
                COALESCE(SUM(CASE WHEN booking_status = 'Cancelled' THEN 1 ELSE 0 END), 0) AS cancelled_bookings,
                COALESCE(SUM(CASE WHEN booking_status <> 'Cancelled' THEN participants ELSE 0 END), 0) AS booked_participants
             FROM bookings
             WHERE schedule_id = :schedule_id"
        );
        $stmt->execute([':schedule_id' => $scheduleId]);
        $row = $stmt->fetch();

        return [
            'total_bookings' => (int) ($row['total_bookings'] ?? 0),
            'pending_bookings' => (int) ($row['pending_bookings'] ?? 0),
            'confirmed_bookings' => (int) ($row['confirmed_bookings'] ?? 0),
            'completed_bookings' => (int) ($row['completed_bookings'] ?? 0),
            'cancelled_bookings' => (int) ($row['cancelled_bookings'] ?? 0),
            'booked_participants' => (int) ($row['booked_participants'] ?? 0),
        ];
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function formatSchedule(array $row): array
    {
        $maxParticipants = (int) $row['max_participants'];
        $bookedParticipants = (int) ($row['calc_booked_participants'] ?? $row['booked_participants'] ?? 0);
        $availableSpaces = max(0, $maxParticipants - $bookedParticipants);
        $occupancyPercent = $maxParticipants > 0
            ? (int) min(100, round(($bookedParticipants / $maxParticipants) * 100))
            : 0;

        return [
            'id' => (string) $row['id'],
            'package_id' => (string) $row['package_id'],
            'guide_id' => (string) $row['guide_id'],
            'departure_date' => (string) $row['departure_date'],
            'return_date' => (string) $row['return_date'],
            'max_participants' => $maxParticipants,
            'booked_participants' => $bookedParticipants,
            'available_spaces' => $availableSpaces,
            'occupancy_percent' => $occupancyPercent,
            'booking_count' => (int) ($row['booking_count'] ?? 0),
            'status' => (string) $row['status'],
            'notes' => $row['notes'] !== null ? (string) $row['notes'] : null,
            'package' => [
                'id' => (string) $row['package_id'],
                'name' => (string) $row['package_name'],
                'duration_days' => (int) $row['package_duration_days'],
                'price' => (float) $row['package_price'],
                'max_participants' => (int) $row['package_max_participants'],
                'status' => (string) $row['package_status'],
            ],
            'guide' => [
                'id' => (string) $row['guide_id'],
                'full_name' => (string) $row['guide_name'],
                'email' => (string) $row['guide_email'],
                'phone' => (string) $row['guide_phone'],
                'availability' => (string) $row['guide_availability'],
                'status' => (string) $row['guide_status'],
            ],
            'created_at' => (string) $row['created_at'],
            'updated_at' => (string) $row['updated_at'],
        ];
    }

    private function generateUniqueId(PDO $pdo, string $departureDate): string
    {
        $year = substr($departureDate, 0, 4);
        $stmt = $pdo->prepare('SELECT id FROM tour_schedules WHERE id LIKE :prefix');
        $stmt->execute([':prefix' => "SCH-{$year}-%"]);
        $maxNum = 0;

        foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $existingId) {
            if (preg_match('/(\d+)$/', (string) $existingId, $matches) === 1) {
                $maxNum = max($maxNum, (int) $matches[1]);
            }
        }

        $candidate = sprintf('SCH-%s-%03d', $year, $maxNum + 1);
        $checkStmt = $pdo->prepare('SELECT 1 FROM tour_schedules WHERE id = :id LIMIT 1');
        $checkStmt->execute([':id' => $candidate]);
        if ($checkStmt->fetchColumn() === false) {
            return $candidate;
        }

        return sprintf('SCH-%s-%s', $year, strtoupper(bin2hex(random_bytes(3))));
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
