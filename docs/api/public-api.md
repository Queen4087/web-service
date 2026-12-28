# Public Catalog API Reference

Verified against `backend/app/Controllers/HealthController.php` and `backend/app/Controllers/PublicCatalogController.php`.

All endpoints below are **read-only**, require **no authentication**, require **no CSRF token**, and expose **zero PII, staff credentials, internal notes, or financial ledgers**.

## Endpoints Summary

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/health` | API and MariaDB connectivity status |
| `GET` | `/api/v1/public/destinations` | Active destinations list |
| `GET` | `/api/v1/public/packages` | Active tour packages list |
| `GET` | `/api/v1/public/packages/{id}` | Single active package, itinerary & open departures |
| `GET` | `/api/v1/public/schedules` | Open `Upcoming`, non-past, non-full departures |

## Pagination Defaults

- `page`: default `1`, minimum `1`.
- `per_page`: default `12`, maximum `100`.
- Response `pagination` object: `page`, `per_page`, `total`, `total_pages`, `has_next`, `has_prev`.

## `GET /api/v1/health`

Returns `{ version, database }` where `database` is one of `connected`, `not_connected`, or `unavailable`.

## `GET /api/v1/public/destinations`

- **Query parameters:** `page`, `per_page`, `search`, `region`, `sort` (`name`, `city`, `region`, `package_count`), `order` (`asc`, `desc`).
- **Filter guarantee:** Always restricts to `status = 'Active'`.
- **Returns:** `items[]` (`id`, `name`, `city`, `region`, `short_description`, `full_description`, `image_path`, `image_alt`, `package_count`), `regions[]`, and `pagination`.

## `GET /api/v1/public/packages`

- **Query parameters:** `page`, `per_page`, `search`, `sort` (`name`, `price`, `duration_days`, `max_participants`), `order` (`asc`, `desc`).
- **Filter guarantee:** Always restricts to `status = 'Active'`.
- **Returns:** `items[]` (`id`, `name`, `short_description`, `full_description`, `cover_image`, `duration_days`, `price`, `max_participants`, `destinations[]`, `destination_count`, `itinerary_count`) and `pagination`.

## `GET /api/v1/public/packages/{id}`

- Returns `400` if `id` is empty or `> 64` chars; `404` if not found or inactive.
- **Returns:** `package` object including ordered `destinations[]`, ordered `itineraries[]`, and up to `50` eligible `available_schedules[]`.

## `GET /api/v1/public/schedules`

- **Query parameters:** `page`, `per_page`, `package_id`, `search`, `date_from` (`YYYY-MM-DD`), `date_to` (`YYYY-MM-DD`), `sort` (`departure_date`, `return_date`, `price`, `available_spaces`), `order` (`asc`, `desc`).
- **Eligibility guarantee:** Returns only `s.status = 'Upcoming'`, `p.status = 'Active'`, `s.departure_date >= today`, and `available_spaces > 0`.
- **Guide privacy guarantee:** Exposes only `full_name`, `bio`, `years_experience`, `languages[]`, `specialties[]`, and `profile_image` — never `email`, `phone`, `user_id`, or internal notes.

See [openapi.yaml](openapi.yaml) for full schemas and [../integration/group5-tour-service.md](../integration/group5-tour-service.md) for copy-paste examples.
