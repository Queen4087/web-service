<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;
use PDO;

/**
 * Read-Only Reporting & Analytics Service (Milestone 23).
 *
 * All queries strictly read from the existing normalized MariaDB tables:
 *   destinations, tour_packages, tour_guides, tour_schedules, bookings, booking_payments.
 *
 * Financial rules mirror PaymentController & BookingController exactly:
 * - Only `booking_payments.payment_status = 'Completed'` counts toward collected/refunded cash.
 * - `Pending`, `Failed`, and `Voided` ledger entries are excluded from money totals.
 * - `net_collected = completed_payments_total - completed_refunds_total` (integer cents).
 * - `outstanding_balance` is summed per non-Cancelled booking (`MAX(0, total - net_collected)`).
 * - Cancelled bookings NEVER count as active reservations or gross booking value.
 * - Guide & occupancy reports NEVER expose private contact info, emails, phones, or auth data.
 */
final class ReportService
{
    private Database $database;

    public function __construct(Database $database)
    {
        $this->database = $database;
    }

    /**
     * @return array<string, mixed>
     */
    public function getDashboardOverview(
        bool $includeFinancials,
        bool $isGuideScoped,
        ?string $guideId,
        string $from,
        string $to,
        bool $isDefaultPeriod
    ): array {
        $pdo = $this->database->getConnection();

        if ($isGuideScoped) {
            return $this->getGuideDashboardOverview($pdo, $guideId, $from, $to, $isDefaultPeriod);
        }

        $activeDestinations = (int) $pdo->query("SELECT COUNT(*) FROM destinations WHERE status = 'Active'")->fetchColumn();
        $activePackages = (int) $pdo->query("SELECT COUNT(*) FROM tour_packages WHERE status = 'Active'")->fetchColumn();
        $activeGuides = (int) $pdo->query("SELECT COUNT(*) FROM tour_guides WHERE status = 'Active'")->fetchColumn();

        $bkRow = $pdo->query(
            "SELECT COUNT(*) AS total,
                    COALESCE(SUM(CASE WHEN booking_status = 'Pending' THEN 1 ELSE 0 END), 0) AS pending,
                    COALESCE(SUM(CASE WHEN booking_status = 'Confirmed' THEN 1 ELSE 0 END), 0) AS confirmed,
                    COALESCE(SUM(CASE WHEN booking_status = 'Completed' THEN 1 ELSE 0 END), 0) AS completed,
                    COALESCE(SUM(CASE WHEN booking_status = 'Cancelled' THEN 1 ELSE 0 END), 0) AS cancelled
             FROM bookings"
        )->fetch() ?: [];

        $schRow = $pdo->query(
            "SELECT COUNT(*) AS total,
                    COALESCE(SUM(CASE WHEN status = 'Upcoming' THEN 1 ELSE 0 END), 0) AS upcoming,
                    COALESCE(SUM(CASE WHEN status = 'Ongoing' THEN 1 ELSE 0 END), 0) AS ongoing,
                    COALESCE(SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END), 0) AS completed,
                    COALESCE(SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END), 0) AS cancelled
             FROM tour_schedules"
        )->fetch() ?: [];

        $trendStmt = $pdo->prepare(
            "SELECT DATE_FORMAT(booking_date, '%Y-%m') AS period_key,
                    COUNT(*) AS total,
                    COALESCE(SUM(CASE WHEN booking_status = 'Confirmed' THEN 1 ELSE 0 END), 0) AS confirmed,
                    COALESCE(SUM(CASE WHEN booking_status = 'Cancelled' THEN 1 ELSE 0 END), 0) AS cancelled,
                    COALESCE(SUM(CASE WHEN booking_status <> 'Cancelled' THEN participants ELSE 0 END), 0) AS active_participants
             FROM bookings
             WHERE booking_date >= :from AND booking_date <= :to
             GROUP BY period_key
             ORDER BY period_key ASC"
        );
        $trendStmt->execute([':from' => $from, ':to' => $to]);
        $trends = array_map(static function (array $r): array {
            return [
                'period' => (string) $r['period_key'],
                'total' => (int) $r['total'],
                'confirmed' => (int) $r['confirmed'],
                'cancelled' => (int) $r['cancelled'],
                'active_participants' => (int) $r['active_participants'],
            ];
        }, $trendStmt->fetchAll());

        $payload = [
            'scope' => 'management',
            'period' => [
                'from' => $from,
                'to' => $to,
                'is_default' => $isDefaultPeriod,
            ],
            'destinations' => ['active' => $activeDestinations],
            'packages' => ['active' => $activePackages],
            'guides' => ['active' => $activeGuides],
            'bookings' => [
                'total' => (int) ($bkRow['total'] ?? 0),
                'pending' => (int) ($bkRow['pending'] ?? 0),
                'confirmed' => (int) ($bkRow['confirmed'] ?? 0),
                'completed' => (int) ($bkRow['completed'] ?? 0),
                'cancelled' => (int) ($bkRow['cancelled'] ?? 0),
                'active_reservations' => (int) ($bkRow['pending'] ?? 0) + (int) ($bkRow['confirmed'] ?? 0) + (int) ($bkRow['completed'] ?? 0),
            ],
            'schedules' => [
                'total' => (int) ($schRow['total'] ?? 0),
                'upcoming' => (int) ($schRow['upcoming'] ?? 0),
                'ongoing' => (int) ($schRow['ongoing'] ?? 0),
                'completed' => (int) ($schRow['completed'] ?? 0),
                'cancelled' => (int) ($schRow['cancelled'] ?? 0),
            ],
            'booking_trends' => $trends,
        ];

        if ($includeFinancials) {
            $payload['financial'] = $this->computeAllTimeFinancialSummary($pdo);
        }

        return $payload;
    }

    /**
     * @return array<string, mixed>
     */
    private function getGuideDashboardOverview(PDO $pdo, ?string $guideId, string $from, string $to, bool $isDefaultPeriod): array
    {
        if ($guideId === null || $guideId === '') {
            return [
                'scope' => 'guide',
                'period' => ['from' => $from, 'to' => $to, 'is_default' => $isDefaultPeriod],
                'schedules' => ['total' => 0, 'upcoming' => 0, 'ongoing' => 0, 'completed' => 0, 'cancelled' => 0],
                'assigned_participants' => 0,
            ];
        }

        $schStmt = $pdo->prepare(
            "SELECT COUNT(*) AS total,
                    COALESCE(SUM(CASE WHEN status = 'Upcoming' THEN 1 ELSE 0 END), 0) AS upcoming,
                    COALESCE(SUM(CASE WHEN status = 'Ongoing' THEN 1 ELSE 0 END), 0) AS ongoing,
                    COALESCE(SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END), 0) AS completed,
                    COALESCE(SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END), 0) AS cancelled
             FROM tour_schedules
             WHERE guide_id = :guide_id"
        );
        $schStmt->execute([':guide_id' => $guideId]);
        $schRow = $schStmt->fetch() ?: [];

        $paxStmt = $pdo->prepare(
            "SELECT COALESCE(SUM(CASE WHEN b.booking_status <> 'Cancelled' THEN b.participants ELSE 0 END), 0)
             FROM tour_schedules s
             LEFT JOIN bookings b ON b.schedule_id = s.id
             WHERE s.guide_id = :guide_id"
        );
        $paxStmt->execute([':guide_id' => $guideId]);
        $assignedPax = (int) $paxStmt->fetchColumn();

        return [
            'scope' => 'guide',
            'period' => ['from' => $from, 'to' => $to, 'is_default' => $isDefaultPeriod],
            'schedules' => [
                'total' => (int) ($schRow['total'] ?? 0),
                'upcoming' => (int) ($schRow['upcoming'] ?? 0),
                'ongoing' => (int) ($schRow['ongoing'] ?? 0),
                'completed' => (int) ($schRow['completed'] ?? 0),
                'cancelled' => (int) ($schRow['cancelled'] ?? 0),
            ],
            'assigned_participants' => $assignedPax,
        ];
    }

    /**
     * Financial report strictly computed from `booking_payments` in integer cents.
     *
     * @return array<string, mixed>
     */
    public function getFinancialReport(string $from, string $to, bool $isDefaultPeriod): array
    {
        $pdo = $this->database->getConnection();
        $fromDt = $from . ' 00:00:00';
        $toDt = $to . ' 23:59:59';

        $stmt = $pdo->prepare(
            "SELECT
                COALESCE(SUM(CASE WHEN payment_type = 'Payment' AND payment_status = 'Completed' THEN ROUND(amount * 100) ELSE 0 END), 0) AS completed_payments_cents,
                COALESCE(SUM(CASE WHEN payment_type = 'Refund' AND payment_status = 'Completed' THEN ROUND(amount * 100) ELSE 0 END), 0) AS completed_refunds_cents,
                COALESCE(SUM(CASE WHEN payment_type = 'Payment' AND payment_status = 'Completed' THEN 1 ELSE 0 END), 0) AS completed_payment_count,
                COALESCE(SUM(CASE WHEN payment_type = 'Refund' AND payment_status = 'Completed' THEN 1 ELSE 0 END), 0) AS completed_refund_count,
                COALESCE(SUM(CASE WHEN payment_status = 'Pending' THEN 1 ELSE 0 END), 0) AS pending_count,
                COALESCE(SUM(CASE WHEN payment_status = 'Failed' THEN 1 ELSE 0 END), 0) AS failed_count,
                COALESCE(SUM(CASE WHEN payment_status = 'Voided' THEN 1 ELSE 0 END), 0) AS voided_count
             FROM booking_payments
             WHERE paid_at >= :from_dt AND paid_at <= :to_dt"
        );
        $stmt->execute([':from_dt' => $fromDt, ':to_dt' => $toDt]);
        $row = $stmt->fetch() ?: [];

        $grossPaymentsCents = (int) ($row['completed_payments_cents'] ?? 0);
        $grossRefundsCents = (int) ($row['completed_refunds_cents'] ?? 0);
        $netCollectedCents = $grossPaymentsCents - $grossRefundsCents;

        // Per-booking outstanding balance (for non-cancelled bookings created in period).
        $outstandingCents = $this->computeOutstandingBalanceCents($pdo, $from, $to);

        // Payment method breakdown (completed entries only)
        $methodStmt = $pdo->prepare(
            "SELECT payment_method,
                    COALESCE(SUM(CASE WHEN payment_type = 'Payment' AND payment_status = 'Completed' THEN ROUND(amount * 100) ELSE 0 END), 0) AS payments_cents,
                    COALESCE(SUM(CASE WHEN payment_type = 'Refund' AND payment_status = 'Completed' THEN ROUND(amount * 100) ELSE 0 END), 0) AS refunds_cents,
                    COALESCE(SUM(CASE WHEN payment_status = 'Completed' THEN 1 ELSE 0 END), 0) AS completed_count
             FROM booking_payments
             WHERE paid_at >= :from_dt AND paid_at <= :to_dt
             GROUP BY payment_method
             ORDER BY payment_method ASC"
        );
        $methodStmt->execute([':from_dt' => $fromDt, ':to_dt' => $toDt]);
        $byMethod = array_map(fn(array $m): array => [
            'payment_method' => (string) $m['payment_method'],
            'completed_count' => (int) $m['completed_count'],
            'completed_payments' => $this->centsToFloat((int) $m['payments_cents']),
            'completed_refunds' => $this->centsToFloat((int) $m['refunds_cents']),
            'net_collected' => $this->centsToFloat((int) $m['payments_cents'] - (int) $m['refunds_cents']),
        ], $methodStmt->fetchAll());

        // Payment status breakdown across all ledger records in period
        $statusStmt = $pdo->prepare(
            "SELECT payment_status, payment_type, COUNT(*) AS entry_count,
                    COALESCE(SUM(ROUND(amount * 100)), 0) AS amount_cents
             FROM booking_payments
             WHERE paid_at >= :from_dt AND paid_at <= :to_dt
             GROUP BY payment_status, payment_type
             ORDER BY payment_status ASC, payment_type ASC"
        );
        $statusStmt->execute([':from_dt' => $fromDt, ':to_dt' => $toDt]);
        $byStatus = array_map(fn(array $s): array => [
            'payment_status' => (string) $s['payment_status'],
            'payment_type' => (string) $s['payment_type'],
            'count' => (int) $s['entry_count'],
            'amount' => $this->centsToFloat((int) $s['amount_cents']),
        ], $statusStmt->fetchAll());

        // Monthly financial trends (completed payments & refunds only)
        $trendStmt = $pdo->prepare(
            "SELECT DATE_FORMAT(paid_at, '%Y-%m') AS period_key,
                    COALESCE(SUM(CASE WHEN payment_type = 'Payment' AND payment_status = 'Completed' THEN ROUND(amount * 100) ELSE 0 END), 0) AS payments_cents,
                    COALESCE(SUM(CASE WHEN payment_type = 'Refund' AND payment_status = 'Completed' THEN ROUND(amount * 100) ELSE 0 END), 0) AS refunds_cents
             FROM booking_payments
             WHERE paid_at >= :from_dt AND paid_at <= :to_dt
             GROUP BY period_key
             ORDER BY period_key ASC"
        );
        $trendStmt->execute([':from_dt' => $fromDt, ':to_dt' => $toDt]);
        $trends = array_map(fn(array $t): array => [
            'period' => (string) $t['period_key'],
            'completed_payments' => $this->centsToFloat((int) $t['payments_cents']),
            'completed_refunds' => $this->centsToFloat((int) $t['refunds_cents']),
            'net_collected' => $this->centsToFloat((int) $t['payments_cents'] - (int) $t['refunds_cents']),
        ], $trendStmt->fetchAll());

        // Active booking value in period (strictly separated from collected cash!)
        $bkValStmt = $pdo->prepare(
            "SELECT COALESCE(SUM(CASE WHEN booking_status <> 'Cancelled' THEN ROUND(total_amount * 100) ELSE 0 END), 0) AS active_value_cents,
                    COALESCE(SUM(CASE WHEN booking_status = 'Cancelled' THEN ROUND(total_amount * 100) ELSE 0 END), 0) AS cancelled_value_cents
             FROM bookings
             WHERE booking_date >= :from AND booking_date <= :to"
        );
        $bkValStmt->execute([':from' => $from, ':to' => $to]);
        $bkVal = $bkValStmt->fetch() ?: [];

        return [
            'period' => [
                'from' => $from,
                'to' => $to,
                'is_default' => $isDefaultPeriod,
            ],
            'summary' => [
                'completed_payments_total' => $this->centsToFloat($grossPaymentsCents),
                'completed_refunds_total' => $this->centsToFloat($grossRefundsCents),
                'net_collected' => $this->centsToFloat($netCollectedCents),
                'outstanding_balance' => $this->centsToFloat($outstandingCents),
                'gross_active_booking_value' => $this->centsToFloat((int) ($bkVal['active_value_cents'] ?? 0)),
                'cancelled_booking_value' => $this->centsToFloat((int) ($bkVal['cancelled_value_cents'] ?? 0)),
                'payment_count' => (int) ($row['completed_payment_count'] ?? 0),
                'refund_count' => (int) ($row['completed_refund_count'] ?? 0),
                'pending_entries_count' => (int) ($row['pending_count'] ?? 0),
                'failed_entries_count' => (int) ($row['failed_count'] ?? 0),
                'voided_entries_count' => (int) ($row['voided_count'] ?? 0),
            ],
            'by_payment_method' => $byMethod,
            'by_payment_status' => $byStatus,
            'trends' => $trends,
            'definitions' => [
                'net_collected' => 'Completed Payment entries minus Completed Refund entries within the selected paid_at period.',
                'outstanding_balance' => 'Sum of MAX(0, booking total_amount - all-time completed net collected) across non-Cancelled bookings dated in the selected period.',
                'gross_active_booking_value' => 'Contracted total_amount of non-Cancelled bookings; distinct from cash actually collected.',
            ],
        ];
    }

    /**
     * Booking analytics report with pagination, package filter, status filter, and date range.
     *
     * @return array<string, mixed>
     */
    public function getBookingsReport(
        string $from,
        string $to,
        bool $isDefaultPeriod,
        string $packageId,
        string $status,
        int $page,
        int $perPage
    ): array {
        $pdo = $this->database->getConnection();
        $where = ['b.booking_date >= :from', 'b.booking_date <= :to'];
        $params = [':from' => $from, ':to' => $to];

        if ($packageId !== '') {
            $where[] = 's.package_id = :package_id';
            $params[':package_id'] = $packageId;
        }
        if ($status !== '') {
            $where[] = 'b.booking_status = :status';
            $params[':status'] = $status;
        }
        $whereSql = ' WHERE ' . implode(' AND ', $where);

        $sumStmt = $pdo->prepare(
            "SELECT COUNT(*) AS total,
                    COALESCE(SUM(CASE WHEN b.booking_status = 'Pending' THEN 1 ELSE 0 END), 0) AS pending,
                    COALESCE(SUM(CASE WHEN b.booking_status = 'Confirmed' THEN 1 ELSE 0 END), 0) AS confirmed,
                    COALESCE(SUM(CASE WHEN b.booking_status = 'Completed' THEN 1 ELSE 0 END), 0) AS completed,
                    COALESCE(SUM(CASE WHEN b.booking_status = 'Cancelled' THEN 1 ELSE 0 END), 0) AS cancelled,
                    COALESCE(SUM(CASE WHEN b.booking_status <> 'Cancelled' THEN b.participants ELSE 0 END), 0) AS active_participants,
                    COALESCE(SUM(CASE WHEN b.booking_status = 'Cancelled' THEN b.participants ELSE 0 END), 0) AS cancelled_participants
             FROM bookings b
             INNER JOIN tour_schedules s ON s.id = b.schedule_id" . $whereSql
        );
        $sumStmt->execute($params);
        $sum = $sumStmt->fetch() ?: [];

        $trendStmt = $pdo->prepare(
            "SELECT DATE_FORMAT(b.booking_date, '%Y-%m') AS period_key,
                    COUNT(*) AS total,
                    COALESCE(SUM(CASE WHEN b.booking_status = 'Confirmed' THEN 1 ELSE 0 END), 0) AS confirmed,
                    COALESCE(SUM(CASE WHEN b.booking_status = 'Cancelled' THEN 1 ELSE 0 END), 0) AS cancelled,
                    COALESCE(SUM(CASE WHEN b.booking_status <> 'Cancelled' THEN b.participants ELSE 0 END), 0) AS participants
             FROM bookings b
             INNER JOIN tour_schedules s ON s.id = b.schedule_id" . $whereSql .
            ' GROUP BY period_key ORDER BY period_key ASC'
        );
        $trendStmt->execute($params);
        $trends = array_map(static fn(array $r): array => [
            'period' => (string) $r['period_key'],
            'total' => (int) $r['total'],
            'confirmed' => (int) $r['confirmed'],
            'cancelled' => (int) $r['cancelled'],
            'participants' => (int) $r['participants'],
        ], $trendStmt->fetchAll());

        $byPkgStmt = $pdo->prepare(
            "SELECT p.id AS package_id, p.name AS package_name,
                    COUNT(*) AS bookings_count,
                    COALESCE(SUM(CASE WHEN b.booking_status <> 'Cancelled' THEN b.participants ELSE 0 END), 0) AS active_participants,
                    COALESCE(SUM(CASE WHEN b.booking_status = 'Cancelled' THEN 1 ELSE 0 END), 0) AS cancelled_count
             FROM bookings b
             INNER JOIN tour_schedules s ON s.id = b.schedule_id
             INNER JOIN tour_packages p ON p.id = s.package_id" . $whereSql .
            ' GROUP BY p.id, p.name ORDER BY bookings_count DESC, p.name ASC'
        );
        $byPkgStmt->execute($params);
        $byPackage = array_map(static fn(array $r): array => [
            'package_id' => (string) $r['package_id'],
            'package_name' => (string) $r['package_name'],
            'bookings_count' => (int) $r['bookings_count'],
            'active_participants' => (int) $r['active_participants'],
            'cancelled_count' => (int) $r['cancelled_count'],
        ], $byPkgStmt->fetchAll());

        $bySchedStmt = $pdo->prepare(
            "SELECT s.id AS schedule_id, p.name AS package_name, s.departure_date,
                    COUNT(*) AS bookings_count,
                    COALESCE(SUM(CASE WHEN b.booking_status <> 'Cancelled' THEN b.participants ELSE 0 END), 0) AS active_participants
             FROM bookings b
             INNER JOIN tour_schedules s ON s.id = b.schedule_id
             INNER JOIN tour_packages p ON p.id = s.package_id" . $whereSql .
            ' GROUP BY s.id, p.name, s.departure_date ORDER BY s.departure_date ASC, s.id ASC'
        );
        $bySchedStmt->execute($params);
        $bySchedule = array_map(static fn(array $r): array => [
            'schedule_id' => (string) $r['schedule_id'],
            'package_name' => (string) $r['package_name'],
            'departure_date' => (string) $r['departure_date'],
            'bookings_count' => (int) $r['bookings_count'],
            'active_participants' => (int) $r['active_participants'],
        ], $bySchedStmt->fetchAll());

        // Paginated booking rows (omitting unnecessary private phone/email contact fields)
        $total = (int) ($sum['total'] ?? 0);
        $offset = ($page - 1) * $perPage;
        $listStmt = $pdo->prepare(
            "SELECT b.id, b.schedule_id, p.name AS package_name, b.booking_date,
                    b.participants, b.total_amount, b.booking_status, b.payment_status
             FROM bookings b
             INNER JOIN tour_schedules s ON s.id = b.schedule_id
             INNER JOIN tour_packages p ON p.id = s.package_id" . $whereSql .
            ' ORDER BY b.booking_date DESC, b.id ASC LIMIT :limit OFFSET :offset'
        );
        foreach ($params as $k => $v) {
            $listStmt->bindValue($k, $v, PDO::PARAM_STR);
        }
        $listStmt->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $listStmt->bindValue(':offset', $offset, PDO::PARAM_INT);
        $listStmt->execute();
        $items = array_map(static fn(array $r): array => [
            'id' => (string) $r['id'],
            'schedule_id' => (string) $r['schedule_id'],
            'package_name' => (string) $r['package_name'],
            'booking_date' => (string) $r['booking_date'],
            'participants' => (int) $r['participants'],
            'total_amount' => round((float) $r['total_amount'], 2),
            'booking_status' => (string) $r['booking_status'],
            'payment_status' => (string) $r['payment_status'],
        ], $listStmt->fetchAll());

        $totalPages = $total > 0 ? (int) ceil($total / $perPage) : 0;

        return [
            'period' => ['from' => $from, 'to' => $to, 'is_default' => $isDefaultPeriod],
            'summary' => [
                'total' => $total,
                'pending' => (int) ($sum['pending'] ?? 0),
                'confirmed' => (int) ($sum['confirmed'] ?? 0),
                'completed' => (int) ($sum['completed'] ?? 0),
                'cancelled' => (int) ($sum['cancelled'] ?? 0),
                'active_participants' => (int) ($sum['active_participants'] ?? 0),
                'cancelled_participants' => (int) ($sum['cancelled_participants'] ?? 0),
            ],
            'trends' => $trends,
            'by_package' => $byPackage,
            'by_schedule' => $bySchedule,
            'items' => $items,
            'pagination' => [
                'page' => $page,
                'per_page' => $perPage,
                'total' => $total,
                'total_pages' => $totalPages,
                'has_next' => $page < $totalPages,
                'has_prev' => $page > 1 && $totalPages > 0,
            ],
        ];
    }

    /**
     * Tour package performance report (includes packages with 0 bookings).
     *
     * @return array<string, mixed>
     */
    public function getPackagesReport(bool $includeFinancials, string $from, string $to, bool $isDefaultPeriod): array
    {
        $pdo = $this->database->getConnection();
        $today = date('Y-m-d');

        $sql = "SELECT p.id, p.name, p.status, p.price, p.duration_days,
                       (SELECT COUNT(*) FROM tour_schedules s WHERE s.package_id = p.id AND s.status = 'Upcoming' AND s.departure_date >= :today) AS upcoming_schedules,
                       (SELECT COALESCE(SUM(s.max_participants), 0) FROM tour_schedules s WHERE s.package_id = p.id AND s.status <> 'Cancelled') AS total_capacity,
                       COALESCE(bk.bookings_count, 0) AS bookings_count,
                       COALESCE(bk.active_bookings_count, 0) AS active_bookings_count,
                       COALESCE(bk.total_participants, 0) AS total_participants,
                       COALESCE(bk.gross_value_cents, 0) AS gross_value_cents,
                       COALESCE(pay.net_collected_cents, 0) AS net_collected_cents
                FROM tour_packages p
                LEFT JOIN (
                    SELECT s.package_id,
                           COUNT(*) AS bookings_count,
                           SUM(CASE WHEN b.booking_status <> 'Cancelled' THEN 1 ELSE 0 END) AS active_bookings_count,
                           SUM(CASE WHEN b.booking_status <> 'Cancelled' THEN b.participants ELSE 0 END) AS total_participants,
                           SUM(CASE WHEN b.booking_status <> 'Cancelled' THEN ROUND(b.total_amount * 100) ELSE 0 END) AS gross_value_cents
                    FROM bookings b
                    INNER JOIN tour_schedules s ON s.id = b.schedule_id
                    WHERE b.booking_date >= :bk_from AND b.booking_date <= :bk_to
                    GROUP BY s.package_id
                ) bk ON bk.package_id = p.id
                LEFT JOIN (
                    SELECT s.package_id,
                           SUM(CASE WHEN bp.payment_type = 'Payment' AND bp.payment_status = 'Completed' THEN ROUND(bp.amount * 100)
                                    WHEN bp.payment_type = 'Refund' AND bp.payment_status = 'Completed' THEN -ROUND(bp.amount * 100)
                                    ELSE 0 END) AS net_collected_cents
                    FROM booking_payments bp
                    INNER JOIN bookings b ON b.id = bp.booking_id
                    INNER JOIN tour_schedules s ON s.id = b.schedule_id
                    WHERE b.booking_date >= :pay_from AND b.booking_date <= :pay_to
                    GROUP BY s.package_id
                ) pay ON pay.package_id = p.id
                ORDER BY active_bookings_count DESC, p.name ASC";

        $stmt = $pdo->prepare($sql);
        $stmt->execute([
            ':today' => $today,
            ':bk_from' => $from,
            ':bk_to' => $to,
            ':pay_from' => $from,
            ':pay_to' => $to,
        ]);

        $items = array_map(function (array $r) use ($includeFinancials): array {
            $capacity = (int) $r['total_capacity'];
            $pax = (int) $r['total_participants'];
            $entry = [
                'package_id' => (string) $r['id'],
                'package_name' => (string) $r['name'],
                'status' => (string) $r['status'],
                'duration_days' => (int) $r['duration_days'],
                'bookings_count' => (int) $r['bookings_count'],
                'active_bookings_count' => (int) $r['active_bookings_count'],
                'total_participants' => $pax,
                'upcoming_schedules' => (int) $r['upcoming_schedules'],
                'total_capacity' => $capacity,
                'occupancy_percent' => $capacity > 0 ? round(($pax / $capacity) * 100, 1) : 0.0,
            ];
            if ($includeFinancials) {
                $entry['gross_booking_value'] = $this->centsToFloat((int) $r['gross_value_cents']);
                $entry['net_collected'] = $this->centsToFloat((int) $r['net_collected_cents']);
            }
            return $entry;
        }, $stmt->fetchAll());

        return [
            'period' => ['from' => $from, 'to' => $to, 'is_default' => $isDefaultPeriod],
            'items' => $items,
        ];
    }

    /**
     * Schedule occupancy report using authoritative non-cancelled booking counts.
     *
     * @return array<string, mixed>
     */
    public function getOccupancyReport(
        bool $isGuideScoped,
        ?string $guideId,
        string $from,
        string $to,
        bool $isDefaultPeriod
    ): array {
        $pdo = $this->database->getConnection();
        if ($isGuideScoped && ($guideId === null || $guideId === '')) {
            return ['period' => ['from' => $from, 'to' => $to, 'is_default' => $isDefaultPeriod], 'items' => []];
        }

        $where = ['s.departure_date >= :from', 's.departure_date <= :to'];
        $params = [':from' => $from, ':to' => $to];
        if ($isGuideScoped) {
            $where[] = 's.guide_id = :guide_id';
            $params[':guide_id'] = $guideId;
        }

        $sql = "SELECT s.id AS schedule_id, p.name AS package_name, g.full_name AS guide_name,
                       s.departure_date, s.return_date, s.status, s.max_participants,
                       COALESCE((SELECT SUM(CASE WHEN b.booking_status <> 'Cancelled' THEN b.participants ELSE 0 END)
                                 FROM bookings b WHERE b.schedule_id = s.id), 0) AS booked_participants
                FROM tour_schedules s
                INNER JOIN tour_packages p ON p.id = s.package_id
                INNER JOIN tour_guides g ON g.id = s.guide_id
                WHERE " . implode(' AND ', $where) .
            ' ORDER BY s.departure_date ASC, s.id ASC';

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);

        $items = array_map(static function (array $r): array {
            $max = (int) $r['max_participants'];
            $booked = (int) $r['booked_participants'];
            $available = max(0, $max - $booked);
            $pct = $max > 0 ? round(($booked / $max) * 100, 1) : 0.0;
            return [
                'schedule_id' => (string) $r['schedule_id'],
                'package_name' => (string) $r['package_name'],
                'guide_name' => (string) $r['guide_name'],
                'departure_date' => (string) $r['departure_date'],
                'return_date' => (string) $r['return_date'],
                'status' => (string) $r['status'],
                'max_participants' => $max,
                'booked_participants' => $booked,
                'available_spaces' => $available,
                'occupancy_percent' => $pct,
            ];
        }, $stmt->fetchAll());

        return [
            'period' => ['from' => $from, 'to' => $to, 'is_default' => $isDefaultPeriod],
            'items' => $items,
        ];
    }

    /**
     * Tour guide operational performance report (NO private contact info, NO ratings).
     *
     * @return array<string, mixed>
     */
    public function getGuidesReport(
        bool $isGuideScoped,
        ?string $guideId,
        string $from,
        string $to,
        bool $isDefaultPeriod
    ): array {
        $pdo = $this->database->getConnection();
        if ($isGuideScoped && ($guideId === null || $guideId === '')) {
            return ['period' => ['from' => $from, 'to' => $to, 'is_default' => $isDefaultPeriod], 'items' => []];
        }

        $where = [];
        $params = [':s_from' => $from, ':s_to' => $to];
        if ($isGuideScoped) {
            $where[] = 'g.id = :guide_id';
            $params[':guide_id'] = $guideId;
        }
        $whereSql = $where !== [] ? ' WHERE ' . implode(' AND ', $where) : '';

        $sql = "SELECT g.id AS guide_id, g.full_name, g.status, g.availability,
                       COUNT(s.id) AS assigned_schedules,
                       COALESCE(SUM(CASE WHEN s.status = 'Completed' THEN 1 ELSE 0 END), 0) AS completed_schedules,
                       COALESCE(SUM(CASE WHEN s.status = 'Upcoming' THEN 1 ELSE 0 END), 0) AS upcoming_schedules,
                       COALESCE(SUM(CASE WHEN s.status = 'Ongoing' THEN 1 ELSE 0 END), 0) AS ongoing_schedules,
                       COALESCE(SUM(COALESCE(sb.active_pax, 0)), 0) AS associated_participants
                FROM tour_guides g
                LEFT JOIN tour_schedules s
                    ON s.guide_id = g.id
                    AND s.departure_date >= :s_from
                    AND s.departure_date <= :s_to
                LEFT JOIN (
                    SELECT schedule_id,
                           SUM(CASE WHEN booking_status <> 'Cancelled' THEN participants ELSE 0 END) AS active_pax
                    FROM bookings
                    GROUP BY schedule_id
                ) sb ON sb.schedule_id = s.id"
            . $whereSql
            . ' GROUP BY g.id, g.full_name, g.status, g.availability ORDER BY assigned_schedules DESC, g.full_name ASC';

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);

        $items = array_map(static fn(array $r): array => [
            'guide_id' => (string) $r['guide_id'],
            'full_name' => (string) $r['full_name'],
            'status' => (string) $r['status'],
            'availability' => (string) $r['availability'],
            'assigned_schedules' => (int) $r['assigned_schedules'],
            'completed_schedules' => (int) $r['completed_schedules'],
            'upcoming_schedules' => (int) $r['upcoming_schedules'],
            'ongoing_schedules' => (int) $r['ongoing_schedules'],
            'associated_participants' => (int) $r['associated_participants'],
        ], $stmt->fetchAll());

        return [
            'period' => ['from' => $from, 'to' => $to, 'is_default' => $isDefaultPeriod],
            'items' => $items,
        ];
    }

    /**
     * @return array<string, float>
     */
    private function computeAllTimeFinancialSummary(PDO $pdo): array
    {
        $row = $pdo->query(
            "SELECT
                COALESCE(SUM(CASE WHEN payment_type = 'Payment' AND payment_status = 'Completed' THEN ROUND(amount * 100) ELSE 0 END), 0) AS gross_payments_cents,
                COALESCE(SUM(CASE WHEN payment_type = 'Refund' AND payment_status = 'Completed' THEN ROUND(amount * 100) ELSE 0 END), 0) AS gross_refunds_cents
             FROM booking_payments"
        )->fetch() ?: [];

        $grossPaymentsCents = (int) ($row['gross_payments_cents'] ?? 0);
        $grossRefundsCents = (int) ($row['gross_refunds_cents'] ?? 0);
        $outstandingCents = $this->computeOutstandingBalanceCents($pdo, null, null);

        return [
            'gross_completed_payments' => $this->centsToFloat($grossPaymentsCents),
            'completed_refunds_total' => $this->centsToFloat($grossRefundsCents),
            'net_collected' => $this->centsToFloat($grossPaymentsCents - $grossRefundsCents),
            'outstanding_balance' => $this->centsToFloat($outstandingCents),
        ];
    }

    /**
     * Computes authoritative outstanding balance per non-Cancelled booking in integer cents.
     */
    private function computeOutstandingBalanceCents(PDO $pdo, ?string $from, ?string $to): int
    {
        $where = ["b.booking_status <> 'Cancelled'"];
        $params = [];
        if ($from !== null && $to !== null) {
            $where[] = 'b.booking_date >= :from AND b.booking_date <= :to';
            $params[':from'] = $from;
            $params[':to'] = $to;
        }

        $sql = "SELECT COALESCE(SUM(GREATEST(0,
                    ROUND(b.total_amount * 100) - COALESCE(pay.net_cents, 0)
                )), 0) AS outstanding_cents
                FROM bookings b
                LEFT JOIN (
                    SELECT booking_id,
                           SUM(CASE WHEN payment_type = 'Payment' AND payment_status = 'Completed' THEN ROUND(amount * 100)
                                    WHEN payment_type = 'Refund' AND payment_status = 'Completed' THEN -ROUND(amount * 100)
                                    ELSE 0 END) AS net_cents
                    FROM booking_payments
                    GROUP BY booking_id
                ) pay ON pay.booking_id = b.id
                WHERE " . implode(' AND ', $where);

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        return (int) $stmt->fetchColumn();
    }

    private function centsToFloat(int $cents): float
    {
        return round($cents / 100, 2);
    }
}
