<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Request;
use App\Core\Response;
use App\Core\Validator;
use App\Services\TouristAuthService;

/**
 * Dedicated Tourist Authentication & Profile Controller (Milestone 20).
 * Completely separate from staff `AuthController`.
 */
final class TouristAuthController
{
    private TouristAuthService $touristAuthService;
    private Validator $validator;

    public function __construct(TouristAuthService $touristAuthService, ?Validator $validator = null)
    {
        $this->touristAuthService = $touristAuthService;
        $this->validator = $validator ?? new Validator();
    }

    /**
     * GET /api/v1/tourist/auth/csrf
     * Read-only bootstrap endpoint returning the session-scoped tourist CSRF token.
     */
    public function csrf(Request $request): Response
    {
        return Response::success('CSRF token issued.', [
            'csrf_token' => $this->touristAuthService->getSessionManager()->getCsrfToken(),
        ]);
    }

    /**
     * POST /api/v1/tourist/auth/register
     */
    public function register(Request $request): Response
    {
        $result = $this->touristAuthService->register($request->getBody());

        if (!$result['ok']) {
            $data = isset($result['errors']) ? ['errors' => $result['errors']] : null;
            return Response::error($result['message'], $result['status'], $data);
        }

        return Response::success(
            $result['message'],
            ['tourist' => $result['tourist']],
            201
        );
    }

    /**
     * POST /api/v1/tourist/auth/login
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
            return Response::error('Validation failed.', 422, ['errors' => $this->validator->errors()]);
        }

        $result = $this->touristAuthService->login(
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
                'tourist' => $result['tourist'],
                'session' => $result['session'],
                'csrf_token' => $result['csrf_token'] ?? null,
            ]
        );
    }

    /**
     * POST /api/v1/tourist/auth/logout
     */
    public function logout(Request $request): Response
    {
        $this->touristAuthService->logout();

        return Response::success('Logout successful.', [
            'logged_out' => true,
        ]);
    }

    /**
     * GET /api/v1/tourist/auth/me
     */
    public function me(Request $request): Response
    {
        $tourist = $request->getTourist();
        if (!is_array($tourist)) {
            return Response::error('Tourist authentication required.', 401);
        }

        $meta = $this->touristAuthService->getSessionManager()->getMeta();

        return Response::success('Authenticated tourist retrieved.', [
            'tourist' => $tourist,
            'session' => [
                'expires_at' => isset($meta['expires_at'])
                    ? gmdate('Y-m-d\TH:i:s\Z', (int) $meta['expires_at'])
                    : null,
                'idle_timeout_seconds' => $this->touristAuthService->getSessionManager()->getIdleTimeout(),
            ],
        ]);
    }

    /**
     * PUT /api/v1/tourist/auth/me
     */
    public function updateMe(Request $request): Response
    {
        $tourist = $request->getTourist();
        if (!is_array($tourist) || !isset($tourist['id'])) {
            return Response::error('Tourist authentication required.', 401);
        }

        $result = $this->touristAuthService->updateProfile((string) $tourist['id'], $request->getBody());
        if (!$result['ok']) {
            $data = isset($result['errors']) ? ['errors' => $result['errors']] : null;
            return Response::error($result['message'], $result['status'], $data);
        }

        return Response::success(
            $result['message'],
            ['tourist' => $result['tourist']]
        );
    }

    /**
     * POST /api/v1/tourist/auth/change-password
     */
    public function changePassword(Request $request): Response
    {
        $tourist = $request->getTourist();
        if (!is_array($tourist) || !isset($tourist['id'])) {
            return Response::error('Tourist authentication required.', 401);
        }

        $result = $this->touristAuthService->changePassword((string) $tourist['id'], $request->getBody());
        if (!$result['ok']) {
            $data = isset($result['errors']) ? ['errors' => $result['errors']] : null;
            return Response::error($result['message'], $result['status'], $data);
        }

        return Response::success($result['message'], [
            'password_changed' => true,
            'reauthentication_required' => true,
        ]);
    }
}
