# Group 5 — Tour Management Service (API Provider Guide)

This guide explains how **Groups 1, 2, and 3** can consume Group 5's **public read-only REST APIs**.

> **Boundary Guarantee:** Consuming these public endpoints does **not** grant access to Group 5's database, staff management endpoints, tourist accounts, private bookings, or payment ledgers.

## Table of Contents

- [Base URL Configuration](#base-url-configuration)
- [Endpoints](#endpoints)
- [Example Requests & JSON Responses](#example-requests--json-responses)
- [Query Parameters & Pagination](#query-parameters--pagination)
- [Error Handling, CORS & Rate Limiting](#error-handling-cors--rate-limiting)
- [Public vs. Protected Data](#public-vs-protected-data)

## Base URL Configuration

- Local XAMPP placeholder: `http://localhost/group5-tour-management/backend/public`
- Production HTTPS URL: `PENDING DEPLOYMENT URL`
- All routes are prefixed with `/api/v1`.

## Endpoints

| Method | Path | Auth Required | Description |
|---|---|---|---|
| `GET` | `/api/v1/health` | None | API & database connectivity status |
| `GET` | `/api/v1/public/destinations` | None | Active destinations |
| `GET` | `/api/v1/public/packages` | None | Active tour packages with destination summaries |
| `GET` | `/api/v1/public/packages/{id}` | None | Package details, itinerary & up to 50 open departures |
| `GET` | `/api/v1/public/schedules` | None | Open `Upcoming`, non-past, non-full schedules |

## Example Requests & JSON Responses

### 1. Health Check

```http
GET /api/v1/health HTTP/1.1
Accept: application/json
```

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

### 2. List Active Destinations

```http
GET /api/v1/public/destinations?page=1&per_page=12&region=Amhara%20Region HTTP/1.1
Accept: application/json
```

```json
{
  "success": true,
  "message": "Public destinations retrieved successfully.",
  "data": {
    "items": [
      {
        "id": "dest-lalibela",
        "name": "Lalibela",
        "city": "Lalibela",
        "region": "Amhara Region",
        "short_description": "Home to iconic rock-hewn monolithic churches.",
        "full_description": "Detailed destination description...",
        "image_path": "assets/images/lalibela.jpg",
        "image_alt": "Lalibela rock-hewn church",
        "package_count": 1
      }
    ],
    "regions": ["Amhara Region", "Harari Region"],
    "pagination": {
      "page": 1,
      "per_page": 12,
      "total": 1,
      "total_pages": 1,
      "has_next": false,
      "has_prev": false
    }
  }
}
```

### 3. List Active Tour Packages

```http
GET /api/v1/public/packages?search=Simien&sort=price&order=asc HTTP/1.1
Accept: application/json
```

Returns `{ success, message, data: { items: [...], pagination: {...} } }` where each item contains `id`, `name`, `short_description`, `full_description`, `cover_image`, `duration_days`, `price`, `max_participants`, `destinations[]` (`id`, `name`, `city`, `region`, `image_path`, `stop_order`), `destination_count`, and `itinerary_count`.

### 4. Get Package Details

```http
GET /api/v1/public/packages/pkg-simien-adventure HTTP/1.1
Accept: application/json
```

Returns `data.package` with full description, ordered `destinations[]`, ordered `itineraries[]` (`day_number`, `title`, `description`, `destination`), and `available_schedules[]`.

### 5. List Open Upcoming Schedules

```http
GET /api/v1/public/schedules?date_from=2026-01-01&sort=departure_date&order=asc HTTP/1.1
Accept: application/json
```

Each schedule contains `id`, `package_id`, `departure_date`, `return_date`, `max_participants`, `available_spaces`, `status` (`"Upcoming"`), `package` summary, and public-only `guide` fields (`full_name`, `bio`, `years_experience`, `languages[]`, `specialties[]`, `profile_image`).

## Query Parameters & Pagination

- `page`: integer `>= 1` (default `1`).
- `per_page`: integer `1..100` (default `12`).
- `sort` whitelists:
  - Destinations: `name`, `city`, `region`, `package_count`.
  - Packages: `name`, `price`, `duration_days`, `max_participants`.
  - Schedules: `departure_date`, `return_date`, `price`, `available_spaces`.
- `order`: `asc` or `desc`.
- Invalid query parameters return HTTP `422` with `data.errors`.

## Error Handling, CORS & Rate Limiting

- Standard envelope: `{ "success": false, "message": "...", "data": ... }`. See [../api/error-handling.md](../api/error-handling.md).
- **CORS:** Group 5 uses an explicit origin allowlist (`CORS_ALLOWED_ORIGINS` in `backend/.env`). Browser-based partner apps must supply their exact origin to be allowlisted. Server-to-server requests are unaffected by CORS.
- **Rate limiting:** Currently enforced on login endpoints only (`login_attempts`, fixed window). Public catalog endpoints do not currently enforce per-IP rate limiting.

## Public vs. Protected Data

| Exposed on `/api/v1/public/*` | Protected (Never Exposed Publicly) |
|---|---|
| Active destination names, descriptions, images, regions | Inactive/draft destinations or packages |
| Active package prices, durations, itineraries | Staff accounts, roles, `password_hash`, `session_version` |
| Open upcoming schedules & remaining `available_spaces` | Guide emails, phones, `user_id`, internal notes |
| Public guide bio, experience, languages, specialties | Tourist profiles, bookings, payment ledgers, reports |
