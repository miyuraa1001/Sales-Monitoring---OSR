/**
 * Portal SPV — Team Management UI ("Tim Saya")
 * Allows SPV (strictly within their own team) and ADMIN (all teams) to add new sales
 * and edit incomplete sales details (NPK, Tanggal Masuk, Area, Grade) directly into Master_Data (A:H).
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
    nameKey,
    setButtonLoading,
    flashButtonSuccess,
    gasRequest
  } = App.Utils;
  const { teamMatches } = App.Auth;
  const { fillSelect } = App.SpvFields;

  function toIsoDateInput(raw) {
    const str = textValue(raw);
    if (!str) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const dmy = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(str);
    if (dmy) {
      return dmy[3] + '-' + dmy[2].padStart(2, '0') + '-' + dmy[1].padStart(2, '0');
    }
    return '';
  }

  function displayJoinDate(raw) {
    const iso = toIsoDateInput(raw);
    if (!iso) return textValue(raw);
    const parts = iso.split('-');
    return parts[2] + '/' + parts[1] + '/' + parts[0];
  }

  function isPlaceholder(val) {
    const s = textValue(val).toLowerCase();
    return !s || s === '(kosong)' || s === '(konfirmasi)' || s === '-';
  }

  function createTeamUI(state, deps) {
    const { isSpvRestricted, optionsFor, toast, loadMaster, saveDemoTeamSales } = deps;
    let editingOriginalNama = '';
    let saving = false;
    let previousFocus = null;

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
      const addBtn = $('addTeamSalesBtn');
      if (addBtn) addBtn.disabled = !state.masterReady;
      const desc = $('teamPanelDesc');
      if (desc) {
        desc.textContent = isSpvRestricted()
          ? 'Kelola anggota ' + state.spvTeam + ' — tambah sales baru atau lengkapi NPK, tanggal masuk, area, dan grade.'
          : 'Kelola seluruh anggota tim sales cabang — tambah sales baru atau lengkapi NPK, tanggal masuk, area, dan grade.';
      }
    }

    function renderTeam() {
      syncFilterControls();
      const body = $('teamTableBody');
      if (!body) return;

      if (state.masterLoading) {
        $('teamResultCount').textContent = 'Memuat data tim…';
        $('teamIncompleteNote').textContent = '';
        const frag = document.createDocumentFragment();
        for (let i = 0; i < 4; i++) {
          const tr = node('tr');
          ['70%', '58%', '64%', '48%', '54%', 'is-pill'].forEach(w => {
            const td = node('td');
            const sk = node('span', w === 'is-pill' ? 'skeleton-line is-pill' : 'skeleton-line');
            if (w !== 'is-pill') sk.style.width = w;
            td.append(sk);
            tr.append(td);
          });
          frag.append(tr);
        }
        body.replaceChildren(frag);
        return;
      }

      const base = visibleSales();
      const q = textValue($('teamSearchInput') ? $('teamSearchInput').value : '').toLowerCase();
      const filtered = base.filter(s => {
        if (!q) return true;
        return [s.nama, s.team, s.area, s.grade, s.npk].map(textValue).join(' ').toLowerCase().includes(q);
      });

      const incompleteCount = base.filter(s => isPlaceholder(s.npk) || isPlaceholder(s.tglMasuk) || isPlaceholder(s.area) || isPlaceholder(s.grade)).length;
      $('teamResultCount').replaceChildren(
        node('strong', '', String(filtered.length)),
        document.createTextNode(' dari ' + base.length + ' sales')
      );
      $('teamIncompleteNote').textContent = incompleteCount > 0
        ? incompleteCount + ' sales perlu dilengkapi (NPK / Tgl Masuk / Area)'
        : 'Seluruh profil sales sudah lengkap';

      if (!filtered.length) {
        const tr = node('tr', 'empty-row');
        const td = node('td', 'table-empty');
        td.colSpan = 6;
        td.append(
          node('p', 'empty-title', base.length ? 'Tidak ada sales yang cocok' : 'Belum ada data sales pada tim ini'),
          node('p', 'empty-description', base.length ? 'Ubah kata kunci pencarian.' : 'Klik "Tambah Sales" untuk menambahkan anggota tim baru.')
        );
        tr.append(td);
        body.replaceChildren(tr);
        return;
      }

      const frag = document.createDocumentFragment();
      filtered.forEach(s => {
        const tr = node('tr');
        tr.setAttribute('role', 'row');
        const incomplete = isPlaceholder(s.npk) || isPlaceholder(s.tglMasuk) || isPlaceholder(s.area) || isPlaceholder(s.grade);

        const tdName = node('td', 'customer-cell');
        tdName.setAttribute('role', 'cell');
        tdName.append(node('div', 'cell-primary', s.nama || '—'));
        if (incomplete) {
          tdName.append(node('span', 'status-badge status-pending', 'Perlu dilengkapi'));
        }

        const tdTeam = node('td');
        tdTeam.setAttribute('role', 'cell');
        tdTeam.dataset.label = 'Team / SF';
        tdTeam.textContent = s.team || '—';

        const tdGradeArea = node('td');
        tdGradeArea.setAttribute('role', 'cell');
        tdGradeArea.dataset.label = 'Grade & Area';
        tdGradeArea.append(
          node('div', 'cell-primary', isPlaceholder(s.area) ? 'Belum diisi' : s.area),
          node('div', 'cell-secondary', 'Grade: ' + (isPlaceholder(s.grade) ? 'Belum diisi' : s.grade))
        );

        const tdNpk = node('td');
        tdNpk.setAttribute('role', 'cell');
        tdNpk.dataset.label = 'NPK';
        tdNpk.textContent = isPlaceholder(s.npk) ? 'Belum diisi' : s.npk;

        const tdDate = node('td');
        tdDate.setAttribute('role', 'cell');
        tdDate.dataset.label = 'Tgl Masuk';
        tdDate.textContent = isPlaceholder(s.tglMasuk) ? 'Belum diisi' : displayJoinDate(s.tglMasuk);

        const tdAct = node('td', 'action-cell');
        tdAct.setAttribute('role', 'cell');
        tdAct.style.textAlign = 'right';
        const editBtn = node('button', 'btn btn-secondary btn-sm');
        editBtn.type = 'button';
        editBtn.append(icon('pencil'), node('span', '', 'Edit'));
        editBtn.addEventListener('click', () => openModal(s, editBtn));
        tdAct.append(editBtn);

        tr.append(tdName, tdTeam, tdGradeArea, tdNpk, tdDate, tdAct);
        frag.append(tr);
      });

      body.replaceChildren(frag);
      refreshIcons();
    }

    function openModal(sales = null, trigger = null) {
      if (!state.masterReady || saving) return;
      previousFocus = trigger || document.activeElement;
      editingOriginalNama = sales ? textValue(sales.nama) : '';

      $('teamModalTitle').textContent = sales ? 'Edit Info Sales' : 'Tambah Sales Baru';
      $('teamModalContext').textContent = sales
        ? 'Perbarui NPK, tanggal masuk, area, atau grade untuk ' + sales.nama + '.'
        : 'Sales baru akan langsung tersimpan ke Master Data dan muncul di form Input SPK.';

      fillSelect($('teamSales_team'), optionsFor('sf'), {
        placeholder: 'Pilih team / SF',
        selected: isSpvRestricted() ? state.spvTeam : (sales ? sales.team : ''),
        keepUnknown: true
      });
      $('teamSales_team').disabled = isSpvRestricted();

      fillSelect($('teamSales_grade'), GRADES.map(g => ({ value: g, label: g })), {
        placeholder: 'Pilih grade',
        selected: sales && !isPlaceholder(sales.grade) ? upper(sales.grade) : '',
        keepUnknown: false
      });

      fillSelect($('teamSales_area'), optionsFor('cabang'), {
        placeholder: 'Pilih area / SSP',
        selected: sales && !isPlaceholder(sales.area) ? upper(sales.area) : '',
        keepUnknown: true
      });

      $('teamSales_nama').value = sales ? textValue(sales.nama) : '';
      $('teamSales_npk').value = sales && !isPlaceholder(sales.npk) ? textValue(sales.npk) : '';
      $('teamSales_tglMasuk').value = sales && !isPlaceholder(sales.tglMasuk) ? toIsoDateInput(sales.tglMasuk) : '';

      $('teamModalError').hidden = true;
      $('teamModalError').textContent = '';
      $('teamSalesModal').showModal();
      document.body.style.overflow = 'hidden';
      $('teamSales_nama').focus();
    }

    function closeModal() {
      if (saving) return;
      if ($('teamSalesModal').open) $('teamSalesModal').close();
    }

    function handleModalClosed() {
      document.body.style.overflow = '';
      editingOriginalNama = '';
      if (previousFocus && previousFocus.isConnected && typeof previousFocus.focus === 'function') {
        previousFocus.focus();
      }
      previousFocus = null;
    }

    async function handleSubmit(event) {
      event.preventDefault();
      if (saving || !state.masterReady) return;

      const nama = textValue($('teamSales_nama').value).replace(/\s+/g, ' ');
      const team = isSpvRestricted() ? state.spvTeam : upper($('teamSales_team').value);
      const grade = upper($('teamSales_grade').value);
      const area = upper($('teamSales_area').value);
      const npk = textValue($('teamSales_npk').value);
      const tglMasuk = textValue($('teamSales_tglMasuk').value);

      if (!nama || !team || !grade || !area) {
        $('teamModalError').textContent = 'Nama sales, Team/SF, Grade, dan Area wajib diisi.';
        $('teamModalError').hidden = false;
        return;
      }

      // Validasi duplikasi lokal cepat
      const dupName = (state.salesList || []).some(s =>
        nameKey(s.nama) === nameKey(nama) && nameKey(s.nama) !== nameKey(editingOriginalNama)
      );
      if (dupName) {
        $('teamModalError').textContent = 'Nama sales "' + nama + '" sudah terdaftar.';
        $('teamModalError').hidden = false;
        return;
      }
      if (npk) {
        const dupNpk = (state.salesList || []).some(s =>
          !isPlaceholder(s.npk) && nameKey(s.npk) === nameKey(npk) && nameKey(s.nama) !== nameKey(editingOriginalNama)
        );
        if (dupNpk) {
          $('teamModalError').textContent = 'NPK "' + npk + '" sudah digunakan oleh sales lain.';
          $('teamModalError').hidden = false;
          return;
        }
      }

      saving = true;
      $('teamModalError').hidden = true;
      $('closeTeamModal').disabled = true;
      $('cancelTeamModal').disabled = true;
      setButtonLoading($('submitTeamSales'), true, 'Simpan Data Sales', 'Menyimpan…', 'save');

      const salesPayload = { nama, team, grade, area, npk, tglMasuk };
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
        $('teamModalError').textContent = err.message || 'Gagal menyimpan data sales.';
        $('teamModalError').hidden = false;
        toast('error', 'Gagal menyimpan data sales', err.message);
      } finally {
        saving = false;
        $('closeTeamModal').disabled = false;
        $('cancelTeamModal').disabled = false;
        setButtonLoading($('submitTeamSales'), false, 'Simpan Data Sales', 'Menyimpan…', 'save');
      }

      if (ok) {
        flashButtonSuccess($('submitTeamSales'), 'Tersimpan', 'Simpan Data Sales', 'save', 800);
        toast(
          'success',
          editingOriginalNama ? 'Data sales diperbarui' : 'Sales baru ditambahkan',
          nama + ' · ' + team + (npk ? ' · NPK ' + npk : '')
        );
        global.setTimeout(async () => {
          closeModal();
          await loadMaster();
          renderTeam();
        }, 350);
      }
    }

    function bindEvents() {
      if ($('addTeamSalesBtn')) $('addTeamSalesBtn').addEventListener('click', e => openModal(null, e.currentTarget));
      if ($('teamSearchInput')) $('teamSearchInput').addEventListener('input', renderTeam);
      if ($('teamFilterSf')) $('teamFilterSf').addEventListener('change', renderTeam);
      if ($('refreshTeamBtn')) $('refreshTeamBtn').addEventListener('click', () => loadMaster());
      if ($('closeTeamModal')) $('closeTeamModal').addEventListener('click', closeModal);
      if ($('cancelTeamModal')) $('cancelTeamModal').addEventListener('click', closeModal);
      if ($('teamSalesModal')) {
        $('teamSalesModal').addEventListener('cancel', e => { e.preventDefault(); closeModal(); });
        $('teamSalesModal').addEventListener('close', handleModalClosed);
        $('teamSalesModal').addEventListener('click', e => {
          if (e.target !== $('teamSalesModal')) return;
          const b = $('teamSalesModal').getBoundingClientRect();
          if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) closeModal();
        });
      }
      if ($('teamSalesForm')) $('teamSalesForm').addEventListener('submit', handleSubmit);
    }

    return {
      renderTeam,
      bindEvents
    };
  }

  App.SpvTeam = { create: createTeamUI };
})(window);
