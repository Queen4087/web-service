/* ==========================================================================
   GROUP 1 — RESTAURANT MANAGEMENT SERVICE ADAPTER (STAGE B — MOCK DEFAULT)
   Read-only discovery interface for partner restaurant listings & menus.

   - Uses `mocks/restaurants.mock.js` when `config.mode === 'mock'`.
   - Uses isolated `http-client.js` when `config.mode === 'live'` (never ApiClient).
   - Never invents endpoint paths or response schemas for Group 1.
   - Never silently falls back to mock data if a live request fails.
   ========================================================================== */

(function () {
    'use strict';

    const SERVICE_ID = 'restaurants';

    function getIntegrations() {
        return window.G5Integrations || {};
    }

    function getConfig() {
        const cfg = getIntegrations().config;
        return cfg ? cfg.getServiceConfig(SERVICE_ID) : null;
    }

    function setStatus(state, message) {
        const status = getIntegrations().serviceStatus;
        if (status) status.setStatus(SERVICE_ID, state, message);
    }

    function makeError(message, code) {
        const http = getIntegrations().httpClient;
        if (http && http.ExternalHttpError) {
            return new http.ExternalHttpError(message, { code, serviceId: SERVICE_ID });
        }
        const err = new Error(message);
        err.code = code;
        return err;
    }

    function sanitizeRestaurant(raw) {
        const item = raw && typeof raw === 'object' ? raw : {};
        const cfg = getIntegrations().config;
        const sanitizeImg = cfg && typeof cfg.sanitizeImageUrl === 'function'
            ? cfg.sanitizeImageUrl
            : (u) => String(u || '');
        const menu = Array.isArray(item.menu) ? item.menu : [];

        return {
            id: String(item.id || ''),
            name: String(item.name || 'Unnamed Restaurant'),
            city: String(item.city || ''),
            region: String(item.region || ''),
            address: String(item.address || ''),
            cuisine: String(item.cuisine || ''),
            priceRange: String(item.priceRange || ''),
            rating: Number.isFinite(Number(item.rating)) ? Number(item.rating) : null,
            openingHours: String(item.openingHours || ''),
            description: String(item.description || ''),
            imageUrl: sanitizeImg(item.imageUrl, '../assets/images/harar.jpg'),
            imageAlt: String(item.imageAlt || item.name || 'Restaurant'),
            menu: menu.map((m) => ({
                id: String((m && m.id) || ''),
                name: String((m && m.name) || ''),
                category: String((m && m.category) || ''),
                price: Number.isFinite(Number(m && m.price)) ? Number(m.price) : 0,
                currency: String((m && m.currency) || 'USD'),
                description: String((m && m.description) || '')
            })),
            // Read-only discovery until Group 1 provides a live reservation/order API.
            supportsReservation: false,
            supportsFoodOrder: false
        };
    }

    async function invokeMock(methodName, arg) {
        const mock = getIntegrations().mocks && getIntegrations().mocks.restaurants;
        if (!mock || typeof mock[methodName] !== 'function') {
            setStatus('unavailable', 'Restaurant mock adapter is not loaded.');
            throw makeError('Restaurant mock adapter is not loaded.', 'mock_missing');
        }
        const res = await mock[methodName](arg);
        setStatus('mock');
        return {
            source: 'mock',
            isMock: true,
            data: Array.isArray(res.data)
                ? (methodName === 'listLocations' ? res.data.slice() : res.data.map(sanitizeRestaurant))
                : (res.data ? sanitizeRestaurant(res.data) : null)
        };
    }

    async function ensureLiveReady() {
        const cfg = getConfig();
        const http = getIntegrations().httpClient;
        if (!cfg || cfg.mode === 'disabled') {
            setStatus('disabled');
            throw makeError('Restaurant Management integration is disabled.', 'service_disabled');
        }
        if (!cfg.baseUrl) {
            setStatus('unavailable', 'Group 1 Restaurant API URL is not configured yet.');
            // Delegate to httpClient to produce consistent missing_url ExternalHttpError.
            await http.get({
                serviceId: SERVICE_ID,
                serviceName: cfg.displayName,
                baseUrl: '',
                timeoutMs: cfg.timeoutMs
            });
        }
        // Group 1 has not yet supplied its real endpoint paths or JSON contract.
        setStatus('unavailable', 'Group 1 Restaurant API contract is pending configuration.');
        throw makeError(
            'Group 1 Restaurant API endpoint paths and response mapping have not been configured yet.',
            'contract_not_configured'
        );
    }

    async function listRestaurants(filters) {
        const cfg = getConfig();
        if (!cfg || cfg.mode === 'disabled') {
            setStatus('disabled');
            throw makeError('Restaurant Management integration is disabled.', 'service_disabled');
        }
        if (cfg.mode === 'mock') {
            return invokeMock('listRestaurants', filters);
        }
        return ensureLiveReady();
    }

    async function getRestaurantById(id) {
        const cfg = getConfig();
        if (!cfg || cfg.mode === 'disabled') {
            setStatus('disabled');
            throw makeError('Restaurant Management integration is disabled.', 'service_disabled');
        }
        if (cfg.mode === 'mock') {
            return invokeMock('getRestaurantById', id);
        }
        return ensureLiveReady();
    }

    async function listLocations() {
        const cfg = getConfig();
        if (!cfg || cfg.mode === 'disabled') {
            setStatus('disabled');
            throw makeError('Restaurant Management integration is disabled.', 'service_disabled');
        }
        if (cfg.mode === 'mock') {
            return invokeMock('listLocations');
        }
        return ensureLiveReady();
    }

    function getActionNotice() {
        return 'Table reservations and food orders are not available yet. Once Group 1 provides its live Restaurant API contract, supported actions will be enabled here.';
    }

    window.G5Integrations = window.G5Integrations || {};
    window.G5Integrations.restaurants = Object.freeze({
        SERVICE_ID,
        getConfig,
        listRestaurants,
        getRestaurantById,
        listLocations,
        getActionNotice,
        mapRestaurant: sanitizeRestaurant
    });
})();
