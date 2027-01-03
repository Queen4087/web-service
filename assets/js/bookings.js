/* ==========================================================================
   GROUP 5 TOUR MANAGEMENT — STAFF BOOKINGS MANAGEMENT (API-INTEGRATED)
   Milestone 22A: Backed exclusively by /api/v1/bookings.
   Walk-in/staff bookings never attach a tourist_id (remains NULL).
   Payments & refunds are managed strictly through the Payments ledger module.
   ========================================================================== */

(function () {
    'use strict';

    const data = window.TOUR_DATA;
    const api = window.ApiClient;
    if (!data || !api) return;

    const state = {
        records: [],
        allRecords: [],
        schedules: [],
        pagination: { page: 1, per_page: 10, total: 0, total_pages: 0, has_next: false, has_prev: false },
        searchQuery: '',
        bookingStatusFilter: '',
        paymentStatusFilter: '',
        sort: 'booking_date',
        order: 'desc',
        loading: false,
        error: null,
        editingId: null,
        confirmingPayBooking: null,
        cancellingId: null,
        deletingId: null,
        searchTimer: null,
        onDataChange: null,
        showToast: null,
        navigateToDashboard: null
    };

    const dom = {
        root: document.getElementById('bookingsView'),
        formModal: document.getElementById('bookingFormModal'),
        form: document.getElementById('bookingForm'),
        formEyebrow: document.getElementById('bkFormEyebrow'),
        formTitle: document.getElementById('bkFormModalTitle'),
        saveBtn: document.getElementById('bkSaveBtn'),
        idInput: document.getElementById('bkIdInput'),
        customerInput: document.getElementById('bkCustomerInput'),
        emailInput: document.getElementById('bkEmailInput'),
        phoneInput: document.getElementById('bkPhoneInput'),
        scheduleSelect: document.getElementById('bkScheduleSelect'),
        previewPackage: document.getElementById('bkPreviewPackage'),
        previewDestinations: document.getElementById('bkPreviewDestinations'),
        previewDates: document.getElementById('bkPreviewDates'),
        previewGuide: document.getElementById('bkPreviewGuide'),
        previewUnitPrice: document.getElementById('bkPreviewUnitPrice'),
        previewAvailable: document.getElementById('bkPreviewAvailable'),
        participantsInput: document.getElementById('bkParticipantsInput'),
        dateInput: document.getElementById('bkDateInput'),
        statusSelect: document.getElementById('bkStatusSelect'),
        paymentStatusSelect: document.getElementById('bkPaymentStatusSelect'),
        amountPaidInput: document.getElementById('bkAmountPaidInput'),
        summaryTotal: document.getElementById('bkSummaryTotal'),
        summaryBalance: document.getElementById('bkSummaryBalance'),
        notesInput: document.getElementById('bkNotesInput'),
        detailModal: document.getElementById('bookingDetailModal'),
        detailRef: document.getElementById('bkDetailRef'),
        detailStatus: document.getElementById('bkDetailStatus'),
        detailPaymentStatus: document.getElementById('bkDetailPaymentStatus'),
        detailCustomer: document.getElementById('bkDetailCustomer'),
        detailContact: document.getElementById('bkDetailContact'),
        detailParticipants: document.getElementById('bkDetailParticipants'),
        detailTotal: document.getElementById('bkDetailTotal'),
        detailPaid: document.getElementById('bkDetailPaid'),
        detailBalance: document.getElementById('bkDetailBalance'),
        detailDate: document.getElementById('bkDetailDate'),
        detailScheduleCard: document.getElementById('bkDetailScheduleCard'),
        detailNotes: document.getElementById('bkDetailNotes'),
        detailTicketBlock: document.getElementById('bkDetailTicketBlock'),
        detailTicketNumber: document.getElementById('bkDetailTicketNumber'),
        detailTicketIssued: document.getElementById('bkDetailTicketIssued'),
        detailConfirmPayBtn: document.getElementById('bkDetailConfirmPayBtn'),
        detailEditBtn: document.getElementById('bkDetailEditBtn'),
        detailCancelBookingBtn: document.getElementById('bkDetailCancelBookingBtn'),
        confirmPayModal: document.getElementById('bookingConfirmPaymentModal'),
        confirmPayForm: document.getElementById('bookingConfirmPaymentForm'),
        payEyebrow: document.getElementById('bkPayEyebrow'),
        payCustomer: document.getElementById('bkPayCustomer'),
        payBalance: document.getElementById('bkPayBalance'),
        payAmountInput: document.getElementById('bkPayAmountInput'),
        payMethodSelect: document.getElementById('bkPayMethodSelect'),
        payRefInput: document.getElementById('bkPayRefInput'),
        payNotesInput: document.getElementById('bkPayNotesInput'),
        payAmountError: document.getElementById('bkPayAmountError'),
        paySubmitBtn: document.getElementById('bkPaySubmitBtn'),
        cancelModal: document.getElementById('bookingCancelModal'),
        cancelTargetRef: document.getElementById('bkCancelTargetRef'),
        cancelTargetName: document.getElementById('bkCancelTargetName'),
        confirmCancelBtn: document.getElementById('bkConfirmCancelBtn'),
        deleteModal: document.getElementById('bookingDeleteModal'),
        deleteTargetRef: document.getElementById('bkDeleteTargetRef'),
        deleteTargetName: document.getElementById('bkDeleteTargetName'),
        confirmDeleteBtn: document.getElementById('bkConfirmDeleteBtn')
    };

    const esc = api.escapeHtml;

    function iconSvg(name) {
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${data.icons[name] || ''}</svg>`;
    }

    function notify(title, message) {
        if (typeof state.showToast === 'function') state.showToast(title, message);
    }

    function canManage() {
        return window.AuthModule ? window.AuthModule.hasPermission('manage_bookings') : false;
    }

    function fmtMoney(val) {
        return '$' + Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function fmtDate(val) {
        if (!val) return '—';
        const d = new Date(val.length === 10 ? val + 'T00:00:00' : val);
        return Number.isNaN(d.getTime()) ? val : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(d);
    }

    function todayIso() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function mapFromApi(row) {
        const ps = row.payment_summary || {};
        return {
            id: String(row.id),
            scheduleId: String(row.schedule_id),
            customerName: String(row.customer_name || ''),
            customerEmail: String(row.customer_email || ''),
            customerPhone: String(row.customer_phone || ''),
            participants: Number(row.participants || 1),
            bookingDate: String(row.booking_date || ''),
            unitPrice: Number(row.unit_price || 0),
            totalAmount: Number(row.total_amount || 0),
            bookingStatus: String(row.booking_status || 'Pending'),
            paymentStatus: String(row.payment_status || 'Unpaid'),
            ticketNumber: row.ticket_number ? String(row.ticket_number) : '',
            ticketIssuedAt: row.ticket_issued_at ? String(row.ticket_issued_at) : '',
            notes: row.notes || '',
            paymentsCount: Number(ps.payments_count || 0),
            totalPaid: Number(ps.total_paid || 0),
            totalRefunded: Number(ps.total_refunded || 0),
            netCollected: Number(ps.net_collected || 0),
            outstandingBalance: Number(ps.outstanding_balance || 0),
            schedule: row.schedule || {},
            package: row.package || {}
        };
    }

    function getStats() {
        const list = state.allRecords.length ? state.allRecords : state.records;
        return {
            total: state.allRecords.length ? state.allRecords.length : state.pagination.total,
            confirmed: list.filter((b) => b.bookingStatus === 'Confirmed').length,
            pending: list.filter((b) => b.bookingStatus === 'Pending').length,
            completed: list.filter((b) => b.bookingStatus === 'Completed').length,
            cancelled: list.filter((b) => b.bookingStatus === 'Cancelled').length
        };
    }

    function getDashboardRecentRows(limit) {
        const list = state.allRecords.length ? state.allRecords : state.records;
        return list.slice(0, limit || 8).map((b) => ({
            ref: b.id,
            customer: b.customerName,
            origin: b.customerEmail,
            package: (b.package && b.package.name) || b.scheduleId,
            date: fmtDate(b.bookingDate),
            participants: b.participants,
            amount: fmtMoney(b.totalAmount),
            status: b.bookingStatus,
            paymentStatus: b.paymentStatus
        }));
    }

    function emitChange() {
        if (typeof state.onDataChange === 'function') state.onDataChange(getStats());
    }

    async function ensureSchedules() {
        const res = await api.get('/schedules', { page: 1, per_page: 100, sort: 'departure_date', order: 'asc' });
        state.schedules = (res.data && res.data.items) || [];
        return state.schedules;
    }

    async function fetchAllLookup() {
        if (!canManage()) return [];
        const res = await api.get('/bookings', { page: 1, per_page: 100, sort: 'booking_date', order: 'desc' });
        state.allRecords = ((res.data && res.data.items) || []).map(mapFromApi);
        emitChange();
        return state.allRecords;
    }

    async function loadList(options) {
        if (!canManage()) {
            state.records = [];
            state.error = 'You do not have permission to view bookings.';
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
            const res = await api.get('/bookings', {
                page: state.pagination.page,
                per_page: state.pagination.per_page,
                search: state.searchQuery,
                booking_status: state.bookingStatusFilter,
                payment_status: state.paymentStatusFilter,
                sort: state.sort,
                order: state.order
            });
            const dataObj = res.data || {};
            state.records = (dataObj.items || []).map(mapFromApi);
            state.pagination = dataObj.pagination || state.pagination;
            if (!state.searchQuery && !state.bookingStatusFilter && !state.paymentStatusFilter && state.pagination.page === 1 && state.pagination.total <= 100) {
                state.allRecords = state.records.slice();
            } else {
                fetchAllLookup().catch(() => { /* ignore */ });
            }
            state.error = null;
        } catch (err) {
            state.error = api.firstErrorMessage(err, 'Failed to load bookings.');
            state.records = [];
        } finally {
            state.loading = false;
            emitChange();
            render();
        }
    }

    function openModal(modal) { if (modal) modal.hidden = false; }
    function closeModal(modal) { if (modal) modal.hidden = true; }

    function populateScheduleSelect(selectedId, isEdit) {
        if (!dom.scheduleSelect) return;
        dom.scheduleSelect.innerHTML = '<option value="">Select tour schedule...</option>' +
            state.schedules.map((s) => {
                const pkgName = (s.package && s.package.name) || s.package_id;
                const avail = s.available_spaces !== undefined ? s.available_spaces : Math.max(0, s.max_participants - s.booked_participants);
                return `<option value="${esc(s.id)}" ${s.id === selectedId ? 'selected' : ''}>${esc(s.id)} — ${esc(pkgName)} (${s.departure_date} · ${avail} left · ${esc(s.status)})</option>`;
            }).join('');
        dom.scheduleSelect.disabled = Boolean(isEdit);
    }

    function updateSchedulePreview() {
        const s = state.schedules.find((item) => item.id === dom.scheduleSelect.value);
        const unitPrice = s && s.package ? Number(s.package.price || 0) : 0;
        const participants = Number(dom.participantsInput.value || 1);
        const estTotal = unitPrice * (participants > 0 ? participants : 1);
        if (dom.previewPackage) dom.previewPackage.textContent = s && s.package ? s.package.name : '—';
        if (dom.previewDestinations) dom.previewDestinations.textContent = s && s.package ? `${s.package.duration_days || 0} days` : '—';
        if (dom.previewDates) dom.previewDates.textContent = s ? `${fmtDate(s.departure_date)} – ${fmtDate(s.return_date)}` : '—';
        if (dom.previewGuide) dom.previewGuide.textContent = s && s.guide ? s.guide.full_name : '—';
        if (dom.previewUnitPrice) dom.previewUnitPrice.textContent = s ? fmtMoney(unitPrice) : '—';
        if (dom.previewAvailable) dom.previewAvailable.textContent = s ? `${s.available_spaces ?? Math.max(0, s.max_participants - s.booked_participants)} spaces` : '—';
        if (dom.summaryTotal) dom.summaryTotal.textContent = `${fmtMoney(estTotal)} (server-verified)`;
        if (dom.summaryBalance) dom.summaryBalance.textContent = state.editingId ? 'Managed via Payments' : fmtMoney(estTotal);
    }

    function clearFormErrors() {
        ['bkCustomerError', 'bkEmailError', 'bkPhoneError', 'bkScheduleError', 'bkParticipantsError', 'bkDateError', 'bkAmountPaidError'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.textContent = '';
        });
    }

    function lockPaymentFields() {
        if (dom.paymentStatusSelect) dom.paymentStatusSelect.disabled = true;
        if (dom.amountPaidInput) {
            dom.amountPaidInput.disabled = true;
            dom.amountPaidInput.placeholder = 'Managed in Payments';
        }
    }

    async function openCreateModal() {
        if (!canManage()) return;
        clearFormErrors();
        try {
            await ensureSchedules();
        } catch (err) {
            notify('Error', api.firstErrorMessage(err, 'Could not load schedules.'));
            return;
        }
        state.editingId = null;
        dom.form.reset();
        dom.idInput.value = '';
        dom.dateInput.value = todayIso();
        dom.participantsInput.value = '1';
        dom.statusSelect.value = 'Pending';
        if (dom.paymentStatusSelect) dom.paymentStatusSelect.value = 'Unpaid';
        if (dom.amountPaidInput) dom.amountPaidInput.value = '0';
        lockPaymentFields();
        populateScheduleSelect('', false);
        updateSchedulePreview();
        dom.formEyebrow.textContent = 'Walk-In / Staff Booking';
        dom.formTitle.textContent = 'Create Booking';
        dom.saveBtn.textContent = 'Create Booking';
        openModal(dom.formModal);
    }

    async function openEditModal(id) {
        if (!canManage()) return;
        clearFormErrors();
        try {
            const [, bkRes] = await Promise.all([
                ensureSchedules(),
                api.get(`/bookings/${encodeURIComponent(id)}`)
            ]);
            const rec = mapFromApi(bkRes.data.booking);
            state.editingId = rec.id;
            dom.idInput.value = rec.id;
            dom.customerInput.value = rec.customerName;
            dom.emailInput.value = rec.customerEmail;
            dom.phoneInput.value = rec.customerPhone;
            populateScheduleSelect(rec.scheduleId, true);
            dom.participantsInput.value = String(rec.participants);
            dom.dateInput.value = rec.bookingDate;
            dom.statusSelect.value = rec.bookingStatus;
            if (dom.paymentStatusSelect) dom.paymentStatusSelect.value = rec.paymentStatus;
            if (dom.amountPaidInput) dom.amountPaidInput.value = String(rec.netCollected);
            lockPaymentFields();
            dom.notesInput.value = rec.notes;
            updateSchedulePreview();
            dom.formEyebrow.textContent = `Edit ${rec.id}`;
            dom.formTitle.textContent = 'Edit Booking';
            dom.saveBtn.textContent = 'Save Changes';
            openModal(dom.formModal);
        } catch (err) {
            notify('Error', api.firstErrorMessage(err, 'Could not load booking details.'));
        }
    }

    function canConfirmPayment() {
        return window.AuthModule ? window.AuthModule.hasPermission('view_financials') : false;
    }

    function openConfirmPayModal(id) {
        if (!canConfirmPayment()) return;
        const rec = state.records.find((r) => r.id === id) || state.allRecords.find((r) => r.id === id);
        if (!rec || rec.bookingStatus === 'Cancelled' || rec.outstandingBalance <= 0) return;
        state.confirmingPayBooking = rec;
        if (dom.payEyebrow) dom.payEyebrow.textContent = `Booking ${rec.id}`;
        if (dom.payCustomer) dom.payCustomer.textContent = rec.customerName;
        if (dom.payBalance) dom.payBalance.textContent = fmtMoney(rec.outstandingBalance);
        if (dom.payAmountInput) dom.payAmountInput.value = rec.outstandingBalance.toFixed(2);
        if (dom.payMethodSelect) dom.payMethodSelect.value = 'Mobile Money';
        if (dom.payRefInput) dom.payRefInput.value = '';
        if (dom.payNotesInput) dom.payNotesInput.value = '';
        if (dom.payAmountError) dom.payAmountError.textContent = '';
        closeModal(dom.detailModal);
        openModal(dom.confirmPayModal);
        if (dom.payAmountInput) dom.payAmountInput.focus();
    }

    async function handleConfirmPaySubmit(ev) {
        ev.preventDefault();
        const rec = state.confirmingPayBooking;
        if (!rec || !canConfirmPayment()) return;
        if (dom.payAmountError) dom.payAmountError.textContent = '';

        const amountVal = Number(dom.payAmountInput.value);
        if (!Number.isFinite(amountVal) || amountVal <= 0) {
            if (dom.payAmountError) dom.payAmountError.textContent = 'Enter a valid payment amount greater than 0.';
            return;
        }

        const payload = {
            booking_id: rec.id,
            amount: amountVal.toFixed(2),
            payment_type: 'Payment',
            payment_method: dom.payMethodSelect.value,
            payment_status: 'Completed',
            notes: dom.payNotesInput.value.trim() || 'Confirmed manually by staff'
        };
        const ref = dom.payRefInput.value.trim();
        if (ref) payload.transaction_reference = ref;

        api.setButtonLoading(dom.paySubmitBtn, true, 'Confirming...');
        try {
            const res = await api.post('/payments', payload);
            const summary = (res && res.data && res.data.payment && res.data.payment.booking_financial_summary) || {};
            const ticketMsg = summary.ticket_number
                ? ` Booking confirmed & ticket ${summary.ticket_number} issued!`
                : ' Payment recorded.';
            notify('Payment confirmed', `${rec.id}:${ticketMsg}`);
            state.confirmingPayBooking = null;
            closeModal(dom.confirmPayModal);
            await fetchAllLookup();
            await loadList({ silent: true });
            if (window.PaymentsModule && typeof window.PaymentsModule.refresh === 'function') {
                window.PaymentsModule.refresh().catch(() => {});
            }
            if (window.TourSchedulesModule) window.TourSchedulesModule.refresh().catch(() => {});
        } catch (err) {
            const msg = api.firstErrorMessage(err, 'Could not confirm payment.');
            if (dom.payAmountError) dom.payAmountError.textContent = msg;
            notify('Payment failed', msg);
        } finally {
            api.setButtonLoading(dom.paySubmitBtn, false);
        }
    }

    async function openDetailModal(id) {
        try {
            const res = await api.get(`/bookings/${encodeURIComponent(id)}`);
            const rec = mapFromApi(res.data.booking);
            dom.detailRef.textContent = rec.id;
            dom.detailStatus.textContent = rec.bookingStatus;
            dom.detailStatus.className = `status-badge status-${rec.bookingStatus.toLowerCase()}`;
            dom.detailPaymentStatus.textContent = rec.paymentStatus;
            dom.detailCustomer.textContent = rec.customerName;
            dom.detailContact.textContent = `${rec.customerEmail} · ${rec.customerPhone}`;
            dom.detailParticipants.textContent = `${rec.participants} traveler${rec.participants === 1 ? '' : 's'}`;
            dom.detailTotal.textContent = fmtMoney(rec.totalAmount);
            dom.detailPaid.textContent = `${fmtMoney(rec.netCollected)} (${rec.paymentsCount} txn${rec.paymentsCount === 1 ? '' : 's'})`;
            dom.detailBalance.textContent = fmtMoney(rec.outstandingBalance);
            dom.detailDate.textContent = fmtDate(rec.bookingDate);
            if (dom.detailScheduleCard) {
                dom.detailScheduleCard.innerHTML = `
                    <strong>${esc((rec.package && rec.package.name) || rec.scheduleId)}</strong>
                    <div class="field-hint">${esc(rec.scheduleId)} · ${fmtDate(rec.schedule.departure_date)} – ${fmtDate(rec.schedule.return_date)} · ${esc(rec.schedule.status || '')}</div>
                `;
            }
            if (dom.detailNotes) dom.detailNotes.textContent = rec.notes || 'No notes recorded.';
            if (dom.detailTicketBlock) {
                if (rec.ticketNumber) {
                    dom.detailTicketBlock.hidden = false;
                    if (dom.detailTicketNumber) dom.detailTicketNumber.textContent = rec.ticketNumber;
                    if (dom.detailTicketIssued) dom.detailTicketIssued.textContent = rec.ticketIssuedAt ? `· Issued ${rec.ticketIssuedAt}` : '';
                } else {
                    dom.detailTicketBlock.hidden = true;
                }
            }
            if (dom.detailConfirmPayBtn) {
                dom.detailConfirmPayBtn.dataset.bkId = rec.id;
                dom.detailConfirmPayBtn.hidden = !canConfirmPayment() || rec.bookingStatus === 'Cancelled' || rec.outstandingBalance <= 0;
            }
            if (dom.detailEditBtn) {
                dom.detailEditBtn.dataset.bkId = rec.id;
                dom.detailEditBtn.hidden = !canManage();
            }
            if (dom.detailCancelBookingBtn) {
                dom.detailCancelBookingBtn.dataset.bkId = rec.id;
                dom.detailCancelBookingBtn.hidden = !canManage() || rec.bookingStatus === 'Cancelled';
            }
            openModal(dom.detailModal);
        } catch (err) {
            notify('Error', api.firstErrorMessage(err, 'Booking not found.'));
        }
    }

    function openCancelModal(id) {
        if (!canManage()) return;
        const rec = state.records.find((r) => r.id === id) || state.allRecords.find((r) => r.id === id);
        if (!rec) return;
        state.cancellingId = rec.id;
        dom.cancelTargetRef.textContent = rec.id;
        dom.cancelTargetName.textContent = rec.customerName;
        openModal(dom.cancelModal);
    }

    function openDeleteModal(id) {
        if (!canManage()) return;
        const rec = state.records.find((r) => r.id === id) || state.allRecords.find((r) => r.id === id);
        if (!rec) return;
        state.deletingId = rec.id;
        dom.deleteTargetRef.textContent = rec.id;
        dom.deleteTargetName.textContent = rec.customerName;
        openModal(dom.deleteModal);
    }

    async function handleFormSubmit(ev) {
        ev.preventDefault();
        if (!canManage()) return;
        clearFormErrors();

        const payload = {
            customer_name: dom.customerInput.value.trim(),
            customer_email: dom.emailInput.value.trim(),
            customer_phone: dom.phoneInput.value.trim(),
            participants: Number(dom.participantsInput.value),
            booking_date: dom.dateInput.value || todayIso(),
            booking_status: dom.statusSelect.value,
            notes: dom.notesInput.value.trim() || null
        };
        if (!state.editingId) {
            payload.schedule_id = dom.scheduleSelect.value;
            // Staff walk-in booking: intentionally omits tourist_id so server keeps NULL.
        }

        api.setButtonLoading(dom.saveBtn, true, state.editingId ? 'Saving...' : 'Creating...');
        try {
            if (state.editingId) {
                await api.put(`/bookings/${encodeURIComponent(state.editingId)}`, payload);
                notify('Booking updated', `${state.editingId} saved.`);
            } else {
                await api.post('/bookings', payload);
                notify('Booking created', 'Walk-in reservation recorded with server-calculated pricing.');
            }
            closeModal(dom.formModal);
            await fetchAllLookup();
            await loadList({ silent: true });
            if (window.TourSchedulesModule) window.TourSchedulesModule.refresh().catch(() => {});
        } catch (err) {
            api.applyServerFieldErrors(err, {
                customer_name: 'bkCustomerError',
                customer_email: 'bkEmailError',
                customer_phone: 'bkPhoneError',
                schedule_id: 'bkScheduleError',
                participants: 'bkParticipantsError',
                booking_date: 'bkDateError'
            });
            notify(err.status === 409 ? 'Booking conflict' : 'Save failed', api.firstErrorMessage(err));
        } finally {
            api.setButtonLoading(dom.saveBtn, false);
        }
    }

    async function handleCancelConfirm() {
        if (!state.cancellingId || !canManage()) return;
        api.setButtonLoading(dom.confirmCancelBtn, true, 'Cancelling...');
        try {
            await api.put(`/bookings/${encodeURIComponent(state.cancellingId)}`, { booking_status: 'Cancelled' });
            notify('Booking cancelled', 'Seats released while preserving all payment records.');
            state.cancellingId = null;
            closeModal(dom.cancelModal);
            await fetchAllLookup();
            await loadList({ silent: true });
            if (window.TourSchedulesModule) window.TourSchedulesModule.refresh().catch(() => {});
        } catch (err) {
            closeModal(dom.cancelModal);
            notify('Cancel failed', api.firstErrorMessage(err));
        } finally {
            api.setButtonLoading(dom.confirmCancelBtn, false);
        }
    }

    async function handleDeleteConfirm() {
        if (!state.deletingId || !canManage()) return;
        api.setButtonLoading(dom.confirmDeleteBtn, true, 'Deleting...');
        try {
            await api.delete(`/bookings/${encodeURIComponent(state.deletingId)}`);
            notify('Booking deleted', 'The unpaid booking was removed and seats released.');
            state.deletingId = null;
            closeModal(dom.deleteModal);
            await fetchAllLookup();
            await loadList({ silent: true });
            if (window.TourSchedulesModule) window.TourSchedulesModule.refresh().catch(() => {});
        } catch (err) {
            closeModal(dom.deleteModal);
            notify(err.status === 409 ? 'Cannot delete booking' : 'Delete failed', api.firstErrorMessage(err));
        } finally {
            api.setButtonLoading(dom.confirmDeleteBtn, false);
        }
    }

    function renderPagination() {
        const p = state.pagination;
        if (!p || p.total <= 0) return '';
        return `
            <div class="api-pagination-bar">
                <span>Page <strong>${p.page}</strong> of <strong>${Math.max(1, p.total_pages)}</strong> &middot; ${p.total} total booking${p.total === 1 ? '' : 's'}</span>
                <div class="api-pagination-actions">
                    <button type="button" class="btn btn-secondary btn-sm" data-bk-page="${p.page - 1}" ${p.has_prev ? '' : 'disabled'}>Previous</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-bk-page="${p.page + 1}" ${p.has_next ? '' : 'disabled'}>Next</button>
                </div>
            </div>
        `;
    }

    function render() {
        if (!dom.root) return;
        const stats = getStats();
        let bodyHtml = '';

        if (state.loading) {
            bodyHtml = api.renderLoading('Loading bookings from the REST API...');
        } else if (state.error) {
            bodyHtml = api.renderError(state.error, 'data-bk-action="retry"');
        } else if (!state.records.length) {
            bodyHtml = api.renderEmpty('No bookings found', 'Create a walk-in booking or adjust your filters.');
        } else {
            bodyHtml = `
                <div class="panel">
                    <div class="table-wrap">
                        <table class="data-table">
                            <thead>
                                <tr>
                                    <th>Reference</th>
                                    <th>Customer</th>
                                    <th>Package / Schedule</th>
                                    <th>Pax</th>
                                    <th>Total / Paid</th>
                                    <th>Status</th>
                                    <th>Payment</th>
                                    <th class="text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${state.records.map((rec) => `
                                    <tr>
                                        <td><strong>${esc(rec.id)}</strong><span class="table-sub">${fmtDate(rec.bookingDate)}</span></td>
                                        <td><strong>${esc(rec.customerName)}</strong><span class="table-sub">${esc(rec.customerEmail)}</span></td>
                                        <td>${esc((rec.package && rec.package.name) || '—')}<span class="table-sub">${esc(rec.scheduleId)}</span></td>
                                        <td>${rec.participants}</td>
                                        <td><strong>${fmtMoney(rec.totalAmount)}</strong><span class="table-sub">Paid ${fmtMoney(rec.netCollected)}</span></td>
                                        <td><span class="status-badge status-${esc(rec.bookingStatus.toLowerCase())}">${esc(rec.bookingStatus)}</span></td>
                                        <td><span class="status-badge">${esc(rec.paymentStatus)}</span>${rec.ticketNumber ? `<span class="table-sub">${esc(rec.ticketNumber)}</span>` : ''}</td>
                                        <td class="text-right">
                                            <div class="row-actions">
                                                <button type="button" class="icon-action-btn" data-bk-action="view" data-bk-id="${esc(rec.id)}" title="View">${iconSvg('eye')}</button>
                                                ${canConfirmPayment() && rec.bookingStatus !== 'Cancelled' && rec.outstandingBalance > 0 ? `<button type="button" class="btn btn-primary btn-sm" data-bk-action="confirm-pay" data-bk-id="${esc(rec.id)}" title="Confirm manual payment & issue ticket">Confirm Pay</button>` : ''}
                                                ${canManage() ? `
                                                    <button type="button" class="icon-action-btn" data-bk-action="edit" data-bk-id="${esc(rec.id)}" title="Edit">${iconSvg('edit')}</button>
                                                    ${rec.bookingStatus !== 'Cancelled' ? `<button type="button" class="icon-action-btn" data-bk-action="cancel" data-bk-id="${esc(rec.id)}" title="Cancel booking">${iconSvg('ban')}</button>` : ''}
                                                    <button type="button" class="icon-action-btn danger" data-bk-action="delete" data-bk-id="${esc(rec.id)}" title="Delete unpaid booking">${iconSvg('trash')}</button>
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
        }

        dom.root.innerHTML = `
            <div class="page-head">
                <div>
                    <span class="eyebrow">Reservations &middot; <span class="api-status-chip is-live">Live MySQL API</span></span>
                    <h1 class="page-title">Bookings</h1>
                    <p class="page-subtitle">Manage staff walk-in and customer reservations with server-authoritative pricing and capacity.</p>
                </div>
                <div class="page-actions">
                    <button type="button" class="btn btn-secondary" data-bk-action="retry">${iconSvg('rotateCcw')} Refresh</button>
                    ${canManage() ? `<button type="button" class="btn btn-primary" data-bk-action="create">${iconSvg('plus')} New Booking</button>` : ''}
                </div>
            </div>

            <div class="stats-grid stats-grid-4">
                <div class="stat-card"><div class="stat-icon accent-primary">${iconSvg('bookings')}</div><div class="stat-body"><span class="stat-label">Total Bookings</span><strong class="stat-value">${stats.total}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-primary">${iconSvg('checkCircle')}</div><div class="stat-body"><span class="stat-label">Confirmed</span><strong class="stat-value">${stats.confirmed}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-gold">${iconSvg('clock')}</div><div class="stat-body"><span class="stat-label">Pending</span><strong class="stat-value">${stats.pending}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-gold">${iconSvg('ban')}</div><div class="stat-body"><span class="stat-label">Cancelled</span><strong class="stat-value">${stats.cancelled}</strong></div></div>
            </div>

            <div class="toolbar-panel">
                <div class="toolbar-search">
                    ${iconSvg('search')}
                    <input type="search" id="bkSearchInput" class="form-control" placeholder="Search by reference, name, email, or phone..." value="${esc(state.searchQuery)}">
                </div>
                <div class="toolbar-filters">
                    <select id="bkStatusFilter" class="form-control">
                        <option value="">All Booking Statuses</option>
                        <option value="Pending" ${state.bookingStatusFilter === 'Pending' ? 'selected' : ''}>Pending</option>
                        <option value="Confirmed" ${state.bookingStatusFilter === 'Confirmed' ? 'selected' : ''}>Confirmed</option>
                        <option value="Completed" ${state.bookingStatusFilter === 'Completed' ? 'selected' : ''}>Completed</option>
                        <option value="Cancelled" ${state.bookingStatusFilter === 'Cancelled' ? 'selected' : ''}>Cancelled</option>
                    </select>
                    <select id="bkPayStatusFilter" class="form-control">
                        <option value="">All Payment Statuses</option>
                        <option value="Unpaid" ${state.paymentStatusFilter === 'Unpaid' ? 'selected' : ''}>Unpaid</option>
                        <option value="Partially Paid" ${state.paymentStatusFilter === 'Partially Paid' ? 'selected' : ''}>Partially Paid</option>
                        <option value="Paid" ${state.paymentStatusFilter === 'Paid' ? 'selected' : ''}>Paid</option>
                        <option value="Refunded" ${state.paymentStatusFilter === 'Refunded' ? 'selected' : ''}>Refunded</option>
                    </select>
                    <button type="button" class="btn btn-secondary btn-sm" data-bk-action="clear-filters">Clear</button>
                </div>
            </div>
            ${bodyHtml}
        `;
    }

    function bindEvents() {
        if (!dom.root) return;
        dom.root.addEventListener('click', (ev) => {
            const pageBtn = ev.target.closest('[data-bk-page]');
            if (pageBtn && !pageBtn.disabled) {
                state.pagination.page = Number(pageBtn.dataset.bkPage) || 1;
                loadList();
                return;
            }
            const btn = ev.target.closest('[data-bk-action]');
            if (!btn) return;
            const action = btn.dataset.bkAction;
            const id = btn.dataset.bkId;
            if (action === 'create') openCreateModal();
            else if (action === 'view' && id) openDetailModal(id);
            else if (action === 'confirm-pay' && id) openConfirmPayModal(id);
            else if (action === 'edit' && id) openEditModal(id);
            else if (action === 'cancel' && id) openCancelModal(id);
            else if (action === 'delete' && id) openDeleteModal(id);
            else if (action === 'retry') loadList();
            else if (action === 'clear-filters') {
                state.searchQuery = '';
                state.bookingStatusFilter = '';
                state.paymentStatusFilter = '';
                state.pagination.page = 1;
                loadList();
            }
        });
        dom.root.addEventListener('input', (ev) => {
            if (ev.target && ev.target.id === 'bkSearchInput') {
                state.searchQuery = ev.target.value.trim();
                state.pagination.page = 1;
                clearTimeout(state.searchTimer);
                state.searchTimer = setTimeout(() => loadList(), 250);
            }
        });
        dom.root.addEventListener('change', (ev) => {
            if (ev.target.id === 'bkStatusFilter') { state.bookingStatusFilter = ev.target.value; state.pagination.page = 1; loadList(); }
            else if (ev.target.id === 'bkPayStatusFilter') { state.paymentStatusFilter = ev.target.value; state.pagination.page = 1; loadList(); }
        });
        document.querySelectorAll('[data-bk-modal-close]').forEach((el) => {
            el.addEventListener('click', () => closeModal(document.getElementById(el.dataset.bkModalClose)));
        });
        if (dom.scheduleSelect) dom.scheduleSelect.addEventListener('change', updateSchedulePreview);
        if (dom.participantsInput) dom.participantsInput.addEventListener('input', updateSchedulePreview);
        if (dom.detailConfirmPayBtn) {
            dom.detailConfirmPayBtn.addEventListener('click', () => {
                const id = dom.detailConfirmPayBtn.dataset.bkId;
                if (id) openConfirmPayModal(id);
            });
        }
        if (dom.detailEditBtn) {
            dom.detailEditBtn.addEventListener('click', () => {
                const id = dom.detailEditBtn.dataset.bkId;
                closeModal(dom.detailModal);
                if (id) openEditModal(id);
            });
        }
        if (dom.detailCancelBookingBtn) {
            dom.detailCancelBookingBtn.addEventListener('click', () => {
                const id = dom.detailCancelBookingBtn.dataset.bkId;
                closeModal(dom.detailModal);
                if (id) openCancelModal(id);
            });
        }
        if (dom.form) dom.form.addEventListener('submit', handleFormSubmit);
        if (dom.confirmPayForm) dom.confirmPayForm.addEventListener('submit', handleConfirmPaySubmit);
        if (dom.confirmCancelBtn) dom.confirmCancelBtn.addEventListener('click', handleCancelConfirm);
        if (dom.confirmDeleteBtn) dom.confirmDeleteBtn.addEventListener('click', handleDeleteConfirm);
    }

    let bound = false;

    window.BookingsModule = {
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
        getById(id) {
            return (state.allRecords.find((r) => r.id === id) || state.records.find((r) => r.id === id)) || null;
        },
        getDashboardRecentRows,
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
