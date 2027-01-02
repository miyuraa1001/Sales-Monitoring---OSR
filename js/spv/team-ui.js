/**
 * Portal SPV — Accessible "Tim Saya" UI
 * Integrated sales performance (using Beranda analytics helpers), profile completeness,
 * desktop table + mobile vertical cards, profile detail drawer, and guarded Add/Edit drawer.
 */
(function (global) {
  'use strict';

  const App = (global.App = global.App || {});
  const { GRADES, DEMO_MODE } = App.Config;
  const {
    $,
    node,
    icon,
    refreshIcons,
    textValue,
    upper,
    setButtonLoading,
    flashButtonSuccess,
    gasRequest
  } = App.Utils;
  const { teamMatches } = App.Auth;
  const { fillSelect, formatDateIndonesian } = App.SpvFields;

  function toIsoDateInput(raw) {
    const str = textValue(raw);
    if (!str) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const dmy = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(str);
    if (dmy) return dmy[3] + '-' + dmy[2].padStart(2, '0') + '-' + dmy[1].padStart(2, '0');
    return '';
  }

  function createTeamUI(state, deps) {
    const { isSpvRestricted, optionsFor, toast, loadMaster, saveDemoTeamSales, openFilteredProgress } = deps;
    let activeProfileFilter = 'all'; // 'all' | 'incomplete'
    let editingOriginalNama = '';
    let saving = false;
    let formDirty = false;
    let previousFocus = null;
    let activeProfileItem = null;

    function getSelectedPeriod() {
      const dashHelpers = App.SpvDashboard || {};
      const el = $('teamPeriod') || $('dashPeriod');
      if (el && el.value && dashHelpers.parsePeriodValue) {
        return dashHelpers.parsePeriodValue(el.value);
      }
      return { month: '', year: '', monthIdx: 0, yearNum: 0 };
    }

    function visibleSales() {
      const list = Array.isArray(state.salesList) ? state.salesList : [];
      if (isSpvRestricted()) {
        return list.filter(s => teamMatches(s.team, state.spvTeam));
      }
      const teamFilter = ($('teamFilterSfWrap') && !$('teamFilterSfWrap').hidden && $('teamFilterSf'))
        ? $('teamFilterSf').value
        : '';
      if (teamFilter) {
        return list.filter(s => teamMatches(s.team, teamFilter));
      }
      return list;
    }

    function syncFilterControls() {
      const isAdmin = Boolean(state.user && state.user.role === 'ADMIN');
      const wrap = $('teamFilterSfWrap');
      const sel = $('teamFilterSf');
      if (wrap && sel) {
        wrap.hidden = !isAdmin;
        if (isAdmin) {
          fillSelect(sel, optionsFor('sf'), {
            placeholder: 'Semua Tim',
            noBlank: false,
            selected: sel.value || ''
          });
        } else {
          sel.value = '';
        }
      }
      if ($('addTeamSalesBtn')) $('addTeamSalesBtn').disabled = !state.masterReady;
      if ($('teamIdentityPill')) {
        const teamLabel = isSpvRestricted() ? state.spvTeam : 'Semua Tim';
        $('teamIdentityPill').textContent = teamLabel + ' · ' + (state.branch || 'D660');
        $('teamIdentityPill').hidden = !state.user;
      }

      document.querySelectorAll('#teamSummaryCards [data-team-filter]').forEach(card => {
        const act = card.dataset.teamFilter === activeProfileFilter;
        card.classList.toggle('is-active', act);
        card.setAttribute('aria-pressed', String(act));
      });
      document.querySelectorAll('[data-team-pill]').forEach(btn => {
        const act = btn.dataset.teamPill === activeProfileFilter;
        btn.classList.toggle('is-active', act);
        btn.setAttribute('aria-pressed', String(act));
      });
    }

    function drillToSalesSpk(salesName, scope) {
      if (typeof openFilteredProgress !== 'function') return;
      const p = getSelectedPeriod();
      openFilteredProgress({ scope, sales: salesName, period: p });
    }

    function drawLoading() {
      if ($('teamCountAll')) $('teamCountAll').textContent = '—';
      if ($('teamCountIncomplete')) $('teamCountIncomplete').textContent = '—';
      if ($('teamResultCount')) $('teamResultCount').textContent = 'Sedang memuat data tim...';
      if ($('teamIncompleteNote')) $('teamIncompleteNote').textContent = '';

      const frag = document.createDocumentFragment();
      for (let i = 0; i < 4; i++) {
        const tr = node('tr');
        tr.setAttribute('aria-hidden', 'true');
        [68, 54, 42, 36, 36, 40, 56, 62].forEach(w => {
          const td = node('td');
          const sk = node('span', 'skeleton-line');
          sk.style.width = w + '%';
          td.append(sk);
          tr.append(td);
        });
        frag.append(tr);
      }
      if ($('teamTableBody')) $('teamTableBody').replaceChildren(frag);

      if ($('teamMobileList')) {
        const mFrag = document.createDocumentFragment();
        mFrag.append(node('p', 'spv-loading-label', 'Sedang memuat data tim...'));
        for (let i = 0; i < 2; i++) {
          const card = node('div', 'update-mob-card');
          card.setAttribute('aria-hidden', 'true');
          const l1 = node('span', 'skeleton-line'); l1.style.width = '64%';
          const l2 = node('span', 'skeleton-line is-sm'); l2.style.width = '45%';
          card.append(l1, l2);
          mFrag.append(card);
        }
        $('teamMobileList').replaceChildren(mFrag);
      }
    }

    function drawEmptyOrError(mode, message) {
      const isErr = mode === 'error';
      if (isErr) {
        if ($('teamCountAll')) $('teamCountAll').textContent = '—';
        if ($('teamCountIncomplete')) $('teamCountIncomplete').textContent = '—';
      }
      const title = isErr ? 'Gagal memuat data tim. Silakan coba kembali.' : 'Tidak ada sales yang sesuai dengan pencarian.';
      const desc = isErr ? (message || '') : 'Coba ubah kata kunci pencarian atau reset filter.';

      const makeBtn = () => {
        const btn = node('button', 'btn btn-secondary', isErr ? 'Coba Lagi' : 'Reset Filter');
        btn.type = 'button';
        btn.addEventListener('click', () => {
          if (isErr) loadMaster();
          else resetTeamFilters();
        });
        return btn;
      };

      if ($('teamTableBody')) {
        const tr = node('tr', 'empty-row');
        const td = node('td', 'table-empty');
        td.colSpan = 8;
        td.append(node('p', 'empty-title', title));
        if (desc) td.append(node('p', 'empty-description', desc));
        const act = node('div', 'empty-actions');
        act.append(makeBtn());
        td.append(act);
        tr.append(td);
        $('teamTableBody').replaceChildren(tr);
      }
      if ($('teamMobileList')) {
        const card = node('div', 'update-state-card');
        card.append(node('p', 'empty-title', title));
        if (desc) card.append(node('p', 'empty-description', desc));
        card.append(makeBtn());
        $('teamMobileList').replaceChildren(card);
      }
    }

    function resetTeamFilters() {
      activeProfileFilter = 'all';
      if ($('teamSearchInput')) $('teamSearchInput').value = '';
      if ($('teamSortSelect')) $('teamSortSelect').value = 'name_asc';
      renderTeam();
    }

    function formatMetricCell(val, target, isHistMissing) {
      const wrap = node('div');
      const btn = node('button', 'spv-metric-link', target ? (val + ' / ' + target) : String(val));
      btn.type = 'button';
      wrap.append(btn);
      if (!target) {
        wrap.append(node('span', 'team-metric-sub', isHistMissing ? 'Target historis —' : 'Target belum ditetapkan'));
      }
      return { wrap, btn };
    }

    function desktopRow(item) {
      const s = item.sales;
      const H = App.SpvTeamHelpers;
      const tr = node('tr', 'spv-sales-row');

      // 1. Nama Sales (klik buka Detail Profil)
      const tdName = node('td');
      const nameBtn = node('button', 'spv-sales-name-btn', s.nama || '—');
      nameBtn.type = 'button';
      nameBtn.addEventListener('click', () => openProfileDrawer(item, nameBtn));
      tdName.append(nameBtn);

      // 2. Area / SSP
      const tdArea = node('td');
      tdArea.textContent = H.isProfilePlaceholder(s.area) ? 'Belum diisi' : s.area;

      // 3. Grade
      const tdGrade = node('td');
      tdGrade.textContent = H.isProfilePlaceholder(s.grade) ? 'Belum diisi' : s.grade;

      // 4. SPK
      const tdSpk = node('td', 'th-right');
      const spkCell = formatMetricCell(item.spk, item.targetSpk, item.targetIsHistoricalMissing);
      spkCell.btn.title = 'Lihat SPK resmi ' + s.nama;
      spkCell.btn.addEventListener('click', () => drillToSalesSpk(s.nama, 'spk_resmi'));
      tdSpk.append(spkCell.wrap);

      // 5. DO
      const tdDo = node('td', 'th-right');
      const doCell = formatMetricCell(item.doCount, item.targetDo, item.targetIsHistoricalMissing);
      doCell.btn.title = 'Lihat realisasi DO ' + s.nama;
      doCell.btn.addEventListener('click', () => drillToSalesSpk(s.nama, 'realisasi_do'));
      tdDo.append(doCell.wrap);

      // 6. Belum DO
      const tdOs = node('td', 'th-right');
      const osBtn = node('button', 'spv-metric-link' + (item.os > 0 ? ' is-os' : ''), String(item.os));
      osBtn.type = 'button';
      osBtn.title = 'Lihat SPK Belum DO ' + s.nama;
      osBtn.addEventListener('click', () => drillToSalesSpk(s.nama, 'belum_do'));
      tdOs.append(osBtn);

      // 7. Profil
      const tdProf = node('td');
      tdProf.append(node(
        'span',
        'status-badge ' + (item.profile.complete ? 'status-do' : 'status-pending'),
        item.profile.complete ? 'Lengkap' : 'Perlu Dilengkapi'
      ));

      // 8. Aksi (Lihat SPK + Edit/Lengkapi Profil)
      const tdAct = node('td', 'th-right');
      const actRow = node('div', 'team-actions-row');
      const spkLinkBtn = node('button', 'btn btn-secondary team-btn-act', 'Lihat SPK');
      spkLinkBtn.type = 'button';
      spkLinkBtn.addEventListener('click', () => drillToSalesSpk(s.nama, 'belum_do'));

      const editBtn = node('button', 'btn btn-secondary team-btn-act' + (item.profile.complete ? '' : ' team-btn-complete'));
      editBtn.type = 'button';
      editBtn.append(icon('pencil'), node('span', '', item.profile.complete ? 'Edit Profil' : 'Lengkapi Profil'));
      editBtn.disabled = !state.masterReady;
      editBtn.addEventListener('click', () => openModal(s, editBtn));

      actRow.append(spkLinkBtn, editBtn);
      tdAct.append(actRow);

      tr.append(tdName, tdArea, tdGrade, tdSpk, tdDo, tdOs, tdProf, tdAct);
      return tr;
    }

    function mobileCard(item) {
      const s = item.sales;
      const H = App.SpvTeamHelpers;
      const card = node('article', 'update-mob-card');

      const top = node('div', 'update-mob-top');
      const nameBtn = node('button', 'spv-sales-name-btn update-mob-name', s.nama || '—');
      nameBtn.type = 'button';
      nameBtn.addEventListener('click', () => openProfileDrawer(item, nameBtn));
      top.append(nameBtn);

      const areaTxt = H.isProfilePlaceholder(s.area) ? 'Area belum diisi' : s.area;
      const gradeTxt = H.isProfilePlaceholder(s.grade) ? 'Grade belum diisi' : ('Grade ' + s.grade);
      const sub = node('p', 'update-mob-meta', areaTxt + ' · ' + gradeTxt);

      const badgeRow = node('div', 'status-stack');
      badgeRow.append(node(
        'span',
        'status-badge ' + (item.profile.complete ? 'status-do' : 'status-pending'),
        item.profile.complete ? 'Profil Lengkap' : 'Profil Belum Lengkap'
      ));

      const metrics = node('div', 'team-mob-metrics');
      const mkMetric = (label, val, scope, isOs = false) => {
        const b = node('button', 'team-mob-metric-btn' + (isOs && val > 0 ? ' is-os' : ''));
        b.type = 'button';
        b.append(node('span', 'team-mob-metric-lbl', label), node('strong', 'team-mob-metric-val', String(val)));
        b.addEventListener('click', () => drillToSalesSpk(s.nama, scope));
        return b;
      };
      metrics.append(
        mkMetric('SPK', item.spk, 'spk_resmi'),
        mkMetric('DO', item.doCount, 'realisasi_do'),
        mkMetric('Belum DO', item.os, 'belum_do', true)
      );

      const actions = node('div', 'team-mob-actions');
      const btnSpk = node('button', 'btn btn-secondary', 'Lihat SPK');
      btnSpk.type = 'button';
      btnSpk.addEventListener('click', () => drillToSalesSpk(s.nama, 'belum_do'));

      const btnEdit = node('button', 'btn btn-secondary' + (item.profile.complete ? '' : ' team-btn-complete'), item.profile.complete ? 'Edit Profil' : 'Lengkapi Profil');
      btnEdit.type = 'button';
      btnEdit.disabled = !state.masterReady;
      btnEdit.addEventListener('click', () => openModal(s, btnEdit));

      actions.append(btnSpk, btnEdit);
      card.append(top, sub, badgeRow, metrics, actions);
      return card;
    }

    function renderTeam() {
      syncFilterControls();
      const body = $('teamTableBody');
      if (!body) return;

      if (state.masterLoading) {
        drawLoading();
        return;
      }
      if (!state.masterReady) {
        drawEmptyOrError('error', state.dashError || 'Data master belum berhasil dimuat.');
        return;
      }

      const dashHelpers = App.SpvDashboard || {};
      const H = App.SpvTeamHelpers;
      const period = getSelectedPeriod();
      const isCurrent = dashHelpers.isCurrentJakartaPeriod ? dashHelpers.isCurrentJakartaPeriod(period) : true;

      if ($('teamHistoricalNotice')) {
        $('teamHistoricalNotice').hidden = isCurrent;
        if (!isCurrent) {
          $('teamHistoricalNotice').textContent = 'Catatan periode historis: kolom Belum DO menunjukkan status transaksi terkini (bukan snapshot akhir bulan) dan target historis tidak diasumsikan dari target master saat ini.';
        }
      }

      const base = visibleSales();
      const allRows = Array.isArray(state.allTeamRows) ? state.allTeamRows : [];
      const metrics = H.computeSalesMetrics(base, allRows, period, dashHelpers, { isCurrentPeriod: isCurrent });

      const incompleteCount = metrics.filter(m => !m.profile.complete).length;
      if ($('teamCountAll')) $('teamCountAll').textContent = String(metrics.length);
      if ($('teamCountIncomplete')) $('teamCountIncomplete').textContent = String(incompleteCount);

      const q = textValue($('teamSearchInput') ? $('teamSearchInput').value : '').toLocaleLowerCase('id-ID');
      let filtered = metrics.filter(m => {
        if (activeProfileFilter === 'incomplete' && m.profile.complete) return false;
        if (!q) return true;
        const s = m.sales;
        return [s.nama, s.team, s.area, s.grade, s.npk].map(textValue).join(' ').toLocaleLowerCase('id-ID').includes(q);
      });

      const sortBy = $('teamSortSelect') ? $('teamSortSelect').value : 'name_asc';
      filtered = H.sortTeamSales(filtered, sortBy);

      if ($('teamResultCount')) {
        $('teamResultCount').replaceChildren(
          node('strong', '', String(filtered.length) + ' sales ditampilkan'),
          document.createTextNode(' dari ' + metrics.length + ' anggota tim')
        );
      }
      if ($('teamIncompleteNote')) {
        $('teamIncompleteNote').textContent = incompleteCount > 0
          ? incompleteCount + ' profil perlu dilengkapi'
          : 'Seluruh profil anggota tim sudah lengkap';
      }

      if (!filtered.length) {
        drawEmptyOrError('empty');
        return;
      }

      const dFrag = document.createDocumentFragment();
      const mFrag = document.createDocumentFragment();
      filtered.forEach(item => {
        dFrag.append(desktopRow(item));
        mFrag.append(mobileCard(item));
      });
      body.replaceChildren(dFrag);
      if ($('teamMobileList')) $('teamMobileList').replaceChildren(mFrag);
      refreshIcons();
    }

    /* ======================================================================
       Detail Profil Sales Slide-Over Drawer
       ====================================================================== */

    function openProfileDrawer(item, trigger) {
      activeProfileItem = item;
      previousFocus = trigger || document.activeElement;
      const s = item.sales;
      const H = App.SpvTeamHelpers;

      $('profDrawerName').textContent = s.nama || 'Detail Profil Sales';
      $('profDrawerSub').textContent = [s.team || '—', H.isProfilePlaceholder(s.area) ? 'Area belum diisi' : s.area].join(' · ');

      const tglIndo = H.isProfilePlaceholder(s.tglMasuk) ? 'Belum diisi' : (formatDateIndonesian(s.tglMasuk) || textValue(s.tglMasuk));
      const tenure = H.isProfilePlaceholder(s.tglMasuk) ? '' : H.formatTenure(s.tglMasuk);

      const container = $('profDrawerBody');
      container.replaceChildren();

      if (!item.profile.complete) {
        const box = node('div', 'team-missing-box');
        box.append(
          node('strong', '', 'Profil Belum Lengkap'),
          document.createTextNode('Field yang perlu dilengkapi: ' + item.profile.missing.join(', ') + '.')
        );
        container.append(box);
      }

      const infoCard = node('section', 'update-section-card');
      infoCard.append(node('h3', 'update-sec-title', 'Identitas Sales'));
      const grid = node('div', 'team-profile-grid');
      const addItem = (lbl, val) => {
        const el = node('div', 'review-item');
        el.append(node('span', 'review-label', lbl), node('span', 'review-value', val || 'Belum diisi'));
        grid.append(el);
      };
      addItem('Nama Sales', s.nama);
      addItem('Tim / SF', s.team);
      addItem('Grade', H.isProfilePlaceholder(s.grade) ? 'Belum diisi' : s.grade);
      addItem('Area / SSP', H.isProfilePlaceholder(s.area) ? 'Belum diisi' : s.area);
      addItem('NPK', H.isProfilePlaceholder(s.npk) ? 'Belum diisi' : textValue(s.npk));
      addItem('Tanggal Masuk', tglIndo);
      if (tenure) addItem('Masa Kerja', tenure);
      infoCard.append(grid);
      container.append(infoCard);

      const perfCard = node('section', 'update-section-card');
      perfCard.append(node('h3', 'update-sec-title', 'Performa & Target Periode Terpilih'));
      const pGrid = node('div', 'team-profile-grid');
      const addPerf = (lbl, val) => {
        const el = node('div', 'review-item');
        el.append(node('span', 'review-label', lbl), node('span', 'review-value', val));
        pGrid.append(el);
      };
      addPerf('SPK Resmi', String(item.spk));
      addPerf('Target SPK', item.targetSpk ? String(item.targetSpk) : (item.targetIsHistoricalMissing ? 'Target historis belum tersedia' : 'Target belum ditetapkan'));
      addPerf('Realisasi DO', String(item.doCount));
      addPerf('Target DO', item.targetDo ? String(item.targetDo) : (item.targetIsHistoricalMissing ? 'Target historis belum tersedia' : 'Target belum ditetapkan'));
      addPerf('SPK Belum DO', String(item.os));
      perfCard.append(pGrid);
      container.append(perfCard);

      if ($('profEditBtnLabel')) {
        $('profEditBtnLabel').textContent = item.profile.complete ? 'Edit Profil' : 'Lengkapi Profil';
      }
      if ($('profEditBtn')) $('profEditBtn').disabled = !state.masterReady;

      $('salesProfileDrawer').showModal();
      document.body.style.overflow = 'hidden';
      refreshIcons();
    }

    function closeProfileDrawer() {
      if ($('salesProfileDrawer') && $('salesProfileDrawer').open) $('salesProfileDrawer').close();
    }

    /* ======================================================================
       Add / Edit Sales Drawer (with Rename Lock & Unsaved Guard)
       ====================================================================== */

    function syncJoinDatePill() {
      const inp = $('teamSales_tglMasuk');
      const pill = $('teamJoinDatePill');
      if (!inp || !pill) return;
      const formatted = formatDateIndonesian(inp.value);
      if (formatted) {
        pill.textContent = 'Tanggal terpilih: ' + formatted;
        pill.hidden = false;
      } else {
        pill.hidden = true;
      }
    }

    function openModal(sales = null, trigger = null) {
      if (!state.masterReady || saving) return;
      const H = App.SpvTeamHelpers;
      previousFocus = trigger || document.activeElement;
      editingOriginalNama = sales ? textValue(sales.nama) : '';
      formDirty = false;
      const isEdit = Boolean(editingOriginalNama);

      $('teamModalTitle').textContent = isEdit ? 'Edit Profil Sales' : 'Tambah Sales Baru';
      $('teamModalContext').textContent = isEdit
        ? 'Lengkapi NPK, tanggal masuk, area, atau grade untuk ' + sales.nama + '.'
        : 'Sales baru akan langsung tersimpan ke Master Data dan muncul di form Input SPK.';

      fillSelect($('teamSales_team'), optionsFor('sf'), {
        placeholder: 'Pilih tim / SF',
        selected: isSpvRestricted() ? state.spvTeam : (sales ? sales.team : ''),
        keepUnknown: true
      });
      $('teamSales_team').disabled = isSpvRestricted();

      fillSelect($('teamSales_grade'), GRADES.map(g => ({ value: g, label: g })), {
        placeholder: 'Pilih grade',
        selected: sales && !H.isProfilePlaceholder(sales.grade) ? upper(sales.grade) : '',
        keepUnknown: false
      });

      fillSelect($('teamSales_area'), optionsFor('cabang'), {
        placeholder: 'Pilih area / SSP',
        selected: sales && !H.isProfilePlaceholder(sales.area) ? upper(sales.area) : '',
        keepUnknown: true
      });

      // Kunci nama sales existing untuk mencegah rusaknya relasi SPK ALL & Log_Sales_Bulanan
      const namaEl = $('teamSales_nama');
      namaEl.value = sales ? textValue(sales.nama) : '';
      namaEl.readOnly = isEdit && isSpvRestricted();
      namaEl.disabled = isEdit && isSpvRestricted();
      if ($('teamSales_nama_help')) {
        $('teamSales_nama_help').textContent = isEdit && isSpvRestricted()
          ? 'Nama sales terkunci karena menjadi kunci transaksi SPK dan log bulanan. Hubungi Admin jika perlu koreksi nama.'
          : 'Pastikan nama lengkap sesuai data resmi cabang.';
      }

      const npkVal = sales && !H.isProfilePlaceholder(sales.npk) ? textValue(sales.npk) : '';
      $('teamSales_npk').value = npkVal;
      if ($('teamSales_npk_help')) {
        $('teamSales_npk_help').textContent = npkVal
          ? 'NPK sudah tercatat (angka 0 di depan tetap terjaga). Ubah hanya jika terjadi kesalahan pencatatan.'
          : 'Disimpan sebagai teks (angka 0 di depan tetap terjaga).';
      }

      $('teamSales_tglMasuk').value = sales && !H.isProfilePlaceholder(sales.tglMasuk) ? toIsoDateInput(sales.tglMasuk) : '';
      syncJoinDatePill();

      $('teamModalError').hidden = true;
      $('teamModalError').textContent = '';
      if ($('teamModalErrorActions')) $('teamModalErrorActions').hidden = true;
      $('teamSalesModal').showModal();
      document.body.style.overflow = 'hidden';
      refreshIcons();
      (isEdit && isSpvRestricted() ? $('teamSales_grade') : namaEl).focus();
    }

    function requestCloseModal(force = false) {
      if (saving) return;
      if (!force && formDirty && $('discardTeamModal') && typeof $('discardTeamModal').showModal === 'function') {
        if (!$('discardTeamModal').open) $('discardTeamModal').showModal();
        return;
      }
      formDirty = false;
      if ($('teamSalesModal').open) $('teamSalesModal').close();
    }

    function handleModalClosed() {
      document.body.style.overflow = '';
      editingOriginalNama = '';
      formDirty = false;
      if (previousFocus && previousFocus.isConnected && typeof previousFocus.focus === 'function') {
        previousFocus.focus();
      }
      previousFocus = null;
    }

    async function handleSubmit(event) {
      event.preventDefault();
      if (saving || !state.masterReady) return;

      const H = App.SpvTeamHelpers;
      const check = H.validateTeamSalesInput({
        nama: $('teamSales_nama').value,
        team: $('teamSales_team').value,
        grade: $('teamSales_grade').value,
        area: $('teamSales_area').value,
        npk: $('teamSales_npk').value,
        tglMasuk: $('teamSales_tglMasuk').value
      }, state.salesList, {
        originalNama: editingOriginalNama,
        lockedTeamSf: isSpvRestricted() ? state.spvTeam : '',
        lockRename: isSpvRestricted()
      });

      if (!check.ok) {
        $('teamModalError').textContent = check.error;
        $('teamModalError').hidden = false;
        return;
      }

      saving = true;
      $('teamModalError').hidden = true;
      if ($('teamModalErrorActions')) $('teamModalErrorActions').hidden = true;
      $('closeTeamModal').disabled = true;
      $('cancelTeamModal').disabled = true;
      setButtonLoading($('submitTeamSales'), true, 'Simpan Data Sales', 'Menyimpan...', 'save');

      const salesPayload = check.payload;
      let ok = false;
      try {
        if (DEMO_MODE) {
          saveDemoTeamSales(editingOriginalNama, salesPayload);
        } else {
          await gasRequest('saveTeamSales', {
            branch: state.branch,
            post: {
              action: 'saveTeamSales',
              branch: state.branch,
              originalNama: editingOriginalNama,
              sales: salesPayload
            },
            timeoutMs: 25000
          });
        }
        ok = true;
        if (global.parent && global.parent !== global) {
          const targetOrigin = (global.location && global.location.origin && global.location.origin !== 'null') ? global.location.origin : '*';
          try { global.parent.postMessage({ type: 'SPK_MUTATED' }, targetOrigin); } catch (_) {}
        }
      } catch (err) {
        const msg = (err && err.message) ? String(err.message) : 'Gagal menyimpan data sales.';
        const isTimeout = /timeout|abort|waktu habis|terlalu lama/i.test(msg);
        $('teamModalError').textContent = isTimeout
          ? 'Koneksi melampaui batas waktu. Verifikasi data tim terlebih dahulu sebelum mengirim ulang agar tidak terjadi duplikasi.'
          : msg;
        $('teamModalError').hidden = false;
        if ($('teamModalErrorActions')) $('teamModalErrorActions').hidden = false;
        if ($('teamVerifyBtn')) $('teamVerifyBtn').hidden = !isTimeout;
        toast('error', 'Gagal menyimpan data sales', msg);
      } finally {
        saving = false;
        $('closeTeamModal').disabled = false;
        $('cancelTeamModal').disabled = false;
        setButtonLoading($('submitTeamSales'), false, 'Simpan Data Sales', 'Menyimpan...', 'save');
      }

      if (ok) {
        formDirty = false;
        flashButtonSuccess($('submitTeamSales'), 'Tersimpan', 'Simpan Data Sales', 'save', 800);
        toast(
          'success',
          editingOriginalNama ? 'Data sales diperbarui' : 'Sales baru ditambahkan',
          salesPayload.nama + ' · ' + salesPayload.team + (salesPayload.npk ? ' · NPK ' + salesPayload.npk : '')
        );
        global.setTimeout(async () => {
          requestCloseModal(true);
          await loadMaster();
          renderTeam();
        }, 300);
      }
    }

    function bindEvents() {
      if ($('addTeamSalesBtn')) $('addTeamSalesBtn').addEventListener('click', e => openModal(null, e.currentTarget));
      if ($('teamPeriod')) $('teamPeriod').addEventListener('change', renderTeam);
      if ($('teamSortSelect')) $('teamSortSelect').addEventListener('change', renderTeam);
      if ($('teamFilterSf')) $('teamFilterSf').addEventListener('change', renderTeam);
      if ($('refreshTeamBtn')) $('refreshTeamBtn').addEventListener('click', () => loadMaster());

      let searchTimer = null;
      if ($('teamSearchInput')) {
        $('teamSearchInput').addEventListener('input', () => {
          clearTimeout(searchTimer);
          searchTimer = setTimeout(renderTeam, 160);
        });
      }

      document.querySelectorAll('#teamSummaryCards [data-team-filter]').forEach(card => {
        card.addEventListener('click', () => {
          activeProfileFilter = card.dataset.teamFilter;
          renderTeam();
        });
      });
      document.querySelectorAll('[data-team-pill]').forEach(btn => {
        btn.addEventListener('click', () => {
          activeProfileFilter = btn.dataset.teamPill;
          renderTeam();
        });
      });

      // Profile detail drawer events
      if ($('closeProfDrawer')) $('closeProfDrawer').addEventListener('click', closeProfileDrawer);
      if ($('salesProfileDrawer')) {
        $('salesProfileDrawer').addEventListener('close', () => {
          document.body.style.overflow = '';
          if (previousFocus && previousFocus.isConnected && typeof previousFocus.focus === 'function') previousFocus.focus();
        });
        $('salesProfileDrawer').addEventListener('click', e => {
          if (e.target !== $('salesProfileDrawer')) return;
          const b = $('salesProfileDrawer').getBoundingClientRect();
          if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) closeProfileDrawer();
        });
      }
      if ($('profViewSpkBtn')) {
        $('profViewSpkBtn').addEventListener('click', () => {
          const item = activeProfileItem;
          closeProfileDrawer();
          if (item && item.sales) drillToSalesSpk(item.sales.nama, 'belum_do');
        });
      }
      if ($('profEditBtn')) {
        $('profEditBtn').addEventListener('click', () => {
          const item = activeProfileItem;
          closeProfileDrawer();
          if (item && item.sales) openModal(item.sales, null);
        });
      }

      // Add/Edit Sales drawer events
      if ($('teamSalesForm')) {
        $('teamSalesForm').addEventListener('input', () => { formDirty = true; });
        $('teamSalesForm').addEventListener('change', () => { formDirty = true; });
        $('teamSalesForm').addEventListener('submit', handleSubmit);
      }
      if ($('teamSales_tglMasuk')) $('teamSales_tglMasuk').addEventListener('change', syncJoinDatePill);
      if ($('closeTeamModal')) $('closeTeamModal').addEventListener('click', () => requestCloseModal(false));
      if ($('cancelTeamModal')) $('cancelTeamModal').addEventListener('click', () => requestCloseModal(false));
      if ($('teamSalesModal')) {
        $('teamSalesModal').addEventListener('cancel', e => { e.preventDefault(); requestCloseModal(false); });
        $('teamSalesModal').addEventListener('close', handleModalClosed);
        $('teamSalesModal').addEventListener('click', e => {
          if (e.target !== $('teamSalesModal')) return;
          const b = $('teamSalesModal').getBoundingClientRect();
          if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) requestCloseModal(false);
        });
      }
      if ($('teamRetryBtn')) $('teamRetryBtn').addEventListener('click', () => $('teamSalesForm').requestSubmit());
      if ($('teamVerifyBtn')) {
        $('teamVerifyBtn').addEventListener('click', async () => {
          await loadMaster();
          toast('info', 'Data tim diverifikasi', 'Daftar sales terbaru telah dimuat ulang dari server.');
        });
      }

      // Discard confirmation modal
      const closeDiscard = () => {
        if ($('discardTeamModal') && $('discardTeamModal').open) $('discardTeamModal').close();
      };
      if ($('closeDiscardTeamModal')) $('closeDiscardTeamModal').addEventListener('click', closeDiscard);
      if ($('stayTeamBtn')) $('stayTeamBtn').addEventListener('click', closeDiscard);
      if ($('confirmDiscardTeamBtn')) {
        $('confirmDiscardTeamBtn').addEventListener('click', () => {
          closeDiscard();
          requestCloseModal(true);
        });
      }
    }

    return {
      renderTeam,
      bindEvents,
      openProfileDrawer,
      openModal
    };
  }

  App.SpvTeam = { create: createTeamUI };
})(window);
