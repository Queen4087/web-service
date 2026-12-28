# Unified Tourism Platform — Architecture

## Table of Contents

- [System Overview](#system-overview)
- [Architecture Diagram](#architecture-diagram)
- [Data Source Distinction](#data-source-distinction)
- [Authentication & Security Boundaries](#authentication--security-boundaries)
- [Service-Status Management & Error Isolation](#service-status-management--error-isolation)
- [Replacing Mock Adapters with Live Partner APIs](#replacing-mock-adapters-with-live-partner-apis)

## System Overview

The Unified Tourism Platform brings together **four independent group services** inside the Group 5 Tourist Portal (`tourist/index.html`) without sharing databases or coupling backend deployments.

- **Tourist Portal (`tourist/`):** Single editorial web app with 8 navigation sections (`Home`, `Destinations`, `Tour Packages`, `Hotels`, `Restaurants`, `Transportation`, `My Bookings`, `My Profile`).
- **Group 5 Backend (`backend/`):** Plain PHP 8.2 REST API + MariaDB 10.4 (11 normalized tables, PDO prepared statements).
- **Integration Layer (`tourist/assets/js/integrations/`):** Independent config registry, isolated external HTTP client, status manager, 4 service adapters, and 3 mock adapters.

## Architecture Diagram

```mermaid
flowchart TD
    TP["Tourist Portal (tourist/index.html)"]
    API["Group 5 ApiClient (credentials: include + CSRF)"]
    EXT["External http-client.js (credentials: omit, no CSRF)"]
    SVC5["tours.service.js (LIVE)"]
    SVC1["restaurants.service.js (MOCK)"]
    SVC2["hotels.service.js (MOCK)"]
    SVC3["transportation.service.js (MOCK)"]
    G5["Group 5 PHP REST API (/api/v1)"]
    DB5["Group 5 MariaDB"]
    G1["Group 1 Restaurant API (Pending)"]
    G2["Group 2 Hotel API (Pending)"]
    G3["Group 3 Transport API (Pending)"]
    M1["restaurants.mock.js"]
    M2["hotels.mock.js"]
    M3["transportation.mock.js"]

    TP --> SVC5
    TP --> SVC1
    TP --> SVC2
    TP --> SVC3
    SVC5 --> API --> G5 --> DB5
    SVC1 --> M1
    SVC2 --> M2
    SVC3 --> M3
    SVC1 -. "future live" .-> EXT -.-> G1
    SVC2 -. "future live" .-> EXT -.-> G2
    SVC3 -. "future live" .-> EXT -.-> G3
```

## Data Source Distinction

| Data Type | Badge Shown in UI | Behavior on Failure |
|---|---|---|
| Group 5 live tour data | `Connected` / `LIVE API` | Shows `Temporarily Unavailable` + Retry (no mock fallback) |
| External partner live data (future) | `Connected` | Shows `Temporarily Unavailable` + Retry (no mock fallback) |
| Mock / demonstration data | `Mock Data — Demo` / `DEMO DATA` | Never labeled as live or verified partner data |

## Authentication & Security Boundaries

1. **Staff Session Realm:** `G5_TOUR_SESSID`, `_csrf_token`, `users` table, server-side RBAC. Completely isolated from the Tourist Portal.
2. **Tourist Session Realm:** `G5_TOURIST_SESSID`, `_tourist_csrf_token`, `tourists` table, ownership enforced in SQL (`b.tourist_id = :tourist_id`).
3. **External Partner Calls:** `http-client.js` enforces `credentials: 'omit'`, strips `Cookie`/`Set-Cookie`/`X-CSRF-Token`, uses `AbortController` timeouts (`8000` ms default), and never invokes Group 5's `unauthorizedHandler`.
4. **Output Safety:** All external text is escaped via `ApiClient.escapeHtml()` and all image URLs pass `config.sanitizeImageUrl()` (rejecting `javascript:`, `data:`, and `//` URLs).

## Service-Status Management & Error Isolation

- `service-status.js` tracks each service independently (`loading`, `connected`, `mock`, `unavailable`, `disabled`).
- `partner-sections.js` initializes Hotels, Restaurants, and Transportation with `Promise.allSettled()`, so an outage in one service never prevents the others from rendering.
- `app.js` updates Group 5 Tours status strictly from real `/public/*` request outcomes.

## Replacing Mock Adapters with Live Partner APIs

1. Complete the partner checklist in [../integration/integration-checklist.md](../integration/integration-checklist.md).
2. Configure the partner's verified `baseUrl` in `tourist/assets/js/integrations/config.js` (or `window.G5_INTEGRATION_OVERRIDES`).
3. Implement endpoint paths and response mapping inside the corresponding `*.service.js` using `http-client.js`.
4. Flip `mode` from `'mock'` to `'live'`.
5. Run error, timeout, XSS, cookie-isolation, and regression tests before approval.
