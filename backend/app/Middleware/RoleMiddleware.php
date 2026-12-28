<?php

declare(strict_types=1);

namespace App\Middleware;

use App\Core\Permissions;
use App\Core\Request;
use App\Core\Response;

/**
 * Reusable server-side RBAC authorization middleware.
 * Evaluates ONLY the authenticated user role attached by AuthMiddleware
 * (never reads roles from request body, headers, or query parameters).
 */
final class RoleMiddleware
{
    /** @var array<int, string> */
    private array $allowedRoles;

    private ?string $requiredPermission;

    /**
     * @param array<int, string> $allowedRoles
     */
    private function __construct(array $allowedRoles = [], ?string $requiredPermission = null)
    {
        $this->allowedRoles = array_values($allowedRoles);
        $this->requiredPermission = $requiredPermission;
    }

    /**
     * @param array<int, string> $allowedRoles
     */
    public static function allowRoles(array $allowedRoles): self
    {
        return new self($allowedRoles, null);
    }

    public static function requirePermission(string $permission): self
    {
        return new self([], trim($permission));
    }

    /**
     * @param callable(Request): Response $next
     */
    public function handle(Request $request, callable $next): Response
    {
        $user = $request->getUser();
        if (!is_array($user)) {
            return Response::error('Authentication required.', 401);
        }

        $role = isset($user['role']) && is_string($user['role']) ? $user['role'] : '';
        if (!Permissions::isValidRole($role)) {
            return Response::error('Forbidden: invalid or unrecognized user role.', 403);
        }

        if ($this->allowedRoles !== [] && !Permissions::hasRole($role, $this->allowedRoles)) {
            return Response::error('Forbidden: you do not have permission to access this resource.', 403);
        }

        if ($this->requiredPermission !== null && !Permissions::hasPermission($role, $this->requiredPermission)) {
            return Response::error('Forbidden: insufficient permissions for this action.', 403);
        }

        return $next($request);
    }

    /**
     * Helper to wrap a route handler cleanly with authorization enforcement.
     *
     * @param callable(Request): Response $handler
     * @return callable(Request): Response
     */
    public function protect(callable $handler): callable
    {
        return fn(Request $request): Response => $this->handle($request, $handler);
    }
}
