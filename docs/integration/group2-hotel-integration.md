# Group 2 — Hotel Management Integration

**Current Status:** `MOCK` (read-only discovery via `tourist/assets/js/integrations/mocks/hotels.mock.js`).
**Adapter File:** `tourist/assets/js/integrations/hotels.service.js`.

## Future Integration Requirements

### Read-Only Discovery (Phase 1)
- **Hotel discovery:** Name, ID, description, star rating, amenities.
- **Location:** City, region, address.
- **Room types:** Room names, guest capacity.
- **Room availability:** Count/status of available rooms.
- **Prices:** Starting nightly price, per-room nightly price, currency.
- **Images:** Valid `http://` / `https://` or relative URLs (sanitized by `config.sanitizeImageUrl`).

### Future Write Operations (Phase 2 — Currently Disabled)
- Hotel reservations (`capabilities.hotelReservation: false`).

No fake hotel bookings are permitted in the UI until Group 2 provides a live transactional API.

## Pending Contract Details

| Detail | Value |
|---|---|
| Dev / Staging / Production Base URLs | `PENDING CONFIRMATION FROM PARTNER GROUP` |
| HTTPS Availability | `PENDING CONFIRMATION FROM PARTNER GROUP` |
| Exact Endpoint Paths & Methods | `PENDING CONFIRMATION FROM PARTNER GROUP` |
| Authentication Method | `PENDING CONFIRMATION FROM PARTNER GROUP` |
| CORS Policy | `PENDING CONFIRMATION FROM PARTNER GROUP` |
| Request / Response JSON Schemas | `PENDING CONFIRMATION FROM PARTNER GROUP` |
| Error Format & Status Codes | `PENDING CONFIRMATION FROM PARTNER GROUP` |
| Currency & Pricing Rules | `PENDING CONFIRMATION FROM PARTNER GROUP` |
| Check-in / Check-out Date Format | `PENDING CONFIRMATION FROM PARTNER GROUP` |
| Pagination & Filtering | `PENDING CONFIRMATION FROM PARTNER GROUP` |
| Rate Limits & Timeout Expectations | `PENDING CONFIRMATION FROM PARTNER GROUP` |
| Hotel Reservation Support | `PENDING CONFIRMATION FROM PARTNER GROUP` |
