-- ============================================================================
-- Group 5 Tour Management System — MySQL Database Schema (Milestone 11)
-- Engine: InnoDB | Character Set: utf8mb4 | Collation: utf8mb4_unicode_ci
-- Compatible with MySQL 8.0+ and XAMPP MariaDB 10.4+
-- ============================================================================

CREATE DATABASE IF NOT EXISTS `group5_tour_management`
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE `group5_tour_management`;

-- ----------------------------------------------------------------------------
-- 1. Staff Users (Authentication & RBAC accounts — separate from guide profile)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `users` (
    `id` VARCHAR(64) NOT NULL,
    `full_name` VARCHAR(120) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `role` ENUM('Admin', 'Manager', 'Tour Guide') NOT NULL DEFAULT 'Tour Guide',
    `status` ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
    `session_version` INT UNSIGNED NOT NULL DEFAULT 1,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT `pk_users` PRIMARY KEY (`id`),
    CONSTRAINT `uq_users_email` UNIQUE (`email`),
    INDEX `idx_users_role_status` (`role`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 2. Destinations
-- Package counts are derived via COUNT() from package_destinations (3NF).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `destinations` (
    `id` VARCHAR(64) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `city` VARCHAR(120) NOT NULL,
    `region` VARCHAR(120) NOT NULL,
    `short_description` VARCHAR(500) NOT NULL,
    `full_description` TEXT NOT NULL,
    `image_path` VARCHAR(255) NOT NULL,
    `image_alt` VARCHAR(255) NULL,
    `status` ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT `pk_destinations` PRIMARY KEY (`id`),
    CONSTRAINT `uq_destinations_name_region` UNIQUE (`name`, `region`),
    INDEX `idx_destinations_region` (`region`),
    INDEX `idx_destinations_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 3. Tour Packages
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `tour_packages` (
    `id` VARCHAR(64) NOT NULL,
    `name` VARCHAR(180) NOT NULL,
    `short_description` VARCHAR(500) NOT NULL,
    `full_description` TEXT NOT NULL,
    `cover_image` VARCHAR(255) NOT NULL,
    `duration_days` SMALLINT UNSIGNED NOT NULL,
    `price` DECIMAL(10, 2) NOT NULL,
    `max_participants` SMALLINT UNSIGNED NOT NULL,
    `status` ENUM('Draft', 'Active', 'Inactive') NOT NULL DEFAULT 'Draft',
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT `pk_tour_packages` PRIMARY KEY (`id`),
    CONSTRAINT `uq_tour_packages_name` UNIQUE (`name`),
    CONSTRAINT `chk_tour_packages_duration` CHECK (`duration_days` >= 1),
    CONSTRAINT `chk_tour_packages_price` CHECK (`price` >= 0),
    CONSTRAINT `chk_tour_packages_capacity` CHECK (`max_participants` >= 1),
    INDEX `idx_tour_packages_status` (`status`),
    INDEX `idx_tour_packages_duration` (`duration_days`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 4. Package <-> Destinations (Many-to-Many Join Table)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `package_destinations` (
    `package_id` VARCHAR(64) NOT NULL,
    `destination_id` VARCHAR(64) NOT NULL,
    `stop_order` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT `pk_package_destinations` PRIMARY KEY (`package_id`, `destination_id`),
    CONSTRAINT `chk_pkg_dest_order` CHECK (`stop_order` >= 1),
    CONSTRAINT `fk_pkg_dest_package`
        FOREIGN KEY (`package_id`) REFERENCES `tour_packages` (`id`)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `fk_pkg_dest_destination`
        FOREIGN KEY (`destination_id`) REFERENCES `destinations` (`id`)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    INDEX `idx_pkg_dest_destination` (`destination_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 5. Package Itineraries (Justified 3NF child table for day-by-day plans)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `package_itineraries` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `package_id` VARCHAR(64) NOT NULL,
    `day_number` SMALLINT UNSIGNED NOT NULL,
    `title` VARCHAR(180) NOT NULL,
    `description` TEXT NOT NULL,
    `destination_id` VARCHAR(64) NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT `pk_package_itineraries` PRIMARY KEY (`id`),
    CONSTRAINT `uq_pkg_itinerary_day` UNIQUE (`package_id`, `day_number`),
    CONSTRAINT `chk_pkg_itinerary_day_num` CHECK (`day_number` >= 1),
    CONSTRAINT `fk_pkg_itinerary_package`
        FOREIGN KEY (`package_id`) REFERENCES `tour_packages` (`id`)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `fk_pkg_itinerary_destination`
        FOREIGN KEY (`destination_id`) REFERENCES `destinations` (`id`)
        ON DELETE SET NULL ON UPDATE CASCADE,
    INDEX `idx_pkg_itinerary_destination` (`destination_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 6. Tour Guides (Professional profiles linked optionally to a staff user)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `tour_guides` (
    `id` VARCHAR(64) NOT NULL,
    `user_id` VARCHAR(64) NULL,
    `full_name` VARCHAR(150) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `phone` VARCHAR(40) NOT NULL,
    `profile_image` VARCHAR(255) NULL,
    `bio` TEXT NOT NULL,
    `years_experience` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    `languages_json` JSON NOT NULL,
    `specialties_json` JSON NOT NULL,
    `certifications` VARCHAR(500) NULL,
    `availability` ENUM('Available', 'On Tour', 'Unavailable') NOT NULL DEFAULT 'Available',
    `status` ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT `pk_tour_guides` PRIMARY KEY (`id`),
    CONSTRAINT `uq_tour_guides_user` UNIQUE (`user_id`),
    CONSTRAINT `uq_tour_guides_email` UNIQUE (`email`),
    CONSTRAINT `fk_tour_guides_user`
        FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
        ON DELETE SET NULL ON UPDATE CASCADE,
    INDEX `idx_tour_guides_status_availability` (`status`, `availability`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 7. Tour Schedules (Scheduled departures linking a package and a guide)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `tour_schedules` (
    `id` VARCHAR(64) NOT NULL,
    `package_id` VARCHAR(64) NOT NULL,
    `guide_id` VARCHAR(64) NOT NULL,
    `departure_date` DATE NOT NULL,
    `return_date` DATE NOT NULL,
    `max_participants` SMALLINT UNSIGNED NOT NULL,
    `booked_participants` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    `status` ENUM('Upcoming', 'Ongoing', 'Completed', 'Cancelled') NOT NULL DEFAULT 'Upcoming',
    `notes` TEXT NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT `pk_tour_schedules` PRIMARY KEY (`id`),
    CONSTRAINT `chk_schedules_dates` CHECK (`return_date` >= `departure_date`),
    CONSTRAINT `chk_schedules_max_participants` CHECK (`max_participants` >= 1),
    CONSTRAINT `chk_schedules_booked_range` CHECK (`booked_participants` <= `max_participants`),
    CONSTRAINT `fk_schedules_package`
        FOREIGN KEY (`package_id`) REFERENCES `tour_packages` (`id`)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `fk_schedules_guide`
        FOREIGN KEY (`guide_id`) REFERENCES `tour_guides` (`id`)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    INDEX `idx_schedules_package` (`package_id`),
    INDEX `idx_schedules_guide_dates` (`guide_id`, `departure_date`, `return_date`),
    INDEX `idx_schedules_status_departure` (`status`, `departure_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 8. Tourists (Separate customer accounts — isolated from staff `users`)
-- `session_version` enables immediate cross-device revocation on password change.
-- Created before `bookings` so `bookings.tourist_id` FK resolves cleanly.
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 11. Login Attempts (Fixed-window counter for staff & tourist rate limiting)
-- Stores SHA-256 email hashes (or '__IP__' sentinel for IP-wide counters).
-- Zero plaintext email addresses or passwords are ever stored here.
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 9. Bookings (Customer reservations linked to scheduled tours)
-- `tourist_id` is nullable to support staff/walk-in bookings (`NULL`).
-- Paid amounts & refunds are tracked in booking_payments for full auditability.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `bookings` (
    `id` VARCHAR(64) NOT NULL,
    `schedule_id` VARCHAR(64) NOT NULL,
    `tourist_id` VARCHAR(64) NULL,
    `customer_name` VARCHAR(150) NOT NULL,
    `customer_email` VARCHAR(191) NOT NULL,
    `customer_phone` VARCHAR(40) NOT NULL,
    `participants` SMALLINT UNSIGNED NOT NULL,
    `booking_date` DATE NOT NULL,
    `unit_price` DECIMAL(10, 2) NOT NULL,
    `total_amount` DECIMAL(10, 2) NOT NULL,
    `booking_status` ENUM('Pending', 'Confirmed', 'Completed', 'Cancelled') NOT NULL DEFAULT 'Pending',
    `payment_status` ENUM('Unpaid', 'Partially Paid', 'Paid', 'Refunded') NOT NULL DEFAULT 'Unpaid',
    `payment_code` VARCHAR(32) NULL,
    `ticket_number` VARCHAR(32) NULL,
    `ticket_issued_at` DATETIME NULL,
    `notes` TEXT NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT `pk_bookings` PRIMARY KEY (`id`),
    CONSTRAINT `uq_bookings_payment_code` UNIQUE (`payment_code`),
    CONSTRAINT `uq_bookings_ticket_number` UNIQUE (`ticket_number`),
    CONSTRAINT `chk_bookings_participants` CHECK (`participants` >= 1),
    CONSTRAINT `chk_bookings_unit_price` CHECK (`unit_price` >= 0),
    CONSTRAINT `chk_bookings_total_amount` CHECK (`total_amount` >= 0),
    CONSTRAINT `fk_bookings_schedule`
        FOREIGN KEY (`schedule_id`) REFERENCES `tour_schedules` (`id`)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `fk_bookings_tourist`
        FOREIGN KEY (`tourist_id`) REFERENCES `tourists` (`id`)
        ON DELETE SET NULL ON UPDATE CASCADE,
    INDEX `idx_bookings_schedule_status` (`schedule_id`, `booking_status`),
    INDEX `idx_bookings_tourist_status` (`tourist_id`, `booking_status`),
    INDEX `idx_bookings_email` (`customer_email`),
    INDEX `idx_bookings_date` (`booking_date`),
    INDEX `idx_bookings_payment_status` (`payment_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 10. Booking Payments (Normalized payment & refund ledger per booking)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `booking_payments` (
    `id` VARCHAR(64) NOT NULL,
    `booking_id` VARCHAR(64) NOT NULL,
    `transaction_reference` VARCHAR(100) NOT NULL,
    `amount` DECIMAL(10, 2) NOT NULL,
    `payment_type` ENUM('Payment', 'Refund') NOT NULL DEFAULT 'Payment',
    `payment_method` ENUM('Cash', 'Bank Transfer', 'Mobile Money', 'Card', 'Other') NOT NULL DEFAULT 'Bank Transfer',
    `payment_status` ENUM('Pending', 'Completed', 'Failed', 'Voided') NOT NULL DEFAULT 'Completed',
    `paid_at` DATETIME NOT NULL,
    `recorded_by_user_id` VARCHAR(64) NULL,
    `notes` VARCHAR(500) NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT `pk_booking_payments` PRIMARY KEY (`id`),
    CONSTRAINT `uq_payments_txn_ref` UNIQUE (`transaction_reference`),
    CONSTRAINT `chk_payments_amount_positive` CHECK (`amount` > 0),
    CONSTRAINT `fk_payments_booking`
        FOREIGN KEY (`booking_id`) REFERENCES `bookings` (`id`)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `fk_payments_recorded_by`
        FOREIGN KEY (`recorded_by_user_id`) REFERENCES `users` (`id`)
        ON DELETE SET NULL ON UPDATE CASCADE,
    INDEX `idx_payments_booking` (`booking_id`),
    INDEX `idx_payments_type_status` (`payment_type`, `payment_status`),
    INDEX `idx_payments_paid_at` (`paid_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
