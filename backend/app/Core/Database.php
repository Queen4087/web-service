<?php

declare(strict_types=1);

namespace App\Core;

use PDO;
use PDOException;
use RuntimeException;

/**
 * Reusable PDO MySQL database connection manager.
 * Reads configuration from backend/config/app.php (backed by .env / env vars),
 * reuses a single connection instance, disables emulated prepares, enforces
 * exception mode and utf8mb4, and never exposes credentials in errors.
 */
final class Database
{
    /** @var array<string, mixed> */
    private array $config;

    private ?PDO $connection = null;

    /** @var (callable(string, array<string, mixed>): void)|null */
    private $errorLogger;

    /**
     * @param array<string, mixed> $config
     * @param (callable(string, array<string, mixed>): void)|null $errorLogger
     */
    public function __construct(array $config = [], ?callable $errorLogger = null)
    {
        $this->config = $config;
        $this->errorLogger = $errorLogger;
    }

    public function isConfigured(): bool
    {
        $database = trim((string) ($this->config['database'] ?? ''));
        $username = trim((string) ($this->config['username'] ?? ''));

        return $database !== '' && $username !== '';
    }

    public function isConnected(): bool
    {
        return $this->connection instanceof PDO;
    }

    public function getStatus(): string
    {
        return $this->connection instanceof PDO ? 'connected' : 'not_connected';
    }

    /**
     * Returns non-sensitive database configuration metadata (never exposes username or password).
     *
     * @return array<string, mixed>
     */
    public function getConfigSummary(): array
    {
        return [
            'host' => (string) ($this->config['host'] ?? '127.0.0.1'),
            'port' => (int) ($this->config['port'] ?? 3306),
            'database' => (string) ($this->config['database'] ?? ''),
            'charset' => (string) ($this->config['charset'] ?? 'utf8mb4'),
            'configured' => $this->isConfigured(),
            'status' => $this->getStatus(),
        ];
    }

    /**
     * Opens (or reuses) a single PDO MySQL connection with safe defaults.
     * Throws a sanitized RuntimeException on failure without leaking credentials.
     */
    public function connect(): PDO
    {
        if ($this->connection instanceof PDO) {
            return $this->connection;
        }

        if (!$this->isConfigured()) {
            throw new RuntimeException(
                'Database configuration is incomplete. Set DB_DATABASE and DB_USERNAME in backend/.env.'
            );
        }

        $host = trim((string) ($this->config['host'] ?? '127.0.0.1'));
        $port = (int) ($this->config['port'] ?? 3306);
        $database = trim((string) ($this->config['database'] ?? ''));
        $username = (string) ($this->config['username'] ?? '');
        $password = (string) ($this->config['password'] ?? '');
        $charset = trim((string) ($this->config['charset'] ?? 'utf8mb4'));

        if ($host === '' || $port <= 0 || preg_match('/^[a-zA-Z0-9_]+$/', $charset) !== 1) {
            throw new RuntimeException('Database host, port, or charset configuration is invalid.');
        }

        $dsn = sprintf(
            'mysql:host=%s;port=%d;dbname=%s;charset=%s',
            $host,
            $port,
            $database,
            $charset
        );

        $options = [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_TIMEOUT => 5,
        ];

        try {
            $pdo = new PDO($dsn, $username, $password, $options);
            if ($charset === 'utf8mb4') {
                $pdo->exec("SET NAMES 'utf8mb4' COLLATE 'utf8mb4_unicode_ci'");
            } else {
                $pdo->exec(sprintf("SET NAMES '%s'", $charset));
            }
            $this->connection = $pdo;
            return $this->connection;
        } catch (PDOException $e) {
            $this->connection = null;

            if ($this->errorLogger !== null) {
                ($this->errorLogger)('Database connection failed', [
                    'code' => (string) $e->getCode(),
                    'host' => $host,
                    'port' => $port,
                    'database' => $database,
                ]);
            }

            // Never include DSN, username, password, or raw PDO message in client-facing exceptions.
            throw new RuntimeException('Database connection failed.');
        }
    }

    /**
     * Convenience alias returning the active or newly opened PDO connection.
     */
    public function getConnection(): PDO
    {
        return $this->connect();
    }

    /**
     * Safely verifies database connectivity without throwing credentials or stack details.
     */
    public function ping(): bool
    {
        try {
            $pdo = $this->connect();
            $stmt = $pdo->query('SELECT 1');
            return $stmt !== false && (int) $stmt->fetchColumn() === 1;
        } catch (\Throwable) {
            return false;
        }
    }

    public function disconnect(): void
    {
        $this->connection = null;
    }
}
