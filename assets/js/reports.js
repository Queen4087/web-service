/* ==========================================================================
   GROUP 5 TOUR MANAGEMENT — REPORTS & ANALYTICS MODULE (MILESTONE 9)
   Computes 100% live analytics from existing module stores (zero duplicate data).
   Enforces centralized AuthModule RBAC checks (Admin & Manager).
   Vanilla JS SVG visualizations, RFC-4180 CSV export, & print-friendly view.
   ========================================================================== */

(function () {
    'use strict';

    const data = window.TOUR_DATA;
    if (!data) return;

    const state = {
        preset: 'year', // 'all' | 'today' | 'week' | 'month' | 'year' | 'custom'
        customFrom: '',
        customTo: '',
        showToast: null,
        navigateToDashboard: null
    };

    const dom = {
        root: document.getElementById('reportsView')
    };

    /* ----------------------------------------------------------------------
       Utilities & Formatting
       ---------------------------------------------------------------------- */
    function escapeHtml(val) {
        return String(val)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function iconSvg(name) {
        const path = data.icons[name] || '';
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
    }

    function notify(title, message) {
        if (typeof state.showToast === 'function') state.showToast(title, message);
    }

    function fmtMoney(n) {
        return `$${Math.round(Number(n) || 0).toLocaleString('en-US')}`;
    }

    function pad2(n) {
        return String(n).padStart(2, '0');
    }

    function toIso(d) {
        return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    }

    /* RFC-4180 CSV cell escaping */
    function csvEscape(value) {
        const str = String(value === null || value === undefined ? '' : value);
        if (/[",\r\n]/.test(str)) {
            return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
    }

    function downloadCsv(filename, headers, rows) {
        const lines = [headers.map(csvEscape).join(',')];
        rows.forEach((row) => lines.push(row.map(csvEscape).join(',')));
        const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    /* ----------------------------------------------------------------------
       Date Range Resolution
       ---------------------------------------------------------------------- */
    function resolveDateRange(preset, customFrom, customTo, nowDate) {
        const now = nowDate ? new Date(nowDate) : new Date();
        const today = toIso(now);

        if (preset === 'today') {
            return { from: today, to: today, label: `Today (${today})` };
        }
        if (preset === 'week') {
            const start = new Date(now);
            const day = start.getDay();
            const diff = day === 0 ? 6 : day - 1; // Monday start
            start.setDate(start.getDate() - diff);
            const end = new Date(start);
            end.setDate(start.getDate() + 6);
            return { from: toIso(start), to: toIso(end), label: `This Week (${toIso(start)} to ${toIso(end)})` };
        }
        if (preset === 'month') {
            const start = new Date(now.getFullYear(), now.getMonth(), 1);
            const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
            return { from: toIso(start), to: toIso(end), label: `This Month (${toIso(start)} to ${toIso(end)})` };
        }
        if (preset === 'year') {
            const y = now.getFullYear();
            return { from: `${y}-01-01`, to: `${y}-12-31`, label: `This Year (${y})` };
        }
        if (preset === 'custom') {
            return {
                from: customFrom || '',
                to: customTo || '',
                label: customFrom || customTo
                    ? `Custom (${customFrom || 'start'} to ${customTo || 'end'})`
                    : 'Custom Range (All Dates)'
            };
        }
        return { from: '', to: '', label: 'All Time' };
    }

    function inDateRange(isoDate, range) {
        if (!isoDate) return false;
        if (range.from && isoDate < range.from) return false;
        if (range.to && isoDate > range.to) return false;
        return true;
    }

    /* ----------------------------------------------------------------------
       Live Analytics Engine (Pure Function — Testable in Node!)
       ---------------------------------------------------------------------- */
    function computeReportSnapshot(sources, range) {
        const destinations = Array.isArray(sources.destinations) ? sources.destinations : [];
        const packages = Array.isArray(sources.packages) ? sources.packages : [];
        const guides = Array.isArray(sources.guides) ? sources.guides : [];
        const schedules = Array.isArray(sources.schedules) ? sources.schedules : [];
        const bookings = Array.isArray(sources.bookings) ? sources.bookings : [];

        const destMap = new Map(destinations.map((d) => [d.id, d]));
        const pkgMap = new Map(packages.map((p) => [p.id, p]));
        const schedMap = new Map(schedules.map((s) => [s.id, s]));

        const filteredBookings = bookings.filter((b) => inDateRange(b.bookingDate, range));
        const filteredSchedules = schedules.filter((s) => inDateRange(s.departureDate, range));

        /* 1. Booking Analytics */
        const bookingCounts = {
            total: filteredBookings.length,
            confirmed: filteredBookings.filter((b) => b.bookingStatus === 'Confirmed').length,
            pending: filteredBookings.filter((b) => b.bookingStatus === 'Pending').length,
            completed: filteredBookings.filter((b) => b.bookingStatus === 'Completed').length,
            cancelled: filteredBookings.filter((b) => b.bookingStatus === 'Cancelled').length
        };

        /* 2. Financial Summary (Cancelled bookings NEVER count as active revenue!) */
        const activeBookings = filteredBookings.filter((b) => b.bookingStatus !== 'Cancelled');
        const totalBookingValue = activeBookings.reduce((sum, b) => sum + (Number(b.totalAmount) || 0), 0);
        const collectedPayments = activeBookings
            .filter((b) => b.paymentStatus !== 'Refunded')
            .reduce((sum, b) => sum + (Number(b.amountPaid) || 0), 0);
        const outstandingBalances = activeBookings
            .filter((b) => b.paymentStatus !== 'Refunded')
            .reduce((sum, b) => sum + (Number(b.outstandingBalance) || 0), 0);
        const refundedAmounts = filteredBookings
            .filter((b) => b.paymentStatus === 'Refunded')
            .reduce((sum, b) => sum + (Number(b.totalAmount) || 0), 0);

        /* 3. Monthly Trends (Booking Volume + Active Booking Value vs Collected) */
        const monthlyMap = new Map();
        filteredBookings.forEach((b) => {
            const monthKey = String(b.bookingDate || '').slice(0, 7); // YYYY-MM
            if (!monthKey) return;
            if (!monthlyMap.has(monthKey)) {
                monthlyMap.set(monthKey, {
                    month: monthKey,
                    activeCount: 0,
                    cancelledCount: 0,
                    bookingValue: 0,
                    collected: 0,
                    outstanding: 0,
                    refunded: 0
                });
            }
            const bucket = monthlyMap.get(monthKey);
            if (b.bookingStatus === 'Cancelled') {
                bucket.cancelledCount += 1;
            } else {
                bucket.activeCount += 1;
                bucket.bookingValue += Number(b.totalAmount) || 0;
                if (b.paymentStatus !== 'Refunded') {
                    bucket.collected += Number(b.amountPaid) || 0;
                    bucket.outstanding += Number(b.outstandingBalance) || 0;
                }
            }
            if (b.paymentStatus === 'Refunded') {
                bucket.refunded += Number(b.totalAmount) || 0;
            }
        });
        const monthlySeries = Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month));

        /* 4. Tour & Destination Popularity (derived from active filteredBookings -> schedule -> package) */
        const pkgPerf = new Map();
        const destPerf = new Map();
        activeBookings.forEach((b) => {
            const sched = schedMap.get(b.scheduleId);
            if (!sched) return;
            const pkg = pkgMap.get(sched.packageId);
            const pkgName = pkg ? pkg.name : 'Removed Package';
            if (!pkgPerf.has(sched.packageId)) {
                pkgPerf.set(sched.packageId, { id: sched.packageId, name: pkgName, bookings: 0, participants: 0, value: 0 });
            }
            const pp = pkgPerf.get(sched.packageId);
            pp.bookings += 1;
            pp.participants += Number(b.participants) || 0;
            pp.value += Number(b.totalAmount) || 0;

            if (pkg && Array.isArray(pkg.destinationIds)) {
                pkg.destinationIds.forEach((dId) => {
                    const dest = destMap.get(dId);
                    const dName = dest ? dest.name : 'Removed Destination';
                    if (!destPerf.has(dId)) {
                        destPerf.set(dId, { id: dId, name: dName, bookings: 0, participants: 0 });
                    }
                    const dp = destPerf.get(dId);
                    dp.bookings += 1;
                    dp.participants += Number(b.participants) || 0;
                });
            }
        });

        const popularPackages = Array.from(pkgPerf.values()).sort((a, b) => b.participants - a.participants || b.bookings - a.bookings);
        const popularDestinations = Array.from(destPerf.values()).sort((a, b) => b.participants - a.participants || b.bookings - a.bookings);

        /* 5. Schedule Performance & Occupancy */
        const scheduleStats = {
            total: filteredSchedules.length,
            upcoming: filteredSchedules.filter((s) => s.status === 'Upcoming').length,
            ongoing: filteredSchedules.filter((s) => s.status === 'Ongoing').length,
            completed: filteredSchedules.filter((s) => s.status === 'Completed').length,
            cancelled: filteredSchedules.filter((s) => s.status === 'Cancelled').length
        };

        const occupancyRows = filteredSchedules
            .map((s) => {
                const pkg = pkgMap.get(s.packageId);
                const cap = Math.max(0, Number(s.maxParticipants) || 0);
                const booked = Math.max(0, Number(s.bookedParticipants) || 0);
                const rate = cap > 0 ? Math.min(100, Math.round((booked / cap) * 100)) : 0;
                return {
                    id: s.id,
                    packageName: pkg ? pkg.name : 'Removed Package',
                    departureDate: s.departureDate,
                    status: s.status,
                    booked,
                    capacity: cap,
                    rate
                };
            })
            .sort((a, b) => a.departureDate.localeCompare(b.departureDate));

        const activeScheds = occupancyRows.filter((r) => r.status !== 'Cancelled');
        const totalCap = activeScheds.reduce((sum, r) => sum + r.capacity, 0);
        const totalBooked = activeScheds.reduce((sum, r) => sum + r.booked, 0);
        const avgOccupancy = totalCap > 0 ? Math.round((totalBooked / totalCap) * 100) : 0;

        /* 6. Guide Performance (non-financial) */
        const activeGuidesCount = guides.filter((g) => g.status === 'Active').length;
        const guideRows = guides.map((g) => {
            const assigned = filteredSchedules.filter((s) => s.guideId === g.id);
            return {
                id: g.id,
                fullName: g.fullName,
                status: g.status,
                availability: g.availability,
                assigned: assigned.length,
                completed: assigned.filter((s) => s.status === 'Completed').length,
                upcoming: assigned.filter((s) => s.status === 'Upcoming').length,
                ongoing: assigned.filter((s) => s.status === 'Ongoing').length
            };
        }).sort((a, b) => b.assigned - a.assigned || a.fullName.localeCompare(b.fullName));

        return {
            range,
            filteredBookings,
            bookingCounts,
            financial: {
                totalBookingValue,
                collectedPayments,
                outstandingBalances,
                refundedAmounts
            },
            monthlySeries,
            popularPackages,
            popularDestinations,
            scheduleStats,
            occupancyRows,
            avgOccupancy,
            activeGuidesCount,
            guideRows
        };
    }

    function readLiveSources() {
        return {
            destinations: window.DestinationsModule ? window.DestinationsModule.getRecords() : [],
            packages: window.TourPackagesModule ? window.TourPackagesModule.getRecords() : [],
            guides: window.TourGuidesModule ? window.TourGuidesModule.getRecords() : [],
            schedules: window.TourSchedulesModule ? window.TourSchedulesModule.getRecords() : [],
            bookings: window.BookingsModule ? window.BookingsModule.getRecords() : []
        };
    }

    function getCurrentSnapshot() {
        const range = resolveDateRange(state.preset, state.customFrom, state.customTo);
        return computeReportSnapshot(readLiveSources(), range);
    }

    /* ----------------------------------------------------------------------
       Lightweight Theme-Aware Vanilla SVG Charts
       ---------------------------------------------------------------------- */
    function monthLabel(ym) {
        const parts = String(ym).split('-').map(Number);
        if (parts.length !== 2 || parts.some(Number.isNaN)) return ym;
        return new Intl.DateTimeFormat('en-US', { month: 'short', year: '2-digit' }).format(
            new Date(parts[0], parts[1] - 1, 1)
        );
    }

    function renderLineChartSvg(series, valueKey, colorVar, valueFmt) {
        if (!series.length) {
            return '<div class="report-empty-chart">No data inside the selected date range.</div>';
        }
        const W = 540;
        const H = 200;
        const pad = { top: 20, right: 20, bottom: 32, left: 52 };
        const plotW = W - pad.left - pad.right;
        const plotH = H - pad.top - pad.bottom;
        const maxVal = Math.max(1, ...series.map((s) => Number(s[valueKey]) || 0));
        const niceMax = Math.ceil(maxVal * 1.15);

        const xAt = (i) => (series.length === 1 ? pad.left + plotW / 2 : pad.left + (plotW * i) / (series.length - 1));
        const yAt = (v) => pad.top + plotH - (v / niceMax) * plotH;

        const pts = series.map((s, i) => ({ x: xAt(i), y: yAt(Number(s[valueKey]) || 0), s }));
        const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

        let grid = '';
        for (let t = 0; t <= 3; t++) {
            const val = Math.round((niceMax / 3) * t);
            const y = yAt(val).toFixed(1);
            grid += `<line class="chart-grid-line" x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}"></line>`;
            grid += `<text class="chart-axis-label" x="${pad.left - 8}" y="${Number(y) + 4}" text-anchor="end">${escapeHtml(valueFmt(val))}</text>`;
        }

        const labels = pts
            .map((p) => `<text class="chart-axis-label" x="${p.x.toFixed(1)}" y="${H - 8}" text-anchor="middle">${escapeHtml(monthLabel(p.s.month))}</text>`)
            .join('');

        const dots = pts
            .map(
                (p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="var(--bg-surface)" stroke="${colorVar}" stroke-width="2.4"><title>${escapeHtml(monthLabel(p.s.month))}: ${escapeHtml(valueFmt(Number(p.s[valueKey]) || 0))}</title></circle>`
            )
            .join('');

        return `
            <svg viewBox="0 0 ${W} ${H}" class="report-svg" role="img" aria-label="Trend line chart">
                ${grid}
                <path d="${linePath}" fill="none" stroke="${colorVar}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"></path>
                ${dots}
                ${labels}
            </svg>
        `;
    }

    function renderDualRevenueBarsSvg(series) {
        if (!series.length) {
            return '<div class="report-empty-chart">No revenue activity inside the selected date range.</div>';
        }
        const W = 540;
        const H = 200;
        const pad = { top: 20, right: 16, bottom: 32, left: 56 };
        const plotW = W - pad.left - pad.right;
        const plotH = H - pad.top - pad.bottom;
        const maxVal = Math.max(100, ...series.map((s) => Math.max(s.bookingValue, s.collected)));
        const niceMax = Math.ceil((maxVal * 1.15) / 100) * 100;

        const yAt = (v) => pad.top + plotH - (v / niceMax) * plotH;
        const slot = plotW / series.length;
        const barW = Math.min(24, Math.max(10, slot * 0.28));

        let grid = '';
        for (let t = 0; t <= 3; t++) {
            const val = Math.round((niceMax / 3) * t);
            const y = yAt(val).toFixed(1);
            grid += `<line class="chart-grid-line" x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}"></line>`;
            grid += `<text class="chart-axis-label" x="${pad.left - 8}" y="${Number(y) + 4}" text-anchor="end">$${val.toLocaleString()}</text>`;
        }

        const bars = series
            .map((s, i) => {
                const cx = pad.left + slot * i + slot / 2;
                const h1 = plotH - (yAt(s.bookingValue) - pad.top);
                const h2 = plotH - (yAt(s.collected) - pad.top);
                return `
                    <rect x="${(cx - barW - 2).toFixed(1)}" y="${yAt(s.bookingValue).toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, h1).toFixed(1)}" rx="4" fill="var(--brand-primary)"><title>${escapeHtml(monthLabel(s.month))} Booking Value: ${fmtMoney(s.bookingValue)}</title></rect>
                    <rect x="${(cx + 2).toFixed(1)}" y="${yAt(s.collected).toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, h2).toFixed(1)}" rx="4" fill="var(--brand-accent)"><title>${escapeHtml(monthLabel(s.month))} Collected: ${fmtMoney(s.collected)}</title></rect>
                    <text class="chart-axis-label" x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle">${escapeHtml(monthLabel(s.month))}</text>
                `;
            })
            .join('');

        return `<svg viewBox="0 0 ${W} ${H}" class="report-svg" role="img" aria-label="Booking value vs collected revenue">${grid}${bars}</svg>`;
    }

    function renderHorizontalBars(rows, valueKey, maxFallback, labelFn, metaFn) {
        if (!rows.length) {
            return '<div class="report-empty-chart">No records inside the selected date range.</div>';
        }
        const maxVal = Math.max(maxFallback || 1, ...rows.map((r) => Number(r[valueKey]) || 0));
        return `<div class="report-hbar-list">${rows
            .map((r) => {
                const pct = maxVal > 0 ? Math.min(100, Math.round(((Number(r[valueKey]) || 0) / maxVal) * 100)) : 0;
                return `
                    <div class="report-hbar-item">
                        <div class="report-hbar-top">
                            <strong>${escapeHtml(labelFn(r))}</strong>
                            <span>${escapeHtml(metaFn(r))}</span>
                        </div>
                        <div class="capacity-bar">
                            <span class="capacity-bar-fill${r.isAccent ? ' is-high' : ''}" style="width:${pct}%"></span>
                        </div>
                    </div>
                `;
            })
            .join('')}</div>`;
    }

    /* ----------------------------------------------------------------------
       CSV Exporters (RBAC-Guarded)
       ---------------------------------------------------------------------- */
    function exportBookingsCsv() {
        const snap = getCurrentSnapshot();
        const canFinancial = window.AuthModule && window.AuthModule.hasPermission('view_financials');
        const schedMap = new Map(readLiveSources().schedules.map((s) => [s.id, s]));
        const pkgMap = new Map(readLiveSources().packages.map((p) => [p.id, p]));
        const destMap = new Map(readLiveSources().destinations.map((d) => [d.id, d]));

        const headers = [
            'Booking Reference',
            'Booking Date',
            'Customer Name',
            'Email',
            'Phone',
            'Schedule ID',
            'Package Name',
            'Destinations',
            'Departure Date',
            'Participants',
            'Booking Status'
        ];
        if (canFinancial) {
            headers.push('Payment Status', 'Unit Price (USD)', 'Total Amount (USD)', 'Amount Paid (USD)', 'Outstanding Balance (USD)');
        }

        const rows = snap.filteredBookings.map((b) => {
            const s = schedMap.get(b.scheduleId);
            const p = s ? pkgMap.get(s.packageId) : null;
            const destNames = p && Array.isArray(p.destinationIds)
                ? p.destinationIds.map((id) => (destMap.get(id) ? destMap.get(id).name : 'Removed')).join('; ')
                : '';
            const row = [
                b.id,
                b.bookingDate,
                b.customerName,
                b.email,
                b.phone,
                b.scheduleId,
                p ? p.name : 'Removed Package',
                destNames,
                s ? s.departureDate : '',
                b.participants,
                b.bookingStatus
            ];
            if (canFinancial) {
                row.push(b.paymentStatus, b.unitPrice, b.totalAmount, b.amountPaid, b.outstandingBalance);
            }
            return row;
        });

        downloadCsv(`g5-bookings-report-${state.preset}.csv`, headers, rows);
        notify('Bookings CSV Exported', `Exported ${rows.length} booking row${rows.length === 1 ? '' : 's'} for ${snap.range.label}.`);
    }

    function exportFinancialCsv() {
        if (!window.AuthModule || !window.AuthModule.hasPermission('view_financials')) {
            notify('Access Denied', 'Financial exports require Admin or Manager permissions.');
            return;
        }
        const snap = getCurrentSnapshot();
        const headers = [
            'Month',
            'Active Bookings',
            'Cancelled Bookings',
            'Total Booking Value (USD)',
            'Collected Payments (USD)',
            'Outstanding Balances (USD)',
            'Refunded Bookings Value (USD)'
        ];
        const rows = snap.monthlySeries.map((m) => [
            m.month,
            m.activeCount,
            m.cancelledCount,
            m.bookingValue,
            m.collected,
            m.outstanding,
            m.refunded
        ]);
        rows.push([
            'TOTAL',
            snap.bookingCounts.total - snap.bookingCounts.cancelled,
            snap.bookingCounts.cancelled,
            snap.financial.totalBookingValue,
            snap.financial.collectedPayments,
            snap.financial.outstandingBalances,
            snap.financial.refundedAmounts
        ]);

        downloadCsv(`g5-financial-summary-${state.preset}.csv`, headers, rows);
        notify('Financial CSV Exported', `Exported monthly summary for ${snap.range.label}.`);
    }

    /* ----------------------------------------------------------------------
       Main Render
       ---------------------------------------------------------------------- */
    function render() {
        if (!dom.root) return;
        const canViewFinancials = Boolean(window.AuthModule && window.AuthModule.hasPermission('view_financials'));
        const snap = getCurrentSnapshot();

        const statusDistributionRows = [
            { label: 'Confirmed', count: snap.bookingCounts.confirmed, isAccent: false },
            { label: 'Pending', count: snap.bookingCounts.pending, isAccent: true },
            { label: 'Completed', count: snap.bookingCounts.completed, isAccent: false },
            { label: 'Cancelled', count: snap.bookingCounts.cancelled, isAccent: true }
        ];

        const financialSectionHtml = canViewFinancials
            ? `
                <section class="report-section" aria-label="Financial Reports">
                    <div class="report-section-head">
                        <div>
                            <span class="eyebrow">Revenue &amp; Collections</span>
                            <h2>Financial Summary</h2>
                        </div>
                        <span class="demo-tag">Cancelled bookings excluded from active revenue</span>
                    </div>

                    <div class="stats-grid">
                        <article class="stat-card">
                            <div class="stat-top"><span class="stat-label">Total Booking Value</span><span class="stat-icon">${iconSvg('wallet')}</span></div>
                            <div class="stat-value">${fmtMoney(snap.financial.totalBookingValue)}</div>
                            <div class="stat-footer"><span class="stat-comparison">Non-cancelled bookings value</span></div>
                        </article>
                        <article class="stat-card accent-gold">
                            <div class="stat-top"><span class="stat-label">Collected Payments</span><span class="stat-icon">${iconSvg('checkCircle')}</span></div>
                            <div class="stat-value">${fmtMoney(snap.financial.collectedPayments)}</div>
                            <div class="stat-footer"><span class="stat-comparison">Actual cash recorded (demo)</span></div>
                        </article>
                        <article class="stat-card">
                            <div class="stat-top"><span class="stat-label">Outstanding Balances</span><span class="stat-icon">${iconSvg('creditCard')}</span></div>
                            <div class="stat-value">${fmtMoney(snap.financial.outstandingBalances)}</div>
                            <div class="stat-footer"><span class="stat-comparison">Value awaiting payment</span></div>
                        </article>
                        <article class="stat-card accent-gold">
                            <div class="stat-top"><span class="stat-label">Refunded Value</span><span class="stat-icon">${iconSvg('ban')}</span></div>
                            <div class="stat-value">${fmtMoney(snap.financial.refundedAmounts)}</div>
                            <div class="stat-footer"><span class="stat-comparison">Refunded booking records</span></div>
                        </article>
                    </div>

                    <article class="card report-chart-card">
                        <div class="card-header">
                            <div>
                                <span class="eyebrow">Cashflow Distinction</span>
                                <h3 class="card-title">Booking Value vs. Collected Payments</h3>
                            </div>
                            <div class="chart-legend report-legend-inline">
                                <span class="legend-item"><span class="legend-swatch swatch-primary"></span>Booking Value</span>
                                <span class="legend-item"><span class="legend-swatch swatch-accent"></span>Collected</span>
                            </div>
                        </div>
                        ${renderDualRevenueBarsSvg(snap.monthlySeries)}
                    </article>
                </section>
            `
            : '';

        dom.root.innerHTML = `
            <header class="page-header-card">
                <div class="page-header-copy">
                    <nav class="inline-breadcrumb" aria-label="Reports Breadcrumb">
                        <button type="button" class="crumb-link" data-rep-home>Dashboard</button>
                        <span class="breadcrumb-sep" aria-hidden="true">/</span>
                        <span class="breadcrumb-current" aria-current="page">Reports &amp; Analytics</span>
                    </nav>
                    <div class="page-title-row">
                        <h1 class="welcome-title page-title">Reports &amp; Analytics</h1>
                        <span class="count-pill">${escapeHtml(snap.range.label)}</span>
                    </div>
                    <p class="welcome-subtitle">
                        Live operational and financial reporting computed strictly from existing booking, schedule, package, destination, and guide records.
                    </p>
                </div>

                <div class="page-header-actions report-actions-print-hide">
                    <button type="button" class="btn btn-secondary btn-sm" id="repExportBookingsBtn">
                        ${iconSvg('download')}
                        <span>Bookings CSV</span>
                    </button>
                    ${canViewFinancials ? `
                    <button type="button" class="btn btn-secondary btn-sm" id="repExportFinancialBtn">
                        ${iconSvg('download')}
                        <span>Financial CSV</span>
                    </button>` : ''}
                    <button type="button" class="btn btn-primary btn-sm" id="repPrintBtn">
                        ${iconSvg('printer')}
                        <span>Print Report</span>
                    </button>
                </div>
            </header>

            <!-- Date Range Filter Bar -->
            <section class="card report-filter-card report-actions-print-hide" aria-label="Report Date Filters">
                <div class="filter-pills" role="group" aria-label="Quick date presets">
                    ${[
                        ['all', 'All Time'],
                        ['today', 'Today'],
                        ['week', 'This Week'],
                        ['month', 'This Month'],
                        ['year', 'This Year'],
                        ['custom', 'Custom']
                    ]
                        .map(
                            ([val, label]) =>
                                `<button type="button" class="filter-pill${state.preset === val ? ' active' : ''}" data-rep-preset="${val}" aria-pressed="${state.preset === val}">${label}</button>`
                        )
                        .join('')}
                </div>
                <div class="report-custom-dates" ${state.preset === 'custom' ? '' : 'hidden'}>
                    <input type="date" id="repFromDate" class="filter-select" value="${escapeHtml(state.customFrom)}" aria-label="Start date">
                    <span>to</span>
                    <input type="date" id="repToDate" class="filter-select" value="${escapeHtml(state.customTo)}" aria-label="End date">
                </div>
            </section>

            <!-- Booking Analytics -->
            <section class="report-section" aria-label="Booking Analytics">
                <div class="report-section-head">
                    <div>
                        <span class="eyebrow">Reservation Volume</span>
                        <h2>Booking Analytics</h2>
                    </div>
                </div>

                <div class="stats-grid report-stats-5">
                    <article class="stat-card"><div class="stat-top"><span class="stat-label">Total Bookings</span><span class="stat-icon">${iconSvg('bookings')}</span></div><div class="stat-value">${snap.bookingCounts.total}</div></article>
                    <article class="stat-card accent-gold"><div class="stat-top"><span class="stat-label">Confirmed</span><span class="stat-icon">${iconSvg('checkCircle')}</span></div><div class="stat-value">${snap.bookingCounts.confirmed}</div></article>
                    <article class="stat-card"><div class="stat-top"><span class="stat-label">Pending</span><span class="stat-icon">${iconSvg('clock')}</span></div><div class="stat-value">${snap.bookingCounts.pending}</div></article>
                    <article class="stat-card accent-gold"><div class="stat-top"><span class="stat-label">Completed</span><span class="stat-icon">${iconSvg('award')}</span></div><div class="stat-value">${snap.bookingCounts.completed}</div></article>
                    <article class="stat-card"><div class="stat-top"><span class="stat-label">Cancelled</span><span class="stat-icon">${iconSvg('ban')}</span></div><div class="stat-value">${snap.bookingCounts.cancelled}</div></article>
                </div>

                <div class="report-two-col">
                    <article class="card report-chart-card">
                        <div class="card-header"><h3 class="card-title">Booking Trends Over Time</h3></div>
                        ${renderLineChartSvg(snap.monthlySeries, 'activeCount', 'var(--brand-primary)', (v) => String(v))}
                    </article>

                    <article class="card report-chart-card">
                        <div class="card-header"><h3 class="card-title">Status Distribution</h3></div>
                        ${renderHorizontalBars(
                            statusDistributionRows,
                            'count',
                            Math.max(1, snap.bookingCounts.total),
                            (r) => r.label,
                            (r) => `${r.count} (${snap.bookingCounts.total ? Math.round((r.count / snap.bookingCounts.total) * 100) : 0}%)`
                        )}
                    </article>
                </div>
            </section>

            ${financialSectionHtml}

            <!-- Tour Performance -->
            <section class="report-section" aria-label="Tour Performance">
                <div class="report-section-head">
                    <div>
                        <span class="eyebrow">Catalog &amp; Utilization</span>
                        <h2>Tour &amp; Schedule Performance</h2>
                    </div>
                    <span class="count-pill">Avg Occupancy: ${snap.avgOccupancy}%</span>
                </div>

                <div class="stats-grid">
                    <article class="stat-card"><div class="stat-top"><span class="stat-label">Scheduled Tours</span><span class="stat-icon">${iconSvg('schedules')}</span></div><div class="stat-value">${snap.scheduleStats.total}</div><div class="stat-footer"><span class="stat-comparison">${snap.scheduleStats.ongoing} ongoing right now</span></div></article>
                    <article class="stat-card accent-gold"><div class="stat-top"><span class="stat-label">Upcoming Tours</span><span class="stat-icon">${iconSvg('compass')}</span></div><div class="stat-value">${snap.scheduleStats.upcoming}</div><div class="stat-footer"><span class="stat-comparison">Future departures</span></div></article>
                    <article class="stat-card"><div class="stat-top"><span class="stat-label">Completed Tours</span><span class="stat-icon">${iconSvg('checkCircle')}</span></div><div class="stat-value">${snap.scheduleStats.completed}</div><div class="stat-footer"><span class="stat-comparison">Finished departures</span></div></article>
                    <article class="stat-card accent-gold"><div class="stat-top"><span class="stat-label">Cancelled Tours</span><span class="stat-icon">${iconSvg('ban')}</span></div><div class="stat-value">${snap.scheduleStats.cancelled}</div><div class="stat-footer"><span class="stat-comparison">Excluded from avg occupancy</span></div></article>
                </div>

                <div class="report-two-col">
                    <article class="card report-chart-card">
                        <div class="card-header"><h3 class="card-title">Most Popular Tour Packages</h3></div>
                        ${renderHorizontalBars(
                            snap.popularPackages,
                            'participants',
                            1,
                            (r) => r.name,
                            (r) => `${r.participants} guests · ${r.bookings} booking${r.bookings === 1 ? '' : 's'}`
                        )}
                    </article>

                    <article class="card report-chart-card">
                        <div class="card-header"><h3 class="card-title">Most Popular Destinations</h3></div>
                        ${renderHorizontalBars(
                            snap.popularDestinations,
                            'participants',
                            1,
                            (r) => r.name,
                            (r) => `${r.participants} guests · ${r.bookings} booking${r.bookings === 1 ? '' : 's'}`
                        )}
                    </article>
                </div>

                <article class="card report-chart-card">
                    <div class="card-header"><h3 class="card-title">Schedule Occupancy Rates</h3></div>
                    ${renderHorizontalBars(
                        snap.occupancyRows,
                        'rate',
                        100,
                        (r) => `${r.id} — ${r.packageName}`,
                        (r) => `${r.booked}/${r.capacity} (${r.rate}%) · ${r.status}`
                    )}
                </article>
            </section>

            <!-- Guide Performance (Non-Financial) -->
            <section class="report-section" aria-label="Guide Performance">
                <div class="report-section-head">
                    <div>
                        <span class="eyebrow">Field Operations</span>
                        <h2>Guide Performance</h2>
                    </div>
                    <span class="count-pill">${snap.activeGuidesCount} active guides</span>
                </div>

                <div class="card">
                    <div class="table-wrap">
                        <table class="data-table">
                            <thead>
                                <tr>
                                    <th scope="col">Tour Guide</th>
                                    <th scope="col">Profile Status</th>
                                    <th scope="col">Availability</th>
                                    <th scope="col" class="col-center">Assigned</th>
                                    <th scope="col" class="col-center">Upcoming</th>
                                    <th scope="col" class="col-center">Completed</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${snap.guideRows.length
                                    ? snap.guideRows
                                        .map(
                                            (g) => `
                                                <tr>
                                                    <td><strong>${escapeHtml(g.fullName)}</strong></td>
                                                    <td><span class="status-badge ${g.status === 'Active' ? 'status-confirmed' : 'status-inactive'}">${escapeHtml(g.status)}</span></td>
                                                    <td><span class="status-badge ${g.availability === 'Available' ? 'avail-available' : (g.availability === 'On Tour' ? 'avail-on-tour' : 'avail-unavailable')}">${escapeHtml(g.availability)}</span></td>
                                                    <td class="col-center"><span class="participant-chip">${g.assigned}</span></td>
                                                    <td class="col-center">${g.upcoming}</td>
                                                    <td class="col-center">${g.completed}</td>
                                                </tr>
                                            `
                                        )
                                        .join('')
                                    : '<tr><td colspan="6" class="table-empty">No guide records found.</td></tr>'}
                            </tbody>
                        </table>
                    </div>
                </div>
            </section>
        `;

        bindEvents();
    }

    function bindEvents() {
        const homeBtn = dom.root.querySelector('[data-rep-home]');
        if (homeBtn) {
            homeBtn.addEventListener('click', () => {
                if (typeof state.navigateToDashboard === 'function') state.navigateToDashboard();
            });
        }

        dom.root.querySelectorAll('[data-rep-preset]').forEach((btn) => {
            btn.addEventListener('click', () => {
                state.preset = btn.getAttribute('data-rep-preset');
                render();
            });
        });

        const fromInput = document.getElementById('repFromDate');
        const toInput = document.getElementById('repToDate');
        if (fromInput) {
            fromInput.addEventListener('change', (e) => {
                state.customFrom = e.target.value;
                render();
            });
        }
        if (toInput) {
            toInput.addEventListener('change', (e) => {
                state.customTo = e.target.value;
                render();
            });
        }

        const expBk = document.getElementById('repExportBookingsBtn');
        const expFin = document.getElementById('repExportFinancialBtn');
        const printBtn = document.getElementById('repPrintBtn');
        if (expBk) expBk.addEventListener('click', exportBookingsCsv);
        if (expFin) expFin.addEventListener('click', exportFinancialCsv);
        if (printBtn) printBtn.addEventListener('click', () => window.print());
    }

    function refresh() {
        if (dom.root && !dom.root.hidden) render();
    }

    window.ReportsModule = {
        init(options) {
            if (options) {
                state.showToast = options.showToast || null;
                state.navigateToDashboard = options.navigateToDashboard || null;
            }
        },
        render,
        refresh,
        computeReportSnapshot,
        resolveDateRange,
        csvEscape
    };
})();
