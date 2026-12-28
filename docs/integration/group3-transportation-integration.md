# Group 3 — Taxi & Transportation Integration

**Current Status:** `MOCK` (read-only discovery & demo fare estimator via `tourist/assets/js/integrations/mocks/transportation.mock.js`).
**Adapter File:** `tourist/assets/js/integrations/transportation.service.js`.

## Future Integration Requirements

### Read-Only Discovery (Phase 1)
- **Vehicle discovery:** Provider name, vehicle type, model, features.
- **Capacity:** Passenger capacity, luggage capacity.
- **Transportation routes:** Pickup area and destination area.
- **Fare estimates:** Estimated fare amount and currency (always labeled as an estimate).
- **Estimated duration:** Travel duration estimate in minutes.
- **Images:** Valid `http://` / `https://` or relative URLs (sanitized by `config.sanitizeImageUrl`).

### Future Write Operations (Phase 2 — Currently Disabled)
- Ride requests (`capabilities.rideRequest: false`).
- Ride status tracking (`PENDING CONFIRMATION FROM PARTNER GROUP`).

No fake ride requests are permitted in the UI until Group 3 provides a live transactional API.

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
| Currency & Fare Estimation Rules | `PENDING CONFIRMATION FROM PARTNER GROUP` |
| Pagination & Filtering | `PENDING CONFIRMATION FROM PARTNER GROUP` |
| Rate Limits & Timeout Expectations | `PENDING CONFIRMATION FROM PARTNER GROUP` |
| Ride Request & Status Tracking Support | `PENDING CONFIRMATION FROM PARTNER GROUP` |
