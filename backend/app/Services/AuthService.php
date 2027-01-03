<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;
use App\Core\Permissions;
use App\Core\SessionManager;
use App\Core\Validator;

/**
 * Handles server-side authentication against the `users` table using PDO prepared
 * statements, `password_verify()`, hardened PHP sessions, and strict output sanitization.
 */
final class AuthService
{
    private const SESSION_USER_KEY = '_auth_user';

    private Database $database;
    private SessionManager $session;
    private ?RateLimiter $rateLimiter;
    private Validator $validator;
    private bool $lastLookupExpired = false;
    private bool $lastLookupRevoked = false;

    public function __construct(
        Database $database,
        SessionManager $session,
        ?RateLimiter $rateLimiter = null,
        ?Validator $validator = null
    ) {
        $this->database = $database;
        $this->session = $session;
        $this->rateLimiter = $rateLimiter;
        $this->validator = $validator ?? new Validator();
    }

    /**
     * Authenticates a staff account with email and password.
     * Never exposes password hashes or whether an email exists.
     *
     * @return array{ok: bool, status: int, message: string, user?: array<string, mixed>, session?: array<string, mixed>}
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
            $limitCheck = $this->rateLimiter->check('staff', $normalizedEmail);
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
            'SELECT u.id, u.full_name, u.email, u.password_hash, u.role, u.status, u.session_version, u.created_at,
                    g.id AS guide_id
             FROM users u
             LEFT JOIN tour_guides g ON g.user_id = u.id
             WHERE u.email = :email
             LIMIT 1'
        );
        $stmt->execute([':email' => $normalizedEmail]);
        $row = $stmt->fetch();

        if (!is_array($row)) {
            $this->rateLimiter?->recordFailure('staff', $normalizedEmail);
            return [
                'ok' => false,
                'status' => 401,
                'message' => 'Invalid email or password.',
            ];
        }

        $hash = (string) ($row['password_hash'] ?? '');
        if ($hash === '' || !password_verify($password, $hash)) {
            $this->rateLimiter?->recordFailure('staff', $normalizedEmail);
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
                'message' => 'This account is inactive. Please contact an Administrator.',
            ];
        }

        $role = (string) ($row['role'] ?? '');
        if (!Permissions::isValidRole($role)) {
            return [
                'ok' => false,
                'status' => 403,
                'message' => 'This account does not have a valid assigned role.',
            ];
        }

        $this->rateLimiter?->recordSuccess('staff', $normalizedEmail);

        // Prevent session fixation & rotate CSRF token immediately on login.
        $this->session->regenerate();
        $csrfToken = $this->session->rotateCsrfToken();

        // Store only minimal server-trusted identity + session_version in the session.
        $this->session->set(self::SESSION_USER_KEY, [
            'id' => (string) $row['id'],
            'role' => $role,
            'session_version' => (int) ($row['session_version'] ?? 1),
        ]);
        $meta = $this->session->initializeTimers();
        $this->lastLookupExpired = false;
        $this->lastLookupRevoked = false;

        return [
            'ok' => true,
            'status' => 200,
            'message' => 'Login successful.',
            'user' => $this->sanitizeUser($row),
            'csrf_token' => $csrfToken,
            'session' => [
                'expires_at' => gmdate('Y-m-d\TH:i:s\Z', (int) $meta['expires_at']),
                'idle_timeout_seconds' => $this->session->getIdleTimeout(),
            ],
        ];
    }

    /**
     * Resolves and re-validates the currently authenticated user strictly from
     * the server-side session and live database record.
     *
     * @return array<string, mixed>|null
     */
    public function getAuthenticatedUser(): ?array
    {
        $this->lastLookupExpired = false;
        $this->lastLookupRevoked = false;
        $sessionUser = $this->session->get(self::SESSION_USER_KEY);

        if (
            !is_array($sessionUser)
            || !isset($sessionUser['id'])
            || !is_string($sessionUser['id'])
            || $sessionUser['id'] === ''
            || !isset($sessionUser['session_version'])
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
            'SELECT u.id, u.full_name, u.email, u.role, u.status, u.session_version, u.created_at,
                    g.id AS guide_id
             FROM users u
             LEFT JOIN tour_guides g ON g.user_id = u.id
             WHERE u.id = :id
             LIMIT 1'
        );
        $stmt->execute([':id' => $sessionUser['id']]);
        $row = $stmt->fetch();

        if (!is_array($row) || ($row['status'] ?? '') !== 'Active') {
            $this->session->destroy();
            return null;
        }

        // Cross-device session revocation check (password change, role change, deactivation).
        if ((int) $row['session_version'] !== (int) $sessionUser['session_version']) {
            $this->lastLookupRevoked = true;
            $this->session->destroy();
            return null;
        }

        $role = (string) ($row['role'] ?? '');
        if (($sessionUser['role'] ?? '') !== $role) {
            // Role changed without matching version increment -> still revoke session safely.
            $this->lastLookupRevoked = true;
            $this->session->destroy();
            return null;
        }

        if (!Permissions::isValidRole($role)) {
            return [
                'id' => (string) $row['id'],
                'full_name' => (string) $row['full_name'],
                'email' => (string) $row['email'],
                'role' => $role,
                'status' => (string) $row['status'],
                'guide_id' => $row['guide_id'] !== null ? (string) $row['guide_id'] : null,
                'created_at' => (string) ($row['created_at'] ?? ''),
                'permissions' => [],
                'views' => [],
            ];
        }

        $this->session->touch();

        return $this->sanitizeUser($row);
    }

    public function wasLastLookupExpired(): bool
    {
        return $this->lastLookupExpired;
    }

    public function wasLastLookupRevoked(): bool
    {
        return $this->lastLookupRevoked;
    }

    public function logout(): void
    {
        $this->session->destroy();
        $this->lastLookupExpired = false;
        $this->lastLookupRevoked = false;
    }

    /**
     * Allows an authenticated staff user (Admin, Manager, or Tour Guide) to
     * change their own password. Increments `session_version` to revoke all
     * active sessions across devices and destroys the current session.
     *
     * @param array<string, mixed> $body
     * @return array{ok: bool, status: int, message: string, errors?: array<string, array<int, string>>}
     */
    public function changePassword(string $userId, array $body): array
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

        if (
            !isset($errors['new_password'])
            && is_string($input['new_password'])
            && !$this->isStrongPassword($input['new_password'])
        ) {
            $errors['new_password'][] = 'New password must be at least 8 characters and contain both a letter and a number.';
        }

        if (
            !isset($errors['new_password'])
            && !isset($errors['current_password'])
            && is_string($input['new_password'])
            && is_string($input['current_password'])
            && $input['new_password'] === $input['current_password']
        ) {
            $errors['new_password'][] = 'New password must be different from your current password.';
        }

        if (
            !isset($errors['new_password_confirmation'])
            && $input['new_password_confirmation'] !== $input['new_password']
        ) {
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
                'SELECT id, password_hash, status FROM users WHERE id = :id FOR UPDATE'
            );
            $stmt->execute([':id' => $userId]);
            $row = $stmt->fetch();

            if (!is_array($row) || ($row['status'] ?? '') !== 'Active') {
                $pdo->rollBack();
                return [
                    'ok' => false,
                    'status' => 401,
                    'message' => 'Authentication required.',
                ];
            }

            if (!password_verify((string) $input['current_password'], (string) ($row['password_hash'] ?? ''))) {
                $pdo->rollBack();
                return [
                    'ok' => false,
                    'status' => 401,
                    'message' => 'Current password is incorrect.',
                    'errors' => [
                        'current_password' => ['Current password is incorrect.'],
                    ],
                ];
            }

            $newHash = password_hash((string) $input['new_password'], PASSWORD_BCRYPT, ['cost' => 10]);

            $upd = $pdo->prepare(
                'UPDATE users
                 SET password_hash = :password_hash,
                     session_version = session_version + 1
                 WHERE id = :id'
            );
            $upd->execute([
                ':password_hash' => $newHash,
                ':id' => $userId,
            ]);

            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        $this->logout();

        return [
            'ok' => true,
            'status' => 200,
            'message' => 'Password changed successfully. All active sessions have been revoked; please sign in again.',
        ];
    }

    private function isStrongPassword(string $password): bool
    {
        return strlen($password) >= 8
            && preg_match('/[A-Za-z]/', $password) === 1
            && preg_match('/\d/', $password) === 1;
    }

    public function getSessionManager(): SessionManager
    {
        return $this->session;
    }

    /**
     * Builds the safe public user DTO. Strictly excludes `password_hash`.
     *
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function sanitizeUser(array $row): array
    {
        $role = (string) ($row['role'] ?? '');
        return [
            'id' => (string) $row['id'],
            'full_name' => (string) $row['full_name'],
            'email' => (string) $row['email'],
            'role' => $role,
            'status' => (string) ($row['status'] ?? ''),
            'guide_id' => isset($row['guide_id']) && $row['guide_id'] !== null ? (string) $row['guide_id'] : null,
            'created_at' => (string) ($row['created_at'] ?? ''),
            'permissions' => Permissions::getActionsForRole($role),
            'views' => Permissions::getViewsForRole($role),
        ];
    }
}
