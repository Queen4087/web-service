/* ==========================================================================
   GROUP 5 UNIFIED TOURISM PLATFORM — SERVICE STATUS MANAGER (STAGE B)
   Tracks independent runtime status for each of the four platform services.

   Supported states:
   - loading      -> "Loading"
   - connected    -> "Connected"
   - mock         -> "Mock Data — Demo"
   - unavailable  -> "Temporarily Unavailable"
   - disabled     -> "Disabled"
   ========================================================================== */

(function () {
    'use strict';

    const STATES = Object.freeze({
        LOADING: 'loading',
        CONNECTED: 'connected',
        MOCK: 'mock',
        UNAVAILABLE: 'unavailable',
        DISABLED: 'disabled'
    });

    const STATE_META = Object.freeze({
        [STATES.LOADING]: Object.freeze({
            key: STATES.LOADING,
            label: 'Loading',
            badgeClass: 'svc-badge svc-badge-loading',
            description: 'Checking service availability...'
        }),
        [STATES.CONNECTED]: Object.freeze({
            key: STATES.CONNECTED,
            label: 'Connected',
            badgeClass: 'svc-badge svc-badge-connected',
            description: 'Serving live data from the configured API.'
        }),
        [STATES.MOCK]: Object.freeze({
            key: STATES.MOCK,
            label: 'Mock Data — Demo',
            badgeClass: 'svc-badge svc-badge-mock',
            description: 'Displaying fictional demonstration data until the partner API contract is provided.'
        }),
        [STATES.UNAVAILABLE]: Object.freeze({
            key: STATES.UNAVAILABLE,
            label: 'Temporarily Unavailable',
            badgeClass: 'svc-badge svc-badge-unavailable',
            description: 'The live service could not be reached right now.'
        }),
        [STATES.DISABLED]: Object.freeze({
            key: STATES.DISABLED,
            label: 'Disabled',
            badgeClass: 'svc-badge svc-badge-disabled',
            description: 'This integration is currently turned off.'
        })
    });

    const registry = new Map();
    const listeners = new Set();

    function escapeText(value) {
        if (window.ApiClient && typeof window.ApiClient.escapeHtml === 'function') {
            return window.ApiClient.escapeHtml(value);
        }
        return String(value === null || value === undefined ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function normalizeState(state) {
        const key = String(state || '').trim().toLowerCase();
        return Object.prototype.hasOwnProperty.call(STATE_META, key)
            ? key
            : STATES.UNAVAILABLE;
    }

    function initializeFromConfig() {
        const cfgMod = window.G5Integrations && window.G5Integrations.config;
        if (!cfgMod || typeof cfgMod.getAllServices !== 'function') return;
        const all = cfgMod.getAllServices();
        Object.keys(all).forEach((serviceId) => {
            const svc = all[serviceId];
            let initialState = STATES.UNAVAILABLE;
            if (svc.mode === 'mock') initialState = STATES.MOCK;
            else if (svc.mode === 'disabled') initialState = STATES.DISABLED;
            else if (svc.mode === 'live') initialState = STATES.LOADING;

            registry.set(serviceId, {
                serviceId,
                displayName: svc.displayName || serviceId,
                group: svc.group || '',
                mode: svc.mode,
                state: initialState,
                label: STATE_META[initialState].label,
                message: STATE_META[initialState].description,
                updatedAt: new Date().toISOString()
            });
        });
    }

    function emit(entry) {
        listeners.forEach((listener) => {
            try {
                listener(Object.assign({}, entry));
            } catch (err) {
                // Keep status bus resilient to individual listener errors.
            }
        });
    }

    function setStatus(serviceId, state, customMessage) {
        const id = String(serviceId || '').trim();
        if (!id) return null;

        const normalized = normalizeState(state);
        const meta = STATE_META[normalized];
        const prev = registry.get(id) || {};
        const cfgMod = window.G5Integrations && window.G5Integrations.config;
        const cfg = cfgMod ? cfgMod.getServiceConfig(id) : null;

        const entry = {
            serviceId: id,
            displayName: (cfg && cfg.displayName) || prev.displayName || id,
            group: (cfg && cfg.group) || prev.group || '',
            mode: (cfg && cfg.mode) || prev.mode || 'unknown',
            state: normalized,
            label: meta.label,
            badgeClass: meta.badgeClass,
            message: customMessage !== undefined && customMessage !== null && String(customMessage).trim() !== ''
                ? String(customMessage).trim()
                : meta.description,
            updatedAt: new Date().toISOString()
        };

        registry.set(id, entry);
        emit(entry);
        return Object.assign({}, entry);
    }

    function getStatus(serviceId) {
        const entry = registry.get(String(serviceId || '').trim());
        return entry ? Object.assign({}, entry) : null;
    }

    function getAllStatuses() {
        const result = {};
        registry.forEach((value, key) => {
            result[key] = Object.assign({}, value);
        });
        return result;
    }

    function subscribe(listener) {
        if (typeof listener !== 'function') {
            return function () {};
        }
        listeners.add(listener);
        return function () {
            listeners.delete(listener);
        };
    }

    function renderBadge(serviceId) {
        const entry = getStatus(serviceId);
        if (!entry) return '';
        const meta = STATE_META[entry.state] || STATE_META[STATES.UNAVAILABLE];
        return `<span class="${escapeText(meta.badgeClass)}" data-service-status="${escapeText(entry.serviceId)}" data-status-state="${escapeText(entry.state)}" title="${escapeText(entry.message)}">${escapeText(meta.label)}</span>`;
    }

    initializeFromConfig();

    window.G5Integrations = window.G5Integrations || {};
    window.G5Integrations.serviceStatus = Object.freeze({
        STATES,
        STATE_META,
        setStatus,
        getStatus,
        getAllStatuses,
        subscribe,
        renderBadge
    });
})();
