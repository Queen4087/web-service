/* ==========================================================================
   GROUP 5 TOUR MANAGEMENT — TOUR GUIDE PORTAL (API-INTEGRATED)
   Dedicated read-only workspace for authenticated Tour Guides:
   - guide-dashboard: Overview summary & quick links
   - guide-packages:  Assigned tour packages, destinations & itineraries
   - guide-tasks:     Assigned schedules/tasks, notes & occupancy details
   Strictly scoped server-side to the authenticated guide's own guide_id.
   ========================================================================== */

(function () {
    'use strict';

    const data = window.TOUR_DATA;
    const api = window.ApiClient;
    if (!data || !api) return;

    const state = {
        packages: [],
        tasks: [],
        loaded: false,
        loading: false,
        error: null,
        pkgSearch: '',
        pkgStatus: '',
        taskSearch: '',
        taskStatus: '',
        navigateTo: null,
        showToast: null,
        activeView: 'guide-dashboard'
    };

    const dom = {
        dashboardView: document.getElementById('guideDashboardView'),
        packagesView: document.getElementById('guidePackagesView'),
        tasksView: document.getElementById('guideTasksView'),
        modal: document.getElementById('guideAssignmentModal'),
        modalEyebrow: document.getElementById('guideAssignModalEyebrow'),
        modalTitle: document.getElementById('guideAssignModalTitle'),
        modalBody: document.getElementById('guideAssignModalBody'),
        modalCloseBtn: document.getElementById('guideAssignModalCloseBtn'),
        modalDoneBtn: document.getElementById('guideAssignModalDoneBtn')
    };

    const esc = api.escapeHtml;

    function iconSvg(name) {
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${data.icons[name] || ''}</svg>`;
    }

    function fmtDate(val) {
        if (!val) return '—';
        const d = new Date(val.length === 10 ? val + 'T00:00:00' : val);
        return Number.isNaN(d.getTime())
            ? val
            : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(d);
    }

    function scheduleBadgeClass(status) {
        if (status === 'Ongoing') return 'sched-ongoing';
        if (status === 'Completed') return 'status-confirmed';
        if (status === 'Cancelled') return 'status-cancelled';
        return 'sched-upcoming';
    }

    function pkgBadgeClass(status) {
        const s = String(status || '').toLowerCase();
        if (s === 'active') return 'status-confirmed';
        if (s === 'inactive') return 'status-cancelled';
        return 'status-pending';
    }

    function safeImageSrc(src) {
        const raw = String(src || '').trim();
        if (!raw) return 'assets/images/lalibela.jpg';
        if (/^(javascript|data):/i.test(raw)) return 'assets/images/lalibela.jpg';
        return raw;
    }

    function currentUser() {
        return window.AuthModule ? window.AuthModule.getCurrentUser() : null;
    }

    function getPackageById(id) {
        return state.packages.find((p) => String(p.id) === String(id)) || null;
    }

    function getTaskById(id) {
        return state.tasks.find((t) => String(t.id) === String(id)) || null;
    }

    function openModal(eyebrow, title, bodyHtml) {
        if (!dom.modal) return;
        if (dom.modalEyebrow) dom.modalEyebrow.textContent = eyebrow;
        if (dom.modalTitle) dom.modalTitle.textContent = title;
        if (dom.modalBody) dom.modalBody.innerHTML = bodyHtml;
        dom.modal.hidden = false;
    }

    function closeModal() {
        if (dom.modal) dom.modal.hidden = true;
    }

    async function loadData(options) {
        const force = Boolean(options && options.force);
        if (state.loading) return;
        if (state.loaded && !force) return;

        state.loading = true;
        state.error = null;
        renderActiveView();

        try {
            const [pkgRes, schedRes] = await Promise.all([
                api.get('/guide/packages'),
                api.get('/schedules', { page: 1, per_page: 100, sort: 'departure_date', order: 'asc' })
            ]);
            state.packages = (pkgRes.data && Array.isArray(pkgRes.data.items)) ? pkgRes.data.items : [];
            state.tasks = (schedRes.data && Array.isArray(schedRes.data.items)) ? schedRes.data.items : [];
            state.loaded = true;
            state.error = null;
        } catch (err) {
            state.error = api.firstErrorMessage(err, 'Could not load your assigned packages and tasks.');
        } finally {
            state.loading = false;
            renderActiveView();
        }
    }

    function renderActiveView() {
        if (state.activeView === 'guide-packages') {
            renderPackagesView();
        } else if (state.activeView === 'guide-tasks') {
            renderTasksView();
        } else {
            renderDashboardView();
        }
    }

    function renderItineraryHtml(itinerary) {
        if (!Array.isArray(itinerary) || !itinerary.length) {
            return '<p class="guide-exp-text">No day-by-day itinerary has been added to this package yet.</p>';
        }
        return `
            <ol class="guide-itinerary-list">
                ${itinerary.map((day) => `
                    <li class="guide-itinerary-item">
                        <span class="guide-itinerary-day">Day ${Number(day.day_number || 0)}</span>
                        <div class="guide-itinerary-copy">
                            <strong>${esc(day.title || '')}</strong>
                            ${day.destination_name ? `<span class="guide-itinerary-dest">${iconSvg('destinations')} ${esc(day.destination_name)}</span>` : ''}
                            <p>${esc(day.description || '')}</p>
                        </div>
                    </li>
                `).join('')}
            </ol>
        `;
    }

    function renderDestinationChips(destinations) {
        if (!Array.isArray(destinations) || !destinations.length) {
            return '<span class="guide-exp-text">No destinations linked</span>';
        }
        return `
            <div class="guide-stop-chips">
                ${destinations.map((d) => `<span class="guide-stop-chip">${esc(d.name)}</span>`).join('')}
            </div>
        `;
    }

    function renderDashboardView() {
        if (!dom.dashboardView) return;
        const user = currentUser();
        if (!user) return;

        if (state.loading && !state.loaded) {
            dom.dashboardView.innerHTML = api.renderLoading('Loading your assigned tours and packages...');
            return;
        }
        if (state.error) {
            dom.dashboardView.innerHTML = api.renderError(state.error, 'data-gp-action="retry"');
            return;
        }

        const assigned = state.tasks;
        const upcomingCount = assigned.filter((s) => s.status === 'Upcoming').length;
        const ongoingCount = assigned.filter((s) => s.status === 'Ongoing').length;
        const completedCount = assigned.filter((s) => s.status === 'Completed').length;

        const cardsHtml = assigned.length
            ? assigned.slice(0, 6).map((s) => `
                <article class="card guide-tour-card">
                    <div class="bk-card-head">
                        <div>
                            <span class="ref-code">${esc(s.id)}</span>
                            <h3 class="sched-card-title">${esc((s.package && s.package.name) || s.package_id)}</h3>
                            <span class="customer-origin">${esc(fmtDate(s.departure_date))} &rarr; ${esc(fmtDate(s.return_date))}</span>
                        </div>
                        <span class="status-badge ${scheduleBadgeClass(s.status)}">${esc(s.status)}</span>
                    </div>
                    <div class="bk-trip-meta">
                        <strong>Occupancy: ${Number(s.booked_participants || 0)} / ${Number(s.max_participants || 0)} guests</strong>
                        <span class="customer-origin">${s.notes ? esc(s.notes) : 'No special instructions attached.'}</span>
                    </div>
                    <div class="guide-card-actions">
                        <button type="button" class="btn btn-secondary btn-sm" data-gp-open-task="${esc(s.id)}">View Task</button>
                        <button type="button" class="btn btn-secondary btn-sm" data-gp-open-pkg="${esc(s.package_id || (s.package && s.package.id) || '')}">View Package</button>
                    </div>
                </article>
            `).join('')
            : '<div class="empty-state dest-empty"><h3>No tours assigned yet</h3><p>When a Manager assigns you to a departure, it will appear here.</p></div>';

        dom.dashboardView.innerHTML = `
            <header class="page-header-card">
                <div class="page-header-copy">
                    <span class="eyebrow">Tour Guide Workspace &middot; Live MySQL API</span>
                    <h1 class="welcome-title page-title">Welcome, ${esc(user.fullName)}</h1>
                    <p class="welcome-subtitle">
                        Review your assigned departures, manager task instructions, tour packages, destinations, and daily itineraries.
                    </p>
                </div>
                <div class="page-header-actions">
                    <button type="button" class="btn btn-secondary" data-gp-nav="guide-packages">${iconSvg('packages')} My Packages</button>
                    <button type="button" class="btn btn-primary" data-gp-nav="guide-tasks">${iconSvg('schedules')} My Tasks</button>
                </div>
            </header>

            <section class="stats-grid" aria-label="Guide Assignment Summary">
                <article class="stat-card"><div class="stat-top"><span class="stat-label">Assigned Packages</span><span class="stat-icon">${iconSvg('packages')}</span></div><div class="stat-value">${state.packages.length}</div><div class="stat-footer"><span class="stat-comparison">Unique tour packages</span></div></article>
                <article class="stat-card accent-gold"><div class="stat-top"><span class="stat-label">Upcoming Tasks</span><span class="stat-icon">${iconSvg('schedules')}</span></div><div class="stat-value">${upcomingCount}</div><div class="stat-footer"><span class="stat-comparison">Future departures</span></div></article>
                <article class="stat-card"><div class="stat-top"><span class="stat-label">Ongoing</span><span class="stat-icon">${iconSvg('destinations')}</span></div><div class="stat-value">${ongoingCount}</div><div class="stat-footer"><span class="stat-comparison">Active in field</span></div></article>
                <article class="stat-card accent-gold"><div class="stat-top"><span class="stat-label">Completed</span><span class="stat-icon">${iconSvg('checkCircle')}</span></div><div class="stat-value">${completedCount}</div><div class="stat-footer"><span class="stat-comparison">Finished tours</span></div></article>
            </section>

            <section class="guide-dash-grid" aria-label="Assigned Departures">
                ${cardsHtml}
            </section>
        `;
    }

    function renderPackagesView() {
        if (!dom.packagesView) return;

        if (state.loading && !state.loaded) {
            dom.packagesView.innerHTML = api.renderLoading('Loading packages assigned to you...');
            return;
        }
        if (state.error) {
            dom.packagesView.innerHTML = api.renderError(state.error, 'data-gp-action="retry"');
            return;
        }

        const q = state.pkgSearch.trim().toLowerCase();
        const filtered = state.packages.filter((pkg) => {
            if (state.pkgStatus && pkg.status !== state.pkgStatus) return false;
            if (!q) return true;
            const destText = (pkg.destinations || []).map((d) => `${d.name} ${d.city} ${d.region}`).join(' ').toLowerCase();
            return (
                String(pkg.name || '').toLowerCase().includes(q) ||
                String(pkg.short_description || '').toLowerCase().includes(q) ||
                destText.includes(q)
            );
        });

        const totalDepartures = state.packages.reduce((sum, p) => sum + Number(p.departure_count || 0), 0);
        const totalStops = new Set(
            state.packages.flatMap((p) => (p.destinations || []).map((d) => d.id))
        ).size;

        const gridHtml = filtered.length
            ? `<div class="guide-pkg-grid">
                ${filtered.map((pkg) => {
                    const nextSched = (pkg.assigned_schedules || []).find((s) => s.status === 'Ongoing' || s.status === 'Upcoming')
                        || (pkg.assigned_schedules || [])[0]
                        || null;
                    return `
                        <article class="card guide-pkg-card">
                            <div class="guide-pkg-media">
                                <img src="${esc(safeImageSrc(pkg.cover_image))}" alt="${esc(pkg.name)}" loading="lazy">
                                <span class="status-badge ${pkgBadgeClass(pkg.status)}">${esc(pkg.status)}</span>
                            </div>
                            <div class="guide-pkg-body">
                                <div class="guide-pkg-meta">
                                    <span>${Number(pkg.duration_days || 0)} day${Number(pkg.duration_days) === 1 ? '' : 's'}</span>
                                    <span>&middot;</span>
                                    <span>Max ${Number(pkg.max_participants || 0)} guests</span>
                                    <span>&middot;</span>
                                    <span>${Number(pkg.itinerary_count || 0)} itinerary step${Number(pkg.itinerary_count) === 1 ? '' : 's'}</span>
                                </div>
                                <h3>${esc(pkg.name)}</h3>
                                <p class="guide-pkg-desc">${esc(pkg.short_description || '')}</p>
                                ${renderDestinationChips(pkg.destinations)}
                                <div class="guide-pkg-foot">
                                    <div>
                                        <span class="guide-exp-text">Assigned departures: <strong>${Number(pkg.departure_count || 0)}</strong></span>
                                        ${nextSched ? `<div class="guide-exp-text">${esc(nextSched.id)} &middot; ${esc(fmtDate(nextSched.departure_date))}</div>` : ''}
                                    </div>
                                    <button type="button" class="btn btn-primary btn-sm" data-gp-open-pkg="${esc(pkg.id)}">View Itinerary</button>
                                </div>
                            </div>
                        </article>
                    `;
                }).join('')}
            </div>`
            : api.renderEmpty(
                'No assigned packages found',
                q || state.pkgStatus
                    ? 'Try clearing your search or status filter.'
                    : 'No tour packages are currently assigned to you.'
            );

        dom.packagesView.innerHTML = `
            <div class="page-head">
                <div>
                    <span class="eyebrow">Tour Guide Workspace &middot; <span class="api-status-chip is-live">Live MySQL API</span></span>
                    <h1 class="page-title">My Assigned Packages</h1>
                    <p class="page-subtitle">Explore every tour package assigned to you, including stops, durations, and day-by-day itineraries.</p>
                </div>
                <div class="page-actions">
                    <button type="button" class="btn btn-secondary" data-gp-action="retry">${iconSvg('rotateCcw')} Refresh</button>
                    <button type="button" class="btn btn-primary" data-gp-nav="guide-tasks">${iconSvg('schedules')} View My Tasks</button>
                </div>
            </div>

            <div class="stats-grid stats-grid-4">
                <div class="stat-card"><div class="stat-icon accent-primary">${iconSvg('packages')}</div><div class="stat-body"><span class="stat-label">Assigned Packages</span><strong class="stat-value">${state.packages.length}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-gold">${iconSvg('schedules')}</div><div class="stat-body"><span class="stat-label">My Departures</span><strong class="stat-value">${totalDepartures}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-primary">${iconSvg('destinations')}</div><div class="stat-body"><span class="stat-label">Destinations</span><strong class="stat-value">${totalStops}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-gold">${iconSvg('checkCircle')}</div><div class="stat-body"><span class="stat-label">Active Packages</span><strong class="stat-value">${state.packages.filter((p) => p.status === 'Active').length}</strong></div></div>
            </div>

            <div class="toolbar-panel">
                <div class="toolbar-search">
                    ${iconSvg('search')}
                    <input type="search" id="gpPkgSearchInput" class="form-control" placeholder="Search packages or destinations..." value="${esc(state.pkgSearch)}">
                </div>
                <div class="toolbar-filters">
                    <select id="gpPkgStatusFilter" class="form-control" aria-label="Filter packages by status">
                        <option value="">All Statuses</option>
                        <option value="Active" ${state.pkgStatus === 'Active' ? 'selected' : ''}>Active</option>
                        <option value="Draft" ${state.pkgStatus === 'Draft' ? 'selected' : ''}>Draft</option>
                        <option value="Inactive" ${state.pkgStatus === 'Inactive' ? 'selected' : ''}>Inactive</option>
                    </select>
                    <button type="button" class="btn btn-secondary btn-sm" data-gp-action="clear-pkg-filters">Clear</button>
                </div>
            </div>

            ${gridHtml}
        `;
    }

    function renderTasksView() {
        if (!dom.tasksView) return;

        if (state.loading && !state.loaded) {
            dom.tasksView.innerHTML = api.renderLoading('Loading tasks and schedules assigned to you...');
            return;
        }
        if (state.error) {
            dom.tasksView.innerHTML = api.renderError(state.error, 'data-gp-action="retry"');
            return;
        }

        const q = state.taskSearch.trim().toLowerCase();
        const filtered = state.tasks.filter((t) => {
            if (state.taskStatus && t.status !== state.taskStatus) return false;
            if (!q) return true;
            const pkgName = String((t.package && t.package.name) || '').toLowerCase();
            return (
                String(t.id || '').toLowerCase().includes(q) ||
                pkgName.includes(q) ||
                String(t.notes || '').toLowerCase().includes(q)
            );
        });

        const upcoming = state.tasks.filter((t) => t.status === 'Upcoming').length;
        const ongoing = state.tasks.filter((t) => t.status === 'Ongoing').length;
        const completed = state.tasks.filter((t) => t.status === 'Completed').length;

        const bodyHtml = filtered.length
            ? `
                <div class="panel">
                    <div class="table-wrap">
                        <table class="data-table">
                            <thead>
                                <tr>
                                    <th>Task / Schedule</th>
                                    <th>Package</th>
                                    <th>Dates</th>
                                    <th>Occupancy</th>
                                    <th>Instructions</th>
                                    <th>Status</th>
                                    <th class="text-right">Details</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${filtered.map((t) => {
                                    const maxP = Number(t.max_participants || 0);
                                    const bookedP = Number(t.booked_participants || 0);
                                    const pct = maxP > 0 ? Math.min(100, Math.round((bookedP / maxP) * 100)) : 0;
                                    return `
                                        <tr>
                                            <td><span class="ref-code">${esc(t.id)}</span></td>
                                            <td>
                                                <strong>${esc((t.package && t.package.name) || t.package_id)}</strong>
                                                <span class="table-sub">${Number((t.package && t.package.duration_days) || 0)} day${Number((t.package && t.package.duration_days) || 0) === 1 ? '' : 's'}</span>
                                            </td>
                                            <td>
                                                <strong>${esc(fmtDate(t.departure_date))}</strong>
                                                <span class="table-sub">to ${esc(fmtDate(t.return_date))}</span>
                                            </td>
                                            <td>
                                                <div class="guide-occ-cell">
                                                    <span>${bookedP} / ${maxP} guests</span>
                                                    <div class="guide-occ-bar"><span style="width:${pct}%"></span></div>
                                                </div>
                                            </td>
                                            <td><span class="guide-task-notes">${t.notes ? esc(t.notes) : '—'}</span></td>
                                            <td><span class="status-badge ${scheduleBadgeClass(t.status)}">${esc(t.status)}</span></td>
                                            <td class="text-right">
                                                <button type="button" class="btn btn-secondary btn-sm" data-gp-open-task="${esc(t.id)}">View Task</button>
                                            </td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            `
            : api.renderEmpty(
                'No assigned tasks found',
                q || state.taskStatus
                    ? 'Try clearing your search or status filter.'
                    : 'When a Manager assigns you to a tour schedule, it will appear here.'
            );

        dom.tasksView.innerHTML = `
            <div class="page-head">
                <div>
                    <span class="eyebrow">Tour Guide Workspace &middot; <span class="api-status-chip is-live">Live MySQL API</span></span>
                    <h1 class="page-title">My Tasks &amp; Schedules</h1>
                    <p class="page-subtitle">Read-only list of your assigned departures, guest counts, and task notes from management.</p>
                </div>
                <div class="page-actions">
                    <button type="button" class="btn btn-secondary" data-gp-action="retry">${iconSvg('rotateCcw')} Refresh</button>
                    <button type="button" class="btn btn-primary" data-gp-nav="guide-packages">${iconSvg('packages')} View My Packages</button>
                </div>
            </div>

            <div class="stats-grid stats-grid-4">
                <div class="stat-card"><div class="stat-icon accent-primary">${iconSvg('schedules')}</div><div class="stat-body"><span class="stat-label">Total Tasks</span><strong class="stat-value">${state.tasks.length}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-gold">${iconSvg('clock')}</div><div class="stat-body"><span class="stat-label">Upcoming</span><strong class="stat-value">${upcoming}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-primary">${iconSvg('destinations')}</div><div class="stat-body"><span class="stat-label">Ongoing</span><strong class="stat-value">${ongoing}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-gold">${iconSvg('checkCircle')}</div><div class="stat-body"><span class="stat-label">Completed</span><strong class="stat-value">${completed}</strong></div></div>
            </div>

            <div class="toolbar-panel">
                <div class="toolbar-search">
                    ${iconSvg('search')}
                    <input type="search" id="gpTaskSearchInput" class="form-control" placeholder="Search by schedule ID, package, or instructions..." value="${esc(state.taskSearch)}">
                </div>
                <div class="toolbar-filters">
                    <select id="gpTaskStatusFilter" class="form-control" aria-label="Filter tasks by status">
                        <option value="">All Statuses</option>
                        <option value="Upcoming" ${state.taskStatus === 'Upcoming' ? 'selected' : ''}>Upcoming</option>
                        <option value="Ongoing" ${state.taskStatus === 'Ongoing' ? 'selected' : ''}>Ongoing</option>
                        <option value="Completed" ${state.taskStatus === 'Completed' ? 'selected' : ''}>Completed</option>
                        <option value="Cancelled" ${state.taskStatus === 'Cancelled' ? 'selected' : ''}>Cancelled</option>
                    </select>
                    <button type="button" class="btn btn-secondary btn-sm" data-gp-action="clear-task-filters">Clear</button>
                </div>
            </div>

            ${bodyHtml}
        `;
    }

    function openPackageModal(packageId) {
        const pkg = getPackageById(packageId);
        if (!pkg) return;

        const schedRows = (pkg.assigned_schedules || []).length
            ? (pkg.assigned_schedules || []).map((s) => `
                <tr>
                    <td><span class="ref-code">${esc(s.id)}</span></td>
                    <td>${esc(fmtDate(s.departure_date))} &rarr; ${esc(fmtDate(s.return_date))}</td>
                    <td>${Number(s.booked_participants || 0)} / ${Number(s.max_participants || 0)}</td>
                    <td><span class="status-badge ${scheduleBadgeClass(s.status)}">${esc(s.status)}</span></td>
                </tr>
            `).join('')
            : '<tr><td colspan="4">No departures assigned.</td></tr>';

        const html = `
            <div class="guide-modal-stack">
                <div class="guide-modal-hero">
                    <img src="${esc(safeImageSrc(pkg.cover_image))}" alt="${esc(pkg.name)}">
                    <div>
                        <span class="status-badge ${pkgBadgeClass(pkg.status)}">${esc(pkg.status)}</span>
                        <p class="guide-modal-desc">${esc(pkg.full_description || pkg.short_description || '')}</p>
                        <div class="guide-summary-pills">
                            <span>${Number(pkg.duration_days || 0)} days</span>
                            <span>Max ${Number(pkg.max_participants || 0)} guests</span>
                            <span>${Number(pkg.destination_count || 0)} stops</span>
                        </div>
                    </div>
                </div>

                <div>
                    <h3 class="guide-modal-section-title">Destinations</h3>
                    ${renderDestinationChips(pkg.destinations)}
                </div>

                <div>
                    <h3 class="guide-modal-section-title">My Assigned Departures</h3>
                    <div class="table-wrap">
                        <table class="data-table">
                            <thead><tr><th>Schedule ID</th><th>Dates</th><th>Guests</th><th>Status</th></tr></thead>
                            <tbody>${schedRows}</tbody>
                        </table>
                    </div>
                </div>

                <div>
                    <h3 class="guide-modal-section-title">Day-by-Day Itinerary</h3>
                    ${renderItineraryHtml(pkg.itinerary)}
                </div>
            </div>
        `;
        openModal('Assigned Package', pkg.name, html);
    }

    async function openTaskModal(scheduleId) {
        const localTask = getTaskById(scheduleId);
        const title = localTask
            ? `${localTask.id} — ${(localTask.package && localTask.package.name) || localTask.package_id}`
            : scheduleId;
        openModal('Assigned Task', title, api.renderLoading('Loading task details...'));

        try {
            const res = await api.get(`/schedules/${encodeURIComponent(scheduleId)}`);
            const s = (res.data && res.data.schedule) || localTask;
            if (!s) {
                if (dom.modalBody) dom.modalBody.innerHTML = api.renderError('Task details could not be found.');
                return;
            }
            const pkg = getPackageById(s.package_id || (s.package && s.package.id));
            const bs = s.booking_summary || null;

            const summaryHtml = bs
                ? `
                    <div class="guide-summary-pills">
                        <span>Total Bookings: <strong>${Number(bs.total_bookings || 0)}</strong></span>
                        <span>Confirmed: <strong>${Number(bs.confirmed_bookings || 0)}</strong></span>
                        <span>Pending: <strong>${Number(bs.pending_bookings || 0)}</strong></span>
                        <span>Completed: <strong>${Number(bs.completed_bookings || 0)}</strong></span>
                    </div>
                `
                : '';

            const html = `
                <div class="guide-modal-stack">
                    <div class="guide-summary-pills">
                        <span class="status-badge ${scheduleBadgeClass(s.status)}">${esc(s.status)}</span>
                        <span>${esc(fmtDate(s.departure_date))} &rarr; ${esc(fmtDate(s.return_date))}</span>
                        <span>Occupancy: <strong>${Number(s.booked_participants || 0)} / ${Number(s.max_participants || 0)}</strong> guests</span>
                        <span>Open seats: <strong>${Number(s.available_spaces || 0)}</strong></span>
                    </div>

                    <div class="guide-notes-box">
                        <h3 class="guide-modal-section-title">Manager Task Instructions</h3>
                        <p>${s.notes ? esc(s.notes) : 'No special task instructions were provided for this departure.'}</p>
                    </div>

                    ${bs ? `<div><h3 class="guide-modal-section-title">Booking Summary (Read-Only)</h3>${summaryHtml}</div>` : ''}

                    ${pkg ? `
                        <div>
                            <h3 class="guide-modal-section-title">Tour Package Stops</h3>
                            ${renderDestinationChips(pkg.destinations)}
                        </div>
                        <div>
                            <h3 class="guide-modal-section-title">Day-by-Day Itinerary</h3>
                            ${renderItineraryHtml(pkg.itinerary)}
                        </div>
                    ` : ''}
                </div>
            `;
            openModal('Assigned Task', `${s.id} — ${(s.package && s.package.name) || s.package_id}`, html);
        } catch (err) {
            if (dom.modalBody) {
                dom.modalBody.innerHTML = api.renderError(api.firstErrorMessage(err, 'Failed to load task details.'));
            }
        }
    }

    function bindContainerEvents(container) {
        if (!container) return;

        container.addEventListener('click', (ev) => {
            const navBtn = ev.target.closest('[data-gp-nav]');
            if (navBtn && typeof state.navigateTo === 'function') {
                state.navigateTo(navBtn.getAttribute('data-gp-nav'));
                return;
            }
            const pkgBtn = ev.target.closest('[data-gp-open-pkg]');
            if (pkgBtn) {
                const pid = pkgBtn.getAttribute('data-gp-open-pkg');
                if (pid) openPackageModal(pid);
                return;
            }
            const taskBtn = ev.target.closest('[data-gp-open-task]');
            if (taskBtn) {
                const tid = taskBtn.getAttribute('data-gp-open-task');
                if (tid) openTaskModal(tid);
                return;
            }
            const actionBtn = ev.target.closest('[data-gp-action]');
            if (!actionBtn) return;
            const action = actionBtn.getAttribute('data-gp-action');
            if (action === 'retry') {
                loadData({ force: true });
            } else if (action === 'clear-pkg-filters') {
                state.pkgSearch = '';
                state.pkgStatus = '';
                renderPackagesView();
            } else if (action === 'clear-task-filters') {
                state.taskSearch = '';
                state.taskStatus = '';
                renderTasksView();
            }
        });

        container.addEventListener('input', (ev) => {
            if (ev.target.id === 'gpPkgSearchInput') {
                state.pkgSearch = ev.target.value;
                renderPackagesView();
                const el = document.getElementById('gpPkgSearchInput');
                if (el) {
                    el.focus();
                    el.setSelectionRange(el.value.length, el.value.length);
                }
            } else if (ev.target.id === 'gpTaskSearchInput') {
                state.taskSearch = ev.target.value;
                renderTasksView();
                const el = document.getElementById('gpTaskSearchInput');
                if (el) {
                    el.focus();
                    el.setSelectionRange(el.value.length, el.value.length);
                }
            }
        });

        container.addEventListener('change', (ev) => {
            if (ev.target.id === 'gpPkgStatusFilter') {
                state.pkgStatus = ev.target.value;
                renderPackagesView();
            } else if (ev.target.id === 'gpTaskStatusFilter') {
                state.taskStatus = ev.target.value;
                renderTasksView();
            }
        });
    }

    function init(options) {
        if (options) {
            if (typeof options.navigateTo === 'function') state.navigateTo = options.navigateTo;
            if (typeof options.showToast === 'function') state.showToast = options.showToast;
        }
        bindContainerEvents(dom.dashboardView);
        bindContainerEvents(dom.packagesView);
        bindContainerEvents(dom.tasksView);

        if (dom.modalCloseBtn) dom.modalCloseBtn.addEventListener('click', closeModal);
        if (dom.modalDoneBtn) dom.modalDoneBtn.addEventListener('click', closeModal);
        if (dom.modal) {
            dom.modal.addEventListener('click', (ev) => {
                if (ev.target === dom.modal) closeModal();
            });
        }
        document.addEventListener('keydown', (ev) => {
            if (ev.key === 'Escape' && dom.modal && !dom.modal.hidden) {
                closeModal();
            }
        });
    }

    function showView(viewId) {
        state.activeView = viewId;
        renderActiveView();
        loadData({ force: !state.loaded });
    }

    function reset() {
        state.packages = [];
        state.tasks = [];
        state.loaded = false;
        state.error = null;
        state.pkgSearch = '';
        state.pkgStatus = '';
        state.taskSearch = '';
        state.taskStatus = '';
    }

    window.GuidePortalModule = {
        init,
        reset,
        refresh: () => loadData({ force: true }),
        renderDashboard: () => showView('guide-dashboard'),
        renderPackages: () => showView('guide-packages'),
        renderTasks: () => showView('guide-tasks')
    };
})();
