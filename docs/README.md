# Group 5 Unified Tourism Platform — Documentation Index

Welcome to the API and integration documentation for the **Group 5 Tour Management System** and the **Unified Tourism Platform**.

## Table of Contents

- [Platform Services Overview](#platform-services-overview)
- [API Reference](#api-reference)
- [Partner Integration Guides](#partner-integration-guides)
- [Architecture](#architecture)
- [Scope & Boundary Note](#scope--boundary-note)

## Platform Services Overview

| Service | Owner | Current Status in Tourist Portal |
|---|---|---|
| Tour Management API | **Group 5 (This Project)** | **LIVE** — backed by plain PHP 8.2 REST API & MariaDB 10.4 |
| Restaurant Management API | Group 1 | **MOCK** — `PENDING CONFIRMATION FROM PARTNER GROUP` |
| Hotel Management API | Group 2 | **MOCK** — `PENDING CONFIRMATION FROM PARTNER GROUP` |
| Taxi & Transportation API | Group 3 | **MOCK** — `PENDING CONFIRMATION FROM PARTNER GROUP` |

## API Reference

- [openapi.yaml](api/openapi.yaml) — OpenAPI `3.0.3` specification for Group 5's public catalog and tourist-facing REST endpoints.
- [public-api.md](api/public-api.md) — Public read-only endpoints safe for consumption by Groups 1, 2, and 3 (zero authentication required).
- [tourist-api.md](api/tourist-api.md) — Tourist authentication, profile, password management, and self-service booking endpoints.
- [authentication.md](api/authentication.md) — Session isolation (`G5_TOUR_SESSID` vs `G5_TOURIST_SESSID`), CSRF tokens (`X-CSRF-Token`), revocation, rate limiting, and CORS.
- [error-handling.md](api/error-handling.md) — Standard `{ success, message, data }` JSON envelope, HTTP status codes, validation errors, and real error codes.

## Partner Integration Guides

- [partner-integration-guide.md](integration/partner-integration-guide.md) — Overall integration architecture, rules, and required contract questionnaire for partner groups.
- [group5-tour-service.md](integration/group5-tour-service.md) — How Groups 1, 2, and 3 can consume Group 5's public Tour APIs (with HTTP & JSON examples).
- [group1-restaurant-integration.md](integration/group1-restaurant-integration.md) — Group 1 Restaurant integration requirements & pending contract details.
- [group2-hotel-integration.md](integration/group2-hotel-integration.md) — Group 2 Hotel integration requirements & pending contract details.
- [group3-transportation-integration.md](integration/group3-transportation-integration.md) — Group 3 Taxi & Transportation integration requirements & pending contract details.
- [integration-checklist.md](integration/integration-checklist.md) — Practical checklists for promoting each partner service from `MOCK` to `LIVE`.

## Architecture

- [unified-tourism-platform.md](architecture/unified-tourism-platform.md) — Complete system architecture, request flows, Mermaid diagram, adapter isolation, and security boundaries.

## Scope & Boundary Note

- All endpoints documented here were verified directly against `backend/app/Routes/api.php`, controllers, services, middleware, and `backend/config/app.php`.
- **Internal staff endpoints** (`/api/v1/auth/*`, `/destinations`, `/packages`, `/guides`, `/schedules`, `/bookings`, `/payments`, `/users`, `/reports/*`) are **excluded** from the public/partner OpenAPI specification because they require staff sessions and RBAC permissions (`Admin`, `Manager`, `Tour Guide`).
- Unknown deployment URLs use placeholders (e.g., `http://localhost/group5-tour-management/backend/public`).
- For backend local setup and database migrations, see [../backend/README.md](../backend/README.md).
