# Partner Integration Checklist (`MOCK` → `LIVE`)

Use this checklist before promoting any external service from `mode: 'mock'` to `mode: 'live'` inside `tourist/assets/js/integrations/config.js`.

## Shared Verification Gate (All Partner Groups)

- [ ] Written API contract received (OpenAPI or equivalent documentation).
- [ ] Authentication method reviewed (no secret keys placed in frontend JavaScript).
- [ ] CORS policy confirmed for the Tourist Portal origin (or server-side proxy approved).
- [ ] Base URL configured for target environment (HTTPS preferred/required in production).
- [ ] Real endpoint paths mapped inside the service adapter (no guessed paths).
- [ ] Response fields mapped and sanitized (`ApiClient.escapeHtml`, `config.sanitizeImageUrl`).
- [ ] HTTP errors (`400`, `401`, `403`, `404`, `429`, `500`), invalid JSON, and empty responses tested.
- [ ] Request timeout (`AbortController`, default `8000` ms) tested.
- [ ] Unavailable service state renders cleanly with **no silent fallback to mock data**.
- [ ] Confirmed zero Group 5 cookies or `X-CSRF-Token` headers are sent externally (`credentials: 'omit'`).
- [ ] Confirmed external `401`/`403` never triggers Group 5 logout or login modal.
- [ ] Confirmed failure in this service does **not** break the other three services.
- [ ] Read vs write permissions confirmed (`capabilities.*` updated only for verified endpoints).
- [ ] Final integration review approved by both groups.

## Group 1 — Restaurant Management

- [ ] Contract received from Group 1 (`docs/integration/group1-restaurant-integration.md` updated).
- [ ] Authentication & CORS verified.
- [ ] Base URL configured in `config.js` (or runtime override).
- [ ] Restaurant listing, detail, location, menu, price, and hours mapped in `restaurants.service.js`.
- [ ] Image URLs verified safe and reachable.
- [ ] Error, timeout, unavailable, and independent-failure tests passed.
- [ ] Table reservation / food order capabilities verified or left `false`.
- [ ] `DEMO DATA` banner/badge confirmed hidden only when `isMock === false` and live call succeeds.
- [ ] Approved to switch `restaurants.mode` from `'mock'` to `'live'`.

## Group 2 — Hotel Management

- [ ] Contract received from Group 2 (`docs/integration/group2-hotel-integration.md` updated).
- [ ] Authentication & CORS verified.
- [ ] Base URL configured in `config.js` (or runtime override).
- [ ] Hotel listing, detail, location, room types, availability, and nightly prices mapped in `hotels.service.js`.
- [ ] Image URLs verified safe and reachable.
- [ ] Error, timeout, unavailable, and independent-failure tests passed.
- [ ] Hotel reservation capability verified or left `false`.
- [ ] `DEMO DATA` banner/badge confirmed hidden only when `isMock === false` and live call succeeds.
- [ ] Approved to switch `hotels.mode` from `'mock'` to `'live'`.

## Group 3 — Taxi & Transportation

- [ ] Contract received from Group 3 (`docs/integration/group3-transportation-integration.md` updated).
- [ ] Authentication & CORS verified.
- [ ] Base URL configured in `config.js` (or runtime override).
- [ ] Vehicle listing, route areas, capacities, fare estimate, and duration mapped in `transportation.service.js`.
- [ ] Image URLs verified safe and reachable.
- [ ] Error, timeout, unavailable, and independent-failure tests passed.
- [ ] Ride request & status tracking capabilities verified or left `false`.
- [ ] `DEMO DATA` banner/badge confirmed hidden only when `isMock === false` and live call succeeds.
- [ ] Approved to switch `transportation.mode` from `'mock'` to `'live'`.
