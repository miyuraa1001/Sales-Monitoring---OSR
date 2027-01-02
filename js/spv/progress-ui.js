/**
 * Portal SPV — Progress SPK table, filters, and Update Progress drawer UI.
 */
(function (global) {
  'use strict';

  const App = (global.App = global.App || {});
  const { $, node, icon, refreshIcons, textValue, nameKey, copyWithTick } = App.Utils;
  const { teamMatches } = App.Auth || {};
  const {
    EDIT_FIELDS,
    statusValue,
    shortDate,
    formatDateForEdit,
    fieldValue,
    rowId
  } = App.SpvFields;

  function createProgressUI(state, deps) {
    const { setField, syncPaymentUI, isSpvRestricted, toast, loadRows, loadMaster } = deps;

    function badgeFor(value) {
      const status = statusValue(value);
      const classes = { PENDING: 'status-pending', VALID: 'status-valid', APPROVE: 'status-do', DO: 'status-do', CANCEL: 'status-cancel' };
      return node('span', 'status-badge ' + (classes[status] || 'status-unknown'), status || '—');
    }

    function drawTableMessage(title, description, mode = 'empty') {
      if (mode === 'loading') {
        const frag = document.createDocumentFragment();
        for (let i = 0; i < 5; i++) {
          const tr = node('tr');
          tr.setAttribute('role', 'row');
          tr.setAttribute('aria-hidden', 'true');
          [
            { cls: 'customer-cell', w: '72%', sub: true },
            { cls: '', w: '64%', sub: true },
            { cls: '', w: '56%', sub: false },
            { cls: '', w: '48%', sub: false },
            { cls: '', pill: true },
            { cls: 'action-cell', pill: true }
          ].forEach(cfg => {
            const td = node('td', cfg.cls);
            td.setAttribute('role', 'cell');
            const sk = node('span', cfg.pill ? 'skeleton-line is-pill' : 'skeleton-line');
            if (cfg.w) sk.style.width = cfg.w;
            td.append(sk);
            if (cfg.sub) td.append(node('span', 'skeleton-line is-sm'));
            tr.append(td);
          });
          frag.append(tr);
        }
        $('spkTableBody').replaceChildren(frag);
        return;
      }

      const tr = node('tr', 'empty-row');
      tr.setAttribute('role', 'row');
      const td = node('td', 'table-empty');
      td.colSpan = 6;
      td.setAttribute('role', 'cell');
      td.append(node('p', 'empty-title', title));

      if (description) td.append(node('p', 'empty-description', description));
      if (mode === 'error') {
        const actions = node('div', 'empty-actions');
        const retry = node('button', 'btn btn-secondary btn-sm', 'Coba lagi');
        retry.type = 'button';
        retry.addEventListener('click', () => (state.masterReady ? loadRows() : loadMaster()));
        actions.append(retry);
        td.append(actions);
      }

      tr.append(td);
      $('spkTableBody').replaceChildren(tr);
    }

    function tableCell(label, className = '') {
      const cell = node('td', className);
      cell.setAttribute('role', 'cell');
      if (label) cell.dataset.label = label;
      return cell;
    }

    function appendSecondaryCell(cell, primary, secondary) {
      cell.append(node('div', 'cell-primary', textValue(primary) || '—'));
      if (textValue(secondary)) cell.append(node('div', 'cell-secondary', secondary));
    }

    function rowElement(row, isCarryOver = false) {
      const tr = node('tr');
      tr.setAttribute('role', 'row');

      const customer = tableCell('', 'customer-cell');
      appendSecondaryCell(customer, fieldValue(row, 'namaCustomer'), shortDate(fieldValue(row, 'tgl')));
      if (isCarryOver) {
        customer.append(node('span', 'hist-team-pill is-carryover', 'SPK Bawaan · ' + textValue(fieldValue(row, 'bulan'))));
      }

      const sales = tableCell('Sales / SF');
      const rowSf = textValue(fieldValue(row, 'sf'));
      const isHistDiff = Boolean(typeof isSpvRestricted === 'function' && isSpvRestricted() && rowSf && typeof teamMatches === 'function' && !teamMatches(rowSf, state.spvTeam));
      if (isHistDiff) {
        sales.append(node('div', 'cell-primary', textValue(fieldValue(row, 'sales')) || '—'));
        sales.append(node('span', 'hist-team-pill', 'Tim historis: ' + rowSf));
      } else {
        appendSecondaryCell(sales, fieldValue(row, 'sales'), rowSf);
      }

      const type = tableCell('Tipe');
      appendSecondaryCell(type, fieldValue(row, 'tipe'), fieldValue(row, 'varian'));

      const leasing = tableCell('Leasing');
      leasing.append(node('span', '', textValue(fieldValue(row, 'leasing')) || '—'));

      const status = tableCell('Status');
      const dashHelpers = App.SpvDashboard || {};
      const stWrap = node('div', 'status-stack');
      stWrap.append(badgeFor(fieldValue(row, 'status')));
      const ready = Boolean(dashHelpers.isReadyToDo && dashHelpers.isReadyToDo(row));
      const mismatch = Boolean(dashHelpers.hasStatusProcessMismatch && dashHelpers.hasStatusProcessMismatch(row));
      if (ready) {
        stWrap.append(node('span', 'status-badge status-ready-pill', 'SIAP DO'));
      }
      if (mismatch) {
        stWrap.append(node('span', 'status-badge status-verify-pill', 'Perlu Verifikasi Status'));
      }
      status.append(stWrap);
      if (ready || mismatch) {
        const proc = textValue(fieldValue(row, 'proses')) || '—';
        const normUnit = dashHelpers.normalizeUnitStatus ? dashHelpers.normalizeUnitStatus(fieldValue(row, 'statusUnit')) : textValue(fieldValue(row, 'statusUnit'));
        status.append(node('div', 'cell-secondary', 'Proses: ' + proc + ' · Unit: ' + (normUnit || '—')));
      }

      const action = tableCell('', 'action-cell');
      action.style.textAlign = 'right';
      const button = node('button', 'btn btn-secondary btn-sm');
      button.append(icon('pencil'), document.createTextNode('Update'));
      button.type = 'button';

      const id = rowId(row);
      tr.dataset.rowId = id;
      if (id && id === state.selectedId && $('progressModal').open) tr.classList.add('is-selected');
      button.disabled = !id || !state.masterReady;
      button.setAttribute('aria-label', 'Update SPK ' + (textValue(fieldValue(row, 'namaCustomer')) || id));
      if (!id) button.title = 'Data tidak memiliki idSpk.';
      button.addEventListener('click', () => openUpdateModal(row, button));
      action.append(button);

      tr.append(customer, sales, type, leasing, status, action);
      return tr;
    }

    function syncStatusFilter() {
      const selected = $('filterStatus').value;
      document.querySelectorAll('[data-status-filter]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.statusFilter === selected));
      });
    }

    function renderRows() {
      syncStatusFilter();
      const body = $('spkTableBody');
      if (state.rowsLoading) {
        $('resultCount').textContent = 'Memuat data…';
        $('spkTable').setAttribute('aria-busy', 'true');
        drawTableMessage('Memuat SPK', 'Mengambil data untuk bulan yang dipilih.', 'loading');
        return;
      }

      $('spkTable').setAttribute('aria-busy', 'false');
      if (state.rowsError) {
        $('resultCount').textContent = 'Data tidak dapat dimuat';
        drawTableMessage('Gagal memuat data', state.rowsError, 'error');
        return;
      }

      const scope = $('filterScope') ? $('filterScope').value : 'all';
      const isOsScope = ['belum_do', 'bawaan', 'siap_do', 'aged'].includes(scope);
      const isAllTeamScope = isOsScope || scope === 'spk_resmi' || scope === 'realisasi_do';
      const filter = $('filterStatus').value;
      const yearFilter = $('filterYearSpv') ? $('filterYearSpv').value : '';
      const salesFilter = $('filterSalesSpv') ? $('filterSalesSpv').value : '';
      const teamFilter = ($('filterTeamWrap') && !$('filterTeamWrap').hidden && $('filterTeam')) ? $('filterTeam').value : '';
      const query = $('searchInput').value.trim().toLocaleLowerCase('id-ID');

      const dashHelpers = App.SpvDashboard || {};
      const selMonth = $('filterMonth') ? textValue($('filterMonth').value).toUpperCase() : '';
      const selPeriod = dashHelpers.parsePeriodValue
        ? dashHelpers.parsePeriodValue(selMonth + '|' + (yearFilter || new Date().getFullYear()))
        : { month: selMonth, year: yearFilter, monthIdx: 0, yearNum: Number(yearFilter || 0) };

      // Gunakan sumber data yang sama persis dengan Beranda (state.allTeamRows) untuk semua scope KPI
      const sourceRows = isAllTeamScope
        ? (Array.isArray(state.allTeamRows) && state.allTeamRows.length ? state.allTeamRows : state.rows)
        : state.rows;

      let allowedTeamSales = null;
      if (teamFilter && Array.isArray(state.salesList) && state.salesList.length) {
        allowedTeamSales = new Set(
          state.salesList
            .filter(s => typeof teamMatches === 'function' ? teamMatches(s.team, teamFilter) : textValue(s.team).toUpperCase() === teamFilter.toUpperCase())
            .map(s => nameKey(s.nama))
        );
      }

      const nowUtc = Date.now();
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
        } else if (yearFilter) {
          const rYear = textValue(fieldValue(row, 'tahun')) || (/(?:^|\D)(20\d{2})(?:\D|$)/.exec(textValue(fieldValue(row, 'tgl'))) || [])[1] || '';
          if (rYear !== yearFilter) return false;
        }

        const matchesStatus = !filter || statusValue(fieldValue(row, 'status')) === filter;
        if (!matchesStatus) return false;

        if (salesFilter && nameKey(fieldValue(row, 'sales')) !== nameKey(salesFilter)) return false;

        if (teamFilter) {
          const rowSf = textValue(fieldValue(row, 'sf'));
          const sfOk = typeof teamMatches === 'function' ? teamMatches(rowSf, teamFilter) : rowSf.toUpperCase() === teamFilter.toUpperCase();
          const salesOk = allowedTeamSales ? allowedTeamSales.has(nameKey(fieldValue(row, 'sales'))) : false;
          if (!sfOk && !salesOk) return false;
        }
        const searchable = [fieldValue(row, 'namaCustomer'), fieldValue(row, 'sales'), fieldValue(row, 'tipe'), fieldValue(row, 'leasing')]
          .map(textValue)
          .join(' ')
          .toLocaleLowerCase('id-ID');
        return !query || searchable.includes(query);
      });

      const officialCount = filtered.filter(r => ['VALID', 'APPROVE', 'DO'].includes(statusValue(fieldValue(r, 'status')))).length;
      const osCount = filtered.filter(r => ['PENDING', 'VALID', 'APPROVE'].includes(statusValue(fieldValue(r, 'status')))).length;
      const cancelCount = filtered.filter(r => statusValue(fieldValue(r, 'status')) === 'CANCEL').length;

      $('resultCount').replaceChildren(
        node('strong', '', String(filtered.length) + ' Transaksi'),
        document.createTextNode(isOsScope
          ? (' · ' + osCount + ' SPK Belum DO (termasuk SPK bawaan)')
          : (' · ' + officialCount + ' SPK Resmi · ' + osCount + ' Belum DO · ' + cancelCount + ' CANCEL'))
      );

      if (!filtered.length) {
        drawTableMessage(
          sourceRows.length ? 'Tidak ada hasil yang cocok' : 'Belum ada data SPK',
          sourceRows.length ? 'Ubah filter tampilan, status, atau kata kunci pencarian.' : 'Pilih bulan lain atau buat SPK baru.'
        );
        return;
      }

      const fragment = document.createDocumentFragment();
      filtered.forEach(row => {
        const carry = Boolean(isOsScope && dashHelpers.isCarryOverRow && dashHelpers.isCarryOverRow(row, selPeriod));
        fragment.append(rowElement(row, carry));
      });
      body.replaceChildren(fragment);
      refreshIcons();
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
      state.previousFocus = trigger;

      const customer = textValue(fieldValue(row, 'namaCustomer')) || 'Customer';
      const sales = textValue(fieldValue(row, 'sales'));
      $('modalCustomer').textContent = customer;
      const spkIdEl = $('modalSpkId');
      spkIdEl.replaceChildren(document.createTextNode('ID SPK: ' + idSpk + ' '));
      const copyIdBtn = node('button', 'btn-copy');
      copyIdBtn.type = 'button';
      copyIdBtn.style.marginLeft = '6px';
      copyIdBtn.append(icon('copy'), node('span', '', 'Salin ID'));
      copyIdBtn.addEventListener('click', () => copyWithTick(idSpk, copyIdBtn, 'Salin ID', 'Tersalin!'));
      spkIdEl.append(copyIdBtn);
      refreshIcons();
      $('modalContext').textContent = [
        sales,
        textValue(fieldValue(row, 'sf')),
        textValue(fieldValue(row, 'tipe')),
        textValue(fieldValue(row, 'varian'))
      ].filter(Boolean).join(' · ');

      document.querySelectorAll('#spkTableBody tr[data-row-id]').forEach(tr => {
        tr.classList.toggle('is-selected', tr.dataset.rowId === idSpk);
      });

      const { formatRupiahDisplay } = App.SpvFields;
      const curLeasing = textValue(fieldValue(row, 'leasing')).toUpperCase();
      const curMetode = textValue(fieldValue(row, 'metodeBayar')).toUpperCase() || (curLeasing === 'CASH' ? 'CASH' : 'KREDIT');

      EDIT_FIELDS.forEach(field => {
        if (field.name === 'metodeBayar') {
          setField('update', 'metodeBayar', curMetode);
          return;
        }
        if (['leasingOther', 'leasing2Other', 'leasing3Other'].includes(field.name)) {
          setField('update', field.name, '');
          return;
        }
        const value = fieldValue(row, field.name);
        if (['tglApprove', 'planDo', 'tglDo'].includes(field.name)) {
          setField('update', field.name, formatDateForEdit(value));
        } else if (field.currency) {
          setField('update', field.name, formatRupiahDisplay(value));
        } else {
          setField('update', field.name, value);
        }
      });
      if (typeof syncPaymentUI === 'function') syncPaymentUI('update');

      $('updateError').hidden = true;
      $('updateError').textContent = '';
      $('modalToastRegion').replaceChildren();
      $('progressModal').showModal();
      document.body.classList.add('progress-drawer-open');
      document.body.style.overflow = 'hidden';
      $('update_status').focus();
    }

    function closeUpdateModal() {
      if (state.updating) return;
      $('progressModal').close();
    }

    function handleModalClosed() {
      document.body.style.overflow = '';
      document.body.classList.remove('progress-drawer-open');
      document.querySelectorAll('#spkTableBody tr.is-selected').forEach(tr => tr.classList.remove('is-selected'));
      state.selectedId = null;
      $('modalToastRegion').replaceChildren();
      if (state.previousFocus && state.previousFocus.isConnected) state.previousFocus.focus();
      else if (state.tab === 'progress') $('tabProgress').focus();
      state.previousFocus = null;
    }

    return {
      renderRows,
      openUpdateModal,
      closeUpdateModal,
      handleModalClosed
    };
  }

  App.SpvProgress = { create: createProgressUI };
})(window);
