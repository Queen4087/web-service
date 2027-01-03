# Setup & Run Guide — Group 5 Tour Management System

This guide walks through setting up and running the **Group 5 Tour Management System** locally on **Windows with XAMPP**.

---

## 1. Prerequisites

- **XAMPP** installed at `C:\xampp` with:
  - **PHP 8.0+** with `pdo_mysql` enabled (tested on PHP **8.2.12**)
  - **MariaDB 10.4+** or **MySQL 8.0+** (tested on MariaDB **10.4.32**)
  - **Apache** with `mod_rewrite` enabled (included in XAMPP)
- **Node.js** *(optional)* — only needed if you want to run JavaScript syntax checks (`node --check`).

> No Composer packages, npm packages, or external frameworks are required.

---

## 2. Place the Project in `htdocs`

Clone or copy the project folder into XAMPP's web root so the path is:

```text
C:\xampp\htdocs\group5-tour-management
```

---

## 3. Configure Environment Variables

Copy the example environment file to `backend/.env` (this file is gitignored):

```powershell
Set-Location C:\xampp\htdocs\group5-tour-management
Copy-Item backend\.env.example backend\.env
```

Review `backend/.env` and confirm the default XAMPP settings match your local setup:

| Variable | Default / Local Value | Notes |
|---|---|---|
| `APP_ENV` | `development` | Use `production` only behind HTTPS (`SESSION_SECURE` auto-forces `true`) |
| `APP_DEBUG` | `false` | Keeps stack traces out of API responses |
| `DB_HOST` | `127.0.0.1` | MariaDB / MySQL host |
| `DB_PORT` | `3306` | MariaDB / MySQL port |
| `DB_DATABASE` | `group5_tour_management` | Target database name |
| `DB_USERNAME` | `root` | Default XAMPP MySQL user |
| `DB_PASSWORD` | *(empty)* | Default XAMPP root password is empty |
| `DB_CHARSET` | `utf8mb4` | Required character set |
| `CORS_ALLOWED_ORIGINS` | `http://localhost,http://127.0.0.1,...` | Comma-separated explicit origin allowlist (`*` is ignored) |
| `SESSION_SECURE` | *(empty)* | Leave blank locally over HTTP; set `true` in production HTTPS |

---

## 4. Start Apache and MySQL/MariaDB

### Option A: XAMPP Control Panel (Recommended)
1. Open **XAMPP Control Panel**.
2. Click **Start** next to **Apache**.
3. Click **Start** next to **MySQL**.

### Option B: PowerShell (Manual Launch)
If you prefer starting the binaries directly from two separate PowerShell windows:

```powershell
# Terminal 1 — MariaDB
Set-Location C:\xampp
.\mysql\bin\mysqld.exe --defaults-file=C:\xampp\mysql\bin\my.ini --standalone
```

```powershell
# Terminal 2 — Apache
Set-Location C:\xampp
.\apache\bin\httpd.exe
```

Verify both ports are listening (`80` and `3306`):

```powershell
netstat -ano | Select-String ":80 |:3306 "
```

---

## 5. Set Up the Database

### Fresh Database Install
Run these commands from the project root (`C:\xampp\htdocs\group5-tour-management`) to create the `group5_tour_management` database, all **11** InnoDB `utf8mb4` tables, and the demo seed data:

```powershell
Set-Location C:\xampp\htdocs\group5-tour-management
Get-Content backend\database\schema.sql -Raw | C:\xampp\mysql\bin\mysql.exe -u root
Get-Content backend\database\seed.sql -Raw | C:\xampp\mysql\bin\mysql.exe -u root
```

*(If your `root` user has a password, add `-p` to the `mysql.exe` command.)*

You can also import both files using **phpMyAdmin** at `http://localhost/phpmyadmin` (**Import** tab: import `backend/database/schema.sql` first, then `backend/database/seed.sql`).

> **Idempotency:** `seed.sql` uses `INSERT ... ON DUPLICATE KEY UPDATE`, so re-running it updates seeded rows in place without creating duplicates.

### Upgrading an Existing Database
If you already had an older database before the latest schema updates, apply the migration scripts in order instead of recreating from scratch:

```powershell
Get-Content backend\database\migrations\2026_12_28_create_tourists_table.sql -Raw | C:\xampp\mysql\bin\mysql.exe -u root
Get-Content backend\database\migrations\2026_12_28_add_tourist_id_to_bookings.sql -Raw | C:\xampp\mysql\bin\mysql.exe -u root
Get-Content backend\database\migrations\2026_12_28_security_hardening.sql -Raw | C:\xampp\mysql\bin\mysql.exe -u root
```

### Verify the Tables
```powershell
C:\xampp\mysql\bin\mysql.exe -u root -D group5_tour_management -e "SHOW TABLES;"
```

Expected tables (11): `booking_payments`, `bookings`, `destinations`, `login_attempts`, `package_destinations`, `package_itineraries`, `tour_guides`, `tour_packages`, `tour_schedules`, `tourists`, `users`.

---

## 6. Run & Verify the Application

### Open the URLs (Apache)
- **Staff Dashboard:** `http://localhost/group5-tour-management/index.html`
- **Tourist Portal:** `http://localhost/group5-tour-management/tourist/index.html`
- **API Health Check:** `http://localhost/group5-tour-management/backend/public/api/v1/health`
- **Public Catalog (sample):** `http://localhost/group5-tour-management/backend/public/api/v1/public/packages?per_page=1`

A healthy API returns:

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

### Optional: PHP Built-in Server (API Only)
If you want to run just the PHP REST API without Apache (MySQL must still be running):

```powershell
Set-Location C:\xampp\htdocs\group5-tour-management
C:\xampp\php\php.exe -S 127.0.0.1:8000 -t backend/public
```

Then check: `http://127.0.0.1:8000/api/v1/health`

---

## 7. Sign In (Demo Accounts)

### Staff Dashboard (`index.html`)
All seeded staff accounts in `backend/database/seed.sql` use the password **`Demo@2026`**:

| Role | Email | Password |
|---|---|---|
| Admin | `admin@group5tours.example` | `Demo@2026` |
| Manager | `manager@group5tours.example` | `Demo@2026` |
| Tour Guide | `kedir.mohammed@group5tours.example` | `Demo@2026` |
| Tour Guide | `abebe.kassa@group5tours.example` | `Demo@2026` |

> Replace these demo passwords before any real deployment.

### Tourist Portal (`tourist/index.html`)
The `tourists` table is separate from staff `users` and has **no seeded accounts**. Use the **Register** tab in the Tourist Portal to create a tourist account before logging in.

*(Staff and tourist sessions use separate `HttpOnly` cookies — `G5_TOUR_SESSID` and `G5_TOURIST_SESSID` — so you can stay signed in to both at once without conflict.)*

---

## 8. Running Checks & Tests

```powershell
Set-Location C:\xampp\htdocs\group5-tour-management

# 1. PHP syntax check (all backend files)
Get-ChildItem -Path backend -Recurse -Filter *.php | ForEach-Object { C:\xampp\php\php.exe -l $_.FullName }

# 2. JavaScript syntax check (requires Node.js)
Get-ChildItem -Path assets\js, tourist\assets\js -Recurse -Filter *.js | ForEach-Object { node --check $_.FullName }

# 3. Core API unit tests
C:\xampp\php\php.exe backend\tests\run_tests.php
```

> **Important:** The live database/integration test suites in `backend/tests/` mutate data (and require MySQL running with the schema and seed loaded). Run them against an isolated test database rather than data you want to keep. See [backend/README.md](backend/README.md) for the full list of suites:
>
> `database_tests.php`, `auth_tests.php`, `destination_tests.php`, `package_tests.php`, `guide_tests.php`, `schedule_tests.php`, `booking_tests.php`, `payment_tests.php`, `user_tests.php`, `tourist_auth_tests.php`, `tourist_booking_tests.php`, `public_catalog_tests.php`, `report_tests.php`, `security_hardening_tests.php`

---

## 9. Troubleshooting

- **`Invalid email or password.`**
  - Verify you are using `admin@group5tours.example` (not the static HTML placeholder `selamawit@group5tours.example`) with password `Demo@2026`.
  - Confirm `seed.sql` was imported into `group5_tour_management`.
  - For the Tourist Portal, register a new account first — staff emails do not work in the tourist login form.
- **HTTP `429` Too Many Requests on login**
  - The login rate limiter locks an IP + email pair after **5 failed attempts** (or an IP after **20 failed attempts**) within a **15-minute window**. Wait for the window to expire, or inspect/clear rows in the `login_attempts` table during local development.
- **MySQL fails to start in XAMPP Control Panel**
  - Check `C:\xampp\mysql\data\mysql_error.log`.
  - If `C:\xampp\mysql\data\multi-master.info` causes startup issues on your local XAMPP install, stop MySQL, remove or back up that file, and start MySQL again.
  - Ensure no other process is already using port `3306`.
- **Apache returns `404` on `/backend/public/api/v1/health`**
  - Confirm `mod_rewrite` is enabled in `C:\xampp\apache\conf\httpd.conf` and `AllowOverride All` is set for `C:/xampp/htdocs`.
  - Test Apache configuration with: `C:\xampp\apache\bin\httpd.exe -t`
- **Database connection error in `/api/v1/health`**
  - Confirm MySQL is running on port `3306`, `backend/.env` exists, and `DB_DATABASE`, `DB_USERNAME`, and `DB_PASSWORD` are correct.
  - Check `backend/storage/logs/api.log` for server-side error details.
- **CSRF or CORS errors in the browser**
  - Access the app through `http://localhost/group5-tour-management/...` (matching an origin in `CORS_ALLOWED_ORIGINS` in `backend/.env`).
  - Do not open `index.html` directly via `file://`.

---

## 10. Stopping the Services

- If started via **XAMPP Control Panel**, click **Stop** next to **Apache** and **MySQL**.
- If started manually in PowerShell windows, press `Ctrl+C` in each window (or run `C:\xampp\mysql\bin\mysqladmin.exe -u root shutdown` to stop MariaDB cleanly).
