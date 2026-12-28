/* ==========================================================================
   GROUP 5 ETHIOPIA JOURNEYS — TOURIST PORTAL CONTROLLER (MILESTONE 7)
   Vanilla JavaScript | Shares localStorage directly with Admin Dashboard
   ========================================================================== */

(function () {
    'use strict';

    const store = window.TouristDataStore;
    const engine = window.TouristBookingEngine;
    if (!store || !engine) return;

    const state = {
        searchQuery: '',
        regionFilter: 'all',
        activeModalId: null,
        lastBookingRef: '',
        lastBookingEmail: ''
    };

    const dom = {
        mainNav: document.getElementById('mainNav'),
        mobileMenuBtn: document.getElementById('mobileMenuBtn'),
        themeToggleBtn: document.getElementById('themeToggleBtn'),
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
        lookupForm: document.getElementById('bookingLookupForm'),
        lookupRefInput: document.getElementById('lookupRefInput'),
        lookupEmailInput: document.getElementById('lookupEmailInput'),
        lookupFeedback: document.getElementById('lookupFeedback'),
        lookupResult: document.getElementById('lookupResultContainer'),
        pkgModal: document.getElementById('pkgDetailsModal'),
        pkgDetailsImg: document.getElementById('pkgDetailsImg'),
        pkgDetailsDuration: document.getElementById('pkgDetailsDuration'),
        pkgDetailsPrice: document.getElementById('pkgDetailsPrice'),
        pkgDetailsTitle: document.getElementById('pkgDetailsTitle'),
        pkgDetailsCapacity: document.getElementById('pkgDetailsCapacity'),
        pkgDetailsDestInline: document.getElementById('pkgDetailsDestInline'),
        pkgDetailsDesc: document.getElementById('pkgDetailsDesc'),
        pkgDetailsItinerary: document.getElementById('pkgDetailsItinerary'),
        pkgDetailsDepartures: document.getElementById('pkgDetailsDepartures'),
        reserveModal: document.getElementById('reservationModal'),
        reserveForm: document.getElementById('reservationForm'),
        reserveConfirm: document.getElementById('reservationConfirm'),
        reserveTitle: document.getElementById('reserveModalTitle'),
        resScheduleSelect: document.getElementById('resScheduleSelect'),
        resTourSummary: document.getElementById('resTourSummary'),
        resSumPkg: document.getElementById('resSumPkg'),
        resSumMeta: document.getElementById('resSumMeta'),
        resSumSeats: document.getElementById('resSumSeats'),
        resNameInput: document.getElementById('resNameInput'),
        resEmailInput: document.getElementById('resEmailInput'),
        resPhoneInput: document.getElementById('resPhoneInput'),
        resParticipantsInput: document.getElementById('resParticipantsInput'),
        resNotesInput: document.getElementById('resNotesInput'),
        resTotalDisplay: document.getElementById('resTotalDisplay'),
        confRef: document.getElementById('confRef'),
        confDetails: document.getElementById('confDetails'),
        confViewLookupBtn: document.getElementById('confViewLookupBtn'),
        toastRegion: document.getElementById('toastRegion')
    };

    /* ----------------------------------------------------------------------
       Helpers
       ---------------------------------------------------------------------- */
    function escapeHtml(val) {
        return String(val)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function fmtMoney(n) {
        return `$${Math.round(Number(n) || 0).toLocaleString('en-US')}`;
    }

    function fmtDate(iso) {
        if (!iso) return '—';
        const parts = String(iso).split('-').map(Number);
        if (parts.length !== 3 || parts.some(Number.isNaN)) return iso;
        return new Intl.DateTimeFormat('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric'
        }).format(new Date(parts[0], parts[1] - 1, parts[2]));
    }

    function showToast(title, message) {
        const el = document.createElement('div');
        el.className = 'toast';
        el.setAttribute('role', 'status');
        el.innerHTML = `<strong>${escapeHtml(title)}</strong><span>${escapeHtml(message)}</span>`;
        dom.toastRegion.appendChild(el);
        window.setTimeout(() => el.remove(), 4200);
    }

    /* ----------------------------------------------------------------------
       Render Sections from Shared localStorage
       ---------------------------------------------------------------------- */
    function renderHeroStats() {
        const activeDests = store.getDestinations().filter((d) => d.status === 'Active').length;
        const activePkgs = store.getPackages().filter((p) => p.status !== 'Inactive').length;
        const openSchedules = store.getEnrichedSchedules().filter((s) => s.isBookable).length;
        const activeGuides = store.getGuides().filter((g) => g.status === 'Active').length;

        dom.heroDestCount.textContent = String(activeDests);
        dom.heroPkgCount.textContent = String(activePkgs);
        dom.heroOpenCount.textContent = String(openSchedules);
        dom.heroGuideCount.textContent = String(activeGuides);
    }

    function populateRegionFilter() {
        const regions = Array.from(
            new Set(
                store.getDestinations()
                    .filter((d) => d.status === 'Active')
                    .map((d) => d.region)
                    .filter(Boolean)
            )
        ).sort((a, b) => a.localeCompare(b));

        if (state.regionFilter !== 'all' && !regions.includes(state.regionFilter)) {
            state.regionFilter = 'all';
        }
        dom.destRegionSelect.innerHTML =
            '<option value="all">All Regions</option>' +
            regions.map((r) => `<option value="${escapeHtml(r)}"${state.regionFilter === r ? ' selected' : ''}>${escapeHtml(r)}</option>`).join('');
    }

    function renderDestinations() {
        const q = state.searchQuery.trim().toLowerCase();
        const items = store.getDestinations().filter((d) => {
            if (d.status !== 'Active') return false;
            if (state.regionFilter !== 'all' && d.region !== state.regionFilter) return false;
            if (!q) return true;
            return (
                d.name.toLowerCase().includes(q) ||
                d.city.toLowerCase().includes(q) ||
                d.region.toLowerCase().includes(q) ||
                d.shortDescription.toLowerCase().includes(q)
            );
        });

        dom.clearSearchBtn.hidden = !q && state.regionFilter === 'all';
        if (q) {
            dom.searchActiveNotice.hidden = false;
            dom.searchActiveNotice.textContent = `Showing catalog results matching "${state.searchQuery.trim()}" across destinations, packages, and departures.`;
        } else {
            dom.searchActiveNotice.hidden = true;
        }

        if (!items.length) {
            dom.destinationsGrid.innerHTML = '<div class="empty-box">No active destinations match your current search or region filter.</div>';
            return;
        }

        dom.destinationsGrid.innerHTML = items
            .map(
                (d) => `
                    <article class="dest-card">
                        <div class="dest-media">
                            <img src="${escapeHtml(store.resolveAssetPath(d.image))}" alt="${escapeHtml(d.alt || d.name)}" loading="lazy">
                            <span class="dest-region-tag">${escapeHtml(d.region)}</span>
                        </div>
                        <div class="dest-body">
                            <span class="dest-loc">${escapeHtml(d.city)}</span>
                            <h3>${escapeHtml(d.name)}</h3>
                            <p>${escapeHtml(d.shortDescription)}</p>
                            <button type="button" class="dest-action" data-explore-dest="${escapeHtml(d.name)}">Explore tours &rarr;</button>
                        </div>
                    </article>
                `
            )
            .join('');
    }

    function renderPackages() {
        const q = state.searchQuery.trim().toLowerCase();
        const items = store.getPackages().filter((p) => {
            if (p.status === 'Inactive') return false;
            if (!q) return true;
            const dests = store.resolveDestinations(p.destinationIds);
            return (
                p.name.toLowerCase().includes(q) ||
                p.shortDescription.toLowerCase().includes(q) ||
                dests.some((d) => d.name.toLowerCase().includes(q))
            );
        });

        if (!items.length) {
            dom.packagesGrid.innerHTML = '<div class="empty-box">No tour packages match your search query.</div>';
            return;
        }

        dom.packagesGrid.innerHTML = items
            .map((p) => {
                const dests = store.resolveDestinations(p.destinationIds);
                const chips = dests
                    .map((d) => `<span class="chip">${escapeHtml(d.name)}</span>`)
                    .join('');
                return `
                    <article class="pkg-card">
                        <div class="pkg-media">
                            <img src="${escapeHtml(store.resolveAssetPath(p.coverImage))}" alt="${escapeHtml(p.name)}" loading="lazy">
                            <span class="pkg-duration">${p.durationDays} Day${p.durationDays === 1 ? '' : 's'}</span>
                        </div>
                        <div class="pkg-content">
                            <div class="chips-row">${chips}</div>
                            <h3>${escapeHtml(p.name)}</h3>
                            <p>${escapeHtml(p.shortDescription)}</p>
                            <div class="pkg-footer">
                                <div class="pkg-price-box">
                                    <small>From (demo) &middot; Max ${p.maxParticipants}</small>
                                    <strong>${escapeHtml(fmtMoney(p.price))}</strong>
                                </div>
                                <button type="button" class="btn btn-secondary btn-sm" data-view-pkg="${escapeHtml(p.id)}">View Details</button>
                            </div>
                        </div>
                    </article>
                `;
            })
            .join('');
    }

    function renderSchedules() {
        const q = state.searchQuery.trim().toLowerCase();
        /* Never list Cancelled or Completed schedules as bookable departures */
        const visible = store.getEnrichedSchedules().filter((s) => {
            if (!s.isStatusBookable || !s.package) return false;
            if (!q) return true;
            return (
                s.id.toLowerCase().includes(q) ||
                s.package.name.toLowerCase().includes(q) ||
                s.destinations.some((d) => d.name.toLowerCase().includes(q)) ||
                (s.guide && s.guide.fullName.toLowerCase().includes(q))
            );
        });

        if (!visible.length) {
            dom.schedulesList.innerHTML = '<div class="empty-box">No upcoming or ongoing departures match your search right now.</div>';
            return;
        }

        dom.schedulesList.innerHTML = visible
            .map((s) => {
                const day = s.departureDate.slice(8, 10) || '--';
                const mon = fmtDate(s.departureDate).split(' ')[0] || '';
                const destNames = s.destinations.map((d) => d.name).join(', ') || 'Ethiopia';
                const badgeClass = s.availableSpaces === 0 ? 'is-full' : (s.status === 'Ongoing' ? 'is-ongoing' : '');
                const badgeLabel = s.availableSpaces === 0
                    ? 'Fully Booked'
                    : `${s.availableSpaces} seat${s.availableSpaces === 1 ? '' : 's'} left · ${s.status}`;
                return `
                    <article class="departure-row">
                        <div class="date-tile" aria-hidden="true">
                            <strong>${escapeHtml(day)}</strong>
                            <span>${escapeHtml(mon)}</span>
                        </div>
                        <div class="dep-main">
                            <h3>${escapeHtml(s.package.name)}</h3>
                            <p class="dep-sub">${escapeHtml(destNames)} &middot; ${escapeHtml(s.id)}</p>
                            <span class="seats-badge ${badgeClass}">${escapeHtml(badgeLabel)}</span>
                        </div>
                        <div class="dep-meta">
                            <span><strong>${escapeHtml(fmtDate(s.departureDate))}</strong> &rarr; ${escapeHtml(fmtDate(s.returnDate))}</span>
                            <span>Guide: ${escapeHtml(s.guide ? s.guide.fullName : 'Assigned locally')}</span>
                        </div>
                        <div class="dep-price">
                            <strong>${escapeHtml(fmtMoney(s.package.price))}</strong>
                            <span>per guest (demo)</span>
                        </div>
                        <button
                            type="button"
                            class="btn btn-primary btn-sm"
                            data-reserve-schedule="${escapeHtml(s.id)}"
                            ${s.isBookable ? '' : 'disabled'}
                        >
                            ${s.isBookable ? 'Reserve Seat' : 'Full'}
                        </button>
                    </article>
                `;
            })
            .join('');
    }

    function renderAll() {
        renderHeroStats();
        populateRegionFilter();
        renderDestinations();
        renderPackages();
        renderSchedules();
    }

    /* ----------------------------------------------------------------------
       Modals
       ---------------------------------------------------------------------- */
    function openModal(el) {
        if (!el) return;
        state.activeModalId = el.id;
        el.hidden = false;
        document.body.classList.add('modal-open');
    }

    function closeModal(id) {
        const el = document.getElementById(id);
        if (!el) return;
        el.hidden = true;
        if (state.activeModalId === id) state.activeModalId = null;
        if (!state.activeModalId) document.body.classList.remove('modal-open');
    }

    function openPackageDetails(pkgId) {
        const pkg = store.resolvePackage(pkgId);
        if (!pkg) return;

        const dests = store.resolveDestinations(pkg.destinationIds);
        dom.pkgDetailsImg.src = store.resolveAssetPath(pkg.coverImage);
        dom.pkgDetailsImg.alt = pkg.name;
        dom.pkgDetailsDuration.textContent = `${pkg.durationDays} Day${pkg.durationDays === 1 ? '' : 's'}`;
        dom.pkgDetailsPrice.textContent = `${fmtMoney(pkg.price)} (Demo)`;
        dom.pkgDetailsTitle.textContent = pkg.name;
        dom.pkgDetailsCapacity.textContent = `${pkg.maxParticipants} guests max`;
        dom.pkgDetailsDestInline.textContent = dests.map((d) => d.name).join(', ') || '—';
        dom.pkgDetailsDesc.textContent = pkg.fullDescription || pkg.shortDescription;

        const itin = Array.isArray(pkg.itinerary) ? pkg.itinerary : [];
        dom.pkgDetailsItinerary.innerHTML = itin.length
            ? itin.map((day, i) => `
                <div class="timeline-item">
                    <span class="timeline-day">Day ${day.dayNumber || i + 1}</span>
                    <div>
                        <strong>${escapeHtml(day.title)}</strong>
                        <p>${escapeHtml(day.description)}</p>
                    </div>
                </div>
            `).join('')
            : '<p class="detail-prose">Detailed itinerary coming soon.</p>';

        const matchingSchedules = store.getEnrichedSchedules().filter(
            (s) => s.packageId === pkg.id && s.isStatusBookable
        );
        dom.pkgDetailsDepartures.innerHTML = matchingSchedules.length
            ? matchingSchedules.map((s) => `
                <div class="timeline-item">
                    <span class="timeline-day">${escapeHtml(s.status)}</span>
                    <div class="dep-inline-footer">
                        <div>
                            <strong>${escapeHtml(fmtDate(s.departureDate))} &rarr; ${escapeHtml(fmtDate(s.returnDate))}</strong>
                            <p>${s.availableSpaces} seat${s.availableSpaces === 1 ? '' : 's'} left &middot; ${escapeHtml(s.id)}</p>
                        </div>
                        <button type="button" class="btn btn-primary btn-sm" data-modal-reserve="${escapeHtml(s.id)}" ${s.isBookable ? '' : 'disabled'}>
                            ${s.isBookable ? 'Reserve' : 'Full'}
                        </button>
                    </div>
                </div>
            `).join('')
            : '<p class="detail-prose">No open scheduled departures for this package right now.</p>';

        openModal(dom.pkgModal);
    }

    function populateReservationSelect(preselectId) {
        const bookable = store.getEnrichedSchedules().filter((s) => s.isBookable);
        if (!bookable.length) {
            dom.resScheduleSelect.innerHTML = '<option value="">No open departures available</option>';
            return;
        }
        dom.resScheduleSelect.innerHTML =
            '<option value="">Select an available departure...</option>' +
            bookable
                .map(
                    (s) =>
                        `<option value="${escapeHtml(s.id)}"${s.id === preselectId ? ' selected' : ''}>${escapeHtml(s.package.name)} — ${escapeHtml(fmtDate(s.departureDate))} (${s.availableSpaces} left · ${escapeHtml(fmtMoney(s.package.price))})</option>`
                )
                .join('');
    }

    function clearFormErrors() {
        ['scheduleId', 'customerName', 'email', 'phone', 'participants'].forEach((k) => {
            const el = document.getElementById(`err-${k}`);
            if (el) el.textContent = '';
        });
        dom.reserveForm.querySelectorAll('.is-invalid').forEach((i) => i.classList.remove('is-invalid'));
    }

    function updateReservationSummary() {
        const schedId = dom.resScheduleSelect.value;
        const count = Math.max(0, Number(dom.resParticipantsInput.value) || 0);
        if (!schedId) {
            dom.resTourSummary.hidden = true;
            dom.resTotalDisplay.textContent = '$0';
            return;
        }
        const s = store.getEnrichedSchedules().find((x) => x.id === schedId);
        if (!s || !s.package) return;

        dom.resTourSummary.hidden = false;
        dom.resSumPkg.textContent = s.package.name;
        dom.resSumMeta.textContent = `${fmtDate(s.departureDate)} → ${fmtDate(s.returnDate)} · Guide: ${s.guide ? s.guide.fullName : 'TBA'} · ${fmtMoney(s.package.price)}/guest`;
        dom.resSumSeats.textContent = `${s.availableSpaces} space${s.availableSpaces === 1 ? '' : 's'} available`;
        dom.resSumSeats.className = `seats-badge${s.availableSpaces === 0 ? ' is-full' : ''}`;
        dom.resTotalDisplay.textContent = fmtMoney((Number(s.package.price) || 0) * count);
    }

    function openReservationModal(scheduleId) {
        dom.reserveForm.reset();
        clearFormErrors();
        dom.reserveForm.hidden = false;
        dom.reserveConfirm.hidden = true;
        dom.reserveTitle.textContent = 'Reserve Your Place';
        dom.resParticipantsInput.value = '1';
        populateReservationSelect(scheduleId || '');
        updateReservationSummary();
        openModal(dom.reserveModal);
        (scheduleId ? dom.resNameInput : dom.resScheduleSelect).focus();
    }

    function handleReservationSubmit(e) {
        e.preventDefault();
        clearFormErrors();

        const result = engine.createReservation({
            scheduleId: dom.resScheduleSelect.value,
            customerName: dom.resNameInput.value,
            email: dom.resEmailInput.value,
            phone: dom.resPhoneInput.value,
            participants: dom.resParticipantsInput.value,
            notes: dom.resNotesInput.value
        });

        if (!result.ok) {
            Object.entries(result.errors).forEach(([field, msg]) => {
                const errEl = document.getElementById(`err-${field}`);
                if (errEl) errEl.textContent = msg;
            });
            return;
        }

        const { booking, schedule } = result;
        state.lastBookingRef = booking.id;
        state.lastBookingEmail = booking.email;

        dom.reserveForm.hidden = true;
        dom.reserveConfirm.hidden = false;
        dom.reserveTitle.textContent = 'Reservation Confirmed (Demo)';
        dom.confRef.textContent = booking.id;
        dom.confDetails.innerHTML = `
            <div class="result-box"><span>Tour Package</span><strong>${escapeHtml(schedule.package.name)}</strong></div>
            <div class="result-box"><span>Departure</span><strong>${escapeHtml(fmtDate(schedule.departureDate))}</strong></div>
            <div class="result-box"><span>Participants</span><strong>${booking.participants} guest${booking.participants === 1 ? '' : 's'}</strong></div>
            <div class="result-box"><span>Estimated Total</span><strong>${escapeHtml(fmtMoney(booking.totalAmount))}</strong></div>
            <div class="result-box"><span>Booking Status</span><strong>${escapeHtml(booking.bookingStatus)}</strong></div>
            <div class="result-box"><span>Payment Status</span><strong>${escapeHtml(booking.paymentStatus)}</strong></div>
        `;

        renderAll();
        showToast('Reservation Created', `Reference ${booking.id} saved and schedule seats updated.`);
    }

    /* ----------------------------------------------------------------------
       My Bookings Private Lookup
       ---------------------------------------------------------------------- */
    function handleLookupSubmit(e) {
        e.preventDefault();
        dom.lookupFeedback.hidden = true;
        dom.lookupResult.hidden = true;

        const res = engine.lookupBooking(dom.lookupRefInput.value, dom.lookupEmailInput.value);
        if (!res.ok) {
            dom.lookupFeedback.textContent = res.error;
            dom.lookupFeedback.hidden = false;
            return;
        }

        const b = res.booking;
        const s = res.schedule;
        const pkgName = s && s.package ? s.package.name : 'Tour Package Unavailable';
        const dates = s ? `${fmtDate(s.departureDate)} → ${fmtDate(s.returnDate)}` : '—';
        const guide = s && s.guide ? s.guide.fullName : 'Assigned locally';

        dom.lookupResult.innerHTML = `
            <div class="badge-row">
                <span class="chip">${escapeHtml(b.id)}</span>
                <span class="seats-badge ${b.bookingStatus === 'Cancelled' ? 'is-full' : (b.bookingStatus === 'Pending' ? 'is-ongoing' : '')}">${escapeHtml(b.bookingStatus)}</span>
                <span class="demo-pill">Payment: ${escapeHtml(b.paymentStatus)}</span>
            </div>
            <h3 class="lookup-result-title">${escapeHtml(pkgName)}</h3>
            <p class="detail-prose">Reserved for <strong>${escapeHtml(b.customerName)}</strong> &middot; Booked on ${escapeHtml(fmtDate(b.bookingDate))}</p>
            <div class="lookup-result-grid">
                <div class="result-box"><span>Dates</span><strong>${escapeHtml(dates)}</strong></div>
                <div class="result-box"><span>Participants</span><strong>${b.participants} guest${b.participants === 1 ? '' : 's'}</strong></div>
                <div class="result-box"><span>Guide</span><strong>${escapeHtml(guide)}</strong></div>
                <div class="result-box"><span>Total / Balance</span><strong>${escapeHtml(fmtMoney(b.totalAmount))} / ${escapeHtml(fmtMoney(b.outstandingBalance))}</strong></div>
            </div>
        `;
        dom.lookupResult.hidden = false;
    }

    /* ----------------------------------------------------------------------
       Event Wiring
       ---------------------------------------------------------------------- */
    function bindEvents() {
        dom.themeToggleBtn.addEventListener('click', () => {
            const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
            document.documentElement.setAttribute('data-theme', next);
            try { localStorage.setItem('g5-tourist-theme', next); } catch (err) {}
        });

        dom.mobileMenuBtn.addEventListener('click', () => {
            const open = dom.mainNav.classList.toggle('open');
            dom.mobileMenuBtn.setAttribute('aria-expanded', String(open));
        });

        dom.mainNav.addEventListener('click', (e) => {
            if (e.target.tagName === 'A') {
                dom.mainNav.classList.remove('open');
                dom.mobileMenuBtn.setAttribute('aria-expanded', 'false');
            }
        });

        dom.headerBookBtn.addEventListener('click', () => openReservationModal(''));

        dom.heroSearchForm.addEventListener('submit', (e) => {
            e.preventDefault();
            state.searchQuery = dom.heroSearchInput.value;
            renderDestinations();
            renderPackages();
            renderSchedules();
            document.getElementById('destinations').scrollIntoView({ behavior: 'smooth' });
        });

        dom.destRegionSelect.addEventListener('change', (e) => {
            state.regionFilter = e.target.value;
            renderDestinations();
        });

        dom.clearSearchBtn.addEventListener('click', () => {
            state.searchQuery = '';
            state.regionFilter = 'all';
            dom.heroSearchInput.value = '';
            renderDestinations();
            renderPackages();
            renderSchedules();
        });

        dom.destinationsGrid.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-explore-dest]');
            if (!btn) return;
            state.searchQuery = btn.getAttribute('data-explore-dest');
            dom.heroSearchInput.value = state.searchQuery;
            renderDestinations();
            renderPackages();
            renderSchedules();
            document.getElementById('upcoming').scrollIntoView({ behavior: 'smooth' });
        });

        dom.packagesGrid.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-view-pkg]');
            if (btn) openPackageDetails(btn.getAttribute('data-view-pkg'));
        });

        dom.schedulesList.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-reserve-schedule]');
            if (btn && !btn.disabled) openReservationModal(btn.getAttribute('data-reserve-schedule'));
        });

        dom.pkgDetailsDepartures.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-modal-reserve]');
            if (!btn || btn.disabled) return;
            closeModal('pkgDetailsModal');
            openReservationModal(btn.getAttribute('data-modal-reserve'));
        });

        dom.resScheduleSelect.addEventListener('change', () => {
            clearFormErrors();
            updateReservationSummary();
        });
        dom.resParticipantsInput.addEventListener('input', updateReservationSummary);
        dom.reserveForm.addEventListener('submit', handleReservationSubmit);
        dom.lookupForm.addEventListener('submit', handleLookupSubmit);

        dom.confViewLookupBtn.addEventListener('click', () => {
            closeModal('reservationModal');
            dom.lookupRefInput.value = state.lastBookingRef;
            dom.lookupEmailInput.value = state.lastBookingEmail;
            dom.lookupForm.dispatchEvent(new Event('submit', { cancelable: true }));
            document.getElementById('my-bookings').scrollIntoView({ behavior: 'smooth' });
        });

        document.querySelectorAll('[data-close-modal]').forEach((btn) => {
            btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
        });

        [dom.pkgModal, dom.reserveModal].forEach((m) => {
            m.addEventListener('click', (e) => {
                if (e.target === m) closeModal(m.id);
            });
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && state.activeModalId) closeModal(state.activeModalId);
        });

        /* Cross-tab sync when Admin Dashboard modifies shared localStorage */
        window.addEventListener('storage', (e) => {
            if (e.key && e.key.startsWith('g5-')) {
                renderAll();
            }
        });
    }

    function init() {
        store.ensureSeeded();
        renderAll();
        bindEvents();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
