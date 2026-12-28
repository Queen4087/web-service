<?php

declare(strict_types=1);

namespace App\Core;

/**
 * Hardened PHP session manager with cookie security defaults,
 * strict mode, session ID regeneration, idle timeout, and absolute expiration.
 *
 * Production HTTPS requirement: set SESSION_SECURE=true in backend/.env so the
 * session cookie is transmitted exclusively over HTTPS.
 */
final class SessionManager
{
    private string $name;
    private int $lifetime;
    private int $idleTimeout;
    private string $path;
    private string $domain;
    private bool $secure;
    private bool $httpOnly;
    private string $sameSite;
    private string $metaKey;
    private string $csrfKey;

    /** @var array<int, string> */
    private array $trustedProxies = [];

    /** @var callable(): int */
    private $clock;

    private bool $useInMemoryStore;

    /** @var array<string, mixed> */
    private array $memoryStore = [];

    private string $memoryId = '';
    private bool $memoryStarted = false;
    private bool $regenerated = false;
    private bool $expiredOnCheck = false;

    /**
     * @param array<string, mixed> $config
     * @param (callable(): int)|null $clock Optional UNIX timestamp provider for deterministic tests.
     * @param bool $useInMemoryStore When true, avoids global PHP session headers/files (CLI tests).
     */
    public function __construct(array $config = [], ?callable $clock = null, bool $useInMemoryStore = false)
    {
        $name = trim((string) ($config['name'] ?? 'G5_TOUR_SESSID'));
        $this->name = preg_match('/^[a-zA-Z0-9_-]+$/', $name) === 1 ? $name : 'G5_TOUR_SESSID';
        $this->lifetime = max(60, (int) ($config['lifetime'] ?? 28800));
        $this->idleTimeout = max(60, (int) ($config['idle_timeout'] ?? 1800));
        $this->path = (string) ($config['path'] ?? '/');
        $this->domain = (string) ($config['domain'] ?? '');

        $this->trustedProxies = isset($config['trusted_proxies']) && is_array($config['trusted_proxies'])
            ? array_values(array_filter(array_map('strval', $config['trusted_proxies']), static fn(string $ip): bool => filter_var($ip, FILTER_VALIDATE_IP) !== false))
            : [];

        if (array_key_exists('secure', $config) && is_bool($config['secure'])) {
            $this->secure = $config['secure'];
        } else {
            $this->secure = self::detectHttps($this->trustedProxies);
        }

        // HttpOnly is always enforced to block JavaScript access to the session cookie.
        $this->httpOnly = true;

        $sameSite = ucfirst(strtolower(trim((string) ($config['samesite'] ?? 'Lax'))));
        $this->sameSite = in_array($sameSite, ['Lax', 'Strict', 'None'], true) ? $sameSite : 'Lax';
        if ($this->sameSite === 'None') {
            $this->secure = true;
        }

        $metaKey = trim((string) ($config['meta_key'] ?? '_auth_meta'));
        $this->metaKey = $metaKey !== '' ? $metaKey : '_auth_meta';

        $csrfKey = trim((string) ($config['csrf_key'] ?? '_csrf_token'));
        $this->csrfKey = $csrfKey !== '' ? $csrfKey : '_csrf_token';

        $this->clock = $clock ?? static fn(): int => time();
        $this->useInMemoryStore = $useInMemoryStore;
    }

    public function start(): void
    {
        if ($this->useInMemoryStore) {
            if (!$this->memoryStarted) {
                $this->memoryStarted = true;
                $this->memoryId = $this->memoryId !== '' ? $this->memoryId : bin2hex(random_bytes(16));
            }
            return;
        }

        if (session_status() === PHP_SESSION_ACTIVE) {
            return;
        }

        if (!headers_sent()) {
            ini_set('session.use_strict_mode', '1');
            ini_set('session.use_only_cookies', '1');
            ini_set('session.use_trans_sid', '0');
            ini_set('session.cookie_httponly', '1');
            ini_set('session.cookie_secure', $this->secure ? '1' : '0');
            ini_set('session.cookie_samesite', $this->sameSite);
            ini_set('session.gc_maxlifetime', (string) $this->lifetime);

            session_name($this->name);
            session_set_cookie_params([
                'lifetime' => 0, // Browser-session cookie; server enforces absolute & idle expiry.
                'path' => $this->path,
                'domain' => $this->domain,
                'secure' => $this->secure,
                'httponly' => $this->httpOnly,
                'samesite' => $this->sameSite,
            ]);
        }

        session_start();
    }

    public function isActive(): bool
    {
        return $this->useInMemoryStore
            ? $this->memoryStarted
            : session_status() === PHP_SESSION_ACTIVE;
    }

    public function getId(): string
    {
        if (!$this->isActive()) {
            return '';
        }

        return $this->useInMemoryStore ? $this->memoryId : (session_id() ?: '');
    }

    public function regenerate(): void
    {
        $this->start();

        if ($this->useInMemoryStore) {
            $this->memoryId = bin2hex(random_bytes(16));
            $this->regenerated = true;
            return;
        }

        session_regenerate_id(true);
        $this->regenerated = true;
    }

    public function wasRegenerated(): bool
    {
        return $this->regenerated;
    }

    public function set(string $key, mixed $value): void
    {
        $this->start();

        if ($this->useInMemoryStore) {
            $this->memoryStore[$key] = $value;
            return;
        }

        $_SESSION[$key] = $value;
    }

    public function get(string $key, mixed $default = null): mixed
    {
        $this->start();

        if ($this->useInMemoryStore) {
            return array_key_exists($key, $this->memoryStore) ? $this->memoryStore[$key] : $default;
        }

        return array_key_exists($key, $_SESSION) ? $_SESSION[$key] : $default;
    }

    public function has(string $key): bool
    {
        $this->start();

        if ($this->useInMemoryStore) {
            return array_key_exists($key, $this->memoryStore);
        }

        return array_key_exists($key, $_SESSION);
    }

    public function remove(string $key): void
    {
        $this->start();

        if ($this->useInMemoryStore) {
            unset($this->memoryStore[$key]);
            return;
        }

        unset($_SESSION[$key]);
    }

    public function now(): int
    {
        return (int) ($this->clock)();
    }

    public function getLifetime(): int
    {
        return $this->lifetime;
    }

    public function getIdleTimeout(): int
    {
        return $this->idleTimeout;
    }

    public function getName(): string
    {
        return $this->name;
    }

    public function getCsrfKey(): string
    {
        return $this->csrfKey;
    }

    /**
     * Returns the current session-scoped CSRF synchronizer token (creates one if absent).
     */
    public function getCsrfToken(): string
    {
        $existing = $this->get($this->csrfKey);
        if (is_string($existing) && strlen($existing) >= 32) {
            return $existing;
        }

        return $this->rotateCsrfToken();
    }

    /**
     * Generates and stores a fresh 256-bit cryptographically random CSRF token.
     */
    public function rotateCsrfToken(): string
    {
        $token = bin2hex(random_bytes(32));
        $this->set($this->csrfKey, $token);
        return $token;
    }

    /**
     * Constant-time CSRF validation against the session-scoped token.
     */
    public function validateCsrfToken(?string $providedToken): bool
    {
        if (!is_string($providedToken) || $providedToken === '') {
            return false;
        }

        $stored = $this->get($this->csrfKey);
        if (!is_string($stored) || strlen($stored) < 32) {
            return false;
        }

        return hash_equals($stored, trim($providedToken));
    }

    /**
     * Marks session timing metadata after successful authentication.
     */
    public function initializeTimers(): array
    {
        $now = $this->now();
        $meta = [
            'authenticated_at' => $now,
            'last_activity_at' => $now,
            'expires_at' => $now + $this->lifetime,
        ];

        $this->set($this->metaKey, $meta);
        $this->expiredOnCheck = false;
        return $meta;
    }

    public function isExpired(): bool
    {
        $meta = $this->get($this->metaKey);
        if (!is_array($meta)) {
            $this->expiredOnCheck = false;
            return false;
        }

        $now = $this->now();
        $expiresAt = (int) ($meta['expires_at'] ?? 0);
        $lastActivityAt = (int) ($meta['last_activity_at'] ?? 0);

        $absoluteExpired = $expiresAt > 0 && $now >= $expiresAt;
        $idleExpired = $lastActivityAt > 0 && ($now - $lastActivityAt) >= $this->idleTimeout;

        $this->expiredOnCheck = $absoluteExpired || $idleExpired;
        return $this->expiredOnCheck;
    }

    public function wasExpired(): bool
    {
        return $this->expiredOnCheck;
    }

    public function touch(): void
    {
        $meta = $this->get($this->metaKey);
        if (!is_array($meta)) {
            return;
        }

        $meta['last_activity_at'] = $this->now();
        $this->set($this->metaKey, $meta);
    }

    /**
     * @return array<string, mixed>
     */
    public function getMeta(): array
    {
        $meta = $this->get($this->metaKey);
        return is_array($meta) ? $meta : [];
    }

    /**
     * Clears session data, expires the session cookie, and destroys server session state.
     */
    public function destroy(): void
    {
        if ($this->useInMemoryStore) {
            $this->memoryStore = [];
            $this->memoryId = '';
            $this->memoryStarted = false;
            return;
        }

        if (session_status() !== PHP_SESSION_ACTIVE) {
            if (!isset($_COOKIE[$this->name])) {
                if (!headers_sent() && ini_get('session.use_cookies')) {
                    setcookie($this->name, '', [
                        'expires' => $this->now() - 42000,
                        'path' => $this->path,
                        'domain' => $this->domain,
                        'secure' => $this->secure,
                        'httponly' => $this->httpOnly,
                        'samesite' => $this->sameSite,
                    ]);
                }
                return;
            }
            $this->start();
        }

        $_SESSION = [];

        if (!headers_sent() && ini_get('session.use_cookies')) {
            setcookie($this->name, '', [
                'expires' => $this->now() - 42000,
                'path' => $this->path,
                'domain' => $this->domain,
                'secure' => $this->secure,
                'httponly' => $this->httpOnly,
                'samesite' => $this->sameSite,
            ]);
        }

        if (session_status() === PHP_SESSION_ACTIVE) {
            session_destroy();
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function getCookieSettings(): array
    {
        return [
            'name' => $this->name,
            'path' => $this->path,
            'domain' => $this->domain,
            'secure' => $this->secure,
            'httponly' => $this->httpOnly,
            'samesite' => $this->sameSite,
            'lifetime_seconds' => $this->lifetime,
            'idle_timeout_seconds' => $this->idleTimeout,
        ];
    }

    /**
     * Returns raw session payload for internal verification tests only.
     *
     * @return array<string, mixed>
     */
    public function snapshot(): array
    {
        if (!$this->isActive()) {
            return [];
        }

        return $this->useInMemoryStore ? $this->memoryStore : $_SESSION;
    }

    /**
     * Detects HTTPS safely. Honors `X-Forwarded-Proto` ONLY when REMOTE_ADDR
     * strictly matches a configured trusted proxy IP.
     *
     * @param array<int, string> $trustedProxies
     */
    public static function detectHttps(array $trustedProxies = []): bool
    {
        $https = strtolower((string) ($_SERVER['HTTPS'] ?? ''));
        if ($https !== '' && $https !== 'off' && $https !== '0') {
            return true;
        }

        $port = (int) ($_SERVER['SERVER_PORT'] ?? 0);
        if ($port === 443) {
            return true;
        }

        if ($trustedProxies !== []) {
            $remoteAddr = trim((string) ($_SERVER['REMOTE_ADDR'] ?? ''));
            if ($remoteAddr !== '' && in_array($remoteAddr, $trustedProxies, true)) {
                $forwardedProto = strtolower(trim(explode(',', (string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''))[0]));
                if ($forwardedProto === 'https') {
                    return true;
                }
            }
        }

        return false;
    }
}
