# Group 5 Tour Management — PHP REST API & MySQL Foundation

This directory contains the plain PHP 8+ REST API foundation (Milestone 10) and the normalized MySQL/MariaDB database layer (Milestone 11). No frameworks or Composer dependencies are used.

## Requirements
- PHP **8.0+** with `pdo_mysql` enabled (tested on XAMPP PHP **8.2.12**)
- MySQL **8.0+** or MariaDB **10.4+** (tested on XAMPP MariaDB **10.4.32**)
- Apache with `mod_rewrite` enabled (included in XAMPP) — or PHP's built-in development server

## Folder Structure

```text
backend/
├── .htaccess                        # Protects internal directories & dotfiles from direct access
├── .env.example                     # Example environment variables (copy to .env locally)
├── config/
│   └── app.php                      # .env loader, app, CORS, logging & MySQL DB config
├── database/
│   ├── migrations/
│   │   ├── 2026_12_28_create_tourists_table.sql      # Idempotent migration for existing DBs (Milestone 20)
│   │   └── 2026_12_28_add_tourist_id_to_bookings.sql # Nullable bookings.tourist_id + FK/index (Milestone 21)
│   ├── schema.sql                   # Normalized InnoDB utf8mb4 schema (10 tables)
│   └── seed.sql                     # Idempotent Ethiopian tourism demo seed data (bcrypt hashes)
├── app/
│   ├── Core/
│   │   ├── Request.php              # HTTP request wrapper (method, path, query, headers, JSON body)
│   │   ├── Response.php             # Standardized JSON response envelope
│   │   ├── Router.php               # Route registration, {param} matching, 404 & 405 handling
│   │   ├── Database.php             # Reusable PDO MySQL manager (ERRMODE_EXCEPTION, utf8mb4)
│   │   ├── Permissions.php          # Centralized server-side RBAC matrix
│   │   ├── SessionManager.php       # Hardened PHP session & expiration manager
│   │   └── Validator.php            # Reusable input validator
│   ├── Controllers/
│   │   ├── AuthController.php       # Staff login, logout, me, permissions & RBAC check endpoints
│   │   ├── BookingController.php    # Bookings, Pricing, Capacity Sync & Audit API (Milestone 17)
│   │   ├── DestinationController.php # Destinations Management CRUD API (Milestone 13)
│   │   ├── HealthController.php     # GET /api/v1/health controller
│   │   ├── PaymentController.php    # Immutable Payments & Refunds Ledger API (Milestone 18)
│   │   ├── PublicCatalogController.php # Anonymous Read-Only Public Catalog API (Milestone 22B)
│   │   ├── ReportController.php     # Read-Only Dashboard & Reports API (Milestone 23)
│   │   ├── TourGuideController.php  # Tour Guides & User-Link CRUD API (Milestone 15)
│   │   ├── TouristAuthController.php # Separate Tourist Auth & Profile API (Milestone 20)
│   │   ├── TouristBookingController.php # Tourist Self-Service Bookings & Cancellation API (Milestone 21)
│   │   ├── TourPackageController.php # Tour Packages, Destinations & Itineraries API (Milestone 14)
│   │   ├── TourScheduleController.php # Tour Scheduling, Overlap & Capacity API (Milestone 16)
│   │   └── UserController.php       # Admin-Only Staff Accounts & Deactivation API (Milestone 19)
│   ├── Middleware/
│   │   ├── AuthMiddleware.php       # Staff session authentication guard (HTTP 401)
│   │   ├── CorsMiddleware.php       # Explicit origin CORS allowlist + OPTIONS preflight
│   │   ├── RoleMiddleware.php       # Server-side role & permission guard (HTTP 403)
│   │   └── TouristAuthMiddleware.php # Tourist session + session_version guard (HTTP 401)
│   ├── Services/
│   │   ├── AuthService.php          # Staff PDO credential verification & session hydration
│   │   ├── ReportService.php        # Read-only integer-cent reporting & analytics queries (Milestone 23)
│   │   └── TouristAuthService.php   # Tourist PDO auth, profile & cross-device revocation
│   └── Routes/
│       └── api.php                  # Central /api/v1 route definitions
├── public/
│   ├── .htaccess                    # Front-controller Apache rewrite rules
│   └── index.php                    # Single public API entry point
├── storage/
│   └── logs/
│       └── .gitkeep                 # Runtime error log destination (api.log ignored by Git)
├── tests/
│   ├── run_tests.php                # CLI unit tests for core API classes
│   └── database_tests.php           # Live MySQL/MariaDB PDO & constraint integration tests
└── README.md
```

## MySQL Database Setup (XAMPP)

### 1. Start MySQL in XAMPP
Open the **XAMPP Control Panel** and click **Start** next to **MySQL** (and **Apache** if you want phpMyAdmin or Apache API URLs).

### 2. Create the Database & Import `schema.sql`
Using the XAMPP MySQL CLI (PowerShell):

```powershell
# Creates `group5_tour_management` and all 9 InnoDB utf8mb4 tables
Get-Content backend\database\schema.sql -Raw | C:\xampp\mysql\bin\mysql.exe -u root
```

Or via **phpMyAdmin** (`http://localhost/phpmyadmin`): open the **Import** tab, select `backend/database/schema.sql`, and click **Import**.

### 3. Import `seed.sql` (Reproducible Demo Data)
```powershell
Get-Content backend\database\seed.sql -Raw | C:\xampp\mysql\bin\mysql.exe -u root
```

> **Idempotency Note:** `seed.sql` uses `INSERT ... ON DUPLICATE KEY UPDATE` inside a transaction, so running it repeatedly updates existing seed records in place without creating duplicates.
> **Security Note:** All seeded staff user passwords use distinct PHP `password_hash()` bcrypt hashes (cost 10) — no plaintext passwords are stored. Rotate passwords before any real deployment.

### 4. Configure Local Database Credentials
Copy `backend/.env.example` to `backend/.env` (which is ignored by Git) and set your local MySQL credentials:

```env
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=group5_tour_management
DB_USERNAME=root
DB_PASSWORD=
DB_CHARSET=utf8mb4
```

Key non-DB settings:
- `APP_DEBUG=false` (default): prevents stack traces and exception details from leaking in API responses.
- `CORS_ALLOWED_ORIGINS`: comma-separated explicit origin allowlist (`*` is ignored to prevent unsafe credentialed CORS).
- `LOG_FILE`: defaults to `storage/logs/api.log`.

## Running Locally

### Option 1: XAMPP Apache
Start **Apache** in XAMPP Control Panel and open:

```text
http://localhost/group5-tour-management/backend/public/api/v1/health
```

### Option 2: PHP Built-in Server
From the project root:

```powershell
C:\xampp\php\php.exe -S 127.0.0.1:8000 -t backend/public
```

Then request:

```text
http://127.0.0.1:8000/api/v1/health
```

## Available Endpoints

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Public | Returns API status, version, and live database state |
| `POST` | `/api/v1/auth/login` | Public | Authenticates via email/password (`password_verify`), regenerates session ID |
| `POST` | `/api/v1/auth/logout` | Public | Destroys server-side PHP session and clears cookie |
| `GET` | `/api/v1/auth/me` | Session (`401`) | Returns sanitized current user DTO (never exposes `password_hash`) |
| `GET` | `/api/v1/auth/permissions` | Session (`401`) | Returns authoritative views and actions for the signed-in role |
| `GET` | `/api/v1/auth/access/admin` | `Admin` (`401`/`403`) | Read-only server-side RBAC check |
| `GET` | `/api/v1/auth/access/management` | `Admin`, `Manager` (`401`/`403`) | Read-only server-side RBAC check |
| `GET` | `/api/v1/auth/access/guide` | `Tour Guide` (`401`/`403`) | Read-only server-side RBAC check |
| `GET` | `/api/v1/destinations` | `Admin`, `Manager` (`manage_destinations`) | Paginated list (`page`, `per_page<=100`, `search`, `region`, `status`, whitelisted `sort`/`order`) |
| `GET` | `/api/v1/destinations/{id}` | `Admin`, `Manager` (`manage_destinations`) | Retrieve single destination with derived `package_count` |
| `POST` | `/api/v1/destinations` | `Admin`, `Manager` (`manage_destinations`) | Create destination (`201`, `422`, `409` duplicate) |
| `PUT` | `/api/v1/destinations/{id}` | `Admin`, `Manager` (`manage_destinations`) | Update destination (`200`, `404`, `422`, `409` duplicate) |
| `DELETE` | `/api/v1/destinations/{id}` | `Admin`, `Manager` (`manage_destinations`) | Delete unused destination (`200`, `404`, `409` if linked to packages or itineraries) |
| `GET` | `/api/v1/packages` | `Admin`, `Manager` (`manage_packages`) | Paginated list with search, status/price/duration filters, whitelisted `sort`/`order`, destination summaries |
| `GET` | `/api/v1/packages/{id}` | `Admin`, `Manager` (`manage_packages`) | Full package detail with ordered destinations and day-by-day itinerary |
| `POST` | `/api/v1/packages` | `Admin`, `Manager` (`manage_packages`) | Transactional create of package, destination links, and itineraries (`201`, `422`, `409`) |
| `PUT` | `/api/v1/packages/{id}` | `Admin`, `Manager` (`manage_packages`) | Transactional update with relationship/itinerary replacement (`200`, `404`, `422`, `409`) |
| `DELETE` | `/api/v1/packages/{id}` | `Admin`, `Manager` (`manage_packages`) | Delete unused package (`200`, `404`, `409` if referenced by schedules) |
| `GET` | `/api/v1/guides` | `Admin`, `Manager` (`manage_guides`) | Paginated list (no N+1) with search, status/availability/language/specialty filters, whitelisted `sort`/`order` |
| `GET` | `/api/v1/guides/{id}` | `Admin`, `Manager` (`manage_guides`) | Complete guide profile, languages/specialties arrays, sanitized linked user, schedule summary |
| `POST` | `/api/v1/guides` | `Admin`, `Manager` (`manage_guides`) | Create guide with JSON array validation & optional `Tour Guide` user link (`201`, `422`, `409`) |
| `PUT` | `/api/v1/guides/{id}` | `Admin`, `Manager` (`manage_guides`) | Update guide, arrays, and link/unlink `Tour Guide` user (`200`, `404`, `422`, `409`) |
| `DELETE` | `/api/v1/guides/{id}` | `Admin`, `Manager` (`manage_guides`) | Delete unused guide without deleting linked user (`200`, `404`, `409` if referenced by schedules) |
| `GET` | `/api/v1/schedules` | `Admin`, `Manager` (all); `Tour Guide` (own only) | Paginated list (no N+1) with search, package/guide/status/date filters, whitelisted `sort`/`order` |
| `GET` | `/api/v1/schedules/{id}` | `Admin`, `Manager` (all); `Tour Guide` (own only, `403` otherwise) | Schedule details, package/guide summaries, capacity metrics, booking summary |
| `POST` | `/api/v1/schedules` | `Admin`, `Manager` (`manage_schedules`) | Create schedule with active guide check, package capacity cap, inclusive overlap prevention (`201`, `422`, `409`) |
| `PUT` | `/api/v1/schedules/{id}` | `Admin`, `Manager` (`manage_schedules`) | Update schedule with self-excluded overlap check & booking/capacity guards (`200`, `404`, `422`, `409`) |
| `DELETE` | `/api/v1/schedules/{id}` | `Admin`, `Manager` (`manage_schedules`) | Delete unbooked schedule (`200`, `404`, `409` if referenced by bookings) |
| `GET` | `/api/v1/bookings` | `Admin`, `Manager` (`manage_bookings`) | Paginated list (no N+1) with search, schedule/status/payment/date filters, whitelisted `sort`/`order`, payment summary |
| `GET` | `/api/v1/bookings/{id}` | `Admin`, `Manager` (`manage_bookings`) | Booking detail with schedule, package, and payment summary |
| `POST` | `/api/v1/bookings` | `Admin`, `Manager` (`manage_bookings`) | Row-locked transactional booking creation, server-side pricing, occupancy sync (`201`, `422`, `409`) |
| `PUT` | `/api/v1/bookings/{id}` | `Admin`, `Manager` (`manage_bookings`) | Update booking/cancel to release seats while preserving payment history (`200`, `404`, `422`, `409`) |
| `DELETE` | `/api/v1/bookings/{id}` | `Admin`, `Manager` (`manage_bookings`) | Delete unpaid booking (`200`, `404`, `409` if payment history exists) |
| `GET` | `/api/v1/payments` | `Admin`, `Manager` (`view_financials`) | Paginated immutable payment/refund ledger (no N+1) with search, booking/method/type/status/date filters, whitelisted `sort`/`order` |
| `GET` | `/api/v1/payments/{id}` | `Admin`, `Manager` (`view_financials`) | Payment record plus full `booking_financial_summary` |
| `POST` | `/api/v1/payments` | `Admin`, `Manager` (`view_financials`) | Record `Payment` or separate `Refund` in booking-locked transaction; syncs `bookings.payment_status` (`201`, `422`, `409`) |
| `PUT` | `/api/v1/payments/{id}` | `Admin`, `Manager` (`view_financials`) | Immutable ledger: allows `notes` or settling/voiding `Pending`; blocks financial edits with `409` |
| `DELETE` | `/api/v1/payments/{id}` | `Admin`, `Manager` (`view_financials`) | Always returns `409` (or `404` if missing); financial history is never physically deleted |
| `GET` | `/api/v1/users` | `Admin` only (`manage_users`) | Paginated staff list with search, role/status filters, whitelisted `sort`/`order` (never exposes `password_hash`) |
| `GET` | `/api/v1/users/{id}` | `Admin` only (`manage_users`) | Single staff account with linked guide summary & `recorded_payments_count` |
| `POST` | `/api/v1/users` | `Admin` only (`manage_users`) | Create staff account (`bcrypt` hash, optional `Tour Guide` link) (`201`, `422`, `409`) |
| `PUT` | `/api/v1/users/{id}` | `Admin` only (`manage_users`) | Update staff account with self/last-Admin/link guards (`200`, `404`, `422`, `409`) |
| `DELETE` | `/api/v1/users/{id}` | `Admin` only (`manage_users`) | Safely deactivates (`status = 'Inactive'`); preserves historical payments & guides (`200`, `404`, `409`) |
| `POST` | `/api/v1/tourist/auth/register` | Public | Register separate tourist account in `tourists` (`201`, `422`, `409`) |
| `POST` | `/api/v1/tourist/auth/login` | Public | Tourist login via `G5_TOURIST_SESSID` cookie (`200`, `401`, `403`, `422`) |
| `POST` | `/api/v1/tourist/auth/logout` | Public | Destroys tourist session and clears `G5_TOURIST_SESSID` |
| `GET` | `/api/v1/tourist/auth/me` | Tourist session (`401`) | Current sanitized tourist profile (excludes `password_hash` & `session_version`) |
| `PUT` | `/api/v1/tourist/auth/me` | Tourist session (`401`) | Update own `full_name`, `email`, or `phone` (`200`, `409`, `422`) |
| `POST` | `/api/v1/tourist/auth/change-password` | Tourist session (`401`) | Verify current password, hash new password, increment `session_version` to revoke all sessions |
| `GET` | `/api/v1/tourist/bookings` | Tourist session (`401`) | Paginated list of **own** bookings only (`booking_status`, `payment_status`, `date_from`, `date_to`, whitelisted `sort`/`order`) |
| `POST` | `/api/v1/tourist/bookings` | Tourist session (`401`) | Atomic tourist reservation using live account snapshot & server-side package pricing (`201`, `409`, `422`) |
| `GET` | `/api/v1/tourist/bookings/{id}` | Tourist session (`401`) | View single **own** booking; returns identical `404` for nonexistent, staff, or other tourists' IDs |
| `POST` | `/api/v1/tourist/bookings/{id}/cancel` | Tourist session (`401`) | Cancel **own** upcoming booking strictly before departure date; releases seats without auto-refund (`200`, `404`, `409`) |
| `GET` | `/api/v1/public/destinations` | Public (Read-only) | Active destinations only (`page`, `per_page`, `search`, `region`, whitelisted `sort`/`order`, plus `regions` list) |
| `GET` | `/api/v1/public/packages` | Public (Read-only) | Active packages only with ordered destinations & pricing (`page`, `per_page`, `search`, whitelisted `sort`/`order`) |
| `GET` | `/api/v1/public/packages/{id}` | Public (Read-only) | Active package detail with ordered destinations, ordered itinerary & eligible upcoming departures (`404` for Draft/Inactive) |
| `GET` | `/api/v1/public/schedules` | Public (Read-only) | Upcoming, non-past, non-full schedules for Active packages with live `available_spaces` and public guide info only |
| `GET` | `/api/v1/reports/dashboard` | Authenticated staff | Live dashboard KPIs & monthly trends (financial block only with `view_financials`; Tour Guide scoped to own work) |
| `GET` | `/api/v1/reports/financial` | `Admin`, `Manager` (`view_financials`) | Completed payments/refunds ledger totals, net collected, per-booking outstanding balance, method/status breakdowns & trends |
| `GET` | `/api/v1/reports/bookings` | `Admin`, `Manager` (`manage_bookings`) | Booking status breakdown, trends, grouped by package/schedule & paginated rows (`from`, `to`, `package_id`, `status`) |
| `GET` | `/api/v1/reports/packages` | `Admin`, `Manager` (`manage_packages`) | Package performance incl. zero-booking packages (financial columns only with `view_financials`) |
| `GET` | `/api/v1/reports/occupancy` | `Admin`, `Manager` (all); `Tour Guide` (own) | Live non-cancelled occupancy, available spaces, and occupancy % (zero-safe) |
| `GET` | `/api/v1/reports/guides` | `Admin`, `Manager` (all); `Tour Guide` (own) | Operational guide metrics only (no private emails/phones or subjective ratings) |

### Session Security & Production HTTPS Requirements
- Custom cookie name: `G5_TOUR_SESSID` (`session.use_strict_mode=1`, `session.use_only_cookies=1`, `session.use_trans_sid=0`).
- `HttpOnly=true` is always enforced; `SameSite=Lax` by default.
- Local development auto-detects HTTP vs HTTPS when `SESSION_SECURE` is left blank.
- **Production requirement:** set `SESSION_SECURE=true` in `backend/.env` and serve strictly over **HTTPS**.
- Session timeouts: 30-minute idle timeout (`SESSION_IDLE_TIMEOUT=1800`) and 8-hour absolute lifetime (`SESSION_LIFETIME=28800`).
- Only minimal identity fields (`id`, `role`) are stored in session; every protected request re-checks user existence, `Active` status, and authoritative `role` in MySQL.

### Role-Permission Matrix (`App\Core\Permissions`)

| Role | Actions |
| :--- | :--- |
| `Admin` | `manage_users`, `manage_destinations`, `manage_packages`, `manage_guides`, `manage_schedules`, `manage_bookings`, `view_financials` |
| `Manager` | `manage_destinations`, `manage_packages`, `manage_guides`, `manage_schedules`, `manage_bookings`, `view_financials` |
| `Tour Guide` | `view_assigned_schedules`, `update_own_tour_status` |

Example health response (`200 OK`) when configured and connected:

```json
{
  "success": true,
  "message": "Tour Management API is running",
  "data": {
    "version": "1.0.0",
    "database": "connected"
  }
}
```

## Verifying the PDO Connection & Running Tests

Syntax check all backend PHP files:

```powershell
Get-ChildItem -Path backend -Recurse -Filter *.php | ForEach-Object { C:\xampp\php\php.exe -l $_.FullName }
```

Run core API unit tests:

```powershell
C:\xampp\php\php.exe backend\tests\run_tests.php
```

Run live MySQL/MariaDB PDO & integrity tests (requires MySQL running with `schema.sql` and `seed.sql` imported):

```powershell
C:\xampp\php\php.exe backend\tests\database_tests.php
```

Run authentication & server-side RBAC tests (requires MySQL running with `schema.sql` and `seed.sql` imported):

```powershell
C:\xampp\php\php.exe backend\tests\auth_tests.php
```

Run Destinations Management REST API tests:

```powershell
C:\xampp\php\php.exe backend\tests\destination_tests.php
```

Run Tour Packages Management REST API tests:

```powershell
C:\xampp\php\php.exe backend\tests\package_tests.php
```

Run Tour Guides Management REST API tests:

```powershell
C:\xampp\php\php.exe backend\tests\guide_tests.php
```

Run Tour Scheduling REST API tests:

```powershell
C:\xampp\php\php.exe backend\tests\schedule_tests.php
```

### Tour Scheduling API Details (Milestone 16)
- **Query params (`GET /api/v1/schedules`):** `page` (default `1`), `per_page` (default `10`, max `100`), `search` (`id`, package name, guide name), `package_id`, `guide_id`, `status` (`Upcoming` | `Ongoing` | `Completed` | `Cancelled`), `date_from`, `date_to` (`YYYY-MM-DD`), `sort` (`id`, `departure_date`, `return_date`, `max_participants`, `booked_participants`, `status`, `created_at`, `updated_at`, `package_name`, `guide_name`), `order` (`asc` | `desc`).
- **Overlap prevention:** Inclusive date overlap (`departure_date <= :return_date AND return_date >= :departure_date`) checked against all non-`Cancelled` schedules inside a transaction using `FOR UPDATE` row locking; excludes current schedule on `PUT`.
- **Capacity & booking integrity:** `booked_participants` is always derived from non-cancelled `bookings` rows. `max_participants` cannot exceed package capacity (`422`) or drop below booked participants (`409`). Changing `package_id` or deleting a schedule with bookings returns `409`.
- **Tour Guide scoping:** Resolves `guide_id` strictly from the authenticated server session; passing another guide's `guide_id` or ID returns `403`.

Example create request (`POST /api/v1/schedules`):

```json
{
  "package_id": "pkg-lake-tana-discovery",
  "guide_id": "guide-abebe-kassa",
  "departure_date": "2027-03-01",
  "return_date": "2027-03-03",
  "max_participants": 14,
  "status": "Upcoming",
  "notes": "Spring lakeside departure"
}
```

Run Booking Management REST API tests:

```powershell
C:\xampp\php\php.exe backend\tests\booking_tests.php
```

### Booking Management API Details (Milestone 17)
- **Query params (`GET /api/v1/bookings`):** `page` (default `1`), `per_page` (default `10`, max `100`), `search` (`id`, customer name/email/phone), `schedule_id`, `booking_status` (`Pending` | `Confirmed` | `Completed` | `Cancelled`), `payment_status` (`Unpaid` | `Partially Paid` | `Paid` | `Refunded`), `date_from`, `date_to` (`YYYY-MM-DD`), `sort` (`id`, `booking_date`, `customer_name`, `participants`, `total_amount`, `booking_status`, `payment_status`, `departure_date`, `created_at`, `updated_at`), `order` (`asc` | `desc`).
- **Pricing & occupancy:** `unit_price` is always taken from `tour_packages.price` on `POST` and locked historically; `total_amount = unit_price * participants`. Client-submitted pricing, `booked_participants`, and `payment_status` are ignored on `POST` (`payment_status` starts `'Unpaid'` and cannot be changed via `PUT`).
- **Capacity synchronization:** Matches `TourScheduleController` (`booking_status <> 'Cancelled'`). Row-locks the schedule with `FOR UPDATE` during `POST`/`PUT`/`DELETE` and updates cached `tour_schedules.booked_participants` inside the same transaction.
- **Cancellation & deletion:** Cancel bookings via `PUT` (`"booking_status": "Cancelled"`) to release seats while preserving payment history. `DELETE` returns `409` whenever `booking_payments` rows exist.

Example create request (`POST /api/v1/bookings`):

```json
{
  "schedule_id": "SCH-2026-002",
  "customer_name": "Amanuel Girma",
  "customer_email": "amanuel@example.com",
  "customer_phone": "+251 900 333 444",
  "participants": 2,
  "booking_status": "Confirmed"
}
```

Run Payments Management REST API tests:

```powershell
C:\xampp\php\php.exe backend\tests\payment_tests.php
```

### Payments Ledger API Details (Milestone 18)
- **Query params (`GET /api/v1/payments`):** `page` (default `1`), `per_page` (default `10`, max `100`), `search` (`id`, `transaction_reference`, `booking_id`, `customer_name`), `booking_id`, `payment_method` (`Cash` | `Bank Transfer` | `Mobile Money` | `Card` | `Other`), `payment_type` (`Payment` | `Refund`), `payment_status` (`Pending` | `Completed` | `Failed` | `Voided`), `date_from`, `date_to` (`YYYY-MM-DD`), `sort` (`id`, `transaction_reference`, `booking_id`, `amount`, `payment_type`, `payment_method`, `payment_status`, `paid_at`, `created_at`), `order` (`asc` | `desc`).
- **Integer-cent math:** All amount validations, balance checks, and status transitions run in integer cents (no floating-point drift; rejects `> 2` decimal places, `<= 0`, and non-numeric inputs with `422`).
- **Synchronization:** `net_collected = completed_payments - completed_refunds`. `<= 0` with refunds → `Refunded`, `<= 0` without refunds → `Unpaid`, `< booking_total` → `Partially Paid`, `>= booking_total` → `Paid`.
- **Refunds & immutability:** Refunds are stored as separate `payment_type: "Refund"` rows capped at `net_collected`. `PUT` rejects modifications to `amount`, `booking_id`, `transaction_reference`, `payment_type`, `payment_method`, `paid_at`, `recorded_by_user_id`, or `Completed` statuses (`409`). `DELETE` never deletes ledger rows (`409`).

Example payment request (`POST /api/v1/payments`):

```json
{
  "booking_id": "BK-2026-1002",
  "amount": "1000.00",
  "payment_type": "Payment",
  "payment_method": "Bank Transfer",
  "notes": "Second installment"
}
```

Run Users & Staff Account Management REST API tests:

```powershell
C:\xampp\php\php.exe backend\tests\user_tests.php
```

### Users Management API Details (Milestone 19)
- **Access:** Strictly `Admin` only (`manage_users`). `Manager` and `Tour Guide` receive `403`.
- **Passwords & sessions:** Passwords require `>= 8` chars with at least one letter and one number (hashed with `password_hash()` bcrypt cost 10). `password_hash` is never returned or directly writable. Deactivating a user immediately invalidates their active session via `AuthService::getAuthenticatedUser()`.
- **Note on cross-device password-change revocation:** The existing `users` table does not include a `password_changed_at` or `session_version` column, and PHP's default file session handler does not index sessions by `user_id`; revoking *other* devices' sessions on password reset requires a future schema column.
- **Safety guards:** Prevents self-role-change (`409`), self-deactivation (`409`), demoting/deactivating the last active `Admin` (`409`), linking non-`Tour Guide` accounts to `tour_guides` (`422`/`409`), and physically deleting staff users (uses safe deactivation).

Run Tourist Registration & Authentication REST API tests:

```powershell
C:\xampp\php\php.exe backend\tests\tourist_auth_tests.php
```

### Applying the Milestone 20 Migration on Existing Databases
```powershell
Get-Content backend\database\migrations\2026_12_28_create_tourists_table.sql -Raw | C:\xampp\mysql\bin\mysql.exe -u root
```

### Tourist Authentication Isolation (Milestone 20)
- Separate table (`tourists`), cookie (`G5_TOURIST_SESSID`), session keys (`_tourist_user`, `_tourist_meta`), service (`TouristAuthService`), and middleware (`TouristAuthMiddleware`).
- Staff cookies cannot access `/api/v1/tourist/auth/*` protected routes, and tourist cookies cannot access any staff endpoints (`401` across boundaries).
- Changing a tourist's password atomically increments `tourists.session_version` and logs out the current session, immediately revoking all other devices' active tourist sessions on their next request.

### Applying the Milestone 21 Migration on Existing Databases
Run the Milestone 20 migration first, then run the Milestone 21 migration (idempotent on MariaDB 10.4+ and MySQL 8.0+):

```powershell
Get-Content backend\database\migrations\2026_12_28_create_tourists_table.sql -Raw | C:\xampp\mysql\bin\mysql.exe -u root
Get-Content backend\database\migrations\2026_12_28_add_tourist_id_to_bookings.sql -Raw | C:\xampp\mysql\bin\mysql.exe -u root
```

Run Tourist Booking REST API tests:

```powershell
C:\xampp\php\php.exe backend\tests\tourist_booking_tests.php
```

### Tourist Booking API Details (Milestone 21)
- **Authentication:** Every `/api/v1/tourist/bookings*` endpoint requires `TouristAuthMiddleware` (`G5_TOURIST_SESSID`). Staff cookies return `401`, and tourist cookies return `401` on all staff endpoints (`/api/v1/bookings*`).
- **Ownership & IDOR protection:** Every query and update filters unconditionally by `b.tourist_id = :tourist_id` using the server-side authenticated session ID. Viewing or cancelling another tourist's booking, a staff walk-in booking (`tourist_id = NULL`), or a nonexistent ID returns an identical `404 Booking not found.` response.
- **Creation rules (`POST /api/v1/tourist/bookings`):**
  - Accepted fields: `schedule_id` (required), `participants` (required positive whole number), `notes` (optional, max 2000 chars).
  - Client-supplied `tourist_id`, `customer_name`, `customer_email`, `customer_phone`, `unit_price`, `total_amount`, `booking_status`, `payment_status`, `id`, and `booking_date` are strictly ignored.
  - Inside a `FOR UPDATE` row-locked transaction: loads the live `Active` tourist profile, locks the target schedule, requires `tour_schedules.status = 'Upcoming'`, `departure_date >= today`, and `tour_packages.status = 'Active'`, recalculates occupancy from non-`Cancelled` bookings, rejects overbooking (`409`), computes `unit_price` and `total_amount` from `tour_packages.price` in integer cents, snapshots customer fields (`customer_phone` defaults to `''` when `tourists.phone` is `NULL`), sets `booking_status = 'Pending'` and `payment_status = 'Unpaid'`, and synchronizes `tour_schedules.booked_participants`.
- **Query params (`GET /api/v1/tourist/bookings`):** `page` (default `1`), `per_page` (default `10`, max `100`), `booking_status`, `payment_status`, `date_from`, `date_to` (`YYYY-MM-DD`), `sort` (`id`, `booking_date`, `participants`, `total_amount`, `booking_status`, `payment_status`, `departure_date`, `created_at`, `updated_at`), `order` (`asc` | `desc`).
- **Cancellation policy (`POST /api/v1/tourist/bookings/{id}/cancel`):**
  - Permitted **only** when the booking belongs to the authenticated tourist, `booking_status` is `Pending` or `Confirmed`, `tour_schedules.status` is `Upcoming`, and `departure_date` is strictly in the future (`departure_date > today`).
  - Repeated cancellations, `Completed` bookings, `Ongoing`/`Completed`/`Cancelled` schedules, and cancellations on or after departure date return `409`.
  - Sets `booking_status = 'Cancelled'` and recalculates `tour_schedules.booked_participants` atomically (releasing seats once).
- **Payment & refund behavior:** Tourist cancellation **never** automatically refunds payments or alters `payment_status` or `booking_payments` rows. `payment_summary.total_paid`, `total_refunded`, `net_collected`, and `payments_count` continue to reflect the exact ledger (`outstanding_balance` displays `0.00` once cancelled). Refunds are issued manually by Admin/Manager via `POST /api/v1/payments`.
- **Backward compatibility:** Existing staff `/api/v1/bookings*` endpoints remain unchanged and continue creating walk-in bookings with `tourist_id = NULL`. Deleting a tourist sets `bookings.tourist_id = NULL` (`ON DELETE SET NULL`), preserving booking and payment history.

Example create request (`POST /api/v1/tourist/bookings`):

```json
{
  "schedule_id": "SCH-2026-002",
  "participants": 2,
  "notes": "Window seat preferred on transfer."
}
```

Example cancellation response (`POST /api/v1/tourist/bookings/{id}/cancel`):

```json
{
  "success": true,
  "message": "Booking cancelled successfully.",
  "data": {
    "booking": {
      "id": "BK-2026-1010",
      "booking_status": "Cancelled",
      "payment_status": "Partially Paid",
      "can_cancel": false,
      "payment_summary": {
        "payments_count": 1,
        "total_paid": 500,
        "total_refunded": 0,
        "net_collected": 500,
        "outstanding_balance": 0
      }
    },
    "cancellation": {
      "previous_status": "Pending",
      "released_seats": 2,
      "automatic_refund": false,
      "refund_note": "Payments are not refunded automatically. Any eligible refund is processed manually by our team."
    }
  }
}
```

### Milestone 22A & 22B Frontend–Backend Integration
- **Shared API client:** `assets/js/api.js` exposes `window.ApiClient` with `credentials: 'include'`, configurable base URL (`window.G5_API_BASE_URL` → `<meta name="g5-api-base">` → default `backend/public/api/v1`), centralized `401`/`403`/`404`/`409`/`422`/network error handling, and reusable loading/error/empty UI helpers.
- **Staff Dashboard (22A):** `index.html` and `assets/js/{auth,destinations,tour-packages,tour-guides,tour-schedules,bookings,payments,users,app}.js` run against `/api/v1/*` with `G5_TOUR_SESSID`. Only UI preferences (`g5-theme`, `g5-sidebar-collapsed`, view modes) remain in `localStorage`.
- **Tourist Portal (22B):** `tourist/index.html` sets `<meta name="g5-api-base" content="../backend/public/api/v1">` and loads `../assets/js/api.js` alongside `tourist/assets/js/{auth,booking,app}.js` (legacy prototype `data.js` scripts are no longer loaded).
  - **Public browsing:** Loads Active destinations, Active packages, package details/itineraries, and open Upcoming schedules from `/api/v1/public/*` without authentication and without exposing staff emails, phones, `user_id`, internal notes, or financials.
  - **Tourist authentication:** Real registration, login, session restoration (`/tourist/auth/me`), profile update, password change (revokes all devices via `session_version`), and logout using the browser-managed `HttpOnly` `G5_TOURIST_SESSID` cookie — strictly isolated from staff auth.
  - **Tourist bookings:** Submits only `schedule_id`, `participants`, and optional `notes`; displays live history with payment summaries and confirmation-gated pre-departure cancellation.
  - **Only `g5-tourist-theme`** remains in `localStorage`.

Run Public Catalog REST API tests:

```powershell
C:\xampp\php\php.exe backend\tests\public_catalog_tests.php
```

### Reporting & Analytics API Details (Milestone 23)
- **Read-only & zero duplicate tables:** All calculations run directly against existing normalized InnoDB tables (`destinations`, `tour_packages`, `tour_guides`, `tour_schedules`, `bookings`, `booking_payments`). Write HTTP methods return `405`.
- **Default date period:** Current calendar year (`YYYY-01-01` to `YYYY-12-31`), returned in every response under `period` (`from`, `to`, `is_default`). Invalid dates or `from > to` return `422`.
- **Exact financial definitions (integer cents):**
  - `completed_payments_total`: sum of `booking_payments.amount` where `payment_type = 'Payment'` and `payment_status = 'Completed'`.
  - `completed_refunds_total`: sum of `booking_payments.amount` where `payment_type = 'Refund'` and `payment_status = 'Completed'`.
  - `Pending`, `Failed`, and `Voided` entries are excluded from collected money totals.
  - `net_collected = completed_payments_total - completed_refunds_total`.
  - `outstanding_balance`: sum of `MAX(0, booking.total_amount - all-time completed net collected)` across non-`Cancelled` bookings (so a cancelled booking's retained deposit never reduces an active booking's balance).
  - `gross_active_booking_value`: contracted `total_amount` of non-`Cancelled` bookings — explicitly distinguished from actual cash collected.
- **CSV export (`assets/js/reports.js`):** Uses RFC-4180 cell escaping and explicitly indicates when a paginated bookings export contains only the currently displayed page.

Run Reporting & Analytics REST API tests:

```powershell
C:\xampp\php\php.exe backend\tests\report_tests.php
```

### Milestone 25 Stage B — Security Hardening
- **CSRF Synchronizer-Token Protection (`CsrfMiddleware` + `SessionManager`):**
  - Separate per-namespace tokens stored in `_csrf_token` (staff) and `_tourist_csrf_token` (tourist).
  - Pre-auth bootstrap endpoints: `GET /api/v1/auth/csrf` and `GET /api/v1/tourist/auth/csrf` (return `csrf_token`).
  - Required header on **all** state-changing browser requests (`POST`, `PUT`, `PATCH`, `DELETE`), including login, logout, and tourist registration: `X-CSRF-Token`.
  - Validated in constant time via `hash_equals()`; mismatches/missing/cross-namespace tokens return HTTP `403` with `data.code = "csrf_mismatch"`.
  - Rotated automatically after successful staff or tourist login (returned in `data.csrf_token`).
  - `assets/js/api.js` fetches tokens in memory (never stored in `localStorage`), sends `X-CSRF-Token` on mutations, adopts rotated tokens on login, clears tokens on `401`/logout, and performs **at most one** retry on `403 csrf_mismatch`.
  - `tourist/index.html` sets `<meta name="g5-csrf-path" content="/tourist/auth/csrf">` to isolate tourist CSRF bootstrap from staff.
- **Fixed-Window MariaDB Login Rate Limiting (`RateLimiter` + `login_attempts`):**
  - Uses a **fixed-window counter** (not a sliding-window event log) persisted in `login_attempts` (InnoDB) with independent `staff` and `tourist` scopes.
  - Defaults (configurable via `.env`): `5` failed attempts per `scope + ip_address + email_hash` and `20` failed attempts per `scope + ip_address` within a `900`-second (15-minute) window.
  - Stores only lowercase-normalized SHA-256 `email_hash` (never plaintext emails or passwords) and uses atomic `SELECT ... FOR UPDATE` counter updates plus opportunistic expired-row cleanup.
  - Locked requests return HTTP `429` with a `Retry-After` header.
- **Staff Cross-Device Session Revocation (`users.session_version`):**
  - Every staff session stores `['id', 'role', 'session_version']` and revalidates both `role` and `session_version` against MariaDB on every request.
  - `users.session_version` increments atomically once on password change, role change, or account deactivation (`PUT`/`DELETE /api/v1/users/{id}`). Any stale or role-tampered session returns HTTP `401`.
  - `session_version` is never returned in API responses.
- **Production Cookie Security & Trusted Proxies:**
  - `APP_ENV=production` with blank `SESSION_SECURE` defaults to `Secure=true` for both staff and tourist session cookies.
  - `APP_ENV=development` preserves local HTTP compatibility (`SESSION_SECURE` auto-detection).
  - `X-Forwarded-Proto` is ignored unless `REMOTE_ADDR` matches an allowlisted entry in `TRUSTED_PROXIES`.
  - `SameSite=None` always enforces `Secure=true` and `HttpOnly=true`.
- **Database Migration (existing databases):**

```powershell
Get-Content backend\database\migrations\2026_12_28_security_hardening.sql -Raw | C:\xampp\mysql\bin\mysql.exe -u root
```

Run Security Hardening tests (and notice all mutating backend suites use `backend/tests/CsrfTestRouter.php` to send real session CSRF tokens — CSRF is never disabled in tests):

```powershell
C:\xampp\php\php.exe backend\tests\security_hardening_tests.php
```

## Current Limitations
- Interactive Chrome DevTools E2E testing requires enabling remote debugging at `chrome://inspect/#remote-debugging`.
- Tour Guide schedule status updates remain read-only because `PUT /api/v1/schedules/{id}` requires `manage_schedules` (Admin/Manager).
- Local XAMPP `C:\xampp\mysql\data\multi-master.info` requires manual cleanup before XAMPP Control Panel MySQL starts on port `3306`.
- Local HTTP development cannot set `Secure` cookies; `APP_ENV=production` defaults to `SESSION_SECURE=true` behind HTTPS.
- `login_attempts` uses a fixed-window counter; for high-scale multi-region deployments, consider a dedicated distributed rate limiter (e.g., Redis) or reverse-proxy WAF.
