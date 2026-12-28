/* ==========================================================================
   GROUP 5 TOUR MANAGEMENT — DEMO AUTHENTICATION & CENTRALIZED RBAC (MILESTONE 8)
   WARNING — SECURITY LIMITATION:
   This module is a FRONTEND PROTOTYPE ONLY using browser localStorage.
   Client-side login, non-cryptographic demo tokens, and hash route guards do
   NOT provide real security. Production authentication (password_hash /
   password_verify, HTTP-only sessions, and server-side RBAC) MUST be enforced
   in the future plain PHP REST API backend.
   ========================================================================== */

(function () {
    'use strict';

    const SESSION_KEY = 'g5-auth-session-v1';
    const USERS_KEY = 'g5-users-v1';
    const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours demo session lifetime

    /* Centralized Role-Based Access Control (RBAC) Matrix */
    const ROLE_PERMISSIONS = {
        Admin: {
            label: 'Administrator',
            defaultView: 'dashboard',
            views: [
                'dashboard',
                'destinations',
                'packages',
                'guides',
                'schedules',
                'bookings',
                'participants',
                'reports',
                'users',
                'settings'
            ],
            actions: [
                'manage_users',
                'manage_destinations',
                'manage_packages',
                'manage_guides',
                'manage_schedules',
                'manage_bookings',
                'view_financials'
            ]
        },
        Manager: {
            label: 'Tour Manager',
            defaultView: 'dashboard',
            views: [
                'dashboard',
                'destinations',
                'packages',
                'guides',
                'schedules',
                'bookings',
                'participants',
                'reports'
            ],
            actions: [
                'manage_destinations',
                'manage_packages',
                'manage_guides',
                'manage_schedules',
                'manage_bookings',
                'view_financials'
            ]
        },
        'Tour Guide': {
            label: 'Tour Guide',
            defaultView: 'guide-dashboard',
            views: ['guide-dashboard'],
            actions: [
                'view_assigned_schedules',
                'update_own_tour_status'
            ]
        }
    };

    /* Non-cryptographic prototype digest ONLY for demo form comparison (NOT for production!) */
    function computeDemoToken(input) {
        const str = String(input || '');
        let hash = 5381;
        for (let i = 0; i < str.length; i++) {
            hash = ((hash << 5) + hash + str.charCodeAt(i)) >>> 0;
        }
        return `djb2:${hash}`;
    }

    function readUsersFromStorage() {
        try {
            const raw = localStorage.getItem(USERS_KEY);
            if (raw !== null) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) return parsed;
            }
        } catch (err) {
            /* Fall back safely */
        }
        return (window.TOUR_DATA && Array.isArray(window.TOUR_DATA.staffUserRecords))
            ? window.TOUR_DATA.staffUserRecords
            : [];
    }

    function readSessionRaw() {
        try {
            const raw = localStorage.getItem(SESSION_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch (err) {
            return null;
        }
    }

    function clearSession() {
        try {
            localStorage.removeItem(SESSION_KEY);
        } catch (err) {
            /* Ignore */
        }
    }

    /* Validate session expiry AND ensure user still exists and is Active */
    function getCurrentUser() {
        const session = readSessionRaw();
        if (!session || !session.userId || !session.expiresAt) return null;

        if (Date.now() > Number(session.expiresAt)) {
            clearSession();
            return null;
        }

        const user = readUsersFromStorage().find((u) => u.id === session.userId);
        if (!user || user.status !== 'Active') {
            clearSession();
            return null;
        }

        /* Never expose demoAuthToken to UI layer */
        return {
            id: user.id,
            fullName: user.fullName,
            email: user.email,
            role: ROLE_PERMISSIONS[user.role] ? user.role : 'Tour Guide',
            status: user.status,
            guideId: user.guideId || null,
            createdDate: user.createdDate || '',
            expiresAt: Number(session.expiresAt)
        };
    }

    function getSessionInfo() {
        const session = readSessionRaw();
        const user = getCurrentUser();
        if (!user || !session) return null;
        return { user, loginAt: session.loginAt, expiresAt: session.expiresAt };
    }

    function login(email, passphrase) {
        const cleanEmail = String(email || '').trim().toLowerCase();
        const cleanPass = String(passphrase || '');

        if (!cleanEmail || !cleanPass) {
            return { ok: false, error: 'Please enter both your email address and demo passphrase.' };
        }

        const user = readUsersFromStorage().find(
            (u) => String(u.email || '').trim().toLowerCase() === cleanEmail
        );

        if (!user) {
            return { ok: false, error: 'Invalid credentials. No staff account matched that email.' };
        }

        if (user.status !== 'Active') {
            return { ok: false, error: 'This staff account has been deactivated. Contact an Administrator.' };
        }

        const providedToken = computeDemoToken(cleanPass);
        if (!user.demoAuthToken || providedToken !== user.demoAuthToken) {
            return { ok: false, error: 'Invalid email or demo passphrase. Use the classroom demo credentials below.' };
        }

        const now = Date.now();
        const sessionObj = {
            userId: user.id,
            email: user.email,
            role: user.role,
            loginAt: now,
            expiresAt: now + SESSION_TTL_MS
        };

        try {
            localStorage.setItem(SESSION_KEY, JSON.stringify(sessionObj));
        } catch (err) {
            return { ok: false, error: 'Could not save session in browser localStorage.' };
        }

        return { ok: true, user: getCurrentUser() };
    }

    function logout() {
        clearSession();
    }

    function getRoleConfig(role) {
        return ROLE_PERMISSIONS[role] || ROLE_PERMISSIONS['Tour Guide'];
    }

    function getDefaultView(user) {
        const current = user || getCurrentUser();
        if (!current) return 'dashboard';
        return getRoleConfig(current.role).defaultView;
    }

    function canAccessView(viewId, user) {
        const current = user || getCurrentUser();
        if (!current) return false;
        return getRoleConfig(current.role).views.includes(viewId);
    }

    function hasPermission(actionKey, user) {
        const current = user || getCurrentUser();
        if (!current) return false;
        return getRoleConfig(current.role).actions.includes(actionKey);
    }

    function getInitials(name) {
        const parts = String(name || 'U').trim().split(/\s+/).filter(Boolean);
        if (!parts.length) return 'U';
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }

    window.AuthModule = {
        SESSION_KEY,
        USERS_KEY,
        ROLE_PERMISSIONS,
        computeDemoToken,
        getCurrentUser,
        getSessionInfo,
        login,
        logout,
        getRoleConfig,
        getDefaultView,
        canAccessView,
        hasPermission,
        getInitials
    };
})();
