/**
 * Portal SPV — Application Entry Point
 * Manages state, GAS/Demo API calls, Input SPK creation, Progress SPK updates, and event bindings.
 */
(function (global) {
  'use strict';

  const App = (global.App = global.App || {});
  const {
    MONTHS,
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
    ALL_FIELD_DEFS,
    EDIT_FIELDS,
    PAYMENT_METHODS,
    LEASING_STATUSES,
    nowJakarta,
    currentMonth,
    todayDDMM,
    todayDDMMYYYY,
    derivePeriodFromDate,
    statusValue,
    validDateSPK,
    normalizeDateSPK,
    parseRupiah,
    formatRupiahDisplay,
    normalizeLeasingName,
    fieldValue,
    rowId,
    masterOptions,
    fillSelect,
    buildField,
    disableFields,
    payloadFromForm
  } = App.SpvFields;

  function createEmptyMaster() {
    return {
      sf: [], sales: [], bulan: [], status: STATUSES.slice(),
      tipe: [], leasing: [], proses: [], statusUnit: [],
      sumberProspek: [], cabang: []
    };
  }

  const state = {
    user: null,
    spvTeam: '',
    branch: DEFAULT_BRANCH,
    master: DEMO_MODE ? getDefaultSpvMaster(DEFAULT_BRANCH) : createEmptyMaster(),
    salesList: [],
    masterReady: false,
    masterLoading: false,
    rows: [],
    allTeamRows: [],
    dashLoading: false,
    dashLoaded: false,
    dashError: '',
    dashRequestId: 0,
    rowsLoading: false,
    rowsError: '',
    tab: 'dashboard',
    requestId: 0,
    creating: false,
    updating: false,
    selectedId: null,
    selectedOriginalStatus: '',
    selectedOriginalTglDo: '',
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
    if (name === 'metodeBayar') {
      return PAYMENT_METHODS.map(value => ({ value, label: value }));
    }
    if (name === 'leasingStatus') {
      return LEASING_STATUSES.map(value => ({ value, label: value }));
    }
    if (name === 'leasingAlt') {
      return masterOptions(state.master.leasing).filter(item => item.value.toUpperCase() !== 'CASH');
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

  function syncPaymentUI(prefix, sourceField = '') {
    const metodeEl = $(prefix + '_metodeBayar');
    const leasingEl = $(prefix + '_leasing');
    if (!metodeEl || !leasingEl) return;

    // Sinkronisasi 2 arah antara Metode Bayar dan pilihan Leasing = CASH
    if (sourceField === 'leasing') {
      if (statusValue(leasingEl.value) === 'CASH') {
        metodeEl.value = 'CASH';
      } else if (textValue(leasingEl.value) && statusValue(metodeEl.value) === 'CASH') {
        metodeEl.value = 'KREDIT';
      }
    } else if (sourceField === 'metodeBayar') {
      if (statusValue(metodeEl.value) === 'CASH') {
        setField(prefix, 'leasing', 'CASH');
      } else if (statusValue(leasingEl.value) === 'CASH') {
        leasingEl.value = '';
      }
    }

    const isCash = statusValue(metodeEl.value) === 'CASH' || statusValue(leasingEl.value) === 'CASH';
    if (isCash && statusValue(metodeEl.value) !== 'CASH') metodeEl.value = 'CASH';
    if (isCash && statusValue(leasingEl.value) !== 'CASH') setField(prefix, 'leasing', 'CASH');

    const creditOnlyFields = ['inAcc', 'leasing2', 'leasing3', 'dp', 'dpDisetujui', 'statusLeasing1', 'statusLeasing2', 'statusLeasing3', 'alasanReject'];
    creditOnlyFields.forEach(fname => {
      const el = $(prefix + '_' + fname);
      if (!el) return;
      el.disabled = isCash || (prefix === 'create' ? state.creating : state.updating);
      el.classList.toggle('is-cash-na', isCash);
      if (isCash) {
        el.value = '';
        if (el.tagName === 'INPUT') el.placeholder = 'Tidak Berlaku (CASH)';
      } else if (el.tagName === 'INPUT') {
        const def = ALL_FIELD_DEFS.find(f => f.name === fname);
        el.placeholder = (def && def.placeholder) || '';
      }
    });

    // Dynamic OTHER Leasing inputs (Leasing 1, 2, 3)
    [['leasing', 'leasingOther'], ['leasing2', 'leasing2Other'], ['leasing3', 'leasing3Other']].forEach(([selName, otherName]) => {
      const selEl = $(prefix + '_' + selName);
      const othEl = $(prefix + '_' + otherName);
      if (!selEl || !othEl) return;
      const showOther = !isCash && statusValue(selEl.value) === 'OTHER';
      const wrap = othEl.closest('.field');
      if (wrap) wrap.hidden = !showOther;
      othEl.required = showOther;
      if (!showOther) othEl.value = '';
    });
  }

  function resolveAndValidatePayment(prefix, payload) {
    const rawMetode = statusValue(payload.metodeBayar);
    const rawLeasing = statusValue(payload.leasing);
    const isCash = rawMetode === 'CASH' || rawLeasing === 'CASH';

    // Tanda Jadi tetap nominal aktual (dibersihkan format Rupiahnya jika numerik)
    if (Object.prototype.hasOwnProperty.call(payload, 'tandaJadi')) {
      payload.tandaJadi = parseRupiah(payload.tandaJadi);
    }

    if (isCash) {
      payload.metodeBayar = 'CASH';
      payload.leasing = 'CASH';
      payload.inAcc = '';
      payload.leasing2 = '';
      payload.leasing3 = '';
      payload.dp = '';
      payload.dpDisetujui = '';
      payload.statusLeasing1 = '';
      payload.statusLeasing2 = '';
      payload.statusLeasing3 = '';
      payload.alasanReject = '';
      delete payload.leasingOther;
      delete payload.leasing2Other;
      delete payload.leasing3Other;
      return { ok: true };
    }

    payload.metodeBayar = 'KREDIT';
    const knownLeasings = new Set(masterOptions(state.master.leasing).map(o => normalizeLeasingName(o.value)));

    const pairs = [
      ['leasing', 'leasingOther', 'Leasing 1'],
      ['leasing2', 'leasing2Other', 'Leasing 2'],
      ['leasing3', 'leasing3Other', 'Leasing 3']
    ];
    for (let i = 0; i < pairs.length; i++) {
      const [key, othKey, label] = pairs[i];
      if (!Object.prototype.hasOwnProperty.call(payload, key)) continue;
      let val = normalizeLeasingName(payload[key]);
      if (val === 'OTHER') {
        const custom = normalizeLeasingName(payload[othKey]);
        if (!custom || custom === 'OTHER' || custom === 'CASH') {
          return { ok: false, error: 'Nama Leasing Lainnya pada ' + label + ' wajib diisi dengan nama leasing aktual.' };
        }
        if (knownLeasings.has(custom)) {
          toast('info', 'Leasing sudah tersedia di Master', '"' + custom + '" sudah terdaftar di Master Data dan otomatis diselaraskan.');
        }
        val = custom;
      }
      if (i > 0 && val === 'CASH') {
        return { ok: false, error: 'CASH tidak boleh dipilih sebagai ' + label + ' pada transaksi kredit.' };
      }
      payload[key] = val;
      delete payload[othKey];
    }

    // Cegah duplikasi pilihan antar Leasing 1, 2, dan 3
    const chosen = [payload.leasing, payload.leasing2, payload.leasing3].filter(Boolean);
    if (new Set(chosen).size !== chosen.length) {
      return { ok: false, error: 'Pilihan Leasing 1, Leasing 2, dan Leasing 3 tidak boleh duplikat.' };
    }

    if (Object.prototype.hasOwnProperty.call(payload, 'dp')) {
      payload.dp = parseRupiah(payload.dp);
    }
    if (Object.prototype.hasOwnProperty.call(payload, 'dpDisetujui')) {
      payload.dpDisetujui = parseRupiah(payload.dpDisetujui);
    }

    // Peringatan halus jika DP disetujui > 0 saat status masih PENDING
    if (payload.status === 'PENDING' && payload.dpDisetujui && Number(payload.dpDisetujui) > 0) {
      toast('info', 'Catatan konsistensi nominal', 'DP Disetujui terisi sementara status SPK masih PENDING.');
    }
    return { ok: true };
  }

  function renderFields() {
    inputWizard.renderFields();
    progressUI.renderDrawerFields();
  }

  function setField(prefix, name, value) {
    const control = $(prefix + '_' + name);
    if (!control) return;
    let data = textValue(value);
    if (name === 'status' || name === 'metodeBayar') data = statusValue(data);
    if (control.tagName === 'SELECT') {
      const choices = optionsFor(control.dataset.master);
      const config = ALL_FIELD_DEFS.find(field => field.name === name) || { label: name };
      fillSelect(control, choices, {
        placeholder: state.masterReady || DEMO_MODE || ['status', 'metodeBayar', 'leasingStatus'].includes(name)
          ? ('Pilih ' + config.label.toLowerCase())
          : 'Memuat data…',
        noBlank: control.dataset.noBlank === 'true',
        selected: data,
        keepUnknown: (prefix === 'update' || name === 'leasing') && !!data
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
    inputWizard.reset();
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
      return getDemoRows().filter(row => (!bulan || statusValue(row.bulan) === statusValue(bulan)) && rowBelongsToSpv(row));
    }
    const query = {};
    if (bulan) query.bulan = bulan;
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
    optionsFor,
    isSpvRestricted,
    toast,
    loadRows: () => loadRows(),
    loadMaster: () => loadMaster()
  });

  const openFilteredProgress = ({ scope = 'all', sales = '', period = null } = {}) => {
    const p = period && period.month ? period : spvDashboardUI.getSelectedPeriod();
    if ($('filterScope')) $('filterScope').value = scope;
    if ($('filterSalesSpv')) $('filterSalesSpv').value = sales;
    if ($('filterStatus')) $('filterStatus').value = '';
    if ($('filterLeasingSpv')) $('filterLeasingSpv').value = '';
    if ($('filterAreaSpv')) $('filterAreaSpv').value = '';
    if ($('searchInput')) $('searchInput').value = '';
    if ($('progressPeriod') && p.month && p.year) {
      $('progressPeriod').value = p.month + '|' + p.year;
    }
    if (p.month && $('filterMonth')) $('filterMonth').value = p.month;
    if ($('filterYearSpv')) $('filterYearSpv').value = p.year || '';
    switchTab('progress');
  };

  const spvDashboardUI = App.SpvDashboard.create(state, {
    isSpvRestricted,
    switchTab: tab => switchTab(tab),
    openFilteredProgress
  });

  const teamUI = App.SpvTeam.create(state, {
    isSpvRestricted,
    optionsFor,
    toast,
    loadMaster: () => loadMaster(),
    saveDemoTeamSales,
    openFilteredProgress
  });

  const inputWizard = App.SpvInputWizard.create(state, {
    isSpvRestricted,
    optionsFor,
    setField,
    preferredBranch,
    lockSpvSfControl,
    switchTab: (tab, focusTab = false, force = false) => switchTab(tab, focusTab, force)
  });

  function applyMaster(master, salesList, firstLoad = false) {
    if (!master || typeof master !== 'object') throw new Error('Data master tidak ditemukan pada respons server.');
    Object.keys(DEFAULT_SPV_MASTER).forEach(key => {
      if (!Array.isArray(master[key])) {
        throw new Error('Data master "' + key + '" tidak berupa daftar.');
      }
    });
    if (!masterOptions(master.bulan).length) throw new Error('Daftar bulan pada data master kosong.');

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
        if (!control) return;
        const current = firstLoad && field.name === 'cabang' ? preferredBranch() : control.value;
        setField('create', field.name, current);
      }
    });
    progressUI.ALL_UPDATE_DEFS.forEach(field => {
      if (field.type === 'select' && $('update_' + field.name)) {
        setField('update', field.name, $('update_' + field.name).value);
      }
    });
    fillSelect($('filterMonth'), optionsFor('bulan'), {
      noBlank: true,
      selected: firstLoad ? preferredProgressMonth() : ($('filterMonth').value || preferredMonth())
    });
    if ($('dashPeriod') || $('progressPeriod')) {
      const nowJkt = nowJakarta();
      const nowY = Number(nowJkt.year);
      const nowM = Number(nowJkt.month); // 1..12
      const minYear = Math.min(2025, nowY);
      const periodOpts = [];
      // Urut dari periode berjalan (terbaru) mundur ke historis; sembunyikan periode masa depan secara default
      for (let yr = nowY; yr >= minYear; yr--) {
        const maxM = yr === nowY ? nowM : 12;
        for (let mIdx = maxM; mIdx >= 1; mIdx--) {
          const mUpper = MONTHS[mIdx - 1];
          periodOpts.push({
            value: mUpper + '|' + yr,
            label: App.SpvDashboard.prettyMonthName(mUpper) + ' ' + yr
          });
        }
      }
      const defaultPeriod = DEMO_MODE
        ? ('DESEMBER|' + Math.min(2026, nowY))
        : (MONTHS[nowM - 1] + '|' + nowY);
      if ($('dashPeriod')) {
        fillSelect($('dashPeriod'), periodOpts, {
          noBlank: true,
          selected: firstLoad ? defaultPeriod : ($('dashPeriod').value || defaultPeriod)
        });
      }
      if ($('progressPeriod')) {
        fillSelect($('progressPeriod'), periodOpts, {
          noBlank: true,
          selected: firstLoad ? defaultPeriod : ($('progressPeriod').value || defaultPeriod)
        });
        const [pm, py] = textValue($('progressPeriod').value).split('|');
        if (pm && $('filterMonth')) $('filterMonth').value = pm;
        if (py && $('filterYearSpv')) $('filterYearSpv').value = py;
      }
      if ($('teamPeriod')) {
        fillSelect($('teamPeriod'), periodOpts, {
          noBlank: true,
          selected: firstLoad ? defaultPeriod : ($('teamPeriod').value || defaultPeriod)
        });
      }
    }
    if ($('filterSalesSpv')) {
      const salesOpts = optionsFor('sales');
      fillSelect($('filterSalesSpv'), salesOpts, {
        placeholder: 'Semua Sales',
        noBlank: false,
        selected: $('filterSalesSpv').value || ''
      });
    }
    if ($('filterLeasingSpv')) {
      fillSelect($('filterLeasingSpv'), optionsFor('leasing'), {
        placeholder: 'Semua Leasing',
        noBlank: false,
        selected: $('filterLeasingSpv').value || ''
      });
    }
    if ($('filterAreaSpv')) {
      fillSelect($('filterAreaSpv'), optionsFor('cabang'), {
        placeholder: 'Semua Area',
        noBlank: false,
        selected: $('filterAreaSpv').value || ''
      });
    }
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
      inputWizard.syncPeriodFromTgl();
      inputWizard.syncPaymentCards('KREDIT', false);
      setField('create', 'status', 'PENDING');
      inputWizard.syncStatusConditionals(false);
    }
    lockSpvSfControl();
  }

  let inFlightDashPromise = null;

  async function loadDashboardRows(force = false) {
    if (!state.masterReady) return;
    if (!force && state.dashLoaded && !state.dashError) {
      spvDashboardUI.render();
      return;
    }
    if (!force && inFlightDashPromise) return inFlightDashPromise;

    const reqId = ++state.dashRequestId;
    state.dashLoading = true;
    state.dashError = '';
    spvDashboardUI.render();

    inFlightDashPromise = (async () => {
      try {
        const fetched = await getSpkData('');
        if (reqId !== state.dashRequestId) return;
        state.allTeamRows = fetched;
        state.dashLoaded = true;
        state.dashError = '';
      } catch (err) {
        if (reqId !== state.dashRequestId) return;
        state.dashError = (err && err.message) ? err.message : 'Gagal memuat data transaksi tim. Silakan coba lagi.';
      } finally {
        if (reqId === state.dashRequestId) {
          state.dashLoading = false;
          inFlightDashPromise = null;
          spvDashboardUI.render();
          if (state.tab === 'progress') progressUI.renderRows();
          if (state.tab === 'team') teamUI.renderTeam();
        }
      }
    })();
    return inFlightDashPromise;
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
      const wasFirstLoad = !state.masterReady;
      const { master, salesList } = await getMasterData();
      // Set masterReady SEBELUM applyMaster agar placeholder dropdown langsung berubah dari "Memuat data…" ke "Pilih …"
      state.masterReady = true;
      applyMaster(master, salesList, wasFirstLoad);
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
      await loadDashboardRows(true);
      teamUI.renderTeam();
    } catch (error) {
      state.masterReady = false;
      state.dashLoading = false;
      state.dashError = 'Gagal memuat data master: ' + error.message;
      spvDashboardUI.render();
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

  function switchTab(tab, focusTab = false, force = false) {
    const validTabs = ['dashboard', 'input', 'progress', 'team'];
    if (!validTabs.includes(tab)) return;
    if (!force && state.tab === 'input' && tab !== 'input') {
      inputWizard.confirmLeaveIfDirty(() => switchTab(tab, focusTab, true));
      return;
    }
    state.tab = tab;
    const map = {
      dashboard: { btn: 'tabDashboard', panel: 'panelDashboard' },
      input: { btn: 'tabInput', panel: 'panelInput' },
      progress: { btn: 'tabProgress', panel: 'panelProgress' },
      team: { btn: 'tabTeam', panel: 'panelTeam' }
    };
    validTabs.forEach(key => {
      const active = key === tab;
      if ($(map[key].btn)) {
        $(map[key].btn).setAttribute('aria-selected', String(active));
        $(map[key].btn).tabIndex = active ? 0 : -1;
      }
      if ($(map[key].panel)) $(map[key].panel).hidden = !active;
    });
    document.querySelectorAll('#mobileBottomNav [data-spv-tab]').forEach(btn => {
      btn.setAttribute('aria-current', btn.dataset.spvTab === tab ? 'page' : 'false');
    });
    if (focusTab && $(map[tab].btn)) $(map[tab].btn).focus();
    try { global.scrollTo({ top: 0, behavior: 'instant' }); } catch (_) { global.scrollTo(0, 0); }

    if (tab === 'dashboard') {
      spvDashboardUI.render();
    } else if (tab === 'progress') {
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

    if (!inputWizard.validateAllSteps()) return;

    const payload = inputWizard.collectFormData();
    const derived = derivePeriodFromDate(payload.tgl);
    if (!derived) {
      toast('error', 'Tanggal SPK tidak valid', 'Pilih tanggal SPK yang benar.');
      return;
    }
    payload.tgl = normalizeDateSPK(payload.tgl);
    payload.bulan = derived.bulan;
    payload.tahun = derived.tahun;

    const payCheck = resolveAndValidatePayment('create', payload);
    if (!payCheck.ok) {
      toast('error', 'Data pembayaran belum valid', payCheck.error);
      inputWizard.goToStep(2, true);
      return;
    }

    if (payload.tglApprove) {
      payload.tglApprove = normalizeDateSPK(payload.tglApprove);
    }
    if (payload.status === 'DO') {
      if (!payload.tglDo || !validDateSPK(payload.tglDo)) {
        toast('error', 'Tanggal DO belum valid', 'Isi tanggal realisasi DO yang sebenarnya.');
        inputWizard.goToStep(3, true);
        return;
      }
      payload.tglDo = normalizeDateSPK(payload.tglDo);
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

    if ($('createSubmitError')) $('createSubmitError').hidden = true;
    state.creating = true;
    disableFields('create', CREATE_FIELDS, true);
    if ($('wizardBackBtn')) $('wizardBackBtn').disabled = true;
    setButtonLoading($('submitCreate'), true, 'Simpan SPK', 'Menyimpan SPK…', 'save');

    let createOk = false;
    try {
      await createSpk(payload);
      createOk = true;
      if (global.parent && global.parent !== global) {
        const targetOrigin = (global.location && global.location.origin && global.location.origin !== 'null') ? global.location.origin : '*';
        try { global.parent.postMessage({ type: 'SPK_MUTATED' }, targetOrigin); } catch (_) {}
      }
      $('filterMonth').value = payload.bulan;
      $('filterStatus').value = '';
      $('searchInput').value = '';
      state.loadedMonth = null;
      toast(
        'success',
        DEMO_MODE ? 'SPK demo tersimpan' : 'SPK berhasil disimpan',
        payload.namaCustomer + ' · ' + payload.bulan + (DEMO_MODE ? ' · Data lokal' : '')
      );
      inputWizard.showSuccessState(payload);
      await loadDashboardRows(true);
      teamUI.renderTeam();
    } catch (error) {
      inputWizard.showSubmitError(error);
      toast('error', 'SPK gagal disimpan', error.message);
    } finally {
      state.creating = false;
      disableFields('create', CREATE_FIELDS, false);
      lockSpvSfControl();
      if ($('wizardBackBtn')) $('wizardBackBtn').disabled = false;
      setButtonLoading($('submitCreate'), false, 'Simpan SPK', 'Menyimpan SPK…', 'save');
      if (createOk) flashButtonSuccess($('submitCreate'), 'Tersimpan', 'Simpan SPK', 'save');
      $('submitCreate').disabled = !state.masterReady;
    }
  }

  async function handleUpdate(event) {
    event.preventDefault();
    if (state.updating || !state.selectedId || !state.masterReady) return;

    const idSpk = state.selectedId;
    const orig = progressUI.getOriginalSnapshot() || {};
    const cur = progressUI.collectDrawerValues();
    const diff = App.SpvUpdateHelpers.buildDirtyUpdatePayload(orig, cur, {
      statuses: STATUSES,
      expectedUpdatedAt: state.selectedUpdatedAt || ''
    });

    if (!diff.ok) {
      progressUI.showDrawerFieldErrors(diff.errors);
      return;
    }
    if (!diff.hasChanges) {
      toast('info', 'Tidak ada perubahan', 'Belum ada data yang diubah pada SPK ini.');
      progressUI.closeUpdateModal(true);
      return;
    }

    const payload = diff.payload;
    const existingRow = (state.allTeamRows || []).find(r => rowId(r) === idSpk) || (state.rows || []).find(r => rowId(r) === idSpk);
    const customer = textValue(fieldValue(existingRow, 'namaCustomer'));

    state.updating = true;
    disableFields('update', progressUI.ALL_UPDATE_DEFS, true);
    $('closeModal').disabled = true;
    $('cancelUpdate').disabled = true;
    progressUI.clearDrawerErrors();
    setButtonLoading($('submitUpdate'), true, 'Simpan Perubahan', 'Menyimpan perubahan...', 'save');

    let success = false;
    let updatedRowLocal = existingRow ? { ...existingRow, ...payload } : null;
    try {
      await updateSpk(idSpk, payload);
      state.rows = state.rows.map(row => (rowId(row) === idSpk ? { ...row, ...payload } : row));
      state.allTeamRows = (state.allTeamRows || []).map(row => (rowId(row) === idSpk ? { ...row, ...payload } : row));
      success = true;
      if (global.parent && global.parent !== global) {
        const targetOrigin = (global.location && global.location.origin && global.location.origin !== 'null') ? global.location.origin : '*';
        try { global.parent.postMessage({ type: 'SPK_MUTATED' }, targetOrigin); } catch (_) {}
      }
    } catch (error) {
      const msg = (error && error.message) ? String(error.message) : 'Gagal menyimpan perubahan.';
      const isTimeout = /timeout|abort|waktu habis|terlalu lama/i.test(msg);
      $('updateError').textContent = isTimeout
        ? 'Koneksi melampaui batas waktu. Verifikasi data terbaru sebelum mencoba menyimpan ulang agar tidak terjadi konflik.'
        : msg;
      $('updateError').hidden = false;
      if ($('updateErrorActions')) $('updateErrorActions').hidden = false;
      if ($('updateVerifyBtn')) $('updateVerifyBtn').hidden = !isTimeout;
      toast('error', 'Update progress gagal', msg);
    } finally {
      state.updating = false;
      disableFields('update', progressUI.ALL_UPDATE_DEFS, false);
      $('closeModal').disabled = false;
      $('cancelUpdate').disabled = false;
      setButtonLoading($('submitUpdate'), false, 'Simpan Perubahan', 'Menyimpan perubahan...', 'save');
    }

    if (success) {
      flashButtonSuccess($('submitUpdate'), 'Tersimpan', 'Simpan Perubahan', 'save');
      progressUI.closeUpdateModal(true);
      await Promise.all([loadRows(), loadDashboardRows(true)]);
      const stillVisible = updatedRowLocal ? progressUI.isRowVisibleInCurrentFilter(updatedRowLocal) : true;
      if (!stillVisible) {
        toast('success', 'SPK berhasil diperbarui.', (customer || 'SPK') + ' berhasil disimpan dan berpindah kategori dari filter saat ini.');
      } else {
        toast('success', 'SPK berhasil diperbarui.', (customer || 'SPK') + (payload.status ? ' · ' + payload.status : ''));
      }
    }
  }

  function bindEvents() {
    $('tabDashboard').addEventListener('click', () => switchTab('dashboard'));
    $('tabInput').addEventListener('click', () => switchTab('input'));
    $('tabProgress').addEventListener('click', () => switchTab('progress'));
    $('tabTeam').addEventListener('click', () => switchTab('team'));
    const tabOrder = ['dashboard', 'input', 'progress', 'team'];
    [$('tabDashboard'), $('tabInput'), $('tabProgress'), $('tabTeam')].forEach(tab => {
      tab.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const idx = tabOrder.indexOf(state.tab);
        const next = event.key === 'Home'
          ? 'dashboard'
          : event.key === 'End'
            ? 'team'
            : event.key === 'ArrowRight'
              ? tabOrder[(idx + 1) % tabOrder.length]
              : tabOrder[(idx - 1 + tabOrder.length) % tabOrder.length];
        switchTab(next, true);
      });
    });
    spvDashboardUI.bindEvents();
    if ($('spvDashRetryBtn')) {
      $('spvDashRetryBtn').addEventListener('click', () => {
        if (!state.masterReady) loadMaster();
        else loadDashboardRows(true);
      });
    }
    document.querySelectorAll('#mobileBottomNav [data-spv-tab]').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.spvTab));
    });
    if ($('filterScope')) $('filterScope').addEventListener('change', progressUI.renderRows);
    if ($('filterSalesSpv')) $('filterSalesSpv').addEventListener('change', progressUI.renderRows);
    teamUI.bindEvents();

    $('retryMaster').addEventListener('click', loadMaster);
    $('createForm').addEventListener('submit', handleCreate);
    inputWizard.bindEvents();
    progressUI.bindDrawerEvents();

    // Quick Filter Cards pada Update SPK
    document.querySelectorAll('#updateQuickFilters [data-qf]').forEach(btn => {
      btn.addEventListener('click', () => {
        if ($('filterScope')) $('filterScope').value = btn.dataset.qf;
        progressUI.renderRows();
      });
    });

    if ($('progressPeriod')) {
      $('progressPeriod').addEventListener('change', () => {
        const [pm, py] = textValue($('progressPeriod').value).split('|');
        if (pm && $('filterMonth')) $('filterMonth').value = pm;
        if ($('filterYearSpv')) $('filterYearSpv').value = py || '';
        loadRows();
      });
    }
    if ($('sortSpk')) $('sortSpk').addEventListener('change', progressUI.renderRows);
    if ($('filterLeasingSpv')) $('filterLeasingSpv').addEventListener('change', progressUI.renderRows);
    if ($('filterAreaSpv')) $('filterAreaSpv').addEventListener('change', progressUI.renderRows);
    if ($('toggleAdvFilterBtn') && $('advFilterPanel')) {
      $('toggleAdvFilterBtn').addEventListener('click', () => {
        const nextOpen = $('advFilterPanel').hidden;
        $('advFilterPanel').hidden = !nextOpen;
        $('toggleAdvFilterBtn').setAttribute('aria-expanded', String(nextOpen));
      });
    }
    if ($('resetProgressFilterBtn')) {
      $('resetProgressFilterBtn').addEventListener('click', () => progressUI.resetFilters());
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
    let searchTimer = null;
    $('searchInput').addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => progressUI.renderRows(), 160);
    });
    $('refreshRows').addEventListener('click', () => {
      if (!state.masterReady) { loadMaster(); return; }
      Promise.all([loadRows(), loadDashboardRows(true)]);
    });

    if ($('updateRetryBtn')) {
      $('updateRetryBtn').addEventListener('click', () => $('updateForm').requestSubmit());
    }
    if ($('updateVerifyBtn')) {
      $('updateVerifyBtn').addEventListener('click', async () => {
        await Promise.all([loadRows(), loadDashboardRows(true)]);
        toast('info', 'Data diverifikasi', 'Daftar SPK terbaru telah dimuat ulang dari server.');
      });
    }

    $('closeModal').addEventListener('click', () => progressUI.closeUpdateModal(false));
    $('cancelUpdate').addEventListener('click', () => progressUI.closeUpdateModal(false));
    $('progressModal').addEventListener('cancel', event => {
      event.preventDefault();
      progressUI.closeUpdateModal(false);
    });
    $('progressModal').addEventListener('close', progressUI.handleModalClosed);
    $('progressModal').addEventListener('click', event => {
      if (event.target !== $('progressModal')) return;
      const bounds = $('progressModal').getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) {
        progressUI.closeUpdateModal(false);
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
    if ($('mobileBottomNav')) $('mobileBottomNav').hidden = true;
    global.location.href = 'index.html';
  }

  function handleAuthenticated(user) {
    state.user = user;
    state.branch = user.branch || DEFAULT_BRANCH;
    const rawTeam = textValue(user.teamSf).toUpperCase();
    state.spvTeam = (user.role === 'SPV' && rawTeam && rawTeam !== 'ALL') ? rawTeam : '';
    state.master = DEMO_MODE ? getDefaultSpvMaster(state.branch) : createEmptyMaster();
    state.salesList = [];
    state.masterReady = false;
    state.rows = [];
    state.allTeamRows = [];
    state.loadedMonth = null;
    state.demoRows = null;
    syncBranchHeader();
    resetCreateForm();
    if (DEMO_MODE) {
      fillSelect($('filterMonth'), optionsFor('bulan'), { noBlank: true, selected: currentMonth() });
    }
    const isEmbed = document.body.classList.contains('is-embedded');
    if ($('mobileBottomNav')) $('mobileBottomNav').hidden = isEmbed;
    switchTab(isEmbed ? 'input' : 'dashboard');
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
