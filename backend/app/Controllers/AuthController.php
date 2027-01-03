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
     * GET /api/v1/auth/csrf
     * Read-only bootstrap endpoint returning the session-scoped staff CSRF token.
     */
    public function csrf(Request $request): Response
    {
        return Response::success('CSRF token issued.', [
            'csrf_token' => $this->authService->getSessionManager()->getCsrfToken(),
        ]);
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
            $headers = [];
            if (($result['status'] ?? 0) === 429 && isset($result['retry_after'])) {
                $headers['Retry-After'] = (string) max(1, (int) $result['retry_after']);
            }
            return Response::error($result['message'], $result['status'], null, $headers);
        }

        return Response::success(
            $result['message'],
            [
                'user' => $result['user'],
                'session' => $result['session'],
                'csrf_token' => $result['csrf_token'] ?? null,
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
     * POST /api/v1/auth/change-password
     * Protected by AuthMiddleware + CSRF; updates the signed-in staff user's
     * own password and revokes all active sessions across devices.
     */
    public function changePassword(Request $request): Response
    {
        $user = $request->getUser();
        if (!is_array($user) || !isset($user['id']) || !is_string($user['id']) || $user['id'] === '') {
            return Response::error('Authentication required.', 401);
        }

        $result = $this->authService->changePassword($user['id'], $request->getBody());
        if (!$result['ok']) {
            $data = isset($result['errors']) ? ['errors' => $result['errors']] : null;
            return Response::error($result['message'], $result['status'], $data);
        }

        return Response::success($result['message'], [
            'password_changed' => true,
            'sessions_revoked' => true,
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
