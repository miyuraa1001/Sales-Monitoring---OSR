/**
 * Portal SPV — Application Entry Point
 * Manages state, GAS/Demo API calls, Input SPK creation, Progress SPK updates, and event bindings.
 */
(function (global) {
  'use strict';

  const App = (global.App = global.App || {});
  const {
    STATUSES,
    YEARS,
    DEMO_MODE,
    STORAGE_KEYS,
    DEFAULT_SPV_MASTER,
    DEFAULT_BRANCH,
    getBranchInfo,
    getDemoBranchData,
    getDefaultSpvMaster,
    storageKeyFor
  } = App.Config;
  const {
    $,
    refreshIcons,
    textValue,
    nameKey,
    setButtonLoading,
    flashButtonSuccess,
    showToast,
    gasRequest
  } = App.Utils;
  const {
    teamMatches,
    inferSpvTeam,
    saveSession,
    renderUserChip,
    mountLoginGate
  } = App.Auth;
  const {
    CUSTOMER_FIELDS,
    PAYMENT_FIELDS,
    STATUS_FIELDS,
    CREATE_FIELDS,
    EDIT_FIELDS,
    nowJakarta,
    currentMonth,
    todayDDMM,
    todayDDMMYYYY,
    statusValue,
    validDateSPK,
    normalizeDateSPK,
    fieldValue,
    rowId,
    masterOptions,
    fillSelect,
    buildField,
    disableFields,
    payloadFromForm
  } = App.SpvFields;

  const state = {
    user: null,
    spvTeam: '',
    branch: DEFAULT_BRANCH,
    master: getDefaultSpvMaster(DEFAULT_BRANCH),
    salesList: [],
    masterReady: false,
    masterLoading: false,
    rows: [],
    rowsLoading: false,
    rowsError: '',
    tab: 'input',
    requestId: 0,
    creating: false,
    updating: false,
    selectedId: null,
    previousFocus: null,
    loadedMonth: null,
    demoRows: null,
    demoStorageFailed: false
  };

  function isSpvRestricted() {
    const team = textValue(state.spvTeam).toUpperCase();
    return Boolean(state.user && state.user.role === 'SPV' && team && team !== 'ALL');
  }

  function spvSalesNameSet() {
    if (!isSpvRestricted()) return null;
    const set = new Set();
    (state.salesList || []).forEach(s => {
      if (teamMatches(s.team, state.spvTeam) && s.nama) {
        set.add(nameKey(s.nama));
      }
    });
    return set;
  }

  function rowBelongsToSpv(row) {
    if (!isSpvRestricted()) return true;
    const sf = textValue(fieldValue(row, 'sf'));
    if (sf && teamMatches(sf, state.spvTeam)) return true;
    const salesSet = spvSalesNameSet();
    const salesName = textValue(fieldValue(row, 'sales'));
    if (salesSet && salesName && salesSet.has(nameKey(salesName))) return true;
    return false;
  }

  function lockSpvSfControl() {
    const sfControl = $('create_sf');
    if (!sfControl) return;
    if (isSpvRestricted()) {
      setField('create', 'sf', state.spvTeam);
      sfControl.disabled = true;
    } else if (!state.creating) {
      sfControl.disabled = false;
    }
  }

  function toast(type, title, message = '') {
    const region = $('progressModal').open ? $('modalToastRegion') : $('toastRegion');
    showToast(region, type, title, message);
  }

  function optionsFor(name) {
    if (name === 'status') {
      return STATUSES.map(value => ({ value, label: value }));
    }
    if (name === 'sales' && state.salesList.length) {
      const selectedTeam = isSpvRestricted()
        ? state.spvTeam
        : ($('create_sf') ? textValue($('create_sf').value) : '');
      if (selectedTeam) {
        const teamSales = state.salesList
          .filter(s => teamMatches(s.team, selectedTeam) && s.nama)
          .map(s => s.nama);
        if (teamSales.length || isSpvRestricted()) {
          return masterOptions(teamSales);
        }
      }
    }
    return masterOptions(state.master[name]);
  }

  function renderFields() {
    CUSTOMER_FIELDS.forEach(field => $('customerFields').append(buildField(field, 'create', optionsFor)));
    PAYMENT_FIELDS.forEach(field => $('paymentFields').append(buildField(field, 'create', optionsFor)));
    STATUS_FIELDS.forEach(field => $('statusFields').append(buildField(field, 'create', optionsFor)));
    EDIT_FIELDS.forEach(field => $('updateFields').append(buildField(field, 'update', optionsFor)));
  }

  function setField(prefix, name, value) {
    const control = $(prefix + '_' + name);
    if (!control) return;
    let data = textValue(value);
    if (name === 'status') data = statusValue(data);
    if (control.tagName === 'SELECT') {
      const choices = optionsFor(control.dataset.master);
      const config = CREATE_FIELDS.find(field => field.name === name);
      fillSelect(control, choices, {
        placeholder: 'Pilih ' + config.label.toLowerCase(),
        noBlank: control.dataset.noBlank === 'true',
        selected: data,
        keepUnknown: prefix === 'update' && !!data
      });
    } else {
      control.value = data;
    }
  }

  function preferredMonth() {
    const choices = optionsFor('bulan');
    return (choices.find(item => item.value.toUpperCase() === currentMonth()) || choices[0] || {}).value || '';
  }

  function preferredBranch() {
    const choices = optionsFor('cabang');
    const pattern = state.branch === 'D664'
      ? /D664|Lampung\s*Timur/i
      : /D660|Lampung\s*A[.\s]*Yani|A\.?\s*YANI/i;
    return (choices.find(item => pattern.test(item.value + ' ' + item.label)) || choices[0] || {}).value || '';
  }

  function syncTglDoField(prefix, isUserStatusChange = false) {
    const statusEl = $(prefix + '_status');
    const tglDoEl = $(prefix + '_tglDo');
    if (!statusEl || !tglDoEl) return;
    const isDo = statusValue(statusEl.value) === 'DO';
    const wrap = tglDoEl.closest('.field');
    if (wrap) wrap.hidden = !isDo;
    const helpEl = $(prefix + '_tglDo_help');
    if (prefix === 'create') {
      if (isDo && !textValue(tglDoEl.value)) {
        tglDoEl.value = todayDDMMYYYY();
      }
      return;
    }
    // Pada modal Update Progress: JANGAN auto-isi tanggal hari ini untuk transaksi DO historis yang tglDo-nya kosong!
    if (isDo) {
      const wasAlreadyDo = state.selectedOriginalStatus === 'DO';
      if (isUserStatusChange && !wasAlreadyDo && !textValue(tglDoEl.value)) {
        tglDoEl.value = todayDDMMYYYY();
      }
      if (wasAlreadyDo && !textValue(tglDoEl.value)) {
        tglDoEl.placeholder = 'Kosong (isi jika terverifikasi)';
        if (helpEl) helpEl.textContent = 'Transaksi DO historis: tanggal DO tidak diisi otomatis agar tidak menimpa data lama.';
      } else if (helpEl) {
        helpEl.textContent = 'Format dd/mm/yyyy. Pastikan sesuai tanggal realisasi DO sebenarnya.';
      }
    }
  }

  function resetCreateForm() {
    CREATE_FIELDS.forEach(field => setField('create', field.name, ''));
    setField('create', 'tgl', todayDDMM());
    setField('create', 'bulan', preferredMonth());
    setField('create', 'cabang', preferredBranch());
    setField('create', 'nik', '2026');
    setField('create', 'status', 'PENDING');
    syncTglDoField('create');
    lockSpvSfControl();
    $('create_namaCustomer').setCustomValidity('');
    $('create_tgl').setCustomValidity('');
  }

  function setConnection(kind, title, message, retry = false) {
    const banner = $('connectionBanner');
    banner.dataset.kind = kind;
    banner.hidden = false;
    $('connectionTitle').textContent = title + ' ';
    $('connectionMessage').textContent = message;
    $('retryMaster').hidden = !retry;
  }

  /* ========================================================================
     Demo Storage & API Layer
     ======================================================================== */

  function demoSeed() {
    const demoData = getDemoBranchData(state.branch);
    return demoData.rows.map(row => ({
      ...row,
      kabupaten: state.branch === 'D664' ? 'Lampung Timur' : 'Bandar Lampung',
      pekerjaan: '',
      tandaJadi: '',
      inAcc: '',
      leasing2: '',
      leasing3: '',
      dp: '',
      asuransi: '',
      tglApprove: '',
      planDo: '',
      doVia: '',
      keterangan: ''
    }));
  }

  function saveDemoRows() {
    try {
      localStorage.setItem(storageKeyFor(STORAGE_KEYS.spvDemoSpk, state.branch), JSON.stringify(state.demoRows));
    } catch (_) {
      state.demoStorageFailed = true;
      setConnection('demo', 'Mode demo.', 'Data hanya disimpan selama halaman ini terbuka karena penyimpanan browser tidak tersedia.');
    }
  }

  function getDemoRows() {
    if (state.demoRows !== null) return state.demoRows;
    try {
      const saved = localStorage.getItem(storageKeyFor(STORAGE_KEYS.spvDemoSpk, state.branch));
      if (saved !== null) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.every(row => row && typeof row === 'object' && rowId(row))) {
          state.demoRows = parsed;
          return state.demoRows;
        }
      }
    } catch (_) {
      state.demoStorageFailed = true;
    }
    state.demoRows = demoSeed();
    saveDemoRows();
    return state.demoRows;
  }

  function preferredProgressMonth() {
    if (!DEMO_MODE) return preferredMonth();
    const rows = getDemoRows();
    const choices = optionsFor('bulan');
    const january = choices.find(item => statusValue(item.value) === 'JANUARI');
    if (january && rows.some(row => statusValue(row.bulan) === 'JANUARI')) return january.value;
    const available = choices.find(item => rows.some(row => statusValue(row.bulan) === statusValue(item.value)));
    return available ? available.value : preferredMonth();
  }

  function demoId() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return 'DEMO-' + global.crypto.randomUUID();
    }
    return 'DEMO-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
  }

  function getDemoSalesList() {
    const key = storageKeyFor(STORAGE_KEYS.adminDemoMaster, state.branch);
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.salesList)) return parsed.salesList;
      }
    } catch (_) {
      // Abaikan
    }
    return getDemoBranchData(state.branch).sales.slice();
  }

  function saveDemoTeamSales(originalNama, payload) {
    const list = getDemoSalesList();
    const idx = originalNama ? list.findIndex(s => nameKey(s.nama) === nameKey(originalNama)) : -1;
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...payload };
    } else {
      list.push({ ...payload, targetSpk: 0, targetDo: 0 });
    }
    const key = storageKeyFor(STORAGE_KEYS.adminDemoMaster, state.branch);
    try {
      const existing = JSON.parse(localStorage.getItem(key) || 'null') || { ok: true, master: getDefaultSpvMaster(state.branch) };
      existing.salesList = list;
      existing.master = { ...(existing.master || getDefaultSpvMaster(state.branch)), sales: list.map(s => s.nama) };
      localStorage.setItem(key, JSON.stringify(existing));
    } catch (_) {
      // Abaikan
    }
    state.salesList = list;
  }

  async function getMasterData() {
    if (DEMO_MODE) {
      const demoSales = getDemoSalesList();
      const demoMaster = getDefaultSpvMaster(state.branch);
      demoMaster.sales = demoSales.map(s => s.nama);
      return {
        master: demoMaster,
        salesList: demoSales
      };
    }
    const response = await gasRequest('getMaster', { branch: state.branch, timeoutMs: 25000 });
    return {
      master: response.master,
      salesList: Array.isArray(response.salesList) ? response.salesList : []
    };
  }

  async function getSpkData(bulan) {
    if (DEMO_MODE) {
      return getDemoRows().filter(row => statusValue(row.bulan) === statusValue(bulan) && rowBelongsToSpv(row));
    }
    const query = { bulan };
    if (isSpvRestricted()) query.sf = state.spvTeam;
    const response = await gasRequest('getSpk', { branch: state.branch, query, timeoutMs: 25000 });
    if (!Array.isArray(response.rows)) throw new Error('Daftar SPK pada respons server tidak valid.');
    return response.rows
      .filter(row => row && typeof row === 'object' && !Array.isArray(row))
      .filter(rowBelongsToSpv);
  }

  async function createSpk(payload) {
    if (DEMO_MODE) {
      const idSpk = demoId();
      getDemoRows().unshift({ ...payload, idSpk });
      saveDemoRows();
      return { ok: true, idSpk };
    }
    return gasRequest('createSpk', { branch: state.branch, post: { action: 'createSpk', branch: state.branch, payload }, timeoutMs: 25000 });
  }

  async function updateSpk(idSpk, payload) {
    if (DEMO_MODE) {
      const rows = getDemoRows();
      const index = rows.findIndex(row => rowId(row) === idSpk);
      if (index < 0) throw new Error('SPK tidak ditemukan.');
      rows[index] = { ...rows[index], ...payload };
      saveDemoRows();
      return { ok: true, idSpk };
    }
    return gasRequest('updateSpk', { branch: state.branch, post: { action: 'updateSpk', branch: state.branch, idSpk, payload }, timeoutMs: 25000 });
  }

  function syncBranchHeader() {
    const info = getBranchInfo(state.branch);
    const sub = $('branchSubtitle');
    if (sub) {
      const teamSuffix = isSpvRestricted() ? ' · ' + state.spvTeam : '';
      sub.textContent = info.name + teamSuffix + ' · Monitoring Harian SPK & OSR';
    }
    document.title = 'Portal SPV — ' + info.name;
  }

  /* ========================================================================
     Master & Rows Loading
     ======================================================================== */

  const progressUI = App.SpvProgress.create(state, {
    setField,
    toast,
    loadRows: () => loadRows(),
    loadMaster: () => loadMaster()
  });

  const teamUI = App.SpvTeam.create(state, {
    isSpvRestricted,
    optionsFor,
    toast,
    loadMaster: () => loadMaster(),
    saveDemoTeamSales
  });

  function applyMaster(master, salesList) {
    if (!master || typeof master !== 'object') throw new Error('Data master tidak ditemukan pada respons server.');
    Object.keys(DEFAULT_SPV_MASTER).forEach(key => {
      if (!Array.isArray(master[key])) {
        throw new Error('Data master "' + key + '" tidak berupa daftar.');
      }
    });
    if (!masterOptions(master.bulan).length) throw new Error('Daftar bulan pada data master kosong.');

    const firstLoad = !state.masterReady;
    state.master = master;
    state.salesList = Array.isArray(salesList) ? salesList : [];

    // Jika login sebagai SPV dan teamSf belum terisi dari server, cocokkan otomatis dari daftar TEAM_SF
    if (state.user && state.user.role === 'SPV' && !state.spvTeam) {
      const inferred = inferSpvTeam(state.user.nama, master.sf);
      if (inferred) {
        state.spvTeam = inferred;
        state.user = saveSession({ ...state.user, teamSf: inferred }) || state.user;
        syncBranchHeader();
        if (authController) {
          renderUserChip($('userChip'), state.user, handleLogout);
        }
      }
    }

    CREATE_FIELDS.forEach(field => {
      if (field.type === 'select') {
        const control = $('create_' + field.name);
        const current = firstLoad && field.name === 'cabang' ? preferredBranch() : control.value;
        setField('create', field.name, current);
      }
    });
    EDIT_FIELDS.forEach(field => {
      if (field.type === 'select') setField('update', field.name, $('update_' + field.name).value);
    });
    fillSelect($('filterMonth'), optionsFor('bulan'), {
      noBlank: true,
      selected: firstLoad ? preferredProgressMonth() : ($('filterMonth').value || preferredMonth())
    });
    if ($('filterYearSpv')) {
      const yearChoices = (YEARS || ['2025', '2026', '2027']).map(y => ({ value: y, label: y }));
      fillSelect($('filterYearSpv'), yearChoices, {
        placeholder: 'Semua Tahun',
        noBlank: false,
        selected: firstLoad ? '' : ($('filterYearSpv').value || '')
      });
    }
    const teamWrap = $('filterTeamWrap');
    const teamSel = $('filterTeam');
    if (teamWrap && teamSel) {
      const isAdmin = Boolean(state.user && state.user.role === 'ADMIN');
      teamWrap.hidden = !isAdmin;
      if (isAdmin) {
        fillSelect(teamSel, optionsFor('sf'), {
          placeholder: 'Semua Tim',
          noBlank: false,
          selected: teamSel.value || ''
        });
      } else {
        teamSel.value = '';
      }
    }
    if (firstLoad) {
      setField('create', 'bulan', preferredMonth());
      setField('create', 'status', 'PENDING');
    }
    lockSpvSfControl();
  }

  async function loadMaster() {
    if (state.masterLoading) return;
    state.masterLoading = true;
    state.masterReady = false;
    $('submitCreate').disabled = true;
    $('retryMaster').disabled = true;
    $('filterMonth').disabled = true;
    setConnection('loading', 'Memuat data master.', 'Mohon tunggu sebentar.');

    try {
      const { master, salesList } = await getMasterData();
      applyMaster(master, salesList);
      state.masterReady = true;
      $('submitCreate').disabled = state.creating;
      $('filterMonth').disabled = false;

      if (DEMO_MODE) {
        getDemoRows();
        if (state.demoStorageFailed) {
          setConnection('demo', 'Mode demo.', 'Data hanya disimpan selama halaman ini terbuka karena penyimpanan browser tidak tersedia.');
        } else {
          setConnection('demo', 'Mode demo.', 'GAS_URL belum diisi. Master dan SPK adalah contoh; perubahan tersimpan di browser ini.');
        }
      } else {
        $('connectionBanner').hidden = true;
      }

      if (state.tab === 'progress') await loadRows();
      teamUI.renderTeam();
    } catch (error) {
      state.masterReady = false;
      setConnection('error', 'Gagal memuat master.', error.message, true);
      if (state.tab === 'progress') {
        state.rows = [];
        state.rowsLoading = false;
        state.rowsError = 'Data master belum siap. Muat ulang koneksi terlebih dahulu.';
        progressUI.renderRows();
      }
    } finally {
      state.masterLoading = false;
      $('retryMaster').disabled = false;
      if (!state.masterReady) $('submitCreate').disabled = true;
    }
  }

  async function loadRows() {
    if (!state.masterReady) {
      state.rowsLoading = state.masterLoading;
      state.rowsError = state.masterLoading ? '' : 'Data master belum siap.';
      progressUI.renderRows();
      return;
    }
    const month = $('filterMonth').value;
    if (!month) {
      state.rows = [];
      state.rowsLoading = false;
      state.rowsError = 'Pilih bulan terlebih dahulu.';
      progressUI.renderRows();
      return;
    }

    const requestId = ++state.requestId;
    state.rows = [];
    state.rowsLoading = true;
    state.rowsError = '';
    setButtonLoading($('refreshRows'), true, 'Muat ulang', 'Memuat…', 'refresh-cw');
    progressUI.renderRows();

    try {
      const rows = await getSpkData(month);
      if (requestId !== state.requestId) return;
      state.rows = rows;
      state.loadedMonth = month;
    } catch (error) {
      if (requestId !== state.requestId) return;
      state.rowsError = error.message;
      state.loadedMonth = null;
    } finally {
      if (requestId === state.requestId) {
        state.rowsLoading = false;
        setButtonLoading($('refreshRows'), false, 'Muat ulang', 'Memuat…', 'refresh-cw');
        progressUI.renderRows();
      }
    }
  }

  /* ========================================================================
     Tab Navigation & Form Handlers
     ======================================================================== */

  function switchTab(tab, focusTab = false) {
    const validTabs = ['input', 'progress', 'team'];
    if (!validTabs.includes(tab)) return;
    state.tab = tab;
    const map = {
      input: { btn: 'tabInput', panel: 'panelInput' },
      progress: { btn: 'tabProgress', panel: 'panelProgress' },
      team: { btn: 'tabTeam', panel: 'panelTeam' }
    };
    validTabs.forEach(key => {
      const active = key === tab;
      $(map[key].btn).setAttribute('aria-selected', String(active));
      $(map[key].btn).tabIndex = active ? 0 : -1;
      $(map[key].panel).hidden = !active;
    });
    if (focusTab) $(map[tab].btn).focus();
    try { global.scrollTo({ top: 0, behavior: 'instant' }); } catch (_) { global.scrollTo(0, 0); }

    if (tab === 'progress') {
      if (state.masterReady) loadRows();
      else {
        state.rowsError = state.masterLoading ? '' : 'Data master belum siap. Muat ulang koneksi terlebih dahulu.';
        state.rowsLoading = state.masterLoading;
        progressUI.renderRows();
      }
    } else if (tab === 'team') {
      teamUI.renderTeam();
    }
  }

  async function handleCreate(event) {
    event.preventDefault();
    if (state.creating || !state.masterReady) return;

    const payload = payloadFromForm($('createForm'), CREATE_FIELDS);
    if (!payload.namaCustomer) {
      $('create_namaCustomer').setCustomValidity('Nama customer wajib diisi.');
      $('create_namaCustomer').reportValidity();
      return;
    }
    if (!validDateSPK(payload.tgl)) {
      $('create_tgl').setCustomValidity('Gunakan tanggal yang valid dalam format dd/mm atau dd/mm/yyyy.');
      $('create_tgl').reportValidity();
      return;
    }
    if (!payload.bulan || !STATUSES.includes(payload.status)) {
      toast('error', 'Data belum lengkap', 'Pilih bulan dan status SPK yang valid.');
      return;
    }

    payload.tgl = normalizeDateSPK(payload.tgl);
    if (payload.status === 'DO') {
      if (payload.tglDo && !validDateSPK(payload.tglDo)) {
        toast('error', 'Format Tanggal DO tidak valid', 'Gunakan format dd/mm/yyyy.');
        return;
      }
      payload.tglDo = payload.tglDo ? normalizeDateSPK(payload.tglDo) : todayDDMMYYYY();
    } else {
      payload.tglDo = '';
    }
    if (isSpvRestricted()) {
      payload.sf = state.spvTeam;
    }
    const upperKeys = ['sf', 'bulan', 'status', 'tipe', 'warna', 'leasing', 'leasing2', 'leasing3', 'proses', 'statusUnit', 'sumberProspek', 'cabang'];
    upperKeys.forEach(k => {
      if (Object.prototype.hasOwnProperty.call(payload, k) && payload[k]) {
        payload[k] = String(payload[k]).trim().toUpperCase();
      }
    });
    const yearMatch = /(?:^|\D)(20\d{2})(?:\D|$)/.exec(payload.tgl);
    payload.tahun = yearMatch ? Number(yearMatch[1]) : Number(nowJakarta().year);
    state.creating = true;
    disableFields('create', CREATE_FIELDS, true);
    $('resetForm').disabled = true;
    setButtonLoading($('submitCreate'), true, 'Simpan SPK', 'Menyimpan…', 'save');

    let createOk = false;
    try {
      await createSpk(payload);
      createOk = true;
      if (global.parent && global.parent !== global) {
        const targetOrigin = (global.location && global.location.origin && global.location.origin !== 'null') ? global.location.origin : '*';
        try { global.parent.postMessage({ type: 'SPK_MUTATED' }, targetOrigin); } catch (_) {}
      }
      resetCreateForm();
      $('filterMonth').value = payload.bulan;
      $('filterStatus').value = '';
      $('searchInput').value = '';
      state.loadedMonth = null;
      toast(
        'success',
        DEMO_MODE ? 'SPK demo tersimpan' : 'SPK berhasil disimpan',
        payload.namaCustomer + ' · ' + payload.bulan + (DEMO_MODE ? ' · Data lokal' : '')
      );
      if (state.tab === 'progress') await loadRows();
      teamUI.renderTeam();
    } catch (error) {
      toast('error', 'SPK gagal disimpan', error.message);
    } finally {
      state.creating = false;
      disableFields('create', CREATE_FIELDS, false);
      lockSpvSfControl();
      $('resetForm').disabled = false;
      setButtonLoading($('submitCreate'), false, 'Simpan SPK', 'Menyimpan…', 'save');
      if (createOk) flashButtonSuccess($('submitCreate'), 'Tersimpan', 'Simpan SPK', 'save');
      $('submitCreate').disabled = !state.masterReady;
    }
  }

  async function handleUpdate(event) {
    event.preventDefault();
    if (state.updating || !state.selectedId || !state.masterReady) return;

    const idSpk = state.selectedId;
    const payload = payloadFromForm($('updateForm'), EDIT_FIELDS);
    ['status', 'leasing', 'proses', 'statusUnit'].forEach(k => {
      if (Object.prototype.hasOwnProperty.call(payload, k) && payload[k]) {
        payload[k] = String(payload[k]).trim().toUpperCase();
      }
    });
    if (!STATUSES.includes(payload.status)) {
      $('updateError').textContent = 'Pilih status SPK yang valid.';
      $('updateError').hidden = false;
      return;
    }
    if (payload.status === 'DO') {
      if (payload.tglDo && !validDateSPK(payload.tglDo)) {
        $('updateError').textContent = 'Format Tanggal DO tidak valid. Gunakan dd/mm/yyyy.';
        $('updateError').hidden = false;
        return;
      }
      // Hanya default tanggal hari ini jika status BARU berubah menjadi DO (bukan DO historis yang tglDo-nya kosong)
      if (payload.tglDo) {
        payload.tglDo = normalizeDateSPK(payload.tglDo);
      } else if (state.selectedOriginalStatus !== 'DO') {
        payload.tglDo = todayDDMMYYYY();
      } else {
        payload.tglDo = '';
      }
    } else {
      payload.tglDo = '';
    }

    const customer = textValue(fieldValue(state.rows.find(row => rowId(row) === idSpk), 'namaCustomer'));
    state.updating = true;
    disableFields('update', EDIT_FIELDS, true);
    $('closeModal').disabled = true;
    $('cancelUpdate').disabled = true;
    $('updateError').hidden = true;
    setButtonLoading($('submitUpdate'), true, 'Simpan perubahan', 'Menyimpan…', 'save');

    let success = false;
    try {
      await updateSpk(idSpk, payload);
      state.rows = state.rows.map(row => (rowId(row) === idSpk ? { ...row, ...payload } : row));
      success = true;
      if (global.parent && global.parent !== global) {
        const targetOrigin = (global.location && global.location.origin && global.location.origin !== 'null') ? global.location.origin : '*';
        try { global.parent.postMessage({ type: 'SPK_MUTATED' }, targetOrigin); } catch (_) {}
      }
    } catch (error) {
      $('updateError').textContent = error.message;
      $('updateError').hidden = false;
      toast('error', 'Update progress gagal', error.message);
    } finally {
      state.updating = false;
      disableFields('update', EDIT_FIELDS, false);
      $('closeModal').disabled = false;
      $('cancelUpdate').disabled = false;
      setButtonLoading($('submitUpdate'), false, 'Simpan perubahan', 'Menyimpan…', 'save');
    }

    if (success) {
      progressUI.closeUpdateModal();
      progressUI.renderRows();
      toast('success', DEMO_MODE ? 'Progress demo diperbarui' : 'Progress berhasil diperbarui', (customer || 'SPK') + ' · ' + payload.status);
      await loadRows();
    }
  }

  function bindEvents() {
    $('tabInput').addEventListener('click', () => switchTab('input'));
    $('tabProgress').addEventListener('click', () => switchTab('progress'));
    $('tabTeam').addEventListener('click', () => switchTab('team'));
    const tabOrder = ['input', 'progress', 'team'];
    [$('tabInput'), $('tabProgress'), $('tabTeam')].forEach(tab => {
      tab.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const idx = tabOrder.indexOf(state.tab);
        const next = event.key === 'Home'
          ? 'input'
          : event.key === 'End'
            ? 'team'
            : event.key === 'ArrowRight'
              ? tabOrder[(idx + 1) % tabOrder.length]
              : tabOrder[(idx - 1 + tabOrder.length) % tabOrder.length];
        switchTab(next, true);
      });
    });
    teamUI.bindEvents();

    $('retryMaster').addEventListener('click', loadMaster);
    $('createForm').addEventListener('submit', handleCreate);
    $('resetForm').addEventListener('click', () => {
      resetCreateForm();
      toast('info', 'Form direset', 'Data yang belum disimpan telah dikosongkan.');
    });
    $('create_namaCustomer').addEventListener('input', event => event.target.setCustomValidity(''));
    $('create_tgl').addEventListener('input', event => event.target.setCustomValidity(''));
    $('create_status').addEventListener('change', () => syncTglDoField('create'));
    $('create_sf').addEventListener('change', () => {
      if (!isSpvRestricted()) setField('create', 'sales', '');
    });
    $('update_status').addEventListener('change', () => syncTglDoField('update', true));
    const progressModal = $('progressModal');
    if (progressModal) {
      const obs = new MutationObserver(() => {
        if (progressModal.open) syncTglDoField('update', false);
      });
      obs.observe(progressModal, { attributes: true, attributeFilter: ['open'] });
    }

    $('filterMonth').addEventListener('change', loadRows);
    if ($('filterYearSpv')) $('filterYearSpv').addEventListener('change', progressUI.renderRows);
    if ($('filterTeam')) $('filterTeam').addEventListener('change', progressUI.renderRows);
    document.querySelectorAll('[data-status-filter]').forEach(button => {
      button.addEventListener('click', () => {
        $('filterStatus').value = button.dataset.statusFilter;
        progressUI.renderRows();
      });
    });
    $('searchInput').addEventListener('input', progressUI.renderRows);
    $('refreshRows').addEventListener('click', () => (state.masterReady ? loadRows() : loadMaster()));

    $('closeModal').addEventListener('click', progressUI.closeUpdateModal);
    $('cancelUpdate').addEventListener('click', progressUI.closeUpdateModal);
    $('progressModal').addEventListener('cancel', event => {
      event.preventDefault();
      progressUI.closeUpdateModal();
    });
    $('progressModal').addEventListener('close', progressUI.handleModalClosed);
    $('progressModal').addEventListener('click', event => {
      if (event.target !== $('progressModal')) return;
      const bounds = $('progressModal').getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) {
        progressUI.closeUpdateModal();
      }
    });
    $('updateForm').addEventListener('submit', handleUpdate);
  }

  let authController = null;

  function handleLogout() {
    state.user = null;
    state.spvTeam = '';
    state.masterReady = false;
    state.rows = [];
    state.salesList = [];
    state.loadedMonth = null;
    state.demoRows = null;
    global.location.href = 'index.html';
  }

  function handleAuthenticated(user) {
    state.user = user;
    state.branch = user.branch || DEFAULT_BRANCH;
    const rawTeam = textValue(user.teamSf).toUpperCase();
    state.spvTeam = (user.role === 'SPV' && rawTeam && rawTeam !== 'ALL') ? rawTeam : '';
    state.master = getDefaultSpvMaster(state.branch);
    state.salesList = [];
    state.masterReady = false;
    state.rows = [];
    state.loadedMonth = null;
    state.demoRows = null;
    syncBranchHeader();
    resetCreateForm();
    fillSelect($('filterMonth'), optionsFor('bulan'), { noBlank: true, selected: currentMonth() });
    loadMaster();
  }

  function init() {
    if (new URLSearchParams(global.location.search).get('embed') === '1') {
      document.body.classList.add('is-embedded');
      const targetOrigin = (global.location && global.location.origin && global.location.origin !== 'null') ? global.location.origin : '*';
      let lastReportedHeight = 0;
      const reportHeight = () => {
        if (global.parent && global.parent !== global) {
          const headerEl = document.querySelector('.app-header');
          const mainEl = $('appMain');
          const contentH = (headerEl ? headerEl.offsetHeight : 0) + (mainEl && !mainEl.hidden ? mainEl.offsetHeight : 0);
          const rawH = contentH > 200 ? contentH + 16 : document.body.scrollHeight;
          const clamped = Math.min(4200, Math.max(420, Math.ceil(rawH)));
          if (Math.abs(clamped - lastReportedHeight) < 4) return;
          lastReportedHeight = clamped;
          try { global.parent.postMessage({ type: 'SPV_HEIGHT', height: clamped }, targetOrigin); } catch (_) {}
        }
      };
      let ro = null;
      if (typeof global.ResizeObserver === 'function') {
        ro = new global.ResizeObserver(() => reportHeight());
        ro.observe(document.body);
      }
      global.addEventListener('message', ev => {
        if (!ev || !ev.data || ev.source !== global.parent) return;
        const expectedOrigin = global.location ? global.location.origin : '';
        const originValid = expectedOrigin === 'null'
          ? (ev.origin === 'null' || ev.origin === '')
          : ev.origin === expectedOrigin;
        if (!originValid) return;
        if (ev.data.type === 'SPV_PING_HEIGHT') {
          lastReportedHeight = 0;
          reportHeight();
        }
      });
      global.addEventListener('load', reportHeight, { once: true });
      global.addEventListener('pagehide', () => { if (ro) ro.disconnect(); }, { once: true });
    }
    renderFields();
    bindEvents();
    refreshIcons();
    global.addEventListener('load', refreshIcons, { once: true });

    authController = mountLoginGate({
      gateEl: $('authGate'),
      mainEl: $('appMain'),
      headerControlsEl: $('headerControls'),
      userChipEl: $('userChip'),
      requiredRole: 'SPV',
      onAuthenticated: handleAuthenticated,
      onLogout: handleLogout
    });
  }

  init();
})(window);
