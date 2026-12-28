/* ==========================================================================
   GROUP 5 UNIFIED TOURISM PLATFORM — EXTERNAL HTTP CLIENT (STAGE B)
   Strictly isolated HTTP client for external partner APIs (Groups 1, 2, 3).

   Security guarantees:
   - Uses native `fetch` + `AbortController` timeouts.
   - ALWAYS uses `credentials: 'omit'` (never sends Group 5 session cookies).
   - Strips/forbids Group 5 CSRF and auth headers (`X-CSRF-Token`, `Cookie`).
   - NEVER delegates to Group 5 `ApiClient` and NEVER triggers Group 5 logout
     or login modals when an external service returns HTTP 401.
   - NEVER silently falls back to mock data when a live request fails.
   ========================================================================== */

(function () {
    'use strict';

    const DEFAULT_TIMEOUT_MS = 8000;
    const FORBIDDEN_HEADERS = Object.freeze(['cookie', 'set-cookie', 'x-csrf-token']);

    class ExternalHttpError extends Error {
        constructor(message, options) {
            super(message);
            const opts = options || {};
            this.name = 'ExternalHttpError';
            this.code = String(opts.code || 'unknown_error');
            this.serviceId = String(opts.serviceId || '');
            this.status = typeof opts.status === 'number' ? opts.status : 0;
            this.isTimeout = Boolean(opts.isTimeout);
            this.isNetworkError = Boolean(opts.isNetworkError);
            this.isInvalidJson = Boolean(opts.isInvalidJson);
            this.isMissingUrl = Boolean(opts.isMissingUrl);
            this.isAuthError = this.status === 401 || this.status === 403;
            this.details = opts.details !== undefined ? opts.details : null;
        }
    }

    function normalizeBaseUrl(rawUrl) {
        const value = String(rawUrl || '').trim().replace(/\/+$/, '');
        if (!value) return '';
        if (!/^https?:\/\//i.test(value)) {
            return '';
        }
        return value;
    }

    function buildUrl(baseUrl, path, query) {
        const cleanBase = normalizeBaseUrl(baseUrl);
        if (!cleanBase) {
            return '';
        }
        const cleanPath = path ? '/' + String(path).replace(/^\/+/, '') : '';
        let url = cleanBase + cleanPath;

        if (query && typeof query === 'object') {
            const params = new URLSearchParams();
            Object.keys(query).forEach((key) => {
                const val = query[key];
                if (val !== undefined && val !== null && String(val).trim() !== '') {
                    params.append(key, String(val));
                }
            });
            const qs = params.toString();
            if (qs) {
                url += (url.includes('?') ? '&' : '?') + qs;
            }
        }
        return url;
    }

    function sanitizeHeaders(rawHeaders) {
        const headers = { Accept: 'application/json' };
        if (!rawHeaders || typeof rawHeaders !== 'object') {
            return headers;
        }
        Object.keys(rawHeaders).forEach((name) => {
            const lower = String(name).trim().toLowerCase();
            if (!lower || FORBIDDEN_HEADERS.includes(lower)) {
                return;
            }
            const value = rawHeaders[name];
            if (value !== undefined && value !== null && String(value).trim() !== '') {
                headers[name] = String(value);
            }
        });
        return headers;
    }

    function defaultMessageForStatus(status, serviceLabel) {
        const label = serviceLabel || 'External service';
        if (status === 401 || status === 403) {
            return `${label} rejected the request (authentication or access required by that partner service). Your Group 5 session was not affected.`;
        }
        if (status === 404) {
            return `${label} could not find the requested resource.`;
        }
        if (status === 429) {
            return `${label} is temporarily rate-limiting requests. Please try again shortly.`;
        }
        if (status >= 500) {
            return `${label} is temporarily unavailable due to a server error.`;
        }
        return `${label} returned an unexpected error (HTTP ${status}).`;
    }

    /**
     * Executes an isolated external HTTP request.
     *
     * @param {object} options
     * @param {string} options.serviceId
     * @param {string} [options.serviceName]
     * @param {string} options.baseUrl
     * @param {string} [options.path]
     * @param {string} [options.method='GET']
     * @param {object} [options.query]
     * @param {object} [options.headers]
     * @param {*}      [options.body]
     * @param {number} [options.timeoutMs]
     * @returns {Promise<{ ok: true, status: number, data: *, url: string }>}
     */
    async function request(options) {
        const opts = options || {};
        const serviceId = String(opts.serviceId || 'external');
        const serviceName = String(opts.serviceName || serviceId);
        const method = String(opts.method || 'GET').trim().toUpperCase();
        const url = buildUrl(opts.baseUrl, opts.path || '', opts.query);

        if (!url) {
            throw new ExternalHttpError(
                `${serviceName} API URL is not configured yet. Configure a valid http(s) base URL once the partner contract is provided.`,
                {
                    code: 'missing_url',
                    serviceId,
                    isMissingUrl: true
                }
            );
        }

        const timeoutMs = Number.isFinite(Number(opts.timeoutMs)) && Number(opts.timeoutMs) >= 500
            ? Math.round(Number(opts.timeoutMs))
            : DEFAULT_TIMEOUT_MS;

        const headers = sanitizeHeaders(opts.headers);
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        let timedOut = false;
        let timerId = null;

        if (controller) {
            timerId = setTimeout(() => {
                timedOut = true;
                controller.abort();
            }, timeoutMs);
        }

        const fetchOptions = {
            method,
            // CRITICAL: Never send Group 5 cookies or ambient browser credentials to partner origins.
            credentials: 'omit',
            mode: 'cors',
            cache: 'no-store',
            headers
        };

        if (controller) {
            fetchOptions.signal = controller.signal;
        }

        if (opts.body !== undefined && opts.body !== null && method !== 'GET' && method !== 'HEAD') {
            headers['Content-Type'] = 'application/json';
            fetchOptions.body = JSON.stringify(opts.body);
        }

        let response;
        try {
            response = await fetch(url, fetchOptions);
        } catch (err) {
            if (timedOut || (err && err.name === 'AbortError')) {
                throw new ExternalHttpError(
                    `${serviceName} did not respond within ${Math.round(timeoutMs / 1000)}s (request timed out).`,
                    {
                        code: 'timeout',
                        serviceId,
                        isTimeout: true
                    }
                );
            }
            throw new ExternalHttpError(
                `Unable to reach ${serviceName}. The service may be offline or blocking cross-origin requests.`,
                {
                    code: 'network_error',
                    serviceId,
                    isNetworkError: true
                }
            );
        } finally {
            if (timerId !== null) {
                clearTimeout(timerId);
            }
        }

        const status = Number(response.status || 0);
        if (status === 204) {
            if (!response.ok) {
                throw new ExternalHttpError(defaultMessageForStatus(status, serviceName), {
                    code: 'http_error',
                    serviceId,
                    status
                });
            }
            return { ok: true, status, data: null, url };
        }

        let rawText = '';
        try {
            rawText = await response.text();
        } catch (readErr) {
            throw new ExternalHttpError(
                `Failed to read response from ${serviceName}.`,
                {
                    code: 'network_error',
                    serviceId,
                    status,
                    isNetworkError: true
                }
            );
        }

        let parsed = null;
        if (rawText.trim() !== '') {
            try {
                parsed = JSON.parse(rawText);
            } catch (parseErr) {
                if (response.ok) {
                    throw new ExternalHttpError(
                        `${serviceName} returned an invalid JSON response.`,
                        {
                            code: 'invalid_json',
                            serviceId,
                            status,
                            isInvalidJson: true
                        }
                    );
                }
                parsed = null;
            }
        } else if (response.ok) {
            throw new ExternalHttpError(
                `${serviceName} returned an empty response where JSON was expected.`,
                {
                    code: 'invalid_json',
                    serviceId,
                    status,
                    isInvalidJson: true
                }
            );
        }

        if (!response.ok) {
            // IMPORTANT: Do NOT invoke Group 5 ApiClient or trigger Group 5 logout on 401/403.
            const serverMsg = parsed && typeof parsed === 'object' && typeof parsed.message === 'string' && parsed.message.trim()
                ? parsed.message.trim()
                : defaultMessageForStatus(status, serviceName);
            throw new ExternalHttpError(serverMsg, {
                code: status === 401 || status === 403 ? 'external_auth_error' : 'http_error',
                serviceId,
                status,
                details: parsed
            });
        }

        return { ok: true, status, data: parsed, url };
    }

    function get(options) {
        return request(Object.assign({}, options || {}, { method: 'GET' }));
    }

    function post(options) {
        return request(Object.assign({}, options || {}, { method: 'POST' }));
    }

    window.G5Integrations = window.G5Integrations || {};
    window.G5Integrations.httpClient = Object.freeze({
        ExternalHttpError,
        FORBIDDEN_HEADERS,
        normalizeBaseUrl,
        buildUrl,
        request,
        get,
        post
    });
})();
