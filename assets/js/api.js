/* ==========================================================================
   GROUP 5 TOUR MANAGEMENT — REUSABLE REST API CLIENT & UI HELPERS
   Milestone 22A: Uses browser-managed HttpOnly session cookies via
   credentials: 'include'. NEVER stores session IDs or passwords in storage.
   ========================================================================== */

(function () {
    'use strict';

    class ApiError extends Error {
        constructor(message, options) {
            super(message);
            this.name = 'ApiError';
            this.status = options && typeof options.status === 'number' ? options.status : 0;
            this.errors = options && options.errors && typeof options.errors === 'object' ? options.errors : null;
            this.data = options && options.data !== undefined ? options.data : null;
            this.isNetworkError = Boolean(options && options.isNetworkError);
        }
    }

    let unauthorizedHandler = null;
    let csrfToken = null;
    let csrfFetchPromise = null;

    function resolveBaseUrl() {
        if (typeof window.G5_API_BASE_URL === 'string' && window.G5_API_BASE_URL.trim()) {
            return window.G5_API_BASE_URL.trim().replace(/\/+$/, '');
        }
        const meta = document.querySelector('meta[name="g5-api-base"]');
        if (meta && meta.content && meta.content.trim()) {
            return meta.content.trim().replace(/\/+$/, '');
        }
        return 'backend/public/api/v1';
    }

    function resolveCsrfPath() {
        if (typeof window.G5_CSRF_PATH === 'string' && window.G5_CSRF_PATH.trim()) {
            return window.G5_CSRF_PATH.trim();
        }
        const meta = document.querySelector('meta[name="g5-csrf-path"]');
        if (meta && meta.content && meta.content.trim()) {
            return meta.content.trim();
        }
        return '/auth/csrf';
    }

    function clearCsrfToken() {
        csrfToken = null;
        csrfFetchPromise = null;
    }

    async function ensureCsrfToken(forceRefresh) {
        if (!forceRefresh && csrfToken) {
            return csrfToken;
        }
        if (!forceRefresh && csrfFetchPromise) {
            return csrfFetchPromise;
        }
        csrfFetchPromise = (async () => {
            try {
                const res = await fetch(buildUrl(resolveCsrfPath()), {
                    method: 'GET',
                    credentials: 'include',
                    headers: { Accept: 'application/json' }
                });
                const payload = await res.json().catch(() => null);
                const token = payload && payload.data && typeof payload.data.csrf_token === 'string'
                    ? payload.data.csrf_token
                    : null;
                csrfToken = token;
                return token;
            } catch (err) {
                return null;
            } finally {
                csrfFetchPromise = null;
            }
        })();
        return csrfFetchPromise;
    }

    function buildUrl(path, query) {
        const base = resolveBaseUrl();
        const cleanPath = '/' + String(path || '').replace(/^\/+/, '');
        let url = base + cleanPath;

        if (query && typeof query === 'object') {
            const params = new URLSearchParams();
            Object.keys(query).forEach((key) => {
                const val = query[key];
                if (val !== undefined && val !== null && String(val).trim() !== '') {
                    params.append(key, String(val));
                }
            });
            const qs = params.toString();
            if (qs) url += (url.includes('?') ? '&' : '?') + qs;
        }

        return url;
    }

    function defaultMessageForStatus(status) {
        switch (status) {
            case 400: return 'The request could not be processed. Please check your input.';
            case 401: return 'Your session has expired or you are not signed in. Please sign in again.';
            case 403: return 'You do not have permission to perform this action.';
            case 404: return 'The requested record could not be found.';
            case 409: return 'This action conflicts with existing data or current record status.';
            case 422: return 'Please fix the highlighted validation errors and try again.';
            default:
                if (status >= 500) return 'A server error occurred. Please try again in a moment.';
                return 'Request failed. Please try again.';
        }
    }

    function extractFieldErrors(payload) {
        if (!payload || typeof payload !== 'object') return null;
        if (payload.data && payload.data.errors && typeof payload.data.errors === 'object') {
            return payload.data.errors;
        }
        if (payload.errors && typeof payload.errors === 'object') {
            return payload.errors;
        }
        return null;
    }

    async function request(method, path, options) {
        const opts = options || {};
        const upperMethod = String(method || 'GET').toUpperCase();
        const isMutation = upperMethod !== 'GET' && upperMethod !== 'HEAD' && upperMethod !== 'OPTIONS';
        const url = buildUrl(path, opts.query);
        const headers = Object.assign({ Accept: 'application/json' }, opts.headers || {});

        if (isMutation && !opts.skipCsrf && !headers['X-CSRF-Token']) {
            const token = await ensureCsrfToken(false);
            if (token) {
                headers['X-CSRF-Token'] = token;
            }
        }

        const fetchOpts = {
            method: upperMethod,
            credentials: 'include',
            headers
        };

        if (opts.body !== undefined && opts.body !== null) {
            if (typeof FormData !== 'undefined' && opts.body instanceof FormData) {
                // Let the browser set multipart/form-data with its boundary.
                delete headers['Content-Type'];
                fetchOpts.body = opts.body;
            } else {
                headers['Content-Type'] = 'application/json';
                fetchOpts.body = JSON.stringify(opts.body);
            }
        }

        let response;
        try {
            response = await fetch(url, fetchOpts);
        } catch (networkErr) {
            throw new ApiError(
                'Unable to reach the Tour Management API server. Check that Apache/PHP is running and try again.',
                { status: 0, isNetworkError: true }
            );
        }

        const contentType = String(response.headers.get('content-type') || '').toLowerCase();
        let payload = null;
        if (response.status !== 204) {
            try {
                const rawText = await response.text();
                if (rawText) {
                    payload = contentType.includes('application/json') || rawText.trim().startsWith('{') || rawText.trim().startsWith('[')
                        ? JSON.parse(rawText)
                        : { message: rawText.slice(0, 240) };
                }
            } catch (parseErr) {
                payload = null;
            }
        }

        // Single controlled retry on CSRF mismatch (handles rotated/stale session token).
        if (
            isMutation
            && response.status === 403
            && !opts._csrfRetried
            && payload
            && payload.data
            && payload.data.code === 'csrf_mismatch'
        ) {
            clearCsrfToken();
            const freshToken = await ensureCsrfToken(true);
            if (freshToken) {
                return request(upperMethod, path, Object.assign({}, opts, {
                    _csrfRetried: true,
                    headers: Object.assign({}, opts.headers || {}, { 'X-CSRF-Token': freshToken })
                }));
            }
        }

        if (!response.ok) {
            const serverMsg = payload && typeof payload.message === 'string' && payload.message.trim()
                ? payload.message.trim()
                : defaultMessageForStatus(response.status);
            const fieldErrors = extractFieldErrors(payload);
            const error = new ApiError(serverMsg, {
                status: response.status,
                errors: fieldErrors,
                data: payload ? payload.data : null
            });

            if (response.status === 401 && !opts.skipAuthRedirect && typeof unauthorizedHandler === 'function') {
                clearCsrfToken();
                unauthorizedHandler(error);
            }

            throw error;
        }

        // Capture rotated CSRF token returned by login responses (in memory only).
        if (payload && payload.data && typeof payload.data.csrf_token === 'string' && payload.data.csrf_token.length >= 32) {
            csrfToken = payload.data.csrf_token;
        }

        return payload || { success: true, message: 'OK', data: null };
    }

    function escapeHtml(value) {
        return String(value === null || value === undefined ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function firstErrorMessage(error, fallback) {
        if (!error) return fallback || 'An unexpected error occurred.';
        if (error.errors && typeof error.errors === 'object') {
            const keys = Object.keys(error.errors);
            for (let i = 0; i < keys.length; i++) {
                const val = error.errors[keys[i]];
                if (Array.isArray(val) && val.length) return String(val[0]);
                if (typeof val === 'string' && val.trim()) return val.trim();
            }
        }
        return error.message || fallback || 'An unexpected error occurred.';
    }

    function setButtonLoading(button, isLoading, loadingText) {
        if (!button) return;
        if (isLoading) {
            if (!button.dataset.origHtml) {
                button.dataset.origHtml = button.innerHTML;
            }
            button.disabled = true;
            button.setAttribute('aria-busy', 'true');
            if (loadingText) {
                button.textContent = loadingText;
            }
        } else {
            button.disabled = false;
            button.removeAttribute('aria-busy');
            if (button.dataset.origHtml) {
                button.innerHTML = button.dataset.origHtml;
                delete button.dataset.origHtml;
            }
        }
    }

    function renderLoading(message) {
        const text = escapeHtml(message || 'Loading records from server...');
        return `
            <div class="api-state-card api-loading" role="status" aria-live="polite">
                <span class="api-spinner" aria-hidden="true"></span>
                <span>${text}</span>
            </div>
        `;
    }

    function renderError(message, retryButtonAttrs) {
        const retryBtn = retryButtonAttrs
            ? `<button type="button" class="btn btn-secondary btn-sm" ${retryButtonAttrs}>Retry</button>`
            : '';
        return `
            <div class="api-state-card api-error" role="alert">
                <strong>Could not load data</strong>
                <p>${escapeHtml(message || 'Please check your connection and try again.')}</p>
                ${retryBtn}
            </div>
        `;
    }

    function renderEmpty(title, description, actionHtml) {
        return `
            <div class="empty-state">
                <h3>${escapeHtml(title || 'No records found')}</h3>
                <p>${escapeHtml(description || 'There are no items matching your current view or filters.')}</p>
                ${actionHtml || ''}
            </div>
        `;
    }

    function applyServerFieldErrors(error, fieldMap) {
        if (!error || !error.errors || !fieldMap) return false;
        let matched = false;
        Object.keys(error.errors).forEach((key) => {
            const elId = fieldMap[key];
            if (!elId) return;
            const el = document.getElementById(elId);
            if (!el) return;
            const msgs = error.errors[key];
            el.textContent = Array.isArray(msgs) ? String(msgs[0] || '') : String(msgs || '');
            matched = true;
        });
        return matched;
    }

    /* Promise-based confirmation modal reusing the existing modal styles */
    function confirmAction(options) {
        const opts = options || {};
        const modal = document.getElementById('g5ConfirmModal');
        if (!modal) {
            return Promise.resolve(window.confirm(opts.message || 'Are you sure?'));
        }
        const titleEl = document.getElementById('g5ConfirmTitle');
        const msgEl = document.getElementById('g5ConfirmMessage');
        const okBtn = document.getElementById('g5ConfirmOkBtn');
        const cancelBtn = document.getElementById('g5ConfirmCancelBtn');

        titleEl.textContent = opts.title || 'Confirm Action';
        msgEl.textContent = opts.message || 'Are you sure you want to continue?';
        okBtn.textContent = opts.confirmLabel || 'Confirm';
        okBtn.className = opts.danger ? 'btn btn-danger' : 'btn btn-primary';
        modal.hidden = false;

        return new Promise((resolve) => {
            const cleanup = (result) => {
                modal.hidden = true;
                okBtn.removeEventListener('click', onOk);
                cancelBtn.removeEventListener('click', onCancel);
                modal.removeEventListener('click', onBackdrop);
                resolve(result);
            };
            const onOk = () => cleanup(true);
            const onCancel = () => cleanup(false);
            const onBackdrop = (ev) => {
                if (ev.target === modal) cleanup(false);
            };
            okBtn.addEventListener('click', onOk);
            cancelBtn.addEventListener('click', onCancel);
            modal.addEventListener('click', onBackdrop);
            okBtn.focus();
        });
    }

    window.ApiClient = {
        ApiError,
        getBaseUrl: resolveBaseUrl,
        clearCsrfToken,
        ensureCsrfToken,
        onUnauthorized(handler) {
            unauthorizedHandler = typeof handler === 'function' ? handler : null;
        },
        request,
        get(path, query, options) {
            return request('GET', path, Object.assign({}, options || {}, { query }));
        },
        post(path, body, options) {
            return request('POST', path, Object.assign({}, options || {}, { body }));
        },
        put(path, body, options) {
            return request('PUT', path, Object.assign({}, options || {}, { body }));
        },
        delete(path, options) {
            return request('DELETE', path, options || {});
        },
        escapeHtml,
        firstErrorMessage,
        setButtonLoading,
        applyServerFieldErrors,
        renderLoading,
        renderError,
        renderEmpty,
        confirmAction
    };
})();
