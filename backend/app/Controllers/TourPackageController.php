<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Database;
use App\Core\Request;
use App\Core\Response;
use App\Core\Validator;
use PDO;
use PDOException;

/**
 * Tour Packages Management REST API Controller (Milestone 14).
 * Manages `tour_packages`, `package_destinations`, and `package_itineraries`
 * atomically via PDO transactions and prepared statements.
 */
final class TourPackageController
{
    private const DEFAULT_PAGE = 1;
    private const DEFAULT_PER_PAGE = 10;
    private const MAX_PER_PAGE = 100;

    private const VALID_STATUSES = ['Draft', 'Active', 'Inactive'];

    /** @var array<string, string> Explicit whitelist of sortable columns */
    private const SORT_COLUMNS = [
        'id' => 'p.id',
        'name' => 'p.name',
        'duration_days' => 'p.duration_days',
        'price' => 'p.price',
        'max_participants' => 'p.max_participants',
        'status' => 'p.status',
        'created_at' => 'p.created_at',
        'updated_at' => 'p.updated_at',
        'destination_count' => 'destination_count',
    ];

    private Database $database;
    private Validator $validator;

    public function __construct(Database $database, ?Validator $validator = null)
    {
        $this->database = $database;
        $this->validator = $validator ?? new Validator();
    }

    /**
     * GET /api/v1/packages
     * Paginated list with search by name, status/price/duration filters,
     * whitelisted sorting, destination summaries, and derived counts.
     */
    public function index(Request $request): Response
    {
        $pageParam = $request->getQueryParam('page');
        $perPageParam = $request->getQueryParam('per_page');
        $searchParam = trim((string) ($request->getQueryParam('search', '') ?? ''));
        $statusParam = trim((string) ($request->getQueryParam('status', '') ?? ''));
        $minPriceParam = $request->getQueryParam('min_price');
        $maxPriceParam = $request->getQueryParam('max_price');
        $minDurationParam = $request->getQueryParam('min_duration');
        $maxDurationParam = $request->getQueryParam('max_duration');
        $sortParam = strtolower(trim((string) ($request->getQueryParam('sort', 'name') ?? 'name')));
        $orderParam = strtolower(trim((string) ($request->getQueryParam('order', 'asc') ?? 'asc')));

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
            $errors['status'] = ['The status filter must be Draft, Active, or Inactive.'];
        }

        $minPrice = null;
        if ($minPriceParam !== null && $minPriceParam !== '') {
            if (!is_numeric($minPriceParam) || (float) $minPriceParam < 0) {
                $errors['min_price'] = ['The min_price filter must be a non-negative number.'];
            } else {
                $minPrice = (float) $minPriceParam;
            }
        }

        $maxPrice = null;
        if ($maxPriceParam !== null && $maxPriceParam !== '') {
            if (!is_numeric($maxPriceParam) || (float) $maxPriceParam < 0) {
                $errors['max_price'] = ['The max_price filter must be a non-negative number.'];
            } else {
                $maxPrice = (float) $maxPriceParam;
            }
        }

        if ($minPrice !== null && $maxPrice !== null && $minPrice > $maxPrice) {
            $errors['min_price'][] = 'The min_price filter cannot exceed max_price.';
        }

        $minDuration = null;
        if ($minDurationParam !== null && $minDurationParam !== '') {
            if (!$this->isPositiveIntString($minDurationParam)) {
                $errors['min_duration'] = ['The min_duration filter must be an integer greater than or equal to 1.'];
            } else {
                $minDuration = (int) $minDurationParam;
            }
        }

        $maxDuration = null;
        if ($maxDurationParam !== null && $maxDurationParam !== '') {
            if (!$this->isPositiveIntString($maxDurationParam)) {
                $errors['max_duration'] = ['The max_duration filter must be an integer greater than or equal to 1.'];
            } else {
                $maxDuration = (int) $maxDurationParam;
            }
        }

        if ($minDuration !== null && $maxDuration !== null && $minDuration > $maxDuration) {
            $errors['min_duration'][] = 'The min_duration filter cannot exceed max_duration.';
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
            $whereClauses[] = "p.name LIKE :search_name ESCAPE '\\\\'";
            $params[':search_name'] = ['value' => '%' . $escaped . '%', 'type' => PDO::PARAM_STR];
        }

        if ($statusParam !== '') {
            $whereClauses[] = 'p.status = :status';
            $params[':status'] = ['value' => $statusParam, 'type' => PDO::PARAM_STR];
        }

        if ($minPrice !== null) {
            $whereClauses[] = 'p.price >= :min_price';
            $params[':min_price'] = ['value' => number_format($minPrice, 2, '.', ''), 'type' => PDO::PARAM_STR];
        }

        if ($maxPrice !== null) {
            $whereClauses[] = 'p.price <= :max_price';
            $params[':max_price'] = ['value' => number_format($maxPrice, 2, '.', ''), 'type' => PDO::PARAM_STR];
        }

        if ($minDuration !== null) {
            $whereClauses[] = 'p.duration_days >= :min_duration';
            $params[':min_duration'] = ['value' => $minDuration, 'type' => PDO::PARAM_INT];
        }

        if ($maxDuration !== null) {
            $whereClauses[] = 'p.duration_days <= :max_duration';
            $params[':max_duration'] = ['value' => $maxDuration, 'type' => PDO::PARAM_INT];
        }

        $whereSql = $whereClauses !== [] ? (' WHERE ' . implode(' AND ', $whereClauses)) : '';
        $sortColumn = self::SORT_COLUMNS[$sortParam];
        $sortDirection = strtoupper($orderParam) === 'DESC' ? 'DESC' : 'ASC';
        $offset = ($page - 1) * $perPage;

        $pdo = $this->database->getConnection();

        $countStmt = $pdo->prepare('SELECT COUNT(*) FROM tour_packages p' . $whereSql);
        foreach ($params as $key => $spec) {
            $countStmt->bindValue($key, $spec['value'], $spec['type']);
        }
        $countStmt->execute();
        $total = (int) $countStmt->fetchColumn();

        $sql = 'SELECT p.id, p.name, p.short_description, p.full_description, p.cover_image,
                       p.duration_days, p.price, p.max_participants, p.status,
                       p.created_at, p.updated_at,
                       (SELECT COUNT(*) FROM package_destinations pd WHERE pd.package_id = p.id) AS destination_count,
                       (SELECT COUNT(*) FROM package_itineraries pi WHERE pi.package_id = p.id) AS itinerary_count,
                       (SELECT COUNT(*) FROM tour_schedules ts WHERE ts.package_id = p.id) AS schedule_count
                FROM tour_packages p'
            . $whereSql
            . " ORDER BY {$sortColumn} {$sortDirection}, p.id ASC"
            . ' LIMIT :limit OFFSET :offset';

        $stmt = $pdo->prepare($sql);
        foreach ($params as $key => $spec) {
            $stmt->bindValue($key, $spec['value'], $spec['type']);
        }
        $stmt->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
        $stmt->execute();

        $rows = $stmt->fetchAll();
        $packageIds = array_column($rows, 'id');
        $destinationsByPkg = $this->fetchDestinationsForPackages($pdo, $packageIds);

        $items = [];
        foreach ($rows as $row) {
            $pkgId = (string) $row['id'];
            $formatted = $this->formatPackageSummary($row);
            $formatted['destinations'] = $destinationsByPkg[$pkgId] ?? [];
            $items[] = $formatted;
        }

        $totalPages = $total > 0 ? (int) ceil($total / $perPage) : 0;

        return Response::success('Tour packages retrieved successfully.', [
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
                'status' => $statusParam !== '' ? $statusParam : null,
                'min_price' => $minPrice,
                'max_price' => $maxPrice,
                'min_duration' => $minDuration,
                'max_duration' => $maxDuration,
                'sort' => $sortParam,
                'order' => $orderParam,
            ],
        ]);
    }

    /**
     * GET /api/v1/packages/{id}
     * Returns full package details, ordered destinations, and day-by-day itinerary.
     */
    public function show(Request $request): Response
    {
        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid package ID.', 400);
        }

        $package = $this->findPackageDetailById($this->database->getConnection(), $id);
        if ($package === null) {
            return Response::error('Tour package not found.', 404);
        }

        return Response::success('Tour package retrieved successfully.', [
            'package' => $package,
        ]);
    }

    /**
     * POST /api/v1/packages
     * Inserts package, destinations, and itinerary atomically in a single transaction.
     */
    public function store(Request $request): Response
    {
        $body = $request->getBody();
        $normalized = $this->normalizeCreatePayload($body);
        $errors = $this->validatePackageFields($normalized, true);

        $pdo = $this->database->getConnection();

        $destinations = null;
        if (array_key_exists('destinations', $body) || array_key_exists('destination_ids', $body)) {
            $destResult = $this->parseAndValidateDestinations($pdo, $body);
            if ($destResult['errors'] !== []) {
                $errors = array_merge($errors, $destResult['errors']);
            } else {
                $destinations = $destResult['items'];
            }
        } else {
            $destinations = [];
        }

        $itineraries = null;
        if (array_key_exists('itineraries', $body)) {
            $itinResult = $this->parseAndValidateItineraries($pdo, $body['itineraries']);
            if ($itinResult['errors'] !== []) {
                $errors = array_merge($errors, $itinResult['errors']);
            } else {
                $itineraries = $itinResult['items'];
            }
        } else {
            $itineraries = [];
        }

        if ($errors !== []) {
            return Response::error('Validation failed.', 422, ['errors' => $errors]);
        }

        if ($this->existsByName($pdo, (string) $normalized['name'])) {
            return Response::error('A tour package with this name already exists.', 409);
        }

        $id = $normalized['id'] ?? $this->generateUniqueId($pdo, (string) $normalized['name']);

        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare(
                'INSERT INTO tour_packages
                    (id, name, short_description, full_description, cover_image, duration_days, price, max_participants, status)
                 VALUES
                    (:id, :name, :short_description, :full_description, :cover_image, :duration_days, :price, :max_participants, :status)'
            );
            $stmt->execute([
                ':id' => $id,
                ':name' => $normalized['name'],
                ':short_description' => $normalized['short_description'],
                ':full_description' => $normalized['full_description'],
                ':cover_image' => $normalized['cover_image'],
                ':duration_days' => (int) $normalized['duration_days'],
                ':price' => number_format((float) $normalized['price'], 2, '.', ''),
                ':max_participants' => (int) $normalized['max_participants'],
                ':status' => $normalized['status'],
            ]);

            $this->insertPackageDestinations($pdo, $id, $destinations);
            $this->insertPackageItineraries($pdo, $id, $itineraries);

            $pdo->commit();
        } catch (PDOException $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }

            if ($this->isDuplicateConstraintError($e)) {
                return Response::error('A tour package with this identifier or name already exists.', 409);
            }
            if ($this->isForeignKeyConstraintError($e)) {
                return Response::error('One or more referenced destinations do not exist.', 422);
            }
            throw $e;
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        $created = $this->findPackageDetailById($pdo, $id);

        return Response::success('Tour package created successfully.', [
            'package' => $created,
        ], 201);
    }

    /**
     * PUT /api/v1/packages/{id}
     * Updates package fields and optionally replaces destination links and/or itinerary
     * days inside a single transaction. Existing data is preserved if anything fails.
     */
    public function update(Request $request): Response
    {
        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid package ID.', 400);
        }

        $pdo = $this->database->getConnection();
        $existing = $this->findPackageRowById($pdo, $id);
        if ($existing === null) {
            return Response::error('Tour package not found.', 404);
        }

        $body = $request->getBody();
        if ($body === []) {
            return Response::error('At least one updatable field is required.', 422);
        }

        $merged = [
            'id' => null,
            'name' => array_key_exists('name', $body) ? $this->trimIfString($body['name']) : (string) $existing['name'],
            'short_description' => array_key_exists('short_description', $body)
                ? $this->trimIfString($body['short_description'])
                : (string) $existing['short_description'],
            'full_description' => array_key_exists('full_description', $body)
                ? $this->trimIfString($body['full_description'])
                : (string) $existing['full_description'],
            'cover_image' => array_key_exists('cover_image', $body)
                ? $this->trimIfString($body['cover_image'])
                : (string) $existing['cover_image'],
            'duration_days' => array_key_exists('duration_days', $body)
                ? $body['duration_days']
                : (int) $existing['duration_days'],
            'price' => array_key_exists('price', $body)
                ? $body['price']
                : (float) $existing['price'],
            'max_participants' => array_key_exists('max_participants', $body)
                ? $body['max_participants']
                : (int) $existing['max_participants'],
            'status' => array_key_exists('status', $body)
                ? $this->trimIfString($body['status'])
                : (string) $existing['status'],
        ];

        $errors = $this->validatePackageFields($merged, false);

        $replaceDestinations = array_key_exists('destinations', $body) || array_key_exists('destination_ids', $body);
        $destinations = [];
        if ($replaceDestinations) {
            $destResult = $this->parseAndValidateDestinations($pdo, $body);
            if ($destResult['errors'] !== []) {
                $errors = array_merge($errors, $destResult['errors']);
            } else {
                $destinations = $destResult['items'];
            }
        }

        $replaceItineraries = array_key_exists('itineraries', $body);
        $itineraries = [];
        if ($replaceItineraries) {
            $itinResult = $this->parseAndValidateItineraries($pdo, $body['itineraries']);
            if ($itinResult['errors'] !== []) {
                $errors = array_merge($errors, $itinResult['errors']);
            } else {
                $itineraries = $itinResult['items'];
            }
        }

        if ($errors !== []) {
            return Response::error('Validation failed.', 422, ['errors' => $errors]);
        }

        if ($this->existsByName($pdo, (string) $merged['name'], $id)) {
            return Response::error('Another tour package with this name already exists.', 409);
        }

        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare(
                'UPDATE tour_packages
                 SET name = :name,
                     short_description = :short_description,
                     full_description = :full_description,
                     cover_image = :cover_image,
                     duration_days = :duration_days,
                     price = :price,
                     max_participants = :max_participants,
                     status = :status
                 WHERE id = :id'
            );
            $stmt->execute([
                ':name' => $merged['name'],
                ':short_description' => $merged['short_description'],
                ':full_description' => $merged['full_description'],
                ':cover_image' => $merged['cover_image'],
                ':duration_days' => (int) $merged['duration_days'],
                ':price' => number_format((float) $merged['price'], 2, '.', ''),
                ':max_participants' => (int) $merged['max_participants'],
                ':status' => $merged['status'],
                ':id' => $id,
            ]);

            if ($replaceDestinations) {
                $pdo->prepare('DELETE FROM package_destinations WHERE package_id = :id')->execute([':id' => $id]);
                $this->insertPackageDestinations($pdo, $id, $destinations);
            }

            if ($replaceItineraries) {
                $pdo->prepare('DELETE FROM package_itineraries WHERE package_id = :id')->execute([':id' => $id]);
                $this->insertPackageItineraries($pdo, $id, $itineraries);
            }

            $pdo->commit();
        } catch (PDOException $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }

            if ($this->isDuplicateConstraintError($e)) {
                return Response::error('Another tour package with this name already exists.', 409);
            }
            if ($this->isForeignKeyConstraintError($e)) {
                return Response::error('One or more referenced destinations do not exist.', 422);
            }
            throw $e;
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        $updated = $this->findPackageDetailById($pdo, $id);

        return Response::success('Tour package updated successfully.', [
            'package' => $updated,
        ]);
    }

    /**
     * DELETE /api/v1/packages/{id}
     * Atomic check blocking deletion when referenced by tour schedules (HTTP 409).
     * Never disables foreign-key checks or cascade-deletes schedules/bookings.
     */
    public function destroy(Request $request): Response
    {
        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid package ID.', 400);
        }

        $pdo = $this->database->getConnection();
        $pdo->beginTransaction();

        try {
            $lockStmt = $pdo->prepare('SELECT id FROM tour_packages WHERE id = :id FOR UPDATE');
            $lockStmt->execute([':id' => $id]);
            if ($lockStmt->fetchColumn() === false) {
                $pdo->rollBack();
                return Response::error('Tour package not found.', 404);
            }

            $schedStmt = $pdo->prepare('SELECT COUNT(*) FROM tour_schedules WHERE package_id = :id');
            $schedStmt->execute([':id' => $id]);
            $scheduleCount = (int) $schedStmt->fetchColumn();

            if ($scheduleCount > 0) {
                $pdo->rollBack();
                return Response::error(
                    sprintf(
                        'Cannot delete tour package because it is referenced by %d tour schedule%s.',
                        $scheduleCount,
                        $scheduleCount === 1 ? '' : 's'
                    ),
                    409,
                    ['schedule_count' => $scheduleCount]
                );
            }

            // Owned package_destinations and package_itineraries rows cascade cleanly via FK.
            $delStmt = $pdo->prepare('DELETE FROM tour_packages WHERE id = :id');
            $delStmt->execute([':id' => $id]);

            $pdo->commit();

            return Response::success('Tour package deleted successfully.', [
                'deleted' => true,
                'id' => $id,
            ]);
        } catch (PDOException $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }

            if ($this->isForeignKeyConstraintError($e)) {
                return Response::error(
                    'Cannot delete tour package because related schedules still reference it.',
                    409
                );
            }

            throw $e;
        }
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

        $rawStatus = array_key_exists('status', $body) ? $this->trimIfString($body['status']) : 'Draft';

        return [
            'id' => $rawId,
            'name' => $this->trimIfString($body['name'] ?? null),
            'short_description' => $this->trimIfString($body['short_description'] ?? null),
            'full_description' => $this->trimIfString($body['full_description'] ?? null),
            'cover_image' => $this->trimIfString($body['cover_image'] ?? null),
            'duration_days' => $body['duration_days'] ?? null,
            'price' => $body['price'] ?? null,
            'max_participants' => $body['max_participants'] ?? null,
            'status' => $rawStatus === '' ? 'Draft' : $rawStatus,
        ];
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, array<int, string>>
     */
    private function validatePackageFields(array $data, bool $isCreate): array
    {
        $rules = [
            'name' => 'required|string|minLength:2|maxLength:180',
            'short_description' => 'required|string|minLength:5|maxLength:500',
            'full_description' => 'required|string|minLength:10|maxLength:5000',
            'cover_image' => 'required|string|maxLength:255',
            'duration_days' => 'required|integer',
            'price' => 'required|numeric',
            'max_participants' => 'required|integer',
            'status' => 'required|string',
        ];

        if ($isCreate && $data['id'] !== null) {
            $rules['id'] = 'string|minLength:2|maxLength:64';
        }

        $this->validator->validate($data, $rules);
        $errors = $this->validator->errors();

        if ($isCreate && $data['id'] !== null && preg_match('/^[a-zA-Z0-9_-]+$/', (string) $data['id']) !== 1) {
            $errors['id'][] = 'The id field may only contain letters, numbers, hyphens, and underscores.';
        }

        if (!isset($errors['duration_days'])) {
            $duration = (int) $data['duration_days'];
            if ($duration < 1 || $duration > 365) {
                $errors['duration_days'][] = 'The duration_days field must be between 1 and 365.';
            }
        }

        if (!isset($errors['price'])) {
            $price = (float) $data['price'];
            if ($price < 0 || $price > 99999999.99) {
                $errors['price'][] = 'The price field must be between 0 and 99999999.99.';
            }
        }

        if (!isset($errors['max_participants'])) {
            $capacity = (int) $data['max_participants'];
            if ($capacity < 1 || $capacity > 65535) {
                $errors['max_participants'][] = 'The max_participants field must be between 1 and 65535.';
            }
        }

        if (!is_string($data['status']) || !in_array($data['status'], self::VALID_STATUSES, true)) {
            $errors['status'][] = 'The status field must be Draft, Active, or Inactive.';
        }

        if (is_string($data['cover_image']) && $data['cover_image'] !== '' && !$this->isSafeImagePath($data['cover_image'])) {
            $errors['cover_image'][] = 'The cover_image must be a safe relative asset path or http(s) URL.';
        }

        return $errors;
    }

    /**
     * Parses `destinations` (objects with optional `stop_order`) or `destination_ids` (strings).
     * Rejects duplicates, invalid stop_order, and nonexistent destination IDs.
     *
     * @param array<string, mixed> $body
     * @return array{items: array<int, array{destination_id: string, stop_order: int}>, errors: array<string, array<int, string>>}
     */
    private function parseAndValidateDestinations(PDO $pdo, array $body): array
    {
        $field = array_key_exists('destinations', $body) ? 'destinations' : 'destination_ids';
        $raw = $body[$field];
        $errors = [];

        if (!is_array($raw)) {
            return ['items' => [], 'errors' => [$field => ["The {$field} field must be an array."]]];
        }

        if ($raw === []) {
            return ['items' => [], 'errors' => []];
        }

        $parsed = [];
        $seenIds = [];
        $seenOrders = [];

        foreach ($raw as $index => $entry) {
            if ($field === 'destination_ids') {
                if (!is_string($entry) || trim($entry) === '') {
                    $errors[$field][] = "Destination ID at index {$index} must be a non-empty string.";
                    continue;
                }
                $destId = trim($entry);
                $stopOrder = $index + 1;
            } else {
                if (!is_array($entry)) {
                    $errors[$field][] = "Destination entry at index {$index} must be an object.";
                    continue;
                }
                $rawDestId = $entry['destination_id'] ?? null;
                if (!is_string($rawDestId) || trim($rawDestId) === '') {
                    $errors[$field][] = "Destination entry at index {$index} requires a non-empty destination_id.";
                    continue;
                }
                $destId = trim($rawDestId);

                if (array_key_exists('stop_order', $entry) && $entry['stop_order'] !== null && $entry['stop_order'] !== '') {
                    if (!$this->isPositiveIntString($entry['stop_order'])) {
                        $errors[$field][] = "Destination stop_order at index {$index} must be an integer >= 1.";
                        continue;
                    }
                    $stopOrder = (int) $entry['stop_order'];
                } else {
                    $stopOrder = $index + 1;
                }
            }

            if (strlen($destId) > 64) {
                $errors[$field][] = "Destination ID '{$destId}' exceeds maximum length of 64 characters.";
                continue;
            }

            if (isset($seenIds[$destId])) {
                $errors[$field][] = "Duplicate destination ID '{$destId}' is not allowed in the same package.";
                continue;
            }

            if (isset($seenOrders[$stopOrder])) {
                $errors[$field][] = "Duplicate stop_order {$stopOrder} is not allowed in the same package.";
                continue;
            }

            $seenIds[$destId] = true;
            $seenOrders[$stopOrder] = true;
            $parsed[] = [
                'destination_id' => $destId,
                'stop_order' => $stopOrder,
            ];
        }

        if ($errors !== []) {
            return ['items' => [], 'errors' => $errors];
        }

        $missing = $this->findMissingDestinationIds($pdo, array_keys($seenIds));
        if ($missing !== []) {
            return [
                'items' => [],
                'errors' => [
                    $field => ['Referenced destination(s) do not exist: ' . implode(', ', $missing) . '.'],
                ],
            ];
        }

        usort($parsed, static fn(array $a, array $b): int => $a['stop_order'] <=> $b['stop_order']);

        return ['items' => $parsed, 'errors' => []];
    }

    /**
     * Parses and validates day-by-day itinerary entries.
     * Rejects duplicate day numbers, invalid fields, and nonexistent destination references.
     *
     * @return array{items: array<int, array{day_number: int, title: string, description: string, destination_id: string|null}>, errors: array<string, array<int, string>>}
     */
    private function parseAndValidateItineraries(PDO $pdo, mixed $raw): array
    {
        if (!is_array($raw)) {
            return ['items' => [], 'errors' => ['itineraries' => ['The itineraries field must be an array.']]];
        }

        if ($raw === []) {
            return ['items' => [], 'errors' => []];
        }

        $errors = [];
        $parsed = [];
        $seenDays = [];
        $destIdsToCheck = [];

        foreach ($raw as $index => $entry) {
            if (!is_array($entry)) {
                $errors['itineraries'][] = "Itinerary entry at index {$index} must be an object.";
                continue;
            }

            $dayRaw = $entry['day_number'] ?? null;
            if (!$this->isPositiveIntString($dayRaw) || (int) $dayRaw > 365) {
                $errors['itineraries'][] = "Itinerary day_number at index {$index} must be an integer between 1 and 365.";
                continue;
            }
            $dayNumber = (int) $dayRaw;

            if (isset($seenDays[$dayNumber])) {
                $errors['itineraries'][] = "Duplicate itinerary day_number {$dayNumber} is not allowed in the same package.";
                continue;
            }

            $title = $this->trimIfString($entry['title'] ?? null);
            $description = $this->trimIfString($entry['description'] ?? null);

            if (!is_string($title) || mb_strlen($title, 'UTF-8') < 2 || mb_strlen($title, 'UTF-8') > 180) {
                $errors['itineraries'][] = "Itinerary day {$dayNumber} title must be a string between 2 and 180 characters.";
                continue;
            }

            if (!is_string($description) || mb_strlen($description, 'UTF-8') < 5 || mb_strlen($description, 'UTF-8') > 5000) {
                $errors['itineraries'][] = "Itinerary day {$dayNumber} description must be a string between 5 and 5000 characters.";
                continue;
            }

            $destinationId = null;
            if (array_key_exists('destination_id', $entry) && $entry['destination_id'] !== null) {
                if (!is_string($entry['destination_id'])) {
                    $errors['itineraries'][] = "Itinerary day {$dayNumber} destination_id must be a string or null.";
                    continue;
                }
                $trimmedDest = trim($entry['destination_id']);
                if ($trimmedDest !== '') {
                    if (strlen($trimmedDest) > 64) {
                        $errors['itineraries'][] = "Itinerary day {$dayNumber} destination_id exceeds 64 characters.";
                        continue;
                    }
                    $destinationId = $trimmedDest;
                    $destIdsToCheck[$trimmedDest] = true;
                }
            }

            $seenDays[$dayNumber] = true;
            $parsed[] = [
                'day_number' => $dayNumber,
                'title' => $title,
                'description' => $description,
                'destination_id' => $destinationId,
            ];
        }

        if ($errors !== []) {
            return ['items' => [], 'errors' => $errors];
        }

        if ($destIdsToCheck !== []) {
            $missing = $this->findMissingDestinationIds($pdo, array_keys($destIdsToCheck));
            if ($missing !== []) {
                return [
                    'items' => [],
                    'errors' => [
                        'itineraries' => ['Itinerary references nonexistent destination(s): ' . implode(', ', $missing) . '.'],
                    ],
                ];
            }
        }

        usort($parsed, static fn(array $a, array $b): int => $a['day_number'] <=> $b['day_number']);

        return ['items' => $parsed, 'errors' => []];
    }

    /**
     * @param array<int, string> $destinationIds
     * @return array<int, string>
     */
    private function findMissingDestinationIds(PDO $pdo, array $destinationIds): array
    {
        if ($destinationIds === []) {
            return [];
        }

        $placeholders = implode(', ', array_fill(0, count($destinationIds), '?'));
        $stmt = $pdo->prepare("SELECT id FROM destinations WHERE id IN ({$placeholders})");
        foreach ($destinationIds as $i => $destId) {
            $stmt->bindValue($i + 1, $destId, PDO::PARAM_STR);
        }
        $stmt->execute();

        $found = array_flip(array_map('strval', array_column($stmt->fetchAll(), 'id')));
        $missing = [];
        foreach ($destinationIds as $destId) {
            if (!isset($found[$destId])) {
                $missing[] = $destId;
            }
        }

        return $missing;
    }

    /**
     * @param array<int, array{destination_id: string, stop_order: int}> $destinations
     */
    private function insertPackageDestinations(PDO $pdo, string $packageId, array $destinations): void
    {
        if ($destinations === []) {
            return;
        }

        $stmt = $pdo->prepare(
            'INSERT INTO package_destinations (package_id, destination_id, stop_order)
             VALUES (:package_id, :destination_id, :stop_order)'
        );

        foreach ($destinations as $dest) {
            $stmt->execute([
                ':package_id' => $packageId,
                ':destination_id' => $dest['destination_id'],
                ':stop_order' => $dest['stop_order'],
            ]);
        }
    }

    /**
     * @param array<int, array{day_number: int, title: string, description: string, destination_id: string|null}> $itineraries
     */
    private function insertPackageItineraries(PDO $pdo, string $packageId, array $itineraries): void
    {
        if ($itineraries === []) {
            return;
        }

        $stmt = $pdo->prepare(
            'INSERT INTO package_itineraries (package_id, day_number, title, description, destination_id)
             VALUES (:package_id, :day_number, :title, :description, :destination_id)'
        );

        foreach ($itineraries as $day) {
            $stmt->execute([
                ':package_id' => $packageId,
                ':day_number' => $day['day_number'],
                ':title' => $day['title'],
                ':description' => $day['description'],
                ':destination_id' => $day['destination_id'],
            ]);
        }
    }

    /**
     * @return array<string, mixed>|null
     */
    private function findPackageRowById(PDO $pdo, string $id): ?array
    {
        $stmt = $pdo->prepare(
            'SELECT p.id, p.name, p.short_description, p.full_description, p.cover_image,
                    p.duration_days, p.price, p.max_participants, p.status,
                    p.created_at, p.updated_at,
                    (SELECT COUNT(*) FROM package_destinations pd WHERE pd.package_id = p.id) AS destination_count,
                    (SELECT COUNT(*) FROM package_itineraries pi WHERE pi.package_id = p.id) AS itinerary_count,
                    (SELECT COUNT(*) FROM tour_schedules ts WHERE ts.package_id = p.id) AS schedule_count
             FROM tour_packages p
             WHERE p.id = :id
             LIMIT 1'
        );
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();

        return is_array($row) ? $row : null;
    }

    /**
     * @return array<string, mixed>|null
     */
    private function findPackageDetailById(PDO $pdo, string $id): ?array
    {
        $row = $this->findPackageRowById($pdo, $id);
        if ($row === null) {
            return null;
        }

        $formatted = $this->formatPackageSummary($row);
        $destinationsByPkg = $this->fetchDestinationsForPackages($pdo, [$id]);
        $formatted['destinations'] = $destinationsByPkg[$id] ?? [];
        $formatted['itinerary'] = $this->fetchItinerariesForPackage($pdo, $id);

        return $formatted;
    }

    /**
     * @param array<int, string> $packageIds
     * @return array<string, array<int, array<string, mixed>>>
     */
    private function fetchDestinationsForPackages(PDO $pdo, array $packageIds): array
    {
        if ($packageIds === []) {
            return [];
        }

        $placeholders = implode(', ', array_fill(0, count($packageIds), '?'));
        $stmt = $pdo->prepare(
            "SELECT pd.package_id, pd.stop_order,
                    d.id, d.name, d.city, d.region, d.status, d.image_path
             FROM package_destinations pd
             INNER JOIN destinations d ON d.id = pd.destination_id
             WHERE pd.package_id IN ({$placeholders})
             ORDER BY pd.package_id ASC, pd.stop_order ASC, d.name ASC"
        );
        foreach ($packageIds as $i => $pkgId) {
            $stmt->bindValue($i + 1, (string) $pkgId, PDO::PARAM_STR);
        }
        $stmt->execute();

        $grouped = [];
        foreach ($stmt->fetchAll() as $row) {
            $pkgId = (string) $row['package_id'];
            $grouped[$pkgId][] = [
                'id' => (string) $row['id'],
                'name' => (string) $row['name'],
                'city' => (string) $row['city'],
                'region' => (string) $row['region'],
                'status' => (string) $row['status'],
                'image_path' => (string) $row['image_path'],
                'stop_order' => (int) $row['stop_order'],
            ];
        }

        return $grouped;
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function fetchItinerariesForPackage(PDO $pdo, string $packageId): array
    {
        $stmt = $pdo->prepare(
            'SELECT pi.id, pi.day_number, pi.title, pi.description, pi.destination_id,
                    d.name AS dest_name, d.city AS dest_city, d.region AS dest_region, d.status AS dest_status
             FROM package_itineraries pi
             LEFT JOIN destinations d ON d.id = pi.destination_id
             WHERE pi.package_id = :package_id
             ORDER BY pi.day_number ASC'
        );
        $stmt->execute([':package_id' => $packageId]);

        $items = [];
        foreach ($stmt->fetchAll() as $row) {
            $destination = null;
            if ($row['destination_id'] !== null && $row['dest_name'] !== null) {
                $destination = [
                    'id' => (string) $row['destination_id'],
                    'name' => (string) $row['dest_name'],
                    'city' => (string) $row['dest_city'],
                    'region' => (string) $row['dest_region'],
                    'status' => (string) $row['dest_status'],
                ];
            }

            $items[] = [
                'id' => (int) $row['id'],
                'day_number' => (int) $row['day_number'],
                'title' => (string) $row['title'],
                'description' => (string) $row['description'],
                'destination_id' => $row['destination_id'] !== null ? (string) $row['destination_id'] : null,
                'destination' => $destination,
            ];
        }

        return $items;
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function formatPackageSummary(array $row): array
    {
        return [
            'id' => (string) $row['id'],
            'name' => (string) $row['name'],
            'short_description' => (string) $row['short_description'],
            'full_description' => (string) $row['full_description'],
            'cover_image' => (string) $row['cover_image'],
            'duration_days' => (int) $row['duration_days'],
            'price' => (float) $row['price'],
            'max_participants' => (int) $row['max_participants'],
            'status' => (string) $row['status'],
            'destination_count' => (int) ($row['destination_count'] ?? 0),
            'itinerary_count' => (int) ($row['itinerary_count'] ?? 0),
            'schedule_count' => (int) ($row['schedule_count'] ?? 0),
            'created_at' => (string) $row['created_at'],
            'updated_at' => (string) $row['updated_at'],
        ];
    }

    private function existsByName(PDO $pdo, string $name, ?string $excludeId = null): bool
    {
        if ($excludeId !== null) {
            $stmt = $pdo->prepare('SELECT 1 FROM tour_packages WHERE name = :name AND id <> :id LIMIT 1');
            $stmt->execute([':name' => $name, ':id' => $excludeId]);
        } else {
            $stmt = $pdo->prepare('SELECT 1 FROM tour_packages WHERE name = :name LIMIT 1');
            $stmt->execute([':name' => $name]);
        }

        return $stmt->fetchColumn() !== false;
    }

    private function generateUniqueId(PDO $pdo, string $name): string
    {
        $slug = strtolower(trim($name));
        $slug = preg_replace('/[^a-z0-9]+/', '-', $slug) ?? '';
        $slug = trim($slug, '-');
        if ($slug === '') {
            $slug = 'tour';
        }

        $base = 'pkg-' . substr($slug, 0, 48);
        $candidate = $base;
        $checkStmt = $pdo->prepare('SELECT 1 FROM tour_packages WHERE id = :id LIMIT 1');

        for ($attempt = 0; $attempt < 10; $attempt++) {
            $checkStmt->execute([':id' => $candidate]);
            if ($checkStmt->fetchColumn() === false) {
                return $candidate;
            }
            $candidate = substr($base, 0, 56) . '-' . bin2hex(random_bytes(3));
        }

        return 'pkg-' . bin2hex(random_bytes(8));
    }

    private function trimIfString(mixed $value): mixed
    {
        return is_string($value) ? trim($value) : $value;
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

    private function isSafeImagePath(string $path): bool
    {
        if (str_contains($path, '..') || str_contains($path, "\0")) {
            return false;
        }

        if (preg_match('#^https?://#i', $path) === 1) {
            return filter_var($path, FILTER_VALIDATE_URL) !== false;
        }

        if (preg_match('#^[a-zA-Z][a-zA-Z0-9+.-]*:#', $path) === 1) {
            return false;
        }

        return preg_match('#^[a-zA-Z0-9/_.-]+$#', $path) === 1;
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
