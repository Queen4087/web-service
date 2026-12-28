<?php

declare(strict_types=1);

namespace App\Middleware;

use App\Core\Request;
use App\Core\Response;
use App\Services\TouristAuthService;

/**
 * Reusable server-side authentication middleware for tourist endpoints.
 * Strictly isolated from staff `AuthMiddleware`: checks `G5_TOURIST_SESSID`
 * against the `tourists` table (Active status + `session_version`).
 */
final class TouristAuthMiddleware
{
    private TouristAuthService $touristAuthService;

    public function __construct(TouristAuthService $touristAuthService)
    {
        $this->touristAuthService = $touristAuthService;
    }

    /**
     * @param callable(Request): Response $next
     */
    public function handle(Request $request, callable $next): Response
    {
        // Never trust client-supplied tourist IDs, roles, or headers.
        $tourist = $this->touristAuthService->getAuthenticatedTourist();

        if ($tourist === null) {
            if ($this->touristAuthService->wasLastLookupRevoked()) {
                $message = 'Session has been revoked because your password was changed. Please sign in again.';
            } elseif ($this->touristAuthService->wasLastLookupExpired()) {
                $message = 'Session has expired. Please sign in again.';
            } else {
                $message = 'Tourist authentication required.';
            }

            return Response::error($message, 401);
        }

        $request->setAttribute('tourist', $tourist);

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
