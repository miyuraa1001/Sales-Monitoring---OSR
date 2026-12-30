/**
 * Executive Monitoring (Admin) — Application Entry Point
 * Manages state, GAS/Demo API calls, Excel exports, tab navigation, and event bindings.
 */
(function (global) {
  'use strict';

  const App = (global.App = global.App || {});
  const {
    MONTHS,
    YEARS,
    DEMO_MODE,
    STORAGE_KEYS,
    getActiveBranch,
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
  const { mountLoginGate } = App.Auth;
  const {
    readMasterResponse,
    periodDefaults,
    prettyMonth,
    rowYear,
    rowMonth,
    salesOf,
    customerOf,
    statusOf,
    typeOf,
    sourceOf,
    leasingOf,
    classifyLeasing,
    calculateDashboard
  } = App.AdminAnalytics;

  const state = {
    user: null,
    branch: getActiveBranch(),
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
    requestId: 0,
    selectedMonth: '',
    masterError: '',
    refreshing: false,
    exporting: new Set(),
    sort: { key: 'nama', direction: 1 },
    chart: null,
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
    select.replaceChildren();
    if (placeholder) select.append(new Option(placeholder, ''));
    options.forEach(option => {
      const label =
        select.id === 'filterMonth'
          ? prettyMonth(option)
          : select.id === 'filterArea' && option === 'ALL'
            ? 'Semua Area'
            : option;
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
    banner.hidden = kind === 'demo' && state.tab === 'dashboard' && !state.demoStorageFailed;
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

  async function getDashboardOrSpkData(month, year, area) {
    if (DEMO_MODE) {
      const demoData = getDemoBranchData(state.branch);
      return {
        rows: clone(demoData.rows.filter(row => rowMonth(row) === month)),
        salesTargets: null,
        config: null
      };
    }
    const monthNum = MONTHS.indexOf(month) + 1;
    try {
      const dash = await gasRequest('getDashboard', {
        branch: state.branch,
        query: { tahun: year, bulan: monthNum, area: area || 'ALL' },
        timeoutMs: 28000
      });
      if (Array.isArray(dash.rows)) {
        return {
          rows: dash.rows.filter(row => row && typeof row === 'object' && !Array.isArray(row)),
          salesTargets: Array.isArray(dash.salesTargets) ? dash.salesTargets : null,
          config: dash.config || null
        };
      }
    } catch (_) {
      // Fallback ke getSpk apabila Code.gs versi lama masih terdeploy
    }
    const data = await gasRequest('getSpk', { branch: state.branch, query: { bulan: month, tahun: year } });
    if (!Array.isArray(data.rows)) throw new Error('rows pada respons getSpk bukan daftar.');
    return {
      rows: data.rows.filter(row => row && typeof row === 'object' && !Array.isArray(row)),
      salesTargets: null,
      config: null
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

  const dashboardUI = App.AdminDashboard.create(state);
  const logsUI = App.AdminLogs.create(state, {
    toast,
    refreshDashboard: notify => loadRows(notify)
  });
  const masterUI = App.AdminMaster.create(state, {
    fillSelect,
    showEmpty: dashboardUI.showEmpty,
    toast,
    setConnection,
    saveMasterData,
    renderDashboard: dashboardUI.renderDashboard
  });

  function syncBranchHeader() {
    const info = getBranchInfo(state.branch);
    const sub = $('branchSubtitle');
    if (sub) sub.textContent = info.name;
    document.title = 'Executive Monitoring — ' + info.name;
    document.querySelectorAll('.branch-btn[data-branch]').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.branch === state.branch));
    });
  }

  function syncAreaFilterOptions(cabangOptions) {
    const info = getBranchInfo(state.branch);
    const list = Array.isArray(cabangOptions) && cabangOptions.length
      ? ['ALL', ...cabangOptions]
      : info.areas.slice();
    const prev = $('filterArea').value;
    fillSelect($('filterArea'), list, list.includes(prev) ? prev : 'ALL');
  }

  function applyMasterData(response, preserveDraft = false) {
    const data = readMasterResponse(response);
    state.master = data.master;
    state.salesList = data.salesList;
    state.dropdowns = data.dropdowns;
    state.masterReady = true;
    syncAreaFilterOptions(data.dropdowns.cabang);
    if (!preserveDraft || !state.dirty) {
      state.draftSales = clone(data.salesList);
      state.draftDropdowns = clone(data.dropdowns);
      state.dirty = false;
    }
    masterUI.renderMaster();
  }

  async function switchBranch(nextCode) {
    const target = setActiveBranch(nextCode);
    if (target === state.branch) return;
    if (state.saving) return;
    if (state.dirty) {
      const ok = global.confirm('Ada perubahan Master Data yang belum disimpan. Pindah cabang dan buang draft saat ini?');
      if (!ok) return;
    }

    state.branch = target;
    state.dirty = false;
    state.master = null;
    state.salesList = [];
    state.dropdowns = null;
    state.draftSales = [];
    state.draftDropdowns = null;
    state.masterReady = false;
    state.rowsReady = false;
    state.rows = [];
    state.dashboardSalesTargets = null;
    state.dashboardConfig = null;
    state.demoMasterCache = null;
    state.radarExpanded = false;
    state.radarFilter = 'all';

    syncBranchHeader();
    syncAreaFilterOptions(null);
    if (logsUI && typeof logsUI.resetForBranch === 'function') {
      logsUI.resetForBranch();
    }

    const info = getBranchInfo(state.branch);
    toast('info', 'Beralih ke ' + info.shortLabel, 'Memuat data ' + info.name + '…');
    await refreshAll(false);
    if (state.tab === 'logs') logsUI.loadLogs(false);
  }

  async function loadMaster() {
    if (state.masterLoading || state.saving) return false;
    state.masterLoading = true;
    state.masterError = '';
    if (!state.masterReady) setConnection('loading', 'Memuat data master.', 'Mohon tunggu sebentar.');
    masterUI.updateMasterControls();
    dashboardUI.renderDashboard();

    try {
      const response = await getMasterData();
      applyMasterData(response, true);
      if (DEMO_MODE) {
        const info = getBranchInfo(state.branch);
        const demoData = getDemoBranchData(state.branch);
        setConnection(
          'demo',
          'Mode demo (' + info.shortLabel + ').',
          state.demoStorageFailed
            ? 'Data merupakan contoh. Penyimpanan browser tidak tersedia; perubahan master bertahan selama halaman terbuka.'
            : demoData.rows.length + ' transaksi contoh Januari 2026 (' + info.name + '). Perubahan master & log tersimpan di browser ini.'
        );
      } else {
        $('connectionBanner').hidden = true;
      }
      return true;
    } catch (error) {
      state.masterError = error.message;
      setConnection(
        'error',
        'Gagal memuat master.',
        error.message + (state.masterReady ? ' Dashboard menggunakan master terakhir yang berhasil dimuat.' : ''),
        true
      );
      if (!state.masterReady) {
        state.masterReady = false;
        masterUI.renderMaster();
      }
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
    state.rows = [];
    state.dashboardSalesTargets = null;
    state.dashboardConfig = null;
    $('refreshButton').disabled = true;
    if (!state.refreshing) setButtonLoading($('refreshButton'), true, 'Refresh', 'Memuat…', 'refresh-cw');
    dashboardUI.renderDashboard();

    try {
      const payload = await getDashboardOrSpkData(month, year, area);
      if (ticket !== state.requestId) return false;
      state.rows = payload.rows;
      state.dashboardSalesTargets = payload.salesTargets;
      state.dashboardConfig = payload.config;
      state.selectedMonth = month;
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
        if (!state.refreshing) setButtonLoading($('refreshButton'), false, 'Refresh', 'Memuat…', 'refresh-cw');
        dashboardUI.renderDashboard();
      }
    }
  }

  async function refreshAll(notify = true) {
    if (state.refreshing || state.saving) return;
    state.refreshing = true;
    setButtonLoading($('refreshButton'), true, 'Refresh', 'Memuat…', 'refresh-cw');
    try {
      const masterOk = state.dirty && state.masterReady ? true : await loadMaster();
      const rowsOk = await loadRows();
      if (notify && masterOk && rowsOk) {
        toast(
          'success',
          'Monitoring diperbarui',
          state.dirty ? 'Data transaksi dimuat ulang; draft master tetap dipertahankan.' : 'Master data dan transaksi telah dimuat ulang.'
        );
      }
    } finally {
      state.refreshing = false;
      setButtonLoading($('refreshButton'), false, 'Refresh', 'Memuat…', 'refresh-cw');
      $('refreshButton').disabled = state.rowsLoading || state.saving;
    }
  }

  function switchTab(tab, moveFocus = false) {
    const tabs = ['dashboard', 'logs', 'master'];
    if (!tabs.includes(tab)) return;
    state.tab = tab;
    const map = {
      dashboard: { btn: 'tabDashboard', panel: 'panelDashboard' },
      logs: { btn: 'tabLogs', panel: 'panelLogs' },
      master: { btn: 'tabMaster', panel: 'panelMaster' }
    };
    tabs.forEach(key => {
      const active = key === tab;
      $(map[key].btn).setAttribute('aria-selected', String(active));
      $(map[key].btn).tabIndex = active ? 0 : -1;
      $(map[key].panel).hidden = !active;
    });
    if ($('connectionBanner').dataset.kind === 'demo') {
      $('connectionBanner').hidden = tab === 'dashboard' && !state.demoStorageFailed;
    }
    if (moveFocus) $(map[tab].btn).focus();
    if (tab === 'dashboard') dashboardUI.renderDashboard();
    else if (tab === 'logs') logsUI.ensureLoaded();
    else masterUI.renderMaster();
  }

  /* ========================================================================
     Excel Export (Monitoring & OSR)
     ======================================================================== */

  function exportTransactionRows(rows) {
    return [
      ['ID SPK', 'Tanggal', 'Bulan', 'Tahun', 'Customer', 'Sales', 'Team/SF', 'Area/SSP', 'Tipe', 'Varian', 'Leasing', 'Status', 'Proses', 'Status Unit', 'Sumber Prospek', 'Info Terakhir'],
      ...rows.map(row => [
        readValue(row, 'idSpk'),
        readValue(row, 'tgl'),
        readValue(row, 'bulan'),
        rowYear(row),
        customerOf(row),
        salesOf(row),
        readValue(row, 'sf'),
        readValue(row, 'area', 'ssp'),
        typeOf(row),
        readValue(row, 'varian'),
        leasingOf(row),
        statusOf(row),
        readValue(row, 'proses'),
        readValue(row, 'statusUnit'),
        sourceOf(row),
        readValue(row, 'infoTerakhir')
      ])
    ];
  }

  function exportPeopleRows(data) {
    return [
      ['Sales', 'Team', 'Area', 'Target SPK', 'SPK', 'Target DO', 'DO', 'Ach (%)', 'Konversi (%)'],
      ...data.people.map(item => [
        item.nama,
        item.team,
        item.area,
        item.targetSpk,
        item.spk,
        item.targetDo,
        item.do,
        item.ach === null ? '' : Math.round(item.ach * 10) / 10,
        ratio(item.do, item.spk) === null ? '' : Math.round(ratio(item.do, item.spk) * 10) / 10
      ]),
      [
        'TOTAL', '', '',
        data.totals.targetSpk,
        data.totals.spk,
        data.totals.targetDo,
        data.totals.do,
        data.totals.doAch === null ? '' : Math.round(data.totals.doAch * 10) / 10,
        data.totals.conversion === null ? '' : Math.round(data.totals.conversion * 10) / 10
      ]
    ];
  }

  function createDemoExport(mode, period, keepSpk) {
    const parts = String(period || 'JANUARI 2026').split(' ');
    const filter = { month: parts[0] || 'JANUARI', year: parts[1] || '2026', area: 'ALL' };
    const demoData = getDemoBranchData(state.branch);
    const data = calculateDashboard(demoData.rows, state.salesList, filter);

    let sheets;
    let filename;
    if (mode === 'monitoring') {
      sheets = [
        {
          name: 'Monitoring',
          rows: [
            ['Indikator', 'Realisasi', 'Target / Catatan'],
            ['Periode', period, 'DEMO ' + state.branch + ' seluruh area'],
            ['Total SPK', data.totals.spk, data.totals.targetSpk],
            ['Total DO', data.totals.do, data.totals.targetDo],
            ['Konversi DO/SPK (%)', data.totals.conversion === null ? '' : Math.round(data.totals.conversion * 10) / 10, ''],
            ['SPK O/S', data.totals.os, 'PENDING + VALID'],
            ['MSCP ACC (%)', data.pricing.mscp === null ? '' : Math.round(data.pricing.mscp * 10) / 10, 60],
            ['ACC', data.pricing.acc, ''],
            ['Kredit non-ACC', data.pricing.nonacc, ''],
            ['Cash', data.pricing.cash, '']
          ]
        },
        { name: 'Performa Sales', rows: exportPeopleRows(data) },
        { name: 'SPK Bulan', rows: exportTransactionRows(data.rows) }
      ];
      if (keepSpk) sheets.push({ name: 'SPK ALL', rows: exportTransactionRows(demoData.rows) });
      filename = 'Monitoring_' + state.branch + '_' + period.replace(/[^A-Z0-9]+/gi, '_') + '_DEMO.xlsx';
    } else {
      sheets = [
        { name: 'OSR', rows: exportPeopleRows(data) },
        { name: 'SPK Referensi', rows: exportTransactionRows(demoData.rows) }
      ];
      filename = 'OSR_' + state.branch + '_DEMO.xlsx';
    }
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
    setButtonLoading(btn, true, idle, 'Menyiapkan Excel...', 'download');

    const monthName = filter.month;
    const monthNum = MONTHS.indexOf(monthName) + 1;
    const yearNum = Number(filter.year);
    const periodLabel = monthName + ' ' + yearNum;

    try {
      await new Promise(resolve => global.setTimeout(resolve, DEMO_MODE ? 140 : 0));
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
      const label = mode === 'monitoring' ? 'Download Monitoring' : 'Download OSR';
      setButtonLoading(btn, false, label, 'Menyiapkan Excel...', 'download');
      dashboardUI.updateExportButtons();
    }
  }

  /* ========================================================================
     Event Bindings & Boot
     ======================================================================== */

  function bindEvents() {
    document.querySelectorAll('.branch-btn[data-branch]').forEach(btn => {
      btn.addEventListener('click', () => switchBranch(btn.dataset.branch));
    });

    $('tabDashboard').addEventListener('click', () => switchTab('dashboard'));
    $('tabLogs').addEventListener('click', () => switchTab('logs'));
    $('tabMaster').addEventListener('click', () => switchTab('master'));
    const tabOrder = ['dashboard', 'logs', 'master'];
    [$('tabDashboard'), $('tabLogs'), $('tabMaster')].forEach(tab => {
      tab.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const idx = tabOrder.indexOf(state.tab);
        const next = event.key === 'Home'
          ? 'dashboard'
          : event.key === 'End'
            ? 'master'
            : event.key === 'ArrowRight'
              ? tabOrder[(idx + 1) % tabOrder.length]
              : tabOrder[(idx - 1 + tabOrder.length) % tabOrder.length];
        switchTab(next, true);
      });
    });

    $('filterMonth').addEventListener('change', loadRows);
    $('filterYear').addEventListener('change', loadRows);
    $('filterArea').addEventListener('change', loadRows);
    $('refreshButton').addEventListener('click', () => refreshAll());
    $('retryConnection').addEventListener('click', () => refreshAll());

    $('radarToggle').addEventListener('click', () => {
      if (state.lastData) {
        state.radarExpanded = !state.radarExpanded;
        dashboardUI.renderRadar(state.lastData);
      }
    });
    [['radarAll', 'all'], ['radarLeasingFilter', 'leasing'], ['radarStockFilter', 'stock']].forEach(([id, key]) => {
      $(id).addEventListener('click', () => dashboardUI.setRadarFilter(key));
    });

    $('kpiSpkButton').addEventListener('click', event => {
      if (state.lastData) {
        dashboardUI.openTransactionList('Total SPK (Aktif, non-CANCEL)', state.lastData.spkRows || state.lastData.rows, null, event.currentTarget);
      }
    });
    $('kpiDoButton').addEventListener('click', event => {
      if (state.lastData) {
        dashboardUI.openTransactionList('Total DO', state.lastData.rows.filter(row => statusOf(row) === 'DO'), null, event.currentTarget);
      }
    });
    $('kpiOsButton').addEventListener('click', event => {
      if (state.lastData) {
        dashboardUI.openTransactionList('Outstanding SPK', state.lastData.radar.items.map(item => item.row), null, event.currentTarget);
      }
    });
    $('kpiMscpButton').addEventListener('click', event => {
      if (state.lastData) {
        const p = state.lastData.pricing;
        const baseRows = state.lastData.pricingRows || state.lastData.rows;
        dashboardUI.openTransactionList(
          'Transaksi kredit ACC & non-ACC (' + (p.basis || 'DO') + ')',
          baseRows.filter(row => ['acc', 'nonacc'].includes(classifyLeasing(row))),
          fmt(p.acc) + ' ACC · ' + fmt(p.nonacc) + ' non-ACC · MSCP ' + pct(p.mscp),
          event.currentTarget
        );
      }
    });

    $('closeDrawer').addEventListener('click', dashboardUI.closeDetailDrawer);
    $('dismissDrawer').addEventListener('click', dashboardUI.closeDetailDrawer);
    $('detailDrawer').addEventListener('cancel', event => {
      event.preventDefault();
      dashboardUI.closeDetailDrawer();
    });
    $('detailDrawer').addEventListener('close', dashboardUI.finishDrawerClose);
    $('drawerBack').addEventListener('click', () => {
      if (state.drawerHistory.length > 1) {
        state.drawerHistory.pop();
        dashboardUI.renderDrawer();
        $('closeDrawer').focus();
      }
    });

    $('peopleTableHead').querySelectorAll('[data-sort]').forEach(th => {
      th.querySelector('button').addEventListener('click', () => {
        const key = th.dataset.sort;
        state.sort = {
          key,
          direction: state.sort.key === key ? -state.sort.direction : (['spk', 'do', 'targetDo'].includes(key) ? -1 : 1)
        };
        if (state.lastData) dashboardUI.renderPeople(state.lastData);
      });
    });

    $('downloadMonitoring').addEventListener('click', event => {
      downloadExcel('monitoring', dashboardUI.currentFilter(), $('keepSpk').checked, event.currentTarget);
    });
    $('downloadOsr').addEventListener('click', event => {
      downloadExcel('osr', dashboardUI.currentFilter(), $('keepSpk').checked, event.currentTarget);
    });

    $('searchSales').addEventListener('input', masterUI.renderSalesEditor);
    $('addSalesBtn').addEventListener('click', masterUI.openSalesModal);
    $('closeSalesModal').addEventListener('click', masterUI.closeSalesModal);
    $('cancelSalesModal').addEventListener('click', masterUI.closeSalesModal);
    $('salesModal').addEventListener('cancel', event => {
      event.preventDefault();
      masterUI.closeSalesModal();
    });
    $('salesModal').addEventListener('close', () => {
      document.body.style.overflow = '';
      $('addSalesBtn').focus();
    });
    $('salesForm').addEventListener('submit', masterUI.handleNewSales);
    $('saveMasterBtn').addEventListener('click', masterUI.handleSaveMaster);

    global.addEventListener('beforeunload', event => {
      if (state.dirty || state.saving) {
        event.preventDefault();
        event.returnValue = '';
      }
    });
  }

  function handleLogout() {
    state.user = null;
    state.dirty = false;
    state.masterReady = false;
    state.rowsReady = false;
    state.rows = [];
    state.dashboardSalesTargets = null;
    state.dashboardConfig = null;
    state.lastData = null;
    if (logsUI && typeof logsUI.resetForBranch === 'function') {
      logsUI.resetForBranch();
    }
  }

  function handleAuthenticated(user) {
    state.user = user;
    syncBranchHeader();
    refreshAll(false);
    if (state.tab === 'logs') logsUI.ensureLoaded();
  }

  function init() {
    const defaults = periodDefaults();
    syncBranchHeader();
    fillSelect($('filterMonth'), MONTHS, defaults.month);
    fillSelect($('filterYear'), YEARS, defaults.year);
    syncAreaFilterOptions(null);
    bindEvents();
    logsUI.init();
    masterUI.renderMaster();
    refreshIcons();
    global.addEventListener('load', () => {
      refreshIcons();
      if (state.lastData && state.tab === 'dashboard') dashboardUI.renderProduct(state.lastData);
    }, { once: true });

    mountLoginGate({
      gateEl: $('authGate'),
      mainEl: $('appMain'),
      headerControlsEl: $('headerControls'),
      userChipEl: $('userChip'),
      requiredRole: 'ADMIN',
      onAuthenticated: handleAuthenticated,
      onLogout: handleLogout
    });
  }

  init();
})(window);
