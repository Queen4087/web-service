<?php

declare(strict_types=1);

namespace App\Middleware;

use App\Core\Request;
use App\Core\Response;
use App\Core\SessionManager;

/**
 * Session-backed Synchronizer Token CSRF Middleware (Milestone 25 Stage B).
 *
 * Enforces separate CSRF token namespaces for staff (`_csrf_token`) and
 * tourist (`_tourist_csrf_token`) sessions using constant-time `hash_equals()`.
 * Read-only methods (GET, HEAD, OPTIONS) do not require a token.
 */
final class CsrfMiddleware
{
    private const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];
    private const HEADER_NAME = 'X-CSRF-Token';

    private SessionManager $session;

    public function __construct(SessionManager $session)
    {
        $this->session = $session;
    }

    /**
     * @param callable(Request): Response $next
     */
    public function handle(Request $request, callable $next): Response
    {
        if (in_array($request->getMethod(), self::SAFE_METHODS, true)) {
            return $next($request);
        }

        $providedToken = $request->getHeader(self::HEADER_NAME);
        if (!$this->session->validateCsrfToken($providedToken)) {
            return Response::error(
                'Invalid or missing CSRF token. Please refresh and try again.',
                403,
                ['code' => 'csrf_mismatch']
            );
        }

        return $next($request);
    }

    /**
     * @param callable(Request): Response $handler
     * @return callable(Request): Response
     */
    public function protect(callable $handler): callable
    {
        return fn(Request $request): Response => $this->handle($request, $handler);
    }
}
