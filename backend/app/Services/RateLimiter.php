<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;
use PDO;

/**
 * MariaDB-backed Fixed-Window Login Rate Limiter (Milestone 25 Stage B).
 *
 * Design notes:
 * - Tracks aggregated fixed-window counters (NOT a full sliding-window event log)
 *   in the `login_attempts` table.
 * - Independent `staff` and `tourist` scopes.
 * - Stores SHA-256 hash of normalized email (or `__IP__` sentinel for IP-wide counter);
 *   NEVER stores plaintext emails or passwords.
 * - Uses REMOTE_ADDR by default; honors X-Forwarded-For ONLY when REMOTE_ADDR strictly
 *   matches a configured trusted proxy IP.
 * - Atomic row-level updates via InnoDB transactions + `FOR UPDATE` locks prevent
 *   race conditions under concurrent requests.
 */
final class RateLimiter
{
    private const IP_SENTINEL = '__IP__';
    private const DEFAULT_WINDOW_SECONDS = 900; // 15 minutes
    private const DEFAULT_MAX_EMAIL_IP = 5;
    private const DEFAULT_MAX_IP = 20;

    private Database $database;
    private int $windowSeconds;
    private int $maxEmailIpAttempts;
    private int $maxIpAttempts;

    /** @var array<int, string> */
    private array $trustedProxies;

    /** @var callable(): int */
    private $clock;

    /**
     * @param array<string, mixed> $config
     * @param array<int, string> $trustedProxies
     * @param (callable(): int)|null $clock Optional UNIX timestamp provider for deterministic tests.
     */
    public function __construct(
        Database $database,
        array $config = [],
        array $trustedProxies = [],
        ?callable $clock = null
    ) {
        $this->database = $database;
        $this->windowSeconds = max(60, (int) ($config['window_seconds'] ?? self::DEFAULT_WINDOW_SECONDS));
        $this->maxEmailIpAttempts = max(1, (int) ($config['max_attempts_per_email_ip'] ?? self::DEFAULT_MAX_EMAIL_IP));
        $this->maxIpAttempts = max(1, (int) ($config['max_attempts_per_ip'] ?? self::DEFAULT_MAX_IP));
        $this->trustedProxies = array_values(array_filter(
            array_map('strval', $trustedProxies),
            static fn(string $ip): bool => filter_var($ip, FILTER_VALIDATE_IP) !== false
        ));
        $this->clock = $clock ?? static fn(): int => time();
    }

    /**
     * Checks both per-(scope, ip, email_hash) and per-(scope, ip) fixed-window counters.
     *
     * @return array{allowed: bool, retry_after: int}
     */
    public function check(string $scope, string $email, ?string $ipOverride = null): array
    {
        $scope = $this->normalizeScope($scope);
        $ip = $this->resolveClientIp($ipOverride);
        $emailHash = $this->hashEmail($email);
        $nowTs = $this->now();
        $nowStr = gmdate('Y-m-d H:i:s', $nowTs);

        $pdo = $this->database->getConnection();
        $this->maybeCleanup($pdo, $nowStr);

        $stmt = $pdo->prepare(
            'SELECT email_hash, attempts, window_expires_at, locked_until
             FROM login_attempts
             WHERE scope = :scope
               AND ip_address = :ip
               AND email_hash IN (:email_hash, :ip_sentinel)'
        );
        $stmt->execute([
            ':scope' => $scope,
            ':ip' => $ip,
            ':email_hash' => $emailHash,
            ':ip_sentinel' => self::IP_SENTINEL,
        ]);

        $retryAfter = 0;
        foreach ($stmt->fetchAll() as $row) {
            $expiresTs = strtotime((string) $row['window_expires_at'] . ' UTC') ?: 0;
            if ($expiresTs <= $nowTs) {
                continue;
            }

            $limit = ((string) $row['email_hash'] === self::IP_SENTINEL)
                ? $this->maxIpAttempts
                : $this->maxEmailIpAttempts;

            $lockedTs = $row['locked_until'] !== null
                ? (strtotime((string) $row['locked_until'] . ' UTC') ?: 0)
                : 0;

            if ($lockedTs > $nowTs) {
                $retryAfter = max($retryAfter, $lockedTs - $nowTs);
            } elseif ((int) $row['attempts'] >= $limit) {
                $retryAfter = max($retryAfter, $expiresTs - $nowTs);
            }
        }

        return [
            'allowed' => $retryAfter <= 0,
            'retry_after' => max(0, $retryAfter),
        ];
    }

    /**
     * Atomically records a failed login attempt for BOTH the email+IP and IP-wide counters.
     */
    public function recordFailure(string $scope, string $email, ?string $ipOverride = null): void
    {
        $scope = $this->normalizeScope($scope);
        $ip = $this->resolveClientIp($ipOverride);
        $emailHash = $this->hashEmail($email);
        $nowTs = $this->now();
        $nowStr = gmdate('Y-m-d H:i:s', $nowTs);
        $expiresStr = gmdate('Y-m-d H:i:s', $nowTs + $this->windowSeconds);

        $pdo = $this->database->getConnection();
        $pdo->beginTransaction();

        try {
            $this->incrementBucket($pdo, $scope, $ip, $emailHash, $this->maxEmailIpAttempts, $nowTs, $nowStr, $expiresStr);
            $this->incrementBucket($pdo, $scope, $ip, self::IP_SENTINEL, $this->maxIpAttempts, $nowTs, $nowStr, $expiresStr);
            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Clears ONLY the per-(scope, ip, email_hash) failed-attempt counter on successful login.
     * Leaves the IP-wide counter intact so guessing one account cannot bypass IP throttling.
     */
    public function recordSuccess(string $scope, string $email, ?string $ipOverride = null): void
    {
        $scope = $this->normalizeScope($scope);
        $ip = $this->resolveClientIp($ipOverride);
        $emailHash = $this->hashEmail($email);

        $pdo = $this->database->getConnection();
        $stmt = $pdo->prepare(
            'DELETE FROM login_attempts
             WHERE scope = :scope AND ip_address = :ip AND email_hash = :email_hash'
        );
        $stmt->execute([
            ':scope' => $scope,
            ':ip' => $ip,
            ':email_hash' => $emailHash,
        ]);
    }

    /**
     * Explicit cleanup helper (also called opportunistically during checks).
     */
    public function cleanupExpired(?int $nowTsOverride = null): int
    {
        $nowStr = gmdate('Y-m-d H:i:s', $nowTsOverride ?? $this->now());
        $pdo = $this->database->getConnection();
        $stmt = $pdo->prepare(
            'DELETE FROM login_attempts
             WHERE window_expires_at <= :now_exp
               AND (locked_until IS NULL OR locked_until <= :now_lock)'
        );
        $stmt->execute([
            ':now_exp' => $nowStr,
            ':now_lock' => $nowStr,
        ]);
        return $stmt->rowCount();
    }

    /**
     * Resolves client IP safely: uses REMOTE_ADDR unless strictly behind a trusted proxy.
     */
    public function resolveClientIp(?string $ipOverride = null): string
    {
        if ($ipOverride !== null && filter_var($ipOverride, FILTER_VALIDATE_IP) !== false) {
            return $ipOverride;
        }

        $remoteAddr = trim((string) ($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1'));
        if ($this->trustedProxies !== [] && in_array($remoteAddr, $this->trustedProxies, true)) {
            $forwardedFor = trim((string) ($_SERVER['HTTP_X_FORWARDED_FOR'] ?? ''));
            if ($forwardedFor !== '') {
                $firstIp = trim(explode(',', $forwardedFor)[0]);
                if (filter_var($firstIp, FILTER_VALIDATE_IP) !== false) {
                    return $firstIp;
                }
            }
        }

        return filter_var($remoteAddr, FILTER_VALIDATE_IP) !== false ? $remoteAddr : '127.0.0.1';
    }

    public function hashEmail(string $email): string
    {
        return hash('sha256', strtolower(trim($email)));
    }

    private function incrementBucket(
        PDO $pdo,
        string $scope,
        string $ip,
        string $emailHash,
        int $limit,
        int $nowTs,
        string $nowStr,
        string $expiresStr
    ): void {
        $lockStmt = $pdo->prepare(
            'SELECT id, attempts, window_expires_at
             FROM login_attempts
             WHERE scope = :scope AND ip_address = :ip AND email_hash = :email_hash
             FOR UPDATE'
        );
        $lockStmt->execute([
            ':scope' => $scope,
            ':ip' => $ip,
            ':email_hash' => $emailHash,
        ]);
        $row = $lockStmt->fetch();

        if (!is_array($row)) {
            $lockedUntil = $limit <= 1 ? $expiresStr : null;
            $ins = $pdo->prepare(
                'INSERT INTO login_attempts
                    (scope, ip_address, email_hash, attempts, window_started_at, window_expires_at, locked_until)
                 VALUES
                    (:scope, :ip, :email_hash, 1, :started, :expires, :locked_until)'
            );
            $ins->execute([
                ':scope' => $scope,
                ':ip' => $ip,
                ':email_hash' => $emailHash,
                ':started' => $nowStr,
                ':expires' => $expiresStr,
                ':locked_until' => $lockedUntil,
            ]);
            return;
        }

        $existingExpiresTs = strtotime((string) $row['window_expires_at'] . ' UTC') ?: 0;
        if ($existingExpiresTs <= $nowTs) {
            // Fixed window expired — reset cleanly to 1 attempt in a fresh window.
            $lockedUntil = $limit <= 1 ? $expiresStr : null;
            $upd = $pdo->prepare(
                'UPDATE login_attempts
                 SET attempts = 1,
                     window_started_at = :started,
                     window_expires_at = :expires,
                     locked_until = :locked_until
                 WHERE id = :id'
            );
            $upd->execute([
                ':started' => $nowStr,
                ':expires' => $expiresStr,
                ':locked_until' => $lockedUntil,
                ':id' => (int) $row['id'],
            ]);
            return;
        }

        $nextAttempts = (int) $row['attempts'] + 1;
        $lockedUntil = $nextAttempts >= $limit ? (string) $row['window_expires_at'] : null;

        $upd = $pdo->prepare(
            'UPDATE login_attempts
             SET attempts = :attempts,
                 locked_until = COALESCE(:locked_until, locked_until)
             WHERE id = :id'
        );
        $upd->execute([
            ':attempts' => $nextAttempts,
            ':locked_until' => $lockedUntil,
            ':id' => (int) $row['id'],
        ]);
    }

    private function maybeCleanup(PDO $pdo, string $nowStr): void
    {
        if (random_int(1, 20) !== 1) {
            return;
        }

        $stmt = $pdo->prepare(
            'DELETE FROM login_attempts
             WHERE window_expires_at <= :now_exp
               AND (locked_until IS NULL OR locked_until <= :now_lock)
             LIMIT 200'
        );
        $stmt->execute([
            ':now_exp' => $nowStr,
            ':now_lock' => $nowStr,
        ]);
    }

    private function normalizeScope(string $scope): string
    {
        return $scope === 'tourist' ? 'tourist' : 'staff';
    }

    private function now(): int
    {
        return (int) ($this->clock)();
    }
}
