/* ==========================================================================
   GROUP 5 TOUR MANAGEMENT — TOUR SCHEDULING & GUIDE ASSIGNMENT (MILESTONE 5)
   Frontend-only CRUD prototype persisted in localStorage (g5-tour-schedules-v1).
   References packages (g5-tour-packages-v1) & guides (g5-tour-guides-v1) by ID ONLY.
   Zero duplicated package, destination, or guide records.
   ========================================================================== */

(function () {
    'use strict';

    const data = window.TOUR_DATA;
    if (!data) return;

    const STORAGE_KEYS = {
        records: 'g5-tour-schedules-v1',
        viewMode: 'g5-tour-schedules-view'
    };

    const VALID_STATUS = ['Upcoming', 'Ongoing', 'Completed', 'Cancelled'];

    const state = {
        records: [],
        searchQuery: '',
        statusFilter: 'all',
        dateFilter: '',
        viewMode: 'table',
        editingId: null,
        deletingId: null,
        viewingId: null,
        activeModalId: null,
        lastFocusedEl: null,
        manualStatusTouched: false,
        onDataChange: null,
        showToast: null,
        navigateToDashboard: null
    };

    const dom = {
        root: document.getElementById('tourSchedulesView'),
        formModal: document.getElementById('scheduleFormModal'),
        form: document.getElementById('scheduleForm'),
        formEyebrow: document.getElementById('schedFormEyebrow'),
        formTitle: document.getElementById('schedFormModalTitle'),
        saveBtn: document.getElementById('schedSaveBtn'),
        idInput: document.getElementById('schedIdInput'),
        packageSelect: document.getElementById('schedPackageSelect'),
        packagePreview: document.getElementById('schedPackagePreview'),
        previewDestinations: document.getElementById('schedPreviewDestinations'),
        previewDuration: document.getElementById('schedPreviewDuration'),
        previewCapacity: document.getElementById('schedPreviewCapacity'),
        departureInput: document.getElementById('schedDepartureInput'),
        returnInput: document.getElementById('schedReturnInput'),
        guideSelect: document.getElementById('schedGuideSelect'),
        capacityInput: document.getElementById('schedCapacityInput'),
        bookedInput: document.getElementById('schedBookedInput'),
        statusSelect: document.getElementById('schedStatusSelect'),
        suggestedStatusHint: document.getElementById('schedSuggestedStatusHint'),
        availableSpaces: document.getElementById('schedAvailableSpaces'),
        capacityRatio: document.getElementById('schedCapacityRatio'),
        capacityBar: document.getElementById('schedCapacityBar'),
        capacityBarFill: document.getElementById('schedCapacityBarFill'),
        notesInput: document.getElementById('schedNotesInput'),
        detailModal: document.getElementById('scheduleDetailModal'),
        detailIdCode: document.getElementById('schedDetailIdCode'),
        detailStatus: document.getElementById('schedDetailStatus'),
        detailTitle: document.getElementById('schedDetailTitle'),
        detailDates: document.getElementById('schedDetailDates'),
        detailStatusSelect: document.getElementById('schedDetailStatusSelect'),
        detailSuggested: document.getElementById('schedDetailSuggested'),
        detailDeparture: document.getElementById('schedDetailDeparture'),
        detailReturn: document.getElementById('schedDetailReturn'),
        detailCapacity: document.getElementById('schedDetailCapacity'),
        detailAvailable: document.getElementById('schedDetailAvailable'),
        detailDestinations: document.getElementById('schedDetailDestinations'),
        detailGuideCard: document.getElementById('schedDetailGuideCard'),
        detailNotes: document.getElementById('schedDetailNotes'),
        detailCreated: document.getElementById('schedDetailCreated'),
        detailEditBtn: document.getElementById('schedDetailEditBtn'),
        deleteModal: document.getElementById('scheduleDeleteModal'),
        deleteTargetName: document.getElementById('schedDeleteTargetName'),
        confirmDeleteBtn: document.getElementById('schedConfirmDeleteBtn')
    };

    /* ----------------------------------------------------------------------
       Utilities & Date Helpers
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
        if (typeof state.showToast === 'function') {
            state.showToast(title, message);
        }
    }

    function todayIso() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function addDaysIso(iso, daysToAdd) {
        if (!iso) return '';
        const parts = String(iso).split('-').map(Number);
        if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
        const dt = new Date(parts[0], parts[1] - 1, parts[2]);
        dt.setDate(dt.getDate() + Number(daysToAdd || 0));
        return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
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

    function formatMonthHeading(iso) {
        if (!iso) return 'Unscheduled';
        const parts = String(iso).split('-').map(Number);
        if (parts.length !== 3 || parts.some(Number.isNaN)) return 'Unscheduled';
        const dt = new Date(parts[0], parts[1] - 1, 1);
        return new Intl.DateTimeFormat('en-US', {
            month: 'long',
            year: 'numeric'
        }).format(dt);
    }

    function generateScheduleId() {
        const year = new Date().getFullYear();
        const maxNum = state.records.reduce((max, rec) => {
            const match = String(rec.id || '').match(/(\d+)$/);
            return match ? Math.max(max, Number(match[1])) : max;
        }, 0);
        return `SCH-${year}-${String(maxNum + 1).padStart(3, '0')}`;
    }

    function deriveStatusFromDates(departureDate, returnDate) {
        if (!departureDate || !returnDate) return 'Upcoming';
        const today = todayIso();
        if (today < departureDate) return 'Upcoming';
        if (today > returnDate) return 'Completed';
        return 'Ongoing';
    }

    function datesOverlap(depA, retA, depB, retB) {
        if (!depA || !retA || !depB || !retB) return false;
        return depA <= retB && depB <= retA;
    }

    function statusClass(status) {
        if (status === 'Upcoming') return 'sched-upcoming';
        if (status === 'Ongoing') return 'sched-ongoing';
        if (status === 'Completed') return 'status-confirmed';
        return 'status-cancelled';
    }

    function availableSpaces(schedule) {
        return Math.max(0, (Number(schedule.maxParticipants) || 0) - (Number(schedule.bookedParticipants) || 0));
    }

    function occupancyPercent(schedule) {
        const cap = Number(schedule.maxParticipants) || 0;
        const booked = Number(schedule.bookedParticipants) || 0;
        if (cap <= 0) return 0;
        return Math.min(100, Math.round((booked / cap) * 100));
    }

    /* ----------------------------------------------------------------------
       Live Cross-Module Reference Resolvers (ZERO Data Duplication)
       ---------------------------------------------------------------------- */
    function getPackages() {
        if (window.TourPackagesModule && typeof window.TourPackagesModule.getRecords === 'function') {
            return window.TourPackagesModule.getRecords();
        }
        return [];
    }

    function resolvePackage(packageId) {
        if (window.TourPackagesModule && typeof window.TourPackagesModule.getById === 'function') {
            const pkg = window.TourPackagesModule.getById(packageId);
            if (pkg) return { ...pkg, isDeleted: false };
        }
        return {
            id: packageId,
            name: 'Removed Package',
            durationDays: 0,
            maxParticipants: 0,
            destinationIds: [],
            isDeleted: true
        };
    }

    function resolveDestinationsForPackage(pkg) {
        if (!pkg || !Array.isArray(pkg.destinationIds) || !pkg.destinationIds.length) {
            return [];
        }
        return pkg.destinationIds.map((destId) => {
            if (window.DestinationsModule && typeof window.DestinationsModule.getById === 'function') {
                const match = window.DestinationsModule.getById(destId);
                if (match) return { id: match.id, name: match.name, region: match.region, isDeleted: false };
            }
            return { id: destId, name: 'Removed Destination', region: '', isDeleted: true };
        });
    }

    function renderDestinationChips(destList) {
        if (!destList.length) {
            return '<span class="dest-ref-chip dest-ref-deleted">No destination linked</span>';
        }
        return destList
            .map((d) =>
                d.isDeleted
                    ? `<span class="dest-ref-chip dest-ref-deleted">${escapeHtml(d.name)}</span>`
                    : `<span class="dest-ref-chip" title="${escapeHtml(d.region)}">${escapeHtml(d.name)}</span>`
            )
            .join('');
    }

    function getGuides() {
        if (window.TourGuidesModule && typeof window.TourGuidesModule.getRecords === 'function') {
            return window.TourGuidesModule.getRecords();
        }
        return [];
    }

    function resolveGuide(guideId) {
        if (window.TourGuidesModule && typeof window.TourGuidesModule.getById === 'function') {
            const guide = window.TourGuidesModule.getById(guideId);
            if (guide) return { ...guide, isDeleted: false };
        }
        return {
            id: guideId,
            fullName: 'Unassigned / Removed Guide',
            email: '',
            phone: '',
            availability: 'Unavailable',
            status: 'Inactive',
            isDeleted: true
        };
    }

    function findGuideOverlap(guideId, departureDate, returnDate, excludeScheduleId) {
        if (!guideId || !departureDate || !returnDate) return null;
        return state.records.find(
            (rec) =>
                rec.id !== excludeScheduleId &&
                rec.status !== 'Cancelled' &&
                rec.guideId === guideId &&
                datesOverlap(departureDate, returnDate, rec.departureDate, rec.returnDate)
        ) || null;
    }

    /* Keep TourGuidesModule availability synchronized safely without corrupting unrelated statuses */
    function syncGuideAvailabilityAfterChange(affectedGuideIds) {
        if (!window.TourGuidesModule || typeof window.TourGuidesModule.setAvailability !== 'function') return;

        const uniqueIds = Array.from(new Set(affectedGuideIds.filter(Boolean)));
        uniqueIds.forEach((guideId) => {
            const guide = window.TourGuidesModule.getById(guideId);
            if (!guide) return;

            const hasOngoing = state.records.some(
                (rec) => rec.guideId === guideId && rec.status === 'Ongoing'
            );

            if (hasOngoing && guide.availability !== 'On Tour') {
                window.TourGuidesModule.setAvailability(guideId, 'On Tour', true);
            } else if (!hasOngoing && guide.availability === 'On Tour') {
                window.TourGuidesModule.setAvailability(guideId, 'Available', true);
            }
        });
    }

    /* Blocking reference checks called by TourPackagesModule & TourGuidesModule before delete */
    function getBlockingSchedulesForPackage(packageId) {
        return state.records.filter(
            (rec) =>
                rec.packageId === packageId &&
                (rec.status === 'Upcoming' || rec.status === 'Ongoing')
        );
    }

    function getBlockingSchedulesForGuide(guideId) {
        return state.records.filter(
            (rec) =>
                rec.guideId === guideId &&
                (rec.status === 'Upcoming' || rec.status === 'Ongoing')
        );
    }

    /* ----------------------------------------------------------------------
       localStorage Persistence
       ---------------------------------------------------------------------- */
    function isValidScheduleRecord(item) {
        return (
            item &&
            typeof item === 'object' &&
            typeof item.id === 'string' &&
            typeof item.packageId === 'string' &&
            typeof item.departureDate === 'string' &&
            typeof item.returnDate === 'string'
        );
    }

    function normalizeRecord(item) {
        const cap = Math.max(1, Number(item.maxParticipants) || 1);
        const booked = Math.max(0, Math.min(cap, Number(item.bookedParticipants) || 0));
        return {
            id: String(item.id).trim(),
            packageId: String(item.packageId).trim(),
            departureDate: String(item.departureDate).trim(),
            returnDate: String(item.returnDate).trim(),
            guideId: String(item.guideId || '').trim(),
            maxParticipants: cap,
            bookedParticipants: booked,
            status: VALID_STATUS.includes(item.status)
                ? item.status
                : deriveStatusFromDates(item.departureDate, item.returnDate),
            notes: String(item.notes || '').trim(),
            createdDate: typeof item.createdDate === 'string' && item.createdDate ? item.createdDate : todayIso()
        };
    }

    function cloneSeedRecords() {
        return (data.tourScheduleRecords || []).map((rec) => normalizeRecord(rec));
    }

    function loadRecords() {
        try {
            const raw = localStorage.getItem(STORAGE_KEYS.records);
            if (raw !== null) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && parsed.every(isValidScheduleRecord)) {
                    state.records = parsed.map(normalizeRecord);
                    return;
                }
            }
        } catch (err) {
            /* Safely fall back to seeded schedules if corrupt/unavailable */
        }
        state.records = cloneSeedRecords();
        saveRecords();
    }

    function saveRecords() {
        try {
            localStorage.setItem(STORAGE_KEYS.records, JSON.stringify(state.records));
        } catch (err) {
            notify('Storage Limit Reached', 'Could not persist tour schedules to localStorage.');
        }
        if (typeof state.onDataChange === 'function') {
            state.onDataChange(getStats());
        }
    }

    function loadViewMode() {
        try {
            const saved = localStorage.getItem(STORAGE_KEYS.viewMode);
            if (saved === 'table' || saved === 'cards') {
                state.viewMode = saved;
            }
        } catch (err) {
            /* Ignore storage errors */
        }
    }

    function saveViewMode(mode) {
        state.viewMode = mode === 'cards' ? 'cards' : 'table';
        try {
            localStorage.setItem(STORAGE_KEYS.viewMode, state.viewMode);
        } catch (err) {
            /* Ignore storage errors */
        }
    }

    function resetDemoData() {
        const previousGuideIds = state.records.map((r) => r.guideId);
        state.records = cloneSeedRecords();
        state.searchQuery = '';
        state.statusFilter = 'all';
        state.dateFilter = '';
        saveRecords();
        syncGuideAvailabilityAfterChange([...previousGuideIds, ...state.records.map((r) => r.guideId)]);
        render();
        notify('Demo Schedules Restored', 'The 4 initial tour schedules have been restored to localStorage.');
    }

    /* ----------------------------------------------------------------------
       Derived Statistics & Filtering
       ---------------------------------------------------------------------- */
    function getStats() {
        const total = state.records.length;
        const upcoming = state.records.filter((r) => r.status === 'Upcoming').length;
        const ongoing = state.records.filter((r) => r.status === 'Ongoing').length;
        const completed = state.records.filter((r) => r.status === 'Completed').length;
        const cancelled = state.records.filter((r) => r.status === 'Cancelled').length;
        const totalSeatsOpen = state.records
            .filter((r) => r.status === 'Upcoming' || r.status === 'Ongoing')
            .reduce((sum, r) => sum + availableSpaces(r), 0);

        return { total, upcoming, ongoing, completed, cancelled, totalSeatsOpen };
    }

    function getFilteredRecords() {
        const query = state.searchQuery.trim().toLowerCase();
        return state.records
            .filter((rec) => {
                if (state.statusFilter !== 'all' && rec.status !== state.statusFilter) return false;
                if (state.dateFilter) {
                    const inRange =
                        state.dateFilter >= rec.departureDate && state.dateFilter <= rec.returnDate;
                    if (!inRange) return false;
                }
                if (!query) return true;

                const pkg = resolvePackage(rec.packageId);
                const dests = resolveDestinationsForPackage(pkg);
                const guide = resolveGuide(rec.guideId);

                return (
                    rec.id.toLowerCase().includes(query) ||
                    pkg.name.toLowerCase().includes(query) ||
                    guide.fullName.toLowerCase().includes(query) ||
                    dests.some((d) => d.name.toLowerCase().includes(query))
                );
            })
            .sort((a, b) => a.departureDate.localeCompare(b.departureDate));
    }

    function hasActiveFilters() {
        return (
            state.searchQuery.trim().length > 0 ||
            state.statusFilter !== 'all' ||
            state.dateFilter.length > 0
        );
    }

    /* ----------------------------------------------------------------------
       Page Shell & Dynamic Views (Table + Month-Grouped Agenda Cards)
       ---------------------------------------------------------------------- */
    function buildPageShell() {
        if (!dom.root) return;

        dom.root.innerHTML = `
            <!-- Tour Schedules Page Header -->
            <header class="page-header-card">
                <div class="page-header-copy">
                    <nav class="inline-breadcrumb" aria-label="Tour Schedules Breadcrumb">
                        <button type="button" class="crumb-link" data-sched-home>Dashboard</button>
                        <span class="breadcrumb-sep" aria-hidden="true">/</span>
                        <span class="breadcrumb-current" aria-current="page">Tour Schedules</span>
                    </nav>
                    <div class="page-title-row">
                        <h1 class="welcome-title page-title">Tour Schedules</h1>
                        <span class="count-pill" id="schedHeaderCount">0 schedules</span>
                    </div>
                    <p class="welcome-subtitle">
                        Schedule tour departures, assign active available guides without date overlaps, and monitor live seat capacity.
                    </p>
                </div>

                <div class="page-header-actions">
                    <button type="button" class="btn btn-secondary btn-sm" id="schedResetDemoBtn" title="Restore the 4 default tour schedules">
                        ${iconSvg('rotateCcw')}
                        <span>Reset Demo</span>
                    </button>
                    <button type="button" class="btn btn-primary" id="schedAddBtn">
                        ${iconSvg('plus')}
                        <span>Create Schedule</span>
                    </button>
                </div>
            </header>

            <!-- Summary Statistics -->
            <section class="stats-grid" id="schedStatsGrid" aria-label="Tour Schedule Summary Statistics"></section>

            <!-- Prototype Data Strip -->
            <div class="prototype-strip" role="note">
                <span class="prototype-strip-dot" aria-hidden="true"></span>
                <p>
                    <strong>Local Prototype Mode:</strong> Schedules persist in <code>g5-tour-schedules-v1</code> and link live to
                    <strong>Tour Packages</strong> (<code>g5-tour-packages-v1</code>) and <strong>Tour Guides</strong> (<code>g5-tour-guides-v1</code>) by ID only.
                </p>
            </div>

            <!-- Directory & Controls Card -->
            <section class="card dest-manager-card" aria-label="Tour Schedule Directory">
                <div class="guide-toolbar">
                    <label class="dest-search-field" for="schedSearchInput">
                        ${iconSvg('search')}
                        <input
                            type="search"
                            id="schedSearchInput"
                            placeholder="Search by ID, package, destination, or guide..."
                            autocomplete="off"
                            aria-label="Search tour schedules"
                        >
                        <button type="button" class="search-clear" id="schedSearchClearBtn" aria-label="Clear schedule search" hidden>
                            ${iconSvg('x')}
                        </button>
                    </label>

                    <div class="dest-filters">
                        <select id="schedStatusFilter" class="filter-select" aria-label="Filter by status">
                            <option value="all">All Statuses</option>
                            <option value="Upcoming">Upcoming</option>
                            <option value="Ongoing">Ongoing</option>
                            <option value="Completed">Completed</option>
                            <option value="Cancelled">Cancelled</option>
                        </select>

                        <input
                            type="date"
                            id="schedDateFilter"
                            class="filter-select sched-date-filter"
                            aria-label="Filter schedules active on date"
                            title="Show schedules active on selected date"
                        >

                        <button type="button" class="btn btn-ghost btn-sm" id="schedClearFiltersBtn" hidden>
                            Clear Filters
                        </button>

                        <div class="view-toggle" role="group" aria-label="Display layout">
                            <button type="button" class="view-toggle-btn" data-sched-view-mode="table" aria-pressed="true" aria-label="Table view" title="Table view">
                                ${iconSvg('list')}
                                <span>Table</span>
                            </button>
                            <button type="button" class="view-toggle-btn" data-sched-view-mode="cards" aria-pressed="false" aria-label="Calendar cards view" title="Calendar cards view">
                                ${iconSvg('calendar')}
                                <span>Agenda</span>
                            </button>
                        </div>
                    </div>
                </div>

                <div class="dest-results-meta">
                    <span id="schedResultsText">Showing 0 schedules</span>
                    <span class="demo-tag">Sorted by departure date</span>
                </div>

                <div id="schedListingContainer"></div>
            </section>
        `;

        bindPageEvents();
    }

    function renderStatsCards() {
        const stats = getStats();
        const statsGrid = document.getElementById('schedStatsGrid');
        const headerCount = document.getElementById('schedHeaderCount');

        if (headerCount) {
            headerCount.textContent = `${stats.total} schedule${stats.total === 1 ? '' : 's'}`;
        }
        if (!statsGrid) return;

        const cards = [
            {
                label: 'Upcoming Tours',
                value: stats.upcoming,
                note: 'Scheduled future departures',
                icon: 'schedules',
                accent: 'primary'
            },
            {
                label: 'Ongoing Tours',
                value: stats.ongoing,
                note: 'Currently active in field',
                icon: 'compass',
                accent: 'gold'
            },
            {
                label: 'Completed Tours',
                value: stats.completed,
                note: stats.cancelled ? `${stats.cancelled} cancelled` : 'Zero cancellations',
                icon: 'checkCircle',
                accent: 'primary'
            },
            {
                label: 'Open Spaces',
                value: stats.totalSeatsOpen,
                note: 'Across active departures',
                icon: 'participants',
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
                        <div class="stat-value">${c.value}</div>
                        <div class="stat-footer">
                            <span class="stat-comparison">${escapeHtml(c.note)}</span>
                        </div>
                    </article>
                `
            )
            .join('');
    }

    function syncFilterControls() {
        const searchInput = document.getElementById('schedSearchInput');
        const searchClear = document.getElementById('schedSearchClearBtn');
        const statusSelect = document.getElementById('schedStatusFilter');
        const dateInput = document.getElementById('schedDateFilter');
        const clearBtn = document.getElementById('schedClearFiltersBtn');

        if (searchInput && searchInput.value !== state.searchQuery) {
            searchInput.value = state.searchQuery;
        }
        if (searchClear) searchClear.hidden = state.searchQuery.trim().length === 0;
        if (statusSelect) statusSelect.value = state.statusFilter;
        if (dateInput && dateInput.value !== state.dateFilter) {
            dateInput.value = state.dateFilter;
        }
        if (clearBtn) clearBtn.hidden = !hasActiveFilters();

        dom.root.querySelectorAll('[data-sched-view-mode]').forEach((btn) => {
            const active = btn.getAttribute('data-sched-view-mode') === state.viewMode;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
        });
    }

    function renderEmptyState() {
        if (hasActiveFilters()) {
            return `
                <div class="empty-state dest-empty">
                    <div class="empty-icon">${iconSvg('search')}</div>
                    <h3>No matching tour schedules</h3>
                    <p>Try adjusting your search query, status filter, or selected date.</p>
                    <button type="button" class="btn btn-secondary btn-sm" data-sched-empty-clear>Clear All Filters</button>
                </div>
            `;
        }
        return `
            <div class="empty-state dest-empty">
                <div class="empty-icon">${iconSvg('schedules')}</div>
                <h3>No tour schedules created yet</h3>
                <p>Schedule a departure from an existing tour package or restore the 4 sample departures.</p>
                <div class="empty-actions">
                    <button type="button" class="btn btn-primary btn-sm" data-sched-empty-add>Create Schedule</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-sched-empty-reset>Restore Demo Data</button>
                </div>
            </div>
        `;
    }

    function renderCapacityMini(rec) {
        const open = availableSpaces(rec);
        const pct = occupancyPercent(rec);
        const fullClass = open === 0 ? ' is-full' : (pct >= 75 ? ' is-high' : '');
        return `
            <div class="sched-cap-block">
                <div class="sched-cap-text">
                    <strong>${rec.bookedParticipants}/${rec.maxParticipants}</strong>
                    <span class="${open === 0 ? 'seats-full' : 'seats-open'}">${open === 0 ? 'Full' : `${open} left`}</span>
                </div>
                <div class="capacity-bar capacity-bar-sm">
                    <span class="capacity-bar-fill${fullClass}" style="width: ${pct}%"></span>
                </div>
            </div>
        `;
    }

    function renderTableView(records) {
        if (!records.length) return renderEmptyState();

        return `
            <div class="table-wrap">
                <table class="data-table sched-table">
                    <thead>
                        <tr>
                            <th scope="col">Schedule ID</th>
                            <th scope="col">Tour Package &amp; Destinations</th>
                            <th scope="col">Dates</th>
                            <th scope="col">Assigned Guide</th>
                            <th scope="col">Capacity</th>
                            <th scope="col">Status</th>
                            <th scope="col" class="col-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${records
                            .map((rec) => {
                                const pkg = resolvePackage(rec.packageId);
                                const dests = resolveDestinationsForPackage(pkg);
                                const guide = resolveGuide(rec.guideId);
                                return `
                                    <tr data-sched-id="${escapeHtml(rec.id)}">
                                        <td><span class="ref-code">${escapeHtml(rec.id)}</span></td>
                                        <td>
                                            <div class="sched-pkg-cell">
                                                <span class="customer-name${pkg.isDeleted ? ' text-muted-italic' : ''}">${escapeHtml(pkg.name)}</span>
                                                <div class="dest-ref-list dest-ref-compact">${renderDestinationChips(dests)}</div>
                                            </div>
                                        </td>
                                        <td>
                                            <div class="customer-cell sched-dates-cell">
                                                <span class="customer-name">${escapeHtml(formatDisplayDate(rec.departureDate))}</span>
                                                <span class="customer-origin">to ${escapeHtml(formatDisplayDate(rec.returnDate))}</span>
                                            </div>
                                        </td>
                                        <td>
                                            <div class="customer-cell">
                                                <span class="customer-name${guide.isDeleted ? ' text-muted-italic' : ''}">${escapeHtml(guide.fullName)}</span>
                                                <span class="customer-origin">${escapeHtml(guide.isDeleted ? 'Missing record' : guide.availability)}</span>
                                            </div>
                                        </td>
                                        <td>${renderCapacityMini(rec)}</td>
                                        <td><span class="status-badge ${statusClass(rec.status)}">${escapeHtml(rec.status)}</span></td>
                                        <td class="col-right">
                                            <div class="table-actions">
                                                <button type="button" class="table-action-btn" data-sched-action="view" data-id="${escapeHtml(rec.id)}" title="View Details" aria-label="View schedule ${escapeHtml(rec.id)}">
                                                    ${iconSvg('eye')}
                                                </button>
                                                <button type="button" class="table-action-btn" data-sched-action="edit" data-id="${escapeHtml(rec.id)}" title="Edit" aria-label="Edit schedule ${escapeHtml(rec.id)}">
                                                    ${iconSvg('edit')}
                                                </button>
                                                <button type="button" class="table-action-btn table-action-danger" data-sched-action="delete" data-id="${escapeHtml(rec.id)}" title="Delete" aria-label="Delete schedule ${escapeHtml(rec.id)}">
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

    function renderAgendaCardsView(records) {
        if (!records.length) return renderEmptyState();

        /* Group chronologically by departure month for a calendar-friendly view */
        const groups = [];
        records.forEach((rec) => {
            const label = formatMonthHeading(rec.departureDate);
            let group = groups.find((g) => g.label === label);
            if (!group) {
                group = { label, items: [] };
                groups.push(group);
            }
            group.items.push(rec);
        });

        return groups
            .map(
                (group) => `
                    <div class="agenda-month-group">
                        <div class="agenda-month-heading">
                            <span>${escapeHtml(group.label)}</span>
                            <small>${group.items.length} departure${group.items.length === 1 ? '' : 's'}</small>
                        </div>
                        <div class="sched-cards-grid">
                            ${group.items
                                .map((rec) => {
                                    const pkg = resolvePackage(rec.packageId);
                                    const dests = resolveDestinationsForPackage(pkg);
                                    const guide = resolveGuide(rec.guideId);
                                    const depDay = rec.departureDate.slice(8, 10) || '--';
                                    const depMon = formatDisplayDate(rec.departureDate).split(' ')[0] || '';
                                    return `
                                        <article class="card sched-card" data-sched-id="${escapeHtml(rec.id)}">
                                            <div class="sched-card-header">
                                                <div class="sched-date-badge" aria-hidden="true">
                                                    <strong>${escapeHtml(depDay)}</strong>
                                                    <span>${escapeHtml(depMon)}</span>
                                                </div>
                                                <div class="sched-card-title-group">
                                                    <div class="guide-badges-inline">
                                                        <span class="ref-code">${escapeHtml(rec.id)}</span>
                                                        <span class="status-badge ${statusClass(rec.status)}">${escapeHtml(rec.status)}</span>
                                                    </div>
                                                    <h3 class="sched-card-title">${escapeHtml(pkg.name)}</h3>
                                                    <span class="guide-exp-text">${escapeHtml(formatDisplayDate(rec.departureDate))} &rarr; ${escapeHtml(formatDisplayDate(rec.returnDate))}</span>
                                                </div>
                                            </div>

                                            <div class="dest-ref-list dest-ref-compact">
                                                ${renderDestinationChips(dests)}
                                            </div>

                                            <div class="sched-guide-line">
                                                ${iconSvg('guides')}
                                                <span><strong>Guide:</strong> ${escapeHtml(guide.fullName)}</span>
                                            </div>

                                            ${renderCapacityMini(rec)}

                                            <div class="card-actions-row">
                                                <button type="button" class="action-chip" data-sched-action="view" data-id="${escapeHtml(rec.id)}">
                                                    ${iconSvg('eye')}
                                                    <span>View</span>
                                                </button>
                                                <button type="button" class="action-chip" data-sched-action="edit" data-id="${escapeHtml(rec.id)}">
                                                    ${iconSvg('edit')}
                                                    <span>Edit</span>
                                                </button>
                                                <button type="button" class="action-chip action-chip-danger" data-sched-action="delete" data-id="${escapeHtml(rec.id)}">
                                                    ${iconSvg('trash')}
                                                    <span>Delete</span>
                                                </button>
                                            </div>
                                        </article>
                                    `;
                                })
                                .join('')}
                        </div>
                    </div>
                `
            )
            .join('');
    }

    function renderListing() {
        const container = document.getElementById('schedListingContainer');
        const resultsText = document.getElementById('schedResultsText');
        if (!container) return;

        const filtered = getFilteredRecords();
        if (resultsText) {
            const total = state.records.length;
            resultsText.textContent = hasActiveFilters()
                ? `Showing ${filtered.length} of ${total} schedule${total === 1 ? '' : 's'}`
                : `Showing all ${total} schedule${total === 1 ? '' : 's'}`;
        }

        container.innerHTML =
            state.viewMode === 'cards' ? renderAgendaCardsView(filtered) : renderTableView(filtered);
    }

    function render() {
        if (!dom.root) return;
        if (!dom.root.querySelector('#schedListingContainer')) {
            buildPageShell();
        }
        renderStatsCards();
        syncFilterControls();
        renderListing();
    }

    function refresh() {
        if (dom.root && !dom.root.hidden) {
            render();
        }
        if (state.activeModalId === dom.detailModal.id && state.viewingId) {
            populateDetailModal(state.viewingId);
        }
        if (state.activeModalId === dom.formModal.id) {
            populatePackageSelect(dom.packageSelect.value);
            populateGuideSelect(dom.guideSelect.value, state.editingId);
            updatePackagePreview();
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
        [dom.formModal, dom.detailModal, dom.deleteModal].forEach((m) => {
            if (m && !m.hidden) closeModal(m.id, skipFocusRestore);
        });
    }

    /* ----------------------------------------------------------------------
       Form Controls: Package Preview, Guide Availability, Capacity Meter
       ---------------------------------------------------------------------- */
    function populatePackageSelect(selectedId) {
        const packages = getPackages();
        const existingIds = new Set(packages.map((p) => p.id));

        let html = '<option value="">Select a tour package...</option>';
        html += packages
            .map(
                (p) =>
                    `<option value="${escapeHtml(p.id)}"${p.id === selectedId ? ' selected' : ''}>${escapeHtml(p.name)} (${p.durationDays}d &middot; ${escapeHtml(p.status)})</option>`
            )
            .join('');

        if (selectedId && !existingIds.has(selectedId)) {
            html += `<option value="${escapeHtml(selectedId)}" selected>Removed Package (${escapeHtml(selectedId)})</option>`;
        }
        dom.packageSelect.innerHTML = html;
    }

    function populateGuideSelect(currentGuideId, excludeScheduleId) {
        const guides = getGuides();
        const dep = dom.departureInput.value;
        const ret = dom.returnInput.value;
        const editingRecord = excludeScheduleId ? state.records.find((r) => r.id === excludeScheduleId) : null;
        const originalGuideId = editingRecord ? editingRecord.guideId : null;

        let html = '<option value="">Select an active, available guide...</option>';
        let selectableCount = 0;

        guides.forEach((g) => {
            const isCurrentlyAssigned = Boolean(originalGuideId && g.id === originalGuideId);
            const isEligible = g.status === 'Active' && g.availability === 'Available';
            const conflict = findGuideOverlap(g.id, dep, ret, excludeScheduleId);

            if (!isEligible && !isCurrentlyAssigned) {
                /* Disabled hint so admins see why guide cannot be assigned */
                const reason = g.status !== 'Active' ? 'Inactive' : g.availability;
                html += `<option value="${escapeHtml(g.id)}" disabled>${escapeHtml(g.fullName)} — ${escapeHtml(reason)} (not assignable)</option>`;
                return;
            }

            if (conflict && !isCurrentlyAssigned) {
                html += `<option value="${escapeHtml(g.id)}"${g.id === currentGuideId ? ' selected' : ''}>${escapeHtml(g.fullName)} — Conflict: ${escapeHtml(conflict.id)}</option>`;
                selectableCount++;
                return;
            }

            const suffix = isCurrentlyAssigned && !isEligible ? ` (Currently assigned · ${g.availability})` : ` (${g.availability})`;
            html += `<option value="${escapeHtml(g.id)}"${g.id === currentGuideId ? ' selected' : ''}>${escapeHtml(g.fullName)}${escapeHtml(suffix)}</option>`;
            selectableCount++;
        });

        if (currentGuideId && !guides.some((g) => g.id === currentGuideId)) {
            html += `<option value="${escapeHtml(currentGuideId)}" selected>Removed Guide (${escapeHtml(currentGuideId)})</option>`;
        }

        if (!guides.length) {
            html += '<option value="" disabled>No guides found in Tour Guides</option>';
        } else if (selectableCount === 0) {
            html += '<option value="" disabled>No active &amp; available guides right now</option>';
        }

        dom.guideSelect.innerHTML = html;
    }

    function updatePackagePreview() {
        const pkgId = dom.packageSelect.value;
        if (!pkgId) {
            dom.packagePreview.hidden = true;
            return;
        }
        const pkg = resolvePackage(pkgId);
        const dests = resolveDestinationsForPackage(pkg);
        dom.packagePreview.hidden = false;
        dom.previewDestinations.innerHTML = renderDestinationChips(dests);
        dom.previewDuration.textContent = pkg.durationDays ? `${pkg.durationDays} day${pkg.durationDays === 1 ? '' : 's'}` : '—';
        dom.previewCapacity.textContent = pkg.maxParticipants ? `${pkg.maxParticipants} max` : '—';
    }

    function updateCapacityPreview() {
        const cap = Number(dom.capacityInput.value) || 0;
        const booked = Number(dom.bookedInput.value) || 0;
        const open = cap - booked;
        const pct = cap > 0 ? Math.max(0, Math.min(100, Math.round((booked / cap) * 100))) : 0;

        dom.availableSpaces.textContent = cap > 0 ? (open < 0 ? `${open} (over capacity)` : String(open)) : '0';
        dom.availableSpaces.className = open < 0 ? 'seats-over' : (open === 0 ? 'seats-full' : 'seats-open');
        dom.capacityRatio.textContent = `${booked} / ${cap} booked`;
        dom.capacityBar.setAttribute('aria-valuenow', String(pct));
        dom.capacityBarFill.style.width = `${pct}%`;
        dom.capacityBarFill.classList.toggle('is-full', open <= 0 && cap > 0);
        dom.capacityBarFill.classList.toggle('is-high', open > 0 && pct >= 75);
    }

    function updateSuggestedStatus(applyToDropdown) {
        const dep = dom.departureInput.value;
        const ret = dom.returnInput.value;
        if (!dep || !ret || ret < dep) {
            dom.suggestedStatusHint.textContent = 'Select valid departure and return dates';
            return;
        }
        const suggested = deriveStatusFromDates(dep, ret);
        dom.suggestedStatusHint.textContent = `Date-based default: ${suggested}`;
        if (applyToDropdown && !state.manualStatusTouched) {
            dom.statusSelect.value = suggested;
        }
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
        clearFieldError(dom.packageSelect, 'schedPackageError');
        clearFieldError(dom.departureInput, 'schedDepartureError');
        clearFieldError(dom.returnInput, 'schedReturnError');
        clearFieldError(dom.guideSelect, 'schedGuideError');
        clearFieldError(dom.capacityInput, 'schedCapacityError');
        clearFieldError(dom.bookedInput, 'schedBookedError');
    }

    function validateForm() {
        clearAllFormErrors();
        let firstInvalid = null;

        const packageId = dom.packageSelect.value.trim();
        const departureDate = dom.departureInput.value;
        const returnDate = dom.returnInput.value;
        const guideId = dom.guideSelect.value.trim();
        const capRaw = dom.capacityInput.value;
        const bookedRaw = dom.bookedInput.value;
        const maxParticipants = capRaw === '' ? NaN : Number(capRaw);
        const bookedParticipants = bookedRaw === '' ? NaN : Number(bookedRaw);
        const status = VALID_STATUS.includes(dom.statusSelect.value) ? dom.statusSelect.value : 'Upcoming';

        if (!packageId) {
            setFieldError(dom.packageSelect, 'schedPackageError', 'Select an existing tour package.');
            firstInvalid = firstInvalid || dom.packageSelect;
        }

        if (!departureDate) {
            setFieldError(dom.departureInput, 'schedDepartureError', 'Choose a departure date.');
            firstInvalid = firstInvalid || dom.departureInput;
        }

        if (!returnDate) {
            setFieldError(dom.returnInput, 'schedReturnError', 'Choose a return date.');
            firstInvalid = firstInvalid || dom.returnInput;
        } else if (departureDate && returnDate < departureDate) {
            setFieldError(dom.returnInput, 'schedReturnError', 'Return date cannot be earlier than departure date.');
            firstInvalid = firstInvalid || dom.returnInput;
        }

        const editingRecord = state.editingId ? state.records.find((r) => r.id === state.editingId) : null;
        if (!guideId) {
            setFieldError(dom.guideSelect, 'schedGuideError', 'Assign an active and available tour guide.');
            firstInvalid = firstInvalid || dom.guideSelect;
        } else {
            const guide = window.TourGuidesModule && window.TourGuidesModule.getById(guideId);
            const keepingSameGuide = Boolean(editingRecord && editingRecord.guideId === guideId);

            if (!guide) {
                if (!keepingSameGuide) {
                    setFieldError(dom.guideSelect, 'schedGuideError', 'Selected guide does not exist.');
                    firstInvalid = firstInvalid || dom.guideSelect;
                }
            } else if (!keepingSameGuide && (guide.status !== 'Active' || guide.availability !== 'Available')) {
                setFieldError(
                    dom.guideSelect,
                    'schedGuideError',
                    `${guide.fullName} is currently ${guide.status !== 'Active' ? 'Inactive' : guide.availability} and cannot be newly assigned.`
                );
                firstInvalid = firstInvalid || dom.guideSelect;
            }

            if (status !== 'Cancelled' && departureDate && returnDate && returnDate >= departureDate) {
                const overlap = findGuideOverlap(guideId, departureDate, returnDate, state.editingId);
                if (overlap) {
                    setFieldError(
                        dom.guideSelect,
                        'schedGuideError',
                        `Guide overlap detected with ${overlap.id} (${formatDisplayDate(overlap.departureDate)} – ${formatDisplayDate(overlap.returnDate)}). Choose another guide or adjust dates.`
                    );
                    firstInvalid = firstInvalid || dom.guideSelect;
                }
            }
        }

        if (!Number.isInteger(maxParticipants) || maxParticipants < 1 || maxParticipants > 200) {
            setFieldError(dom.capacityInput, 'schedCapacityError', 'Capacity must be a whole number between 1 and 200.');
            firstInvalid = firstInvalid || dom.capacityInput;
        } else if (editingRecord && maxParticipants < (Number(editingRecord.bookedParticipants) || 0)) {
            setFieldError(
                dom.capacityInput,
                'schedCapacityError',
                `Capacity (${maxParticipants}) cannot be lower than already booked participants (${editingRecord.bookedParticipants}).`
            );
            firstInvalid = firstInvalid || dom.capacityInput;
        }

        /* When BookingsModule is active, bookedParticipants is strictly derived from valid bookings */
        const lockedBookedCount = editingRecord
            ? Math.max(0, Number(editingRecord.bookedParticipants) || 0)
            : 0;
        const effectiveBooked = window.BookingsModule ? lockedBookedCount : bookedParticipants;

        if (!window.BookingsModule) {
            if (!Number.isInteger(effectiveBooked) || effectiveBooked < 0) {
                setFieldError(dom.bookedInput, 'schedBookedError', 'Booked participants cannot be negative.');
                firstInvalid = firstInvalid || dom.bookedInput;
            } else if (Number.isInteger(maxParticipants) && effectiveBooked > maxParticipants) {
                setFieldError(
                    dom.bookedInput,
                    'schedBookedError',
                    `Booked participants (${effectiveBooked}) cannot exceed capacity (${maxParticipants}).`
                );
                firstInvalid = firstInvalid || dom.bookedInput;
            }
        }

        if (firstInvalid && typeof firstInvalid.focus === 'function') {
            firstInvalid.focus();
            return null;
        }

        return {
            packageId,
            departureDate,
            returnDate,
            guideId,
            maxParticipants,
            bookedParticipants: effectiveBooked,
            status,
            notes: dom.notesInput.value.trim()
        };
    }

    /* ----------------------------------------------------------------------
       CRUD Modal Openers & Handlers
       ---------------------------------------------------------------------- */
    function openAddModal() {
        state.editingId = null;
        state.manualStatusTouched = false;
        dom.form.reset();
        clearAllFormErrors();
        dom.idInput.value = '';
        dom.formEyebrow.textContent = 'New Schedule';
        dom.formTitle.textContent = 'Create Tour Schedule';
        dom.saveBtn.textContent = 'Save Schedule';

        const defaultDeparture = addDaysIso(todayIso(), 14);
        dom.departureInput.value = defaultDeparture;
        dom.returnInput.value = addDaysIso(defaultDeparture, 4);
        dom.capacityInput.value = '12';
        dom.bookedInput.value = '0';

        populatePackageSelect('');
        populateGuideSelect('', null);
        updatePackagePreview();
        updateSuggestedStatus(true);
        updateCapacityPreview();
        openModal(dom.formModal, dom.packageSelect);
    }

    function openEditModal(id) {
        const rec = state.records.find((r) => r.id === id);
        if (!rec) return;

        state.editingId = rec.id;
        state.manualStatusTouched = true; // Preserve saved status on edit unless user changes it
        dom.form.reset();
        clearAllFormErrors();
        dom.idInput.value = rec.id;
        dom.formEyebrow.textContent = `Edit ${rec.id}`;
        dom.formTitle.textContent = `Update Schedule ${rec.id}`;
        dom.saveBtn.textContent = 'Save Changes';

        dom.departureInput.value = rec.departureDate;
        dom.returnInput.value = rec.returnDate;
        dom.capacityInput.value = rec.maxParticipants;
        dom.bookedInput.value = rec.bookedParticipants;
        dom.statusSelect.value = rec.status;
        dom.notesInput.value = rec.notes || '';

        populatePackageSelect(rec.packageId);
        populateGuideSelect(rec.guideId, rec.id);
        updatePackagePreview();
        updateSuggestedStatus(false);
        updateCapacityPreview();
        openModal(dom.formModal, dom.packageSelect);
    }

    function populateDetailModal(id) {
        const rec = state.records.find((r) => r.id === id);
        if (!rec) return false;

        const pkg = resolvePackage(rec.packageId);
        const dests = resolveDestinationsForPackage(pkg);
        const guide = resolveGuide(rec.guideId);
        const open = availableSpaces(rec);

        dom.detailIdCode.textContent = rec.id;
        dom.detailStatus.textContent = rec.status;
        dom.detailStatus.className = `status-badge ${statusClass(rec.status)}`;
        dom.detailTitle.textContent = pkg.name;
        dom.detailDates.textContent = `${formatDisplayDate(rec.departureDate)} — ${formatDisplayDate(rec.returnDate)}`;
        dom.detailStatusSelect.value = rec.status;
        dom.detailSuggested.textContent = `Suggested from dates: ${deriveStatusFromDates(rec.departureDate, rec.returnDate)}`;

        dom.detailDeparture.textContent = formatDisplayDate(rec.departureDate);
        dom.detailReturn.textContent = formatDisplayDate(rec.returnDate);
        dom.detailCapacity.textContent = `${rec.bookedParticipants} / ${rec.maxParticipants} booked`;
        dom.detailAvailable.textContent = `${open} space${open === 1 ? '' : 's'}`;
        dom.detailDestinations.innerHTML = renderDestinationChips(dests);
        dom.detailNotes.textContent = rec.notes || 'No special departure notes recorded.';
        dom.detailCreated.textContent = formatDisplayDate(rec.createdDate);

        dom.detailGuideCard.innerHTML = guide.isDeleted
            ? '<span class="dest-ref-chip dest-ref-deleted">Assigned guide record was removed</span>'
            : `
                <div class="sched-guide-card-row">
                    <div>
                        <strong>${escapeHtml(guide.fullName)}</strong>
                        <span class="customer-origin">${escapeHtml(guide.email)} &middot; ${escapeHtml(guide.phone)}</span>
                    </div>
                    <span class="status-badge ${guide.status === 'Active' ? 'status-confirmed' : 'status-inactive'}">${escapeHtml(guide.availability)}</span>
                </div>
            `;
        return true;
    }

    function openDetailModal(id) {
        if (!populateDetailModal(id)) return;
        state.viewingId = id;
        openModal(dom.detailModal, dom.detailEditBtn);
    }

    function openDeleteModal(id) {
        const rec = state.records.find((r) => r.id === id);
        if (!rec) return;
        state.deletingId = rec.id;
        dom.deleteTargetName.textContent = rec.id;
        openModal(dom.deleteModal, dom.confirmDeleteBtn);
    }

    function handleQuickStatusChange(id, nextStatus) {
        if (!VALID_STATUS.includes(nextStatus)) return;
        const rec = state.records.find((r) => r.id === id);
        if (!rec || rec.status === nextStatus) return;

        if (nextStatus !== 'Cancelled') {
            const overlap = findGuideOverlap(rec.guideId, rec.departureDate, rec.returnDate, rec.id);
            if (overlap) {
                notify(
                    'Status Change Blocked',
                    `Re-activating ${rec.id} conflicts with ${overlap.id} for the same guide. Edit dates or reassign guide first.`
                );
                populateDetailModal(id);
                return;
            }
        }

        rec.status = nextStatus;
        saveRecords();
        syncGuideAvailabilityAfterChange([rec.guideId]);
        render();
        populateDetailModal(id);
        notify('Schedule Status Updated', `${rec.id} is now marked as ${nextStatus}.`);
    }

    function handleFormSubmit(e) {
        e.preventDefault();
        const payload = validateForm();
        if (!payload) return;

        if (state.editingId) {
            const idx = state.records.findIndex((r) => r.id === state.editingId);
            if (idx !== -1) {
                const previousGuideId = state.records[idx].guideId;
                state.records[idx] = {
                    ...state.records[idx],
                    ...payload
                };
                saveRecords();
                syncGuideAvailabilityAfterChange([previousGuideId, payload.guideId]);
                closeModal(dom.formModal.id);
                render();
                notify('Schedule Updated', `${state.records[idx].id} was updated in localStorage.`);
            }
        } else {
            const newRecord = {
                id: generateScheduleId(),
                ...payload,
                createdDate: todayIso()
            };
            state.records.push(newRecord);
            saveRecords();
            syncGuideAvailabilityAfterChange([newRecord.guideId]);
            closeModal(dom.formModal.id);
            render();
            notify('Schedule Created', `${newRecord.id} was saved to localStorage.`);
        }
        state.editingId = null;
    }

    function handleConfirmDelete() {
        if (!state.deletingId) return;
        const target = state.records.find((r) => r.id === state.deletingId);
        if (!target) {
            closeModal(dom.deleteModal.id);
            return;
        }
        /* Protect against unsafe deletion of schedules referenced by active bookings */
        if (
            window.BookingsModule &&
            typeof window.BookingsModule.getBlockingBookingsForSchedule === 'function'
        ) {
            const blockers = window.BookingsModule.getBlockingBookingsForSchedule(target.id);
            if (blockers.length) {
                closeModal(dom.deleteModal.id);
                notify(
                    'Cannot Delete Schedule With Active Bookings',
                    `${target.id} has ${blockers.length} active booking${blockers.length === 1 ? '' : 's'} (${blockers.map((b) => b.id).join(', ')}). Cancel or delete those bookings first.`
                );
                return;
            }
        }
        state.records = state.records.filter((r) => r.id !== state.deletingId);
        state.deletingId = null;
        saveRecords();
        syncGuideAvailabilityAfterChange([target.guideId]);
        closeModal(dom.deleteModal.id);
        render();
        notify('Schedule Deleted', `${target.id} was removed from browser localStorage.`);
    }

    /* ----------------------------------------------------------------------
       Event Wiring
       ---------------------------------------------------------------------- */
    function clearAllFilters() {
        state.searchQuery = '';
        state.statusFilter = 'all';
        state.dateFilter = '';
        syncFilterControls();
        renderListing();
    }

    function bindPageEvents() {
        const addBtn = document.getElementById('schedAddBtn');
        const resetBtn = document.getElementById('schedResetDemoBtn');
        const searchInput = document.getElementById('schedSearchInput');
        const searchClear = document.getElementById('schedSearchClearBtn');
        const statusSelect = document.getElementById('schedStatusFilter');
        const dateInput = document.getElementById('schedDateFilter');
        const clearBtn = document.getElementById('schedClearFiltersBtn');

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
                state.statusFilter = e.target.value;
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
            if (e.target.closest('[data-sched-home]')) {
                if (typeof state.navigateToDashboard === 'function') state.navigateToDashboard();
                return;
            }
            const viewBtn = e.target.closest('[data-sched-view-mode]');
            if (viewBtn) {
                saveViewMode(viewBtn.getAttribute('data-sched-view-mode'));
                syncFilterControls();
                renderListing();
                return;
            }
            const actionBtn = e.target.closest('[data-sched-action]');
            if (actionBtn) {
                const action = actionBtn.getAttribute('data-sched-action');
                const id = actionBtn.getAttribute('data-id');
                if (action === 'view') openDetailModal(id);
                else if (action === 'edit') openEditModal(id);
                else if (action === 'delete') openDeleteModal(id);
                return;
            }
            if (e.target.closest('[data-sched-empty-clear]')) clearAllFilters();
            else if (e.target.closest('[data-sched-empty-add]')) openAddModal();
            else if (e.target.closest('[data-sched-empty-reset]')) resetDemoData();
        });
    }

    function bindModalEvents() {
        document.querySelectorAll('[data-sched-modal-close]').forEach((btn) => {
            btn.addEventListener('click', () => closeModal(btn.getAttribute('data-sched-modal-close')));
        });

        [dom.formModal, dom.detailModal, dom.deleteModal].forEach((modal) => {
            if (!modal) return;
            modal.addEventListener('click', (e) => {
                if (e.target === modal) closeModal(modal.id);
            });
        });

        dom.form.addEventListener('submit', handleFormSubmit);

        /* Package selection auto-populates destinations, return date, and default capacity */
        dom.packageSelect.addEventListener('change', () => {
            clearFieldError(dom.packageSelect, 'schedPackageError');
            updatePackagePreview();
            const pkg = dom.packageSelect.value ? resolvePackage(dom.packageSelect.value) : null;
            if (pkg && !pkg.isDeleted) {
                if (pkg.maxParticipants > 0 && !state.editingId) {
                    dom.capacityInput.value = pkg.maxParticipants;
                }
                if (pkg.durationDays > 0 && dom.departureInput.value) {
                    dom.returnInput.value = addDaysIso(dom.departureInput.value, pkg.durationDays - 1);
                }
                updateSuggestedStatus(true);
                updateCapacityPreview();
                populateGuideSelect(dom.guideSelect.value, state.editingId);
            }
        });

        dom.departureInput.addEventListener('change', () => {
            clearFieldError(dom.departureInput, 'schedDepartureError');
            const pkg = dom.packageSelect.value ? resolvePackage(dom.packageSelect.value) : null;
            if (pkg && !pkg.isDeleted && pkg.durationDays > 0 && dom.departureInput.value) {
                dom.returnInput.value = addDaysIso(dom.departureInput.value, pkg.durationDays - 1);
            }
            updateSuggestedStatus(true);
            populateGuideSelect(dom.guideSelect.value, state.editingId);
        });

        dom.returnInput.addEventListener('change', () => {
            clearFieldError(dom.returnInput, 'schedReturnError');
            updateSuggestedStatus(true);
            populateGuideSelect(dom.guideSelect.value, state.editingId);
        });

        dom.guideSelect.addEventListener('change', () => clearFieldError(dom.guideSelect, 'schedGuideError'));
        dom.statusSelect.addEventListener('change', () => {
            state.manualStatusTouched = true;
        });

        dom.capacityInput.addEventListener('input', () => {
            clearFieldError(dom.capacityInput, 'schedCapacityError');
            clearFieldError(dom.bookedInput, 'schedBookedError');
            updateCapacityPreview();
        });
        dom.bookedInput.addEventListener('input', () => {
            clearFieldError(dom.bookedInput, 'schedBookedError');
            updateCapacityPreview();
        });

        dom.detailStatusSelect.addEventListener('change', (e) => {
            if (state.viewingId) handleQuickStatusChange(state.viewingId, e.target.value);
        });

        dom.detailEditBtn.addEventListener('click', () => {
            const id = state.viewingId;
            closeModal(dom.detailModal.id, true);
            if (id) openEditModal(id);
        });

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

    /* Synchronize bookedParticipants strictly from valid bookings (prevents manual drift) */
    function syncBookedCounts(countsByScheduleId) {
        if (!countsByScheduleId || typeof countsByScheduleId !== 'object') return;
        let changed = false;
        state.records.forEach((rec) => {
            const nextCount = Math.max(0, Number(countsByScheduleId[rec.id]) || 0);
            if (rec.bookedParticipants !== nextCount) {
                rec.bookedParticipants = nextCount;
                changed = true;
            }
        });
        if (changed) {
            saveRecords();
            if (dom.root && !dom.root.hidden) render();
            if (state.activeModalId === dom.detailModal.id && state.viewingId) {
                populateDetailModal(state.viewingId);
            }
        }
    }

    /* ----------------------------------------------------------------------
       Public Module Interface
       ---------------------------------------------------------------------- */
    window.TourSchedulesModule = {
        init(options) {
            if (options) {
                state.onDataChange = options.onDataChange || null;
                state.showToast = options.showToast || null;
                state.navigateToDashboard = options.navigateToDashboard || null;
            }
            loadViewMode();
            loadRecords();
            bindModalEvents();
            if (typeof state.onDataChange === 'function') {
                state.onDataChange(getStats());
            }
        },
        render,
        refresh,
        getStats,
        getRecords() {
            return state.records.map((r) => ({ ...r }));
        },
        getById(id) {
            const match = state.records.find((r) => r.id === id);
            return match ? { ...match } : null;
        },
        syncBookedCounts,
        updateStatus: handleQuickStatusChange,
        getBlockingSchedulesForPackage,
        getBlockingSchedulesForGuide,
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
