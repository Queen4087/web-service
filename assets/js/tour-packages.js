/* ==========================================================================
   GROUP 5 TOUR MANAGEMENT — TOUR PACKAGES MANAGEMENT (API-INTEGRATED)
   Milestone 22A: Backed exclusively by /api/v1/packages & /api/v1/destinations.
   Transactional destination assignments and day-by-day itineraries.
   ========================================================================== */

(function () {
    'use strict';

    const data = window.TOUR_DATA;
    const api = window.ApiClient;
    if (!data || !api) return;

    const VIEW_MODE_KEY = 'g5-packages-view-mode';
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

    const state = {
        records: [],
        allRecords: [],
        destinations: [],
        pagination: { page: 1, per_page: 10, total: 0, total_pages: 0, has_next: false, has_prev: false },
        searchQuery: '',
        statusFilter: '',
        sort: 'name',
        order: 'asc',
        viewMode: 'grid',
        loading: false,
        error: null,
        editingId: null,
        deletingId: null,
        itineraryDraft: [],
        searchTimer: null,
        onDataChange: null,
        showToast: null,
        navigateToDashboard: null
    };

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
        detailBookings: document.getElementById('pkgDetailBookings'),
        detailCreated: document.getElementById('pkgDetailCreated'),
        detailId: document.getElementById('pkgDetailId'),
        detailShortDesc: document.getElementById('pkgDetailShortDesc'),
        detailFullDesc: document.getElementById('pkgDetailFullDesc'),
        detailDestinations: document.getElementById('pkgDetailDestinations'),
        detailItinerary: document.getElementById('pkgDetailItinerary'),
        detailEditBtn: document.getElementById('pkgDetailEditBtn'),
        deleteModal: document.getElementById('packageDeleteModal'),
        deleteTargetName: document.getElementById('pkgDeleteTargetName'),
        confirmDeleteBtn: document.getElementById('pkgConfirmDeleteBtn')
    };

    const esc = api.escapeHtml;

    function iconSvg(name) {
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${data.icons[name] || ''}</svg>`;
    }

    function notify(title, message) {
        if (typeof state.showToast === 'function') state.showToast(title, message);
    }

    function canManage() {
        return window.AuthModule ? window.AuthModule.hasPermission('manage_packages') : false;
    }

    function fmtMoney(val) {
        return '$' + Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function fmtDate(val) {
        if (!val) return '—';
        const d = new Date(val.length === 10 ? val + 'T00:00:00' : val);
        return Number.isNaN(d.getTime()) ? val : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(d);
    }

    function mapFromApi(row) {
        const dests = Array.isArray(row.destinations) ? row.destinations : [];
        return {
            id: String(row.id),
            name: String(row.name || ''),
            shortDescription: String(row.short_description || ''),
            fullDescription: String(row.full_description || ''),
            coverImage: String(row.cover_image || DEFAULT_IMAGE),
            durationDays: Number(row.duration_days || 1),
            price: Number(row.price || 0),
            maxParticipants: Number(row.max_participants || 1),
            status: String(row.status || 'Draft'),
            destinations: dests,
            destinationIds: dests.map((d) => String(d.id)),
            destinationCount: Number(row.destination_count !== undefined ? row.destination_count : dests.length),
            itineraryCount: Number(row.itinerary_count !== undefined ? row.itinerary_count : (Array.isArray(row.itineraries) ? row.itineraries.length : 0)),
            scheduleCount: Number(row.schedule_count || 0),
            itineraries: Array.isArray(row.itineraries) ? row.itineraries : [],
            createdDate: String(row.created_at || '').slice(0, 10)
        };
    }

    function getStats() {
        const list = state.allRecords.length ? state.allRecords : state.records;
        return {
            total: state.allRecords.length ? state.allRecords.length : state.pagination.total,
            active: list.filter((p) => p.status === 'Active').length,
            draft: list.filter((p) => p.status === 'Draft').length,
            inactive: list.filter((p) => p.status === 'Inactive').length
        };
    }

    function emitChange() {
        if (typeof state.onDataChange === 'function') state.onDataChange(getStats());
    }

    function loadViewMode() {
        try {
            const saved = localStorage.getItem(VIEW_MODE_KEY);
            if (saved === 'grid' || saved === 'table') state.viewMode = saved;
        } catch (err) { /* ignore */ }
    }

    function saveViewMode(mode) {
        state.viewMode = mode === 'table' ? 'table' : 'grid';
        try { localStorage.setItem(VIEW_MODE_KEY, state.viewMode); } catch (err) { /* ignore */ }
    }

    async function ensureDestinations() {
        const res = await api.get('/destinations', { page: 1, per_page: 100, sort: 'name', order: 'asc' });
        state.destinations = (res.data && res.data.items) || [];
        return state.destinations;
    }

    async function fetchAllLookup() {
        if (!canManage()) return [];
        const res = await api.get('/packages', { page: 1, per_page: 100, sort: 'name', order: 'asc' });
        state.allRecords = ((res.data && res.data.items) || []).map(mapFromApi);
        emitChange();
        return state.allRecords;
    }

    async function loadList(options) {
        if (!canManage()) {
            state.records = [];
            state.error = 'You do not have permission to view tour packages.';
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
            const res = await api.get('/packages', {
                page: state.pagination.page,
                per_page: state.pagination.per_page,
                search: state.searchQuery,
                status: state.statusFilter,
                sort: state.sort,
                order: state.order
            });
            const dataObj = res.data || {};
            state.records = (dataObj.items || []).map(mapFromApi);
            state.pagination = dataObj.pagination || state.pagination;
            if (!state.searchQuery && !state.statusFilter && state.pagination.total <= 100 && state.pagination.page === 1) {
                state.allRecords = state.records.slice();
            } else {
                fetchAllLookup().catch(() => { /* keep previous */ });
            }
            state.error = null;
        } catch (err) {
            state.error = api.firstErrorMessage(err, 'Failed to load tour packages.');
            state.records = [];
        } finally {
            state.loading = false;
            emitChange();
            render();
        }
    }

    function openModal(modal) { if (modal) modal.hidden = false; }
    function closeModal(modal) { if (modal) modal.hidden = true; }

    function populatePresetThumbs() {
        if (dom.presetThumbs) {
            dom.presetThumbs.innerHTML = PRESET_IMAGES.map((src) => `
                <button type="button" class="preset-thumb" data-pkg-preset="${esc(src)}" title="${esc(src)}">
                    <img src="${esc(src)}" alt="Preset cover image">
                </button>
            `).join('');
        }
        if (dom.imageFileInput) dom.imageFileInput.disabled = true;
        if (dom.uploadHint) dom.uploadHint.textContent = 'Select a preset project image or provide a relative asset path.';
    }

    function setImagePreview(src) {
        const safe = src || DEFAULT_IMAGE;
        if (dom.imageValueInput) dom.imageValueInput.value = safe;
        if (dom.imagePreview) dom.imagePreview.src = safe;
    }

    function updateSelectedDestCount() {
        if (!dom.destCheckboxes || !dom.destSelectedCount) return;
        const checked = dom.destCheckboxes.querySelectorAll('input[type="checkbox"]:checked').length;
        dom.destSelectedCount.textContent = `${checked} selected`;
    }

    function renderDestinationCheckboxes(selectedIds) {
        if (!dom.destCheckboxes) return;
        const selected = new Set((selectedIds || []).map(String));
        if (!state.destinations.length) {
            dom.destCheckboxes.innerHTML = '<p class="field-hint">No destinations available yet. Create destinations first.</p>';
            updateSelectedDestCount();
            return;
        }
        dom.destCheckboxes.innerHTML = state.destinations.map((d) => `
            <label class="checkbox-pill">
                <input type="checkbox" name="destination_ids" value="${esc(d.id)}" ${selected.has(String(d.id)) ? 'checked' : ''}>
                <span>${esc(d.name)} <small>(${esc(d.region)})</small></span>
            </label>
        `).join('');
        updateSelectedDestCount();
    }

    function renderItineraryRows() {
        if (!dom.itineraryList) return;
        if (!state.itineraryDraft.length) {
            dom.itineraryList.innerHTML = '<p class="field-hint">No itinerary days added yet. Click "+ Add Day" to add one.</p>';
            return;
        }
        const destOptions = state.destinations.map((d) => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('');
        dom.itineraryList.innerHTML = state.itineraryDraft.map((item, idx) => `
            <div class="itinerary-editor-row" data-itin-index="${idx}">
                <div class="itinerary-editor-head">
                    <strong>Day ${idx + 1}</strong>
                    <button type="button" class="btn btn-secondary btn-sm" data-itin-remove="${idx}">Remove</button>
                </div>
                <div class="form-grid">
                    <div class="form-group">
                        <label class="form-label">Title</label>
                        <input type="text" class="form-control" data-itin-field="title" value="${esc(item.title || '')}" placeholder="e.g., Arrival & Orientation" required>
                    </div>
                    <div class="form-group">
                        <label class="form-label">Destination</label>
                        <select class="form-control" data-itin-field="destination_id">
                            <option value="">None / General</option>
                            ${destOptions}
                        </select>
                    </div>
                </div>
                <div class="form-group">
                    <label class="form-label">Description</label>
                    <textarea class="form-control" rows="2" data-itin-field="description" placeholder="Activities for this day..." required>${esc(item.description || '')}</textarea>
                </div>
            </div>
        `).join('');

        state.itineraryDraft.forEach((item, idx) => {
            const sel = dom.itineraryList.querySelector(`[data-itin-index="${idx}"] [data-itin-field="destination_id"]`);
            if (sel) sel.value = item.destination_id || '';
        });
    }

    function clearFormErrors() {
        ['pkgNameError', 'pkgDurationError', 'pkgPriceError', 'pkgCapacityError', 'pkgShortDescError', 'pkgFullDescError', 'pkgDestError', 'pkgItineraryError'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.textContent = '';
        });
    }

    async function openCreateModal() {
        if (!canManage()) return;
        clearFormErrors();
        try {
            await ensureDestinations();
        } catch (err) {
            notify('Error', api.firstErrorMessage(err, 'Could not load destinations.'));
            return;
        }
        state.editingId = null;
        state.itineraryDraft = [];
        dom.form.reset();
        dom.idInput.value = '';
        dom.statusInput.value = 'Draft';
        dom.durationInput.value = '3';
        dom.priceInput.value = '500';
        dom.capacityInput.value = '10';
        setImagePreview(DEFAULT_IMAGE);
        if (dom.shortDescCount) dom.shortDescCount.textContent = '0 / 500';
        renderDestinationCheckboxes([]);
        renderItineraryRows();
        dom.formEyebrow.textContent = 'Tour Packages API';
        dom.formTitle.textContent = 'Add New Tour Package';
        dom.saveBtn.textContent = 'Create Package';
        openModal(dom.formModal);
        dom.nameInput.focus();
    }

    async function openEditModal(id) {
        if (!canManage()) return;
        clearFormErrors();
        try {
            const [destList, pkgRes] = await Promise.all([
                ensureDestinations(),
                api.get(`/packages/${encodeURIComponent(id)}`)
            ]);
            void destList;
            const rec = mapFromApi(pkgRes.data.package);
            state.editingId = rec.id;
            dom.idInput.value = rec.id;
            dom.nameInput.value = rec.name;
            dom.statusInput.value = rec.status;
            dom.durationInput.value = String(rec.durationDays);
            dom.priceInput.value = String(rec.price);
            dom.capacityInput.value = String(rec.maxParticipants);
            dom.shortDescInput.value = rec.shortDescription;
            dom.fullDescInput.value = rec.fullDescription;
            setImagePreview(rec.coverImage);
            if (dom.shortDescCount) dom.shortDescCount.textContent = `${rec.shortDescription.length} / 500`;
            renderDestinationCheckboxes(rec.destinationIds);
            state.itineraryDraft = rec.itineraries.map((it) => ({
                day_number: Number(it.day_number),
                title: it.title || '',
                description: it.description || '',
                destination_id: it.destination_id || (it.destination && it.destination.id) || ''
            }));
            renderItineraryRows();
            dom.formEyebrow.textContent = `Edit ${rec.id}`;
            dom.formTitle.textContent = 'Edit Tour Package';
            dom.saveBtn.textContent = 'Save Changes';
            openModal(dom.formModal);
            dom.nameInput.focus();
        } catch (err) {
            notify('Error', api.firstErrorMessage(err, 'Could not load package details.'));
        }
    }

    async function openDetailModal(id) {
        try {
            const res = await api.get(`/packages/${encodeURIComponent(id)}`);
            const rec = mapFromApi(res.data && res.data.package ? res.data.package : {});
            if (dom.detailImage) {
                dom.detailImage.src = rec.coverImage;
                dom.detailImage.alt = rec.name;
            }
            if (dom.detailStatus) {
                dom.detailStatus.textContent = rec.status;
                dom.detailStatus.className = `status-badge status-${rec.status.toLowerCase()}`;
            }
            if (dom.detailDurationChip) dom.detailDurationChip.textContent = `${rec.durationDays} day${rec.durationDays === 1 ? '' : 's'}`;
            if (dom.detailPriceChip) dom.detailPriceChip.textContent = fmtMoney(rec.price);
            if (dom.detailTitle) dom.detailTitle.textContent = rec.name;
            if (dom.detailSummaryLine) dom.detailSummaryLine.textContent = `${rec.destinationCount} destination${rec.destinationCount === 1 ? '' : 's'} · ${rec.itineraryCount} itinerary day${rec.itineraryCount === 1 ? '' : 's'}`;
            if (dom.detailDuration) dom.detailDuration.textContent = `${rec.durationDays} days`;
            if (dom.detailPrice) dom.detailPrice.textContent = fmtMoney(rec.price);
            if (dom.detailCapacity) dom.detailCapacity.textContent = `${rec.maxParticipants} max`;
            if (dom.detailBookings) dom.detailBookings.textContent = `${rec.scheduleCount} schedule${rec.scheduleCount === 1 ? '' : 's'}`;
            if (dom.detailCreated) dom.detailCreated.textContent = fmtDate(rec.createdDate);
            if (dom.detailId) dom.detailId.textContent = rec.id;
            if (dom.detailShortDesc) dom.detailShortDesc.textContent = rec.shortDescription;
            if (dom.detailFullDesc) dom.detailFullDesc.textContent = rec.fullDescription;
            if (dom.detailDestinations) {
                dom.detailDestinations.innerHTML = rec.destinations.length
                    ? rec.destinations.map((d) => `<span class="meta-chip">${esc(d.name)}</span>`).join('')
                    : '<span class="field-hint">No destinations linked.</span>';
            }
            if (dom.detailItinerary) {
                dom.detailItinerary.innerHTML = rec.itineraries.length
                    ? rec.itineraries.map((it) => `
                        <div class="itinerary-detail-item">
                            <strong>Day ${Number(it.day_number)}: ${esc(it.title)}</strong>
                            ${it.destination && it.destination.name ? `<span class="meta-chip">${esc(it.destination.name)}</span>` : ''}
                            <p>${esc(it.description)}</p>
                        </div>
                    `).join('')
                    : '<span class="field-hint">No itinerary days defined.</span>';
            }
            if (dom.detailEditBtn) {
                dom.detailEditBtn.dataset.pkgId = rec.id;
                dom.detailEditBtn.hidden = !canManage();
            }
            openModal(dom.detailModal);
        } catch (err) {
            const msg = err && err.status === 404
                ? 'Package not found.'
                : api.firstErrorMessage(err, 'Could not load package details.');
            notify('Error', msg);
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

    function syncDraftFromDom() {
        if (!dom.itineraryList) return;
        const rows = dom.itineraryList.querySelectorAll('.itinerary-editor-row');
        state.itineraryDraft = Array.from(rows).map((row, idx) => ({
            day_number: idx + 1,
            title: (row.querySelector('[data-itin-field="title"]')?.value || '').trim(),
            description: (row.querySelector('[data-itin-field="description"]')?.value || '').trim(),
            destination_id: row.querySelector('[data-itin-field="destination_id"]')?.value || null
        }));
    }

    async function handleFormSubmit(ev) {
        ev.preventDefault();
        if (!canManage()) return;
        clearFormErrors();
        syncDraftFromDom();

        const selectedDestIds = dom.destCheckboxes
            ? Array.from(dom.destCheckboxes.querySelectorAll('input[type="checkbox"]:checked')).map((el) => el.value)
            : [];

        const payload = {
            name: dom.nameInput.value.trim(),
            status: dom.statusInput.value,
            duration_days: Number(dom.durationInput.value),
            price: Number(dom.priceInput.value),
            max_participants: Number(dom.capacityInput.value),
            short_description: dom.shortDescInput.value.trim(),
            full_description: dom.fullDescInput.value.trim(),
            cover_image: dom.imageValueInput.value.trim() || DEFAULT_IMAGE,
            destination_ids: selectedDestIds,
            itineraries: state.itineraryDraft.map((it, idx) => ({
                day_number: idx + 1,
                title: it.title,
                description: it.description,
                destination_id: it.destination_id || null
            }))
        };

        api.setButtonLoading(dom.saveBtn, true, state.editingId ? 'Saving...' : 'Creating...');
        try {
            if (state.editingId) {
                await api.put(`/packages/${encodeURIComponent(state.editingId)}`, payload);
                notify('Package updated', `${payload.name} has been saved to the database.`);
            } else {
                await api.post('/packages', payload);
                notify('Package created', `${payload.name} has been created.`);
            }
            closeModal(dom.formModal);
            await fetchAllLookup();
            await loadList({ silent: true });
        } catch (err) {
            api.applyServerFieldErrors(err, {
                name: 'pkgNameError',
                duration_days: 'pkgDurationError',
                price: 'pkgPriceError',
                max_participants: 'pkgCapacityError',
                short_description: 'pkgShortDescError',
                full_description: 'pkgFullDescError',
                destination_ids: 'pkgDestError',
                itineraries: 'pkgItineraryError'
            });
            notify(err.status === 409 ? 'Conflict' : 'Save failed', api.firstErrorMessage(err));
        } finally {
            api.setButtonLoading(dom.saveBtn, false);
        }
    }

    async function handleDeleteConfirm() {
        if (!state.deletingId || !canManage()) return;
        api.setButtonLoading(dom.confirmDeleteBtn, true, 'Deleting...');
        try {
            await api.delete(`/packages/${encodeURIComponent(state.deletingId)}`);
            notify('Package deleted', 'The tour package was deleted from the database.');
            state.deletingId = null;
            closeModal(dom.deleteModal);
            await fetchAllLookup();
            await loadList({ silent: true });
        } catch (err) {
            closeModal(dom.deleteModal);
            notify(err.status === 409 ? 'Cannot delete package' : 'Delete failed', api.firstErrorMessage(err));
        } finally {
            api.setButtonLoading(dom.confirmDeleteBtn, false);
        }
    }

    function renderPagination() {
        const p = state.pagination;
        if (!p || p.total <= 0) return '';
        return `
            <div class="api-pagination-bar">
                <span>Page <strong>${p.page}</strong> of <strong>${Math.max(1, p.total_pages)}</strong> &middot; ${p.total} total package${p.total === 1 ? '' : 's'}</span>
                <div class="api-pagination-actions">
                    <button type="button" class="btn btn-secondary btn-sm" data-pkg-page="${p.page - 1}" ${p.has_prev ? '' : 'disabled'}>Previous</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-pkg-page="${p.page + 1}" ${p.has_next ? '' : 'disabled'}>Next</button>
                </div>
            </div>
        `;
    }

    function render() {
        if (!dom.root) return;
        const stats = getStats();
        let bodyHtml = '';

        if (state.loading) {
            bodyHtml = api.renderLoading('Loading tour packages from the REST API...');
        } else if (state.error) {
            bodyHtml = api.renderError(state.error, 'data-pkg-action="retry"');
        } else if (!state.records.length) {
            bodyHtml = api.renderEmpty('No tour packages found', 'Create a tour package or adjust your filters.');
        } else if (state.viewMode === 'table') {
            bodyHtml = `
                <div class="panel">
                    <div class="table-wrap">
                        <table class="data-table">
                            <thead>
                                <tr>
                                    <th>Package</th>
                                    <th>Duration</th>
                                    <th>Price</th>
                                    <th>Capacity</th>
                                    <th>Destinations</th>
                                    <th>Status</th>
                                    <th class="text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${state.records.map((rec) => `
                                    <tr>
                                        <td>
                                            <div class="table-primary-cell">
                                                <img class="table-thumb" src="${esc(rec.coverImage)}" alt="${esc(rec.name)}">
                                                <div>
                                                    <strong>${esc(rec.name)}</strong>
                                                    <span class="table-sub">${rec.itineraryCount} itinerary day${rec.itineraryCount === 1 ? '' : 's'}</span>
                                                </div>
                                            </div>
                                        </td>
                                        <td>${rec.durationDays}d</td>
                                        <td>${fmtMoney(rec.price)}</td>
                                        <td>${rec.maxParticipants} max</td>
                                        <td>${rec.destinationCount}</td>
                                        <td><span class="status-badge status-${esc(rec.status.toLowerCase())}">${esc(rec.status)}</span></td>
                                        <td class="text-right">
                                            <div class="row-actions">
                                                <button type="button" class="icon-action-btn" data-pkg-action="view" data-pkg-id="${esc(rec.id)}" title="View">${iconSvg('eye')}</button>
                                                ${canManage() ? `
                                                    <button type="button" class="icon-action-btn" data-pkg-action="assign" data-pkg-id="${esc(rec.id)}" title="Assign Tour Guide">${iconSvg('guides')}</button>
                                                    <button type="button" class="icon-action-btn" data-pkg-action="edit" data-pkg-id="${esc(rec.id)}" title="Edit">${iconSvg('edit')}</button>
                                                    <button type="button" class="icon-action-btn danger" data-pkg-action="delete" data-pkg-id="${esc(rec.id)}" title="Delete">${iconSvg('trash')}</button>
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
                                <img src="${esc(rec.coverImage)}" alt="${esc(rec.name)}" loading="lazy">
                                <span class="status-badge status-${esc(rec.status.toLowerCase())}">${esc(rec.status)}</span>
                            </div>
                            <div class="dest-mgmt-body">
                                <div class="dest-mgmt-meta">${rec.durationDays} days &middot; ${fmtMoney(rec.price)} &middot; Max ${rec.maxParticipants}</div>
                                <h3>${esc(rec.name)}</h3>
                                <p class="dest-mgmt-desc">${esc(rec.shortDescription)}</p>
                                <p class="dest-mgmt-city">${rec.destinationCount} destination${rec.destinationCount === 1 ? '' : 's'} &middot; ${rec.scheduleCount} schedule${rec.scheduleCount === 1 ? '' : 's'}</p>
                                <div class="dest-mgmt-actions">
                                    <button type="button" class="btn btn-secondary btn-sm" data-pkg-action="view" data-pkg-id="${esc(rec.id)}">View</button>
                                    ${canManage() ? `
                                        <button type="button" class="btn btn-primary btn-sm" data-pkg-action="assign" data-pkg-id="${esc(rec.id)}">Assign Guide</button>
                                        <button type="button" class="btn btn-secondary btn-sm" data-pkg-action="edit" data-pkg-id="${esc(rec.id)}">Edit</button>
                                        <button type="button" class="btn btn-danger btn-sm" data-pkg-action="delete" data-pkg-id="${esc(rec.id)}">Delete</button>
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
                    <h1 class="page-title">Tour Packages</h1>
                    <p class="page-subtitle">Manage multi-day packages, destination assignments, pricing, and itineraries.</p>
                </div>
                <div class="page-actions">
                    <button type="button" class="btn btn-secondary" data-pkg-action="retry">${iconSvg('rotateCcw')} Refresh</button>
                    ${canManage() ? `<button type="button" class="btn btn-primary" data-pkg-action="create">${iconSvg('plus')} Add Tour Package</button>` : ''}
                </div>
            </div>

            <div class="stats-grid stats-grid-4">
                <div class="stat-card"><div class="stat-icon accent-primary">${iconSvg('packages')}</div><div class="stat-body"><span class="stat-label">Total Packages</span><strong class="stat-value">${stats.total}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-primary">${iconSvg('checkCircle')}</div><div class="stat-body"><span class="stat-label">Active</span><strong class="stat-value">${stats.active}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-gold">${iconSvg('fileText')}</div><div class="stat-body"><span class="stat-label">Draft</span><strong class="stat-value">${stats.draft}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-gold">${iconSvg('pauseCircle')}</div><div class="stat-body"><span class="stat-label">Inactive</span><strong class="stat-value">${stats.inactive}</strong></div></div>
            </div>

            <div class="toolbar-panel">
                <div class="toolbar-search">
                    ${iconSvg('search')}
                    <input type="search" id="pkgSearchInput" class="form-control" placeholder="Search packages by name..." value="${esc(state.searchQuery)}">
                </div>
                <div class="toolbar-filters">
                    <select id="pkgStatusFilter" class="form-control">
                        <option value="">All Statuses</option>
                        <option value="Active" ${state.statusFilter === 'Active' ? 'selected' : ''}>Active</option>
                        <option value="Draft" ${state.statusFilter === 'Draft' ? 'selected' : ''}>Draft</option>
                        <option value="Inactive" ${state.statusFilter === 'Inactive' ? 'selected' : ''}>Inactive</option>
                    </select>
                    <select id="pkgSortSelect" class="form-control">
                        <option value="name:asc" ${state.sort === 'name' && state.order === 'asc' ? 'selected' : ''}>Name (A–Z)</option>
                        <option value="price:asc" ${state.sort === 'price' && state.order === 'asc' ? 'selected' : ''}>Price (Low–High)</option>
                        <option value="price:desc" ${state.sort === 'price' && state.order === 'desc' ? 'selected' : ''}>Price (High–Low)</option>
                        <option value="duration_days:asc" ${state.sort === 'duration_days' && state.order === 'asc' ? 'selected' : ''}>Shortest First</option>
                        <option value="created_at:desc" ${state.sort === 'created_at' && state.order === 'desc' ? 'selected' : ''}>Newest</option>
                    </select>
                    <button type="button" class="btn btn-secondary btn-sm" data-pkg-action="clear-filters">Clear</button>
                    <div class="view-toggle">
                        <button type="button" class="view-toggle-btn${state.viewMode === 'grid' ? ' active' : ''}" data-pkg-view="grid">${iconSvg('grid')}</button>
                        <button type="button" class="view-toggle-btn${state.viewMode === 'table' ? ' active' : ''}" data-pkg-view="table">${iconSvg('list')}</button>
                    </div>
                </div>
            </div>
            ${bodyHtml}
        `;
    }

    function bindEvents() {
        if (!dom.root) return;
        dom.root.addEventListener('click', (ev) => {
            const pageBtn = ev.target.closest('[data-pkg-page]');
            if (pageBtn && !pageBtn.disabled) {
                state.pagination.page = Number(pageBtn.dataset.pkgPage) || 1;
                loadList();
                return;
            }
            const viewBtn = ev.target.closest('[data-pkg-view]');
            if (viewBtn) {
                saveViewMode(viewBtn.dataset.pkgView);
                render();
                return;
            }
            const btn = ev.target.closest('[data-pkg-action]');
            if (!btn) return;
            const action = btn.dataset.pkgAction;
            const id = btn.dataset.pkgId;
            if (action === 'create') openCreateModal();
            else if (action === 'assign' && id && window.TourSchedulesModule) {
                window.TourSchedulesModule.openCreateModal({ packageId: id });
            }
            else if (action === 'view' && id) openDetailModal(id);
            else if (action === 'edit' && id) openEditModal(id);
            else if (action === 'delete' && id) openDeleteModal(id);
            else if (action === 'retry') loadList();
            else if (action === 'clear-filters') {
                state.searchQuery = '';
                state.statusFilter = '';
                state.pagination.page = 1;
                loadList();
            }
        });
        dom.root.addEventListener('input', (ev) => {
            if (ev.target && ev.target.id === 'pkgSearchInput') {
                state.searchQuery = ev.target.value.trim();
                state.pagination.page = 1;
                clearTimeout(state.searchTimer);
                state.searchTimer = setTimeout(() => loadList(), 250);
            }
        });
        dom.root.addEventListener('change', (ev) => {
            if (ev.target.id === 'pkgStatusFilter') {
                state.statusFilter = ev.target.value;
                state.pagination.page = 1;
                loadList();
            } else if (ev.target.id === 'pkgSortSelect') {
                const parts = ev.target.value.split(':');
                state.sort = parts[0] || 'name';
                state.order = parts[1] || 'asc';
                state.pagination.page = 1;
                loadList();
            }
        });
        document.querySelectorAll('[data-pkg-modal-close]').forEach((el) => {
            el.addEventListener('click', () => closeModal(document.getElementById(el.dataset.pkgModalClose)));
        });
        if (dom.destCheckboxes) {
            dom.destCheckboxes.addEventListener('change', updateSelectedDestCount);
        }
        if (dom.presetThumbs) {
            dom.presetThumbs.addEventListener('click', (ev) => {
                const btn = ev.target.closest('[data-pkg-preset]');
                if (btn) setImagePreview(btn.dataset.pkgPreset);
            });
        }
        if (dom.shortDescInput && dom.shortDescCount) {
            dom.shortDescInput.addEventListener('input', () => {
                dom.shortDescCount.textContent = `${dom.shortDescInput.value.length} / 500`;
            });
        }
        if (dom.addItineraryDayBtn) {
            dom.addItineraryDayBtn.addEventListener('click', () => {
                syncDraftFromDom();
                state.itineraryDraft.push({ day_number: state.itineraryDraft.length + 1, title: '', description: '', destination_id: '' });
                renderItineraryRows();
            });
        }
        if (dom.itineraryList) {
            dom.itineraryList.addEventListener('click', (ev) => {
                const btn = ev.target.closest('[data-itin-remove]');
                if (!btn) return;
                syncDraftFromDom();
                state.itineraryDraft.splice(Number(btn.dataset.itinRemove), 1);
                renderItineraryRows();
            });
        }
        if (dom.detailEditBtn) {
            dom.detailEditBtn.addEventListener('click', () => {
                const id = dom.detailEditBtn.dataset.pkgId;
                closeModal(dom.detailModal);
                if (id) openEditModal(id);
            });
        }
        if (dom.form) dom.form.addEventListener('submit', handleFormSubmit);
        if (dom.confirmDeleteBtn) dom.confirmDeleteBtn.addEventListener('click', handleDeleteConfirm);
    }

    let bound = false;

    window.TourPackagesModule = {
        init(options) {
            if (options) {
                state.onDataChange = options.onDataChange || null;
                state.showToast = options.showToast || null;
                state.navigateToDashboard = options.navigateToDashboard || null;
            }
            loadViewMode();
            populatePresetThumbs();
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
