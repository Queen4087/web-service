<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Database;
use App\Core\Request;
use App\Core\Response;

final class HealthController
{
    private string $version;
    private Database $database;

    public function __construct(string $version, Database $database)
    {
        $this->version = $version;
        $this->database = $database;
    }

    public function index(Request $request): Response
    {
        $dbStatus = 'not_connected';
        if ($this->database->isConnected()) {
            $dbStatus = 'connected';
        } elseif ($this->database->isConfigured()) {
            $dbStatus = $this->database->ping() ? 'connected' : 'unavailable';
        }

        return Response::success(
            'Tour Management API is running',
            [
                'version' => $this->version,
                'database' => $dbStatus,
            ]
        );
    }
}
