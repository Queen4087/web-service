# Group 5 Tour Management System

## Project Purpose
The **Group 5 Tour Management System** is a university Web Services course project where Group 5 acts as a **Tour Management service provider**. The final system will combine a web management interface with REST APIs consumable by other student groups.

This project is being developed incrementally. Currently, it includes the **Milestone 1 backend foundation folder structure** and the **first static frontend Admin Dashboard prototype**.

## Technology Stack

### Current Frontend Prototype
- **Markup & Styling:** HTML5 and CSS3 (CSS custom properties, light/dark themes, responsive grid/flexbox)
- **Interactivity:** Vanilla JavaScript (ES6+, no libraries or frameworks)
- **Charts & Icons:** Hand-crafted inline SVG (no chart or icon frameworks)
- **Data:** Local fictional JavaScript sample data (`assets/js/data.js`)

### Planned Full System Stack
- **Backend:** Plain PHP (OOP, PDO with prepared statements, `password_hash()` / `password_verify()`)
- **Database:** MySQL
- **API Style:** REST (JSON)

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

## Current Limitations
- No database connection, PHP backend processing, authentication, or REST API calls exist yet.
- All metrics, bookings, destinations, and user details are fictional sample data stored in `assets/js/data.js`.
- Secondary management modules (Destinations, Tour Packages, Tour Guides, Tour Schedules, Bookings, Participants, User Management, Settings) are intentionally rendered as planned placeholder views.
