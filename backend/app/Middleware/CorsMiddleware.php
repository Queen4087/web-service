<?php

declare(strict_types=1);

namespace App\Middleware;

use App\Core\Request;
use App\Core\Response;

final class CorsMiddleware
{
    /** @var array<int, string> */
    private array $allowedOrigins;

    private bool $allowCredentials;

    /** @var array<int, string> */
    private array $allowedMethods;

    /** @var array<int, string> */
    private array $allowedHeaders;

    private int $maxAge;

    /**
     * @param array<string, mixed> $corsConfig
     */
    public function __construct(array $corsConfig = [])
    {
        $configuredOrigins = isset($corsConfig['allowed_origins']) && is_array($corsConfig['allowed_origins'])
            ? $corsConfig['allowed_origins']
            : [];

        // Wildcard origins are explicitly ignored to avoid unsafe credentialed CORS.
        $this->allowedOrigins = array_values(array_filter(array_map(
            static fn(mixed $origin): string => strtolower(rtrim(trim((string) $origin), '/')),
            $configuredOrigins
        ), static fn(string $origin): bool => $origin !== '' && $origin !== '*'));

        $this->allowCredentials = (bool) ($corsConfig['allow_credentials'] ?? false);
        $this->allowedMethods = isset($corsConfig['allowed_methods']) && is_array($corsConfig['allowed_methods'])
            ? array_values(array_map('strval', $corsConfig['allowed_methods']))
            : ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];
        $this->allowedHeaders = isset($corsConfig['allowed_headers']) && is_array($corsConfig['allowed_headers'])
            ? array_values(array_map('strval', $corsConfig['allowed_headers']))
            : ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept'];
        $this->maxAge = (int) ($corsConfig['max_age'] ?? 86400);
    }

    /**
     * Handles CORS preflight and attaches safe CORS headers for explicitly allowed origins.
     *
     * @param callable(Request): Response $next
     */
    public function handle(Request $request, callable $next): Response
    {
        $origin = $request->getHeader('origin');
        $normalizedOrigin = $origin !== null ? strtolower(rtrim($origin, '/')) : null;
        $isAllowedOrigin = $normalizedOrigin !== null && in_array($normalizedOrigin, $this->allowedOrigins, true);

        if ($request->getMethod() === 'OPTIONS') {
            if ($normalizedOrigin !== null && !$isAllowedOrigin) {
                return Response::error('CORS origin is not allowed', 403, null, ['Vary' => 'Origin']);
            }

            $headers = $this->buildCorsHeaders($origin, $isAllowedOrigin);
            return Response::noContent($headers);
        }

        $response = $next($request);

        if ($normalizedOrigin !== null && $isAllowedOrigin) {
            return $response->withHeaders($this->buildCorsHeaders($origin, true));
        }

        if ($normalizedOrigin !== null) {
            return $response->withHeader('Vary', 'Origin');
        }

        return $response;
    }

    /**
     * @return array<string, string>
     */
    private function buildCorsHeaders(?string $origin, bool $isAllowedOrigin): array
    {
        $headers = [
            'Vary' => 'Origin',
            'Access-Control-Allow-Methods' => implode(', ', $this->allowedMethods),
            'Access-Control-Allow-Headers' => implode(', ', $this->allowedHeaders),
            'Access-Control-Max-Age' => (string) $this->maxAge,
        ];

        if ($origin !== null && $isAllowedOrigin) {
            $headers['Access-Control-Allow-Origin'] = $origin;
            if ($this->allowCredentials) {
                $headers['Access-Control-Allow-Credentials'] = 'true';
            }
        }

        return $headers;
    }
}
