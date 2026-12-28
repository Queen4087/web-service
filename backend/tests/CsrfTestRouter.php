<?php

declare(strict_types=1);

use App\Core\Request;
use App\Core\Response;
use App\Core\Router;
use App\Core\SessionManager;

/**
 * Test-only Router wrapper that fetches and attaches REAL session CSRF tokens
 * to mutating requests before delegating to the real Router + CsrfMiddleware.
 *
 * Production CSRF protection is NEVER disabled or bypassed in tests.
 */
final class CsrfTestRouter
{
    private Router $router;
    private SessionManager $staffSession;
    private ?SessionManager $touristSession;

    public function __construct(Router $router, SessionManager $staffSession, ?SessionManager $touristSession = null)
    {
        $this->router = $router;
        $this->staffSession = $staffSession;
        $this->touristSession = $touristSession;
    }

    public function dispatch(Request $request): Response
    {
        $method = $request->getMethod();
        $isMutation = !in_array($method, ['GET', 'HEAD', 'OPTIONS'], true);

        if ($isMutation && $request->getHeader('X-CSRF-Token') === null) {
            $isTouristRoute = str_starts_with($request->getPath(), '/api/v1/tourist/');
            $token = ($isTouristRoute && $this->touristSession !== null)
                ? $this->touristSession->getCsrfToken()
                : $this->staffSession->getCsrfToken();

            $headers = $request->getHeaders();
            $headers['x-csrf-token'] = $token;
            $proxied = new Request(
                $method,
                $request->getPath(),
                $request->getQueryParams(),
                $headers,
                $request->getRawBody()
            );
            return $this->router->dispatch($proxied);
        }

        return $this->router->dispatch($request);
    }

    public function raw(): Router
    {
        return $this->router;
    }
}
