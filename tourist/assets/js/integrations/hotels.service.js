/* ==========================================================================
   GROUP 2 — HOTEL MANAGEMENT SERVICE ADAPTER (STAGE B — MOCK DEFAULT)
   Read-only discovery interface for partner hotel listings & room types.

   - Uses `mocks/hotels.mock.js` when `config.mode === 'mock'`.
   - Uses isolated `http-client.js` when `config.mode === 'live'` (never ApiClient).
   - Never invents endpoint paths or response schemas for Group 2.
   - Never silently falls back to mock data if a live request fails.
   ========================================================================== */

(function () {
    'use strict';

    const SERVICE_ID = 'hotels';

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

    function sanitizeHotel(raw) {
        const item = raw && typeof raw === 'object' ? raw : {};
        const cfg = getIntegrations().config;
        const sanitizeImg = cfg && typeof cfg.sanitizeImageUrl === 'function'
            ? cfg.sanitizeImageUrl
            : (u) => String(u || '');
        const amenities = Array.isArray(item.amenities) ? item.amenities : [];
        const roomTypes = Array.isArray(item.roomTypes) ? item.roomTypes : [];

        return {
            id: String(item.id || ''),
            name: String(item.name || 'Unnamed Hotel'),
            city: String(item.city || ''),
            region: String(item.region || ''),
            address: String(item.address || ''),
            starRating: Number.isFinite(Number(item.starRating)) ? Number(item.starRating) : null,
            startingPrice: Number.isFinite(Number(item.startingPrice)) ? Number(item.startingPrice) : 0,
            currency: String(item.currency || 'USD'),
            description: String(item.description || ''),
            amenities: amenities.map((a) => String(a || '')).filter(Boolean),
            imageUrl: sanitizeImg(item.imageUrl, '../assets/images/konso.jpg'),
            imageAlt: String(item.imageAlt || item.name || 'Hotel'),
            roomTypes: roomTypes.map((r) => ({
                id: String((r && r.id) || ''),
                name: String((r && r.name) || ''),
                capacity: Number.isFinite(Number(r && r.capacity)) ? Number(r.capacity) : 0,
                pricePerNight: Number.isFinite(Number(r && r.pricePerNight)) ? Number(r.pricePerNight) : 0,
                currency: String((r && r.currency) || 'USD'),
                availableRooms: Number.isFinite(Number(r && r.availableRooms)) ? Number(r.availableRooms) : 0
            })),
            // Read-only discovery until Group 2 provides a live reservation API.
            supportsReservation: false
        };
    }

    async function invokeMock(methodName, arg) {
        const mock = getIntegrations().mocks && getIntegrations().mocks.hotels;
        if (!mock || typeof mock[methodName] !== 'function') {
            setStatus('unavailable', 'Hotel mock adapter is not loaded.');
            throw makeError('Hotel mock adapter is not loaded.', 'mock_missing');
        }
        const res = await mock[methodName](arg);
        setStatus('mock');
        return {
            source: 'mock',
            isMock: true,
            data: Array.isArray(res.data)
                ? (methodName === 'listCities' ? res.data.slice() : res.data.map(sanitizeHotel))
                : (res.data ? sanitizeHotel(res.data) : null)
        };
    }

    async function ensureLiveReady() {
        const cfg = getConfig();
        const http = getIntegrations().httpClient;
        if (!cfg || cfg.mode === 'disabled') {
            setStatus('disabled');
            throw makeError('Hotel Management integration is disabled.', 'service_disabled');
        }
        if (!cfg.baseUrl) {
            setStatus('unavailable', 'Group 2 Hotel API URL is not configured yet.');
            await http.get({
                serviceId: SERVICE_ID,
                serviceName: cfg.displayName,
                baseUrl: '',
                timeoutMs: cfg.timeoutMs
            });
        }
        setStatus('unavailable', 'Group 2 Hotel API contract is pending configuration.');
        throw makeError(
            'Group 2 Hotel API endpoint paths and response mapping have not been configured yet.',
            'contract_not_configured'
        );
    }

    async function listHotels(filters) {
        const cfg = getConfig();
        if (!cfg || cfg.mode === 'disabled') {
            setStatus('disabled');
            throw makeError('Hotel Management integration is disabled.', 'service_disabled');
        }
        if (cfg.mode === 'mock') {
            return invokeMock('listHotels', filters);
        }
        return ensureLiveReady();
    }

    async function getHotelById(id) {
        const cfg = getConfig();
        if (!cfg || cfg.mode === 'disabled') {
            setStatus('disabled');
            throw makeError('Hotel Management integration is disabled.', 'service_disabled');
        }
        if (cfg.mode === 'mock') {
            return invokeMock('getHotelById', id);
        }
        return ensureLiveReady();
    }

    async function listCities() {
        const cfg = getConfig();
        if (!cfg || cfg.mode === 'disabled') {
            setStatus('disabled');
            throw makeError('Hotel Management integration is disabled.', 'service_disabled');
        }
        if (cfg.mode === 'mock') {
            return invokeMock('listCities');
        }
        return ensureLiveReady();
    }

    function getActionNotice() {
        return 'Hotel room reservations are not available yet. Once Group 2 provides its live Hotel API contract, room booking will be enabled here.';
    }

    window.G5Integrations = window.G5Integrations || {};
    window.G5Integrations.hotels = Object.freeze({
        SERVICE_ID,
        getConfig,
        listHotels,
        getHotelById,
        listCities,
        getActionNotice,
        mapHotel: sanitizeHotel
    });
})();
