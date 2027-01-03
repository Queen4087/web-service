/* ==========================================================================
   GROUP 5 TOUR MANAGEMENT — SERVER-SIDE STAFF AUTHENTICATION & RBAC
   Milestone 22A: Uses PHP HttpOnly session cookies via ApiClient.
   No passwords, demo tokens, or session IDs are ever stored in localStorage.
   All role/view/action permissions come directly from GET /api/v1/auth/permissions.
   ========================================================================== */

(function () {
    'use strict';

    const api = window.ApiClient;
    if (!api) return;

    const state = {
        user: null,
        permissions: null,
        session: null
    };

    function normalizeUser(raw) {
        if (!raw || typeof raw !== 'object' || !raw.id) return null;
        return {
            id: String(raw.id),
            fullName: String(raw.full_name || raw.fullName || ''),
            email: String(raw.email || ''),
            role: String(raw.role || ''),
            status: String(raw.status || ''),
            guideId: raw.guide_id || raw.guideId || null,
            createdAt: raw.created_at || raw.createdDate || ''
        };
    }

    function normalizePermissions(raw) {
        if (!raw || typeof raw !== 'object') return null;
        return {
            role: String(raw.role || ''),
            label: String(raw.label || raw.role || 'Staff'),
            defaultView: String(raw.default_view || 'dashboard'),
            views: Array.isArray(raw.views) ? raw.views.slice() : [],
            actions: Array.isArray(raw.actions) ? raw.actions.slice() : []
        };
    }

    function clearInMemoryState() {
        state.user = null;
        state.permissions = null;
        state.session = null;
        if (typeof api.clearCsrfToken === 'function') api.clearCsrfToken();
    }

    function pingAuthSync() {
        try {
            localStorage.setItem('g5-auth-sync', String(Date.now()));
        } catch (err) { /* ignore */ }
    }

    async function loadPermissions() {
        const res = await api.get('/auth/permissions', null, { skipAuthRedirect: true });
        state.permissions = normalizePermissions(res && res.data);
        return state.permissions;
    }

    /**
     * Checks live backend session on page load/refresh.
     * Never falls back to localStorage.
     */
    async function bootstrap() {
        try {
            const meRes = await api.get('/auth/me', null, { skipAuthRedirect: true });
            const user = normalizeUser(meRes && meRes.data && meRes.data.user);
            if (!user) {
                clearInMemoryState();
                return { ok: false, expired: false };
            }
            state.user = user;
            state.session = (meRes.data && meRes.data.session) || null;
            await loadPermissions();
            return { ok: true, user: state.user, permissions: state.permissions };
        } catch (err) {
            clearInMemoryState();
            return {
                ok: false,
                expired: Boolean(err && err.status === 401),
                networkError: Boolean(err && err.isNetworkError),
                error: err && err.message ? err.message : ''
            };
        }
    }

    async function login(email, password) {
        const cleanEmail = String(email || '').trim().toLowerCase();
        const cleanPass = String(password || '');

        if (!cleanEmail || !cleanPass) {
            return { ok: false, error: 'Please enter both your email address and password.' };
        }

        try {
            const res = await api.post(
                '/auth/login',
                { email: cleanEmail, password: cleanPass },
                { skipAuthRedirect: true }
            );
            const user = normalizeUser(res && res.data && res.data.user);
            if (!user) {
                return { ok: false, error: 'Unexpected authentication response from server.' };
            }
            state.user = user;
            state.session = (res.data && res.data.session) || null;
            await loadPermissions();
            pingAuthSync();
            return { ok: true, user: state.user, permissions: state.permissions };
        } catch (err) {
            clearInMemoryState();
            return {
                ok: false,
                status: err ? err.status : 0,
                error: api.firstErrorMessage(err, 'Invalid email or password.')
            };
        }
    }

    async function logout() {
        try {
            await api.post('/auth/logout', {}, { skipAuthRedirect: true });
        } catch (err) {
            /* Always clear local memory state even if the network call fails */
        } finally {
            clearInMemoryState();
            pingAuthSync();
        }
    }

    async function changePassword(input) {
        const res = await api.post(
            '/auth/change-password',
            {
                current_password: String((input && input.current_password) || ''),
                new_password: String((input && input.new_password) || ''),
                new_password_confirmation: String((input && input.new_password_confirmation) || '')
            },
            { skipAuthRedirect: true }
        );
        clearInMemoryState();
        pingAuthSync();
        return res;
    }

    function getCurrentUser() {
        return state.user;
    }

    function getPermissions() {
        return state.permissions;
    }

    function getSessionInfo() {
        if (!state.user) return null;
        return { user: state.user, session: state.session };
    }

    function getRoleConfig(role) {
        if (state.permissions && (!role || state.permissions.role === role)) {
            return state.permissions;
        }
        return {
            role: role || '',
            label: role || 'Staff',
            defaultView: 'dashboard',
            views: [],
            actions: []
        };
    }

    function getDefaultView(user) {
        const current = user || state.user;
        if (!current) return 'dashboard';
        return state.permissions && state.permissions.defaultView
            ? state.permissions.defaultView
            : 'dashboard';
    }

    function hasPermission(actionKey, user) {
        const current = user || state.user;
        if (!current || !state.permissions) return false;
        return state.permissions.actions.includes(actionKey);
    }

    function canAccessView(viewId, user) {
        const current = user || state.user;
        if (!current || !state.permissions) return false;
        // Payments ledger view is strictly gated by the backend view_financials permission.
        if (viewId === 'payments') {
            return state.permissions.actions.includes('view_financials');
        }
        return state.permissions.views.includes(viewId);
    }

    function getInitials(name) {
        const parts = String(name || 'U').trim().split(/\s+/).filter(Boolean);
        if (!parts.length) return 'U';
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }

    window.AuthModule = {
        bootstrap,
        login,
        logout,
        changePassword,
        clearInMemoryState,
        getCurrentUser,
        getPermissions,
        getSessionInfo,
        getRoleConfig,
        getDefaultView,
        canAccessView,
        hasPermission,
        getInitials
    };
})();
