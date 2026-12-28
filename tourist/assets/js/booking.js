/* ==========================================================================
   GROUP 5 TOURIST PORTAL — BOOKING ENGINE & PRIVATE LOOKUP (MILESTONE 7)
   Enforces the exact same booking, eligibility, and capacity rules as the
   Management Dashboard's BookingsModule.
   ========================================================================== */

(function () {
    'use strict';

    const store = window.TouristDataStore;
    if (!store) return;

    function todayIso() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    /* Generate unique booking reference matching Admin convention (BK-YYYY-XXXX) */
    function generateBookingReference() {
        const year = new Date().getFullYear();
        const bookings = store.getBookings();
        const maxNum = bookings.reduce((max, rec) => {
            const match = String(rec.id || '').match(/(\d+)$/);
            return match ? Math.max(max, Number(match[1])) : max;
        }, 1000);
        return `BK-${year}-${maxNum + 1}`;
    }

    /* Validate and persist a tourist reservation request */
    function createReservation(input) {
        const errors = {};
        const customerName = String(input.customerName || '').trim();
        const email = String(input.email || '').trim();
        const phone = String(input.phone || '').trim();
        const scheduleId = String(input.scheduleId || '').trim();
        const participantsRaw = input.participants;
        const participants = participantsRaw === '' || participantsRaw === null ? NaN : Number(participantsRaw);
        const notes = String(input.notes || '').trim().slice(0, 300);

        const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
        const phonePattern = /^[+\d][\d\s\-()]{6,20}$/;

        if (!customerName || customerName.length < 3) {
            errors.customerName = 'Please enter your full name (at least 3 characters).';
        }
        if (!email || !emailPattern.test(email)) {
            errors.email = 'Please enter a valid email address.';
        }
        if (!phone || !phonePattern.test(phone)) {
            errors.phone = 'Please enter a valid phone number (7+ digits).';
        }

        const schedule = store.getEnrichedSchedules().find((s) => s.id === scheduleId);
        if (!schedule) {
            errors.scheduleId = 'Please choose an available scheduled tour.';
        } else if (schedule.status === 'Cancelled' || schedule.status === 'Completed') {
            errors.scheduleId = `This departure is ${schedule.status} and cannot accept new reservations.`;
        } else if (!schedule.package) {
            errors.scheduleId = 'The tour package linked to this schedule is unavailable.';
        }

        if (!Number.isInteger(participants) || participants < 1) {
            errors.participants = 'Please enter at least 1 participant.';
        } else if (schedule && schedule.isStatusBookable) {
            const liveAvailable = store.getAvailableSeats(schedule.id);
            if (liveAvailable <= 0) {
                errors.participants = 'Sorry, this departure is currently full.';
            } else if (participants > liveAvailable) {
                errors.participants = `Only ${liveAvailable} space${liveAvailable === 1 ? '' : 's'} left on this departure.`;
            }
        }

        if (Object.keys(errors).length) {
            return { ok: false, errors };
        }

        const unitPrice = Math.max(0, Math.round(Number(schedule.package.price) || 0));
        const totalAmount = unitPrice * participants;

        /* Matches Admin BookingsModule schema identically (scheduleId only, zero duplication) */
        const bookingRecord = {
            id: generateBookingReference(),
            customerName,
            email,
            phone,
            scheduleId: schedule.id,
            participants,
            bookingDate: todayIso(),
            unitPrice,
            totalAmount,
            amountPaid: 0,
            outstandingBalance: totalAmount,
            bookingStatus: 'Pending',
            paymentStatus: 'Unpaid',
            notes
        };

        store.saveNewBooking(bookingRecord);

        return {
            ok: true,
            booking: bookingRecord,
            schedule
        };
    }

    /* Privacy-safe lookup: requires BOTH exact booking reference AND matching email */
    function lookupBooking(reference, email) {
        const cleanRef = String(reference || '').trim().toUpperCase();
        const cleanEmail = String(email || '').trim().toLowerCase();

        if (!cleanRef || !cleanEmail) {
            return {
                ok: false,
                error: 'Enter both your booking reference and the email address used when booking.'
            };
        }

        const match = store.getBookings().find(
            (b) =>
                String(b.id || '').trim().toUpperCase() === cleanRef &&
                String(b.email || '').trim().toLowerCase() === cleanEmail
        );

        if (!match) {
            return {
                ok: false,
                error: 'No reservation matched that reference and email combination. Check your details and try again.'
            };
        }

        const schedule = store.getEnrichedSchedules().find((s) => s.id === match.scheduleId) || null;
        return {
            ok: true,
            booking: match,
            schedule
        };
    }

    window.TouristBookingEngine = {
        generateBookingReference,
        createReservation,
        lookupBooking
    };
})();
