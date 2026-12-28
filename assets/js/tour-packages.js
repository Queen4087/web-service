/* ==========================================================================
   GROUP 5 TOUR MANAGEMENT — TOUR PACKAGES MANAGEMENT MODULE (MILESTONE 3)
   Frontend-only CRUD prototype persisted in localStorage (g5-tour-packages-v1).
   References DestinationsModule by destination ID ONLY — zero duplication.
   No PHP, MySQL, or REST API calls are active yet.
   ========================================================================== */

(function () {
    'use strict';

    const data = window.TOUR_DATA;
    if (!data) return;

    const STORAGE_KEYS = {
        records: 'g5-tour-packages-v1',
        viewMode: 'g5-tour-packages-view'
    };

    const MAX_UPLOAD_BYTES = 1.5 * 1024 * 1024; // 1.5 MB limit for localStorage safety

    /* Module UI & data state */
    const state = {
        records: [],
        searchQuery: '',
        statusFilter: 'all',
        durationFilter: 'all',
        viewMode: 'grid',
        editingId: null,
        deletingId: null,
        viewingId: null,
        activeModalId: null,
        lastFocusedEl: null,
        draftItinerary: [],
        selectedDestIds: [],
        onDataChange: null,
        showToast: null,
        navigateToDashboard: null
    };

    /* Cached DOM references */
    const dom = {
        root: document.getElementById('tourPackagesView'),
        formModal: document.getElementById('packageFormModal'),
        form: document.getElementById('packageForm'),
        formEyebrow: document.getElementById('pkgFormEyebrow'),
        formTitle: document.getElementById('pkgFormModalTitle'),
        saveBtn: document.getElementById('pkgSaveBtn'),
        idInput: document.getElementById('pkgIdInput'),
        nameInput: document.getElementById('pkgNameInput'),
        statusInput: document.getElementById('pkgStatusInput'),
        durationInput: document.getElementById('pkgDurationInput'),
        priceInput: document.getElementById('pkgPriceInput'),
        capacityInput: document.getElementById('pkgCapacityInput'),
        shortDescInput: document.getElementById('pkgShortDescInput'),
        shortDescCount: document.getElementById('pkgShortDescCount'),
        fullDescInput: document.getElementById('pkgFullDescInput'),
        destCheckboxes: document.getElementById('pkgDestinationCheckboxes'),
        destSelectedCount: document.getElementById('pkgDestSelectedCount'),
        imagePreview: document.getElementById('pkgImagePreview'),
        imageValueInput: document.getElementById('pkgImageValueInput'),
        imageFileInput: document.getElementById('pkgImageFileInput'),
        presetThumbs: document.getElementById('pkgPresetThumbs'),
        uploadHint: document.getElementById('pkgUploadHint'),
        itineraryList: document.getElementById('pkgItineraryList'),
        addItineraryDayBtn: document.getElementById('pkgAddItineraryDayBtn'),
        detailModal: document.getElementById('packageDetailModal'),
        detailImage: document.getElementById('pkgDetailImage'),
        detailStatus: document.getElementById('pkgDetailStatus'),
        detailDurationChip: document.getElementById('pkgDetailDurationChip'),
        detailPriceChip: document.getElementById('pkgDetailPriceChip'),
        detailTitle: document.getElementById('pkgDetailTitle'),
        detailSummaryLine: document.getElementById('pkgDetailSummaryLine'),
        detailDuration: document.getElementById('pkgDetailDuration'),
        detailPrice: document.getElementById('pkgDetailPrice'),
        detailCapacity: document.getElementById('pkgDetailCapacity'),
        detailCreated: document.getElementById('pkgDetailCreated'),
        detailDestinations: document.getElementById('pkgDetailDestinations'),
        detailFullDesc: document.getElementById('pkgDetailFullDesc'),
        detailItinerary: document.getElementById('pkgDetailItinerary'),
        detailId: document.getElementById('pkgDetailId'),
        detailEditBtn: document.getElementById('pkgDetailEditBtn'),
        deleteModal: document.getElementById('packageDeleteModal'),
        deleteTargetName: document.getElementById('pkgDeleteTargetName'),
        confirmDeleteBtn: document.getElementById('pkgConfirmDeleteBtn')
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
        if (typeof state.showToast === 'function') {
            state.showToast(title, message);
        }
    }

    function generateId(name) {
        const slug = String(name || 'package')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '')
            .slice(0, 24) || 'tour';
        const suffix = Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 4);
        return `pkg-${slug}-${suffix}`;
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

    function formatCurrency(amount) {
        const num = Number(amount) || 0;
        return `$${num.toLocaleString('en-US')}`;
    }

    function statusClass(status) {
        if (status === 'Active') return 'status-confirmed';
        if (status === 'Draft') return 'status-draft';
        return 'status-inactive';
    }

    /* ----------------------------------------------------------------------
       Live Destination Relationship Helpers (Single Source of Truth)
       ---------------------------------------------------------------------- */
    function getAvailableDestinations() {
        if (window.DestinationsModule && typeof window.DestinationsModule.getRecords === 'function') {
            return window.DestinationsModule.getRecords();
        }
        return [];
    }

    function resolveDestination(destId) {
        if (!destId) return null;
        if (window.DestinationsModule && typeof window.DestinationsModule.getById === 'function') {
            const match = window.DestinationsModule.getById(destId);
            if (match) {
                return {
                    id: match.id,
                    name: match.name,
                    region: match.region,
                    status: match.status,
                    isDeleted: false
                };
            }
        }
        return {
            id: destId,
            name: 'Removed Destination',
            region: 'No longer available',
            status: 'Deleted',
            isDeleted: true
        };
    }

    function renderDestinationChips(destIds, compact) {
        if (!Array.isArray(destIds) || !destIds.length) {
            return '<span class="dest-ref-chip dest-ref-deleted">No destination linked</span>';
        }
        const resolved = destIds.map(resolveDestination).filter(Boolean);
        return resolved
            .map((dest) => {
                if (dest.isDeleted) {
                    return `<span class="dest-ref-chip dest-ref-deleted" title="Referenced destination ID (${escapeHtml(dest.id)}) was deleted">${escapeHtml(dest.name)}</span>`;
                }
                const title = compact ? `${dest.name} (${dest.region})` : `${dest.name} — ${dest.region}`;
                return `<span class="dest-ref-chip" title="${escapeHtml(title)}">${escapeHtml(dest.name)}</span>`;
            })
            .join('');
    }

    /* ----------------------------------------------------------------------
       localStorage Persistence
       ---------------------------------------------------------------------- */
    function cloneSeedRecords() {
        return (data.tourPackageRecords || []).map((pkg) => ({
            ...pkg,
            destinationIds: Array.isArray(pkg.destinationIds) ? [...pkg.destinationIds] : [],
            itinerary: Array.isArray(pkg.itinerary)
                ? pkg.itinerary.map((day) => ({ ...day }))
                : []
        }));
    }

    function loadRecords() {
        try {
            const raw = localStorage.getItem(STORAGE_KEYS.records);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) {
                    state.records = parsed;
                    return;
                }
            }
        } catch (err) {
            /* Fall back to seeded packages */
        }
        state.records = cloneSeedRecords();
        saveRecords();
    }

    function saveRecords() {
        try {
            localStorage.setItem(STORAGE_KEYS.records, JSON.stringify(state.records));
        } catch (err) {
            notify(
                'Browser Storage Limit Reached',
                'Could not persist to localStorage (try a smaller cover image). Changes remain in memory for this session.'
            );
        }
        if (typeof state.onDataChange === 'function') {
            state.onDataChange(getStats());
        }
    }

    function loadViewMode() {
        try {
            const saved = localStorage.getItem(STORAGE_KEYS.viewMode);
            if (saved === 'grid' || saved === 'table') {
                state.viewMode = saved;
            }
        } catch (err) {
            /* Ignore storage errors */
        }
    }

    function saveViewMode(mode) {
        state.viewMode = mode === 'table' ? 'table' : 'grid';
        try {
            localStorage.setItem(STORAGE_KEYS.viewMode, state.viewMode);
        } catch (err) {
            /* Ignore storage errors */
        }
    }

    function resetDemoData() {
        state.records = cloneSeedRecords();
        state.searchQuery = '';
        state.statusFilter = 'all';
        state.durationFilter = 'all';
        saveRecords();
        render();
        notify('Demo Packages Restored', 'The 4 initial sample tour packages have been restored to localStorage.');
    }

    /* ----------------------------------------------------------------------
       Derived Statistics & Filtering
       ---------------------------------------------------------------------- */
    function getStats() {
        const total = state.records.length;
        const active = state.records.filter((r) => r.status === 'Active').length;
        const draft = state.records.filter((r) => r.status === 'Draft').length;
        const inactive = state.records.filter((r) => r.status === 'Inactive').length;
        return { total, active, draft, inactive };
    }

    function matchesDurationFilter(days) {
        const d = Number(days) || 0;
        if (state.durationFilter === 'short') return d >= 1 && d <= 3;
        if (state.durationFilter === 'medium') return d >= 4 && d <= 6;
        if (state.durationFilter === 'long') return d >= 7;
        return true;
    }

    function getFilteredRecords() {
        const query = state.searchQuery.trim().toLowerCase();
        return state.records.filter((pkg) => {
            if (state.statusFilter !== 'all' && pkg.status !== state.statusFilter) return false;
            if (!matchesDurationFilter(pkg.durationDays)) return false;
            if (!query) return true;

            const nameMatch = pkg.name.toLowerCase().includes(query);
            const descMatch = pkg.shortDescription.toLowerCase().includes(query);
            const destMatch = (pkg.destinationIds || []).some((id) => {
                const resolved = resolveDestination(id);
                return resolved && resolved.name.toLowerCase().includes(query);
            });
            return nameMatch || descMatch || destMatch;
        });
    }

    function hasActiveFilters() {
        return (
            state.searchQuery.trim().length > 0 ||
            state.statusFilter !== 'all' ||
            state.durationFilter !== 'all'
        );
    }

    /* ----------------------------------------------------------------------
       Page Shell & Rendering
       ---------------------------------------------------------------------- */
    function buildPageShell() {
        if (!dom.root) return;

        dom.root.innerHTML = `
            <!-- Tour Packages Page Header -->
            <header class="page-header-card">
                <div class="page-header-copy">
                    <nav class="inline-breadcrumb" aria-label="Tour Packages Breadcrumb">
                        <button type="button" class="crumb-link" data-pkg-home>Dashboard</button>
                        <span class="breadcrumb-sep" aria-hidden="true">/</span>
                        <span class="breadcrumb-current" aria-current="page">Tour Packages</span>
                    </nav>
                    <div class="page-title-row">
                        <h1 class="welcome-title page-title">Tour Packages</h1>
                        <span class="count-pill" id="pkgHeaderCount">0 packages</span>
                    </div>
                    <p class="welcome-subtitle">
                        Curate multi-day Ethiopian itineraries, link live destination records, and manage package pricing and capacity.
                    </p>
                </div>

                <div class="page-header-actions">
                    <button type="button" class="btn btn-secondary btn-sm" id="pkgResetDemoBtn" title="Restore the 4 default sample packages">
                        ${iconSvg('rotateCcw')}
                        <span>Reset Demo</span>
                    </button>
                    <button type="button" class="btn btn-primary" id="pkgAddBtn">
                        ${iconSvg('plus')}
                        <span>Add New Tour Package</span>
                    </button>
                </div>
            </header>

            <!-- Summary Statistics -->
            <section class="stats-grid" id="pkgStatsGrid" aria-label="Tour Packages Summary Statistics"></section>

            <!-- Prototype Storage Banner -->
            <div class="prototype-strip" role="note">
                <span class="prototype-strip-dot" aria-hidden="true"></span>
                <p>
                    <strong>Local Prototype Mode:</strong> Packages store <strong>destination IDs</strong> linked live to Destinations and persist in <code>localStorage</code> (<code>g5-tour-packages-v1</code>). Prices, capacities, and booking counts are fictional demonstration data.
                </p>
            </div>

            <!-- Controls & Listing Card -->
            <section class="card dest-manager-card" aria-label="Tour Packages Directory">
                <div class="dest-toolbar">
                    <label class="dest-search-field" for="pkgSearchInput">
                        ${iconSvg('search')}
                        <input
                            type="search"
                            id="pkgSearchInput"
                            placeholder="Search by package name or destination..."
                            autocomplete="off"
                            aria-label="Search tour packages"
                        >
                        <button type="button" class="search-clear" id="pkgSearchClearBtn" aria-label="Clear package search" hidden>
                            ${iconSvg('x')}
                        </button>
                    </label>

                    <div class="dest-filters">
                        <select id="pkgStatusFilter" class="filter-select" aria-label="Filter by status">
                            <option value="all">All Statuses</option>
                            <option value="Active">Active</option>
                            <option value="Draft">Draft</option>
                            <option value="Inactive">Inactive</option>
                        </select>

                        <select id="pkgDurationFilter" class="filter-select" aria-label="Filter by duration">
                            <option value="all">All Durations</option>
                            <option value="short">1–3 Days</option>
                            <option value="medium">4–6 Days</option>
                            <option value="long">7+ Days</option>
                        </select>

                        <button type="button" class="btn btn-ghost btn-sm" id="pkgClearFiltersBtn" hidden>
                            Clear Filters
                        </button>

                        <div class="view-toggle" role="group" aria-label="Display layout">
                            <button type="button" class="view-toggle-btn" data-pkg-view-mode="grid" aria-pressed="true" aria-label="Grid view" title="Grid view">
                                ${iconSvg('grid')}
                                <span>Grid</span>
                            </button>
                            <button type="button" class="view-toggle-btn" data-pkg-view-mode="table" aria-pressed="false" aria-label="Table view" title="Table view">
                                ${iconSvg('list')}
                                <span>Table</span>
                            </button>
                        </div>
                    </div>
                </div>

                <div class="dest-results-meta">
                    <span id="pkgResultsText">Showing 0 packages</span>
                    <span class="demo-tag">Prices &amp; booking counts are demo data</span>
                </div>

                <div id="pkgListingContainer"></div>
            </section>
        `;

        bindPageEvents();
    }

    function renderStatsCards() {
        const stats = getStats();
        const statsGrid = document.getElementById('pkgStatsGrid');
        const headerCount = document.getElementById('pkgHeaderCount');

        if (headerCount) {
            headerCount.textContent = `${stats.total} package${stats.total === 1 ? '' : 's'}`;
        }
        if (!statsGrid) return;

        const cards = [
            {
                label: 'Total Packages',
                value: stats.total,
                note: 'Demo records stored locally',
                icon: 'packages',
                accent: 'primary'
            },
            {
                label: 'Active Packages',
                value: stats.active,
                note: `${stats.total ? Math.round((stats.active / stats.total) * 100) : 0}% published for booking`,
                icon: 'checkCircle',
                accent: 'gold'
            },
            {
                label: 'Draft Packages',
                value: stats.draft,
                note: 'Itineraries awaiting review',
                icon: 'fileText',
                accent: 'primary'
            },
            {
                label: 'Inactive Packages',
                value: stats.inactive,
                note: stats.inactive === 0 ? 'No paused packages' : 'Paused or seasonal tours',
                icon: 'pauseCircle',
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
        const searchInput = document.getElementById('pkgSearchInput');
        const searchClear = document.getElementById('pkgSearchClearBtn');
        const statusSelect = document.getElementById('pkgStatusFilter');
        const durationSelect = document.getElementById('pkgDurationFilter');
        const clearBtn = document.getElementById('pkgClearFiltersBtn');

        if (searchInput && searchInput.value !== state.searchQuery) {
            searchInput.value = state.searchQuery;
        }
        if (searchClear) {
            searchClear.hidden = state.searchQuery.trim().length === 0;
        }
        if (statusSelect) statusSelect.value = state.statusFilter;
        if (durationSelect) durationSelect.value = state.durationFilter;
        if (clearBtn) clearBtn.hidden = !hasActiveFilters();

        dom.root.querySelectorAll('[data-pkg-view-mode]').forEach((btn) => {
            const active = btn.getAttribute('data-pkg-view-mode') === state.viewMode;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
        });
    }

    function renderEmptyState() {
        if (hasActiveFilters()) {
            return `
                <div class="empty-state dest-empty">
                    <div class="empty-icon">${iconSvg('search')}</div>
                    <h3>No matching tour packages</h3>
                    <p>Try adjusting your search query, status, or duration filter.</p>
                    <button type="button" class="btn btn-secondary btn-sm" data-pkg-empty-clear>Clear All Filters</button>
                </div>
            `;
        }
        return `
            <div class="empty-state dest-empty">
                <div class="empty-icon">${iconSvg('packages')}</div>
                <h3>No tour packages yet</h3>
                <p>Create your first itinerary or restore the 4 sample demonstration packages.</p>
                <div class="empty-actions">
                    <button type="button" class="btn btn-primary btn-sm" data-pkg-empty-add>Add New Tour Package</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-pkg-empty-reset>Restore Demo Data</button>
                </div>
            </div>
        `;
    }

    function renderGridView(records) {
        if (!records.length) return renderEmptyState();

        return `
            <div class="pkg-mgmt-grid">
                ${records
                    .map(
                        (pkg) => `
                            <article class="destination-card dest-mgmt-card pkg-card" data-pkg-id="${escapeHtml(pkg.id)}">
                                <div class="dest-media">
                                    <img src="${escapeHtml(pkg.coverImage)}" alt="${escapeHtml(pkg.name)} cover photograph" loading="lazy">
                                    <span class="dest-category">${pkg.durationDays} day${pkg.durationDays === 1 ? '' : 's'}</span>
                                    <span class="status-badge dest-media-status ${statusClass(pkg.status)}">${escapeHtml(pkg.status)}</span>
                                </div>
                                <div class="dest-body">
                                    <h3 class="dest-name">${escapeHtml(pkg.name)}</h3>
                                    <p class="dest-desc">${escapeHtml(pkg.shortDescription)}</p>

                                    <div class="dest-ref-list dest-ref-compact" aria-label="Included destinations">
                                        ${renderDestinationChips(pkg.destinationIds, true)}
                                    </div>

                                    <div class="pkg-meta-grid">
                                        <div class="pkg-meta-item">
                                            <span class="pkg-meta-label">Price (Demo)</span>
                                            <strong class="pkg-price">${escapeHtml(formatCurrency(pkg.price))}</strong>
                                        </div>
                                        <div class="pkg-meta-item">
                                            <span class="pkg-meta-label">Capacity</span>
                                            <strong>${pkg.maxParticipants} max</strong>
                                        </div>
                                        <div class="pkg-meta-item">
                                            <span class="pkg-meta-label">Bookings (Demo)</span>
                                            <strong>${pkg.demoBookingCount || 0}</strong>
                                        </div>
                                    </div>

                                    <div class="card-actions-row">
                                        <button type="button" class="action-chip" data-pkg-action="view" data-id="${escapeHtml(pkg.id)}" aria-label="View details for ${escapeHtml(pkg.name)}">
                                            ${iconSvg('eye')}
                                            <span>View</span>
                                        </button>
                                        <button type="button" class="action-chip" data-pkg-action="edit" data-id="${escapeHtml(pkg.id)}" aria-label="Edit ${escapeHtml(pkg.name)}">
                                            ${iconSvg('edit')}
                                            <span>Edit</span>
                                        </button>
                                        <button type="button" class="action-chip action-chip-danger" data-pkg-action="delete" data-id="${escapeHtml(pkg.id)}" aria-label="Delete ${escapeHtml(pkg.name)}">
                                            ${iconSvg('trash')}
                                            <span>Delete</span>
                                        </button>
                                    </div>
                                </div>
                            </article>
                        `
                    )
                    .join('')}
            </div>
        `;
    }

    function renderTableView(records) {
        if (!records.length) return renderEmptyState();

        return `
            <div class="table-wrap">
                <table class="data-table pkg-table">
                    <thead>
                        <tr>
                            <th scope="col">Tour Package</th>
                            <th scope="col">Destinations</th>
                            <th scope="col" class="col-center">Duration</th>
                            <th scope="col">Price (Demo)</th>
                            <th scope="col" class="col-center">Capacity / Bookings</th>
                            <th scope="col">Status</th>
                            <th scope="col" class="col-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${records
                            .map(
                                (pkg) => `
                                    <tr data-pkg-id="${escapeHtml(pkg.id)}">
                                        <td>
                                            <div class="dest-table-cell">
                                                <img class="dest-thumb" src="${escapeHtml(pkg.coverImage)}" alt="${escapeHtml(pkg.name)}" loading="lazy">
                                                <div class="customer-cell">
                                                    <span class="customer-name">${escapeHtml(pkg.name)}</span>
                                                    <span class="customer-origin">${(pkg.itinerary || []).length} itinerary day${(pkg.itinerary || []).length === 1 ? '' : 's'}</span>
                                                </div>
                                            </div>
                                        </td>
                                        <td>
                                            <div class="dest-ref-list dest-ref-compact">
                                                ${renderDestinationChips(pkg.destinationIds, true)}
                                            </div>
                                        </td>
                                        <td class="col-center">
                                            <span class="participant-chip">${pkg.durationDays}d</span>
                                        </td>
                                        <td><span class="package-name">${escapeHtml(formatCurrency(pkg.price))}</span></td>
                                        <td class="col-center">
                                            <span class="pkg-cap-cell">${pkg.maxParticipants} max &middot; <small class="demo-inline">${pkg.demoBookingCount || 0} demo</small></span>
                                        </td>
                                        <td>
                                            <span class="status-badge ${statusClass(pkg.status)}">${escapeHtml(pkg.status)}</span>
                                        </td>
                                        <td class="col-right">
                                            <div class="table-actions">
                                                <button type="button" class="table-action-btn" data-pkg-action="view" data-id="${escapeHtml(pkg.id)}" title="View Details" aria-label="View details for ${escapeHtml(pkg.name)}">
                                                    ${iconSvg('eye')}
                                                </button>
                                                <button type="button" class="table-action-btn" data-pkg-action="edit" data-id="${escapeHtml(pkg.id)}" title="Edit" aria-label="Edit ${escapeHtml(pkg.name)}">
                                                    ${iconSvg('edit')}
                                                </button>
                                                <button type="button" class="table-action-btn table-action-danger" data-pkg-action="delete" data-id="${escapeHtml(pkg.id)}" title="Delete" aria-label="Delete ${escapeHtml(pkg.name)}">
                                                    ${iconSvg('trash')}
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                `
                            )
                            .join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    function renderListing() {
        const container = document.getElementById('pkgListingContainer');
        const resultsText = document.getElementById('pkgResultsText');
        if (!container) return;

        const filtered = getFilteredRecords();
        if (resultsText) {
            const total = state.records.length;
            resultsText.textContent = hasActiveFilters()
                ? `Showing ${filtered.length} of ${total} package${total === 1 ? '' : 's'}`
                : `Showing all ${total} package${total === 1 ? '' : 's'}`;
        }

        container.innerHTML =
            state.viewMode === 'table' ? renderTableView(filtered) : renderGridView(filtered);
    }

    function render() {
        if (!dom.root) return;
        if (!dom.root.querySelector('#pkgListingContainer')) {
            buildPageShell();
        }
        renderStatsCards();
        syncFilterControls();
        renderListing();
    }

    /* Called by app.js when a destination is edited or deleted */
    function refresh() {
        if (dom.root && !dom.root.hidden) {
            renderListing();
        }
        if (state.activeModalId === dom.detailModal.id && state.viewingId) {
            populateDetailModal(state.viewingId);
        }
        if (state.activeModalId === dom.formModal.id) {
            renderDestinationCheckboxes();
            renderItineraryBuilder();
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
            if (target && typeof target.focus === 'function') {
                target.focus();
            }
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
       Form Controls: Preset Images, Live Destination Checkboxes, Itinerary
       ---------------------------------------------------------------------- */
    function populatePresetThumbs() {
        if (!dom.presetThumbs) return;
        const presets = data.destinationImagePresets || [];
        dom.presetThumbs.innerHTML = presets
            .map(
                (preset) => `
                    <button
                        type="button"
                        class="preset-thumb-btn"
                        role="radio"
                        aria-checked="false"
                        data-pkg-preset-src="${escapeHtml(preset.src)}"
                        title="${escapeHtml(preset.label)}"
                        aria-label="${escapeHtml(preset.label)}"
                    >
                        <img src="${escapeHtml(preset.src)}" alt="${escapeHtml(preset.label)}">
                    </button>
                `
            )
            .join('');
    }

    function setSelectedImage(src, hintText) {
        const fallback = (data.destinationImagePresets && data.destinationImagePresets[0].src) || 'assets/images/lalibela.jpg';
        const value = src || fallback;
        dom.imageValueInput.value = value;
        dom.imagePreview.src = value;
        if (hintText && dom.uploadHint) {
            dom.uploadHint.textContent = hintText;
        }
        dom.presetThumbs.querySelectorAll('.preset-thumb-btn').forEach((btn) => {
            const match = btn.getAttribute('data-pkg-preset-src') === value;
            btn.classList.toggle('selected', match);
            btn.setAttribute('aria-checked', String(match));
        });
        clearFieldError(dom.imageValueInput, 'pkgImageError');
    }

    function renderDestinationCheckboxes() {
        if (!dom.destCheckboxes) return;
        const available = getAvailableDestinations();
        const availableIds = new Set(available.map((d) => d.id));
        const deletedSelectedIds = state.selectedDestIds.filter((id) => !availableIds.has(id));

        if (!available.length && !deletedSelectedIds.length) {
            dom.destCheckboxes.innerHTML =
                '<p class="empty-inline-note">No destinations exist yet. Add destinations first in Destinations Management.</p>';
            updateSelectedDestCount();
            return;
        }

        const liveHtml = available
            .map((dest) => {
                const checked = state.selectedDestIds.includes(dest.id);
                const inactiveTag = dest.status === 'Inactive' ? ' <small class="demo-inline">(Inactive)</small>' : '';
                return `
                    <label class="dest-check-chip${checked ? ' checked' : ''}">
                        <input
                            type="checkbox"
                            value="${escapeHtml(dest.id)}"
                            ${checked ? 'checked' : ''}
                            data-dest-checkbox
                        >
                        <span class="dest-check-name">${escapeHtml(dest.name)}${inactiveTag}</span>
                        <span class="dest-check-region">${escapeHtml(dest.region)}</span>
                    </label>
                `;
            })
            .join('');

        const deletedHtml = deletedSelectedIds
            .map(
                (id) => `
                    <label class="dest-check-chip checked is-deleted">
                        <input type="checkbox" value="${escapeHtml(id)}" checked data-dest-checkbox>
                        <span class="dest-check-name">Removed Destination</span>
                        <span class="dest-check-region">Uncheck to unlink (${escapeHtml(id)})</span>
                    </label>
                `
            )
            .join('');

        dom.destCheckboxes.innerHTML = liveHtml + deletedHtml;
        updateSelectedDestCount();
    }

    function updateSelectedDestCount() {
        const count = state.selectedDestIds.length;
        dom.destSelectedCount.textContent = `${count} selected`;
    }

    function buildDestinationOptionsHtml(selectedId) {
        const available = getAvailableDestinations();
        const availableIds = new Set(available.map((d) => d.id));

        let html = '<option value="">Optional destination...</option>';
        html += available
            .map(
                (d) =>
                    `<option value="${escapeHtml(d.id)}"${d.id === selectedId ? ' selected' : ''}>${escapeHtml(d.name)}</option>`
            )
            .join('');

        if (selectedId && !availableIds.has(selectedId)) {
            html += `<option value="${escapeHtml(selectedId)}" selected>Removed Destination (${escapeHtml(selectedId)})</option>`;
        }
        return html;
    }

    function renderItineraryBuilder() {
        if (!dom.itineraryList) return;

        if (!state.draftItinerary.length) {
            dom.itineraryList.innerHTML =
                '<div class="itinerary-empty">No itinerary days added yet. Click <strong>Add Day</strong> to build the schedule.</div>';
            return;
        }

        dom.itineraryList.innerHTML = state.draftItinerary
            .map((day, idx) => {
                const dayNum = idx + 1;
                return `
                    <div class="itinerary-day-row" data-day-index="${idx}">
                        <div class="itinerary-day-head">
                            <span class="day-pill">Day ${dayNum}</span>
                            <button
                                type="button"
                                class="table-action-btn table-action-danger"
                                data-remove-day="${idx}"
                                title="Remove Day ${dayNum}"
                                aria-label="Remove Day ${dayNum}"
                            >
                                ${iconSvg('trash')}
                            </button>
                        </div>

                        <div class="itinerary-day-fields">
                            <div class="form-group">
                                <label class="form-label-sm" for="itinTitle-${idx}">Day Title <span class="req" aria-hidden="true">*</span></label>
                                <input
                                    type="text"
                                    id="itinTitle-${idx}"
                                    class="form-control form-control-sm"
                                    placeholder="e.g., Arrival & Heritage Walk"
                                    value="${escapeHtml(day.title || '')}"
                                    data-itin-field="title"
                                    data-day-index="${idx}"
                                >
                            </div>

                            <div class="form-group">
                                <label class="form-label-sm" for="itinDest-${idx}">Associated Destination</label>
                                <select
                                    id="itinDest-${idx}"
                                    class="form-control form-control-sm"
                                    data-itin-field="destinationId"
                                    data-day-index="${idx}"
                                >
                                    ${buildDestinationOptionsHtml(day.destinationId || '')}
                                </select>
                            </div>

                            <div class="form-group itinerary-desc-span">
                                <label class="form-label-sm" for="itinDesc-${idx}">Description <span class="req" aria-hidden="true">*</span></label>
                                <textarea
                                    id="itinDesc-${idx}"
                                    class="form-control form-control-sm form-textarea-sm"
                                    rows="2"
                                    placeholder="Describe key activities, landmarks, or travel notes for this day..."
                                    data-itin-field="description"
                                    data-day-index="${idx}"
                                >${escapeHtml(day.description || '')}</textarea>
                            </div>
                        </div>
                    </div>
                `;
            })
            .join('');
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
        clearFieldError(dom.nameInput, 'pkgNameError');
        clearFieldError(dom.durationInput, 'pkgDurationError');
        clearFieldError(dom.priceInput, 'pkgPriceError');
        clearFieldError(dom.capacityInput, 'pkgCapacityError');
        clearFieldError(dom.shortDescInput, 'pkgShortDescError');
        clearFieldError(dom.fullDescInput, 'pkgFullDescError');
        clearFieldError(null, 'pkgDestinationsError');
        clearFieldError(dom.imageValueInput, 'pkgImageError');
        clearFieldError(null, 'pkgItineraryError');
    }

    function updateShortDescCount() {
        dom.shortDescCount.textContent = `${dom.shortDescInput.value.length} / 160`;
    }

    function validateForm() {
        clearAllFormErrors();
        let firstInvalid = null;

        const name = dom.nameInput.value.trim();
        const durationDays = Number(dom.durationInput.value);
        const price = dom.priceInput.value === '' ? NaN : Number(dom.priceInput.value);
        const maxParticipants = Number(dom.capacityInput.value);
        const shortDesc = dom.shortDescInput.value.trim();
        const fullDesc = dom.fullDescInput.value.trim();
        const coverImage = dom.imageValueInput.value.trim();

        if (!name || name.length < 3) {
            setFieldError(dom.nameInput, 'pkgNameError', 'Enter a package name (at least 3 characters).');
            firstInvalid = firstInvalid || dom.nameInput;
        }

        if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 60) {
            setFieldError(dom.durationInput, 'pkgDurationError', 'Enter a whole number between 1 and 60 days.');
            firstInvalid = firstInvalid || dom.durationInput;
        }

        if (Number.isNaN(price) || price < 0) {
            setFieldError(dom.priceInput, 'pkgPriceError', 'Enter a valid non-negative price.');
            firstInvalid = firstInvalid || dom.priceInput;
        }

        if (!Number.isInteger(maxParticipants) || maxParticipants < 1 || maxParticipants > 200) {
            setFieldError(dom.capacityInput, 'pkgCapacityError', 'Enter a whole number between 1 and 200.');
            firstInvalid = firstInvalid || dom.capacityInput;
        }

        if (!shortDesc || shortDesc.length < 15) {
            setFieldError(dom.shortDescInput, 'pkgShortDescError', 'Provide a short summary (at least 15 characters).');
            firstInvalid = firstInvalid || dom.shortDescInput;
        }

        if (!fullDesc || fullDesc.length < 25) {
            setFieldError(dom.fullDescInput, 'pkgFullDescError', 'Provide a full overview (at least 25 characters).');
            firstInvalid = firstInvalid || dom.fullDescInput;
        }

        if (!state.selectedDestIds.length) {
            setFieldError(null, 'pkgDestinationsError', 'Select at least one destination for this package.');
            firstInvalid = firstInvalid || dom.destCheckboxes.querySelector('input');
        }

        if (!coverImage) {
            setFieldError(dom.imageValueInput, 'pkgImageError', 'Choose a cover image or upload a local photo.');
            firstInvalid = firstInvalid || dom.imageFileInput;
        }

        if (!state.draftItinerary.length) {
            setFieldError(null, 'pkgItineraryError', 'Add at least one itinerary day before saving.');
            firstInvalid = firstInvalid || dom.addItineraryDayBtn;
        } else {
            const invalidDayIdx = state.draftItinerary.findIndex(
                (day) => !String(day.title || '').trim() || !String(day.description || '').trim()
            );
            if (invalidDayIdx !== -1) {
                setFieldError(
                    null,
                    'pkgItineraryError',
                    `Complete both title and description for Day ${invalidDayIdx + 1}.`
                );
                const missingTitleEl = document.getElementById(`itinTitle-${invalidDayIdx}`);
                const missingDescEl = document.getElementById(`itinDesc-${invalidDayIdx}`);
                firstInvalid =
                    firstInvalid ||
                    (!String(state.draftItinerary[invalidDayIdx].title || '').trim() ? missingTitleEl : missingDescEl);
            }
        }

        if (firstInvalid && typeof firstInvalid.focus === 'function') {
            firstInvalid.focus();
            return null;
        }

        const normalizedItinerary = state.draftItinerary.map((day, idx) => ({
            dayNumber: idx + 1,
            title: String(day.title).trim(),
            description: String(day.description).trim(),
            destinationId: day.destinationId || ''
        }));

        return {
            name,
            status: ['Draft', 'Active', 'Inactive'].includes(dom.statusInput.value)
                ? dom.statusInput.value
                : 'Draft',
            durationDays,
            price: Math.round(price),
            maxParticipants,
            shortDescription: shortDesc,
            fullDescription: fullDesc,
            coverImage,
            destinationIds: [...state.selectedDestIds],
            itinerary: normalizedItinerary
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
        dom.formEyebrow.textContent = 'New Package';
        dom.formTitle.textContent = 'Add New Tour Package';
        dom.saveBtn.textContent = 'Save Package';
        dom.statusInput.value = 'Draft';
        dom.durationInput.value = '3';
        dom.capacityInput.value = '12';
        dom.imageFileInput.value = '';

        state.selectedDestIds = [];
        state.draftItinerary = [
            { dayNumber: 1, title: '', description: '', destinationId: '' }
        ];

        renderDestinationCheckboxes();
        renderItineraryBuilder();
        setSelectedImage('assets/images/lalibela.jpg', 'JPG, PNG, or WebP (max 1.5 MB for localStorage)');
        updateShortDescCount();
        openModal(dom.formModal, dom.nameInput);
    }

    function openEditModal(id) {
        const pkg = state.records.find((r) => r.id === id);
        if (!pkg) return;

        state.editingId = pkg.id;
        dom.form.reset();
        clearAllFormErrors();
        dom.idInput.value = pkg.id;
        dom.formEyebrow.textContent = 'Update Package';
        dom.formTitle.textContent = `Edit ${pkg.name}`;
        dom.saveBtn.textContent = 'Save Changes';

        dom.nameInput.value = pkg.name;
        dom.statusInput.value = pkg.status;
        dom.durationInput.value = pkg.durationDays;
        dom.priceInput.value = pkg.price;
        dom.capacityInput.value = pkg.maxParticipants;
        dom.shortDescInput.value = pkg.shortDescription;
        dom.fullDescInput.value = pkg.fullDescription;
        dom.imageFileInput.value = '';

        state.selectedDestIds = Array.isArray(pkg.destinationIds) ? [...pkg.destinationIds] : [];
        state.draftItinerary = Array.isArray(pkg.itinerary)
            ? pkg.itinerary.map((d) => ({ ...d }))
            : [];

        renderDestinationCheckboxes();
        renderItineraryBuilder();
        const isDataUrl = String(pkg.coverImage || '').startsWith('data:');
        setSelectedImage(
            pkg.coverImage,
            isDataUrl
                ? 'Custom uploaded cover selected (stored locally)'
                : 'JPG, PNG, or WebP (max 1.5 MB for localStorage)'
        );
        updateShortDescCount();
        openModal(dom.formModal, dom.nameInput);
    }

    function populateDetailModal(id) {
        const pkg = state.records.find((r) => r.id === id);
        if (!pkg) return false;

        dom.detailImage.src = pkg.coverImage;
        dom.detailImage.alt = `${pkg.name} cover photograph`;
        dom.detailStatus.textContent = pkg.status;
        dom.detailStatus.className = `status-badge ${statusClass(pkg.status)}`;
        dom.detailDurationChip.textContent = `${pkg.durationDays} Day${pkg.durationDays === 1 ? '' : 's'}`;
        dom.detailPriceChip.textContent = `${formatCurrency(pkg.price)} (Demo)`;
        dom.detailTitle.textContent = pkg.name;
        dom.detailSummaryLine.textContent = pkg.shortDescription;
        dom.detailDuration.textContent = `${pkg.durationDays} day${pkg.durationDays === 1 ? '' : 's'}`;
        dom.detailPrice.textContent = formatCurrency(pkg.price);
        dom.detailCapacity.textContent = `${pkg.maxParticipants} max / ${pkg.demoBookingCount || 0} booked`;
        dom.detailCreated.textContent = formatDisplayDate(pkg.createdDate);
        dom.detailId.textContent = pkg.id;
        dom.detailFullDesc.textContent = pkg.fullDescription;
        dom.detailDestinations.innerHTML = renderDestinationChips(pkg.destinationIds, false);

        const itinerary = Array.isArray(pkg.itinerary) ? pkg.itinerary : [];
        if (!itinerary.length) {
            dom.detailItinerary.innerHTML = '<p class="empty-inline-note">No itinerary days recorded for this package.</p>';
        } else {
            dom.detailItinerary.innerHTML = itinerary
                .map((day, idx) => {
                    const dest = day.destinationId ? resolveDestination(day.destinationId) : null;
                    const destChip = dest
                        ? `<span class="dest-ref-chip${dest.isDeleted ? ' dest-ref-deleted' : ''}">${escapeHtml(dest.name)}</span>`
                        : '';
                    return `
                        <div class="timeline-item">
                            <span class="timeline-day">Day ${day.dayNumber || idx + 1}</span>
                            <div class="timeline-content">
                                <div class="timeline-title-row">
                                    <strong>${escapeHtml(day.title)}</strong>
                                    ${destChip}
                                </div>
                                <p>${escapeHtml(day.description)}</p>
                            </div>
                        </div>
                    `;
                })
                .join('');
        }
        return true;
    }

    function openDetailModal(id) {
        if (!populateDetailModal(id)) return;
        state.viewingId = id;
        openModal(dom.detailModal, dom.detailEditBtn);
    }

    function openDeleteModal(id) {
        const pkg = state.records.find((r) => r.id === id);
        if (!pkg) return;
        state.deletingId = pkg.id;
        dom.deleteTargetName.textContent = pkg.name;
        openModal(dom.deleteModal, dom.confirmDeleteBtn);
    }

    function handleFormSubmit(e) {
        e.preventDefault();
        const payload = validateForm();
        if (!payload) return;

        if (state.editingId) {
            const idx = state.records.findIndex((r) => r.id === state.editingId);
            if (idx !== -1) {
                state.records[idx] = {
                    ...state.records[idx],
                    ...payload
                };
                saveRecords();
                closeModal(dom.formModal.id);
                render();
                notify(
                    'Tour Package Updated',
                    `"${payload.name}" was updated and saved to localStorage.`
                );
            }
        } else {
            const newRecord = {
                id: generateId(payload.name),
                ...payload,
                demoBookingCount: 0,
                createdDate: todayIso()
            };
            state.records.unshift(newRecord);
            saveRecords();
            closeModal(dom.formModal.id);
            render();
            notify(
                'Tour Package Created',
                `"${newRecord.name}" was saved to localStorage with ${newRecord.itinerary.length} itinerary day${newRecord.itinerary.length === 1 ? '' : 's'}.`
            );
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
        /* Protect against unsafe deletion of packages referenced by active schedules */
        if (
            window.TourSchedulesModule &&
            typeof window.TourSchedulesModule.getBlockingSchedulesForPackage === 'function'
        ) {
            const blockers = window.TourSchedulesModule.getBlockingSchedulesForPackage(target.id);
            if (blockers.length) {
                closeModal(dom.deleteModal.id);
                notify(
                    'Cannot Delete Referenced Package',
                    `"${target.name}" is used by ${blockers.length} active schedule${blockers.length === 1 ? '' : 's'} (${blockers.map((b) => b.id).join(', ')}). Cancel or delete those schedules first.`
                );
                return;
            }
        }
        state.records = state.records.filter((r) => r.id !== state.deletingId);
        state.deletingId = null;
        saveRecords();
        closeModal(dom.deleteModal.id);
        render();
        notify('Tour Package Deleted', `"${target.name}" was removed from browser localStorage.`);
    }

    function handleFileSelection(e) {
        const file = e.target.files && e.target.files[0];
        if (!file) return;

        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
            setFieldError(dom.imageValueInput, 'pkgImageError', 'Unsupported format. Choose JPG, PNG, or WebP.');
            e.target.value = '';
            return;
        }
        if (file.size > MAX_UPLOAD_BYTES) {
            setFieldError(dom.imageValueInput, 'pkgImageError', 'Image exceeds 1.5 MB limit for localStorage.');
            e.target.value = '';
            return;
        }

        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result === 'string') {
                setSelectedImage(reader.result, `Uploaded: ${file.name} (${Math.round(file.size / 1024)} KB)`);
            }
        };
        reader.onerror = () => {
            setFieldError(dom.imageValueInput, 'pkgImageError', 'Unable to read image file.');
        };
        reader.readAsDataURL(file);
    }

    /* ----------------------------------------------------------------------
       Event Wiring
       ---------------------------------------------------------------------- */
    function clearAllFilters() {
        state.searchQuery = '';
        state.statusFilter = 'all';
        state.durationFilter = 'all';
        syncFilterControls();
        renderListing();
    }

    function bindPageEvents() {
        const addBtn = document.getElementById('pkgAddBtn');
        const resetBtn = document.getElementById('pkgResetDemoBtn');
        const searchInput = document.getElementById('pkgSearchInput');
        const searchClear = document.getElementById('pkgSearchClearBtn');
        const statusSelect = document.getElementById('pkgStatusFilter');
        const durationSelect = document.getElementById('pkgDurationFilter');
        const clearBtn = document.getElementById('pkgClearFiltersBtn');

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

        if (durationSelect) {
            durationSelect.addEventListener('change', (e) => {
                state.durationFilter = e.target.value;
                syncFilterControls();
                renderListing();
            });
        }

        if (clearBtn) clearBtn.addEventListener('click', clearAllFilters);

        dom.root.addEventListener('click', (e) => {
            if (e.target.closest('[data-pkg-home]')) {
                if (typeof state.navigateToDashboard === 'function') state.navigateToDashboard();
                return;
            }

            const viewBtn = e.target.closest('[data-pkg-view-mode]');
            if (viewBtn) {
                saveViewMode(viewBtn.getAttribute('data-pkg-view-mode'));
                syncFilterControls();
                renderListing();
                return;
            }

            const actionBtn = e.target.closest('[data-pkg-action]');
            if (actionBtn) {
                const action = actionBtn.getAttribute('data-pkg-action');
                const id = actionBtn.getAttribute('data-id');
                if (action === 'view') openDetailModal(id);
                else if (action === 'edit') openEditModal(id);
                else if (action === 'delete') openDeleteModal(id);
                return;
            }

            if (e.target.closest('[data-pkg-empty-clear]')) clearAllFilters();
            else if (e.target.closest('[data-pkg-empty-add]')) openAddModal();
            else if (e.target.closest('[data-pkg-empty-reset]')) resetDemoData();
        });
    }

    function bindModalEvents() {
        document.querySelectorAll('[data-pkg-modal-close]').forEach((btn) => {
            btn.addEventListener('click', () => {
                closeModal(btn.getAttribute('data-pkg-modal-close'));
            });
        });

        [dom.formModal, dom.detailModal, dom.deleteModal].forEach((modal) => {
            if (!modal) return;
            modal.addEventListener('click', (e) => {
                if (e.target === modal) closeModal(modal.id);
            });
        });

        dom.form.addEventListener('submit', handleFormSubmit);
        dom.nameInput.addEventListener('input', () => clearFieldError(dom.nameInput, 'pkgNameError'));
        dom.durationInput.addEventListener('input', () => clearFieldError(dom.durationInput, 'pkgDurationError'));
        dom.priceInput.addEventListener('input', () => clearFieldError(dom.priceInput, 'pkgPriceError'));
        dom.capacityInput.addEventListener('input', () => clearFieldError(dom.capacityInput, 'pkgCapacityError'));
        dom.fullDescInput.addEventListener('input', () => clearFieldError(dom.fullDescInput, 'pkgFullDescError'));
        dom.shortDescInput.addEventListener('input', () => {
            updateShortDescCount();
            clearFieldError(dom.shortDescInput, 'pkgShortDescError');
        });

        /* Multi-destination checkbox change */
        dom.destCheckboxes.addEventListener('change', (e) => {
            const cb = e.target.closest('[data-dest-checkbox]');
            if (!cb) return;
            const id = cb.value;
            if (cb.checked) {
                if (!state.selectedDestIds.includes(id)) state.selectedDestIds.push(id);
            } else {
                state.selectedDestIds = state.selectedDestIds.filter((existing) => existing !== id);
            }
            cb.closest('.dest-check-chip').classList.toggle('checked', cb.checked);
            updateSelectedDestCount();
            clearFieldError(null, 'pkgDestinationsError');
        });

        /* Preset cover photo selection */
        dom.presetThumbs.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-pkg-preset-src]');
            if (!btn) return;
            dom.imageFileInput.value = '';
            setSelectedImage(
                btn.getAttribute('data-pkg-preset-src'),
                `Selected preset: ${btn.getAttribute('title')}`
            );
        });

        dom.imageFileInput.addEventListener('change', handleFileSelection);

        /* Itinerary builder add/edit/remove */
        dom.addItineraryDayBtn.addEventListener('click', () => {
            const defaultDest = state.selectedDestIds[0] || '';
            state.draftItinerary.push({
                dayNumber: state.draftItinerary.length + 1,
                title: '',
                description: '',
                destinationId: defaultDest
            });
            clearFieldError(null, 'pkgItineraryError');
            renderItineraryBuilder();
            const newIdx = state.draftItinerary.length - 1;
            const titleInput = document.getElementById(`itinTitle-${newIdx}`);
            if (titleInput) titleInput.focus();
        });

        dom.itineraryList.addEventListener('input', (e) => {
            const fieldEl = e.target.closest('[data-itin-field]');
            if (!fieldEl) return;
            const idx = Number(fieldEl.getAttribute('data-day-index'));
            const field = fieldEl.getAttribute('data-itin-field');
            if (state.draftItinerary[idx]) {
                state.draftItinerary[idx][field] = fieldEl.value;
            }
            clearFieldError(null, 'pkgItineraryError');
        });

        dom.itineraryList.addEventListener('change', (e) => {
            const fieldEl = e.target.closest('[data-itin-field="destinationId"]');
            if (!fieldEl) return;
            const idx = Number(fieldEl.getAttribute('data-day-index'));
            if (state.draftItinerary[idx]) {
                state.draftItinerary[idx].destinationId = fieldEl.value;
            }
        });

        dom.itineraryList.addEventListener('click', (e) => {
            const removeBtn = e.target.closest('[data-remove-day]');
            if (!removeBtn) return;
            const idx = Number(removeBtn.getAttribute('data-remove-day'));
            state.draftItinerary.splice(idx, 1);
            renderItineraryBuilder();
        });

        /* Detail modal -> Edit shortcut */
        dom.detailEditBtn.addEventListener('click', () => {
            const id = state.viewingId;
            closeModal(dom.detailModal.id, true);
            if (id) openEditModal(id);
        });

        /* Confirm delete */
        dom.confirmDeleteBtn.addEventListener('click', handleConfirmDelete);

        /* Keyboard Escape & Tab focus trap */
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
    window.TourPackagesModule = {
        init(options) {
            if (options) {
                state.onDataChange = options.onDataChange || null;
                state.showToast = options.showToast || null;
                state.navigateToDashboard = options.navigateToDashboard || null;
            }
            loadViewMode();
            loadRecords();
            populatePresetThumbs();
            bindModalEvents();
            if (typeof state.onDataChange === 'function') {
                state.onDataChange(getStats());
            }
        },
        render,
        refresh,
        getStats,
        getRecords() {
            return state.records.map((p) => ({
                ...p,
                destinationIds: Array.isArray(p.destinationIds) ? [...p.destinationIds] : [],
                itinerary: Array.isArray(p.itinerary) ? p.itinerary.map((d) => ({ ...d })) : []
            }));
        },
        getById(id) {
            const match = state.records.find((p) => p.id === id);
            return match
                ? {
                    ...match,
                    destinationIds: Array.isArray(match.destinationIds) ? [...match.destinationIds] : [],
                    itinerary: Array.isArray(match.itinerary) ? match.itinerary.map((d) => ({ ...d })) : []
                }
                : null;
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
