<?php

declare(strict_types=1);

if (!function_exists('g5_load_env_file')) {
    /**
     * Loads environment variables from a simple KEY=VALUE .env file if present.
     * Existing process environment variables take precedence.
     *
     * @param string $filePath
     * @return array<string, string>
     */
    function g5_load_env_file(string $filePath): array
    {
        $vars = [];

        if (!is_file($filePath) || !is_readable($filePath)) {
            return $vars;
        }

        $lines = file($filePath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        if ($lines === false) {
            return $vars;
        }

        foreach ($lines as $line) {
            $trimmed = trim($line);
            if ($trimmed === '' || str_starts_with($trimmed, '#')) {
                continue;
            }

            $separatorPos = strpos($trimmed, '=');
            if ($separatorPos === false) {
                continue;
            }

            $key = trim(substr($trimmed, 0, $separatorPos));
            $value = trim(substr($trimmed, $separatorPos + 1));

            if ($key === '') {
                continue;
            }

            $length = strlen($value);
            if (
                $length >= 2
                && (
                    ($value[0] === '"' && $value[$length - 1] === '"')
                    || ($value[0] === "'" && $value[$length - 1] === "'")
                )
            ) {
                $value = substr($value, 1, -1);
            }

            $vars[$key] = $value;
        }

        return $vars;
    }
}

$backendRoot = dirname(__DIR__);
$envVars = g5_load_env_file($backendRoot . DIRECTORY_SEPARATOR . '.env');

$env = static function (string $key, string $default = '') use ($envVars): string {
    $processValue = getenv($key);
    if ($processValue !== false) {
        return (string) $processValue;
    }

    return $envVars[$key] ?? $default;
};

$rawOrigins = $env(
    'CORS_ALLOWED_ORIGINS',
    'http://localhost,http://127.0.0.1,http://localhost:8000,http://127.0.0.1:8000,http://localhost:3000,http://127.0.0.1:3000'
);

$allowedOrigins = array_values(array_filter(array_map(
    static fn(string $origin): string => rtrim(trim($origin), '/'),
    explode(',', $rawOrigins)
), static fn(string $origin): bool => $origin !== '' && $origin !== '*'));

$logFileSetting = $env('LOG_FILE', 'storage/logs/api.log');
$isAbsoluteLogPath = str_starts_with($logFileSetting, '/')
    || str_starts_with($logFileSetting, '\\')
    || (strlen($logFileSetting) >= 3 && ctype_alpha($logFileSetting[0]) && $logFileSetting[1] === ':');

$logFile = $isAbsoluteLogPath
    ? $logFileSetting
    : $backendRoot . DIRECTORY_SEPARATOR . str_replace(['/', '\\'], DIRECTORY_SEPARATOR, $logFileSetting);

$appEnv = strtolower(trim($env('APP_ENV', 'development')));
$debugFlag = strtolower($env('APP_DEBUG', 'false'));
$allowCredentialsFlag = strtolower($env('CORS_ALLOW_CREDENTIALS', 'true'));
$sessionSecureEnv = strtolower(trim($env('SESSION_SECURE', '')));
$sessionSecure = match ($sessionSecureEnv) {
    '1', 'true', 'yes', 'on' => true,
    '0', 'false', 'no', 'off' => false,
    // Fail-safe: production defaults to Secure cookies when SESSION_SECURE is blank.
    default => ($appEnv === 'production' ? true : null),
};

$rawTrustedProxies = $env('TRUSTED_PROXIES', '');
$trustedProxies = array_values(array_filter(array_map(
    static fn(string $ip): string => trim($ip),
    explode(',', $rawTrustedProxies)
), static fn(string $ip): bool => $ip !== '' && filter_var($ip, FILTER_VALIDATE_IP) !== false));

$config = [
    'app_name' => $env('APP_NAME', 'Group 5 Tour Management API'),
    'env' => $appEnv,
    'version' => $env('APP_VERSION', '1.0.0'),
    'debug' => in_array($debugFlag, ['1', 'true', 'yes', 'on'], true),
    'cors' => [
        'allowed_origins' => $allowedOrigins,
        'allow_credentials' => in_array($allowCredentialsFlag, ['1', 'true', 'yes', 'on'], true),
        'allowed_methods' => ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        'allowed_headers' => ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'X-CSRF-Token'],
        'max_age' => 86400,
    ],
    'rate_limit' => [
        'window_seconds' => max(60, (int) $env('LOGIN_RATE_LIMIT_WINDOW_SECONDS', '900')),
        'max_attempts_per_email_ip' => max(1, (int) $env('LOGIN_RATE_LIMIT_EMAIL_IP_MAX', '5')),
        'max_attempts_per_ip' => max(1, (int) $env('LOGIN_RATE_LIMIT_IP_MAX', '20')),
    ],
    'trusted_proxies' => $trustedProxies,
    // Admin & Manager contact numbers shown to tourists for manual payment confirmation.
    'payment_contacts' => [
        [
            'role' => 'Admin',
            'name' => $env('PAYMENT_ADMIN_NAME', 'Admin Office'),
            'phone' => $env('PAYMENT_ADMIN_PHONE', '+251 900 100 001'),
        ],
        [
            'role' => 'Manager',
            'name' => $env('PAYMENT_MANAGER_NAME', 'Tour Manager'),
            'phone' => $env('PAYMENT_MANAGER_PHONE', '+251 900 100 002'),
        ],
    ],
    'session' => [
        'name' => $env('SESSION_NAME', 'G5_TOUR_SESSID'),
        'lifetime' => (int) $env('SESSION_LIFETIME', '28800'),
        'idle_timeout' => (int) $env('SESSION_IDLE_TIMEOUT', '1800'),
        'path' => $env('SESSION_PATH', '/'),
        'domain' => $env('SESSION_DOMAIN', ''),
        'secure' => $sessionSecure,
        'samesite' => $env('SESSION_SAMESITE', 'Lax'),
        'meta_key' => '_auth_meta',
        'csrf_key' => '_csrf_token',
        'trusted_proxies' => $trustedProxies,
    ],
    // Separate tourist cookie, session metadata key & CSRF token key.
    'tourist_session' => [
        'name' => $env('TOURIST_SESSION_NAME', 'G5_TOURIST_SESSID'),
        'lifetime' => (int) $env('TOURIST_SESSION_LIFETIME', '28800'),
        'idle_timeout' => (int) $env('TOURIST_SESSION_IDLE_TIMEOUT', '1800'),
        'path' => $env('SESSION_PATH', '/'),
        'domain' => $env('SESSION_DOMAIN', ''),
        'secure' => $sessionSecure,
        'samesite' => $env('SESSION_SAMESITE', 'Lax'),
        'meta_key' => '_tourist_meta',
        'csrf_key' => '_tourist_csrf_token',
        'trusted_proxies' => $trustedProxies,
    ],
    'log_file' => $logFile,
    // MySQL / MariaDB PDO configuration loaded from environment or backend/.env.
    'database' => [
        'host' => $env('DB_HOST', '127.0.0.1'),
        'port' => (int) $env('DB_PORT', '3306'),
        'database' => $env('DB_DATABASE', ''),
        'username' => $env('DB_USERNAME', ''),
        'password' => $env('DB_PASSWORD', ''),
        'charset' => $env('DB_CHARSET', 'utf8mb4'),
    ],
];

// Optional untracked local override file (ignored by .gitignore).
$localConfigFile = __DIR__ . DIRECTORY_SEPARATOR . 'local.php';
if (is_file($localConfigFile)) {
    $localOverrides = require $localConfigFile;
    if (is_array($localOverrides)) {
        $config = array_replace_recursive($config, $localOverrides);
    }
}

return $config;
