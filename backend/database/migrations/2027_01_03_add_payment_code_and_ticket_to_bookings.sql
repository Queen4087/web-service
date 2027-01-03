-- ============================================================================
-- Migration: 2027_01_03_add_payment_code_and_ticket_to_bookings.sql
-- Purpose: Add nullable unique `payment_code`, `ticket_number`, and
--          `ticket_issued_at` columns to `bookings` to support tourist
--          online payment by code, automatic confirmation, and ticket issue.
-- Idempotency: Safe to execute multiple times on MariaDB 10.4+ and MySQL 8.0+.
-- ============================================================================

USE `group5_tour_management`;

-- 1. Add nullable `payment_code` column if missing
SET @has_col_pay_code := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'bookings'
      AND COLUMN_NAME = 'payment_code'
);
SET @sql_add_pay_code := IF(
    @has_col_pay_code = 0,
    'ALTER TABLE `bookings` ADD COLUMN `payment_code` VARCHAR(32) NULL AFTER `payment_status`',
    'SELECT ''Column bookings.payment_code already exists'' AS migration_info'
);
PREPARE stmt_pc FROM @sql_add_pay_code;
EXECUTE stmt_pc;
DEALLOCATE PREPARE stmt_pc;

-- 2. Add unique index `uq_bookings_payment_code` if missing
SET @has_uq_pay_code := (
    SELECT COUNT(*)
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'bookings'
      AND INDEX_NAME = 'uq_bookings_payment_code'
);
SET @sql_uq_pay_code := IF(
    @has_uq_pay_code = 0,
    'ALTER TABLE `bookings` ADD CONSTRAINT `uq_bookings_payment_code` UNIQUE (`payment_code`)',
    'SELECT ''Constraint uq_bookings_payment_code already exists'' AS migration_info'
);
PREPARE stmt_uq_pc FROM @sql_uq_pay_code;
EXECUTE stmt_uq_pc;
DEALLOCATE PREPARE stmt_uq_pc;

-- 3. Add nullable `ticket_number` column if missing
SET @has_col_ticket := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'bookings'
      AND COLUMN_NAME = 'ticket_number'
);
SET @sql_add_ticket := IF(
    @has_col_ticket = 0,
    'ALTER TABLE `bookings` ADD COLUMN `ticket_number` VARCHAR(32) NULL AFTER `payment_code`',
    'SELECT ''Column bookings.ticket_number already exists'' AS migration_info'
);
PREPARE stmt_tkt FROM @sql_add_ticket;
EXECUTE stmt_tkt;
DEALLOCATE PREPARE stmt_tkt;

-- 4. Add unique index `uq_bookings_ticket_number` if missing
SET @has_uq_ticket := (
    SELECT COUNT(*)
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'bookings'
      AND INDEX_NAME = 'uq_bookings_ticket_number'
);
SET @sql_uq_ticket := IF(
    @has_uq_ticket = 0,
    'ALTER TABLE `bookings` ADD CONSTRAINT `uq_bookings_ticket_number` UNIQUE (`ticket_number`)',
    'SELECT ''Constraint uq_bookings_ticket_number already exists'' AS migration_info'
);
PREPARE stmt_uq_tkt FROM @sql_uq_ticket;
EXECUTE stmt_uq_tkt;
DEALLOCATE PREPARE stmt_uq_tkt;

-- 5. Add nullable `ticket_issued_at` column if missing
SET @has_col_issued := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'bookings'
      AND COLUMN_NAME = 'ticket_issued_at'
);
SET @sql_add_issued := IF(
    @has_col_issued = 0,
    'ALTER TABLE `bookings` ADD COLUMN `ticket_issued_at` DATETIME NULL AFTER `ticket_number`',
    'SELECT ''Column bookings.ticket_issued_at already exists'' AS migration_info'
);
PREPARE stmt_iss FROM @sql_add_issued;
EXECUTE stmt_iss;
DEALLOCATE PREPARE stmt_iss;

-- 6. Backfill payment codes for existing unpaid tourist bookings that lack one
UPDATE `bookings`
SET `payment_code` = CONCAT(
    'PAY-',
    UPPER(SUBSTRING(MD5(CONCAT(id, '-G5A')), 1, 4)),
    '-',
    UPPER(SUBSTRING(MD5(CONCAT(id, '-G5B')), 1, 4))
)
WHERE `tourist_id` IS NOT NULL
  AND `payment_code` IS NULL
  AND `booking_status` IN ('Pending', 'Confirmed')
  AND `payment_status` IN ('Unpaid', 'Partially Paid');
