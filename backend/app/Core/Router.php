<?php

declare(strict_types=1);

namespace App\Core;

final class Router
{
    /** @var array<int, array{method: string, pattern: string, regex: string, handler: callable}> */
    private array $routes = [];

    private string $groupPrefix = '';

    public function group(string $prefix, callable $callback): void
    {
        $previousPrefix = $this->groupPrefix;
        $combined = $previousPrefix . '/' . trim($prefix, '/');
        $this->groupPrefix = Request::normalizePath($combined);

        try {
            $callback($this);
        } finally {
            $this->groupPrefix = $previousPrefix;
        }
    }

    public function get(string $pattern, callable $handler): void
    {
        $this->addRoute('GET', $pattern, $handler);
    }

    public function post(string $pattern, callable $handler): void
    {
        $this->addRoute('POST', $pattern, $handler);
    }

    public function put(string $pattern, callable $handler): void
    {
        $this->addRoute('PUT', $pattern, $handler);
    }

    public function patch(string $pattern, callable $handler): void
    {
        $this->addRoute('PATCH', $pattern, $handler);
    }

    public function delete(string $pattern, callable $handler): void
    {
        $this->addRoute('DELETE', $pattern, $handler);
    }

    public function addRoute(string $method, string $pattern, callable $handler): void
    {
        $normalizedMethod = strtoupper(trim($method));
        $fullPattern = $this->groupPrefix !== '' && $this->groupPrefix !== '/'
            ? Request::normalizePath($this->groupPrefix . '/' . ltrim($pattern, '/'))
            : Request::normalizePath($pattern);

        $regex = $this->compilePattern($fullPattern);

        $this->routes[] = [
            'method' => $normalizedMethod,
            'pattern' => $fullPattern,
            'regex' => $regex,
            'handler' => $handler,
        ];
    }

    public function dispatch(Request $request): Response
    {
        $method = $request->getMethod();
        $path = $request->getPath();
        $allowedMethods = [];

        foreach ($this->routes as $route) {
            if (!preg_match($route['regex'], $path, $matches)) {
                continue;
            }

            if ($route['method'] === $method) {
                $params = [];
                foreach ($matches as $key => $value) {
                    if (is_string($key)) {
                        $params[$key] = $value;
                    }
                }

                $request->setRouteParams($params);
                $result = ($route['handler'])($request);

                if ($result instanceof Response) {
                    return $result;
                }

                if (is_array($result)) {
                    return Response::success('OK', $result);
                }

                return Response::success('OK');
            }

            if (!in_array($route['method'], $allowedMethods, true)) {
                $allowedMethods[] = $route['method'];
            }
        }

        if ($allowedMethods !== []) {
            if (!in_array('OPTIONS', $allowedMethods, true)) {
                $allowedMethods[] = 'OPTIONS';
            }

            return Response::error(
                'Method not allowed',
                405,
                ['allowed_methods' => $allowedMethods],
                ['Allow' => implode(', ', $allowedMethods)]
            );
        }

        return Response::error('Route not found', 404);
    }

    /**
     * Converts a route pattern like /api/v1/tours/{id} into a regex.
     */
    private function compilePattern(string $pattern): string
    {
        $quoted = preg_quote($pattern, '#');
        $compiled = preg_replace(
            '#\\\\\{([a-zA-Z_][a-zA-Z0-9_]*)\\\\\}#',
            '(?P<$1>[^/]+)',
            $quoted
        );

        return '#^' . ($compiled ?? $quoted) . '$#';
    }
}
