/* ==========================================================================
   GROUP 5 ETHIOPIA JOURNEYS — TOURIST AUTHENTICATION MODULE (MILESTONE 22B)
   Uses browser-managed HttpOnly `G5_TOURIST_SESSID` cookie via ApiClient.
   Completely isolated from staff auth; ZERO credentials/tokens in localStorage.
   ========================================================================== */

(function () {
    'use strict';

    const api = window.ApiClient;
    if (!api) return;

    const state = {
        tourist: null,
        session: null
    };

    function clearInMemoryState() {
        state.tourist = null;
        state.session = null;
        if (typeof api.clearCsrfToken === 'function') api.clearCsrfToken();
    }

    async function bootstrap() {
        try {
            const res = await api.get('/tourist/auth/me', null, { skipAuthRedirect: true });
            const tourist = res && res.data && res.data.tourist;
            if (!tourist || !tourist.id) {
                clearInMemoryState();
                return { ok: false, expired: false };
            }
            state.tourist = tourist;
            state.session = (res.data && res.data.session) || null;
            return { ok: true, tourist: state.tourist };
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

    async function register(payload) {
        const res = await api.post('/tourist/auth/register', payload, { skipAuthRedirect: true });
        return res;
    }

    async function login(email, password) {
        const res = await api.post(
            '/tourist/auth/login',
            { email: String(email || '').trim().toLowerCase(), password: String(password || '') },
            { skipAuthRedirect: true }
        );
        state.tourist = (res.data && res.data.tourist) || null;
        state.session = (res.data && res.data.session) || null;
        return state.tourist;
    }

    async function logout() {
        try {
            await api.post('/tourist/auth/logout', {}, { skipAuthRedirect: true });
        } finally {
            clearInMemoryState();
        }
    }

    async function updateProfile(payload) {
        const res = await api.put('/tourist/auth/me', payload);
        if (res.data && res.data.tourist) {
            state.tourist = res.data.tourist;
        }
        return state.tourist;
    }

    async function changePassword(payload) {
        const res = await api.post('/tourist/auth/change-password', payload);
        // Server increments session_version & destroys current session.
        clearInMemoryState();
        return res;
    }

    function getCurrentTourist() {
        return state.tourist;
    }

    function isAuthenticated() {
        return Boolean(state.tourist && state.tourist.id);
    }

    window.TouristAuthModule = {
        bootstrap,
        register,
        login,
        logout,
        updateProfile,
        changePassword,
        getCurrentTourist,
        isAuthenticated,
        clearInMemoryState
    };
})();
