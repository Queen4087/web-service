<?php

declare(strict_types=1);

namespace App\Core;

/**
 * Centralized server-side Role-Based Access Control (RBAC) matrix.
 * Mirrors the exact role names and permission definitions used by the
 * frontend prototype (`assets/js/auth.js`) and the MySQL `users.role` ENUM.
 */
final class Permissions
{
    public const ROLE_ADMIN = 'Admin';
    public const ROLE_MANAGER = 'Manager';
    public const ROLE_TOUR_GUIDE = 'Tour Guide';

    /** @var array<int, string> */
    public const VALID_ROLES = [
        self::ROLE_ADMIN,
        self::ROLE_MANAGER,
        self::ROLE_TOUR_GUIDE,
    ];

    /** @var array<string, array{label: string, default_view: string, views: array<int, string>, actions: array<int, string>}> */
    private const MATRIX = [
        self::ROLE_ADMIN => [
            'label' => 'Administrator',
            'default_view' => 'dashboard',
            'views' => [
                'dashboard',
                'destinations',
                'packages',
                'guides',
                'schedules',
                'bookings',
                'participants',
                'reports',
                'users',
                'settings',
            ],
            'actions' => [
                'manage_users',
                'manage_destinations',
                'manage_packages',
                'manage_guides',
                'manage_schedules',
                'manage_bookings',
                'view_financials',
            ],
        ],
        self::ROLE_MANAGER => [
            'label' => 'Tour Manager',
            'default_view' => 'dashboard',
            'views' => [
                'dashboard',
                'destinations',
                'packages',
                'guides',
                'schedules',
                'bookings',
                'participants',
                'reports',
                'settings',
            ],
            'actions' => [
                'manage_destinations',
                'manage_packages',
                'manage_guides',
                'manage_schedules',
                'manage_bookings',
                'view_financials',
            ],
        ],
        self::ROLE_TOUR_GUIDE => [
            'label' => 'Tour Guide',
            'default_view' => 'guide-dashboard',
            'views' => [
                'guide-dashboard',
                'guide-packages',
                'guide-tasks',
                'settings',
            ],
            'actions' => [
                'view_assigned_schedules',
                'update_own_tour_status',
            ],
        ],
    ];

    public static function isValidRole(string $role): bool
    {
        return array_key_exists($role, self::MATRIX);
    }

    /**
     * @return array{label: string, default_view: string, views: array<int, string>, actions: array<int, string>}|null
     */
    public static function getRoleConfig(string $role): ?array
    {
        return self::MATRIX[$role] ?? null;
    }

    /**
     * @return array<int, string>
     */
    public static function getActionsForRole(string $role): array
    {
        return self::MATRIX[$role]['actions'] ?? [];
    }

    /**
     * @return array<int, string>
     */
    public static function getViewsForRole(string $role): array
    {
        return self::MATRIX[$role]['views'] ?? [];
    }

    /**
     * Strict role check — unknown or invalid roles always return false.
     *
     * @param array<int, string> $allowedRoles
     */
    public static function hasRole(string $userRole, array $allowedRoles): bool
    {
        if (!self::isValidRole($userRole)) {
            return false;
        }

        return in_array($userRole, $allowedRoles, true);
    }

    /**
     * Strict action permission check — unknown roles or actions always return false.
     */
    public static function hasPermission(string $userRole, string $permission): bool
    {
        if (!self::isValidRole($userRole)) {
            return false;
        }

        return in_array($permission, self::MATRIX[$userRole]['actions'], true);
    }

    /**
     * @return array<string, array{label: string, default_view: string, views: array<int, string>, actions: array<int, string>}>
     */
    public static function all(): array
    {
        return self::MATRIX;
    }
}
