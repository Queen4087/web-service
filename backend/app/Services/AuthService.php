<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;
use App\Core\Permissions;
use App\Core\SessionManager;

/**
 * Handles server-side authentication against the `users` table using PDO prepared
 * statements, `password_verify()`, hardened PHP sessions, and strict output sanitization.
 */
final class AuthService
{
    private const SESSION_USER_KEY = '_auth_user';

    private Database $database;
    private SessionManager $session;
    private bool $lastLookupExpired = false;

    public function __construct(Database $database, SessionManager $session)
    {
        $this->database = $database;
        $this->session = $session;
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

        $pdo = $this->database->getConnection();
        $stmt = $pdo->prepare(
            'SELECT u.id, u.full_name, u.email, u.password_hash, u.role, u.status, u.created_at,
                    g.id AS guide_id
             FROM users u
             LEFT JOIN tour_guides g ON g.user_id = u.id
             WHERE u.email = :email
             LIMIT 1'
        );
        $stmt->execute([':email' => $normalizedEmail]);
        $row = $stmt->fetch();

        if (!is_array($row)) {
            return [
                'ok' => false,
                'status' => 401,
                'message' => 'Invalid email or password.',
            ];
        }

        $hash = (string) ($row['password_hash'] ?? '');
        if ($hash === '' || !password_verify($password, $hash)) {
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

        // Prevent session fixation by rotating the session ID immediately on login.
        $this->session->regenerate();

        // Store only minimal server-trusted identity fields in the session.
        $this->session->set(self::SESSION_USER_KEY, [
            'id' => (string) $row['id'],
            'role' => $role,
        ]);
        $meta = $this->session->initializeTimers();
        $this->lastLookupExpired = false;

        return [
            'ok' => true,
            'status' => 200,
            'message' => 'Login successful.',
            'user' => $this->sanitizeUser($row),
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
        $sessionUser = $this->session->get(self::SESSION_USER_KEY);

        if (!is_array($sessionUser) || !isset($sessionUser['id']) || !is_string($sessionUser['id']) || $sessionUser['id'] === '') {
            return null;
        }

        if ($this->session->isExpired()) {
            $this->lastLookupExpired = true;
            $this->session->destroy();
            return null;
        }

        $pdo = $this->database->getConnection();
        $stmt = $pdo->prepare(
            'SELECT u.id, u.full_name, u.email, u.role, u.status, u.created_at,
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

        $role = (string) ($row['role'] ?? '');
        // Sync role strictly from the authoritative DB row (never trust stale/tampered values).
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

        if (($sessionUser['role'] ?? '') !== $role) {
            $this->session->set(self::SESSION_USER_KEY, [
                'id' => (string) $row['id'],
                'role' => $role,
            ]);
        }

        $this->session->touch();

        return $this->sanitizeUser($row);
    }

    public function wasLastLookupExpired(): bool
    {
        return $this->lastLookupExpired;
    }

    public function logout(): void
    {
        $this->session->destroy();
        $this->lastLookupExpired = false;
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
