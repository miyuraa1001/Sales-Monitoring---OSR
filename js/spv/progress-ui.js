/**
 * Portal SPV — Accessible Update SPK List (Desktop Table + Mobile Cards)
 * and Single-Page Slide-Over Update Drawer with Dirty-Field Legacy Preservation.
 */
(function (global) {
  'use strict';

  const App = (global.App = global.App || {});
  const { $, node, icon, refreshIcons, textValue, nameKey, copyWithTick } = App.Utils;
  const { teamMatches } = App.Auth || {};
  const {
    BUSINESS_RULES
  } = App.Config;
  const {
    statusValue,
    todayYYYYMMDD,
    ddmmToIso,
    formatDateIndonesian,
    formatRupiahDisplay,
    parseRupiah,
    fieldValue,
    rowId,
    buildField
  } = App.SpvFields;

  const AGING_THRESHOLD = Number((BUSINESS_RULES && BUSINESS_RULES.agingThresholdDays) || 14);

  const UPDATE_STATUS_DEFS = [
    { name: 'status', label: 'Status SPK', type: 'select', master: 'status', noBlank: true, required: true },
    { name: 'proses', label: 'Proses Saat Ini', type: 'select', master: 'proses', optional: true },
    { name: 'statusUnit', label: 'Status Unit', type: 'select', master: 'statusUnit', optional: true },
    { name: 'tglApprove', label: 'Tanggal Approve', type: 'date', optional: true, hiddenByDefault: true },
    { name: 'planDo', label: 'Rencana DO / Plan DO', placeholder: 'Contoh: 15/01 atau Akhir Bulan', optional: true },
    { name: 'tglDo', label: 'Tanggal DO Aktual', type: 'date', optional: false, hiddenByDefault: true, wide: true, help: 'Pastikan sesuai tanggal realisasi DO sebenarnya (bukan otomatis tanggal SPK).' },
    { name: 'infoTerakhir', label: 'Info Terakhir', type: 'textarea', placeholder: 'Perkembangan terakhir SPK', optional: true, wide: true }
  ];

  const UPDATE_PAY_PRIMARY_DEFS = [
    { name: 'leasing', label: 'Leasing Utama / Final', type: 'select', master: 'leasingAlt' },
    { name: 'leasingOther', label: 'Nama Leasing Lainnya', placeholder: 'Tulis nama leasing aktual', hiddenByDefault: true },
    { name: 'statusLeasing1', label: 'Status Leasing Utama', type: 'select', master: 'leasingStatus', optional: true },
    { name: 'dpDisetujui', label: 'DP Disetujui (Rp)', placeholder: 'Contoh: Rp15.000.000', inputmode: 'numeric', currency: true, optional: true },
    { name: 'inAcc', label: 'In ACC', placeholder: 'Tanggal / info In ACC', optional: true },
    { name: 'alasanReject', label: 'Alasan Reject', placeholder: 'Catatan penolakan leasing (jika ada)', optional: true, wide: true }
  ];

  const UPDATE_ALT2_DEFS = [
    { name: 'leasing2', label: 'Leasing 2', type: 'select', master: 'leasingAlt', optional: true },
    { name: 'leasing2Other', label: 'Nama Leasing Lainnya (2)', placeholder: 'Tulis nama leasing alternatif 2', hiddenByDefault: true },
    { name: 'statusLeasing2', label: 'Status Leasing 2', type: 'select', master: 'leasingStatus', optional: true }
  ];

  const UPDATE_ALT3_DEFS = [
    { name: 'leasing3', label: 'Leasing 3', type: 'select', master: 'leasingAlt', optional: true },
    { name: 'leasing3Other', label: 'Nama Leasing Lainnya (3)', placeholder: 'Tulis nama leasing alternatif 3', hiddenByDefault: true },
    { name: 'statusLeasing3', label: 'Status Leasing 3', type: 'select', master: 'leasingStatus', optional: true }
  ];

  const UPDATE_EXTRA_DEFS = [
    { name: 'doVia', label: 'DO Via', placeholder: 'DO melalui', optional: true },
    { name: 'asuransi', label: 'Asuransi', placeholder: 'Jenis / info asuransi', optional: true },
    { name: 'keterangan', label: 'Keterangan', type: 'textarea', placeholder: 'Catatan tambahan', optional: true, wide: true }
  ];

  const ALL_UPDATE_DEFS = [
    ...UPDATE_STATUS_DEFS,
    ...UPDATE_PAY_PRIMARY_DEFS,
    ...UPDATE_ALT2_DEFS,
    ...UPDATE_ALT3_DEFS,
    ...UPDATE_EXTRA_DEFS
  ];

  function createProgressUI(state, deps) {
    const { setField, optionsFor, isSpvRestricted, toast, loadRows, loadMaster } = deps;
    let originalSnapshot = null;
    let drawerDirty = false;
    let creditDraft = {};

    function renderDrawerFields() {
      const mount = (id, defs) => {
        const el = $(id);
        if (!el) return;
        el.replaceChildren();
        defs.forEach(def => el.append(buildField(def, 'update', optionsFor)));
      };
      mount('updateStatusFields', UPDATE_STATUS_DEFS);
      mount('updatePaymentFields', UPDATE_PAY_PRIMARY_DEFS);
      mount('updateAlt2Fields', UPDATE_ALT2_DEFS);
      mount('updateAlt3Fields', UPDATE_ALT3_DEFS);
      mount('updateExtraFields', UPDATE_EXTRA_DEFS);

      [['update_tglApprove', 'updApproveDatePill'], ['update_tglDo', 'updDoDatePill']].forEach(([inpId, pillId]) => {
        const wrap = $(inpId) && $(inpId).closest('.field');
        if (wrap && !$(pillId)) {
          const pill = node('span', 'wizard-period-pill');
          pill.id = pillId;
          pill.hidden = true;
          wrap.insertBefore(pill, $(inpId + '_error'));
        }
      });
    }

    function badgeFor(value) {
      const status = statusValue(value);
      const classes = { PENDING: 'status-pending', VALID: 'status-valid', APPROVE: 'status-do', DO: 'status-do', CANCEL: 'status-cancel' };
      return node('span', 'status-badge ' + (classes[status] || 'status-unknown'), status || '—');
    }

    function getSelectedPeriod() {
      const dashHelpers = App.SpvDashboard || {};
      const periodEl = $('progressPeriod');
      if (periodEl && periodEl.value && dashHelpers.parsePeriodValue) {
        return dashHelpers.parsePeriodValue(periodEl.value);
      }
      const m = $('filterMonth') ? textValue($('filterMonth').value).toUpperCase() : '';
      const y = $('filterYearSpv') ? textValue($('filterYearSpv').value) : '';
      return dashHelpers.parsePeriodValue
        ? dashHelpers.parsePeriodValue(m + '|' + (y || new Date().getFullYear()))
        : { month: m, year: y, monthIdx: 0, yearNum: Number(y || 0) };
    }

    function syncQuickFilterCards(counts, isLoadingOrError = false) {
      const setTxt = (id, val) => {
        const el = $(id);
        if (el) el.textContent = isLoadingOrError ? '—' : String(val);
      };
      setTxt('qfCountBelumDo', counts.belum_do);
      setTxt('qfCountSiapDo', counts.siap_do);
      setTxt('qfCountAged', counts.aged);
      setTxt('qfCountBawaan', counts.bawaan);

      const activeScope = $('filterScope') ? $('filterScope').value : 'belum_do';
      document.querySelectorAll('#updateQuickFilters [data-qf]').forEach(btn => {
        const active = btn.dataset.qf === activeScope;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    }

    function syncAdvFilterBadge() {
      const scope = $('filterScope') ? $('filterScope').value : 'belum_do';
      const sales = $('filterSalesSpv') ? $('filterSalesSpv').value : '';
      const status = $('filterStatus') ? $('filterStatus').value : '';
      const leasing = $('filterLeasingSpv') ? $('filterLeasingSpv').value : '';
      const area = $('filterAreaSpv') ? $('filterAreaSpv').value : '';
      const team = ($('filterTeamWrap') && !$('filterTeamWrap').hidden && $('filterTeam')) ? $('filterTeam').value : '';

      const activeParts = [];
      if (scope && !['belum_do', 'siap_do', 'aged', 'bawaan'].includes(scope)) {
        const lbl = $('filterScope').selectedOptions[0]?.textContent || scope;
        activeParts.push(lbl);
      }
      if (sales) activeParts.push('Sales: ' + sales);
      if (status) activeParts.push('Status: ' + status);
      if (leasing) activeParts.push('Leasing: ' + leasing);
      if (area) activeParts.push('Area: ' + area);
      if (team) activeParts.push('Tim: ' + team);

      const badge = $('advFilterCount');
      if (badge) {
        badge.textContent = String(activeParts.length);
        badge.hidden = activeParts.length === 0;
      }
      const sumEl = $('activeFilterSummary');
      if (sumEl) {
        sumEl.textContent = activeParts.length ? ('Filter aktif: ' + activeParts.join(' · ')) : '';
      }
    }

    function drawLoadingState() {
      $('resultCount').textContent = 'Sedang memuat daftar SPK...';
      $('spkTable').setAttribute('aria-busy', 'true');
      const frag = document.createDocumentFragment();
      for (let i = 0; i < 5; i++) {
        const tr = node('tr');
        tr.setAttribute('aria-hidden', 'true');
        [72, 62, 56, 48, 54, 40, 60].forEach(w => {
          const td = node('td');
          const sk = node('span', 'skeleton-line');
          sk.style.width = w + '%';
          td.append(sk);
          tr.append(td);
        });
        frag.append(tr);
      }
      $('spkTableBody').replaceChildren(frag);

      const mobFrag = document.createDocumentFragment();
      mobFrag.append(node('p', 'spv-loading-label', 'Sedang memuat daftar SPK...'));
      for (let i = 0; i < 3; i++) {
        const card = node('div', 'update-mob-card');
        card.setAttribute('aria-hidden', 'true');
        const l1 = node('span', 'skeleton-line'); l1.style.width = '68%';
        const l2 = node('span', 'skeleton-line is-sm'); l2.style.width = '48%';
        card.append(l1, l2);
        mobFrag.append(card);
      }
      if ($('spkMobileList')) $('spkMobileList').replaceChildren(mobFrag);
    }

    function drawEmptyOrError(mode, message) {
      $('spkTable').setAttribute('aria-busy', 'false');
      const isErr = mode === 'error';
      const title = isErr ? 'Gagal memuat data. Silakan coba kembali.' : 'Tidak ada SPK yang sesuai dengan filter.';
      const desc = isErr ? (message || '') : 'Coba ubah kata kunci pencarian atau reset filter aktif.';

      const tr = node('tr', 'empty-row');
      const td = node('td', 'table-empty');
      td.colSpan = 7;
      td.append(node('p', 'empty-title', title));
      if (desc) td.append(node('p', 'empty-description', desc));
      const actions = node('div', 'empty-actions');
      const btn = node('button', 'btn btn-secondary', isErr ? 'Coba Lagi' : 'Reset Filter');
      btn.type = 'button';
      btn.addEventListener('click', () => {
        if (isErr) {
          if (state.masterReady) loadRows(); else loadMaster();
        } else {
          resetFilters();
        }
      });
      actions.append(btn);
      td.append(actions);
      tr.append(td);
      $('spkTableBody').replaceChildren(tr);

      if ($('spkMobileList')) {
        const card = node('div', 'update-state-card');
        card.append(node('p', 'empty-title', title));
        if (desc) card.append(node('p', 'empty-description', desc));
        const mBtn = node('button', 'btn btn-secondary', isErr ? 'Coba Lagi' : 'Reset Filter');
        mBtn.type = 'button';
        mBtn.addEventListener('click', () => {
          if (isErr) {
            if (state.masterReady) loadRows(); else loadMaster();
          } else {
            resetFilters();
          }
        });
        card.append(mBtn);
        $('spkMobileList').replaceChildren(card);
      }
    }

    function buildRowBadges(row, isCarryOver, agingDays) {
      const dashHelpers = App.SpvDashboard || {};
      const updHelpers = App.SpvUpdateHelpers || {};
      const badges = [];
      const ready = Boolean(dashHelpers.isReadyToDo && dashHelpers.isReadyToDo(row));
      const legacy = updHelpers.detectLegacyIssues ? updHelpers.detectLegacyIssues(row, dashHelpers) : { needsVerification: false };
      if (ready) badges.push(node('span', 'status-badge status-ready-pill', 'SIAP DO'));
      if (isCarryOver) badges.push(node('span', 'status-badge status-bawaan-pill', 'SPK Bawaan'));
      if (agingDays !== null && agingDays > AGING_THRESHOLD) {
        badges.push(node('span', 'status-badge status-aged-pill', 'Lebih dari ' + AGING_THRESHOLD + ' Hari'));
      }
      if (legacy.needsVerification) {
        badges.push(node('span', 'status-badge status-verify-pill', 'Perlu Verifikasi'));
      }
      return badges;
    }

    function rowElement(row, isCarryOver, agingDays) {
      const tr = node('tr');
      const id = rowId(row);
      tr.dataset.rowId = id;
      if (id && id === state.selectedId && $('progressModal').open) tr.classList.add('is-selected');

      // 1. Customer + tanggal format Indonesia
      const tdCust = node('td');
      tdCust.append(node('div', 'cell-primary', textValue(fieldValue(row, 'namaCustomer')) || '—'));
      const tglIndo = formatDateIndonesian(fieldValue(row, 'tgl'));
      if (tglIndo) tdCust.append(node('div', 'cell-secondary', tglIndo));

      // 2. Sales / Area (+ tim historis jika berbeda)
      const tdSales = node('td');
      const rowSf = textValue(fieldValue(row, 'sf'));
      const rowArea = textValue(fieldValue(row, 'cabang'));
      tdSales.append(node('div', 'cell-primary', textValue(fieldValue(row, 'sales')) || '—'));
      tdSales.append(node('div', 'cell-secondary', rowArea || rowSf || '—'));
      const isHistDiff = Boolean(typeof isSpvRestricted === 'function' && isSpvRestricted() && rowSf && typeof teamMatches === 'function' && !teamMatches(rowSf, state.spvTeam));
      if (isHistDiff) {
        tdSales.append(node('span', 'hist-team-pill', 'Tim historis: ' + rowSf));
      }

      // 3. Kendaraan
      const tdVeh = node('td');
      tdVeh.append(node('div', 'cell-primary', textValue(fieldValue(row, 'tipe')) || '—'));
      const varian = textValue(fieldValue(row, 'varian'));
      if (varian) tdVeh.append(node('div', 'cell-secondary', varian));

      // 4. Leasing
      const tdLeas = node('td');
      tdLeas.append(node('span', '', textValue(fieldValue(row, 'leasing')) || '—'));

      // 5. Status & Prioritas
      const tdStatus = node('td');
      const stack = node('div', 'status-stack');
      stack.append(badgeFor(fieldValue(row, 'status')));
      buildRowBadges(row, isCarryOver, agingDays).forEach(b => stack.append(b));
      tdStatus.append(stack);

      // 6. Umur SPK (null untuk DO / CANCEL)
      const tdAge = node('td');
      if (agingDays !== null) {
        const ageSpan = node('span', 'update-aging-text' + (agingDays > AGING_THRESHOLD ? ' is-aged' : ''), agingDays + ' hari');
        tdAge.append(ageSpan);
      } else {
        tdAge.append(node('span', 'cell-secondary', '—'));
      }

      // 7. Aksi (Perbarui SPK — tanpa tombol hapus untuk SPV)
      const tdAct = node('td', 'action-cell');
      tdAct.style.textAlign = 'right';
      const btn = node('button', 'btn btn-perbarui');
      btn.type = 'button';
      btn.append(icon('pencil'), document.createTextNode('Perbarui SPK'));
      btn.disabled = !id || !state.masterReady;
      btn.setAttribute('aria-label', 'Perbarui SPK ' + (textValue(fieldValue(row, 'namaCustomer')) || id));
      btn.addEventListener('click', () => openUpdateModal(row, btn));
      tdAct.append(btn);

      tr.append(tdCust, tdSales, tdVeh, tdLeas, tdStatus, tdAge, tdAct);
      return tr;
    }

    function mobileCardElement(row, isCarryOver, agingDays) {
      const card = node('article', 'update-mob-card');
      const id = rowId(row);
      const top = node('div', 'update-mob-top');
      top.append(node('h3', 'update-mob-name', textValue(fieldValue(row, 'namaCustomer')) || '—'));
      top.append(badgeFor(fieldValue(row, 'status')));

      const salesLine = [textValue(fieldValue(row, 'sales')), textValue(fieldValue(row, 'cabang')) || textValue(fieldValue(row, 'sf'))].filter(Boolean).join(' · ');
      const vehLine = [textValue(fieldValue(row, 'tipe')), textValue(fieldValue(row, 'leasing'))].filter(Boolean).join(' · ');
      const meta1 = node('p', 'update-mob-meta', salesLine || '—');
      const meta2 = node('p', 'update-mob-meta', vehLine || '—');

      const badges = buildRowBadges(row, isCarryOver, agingDays);
      if (agingDays !== null && agingDays <= AGING_THRESHOLD) {
        badges.push(node('span', 'status-badge status-cancel', agingDays + ' hari'));
      }
      let badgeRow = null;
      if (badges.length) {
        badgeRow = node('div', 'status-stack');
        badges.forEach(b => badgeRow.append(b));
      }

      const info = textValue(fieldValue(row, 'infoTerakhir'));
      let infoBox = null;
      if (info) {
        infoBox = node('div', 'update-mob-info');
        infoBox.append(node('strong', '', 'Info terakhir:'), document.createTextNode(info));
      }

      const btn = node('button', 'btn btn-perbarui update-mob-btn');
      btn.type = 'button';
      btn.append(icon('pencil'), document.createTextNode('Perbarui SPK'));
      btn.disabled = !id || !state.masterReady;
      btn.addEventListener('click', () => openUpdateModal(row, btn));

      card.append(top, meta1, meta2);
      if (badgeRow) card.append(badgeRow);
      if (infoBox) card.append(infoBox);
      card.append(btn);
      return card;
    }

    function syncStatusFilter() {
      const selected = $('filterStatus') ? $('filterStatus').value : '';
      document.querySelectorAll('[data-status-filter]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.statusFilter === selected));
      });
    }

    function resetFilters() {
      // Kembalikan filter ke keadaan konsisten tanpa mengubah periode terpilih
      if ($('searchInput')) $('searchInput').value = '';
      if ($('filterScope')) $('filterScope').value = 'belum_do';
      if ($('filterSalesSpv')) $('filterSalesSpv').value = '';
      if ($('filterStatus')) $('filterStatus').value = '';
      if ($('filterLeasingSpv')) $('filterLeasingSpv').value = '';
      if ($('filterAreaSpv')) $('filterAreaSpv').value = '';
      if ($('filterTeam')) $('filterTeam').value = '';
      if ($('sortSpk')) $('sortSpk').value = 'priority';
      renderRows();
    }

    function getFilteredRows(selPeriod, nowUtc) {
      const dashHelpers = App.SpvDashboard || {};
      const updHelpers = App.SpvUpdateHelpers || {};
      const scope = $('filterScope') ? $('filterScope').value : 'belum_do';
      const isOsScope = ['belum_do', 'bawaan', 'siap_do', 'aged'].includes(scope);
      const isAllTeamScope = isOsScope || scope === 'spk_resmi' || scope === 'realisasi_do';

      const sourceRows = isAllTeamScope
        ? (Array.isArray(state.allTeamRows) && state.allTeamRows.length ? state.allTeamRows : state.rows)
        : state.rows;

      const statusFilter = $('filterStatus') ? $('filterStatus').value : '';
      const salesFilter = $('filterSalesSpv') ? $('filterSalesSpv').value : '';
      const leasingFilter = $('filterLeasingSpv') ? $('filterLeasingSpv').value : '';
      const areaFilter = $('filterAreaSpv') ? $('filterAreaSpv').value : '';
      const teamFilter = ($('filterTeamWrap') && !$('filterTeamWrap').hidden && $('filterTeam')) ? $('filterTeam').value : '';
      const query = $('searchInput') ? $('searchInput').value.trim().toLocaleLowerCase('id-ID') : '';

      let allowedTeamSales = null;
      if (teamFilter && Array.isArray(state.salesList) && state.salesList.length) {
        allowedTeamSales = new Set(
          state.salesList
            .filter(s => typeof teamMatches === 'function' ? teamMatches(s.team, teamFilter) : textValue(s.team).toUpperCase() === teamFilter.toUpperCase())
            .map(s => nameKey(s.nama))
        );
      }

      const filtered = sourceRows.filter(row => {
        if (scope === 'spk_resmi') {
          if (dashHelpers.isOfficialSpkInPeriod && !dashHelpers.isOfficialSpkInPeriod(row, selPeriod)) return false;
        } else if (scope === 'realisasi_do') {
          if (dashHelpers.isDoInPeriod && !dashHelpers.isDoInPeriod(row, selPeriod)) return false;
        } else if (isOsScope) {
          if (scope === 'belum_do' && dashHelpers.isActiveOutstanding && !dashHelpers.isActiveOutstanding(row, selPeriod)) return false;
          if (scope === 'bawaan' && dashHelpers.isCarryOverRow && !dashHelpers.isCarryOverRow(row, selPeriod)) return false;
          if (scope === 'siap_do' && (!dashHelpers.isActiveOutstanding(row, selPeriod) || !dashHelpers.isReadyToDo(row))) return false;
          if (scope === 'aged' && dashHelpers.isAgedOutstanding && !dashHelpers.isAgedOutstanding(row, selPeriod, nowUtc)) return false;
        } else if (selPeriod.year) {
          const rp = dashHelpers.rowPeriod ? dashHelpers.rowPeriod(row) : { year: '' };
          if (rp.year && rp.year !== selPeriod.year) return false;
        }

        if (statusFilter && statusValue(fieldValue(row, 'status')) !== statusFilter) return false;
        if (salesFilter && nameKey(fieldValue(row, 'sales')) !== nameKey(salesFilter)) return false;
        if (leasingFilter && statusValue(fieldValue(row, 'leasing')) !== statusValue(leasingFilter)) return false;
        if (areaFilter && statusValue(fieldValue(row, 'cabang')) !== statusValue(areaFilter)) return false;

        if (teamFilter) {
          const rowSf = textValue(fieldValue(row, 'sf'));
          const sfOk = typeof teamMatches === 'function' ? teamMatches(rowSf, teamFilter) : rowSf.toUpperCase() === teamFilter.toUpperCase();
          const salesOk = allowedTeamSales ? allowedTeamSales.has(nameKey(fieldValue(row, 'sales'))) : false;
          if (!sfOk && !salesOk) return false;
        }

        if (query) {
          const searchable = [
            fieldValue(row, 'namaCustomer'),
            fieldValue(row, 'sales'),
            rowId(row),
            fieldValue(row, 'tipe'),
            fieldValue(row, 'varian')
          ].map(textValue).join(' ').toLocaleLowerCase('id-ID');
          if (!searchable.includes(query)) return false;
        }
        return true;
      });

      const sortBy = $('sortSpk') ? $('sortSpk').value : 'priority';
      return updHelpers.sortSpkRows ? updHelpers.sortSpkRows(filtered, sortBy, selPeriod, nowUtc, dashHelpers) : filtered;
    }

    function renderRows() {
      syncStatusFilter();
      syncAdvFilterBadge();

      const dashHelpers = App.SpvDashboard || {};
      const updHelpers = App.SpvUpdateHelpers || {};
      const selPeriod = getSelectedPeriod();
      const nowUtc = Date.now();

      // Update team badge
      if ($('updateTeamBadge')) {
        const badgeText = isSpvRestricted() ? state.spvTeam : '';
        $('updateTeamBadge').textContent = badgeText;
        $('updateTeamBadge').hidden = !badgeText;
      }

      // Historical notice
      const histNotice = $('progressHistoricalNotice');
      if (histNotice && dashHelpers.isCurrentJakartaPeriod) {
        const isHist = selPeriod.yearNum > 0 && !dashHelpers.isCurrentJakartaPeriod(selPeriod);
        histNotice.hidden = !isHist;
        if (isHist) {
          histNotice.textContent = 'Catatan periode historis: kategori SPK Belum DO dan Umur SPK menampilkan status transaksi terkini, bukan snapshot akhir bulan ' +
            (dashHelpers.prettyMonthName ? dashHelpers.prettyMonthName(selPeriod.month) : selPeriod.month) + ' ' + selPeriod.year + '.';
        }
      }

      const isLoading = state.rowsLoading || state.dashLoading;
      const errMsg = state.rowsError || state.dashError;

      if (isLoading) {
        syncQuickFilterCards({ belum_do: 0, siap_do: 0, aged: 0, bawaan: 0 }, true);
        drawLoadingState();
        return;
      }

      if (errMsg) {
        syncQuickFilterCards({ belum_do: 0, siap_do: 0, aged: 0, bawaan: 0 }, true);
        $('resultCount').textContent = 'Gagal memuat data';
        drawEmptyOrError('error', errMsg);
        return;
      }

      const allTeam = Array.isArray(state.allTeamRows) && state.allTeamRows.length ? state.allTeamRows : state.rows;
      const counts = updHelpers.computeQuickFilterCounts
        ? updHelpers.computeQuickFilterCounts(allTeam, selPeriod, nowUtc, dashHelpers)
        : { belum_do: 0, siap_do: 0, aged: 0, bawaan: 0 };
      syncQuickFilterCards(counts, false);

      const sorted = getFilteredRows(selPeriod, nowUtc);
      $('spkTable').setAttribute('aria-busy', 'false');
      $('resultCount').replaceChildren(
        node('strong', '', String(sorted.length) + ' transaksi ditemukan')
      );

      if (!sorted.length) {
        drawEmptyOrError('empty');
        return;
      }

      const desktopFrag = document.createDocumentFragment();
      const mobileFrag = document.createDocumentFragment();
      sorted.forEach(row => {
        const carry = Boolean(dashHelpers.isCarryOverRow && dashHelpers.isCarryOverRow(row, selPeriod));
        const ageDays = updHelpers.getAgingDays ? updHelpers.getAgingDays(row, nowUtc, dashHelpers) : null;
        desktopFrag.append(rowElement(row, carry, ageDays));
        mobileFrag.append(mobileCardElement(row, carry, ageDays));
      });
      $('spkTableBody').replaceChildren(desktopFrag);
      if ($('spkMobileList')) $('spkMobileList').replaceChildren(mobileFrag);
      refreshIcons();
    }

    /* ======================================================================
       Single-Page Slide-Over Update Drawer Logic
       ====================================================================== */

    function syncDrawerDatePills() {
      [['update_tglApprove', 'updApproveDatePill'], ['update_tglDo', 'updDoDatePill']].forEach(([inpId, pillId]) => {
        const inp = $(inpId);
        const pill = $(pillId);
        if (!inp || !pill) return;
        const formatted = formatDateIndonesian(inp.value);
        if (formatted) {
          pill.textContent = 'Tanggal terpilih: ' + formatted;
          pill.hidden = false;
        } else {
          pill.hidden = true;
        }
      });
    }

    function syncDrawerStatusConditionals(isUserStatusChange = false) {
      const stEl = $('update_status');
      const prEl = $('update_proses');
      const approveEl = $('update_tglApprove');
      const doEl = $('update_tglDo');
      const st = stEl ? statusValue(stEl.value) : '';
      const pr = prEl ? statusValue(prEl.value) : '';

      if (approveEl) {
        const showApp = st === 'APPROVE' || st === 'DO' || pr === 'APPROVE' || Boolean(textValue(approveEl.value));
        const wrap = approveEl.closest('.field');
        if (wrap) wrap.hidden = !showApp;
      }
      if (doEl) {
        const isDo = st === 'DO';
        const wrap = doEl.closest('.field');
        if (wrap) wrap.hidden = !isDo;
        const helpEl = $('update_tglDo_help');
        if (isDo) {
          const wasAlreadyDo = state.selectedOriginalStatus === 'DO';
          if (isUserStatusChange && !wasAlreadyDo && !textValue(doEl.value)) {
            doEl.value = todayYYYYMMDD();
          }
          if (wasAlreadyDo && !textValue(doEl.value)) {
            if (helpEl) helpEl.textContent = 'Transaksi DO historis: tanggal DO tidak diisi otomatis agar tidak menimpa data lama.';
          } else if (helpEl) {
            helpEl.textContent = 'Pastikan sesuai tanggal realisasi DO sebenarnya (bukan otomatis tanggal SPK).';
          }
        }
      }
      syncDrawerDatePills();
    }

    function syncDrawerPayment(method, fromUser = false) {
      const val = statusValue(method) === 'CASH' ? 'CASH' : 'KREDIT';
      const hiddenEl = $('update_metodeBayar');
      const prev = hiddenEl ? statusValue(hiddenEl.value) : 'KREDIT';

      if (fromUser && prev === 'KREDIT' && val === 'CASH') {
        ['leasing', 'leasingOther', 'statusLeasing1', 'dpDisetujui', 'inAcc', 'alasanReject', 'leasing2', 'leasing2Other', 'statusLeasing2', 'leasing3', 'leasing3Other', 'statusLeasing3'].forEach(k => {
          const el = $('update_' + k);
          if (el) creditDraft[k] = el.value;
        });
      }

      if (hiddenEl) hiddenEl.value = val;
      const isCash = val === 'CASH';

      if ($('updPayCash')) {
        $('updPayCash').classList.toggle('is-selected', isCash);
        $('updPayCash').setAttribute('aria-checked', String(isCash));
      }
      if ($('updPayKredit')) {
        $('updPayKredit').classList.toggle('is-selected', !isCash);
        $('updPayKredit').setAttribute('aria-checked', String(!isCash));
      }

      const wasOrigKredit = originalSnapshot && statusValue(originalSnapshot.metodeBayar) !== 'CASH' && statusValue(originalSnapshot.leasing) !== 'CASH';
      if ($('updateCashSwitchWarn')) {
        $('updateCashSwitchWarn').hidden = !(isCash && wasOrigKredit);
      }
      if ($('updatePaymentFields')) $('updatePaymentFields').hidden = isCash;
      if ($('updateAltLeasingWrap')) $('updateAltLeasingWrap').hidden = isCash;

      if (fromUser && prev === 'CASH' && !isCash) {
        Object.keys(creditDraft).forEach(k => {
          const el = $('update_' + k);
          if (el && !textValue(el.value) && creditDraft[k]) el.value = creditDraft[k];
        });
      }

      syncDrawerOtherLeasing();
      syncDrawerPaymentSummary();
    }

    function syncDrawerOtherLeasing() {
      const isCash = $('update_metodeBayar') && statusValue($('update_metodeBayar').value) === 'CASH';
      [['leasing', 'leasingOther'], ['leasing2', 'leasing2Other'], ['leasing3', 'leasing3Other']].forEach(([selName, othName]) => {
        const selEl = $('update_' + selName);
        const othEl = $('update_' + othName);
        if (!selEl || !othEl) return;
        const show = !isCash && statusValue(selEl.value) === 'OTHER';
        const wrap = othEl.closest('.field');
        if (wrap) wrap.hidden = !show;
        if (!show) othEl.value = '';
      });
    }

    function syncDrawerAltButtons() {
      const b2 = $('updAlt2Block');
      const b3 = $('updAlt3Block');
      const addBtn = $('updAddAltBtn');
      if (!b2 || !b3 || !addBtn) return;
      addBtn.hidden = !b2.hidden && !b3.hidden;
    }

    function syncDrawerPaymentSummary() {
      const el = $('updatePaySummary');
      if (!el) return;
      const isCash = $('update_metodeBayar') && statusValue($('update_metodeBayar').value) === 'CASH';
      if (isCash) {
        el.textContent = 'CASH';
        return;
      }
      const l1 = $('update_leasing') ? textValue($('update_leasing').value) : '';
      const dp = $('update_dpDisetujui') ? textValue($('update_dpDisetujui').value) : '';
      el.textContent = ['KREDIT', l1 || 'Leasing belum dipilih', dp ? 'DP ' + dp : ''].filter(Boolean).join(' · ');
    }

    function collectDrawerValues() {
      const out = {
        metodeBayar: $('update_metodeBayar') ? textValue($('update_metodeBayar').value) : 'KREDIT'
      };
      ALL_UPDATE_DEFS.forEach(def => {
        const el = $('update_' + def.name);
        out[def.name] = el ? textValue(el.value) : '';
      });
      return out;
    }

    function clearDrawerErrors() {
      ALL_UPDATE_DEFS.forEach(def => {
        const errEl = $('update_' + def.name + '_error');
        if (errEl) { errEl.textContent = ''; errEl.hidden = true; }
        const ctrl = $('update_' + def.name);
        if (ctrl && ctrl.closest('.field')) ctrl.closest('.field').classList.remove('is-invalid');
      });
      if ($('updateError')) { $('updateError').hidden = true; $('updateError').textContent = ''; }
      if ($('updateErrorActions')) $('updateErrorActions').hidden = true;
    }

    function showDrawerFieldErrors(errors) {
      clearDrawerErrors();
      const keys = Object.keys(errors || {});
      if (!keys.length) return;
      keys.forEach(k => {
        const errEl = $('update_' + k + '_error');
        if (errEl) { errEl.textContent = errors[k]; errEl.hidden = false; }
        const ctrl = $('update_' + k);
        if (ctrl && ctrl.closest('.field')) ctrl.closest('.field').classList.add('is-invalid');
      });
      const firstKey = keys[0];
      const firstCtrl = $('update_' + firstKey);
      if (firstCtrl) {
        const det = firstCtrl.closest('details');
        if (det) det.open = true;
        firstCtrl.focus();
        firstCtrl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      if ($('updateError')) {
        $('updateError').textContent = errors[firstKey];
        $('updateError').hidden = false;
      }
    }

    function openUpdateModal(row, trigger) {
      const idSpk = rowId(row);
      if (!idSpk) {
        toast('error', 'SPK tidak dapat diubah', 'Server harus menyediakan idSpk yang unik.');
        return;
      }
      state.selectedId = idSpk;
      state.selectedOriginalStatus = statusValue(fieldValue(row, 'status'));
      state.selectedOriginalTglDo = textValue(fieldValue(row, 'tglDo'));
      state.selectedUpdatedAt = textValue(fieldValue(row, 'updatedAt'));
      state.previousFocus = trigger;
      drawerDirty = false;
      creditDraft = {};

      const customer = textValue(fieldValue(row, 'namaCustomer')) || 'Customer';
      $('modalCustomer').textContent = customer;
      $('modalContext').textContent = [
        textValue(fieldValue(row, 'sales')),
        textValue(fieldValue(row, 'cabang')) || textValue(fieldValue(row, 'sf')),
        textValue(fieldValue(row, 'tipe')),
        textValue(fieldValue(row, 'varian'))
      ].filter(Boolean).join(' · ');

      const tglIndo = formatDateIndonesian(fieldValue(row, 'tgl'));
      if ($('modalDateMeta')) {
        $('modalDateMeta').textContent = tglIndo ? ('Tanggal SPK: ' + tglIndo) : '';
      }

      if ($('modalStatusBadges')) {
        const selPeriod = getSelectedPeriod();
        const dashHelpers = App.SpvDashboard || {};
        const updHelpers = App.SpvUpdateHelpers || {};
        const carry = Boolean(dashHelpers.isCarryOverRow && dashHelpers.isCarryOverRow(row, selPeriod));
        const ageDays = updHelpers.getAgingDays ? updHelpers.getAgingDays(row, Date.now(), dashHelpers) : null;
        $('modalStatusBadges').replaceChildren(badgeFor(fieldValue(row, 'status')), ...buildRowBadges(row, carry, ageDays));
      }

      const spkIdEl = $('modalSpkId');
      spkIdEl.replaceChildren(document.createTextNode('ID: ' + idSpk + ' '));
      const copyIdBtn = node('button', 'btn-copy');
      copyIdBtn.type = 'button';
      copyIdBtn.style.marginLeft = '6px';
      copyIdBtn.append(icon('copy'), node('span', '', 'Salin ID'));
      copyIdBtn.addEventListener('click', () => copyWithTick(idSpk, copyIdBtn, 'Salin ID', 'Tersalin!'));
      spkIdEl.append(copyIdBtn);

      document.querySelectorAll('#spkTableBody tr[data-row-id]').forEach(tr => {
        tr.classList.toggle('is-selected', tr.dataset.rowId === idSpk);
      });

      const curLeasing = textValue(fieldValue(row, 'leasing')).toUpperCase();
      const curMetode = textValue(fieldValue(row, 'metodeBayar')).toUpperCase() || (curLeasing === 'CASH' ? 'CASH' : 'KREDIT');

      ALL_UPDATE_DEFS.forEach(def => {
        if (['leasingOther', 'leasing2Other', 'leasing3Other'].includes(def.name)) {
          setField('update', def.name, '');
          return;
        }
        const rawVal = fieldValue(row, def.name);
        if (def.type === 'date') {
          setField('update', def.name, ddmmToIso(rawVal));
        } else if (def.currency) {
          setField('update', def.name, formatRupiahDisplay(rawVal));
        } else {
          setField('update', def.name, rawVal);
        }
      });

      if ($('updAlt2Block')) $('updAlt2Block').hidden = !textValue(fieldValue(row, 'leasing2'));
      if ($('updAlt3Block')) $('updAlt3Block').hidden = !textValue(fieldValue(row, 'leasing3'));
      syncDrawerAltButtons();

      // Simpan snapshot awal SEBELUM user mengedit apa pun
      originalSnapshot = { ...collectDrawerValues(), metodeBayar: curMetode, leasing: curLeasing === 'CASH' ? 'CASH' : textValue(fieldValue(row, 'leasing')) };
      syncDrawerPayment(curMetode, false);
      syncDrawerStatusConditionals(false);

      if ($('secUpdatePayment')) $('secUpdatePayment').open = false;
      if ($('secUpdateExtra')) $('secUpdateExtra').open = false;
      clearDrawerErrors();
      $('modalToastRegion').replaceChildren();
      $('progressModal').showModal();
      document.body.classList.add('progress-drawer-open');
      document.body.style.overflow = 'hidden';
      refreshIcons();
      $('update_status').focus();
    }

    function requestCloseUpdateModal(force = false) {
      if (state.updating) return;
      if (!force && drawerDirty && $('discardUpdateModal') && typeof $('discardUpdateModal').showModal === 'function') {
        if (!$('discardUpdateModal').open) $('discardUpdateModal').showModal();
        return;
      }
      drawerDirty = false;
      $('progressModal').close();
    }

    function handleModalClosed() {
      document.body.style.overflow = '';
      document.body.classList.remove('progress-drawer-open');
      document.querySelectorAll('#spkTableBody tr.is-selected').forEach(tr => tr.classList.remove('is-selected'));
      state.selectedId = null;
      originalSnapshot = null;
      drawerDirty = false;
      $('modalToastRegion').replaceChildren();
      if (state.previousFocus && state.previousFocus.isConnected) state.previousFocus.focus();
      else if (state.tab === 'progress') $('tabProgress').focus();
      state.previousFocus = null;
    }

    function bindDrawerEvents() {
      const form = $('updateForm');
      if (form) {
        form.addEventListener('input', ev => {
          drawerDirty = true;
          const el = ev.target;
          if (el && el.dataset && el.dataset.currency === 'true') {
            const raw = parseRupiah(el.value);
            if (raw !== '' && /^\d+$/.test(raw)) el.value = formatRupiahDisplay(raw);
          }
          syncDrawerPaymentSummary();
        });
        form.addEventListener('change', () => {
          drawerDirty = true;
          syncDrawerPaymentSummary();
        });
      }

      if ($('update_status')) $('update_status').addEventListener('change', () => syncDrawerStatusConditionals(true));
      if ($('update_proses')) $('update_proses').addEventListener('change', () => syncDrawerStatusConditionals(false));
      if ($('update_tglApprove')) $('update_tglApprove').addEventListener('change', syncDrawerDatePills);
      if ($('update_tglDo')) $('update_tglDo').addEventListener('change', syncDrawerDatePills);

      [$('updPayCash'), $('updPayKredit')].forEach(btn => {
        if (!btn) return;
        btn.addEventListener('click', () => {
          drawerDirty = true;
          syncDrawerPayment(btn.dataset.updPay, true);
        });
      });

      ['leasing', 'leasing2', 'leasing3'].forEach(k => {
        const el = $('update_' + k);
        if (el) el.addEventListener('change', () => { syncDrawerOtherLeasing(); syncDrawerPaymentSummary(); });
      });

      if ($('updAddAltBtn')) {
        $('updAddAltBtn').addEventListener('click', () => {
          if ($('updAlt2Block') && $('updAlt2Block').hidden) $('updAlt2Block').hidden = false;
          else if ($('updAlt3Block') && $('updAlt3Block').hidden) $('updAlt3Block').hidden = false;
          syncDrawerAltButtons();
        });
      }
      if ($('updRemoveAlt2')) {
        $('updRemoveAlt2').addEventListener('click', () => {
          ['leasing2', 'leasing2Other', 'statusLeasing2'].forEach(k => { if ($('update_' + k)) $('update_' + k).value = ''; });
          if ($('updAlt2Block')) $('updAlt2Block').hidden = true;
          drawerDirty = true;
          syncDrawerOtherLeasing();
          syncDrawerAltButtons();
        });
      }
      if ($('updRemoveAlt3')) {
        $('updRemoveAlt3').addEventListener('click', () => {
          ['leasing3', 'leasing3Other', 'statusLeasing3'].forEach(k => { if ($('update_' + k)) $('update_' + k).value = ''; });
          if ($('updAlt3Block')) $('updAlt3Block').hidden = true;
          drawerDirty = true;
          syncDrawerOtherLeasing();
          syncDrawerAltButtons();
        });
      }

      const closeDiscard = () => {
        if ($('discardUpdateModal') && $('discardUpdateModal').open) $('discardUpdateModal').close();
      };
      if ($('closeDiscardUpdateModal')) $('closeDiscardUpdateModal').addEventListener('click', closeDiscard);
      if ($('stayUpdateBtn')) $('stayUpdateBtn').addEventListener('click', closeDiscard);
      if ($('confirmDiscardUpdateBtn')) {
        $('confirmDiscardUpdateBtn').addEventListener('click', () => {
          closeDiscard();
          requestCloseUpdateModal(true);
        });
      }
    }

    return {
      renderDrawerFields,
      bindDrawerEvents,
      renderRows,
      resetFilters,
      openUpdateModal,
      closeUpdateModal: requestCloseUpdateModal,
      handleModalClosed,
      getOriginalSnapshot: () => originalSnapshot,
      collectDrawerValues,
      clearDrawerErrors,
      showDrawerFieldErrors,
      getSelectedPeriod,
      isRowVisibleInCurrentFilter: (row) => {
        const list = getFilteredRows(getSelectedPeriod(), Date.now());
        const targetId = rowId(row);
        return list.some(r => rowId(r) === targetId);
      },
      ALL_UPDATE_DEFS
    };
  }

  App.SpvProgress = { create: createProgressUI };
})(window);
