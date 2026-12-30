/**
 * Executive Monitoring (Admin) — Dashboard & Analytical Views Renderer
 * Renders:
 *   - Smart Insight Banner (deterministic rules)
 *   - 4 Main KPI Cards + N-1 Delta Pills + Secondary KPI Strip
 *   - Cumulative Target vs Realisasi Chart (Chart.js) + N-2 / N-1 / N comparison
 *   - Prioritas Tindak Lanjut (Ready-to-DO, Aging > 14d, Leasing, Stock)
 *   - Performa Tim SPV (horizontal red progress bars)
 *   - Outstanding Prioritas table with Aging pills & carry-over tags
 *   - Ranking Sales, Produk & Stok (Log_Unit_Bulanan), Leasing & MSCP, Market Polreg & Kompetitor
 *   - Detail Drawer for transactions, sales, and unverified data audits
 */
(function (global) {
  'use strict';

  const App = (global.App = global.App || {});
  const { DEMO_MODE } = App.Config;
  const {
    $,
    node,
    icon,
    refreshIcons,
    text,
    textValue,
    nameKey,
    readValue,
    fmt,
    pct,
    ratio,
    clampPercent
  } = App.Utils;
  const {
    prettyMonth,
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

  function createDashboardUI(state) {
    function currentFilter() {
      return {
        month: $('filterMonth').value,
        year: $('filterYear').value,
        area: $('filterArea').value,
        advanced: {
          team: $('filterTeam') ? $('filterTeam').value : 'ALL',
          status: $('filterStatusAdv') ? $('filterStatusAdv').value : 'ALL',
          tipe: $('filterTypeAdv') ? $('filterTypeAdv').value : 'ALL',
          leasing: $('filterLeasingAdv') ? $('filterLeasingAdv').value : 'ALL'
        }
      };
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

    function setKpis(data) {
      const { totals: t, pricing: p, comparison: cmp } = data;

      // 1. SPK Resmi (VALID + DO)
      text('kpiSpk', fmt(t.spk));
      if (t.targetSpk !== null) {
        $('kpiTargetSpkWrap').hidden = false;
        text('kpiTargetSpk', fmt(t.targetSpk));
        text('kpiSpkAch', pct(t.spkAch));
        $('spkTrack').style.width = clampPercent(t.spkAch) + '%';
        text('kpiSpkSub', t.targetSpkStatus === 'partial'
          ? 'Target terisi sebagian (' + t.targetSpkConfigured + '/' + t.targetSalesTotal + ' sales)'
          : 'VALID + APPROVE + DO (tidak termasuk Pending)');
      } else {
        $('kpiTargetSpkWrap').hidden = false;
        text('kpiTargetSpk', 'Belum ditetapkan');
        text('kpiSpkAch', '—');
        $('spkTrack').style.width = '0%';
        text('kpiSpkSub', 'Target SPK belum ditetapkan di Log_Sales_Bulanan');
      }
      setDeltaPill('kpiSpkDelta', cmp.spkDeltaPct, '%', cmp.prevLabel, false);

      // 2. Realisasi DO
      text('kpiDo', fmt(t.do));
      if (t.targetDo !== null) {
        $('kpiTargetDoWrap').hidden = false;
        text('kpiTargetDo', fmt(t.targetDo));
        text('kpiDoAch', pct(t.doAch));
        $('doTrack').style.width = clampPercent(t.doAch) + '%';
        text('kpiDoSub', t.targetDoStatus === 'partial'
          ? 'Target DO terisi sebagian (' + t.targetDoConfigured + '/' + t.targetSalesTotal + ' sales)'
          : 'Realisasi DO terhadap target bulanan');
      } else {
        $('kpiTargetDoWrap').hidden = false;
        text('kpiTargetDo', 'Belum ditetapkan');
        text('kpiDoAch', '—');
        $('doTrack').style.width = '0%';
        text('kpiDoSub', 'Target DO belum ditetapkan di Log_Sales_Bulanan');
      }
      setDeltaPill('kpiDoDelta', cmp.doDeltaPct, '%', cmp.prevLabel, false);

      // 3. Outstanding SPK (aktif + carry-over)
      text('kpiPending', fmt(t.os));
      text('kpiValidCount', fmt(t.osValid));
      text('kpiApproveCount', fmt(t.osApprove || 0));
      text('kpiPendingCount', fmt(t.osPending));
      text('kpiCarryOverNote', t.osCarryOver > 0 ? ' · ' + fmt(t.osCarryOver) + ' bawaan' : '');
      setDeltaPill('kpiOsDelta', cmp.osDeltaPct, '%', cmp.prevLabel, true);

      // 4. MSCP ACC (target configurable)
      text('kpiMscp', pct(p.mscp));
      text('kpiMscpDetail', fmt(p.acc) + ' dari ' + fmt(p.credit) + ' DO kredit');
      const badge = $('kpiMscpBadge');
      const targetPct = p.targetPct || 60;
      badge.className = 'badge ' + (p.mscp === null ? 'badge-slate' : p.mscp >= targetPct ? 'badge-green' : p.mscp < targetPct - 20 ? 'badge-red' : 'badge-amber');
      badge.textContent = p.mscp === null ? 'Belum ada kredit' : p.mscp >= targetPct ? 'Target ' + targetPct + '% tercapai' : 'Target ' + targetPct + '%';
      setDeltaPill('kpiMscpDelta', cmp.mscpDeltaPp, ' pp', cmp.prevLabel, false);

      // Secondary KPI Strip
      text('kpiConversion', pct(t.conversion));
      text('kpiGapDo', t.gapDo !== null ? fmt(t.gapDo) + ' unit' : 'Belum ditetapkan');
      text('kpiCancel', fmt(t.cancel));
      if (t.hariKerja !== null) {
        const prod = t.productivityPerDay !== null ? ' · ' + t.productivityPerDay.toFixed(1) + ' DO/hari' : '';
        text('kpiHariKerja', fmt(t.hariKerja) + ' hari' + prod);
      } else {
        text('kpiHariKerja', 'Belum ditetapkan');
      }

      ['kpiSpkButton', 'kpiDoButton', 'kpiOsButton', 'kpiMscpButton'].forEach(id => {
        if ($(id)) $(id).disabled = false;
      });
    }

    function renderInsightBanner(data) {
      const summary = $('insightSummary');
      if (!summary) return;
      if (data.insights && data.insights.length) {
        summary.textContent = data.insights.slice(0, 3).join(' · ');
      } else {
        summary.textContent = 'Seluruh indikator utama berada pada jalur normal.';
      }
    }

    function renderCumulativeChart(data) {
      const canvas = $('cumulativeChart');
      const legend = $('cumLegend');
      const note = $('cumChartNote');
      const strip = $('periodComparisonStrip');
      if (!canvas) return;

      if (state.cumChart) {
        state.cumChart.destroy();
        state.cumChart = null;
      }

      const cum = data.cumulative;
      const datasets = [];
      const legendItems = [];

      if (cum.targetDo) {
        datasets.push({
          label: 'Target DO (' + fmt(data.totals.targetDo) + ' unit)',
          data: cum.targetDo,
          borderColor: '#0F172A',
          borderDash: [6, 5],
          borderWidth: 2,
          pointRadius: 0,
          tension: 0.1
        });
        legendItems.push({ color: '#0F172A', dashed: true, text: 'Target DO (' + fmt(data.totals.targetDo) + ')' });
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
        legendItems.push({ color: '#B91C1C', dashed: false, text: 'Realisasi DO (' + fmt(data.totals.do) + ')' });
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
        legendItems.push({ color: '#B91C1C', dashed: false, text: 'SPK Resmi Kumulatif (' + fmt(data.totals.spk) + ')' });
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
        const isDark = document.body.classList.contains('dark-mode');
        state.cumChart = new global.Chart(canvas, {
          type: 'line',
          data: { labels: cum.days, datasets },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: { legend: { display: false } },
            scales: {
              x: {
                title: { display: true, text: 'Tanggal (' + prettyMonth(data.filter.month) + ' ' + data.filter.year + ')', color: '#64748B', font: { size: 11 } },
                ticks: { color: '#64748B', font: { size: 10 }, maxTicksLimit: 12 },
                grid: { display: false }
              },
              y: {
                beginAtZero: true,
                ticks: { precision: 0, color: '#64748B', font: { size: 10 } },
                grid: { color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)' }
              }
            }
          }
        });
      }

      if (note) {
        const notes = [];
        if (cum.doDateNote) notes.push(cum.doDateNote);
        if (!cum.targetDo) notes.push('Garis Target DO akan muncul setelah target diisi pada Log_Sales_Bulanan.');
        note.textContent = notes.join(' ');
      }

      // Perbandingan N-2, N-1, N
      if (strip && data.comparison) {
        strip.replaceChildren(...data.comparison.periods.map((p, idx) => {
          const cell = node('div', 'comp-cell' + (idx === 2 ? ' is-current' : ''));
          cell.append(
            node('div', 'comp-period', p.label + (idx === 2 ? ' (Aktif)' : '')),
            node('div', 'comp-values', p.hasData
              ? fmt(p.spk) + ' SPK · ' + fmt(p.do) + ' DO' + (p.mscp !== null ? ' · ' + pct(p.mscp) : '')
              : 'Data belum tersedia')
          );
          return cell;
        }));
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
          onClick: btn => openTransactionList('Siap DO (VALID + APPROVE + READY)', r.items.filter(i => i.readyToDo).map(i => i.row), null, btn)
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
        note.textContent = r.historicalSnapshotNote || (r.other > 0 ? fmt(r.other) + ' transaksi O/S kategori Dokumen / Follow-up lainnya.' : '');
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

    function agingBadge(days, threshold) {
      if (days === null) return node('span', 'aging-pill', '—');
      const cls = days > threshold ? 'is-critical' : days >= Math.floor(threshold / 2) ? 'is-warning' : '';
      return node('span', 'aging-pill ' + cls, fmt(days) + ' hari');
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

        tr.append(custTd, tableText(salesOf(row)), tableText(typeOf(row)), issueTd, agingTd);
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
      const top = data.people.slice().sort((a, b) => b.do - a.do || b.spk - a.spk).slice(0, 6);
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
        btn.addEventListener('click', () => {
          const rows = data.rows.filter(r => nameKey(salesOf(r)) === nameKey(item.nama));
          openTransactionList('Transaksi ' + item.nama, rows, null, btn);
        });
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

    function renderPricing(data) {
      const p = data.pricing;
      const bar = $('pricingBar');
      const list = $('pricingRows');
      if (!bar || !list) return;

      const breakdown = [
        { label: 'ACC', count: p.acc, color: '#B91C1C' },
        { label: 'Non-ACC (kredit)', count: p.nonacc, color: '#64748B' },
        { label: 'Cash', count: p.cash, color: '#CBD5E1' }
      ];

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

      text('pricingNote', 'MSCP ACC = ' + fmt(p.acc) + ' / ' + fmt(p.credit) + ' DO kredit = ' + pct(p.mscp) + ' (CASH tidak termasuk denominator).');

      // Render detailed leasing view table
      const detailBody = $('leasingDetailBody');
      if (detailBody) {
        if (!p.breakdown.length) {
          showEmpty(detailBody, 4, 'Belum ada realisasi DO pada periode aktif.');
        } else {
          detailBody.replaceChildren(...p.breakdown.map(b => {
            const tr = node('tr');
            const catLabel = b.cls === 'acc' ? 'ACC (Kredit)' : b.cls === 'nonacc' ? 'Non-ACC (Kredit)' : b.cls === 'cash' ? 'Cash' : 'Belum terisi';
            tr.append(
              tableText(b.label),
              tableText(catLabel),
              tableText(fmt(b.count), 'num'),
              tableText(pct(ratio(b.count, data.totals.do)), 'num')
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
          ? fmt(data.unverifiedSourceRows.length) + ' SPK memiliki Sumber Prospek di luar daftar Master_Data (tidak diubah otomatis).'
          : 'Seluruh Sumber Prospek sesuai daftar resmi Master_Data.'
      );
    }

    function renderPeople(data) {
      const head = $('peopleTableHead');
      const body = $('peopleTableBody');
      const foot = $('peopleTableFoot');
      if (!head || !body) return;

      head.querySelectorAll('[data-sort]').forEach(th => {
        const active = th.dataset.sort === state.sort.key;
        th.setAttribute('aria-sort', active ? (state.sort.direction === 1 ? 'ascending' : 'descending') : 'none');
        th.querySelector('.sort-indicator').textContent = active ? (state.sort.direction === 1 ? '↑' : '↓') : '↕';
      });

      if (!data.people.length) {
        showEmpty(body, 7, 'Tidak ada sales pada filter aktif.');
        if (foot) foot.replaceChildren();
        return;
      }

      const frag = document.createDocumentFragment();
      sortPeople(data.people, state.sort).forEach(item => {
        const tr = node('tr');
        const tdName = node('td');
        const btn = node('button', 'customer-link', item.nama);
        btn.type = 'button';
        btn.addEventListener('click', () => {
          const rows = data.rows.filter(r => nameKey(salesOf(r)) === nameKey(item.nama));
          openTransactionList('Transaksi ' + item.nama, rows, null, btn);
        });
        if (item.risk) btn.append(node('span', 'risk-dot'));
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

        tr.append(
          tdName,
          tableText(item.team),
          tableText(item.area),
          tableText(fmt(item.spk), 'num'),
          tableText(fmt(item.do), 'num'),
          tableText(item.targetDoDisplay !== null ? fmt(item.targetDoDisplay) : 'Belum ditetapkan', 'num'),
          achTd
        );
        frag.append(tr);
      });
      body.replaceChildren(frag);

      if (foot) {
        const totalRow = node('tr');
        const lbl = node('td', '', 'Total');
        lbl.colSpan = 3;
        totalRow.append(
          lbl,
          tableText(fmt(data.totals.spk), 'num'),
          tableText(fmt(data.totals.do), 'num'),
          tableText(data.totals.targetDo !== null ? fmt(data.totals.targetDo) : 'Belum ditetapkan', 'num'),
          tableText(data.totals.doAch !== null ? pct(data.totals.doAch) : '—', 'num')
        );
        foot.replaceChildren(totalRow);
      }
    }

    function renderProduct(data) {
      renderBarList($('miniProductBars'), data.product.slice(0, 6));

      const items = data.product;
      const box = $('productChartBox');
      const fallback = $('productFallback');
      if (state.chart) {
        state.chart.destroy();
        state.chart = null;
      }
      renderBarList(fallback, items);
      if (fallback) fallback.hidden = false;
      if (box) box.hidden = true;

      if (items.length && box && typeof global.Chart === 'function' && state.tab === 'product') {
        box.hidden = false;
        box.style.height = Math.max(180, 32 * items.length + 24) + 'px';
        state.chart = new global.Chart($('productChart'), {
          type: 'bar',
          data: {
            labels: items.map(i => i.label),
            datasets: [
              { label: 'SPK Resmi', data: items.map(i => i.spk), backgroundColor: '#64748B', maxBarThickness: 12 },
              { label: 'DO', data: items.map(i => i.do), backgroundColor: '#B91C1C', maxBarThickness: 12 }
            ]
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { x: { beginAtZero: true, ticks: { precision: 0 } } }
          }
        });
        if (fallback) fallback.hidden = true;
      }

      text('productNote', items.length ? fmt(items.length) + ' tipe tercatat · ' + fmt(data.totals.spk) + ' SPK Resmi / ' + fmt(data.totals.do) + ' DO.' : 'Belum ada transaksi pada filter ini.');

      // Log_Unit_Bulanan table
      const unitBody = $('productUnitBody');
      const units = (state.dashboardLogs && Array.isArray(state.dashboardLogs.unit)) ? state.dashboardLogs.unit : [];
      if (unitBody) {
        if (!units.length) {
          showEmpty(unitBody, 8, 'Belum ada data Log_Unit_Bulanan untuk periode ini. Isi melalui menu Input Log Bulanan.');
        } else {
          unitBody.replaceChildren(...units.map(u => {
            const tr = node('tr');
            tr.append(
              tableText(u.TIPE_MOBIL),
              tableText(fmt(u.STOCK_AWAL), 'num'),
              tableText(fmt(u.STOCK_NIK_LAMA), 'num'),
              tableText(fmt(u.RRN), 'num'),
              tableText(fmt(u.ALOKASI), 'num'),
              tableText(fmt(u.PLAN_SPK), 'num'),
              tableText(fmt(u.FAKPOL), 'num'),
              tableText(fmt(u.HOT_PROSPEK), 'num')
            );
            return tr;
          }));
        }
      }
    }

    function renderSpkOsTable(data) {
      const body = $('spkOsTableBody');
      if (!body) return;
      const q = nameKey($('spkOsSearch') ? $('spkOsSearch').value : '');
      const salesLookup = new Map(data.activeSales.map(s => [nameKey(s.nama), s]));

      // Gabungkan transaksi periode terpilih + carry-over outstanding tanpa duplikasi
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
        combined.push({ row, isCarryOver: false, agingDays: null, label: statusOf(row) === 'DO' ? 'Selesai DO' : 'Batal', badgeClass: statusOf(row) === 'DO' ? 'badge-green' : 'badge-slate' });
      });

      const filtered = combined.filter(item => {
        if (!q) return true;
        const r = item.row;
        return [customerOf(r), salesOf(r), typeOf(r), leasingOf(r), statusOf(r)].map(nameKey).join(' ').includes(q);
      });

      if (!filtered.length) {
        showEmpty(body, 7, 'Tidak ada transaksi yang cocok.');
        return;
      }

      const frag = document.createDocumentFragment();
      filtered.forEach(item => {
        const r = item.row;
        const tr = node('tr');
        const tdCust = node('td');
        const btn = node('button', 'customer-link', customerOf(r) || '—');
        btn.type = 'button';
        btn.addEventListener('click', () => openTransactionDetail(r, btn));
        tdCust.append(btn);

        const tdSales = node('td');
        tdSales.append(node('div', 'cell-primary', salesOf(r) || '—'), node('div', 'cell-secondary', rowTeam(r, salesLookup) || '—'));

        const tdUnit = node('td');
        tdUnit.append(node('div', '', typeOf(r)), node('div', 'cell-secondary', leasingOf(r) || '—'));

        const tdPeriod = node('td');
        tdPeriod.textContent = prettyMonth(rowMonth(r)) + ' ' + rowYear(r);
        if (item.isCarryOver) tdPeriod.append(node('div', 'cell-secondary', 'Carry-over'));

        const tdSt = node('td');
        tdSt.append(statusBadge(statusOf(r)));

        const tdIssue = node('td');
        tdIssue.append(node('span', 'badge ' + item.badgeClass, item.label));

        const tdAging = node('td', 'num');
        tdAging.append(agingBadge(item.agingDays, data.radar.agingThreshold));

        tr.append(tdCust, tdSales, tdUnit, tdPeriod, tdSt, tdIssue, tdAging);
        frag.append(tr);
      });
      body.replaceChildren(frag);
    }

    function renderMarketView() {
      const mBody = $('marketTableBody');
      const cBody = $('competitorTableBody');
      const logs = state.dashboardLogs || {};
      const market = Array.isArray(logs.market) ? logs.market : [];
      const comp = Array.isArray(logs.kompetitor) ? logs.kompetitor : [];

      if (mBody) {
        if (!market.length) {
          showEmpty(mBody, 5, 'Belum ada data Log_Market untuk periode ini. Isi melalui menu Input Log Bulanan.');
        } else {
          mBody.replaceChildren(...market.map(m => {
            const share = ratio(Number(m.MARKET_DAIHATSU || 0), Number(m.TOTAL_MARKET || 0));
            const tr = node('tr');
            tr.append(
              tableText(m.TIPE_MOBIL),
              tableText(m.TOTAL_MARKET !== '' ? fmt(m.TOTAL_MARKET) : '—', 'num'),
              tableText(m.MARKET_DAIHATSU !== '' ? fmt(m.MARKET_DAIHATSU) : '—', 'num'),
              tableText(m.TIPE_MOBIL === 'NON-DAIHATSU' ? '—' : pct(share), 'num'),
              tableText(m.RANK !== '' ? '#' + m.RANK : '—', 'num')
            );
            return tr;
          }));
        }
      }

      if (cBody) {
        if (!comp.length) {
          showEmpty(cBody, 3, 'Belum ada data Log_Kompetitor untuk periode ini.');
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
       Detail Drawer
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

    function updateExportButtons() {
      const ready = DEMO_MODE ? state.masterReady && state.rowsReady && !state.rowsLoading : state.masterReady;
      if ($('downloadMonitoring')) $('downloadMonitoring').disabled = !ready || state.exporting.has('monitoring');
      if ($('downloadOsr')) $('downloadOsr').disabled = !ready || state.exporting.has('osr');
      const f = currentFilter();
      text('exportPeriodText', prettyMonth(f.month) + ' ' + f.year);
    }

    function renderDashboard() {
      const filter = currentFilter();
      text('periodLabel', prettyMonth(filter.month) + ' ' + filter.year + ' · DSO Lampung Ahmad Yani (D660)');
      if ($('demoModeBadge')) $('demoModeBadge').hidden = !DEMO_MODE;
      $('dashboardError').hidden = !state.rowsError;
      text('dashboardErrorText', state.rowsError);
      updateExportButtons();

      const loading = state.masterLoading || state.rowsLoading;
      if ($('dashboardSkeleton')) $('dashboardSkeleton').hidden = !loading;
      if ($('dashboardContent')) $('dashboardContent').hidden = loading;

      if (loading) {
        text('dataStatus', 'Memuat data…');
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
      state.lastData = data;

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
      text('periodCount', fmt(data.totals.spk) + ' SPK Resmi · ' + fmt(data.totals.do) + ' DO · ' + fmt(data.activeSales.length) + ' sales');

      $('yearWarning').hidden = data.unverifiedYearRows.length === 0;
      text(
        'yearWarningText',
        fmt(data.unverifiedYearRows.length) + ' SPK tidak memiliki tahun transaksi terverifikasi dan dikecualikan dari total periode ini.'
      );

      setKpis(data);
      renderInsightBanner(data);
      renderCumulativeChart(data);
      renderPriorities(data);
      renderTeamPerformance(data);
      renderRadar(data);
      renderTopSales(data);
      renderPeople(data);
      renderProduct(data);
      renderPricing(data);
      renderActivity(data);
      renderSpkOsTable(data);
      renderMarketView();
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
