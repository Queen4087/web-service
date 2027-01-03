/* ==========================================================================
   GROUP 5 TOUR MANAGEMENT — DESTINATIONS MANAGEMENT (API-INTEGRATED)
   Milestone 22A: Backed exclusively by /api/v1/destinations.
   No localStorage business data or silent fallback to demo arrays.
   ========================================================================== */

(function () {
    'use strict';

    const data = window.TOUR_DATA;
    const api = window.ApiClient;
    if (!data || !api) return;

    const VIEW_MODE_KEY = 'g5-destinations-view-mode';
    const DEFAULT_IMAGE = 'assets/images/lalibela.jpg';
    const PRESET_IMAGES = [
        'assets/images/lalibela.jpg',
        'assets/images/simien-mountains.jpg',
        'assets/images/harar.jpg',
        'assets/images/lake-tana.jpg',
        'assets/images/bale-mountains.jpg',
        'assets/images/konso.jpg',
        'assets/images/axum.jpg',
        'assets/images/awash.jpg'
    ];
    const REGIONS = [
        'Addis Ababa',
        'Afar Region',
        'Amhara Region',
        'Benishangul-Gumuz Region',
        'Central Ethiopia Region',
        'Dire Dawa',
        'Gambela Region',
        'Harari Region',
        'Oromia Region',
        'Sidama Region',
        'Somali Region',
        'South Ethiopia Region',
        'South West Ethiopia Region',
        'Tigray Region'
    ];

    const state = {
        records: [],
        allRecords: [],
        pagination: { page: 1, per_page: 10, total: 0, total_pages: 0, has_next: false, has_prev: false },
        searchQuery: '',
        regionFilter: '',
        statusFilter: '',
        sort: 'name',
        order: 'asc',
        viewMode: 'grid',
        loading: false,
        uploadingImage: false,
        error: null,
        editingId: null,
        deletingId: null,
        searchTimer: null,
        onDataChange: null,
        showToast: null,
        navigateToDashboard: null
    };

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

    const esc = api.escapeHtml;

    function iconSvg(name) {
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${data.icons[name] || ''}</svg>`;
    }

    function notify(title, message) {
        if (typeof state.showToast === 'function') state.showToast(title, message);
    }

    function canManage() {
        return window.AuthModule ? window.AuthModule.hasPermission('manage_destinations') : false;
    }

    function mapFromApi(row) {
        return {
            id: String(row.id),
            name: String(row.name || ''),
            city: String(row.city || ''),
            region: String(row.region || ''),
            shortDescription: String(row.short_description || ''),
            fullDescription: String(row.full_description || ''),
            image: String(row.image_path || DEFAULT_IMAGE),
            imageAlt: row.image_alt || '',
            status: String(row.status || 'Active'),
            packageCount: Number(row.package_count || 0),
            createdDate: String(row.created_at || '').slice(0, 10),
            updatedAt: String(row.updated_at || '')
        };
    }

    function getStats() {
        const list = state.allRecords.length ? state.allRecords : state.records;
        const active = list.filter((d) => d.status === 'Active').length;
        const regions = new Set(list.map((d) => d.region).filter(Boolean)).size;
        return {
            total: state.allRecords.length ? state.allRecords.length : state.pagination.total,
            active,
            inactive: Math.max(0, list.length - active),
            regions
        };
    }

    function emitChange() {
        if (typeof state.onDataChange === 'function') state.onDataChange(getStats());
    }

    function loadViewMode() {
        try {
            const saved = localStorage.getItem(VIEW_MODE_KEY);
            if (saved === 'grid' || saved === 'table') state.viewMode = saved;
        } catch (err) { /* ignore UI preference error */ }
    }

    function saveViewMode(mode) {
        state.viewMode = mode === 'table' ? 'table' : 'grid';
        try { localStorage.setItem(VIEW_MODE_KEY, state.viewMode); } catch (err) { /* ignore */ }
    }

    function fmtDate(val) {
        if (!val) return '—';
        const d = new Date(val.length === 10 ? val + 'T00:00:00' : val);
        return Number.isNaN(d.getTime()) ? val : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(d);
    }

    function populateFormSelects() {
        if (dom.regionInput) {
            dom.regionInput.innerHTML = '<option value="">Select region...</option>' +
                REGIONS.map((r) => `<option value="${esc(r)}">${esc(r)}</option>`).join('');
        }
        if (dom.presetThumbs) {
            dom.presetThumbs.innerHTML = PRESET_IMAGES.map((src) => `
                <button type="button" class="preset-thumb" data-dest-preset="${esc(src)}" title="${esc(src)}">
                    <img src="${esc(src)}" alt="Preset destination photo">
                </button>
            `).join('');
        }
        if (dom.uploadHint) {
            dom.uploadHint.textContent = 'JPG, PNG, or WebP (max 5 MB).';
        }
        if (dom.imageFileInput) {
            dom.imageFileInput.closest('.form-group')?.removeAttribute('title');
            dom.imageFileInput.disabled = false;
        }
    }

    async function fetchAllLookup() {
        if (!canManage()) return [];
        const res = await api.get('/destinations', { page: 1, per_page: 100, sort: 'name', order: 'asc' });
        state.allRecords = ((res.data && res.data.items) || []).map(mapFromApi);
        emitChange();
        return state.allRecords;
    }

    async function loadList(options) {
        if (!canManage()) {
            state.records = [];
            state.error = 'You do not have permission to view destinations.';
            render();
            return;
        }
        const silent = options && options.silent;
        if (!silent) {
            state.loading = true;
            state.error = null;
            render();
        }
        try {
            const res = await api.get('/destinations', {
                page: state.pagination.page,
                per_page: state.pagination.per_page,
                search: state.searchQuery,
                region: state.regionFilter,
                status: state.statusFilter,
                sort: state.sort,
                order: state.order
            });
            const dataObj = res.data || {};
            state.records = (dataObj.items || []).map(mapFromApi);
            state.pagination = dataObj.pagination || state.pagination;
            if (!state.searchQuery && !state.regionFilter && !state.statusFilter && state.pagination.total <= 100 && state.pagination.page === 1 && state.pagination.per_page >= state.pagination.total) {
                state.allRecords = state.records.slice();
            } else {
                fetchAllLookup().catch(() => { /* keep previous lookup */ });
            }
            state.error = null;
        } catch (err) {
            state.error = api.firstErrorMessage(err, 'Failed to load destinations.');
            state.records = [];
        } finally {
            state.loading = false;
            emitChange();
            render();
        }
    }

    function clearFormErrors() {
        ['destNameError', 'destCityError', 'destRegionError', 'destShortDescError', 'destFullDescError', 'destImageError'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.textContent = '';
        });
    }

    function setImageError(message) {
        const el = document.getElementById('destImageError');
        if (el) el.textContent = message || '';
    }

    function setUploadHint(message) {
        if (dom.uploadHint) dom.uploadHint.textContent = message;
    }

    async function handleImageFileChange(ev) {
        const input = ev.target;
        const file = input && input.files ? input.files[0] : null;
        if (!file || !canManage()) return;

        setImageError('');
        const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
        const maxBytes = 5 * 1024 * 1024;

        if (!allowedTypes.includes(file.type)) {
            const msg = 'Only JPG, PNG, and WebP images are allowed.';
            setImageError(msg);
            notify('Invalid image format', msg);
            input.value = '';
            return;
        }

        if (file.size <= 0 || file.size > maxBytes) {
            const msg = 'Image size must not exceed 5 MB.';
            setImageError(msg);
            notify('Image too large', msg);
            input.value = '';
            return;
        }

        const formData = new FormData();
        formData.append('image', file);

        state.uploadingImage = true;
        if (dom.imageFileInput) dom.imageFileInput.disabled = true;
        if (dom.saveBtn) dom.saveBtn.disabled = true;
        setUploadHint('Uploading image...');

        try {
            const res = await api.post('/destinations/upload-image', formData);
            const uploadedPath = res && res.data && res.data.image_path ? String(res.data.image_path) : '';
            if (!uploadedPath) {
                throw new Error('Server did not return an image path.');
            }
            setImagePreview(uploadedPath);
            setUploadHint(`Uploaded: ${file.name}`);
            notify('Image uploaded', 'Your destination image is ready to save.');
        } catch (err) {
            const msg = api.firstErrorMessage(err, 'Failed to upload image.');
            setImageError(msg);
            setUploadHint('JPG, PNG, or WebP (max 5 MB).');
            notify('Upload failed', msg);
        } finally {
            state.uploadingImage = false;
            if (dom.imageFileInput) {
                dom.imageFileInput.disabled = false;
                dom.imageFileInput.value = '';
            }
            if (dom.saveBtn) dom.saveBtn.disabled = false;
        }
    }

    function setImagePreview(src) {
        const safe = src || DEFAULT_IMAGE;
        if (dom.imageValueInput) dom.imageValueInput.value = safe;
        if (dom.imagePreview) dom.imagePreview.src = safe;
    }

    function openModal(modal) {
        if (modal) modal.hidden = false;
    }

    function closeModal(modal) {
        if (modal) modal.hidden = true;
    }

    function openCreateModal() {
        if (!canManage()) return;
        state.editingId = null;
        clearFormErrors();
        dom.form.reset();
        dom.idInput.value = '';
        dom.statusInput.value = 'Active';
        setImagePreview(DEFAULT_IMAGE);
        setUploadHint('JPG, PNG, or WebP (max 5 MB).');
        if (dom.imageFileInput) dom.imageFileInput.value = '';
        if (dom.shortDescCount) dom.shortDescCount.textContent = '0 / 500';
        dom.formEyebrow.textContent = 'Destinations API';
        dom.formTitle.textContent = 'Add New Destination';
        dom.saveBtn.textContent = 'Create Destination';
        openModal(dom.formModal);
        dom.nameInput.focus();
    }

    async function openEditModal(id) {
        if (!canManage()) return;
        clearFormErrors();
        try {
            const res = await api.get(`/destinations/${encodeURIComponent(id)}`);
            const rec = mapFromApi(res.data.destination);
            state.editingId = rec.id;
            dom.idInput.value = rec.id;
            dom.nameInput.value = rec.name;
            dom.cityInput.value = rec.city;
            dom.regionInput.value = rec.region;
            dom.statusInput.value = rec.status;
            dom.shortDescInput.value = rec.shortDescription;
            dom.fullDescInput.value = rec.fullDescription;
            setImagePreview(rec.image);
            setUploadHint('JPG, PNG, or WebP (max 5 MB).');
            if (dom.imageFileInput) dom.imageFileInput.value = '';
            if (dom.shortDescCount) dom.shortDescCount.textContent = `${rec.shortDescription.length} / 500`;
            dom.formEyebrow.textContent = `Edit ${rec.id}`;
            dom.formTitle.textContent = 'Edit Destination';
            dom.saveBtn.textContent = 'Save Changes';
            openModal(dom.formModal);
            dom.nameInput.focus();
        } catch (err) {
            notify('Error', api.firstErrorMessage(err, 'Could not load destination details.'));
        }
    }

    async function openDetailModal(id) {
        try {
            const res = await api.get(`/destinations/${encodeURIComponent(id)}`);
            const rec = mapFromApi(res.data.destination);
            dom.detailImage.src = rec.image;
            dom.detailImage.alt = rec.imageAlt || rec.name;
            dom.detailStatus.textContent = rec.status;
            dom.detailStatus.className = `status-badge status-${rec.status.toLowerCase()}`;
            dom.detailRegionChip.textContent = rec.region;
            dom.detailTitle.textContent = rec.name;
            dom.detailLocation.textContent = `${rec.city} · ${rec.region}`;
            dom.detailPackages.textContent = `${rec.packageCount} package${rec.packageCount === 1 ? '' : 's'}`;
            dom.detailCreated.textContent = fmtDate(rec.createdDate);
            dom.detailId.textContent = rec.id;
            dom.detailShortDesc.textContent = rec.shortDescription;
            dom.detailFullDesc.textContent = rec.fullDescription;
            dom.detailEditBtn.dataset.destId = rec.id;
            dom.detailEditBtn.hidden = !canManage();
            openModal(dom.detailModal);
        } catch (err) {
            notify('Error', api.firstErrorMessage(err, 'Destination not found.'));
        }
    }

    function openDeleteModal(id) {
        if (!canManage()) return;
        const rec = state.records.find((r) => r.id === id) || state.allRecords.find((r) => r.id === id);
        if (!rec) return;
        state.deletingId = rec.id;
        dom.deleteTargetName.textContent = rec.name;
        openModal(dom.deleteModal);
    }

    async function handleFormSubmit(ev) {
        ev.preventDefault();
        if (!canManage()) return;
        if (state.uploadingImage) {
            notify('Please wait', 'Image upload is still in progress.');
            return;
        }
        clearFormErrors();

        const payload = {
            name: dom.nameInput.value.trim(),
            city: dom.cityInput.value.trim(),
            region: dom.regionInput.value.trim(),
            status: dom.statusInput.value,
            short_description: dom.shortDescInput.value.trim(),
            full_description: dom.fullDescInput.value.trim(),
            image_path: dom.imageValueInput.value.trim() || DEFAULT_IMAGE
        };

        api.setButtonLoading(dom.saveBtn, true, state.editingId ? 'Saving...' : 'Creating...');
        try {
            if (state.editingId) {
                await api.put(`/destinations/${encodeURIComponent(state.editingId)}`, payload);
                notify('Destination updated', `${payload.name} has been saved to the database.`);
            } else {
                await api.post('/destinations', payload);
                notify('Destination created', `${payload.name} is now available in the database.`);
            }
            closeModal(dom.formModal);
            await fetchAllLookup();
            await loadList({ silent: true });
        } catch (err) {
            api.applyServerFieldErrors(err, {
                name: 'destNameError',
                city: 'destCityError',
                region: 'destRegionError',
                short_description: 'destShortDescError',
                full_description: 'destFullDescError',
                image_path: 'destImageError'
            });
            notify(err.status === 409 ? 'Duplicate conflict' : 'Validation error', api.firstErrorMessage(err));
        } finally {
            api.setButtonLoading(dom.saveBtn, false);
        }
    }

    async function handleDeleteConfirm() {
        if (!state.deletingId || !canManage()) return;
        api.setButtonLoading(dom.confirmDeleteBtn, true, 'Deleting...');
        try {
            await api.delete(`/destinations/${encodeURIComponent(state.deletingId)}`);
            notify('Destination deleted', 'The destination was removed from the database.');
            state.deletingId = null;
            closeModal(dom.deleteModal);
            await fetchAllLookup();
            await loadList({ silent: true });
        } catch (err) {
            closeModal(dom.deleteModal);
            notify(err.status === 409 ? 'Cannot delete destination' : 'Delete failed', api.firstErrorMessage(err));
        } finally {
            api.setButtonLoading(dom.confirmDeleteBtn, false);
        }
    }

    function renderPagination() {
        const p = state.pagination;
        if (!p || p.total <= 0) return '';
        return `
            <div class="api-pagination-bar">
                <span>Page <strong>${p.page}</strong> of <strong>${Math.max(1, p.total_pages)}</strong> &middot; ${p.total} total destination${p.total === 1 ? '' : 's'}</span>
                <div class="api-pagination-actions">
                    <button type="button" class="btn btn-secondary btn-sm" data-dest-page="${p.page - 1}" ${p.has_prev ? '' : 'disabled'}>Previous</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-dest-page="${p.page + 1}" ${p.has_next ? '' : 'disabled'}>Next</button>
                </div>
            </div>
        `;
    }

    function render() {
        if (!dom.root) return;
        const stats = getStats();
        const regionOptions = Array.from(new Set(REGIONS.concat(state.allRecords.map((r) => r.region)))).sort();

        let bodyHtml = '';
        if (state.loading) {
            bodyHtml = api.renderLoading('Loading destinations from the REST API...');
        } else if (state.error) {
            bodyHtml = api.renderError(state.error, 'data-dest-action="retry"');
        } else if (!state.records.length) {
            bodyHtml = api.renderEmpty(
                'No destinations found',
                state.searchQuery || state.regionFilter || state.statusFilter
                    ? 'Try clearing or adjusting your search and filter criteria.'
                    : 'Create your first Ethiopian destination to start building tour packages.'
            );
        } else if (state.viewMode === 'table') {
            bodyHtml = `
                <div class="panel">
                    <div class="table-wrap">
                        <table class="data-table">
                            <thead>
                                <tr>
                                    <th>Destination</th>
                                    <th>Region</th>
                                    <th>Packages</th>
                                    <th>Status</th>
                                    <th class="text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${state.records.map((rec) => `
                                    <tr>
                                        <td>
                                            <div class="table-primary-cell">
                                                <img class="table-thumb" src="${esc(rec.image)}" alt="${esc(rec.name)}">
                                                <div>
                                                    <strong>${esc(rec.name)}</strong>
                                                    <span class="table-sub">${esc(rec.city)}</span>
                                                </div>
                                            </div>
                                        </td>
                                        <td>${esc(rec.region)}</td>
                                        <td>${rec.packageCount}</td>
                                        <td><span class="status-badge status-${esc(rec.status.toLowerCase())}">${esc(rec.status)}</span></td>
                                        <td class="text-right">
                                            <div class="row-actions">
                                                <button type="button" class="icon-action-btn" data-dest-action="view" data-dest-id="${esc(rec.id)}" title="View">${iconSvg('eye')}</button>
                                                ${canManage() ? `
                                                    <button type="button" class="icon-action-btn" data-dest-action="edit" data-dest-id="${esc(rec.id)}" title="Edit">${iconSvg('edit')}</button>
                                                    <button type="button" class="icon-action-btn danger" data-dest-action="delete" data-dest-id="${esc(rec.id)}" title="Delete">${iconSvg('trash')}</button>
                                                ` : ''}
                                            </div>
                                        </td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
                ${renderPagination()}
            `;
        } else {
            bodyHtml = `
                <div class="dest-mgmt-grid">
                    ${state.records.map((rec) => `
                        <article class="dest-mgmt-card">
                            <div class="dest-mgmt-media">
                                <img src="${esc(rec.image)}" alt="${esc(rec.imageAlt || rec.name)}" loading="lazy">
                                <span class="status-badge status-${esc(rec.status.toLowerCase())}">${esc(rec.status)}</span>
                            </div>
                            <div class="dest-mgmt-body">
                                <div class="dest-mgmt-meta">${esc(rec.region)} &middot; ${rec.packageCount} pkg${rec.packageCount === 1 ? '' : 's'}</div>
                                <h3>${esc(rec.name)}</h3>
                                <p class="dest-mgmt-city">${esc(rec.city)}</p>
                                <p class="dest-mgmt-desc">${esc(rec.shortDescription)}</p>
                                <div class="dest-mgmt-actions">
                                    <button type="button" class="btn btn-secondary btn-sm" data-dest-action="view" data-dest-id="${esc(rec.id)}">View</button>
                                    ${canManage() ? `
                                        <button type="button" class="btn btn-secondary btn-sm" data-dest-action="edit" data-dest-id="${esc(rec.id)}">Edit</button>
                                        <button type="button" class="btn btn-danger btn-sm" data-dest-action="delete" data-dest-id="${esc(rec.id)}">Delete</button>
                                    ` : ''}
                                </div>
                            </div>
                        </article>
                    `).join('')}
                </div>
                ${renderPagination()}
            `;
        }

        dom.root.innerHTML = `
            <div class="page-head">
                <div>
                    <span class="eyebrow">Tour Operations &middot; <span class="api-status-chip is-live">Live MySQL API</span></span>
                    <h1 class="page-title">Destinations</h1>
                    <p class="page-subtitle">Discover, organize, and manage destinations persisted in the Group 5 database.</p>
                </div>
                <div class="page-actions">
                    <button type="button" class="btn btn-secondary" data-dest-action="retry">${iconSvg('rotateCcw')} Refresh</button>
                    ${canManage() ? `<button type="button" class="btn btn-primary" data-dest-action="create">${iconSvg('plus')} Add Destination</button>` : ''}
                </div>
            </div>

            <div class="stats-grid stats-grid-4">
                <div class="stat-card"><div class="stat-icon accent-primary">${iconSvg('destinations')}</div><div class="stat-body"><span class="stat-label">Total Destinations</span><strong class="stat-value">${stats.total}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-primary">${iconSvg('checkCircle')}</div><div class="stat-body"><span class="stat-label">Active</span><strong class="stat-value">${stats.active}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-gold">${iconSvg('pauseCircle')}</div><div class="stat-body"><span class="stat-label">Inactive</span><strong class="stat-value">${stats.inactive}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-gold">${iconSvg('globe')}</div><div class="stat-body"><span class="stat-label">Regions Covered</span><strong class="stat-value">${stats.regions}</strong></div></div>
            </div>

            <div class="toolbar-panel">
                <div class="toolbar-search">
                    ${iconSvg('search')}
                    <input type="search" id="destSearchInput" class="form-control" placeholder="Search by name or region..." value="${esc(state.searchQuery)}">
                </div>
                <div class="toolbar-filters">
                    <select id="destRegionFilter" class="form-control" aria-label="Filter by region">
                        <option value="">All Regions</option>
                        ${regionOptions.map((r) => `<option value="${esc(r)}" ${state.regionFilter === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}
                    </select>
                    <select id="destStatusFilter" class="form-control" aria-label="Filter by status">
                        <option value="">All Statuses</option>
                        <option value="Active" ${state.statusFilter === 'Active' ? 'selected' : ''}>Active</option>
                        <option value="Inactive" ${state.statusFilter === 'Inactive' ? 'selected' : ''}>Inactive</option>
                    </select>
                    <select id="destSortSelect" class="form-control" aria-label="Sort destinations">
                        <option value="name:asc" ${state.sort === 'name' && state.order === 'asc' ? 'selected' : ''}>Name (A–Z)</option>
                        <option value="name:desc" ${state.sort === 'name' && state.order === 'desc' ? 'selected' : ''}>Name (Z–A)</option>
                        <option value="region:asc" ${state.sort === 'region' && state.order === 'asc' ? 'selected' : ''}>Region (A–Z)</option>
                        <option value="package_count:desc" ${state.sort === 'package_count' && state.order === 'desc' ? 'selected' : ''}>Most Packages</option>
                        <option value="created_at:desc" ${state.sort === 'created_at' && state.order === 'desc' ? 'selected' : ''}>Newest</option>
                    </select>
                    <button type="button" class="btn btn-secondary btn-sm" data-dest-action="clear-filters">Clear</button>
                    <div class="view-toggle" role="group" aria-label="View mode">
                        <button type="button" class="view-toggle-btn${state.viewMode === 'grid' ? ' active' : ''}" data-dest-view="grid" title="Grid view">${iconSvg('grid')}</button>
                        <button type="button" class="view-toggle-btn${state.viewMode === 'table' ? ' active' : ''}" data-dest-view="table" title="Table view">${iconSvg('list')}</button>
                    </div>
                </div>
            </div>

            ${bodyHtml}
        `;
    }

    function bindEvents() {
        if (!dom.root) return;
        dom.root.addEventListener('click', (ev) => {
            const pageBtn = ev.target.closest('[data-dest-page]');
            if (pageBtn && !pageBtn.disabled) {
                state.pagination.page = Number(pageBtn.dataset.destPage) || 1;
                loadList();
                return;
            }
            const viewBtn = ev.target.closest('[data-dest-view]');
            if (viewBtn) {
                saveViewMode(viewBtn.dataset.destView);
                render();
                return;
            }
            const btn = ev.target.closest('[data-dest-action]');
            if (!btn) return;
            const action = btn.dataset.destAction;
            const id = btn.dataset.destId;
            if (action === 'create') openCreateModal();
            else if (action === 'view' && id) openDetailModal(id);
            else if (action === 'edit' && id) openEditModal(id);
            else if (action === 'delete' && id) openDeleteModal(id);
            else if (action === 'retry') loadList();
            else if (action === 'clear-filters') {
                state.searchQuery = '';
                state.regionFilter = '';
                state.statusFilter = '';
                state.pagination.page = 1;
                loadList();
            }
        });

        dom.root.addEventListener('input', (ev) => {
            if (ev.target && ev.target.id === 'destSearchInput') {
                state.searchQuery = ev.target.value.trim();
                state.pagination.page = 1;
                clearTimeout(state.searchTimer);
                state.searchTimer = setTimeout(() => loadList(), 250);
            }
        });

        dom.root.addEventListener('change', (ev) => {
            if (!ev.target) return;
            if (ev.target.id === 'destRegionFilter') {
                state.regionFilter = ev.target.value;
                state.pagination.page = 1;
                loadList();
            } else if (ev.target.id === 'destStatusFilter') {
                state.statusFilter = ev.target.value;
                state.pagination.page = 1;
                loadList();
            } else if (ev.target.id === 'destSortSelect') {
                const parts = ev.target.value.split(':');
                state.sort = parts[0] || 'name';
                state.order = parts[1] || 'asc';
                state.pagination.page = 1;
                loadList();
            }
        });

        document.querySelectorAll('[data-dest-modal-close]').forEach((el) => {
            el.addEventListener('click', () => {
                const target = document.getElementById(el.dataset.destModalClose);
                closeModal(target);
            });
        });

        if (dom.presetThumbs) {
            dom.presetThumbs.addEventListener('click', (ev) => {
                const btn = ev.target.closest('[data-dest-preset]');
                if (btn) {
                    setImageError('');
                    setImagePreview(btn.dataset.destPreset);
                    setUploadHint('JPG, PNG, or WebP (max 5 MB).');
                }
            });
        }

        if (dom.imageFileInput) {
            dom.imageFileInput.addEventListener('change', handleImageFileChange);
        }

        if (dom.shortDescInput && dom.shortDescCount) {
            dom.shortDescInput.addEventListener('input', () => {
                dom.shortDescCount.textContent = `${dom.shortDescInput.value.length} / 500`;
            });
        }

        if (dom.detailEditBtn) {
            dom.detailEditBtn.addEventListener('click', () => {
                const id = dom.detailEditBtn.dataset.destId;
                closeModal(dom.detailModal);
                if (id) openEditModal(id);
            });
        }

        if (dom.form) dom.form.addEventListener('submit', handleFormSubmit);
        if (dom.confirmDeleteBtn) dom.confirmDeleteBtn.addEventListener('click', handleDeleteConfirm);
    }

    let bound = false;

    window.DestinationsModule = {
        init(options) {
            if (options) {
                state.onDataChange = options.onDataChange || null;
                state.showToast = options.showToast || null;
                state.navigateToDashboard = options.navigateToDashboard || null;
            }
            loadViewMode();
            populateFormSelects();
            if (!bound) {
                bindEvents();
                bound = true;
            }
        },
        async refresh() {
            if (!canManage()) return;
            await fetchAllLookup();
            if (dom.root && !dom.root.hidden) {
                await loadList({ silent: true });
            }
        },
        async render() {
            render();
            await loadList();
        },
        getRecords() {
            return state.allRecords.length ? state.allRecords.slice() : state.records.slice();
        },
        getById(id) {
            return (state.allRecords.find((r) => r.id === id) || state.records.find((r) => r.id === id)) || null;
        },
        setSearch(query) {
            state.searchQuery = String(query || '').trim();
            state.pagination.page = 1;
            clearTimeout(state.searchTimer);
            state.searchTimer = setTimeout(() => loadList(), 200);
        },
        getStats,
        openCreateModal,
        openDetailModal,
        openEditModal
    };
})();
