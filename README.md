# Group 5 Tour Management System

## Project Purpose
The **Group 5 Tour Management System** is a university Web Services course project where Group 5 acts as a **Tour Management service provider**. The final system will combine a web management interface with REST APIs consumable by other student groups.

This project is being developed incrementally. It currently includes:
- Complete static frontend prototype (**Milestones 1–9**: Admin/Manager/Guide dashboards, Destinations, Tour Packages, Tour Guides, Tour Schedules, Bookings, separate Tourist Portal, Demo Auth/RBAC, and Reports & Analytics using `localStorage`).
- **Milestone 10 Phase A:** Verified GitHub checkpoint on `origin/main` (`9dcc34e`).
- **Milestone 10 Phase B:** Plain PHP 8+ REST API foundation inside `backend/` (no frameworks).
- **Milestone 11:** Normalized MySQL/MariaDB database schema (`group5_tour_management`, 9 InnoDB `utf8mb4` tables), idempotent seed data (`bcrypt` password hashes), and hardened PDO `Database` integration.

## Technology Stack

### Current Frontend Prototype
- **Markup & Styling:** HTML5 and CSS3 (CSS custom properties, light/dark themes, responsive grid/flexbox)
- **Interactivity:** Vanilla JavaScript (ES6+, no libraries or frameworks)
- **Charts & Icons:** Hand-crafted inline SVG (no chart or icon frameworks)
- **Data:** Local fictional JavaScript sample data (`assets/js/data.js`) and browser `localStorage`

### Backend API Foundation (Milestone 10 Phase B)
- **Runtime:** Plain PHP **8.0+** (tested with XAMPP PHP **8.2.12**, zero Composer dependencies or frameworks)
- **Architecture:** Single front-controller (`backend/public/index.php`), custom `Router`, `Request`, `Response`, `Validator`, `CorsMiddleware`, `Database` placeholder, centralized `/api/v1` routes
- **Planned Next:** MySQL database via PDO prepared statements, `password_hash()` / `password_verify()`, authentication & RBAC middleware, and REST CRUD endpoints

## Project Structure

```text
group5-tour-management/
├── app/                     # Planned PHP backend architecture (Milestone 1 foundation)
│   ├── Config/
│   ├── Core/
│   ├── Controllers/
│   ├── Models/
│   ├── Services/
│   └── Helpers/
├── api/
│   └── v1/                  # Planned Version 1 REST API endpoints
├── assets/
│   ├── css/
│   │   └── style.css        # Design tokens, light/dark themes, layout & responsive styles
│   ├── js/
│   │   ├── data.js          # Fictional local sample data (stats, chart, destinations, packages, guides, schedules, bookings)
│   │   ├── destinations.js  # Milestone 2 Destinations Management CRUD module (localStorage)
│   │   ├── tour-packages.js # Milestone 3 Tour Packages Management CRUD module (localStorage)
│   │   ├── tour-guides.js   # Milestone 4 Tour Guides Management CRUD module (localStorage)
│   │   ├── tour-schedules.js# Milestone 5 Tour Scheduling & Guide Assignment CRUD module (localStorage)
│   │   ├── bookings.js      # Milestone 6 Bookings Management & Payment Tracker CRUD module (localStorage)
│   │   ├── auth.js          # Milestone 8 Demo Auth & Centralized RBAC matrix (prototype only)
│   │   ├── users.js         # Milestone 8 Staff User Management CRUD module (g5-users-v1)
│   │   ├── reports.js       # Milestone 9 Live Reports, Analytics, CSV Export & Print module
│   │   └── app.js           # UI controller (theme, sidebar, chart SVG, search, filters, toasts)
│   └── images/              # Local Ethiopian destination photography
│       ├── lalibela.jpg
│       ├── simien-mountains.jpg
│       ├── harar.jpg
│       ├── lake-tana.jpg
│       ├── bale-mountains.jpg
│       ├── konso.jpg
│       ├── axum.jpg
│       └── awash.jpg
├── backend/                 # Milestone 10–11 Plain PHP REST API & MySQL Integration
│   ├── .htaccess            # Protects internal folders & dotfiles
│   ├── .env.example         # Example local env & MySQL configuration (no secrets)
│   ├── config/app.php       # App, CORS, logging & MySQL DB config loader
│   ├── database/
│   │   ├── schema.sql       # Normalized InnoDB utf8mb4 schema (9 tables)
│   │   └── seed.sql         # Idempotent Ethiopian tourism demo seed data
│   ├── app/
│   │   ├── Core/            # Request, Response, Router, Database (PDO), Validator
│   │   ├── Controllers/     # HealthController
│   │   ├── Middleware/      # CorsMiddleware
│   │   └── Routes/api.php   # Centralized /api/v1 route registration
│   ├── public/
│   │   ├── .htaccess        # Front-controller Apache rewrite rules
│   │   └── index.php        # Single public API entry point
│   ├── storage/logs/        # Runtime log directory (.gitkeep tracked, logs ignored)
│   ├── tests/
│   │   ├── run_tests.php    # Automated CLI unit test suite
│   │   └── database_tests.php # Live MySQL/MariaDB PDO & constraint tests
│   └── README.md            # Backend & database setup documentation
├── tourist/                 # Milestone 7 Separate Customer-Facing Tourist Portal
│   ├── index.html
│   └── assets/
│       ├── css/style.css
│       └── js/ (data.js, booking.js, app.js)
├── pages/                   # Reserved for future role-based PHP pages
│   ├── admin/
│   ├── manager/
│   ├── guide/
│   └── tourist/
├── database/                # Reserved for SQL schema & seed scripts
├── tests/                   # Reserved for test scripts
├── docs/                    # Reserved for project & API documentation
├── index.html               # Static Frontend Admin Dashboard Prototype
├── index.php                # Milestone 1 PHP welcome page (kept intact)
├── .htaccess                # Minimal safe Apache configuration
├── .gitignore               # Git exclusions
└── README.md                # Project documentation
```

## How to Run the Frontend Dashboard Prototype

### Option 1: Via XAMPP (Recommended)
1. Start **Apache** in the XAMPP Control Panel.
2. Open:
   `http://localhost/group5-tour-management/index.html`
   > **Note:** Because `.htaccess` currently specifies `DirectoryIndex index.php index.html`, visiting the root folder URL loads `index.php` (the Milestone 1 PHP welcome page). Open `index.html` directly to view the frontend dashboard prototype.

### Option 2: Directly in a Browser
Double-click `index.html` or open it in any modern browser. All assets, styles, scripts, and destination photographs are local (Google Fonts gracefully fall back to system fonts when offline).

## Implemented Prototype Features
- Light & dark themes with `localStorage` persistence (`g5-theme`)
- Collapsible desktop sidebar (`localStorage` persisted) and mobile slide-over drawer
- Dynamic current date and personalized time-of-day greeting
- Top bar search filtering destinations and recent bookings live
- Notification dropdown with unread indicator and mark-read actions
- Profile dropdown with sample administrator identity
- 4 responsive KPI statistics cards
- Interactive vanilla JS + SVG monthly Booking Analytics chart (`6M` / `12M` toggle + hover/focus tooltips)
- 4 Ethiopian destination highlight cards (Lalibela, Simien Mountains, Harar Jugol, Lake Tana)
- Responsive Recent Bookings table with status badges and status filter pills (`All`, `Confirmed`, `Pending`, `Cancelled`)
- Quick Actions shortcuts and polished placeholder views for unimplemented sections
- Clear toast notifications distinguishing prototype previews from real backend saves

## Running the PHP REST API Foundation

### Requirements
- PHP **8.0+** (verified on XAMPP PHP **8.2.12**)
- No Composer packages or frameworks required

### Option 1: Via XAMPP Apache
1. Start **Apache** in the XAMPP Control Panel.
2. Test the health check endpoint:
   `http://localhost/group5-tour-management/backend/public/api/v1/health`

### Option 2: Via PHP Built-in Server
From the project root:
```powershell
C:\xampp\php\php.exe -S 127.0.0.1:8000 -t backend/public
```
Then open:
`http://127.0.0.1:8000/api/v1/health`

### Available Endpoints
| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Returns API health, version (`1.0.0`), and database status (`not_connected`) |

Expected response (`200 OK`):
```json
{
  "success": true,
  "message": "Tour Management API is running",
  "data": {
    "version": "1.0.0",
    "database": "not_connected"
  }
}
```

### MySQL Database Setup (XAMPP)
1. Start **MySQL** in the XAMPP Control Panel.
2. Create the database and import all 9 tables:
   ```powershell
   Get-Content backend\database\schema.sql -Raw | C:\xampp\mysql\bin\mysql.exe -u root
   ```
3. Import the reproducible Ethiopian demo seed data (safe to re-run via `ON DUPLICATE KEY UPDATE`):
   ```powershell
   Get-Content backend\database\seed.sql -Raw | C:\xampp\mysql\bin\mysql.exe -u root
   ```
4. Copy `backend/.env.example` to `backend/.env` (gitignored) and configure `DB_HOST`, `DB_PORT`, `DB_DATABASE=group5_tour_management`, `DB_USERNAME=root`, `DB_PASSWORD`, and `DB_CHARSET=utf8mb4`.
5. Verify the PDO connection and constraints:
   ```powershell
   C:\xampp\php\php.exe backend\tests\database_tests.php
   ```

### Testing the Backend API
```powershell
# Syntax check all backend PHP files
Get-ChildItem -Path backend -Recurse -Filter *.php | ForEach-Object { C:\xampp\php\php.exe -l $_.FullName }

# Run automated core tests
C:\xampp\php\php.exe backend\tests\run_tests.php
```
See [backend/README.md](backend/README.md) for environment configuration, schema details, and architecture.

## Current Limitations
- Backend authentication, authorization middleware, and business CRUD endpoints are not implemented yet.
- Existing frontend modules and the Tourist Portal still operate on fictional sample data stored in browser `localStorage`.
- Client-side demo auth/RBAC in `assets/js/auth.js` is prototype-only and does not provide real security.
