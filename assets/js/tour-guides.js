/* ==========================================================================
   GROUP 5 TOUR MANAGEMENT — TOUR GUIDES MANAGEMENT MODULE (MILESTONE 4)
   Frontend-only CRUD prototype persisted in localStorage (g5-tour-guides-v1).
   SECURITY NOTE: Professional guide profiles only — NO passwords or auth data.
   `userId` is reserved (null) for future PHP backend account linking.
   ========================================================================== */

(function () {
    'use strict';

    const data = window.TOUR_DATA;
    if (!data) return;

    const STORAGE_KEYS = {
        records: 'g5-tour-guides-v1',
        viewMode: 'g5-tour-guides-view'
    };

    const MAX_UPLOAD_BYTES = 1.5 * 1024 * 1024; // 1.5 MB limit for localStorage safety
    const VALID_AVAILABILITY = ['Available', 'On Tour', 'Unavailable'];
    const VALID_STATUS = ['Active', 'Inactive'];

    /* Module UI & data state */
    const state = {
        records: [],
        searchQuery: '',
        statusFilter: 'all',
        languageFilter: 'all',
        specialtyFilter: 'all',
        availabilityFilter: 'all',
        viewMode: 'grid',
        editingId: null,
        deletingId: null,
        viewingId: null,
        activeModalId: null,
        lastFocusedEl: null,
        selectedLanguages: [],
        selectedSpecialties: [],
        onDataChange: null,
        showToast: null,
        navigateToDashboard: null
    };

    /* Cached DOM references */
    const dom = {
        root: document.getElementById('tourGuidesView'),
        formModal: document.getElementById('guideFormModal'),
        form: document.getElementById('guideForm'),
        formEyebrow: document.getElementById('guideFormEyebrow'),
        formTitle: document.getElementById('guideFormModalTitle'),
        saveBtn: document.getElementById('guideSaveBtn'),
        idInput: document.getElementById('guideIdInput'),
        nameInput: document.getElementById('guideNameInput'),
        emailInput: document.getElementById('guideEmailInput'),
        phoneInput: document.getElementById('guidePhoneInput'),
        expInput: document.getElementById('guideExpInput'),
        availabilityInput: document.getElementById('guideAvailabilityInput'),
        statusInput: document.getElementById('guideStatusInput'),
        certsInput: document.getElementById('guideCertsInput'),
        bioInput: document.getElementById('guideBioInput'),
        bioCount: document.getElementById('guideBioCount'),
        languagesGroup: document.getElementById('guideLanguagesGroup'),
        langCount: document.getElementById('guideLangCount'),
        specialtiesGroup: document.getElementById('guideSpecialtiesGroup'),
        specCount: document.getElementById('guideSpecCount'),
        imagePreview: document.getElementById('guideImagePreview'),
        previewInitials: document.getElementById('guidePreviewInitials'),
        imageValueInput: document.getElementById('guideImageValueInput'),
        imageFileInput: document.getElementById('guideImageFileInput'),
        clearImageBtn: document.getElementById('guideClearImageBtn'),
        presetThumbs: document.getElementById('guidePresetThumbs'),
        uploadHint: document.getElementById('guideUploadHint'),
        detailModal: document.getElementById('guideDetailModal'),
        detailAvatar: document.getElementById('guideDetailAvatar'),
        detailStatus: document.getElementById('guideDetailStatus'),
        detailAvailability: document.getElementById('guideDetailAvailability'),
        detailName: document.getElementById('guideDetailName'),
        detailExperience: document.getElementById('guideDetailExperience'),
        detailAvailabilitySelect: document.getElementById('guideDetailAvailabilitySelect'),
        detailToggleStatusBtn: document.getElementById('guideDetailToggleStatusBtn'),
        detailExpBox: document.getElementById('guideDetailExpBox'),
        detailDateAdded: document.getElementById('guideDetailDateAdded'),
        detailAccountLink: document.getElementById('guideDetailAccountLink'),
        detailId: document.getElementById('guideDetailId'),
        detailEmail: document.getElementById('guideDetailEmail'),
        detailPhone: document.getElementById('guideDetailPhone'),
        detailBio: document.getElementById('guideDetailBio'),
        detailLanguages: document.getElementById('guideDetailLanguages'),
        detailSpecialties: document.getElementById('guideDetailSpecialties'),
        detailCertifications: document.getElementById('guideDetailCertifications'),
        detailEditBtn: document.getElementById('guideDetailEditBtn'),
        deleteModal: document.getElementById('guideDeleteModal'),
        deleteTargetName: document.getElementById('guideDeleteTargetName'),
        confirmDeleteBtn: document.getElementById('guideConfirmDeleteBtn')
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

    function getInitials(fullName) {
        const parts = String(fullName || 'TG')
            .trim()
            .split(/\s+/)
            .filter(Boolean);
        if (!parts.length) return 'TG';
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }

    function generateId(name) {
        const slug = String(name || 'guide')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '')
            .slice(0, 24) || 'profile';
        const suffix = Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 4);
        return `guide-${slug}-${suffix}`;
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

    function statusClass(status) {
        return status === 'Active' ? 'status-confirmed' : 'status-inactive';
    }

    function availabilityClass(availability) {
        if (availability === 'Available') return 'avail-available';
        if (availability === 'On Tour') return 'avail-on-tour';
        return 'avail-unavailable';
    }

    function experienceLabel(years) {
        const y = Number(years) || 0;
        return `${y} yr${y === 1 ? '' : 's'} exp`;
    }

    /* Render avatar markup with automatic initials fallback if image missing/broken */
    function renderAvatarInner(guide) {
        const initials = escapeHtml(getInitials(guide.fullName));
        if (guide.profileImage) {
            return `
                <img src="${escapeHtml(guide.profileImage)}" alt="${escapeHtml(guide.fullName)} portrait" loading="lazy" data-guide-img>
                <span class="guide-avatar-fallback" hidden>${initials}</span>
            `;
        }
        return `<span class="guide-avatar-fallback">${initials}</span>`;
    }

    /* Attach error fallback handlers so broken images never show broken icons */
    function attachImageFallbacks(scopeEl) {
        if (!scopeEl) return;
        scopeEl.querySelectorAll('img[data-guide-img]').forEach((img) => {
            if (img.dataset.fallbackBound) return;
            img.dataset.fallbackBound = '1';
            const applyFallback = () => {
                img.hidden = true;
                const fallback = img.nextElementSibling;
                if (fallback) fallback.hidden = false;
            };
            img.addEventListener('error', applyFallback);
            if (img.complete && img.naturalWidth === 0) {
                applyFallback();
            }
        });
    }

    /* ----------------------------------------------------------------------
       localStorage Persistence (safe validation, never overwrites valid data)
       ---------------------------------------------------------------------- */
    function isValidGuideRecord(item) {
        return (
            item &&
            typeof item === 'object' &&
            typeof item.id === 'string' &&
            item.id.trim().length > 0 &&
            typeof item.fullName === 'string' &&
            item.fullName.trim().length > 0 &&
            typeof item.email === 'string' &&
            Array.isArray(item.languages) &&
            Array.isArray(item.specialties)
        );
    }

    function normalizeRecord(item) {
        return {
            id: String(item.id).trim(),
            userId: item.userId ? String(item.userId) : null, // Future PHP users.id link
            fullName: String(item.fullName).trim(),
            email: String(item.email).trim(),
            phone: String(item.phone || '').trim(),
            profileImage: typeof item.profileImage === 'string' ? item.profileImage : '',
            bio: String(item.bio || '').trim(),
            yearsExperience: Math.max(0, Math.min(60, Number(item.yearsExperience) || 0)),
            languages: Array.isArray(item.languages) ? item.languages.filter(Boolean).map(String) : [],
            specialties: Array.isArray(item.specialties) ? item.specialties.filter(Boolean).map(String) : [],
            certifications: String(item.certifications || '').trim(),
            availability: VALID_AVAILABILITY.includes(item.availability) ? item.availability : 'Available',
            status: VALID_STATUS.includes(item.status) ? item.status : 'Active',
            dateAdded: typeof item.dateAdded === 'string' && item.dateAdded ? item.dateAdded : todayIso()
        };
    }

    function cloneSeedRecords() {
        return (data.tourGuideRecords || []).map((g) => normalizeRecord(g));
    }

    function loadRecords() {
        try {
            const raw = localStorage.getItem(STORAGE_KEYS.records);
            if (raw !== null) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && parsed.every(isValidGuideRecord)) {
                    state.records = parsed.map(normalizeRecord);
                    return;
                }
            }
        } catch (err) {
            /* Fall back safely to seeded demo guides if localStorage is corrupt/unavailable */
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
                'Could not persist to localStorage (try a smaller portrait image). Changes stay active for this session.'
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
        state.languageFilter = 'all';
        state.specialtyFilter = 'all';
        state.availabilityFilter = 'all';
        saveRecords();
        render();
        notify('Demo Guides Restored', 'All 6 fictional Ethiopian tour guides have been restored to localStorage.');
    }

    /* ----------------------------------------------------------------------
       Derived Statistics & Combined Filtering
       ---------------------------------------------------------------------- */
    function getStats() {
        const total = state.records.length;
        const active = state.records.filter((g) => g.status === 'Active').length;
        const inactive = total - active;
        const available = state.records.filter(
            (g) => g.status === 'Active' && g.availability === 'Available'
        ).length;
        return { total, active, inactive, available };
    }

    function getUniqueLanguages() {
        const set = new Set();
        state.records.forEach((g) => g.languages.forEach((l) => set.add(l)));
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }

    function getUniqueSpecialties() {
        const set = new Set();
        state.records.forEach((g) => g.specialties.forEach((s) => set.add(s)));
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }

    function getFilteredRecords() {
        const query = state.searchQuery.trim().toLowerCase();
        return state.records.filter((guide) => {
            if (state.statusFilter !== 'all' && guide.status !== state.statusFilter) return false;
            if (state.availabilityFilter !== 'all' && guide.availability !== state.availabilityFilter) return false;
            if (state.languageFilter !== 'all' && !guide.languages.includes(state.languageFilter)) return false;
            if (state.specialtyFilter !== 'all' && !guide.specialties.includes(state.specialtyFilter)) return false;
            if (!query) return true;
            return (
                guide.fullName.toLowerCase().includes(query) ||
                guide.email.toLowerCase().includes(query) ||
                guide.phone.toLowerCase().includes(query)
            );
        });
    }

    function hasActiveFilters() {
        return (
            state.searchQuery.trim().length > 0 ||
            state.statusFilter !== 'all' ||
            state.languageFilter !== 'all' ||
            state.specialtyFilter !== 'all' ||
            state.availabilityFilter !== 'all'
        );
    }

    /* ----------------------------------------------------------------------
       Page Shell & Dynamic Rendering
       ---------------------------------------------------------------------- */
    function buildPageShell() {
        if (!dom.root) return;

        dom.root.innerHTML = `
            <!-- Tour Guides Page Header -->
            <header class="page-header-card">
                <div class="page-header-copy">
                    <nav class="inline-breadcrumb" aria-label="Tour Guides Breadcrumb">
                        <button type="button" class="crumb-link" data-guide-home>Dashboard</button>
                        <span class="breadcrumb-sep" aria-hidden="true">/</span>
                        <span class="breadcrumb-current" aria-current="page">Tour Guides</span>
                    </nav>
                    <div class="page-title-row">
                        <h1 class="welcome-title page-title">Tour Guides</h1>
                        <span class="count-pill" id="guideHeaderCount">0 guides</span>
                    </div>
                    <p class="welcome-subtitle">
                        Manage licensed guide profiles, languages, specialties, availability, and active directory status.
                    </p>
                </div>

                <div class="page-header-actions">
                    <button type="button" class="btn btn-secondary btn-sm" id="guideResetDemoBtn" title="Restore the 6 default sample tour guides">
                        ${iconSvg('rotateCcw')}
                        <span>Reset Demo</span>
                    </button>
                    <button type="button" class="btn btn-primary" id="guideAddBtn">
                        ${iconSvg('plus')}
                        <span>Add New Guide</span>
                    </button>
                </div>
            </header>

            <!-- Summary Statistics -->
            <section class="stats-grid" id="guideStatsGrid" aria-label="Tour Guide Summary Statistics"></section>

            <!-- Prototype & Account Boundary Banner -->
            <div class="prototype-strip" role="note">
                <span class="prototype-strip-dot" aria-hidden="true"></span>
                <p>
                    <strong>Local Prototype Mode:</strong> Fictional guide profiles are saved in <code>localStorage</code> (<code>g5-tour-guides-v1</code>).
                    Profiles are intentionally separated from login accounts — no passwords or authentication credentials are stored here.
                </p>
            </div>

            <!-- Controls & Listing Card -->
            <section class="card dest-manager-card" aria-label="Tour Guides Directory">
                <div class="guide-toolbar">
                    <label class="dest-search-field" for="guideSearchInput">
                        ${iconSvg('search')}
                        <input
                            type="search"
                            id="guideSearchInput"
                            placeholder="Search by guide name, email, or phone..."
                            autocomplete="off"
                            aria-label="Search tour guides"
                        >
                        <button type="button" class="search-clear" id="guideSearchClearBtn" aria-label="Clear guide search" hidden>
                            ${iconSvg('x')}
                        </button>
                    </label>

                    <div class="view-toggle" role="group" aria-label="Display layout">
                        <button type="button" class="view-toggle-btn" data-guide-view-mode="grid" aria-pressed="true" aria-label="Card view" title="Card view">
                            ${iconSvg('grid')}
                            <span>Cards</span>
                        </button>
                        <button type="button" class="view-toggle-btn" data-guide-view-mode="table" aria-pressed="false" aria-label="Table view" title="Table view">
                            ${iconSvg('list')}
                            <span>Table</span>
                        </button>
                    </div>
                </div>

                <div class="guide-filter-bar">
                    <select id="guideStatusFilter" class="filter-select" aria-label="Filter by status">
                        <option value="all">All Statuses</option>
                        <option value="Active">Active</option>
                        <option value="Inactive">Inactive</option>
                    </select>

                    <select id="guideAvailabilityFilter" class="filter-select" aria-label="Filter by availability">
                        <option value="all">All Availability</option>
                        <option value="Available">Available</option>
                        <option value="On Tour">On Tour</option>
                        <option value="Unavailable">Unavailable</option>
                    </select>

                    <select id="guideLanguageFilter" class="filter-select" aria-label="Filter by language">
                        <option value="all">All Languages</option>
                    </select>

                    <select id="guideSpecialtyFilter" class="filter-select" aria-label="Filter by specialty">
                        <option value="all">All Specialties</option>
                    </select>

                    <button type="button" class="btn btn-ghost btn-sm" id="guideClearFiltersBtn" hidden>
                        Clear Filters
                    </button>
                </div>

                <div class="dest-results-meta">
                    <span id="guideResultsText">Showing 0 guides</span>
                    <span class="demo-tag">Fictional sample guide profiles</span>
                </div>

                <div id="guideListingContainer"></div>
            </section>
        `;

        bindPageEvents();
    }

    function renderStatsCards() {
        const stats = getStats();
        const statsGrid = document.getElementById('guideStatsGrid');
        const headerCount = document.getElementById('guideHeaderCount');

        if (headerCount) {
            headerCount.textContent = `${stats.total} guide${stats.total === 1 ? '' : 's'}`;
        }
        if (!statsGrid) return;

        const cards = [
            {
                label: 'Total Guides',
                value: stats.total,
                note: 'Profiles stored locally',
                icon: 'guides',
                accent: 'primary'
            },
            {
                label: 'Active Guides',
                value: stats.active,
                note: `${stats.total ? Math.round((stats.active / stats.total) * 100) : 0}% of directory active`,
                icon: 'userCheck',
                accent: 'gold'
            },
            {
                label: 'Inactive Guides',
                value: stats.inactive,
                note: stats.inactive === 0 ? 'All guide profiles active' : 'Paused or off-season',
                icon: 'pauseCircle',
                accent: 'primary'
            },
            {
                label: 'Available Guides',
                value: stats.available,
                note: 'Active & ready for tours',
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
                        <div class="stat-value">${c.value}</div>
                        <div class="stat-footer">
                            <span class="stat-comparison">${escapeHtml(c.note)}</span>
                        </div>
                    </article>
                `
            )
            .join('');
    }

    function populateDynamicFilterOptions(selectEl, defaultLabel, items, activeValue) {
        if (!selectEl) return activeValue;
        const safeValue = activeValue !== 'all' && !items.includes(activeValue) ? 'all' : activeValue;
        selectEl.innerHTML =
            `<option value="all">${escapeHtml(defaultLabel)}</option>` +
            items
                .map(
                    (val) =>
                        `<option value="${escapeHtml(val)}"${safeValue === val ? ' selected' : ''}>${escapeHtml(val)}</option>`
                )
                .join('');
        return safeValue;
    }

    function syncFilterControls() {
        const searchInput = document.getElementById('guideSearchInput');
        const searchClear = document.getElementById('guideSearchClearBtn');
        const statusSelect = document.getElementById('guideStatusFilter');
        const availSelect = document.getElementById('guideAvailabilityFilter');
        const langSelect = document.getElementById('guideLanguageFilter');
        const specSelect = document.getElementById('guideSpecialtyFilter');
        const clearBtn = document.getElementById('guideClearFiltersBtn');

        if (searchInput && searchInput.value !== state.searchQuery) {
            searchInput.value = state.searchQuery;
        }
        if (searchClear) {
            searchClear.hidden = state.searchQuery.trim().length === 0;
        }
        if (statusSelect) statusSelect.value = state.statusFilter;
        if (availSelect) availSelect.value = state.availabilityFilter;

        state.languageFilter = populateDynamicFilterOptions(
            langSelect,
            'All Languages',
            getUniqueLanguages(),
            state.languageFilter
        );
        state.specialtyFilter = populateDynamicFilterOptions(
            specSelect,
            'All Specialties',
            getUniqueSpecialties(),
            state.specialtyFilter
        );

        if (clearBtn) clearBtn.hidden = !hasActiveFilters();

        dom.root.querySelectorAll('[data-guide-view-mode]').forEach((btn) => {
            const active = btn.getAttribute('data-guide-view-mode') === state.viewMode;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
        });
    }

    function renderEmptyState() {
        if (hasActiveFilters()) {
            return `
                <div class="empty-state dest-empty">
                    <div class="empty-icon">${iconSvg('search')}</div>
                    <h3>No matching tour guides</h3>
                    <p>Try broadening your search or clearing one or more active filters.</p>
                    <button type="button" class="btn btn-secondary btn-sm" data-guide-empty-clear>Clear All Filters</button>
                </div>
            `;
        }
        return `
            <div class="empty-state dest-empty">
                <div class="empty-icon">${iconSvg('guides')}</div>
                <h3>No tour guides registered</h3>
                <p>Add a guide profile or restore the 6 fictional Ethiopian demonstration guides.</p>
                <div class="empty-actions">
                    <button type="button" class="btn btn-primary btn-sm" data-guide-empty-add>Add New Guide</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-guide-empty-reset>Restore Demo Data</button>
                </div>
            </div>
        `;
    }

    function renderTagChips(items, variantClass, maxVisible) {
        if (!Array.isArray(items) || !items.length) {
            return '<span class="guide-tag guide-tag-muted">None listed</span>';
        }
        const limit = maxVisible || items.length;
        const shown = items.slice(0, limit);
        const extra = items.length - shown.length;
        return (
            shown
                .map((item) => `<span class="guide-tag ${variantClass}">${escapeHtml(item)}</span>`)
                .join('') +
            (extra > 0
                ? `<span class="guide-tag guide-tag-muted" title="${escapeHtml(items.slice(limit).join(', '))}">+${extra}</span>`
                : '')
        );
    }

    function renderGridView(records) {
        if (!records.length) return renderEmptyState();

        return `
            <div class="guide-mgmt-grid">
                ${records
                    .map(
                        (guide) => `
                            <article class="card guide-card" data-guide-id="${escapeHtml(guide.id)}">
                                <div class="guide-card-top">
                                    <div class="guide-avatar guide-avatar-lg">
                                        ${renderAvatarInner(guide)}
                                    </div>
                                    <div class="guide-card-head">
                                        <div class="guide-badges-inline">
                                            <span class="status-badge ${statusClass(guide.status)}">${escapeHtml(guide.status)}</span>
                                            <span class="status-badge ${availabilityClass(guide.availability)}">${escapeHtml(guide.availability)}</span>
                                        </div>
                                        <h3 class="guide-card-name">${escapeHtml(guide.fullName)}</h3>
                                        <span class="guide-exp-text">${escapeHtml(experienceLabel(guide.yearsExperience))}</span>
                                    </div>
                                </div>

                                <div class="guide-meta-group">
                                    <span class="guide-meta-label">Languages</span>
                                    <div class="guide-tags-row">${renderTagChips(guide.languages, 'guide-tag-lang', 4)}</div>
                                </div>

                                <div class="guide-meta-group">
                                    <span class="guide-meta-label">Specialties</span>
                                    <div class="guide-tags-row">${renderTagChips(guide.specialties, 'guide-tag-spec', 3)}</div>
                                </div>

                                <div class="guide-inline-controls">
                                    <label class="visually-hidden" for="cardAvail-${escapeHtml(guide.id)}">Availability for ${escapeHtml(guide.fullName)}</label>
                                    <select
                                        id="cardAvail-${escapeHtml(guide.id)}"
                                        class="filter-select guide-mini-select"
                                        data-guide-quick-avail="${escapeHtml(guide.id)}"
                                        title="Update availability"
                                    >
                                        ${VALID_AVAILABILITY.map(
                                            (opt) => `<option value="${opt}"${guide.availability === opt ? ' selected' : ''}>${opt}</option>`
                                        ).join('')}
                                    </select>
                                    <button
                                        type="button"
                                        class="action-chip guide-status-toggle"
                                        data-guide-action="toggle-status"
                                        data-id="${escapeHtml(guide.id)}"
                                        title="${guide.status === 'Active' ? 'Set Inactive' : 'Set Active'}"
                                    >
                                        ${guide.status === 'Active' ? 'Deactivate' : 'Activate'}
                                    </button>
                                </div>

                                <div class="card-actions-row">
                                    <button type="button" class="action-chip" data-guide-action="view" data-id="${escapeHtml(guide.id)}" aria-label="View profile for ${escapeHtml(guide.fullName)}">
                                        ${iconSvg('eye')}
                                        <span>View</span>
                                    </button>
                                    <button type="button" class="action-chip" data-guide-action="edit" data-id="${escapeHtml(guide.id)}" aria-label="Edit ${escapeHtml(guide.fullName)}">
                                        ${iconSvg('edit')}
                                        <span>Edit</span>
                                    </button>
                                    <button type="button" class="action-chip action-chip-danger" data-guide-action="delete" data-id="${escapeHtml(guide.id)}" aria-label="Delete ${escapeHtml(guide.fullName)}">
                                        ${iconSvg('trash')}
                                        <span>Delete</span>
                                    </button>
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
                <table class="data-table guide-table">
                    <thead>
                        <tr>
                            <th scope="col">Guide</th>
                            <th scope="col">Experience</th>
                            <th scope="col">Languages</th>
                            <th scope="col">Specialties</th>
                            <th scope="col">Availability</th>
                            <th scope="col">Status</th>
                            <th scope="col" class="col-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${records
                            .map(
                                (guide) => `
                                    <tr data-guide-id="${escapeHtml(guide.id)}">
                                        <td>
                                            <div class="dest-table-cell">
                                                <div class="guide-avatar guide-avatar-sm">
                                                    ${renderAvatarInner(guide)}
                                                </div>
                                                <div class="customer-cell">
                                                    <span class="customer-name">${escapeHtml(guide.fullName)}</span>
                                                    <span class="customer-origin">${escapeHtml(guide.email)}</span>
                                                    <span class="customer-origin">${escapeHtml(guide.phone)}</span>
                                                </div>
                                            </div>
                                        </td>
                                        <td><span class="participant-chip">${guide.yearsExperience} yr${guide.yearsExperience === 1 ? '' : 's'}</span></td>
                                        <td><div class="guide-tags-row">${renderTagChips(guide.languages, 'guide-tag-lang', 2)}</div></td>
                                        <td><div class="guide-tags-row">${renderTagChips(guide.specialties, 'guide-tag-spec', 2)}</div></td>
                                        <td>
                                            <label class="visually-hidden" for="tblAvail-${escapeHtml(guide.id)}">Availability for ${escapeHtml(guide.fullName)}</label>
                                            <select
                                                id="tblAvail-${escapeHtml(guide.id)}"
                                                class="filter-select guide-table-select"
                                                data-guide-quick-avail="${escapeHtml(guide.id)}"
                                            >
                                                ${VALID_AVAILABILITY.map(
                                                    (opt) => `<option value="${opt}"${guide.availability === opt ? ' selected' : ''}>${opt}</option>`
                                                ).join('')}
                                            </select>
                                        </td>
                                        <td>
                                            <button
                                                type="button"
                                                class="status-badge status-toggle-pill ${statusClass(guide.status)}"
                                                data-guide-action="toggle-status"
                                                data-id="${escapeHtml(guide.id)}"
                                                title="Click to toggle Active / Inactive"
                                                aria-label="Toggle status for ${escapeHtml(guide.fullName)} (currently ${escapeHtml(guide.status)})"
                                            >
                                                ${escapeHtml(guide.status)}
                                            </button>
                                        </td>
                                        <td class="col-right">
                                            <div class="table-actions">
                                                <button type="button" class="table-action-btn" data-guide-action="view" data-id="${escapeHtml(guide.id)}" title="View Profile" aria-label="View profile for ${escapeHtml(guide.fullName)}">
                                                    ${iconSvg('eye')}
                                                </button>
                                                <button type="button" class="table-action-btn" data-guide-action="edit" data-id="${escapeHtml(guide.id)}" title="Edit" aria-label="Edit ${escapeHtml(guide.fullName)}">
                                                    ${iconSvg('edit')}
                                                </button>
                                                <button type="button" class="table-action-btn table-action-danger" data-guide-action="delete" data-id="${escapeHtml(guide.id)}" title="Delete" aria-label="Delete ${escapeHtml(guide.fullName)}">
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
        const container = document.getElementById('guideListingContainer');
        const resultsText = document.getElementById('guideResultsText');
        if (!container) return;

        const filtered = getFilteredRecords();
        if (resultsText) {
            const total = state.records.length;
            resultsText.textContent = hasActiveFilters()
                ? `Showing ${filtered.length} of ${total} guide${total === 1 ? '' : 's'}`
                : `Showing all ${total} guide${total === 1 ? '' : 's'}`;
        }

        container.innerHTML =
            state.viewMode === 'table' ? renderTableView(filtered) : renderGridView(filtered);
        attachImageFallbacks(container);
    }

    function render() {
        if (!dom.root) return;
        if (!dom.root.querySelector('#guideListingContainer')) {
            buildPageShell();
        }
        renderStatsCards();
        syncFilterControls();
        renderListing();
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
       Form Controls: Presets, Checkboxes & Validation
       ---------------------------------------------------------------------- */
    function populatePresetPortraits() {
        if (!dom.presetThumbs) return;
        const presets = data.guidePortraitPresets || [];
        dom.presetThumbs.innerHTML = presets
            .map(
                (preset) => `
                    <button
                        type="button"
                        class="preset-portrait-btn"
                        role="radio"
                        aria-checked="false"
                        data-guide-preset-src="${escapeHtml(preset.src)}"
                        title="${escapeHtml(preset.label)}"
                        aria-label="${escapeHtml(preset.label)}"
                    >
                        <img src="${escapeHtml(preset.src)}" alt="${escapeHtml(preset.label)}" data-guide-img>
                        <span class="guide-avatar-fallback" hidden>${escapeHtml(preset.label.slice(-1))}</span>
                    </button>
                `
            )
            .join('');
        attachImageFallbacks(dom.presetThumbs);
    }

    function updatePreviewImage(src, hintText) {
        const cleanSrc = typeof src === 'string' ? src.trim() : '';
        dom.imageValueInput.value = cleanSrc;
        dom.previewInitials.textContent = getInitials(dom.nameInput.value || 'Tour Guide');

        if (cleanSrc) {
            dom.imagePreview.hidden = false;
            dom.previewInitials.hidden = true;
            dom.imagePreview.src = cleanSrc;
        } else {
            dom.imagePreview.removeAttribute('src');
            dom.imagePreview.hidden = true;
            dom.previewInitials.hidden = false;
        }

        if (hintText && dom.uploadHint) {
            dom.uploadHint.textContent = hintText;
        }

        dom.presetThumbs.querySelectorAll('.preset-portrait-btn').forEach((btn) => {
            const match = Boolean(cleanSrc) && btn.getAttribute('data-guide-preset-src') === cleanSrc;
            btn.classList.toggle('selected', match);
            btn.setAttribute('aria-checked', String(match));
        });
        clearFieldError(dom.imageValueInput, 'guideImageError');
    }

    function renderCheckboxGroup(container, optionsList, selectedValues, attrName) {
        if (!container) return;
        const merged = Array.from(new Set([...(optionsList || []), ...selectedValues]));
        container.innerHTML = merged
            .map((val) => {
                const checked = selectedValues.includes(val);
                return `
                    <label class="tag-check-pill${checked ? ' checked' : ''}">
                        <input type="checkbox" value="${escapeHtml(val)}" ${checked ? 'checked' : ''} ${attrName}>
                        <span>${escapeHtml(val)}</span>
                    </label>
                `;
            })
            .join('');
    }

    function updateMultiCounts() {
        dom.langCount.textContent = `${state.selectedLanguages.length} selected`;
        dom.specCount.textContent = `${state.selectedSpecialties.length} selected`;
    }

    function updateBioCount() {
        dom.bioCount.textContent = `${dom.bioInput.value.length} / 500`;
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
        clearFieldError(dom.nameInput, 'guideNameError');
        clearFieldError(dom.emailInput, 'guideEmailError');
        clearFieldError(dom.phoneInput, 'guidePhoneError');
        clearFieldError(dom.expInput, 'guideExpError');
        clearFieldError(dom.bioInput, 'guideBioError');
        clearFieldError(null, 'guideLanguagesError');
        clearFieldError(null, 'guideSpecialtiesError');
        clearFieldError(dom.imageValueInput, 'guideImageError');
    }

    function validateForm() {
        clearAllFormErrors();
        let firstInvalid = null;

        const fullName = dom.nameInput.value.trim();
        const email = dom.emailInput.value.trim();
        const phone = dom.phoneInput.value.trim();
        const yearsExpRaw = dom.expInput.value;
        const yearsExperience = yearsExpRaw === '' ? NaN : Number(yearsExpRaw);
        const bio = dom.bioInput.value.trim();
        const certifications = dom.certsInput.value.trim();
        const profileImage = dom.imageValueInput.value.trim();

        const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
        const phonePattern = /^[+\d][\d\s\-()]{6,20}$/;

        if (!fullName || fullName.length < 3) {
            setFieldError(dom.nameInput, 'guideNameError', 'Enter the guide’s full name (at least 3 characters).');
            firstInvalid = firstInvalid || dom.nameInput;
        }

        if (!email || !emailPattern.test(email)) {
            setFieldError(dom.emailInput, 'guideEmailError', 'Enter a valid email address.');
            firstInvalid = firstInvalid || dom.emailInput;
        } else {
            const duplicateEmail = state.records.find(
                (r) => r.email.toLowerCase() === email.toLowerCase() && r.id !== state.editingId
            );
            if (duplicateEmail) {
                setFieldError(dom.emailInput, 'guideEmailError', 'Another guide profile already uses this email.');
                firstInvalid = firstInvalid || dom.emailInput;
            }
        }

        if (!phone || !phonePattern.test(phone)) {
            setFieldError(dom.phoneInput, 'guidePhoneError', 'Enter a valid phone number (7+ digits).');
            firstInvalid = firstInvalid || dom.phoneInput;
        }

        if (!Number.isInteger(yearsExperience) || yearsExperience < 0 || yearsExperience > 60) {
            setFieldError(dom.expInput, 'guideExpError', 'Enter a whole number between 0 and 60 years.');
            firstInvalid = firstInvalid || dom.expInput;
        }

        if (!bio || bio.length < 20) {
            setFieldError(dom.bioInput, 'guideBioError', 'Write a short biography (at least 20 characters).');
            firstInvalid = firstInvalid || dom.bioInput;
        }

        if (!state.selectedLanguages.length) {
            setFieldError(null, 'guideLanguagesError', 'Select at least one spoken language.');
            firstInvalid = firstInvalid || dom.languagesGroup.querySelector('input');
        }

        if (!state.selectedSpecialties.length) {
            setFieldError(null, 'guideSpecialtiesError', 'Select at least one tour specialty.');
            firstInvalid = firstInvalid || dom.specialtiesGroup.querySelector('input');
        }

        if (firstInvalid && typeof firstInvalid.focus === 'function') {
            firstInvalid.focus();
            return null;
        }

        return {
            fullName,
            email,
            phone,
            yearsExperience,
            availability: VALID_AVAILABILITY.includes(dom.availabilityInput.value)
                ? dom.availabilityInput.value
                : 'Available',
            status: VALID_STATUS.includes(dom.statusInput.value)
                ? dom.statusInput.value
                : 'Active',
            certifications,
            bio,
            languages: [...state.selectedLanguages],
            specialties: [...state.selectedSpecialties],
            profileImage
        };
    }

    /* ----------------------------------------------------------------------
       CRUD Modal Openers & Quick Actions
       ---------------------------------------------------------------------- */
    function openAddModal() {
        state.editingId = null;
        dom.form.reset();
        clearAllFormErrors();
        dom.idInput.value = '';
        dom.formEyebrow.textContent = 'New Guide Profile';
        dom.formTitle.textContent = 'Add New Tour Guide';
        dom.saveBtn.textContent = 'Save Guide Profile';
        dom.statusInput.value = 'Active';
        dom.availabilityInput.value = 'Available';
        dom.expInput.value = '3';
        dom.imageFileInput.value = '';

        state.selectedLanguages = ['Amharic', 'English'];
        state.selectedSpecialties = [];

        renderCheckboxGroup(dom.languagesGroup, data.guideLanguageOptions, state.selectedLanguages, 'data-guide-lang');
        renderCheckboxGroup(dom.specialtiesGroup, data.guideSpecialtyOptions, state.selectedSpecialties, 'data-guide-spec');
        updateMultiCounts();
        updateBioCount();
        updatePreviewImage('', 'Choose a preset portrait, upload a photo, or leave blank for initials');
        openModal(dom.formModal, dom.nameInput);
    }

    function openEditModal(id) {
        const guide = state.records.find((r) => r.id === id);
        if (!guide) return;

        state.editingId = guide.id;
        dom.form.reset();
        clearAllFormErrors();
        dom.idInput.value = guide.id;
        dom.formEyebrow.textContent = 'Update Guide Profile';
        dom.formTitle.textContent = `Edit ${guide.fullName}`;
        dom.saveBtn.textContent = 'Save Changes';

        dom.nameInput.value = guide.fullName;
        dom.emailInput.value = guide.email;
        dom.phoneInput.value = guide.phone;
        dom.expInput.value = guide.yearsExperience;
        dom.availabilityInput.value = guide.availability;
        dom.statusInput.value = guide.status;
        dom.certsInput.value = guide.certifications || '';
        dom.bioInput.value = guide.bio;
        dom.imageFileInput.value = '';

        state.selectedLanguages = [...guide.languages];
        state.selectedSpecialties = [...guide.specialties];

        renderCheckboxGroup(dom.languagesGroup, data.guideLanguageOptions, state.selectedLanguages, 'data-guide-lang');
        renderCheckboxGroup(dom.specialtiesGroup, data.guideSpecialtyOptions, state.selectedSpecialties, 'data-guide-spec');
        updateMultiCounts();
        updateBioCount();

        const isDataUrl = String(guide.profileImage || '').startsWith('data:');
        const hint = isDataUrl
            ? 'Custom uploaded portrait stored locally'
            : (guide.profileImage
                ? 'JPG, PNG, or WebP (max 1.5 MB for localStorage)'
                : 'Using generated initials avatar');
        updatePreviewImage(guide.profileImage, hint);
        openModal(dom.formModal, dom.nameInput);
    }

    function populateDetailModal(id) {
        const guide = state.records.find((r) => r.id === id);
        if (!guide) return false;

        dom.detailAvatar.innerHTML = renderAvatarInner(guide);
        attachImageFallbacks(dom.detailAvatar);

        dom.detailStatus.textContent = guide.status;
        dom.detailStatus.className = `status-badge ${statusClass(guide.status)}`;
        dom.detailAvailability.textContent = guide.availability;
        dom.detailAvailability.className = `status-badge ${availabilityClass(guide.availability)}`;

        dom.detailName.textContent = guide.fullName;
        dom.detailExperience.textContent = experienceLabel(guide.yearsExperience);
        dom.detailAvailabilitySelect.value = guide.availability;
        dom.detailToggleStatusBtn.textContent = guide.status === 'Active' ? 'Mark Inactive' : 'Mark Active';

        dom.detailExpBox.textContent = `${guide.yearsExperience} year${guide.yearsExperience === 1 ? '' : 's'}`;
        dom.detailDateAdded.textContent = formatDisplayDate(guide.dateAdded);
        dom.detailAccountLink.textContent = guide.userId ? `Linked (#${guide.userId})` : 'Unlinked (future)';
        dom.detailId.textContent = guide.id;
        dom.detailEmail.textContent = guide.email;
        dom.detailPhone.textContent = guide.phone;
        dom.detailBio.textContent = guide.bio;
        dom.detailLanguages.innerHTML = renderTagChips(guide.languages, 'guide-tag-lang');
        dom.detailSpecialties.innerHTML = renderTagChips(guide.specialties, 'guide-tag-spec');
        dom.detailCertifications.textContent = guide.certifications || 'No certifications listed.';
        return true;
    }

    function openDetailModal(id) {
        if (!populateDetailModal(id)) return;
        state.viewingId = id;
        openModal(dom.detailModal, dom.detailEditBtn);
    }

    function openDeleteModal(id) {
        const guide = state.records.find((r) => r.id === id);
        if (!guide) return;
        state.deletingId = guide.id;
        dom.deleteTargetName.textContent = guide.fullName;
        openModal(dom.deleteModal, dom.confirmDeleteBtn);
    }

    function updateGuideAvailability(id, nextAvailability, silent) {
        if (!VALID_AVAILABILITY.includes(nextAvailability)) return false;
        const guide = state.records.find((r) => r.id === id);
        if (!guide || guide.availability === nextAvailability) return false;

        guide.availability = nextAvailability;
        saveRecords();
        if (dom.root && !dom.root.hidden) {
            render();
        }
        if (state.activeModalId === dom.detailModal.id && state.viewingId === id) {
            populateDetailModal(id);
        }
        if (!silent) {
            notify('Availability Updated', `${guide.fullName} is now marked as ${nextAvailability}.`);
        }
        return true;
    }

    function toggleGuideStatus(id) {
        const guide = state.records.find((r) => r.id === id);
        if (!guide) return;

        guide.status = guide.status === 'Active' ? 'Inactive' : 'Active';
        saveRecords();
        render();
        if (state.activeModalId === dom.detailModal.id && state.viewingId === id) {
            populateDetailModal(id);
        }
        notify('Status Updated', `${guide.fullName}’s profile is now ${guide.status}.`);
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
                notify('Guide Updated', `"${payload.fullName}" was updated in localStorage.`);
            }
        } else {
            const newRecord = {
                id: generateId(payload.fullName),
                userId: null, // Reserved for future PHP user account linking
                ...payload,
                dateAdded: todayIso()
            };
            state.records.unshift(newRecord);
            saveRecords();
            closeModal(dom.formModal.id);
            render();
            notify('Guide Added', `"${newRecord.fullName}" was added to the local prototype directory.`);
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
        /* Protect against unsafe deletion of guides assigned to active schedules */
        if (
            window.TourSchedulesModule &&
            typeof window.TourSchedulesModule.getBlockingSchedulesForGuide === 'function'
        ) {
            const blockers = window.TourSchedulesModule.getBlockingSchedulesForGuide(target.id);
            if (blockers.length) {
                closeModal(dom.deleteModal.id);
                notify(
                    'Cannot Delete Assigned Guide',
                    `"${target.fullName}" is assigned to ${blockers.length} active schedule${blockers.length === 1 ? '' : 's'} (${blockers.map((b) => b.id).join(', ')}). Reassign or cancel those schedules first.`
                );
                return;
            }
        }
        state.records = state.records.filter((r) => r.id !== state.deletingId);
        state.deletingId = null;
        saveRecords();
        closeModal(dom.deleteModal.id);
        render();
        notify('Guide Deleted', `"${target.fullName}" was removed from browser localStorage.`);
    }

    function handleFileSelection(e) {
        const file = e.target.files && e.target.files[0];
        if (!file) return;

        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
            setFieldError(dom.imageValueInput, 'guideImageError', 'Unsupported format. Choose JPG, PNG, or WebP.');
            e.target.value = '';
            return;
        }
        if (file.size > MAX_UPLOAD_BYTES) {
            setFieldError(dom.imageValueInput, 'guideImageError', 'Photo exceeds 1.5 MB limit for localStorage.');
            e.target.value = '';
            return;
        }

        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result === 'string') {
                updatePreviewImage(reader.result, `Uploaded: ${file.name} (${Math.round(file.size / 1024)} KB)`);
            }
        };
        reader.onerror = () => {
            setFieldError(dom.imageValueInput, 'guideImageError', 'Unable to read image file.');
        };
        reader.readAsDataURL(file);
    }

    /* ----------------------------------------------------------------------
       Event Wiring
       ---------------------------------------------------------------------- */
    function clearAllFilters() {
        state.searchQuery = '';
        state.statusFilter = 'all';
        state.languageFilter = 'all';
        state.specialtyFilter = 'all';
        state.availabilityFilter = 'all';
        syncFilterControls();
        renderListing();
    }

    function bindPageEvents() {
        const addBtn = document.getElementById('guideAddBtn');
        const resetBtn = document.getElementById('guideResetDemoBtn');
        const searchInput = document.getElementById('guideSearchInput');
        const searchClear = document.getElementById('guideSearchClearBtn');
        const statusSelect = document.getElementById('guideStatusFilter');
        const availSelect = document.getElementById('guideAvailabilityFilter');
        const langSelect = document.getElementById('guideLanguageFilter');
        const specSelect = document.getElementById('guideSpecialtyFilter');
        const clearBtn = document.getElementById('guideClearFiltersBtn');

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
        if (availSelect) {
            availSelect.addEventListener('change', (e) => {
                state.availabilityFilter = e.target.value;
                syncFilterControls();
                renderListing();
            });
        }
        if (langSelect) {
            langSelect.addEventListener('change', (e) => {
                state.languageFilter = e.target.value;
                syncFilterControls();
                renderListing();
            });
        }
        if (specSelect) {
            specSelect.addEventListener('change', (e) => {
                state.specialtyFilter = e.target.value;
                syncFilterControls();
                renderListing();
            });
        }
        if (clearBtn) clearBtn.addEventListener('click', clearAllFilters);

        dom.root.addEventListener('change', (e) => {
            const availSel = e.target.closest('[data-guide-quick-avail]');
            if (!availSel) return;
            updateGuideAvailability(availSel.getAttribute('data-guide-quick-avail'), availSel.value);
        });

        dom.root.addEventListener('click', (e) => {
            if (e.target.closest('[data-guide-home]')) {
                if (typeof state.navigateToDashboard === 'function') state.navigateToDashboard();
                return;
            }

            const viewBtn = e.target.closest('[data-guide-view-mode]');
            if (viewBtn) {
                saveViewMode(viewBtn.getAttribute('data-guide-view-mode'));
                syncFilterControls();
                renderListing();
                return;
            }

            const actionBtn = e.target.closest('[data-guide-action]');
            if (actionBtn) {
                const action = actionBtn.getAttribute('data-guide-action');
                const id = actionBtn.getAttribute('data-id');
                if (action === 'view') openDetailModal(id);
                else if (action === 'edit') openEditModal(id);
                else if (action === 'delete') openDeleteModal(id);
                else if (action === 'toggle-status') toggleGuideStatus(id);
                return;
            }

            if (e.target.closest('[data-guide-empty-clear]')) clearAllFilters();
            else if (e.target.closest('[data-guide-empty-add]')) openAddModal();
            else if (e.target.closest('[data-guide-empty-reset]')) resetDemoData();
        });
    }

    function bindModalEvents() {
        document.querySelectorAll('[data-guide-modal-close]').forEach((btn) => {
            btn.addEventListener('click', () => {
                closeModal(btn.getAttribute('data-guide-modal-close'));
            });
        });

        [dom.formModal, dom.detailModal, dom.deleteModal].forEach((modal) => {
            if (!modal) return;
            modal.addEventListener('click', (e) => {
                if (e.target === modal) closeModal(modal.id);
            });
        });

        /* Fallback if a preview image fails to load */
        dom.imagePreview.addEventListener('error', () => {
            dom.imagePreview.hidden = true;
            dom.previewInitials.textContent = getInitials(dom.nameInput.value || 'Tour Guide');
            dom.previewInitials.hidden = false;
        });

        dom.form.addEventListener('submit', handleFormSubmit);
        dom.nameInput.addEventListener('input', () => {
            clearFieldError(dom.nameInput, 'guideNameError');
            dom.previewInitials.textContent = getInitials(dom.nameInput.value || 'Tour Guide');
        });
        dom.emailInput.addEventListener('input', () => clearFieldError(dom.emailInput, 'guideEmailError'));
        dom.phoneInput.addEventListener('input', () => clearFieldError(dom.phoneInput, 'guidePhoneError'));
        dom.expInput.addEventListener('input', () => clearFieldError(dom.expInput, 'guideExpError'));
        dom.bioInput.addEventListener('input', () => {
            updateBioCount();
            clearFieldError(dom.bioInput, 'guideBioError');
        });

        dom.languagesGroup.addEventListener('change', (e) => {
            const cb = e.target.closest('[data-guide-lang]');
            if (!cb) return;
            const val = cb.value;
            if (cb.checked) {
                if (!state.selectedLanguages.includes(val)) state.selectedLanguages.push(val);
            } else {
                state.selectedLanguages = state.selectedLanguages.filter((l) => l !== val);
            }
            cb.closest('.tag-check-pill').classList.toggle('checked', cb.checked);
            updateMultiCounts();
            clearFieldError(null, 'guideLanguagesError');
        });

        dom.specialtiesGroup.addEventListener('change', (e) => {
            const cb = e.target.closest('[data-guide-spec]');
            if (!cb) return;
            const val = cb.value;
            if (cb.checked) {
                if (!state.selectedSpecialties.includes(val)) state.selectedSpecialties.push(val);
            } else {
                state.selectedSpecialties = state.selectedSpecialties.filter((s) => s !== val);
            }
            cb.closest('.tag-check-pill').classList.toggle('checked', cb.checked);
            updateMultiCounts();
            clearFieldError(null, 'guideSpecialtiesError');
        });

        dom.presetThumbs.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-guide-preset-src]');
            if (!btn) return;
            dom.imageFileInput.value = '';
            updatePreviewImage(
                btn.getAttribute('data-guide-preset-src'),
                `Selected preset: ${btn.getAttribute('title')}`
            );
        });

        dom.clearImageBtn.addEventListener('click', () => {
            dom.imageFileInput.value = '';
            updatePreviewImage('', 'Using generated initials avatar');
        });

        dom.imageFileInput.addEventListener('change', handleFileSelection);

        /* Detail modal quick actions */
        dom.detailAvailabilitySelect.addEventListener('change', (e) => {
            if (state.viewingId) {
                updateGuideAvailability(state.viewingId, e.target.value);
            }
        });

        dom.detailToggleStatusBtn.addEventListener('click', () => {
            if (state.viewingId) {
                toggleGuideStatus(state.viewingId);
            }
        });

        dom.detailEditBtn.addEventListener('click', () => {
            const id = state.viewingId;
            closeModal(dom.detailModal.id, true);
            if (id) openEditModal(id);
        });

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
    window.TourGuidesModule = {
        init(options) {
            if (options) {
                state.onDataChange = options.onDataChange || null;
                state.showToast = options.showToast || null;
                state.navigateToDashboard = options.navigateToDashboard || null;
            }
            loadViewMode();
            loadRecords();
            populatePresetPortraits();
            bindModalEvents();
            if (typeof state.onDataChange === 'function') {
                state.onDataChange(getStats());
            }
        },
        render,
        getStats,
        getRecords() {
            return state.records.map((g) => ({
                ...g,
                languages: [...g.languages],
                specialties: [...g.specialties]
            }));
        },
        getById(id) {
            const match = state.records.find((g) => g.id === id);
            return match
                ? { ...match, languages: [...match.languages], specialties: [...match.specialties] }
                : null;
        },
        setAvailability: updateGuideAvailability,
        linkUser(guideId, userId) {
            let changed = false;
            state.records.forEach((g) => {
                if (userId && g.userId === userId && g.id !== guideId) {
                    g.userId = null;
                    changed = true;
                }
                if (g.id === guideId && g.userId !== (userId || null)) {
                    g.userId = userId || null;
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
        },
        unlinkUser(userId) {
            if (!userId) return;
            let changed = false;
            state.records.forEach((g) => {
                if (g.userId === userId) {
                    g.userId = null;
                    changed = true;
                }
            });
            if (changed) {
                saveRecords();
                if (dom.root && !dom.root.hidden) render();
            }
        },
        getByUserId(userId) {
            if (!userId) return null;
            const match = state.records.find((g) => g.userId === userId);
            return match
                ? { ...match, languages: [...match.languages], specialties: [...match.specialties] }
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
