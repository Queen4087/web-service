/* ==========================================================================
   GROUP 5 UNIFIED TOURISM PLATFORM — SERVICE INTEGRATION CONFIG (STAGE B)
   Centralized registry for the four independent tourism services.
   - Group 5 Tours: LIVE (existing Group 5 backend via ApiClient)
   - Group 1 Restaurants: MOCK (external contract not yet provided)
   - Group 2 Hotels: MOCK (external contract not yet provided)
   - Group 3 Transportation: MOCK (external contract not yet provided)
   Never store private API keys, tokens, or secrets in frontend JS.
   Never invent external URLs, endpoint paths, or auth methods.
   ========================================================================== */

(function () {
    'use strict';

    const VALID_MODES = Object.freeze(['live', 'mock', 'disabled']);
    const DEFAULT_TIMEOUT_MS = 8000;

    /**
     * Deep-freeze helper to prevent accidental mutation of service definitions.
     * @param {object} obj
     * @returns {object}
     */
    function deepFreeze(obj) {
        if (!obj || typeof obj !== 'object') return obj;
        Object.keys(obj).forEach((key) => {
            const val = obj[key];
            if (val && typeof val === 'object' && !Object.isFrozen(val)) {
                deepFreeze(val);
            }
        });
        return Object.freeze(obj);
    }

    /**
     * Reads optional Group 5 API base URL override without inventing defaults
     * for external partner services.
     */
    function resolveToursBaseUrl() {
        if (window.ApiClient && typeof window.ApiClient.getBaseUrl === 'function') {
            return window.ApiClient.getBaseUrl();
        }
        if (typeof window.G5_API_BASE_URL === 'string' && window.G5_API_BASE_URL.trim()) {
            return window.G5_API_BASE_URL.trim().replace(/\/+$/, '');
        }
        const meta = typeof document !== 'undefined' && document.querySelector
            ? document.querySelector('meta[name="g5-api-base"]')
            : null;
        if (meta && meta.content && meta.content.trim()) {
            return meta.content.trim().replace(/\/+$/, '');
        }
        return '../backend/public/api/v1';
    }

    /**
     * Sanitizes optional runtime overrides placed on `window.G5_INTEGRATION_OVERRIDES`
     * (never permits overriding security-sensitive credentials in frontend JS).
     */
    function readOverride(serviceId) {
        const all = window.G5_INTEGRATION_OVERRIDES;
        if (!all || typeof all !== 'object' || !all[serviceId] || typeof all[serviceId] !== 'object') {
            return {};
        }
        return all[serviceId];
    }

    function normalizeMode(candidate, fallback) {
        const value = String(candidate || '').trim().toLowerCase();
        return VALID_MODES.includes(value) ? value : fallback;
    }

    function normalizeBaseUrl(value) {
        const raw = String(value || '').trim().replace(/\/+$/, '');
        if (!raw) return '';
        // Reject unsafe schemes (e.g., javascript:, data:).
        if (/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^https?:\/\//i.test(raw)) {
            return '';
        }
        return raw;
    }

    function normalizeTimeout(value, fallback) {
        const n = Number(value);
        if (!Number.isFinite(n) || n < 500 || n > 60000) {
            return fallback;
        }
        return Math.round(n);
    }

    function buildServices() {
        const toursOverride = readOverride('tours');
        const restaurantsOverride = readOverride('restaurants');
        const hotelsOverride = readOverride('hotels');
        const transportOverride = readOverride('transportation');

        return deepFreeze({
            tours: {
                id: 'tours',
                group: 'Group 5',
                displayName: 'Tour Management',
                mode: normalizeMode(toursOverride.mode, 'live'),
                baseUrl: normalizeBaseUrl(toursOverride.baseUrl || resolveToursBaseUrl()),
                timeoutMs: normalizeTimeout(toursOverride.timeoutMs, DEFAULT_TIMEOUT_MS),
                contractReady: true,
                capabilities: {
                    listDestinations: true,
                    listPackages: true,
                    getPackageDetails: true,
                    listSchedules: true,
                    createBooking: true, // Handled exclusively by existing TouristBookingApi
                    cancelBooking: true  // Handled exclusively by existing TouristBookingApi
                }
            },
            restaurants: {
                id: 'restaurants',
                group: 'Group 1',
                displayName: 'Restaurant Management',
                mode: normalizeMode(restaurantsOverride.mode, 'mock'),
                // Intentionally blank until Group 1 provides its real API URL & contract.
                baseUrl: normalizeBaseUrl(restaurantsOverride.baseUrl || ''),
                timeoutMs: normalizeTimeout(restaurantsOverride.timeoutMs, DEFAULT_TIMEOUT_MS),
                contractReady: false,
                capabilities: {
                    listRestaurants: true,
                    getRestaurantDetails: true,
                    listLocations: true,
                    viewMenu: true,
                    viewPrices: true,
                    tableReservation: false, // Read-only discovery until live partner API exists
                    foodOrder: false         // Read-only discovery until live partner API exists
                }
            },
            hotels: {
                id: 'hotels',
                group: 'Group 2',
                displayName: 'Hotel Management',
                mode: normalizeMode(hotelsOverride.mode, 'mock'),
                // Intentionally blank until Group 2 provides its real API URL & contract.
                baseUrl: normalizeBaseUrl(hotelsOverride.baseUrl || ''),
                timeoutMs: normalizeTimeout(hotelsOverride.timeoutMs, DEFAULT_TIMEOUT_MS),
                contractReady: false,
                capabilities: {
                    listHotels: true,
                    getHotelDetails: true,
                    listRoomTypes: true,
                    checkAvailability: true,
                    viewPrices: true,
                    hotelReservation: false // Read-only discovery until live partner API exists
                }
            },
            transportation: {
                id: 'transportation',
                group: 'Group 3',
                displayName: 'Taxi & Transportation',
                mode: normalizeMode(transportOverride.mode, 'mock'),
                // Intentionally blank until Group 3 provides its real API URL & contract.
                baseUrl: normalizeBaseUrl(transportOverride.baseUrl || ''),
                timeoutMs: normalizeTimeout(transportOverride.timeoutMs, DEFAULT_TIMEOUT_MS),
                contractReady: false,
                capabilities: {
                    listServices: true,
                    viewVehicles: true,
                    listRoutes: true,
                    estimateFare: true,
                    rideRequest: false // Read-only discovery until live partner API exists
                }
            }
        });
    }

    const services = buildServices();

    function getAllServices() {
        return services;
    }

    function getServiceConfig(serviceId) {
        return Object.prototype.hasOwnProperty.call(services, serviceId)
            ? services[serviceId]
            : null;
    }

    function isLiveMode(serviceId) {
        const cfg = getServiceConfig(serviceId);
        return Boolean(cfg && cfg.mode === 'live');
    }

    function isMockMode(serviceId) {
        const cfg = getServiceConfig(serviceId);
        return Boolean(cfg && cfg.mode === 'mock');
    }

    function isDisabledMode(serviceId) {
        const cfg = getServiceConfig(serviceId);
        return Boolean(!cfg || cfg.mode === 'disabled');
    }

    /**
     * Safe URL sanitizer for image paths/URLs coming from external partner APIs.
     * Allows relative paths, http://, and https:// only. Rejects javascript:/data: etc.
     */
    function sanitizeImageUrl(rawUrl, fallbackPath) {
        const fallback = typeof fallbackPath === 'string' ? fallbackPath : '../assets/images/lalibela.jpg';
        const value = String(rawUrl || '').trim();
        if (!value) return fallback;
        if (/^https?:\/\//i.test(value)) return value;
        if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return fallback;
        if (value.startsWith('//')) return fallback;
        return value;
    }

    window.G5Integrations = window.G5Integrations || {};
    window.G5Integrations.config = Object.freeze({
        VALID_MODES,
        DEFAULT_TIMEOUT_MS,
        getAllServices,
        getServiceConfig,
        isLiveMode,
        isMockMode,
        isDisabledMode,
        sanitizeImageUrl
    });
})();
