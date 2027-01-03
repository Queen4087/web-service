/* ==========================================================================
   GROUP 5 ETHIOPIA JOURNEYS — TOURIST BOOKING API CLIENT (MILESTONE 22B)
   Backed exclusively by /api/v1/tourist/bookings*.
   Never sends tourist_id, customer snapshot, price, total, or statuses.
   Never falls back to localStorage.
   ========================================================================== */

(function () {
    'use strict';

    const api = window.ApiClient;
    if (!api) return;

    async function createBooking(input) {
        const payload = {
            schedule_id: String(input.schedule_id || '').trim(),
            participants: Number(input.participants)
        };
        const notes = String(input.notes || '').trim();
        if (notes) payload.notes = notes;

        const res = await api.post('/tourist/bookings', payload);
        return res.data && res.data.booking;
    }

    async function listBookings(query) {
        const res = await api.get('/tourist/bookings', query || { page: 1, per_page: 20 });
        return res.data || { items: [], pagination: {} };
    }

    async function getBooking(id) {
        const res = await api.get(`/tourist/bookings/${encodeURIComponent(id)}`);
        return res.data && res.data.booking;
    }

    async function cancelBooking(id) {
        const res = await api.post(`/tourist/bookings/${encodeURIComponent(id)}/cancel`, {});
        return res.data || {};
    }

    async function getTicket(id) {
        const res = await api.get(`/tourist/bookings/${encodeURIComponent(id)}/ticket`);
        return res.data && res.data.ticket;
    }

    window.TouristBookingApi = {
        createBooking,
        listBookings,
        getBooking,
        cancelBooking,
        getTicket
    };
})();
