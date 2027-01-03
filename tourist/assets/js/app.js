/* ==========================================================================
   GROUP 5 ETHIOPIA JOURNEYS — TOURIST PORTAL CONTROLLER (MILESTONE 22B)
   100% API-backed via /api/v1/public/*, /api/v1/tourist/auth/*, and
   /api/v1/tourist/bookings*. ZERO localStorage business-data fallback.
   Only theme preference (`g5-tourist-theme`) uses localStorage.
   ========================================================================== */

(function () {
    'use strict';

    const api = window.ApiClient;
    const auth = window.TouristAuthModule;
    const bookingApi = window.TouristBookingApi;
    if (!api || !auth || !bookingApi) return;

    const toursSvc = window.G5Integrations && window.G5Integrations.tours;

    const THEME_KEY = 'g5-tourist-theme';

    const state = {
        destinations: [],
        regions: [],
        packages: [],
        schedules: [],
        myBookings: [],
        bookingsLoading: false,
        bookingsError: '',
        searchQuery: '',
        regionFilter: 'all',
        pendingCancelId: null,
        pendingScheduleId: null,
        currentTicket: null
    };

    const esc = api.escapeHtml;

    const dom = {
        mainNav: document.getElementById('mainNav'),
        mobileMenuBtn: document.getElementById('mobileMenuBtn'),
        themeToggleBtn: document.getElementById('themeToggleBtn'),
        headerAccountBtn: document.getElementById('headerAccountBtn'),
        headerBookBtn: document.getElementById('headerBookBtn'),
        heroSearchForm: document.getElementById('heroSearchForm'),
        heroSearchInput: document.getElementById('heroSearchInput'),
        heroDestCount: document.getElementById('heroDestCount'),
        heroPkgCount: document.getElementById('heroPkgCount'),
        heroOpenCount: document.getElementById('heroOpenCount'),
        heroGuideCount: document.getElementById('heroGuideCount'),
        destRegionSelect: document.getElementById('destRegionSelect'),
        clearSearchBtn: document.getElementById('clearSearchBtn'),
        searchActiveNotice: document.getElementById('searchActiveNotice'),
        destinationsGrid: document.getElementById('touristDestinationsGrid'),
        packagesGrid: document.getElementById('touristPackagesGrid'),
        schedulesList: document.getElementById('touristSchedulesList'),
        myBookingsContainer: document.getElementById('myBookingsContainer'),
        myBookingsTools: document.getElementById('myBookingsTools'),
        refreshMyBookingsBtn: document.getElementById('refreshMyBookingsBtn'),
        pkgModal: document.getElementById('pkgDetailsModal'),
        reserveModal: document.getElementById('reservationModal'),
        reserveForm: document.getElementById('reservationForm'),
        reserveConfirm: document.getElementById('reservationConfirm'),
        resScheduleSelect: document.getElementById('resScheduleSelect'),
        resTourSummary: document.getElementById('resTourSummary'),
        resSumPkg: document.getElementById('resSumPkg'),
        resSumMeta: document.getElementById('resSumMeta'),
        resSumSeats: document.getElementById('resSumSeats'),
        resAccountName: document.getElementById('resAccountName'),
        resAccountEmail: document.getElementById('resAccountEmail'),
        resParticipantsInput: document.getElementById('resParticipantsInput'),
        resNotesInput: document.getElementById('resNotesInput'),
        resTotalDisplay: document.getElementById('resTotalDisplay'),
        resGlobalError: document.getElementById('resGlobalError'),
        resSubmitBtn: document.getElementById('resSubmitBtn'),
        confRef: document.getElementById('confRef'),
        confContactsBox: document.getElementById('confContactsBox'),
        confDetails: document.getElementById('confDetails'),
        confViewLookupBtn: document.getElementById('confViewLookupBtn'),
        ticketModal: document.getElementById('touristTicketModal'),
        ticketContainer: document.getElementById('touristTicketContainer'),
        ticketDownloadBtn: document.getElementById('tktDownloadBtn'),
        ticketPrintBtn: document.getElementById('tktPrintBtn'),
        authModal: document.getElementById('touristAuthModal'),
        loginForm: document.getElementById('touristLoginForm'),
        registerForm: document.getElementById('touristRegisterForm'),
        profileModal: document.getElementById('touristProfileModal'),
        profileForm: document.getElementById('touristProfileForm'),
        passwordForm: document.getElementById('touristPasswordForm'),
        detailModal: document.getElementById('touristBookingDetailModal'),
        cancelModal: document.getElementById('touristCancelModal'),
        cancelConfirmBtn: document.getElementById('tCancelConfirmBtn'),
        toastRegion: document.getElementById('toastRegion')
    };

    function resolveImg(path) {
        const fallback = '../assets/images/lalibela.jpg';
        const sanitizer = window.G5Integrations
            && window.G5Integrations.config
            && typeof window.G5Integrations.config.sanitizeImageUrl === 'function'
            ? window.G5Integrations.config.sanitizeImageUrl
            : null;
        const raw = String(path || '').trim();
        if (!raw) return fallback;
        const safe = sanitizer ? sanitizer(raw, fallback) : raw;
        if (safe === fallback && raw !== fallback) return fallback;
        if (/^(https?:\/\/|\/|\.\.\/)/i.test(safe)) return safe;
        return '../' + safe;
    }

    function fmtMoney(n) {
        return '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function fmtDate(iso) {
        if (!iso) return '—';
        const d = new Date(String(iso).length === 10 ? iso + 'T00:00:00' : iso);
        return Number.isNaN(d.getTime()) ? String(iso) : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(d);
    }

    function showToast(title, message) {
        const el = document.createElement('div');
        el.className = 'toast';
        el.setAttribute('role', 'status');
        el.innerHTML = `<strong>${esc(title)}</strong><span>${esc(message)}</span>`;
        dom.toastRegion.appendChild(el);
        window.setTimeout(() => el.remove(), 4500);
    }

    function renderLoading(msg) {
        return `<div class="t-api-state" role="status"><span class="t-spinner" aria-hidden="true"></span><span>${esc(msg || 'Loading...')}</span></div>`;
    }

    function renderError(msg, retryAction) {
        const btn = retryAction ? `<button type="button" class="btn btn-secondary btn-sm" data-retry="${esc(retryAction)}">Retry</button>` : '';
        return `<div class="t-api-state is-error" role="alert"><strong>Could not load data</strong><p style="margin:0;">${esc(msg)}</p>${btn}</div>`;
    }

    function openModal(el) { if (el) el.hidden = false; }
    function closeModal(el) { if (el) el.hidden = true; }

    function updateAccountUi() {
        const t = auth.getCurrentTourist();
        if (dom.headerAccountBtn) {
            dom.headerAccountBtn.textContent = t ? t.full_name.split(/\s+/)[0] : 'Sign In';
            dom.headerAccountBtn.title = t ? `Signed in as ${t.email}` : 'Sign in or create a tourist account';
        }
        if (dom.myBookingsTools) {
            dom.myBookingsTools.hidden = !t;
        }
        renderMyProfileSection();
    }

    function renderMyProfileSection() {
        const container = document.getElementById('myProfileContainer');
        const dash = document.getElementById('accountDashboardContainer');
        if (!container) return;
        const t = auth.getCurrentTourist();

        if (!t) {
            container.innerHTML = `
                <div class="tb-auth-callout">
                    <div>
                        <strong style="font-size:1.12rem;">One account for your entire Ethiopian journey</strong>
                        <p>Sign in or create a free Group 5 traveler account to manage live tour bookings, profile details, and account security.</p>
                    </div>
                    <div class="tb-actions">
                        <button type="button" class="btn btn-secondary" data-open-auth="register">Sign Up</button>
                        <button type="button" class="btn btn-primary" data-open-auth="login">Sign In</button>
                    </div>
                </div>
            `;
            if (dash) {
                dash.innerHTML = `
                    <div class="acct-signedout-services" aria-label="Platform service connection overview">
                        <div class="acct-signedout-pill">
                            <strong>Tour Bookings</strong>
                            <span class="live-data-pill">LIVE &middot; GROUP 5</span>
                        </div>
                        <div class="acct-signedout-pill">
                            <strong>Hotel Reservations</strong>
                            <span class="acct-status-disconnected">Not Connected</span>
                        </div>
                        <div class="acct-signedout-pill">
                            <strong>Restaurant Orders</strong>
                            <span class="acct-status-disconnected">Not Connected</span>
                        </div>
                        <div class="acct-signedout-pill">
                            <strong>Taxi Ride Requests</strong>
                            <span class="acct-status-disconnected">Not Connected</span>
                        </div>
                    </div>
                `;
            }
            return;
        }

        const firstName = String(t.full_name || 'Traveler').trim().split(/\s+/)[0] || 'Traveler';
        container.innerHTML = `
            <div class="acct-welcome-banner">
                <div>
                    <span class="acct-welcome-eyebrow">Active Group 5 Session</span>
                    <h3>Welcome back, ${esc(firstName)}</h3>
                    <p>Manage your central traveler profile and monitor your activity across all four platform services.</p>
                </div>
                <div class="profile-panel-actions">
                    <button type="button" class="btn btn-gold btn-sm" data-open-profile="details">Edit Profile</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-open-profile="password">Change Password</button>
                    <button type="button" class="btn btn-danger btn-sm" id="inlineProfileLogoutBtn">Sign Out</button>
                </div>
            </div>
            <div class="profile-panel-card" style="margin-top:16px;">
                <div class="profile-summary-grid">
                    <div><span>Full Name</span><strong>${esc(t.full_name || '—')}</strong></div>
                    <div><span>Email Address</span><strong>${esc(t.email || '—')}</strong></div>
                    <div><span>Phone</span><strong>${esc(t.phone || 'Not provided')}</strong></div>
                </div>
                <div class="profile-panel-actions">
                    <a href="#/tour/upcoming" class="btn btn-primary btn-sm">Browse Upcoming Tours</a>
                </div>
            </div>
        `;
        renderAccountDashboard();
    }

    function renderAccountDashboard() {
        const dash = document.getElementById('accountDashboardContainer');
        if (!dash) return;
        const t = auth.getCurrentTourist();
        if (!t) return;

        let tourBodyHtml = '';
        if (state.bookingsLoading) {
            tourBodyHtml = renderLoading('Loading your live Group 5 tour bookings...');
        } else if (state.bookingsError) {
            tourBodyHtml = renderError(state.bookingsError, 'bookings');
        } else if (!state.myBookings.length) {
            tourBodyHtml = `
                <div class="acct-disconnected-note">
                    <strong>No tour bookings yet.</strong> Explore live upcoming departures to make your first real Group 5 reservation.
                </div>
            `;
        } else {
            const preview = state.myBookings.slice(0, 3);
            tourBodyHtml = `
                <div class="acct-metric-row">
                    <strong>${esc(state.myBookings.length)}</strong>
                    <span>real Group 5 tour booking${state.myBookings.length === 1 ? '' : 's'}</span>
                </div>
                <div class="acct-booking-preview">
                    ${preview.map((b) => {
                        const statusCls = b.booking_status === 'Cancelled'
                            ? 'tb-status-cancelled'
                            : (b.booking_status === 'Confirmed' ? 'tb-status-confirmed' : 'tb-status-pending');
                        const ps = b.payment_summary || {};
                        const hasBalance = Number.isFinite(Number(ps.outstanding_balance)) && Number(ps.outstanding_balance) > 0;
                        return `
                            <article class="acct-booking-row">
                                <div class="acct-booking-row-top">
                                    <div>
                                        <span class="acct-booking-ref">${esc(b.id)}</span>
                                        <strong>${esc((b.package && b.package.name) || b.schedule_id)}</strong>
                                    </div>
                                    <span class="tb-status-pill ${statusCls}">${esc(b.booking_status)}</span>
                                </div>
                                <div class="acct-booking-meta">
                                    <span>Departure: ${esc(fmtDate(b.schedule && b.schedule.departure_date))}</span>
                                    <span>Total: ${esc(fmtMoney(b.total_amount))}</span>
                                    <span>Payment: ${esc(b.payment_status || 'Unpaid')}</span>
                                    ${hasBalance ? `<span>Balance: ${esc(fmtMoney(ps.outstanding_balance))}</span>` : ''}
                                    ${b.has_ticket && b.ticket_number ? `<span>Ticket: <strong>${esc(b.ticket_number)}</strong></span>` : ''}
                                </div>
                                ${Array.isArray(b.payment_contacts) && b.payment_contacts.length ? renderPaymentContactsHtml(b.payment_contacts, 'Pay via Admin / Manager') : ''}
                                <div class="tb-actions">
                                    ${b.has_ticket ? `<button type="button" class="btn btn-gold btn-sm" data-download-ticket="${esc(b.id)}">Download Ticket</button><button type="button" class="btn btn-primary btn-sm" data-view-ticket="${esc(b.id)}">View Ticket</button>` : ''}
                                    <button type="button" class="btn btn-secondary btn-sm" data-view-booking="${esc(b.id)}">View Details</button>
                                    ${b.can_cancel ? `<button type="button" class="btn btn-danger btn-sm" data-cancel-booking="${esc(b.id)}">Cancel</button>` : ''}
                                </div>
                            </article>
                        `;
                    }).join('')}
                </div>
            `;
        }

        dash.innerHTML = `
            <div class="acct-service-grid">
                <article class="acct-service-card is-live">
                    <div class="acct-service-head">
                        <div>
                            <span class="acct-group-label">Group 5 &middot; Tour Management</span>
                            <h3>Tour Bookings</h3>
                        </div>
                        <span class="live-data-pill">LIVE</span>
                    </div>
                    ${tourBodyHtml}
                    <div class="acct-card-footer">
                        <a href="#/tour/bookings" class="btn btn-secondary btn-sm">View All Bookings</a>
                        <a href="#/tour/upcoming" class="btn btn-primary btn-sm">Book a Tour</a>
                    </div>
                </article>

                <article class="acct-service-card">
                    <div class="acct-service-head">
                        <div>
                            <span class="acct-group-label">Group 2 &middot; Hotel Management</span>
                            <h3>Hotel Reservations</h3>
                        </div>
                        <span class="acct-status-disconnected">Not Connected</span>
                    </div>
                    <div class="acct-disconnected-note">
                        Hotel reservations are not yet connected because Group 2 has not provided its live API and authentication contract. No reservations are created or stored here.
                    </div>
                    <div class="acct-card-footer">
                        <span class="acct-booking-ref">Partner API pending</span>
                        <a href="#/hotel" class="btn btn-secondary btn-sm">Browse Hotel Preview</a>
                    </div>
                </article>

                <article class="acct-service-card">
                    <div class="acct-service-head">
                        <div>
                            <span class="acct-group-label">Group 1 &middot; Restaurant Management</span>
                            <h3>Restaurant Orders &amp; Bookings</h3>
                        </div>
                        <span class="acct-status-disconnected">Not Connected</span>
                    </div>
                    <div class="acct-disconnected-note">
                        Restaurant orders and table bookings are not yet connected because Group 1 has not provided its live API and authentication contract. No orders are created or stored here.
                    </div>
                    <div class="acct-card-footer">
                        <span class="acct-booking-ref">Partner API pending</span>
                        <a href="#/restaurant" class="btn btn-secondary btn-sm">Browse Restaurant Preview</a>
                    </div>
                </article>

                <article class="acct-service-card">
                    <div class="acct-service-head">
                        <div>
                            <span class="acct-group-label">Group 3 &middot; Taxi &amp; Transportation</span>
                            <h3>Taxi Ride Requests</h3>
                        </div>
                        <span class="acct-status-disconnected">Not Connected</span>
                    </div>
                    <div class="acct-disconnected-note">
                        Taxi ride requests are not yet connected because Group 3 has not provided its live API and authentication contract. No ride requests are created or stored here.
                    </div>
                    <div class="acct-card-footer">
                        <span class="acct-booking-ref">Partner API pending</span>
                        <a href="#/taxi" class="btn btn-secondary btn-sm">Browse Taxi Preview</a>
                    </div>
                </article>
            </div>
        `;
    }

    const router = window.PortalRouter;

    function syncActiveNav(hash) {
        if (router && typeof router.navigate === 'function') {
            router.navigate(hash || '#/tour/overview');
        }
    }

    function updateHeroStats() {
        dom.heroDestCount.textContent = String(state.destinations.length);
        dom.heroPkgCount.textContent = String(state.packages.length);
        dom.heroOpenCount.textContent = String(state.schedules.length);
        const uniqueGuides = new Set(state.schedules.map((s) => s.guide && s.guide.full_name).filter(Boolean)).size;
        dom.heroGuideCount.textContent = String(uniqueGuides);
    }

    function renderRegionFilter() {
        dom.destRegionSelect.innerHTML = '<option value="all">All Regions</option>' +
            state.regions.map((r) => `<option value="${esc(r)}"${state.regionFilter === r ? ' selected' : ''}>${esc(r)}</option>`).join('');
    }

    function renderDestinations() {
        dom.clearSearchBtn.hidden = !state.searchQuery && state.regionFilter === 'all';
        if (state.searchQuery) {
            dom.searchActiveNotice.hidden = false;
            dom.searchActiveNotice.textContent = `Showing catalog results matching "${state.searchQuery}".`;
        } else {
            dom.searchActiveNotice.hidden = true;
        }
        if (!state.destinations.length) {
            dom.destinationsGrid.innerHTML = '<div class="t-api-state"><strong>No destinations found</strong><p style="margin:0;">Try clearing your search or choosing another region.</p></div>';
            return;
        }
        dom.destinationsGrid.innerHTML = state.destinations.map((d) => `
            <article class="dest-card">
                <div class="dest-card-img">
                    <img src="${esc(resolveImg(d.image_path))}" alt="${esc(d.image_alt || d.name)}" loading="lazy">
                    <span class="dest-region-pill">${esc(d.region)}</span>
                </div>
                <div class="dest-card-body">
                    <h3>${esc(d.name)}</h3>
                    <span class="dest-city">${esc(d.city)} &middot; ${d.package_count} package${d.package_count === 1 ? '' : 's'}</span>
                    <p>${esc(d.short_description)}</p>
                </div>
            </article>
        `).join('');
    }

    function renderPackages() {
        if (!state.packages.length) {
            dom.packagesGrid.innerHTML = '<div class="t-api-state"><strong>No active packages found</strong><p style="margin:0;">Try another search term or check back soon.</p></div>';
            return;
        }
        dom.packagesGrid.innerHTML = state.packages.map((p) => {
            const destNames = (p.destinations || []).map((d) => d.name).join(' · ') || 'Ethiopia';
            return `
                <article class="pkg-card">
                    <div class="pkg-card-img">
                        <img src="${esc(resolveImg(p.cover_image))}" alt="${esc(p.name)}" loading="lazy">
                        <span class="chip-light">${p.duration_days} Days</span>
                        <span class="chip-gold">${fmtMoney(p.price)}</span>
                    </div>
                    <div class="pkg-card-body">
                        <span class="pkg-dests">${esc(destNames)}</span>
                        <h3>${esc(p.name)}</h3>
                        <p>${esc(p.short_description)}</p>
                        <div class="pkg-card-foot">
                            <span class="pkg-cap">Up to ${p.max_participants} travelers</span>
                            <button type="button" class="btn btn-secondary btn-sm" data-open-pkg="${esc(p.id)}">View Details</button>
                        </div>
                    </div>
                </article>
            `;
        }).join('');
    }

    function renderSchedules() {
        if (!state.schedules.length) {
            dom.schedulesList.innerHTML = '<div class="t-api-state"><strong>No upcoming open departures</strong><p style="margin:0;">All current departures are either full, ongoing, or completed. Check back soon.</p></div>';
            return;
        }
        dom.schedulesList.innerHTML = state.schedules.map((s) => `
            <article class="departure-row">
                <div class="departure-date">
                    <strong>${fmtDate(s.departure_date)}</strong>
                    <span>to ${fmtDate(s.return_date)}</span>
                </div>
                <div class="departure-main">
                    <h3>${esc(s.package && s.package.name || s.package_id)}</h3>
                    <span class="departure-meta">Guide: ${esc(s.guide && s.guide.full_name || 'TBA')} &middot; ${s.package ? s.package.duration_days + ' days' : ''}</span>
                </div>
                <div class="departure-price">
                    <strong>${fmtMoney(s.package && s.package.price || 0)}</strong>
                    <span class="seats-badge">${s.available_spaces} space${s.available_spaces === 1 ? '' : 's'} left</span>
                </div>
                <button type="button" class="btn btn-primary btn-sm" data-book-schedule="${esc(s.id)}">Book Now</button>
            </article>
        `).join('');
    }

    async function loadPublicCatalog() {
        dom.destinationsGrid.innerHTML = renderLoading('Loading destinations...');
        dom.packagesGrid.innerHTML = renderLoading('Loading tour packages...');
        dom.schedulesList.innerHTML = renderLoading('Loading available departures...');

        const destQuery = { per_page: 50, search: state.searchQuery };
        if (state.regionFilter !== 'all') destQuery.region = state.regionFilter;

        const fetchDestinations = () => toursSvc
            ? toursSvc.listDestinations(destQuery)
            : api.get('/public/destinations', destQuery, { skipAuthRedirect: true });
        const fetchPackages = () => toursSvc
            ? toursSvc.listPackages({ per_page: 50, search: state.searchQuery })
            : api.get('/public/packages', { per_page: 50, search: state.searchQuery }, { skipAuthRedirect: true });
        const fetchSchedules = () => toursSvc
            ? toursSvc.listSchedules({ per_page: 50, search: state.searchQuery })
            : api.get('/public/schedules', { per_page: 50, search: state.searchQuery }, { skipAuthRedirect: true });

        const [dRes, pRes, sRes] = await Promise.allSettled([
            fetchDestinations(),
            fetchPackages(),
            fetchSchedules()
        ]);

        if (dRes.status === 'fulfilled') {
            state.destinations = (dRes.value.data && dRes.value.data.items) || [];
            if (Array.isArray(dRes.value.data && dRes.value.data.regions)) {
                state.regions = dRes.value.data.regions;
            }
            renderRegionFilter();
            renderDestinations();
        } else {
            dom.destinationsGrid.innerHTML = renderError(api.firstErrorMessage(dRes.reason), 'catalog');
        }

        if (pRes.status === 'fulfilled') {
            state.packages = (pRes.value.data && pRes.value.data.items) || [];
            renderPackages();
        } else {
            dom.packagesGrid.innerHTML = renderError(api.firstErrorMessage(pRes.reason), 'catalog');
        }

        if (sRes.status === 'fulfilled') {
            state.schedules = (sRes.value.data && sRes.value.data.items) || [];
            renderSchedules();
        } else {
            dom.schedulesList.innerHTML = renderError(api.firstErrorMessage(sRes.reason), 'catalog');
        }

        // Update Tours status strictly from actual API outcome (never show Connected on partial failure).
        const anyOk = dRes.status === 'fulfilled' || pRes.status === 'fulfilled' || sRes.status === 'fulfilled';
        const allOk = dRes.status === 'fulfilled' && pRes.status === 'fulfilled' && sRes.status === 'fulfilled';
        if (window.G5Integrations && window.G5Integrations.serviceStatus) {
            const failedParts = [];
            if (dRes.status !== 'fulfilled') failedParts.push('destinations');
            if (pRes.status !== 'fulfilled') failedParts.push('packages');
            if (sRes.status !== 'fulfilled') failedParts.push('schedules');

            window.G5Integrations.serviceStatus.setStatus(
                'tours',
                allOk ? 'connected' : 'unavailable',
                allOk
                    ? 'Live connection to Group 5 Tour Management API active.'
                    : (anyOk
                        ? `Partially unavailable: could not load ${failedParts.join(', ')} from Group 5 Tour Management API.`
                        : 'Group 5 Tour Management API is temporarily unavailable.')
            );
        }
        if (window.PartnerSections && typeof window.PartnerSections.updateHomeToursHighlight === 'function') {
            window.PartnerSections.updateHomeToursHighlight({
                ok: anyOk,
                destCount: state.destinations.length,
                pkgCount: state.packages.length,
                openCount: state.schedules.length
            });
        }

        updateHeroStats();
    }

    async function openPackageDetails(pkgId) {
        try {
            const res = toursSvc
                ? await toursSvc.getPackageDetails(pkgId)
                : await api.get(`/public/packages/${encodeURIComponent(pkgId)}`, null, { skipAuthRedirect: true });
            const pkg = res.data.package;
            document.getElementById('pkgDetailsImg').src = resolveImg(pkg.cover_image);
            document.getElementById('pkgDetailsDuration').textContent = `${pkg.duration_days} Days`;
            document.getElementById('pkgDetailsPrice').textContent = fmtMoney(pkg.price);
            document.getElementById('pkgDetailsTitle').textContent = pkg.name;
            document.getElementById('pkgDetailsCapacity').textContent = `${pkg.max_participants} max`;
            document.getElementById('pkgDetailsDestInline').textContent = (pkg.destinations || []).map((d) => d.name).join(', ') || '—';
            document.getElementById('pkgDetailsDesc').textContent = pkg.full_description;
            document.getElementById('pkgDetailsItinerary').innerHTML = (pkg.itineraries || []).map((it) => `
                <div class="timeline-item">
                    <span class="timeline-day">Day ${it.day_number}</span>
                    <div>
                        <strong>${esc(it.title)}</strong>
                        ${it.destination ? `<span class="timeline-dest">${esc(it.destination.name)}</span>` : ''}
                        <p>${esc(it.description)}</p>
                    </div>
                </div>
            `).join('') || '<p>Itinerary details coming soon.</p>';

            const scheds = pkg.available_schedules || [];
            document.getElementById('pkgDetailsDepartures').innerHTML = scheds.length
                ? scheds.map((s) => `
                    <div class="departure-row" style="margin-bottom:8px;">
                        <div class="departure-date"><strong>${fmtDate(s.departure_date)}</strong><span>to ${fmtDate(s.return_date)}</span></div>
                        <div class="departure-main"><span class="seats-badge">${s.available_spaces} spaces left</span></div>
                        <button type="button" class="btn btn-primary btn-sm" data-book-schedule="${esc(s.id)}">Book</button>
                    </div>
                `).join('')
                : '<p style="color:var(--text-muted);">No upcoming open departures for this package right now.</p>';
            openModal(dom.pkgModal);
        } catch (err) {
            showToast('Unavailable', api.firstErrorMessage(err, 'Could not load package details.'));
        }
    }

    function openAuthModal(tab) {
        const isReg = tab === 'register';
        dom.loginForm.hidden = isReg;
        dom.registerForm.hidden = !isReg;
        dom.authModal.querySelectorAll('[data-auth-tab]').forEach((b) => {
            b.classList.toggle('active', b.dataset.authTab === (isReg ? 'register' : 'login'));
        });
        document.getElementById('tLoginError').hidden = true;
        document.getElementById('tRegError').hidden = true;
        openModal(dom.authModal);
    }

    function openProfileModal(tab) {
        const t = auth.getCurrentTourist();
        if (!t) { openAuthModal('login'); return; }
        document.getElementById('tProfName').value = t.full_name || '';
        document.getElementById('tProfEmail').value = t.email || '';
        document.getElementById('tProfPhone').value = t.phone || '';
        const passUsername = document.getElementById('tPassUsername');
        if (passUsername) passUsername.value = t.email || '';
        document.getElementById('tProfError').hidden = true;
        document.getElementById('tPassError').hidden = true;
        const isPw = tab === 'password';
        dom.profileForm.hidden = isPw;
        dom.passwordForm.hidden = !isPw;
        dom.profileModal.querySelectorAll('[data-profile-tab]').forEach((b) => {
            b.classList.toggle('active', b.dataset.profileTab === (isPw ? 'password' : 'details'));
        });
        openModal(dom.profileModal);
    }

    function updateReservationPreview() {
        const s = state.schedules.find((item) => item.id === dom.resScheduleSelect.value);
        const pax = Math.max(1, Number(dom.resParticipantsInput.value || 1));
        if (s && s.package) {
            dom.resTourSummary.hidden = false;
            dom.resSumPkg.textContent = s.package.name;
            dom.resSumMeta.textContent = `${fmtDate(s.departure_date)} – ${fmtDate(s.return_date)} · ${fmtMoney(s.package.price)} / person`;
            dom.resSumSeats.textContent = `${s.available_spaces} left`;
            dom.resTotalDisplay.textContent = `${fmtMoney(s.package.price * pax)} (est.)`;
        } else {
            dom.resTourSummary.hidden = true;
            dom.resTotalDisplay.textContent = '$0.00';
        }
    }

    function openReservationModal(scheduleId) {
        const t = auth.getCurrentTourist();
        if (!t) {
            state.pendingScheduleId = scheduleId || null;
            showToast('Sign in required', 'Please sign in or create a traveler account to reserve a tour.');
            openAuthModal('login');
            return;
        }
        closeModal(dom.pkgModal);
        dom.reserveForm.hidden = false;
        dom.reserveConfirm.hidden = true;
        dom.resGlobalError.hidden = true;
        ['err-scheduleId', 'err-participants', 'err-notes'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.textContent = '';
        });
        dom.resAccountName.textContent = t.full_name;
        dom.resAccountEmail.textContent = t.email;
        dom.resParticipantsInput.value = '1';
        dom.resNotesInput.value = '';
        dom.resScheduleSelect.innerHTML = '<option value="">Choose an available departure...</option>' +
            state.schedules.map((s) => `<option value="${esc(s.id)}"${s.id === scheduleId ? ' selected' : ''}>${esc(s.package.name)} — ${fmtDate(s.departure_date)} (${s.available_spaces} left · ${fmtMoney(s.package.price)})</option>`).join('');
        updateReservationPreview();
        openModal(dom.reserveModal);
    }

    async function loadMyBookings() {
        const t = auth.getCurrentTourist();
        if (!t) {
            state.myBookings = [];
            state.bookingsLoading = false;
            state.bookingsError = '';
            dom.myBookingsContainer.innerHTML = `
                <div class="tb-auth-callout">
                    <div>
                        <strong style="font-size:1.1rem;">Sign in to manage your bookings</strong>
                        <p>Access your private reservation history, payment summaries, and pre-departure cancellations securely.</p>
                    </div>
                    <div class="tb-actions">
                        <button type="button" class="btn btn-secondary" data-open-auth="register">Create Account</button>
                        <button type="button" class="btn btn-primary" data-open-auth="login">Sign In</button>
                    </div>
                </div>
            `;
            renderAccountDashboard();
            return;
        }

        state.bookingsLoading = true;
        state.bookingsError = '';
        renderAccountDashboard();
        dom.myBookingsContainer.innerHTML = renderLoading('Loading your bookings...');
        try {
            const res = await bookingApi.listBookings({ page: 1, per_page: 50, sort: 'created_at', order: 'desc' });
            state.myBookings = res.items || [];
            state.bookingsLoading = false;
            if (!state.myBookings.length) {
                dom.myBookingsContainer.innerHTML = '<div class="t-api-state"><strong>No bookings yet</strong><p style="margin:0;">Choose an upcoming departure above to make your first reservation.</p></div>';
                renderAccountDashboard();
                return;
            }
            dom.myBookingsContainer.innerHTML = `<div class="tourist-bookings-grid">${state.myBookings.map((b) => {
                const statusCls = b.booking_status === 'Cancelled' ? 'tb-status-cancelled' : (b.booking_status === 'Confirmed' ? 'tb-status-confirmed' : 'tb-status-pending');
                return `
                    <article class="tb-card">
                        <div class="tb-card-head">
                            <div>
                                <span style="font-size:0.75rem;color:var(--text-muted);">${esc(b.id)}</span>
                                <h3 style="margin:2px 0 0;font-size:1.05rem;">${esc(b.package && b.package.name || b.schedule_id)}</h3>
                            </div>
                            <span class="tb-status-pill ${statusCls}">${esc(b.booking_status)}</span>
                        </div>
                        <div class="tb-card-meta">
                            <div><span>Departure</span><strong>${fmtDate(b.schedule && b.schedule.departure_date)}</strong></div>
                            <div><span>Return</span><strong>${fmtDate(b.schedule && b.schedule.return_date)}</strong></div>
                            <div><span>Participants</span><strong>${esc(b.participants)}</strong></div>
                            <div><span>Total (${esc(b.payment_status)})</span><strong>${fmtMoney(b.total_amount)}</strong></div>
                            ${b.has_ticket && b.ticket_number ? `<div><span>Ticket Number</span><strong class="mono-inline">${esc(b.ticket_number)}</strong></div>` : ''}
                        </div>
                        ${Array.isArray(b.payment_contacts) && b.payment_contacts.length ? renderPaymentContactsHtml(b.payment_contacts, 'Contact Admin or Manager to Pay') : ''}
                        <div class="tb-actions">
                            ${b.has_ticket ? `<button type="button" class="btn btn-gold btn-sm" data-download-ticket="${esc(b.id)}">Download Ticket</button><button type="button" class="btn btn-primary btn-sm" data-view-ticket="${esc(b.id)}">View Ticket</button>` : ''}
                            <button type="button" class="btn btn-secondary btn-sm" data-view-booking="${esc(b.id)}">View Details</button>
                            ${b.can_cancel ? `<button type="button" class="btn btn-danger btn-sm" data-cancel-booking="${esc(b.id)}">Cancel</button>` : ''}
                        </div>
                    </article>
                `;
            }).join('')}</div>`;
            renderAccountDashboard();
        } catch (err) {
            state.bookingsLoading = false;
            state.myBookings = [];
            state.bookingsError = api.firstErrorMessage(err);
            dom.myBookingsContainer.innerHTML = renderError(state.bookingsError, 'bookings');
            renderAccountDashboard();
        }
    }

    async function openBookingDetails(id) {
        try {
            const b = await bookingApi.getBooking(id);
            const ps = b.payment_summary || {};
            document.getElementById('tbdRef').textContent = b.id;
            document.getElementById('tbdTitle').textContent = (b.package && b.package.name) || 'Reservation';
            document.getElementById('tbdBody').innerHTML = `
                <div class="tb-card-meta" style="margin-bottom:16px;">
                    <div><span>Booking Status</span><strong>${esc(b.booking_status)}</strong></div>
                    <div><span>Payment Status</span><strong>${esc(b.payment_status)}</strong></div>
                    <div><span>Departure</span><strong>${fmtDate(b.schedule && b.schedule.departure_date)}</strong></div>
                    <div><span>Return</span><strong>${fmtDate(b.schedule && b.schedule.return_date)}</strong></div>
                    <div><span>Participants</span><strong>${esc(b.participants)}</strong></div>
                    <div><span>Unit Price</span><strong>${fmtMoney(b.unit_price)}</strong></div>
                    <div><span>Total Amount</span><strong>${fmtMoney(b.total_amount)}</strong></div>
                    <div><span>Net Collected</span><strong>${fmtMoney(ps.net_collected)}</strong></div>
                    <div><span>Total Refunded</span><strong>${fmtMoney(ps.total_refunded)}</strong></div>
                    <div><span>Outstanding</span><strong>${fmtMoney(ps.outstanding_balance)}</strong></div>
                    ${b.ticket_number && b.has_ticket ? `<div><span>Ticket Number</span><strong class="mono-inline">${esc(b.ticket_number)}</strong></div>` : ''}
                </div>
                ${Array.isArray(b.payment_contacts) && b.payment_contacts.length ? renderPaymentContactsHtml(b.payment_contacts, 'Contact Admin or Manager to Complete Payment') : ''}
                ${b.notes ? `<p style="font-size:0.88rem;color:var(--text-muted);"><strong>Notes:</strong> ${esc(b.notes)}</p>` : ''}
                <div class="modal-footer">
                    ${b.has_ticket ? `<button type="button" class="btn btn-gold" data-download-ticket="${esc(b.id)}">Download Ticket</button><button type="button" class="btn btn-primary" data-view-ticket="${esc(b.id)}">View Ticket</button>` : ''}
                    ${b.can_cancel ? `<button type="button" class="btn btn-danger" data-cancel-booking="${esc(b.id)}">Cancel Booking</button>` : ''}
                    <button type="button" class="btn btn-secondary" data-close-modal="touristBookingDetailModal">Close</button>
                </div>
            `;
            openModal(dom.detailModal);
        } catch (err) {
            showToast('Unavailable', api.firstErrorMessage(err, 'Could not load booking details.'));
        }
    }

    function fmtDateTime(iso) {
        if (!iso) return '—';
        const normalized = String(iso).replace(' ', 'T');
        const d = new Date(normalized);
        if (Number.isNaN(d.getTime())) return String(iso);
        return new Intl.DateTimeFormat('en-US', {
            month: 'short', day: 'numeric', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
        }).format(d);
    }

    async function copyText(text, label) {
        const val = String(text || '').trim();
        if (!val) return;
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(val);
            } else {
                const ta = document.createElement('textarea');
                ta.value = val;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                ta.remove();
            }
            showToast('Copied', `${label || 'Code'} ${val} copied to clipboard.`);
        } catch (err) {
            showToast('Copy manually', val);
        }
    }

    function renderBarcodeSvg(code) {
        const seedStr = String(code || 'TICKET');
        const bars = [];
        let x = 0;
        for (let i = 0; i < seedStr.length; i++) {
            const c = seedStr.charCodeAt(i);
            const w1 = (c % 3) + 1.5;
            const g1 = ((c >> 2) % 2) + 1.5;
            const w2 = ((c >> 3) % 2) + 1;
            const g2 = ((c >> 4) % 2) + 1.5;
            bars.push(`<rect x="${x.toFixed(1)}" y="0" width="${w1.toFixed(1)}" height="42" fill="currentColor"/>`);
            x += w1 + g1;
            bars.push(`<rect x="${x.toFixed(1)}" y="0" width="${w2.toFixed(1)}" height="42" fill="currentColor"/>`);
            x += w2 + g2;
        }
        return `<svg class="ticket-barcode" viewBox="0 0 ${Math.max(120, Math.ceil(x))} 42" preserveAspectRatio="none" aria-hidden="true">${bars.join('')}</svg>`;
    }

    function renderPaymentContactsHtml(contacts, heading) {
        if (!Array.isArray(contacts) || !contacts.length) return '';
        return `
            <div class="payment-contacts-box">
                <span class="payment-contacts-title">${esc(heading || 'Contact Admin or Manager for Payment')}</span>
                <div class="payment-contacts-grid">
                    ${contacts.map((c) => {
                        const telHref = 'tel:' + String(c.phone || '').replace(/[^+\d]/g, '');
                        return `
                            <div class="payment-contact-card">
                                <span class="payment-contact-role">${esc(c.role || 'Staff')}</span>
                                <span class="payment-contact-name">${esc(c.name || c.role || 'Office')}</span>
                                <div class="payment-contact-phone-row">
                                    <a class="payment-contact-phone" href="${esc(telHref)}">${esc(c.phone || '')}</a>
                                    <button type="button" class="copy-code-btn" data-copy-phone="${esc(c.phone || '')}">Copy</button>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        `;
    }

    function downloadTicketFile(ticket) {
        if (!ticket || !ticket.ticket_number) return;
        const innerHtml = renderTicketHtml(ticket);
        const doc = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Tour Ticket ${esc(ticket.ticket_number)}</title>
<style>
  body { font-family: 'Segoe UI', Arial, sans-serif; background: #faf8f3; color: #162420; margin: 0; padding: 32px 16px; }
  .wrap { max-width: 780px; margin: 0 auto; }
  .eticket-card { border: 1px solid #d3cbb9; border-radius: 18px; overflow: hidden; background: #ffffff; box-shadow: 0 12px 32px rgba(15,34,28,.1); }
  .eticket-head { background: #123b31; color: #f6f3ec; padding: 20px 24px; display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #c49a52; gap: 16px; }
  .eticket-brand { display: flex; align-items: center; gap: 12px; }
  .brand-mark { width: 32px; height: 32px; display: inline-flex; color: #e4c68c; }
  .eticket-kicker { display: block; font-size: 11px; text-transform: uppercase; letter-spacing: .1em; color: #e4c68c; }
  .eticket-brand strong { font-size: 20px; }
  .eticket-head-right { text-align: right; }
  .eticket-badge { display: inline-block; padding: 4px 10px; border-radius: 999px; background: rgba(116,207,168,.2); border: 1px solid rgba(116,207,168,.45); color: #8ce0bc; font-size: 11px; font-weight: 700; }
  .eticket-number { display: block; margin-top: 6px; font-family: monospace; font-size: 15px; color: #fff; }
  .eticket-body { padding: 24px; }
  .eticket-title-row { display: flex; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
  .eticket-label { display: block; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: #788882; font-weight: 600; }
  .eticket-title-row h3 { margin: 4px 0; font-size: 22px; }
  .eticket-dests { margin: 0; font-size: 14px; color: #55655f; }
  .eticket-pax { text-align: center; padding: 8px 16px; border-radius: 12px; background: #e7f0ec; border: 1px solid #e5dfd2; }
  .eticket-pax strong { display: block; font-size: 22px; color: #123b31; }
  .eticket-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px 16px; }
  .eticket-grid span { display: block; font-size: 11px; color: #788882; }
  .eticket-grid strong { display: block; font-size: 14px; color: #162420; word-break: break-word; }
  .mono-inline { font-family: monospace; }
  .eticket-divider { margin: 18px 0 14px; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: #788882; font-weight: 700; border-bottom: 1px solid #e5dfd2; padding-bottom: 6px; }
  .eticket-tear { margin-top: 20px; padding-top: 18px; border-top: 2px dashed #d3cbb9; display: flex; justify-content: space-between; align-items: center; gap: 16px; }
  .ticket-barcode { width: 280px; height: 42px; display: block; color: #162420; }
  .eticket-verify-code { display: block; margin-top: 4px; font-family: monospace; font-size: 11px; color: #55655f; }
  .eticket-issued { text-align: right; font-size: 13px; }
  .eticket-issued span { display: block; font-size: 11px; color: #788882; }
  .print-tip { text-align: center; margin-top: 16px; font-size: 12px; color: #55655f; }
  @media print { body { background: #fff; padding: 0; } .print-tip { display: none; } .eticket-card { box-shadow: none; } .eticket-head { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
</style>
</head>
<body><div class="wrap">${innerHtml}<p class="print-tip">Present this ticket (printed or on your phone) on your tour departure date.</p></div></body>
</html>`;
        const blob = new Blob([doc], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `ticket-${String(ticket.ticket_number).replace(/[^A-Za-z0-9_-]/g, '')}.html`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast('Ticket downloaded', `Saved ${a.download}`);
    }

    async function downloadTicketByBookingId(bookingId) {
        try {
            const ticket = await bookingApi.getTicket(bookingId);
            if (!ticket) throw new Error('Ticket not available yet.');
            state.currentTicket = ticket;
            downloadTicketFile(ticket);
        } catch (err) {
            showToast('Ticket unavailable', api.firstErrorMessage(err, 'Ticket will be ready after payment is confirmed.'));
        }
    }

    function renderTicketHtml(ticket) {
        const traveler = ticket.traveler || {};
        const tour = ticket.tour || {};
        const pay = ticket.payment || {};
        const destText = Array.isArray(tour.destinations) && tour.destinations.length
            ? tour.destinations.join(' · ')
            : 'Ethiopia';
        return `
            <div class="eticket-card" id="printableTicket">
                <div class="eticket-head">
                    <div class="eticket-brand">
                        <span class="brand-mark brand-mark-light" aria-hidden="true">
                            <svg viewBox="0 0 28 28" fill="none">
                                <circle cx="14" cy="14" r="10.5" stroke="currentColor" stroke-width="1.5"/>
                                <path d="M14 5.5L16.8 11.2L22.5 14L16.8 16.8L14 22.5L11.2 16.8L5.5 14L11.2 11.2L14 5.5Z" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/>
                                <circle cx="14" cy="14" r="2" fill="currentColor"/>
                            </svg>
                        </span>
                        <div>
                            <span class="eticket-kicker">Group 5 Ethiopia Journeys</span>
                            <strong>Official Tour E-Ticket</strong>
                        </div>
                    </div>
                    <div class="eticket-head-right">
                        <span class="eticket-badge">CONFIRMED &amp; PAID</span>
                        <span class="eticket-number">${esc(ticket.ticket_number)}</span>
                    </div>
                </div>

                <div class="eticket-body">
                    <div class="eticket-title-row">
                        <div>
                            <span class="eticket-label">Tour Package</span>
                            <h3>${esc(tour.package_name || 'Guided Tour')}</h3>
                            <p class="eticket-dests">${esc(destText)}</p>
                        </div>
                        <div class="eticket-pax">
                            <span class="eticket-label">Travelers</span>
                            <strong>${esc(ticket.participants)}</strong>
                        </div>
                    </div>

                    <div class="eticket-grid">
                        <div><span>Departure</span><strong>${esc(fmtDate(tour.departure_date))}</strong></div>
                        <div><span>Return</span><strong>${esc(fmtDate(tour.return_date))}</strong></div>
                        <div><span>Duration</span><strong>${esc(tour.duration_days || '—')} Day${Number(tour.duration_days) === 1 ? '' : 's'}</strong></div>
                        <div><span>Assigned Guide</span><strong>${esc(tour.guide_name || 'TBA')}</strong></div>
                    </div>

                    <div class="eticket-divider"><span>Traveler &amp; Payment Details</span></div>

                    <div class="eticket-grid">
                        <div><span>Traveler Name</span><strong>${esc(traveler.full_name || '—')}</strong></div>
                        <div><span>Email</span><strong>${esc(traveler.email || '—')}</strong></div>
                        <div><span>Phone</span><strong>${esc(traveler.phone || 'Not provided')}</strong></div>
                        <div><span>Booking Ref</span><strong class="mono-inline">${esc(ticket.booking_id)}</strong></div>
                        <div><span>Transaction Ref</span><strong class="mono-inline">${esc(pay.transaction_reference || '—')}</strong></div>
                        <div><span>Method</span><strong>${esc(pay.payment_method || 'Confirmed')}</strong></div>
                        <div><span>Amount Paid</span><strong>${esc(fmtMoney(pay.amount !== undefined ? pay.amount : ticket.total_amount))}</strong></div>
                        <div><span>Confirmed At</span><strong>${esc(fmtDateTime(pay.paid_at || ticket.issued_at))}</strong></div>
                    </div>

                    <div class="eticket-tear">
                        <div class="eticket-barcode-wrap">
                            ${renderBarcodeSvg(ticket.ticket_number + ticket.verification_code)}
                            <span class="eticket-verify-code">${esc(ticket.ticket_number)} &middot; VERIFY ${esc(ticket.verification_code)}</span>
                        </div>
                        <div class="eticket-issued">
                            <span>Issued</span>
                            <strong>${esc(fmtDateTime(ticket.issued_at))}</strong>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    async function openTicketModal(idOrTicket) {
        let ticket = typeof idOrTicket === 'object' && idOrTicket !== null ? idOrTicket : null;
        if (!ticket) {
            dom.ticketContainer.innerHTML = renderLoading('Loading your e-ticket...');
            openModal(dom.ticketModal);
            try {
                ticket = await bookingApi.getTicket(idOrTicket);
            } catch (err) {
                closeModal(dom.ticketModal);
                showToast('Ticket unavailable', api.firstErrorMessage(err, 'Your ticket will be ready once Admin or Manager confirms payment.'));
                return;
            }
        }
        state.currentTicket = ticket;
        closeModal(dom.detailModal);
        dom.ticketContainer.innerHTML = renderTicketHtml(ticket);
        openModal(dom.ticketModal);
    }

    function openCancelConfirm(id) {
        state.pendingCancelId = id;
        closeModal(dom.detailModal);
        document.getElementById('tCancelMessage').textContent = `Are you sure you want to cancel booking ${id}?`;
        openModal(dom.cancelModal);
    }

    function bindEvents() {
        if (dom.themeToggleBtn) {
            dom.themeToggleBtn.addEventListener('click', () => {
                const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
                document.documentElement.setAttribute('data-theme', next);
                try { localStorage.setItem(THEME_KEY, next); } catch (err) { /* ignore */ }
            });
        }
        if (dom.mobileMenuBtn && dom.mainNav) {
            dom.mobileMenuBtn.addEventListener('click', () => {
                const open = dom.mainNav.classList.toggle('open');
                dom.mobileMenuBtn.setAttribute('aria-expanded', String(open));
            });
        }
        if (dom.headerAccountBtn) {
            dom.headerAccountBtn.addEventListener('click', () => {
                if (auth.isAuthenticated()) {
                    syncActiveNav('#/account');
                } else {
                    openAuthModal('login');
                }
            });
        }
        if (dom.headerBookBtn) {
            dom.headerBookBtn.addEventListener('click', () => openReservationModal(null));
        }
        if (dom.heroSearchForm) {
            dom.heroSearchForm.addEventListener('submit', (ev) => {
                ev.preventDefault();
                state.searchQuery = dom.heroSearchInput.value.trim();
                loadPublicCatalog();
                syncActiveNav('#/tour/destinations');
            });
        }
        if (dom.destRegionSelect) {
            dom.destRegionSelect.addEventListener('change', () => {
                state.regionFilter = dom.destRegionSelect.value;
                loadPublicCatalog();
            });
        }
        if (dom.clearSearchBtn) {
            dom.clearSearchBtn.addEventListener('click', () => {
                state.searchQuery = '';
                state.regionFilter = 'all';
                dom.heroSearchInput.value = '';
                loadPublicCatalog();
            });
        }
        if (dom.refreshMyBookingsBtn) {
            dom.refreshMyBookingsBtn.addEventListener('click', loadMyBookings);
        }
        if (dom.resScheduleSelect) dom.resScheduleSelect.addEventListener('change', updateReservationPreview);
        if (dom.resParticipantsInput) dom.resParticipantsInput.addEventListener('input', updateReservationPreview);

        if (dom.reserveForm) {
            dom.reserveForm.addEventListener('submit', async (ev) => {
                ev.preventDefault();
                dom.resGlobalError.hidden = true;
                ['err-scheduleId', 'err-participants', 'err-notes'].forEach((id) => {
                    const el = document.getElementById(id);
                    if (el) el.textContent = '';
                });
                api.setButtonLoading(dom.resSubmitBtn, true, 'Submitting...');
                try {
                    const booking = await bookingApi.createBooking({
                        schedule_id: dom.resScheduleSelect.value,
                        participants: Number(dom.resParticipantsInput.value),
                        notes: dom.resNotesInput.value
                    });
                    dom.reserveForm.hidden = true;
                    dom.reserveConfirm.hidden = false;
                    dom.confRef.textContent = booking.id;
                    dom.confDetails.innerHTML = `
                        <p><strong>${esc(booking.package && booking.package.name || booking.schedule_id)}</strong></p>
                        <p>${fmtDate(booking.schedule && booking.schedule.departure_date)} – ${fmtDate(booking.schedule && booking.schedule.return_date)} &middot; ${booking.participants} traveler${booking.participants === 1 ? '' : 's'}</p>
                        <p>Amount due: <strong>${fmtMoney(booking.total_amount)}</strong> (${esc(booking.booking_status)} / ${esc(booking.payment_status)})</p>
                    `;
                    if (dom.confContactsBox) {
                        dom.confContactsBox.innerHTML = renderPaymentContactsHtml(
                            booking.payment_contacts || [],
                            'Admin & Manager Contact Numbers (Manual Payment)'
                        );
                    }
                    showToast('Booking submitted', `Reference ${booking.id} saved. Contact Admin or Manager to pay.`);
                    await Promise.all([loadPublicCatalog(), loadMyBookings()]);
                } catch (err) {
                    api.applyServerFieldErrors(err, {
                        schedule_id: 'err-scheduleId',
                        participants: 'err-participants',
                        notes: 'err-notes'
                    });
                    dom.resGlobalError.textContent = api.firstErrorMessage(err);
                    dom.resGlobalError.hidden = false;
                } finally {
                    api.setButtonLoading(dom.resSubmitBtn, false);
                }
            });
        }

        if (dom.confViewLookupBtn) {
            dom.confViewLookupBtn.addEventListener('click', () => {
                closeModal(dom.reserveModal);
                syncActiveNav('#/tour/bookings');
            });
        }
        if (dom.ticketDownloadBtn) {
            dom.ticketDownloadBtn.addEventListener('click', () => {
                if (state.currentTicket) downloadTicketFile(state.currentTicket);
            });
        }
        if (dom.ticketPrintBtn) {
            dom.ticketPrintBtn.addEventListener('click', () => window.print());
        }

        // Auth modal tabs & forms
        dom.authModal.querySelectorAll('[data-auth-tab]').forEach((btn) => {
            btn.addEventListener('click', () => openAuthModal(btn.dataset.authTab));
        });
        dom.profileModal.querySelectorAll('[data-profile-tab]').forEach((btn) => {
            btn.addEventListener('click', () => openProfileModal(btn.dataset.profileTab));
        });

        dom.loginForm.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const errBox = document.getElementById('tLoginError');
            errBox.hidden = true;
            const btn = document.getElementById('tLoginSubmitBtn');
            api.setButtonLoading(btn, true, 'Signing in...');
            try {
                const t = await auth.login(document.getElementById('tLoginEmail').value, document.getElementById('tLoginPassword').value);
                closeModal(dom.authModal);
                updateAccountUi();
                showToast('Welcome back', `Signed in as ${t.full_name}.`);
                await loadMyBookings();
                if (state.pendingScheduleId) {
                    const sid = state.pendingScheduleId;
                    state.pendingScheduleId = null;
                    openReservationModal(sid);
                }
            } catch (err) {
                errBox.textContent = api.firstErrorMessage(err, 'Invalid email or password.');
                errBox.hidden = false;
            } finally {
                api.setButtonLoading(btn, false);
            }
        });

        dom.registerForm.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const errBox = document.getElementById('tRegError');
            errBox.hidden = true;
            ['full_name', 'email', 'phone', 'password', 'password_confirmation'].forEach((k) => {
                const el = document.getElementById('tRegErr-' + k);
                if (el) el.textContent = '';
            });
            const btn = document.getElementById('tRegSubmitBtn');
            api.setButtonLoading(btn, true, 'Creating...');
            try {
                const payload = {
                    full_name: document.getElementById('tRegName').value.trim(),
                    email: document.getElementById('tRegEmail').value.trim(),
                    password: document.getElementById('tRegPassword').value,
                    password_confirmation: document.getElementById('tRegPasswordConfirm').value
                };
                const phone = document.getElementById('tRegPhone').value.trim();
                if (phone) payload.phone = phone;
                await auth.register(payload);
                await auth.login(payload.email, payload.password);
                closeModal(dom.authModal);
                updateAccountUi();
                showToast('Account created', 'You are now signed in.');
                await loadMyBookings();
                if (state.pendingScheduleId) {
                    const sid = state.pendingScheduleId;
                    state.pendingScheduleId = null;
                    openReservationModal(sid);
                }
            } catch (err) {
                api.applyServerFieldErrors(err, {
                    full_name: 'tRegErr-full_name',
                    email: 'tRegErr-email',
                    phone: 'tRegErr-phone',
                    password: 'tRegErr-password',
                    password_confirmation: 'tRegErr-password_confirmation'
                });
                errBox.textContent = api.firstErrorMessage(err);
                errBox.hidden = false;
            } finally {
                api.setButtonLoading(btn, false);
            }
        });

        dom.profileForm.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const errBox = document.getElementById('tProfError');
            errBox.hidden = true;
            const btn = document.getElementById('tProfSaveBtn');
            api.setButtonLoading(btn, true, 'Saving...');
            try {
                await auth.updateProfile({
                    full_name: document.getElementById('tProfName').value.trim(),
                    email: document.getElementById('tProfEmail').value.trim(),
                    phone: document.getElementById('tProfPhone').value.trim() || null
                });
                updateAccountUi();
                closeModal(dom.profileModal);
                showToast('Profile updated', 'Your details were saved.');
            } catch (err) {
                errBox.textContent = api.firstErrorMessage(err);
                errBox.hidden = false;
            } finally {
                api.setButtonLoading(btn, false);
            }
        });

        dom.passwordForm.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const errBox = document.getElementById('tPassError');
            errBox.hidden = true;
            const btn = document.getElementById('tPassSaveBtn');
            api.setButtonLoading(btn, true, 'Updating...');
            try {
                await auth.changePassword({
                    current_password: document.getElementById('tCurPass').value,
                    new_password: document.getElementById('tNewPass').value,
                    new_password_confirmation: document.getElementById('tNewPassConfirm').value
                });
                closeModal(dom.profileModal);
                dom.passwordForm.reset();
                updateAccountUi();
                await loadMyBookings();
                showToast('Password changed', 'Please sign in again with your new password.');
                openAuthModal('login');
            } catch (err) {
                errBox.textContent = api.firstErrorMessage(err);
                errBox.hidden = false;
            } finally {
                api.setButtonLoading(btn, false);
            }
        });

        document.getElementById('touristLogoutBtn').addEventListener('click', async () => {
            await auth.logout();
            closeModal(dom.profileModal);
            updateAccountUi();
            await loadMyBookings();
            showToast('Signed out', 'Your tourist session has been ended.');
        });

        dom.cancelConfirmBtn.addEventListener('click', async () => {
            if (!state.pendingCancelId) return;
            api.setButtonLoading(dom.cancelConfirmBtn, true, 'Cancelling...');
            try {
                await bookingApi.cancelBooking(state.pendingCancelId);
                closeModal(dom.cancelModal);
                showToast('Booking cancelled', `Booking ${state.pendingCancelId} was cancelled and seats released.`);
                state.pendingCancelId = null;
                await Promise.all([loadPublicCatalog(), loadMyBookings()]);
            } catch (err) {
                closeModal(dom.cancelModal);
                showToast('Cancellation blocked', api.firstErrorMessage(err));
            } finally {
                api.setButtonLoading(dom.cancelConfirmBtn, false);
            }
        });

        document.addEventListener('click', (ev) => {
            const closeBtn = ev.target.closest('[data-close-modal]');
            if (closeBtn) {
                closeModal(document.getElementById(closeBtn.dataset.closeModal));
                return;
            }
            const pkgBtn = ev.target.closest('[data-open-pkg]');
            if (pkgBtn) { openPackageDetails(pkgBtn.dataset.openPkg); return; }
            const bookBtn = ev.target.closest('[data-book-schedule]');
            if (bookBtn) { openReservationModal(bookBtn.dataset.bookSchedule); return; }
            const authBtn = ev.target.closest('[data-open-auth]');
            if (authBtn) { openAuthModal(authBtn.dataset.openAuth); return; }
            const profBtn = ev.target.closest('[data-open-profile]');
            if (profBtn) { openProfileModal(profBtn.dataset.openProfile); return; }
            if (ev.target.closest('#inlineProfileLogoutBtn')) {
                auth.logout().then(() => {
                    updateAccountUi();
                    loadMyBookings();
                    showToast('Signed out', 'Your tourist session has been ended.');
                });
                return;
            }
            const navLink = ev.target.closest('#mainNav a[href^="#"]');
            if (navLink) {
                if (dom.mainNav) dom.mainNav.classList.remove('open');
                if (dom.mobileMenuBtn) dom.mobileMenuBtn.setAttribute('aria-expanded', 'false');
                return;
            }
            const copyPhoneBtn = ev.target.closest('[data-copy-phone]');
            if (copyPhoneBtn) { copyText(copyPhoneBtn.dataset.copyPhone, 'Phone number'); return; }
            const downloadBtn = ev.target.closest('[data-download-ticket]');
            if (downloadBtn) { downloadTicketByBookingId(downloadBtn.dataset.downloadTicket); return; }
            const ticketBtn = ev.target.closest('[data-view-ticket]');
            if (ticketBtn) { openTicketModal(ticketBtn.dataset.viewTicket); return; }
            const viewBtn = ev.target.closest('[data-view-booking]');
            if (viewBtn) { openBookingDetails(viewBtn.dataset.viewBooking); return; }
            const cancelBtn = ev.target.closest('[data-cancel-booking]');
            if (cancelBtn) { openCancelConfirm(cancelBtn.dataset.cancelBooking); return; }
            const retryBtn = ev.target.closest('[data-retry]');
            if (retryBtn) {
                if (retryBtn.dataset.retry === 'bookings') loadMyBookings();
                else loadPublicCatalog();
            }
        });
    }

    async function init() {
        api.onUnauthorized(() => {
            auth.clearInMemoryState();
            state.myBookings = [];
            state.bookingsLoading = false;
            state.bookingsError = '';
            updateAccountUi();
            loadMyBookings();
            openAuthModal('login');
            showToast('Session expired', 'Please sign in again to continue.');
        });
        bindEvents();
        if (router && typeof router.init === 'function') {
            router.init();
        }
        await Promise.all([
            loadPublicCatalog(),
            auth.bootstrap().then(() => {
                updateAccountUi();
                return loadMyBookings();
            })
        ]);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
