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
 * Users & Staff Account Management REST API Controller (Milestone 19).
 * Admin-only access enforced via `manage_users` permission:
 * - Secure bcrypt password hashing (`password_hash`) and zero hash exposure
 * - Self-role-change & self-deactivation prevention
 * - Last-active-Admin lock-guarded protection (`FOR UPDATE`)
 * - Safe account deactivation via `DELETE` (preserves historical payments/guides)
 * - Consistent optional `tour_guides.user_id` linking for `Tour Guide` role only
 */
final class UserController
{
    private const DEFAULT_PAGE = 1;
    private const DEFAULT_PER_PAGE = 10;
    private const MAX_PER_PAGE = 100;

    private const VALID_ROLES = Permissions::VALID_ROLES;
    private const VALID_STATUSES = ['Active', 'Inactive'];

    /** @var array<string, string> Explicit whitelist of sortable columns */
    private const SORT_COLUMNS = [
        'id' => 'u.id',
        'full_name' => 'u.full_name',
        'email' => 'u.email',
        'role' => 'u.role',
        'status' => 'u.status',
        'created_at' => 'u.created_at',
        'updated_at' => 'u.updated_at',
    ];

    /** Internal/read-only fields clients must never set directly */
    private const FORBIDDEN_WRITE_FIELDS = [
        'password_hash',
        'created_at',
        'updated_at',
    ];

    private Database $database;
    private Validator $validator;

    public function __construct(Database $database, ?Validator $validator = null)
    {
        $this->database = $database;
        $this->validator = $validator ?? new Validator();
    }

    /**
     * GET /api/v1/users
     * Single-query paginated staff listing (no N+1, never exposes `password_hash`).
     */
    public function index(Request $request): Response
    {
        $pageParam = $request->getQueryParam('page');
        $perPageParam = $request->getQueryParam('per_page');
        $searchParam = trim((string) ($request->getQueryParam('search', '') ?? ''));
        $roleParam = trim((string) ($request->getQueryParam('role', '') ?? ''));
        $statusParam = trim((string) ($request->getQueryParam('status', '') ?? ''));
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

        if ($roleParam !== '' && !in_array($roleParam, self::VALID_ROLES, true)) {
            $errors['role'] = ['The role filter must be Admin, Manager, or Tour Guide.'];
        }

        if ($statusParam !== '' && !in_array($statusParam, self::VALID_STATUSES, true)) {
            $errors['status'] = ['The status filter must be Active or Inactive.'];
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
            $whereClauses[] = "(u.full_name LIKE :search_name ESCAPE '\\\\' OR u.email LIKE :search_email ESCAPE '\\\\')";
            $params[':search_name'] = ['value' => $likeValue, 'type' => PDO::PARAM_STR];
            $params[':search_email'] = ['value' => $likeValue, 'type' => PDO::PARAM_STR];
        }

        if ($roleParam !== '') {
            $whereClauses[] = 'u.role = :role';
            $params[':role'] = ['value' => $roleParam, 'type' => PDO::PARAM_STR];
        }

        if ($statusParam !== '') {
            $whereClauses[] = 'u.status = :status';
            $params[':status'] = ['value' => $statusParam, 'type' => PDO::PARAM_STR];
        }

        $whereSql = $whereClauses !== [] ? (' WHERE ' . implode(' AND ', $whereClauses)) : '';
        $sortColumn = self::SORT_COLUMNS[$sortParam];
        $sortDirection = strtoupper($orderParam) === 'DESC' ? 'DESC' : 'ASC';
        $offset = ($page - 1) * $perPage;

        $pdo = $this->database->getConnection();

        $countStmt = $pdo->prepare('SELECT COUNT(*) FROM users u' . $whereSql);
        foreach ($params as $key => $spec) {
            $countStmt->bindValue($key, $spec['value'], $spec['type']);
        }
        $countStmt->execute();
        $total = (int) $countStmt->fetchColumn();

        $sql = 'SELECT u.id, u.full_name, u.email, u.role, u.status, u.created_at, u.updated_at,
                       g.id AS guide_id, g.full_name AS guide_name,
                       g.status AS guide_status, g.availability AS guide_availability,
                       (SELECT COUNT(*) FROM booking_payments bp WHERE bp.recorded_by_user_id = u.id) AS recorded_payments_count
                FROM users u
                LEFT JOIN tour_guides g ON g.user_id = u.id'
            . $whereSql
            . " ORDER BY {$sortColumn} {$sortDirection}, u.id ASC"
            . ' LIMIT :limit OFFSET :offset';

        $stmt = $pdo->prepare($sql);
        foreach ($params as $key => $spec) {
            $stmt->bindValue($key, $spec['value'], $spec['type']);
        }
        $stmt->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
        $stmt->execute();

        $items = array_map([$this, 'formatUser'], $stmt->fetchAll());
        $totalPages = $total > 0 ? (int) ceil($total / $perPage) : 0;

        return Response::success('Users retrieved successfully.', [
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
                'role' => $roleParam !== '' ? $roleParam : null,
                'status' => $statusParam !== '' ? $statusParam : null,
                'sort' => $sortParam,
                'order' => $orderParam,
            ],
        ]);
    }

    /**
     * GET /api/v1/users/{id}
     */
    public function show(Request $request): Response
    {
        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid user ID.', 400);
        }

        $pdo = $this->database->getConnection();
        $user = $this->findUserById($pdo, $id);
        if ($user === null) {
            return Response::error('User account not found.', 404);
        }

        return Response::success('User retrieved successfully.', [
            'user' => $user,
        ]);
    }

    /**
     * POST /api/v1/users
     * Creates a staff account with bcrypt password hashing and optional Tour Guide link.
     */
    public function store(Request $request): Response
    {
        $body = $request->getBody();

        foreach (self::FORBIDDEN_WRITE_FIELDS as $forbidden) {
            if (array_key_exists($forbidden, $body)) {
                return Response::error(
                    sprintf('The "%s" field cannot be set directly.', $forbidden),
                    422
                );
            }
        }

        $normalized = [
            'id' => array_key_exists('id', $body) && is_string($body['id']) && trim($body['id']) !== ''
                ? trim($body['id'])
                : null,
            'full_name' => $this->trimIfString($body['full_name'] ?? null),
            'email' => is_string($body['email'] ?? null) ? strtolower(trim($body['email'])) : ($body['email'] ?? null),
            'password' => $body['password'] ?? null,
            'password_confirmation' => $body['password_confirmation'] ?? null,
            'role' => array_key_exists('role', $body) ? $this->trimIfString($body['role']) : Permissions::ROLE_TOUR_GUIDE,
            'status' => array_key_exists('status', $body) ? $this->trimIfString($body['status']) : 'Active',
            'guide_id' => array_key_exists('guide_id', $body) ? $this->nullableTrimmedString($body['guide_id']) : null,
        ];

        $rules = [
            'full_name' => 'required|string|minLength:2|maxLength:120',
            'email' => 'required|string|email|maxLength:191',
            'password' => 'required|string|minLength:8|maxLength:255',
            'role' => 'required|string',
            'status' => 'required|string',
            'guide_id' => 'string|maxLength:64',
        ];

        if ($normalized['id'] !== null) {
            $rules['id'] = 'string|minLength:2|maxLength:64';
        }

        $this->validator->validate($normalized, $rules);
        $errors = $this->validator->errors();

        if ($normalized['id'] !== null && preg_match('/^[a-zA-Z0-9_-]+$/', (string) $normalized['id']) !== 1) {
            $errors['id'][] = 'The id field may only contain letters, numbers, hyphens, and underscores.';
        }

        if (!isset($errors['password']) && is_string($normalized['password']) && !$this->isStrongPassword($normalized['password'])) {
            $errors['password'][] = 'Password must be at least 8 characters and contain both a letter and a number.';
        }

        if (array_key_exists('password_confirmation', $body) && $normalized['password_confirmation'] !== $normalized['password']) {
            $errors['password_confirmation'][] = 'Password confirmation does not match password.';
        }

        if (!is_string($normalized['role']) || !in_array($normalized['role'], self::VALID_ROLES, true)) {
            $errors['role'][] = 'The role field must be Admin, Manager, or Tour Guide.';
        }

        if (!is_string($normalized['status']) || !in_array($normalized['status'], self::VALID_STATUSES, true)) {
            $errors['status'][] = 'The status field must be Active or Inactive.';
        }

        if ($normalized['guide_id'] !== null && $normalized['role'] !== Permissions::ROLE_TOUR_GUIDE) {
            $errors['guide_id'][] = 'Only accounts with the Tour Guide role can be linked to a tour guide profile.';
        }

        if ($errors !== []) {
            return Response::error('Validation failed.', 422, ['errors' => $errors]);
        }

        $pdo = $this->database->getConnection();
        $pdo->beginTransaction();

        try {
            if ($this->existsByEmail($pdo, (string) $normalized['email'])) {
                $pdo->rollBack();
                return Response::error('A user account with this email address already exists.', 409);
            }

            if ($normalized['guide_id'] !== null) {
                $guideCheck = $this->validateGuideForLinking($pdo, (string) $normalized['guide_id'], null);
                if (!$guideCheck['ok']) {
                    $pdo->rollBack();
                    return Response::error($guideCheck['message'], $guideCheck['status']);
                }
            }

            $id = $normalized['id'] ?? $this->generateUniqueId($pdo, (string) $normalized['role']);
            $passwordHash = password_hash((string) $normalized['password'], PASSWORD_BCRYPT, ['cost' => 10]);

            $insStmt = $pdo->prepare(
                'INSERT INTO users (id, full_name, email, password_hash, role, status)
                 VALUES (:id, :full_name, :email, :password_hash, :role, :status)'
            );
            $insStmt->execute([
                ':id' => $id,
                ':full_name' => $normalized['full_name'],
                ':email' => $normalized['email'],
                ':password_hash' => $passwordHash,
                ':role' => $normalized['role'],
                ':status' => $normalized['status'],
            ]);

            if ($normalized['guide_id'] !== null) {
                $pdo->prepare('UPDATE tour_guides SET user_id = :user_id WHERE id = :guide_id')
                    ->execute([':user_id' => $id, ':guide_id' => (string) $normalized['guide_id']]);
            }

            $pdo->commit();
        } catch (PDOException $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }

            if ($this->isDuplicateConstraintError($e)) {
                return Response::error('A user account with this ID or email address already exists.', 409);
            }
            throw $e;
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        $created = $this->findUserById($pdo, $id);

        return Response::success('User account created successfully.', [
            'user' => $created,
        ], 201);
    }

    /**
     * PUT /api/v1/users/{id}
     * Protects against self-role-change, self-deactivation, last-admin demotion/deactivation,
     * direct writes to password_hash/id/timestamps, and inconsistent Tour Guide links.
     */
    public function update(Request $request): Response
    {
        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid user ID.', 400);
        }

        $authUser = $request->getUser();
        $authUserId = is_array($authUser) ? (string) ($authUser['id'] ?? '') : '';

        $body = $request->getBody();
        if ($body === []) {
            return Response::error('At least one updatable field is required.', 422);
        }

        foreach (self::FORBIDDEN_WRITE_FIELDS as $forbidden) {
            if (array_key_exists($forbidden, $body)) {
                return Response::error(
                    sprintf('The "%s" field cannot be modified directly.', $forbidden),
                    422
                );
            }
        }

        if (array_key_exists('id', $body) && trim((string) $body['id']) !== $id) {
            return Response::error('User ID cannot be modified.', 422);
        }

        $pdo = $this->database->getConnection();
        $pdo->beginTransaction();

        try {
            $lockStmt = $pdo->prepare('SELECT * FROM users WHERE id = :id FOR UPDATE');
            $lockStmt->execute([':id' => $id]);
            $existing = $lockStmt->fetch();

            if (!is_array($existing)) {
                $pdo->rollBack();
                return Response::error('User account not found.', 404);
            }

            $currentGuideStmt = $pdo->prepare('SELECT id FROM tour_guides WHERE user_id = :user_id LIMIT 1 FOR UPDATE');
            $currentGuideStmt->execute([':user_id' => $id]);
            $currentGuideId = $currentGuideStmt->fetchColumn();
            $currentGuideId = is_string($currentGuideId) ? $currentGuideId : null;

            $merged = [
                'full_name' => array_key_exists('full_name', $body)
                    ? $this->trimIfString($body['full_name'])
                    : (string) $existing['full_name'],
                'email' => array_key_exists('email', $body)
                    ? (is_string($body['email']) ? strtolower(trim($body['email'])) : $body['email'])
                    : (string) $existing['email'],
                'role' => array_key_exists('role', $body)
                    ? $this->trimIfString($body['role'])
                    : (string) $existing['role'],
                'status' => array_key_exists('status', $body)
                    ? $this->trimIfString($body['status'])
                    : (string) $existing['status'],
            ];

            $rules = [
                'full_name' => 'required|string|minLength:2|maxLength:120',
                'email' => 'required|string|email|maxLength:191',
                'role' => 'required|string',
                'status' => 'required|string',
            ];

            $changingPassword = array_key_exists('password', $body) && $body['password'] !== null && $body['password'] !== '';
            if ($changingPassword) {
                $merged['password'] = $body['password'];
                $rules['password'] = 'required|string|minLength:8|maxLength:255';
            }

            $this->validator->validate($merged, $rules);
            $errors = $this->validator->errors();

            if ($changingPassword && !isset($errors['password']) && is_string($merged['password']) && !$this->isStrongPassword($merged['password'])) {
                $errors['password'][] = 'Password must be at least 8 characters and contain both a letter and a number.';
            }

            if ($changingPassword && array_key_exists('password_confirmation', $body) && $body['password_confirmation'] !== $merged['password']) {
                $errors['password_confirmation'][] = 'Password confirmation does not match password.';
            }

            if (!is_string($merged['role']) || !in_array($merged['role'], self::VALID_ROLES, true)) {
                $errors['role'][] = 'The role field must be Admin, Manager, or Tour Guide.';
            }

            if (!is_string($merged['status']) || !in_array($merged['status'], self::VALID_STATUSES, true)) {
                $errors['status'][] = 'The status field must be Active or Inactive.';
            }

            $guideIdProvided = array_key_exists('guide_id', $body);
            $requestedGuideId = $guideIdProvided ? $this->nullableTrimmedString($body['guide_id']) : $currentGuideId;
            if ($guideIdProvided && $requestedGuideId !== null && (!is_string($requestedGuideId) || strlen($requestedGuideId) > 64)) {
                $errors['guide_id'][] = 'The guide_id field must be a valid string of at most 64 characters or null.';
            }

            if ($errors !== []) {
                $pdo->rollBack();
                return Response::error('Validation failed.', 422, ['errors' => $errors]);
            }

            $oldRole = (string) $existing['role'];
            $newRole = (string) $merged['role'];
            $oldStatus = (string) $existing['status'];
            $newStatus = (string) $merged['status'];

            // Self-protection: prevent Admin from locking themselves out or changing own role.
            if ($id === $authUserId && $newRole !== $oldRole) {
                $pdo->rollBack();
                return Response::error('You cannot change your own account role.', 409);
            }

            if ($id === $authUserId && $newStatus !== 'Active') {
                $pdo->rollBack();
                return Response::error('You cannot deactivate your own currently authenticated account.', 409);
            }

            // Last-active-Admin protection with row lock.
            if ($oldRole === Permissions::ROLE_ADMIN && $oldStatus === 'Active' && ($newRole !== Permissions::ROLE_ADMIN || $newStatus !== 'Active')) {
                $activeAdminCount = $this->countActiveAdminsLocked($pdo);
                if ($activeAdminCount <= 1) {
                    $pdo->rollBack();
                    return Response::error(
                        'Cannot demote or deactivate the last active Administrator account.',
                        409
                    );
                }
            }

            // Preserve Tour Guide link integrity.
            if ($newRole !== Permissions::ROLE_TOUR_GUIDE && $requestedGuideId !== null) {
                $pdo->rollBack();
                return Response::error(
                    'Only Tour Guide accounts can be linked to a tour guide profile. Unlink guide_id first.',
                    409
                );
            }

            if ($this->existsByEmail($pdo, (string) $merged['email'], $id)) {
                $pdo->rollBack();
                return Response::error('Another user account with this email address already exists.', 409);
            }

            if ($guideIdProvided && $requestedGuideId !== null && $requestedGuideId !== $currentGuideId) {
                $guideCheck = $this->validateGuideForLinking($pdo, (string) $requestedGuideId, $id);
                if (!$guideCheck['ok']) {
                    $pdo->rollBack();
                    return Response::error($guideCheck['message'], $guideCheck['status']);
                }
            }

            $shouldRevokeSessions = $changingPassword
                || $newRole !== $oldRole
                || ($oldStatus === 'Active' && $newStatus !== 'Active');

            if ($changingPassword) {
                $newHash = password_hash((string) $merged['password'], PASSWORD_BCRYPT, ['cost' => 10]);
                $updStmt = $pdo->prepare(
                    'UPDATE users
                     SET full_name = :full_name,
                         email = :email,
                         password_hash = :password_hash,
                         role = :role,
                         status = :status,
                         session_version = session_version + 1
                     WHERE id = :id'
                );
                $updStmt->execute([
                    ':full_name' => $merged['full_name'],
                    ':email' => $merged['email'],
                    ':password_hash' => $newHash,
                    ':role' => $newRole,
                    ':status' => $newStatus,
                    ':id' => $id,
                ]);
            } elseif ($shouldRevokeSessions) {
                $updStmt = $pdo->prepare(
                    'UPDATE users
                     SET full_name = :full_name,
                         email = :email,
                         role = :role,
                         status = :status,
                         session_version = session_version + 1
                     WHERE id = :id'
                );
                $updStmt->execute([
                    ':full_name' => $merged['full_name'],
                    ':email' => $merged['email'],
                    ':role' => $newRole,
                    ':status' => $newStatus,
                    ':id' => $id,
                ]);
            } else {
                $updStmt = $pdo->prepare(
                    'UPDATE users
                     SET full_name = :full_name,
                         email = :email,
                         role = :role,
                         status = :status
                     WHERE id = :id'
                );
                $updStmt->execute([
                    ':full_name' => $merged['full_name'],
                    ':email' => $merged['email'],
                    ':role' => $newRole,
                    ':status' => $newStatus,
                    ':id' => $id,
                ]);
            }

            if ($guideIdProvided && $requestedGuideId !== $currentGuideId) {
                if ($currentGuideId !== null) {
                    $pdo->prepare('UPDATE tour_guides SET user_id = NULL WHERE id = :guide_id AND user_id = :user_id')
                        ->execute([':guide_id' => $currentGuideId, ':user_id' => $id]);
                }
                if ($requestedGuideId !== null) {
                    $pdo->prepare('UPDATE tour_guides SET user_id = :user_id WHERE id = :guide_id')
                        ->execute([':user_id' => $id, ':guide_id' => (string) $requestedGuideId]);
                }
            }

            $pdo->commit();
        } catch (PDOException $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }

            if ($this->isDuplicateConstraintError($e)) {
                return Response::error('Another user account with this email address already exists.', 409);
            }
            throw $e;
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        $updated = $this->findUserById($pdo, $id);

        return Response::success('User account updated successfully.', [
            'user' => $updated,
            'password_updated' => $changingPassword,
        ]);
    }

    /**
     * DELETE /api/v1/users/{id}
     * Safely DEACTIVATES the user account (`status = 'Inactive'`) rather than
     * physically deleting it, preserving `booking_payments` and `tour_guides` history.
     */
    public function destroy(Request $request): Response
    {
        $id = trim((string) ($request->getRouteParam('id') ?? ''));
        if ($id === '' || strlen($id) > 64) {
            return Response::error('Invalid user ID.', 400);
        }

        $authUser = $request->getUser();
        $authUserId = is_array($authUser) ? (string) ($authUser['id'] ?? '') : '';

        if ($id === $authUserId) {
            return Response::error('You cannot deactivate your own currently authenticated account.', 409);
        }

        $pdo = $this->database->getConnection();
        $pdo->beginTransaction();

        try {
            $lockStmt = $pdo->prepare('SELECT id, role, status FROM users WHERE id = :id FOR UPDATE');
            $lockStmt->execute([':id' => $id]);
            $existing = $lockStmt->fetch();

            if (!is_array($existing)) {
                $pdo->rollBack();
                return Response::error('User account not found.', 404);
            }

            if ((string) $existing['role'] === Permissions::ROLE_ADMIN && (string) $existing['status'] === 'Active') {
                if ($this->countActiveAdminsLocked($pdo) <= 1) {
                    $pdo->rollBack();
                    return Response::error('Cannot deactivate the last active Administrator account.', 409);
                }
            }

            if ((string) $existing['status'] !== 'Inactive') {
                $pdo->prepare("UPDATE users SET status = 'Inactive', session_version = session_version + 1 WHERE id = :id")
                    ->execute([':id' => $id]);
            }

            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        $deactivated = $this->findUserById($pdo, $id);

        return Response::success(
            'User account deactivated safely. Historical records remain preserved.',
            [
                'deactivated' => true,
                'deleted_physically' => false,
                'user' => $deactivated,
            ]
        );
    }

    private function countActiveAdminsLocked(PDO $pdo): int
    {
        $stmt = $pdo->query("SELECT id FROM users WHERE role = 'Admin' AND status = 'Active' FOR UPDATE");
        return $stmt !== false ? count($stmt->fetchAll()) : 0;
    }

    /**
     * @return array{ok: bool, status: int, message: string}
     */
    private function validateGuideForLinking(PDO $pdo, string $guideId, ?string $excludeUserId): array
    {
        $stmt = $pdo->prepare('SELECT id, user_id FROM tour_guides WHERE id = :id LIMIT 1 FOR UPDATE');
        $stmt->execute([':id' => $guideId]);
        $guide = $stmt->fetch();

        if (!is_array($guide)) {
            return [
                'ok' => false,
                'status' => 422,
                'message' => 'Referenced tour guide profile does not exist.',
            ];
        }

        if ($guide['user_id'] !== null && (string) $guide['user_id'] !== (string) $excludeUserId) {
            return [
                'ok' => false,
                'status' => 409,
                'message' => 'This tour guide profile is already linked to another user account.',
            ];
        }

        return ['ok' => true, 'status' => 200, 'message' => ''];
    }

    /**
     * @return array<string, mixed>|null
     */
    private function findUserById(PDO $pdo, string $id): ?array
    {
        $stmt = $pdo->prepare(
            'SELECT u.id, u.full_name, u.email, u.role, u.status, u.created_at, u.updated_at,
                    g.id AS guide_id, g.full_name AS guide_name,
                    g.status AS guide_status, g.availability AS guide_availability,
                    (SELECT COUNT(*) FROM booking_payments bp WHERE bp.recorded_by_user_id = u.id) AS recorded_payments_count
             FROM users u
             LEFT JOIN tour_guides g ON g.user_id = u.id
             WHERE u.id = :id
             LIMIT 1'
        );
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();

        return is_array($row) ? $this->formatUser($row) : null;
    }

    /**
     * Builds the safe public user DTO (strictly excludes `password_hash`).
     *
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function formatUser(array $row): array
    {
        $guide = null;
        if ($row['guide_id'] !== null && $row['guide_name'] !== null) {
            $guide = [
                'id' => (string) $row['guide_id'],
                'full_name' => (string) $row['guide_name'],
                'status' => (string) $row['guide_status'],
                'availability' => (string) $row['guide_availability'],
            ];
        }

        return [
            'id' => (string) $row['id'],
            'full_name' => (string) $row['full_name'],
            'email' => (string) $row['email'],
            'role' => (string) $row['role'],
            'status' => (string) $row['status'],
            'guide_id' => $row['guide_id'] !== null ? (string) $row['guide_id'] : null,
            'guide' => $guide,
            'recorded_payments_count' => (int) ($row['recorded_payments_count'] ?? 0),
            'created_at' => (string) $row['created_at'],
            'updated_at' => (string) $row['updated_at'],
        ];
    }

    private function existsByEmail(PDO $pdo, string $email, ?string $excludeId = null): bool
    {
        if ($excludeId !== null) {
            $stmt = $pdo->prepare('SELECT 1 FROM users WHERE email = :email AND id <> :id LIMIT 1');
            $stmt->execute([':email' => $email, ':id' => $excludeId]);
        } else {
            $stmt = $pdo->prepare('SELECT 1 FROM users WHERE email = :email LIMIT 1');
            $stmt->execute([':email' => $email]);
        }

        return $stmt->fetchColumn() !== false;
    }

    private function isStrongPassword(string $password): bool
    {
        return strlen($password) >= 8
            && preg_match('/[A-Za-z]/', $password) === 1
            && preg_match('/\d/', $password) === 1;
    }

    private function generateUniqueId(PDO $pdo, string $role): string
    {
        $prefix = match ($role) {
            Permissions::ROLE_ADMIN => 'usr-admin-',
            Permissions::ROLE_MANAGER => 'usr-manager-',
            default => 'usr-guide-',
        };

        for ($attempt = 0; $attempt < 10; $attempt++) {
            $candidate = $prefix . strtolower(bin2hex(random_bytes(3)));
            $stmt = $pdo->prepare('SELECT 1 FROM users WHERE id = :id LIMIT 1');
            $stmt->execute([':id' => $candidate]);
            if ($stmt->fetchColumn() === false) {
                return $candidate;
            }
        }

        return 'usr-' . strtolower(bin2hex(random_bytes(8)));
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
}
