/* ==========================================================================
   GROUP 5 TOUR MANAGEMENT — TOUR GUIDES MANAGEMENT (API-INTEGRATED)
   Milestone 22A: Backed exclusively by /api/v1/guides.
   No localStorage business data or silent fallback to demo arrays.
   ========================================================================== */

(function () {
    'use strict';

    const data = window.TOUR_DATA;
    const api = window.ApiClient;
    if (!data || !api) return;

    const VIEW_MODE_KEY = 'g5-guides-view-mode';
    const PRESET_PORTRAITS = [
        'assets/images/guide-abebe.jpg',
        'assets/images/guide-tigist.jpg',
        'assets/images/guide-kedir.jpg',
        'assets/images/guide-hiwot.jpg',
        'assets/images/guide-dawit.jpg',
        'assets/images/guide-bethlehem.jpg'
    ];
    const BASE_LANGUAGES = ['Amharic', 'Afaan Oromo', 'Tigrigna', 'English', 'French', 'German', 'Italian', 'Spanish', 'Arabic'];
    const BASE_SPECIALTIES = [
        'Heritage & History',
        'Rock-Hewn Churches',
        'Trekking & Mountains',
        'Wildlife & Birding',
        'Cultural Immersion',
        'Culinary & Coffee Tours',
        'Archaeology',
        'Photography Tours',
        'Eco-Tourism',
        'Lake & Monasteries',
        'Northern Circuit',
        'Eastern Circuit',
        'Southern Circuit'
    ];

    const state = {
        records: [],
        allRecords: [],
        pagination: { page: 1, per_page: 10, total: 0, total_pages: 0, has_next: false, has_prev: false },
        searchQuery: '',
        statusFilter: '',
        availabilityFilter: '',
        languageFilter: '',
        specialtyFilter: '',
        sort: 'full_name',
        order: 'asc',
        viewMode: 'grid',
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
        statusInput: document.getElementById('guideStatusInput'),
        availabilityInput: document.getElementById('guideAvailabilityInput'),
        bioInput: document.getElementById('guideBioInput'),
        bioCount: document.getElementById('guideBioCount'),
        certsInput: document.getElementById('guideCertsInput'),
        languagesGroup: document.getElementById('guideLanguagesGroup'),
        specialtiesGroup: document.getElementById('guideSpecialtiesGroup'),
        langCount: document.getElementById('guideLangCount'),
        specCount: document.getElementById('guideSpecCount'),
        imagePreview: document.getElementById('guideImagePreview'),
        imageValueInput: document.getElementById('guideImageValueInput'),
        imageFileInput: document.getElementById('guideImageFileInput'),
        presetThumbs: document.getElementById('guidePresetThumbs'),
        clearImageBtn: document.getElementById('guideClearImageBtn'),
        uploadHint: document.getElementById('guideUploadHint'),
        previewInitials: document.getElementById('guidePreviewInitials'),
        detailModal: document.getElementById('guideDetailModal'),
        detailAvatar: document.getElementById('guideDetailAvatar'),
        detailStatus: document.getElementById('guideDetailStatus'),
        detailAvailability: document.getElementById('guideDetailAvailability'),
        detailAvailabilitySelect: document.getElementById('guideDetailAvailabilitySelect'),
        detailName: document.getElementById('guideDetailName'),
        detailEmail: document.getElementById('guideDetailEmail'),
        detailPhone: document.getElementById('guideDetailPhone'),
        detailExperience: document.getElementById('guideDetailExperience'),
        detailDateAdded: document.getElementById('guideDetailDateAdded'),
        detailId: document.getElementById('guideDetailId'),
        detailBio: document.getElementById('guideDetailBio'),
        detailCertifications: document.getElementById('guideDetailCertifications'),
        detailLanguages: document.getElementById('guideDetailLanguages'),
        detailSpecialties: document.getElementById('guideDetailSpecialties'),
        detailAccountLink: document.getElementById('guideDetailAccountLink'),
        detailEditBtn: document.getElementById('guideDetailEditBtn'),
        detailToggleStatusBtn: document.getElementById('guideDetailToggleStatusBtn'),
        deleteModal: document.getElementById('guideDeleteModal'),
        deleteTargetName: document.getElementById('guideDeleteTargetName'),
        confirmDeleteBtn: document.getElementById('guideConfirmDeleteBtn')
    };

    const esc = api.escapeHtml;

    function iconSvg(name) {
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${data.icons[name] || ''}</svg>`;
    }

    function notify(title, message) {
        if (typeof state.showToast === 'function') state.showToast(title, message);
    }

    function canManage() {
        return window.AuthModule ? window.AuthModule.hasPermission('manage_guides') : false;
    }

    function initials(name) {
        return window.AuthModule ? window.AuthModule.getInitials(name) : 'TG';
    }

    function fmtDate(val) {
        if (!val) return '—';
        const d = new Date(val.length === 10 ? val + 'T00:00:00' : val);
        return Number.isNaN(d.getTime()) ? val : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(d);
    }

    function mapFromApi(row) {
        return {
            id: String(row.id),
            userId: row.user_id || null,
            linkedUser: row.user || null,
            fullName: String(row.full_name || ''),
            email: String(row.email || ''),
            phone: String(row.phone || ''),
            profileImage: row.profile_image || '',
            bio: String(row.bio || ''),
            yearsExperience: Number(row.years_experience || 0),
            languages: Array.isArray(row.languages) ? row.languages : [],
            specialties: Array.isArray(row.specialties) ? row.specialties : [],
            certifications: row.certifications || '',
            availability: String(row.availability || 'Available'),
            status: String(row.status || 'Active'),
            scheduleCount: Number(row.schedule_count || (row.schedule_summary && row.schedule_summary.total) || 0),
            dateAdded: String(row.created_at || '').slice(0, 10)
        };
    }

    function getStats() {
        const list = state.allRecords.length ? state.allRecords : state.records;
        return {
            total: state.allRecords.length ? state.allRecords.length : state.pagination.total,
            active: list.filter((g) => g.status === 'Active').length,
            inactive: list.filter((g) => g.status === 'Inactive').length,
            available: list.filter((g) => g.status === 'Active' && g.availability === 'Available').length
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

    function setImagePreview(src, name) {
        if (dom.imageValueInput) dom.imageValueInput.value = src || '';
        if (dom.imagePreview) {
            if (src) {
                dom.imagePreview.src = src;
                dom.imagePreview.hidden = false;
                if (dom.previewInitials) dom.previewInitials.hidden = true;
            } else {
                dom.imagePreview.src = '';
                dom.imagePreview.hidden = true;
                if (dom.previewInitials) {
                    dom.previewInitials.hidden = false;
                    dom.previewInitials.textContent = initials(name || 'Guide');
                }
            }
        }
    }

    function populatePresetPortraits() {
        if (dom.presetThumbs) {
            dom.presetThumbs.innerHTML = PRESET_PORTRAITS.map((src) => `
                <button type="button" class="preset-thumb" data-guide-preset="${esc(src)}" title="${esc(src)}">
                    <img src="${esc(src)}" alt="Preset guide portrait">
                </button>
            `).join('');
        }
        if (dom.imageFileInput) dom.imageFileInput.disabled = true;
        if (dom.uploadHint) dom.uploadHint.textContent = 'Select a preset portrait or clear to use initials.';
    }

    function renderCheckboxGroup(container, options, selected, nameAttr) {
        if (!container) return;
        const set = new Set((selected || []).map(String));
        const merged = Array.from(new Set(options.concat(Array.from(set))));
        container.innerHTML = merged.map((opt) => `
            <label class="checkbox-pill">
                <input type="checkbox" name="${esc(nameAttr)}" value="${esc(opt)}" ${set.has(opt) ? 'checked' : ''}>
                <span>${esc(opt)}</span>
            </label>
        `).join('');
    }

    function updateGroupCounts() {
        if (dom.languagesGroup && dom.langCount) {
            const n = dom.languagesGroup.querySelectorAll('input:checked').length;
            dom.langCount.textContent = `${n} selected`;
        }
        if (dom.specialtiesGroup && dom.specCount) {
            const n = dom.specialtiesGroup.querySelectorAll('input:checked').length;
            dom.specCount.textContent = `${n} selected`;
        }
    }

    function clearFormErrors() {
        ['guideNameError', 'guideEmailError', 'guidePhoneError', 'guideExpError', 'guideBioError', 'guideLanguagesError', 'guideSpecialtiesError', 'guideImageError'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.textContent = '';
        });
    }

    async function fetchAllLookup() {
        if (!canManage()) return [];
        const res = await api.get('/guides', { page: 1, per_page: 100, sort: 'full_name', order: 'asc' });
        state.allRecords = ((res.data && res.data.items) || []).map(mapFromApi);
        emitChange();
        return state.allRecords;
    }

    async function loadList(options) {
        if (!canManage()) {
            state.records = [];
            state.error = 'You do not have permission to view tour guides.';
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
            const res = await api.get('/guides', {
                page: state.pagination.page,
                per_page: state.pagination.per_page,
                search: state.searchQuery,
                status: state.statusFilter,
                availability: state.availabilityFilter,
                language: state.languageFilter,
                specialty: state.specialtyFilter,
                sort: state.sort,
                order: state.order
            });
            const dataObj = res.data || {};
            state.records = (dataObj.items || []).map(mapFromApi);
            state.pagination = dataObj.pagination || state.pagination;
            if (!state.searchQuery && !state.statusFilter && !state.availabilityFilter && !state.languageFilter && !state.specialtyFilter && state.pagination.page === 1 && state.pagination.total <= 100) {
                state.allRecords = state.records.slice();
            } else {
                fetchAllLookup().catch(() => { /* ignore */ });
            }
            state.error = null;
        } catch (err) {
            state.error = api.firstErrorMessage(err, 'Failed to load tour guides.');
            state.records = [];
        } finally {
            state.loading = false;
            emitChange();
            render();
        }
    }

    function openModal(modal) { if (modal) modal.hidden = false; }
    function closeModal(modal) { if (modal) modal.hidden = true; }

    function openCreateModal() {
        if (!canManage()) return;
        clearFormErrors();
        state.editingId = null;
        dom.form.reset();
        dom.idInput.value = '';
        dom.statusInput.value = 'Active';
        dom.availabilityInput.value = 'Available';
        dom.expInput.value = '1';
        setImagePreview('', 'Guide');
        renderCheckboxGroup(dom.languagesGroup, BASE_LANGUAGES, ['Amharic', 'English'], 'languages');
        renderCheckboxGroup(dom.specialtiesGroup, BASE_SPECIALTIES, [], 'specialties');
        updateGroupCounts();
        if (dom.bioCount) dom.bioCount.textContent = '0 / 1000';
        dom.formEyebrow.textContent = 'Tour Guides API';
        dom.formTitle.textContent = 'Add Tour Guide';
        dom.saveBtn.textContent = 'Create Guide';
        openModal(dom.formModal);
        dom.nameInput.focus();
    }

    async function openEditModal(id) {
        if (!canManage()) return;
        clearFormErrors();
        try {
            const res = await api.get(`/guides/${encodeURIComponent(id)}`);
            const rec = mapFromApi(res.data.guide);
            state.editingId = rec.id;
            dom.idInput.value = rec.id;
            dom.nameInput.value = rec.fullName;
            dom.emailInput.value = rec.email;
            dom.phoneInput.value = rec.phone;
            dom.expInput.value = String(rec.yearsExperience);
            dom.statusInput.value = rec.status;
            dom.availabilityInput.value = rec.availability;
            dom.bioInput.value = rec.bio;
            dom.certsInput.value = rec.certifications;
            setImagePreview(rec.profileImage, rec.fullName);
            renderCheckboxGroup(dom.languagesGroup, BASE_LANGUAGES, rec.languages, 'languages');
            renderCheckboxGroup(dom.specialtiesGroup, BASE_SPECIALTIES, rec.specialties, 'specialties');
            updateGroupCounts();
            if (dom.bioCount) dom.bioCount.textContent = `${rec.bio.length} / 1000`;
            dom.formEyebrow.textContent = `Edit ${rec.id}`;
            dom.formTitle.textContent = 'Edit Tour Guide';
            dom.saveBtn.textContent = 'Save Changes';
            openModal(dom.formModal);
            dom.nameInput.focus();
        } catch (err) {
            notify('Error', api.firstErrorMessage(err, 'Could not load guide profile.'));
        }
    }

    async function openDetailModal(id) {
        try {
            const res = await api.get(`/guides/${encodeURIComponent(id)}`);
            const rec = mapFromApi(res.data.guide);
            state.detailId = rec.id;
            if (dom.detailAvatar) {
                dom.detailAvatar.innerHTML = rec.profileImage
                    ? `<img src="${esc(rec.profileImage)}" alt="${esc(rec.fullName)}">`
                    : `<span>${esc(initials(rec.fullName))}</span>`;
            }
            dom.detailStatus.textContent = rec.status;
            dom.detailStatus.className = `status-badge status-${rec.status.toLowerCase()}`;
            dom.detailAvailability.textContent = rec.availability;
            if (dom.detailAvailabilitySelect) {
                dom.detailAvailabilitySelect.value = rec.availability;
                dom.detailAvailabilitySelect.disabled = !canManage();
            }
            dom.detailName.textContent = rec.fullName;
            dom.detailEmail.textContent = rec.email;
            dom.detailPhone.textContent = rec.phone;
            dom.detailExperience.textContent = `${rec.yearsExperience} yr${rec.yearsExperience === 1 ? '' : 's'}`;
            dom.detailDateAdded.textContent = fmtDate(rec.dateAdded);
            dom.detailId.textContent = rec.id;
            dom.detailBio.textContent = rec.bio;
            dom.detailCertifications.textContent = rec.certifications || 'None listed';
            dom.detailLanguages.innerHTML = rec.languages.map((l) => `<span class="meta-chip">${esc(l)}</span>`).join('') || '<span class="field-hint">None</span>';
            dom.detailSpecialties.innerHTML = rec.specialties.map((s) => `<span class="meta-chip">${esc(s)}</span>`).join('') || '<span class="field-hint">None</span>';
            if (dom.detailAccountLink) {
                dom.detailAccountLink.textContent = rec.linkedUser
                    ? `Linked to ${rec.linkedUser.email} (${rec.linkedUser.status})`
                    : (rec.userId ? `Linked user ID: ${rec.userId}` : 'No staff login linked');
            }
            if (dom.detailEditBtn) {
                dom.detailEditBtn.dataset.guideId = rec.id;
                dom.detailEditBtn.hidden = !canManage();
            }
            if (dom.detailToggleStatusBtn) {
                dom.detailToggleStatusBtn.textContent = rec.status === 'Active' ? 'Set Inactive' : 'Set Active';
                dom.detailToggleStatusBtn.hidden = !canManage();
            }
            openModal(dom.detailModal);
        } catch (err) {
            notify('Error', api.firstErrorMessage(err, 'Guide not found.'));
        }
    }

    function openDeleteModal(id) {
        if (!canManage()) return;
        const rec = state.records.find((r) => r.id === id) || state.allRecords.find((r) => r.id === id);
        if (!rec) return;
        state.deletingId = rec.id;
        dom.deleteTargetName.textContent = rec.fullName;
        openModal(dom.deleteModal);
    }

    async function handleFormSubmit(ev) {
        ev.preventDefault();
        if (!canManage()) return;
        clearFormErrors();

        const languages = dom.languagesGroup
            ? Array.from(dom.languagesGroup.querySelectorAll('input:checked')).map((el) => el.value)
            : [];
        const specialties = dom.specialtiesGroup
            ? Array.from(dom.specialtiesGroup.querySelectorAll('input:checked')).map((el) => el.value)
            : [];

        const payload = {
            full_name: dom.nameInput.value.trim(),
            email: dom.emailInput.value.trim(),
            phone: dom.phoneInput.value.trim(),
            years_experience: Number(dom.expInput.value || 0),
            status: dom.statusInput.value,
            availability: dom.availabilityInput.value,
            bio: dom.bioInput.value.trim(),
            certifications: dom.certsInput.value.trim() || null,
            profile_image: dom.imageValueInput.value.trim() || null,
            languages,
            specialties
        };

        api.setButtonLoading(dom.saveBtn, true, state.editingId ? 'Saving...' : 'Creating...');
        try {
            if (state.editingId) {
                await api.put(`/guides/${encodeURIComponent(state.editingId)}`, payload);
                notify('Guide updated', `${payload.full_name} has been saved.`);
            } else {
                await api.post('/guides', payload);
                notify('Guide created', `${payload.full_name} has been added.`);
            }
            closeModal(dom.formModal);
            await fetchAllLookup();
            await loadList({ silent: true });
        } catch (err) {
            api.applyServerFieldErrors(err, {
                full_name: 'guideNameError',
                email: 'guideEmailError',
                phone: 'guidePhoneError',
                years_experience: 'guideExpError',
                bio: 'guideBioError',
                languages: 'guideLanguagesError',
                specialties: 'guideSpecialtiesError',
                profile_image: 'guideImageError'
            });
            notify(err.status === 409 ? 'Conflict' : 'Save failed', api.firstErrorMessage(err));
        } finally {
            api.setButtonLoading(dom.saveBtn, false);
        }
    }

    async function handleQuickAvailabilityChange() {
        if (!state.detailId || !canManage()) return;
        try {
            await api.put(`/guides/${encodeURIComponent(state.detailId)}`, {
                availability: dom.detailAvailabilitySelect.value
            });
            dom.detailAvailability.textContent = dom.detailAvailabilitySelect.value;
            notify('Availability updated', `Guide marked ${dom.detailAvailabilitySelect.value}.`);
            await fetchAllLookup();
            await loadList({ silent: true });
        } catch (err) {
            notify('Update failed', api.firstErrorMessage(err));
        }
    }

    async function handleQuickStatusToggle() {
        if (!state.detailId || !canManage()) return;
        const current = dom.detailStatus.textContent.trim();
        const next = current === 'Active' ? 'Inactive' : 'Active';
        try {
            await api.put(`/guides/${encodeURIComponent(state.detailId)}`, { status: next });
            dom.detailStatus.textContent = next;
            dom.detailStatus.className = `status-badge status-${next.toLowerCase()}`;
            dom.detailToggleStatusBtn.textContent = next === 'Active' ? 'Set Inactive' : 'Set Active';
            notify('Status updated', `Guide status changed to ${next}.`);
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
            await api.delete(`/guides/${encodeURIComponent(state.deletingId)}`);
            notify('Guide deleted', 'The guide profile was removed (linked staff user, if any, was preserved).');
            state.deletingId = null;
            closeModal(dom.deleteModal);
            await fetchAllLookup();
            await loadList({ silent: true });
        } catch (err) {
            closeModal(dom.deleteModal);
            notify(err.status === 409 ? 'Cannot delete guide' : 'Delete failed', api.firstErrorMessage(err));
        } finally {
            api.setButtonLoading(dom.confirmDeleteBtn, false);
        }
    }

    function renderPagination() {
        const p = state.pagination;
        if (!p || p.total <= 0) return '';
        return `
            <div class="api-pagination-bar">
                <span>Page <strong>${p.page}</strong> of <strong>${Math.max(1, p.total_pages)}</strong> &middot; ${p.total} total guide${p.total === 1 ? '' : 's'}</span>
                <div class="api-pagination-actions">
                    <button type="button" class="btn btn-secondary btn-sm" data-guide-page="${p.page - 1}" ${p.has_prev ? '' : 'disabled'}>Previous</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-guide-page="${p.page + 1}" ${p.has_next ? '' : 'disabled'}>Next</button>
                </div>
            </div>
        `;
    }

    function render() {
        if (!dom.root) return;
        const stats = getStats();
        let bodyHtml = '';

        if (state.loading) {
            bodyHtml = api.renderLoading('Loading tour guides from the REST API...');
        } else if (state.error) {
            bodyHtml = api.renderError(state.error, 'data-guide-action="retry"');
        } else if (!state.records.length) {
            bodyHtml = api.renderEmpty('No tour guides found', 'Add a guide profile or adjust your filters.');
        } else if (state.viewMode === 'table') {
            bodyHtml = `
                <div class="panel">
                    <div class="table-wrap">
                        <table class="data-table">
                            <thead>
                                <tr>
                                    <th>Guide</th>
                                    <th>Languages</th>
                                    <th>Exp.</th>
                                    <th>Availability</th>
                                    <th>Status</th>
                                    <th class="text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${state.records.map((rec) => `
                                    <tr>
                                        <td>
                                            <div class="table-primary-cell">
                                                ${rec.profileImage ? `<img class="table-thumb" src="${esc(rec.profileImage)}" alt="${esc(rec.fullName)}">` : `<span class="avatar-sm">${esc(initials(rec.fullName))}</span>`}
                                                <div>
                                                    <strong>${esc(rec.fullName)}</strong>
                                                    <span class="table-sub">${esc(rec.email)}</span>
                                                </div>
                                            </div>
                                        </td>
                                        <td>${esc(rec.languages.join(', '))}</td>
                                        <td>${rec.yearsExperience} yr${rec.yearsExperience === 1 ? '' : 's'}</td>
                                        <td>${esc(rec.availability)}</td>
                                        <td><span class="status-badge status-${esc(rec.status.toLowerCase())}">${esc(rec.status)}</span></td>
                                        <td class="text-right">
                                            <div class="row-actions">
                                                <button type="button" class="icon-action-btn" data-guide-action="view" data-guide-id="${esc(rec.id)}" title="View">${iconSvg('eye')}</button>
                                                ${canManage() ? `
                                                    <button type="button" class="icon-action-btn" data-guide-action="assign" data-guide-id="${esc(rec.id)}" title="Assign Tour Package">${iconSvg('schedules')}</button>
                                                    <button type="button" class="icon-action-btn" data-guide-action="edit" data-guide-id="${esc(rec.id)}" title="Edit">${iconSvg('edit')}</button>
                                                    <button type="button" class="icon-action-btn danger" data-guide-action="delete" data-guide-id="${esc(rec.id)}" title="Delete">${iconSvg('trash')}</button>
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
                                ${rec.profileImage
                                    ? `<img src="${esc(rec.profileImage)}" alt="${esc(rec.fullName)}" loading="lazy">`
                                    : `<div class="guide-card-fallback">${esc(initials(rec.fullName))}</div>`}
                                <span class="status-badge status-${esc(rec.status.toLowerCase())}">${esc(rec.status)}</span>
                            </div>
                            <div class="dest-mgmt-body">
                                <div class="dest-mgmt-meta">${esc(rec.availability)} &middot; ${rec.yearsExperience} yrs &middot; ${rec.scheduleCount} sched.</div>
                                <h3>${esc(rec.fullName)}</h3>
                                <p class="dest-mgmt-city">${esc(rec.languages.join(', ') || 'No languages listed')}</p>
                                <p class="dest-mgmt-desc">${esc(rec.specialties.join(' · ') || rec.bio)}</p>
                                <div class="dest-mgmt-actions">
                                    <button type="button" class="btn btn-secondary btn-sm" data-guide-action="view" data-guide-id="${esc(rec.id)}">View</button>
                                    ${canManage() ? `
                                        <button type="button" class="btn btn-primary btn-sm" data-guide-action="assign" data-guide-id="${esc(rec.id)}">Assign Tour</button>
                                        <button type="button" class="btn btn-secondary btn-sm" data-guide-action="edit" data-guide-id="${esc(rec.id)}">Edit</button>
                                        <button type="button" class="btn btn-danger btn-sm" data-guide-action="delete" data-guide-id="${esc(rec.id)}">Delete</button>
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
                    <h1 class="page-title">Tour Guides</h1>
                    <p class="page-subtitle">Manage licensed Ethiopian tour guide profiles, specialties, and availability.</p>
                </div>
                <div class="page-actions">
                    <button type="button" class="btn btn-secondary" data-guide-action="retry">${iconSvg('rotateCcw')} Refresh</button>
                    ${canManage() ? `<button type="button" class="btn btn-primary" data-guide-action="create">${iconSvg('plus')} Add Guide</button>` : ''}
                </div>
            </div>

            <div class="stats-grid stats-grid-4">
                <div class="stat-card"><div class="stat-icon accent-primary">${iconSvg('guides')}</div><div class="stat-body"><span class="stat-label">Total Guides</span><strong class="stat-value">${stats.total}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-primary">${iconSvg('checkCircle')}</div><div class="stat-body"><span class="stat-label">Active</span><strong class="stat-value">${stats.active}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-gold">${iconSvg('userCheck')}</div><div class="stat-body"><span class="stat-label">Available</span><strong class="stat-value">${stats.available}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-gold">${iconSvg('pauseCircle')}</div><div class="stat-body"><span class="stat-label">Inactive</span><strong class="stat-value">${stats.inactive}</strong></div></div>
            </div>

            <div class="toolbar-panel">
                <div class="toolbar-search">
                    ${iconSvg('search')}
                    <input type="search" id="guideSearchInput" class="form-control" placeholder="Search by name or email..." value="${esc(state.searchQuery)}">
                </div>
                <div class="toolbar-filters">
                    <select id="guideStatusFilter" class="form-control">
                        <option value="">All Statuses</option>
                        <option value="Active" ${state.statusFilter === 'Active' ? 'selected' : ''}>Active</option>
                        <option value="Inactive" ${state.statusFilter === 'Inactive' ? 'selected' : ''}>Inactive</option>
                    </select>
                    <select id="guideAvailFilter" class="form-control">
                        <option value="">All Availability</option>
                        <option value="Available" ${state.availabilityFilter === 'Available' ? 'selected' : ''}>Available</option>
                        <option value="On Tour" ${state.availabilityFilter === 'On Tour' ? 'selected' : ''}>On Tour</option>
                        <option value="Unavailable" ${state.availabilityFilter === 'Unavailable' ? 'selected' : ''}>Unavailable</option>
                    </select>
                    <select id="guideLangFilter" class="form-control">
                        <option value="">All Languages</option>
                        ${BASE_LANGUAGES.map((l) => `<option value="${esc(l)}" ${state.languageFilter === l ? 'selected' : ''}>${esc(l)}</option>`).join('')}
                    </select>
                    <button type="button" class="btn btn-secondary btn-sm" data-guide-action="clear-filters">Clear</button>
                    <div class="view-toggle">
                        <button type="button" class="view-toggle-btn${state.viewMode === 'grid' ? ' active' : ''}" data-guide-view="grid">${iconSvg('grid')}</button>
                        <button type="button" class="view-toggle-btn${state.viewMode === 'table' ? ' active' : ''}" data-guide-view="table">${iconSvg('list')}</button>
                    </div>
                </div>
            </div>
            ${bodyHtml}
        `;
    }

    function bindEvents() {
        if (!dom.root) return;
        dom.root.addEventListener('click', (ev) => {
            const pageBtn = ev.target.closest('[data-guide-page]');
            if (pageBtn && !pageBtn.disabled) {
                state.pagination.page = Number(pageBtn.dataset.guidePage) || 1;
                loadList();
                return;
            }
            const viewBtn = ev.target.closest('[data-guide-view]');
            if (viewBtn) {
                saveViewMode(viewBtn.dataset.guideView);
                render();
                return;
            }
            const btn = ev.target.closest('[data-guide-action]');
            if (!btn) return;
            const action = btn.dataset.guideAction;
            const id = btn.dataset.guideId;
            if (action === 'create') openCreateModal();
            else if (action === 'assign' && id && window.TourSchedulesModule) {
                window.TourSchedulesModule.openCreateModal({ guideId: id });
            }
            else if (action === 'view' && id) openDetailModal(id);
            else if (action === 'edit' && id) openEditModal(id);
            else if (action === 'delete' && id) openDeleteModal(id);
            else if (action === 'retry') loadList();
            else if (action === 'clear-filters') {
                state.searchQuery = '';
                state.statusFilter = '';
                state.availabilityFilter = '';
                state.languageFilter = '';
                state.specialtyFilter = '';
                state.pagination.page = 1;
                loadList();
            }
        });
        dom.root.addEventListener('input', (ev) => {
            if (ev.target && ev.target.id === 'guideSearchInput') {
                state.searchQuery = ev.target.value.trim();
                state.pagination.page = 1;
                clearTimeout(state.searchTimer);
                state.searchTimer = setTimeout(() => loadList(), 250);
            }
        });
        dom.root.addEventListener('change', (ev) => {
            if (ev.target.id === 'guideStatusFilter') { state.statusFilter = ev.target.value; state.pagination.page = 1; loadList(); }
            else if (ev.target.id === 'guideAvailFilter') { state.availabilityFilter = ev.target.value; state.pagination.page = 1; loadList(); }
            else if (ev.target.id === 'guideLangFilter') { state.languageFilter = ev.target.value; state.pagination.page = 1; loadList(); }
        });
        document.querySelectorAll('[data-guide-modal-close]').forEach((el) => {
            el.addEventListener('click', () => closeModal(document.getElementById(el.dataset.guideModalClose)));
        });
        if (dom.presetThumbs) {
            dom.presetThumbs.addEventListener('click', (ev) => {
                const btn = ev.target.closest('[data-guide-preset]');
                if (btn) setImagePreview(btn.dataset.guidePreset, dom.nameInput.value);
            });
        }
        if (dom.clearImageBtn) {
            dom.clearImageBtn.addEventListener('click', () => setImagePreview('', dom.nameInput.value));
        }
        if (dom.bioInput && dom.bioCount) {
            dom.bioInput.addEventListener('input', () => {
                dom.bioCount.textContent = `${dom.bioInput.value.length} / 1000`;
            });
        }
        if (dom.languagesGroup) dom.languagesGroup.addEventListener('change', updateGroupCounts);
        if (dom.specialtiesGroup) dom.specialtiesGroup.addEventListener('change', updateGroupCounts);
        if (dom.detailAvailabilitySelect) dom.detailAvailabilitySelect.addEventListener('change', handleQuickAvailabilityChange);
        if (dom.detailToggleStatusBtn) dom.detailToggleStatusBtn.addEventListener('click', handleQuickStatusToggle);
        if (dom.detailEditBtn) {
            dom.detailEditBtn.addEventListener('click', () => {
                const id = dom.detailEditBtn.dataset.guideId;
                closeModal(dom.detailModal);
                if (id) openEditModal(id);
            });
        }
        if (dom.form) dom.form.addEventListener('submit', handleFormSubmit);
        if (dom.confirmDeleteBtn) dom.confirmDeleteBtn.addEventListener('click', handleDeleteConfirm);
    }

    let bound = false;

    window.TourGuidesModule = {
        init(options) {
            if (options) {
                state.onDataChange = options.onDataChange || null;
                state.showToast = options.showToast || null;
                state.navigateToDashboard = options.navigateToDashboard || null;
            }
            loadViewMode();
            populatePresetPortraits();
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
        getByUserId(userId) {
            return (state.allRecords.find((r) => r.userId === userId) || state.records.find((r) => r.userId === userId)) || null;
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
