/* ==========================================================================
   GROUP 5 TOURIST PORTAL — SHARED DATA ACCESS LAYER (MILESTONE 7)
   Reads & writes the EXACT same localStorage keys as the Admin Dashboard:
     - g5-destinations-v1
     - g5-tour-packages-v1
     - g5-tour-guides-v1
     - g5-tour-schedules-v1
     - g5-bookings-v1
   Seeds safely from ../assets/js/data.js (window.TOUR_DATA) ONLY when a key
   is missing or invalid — never overwrites existing management data.
   ========================================================================== */

(function () {
    'use strict';

    const KEYS = {
        destinations: 'g5-destinations-v1',
        packages: 'g5-tour-packages-v1',
        guides: 'g5-tour-guides-v1',
        schedules: 'g5-tour-schedules-v1',
        bookings: 'g5-bookings-v1'
    };

    const CAPACITY_CONSUMING_STATUSES = ['Pending', 'Confirmed', 'Completed'];

    function seedSource() {
        return window.TOUR_DATA || {};
    }

    function readArray(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            if (raw !== null) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) {
                    return parsed;
                }
            }
        } catch (err) {
            /* Fall back safely to shared seed array */
        }
        const initial = Array.isArray(fallback) ? JSON.parse(JSON.stringify(fallback)) : [];
        try {
            localStorage.setItem(key, JSON.stringify(initial));
        } catch (err) {
            /* Ignore storage errors in restricted browsing modes */
        }
        return initial;
    }

    function writeArray(key, records) {
        localStorage.setItem(key, JSON.stringify(records));
    }

    function ensureSeeded() {
        const seed = seedSource();
        readArray(KEYS.destinations, seed.destinationRecords);
        readArray(KEYS.packages, seed.tourPackageRecords);
        readArray(KEYS.guides, seed.tourGuideRecords);
        readArray(KEYS.schedules, seed.tourScheduleRecords);
        readArray(KEYS.bookings, seed.bookingRecords);
    }

    function getDestinations() {
        const seed = seedSource();
        return readArray(KEYS.destinations, seed.destinationRecords);
    }

    function getPackages() {
        const seed = seedSource();
        return readArray(KEYS.packages, seed.tourPackageRecords);
    }

    function getGuides() {
        const seed = seedSource();
        return readArray(KEYS.guides, seed.tourGuideRecords);
    }

    function getSchedules() {
        const seed = seedSource();
        return readArray(KEYS.schedules, seed.tourScheduleRecords);
    }

    function getBookings() {
        const seed = seedSource();
        return readArray(KEYS.bookings, seed.bookingRecords);
    }

    /* Resolve asset paths stored relative to project root (assets/images/...) */
    function resolveAssetPath(path) {
        const raw = String(path || '').trim();
        if (!raw) return '../assets/images/lalibela.jpg';
        if (/^(https?:|data:|\/|\.\.\/)/i.test(raw)) return raw;
        return `../${raw}`;
    }

    function consumesCapacity(bookingStatus) {
        return CAPACITY_CONSUMING_STATUSES.includes(bookingStatus);
    }

    /* Compute exact booked seats per schedule strictly from valid bookings */
    function computeBookedCounts(bookingsList) {
        const bookings = Array.isArray(bookingsList) ? bookingsList : getBookings();
        const counts = {};
        bookings.forEach((b) => {
            if (!consumesCapacity(b.bookingStatus)) return;
            counts[b.scheduleId] = (counts[b.scheduleId] || 0) + (Number(b.participants) || 0);
        });
        return counts;
    }

    function getAvailableSeats(scheduleId) {
        const schedule = getSchedules().find((s) => s.id === scheduleId);
        if (!schedule) return 0;
        const counts = computeBookedCounts();
        const booked = counts[scheduleId] || 0;
        return Math.max(0, (Number(schedule.maxParticipants) || 0) - booked);
    }

    function resolvePackage(packageId) {
        return getPackages().find((p) => p.id === packageId) || null;
    }

    function resolveGuide(guideId) {
        return getGuides().find((g) => g.id === guideId) || null;
    }

    function resolveDestinations(destinationIds) {
        const all = getDestinations();
        const ids = Array.isArray(destinationIds) ? destinationIds : [];
        return ids.map((id) => {
            const match = all.find((d) => d.id === id);
            return match || { id, name: 'Unavailable Destination', region: '', isDeleted: true };
        });
    }

    /* Return enriched tour schedule objects with live capacity & eligibility flag */
    function getEnrichedSchedules() {
        const counts = computeBookedCounts();
        return getSchedules()
            .map((s) => {
                const pkg = resolvePackage(s.packageId);
                const guide = resolveGuide(s.guideId);
                const destinations = pkg ? resolveDestinations(pkg.destinationIds) : [];
                const booked = counts[s.id] || 0;
                const capacity = Math.max(0, Number(s.maxParticipants) || 0);
                const availableSpaces = Math.max(0, capacity - booked);
                const isStatusBookable = s.status === 'Upcoming' || s.status === 'Ongoing';
                const isBookable = Boolean(isStatusBookable && availableSpaces > 0 && pkg);

                return {
                    ...s,
                    bookedParticipants: booked,
                    availableSpaces,
                    isBookable,
                    isStatusBookable,
                    package: pkg,
                    destinations,
                    guide
                };
            })
            .sort((a, b) => a.departureDate.localeCompare(b.departureDate));
    }

    /* Save a new booking and synchronize schedule bookedParticipants atomically */
    function saveNewBooking(newBooking) {
        const bookings = getBookings();
        bookings.unshift(newBooking);
        writeArray(KEYS.bookings, bookings);

        const counts = computeBookedCounts(bookings);
        const schedules = getSchedules().map((s) => ({
            ...s,
            bookedParticipants: Math.max(0, counts[s.id] || 0)
        }));
        writeArray(KEYS.schedules, schedules);
        return newBooking;
    }

    window.TouristDataStore = {
        KEYS,
        CAPACITY_CONSUMING_STATUSES,
        ensureSeeded,
        getDestinations,
        getPackages,
        getGuides,
        getSchedules,
        getBookings,
        getEnrichedSchedules,
        getAvailableSeats,
        computeBookedCounts,
        resolvePackage,
        resolveGuide,
        resolveDestinations,
        resolveAssetPath,
        consumesCapacity,
        saveNewBooking
    };
})();
