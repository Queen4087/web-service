<?php

declare(strict_types=1);

use App\Controllers\AuthController;
use App\Controllers\BookingController;
use App\Controllers\DestinationController;
use App\Controllers\HealthController;
use App\Controllers\PaymentController;
use App\Controllers\PublicCatalogController;
use App\Controllers\ReportController;
use App\Controllers\TourGuideController;
use App\Controllers\TouristAuthController;
use App\Controllers\TouristBookingController;
use App\Controllers\TourPackageController;
use App\Controllers\TourScheduleController;
use App\Controllers\UserController;
use App\Core\Database;
use App\Core\Permissions;
use App\Core\Request;
use App\Core\Response;
use App\Core\Router;
use App\Core\SessionManager;
use App\Middleware\AuthMiddleware;
use App\Middleware\CsrfMiddleware;
use App\Middleware\RoleMiddleware;
use App\Middleware\TouristAuthMiddleware;
use App\Services\AuthService;
use App\Services\RateLimiter;
use App\Services\ReportService;
use App\Services\TouristAuthService;

/**
 * Registers all version 1 REST API routes centrally.
 *
 * @param array<string, mixed> $config
 */
return static function (
    Router $router,
    array $config,
    Database $database,
    ?SessionManager $sessionManager = null,
    ?SessionManager $touristSessionManager = null
): void {
    $healthController = new HealthController(
        (string) ($config['version'] ?? '1.0.0'),
        $database
    );

    $session = $sessionManager ?? new SessionManager(
        is_array($config['session'] ?? null) ? $config['session'] : []
    );
    $touristSession = $touristSessionManager ?? new SessionManager(
        is_array($config['tourist_session'] ?? null)
            ? $config['tourist_session']
            : ['name' => 'G5_TOURIST_SESSID', 'meta_key' => '_tourist_meta', 'csrf_key' => '_tourist_csrf_token']
    );

    $rateLimiter = new RateLimiter(
        $database,
        is_array($config['rate_limit'] ?? null) ? $config['rate_limit'] : [],
        is_array($config['trusted_proxies'] ?? null) ? $config['trusted_proxies'] : []
    );
    $staffCsrf = new CsrfMiddleware($session);
    $touristCsrf = new CsrfMiddleware($touristSession);

    $authService = new AuthService($database, $session, $rateLimiter);
    $touristAuthService = new TouristAuthService($database, $touristSession, null, $rateLimiter);
    $authController = new AuthController($authService);
    $touristAuthController = new TouristAuthController($touristAuthService);
    $paymentContacts = is_array($config['payment_contacts'] ?? null) ? $config['payment_contacts'] : [];
    $touristBookingController = new TouristBookingController($database, null, $paymentContacts);
    $publicCatalogController = new PublicCatalogController($database);
    $reportService = new ReportService($database);
    $reportController = new ReportController($reportService);
    $destinationController = new DestinationController($database);
    $packageController = new TourPackageController($database);
    $guideController = new TourGuideController($database);
    $scheduleController = new TourScheduleController($database);
    $bookingController = new BookingController($database);
    $paymentController = new PaymentController($database);
    $userController = new UserController($database);
    $authMiddleware = new AuthMiddleware($authService);
    $touristAuthMiddleware = new TouristAuthMiddleware($touristAuthService);

    $adminOnly = RoleMiddleware::allowRoles([Permissions::ROLE_ADMIN]);
    $managementOnly = RoleMiddleware::allowRoles([Permissions::ROLE_ADMIN, Permissions::ROLE_MANAGER]);
    $guideOnly = RoleMiddleware::allowRoles([Permissions::ROLE_TOUR_GUIDE]);
    $manageDestinations = RoleMiddleware::requirePermission('manage_destinations');
    $managePackages = RoleMiddleware::requirePermission('manage_packages');
    $manageGuides = RoleMiddleware::requirePermission('manage_guides');
    $manageSchedules = RoleMiddleware::requirePermission('manage_schedules');
    $manageBookings = RoleMiddleware::requirePermission('manage_bookings');
    $viewFinancials = RoleMiddleware::requirePermission('view_financials');
    $manageUsers = RoleMiddleware::requirePermission('manage_users');

    $router->group('/api/v1', static function (Router $api) use (
        $healthController,
        $authController,
        $touristAuthController,
        $touristBookingController,
        $publicCatalogController,
        $reportController,
        $destinationController,
        $packageController,
        $guideController,
        $scheduleController,
        $bookingController,
        $paymentController,
        $userController,
        $authMiddleware,
        $touristAuthMiddleware,
        $staffCsrf,
        $touristCsrf,
        $adminOnly,
        $managementOnly,
        $guideOnly,
        $manageDestinations,
        $managePackages,
        $manageGuides,
        $manageSchedules,
        $manageBookings,
        $viewFinancials,
        $manageUsers
    ): void {
        // Public health check
        $api->get('/health', [$healthController, 'index']);

        // Public read-only catalog endpoints (Milestone 22B — no auth required, zero sensitive data)
        $api->get('/public/destinations', [$publicCatalogController, 'destinations']);
        $api->get('/public/packages', [$publicCatalogController, 'packages']);
        $api->get('/public/packages/{id}', [$publicCatalogController, 'showPackage']);
        $api->get('/public/schedules', [$publicCatalogController, 'schedules']);

        // Authentication endpoints (staff CSRF synchronizer token required on all mutations)
        $api->get('/auth/csrf', [$authController, 'csrf']);
        $api->post('/auth/login', $staffCsrf->protect([$authController, 'login']));
        $api->post('/auth/logout', $staffCsrf->protect([$authController, 'logout']));
        $api->post('/auth/change-password', $staffCsrf->protect($authMiddleware->protect([$authController, 'changePassword'])));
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

        // Destinations Management CRUD (Admin & Manager via manage_destinations permission)
        $api->get('/destinations', $authMiddleware->protect($manageDestinations->protect([$destinationController, 'index'])));
        $api->post('/destinations/upload-image', $staffCsrf->protect($authMiddleware->protect($manageDestinations->protect([$destinationController, 'uploadImage']))));
        $api->get('/destinations/{id}', $authMiddleware->protect($manageDestinations->protect([$destinationController, 'show'])));
        $api->post('/destinations', $staffCsrf->protect($authMiddleware->protect($manageDestinations->protect([$destinationController, 'store']))));
        $api->put('/destinations/{id}', $staffCsrf->protect($authMiddleware->protect($manageDestinations->protect([$destinationController, 'update']))));
        $api->delete('/destinations/{id}', $staffCsrf->protect($authMiddleware->protect($manageDestinations->protect([$destinationController, 'destroy']))));

        // Tour Packages Management CRUD (Admin & Manager via manage_packages permission)
        $api->get('/packages', $authMiddleware->protect($managePackages->protect([$packageController, 'index'])));
        $api->get('/packages/{id}', $authMiddleware->protect($managePackages->protect([$packageController, 'show'])));
        $api->post('/packages', $staffCsrf->protect($authMiddleware->protect($managePackages->protect([$packageController, 'store']))));
        $api->put('/packages/{id}', $staffCsrf->protect($authMiddleware->protect($managePackages->protect([$packageController, 'update']))));
        $api->delete('/packages/{id}', $staffCsrf->protect($authMiddleware->protect($managePackages->protect([$packageController, 'destroy']))));

        // Tour Guides Management CRUD (Admin & Manager via manage_guides permission)
        $api->get('/guides', $authMiddleware->protect($manageGuides->protect([$guideController, 'index'])));
        $api->get('/guides/{id}', $authMiddleware->protect($manageGuides->protect([$guideController, 'show'])));
        $api->post('/guides', $staffCsrf->protect($authMiddleware->protect($manageGuides->protect([$guideController, 'store']))));
        $api->put('/guides/{id}', $staffCsrf->protect($authMiddleware->protect($manageGuides->protect([$guideController, 'update']))));
        $api->delete('/guides/{id}', $staffCsrf->protect($authMiddleware->protect($manageGuides->protect([$guideController, 'destroy']))));

        // Tour Scheduling CRUD (Admin & Manager full; Tour Guide read-only own schedules)
        $api->get('/schedules', $authMiddleware->protect([$scheduleController, 'index']));
        $api->get('/schedules/{id}', $authMiddleware->protect([$scheduleController, 'show']));
        $api->get('/guide/packages', $authMiddleware->protect($guideOnly->protect([$scheduleController, 'assignedPackages'])));
        $api->post('/schedules', $staffCsrf->protect($authMiddleware->protect($manageSchedules->protect([$scheduleController, 'store']))));
        $api->put('/schedules/{id}', $staffCsrf->protect($authMiddleware->protect($manageSchedules->protect([$scheduleController, 'update']))));
        $api->delete('/schedules/{id}', $staffCsrf->protect($authMiddleware->protect($manageSchedules->protect([$scheduleController, 'destroy']))));

        // Bookings Management CRUD (Admin & Manager via manage_bookings permission)
        $api->get('/bookings', $authMiddleware->protect($manageBookings->protect([$bookingController, 'index'])));
        $api->get('/bookings/{id}', $authMiddleware->protect($manageBookings->protect([$bookingController, 'show'])));
        $api->post('/bookings', $staffCsrf->protect($authMiddleware->protect($manageBookings->protect([$bookingController, 'store']))));
        $api->put('/bookings/{id}', $staffCsrf->protect($authMiddleware->protect($manageBookings->protect([$bookingController, 'update']))));
        $api->delete('/bookings/{id}', $staffCsrf->protect($authMiddleware->protect($manageBookings->protect([$bookingController, 'destroy']))));

        // Payments Ledger CRUD (Admin & Manager via view_financials permission; immutable ledger)
        $api->get('/payments', $authMiddleware->protect($viewFinancials->protect([$paymentController, 'index'])));
        $api->get('/payments/{id}', $authMiddleware->protect($viewFinancials->protect([$paymentController, 'show'])));
        $api->post('/payments', $staffCsrf->protect($authMiddleware->protect($viewFinancials->protect([$paymentController, 'store']))));
        $api->put('/payments/{id}', $staffCsrf->protect($authMiddleware->protect($viewFinancials->protect([$paymentController, 'update']))));
        $api->delete('/payments/{id}', $staffCsrf->protect($authMiddleware->protect($viewFinancials->protect([$paymentController, 'destroy']))));

        // Users & Staff Account Management CRUD (Admin ONLY via manage_users permission)
        $api->get('/users', $authMiddleware->protect($manageUsers->protect([$userController, 'index'])));
        $api->get('/users/{id}', $authMiddleware->protect($manageUsers->protect([$userController, 'show'])));
        $api->post('/users', $staffCsrf->protect($authMiddleware->protect($manageUsers->protect([$userController, 'store']))));
        $api->put('/users/{id}', $staffCsrf->protect($authMiddleware->protect($manageUsers->protect([$userController, 'update']))));
        $api->delete('/users/{id}', $staffCsrf->protect($authMiddleware->protect($manageUsers->protect([$userController, 'destroy']))));

        // Read-Only Reports & Analytics API (Milestone 23 — reuses existing RBAC permissions)
        $api->get('/reports/dashboard', $authMiddleware->protect([$reportController, 'dashboard']));
        $api->get('/reports/financial', $authMiddleware->protect($viewFinancials->protect([$reportController, 'financial'])));
        $api->get('/reports/bookings', $authMiddleware->protect($manageBookings->protect([$reportController, 'bookings'])));
        $api->get('/reports/packages', $authMiddleware->protect($managePackages->protect([$reportController, 'packages'])));
        $api->get('/reports/occupancy', $authMiddleware->protect([$reportController, 'occupancy']));
        $api->get('/reports/guides', $authMiddleware->protect([$reportController, 'guides']));

        // Dedicated Tourist Authentication & Profile API (isolated from staff auth + tourist CSRF token)
        $api->get('/tourist/auth/csrf', [$touristAuthController, 'csrf']);
        $api->post('/tourist/auth/register', $touristCsrf->protect([$touristAuthController, 'register']));
        $api->post('/tourist/auth/login', $touristCsrf->protect([$touristAuthController, 'login']));
        $api->post('/tourist/auth/logout', $touristCsrf->protect([$touristAuthController, 'logout']));
        $api->get('/tourist/auth/me', $touristAuthMiddleware->protect([$touristAuthController, 'me']));
        $api->put('/tourist/auth/me', $touristCsrf->protect($touristAuthMiddleware->protect([$touristAuthController, 'updateMe'])));
        $api->post('/tourist/auth/change-password', $touristCsrf->protect($touristAuthMiddleware->protect([$touristAuthController, 'changePassword'])));

        // Dedicated Tourist Self-Service Booking API (isolated via TouristAuthMiddleware + tourist CSRF)
        $api->get('/tourist/bookings', $touristAuthMiddleware->protect([$touristBookingController, 'index']));
        $api->post('/tourist/bookings', $touristCsrf->protect($touristAuthMiddleware->protect([$touristBookingController, 'store'])));
        $api->get('/tourist/bookings/{id}', $touristAuthMiddleware->protect([$touristBookingController, 'show']));
        $api->get('/tourist/bookings/{id}/ticket', $touristAuthMiddleware->protect([$touristBookingController, 'ticket']));
        $api->post('/tourist/bookings/{id}/cancel', $touristCsrf->protect($touristAuthMiddleware->protect([$touristBookingController, 'cancel'])));
    });
};
