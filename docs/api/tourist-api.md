# Tourist Self-Service API Reference

Verified against `backend/app/Controllers/TouristAuthController.php`, `backend/app/Services/TouristAuthService.php`, and `backend/app/Controllers/TouristBookingController.php`.

All tourist routes use the isolated `G5_TOURIST_SESSID` cookie and tourist CSRF token (`X-CSRF-Token` from `GET /api/v1/tourist/auth/csrf`).

## Endpoints Overview

| Method | Path | Session Required | CSRF Required | Status Codes |
|---|---|---|---|---|
| `GET` | `/api/v1/tourist/auth/csrf` | No | No | `200` |
| `POST` | `/api/v1/tourist/auth/register` | No | Yes | `201`, `403`, `409`, `422` |
| `POST` | `/api/v1/tourist/auth/login` | No | Yes | `200`, `401`, `403`, `422`, `429` |
| `POST` | `/api/v1/tourist/auth/logout` | No | Yes | `200`, `403` |
| `GET` | `/api/v1/tourist/auth/me` | Yes | No | `200`, `401` |
| `PUT` | `/api/v1/tourist/auth/me` | Yes | Yes | `200`, `401`, `403`, `409`, `422` |
| `POST` | `/api/v1/tourist/auth/change-password` | Yes | Yes | `200`, `401`, `403`, `422` |
| `GET` | `/api/v1/tourist/bookings` | Yes | No | `200`, `401`, `422` |
| `POST` | `/api/v1/tourist/bookings` | Yes | Yes | `201`, `401`, `403`, `409`, `422` |
| `GET` | `/api/v1/tourist/bookings/{id}` | Yes | No | `200`, `400`, `401`, `404` |
| `POST` | `/api/v1/tourist/bookings/{id}/cancel` | Yes | Yes | `200`, `400`, `401`, `403`, `404`, `409` |

## Important Request Field Rules

- **Registration (`POST /tourist/auth/register`):**
  - Required: `full_name`, `email`, `password` (min 8 chars, at least 1 letter + 1 number), `password_confirmation`.
  - Optional: `phone`.
  - Forbidden (rejected with `422`): `id`, `role`, `status`, `password_hash`, `session_version`, `created_at`, `updated_at`.
- **Change password (`POST /tourist/auth/change-password`):**
  - Required: `current_password`, `new_password`, **`new_password_confirmation`** *(note the `new_` prefix)*.
  - Revokes all active sessions across devices (`tourists.session_version` increments atomically).
- **Create booking (`POST /tourist/bookings`):**
  - Accepted: `schedule_id` (required), `participants` (required positive integer), `notes` (optional, max 2000 chars).
  - Server ignores client-supplied identity, pricing, or statuses; snapshots `tourists` profile; computes authoritative price from `tour_packages.price` in integer cents; locks schedule row (`FOR UPDATE`); initializes `booking_status = 'Pending'`, `payment_status = 'Unpaid'`.
- **Cancel booking (`POST /tourist/bookings/{id}/cancel`):**
  - Permitted only when `booking_status` is `Pending` or `Confirmed`, `schedule.status` is `Upcoming`, and `departure_date > today`.
  - Atomically releases seats without creating, modifying, or deleting `booking_payments` rows (`automatic_refund: false`).
- **Ownership guarantee:** Every `GET`/`cancel` query includes `b.tourist_id = :tourist_id`. Accessing another tourist's booking, a staff-only booking, or a nonexistent ID returns the identical `404 Booking not found.` response.

For exact JSON schemas, see [openapi.yaml](openapi.yaml).
