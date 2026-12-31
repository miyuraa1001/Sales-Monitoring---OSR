/**
 * Admin Master Data UI:
 * Inline Sales & Target editor, Dropdown tag cards, Add Sales modal,
 * draft validation, and persistence trigger.
 */
(function (global) {
  'use strict';

  const App = (global.App = global.App || {});
  const { GRADES, DROPDOWN_GROUPS, DEMO_MODE } = App.Config;
  const {
    $,
    node,
    icon,
    refreshIcons,
    text,
    textValue,
    upper,
    nameKey,
    clone,
    fmt,
    setButtonLoading,
    flashButtonSuccess
  } = App.Utils;
  const { normalizeOptions } = App.AdminAnalytics;

  function createMasterUI(state, deps) {
    const { fillSelect, showEmpty, toast, setConnection, saveMasterData, renderDashboard } = deps;

    function updateMasterControls() {
      $('saveMasterBtn').disabled = !state.masterReady || !state.dirty || state.saving || state.masterLoading;
      $('addSalesBtn').disabled = !state.masterReady || state.saving || state.masterLoading;
      $('searchSales').disabled = !state.masterReady || state.saving;
      const status = $('draftStatus');
      status.dataset.dirty = String(state.dirty);
      status.textContent = state.saving
        ? 'Menyimpan perubahan…'
        : state.masterLoading
          ? 'Memuat master data…'
          : !state.masterReady
            ? 'Master data belum tersedia'
            : state.dirty
              ? 'Ada perubahan yang belum disimpan'
              : 'Semua perubahan tersimpan';

      const stickyBar = $('masterStickySaveBar');
      const stickyBtn = $('masterStickySaveBtn');
      if (stickyBar) stickyBar.hidden = !(state.dirty || state.saving);
      if (stickyBtn) stickyBtn.disabled = !state.masterReady || !state.dirty || state.saving || state.masterLoading;
    }

    function markDirty() {
      state.dirty = true;
      updateMasterControls();
    }

    function filteredDraftSales() {
      const query = nameKey($('searchSales').value);
      return state.draftSales
        .map((sales, index) => ({ sales, index }))
        .filter(({ sales }) => !query || [sales.nama, sales.team, sales.grade, sales.area, sales.npk].map(nameKey).join(' ').includes(query));
    }

    function createEditableInput(sales, index, key, type, label, className = '') {
      const input = node('input', 'field-control ' + className);
      input.type = type;
      input.value = sales[key] ?? '';
      input.setAttribute('aria-label', label + ' — ' + (sales.nama || 'Sales baru'));
      input.disabled = state.saving;
      if (type === 'number') {
        input.min = '0';
        input.step = '1';
        input.required = true;
      }
      input.addEventListener('input', () => {
        if (!state.draftSales[index]) return;
        state.draftSales[index][key] = type === 'number' ? (input.value === '' ? '' : Number(input.value)) : input.value;
        input.setAttribute('aria-invalid', String(type === 'number' && (!input.validity.valid || !Number.isSafeInteger(Number(input.value)))));
        markDirty();
      });
      input.addEventListener('change', () => {
        if (type === 'text') {
          const value = textValue(input.value);
          state.draftSales[index][key] = value;
          input.value = value;
        }
      });
      return input;
    }

    function createEditableSelect(sales, index, key, options, label, className) {
      const select = node('select', 'field-control ' + className);
      fillSelect(select, options, sales[key], 'Pilih');
      select.setAttribute('aria-label', label + ' — ' + (sales.nama || 'Sales baru'));
      select.disabled = state.saving;
      select.addEventListener('change', () => {
        state.draftSales[index][key] = select.value;
        markDirty();
      });
      return select;
    }

    function renderSalesEditor() {
      const body = $('masterSalesBody');
      if (!state.masterReady || !state.draftDropdowns) {
        showEmpty(body, 7, state.masterLoading ? 'Memuat master…' : 'Master data belum tersedia.');
        text('salesMasterCount', '—');
        return;
      }
      const entries = filteredDraftSales();
      text('salesMasterCount', fmt(entries.length) + ' dari ' + fmt(state.draftSales.length) + ' sales');
      if (!entries.length) {
        showEmpty(body, 7, state.draftSales.length ? 'Tidak ada sales yang cocok.' : 'Belum ada sales. Gunakan Tambah Sales.');
        return;
      }

      const fragment = document.createDocumentFragment();
      entries.forEach(({ sales, index }) => {
        const row = node('tr');
        const name = node('td');
        name.append(createEditableInput(sales, index, 'nama', 'text', 'Nama sales', 'name-edit'));
        if (sales.npk || sales.tglMasuk) {
          name.append(node('div', 'cell-secondary', [sales.npk, sales.tglMasuk].filter(Boolean).join(' · ')));
        }

        const team = node('td');
        team.append(createEditableSelect(sales, index, 'team', state.draftDropdowns.sf, 'Team / SF', 'team-edit'));

        const grade = node('td');
        grade.append(createEditableSelect(sales, index, 'grade', GRADES, 'Grade', 'grade-edit'));

        const area = node('td');
        area.append(createEditableSelect(sales, index, 'area', state.draftDropdowns.cabang, 'Area / SSP', 'area-edit'));

        const spk = node('td', 'num');
        spk.append(createEditableInput(sales, index, 'targetSpk', 'number', 'Target SPK', 'target-edit'));

        const doCell = node('td', 'num');
        doCell.append(createEditableInput(sales, index, 'targetDo', 'number', 'Target DO', 'target-edit'));

        const action = node('td', 'num');
        const remove = node('button', 'icon-button danger');
        remove.type = 'button';
        remove.disabled = state.saving;
        remove.setAttribute('aria-label', 'Hapus sales ' + (sales.nama || 'tanpa nama'));
        remove.title = 'Hapus dari draft';
        remove.append(icon('trash-2'));
        remove.addEventListener('click', () => {
          const salesNameKey = nameKey(sales.nama);
          const hasHistory = Array.isArray(state.rows) && state.rows.some(r => nameKey(r.sales || r.SALES) === salesNameKey);
          if (hasHistory) {
            toast('error', 'Sales tidak dapat dihapus', (sales.nama || 'Sales') + ' masih tercatat pada transaksi historis SPK.');
            return;
          }
          const removed = state.draftSales.splice(index, 1)[0];
          markDirty();
          renderSalesEditor();
          toast('info', 'Sales dihapus dari draft', (removed.nama || 'Sales') + ' belum dihapus dari database sampai perubahan disimpan.');
        });
        action.append(remove);

        row.append(name, team, grade, area, spk, doCell, action);
        fragment.append(row);
      });
      body.replaceChildren(fragment);
      refreshIcons();
    }

    function dropdownInUse(key, value) {
      const target = nameKey(value);
      if (key === 'sf') {
        if (state.draftSales.some(sales => nameKey(sales.team) === target)) return true;
        if (Array.isArray(state.rows) && state.rows.some(r => nameKey(r.sf || r.SF) === target)) return true;
      }
      if (key === 'cabang') {
        if (state.draftSales.some(sales => nameKey(sales.area) === target)) return true;
        if (Array.isArray(state.rows) && state.rows.some(r => nameKey(r.area || r.cabang) === target)) return true;
      }
      if (key === 'tipe' && Array.isArray(state.rows) && state.rows.some(r => nameKey(r.tipe) === target)) return true;
      if (key === 'leasing' && Array.isArray(state.rows) && state.rows.some(r => nameKey(r.leasing) === target)) return true;
      if (key === 'sumberProspek' && Array.isArray(state.rows) && state.rows.some(r => nameKey(r.sumberProspek) === target)) return true;
      return false;
    }

    function renderDropdownCards() {
      const container = $('dropdownCards');
      container.replaceChildren();
      if (!state.masterReady || !state.draftDropdowns) {
        container.append(node('p', 'muted', state.masterLoading ? 'Memuat dropdown…' : 'Master data belum tersedia.'));
        return;
      }

      DROPDOWN_GROUPS.forEach(group => {
        const items = state.draftDropdowns[group.key];
        const card = node('article', 'card dropdown-card');
        const heading = node('h3', 'dropdown-heading');
        heading.append(node('span', '', group.label), node('small', '', fmt(items.length)));

        const tags = node('div', 'tag-list');
        if (!items.length) tags.append(node('p', 'field-help', 'Belum ada pilihan.'));
        items.forEach((value, index) => {
          const tag = node('div', 'tag');
          const remove = node('button', 'icon-button danger');
          remove.type = 'button';
          remove.disabled = state.saving;
          remove.title = 'Hapus ' + value;
          remove.setAttribute('aria-label', 'Hapus ' + value + ' dari ' + group.label);
          remove.append(icon('x'));
          remove.addEventListener('click', () => {
            if (dropdownInUse(group.key, value)) {
              toast('error', 'Pilihan masih digunakan', 'Pindahkan sales ke team atau area lain sebelum menghapus "' + value + '".');
              return;
            }
            state.draftDropdowns[group.key].splice(index, 1);
            markDirty();
            renderDropdownCards();
            if (group.key === 'sf' || group.key === 'cabang') renderSalesEditor();
          });
          tag.append(node('span', '', value), remove);
          tags.append(tag);
        });

        const form = node('form', 'add-item');
        const input = node('input', 'field-control');
        input.id = 'add_dropdown_' + group.key;
        input.placeholder = 'Tambah…';
        input.type = 'text';
        input.maxLength = 100;
        input.disabled = state.saving;
        input.setAttribute('aria-label', 'Tambah pilihan ' + group.label);

        const add = node('button', 'icon-button');
        add.type = 'submit';
        add.disabled = state.saving;
        add.append(icon('plus'));
        add.setAttribute('aria-label', 'Tambah ' + group.label);
        add.title = 'Tambah';
        form.append(input, add);

        form.addEventListener('submit', event => {
          event.preventDefault();
          if (state.saving) return;
          const value = textValue(input.value).replace(/\s+/g, ' ');
          if (!value) {
            input.focus();
            return;
          }
          if (items.some(item => nameKey(item) === nameKey(value))) {
            toast('error', 'Pilihan sudah tersedia', value);
            input.focus();
            return;
          }
          state.draftDropdowns[group.key].push(value);
          markDirty();
          renderDropdownCards();
          if (group.key === 'sf' || group.key === 'cabang') renderSalesEditor();
          $('add_dropdown_' + group.key)?.focus();
        });

        card.append(heading, tags, form);
        container.append(card);
      });
      refreshIcons();
    }

    function renderDataQualitySummary() {
      const box = $('masterQualitySummary');
      if (!box) return;
      const list = state.draftSales || [];
      const active = list.filter(s => upper(s.statusAktif || 'AKTIF') !== 'NONAKTIF');
      const noTeam = active.filter(s => !textValue(s.team)).length;
      const noArea = active.filter(s => !textValue(s.area)).length;
      const incomplete = active.filter(s => {
        const npk = textValue(s.npk);
        const tgl = textValue(s.tglMasuk);
        const bad = v => !v || /^(?:[-—]+|\(kosong\)|\(konfirmasi\))$/i.test(v);
        return bad(npk) || bad(tgl) || !textValue(s.team) || !textValue(s.area) || !textValue(s.grade);
      }).length;
      const teamCounts = new Map();
      active.forEach(s => {
        const t = textValue(s.team) || 'Tanpa Tim';
        teamCounts.set(t, (teamCounts.get(t) || 0) + 1);
      });
      const teamSummary = [...teamCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => k + ': ' + v)
        .join(' · ') || '—';

      if ($('mqActiveSales')) text('mqActiveSales', fmt(active.length));
      if ($('mqNoTeam')) text('mqNoTeam', fmt(noTeam));
      if ($('mqNoArea')) text('mqNoArea', fmt(noArea));
      if ($('mqIncomplete')) text('mqIncomplete', fmt(incomplete));
      if ($('mqTeamDist')) text('mqTeamDist', teamSummary);
    }

    function renderOtherLeasingReview() {
      const card = $('otherLeasingReviewCard');
      const listEl = $('otherLeasingReviewList');
      if (!card || !listEl || !state.masterReady || !state.draftDropdowns) return;

      const known = new Set((state.draftDropdowns.leasing || []).map(v => nameKey(v)));
      const ignore = new Set(['', 'other', 'cash', 'tunai', 'n/a', 'na', 'none', 'null', 'pending']);
      const foundCounts = new Map();

      (state.rows || []).forEach(r => {
        ['leasing', 'leasing2', 'leasing3'].forEach(k => {
          const val = upper(r && r[k]);
          const key = nameKey(val);
          if (!val || ignore.has(key) || known.has(key)) return;
          foundCounts.set(val, (foundCounts.get(val) || 0) + 1);
        });
      });

      const candidates = [...foundCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'id'));
      card.hidden = candidates.length === 0;
      if (!candidates.length) {
        listEl.replaceChildren();
        return;
      }

      listEl.replaceChildren(...candidates.map(([name, count]) => {
        const tag = node('div', 'tag');
        tag.append(node('span', '', name + ' (' + fmt(count) + ' SPK)'));
        const approveBtn = node('button', 'btn-link');
        approveBtn.type = 'button';
        approveBtn.style.marginLeft = '6px';
        approveBtn.style.fontSize = '11.5px';
        approveBtn.textContent = '+ Setujui';
        approveBtn.disabled = state.saving;
        approveBtn.addEventListener('click', () => {
          if (!state.draftDropdowns.leasing.some(v => nameKey(v) === nameKey(name))) {
            state.draftDropdowns.leasing.push(name);
            markDirty();
            renderDropdownCards();
            renderOtherLeasingReview();
            toast('success', 'Leasing ditambahkan ke draft', name + ' · Klik Simpan Semua Perubahan untuk menerapkan.');
          }
        });
        tag.append(approveBtn);
        return tag;
      }));
    }

    function renderMaster() {
      updateMasterControls();
      renderDataQualitySummary();
      renderSalesEditor();
      renderDropdownCards();
      renderOtherLeasingReview();
    }

    function openSalesModal() {
      if (!state.masterReady || state.saving) return;
      $('salesForm').reset();
      fillSelect($('newTeam'), state.draftDropdowns.sf, '', 'Pilih team');
      fillSelect($('newGrade'), GRADES, '', 'Pilih grade');
      fillSelect($('newArea'), state.draftDropdowns.cabang, '', 'Pilih area');
      $('newTargetSpk').value = '0';
      $('newTargetDo').value = '0';
      $('salesModalError').hidden = true;
      text('salesModalError', '');
      $('salesModal').showModal();
      document.body.style.overflow = 'hidden';
      $('newName').focus();
    }

    function closeSalesModal() {
      if ($('salesModal').open) $('salesModal').close();
    }

    function handleNewSales(event) {
      event.preventDefault();
      if (state.saving || !state.masterReady) return;
      const data = new FormData($('salesForm'));
      const sales = {
        nama: textValue(data.get('nama')),
        team: textValue(data.get('team')),
        grade: textValue(data.get('grade')),
        area: textValue(data.get('area')),
        npk: textValue(data.get('npk')),
        tglMasuk: textValue(data.get('tglMasuk')),
        targetSpk: Number(data.get('targetSpk')),
        targetDo: Number(data.get('targetDo'))
      };

      let error = '';
      if (!sales.nama || !sales.team || !sales.grade || !sales.area) {
        error = 'Nama, team, grade, dan area wajib diisi.';
      } else if (state.draftSales.some(item => nameKey(item.nama) === nameKey(sales.nama))) {
        error = 'Nama sales sudah terdaftar. Gunakan nama yang unik agar transaksi dapat dipetakan.';
      } else if (sales.npk && state.draftSales.some(item => nameKey(item.npk) === nameKey(sales.npk))) {
        error = 'NPK sudah terdaftar.';
      } else if (![sales.targetSpk, sales.targetDo].every(value => Number.isSafeInteger(value) && value >= 0)) {
        error = 'Target harus berupa bilangan bulat nonnegatif.';
      }

      if (error) {
        text('salesModalError', error);
        $('salesModalError').hidden = false;
        return;
      }

      state.draftSales.push(sales);
      $('searchSales').value = '';
      closeSalesModal();
      markDirty();
      renderSalesEditor();
      toast('success', 'Sales ditambahkan ke draft', sales.nama + ' · Simpan Semua Perubahan untuk menerapkan.');
    }

    function validateDraft(salesList, dropdowns) {
      if (!Array.isArray(salesList) || !dropdowns) throw new Error('Draft master belum siap.');
      const names = new Set();
      const npks = new Set();

      const result = salesList.map((item, index) => {
        const name = textValue(item.nama).replace(/\s+/g, ' ');
        const team = textValue(item.team);
        const grade = upper(item.grade);
        const area = textValue(item.area);
        const npk = textValue(item.npk);
        const rowNumber = index + 1;

        if (!name) throw new Error('Nama sales pada baris ' + rowNumber + ' wajib diisi.');
        if (names.has(nameKey(name))) throw new Error('Nama sales duplikat: ' + name + '.');
        names.add(nameKey(name));
        if (npk && npks.has(nameKey(npk))) throw new Error('NPK duplikat pada ' + name + '.');
        if (npk) npks.add(nameKey(npk));
        if (!team || !area || !GRADES.includes(grade)) throw new Error('Lengkapi team, area, dan grade untuk ' + name + '.');
        if (!dropdowns.sf.some(value => nameKey(value) === nameKey(team))) {
          throw new Error('Team "' + team + '" untuk ' + name + ' tidak ada pada daftar Team / SF.');
        }
        if (!dropdowns.cabang.some(value => nameKey(value) === nameKey(area))) {
          throw new Error('Area "' + area + '" untuk ' + name + ' tidak ada pada daftar Area / SSP.');
        }
        const targetValues = [item.targetSpk, item.targetDo];
        if (targetValues.some(v => v === '' || v === null || v === undefined || !Number.isSafeInteger(Number(v)) || Number(v) < 0)) {
          throw new Error('Target SPK/DO ' + name + ' harus berupa bilangan bulat nonnegatif.');
        }
        return {
          nama: name,
          team,
          grade,
          area,
          npk,
          tglMasuk: textValue(item.tglMasuk),
          targetSpk: Number(item.targetSpk),
          targetDo: Number(item.targetDo)
        };
      });

      const cleanDropdowns = {};
      DROPDOWN_GROUPS.forEach(group => {
        cleanDropdowns[group.key] = normalizeOptions(dropdowns[group.key]);
      });
      return { salesList: result, dropdowns: cleanDropdowns };
    }

    async function handleSaveMaster() {
      if (!state.masterReady || state.saving || !state.dirty) return;
      let validated;
      try {
        validated = validateDraft(state.draftSales, state.draftDropdowns);
      } catch (error) {
        toast('error', 'Master belum dapat disimpan', error.message);
        return;
      }

      state.saving = true;
      setButtonLoading($('saveMasterBtn'), true, 'Simpan Semua Perubahan ke Database', 'Menyimpan perubahan…', 'save');
      renderMaster();
      $('refreshButton').disabled = true;

      try {
        await saveMasterData(validated.salesList, validated.dropdowns);
        state.salesList = clone(validated.salesList);
        state.dropdowns = clone(validated.dropdowns);
        state.master = { ...state.master, ...clone(validated.dropdowns), sales: validated.salesList.map(item => item.nama) };
        state.draftSales = clone(validated.salesList);
        state.draftDropdowns = clone(validated.dropdowns);
        state.dirty = false;

        if (DEMO_MODE) {
          setConnection(
            'demo',
            'Mode demo.',
            state.demoStorageFailed
              ? 'Perubahan master tersimpan sementara di halaman karena penyimpanan browser tidak tersedia.'
              : '12 transaksi contoh Januari 2027. Master data tersimpan di browser; Google Sheets tidak diubah.'
          );
        }
        toast(
          'success',
          DEMO_MODE ? 'Master demo berhasil disimpan' : 'Master data berhasil disimpan',
          DEMO_MODE ? 'Dashboard diperbarui menggunakan master demo terbaru.' : 'Master Google Sheets dan target dashboard telah diperbarui.'
        );
        renderDashboard();
        flashButtonSuccess($('saveMasterBtn'), 'Tersimpan', 'Simpan Semua Perubahan', 'save');
      } catch (error) {
        toast('error', 'Gagal menyimpan master', error.message);
      } finally {
        state.saving = false;
        setButtonLoading($('saveMasterBtn'), false, 'Simpan Semua Perubahan ke Database', 'Menyimpan perubahan…', 'save');
        $('refreshButton').disabled = state.rowsLoading || state.refreshing;
        renderMaster();
      }
    }

    return {
      updateMasterControls,
      renderSalesEditor,
      renderDropdownCards,
      renderMaster,
      openSalesModal,
      closeSalesModal,
      handleNewSales,
      handleSaveMaster
    };
  }

  App.AdminMaster = { create: createMasterUI };
})(window);
