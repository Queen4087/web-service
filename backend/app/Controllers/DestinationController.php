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
 * Destinations Management REST API Controller (Milestone 13).
 * Uses PDO prepared statements, explicit sorting whitelists, centralized
 * Validator rules, and atomic referential-integrity checks.
 */
final class DestinationController
{
    private const DEFAULT_PAGE = 1;
    private const DEFAULT_PER_PAGE = 10;
    private const MAX_PER_PAGE = 100;

    private const VALID_STATUSES = ['Active', 'Inactive'];
    private const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
    /** @var array<string, string> Allowed server-detected MIME types mapped to safe extensions */
    private const ALLOWED_IMAGE_MIMES = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
    ];

    /** @var array<string, string> Explicit whitelist of sortable columns */
    private const SORT_COLUMNS = [
        'id' => 'd.id',
        'name' => 'd.name',
        'city' => 'd.city',
        'region' => 'd.region',
        'status' => 'd.status',
        'created_at' => 'd.created_at',
        'updated_at' => 'd.updated_at',
        'package_count' => 'package_count',
    ];

    private Database $database;
    private Validator $validator;

    public function __construct(Database $database, ?Validator $validator = null)
    {
        $this->database = $database;
        $this->validator = $validator ?? new Validator();
    }

    /**
     * GET /api/v1/destinations
     * Paginated listing with search (name/region), optional region/status filters,
     * and whitelisted column sorting.
     */
    public function index(Request $request): Response
    {
        $pageParam = $request->getQueryParam('page');
        $perPageParam = $request->getQueryParam('per_page');
        $searchParam = trim((string) ($request->getQueryParam('search', '') ?? ''));
        $regionParam = trim((string) ($request->getQueryParam('region', '') ?? ''));
        $statusParam = trim((string) ($request->getQueryParam('status', '') ?? ''));
        $sortParam = strtolower(trim((string) ($request->getQueryParam('sort', 'name') ?? 'name')));
        $orderParam = strtolower(trim((string) ($request->getQueryParam('order', 'asc') ?? 'asc')));

        $errors = [];

        $page = self::DEFAULT_PAGE;
        if ($pageParam !== null && $pageParam !== '') {
            if (!is_numeric($pageParam) || (string) (int) $pageParam !== trim((string) $pageParam) || (int) $pageParam < 1) {
                $errors['page'] = ['The page parameter must be an integer greater than or equal to 1.'];
            } else {
                $page = (int) $pageParam;
            }
        }

        $perPage = self::DEFAULT_PER_PAGE;
        if ($perPageParam !== null && $perPageParam !== '') {
            if (!is_numeric($perPageParam) || (string) (int) $perPageParam !== trim((string) $perPageParam) || (int) $perPageParam < 1) {
                $errors['per_page'] = ['The per_page parameter must be an integer greater than or equal to 1.'];
            } else {
                $perPage = min(self::MAX_PER_PAGE, (int) $perPageParam);
            }
        }

        if ($statusParam !== '' && !in_array($statusParam, self::VALID_STATUSES, true)) {
            $errors['status'] = ['The status filter must be either Active or Inactive.'];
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
            // Unique named placeholders required when ATTR_EMULATE_PREPARES is false.
            $whereClauses[] = "(d.name LIKE :search_name ESCAPE '\\\\' OR d.region LIKE :search_region ESCAPE '\\\\')";
            $params[':search_name'] = $likeValue;
            $params[':search_region'] = $likeValue;
        }

        if ($regionParam !== '') {
            $whereClauses[] = 'd.region = :region';
            $params[':region'] = $regionParam;
        }

        if ($statusParam !== '') {
            $whereClauses[] = 'd.status = :status';
            $params[':status'] = $statusParam;
        }

        $whereSql = $whereClauses !== [] ? (' WHERE ' . implode(' AND ', $whereClauses)) : '';
        $sortColumn = self::SORT_COLUMNS[$sortParam];
        $sortDirection = strtoupper($orderParam) === 'DESC' ? 'DESC' : 'ASC';
        $offset = ($page - 1) * $perPage;

        $pdo = $this->database->getConnection();

        $countStmt = $pdo->prepare('SELECT COUNT(*) FROM destinations d' . $whereSql);
        foreach ($params as $key => $value) {
            $countStmt->bindValue($key, $value, PDO::PARAM_STR);
        }
        $countStmt->execute();
        $total = (int) $countStmt->fetchColumn();

        $sql = 'SELECT d.id, d.name, d.city, d.region, d.short_description, d.full_description,
                       d.image_path, d.image_alt, d.status, d.created_at, d.updated_at,
                       COUNT(pd.package_id) AS package_count
                FROM destinations d
                LEFT JOIN package_destinations pd ON pd.destination_id = d.id'
            . $whereSql
            . ' GROUP BY d.id, d.name, d.city, d.region, d.short_description, d.full_description,
                         d.image_path, d.image_alt, d.status, d.created_at, d.updated_at'
            . " ORDER BY {$sortColumn} {$sortDirection}, d.id ASC"
            . ' LIMIT :limit OFFSET :offset';

        $stmt = $pdo->prepare($sql);
        foreach ($params as $key => $value) {
            $stmt->bindValue($key, $value, PDO::PARAM_STR);
        }
        $stmt->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
        $stmt->execute();

        $items = array_map([$this, 'formatDestination'], $stmt->fetchAll());
        $totalPages = $total > 0 ? (int) ceil($total / $perPage) : 0;

        return Response::success('Destinations retrieved successfully.', [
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
                'region' => $regionParam !== '' ? $regionParam : null,
                'status' => $statusParam !== '' ? $statusParam : null,
                'sort' => $sortParam,
                'order' => $orderParam,
            ],
        ]);
    }

    /**
     * GET /api/v1/destinations/{id}
     */
    public function show(Request $request): Response
    {
        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid destination ID.', 400);
        }

        $record = $this->findDestinationById($id);
        if ($record === null) {
            return Response::error('Destination not found.', 404);
        }

        return Response::success('Destination retrieved successfully.', [
            'destination' => $record,
        ]);
    }

    /**
     * POST /api/v1/destinations
     */
    public function store(Request $request): Response
    {
        $body = $request->getBody();
        $normalized = $this->normalizeCreatePayload($body);

        $rules = [
            'name' => 'required|string|minLength:2|maxLength:150',
            'city' => 'required|string|minLength:2|maxLength:120',
            'region' => 'required|string|minLength:2|maxLength:120',
            'short_description' => 'required|string|minLength:5|maxLength:500',
            'full_description' => 'required|string|minLength:10|maxLength:5000',
            'image_path' => 'required|string|maxLength:255',
            'image_alt' => 'string|maxLength:255',
            'status' => 'required|string',
        ];

        if ($normalized['id'] !== null) {
            $rules['id'] = 'string|minLength:2|maxLength:64';
        }

        $this->validator->validate($normalized, $rules);
        $errors = $this->validator->errors();

        if (!in_array($normalized['status'], self::VALID_STATUSES, true)) {
            $errors['status'][] = 'The status field must be either Active or Inactive.';
        }

        if ($normalized['id'] !== null && preg_match('/^[a-zA-Z0-9_-]+$/', $normalized['id']) !== 1) {
            $errors['id'][] = 'The id field may only contain letters, numbers, hyphens, and underscores.';
        }

        if ($normalized['image_path'] !== '' && is_string($normalized['image_path']) && !$this->isSafeImagePath($normalized['image_path'])) {
            $errors['image_path'][] = 'The image_path must be a safe relative asset path or http(s) URL.';
        }

        if ($errors !== []) {
            return Response::error('Validation failed.', 422, ['errors' => $errors]);
        }

        $pdo = $this->database->getConnection();

        // Check duplicate (name, region) proactively for a clear 409 conflict message.
        if ($this->existsByNameAndRegion($pdo, $normalized['name'], $normalized['region'])) {
            return Response::error(
                'A destination with this name already exists in the selected region.',
                409
            );
        }

        $id = $normalized['id'] ?? $this->generateUniqueId($pdo, $normalized['name']);

        try {
            $stmt = $pdo->prepare(
                'INSERT INTO destinations
                    (id, name, city, region, short_description, full_description, image_path, image_alt, status)
                 VALUES
                    (:id, :name, :city, :region, :short_description, :full_description, :image_path, :image_alt, :status)'
            );
            $stmt->execute([
                ':id' => $id,
                ':name' => $normalized['name'],
                ':city' => $normalized['city'],
                ':region' => $normalized['region'],
                ':short_description' => $normalized['short_description'],
                ':full_description' => $normalized['full_description'],
                ':image_path' => $normalized['image_path'],
                ':image_alt' => $normalized['image_alt'],
                ':status' => $normalized['status'],
            ]);
        } catch (PDOException $e) {
            if ($this->isDuplicateConstraintError($e)) {
                return Response::error(
                    'A destination with this identifier or name and region already exists.',
                    409
                );
            }
            throw $e;
        }

        $created = $this->findDestinationById($id);

        return Response::success('Destination created successfully.', [
            'destination' => $created,
        ], 201);
    }

    /**
     * POST /api/v1/destinations/upload-image
     * Validates and stores an uploaded destination image (JPG, PNG, or WebP, max 5 MB)
     * under assets/images/uploads/ and returns its project-root-relative image_path.
     */
    public function uploadImage(Request $request): Response
    {
        $contentLength = (int) ($request->getHeader('content-length') ?? '0');
        if (!isset($_FILES['image']) || !is_array($_FILES['image'])) {
            if ($contentLength > 0 && $_FILES === []) {
                return Response::error(
                    'The uploaded file exceeds the server post size limit.',
                    413,
                    ['errors' => ['image' => ['The uploaded file is too large.']]]
                );
            }

            return Response::error(
                'No image file was uploaded.',
                422,
                ['errors' => ['image' => ['Please select a JPG, PNG, or WebP image to upload.']]]
            );
        }

        $file = $_FILES['image'];
        $errorCode = isset($file['error']) ? (int) $file['error'] : UPLOAD_ERR_NO_FILE;
        if ($errorCode !== UPLOAD_ERR_OK) {
            $status = in_array($errorCode, [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) ? 413 : 422;
            $message = match ($errorCode) {
                UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE => 'The uploaded image exceeds the maximum allowed size (5 MB).',
                UPLOAD_ERR_PARTIAL => 'The image upload was interrupted. Please try again.',
                UPLOAD_ERR_NO_FILE => 'Please select a JPG, PNG, or WebP image to upload.',
                default => 'Failed to upload image file.',
            };

            return Response::error($message, $status, ['errors' => ['image' => [$message]]]);
        }

        $tmpPath = isset($file['tmp_name']) ? (string) $file['tmp_name'] : '';
        if ($tmpPath === '' || !is_uploaded_file($tmpPath)) {
            return Response::error(
                'Invalid uploaded file.',
                422,
                ['errors' => ['image' => ['The uploaded file could not be verified.']]]
            );
        }

        $actualSize = @filesize($tmpPath);
        if ($actualSize === false || $actualSize <= 0) {
            return Response::error(
                'The uploaded image file is empty.',
                422,
                ['errors' => ['image' => ['The uploaded image file is empty.']]]
            );
        }

        if ($actualSize > self::MAX_IMAGE_BYTES) {
            return Response::error(
                'Image size must not exceed 5 MB.',
                413,
                ['errors' => ['image' => ['Image size must not exceed 5 MB.']]]
            );
        }

        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        $detectedMime = $finfo->file($tmpPath);
        if (!is_string($detectedMime) || !array_key_exists($detectedMime, self::ALLOWED_IMAGE_MIMES)) {
            return Response::error(
                'Unsupported image format. Only JPG, PNG, and WebP images are allowed.',
                422,
                ['errors' => ['image' => ['Only JPG, PNG, and WebP images are allowed.']]]
            );
        }

        $imageInfo = @getimagesize($tmpPath);
        if (
            !is_array($imageInfo)
            || ($imageInfo[0] ?? 0) < 1
            || ($imageInfo[1] ?? 0) < 1
            || !isset($imageInfo['mime'])
            || !array_key_exists((string) $imageInfo['mime'], self::ALLOWED_IMAGE_MIMES)
        ) {
            return Response::error(
                'The uploaded file is not a valid image.',
                422,
                ['errors' => ['image' => ['The uploaded file is not a valid image.']]]
            );
        }

        $extension = self::ALLOWED_IMAGE_MIMES[$detectedMime];
        $projectRoot = dirname(__DIR__, 3);
        $uploadDir = $projectRoot
            . DIRECTORY_SEPARATOR . 'assets'
            . DIRECTORY_SEPARATOR . 'images'
            . DIRECTORY_SEPARATOR . 'uploads';

        if (!is_dir($uploadDir) && !@mkdir($uploadDir, 0755, true) && !is_dir($uploadDir)) {
            return Response::error('Unable to prepare image upload directory.', 500);
        }

        $htaccessPath = $uploadDir . DIRECTORY_SEPARATOR . '.htaccess';
        if (!is_file($htaccessPath)) {
            $htaccessContent = "Options -Indexes -ExecCGI\n\n"
                . "<IfModule mod_authz_core.c>\n"
                . "    Require all denied\n"
                . "    <FilesMatch \"\\.(jpg|jpeg|png|webp)$\">\n"
                . "        Require all granted\n"
                . "    </FilesMatch>\n"
                . "</IfModule>\n";
            @file_put_contents($htaccessPath, $htaccessContent);
        }

        $filename = 'dest-' . bin2hex(random_bytes(8)) . '.' . $extension;
        $targetPath = $uploadDir . DIRECTORY_SEPARATOR . $filename;

        if (!@move_uploaded_file($tmpPath, $targetPath)) {
            return Response::error('Failed to save uploaded image.', 500);
        }

        @chmod($targetPath, 0644);

        return Response::success('Destination image uploaded successfully.', [
            'image_path' => 'assets/images/uploads/' . $filename,
            'mime_type' => $detectedMime,
            'size' => $actualSize,
        ], 201);
    }

    /**
     * PUT /api/v1/destinations/{id}
     */
    public function update(Request $request): Response
    {
        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid destination ID.', 400);
        }

        $existing = $this->findDestinationById($id);
        if ($existing === null) {
            return Response::error('Destination not found.', 404);
        }

        $body = $request->getBody();
        if ($body === []) {
            return Response::error('At least one updatable field is required.', 422);
        }

        $merged = [
            'name' => array_key_exists('name', $body) ? $this->trimIfString($body['name']) : $existing['name'],
            'city' => array_key_exists('city', $body) ? $this->trimIfString($body['city']) : $existing['city'],
            'region' => array_key_exists('region', $body) ? $this->trimIfString($body['region']) : $existing['region'],
            'short_description' => array_key_exists('short_description', $body)
                ? $this->trimIfString($body['short_description'])
                : $existing['short_description'],
            'full_description' => array_key_exists('full_description', $body)
                ? $this->trimIfString($body['full_description'])
                : $existing['full_description'],
            'image_path' => array_key_exists('image_path', $body)
                ? $this->trimIfString($body['image_path'])
                : $existing['image_path'],
            'image_alt' => array_key_exists('image_alt', $body)
                ? $this->nullableTrimmedString($body['image_alt'])
                : $existing['image_alt'],
            'status' => array_key_exists('status', $body)
                ? $this->trimIfString($body['status'])
                : $existing['status'],
        ];

        $this->validator->validate($merged, [
            'name' => 'required|string|minLength:2|maxLength:150',
            'city' => 'required|string|minLength:2|maxLength:120',
            'region' => 'required|string|minLength:2|maxLength:120',
            'short_description' => 'required|string|minLength:5|maxLength:500',
            'full_description' => 'required|string|minLength:10|maxLength:5000',
            'image_path' => 'required|string|maxLength:255',
            'image_alt' => 'string|maxLength:255',
            'status' => 'required|string',
        ]);
        $errors = $this->validator->errors();

        if (!is_string($merged['status']) || !in_array($merged['status'], self::VALID_STATUSES, true)) {
            $errors['status'][] = 'The status field must be either Active or Inactive.';
        }

        if (is_string($merged['image_path']) && $merged['image_path'] !== '' && !$this->isSafeImagePath($merged['image_path'])) {
            $errors['image_path'][] = 'The image_path must be a safe relative asset path or http(s) URL.';
        }

        if ($errors !== []) {
            return Response::error('Validation failed.', 422, ['errors' => $errors]);
        }

        $pdo = $this->database->getConnection();

        if ($this->existsByNameAndRegion($pdo, $merged['name'], $merged['region'], $id)) {
            return Response::error(
                'Another destination with this name already exists in the selected region.',
                409
            );
        }

        try {
            $stmt = $pdo->prepare(
                'UPDATE destinations
                 SET name = :name,
                     city = :city,
                     region = :region,
                     short_description = :short_description,
                     full_description = :full_description,
                     image_path = :image_path,
                     image_alt = :image_alt,
                     status = :status
                 WHERE id = :id'
            );
            $stmt->execute([
                ':name' => $merged['name'],
                ':city' => $merged['city'],
                ':region' => $merged['region'],
                ':short_description' => $merged['short_description'],
                ':full_description' => $merged['full_description'],
                ':image_path' => $merged['image_path'],
                ':image_alt' => $merged['image_alt'],
                ':status' => $merged['status'],
                ':id' => $id,
            ]);
        } catch (PDOException $e) {
            if ($this->isDuplicateConstraintError($e)) {
                return Response::error(
                    'Another destination with this name already exists in the selected region.',
                    409
                );
            }
            throw $e;
        }

        $updated = $this->findDestinationById($id);

        return Response::success('Destination updated successfully.', [
            'destination' => $updated,
        ]);
    }

    /**
     * DELETE /api/v1/destinations/{id}
     * Atomic check blocking deletion when referenced by packages or itineraries (HTTP 409).
     * Never disables foreign-key checks.
     */
    public function destroy(Request $request): Response
    {
        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid destination ID.', 400);
        }

        $pdo = $this->database->getConnection();
        $pdo->beginTransaction();

        try {
            $lockStmt = $pdo->prepare('SELECT id, name FROM destinations WHERE id = :id FOR UPDATE');
            $lockStmt->execute([':id' => $id]);
            $row = $lockStmt->fetch();

            if (!is_array($row)) {
                $pdo->rollBack();
                return Response::error('Destination not found.', 404);
            }

            $pkgStmt = $pdo->prepare('SELECT COUNT(*) FROM package_destinations WHERE destination_id = :id');
            $pkgStmt->execute([':id' => $id]);
            $packageCount = (int) $pkgStmt->fetchColumn();

            $itinStmt = $pdo->prepare('SELECT COUNT(*) FROM package_itineraries WHERE destination_id = :id');
            $itinStmt->execute([':id' => $id]);
            $itineraryCount = (int) $itinStmt->fetchColumn();

            if ($packageCount > 0 || $itineraryCount > 0) {
                $pdo->rollBack();
                $reasons = [];
                if ($packageCount > 0) {
                    $reasons[] = sprintf('%d tour package%s', $packageCount, $packageCount === 1 ? '' : 's');
                }
                if ($itineraryCount > 0) {
                    $reasons[] = sprintf('%d itinerary day%s', $itineraryCount, $itineraryCount === 1 ? '' : 's');
                }

                return Response::error(
                    sprintf('Cannot delete destination because it is referenced by %s.', implode(' and ', $reasons)),
                    409,
                    [
                        'package_count' => $packageCount,
                        'itinerary_count' => $itineraryCount,
                    ]
                );
            }

            $delStmt = $pdo->prepare('DELETE FROM destinations WHERE id = :id');
            $delStmt->execute([':id' => $id]);

            $pdo->commit();

            return Response::success('Destination deleted successfully.', [
                'deleted' => true,
                'id' => $id,
            ]);
        } catch (PDOException $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }

            if ($this->isForeignKeyConstraintError($e)) {
                return Response::error(
                    'Cannot delete destination because related records still reference it.',
                    409
                );
            }

            throw $e;
        }
    }

    /**
     * @return array<string, mixed>|null
     */
    private function findDestinationById(string $id): ?array
    {
        $pdo = $this->database->getConnection();
        $stmt = $pdo->prepare(
            'SELECT d.id, d.name, d.city, d.region, d.short_description, d.full_description,
                    d.image_path, d.image_alt, d.status, d.created_at, d.updated_at,
                    COUNT(pd.package_id) AS package_count
             FROM destinations d
             LEFT JOIN package_destinations pd ON pd.destination_id = d.id
             WHERE d.id = :id
             GROUP BY d.id, d.name, d.city, d.region, d.short_description, d.full_description,
                      d.image_path, d.image_alt, d.status, d.created_at, d.updated_at
             LIMIT 1'
        );
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();

        return is_array($row) ? $this->formatDestination($row) : null;
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function formatDestination(array $row): array
    {
        return [
            'id' => (string) $row['id'],
            'name' => (string) $row['name'],
            'city' => (string) $row['city'],
            'region' => (string) $row['region'],
            'short_description' => (string) $row['short_description'],
            'full_description' => (string) $row['full_description'],
            'image_path' => (string) $row['image_path'],
            'image_alt' => $row['image_alt'] !== null ? (string) $row['image_alt'] : null,
            'status' => (string) $row['status'],
            'package_count' => (int) ($row['package_count'] ?? 0),
            'created_at' => (string) $row['created_at'],
            'updated_at' => (string) $row['updated_at'],
        ];
    }

    /**
     * @param array<string, mixed> $body
     * @return array<string, mixed>
     */
    private function normalizeCreatePayload(array $body): array
    {
        $rawId = array_key_exists('id', $body) ? $this->nullableTrimmedString($body['id']) : null;
        $rawStatus = array_key_exists('status', $body) ? $this->trimIfString($body['status']) : 'Active';

        return [
            'id' => $rawId,
            'name' => $this->trimIfString($body['name'] ?? null),
            'city' => $this->trimIfString($body['city'] ?? null),
            'region' => $this->trimIfString($body['region'] ?? null),
            'short_description' => $this->trimIfString($body['short_description'] ?? null),
            'full_description' => $this->trimIfString($body['full_description'] ?? null),
            'image_path' => $this->trimIfString($body['image_path'] ?? null),
            'image_alt' => $this->nullableTrimmedString($body['image_alt'] ?? null),
            'status' => $rawStatus === '' ? 'Active' : $rawStatus,
        ];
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

    private function isSafeImagePath(string $path): bool
    {
        if (str_contains($path, '..') || str_contains($path, "\0")) {
            return false;
        }

        if (preg_match('#^https?://#i', $path) === 1) {
            return filter_var($path, FILTER_VALIDATE_URL) !== false;
        }

        // Disallow any URI scheme like javascript:, data:, file:, vbscript:
        if (preg_match('#^[a-zA-Z][a-zA-Z0-9+.-]*:#', $path) === 1) {
            return false;
        }

        return preg_match('#^[a-zA-Z0-9/_.-]+$#', $path) === 1;
    }

    private function existsByNameAndRegion(PDO $pdo, string $name, string $region, ?string $excludeId = null): bool
    {
        if ($excludeId !== null) {
            $stmt = $pdo->prepare(
                'SELECT 1 FROM destinations WHERE name = :name AND region = :region AND id <> :id LIMIT 1'
            );
            $stmt->execute([':name' => $name, ':region' => $region, ':id' => $excludeId]);
        } else {
            $stmt = $pdo->prepare(
                'SELECT 1 FROM destinations WHERE name = :name AND region = :region LIMIT 1'
            );
            $stmt->execute([':name' => $name, ':region' => $region]);
        }

        return $stmt->fetchColumn() !== false;
    }

    private function generateUniqueId(PDO $pdo, string $name): string
    {
        $slug = strtolower(trim($name));
        $slug = preg_replace('/[^a-z0-9]+/', '-', $slug) ?? '';
        $slug = trim($slug, '-');
        if ($slug === '') {
            $slug = 'place';
        }

        $base = 'dest-' . substr($slug, 0, 48);
        $candidate = $base;
        $checkStmt = $pdo->prepare('SELECT 1 FROM destinations WHERE id = :id LIMIT 1');

        for ($attempt = 0; $attempt < 10; $attempt++) {
            $checkStmt->execute([':id' => $candidate]);
            if ($checkStmt->fetchColumn() === false) {
                return $candidate;
            }
            $candidate = substr($base, 0, 56) . '-' . bin2hex(random_bytes(3));
        }

        return 'dest-' . bin2hex(random_bytes(8));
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
