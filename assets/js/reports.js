/* ==========================================================================
   GROUP 5 TOUR MANAGEMENT — REPORTS & ANALYTICS MODULE (MILESTONE 23)
   100% API-backed via /api/v1/reports/{dashboard,financial,bookings,packages,occupancy,guides}.
   ZERO localStorage business data or fabricated chart values.
   Inline SVG charts, RFC-4180 CSV export (explicitly scoped), & print view.
   ========================================================================== */

(function () {
    'use strict';

    const data = window.TOUR_DATA;
    const api = window.ApiClient;
    if (!data || !api) return;

    const currentYear = String(new Date().getFullYear());

    const state = {
        preset: 'year',
        from: `${currentYear}-01-01`,
        to: `${currentYear}-12-31`,
        loading: false,
        error: null,
        bookingsPage: 1,
        reportData: null,
        showToast: null,
        navigateToDashboard: null
    };

    const dom = {
        root: document.getElementById('reportsView')
    };

    const esc = api.escapeHtml;

    function iconSvg(name) {
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${data.icons[name] || ''}</svg>`;
    }

    function notify(title, message) {
        if (typeof state.showToast === 'function') state.showToast(title, message);
    }

    function hasPerm(perm) {
        return window.AuthModule ? window.AuthModule.hasPermission(perm) : false;
    }

    function fmtMoney(n) {
        return '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function pad2(n) {
        return String(n).padStart(2, '0');
    }

    function toIso(d) {
        return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    }

    function applyPreset(preset) {
        const now = new Date();
        const y = now.getFullYear();
        state.preset = preset;
        if (preset === 'today') {
            const t = toIso(now);
            state.from = t; state.to = t;
        } else if (preset === 'month') {
            state.from = toIso(new Date(y, now.getMonth(), 1));
            state.to = toIso(new Date(y, now.getMonth() + 1, 0));
        } else if (preset === 'year') {
            state.from = `${y}-01-01`;
            state.to = `${y}-12-31`;
        }
        state.bookingsPage = 1;
    }

    function csvEscape(val) {
        if (typeof val === 'number' && Number.isFinite(val)) {
            return String(val);
        }
        let s = String(val === null || val === undefined ? '' : val);
        if (/^[=+\-@\t\r]/.test(s)) {
            s = "'" + s;
        }
        return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }

    function downloadCsv(filename, headers, rows) {
        const lines = [headers.map(csvEscape).join(',')];
        rows.forEach((r) => lines.push(r.map(csvEscape).join(',')));
        const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function renderBarChartSvg(items, valueKey, labelKey, colorVar) {
        if (!items || !items.length) {
            return '<div class="empty-state" style="padding:1.25rem;"><p>No trend records in this date range.</p></div>';
        }
        const maxVal = Math.max(1, ...items.map((it) => Number(it[valueKey] || 0)));
        const w = 640;
        const h = 190;
        const padL = 42;
        const padB = 34;
        const plotW = w - padL - 16;
        const plotH = h - padB - 18;
        const slot = plotW / items.length;
        const barW = Math.min(44, Math.max(10, slot * 0.56));

        const bars = items.map((it, i) => {
            const val = Number(it[valueKey] || 0);
            const barH = Math.max(2, (val / maxVal) * plotH);
            const x = padL + i * slot + (slot - barW) / 2;
            const y = 14 + (plotH - barH);
            return `
                <g>
                    <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="5" fill="var(${colorVar}, #0f4c3a)"></rect>
                    <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-size="10" fill="currentColor">${esc(val)}</text>
                    <text x="${(x + barW / 2).toFixed(1)}" y="${h - 12}" text-anchor="middle" font-size="10" fill="currentColor" opacity="0.75">${esc(it[labelKey])}</text>
                </g>
            `;
        }).join('');

        return `
            <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;color:var(--text-primary);" role="img" aria-label="Trend bar chart">
                <line x1="${padL}" y1="${14 + plotH}" x2="${w - 12}" y2="${14 + plotH}" stroke="var(--border)" stroke-width="1"></line>
                ${bars}
            </svg>
        `;
    }

    async function loadReports() {
        const canFin = hasPerm('view_financials');
        const canBk = hasPerm('manage_bookings');
        const canPkg = hasPerm('manage_packages');
        const canOcc = hasPerm('manage_schedules') || hasPerm('view_assigned_schedules');
        const canGuide = hasPerm('manage_guides') || hasPerm('view_assigned_schedules');

        if (!canFin && !canBk && !canPkg && !canOcc && !canGuide) {
            state.reportData = null;
            state.error = 'You do not have permission to view reports.';
            render();
            return;
        }

        state.loading = true;
        state.error = null;
        render();

        const query = { from: state.from, to: state.to };
        const reqs = {
            financial: canFin ? api.get('/reports/financial', query) : Promise.resolve(null),
            bookings: canBk ? api.get('/reports/bookings', Object.assign({}, query, { page: state.bookingsPage, per_page: 20 })) : Promise.resolve(null),
            packages: canPkg ? api.get('/reports/packages', query) : Promise.resolve(null),
            occupancy: canOcc ? api.get('/reports/occupancy', query) : Promise.resolve(null),
            guides: canGuide ? api.get('/reports/guides', query) : Promise.resolve(null)
        };

        try {
            const [financial, bookings, packages, occupancy, guides] = await Promise.all([
                reqs.financial,
                reqs.bookings,
                reqs.packages,
                reqs.occupancy,
                reqs.guides
            ]);
            state.reportData = {
                financial: financial ? financial.data : null,
                bookings: bookings ? bookings.data : null,
                packages: packages ? packages.data : null,
                occupancy: occupancy ? occupancy.data : null,
                guides: guides ? guides.data : null
            };
            state.error = null;
        } catch (err) {
            state.reportData = null;
            state.error = api.firstErrorMessage(err, 'Failed to load reports from the API.');
        } finally {
            state.loading = false;
            render();
        }
    }

    function exportBookingsCsv() {
        const bk = state.reportData && state.reportData.bookings;
        if (!bk || !Array.isArray(bk.items) || !bk.items.length) {
            notify('Nothing to export', 'No booking rows are currently displayed.');
            return;
        }
        const pg = bk.pagination || {};
        downloadCsv(
            `bookings-report-${state.from}-to-${state.to}-page-${pg.page || 1}.csv`,
            ['Booking ID', 'Schedule ID', 'Package', 'Booking Date', 'Participants', 'Total Amount (USD)', 'Booking Status', 'Payment Status'],
            bk.items.map((r) => [r.id, r.schedule_id, r.package_name, r.booking_date, r.participants, r.total_amount, r.booking_status, r.payment_status])
        );
        const scopeMsg = pg.total_pages > 1
            ? `Exported page ${pg.page} of ${pg.total_pages} (${bk.items.length} of ${pg.total} rows).`
            : `Exported all ${bk.items.length} matching row(s).`;
        notify('CSV Exported', scopeMsg);
    }

    function exportFinancialCsv() {
        const fin = state.reportData && state.reportData.financial;
        if (!fin || !fin.summary) {
            notify('Unavailable', 'Financial report data is not loaded.');
            return;
        }
        const s = fin.summary;
        downloadCsv(
            `financial-summary-${state.from}-to-${state.to}.csv`,
            ['Metric', 'Value'],
            [
                ['Period From', state.from],
                ['Period To', state.to],
                ['Completed Payments (USD)', s.completed_payments_total],
                ['Completed Refunds (USD)', s.completed_refunds_total],
                ['Net Collected (USD)', s.net_collected],
                ['Outstanding Balance (USD)', s.outstanding_balance],
                ['Gross Active Booking Value (USD)', s.gross_active_booking_value],
                ['Cancelled Booking Value (USD)', s.cancelled_booking_value],
                ['Completed Payment Count', s.payment_count],
                ['Completed Refund Count', s.refund_count],
                ['Pending Entries (Excluded)', s.pending_entries_count],
                ['Failed Entries (Excluded)', s.failed_entries_count],
                ['Voided Entries (Excluded)', s.voided_entries_count]
            ]
        );
        notify('CSV Exported', 'Financial summary exported for the selected date range.');
    }

    function render() {
        if (!dom.root) return;
        const canFin = hasPerm('view_financials');
        let bodyHtml = '';

        if (state.loading) {
            bodyHtml = api.renderLoading('Calculating live database reports...');
        } else if (state.error) {
            bodyHtml = api.renderError(state.error, 'data-rep-action="retry"');
        } else if (!state.reportData) {
            bodyHtml = api.renderEmpty('No reports loaded', 'Select a date range and click Apply.');
        } else {
            const { financial, bookings, packages, occupancy, guides } = state.reportData;

            const finHtml = financial ? `
                <section class="panel" style="margin-bottom:1.25rem;">
                    <div class="panel-header">
                        <div>
                            <h2 class="panel-title">Financial Summary (Completed Ledger Only)</h2>
                            <p class="panel-subtitle">Pending (${financial.summary.pending_entries_count}), Failed (${financial.summary.failed_entries_count}), and Voided (${financial.summary.voided_entries_count}) entries are excluded from collected totals.</p>
                        </div>
                        <button type="button" class="btn btn-secondary btn-sm" data-rep-action="export-fin">${iconSvg('download')} Financial CSV</button>
                    </div>
                    <div class="stats-grid stats-grid-4" style="margin:1rem 0;">
                        <div class="stat-card"><div class="stat-body"><span class="stat-label">Completed Payments</span><strong class="stat-value">${fmtMoney(financial.summary.completed_payments_total)}</strong><span class="field-hint">${financial.summary.payment_count} txn(s)</span></div></div>
                        <div class="stat-card"><div class="stat-body"><span class="stat-label">Completed Refunds</span><strong class="stat-value">${fmtMoney(financial.summary.completed_refunds_total)}</strong><span class="field-hint">${financial.summary.refund_count} refund(s)</span></div></div>
                        <div class="stat-card"><div class="stat-body"><span class="stat-label">Net Collected</span><strong class="stat-value">${fmtMoney(financial.summary.net_collected)}</strong><span class="field-hint">Payments &minus; Refunds</span></div></div>
                        <div class="stat-card"><div class="stat-body"><span class="stat-label">Outstanding Balance</span><strong class="stat-value">${fmtMoney(financial.summary.outstanding_balance)}</strong><span class="field-hint">Active booking value: ${fmtMoney(financial.summary.gross_active_booking_value)}</span></div></div>
                    </div>
                    ${renderBarChartSvg(financial.trends, 'net_collected', 'period', '--accent')}
                </section>
            ` : '';

            const bkHtml = bookings ? `
                <section class="panel" style="margin-bottom:1.25rem;">
                    <div class="panel-header">
                        <div>
                            <h2 class="panel-title">Booking Analytics</h2>
                            <p class="panel-subtitle">Total ${bookings.summary.total} &middot; Confirmed ${bookings.summary.confirmed} &middot; Pending ${bookings.summary.pending} &middot; Completed ${bookings.summary.completed} &middot; Cancelled ${bookings.summary.cancelled} &middot; Active Pax: ${bookings.summary.active_participants}</p>
                        </div>
                        <button type="button" class="btn btn-secondary btn-sm" data-rep-action="export-bk">${iconSvg('download')} ${bookings.pagination.total_pages > 1 ? 'Export Current Page CSV' : 'Export Filtered CSV'}</button>
                    </div>
                    ${renderBarChartSvg(bookings.trends, 'total', 'period', '--primary')}
                    <div class="table-wrap" style="margin-top:1rem;">
                        <table class="data-table">
                            <thead><tr><th>Ref</th><th>Package</th><th>Date</th><th>Pax</th><th>Total</th><th>Status</th><th>Payment</th></tr></thead>
                            <tbody>
                                ${(bookings.items || []).map((r) => `
                                    <tr>
                                        <td><strong>${esc(r.id)}</strong></td>
                                        <td>${esc(r.package_name)}</td>
                                        <td>${esc(r.booking_date)}</td>
                                        <td>${r.participants}</td>
                                        <td>${fmtMoney(r.total_amount)}</td>
                                        <td><span class="status-badge status-${esc(r.booking_status.toLowerCase())}">${esc(r.booking_status)}</span></td>
                                        <td>${esc(r.payment_status)}</td>
                                    </tr>
                                `).join('') || '<tr><td colspan="7" class="table-empty">No bookings in this date range.</td></tr>'}
                            </tbody>
                        </table>
                    </div>
                    ${bookings.pagination && bookings.pagination.total_pages > 1 ? `
                        <div class="api-pagination-bar">
                            <span>Page <strong>${bookings.pagination.page}</strong> of <strong>${bookings.pagination.total_pages}</strong> &middot; ${bookings.pagination.total} rows (CSV exports current page only)</span>
                            <div class="api-pagination-actions">
                                <button type="button" class="btn btn-secondary btn-sm" data-rep-bk-page="${bookings.pagination.page - 1}" ${bookings.pagination.has_prev ? '' : 'disabled'}>Prev</button>
                                <button type="button" class="btn btn-secondary btn-sm" data-rep-bk-page="${bookings.pagination.page + 1}" ${bookings.pagination.has_next ? '' : 'disabled'}>Next</button>
                            </div>
                        </div>
                    ` : ''}
                </section>
            ` : '';

            const pkgHtml = packages ? `
                <section class="panel" style="margin-bottom:1.25rem;">
                    <div class="panel-header"><h2 class="panel-title">Tour Package Performance</h2></div>
                    <div class="table-wrap">
                        <table class="data-table">
                            <thead><tr><th>Package</th><th>Status</th><th>Bookings</th><th>Pax</th><th>Upcoming</th><th>Occupancy</th>${canFin ? '<th>Booking Value</th><th>Net Collected</th>' : ''}</tr></thead>
                            <tbody>
                                ${(packages.items || []).map((p) => `
                                    <tr>
                                        <td><strong>${esc(p.package_name)}</strong></td>
                                        <td><span class="status-badge status-${esc(p.status.toLowerCase())}">${esc(p.status)}</span></td>
                                        <td>${p.bookings_count}</td>
                                        <td>${p.total_participants}</td>
                                        <td>${p.upcoming_schedules}</td>
                                        <td>${p.occupancy_percent}%</td>
                                        ${canFin ? `<td>${fmtMoney(p.gross_booking_value)}</td><td>${fmtMoney(p.net_collected)}</td>` : ''}
                                    </tr>
                                `).join('') || '<tr><td colspan="8" class="table-empty">No packages found.</td></tr>'}
                            </tbody>
                        </table>
                    </div>
                </section>
            ` : '';

            const occHtml = occupancy ? `
                <section class="panel" style="margin-bottom:1.25rem;">
                    <div class="panel-header"><h2 class="panel-title">Schedule Occupancy</h2></div>
                    <div class="table-wrap">
                        <table class="data-table">
                            <thead><tr><th>Schedule</th><th>Package</th><th>Guide</th><th>Dates</th><th>Booked / Max</th><th>Available</th><th>Occupancy</th></tr></thead>
                            <tbody>
                                ${(occupancy.items || []).map((s) => `
                                    <tr>
                                        <td><strong>${esc(s.schedule_id)}</strong></td>
                                        <td>${esc(s.package_name)}</td>
                                        <td>${esc(s.guide_name)}</td>
                                        <td>${esc(s.departure_date)} → ${esc(s.return_date)}</td>
                                        <td>${s.booked_participants} / ${s.max_participants}</td>
                                        <td>${s.available_spaces}</td>
                                        <td>${s.occupancy_percent}%</td>
                                    </tr>
                                `).join('') || '<tr><td colspan="7" class="table-empty">No schedules departing in this date range.</td></tr>'}
                            </tbody>
                        </table>
                    </div>
                </section>
            ` : '';

            const guideHtml = guides ? `
                <section class="panel">
                    <div class="panel-header"><h2 class="panel-title">Tour Guide Operational Performance</h2></div>
                    <div class="table-wrap">
                        <table class="data-table">
                            <thead><tr><th>Guide</th><th>Status</th><th>Availability</th><th>Assigned</th><th>Upcoming</th><th>Completed</th><th>Participants</th></tr></thead>
                            <tbody>
                                ${(guides.items || []).map((g) => `
                                    <tr>
                                        <td><strong>${esc(g.full_name)}</strong></td>
                                        <td><span class="status-badge status-${esc(g.status.toLowerCase())}">${esc(g.status)}</span></td>
                                        <td>${esc(g.availability)}</td>
                                        <td>${g.assigned_schedules}</td>
                                        <td>${g.upcoming_schedules}</td>
                                        <td>${g.completed_schedules}</td>
                                        <td>${g.associated_participants}</td>
                                    </tr>
                                `).join('') || '<tr><td colspan="7" class="table-empty">No guide records found.</td></tr>'}
                            </tbody>
                        </table>
                    </div>
                </section>
            ` : '';

            bodyHtml = finHtml + bkHtml + pkgHtml + occHtml + guideHtml;
        }

        dom.root.innerHTML = `
            <div class="page-head">
                <div>
                    <span class="eyebrow">Reports &amp; Analytics &middot; <span class="api-status-chip is-live">Live MySQL API</span></span>
                    <h1 class="page-title">Management Reports</h1>
                    <p class="page-subtitle">Read-only operational and financial summaries computed directly from MariaDB.</p>
                </div>
                <div class="page-actions">
                    <button type="button" class="btn btn-secondary" data-rep-action="print">${iconSvg('printer')} Print</button>
                    <button type="button" class="btn btn-primary" data-rep-action="retry">${iconSvg('rotateCcw')} Refresh</button>
                </div>
            </div>

            <div class="toolbar-panel" style="flex-wrap:wrap;">
                <div class="toolbar-filters" style="flex-wrap:wrap;">
                    <select id="repPresetSelect" class="form-control">
                        <option value="year" ${state.preset === 'year' ? 'selected' : ''}>This Year (${currentYear})</option>
                        <option value="month" ${state.preset === 'month' ? 'selected' : ''}>This Month</option>
                        <option value="today" ${state.preset === 'today' ? 'selected' : ''}>Today</option>
                        <option value="custom" ${state.preset === 'custom' ? 'selected' : ''}>Custom Range</option>
                    </select>
                    <input type="date" id="repFromInput" class="form-control" value="${esc(state.from)}" aria-label="From date">
                    <input type="date" id="repToInput" class="form-control" value="${esc(state.to)}" aria-label="To date">
                    <button type="button" class="btn btn-primary btn-sm" data-rep-action="apply">Apply Range</button>
                </div>
            </div>
            ${bodyHtml}
        `;
    }

    function bindEvents() {
        if (!dom.root) return;
        dom.root.addEventListener('click', (ev) => {
            const pageBtn = ev.target.closest('[data-rep-bk-page]');
            if (pageBtn && !pageBtn.disabled) {
                state.bookingsPage = Number(pageBtn.dataset.repBkPage) || 1;
                loadReports();
                return;
            }
            const btn = ev.target.closest('[data-rep-action]');
            if (!btn) return;
            const action = btn.dataset.repAction;
            if (action === 'retry' || action === 'apply') {
                const fromEl = document.getElementById('repFromInput');
                const toEl = document.getElementById('repToInput');
                if (fromEl && toEl) {
                    state.from = fromEl.value;
                    state.to = toEl.value;
                }
                state.bookingsPage = 1;
                loadReports();
            } else if (action === 'print') {
                window.print();
            } else if (action === 'export-bk') {
                exportBookingsCsv();
            } else if (action === 'export-fin') {
                exportFinancialCsv();
            }
        });
        dom.root.addEventListener('change', (ev) => {
            if (ev.target && ev.target.id === 'repPresetSelect') {
                applyPreset(ev.target.value);
                if (ev.target.value !== 'custom') loadReports();
            } else if (ev.target && (ev.target.id === 'repFromInput' || ev.target.id === 'repToInput')) {
                state.preset = 'custom';
            }
        });
    }

    let bound = false;

    window.ReportsModule = {
        init(options) {
            if (options) {
                state.showToast = options.showToast || null;
                state.navigateToDashboard = options.navigateToDashboard || null;
            }
            if (!bound) {
                bindEvents();
                bound = true;
            }
        },
        async refresh() {
            if (dom.root && !dom.root.hidden) {
                await loadReports();
            }
        },
        async render() {
            render();
            await loadReports();
        },
        _csvEscape: csvEscape
    };
})();
