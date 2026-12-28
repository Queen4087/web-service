/* ==========================================================================
   GROUP 5 UNIFIED TOURISM PLATFORM — HASH ROUTER (MILESTONE 27 STAGE B)
   Zero-dependency hash router managing the 4-service Tourist Portal shell:
   - Primary services in #mainNav (STRICTLY 4): Tour, Hotel, Restaurant, Taxi
   - Dedicated workspace: #workspace-account (reachable via account button)
   - Tour secondary tabs: Overview, Destinations, Tour Packages, Upcoming Tours,
     My Tour Bookings

   Supported routes:
   - #/tour  (resolves to #/tour/overview)
   - #/tour/overview
   - #/tour/destinations
   - #/tour/packages
   - #/tour/upcoming
   - #/tour/bookings
   - #/hotel
   - #/restaurant
   - #/taxi
   - #/account

   Legacy anchor hashes emitted by untouched Stage B/C modules (e.g., #hotels,
   #destinations) are translated cleanly into their canonical workspace routes.
   ========================================================================== */

(function () {
    'use strict';

    const DEFAULT_ROUTE = '#/tour/overview';

    const ROUTES = Object.freeze({
        '#/tour': Object.freeze({ service: 'tour', tourTab: 'overview', canonical: '#/tour/overview' }),
        '#/tour/overview': Object.freeze({ service: 'tour', tourTab: 'overview', canonical: '#/tour/overview' }),
        '#/tour/destinations': Object.freeze({ service: 'tour', tourTab: 'destinations', canonical: '#/tour/destinations' }),
        '#/tour/packages': Object.freeze({ service: 'tour', tourTab: 'packages', canonical: '#/tour/packages' }),
        '#/tour/upcoming': Object.freeze({ service: 'tour', tourTab: 'upcoming', canonical: '#/tour/upcoming' }),
        '#/tour/bookings': Object.freeze({ service: 'tour', tourTab: 'bookings', canonical: '#/tour/bookings' }),
        '#/hotel': Object.freeze({ service: 'hotel', tourTab: null, canonical: '#/hotel' }),
        '#/restaurant': Object.freeze({ service: 'restaurant', tourTab: null, canonical: '#/restaurant' }),
        '#/taxi': Object.freeze({ service: 'taxi', tourTab: null, canonical: '#/taxi' }),
        '#/account': Object.freeze({ service: 'account', tourTab: null, canonical: '#/account' })
    });

    const LEGACY_MAP = Object.freeze({
        '#home': '#/tour/overview',
        '#platform-overview': '#/tour/overview',
        '#destinations': '#/tour/destinations',
        '#packages': '#/tour/packages',
        '#upcoming': '#/tour/upcoming',
        '#my-bookings': '#/tour/bookings',
        '#hotels': '#/hotel',
        '#restaurants': '#/restaurant',
        '#transportation': '#/taxi',
        '#my-profile': '#/account'
    });

    const WORKSPACE_IDS = Object.freeze({
        tour: 'workspace-tour',
        hotel: 'workspace-hotel',
        restaurant: 'workspace-restaurant',
        taxi: 'workspace-taxi',
        account: 'workspace-account'
    });

    const listeners = new Set();
    let initialized = false;
    let current = ROUTES[DEFAULT_ROUTE];

    function normalizeHash(rawHash) {
        const value = String(rawHash || '').trim().toLowerCase();
        if (!value || value === '#') return '';
        // Strip trailing slash except bare "#/".
        return value.length > 2 ? value.replace(/\/+$/, '') : value;
    }

    /**
     * Parses any hash string into a verified route descriptor.
     * Unknown/invalid hashes safely resolve to `#/tour/overview`.
     *
     * @param {string} rawHash
     * @returns {{ service: string, tourTab: string|null, canonical: string, redirected: boolean }}
     */
    function parseHash(rawHash) {
        const normalized = normalizeHash(rawHash);
        if (!normalized) {
            return Object.assign({}, ROUTES[DEFAULT_ROUTE], { redirected: true });
        }
        if (Object.prototype.hasOwnProperty.call(LEGACY_MAP, normalized)) {
            const mapped = LEGACY_MAP[normalized];
            return Object.assign({}, ROUTES[mapped], { redirected: true });
        }
        if (Object.prototype.hasOwnProperty.call(ROUTES, normalized)) {
            const desc = ROUTES[normalized];
            return Object.assign({}, desc, { redirected: normalized !== desc.canonical });
        }
        return Object.assign({}, ROUTES[DEFAULT_ROUTE], { redirected: true });
    }

    function applyDom(routeDesc) {
        if (typeof document === 'undefined') return;

        // 1. Toggle top-level workspace containers.
        Object.keys(WORKSPACE_IDS).forEach((svc) => {
            const el = document.getElementById(WORKSPACE_IDS[svc]);
            if (el) {
                el.hidden = svc !== routeDesc.service;
            }
        });

        // 2. Highlight ONLY the matching primary service in #mainNav (4 items).
        const mainNav = document.getElementById('mainNav');
        if (mainNav) {
            mainNav.querySelectorAll('a[data-service]').forEach((link) => {
                const isActive = link.dataset.service === routeDesc.service;
                link.classList.toggle('active', isActive);
                if (isActive) {
                    link.setAttribute('aria-current', 'page');
                } else {
                    link.removeAttribute('aria-current');
                }
            });
            mainNav.classList.remove('open');
        }

        const mobileBtn = document.getElementById('mobileMenuBtn');
        if (mobileBtn) {
            mobileBtn.setAttribute('aria-expanded', 'false');
        }

        // 3. Highlight account header button when inside #workspace-account.
        const acctBtn = document.getElementById('headerAccountBtn');
        if (acctBtn) {
            acctBtn.classList.toggle('is-active', routeDesc.service === 'account');
        }

        // 4. Toggle Tour secondary navigation active tab and panels.
        const tourSubNav = document.getElementById('tourSubNav');
        if (tourSubNav && routeDesc.service === 'tour') {
            tourSubNav.querySelectorAll('a[data-tour-tab]').forEach((tab) => {
                const active = tab.dataset.tourTab === routeDesc.tourTab;
                tab.classList.toggle('active', active);
                if (active) {
                    tab.setAttribute('aria-current', 'page');
                } else {
                    tab.removeAttribute('aria-current');
                }
            });
        }

        if (routeDesc.service === 'tour') {
            const tourWs = document.getElementById(WORKSPACE_IDS.tour);
            if (tourWs) {
                tourWs.querySelectorAll('[data-tour-panel]').forEach((panel) => {
                    panel.hidden = panel.dataset.tourPanel !== routeDesc.tourTab;
                });
            }
        }
    }

    function replaceHashSilently(targetHash) {
        if (typeof window === 'undefined' || !window.location) return;
        if (window.location.hash === targetHash) return;
        if (window.history && typeof window.history.replaceState === 'function') {
            const base = window.location.pathname + window.location.search;
            window.history.replaceState(null, '', base + targetHash);
        } else {
            window.location.hash = targetHash;
        }
    }

    function emit(routeDesc) {
        listeners.forEach((listener) => {
            try {
                listener(Object.assign({}, routeDesc));
            } catch (err) {
                // Keep router resilient to individual subscriber errors.
            }
        });
    }

    function syncFromHash(shouldScrollTop) {
        const raw = typeof window !== 'undefined' && window.location ? window.location.hash : '';
        const parsed = parseHash(raw);
        const changed = !current
            || current.canonical !== parsed.canonical
            || current.service !== parsed.service
            || current.tourTab !== parsed.tourTab;

        current = {
            service: parsed.service,
            tourTab: parsed.tourTab,
            canonical: parsed.canonical
        };

        if (parsed.redirected) {
            replaceHashSilently(current.canonical);
        }

        applyDom(current);

        if (shouldScrollTop && typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
            window.scrollTo({ top: 0, behavior: 'auto' });
        }

        if (changed) {
            emit(current);
        } else {
            emit(current);
        }
    }

    function handleHashChange() {
        syncFromHash(true);
    }

    function navigate(route, options) {
        const opts = options || {};
        const parsed = parseHash(route);
        const target = parsed.canonical;

        if (typeof window !== 'undefined' && window.location) {
            if (opts.replace) {
                replaceHashSilently(target);
                syncFromHash(opts.scroll !== false);
                return Object.assign({}, current);
            }
            if (window.location.hash === target) {
                syncFromHash(opts.scroll !== false);
                return Object.assign({}, current);
            }
            window.location.hash = target;
            // In non-browser test contexts, setting hash may not fire hashchange synchronously.
            if (typeof window.dispatchEvent !== 'function') {
                syncFromHash(opts.scroll !== false);
            }
            return Object.assign({}, current);
        }

        current = {
            service: parsed.service,
            tourTab: parsed.tourTab,
            canonical: target
        };
        applyDom(current);
        emit(current);
        return Object.assign({}, current);
    }

    function getCurrentRoute() {
        return Object.assign({}, current);
    }

    function onChange(listener) {
        if (typeof listener !== 'function') {
            return function () {};
        }
        listeners.add(listener);
        return function () {
            listeners.delete(listener);
        };
    }

    function init() {
        if (initialized) {
            syncFromHash(false);
            return Object.assign({}, current);
        }
        initialized = true;
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('hashchange', handleHashChange);
        }
        syncFromHash(false);
        return Object.assign({}, current);
    }

    window.PortalRouter = Object.freeze({
        DEFAULT_ROUTE,
        ROUTES: Object.freeze(Object.keys(ROUTES)),
        parseHash,
        navigate,
        getCurrentRoute,
        onChange,
        init
    });
})();
