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
    AREAS,
    DEMO_MODE,
    STORAGE_KEYS,
    DEMO_DROPDOWNS,
    DEMO_SALES,
    DEMO_ROWS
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
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.adminDemoMaster);
      if (raw) saved = readMasterResponse(JSON.parse(raw));
    } catch (_) {
      state.demoStorageFailed = true;
    }
    if (saved) return { ok: true, master: saved.master, salesList: saved.salesList };
    return {
      ok: true,
      master: {
        ...clone(DEMO_DROPDOWNS),
        sales: DEMO_SALES.map(s => s.nama),
        bulan: MONTHS.slice(),
        status: ['PENDING', 'VALID', 'DO', 'CANCEL']
      },
      salesList: clone(DEMO_SALES)
    };
  }

  async function getMasterData() {
    if (DEMO_MODE) return state.demoMasterCache ? clone(state.demoMasterCache) : demoMasterResponse();
    return gasRequest('getMaster');
  }

  async function getSpkData(month) {
    if (DEMO_MODE) return clone(DEMO_ROWS.filter(row => rowMonth(row) === month));
    const data = await gasRequest('getSpk', { query: { bulan: month } });
    if (!Array.isArray(data.rows)) throw new Error('rows pada respons getSpk bukan daftar.');
    return data.rows.filter(row => row && typeof row === 'object' && !Array.isArray(row));
  }

  async function saveMasterData(salesList, dropdowns) {
    const payload = { action: 'saveMaster', salesList: clone(salesList), dropdowns: clone(dropdowns) };
    if (!DEMO_MODE) return gasRequest('saveMaster', { post: payload });

    const demoResponse = {
      ok: true,
      salesList: clone(salesList),
      master: { ...clone(state.master || {}), ...clone(dropdowns), sales: salesList.map(item => item.nama), bulan: MONTHS.slice() }
    };
    state.demoMasterCache = clone(demoResponse);
    try {
      localStorage.setItem(STORAGE_KEYS.adminDemoMaster, JSON.stringify(demoResponse));
      state.demoStorageFailed = false;
    } catch (_) {
      state.demoStorageFailed = true;
    }
    return { ok: true };
  }

  const dashboardUI = App.AdminDashboard.create(state);
  const masterUI = App.AdminMaster.create(state, {
    fillSelect,
    showEmpty: dashboardUI.showEmpty,
    toast,
    setConnection,
    saveMasterData,
    renderDashboard: dashboardUI.renderDashboard
  });

  function applyMasterData(response, preserveDraft = false) {
    const data = readMasterResponse(response);
    state.master = data.master;
    state.salesList = data.salesList;
    state.dropdowns = data.dropdowns;
    state.masterReady = true;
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
    if (!state.masterReady) setConnection('loading', 'Memuat data master.', 'Mohon tunggu sebentar.');
    masterUI.updateMasterControls();
    dashboardUI.renderDashboard();

    try {
      const response = await getMasterData();
      applyMasterData(response, true);
      if (DEMO_MODE) {
        setConnection(
          'demo',
          'Mode demo.',
          state.demoStorageFailed
            ? 'Data merupakan contoh. Penyimpanan browser tidak tersedia; perubahan master bertahan selama halaman terbuka.'
            : '12 transaksi contoh Januari 2027. Perubahan master tersimpan di browser ini; database Google Sheets tidak diubah.'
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
    const ticket = ++state.requestId;
    state.rowsLoading = true;
    state.rowsReady = false;
    state.rowsError = '';
    state.radarExpanded = false;
    state.radarFilter = 'all';
    state.rows = [];
    $('refreshButton').disabled = true;
    if (!state.refreshing) setButtonLoading($('refreshButton'), true, 'Refresh', 'Memuat…', 'refresh-cw');
    dashboardUI.renderDashboard();

    try {
      const rows = await getSpkData(month);
      if (ticket !== state.requestId) return false;
      state.rows = rows;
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
    if (!['dashboard', 'master'].includes(tab)) return;
    state.tab = tab;
    const isDashboard = tab === 'dashboard';
    $('tabDashboard').setAttribute('aria-selected', String(isDashboard));
    $('tabMaster').setAttribute('aria-selected', String(!isDashboard));
    $('tabDashboard').tabIndex = isDashboard ? 0 : -1;
    $('tabMaster').tabIndex = isDashboard ? -1 : 0;
    $('panelDashboard').hidden = !isDashboard;
    $('panelMaster').hidden = isDashboard;
    if ($('connectionBanner').dataset.kind === 'demo') {
      $('connectionBanner').hidden = isDashboard && !state.demoStorageFailed;
    }
    if (moveFocus) $(isDashboard ? 'tabDashboard' : 'tabMaster').focus();
    if (isDashboard) dashboardUI.renderDashboard();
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
    const filter = mode === 'monitoring'
      ? { month: period.split(' ')[0], year: period.split(' ')[1], area: 'ALL' }
      : { month: 'JANUARI', year: '2027', area: 'ALL' };
    const data = calculateDashboard(DEMO_ROWS, state.salesList, filter);

    let sheets;
    let filename;
    if (mode === 'monitoring') {
      sheets = [
        {
          name: 'Monitoring',
          rows: [
            ['Indikator', 'Realisasi', 'Target / Catatan'],
            ['Periode', period, 'DEMO seluruh area'],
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
      if (keepSpk) sheets.push({ name: 'SPK ALL', rows: exportTransactionRows(DEMO_ROWS) });
      filename = 'Monitoring_D660_' + period.replace(/[^A-Z0-9]+/gi, '_') + '_DEMO.xlsx';
    } else {
      sheets = [
        { name: 'OSR', rows: exportPeopleRows(data) },
        { name: 'SPK Referensi', rows: exportTransactionRows(DEMO_ROWS) }
      ];
      filename = 'OSR_D660_DEMO.xlsx';
    }
    return { ok: true, filename, base64: base64Encode(buildXlsx(sheets)) };
  }

  async function downloadExcel(mode, bulan, keepSpk, btn) {
    if (!['monitoring', 'osr'].includes(mode) || state.exporting.has(mode)) return;
    if (!state.masterReady) {
      toast('error', 'Data belum tersedia', 'Muat master sebelum mengekspor.');
      return;
    }
    state.exporting.add(mode);
    const idle = mode === 'monitoring' ? 'Download Monitoring' : 'Download OSR';
    setButtonLoading(btn, true, idle, 'Menyiapkan Excel...', 'download');

    try {
      await new Promise(resolve => global.setTimeout(resolve, DEMO_MODE ? 140 : 0));
      const response = DEMO_MODE
        ? createDemoExport(mode, bulan, Boolean(keepSpk))
        : await gasRequest('exportExcel', { query: { mode, bulan, keepSpk: Boolean(keepSpk) }, timeoutMs: 90000 });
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
    $('tabDashboard').addEventListener('click', () => switchTab('dashboard'));
    $('tabMaster').addEventListener('click', () => switchTab('master'));
    [$('tabDashboard'), $('tabMaster')].forEach(tab => {
      tab.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === 'Home' ? 'dashboard' : event.key === 'End' ? 'master' : state.tab === 'dashboard' ? 'master' : 'dashboard';
        switchTab(next, true);
      });
    });

    $('filterMonth').addEventListener('change', loadRows);
    $('filterYear').addEventListener('change', () => {
      state.radarExpanded = false;
      state.radarFilter = 'all';
      dashboardUI.renderDashboard();
    });
    $('filterArea').addEventListener('change', () => {
      state.radarExpanded = false;
      state.radarFilter = 'all';
      dashboardUI.renderDashboard();
    });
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
      if (state.lastData) dashboardUI.openTransactionList('Total SPK', state.lastData.rows, null, event.currentTarget);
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
        dashboardUI.openTransactionList(
          'Transaksi kredit ACC & non-ACC',
          state.lastData.rows.filter(row => ['acc', 'nonacc'].includes(classifyLeasing(row))),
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
      const filter = dashboardUI.currentFilter();
      downloadExcel('monitoring', filter.month + ' ' + filter.year, $('keepSpk').checked, event.currentTarget);
    });
    $('downloadOsr').addEventListener('click', event => downloadExcel('osr', '', false, event.currentTarget));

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

  function init() {
    const defaults = periodDefaults();
    fillSelect($('filterMonth'), MONTHS, defaults.month);
    fillSelect($('filterYear'), YEARS, defaults.year);
    fillSelect($('filterArea'), AREAS, 'ALL');
    bindEvents();
    masterUI.renderMaster();
    refreshIcons();
    global.addEventListener('load', () => {
      refreshIcons();
      if (state.lastData && state.tab === 'dashboard') dashboardUI.renderProduct(state.lastData);
    }, { once: true });
    refreshAll(false);
  }

  init();
})(window);
