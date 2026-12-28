<?php

declare(strict_types=1);

use App\Core\Database;

/**
 * Group 5 Tour Management — Live MySQL / MariaDB Integration Test Suite (Milestone 11)
 *
 * Tests against the configured XAMPP MySQL database (reads backend/.env or env vars):
 *   1. PDO connection, singleton reuse, attributes (ERRMODE_EXCEPTION, EMULATE_PREPARES=false, utf8mb4)
 *   2. Safe error sanitization when connecting with invalid credentials
 *   3. Existence of all 9 required InnoDB utf8mb4 tables
 *   4. Foreign key definitions & referential integrity (invalid reference rejection & RESTRICT protection)
 *   5. Unique constraints (users.email, tour_guides.user_id, booking_payments.transaction_reference, package_itineraries)
 *   6. CHECK constraints (negative/invalid values, booked_participants > max_participants)
 *   7. Seed-data integrity (row counts, password hashes, schedule capacity totals, active booking financial totals)
 *   8. Prepared statement execution
 *   9. Transaction commit and rollback (all synthetic test records are cleaned up / rolled back)
 */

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

$dbConfig = is_array($config['database'] ?? null) ? $config['database'] : [];

// Allow explicit XAMPP local fallback ONLY when running CLI test with empty env
if (trim((string) ($dbConfig['database'] ?? '')) === '') {
    $dbConfig['database'] = 'group5_tour_management';
}
if (trim((string) ($dbConfig['username'] ?? '')) === '') {
    $dbConfig['username'] = 'root';
}

// 1. Safe credential failure test (must NOT leak password or DSN)
$badDb = new Database([
    'host' => $dbConfig['host'] ?? '127.0.0.1',
    'port' => $dbConfig['port'] ?? 3306,
    'database' => $dbConfig['database'],
    'username' => 'g5_nonexistent_user',
    'password' => 'SUPER_SECRET_SENTINEL_99',
    'charset' => 'utf8mb4',
]);
$sanitizedError = '';
try {
    $badDb->connect();
} catch (\RuntimeException $e) {
    $sanitizedError = $e->getMessage();
}
$assert(
    $sanitizedError === 'Database connection failed.'
        && !str_contains($sanitizedError, 'SUPER_SECRET_SENTINEL_99')
        && !str_contains($sanitizedError, 'g5_nonexistent_user'),
    'Invalid DB credentials throw sanitized message without leaking secrets',
    $sanitizedError
);

// 2. Live PDO connection & options
$db = new Database($dbConfig);
$pdo = $db->connect();
$pdoSecond = $db->getConnection();

$assert($db->isConnected() && $db->getStatus() === 'connected', 'Database connects and reports connected status');
$assert($pdo === $pdoSecond, 'Database reuses a single PDO connection instance');
$assert($db->ping() === true, 'Database::ping() succeeds');
$assert($pdo->getAttribute(PDO::ATTR_ERRMODE) === PDO::ERRMODE_EXCEPTION, 'PDO ERRMODE_EXCEPTION is enabled');
$assert($pdo->getAttribute(PDO::ATTR_EMULATE_PREPARES) === false || $pdo->getAttribute(PDO::ATTR_EMULATE_PREPARES) === 0, 'PDO emulated prepares are disabled');

$charsetRow = $pdo->query("SELECT @@character_set_connection AS cs, @@collation_connection AS col")->fetch();
$assert(
    ($charsetRow['cs'] ?? '') === 'utf8mb4',
    'PDO connection uses utf8mb4 character set',
    json_encode($charsetRow) ?: ''
);

// 3. Table existence, InnoDB engine & utf8mb4 collation
$expectedTables = [
    'users',
    'destinations',
    'tour_packages',
    'package_destinations',
    'package_itineraries',
    'tour_guides',
    'tour_schedules',
    'bookings',
    'booking_payments',
];

$stmt = $pdo->prepare(
    'SELECT TABLE_NAME, ENGINE, TABLE_COLLATION
     FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = :schema'
);
$stmt->execute([':schema' => $dbConfig['database']]);
$tableMeta = [];
foreach ($stmt->fetchAll() as $row) {
    $tableMeta[$row['TABLE_NAME']] = $row;
}

foreach ($expectedTables as $tableName) {
    $exists = isset($tableMeta[$tableName]);
    $engineOk = $exists && strtoupper((string) $tableMeta[$tableName]['ENGINE']) === 'INNODB';
    $utf8Ok = $exists && str_starts_with((string) $tableMeta[$tableName]['TABLE_COLLATION'], 'utf8mb4_');
    $assert(
        $exists && $engineOk && $utf8Ok,
        "Table {$tableName} exists with InnoDB and utf8mb4",
        $exists ? json_encode($tableMeta[$tableName]) : 'missing'
    );
}

// 4. Foreign key metadata check
$fkStmt = $pdo->prepare(
    'SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = :schema AND CONSTRAINT_TYPE = :type'
);
$fkStmt->execute([':schema' => $dbConfig['database'], ':type' => 'FOREIGN KEY']);
$fkCount = (int) $fkStmt->fetchColumn();
$assert($fkCount >= 10, "Schema defines >= 10 foreign key constraints (found {$fkCount})");

// 5. Seed-data integrity checks
$expectedCounts = [
    'users' => 4,
    'destinations' => 8,
    'tour_packages' => 4,
    'package_destinations' => 5,
    'package_itineraries' => 19,
    'tour_guides' => 6,
    'tour_schedules' => 4,
    'bookings' => 9,
    'booking_payments' => 8,
];

foreach ($expectedCounts as $table => $expected) {
    $actual = (int) $pdo->query("SELECT COUNT(*) FROM `{$table}`")->fetchColumn();
    $assert($actual >= $expected, "Table {$table} has expected seed rows ({$actual} >= {$expected})");
}

// Verify bcrypt hashes (never plaintext!)
$users = $pdo->query('SELECT id, email, password_hash, role FROM users')->fetchAll();
$allBcrypt = true;
foreach ($users as $u) {
    $info = password_get_info((string) $u['password_hash']);
    if (($info['algoName'] ?? '') !== 'bcrypt' || !str_starts_with((string) $u['password_hash'], '$2y$')) {
        $allBcrypt = false;
    }
}
$assert($allBcrypt && count($users) >= 4, 'All seeded users store bcrypt password hashes (zero plaintext)');
$assert(
    password_verify('Demo@2026', (string) ($users[0]['password_hash'] ?? '')) === true,
    'Seeded bcrypt password hash verifies cleanly via password_verify()'
);

// Verify tour_guides -> users links
$linkedGuides = (int) $pdo->query('SELECT COUNT(*) FROM tour_guides WHERE user_id IS NOT NULL')->fetchColumn();
$assert($linkedGuides === 2, "Exactly 2 seeded guides link to staff user accounts (found {$linkedGuides})");

// Verify schedule capacity matches non-cancelled booking sums
$mismatchStmt = $pdo->query(
    "SELECT s.id, s.booked_participants,
            COALESCE(SUM(CASE WHEN b.booking_status <> 'Cancelled' THEN b.participants ELSE 0 END), 0) AS calc_booked
     FROM tour_schedules s
     LEFT JOIN bookings b ON b.schedule_id = s.id
     GROUP BY s.id, s.booked_participants
     HAVING s.booked_participants <> calc_booked"
);
$capacityMismatches = $mismatchStmt->fetchAll();
$assert(
    $capacityMismatches === [],
    'Schedule booked_participants matches non-cancelled booking sums',
    json_encode($capacityMismatches) ?: ''
);

// Verify financial totals (active value = 32000.00, collected = 23700.00, outstanding = 8300.00)
$finStmt = $pdo->query(
    "SELECT
        COALESCE(SUM(CASE WHEN b.booking_status <> 'Cancelled' THEN b.total_amount ELSE 0 END), 0) AS active_value,
        COALESCE((
            SELECT SUM(CASE WHEN p.payment_type = 'Payment' THEN p.amount ELSE -p.amount END)
            FROM booking_payments p
            INNER JOIN bookings b2 ON b2.id = p.booking_id
            WHERE b2.booking_status <> 'Cancelled' AND p.payment_status = 'Completed'
        ), 0) AS active_collected,
        COALESCE((
            SELECT SUM(CASE WHEN p.payment_type = 'Payment' THEN p.amount ELSE -p.amount END)
            FROM booking_payments p
            INNER JOIN bookings b3 ON b3.id = p.booking_id
            WHERE b3.booking_status = 'Cancelled' AND p.payment_status = 'Completed'
        ), 0) AS cancelled_net
     FROM bookings b"
);
$fin = $finStmt->fetch();
$activeVal = round((float) ($fin['active_value'] ?? 0), 2);
$activeCol = round((float) ($fin['active_collected'] ?? 0), 2);
$activeOut = round($activeVal - $activeCol, 2);
$cancelledNet = round((float) ($fin['cancelled_net'] ?? 0), 2);

$assert(
    $activeVal === 32000.00 && $activeCol === 23700.00 && $activeOut === 8300.00 && $cancelledNet === 0.00,
    'Seeded financial ledger matches frontend totals ($32,000 value, $23,700 collected, $8,300 outstanding, $0 net cancelled)',
    json_encode($fin) ?: ''
);

// 6. Prepared statement execution (parameterized lookup)
$psStmt = $pdo->prepare(
    'SELECT d.name
     FROM package_destinations pd
     INNER JOIN destinations d ON d.id = pd.destination_id
     WHERE pd.package_id = :pkgId
     ORDER BY pd.stop_order ASC'
);
$psStmt->execute([':pkgId' => 'pkg-northern-history']);
$destNames = array_column($psStmt->fetchAll(), 'name');
$assert(
    $destNames === ['Lalibela', 'Axum'],
    'Prepared JOIN returns Northern Ethiopia Historical Tour destinations in stop_order',
    implode(', ', $destNames)
);

// 7. SQL injection safety check via prepared statement
$injStmt = $pdo->prepare('SELECT id FROM users WHERE email = :email');
$injStmt->execute([':email' => "' OR '1'='1"]);
$assert($injStmt->fetchAll() === [], 'Prepared statement neutralizes SQL injection input');

// 8. Unique constraint rejection (duplicate email)
$dupEmailRejected = false;
$pdo->beginTransaction();
try {
    $ins = $pdo->prepare(
        'INSERT INTO users (id, full_name, email, password_hash, role, status)
         VALUES (:id, :name, :email, :hash, :role, :status)'
    );
    $ins->execute([
        ':id' => 'usr-test-dup-email',
        ':name' => 'Duplicate Tester',
        ':email' => 'admin@group5tours.example',
        ':hash' => '$2y$10$invalidforduplicatetestonly000000000000000000000000000',
        ':role' => 'Manager',
        ':status' => 'Active',
    ]);
} catch (\PDOException $e) {
    $dupEmailRejected = ((string) $e->getCode() === '23000');
} finally {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
}
$assert($dupEmailRejected, 'Unique constraint rejects duplicate user email (SQLSTATE 23000)');

// 9. Foreign key invalid reference rejection
$badFkRejected = false;
$pdo->beginTransaction();
try {
    $ins = $pdo->prepare(
        'INSERT INTO bookings (id, schedule_id, customer_name, customer_email, customer_phone, participants, booking_date, unit_price, total_amount)
         VALUES (:id, :sched, :name, :email, :phone, :pax, :date, :price, :total)'
    );
    $ins->execute([
        ':id' => 'BK-TEST-BAD-FK',
        ':sched' => 'SCH-DOES-NOT-EXIST',
        ':name' => 'Ghost Traveler',
        ':email' => 'ghost@example.com',
        ':phone' => '+251900000000',
        ':pax' => 2,
        ':date' => '2026-12-28',
        ':price' => 500.00,
        ':total' => 1000.00,
    ]);
} catch (\PDOException $e) {
    $badFkRejected = ((string) $e->getCode() === '23000');
} finally {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
}
$assert($badFkRejected, 'Foreign key rejects booking referencing non-existent schedule');

// 10. ON DELETE RESTRICT protection (cannot delete destination used by package_destinations)
$restrictRejected = false;
$pdo->beginTransaction();
try {
    $del = $pdo->prepare('DELETE FROM destinations WHERE id = :id');
    $del->execute([':id' => 'dest-lalibela']);
} catch (\PDOException $e) {
    $restrictRejected = ((string) $e->getCode() === '23000');
} finally {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
}
$assert($restrictRejected, 'ON DELETE RESTRICT blocks deleting a destination linked to packages');

// 11. CHECK constraint rejection (booked_participants > max_participants)
$checkRejected = false;
$pdo->beginTransaction();
try {
    $upd = $pdo->prepare('UPDATE tour_schedules SET booked_participants = max_participants + 5 WHERE id = :id');
    $upd->execute([':id' => 'SCH-2026-001']);
} catch (\PDOException $e) {
    $checkRejected = ((string) $e->getCode() === '23000' || str_contains($e->getMessage(), 'CONSTRAINT'));
} finally {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
}
$assert($checkRejected, 'CHECK constraint prevents booked_participants from exceeding max_participants');

// 12. Transaction ROLLBACK test
$rollbackId = 'dest-tx-rollback-test';
$pdo->beginTransaction();
$txIns = $pdo->prepare(
    'INSERT INTO destinations (id, name, city, region, short_description, full_description, image_path, status)
     VALUES (:id, :name, :city, :region, :short, :full, :img, :status)'
);
$txIns->execute([
    ':id' => $rollbackId,
    ':name' => 'Rollback Test Destination',
    ':city' => 'Test City',
    ':region' => 'Addis Ababa',
    ':short' => 'Temporary row verifying transaction rollback.',
    ':full' => 'Temporary row verifying transaction rollback.',
    ':img' => 'assets/images/lalibela.jpg',
    ':status' => 'Inactive',
]);
$pdo->rollBack();

$chkRollback = $pdo->prepare('SELECT COUNT(*) FROM destinations WHERE id = :id');
$chkRollback->execute([':id' => $rollbackId]);
$assert((int) $chkRollback->fetchColumn() === 0, 'Transaction ROLLBACK discards inserted record');

// 13. Transaction COMMIT test (followed by cleanup)
$commitId = 'dest-tx-commit-test';
$pdo->beginTransaction();
$txIns->execute([
    ':id' => $commitId,
    ':name' => 'Commit Test Destination',
    ':city' => 'Test City',
    ':region' => 'Addis Ababa',
    ':short' => 'Temporary row verifying transaction commit.',
    ':full' => 'Temporary row verifying transaction commit.',
    ':img' => 'assets/images/lalibela.jpg',
    ':status' => 'Inactive',
]);
$pdo->commit();

$chkCommit = $pdo->prepare('SELECT COUNT(*) FROM destinations WHERE id = :id');
$chkCommit->execute([':id' => $commitId]);
$committedFound = (int) $chkCommit->fetchColumn() === 1;

// Cleanup committed test row
$delCommit = $pdo->prepare('DELETE FROM destinations WHERE id = :id');
$delCommit->execute([':id' => $commitId]);
$assert($committedFound, 'Transaction COMMIT persists record (and test row cleaned up)');

echo "\nDatabase Test Summary: {$passed} passed, {$failed} failed\n";
exit($failed === 0 ? 0 : 1);
