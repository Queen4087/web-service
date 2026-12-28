<?php
declare(strict_types=1);

$projectName = 'Group 5 Tour Management System';
$phpVersion  = PHP_VERSION;
$serverTime  = date('Y-m-d H:i:s');
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title><?php echo htmlspecialchars($projectName, ENT_QUOTES, 'UTF-8'); ?></title>
    <style>
        * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
        }

        body {
            font-family: Arial, Helvetica, sans-serif;
            background-color: #f4f6f9;
            color: #1f2937;
            min-height: 100vh;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 24px;
        }

        .card {
            background-color: #ffffff;
            max-width: 640px;
            width: 100%;
            padding: 36px;
            border-radius: 10px;
            box-shadow: 0 4px 16px rgba(0, 0, 0, 0.08);
            border-top: 4px solid #1d4ed8;
        }

        h1 {
            font-size: 1.75rem;
            margin-bottom: 12px;
            color: #111827;
        }

        p {
            line-height: 1.6;
            color: #4b5563;
            margin-bottom: 16px;
        }

        .status {
            display: inline-block;
            background-color: #dbeafe;
            color: #1e40af;
            font-size: 0.875rem;
            font-weight: bold;
            padding: 6px 12px;
            border-radius: 6px;
            margin-bottom: 20px;
        }

        .meta {
            background-color: #f9fafb;
            border: 1px solid #e5e7eb;
            border-radius: 6px;
            padding: 16px;
            font-size: 0.9rem;
            color: #374151;
        }

        .meta div + div {
            margin-top: 6px;
        }
    </style>
</head>
<body>
    <main class="card">
        <span class="status">Milestone 1: Foundation Ready</span>
        <h1><?php echo htmlspecialchars($projectName, ENT_QUOTES, 'UTF-8'); ?></h1>
        <p>
            Welcome to the Group 5 Tour Management System. This web application and
            REST service provider is being developed incrementally using plain PHP,
            MySQL, HTML, CSS, and JavaScript.
        </p>
        <div class="meta">
            <div><strong>Course:</strong> Web Services</div>
            <div><strong>PHP Version:</strong> <?php echo htmlspecialchars($phpVersion, ENT_QUOTES, 'UTF-8'); ?></div>
            <div><strong>Server Time:</strong> <?php echo htmlspecialchars($serverTime, ENT_QUOTES, 'UTF-8'); ?></div>
        </div>
    </main>
</body>
</html>
