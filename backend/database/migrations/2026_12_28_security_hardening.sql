-- ============================================================================
-- Migration: 2026_12_28_security_hardening.sql (Milestone 25 Stage B)
-- Purpose:
--   1. Add `users.session_version INT UNSIGNED NOT NULL DEFAULT 1` for staff
--      cross-device session revocation (password change, role change, deactivation).
--   2. Create `login_attempts` fixed-window counter table for independent staff
--      and tourist login rate limiting (zero plaintext emails or passwords).
-- Idempotency: Safe to execute multiple times on MariaDB 10.4+ and MySQL 8.0+.
-- ============================================================================

USE `group5_tour_management`;

-- 1. Add `users.session_version` column if missing
SET @has_users_sv := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'users'
      AND COLUMN_NAME = 'session_version'
);
SET @sql_add_users_sv := IF(
    @has_users_sv = 0,
    'ALTER TABLE `users` ADD COLUMN `session_version` INT UNSIGNED NOT NULL DEFAULT 1 AFTER `status`',
    'SELECT ''Column users.session_version already exists'' AS migration_info'
);
PREPARE stmt_users_sv FROM @sql_add_users_sv;
EXECUTE stmt_users_sv;
DEALLOCATE PREPARE stmt_users_sv;

-- 2. Create `login_attempts` fixed-window counter table if missing
CREATE TABLE IF NOT EXISTS `login_attempts` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `scope` ENUM('staff', 'tourist') NOT NULL,
    `ip_address` VARCHAR(45) NOT NULL,
    `email_hash` VARCHAR(64) NOT NULL,
    `attempts` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
    `window_started_at` DATETIME NOT NULL,
    `window_expires_at` DATETIME NOT NULL,
    `locked_until` DATETIME NULL,
    CONSTRAINT `pk_login_attempts` PRIMARY KEY (`id`),
    CONSTRAINT `uq_login_attempts_key` UNIQUE (`scope`, `ip_address`, `email_hash`),
    INDEX `idx_login_attempts_expires` (`window_expires_at`),
    INDEX `idx_login_attempts_locked` (`locked_until`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
