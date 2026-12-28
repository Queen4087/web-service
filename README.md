# Group 5 Tour Management System

## Project Overview

The **Group 5 Tour Management System** is a university Web Services course project built with **plain PHP 8.2**, **MariaDB 10.4 (PDO)**, **HTML5**, **CSS3**, and **Vanilla JavaScript** (zero frameworks and zero Composer dependencies).

Group 5 serves as the **Tour Management service provider** and also operates a **Unified Tourism Platform Tourist Portal** designed to integrate four independent group services over REST APIs:

| Service | Owner | Current Status |
|---|---|---|
| Tour Management | **Group 5 (This Project)** | **LIVE** — backed by plain PHP REST API & MariaDB |
| Restaurant Management | Group 1 | **MOCK** — `PENDING CONFIRMATION FROM PARTNER GROUP` |
| Hotel Management | Group 2 | **MOCK** — `PENDING CONFIRMATION FROM PARTNER GROUP` |
| Taxi & Transportation | Group 3 | **MOCK** — `PENDING CONFIRMATION FROM PARTNER GROUP` |

Each group owns its own backend and database. No service connects directly to another group's database.

## Key Features

- **Backend REST API (`backend/`):** Single front controller (`backend/public/index.php`), custom `Router`, `Request`, `Response`, `Validator`, `SessionManager`, `RateLimiter`, centralized `/api/v1` routes (**65** endpoints), PDO prepared statements, and **11** normalized InnoDB `utf8mb4` tables.
- **Staff Dashboard (`index.html`):** Light/dark theme dashboard connected live to `/api/v1/*` with RBAC (`Admin`, `Manager`, `Tour Guide`) for Destinations, Tour Packages, Tour Guides, Tour Schedules, Bookings, Payments, Users, and Reports & Analytics (including formula-safe CSV export).
- **Tourist Portal (`tourist/index.html`):** Unified 8-section customer experience (`Home`, `Destinations`, `Tour Packages`, `Hotels`, `Restaurants`, `Transportation`, `My Bookings`, `My Profile`) with live Group 5 catalog/auth/bookings and clearly labeled `DEMO DATA` read-only adapters for partner groups pending their real API contracts.
- **Security Architecture:**
  - Strictly separated staff (`G5_TOUR_SESSID`) and tourist (`G5_TOURIST_SESSID`) `HttpOnly` sessions.
  - Synchronizer-token CSRF protection (`X-CSRF-Token`) on all state-changing requests (rotated on login).
  - Cross-device `session_version` revocation on both `users` and `tourists`.
  - MariaDB fixed-window login rate limiting (`login_attempts`, independent `staff`/`tourist` scopes, SHA-256 `email_hash`).
  - Explicit origin-allowlist CORS, fail-safe `Secure` cookies in production (`APP_ENV=production`), and `TRUSTED_PROXIES` allowlisting.
  - Isolated external HTTP client (`credentials: 'omit'`, stripping Group 5 cookies/CSRF headers, external `401`/`403` never affects Group 5 sessions).
  - Apache `.htaccess` protection blocking direct HTTP access to `app/`, `config/`, `database/`, `storage/`, `tests/`, and dotfiles.

## Documentation

- [Documentation Index](docs/README.md)
- [OpenAPI 3.0.3 Specification](docs/api/openapi.yaml)
- [Partner Integration Guide](docs/integration/partner-integration-guide.md)
- [Backend Setup & Migration Guide](backend/README.md)

## Quick Start (Windows / XAMPP)

1. **Apache:** Start Apache in XAMPP Control Panel.
   - Staff Dashboard: `http://localhost/group5-tour-management/index.html`
   - Tourist Portal: `http://localhost/group5-tour-management/tourist/index.html`
   - API Health Check: `http://localhost/group5-tour-management/backend/public/api/v1/health`
2. **Database:** Start MySQL/MariaDB and load the schema & demo seed data:
   ```powershell
   Get-Content backend\database\schema.sql -Raw | C:\xampp\mysql\bin\mysql.exe -u root
   Get-Content backend\database\seed.sql -Raw | C:\xampp\mysql\bin\mysql.exe -u root
   ```
   For existing databases, see the idempotent migration scripts in `backend/database/migrations/` (documented in [backend/README.md](backend/README.md)).
3. **Environment Configuration:** Copy `backend/.env.example` to `backend/.env` (gitignored) and configure `DB_HOST`, `DB_PORT`, `DB_DATABASE=group5_tour_management`, `DB_USERNAME`, `DB_PASSWORD`, and `CORS_ALLOWED_ORIGINS`.

## Running Tests

```powershell
# Syntax check backend PHP files
Get-ChildItem -Path backend -Recurse -Filter *.php | ForEach-Object { C:\xampp\php\php.exe -l $_.FullName }

# Syntax check frontend JS files
Get-ChildItem -Path assets\js, tourist\assets\js -Recurse -Filter *.js | ForEach-Object { node --check $_.FullName }

# Run automated backend suites (use an isolated test database!)
C:\xampp\php\php.exe backend\tests\run_tests.php
C:\xampp\php\php.exe backend\tests\security_hardening_tests.php
```

See [backend/README.md](backend/README.md) for the complete list of all 15 backend test suites.

## Current Limitations

- Groups 1 (Restaurants), 2 (Hotels), and 3 (Transportation) remain on read-only mock adapters until their teams provide confirmed API URLs, auth details, and JSON contracts.
- Partner API key authentication middleware is documented as a recommendation only (not yet implemented).
- No live partner bookings, restaurant orders, or ride requests are enabled yet.
