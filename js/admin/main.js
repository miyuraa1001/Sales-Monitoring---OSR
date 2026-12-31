/**
 * Executive Monitoring (Admin) — Application Entry Point (D660)
 * Manages collapsible sidebar navigation (9 views), D660 data loading,
 * advanced filters, dark mode, Excel exports, and existing Logs/Master integrations.
 */
(function (global) {
  'use strict';

  const App = (global.App = global.App || {});
  const {
    MONTHS,
    YEARS,
    DEMO_MODE,
    STORAGE_KEYS,
    DEFAULT_BRANCH,
    BUSINESS_RULES,
    setActiveBranch,
    getBranchInfo,
    getDemoBranchData,
    storageKeyFor
  } = App.Config;
  const {
    $,
    refreshIcons,
    nameKey,
    clone,
    readValue,
    fmt,
    pct,
    ratio,
    setButtonLoading,
    showToast,
    gasRequest
  } = App.Utils;
  const { buildXlsx, base64Encode, triggerExcelDownload } = App.Xlsx;
  const { mountLoginGate, clearSession } = App.Auth;
  const {
    readMasterResponse,
    periodDefaults,
    prettyMonth,
    PERIOD_PRESETS,
    resolvePeriodSpec,
    rowYear,
    salesOf,
    customerOf,
    statusOf,
    typeOf,
    sourceOf,
    leasingOf,
    classifyLeasing,
    calculateDashboard
  } = App.AdminAnalytics;

  const VIEW_META = {
    dashboard: { panel: 'panelDashboard', title: 'Ringkasan Kinerja Cabang', showFilters: true, showAreaAndAdv: true },
    spkos: { panel: 'panelSpkOs', title: 'SPK & Outstanding', showFilters: true, showAreaAndAdv: true },
    sales: { panel: 'panelSales', title: 'Performa Sales & Tim', showFilters: true, showAreaAndAdv: true },
    product: { panel: 'panelProduct', title: 'Analisis Produk & Stok', showFilters: true, showAreaAndAdv: false },
    leasing: { panel: 'panelLeasing', title: 'Leasing & MSCP ACC', showFilters: true, showAreaAndAdv: true },
    market: { panel: 'panelMarket', title: 'Analisis Pasar & Kompetitor', showFilters: true, showAreaAndAdv: false },
    spvform: { panel: 'panelSpvForm', title: 'Form SPV — Input & Progress SPK', showFilters: false, showAreaAndAdv: false },
    logs: { panel: 'panelLogs', title: 'Input Log Bulanan', showFilters: false, showAreaAndAdv: false },
    master: { panel: 'panelMaster', title: 'Kelola Master Data', showFilters: false, showAreaAndAdv: false },
    export: { panel: 'panelExport', title: 'Export Laporan', showFilters: true, showAreaAndAdv: false }
  };

  const state = {
    user: null,
    branch: DEFAULT_BRANCH, // Fokus DSO Lampung Ahmad Yani (D660)
    tab: 'dashboard',
    master: null,
    salesList: [],
    dropdowns: null,
    draftSales: [],
    draftDropdowns: null,
    dirty: false,
    saving: false,
    masterReady: false,
    masterLoading: false,
    rowsLoading: false,
    rowsReady: false,
    rows: [],
    rowsError: '',
    dashboardSalesTargets: null,
    dashboardConfig: null,
    dashboardLogs: null,
    requestId: 0,
    masterError: '',
    refreshing: false,
    exporting: new Set(),
    sort: { key: 'ach', direction: -1 },
    spkPage: 1,
    chart: null,
    cumChart: null,
    radarExpanded: false,
    radarFilter: 'all',
    lastSyncAt: null,
    drawerHistory: [],
    drawerReturnFocus: null,
    lastData: null,
    demoMasterCache: null,
    demoStorageFailed: false
  };

  function toast(type, title, message = '') {
    showToast($('toastRegion'), type, title, message);
  }

  function fillSelect(select, options, selected = '', placeholder = '') {
    if (!select) return;
    select.replaceChildren();
    if (placeholder) select.append(new Option(placeholder, ''));
    options.forEach(option => {
      let label = option;
      if (select.id === 'filterMonth') {
        label = PERIOD_PRESETS[option] ? PERIOD_PRESETS[option].label : prettyMonth(option);
      } else if (select.id === 'filterYear') {
        label = option === 'ALL' ? 'Semua Tahun' : option;
      } else if (option === 'ALL') {
        label = select.id === 'filterArea' ? 'Semua Area' : 'Semua';
      }
      select.append(new Option(label, option));
    });
    const match = options.find(option => nameKey(option) === nameKey(selected));
    if (match) select.value = match;
    else if (selected) {
      select.append(new Option(selected, selected));
      select.value = selected;
    } else if (placeholder) select.value = '';
    else if (options.length) select.value = options[0];
  }

  function setConnection(kind, title, message, retry = false) {
    const banner = $('connectionBanner');
    banner.hidden = kind === 'demo' && !state.demoStorageFailed;
    banner.dataset.kind = kind;
    $('connectionTitle').textContent = title;
    $('connectionMessage').textContent = message;
    $('retryConnection').hidden = !retry;
  }

  function demoMasterResponse() {
    let saved = null;
    const key = storageKeyFor(STORAGE_KEYS.adminDemoMaster, state.branch);
    try {
      const raw = localStorage.getItem(key);
      if (raw) saved = readMasterResponse(JSON.parse(raw));
    } catch (_) {
      state.demoStorageFailed = true;
    }
    if (saved) return { ok: true, master: saved.master, salesList: saved.salesList };
    const demoData = getDemoBranchData(state.branch);
    return {
      ok: true,
      master: {
        ...clone(demoData.dropdowns),
        sales: demoData.sales.map(s => s.nama),
        bulan: MONTHS.slice(),
        status: ['PENDING', 'VALID', 'DO', 'CANCEL']
      },
      salesList: clone(demoData.sales)
    };
  }

  async function getMasterData() {
    if (DEMO_MODE) return state.demoMasterCache ? clone(state.demoMasterCache) : demoMasterResponse();
    return gasRequest('getMaster', { branch: state.branch });
  }

  async function getDashboardData(month, year, area) {
    if (DEMO_MODE) {
      const demoData = getDemoBranchData(state.branch);
      return {
        rows: clone(demoData.rows), // Semua periode tersedia untuk N-2/N-1/N & carry-over O/S!
        salesTargets: null,
        config: null,
        logs: {
          periode: { HARI_KERJA: 25 },
          unit: [
            { TIPE_MOBIL: 'SIGRA', STOCK_AWAL: 14, STOCK_NIK_LAMA: 2, RRN: 10, ALOKASI: 12, PLAN_SPK: 20, FAKPOL: 11, HOT_PROSPEK: 18 },
            { TIPE_MOBIL: 'XENIA', STOCK_AWAL: 9, STOCK_NIK_LAMA: 1, RRN: 6, ALOKASI: 8, PLAN_SPK: 12, FAKPOL: 7, HOT_PROSPEK: 11 },
            { TIPE_MOBIL: 'TERIOS', STOCK_AWAL: 8, STOCK_NIK_LAMA: 0, RRN: 5, ALOKASI: 6, PLAN_SPK: 10, FAKPOL: 6, HOT_PROSPEK: 9 },
            { TIPE_MOBIL: 'GM PU', STOCK_AWAL: 12, STOCK_NIK_LAMA: 1, RRN: 9, ALOKASI: 10, PLAN_SPK: 15, FAKPOL: 9, HOT_PROSPEK: 14 }
          ],
          market: [
            { TIPE_MOBIL: 'SIGRA', TOTAL_MARKET: 210, MARKET_DAIHATSU: 68, RANK: 1 },
            { TIPE_MOBIL: 'GM PU', TOTAL_MARKET: 160, MARKET_DAIHATSU: 54, RANK: 1 },
            { TIPE_MOBIL: 'TERIOS', TOTAL_MARKET: 145, MARKET_DAIHATSU: 29, RANK: 2 },
            { TIPE_MOBIL: 'TOTAL_ALL', TOTAL_MARKET: 1240, MARKET_DAIHATSU: 248, RANK: 2 }
          ],
          kompetitor: [
            { BRAND: 'TOYOTA', CABANG: 'AUTO2000 RADEN INTAN', TOTAL_DO: 132 },
            { BRAND: 'TOYOTA', CABANG: 'AUTO2000 RAJABASA', TOTAL_DO: 84 },
            { BRAND: 'HONDA', CABANG: 'LAMPUNG RAYA', TOTAL_DO: 61 },
            { BRAND: 'MITSUBISHI', CABANG: 'BUDI BERLIAN', TOTAL_DO: 49 }
          ]
        }
      };
    }

    const spec = resolvePeriodSpec(month, year);
    const isSingle = spec.isSingleMonth && !spec.isAllYears;
    const monthNum = isSingle ? spec.months[0] : 0;

    // Ambil seluruh SPK & log cabang penuh (area: 'ALL') agar Analisis Produk, Pasar & Export tidak terpotong filter area
    const [allSpkRes, dashRes] = await Promise.all([
      gasRequest('getSpk', { branch: state.branch, timeoutMs: 28000 }).catch(() => null),
      isSingle
        ? gasRequest('getDashboard', {
          branch: state.branch,
          query: { tahun: year, bulan: monthNum, area: 'ALL' },
          timeoutMs: 28000
        }).catch(() => null)
        : Promise.resolve(null)
    ]);

    const rows = (allSpkRes && Array.isArray(allSpkRes.rows))
      ? allSpkRes.rows
      : (dashRes && Array.isArray(dashRes.rows) ? dashRes.rows : null);

    if (!rows) throw new Error('Gagal memuat data transaksi SPK dari server.');

    return {
      rows: rows.filter(r => r && typeof r === 'object' && !Array.isArray(r)),
      salesTargets: (dashRes && Array.isArray(dashRes.salesTargets)) ? dashRes.salesTargets : null,
      config: (dashRes && dashRes.config) || null,
      logs: (dashRes && dashRes.logs) || null
    };
  }

  async function saveMasterData(salesList, dropdowns) {
    const payload = { action: 'saveMaster', branch: state.branch, salesList: clone(salesList), dropdowns: clone(dropdowns) };
    if (!DEMO_MODE) return gasRequest('saveMaster', { branch: state.branch, post: payload });

    const demoResponse = {
      ok: true,
      salesList: clone(salesList),
      master: { ...clone(state.master || {}), ...clone(dropdowns), sales: salesList.map(item => item.nama), bulan: MONTHS.slice() }
    };
    state.demoMasterCache = clone(demoResponse);
    try {
      localStorage.setItem(storageKeyFor(STORAGE_KEYS.adminDemoMaster, state.branch), JSON.stringify(demoResponse));
      state.demoStorageFailed = false;
    } catch (_) {
      state.demoStorageFailed = true;
    }
    return { ok: true };
  }

  const dashboardUI = App.AdminDashboard.create(state, {
    switchView: (viewKey, subTab) => switchView(viewKey, subTab),
    getViewMeta: key => VIEW_META[key] || VIEW_META.dashboard
  });
  const logsUI = App.AdminLogs.create(state, {
    toast,
    refreshDashboard: () => loadRows()
  });
  const masterUI = App.AdminMaster.create(state, {
    fillSelect,
    showEmpty: dashboardUI.showEmpty,
    toast,
    setConnection,
    saveMasterData,
    renderDashboard: dashboardUI.renderDashboard
  });

  function syncAdvancedFilterOptions(dropdowns) {
    const info = getBranchInfo(state.branch);
    const areas = (dropdowns && Array.isArray(dropdowns.cabang) && dropdowns.cabang.length)
      ? ['ALL', ...dropdowns.cabang]
      : info.areas.slice();
    fillSelect($('filterArea'), areas, $('filterArea').value || 'ALL');
    fillSelect($('filterTeam'), ['ALL', ...((dropdowns && dropdowns.sf) || [])], $('filterTeam').value || 'ALL');
    fillSelect($('filterTypeAdv'), ['ALL', ...((dropdowns && dropdowns.tipe) || [])], $('filterTypeAdv').value || 'ALL');
    fillSelect($('filterLeasingAdv'), ['ALL', ...((dropdowns && dropdowns.leasing) || [])], $('filterLeasingAdv').value || 'ALL');
  }

  function updateAdvancedFilterBadge() {
    const count = ['filterTeam', 'filterStatusAdv', 'filterTypeAdv', 'filterLeasingAdv']
      .filter(id => $(id) && $(id).value && $(id).value !== 'ALL').length;
    const badge = $('advancedFilterBadge');
    if (badge) {
      badge.textContent = String(count);
      badge.hidden = count === 0;
    }
  }

  function applyMasterData(response, preserveDraft = false) {
    const data = readMasterResponse(response);
    state.master = data.master;
    state.salesList = data.salesList;
    state.dropdowns = data.dropdowns;
    state.masterReady = true;
    syncAdvancedFilterOptions(data.dropdowns);
    if (!preserveDraft || !state.dirty) {
      state.draftSales = clone(data.salesList);
      state.draftDropdowns = clone(data.dropdowns);
      state.dirty = false;
    }
    masterUI.renderMaster();
  }

  async function loadMaster() {
    if (state.masterLoading || state.saving) return false;
    state.masterLoading = true;
    state.masterError = '';
    masterUI.updateMasterControls();
    dashboardUI.renderDashboard();

    try {
      const response = await getMasterData();
      applyMasterData(response, true);
      $('connectionBanner').hidden = true;
      return true;
    } catch (error) {
      state.masterError = error.message;
      setConnection('error', 'Gagal memuat master.', error.message, true);
      if (!state.masterReady) masterUI.renderMaster();
      return false;
    } finally {
      state.masterLoading = false;
      masterUI.updateMasterControls();
      dashboardUI.renderDashboard();
    }
  }

  async function loadRows() {
    const month = $('filterMonth').value;
    const year = $('filterYear').value;
    const area = $('filterArea').value;
    const ticket = ++state.requestId;
    state.rowsLoading = true;
    state.rowsReady = false;
    state.rowsError = '';
    state.radarExpanded = false;
    state.radarFilter = 'all';
    dashboardUI.renderDashboard();

    try {
      const payload = await getDashboardData(month, year, area);
      if (ticket !== state.requestId) return false;
      state.rows = payload.rows;
      state.dashboardSalesTargets = payload.salesTargets;
      state.dashboardConfig = payload.config;
      state.dashboardLogs = payload.logs;
      state.rowsReady = true;
      state.lastSyncAt = new Date();
      return true;
    } catch (error) {
      if (ticket !== state.requestId) return false;
      state.rowsError = error.message;
      state.rowsReady = false;
      return false;
    } finally {
      if (ticket === state.requestId) {
        state.rowsLoading = false;
        dashboardUI.renderDashboard();
      }
    }
  }

  async function refreshAll(notify = true) {
    if (state.refreshing || state.saving) return;
    state.refreshing = true;
    $('refreshButton').disabled = true;
    try {
      const masterOk = state.dirty && state.masterReady ? true : await loadMaster();
      const rowsOk = await loadRows();
      if (notify && masterOk && rowsOk) {
        toast('success', 'Monitoring diperbarui', 'Data cabang D660 telah dimuat ulang.');
      }
    } finally {
      state.refreshing = false;
      $('refreshButton').disabled = false;
    }
  }

  function closeMobileSidebar() {
    $('appShell').classList.remove('is-mobile-open');
    $('sidebarBackdrop').hidden = true;
  }

  function switchView(viewKey, subTab = null) {
    if (!VIEW_META[viewKey]) return;
    if (state.tab === 'logs' && viewKey !== 'logs' && logsUI && typeof logsUI.isDirty === 'function' && logsUI.isDirty()) {
      const ok = global.confirm('Ada perubahan pada Input Log Bulanan yang belum disimpan. Yakin ingin pindah halaman?');
      if (!ok) return;
      if (typeof logsUI.clearDirty === 'function') logsUI.clearDirty();
    }
    state.tab = viewKey;
    const meta = VIEW_META[viewKey];

    document.querySelectorAll('.nav-item[data-view]').forEach(btn => {
      const active = btn.dataset.view === viewKey;
      btn.setAttribute('aria-selected', String(active));
      if (active && typeof btn.scrollIntoView === 'function') {
        btn.scrollIntoView({ block: 'nearest' });
      }
    });
    Object.keys(VIEW_META).forEach(key => {
      const el = $(VIEW_META[key].panel);
      if (el) el.hidden = key !== viewKey;
    });

    $('viewTitle').textContent = meta.title;
    $('globalFilterSection').hidden = !meta.showFilters;
    if ($('filterArea')) $('filterArea').hidden = !meta.showAreaAndAdv;
    if ($('advancedFilterToggle')) $('advancedFilterToggle').hidden = !meta.showAreaAndAdv;
    if (!meta.showAreaAndAdv && $('advancedFilterPanel')) {
      $('advancedFilterPanel').hidden = true;
      if ($('advancedFilterToggle')) $('advancedFilterToggle').setAttribute('aria-expanded', 'false');
    }
    const scopePill = $('scopeNoticePill');
    if (scopePill) {
      scopePill.hidden = meta.showAreaAndAdv || !meta.showFilters;
      scopePill.textContent = 'Cakupan: Cabang Penuh (D660)';
    }
    closeMobileSidebar();

    // Reset scroll position ke atas setiap perpindahan menu
    try { global.scrollTo({ top: 0, behavior: 'instant' }); } catch (_) { global.scrollTo(0, 0); }

    if (viewKey === 'spvform') {
      const frame = $('spvFormFrame');
      if (frame && !frame.dataset.loaded) {
        frame.src = 'spv.html?embed=1';
        frame.dataset.loaded = '1';
      } else if (frame && frame.contentWindow) {
        const targetOrigin = (global.location && global.location.origin && global.location.origin !== 'null') ? global.location.origin : '*';
        try { frame.contentWindow.postMessage({ type: 'SPV_PING_HEIGHT' }, targetOrigin); } catch (_) {}
      }
    } else if (viewKey === 'logs') {
      if (subTab && typeof logsUI.setSubTab === 'function') logsUI.setSubTab(subTab);
      logsUI.ensureLoaded();
    } else if (viewKey === 'master') {
      masterUI.renderMaster();
    } else {
      if (state.spvMutated) {
        state.spvMutated = false;
        loadRows();
      } else {
        dashboardUI.renderDashboard();
      }
    }
  }

  /* ========================================================================
     Excel Export (Existing Functionality Preserved)
     ======================================================================== */

  function createDemoExport(mode, period, keepSpk) {
    const parts = String(period || 'DESEMBER 2026').split(' ');
    const filter = { month: parts[0] || 'DESEMBER', year: parts[1] || '2026', area: 'ALL' };
    const demoData = getDemoBranchData(state.branch);
    const data = calculateDashboard(demoData.rows, state.salesList, filter);
    const sheets = [
      {
        name: mode === 'monitoring' ? 'Monitoring' : 'OSR',
        rows: [
          ['Indikator', 'Realisasi', 'Target'],
          ['Periode', period, 'D660 DEMO'],
          ['SPK Resmi (VALID+DO)', data.totals.spk, data.totals.targetSpk ?? 'Belum ditetapkan'],
          ['Realisasi DO', data.totals.do, data.totals.targetDo ?? 'Belum ditetapkan'],
          ['Outstanding SPK', data.totals.os, 'PENDING + VALID'],
          ['MSCP ACC (%)', data.pricing.mscp === null ? '' : Math.round(data.pricing.mscp * 10) / 10, data.pricing.targetPct]
        ]
      }
    ];
    if (keepSpk) {
      sheets.push({
        name: 'SPK ALL',
        rows: [
          ['ID', 'Customer', 'Sales', 'Tipe', 'Leasing', 'Status', 'Bulan', 'Tahun'],
          ...demoData.rows.map(r => [r.idSpk, r.namaCustomer, r.sales, r.tipe, r.leasing, r.status, r.bulan, r.tahun])
        ]
      });
    }
    const filename = (mode === 'monitoring' ? 'Monitoring_' : 'OSR_') + 'D660_' + period.replace(/[^A-Z0-9]+/gi, '_') + '_DEMO.xlsx';
    return { ok: true, filename, base64: base64Encode(buildXlsx(sheets)) };
  }

  async function downloadExcel(mode, filter, keepSpk, btn) {
    if (!['monitoring', 'osr'].includes(mode) || state.exporting.has(mode)) return;
    if (!state.masterReady) {
      toast('error', 'Data belum tersedia', 'Muat master sebelum mengekspor.');
      return;
    }
    state.exporting.add(mode);
    const idle = mode === 'monitoring' ? 'Download Monitoring' : 'Download OSR';
    setButtonLoading(btn, true, idle, 'Menyiapkan Excel…', 'download');

    const monthName = filter.month;
    const monthNum = MONTHS.indexOf(monthName) + 1;
    const yearNum = Number(filter.year);
    const periodLabel = monthName + ' ' + yearNum;

    try {
      const response = DEMO_MODE
        ? createDemoExport(mode, periodLabel, Boolean(keepSpk))
        : await gasRequest('exportExcel', {
          branch: state.branch,
          query: { mode, tahun: yearNum, bulan: monthNum, keepSpk: Boolean(keepSpk) },
          timeoutMs: 90000
        });
      if (!response.filename || !response.base64) {
        throw new Error('Respons exportExcel tidak memuat filename dan base64.');
      }
      const filename = triggerExcelDownload(response.filename, response.base64);
      toast('success', 'File Excel siap diunduh', filename);
    } catch (error) {
      toast('error', 'Gagal menyiapkan Excel', error.message);
    } finally {
      state.exporting.delete(mode);
      setButtonLoading(btn, false, idle, 'Menyiapkan Excel…', 'download');
      dashboardUI.updateExportButtons();
    }
  }

  /* ========================================================================
     Sidebar Collapse, Theme Mode & Event Bindings
     ======================================================================== */

  function restoreUiPreferences() {
    try {
      if (localStorage.getItem(STORAGE_KEYS.sidebarCollapsed) === '1') {
        $('appShell').classList.add('is-collapsed');
      }
      if (localStorage.getItem(STORAGE_KEYS.themeMode) === 'dark') {
        document.body.classList.add('dark-mode');
      }
    } catch (_) {
      // Abaikan
    }
  }

  function bindEvents() {
    document.querySelectorAll('.nav-item[data-view]').forEach(btn => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });
    document.querySelectorAll('[data-goto-view]').forEach(btn => {
      btn.addEventListener('click', () => switchView(btn.dataset.gotoView));
    });

    $('sidebarCollapseBtn').addEventListener('click', () => {
      const collapsed = $('appShell').classList.toggle('is-collapsed');
      try { localStorage.setItem(STORAGE_KEYS.sidebarCollapsed, collapsed ? '1' : '0'); } catch (_) {}
    });

    $('mobileMenuBtn').addEventListener('click', () => {
      $('appShell').classList.add('is-mobile-open');
      $('sidebarBackdrop').hidden = false;
    });
    $('sidebarBackdrop').addEventListener('click', closeMobileSidebar);

    $('themeToggleBtn').addEventListener('click', () => {
      const dark = document.body.classList.toggle('dark-mode');
      try { localStorage.setItem(STORAGE_KEYS.themeMode, dark ? 'dark' : 'light'); } catch (_) {}
      if (state.lastData) dashboardUI.renderDashboard();
    });

    $('topbarExportBtn').addEventListener('click', () => switchView('export'));

    // Multi-branch switcher (tersembunyi selama enableMultiBranch === false; siap diaktifkan saat DB D664 siap)
    const branchSwitcher = $('adminBranchSwitcher');
    if (branchSwitcher) {
      branchSwitcher.hidden = !BUSINESS_RULES.enableMultiBranch;
      branchSwitcher.querySelectorAll('.branch-btn[data-branch]').forEach(btn => {
        btn.addEventListener('click', async () => {
          if (!BUSINESS_RULES.enableMultiBranch) return;
          const next = setActiveBranch(btn.dataset.branch);
          if (next === state.branch || state.saving) return;
          state.branch = next;
          branchSwitcher.querySelectorAll('.branch-btn[data-branch]').forEach(b => {
            b.setAttribute('aria-pressed', String(b.dataset.branch === state.branch));
          });
          if (logsUI && typeof logsUI.resetForBranch === 'function') logsUI.resetForBranch();
          await refreshAll(false);
        });
      });
    }

    $('filterMonth').addEventListener('change', loadRows);
    $('filterYear').addEventListener('change', loadRows);
    $('filterArea').addEventListener('change', loadRows);

    $('advancedFilterToggle').addEventListener('click', () => {
      const panel = $('advancedFilterPanel');
      const open = panel.hidden;
      panel.hidden = !open;
      $('advancedFilterToggle').setAttribute('aria-expanded', String(open));
    });

    ['filterTeam', 'filterStatusAdv', 'filterTypeAdv', 'filterLeasingAdv'].forEach(id => {
      $(id).addEventListener('change', () => {
        updateAdvancedFilterBadge();
        dashboardUI.renderDashboard();
      });
    });

    $('resetAdvancedFilter').addEventListener('click', () => {
      ['filterTeam', 'filterStatusAdv', 'filterTypeAdv', 'filterLeasingAdv'].forEach(id => {
        if ($(id)) $(id).value = 'ALL';
      });
      updateAdvancedFilterBadge();
      dashboardUI.renderDashboard();
    });

    $('refreshButton').addEventListener('click', () => refreshAll());
    $('retryConnection').addEventListener('click', () => refreshAll());

    $('insightActionBtn').addEventListener('click', () => {
      if (!state.lastData) return;
      const priorityRows = state.lastData.radar.items
        .filter(i => i.readyToDo || i.isAged || i.leasing)
        .map(i => i.row);
      dashboardUI.openTransactionList('Prioritas Tindak Lanjut Hari Ini', priorityRows, null, $('insightActionBtn'));
    });

    $('inspectUnverifiedYear').addEventListener('click', () => {
      if (state.lastData) {
        dashboardUI.openTransactionList('SPK Tahun Tidak Terverifikasi', state.lastData.unverifiedYearRows, null, $('inspectUnverifiedYear'));
      }
    });

    $('unverifiedSourceBtn').addEventListener('click', () => {
      if (state.lastData) {
        dashboardUI.openTransactionList('Sumber Prospek Perlu Verifikasi', state.lastData.unverifiedSourceRows, null, $('unverifiedSourceBtn'));
      }
    });

    $('kpiSpkButton').addEventListener('click', e => {
      if (state.lastData) dashboardUI.openTransactionList('SPK Resmi (VALID + DO)', state.lastData.spkRows, null, e.currentTarget);
    });
    $('kpiDoButton').addEventListener('click', e => {
      if (state.lastData) dashboardUI.openTransactionList('Realisasi DO', state.lastData.doRows, null, e.currentTarget);
    });
    $('kpiOsButton').addEventListener('click', e => {
      if (state.lastData) dashboardUI.openTransactionList('Outstanding SPK Aktif', state.lastData.radar.items.map(i => i.row), null, e.currentTarget);
    });
    $('kpiMscpButton').addEventListener('click', e => {
      if (state.lastData) {
        const p = state.lastData.pricing;
        dashboardUI.openTransactionList(
          'DO Kredit ACC & Non-ACC',
          state.lastData.pricingRows.filter(r => ['acc', 'nonacc'].includes(classifyLeasing(r))),
          fmt(p.acc) + ' ACC · ' + fmt(p.nonacc) + ' non-ACC · MSCP ' + pct(p.mscp),
          e.currentTarget
        );
      }
    });

    [['radarAll', 'all'], ['radarReady', 'ready_do'], ['radarLeasingFilter', 'leasing'], ['radarStockFilter', 'stock']].forEach(([id, key]) => {
      $(id).addEventListener('click', () => dashboardUI.setRadarFilter(key));
    });
    $('radarToggle').addEventListener('click', () => {
      if (state.lastData) {
        state.radarExpanded = !state.radarExpanded;
        dashboardUI.renderRadar(state.lastData);
      }
    });

    $('spkOsSearch').addEventListener('input', () => {
      state.spkPage = 1;
      if (state.lastData) dashboardUI.renderSpkOsTable(state.lastData);
    });
    ['spkFilterStatus', 'spkFilterOrigin', 'spkFilterIssue', 'spkFilterAging'].forEach(id => {
      if ($(id)) {
        $(id).addEventListener('change', () => {
          state.spkPage = 1;
          if (state.lastData) dashboardUI.renderSpkOsTable(state.lastData);
        });
      }
    });
    if ($('spkPrevPage')) {
      $('spkPrevPage').addEventListener('click', () => {
        if (state.spkPage > 1) {
          state.spkPage--;
          if (state.lastData) dashboardUI.renderSpkOsTable(state.lastData);
        }
      });
    }
    if ($('spkNextPage')) {
      $('spkNextPage').addEventListener('click', () => {
        state.spkPage++;
        if (state.lastData) dashboardUI.renderSpkOsTable(state.lastData);
      });
    }

    // Master Data 2 Subtabs (Master Sales & Master Dropdown)
    if ($('masterSubSales') && $('masterSubDropdown')) {
      const switchMasterSub = tab => {
        const isSales = tab === 'sales';
        $('masterSubSales').setAttribute('aria-pressed', String(isSales));
        $('masterSubDropdown').setAttribute('aria-pressed', String(!isSales));
        $('masterSalesSection').hidden = !isSales;
        $('masterDropdownSection').hidden = isSales;
      };
      $('masterSubSales').addEventListener('click', () => switchMasterSub('sales'));
      $('masterSubDropdown').addEventListener('click', () => switchMasterSub('dropdown'));
    }

    $('peopleTableHead').querySelectorAll('[data-sort]').forEach(th => {
      th.querySelector('button').addEventListener('click', () => {
        const key = th.dataset.sort;
        state.sort = {
          key,
          direction: state.sort.key === key ? -state.sort.direction : (['spk', 'do', 'targetDo', 'ach'].includes(key) ? -1 : 1)
        };
        if (state.lastData) dashboardUI.renderPeople(state.lastData);
      });
    });

    $('closeDrawer').addEventListener('click', dashboardUI.closeDetailDrawer);
    $('dismissDrawer').addEventListener('click', dashboardUI.closeDetailDrawer);
    $('detailDrawer').addEventListener('cancel', e => { e.preventDefault(); dashboardUI.closeDetailDrawer(); });
    $('detailDrawer').addEventListener('close', dashboardUI.finishDrawerClose);
    $('drawerBack').addEventListener('click', () => {
      if (state.drawerHistory.length > 1) {
        state.drawerHistory.pop();
        dashboardUI.renderDrawer();
      }
    });

    $('downloadMonitoring').addEventListener('click', e => {
      downloadExcel('monitoring', dashboardUI.currentFilter(), $('keepSpk').checked, e.currentTarget);
    });
    $('downloadOsr').addEventListener('click', e => {
      downloadExcel('osr', dashboardUI.currentFilter(), $('keepSpk').checked, e.currentTarget);
    });

    $('searchSales').addEventListener('input', masterUI.renderSalesEditor);
    $('addSalesBtn').addEventListener('click', masterUI.openSalesModal);
    $('closeSalesModal').addEventListener('click', masterUI.closeSalesModal);
    $('cancelSalesModal').addEventListener('click', masterUI.closeSalesModal);
    $('salesModal').addEventListener('cancel', e => { e.preventDefault(); masterUI.closeSalesModal(); });
    $('salesModal').addEventListener('close', () => { document.body.style.overflow = ''; $('addSalesBtn').focus(); });
    $('salesForm').addEventListener('submit', masterUI.handleNewSales);
    $('saveMasterBtn').addEventListener('click', masterUI.handleSaveMaster);
    if ($('masterStickySaveBtn')) {
      $('masterStickySaveBtn').addEventListener('click', masterUI.handleSaveMaster);
    }

    global.addEventListener('message', event => {
      if (!event || !event.data || typeof event.data !== 'object') return;
      const frame = $('spvFormFrame');
      if (!frame || !frame.contentWindow || event.source !== frame.contentWindow) return;
      const expectedOrigin = global.location ? global.location.origin : '';
      const originValid = expectedOrigin === 'null'
        ? (event.origin === 'null' || event.origin === '')
        : event.origin === expectedOrigin;
      if (!originValid) return;

      const msgType = String(event.data.type || '');
      if (msgType === 'SPK_MUTATED') {
        state.spvMutated = true;
      } else if (msgType === 'SPV_HEIGHT') {
        const h = Number(event.data.height);
        if (Number.isFinite(h) && h >= 420 && h <= 4200) {
          frame.style.height = Math.ceil(h + 24) + 'px';
        }
      }
    });

    global.addEventListener('beforeunload', e => {
      const logDirty = logsUI && typeof logsUI.isDirty === 'function' && logsUI.isDirty();
      if (state.dirty || state.saving || logDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  }

  let authCtrl = null;

  function handleLogout() {
    state.user = null;
    state.dirty = false;
    state.masterReady = false;
    state.rowsReady = false;
    state.rows = [];
    state.lastData = null;
    $('appShell').hidden = true;
    // Selalu arahkan ke halaman login utama index.html (desain animasi sesuai referensi)
    global.location.href = 'index.html';
  }

  function handleAuthenticated(user) {
    state.user = user;
    $('appShell').hidden = false;
    $('sidebarUserName').textContent = user.nama || 'Kepala Cabang';
    $('sidebarUserRole').textContent = user.role + ' · D660';
    refreshIcons();
    refreshAll(false);
  }

  function init() {
    restoreUiPreferences();
    const defaults = periodDefaults();
    const periodOptions = ['ALL', 'SEM1', 'SEM2', 'Q1', 'Q2', 'Q3', 'Q4', ...MONTHS];
    const yearOptions = ['ALL', ...YEARS];
    fillSelect($('filterMonth'), periodOptions, defaults.month);
    fillSelect($('filterYear'), yearOptions, defaults.year);
    syncAdvancedFilterOptions(null);
    bindEvents();
    logsUI.init();
    masterUI.renderMaster();
    refreshIcons();

    $('signOutBtn').addEventListener('click', () => {
      clearSession();
      handleLogout();
    });

    authCtrl = mountLoginGate({
      gateEl: $('authGate'),
      mainEl: $('appShell'),
      headerControlsEl: null,
      userChipEl: null,
      requiredRole: 'ADMIN',
      onAuthenticated: handleAuthenticated,
      onLogout: handleLogout
    });
  }

  init();
})(window);
