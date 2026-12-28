<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Database;
use App\Core\Permissions;
use App\Core\Request;
use App\Core\Response;
use App\Core\Validator;
use PDO;
use PDOException;

/**
 * Tour Guides Management REST API Controller (Milestone 15).
 * Manages guide profiles, validated JSON arrays for languages/specialties,
 * and optional 1:1 linking to `Tour Guide` staff user accounts.
 */
final class TourGuideController
{
    private const DEFAULT_PAGE = 1;
    private const DEFAULT_PER_PAGE = 10;
    private const MAX_PER_PAGE = 100;

    private const MAX_ARRAY_ITEMS = 25;
    private const MAX_ITEM_LENGTH = 80;

    private const VALID_STATUSES = ['Active', 'Inactive'];
    private const VALID_AVAILABILITIES = ['Available', 'On Tour', 'Unavailable'];

    /** @var array<string, string> Explicit whitelist of sortable columns */
    private const SORT_COLUMNS = [
        'id' => 'g.id',
        'full_name' => 'g.full_name',
        'email' => 'g.email',
        'years_experience' => 'g.years_experience',
        'availability' => 'g.availability',
        'status' => 'g.status',
        'created_at' => 'g.created_at',
        'updated_at' => 'g.updated_at',
        'schedule_count' => 'schedule_count',
    ];

    private Database $database;
    private Validator $validator;

    public function __construct(Database $database, ?Validator $validator = null)
    {
        $this->database = $database;
        $this->validator = $validator ?? new Validator();
    }

    /**
     * GET /api/v1/guides
     * Single-query paginated list (no N+1) with search, filters, and whitelisted sort.
     */
    public function index(Request $request): Response
    {
        $pageParam = $request->getQueryParam('page');
        $perPageParam = $request->getQueryParam('per_page');
        $searchParam = trim((string) ($request->getQueryParam('search', '') ?? ''));
        $statusParam = trim((string) ($request->getQueryParam('status', '') ?? ''));
        $availabilityParam = trim((string) ($request->getQueryParam('availability', '') ?? ''));
        $languageParam = trim((string) ($request->getQueryParam('language', '') ?? ''));
        $specialtyParam = trim((string) ($request->getQueryParam('specialty', '') ?? ''));
        $sortParam = strtolower(trim((string) ($request->getQueryParam('sort', 'full_name') ?? 'full_name')));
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
            $errors['status'] = ['The status filter must be Active or Inactive.'];
        }

        if ($availabilityParam !== '' && !in_array($availabilityParam, self::VALID_AVAILABILITIES, true)) {
            $errors['availability'] = ['The availability filter must be Available, On Tour, or Unavailable.'];
        }

        if ($languageParam !== '' && mb_strlen($languageParam, 'UTF-8') > self::MAX_ITEM_LENGTH) {
            $errors['language'] = ['The language filter exceeds maximum length.'];
        }

        if ($specialtyParam !== '' && mb_strlen($specialtyParam, 'UTF-8') > self::MAX_ITEM_LENGTH) {
            $errors['specialty'] = ['The specialty filter exceeds maximum length.'];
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
            $whereClauses[] = "(g.full_name LIKE :search_name ESCAPE '\\\\' OR g.email LIKE :search_email ESCAPE '\\\\')";
            $params[':search_name'] = ['value' => $likeValue, 'type' => PDO::PARAM_STR];
            $params[':search_email'] = ['value' => $likeValue, 'type' => PDO::PARAM_STR];
        }

        if ($statusParam !== '') {
            $whereClauses[] = 'g.status = :status';
            $params[':status'] = ['value' => $statusParam, 'type' => PDO::PARAM_STR];
        }

        if ($availabilityParam !== '') {
            $whereClauses[] = 'g.availability = :availability';
            $params[':availability'] = ['value' => $availabilityParam, 'type' => PDO::PARAM_STR];
        }

        if ($languageParam !== '') {
            $whereClauses[] = "JSON_SEARCH(LOWER(CAST(g.languages_json AS CHAR)), 'one', LOWER(:language)) IS NOT NULL";
            $params[':language'] = ['value' => $languageParam, 'type' => PDO::PARAM_STR];
        }

        if ($specialtyParam !== '') {
            $whereClauses[] = "JSON_SEARCH(LOWER(CAST(g.specialties_json AS CHAR)), 'one', LOWER(:specialty)) IS NOT NULL";
            $params[':specialty'] = ['value' => $specialtyParam, 'type' => PDO::PARAM_STR];
        }

        $whereSql = $whereClauses !== [] ? (' WHERE ' . implode(' AND ', $whereClauses)) : '';
        $sortColumn = self::SORT_COLUMNS[$sortParam];
        $sortDirection = strtoupper($orderParam) === 'DESC' ? 'DESC' : 'ASC';
        $offset = ($page - 1) * $perPage;

        $pdo = $this->database->getConnection();

        $countStmt = $pdo->prepare('SELECT COUNT(*) FROM tour_guides g' . $whereSql);
        foreach ($params as $key => $spec) {
            $countStmt->bindValue($key, $spec['value'], $spec['type']);
        }
        $countStmt->execute();
        $total = (int) $countStmt->fetchColumn();

        $sql = 'SELECT g.id, g.user_id, g.full_name, g.email, g.phone, g.profile_image,
                       g.bio, g.years_experience, g.languages_json, g.specialties_json,
                       g.certifications, g.availability, g.status, g.created_at, g.updated_at,
                       u.full_name AS user_full_name, u.email AS user_email,
                       u.role AS user_role, u.status AS user_status,
                       (SELECT COUNT(*) FROM tour_schedules ts WHERE ts.guide_id = g.id) AS schedule_count
                FROM tour_guides g
                LEFT JOIN users u ON u.id = g.user_id'
            . $whereSql
            . " ORDER BY {$sortColumn} {$sortDirection}, g.id ASC"
            . ' LIMIT :limit OFFSET :offset';

        $stmt = $pdo->prepare($sql);
        foreach ($params as $key => $spec) {
            $stmt->bindValue($key, $spec['value'], $spec['type']);
        }
        $stmt->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
        $stmt->execute();

        $items = array_map([$this, 'formatGuide'], $stmt->fetchAll());
        $totalPages = $total > 0 ? (int) ceil($total / $perPage) : 0;

        return Response::success('Tour guides retrieved successfully.', [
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
                'availability' => $availabilityParam !== '' ? $availabilityParam : null,
                'language' => $languageParam !== '' ? $languageParam : null,
                'specialty' => $specialtyParam !== '' ? $specialtyParam : null,
                'sort' => $sortParam,
                'order' => $orderParam,
            ],
        ]);
    }

    /**
     * GET /api/v1/guides/{id}
     * Returns full guide profile, linked staff user (without sensitive fields),
     * and schedule status summary.
     */
    public function show(Request $request): Response
    {
        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid guide ID.', 400);
        }

        $pdo = $this->database->getConnection();
        $guide = $this->findGuideById($pdo, $id);
        if ($guide === null) {
            return Response::error('Tour guide not found.', 404);
        }

        $guide['schedules_summary'] = $this->fetchScheduleSummary($pdo, $id);

        return Response::success('Tour guide retrieved successfully.', [
            'guide' => $guide,
        ]);
    }

    /**
     * POST /api/v1/guides
     */
    public function store(Request $request): Response
    {
        $body = $request->getBody();
        $normalized = $this->normalizeCreatePayload($body);
        $errors = $this->validateGuideFields($normalized, true);

        $languagesResult = $this->parseStringArrayField(
            $body,
            array_key_exists('languages', $body) ? 'languages' : (array_key_exists('languages_json', $body) ? 'languages_json' : null),
            'languages'
        );
        if ($languagesResult['errors'] !== []) {
            $errors = array_merge($errors, $languagesResult['errors']);
        }

        $specialtiesResult = $this->parseStringArrayField(
            $body,
            array_key_exists('specialties', $body) ? 'specialties' : (array_key_exists('specialties_json', $body) ? 'specialties_json' : null),
            'specialties'
        );
        if ($specialtiesResult['errors'] !== []) {
            $errors = array_merge($errors, $specialtiesResult['errors']);
        }

        if ($errors !== []) {
            return Response::error('Validation failed.', 422, ['errors' => $errors]);
        }

        $pdo = $this->database->getConnection();

        if ($this->existsByEmail($pdo, (string) $normalized['email'])) {
            return Response::error('A tour guide with this email address already exists.', 409);
        }

        $userLinkCheck = $this->validateUserLink($pdo, $normalized['user_id']);
        if (!$userLinkCheck['ok']) {
            return Response::error($userLinkCheck['message'], $userLinkCheck['status']);
        }

        $id = $normalized['id'] ?? $this->generateUniqueId($pdo, (string) $normalized['full_name']);
        $languagesJson = json_encode($languagesResult['items'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '[]';
        $specialtiesJson = json_encode($specialtiesResult['items'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '[]';

        try {
            $stmt = $pdo->prepare(
                'INSERT INTO tour_guides
                    (id, user_id, full_name, email, phone, profile_image, bio, years_experience,
                     languages_json, specialties_json, certifications, availability, status)
                 VALUES
                    (:id, :user_id, :full_name, :email, :phone, :profile_image, :bio, :years_experience,
                     :languages_json, :specialties_json, :certifications, :availability, :status)'
            );
            $stmt->execute([
                ':id' => $id,
                ':user_id' => $normalized['user_id'],
                ':full_name' => $normalized['full_name'],
                ':email' => $normalized['email'],
                ':phone' => $normalized['phone'],
                ':profile_image' => $normalized['profile_image'],
                ':bio' => $normalized['bio'],
                ':years_experience' => (int) $normalized['years_experience'],
                ':languages_json' => $languagesJson,
                ':specialties_json' => $specialtiesJson,
                ':certifications' => $normalized['certifications'],
                ':availability' => $normalized['availability'],
                ':status' => $normalized['status'],
            ]);
        } catch (PDOException $e) {
            if ($this->isDuplicateConstraintError($e)) {
                return Response::error('A tour guide with this identifier, email, or linked user account already exists.', 409);
            }
            if ($this->isForeignKeyConstraintError($e)) {
                return Response::error('Referenced staff user account does not exist.', 422);
            }
            throw $e;
        }

        $created = $this->findGuideById($pdo, $id);
        if ($created !== null) {
            $created['schedules_summary'] = $this->fetchScheduleSummary($pdo, $id);
        }

        return Response::success('Tour guide created successfully.', [
            'guide' => $created,
        ], 201);
    }

    /**
     * PUT /api/v1/guides/{id}
     */
    public function update(Request $request): Response
    {
        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid guide ID.', 400);
        }

        $pdo = $this->database->getConnection();
        $existing = $this->findGuideById($pdo, $id);
        if ($existing === null) {
            return Response::error('Tour guide not found.', 404);
        }

        $body = $request->getBody();
        if ($body === []) {
            return Response::error('At least one updatable field is required.', 422);
        }

        $merged = [
            'id' => null,
            'user_id' => array_key_exists('user_id', $body)
                ? $this->nullableTrimmedString($body['user_id'])
                : $existing['user_id'],
            'full_name' => array_key_exists('full_name', $body)
                ? $this->trimIfString($body['full_name'])
                : $existing['full_name'],
            'email' => array_key_exists('email', $body)
                ? (is_string($body['email']) ? strtolower(trim($body['email'])) : $body['email'])
                : $existing['email'],
            'phone' => array_key_exists('phone', $body)
                ? $this->trimIfString($body['phone'])
                : $existing['phone'],
            'profile_image' => array_key_exists('profile_image', $body)
                ? $this->nullableTrimmedString($body['profile_image'])
                : $existing['profile_image'],
            'bio' => array_key_exists('bio', $body)
                ? $this->trimIfString($body['bio'])
                : $existing['bio'],
            'years_experience' => array_key_exists('years_experience', $body)
                ? $body['years_experience']
                : $existing['years_experience'],
            'certifications' => array_key_exists('certifications', $body)
                ? $this->nullableTrimmedString($body['certifications'])
                : $existing['certifications'],
            'availability' => array_key_exists('availability', $body)
                ? $this->trimIfString($body['availability'])
                : $existing['availability'],
            'status' => array_key_exists('status', $body)
                ? $this->trimIfString($body['status'])
                : $existing['status'],
        ];

        $errors = $this->validateGuideFields($merged, false);

        $langKey = array_key_exists('languages', $body) ? 'languages' : (array_key_exists('languages_json', $body) ? 'languages_json' : null);
        $languages = $existing['languages'];
        if ($langKey !== null) {
            $langResult = $this->parseStringArrayField($body, $langKey, 'languages');
            if ($langResult['errors'] !== []) {
                $errors = array_merge($errors, $langResult['errors']);
            } else {
                $languages = $langResult['items'];
            }
        }

        $specKey = array_key_exists('specialties', $body) ? 'specialties' : (array_key_exists('specialties_json', $body) ? 'specialties_json' : null);
        $specialties = $existing['specialties'];
        if ($specKey !== null) {
            $specResult = $this->parseStringArrayField($body, $specKey, 'specialties');
            if ($specResult['errors'] !== []) {
                $errors = array_merge($errors, $specResult['errors']);
            } else {
                $specialties = $specResult['items'];
            }
        }

        if ($errors !== []) {
            return Response::error('Validation failed.', 422, ['errors' => $errors]);
        }

        if ($this->existsByEmail($pdo, (string) $merged['email'], $id)) {
            return Response::error('Another tour guide with this email address already exists.', 409);
        }

        $userLinkCheck = $this->validateUserLink($pdo, $merged['user_id'], $id);
        if (!$userLinkCheck['ok']) {
            return Response::error($userLinkCheck['message'], $userLinkCheck['status']);
        }

        $languagesJson = json_encode($languages, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '[]';
        $specialtiesJson = json_encode($specialties, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '[]';

        try {
            $stmt = $pdo->prepare(
                'UPDATE tour_guides
                 SET user_id = :user_id,
                     full_name = :full_name,
                     email = :email,
                     phone = :phone,
                     profile_image = :profile_image,
                     bio = :bio,
                     years_experience = :years_experience,
                     languages_json = :languages_json,
                     specialties_json = :specialties_json,
                     certifications = :certifications,
                     availability = :availability,
                     status = :status
                 WHERE id = :id'
            );
            $stmt->execute([
                ':user_id' => $merged['user_id'],
                ':full_name' => $merged['full_name'],
                ':email' => $merged['email'],
                ':phone' => $merged['phone'],
                ':profile_image' => $merged['profile_image'],
                ':bio' => $merged['bio'],
                ':years_experience' => (int) $merged['years_experience'],
                ':languages_json' => $languagesJson,
                ':specialties_json' => $specialtiesJson,
                ':certifications' => $merged['certifications'],
                ':availability' => $merged['availability'],
                ':status' => $merged['status'],
                ':id' => $id,
            ]);
        } catch (PDOException $e) {
            if ($this->isDuplicateConstraintError($e)) {
                return Response::error('Another tour guide with this email or linked user account already exists.', 409);
            }
            if ($this->isForeignKeyConstraintError($e)) {
                return Response::error('Referenced staff user account does not exist.', 422);
            }
            throw $e;
        }

        $updated = $this->findGuideById($pdo, $id);
        if ($updated !== null) {
            $updated['schedules_summary'] = $this->fetchScheduleSummary($pdo, $id);
        }

        return Response::success('Tour guide updated successfully.', [
            'guide' => $updated,
        ]);
    }

    /**
     * DELETE /api/v1/guides/{id}
     * Atomic check rejecting deletion when referenced by schedules (HTTP 409).
     * Never deletes the associated staff user account.
     */
    public function destroy(Request $request): Response
    {
        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid guide ID.', 400);
        }

        $pdo = $this->database->getConnection();
        $pdo->beginTransaction();

        try {
            $lockStmt = $pdo->prepare('SELECT id FROM tour_guides WHERE id = :id FOR UPDATE');
            $lockStmt->execute([':id' => $id]);
            if ($lockStmt->fetchColumn() === false) {
                $pdo->rollBack();
                return Response::error('Tour guide not found.', 404);
            }

            $schedStmt = $pdo->prepare('SELECT COUNT(*) FROM tour_schedules WHERE guide_id = :id');
            $schedStmt->execute([':id' => $id]);
            $scheduleCount = (int) $schedStmt->fetchColumn();

            if ($scheduleCount > 0) {
                $pdo->rollBack();
                return Response::error(
                    sprintf(
                        'Cannot delete tour guide because %d tour schedule%s %s this guide.',
                        $scheduleCount,
                        $scheduleCount === 1 ? '' : 's',
                        $scheduleCount === 1 ? 'references' : 'reference'
                    ),
                    409,
                    ['schedule_count' => $scheduleCount]
                );
            }

            $delStmt = $pdo->prepare('DELETE FROM tour_guides WHERE id = :id');
            $delStmt->execute([':id' => $id]);

            $pdo->commit();

            return Response::success('Tour guide deleted successfully.', [
                'deleted' => true,
                'id' => $id,
            ]);
        } catch (PDOException $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }

            if ($this->isForeignKeyConstraintError($e)) {
                return Response::error(
                    'Cannot delete tour guide because related schedules still reference this guide.',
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

        $rawAvailability = array_key_exists('availability', $body) ? $this->trimIfString($body['availability']) : 'Available';
        $rawStatus = array_key_exists('status', $body) ? $this->trimIfString($body['status']) : 'Active';

        return [
            'id' => $rawId,
            'user_id' => array_key_exists('user_id', $body) ? $this->nullableTrimmedString($body['user_id']) : null,
            'full_name' => $this->trimIfString($body['full_name'] ?? null),
            'email' => is_string($body['email'] ?? null) ? strtolower(trim($body['email'])) : ($body['email'] ?? null),
            'phone' => $this->trimIfString($body['phone'] ?? null),
            'profile_image' => array_key_exists('profile_image', $body) ? $this->nullableTrimmedString($body['profile_image']) : null,
            'bio' => $this->trimIfString($body['bio'] ?? null),
            'years_experience' => $body['years_experience'] ?? 0,
            'certifications' => array_key_exists('certifications', $body) ? $this->nullableTrimmedString($body['certifications']) : null,
            'availability' => $rawAvailability === '' ? 'Available' : $rawAvailability,
            'status' => $rawStatus === '' ? 'Active' : $rawStatus,
        ];
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, array<int, string>>
     */
    private function validateGuideFields(array $data, bool $isCreate): array
    {
        $rules = [
            'user_id' => 'string|maxLength:64',
            'full_name' => 'required|string|minLength:2|maxLength:150',
            'email' => 'required|string|email|maxLength:191',
            'phone' => 'required|string|minLength:7|maxLength:40',
            'profile_image' => 'string|maxLength:255',
            'bio' => 'required|string|minLength:10|maxLength:5000',
            'years_experience' => 'required|integer',
            'certifications' => 'string|maxLength:500',
            'availability' => 'required|string',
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

        if (!isset($errors['phone']) && is_string($data['phone']) && preg_match('/^[+\d][\d\s\-()]{5,39}$/', $data['phone']) !== 1) {
            $errors['phone'][] = 'The phone field must be a valid phone number.';
        }

        if (!isset($errors['years_experience'])) {
            $exp = (int) $data['years_experience'];
            if ($exp < 0 || $exp > 80) {
                $errors['years_experience'][] = 'The years_experience field must be between 0 and 80.';
            }
        }

        if (!isset($errors['profile_image']) && is_string($data['profile_image']) && $data['profile_image'] !== '' && !$this->isSafeImagePath($data['profile_image'])) {
            $errors['profile_image'][] = 'The profile_image must be a safe relative asset path or http(s) URL.';
        }

        if (!is_string($data['availability']) || !in_array($data['availability'], self::VALID_AVAILABILITIES, true)) {
            $errors['availability'][] = 'The availability field must be Available, On Tour, or Unavailable.';
        }

        if (!is_string($data['status']) || !in_array($data['status'], self::VALID_STATUSES, true)) {
            $errors['status'][] = 'The status field must be Active or Inactive.';
        }

        return $errors;
    }

    /**
     * Validates languages/specialties as strict JSON string arrays.
     * Trims items, rejects empty/non-string/overlong entries, and deduplicates case-insensitively.
     *
     * @param array<string, mixed> $body
     * @return array{items: array<int, string>, errors: array<string, array<int, string>>}
     */
    private function parseStringArrayField(array $body, ?string $sourceKey, string $errorKey): array
    {
        if ($sourceKey === null || $body[$sourceKey] === null) {
            return ['items' => [], 'errors' => []];
        }

        $raw = $body[$sourceKey];
        if (!is_array($raw) || array_is_list($raw) === false) {
            return [
                'items' => [],
                'errors' => [
                    $errorKey => ["The {$errorKey} field must be a JSON array of strings."],
                ],
            ];
        }

        if (count($raw) > self::MAX_ARRAY_ITEMS) {
            return [
                'items' => [],
                'errors' => [
                    $errorKey => ["The {$errorKey} field may contain at most " . self::MAX_ARRAY_ITEMS . ' items.'],
                ],
            ];
        }

        $normalized = [];
        $seenLower = [];
        $errors = [];

        foreach ($raw as $index => $item) {
            if (!is_string($item)) {
                $errors[] = "Item at index {$index} in {$errorKey} must be a string.";
                continue;
            }

            $trimmed = trim($item);
            if ($trimmed === '') {
                $errors[] = "Item at index {$index} in {$errorKey} cannot be empty.";
                continue;
            }

            if (mb_strlen($trimmed, 'UTF-8') > self::MAX_ITEM_LENGTH) {
                $errors[] = "Item at index {$index} in {$errorKey} must not exceed " . self::MAX_ITEM_LENGTH . ' characters.';
                continue;
            }

            $lowerKey = mb_strtolower($trimmed, 'UTF-8');
            if (isset($seenLower[$lowerKey])) {
                continue; // Deduplicate case-insensitively after trimming
            }

            $seenLower[$lowerKey] = true;
            $normalized[] = $trimmed;
        }

        if ($errors !== []) {
            return ['items' => [], 'errors' => [$errorKey => $errors]];
        }

        return ['items' => $normalized, 'errors' => []];
    }

    /**
     * Validates optional user_id linking rules:
     * - User must exist (422)
     * - User role must be strictly `Tour Guide` (422)
     * - User must not already be linked to another guide profile (409)
     *
     * @return array{ok: bool, status: int, message: string}
     */
    private function validateUserLink(PDO $pdo, mixed $userId, ?string $excludeGuideId = null): array
    {
        if ($userId === null || $userId === '') {
            return ['ok' => true, 'status' => 200, 'message' => ''];
        }

        $stmt = $pdo->prepare('SELECT id, role FROM users WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => (string) $userId]);
        $userRow = $stmt->fetch();

        if (!is_array($userRow)) {
            return [
                'ok' => false,
                'status' => 422,
                'message' => 'Referenced staff user account does not exist.',
            ];
        }

        if ((string) ($userRow['role'] ?? '') !== Permissions::ROLE_TOUR_GUIDE) {
            return [
                'ok' => false,
                'status' => 422,
                'message' => 'Only users with the Tour Guide role can be linked to a guide profile.',
            ];
        }

        if ($excludeGuideId !== null) {
            $dupStmt = $pdo->prepare(
                'SELECT id FROM tour_guides WHERE user_id = :user_id AND id <> :exclude_id LIMIT 1'
            );
            $dupStmt->execute([':user_id' => (string) $userId, ':exclude_id' => $excludeGuideId]);
        } else {
            $dupStmt = $pdo->prepare(
                'SELECT id FROM tour_guides WHERE user_id = :user_id LIMIT 1'
            );
            $dupStmt->execute([':user_id' => (string) $userId]);
        }

        if ($dupStmt->fetchColumn() !== false) {
            return [
                'ok' => false,
                'status' => 409,
                'message' => 'This staff user account is already linked to another tour guide profile.',
            ];
        }

        return ['ok' => true, 'status' => 200, 'message' => ''];
    }

    /**
     * @return array<string, mixed>|null
     */
    private function findGuideById(PDO $pdo, string $id): ?array
    {
        $stmt = $pdo->prepare(
            'SELECT g.id, g.user_id, g.full_name, g.email, g.phone, g.profile_image,
                    g.bio, g.years_experience, g.languages_json, g.specialties_json,
                    g.certifications, g.availability, g.status, g.created_at, g.updated_at,
                    u.full_name AS user_full_name, u.email AS user_email,
                    u.role AS user_role, u.status AS user_status,
                    (SELECT COUNT(*) FROM tour_schedules ts WHERE ts.guide_id = g.id) AS schedule_count
             FROM tour_guides g
             LEFT JOIN users u ON u.id = g.user_id
             WHERE g.id = :id
             LIMIT 1'
        );
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();

        return is_array($row) ? $this->formatGuide($row) : null;
    }

    /**
     * @return array<string, int>
     */
    private function fetchScheduleSummary(PDO $pdo, string $guideId): array
    {
        $stmt = $pdo->prepare(
            "SELECT
                COUNT(*) AS total,
                COALESCE(SUM(CASE WHEN status = 'Upcoming' THEN 1 ELSE 0 END), 0) AS upcoming,
                COALESCE(SUM(CASE WHEN status = 'Ongoing' THEN 1 ELSE 0 END), 0) AS ongoing,
                COALESCE(SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END), 0) AS completed,
                COALESCE(SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END), 0) AS cancelled
             FROM tour_schedules
             WHERE guide_id = :guide_id"
        );
        $stmt->execute([':guide_id' => $guideId]);
        $row = $stmt->fetch();

        return [
            'total' => (int) ($row['total'] ?? 0),
            'upcoming' => (int) ($row['upcoming'] ?? 0),
            'ongoing' => (int) ($row['ongoing'] ?? 0),
            'completed' => (int) ($row['completed'] ?? 0),
            'cancelled' => (int) ($row['cancelled'] ?? 0),
        ];
    }

    /**
     * Builds the safe public guide DTO (strictly excludes password_hash / auth internals).
     *
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function formatGuide(array $row): array
    {
        $linkedUser = null;
        if ($row['user_id'] !== null && $row['user_email'] !== null) {
            $linkedUser = [
                'id' => (string) $row['user_id'],
                'full_name' => (string) $row['user_full_name'],
                'email' => (string) $row['user_email'],
                'role' => (string) $row['user_role'],
                'status' => (string) $row['user_status'],
            ];
        }

        return [
            'id' => (string) $row['id'],
            'user_id' => $row['user_id'] !== null ? (string) $row['user_id'] : null,
            'full_name' => (string) $row['full_name'],
            'email' => (string) $row['email'],
            'phone' => (string) $row['phone'],
            'profile_image' => $row['profile_image'] !== null ? (string) $row['profile_image'] : null,
            'bio' => (string) $row['bio'],
            'years_experience' => (int) $row['years_experience'],
            'languages' => $this->decodeJsonArray($row['languages_json'] ?? null),
            'specialties' => $this->decodeJsonArray($row['specialties_json'] ?? null),
            'certifications' => $row['certifications'] !== null ? (string) $row['certifications'] : null,
            'availability' => (string) $row['availability'],
            'status' => (string) $row['status'],
            'schedule_count' => (int) ($row['schedule_count'] ?? 0),
            'user' => $linkedUser,
            'created_at' => (string) $row['created_at'],
            'updated_at' => (string) $row['updated_at'],
        ];
    }

    /**
     * @return array<int, string>
     */
    private function decodeJsonArray(mixed $raw): array
    {
        if (!is_string($raw) || trim($raw) === '') {
            return [];
        }

        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            return [];
        }

        return array_values(array_map('strval', array_filter($decoded, 'is_string')));
    }

    private function existsByEmail(PDO $pdo, string $email, ?string $excludeId = null): bool
    {
        if ($excludeId !== null) {
            $stmt = $pdo->prepare('SELECT 1 FROM tour_guides WHERE email = :email AND id <> :id LIMIT 1');
            $stmt->execute([':email' => $email, ':id' => $excludeId]);
        } else {
            $stmt = $pdo->prepare('SELECT 1 FROM tour_guides WHERE email = :email LIMIT 1');
            $stmt->execute([':email' => $email]);
        }

        return $stmt->fetchColumn() !== false;
    }

    private function generateUniqueId(PDO $pdo, string $fullName): string
    {
        $slug = strtolower(trim($fullName));
        $slug = preg_replace('/[^a-z0-9]+/', '-', $slug) ?? '';
        $slug = trim($slug, '-');
        if ($slug === '') {
            $slug = 'member';
        }

        $base = 'guide-' . substr($slug, 0, 46);
        $candidate = $base;
        $checkStmt = $pdo->prepare('SELECT 1 FROM tour_guides WHERE id = :id LIMIT 1');

        for ($attempt = 0; $attempt < 10; $attempt++) {
            $checkStmt->execute([':id' => $candidate]);
            if ($checkStmt->fetchColumn() === false) {
                return $candidate;
            }
            $candidate = substr($base, 0, 55) . '-' . bin2hex(random_bytes(3));
        }

        return 'guide-' . bin2hex(random_bytes(8));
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
