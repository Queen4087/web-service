-- ============================================================================
-- Migration: 2026_12_28_add_tourist_id_to_bookings.sql (Milestone 21)
-- Purpose: Safely add nullable `tourist_id` column, index, and foreign key
--          referencing `tourists(id)` (ON DELETE SET NULL) to `bookings`
--          without modifying or dropping existing booking records.
-- Prerequisite: Run `2026_12_28_create_tourists_table.sql` first.
-- Idempotency: Safe to execute multiple times on MariaDB 10.4+ and MySQL 8.0+.
-- ============================================================================

USE `group5_tour_management`;

-- 1. Add nullable `tourist_id` column if missing
SET @has_col := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'bookings'
      AND COLUMN_NAME = 'tourist_id'
);
SET @sql_add_col := IF(
    @has_col = 0,
    'ALTER TABLE `bookings` ADD COLUMN `tourist_id` VARCHAR(64) NULL AFTER `schedule_id`',
    'SELECT ''Column bookings.tourist_id already exists'' AS migration_info'
);
PREPARE stmt_col FROM @sql_add_col;
EXECUTE stmt_col;
DEALLOCATE PREPARE stmt_col;

-- 2. Add composite index `idx_bookings_tourist_status` if missing
SET @has_idx := (
    SELECT COUNT(*)
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'bookings'
      AND INDEX_NAME = 'idx_bookings_tourist_status'
);
SET @sql_add_idx := IF(
    @has_idx = 0,
    'ALTER TABLE `bookings` ADD INDEX `idx_bookings_tourist_status` (`tourist_id`, `booking_status`)',
    'SELECT ''Index idx_bookings_tourist_status already exists'' AS migration_info'
);
PREPARE stmt_idx FROM @sql_add_idx;
EXECUTE stmt_idx;
DEALLOCATE PREPARE stmt_idx;

-- 3. Add foreign key `fk_bookings_tourist` if missing
SET @has_fk := (
    SELECT COUNT(*)
    FROM information_schema.TABLE_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE()
      AND TABLE_NAME = 'bookings'
      AND CONSTRAINT_NAME = 'fk_bookings_tourist'
      AND CONSTRAINT_TYPE = 'FOREIGN KEY'
);
SET @sql_add_fk := IF(
    @has_fk = 0,
    'ALTER TABLE `bookings` ADD CONSTRAINT `fk_bookings_tourist` FOREIGN KEY (`tourist_id`) REFERENCES `tourists` (`id`) ON DELETE SET NULL ON UPDATE CASCADE',
    'SELECT ''Foreign key fk_bookings_tourist already exists'' AS migration_info'
);
PREPARE stmt_fk FROM @sql_add_fk;
EXECUTE stmt_fk;
DEALLOCATE PREPARE stmt_fk;
