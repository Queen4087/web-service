<?php

declare(strict_types=1);

namespace App\Middleware;

use App\Core\Request;
use App\Core\Response;
use App\Services\AuthService;

/**
 * Reusable server-side authentication middleware.
 * Rejects unauthenticated or expired sessions with HTTP 401 and attaches the
 * authoritative user record to the Request instance.
 */
final class AuthMiddleware
{
    private AuthService $authService;

    public function __construct(AuthService $authService)
    {
        $this->authService = $authService;
    }

    /**
     * @param callable(Request): Response $next
     */
    public function handle(Request $request, callable $next): Response
    {
        // Never trust client-submitted user IDs or roles from headers, query, or body.
        $user = $this->authService->getAuthenticatedUser();

        if ($user === null) {
            if ($this->authService->wasLastLookupRevoked()) {
                $message = 'Session has been revoked due to a security update. Please sign in again.';
            } elseif ($this->authService->wasLastLookupExpired()) {
                $message = 'Session has expired. Please sign in again.';
            } else {
                $message = 'Authentication required.';
            }

            return Response::error($message, 401);
        }

        $request->setAttribute('user', $user);

        return $next($request);
    }

    /**
     * Helper to wrap a route handler cleanly with authentication enforcement.
     *
     * @param callable(Request): Response $handler
     * @return callable(Request): Response
     */
    public function protect(callable $handler): callable
    {
        return fn(Request $request): Response => $this->handle($request, $handler);
    }
}
