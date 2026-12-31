/**
 * Executive Monitoring (Admin) — Polished 9-View Dashboard & Analytics Renderer
 * Dark-mode aware Chart.js charts, unique Smart Insights, paginated SPK & Outstanding,
 * full Sales Ranking & Team Comparison, Product & Stock matrix, Leasing Donut/Bar,
 * Market Polreg & Competitor charts, and interactive Detail Drawer with WhatsApp preview.
 */
(function (global) {
  'use strict';

  const App = (global.App = global.App || {});
  const { DEMO_MODE, STANDARD_CAR_TYPES } = App.Config;
  const {
    $,
    node,
    icon,
    refreshIcons,
    text,
    textValue,
    upper,
    nameKey,
    readValue,
    fmt,
    pct,
    ratio,
    clampPercent,
    copyWithTick
  } = App.Utils;
  const {
    prettyMonth,
    resolvePeriodSpec,
    rowYear,
    rowMonth,
    salesOf,
    customerOf,
    statusOf,
    typeOf,
    leasingOf,
    rowArea,
    rowTeam,
    calculateDashboard,
    sortPeople
  } = App.AdminAnalytics;

  const SPK_PAGE_SIZE = 15;

  function createDashboardUI(state, deps = {}) {
    const { switchView, getViewMeta } = deps;
    const charts = {
      cum: null,
      product: null,
      team: null,
      leasingDonut: null,
      leasingBar: null,
      marketShare: null,
      competitor: null
    };

    function destroyChart(key) {
      if (charts[key]) {
        charts[key].destroy();
        charts[key] = null;
      }
    }

    let resizeTimer = null;
    global.addEventListener('resize', () => {
      if (resizeTimer) global.clearTimeout(resizeTimer);
      resizeTimer = global.setTimeout(() => {
        Object.values(charts).forEach(ch => {
          if (ch && typeof ch.resize === 'function') {
            try { ch.resize(); } catch (_) {}
          }
        });
      }, 140);
    });

    function chartTheme() {
      const dark = document.body.classList.contains('dark-mode');
      return {
        tick: dark ? '#94A3B8' : '#64748B',
        grid: dark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.06)',
        navy: dark ? '#93C5FD' : '#0F172A',
        text: dark ? '#F8FAFC' : '#0F172A'
      };
    }

    function currentFilter(ignoreScope = false) {
      const meta = typeof getViewMeta === 'function' ? getViewMeta(state.tab) : { showAreaAndAdv: true };
      const applyAreaAdv = ignoreScope || meta.showAreaAndAdv;
      return {
        month: $('filterMonth').value,
        year: $('filterYear').value,
        area: applyAreaAdv ? $('filterArea').value : 'ALL',
        advanced: applyAreaAdv
          ? {
            team: $('filterTeam') ? $('filterTeam').value : 'ALL',
            status: $('filterStatusAdv') ? $('filterStatusAdv').value : 'ALL',
            tipe: $('filterTypeAdv') ? $('filterTypeAdv').value : 'ALL',
            leasing: $('filterLeasingAdv') ? $('filterLeasingAdv').value : 'ALL'
          }
          : null
      };
    }

    function setKpiDisplay(id, value, isUnset = false) {
      const el = $(id);
      if (!el) return;
      el.textContent = value;
      el.classList.toggle('is-unset', Boolean(isUnset));
    }

    function showEmpty(tbody, colspan, message) {
      if (!tbody) return;
      const row = node('tr');
      const cell = node('td', 'empty-cell', message);
      cell.colSpan = colspan;
      row.append(cell);
      tbody.replaceChildren(row);
    }

    function tableText(value, className = '') {
      return node('td', className, textValue(value) || '—');
    }

    function statusBadge(status) {
      const style = { PENDING: 'badge-amber', VALID: 'badge-blue', APPROVE: 'badge-green', DO: 'badge-green', CANCEL: 'badge-slate' };
      return node('span', 'badge ' + (style[status] || 'badge-slate'), status || '—');
    }

    function setDeltaPill(id, delta, suffix, prevLabel, invertGood = false) {
      const el = $(id);
      if (!el) return;
      if (delta === null || !Number.isFinite(delta)) {
        el.hidden = true;
        return;
      }
      const rounded = Math.round(delta * 10) / 10;
      const arrow = rounded > 0 ? '▲ +' : rounded < 0 ? '▼ ' : '';
      const isGood = invertGood ? rounded < 0 : rounded > 0;
      const isBad = invertGood ? rounded > 0 : rounded < 0;
      el.className = 'delta-pill ' + (isGood ? 'is-up' : isBad ? 'is-down' : 'is-flat');
      el.textContent = arrow + rounded.toLocaleString('id-ID') + suffix + (prevLabel ? ' vs ' + prevLabel : '');
      el.hidden = false;
    }

    function agingBadge(days, threshold) {
      if (days === null || days === undefined) return node('span', 'aging-pill', '—');
      const cls = days > threshold ? 'is-critical' : days >= Math.floor(threshold / 2) ? 'is-warning' : '';
      return node('span', 'aging-pill ' + cls, fmt(days) + ' hari');
    }

    /* ======================================================================
       VIEW 1: DASHBOARD UTAMA
       ====================================================================== */

    function setKpis(data) {
      const { totals: t, pricing: p, comparison: cmp } = data;

      text('kpiSpk', fmt(t.spk));
      if (t.targetSpk !== null) {
        text('kpiTargetSpk', fmt(t.targetSpk));
        text('kpiSpkAch', pct(t.spkAch));
        $('spkTrack').style.width = clampPercent(t.spkAch) + '%';
        text('kpiSpkSub', t.targetSpkStatus === 'partial'
          ? 'Target terisi sebagian (' + t.targetSpkConfigured + '/' + t.targetSalesTotal + ' sales)'
          : 'VALID + APPROVE + DO (non-Pending)');
      } else {
        text('kpiTargetSpk', 'Belum ditetapkan');
        text('kpiSpkAch', '—');
        $('spkTrack').style.width = '0%';
        text('kpiSpkSub', 'Target SPK belum ditetapkan pada Input Log Bulanan');
      }
      setDeltaPill('kpiSpkDelta', cmp.spkDeltaPct, '%', cmp.prevLabel, false);

      text('kpiDo', fmt(t.do));
      if (t.targetDo !== null) {
        text('kpiTargetDo', fmt(t.targetDo));
        text('kpiDoAch', pct(t.doAch));
        $('doTrack').style.width = clampPercent(t.doAch) + '%';
        text('kpiDoSub', t.targetDoStatus === 'partial'
          ? 'Target DO terisi sebagian (' + t.targetDoConfigured + '/' + t.targetSalesTotal + ' sales)'
          : 'Realisasi terhadap target DO bulanan');
      } else {
        text('kpiTargetDo', 'Belum ditetapkan');
        text('kpiDoAch', '—');
        $('doTrack').style.width = '0%';
        text('kpiDoSub', 'Target DO belum ditetapkan pada Input Log Bulanan');
      }
      setDeltaPill('kpiDoDelta', cmp.doDeltaPct, '%', cmp.prevLabel, false);

      text('kpiPending', fmt(t.os));
      text('kpiValidCount', fmt(t.osValid));
      text('kpiApproveCount', fmt(t.osApprove || 0));
      text('kpiPendingCount', fmt(t.osPending));
      text('kpiCarryOverNote', t.osCarryOver > 0 ? ' · ' + fmt(t.osCarryOver) + ' bawaan' : '');
      setDeltaPill('kpiOsDelta', cmp.osDeltaPct, '%', cmp.prevLabel, true);

      text('kpiMscp', pct(p.mscp));
      text('kpiMscpDetail', fmt(p.acc) + ' dari ' + fmt(p.credit) + ' DO kredit');
      const badge = $('kpiMscpBadge');
      const targetPct = p.targetPct;
      if (!targetPct) {
        badge.className = 'badge badge-slate';
        badge.textContent = 'Target belum ditetapkan';
      } else {
        badge.className = 'badge ' + (p.mscp === null ? 'badge-slate' : p.mscp >= targetPct ? 'badge-green' : p.mscp < targetPct - 20 ? 'badge-red' : 'badge-amber');
        badge.textContent = p.mscp === null ? 'Belum ada kredit' : p.mscp >= targetPct ? 'Target ' + targetPct + '% tercapai' : 'Target ' + targetPct + '%';
      }
      setDeltaPill('kpiMscpDelta', cmp.mscpDeltaPp, ' pp', cmp.prevLabel, false);

      // Secondary KPI Strip
      text('kpiConversion', pct(t.conversion));
      text('kpiGapDo', t.gapDo !== null ? fmt(t.gapDo) + ' unit' : 'Belum ditetapkan');
      text('kpiCancel', fmt(t.cancel));
      if (t.hariKerja !== null) {
        const hkLabel = t.elapsedWorkDays && t.elapsedWorkDays < t.hariKerja
          ? fmt(t.elapsedWorkDays) + '/' + fmt(t.hariKerja) + ' hr'
          : fmt(t.hariKerja) + ' hr';
        const prod = t.productivityPerDay !== null ? ' · ' + t.productivityPerDay.toFixed(1) + ' DO/hr' : '';
        text('kpiHariKerja', hkLabel + prod);
      } else {
        text('kpiHariKerja', 'Belum ditetapkan');
      }

      ['kpiSpkButton', 'kpiDoButton', 'kpiOsButton', 'kpiMscpButton'].forEach(id => {
        if ($(id)) $(id).disabled = false;
      });
    }

    function renderInsightBanner(data) {
      const summary = $('insightSummary');
      if (summary) {
        summary.textContent = (data.insights && data.insights.length)
          ? data.insights.slice(0, 3).join(' · ')
          : 'Seluruh indikator utama berada pada jalur normal.';
      }

      // Executive Action Recommendations
      const recHost = $('execRecommendations');
      if (recHost) {
        const recs = Array.isArray(data.recommendations) ? data.recommendations.slice(0, 3) : [];
        recHost.hidden = recs.length === 0;
        if (recs.length) {
          recHost.replaceChildren(...recs.map(rec => {
            const card = node('article', 'exec-rec-card');
            card.dataset.priority = rec.priority || 'info';
            const copy = node('div', 'exec-rec-copy');
            copy.append(node('strong', 'exec-rec-title', rec.title), node('p', 'exec-rec-detail', rec.detail));
            const btn = node('button', 'btn btn-secondary exec-rec-btn', rec.actionLabel || 'Tindak lanjuti');
            btn.type = 'button';
            btn.addEventListener('click', () => {
              if (rec.drillKey === 'ready_do') {
                openTransactionList('Siap DO (Approve + Ready)', data.radar.items.filter(i => i.readyToDo).map(i => i.row), null, btn);
              } else if (rec.drillKey === 'aged') {
                openTransactionList('Outstanding Aging > ' + data.radar.agingThreshold + ' hari', data.radar.items.filter(i => i.isAged).map(i => i.row), null, btn);
              } else if (rec.gotoView && typeof switchView === 'function') {
                switchView(rec.gotoView);
              }
            });
            card.append(copy, btn);
            return card;
          }));
        }
      }
    }

    function renderAreaPerformance(data) {
      const grid = $('areaPerformanceGrid');
      if (!grid) return;
      const areas = Array.isArray(data.areas) ? data.areas : [];
      if (!areas.length) {
        grid.replaceChildren(node('div', 'empty-chart', 'Belum ada data area.'));
        return;
      }
      const activeArea = upper($('filterArea') ? $('filterArea').value : 'ALL');
      grid.replaceChildren(...areas.map(a => {
        const card = node('button', 'area-perf-card' + (activeArea === upper(a.area) ? ' is-selected' : ''));
        card.type = 'button';
        const head = node('div', 'area-perf-head');
        head.append(
          node('span', 'area-perf-name', a.area),
          node('span', 'badge ' + (a.ach !== null && a.ach >= 100 ? 'badge-green' : a.do > 0 ? 'badge-blue' : 'badge-slate'),
            a.ach !== null ? pct(a.ach) : fmt(a.salesCount) + ' sales')
        );
        const metrics = node('div', 'area-perf-metrics');
        metrics.append(
          node('div', '', fmt(a.spk) + ' SPK'),
          node('div', 'area-perf-do', fmt(a.do) + ' DO'),
          node('div', '', fmt(a.os) + ' O/S')
        );
        const sub = node('div', 'area-perf-sub',
          'Konversi ' + pct(a.conversion) + (a.mscp !== null ? ' · MSCP ' + pct(a.mscp) : ''));
        card.append(head, metrics, sub);
        card.addEventListener('click', () => {
          const sel = $('filterArea');
          if (!sel) return;
          sel.value = activeArea === upper(a.area) ? 'ALL' : a.area;
          sel.dispatchEvent(new Event('change'));
        });
        return card;
      }));
    }

    function renderCumulativeChart(data) {
      const canvas = $('cumulativeChart');
      const legend = $('cumLegend');
      const note = $('cumChartNote');
      const strip = $('periodComparisonStrip');
      if (!canvas) return;

      destroyChart('cum');
      const cum = data.cumulative;
      const th = chartTheme();
      const datasets = [];
      const legendItems = [];

      if (cum.targetDo) {
        datasets.push({
          label: 'Target DO (' + fmt(data.totals.targetDo) + ' unit)',
          data: cum.targetDo,
          borderColor: th.navy,
          borderDash: [6, 5],
          borderWidth: 2,
          pointRadius: 0,
          tension: 0.1
        });
        legendItems.push({ color: th.navy, text: 'Target DO (' + fmt(data.totals.targetDo) + ')' });
      }

      if (cum.hasValidDoDates && cum.do) {
        datasets.push({
          label: 'Realisasi DO (' + fmt(data.totals.do) + ' unit)',
          data: cum.do,
          borderColor: '#B91C1C',
          backgroundColor: 'rgba(185, 28, 28, 0.08)',
          fill: true,
          borderWidth: 2.5,
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0.2
        });
        legendItems.push({ color: '#B91C1C', text: 'Realisasi DO (' + fmt(data.totals.do) + ')' });
      } else if (cum.hasValidSpkDates) {
        datasets.push({
          label: 'SPK Resmi (' + fmt(data.totals.spk) + ' unit)',
          data: cum.spk,
          borderColor: '#B91C1C',
          backgroundColor: 'rgba(185, 28, 28, 0.08)',
          fill: true,
          borderWidth: 2.5,
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0.2
        });
        legendItems.push({ color: '#B91C1C', text: 'SPK Resmi Kumulatif (' + fmt(data.totals.spk) + ')' });
      }

      if (legend) {
        legend.replaceChildren(...legendItems.map(item => {
          const span = node('span', 'legend-item');
          const dot = node('span', 'legend-dot');
          dot.style.background = item.color;
          span.append(dot, document.createTextNode(item.text));
          return span;
        }));
      }

      if (typeof global.Chart === 'function' && datasets.length > 0) {
        charts.cum = new global.Chart(canvas, {
          type: 'line',
          data: { labels: cum.days, datasets },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: { legend: { display: false } },
            scales: {
              x: {
                title: { display: true, text: cum.mode === 'daily' ? ('Tanggal (' + data.periodSpec.label + ')') : ('Periode (' + data.periodSpec.label + ')'), color: th.tick, font: { size: 11 } },
                ticks: { color: th.tick, font: { size: 10 }, maxTicksLimit: 12 },
                grid: { display: false }
              },
              y: {
                beginAtZero: true,
                ticks: { precision: 0, color: th.tick, font: { size: 10 } },
                grid: { color: th.grid }
              }
            }
          }
        });
      }

      if (note) {
        const notes = [];
        if (cum.doDateNote) notes.push(cum.doDateNote);
        if (!cum.targetDo) notes.push('Garis Target DO tampil setelah target diisi pada Input Log Bulanan.');
        note.textContent = notes.join(' ');
      }

      if (strip && data.comparison) {
        if (!data.comparison.periods.length) {
          strip.hidden = true;
          strip.replaceChildren();
        } else {
          strip.hidden = false;
          const tags = ['N-2', 'N-1', 'N (Aktif)'];
          strip.replaceChildren(...data.comparison.periods.map((p, idx) => {
            const cell = node('div', 'comp-cell' + (idx === 2 ? ' is-current' : ''));
            cell.append(
              node('div', 'comp-period', tags[idx] + ' · ' + p.label),
              node('div', 'comp-values', p.hasData
                ? fmt(p.spk) + ' SPK · ' + fmt(p.do) + ' DO' + (p.mscp !== null ? ' · ' + pct(p.mscp) : '')
                : 'Data belum tersedia')
            );
            return cell;
          }));
        }
      }
    }

    function renderPriorities(data) {
      const container = $('priorityList');
      const note = $('priorityNote');
      if (!container) return;
      const r = data.radar;

      const items = [
        {
          title: 'Siap DO (Approve + Ready)',
          count: r.readyToDo,
          tone: 'red',
          onClick: btn => openTransactionList('Siap DO (Approve + Ready)', r.items.filter(i => i.readyToDo).map(i => i.row), null, btn)
        },
        {
          title: 'Aging > ' + r.agingThreshold + ' hari',
          count: r.aged,
          tone: 'amber',
          onClick: btn => openTransactionList('Outstanding Aging > ' + r.agingThreshold + ' hari', r.items.filter(i => i.isAged).map(i => i.row), null, btn)
        },
        {
          title: 'Kendala leasing',
          count: r.leasing,
          tone: 'yellow',
          onClick: btn => openTransactionList('Outstanding Kendala Leasing', r.items.filter(i => !i.readyToDo && i.leasing).map(i => i.row), null, btn)
        },
        {
          title: 'Kendala stok / inden',
          count: r.stock,
          tone: 'slate',
          onClick: btn => openTransactionList('Outstanding Kendala Stok / Inden', r.items.filter(i => !i.readyToDo && i.stock).map(i => i.row), null, btn)
        }
      ];

      container.replaceChildren(...items.map(item => {
        const btn = node('button', 'priority-row');
        btn.type = 'button';
        btn.dataset.tone = item.tone;
        const right = node('span', 'priority-row-right');
        right.append(node('span', 'priority-count', fmt(item.count)), icon('chevron-right'));
        btn.append(node('span', 'priority-row-title', item.title), right);
        btn.addEventListener('click', () => item.onClick(btn));
        return btn;
      }));

      if (note) {
        const parts = [];
        if (r.uniquePriorityCount > 0) parts.push(fmt(r.uniquePriorityCount) + ' transaksi unik masuk daftar prioritas.');
        if (r.historicalSnapshotNote) parts.push(r.historicalSnapshotNote);
        note.textContent = parts.join(' ');
      }
      refreshIcons();
    }

    function renderTeamPerformance(data) {
      const container = $('teamPerformanceList');
      if (!container) return;
      if (!data.teams.length) {
        container.replaceChildren(node('div', 'empty-chart', 'Belum ada data performa tim SPV pada filter aktif.'));
        return;
      }

      container.replaceChildren(...data.teams.map(t => {
        const row = node('div', 'team-row');
        const head = node('div', 'team-row-head');
        const targetLabel = t.targetDoDisplay !== null
          ? fmt(t.do) + ' / ' + fmt(t.targetDoDisplay) + ' DO' + (t.targetStatus === 'partial' ? ' (sebagian)' : '')
          : fmt(t.do) + ' DO · Target belum ditetapkan';
        head.append(node('span', 'team-name', t.team), node('span', 'team-meta', targetLabel));

        const barRow = node('div', 'team-bar-row');
        const track = node('div', 'team-track');
        const fill = node('span');
        fill.style.width = (t.ach !== null ? clampPercent(t.ach) : 0) + '%';
        track.append(fill);
        barRow.append(track, node('span', 'team-pct', t.ach !== null ? pct(t.ach) : '—'));

        row.append(head, barRow);
        return row;
      }));
    }

    function setRadarFilter(filter, expand = false) {
      state.radarFilter = filter;
      state.radarExpanded = expand;
      if (state.lastData) renderRadar(state.lastData);
    }

    function renderRadar(data) {
      const r = data.radar;
      [['radarAll', 'all'], ['radarReady', 'ready_do'], ['radarLeasingFilter', 'leasing'], ['radarStockFilter', 'stock']].forEach(([id, key]) => {
        if ($(id)) {
          $(id).setAttribute('aria-pressed', String(state.radarFilter === key));
          $(id).disabled = false;
        }
      });

      const filtered = r.items.filter(item => {
        if (state.radarFilter === 'all') return true;
        if (state.radarFilter === 'ready_do') return item.readyToDo;
        if (state.radarFilter === 'leasing') return !item.readyToDo && item.leasing;
        if (state.radarFilter === 'stock') return !item.readyToDo && item.stock;
        return true;
      });

      const body = $('radarTableBody');
      if (!filtered.length) {
        showEmpty(body, 5, 'Tidak ada transaksi outstanding pada kategori ini.');
        text('radarCount', '0 transaksi');
        if ($('radarToggle')) $('radarToggle').hidden = true;
        return;
      }

      const items = state.radarExpanded ? filtered : filtered.slice(0, 5);
      const frag = document.createDocumentFragment();
      items.forEach(item => {
        const row = item.row;
        const tr = node('tr');
        const custTd = node('td');
        const btn = node('button', 'customer-link', customerOf(row) || '—');
        btn.type = 'button';
        btn.addEventListener('click', () => openTransactionDetail(row, btn));
        custTd.append(btn);
        if (item.isCarryOver) {
          custTd.append(node('div', 'cell-secondary', 'Bawaan ' + prettyMonth(rowMonth(row)) + ' ' + rowYear(row)));
        }

        const issueTd = node('td');
        issueTd.append(node('span', 'badge ' + item.badgeClass, item.label));

        const agingTd = node('td', 'num');
        agingTd.append(agingBadge(item.agingDays, r.agingThreshold));

        tr.append(custTd, tableText(salesOf(row)), tableText(typeOf(row), 'col-nowrap'), issueTd, agingTd);
        frag.append(tr);
      });
      body.replaceChildren(frag);

      text('radarCount', fmt(items.length) + ' dari ' + fmt(filtered.length) + ' O/S');
      const toggle = $('radarToggle');
      if (toggle) {
        toggle.hidden = filtered.length <= 5;
        toggle.textContent = state.radarExpanded ? 'Ringkas daftar' : 'Lihat semua ' + fmt(filtered.length) + ' O/S';
      }
    }

    function renderTopSales(data) {
      const body = $('topSalesBody');
      if (!body) return;
      const top = rankSalesList(data.people).slice(0, 5);
      if (!top.length) {
        showEmpty(body, 5, 'Belum ada data sales.');
        return;
      }
      const frag = document.createDocumentFragment();
      top.forEach(item => {
        const tr = node('tr');
        const tdName = node('td');
        const btn = node('button', 'customer-link', item.nama);
        btn.type = 'button';
        btn.addEventListener('click', () => openSalesDrawer(item, data, btn));
        tdName.append(btn, node('div', 'cell-secondary', item.team || '—'));
        tr.append(
          tdName,
          tableText(fmt(item.spk), 'num'),
          tableText(fmt(item.do), 'num'),
          tableText(item.targetDoDisplay !== null ? fmt(item.targetDoDisplay) : 'Belum ditetapkan', 'num'),
          tableText(item.ach !== null ? pct(item.ach) : '—', 'num')
        );
        frag.append(tr);
      });
      body.replaceChildren(frag);
    }

    /* ======================================================================
       VIEW 2: SPK & OUTSTANDING (SUMMARY + FILTERS + PAGINATION)
       ====================================================================== */

    function renderSpkOsTable(data) {
      const body = $('spkOsTableBody');
      if (!body) return;

      text('spkSumTotal', fmt(data.rows.length));
      text('spkSumValid', fmt(data.totals.valid));
      text('spkSumApprove', fmt(data.totals.approve || 0));
      text('spkSumPending', fmt(data.totals.pending));
      text('spkSumDo', fmt(data.totals.do));
      text('spkSumCancel', fmt(data.totals.cancel) + ' / ' + fmt(data.totals.osCarryOver));

      // Distribusi Status Transaksi
      const distBar = $('spkStatusDistBar');
      const distLegend = $('spkStatusDistLegend');
      if (distBar && distLegend && Array.isArray(data.statusDistribution)) {
        const colors = { DO: '#15803D', APPROVE: '#0D9488', VALID: '#2563EB', PENDING: '#D97706', CANCEL: '#94A3B8' };
        const totalTx = Math.max(1, data.rows.length);
        distBar.replaceChildren();
        distLegend.replaceChildren();
        data.statusDistribution.forEach(s => {
          if (s.count > 0) {
            const seg = node('span');
            seg.style.width = ((s.count / totalTx) * 100) + '%';
            seg.style.background = colors[s.key] || '#64748B';
            seg.style.color = '#FFFFFF';
            if (s.count / totalTx >= 0.08) seg.textContent = fmt(s.count);
            distBar.append(seg);
          }
          const item = node('span', 'legend-item');
          const dot = node('span', 'legend-dot');
          dot.style.background = colors[s.key] || '#64748B';
          item.append(dot, document.createTextNode(s.label + ': ' + fmt(s.count)));
          distLegend.append(item);
        });
      }

      // Aging Buckets Outstanding Aktif
      const bucketHost = $('spkAgingBuckets');
      if (bucketHost && data.radar && data.radar.agingBuckets) {
        const b = data.radar.agingBuckets;
        const defs = [
          { label: '0–7 hari', count: b.d0_7, tone: 'ok' },
          { label: '8–14 hari', count: b.d8_14, tone: 'warn' },
          { label: '15–30 hari', count: b.d15_30, tone: 'high' },
          { label: '> 30 hari', count: b.d31_plus, tone: 'critical' }
        ];
        bucketHost.replaceChildren(...defs.map(d => {
          const el = node('div', 'aging-bucket-item');
          el.dataset.tone = d.tone;
          el.append(node('span', 'aging-bucket-label', d.label), node('strong', 'aging-bucket-val', fmt(d.count)));
          return el;
        }));
      }

      const q = nameKey($('spkOsSearch') ? $('spkOsSearch').value : '');
      const fStatus = $('spkFilterStatus') ? $('spkFilterStatus').value : 'ALL';
      const fOrigin = $('spkFilterOrigin') ? $('spkFilterOrigin').value : 'ALL';
      const fIssue = $('spkFilterIssue') ? $('spkFilterIssue').value : 'ALL';
      const fAging = $('spkFilterAging') ? $('spkFilterAging').value : 'ALL';
      const salesLookup = new Map(data.activeSales.map(s => [nameKey(s.nama), s]));

      const seen = new Set();
      const combined = [];
      data.radar.items.forEach(item => {
        const key = textValue(readValue(item.row, 'idSpk')) || JSON.stringify(item.row);
        if (seen.has(key)) return;
        seen.add(key);
        combined.push(item);
      });
      data.rows.forEach(row => {
        const key = textValue(readValue(row, 'idSpk')) || JSON.stringify(row);
        if (seen.has(key)) return;
        seen.add(key);
        // Transaksi DO / CANCEL tidak menampilkan kendala aktif maupun aging aktif
        combined.push({ row, isCarryOver: false, agingDays: null, category: 'closed', label: '—', badgeClass: '' });
      });

      const filtered = combined.filter(item => {
        const r = item.row;
        const st = statusOf(r);
        if (fStatus !== 'ALL' && st !== fStatus) return false;
        if (fOrigin === 'CURRENT' && item.isCarryOver) return false;
        if (fOrigin === 'CARRYOVER' && !item.isCarryOver) return false;
        if (fIssue !== 'ALL' && item.category !== fIssue) return false;
        if (fAging !== 'ALL') {
          const minDays = Number(fAging);
          if (item.agingDays === null || item.agingDays <= minDays) return false;
        }
        if (q && ![customerOf(r), salesOf(r), typeOf(r), leasingOf(r), st].map(nameKey).join(' ').includes(q)) return false;
        return true;
      });

      const totalPages = Math.max(1, Math.ceil(filtered.length / SPK_PAGE_SIZE));
      if (!state.spkPage || state.spkPage < 1) state.spkPage = 1;
      if (state.spkPage > totalPages) state.spkPage = totalPages;

      const startIdx = (state.spkPage - 1) * SPK_PAGE_SIZE;
      const pageItems = filtered.slice(startIdx, startIdx + SPK_PAGE_SIZE);

      text('spkOsResultCount', fmt(filtered.length) + ' transaksi ditemukan');
      text('spkPageInfo', filtered.length ? 'Menampilkan ' + fmt(startIdx + 1) + '–' + fmt(startIdx + pageItems.length) + ' dari ' + fmt(filtered.length) + ' (Hal. ' + state.spkPage + '/' + totalPages + ')' : '0 transaksi');
      if ($('spkPrevPage')) $('spkPrevPage').disabled = state.spkPage <= 1;
      if ($('spkNextPage')) $('spkNextPage').disabled = state.spkPage >= totalPages;

      if (!pageItems.length) {
        showEmpty(body, 7, 'Tidak ada transaksi yang cocok dengan filter.');
        return;
      }

      const frag = document.createDocumentFragment();
      pageItems.forEach(item => {
        const r = item.row;
        const st = statusOf(r);
        const isClosed = st === 'DO' || st === 'CANCEL';
        const tr = node('tr');

        const tdCust = node('td');
        const btn = node('button', 'customer-link', customerOf(r) || '—');
        btn.type = 'button';
        btn.addEventListener('click', () => openTransactionDetail(r, btn));
        tdCust.append(btn);
        if (item.isCarryOver) tdCust.append(node('div', 'cell-secondary', 'Carry-over ' + prettyMonth(rowMonth(r)) + ' ' + rowYear(r)));

        const tdSales = node('td');
        tdSales.append(node('div', 'cell-primary', salesOf(r) || '—'), node('div', 'cell-secondary', rowTeam(r, salesLookup) || '—'));

        const tdUnit = node('td', 'col-nowrap');
        tdUnit.append(node('div', '', typeOf(r)), node('div', 'cell-secondary', leasingOf(r) || '—'));

        const tdDate = node('td', 'col-nowrap');
        const tglDo = textValue(readValue(r, 'tglDo', 'TGL_DO'));
        tdDate.append(node('div', '', textValue(readValue(r, 'tgl')) || '—'));
        if (tglDo) tdDate.append(node('div', 'cell-secondary', 'DO: ' + tglDo));

        const tdSt = node('td');
        tdSt.append(statusBadge(st));

        const tdIssue = node('td');
        if (isClosed) {
          tdIssue.textContent = '—';
        } else {
          tdIssue.append(node('span', 'badge ' + item.badgeClass, item.label));
        }

        const tdAging = node('td', 'num');
        if (isClosed) tdAging.textContent = '—';
        else tdAging.append(agingBadge(item.agingDays, data.radar.agingThreshold));

        tr.append(tdCust, tdSales, tdUnit, tdDate, tdSt, tdIssue, tdAging);
        frag.append(tr);
      });
      body.replaceChildren(frag);
    }

    /* ======================================================================
       VIEW 3: PERFORMA SALES & TIM
       ====================================================================== */

    function rankSalesList(list) {
      return list.slice().sort((a, b) => {
        const aHas = a.targetDoDisplay !== null;
        const bHas = b.targetDoDisplay !== null;
        if (aHas !== bHas) return aHas ? -1 : 1;
        if (aHas && bHas && b.ach !== a.ach) return (b.ach || 0) - (a.ach || 0);
        if (b.do !== a.do) return b.do - a.do;
        if (b.spk !== a.spk) return b.spk - a.spk;
        return a.nama.localeCompare(b.nama, 'id');
      });
    }

    function riskStatusBadge(item) {
      if (item.targetDoDisplay === null) return node('span', 'badge badge-slate', 'Target belum ditetapkan');
      if (item.do === 0) return node('span', 'badge badge-red', 'Belum ada DO');
      if (item.ach < 50) return node('span', 'badge badge-amber', 'Di bawah 50% target');
      if (item.ach >= 100) return node('span', 'badge badge-green', 'Target tercapai');
      return node('span', 'badge badge-blue', 'On track');
    }

    function openSalesDrawer(salesItem, data, trigger) {
      const rows = data.rows.filter(r => nameKey(salesOf(r)) === nameKey(salesItem.nama));
      const subtitle = [
        salesItem.team || 'Tanpa Tim',
        salesItem.area || '—',
        fmt(salesItem.spk) + ' SPK Resmi · ' + fmt(salesItem.do) + ' DO'
      ].join(' · ');
      openTransactionList('Detail Sales: ' + salesItem.nama, rows, subtitle, trigger);
    }

    function renderPeople(data) {
      text('salesKpiActive', fmt(data.activeSales.length));
      setKpiDisplay('salesKpiTargetDo', data.totals.targetDo !== null ? fmt(data.totals.targetDo) : 'Belum ditetapkan', data.totals.targetDo === null);
      text('salesKpiRealDo', fmt(data.totals.do));
      text('salesKpiAch', data.totals.doAch !== null ? pct(data.totals.doAch) : '—');

      // Team Comparison Chart
      destroyChart('team');
      const teamCanvas = $('teamCompareChart');
      if (teamCanvas && data.teams.length && typeof global.Chart === 'function' && state.tab === 'sales') {
        const th = chartTheme();
        charts.team = new global.Chart(teamCanvas, {
          type: 'bar',
          data: {
            labels: data.teams.map(t => t.team),
            datasets: [
              { label: 'Target DO', data: data.teams.map(t => t.targetDoDisplay || 0), backgroundColor: '#94A3B8', maxBarThickness: 18 },
              { label: 'Realisasi DO', data: data.teams.map(t => t.do), backgroundColor: '#B91C1C', maxBarThickness: 18 }
            ]
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { labels: { color: th.text } } },
            scales: {
              x: { beginAtZero: true, ticks: { precision: 0, color: th.tick }, grid: { color: th.grid } },
              y: { ticks: { color: th.text }, grid: { display: false } }
            }
          }
        });
      }

      const ranked = rankSalesList(data.people);

      // Top Performer & Perlu Perhatian highlights
      const topBox = $('salesTopHighlight');
      const riskBox = $('salesRiskHighlight');
      if (topBox) {
        const top3 = ranked.filter(s => s.do > 0).slice(0, 3);
        if (!top3.length) {
          topBox.replaceChildren(node('div', 'empty-chart', 'Belum ada realisasi DO pada periode ini.'));
        } else {
          topBox.replaceChildren(...top3.map((s, idx) => {
            const el = node('div', 'highlight-item');
            const left = node('div');
            left.append(node('span', 'rank-badge is-top', '#' + (idx + 1)), node('strong', '', s.nama));
            el.append(left, node('span', 'badge badge-green', fmt(s.do) + ' DO' + (s.ach !== null ? ' · ' + pct(s.ach) : '')));
            return el;
          }));
        }
      }
      if (riskBox) {
        const riskList = ranked.filter(s => s.inMaster && (s.do === 0 || (s.ach !== null && s.ach < 50))).slice(0, 3);
        if (!riskList.length) {
          riskBox.replaceChildren(node('div', 'empty-chart', 'Tidak ada sales berisiko tinggi pada periode ini.'));
        } else {
          riskBox.replaceChildren(...riskList.map(s => {
            const el = node('div', 'highlight-item');
            el.append(node('strong', '', s.nama), riskStatusBadge(s));
            return el;
          }));
        }
      }

      // Full Ranking Table
      const head = $('peopleTableHead');
      const body = $('peopleTableBody');
      const foot = $('peopleTableFoot');
      if (!head || !body) return;

      head.querySelectorAll('[data-sort]').forEach(th => {
        const active = th.dataset.sort === state.sort.key;
        th.setAttribute('aria-sort', active ? (state.sort.direction === 1 ? 'ascending' : 'descending') : 'none');
        th.querySelector('.sort-indicator').textContent = active ? (state.sort.direction === 1 ? '↑' : '↓') : '↕';
      });

      const listToRender = state.sort.key === 'ach' && state.sort.direction === -1
        ? ranked
        : sortPeople(data.people, state.sort);

      if (!listToRender.length) {
        showEmpty(body, 14, 'Tidak ada sales pada filter aktif.');
        if (foot) foot.replaceChildren();
        return;
      }

      const frag = document.createDocumentFragment();
      listToRender.forEach((item, idx) => {
        const tr = node('tr');
        const tdRank = node('td');
        tdRank.append(node('span', 'rank-badge' + (idx < 3 && item.do > 0 ? ' is-top' : ''), '#' + (idx + 1)));

        const tdName = node('td', 'col-sales-name');
        const btn = node('button', 'customer-link', item.nama);
        btn.type = 'button';
        btn.addEventListener('click', () => openSalesDrawer(item, data, btn));
        tdName.append(btn);
        if (!item.inMaster) tdName.append(node('div', 'cell-secondary', 'Di luar snapshot sales aktif'));

        const achTd = node('td', 'num');
        if (item.ach !== null) {
          const inline = node('div', 'ach-inline');
          const track = node('div', 'ach-track');
          const fill = node('span', item.risk ? 'is-risk' : '');
          fill.style.width = clampPercent(item.ach) + '%';
          track.append(fill);
          inline.append(track, node('span', 'ach-value' + (item.risk ? ' is-risk' : ''), pct(item.ach)));
          achTd.append(inline);
        } else {
          achTd.textContent = '—';
        }

        const gapDo = item.targetDoDisplay !== null ? Math.max(0, item.targetDoDisplay - item.do) : null;
        const tdRisk = node('td');
        tdRisk.append(riskStatusBadge(item));

        tr.append(
          tdRank,
          tdName,
          tableText(item.team, 'col-nowrap'),
          tableText(item.area, 'col-nowrap'),
          tableText(fmt(item.spk), 'num'),
          tableText(item.targetSpk > 0 ? fmt(item.targetSpk) : '—', 'num'),
          tableText(fmt(item.do), 'num'),
          tableText(item.targetDoDisplay !== null ? fmt(item.targetDoDisplay) : '—', 'num'),
          tableText(item.komitmenDo > 0 ? fmt(item.komitmenDo) : '—', 'num'),
          tableText(fmt(item.os || 0), 'num'),
          tableText(item.conversion !== null ? pct(item.conversion) : '—', 'num'),
          achTd,
          tableText(gapDo !== null ? fmt(gapDo) : '—', 'num'),
          tdRisk
        );
        frag.append(tr);
      });
      body.replaceChildren(frag);

      if (foot) {
        const totalRow = node('tr');
        const lbl = node('td', '', 'Total');
        lbl.colSpan = 4;
        totalRow.append(
          lbl,
          tableText(fmt(data.totals.spk), 'num'),
          tableText(data.totals.targetSpk !== null ? fmt(data.totals.targetSpk) : '—', 'num'),
          tableText(fmt(data.totals.do), 'num'),
          tableText(data.totals.targetDo !== null ? fmt(data.totals.targetDo) : '—', 'num'),
          tableText('—', 'num'),
          tableText(fmt(data.totals.os), 'num'),
          tableText(pct(data.totals.conversion), 'num'),
          tableText(data.totals.doAch !== null ? pct(data.totals.doAch) : '—', 'num'),
          tableText(data.totals.gapDo !== null ? fmt(data.totals.gapDo) : '—', 'num'),
          tableText('')
        );
        foot.replaceChildren(totalRow);
      }

      // Performa berdasarkan Grade Sales
      const gradeBody = $('salesGradeBody');
      if ($('salesZeroDoBadge')) {
        const zCount = data.zeroDo ? data.zeroDo.length : 0;
        $('salesZeroDoBadge').textContent = fmt(zCount) + ' sales belum ada DO';
        $('salesZeroDoBadge').className = 'badge ' + (zCount > 0 ? 'badge-amber' : 'badge-green');
      }
      if (gradeBody) {
        const grades = Array.isArray(data.grades) ? data.grades : [];
        if (!grades.length) {
          showEmpty(gradeBody, 6, 'Data grade sales belum tersedia.');
        } else {
          gradeBody.replaceChildren(...grades.map(g => {
            const tr = node('tr');
            tr.append(
              tableText(g.grade, 'col-nowrap'),
              tableText(fmt(g.salesCount), 'num'),
              tableText(fmt(g.spk), 'num'),
              tableText(fmt(g.do), 'num'),
              tableText(g.avgDoPerSales.toFixed(1), 'num'),
              tableText(pct(g.conversion), 'num')
            );
            return tr;
          }));
        }
      }
    }

    /* ======================================================================
       VIEW 4: ANALISIS PRODUK & STOK
       ====================================================================== */

    function renderBarList(target, items, activity = false) {
      if (!target) return;
      target.replaceChildren();
      if (!items.length) {
        target.append(node('div', 'empty-chart', 'Belum ada data untuk periode aktif.'));
        return;
      }
      const max = Math.max(1, ...items.map(item => item.spk));
      items.forEach(item => {
        if (activity) {
          const row = node('div', 'activity-row');
          const track = node('div', 'activity-track');
          const bar = node('span');
          bar.style.width = (item.spk / max) * 100 + '%';
          if (item.status === 'unverified') bar.style.background = '#D97706';
          track.append(bar);
          row.append(node('span', 'bar-label', item.label), track, node('span', 'bar-values', fmt(item.spk) + ' SPK · ' + fmt(item.do) + ' DO'));
          target.append(row);
        } else {
          const row = node('div', 'product-fallback-row');
          const pairs = node('div', 'product-pairs');
          [[item.spk, '#64748B'], [item.do, '#B91C1C']].forEach(([value, color]) => {
            const pair = node('div', 'product-pair');
            const track = node('div', 'product-pair-track');
            const bar = node('span');
            bar.style.width = (value / max) * 100 + '%';
            bar.style.background = color;
            track.append(bar);
            pair.append(track, node('span', 'bar-values', fmt(value)));
            pairs.append(pair);
          });
          row.append(node('span', 'bar-label', item.label), pairs);
          target.append(row);
        }
      });
    }

    function renderProduct(data) {
      renderBarList($('miniProductBars'), data.product.slice(0, 4));

      // Gabungkan seluruh tipe standar agar tipe tanpa transaksi juga terlihat
      const allTypes = (state.dropdowns && state.dropdowns.tipe && state.dropdowns.tipe.length)
        ? state.dropdowns.tipe.slice()
        : STANDARD_CAR_TYPES.slice();
      const prodMap = new Map(data.product.map(p => [upper(p.label), p]));
      data.product.forEach(p => {
        if (!allTypes.some(t => upper(t) === upper(p.label))) allTypes.push(p.label);
      });
      const fullProductList = allTypes.map(t => prodMap.get(upper(t)) || { label: upper(t), spk: 0, do: 0 });

      const box = $('productChartBox');
      const fallback = $('productFallback');
      destroyChart('product');
      renderBarList(fallback, fullProductList);
      if (fallback) fallback.hidden = false;
      if (box) box.hidden = true;

      if (fullProductList.length && box && typeof global.Chart === 'function' && state.tab === 'product') {
        const th = chartTheme();
        box.hidden = false;
        box.style.height = Math.max(240, 32 * fullProductList.length + 24) + 'px';
        charts.product = new global.Chart($('productChart'), {
          type: 'bar',
          data: {
            labels: fullProductList.map(i => i.label),
            datasets: [
              { label: 'SPK Resmi', data: fullProductList.map(i => i.spk), backgroundColor: '#64748B', maxBarThickness: 12 },
              { label: 'DO', data: fullProductList.map(i => i.do), backgroundColor: '#B91C1C', maxBarThickness: 12 }
            ]
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              x: { beginAtZero: true, ticks: { precision: 0, color: th.tick }, grid: { color: th.grid } },
              y: { ticks: { color: th.text }, grid: { display: false } }
            }
          }
        });
        if (fallback) fallback.hidden = true;
      }

      text('productNote', fmt(data.product.length) + ' tipe memiliki transaksi aktif · ' + fmt(data.totals.spk) + ' SPK Resmi / ' + fmt(data.totals.do) + ' DO.');

      // Stock KPIs & Product Intelligence Matrix (cabang penuh; tidak menganggap data belum diinput sebagai 0!)
      const units = (state.dashboardLogs && Array.isArray(state.dashboardLogs.unit)) ? state.dashboardLogs.unit : [];
      const hasStockData = units.length > 0;
      const sumCol = key => units.reduce((acc, u) => acc + Number(u[key] || 0), 0);

      setKpiDisplay('prodKpiStockAwal', hasStockData ? fmt(sumCol('STOCK_AWAL')) : 'Belum diinput', !hasStockData);
      setKpiDisplay('prodKpiNikLama', hasStockData ? fmt(sumCol('STOCK_NIK_LAMA')) : 'Belum diinput', !hasStockData);
      setKpiDisplay('prodKpiAlokasi', hasStockData ? fmt(sumCol('ALOKASI')) : 'Belum diinput', !hasStockData);
      setKpiDisplay('prodKpiPlanSpk', hasStockData ? fmt(sumCol('PLAN_SPK')) : 'Belum diinput', !hasStockData);

      const unitBody = $('productUnitBody');
      if (unitBody) {
        const unitMap = new Map(units.map(u => [upper(u.TIPE_MOBIL), u]));
        const osByType = new Map();
        data.radar.items.forEach(item => {
          const t = typeOf(item.row);
          osByType.set(t, (osByType.get(t) || 0) + 1);
        });

        unitBody.replaceChildren(...fullProductList.map(pItem => {
          const tipe = upper(pItem.label);
          const u = unitMap.get(tipe) || null;
          const osCount = osByType.get(tipe) || 0;
          const conv = ratio(pItem.do, pItem.spk);

          const indTd = node('td');
          if (!u) {
            if (osCount >= 3) indTd.append(node('span', 'badge badge-amber', 'Backlog ' + fmt(osCount) + ' O/S'));
            else indTd.append(node('span', 'badge badge-slate', 'Stok belum diinput'));
          } else {
            const supply = Number(u.STOCK_AWAL || 0) + Number(u.ALOKASI || 0);
            const demand = Math.max(Number(u.PLAN_SPK || 0), osCount);
            if (supply === 0 && demand === 0) indTd.append(node('span', 'badge badge-slate', 'Belum ada aktivitas'));
            else if (supply < demand) indTd.append(node('span', 'badge badge-red', 'Risiko kurang (' + fmt(demand - supply) + ')'));
            else if (supply > demand * 2 && demand > 0) indTd.append(node('span', 'badge badge-amber', 'Stok tinggi'));
            else indTd.append(node('span', 'badge badge-green', 'Stok memadai'));
          }

          const tr = node('tr');
          tr.append(
            tableText(tipe, 'col-nowrap'),
            tableText(fmt(pItem.spk), 'num'),
            tableText(fmt(pItem.do), 'num'),
            tableText(fmt(osCount), 'num'),
            tableText(pct(conv), 'num'),
            tableText(u ? fmt(u.STOCK_AWAL) : '—', 'num'),
            tableText(u ? fmt(u.STOCK_NIK_LAMA) : '—', 'num'),
            tableText(u ? fmt(u.RRN) : '—', 'num'),
            tableText(u ? fmt(u.ALOKASI) : '—', 'num'),
            tableText(u ? fmt(u.OT) + ' / ' + fmt(u.OL) : '—', 'num'),
            tableText(u ? fmt(u.PLAN_SPK) : '—', 'num'),
            tableText(u ? fmt(u.MB) + ' / ' + fmt(u.FAKPOL) : '—', 'num'),
            tableText(u ? fmt(u.HOT_PROSPEK) : '—', 'num'),
            indTd
          );
          return tr;
        }));
      }
    }

    /* ======================================================================
       VIEW 5: LEASING & MSCP ACC
       ====================================================================== */

    function renderPricing(data) {
      const p = data.pricing;
      const bar = $('pricingBar');
      const list = $('pricingRows');
      const breakdown = [
        { label: 'ACC', count: p.acc, color: '#B91C1C' },
        { label: 'Non-ACC (kredit)', count: p.nonacc, color: '#64748B' },
        { label: 'Cash', count: p.cash, color: '#CBD5E1' }
      ];

      if (bar && list) {
        bar.replaceChildren();
        list.replaceChildren();
        breakdown.forEach(item => {
          if (p.known && item.count) {
            const seg = node('span');
            seg.style.width = (item.count / p.known) * 100 + '%';
            seg.style.background = item.color;
            seg.style.color = item.label === 'Cash' ? '#0F172A' : '#FFFFFF';
            if (item.count / p.known >= 0.1) seg.textContent = fmt(item.count);
            bar.append(seg);
          }
          const row = node('div', 'pricing-row');
          const lbl = node('span', 'legend-item');
          const dot = node('span', 'legend-dot');
          dot.style.background = item.color;
          lbl.append(dot, document.createTextNode(item.label));
          row.append(lbl, node('span', 'num', fmt(item.count) + ' DO (' + pct(ratio(item.count, p.known)) + ')'));
          list.append(row);
        });
        text('pricingNote', 'MSCP ACC = ' + fmt(p.acc) + ' / ' + fmt(p.credit) + ' DO kredit = ' + pct(p.mscp) + ' (CASH dikecualikan).');
      }

      // Dedicated Leasing View Hero Gauge, KPIs, Charts & By Team/Area
      text('leasKpiTotalDo', fmt(data.totals.do));
      text('leasKpiCredit', fmt(p.credit));
      text('leasKpiCash', fmt(p.cash));
      text('leasKpiMscp', pct(p.mscp));
      text('leasKpiTarget', p.targetPct ? p.targetPct + '%' : 'Belum ditetapkan');
      if ($('leasGaugeFill')) {
        $('leasGaugeFill').style.width = clampPercent(p.mscp || 0) + '%';
        $('leasGaugeFill').className = (p.mscp !== null && p.targetPct && p.mscp >= p.targetPct) ? 'is-ok' : '';
      }
      if ($('leasGaugeMarker') && p.targetPct) {
        $('leasGaugeMarker').style.left = clampPercent(p.targetPct) + '%';
      }
      if ($('leasHeroBadge')) {
        const b = $('leasHeroBadge');
        if (p.mscp === null) {
          b.className = 'badge badge-slate';
          b.textContent = 'Belum ada DO kredit';
        } else if (p.mscp >= p.targetPct) {
          b.className = 'badge badge-green';
          b.textContent = 'Tercapai (+' + (p.mscp - p.targetPct).toFixed(1) + ' pp)';
        } else {
          b.className = 'badge badge-red';
          b.textContent = 'Gap ' + (p.mscp - p.targetPct).toFixed(1) + ' pp';
        }
      }
      if ($('leasScenarioNote')) {
        if (p.neededAccDo > 0) {
          text('leasScenarioNote', 'Skenario target ' + p.targetPct + '%: butuh tambahan minimal ' + fmt(p.neededAccDo) + ' DO ACC (asumsi Non-ACC tetap). CASH & leasing kosong tidak masuk denominator.');
        } else if (p.mscp !== null && p.mscp >= p.targetPct) {
          text('leasScenarioNote', 'MSCP ACC telah melampaui target ' + p.targetPct + '% (' + fmt(p.acc) + ' ACC dari ' + fmt(p.credit) + ' DO kredit).');
        } else {
          text('leasScenarioNote', 'CASH dan leasing kosong dikecualikan dari denominator MSCP ACC.');
        }
      }

      const renderMscpGroupTable = (tbodyId, list) => {
        const tb = $(tbodyId);
        if (!tb) return;
        if (!list || !list.length) {
          showEmpty(tb, 5, 'Belum ada realisasi DO pada periode aktif.');
          return;
        }
        tb.replaceChildren(...list.map(g => {
          const tr = node('tr');
          const mscpTd = node('td', 'num');
          const cls = g.mscp === null ? 'badge-slate' : g.mscp >= p.targetPct ? 'badge-green' : 'badge-amber';
          mscpTd.append(node('span', 'badge ' + cls, g.mscp !== null ? pct(g.mscp) : '—'));
          tr.append(
            tableText(g.label, 'col-nowrap'),
            tableText(fmt(g.acc), 'num'),
            tableText(fmt(g.credit), 'num'),
            tableText(fmt(g.cash), 'num'),
            mscpTd
          );
          return tr;
        }));
      };
      renderMscpGroupTable('leasingByTeamBody', p.byTeam);
      renderMscpGroupTable('leasingByAreaBody', p.byArea);

      destroyChart('leasingDonut');
      destroyChart('leasingBar');
      if (state.tab === 'leasing' && typeof global.Chart === 'function') {
        const th = chartTheme();
        const donutCanvas = $('leasingDonutChart');
        if (donutCanvas && (p.credit > 0 || p.cash > 0)) {
          charts.leasingDonut = new global.Chart(donutCanvas, {
            type: 'doughnut',
            data: {
              labels: ['ACC (Kredit)', 'Non-ACC (Kredit)', 'Cash'],
              datasets: [{ data: [p.acc, p.nonacc, p.cash], backgroundColor: ['#B91C1C', '#64748B', '#CBD5E1'], borderWidth: 0 }]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              cutout: '62%',
              plugins: { legend: { position: 'bottom', labels: { color: th.text } } }
            }
          });
        }

        const barCanvas = $('leasingBarChart');
        if (barCanvas && p.breakdown.length) {
          charts.leasingBar = new global.Chart(barCanvas, {
            type: 'bar',
            data: {
              labels: p.breakdown.map(b => b.label),
              datasets: [{
                label: 'Jumlah DO',
                data: p.breakdown.map(b => b.count),
                backgroundColor: p.breakdown.map(b => b.cls === 'acc' ? '#B91C1C' : b.cls === 'cash' ? '#94A3B8' : '#334155'),
                maxBarThickness: 18
              }]
            },
            options: {
              indexAxis: 'y',
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { display: false } },
              scales: {
                x: { beginAtZero: true, ticks: { precision: 0, color: th.tick }, grid: { color: th.grid } },
                y: { ticks: { color: th.text }, grid: { display: false } }
              }
            }
          });
        }
      }

      const detailBody = $('leasingDetailBody');
      if (detailBody) {
        if (!p.breakdown.length) {
          showEmpty(detailBody, 5, 'Belum ada realisasi DO pada periode aktif.');
        } else {
          detailBody.replaceChildren(...p.breakdown.map(b => {
            const tr = node('tr');
            const catLabel = b.cls === 'acc' ? 'ACC (Kredit)' : b.cls === 'nonacc' ? 'Non-ACC (Kredit)' : b.cls === 'cash' ? 'Cash' : 'Perlu Pengecekan';
            const tdName = node('td');
            const btn = node('button', 'customer-link', b.label);
            btn.type = 'button';
            btn.addEventListener('click', () => {
              const rows = data.pricingRows.filter(r => (upper(leasingOf(r)) || 'TIDAK TERISI') === b.label);
              openTransactionList('Transaksi DO — ' + b.label, rows, null, btn);
            });
            tdName.append(btn);

            const pctCredit = (b.cls === 'acc' || b.cls === 'nonacc') ? pct(ratio(b.count, p.credit)) : '—';
            tr.append(
              tdName,
              tableText(catLabel),
              tableText(fmt(b.count), 'num'),
              tableText(pct(ratio(b.count, data.totals.do)), 'num'),
              tableText(pctCredit, 'num')
            );
            return tr;
          }));
        }
      }
    }

    function renderActivity(data) {
      renderBarList($('activityRows'), data.sources, true);
      const unvBtn = $('unverifiedSourceBtn');
      if (unvBtn) {
        unvBtn.hidden = data.unverifiedSourceRows.length === 0;
        unvBtn.textContent = fmt(data.unverifiedSourceRows.length) + ' Perlu verifikasi';
      }
      text(
        'activityNote',
        data.unverifiedSourceRows.length
          ? fmt(data.unverifiedSourceRows.length) + ' SPK memiliki Sumber Prospek di luar daftar resmi (tidak diubah otomatis).'
          : 'Seluruh Sumber Prospek sesuai daftar standar.'
      );
    }

    /* ======================================================================
       VIEW 6: ANALISIS PASAR & KOMPETITOR (ANTI DOUBLE-COUNTING TOTAL_ALL)
       ====================================================================== */

    function renderMarketView(data) {
      const ms = data.marketSummary || { hasData: false, detailRows: [], daihatsuRows: [] };
      const logs = state.dashboardLogs || {};
      const comp = Array.isArray(logs.kompetitor) ? logs.kompetitor : [];
      const hasAnyMarketData = ms.hasData || comp.length > 0;

      setKpiDisplay('mktKpiTotal', ms.totalMarket !== null ? fmt(ms.totalMarket) : 'Belum diinput', ms.totalMarket === null);
      setKpiDisplay('mktKpiDaihatsu', ms.marketDaihatsu !== null ? fmt(ms.marketDaihatsu) : 'Belum diinput', ms.marketDaihatsu === null);
      text('mktKpiShare', ms.marketShare !== null ? pct(ms.marketShare) : '—');
      text('mktKpiRank', ms.rank !== null ? '#' + ms.rank : '—');

      if ($('marketEmptyState')) $('marketEmptyState').hidden = hasAnyMarketData;
      if ($('marketChartsGrid')) $('marketChartsGrid').hidden = !hasAnyMarketData;
      if ($('marketShareChartCard')) $('marketShareChartCard').hidden = !ms.daihatsuRows.length;
      if ($('competitorChartCard')) $('competitorChartCard').hidden = !comp.length;

      if ($('gotoLogMarketBtn') && !$('gotoLogMarketBtn').dataset.bound) {
        $('gotoLogMarketBtn').dataset.bound = '1';
        $('gotoLogMarketBtn').addEventListener('click', () => {
          if (typeof switchView === 'function') switchView('logs', 'market');
        });
      }
      if ($('gotoLogKompBtn') && !$('gotoLogKompBtn').dataset.bound) {
        $('gotoLogKompBtn').dataset.bound = '1';
        $('gotoLogKompBtn').addEventListener('click', () => {
          if (typeof switchView === 'function') switchView('logs', 'kompetitor');
        });
      }

      destroyChart('marketShare');
      destroyChart('competitor');

      if (state.tab === 'market' && typeof global.Chart === 'function') {
        const th = chartTheme();
        const msCanvas = $('marketShareChart');
        if (msCanvas && ms.daihatsuRows.length) {
          charts.marketShare = new global.Chart(msCanvas, {
            type: 'bar',
            data: {
              labels: ms.daihatsuRows.map(r => r.TIPE_MOBIL),
              datasets: [{
                label: 'Market Share (%)',
                data: ms.daihatsuRows.map(r => {
                  const s = ratio(Number(r.MARKET_DAIHATSU || 0), Number(r.TOTAL_MARKET || 0));
                  return s !== null ? Math.round(s * 10) / 10 : 0;
                }),
                backgroundColor: '#B91C1C',
                maxBarThickness: 18
              }]
            },
            options: {
              indexAxis: 'y',
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { display: false } },
              scales: {
                x: { beginAtZero: true, max: 100, ticks: { color: th.tick }, grid: { color: th.grid } },
                y: { ticks: { color: th.text }, grid: { display: false } }
              }
            }
          });
        }

        const compCanvas = $('competitorChart');
        if (compCanvas && comp.length) {
          const sortedComp = comp.slice().sort((a, b) => Number(b.TOTAL_DO || 0) - Number(a.TOTAL_DO || 0)).slice(0, 8);
          charts.competitor = new global.Chart(compCanvas, {
            type: 'bar',
            data: {
              labels: sortedComp.map(c => c.BRAND + ' · ' + c.CABANG),
              datasets: [{ label: 'Total DO', data: sortedComp.map(c => Number(c.TOTAL_DO || 0)), backgroundColor: '#334155', maxBarThickness: 18 }]
            },
            options: {
              indexAxis: 'y',
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { display: false } },
              scales: {
                x: { beginAtZero: true, ticks: { precision: 0, color: th.tick }, grid: { color: th.grid } },
                y: { ticks: { color: th.text }, grid: { display: false } }
              }
            }
          });
        }
      }

      const mBody = $('marketTableBody');
      if (mBody) {
        if (!ms.detailRows.length) {
          showEmpty(mBody, 5, 'Belum ada data Market Polreg untuk periode ini. Lengkapi melalui Input Log Bulanan.');
        } else {
          mBody.replaceChildren(...ms.detailRows.map(m => {
            const share = ratio(Number(m.MARKET_DAIHATSU || 0), Number(m.TOTAL_MARKET || 0));
            const tr = node('tr');
            tr.append(
              tableText(m.TIPE_MOBIL, 'col-nowrap'),
              tableText(m.TOTAL_MARKET !== '' ? fmt(m.TOTAL_MARKET) : '—', 'num'),
              tableText(m.MARKET_DAIHATSU !== '' ? fmt(m.MARKET_DAIHATSU) : '—', 'num'),
              tableText(upper(m.TIPE_MOBIL) === 'NON-DAIHATSU' ? '—' : pct(share), 'num'),
              tableText(m.RANK !== '' ? '#' + m.RANK : '—', 'num')
            );
            return tr;
          }));
        }
      }

      const cBody = $('competitorTableBody');
      if (cBody) {
        if (!comp.length) {
          showEmpty(cBody, 3, 'Belum ada data DO Kompetitor untuk periode ini.');
        } else {
          const sorted = comp.slice().sort((a, b) => Number(b.TOTAL_DO || 0) - Number(a.TOTAL_DO || 0));
          cBody.replaceChildren(...sorted.map(c => {
            const tr = node('tr');
            tr.append(tableText(c.BRAND), tableText(c.CABANG), tableText(fmt(c.TOTAL_DO), 'num'));
            return tr;
          }));
        }
      }
    }

    /* ======================================================================
       DETAIL DRAWER (WITH WHATSAPP FOLLOW-UP PREVIEW)
       ====================================================================== */

    function drawerContext() {
      const f = currentFilter();
      return prettyMonth(f.month) + ' ' + f.year + ' · ' + (f.area === 'ALL' ? 'Semua Area' : f.area);
    }

    function openDrawer(view, trigger = null, push = false) {
      const dialog = $('detailDrawer');
      if (!dialog.open) {
        state.drawerReturnFocus = trigger || document.activeElement;
        state.drawerHistory = [view];
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
        document.body.style.overflow = 'hidden';
      } else if (push) {
        state.drawerHistory.push(view);
      } else {
        state.drawerHistory = [view];
      }
      renderDrawer();
      $('closeDrawer').focus();
    }

    function closeDetailDrawer() {
      const dialog = $('detailDrawer');
      if (!dialog.open) return;
      if (typeof dialog.close === 'function') dialog.close();
      else {
        dialog.removeAttribute('open');
        finishDrawerClose();
      }
    }

    function finishDrawerClose() {
      document.body.style.overflow = '';
      state.drawerHistory = [];
      const trigger = state.drawerReturnFocus;
      state.drawerReturnFocus = null;
      if (trigger && trigger.isConnected !== false && typeof trigger.focus === 'function') trigger.focus();
    }

    function openTransactionDetail(row, trigger = null, push = false) {
      openDrawer({
        type: 'transaction',
        title: customerOf(row) || 'Detail SPK',
        subtitle: textValue(readValue(row, 'idSpk')) || drawerContext(),
        row
      }, trigger, push);
    }

    function openTransactionList(title, rows, subtitle, trigger = null, push = false) {
      openDrawer({
        type: 'transactions',
        title,
        subtitle: subtitle || fmt(rows.length) + ' transaksi · ' + drawerContext(),
        rows
      }, trigger, push);
    }

    function renderDrawer() {
      const view = state.drawerHistory[state.drawerHistory.length - 1];
      if (!view) return;
      text('drawerTitle', view.title);
      text('drawerSubtitle', view.subtitle || '');
      $('drawerBack').hidden = state.drawerHistory.length <= 1;

      const body = $('drawerBody');
      body.replaceChildren();
      body.scrollTop = 0;

      if (view.type === 'transaction') {
        const row = view.row;
        const idSpk = textValue(readValue(row, 'idSpk', 'id'));
        if (idSpk) {
          const idBar = node('div', 'drawer-actions-box');
          const copyIdBtn = node('button', 'btn-copy');
          copyIdBtn.type = 'button';
          copyIdBtn.append(icon('copy'), node('span', '', 'Salin ID SPK'));
          copyIdBtn.addEventListener('click', () => copyWithTick(idSpk, copyIdBtn, 'Salin ID SPK', 'Tersalin!'));
          idBar.append(copyIdBtn);
          body.append(idBar);
        }

        const salesLookup = new Map(state.salesList.map(i => [nameKey(i.nama), i]));
        const addSec = (title, pairs) => {
          const sec = node('section', 'drawer-section');
          sec.append(node('h3', '', title));
          const dl = node('dl', 'drawer-definition');
          pairs.forEach(([k, v]) => {
            const d = node('div');
            d.append(node('dt', '', k), node('dd', '', textValue(v) || '—'));
            dl.append(d);
          });
          sec.append(dl);
          body.append(sec);
        };
        addSec('Customer & SPK', [
          ['Customer', customerOf(row)],
          ['Tanggal SPK', readValue(row, 'tgl')],
          ['Bulan / Tahun', (readValue(row, 'bulan') || '—') + ' ' + (rowYear(row) || '(Tidak terverifikasi)')],
          ['Sales', salesOf(row)],
          ['Team / SF', rowTeam(row, salesLookup)],
          ['Area', rowArea(row, salesLookup)],
          ['Sumber Prospek', readValue(row, 'sumberProspek')],
          ['Pekerjaan', readValue(row, 'pekerjaan')]
        ]);
        addSec('Unit & Pembayaran', [
          ['Tipe', typeOf(row)],
          ['Varian', readValue(row, 'varian')],
          ['Warna', readValue(row, 'warna')],
          ['Leasing', leasingOf(row)],
          ['DP Disetujui', readValue(row, 'dpDisetujui')],
          ['Status SPK', statusOf(row)],
          ['Tanggal DO', readValue(row, 'tglDo', 'TGL_DO') || '—'],
          ['Proses', readValue(row, 'proses')],
          ['Status Unit', readValue(row, 'statusUnit')]
        ]);
        const notes = node('section', 'drawer-section');
        notes.append(node('h3', '', 'Info Terakhir'), node('p', 'drawer-notes', textValue(readValue(row, 'infoTerakhir')) || 'Belum ada info terakhir.'));
        body.append(notes);

        // WhatsApp Follow-Up Preview (pesan dapat ditinjau & diedit sebelum dikirim)
        if (!['DO', 'CANCEL'].includes(statusOf(row))) {
          const waSec = node('section', 'drawer-section');
          waSec.append(node('h3', '', 'Tindak Lanjut WhatsApp'));
          const waBox = node('div', 'wa-box');
          const msgInput = node('textarea', 'field-control');
          msgInput.rows = 3;
          msgInput.value =
            'Halo tim ' + (rowTeam(row, salesLookup) || salesOf(row) || '') +
            ', mohon update progres SPK a.n. ' + (customerOf(row) || '-') +
            ' (' + typeOf(row) + ', status ' + statusOf(row) + '). Terima kasih.';
          const waActions = node('div', 'drawer-actions-box');
          const copyMsgBtn = node('button', 'btn-copy');
          copyMsgBtn.type = 'button';
          copyMsgBtn.append(icon('copy'), node('span', '', 'Salin Pesan'));
          copyMsgBtn.addEventListener('click', () => copyWithTick(msgInput.value, copyMsgBtn, 'Salin Pesan', 'Tersalin!'));

          const sendBtn = node('button', 'btn btn-secondary');
          sendBtn.type = 'button';
          sendBtn.append(icon('message-circle'), node('span', '', 'Buka WhatsApp'));
          sendBtn.addEventListener('click', () => {
            const url = 'https://wa.me/?text=' + encodeURIComponent(msgInput.value);
            global.open(url, '_blank', 'noopener,noreferrer');
          });
          waActions.append(copyMsgBtn, sendBtn);
          waBox.append(msgInput, waActions);
          waSec.append(waBox);
          body.append(waSec);
        }
      } else if (view.type === 'transactions') {
        if (!view.rows.length) {
          body.append(node('div', 'empty-chart', 'Tidak ada transaksi.'));
          return;
        }
        const list = node('div', 'drawer-list');
        view.rows.forEach(row => {
          const btn = node('button', 'drawer-list-row');
          btn.type = 'button';
          const copy = node('span', 'drawer-list-copy');
          copy.append(
            node('strong', '', customerOf(row) || '—'),
            node('small', '', [salesOf(row), typeOf(row), leasingOf(row), readValue(row, 'sumberProspek')].filter(Boolean).join(' · '))
          );
          const end = node('span', 'drawer-list-end');
          end.append(statusBadge(statusOf(row)), icon('chevron-right'));
          btn.append(copy, end);
          btn.addEventListener('click', () => openTransactionDetail(row, btn, true));
          list.append(btn);
        });
        body.append(list);
      }
      refreshIcons();
    }

    function updateExportButtons(branchData = null) {
      const f = currentFilter(true);
      const spec = resolvePeriodSpec(f.month, f.year);
      const isSingle = spec.isSingleMonth && !spec.isAllYears;
      const ready = isSingle && (DEMO_MODE ? state.masterReady && state.rowsReady && !state.rowsLoading : state.masterReady);
      if ($('downloadMonitoring')) $('downloadMonitoring').disabled = !ready || state.exporting.has('monitoring');
      if ($('downloadOsr')) $('downloadOsr').disabled = !ready || state.exporting.has('osr');
      const label = isSingle ? spec.label : (spec.label + ' — Pilih 1 bulan & 1 tahun untuk export Excel');
      text('exportPeriodText', label);
      text('exportOsrPeriodText', label);

      const safeSlug = isSingle ? (f.month + '_' + f.year).replace(/[^A-Z0-9_]+/gi, '_') : 'PILIH_BULAN';
      if ($('exportMonFilename')) text('exportMonFilename', isSingle ? 'Monitoring_D660_' + safeSlug + '.xlsx' : '—');
      if ($('exportOsrFilename')) text('exportOsrFilename', isSingle ? 'OSR_D660_' + safeSlug + '.xlsx' : '—');

      if (branchData && $('exportChecklistGrid')) {
        const logs = state.dashboardLogs || {};
        const hasSalesTarget = Array.isArray(state.dashboardSalesTargets) && state.dashboardSalesTargets.some(s => Number(s.targetDo || 0) > 0);
        const hasUnit = Array.isArray(logs.unit) && logs.unit.length > 0;
        const hasPeriode = Boolean(logs.periode && Number(logs.periode.HARI_KERJA || 0) > 0);
        const hasMarket = Array.isArray(logs.market) && logs.market.length > 0;
        const hasKomp = Array.isArray(logs.kompetitor) && logs.kompetitor.length > 0;
        const checks = [
          { label: 'Transaksi SPK', ok: branchData.rows.length > 0, detail: fmt(branchData.totals.spk) + ' SPK · ' + fmt(branchData.totals.do) + ' DO' },
          { label: 'Target Sales', ok: hasSalesTarget, detail: hasSalesTarget ? 'Tersedia' : 'Belum diinput' },
          { label: 'Stok Unit', ok: hasUnit, detail: hasUnit ? logs.unit.length + ' tipe' : 'Belum diinput' },
          { label: 'Hari Kerja', ok: hasPeriode, detail: hasPeriode ? logs.periode.HARI_KERJA + ' hari' : 'Belum diinput' },
          { label: 'Market & Komp.', ok: hasMarket || hasKomp, detail: (hasMarket ? 'Polreg ✓ ' : '') + (hasKomp ? 'Komp ✓' : (!hasMarket ? 'Belum diinput' : '')) }
        ];
        $('exportChecklistGrid').replaceChildren(...checks.map(c => {
          const item = node('div', 'readiness-item');
          const top = node('div', 'readiness-item-top');
          top.append(node('span', 'readiness-title', c.label), node('span', 'badge ' + (c.ok ? 'badge-green' : 'badge-amber'), c.ok ? 'Siap' : 'Belum'));
          item.append(top, node('span', 'readiness-detail', c.detail));
          return item;
        }));
        if ($('exportSummaryLine')) {
          text('exportSummaryLine',
            'Ringkasan Cabang Penuh D660 (' + spec.label + '): ' +
            fmt(branchData.totals.spk) + ' SPK Resmi · ' +
            fmt(branchData.totals.do) + ' DO · ' +
            fmt(branchData.totals.os) + ' O/S · MSCP ' + pct(branchData.pricing.mscp));
        }
      }
    }

    function renderSpkOsSkeleton() {
      const body = $('spkOsTableBody');
      if (!body) return;
      const frag = document.createDocumentFragment();
      for (let i = 0; i < 6; i++) {
        const tr = node('tr');
        ['78%', '64%', '72%', '60%', 'is-pill', 'is-pill', '44%'].forEach(spec => {
          const td = node('td');
          const sk = node('span', spec === 'is-pill' ? 'skeleton-line is-pill' : 'skeleton-line');
          if (spec !== 'is-pill') sk.style.width = spec;
          td.append(sk);
          tr.append(td);
        });
        frag.append(tr);
      }
      body.replaceChildren(frag);
    }

    function renderDashboard() {
      const filter = currentFilter();
      const spec = resolvePeriodSpec(filter.month, filter.year);
      text('periodLabel', spec.label + ' · DSO Lampung Ahmad Yani (D660)');
      if ($('demoModeBadge')) $('demoModeBadge').hidden = !DEMO_MODE;
      $('dashboardError').hidden = !state.rowsError;
      text('dashboardErrorText', state.rowsError);
      updateExportButtons();

      const loading = state.masterLoading || state.rowsLoading;
      if ($('dashboardSkeleton')) $('dashboardSkeleton').hidden = !loading;
      if ($('dashboardContent')) $('dashboardContent').hidden = loading;

      if (loading) {
        text('dataStatus', 'Memuat data…');
        renderSpkOsSkeleton();
        return;
      }
      if (!state.masterReady || !state.rowsReady || state.rowsError) {
        text('dataStatus', 'Data belum siap');
        return;
      }

      const effectiveSales = (Array.isArray(state.dashboardSalesTargets) && state.dashboardSalesTargets.length > 0)
        ? state.dashboardSalesTargets
        : state.salesList;
      const officialSources = (state.dropdowns && state.dropdowns.sumberProspek) || null;
      const logPeriode = state.dashboardLogs ? state.dashboardLogs.periode : null;

      const data = calculateDashboard(
        state.rows,
        effectiveSales,
        filter,
        state.dashboardConfig,
        { officialSources, logPeriode, logs: state.dashboardLogs }
      );
      // Cakupan Cabang Penuh (area = ALL, tanpa advanced filter) khusus untuk Analisis Produk, Pasar, dan Export
      const isFilteredScope = filter.area !== 'ALL' || Boolean(filter.advanced && Object.values(filter.advanced).some(v => v && v !== 'ALL'));
      const branchData = isFilteredScope
        ? calculateDashboard(
          state.rows,
          effectiveSales,
          { month: filter.month, year: filter.year, area: 'ALL', advanced: null },
          state.dashboardConfig,
          { officialSources, logPeriode, logs: state.dashboardLogs }
        )
        : data;
      state.lastData = data;
      state.lastBranchData = branchData;

      const sync = state.lastSyncAt
        ? 'Terakhir diperbarui: ' + new Intl.DateTimeFormat('id-ID', {
          timeZone: 'Asia/Jakarta',
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        }).format(state.lastSyncAt) + ' WIB'
        : '—';
      text('dataStatus', DEMO_MODE ? 'Mode Demo · ' + sync : sync);
      const headerSummaryData = (state.tab === 'product' || state.tab === 'market' || state.tab === 'export') ? branchData : data;
      text('periodCount', fmt(headerSummaryData.totals.spk) + ' SPK Resmi · ' + fmt(headerSummaryData.totals.do) + ' DO · ' + fmt(headerSummaryData.activeSales.length) + ' sales');

      $('yearWarning').hidden = data.unverifiedYearRows.length === 0;
      text(
        'yearWarningText',
        fmt(data.unverifiedYearRows.length) + ' SPK tidak memiliki tahun transaksi terverifikasi dan dikecualikan dari total periode ini.'
      );

      setKpis(data);
      renderInsightBanner(data);
      renderAreaPerformance(data);
      renderCumulativeChart(data);
      renderPriorities(data);
      renderTeamPerformance(data);
      renderRadar(data);
      renderTopSales(data);
      renderPeople(data);
      renderProduct(branchData);
      renderPricing(data);
      renderActivity(data);
      renderSpkOsTable(data);
      renderMarketView(branchData);
      updateExportButtons(branchData);
      refreshIcons();
    }

    return {
      currentFilter,
      showEmpty,
      setRadarFilter,
      openTransactionDetail,
      openTransactionList,
      closeDetailDrawer,
      finishDrawerClose,
      renderDrawer,
      renderRadar,
      renderPeople,
      renderProduct,
      renderSpkOsTable,
      updateExportButtons,
      renderDashboard
    };
  }

  App.AdminDashboard = { create: createDashboardUI };
})(window);
