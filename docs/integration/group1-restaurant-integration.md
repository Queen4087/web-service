# Group 1 — Restaurant Management Integration

**Current Status:** `MOCK` (read-only discovery via `tourist/assets/js/integrations/mocks/restaurants.mock.js`).
**Adapter File:** `tourist/assets/js/integrations/restaurants.service.js`.

## Future Integration Requirements

### Read-Only Discovery (Phase 1)
- **Restaurant discovery:** Name, ID, short/full description, cuisine type.
- **Restaurant details & location:** City, region, address.
- **Menu listings & prices:** Item names, categories, descriptions, unit prices, currency.
- **Availability / opening hours:** Opening hours, price range, rating.
- **Images:** Valid `http://` / `https://` or relative URLs (sanitized by `config.sanitizeImageUrl`).

### Future Write Operations (Phase 2 — Currently Disabled)
- Table reservations (`capabilities.tableReservation: false`).
- Food ordering (`capabilities.foodOrder: false`).

No fake reservations or orders are permitted in the UI until Group 1 provides a live transactional API.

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
| Pagination & Filtering | `PENDING CONFIRMATION FROM PARTNER GROUP` |
| Rate Limits & Timeout Expectations | `PENDING CONFIRMATION FROM PARTNER GROUP` |
| Table Reservation / Food Order Support | `PENDING CONFIRMATION FROM PARTNER GROUP` |
