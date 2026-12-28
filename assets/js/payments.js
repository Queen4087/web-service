/* ==========================================================================
   GROUP 5 TOUR MANAGEMENT — PAYMENTS & REFUNDS LEDGER (NEW — MILESTONE 22A)
   Protected strictly by backend `view_financials` permission (Admin & Manager).
   Immutable financial ledger backed by /api/v1/payments.
   ========================================================================== */

(function () {
    'use strict';

    const data = window.TOUR_DATA;
    const api = window.ApiClient;
    if (!data || !api) return;

    const PAYMENT_METHODS = ['Bank Transfer', 'Card', 'Mobile Money', 'Cash', 'Other'];

    const state = {
        records: [],
        bookingsLookup: [],
        pagination: { page: 1, per_page: 10, total: 0, total_pages: 0, has_next: false, has_prev: false },
        searchQuery: '',
        typeFilter: '',
        methodFilter: '',
        statusFilter: '',
        bookingFilter: '',
        sort: 'paid_at',
        order: 'desc',
        loading: false,
        error: null,
        editingRecord: null,
        searchTimer: null,
        onDataChange: null,
        showToast: null
    };

    const dom = {
        root: document.getElementById('paymentsView')
    };

    const esc = api.escapeHtml;

    function iconSvg(name) {
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${data.icons[name] || ''}</svg>`;
    }

    function notify(title, message) {
        if (typeof state.showToast === 'function') state.showToast(title, message);
    }

    function canView() {
        return window.AuthModule ? window.AuthModule.hasPermission('view_financials') : false;
    }

    function fmtMoney(val) {
        return '$' + Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function fmtDateTime(val) {
        if (!val) return '—';
        const normalized = String(val).replace(' ', 'T');
        const d = new Date(normalized);
        if (Number.isNaN(d.getTime())) return String(val);
        return new Intl.DateTimeFormat('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        }).format(d);
    }

    function getStats() {
        return {
            total: state.pagination.total || state.records.length,
            completed: state.records.filter((r) => r.payment_status === 'Completed').length,
            pending: state.records.filter((r) => r.payment_status === 'Pending').length,
            refunds: state.records.filter((r) => r.payment_type === 'Refund').length
        };
    }

    function emitChange() {
        if (typeof state.onDataChange === 'function') state.onDataChange(getStats());
    }

    function ensureModals() {
        if (document.getElementById('paymentFormModal')) return;
        const container = document.createElement('div');
        container.innerHTML = `
            <div class="modal-backdrop" id="paymentFormModal" role="dialog" aria-modal="true" aria-labelledby="payFormTitle" hidden>
                <div class="modal-card">
                    <div class="modal-header">
                        <div>
                            <span class="eyebrow" id="payFormEyebrow">Immutable Ledger</span>
                            <h2 id="payFormTitle">Record Payment / Refund</h2>
                        </div>
                        <button type="button" class="icon-btn" data-pay-modal-close="paymentFormModal" aria-label="Close">
                            ${iconSvg('x')}
                        </button>
                    </div>
                    <form id="paymentForm" class="modal-body" novalidate>
                        <div class="form-group">
                            <label for="payBookingSelect" class="form-label">Booking <span class="req">*</span></label>
                            <select id="payBookingSelect" class="form-control" required></select>
                            <span class="field-error" id="payBookingError" role="alert"></span>
                        </div>
                        <div class="form-grid">
                            <div class="form-group">
                                <label for="payTypeSelect" class="form-label">Type <span class="req">*</span></label>
                                <select id="payTypeSelect" class="form-control" required>
                                    <option value="Payment">Payment</option>
                                    <option value="Refund">Refund</option>
                                </select>
                                <span class="field-error" id="payTypeError" role="alert"></span>
                            </div>
                            <div class="form-group">
                                <label for="payAmountInput" class="form-label">Amount (USD) <span class="req">*</span></label>
                                <input type="number" id="payAmountInput" class="form-control" step="0.01" min="0.01" placeholder="e.g., 500.00" required>
                                <span class="field-error" id="payAmountError" role="alert"></span>
                            </div>
                        </div>
                        <div class="form-grid">
                            <div class="form-group">
                                <label for="payMethodSelect" class="form-label">Payment Method <span class="req">*</span></label>
                                <select id="payMethodSelect" class="form-control" required>
                                    ${PAYMENT_METHODS.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join('')}
                                </select>
                            </div>
                            <div class="form-group">
                                <label for="payStatusSelect" class="form-label">Status <span class="req">*</span></label>
                                <select id="payStatusSelect" class="form-control" required>
                                    <option value="Completed">Completed</option>
                                    <option value="Pending">Pending</option>
                                </select>
                            </div>
                        </div>
                        <div class="form-group">
                            <label for="payRefInput" class="form-label">Transaction Reference <span class="optional-tag">(Optional)</span></label>
                            <input type="text" id="payRefInput" class="form-control" maxlength="100" placeholder="Auto-generated if left blank">
                            <span class="field-error" id="payRefError" role="alert"></span>
                        </div>
                        <div class="form-group">
                            <label for="payNotesInput" class="form-label">Notes <span class="optional-tag">(Optional)</span></label>
                            <textarea id="payNotesInput" class="form-control" rows="2" maxlength="500" placeholder="Deposit, final settlement, or refund reason..."></textarea>
                        </div>
                        <div class="modal-footer">
                            <button type="button" class="btn btn-secondary" data-pay-modal-close="paymentFormModal">Cancel</button>
                            <button type="submit" class="btn btn-primary" id="paySaveBtn">Record Entry</button>
                        </div>
                    </form>
                </div>
            </div>

            <div class="modal-backdrop" id="paymentEditModal" role="dialog" aria-modal="true" aria-labelledby="payEditTitle" hidden>
                <div class="modal-card modal-sm">
                    <div class="modal-header">
                        <div>
                            <span class="eyebrow">Ledger Update</span>
                            <h2 id="payEditTitle">Update Payment Entry</h2>
                        </div>
                        <button type="button" class="icon-btn" data-pay-modal-close="paymentEditModal" aria-label="Close">
                            ${iconSvg('x')}
                        </button>
                    </div>
                    <form id="paymentEditForm" class="modal-body" novalidate>
                        <p class="field-hint" id="payEditMeta" style="margin-top:0;"></p>
                        <div class="form-group" id="payEditStatusGroup">
                            <label for="payEditStatusSelect" class="form-label">Payment Status</label>
                            <select id="payEditStatusSelect" class="form-control">
                                <option value="Pending">Pending</option>
                                <option value="Completed">Completed (Settle)</option>
                                <option value="Failed">Failed</option>
                                <option value="Voided">Voided</option>
                            </select>
                            <span class="field-hint">Only Pending entries may change status. Completed records are financially immutable.</span>
                        </div>
                        <div class="form-group">
                            <label for="payEditNotesInput" class="form-label">Notes</label>
                            <textarea id="payEditNotesInput" class="form-control" rows="3" maxlength="500"></textarea>
                        </div>
                        <div class="modal-footer">
                            <button type="button" class="btn btn-secondary" data-pay-modal-close="paymentEditModal">Cancel</button>
                            <button type="submit" class="btn btn-primary" id="payEditSaveBtn">Save Update</button>
                        </div>
                    </form>
                </div>
            </div>

            <div class="modal-backdrop" id="paymentDetailModal" role="dialog" aria-modal="true" aria-labelledby="payDetailTitle" hidden>
                <div class="modal-card modal-sm">
                    <div class="modal-header">
                        <div>
                            <span class="eyebrow" id="payDetailId">—</span>
                            <h2 id="payDetailTitle">Transaction Details</h2>
                        </div>
                        <button type="button" class="icon-btn" data-pay-modal-close="paymentDetailModal" aria-label="Close">
                            ${iconSvg('x')}
                        </button>
                    </div>
                    <div class="modal-body" id="payDetailBody"></div>
                </div>
            </div>
        `;
        document.body.appendChild(container);
    }

    async function ensureBookingsLookup() {
        const res = await api.get('/bookings', { page: 1, per_page: 100, sort: 'booking_date', order: 'desc' });
        state.bookingsLookup = (res.data && res.data.items) || [];
        return state.bookingsLookup;
    }

    async function loadList(options) {
        if (!canView()) {
            state.records = [];
            state.error = 'Forbidden: only Admin and Manager accounts may view the financial ledger.';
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
            const res = await api.get('/payments', {
                page: state.pagination.page,
                per_page: state.pagination.per_page,
                search: state.searchQuery,
                payment_type: state.typeFilter,
                payment_method: state.methodFilter,
                payment_status: state.statusFilter,
                booking_id: state.bookingFilter,
                sort: state.sort,
                order: state.order
            });
            const dataObj = res.data || {};
            state.records = dataObj.items || [];
            state.pagination = dataObj.pagination || state.pagination;
            state.error = null;
        } catch (err) {
            state.error = api.firstErrorMessage(err, 'Failed to load payments ledger.');
            state.records = [];
        } finally {
            state.loading = false;
            emitChange();
            render();
        }
    }

    async function openCreateModal() {
        if (!canView()) return;
        ensureModals();
        try {
            await ensureBookingsLookup();
        } catch (err) {
            notify('Error', api.firstErrorMessage(err, 'Could not load bookings list.'));
            return;
        }
        const sel = document.getElementById('payBookingSelect');
        sel.innerHTML = '<option value="">Select booking...</option>' + state.bookingsLookup.map((b) => {
            const net = b.payment_summary ? Number(b.payment_summary.net_collected || 0) : 0;
            const bal = b.payment_summary ? Number(b.payment_summary.outstanding_balance || 0) : 0;
            return `<option value="${esc(b.id)}">${esc(b.id)} — ${esc(b.customer_name)} (Paid ${fmtMoney(net)} · Bal ${fmtMoney(bal)} · ${esc(b.booking_status)})</option>`;
        }).join('');
        document.getElementById('paymentForm').reset();
        ['payBookingError', 'payTypeError', 'payAmountError', 'payRefError'].forEach((id) => {
            document.getElementById(id).textContent = '';
        });
        document.getElementById('paymentFormModal').hidden = false;
    }

    async function openDetailModal(id) {
        ensureModals();
        try {
            const res = await api.get(`/payments/${encodeURIComponent(id)}`);
            const p = res.data.payment;
            const fin = res.data.booking_financial_summary || {};
            document.getElementById('payDetailId').textContent = p.transaction_reference || p.id;
            document.getElementById('payDetailBody').innerHTML = `
                <div class="detail-kv-list">
                    <div><span>Entry ID</span><strong>${esc(p.id)}</strong></div>
                    <div><span>Booking</span><strong>${esc(p.booking_id)} (${esc(p.booking && p.booking.customer_name || '')})</strong></div>
                    <div><span>Type / Amount</span><strong class="${p.payment_type === 'Refund' ? 'pay-type-refund' : 'pay-type-payment'}">${esc(p.payment_type)} ${fmtMoney(p.amount)}</strong></div>
                    <div><span>Method</span><strong>${esc(p.payment_method)}</strong></div>
                    <div><span>Status</span><strong>${esc(p.payment_status)}</strong></div>
                    <div><span>Date</span><strong>${fmtDateTime(p.paid_at)}</strong></div>
                    <div><span>Booking Total</span><strong>${fmtMoney(fin.booking_total !== undefined ? fin.booking_total : (p.booking && p.booking.total_amount))}</strong></div>
                    <div><span>Net Collected</span><strong>${fmtMoney(fin.net_collected)}</strong></div>
                    <div><span>Outstanding</span><strong>${fmtMoney(fin.outstanding_balance)}</strong></div>
                    <div><span>Notes</span><strong>${esc(p.notes || '—')}</strong></div>
                </div>
                <div class="modal-footer">
                    <button type="button" class="btn btn-secondary" data-pay-modal-close="paymentDetailModal">Close</button>
                </div>
            `;
            document.getElementById('paymentDetailModal').hidden = false;
        } catch (err) {
            notify('Error', api.firstErrorMessage(err, 'Payment record not found.'));
        }
    }

    function openEditModal(id) {
        if (!canView()) return;
        ensureModals();
        const rec = state.records.find((r) => r.id === id);
        if (!rec) return;
        state.editingRecord = rec;
        document.getElementById('payEditMeta').textContent = `${rec.id} · ${rec.payment_type} ${fmtMoney(rec.amount)} · Currently ${rec.payment_status}`;
        const statusSel = document.getElementById('payEditStatusSelect');
        const statusGroup = document.getElementById('payEditStatusGroup');
        statusSel.value = rec.payment_status;
        if (rec.payment_status === 'Pending') {
            statusGroup.hidden = false;
            statusSel.disabled = false;
        } else {
            statusGroup.hidden = true;
            statusSel.disabled = true;
        }
        document.getElementById('payEditNotesInput').value = rec.notes || '';
        document.getElementById('paymentEditModal').hidden = false;
    }

    async function handleCreateSubmit(ev) {
        ev.preventDefault();
        if (!canView()) return;
        ['payBookingError', 'payTypeError', 'payAmountError', 'payRefError'].forEach((id) => {
            document.getElementById(id).textContent = '';
        });

        const payload = {
            booking_id: document.getElementById('payBookingSelect').value,
            payment_type: document.getElementById('payTypeSelect').value,
            amount: document.getElementById('payAmountInput').value.trim(),
            payment_method: document.getElementById('payMethodSelect').value,
            payment_status: document.getElementById('payStatusSelect').value,
            transaction_reference: document.getElementById('payRefInput').value.trim() || null,
            notes: document.getElementById('payNotesInput').value.trim() || null
        };

        const saveBtn = document.getElementById('paySaveBtn');
        api.setButtonLoading(saveBtn, true, 'Recording...');
        try {
            await api.post('/payments', payload);
            document.getElementById('paymentFormModal').hidden = true;
            notify('Ledger updated', `${payload.payment_type} recorded and booking payment status synced by server.`);
            await loadList({ silent: true });
            if (window.BookingsModule) window.BookingsModule.refresh().catch(() => {});
        } catch (err) {
            api.applyServerFieldErrors(err, {
                booking_id: 'payBookingError',
                payment_type: 'payTypeError',
                amount: 'payAmountError',
                transaction_reference: 'payRefError'
            });
            notify(err.status === 409 ? 'Payment conflict' : 'Validation error', api.firstErrorMessage(err));
        } finally {
            api.setButtonLoading(saveBtn, false);
        }
    }

    async function handleEditSubmit(ev) {
        ev.preventDefault();
        if (!state.editingRecord || !canView()) return;
        const payload = {
            notes: document.getElementById('payEditNotesInput').value.trim() || null
        };
        if (state.editingRecord.payment_status === 'Pending') {
            payload.payment_status = document.getElementById('payEditStatusSelect').value;
        }
        const saveBtn = document.getElementById('payEditSaveBtn');
        api.setButtonLoading(saveBtn, true, 'Saving...');
        try {
            await api.put(`/payments/${encodeURIComponent(state.editingRecord.id)}`, payload);
            document.getElementById('paymentEditModal').hidden = true;
            notify('Entry updated', 'Payment ledger entry updated.');
            state.editingRecord = null;
            await loadList({ silent: true });
            if (window.BookingsModule) window.BookingsModule.refresh().catch(() => {});
        } catch (err) {
            notify(err.status === 409 ? 'Immutable entry' : 'Update failed', api.firstErrorMessage(err));
        } finally {
            api.setButtonLoading(saveBtn, false);
        }
    }

    function renderPagination() {
        const p = state.pagination;
        if (!p || p.total <= 0) return '';
        return `
            <div class="api-pagination-bar">
                <span>Page <strong>${p.page}</strong> of <strong>${Math.max(1, p.total_pages)}</strong> &middot; ${p.total} ledger entr${p.total === 1 ? 'y' : 'ies'}</span>
                <div class="api-pagination-actions">
                    <button type="button" class="btn btn-secondary btn-sm" data-pay-page="${p.page - 1}" ${p.has_prev ? '' : 'disabled'}>Previous</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-pay-page="${p.page + 1}" ${p.has_next ? '' : 'disabled'}>Next</button>
                </div>
            </div>
        `;
    }

    function render() {
        if (!dom.root) return;
        const stats = getStats();
        let bodyHtml = '';

        if (state.loading) {
            bodyHtml = api.renderLoading('Loading immutable payment ledger...');
        } else if (state.error) {
            bodyHtml = api.renderError(state.error, 'data-pay-action="retry"');
        } else if (!state.records.length) {
            bodyHtml = api.renderEmpty('No payment records found', 'Record a payment or refund entry, or adjust your filters.');
        } else {
            bodyHtml = `
                <div class="panel">
                    <div class="table-wrap">
                        <table class="data-table">
                            <thead>
                                <tr>
                                    <th>Reference</th>
                                    <th>Booking / Customer</th>
                                    <th>Type</th>
                                    <th>Method</th>
                                    <th>Amount</th>
                                    <th>Status</th>
                                    <th>Date</th>
                                    <th class="text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${state.records.map((rec) => `
                                    <tr>
                                        <td><strong>${esc(rec.transaction_reference)}</strong><span class="table-sub">${esc(rec.id)}</span></td>
                                        <td><strong>${esc(rec.booking_id)}</strong><span class="table-sub">${esc((rec.booking && rec.booking.customer_name) || '')}</span></td>
                                        <td><span class="${rec.payment_type === 'Refund' ? 'pay-type-refund' : 'pay-type-payment'}">${esc(rec.payment_type)}</span></td>
                                        <td>${esc(rec.payment_method)}</td>
                                        <td><strong>${rec.payment_type === 'Refund' ? '-' : ''}${fmtMoney(rec.amount)}</strong></td>
                                        <td><span class="status-badge">${esc(rec.payment_status)}</span></td>
                                        <td>${fmtDateTime(rec.paid_at)}</td>
                                        <td class="text-right">
                                            <div class="row-actions">
                                                <button type="button" class="icon-action-btn" data-pay-action="view" data-pay-id="${esc(rec.id)}" title="View">${iconSvg('eye')}</button>
                                                <button type="button" class="icon-action-btn" data-pay-action="edit" data-pay-id="${esc(rec.id)}" title="${rec.payment_status === 'Pending' ? 'Settle / Edit Notes' : 'Edit Notes'}">${iconSvg('edit')}</button>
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
                    <span class="eyebrow">Financial Ledger &middot; <span class="api-status-chip is-live">Immutable API</span></span>
                    <h1 class="page-title">Payments &amp; Refunds</h1>
                    <p class="page-subtitle">Record payments, settle pending entries, and issue manual refunds. Ledger entries cannot be physically deleted.</p>
                </div>
                <div class="page-actions">
                    <button type="button" class="btn btn-secondary" data-pay-action="retry">${iconSvg('rotateCcw')} Refresh</button>
                    ${canView() ? `<button type="button" class="btn btn-primary" data-pay-action="create">${iconSvg('plus')} Record Entry</button>` : ''}
                </div>
            </div>

            <div class="stats-grid stats-grid-4">
                <div class="stat-card"><div class="stat-icon accent-primary">${iconSvg('creditCard')}</div><div class="stat-body"><span class="stat-label">Total Ledger Rows</span><strong class="stat-value">${stats.total}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-primary">${iconSvg('checkCircle')}</div><div class="stat-body"><span class="stat-label">Completed (Page)</span><strong class="stat-value">${stats.completed}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-gold">${iconSvg('clock')}</div><div class="stat-body"><span class="stat-label">Pending (Page)</span><strong class="stat-value">${stats.pending}</strong></div></div>
                <div class="stat-card"><div class="stat-icon accent-gold">${iconSvg('rotateCcw')}</div><div class="stat-body"><span class="stat-label">Refunds (Page)</span><strong class="stat-value">${stats.refunds}</strong></div></div>
            </div>

            <div class="toolbar-panel">
                <div class="toolbar-search">
                    ${iconSvg('search')}
                    <input type="search" id="paySearchInput" class="form-control" placeholder="Search by txn reference, booking ID, or customer..." value="${esc(state.searchQuery)}">
                </div>
                <div class="toolbar-filters">
                    <select id="payTypeFilter" class="form-control">
                        <option value="">All Types</option>
                        <option value="Payment" ${state.typeFilter === 'Payment' ? 'selected' : ''}>Payment</option>
                        <option value="Refund" ${state.typeFilter === 'Refund' ? 'selected' : ''}>Refund</option>
                    </select>
                    <select id="payMethodFilter" class="form-control">
                        <option value="">All Methods</option>
                        ${PAYMENT_METHODS.map((m) => `<option value="${esc(m)}" ${state.methodFilter === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}
                    </select>
                    <select id="payStatusFilter" class="form-control">
                        <option value="">All Statuses</option>
                        <option value="Completed" ${state.statusFilter === 'Completed' ? 'selected' : ''}>Completed</option>
                        <option value="Pending" ${state.statusFilter === 'Pending' ? 'selected' : ''}>Pending</option>
                        <option value="Failed" ${state.statusFilter === 'Failed' ? 'selected' : ''}>Failed</option>
                        <option value="Voided" ${state.statusFilter === 'Voided' ? 'selected' : ''}>Voided</option>
                    </select>
                    <button type="button" class="btn btn-secondary btn-sm" data-pay-action="clear-filters">Clear</button>
                </div>
            </div>
            ${bodyHtml}
        `;
    }

    function bindEvents() {
        if (!dom.root) return;
        dom.root.addEventListener('click', (ev) => {
            const pageBtn = ev.target.closest('[data-pay-page]');
            if (pageBtn && !pageBtn.disabled) {
                state.pagination.page = Number(pageBtn.dataset.payPage) || 1;
                loadList();
                return;
            }
            const btn = ev.target.closest('[data-pay-action]');
            if (!btn) return;
            const action = btn.dataset.payAction;
            const id = btn.dataset.payId;
            if (action === 'create') openCreateModal();
            else if (action === 'view' && id) openDetailModal(id);
            else if (action === 'edit' && id) openEditModal(id);
            else if (action === 'retry') loadList();
            else if (action === 'clear-filters') {
                state.searchQuery = '';
                state.typeFilter = '';
                state.methodFilter = '';
                state.statusFilter = '';
                state.bookingFilter = '';
                state.pagination.page = 1;
                loadList();
            }
        });
        dom.root.addEventListener('input', (ev) => {
            if (ev.target && ev.target.id === 'paySearchInput') {
                state.searchQuery = ev.target.value.trim();
                state.pagination.page = 1;
                clearTimeout(state.searchTimer);
                state.searchTimer = setTimeout(() => loadList(), 250);
            }
        });
        dom.root.addEventListener('change', (ev) => {
            if (ev.target.id === 'payTypeFilter') { state.typeFilter = ev.target.value; state.pagination.page = 1; loadList(); }
            else if (ev.target.id === 'payMethodFilter') { state.methodFilter = ev.target.value; state.pagination.page = 1; loadList(); }
            else if (ev.target.id === 'payStatusFilter') { state.statusFilter = ev.target.value; state.pagination.page = 1; loadList(); }
        });

        document.addEventListener('click', (ev) => {
            const closeBtn = ev.target.closest('[data-pay-modal-close]');
            if (closeBtn) {
                const modal = document.getElementById(closeBtn.dataset.payModalClose);
                if (modal) modal.hidden = true;
            }
        });
        document.addEventListener('submit', (ev) => {
            if (ev.target && ev.target.id === 'paymentForm') handleCreateSubmit(ev);
            else if (ev.target && ev.target.id === 'paymentEditForm') handleEditSubmit(ev);
        });
    }

    let bound = false;

    window.PaymentsModule = {
        init(options) {
            if (options) {
                state.onDataChange = options.onDataChange || null;
                state.showToast = options.showToast || null;
            }
            ensureModals();
            if (!bound) {
                bindEvents();
                bound = true;
            }
        },
        async refresh() {
            if (!canView()) return;
            await loadList({ silent: true });
        },
        async render() {
            render();
            await loadList();
        },
        getStats,
        openCreateModal
    };
})();
