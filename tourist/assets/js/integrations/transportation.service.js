/* ==========================================================================
   GROUP 3 — TAXI / TRANSPORTATION SERVICE ADAPTER (STAGE B — MOCK DEFAULT)
   Read-only discovery interface for partner vehicles & estimated fares.

   - Uses `mocks/transportation.mock.js` when `config.mode === 'mock'`.
   - Uses isolated `http-client.js` when `config.mode === 'live'` (never ApiClient).
   - Never invents endpoint paths or response schemas for Group 3.
   - Never silently falls back to mock data if a live request fails.
   ========================================================================== */

(function () {
    'use strict';

    const SERVICE_ID = 'transportation';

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

    function sanitizeTransport(raw) {
        const item = raw && typeof raw === 'object' ? raw : {};
        const cfg = getIntegrations().config;
        const sanitizeImg = cfg && typeof cfg.sanitizeImageUrl === 'function'
            ? cfg.sanitizeImageUrl
            : (u) => String(u || '');
        const features = Array.isArray(item.features) ? item.features : [];

        return {
            id: String(item.id || ''),
            providerName: String(item.providerName || 'Unnamed Provider'),
            vehicleType: String(item.vehicleType || ''),
            vehicleModel: String(item.vehicleModel || ''),
            passengerCapacity: Number.isFinite(Number(item.passengerCapacity)) ? Number(item.passengerCapacity) : 0,
            luggageCapacity: Number.isFinite(Number(item.luggageCapacity)) ? Number(item.luggageCapacity) : 0,
            pickupArea: String(item.pickupArea || ''),
            destinationArea: String(item.destinationArea || ''),
            estimatedFare: Number.isFinite(Number(item.estimatedFare)) ? Number(item.estimatedFare) : 0,
            currency: String(item.currency || 'USD'),
            estimatedDurationMinutes: Number.isFinite(Number(item.estimatedDurationMinutes)) ? Number(item.estimatedDurationMinutes) : null,
            features: features.map((f) => String(f || '')).filter(Boolean),
            imageUrl: sanitizeImg(item.imageUrl, '../assets/images/awash.jpg'),
            imageAlt: String(item.imageAlt || item.providerName || 'Transportation'),
            // Read-only discovery until Group 3 provides a live ride-request API.
            supportsRideRequest: false
        };
    }

    async function invokeMock(methodName, arg) {
        const mock = getIntegrations().mocks && getIntegrations().mocks.transportation;
        if (!mock || typeof mock[methodName] !== 'function') {
            setStatus('unavailable', 'Transportation mock adapter is not loaded.');
            throw makeError('Transportation mock adapter is not loaded.', 'mock_missing');
        }
        const res = await mock[methodName](arg);
        setStatus('mock');
        if (methodName === 'estimateFare') {
            return {
                source: 'mock',
                isMock: true,
                data: res.data ? Object.assign({}, res.data) : null
            };
        }
        return {
            source: 'mock',
            isMock: true,
            data: Array.isArray(res.data)
                ? res.data.map(sanitizeTransport)
                : (res.data ? sanitizeTransport(res.data) : null)
        };
    }

    async function ensureLiveReady() {
        const cfg = getConfig();
        const http = getIntegrations().httpClient;
        if (!cfg || cfg.mode === 'disabled') {
            setStatus('disabled');
            throw makeError('Transportation integration is disabled.', 'service_disabled');
        }
        if (!cfg.baseUrl) {
            setStatus('unavailable', 'Group 3 Transportation API URL is not configured yet.');
            await http.get({
                serviceId: SERVICE_ID,
                serviceName: cfg.displayName,
                baseUrl: '',
                timeoutMs: cfg.timeoutMs
            });
        }
        setStatus('unavailable', 'Group 3 Transportation API contract is pending configuration.');
        throw makeError(
            'Group 3 Transportation API endpoint paths and response mapping have not been configured yet.',
            'contract_not_configured'
        );
    }

    async function listServices(filters) {
        const cfg = getConfig();
        if (!cfg || cfg.mode === 'disabled') {
            setStatus('disabled');
            throw makeError('Transportation integration is disabled.', 'service_disabled');
        }
        if (cfg.mode === 'mock') {
            return invokeMock('listServices', filters);
        }
        return ensureLiveReady();
    }

    async function getServiceById(id) {
        const cfg = getConfig();
        if (!cfg || cfg.mode === 'disabled') {
            setStatus('disabled');
            throw makeError('Transportation integration is disabled.', 'service_disabled');
        }
        if (cfg.mode === 'mock') {
            return invokeMock('getServiceById', id);
        }
        return ensureLiveReady();
    }

    async function estimateFare(query) {
        const cfg = getConfig();
        if (!cfg || cfg.mode === 'disabled') {
            setStatus('disabled');
            throw makeError('Transportation integration is disabled.', 'service_disabled');
        }
        if (cfg.mode === 'mock') {
            return invokeMock('estimateFare', query);
        }
        return ensureLiveReady();
    }

    function getActionNotice() {
        return 'Ride requests are not available yet. Once Group 3 provides its live Transportation API contract, ride booking will be enabled here.';
    }

    window.G5Integrations = window.G5Integrations || {};
    window.G5Integrations.transportation = Object.freeze({
        SERVICE_ID,
        getConfig,
        listServices,
        getServiceById,
        estimateFare,
        getActionNotice,
        mapTransport: sanitizeTransport
    });
})();
