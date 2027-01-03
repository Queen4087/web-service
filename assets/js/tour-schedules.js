/* ==========================================================================
   GROUP 5 TOUR MANAGEMENT — TOUR SCHEDULES MANAGEMENT (API-INTEGRATED)
   Milestone 22A: Backed exclusively by /api/v1/schedules.
   Admin & Manager: full CRUD with server-side overlap & capacity guards.
   Tour Guide: strictly read-only own assigned schedules (no status workaround).
   ========================================================================== */

(function () {
    'use strict';

    const data = window.TOUR_DATA;
    const api = window.ApiClient;
    if (!data || !api) return;

    const VIEW_MODE_KEY = 'g5-schedules-view-mode';

    const state = {
        records: [],
        allRecords: [],
        packages: [],
        guides: [],
        pagination: { page: 1, per_page: 10, total: 0, total_pages: 0, has_next: false, has_prev: false },
        searchQuery: '',
        statusFilter: '',
        sort: 'departure_date',
        order: 'asc',
        viewMode: 'table',
        loading: false,
        error: null,
        editingId: null,
        deletingId: null,
        detailId: null,
        searchTimer: null,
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
        guideSelect: document.getElementById('schedGuideSelect'),
        departureInput: document.getElementById('schedDepartureInput'),
        returnInput: document.getElementById('schedReturnInput'),
        capacityInput: document.getElementById('schedCapacityInput'),
        bookedInput: document.getElementById('schedBookedInput'),
        statusSelect: document.getElementById('schedStatusSelect'),
        notesInput: document.getElementById('schedNotesInput'),
        previewDuration: document.getElementById('schedPreviewDuration'),
        previewCapacity: document.getElementById('schedPreviewCapacity'),
        previewDestinations: document.getElementById('schedPreviewDestinations'),
        availableSpaces: document.getElementById('schedAvailableSpaces'),
        capacityRatio: document.getElementById('schedCapacityRatio'),
        capacityBarFill: document.getElementById('schedCapacityBarFill'),
        detailModal: document.getElementById('scheduleDetailModal'),
        detailIdCode: document.getElementById('schedDetailIdCode'),
        detailStatus: document.getElementById('schedDetailStatus'),
        detailTitle: document.getElementById('schedDetailTitle'),
        detailDates: document.getElementById('schedDetailDates'),
        detailStatusSelect: document.getElementById('schedDetailStatusSelect'),
        detailDeparture: document.getElementById('schedDetailDeparture'),
        detailReturn: document.getElementById('schedDetailReturn'),
        detailCapacity: document.getElementById('schedDetailCapacity'),
        detailAvailable: document.getElementById('schedDetailAvailable'),
        detailCreated: document.getElementById('schedDetailCreated'),
        detailDestinations: document.getElementById('schedDetailDestinations'),
        detailGuideCard: document.getElementById('schedDetailGuideCard'),
        detailNotes: document.getElementById('schedDetailNotes'),
        detailEditBtn: document.getElementById('schedDetailEditBtn'),
        deleteModal: document.getElementById('scheduleDeleteModal'),
        deleteTargetName: document.getElementById('schedDeleteTargetName'),
        confirmDeleteBtn: document.getElementById('schedConfirmDeleteBtn')
    };

    const esc = api.escapeHtml;

    function iconSvg(name) {
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${data.icons[name] || ''}</svg>`;
    }

    function notify(title, message) {
        if (typeof state.showToast === 'function') state.showToast(title, message);
    }

    function canManage() {
        return window.AuthModule ? window.AuthModule.hasPermission('manage_schedules') : false;
    }

    function fmtDate(val) {
        if (!val) return '—';
        const d = new Date(val.length === 10 ? val + 'T00:00:00' : val);
        return Number.isNaN(d.getTime()) ? val : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(d);
    }

    function mapFromApi(row) {
        const maxP = Number(row.max_participants || 0);
        const bookedP = Number(row.booked_participants || 0);
        return {
            id: String(row.id),
            packageId: String(row.package_id || (row.package && row.package.id) || ''),
            packageName: String((row.package && row.package.name) || row.package_name || ''),
            packagePrice: Number((row.package && row.package.price) || row.package_price || 0),
            packageDuration: Number((row.package && row.package.duration_days) || 0),
            packageMax: Number((row.package && row.package.max_participants) || maxP),
            guideId: String(row.guide_id || (row.guide && row.guide.id) || ''),
            guideName: String((row.guide && row.guide.full_name) || row.guide_name || ''),
            guideEmail: String((row.guide && row.guide.email) || ''),
            guidePhone: String((row.guide && row.guide.phone) || ''),
            guideStatus: String((row.guide && row.guide.status) || ''),
            departureDate: String(row.departure_date || ''),
            returnDate: String(row.return_date || ''),
            maxParticipants: maxP,
            bookedParticipants: bookedP,
            availableSpaces: Number(row.available_spaces !== undefined ? row.available_spaces : Math.max(0, maxP - bookedP)),
            occupancyPercent: Number(row.occupancy_percent !== undefined ? row.occupancy_percent : (maxP > 0 ? Math.round((bookedP / maxP) * 100) : 0)),
            status: String(row.status || 'Upcoming'),
            notes: row.notes || '',
            bookingSummary: row.booking_summary || null,
            createdDate: String(row.created_at || '').slice(0, 10)
        };
    }

    function getStats() {
        const list = state.allRecords.length ? state.allRecords : state.records;
        const totalSeatsOpen = list
            .filter((s) => s.status !== 'Cancelled' && s.status !== 'Completed')
            .reduce((sum, s) => sum + Number(s.availableSpaces || 0), 0);
        return {
            total: state.allRecords.length ? state.allRecords.length : state.pagination.total,
            upcoming: list.filter((s) => s.status === 'Upcoming').length,
            ongoing: list.filter((s) => s.status === 'Ongoing').length,
            completed: list.filter((s) => s.status === 'Completed').length,
            cancelled: list.filter((s) => s.status === 'Cancelled').length,
            totalSeatsOpen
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
        state.viewMode = mode === 'grid' ? 'grid' : 'table';
        try { localStorage.setItem(VIEW_MODE_KEY, state.viewMode); } catch (err) { /* ignore */ }
    }

    async function ensureFormLookups() {
        const [pkgRes, guideRes] = await Promise.all([
            api.get('/packages', { page: 1, per_page: 100, sort: 'name', order: 'asc' }),
            api.get('/guides', { page: 1, per_page: 100, sort: 'full_name', order: 'asc' })
        ]);
        state.packages = (pkgRes.data && pkgRes.data.items) || [];
        state.guides = (guideRes.data && guideRes.data.items) || [];
    }

    async function fetchAllLookup() {
        const res = await api.get('/schedules', { page: 1, per_page: 100, sort: 'departure_date', order: 'asc' });
        state.allRecords = ((res.data && res.data.items) || []).map(mapFromApi);
        emitChange();
        return state.allRecords;
    }

    async function loadList(options) {
        const silent = options && options.silent;
        if (!silent) {
            state.loading = true;
            state.error = null;
            render();
        }
        try {
            const res = await api.get('/schedules', {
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
            if (!state.searchQuery && !state.statusFilter && state.pagination.page === 1 && state.pagination.total <= 100) {
                state.allRecords = state.records.slice();
            } else {
                fetchAllLookup().catch(() => { /* ignore */ });
            }
            state.error = null;
        } catch (err) {
            state.error = api.firstErrorMessage(err, 'Failed to load tour schedules.');
            state.records = [];
        } finally {
            state.loading = false;
            emitChange();
            render();
        }
    }

    function openModal(modal) { if (modal) modal.hidden = false; }
    function closeModal(modal) { if (modal) modal.hidden = true; }

    function populateDropdowns(selectedPkgId, selectedGuideId) {
        if (dom.packageSelect) {
            dom.packageSelect.innerHTML = '<option value="">Select tour package...</option>' +
                state.packages.map((p) => `<option value="${esc(p.id)}" ${p.id === selectedPkgId ? 'selected' : ''}>${esc(p.name)} (${p.duration_days}d · max ${p.max_participants})</option>`).join('');
        }
        if (dom.guideSelect) {
            dom.guideSelect.innerHTML = '<option value="">Select active guide...</option>' +
                state.guides.map((g) => `<option value="${esc(g.id)}" ${g.id === selectedGuideId ? 'selected' : ''}>${esc(g.full_name)} (${esc(g.status)} / ${esc(g.availability)})</option>`).join('');
        }
    }

    function updatePackagePreview() {
        const pkg = state.packages.find((p) => p.id === dom.packageSelect.value);
        if (dom.previewDuration) dom.previewDuration.textContent = pkg ? `${pkg.duration_days} days` : '—';
        if (dom.previewCapacity) dom.previewCapacity.textContent = pkg ? `${pkg.max_participants} max` : '—';
        if (dom.previewDestinations) {
            dom.previewDestinations.textContent = pkg
                ? `${pkg.destination_count || 0} linked destination${pkg.destination_count === 1 ? '' : 's'}`
                : '—';
        }
        if (pkg && !state.editingId && dom.capacityInput) {
            dom.capacityInput.value = String(pkg.max_participants);
        }
        updateCapacityPreview();
    }

    function updateCapacityPreview() {
        const maxP = Number(dom.capacityInput.value || 0);
        const bookedP = Number(dom.bookedInput.value || 0);
        const avail = Math.max(0, maxP - bookedP);
        const pct = maxP > 0 ? Math.min(100, Math.round((bookedP / maxP) * 100)) : 0;
        if (dom.availableSpaces) dom.availableSpaces.textContent = String(avail);
        if (dom.capacityRatio) dom.capacityRatio.textContent = `${bookedP} / ${maxP}`;
        if (dom.capacityBarFill) dom.capacityBarFill.style.width = `${pct}%`;
    }

    function clearFormErrors() {
        ['schedPackageError', 'schedGuideError', 'schedDepartureError', 'schedReturnError', 'schedCapacityError', 'schedBookedError'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.textContent = '';
        });
    }

    async function openCreateModal(prefill) {
        if (!canManage()) return;
        clearFormErrors();
        try {
            await ensureFormLookups();
        } catch (err) {
            notify('Error', api.firstErrorMessage(err, 'Could not load packages and guides.'));
            return;
        }
        const opts = prefill && typeof prefill === 'object' ? prefill : {};
        state.editingId = null;
        dom.form.reset();
        dom.idInput.value = '';
        dom.statusSelect.value = 'Upcoming';
        dom.bookedInput.value = '0';
        dom.bookedInput.disabled = true;
        populateDropdowns(opts.packageId || '', opts.guideId || '');
        updatePackagePreview();
        dom.formEyebrow.textContent = 'Tour Schedules & Guide Assignment';
        dom.formTitle.textContent = 'Assign Tour Guide & Schedule';
        dom.saveBtn.textContent = 'Assign & Create Schedule';
        openModal(dom.formModal);
    }

    async function openEditModal(id) {
        if (!canManage()) return;
        clearFormErrors();
        try {
            const [, schedRes] = await Promise.all([
                ensureFormLookups(),
                api.get(`/schedules/${encodeURIComponent(id)}`)
            ]);
            const rec = mapFromApi(schedRes.data.schedule);
            state.editingId = rec.id;
            dom.idInput.value = rec.id;
            populateDropdowns(rec.packageId, rec.guideId);
            dom.departureInput.value = rec.departureDate;
            dom.returnInput.value = rec.returnDate;
            dom.capacityInput.value = String(rec.maxParticipants);
            dom.bookedInput.value = String(rec.bookedParticipants);
            dom.bookedInput.disabled = true;
            dom.statusSelect.value = rec.status;
            dom.notesInput.value = rec.notes;
            updatePackagePreview();
            dom.formEyebrow.textContent = `Edit ${rec.id}`;
            dom.formTitle.textContent = 'Edit Tour Schedule';
            dom.saveBtn.textContent = 'Save Changes';
            openModal(dom.formModal);
        } catch (err) {
            notify('Error', api.firstErrorMessage(err, 'Could not load schedule details.'));
        }
    }

    async function openDetailModal(id) {
        try {
            const res = await api.get(`/schedules/${encodeURIComponent(id)}`);
            const rec = mapFromApi(res.data.schedule);
            state.detailId = rec.id;
            dom.detailIdCode.textContent = rec.id;
            dom.detailStatus.textContent = rec.status;
            dom.detailStatus.className = `status-badge status-${rec.status.toLowerCase()}`;
            dom.detailTitle.textContent = rec.packageName || rec.packageId;
            dom.detailDates.textContent = `${fmtDate(rec.departureDate)} — ${fmtDate(rec.returnDate)}`;
            if (dom.detailStatusSelect) {
                dom.detailStatusSelect.value = rec.status;
                // Strictly read-only for Tour Guides (no backend update endpoint workaround).
                dom.detailStatusSelect.disabled = !canManage();
                dom.detailStatusSelect.hidden = !canManage();
            }
            dom.detailDeparture.textContent = fmtDate(rec.departureDate);
            dom.detailReturn.textContent = fmtDate(rec.returnDate);
            dom.detailCapacity.textContent = `${rec.bookedParticipants} / ${rec.maxParticipants} (${rec.occupancyPercent}%)`;
            dom.detailAvailable.textContent = `${rec.availableSpaces} left`;
            dom.detailCreated.textContent = fmtDate(rec.createdDate);
            if (dom.detailDestinations) {
                dom.detailDestinations.textContent = rec.packageDuration ? `${rec.packageDuration}-day package · $${rec.packagePrice.toFixed(2)}` : '—';
            }
            if (dom.detailGuideCard) {
                dom.detailGuideCard.innerHTML = `
                    <strong>${esc(rec.guideName || rec.guideId)}</strong>
                    <div class="field-hint">${esc(rec.guideEmail || '')}${rec.guidePhone ? ' · ' + esc(rec.guidePhone) : ''}</div>
                `;
            }
            if (dom.detailNotes) dom.detailNotes.textContent = rec.notes || 'No operational notes.';
            if (dom.detailEditBtn) {
                dom.detailEditBtn.dataset.schedId = rec.id;
                dom.detailEditBtn.hidden = !canManage();
            }
            openModal(dom.detailModal);
        } catch (err) {
            notify('Error', api.firstErrorMessage(err, 'Schedule not found.'));
        }
    }

    function openDeleteModal(id) {
        if (!canManage()) return;
        const rec = state.records.find((r) => r.id === id) || state.allRecords.find((r) => r.id === id);
        if (!rec) return;
        state.deletingId = rec.id;
        dom.deleteTargetName.textContent = `${rec.id} (${rec.packageName})`;
        openModal(dom.deleteModal);
    }

    async function handleFormSubmit(ev) {
        ev.preventDefault();
        if (!canManage()) return;
        clearFormErrors();

        const payload = {
            package_id: dom.packageSelect.value,
            guide_id: dom.guideSelect.value,
            departure_date: dom.departureInput.value,
            return_date: dom.returnInput.value,
            max_participants: Number(dom.capacityInput.value),
            status: dom.statusSelect.value,
            notes: dom.notesInput.value.trim() || null
        };

        api.setButtonLoading(dom.saveBtn, true, state.editingId ? 'Saving...' : 'Creating...');
        try {
            if (state.editingId) {
                await api.put(`/schedules/${encodeURIComponent(state.editingId)}`, payload);
                notify('Schedule updated', `${state.editingId} has been updated.`);
            } else {
                await api.post('/schedules', payload);
                notify('Schedule created', 'New tour schedule saved to the database.');
            }
            closeModal(dom.formModal);
            await fetchAllLookup();
            await loadList({ silent: true });
        } catch (err) {
            api.applyServerFieldErrors(err, {
                package_id: 'schedPackageError',
                guide_id: 'schedGuideError',
                departure_date: 'schedDepartureError',
                return_date: 'schedReturnError',
                max_participants: 'schedCapacityError'
            });
            notify(err.status === 409 ? 'Schedule conflict' : 'Save failed', api.firstErrorMessage(err));
        } finally {
            api.setButtonLoading(dom.saveBtn, false);
        }
    }

    async function handleDetailStatusChange() {
        if (!state.detailId || !canManage()) return;
        try {
            const nextStatus = dom.detailStatusSelect.value;
            await api.put(`/schedules/${encodeURIComponent(state.detailId)}`, { status: nextStatus });
            dom.detailStatus.textContent = nextStatus;
            dom.detailStatus.className = `status-badge status-${nextStatus.toLowerCase()}`;
            notify('Status updated', `Schedule ${state.detailId} marked ${nextStatus}.`);
            await fetchAllLookup();
            await loadList({ silent: true });
        } catch (err) {
            notify('Update failed', api.firstErrorMessage(err));
        }
    }

    async function handleDeleteConfirm() {
        if (!state.deletingId || !canManage()) return;
        api.setButtonLoading(dom.confirmDeleteBtn, true, 'Deleting...');
        try {
            await api.delete(`/schedules/${encodeURIComponent(state.deletingId)}`);
            notify('Schedule deleted', 'The unbooked tour schedule was removed.');
            state.deletingId = null;
            closeModal(dom.deleteModal);
            await fetchAllLookup();
            await loadList({ silent: true });
        } catch (err) {
            closeModal(dom.deleteModal);
            notify(err.status === 409 ? 'Cannot delete schedule' : 'Delete failed', api.firstErrorMessage(err));
        } finally {
            api.setButtonLoading(dom.confirmDeleteBtn, false);
        }
    }

    function renderPagination() {
        const p = state.pagination;
        if (!p || p.total <= 0) return '';
        return `
            <div class="api-pagination-bar">
                <span>Page <strong>${p.page}</strong> of <strong>${Math.max(1, p.total_pages)}</strong> &middot; ${p.total} total schedule${p.total === 1 ? '' : 's'}</span>
                <div class="api-pagination-actions">
                    <button type="button" class="btn btn-secondary btn-sm" data-sched-page="${p.page - 1}" ${p.has_prev ? '' : 'disabled'}>Previous</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-sched-page="${p.page + 1}" ${p.has_next ? '' : 'disabled'}>Next</button>
                </div>
            </div>
        `;
    }

    function render() {
        if (!dom.root) return;
        const stats = getStats();
        let bodyHtml = '';

        if (state.loading) {
            bodyHtml = api.renderLoading('Loading tour schedules from the REST API...');
        } else if (state.error) {
            bodyHtml = api.renderError(state.error, 'data-sched-action="retry"');
        } else if (!state.records.length) {
            bodyHtml = api.renderEmpty('No schedules found', 'Create a schedule or adjust your filters.');
        } else {
            bodyHtml = `
                <div class="panel">
                    <div class="table-wrap">
                        <table class="data-table">
                            <thead>
                                <tr>
                                    <th>ID / Package</th>
                                    <th>Guide</th>
                                    <th>Dates</th>
                                    <th>Occupancy</th>
                                    <th>Status</th>
                                    <th class="text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${state.records.map((rec) => `
                                    <tr>
                                        <td>
                                            <strong>${esc(rec.id)}</strong>
                                            <span class="table-sub">${esc(rec.packageName)}</span>
                                        </td>
                                        <td>${esc(rec.guideName)}</td>
                                        <td>${fmtDate(rec.departureDate)}<span class="table-sub">to ${fmtDate(rec.returnDate)}</span></td>
                                        <td>
                                            <strong>${rec.bookedParticipants} / ${rec.maxParticipants}</strong>
                                            <span class="table-sub">${rec.availableSpaces} left (${rec.occupancyPercent}%)</span>
                                        </td>
                                        <td><span class="status-badge status-${esc(rec.status.toLowerCase())}">${esc(rec.status)}</span></td>
                                        <td class="text-right">
                                            <div class="row-actions">
                                                <button type="button" class="icon-action-btn" data-sched-action="view" data-sched-id="${esc(rec.id)}" title="View">${iconSvg('eye')}</button>
                                                ${canManage() ? `
                                                    <button type="button" class="icon-action-btn" data-sched-action="edit" data-sched-id="${esc(rec.id)}" title="Edit">${iconSvg('edit')}</button>
                                                    <button type="button" class="icon-action-btn danger" data-sched-action="delete" data-sched-id="${esc(rec.id)}" title="Delete">${iconSvg('trash')}</button>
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
        }

        dom.root.innerHTML = `
            <div class="page-head">
                <div>
                    <span class="eyebrow">Tour Operations &middot; <span class="api-status-chip is-live">Live MySQL API</span></span>
                    <h1 class="page-title">Tour Schedules</h1>
                    <p class="page-subtitle">Schedule departures, assign available guides with overlap protection, and monitor live capacity.</p>
                </div>
                <div class="page-actions">
                    <button type="button" class="btn btn-secondary" data-sched-action="retry">${iconSvg('rotateCcw')} Refresh</button>
                    ${canManage() ? `<button type="button" class="btn btn-primary" data-sched-action="create">${iconSvg('plus')} New Schedule</button>` : ''}
                </div>
            </div>

            <div class="stats-grid stats-grid-4">
                <div class="stat-card"><div class="stat-icon accent-primary">${iconSvg('schedules')}</div><div class="stat-body"><span class="stat-label">Total Schedules</span><strong class="stat-value">${stats.total}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-primary">${iconSvg('calendar')}</div><div class="stat-body"><span class="stat-label">Upcoming</span><strong class="stat-value">${stats.upcoming}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-gold">${iconSvg('compass')}</div><div class="stat-body"><span class="stat-label">Ongoing</span><strong class="stat-value">${stats.ongoing}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-gold">${iconSvg('checkCircle')}</div><div class="stat-body"><span class="stat-label">Completed</span><strong class="stat-value">${stats.completed}</strong></div></div>
            </div>

            <div class="toolbar-panel">
                <div class="toolbar-search">
                    ${iconSvg('search')}
                    <input type="search" id="schedSearchInput" class="form-control" placeholder="Search by ID, package, or guide..." value="${esc(state.searchQuery)}">
                </div>
                <div class="toolbar-filters">
                    <select id="schedStatusFilter" class="form-control">
                        <option value="">All Statuses</option>
                        <option value="Upcoming" ${state.statusFilter === 'Upcoming' ? 'selected' : ''}>Upcoming</option>
                        <option value="Ongoing" ${state.statusFilter === 'Ongoing' ? 'selected' : ''}>Ongoing</option>
                        <option value="Completed" ${state.statusFilter === 'Completed' ? 'selected' : ''}>Completed</option>
                        <option value="Cancelled" ${state.statusFilter === 'Cancelled' ? 'selected' : ''}>Cancelled</option>
                    </select>
                    <select id="schedSortSelect" class="form-control">
                        <option value="departure_date:asc" ${state.sort === 'departure_date' && state.order === 'asc' ? 'selected' : ''}>Departure (Soonest)</option>
                        <option value="departure_date:desc" ${state.sort === 'departure_date' && state.order === 'desc' ? 'selected' : ''}>Departure (Latest)</option>
                        <option value="booked_participants:desc" ${state.sort === 'booked_participants' && state.order === 'desc' ? 'selected' : ''}>Most Booked</option>
                        <option value="status:asc" ${state.sort === 'status' && state.order === 'asc' ? 'selected' : ''}>Status</option>
                    </select>
                    <button type="button" class="btn btn-secondary btn-sm" data-sched-action="clear-filters">Clear</button>
                </div>
            </div>
            ${bodyHtml}
        `;
    }

    function bindEvents() {
        if (!dom.root) return;
        dom.root.addEventListener('click', (ev) => {
            const pageBtn = ev.target.closest('[data-sched-page]');
            if (pageBtn && !pageBtn.disabled) {
                state.pagination.page = Number(pageBtn.dataset.schedPage) || 1;
                loadList();
                return;
            }
            const btn = ev.target.closest('[data-sched-action]');
            if (!btn) return;
            const action = btn.dataset.schedAction;
            const id = btn.dataset.schedId;
            if (action === 'create') openCreateModal();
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
            if (ev.target && ev.target.id === 'schedSearchInput') {
                state.searchQuery = ev.target.value.trim();
                state.pagination.page = 1;
                clearTimeout(state.searchTimer);
                state.searchTimer = setTimeout(() => loadList(), 250);
            }
        });
        dom.root.addEventListener('change', (ev) => {
            if (ev.target.id === 'schedStatusFilter') { state.statusFilter = ev.target.value; state.pagination.page = 1; loadList(); }
            else if (ev.target.id === 'schedSortSelect') {
                const parts = ev.target.value.split(':');
                state.sort = parts[0] || 'departure_date';
                state.order = parts[1] || 'asc';
                state.pagination.page = 1;
                loadList();
            }
        });
        document.querySelectorAll('[data-sched-modal-close]').forEach((el) => {
            el.addEventListener('click', () => closeModal(document.getElementById(el.dataset.schedModalClose)));
        });
        if (dom.packageSelect) dom.packageSelect.addEventListener('change', updatePackagePreview);
        if (dom.capacityInput) dom.capacityInput.addEventListener('input', updateCapacityPreview);
        if (dom.detailStatusSelect) dom.detailStatusSelect.addEventListener('change', handleDetailStatusChange);
        if (dom.detailEditBtn) {
            dom.detailEditBtn.addEventListener('click', () => {
                const id = dom.detailEditBtn.dataset.schedId;
                closeModal(dom.detailModal);
                if (id) openEditModal(id);
            });
        }
        if (dom.form) dom.form.addEventListener('submit', handleFormSubmit);
        if (dom.confirmDeleteBtn) dom.confirmDeleteBtn.addEventListener('click', handleDeleteConfirm);
    }

    let bound = false;

    window.TourSchedulesModule = {
        init(options) {
            if (options) {
                state.onDataChange = options.onDataChange || null;
                state.showToast = options.showToast || null;
                state.navigateToDashboard = options.navigateToDashboard || null;
            }
            loadViewMode();
            if (!bound) {
                bindEvents();
                bound = true;
            }
        },
        async refresh() {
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
