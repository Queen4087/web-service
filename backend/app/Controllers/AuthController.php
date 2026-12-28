<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Permissions;
use App\Core\Request;
use App\Core\Response;
use App\Core\Validator;
use App\Services\AuthService;

final class AuthController
{
    private AuthService $authService;
    private Validator $validator;

    public function __construct(AuthService $authService, ?Validator $validator = null)
    {
        $this->authService = $authService;
        $this->validator = $validator ?? new Validator();
    }

    /**
     * POST /api/v1/auth/login
     * Authenticates using email and password only (ignores any client-supplied role/id).
     */
    public function login(Request $request): Response
    {
        $input = [
            'email' => $request->input('email'),
            'password' => $request->input('password'),
        ];

        $isValid = $this->validator->validate($input, [
            'email' => 'required|string|email|maxLength:191',
            'password' => 'required|string|maxLength:255',
        ]);

        if (!$isValid) {
            return Response::error(
                'Validation failed.',
                422,
                ['errors' => $this->validator->errors()]
            );
        }

        $result = $this->authService->login(
            (string) $input['email'],
            (string) $input['password']
        );

        if (!$result['ok']) {
            return Response::error($result['message'], $result['status']);
        }

        return Response::success(
            $result['message'],
            [
                'user' => $result['user'],
                'session' => $result['session'],
            ]
        );
    }

    /**
     * POST /api/v1/auth/logout
     * Destroys the server-side PHP session and clears the session cookie.
     */
    public function logout(Request $request): Response
    {
        $this->authService->logout();

        return Response::success('Logout successful.', [
            'logged_out' => true,
        ]);
    }

    /**
     * GET /api/v1/auth/me
     * Protected by AuthMiddleware; returns the sanitized server-verified user DTO.
     */
    public function me(Request $request): Response
    {
        $user = $request->getUser();
        if (!is_array($user)) {
            return Response::error('Authentication required.', 401);
        }

        $meta = $this->authService->getSessionManager()->getMeta();

        return Response::success('Authenticated user retrieved.', [
            'user' => $user,
            'session' => [
                'expires_at' => isset($meta['expires_at'])
                    ? gmdate('Y-m-d\TH:i:s\Z', (int) $meta['expires_at'])
                    : null,
                'idle_timeout_seconds' => $this->authService->getSessionManager()->getIdleTimeout(),
            ],
        ]);
    }

    /**
     * GET /api/v1/auth/permissions
     * Protected by AuthMiddleware; returns server-side permissions for the signed-in role.
     */
    public function permissions(Request $request): Response
    {
        $user = $request->getUser();
        if (!is_array($user)) {
            return Response::error('Authentication required.', 401);
        }

        $role = (string) ($user['role'] ?? '');
        $roleConfig = Permissions::getRoleConfig($role);

        return Response::success('Role permissions retrieved.', [
            'role' => $role,
            'label' => $roleConfig['label'] ?? null,
            'default_view' => $roleConfig['default_view'] ?? null,
            'views' => $roleConfig['views'] ?? [],
            'actions' => $roleConfig['actions'] ?? [],
        ]);
    }

    /**
     * Read-only authorization verification probe endpoints (not business CRUD).
     */
    public function accessCheck(Request $request, string $scope): Response
    {
        $user = $request->getUser();
        if (!is_array($user)) {
            return Response::error('Authentication required.', 401);
        }

        return Response::success('Access granted.', [
            'authorized' => true,
            'scope' => $scope,
            'user_id' => $user['id'],
            'role' => $user['role'],
        ]);
    }
}
