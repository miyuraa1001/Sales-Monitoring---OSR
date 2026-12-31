/**
 * Admin Monthly Logs UI (5 Log_* sheets + Rollover "Inisialisasi Bulan Baru"):
 *   1. Log_Sales_Bulanan  (Target & Komitmen Sales)
 *   2. Log_Unit_Bulanan   (Stok, RRN, Alokasi, OT, OL, Plan SPK, MB, Fakpol, Prospek)
 *   3. Log_Periode        (Hari Kerja, Identifikasi Masalah, Catatan OSR)
 *   4. Log_Market         (Market Polreg per Tipe + NON-DAIHATSU + TOTAL_ALL)
 *   5. Log_Kompetitor     (DO Kompetitor per BRAND + CABANG)
 */
(function (global) {
  'use strict';

  const App = (global.App = global.App || {});
  const {
    MONTHS,
    YEARS,
    GRADES,
    STANDARD_CAR_TYPES,
    MARKET_SPECIAL_TYPES,
    DEMO_MODE,
    DEMO_COMPETITORS,
    STORAGE_KEYS,
    storageKeyFor
  } = App.Config;
  const {
    $,
    node,
    icon,
    refreshIcons,
    textValue,
    upper,
    nameKey,
    clone,
    integerTarget,
    setButtonLoading,
    flashButtonSuccess,
    gasRequest
  } = App.Utils;
  const { prettyMonth, periodDefaults } = App.AdminAnalytics;

  const LOG_TABS = [
    { key: 'sales', label: 'Target & Komitmen Sales' },
    { key: 'unit', label: 'Stok & Aktivitas Unit' },
    { key: 'periode', label: 'Hari Kerja & Catatan OSR' },
    { key: 'market', label: 'Market Polreg' },
    { key: 'kompetitor', label: 'DO Kompetitor' }
  ];

  const UNIT_FIELDS = [
    { key: 'STOCK_AWAL', label: 'Stock Awal' },
    { key: 'STOCK_NIK_LAMA', label: 'NIK Lama' },
    { key: 'RRN', label: 'RRN' },
    { key: 'ALOKASI', label: 'Alokasi' },
    { key: 'OT', label: 'OT' },
    { key: 'OL', label: 'OL' },
    { key: 'PLAN_SPK', label: 'Plan SPK' },
    { key: 'MB', label: 'MB' },
    { key: 'FAKPOL', label: 'Fakpol' },
    { key: 'TOTAL_PROSPEK', label: 'Total Prospek' },
    { key: 'HOT_PROSPEK', label: 'Hot Prospek' }
  ];

  function createLogsUI(state, deps) {
    const { toast, refreshDashboard } = deps;

    const logState = {
      subTab: 'sales',
      tahun: Number(periodDefaults().year),
      bulan: MONTHS.indexOf(periodDefaults().month) + 1,
      loading: false,
      saving: false,
      initializing: false,
      loaded: false,
      dirty: false,
      error: '',
      data: {
        sales: [],
        unit: [],
        periode: null,
        market: [],
        kompetitor: []
      },
      kompetitorCatalog: clone(DEMO_COMPETITORS)
    };

    /* ======================================================================
       Demo Storage Helpers
       ====================================================================== */

    function readDemoStore() {
      try {
        const raw = localStorage.getItem(storageKeyFor(STORAGE_KEYS.adminDemoLogs, state.branch));
        if (raw) return JSON.parse(raw);
      } catch (_) {
        // Ignore storage error
      }
      return {};
    }

    function writeDemoStore(store) {
      try {
        localStorage.setItem(storageKeyFor(STORAGE_KEYS.adminDemoLogs, state.branch), JSON.stringify(store));
      } catch (_) {
        // Ignore storage error
      }
    }

    function demoPeriodKey(tahun, bulan) {
      return tahun + '-' + bulan;
    }

    function demoGetLogs(tahun, bulan) {
      const store = readDemoStore();
      const bucket = store[demoPeriodKey(tahun, bulan)] || {
        sales: [],
        unit: [],
        periode: null,
        market: [],
        kompetitor: []
      };
      return {
        ok: true,
        tahun,
        bulan,
        logs: clone(bucket),
        kompetitorCatalog: clone(DEMO_COMPETITORS)
      };
    }

    function demoSaveLog(logType, tahun, bulan, rows) {
      const store = readDemoStore();
      const key = demoPeriodKey(tahun, bulan);
      if (!store[key]) {
        store[key] = { sales: [], unit: [], periode: null, market: [], kompetitor: [] };
      }
      const today = new Date().toISOString().slice(0, 10);
      if (logType === 'periode') {
        const row = rows[0] || {};
        store[key].periode = {
          TAHUN: tahun,
          BULAN: bulan,
          HARI_KERJA: integerTarget(row.HARI_KERJA),
          IDENTIFIKASI_MASALAH: textValue(row.IDENTIFIKASI_MASALAH),
          CATATAN_OSR: textValue(row.CATATAN_OSR),
          UPDATED_AT: today,
          UPDATED_BY: 'ADMIN (DEMO)'
        };
      } else {
        store[key][logType] = rows.map(r => ({
          ...r,
          TAHUN: tahun,
          BULAN: bulan,
          UPDATED_AT: today,
          UPDATED_BY: 'ADMIN (DEMO)'
        }));
      }
      writeDemoStore(store);
      return { ok: true, updated: rows.length, inserted: 0, updatedAt: today };
    }

    function demoInitNewPeriod(tahun, bulan) {
      const store = readDemoStore();
      const key = demoPeriodKey(tahun, bulan);
      const prevYear = bulan === 1 ? tahun - 1 : tahun;
      const prevMonth = bulan === 1 ? 12 : bulan - 1;
      const prevBucket = store[demoPeriodKey(prevYear, prevMonth)] || {};
      if (!store[key]) store[key] = { sales: [], unit: [], periode: null, market: [], kompetitor: [] };

      const today = new Date().toISOString().slice(0, 10);
      let salesIns = 0;
      let unitIns = 0;
      let periodeIns = 0;

      const existingSales = new Set((store[key].sales || []).map(s => nameKey(s.NAMA_SALES)));
      const srcSales = (prevBucket.sales && prevBucket.sales.length)
        ? prevBucket.sales.filter(s => upper(s.STATUS_AKTIF || 'AKTIF') !== 'NONAKTIF')
        : (state.salesList || []).map(s => ({
          NAMA_SALES: s.nama,
          TEAM_SF: s.team,
          AREA_SSP: s.area,
          GRADE: s.grade,
          STATUS_AKTIF: 'AKTIF',
          TARGET_SPK: s.targetSpk,
          TARGET_DO: s.targetDo,
          KOMITMEN_DO: s.targetDo
        }));

      srcSales.forEach(s => {
        if (!s.NAMA_SALES || existingSales.has(nameKey(s.NAMA_SALES))) return;
        existingSales.add(nameKey(s.NAMA_SALES));
        store[key].sales.push({
          TAHUN: tahun,
          BULAN: bulan,
          NAMA_SALES: s.NAMA_SALES,
          TEAM_SF: upper(s.TEAM_SF),
          AREA_SSP: upper(s.AREA_SSP),
          GRADE: upper(s.GRADE),
          STATUS_AKTIF: 'AKTIF',
          TARGET_SPK: integerTarget(s.TARGET_SPK),
          TARGET_DO: integerTarget(s.TARGET_DO),
          KOMITMEN_DO: integerTarget(s.KOMITMEN_DO || s.TARGET_DO),
          UPDATED_AT: today,
          UPDATED_BY: 'ADMIN (DEMO)'
        });
        salesIns++;
      });

      const existingUnits = new Set((store[key].unit || []).map(u => upper(u.TIPE_MOBIL)));
      const carTypes = (state.dropdowns && state.dropdowns.tipe && state.dropdowns.tipe.length)
        ? state.dropdowns.tipe
        : STANDARD_CAR_TYPES;
      carTypes.forEach(tipe => {
        const t = upper(tipe);
        if (!t || existingUnits.has(t)) return;
        existingUnits.add(t);
        store[key].unit.push({
          TAHUN: tahun,
          BULAN: bulan,
          TIPE_MOBIL: t,
          STOCK_AWAL: 0, STOCK_NIK_LAMA: 0, RRN: 0, ALOKASI: 0,
          OT: 0, OL: 0, PLAN_SPK: 0, MB: 0, FAKPOL: 0,
          TOTAL_PROSPEK: 0, HOT_PROSPEK: 0,
          UPDATED_AT: today, UPDATED_BY: 'ADMIN (DEMO)'
        });
        unitIns++;
      });

      if (!store[key].periode) {
        store[key].periode = {
          TAHUN: tahun,
          BULAN: bulan,
          HARI_KERJA: 25,
          IDENTIFIKASI_MASALAH: '',
          CATATAN_OSR: '',
          UPDATED_AT: today,
          UPDATED_BY: 'ADMIN (DEMO)'
        };
        periodeIns = 1;
      }

      writeDemoStore(store);
      return {
        ok: true,
        tahun,
        bulan,
        inserted: { sales: salesIns, unit: unitIns, periode: periodeIns }
      };
    }

    /* ======================================================================
       API Calls
       ====================================================================== */

    async function loadLogs(notify = false) {
      if (logState.loading) return;
      logState.tahun = Number($('logYear').value);
      logState.bulan = Number($('logMonth').value);
      logState.loading = true;
      logState.error = '';
      setButtonLoading($('loadLogsBtn'), true, 'Muat Data', 'Memuat…', 'refresh-cw');
      render();

      try {
        const res = DEMO_MODE
          ? demoGetLogs(logState.tahun, logState.bulan)
          : await gasRequest('getLogs', {
            branch: state.branch,
            query: { tahun: logState.tahun, bulan: logState.bulan },
            timeoutMs: 25000
          });

        logState.data = {
          sales: Array.isArray(res.logs && res.logs.sales) ? res.logs.sales : [],
          unit: Array.isArray(res.logs && res.logs.unit) ? res.logs.unit : [],
          periode: (res.logs && res.logs.periode) || null,
          market: Array.isArray(res.logs && res.logs.market) ? res.logs.market : [],
          kompetitor: Array.isArray(res.logs && res.logs.kompetitor) ? res.logs.kompetitor : []
        };
        if (Array.isArray(res.kompetitorCatalog) && res.kompetitorCatalog.length > 0) {
          logState.kompetitorCatalog = res.kompetitorCatalog;
        }
        logState.loaded = true;
        logState.dirty = false;
        if ($('logDirtyBadge')) $('logDirtyBadge').hidden = true;
        if (notify) {
          toast('success', 'Log bulanan dimuat', prettyMonth(MONTHS[logState.bulan - 1]) + ' ' + logState.tahun);
        }
      } catch (err) {
        logState.error = err.message;
        toast('error', 'Gagal memuat log bulanan', err.message);
      } finally {
        logState.loading = false;
        setButtonLoading($('loadLogsBtn'), false, 'Muat Data', 'Memuat…', 'refresh-cw');
        render();
      }
    }

    async function saveLog(logType, rows, triggerBtn, idleLabel) {
      if (logState.saving) return;
      logState.saving = true;
      if (triggerBtn) setButtonLoading(triggerBtn, true, idleLabel, 'Menyimpan…', 'save');

      let savedOk = false;
      try {
        const actor = (state.user && state.user.nama) ? state.user.nama : 'ADMIN';
        const res = DEMO_MODE
          ? demoSaveLog(logType, logState.tahun, logState.bulan, rows)
          : await gasRequest('saveLog', {
            branch: state.branch,
            post: {
              action: 'saveLog',
              branch: state.branch,
              logType,
              tahun: logState.tahun,
              bulan: logState.bulan,
              updatedBy: actor,
              rows
            },
            timeoutMs: 30000
          });

        savedOk = true;
        toast(
          'success',
          'Log ' + logType + ' tersimpan',
          'Periode ' + prettyMonth(MONTHS[logState.bulan - 1]) + ' ' + logState.tahun +
          (res.updated !== undefined ? ' · ' + (res.updated + (res.inserted || 0)) + ' baris diproses (UPSERT).' : '')
        );
        await loadLogs(false);
        if (typeof refreshDashboard === 'function') {
          refreshDashboard(false);
        }
      } catch (err) {
        toast('error', 'Gagal menyimpan log ' + logType, err.message);
      } finally {
        logState.saving = false;
        if (triggerBtn) {
          setButtonLoading(triggerBtn, false, idleLabel, 'Menyimpan…', 'save');
          if (savedOk) flashButtonSuccess(triggerBtn, 'Tersimpan', idleLabel, 'save');
        }
      }
    }

    async function handleInitNewPeriod() {
      if (logState.initializing || logState.saving) return;
      const periodText = prettyMonth(MONTHS[logState.bulan - 1]) + ' ' + logState.tahun;
      const confirmed = global.confirm(
        'Inisialisasi periode ' + periodText + '?\n\n' +
        'Sistem akan menyalin:\n' +
        '• Sales aktif dari bulan sebelumnya (atau Master_Data) ke Log_Sales_Bulanan\n' +
        '• 10 tipe mobil standar ke Log_Unit_Bulanan\n' +
        '• 1 baris default ke Log_Periode\n\n' +
        'Data yang sudah ada pada periode ini TIDAK akan ditimpa.'
      );
      if (!confirmed) return;

      logState.initializing = true;
      setButtonLoading($('initPeriodBtn'), true, 'Inisialisasi Bulan Baru', 'Memproses…', 'calendar-plus');

      try {
        const actor = (state.user && state.user.nama) ? state.user.nama : 'ADMIN';
        const res = DEMO_MODE
          ? demoInitNewPeriod(logState.tahun, logState.bulan)
          : await gasRequest('initNewPeriod', {
            branch: state.branch,
            post: {
              action: 'initNewPeriod',
              branch: state.branch,
              tahun: logState.tahun,
              bulan: logState.bulan,
              updatedBy: actor
            },
            timeoutMs: 30000
          });

        const ins = res.inserted || {};
        toast(
          'success',
          'Periode ' + periodText + ' diinisialisasi',
          'Ditambahkan: ' + (ins.sales || 0) + ' sales, ' + (ins.unit || 0) + ' unit, ' + (ins.periode || 0) + ' periode.'
        );
        await loadLogs(false);
      } catch (err) {
        toast('error', 'Gagal inisialisasi bulan baru', err.message);
      } finally {
        logState.initializing = false;
        setButtonLoading($('initPeriodBtn'), false, 'Inisialisasi Bulan Baru', 'Memproses…', 'calendar-plus');
      }
    }

    /* ======================================================================
       Helpers for Dynamic Dropdowns from Master_Data
       ====================================================================== */

    function getMasterOptions(key, fallback) {
      const list = (state.dropdowns && Array.isArray(state.dropdowns[key]) && state.dropdowns[key].length)
        ? state.dropdowns[key]
        : fallback;
      return list.slice();
    }

    function buildSelectEl(options, value, ariaLabel, className = 'field-control') {
      const sel = node('select', className);
      sel.setAttribute('aria-label', ariaLabel);
      const opts = options.slice();
      if (value && !opts.some(o => upper(o) === upper(value))) opts.unshift(value);
      opts.forEach(opt => sel.append(new Option(opt, opt)));
      sel.value = value || (opts[0] || '');
      return sel;
    }

    function buildNumInput(value, ariaLabel, allowBlank = false) {
      const inp = node('input', 'field-control log-num-input');
      inp.type = 'number';
      inp.min = '0';
      inp.step = '1';
      inp.setAttribute('aria-label', ariaLabel);
      inp.value = (value === '' || value === null || value === undefined)
        ? (allowBlank ? '' : '0')
        : String(value);
      return inp;
    }

    /* ======================================================================
       Sub-Tab Renderers
       ====================================================================== */

    function renderSalesTab(container) {
      const card = node('section', 'card');
      const head = node('div', 'card-head');
      const titleGroup = node('div', 'title-group');
      titleGroup.append(
        node('h3', 'card-title section-title', 'Log_Sales_Bulanan — Target & Komitmen Sales'),
        node('p', 'card-subtitle', 'Kunci unik UPSERT: TAHUN + BULAN + NAMA_SALES. Target DO bulan ini dipakai Dashboard & OSR PEOPLE.')
      );

      const actions = node('div', 'log-card-actions');
      const addBtn = node('button', 'btn btn-secondary');
      addBtn.type = 'button';
      addBtn.append(icon('plus'), node('span', '', 'Tambah Baris'));

      const saveBtn = node('button', 'btn btn-primary');
      saveBtn.type = 'button';
      saveBtn.append(icon('save'), node('span', '', 'Simpan Log Sales'));
      actions.append(addBtn, saveBtn);
      head.append(titleGroup, actions);

      const scroll = node('div', 'table-scroll');
      const table = node('table', 'log-table');
      const thead = node('thead');
      const headRow = node('tr');
      ['Nama Sales', 'Team / SF', 'Area / SSP', 'Grade', 'Status', 'Target SPK', 'Target DO', 'Komitmen DO'].forEach((lbl, idx) => {
        const th = node('th', idx >= 5 ? 'num' : '', lbl);
        th.scope = 'col';
        headRow.append(th);
      });
      thead.append(headRow);
      const tbody = node('tbody');

      const teamOpts = getMasterOptions('sf', ['TEAM BM', 'TEAM MUNASIR', 'LIKO']);
      const areaOpts = getMasterOptions('cabang', ['A.YANI', 'NATAR', 'KALIANDA', 'TANJUNG BINTANG']);
      const salesNames = (state.salesList || []).map(s => s.nama);

      // Jika Log_Sales_Bulanan kosong, bantu tampilkan hint untuk Inisialisasi Bulan Baru
      let rows = logState.data.sales.slice();
      if (rows.length === 0) {
        const emptyTr = node('tr');
        const td = node('td', 'empty-cell', 'Belum ada data Log_Sales_Bulanan untuk periode ini. Klik "Inisialisasi Bulan Baru" di atas untuk menyalin sales aktif otomatis, atau klik "Tambah Baris".');
        td.colSpan = 8;
        emptyTr.append(td);
        tbody.append(emptyTr);
      }

      function appendSalesRow(item) {
        // Hapus pesan kosong jika ada
        if (tbody.querySelector('.empty-cell')) tbody.replaceChildren();
        const tr = node('tr');

        const nameInput = node('input', 'field-control');
        nameInput.type = 'text';
        nameInput.setAttribute('list', 'logSalesDatalist');
        nameInput.placeholder = 'Nama sales';
        nameInput.value = textValue(item.NAMA_SALES);

        const teamSel = buildSelectEl(teamOpts, upper(item.TEAM_SF), 'Team / SF');
        const areaSel = buildSelectEl(areaOpts, upper(item.AREA_SSP), 'Area / SSP');
        const gradeSel = buildSelectEl(GRADES, upper(item.GRADE || 'S1'), 'Grade');
        const statusSel = buildSelectEl(['AKTIF', 'NONAKTIF'], upper(item.STATUS_AKTIF || 'AKTIF'), 'Status Aktif');
        const spkInp = buildNumInput(item.TARGET_SPK, 'Target SPK');
        const doInp = buildNumInput(item.TARGET_DO, 'Target DO');
        const komInp = buildNumInput(item.KOMITMEN_DO, 'Komitmen DO');

        // Auto-isi Team/Area/Grade saat pilih nama dari Master_Data
        nameInput.addEventListener('change', () => {
          const match = (state.salesList || []).find(s => nameKey(s.nama) === nameKey(nameInput.value));
          if (match) {
            if (match.team) teamSel.value = upper(match.team);
            if (match.area) areaSel.value = upper(match.area);
            if (match.grade) gradeSel.value = upper(match.grade);
          }
        });

        [nameInput, teamSel, areaSel, gradeSel, statusSel, spkInp, doInp, komInp].forEach((el, i) => {
          const td = node('td', i >= 5 ? 'num' : '');
          td.append(el);
          tr.append(td);
        });

        tr._getRecord = () => ({
          NAMA_SALES: textValue(nameInput.value),
          TEAM_SF: upper(teamSel.value),
          AREA_SSP: upper(areaSel.value),
          GRADE: upper(gradeSel.value),
          STATUS_AKTIF: upper(statusSel.value),
          TARGET_SPK: integerTarget(spkInp.value),
          TARGET_DO: integerTarget(doInp.value),
          KOMITMEN_DO: integerTarget(komInp.value)
        });

        tbody.append(tr);
      }

      rows.forEach(appendSalesRow);

      const datalist = node('datalist');
      datalist.id = 'logSalesDatalist';
      salesNames.forEach(n => {
        const opt = document.createElement('option');
        opt.value = n;
        datalist.append(opt);
      });

      addBtn.addEventListener('click', () => {
        appendSalesRow({
          NAMA_SALES: '',
          TEAM_SF: teamOpts[0] || '',
          AREA_SSP: areaOpts[0] || '',
          GRADE: 'S1',
          STATUS_AKTIF: 'AKTIF',
          TARGET_SPK: 0,
          TARGET_DO: 0,
          KOMITMEN_DO: 0
        });
      });

      saveBtn.addEventListener('click', () => {
        const records = [...tbody.querySelectorAll('tr')]
          .filter(tr => typeof tr._getRecord === 'function')
          .map(tr => tr._getRecord())
          .filter(r => r.NAMA_SALES);
        if (!records.length) {
          toast('error', 'Tidak ada data untuk disimpan', 'Tambahkan minimal 1 baris sales atau klik Inisialisasi Bulan Baru.');
          return;
        }
        saveLog('sales', records, saveBtn, 'Simpan Log Sales');
      });

      table.append(thead, tbody);
      scroll.append(table);
      card.append(head, scroll, datalist);
      container.append(card);
    }

    function renderUnitTab(container) {
      const card = node('section', 'card');
      const head = node('div', 'card-head');
      const titleGroup = node('div', 'title-group');
      titleGroup.append(
        node('h3', 'card-title section-title', 'Log_Unit_Bulanan — Stok, RRN, OT/OL, MB, Fakpol & Prospek'),
        node('p', 'card-subtitle', 'Kunci unik UPSERT: TAHUN + BULAN + TIPE_MOBIL. Daftar tipe ditarik dinamis dari Master_Data.')
      );

      const saveBtn = node('button', 'btn btn-primary');
      saveBtn.type = 'button';
      saveBtn.append(icon('save'), node('span', '', 'Simpan Log Unit'));
      head.append(titleGroup, saveBtn);

      const scroll = node('div', 'table-scroll');
      const table = node('table', 'log-table log-table-wide');
      const thead = node('thead');
      const headRow = node('tr');
      const thTipe = node('th', '', 'Tipe Mobil');
      thTipe.scope = 'col';
      headRow.append(thTipe);
      UNIT_FIELDS.forEach(f => {
        const th = node('th', 'num', f.label);
        th.scope = 'col';
        headRow.append(th);
      });
      thead.append(headRow);

      const tbody = node('tbody');
      const existingMap = new Map(logState.data.unit.map(u => [upper(u.TIPE_MOBIL), u]));
      const carTypes = getMasterOptions('tipe', STANDARD_CAR_TYPES);
      // Pastikan tipe yang sudah ada di log juga muncul meski belum di master
      logState.data.unit.forEach(u => {
        const t = upper(u.TIPE_MOBIL);
        if (t && !carTypes.some(c => upper(c) === t)) carTypes.push(t);
      });

      carTypes.forEach(tipe => {
        const t = upper(tipe);
        const existing = existingMap.get(t) || {};
        const tr = node('tr');
        tr.append(node('td', 'log-key-cell', t));
        const inputs = {};
        UNIT_FIELDS.forEach(f => {
          const td = node('td', 'num');
          const inp = buildNumInput(existing[f.key], t + ' ' + f.label);
          inputs[f.key] = inp;
          td.append(inp);
          tr.append(td);
        });
        tr._getRecord = () => {
          const rec = { TIPE_MOBIL: t };
          UNIT_FIELDS.forEach(f => {
            rec[f.key] = integerTarget(inputs[f.key].value);
          });
          return rec;
        };
        tbody.append(tr);
      });

      saveBtn.addEventListener('click', () => {
        const records = [...tbody.querySelectorAll('tr')].map(tr => tr._getRecord());
        saveLog('unit', records, saveBtn, 'Simpan Log Unit');
      });

      table.append(thead, tbody);
      scroll.append(table);
      card.append(head, scroll);
      container.append(card);
    }

    function renderPeriodeTab(container) {
      const card = node('section', 'card');
      const head = node('div', 'card-head');
      const titleGroup = node('div', 'title-group');
      titleGroup.append(
        node('h3', 'card-title section-title', 'Log_Periode — Hari Kerja & Catatan OSR'),
        node('p', 'card-subtitle', 'Kunci unik UPSERT: TAHUN + BULAN. Digunakan untuk kalkulasi produktivitas & ringkasan OSR.')
      );

      const saveBtn = node('button', 'btn btn-primary');
      saveBtn.type = 'button';
      saveBtn.append(icon('save'), node('span', '', 'Simpan Log Periode'));
      head.append(titleGroup, saveBtn);

      const existing = logState.data.periode || null;
      const isSaved = Boolean(existing && existing.HARI_KERJA !== undefined && existing.HARI_KERJA !== '' && Number(existing.HARI_KERJA) > 0);
      const body = node('div', 'card-body log-form-grid');

      const statusBanner = node('div', 'info-callout field-wide');
      statusBanner.textContent = isSaved
        ? 'Status tersimpan di database: Hari Kerja = ' + existing.HARI_KERJA + ' hari (sinkron dengan Dashboard).'
        : 'Belum tersimpan di database untuk periode ini. Dashboard akan menampilkan "Belum ditetapkan" sampai Anda mengisi dan menyimpan form ini.';
      body.append(statusBanner);

      const hkWrap = node('div', 'field');
      const hkLabel = node('label', 'field-label', 'Jumlah Hari Kerja');
      hkLabel.htmlFor = 'logHariKerja';
      const hkInput = node('input', 'field-control');
      hkInput.id = 'logHariKerja';
      hkInput.type = 'number';
      hkInput.min = '1';
      hkInput.max = '31';
      hkInput.placeholder = 'Contoh: 25';
      hkInput.value = isSaved ? String(existing.HARI_KERJA) : '';
      hkWrap.append(hkLabel, hkInput);

      const probWrap = node('div', 'field field-wide');
      const probLabel = node('label', 'field-label', 'Identifikasi Masalah Cabang');
      probLabel.htmlFor = 'logIdentifikasiMasalah';
      const probInput = node('textarea', 'field-control');
      probInput.id = 'logIdentifikasiMasalah';
      probInput.rows = 4;
      probInput.placeholder = 'Catat kendala utama cabang pada bulan ini (leasing, stok, manpower, dll.)';
      probInput.value = textValue(existing && existing.IDENTIFIKASI_MASALAH);
      probWrap.append(probLabel, probInput);

      const noteWrap = node('div', 'field field-wide');
      const noteLabel = node('label', 'field-label', 'Catatan / Action Plan OSR');
      noteLabel.htmlFor = 'logCatatanOsr';
      const noteInput = node('textarea', 'field-control');
      noteInput.id = 'logCatatanOsr';
      noteInput.rows = 4;
      noteInput.placeholder = 'Ringkasan arahan / tindak lanjut OSR bulanan';
      noteInput.value = textValue(existing && existing.CATATAN_OSR);
      noteWrap.append(noteLabel, noteInput);

      body.append(hkWrap, probWrap, noteWrap);

      if (existing && existing.UPDATED_AT) {
        body.append(node('p', 'log-meta field-wide', 'Terakhir diperbarui: ' + existing.UPDATED_AT + (existing.UPDATED_BY ? ' oleh ' + existing.UPDATED_BY : '')));
      }

      saveBtn.addEventListener('click', () => {
        const hkVal = integerTarget(hkInput.value);
        if (!hkVal || hkVal < 1 || hkVal > 31) {
          toast('error', 'Hari kerja belum valid', 'Masukkan jumlah hari kerja antara 1 s/d 31 hari.');
          hkInput.focus();
          return;
        }
        saveLog('periode', [{
          HARI_KERJA: hkVal,
          IDENTIFIKASI_MASALAH: textValue(probInput.value),
          CATATAN_OSR: textValue(noteInput.value)
        }], saveBtn, 'Simpan Log Periode');
      });

      card.append(head, body);
      container.append(card);
    }

    function renderMarketTab(container) {
      const card = node('section', 'card');
      const head = node('div', 'card-head');
      const titleGroup = node('div', 'title-group');
      titleGroup.append(
        node('h3', 'card-title section-title', 'Log_Market — Data Market Polreg'),
        node('p', 'card-subtitle', 'Kunci unik UPSERT: TAHUN + BULAN + TIPE_MOBIL. Termasuk baris khusus NON-DAIHATSU dan TOTAL_ALL (Rank cabang).')
      );

      const saveBtn = node('button', 'btn btn-primary');
      saveBtn.type = 'button';
      saveBtn.append(icon('save'), node('span', '', 'Simpan Log Market'));
      head.append(titleGroup, saveBtn);

      const scroll = node('div', 'table-scroll');
      const table = node('table', 'log-table');
      const thead = node('thead');
      const headRow = node('tr');
      ['Tipe Mobil / Kategori', 'Total Market', 'Market Daihatsu', 'Rank'].forEach((lbl, idx) => {
        const th = node('th', idx > 0 ? 'num' : '', lbl);
        th.scope = 'col';
        headRow.append(th);
      });
      thead.append(headRow);

      const tbody = node('tbody');
      const existingMap = new Map(logState.data.market.map(m => [upper(m.TIPE_MOBIL), m]));
      const allTypes = [...getMasterOptions('tipe', STANDARD_CAR_TYPES), ...MARKET_SPECIAL_TYPES];

      allTypes.forEach(tipe => {
        const t = upper(tipe);
        const existing = existingMap.get(t) || {};
        const tr = node('tr', MARKET_SPECIAL_TYPES.includes(t) ? 'log-special-row' : '');

        const labelTd = node('td', 'log-key-cell');
        labelTd.textContent = t;
        if (t === 'NON-DAIHATSU') labelTd.append(node('div', 'cell-secondary', 'Total Market saja'));
        if (t === 'TOTAL_ALL') labelTd.append(node('div', 'cell-secondary', 'Peringkat total cabang'));

        const totalInp = buildNumInput(existing.TOTAL_MARKET, t + ' Total Market', true);
        const daiInp = buildNumInput(existing.MARKET_DAIHATSU, t + ' Market Daihatsu', true);
        const rankInp = buildNumInput(existing.RANK, t + ' Rank', true);

        if (t === 'NON-DAIHATSU') {
          daiInp.disabled = true;
          daiInp.value = '';
          daiInp.placeholder = '—';
        }

        const tdTotal = node('td', 'num');
        tdTotal.append(totalInp);
        const tdDai = node('td', 'num');
        tdDai.append(daiInp);
        const tdRank = node('td', 'num');
        tdRank.append(rankInp);

        tr.append(labelTd, tdTotal, tdDai, tdRank);
        tr._getRecord = () => ({
          TIPE_MOBIL: t,
          TOTAL_MARKET: totalInp.value === '' ? '' : Number(totalInp.value),
          MARKET_DAIHATSU: (t === 'NON-DAIHATSU' || daiInp.value === '') ? '' : Number(daiInp.value),
          RANK: rankInp.value === '' ? '' : Number(rankInp.value)
        });
        tbody.append(tr);
      });

      saveBtn.addEventListener('click', () => {
        const records = [...tbody.querySelectorAll('tr')]
          .map(tr => tr._getRecord())
          .filter(r => r.TOTAL_MARKET !== '' || r.MARKET_DAIHATSU !== '' || r.RANK !== '');
        if (!records.length) {
          toast('error', 'Belum ada angka diisi', 'Isi minimal satu nilai Market Polreg sebelum menyimpan.');
          return;
        }
        saveLog('market', records, saveBtn, 'Simpan Log Market');
      });

      table.append(thead, tbody);
      scroll.append(table);
      card.append(head, scroll);
      container.append(card);
    }

    function renderKompetitorTab(container) {
      const card = node('section', 'card');
      const head = node('div', 'card-head');
      const titleGroup = node('div', 'title-group');
      titleGroup.append(
        node('h3', 'card-title section-title', 'Log_Kompetitor — Realisasi DO Kompetitor'),
        node('p', 'card-subtitle', 'Kunci unik UPSERT: TAHUN + BULAN + BRAND + CABANG (membedakan ARISTA HONDA vs ARISTA WULING).')
      );

      const actions = node('div', 'log-card-actions');
      const addBtn = node('button', 'btn btn-secondary');
      addBtn.type = 'button';
      addBtn.append(icon('plus'), node('span', '', 'Tambah Kompetitor'));

      const saveBtn = node('button', 'btn btn-primary');
      saveBtn.type = 'button';
      saveBtn.append(icon('save'), node('span', '', 'Simpan Log Kompetitor'));
      actions.append(addBtn, saveBtn);
      head.append(titleGroup, actions);

      const scroll = node('div', 'table-scroll');
      const table = node('table', 'log-table');
      const thead = node('thead');
      const headRow = node('tr');
      ['Brand', 'Cabang / Dealer', 'Total DO'].forEach((lbl, idx) => {
        const th = node('th', idx === 2 ? 'num' : '', lbl);
        th.scope = 'col';
        headRow.append(th);
      });
      thead.append(headRow);
      const tbody = node('tbody');

      // Gabungkan data periode aktif dengan katalog kompetitor yang pernah tercatat
      const existingMap = new Map();
      logState.data.kompetitor.forEach(k => {
        existingMap.set(upper(k.BRAND) + '||' + upper(k.CABANG), k);
      });

      const merged = [];
      const seen = new Set();
      logState.data.kompetitor.forEach(k => {
        const key = upper(k.BRAND) + '||' + upper(k.CABANG);
        if (!seen.has(key)) {
          seen.add(key);
          merged.push({ BRAND: upper(k.BRAND), CABANG: upper(k.CABANG), TOTAL_DO: k.TOTAL_DO });
        }
      });
      logState.kompetitorCatalog.forEach(c => {
        const key = upper(c.BRAND) + '||' + upper(c.CABANG);
        if (!seen.has(key)) {
          seen.add(key);
          merged.push({ BRAND: upper(c.BRAND), CABANG: upper(c.CABANG), TOTAL_DO: 0 });
        }
      });

      function appendKompRow(item) {
        const tr = node('tr');
        const brandInp = node('input', 'field-control');
        brandInp.type = 'text';
        brandInp.placeholder = 'Contoh: HONDA';
        brandInp.value = upper(item.BRAND);

        const cabangInp = node('input', 'field-control');
        cabangInp.type = 'text';
        cabangInp.placeholder = 'Contoh: ARISTA';
        cabangInp.value = upper(item.CABANG);

        const doInp = buildNumInput(item.TOTAL_DO, 'Total DO Kompetitor');

        const tdB = node('td'); tdB.append(brandInp);
        const tdC = node('td'); tdC.append(cabangInp);
        const tdD = node('td', 'num'); tdD.append(doInp);
        tr.append(tdB, tdC, tdD);

        tr._getRecord = () => ({
          BRAND: upper(brandInp.value),
          CABANG: upper(cabangInp.value),
          TOTAL_DO: integerTarget(doInp.value)
        });
        tbody.append(tr);
      }

      merged.forEach(appendKompRow);

      addBtn.addEventListener('click', () => {
        appendKompRow({ BRAND: '', CABANG: '', TOTAL_DO: 0 });
      });

      saveBtn.addEventListener('click', () => {
        const records = [...tbody.querySelectorAll('tr')]
          .map(tr => tr._getRecord())
          .filter(r => r.BRAND && r.CABANG);
        if (!records.length) {
          toast('error', 'Data kompetitor kosong', 'Isi minimal Brand dan Cabang sebelum menyimpan.');
          return;
        }
        saveLog('kompetitor', records, saveBtn, 'Simpan Log Kompetitor');
      });

      table.append(thead, tbody);
      scroll.append(table);
      card.append(head, scroll);
      container.append(card);
    }

    /* ======================================================================
       Main Render & Init
       ====================================================================== */

    function computeReadiness() {
      const sales = logState.data.sales || [];
      const salesWithTarget = sales.filter(s => integerTarget(s.TARGET_DO) > 0).length;
      const salesStatus = !sales.length ? 'empty' : (salesWithTarget < sales.length ? 'partial' : 'complete');

      const unit = logState.data.unit || [];
      const unitWithValues = unit.filter(u => UNIT_FIELDS.some(f => integerTarget(u[f.key]) > 0)).length;
      const unitStatus = !unit.length ? 'empty' : (unitWithValues === 0 ? 'partial' : 'complete');

      const per = logState.data.periode;
      const perHasHk = Boolean(per && integerTarget(per.HARI_KERJA) > 0);
      const perHasNotes = Boolean(per && (textValue(per.IDENTIFIKASI_MASALAH) || textValue(per.CATATAN_OSR)));
      const perStatus = !perHasHk ? 'empty' : (perHasNotes ? 'complete' : 'partial');

      const mkt = logState.data.market || [];
      const mktHasTotal = mkt.some(m => upper(m.TIPE_MOBIL) === 'TOTAL_ALL' && m.TOTAL_MARKET !== '');
      const mktStatus = !mkt.length ? 'empty' : (mktHasTotal ? 'complete' : 'partial');

      const komp = logState.data.kompetitor || [];
      const kompWithDo = komp.filter(k => integerTarget(k.TOTAL_DO) > 0).length;
      const kompStatus = !komp.length ? 'empty' : (kompWithDo > 0 ? 'complete' : 'partial');

      return [
        { key: 'sales', label: 'Target & Komitmen Sales', status: salesStatus, detail: sales.length ? salesWithTarget + '/' + sales.length + ' sales bertarget' : 'Klik untuk isi target sales' },
        { key: 'unit', label: 'Stok & Aktivitas Unit', status: unitStatus, detail: unit.length ? unitWithValues + '/' + unit.length + ' tipe terisi' : 'Klik untuk isi stok unit' },
        { key: 'periode', label: 'Hari Kerja & Catatan OSR', status: perStatus, detail: perHasHk ? per.HARI_KERJA + ' hari kerja' : 'Klik untuk isi hari kerja' },
        { key: 'market', label: 'Market Polreg', status: mktStatus, detail: mkt.length ? mkt.length + ' baris market' : 'Klik untuk isi data Polreg' },
        { key: 'kompetitor', label: 'DO Kompetitor', status: kompStatus, detail: komp.length ? kompWithDo + ' dealer terisi' : 'Klik untuk isi DO kompetitor' }
      ];
    }

    function renderReadinessChecklist() {
      const host = $('osrReadinessChecklist');
      if (!host) return;
      const items = computeReadiness();
      const completeCount = items.filter(i => i.status === 'complete').length;
      const badgeMap = {
        complete: ['badge-green', 'Lengkap'],
        partial: ['badge-amber', 'Sebagian'],
        empty: ['badge-slate', 'Belum diinput']
      };
      host.replaceChildren(
        ...items.map(item => {
          const btn = node('button', 'readiness-item' + (logState.subTab === item.key ? ' is-active' : ''));
          btn.type = 'button';
          const top = node('div', 'readiness-item-top');
          const [bCls, bLbl] = (logState.dirty && logState.subTab === item.key)
            ? ['badge-red', 'Belum disimpan']
            : badgeMap[item.status];
          top.append(node('span', 'readiness-title', item.label), node('span', 'badge ' + bCls, bLbl));
          btn.append(top, node('span', 'readiness-detail', item.detail));
          btn.addEventListener('click', () => {
            logState.subTab = item.key;
            render();
          });
          return btn;
        })
      );
      if ($('osrReadinessSummary')) {
        $('osrReadinessSummary').textContent = completeCount + ' dari ' + items.length + ' komponen OSR lengkap';
      }
    }

    function attachExcelPasteSupport(container) {
      const tables = container.querySelectorAll('table.log-table');
      tables.forEach(table => {
        table.addEventListener('paste', event => {
          const target = event.target;
          if (!target || target.tagName !== 'INPUT') return;
          const text = (event.clipboardData || global.clipboardData)?.getData('text') || '';
          if (!text.includes('\t') && !text.includes('\n')) return;
          event.preventDefault();
          const lines = text.replace(/\r/g, '').split('\n').filter(Boolean);
          const startTd = target.closest('td');
          const startTr = target.closest('tr');
          if (!startTd || !startTr) return;
          const rows = [...table.querySelectorAll('tbody tr')];
          const startRowIdx = rows.indexOf(startTr);
          const startColIdx = [...startTr.children].indexOf(startTd);
          if (startRowIdx < 0 || startColIdx < 0) return;

          let filled = 0;
          lines.forEach((line, rOff) => {
            const tr = rows[startRowIdx + rOff];
            if (!tr) return;
            line.split('\t').forEach((cellVal, cOff) => {
              const td = tr.children[startColIdx + cOff];
              if (!td) return;
              const inp = td.querySelector('input:not(:disabled)');
              if (!inp) return;
              const cleaned = inp.type === 'number' ? cellVal.replace(/[^\d.-]/g, '') : cellVal.trim();
              inp.value = cleaned;
              inp.dispatchEvent(new Event('input', { bubbles: true }));
              filled++;
            });
          });
          if (filled > 0) {
            toast('info', 'Tempel dari Excel berhasil', filled + ' sel diperbarui. Klik Simpan untuk menyimpan ke database.');
          }
        });
      });
    }

    function renderSubTabs() {
      const nav = $('logSubTabs');
      nav.replaceChildren();
      LOG_TABS.forEach(t => {
        const btn = node('button', 'subtab-btn', t.label);
        btn.type = 'button';
        btn.setAttribute('aria-pressed', String(logState.subTab === t.key));
        btn.addEventListener('click', () => {
          logState.subTab = t.key;
          render();
        });
        nav.append(btn);
      });
    }

    function render() {
      renderReadinessChecklist();
      renderSubTabs();
      const container = $('logsContent');
      container.replaceChildren();

      if (logState.loading) {
        const skCard = node('section', 'card card-body');
        skCard.setAttribute('aria-hidden', 'true');
        const list = node('div', 'view-stack');
        for (let i = 0; i < 5; i++) {
          const line = node('span', 'skeleton-line');
          line.style.height = i === 0 ? '20px' : '32px';
          line.style.width = i === 0 ? '42%' : '100%';
          list.append(line);
        }
        skCard.append(list);
        container.append(skCard);
        return;
      }
      if (logState.error) {
        container.append(node('div', 'card card-body empty-chart', 'Gagal memuat log: ' + logState.error));
        return;
      }

      switch (logState.subTab) {
        case 'sales':
          renderSalesTab(container);
          break;
        case 'unit':
          renderUnitTab(container);
          break;
        case 'periode':
          renderPeriodeTab(container);
          break;
        case 'market':
          renderMarketTab(container);
          break;
        case 'kompetitor':
          renderKompetitorTab(container);
          break;
      }
      attachExcelPasteSupport(container);
      refreshIcons();
    }

    function init() {
      const monthSel = $('logMonth');
      monthSel.replaceChildren();
      MONTHS.forEach((m, i) => {
        monthSel.append(new Option((i + 1) + ' — ' + prettyMonth(m), String(i + 1)));
      });
      monthSel.value = String(logState.bulan);

      const yearSel = $('logYear');
      yearSel.replaceChildren();
      YEARS.forEach(y => yearSel.append(new Option(y, y)));
      yearSel.value = String(logState.tahun);

      monthSel.addEventListener('change', () => {
        if (logState.dirty && !global.confirm('Ada perubahan belum disimpan. Ganti periode dan buang perubahan?')) {
          monthSel.value = String(logState.bulan);
          return;
        }
        loadLogs(false);
      });
      yearSel.addEventListener('change', () => {
        if (logState.dirty && !global.confirm('Ada perubahan belum disimpan. Ganti periode dan buang perubahan?')) {
          yearSel.value = String(logState.tahun);
          return;
        }
        loadLogs(false);
      });
      $('loadLogsBtn').addEventListener('click', () => loadLogs(true));
      $('initPeriodBtn').addEventListener('click', handleInitNewPeriod);

      const logsContainer = $('logsContent');
      if (logsContainer) {
        const markLogDirty = () => {
          logState.dirty = true;
          if ($('logDirtyBadge')) $('logDirtyBadge').hidden = false;
        };
        logsContainer.addEventListener('input', markLogDirty);
        logsContainer.addEventListener('change', markLogDirty);
      }

      if ($('logStickySaveBtn')) {
        $('logStickySaveBtn').addEventListener('click', () => {
          const activeSave = logsContainer ? logsContainer.querySelector('.btn-primary') : null;
          if (activeSave && !activeSave.disabled) activeSave.click();
        });
      }

      render();
    }

    function isDirty() {
      return Boolean(logState.dirty);
    }

    function clearDirty() {
      logState.dirty = false;
      if ($('logDirtyBadge')) $('logDirtyBadge').hidden = true;
    }

    function ensureLoaded() {
      if (!logState.loaded && !logState.loading) {
        loadLogs(false);
      } else {
        render();
      }
    }

    function resetForBranch() {
      logState.loaded = false;
      logState.error = '';
      logState.data = { sales: [], unit: [], periode: null, market: [], kompetitor: [] };
      render();
    }

    function setSubTab(tabKey) {
      if (LOG_TABS.some(t => t.key === tabKey)) {
        logState.subTab = tabKey;
        render();
      }
    }

    return {
      init,
      render,
      loadLogs,
      ensureLoaded,
      resetForBranch,
      setSubTab,
      isDirty,
      clearDirty
    };
  }

  App.AdminLogs = { create: createLogsUI };
})(window);
