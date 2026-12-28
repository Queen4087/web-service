<?php

declare(strict_types=1);

use App\Core\Database;
use App\Core\Request;
use App\Core\Response;
use App\Core\Router;
use App\Middleware\CorsMiddleware;

$backendRoot = dirname(__DIR__);
$config = require $backendRoot . DIRECTORY_SEPARATOR . 'config' . DIRECTORY_SEPARATOR . 'app.php';

$debug = (bool) ($config['debug'] ?? false);
$logFile = (string) ($config['log_file'] ?? ($backendRoot . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . 'logs' . DIRECTORY_SEPARATOR . 'api.log'));

ini_set('display_errors', '0');
ini_set('log_errors', '1');
error_reporting(E_ALL);

/**
 * Writes structured error details to the backend log file without exposing them to clients.
 */
$logError = static function (string $level, string $message, array $context = []) use ($logFile): void {
    $logDir = dirname($logFile);
    if (!is_dir($logDir)) {
        @mkdir($logDir, 0775, true);
    }

    $entry = sprintf(
        "[%s] [%s] %s %s\n",
        gmdate('Y-m-d\TH:i:s\Z'),
        strtoupper($level),
        $message,
        $context !== [] ? (json_encode($context, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?: '') : ''
    );

    @error_log($entry, 3, $logFile);
};

// Lightweight PSR-4-style autoloader for App\* classes (no Composer required).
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

set_error_handler(static function (int $severity, string $message, string $file, int $line): bool {
    if ((error_reporting() & $severity) === 0) {
        return false;
    }

    throw new \ErrorException($message, 0, $severity, $file, $line);
});

$request = null;

try {
    $request = Request::fromGlobals();
    $corsMiddleware = new CorsMiddleware(is_array($config['cors'] ?? null) ? $config['cors'] : []);

    $response = $corsMiddleware->handle($request, static function (Request $req) use ($backendRoot, $config, $logError): Response {
        if ($req->hasInvalidJson()) {
            return Response::error(
                'Malformed JSON request body',
                400,
                ['detail' => $req->getJsonErrorMessage() ?? 'Invalid JSON syntax']
            );
        }

        $dbLogger = static function (string $message, array $context = []) use ($logError): void {
            $logError('ERROR', $message, $context);
        };

        $database = new Database(
            is_array($config['database'] ?? null) ? $config['database'] : [],
            $dbLogger
        );
        $router = new Router();

        $registerRoutes = require $backendRoot . DIRECTORY_SEPARATOR . 'app' . DIRECTORY_SEPARATOR . 'Routes' . DIRECTORY_SEPARATOR . 'api.php';
        if (is_callable($registerRoutes)) {
            $registerRoutes($router, $config, $database);
        }

        return $router->dispatch($req);
    });

    $response->send();
} catch (\Throwable $e) {
    $logError('ERROR', $e->getMessage(), [
        'exception' => $e::class,
        'file' => $e->getFile(),
        'line' => $e->getLine(),
        'method' => $request?->getMethod() ?? ($_SERVER['REQUEST_METHOD'] ?? 'UNKNOWN'),
        'path' => $request?->getPath() ?? ($_SERVER['REQUEST_URI'] ?? '/'),
    ]);

    $errorData = $debug ? [
        'exception' => $e::class,
        'detail' => $e->getMessage(),
    ] : null;

    Response::error('Internal server error', 500, $errorData)->send();
}
