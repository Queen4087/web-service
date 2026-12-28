<?php

declare(strict_types=1);

use App\Controllers\AuthController;
use App\Controllers\HealthController;
use App\Core\Database;
use App\Core\Permissions;
use App\Core\Request;
use App\Core\Response;
use App\Core\Router;
use App\Core\SessionManager;
use App\Middleware\AuthMiddleware;
use App\Middleware\RoleMiddleware;
use App\Services\AuthService;

/**
 * Registers all version 1 REST API routes centrally.
 *
 * @param array<string, mixed> $config
 */
return static function (
    Router $router,
    array $config,
    Database $database,
    ?SessionManager $sessionManager = null
): void {
    $healthController = new HealthController(
        (string) ($config['version'] ?? '1.0.0'),
        $database
    );

    $session = $sessionManager ?? new SessionManager(
        is_array($config['session'] ?? null) ? $config['session'] : []
    );
    $authService = new AuthService($database, $session);
    $authController = new AuthController($authService);
    $authMiddleware = new AuthMiddleware($authService);

    $adminOnly = RoleMiddleware::allowRoles([Permissions::ROLE_ADMIN]);
    $managementOnly = RoleMiddleware::allowRoles([Permissions::ROLE_ADMIN, Permissions::ROLE_MANAGER]);
    $guideOnly = RoleMiddleware::allowRoles([Permissions::ROLE_TOUR_GUIDE]);

    $router->group('/api/v1', static function (Router $api) use (
        $healthController,
        $authController,
        $authMiddleware,
        $adminOnly,
        $managementOnly,
        $guideOnly
    ): void {
        // Public health check
        $api->get('/health', [$healthController, 'index']);

        // Authentication endpoints
        $api->post('/auth/login', [$authController, 'login']);
        $api->post('/auth/logout', [$authController, 'logout']);
        $api->get('/auth/me', $authMiddleware->protect([$authController, 'me']));
        $api->get('/auth/permissions', $authMiddleware->protect([$authController, 'permissions']));

        // Server-side RBAC verification endpoints (no business CRUD)
        $api->get(
            '/auth/access/admin',
            $authMiddleware->protect(
                $adminOnly->protect(
                    static fn(Request $req): Response => $authController->accessCheck($req, 'admin')
                )
            )
        );
        $api->get(
            '/auth/access/management',
            $authMiddleware->protect(
                $managementOnly->protect(
                    static fn(Request $req): Response => $authController->accessCheck($req, 'management')
                )
            )
        );
        $api->get(
            '/auth/access/guide',
            $authMiddleware->protect(
                $guideOnly->protect(
                    static fn(Request $req): Response => $authController->accessCheck($req, 'guide')
                )
            )
        );
    });
};
