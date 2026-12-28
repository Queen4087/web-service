<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;
use App\Core\SessionManager;
use App\Core\Validator;
use PDOException;

/**
 * Dedicated Tourist Authentication Service (Milestone 20).
 * Completely isolated from staff `AuthService` and `users` table:
 * - Queries ONLY the `tourists` table
 * - Uses separate session cookie (`G5_TOURIST_SESSID`) & keys (`_tourist_user`, `_tourist_meta`)
 * - Revalidates `status === 'Active'` AND `session_version` on every authenticated request
 * - Atomically increments `session_version` on password change for cross-device revocation
 */
final class TouristAuthService
{
    private const SESSION_TOURIST_KEY = '_tourist_user';

    /** Fields tourists may never inject or modify directly */
    private const FORBIDDEN_PROFILE_FIELDS = [
        'id',
        'role',
        'status',
        'password',
        'password_hash',
        'password_confirmation',
        'session_version',
        'created_at',
        'updated_at',
    ];

    private Database $database;
    private SessionManager $session;
    private Validator $validator;
    private ?RateLimiter $rateLimiter;
    private bool $lastLookupExpired = false;
    private bool $lastLookupRevoked = false;

    public function __construct(
        Database $database,
        SessionManager $session,
        ?Validator $validator = null,
        ?RateLimiter $rateLimiter = null
    ) {
        $this->database = $database;
        $this->session = $session;
        $this->validator = $validator ?? new Validator();
        $this->rateLimiter = $rateLimiter;
    }

    /**
     * Registers a new tourist account in `tourists` (never creates staff users).
     *
     * @param array<string, mixed> $body
     * @return array{ok: bool, status: int, message: string, tourist?: array<string, mixed>, errors?: array<string, array<int, string>>}
     */
    public function register(array $body): array
    {
        foreach (['id', 'role', 'status', 'password_hash', 'session_version', 'created_at', 'updated_at'] as $forbidden) {
            if (array_key_exists($forbidden, $body)) {
                return [
                    'ok' => false,
                    'status' => 422,
                    'message' => sprintf('The "%s" field is not allowed during tourist registration.', $forbidden),
                ];
            }
        }

        $normalized = [
            'full_name' => is_string($body['full_name'] ?? null) ? trim($body['full_name']) : ($body['full_name'] ?? null),
            'email' => is_string($body['email'] ?? null) ? strtolower(trim($body['email'])) : ($body['email'] ?? null),
            'phone' => array_key_exists('phone', $body) ? $this->nullableTrimmedString($body['phone']) : null,
            'password' => $body['password'] ?? null,
            'password_confirmation' => $body['password_confirmation'] ?? null,
        ];

        $this->validator->validate($normalized, [
            'full_name' => 'required|string|minLength:2|maxLength:120',
            'email' => 'required|string|email|maxLength:191',
            'phone' => 'string|minLength:7|maxLength:40',
            'password' => 'required|string|minLength:8|maxLength:255',
            'password_confirmation' => 'required|string',
        ]);
        $errors = $this->validator->errors();

        if (!isset($errors['phone']) && is_string($normalized['phone']) && preg_match('/^[+\d][\d\s\-()]{5,39}$/', $normalized['phone']) !== 1) {
            $errors['phone'][] = 'The phone field must be a valid phone number.';
        }

        if (!isset($errors['password']) && is_string($normalized['password']) && !$this->isStrongPassword($normalized['password'])) {
            $errors['password'][] = 'Password must be at least 8 characters and contain both a letter and a number.';
        }

        if (!isset($errors['password_confirmation']) && $normalized['password_confirmation'] !== $normalized['password']) {
            $errors['password_confirmation'][] = 'Password confirmation does not match password.';
        }

        if ($errors !== []) {
            return [
                'ok' => false,
                'status' => 422,
                'message' => 'Validation failed.',
                'errors' => $errors,
            ];
        }

        $pdo = $this->database->getConnection();

        $dupStmt = $pdo->prepare('SELECT 1 FROM tourists WHERE email = :email LIMIT 1');
        $dupStmt->execute([':email' => (string) $normalized['email']]);
        if ($dupStmt->fetchColumn() !== false) {
            return [
                'ok' => false,
                'status' => 409,
                'message' => 'An account with this email address is already registered.',
            ];
        }

        $id = $this->generateUniqueId($pdo);
        $hash = password_hash((string) $normalized['password'], PASSWORD_BCRYPT, ['cost' => 10]);

        try {
            $ins = $pdo->prepare(
                'INSERT INTO tourists (id, full_name, email, phone, password_hash, status, session_version)
                 VALUES (:id, :full_name, :email, :phone, :password_hash, :status, 1)'
            );
            $ins->execute([
                ':id' => $id,
                ':full_name' => $normalized['full_name'],
                ':email' => $normalized['email'],
                ':phone' => $normalized['phone'],
                ':password_hash' => $hash,
                ':status' => 'Active',
            ]);
        } catch (PDOException $e) {
            if ((string) $e->getCode() === '23000') {
                return [
                    'ok' => false,
                    'status' => 409,
                    'message' => 'An account with this email address is already registered.',
                ];
            }
            throw $e;
        }

        $tourist = $this->findTouristById($id);

        return [
            'ok' => true,
            'status' => 201,
            'message' => 'Tourist account registered successfully.',
            'tourist' => $tourist ?? [],
        ];
    }

    /**
     * Authenticates a tourist strictly against `tourists` (staff cannot authenticate here).
     *
     * @return array{ok: bool, status: int, message: string, tourist?: array<string, mixed>, session?: array<string, mixed>}
     */
    public function login(string $email, string $password): array
    {
        $normalizedEmail = strtolower(trim($email));
        if ($normalizedEmail === '' || $password === '') {
            return [
                'ok' => false,
                'status' => 422,
                'message' => 'Email and password are required.',
            ];
        }

        if ($this->rateLimiter !== null) {
            $limitCheck = $this->rateLimiter->check('tourist', $normalizedEmail);
            if (!$limitCheck['allowed']) {
                return [
                    'ok' => false,
                    'status' => 429,
                    'message' => 'Too many failed login attempts. Please try again later.',
                    'retry_after' => max(1, (int) $limitCheck['retry_after']),
                ];
            }
        }

        $pdo = $this->database->getConnection();
        $stmt = $pdo->prepare(
            'SELECT id, full_name, email, phone, password_hash, status, session_version, created_at, updated_at
             FROM tourists
             WHERE email = :email
             LIMIT 1'
        );
        $stmt->execute([':email' => $normalizedEmail]);
        $row = $stmt->fetch();

        if (!is_array($row)) {
            $this->rateLimiter?->recordFailure('tourist', $normalizedEmail);
            return [
                'ok' => false,
                'status' => 401,
                'message' => 'Invalid email or password.',
            ];
        }

        $hash = (string) ($row['password_hash'] ?? '');
        if ($hash === '' || !password_verify($password, $hash)) {
            $this->rateLimiter?->recordFailure('tourist', $normalizedEmail);
            return [
                'ok' => false,
                'status' => 401,
                'message' => 'Invalid email or password.',
            ];
        }

        if (($row['status'] ?? '') !== 'Active') {
            return [
                'ok' => false,
                'status' => 403,
                'message' => 'This tourist account is inactive. Please contact support.',
            ];
        }

        $this->rateLimiter?->recordSuccess('tourist', $normalizedEmail);

        // Prevent session fixation & rotate tourist CSRF token on login.
        $this->session->regenerate();
        $csrfToken = $this->session->rotateCsrfToken();

        // Store only minimal server-verified identity + session_version for revocation checks.
        $this->session->set(self::SESSION_TOURIST_KEY, [
            'id' => (string) $row['id'],
            'session_version' => (int) $row['session_version'],
        ]);
        $meta = $this->session->initializeTimers();
        $this->lastLookupExpired = false;
        $this->lastLookupRevoked = false;

        return [
            'ok' => true,
            'status' => 200,
            'message' => 'Login successful.',
            'tourist' => $this->sanitizeTourist($row),
            'csrf_token' => $csrfToken,
            'session' => [
                'expires_at' => gmdate('Y-m-d\TH:i:s\Z', (int) $meta['expires_at']),
                'idle_timeout_seconds' => $this->session->getIdleTimeout(),
            ],
        ];
    }

    /**
     * Resolves and revalidates the currently authenticated tourist strictly from
     * the tourist session cookie and live `tourists` table (including `session_version`).
     *
     * @return array<string, mixed>|null
     */
    public function getAuthenticatedTourist(): ?array
    {
        $this->lastLookupExpired = false;
        $this->lastLookupRevoked = false;

        $sessionTourist = $this->session->get(self::SESSION_TOURIST_KEY);
        if (
            !is_array($sessionTourist)
            || !isset($sessionTourist['id'], $sessionTourist['session_version'])
            || !is_string($sessionTourist['id'])
            || $sessionTourist['id'] === ''
        ) {
            return null;
        }

        if ($this->session->isExpired()) {
            $this->lastLookupExpired = true;
            $this->session->destroy();
            return null;
        }

        $pdo = $this->database->getConnection();
        $stmt = $pdo->prepare(
            'SELECT id, full_name, email, phone, status, session_version, created_at, updated_at
             FROM tourists
             WHERE id = :id
             LIMIT 1'
        );
        $stmt->execute([':id' => $sessionTourist['id']]);
        $row = $stmt->fetch();

        if (!is_array($row) || ($row['status'] ?? '') !== 'Active') {
            $this->session->destroy();
            return null;
        }

        // Cross-device session revocation check.
        if ((int) $row['session_version'] !== (int) $sessionTourist['session_version']) {
            $this->lastLookupRevoked = true;
            $this->session->destroy();
            return null;
        }

        $this->session->touch();

        return $this->sanitizeTourist($row);
    }

    /**
     * Updates only safe personal fields (`full_name`, `email`, `phone`) for the authenticated tourist.
     *
     * @param array<string, mixed> $body
     * @return array{ok: bool, status: int, message: string, tourist?: array<string, mixed>, errors?: array<string, array<int, string>>}
     */
    public function updateProfile(string $touristId, array $body): array
    {
        if ($body === []) {
            return [
                'ok' => false,
                'status' => 422,
                'message' => 'At least one updatable profile field is required.',
            ];
        }

        foreach (self::FORBIDDEN_PROFILE_FIELDS as $forbidden) {
            if (array_key_exists($forbidden, $body)) {
                return [
                    'ok' => false,
                    'status' => 422,
                    'message' => sprintf('The "%s" field cannot be updated through profile settings.', $forbidden),
                ];
            }
        }

        $existing = $this->findTouristById($touristId);
        if ($existing === null) {
            return [
                'ok' => false,
                'status' => 404,
                'message' => 'Tourist account not found.',
            ];
        }

        $merged = [
            'full_name' => array_key_exists('full_name', $body)
                ? (is_string($body['full_name']) ? trim($body['full_name']) : $body['full_name'])
                : $existing['full_name'],
            'email' => array_key_exists('email', $body)
                ? (is_string($body['email']) ? strtolower(trim($body['email'])) : $body['email'])
                : $existing['email'],
            'phone' => array_key_exists('phone', $body)
                ? $this->nullableTrimmedString($body['phone'])
                : $existing['phone'],
        ];

        $this->validator->validate($merged, [
            'full_name' => 'required|string|minLength:2|maxLength:120',
            'email' => 'required|string|email|maxLength:191',
            'phone' => 'string|minLength:7|maxLength:40',
        ]);
        $errors = $this->validator->errors();

        if (!isset($errors['phone']) && is_string($merged['phone']) && preg_match('/^[+\d][\d\s\-()]{5,39}$/', $merged['phone']) !== 1) {
            $errors['phone'][] = 'The phone field must be a valid phone number.';
        }

        if ($errors !== []) {
            return [
                'ok' => false,
                'status' => 422,
                'message' => 'Validation failed.',
                'errors' => $errors,
            ];
        }

        $pdo = $this->database->getConnection();
        $dupStmt = $pdo->prepare('SELECT 1 FROM tourists WHERE email = :email AND id <> :id LIMIT 1');
        $dupStmt->execute([':email' => (string) $merged['email'], ':id' => $touristId]);
        if ($dupStmt->fetchColumn() !== false) {
            return [
                'ok' => false,
                'status' => 409,
                'message' => 'Another tourist account already uses this email address.',
            ];
        }

        try {
            $stmt = $pdo->prepare(
                'UPDATE tourists SET full_name = :full_name, email = :email, phone = :phone WHERE id = :id'
            );
            $stmt->execute([
                ':full_name' => $merged['full_name'],
                ':email' => $merged['email'],
                ':phone' => $merged['phone'],
                ':id' => $touristId,
            ]);
        } catch (PDOException $e) {
            if ((string) $e->getCode() === '23000') {
                return [
                    'ok' => false,
                    'status' => 409,
                    'message' => 'Another tourist account already uses this email address.',
                ];
            }
            throw $e;
        }

        return [
            'ok' => true,
            'status' => 200,
            'message' => 'Profile updated successfully.',
            'tourist' => $this->findTouristById($touristId) ?? [],
        ];
    }

    /**
     * Atomically updates password hash, increments `session_version` to revoke
     * all other devices' sessions, and destroys the current session.
     *
     * @param array<string, mixed> $body
     * @return array{ok: bool, status: int, message: string, errors?: array<string, array<int, string>>}
     */
    public function changePassword(string $touristId, array $body): array
    {
        $input = [
            'current_password' => $body['current_password'] ?? null,
            'new_password' => $body['new_password'] ?? null,
            'new_password_confirmation' => $body['new_password_confirmation'] ?? null,
        ];

        $this->validator->validate($input, [
            'current_password' => 'required|string|maxLength:255',
            'new_password' => 'required|string|minLength:8|maxLength:255',
            'new_password_confirmation' => 'required|string',
        ]);
        $errors = $this->validator->errors();

        if (!isset($errors['new_password']) && is_string($input['new_password']) && !$this->isStrongPassword($input['new_password'])) {
            $errors['new_password'][] = 'New password must be at least 8 characters and contain both a letter and a number.';
        }

        if (!isset($errors['new_password_confirmation']) && $input['new_password_confirmation'] !== $input['new_password']) {
            $errors['new_password_confirmation'][] = 'New password confirmation does not match.';
        }

        if ($errors !== []) {
            return [
                'ok' => false,
                'status' => 422,
                'message' => 'Validation failed.',
                'errors' => $errors,
            ];
        }

        $pdo = $this->database->getConnection();
        $pdo->beginTransaction();

        try {
            $stmt = $pdo->prepare(
                'SELECT id, password_hash, status FROM tourists WHERE id = :id FOR UPDATE'
            );
            $stmt->execute([':id' => $touristId]);
            $row = $stmt->fetch();

            if (!is_array($row) || ($row['status'] ?? '') !== 'Active') {
                $pdo->rollBack();
                return [
                    'ok' => false,
                    'status' => 401,
                    'message' => 'Authentication required.',
                ];
            }

            if (!password_verify((string) $input['current_password'], (string) $row['password_hash'])) {
                $pdo->rollBack();
                return [
                    'ok' => false,
                    'status' => 401,
                    'message' => 'Current password is incorrect.',
                ];
            }

            $newHash = password_hash((string) $input['new_password'], PASSWORD_BCRYPT, ['cost' => 10]);

            $upd = $pdo->prepare(
                'UPDATE tourists
                 SET password_hash = :password_hash,
                     session_version = session_version + 1
                 WHERE id = :id'
            );
            $upd->execute([
                ':password_hash' => $newHash,
                ':id' => $touristId,
            ]);

            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        // Destroy the current session so the tourist must re-authenticate with the new password.
        // All other devices' sessions are automatically rejected via session_version mismatch.
        $this->logout();

        return [
            'ok' => true,
            'status' => 200,
            'message' => 'Password changed successfully. All active sessions have been revoked; please sign in again.',
        ];
    }

    public function logout(): void
    {
        $this->session->destroy();
        $this->lastLookupExpired = false;
        $this->lastLookupRevoked = false;
    }

    public function wasLastLookupExpired(): bool
    {
        return $this->lastLookupExpired;
    }

    public function wasLastLookupRevoked(): bool
    {
        return $this->lastLookupRevoked;
    }

    public function getSessionManager(): SessionManager
    {
        return $this->session;
    }

    /**
     * @return array<string, mixed>|null
     */
    private function findTouristById(string $id): ?array
    {
        $pdo = $this->database->getConnection();
        $stmt = $pdo->prepare(
            'SELECT id, full_name, email, phone, status, session_version, created_at, updated_at
             FROM tourists
             WHERE id = :id
             LIMIT 1'
        );
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();

        return is_array($row) ? $this->sanitizeTourist($row) : null;
    }

    /**
     * Public tourist DTO — strictly excludes `password_hash` and `session_version`.
     *
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function sanitizeTourist(array $row): array
    {
        return [
            'id' => (string) $row['id'],
            'full_name' => (string) $row['full_name'],
            'email' => (string) $row['email'],
            'phone' => $row['phone'] !== null ? (string) $row['phone'] : null,
            'status' => (string) $row['status'],
            'created_at' => (string) ($row['created_at'] ?? ''),
            'updated_at' => (string) ($row['updated_at'] ?? ''),
        ];
    }

    private function generateUniqueId(\PDO $pdo): string
    {
        for ($attempt = 0; $attempt < 10; $attempt++) {
            $candidate = 'tr-' . strtolower(bin2hex(random_bytes(6)));
            $stmt = $pdo->prepare('SELECT 1 FROM tourists WHERE id = :id LIMIT 1');
            $stmt->execute([':id' => $candidate]);
            if ($stmt->fetchColumn() === false) {
                return $candidate;
            }
        }

        return 'tr-' . strtolower(bin2hex(random_bytes(10)));
    }

    private function isStrongPassword(string $password): bool
    {
        return strlen($password) >= 8
            && preg_match('/[A-Za-z]/', $password) === 1
            && preg_match('/\d/', $password) === 1;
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
}
