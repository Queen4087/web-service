/* ==========================================================================
   GROUP 5 TOUR MANAGEMENT — FRONTEND PROTOTYPE CONTROLLER
   Vanilla JavaScript | No frameworks | Local sample data interactions only
   ========================================================================== */

(function () {
    'use strict';

    const data = window.TOUR_DATA;
    if (!data) return;

    const STORAGE_KEYS = {
        theme: 'g5-theme',
        sidebarCollapsed: 'g5-sidebar-collapsed'
    };

    /* Application UI state */
    const state = {
        activeView: 'dashboard',
        searchQuery: '',
        statusFilter: 'all',
        chartRange: '12m',
        notifications: data.notifications.map((item) => ({ ...item }))
    };

    /* Cached DOM references */
    const dom = {
        appShell: document.getElementById('appShell'),
        sidebar: document.getElementById('sidebar'),
        sidebarNav: document.getElementById('sidebarNav'),
        sidebarBackdrop: document.getElementById('sidebarBackdrop'),
        sidebarToggleBtn: document.getElementById('sidebarToggleBtn'),
        sidebarCloseBtn: document.getElementById('sidebarCloseBtn'),
        breadcrumbCurrent: document.getElementById('breadcrumbCurrent'),
        globalSearch: document.getElementById('globalSearch'),
        searchClearBtn: document.getElementById('searchClearBtn'),
        searchStatusBar: document.getElementById('searchStatusBar'),
        searchStatusText: document.getElementById('searchStatusText'),
        clearSearchInlineBtn: document.getElementById('clearSearchInlineBtn'),
        themeToggleBtn: document.getElementById('themeToggleBtn'),
        profileThemeLabel: document.getElementById('profileThemeLabel'),
        notificationBtn: document.getElementById('notificationBtn'),
        notificationPanel: document.getElementById('notificationPanel'),
        notificationList: document.getElementById('notificationList'),
        notifDot: document.getElementById('notifDot'),
        notifCountText: document.getElementById('notifCountText'),
        markAllReadBtn: document.getElementById('markAllReadBtn'),
        profileBtn: document.getElementById('profileBtn'),
        profilePanel: document.getElementById('profilePanel'),
        profileAvatar: document.getElementById('profileAvatar'),
        profileName: document.getElementById('profileName'),
        profileRole: document.getElementById('profileRole'),
        profilePanelName: document.getElementById('profilePanelName'),
        profilePanelEmail: document.getElementById('profilePanelEmail'),
        currentDate: document.getElementById('currentDate'),
        welcomeHeading: document.getElementById('welcomeHeading'),
        statsGrid: document.getElementById('statsGrid'),
        chartContainer: document.getElementById('chartContainer'),
        bookingChart: document.getElementById('bookingChart'),
        chartTooltip: document.getElementById('chartTooltip'),
        chartSummary: document.getElementById('chartSummary'),
        quickActionsList: document.getElementById('quickActionsList'),
        destinationsGrid: document.getElementById('destinationsGrid'),
        bookingsTableBody: document.getElementById('bookingsTableBody'),
        dashboardView: document.getElementById('dashboardView'),
        destinationsView: document.getElementById('destinationsView'),
        tourPackagesView: document.getElementById('tourPackagesView'),
        tourGuidesView: document.getElementById('tourGuidesView'),
        tourSchedulesView: document.getElementById('tourSchedulesView'),
        bookingsView: document.getElementById('bookingsView'),
        usersView: document.getElementById('usersView'),
        reportsView: document.getElementById('reportsView'),
        guideDashboardView: document.getElementById('guideDashboardView'),
        accessDeniedView: document.getElementById('accessDeniedView'),
        dashboardScheduleStrip: document.getElementById('dashboardScheduleStrip'),
        dashboardBookingStrip: document.getElementById('dashboardBookingStrip'),
        dashboardStaffStrip: document.getElementById('dashboardStaffStrip'),
        loginScreen: document.getElementById('loginScreen'),
        loginForm: document.getElementById('loginForm'),
        loginEmailInput: document.getElementById('loginEmailInput'),
        loginPasswordInput: document.getElementById('loginPasswordInput'),
        loginErrorBox: document.getElementById('loginErrorBox'),
        placeholderView: document.getElementById('placeholderView'),
        toastRegion: document.getElementById('toastRegion')
    };

    /* ----------------------------------------------------------------------
       Helpers
       ---------------------------------------------------------------------- */
    function escapeHtml(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function iconSvg(name, className) {
        const path = data.icons[name] || '';
        const cls = className ? ` class="${className}"` : '';
        return `<svg${cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
    }

    function isMobile() {
        return window.matchMedia('(max-width: 960px)').matches;
    }

    /* ----------------------------------------------------------------------
       Theme Management (persisted in localStorage)
       ---------------------------------------------------------------------- */
    function getTheme() {
        return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    }

    function applyTheme(theme, notify) {
        const next = theme === 'dark' ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', next);
        try {
            localStorage.setItem(STORAGE_KEYS.theme, next);
        } catch (err) {
            /* Ignore storage errors in restricted browsing contexts */
        }
        dom.themeToggleBtn.setAttribute(
            'aria-label',
            next === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
        );
        if (dom.profileThemeLabel) {
            dom.profileThemeLabel.textContent = next === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode';
        }
        if (notify) {
            showToast(
                `${next === 'dark' ? 'Dark' : 'Light'} theme activated`,
                'Your display preference has been saved locally in this browser.'
            );
        }
    }

    /* ----------------------------------------------------------------------
       Dynamic Date & Personalized Greeting
       ---------------------------------------------------------------------- */
    function renderWelcomeMeta() {
        const now = new Date();
        const hour = now.getHours();
        let greeting = 'Welcome back';
        if (hour < 12) greeting = 'Good morning';
        else if (hour < 18) greeting = 'Good afternoon';
        else greeting = 'Good evening';

        const activeUser = window.AuthModule ? window.AuthModule.getCurrentUser() : null;
        const displayName = activeUser ? activeUser.fullName : data.user.name;
        const firstName = displayName.split(/\s+/)[0] || displayName;
        const displayEmail = activeUser ? activeUser.email : data.user.email;
        const displayRole = activeUser && window.AuthModule
            ? window.AuthModule.getRoleConfig(activeUser.role).label
            : data.user.role;
        const initials = activeUser && window.AuthModule
            ? window.AuthModule.getInitials(displayName)
            : data.user.initials;

        dom.welcomeHeading.textContent = `${greeting}, ${firstName}`;

        const formattedDate = new Intl.DateTimeFormat('en-US', {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
            year: 'numeric'
        }).format(now);
        dom.currentDate.textContent = formattedDate;

        dom.profileAvatar.textContent = initials;
        const lgAvatar = dom.profilePanel.querySelector('.avatar-lg');
        if (lgAvatar) lgAvatar.textContent = initials;
        dom.profileName.textContent = displayName;
        dom.profileRole.textContent = displayRole;
        dom.profilePanelName.textContent = displayName;
        dom.profilePanelEmail.textContent = displayEmail;
    }

    /* ----------------------------------------------------------------------
       Sidebar Navigation (Filtered by Centralized RBAC Matrix)
       ---------------------------------------------------------------------- */
    function renderSidebar() {
        const auth = window.AuthModule;
        const html = data.navigation
            .map((group) => {
                const allowedItems = group.items.filter((item) =>
                    !auth || !auth.getCurrentUser() ? true : auth.canAccessView(item.id)
                );
                if (!allowedItems.length) return '';

                const groupLabel = `<div class="nav-group-label">${escapeHtml(group.group)}</div>`;
                const items = allowedItems
                    .map((item) => {
                        const isActive = item.id === state.activeView;
                        const badge = item.badge
                            ? `<span class="nav-badge">${escapeHtml(item.badge)}</span>`
                            : '';
                        return `
                            <button
                                type="button"
                                class="nav-item${isActive ? ' active' : ''}"
                                data-view="${escapeHtml(item.id)}"
                                title="${escapeHtml(item.label)}"
                                ${isActive ? 'aria-current="page"' : ''}
                            >
                                <span class="nav-icon">${iconSvg(item.icon)}</span>
                                <span class="nav-label">${escapeHtml(item.label)}</span>
                                ${badge}
                            </button>
                        `;
                    })
                    .join('');
                return groupLabel + items;
            })
            .join('');

        dom.sidebarNav.innerHTML = html;
    }

    function initSidebarState() {
        try {
            const collapsed = localStorage.getItem(STORAGE_KEYS.sidebarCollapsed) === 'true';
            if (collapsed && !isMobile()) {
                dom.appShell.classList.add('sidebar-collapsed');
                dom.sidebarToggleBtn.setAttribute('aria-expanded', 'false');
            }
        } catch (err) {
            /* Ignore storage errors */
        }
    }

    function toggleSidebar() {
        if (isMobile()) {
            const opening = !dom.appShell.classList.contains('mobile-nav-open');
            dom.appShell.classList.toggle('mobile-nav-open', opening);
            dom.sidebarToggleBtn.setAttribute('aria-expanded', String(opening));
            return;
        }
        const collapsing = !dom.appShell.classList.contains('sidebar-collapsed');
        dom.appShell.classList.toggle('sidebar-collapsed', collapsing);
        dom.sidebarToggleBtn.setAttribute('aria-expanded', String(!collapsing));
        try {
            localStorage.setItem(STORAGE_KEYS.sidebarCollapsed, String(collapsing));
        } catch (err) {
            /* Ignore storage errors */
        }
        /* Redraw chart slightly after sidebar transition finishes */
        window.setTimeout(renderBookingChart, 280);
    }

    function closeMobileSidebar() {
        dom.appShell.classList.remove('mobile-nav-open');
        if (isMobile()) {
            dom.sidebarToggleBtn.setAttribute('aria-expanded', 'false');
        }
    }

    /* ----------------------------------------------------------------------
       View Navigation with Centralized RBAC Route Protection
       ---------------------------------------------------------------------- */
    function hideAllViews() {
        [
            dom.dashboardView,
            dom.destinationsView,
            dom.tourPackagesView,
            dom.tourGuidesView,
            dom.tourSchedulesView,
            dom.bookingsView,
            dom.usersView,
            dom.reportsView,
            dom.guideDashboardView,
            dom.accessDeniedView,
            dom.placeholderView
        ].forEach((el) => {
            if (el) el.hidden = true;
        });
    }

    function renderAccessDenied(attemptedView, user) {
        if (!dom.accessDeniedView) return;
        const roleLabel = user && window.AuthModule ? window.AuthModule.getRoleConfig(user.role).label : 'Current role';
        const fallbackView = user && window.AuthModule ? window.AuthModule.getDefaultView(user) : 'dashboard';
        dom.breadcrumbCurrent.textContent = 'Access Denied';
        dom.accessDeniedView.hidden = false;
        dom.accessDeniedView.innerHTML = `
            <article class="access-denied-card">
                <div class="denied-icon">${iconSvg('shieldOff')}</div>
                <span class="placeholder-badge">RBAC Restricted</span>
                <h1>Access Denied</h1>
                <p>
                    Your current role (<strong>${escapeHtml(roleLabel)}</strong>) does not have permission to open
                    <strong>${escapeHtml(attemptedView)}</strong>.
                </p>
                <div class="placeholder-actions">
                    <button type="button" class="btn btn-primary" data-denied-home="${escapeHtml(fallbackView)}">
                        Return to My Dashboard
                    </button>
                </div>
                <span class="delete-note">Prototype note: Client-side route guards mirror future server-side PHP authorization checks.</span>
            </article>
        `;
    }

    function renderGuideDashboard(user) {
        if (!dom.guideDashboardView || !user) return;
        const guideProfile =
            window.TourGuidesModule && typeof window.TourGuidesModule.getByUserId === 'function'
                ? window.TourGuidesModule.getByUserId(user.id)
                : (user.guideId && window.TourGuidesModule ? window.TourGuidesModule.getById(user.guideId) : null);

        if (!guideProfile) {
            dom.guideDashboardView.innerHTML = `
                <article class="access-denied-card">
                    <div class="denied-icon">${iconSvg('guides')}</div>
                    <h1>No Linked Guide Profile</h1>
                    <p>This Tour Guide account (${escapeHtml(user.email)}) is not yet linked to a guide profile via <code>guide.userId</code>. Ask an Administrator to link it in User Management.</p>
                </article>
            `;
            return;
        }

        const allSchedules = window.TourSchedulesModule ? window.TourSchedulesModule.getRecords() : [];
        const assigned = allSchedules
            .filter((s) => s.guideId === guideProfile.id)
            .sort((a, b) => a.departureDate.localeCompare(b.departureDate));

        const allBookings = window.BookingsModule ? window.BookingsModule.getRecords() : [];
        const upcomingCount = assigned.filter((s) => s.status === 'Upcoming').length;
        const ongoingCount = assigned.filter((s) => s.status === 'Ongoing').length;
        const completedCount = assigned.filter((s) => s.status === 'Completed').length;

        const cardsHtml = assigned.length
            ? assigned
                .map((s) => {
                    const pkg = window.TourPackagesModule ? window.TourPackagesModule.getById(s.packageId) : null;
                    const destNames = pkg && Array.isArray(pkg.destinationIds) && window.DestinationsModule
                        ? pkg.destinationIds.map((id) => {
                            const d = window.DestinationsModule.getById(id);
                            return d ? d.name : 'Removed Destination';
                        }).join(', ')
                        : '—';

                    /* Non-financial participant list needed by the guide (no payment/revenue data exposed) */
                    const roster = allBookings.filter((b) => b.scheduleId === s.id && b.bookingStatus !== 'Cancelled');
                    const rosterHtml = roster.length
                        ? roster
                            .map((b) => `
                                <div class="guide-roster-row">
                                    <div>
                                        <strong>${escapeHtml(b.customerName)}</strong>
                                        <span class="customer-origin"> · ${escapeHtml(b.phone)}</span>
                                    </div>
                                    <span class="participant-chip">${b.participants} guest${b.participants === 1 ? '' : 's'}</span>
                                </div>
                            `)
                            .join('')
                        : '<span class="customer-origin">No active participant bookings yet.</span>';

                    const canUpdateStatus = s.status !== 'Cancelled';
                    return `
                        <article class="card guide-tour-card">
                            <div class="bk-card-head">
                                <div>
                                    <span class="ref-code">${escapeHtml(s.id)}</span>
                                    <h3 class="sched-card-title">${escapeHtml(pkg ? pkg.name : 'Tour Package')}</h3>
                                    <span class="customer-origin">${escapeHtml(s.departureDate)} &rarr; ${escapeHtml(s.returnDate)}</span>
                                </div>
                                <span class="status-badge ${s.status === 'Ongoing' ? 'sched-ongoing' : (s.status === 'Completed' ? 'status-confirmed' : (s.status === 'Cancelled' ? 'status-cancelled' : 'sched-upcoming'))}">${escapeHtml(s.status)}</span>
                            </div>

                            <div class="bk-trip-meta">
                                <strong>Destinations: ${escapeHtml(destNames)}</strong>
                                <span class="customer-origin">Capacity: ${s.bookedParticipants} / ${s.maxParticipants} guests</span>
                            </div>

                            ${s.notes ? `<p class="guide-exp-text">${escapeHtml(s.notes)}</p>` : ''}

                            <div class="guide-roster-box">
                                <span class="guide-meta-label">Assigned Participant Roster (Non-Financial)</span>
                                ${rosterHtml}
                            </div>

                            ${canUpdateStatus ? `
                            <div class="guide-status-control">
                                <label class="form-label-sm" for="gtStatus-${escapeHtml(s.id)}">Update Tour Progress</label>
                                <select id="gtStatus-${escapeHtml(s.id)}" class="filter-select guide-mini-select" data-guide-tour-status="${escapeHtml(s.id)}">
                                    <option value="Upcoming"${s.status === 'Upcoming' ? ' selected' : ''}>Upcoming</option>
                                    <option value="Ongoing"${s.status === 'Ongoing' ? ' selected' : ''}>Ongoing</option>
                                    <option value="Completed"${s.status === 'Completed' ? ' selected' : ''}>Completed</option>
                                </select>
                            </div>` : ''}
                        </article>
                    `;
                })
                .join('')
            : '<div class="empty-state dest-empty"><h3>No tours assigned yet</h3><p>When a Manager assigns you to a departure, it will appear here.</p></div>';

        dom.guideDashboardView.innerHTML = `
            <header class="page-header-card">
                <div class="page-header-copy">
                    <span class="eyebrow">Tour Guide Workspace</span>
                    <h1 class="welcome-title page-title">Welcome, ${escapeHtml(guideProfile.fullName)}</h1>
                    <p class="welcome-subtitle">
                        Review your assigned departures, destination highlights, participant rosters, and update active tour progress.
                    </p>
                </div>
                <div class="page-header-actions">
                    <span class="status-badge ${guideProfile.availability === 'Available' ? 'avail-available' : (guideProfile.availability === 'On Tour' ? 'avail-on-tour' : 'avail-unavailable')}">${escapeHtml(guideProfile.availability)}</span>
                </div>
            </header>

            <section class="stats-grid" aria-label="Guide Assignment Summary">
                <article class="stat-card"><div class="stat-top"><span class="stat-label">Assigned Tours</span><span class="stat-icon">${iconSvg('compass')}</span></div><div class="stat-value">${assigned.length}</div><div class="stat-footer"><span class="stat-comparison">Total linked departures</span></div></article>
                <article class="stat-card accent-gold"><div class="stat-top"><span class="stat-label">Upcoming</span><span class="stat-icon">${iconSvg('schedules')}</span></div><div class="stat-value">${upcomingCount}</div><div class="stat-footer"><span class="stat-comparison">Future departures</span></div></article>
                <article class="stat-card"><div class="stat-top"><span class="stat-label">Ongoing</span><span class="stat-icon">${iconSvg('destinations')}</span></div><div class="stat-value">${ongoingCount}</div><div class="stat-footer"><span class="stat-comparison">Active in field</span></div></article>
                <article class="stat-card accent-gold"><div class="stat-top"><span class="stat-label">Completed</span><span class="stat-icon">${iconSvg('checkCircle')}</span></div><div class="stat-value">${completedCount}</div><div class="stat-footer"><span class="stat-comparison">Finished tours</span></div></article>
            </section>

            <section class="guide-dash-grid" aria-label="Assigned Departures">
                ${cardsHtml}
            </section>
        `;
    }

    function navigateTo(viewId, skipHashUpdate) {
        const auth = window.AuthModule;
        const user = auth ? auth.getCurrentUser() : null;
        if (!user) {
            showLoginScreen();
            return;
        }

        const requested = String(viewId || '').replace(/^#/, '') || auth.getDefaultView(user);

        /* Enforce centralized RBAC guard (catches manual URL hash edits too!) */
        if (!auth.canAccessView(requested, user)) {
            state.activeView = requested;
            renderSidebar();
            closeMobileSidebar();
            closeAllDropdowns();
            hideAllViews();
            renderAccessDenied(requested, user);
            return;
        }

        state.activeView = requested;
        if (!skipHashUpdate && window.location.hash !== `#${requested}`) {
            window.location.hash = `#${requested}`;
        }

        renderSidebar();
        closeMobileSidebar();
        closeAllDropdowns();
        hideAllViews();

        if (requested === 'dashboard') {
            dom.dashboardView.hidden = false;
            dom.breadcrumbCurrent.textContent = user.role === 'Manager' ? 'Manager Dashboard' : 'Dashboard';
            if (dom.dashboardStaffStrip) {
                dom.dashboardStaffStrip.hidden = !auth.hasPermission('manage_users', user);
            }
            window.requestAnimationFrame(renderBookingChart);
        } else if (requested === 'guide-dashboard') {
            dom.guideDashboardView.hidden = false;
            dom.breadcrumbCurrent.textContent = 'My Assigned Tours';
            renderGuideDashboard(user);
        } else if (requested === 'destinations' && window.DestinationsModule) {
            dom.destinationsView.hidden = false;
            dom.breadcrumbCurrent.textContent = 'Destinations';
            window.DestinationsModule.render();
        } else if (requested === 'packages' && window.TourPackagesModule) {
            dom.tourPackagesView.hidden = false;
            dom.breadcrumbCurrent.textContent = 'Tour Packages';
            window.TourPackagesModule.render();
        } else if (requested === 'guides' && window.TourGuidesModule) {
            dom.tourGuidesView.hidden = false;
            dom.breadcrumbCurrent.textContent = 'Tour Guides';
            window.TourGuidesModule.render();
        } else if (requested === 'schedules' && window.TourSchedulesModule) {
            dom.tourSchedulesView.hidden = false;
            dom.breadcrumbCurrent.textContent = 'Tour Schedules';
            window.TourSchedulesModule.render();
        } else if (requested === 'bookings' && window.BookingsModule) {
            dom.bookingsView.hidden = false;
            dom.breadcrumbCurrent.textContent = 'Bookings';
            window.BookingsModule.render();
        } else if (requested === 'users' && window.UsersModule) {
            dom.usersView.hidden = false;
            dom.breadcrumbCurrent.textContent = 'User Management';
            window.UsersModule.render();
        } else if (requested === 'reports' && window.ReportsModule) {
            dom.reportsView.hidden = false;
            dom.breadcrumbCurrent.textContent = 'Reports & Analytics';
            window.ReportsModule.render();
        } else if (data.placeholders[requested]) {
            const page = data.placeholders[requested];
            dom.placeholderView.hidden = false;
            dom.breadcrumbCurrent.textContent = page.title;
            renderPlaceholderView(page);
        } else {
            navigateTo(auth.getDefaultView(user));
            return;
        }

        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function renderPlaceholderView(page) {
        const featuresHtml = page.features
            .map((feat) => `<li>${escapeHtml(feat)}</li>`)
            .join('');

        dom.placeholderView.innerHTML = `
            <article class="placeholder-card">
                <div class="placeholder-icon">${iconSvg(page.icon)}</div>
                <span class="placeholder-badge">${escapeHtml(page.stage)} &middot; Not Yet Implemented</span>
                <h1>${escapeHtml(page.title)}</h1>
                <p>${escapeHtml(page.description)}</p>
                <ul class="planned-list">${featuresHtml}</ul>
                <div class="placeholder-actions">
                    <button type="button" class="btn btn-primary" data-return-dashboard>
                        Back to Dashboard
                    </button>
                    <button type="button" class="btn btn-secondary" data-preview-notice="${escapeHtml(page.title)}">
                        Check Prototype Status
                    </button>
                </div>
            </article>
        `;
    }

    /* ----------------------------------------------------------------------
       KPI Statistics Cards
       ---------------------------------------------------------------------- */
    function renderStats() {
        const trendArrow = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"></polyline></svg>';

        dom.statsGrid.innerHTML = data.stats
            .map((stat) => {
                const goldClass = stat.accent === 'gold' ? ' accent-gold' : '';
                const neutralClass = stat.neutralTrend ? ' neutral' : '';
                const arrowHtml = stat.hideTrendArrow ? '' : trendArrow;
                return `
                    <article class="stat-card${goldClass}">
                        <div class="stat-top">
                            <span class="stat-label">${escapeHtml(stat.label)}</span>
                            <span class="stat-icon">${iconSvg(stat.icon)}</span>
                        </div>
                        <div class="stat-value" data-target-value="${stat.value}">${escapeHtml(stat.formatted)}</div>
                        <div class="stat-footer">
                            <span class="trend-pill${neutralClass}">
                                ${arrowHtml}
                                ${escapeHtml(stat.trend)}
                            </span>
                            <span class="stat-comparison">${escapeHtml(stat.comparison)}</span>
                        </div>
                    </article>
                `;
            })
            .join('');
    }

    /* ----------------------------------------------------------------------
       Booking Analytics — Vanilla JS Responsive SVG Area/Line Chart
       ---------------------------------------------------------------------- */
    function getChartSeries() {
        const all = data.monthlyAnalytics;
        return state.chartRange === '6m' ? all.slice(-6) : all.slice();
    }

    function renderBookingChart() {
        const series = getChartSeries();
        if (!series.length || !dom.bookingChart) return;

        const containerWidth = Math.max(dom.chartContainer.clientWidth || 640, 300);
        const containerHeight = Math.max(dom.chartContainer.clientHeight || 260, 220);

        const pad = { top: 20, right: 20, bottom: 34, left: 42 };
        const plotW = containerWidth - pad.left - pad.right;
        const plotH = containerHeight - pad.top - pad.bottom;

        /* Update summary strip */
        const totalSum = series.reduce((sum, item) => sum + item.total, 0);
        const confirmedSum = series.reduce((sum, item) => sum + item.confirmed, 0);
        const avg = Math.round(totalSum / series.length);
        const peak = series.reduce((best, item) => (item.total > best.total ? item : best), series[0]);

        dom.chartSummary.innerHTML = `
            <div class="summary-metric">
                <span>Total (${state.chartRange === '6m' ? 'Last 6 Months' : 'Full Year'})</span>
                <strong>${totalSum.toLocaleString()}</strong>
            </div>
            <div class="summary-metric">
                <span>Monthly Average</span>
                <strong>${avg.toLocaleString()} bookings</strong>
            </div>
            <div class="summary-metric">
                <span>Peak Month (${escapeHtml(peak.month)})</span>
                <strong>${peak.total.toLocaleString()} (${Math.round((confirmedSum / totalSum) * 100)}% conf.)</strong>
            </div>
        `;

        /* Compute scale */
        const rawMax = Math.max(...series.map((d) => d.total));
        const yMax = Math.ceil((rawMax * 1.15) / 25) * 25;
        const yTicks = 4;

        const xAt = (idx) => {
            if (series.length === 1) return pad.left + plotW / 2;
            return pad.left + (plotW * idx) / (series.length - 1);
        };
        const yAt = (val) => pad.top + plotH - (val / yMax) * plotH;

        /* Smooth cubic bezier curve helper */
        function buildSmoothPath(points) {
            if (!points.length) return '';
            if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
            let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
            for (let i = 0; i < points.length - 1; i++) {
                const p0 = points[i];
                const p1 = points[i + 1];
                const cx = ((p0.x + p1.x) / 2).toFixed(1);
                d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
            }
            return d;
        }

        const totalPts = series.map((item, i) => ({ x: xAt(i), y: yAt(item.total), item }));
        const confirmedPts = series.map((item, i) => ({ x: xAt(i), y: yAt(item.confirmed), item }));

        const totalLine = buildSmoothPath(totalPts);
        const confirmedLine = buildSmoothPath(confirmedPts);
        const areaPath = `${totalLine} L ${totalPts[totalPts.length - 1].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${totalPts[0].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;

        /* Horizontal gridlines + Y labels */
        let gridHtml = '';
        for (let i = 0; i <= yTicks; i++) {
            const val = Math.round((yMax / yTicks) * i);
            const y = yAt(val).toFixed(1);
            gridHtml += `
                <line class="chart-grid-line" x1="${pad.left}" y1="${y}" x2="${containerWidth - pad.right}" y2="${y}"></line>
                <text class="chart-axis-label" x="${pad.left - 10}" y="${Number(y) + 4}" text-anchor="end">${val}</text>
            `;
        }

        /* X-axis month labels (skip every other on very narrow screens for 12m) */
        const skipOdd = containerWidth < 430 && series.length > 8;
        const xLabelsHtml = totalPts
            .map((pt, i) => {
                if (skipOdd && i % 2 === 1 && i !== totalPts.length - 1) return '';
                return `<text class="chart-axis-label" x="${pt.x.toFixed(1)}" y="${containerHeight - 10}" text-anchor="middle">${escapeHtml(pt.item.month)}</text>`;
            })
            .join('');

        /* Points + invisible wide hit strips for easy hover/focus */
        const hitWidth = plotW / Math.max(series.length - 1, 1);
        const pointsHtml = totalPts
            .map((pt, i) => {
                const hitX = Math.max(pad.left - hitWidth / 2, pt.x - hitWidth / 2);
                return `
                    <circle class="chart-dot" data-dot-index="${i}" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4"></circle>
                    <rect class="chart-hit-area" data-hit-index="${i}" x="${hitX.toFixed(1)}" y="${pad.top}" width="${hitWidth.toFixed(1)}" height="${plotH}" tabindex="0" aria-label="${escapeHtml(pt.item.fullMonth)}: ${pt.item.total} total bookings, ${pt.item.confirmed} confirmed"></rect>
                `;
            })
            .join('');

        dom.bookingChart.setAttribute('viewBox', `0 0 ${containerWidth} ${containerHeight}`);
        dom.bookingChart.innerHTML = `
            <defs>
                <linearGradient id="bookingAreaGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" style="stop-color: var(--chart-area-top)"></stop>
                    <stop offset="100%" style="stop-color: var(--chart-area-bottom)"></stop>
                </linearGradient>
            </defs>
            ${gridHtml}
            <line id="chartHoverGuide" class="chart-hover-guide" x1="0" y1="${pad.top}" x2="0" y2="${pad.top + plotH}"></line>
            <path class="chart-area" d="${areaPath}"></path>
            <path class="chart-line-accent" d="${confirmedLine}"></path>
            <path class="chart-line-primary" d="${totalLine}"></path>
            ${xLabelsHtml}
            ${pointsHtml}
        `;

        const hoverGuide = dom.bookingChart.querySelector('#chartHoverGuide');
        const dots = dom.bookingChart.querySelectorAll('.chart-dot');

        function showPointTooltip(index) {
            const pt = totalPts[index];
            if (!pt) return;

            const pct = Math.round((pt.item.confirmed / pt.item.total) * 100);
            hoverGuide.setAttribute('x1', pt.x.toFixed(1));
            hoverGuide.setAttribute('x2', pt.x.toFixed(1));
            hoverGuide.classList.add('visible');

            dots.forEach((d, idx) => {
                const active = idx === index;
                d.classList.toggle('active', active);
                d.setAttribute('r', active ? '6' : '4');
            });

            /* Keep tooltip safely clamped inside chart container */
            const clampedX = Math.max(88, Math.min(containerWidth - 88, pt.x));
            const tooltipY = pt.y < 86 ? pt.y + 84 : pt.y;
            dom.chartTooltip.style.setProperty('--tt-x', `${clampedX}px`);
            dom.chartTooltip.style.setProperty('--tt-y', `${tooltipY}px`);

            dom.chartTooltip.innerHTML = `
                <div class="tt-month">${escapeHtml(pt.item.fullMonth)}</div>
                <div class="tt-row">
                    <span><span class="tt-dot primary"></span>Total</span>
                    <strong>${pt.item.total} bookings</strong>
                </div>
                <div class="tt-row">
                    <span><span class="tt-dot accent"></span>Confirmed</span>
                    <strong>${pt.item.confirmed} (${pct}%)</strong>
                </div>
            `;
            dom.chartTooltip.hidden = false;
        }

        function hidePointTooltip() {
            hoverGuide.classList.remove('visible');
            dots.forEach((d) => {
                d.classList.remove('active');
                d.setAttribute('r', '4');
            });
            dom.chartTooltip.hidden = true;
        }

        dom.bookingChart.querySelectorAll('.chart-hit-area').forEach((area) => {
            const idx = Number(area.getAttribute('data-hit-index'));
            area.addEventListener('mouseenter', () => showPointTooltip(idx));
            area.addEventListener('focus', () => showPointTooltip(idx));
            area.addEventListener('mouseleave', hidePointTooltip);
            area.addEventListener('blur', hidePointTooltip);
        });
    }

    /* ----------------------------------------------------------------------
       Quick Actions Panel
       ---------------------------------------------------------------------- */
    function renderQuickActions() {
        const arrow = '<svg class="qa-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>';

        dom.quickActionsList.innerHTML = data.quickActions
            .map(
                (action) => `
                    <button
                        type="button"
                        class="quick-action-btn"
                        data-qa-target="${escapeHtml(action.targetView)}"
                        data-qa-label="${escapeHtml(action.title)}"
                    >
                        <span class="qa-icon">${iconSvg(action.icon)}</span>
                        <span class="qa-text">
                            <span class="qa-title">${escapeHtml(action.title)}</span>
                            <span class="qa-desc">${escapeHtml(action.description)}</span>
                        </span>
                        ${arrow}
                    </button>
                `
            )
            .join('');
    }

    /* ----------------------------------------------------------------------
       Popular Destinations (filtered by search input)
       ---------------------------------------------------------------------- */
    function renderDestinations() {
        const query = state.searchQuery.trim().toLowerCase();
        const filtered = data.destinations.filter((dest) => {
            if (!query) return true;
            return (
                dest.name.toLowerCase().includes(query) ||
                dest.location.toLowerCase().includes(query) ||
                dest.category.toLowerCase().includes(query) ||
                dest.description.toLowerCase().includes(query)
            );
        });

        if (!filtered.length) {
            dom.destinationsGrid.innerHTML = `
                <div class="empty-state">
                    <h3>No matching destinations</h3>
                    <p>No sample destinations match &ldquo;${escapeHtml(state.searchQuery)}&rdquo;.</p>
                </div>
            `;
            return 0;
        }

        const pinIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 1 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>';
        const starIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path></svg>';

        dom.destinationsGrid.innerHTML = filtered
            .map(
                (dest) => `
                    <article class="destination-card" tabindex="0" role="button" data-dest-name="${escapeHtml(dest.name)}" aria-label="${escapeHtml(dest.name)} in ${escapeHtml(dest.location)}">
                        <div class="dest-media">
                            <img src="${escapeHtml(dest.image)}" alt="${escapeHtml(dest.alt)}" loading="lazy">
                            <span class="dest-category">${escapeHtml(dest.category)}</span>
                            <span class="dest-rating">${starIcon}${escapeHtml(dest.rating)}</span>
                        </div>
                        <div class="dest-body">
                            <h3 class="dest-name">${escapeHtml(dest.name)}</h3>
                            <div class="dest-location">${pinIcon}<span>${escapeHtml(dest.location)}</span></div>
                            <p class="dest-desc">${escapeHtml(dest.description)}</p>
                            <div class="dest-footer">
                                <span class="dest-tours">${dest.tourCount} active tours</span>
                                <span class="dest-popularity">${escapeHtml(dest.popularity)}</span>
                            </div>
                        </div>
                    </article>
                `
            )
            .join('');

        return filtered.length;
    }

    /* ----------------------------------------------------------------------
       Recent Bookings Table (filtered by search input & status pill)
       ---------------------------------------------------------------------- */
    function renderBookings() {
        const query = state.searchQuery.trim().toLowerCase();
        const sourceRows =
            window.BookingsModule && typeof window.BookingsModule.getDashboardRecentRows === 'function'
                ? window.BookingsModule.getDashboardRecentRows(8)
                : data.recentBookings;
        const filtered = sourceRows.filter((booking) => {
            const statusMatch = state.statusFilter === 'all' || booking.status === state.statusFilter;
            if (!statusMatch) return false;
            if (!query) return true;
            return (
                booking.ref.toLowerCase().includes(query) ||
                booking.customer.toLowerCase().includes(query) ||
                booking.origin.toLowerCase().includes(query) ||
                booking.package.toLowerCase().includes(query) ||
                booking.status.toLowerCase().includes(query)
            );
        });

        if (!filtered.length) {
            dom.bookingsTableBody.innerHTML = `
                <tr>
                    <td colspan="6" class="table-empty">
                        No sample bookings match the current search or status filter.
                    </td>
                </tr>
            `;
            return 0;
        }

        dom.bookingsTableBody.innerHTML = filtered
            .map((booking) => {
                const statusClass = `status-${booking.status.toLowerCase()}`;
                return `
                    <tr>
                        <td><span class="ref-code">${escapeHtml(booking.ref)}</span></td>
                        <td>
                            <div class="customer-cell">
                                <span class="customer-name">${escapeHtml(booking.customer)}</span>
                                <span class="customer-origin">${escapeHtml(booking.origin)}</span>
                            </div>
                        </td>
                        <td><span class="package-name">${escapeHtml(booking.package)}</span></td>
                        <td>${escapeHtml(booking.date)}</td>
                        <td class="col-center"><span class="participant-chip">${booking.participants}</span></td>
                        <td><span class="status-badge ${statusClass}">${escapeHtml(booking.status)}</span></td>
                    </tr>
                `;
            })
            .join('');

        return filtered.length;
    }

    function applySearchAndFilters() {
        const destCount = renderDestinations();
        const bookingCount = renderBookings();
        const hasQuery = state.searchQuery.trim().length > 0;

        dom.searchClearBtn.hidden = !hasQuery;
        dom.searchStatusBar.hidden = !hasQuery;

        if (hasQuery) {
            dom.searchStatusText.textContent = `Search results for "${state.searchQuery.trim()}": ${destCount} destination${destCount === 1 ? '' : 's'} and ${bookingCount} booking${bookingCount === 1 ? '' : 's'} found.`;
        }
    }

    /* ----------------------------------------------------------------------
       Notifications Dropdown
       ---------------------------------------------------------------------- */
    function renderNotifications() {
        const unreadCount = state.notifications.filter((n) => n.unread).length;
        dom.notifDot.hidden = unreadCount === 0;
        dom.notifCountText.textContent =
            unreadCount === 0 ? 'All caught up' : `${unreadCount} unread update${unreadCount === 1 ? '' : 's'}`;
        dom.markAllReadBtn.disabled = unreadCount === 0;

        dom.notificationList.innerHTML = state.notifications
            .map(
                (item) => `
                    <li class="notif-item${item.unread ? ' unread' : ''}" data-notif-id="${escapeHtml(item.id)}" tabindex="0">
                        <span class="notif-marker" aria-hidden="true"></span>
                        <div class="notif-body">
                            <div class="notif-title">${escapeHtml(item.title)}</div>
                            <div class="notif-desc">${escapeHtml(item.description)}</div>
                            <span class="notif-time">${escapeHtml(item.time)}</span>
                        </div>
                    </li>
                `
            )
            .join('');
    }

    /* ----------------------------------------------------------------------
       Dropdown Management
       ---------------------------------------------------------------------- */
    function closeAllDropdowns() {
        dom.notificationPanel.hidden = true;
        dom.profilePanel.hidden = true;
        dom.notificationBtn.setAttribute('aria-expanded', 'false');
        dom.profileBtn.setAttribute('aria-expanded', 'false');
    }

    function toggleDropdown(panel, trigger) {
        const willOpen = panel.hidden;
        closeAllDropdowns();
        if (willOpen) {
            panel.hidden = false;
            trigger.setAttribute('aria-expanded', 'true');
        }
    }

    /* ----------------------------------------------------------------------
       Toast Feedback (clear prototype-only messaging)
       ---------------------------------------------------------------------- */
    function showToast(title, message) {
        const toast = document.createElement('div');
        toast.className = 'toast';
        toast.setAttribute('role', 'status');
        toast.innerHTML = `
            <span class="toast-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <circle cx="12" cy="12" r="9"></circle>
                    <line x1="12" y1="8" x2="12" y2="12"></line>
                    <line x1="12" y1="16" x2="12.01" y2="16"></line>
                </svg>
            </span>
            <div class="toast-body">
                <div class="toast-title">${escapeHtml(title)}</div>
                <div class="toast-message">${escapeHtml(message)}</div>
            </div>
            <button type="button" class="toast-close" aria-label="Dismiss notification">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" width="14" height="14">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
            </button>
        `;

        const dismiss = () => {
            if (!toast.parentNode) return;
            toast.classList.add('leaving');
            window.setTimeout(() => toast.remove(), 210);
        };

        toast.querySelector('.toast-close').addEventListener('click', dismiss);
        dom.toastRegion.appendChild(toast);

        /* Limit visible stack to 3 toasts */
        while (dom.toastRegion.children.length > 3) {
            dom.toastRegion.firstElementChild.remove();
        }

        window.setTimeout(dismiss, 4200);
    }

    /* ----------------------------------------------------------------------
       Event Wiring
       ---------------------------------------------------------------------- */
    function bindEvents() {
        /* Sidebar controls */
        dom.sidebarToggleBtn.addEventListener('click', toggleSidebar);
        dom.sidebarCloseBtn.addEventListener('click', closeMobileSidebar);
        dom.sidebarBackdrop.addEventListener('click', closeMobileSidebar);

        /* Sidebar navigation & brand link */
        dom.sidebar.addEventListener('click', (e) => {
            const target = e.target.closest('[data-view]');
            if (!target) return;
            e.preventDefault();
            navigateTo(target.getAttribute('data-view'));
        });

        /* Theme toggle */
        dom.themeToggleBtn.addEventListener('click', () => {
            applyTheme(getTheme() === 'dark' ? 'light' : 'dark', true);
        });

        /* Dropdown toggles */
        dom.notificationBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleDropdown(dom.notificationPanel, dom.notificationBtn);
        });

        dom.profileBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleDropdown(dom.profilePanel, dom.profileBtn);
        });

        document.addEventListener('click', (e) => {
            if (!e.target.closest('.dropdown-wrap')) {
                closeAllDropdowns();
            }
        });

        /* Notification interactions */
        dom.notificationList.addEventListener('click', (e) => {
            const itemEl = e.target.closest('[data-notif-id]');
            if (!itemEl) return;
            const id = itemEl.getAttribute('data-notif-id');
            const target = state.notifications.find((n) => n.id === id);
            if (target && target.unread) {
                target.unread = false;
                renderNotifications();
            }
        });

        dom.markAllReadBtn.addEventListener('click', () => {
            state.notifications.forEach((n) => {
                n.unread = false;
            });
            renderNotifications();
            showToast('Notifications cleared', 'All sample notifications have been marked as read.');
        });

        /* Profile dropdown menu actions */
        dom.profilePanel.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-profile-action]');
            if (!btn) return;
            const action = btn.getAttribute('data-profile-action');
            closeAllDropdowns();

            if (action === 'settings') {
                navigateTo('settings');
            } else if (action === 'theme') {
                applyTheme(getTheme() === 'dark' ? 'light' : 'dark', true);
            } else if (action === 'help') {
                showToast(
                    'Static Frontend Prototype',
                    'This milestone demonstrates UI layout and interactions using local JS data only. PHP, MySQL, and REST APIs come next.'
                );
            } else if (action === 'signout') {
                if (window.AuthModule) {
                    window.AuthModule.logout();
                }
                showLoginScreen();
                showToast('Signed Out', 'Your demo staff session has been cleared.');
            }
        });

        /* Global search */
        dom.globalSearch.addEventListener('input', (e) => {
            state.searchQuery = e.target.value;
            dom.searchClearBtn.hidden = state.searchQuery.trim().length === 0;
            if (state.activeView === 'destinations' && window.DestinationsModule) {
                window.DestinationsModule.setSearch(state.searchQuery);
                return;
            }
            if (state.activeView === 'packages' && window.TourPackagesModule) {
                window.TourPackagesModule.setSearch(state.searchQuery);
                return;
            }
            if (state.activeView === 'guides' && window.TourGuidesModule) {
                window.TourGuidesModule.setSearch(state.searchQuery);
                return;
            }
            if (state.activeView === 'schedules' && window.TourSchedulesModule) {
                window.TourSchedulesModule.setSearch(state.searchQuery);
                return;
            }
            if (state.activeView === 'bookings' && window.BookingsModule) {
                window.BookingsModule.setSearch(state.searchQuery);
                return;
            }
            if (state.activeView !== 'dashboard') {
                navigateTo('dashboard');
            }
            applySearchAndFilters();
        });

        const clearSearch = () => {
            state.searchQuery = '';
            dom.globalSearch.value = '';
            dom.searchClearBtn.hidden = true;
            if (state.activeView === 'destinations' && window.DestinationsModule) {
                window.DestinationsModule.setSearch('');
            }
            if (state.activeView === 'packages' && window.TourPackagesModule) {
                window.TourPackagesModule.setSearch('');
            }
            if (state.activeView === 'guides' && window.TourGuidesModule) {
                window.TourGuidesModule.setSearch('');
            }
            if (state.activeView === 'schedules' && window.TourSchedulesModule) {
                window.TourSchedulesModule.setSearch('');
            }
            if (state.activeView === 'bookings' && window.BookingsModule) {
                window.BookingsModule.setSearch('');
            }
            applySearchAndFilters();
            dom.globalSearch.focus();
        };

        dom.searchClearBtn.addEventListener('click', clearSearch);
        dom.clearSearchInlineBtn.addEventListener('click', clearSearch);

        /* Welcome CTA buttons */
        document.querySelectorAll('[data-action]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const action = btn.getAttribute('data-action');
                if (action === 'create-tour') {
                    navigateTo('packages');
                    if (window.TourPackagesModule) {
                        window.TourPackagesModule.openAddModal();
                    }
                } else if (action === 'add-destination') {
                    navigateTo('destinations');
                    if (window.DestinationsModule) {
                        window.DestinationsModule.openAddModal();
                    }
                }
            });
        });

        /* Chart range toggle */
        document.querySelectorAll('.seg-btn[data-range]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const range = btn.getAttribute('data-range');
                state.chartRange = range;
                document.querySelectorAll('.seg-btn[data-range]').forEach((el) => {
                    const active = el.getAttribute('data-range') === range;
                    el.classList.toggle('active', active);
                    el.setAttribute('aria-pressed', String(active));
                });
                renderBookingChart();
            });
        });

        /* Booking status filter pills */
        document.querySelectorAll('.filter-pill[data-status-filter]').forEach((pill) => {
            pill.addEventListener('click', () => {
                state.statusFilter = pill.getAttribute('data-status-filter');
                document.querySelectorAll('.filter-pill[data-status-filter]').forEach((el) => {
                    const active = el.getAttribute('data-status-filter') === state.statusFilter;
                    el.classList.toggle('active', active);
                    el.setAttribute('aria-pressed', String(active));
                });
                renderBookings();
            });
        });

        /* Quick actions */
        dom.quickActionsList.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-qa-target]');
            if (!btn) return;
            const target = btn.getAttribute('data-qa-target');
            const label = btn.getAttribute('data-qa-label');
            navigateTo(target);
            if (target === 'destinations' && window.DestinationsModule) {
                window.DestinationsModule.openAddModal();
                return;
            }
            if (target === 'packages' && window.TourPackagesModule) {
                window.TourPackagesModule.openAddModal();
                return;
            }
            if (target === 'guides' && window.TourGuidesModule) {
                window.TourGuidesModule.openAddModal();
                return;
            }
            if (target === 'bookings' && window.BookingsModule) {
                return;
            }
            showToast(
                `${label} (Placeholder)`,
                'Opened the planned module preview. Backend functionality is not implemented yet.'
            );
        });

        /* Shortcut buttons inside dashboard */
        document.querySelectorAll('[data-nav-shortcut]').forEach((btn) => {
            btn.addEventListener('click', () => {
                navigateTo(btn.getAttribute('data-nav-shortcut'));
            });
        });

        /* Destination card click / Enter key feedback */
        dom.destinationsGrid.addEventListener('click', (e) => {
            const card = e.target.closest('[data-dest-name]');
            if (!card) return;
            const name = card.getAttribute('data-dest-name');
            showToast(
                `${name} — Sample Destination`,
                'Detailed destination profiles and tour package listings will be connected in a future milestone.'
            );
        });

        dom.destinationsGrid.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            const card = e.target.closest('[data-dest-name]');
            if (!card) return;
            e.preventDefault();
            card.click();
        });

        /* Placeholder view buttons */
        dom.placeholderView.addEventListener('click', (e) => {
            if (e.target.closest('[data-return-dashboard]')) {
                navigateTo('dashboard');
                return;
            }
            const infoBtn = e.target.closest('[data-preview-notice]');
            if (infoBtn) {
                const modName = infoBtn.getAttribute('data-preview-notice');
                showToast(
                    `${modName} — Planned Milestone`,
                    'This frontend prototype covers the Admin Dashboard overview only. Management CRUD arrives with PHP & MySQL.'
                );
            }
        });

        /* Keyboard Escape handler */
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                if (
                    (window.DestinationsModule && window.DestinationsModule.hasOpenModal()) ||
                    (window.TourPackagesModule && window.TourPackagesModule.hasOpenModal()) ||
                    (window.TourGuidesModule && window.TourGuidesModule.hasOpenModal()) ||
                    (window.TourSchedulesModule && window.TourSchedulesModule.hasOpenModal()) ||
                    (window.BookingsModule && window.BookingsModule.hasOpenModal()) ||
                    (window.UsersModule && window.UsersModule.hasOpenModal())
                ) {
                    return;
                }
                closeAllDropdowns();
                closeMobileSidebar();
            }
        });

        /* Responsive chart redraw */
        let resizeTimer = null;
        window.addEventListener('resize', () => {
            if (!isMobile()) {
                dom.appShell.classList.remove('mobile-nav-open');
            }
            window.clearTimeout(resizeTimer);
            resizeTimer = window.setTimeout(() => {
                if (state.activeView === 'dashboard') {
                    renderBookingChart();
                }
            }, 120);
        });
    }

    /* ----------------------------------------------------------------------
       Initialize Application
       ---------------------------------------------------------------------- */
    function syncDestinationCounts(destStats) {
        if (!destStats) return;

        const navItem = data.navigation
            .flatMap((g) => g.items)
            .find((i) => i.id === 'destinations');
        if (navItem) {
            navItem.badge = String(destStats.total);
            renderSidebar();
        }

        const destStatCard = data.stats.find((s) => s.id === 'destinations');
        if (destStatCard) {
            destStatCard.value = destStats.total;
            destStatCard.formatted = destStats.total.toLocaleString();
            destStatCard.trend = `${destStats.active} active`;
            destStatCard.comparison = `in ${destStats.regions} region${destStats.regions === 1 ? '' : 's'}`;
            renderStats();
        }

        /* Keep live destination names & deleted states synchronized in Tour Packages, Schedules & Reports */
        if (window.TourPackagesModule && typeof window.TourPackagesModule.refresh === 'function') {
            window.TourPackagesModule.refresh();
        }
        if (window.TourSchedulesModule && typeof window.TourSchedulesModule.refresh === 'function') {
            window.TourSchedulesModule.refresh();
        }
        if (window.ReportsModule && typeof window.ReportsModule.refresh === 'function') {
            window.ReportsModule.refresh();
        }
    }

    function syncPackageCounts(pkgStats) {
        if (!pkgStats) return;

        const navItem = data.navigation
            .flatMap((g) => g.items)
            .find((i) => i.id === 'packages');
        if (navItem) {
            navItem.badge = String(pkgStats.total);
            renderSidebar();
        }

        const pkgStatCard = data.stats.find((s) => s.id === 'packages');
        if (pkgStatCard) {
            pkgStatCard.value = pkgStats.total;
            pkgStatCard.formatted = pkgStats.total.toLocaleString();
            pkgStatCard.trend = `${pkgStats.active} active`;
            pkgStatCard.comparison = `${pkgStats.draft} draft · ${pkgStats.inactive} inactive`;
            renderStats();
        }

        if (window.TourSchedulesModule && typeof window.TourSchedulesModule.refresh === 'function') {
            window.TourSchedulesModule.refresh();
        }
    }

    function syncGuideCounts(guideStats) {
        if (!guideStats) return;

        const navItem = data.navigation
            .flatMap((g) => g.items)
            .find((i) => i.id === 'guides');
        if (navItem) {
            navItem.badge = String(guideStats.total);
            renderSidebar();
        }

        const guideStatCard = data.stats.find((s) => s.id === 'guides');
        if (guideStatCard) {
            guideStatCard.value = guideStats.active;
            guideStatCard.formatted = guideStats.active.toLocaleString();
            guideStatCard.trend = `${guideStats.available} available`;
            guideStatCard.comparison = `of ${guideStats.total} total`;
            renderStats();
        }

        if (window.TourSchedulesModule && typeof window.TourSchedulesModule.refresh === 'function') {
            window.TourSchedulesModule.refresh();
        }
    }

    function renderScheduleStrip(schedStats) {
        if (!dom.dashboardScheduleStrip || !schedStats) return;
        dom.dashboardScheduleStrip.innerHTML = `
            <div class="strip-label">
                ${iconSvg('schedules')}
                <span>Tour Schedules Overview</span>
            </div>
            <div class="strip-metrics">
                <button type="button" class="strip-pill" data-strip-nav="schedules">
                    <strong>${schedStats.upcoming}</strong>
                    <span>Upcoming</span>
                </button>
                <button type="button" class="strip-pill strip-pill-gold" data-strip-nav="schedules">
                    <strong>${schedStats.ongoing}</strong>
                    <span>Ongoing</span>
                </button>
                <button type="button" class="strip-pill" data-strip-nav="schedules">
                    <strong>${schedStats.completed}</strong>
                    <span>Completed</span>
                </button>
                <button type="button" class="strip-pill" data-strip-nav="schedules">
                    <strong>${schedStats.totalSeatsOpen}</strong>
                    <span>Open Spaces</span>
                </button>
            </div>
            <button type="button" class="text-link-btn" data-strip-nav="schedules">Manage Schedules &rarr;</button>
        `;
    }

    function syncScheduleCounts(schedStats) {
        if (!schedStats) return;

        const navItem = data.navigation
            .flatMap((g) => g.items)
            .find((i) => i.id === 'schedules');
        if (navItem) {
            navItem.badge = String(schedStats.total);
            renderSidebar();
        }
        renderScheduleStrip(schedStats);
        if (window.BookingsModule && typeof window.BookingsModule.refresh === 'function') {
            window.BookingsModule.refresh();
        }
    }

    function renderBookingFinanceStrip(bkStats) {
        if (!dom.dashboardBookingStrip || !bkStats) return;
        const fmt = (n) => `$${Math.round(Number(n) || 0).toLocaleString('en-US')}`;
        dom.dashboardBookingStrip.innerHTML = `
            <div class="strip-label">
                ${iconSvg('wallet')}
                <span>Booking Revenue &amp; Balances (Demo)</span>
            </div>
            <div class="strip-metrics">
                <button type="button" class="strip-pill" data-strip-nav="bookings">
                    <strong>${fmt(bkStats.activeRevenue)}</strong>
                    <span>Total Revenue</span>
                </button>
                <button type="button" class="strip-pill" data-strip-nav="bookings">
                    <strong>${fmt(bkStats.collected)}</strong>
                    <span>Collected</span>
                </button>
                <button type="button" class="strip-pill strip-pill-gold" data-strip-nav="bookings">
                    <strong>${fmt(bkStats.outstanding)}</strong>
                    <span>Outstanding</span>
                </button>
                <button type="button" class="strip-pill" data-strip-nav="bookings">
                    <strong>${bkStats.cancelled}</strong>
                    <span>Cancelled</span>
                </button>
            </div>
            <button type="button" class="text-link-btn" data-strip-nav="bookings">Manage Bookings &rarr;</button>
        `;
    }

    function syncBookingCounts(bkStats) {
        if (!bkStats) return;

        const navItem = data.navigation
            .flatMap((g) => g.items)
            .find((i) => i.id === 'bookings');
        if (navItem) {
            navItem.badge = String(bkStats.total);
            renderSidebar();
        }

        const bkStatCard = data.stats.find((s) => s.id === 'bookings');
        if (bkStatCard) {
            bkStatCard.value = bkStats.total;
            bkStatCard.formatted = bkStats.total.toLocaleString();
            bkStatCard.trend = `${bkStats.confirmed} confirmed`;
            bkStatCard.comparison = `${bkStats.pending} pending · ${bkStats.cancelled} cancelled`;
            renderStats();
        }

        renderBookingFinanceStrip(bkStats);
        renderBookings();
        if (window.ReportsModule && typeof window.ReportsModule.refresh === 'function') {
            window.ReportsModule.refresh();
        }
    }

    function syncUserCounts(userStats) {
        if (!userStats) return;
        const navItem = data.navigation
            .flatMap((g) => g.items)
            .find((i) => i.id === 'users');
        if (navItem) {
            navItem.badge = String(userStats.total);
            renderSidebar();
        }
        if (dom.dashboardStaffStrip) {
            const auth = window.AuthModule;
            const user = auth ? auth.getCurrentUser() : null;
            dom.dashboardStaffStrip.hidden = !user || !auth.hasPermission('manage_users', user);
            dom.dashboardStaffStrip.innerHTML = `
                <div class="strip-label">
                    ${iconSvg('users')}
                    <span>Staff Accounts (Admin Only)</span>
                </div>
                <div class="strip-metrics">
                    <button type="button" class="strip-pill" data-strip-nav="users">
                        <strong>${userStats.total}</strong><span>Total Staff</span>
                    </button>
                    <button type="button" class="strip-pill" data-strip-nav="users">
                        <strong>${userStats.active}</strong><span>Active</span>
                    </button>
                    <button type="button" class="strip-pill strip-pill-gold" data-strip-nav="users">
                        <strong>${userStats.guides}</strong><span>Guide Accounts</span>
                    </button>
                </div>
                <button type="button" class="text-link-btn" data-strip-nav="users">Manage Users &rarr;</button>
            `;
        }
    }

    function showLoginScreen() {
        if (dom.appShell) dom.appShell.hidden = true;
        if (dom.loginScreen) dom.loginScreen.hidden = false;
        if (dom.loginErrorBox) dom.loginErrorBox.hidden = true;
        if (dom.loginPasswordInput) dom.loginPasswordInput.value = '';
    }

    function enterAuthenticatedApp(user) {
        if (dom.loginScreen) dom.loginScreen.hidden = true;
        if (dom.appShell) dom.appShell.hidden = false;
        renderWelcomeMeta();
        if (window.UsersModule) syncUserCounts(window.UsersModule.getStats());

        const rawHash = window.location.hash.replace(/^#/, '');
        const target = rawHash || window.AuthModule.getDefaultView(user);
        navigateTo(target, Boolean(rawHash));
    }

    function bindAuthEvents() {
        if (dom.loginForm) {
            dom.loginForm.addEventListener('submit', (e) => {
                e.preventDefault();
                if (!window.AuthModule) return;
                const res = window.AuthModule.login(
                    dom.loginEmailInput.value,
                    dom.loginPasswordInput.value
                );
                if (!res.ok) {
                    dom.loginErrorBox.textContent = res.error;
                    dom.loginErrorBox.hidden = false;
                    return;
                }
                dom.loginErrorBox.hidden = true;
                enterAuthenticatedApp(res.user);
                showToast('Welcome Back', `Signed in as ${res.user.fullName} (${res.user.role}).`);
            });
        }

        document.querySelectorAll('[data-demo-email]').forEach((btn) => {
            btn.addEventListener('click', () => {
                dom.loginEmailInput.value = btn.getAttribute('data-demo-email');
                dom.loginPasswordInput.value = 'Demo@2026';
                dom.loginErrorBox.hidden = true;
                dom.loginEmailInput.focus();
            });
        });

        if (dom.accessDeniedView) {
            dom.accessDeniedView.addEventListener('click', (e) => {
                const btn = e.target.closest('[data-denied-home]');
                if (btn) navigateTo(btn.getAttribute('data-denied-home'));
            });
        }

        if (dom.guideDashboardView) {
            dom.guideDashboardView.addEventListener('change', (e) => {
                const sel = e.target.closest('[data-guide-tour-status]');
                if (!sel || !window.TourSchedulesModule) return;
                const schedId = sel.getAttribute('data-guide-tour-status');
                if (typeof window.TourSchedulesModule.updateStatus === 'function') {
                    window.TourSchedulesModule.updateStatus(schedId, sel.value);
                    renderGuideDashboard(window.AuthModule.getCurrentUser());
                }
            });
        }

        if (dom.dashboardStaffStrip) {
            dom.dashboardStaffStrip.addEventListener('click', (e) => {
                if (e.target.closest('[data-strip-nav="users"]')) {
                    navigateTo('users');
                }
            });
        }

        /* Enforce RBAC on manual URL hash changes */
        window.addEventListener('hashchange', () => {
            const user = window.AuthModule ? window.AuthModule.getCurrentUser() : null;
            if (!user) {
                showLoginScreen();
                return;
            }
            const nextView = window.location.hash.replace(/^#/, '');
            if (nextView && nextView !== state.activeView) {
                navigateTo(nextView, true);
            }
        });
    }

    function init() {
        applyTheme(getTheme(), false);
        initSidebarState();
        renderWelcomeMeta();
        renderSidebar();
        if (window.DestinationsModule) {
            window.DestinationsModule.init({
                showToast,
                navigateToDashboard: () => navigateTo('dashboard'),
                onDataChange: syncDestinationCounts
            });
        }
        if (window.TourPackagesModule) {
            window.TourPackagesModule.init({
                showToast,
                navigateToDashboard: () => navigateTo('dashboard'),
                onDataChange: syncPackageCounts
            });
        }
        if (window.TourGuidesModule) {
            window.TourGuidesModule.init({
                showToast,
                navigateToDashboard: () => navigateTo('dashboard'),
                onDataChange: syncGuideCounts
            });
        }
        if (window.TourSchedulesModule) {
            window.TourSchedulesModule.init({
                showToast,
                navigateToDashboard: () => navigateTo('dashboard'),
                onDataChange: syncScheduleCounts
            });
        }
        if (window.BookingsModule) {
            window.BookingsModule.init({
                showToast,
                navigateToDashboard: () => navigateTo('dashboard'),
                onDataChange: syncBookingCounts
            });
        }
        if (window.UsersModule) {
            window.UsersModule.init({
                showToast,
                navigateToDashboard: () => navigateTo('dashboard'),
                onDataChange: syncUserCounts
            });
        }
        if (window.ReportsModule) {
            window.ReportsModule.init({
                showToast,
                navigateToDashboard: () => navigateTo('dashboard')
            });
        }
        if (dom.dashboardScheduleStrip) {
            dom.dashboardScheduleStrip.addEventListener('click', (e) => {
                if (e.target.closest('[data-strip-nav="schedules"]')) {
                    navigateTo('schedules');
                }
            });
        }
        if (dom.dashboardBookingStrip) {
            dom.dashboardBookingStrip.addEventListener('click', (e) => {
                if (e.target.closest('[data-strip-nav="bookings"]')) {
                    navigateTo('bookings');
                }
            });
        }
        if (!window.DestinationsModule && !window.TourPackagesModule && !window.TourGuidesModule && !window.BookingsModule) {
            renderStats();
        }
        renderQuickActions();
        renderNotifications();
        applySearchAndFilters();
        renderBookingChart();
        bindEvents();
        bindAuthEvents();

        /* Gate entry behind demo authentication session */
        const activeUser = window.AuthModule ? window.AuthModule.getCurrentUser() : null;
        if (activeUser) {
            enterAuthenticatedApp(activeUser);
        } else {
            showLoginScreen();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
