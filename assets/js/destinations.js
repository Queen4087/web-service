/* ==========================================================================
   GROUP 5 TOUR MANAGEMENT — DESTINATIONS MANAGEMENT MODULE (MILESTONE 2)
   Frontend-only CRUD prototype persisted in browser localStorage.
   No PHP, MySQL, or REST API calls are active yet.
   ========================================================================== */

(function () {
    'use strict';

    const data = window.TOUR_DATA;
    if (!data) return;

    const STORAGE_KEYS = {
        records: 'g5-destinations-v1',
        viewMode: 'g5-destinations-view'
    };

    const MAX_UPLOAD_BYTES = 1.5 * 1024 * 1024; // 1.5 MB limit for localStorage safety

    /* Module UI & data state */
    const state = {
        records: [],
        searchQuery: '',
        regionFilter: 'all',
        statusFilter: 'all',
        viewMode: 'grid',
        editingId: null,
        deletingId: null,
        viewingId: null,
        activeModalId: null,
        lastFocusedEl: null,
        onDataChange: null,
        showToast: null,
        navigateToDashboard: null
    };

    /* Cached container & modal elements */
    const dom = {
        root: document.getElementById('destinationsView'),
        formModal: document.getElementById('destinationFormModal'),
        form: document.getElementById('destinationForm'),
        formEyebrow: document.getElementById('destFormEyebrow'),
        formTitle: document.getElementById('destFormModalTitle'),
        saveBtn: document.getElementById('destSaveBtn'),
        idInput: document.getElementById('destIdInput'),
        nameInput: document.getElementById('destNameInput'),
        cityInput: document.getElementById('destCityInput'),
        regionInput: document.getElementById('destRegionInput'),
        statusInput: document.getElementById('destStatusInput'),
        shortDescInput: document.getElementById('destShortDescInput'),
        fullDescInput: document.getElementById('destFullDescInput'),
        shortDescCount: document.getElementById('shortDescCount'),
        imagePreview: document.getElementById('destImagePreview'),
        imageValueInput: document.getElementById('destImageValueInput'),
        imageFileInput: document.getElementById('destImageFileInput'),
        presetThumbs: document.getElementById('destPresetThumbs'),
        uploadHint: document.getElementById('destUploadHint'),
        detailModal: document.getElementById('destinationDetailModal'),
        detailImage: document.getElementById('destDetailImage'),
        detailStatus: document.getElementById('destDetailStatus'),
        detailRegionChip: document.getElementById('destDetailRegionChip'),
        detailTitle: document.getElementById('destDetailTitle'),
        detailLocation: document.getElementById('destDetailLocation'),
        detailPackages: document.getElementById('destDetailPackages'),
        detailCreated: document.getElementById('destDetailCreated'),
        detailId: document.getElementById('destDetailId'),
        detailShortDesc: document.getElementById('destDetailShortDesc'),
        detailFullDesc: document.getElementById('destDetailFullDesc'),
        detailEditBtn: document.getElementById('destDetailEditBtn'),
        deleteModal: document.getElementById('destinationDeleteModal'),
        deleteTargetName: document.getElementById('destDeleteTargetName'),
        confirmDeleteBtn: document.getElementById('destConfirmDeleteBtn')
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
        const slug = String(name || 'destination')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '')
            .slice(0, 24) || 'site';
        const suffix = Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 4);
        return `dest-${slug}-${suffix}`;
    }

    function todayIso() {
        const d = new Date();
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        return `${yyyy}-${mm}-${dd}`;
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

    function statusClass(status) {
        return status === 'Active' ? 'status-confirmed' : 'status-inactive';
    }

    /* ----------------------------------------------------------------------
       localStorage Persistence (CRUD Backing Store)
       ---------------------------------------------------------------------- */
    function cloneSeedRecords() {
        return (data.destinationRecords || []).map((item) => ({ ...item }));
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
            /* Fall back to default seeded records if storage is unavailable/corrupt */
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
                'Could not persist to localStorage (try a smaller image). Changes remain in memory for this session.'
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
        state.regionFilter = 'all';
        state.statusFilter = 'all';
        saveRecords();
        render();
        notify('Demo Data Restored', 'All 8 initial Ethiopian destinations have been restored to localStorage.');
    }

    /* ----------------------------------------------------------------------
       Derived Statistics & Filtering
       ---------------------------------------------------------------------- */
    function getStats() {
        const total = state.records.length;
        const active = state.records.filter((r) => r.status === 'Active').length;
        const inactive = total - active;
        const regions = new Set(state.records.map((r) => r.region).filter(Boolean)).size;
        return { total, active, inactive, regions };
    }

    function getRegionOptions() {
        const unique = new Set(state.records.map((r) => r.region).filter(Boolean));
        return Array.from(unique).sort((a, b) => a.localeCompare(b));
    }

    function getFilteredRecords() {
        const query = state.searchQuery.trim().toLowerCase();
        return state.records.filter((record) => {
            if (state.regionFilter !== 'all' && record.region !== state.regionFilter) return false;
            if (state.statusFilter !== 'all' && record.status !== state.statusFilter) return false;
            if (!query) return true;
            return (
                record.name.toLowerCase().includes(query) ||
                record.city.toLowerCase().includes(query) ||
                record.region.toLowerCase().includes(query) ||
                record.shortDescription.toLowerCase().includes(query)
            );
        });
    }

    function hasActiveFilters() {
        return (
            state.searchQuery.trim().length > 0 ||
            state.regionFilter !== 'all' ||
            state.statusFilter !== 'all'
        );
    }

    /* ----------------------------------------------------------------------
       Page Shell & Dynamic Region Rendering
       ---------------------------------------------------------------------- */
    function buildPageShell() {
        if (!dom.root) return;

        dom.root.innerHTML = `
            <!-- Destinations Page Header -->
            <header class="page-header-card">
                <div class="page-header-copy">
                    <nav class="inline-breadcrumb" aria-label="Destinations Breadcrumb">
                        <button type="button" class="crumb-link" data-dest-home>Dashboard</button>
                        <span class="breadcrumb-sep" aria-hidden="true">/</span>
                        <span class="breadcrumb-current" aria-current="page">Destinations</span>
                    </nav>
                    <div class="page-title-row">
                        <h1 class="welcome-title page-title">Destinations</h1>
                        <span class="count-pill" id="destHeaderCount">0 destinations</span>
                    </div>
                    <p class="welcome-subtitle">
                        Discover, organize and manage the destinations available across your tour operations.
                    </p>
                </div>

                <div class="page-header-actions">
                    <button type="button" class="btn btn-secondary btn-sm" id="destResetDemoBtn" title="Restore the 8 default Ethiopian destinations">
                        ${iconSvg('rotateCcw')}
                        <span>Reset Demo</span>
                    </button>
                    <button type="button" class="btn btn-primary" id="destAddBtn">
                        ${iconSvg('plus')}
                        <span>Add New Destination</span>
                    </button>
                </div>
            </header>

            <!-- Summary Statistics -->
            <section class="stats-grid" id="destStatsGrid" aria-label="Destination Summary Statistics"></section>

            <!-- Prototype Storage Banner -->
            <div class="prototype-strip" role="note">
                <span class="prototype-strip-dot" aria-hidden="true"></span>
                <p>
                    <strong>Local Prototype Mode:</strong> Additions, edits, and deletions persist in your browser&rsquo;s <code>localStorage</code>.
                    Package counts and records are demonstration data, not live MySQL records.
                </p>
            </div>

            <!-- Controls & Listing Card -->
            <section class="card dest-manager-card" aria-label="Destination Directory">
                <div class="dest-toolbar">
                    <label class="dest-search-field" for="destSearchInput">
                        ${iconSvg('search')}
                        <input
                            type="search"
                            id="destSearchInput"
                            placeholder="Search by destination name, city, or region..."
                            autocomplete="off"
                            aria-label="Search destinations"
                        >
                        <button type="button" class="search-clear" id="destSearchClearBtn" aria-label="Clear destination search" hidden>
                            ${iconSvg('x')}
                        </button>
                    </label>

                    <div class="dest-filters">
                        <select id="destRegionFilter" class="filter-select" aria-label="Filter by region">
                            <option value="all">All Regions</option>
                        </select>

                        <select id="destStatusFilter" class="filter-select" aria-label="Filter by status">
                            <option value="all">All Statuses</option>
                            <option value="Active">Active</option>
                            <option value="Inactive">Inactive</option>
                        </select>

                        <button type="button" class="btn btn-ghost btn-sm" id="destClearFiltersBtn" hidden>
                            Clear Filters
                        </button>

                        <div class="view-toggle" role="group" aria-label="Display layout">
                            <button type="button" class="view-toggle-btn" data-view-mode="grid" aria-pressed="true" aria-label="Grid view" title="Grid view">
                                ${iconSvg('grid')}
                                <span>Grid</span>
                            </button>
                            <button type="button" class="view-toggle-btn" data-view-mode="table" aria-pressed="false" aria-label="Table view" title="Table view">
                                ${iconSvg('list')}
                                <span>Table</span>
                            </button>
                        </div>
                    </div>
                </div>

                <div class="dest-results-meta">
                    <span id="destResultsText">Showing 0 destinations</span>
                    <span class="demo-tag">Package counts shown are demo figures</span>
                </div>

                <div id="destListingContainer"></div>
            </section>
        `;

        bindPageEvents();
    }

    function renderStatsCards() {
        const stats = getStats();
        const statsGrid = document.getElementById('destStatsGrid');
        const headerCount = document.getElementById('destHeaderCount');

        if (headerCount) {
            headerCount.textContent = `${stats.total} destination${stats.total === 1 ? '' : 's'}`;
        }
        if (!statsGrid) return;

        const cards = [
            {
                label: 'Total Destinations',
                value: stats.total,
                note: 'Demo records stored locally',
                icon: 'destinations',
                accent: 'primary'
            },
            {
                label: 'Active Destinations',
                value: stats.active,
                note: `${stats.total ? Math.round((stats.active / stats.total) * 100) : 0}% ready for tour listings`,
                icon: 'checkCircle',
                accent: 'gold'
            },
            {
                label: 'Inactive Destinations',
                value: stats.inactive,
                note: stats.inactive === 0 ? 'All destinations active' : 'Paused or seasonal entries',
                icon: 'pauseCircle',
                accent: 'primary'
            },
            {
                label: 'Regions Covered',
                value: stats.regions,
                note: 'Across Ethiopian regions',
                icon: 'globe',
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
        const searchInput = document.getElementById('destSearchInput');
        const searchClear = document.getElementById('destSearchClearBtn');
        const regionSelect = document.getElementById('destRegionFilter');
        const statusSelect = document.getElementById('destStatusFilter');
        const clearBtn = document.getElementById('destClearFiltersBtn');

        if (searchInput && searchInput.value !== state.searchQuery) {
            searchInput.value = state.searchQuery;
        }
        if (searchClear) {
            searchClear.hidden = state.searchQuery.trim().length === 0;
        }

        if (regionSelect) {
            const regions = getRegionOptions();
            if (state.regionFilter !== 'all' && !regions.includes(state.regionFilter)) {
                state.regionFilter = 'all';
            }
            regionSelect.innerHTML =
                '<option value="all">All Regions</option>' +
                regions
                    .map(
                        (r) =>
                            `<option value="${escapeHtml(r)}"${state.regionFilter === r ? ' selected' : ''}>${escapeHtml(r)}</option>`
                    )
                    .join('');
        }

        if (statusSelect) {
            statusSelect.value = state.statusFilter;
        }
        if (clearBtn) {
            clearBtn.hidden = !hasActiveFilters();
        }

        dom.root.querySelectorAll('[data-view-mode]').forEach((btn) => {
            const active = btn.getAttribute('data-view-mode') === state.viewMode;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
        });
    }

    function renderEmptyState() {
        const isFiltered = hasActiveFilters();
        if (isFiltered) {
            return `
                <div class="empty-state dest-empty">
                    <div class="empty-icon">${iconSvg('search')}</div>
                    <h3>No matching destinations found</h3>
                    <p>Try adjusting your search query, region filter, or status selection.</p>
                    <button type="button" class="btn btn-secondary btn-sm" data-empty-clear>Clear All Filters</button>
                </div>
            `;
        }
        return `
            <div class="empty-state dest-empty">
                <div class="empty-icon">${iconSvg('destinations')}</div>
                <h3>No destinations in your directory</h3>
                <p>Add your first Ethiopian destination or restore the 8 demonstration records.</p>
                <div class="empty-actions">
                    <button type="button" class="btn btn-primary btn-sm" data-empty-add>Add New Destination</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-empty-reset>Restore Demo Data</button>
                </div>
            </div>
        `;
    }

    function renderGridView(records) {
        if (!records.length) return renderEmptyState();

        return `
            <div class="dest-mgmt-grid">
                ${records
                    .map(
                        (dest) => `
                            <article class="destination-card dest-mgmt-card" data-record-id="${escapeHtml(dest.id)}">
                                <div class="dest-media">
                                    <img src="${escapeHtml(dest.image)}" alt="${escapeHtml(dest.alt || `${dest.name} in ${dest.region}`)}" loading="lazy">
                                    <span class="dest-category">${escapeHtml(dest.region)}</span>
                                    <span class="status-badge dest-media-status ${statusClass(dest.status)}">${escapeHtml(dest.status)}</span>
                                </div>
                                <div class="dest-body">
                                    <h3 class="dest-name">${escapeHtml(dest.name)}</h3>
                                    <div class="dest-location">
                                        ${iconSvg('destinations')}
                                        <span>${escapeHtml(dest.city)} &middot; ${escapeHtml(dest.region)}</span>
                                    </div>
                                    <p class="dest-desc">${escapeHtml(dest.shortDescription)}</p>
                                    <div class="dest-footer dest-mgmt-footer">
                                        <span class="dest-tours">${dest.packageCount} package${dest.packageCount === 1 ? '' : 's'} <small class="demo-inline">(demo)</small></span>
                                        <span class="dest-date-meta">${escapeHtml(formatDisplayDate(dest.createdDate))}</span>
                                    </div>
                                    <div class="card-actions-row">
                                        <button type="button" class="action-chip" data-dest-action="view" data-id="${escapeHtml(dest.id)}" aria-label="View details for ${escapeHtml(dest.name)}">
                                            ${iconSvg('eye')}
                                            <span>View</span>
                                        </button>
                                        <button type="button" class="action-chip" data-dest-action="edit" data-id="${escapeHtml(dest.id)}" aria-label="Edit ${escapeHtml(dest.name)}">
                                            ${iconSvg('edit')}
                                            <span>Edit</span>
                                        </button>
                                        <button type="button" class="action-chip action-chip-danger" data-dest-action="delete" data-id="${escapeHtml(dest.id)}" aria-label="Delete ${escapeHtml(dest.name)}">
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
                <table class="data-table dest-table">
                    <thead>
                        <tr>
                            <th scope="col">Destination</th>
                            <th scope="col">Region</th>
                            <th scope="col" class="col-center">Packages (Demo)</th>
                            <th scope="col">Status</th>
                            <th scope="col" class="col-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${records
                            .map(
                                (dest) => `
                                    <tr data-record-id="${escapeHtml(dest.id)}">
                                        <td>
                                            <div class="dest-table-cell">
                                                <img class="dest-thumb" src="${escapeHtml(dest.image)}" alt="${escapeHtml(dest.alt || dest.name)}" loading="lazy">
                                                <div class="customer-cell">
                                                    <span class="customer-name">${escapeHtml(dest.name)}</span>
                                                    <span class="customer-origin">${escapeHtml(dest.city)}</span>
                                                </div>
                                            </div>
                                        </td>
                                        <td><span class="package-name">${escapeHtml(dest.region)}</span></td>
                                        <td class="col-center">
                                            <span class="participant-chip">${dest.packageCount}</span>
                                        </td>
                                        <td>
                                            <span class="status-badge ${statusClass(dest.status)}">${escapeHtml(dest.status)}</span>
                                        </td>
                                        <td class="col-right">
                                            <div class="table-actions">
                                                <button type="button" class="table-action-btn" data-dest-action="view" data-id="${escapeHtml(dest.id)}" title="View Details" aria-label="View details for ${escapeHtml(dest.name)}">
                                                    ${iconSvg('eye')}
                                                </button>
                                                <button type="button" class="table-action-btn" data-dest-action="edit" data-id="${escapeHtml(dest.id)}" title="Edit" aria-label="Edit ${escapeHtml(dest.name)}">
                                                    ${iconSvg('edit')}
                                                </button>
                                                <button type="button" class="table-action-btn table-action-danger" data-dest-action="delete" data-id="${escapeHtml(dest.id)}" title="Delete" aria-label="Delete ${escapeHtml(dest.name)}">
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
        const container = document.getElementById('destListingContainer');
        const resultsText = document.getElementById('destResultsText');
        if (!container) return;

        const filtered = getFilteredRecords();
        if (resultsText) {
            const total = state.records.length;
            resultsText.textContent = hasActiveFilters()
                ? `Showing ${filtered.length} of ${total} destination${total === 1 ? '' : 's'}`
                : `Showing all ${total} destination${total === 1 ? '' : 's'}`;
        }

        container.innerHTML =
            state.viewMode === 'table' ? renderTableView(filtered) : renderGridView(filtered);
    }

    function render() {
        if (!dom.root) return;
        if (!dom.root.querySelector('#destListingContainer')) {
            buildPageShell();
        }
        renderStatsCards();
        syncFilterControls();
        renderListing();
    }

    /* ----------------------------------------------------------------------
       Accessible Modal Manager (Focus Trap + Escape + Focus Restore)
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
        if (state.activeModalId === modalId) {
            state.activeModalId = null;
        }
        if (!state.activeModalId) {
            document.body.classList.remove('modal-open');
        }
        if (!skipFocusRestore && state.lastFocusedEl && typeof state.lastFocusedEl.focus === 'function') {
            state.lastFocusedEl.focus();
            state.lastFocusedEl = null;
        }
    }

    function closeAllModals(skipFocusRestore) {
        [dom.formModal, dom.detailModal, dom.deleteModal].forEach((m) => {
            if (m && !m.hidden) {
                closeModal(m.id, skipFocusRestore);
            }
        });
    }

    /* ----------------------------------------------------------------------
       Form Controls: Region Options, Preset Images & Validation
       ---------------------------------------------------------------------- */
    function populateFormSelects() {
        if (dom.regionInput) {
            const options = data.ethiopianRegions || getRegionOptions();
            dom.regionInput.innerHTML =
                '<option value="">Select Ethiopian region...</option>' +
                options.map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('');
        }

        if (dom.presetThumbs) {
            const presets = data.destinationImagePresets || [];
            dom.presetThumbs.innerHTML = presets
                .map(
                    (preset) => `
                        <button
                            type="button"
                            class="preset-thumb-btn"
                            role="radio"
                            aria-checked="false"
                            data-preset-src="${escapeHtml(preset.src)}"
                            title="${escapeHtml(preset.label)}"
                            aria-label="${escapeHtml(preset.label)}"
                        >
                            <img src="${escapeHtml(preset.src)}" alt="${escapeHtml(preset.label)}">
                        </button>
                    `
                )
                .join('');
        }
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
            const match = btn.getAttribute('data-preset-src') === value;
            btn.classList.toggle('selected', match);
            btn.setAttribute('aria-checked', String(match));
        });
        clearFieldError(dom.imageValueInput, 'destImageError');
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
        clearFieldError(dom.nameInput, 'destNameError');
        clearFieldError(dom.cityInput, 'destCityError');
        clearFieldError(dom.regionInput, 'destRegionError');
        clearFieldError(dom.shortDescInput, 'destShortDescError');
        clearFieldError(dom.fullDescInput, 'destFullDescError');
        clearFieldError(dom.imageValueInput, 'destImageError');
    }

    function updateShortDescCount() {
        const len = dom.shortDescInput.value.length;
        dom.shortDescCount.textContent = `${len} / 160`;
    }

    function validateForm() {
        clearAllFormErrors();
        let firstInvalid = null;

        const name = dom.nameInput.value.trim();
        const city = dom.cityInput.value.trim();
        const region = dom.regionInput.value.trim();
        const shortDesc = dom.shortDescInput.value.trim();
        const fullDesc = dom.fullDescInput.value.trim();
        const image = dom.imageValueInput.value.trim();

        if (!name) {
            setFieldError(dom.nameInput, 'destNameError', 'Destination name is required.');
            firstInvalid = firstInvalid || dom.nameInput;
        } else if (name.length < 2) {
            setFieldError(dom.nameInput, 'destNameError', 'Please enter at least 2 characters.');
            firstInvalid = firstInvalid || dom.nameInput;
        }

        if (!city) {
            setFieldError(dom.cityInput, 'destCityError', 'City or area is required.');
            firstInvalid = firstInvalid || dom.cityInput;
        }

        if (!region) {
            setFieldError(dom.regionInput, 'destRegionError', 'Please select a region.');
            firstInvalid = firstInvalid || dom.regionInput;
        }

        if (!shortDesc) {
            setFieldError(dom.shortDescInput, 'destShortDescError', 'Short description is required.');
            firstInvalid = firstInvalid || dom.shortDescInput;
        } else if (shortDesc.length < 15) {
            setFieldError(dom.shortDescInput, 'destShortDescError', 'Write at least 15 characters for the card summary.');
            firstInvalid = firstInvalid || dom.shortDescInput;
        }

        if (!fullDesc) {
            setFieldError(dom.fullDescInput, 'destFullDescError', 'Full description is required.');
            firstInvalid = firstInvalid || dom.fullDescInput;
        } else if (fullDesc.length < 25) {
            setFieldError(dom.fullDescInput, 'destFullDescError', 'Provide at least 25 characters describing this destination.');
            firstInvalid = firstInvalid || dom.fullDescInput;
        }

        if (!image) {
            setFieldError(dom.imageValueInput, 'destImageError', 'Please choose a preset image or upload one.');
            firstInvalid = firstInvalid || dom.imageFileInput;
        }

        if (firstInvalid) {
            firstInvalid.focus();
            return null;
        }

        return {
            name,
            city,
            region,
            status: dom.statusInput.value === 'Inactive' ? 'Inactive' : 'Active',
            shortDescription: shortDesc,
            fullDescription: fullDesc,
            image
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
        dom.formEyebrow.textContent = 'New Record';
        dom.formTitle.textContent = 'Add New Destination';
        dom.saveBtn.textContent = 'Save Destination';
        dom.statusInput.value = 'Active';
        dom.imageFileInput.value = '';
        setSelectedImage(
            'assets/images/lalibela.jpg',
            'JPG, PNG, or WebP (max 1.5 MB for localStorage)'
        );
        updateShortDescCount();
        openModal(dom.formModal, dom.nameInput);
    }

    function openEditModal(id) {
        const record = state.records.find((r) => r.id === id);
        if (!record) return;

        state.editingId = record.id;
        dom.form.reset();
        clearAllFormErrors();
        dom.idInput.value = record.id;
        dom.formEyebrow.textContent = 'Update Record';
        dom.formTitle.textContent = `Edit ${record.name}`;
        dom.saveBtn.textContent = 'Save Changes';

        dom.nameInput.value = record.name;
        dom.cityInput.value = record.city;

        /* Ensure custom regions stay selectable */
        if (!Array.from(dom.regionInput.options).some((o) => o.value === record.region)) {
            const opt = document.createElement('option');
            opt.value = record.region;
            opt.textContent = record.region;
            dom.regionInput.appendChild(opt);
        }
        dom.regionInput.value = record.region;
        dom.statusInput.value = record.status;
        dom.shortDescInput.value = record.shortDescription;
        dom.fullDescInput.value = record.fullDescription;
        dom.imageFileInput.value = '';

        const isCustomDataUrl = String(record.image || '').startsWith('data:');
        setSelectedImage(
            record.image,
            isCustomDataUrl
                ? 'Custom uploaded image selected (stored locally)'
                : 'JPG, PNG, or WebP (max 1.5 MB for localStorage)'
        );
        updateShortDescCount();
        openModal(dom.formModal, dom.nameInput);
    }

    function openDetailModal(id) {
        const record = state.records.find((r) => r.id === id);
        if (!record) return;

        state.viewingId = record.id;
        dom.detailImage.src = record.image;
        dom.detailImage.alt = record.alt || `${record.name} in ${record.region}`;
        dom.detailStatus.textContent = record.status;
        dom.detailStatus.className = `status-badge ${statusClass(record.status)}`;
        dom.detailRegionChip.textContent = record.region;
        dom.detailTitle.textContent = record.name;
        dom.detailLocation.textContent = `${record.city}, ${record.region}`;
        dom.detailPackages.textContent = `${record.packageCount} package${record.packageCount === 1 ? '' : 's'}`;
        dom.detailCreated.textContent = formatDisplayDate(record.createdDate);
        dom.detailId.textContent = record.id;
        dom.detailShortDesc.textContent = record.shortDescription;
        dom.detailFullDesc.textContent = record.fullDescription;

        openModal(dom.detailModal, dom.detailEditBtn);
    }

    function openDeleteModal(id) {
        const record = state.records.find((r) => r.id === id);
        if (!record) return;

        state.deletingId = record.id;
        dom.deleteTargetName.textContent = record.name;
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
                    ...payload,
                    alt: `${payload.name} in ${payload.region}, Ethiopia`
                };
                saveRecords();
                closeModal(dom.formModal.id);
                render();
                notify(
                    'Destination Updated',
                    `"${payload.name}" was updated and saved to browser localStorage.`
                );
            }
        } else {
            const newRecord = {
                id: generateId(payload.name),
                ...payload,
                alt: `${payload.name} in ${payload.region}, Ethiopia`,
                packageCount: 0,
                createdDate: todayIso()
            };
            state.records.unshift(newRecord);
            saveRecords();
            closeModal(dom.formModal.id);
            render();
            notify(
                'Destination Added',
                `"${newRecord.name}" was added to the local prototype dataset (localStorage).`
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
        state.records = state.records.filter((r) => r.id !== state.deletingId);
        state.deletingId = null;
        saveRecords();
        closeModal(dom.deleteModal.id);
        render();
        notify(
            'Destination Deleted',
            `"${target.name}" was removed from browser localStorage.`
        );
    }

    function handleFileSelection(e) {
        const file = e.target.files && e.target.files[0];
        if (!file) return;

        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
            setFieldError(dom.imageValueInput, 'destImageError', 'Unsupported file format. Choose JPG, PNG, or WebP.');
            e.target.value = '';
            return;
        }

        if (file.size > MAX_UPLOAD_BYTES) {
            setFieldError(dom.imageValueInput, 'destImageError', 'Image exceeds 1.5 MB limit for localStorage. Choose a smaller file.');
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
            setFieldError(dom.imageValueInput, 'destImageError', 'Unable to read image file.');
        };
        reader.readAsDataURL(file);
    }

    /* ----------------------------------------------------------------------
       Event Wiring
       ---------------------------------------------------------------------- */
    function clearAllFilters() {
        state.searchQuery = '';
        state.regionFilter = 'all';
        state.statusFilter = 'all';
        syncFilterControls();
        renderListing();
    }

    function bindPageEvents() {
        const addBtn = document.getElementById('destAddBtn');
        const resetBtn = document.getElementById('destResetDemoBtn');
        const searchInput = document.getElementById('destSearchInput');
        const searchClear = document.getElementById('destSearchClearBtn');
        const regionSelect = document.getElementById('destRegionFilter');
        const statusSelect = document.getElementById('destStatusFilter');
        const clearBtn = document.getElementById('destClearFiltersBtn');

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

        if (regionSelect) {
            regionSelect.addEventListener('change', (e) => {
                state.regionFilter = e.target.value;
                syncFilterControls();
                renderListing();
            });
        }

        if (statusSelect) {
            statusSelect.addEventListener('change', (e) => {
                state.statusFilter = e.target.value;
                syncFilterControls();
                renderListing();
            });
        }

        if (clearBtn) {
            clearBtn.addEventListener('click', clearAllFilters);
        }

        /* Delegated actions inside Destinations view */
        dom.root.addEventListener('click', (e) => {
            if (e.target.closest('[data-dest-home]')) {
                if (typeof state.navigateToDashboard === 'function') {
                    state.navigateToDashboard();
                }
                return;
            }

            const viewBtn = e.target.closest('[data-view-mode]');
            if (viewBtn) {
                saveViewMode(viewBtn.getAttribute('data-view-mode'));
                syncFilterControls();
                renderListing();
                return;
            }

            const actionBtn = e.target.closest('[data-dest-action]');
            if (actionBtn) {
                const action = actionBtn.getAttribute('data-dest-action');
                const id = actionBtn.getAttribute('data-id');
                if (action === 'view') openDetailModal(id);
                else if (action === 'edit') openEditModal(id);
                else if (action === 'delete') openDeleteModal(id);
                return;
            }

            if (e.target.closest('[data-empty-clear]')) {
                clearAllFilters();
            } else if (e.target.closest('[data-empty-add]')) {
                openAddModal();
            } else if (e.target.closest('[data-empty-reset]')) {
                resetDemoData();
            }
        });
    }

    function bindModalEvents() {
        /* Close buttons and backdrop click */
        document.querySelectorAll('[data-modal-close]').forEach((btn) => {
            btn.addEventListener('click', () => {
                closeModal(btn.getAttribute('data-modal-close'));
            });
        });

        [dom.formModal, dom.detailModal, dom.deleteModal].forEach((modal) => {
            if (!modal) return;
            modal.addEventListener('click', (e) => {
                if (e.target === modal) {
                    closeModal(modal.id);
                }
            });
        });

        /* Form events */
        dom.form.addEventListener('submit', handleFormSubmit);
        dom.shortDescInput.addEventListener('input', () => {
            updateShortDescCount();
            clearFieldError(dom.shortDescInput, 'destShortDescError');
        });
        dom.nameInput.addEventListener('input', () => clearFieldError(dom.nameInput, 'destNameError'));
        dom.cityInput.addEventListener('input', () => clearFieldError(dom.cityInput, 'destCityError'));
        dom.regionInput.addEventListener('change', () => clearFieldError(dom.regionInput, 'destRegionError'));
        dom.fullDescInput.addEventListener('input', () => clearFieldError(dom.fullDescInput, 'destFullDescError'));

        dom.presetThumbs.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-preset-src]');
            if (!btn) return;
            dom.imageFileInput.value = '';
            setSelectedImage(
                btn.getAttribute('data-preset-src'),
                `Selected preset: ${btn.getAttribute('title')}`
            );
        });

        dom.imageFileInput.addEventListener('change', handleFileSelection);

        /* Detail modal -> Edit shortcut */
        dom.detailEditBtn.addEventListener('click', () => {
            const id = state.viewingId;
            closeModal(dom.detailModal.id, true);
            if (id) openEditModal(id);
        });

        /* Delete confirmation button */
        dom.confirmDeleteBtn.addEventListener('click', handleConfirmDelete);

        /* Keyboard Escape & Tab focus trap inside active modal */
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
    window.DestinationsModule = {
        init(options) {
            if (options) {
                state.onDataChange = options.onDataChange || null;
                state.showToast = options.showToast || null;
                state.navigateToDashboard = options.navigateToDashboard || null;
            }
            loadViewMode();
            loadRecords();
            populateFormSelects();
            bindModalEvents();
            if (typeof state.onDataChange === 'function') {
                state.onDataChange(getStats());
            }
        },
        render,
        getStats,
        getRecords() {
            return state.records.map((r) => ({ ...r }));
        },
        getById(id) {
            const match = state.records.find((r) => r.id === id);
            return match ? { ...match } : null;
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
