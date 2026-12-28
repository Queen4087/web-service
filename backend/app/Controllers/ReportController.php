<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Permissions;
use App\Core\Request;
use App\Core\Response;
use App\Services\ReportService;
use DateTimeImmutable;

/**
 * Read-Only Reporting & Analytics REST API Controller (Milestone 23).
 * Uses existing server-side RBAC permissions (no invented permission names).
 */
final class ReportController
{
    private const DEFAULT_PAGE = 1;
    private const DEFAULT_PER_PAGE = 20;
    private const MAX_PER_PAGE = 100;
    private const VALID_BOOKING_STATUSES = ['Pending', 'Confirmed', 'Completed', 'Cancelled'];

    private ReportService $service;

    public function __construct(ReportService $service)
    {
        $this->service = $service;
    }

    /**
     * GET /api/v1/reports/dashboard
     */
    public function dashboard(Request $request): Response
    {
        $user = $request->getUser();
        if (!is_array($user)) {
            return Response::error('Authentication required.', 401);
        }

        $range = $this->resolveDateRange($request);
        if (isset($range['error'])) {
            return Response::error($range['error'], 422);
        }

        $role = (string) ($user['role'] ?? '');
        $includeFinancials = Permissions::hasPermission($role, 'view_financials');
        $isGuideScoped = !Permissions::hasPermission($role, 'manage_bookings');
        $guideId = isset($user['guide_id']) && is_string($user['guide_id']) ? $user['guide_id'] : null;

        $data = $this->service->getDashboardOverview(
            $includeFinancials,
            $isGuideScoped,
            $guideId,
            $range['from'],
            $range['to'],
            $range['is_default']
        );

        return Response::success('Dashboard overview retrieved successfully.', $data);
    }

    /**
     * GET /api/v1/reports/financial (requires view_financials)
     */
    public function financial(Request $request): Response
    {
        $range = $this->resolveDateRange($request);
        if (isset($range['error'])) {
            return Response::error($range['error'], 422);
        }

        $data = $this->service->getFinancialReport($range['from'], $range['to'], $range['is_default']);
        return Response::success('Financial report retrieved successfully.', $data);
    }

    /**
     * GET /api/v1/reports/bookings (requires manage_bookings)
     */
    public function bookings(Request $request): Response
    {
        $range = $this->resolveDateRange($request);
        if (isset($range['error'])) {
            return Response::error($range['error'], 422);
        }

        $packageId = trim((string) ($request->getQueryParam('package_id', '') ?? ''));
        $status = trim((string) ($request->getQueryParam('status', '') ?? ''));
        $pageParam = $request->getQueryParam('page');
        $perPageParam = $request->getQueryParam('per_page');

        if ($status !== '' && !in_array($status, self::VALID_BOOKING_STATUSES, true)) {
            return Response::error('Invalid status filter. Allowed: Pending, Confirmed, Completed, Cancelled.', 422);
        }

        $page = self::DEFAULT_PAGE;
        if ($pageParam !== null && $pageParam !== '') {
            if (!$this->isPositiveInt($pageParam)) {
                return Response::error('The page parameter must be a positive integer.', 422);
            }
            $page = (int) $pageParam;
        }

        $perPage = self::DEFAULT_PER_PAGE;
        if ($perPageParam !== null && $perPageParam !== '') {
            if (!$this->isPositiveInt($perPageParam)) {
                return Response::error('The per_page parameter must be a positive integer.', 422);
            }
            $perPage = min(self::MAX_PER_PAGE, (int) $perPageParam);
        }

        $data = $this->service->getBookingsReport(
            $range['from'],
            $range['to'],
            $range['is_default'],
            $packageId,
            $status,
            $page,
            $perPage
        );
        return Response::success('Booking report retrieved successfully.', $data);
    }

    /**
     * GET /api/v1/reports/packages (requires manage_packages)
     */
    public function packages(Request $request): Response
    {
        $user = $request->getUser();
        if (!is_array($user)) {
            return Response::error('Authentication required.', 401);
        }

        $range = $this->resolveDateRange($request);
        if (isset($range['error'])) {
            return Response::error($range['error'], 422);
        }

        $includeFinancials = Permissions::hasPermission((string) ($user['role'] ?? ''), 'view_financials');
        $data = $this->service->getPackagesReport($includeFinancials, $range['from'], $range['to'], $range['is_default']);
        return Response::success('Package performance report retrieved successfully.', $data);
    }

    /**
     * GET /api/v1/reports/occupancy (Admin/Manager all; Tour Guide own only)
     */
    public function occupancy(Request $request): Response
    {
        $user = $request->getUser();
        if (!is_array($user)) {
            return Response::error('Authentication required.', 401);
        }

        $role = (string) ($user['role'] ?? '');
        $canManageAll = Permissions::hasPermission($role, 'manage_schedules');
        $canViewOwn = Permissions::hasPermission($role, 'view_assigned_schedules');
        if (!$canManageAll && !$canViewOwn) {
            return Response::error('Forbidden: insufficient permissions for this action.', 403);
        }

        $range = $this->resolveDateRange($request);
        if (isset($range['error'])) {
            return Response::error($range['error'], 422);
        }

        $guideId = isset($user['guide_id']) && is_string($user['guide_id']) ? $user['guide_id'] : null;
        $data = $this->service->getOccupancyReport(!$canManageAll, $guideId, $range['from'], $range['to'], $range['is_default']);
        return Response::success('Occupancy report retrieved successfully.', $data);
    }

    /**
     * GET /api/v1/reports/guides (Admin/Manager all; Tour Guide own only)
     */
    public function guides(Request $request): Response
    {
        $user = $request->getUser();
        if (!is_array($user)) {
            return Response::error('Authentication required.', 401);
        }

        $role = (string) ($user['role'] ?? '');
        $canManageAll = Permissions::hasPermission($role, 'manage_guides');
        $canViewOwn = Permissions::hasPermission($role, 'view_assigned_schedules');
        if (!$canManageAll && !$canViewOwn) {
            return Response::error('Forbidden: insufficient permissions for this action.', 403);
        }

        $range = $this->resolveDateRange($request);
        if (isset($range['error'])) {
            return Response::error($range['error'], 422);
        }

        $guideId = isset($user['guide_id']) && is_string($user['guide_id']) ? $user['guide_id'] : null;
        $data = $this->service->getGuidesReport(!$canManageAll, $guideId, $range['from'], $range['to'], $range['is_default']);
        return Response::success('Guide performance report retrieved successfully.', $data);
    }

    /**
     * Default period: current calendar year (YYYY-01-01 to YYYY-12-31).
     *
     * @return array{from?: string, to?: string, is_default?: bool, error?: string}
     */
    private function resolveDateRange(Request $request): array
    {
        $year = date('Y');
        $rawFrom = trim((string) ($request->getQueryParam('from', '') ?? ''));
        $rawTo = trim((string) ($request->getQueryParam('to', '') ?? ''));
        $isDefault = $rawFrom === '' && $rawTo === '';

        $from = $rawFrom !== '' ? $rawFrom : "{$year}-01-01";
        $to = $rawTo !== '' ? $rawTo : "{$year}-12-31";

        if (!$this->isValidIsoDate($from)) {
            return ['error' => 'The from date parameter must be a valid YYYY-MM-DD date.'];
        }
        if (!$this->isValidIsoDate($to)) {
            return ['error' => 'The to date parameter must be a valid YYYY-MM-DD date.'];
        }
        if ($from > $to) {
            return ['error' => 'The from date cannot be later than the to date.'];
        }

        return [
            'from' => $from,
            'to' => $to,
            'is_default' => $isDefault,
        ];
    }

    private function isValidIsoDate(string $date): bool
    {
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) !== 1) {
            return false;
        }
        $dt = DateTimeImmutable::createFromFormat('Y-m-d', $date);
        return $dt !== false && $dt->format('Y-m-d') === $date;
    }

    private function isPositiveInt(mixed $value): bool
    {
        if (is_int($value)) {
            return $value >= 1;
        }
        return is_string($value) && preg_match('/^\d+$/', trim($value)) === 1 && (int) trim($value) >= 1;
    }
}
