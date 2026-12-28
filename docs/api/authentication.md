# Authentication, Sessions, CSRF & CORS

Verified against `backend/config/app.php`, `backend/app/Core/SessionManager.php`, `backend/app/Middleware/{AuthMiddleware,TouristAuthMiddleware,CsrfMiddleware,CorsMiddleware}.php`, and `backend/app/Services/{AuthService,TouristAuthService,RateLimiter}.php`.

## Table of Contents

- [Session Separation](#session-separation)
- [Cookie Security Attributes](#cookie-security-attributes)
- [CSRF Synchronizer-Token Protection](#csrf-synchronizer-token-protection)
- [Login, Logout & Session Revocation](#login-logout--session-revocation)
- [Login Rate Limiting](#login-rate-limiting)
- [CORS Behavior](#cors-behavior)
- [External Partner Isolation](#external-partner-isolation)

## Session Separation

Group 5 enforces **strict isolation** between staff and tourist authentication:

| Concern | Staff Realm (Internal) | Tourist Realm (Customer Portal) |
|---|---|---|
| Database table | `users` | `tourists` |
| Session cookie | `G5_TOUR_SESSID` (`SESSION_NAME`) | `G5_TOURIST_SESSID` (`TOURIST_SESSION_NAME`) |
| Metadata key | `_auth_meta` | `_tourist_meta` |
| Identity key | `_auth_user` (`id`, `role`, `session_version`) | `_tourist_user` |
| CSRF token key | `_csrf_token` | `_tourist_csrf_token` |
| CSRF bootstrap | `GET /api/v1/auth/csrf` | `GET /api/v1/tourist/auth/csrf` |
| Middleware | `AuthMiddleware` + `RoleMiddleware` | `TouristAuthMiddleware` |

A staff session cookie cannot access tourist routes, and a tourist session cookie cannot access staff routes. Likewise, CSRF tokens are **not** interchangeable across realms.

## Cookie Security Attributes

Configured in `backend/config/app.php` (overridable via `backend/.env`):

- `HttpOnly`: always `true`.
- `SameSite`: defaults to `Lax` (`SESSION_SAMESITE`). `SameSite=None` always forces `Secure=true` and `HttpOnly=true`.
- `Secure`:
  - `APP_ENV=development` with blank `SESSION_SECURE`: auto-detects HTTPS (`detectHttps`) so local HTTP works.
  - `APP_ENV=production` with blank `SESSION_SECURE`: **defaults to `true` (fail-safe)**.
  - `X-Forwarded-Proto` is ignored unless `REMOTE_ADDR` strictly matches `TRUSTED_PROXIES`.
- `lifetime`: `28800` seconds (8 hours absolute lifetime).
- `idle_timeout`: `1800` seconds (30 minutes inactivity timeout).

## CSRF Synchronizer-Token Protection

All state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) — including pre-authentication login, logout, and tourist registration — require the `X-CSRF-Token` header:

1. Client calls `GET /api/v1/tourist/auth/csrf` (or `/api/v1/auth/csrf` for staff) with `credentials: 'include'`.
2. Server responds with `{ "success": true, "data": { "csrf_token": "<64-hex-placeholder>" } }`.
3. Client includes `X-CSRF-Token: <token>` on every mutation.
4. `CsrfMiddleware` validates the token using constant-time `hash_equals()`.
5. Missing, invalid, or cross-namespace tokens return HTTP `403` with `data.code = "csrf_mismatch"`.
6. Successful login rotates the CSRF token and returns the new value in `data.csrf_token`.

In the frontend, `assets/js/api.js` stores CSRF tokens **in memory only** (never `localStorage`), clears them on `401`/logout, and retries **at most once** upon receiving `403 csrf_mismatch`.

## Login, Logout & Session Revocation

- Passwords are stored exclusively with `password_hash()` (`PASSWORD_BCRYPT`, cost `10`) and verified with `password_verify()`.
- Session IDs are regenerated immediately upon successful login.
- `logout` destroys the server session cleanly.
- **Cross-device revocation (`session_version`):**
  - **Tourists:** Changing password (`POST /api/v1/tourist/auth/change-password`) atomically increments `tourists.session_version` and destroys the current session. Every other active device receives `401` on its next request.
  - **Staff (internal):** Password change, role change, or account deactivation atomically increments `users.session_version`, immediately revoking all existing staff sessions (`401`).
- `password_hash` and `session_version` are **never** returned in API responses.

## Login Rate Limiting

`RateLimiter` uses a MariaDB **fixed-window counter** in the `login_attempts` table (not a sliding-window event log):

- Separate `staff` and `tourist` scopes.
- Defaults (configurable via `.env`):
  - `5` failed attempts per `scope + ip_address + email_hash` within `900` seconds.
  - `20` failed attempts per `scope + ip_address` within `900` seconds.
- Stores only lowercase-normalized SHA-256 `email_hash` (never plaintext emails or passwords).
- Locked logins return HTTP `429` with a `Retry-After` header.

## CORS Behavior

Configured in `backend/config/app.php` and enforced by `CorsMiddleware`:

- Wildcard origin (`*`) is explicitly rejected when credentials are enabled.
- Default local dev origins include `http://localhost`, `http://127.0.0.1`, ports `8000` and `3000`.
- Allowed methods: `GET, POST, PUT, PATCH, DELETE, OPTIONS`.
- Allowed headers: `Content-Type, Authorization, X-Requested-With, Accept, X-CSRF-Token`.
- Disallowed `OPTIONS` preflight origins return HTTP `403`.

## External Partner Isolation

External requests made by the Tourist Portal to Groups 1, 2, and 3 use the isolated `tourist/assets/js/integrations/http-client.js`:

- Enforces `credentials: 'omit'` — Group 5 session cookies are **never** sent externally.
- Explicitly strips `Cookie`, `Set-Cookie`, and `X-CSRF-Token` headers.
- Never calls Group 5's `ApiClient` or triggers Group 5 logout if an external partner returns `401` or `403`.

*(Partner authentication for Groups 1–3 calling Group 5 is **documentation only** at this stage; no API keys or partner middleware are implemented.)*
