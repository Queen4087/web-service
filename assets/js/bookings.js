/* ==========================================================================
   GROUP 5 TOUR MANAGEMENT — BOOKINGS MANAGEMENT MODULE (MILESTONE 6)
   Frontend-only CRUD & payment tracker persisted in localStorage (g5-bookings-v1).
   References schedules by `scheduleId` ONLY — zero duplicated objects.
   Strictly drives TourSchedulesModule.bookedParticipants (no double counting).
   ========================================================================== */

(function () {
    'use strict';

    const data = window.TOUR_DATA;
    if (!data) return;

    const STORAGE_KEYS = {
        records: 'g5-bookings-v1',
        viewMode: 'g5-bookings-view'
    };

    const VALID_BOOKING_STATUS = ['Pending', 'Confirmed', 'Completed', 'Cancelled'];
    const VALID_PAYMENT_STATUS = ['Unpaid', 'Partially Paid', 'Paid', 'Refunded'];
    /* Cancelled bookings NEVER consume tour schedule capacity */
    const CAPACITY_CONSUMING_STATUSES = ['Pending', 'Confirmed', 'Completed'];

    const state = {
        records: [],
        searchQuery: '',
        bookingStatusFilter: 'all',
        paymentStatusFilter: 'all',
        scheduleFilter: 'all',
        dateFilter: '',
        viewMode: 'table',
        editingId: null,
        cancellingId: null,
        deletingId: null,
        viewingId: null,
        activeModalId: null,
        lastFocusedEl: null,
        onDataChange: null,
        showToast: null,
        navigateToDashboard: null
    };

    const dom = {
        root: document.getElementById('bookingsView'),
        formModal: document.getElementById('bookingFormModal'),
        form: document.getElementById('bookingForm'),
        formEyebrow: document.getElementById('bkFormEyebrow'),
        formTitle: document.getElementById('bkFormModalTitle'),
        saveBtn: document.getElementById('bkSaveBtn'),
        idInput: document.getElementById('bkIdInput'),
        customerInput: document.getElementById('bkCustomerInput'),
        emailInput: document.getElementById('bkEmailInput'),
        phoneInput: document.getElementById('bkPhoneInput'),
        scheduleSelect: document.getElementById('bkScheduleSelect'),
        schedulePreview: document.getElementById('bkSchedulePreview'),
        previewPackage: document.getElementById('bkPreviewPackage'),
        previewDestinations: document.getElementById('bkPreviewDestinations'),
        previewDates: document.getElementById('bkPreviewDates'),
        previewGuide: document.getElementById('bkPreviewGuide'),
        previewUnitPrice: document.getElementById('bkPreviewUnitPrice'),
        previewAvailable: document.getElementById('bkPreviewAvailable'),
        participantsInput: document.getElementById('bkParticipantsInput'),
        dateInput: document.getElementById('bkDateInput'),
        statusSelect: document.getElementById('bkStatusSelect'),
        paymentStatusSelect: document.getElementById('bkPaymentStatusSelect'),
        amountPaidInput: document.getElementById('bkAmountPaidInput'),
        summaryTotal: document.getElementById('bkSummaryTotal'),
        summaryBalance: document.getElementById('bkSummaryBalance'),
        notesInput: document.getElementById('bkNotesInput'),
        detailModal: document.getElementById('bookingDetailModal'),
        detailRef: document.getElementById('bkDetailRef'),
        detailStatus: document.getElementById('bkDetailStatus'),
        detailPaymentStatus: document.getElementById('bkDetailPaymentStatus'),
        detailCustomer: document.getElementById('bkDetailCustomer'),
        detailContact: document.getElementById('bkDetailContact'),
        detailParticipants: document.getElementById('bkDetailParticipants'),
        detailTotal: document.getElementById('bkDetailTotal'),
        detailPaid: document.getElementById('bkDetailPaid'),
        detailBalance: document.getElementById('bkDetailBalance'),
        detailScheduleCard: document.getElementById('bkDetailScheduleCard'),
        detailNotes: document.getElementById('bkDetailNotes'),
        detailDate: document.getElementById('bkDetailDate'),
        detailUnitPrice: document.getElementById('bkDetailUnitPrice'),
        detailCancelBtn: document.getElementById('bkDetailCancelBookingBtn'),
        detailEditBtn: document.getElementById('bkDetailEditBtn'),
        cancelModal: document.getElementById('bookingCancelModal'),
        cancelTargetRef: document.getElementById('bkCancelTargetRef'),
        cancelTargetName: document.getElementById('bkCancelTargetName'),
        cancelSeatNote: document.getElementById('bkCancelSeatNote'),
        confirmCancelBtn: document.getElementById('bkConfirmCancelBtn'),
        deleteModal: document.getElementById('bookingDeleteModal'),
        deleteTargetRef: document.getElementById('bkDeleteTargetRef'),
        deleteTargetName: document.getElementById('bkDeleteTargetName'),
        confirmDeleteBtn: document.getElementById('bkConfirmDeleteBtn')
    };

    /* ----------------------------------------------------------------------
       Utilities
       ---------------------------------------------------------------------- */
    function escapeHtml(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function iconSvg(name) {
        const path = data.icons[name] || '';
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
    }

    function notify(title, message) {
        if (typeof state.showToast === 'function') state.showToast(title, message);
    }

    function formatCurrency(amount) {
        return `$${Math.round(Number(amount) || 0).toLocaleString('en-US')}`;
    }

    function todayIso() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function formatDisplayDate(iso) {
        if (!iso) return '—';
        const parts = String(iso).split('-').map(Number);
        if (parts.length !== 3 || parts.some(Number.isNaN)) return iso;
        const dt = new Date(parts[0], parts[1] - 1, parts[2]);
        return new Intl.DateTimeFormat('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric'
        }).format(dt);
    }

    function generateBookingId() {
        const year = new Date().getFullYear();
        const maxNum = state.records.reduce((max, rec) => {
            const match = String(rec.id || '').match(/(\d+)$/);
            return match ? Math.max(max, Number(match[1])) : max;
        }, 1000);
        return `BK-${year}-${maxNum + 1}`;
    }

    function consumesCapacity(status) {
        return CAPACITY_CONSUMING_STATUSES.includes(status);
    }

    function bookingStatusClass(status) {
        if (status === 'Confirmed') return 'status-confirmed';
        if (status === 'Pending') return 'status-pending';
        if (status === 'Completed') return 'sched-upcoming';
        return 'status-cancelled';
    }

    function paymentStatusClass(status) {
        if (status === 'Paid') return 'status-confirmed';
        if (status === 'Partially Paid') return 'status-pending';
        if (status === 'Refunded') return 'status-inactive';
        return 'status-cancelled';
    }

    /* ----------------------------------------------------------------------
       Live Foreign-Key Resolvers (ZERO Duplicated Records)
       ---------------------------------------------------------------------- */
    function getSchedules() {
        if (window.TourSchedulesModule && typeof window.TourSchedulesModule.getRecords === 'function') {
            return window.TourSchedulesModule.getRecords();
        }
        return [];
    }

    function resolveScheduleContext(scheduleId) {
        const schedule =
            window.TourSchedulesModule && typeof window.TourSchedulesModule.getById === 'function'
                ? window.TourSchedulesModule.getById(scheduleId)
                : null;

        if (!schedule) {
            return {
                schedule: null,
                pkg: { id: '', name: 'Removed Schedule', price: 0, destinationIds: [], isDeleted: true },
                destinations: [],
                guide: { id: '', fullName: 'Unknown', isDeleted: true },
                isDeleted: true
            };
        }

        const pkg =
            window.TourPackagesModule && typeof window.TourPackagesModule.getById === 'function'
                ? window.TourPackagesModule.getById(schedule.packageId)
                : null;

        const dests =
            pkg && Array.isArray(pkg.destinationIds)
                ? pkg.destinationIds.map((id) => {
                    const match =
                        window.DestinationsModule && typeof window.DestinationsModule.getById === 'function'
                            ? window.DestinationsModule.getById(id)
                            : null;
                    return match
                        ? { id: match.id, name: match.name, isDeleted: false }
                        : { id, name: 'Removed Destination', isDeleted: true };
                })
                : [];

        const guide =
            window.TourGuidesModule && typeof window.TourGuidesModule.getById === 'function'
                ? window.TourGuidesModule.getById(schedule.guideId)
                : null;

        return {
            schedule,
            pkg: pkg
                ? { ...pkg, isDeleted: false }
                : { id: schedule.packageId, name: 'Removed Package', price: 0, destinationIds: [], isDeleted: true },
            destinations: dests,
            guide: guide
                ? { ...guide, isDeleted: false }
                : { id: schedule.guideId, fullName: 'Removed Guide', isDeleted: true },
            isDeleted: false
        };
    }

    function renderDestinationChips(destList) {
        if (!destList.length) {
            return '<span class="dest-ref-chip dest-ref-deleted">No destination</span>';
        }
        return destList
            .map((d) =>
                d.isDeleted
                    ? `<span class="dest-ref-chip dest-ref-deleted">${escapeHtml(d.name)}</span>`
                    : `<span class="dest-ref-chip">${escapeHtml(d.name)}</span>`
            )
            .join('');
    }

    /* ----------------------------------------------------------------------
       Capacity Calculation & Strict Synchronization
       ---------------------------------------------------------------------- */
    function computeCountsBySchedule(excludeBookingId) {
        const counts = {};
        state.records.forEach((b) => {
            if (b.id === excludeBookingId) return;
            if (!consumesCapacity(b.bookingStatus)) return;
            counts[b.scheduleId] = (counts[b.scheduleId] || 0) + (Number(b.participants) || 0);
        });
        return counts;
    }

    function availableForBooking(scheduleId, excludeBookingId) {
        const schedule =
            window.TourSchedulesModule && typeof window.TourSchedulesModule.getById === 'function'
                ? window.TourSchedulesModule.getById(scheduleId)
                : null;
        if (!schedule) return 0;
        const otherCounts = computeCountsBySchedule(excludeBookingId);
        const alreadyBooked = otherCounts[scheduleId] || 0;
        return Math.max(0, (Number(schedule.maxParticipants) || 0) - alreadyBooked);
    }

    function syncScheduleCapacities() {
        if (window.TourSchedulesModule && typeof window.TourSchedulesModule.syncBookedCounts === 'function') {
            window.TourSchedulesModule.syncBookedCounts(computeCountsBySchedule(null));
        }
    }

    /* Blocking reference check called by TourSchedulesModule before deleting a schedule */
    function getBlockingBookingsForSchedule(scheduleId) {
        return state.records.filter(
            (b) =>
                b.scheduleId === scheduleId &&
                (b.bookingStatus === 'Pending' || b.bookingStatus === 'Confirmed')
        );
    }

    /* ----------------------------------------------------------------------
       Payment Calculation Helper
       ---------------------------------------------------------------------- */
    function computeBalance(totalAmount, amountPaid, bookingStatus, paymentStatus) {
        if (bookingStatus === 'Cancelled' || paymentStatus === 'Refunded') {
            return 0;
        }
        return Math.max(0, Math.round(totalAmount - amountPaid));
    }

    /* ----------------------------------------------------------------------
       localStorage Persistence
       ---------------------------------------------------------------------- */
    function isValidBookingRecord(item) {
        return (
            item &&
            typeof item === 'object' &&
            typeof item.id === 'string' &&
            typeof item.customerName === 'string' &&
            typeof item.scheduleId === 'string'
        );
    }

    function normalizeRecord(item) {
        const participants = Math.max(1, Number(item.participants) || 1);
        const unitPrice = Math.max(0, Math.round(Number(item.unitPrice) || 0));
        const totalAmount = Math.max(0, Math.round(unitPrice * participants));
        const bookingStatus = VALID_BOOKING_STATUS.includes(item.bookingStatus) ? item.bookingStatus : 'Pending';
        const paymentStatus = VALID_PAYMENT_STATUS.includes(item.paymentStatus) ? item.paymentStatus : 'Unpaid';
        const amountPaid = Math.max(0, Math.min(totalAmount, Math.round(Number(item.amountPaid) || 0)));
        const outstandingBalance = computeBalance(totalAmount, amountPaid, bookingStatus, paymentStatus);

        return {
            id: String(item.id).trim(),
            customerName: String(item.customerName).trim(),
            email: String(item.email || '').trim(),
            phone: String(item.phone || '').trim(),
            scheduleId: String(item.scheduleId).trim(),
            participants,
            bookingDate: typeof item.bookingDate === 'string' && item.bookingDate ? item.bookingDate : todayIso(),
            unitPrice,
            totalAmount,
            amountPaid,
            outstandingBalance,
            bookingStatus,
            paymentStatus,
            notes: String(item.notes || '').trim()
        };
    }

    function cloneSeedRecords() {
        return (data.bookingRecords || []).map((b) => normalizeRecord(b));
    }

    function loadRecords() {
        try {
            const raw = localStorage.getItem(STORAGE_KEYS.records);
            if (raw !== null) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && parsed.every(isValidBookingRecord)) {
                    state.records = parsed.map(normalizeRecord);
                    return;
                }
            }
        } catch (err) {
            /* Fall back safely to seed data */
        }
        state.records = cloneSeedRecords();
        saveRecords();
    }

    function saveRecords() {
        try {
            localStorage.setItem(STORAGE_KEYS.records, JSON.stringify(state.records));
        } catch (err) {
            notify('Storage Limit Reached', 'Could not persist bookings to localStorage.');
        }
        syncScheduleCapacities();
        if (typeof state.onDataChange === 'function') {
            state.onDataChange(getStats());
        }
    }

    function loadViewMode() {
        try {
            const saved = localStorage.getItem(STORAGE_KEYS.viewMode);
            if (saved === 'table' || saved === 'cards') state.viewMode = saved;
        } catch (err) {
            /* Ignore */
        }
    }

    function saveViewMode(mode) {
        state.viewMode = mode === 'cards' ? 'cards' : 'table';
        try {
            localStorage.setItem(STORAGE_KEYS.viewMode, state.viewMode);
        } catch (err) {
            /* Ignore */
        }
    }

    function resetDemoData() {
        state.records = cloneSeedRecords();
        state.searchQuery = '';
        state.bookingStatusFilter = 'all';
        state.paymentStatusFilter = 'all';
        state.scheduleFilter = 'all';
        state.dateFilter = '';
        saveRecords();
        render();
        notify('Demo Bookings Restored', 'The 9 initial bookings were restored and schedule seats re-synchronized.');
    }

    /* ----------------------------------------------------------------------
       Derived Statistics & Filtering
       ---------------------------------------------------------------------- */
    function getStats() {
        const total = state.records.length;
        const confirmed = state.records.filter((b) => b.bookingStatus === 'Confirmed').length;
        const pending = state.records.filter((b) => b.bookingStatus === 'Pending').length;
        const completed = state.records.filter((b) => b.bookingStatus === 'Completed').length;
        const cancelled = state.records.filter((b) => b.bookingStatus === 'Cancelled').length;

        const activeRevenue = state.records
            .filter((b) => b.bookingStatus !== 'Cancelled')
            .reduce((sum, b) => sum + b.totalAmount, 0);

        const collected = state.records
            .filter((b) => b.bookingStatus !== 'Cancelled' && b.paymentStatus !== 'Refunded')
            .reduce((sum, b) => sum + b.amountPaid, 0);

        const outstanding = state.records
            .filter((b) => b.bookingStatus !== 'Cancelled' && b.paymentStatus !== 'Refunded')
            .reduce((sum, b) => sum + b.outstandingBalance, 0);

        return { total, confirmed, pending, completed, cancelled, activeRevenue, collected, outstanding };
    }

    function getDashboardRecentRows(limit) {
        return [...state.records]
            .sort((a, b) => b.bookingDate.localeCompare(a.bookingDate) || b.id.localeCompare(a.id))
            .slice(0, limit || 8)
            .map((b) => {
                const ctx = resolveScheduleContext(b.scheduleId);
                return {
                    ref: b.id,
                    customer: b.customerName,
                    origin: b.email,
                    package: ctx.pkg.name,
                    date: formatDisplayDate(b.bookingDate),
                    participants: b.participants,
                    status: b.bookingStatus
                };
            });
    }

    function getFilteredRecords() {
        const query = state.searchQuery.trim().toLowerCase();
        return [...state.records]
            .filter((b) => {
                if (state.bookingStatusFilter !== 'all' && b.bookingStatus !== state.bookingStatusFilter) return false;
                if (state.paymentStatusFilter !== 'all' && b.paymentStatus !== state.paymentStatusFilter) return false;
                if (state.scheduleFilter !== 'all' && b.scheduleId !== state.scheduleFilter) return false;
                if (state.dateFilter && b.bookingDate !== state.dateFilter) return false;
                if (!query) return true;
                return (
                    b.id.toLowerCase().includes(query) ||
                    b.customerName.toLowerCase().includes(query) ||
                    b.email.toLowerCase().includes(query) ||
                    b.phone.toLowerCase().includes(query)
                );
            })
            .sort((a, b) => b.bookingDate.localeCompare(a.bookingDate) || b.id.localeCompare(a.id));
    }

    function hasActiveFilters() {
        return (
            state.searchQuery.trim().length > 0 ||
            state.bookingStatusFilter !== 'all' ||
            state.paymentStatusFilter !== 'all' ||
            state.scheduleFilter !== 'all' ||
            state.dateFilter.length > 0
        );
    }

    /* ----------------------------------------------------------------------
       Page Shell & Views
       ---------------------------------------------------------------------- */
    function buildPageShell() {
        if (!dom.root) return;

        dom.root.innerHTML = `
            <header class="page-header-card">
                <div class="page-header-copy">
                    <nav class="inline-breadcrumb" aria-label="Bookings Breadcrumb">
                        <button type="button" class="crumb-link" data-bk-home>Dashboard</button>
                        <span class="breadcrumb-sep" aria-hidden="true">/</span>
                        <span class="breadcrumb-current" aria-current="page">Bookings</span>
                    </nav>
                    <div class="page-title-row">
                        <h1 class="welcome-title page-title">Bookings</h1>
                        <span class="count-pill" id="bkHeaderCount">0 bookings</span>
                    </div>
                    <p class="welcome-subtitle">
                        Create and manage reservations, track prototype payment balances, and synchronize live seat capacity with Tour Schedules.
                    </p>
                </div>

                <div class="page-header-actions">
                    <button type="button" class="btn btn-secondary btn-sm" id="bkResetDemoBtn" title="Restore the 9 default bookings">
                        ${iconSvg('rotateCcw')}
                        <span>Reset Demo</span>
                    </button>
                    <button type="button" class="btn btn-primary" id="bkAddBtn">
                        ${iconSvg('plus')}
                        <span>Create Booking</span>
                    </button>
                </div>
            </header>

            <section class="stats-grid" id="bkStatsGrid" aria-label="Booking Summary Statistics"></section>

            <div class="prototype-strip" role="note">
                <span class="prototype-strip-dot" aria-hidden="true"></span>
                <p>
                    <strong>Local Prototype Mode:</strong> Bookings persist in <code>g5-bookings-v1</code> and reference <code>scheduleId</code> only.
                    Payment figures are tracked for prototype demonstration — no real payment gateway is connected.
                </p>
            </div>

            <section class="card dest-manager-card" aria-label="Bookings Directory">
                <div class="guide-toolbar">
                    <label class="dest-search-field" for="bkSearchInput">
                        ${iconSvg('search')}
                        <input
                            type="search"
                            id="bkSearchInput"
                            placeholder="Search by ref, tourist name, email, or phone..."
                            autocomplete="off"
                            aria-label="Search bookings"
                        >
                        <button type="button" class="search-clear" id="bkSearchClearBtn" aria-label="Clear booking search" hidden>
                            ${iconSvg('x')}
                        </button>
                    </label>

                    <div class="view-toggle" role="group" aria-label="Display layout">
                        <button type="button" class="view-toggle-btn" data-bk-view-mode="table" aria-pressed="true" aria-label="Table view">
                            ${iconSvg('list')}
                            <span>Table</span>
                        </button>
                        <button type="button" class="view-toggle-btn" data-bk-view-mode="cards" aria-pressed="false" aria-label="Card view">
                            ${iconSvg('grid')}
                            <span>Cards</span>
                        </button>
                    </div>
                </div>

                <div class="guide-filter-bar">
                    <select id="bkStatusFilter" class="filter-select" aria-label="Filter by booking status">
                        <option value="all">All Booking Status</option>
                        <option value="Confirmed">Confirmed</option>
                        <option value="Pending">Pending</option>
                        <option value="Completed">Completed</option>
                        <option value="Cancelled">Cancelled</option>
                    </select>

                    <select id="bkPaymentFilter" class="filter-select" aria-label="Filter by payment status">
                        <option value="all">All Payment Status</option>
                        <option value="Paid">Paid</option>
                        <option value="Partially Paid">Partially Paid</option>
                        <option value="Unpaid">Unpaid</option>
                        <option value="Refunded">Refunded</option>
                    </select>

                    <select id="bkScheduleFilter" class="filter-select" aria-label="Filter by tour schedule">
                        <option value="all">All Schedules</option>
                    </select>

                    <input
                        type="date"
                        id="bkDateFilter"
                        class="filter-select sched-date-filter"
                        aria-label="Filter by booking date"
                        title="Filter by exact booking date"
                    >

                    <button type="button" class="btn btn-ghost btn-sm" id="bkClearFiltersBtn" hidden>
                        Clear Filters
                    </button>
                </div>

                <div class="dest-results-meta">
                    <span id="bkResultsText">Showing 0 bookings</span>
                    <span class="demo-tag">Prototype payment tracker</span>
                </div>

                <div id="bkListingContainer"></div>
            </section>
        `;

        bindPageEvents();
    }

    function renderStatsCards() {
        const stats = getStats();
        const statsGrid = document.getElementById('bkStatsGrid');
        const headerCount = document.getElementById('bkHeaderCount');

        if (headerCount) {
            headerCount.textContent = `${stats.total} booking${stats.total === 1 ? '' : 's'}`;
        }
        if (!statsGrid) return;

        const cards = [
            {
                label: 'Total Bookings',
                value: stats.total,
                note: `${stats.confirmed} conf · ${stats.pending} pend · ${stats.cancelled} canc`,
                icon: 'bookings',
                accent: 'primary'
            },
            {
                label: 'Booking Revenue',
                value: formatCurrency(stats.activeRevenue),
                note: `${formatCurrency(stats.collected)} collected (demo)`,
                icon: 'wallet',
                accent: 'gold'
            },
            {
                label: 'Outstanding Payments',
                value: formatCurrency(stats.outstanding),
                note: stats.outstanding === 0 ? 'All active balances settled' : 'Pending collection (demo)',
                icon: 'creditCard',
                accent: 'primary'
            },
            {
                label: 'Completed Trips',
                value: stats.completed,
                note: 'Finished reservations',
                icon: 'checkCircle',
                accent: 'gold'
            }
        ];

        statsGrid.innerHTML = cards
            .map(
                (c) => `
                    <article class="stat-card${c.accent === 'gold' ? ' accent-gold' : ''}">
                        <div class="stat-top">
                            <span class="stat-label">${escapeHtml(c.label)}</span>
                            <span class="stat-icon">${iconSvg(c.icon)}</span>
                        </div>
                        <div class="stat-value">${escapeHtml(c.value)}</div>
                        <div class="stat-footer">
                            <span class="stat-comparison">${escapeHtml(c.note)}</span>
                        </div>
                    </article>
                `
            )
            .join('');
    }

    function syncFilterControls() {
        const searchInput = document.getElementById('bkSearchInput');
        const searchClear = document.getElementById('bkSearchClearBtn');
        const statusSelect = document.getElementById('bkStatusFilter');
        const paymentSelect = document.getElementById('bkPaymentFilter');
        const scheduleSelect = document.getElementById('bkScheduleFilter');
        const dateInput = document.getElementById('bkDateFilter');
        const clearBtn = document.getElementById('bkClearFiltersBtn');

        if (searchInput && searchInput.value !== state.searchQuery) searchInput.value = state.searchQuery;
        if (searchClear) searchClear.hidden = state.searchQuery.trim().length === 0;
        if (statusSelect) statusSelect.value = state.bookingStatusFilter;
        if (paymentSelect) paymentSelect.value = state.paymentStatusFilter;
        if (dateInput && dateInput.value !== state.dateFilter) dateInput.value = state.dateFilter;

        if (scheduleSelect) {
            const schedules = getSchedules();
            if (state.scheduleFilter !== 'all' && !schedules.some((s) => s.id === state.scheduleFilter)) {
                state.scheduleFilter = 'all';
            }
            scheduleSelect.innerHTML =
                '<option value="all">All Schedules</option>' +
                schedules
                    .map((s) => {
                        const ctx = resolveScheduleContext(s.id);
                        return `<option value="${escapeHtml(s.id)}"${state.scheduleFilter === s.id ? ' selected' : ''}>${escapeHtml(s.id)} — ${escapeHtml(ctx.pkg.name)}</option>`;
                    })
                    .join('');
        }

        if (clearBtn) clearBtn.hidden = !hasActiveFilters();

        dom.root.querySelectorAll('[data-bk-view-mode]').forEach((btn) => {
            const active = btn.getAttribute('data-bk-view-mode') === state.viewMode;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
        });
    }

    function renderEmptyState() {
        if (hasActiveFilters()) {
            return `
                <div class="empty-state dest-empty">
                    <div class="empty-icon">${iconSvg('search')}</div>
                    <h3>No matching bookings found</h3>
                    <p>Try broadening your search query or clearing active status/schedule filters.</p>
                    <button type="button" class="btn btn-secondary btn-sm" data-bk-empty-clear>Clear All Filters</button>
                </div>
            `;
        }
        return `
            <div class="empty-state dest-empty">
                <div class="empty-icon">${iconSvg('bookings')}</div>
                <h3>No bookings recorded yet</h3>
                <p>Create a booking for an active schedule or restore the 9 demo reservations.</p>
                <div class="empty-actions">
                    <button type="button" class="btn btn-primary btn-sm" data-bk-empty-add>Create Booking</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-bk-empty-reset>Restore Demo Data</button>
                </div>
            </div>
        `;
    }

    function renderTableView(records) {
        if (!records.length) return renderEmptyState();

        return `
            <div class="table-wrap">
                <table class="data-table bookings-mgmt-table">
                    <thead>
                        <tr>
                            <th scope="col">Reference</th>
                            <th scope="col">Tourist</th>
                            <th scope="col">Schedule &amp; Tour</th>
                            <th scope="col" class="col-center">Pax</th>
                            <th scope="col">Total / Balance</th>
                            <th scope="col">Status</th>
                            <th scope="col">Payment</th>
                            <th scope="col" class="col-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${records
                            .map((b) => {
                                const ctx = resolveScheduleContext(b.scheduleId);
                                const canCancel = b.bookingStatus !== 'Cancelled' && b.bookingStatus !== 'Completed';
                                return `
                                    <tr data-bk-id="${escapeHtml(b.id)}">
                                        <td>
                                            <div class="customer-cell">
                                                <span class="ref-code">${escapeHtml(b.id)}</span>
                                                <span class="customer-origin">${escapeHtml(formatDisplayDate(b.bookingDate))}</span>
                                            </div>
                                        </td>
                                        <td>
                                            <div class="customer-cell">
                                                <span class="customer-name">${escapeHtml(b.customerName)}</span>
                                                <span class="customer-origin">${escapeHtml(b.email)}</span>
                                            </div>
                                        </td>
                                        <td>
                                            <div class="customer-cell">
                                                <span class="package-name">${escapeHtml(ctx.pkg.name)}</span>
                                                <span class="customer-origin">${escapeHtml(b.scheduleId)}</span>
                                            </div>
                                        </td>
                                        <td class="col-center"><span class="participant-chip">${b.participants}</span></td>
                                        <td>
                                            <div class="customer-cell">
                                                <span class="customer-name">${escapeHtml(formatCurrency(b.totalAmount))}</span>
                                                <span class="customer-origin">${b.outstandingBalance > 0 ? `Due ${escapeHtml(formatCurrency(b.outstandingBalance))}` : 'Settled'}</span>
                                            </div>
                                        </td>
                                        <td><span class="status-badge ${bookingStatusClass(b.bookingStatus)}">${escapeHtml(b.bookingStatus)}</span></td>
                                        <td><span class="status-badge ${paymentStatusClass(b.paymentStatus)}">${escapeHtml(b.paymentStatus)}</span></td>
                                        <td class="col-right">
                                            <div class="table-actions">
                                                <button type="button" class="table-action-btn" data-bk-action="view" data-id="${escapeHtml(b.id)}" title="View Details" aria-label="View booking ${escapeHtml(b.id)}">
                                                    ${iconSvg('eye')}
                                                </button>
                                                <button type="button" class="table-action-btn" data-bk-action="edit" data-id="${escapeHtml(b.id)}" title="Edit" aria-label="Edit booking ${escapeHtml(b.id)}">
                                                    ${iconSvg('edit')}
                                                </button>
                                                ${canCancel ? `
                                                <button type="button" class="table-action-btn table-action-warn" data-bk-action="cancel" data-id="${escapeHtml(b.id)}" title="Cancel Booking" aria-label="Cancel booking ${escapeHtml(b.id)}">
                                                    ${iconSvg('ban')}
                                                </button>` : ''}
                                                <button type="button" class="table-action-btn table-action-danger" data-bk-action="delete" data-id="${escapeHtml(b.id)}" title="Delete" aria-label="Delete booking ${escapeHtml(b.id)}">
                                                    ${iconSvg('trash')}
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                `;
                            })
                            .join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    function renderCardsView(records) {
        if (!records.length) return renderEmptyState();

        return `
            <div class="bk-cards-grid">
                ${records
                    .map((b) => {
                        const ctx = resolveScheduleContext(b.scheduleId);
                        const canCancel = b.bookingStatus !== 'Cancelled' && b.bookingStatus !== 'Completed';
                        return `
                            <article class="card bk-card" data-bk-id="${escapeHtml(b.id)}">
                                <div class="bk-card-head">
                                    <div>
                                        <span class="ref-code">${escapeHtml(b.id)}</span>
                                        <h3 class="sched-card-title">${escapeHtml(b.customerName)}</h3>
                                        <span class="customer-origin">${escapeHtml(b.email)} &middot; ${escapeHtml(b.phone)}</span>
                                    </div>
                                    <div class="bk-badges-stack">
                                        <span class="status-badge ${bookingStatusClass(b.bookingStatus)}">${escapeHtml(b.bookingStatus)}</span>
                                        <span class="status-badge ${paymentStatusClass(b.paymentStatus)}">${escapeHtml(b.paymentStatus)}</span>
                                    </div>
                                </div>

                                <div class="bk-trip-meta">
                                    <strong>${escapeHtml(ctx.pkg.name)}</strong>
                                    <span class="customer-origin">${escapeHtml(b.scheduleId)} &middot; ${ctx.schedule ? escapeHtml(formatDisplayDate(ctx.schedule.departureDate)) : 'N/A'}</span>
                                </div>

                                <div class="pkg-meta-grid">
                                    <div class="pkg-meta-item">
                                        <span class="pkg-meta-label">Participants</span>
                                        <strong>${b.participants} guest${b.participants === 1 ? '' : 's'}</strong>
                                    </div>
                                    <div class="pkg-meta-item">
                                        <span class="pkg-meta-label">Total</span>
                                        <strong class="pkg-price">${escapeHtml(formatCurrency(b.totalAmount))}</strong>
                                    </div>
                                    <div class="pkg-meta-item">
                                        <span class="pkg-meta-label">Balance Due</span>
                                        <strong>${escapeHtml(formatCurrency(b.outstandingBalance))}</strong>
                                    </div>
                                </div>

                                <div class="bk-actions-row">
                                    <button type="button" class="action-chip" data-bk-action="view" data-id="${escapeHtml(b.id)}">
                                        ${iconSvg('eye')}<span>View</span>
                                    </button>
                                    <button type="button" class="action-chip" data-bk-action="edit" data-id="${escapeHtml(b.id)}">
                                        ${iconSvg('edit')}<span>Edit</span>
                                    </button>
                                    ${canCancel ? `
                                    <button type="button" class="action-chip action-chip-warn" data-bk-action="cancel" data-id="${escapeHtml(b.id)}">
                                        ${iconSvg('ban')}<span>Cancel</span>
                                    </button>` : ''}
                                    <button type="button" class="action-chip action-chip-danger" data-bk-action="delete" data-id="${escapeHtml(b.id)}">
                                        ${iconSvg('trash')}<span>Delete</span>
                                    </button>
                                </div>
                            </article>
                        `;
                    })
                    .join('')}
            </div>
        `;
    }

    function renderListing() {
        const container = document.getElementById('bkListingContainer');
        const resultsText = document.getElementById('bkResultsText');
        if (!container) return;

        const filtered = getFilteredRecords();
        if (resultsText) {
            const total = state.records.length;
            resultsText.textContent = hasActiveFilters()
                ? `Showing ${filtered.length} of ${total} booking${total === 1 ? '' : 's'}`
                : `Showing all ${total} booking${total === 1 ? '' : 's'}`;
        }

        container.innerHTML =
            state.viewMode === 'cards' ? renderCardsView(filtered) : renderTableView(filtered);
    }

    function render() {
        if (!dom.root) return;
        if (!dom.root.querySelector('#bkListingContainer')) buildPageShell();
        renderStatsCards();
        syncFilterControls();
        renderListing();
    }

    function refresh() {
        if (dom.root && !dom.root.hidden) render();
        if (state.activeModalId === dom.detailModal.id && state.viewingId) {
            populateDetailModal(state.viewingId);
        }
        if (state.activeModalId === dom.formModal.id) {
            populateScheduleSelect(dom.scheduleSelect.value, state.editingId);
            updateScheduleAndPaymentPreview();
        }
    }

    /* ----------------------------------------------------------------------
       Accessible Modal Manager
       ---------------------------------------------------------------------- */
    function getFocusable(container) {
        return Array.from(
            container.querySelectorAll(
                'button:not([disabled]), [href], input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            )
        ).filter((el) => !el.hidden && el.offsetParent !== null);
    }

    function openModal(modalEl, initialFocusEl) {
        if (!modalEl) return;
        closeAllModals(true);
        state.lastFocusedEl = document.activeElement;
        state.activeModalId = modalEl.id;
        modalEl.hidden = false;
        document.body.classList.add('modal-open');
        window.requestAnimationFrame(() => {
            const target = initialFocusEl || getFocusable(modalEl)[0];
            if (target && typeof target.focus === 'function') target.focus();
        });
    }

    function closeModal(modalId, skipFocusRestore) {
        const modalEl = document.getElementById(modalId);
        if (!modalEl || modalEl.hidden) return;
        modalEl.hidden = true;
        if (state.activeModalId === modalId) state.activeModalId = null;
        if (!state.activeModalId) document.body.classList.remove('modal-open');
        if (!skipFocusRestore && state.lastFocusedEl && typeof state.lastFocusedEl.focus === 'function') {
            state.lastFocusedEl.focus();
            state.lastFocusedEl = null;
        }
    }

    function closeAllModals(skipFocusRestore) {
        [dom.formModal, dom.detailModal, dom.cancelModal, dom.deleteModal].forEach((m) => {
            if (m && !m.hidden) closeModal(m.id, skipFocusRestore);
        });
    }

    /* ----------------------------------------------------------------------
       Form Controls & Validation
       ---------------------------------------------------------------------- */
    function populateScheduleSelect(selectedId, excludeBookingId) {
        const schedules = getSchedules();
        const existingBooking = excludeBookingId ? state.records.find((b) => b.id === excludeBookingId) : null;
        const originalScheduleId = existingBooking ? existingBooking.scheduleId : null;

        let html = '<option value="">Choose an eligible departure schedule...</option>';
        schedules.forEach((s) => {
            const ctx = resolveScheduleContext(s.id);
            const open = availableForBooking(s.id, excludeBookingId);
            const isOriginal = Boolean(originalScheduleId && s.id === originalScheduleId);
            const ineligibleStatus = s.status === 'Cancelled' || s.status === 'Completed';

            if (ineligibleStatus && !isOriginal) {
                html += `<option value="${escapeHtml(s.id)}" disabled>${escapeHtml(s.id)} — ${escapeHtml(ctx.pkg.name)} (${escapeHtml(s.status)}, closed)</option>`;
                return;
            }
            if (open <= 0 && !isOriginal) {
                html += `<option value="${escapeHtml(s.id)}" disabled>${escapeHtml(s.id)} — ${escapeHtml(ctx.pkg.name)} (Full)</option>`;
                return;
            }

            html += `<option value="${escapeHtml(s.id)}"${s.id === selectedId ? ' selected' : ''}>${escapeHtml(s.id)} — ${escapeHtml(ctx.pkg.name)} (${open} seat${open === 1 ? '' : 's'} left · ${escapeHtml(formatCurrency(ctx.pkg.price))})</option>`;
        });

        if (selectedId && !schedules.some((s) => s.id === selectedId)) {
            html += `<option value="${escapeHtml(selectedId)}" selected>Removed Schedule (${escapeHtml(selectedId)})</option>`;
        }

        dom.scheduleSelect.innerHTML = html;
    }

    function updateScheduleAndPaymentPreview() {
        const schedId = dom.scheduleSelect.value;
        const participants = Math.max(0, Number(dom.participantsInput.value) || 0);
        const amountPaid = Math.max(0, Number(dom.amountPaidInput.value) || 0);
        const bookingStatus = dom.statusSelect.value;
        const paymentStatus = dom.paymentStatusSelect.value;

        if (!schedId) {
            dom.schedulePreview.hidden = true;
            dom.summaryTotal.textContent = 'Total: $0';
            dom.summaryBalance.textContent = 'Balance: $0';
            return;
        }

        const ctx = resolveScheduleContext(schedId);
        const open = availableForBooking(schedId, state.editingId);
        const unitPrice = Number(ctx.pkg.price) || 0;
        const total = Math.round(unitPrice * participants);
        const balance = computeBalance(total, amountPaid, bookingStatus, paymentStatus);

        dom.schedulePreview.hidden = false;
        dom.previewPackage.textContent = ctx.pkg.name;
        dom.previewDestinations.innerHTML = renderDestinationChips(ctx.destinations);
        dom.previewDates.textContent = ctx.schedule
            ? `${formatDisplayDate(ctx.schedule.departureDate)} → ${formatDisplayDate(ctx.schedule.returnDate)}`
            : 'Unavailable';
        dom.previewGuide.textContent = ctx.guide.fullName;
        dom.previewUnitPrice.textContent = formatCurrency(unitPrice);
        dom.previewAvailable.textContent = `${open} space${open === 1 ? '' : 's'}`;
        dom.previewAvailable.className = open === 0 ? 'seats-full' : 'seats-open';

        dom.summaryTotal.textContent = `Total: ${formatCurrency(total)}`;
        dom.summaryBalance.textContent =
            bookingStatus === 'Cancelled' || paymentStatus === 'Refunded'
                ? 'Balance: $0 (settled)'
                : `Balance: ${formatCurrency(balance)}`;
    }

    function setFieldError(inputEl, errorId, message) {
        const errorEl = document.getElementById(errorId);
        if (errorEl) errorEl.textContent = message;
        if (inputEl && inputEl.setAttribute && inputEl.type !== 'hidden') {
            inputEl.setAttribute('aria-invalid', 'true');
            inputEl.classList.add('is-invalid');
        }
    }

    function clearFieldError(inputEl, errorId) {
        const errorEl = document.getElementById(errorId);
        if (errorEl) errorEl.textContent = '';
        if (inputEl && inputEl.removeAttribute) {
            inputEl.removeAttribute('aria-invalid');
            inputEl.classList.remove('is-invalid');
        }
    }

    function clearAllFormErrors() {
        clearFieldError(dom.customerInput, 'bkCustomerError');
        clearFieldError(dom.emailInput, 'bkEmailError');
        clearFieldError(dom.phoneInput, 'bkPhoneError');
        clearFieldError(dom.scheduleSelect, 'bkScheduleError');
        clearFieldError(dom.participantsInput, 'bkParticipantsError');
        clearFieldError(dom.dateInput, 'bkDateError');
        clearFieldError(dom.amountPaidInput, 'bkAmountPaidError');
    }

    function validateForm() {
        clearAllFormErrors();
        let firstInvalid = null;

        const customerName = dom.customerInput.value.trim();
        const email = dom.emailInput.value.trim();
        const phone = dom.phoneInput.value.trim();
        const scheduleId = dom.scheduleSelect.value.trim();
        const participants = dom.participantsInput.value === '' ? NaN : Number(dom.participantsInput.value);
        const bookingDate = dom.dateInput.value;
        const bookingStatus = VALID_BOOKING_STATUS.includes(dom.statusSelect.value) ? dom.statusSelect.value : 'Pending';
        const paymentStatus = VALID_PAYMENT_STATUS.includes(dom.paymentStatusSelect.value) ? dom.paymentStatusSelect.value : 'Unpaid';
        const amountPaid = dom.amountPaidInput.value === '' ? NaN : Number(dom.amountPaidInput.value);

        const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
        const phonePattern = /^[+\d][\d\s\-()]{6,20}$/;

        if (!customerName || customerName.length < 3) {
            setFieldError(dom.customerInput, 'bkCustomerError', 'Enter tourist full name (at least 3 characters).');
            firstInvalid = firstInvalid || dom.customerInput;
        }
        if (!email || !emailPattern.test(email)) {
            setFieldError(dom.emailInput, 'bkEmailError', 'Enter a valid email address.');
            firstInvalid = firstInvalid || dom.emailInput;
        }
        if (!phone || !phonePattern.test(phone)) {
            setFieldError(dom.phoneInput, 'bkPhoneError', 'Enter a valid phone number (7+ digits).');
            firstInvalid = firstInvalid || dom.phoneInput;
        }

        const editingBooking = state.editingId ? state.records.find((b) => b.id === state.editingId) : null;
        let unitPrice = 0;

        if (!scheduleId) {
            setFieldError(dom.scheduleSelect, 'bkScheduleError', 'Select an eligible tour schedule.');
            firstInvalid = firstInvalid || dom.scheduleSelect;
        } else {
            const ctx = resolveScheduleContext(scheduleId);
            const keepingSameSchedule = Boolean(editingBooking && editingBooking.scheduleId === scheduleId);
            if (!ctx.schedule) {
                setFieldError(dom.scheduleSelect, 'bkScheduleError', 'Selected schedule no longer exists.');
                firstInvalid = firstInvalid || dom.scheduleSelect;
            } else if (!keepingSameSchedule && (ctx.schedule.status === 'Cancelled' || ctx.schedule.status === 'Completed')) {
                setFieldError(
                    dom.scheduleSelect,
                    'bkScheduleError',
                    `Cannot create booking for a ${ctx.schedule.status} schedule.`
                );
                firstInvalid = firstInvalid || dom.scheduleSelect;
            }
            unitPrice = Number(ctx.pkg.price) || 0;
        }

        if (!Number.isInteger(participants) || participants < 1 || participants > 200) {
            setFieldError(dom.participantsInput, 'bkParticipantsError', 'Enter at least 1 participant.');
            firstInvalid = firstInvalid || dom.participantsInput;
        } else if (scheduleId && consumesCapacity(bookingStatus)) {
            const maxAllowed = availableForBooking(scheduleId, state.editingId);
            if (participants > maxAllowed) {
                setFieldError(
                    dom.participantsInput,
                    'bkParticipantsError',
                    `Only ${maxAllowed} seat${maxAllowed === 1 ? '' : 's'} available on ${scheduleId}.`
                );
                firstInvalid = firstInvalid || dom.participantsInput;
            }
        }

        if (!bookingDate) {
            setFieldError(dom.dateInput, 'bkDateError', 'Select a booking date.');
            firstInvalid = firstInvalid || dom.dateInput;
        }

        const totalAmount = Number.isInteger(participants) && participants > 0 ? Math.round(unitPrice * participants) : 0;

        if (Number.isNaN(amountPaid) || amountPaid < 0) {
            setFieldError(dom.amountPaidInput, 'bkAmountPaidError', 'Amount paid cannot be negative.');
            firstInvalid = firstInvalid || dom.amountPaidInput;
        } else if (amountPaid > totalAmount) {
            setFieldError(dom.amountPaidInput, 'bkAmountPaidError', `Amount paid cannot exceed total (${formatCurrency(totalAmount)}).`);
            firstInvalid = firstInvalid || dom.amountPaidInput;
        } else if (paymentStatus === 'Paid' && amountPaid !== totalAmount) {
            setFieldError(dom.amountPaidInput, 'bkAmountPaidError', `For "Paid" status, amount paid must equal ${formatCurrency(totalAmount)}.`);
            firstInvalid = firstInvalid || dom.amountPaidInput;
        } else if (paymentStatus === 'Unpaid' && amountPaid !== 0) {
            setFieldError(dom.amountPaidInput, 'bkAmountPaidError', 'For "Unpaid" status, amount paid must be $0.');
            firstInvalid = firstInvalid || dom.amountPaidInput;
        } else if (paymentStatus === 'Partially Paid' && (amountPaid <= 0 || amountPaid >= totalAmount)) {
            setFieldError(dom.amountPaidInput, 'bkAmountPaidError', 'Partially Paid must be greater than $0 and less than total amount.');
            firstInvalid = firstInvalid || dom.amountPaidInput;
        }

        if (firstInvalid && typeof firstInvalid.focus === 'function') {
            firstInvalid.focus();
            return null;
        }

        const paidRounded = Math.round(amountPaid);
        return {
            customerName,
            email,
            phone,
            scheduleId,
            participants,
            bookingDate,
            unitPrice,
            totalAmount,
            amountPaid: paidRounded,
            outstandingBalance: computeBalance(totalAmount, paidRounded, bookingStatus, paymentStatus),
            bookingStatus,
            paymentStatus,
            notes: dom.notesInput.value.trim()
        };
    }

    /* ----------------------------------------------------------------------
       CRUD Modal Openers & Handlers
       ---------------------------------------------------------------------- */
    function openAddModal() {
        state.editingId = null;
        dom.form.reset();
        clearAllFormErrors();
        dom.idInput.value = '';
        dom.formEyebrow.textContent = 'New Booking';
        dom.formTitle.textContent = 'Create Tour Booking';
        dom.saveBtn.textContent = 'Save Booking';
        dom.dateInput.value = todayIso();
        dom.participantsInput.value = '1';
        dom.statusSelect.value = 'Pending';
        dom.paymentStatusSelect.value = 'Unpaid';
        dom.amountPaidInput.value = '0';

        populateScheduleSelect('', null);
        updateScheduleAndPaymentPreview();
        openModal(dom.formModal, dom.customerInput);
    }

    function openEditModal(id) {
        const b = state.records.find((r) => r.id === id);
        if (!b) return;

        state.editingId = b.id;
        dom.form.reset();
        clearAllFormErrors();
        dom.idInput.value = b.id;
        dom.formEyebrow.textContent = `Edit ${b.id}`;
        dom.formTitle.textContent = `Update Booking ${b.id}`;
        dom.saveBtn.textContent = 'Save Changes';

        dom.customerInput.value = b.customerName;
        dom.emailInput.value = b.email;
        dom.phoneInput.value = b.phone;
        dom.participantsInput.value = b.participants;
        dom.dateInput.value = b.bookingDate;
        dom.statusSelect.value = b.bookingStatus;
        dom.paymentStatusSelect.value = b.paymentStatus;
        dom.amountPaidInput.value = b.amountPaid;
        dom.notesInput.value = b.notes || '';

        populateScheduleSelect(b.scheduleId, b.id);
        updateScheduleAndPaymentPreview();
        openModal(dom.formModal, dom.customerInput);
    }

    function populateDetailModal(id) {
        const b = state.records.find((r) => r.id === id);
        if (!b) return false;
        const ctx = resolveScheduleContext(b.scheduleId);

        dom.detailRef.textContent = b.id;
        dom.detailStatus.textContent = b.bookingStatus;
        dom.detailStatus.className = `status-badge ${bookingStatusClass(b.bookingStatus)}`;
        dom.detailPaymentStatus.textContent = b.paymentStatus;
        dom.detailPaymentStatus.className = `status-badge ${paymentStatusClass(b.paymentStatus)}`;
        dom.detailCustomer.textContent = b.customerName;
        dom.detailContact.textContent = `${b.email} · ${b.phone}`;
        dom.detailParticipants.textContent = `${b.participants} guest${b.participants === 1 ? '' : 's'}`;
        dom.detailTotal.textContent = formatCurrency(b.totalAmount);
        dom.detailPaid.textContent = formatCurrency(b.amountPaid);
        dom.detailBalance.textContent = formatCurrency(b.outstandingBalance);
        dom.detailNotes.textContent = b.notes || 'No additional notes recorded.';
        dom.detailDate.textContent = formatDisplayDate(b.bookingDate);
        dom.detailUnitPrice.textContent = formatCurrency(b.unitPrice);

        dom.detailCancelBtn.hidden = b.bookingStatus === 'Cancelled' || b.bookingStatus === 'Completed';

        dom.detailScheduleCard.innerHTML = ctx.isDeleted
            ? '<span class="dest-ref-chip dest-ref-deleted">Referenced schedule no longer exists</span>'
            : `
                <div class="sched-guide-card-row">
                    <div>
                        <strong>${escapeHtml(ctx.pkg.name)}</strong>
                        <span class="customer-origin">${escapeHtml(b.scheduleId)} &middot; ${escapeHtml(formatDisplayDate(ctx.schedule.departureDate))} &rarr; ${escapeHtml(formatDisplayDate(ctx.schedule.returnDate))}</span>
                        <span class="customer-origin">Guide: ${escapeHtml(ctx.guide.fullName)}</span>
                    </div>
                    <div class="dest-ref-list">${renderDestinationChips(ctx.destinations)}</div>
                </div>
            `;
        return true;
    }

    function openDetailModal(id) {
        if (!populateDetailModal(id)) return;
        state.viewingId = id;
        openModal(dom.detailModal, dom.detailEditBtn);
    }

    function openCancelModal(id) {
        const b = state.records.find((r) => r.id === id);
        if (!b || b.bookingStatus === 'Cancelled') return;
        state.cancellingId = b.id;
        dom.cancelTargetRef.textContent = b.id;
        dom.cancelTargetName.textContent = b.customerName;
        dom.cancelSeatNote.textContent =
            b.amountPaid > 0
                ? `${b.participants} reserved seat${b.participants === 1 ? '' : 's'} will be released, and payment status will update to Refunded.`
                : `${b.participants} reserved seat${b.participants === 1 ? '' : 's'} will be released immediately back to ${b.scheduleId}.`;
        openModal(dom.cancelModal, dom.confirmCancelBtn);
    }

    function openDeleteModal(id) {
        const b = state.records.find((r) => r.id === id);
        if (!b) return;
        state.deletingId = b.id;
        dom.deleteTargetRef.textContent = b.id;
        dom.deleteTargetName.textContent = b.customerName;
        openModal(dom.deleteModal, dom.confirmDeleteBtn);
    }

    function handleFormSubmit(e) {
        e.preventDefault();
        const payload = validateForm();
        if (!payload) return;

        if (state.editingId) {
            const idx = state.records.findIndex((r) => r.id === state.editingId);
            if (idx !== -1) {
                state.records[idx] = { ...state.records[idx], ...payload };
                saveRecords();
                closeModal(dom.formModal.id);
                render();
                notify('Booking Updated', `${state.records[idx].id} updated and schedule capacity re-synced.`);
            }
        } else {
            const newRecord = { id: generateBookingId(), ...payload };
            state.records.unshift(newRecord);
            saveRecords();
            closeModal(dom.formModal.id);
            render();
            notify('Booking Created', `${newRecord.id} saved and ${newRecord.participants} seat${newRecord.participants === 1 ? '' : 's'} reserved.`);
        }
        state.editingId = null;
    }

    function handleConfirmCancel() {
        if (!state.cancellingId) return;
        const idx = state.records.findIndex((r) => r.id === state.cancellingId);
        if (idx === -1) {
            closeModal(dom.cancelModal.id);
            return;
        }
        const b = state.records[idx];
        const nextPaymentStatus = b.amountPaid > 0 ? 'Refunded' : 'Unpaid';
        state.records[idx] = {
            ...b,
            bookingStatus: 'Cancelled',
            paymentStatus: nextPaymentStatus,
            outstandingBalance: 0
        };
        state.cancellingId = null;
        saveRecords();
        closeModal(dom.cancelModal.id);
        render();
        notify('Booking Cancelled', `${b.id} cancelled; ${b.participants} seat${b.participants === 1 ? '' : 's'} released back to ${b.scheduleId}.`);
    }

    function handleConfirmDelete() {
        if (!state.deletingId) return;
        const target = state.records.find((r) => r.id === state.deletingId);
        if (!target) {
            closeModal(dom.deleteModal.id);
            return;
        }
        state.records = state.records.filter((r) => r.id !== state.deletingId);
        state.deletingId = null;
        saveRecords();
        closeModal(dom.deleteModal.id);
        render();
        notify('Booking Deleted', `${target.id} removed and schedule capacity re-synchronized.`);
    }

    /* ----------------------------------------------------------------------
       Event Wiring
       ---------------------------------------------------------------------- */
    function clearAllFilters() {
        state.searchQuery = '';
        state.bookingStatusFilter = 'all';
        state.paymentStatusFilter = 'all';
        state.scheduleFilter = 'all';
        state.dateFilter = '';
        syncFilterControls();
        renderListing();
    }

    function bindPageEvents() {
        const addBtn = document.getElementById('bkAddBtn');
        const resetBtn = document.getElementById('bkResetDemoBtn');
        const searchInput = document.getElementById('bkSearchInput');
        const searchClear = document.getElementById('bkSearchClearBtn');
        const statusSelect = document.getElementById('bkStatusFilter');
        const paymentSelect = document.getElementById('bkPaymentFilter');
        const scheduleSelect = document.getElementById('bkScheduleFilter');
        const dateInput = document.getElementById('bkDateFilter');
        const clearBtn = document.getElementById('bkClearFiltersBtn');

        if (addBtn) addBtn.addEventListener('click', openAddModal);
        if (resetBtn) resetBtn.addEventListener('click', resetDemoData);
        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                state.searchQuery = e.target.value;
                syncFilterControls();
                renderListing();
            });
        }
        if (searchClear) {
            searchClear.addEventListener('click', () => {
                state.searchQuery = '';
                syncFilterControls();
                renderListing();
                if (searchInput) searchInput.focus();
            });
        }
        if (statusSelect) {
            statusSelect.addEventListener('change', (e) => {
                state.bookingStatusFilter = e.target.value;
                syncFilterControls();
                renderListing();
            });
        }
        if (paymentSelect) {
            paymentSelect.addEventListener('change', (e) => {
                state.paymentStatusFilter = e.target.value;
                syncFilterControls();
                renderListing();
            });
        }
        if (scheduleSelect) {
            scheduleSelect.addEventListener('change', (e) => {
                state.scheduleFilter = e.target.value;
                syncFilterControls();
                renderListing();
            });
        }
        if (dateInput) {
            dateInput.addEventListener('change', (e) => {
                state.dateFilter = e.target.value;
                syncFilterControls();
                renderListing();
            });
        }
        if (clearBtn) clearBtn.addEventListener('click', clearAllFilters);

        dom.root.addEventListener('click', (e) => {
            if (e.target.closest('[data-bk-home]')) {
                if (typeof state.navigateToDashboard === 'function') state.navigateToDashboard();
                return;
            }
            const viewBtn = e.target.closest('[data-bk-view-mode]');
            if (viewBtn) {
                saveViewMode(viewBtn.getAttribute('data-bk-view-mode'));
                syncFilterControls();
                renderListing();
                return;
            }
            const actionBtn = e.target.closest('[data-bk-action]');
            if (actionBtn) {
                const action = actionBtn.getAttribute('data-bk-action');
                const id = actionBtn.getAttribute('data-id');
                if (action === 'view') openDetailModal(id);
                else if (action === 'edit') openEditModal(id);
                else if (action === 'cancel') openCancelModal(id);
                else if (action === 'delete') openDeleteModal(id);
                return;
            }
            if (e.target.closest('[data-bk-empty-clear]')) clearAllFilters();
            else if (e.target.closest('[data-bk-empty-add]')) openAddModal();
            else if (e.target.closest('[data-bk-empty-reset]')) resetDemoData();
        });
    }

    function bindModalEvents() {
        document.querySelectorAll('[data-bk-modal-close]').forEach((btn) => {
            btn.addEventListener('click', () => closeModal(btn.getAttribute('data-bk-modal-close')));
        });

        [dom.formModal, dom.detailModal, dom.cancelModal, dom.deleteModal].forEach((modal) => {
            if (!modal) return;
            modal.addEventListener('click', (e) => {
                if (e.target === modal) closeModal(modal.id);
            });
        });

        dom.form.addEventListener('submit', handleFormSubmit);
        dom.customerInput.addEventListener('input', () => clearFieldError(dom.customerInput, 'bkCustomerError'));
        dom.emailInput.addEventListener('input', () => clearFieldError(dom.emailInput, 'bkEmailError'));
        dom.phoneInput.addEventListener('input', () => clearFieldError(dom.phoneInput, 'bkPhoneError'));
        dom.dateInput.addEventListener('change', () => clearFieldError(dom.dateInput, 'bkDateError'));

        dom.scheduleSelect.addEventListener('change', () => {
            clearFieldError(dom.scheduleSelect, 'bkScheduleError');
            clearFieldError(dom.participantsInput, 'bkParticipantsError');
            if (dom.paymentStatusSelect.value === 'Paid' && dom.scheduleSelect.value) {
                const ctx = resolveScheduleContext(dom.scheduleSelect.value);
                dom.amountPaidInput.value = Math.round((Number(ctx.pkg.price) || 0) * (Number(dom.participantsInput.value) || 0));
            }
            updateScheduleAndPaymentPreview();
        });

        dom.participantsInput.addEventListener('input', () => {
            clearFieldError(dom.participantsInput, 'bkParticipantsError');
            if (dom.paymentStatusSelect.value === 'Paid' && dom.scheduleSelect.value) {
                const ctx = resolveScheduleContext(dom.scheduleSelect.value);
                dom.amountPaidInput.value = Math.round((Number(ctx.pkg.price) || 0) * (Number(dom.participantsInput.value) || 0));
            }
            updateScheduleAndPaymentPreview();
        });

        dom.statusSelect.addEventListener('change', () => {
            clearFieldError(dom.participantsInput, 'bkParticipantsError');
            updateScheduleAndPaymentPreview();
        });

        /* Payment status auto-assists amount paid cleanly */
        dom.paymentStatusSelect.addEventListener('change', () => {
            clearFieldError(dom.amountPaidInput, 'bkAmountPaidError');
            const ctx = dom.scheduleSelect.value ? resolveScheduleContext(dom.scheduleSelect.value) : null;
            const total = ctx ? Math.round((Number(ctx.pkg.price) || 0) * (Number(dom.participantsInput.value) || 0)) : 0;
            if (dom.paymentStatusSelect.value === 'Paid') {
                dom.amountPaidInput.value = total;
            } else if (dom.paymentStatusSelect.value === 'Unpaid') {
                dom.amountPaidInput.value = 0;
            }
            updateScheduleAndPaymentPreview();
        });

        dom.amountPaidInput.addEventListener('input', () => {
            clearFieldError(dom.amountPaidInput, 'bkAmountPaidError');
            const ctx = dom.scheduleSelect.value ? resolveScheduleContext(dom.scheduleSelect.value) : null;
            const total = ctx ? Math.round((Number(ctx.pkg.price) || 0) * (Number(dom.participantsInput.value) || 0)) : 0;
            const paid = Number(dom.amountPaidInput.value);
            if (dom.paymentStatusSelect.value !== 'Refunded' && total > 0 && !Number.isNaN(paid) && paid >= 0) {
                if (paid === 0) dom.paymentStatusSelect.value = 'Unpaid';
                else if (paid >= total) dom.paymentStatusSelect.value = 'Paid';
                else dom.paymentStatusSelect.value = 'Partially Paid';
            }
            updateScheduleAndPaymentPreview();
        });

        dom.detailCancelBtn.addEventListener('click', () => {
            const id = state.viewingId;
            closeModal(dom.detailModal.id, true);
            if (id) openCancelModal(id);
        });

        dom.detailEditBtn.addEventListener('click', () => {
            const id = state.viewingId;
            closeModal(dom.detailModal.id, true);
            if (id) openEditModal(id);
        });

        dom.confirmCancelBtn.addEventListener('click', handleConfirmCancel);
        dom.confirmDeleteBtn.addEventListener('click', handleConfirmDelete);

        document.addEventListener('keydown', (e) => {
            if (!state.activeModalId) return;
            const modalEl = document.getElementById(state.activeModalId);
            if (!modalEl || modalEl.hidden) return;
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                closeModal(modalEl.id);
                return;
            }
            if (e.key === 'Tab') {
                const focusables = getFocusable(modalEl);
                if (!focusables.length) return;
                const first = focusables[0];
                const last = focusables[focusables.length - 1];
                if (e.shiftKey && document.activeElement === first) {
                    e.preventDefault();
                    last.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                    e.preventDefault();
                    first.focus();
                }
            }
        });
    }

    /* ----------------------------------------------------------------------
       Public Module Interface
       ---------------------------------------------------------------------- */
    window.BookingsModule = {
        init(options) {
            if (options) {
                state.onDataChange = options.onDataChange || null;
                state.showToast = options.showToast || null;
                state.navigateToDashboard = options.navigateToDashboard || null;
            }
            loadViewMode();
            loadRecords();
            syncScheduleCapacities();
            bindModalEvents();
            if (typeof state.onDataChange === 'function') {
                state.onDataChange(getStats());
            }
        },
        render,
        refresh,
        getStats,
        getDashboardRecentRows,
        getBlockingBookingsForSchedule,
        getRecords() {
            return state.records.map((b) => ({ ...b }));
        },
        openAddModal,
        setSearch(query) {
            state.searchQuery = String(query || '');
            syncFilterControls();
            renderListing();
        },
        hasOpenModal() {
            return Boolean(state.activeModalId);
        }
    };
})();
