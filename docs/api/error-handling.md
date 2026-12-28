# Error Handling & Response Envelope

Verified against `backend/app/Core/Response.php`, `backend/app/Core/Router.php`, `backend/app/Middleware/CsrfMiddleware.php`, and `backend/public/index.php`.

## Standard JSON Envelope

Every API response (except `204 No Content` CORS preflights) uses this structure:

```json
{
  "success": true,
  "message": "Human-readable summary",
  "data": {}
}
```

For errors, `success` is `false` and `data` is either `null` or contains structured details (such as `errors`, `code`, or `allowed_methods`).

## Error Examples (Actual Implementation Formats)

### 400 Bad Request — Malformed JSON or Invalid ID

```json
{
  "success": false,
  "message": "Malformed JSON request body",
  "data": {
    "detail": "Syntax error"
  }
}
```

### 401 Unauthorized — Missing, Expired, or Revoked Session

```json
{
  "success": false,
  "message": "Tourist authentication required.",
  "data": null
}
```

Revoked tourist session after password change:

```json
{
  "success": false,
  "message": "Session has been revoked because your password was changed. Please sign in again.",
  "data": null
}
```

### 403 Forbidden — CSRF Mismatch (`data.code = "csrf_mismatch"`)

Returned by `CsrfMiddleware` on missing, invalid, or cross-namespace `X-CSRF-Token`:

```json
{
  "success": false,
  "message": "Invalid or missing CSRF token. Please refresh and try again.",
  "data": {
    "code": "csrf_mismatch"
  }
}
```

### 404 Not Found — Missing Route or Unowned Resource

```json
{
  "success": false,
  "message": "Booking not found.",
  "data": null
}
```

### 405 Method Not Allowed

Includes an `Allow` response header:

```json
{
  "success": false,
  "message": "Method not allowed",
  "data": {
    "allowed_methods": ["GET", "OPTIONS"]
  }
}
```

### 409 Conflict — Capacity, Duplicate, or Lifecycle Violation

Example when requested seats exceed schedule capacity:

```json
{
  "success": false,
  "message": "Insufficient schedule capacity. Requested 6 participants, only 2 spaces remaining.",
  "data": {
    "max_participants": 12,
    "booked_participants": 10,
    "available_spaces": 2
  }
}
```

### 422 Unprocessable Entity — Validation Errors

```json
{
  "success": false,
  "message": "Validation failed.",
  "data": {
    "errors": {
      "email": ["The email field must be a valid email address."],
      "password": ["Password must be at least 8 characters and contain both a letter and a number."]
    }
  }
}
```

### 429 Too Many Requests — Login Rate Limit

Includes the `Retry-After` HTTP header (seconds remaining in the fixed window):

```json
{
  "success": false,
  "message": "Too many failed login attempts. Please try again later.",
  "data": null
}
```

### 500 Internal Server Error

When `APP_DEBUG=false` (production default), internal stack traces and SQL details are logged privately to `backend/storage/logs/api.log` and never exposed to clients:

```json
{
  "success": false,
  "message": "Internal server error",
  "data": null
}
```
