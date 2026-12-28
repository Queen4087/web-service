<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Database;
use App\Core\Request;
use App\Core\Response;
use DateTimeImmutable;
use PDO;

/**
 * Public Read-Only Catalog REST API Controller (Milestone 22B).
 *
 * Serves ONLY active, bookable, non-sensitive catalog information for the
 * separate Tourist Portal without weakening any staff endpoint permissions.
 *
 * Never exposes: staff/guide emails, phones, user_id, password hashes,
 * session data, internal schedule notes, or private financial summaries.
 */
final class PublicCatalogController
{
    private const DEFAULT_PAGE = 1;
    private const DEFAULT_PER_PAGE = 12;
    private const MAX_PER_PAGE = 100;

    private const DEST_SORT_COLUMNS = [
        'name' => 'd.name',
        'city' => 'd.city',
        'region' => 'd.region',
        'package_count' => 'package_count',
    ];

    private const PKG_SORT_COLUMNS = [
        'name' => 'p.name',
        'price' => 'p.price',
        'duration_days' => 'p.duration_days',
        'max_participants' => 'p.max_participants',
    ];

    private const SCHED_SORT_COLUMNS = [
        'departure_date' => 's.departure_date',
        'return_date' => 's.return_date',
        'price' => 'p.price',
        'available_spaces' => 'available_spaces',
    ];

    private Database $database;

    public function __construct(Database $database)
    {
        $this->database = $database;
    }

    /**
     * GET /api/v1/public/destinations
     */
    public function destinations(Request $request): Response
    {
        $pageParam = $request->getQueryParam('page');
        $perPageParam = $request->getQueryParam('per_page');
        $search = trim((string) ($request->getQueryParam('search', '') ?? ''));
        $region = trim((string) ($request->getQueryParam('region', '') ?? ''));
        $sort = strtolower(trim((string) ($request->getQueryParam('sort', 'name') ?? 'name')));
        $order = strtolower(trim((string) ($request->getQueryParam('order', 'asc') ?? 'asc')));

        $errors = [];
        $page = $this->parsePositiveInt($pageParam, self::DEFAULT_PAGE, 'page', $errors);
        $perPage = min(self::MAX_PER_PAGE, $this->parsePositiveInt($perPageParam, self::DEFAULT_PER_PAGE, 'per_page', $errors));

        if (!array_key_exists($sort, self::DEST_SORT_COLUMNS)) {
            $errors['sort'] = ['Invalid sort column. Allowed values: ' . implode(', ', array_keys(self::DEST_SORT_COLUMNS)) . '.'];
        }
        if (!in_array($order, ['asc', 'desc'], true)) {
            $errors['order'] = ['Invalid sort order. Allowed values: asc, desc.'];
        }
        if ($errors !== []) {
            return Response::error('Invalid query parameters.', 422, ['errors' => $errors]);
        }

        $where = ["d.status = 'Active'"];
        $params = [];

        if ($search !== '') {
            $like = '%' . addcslashes($search, '\\%_') . '%';
            $where[] = "(d.name LIKE :s_name ESCAPE '\\\\' OR d.city LIKE :s_city ESCAPE '\\\\' OR d.region LIKE :s_region ESCAPE '\\\\' OR d.short_description LIKE :s_desc ESCAPE '\\\\')";
            $params[':s_name'] = $like;
            $params[':s_city'] = $like;
            $params[':s_region'] = $like;
            $params[':s_desc'] = $like;
        }
        if ($region !== '') {
            $where[] = 'd.region = :region';
            $params[':region'] = $region;
        }

        $whereSql = ' WHERE ' . implode(' AND ', $where);
        $sortCol = self::DEST_SORT_COLUMNS[$sort];
        $sortDir = strtoupper($order) === 'DESC' ? 'DESC' : 'ASC';
        $offset = ($page - 1) * $perPage;

        $pdo = $this->database->getConnection();

        $countStmt = $pdo->prepare('SELECT COUNT(*) FROM destinations d' . $whereSql);
        foreach ($params as $k => $v) {
            $countStmt->bindValue($k, $v, PDO::PARAM_STR);
        }
        $countStmt->execute();
        $total = (int) $countStmt->fetchColumn();

        $sql = "SELECT d.id, d.name, d.city, d.region, d.short_description, d.full_description,
                       d.image_path, d.image_alt,
                       (SELECT COUNT(*)
                        FROM package_destinations pd
                        INNER JOIN tour_packages p ON p.id = pd.package_id
                        WHERE pd.destination_id = d.id AND p.status = 'Active') AS package_count
                FROM destinations d"
            . $whereSql
            . " ORDER BY {$sortCol} {$sortDir}, d.id ASC"
            . ' LIMIT :limit OFFSET :offset';

        $stmt = $pdo->prepare($sql);
        foreach ($params as $k => $v) {
            $stmt->bindValue($k, $v, PDO::PARAM_STR);
        }
        $stmt->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
        $stmt->execute();

        $items = array_map(static function (array $row): array {
            return [
                'id' => (string) $row['id'],
                'name' => (string) $row['name'],
                'city' => (string) $row['city'],
                'region' => (string) $row['region'],
                'short_description' => (string) $row['short_description'],
                'full_description' => (string) $row['full_description'],
                'image_path' => (string) $row['image_path'],
                'image_alt' => $row['image_alt'] !== null ? (string) $row['image_alt'] : null,
                'package_count' => (int) ($row['package_count'] ?? 0),
            ];
        }, $stmt->fetchAll());

        $regionsStmt = $pdo->query("SELECT DISTINCT region FROM destinations WHERE status = 'Active' ORDER BY region ASC");
        $regions = $regionsStmt ? array_values(array_map('strval', $regionsStmt->fetchAll(PDO::FETCH_COLUMN))) : [];

        return Response::success('Public destinations retrieved successfully.', [
            'items' => $items,
            'regions' => $regions,
            'pagination' => $this->buildPagination($page, $perPage, $total),
        ]);
    }

    /**
     * GET /api/v1/public/packages
     */
    public function packages(Request $request): Response
    {
        $pageParam = $request->getQueryParam('page');
        $perPageParam = $request->getQueryParam('per_page');
        $search = trim((string) ($request->getQueryParam('search', '') ?? ''));
        $sort = strtolower(trim((string) ($request->getQueryParam('sort', 'name') ?? 'name')));
        $order = strtolower(trim((string) ($request->getQueryParam('order', 'asc') ?? 'asc')));

        $errors = [];
        $page = $this->parsePositiveInt($pageParam, self::DEFAULT_PAGE, 'page', $errors);
        $perPage = min(self::MAX_PER_PAGE, $this->parsePositiveInt($perPageParam, self::DEFAULT_PER_PAGE, 'per_page', $errors));

        if (!array_key_exists($sort, self::PKG_SORT_COLUMNS)) {
            $errors['sort'] = ['Invalid sort column. Allowed values: ' . implode(', ', array_keys(self::PKG_SORT_COLUMNS)) . '.'];
        }
        if (!in_array($order, ['asc', 'desc'], true)) {
            $errors['order'] = ['Invalid sort order. Allowed values: asc, desc.'];
        }
        if ($errors !== []) {
            return Response::error('Invalid query parameters.', 422, ['errors' => $errors]);
        }

        $where = ["p.status = 'Active'"];
        $params = [];

        if ($search !== '') {
            $like = '%' . addcslashes($search, '\\%_') . '%';
            $where[] = "(p.name LIKE :s_name ESCAPE '\\\\' OR p.short_description LIKE :s_desc ESCAPE '\\\\')";
            $params[':s_name'] = $like;
            $params[':s_desc'] = $like;
        }

        $whereSql = ' WHERE ' . implode(' AND ', $where);
        $sortCol = self::PKG_SORT_COLUMNS[$sort];
        $sortDir = strtoupper($order) === 'DESC' ? 'DESC' : 'ASC';
        $offset = ($page - 1) * $perPage;

        $pdo = $this->database->getConnection();

        $countStmt = $pdo->prepare('SELECT COUNT(*) FROM tour_packages p' . $whereSql);
        foreach ($params as $k => $v) {
            $countStmt->bindValue($k, $v, PDO::PARAM_STR);
        }
        $countStmt->execute();
        $total = (int) $countStmt->fetchColumn();

        $sql = "SELECT p.id, p.name, p.short_description, p.full_description, p.cover_image,
                       p.duration_days, p.price, p.max_participants,
                       (SELECT COUNT(*) FROM package_itineraries pi WHERE pi.package_id = p.id) AS itinerary_count
                FROM tour_packages p"
            . $whereSql
            . " ORDER BY {$sortCol} {$sortDir}, p.id ASC"
            . ' LIMIT :limit OFFSET :offset';

        $stmt = $pdo->prepare($sql);
        foreach ($params as $k => $v) {
            $stmt->bindValue($k, $v, PDO::PARAM_STR);
        }
        $stmt->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
        $stmt->execute();

        $rows = $stmt->fetchAll();
        $pkgIds = array_map(static fn(array $r): string => (string) $r['id'], $rows);
        $destMap = $this->fetchDestinationsByPackageIds($pdo, $pkgIds);

        $items = array_map(static function (array $row) use ($destMap): array {
            $id = (string) $row['id'];
            $dests = $destMap[$id] ?? [];
            return [
                'id' => $id,
                'name' => (string) $row['name'],
                'short_description' => (string) $row['short_description'],
                'full_description' => (string) $row['full_description'],
                'cover_image' => (string) $row['cover_image'],
                'duration_days' => (int) $row['duration_days'],
                'price' => round((float) $row['price'], 2),
                'max_participants' => (int) $row['max_participants'],
                'destinations' => $dests,
                'destination_count' => count($dests),
                'itinerary_count' => (int) ($row['itinerary_count'] ?? 0),
            ];
        }, $rows);

        return Response::success('Public tour packages retrieved successfully.', [
            'items' => $items,
            'pagination' => $this->buildPagination($page, $perPage, $total),
        ]);
    }

    /**
     * GET /api/v1/public/packages/{id}
     */
    public function showPackage(Request $request): Response
    {
        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid package ID.', 400);
        }

        $pdo = $this->database->getConnection();
        $stmt = $pdo->prepare(
            "SELECT id, name, short_description, full_description, cover_image,
                    duration_days, price, max_participants
             FROM tour_packages
             WHERE id = :id AND status = 'Active'
             LIMIT 1"
        );
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();

        if (!is_array($row)) {
            return Response::error('Tour package not found.', 404);
        }

        $destMap = $this->fetchDestinationsByPackageIds($pdo, [$id]);
        $itineraryStmt = $pdo->prepare(
            'SELECT pi.day_number, pi.title, pi.description,
                    d.id AS destination_id, d.name AS destination_name, d.region AS destination_region
             FROM package_itineraries pi
             LEFT JOIN destinations d ON d.id = pi.destination_id AND d.status = \'Active\'
             WHERE pi.package_id = :id
             ORDER BY pi.day_number ASC'
        );
        $itineraryStmt->execute([':id' => $id]);

        $itineraries = array_map(static function (array $it): array {
            $dest = null;
            if ($it['destination_id'] !== null && $it['destination_name'] !== null) {
                $dest = [
                    'id' => (string) $it['destination_id'],
                    'name' => (string) $it['destination_name'],
                    'region' => (string) $it['destination_region'],
                ];
            }
            return [
                'day_number' => (int) $it['day_number'],
                'title' => (string) $it['title'],
                'description' => (string) $it['description'],
                'destination' => $dest,
            ];
        }, $itineraryStmt->fetchAll());

        // Only eligible upcoming, non-full schedules for this package.
        $schedules = $this->queryEligibleSchedules($pdo, $id, '', '', '', 'departure_date', 'asc', 50, 0)['items'];

        return Response::success('Public tour package retrieved successfully.', [
            'package' => [
                'id' => (string) $row['id'],
                'name' => (string) $row['name'],
                'short_description' => (string) $row['short_description'],
                'full_description' => (string) $row['full_description'],
                'cover_image' => (string) $row['cover_image'],
                'duration_days' => (int) $row['duration_days'],
                'price' => round((float) $row['price'], 2),
                'max_participants' => (int) $row['max_participants'],
                'destinations' => $destMap[$id] ?? [],
                'itineraries' => $itineraries,
                'available_schedules' => $schedules,
            ],
        ]);
    }

    /**
     * GET /api/v1/public/schedules
     * Returns only Upcoming, non-past, non-full schedules for Active packages.
     */
    public function schedules(Request $request): Response
    {
        $pageParam = $request->getQueryParam('page');
        $perPageParam = $request->getQueryParam('per_page');
        $packageId = trim((string) ($request->getQueryParam('package_id', '') ?? ''));
        $search = trim((string) ($request->getQueryParam('search', '') ?? ''));
        $dateFrom = trim((string) ($request->getQueryParam('date_from', '') ?? ''));
        $dateTo = trim((string) ($request->getQueryParam('date_to', '') ?? ''));
        $sort = strtolower(trim((string) ($request->getQueryParam('sort', 'departure_date') ?? 'departure_date')));
        $order = strtolower(trim((string) ($request->getQueryParam('order', 'asc') ?? 'asc')));

        $errors = [];
        $page = $this->parsePositiveInt($pageParam, self::DEFAULT_PAGE, 'page', $errors);
        $perPage = min(self::MAX_PER_PAGE, $this->parsePositiveInt($perPageParam, self::DEFAULT_PER_PAGE, 'per_page', $errors));

        if ($dateFrom !== '' && !$this->isValidIsoDate($dateFrom)) {
            $errors['date_from'] = ['The date_from filter must be a valid YYYY-MM-DD date.'];
        }
        if ($dateTo !== '' && !$this->isValidIsoDate($dateTo)) {
            $errors['date_to'] = ['The date_to filter must be a valid YYYY-MM-DD date.'];
        }
        if (!array_key_exists($sort, self::SCHED_SORT_COLUMNS)) {
            $errors['sort'] = ['Invalid sort column. Allowed values: ' . implode(', ', array_keys(self::SCHED_SORT_COLUMNS)) . '.'];
        }
        if (!in_array($order, ['asc', 'desc'], true)) {
            $errors['order'] = ['Invalid sort order. Allowed values: asc, desc.'];
        }
        if ($errors !== []) {
            return Response::error('Invalid query parameters.', 422, ['errors' => $errors]);
        }

        $offset = ($page - 1) * $perPage;
        $result = $this->queryEligibleSchedules(
            $this->database->getConnection(),
            $packageId,
            $search,
            $dateFrom,
            $dateTo,
            $sort,
            $order,
            $perPage,
            $offset
        );

        return Response::success('Available tour schedules retrieved successfully.', [
            'items' => $result['items'],
            'pagination' => $this->buildPagination($page, $perPage, $result['total']),
        ]);
    }

    /**
     * @return array{total: int, items: array<int, array<string, mixed>>}
     */
    private function queryEligibleSchedules(
        PDO $pdo,
        string $packageId,
        string $search,
        string $dateFrom,
        string $dateTo,
        string $sort,
        string $order,
        int $limit,
        int $offset
    ): array {
        $today = date('Y-m-d');
        $occupancySub = "COALESCE((SELECT SUM(CASE WHEN b.booking_status <> 'Cancelled' THEN b.participants ELSE 0 END)
                                   FROM bookings b WHERE b.schedule_id = s.id), 0)";

        $where = [
            "s.status = 'Upcoming'",
            "p.status = 'Active'",
            's.departure_date >= :today',
            "({$occupancySub}) < s.max_participants",
        ];
        $params = [
            ':today' => $today,
        ];

        if ($packageId !== '') {
            $where[] = 's.package_id = :package_id';
            $params[':package_id'] = $packageId;
        }
        if ($search !== '') {
            $like = '%' . addcslashes($search, '\\%_') . '%';
            $where[] = "(p.name LIKE :s_pkg ESCAPE '\\\\' OR EXISTS (
                SELECT 1 FROM package_destinations pd2
                INNER JOIN destinations d2 ON d2.id = pd2.destination_id
                WHERE pd2.package_id = p.id AND d2.name LIKE :s_dest ESCAPE '\\\\'
            ))";
            $params[':s_pkg'] = $like;
            $params[':s_dest'] = $like;
        }
        if ($dateFrom !== '') {
            $where[] = 's.departure_date >= :date_from';
            $params[':date_from'] = $dateFrom;
        }
        if ($dateTo !== '') {
            $where[] = 's.departure_date <= :date_to';
            $params[':date_to'] = $dateTo;
        }

        $whereSql = ' WHERE ' . implode(' AND ', $where);
        $sortCol = self::SCHED_SORT_COLUMNS[$sort] ?? 's.departure_date';
        $sortDir = strtoupper($order) === 'DESC' ? 'DESC' : 'ASC';

        $countSql = 'SELECT COUNT(*)
                     FROM tour_schedules s
                     INNER JOIN tour_packages p ON p.id = s.package_id
                     INNER JOIN tour_guides g ON g.id = s.guide_id' . $whereSql;
        $countStmt = $pdo->prepare($countSql);
        foreach ($params as $k => $v) {
            $countStmt->bindValue($k, $v, PDO::PARAM_STR);
        }
        $countStmt->execute();
        $total = (int) $countStmt->fetchColumn();

        $sql = "SELECT s.id, s.package_id, s.departure_date, s.return_date, s.max_participants, s.status,
                       (s.max_participants - {$occupancySub}) AS available_spaces,
                       p.name AS package_name, p.duration_days AS package_duration_days,
                       p.price AS package_price, p.cover_image AS package_cover_image,
                       p.max_participants AS package_max_participants,
                       g.full_name AS guide_full_name, g.bio AS guide_bio,
                       g.years_experience AS guide_years_experience,
                       g.languages_json AS guide_languages_json,
                       g.specialties_json AS guide_specialties_json,
                       g.profile_image AS guide_profile_image
                FROM tour_schedules s
                INNER JOIN tour_packages p ON p.id = s.package_id
                INNER JOIN tour_guides g ON g.id = s.guide_id"
            . $whereSql
            . " ORDER BY {$sortCol} {$sortDir}, s.id ASC"
            . ' LIMIT :limit OFFSET :offset';

        $stmt = $pdo->prepare($sql);
        foreach ($params as $k => $v) {
            $stmt->bindValue($k, $v, PDO::PARAM_STR);
        }
        $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
        $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
        $stmt->execute();

        $items = array_map(function (array $row): array {
            return [
                'id' => (string) $row['id'],
                'package_id' => (string) $row['package_id'],
                'departure_date' => (string) $row['departure_date'],
                'return_date' => (string) $row['return_date'],
                'max_participants' => (int) $row['max_participants'],
                'available_spaces' => max(0, (int) $row['available_spaces']),
                'status' => (string) $row['status'],
                'package' => [
                    'id' => (string) $row['package_id'],
                    'name' => (string) $row['package_name'],
                    'duration_days' => (int) $row['package_duration_days'],
                    'price' => round((float) $row['package_price'], 2),
                    'cover_image' => (string) $row['package_cover_image'],
                    'max_participants' => (int) $row['package_max_participants'],
                ],
                // Strictly public guide fields (NO email, phone, user_id, or internal notes).
                'guide' => [
                    'full_name' => (string) $row['guide_full_name'],
                    'bio' => (string) $row['guide_bio'],
                    'years_experience' => (int) $row['guide_years_experience'],
                    'languages' => $this->decodeJsonArray($row['guide_languages_json'] ?? null),
                    'specialties' => $this->decodeJsonArray($row['guide_specialties_json'] ?? null),
                    'profile_image' => $row['guide_profile_image'] !== null ? (string) $row['guide_profile_image'] : null,
                ],
            ];
        }, $stmt->fetchAll());

        return ['total' => $total, 'items' => $items];
    }

    /**
     * @param array<int, string> $packageIds
     * @return array<string, array<int, array<string, mixed>>>
     */
    private function fetchDestinationsByPackageIds(PDO $pdo, array $packageIds): array
    {
        if ($packageIds === []) {
            return [];
        }

        $placeholders = [];
        $params = [];
        foreach (array_values($packageIds) as $i => $pkgId) {
            $ph = ':pid_' . $i;
            $placeholders[] = $ph;
            $params[$ph] = $pkgId;
        }

        $sql = 'SELECT pd.package_id, pd.stop_order, d.id, d.name, d.city, d.region, d.image_path
                FROM package_destinations pd
                INNER JOIN destinations d ON d.id = pd.destination_id
                WHERE pd.package_id IN (' . implode(', ', $placeholders) . ')
                ORDER BY pd.package_id ASC, pd.stop_order ASC';

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);

        $map = [];
        foreach ($stmt->fetchAll() as $row) {
            $pid = (string) $row['package_id'];
            $map[$pid][] = [
                'id' => (string) $row['id'],
                'name' => (string) $row['name'],
                'city' => (string) $row['city'],
                'region' => (string) $row['region'],
                'image_path' => (string) $row['image_path'],
                'stop_order' => (int) $row['stop_order'],
            ];
        }

        return $map;
    }

    /**
     * @return array<int, string>
     */
    private function decodeJsonArray(mixed $json): array
    {
        if (!is_string($json) || $json === '') {
            return [];
        }
        $decoded = json_decode($json, true);
        return is_array($decoded) ? array_values(array_map('strval', $decoded)) : [];
    }

    /**
     * @return array<string, int|bool>
     */
    private function buildPagination(int $page, int $perPage, int $total): array
    {
        $totalPages = $total > 0 ? (int) ceil($total / $perPage) : 0;
        return [
            'page' => $page,
            'per_page' => $perPage,
            'total' => $total,
            'total_pages' => $totalPages,
            'has_next' => $page < $totalPages,
            'has_prev' => $page > 1 && $totalPages > 0,
        ];
    }

    /**
     * @param array<string, array<int, string>> $errors
     */
    private function parsePositiveInt(mixed $value, int $default, string $name, array &$errors): int
    {
        if ($value === null || $value === '') {
            return $default;
        }
        if (is_int($value) && $value >= 1) {
            return $value;
        }
        if (is_string($value) && preg_match('/^\d+$/', trim($value)) === 1 && (int) trim($value) >= 1) {
            return (int) trim($value);
        }
        $errors[$name] = ["The {$name} parameter must be an integer greater than or equal to 1."];
        return $default;
    }

    private function isValidIsoDate(string $date): bool
    {
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) !== 1) {
            return false;
        }
        $dt = DateTimeImmutable::createFromFormat('Y-m-d', $date);
        return $dt !== false && $dt->format('Y-m-d') === $date;
    }
}
