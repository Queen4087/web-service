<?php

declare(strict_types=1);

namespace App\Core;

final class Request
{
    private string $method;
    private string $path;

    /** @var array<string, mixed> */
    private array $query;

    /** @var array<string, string> */
    private array $headers;

    private string $rawBody;

    /** @var array<string, mixed> */
    private array $body;

    private bool $invalidJson = false;
    private ?string $jsonErrorMessage = null;

    /** @var array<string, string> */
    private array $routeParams = [];

    /** @var array<string, mixed> */
    private array $attributes = [];

    /**
     * @param array<string, mixed> $query
     * @param array<string, string> $headers
     */
    public function __construct(
        string $method,
        string $path,
        array $query = [],
        array $headers = [],
        string $rawBody = ''
    ) {
        $this->method = strtoupper(trim($method));
        $this->path = self::normalizePath($path);
        $this->query = $query;
        $this->headers = self::normalizeHeaders($headers);
        $this->rawBody = $rawBody;
        $this->body = $this->parseJsonBody();
    }

    public static function fromGlobals(): self
    {
        $method = isset($_SERVER['REQUEST_METHOD']) ? (string) $_SERVER['REQUEST_METHOD'] : 'GET';
        $requestUri = isset($_SERVER['REQUEST_URI']) ? (string) $_SERVER['REQUEST_URI'] : '/';
        $scriptName = isset($_SERVER['SCRIPT_NAME']) ? (string) $_SERVER['SCRIPT_NAME'] : '';

        $rawPath = parse_url($requestUri, PHP_URL_PATH);
        $path = is_string($rawPath) ? rawurldecode($rawPath) : '/';
        $path = self::stripBasePath($path, $scriptName);

        $headers = self::readGlobalHeaders();
        $rawBody = file_get_contents('php://input');

        return new self(
            $method,
            $path,
            $_GET,
            $headers,
            is_string($rawBody) ? $rawBody : ''
        );
    }

    public function getMethod(): string
    {
        return $this->method;
    }

    public function getPath(): string
    {
        return $this->path;
    }

    /**
     * @return array<string, mixed>
     */
    public function getQueryParams(): array
    {
        return $this->query;
    }

    public function getQueryParam(string $key, mixed $default = null): mixed
    {
        return array_key_exists($key, $this->query) ? $this->query[$key] : $default;
    }

    /**
     * @return array<string, string>
     */
    public function getHeaders(): array
    {
        return $this->headers;
    }

    public function getHeader(string $name, ?string $default = null): ?string
    {
        $key = strtolower(trim($name));
        return array_key_exists($key, $this->headers) ? $this->headers[$key] : $default;
    }

    public function getRawBody(): string
    {
        return $this->rawBody;
    }

    /**
     * Returns the parsed JSON payload as an associative array.
     *
     * @return array<string, mixed>
     */
    public function getBody(): array
    {
        return $this->body;
    }

    public function input(string $key, mixed $default = null): mixed
    {
        return array_key_exists($key, $this->body) ? $this->body[$key] : $default;
    }

    public function hasInvalidJson(): bool
    {
        return $this->invalidJson;
    }

    public function getJsonErrorMessage(): ?string
    {
        return $this->jsonErrorMessage;
    }

    /**
     * @param array<string, string> $params
     */
    public function setRouteParams(array $params): void
    {
        $this->routeParams = $params;
    }

    /**
     * @return array<string, string>
     */
    public function getRouteParams(): array
    {
        return $this->routeParams;
    }

    public function getRouteParam(string $name, ?string $default = null): ?string
    {
        return array_key_exists($name, $this->routeParams) ? $this->routeParams[$name] : $default;
    }

    /**
     * Stores server-side request metadata (e.g. authenticated user from middleware).
     */
    public function setAttribute(string $key, mixed $value): void
    {
        $this->attributes[$key] = $value;
    }

    public function getAttribute(string $key, mixed $default = null): mixed
    {
        return array_key_exists($key, $this->attributes) ? $this->attributes[$key] : $default;
    }

    /**
     * Returns the authenticated user attached by AuthMiddleware, or null.
     *
     * @return array<string, mixed>|null
     */
    public function getUser(): ?array
    {
        $user = $this->getAttribute('user');
        return is_array($user) ? $user : null;
    }

    /**
     * Returns the authenticated tourist attached by TouristAuthMiddleware, or null.
     * Kept strictly separate from staff `getUser()`.
     *
     * @return array<string, mixed>|null
     */
    public function getTourist(): ?array
    {
        $tourist = $this->getAttribute('tourist');
        return is_array($tourist) ? $tourist : null;
    }

    public static function normalizePath(string $path): string
    {
        $trimmed = trim($path);
        if ($trimmed === '') {
            return '/';
        }

        $normalized = '/' . ltrim(str_replace('\\', '/', $trimmed), '/');
        $normalized = preg_replace('#/+#', '/', $normalized) ?? '/';

        if ($normalized !== '/') {
            $normalized = rtrim($normalized, '/');
        }

        return $normalized === '' ? '/' : $normalized;
    }

    private static function stripBasePath(string $path, string $scriptName): string
    {
        $scriptName = str_replace('\\', '/', $scriptName);
        if ($scriptName !== '' && str_starts_with($path, $scriptName)) {
            $stripped = substr($path, strlen($scriptName));
            return $stripped === '' ? '/' : $stripped;
        }

        $scriptDir = str_replace('\\', '/', dirname($scriptName));
        if ($scriptDir !== '' && $scriptDir !== '/' && $scriptDir !== '.') {
            $scriptDir = rtrim($scriptDir, '/');
            if ($path === $scriptDir || str_starts_with($path, $scriptDir . '/')) {
                $stripped = substr($path, strlen($scriptDir));
                return $stripped === '' ? '/' : $stripped;
            }
        }

        return $path;
    }

    /**
     * @return array<string, string>
     */
    private static function readGlobalHeaders(): array
    {
        $headers = [];

        if (function_exists('getallheaders')) {
            $rawHeaders = getallheaders();
            if (is_array($rawHeaders)) {
                foreach ($rawHeaders as $name => $value) {
                    $headers[(string) $name] = (string) $value;
                }
            }
        }

        foreach ($_SERVER as $key => $value) {
            if (!is_string($value)) {
                continue;
            }

            if (str_starts_with($key, 'HTTP_')) {
                $headerName = str_replace(' ', '-', ucwords(strtolower(str_replace('_', ' ', substr($key, 5)))));
                if (!isset($headers[$headerName])) {
                    $headers[$headerName] = $value;
                }
            } elseif (in_array($key, ['CONTENT_TYPE', 'CONTENT_LENGTH'], true)) {
                $headerName = str_replace(' ', '-', ucwords(strtolower(str_replace('_', ' ', $key))));
                if (!isset($headers[$headerName])) {
                    $headers[$headerName] = $value;
                }
            }
        }

        return $headers;
    }

    /**
     * @param array<string, string> $headers
     * @return array<string, string>
     */
    private static function normalizeHeaders(array $headers): array
    {
        $normalized = [];
        foreach ($headers as $name => $value) {
            $normalized[strtolower(trim((string) $name))] = trim((string) $value);
        }
        return $normalized;
    }

    /**
     * @return array<string, mixed>
     */
    private function parseJsonBody(): array
    {
        $trimmed = trim($this->rawBody);
        if ($trimmed === '') {
            return [];
        }

        $contentType = strtolower((string) ($this->getHeader('content-type') ?? ''));
        $expectsJson = str_contains($contentType, 'application/json') || str_contains($contentType, '+json');
        $looksLikeJson = str_starts_with($trimmed, '{') || str_starts_with($trimmed, '[');

        // Parse when declared as JSON or when no non-JSON form content type was sent.
        if (!$expectsJson && $contentType !== '' && !$looksLikeJson) {
            return [];
        }

        $decoded = json_decode($this->rawBody, true);
        if (json_last_error() !== JSON_ERROR_NONE) {
            $this->invalidJson = true;
            $this->jsonErrorMessage = json_last_error_msg();
            return [];
        }

        if ($decoded === null) {
            return [];
        }

        if (!is_array($decoded)) {
            $this->invalidJson = true;
            $this->jsonErrorMessage = 'JSON request body must be an object or array.';
            return [];
        }

        return $decoded;
    }
}
