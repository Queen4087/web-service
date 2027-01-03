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
        liveTrends: null,
        liveDashboard: null,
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
        paymentsView: document.getElementById('paymentsView'),
        usersView: document.getElementById('usersView'),
        reportsView: document.getElementById('reportsView'),
        guideDashboardView: document.getElementById('guideDashboardView'),
        guidePackagesView: document.getElementById('guidePackagesView'),
        guideTasksView: document.getElementById('guideTasksView'),
        accessDeniedView: document.getElementById('accessDeniedView'),
        settingsView: document.getElementById('settingsView'),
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
            dom.paymentsView,
            dom.usersView,
            dom.reportsView,
            dom.guideDashboardView,
            dom.guidePackagesView,
            dom.guideTasksView,
            dom.accessDeniedView,
            dom.settingsView,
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

    async function renderGuideDashboard(user) {
        if (!dom.guideDashboardView || !user) return;
        const api = window.ApiClient;
        if (!api) return;
        dom.guideDashboardView.innerHTML = api.renderLoading('Loading your assigned schedules...');
        try {
            const res = await api.get('/schedules', { page: 1, per_page: 100, sort: 'departure_date', order: 'asc' });
            const assigned = (res.data && res.data.items) || [];
            const upcomingCount = assigned.filter((s) => s.status === 'Upcoming').length;
            const ongoingCount = assigned.filter((s) => s.status === 'Ongoing').length;
            const completedCount = assigned.filter((s) => s.status === 'Completed').length;

            const cardsHtml = assigned.length
                ? assigned.map((s) => `
                    <article class="card guide-tour-card">
                        <div class="bk-card-head">
                            <div>
                                <span class="ref-code">${escapeHtml(s.id)}</span>
                                <h3 class="sched-card-title">${escapeHtml((s.package && s.package.name) || s.package_id)}</h3>
                                <span class="customer-origin">${escapeHtml(s.departure_date)} &rarr; ${escapeHtml(s.return_date)}</span>
                            </div>
                            <span class="status-badge ${s.status === 'Ongoing' ? 'sched-ongoing' : (s.status === 'Completed' ? 'status-confirmed' : (s.status === 'Cancelled' ? 'status-cancelled' : 'sched-upcoming'))}">${escapeHtml(s.status)}</span>
                        </div>
                        <div class="bk-trip-meta">
                            <strong>Occupancy: ${Number(s.booked_participants || 0)} / ${Number(s.max_participants || 0)} guests</strong>
                            <span class="customer-origin">Read-only view · Status updates require Manager or Admin access.</span>
                        </div>
                        ${s.notes ? `<p class="guide-exp-text">${escapeHtml(s.notes)}</p>` : ''}
                    </article>
                `).join('')
                : '<div class="empty-state dest-empty"><h3>No tours assigned yet</h3><p>When a Manager assigns you to a departure, it will appear here.</p></div>';

            dom.guideDashboardView.innerHTML = `
                <header class="page-header-card">
                    <div class="page-header-copy">
                        <span class="eyebrow">Tour Guide Workspace &middot; Live MySQL API</span>
                        <h1 class="welcome-title page-title">Welcome, ${escapeHtml(user.fullName)}</h1>
                        <p class="welcome-subtitle">
                            Read-only overview of your assigned departures. Administrative CRUD and financial records are restricted by server-side RBAC.
                        </p>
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
        } catch (err) {
            dom.guideDashboardView.innerHTML = api.renderError(api.firstErrorMessage(err, 'Could not load assigned schedules.'));
        }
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
            if (window.GuidePortalModule) {
                window.GuidePortalModule.renderDashboard();
            } else {
                renderGuideDashboard(user);
            }
        } else if (requested === 'guide-packages') {
            if (dom.guidePackagesView) dom.guidePackagesView.hidden = false;
            dom.breadcrumbCurrent.textContent = 'My Packages';
            if (window.GuidePortalModule) window.GuidePortalModule.renderPackages();
        } else if (requested === 'guide-tasks') {
            if (dom.guideTasksView) dom.guideTasksView.hidden = false;
            dom.breadcrumbCurrent.textContent = 'My Tasks';
            if (window.GuidePortalModule) window.GuidePortalModule.renderTasks();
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
        } else if (requested === 'payments' && window.PaymentsModule) {
            dom.paymentsView.hidden = false;
            dom.breadcrumbCurrent.textContent = 'Payments & Refunds';
            window.PaymentsModule.render();
        } else if (requested === 'users' && window.UsersModule) {
            dom.usersView.hidden = false;
            dom.breadcrumbCurrent.textContent = 'User Management';
            window.UsersModule.render();
        } else if (requested === 'reports' && window.ReportsModule) {
            dom.reportsView.hidden = false;
            dom.breadcrumbCurrent.textContent = 'Reports & Analytics';
            window.ReportsModule.render();
        } else if (requested === 'settings' && dom.settingsView) {
            dom.settingsView.hidden = false;
            dom.breadcrumbCurrent.textContent = 'Settings';
            renderSettingsView(user);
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

    function renderSettingsView(user) {
        if (!dom.settingsView || !user) return;
        const auth = window.AuthModule;
        const api = window.ApiClient;
        const roleLabel = auth ? auth.getRoleConfig(user.role).label : user.role;

        dom.settingsView.innerHTML = `
            <header class="page-header-card">
                <div class="page-header-copy">
                    <span class="eyebrow">Account &amp; Security &middot; <span class="api-status-chip is-live">Live MySQL API</span></span>
                    <h1 class="welcome-title page-title">Settings</h1>
                    <p class="welcome-subtitle">Review your account details and update your password securely.</p>
                </div>
            </header>

            <div class="settings-grid">
                <section class="panel settings-card" aria-labelledby="settingsProfileTitle">
                    <div class="panel-header">
                        <div>
                            <h2 class="panel-title" id="settingsProfileTitle">Account Profile</h2>
                            <p class="panel-subtitle">Your active staff account information.</p>
                        </div>
                        <span class="status-badge status-confirmed">${escapeHtml(user.status || 'Active')}</span>
                    </div>
                    <div class="settings-profile-head">
                        <span class="avatar avatar-lg">${escapeHtml(auth ? auth.getInitials(user.fullName) : 'U')}</span>
                        <div>
                            <strong>${escapeHtml(user.fullName)}</strong>
                            <span>${escapeHtml(user.email)}</span>
                        </div>
                    </div>
                    <dl class="settings-meta-list">
                        <div><dt>Role</dt><dd>${escapeHtml(roleLabel)}</dd></div>
                        <div><dt>Account ID</dt><dd><code>${escapeHtml(user.id)}</code></dd></div>
                        ${user.guideId ? `<div><dt>Linked Guide Profile</dt><dd><code>${escapeHtml(user.guideId)}</code></dd></div>` : ''}
                    </dl>
                    <p class="settings-note">
                        Name, email address, role, and account status are managed by an Administrator under User Management.
                    </p>
                </section>

                <section class="panel settings-card" aria-labelledby="settingsPasswordTitle">
                    <div class="panel-header">
                        <div>
                            <h2 class="panel-title" id="settingsPasswordTitle">Change Password</h2>
                            <p class="panel-subtitle">Replace your initial or temporary password with your own.</p>
                        </div>
                    </div>
                    <form id="staffChangePasswordForm" class="settings-form" novalidate>
                        <input type="text" name="username" value="${escapeHtml(user.email)}" autocomplete="username" hidden aria-hidden="true" tabindex="-1">

                        <div class="form-group">
                            <label class="form-label" for="staffCurrentPassword">Current Password <span class="req">*</span></label>
                            <input type="password" id="staffCurrentPassword" class="form-control" autocomplete="current-password" placeholder="Enter current password" required>
                            <span class="field-error" id="staffCurPassError" role="alert"></span>
                        </div>

                        <div class="form-group">
                            <label class="form-label" for="staffNewPassword">New Password <span class="req">*</span></label>
                            <input type="password" id="staffNewPassword" class="form-control" autocomplete="new-password" placeholder="Min 8 chars, letter and number" required>
                            <span class="field-error" id="staffNewPassError" role="alert"></span>
                        </div>

                        <div class="form-group">
                            <label class="form-label" for="staffConfirmPassword">Confirm New Password <span class="req">*</span></label>
                            <input type="password" id="staffConfirmPassword" class="form-control" autocomplete="new-password" placeholder="Repeat new password" required>
                            <span class="field-error" id="staffConfirmPassError" role="alert"></span>
                        </div>

                        <div class="settings-security-notice">
                            Changing your password immediately signs out all active sessions on every device. You will sign back in with your new password.
                        </div>

                        <div class="login-error" id="staffPasswordGlobalError" role="alert" hidden></div>

                        <div class="settings-form-actions">
                            <button type="submit" class="btn btn-primary" id="staffPasswordSubmitBtn">Update Password</button>
                        </div>
                    </form>
                </section>
            </div>
        `;

        const form = document.getElementById('staffChangePasswordForm');
        const curInput = document.getElementById('staffCurrentPassword');
        const newInput = document.getElementById('staffNewPassword');
        const confInput = document.getElementById('staffConfirmPassword');
        const submitBtn = document.getElementById('staffPasswordSubmitBtn');
        const globalErr = document.getElementById('staffPasswordGlobalError');

        const clearErrors = () => {
            ['staffCurPassError', 'staffNewPassError', 'staffConfirmPassError'].forEach((id) => {
                const el = document.getElementById(id);
                if (el) el.textContent = '';
            });
            if (globalErr) {
                globalErr.textContent = '';
                globalErr.hidden = true;
            }
        };

        if (form) {
            form.addEventListener('submit', async (ev) => {
                ev.preventDefault();
                clearErrors();

                const currentPassword = curInput.value;
                const newPassword = newInput.value;
                const confirmPassword = confInput.value;

                if (!currentPassword) {
                    document.getElementById('staffCurPassError').textContent = 'Please enter your current password.';
                    curInput.focus();
                    return;
                }
                if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
                    document.getElementById('staffNewPassError').textContent = 'New password must be at least 8 characters and contain both a letter and a number.';
                    newInput.focus();
                    return;
                }
                if (newPassword === currentPassword) {
                    document.getElementById('staffNewPassError').textContent = 'New password must be different from your current password.';
                    newInput.focus();
                    return;
                }
                if (confirmPassword !== newPassword) {
                    document.getElementById('staffConfirmPassError').textContent = 'New password confirmation does not match.';
                    confInput.focus();
                    return;
                }

                if (api) api.setButtonLoading(submitBtn, true, 'Updating...');
                try {
                    const prevEmail = user.email;
                    await auth.changePassword({
                        current_password: currentPassword,
                        new_password: newPassword,
                        new_password_confirmation: confirmPassword
                    });
                    form.reset();
                    showLoginScreen('Password changed successfully. Please sign in again with your new password.');
                    if (dom.loginEmailInput && prevEmail) dom.loginEmailInput.value = prevEmail;
                    if (dom.loginPasswordInput) dom.loginPasswordInput.focus();
                    showToast('Password updated', 'Please sign in again using your new password.');
                } catch (err) {
                    if (api) {
                        api.applyServerFieldErrors(err, {
                            current_password: 'staffCurPassError',
                            new_password: 'staffNewPassError',
                            new_password_confirmation: 'staffConfirmPassError'
                        });
                    }
                    const msg = api ? api.firstErrorMessage(err, 'Could not change password.') : 'Could not change password.';
                    if (globalErr) {
                        globalErr.textContent = msg;
                        globalErr.hidden = false;
                    }
                    showToast('Password update failed', msg);
                } finally {
                    if (api) api.setButtonLoading(submitBtn, false);
                }
            });
        }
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
        const all = Array.isArray(state.liveTrends) ? state.liveTrends : [];
        return state.chartRange === '6m' ? all.slice(-6) : all.slice();
    }

    async function loadDashboardSummary() {
        const api = window.ApiClient;
        const auth = window.AuthModule;
        const user = auth ? auth.getCurrentUser() : null;
        if (!api || !user || !auth.hasPermission('manage_bookings', user)) return;
        try {
            const year = String(new Date().getFullYear());
            const res = await api.get('/reports/dashboard', { from: `${year}-01-01`, to: `${year}-12-31` });
            const d = res && res.data;
            if (!d || d.scope !== 'management') return;
            state.liveDashboard = d;
            state.liveTrends = Array.isArray(d.booking_trends)
                ? d.booking_trends.map((t) => ({
                    month: t.period,
                    fullMonth: t.period,
                    total: Number(t.total || 0),
                    confirmed: Number(t.confirmed || 0)
                }))
                : [];

            // Populate KPI cards strictly from authoritative API summary
            const destCard = data.stats.find((s) => s.id === 'destinations');
            if (destCard && d.destinations) {
                destCard.value = d.destinations.active;
                destCard.formatted = Number(d.destinations.active).toLocaleString();
                destCard.trend = 'Active';
                destCard.comparison = 'Live database';
            }
            const pkgCard = data.stats.find((s) => s.id === 'packages');
            if (pkgCard && d.packages) {
                pkgCard.value = d.packages.active;
                pkgCard.formatted = Number(d.packages.active).toLocaleString();
                pkgCard.trend = 'Active';
                pkgCard.comparison = 'Live database';
            }
            const guideCard = data.stats.find((s) => s.id === 'guides');
            if (guideCard && d.guides) {
                guideCard.value = d.guides.active;
                guideCard.formatted = Number(d.guides.active).toLocaleString();
                guideCard.trend = 'Active';
                guideCard.comparison = 'Live database';
            }
            const bkCard = data.stats.find((s) => s.id === 'bookings');
            if (bkCard && d.bookings) {
                bkCard.value = d.bookings.total;
                bkCard.formatted = Number(d.bookings.total).toLocaleString();
                bkCard.trend = `${d.bookings.confirmed} confirmed`;
                bkCard.comparison = `${d.bookings.pending} pending · ${d.bookings.cancelled} cancelled`;
            }
            renderStats();
            if (d.schedules) renderScheduleStrip(Object.assign({ totalSeatsOpen: '—' }, d.schedules));

            if (dom.dashboardBookingStrip && d.financial && auth.hasPermission('view_financials', user)) {
                const fmt = (n) => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                dom.dashboardBookingStrip.innerHTML = `
                    <div class="strip-label">
                        ${iconSvg('wallet')}
                        <span>Financial Summary (Completed Ledger)</span>
                    </div>
                    <div class="strip-metrics">
                        <button type="button" class="strip-pill" data-strip-nav="payments">
                            <strong>${fmt(d.financial.gross_completed_payments)}</strong>
                            <span>Completed Payments</span>
                        </button>
                        <button type="button" class="strip-pill" data-strip-nav="payments">
                            <strong>${fmt(d.financial.completed_refunds_total)}</strong>
                            <span>Refunds</span>
                        </button>
                        <button type="button" class="strip-pill" data-strip-nav="payments">
                            <strong>${fmt(d.financial.net_collected)}</strong>
                            <span>Net Collected</span>
                        </button>
                        <button type="button" class="strip-pill strip-pill-gold" data-strip-nav="payments">
                            <strong>${fmt(d.financial.outstanding_balance)}</strong>
                            <span>Outstanding</span>
                        </button>
                    </div>
                    <button type="button" class="text-link-btn" data-strip-nav="payments">View Ledger &rarr;</button>
                `;
            } else if (dom.dashboardBookingStrip && d.bookings) {
                renderBookingFinanceStrip(d.bookings);
            }
            renderBookingChart();
        } catch (err) {
            if (dom.chartSummary) {
                dom.chartSummary.innerHTML = `<div class="summary-metric"><span>Dashboard API error</span><strong>${escapeHtml(err.message || 'Retry')}</strong></div>`;
            }
        }
    }

    function renderBookingChart() {
        const series = getChartSeries();
        if (!dom.bookingChart) return;
        if (!series.length) {
            dom.bookingChart.innerHTML = '';
            if (dom.chartSummary) {
                dom.chartSummary.innerHTML = '<div class="summary-metric"><span>No booking trends recorded for this period yet.</span></div>';
            }
            return;
        }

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
            return pad.left + (plotW * idx) / Math.max(series.length - 1, 1);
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
        if (!dom.destinationsGrid) return 0;
        const query = state.searchQuery.trim().toLowerCase();
        const liveRecords =
            window.DestinationsModule && typeof window.DestinationsModule.getRecords === 'function'
                ? window.DestinationsModule.getRecords()
                : [];

        const filtered = liveRecords.filter((dest) => {
            if (!query) return true;
            return (
                String(dest.name || '').toLowerCase().includes(query) ||
                String(dest.city || '').toLowerCase().includes(query) ||
                String(dest.region || '').toLowerCase().includes(query) ||
                String(dest.shortDescription || '').toLowerCase().includes(query)
            );
        });

        if (!liveRecords.length) {
            dom.destinationsGrid.innerHTML = `
                <div class="empty-state">
                    <h3>No destinations available</h3>
                    <p>Live destinations will appear here once loaded from the API.</p>
                </div>
            `;
            return 0;
        }

        if (!filtered.length) {
            dom.destinationsGrid.innerHTML = `
                <div class="empty-state">
                    <h3>No matching destinations</h3>
                    <p>No live destinations match &ldquo;${escapeHtml(state.searchQuery)}&rdquo;.</p>
                </div>
            `;
            return 0;
        }

        const pinIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 1 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>';

        dom.destinationsGrid.innerHTML = filtered
            .slice(0, 8)
            .map(
                (dest) => {
                    const location = [dest.city, dest.region].filter(Boolean).join(', ');
                    const pkgCount = Number(dest.packageCount || 0);
                    return `
                        <article class="destination-card" tabindex="0" role="button" data-dest-name="${escapeHtml(dest.name)}" aria-label="${escapeHtml(dest.name)} in ${escapeHtml(location)}">
                            <div class="dest-media">
                                <img src="${escapeHtml(dest.image)}" alt="${escapeHtml(dest.imageAlt || dest.name)}" loading="lazy">
                                <span class="dest-category">${escapeHtml(dest.region || 'Ethiopia')}</span>
                            </div>
                            <div class="dest-body">
                                <h3 class="dest-name">${escapeHtml(dest.name)}</h3>
                                <div class="dest-location">${pinIcon}<span>${escapeHtml(location || '—')}</span></div>
                                <p class="dest-desc">${escapeHtml(dest.shortDescription || '')}</p>
                                <div class="dest-footer">
                                    <span class="dest-tours">${pkgCount} package${pkgCount === 1 ? '' : 's'}</span>
                                    <span class="status-badge status-${escapeHtml(String(dest.status || 'Active').toLowerCase())}">${escapeHtml(dest.status || 'Active')}</span>
                                </div>
                            </div>
                        </article>
                    `;
                }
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
                    window.AuthModule.logout().then(() => {
                        showLoginScreen();
                        showToast('Signed Out', 'Your server session has been terminated.');
                    });
                } else {
                    showLoginScreen();
                }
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
                window.DestinationsModule.openCreateModal();
                return;
            }
            if (target === 'packages' && window.TourPackagesModule) {
                window.TourPackagesModule.openCreateModal();
                return;
            }
            if (target === 'guides' && window.TourGuidesModule) {
                window.TourGuidesModule.openCreateModal();
                return;
            }
            if (target === 'schedules' && window.TourSchedulesModule) {
                window.TourSchedulesModule.openCreateModal();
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

        /* Keep dashboard destinations grid synchronized without cascading API refreshes */
        renderDestinations();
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

        /* Avoid cascading API refresh loops */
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

        /* Avoid cascading API refresh loops */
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
    }

    function renderBookingFinanceStrip(bkStats) {
        if (!dom.dashboardBookingStrip || !bkStats) return;
        dom.dashboardBookingStrip.innerHTML = `
            <div class="strip-label">
                ${iconSvg('wallet')}
                <span>Bookings Overview (Live API)</span>
            </div>
            <div class="strip-metrics">
                <button type="button" class="strip-pill" data-strip-nav="bookings">
                    <strong>${bkStats.total || 0}</strong>
                    <span>Total</span>
                </button>
                <button type="button" class="strip-pill" data-strip-nav="bookings">
                    <strong>${bkStats.confirmed || 0}</strong>
                    <span>Confirmed</span>
                </button>
                <button type="button" class="strip-pill strip-pill-gold" data-strip-nav="bookings">
                    <strong>${bkStats.pending || 0}</strong>
                    <span>Pending</span>
                </button>
                <button type="button" class="strip-pill" data-strip-nav="bookings">
                    <strong>${bkStats.cancelled || 0}</strong>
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

    function showLoginScreen(expiredMsg) {
        if (window.GuidePortalModule) window.GuidePortalModule.reset();
        if (dom.appShell) dom.appShell.hidden = true;
        if (dom.loginScreen) dom.loginScreen.hidden = false;
        if (dom.loginErrorBox) {
            if (expiredMsg) {
                dom.loginErrorBox.textContent = expiredMsg;
                dom.loginErrorBox.hidden = false;
            } else {
                dom.loginErrorBox.hidden = true;
            }
        }
        if (dom.loginPasswordInput) dom.loginPasswordInput.value = '';
    }

    function enterAuthenticatedApp(user) {
        if (dom.loginScreen) dom.loginScreen.hidden = true;
        if (dom.appShell) dom.appShell.hidden = false;
        renderWelcomeMeta();
        renderSidebar();

        const auth = window.AuthModule;
        if (auth && auth.hasPermission('manage_destinations', user) && window.DestinationsModule) {
            window.DestinationsModule.refresh().catch(() => {});
        }
        if (auth && auth.hasPermission('manage_packages', user) && window.TourPackagesModule) {
            window.TourPackagesModule.refresh().catch(() => {});
        }
        if (auth && auth.hasPermission('manage_guides', user) && window.TourGuidesModule) {
            window.TourGuidesModule.refresh().catch(() => {});
        }
        if (auth && (auth.hasPermission('manage_schedules', user) || auth.hasPermission('view_assigned_schedules', user)) && window.TourSchedulesModule) {
            window.TourSchedulesModule.refresh().catch(() => {});
        }
        if (auth && user.role === 'Tour Guide' && window.GuidePortalModule) {
            window.GuidePortalModule.refresh().catch(() => {});
        }
        if (auth && auth.hasPermission('manage_bookings', user) && window.BookingsModule) {
            window.BookingsModule.refresh().catch(() => {});
        }
        if (auth && auth.hasPermission('view_financials', user) && window.PaymentsModule) {
            window.PaymentsModule.refresh().catch(() => {});
        }
        if (auth && auth.hasPermission('manage_users', user) && window.UsersModule) {
            window.UsersModule.refresh().catch(() => {});
        }

        if (auth && auth.hasPermission('manage_bookings', user)) {
            loadDashboardSummary().catch(() => {});
        }
        const rawHash = window.location.hash.replace(/^#/, '');
        const target = rawHash || (auth ? auth.getDefaultView(user) : 'dashboard');
        navigateTo(target, Boolean(rawHash));
    }

    let sessionReconciling = false;

    async function reconcileSession() {
        if (sessionReconciling || !window.AuthModule) return;
        const prevUser = window.AuthModule.getCurrentUser();
        sessionReconciling = true;
        try {
            const result = await window.AuthModule.bootstrap();
            if (!result.ok || !result.user) {
                if (prevUser && !result.networkError) {
                    showLoginScreen('Your session ended or changed in another tab. Please sign in again.');
                }
                return;
            }
            const changed = !prevUser
                || prevUser.id !== result.user.id
                || prevUser.role !== result.user.role;
            if (changed) {
                const defaultView = window.AuthModule.getDefaultView(result.user);
                if (window.location.hash && !window.AuthModule.canAccessView(window.location.hash.replace(/^#/, ''), result.user)) {
                    window.location.hash = `#${defaultView}`;
                }
                enterAuthenticatedApp(result.user);
                showToast('Session Updated', `Now signed in as ${result.user.fullName} (${result.user.role}).`);
            } else if (result.user.role === 'Tour Guide' && window.GuidePortalModule) {
                window.GuidePortalModule.refresh().catch(() => {});
            }
        } finally {
            sessionReconciling = false;
        }
    }

    function bindAuthEvents() {
        window.addEventListener('storage', (e) => {
            if (e.key === 'g5-auth-sync') {
                reconcileSession();
            }
        });
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
                reconcileSession();
            }
        });

        if (dom.loginForm) {
            dom.loginForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                if (!window.AuthModule) return;
                const submitBtn = document.getElementById('loginSubmitBtn');
                if (window.ApiClient) window.ApiClient.setButtonLoading(submitBtn, true, 'Signing in...');
                try {
                    const res = await window.AuthModule.login(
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
                } finally {
                    if (window.ApiClient) window.ApiClient.setButtonLoading(submitBtn, false);
                }
            });
        }

        if (dom.accessDeniedView) {
            dom.accessDeniedView.addEventListener('click', (e) => {
                const btn = e.target.closest('[data-denied-home]');
                if (btn) navigateTo(btn.getAttribute('data-denied-home'));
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
        if (window.PaymentsModule) {
            window.PaymentsModule.init({
                showToast,
                onDataChange(payStats) {
                    const navItem = data.navigation
                        .flatMap((g) => g.items)
                        .find((i) => i.id === 'payments');
                    if (navItem && payStats) {
                        navItem.badge = String(payStats.total || 0);
                        renderSidebar();
                    }
                }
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
        if (window.GuidePortalModule) {
            window.GuidePortalModule.init({
                showToast,
                navigateTo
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
                if (e.target.closest('[data-strip-nav="payments"]')) {
                    navigateTo('payments');
                } else if (e.target.closest('[data-strip-nav="bookings"]')) {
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

        if (window.ApiClient) {
            window.ApiClient.onUnauthorized(() => {
                if (window.AuthModule) window.AuthModule.clearInMemoryState();
                showLoginScreen('Your session has expired. Please sign in again.');
            });
        }

        /* Restore real server-side PHP session (no localStorage fallback) */
        if (window.AuthModule && typeof window.AuthModule.bootstrap === 'function') {
            window.AuthModule.bootstrap().then((result) => {
                if (result.ok && result.user) {
                    enterAuthenticatedApp(result.user);
                } else {
                    showLoginScreen(result.networkError ? result.error : '');
                }
            });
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
