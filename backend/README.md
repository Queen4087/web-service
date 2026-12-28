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
│   ├── schema.sql                   # Normalized InnoDB utf8mb4 schema (9 tables + FKs + CHECKs)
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
│   │   ├── AuthController.php       # Login, logout, me, permissions & RBAC check endpoints
│   │   └── HealthController.php     # GET /api/v1/health controller
│   ├── Middleware/
│   │   ├── AuthMiddleware.php       # Session authentication guard (HTTP 401)
│   │   ├── CorsMiddleware.php       # Explicit origin CORS allowlist + OPTIONS preflight
│   │   └── RoleMiddleware.php       # Server-side role & permission guard (HTTP 403)
│   ├── Services/
│   │   └── AuthService.php          # PDO credential verification & session hydration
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

## Current Limitations
- Business CRUD API endpoints are not implemented yet (destinations, packages, guides, schedules, bookings, users, payments).
- Existing frontend modules and the Tourist Portal still run on browser `localStorage` and demo client-side auth.
- Local XAMPP HTTP cannot set `Secure` cookies; enable `SESSION_SECURE=true` behind HTTPS in production.
- Login rate limiting / CSRF tokens for cross-site browser forms are recommended before production deployment.
