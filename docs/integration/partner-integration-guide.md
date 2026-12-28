# Partner Integration Guide — Unified Tourism Platform

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [Integration Principles](#integration-principles)
- [Current Integration Status](#current-integration-status)
- [Information Required from Each Partner Group](#information-required-from-each-partner-group)
- [Partner Authentication Strategy (Documentation Only)](#partner-authentication-strategy-documentation-only)
- [Rate Limiting & Timeout Guidance](#rate-limiting--timeout-guidance)

## Architecture Overview

```text
                 Tourist Portal
                       |
       +---------------+---------------+---------------+
       |               |               |               |
   Group 5         Group 1         Group 2         Group 3
    Tours        Restaurants        Hotels      Transportation
     LIVE          PENDING         PENDING         PENDING
```

## Integration Principles

- Each group owns its own backend server, business logic, and database.
- **No group directly connects to another group's database.** All communication occurs over HTTP/JSON REST APIs.
- Group 5's Tourist Portal currently runs **LIVE** against Group 5's public and tourist APIs.
- Groups 1, 2, and 3 currently run behind **MOCK** adapters (`tourist/assets/js/integrations/mocks/*.mock.js`) with explicit `DEMO DATA` indicators.
- Real partner APIs replace mock adapters only after each group confirms its written contract.
- External requests use the isolated `tourist/assets/js/integrations/http-client.js` (`credentials: 'omit'`, zero Group 5 cookies or CSRF headers).
- Failed `live` requests **never** silently fall back to mock data.

## Current Integration Status

| Service | Group | Mode | Integration Doc |
|---|---|---|---|
| Tour Management | Group 5 | **LIVE** | [group5-tour-service.md](group5-tour-service.md) |
| Restaurant Management | Group 1 | **MOCK** (`PENDING CONFIRMATION FROM PARTNER GROUP`) | [group1-restaurant-integration.md](group1-restaurant-integration.md) |
| Hotel Management | Group 2 | **MOCK** (`PENDING CONFIRMATION FROM PARTNER GROUP`) | [group2-hotel-integration.md](group2-hotel-integration.md) |
| Taxi & Transportation | Group 3 | **MOCK** (`PENDING CONFIRMATION FROM PARTNER GROUP`) | [group3-transportation-integration.md](group3-transportation-integration.md) |

## Information Required from Each Partner Group

Before transitioning a partner service from `MOCK` to `LIVE`, please provide:

1. **Service name & responsible group** — `PENDING CONFIRMATION FROM PARTNER GROUP`
2. **Development / staging / production base URLs** — `PENDING CONFIRMATION FROM PARTNER GROUP`
3. **HTTPS availability** — `PENDING CONFIRMATION FROM PARTNER GROUP`
4. **Endpoint paths & HTTP methods** — `PENDING CONFIRMATION FROM PARTNER GROUP`
5. **Authentication mechanism** (public vs API key vs Bearer token) — `PENDING CONFIRMATION FROM PARTNER GROUP`
6. **CORS policy** (allowed origins, headers, credentials) — `PENDING CONFIRMATION FROM PARTNER GROUP`
7. **Request JSON schemas** — `PENDING CONFIRMATION FROM PARTNER GROUP`
8. **Response JSON schemas** — `PENDING CONFIRMATION FROM PARTNER GROUP`
9. **Error response format & HTTP status codes** — `PENDING CONFIRMATION FROM PARTNER GROUP`
10. **Currency & pricing rules** — `PENDING CONFIRMATION FROM PARTNER GROUP`
11. **Pagination & filtering parameters** — `PENDING CONFIRMATION FROM PARTNER GROUP`
12. **Rate limits & `Retry-After` behavior** — `PENDING CONFIRMATION FROM PARTNER GROUP`
13. **Timeout expectations** (our client default is `8000` ms) — `PENDING CONFIRMATION FROM PARTNER GROUP`
14. **Availability of read vs write operations** — `PENDING CONFIRMATION FROM PARTNER GROUP`
15. **API versioning & backward-compatibility policy** — `PENDING CONFIRMATION FROM PARTNER GROUP`

## Partner Authentication Strategy (Documentation Only)

No partner API key middleware is currently implemented in Group 5. The public endpoints listed in [group5-tour-service.md](group5-tour-service.md) require **no authentication**.

If Group 5 and partner groups later agree to protect partner-only endpoints:

- Partner credentials must remain **completely separate** from staff (`G5_TOUR_SESSID`) and tourist (`G5_TOURIST_SESSID`) sessions.
- Private API keys or tokens must **never** be placed in frontend JavaScript — if a partner requires secret keys, route requests through a server-side backend proxy configured via `.env`.
- Recommended server-to-server mechanism: hashed per-group API keys (`hash_equals()` against SHA-256 hashes) with explicit scope restrictions and zero PII exposure.

## Rate Limiting & Timeout Guidance

- Tourist Portal external client timeout default: `8000` ms (`AbortController`).
- Partners should return HTTP `429` with a numeric `Retry-After` header when rate limiting callers.
- On Group 5's backend, fixed-window rate limiting currently protects login endpoints (`login_attempts` table); public catalog routes do not currently apply per-IP throttling.
