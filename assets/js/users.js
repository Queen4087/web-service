/* ==========================================================================
   GROUP 5 TOUR MANAGEMENT — STAFF USER MANAGEMENT MODULE (MILESTONE 8)
   Persisted in localStorage (`g5-users-v1`).
   SECURITY NOTE: Demo prototype only — NO real passwords stored in plaintext.
   Links Tour Guide user accounts to existing guide profiles via `guide.userId`.
   ========================================================================== */

(function () {
    'use strict';

    const data = window.TOUR_DATA;
    const auth = window.AuthModule;
    if (!data || !auth) return;

    const STORAGE_KEY = 'g5-users-v1';
    const VALID_ROLES = ['Admin', 'Manager', 'Tour Guide'];
    const VALID_STATUS = ['Active', 'Inactive'];
    const DEFAULT_DEMO_PASSPHRASE = 'Demo@2026';

    const state = {
        records: [],
        searchQuery: '',
        roleFilter: 'all',
        statusFilter: 'all',
        editingId: null,
        activeModalId: null,
        lastFocusedEl: null,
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
        passHint: document.getElementById('usrPassHint')
    };

    function escapeHtml(val) {
        return String(val)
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

    function todayIso() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function fmtDate(iso) {
        if (!iso) return '—';
        const parts = String(iso).split('-').map(Number);
        if (parts.length !== 3 || parts.some(Number.isNaN)) return iso;
        return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(
            new Date(parts[0], parts[1] - 1, parts[2])
        );
    }

    function generateId() {
        const suffix = Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 4);
        return `usr-${suffix}`;
    }

    function roleBadgeClass(role) {
        if (role === 'Admin') return 'role-badge-admin';
        if (role === 'Manager') return 'role-badge-manager';
        return 'role-badge-guide';
    }

    function isValidUser(item) {
        return item && typeof item === 'object' && typeof item.id === 'string' && typeof item.email === 'string';
    }

    function normalizeUser(item) {
        return {
            id: String(item.id).trim(),
            fullName: String(item.fullName || '').trim(),
            email: String(item.email).trim().toLowerCase(),
            role: VALID_ROLES.includes(item.role) ? item.role : 'Tour Guide',
            status: VALID_STATUS.includes(item.status) ? item.status : 'Active',
            guideId: item.guideId ? String(item.guideId).trim() : null,
            demoAuthToken: typeof item.demoAuthToken === 'string' && item.demoAuthToken
                ? item.demoAuthToken
                : auth.computeDemoToken(DEFAULT_DEMO_PASSPHRASE),
            createdDate: typeof item.createdDate === 'string' && item.createdDate ? item.createdDate : todayIso()
        };
    }

    function syncAllGuideLinks() {
        if (!window.TourGuidesModule || typeof window.TourGuidesModule.linkUser !== 'function') return;
        state.records.forEach((u) => {
            if (u.role === 'Tour Guide' && u.guideId) {
                window.TourGuidesModule.linkUser(u.guideId, u.id);
            }
        });
    }

    function loadRecords() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw !== null) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && parsed.every(isValidUser)) {
                    state.records = parsed.map(normalizeUser);
                    return;
                }
            }
        } catch (err) {
            /* Fall back safely */
        }
        state.records = (data.staffUserRecords || []).map(normalizeUser);
        saveRecords();
    }

    function saveRecords() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state.records));
        } catch (err) {
            notify('Storage Error', 'Could not save staff users to localStorage.');
        }
        if (typeof state.onDataChange === 'function') {
            state.onDataChange(getStats());
        }
    }

    function getStats() {
        const total = state.records.length;
        const active = state.records.filter((u) => u.status === 'Active').length;
        const admins = state.records.filter((u) => u.role === 'Admin').length;
        const managers = state.records.filter((u) => u.role === 'Manager').length;
        const guides = state.records.filter((u) => u.role === 'Tour Guide').length;
        return { total, active, admins, managers, guides };
    }

    function getFilteredRecords() {
        const q = state.searchQuery.trim().toLowerCase();
        return state.records.filter((u) => {
            if (state.roleFilter !== 'all' && u.role !== state.roleFilter) return false;
            if (state.statusFilter !== 'all' && u.status !== state.statusFilter) return false;
            if (!q) return true;
            return u.fullName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || u.id.toLowerCase().includes(q);
        });
    }

    function buildPageShell() {
        if (!dom.root) return;
        dom.root.innerHTML = `
            <header class="page-header-card">
                <div class="page-header-copy">
                    <nav class="inline-breadcrumb" aria-label="User Management Breadcrumb">
                        <button type="button" class="crumb-link" data-usr-home>Dashboard</button>
                        <span class="breadcrumb-sep" aria-hidden="true">/</span>
                        <span class="breadcrumb-current" aria-current="page">User Management</span>
                    </nav>
                    <div class="page-title-row">
                        <h1 class="welcome-title page-title">User Management</h1>
                        <span class="count-pill" id="usrHeaderCount">0 users</span>
                    </div>
                    <p class="welcome-subtitle">
                        Administer staff accounts, assign RBAC roles, activate/deactivate logins, and link Tour Guide accounts without duplicating profiles.
                    </p>
                </div>

                <div class="page-header-actions">
                    <button type="button" class="btn btn-primary" id="usrAddBtn">
                        ${iconSvg('plus')}
                        <span>Add Staff User</span>
                    </button>
                </div>
            </header>

            <section class="stats-grid" id="usrStatsGrid" aria-label="Staff User Statistics"></section>

            <div class="prototype-strip" role="note">
                <span class="prototype-strip-dot" aria-hidden="true"></span>
                <p>
                    <strong>Admin-Only Demo RBAC:</strong> Stored in <code>g5-users-v1</code> without plaintext passwords (non-cryptographic demo tokens only).
                    Production authentication must use PHP <code>password_hash()</code> / <code>password_verify()</code>.
                </p>
            </div>

            <section class="card dest-manager-card" aria-label="Staff Users Directory">
                <div class="guide-toolbar">
                    <label class="dest-search-field" for="usrSearchInput">
                        ${iconSvg('search')}
                        <input type="search" id="usrSearchInput" placeholder="Search by name, email, or user ID..." autocomplete="off">
                    </label>

                    <div class="dest-filters">
                        <select id="usrRoleFilter" class="filter-select" aria-label="Filter by role">
                            <option value="all">All Roles</option>
                            <option value="Admin">Admin</option>
                            <option value="Manager">Manager</option>
                            <option value="Tour Guide">Tour Guide</option>
                        </select>

                        <select id="usrStatusFilter" class="filter-select" aria-label="Filter by status">
                            <option value="all">All Statuses</option>
                            <option value="Active">Active</option>
                            <option value="Inactive">Inactive</option>
                        </select>
                    </div>
                </div>

                <div id="usrTableContainer"></div>
            </section>
        `;

        bindPageEvents();
    }

    function renderStatsCards() {
        const s = getStats();
        const countEl = document.getElementById('usrHeaderCount');
        const gridEl = document.getElementById('usrStatsGrid');
        if (countEl) countEl.textContent = `${s.total} staff user${s.total === 1 ? '' : 's'}`;
        if (!gridEl) return;

        const cards = [
            { label: 'Total Staff Users', value: s.total, note: 'Accounts in g5-users-v1', icon: 'users', accent: 'primary' },
            { label: 'Active Accounts', value: s.active, note: `${s.total - s.active} deactivated`, icon: 'checkCircle', accent: 'gold' },
            { label: 'Admins & Managers', value: s.admins + s.managers, note: `${s.admins} admin · ${s.managers} manager`, icon: 'userCheck', accent: 'primary' },
            { label: 'Guide Accounts', value: s.guides, note: 'Linked via guide userId', icon: 'guides', accent: 'gold' }
        ];

        gridEl.innerHTML = cards
            .map(
                (c) => `
                    <article class="stat-card${c.accent === 'gold' ? ' accent-gold' : ''}">
                        <div class="stat-top">
                            <span class="stat-label">${escapeHtml(c.label)}</span>
                            <span class="stat-icon">${iconSvg(c.icon)}</span>
                        </div>
                        <div class="stat-value">${c.value}</div>
                        <div class="stat-footer"><span class="stat-comparison">${escapeHtml(c.note)}</span></div>
                    </article>
                `
            )
            .join('');
    }

    function renderTable() {
        const container = document.getElementById('usrTableContainer');
        if (!container) return;

        const rows = getFilteredRecords();
        const currentUser = auth.getCurrentUser();

        if (!rows.length) {
            container.innerHTML = '<div class="empty-state dest-empty"><h3>No matching staff accounts</h3><p>Try broadening your search or role filter.</p></div>';
            return;
        }

        container.innerHTML = `
            <div class="table-wrap">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th scope="col">User</th>
                            <th scope="col">Role</th>
                            <th scope="col">Linked Guide Profile</th>
                            <th scope="col">Created</th>
                            <th scope="col">Status</th>
                            <th scope="col" class="col-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rows
                            .map((u) => {
                                const isSelf = currentUser && currentUser.id === u.id;
                                const guide = u.guideId && window.TourGuidesModule
                                    ? window.TourGuidesModule.getById(u.guideId)
                                    : null;
                                const guideCell = u.role === 'Tour Guide'
                                    ? (guide
                                        ? `<span class="dest-ref-chip">${escapeHtml(guide.fullName)}</span>`
                                        : '<span class="dest-ref-chip dest-ref-deleted">Unlinked</span>')
                                    : '<span class="customer-origin">—</span>';
                                return `
                                    <tr>
                                        <td>
                                            <div class="customer-cell">
                                                <span class="customer-name">${escapeHtml(u.fullName)}${isSelf ? ' <small class="demo-inline">(You)</small>' : ''}</span>
                                                <span class="customer-origin">${escapeHtml(u.email)} &middot; ${escapeHtml(u.id)}</span>
                                            </div>
                                        </td>
                                        <td><span class="guide-tag ${roleBadgeClass(u.role)}">${escapeHtml(u.role)}</span></td>
                                        <td>${guideCell}</td>
                                        <td>${escapeHtml(fmtDate(u.createdDate))}</td>
                                        <td>
                                            <button
                                                type="button"
                                                class="status-badge status-toggle-pill ${u.status === 'Active' ? 'status-confirmed' : 'status-inactive'}"
                                                data-usr-action="toggle"
                                                data-id="${escapeHtml(u.id)}"
                                                ${isSelf ? 'disabled title="Cannot deactivate your own active session"' : 'title="Click to activate/deactivate"'}
                                            >${escapeHtml(u.status)}</button>
                                        </td>
                                        <td class="col-right">
                                            <div class="table-actions">
                                                <button type="button" class="table-action-btn" data-usr-action="edit" data-id="${escapeHtml(u.id)}" title="Edit user" aria-label="Edit ${escapeHtml(u.fullName)}">
                                                    ${iconSvg('edit')}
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

    function render() {
        if (!dom.root) return;
        if (!dom.root.querySelector('#usrTableContainer')) buildPageShell();
        renderStatsCards();
        renderTable();
    }

    function populateGuideLinkSelect(selectedGuideId) {
        const guides = window.TourGuidesModule ? window.TourGuidesModule.getRecords() : [];
        dom.guideLinkSelect.innerHTML =
            '<option value="">Not linked yet</option>' +
            guides
                .map(
                    (g) =>
                        `<option value="${escapeHtml(g.id)}"${g.id === selectedGuideId ? ' selected' : ''}>${escapeHtml(g.fullName)} (${escapeHtml(g.email)})</option>`
                )
                .join('');
    }

    function openModal() {
        dom.formModal.hidden = false;
        state.activeModalId = dom.formModal.id;
        document.body.classList.add('modal-open');
        window.requestAnimationFrame(() => dom.nameInput.focus());
    }

    function closeModal() {
        dom.formModal.hidden = true;
        state.activeModalId = null;
        document.body.classList.remove('modal-open');
    }

    function openAddModal() {
        if (!auth.hasPermission('manage_users')) {
            notify('Access Denied', 'Only Administrators can manage staff user accounts.');
            return;
        }
        state.editingId = null;
        dom.form.reset();
        clearErrors();
        dom.idInput.value = '';
        dom.formEyebrow.textContent = 'New Staff Account';
        dom.formTitle.textContent = 'Add Staff User';
        dom.saveBtn.textContent = 'Create Account';
        dom.roleSelect.value = 'Manager';
        dom.statusSelect.value = 'Active';
        dom.passHint.textContent = `Optional for demo. Leave blank to use default classroom passphrase (${DEFAULT_DEMO_PASSPHRASE}).`;
        toggleGuideLinkVisibility();
        populateGuideLinkSelect('');
        openModal();
    }

    function openEditModal(id) {
        if (!auth.hasPermission('manage_users')) {
            notify('Access Denied', 'Only Administrators can edit staff user accounts.');
            return;
        }
        const u = state.records.find((r) => r.id === id);
        if (!u) return;

        state.editingId = u.id;
        dom.form.reset();
        clearErrors();
        dom.idInput.value = u.id;
        dom.formEyebrow.textContent = `Edit ${u.id}`;
        dom.formTitle.textContent = `Update ${u.fullName}`;
        dom.saveBtn.textContent = 'Save Changes';

        dom.nameInput.value = u.fullName;
        dom.emailInput.value = u.email;
        dom.roleSelect.value = u.role;
        dom.statusSelect.value = u.status;
        dom.passHint.textContent = 'Leave blank to keep existing demo login token.';
        toggleGuideLinkVisibility();
        populateGuideLinkSelect(u.guideId || '');
        openModal();
    }

    function toggleGuideLinkVisibility() {
        dom.guideLinkGroup.hidden = dom.roleSelect.value !== 'Tour Guide';
    }

    function clearErrors() {
        ['usrNameError', 'usrEmailError', 'usrRoleError'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.textContent = '';
        });
    }

    function handleSubmit(e) {
        e.preventDefault();
        if (!auth.hasPermission('manage_users')) return;
        clearErrors();

        const fullName = dom.nameInput.value.trim();
        const email = dom.emailInput.value.trim().toLowerCase();
        const role = VALID_ROLES.includes(dom.roleSelect.value) ? dom.roleSelect.value : 'Manager';
        const status = VALID_STATUS.includes(dom.statusSelect.value) ? dom.statusSelect.value : 'Active';
        const guideId = role === 'Tour Guide' ? (dom.guideLinkSelect.value || null) : null;
        const pass = dom.passInput.value;
        const currentUser = auth.getCurrentUser();

        if (fullName.length < 3) {
            document.getElementById('usrNameError').textContent = 'Enter full name (at least 3 characters).';
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
            document.getElementById('usrEmailError').textContent = 'Enter a valid email address.';
            return;
        }
        if (state.records.some((u) => u.email === email && u.id !== state.editingId)) {
            document.getElementById('usrEmailError').textContent = 'Another staff account already uses this email.';
            return;
        }
        if (currentUser && state.editingId === currentUser.id && (role !== 'Admin' || status !== 'Active')) {
            document.getElementById('usrRoleError').textContent = 'You cannot demote or deactivate your own active Admin account.';
            return;
        }

        if (state.editingId) {
            const idx = state.records.findIndex((u) => u.id === state.editingId);
            if (idx !== -1) {
                const prev = state.records[idx];
                const updated = {
                    ...prev,
                    fullName,
                    email,
                    role,
                    status,
                    guideId,
                    demoAuthToken: pass ? auth.computeDemoToken(pass) : prev.demoAuthToken
                };
                state.records[idx] = updated;
                if (window.TourGuidesModule) {
                    if (prev.guideId && prev.guideId !== guideId) {
                        window.TourGuidesModule.unlinkUser(updated.id);
                    }
                    if (guideId) {
                        window.TourGuidesModule.linkUser(guideId, updated.id);
                    }
                }
                saveRecords();
                closeModal();
                render();
                notify('User Updated', `${fullName} (${role}) updated in g5-users-v1.`);
            }
        } else {
            const newUser = {
                id: generateId(),
                fullName,
                email,
                role,
                status,
                guideId,
                demoAuthToken: auth.computeDemoToken(pass || DEFAULT_DEMO_PASSPHRASE),
                createdDate: todayIso()
            };
            state.records.unshift(newUser);
            if (guideId && window.TourGuidesModule) {
                window.TourGuidesModule.linkUser(guideId, newUser.id);
            }
            saveRecords();
            closeModal();
            render();
            notify('User Created', `${fullName} added as ${role} in g5-users-v1.`);
        }
    }

    function toggleStatus(id) {
        if (!auth.hasPermission('manage_users')) return;
        const currentUser = auth.getCurrentUser();
        if (currentUser && currentUser.id === id) {
            notify('Action Blocked', 'You cannot deactivate your own active Admin session.');
            return;
        }
        const user = state.records.find((u) => u.id === id);
        if (!user) return;
        user.status = user.status === 'Active' ? 'Inactive' : 'Active';
        saveRecords();
        render();
        notify('Account Status Updated', `${user.fullName} is now ${user.status}.`);
    }

    function bindPageEvents() {
        const addBtn = document.getElementById('usrAddBtn');
        const searchInput = document.getElementById('usrSearchInput');
        const roleFilter = document.getElementById('usrRoleFilter');
        const statusFilter = document.getElementById('usrStatusFilter');

        if (addBtn) addBtn.addEventListener('click', openAddModal);
        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                state.searchQuery = e.target.value;
                renderTable();
            });
        }
        if (roleFilter) {
            roleFilter.addEventListener('change', (e) => {
                state.roleFilter = e.target.value;
                renderTable();
            });
        }
        if (statusFilter) {
            statusFilter.addEventListener('change', (e) => {
                state.statusFilter = e.target.value;
                renderTable();
            });
        }

        dom.root.addEventListener('click', (e) => {
            if (e.target.closest('[data-usr-home]')) {
                if (typeof state.navigateToDashboard === 'function') state.navigateToDashboard();
                return;
            }
            const btn = e.target.closest('[data-usr-action]');
            if (!btn) return;
            const action = btn.getAttribute('data-usr-action');
            const id = btn.getAttribute('data-id');
            if (action === 'edit') openEditModal(id);
            else if (action === 'toggle') toggleStatus(id);
        });
    }

    function bindModalEvents() {
        document.querySelectorAll('[data-usr-modal-close]').forEach((btn) => {
            btn.addEventListener('click', closeModal);
        });
        dom.formModal.addEventListener('click', (e) => {
            if (e.target === dom.formModal) closeModal();
        });
        dom.roleSelect.addEventListener('change', toggleGuideLinkVisibility);
        dom.form.addEventListener('submit', handleSubmit);

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && state.activeModalId) {
                e.preventDefault();
                e.stopPropagation();
                closeModal();
            }
        });
    }

    window.UsersModule = {
        init(options) {
            if (options) {
                state.onDataChange = options.onDataChange || null;
                state.showToast = options.showToast || null;
                state.navigateToDashboard = options.navigateToDashboard || null;
            }
            loadRecords();
            syncAllGuideLinks();
            bindModalEvents();
            if (typeof state.onDataChange === 'function') {
                state.onDataChange(getStats());
            }
        },
        render,
        getStats,
        openAddModal,
        hasOpenModal() {
            return Boolean(state.activeModalId);
        }
    };
})();
