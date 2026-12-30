/**
 * Admin Dashboard UI renderer:
 * KPI cards, Executive Priority actions, Outstanding SPK radar, Detail Drawer,
 * Sales performance table, Product Chart.js bar chart, Leasing composition, and Prospect sources.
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
    salesOf,
    customerOf,
    statusOf,
    typeOf,
    leasingOf,
    rowArea,
    calculateDashboard,
    sortPeople
  } = App.AdminAnalytics;

  function createDashboardUI(state) {
    function currentFilter() {
      return {
        month: $('filterMonth').value,
        year: $('filterYear').value,
        area: $('filterArea').value
      };
    }

    function showEmpty(tbody, colspan, message) {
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
      const style = { PENDING: 'badge-amber', VALID: 'badge-blue', DO: 'badge-green', CANCEL: 'badge-slate' };
      return node('span', 'badge ' + (style[status] || 'badge-slate'), status || '—');
    }

    function setKpis(data) {
      const { totals: t, pricing: p } = data;
      text('kpiSpk', fmt(t.spk));
      text('kpiTargetSpk', fmt(t.targetSpk));
      text('kpiSpkAch', pct(t.spkAch));
      text('kpiDo', fmt(t.do));
      text('kpiTargetDo', fmt(t.targetDo));
      text('kpiDoAch', pct(t.doAch));
      text('kpiConversion', pct(t.conversion));
      text('kpiPending', fmt(t.os));
      text('kpiPendingCount', fmt(t.pending));
      text('kpiValidCount', fmt(t.valid));
      text('kpiPendingNote', t.spk ? pct(ratio(t.os, t.spk)) + ' dari total SPK' : 'SPK belum DO');
      text('kpiMscp', pct(p.mscp));
      text('kpiMscpDetail', fmt(p.acc) + ' dari ' + fmt(p.credit) + ' kredit');
      $('spkTrack').style.width = clampPercent(t.spkAch) + '%';
      $('doTrack').style.width = clampPercent(t.doAch) + '%';

      const badge = $('kpiMscpBadge');
      badge.className = 'badge ' + (p.mscp === null ? 'badge-slate' : p.mscp >= 60 ? 'badge-green' : p.mscp < 40 ? 'badge-red' : 'badge-amber');
      badge.textContent = p.mscp === null ? 'Belum ada kredit' : p.mscp >= 60 ? 'Target 60% tercapai' : 'Di bawah target 60%';

      ['kpiSpkButton', 'kpiDoButton', 'kpiOsButton', 'kpiMscpButton'].forEach(id => {
        $(id).disabled = false;
      });
    }

    function actionItem(title, description, count, action) {
      const button = node('button', 'action-item');
      button.type = 'button';
      button.title = 'Lihat detail ' + title;
      const copy = node('span', 'action-copy');
      copy.append(node('span', 'action-title', title), node('span', 'action-description', description));
      const countEl = node('span', 'action-count', fmt(count));
      const arrow = node('span', 'action-arrow');
      arrow.append(icon('arrow-right'));
      button.append(copy, countEl, arrow);
      button.addEventListener('click', () => action(button));
      return button;
    }

    function renderAnalysis(data) {
      const list = $('analysisList');
      const lead = $('analysisLead');
      const brief = $('analysisBrief');
      list.replaceChildren();
      lead.replaceChildren();
      brief.replaceChildren();

      const t = data.totals;
      const p = data.pricing;
      const radar = data.radar;
      const gap = Math.max(0, t.targetDo - t.do);

      if (t.targetDo > 0 && gap > 0) {
        lead.append(node('strong', '', fmt(gap) + ' DO lagi'), document.createTextNode(' untuk mencapai target.'));
      } else if (t.targetDo > 0) {
        lead.append(node('strong', '', 'Target DO telah tercapai.'), document.createTextNode(' Realisasi ' + fmt(t.do) + ' unit.'));
      } else {
        lead.append(node('strong', '', fmt(t.do) + ' DO tercatat.'), document.createTextNode(' Target belum tersedia.'));
      }

      const leasingDescription = radar.leasing ? 'SPK dalam proses survey atau keputusan leasing.' : 'Tidak ada kendala leasing yang terdeteksi.';
      const stockDescription = radar.stock ? 'SPK menunggu ketersediaan atau alokasi unit.' : 'Tidak ada kendala stok yang terdeteksi.';
      const zeroDescription = data.zeroDo.length ? 'Evaluasi dan coaching sales belum merealisasi DO.' : 'Tidak ada sales master dengan 0 DO.';

      list.append(
        actionItem('Leasing / Survey', leasingDescription, radar.leasing, () => setRadarFilter('leasing', true, true)),
        actionItem('Stok / Inden', stockDescription, radar.stock, () => setRadarFilter('stock', true, true)),
        actionItem('Sales tanpa DO', zeroDescription, data.zeroDo.length, button => openZeroDo(button))
      );

      const best = data.sources.find(item => item.label !== 'TIDAK TERISI');
      if (best) {
        brief.append(node('strong', '', 'Channel terproduktif: '), document.createTextNode(best.label + ' · ' + fmt(best.do) + ' DO / ' + fmt(best.spk) + ' SPK.'));
      } else {
        brief.append(document.createTextNode('Belum ada sumber prospek yang tercatat.'));
      }
      if (p.mscp !== null && p.mscp < 60) brief.append(document.createTextNode(' MSCP ACC di bawah 60%.'));
      if (radar.other > 0) brief.append(document.createTextNode(' ' + fmt(radar.other) + ' SPK O/S memerlukan identifikasi kendala lain.'));
      brief.hidden = false;
    }

    function setRadarFilter(filter, expand = false, moveFocus = false) {
      if (!['all', 'leasing', 'stock'].includes(filter)) return;
      state.radarFilter = filter;
      state.radarExpanded = expand;
      if (state.lastData) renderRadar(state.lastData);
      if (moveFocus) {
        const id = filter === 'leasing' ? 'radarLeasingFilter' : filter === 'stock' ? 'radarStockFilter' : 'radarAll';
        $(id).focus();
        if (global.innerWidth < 768 && typeof $('radarPanel').scrollIntoView === 'function') {
          $('radarPanel').scrollIntoView({ block: 'nearest' });
        }
      }
    }

    function issueLabel(item) {
      if (item.leasing && item.stock) return { label: 'Leasing + stok', style: 'badge-amber' };
      if (item.leasing) {
        if (/SURVE[YI]/.test(item.process)) return { label: 'Survey', style: 'badge-amber' };
        if (/DOKUMEN|PENGAJUAN|VERIFIKASI/.test(item.process)) return { label: 'Dokumen / pengajuan', style: 'badge-amber' };
        return { label: 'Proses kredit', style: 'badge-amber' };
      }
      if (item.stock) return { label: 'Inden / stok', style: 'badge-slate' };
      return { label: 'Follow-up', style: 'badge-blue' };
    }

    function updateRadarFilters() {
      [['radarAll', 'all'], ['radarLeasingFilter', 'leasing'], ['radarStockFilter', 'stock']].forEach(([id, key]) => {
        $(id).setAttribute('aria-pressed', String(state.radarFilter === key));
      });
    }

    function renderRadar(data) {
      const radar = data.radar;
      text('radarTotal', fmt(radar.total));
      text('radarLeasing', fmt(radar.leasing));
      text('radarStock', fmt(radar.stock));
      updateRadarFilters();
      ['radarAll', 'radarLeasingFilter', 'radarStockFilter'].forEach(id => {
        $(id).disabled = false;
      });

      const filtered = radar.items.filter(item => state.radarFilter === 'all' || item[state.radarFilter]);
      if (!filtered.length) {
        showEmpty($('radarTableBody'), 6, state.radarFilter === 'all' ? 'Tidak ada SPK outstanding.' : 'Tidak ada SPK dengan kendala ini.');
        text('radarCount', fmt(0) + ' transaksi');
        $('radarToggle').hidden = true;
        return;
      }

      const items = state.radarExpanded ? filtered : filtered.slice(0, 3);
      const fragment = document.createDocumentFragment();
      items.forEach(item => {
        const row = item.row;
        const tr = node('tr');
        const customer = node('td');
        const name = node('button', 'customer-link', customerOf(row) || '—');
        name.type = 'button';
        name.setAttribute('aria-label', 'Lihat detail ' + (customerOf(row) || 'SPK'));

        const category = issueLabel(item);
        const issue = node('td');
        issue.append(node('span', 'badge ' + category.style, category.label), node('div', 'cell-secondary', statusOf(row) || '—'));

        const info = tableText(readValue(row, 'infoTerakhir'));
        const action = node('td');
        const arrow = node('button', 'row-arrow');
        arrow.type = 'button';
        arrow.title = 'Detail SPK';
        arrow.setAttribute('aria-label', 'Detail SPK ' + (customerOf(row) || ''));
        arrow.append(icon('arrow-right'));
        action.append(arrow);

        name.addEventListener('click', event => {
          event.stopPropagation();
          openTransactionDetail(row, name);
        });
        arrow.addEventListener('click', event => {
          event.stopPropagation();
          openTransactionDetail(row, arrow);
        });
        tr.addEventListener('click', () => openTransactionDetail(row, name));

        customer.append(name);
        tr.append(customer, tableText(salesOf(row)), tableText(typeOf(row)), issue, info, action);
        fragment.append(tr);
      });

      $('radarTableBody').replaceChildren(fragment);
      const suffix = state.radarFilter === 'all' && radar.both > 0 ? ' · ' + fmt(radar.both) + ' kendala ganda' : '';
      text('radarCount', fmt(items.length) + ' dari ' + fmt(filtered.length) + ' SPK' + suffix);

      const toggle = $('radarToggle');
      toggle.hidden = filtered.length <= 3;
      toggle.replaceChildren(
        node('span', '', state.radarExpanded ? 'Ringkas daftar' : 'Lihat semua ' + fmt(filtered.length) + ' SPK'),
        icon(state.radarExpanded ? 'chevron-up' : 'arrow-right')
      );
      refreshIcons();
    }

    function drawerContext() {
      const filter = currentFilter();
      return prettyMonth(filter.month) + ' ' + filter.year + ' · ' + (filter.area === 'ALL' ? 'Semua Area' : filter.area);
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
      if (trigger && trigger.isConnected !== false && typeof trigger.focus === 'function') {
        trigger.focus();
      }
    }

    function openTransactionDetail(row, trigger = null, push = false) {
      openDrawer({
        type: 'transaction',
        title: customerOf(row) || 'Detail SPK',
        subtitle: 'Detail transaksi · ' + (textValue(readValue(row, 'idSpk', 'id', 'nomorSpk')) || drawerContext()),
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

    function openZeroDo(trigger) {
      if (!state.lastData) return;
      openDrawer({
        type: 'sales',
        title: 'Sales tanpa DO',
        subtitle: fmt(state.lastData.zeroDo.length) + ' sales · ' + drawerContext(),
        people: state.lastData.zeroDo
      }, trigger);
    }

    function addDefinition(section, label, value) {
      const item = node('div');
      item.append(node('dt', '', label), node('dd', '', textValue(value) || '—'));
      section.append(item);
    }

    function drawerSection(title) {
      const section = node('section', 'drawer-section');
      section.append(node('h3', '', title));
      return section;
    }

    function renderTransactionDetail(body, row) {
      const salesLookup = new Map(state.salesList.map(item => [nameKey(item.nama), item]));

      const overview = drawerSection('Data customer & SPK');
      const overviewGrid = node('dl', 'drawer-definition');
      [
        ['Nama customer', customerOf(row)],
        ['Tanggal SPK', readValue(row, 'tgl', 'tanggal', 'tglSpk', 'tanggalSpk')],
        ['Bulan', readValue(row, 'bulan')],
        ['Tahun', rowYear(row)],
        ['Sales', salesOf(row)],
        ['Team / SF', readValue(row, 'sf', 'team')],
        ['Area / SSP', rowArea(row, salesLookup)],
        ['Cabang', readValue(row, 'cabang')],
        ['Sumber prospek', readValue(row, 'sumberProspek')],
        ['Pekerjaan', readValue(row, 'pekerjaan')]
      ].forEach(([label, value]) => addDefinition(overviewGrid, label, value));
      overview.append(overviewGrid);

      const unit = drawerSection('Unit & pembayaran');
      const unitGrid = node('dl', 'drawer-definition');
      [
        ['Tipe', typeOf(row)],
        ['Varian', readValue(row, 'varian')],
        ['Warna', readValue(row, 'warna')],
        ['NIK / tahun unit', readValue(row, 'nik')],
        ['Leasing', leasingOf(row)],
        ['DP', readValue(row, 'dp')],
        ['DP disetujui', readValue(row, 'dpDisetujui')],
        ['DO via', readValue(row, 'doVia')]
      ].forEach(([label, value]) => addDefinition(unitGrid, label, value));
      unit.append(unitGrid);

      const progress = drawerSection('Progress & rencana DO');
      const progressGrid = node('dl', 'drawer-definition');
      [
        ['Status SPK', statusOf(row)],
        ['Proses', readValue(row, 'proses')],
        ['Status unit', readValue(row, 'statusUnit')],
        ['Tanggal approve', readValue(row, 'tglApprove')],
        ['Plan DO', readValue(row, 'planDo')]
      ].forEach(([label, value]) => addDefinition(progressGrid, label, value));
      progress.append(progressGrid);

      const latest = drawerSection('Info terakhir');
      latest.append(node('p', 'drawer-notes', textValue(readValue(row, 'infoTerakhir')) || 'Belum ada info terakhir.'));

      const notes = drawerSection('Keterangan');
      notes.append(node('p', 'drawer-notes', textValue(readValue(row, 'keterangan')) || '—'));

      body.append(overview, unit, progress, latest, notes);
    }

    function renderDrawerTransactions(container, rows) {
      container.replaceChildren();
      if (!rows.length) {
        container.append(node('div', 'empty-chart', 'Tidak ada transaksi sesuai pilihan.'));
        return;
      }
      const frag = document.createDocumentFragment();
      rows.forEach(row => {
        const entry = node('button', 'drawer-list-row');
        entry.type = 'button';
        const copy = node('span', 'drawer-list-copy');
        copy.append(
          node('strong', '', customerOf(row) || 'Customer tidak terisi'),
          node('small', '', [salesOf(row), typeOf(row), leasingOf(row)].filter(Boolean).join(' · '))
        );
        const end = node('span', 'drawer-list-end');
        end.append(statusBadge(statusOf(row)), icon('chevron-right'));
        entry.append(copy, end);
        entry.addEventListener('click', () => openTransactionDetail(row, entry, true));
        frag.append(entry);
      });
      container.append(frag);
      refreshIcons();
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
        renderTransactionDetail(body, view.row);
      } else if (view.type === 'transactions') {
        const search = node('input', 'field-control');
        search.type = 'search';
        search.placeholder = 'Cari customer, sales, tipe, atau leasing';
        search.setAttribute('aria-label', 'Cari transaksi');
        const container = node('div', 'drawer-list');
        body.append(search, container);
        search.addEventListener('input', () => {
          const q = nameKey(search.value);
          const filtered = view.rows.filter(row =>
            [customerOf(row), salesOf(row), typeOf(row), leasingOf(row), statusOf(row)].map(nameKey).join(' ').includes(q)
          );
          renderDrawerTransactions(container, filtered);
        });
        renderDrawerTransactions(container, view.rows);
      } else if (view.type === 'sales') {
        if (!view.people.length) {
          body.append(node('div', 'empty-chart', 'Semua sales terdaftar telah mencatat DO atau tidak ada sales pada filter aktif.'));
        } else {
          view.people.forEach(item => {
            const entry = node('button', 'drawer-list-row');
            entry.type = 'button';
            const copy = node('span', 'drawer-list-copy');
            copy.append(
              node('strong', '', item.nama),
              node('small', '', [item.team, item.area, fmt(item.spk) + ' SPK'].filter(Boolean).join(' · '))
            );
            const end = node('span', 'drawer-list-end');
            end.append(node('span', 'badge badge-red', fmt(item.do) + ' / ' + fmt(item.targetDo) + ' DO'), icon('chevron-right'));
            entry.append(copy, end);
            entry.addEventListener('click', () => {
              const rows = state.lastData ? state.lastData.rows.filter(row => nameKey(salesOf(row)) === nameKey(item.nama)) : [];
              openTransactionList('SPK ' + item.nama, rows, fmt(rows.length) + ' transaksi · ' + drawerContext(), entry, true);
            });
            body.append(entry);
          });
        }
      }
      refreshIcons();
    }

    function renderPeople(data) {
      const head = $('peopleTableHead');
      head.querySelectorAll('[data-sort]').forEach(th => {
        const active = th.dataset.sort === state.sort.key;
        th.setAttribute('aria-sort', active ? (state.sort.direction === 1 ? 'ascending' : 'descending') : 'none');
        th.querySelector('.sort-indicator').textContent = active ? (state.sort.direction === 1 ? '↑' : '↓') : '↕';
      });

      const body = $('peopleTableBody');
      const foot = $('peopleTableFoot');
      if (!data.people.length) {
        showEmpty(body, 7, 'Tidak ada sales dalam area aktif.');
        foot.replaceChildren();
        return;
      }

      const fragment = document.createDocumentFragment();
      sortPeople(data.people, state.sort).forEach(item => {
        const tr = node('tr');
        const name = node('td');
        const primary = node('button', 'customer-link', item.nama);
        primary.type = 'button';
        primary.setAttribute('aria-label', 'Lihat transaksi ' + item.nama);
        primary.addEventListener('click', () => {
          const rows = data.rows.filter(row => nameKey(salesOf(row)) === nameKey(item.nama));
          openTransactionList('SPK ' + item.nama, rows, fmt(rows.length) + ' transaksi · ' + drawerContext(), primary);
        });
        if (item.risk) {
          const dot = node('span', 'risk-dot');
          dot.title = 'Perlu perhatian';
          dot.setAttribute('aria-label', 'Perlu perhatian');
          primary.append(dot);
        }
        name.append(primary);
        if (!item.inMaster) name.append(node('div', 'cell-secondary', 'Tidak ada di master area aktif'));

        const achCell = node('td', 'ach-box');
        const inline = node('div', 'ach-inline');
        const track = node('div', 'ach-track');
        const bar = node('span', item.risk ? 'is-risk' : '');
        bar.style.width = clampPercent(item.ach) + '%';
        track.append(bar);
        inline.append(track, node('div', 'ach-value' + (item.risk ? ' is-risk' : ''), pct(item.ach)));
        achCell.append(inline);

        tr.append(
          name,
          tableText(item.team),
          tableText(item.area),
          tableText(fmt(item.spk), 'num'),
          tableText(fmt(item.do), 'num'),
          tableText(fmt(item.targetDo), 'num'),
          achCell
        );
        fragment.append(tr);
      });

      body.replaceChildren(fragment);
      const totalRow = node('tr');
      const label = node('td', '', 'Total area aktif');
      label.colSpan = 3;
      totalRow.append(
        label,
        tableText(fmt(data.totals.spk), 'num'),
        tableText(fmt(data.totals.do), 'num'),
        tableText(fmt(data.totals.targetDo), 'num'),
        tableText(pct(data.totals.doAch), 'num')
      );
      foot.replaceChildren(totalRow);
    }

    function renderBarList(target, items, activity = false) {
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
          track.append(bar);
          track.setAttribute('aria-hidden', 'true');
          row.append(node('span', 'bar-label', item.label), track, node('span', 'bar-values', fmt(item.spk) + ' SPK · ' + fmt(item.do) + ' DO'));
          target.append(row);
        } else {
          const row = node('div', 'product-fallback-row');
          const pairs = node('div', 'product-pairs');
          [[item.spk, '#94A3B8', 'SPK'], [item.do, '#B91C1C', 'DO']].forEach(([value, color, label]) => {
            const pair = node('div', 'product-pair');
            const track = node('div', 'product-pair-track');
            const bar = node('span');
            bar.style.width = (value / max) * 100 + '%';
            bar.style.background = color;
            track.append(bar);
            pair.append(track, node('span', 'bar-value', fmt(value)));
            pair.setAttribute('aria-label', label + ': ' + fmt(value));
            pairs.append(pair);
          });
          row.append(node('span', 'bar-label', item.label), pairs);
          target.append(row);
        }
      });
    }

    function renderProduct(data) {
      const items = data.product;
      const box = $('productChartBox');
      const fallback = $('productFallback');
      if (state.chart) {
        state.chart.destroy();
        state.chart = null;
      }
      renderBarList(fallback, items);
      fallback.hidden = false;
      box.hidden = true;

      if (items.length && typeof global.Chart === 'function' && state.tab === 'dashboard') {
        try {
          box.hidden = false;
          box.style.height = Math.max(164, 29 * items.length + 18) + 'px';
          const max = Math.max(1, ...items.map(item => item.spk));
          const labelPlugin = {
            id: 'd660BarValues',
            afterDatasetsDraw(chart) {
              const ctx = chart.ctx;
              ctx.save();
              ctx.font = '11px Inter, system-ui, sans-serif';
              ctx.textBaseline = 'middle';
              ctx.fillStyle = '#475569';
              chart.data.datasets.forEach((dataset, index) => {
                chart.getDatasetMeta(index).data.forEach((element, i) => {
                  ctx.fillText(String(dataset.data[i]), element.x + 5, element.y);
                });
              });
              ctx.restore();
            }
          };

          state.chart = new global.Chart($('productChart'), {
            type: 'bar',
            data: {
              labels: items.map(i => i.label),
              datasets: [
                { label: 'SPK', data: items.map(i => i.spk), backgroundColor: '#94A3B8', borderWidth: 0, borderRadius: 1, maxBarThickness: 9 },
                { label: 'DO', data: items.map(i => i.do), backgroundColor: '#B91C1C', borderWidth: 0, borderRadius: 1, maxBarThickness: 9 }
              ]
            },
            options: {
              indexAxis: 'y',
              responsive: true,
              maintainAspectRatio: false,
              animation: false,
              normalized: true,
              layout: { padding: { right: 20 } },
              onClick: (event, elements) => {
                if (elements.length) {
                  const picked = items[elements[0].index];
                  const rows = data.rows.filter(row => typeOf(row) === picked.label);
                  openTransactionList('Tipe ' + picked.label, rows, fmt(rows.length) + ' transaksi · ' + drawerContext(), $('productChart'));
                }
              },
              plugins: { legend: { display: false }, tooltip: { enabled: true } },
              scales: {
                x: {
                  beginAtZero: true,
                  suggestedMax: max + Math.max(1, Math.ceil(max * 0.15)),
                  ticks: { display: false, precision: 0, color: '#64748B', font: { family: 'Inter', size: 10 }, maxTicksLimit: 6 },
                  grid: { display: false },
                  border: { display: false }
                },
                y: {
                  ticks: { color: '#334155', font: { family: 'Inter', size: 11 } },
                  grid: { display: false },
                  border: { display: false }
                }
              }
            },
            plugins: [labelPlugin]
          });
          fallback.hidden = true;
        } catch (_) {
          if (state.chart) {
            state.chart.destroy();
            state.chart = null;
          }
          box.hidden = true;
          fallback.hidden = false;
        }
      }
      text(
        'productNote',
        items.length
          ? fmt(items.length) + ' kategori tipe tercatat · ' + fmt(data.totals.spk) + ' SPK / ' + fmt(data.totals.do) + ' DO.'
          : 'Tidak ada transaksi tipe mobil pada filter ini.'
      );
    }

    function renderPricing(data) {
      const p = data.pricing;
      const unitWord = p.basis === 'DO' ? 'DO' : 'SPK';
      const breakdown = [
        { label: 'ACC', count: p.acc, color: '#B91C1C' },
        { label: 'Non-ACC (kredit)', count: p.nonacc, color: '#94A3B8' },
        { label: 'Cash', count: p.cash, color: '#E2E8F0' }
      ];
      const bar = $('pricingBar');
      const list = $('pricingRows');
      bar.replaceChildren();
      list.replaceChildren();

      breakdown.forEach(item => {
        if (p.known && item.count) {
          const segment = node('span');
          segment.style.width = (item.count / p.known) * 100 + '%';
          segment.style.background = item.color;
          segment.title = item.label + ': ' + fmt(item.count) + ' ' + unitWord;
          segment.style.color = item.label === 'Cash' ? '#334155' : '#FFFFFF';
          if (item.count / p.known >= 0.09) segment.textContent = fmt(item.count);
          bar.append(segment);
        }
        const row = node('div', 'pricing-row');
        const label = node('span', 'legend-item');
        const dot = node('span', 'legend-dot');
        dot.style.background = item.color;
        label.append(dot, document.createTextNode(item.label));
        row.append(label, node('span', 'num', fmt(item.count) + ' ' + unitWord), node('span', 'muted', '(' + pct(ratio(item.count, p.known)) + ')'));
        list.append(row);
      });

      bar.setAttribute('aria-label', breakdown.map(item => item.label + ': ' + item.count).join(', '));
      text(
        'pricingNote',
        'MSCP ACC = ' + fmt(p.acc) + ' ACC / ' + fmt(p.credit) + ' kredit (' + unitWord + ') = ' + pct(p.mscp) + '. ' +
        (p.unknown ? fmt(p.unknown) + ' ' + unitWord + ' tanpa leasing terisi dikecualikan dari proporsi.' : 'Proporsi berdasarkan ' + fmt(p.known) + ' ' + unitWord + ' dengan leasing terisi.')
      );
    }

    function renderActivity(data) {
      const ranked = data.sources.slice().sort((a, b) => b.spk - a.spk || b.do - a.do || a.label.localeCompare(b.label, 'id'));
      renderBarList($('activityRows'), ranked, true);
      text(
        'activityNote',
        ranked.length ? 'Grafik berdasarkan volume SPK; angka DO menunjukkan realisasi tiap channel.' : 'Tidak ada sumber prospek pada filter ini.'
      );
    }

    function clearDashboard(message) {
      [
        'kpiSpk', 'kpiTargetSpk', 'kpiSpkAch', 'kpiDo', 'kpiTargetDo', 'kpiDoAch',
        'kpiConversion', 'kpiPending', 'kpiPendingCount', 'kpiValidCount', 'kpiMscp',
        'radarTotal', 'radarLeasing', 'radarStock'
      ].forEach(id => text(id, '—'));
      $('spkTrack').style.width = '0%';
      $('doTrack').style.width = '0%';
      const badge = $('kpiMscpBadge');
      badge.className = 'badge badge-slate';
      badge.textContent = 'Belum ada data';
      text('kpiPendingNote', 'SPK belum DO');
      text('kpiMscpDetail', 'Target minimum 60%');
      text('analysisLead', message);
      $('analysisList').replaceChildren();
      $('analysisBrief').hidden = true;
      ['kpiSpkButton', 'kpiDoButton', 'kpiOsButton', 'kpiMscpButton', 'radarAll', 'radarLeasingFilter', 'radarStockFilter'].forEach(id => {
        $(id).disabled = true;
      });
      showEmpty($('radarTableBody'), 6, message);
      text('radarCount', '—');
      $('radarToggle').hidden = true;
      text('periodCount', '');
      showEmpty($('peopleTableBody'), 7, message);
      $('peopleTableFoot').replaceChildren();
      if (state.chart) {
        state.chart.destroy();
        state.chart = null;
      }
      $('productChartBox').hidden = true;
      $('productFallback').hidden = false;
      $('productFallback').replaceChildren(node('p', 'empty-chart', message));
      $('pricingBar').replaceChildren();
      $('pricingRows').replaceChildren(node('p', 'empty-chart', message));
      $('activityRows').replaceChildren(node('p', 'empty-chart', message));
      ['productNote', 'pricingNote', 'activityNote'].forEach(id => text(id, ''));
      $('yearWarning').hidden = true;
      state.lastData = null;
    }

    function updateExportButtons() {
      const ready = DEMO_MODE ? state.masterReady && state.rowsReady && !state.rowsLoading : state.masterReady;
      $('downloadMonitoring').disabled = !ready || state.exporting.has('monitoring');
      $('downloadOsr').disabled = !ready || state.exporting.has('osr');
      if (!state.exporting.has('monitoring')) {
        const button = $('downloadMonitoring');
        button.replaceChildren(icon('download'), node('span', '', 'Download Monitoring'));
        button.title = 'Download Monitoring ' + $('filterMonth').value + ' ' + $('filterYear').value + ' (.xlsx)';
        button.setAttribute('aria-label', button.title);
      }
      refreshIcons();
    }

    function renderDashboard() {
      const filter = currentFilter();
      text('periodLabel', prettyMonth(filter.month) + ' ' + filter.year);
      $('dashboardError').hidden = !state.rowsError;
      text('dashboardErrorText', state.rowsError);
      updateExportButtons();

      if (state.masterLoading || state.rowsLoading) {
        text('dataStatus', 'Memuat data…');
        clearDashboard('Memuat data…');
        return;
      }
      if (!state.masterReady || !state.rowsReady || state.rowsError) {
        text('dataStatus', 'Data belum siap');
        clearDashboard('Data belum tersedia. Gunakan Refresh untuk memuat ulang.');
        return;
      }

      const effectiveSales = (Array.isArray(state.dashboardSalesTargets) && state.dashboardSalesTargets.length > 0)
        ? state.dashboardSalesTargets
        : state.salesList;
      const data = calculateDashboard(state.rows, effectiveSales, filter, state.dashboardConfig);
      state.lastData = data;
      const sync = state.lastSyncAt
        ? new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }).format(state.lastSyncAt) + ' WIB'
        : '—';
      text('dataStatus', DEMO_MODE ? 'Data demo' : 'Diperbarui ' + sync);
      text('periodCount', fmt(data.totals.spk) + ' SPK aktif · ' + fmt(data.activeSales.length) + ' sales');

      $('yearWarning').hidden = data.unknownYear === 0;
      text(
        'yearWarningText',
        fmt(data.unknownYear) + ' SPK tidak memiliki tahun transaksi di respons getSpk. Data ini tetap ditampilkan untuk bulan terpilih; filter tahun belum dapat memisahkannya secara pasti.'
      );

      setKpis(data);
      renderAnalysis(data);
      renderRadar(data);
      renderPeople(data);
      renderProduct(data);
      renderPricing(data);
      renderActivity(data);
      refreshIcons();
    }

    return {
      currentFilter,
      showEmpty,
      renderDashboard,
      renderRadar,
      renderPeople,
      renderProduct,
      renderDrawer,
      setRadarFilter,
      openTransactionList,
      closeDetailDrawer,
      finishDrawerClose,
      updateExportButtons
    };
  }

  App.AdminDashboard = { create: createDashboardUI };
})(window);
