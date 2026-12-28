<?php

declare(strict_types=1);

use App\Core\Database;
use App\Core\Request;
use App\Core\Response;
use App\Core\Router;
use App\Core\Validator;
use App\Middleware\CorsMiddleware;

$backendRoot = dirname(__DIR__);
$config = require $backendRoot . DIRECTORY_SEPARATOR . 'config' . DIRECTORY_SEPARATOR . 'app.php';

spl_autoload_register(static function (string $class) use ($backendRoot): void {
    $prefix = 'App\\';
    if (!str_starts_with($class, $prefix)) {
        return;
    }

    $relativeClass = substr($class, strlen($prefix));
    $filePath = $backendRoot
        . DIRECTORY_SEPARATOR . 'app'
        . DIRECTORY_SEPARATOR . str_replace('\\', DIRECTORY_SEPARATOR, $relativeClass) . '.php';

    if (is_file($filePath)) {
        require_once $filePath;
    }
});

$passed = 0;
$failed = 0;

$assert = static function (bool $condition, string $label, string $detail = '') use (&$passed, &$failed): void {
    if ($condition) {
        $passed++;
        echo "[PASS] {$label}\n";
        return;
    }

    $failed++;
    $suffix = $detail !== '' ? " ({$detail})" : '';
    echo "[FAIL] {$label}{$suffix}\n";
};

// 1. Database unconfigured state (unit check without live MySQL)
$database = new Database([
    'host' => '127.0.0.1',
    'port' => 3306,
    'database' => '',
    'username' => '',
    'password' => '',
    'charset' => 'utf8mb4',
]);
$assert($database->getStatus() === 'not_connected', 'Database status is not_connected');
$assert($database->isConnected() === false, 'Database isConnected() returns false');
$assert($database->isConfigured() === false, 'Database isConfigured() returns false when env is empty');

$connectThrew = false;
try {
    $database->connect();
} catch (\RuntimeException $e) {
    $connectThrew = str_contains($e->getMessage(), 'configuration is incomplete');
}
$assert($connectThrew, 'Database::connect() throws safe error when configuration is incomplete');

// Config summary must never leak username or password
$summary = $database->getConfigSummary();
$assert(
    !array_key_exists('username', $summary) && !array_key_exists('password', $summary),
    'Database::getConfigSummary() never exposes credentials'
);

// 2. Registered routes & Health check endpoint
$router = new Router();
$registerRoutes = require $backendRoot . DIRECTORY_SEPARATOR . 'app' . DIRECTORY_SEPARATOR . 'Routes' . DIRECTORY_SEPARATOR . 'api.php';
$registerRoutes($router, $config, $database);

$healthRequest = new Request('GET', '/api/v1/health');
$healthResponse = $router->dispatch($healthRequest);
$healthPayload = $healthResponse->getPayload();
$assert($healthResponse->getStatusCode() === 200, 'GET /api/v1/health returns 200');
$assert(
    $healthResponse->getHeaders()['Content-Type'] === 'application/json; charset=UTF-8',
    'Health endpoint returns JSON Content-Type header'
);
$assert(
    is_array($healthPayload)
        && ($healthPayload['success'] ?? null) === true
        && ($healthPayload['message'] ?? null) === 'Tour Management API is running'
        && ($healthPayload['data']['version'] ?? null) === '1.0.0'
        && ($healthPayload['data']['database'] ?? null) === 'not_connected',
    'GET /api/v1/health matches expected JSON contract',
    json_encode($healthPayload) ?: ''
);

// 3. Trailing slash normalization
$trailingSlashRes = $router->dispatch(new Request('GET', '/api/v1/health/'));
$assert($trailingSlashRes->getStatusCode() === 200, 'Trailing slash route normalizes cleanly');

// 4. Unknown route -> 404
$notFoundRes = $router->dispatch(new Request('GET', '/api/v1/does-not-exist'));
$assert($notFoundRes->getStatusCode() === 404, 'Unknown route returns 404');
$assert(($notFoundRes->getPayload()['success'] ?? true) === false, '404 payload has success=false');

// 5. Unsupported HTTP method -> 405 with Allow header
$methodNotAllowedRes = $router->dispatch(new Request('POST', '/api/v1/health'));
$assert($methodNotAllowedRes->getStatusCode() === 405, 'Unsupported method on /api/v1/health returns 405');
$allowHeader = $methodNotAllowedRes->getHeaders()['Allow'] ?? '';
$assert(
    str_contains($allowHeader, 'GET') && str_contains($allowHeader, 'OPTIONS'),
    '405 response includes Allow header with GET and OPTIONS',
    "Allow: {$allowHeader}"
);

// 6. Router HTTP methods (GET, POST, PUT, PATCH, DELETE) & route parameters
$testRouter = new Router();
$testRouter->group('/api/v1', static function (Router $api): void {
    $api->get('/sample/{id}', static fn(Request $req): Response => Response::success('fetched', ['id' => $req->getRouteParam('id')]));
    $api->post('/sample', static fn(Request $req): Response => Response::success('created', ['name' => $req->input('name')], 201));
    $api->put('/sample/{id}', static fn(Request $req): Response => Response::success('replaced', ['id' => $req->getRouteParam('id')]));
    $api->patch('/sample/{id}', static fn(Request $req): Response => Response::success('updated', ['id' => $req->getRouteParam('id')]));
    $api->delete('/sample/{id}', static fn(Request $req): Response => Response::success('deleted', ['id' => $req->getRouteParam('id')]));
});

$assert($testRouter->dispatch(new Request('GET', '/api/v1/sample/42'))->getPayload()['data']['id'] === '42', 'Router GET route parameter extraction');
$postReq = new Request('POST', '/api/v1/sample', [], ['Content-Type' => 'application/json'], '{"name":"Lalibela"}');
$postRes = $testRouter->dispatch($postReq);
$assert($postRes->getStatusCode() === 201 && $postRes->getPayload()['data']['name'] === 'Lalibela', 'Router POST route registration and JSON body');
$assert($testRouter->dispatch(new Request('PUT', '/api/v1/sample/7'))->getPayload()['data']['id'] === '7', 'Router PUT route works');
$assert($testRouter->dispatch(new Request('PATCH', '/api/v1/sample/8'))->getPayload()['data']['id'] === '8', 'Router PATCH route works');
$assert($testRouter->dispatch(new Request('DELETE', '/api/v1/sample/9'))->getPayload()['data']['id'] === '9', 'Router DELETE route works');

// 7. Request query params, headers, empty JSON, malformed JSON
$queryReq = new Request('GET', '/api/v1/health', ['page' => '2', 'limit' => '10'], ['X-Custom-Header' => 'Group5']);
$assert($queryReq->getQueryParam('page') === '2' && $queryReq->getQueryParam('missing', 'fallback') === 'fallback', 'Request reads query parameters');
$assert($queryReq->getHeader('x-custom-header') === 'Group5', 'Request reads headers case-insensitively');

$emptyJsonReq = new Request('POST', '/api/v1/sample', [], ['Content-Type' => 'application/json'], '');
$assert(!$emptyJsonReq->hasInvalidJson() && $emptyJsonReq->getBody() === [], 'Empty body is handled safely without JSON error');

$badJsonReq = new Request('POST', '/api/v1/sample', [], ['Content-Type' => 'application/json'], '{bad json');
$assert($badJsonReq->hasInvalidJson() && $badJsonReq->getJsonErrorMessage() !== null, 'Malformed JSON is flagged safely');

$scalarJsonReq = new Request('POST', '/api/v1/sample', [], ['Content-Type' => 'application/json'], '"plain-string"');
$assert($scalarJsonReq->hasInvalidJson(), 'Non-object/non-array JSON body is flagged safely');

// 8. Request::fromGlobals() strips XAMPP subfolder base path
$originalServer = $_SERVER;
$_SERVER['REQUEST_METHOD'] = 'GET';
$_SERVER['REQUEST_URI'] = '/group5-tour-management/backend/public/api/v1/health?check=1';
$_SERVER['SCRIPT_NAME'] = '/group5-tour-management/backend/public/index.php';
$xamppReq = Request::fromGlobals();
$_SERVER = $originalServer;
$assert($xamppReq->getPath() === '/api/v1/health', 'Request::fromGlobals() strips XAMPP subfolder prefix', $xamppReq->getPath());

// 9. Validator rules
$validator = new Validator();
$validData = [
    'name' => 'Abebe Bekele',
    'email' => 'abebe@example.com',
    'seats' => '12',
    'price' => '249.50',
    'zeroVal' => 0,
];
$validResult = $validator->validate($validData, [
    'name' => 'required|string|minLength:3|maxLength:30',
    'email' => 'required|email',
    'seats' => 'required|integer',
    'price' => 'required|numeric',
    'zeroVal' => 'required|integer',
    'notes' => 'string|maxLength:100',
]);
$assert($validResult && $validator->passes() && $validator->errors() === [], 'Validator passes valid data including optional omitted field and zero value');

$invalidResult = $validator->validate([
    'name' => 'Al',
    'email' => 'not-an-email',
    'seats' => '12.5',
    'price' => 'free',
    'bio' => '123456',
    'title' => 123,
], [
    'requiredMissing' => 'required|string',
    'name' => 'required|string|minLength:3',
    'email' => 'required|email',
    'seats' => 'required|integer',
    'price' => 'required|numeric',
    'bio' => 'string|maxLength:5',
    'title' => 'string',
]);
$errors = $validator->errors();
$assert(!$invalidResult && $validator->fails(), 'Validator fails invalid payload');
$assert(
    isset($errors['requiredMissing'], $errors['name'], $errors['email'], $errors['seats'], $errors['price'], $errors['bio'], $errors['title']),
    'Validator reports errors for all 7 rules',
    implode(', ', array_keys($errors))
);

// 10. CORS middleware (allowed origin, disallowed origin, preflight, no wildcard with credentials)
$cors = new CorsMiddleware([
    'allowed_origins' => ['http://localhost:8000', '*'],
    'allow_credentials' => true,
    'allowed_methods' => ['GET', 'POST', 'OPTIONS'],
    'allowed_headers' => ['Content-Type', 'Authorization'],
    'max_age' => 600,
]);

$allowedPreflight = $cors->handle(
    new Request('OPTIONS', '/api/v1/health', [], ['Origin' => 'http://localhost:8000']),
    static fn(): Response => Response::success('should-not-run')
);
$assert($allowedPreflight->getStatusCode() === 204, 'CORS preflight from allowed origin returns 204');
$assert(
    ($allowedPreflight->getHeaders()['Access-Control-Allow-Origin'] ?? '') === 'http://localhost:8000'
        && ($allowedPreflight->getHeaders()['Access-Control-Allow-Credentials'] ?? '') === 'true',
    'CORS allowed origin receives exact origin and credentials header'
);

$blockedPreflight = $cors->handle(
    new Request('OPTIONS', '/api/v1/health', [], ['Origin' => 'https://evil.example']),
    static fn(): Response => Response::success('should-not-run')
);
$assert($blockedPreflight->getStatusCode() === 403, 'CORS preflight from disallowed origin returns 403');
$assert(!isset($blockedPreflight->getHeaders()['Access-Control-Allow-Origin']), 'CORS disallowed origin never receives Allow-Origin header');

$blockedGet = $cors->handle(
    new Request('GET', '/api/v1/health', [], ['Origin' => 'https://evil.example']),
    static fn(): Response => Response::success('ok')
);
$assert(
    $blockedGet->getStatusCode() === 200 && !isset($blockedGet->getHeaders()['Access-Control-Allow-Origin']),
    'CORS normal request from disallowed origin omits Allow-Origin header'
);

echo "\nSummary: {$passed} passed, {$failed} failed\n";
exit($failed === 0 ? 0 : 1);
