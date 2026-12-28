-- ============================================================================
-- Migration: 2026_12_28_create_tourists_table.sql (Milestone 20)
-- Purpose: Safely add the dedicated `tourists` table to existing databases
--          without modifying `users`, `bookings`, or any seeded data.
-- Idempotency: Safe to execute multiple times (`CREATE TABLE IF NOT EXISTS`).
-- Compatible with MySQL 8.0+ and XAMPP MariaDB 10.4+.
-- ============================================================================

USE `group5_tour_management`;

CREATE TABLE IF NOT EXISTS `tourists` (
    `id` VARCHAR(64) NOT NULL,
    `full_name` VARCHAR(120) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `phone` VARCHAR(40) NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `status` ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
    `session_version` INT UNSIGNED NOT NULL DEFAULT 1,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT `pk_tourists` PRIMARY KEY (`id`),
    CONSTRAINT `uq_tourists_email` UNIQUE (`email`),
    INDEX `idx_tourists_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
