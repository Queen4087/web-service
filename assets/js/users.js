/* ==========================================================================
   GROUP 5 TOUR MANAGEMENT — STAFF USER MANAGEMENT (API-INTEGRATED)
   Milestone 22A: Admin-only via `manage_users`, backed exclusively by /api/v1/users.
   Enforces backend password strength (>=8 chars, letter + number) & confirmation.
   Never retrieves, stores, or displays password hashes.
   ========================================================================== */

(function () {
    'use strict';

    const data = window.TOUR_DATA;
    const api = window.ApiClient;
    if (!data || !api) return;

    const state = {
        records: [],
        allRecords: [],
        guidesLookup: [],
        pagination: { page: 1, per_page: 10, total: 0, total_pages: 0, has_next: false, has_prev: false },
        searchQuery: '',
        roleFilter: '',
        statusFilter: '',
        sort: 'full_name',
        order: 'asc',
        loading: false,
        error: null,
        editingId: null,
        searchTimer: null,
        onDataChange: null,
        showToast: null,
        navigateToDashboard: null
    };

    const dom = {
        root: document.getElementById('usersView'),
        formModal: document.getElementById('userFormModal'),
        form: document.getElementById('userForm'),
        formEyebrow: document.getElementById('usrFormEyebrow'),
        formTitle: document.getElementById('usrFormModalTitle'),
        saveBtn: document.getElementById('usrSaveBtn'),
        idInput: document.getElementById('usrIdInput'),
        nameInput: document.getElementById('usrNameInput'),
        emailInput: document.getElementById('usrEmailInput'),
        roleSelect: document.getElementById('usrRoleSelect'),
        statusSelect: document.getElementById('usrStatusSelect'),
        guideLinkGroup: document.getElementById('usrGuideLinkGroup'),
        guideLinkSelect: document.getElementById('usrGuideLinkSelect'),
        passInput: document.getElementById('usrPassInput'),
        passConfirmInput: document.getElementById('usrPassConfirmInput'),
        passReqTag: document.getElementById('usrPassReqTag'),
        passConfirmReqTag: document.getElementById('usrPassConfirmReqTag'),
        passHint: document.getElementById('usrPassHint')
    };

    const esc = api.escapeHtml;

    function iconSvg(name) {
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${data.icons[name] || ''}</svg>`;
    }

    function notify(title, message) {
        if (typeof state.showToast === 'function') state.showToast(title, message);
    }

    function canManage() {
        return window.AuthModule ? window.AuthModule.hasPermission('manage_users') : false;
    }

    function roleBadgeClass(role) {
        if (role === 'Admin') return 'role-badge-admin';
        if (role === 'Manager') return 'role-badge-manager';
        return 'role-badge-guide';
    }

    function fmtDate(val) {
        if (!val) return '—';
        const d = new Date(String(val).replace(' ', 'T'));
        return Number.isNaN(d.getTime()) ? String(val).slice(0, 10) : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(d);
    }

    function mapFromApi(row) {
        return {
            id: String(row.id),
            fullName: String(row.full_name || ''),
            email: String(row.email || ''),
            role: String(row.role || ''),
            status: String(row.status || 'Active'),
            guideId: row.guide_id || null,
            guide: row.guide || null,
            recordedPaymentsCount: Number(row.recorded_payments_count || 0),
            createdDate: String(row.created_at || '').slice(0, 10)
        };
    }

    function getStats() {
        const list = state.allRecords.length ? state.allRecords : state.records;
        return {
            total: state.allRecords.length ? state.allRecords.length : state.pagination.total,
            active: list.filter((u) => u.status === 'Active').length,
            inactive: list.filter((u) => u.status === 'Inactive').length,
            guides: list.filter((u) => u.role === 'Tour Guide').length
        };
    }

    function emitChange() {
        if (typeof state.onDataChange === 'function') state.onDataChange(getStats());
    }

    async function ensureGuidesLookup() {
        const res = await api.get('/guides', { page: 1, per_page: 100, sort: 'full_name', order: 'asc' });
        state.guidesLookup = (res.data && res.data.items) || [];
        return state.guidesLookup;
    }

    async function fetchAllLookup() {
        if (!canManage()) return [];
        const res = await api.get('/users', { page: 1, per_page: 100, sort: 'full_name', order: 'asc' });
        state.allRecords = ((res.data && res.data.items) || []).map(mapFromApi);
        emitChange();
        return state.allRecords;
    }

    async function loadList(options) {
        if (!canManage()) {
            state.records = [];
            state.error = 'Forbidden: only Administrators may manage staff accounts.';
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
            const res = await api.get('/users', {
                page: state.pagination.page,
                per_page: state.pagination.per_page,
                search: state.searchQuery,
                role: state.roleFilter,
                status: state.statusFilter,
                sort: state.sort,
                order: state.order
            });
            const dataObj = res.data || {};
            state.records = (dataObj.items || []).map(mapFromApi);
            state.pagination = dataObj.pagination || state.pagination;
            if (!state.searchQuery && !state.roleFilter && !state.statusFilter && state.pagination.page === 1 && state.pagination.total <= 100) {
                state.allRecords = state.records.slice();
            } else {
                fetchAllLookup().catch(() => { /* ignore */ });
            }
            state.error = null;
        } catch (err) {
            state.error = api.firstErrorMessage(err, 'Failed to load staff users.');
            state.records = [];
        } finally {
            state.loading = false;
            emitChange();
            render();
        }
    }

    function openModal(modal) { if (modal) modal.hidden = false; }
    function closeModal(modal) { if (modal) modal.hidden = true; }

    function populateGuideDropdown(selectedGuideId, editingUserId) {
        if (!dom.guideLinkSelect) return;
        const opts = ['<option value="">Not linked to any guide profile</option>'];
        state.guidesLookup.forEach((g) => {
            const linkedElsewhere = g.user_id && g.user_id !== editingUserId;
            opts.push(
                `<option value="${esc(g.id)}" ${g.id === selectedGuideId ? 'selected' : ''} ${linkedElsewhere ? 'disabled' : ''}>${esc(g.full_name)}${linkedElsewhere ? ' (already linked)' : ''}</option>`
            );
        });
        dom.guideLinkSelect.innerHTML = opts.join('');
    }

    function syncGuideLinkVisibility() {
        if (!dom.guideLinkGroup || !dom.roleSelect) return;
        dom.guideLinkGroup.hidden = dom.roleSelect.value !== 'Tour Guide';
    }

    function clearFormErrors() {
        ['usrNameError', 'usrEmailError', 'usrRoleError', 'usrPassError', 'usrPassConfirmError'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.textContent = '';
        });
    }

    async function openCreateModal() {
        if (!canManage()) return;
        clearFormErrors();
        try {
            await ensureGuidesLookup();
        } catch (err) {
            notify('Warning', 'Could not load guide profiles list for optional linking.');
            state.guidesLookup = [];
        }
        state.editingId = null;
        dom.form.reset();
        dom.idInput.value = '';
        dom.roleSelect.value = 'Manager';
        dom.statusSelect.value = 'Active';
        dom.roleSelect.disabled = false;
        dom.statusSelect.disabled = false;
        dom.passInput.required = true;
        if (dom.passConfirmInput) dom.passConfirmInput.required = true;
        if (dom.passReqTag) dom.passReqTag.textContent = '*';
        if (dom.passConfirmReqTag) dom.passConfirmReqTag.textContent = '*';
        if (dom.passHint) dom.passHint.textContent = 'Required on create: at least 8 characters with both a letter and a number.';
        populateGuideDropdown('', null);
        syncGuideLinkVisibility();
        dom.formEyebrow.textContent = 'Users API (Admin Only)';
        dom.formTitle.textContent = 'Create Staff Account';
        dom.saveBtn.textContent = 'Create Account';
        openModal(dom.formModal);
        dom.nameInput.focus();
    }

    async function openEditModal(id) {
        if (!canManage()) return;
        clearFormErrors();
        try {
            const [, usrRes] = await Promise.all([
                ensureGuidesLookup().catch(() => []),
                api.get(`/users/${encodeURIComponent(id)}`)
            ]);
            const rec = mapFromApi(usrRes.data.user);
            const currentUser = window.AuthModule ? window.AuthModule.getCurrentUser() : null;
            const isSelf = currentUser && currentUser.id === rec.id;

            state.editingId = rec.id;
            dom.idInput.value = rec.id;
            dom.nameInput.value = rec.fullName;
            dom.emailInput.value = rec.email;
            dom.roleSelect.value = rec.role;
            dom.statusSelect.value = rec.status;
            dom.roleSelect.disabled = Boolean(isSelf);
            dom.statusSelect.disabled = Boolean(isSelf);
            dom.passInput.value = '';
            dom.passInput.required = false;
            if (dom.passConfirmInput) {
                dom.passConfirmInput.value = '';
                dom.passConfirmInput.required = false;
            }
            if (dom.passReqTag) dom.passReqTag.textContent = '(Optional)';
            if (dom.passConfirmReqTag) dom.passConfirmReqTag.textContent = '(Optional)';
            if (dom.passHint) {
                dom.passHint.textContent = isSelf
                    ? 'Leave password blank to keep current password. Self role-change and self-deactivation are blocked.'
                    : 'Leave both password fields blank to keep the existing password.';
            }
            populateGuideDropdown(rec.guideId || '', rec.id);
            syncGuideLinkVisibility();
            dom.formEyebrow.textContent = `Edit ${rec.id}`;
            dom.formTitle.textContent = 'Edit Staff Account';
            dom.saveBtn.textContent = 'Save Changes';
            openModal(dom.formModal);
            dom.nameInput.focus();
        } catch (err) {
            notify('Error', api.firstErrorMessage(err, 'Could not load staff account.'));
        }
    }

    function validatePasswordClient(pass, confirmPass, required) {
        let ok = true;
        const passErr = document.getElementById('usrPassError');
        const confErr = document.getElementById('usrPassConfirmError');
        if (!required && !pass && !confirmPass) return true;

        if (!pass || pass.length < 8 || !/[A-Za-z]/.test(pass) || !/\d/.test(pass)) {
            if (passErr) passErr.textContent = 'Password must be at least 8 characters and include a letter and a number.';
            ok = false;
        }
        if (pass !== confirmPass) {
            if (confErr) confErr.textContent = 'Password confirmation does not match password.';
            ok = false;
        }
        return ok;
    }

    async function handleFormSubmit(ev) {
        ev.preventDefault();
        if (!canManage()) return;
        clearFormErrors();

        const password = dom.passInput.value;
        const passwordConfirmation = dom.passConfirmInput ? dom.passConfirmInput.value : '';
        const isEdit = Boolean(state.editingId);

        if (!validatePasswordClient(password, passwordConfirmation, !isEdit)) {
            return;
        }

        const payload = {
            full_name: dom.nameInput.value.trim(),
            email: dom.emailInput.value.trim()
        };

        if (!dom.roleSelect.disabled) payload.role = dom.roleSelect.value;
        if (!dom.statusSelect.disabled) payload.status = dom.statusSelect.value;

        if (dom.roleSelect.value === 'Tour Guide' && dom.guideLinkSelect) {
            payload.guide_id = dom.guideLinkSelect.value || null;
        }

        if (password) {
            payload.password = password;
            payload.password_confirmation = passwordConfirmation;
        }

        api.setButtonLoading(dom.saveBtn, true, isEdit ? 'Saving...' : 'Creating...');
        try {
            if (isEdit) {
                await api.put(`/users/${encodeURIComponent(state.editingId)}`, payload);
                notify('Account updated', `${payload.full_name} saved.`);
            } else {
                await api.post('/users', payload);
                notify('Account created', `${payload.full_name} can now sign in with their password.`);
            }
            closeModal(dom.formModal);
            await fetchAllLookup();
            await loadList({ silent: true });
        } catch (err) {
            api.applyServerFieldErrors(err, {
                full_name: 'usrNameError',
                email: 'usrEmailError',
                role: 'usrRoleError',
                password: 'usrPassError',
                password_confirmation: 'usrPassConfirmError'
            });
            notify(err.status === 409 ? 'Account conflict' : 'Save failed', api.firstErrorMessage(err));
        } finally {
            api.setButtonLoading(dom.saveBtn, false);
        }
    }

    async function handleDeactivate(id) {
        if (!canManage()) return;
        const rec = state.records.find((u) => u.id === id) || state.allRecords.find((u) => u.id === id);
        if (!rec) return;

        const ok = await api.confirmAction({
            title: 'Deactivate Staff Account',
            message: `Deactivate ${rec.fullName} (${rec.email})? Historical payment and guide records are preserved, and this account will lose API access immediately.`,
            confirmLabel: 'Deactivate',
            danger: true
        });
        if (!ok) return;

        try {
            await api.delete(`/users/${encodeURIComponent(rec.id)}`);
            notify('Account deactivated', `${rec.fullName} is now Inactive.`);
            await fetchAllLookup();
            await loadList({ silent: true });
        } catch (err) {
            notify(err.status === 409 ? 'Action blocked' : 'Deactivation failed', api.firstErrorMessage(err));
        }
    }

    function renderPagination() {
        const p = state.pagination;
        if (!p || p.total <= 0) return '';
        return `
            <div class="api-pagination-bar">
                <span>Page <strong>${p.page}</strong> of <strong>${Math.max(1, p.total_pages)}</strong> &middot; ${p.total} staff account${p.total === 1 ? '' : 's'}</span>
                <div class="api-pagination-actions">
                    <button type="button" class="btn btn-secondary btn-sm" data-usr-page="${p.page - 1}" ${p.has_prev ? '' : 'disabled'}>Previous</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-usr-page="${p.page + 1}" ${p.has_next ? '' : 'disabled'}>Next</button>
                </div>
            </div>
        `;
    }

    function render() {
        if (!dom.root) return;
        const stats = getStats();
        const currentUser = window.AuthModule ? window.AuthModule.getCurrentUser() : null;
        let bodyHtml = '';

        if (state.loading) {
            bodyHtml = api.renderLoading('Loading staff accounts from the REST API...');
        } else if (state.error) {
            bodyHtml = api.renderError(state.error, 'data-usr-action="retry"');
        } else if (!state.records.length) {
            bodyHtml = api.renderEmpty('No staff accounts found', 'Adjust filters or create a new staff account.');
        } else {
            bodyHtml = `
                <div class="panel">
                    <div class="table-wrap">
                        <table class="data-table">
                            <thead>
                                <tr>
                                    <th>Staff Member</th>
                                    <th>Role</th>
                                    <th>Linked Guide</th>
                                    <th>Status</th>
                                    <th>Created</th>
                                    <th class="text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${state.records.map((rec) => {
                                    const isSelf = currentUser && currentUser.id === rec.id;
                                    return `
                                        <tr>
                                            <td>
                                                <strong>${esc(rec.fullName)}${isSelf ? ' <small>(You)</small>' : ''}</strong>
                                                <span class="table-sub">${esc(rec.email)}</span>
                                            </td>
                                            <td><span class="role-badge ${roleBadgeClass(rec.role)}">${esc(rec.role)}</span></td>
                                            <td>${rec.guide ? esc(rec.guide.full_name) : (rec.guideId ? esc(rec.guideId) : '—')}</td>
                                            <td><span class="status-badge status-${esc(rec.status.toLowerCase())}">${esc(rec.status)}</span></td>
                                            <td>${fmtDate(rec.createdDate)}</td>
                                            <td class="text-right">
                                                <div class="row-actions">
                                                    <button type="button" class="icon-action-btn" data-usr-action="edit" data-usr-id="${esc(rec.id)}" title="Edit">${iconSvg('edit')}</button>
                                                    ${!isSelf && rec.status === 'Active' ? `<button type="button" class="icon-action-btn danger" data-usr-action="deactivate" data-usr-id="${esc(rec.id)}" title="Deactivate account">${iconSvg('ban')}</button>` : ''}
                                                </div>
                                            </td>
                                        </tr>
                                    `;
                                }).join('')}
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
                    <span class="eyebrow">Administration &middot; <span class="api-status-chip is-live">Admin Only API</span></span>
                    <h1 class="page-title">User Management</h1>
                    <p class="page-subtitle">Manage staff logins, roles, password changes, and safe account deactivation.</p>
                </div>
                <div class="page-actions">
                    <button type="button" class="btn btn-secondary" data-usr-action="retry">${iconSvg('rotateCcw')} Refresh</button>
                    ${canManage() ? `<button type="button" class="btn btn-primary" data-usr-action="create">${iconSvg('plus')} Add Staff User</button>` : ''}
                </div>
            </div>

            <div class="stats-grid stats-grid-4">
                <div class="stat-card"><div class="stat-icon accent-primary">${iconSvg('users')}</div><div class="stat-body"><span class="stat-label">Total Staff</span><strong class="stat-value">${stats.total}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-primary">${iconSvg('checkCircle')}</div><div class="stat-body"><span class="stat-label">Active</span><strong class="stat-value">${stats.active}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-gold">${iconSvg('pauseCircle')}</div><div class="stat-body"><span class="stat-label">Inactive</span><strong class="stat-value">${stats.inactive}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-gold">${iconSvg('guides')}</div><div class="stat-body"><span class="stat-label">Guide Accounts</span><strong class="stat-value">${stats.guides}</strong></div></div>
            </div>

            <div class="toolbar-panel">
                <div class="toolbar-search">
                    ${iconSvg('search')}
                    <input type="search" id="usrSearchInput" class="form-control" placeholder="Search by name or email..." value="${esc(state.searchQuery)}">
                </div>
                <div class="toolbar-filters">
                    <select id="usrRoleFilter" class="form-control">
                        <option value="">All Roles</option>
                        <option value="Admin" ${state.roleFilter === 'Admin' ? 'selected' : ''}>Admin</option>
                        <option value="Manager" ${state.roleFilter === 'Manager' ? 'selected' : ''}>Manager</option>
                        <option value="Tour Guide" ${state.roleFilter === 'Tour Guide' ? 'selected' : ''}>Tour Guide</option>
                    </select>
                    <select id="usrStatusFilter" class="form-control">
                        <option value="">All Statuses</option>
                        <option value="Active" ${state.statusFilter === 'Active' ? 'selected' : ''}>Active</option>
                        <option value="Inactive" ${state.statusFilter === 'Inactive' ? 'selected' : ''}>Inactive</option>
                    </select>
                    <button type="button" class="btn btn-secondary btn-sm" data-usr-action="clear-filters">Clear</button>
                </div>
            </div>
            ${bodyHtml}
        `;
    }

    function bindEvents() {
        if (!dom.root) return;
        dom.root.addEventListener('click', (ev) => {
            const pageBtn = ev.target.closest('[data-usr-page]');
            if (pageBtn && !pageBtn.disabled) {
                state.pagination.page = Number(pageBtn.dataset.usrPage) || 1;
                loadList();
                return;
            }
            const btn = ev.target.closest('[data-usr-action]');
            if (!btn) return;
            const action = btn.dataset.usrAction;
            const id = btn.dataset.usrId;
            if (action === 'create') openCreateModal();
            else if (action === 'edit' && id) openEditModal(id);
            else if (action === 'deactivate' && id) handleDeactivate(id);
            else if (action === 'retry') loadList();
            else if (action === 'clear-filters') {
                state.searchQuery = '';
                state.roleFilter = '';
                state.statusFilter = '';
                state.pagination.page = 1;
                loadList();
            }
        });
        dom.root.addEventListener('input', (ev) => {
            if (ev.target && ev.target.id === 'usrSearchInput') {
                state.searchQuery = ev.target.value.trim();
                state.pagination.page = 1;
                clearTimeout(state.searchTimer);
                state.searchTimer = setTimeout(() => loadList(), 250);
            }
        });
        dom.root.addEventListener('change', (ev) => {
            if (ev.target.id === 'usrRoleFilter') { state.roleFilter = ev.target.value; state.pagination.page = 1; loadList(); }
            else if (ev.target.id === 'usrStatusFilter') { state.statusFilter = ev.target.value; state.pagination.page = 1; loadList(); }
        });
        document.querySelectorAll('[data-usr-modal-close]').forEach((el) => {
            el.addEventListener('click', () => closeModal(document.getElementById(el.dataset.usrModalClose)));
        });
        if (dom.roleSelect) dom.roleSelect.addEventListener('change', syncGuideLinkVisibility);
        if (dom.form) dom.form.addEventListener('submit', handleFormSubmit);
    }

    let bound = false;

    window.UsersModule = {
        init(options) {
            if (options) {
                state.onDataChange = options.onDataChange || null;
                state.showToast = options.showToast || null;
                state.navigateToDashboard = options.navigateToDashboard || null;
            }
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
        getStats
    };
})();
