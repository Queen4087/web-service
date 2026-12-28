/* ==========================================================================
   GROUP 5 — TOUR MANAGEMENT SERVICE ADAPTER (STAGE B — LIVE)
   Thin facade over existing `window.ApiClient` public catalog endpoints:
   - GET /api/v1/public/destinations
   - GET /api/v1/public/packages
   - GET /api/v1/public/packages/{id}
   - GET /api/v1/public/schedules

   Does NOT duplicate API logic, authentication, or booking logic.
   ========================================================================== */

(function () {
    'use strict';

    const SERVICE_ID = 'tours';

    function getApiClient() {
        const api = window.ApiClient;
        if (!api || typeof api.get !== 'function') {
            throw new Error('Group 5 ApiClient is not loaded.');
        }
        return api;
    }

    function getStatusManager() {
        return window.G5Integrations && window.G5Integrations.serviceStatus;
    }

    function getConfig() {
        const cfg = window.G5Integrations && window.G5Integrations.config;
        return cfg ? cfg.getServiceConfig(SERVICE_ID) : null;
    }

    function setStatus(state, message) {
        const status = getStatusManager();
        if (status) {
            status.setStatus(SERVICE_ID, state, message);
        }
    }

    async function callPublicGet(path, query) {
        const cfg = getConfig();
        if (cfg && cfg.mode === 'disabled') {
            setStatus('disabled');
            throw new Error('Tour Management service is currently disabled.');
        }

        const api = getApiClient();
        setStatus('loading', 'Fetching live data from Group 5 Tour Management API...');
        try {
            const payload = await api.get(path, query || null, { skipAuthRedirect: true });
            setStatus('connected', 'Live connection to Group 5 Tour Management API active.');
            return {
                source: 'live',
                isMock: false,
                data: payload && payload.data !== undefined ? payload.data : null
            };
        } catch (err) {
            const msg = err && err.message
                ? err.message
                : 'Group 5 Tour Management API is temporarily unavailable.';
            setStatus('unavailable', msg);
            throw err;
        }
    }

    function listDestinations(query) {
        return callPublicGet('/public/destinations', query);
    }

    function listPackages(query) {
        return callPublicGet('/public/packages', query);
    }

    function getPackageDetails(packageId) {
        const id = String(packageId || '').trim();
        if (!id) {
            return Promise.reject(new Error('Package ID is required.'));
        }
        return callPublicGet(`/public/packages/${encodeURIComponent(id)}`, null);
    }

    function listSchedules(query) {
        return callPublicGet('/public/schedules', query);
    }

    window.G5Integrations = window.G5Integrations || {};
    window.G5Integrations.tours = Object.freeze({
        SERVICE_ID,
        getConfig,
        listDestinations,
        listPackages,
        getPackageDetails,
        listSchedules
    });
})();
