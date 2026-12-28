/* ==========================================================================
   GROUP 5 UNIFIED TOURISM PLATFORM — PARTNER DISCOVERY UI (STAGE C)
   Integrates Stage B service adapters into the Tourist Portal UI:
   - Group 2 Hotels (MOCK until Group 2 provides live API)
   - Group 1 Restaurants (MOCK until Group 1 provides live API)
   - Group 3 Transportation (MOCK until Group 3 provides live API)
   - Live 4-service status strip driven strictly by `service-status.js`

   Security guarantees:
   - All external text is escaped via `ApiClient.escapeHtml`.
   - All image URLs are validated via `G5Integrations.config.sanitizeImageUrl`.
   - Read-only discovery: zero fake reservations, orders, or ride requests.
   - Each service loads independently; one failure never breaks other sections.
   ========================================================================== */

(function () {
    'use strict';

    const api = window.ApiClient;
    const integrations = window.G5Integrations;
    if (!api || !integrations || !integrations.serviceStatus || !integrations.config) return;

    const esc = api.escapeHtml;
    const sanitizeImg = integrations.config.sanitizeImageUrl;
    const statusMgr = integrations.serviceStatus;
    const hotelsSvc = integrations.hotels;
    const restaurantsSvc = integrations.restaurants;
    const transportSvc = integrations.transportation;

    const state = {
        hotels: [],
        hotelCities: [],
        hotelsIsMock: false,
        hotelsReqSeq: 0,
        restaurants: [],
        restaurantCities: [],
        restaurantsIsMock: false,
        restaurantsReqSeq: 0,
        transports: [],
        transportsIsMock: false,
        transportsReqSeq: 0
    };

    const SEARCH_DEBOUNCE_MS = 250;

    function debounce(fn, delayMs) {
        let timerId = null;
        return function () {
            const args = arguments;
            if (timerId !== null) {
                clearTimeout(timerId);
            }
            timerId = setTimeout(() => {
                timerId = null;
                fn.apply(null, args);
            }, delayMs);
        };
    }

    function showPartnerDetailError(kicker, title, message, fallbackImg) {
        openPartnerModal({
            imageUrl: fallbackImg || '../assets/images/lalibela.jpg',
            imageAlt: title || 'Service unavailable',
            kicker: kicker || 'Service Unavailable',
            title: title || 'Unable to Load Details',
            bodyHtml: `
                <div class="t-api-state is-error" role="alert">
                    <strong>Details Temporarily Unavailable</strong>
                    <p style="margin:0;">${esc(message || 'Could not load details from this service right now. Please try again later.')}</p>
                </div>
                <div class="modal-footer">
                    <button type="button" class="btn btn-secondary" data-close-modal="partnerDetailModal">Close</button>
                </div>
            `
        });
    }

    function fmtMoney(amount, currency) {
        const cur = String(currency || 'USD').toUpperCase();
        const val = Number(amount || 0);
        const formatted = Number.isFinite(val)
            ? val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
            : '0.00';
        return cur === 'USD' ? `$${formatted}` : `${cur} ${formatted}`;
    }

    function renderLoading(label) {
        return `<div class="t-api-state" role="status"><span class="t-spinner" aria-hidden="true"></span><span>${esc(label)}</span></div>`;
    }

    function renderUnavailable(serviceLabel, message, retryKey) {
        return `
            <div class="t-api-state is-error" role="alert">
                <strong>${esc(serviceLabel)} — Temporarily Unavailable</strong>
                <p style="margin:0;">${esc(message || 'Could not reach the configured service.')}</p>
                <button type="button" class="btn btn-secondary btn-sm" data-partner-retry="${esc(retryKey)}">Retry</button>
            </div>
        `;
    }

    function renderMockPill(isMock) {
        if (!isMock) return '';
        return '<span class="demo-data-pill" aria-label="Mock demonstration data">DEMO DATA</span>';
    }

    /* ----------------------------------------------------------------------
       1. Four-Service Status Strip (Driven by `service-status.js`)
       ---------------------------------------------------------------------- */
    function renderServiceStatusStrip() {
        const strip = document.getElementById('serviceStatusStrip');
        if (!strip) return;

        const order = [
            { id: 'tours', label: 'Group 5 · Tours', href: '#destinations' },
            { id: 'hotels', label: 'Group 2 · Hotels', href: '#hotels' },
            { id: 'restaurants', label: 'Group 1 · Restaurants', href: '#restaurants' },
            { id: 'transportation', label: 'Group 3 · Transport', href: '#transportation' }
        ];

        strip.innerHTML = order.map((item) => `
            <a href="${esc(item.href)}" class="svc-status-card">
                <span class="svc-status-name">${esc(item.label)}</span>
                ${statusMgr.renderBadge(item.id)}
            </a>
        `).join('');
    }

    /* ----------------------------------------------------------------------
       2. Home Platform Overview Cards (Live Tours + Mock Partner Snapshots)
       ---------------------------------------------------------------------- */
    function renderHomePartnerOverview() {
        const hotelSpot = document.getElementById('homeFeaturedHotel');
        if (hotelSpot) {
            const first = state.hotels[0];
            if (first) {
                hotelSpot.innerHTML = `
                    <div class="overview-meta">${statusMgr.renderBadge('hotels')} ${renderMockPill(state.hotelsIsMock)}</div>
                    <h3>${esc(first.name)}</h3>
                    <p>${esc(first.city)}${first.starRating ? ` · ${first.starRating}-star` : ''} · From ${esc(fmtMoney(first.startingPrice, first.currency))}/night</p>
                    <a href="#hotels" class="btn btn-secondary btn-sm">Explore Hotels</a>
                `;
            } else {
                hotelSpot.innerHTML = `
                    <div class="overview-meta">${statusMgr.renderBadge('hotels')}</div>
                    <h3>Partner Hotels</h3>
                    <p>Hotel listings are currently unavailable.</p>
                    <a href="#hotels" class="btn btn-secondary btn-sm">View Status</a>
                `;
            }
        }

        const restSpot = document.getElementById('homeFeaturedRestaurant');
        if (restSpot) {
            const first = state.restaurants[0];
            if (first) {
                restSpot.innerHTML = `
                    <div class="overview-meta">${statusMgr.renderBadge('restaurants')} ${renderMockPill(state.restaurantsIsMock)}</div>
                    <h3>${esc(first.name)}</h3>
                    <p>${esc(first.city)}${first.cuisine ? ` · ${esc(first.cuisine)}` : ''}${first.priceRange ? ` · ${esc(first.priceRange)}` : ''}</p>
                    <a href="#restaurants" class="btn btn-secondary btn-sm">Explore Restaurants</a>
                `;
            } else {
                restSpot.innerHTML = `
                    <div class="overview-meta">${statusMgr.renderBadge('restaurants')}</div>
                    <h3>Partner Restaurants</h3>
                    <p>Restaurant listings are currently unavailable.</p>
                    <a href="#restaurants" class="btn btn-secondary btn-sm">View Status</a>
                `;
            }
        }

        const transSpot = document.getElementById('homeFeaturedTransport');
        if (transSpot) {
            const first = state.transports[0];
            if (first) {
                transSpot.innerHTML = `
                    <div class="overview-meta">${statusMgr.renderBadge('transportation')} ${renderMockPill(state.transportsIsMock)}</div>
                    <h3>${esc(first.vehicleType || first.providerName)}</h3>
                    <p>${esc(first.pickupArea)} → ${esc(first.destinationArea)} · Est. ${esc(fmtMoney(first.estimatedFare, first.currency))}</p>
                    <a href="#transportation" class="btn btn-secondary btn-sm">Explore Transport</a>
                `;
            } else {
                transSpot.innerHTML = `
                    <div class="overview-meta">${statusMgr.renderBadge('transportation')}</div>
                    <h3>Airport &amp; City Transfers</h3>
                    <p>Transportation listings are currently unavailable.</p>
                    <a href="#transportation" class="btn btn-secondary btn-sm">View Status</a>
                `;
            }
        }
    }

    function updateHomeToursHighlight(summary) {
        const spot = document.getElementById('homeFeaturedTour');
        if (!spot) return;
        const badge = statusMgr.renderBadge('tours');
        if (summary && summary.ok) {
            spot.innerHTML = `
                <div class="overview-meta">${badge} <span class="live-data-pill">LIVE API</span></div>
                <h3>${esc(summary.destCount)} Destinations &amp; ${esc(summary.pkgCount)} Packages</h3>
                <p>${esc(summary.openCount)} upcoming open departure${summary.openCount === 1 ? '' : 's'} ready to reserve securely.</p>
                <a href="#packages" class="btn btn-primary btn-sm">Browse Live Tours</a>
            `;
        } else {
            spot.innerHTML = `
                <div class="overview-meta">${badge}</div>
                <h3>Group 5 Tours</h3>
                <p>Live tour catalog is temporarily unavailable.</p>
                <a href="#destinations" class="btn btn-secondary btn-sm">Check Status</a>
            `;
        }
    }

    /* ----------------------------------------------------------------------
       3. Hotels Discovery Section (Group 2)
       ---------------------------------------------------------------------- */
    function renderHotelsNotice(isMock) {
        const box = document.getElementById('hotelsSourceBanner');
        if (!box) return;
        const msg = hotelsSvc && typeof hotelsSvc.getActionNotice === 'function'
            ? hotelsSvc.getActionNotice()
            : 'Hotel reservation functionality will be available when Group 2 provides its live API.';
        if (isMock) {
            box.hidden = false;
            box.innerHTML = `
                <div class="demo-banner" role="note">
                    ${renderMockPill(true)}
                    <span><strong>Demonstration Listings:</strong> These hotels are fictional mock records — not live partner inventory. ${esc(msg)}</span>
                </div>
            `;
        } else {
            box.hidden = true;
            box.innerHTML = '';
        }
    }

    function renderHotels() {
        const grid = document.getElementById('hotelsGrid');
        if (!grid) return;

        renderHotelsNotice(state.hotelsIsMock);

        if (!state.hotels.length) {
            grid.innerHTML = '<div class="t-api-state"><strong>No hotels match your filter</strong><p style="margin:0;">Try clearing your search or choosing another city.</p></div>';
            return;
        }

        grid.innerHTML = state.hotels.map((h) => {
            const img = sanitizeImg(h.imageUrl, '../assets/images/konso.jpg');
            const roomsCount = Array.isArray(h.roomTypes) ? h.roomTypes.length : 0;
            const stars = h.starRating ? `${'★'.repeat(Math.min(5, Math.max(0, Math.round(h.starRating))))}` : '';
            return `
                <article class="partner-card">
                    <div class="partner-card-img">
                        <img src="${esc(img)}" alt="${esc(h.imageAlt || h.name)}" loading="lazy">
                        <div class="partner-card-badges">
                            ${renderMockPill(state.hotelsIsMock)}
                            ${h.city ? `<span class="dest-region-pill">${esc(h.city)}</span>` : ''}
                        </div>
                    </div>
                    <div class="partner-card-body">
                        <div class="partner-head-row">
                            <span class="partner-kicker">${esc(h.region || h.city || 'Ethiopia')}</span>
                            ${stars ? `<span class="partner-stars" aria-label="${esc(h.starRating)} star rating">${esc(stars)}</span>` : ''}
                        </div>
                        <h3>${esc(h.name)}</h3>
                        <p>${esc(h.description || '')}</p>
                        ${Array.isArray(h.amenities) && h.amenities.length ? `
                            <div class="chip-list">
                                ${h.amenities.slice(0, 3).map((a) => `<span class="mini-chip">${esc(a)}</span>`).join('')}
                            </div>
                        ` : ''}
                        <div class="partner-card-foot">
                            <div class="partner-price">
                                <span>From</span>
                                <strong>${esc(fmtMoney(h.startingPrice, h.currency))}</strong>
                                <span>/ night${roomsCount ? ` · ${roomsCount} room type${roomsCount === 1 ? '' : 's'}` : ''}</span>
                            </div>
                            <button type="button" class="btn btn-secondary btn-sm" data-open-hotel="${esc(h.id)}">View Rooms</button>
                        </div>
                    </div>
                </article>
            `;
        }).join('');
    }

    async function loadHotels() {
        const grid = document.getElementById('hotelsGrid');
        if (!grid || !hotelsSvc) return;
        const reqSeq = ++state.hotelsReqSeq;
        grid.innerHTML = renderLoading('Loading hotel listings...');

        const searchEl = document.getElementById('hotelSearchInput');
        const cityEl = document.getElementById('hotelCitySelect');
        const filters = {
            search: searchEl ? searchEl.value.trim() : '',
            city: cityEl ? cityEl.value : 'all'
        };

        try {
            if (!state.hotelCities.length && typeof hotelsSvc.listCities === 'function') {
                const cityRes = await hotelsSvc.listCities();
                if (reqSeq !== state.hotelsReqSeq) return;
                state.hotelCities = Array.isArray(cityRes.data) ? cityRes.data : [];
                if (cityEl) {
                    cityEl.innerHTML = '<option value="all">All Cities</option>' +
                        state.hotelCities.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
                }
            }
            const res = await hotelsSvc.listHotels(filters);
            if (reqSeq !== state.hotelsReqSeq) return;
            state.hotels = Array.isArray(res.data) ? res.data : [];
            state.hotelsIsMock = Boolean(res.isMock);
            renderHotels();
        } catch (err) {
            if (reqSeq !== state.hotelsReqSeq) return;
            state.hotels = [];
            state.hotelsIsMock = false;
            renderHotelsNotice(false);
            grid.innerHTML = renderUnavailable('Group 2 Hotels', err && err.message, 'hotels');
        }
        renderHomePartnerOverview();
    }

    /* ----------------------------------------------------------------------
       4. Restaurants Discovery Section (Group 1)
       ---------------------------------------------------------------------- */
    function renderRestaurantsNotice(isMock) {
        const box = document.getElementById('restaurantsSourceBanner');
        if (!box) return;
        const msg = restaurantsSvc && typeof restaurantsSvc.getActionNotice === 'function'
            ? restaurantsSvc.getActionNotice()
            : 'Table reservations and food orders require Group 1\'s live Restaurant API.';
        if (isMock) {
            box.hidden = false;
            box.innerHTML = `
                <div class="demo-banner" role="note">
                    ${renderMockPill(true)}
                    <span><strong>Demonstration Listings:</strong> These restaurants are fictional mock records — not verified live businesses. ${esc(msg)}</span>
                </div>
            `;
        } else {
            box.hidden = true;
            box.innerHTML = '';
        }
    }

    function renderRestaurants() {
        const grid = document.getElementById('restaurantsGrid');
        if (!grid) return;

        renderRestaurantsNotice(state.restaurantsIsMock);

        if (!state.restaurants.length) {
            grid.innerHTML = '<div class="t-api-state"><strong>No restaurants match your filter</strong><p style="margin:0;">Try clearing your search or choosing another city.</p></div>';
            return;
        }

        grid.innerHTML = state.restaurants.map((r) => {
            const img = sanitizeImg(r.imageUrl, '../assets/images/harar.jpg');
            const menuCount = Array.isArray(r.menu) ? r.menu.length : 0;
            return `
                <article class="partner-card">
                    <div class="partner-card-img">
                        <img src="${esc(img)}" alt="${esc(r.imageAlt || r.name)}" loading="lazy">
                        <div class="partner-card-badges">
                            ${renderMockPill(state.restaurantsIsMock)}
                            ${r.city ? `<span class="dest-region-pill">${esc(r.city)}</span>` : ''}
                        </div>
                    </div>
                    <div class="partner-card-body">
                        <div class="partner-head-row">
                            <span class="partner-kicker">${esc(r.cuisine || r.region || 'Dining')}</span>
                            ${r.rating !== null ? `<span class="partner-rating">★ ${esc(r.rating.toFixed(1))}</span>` : ''}
                        </div>
                        <h3>${esc(r.name)}</h3>
                        <p>${esc(r.description || '')}</p>
                        <div class="partner-meta-inline">
                            ${r.priceRange ? `<span>${esc(r.priceRange)}</span>` : ''}
                            ${r.openingHours ? `<span>${esc(r.openingHours)}</span>` : ''}
                        </div>
                        <div class="partner-card-foot">
                            <span class="pkg-cap">${menuCount} menu item${menuCount === 1 ? '' : 's'}</span>
                            <button type="button" class="btn btn-secondary btn-sm" data-open-restaurant="${esc(r.id)}">View Menu</button>
                        </div>
                    </div>
                </article>
            `;
        }).join('');
    }

    async function loadRestaurants() {
        const grid = document.getElementById('restaurantsGrid');
        if (!grid || !restaurantsSvc) return;
        const reqSeq = ++state.restaurantsReqSeq;
        grid.innerHTML = renderLoading('Loading restaurant listings...');

        const searchEl = document.getElementById('restaurantSearchInput');
        const cityEl = document.getElementById('restaurantCitySelect');
        const filters = {
            search: searchEl ? searchEl.value.trim() : '',
            city: cityEl ? cityEl.value : 'all'
        };

        try {
            if (!state.restaurantCities.length && typeof restaurantsSvc.listLocations === 'function') {
                const locRes = await restaurantsSvc.listLocations();
                if (reqSeq !== state.restaurantsReqSeq) return;
                state.restaurantCities = Array.isArray(locRes.data) ? locRes.data : [];
                if (cityEl) {
                    cityEl.innerHTML = '<option value="all">All Cities</option>' +
                        state.restaurantCities.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
                }
            }
            const res = await restaurantsSvc.listRestaurants(filters);
            if (reqSeq !== state.restaurantsReqSeq) return;
            state.restaurants = Array.isArray(res.data) ? res.data : [];
            state.restaurantsIsMock = Boolean(res.isMock);
            renderRestaurants();
        } catch (err) {
            if (reqSeq !== state.restaurantsReqSeq) return;
            state.restaurants = [];
            state.restaurantsIsMock = false;
            renderRestaurantsNotice(false);
            grid.innerHTML = renderUnavailable('Group 1 Restaurants', err && err.message, 'restaurants');
        }
        renderHomePartnerOverview();
    }

    /* ----------------------------------------------------------------------
       5. Transportation Discovery & Mock Fare Estimator (Group 3)
       ---------------------------------------------------------------------- */
    function renderTransportNotice(isMock) {
        const box = document.getElementById('transportSourceBanner');
        if (!box) return;
        const msg = transportSvc && typeof transportSvc.getActionNotice === 'function'
            ? transportSvc.getActionNotice()
            : 'Live transportation booking and ride requests require Group 3\'s API.';
        if (isMock) {
            box.hidden = false;
            box.innerHTML = `
                <div class="demo-banner" role="note">
                    ${renderMockPill(true)}
                    <span><strong>Estimated Demo Fares:</strong> All vehicles, routes, and fares are mock data estimates — not live quotes. ${esc(msg)}</span>
                </div>
            `;
        } else {
            box.hidden = true;
            box.innerHTML = '';
        }
    }

    function renderTransports() {
        const grid = document.getElementById('transportGrid');
        if (!grid) return;

        renderTransportNotice(state.transportsIsMock);

        if (!state.transports.length) {
            grid.innerHTML = '<div class="t-api-state"><strong>No vehicles match your filter</strong><p style="margin:0;">Try clearing your route search or choosing another vehicle type.</p></div>';
            return;
        }

        grid.innerHTML = state.transports.map((t) => {
            const img = sanitizeImg(t.imageUrl, '../assets/images/awash.jpg');
            return `
                <article class="partner-card">
                    <div class="partner-card-img">
                        <img src="${esc(img)}" alt="${esc(t.imageAlt || t.providerName)}" loading="lazy">
                        <div class="partner-card-badges">
                            ${renderMockPill(state.transportsIsMock)}
                            ${t.vehicleType ? `<span class="dest-region-pill">${esc(t.vehicleType)}</span>` : ''}
                        </div>
                    </div>
                    <div class="partner-card-body">
                        <span class="partner-kicker">${esc(t.vehicleModel || 'Transfer Service')}</span>
                        <h3>${esc(t.providerName)}</h3>
                        <p class="transport-route"><strong>${esc(t.pickupArea)}</strong> &rarr; <strong>${esc(t.destinationArea)}</strong></p>
                        <div class="partner-meta-inline">
                            <span>Up to ${esc(t.passengerCapacity)} pax</span>
                            <span>${esc(t.luggageCapacity)} bags</span>
                            ${t.estimatedDurationMinutes ? `<span>~${esc(t.estimatedDurationMinutes)} min</span>` : ''}
                        </div>
                        <div class="partner-card-foot">
                            <div class="partner-price">
                                <span>Est. Fare (Mock)</span>
                                <strong>${esc(fmtMoney(t.estimatedFare, t.currency))}</strong>
                            </div>
                            <button type="button" class="btn btn-secondary btn-sm" data-open-transport="${esc(t.id)}">Details</button>
                        </div>
                    </div>
                </article>
            `;
        }).join('');
    }

    async function loadTransportation() {
        const grid = document.getElementById('transportGrid');
        if (!grid || !transportSvc) return;
        const reqSeq = ++state.transportsReqSeq;
        grid.innerHTML = renderLoading('Loading transportation services...');

        const searchEl = document.getElementById('transportSearchInput');
        const typeEl = document.getElementById('transportTypeSelect');
        const filters = {
            search: searchEl ? searchEl.value.trim() : '',
            vehicleType: typeEl ? typeEl.value : 'all'
        };

        try {
            const res = await transportSvc.listServices(filters);
            if (reqSeq !== state.transportsReqSeq) return;
            state.transports = Array.isArray(res.data) ? res.data : [];
            state.transportsIsMock = Boolean(res.isMock);
            renderTransports();
        } catch (err) {
            if (reqSeq !== state.transportsReqSeq) return;
            state.transports = [];
            state.transportsIsMock = false;
            renderTransportNotice(false);
            grid.innerHTML = renderUnavailable('Group 3 Transportation', err && err.message, 'transportation');
        }
        renderHomePartnerOverview();
    }

    async function handleFareEstimate(ev) {
        ev.preventDefault();
        const out = document.getElementById('fareEstimateResult');
        if (!out || !transportSvc) return;
        const pickup = (document.getElementById('farePickupInput')?.value || '').trim();
        const destination = (document.getElementById('fareDestInput')?.value || '').trim();
        const passengers = Number(document.getElementById('farePaxInput')?.value || 1);

        out.hidden = false;
        out.textContent = 'Calculating demo estimate...';
        try {
            const res = await transportSvc.estimateFare({ pickup, destination, passengers });
            if (!res.data) {
                out.innerHTML = `${renderMockPill(Boolean(res.isMock))} <span>No mock route matched that pickup/destination and passenger count. Try leaving one field broader (e.g., "Airport", "Gondar", "Lalibela").</span>`;
                return;
            }
            const est = res.data;
            out.innerHTML = `
                <div class="fare-result-inner">
                    <div>
                        ${renderMockPill(Boolean(res.isMock))}
                        <strong>${esc(est.pickupArea)} &rarr; ${esc(est.destinationArea)}</strong>
                        <span>${esc(est.vehicleType)}${est.estimatedDurationMinutes ? ` · ~${esc(est.estimatedDurationMinutes)} min` : ''}</span>
                    </div>
                    <div class="fare-result-price">
                        <strong>${esc(fmtMoney(est.estimatedFare, est.currency))}</strong>
                        <span>Mock Estimate</span>
                    </div>
                </div>
                <p class="fare-note">${esc(est.note || 'Estimate from mock data only.')}</p>
            `;
        } catch (err) {
            out.textContent = err && err.message ? err.message : 'Unable to estimate fare right now.';
        }
    }

    /* ----------------------------------------------------------------------
       6. Shared Safe Partner Details Modal (Read-Only)
       ---------------------------------------------------------------------- */
    function openPartnerModal(options) {
        const modal = document.getElementById('partnerDetailModal');
        if (!modal) return;
        document.getElementById('pdHeroImg').src = sanitizeImg(options.imageUrl, '../assets/images/lalibela.jpg');
        document.getElementById('pdHeroImg').alt = options.imageAlt || options.title || '';
        document.getElementById('pdKicker').textContent = options.kicker || '';
        document.getElementById('pdTitle').textContent = options.title || '';
        document.getElementById('pdBody').innerHTML = options.bodyHtml || '';
        modal.hidden = false;
    }

    async function openHotelDetails(id) {
        try {
            const res = await hotelsSvc.getHotelById(id);
            const h = res.data;
            if (!h) {
                showPartnerDetailError(
                    'Group 2 · Hotels',
                    'Hotel Not Found',
                    'The selected hotel details are no longer available.',
                    '../assets/images/konso.jpg'
                );
                return;
            }
            const rooms = (h.roomTypes || []).map((r) => `
                <div class="partner-list-row">
                    <div>
                        <strong>${esc(r.name)}</strong>
                        <span>Up to ${esc(r.capacity)} guest${r.capacity === 1 ? '' : 's'} · ${esc(r.availableRooms)} room${r.availableRooms === 1 ? '' : 's'} (mock)</span>
                    </div>
                    <strong>${esc(fmtMoney(r.pricePerNight, r.currency))} <small>/night</small></strong>
                </div>
            `).join('') || '<p>No room types listed.</p>';

            openPartnerModal({
                imageUrl: h.imageUrl,
                imageAlt: h.imageAlt,
                kicker: `Group 2 · Hotels${res.isMock ? ' (DEMO DATA)' : ''}`,
                title: h.name,
                bodyHtml: `
                    <div class="detail-meta-bar">
                        <span><strong>Location:</strong> ${esc([h.address, h.city, h.region].filter(Boolean).join(', '))}</span>
                        ${h.starRating ? `<span><strong>Rating:</strong> ${esc(h.starRating)}-star</span>` : ''}
                    </div>
                    <p class="detail-prose">${esc(h.description || '')}</p>
                    <div class="detail-block">
                        <h3>Room Types &amp; Availability ${renderMockPill(Boolean(res.isMock))}</h3>
                        <div class="partner-list">${rooms}</div>
                    </div>
                    <div class="proto-note"><strong>Read-only discovery:</strong> ${esc(hotelsSvc.getActionNotice())}</div>
                    <div class="modal-footer">
                        <button type="button" class="btn btn-secondary" data-close-modal="partnerDetailModal">Close</button>
                    </div>
                `
            });
        } catch (err) {
            showPartnerDetailError(
                'Group 2 · Hotels',
                'Hotel Details Unavailable',
                err && typeof err.message === 'string' && err.message.trim()
                    ? err.message.trim()
                    : 'Could not load hotel details right now. Please try again later.',
                '../assets/images/konso.jpg'
            );
        }
    }

    async function openRestaurantDetails(id) {
        try {
            const res = await restaurantsSvc.getRestaurantById(id);
            const r = res.data;
            if (!r) {
                showPartnerDetailError(
                    'Group 1 · Restaurants',
                    'Restaurant Not Found',
                    'The selected restaurant details are no longer available.',
                    '../assets/images/harar.jpg'
                );
                return;
            }
            const menu = (r.menu || []).map((m) => `
                <div class="partner-list-row">
                    <div>
                        <strong>${esc(m.name)}</strong>
                        <span>${esc(m.category)}${m.description ? ` — ${esc(m.description)}` : ''}</span>
                    </div>
                    <strong>${esc(fmtMoney(m.price, m.currency))}</strong>
                </div>
            `).join('') || '<p>Menu not listed.</p>';

            openPartnerModal({
                imageUrl: r.imageUrl,
                imageAlt: r.imageAlt,
                kicker: `Group 1 · Restaurants${res.isMock ? ' (DEMO DATA)' : ''}`,
                title: r.name,
                bodyHtml: `
                    <div class="detail-meta-bar">
                        <span><strong>Location:</strong> ${esc([r.address, r.city, r.region].filter(Boolean).join(', '))}</span>
                        ${r.openingHours ? `<span><strong>Hours:</strong> ${esc(r.openingHours)}</span>` : ''}
                        ${r.priceRange ? `<span><strong>Price Range:</strong> ${esc(r.priceRange)}</span>` : ''}
                    </div>
                    <p class="detail-prose">${esc(r.description || '')}</p>
                    <div class="detail-block">
                        <h3>Sample Menu &amp; Prices ${renderMockPill(Boolean(res.isMock))}</h3>
                        <div class="partner-list">${menu}</div>
                    </div>
                    <div class="proto-note"><strong>Read-only discovery:</strong> ${esc(restaurantsSvc.getActionNotice())}</div>
                    <div class="modal-footer">
                        <button type="button" class="btn btn-secondary" data-close-modal="partnerDetailModal">Close</button>
                    </div>
                `
            });
        } catch (err) {
            showPartnerDetailError(
                'Group 1 · Restaurants',
                'Restaurant Details Unavailable',
                err && typeof err.message === 'string' && err.message.trim()
                    ? err.message.trim()
                    : 'Could not load restaurant details right now. Please try again later.',
                '../assets/images/harar.jpg'
            );
        }
    }

    async function openTransportDetails(id) {
        try {
            const res = await transportSvc.getServiceById(id);
            const t = res.data;
            if (!t) {
                showPartnerDetailError(
                    'Group 3 · Transportation',
                    'Service Not Found',
                    'The selected transportation details are no longer available.',
                    '../assets/images/awash.jpg'
                );
                return;
            }
            openPartnerModal({
                imageUrl: t.imageUrl,
                imageAlt: t.imageAlt,
                kicker: `Group 3 · Transportation${res.isMock ? ' (DEMO DATA)' : ''}`,
                title: t.providerName,
                bodyHtml: `
                    <div class="detail-meta-bar">
                        <span><strong>Vehicle:</strong> ${esc([t.vehicleType, t.vehicleModel].filter(Boolean).join(' · '))}</span>
                        <span><strong>Capacity:</strong> ${esc(t.passengerCapacity)} passengers · ${esc(t.luggageCapacity)} bags</span>
                    </div>
                    <div class="partner-list" style="margin-bottom:14px;">
                        <div class="partner-list-row">
                            <div><strong>Route</strong><span>${esc(t.pickupArea)} &rarr; ${esc(t.destinationArea)}</span></div>
                            <strong>${esc(fmtMoney(t.estimatedFare, t.currency))} <small>(est.)</small></strong>
                        </div>
                    </div>
                    ${Array.isArray(t.features) && t.features.length ? `
                        <div class="chip-list" style="margin-bottom:14px;">
                            ${t.features.map((f) => `<span class="mini-chip">${esc(f)}</span>`).join('')}
                        </div>
                    ` : ''}
                    <div class="proto-note"><strong>Read-only discovery:</strong> ${esc(transportSvc.getActionNotice())}</div>
                    <div class="modal-footer">
                        <button type="button" class="btn btn-secondary" data-close-modal="partnerDetailModal">Close</button>
                    </div>
                `
            });
        } catch (err) {
            showPartnerDetailError(
                'Group 3 · Transportation',
                'Transportation Details Unavailable',
                err && typeof err.message === 'string' && err.message.trim()
                    ? err.message.trim()
                    : 'Could not load transportation details right now. Please try again later.',
                '../assets/images/awash.jpg'
            );
        }
    }

    /* ----------------------------------------------------------------------
       7. Event Binding & Independent Initialization
       ---------------------------------------------------------------------- */
    function bindEvents() {
        const debouncedLoadHotels = debounce(loadHotels, SEARCH_DEBOUNCE_MS);
        const debouncedLoadRestaurants = debounce(loadRestaurants, SEARCH_DEBOUNCE_MS);
        const debouncedLoadTransportation = debounce(loadTransportation, SEARCH_DEBOUNCE_MS);

        document.getElementById('hotelSearchInput')?.addEventListener('input', debouncedLoadHotels);
        document.getElementById('hotelCitySelect')?.addEventListener('change', loadHotels);
        document.getElementById('restaurantSearchInput')?.addEventListener('input', debouncedLoadRestaurants);
        document.getElementById('restaurantCitySelect')?.addEventListener('change', loadRestaurants);
        document.getElementById('transportSearchInput')?.addEventListener('input', debouncedLoadTransportation);
        document.getElementById('transportTypeSelect')?.addEventListener('change', loadTransportation);
        document.getElementById('fareEstimatorForm')?.addEventListener('submit', handleFareEstimate);

        document.addEventListener('click', (ev) => {
            const hBtn = ev.target.closest('[data-open-hotel]');
            if (hBtn) { openHotelDetails(hBtn.dataset.openHotel); return; }
            const rBtn = ev.target.closest('[data-open-restaurant]');
            if (rBtn) { openRestaurantDetails(rBtn.dataset.openRestaurant); return; }
            const tBtn = ev.target.closest('[data-open-transport]');
            if (tBtn) { openTransportDetails(tBtn.dataset.openTransport); return; }
            const retryBtn = ev.target.closest('[data-partner-retry]');
            if (retryBtn) {
                const key = retryBtn.dataset.partnerRetry;
                if (key === 'hotels') loadHotels();
                else if (key === 'restaurants') loadRestaurants();
                else if (key === 'transportation') loadTransportation();
            }
        });
    }

    function init() {
        statusMgr.subscribe(() => {
            renderServiceStatusStrip();
        });
        renderServiceStatusStrip();
        bindEvents();
        // Fault-isolated independent loads so one failure never blocks the others.
        Promise.allSettled([
            loadHotels(),
            loadRestaurants(),
            loadTransportation()
        ]);
    }

    window.PartnerSections = Object.freeze({
        init,
        loadHotels,
        loadRestaurants,
        loadTransportation,
        renderServiceStatusStrip,
        updateHomeToursHighlight
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
