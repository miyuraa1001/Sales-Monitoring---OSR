/**
 * Admin Analytics & Business Logic Engine — DSO Lampung Ahmad Yani (D660)
 *
 * ATURAN BISNIS RESMI:
 *   1. Total SPK Resmi = HANYA status VALID dan DO (PENDING = pipeline/O/S; CANCEL = terpisah).
 *   2. Outstanding Aktif = PENDING + VALID dari periode berjalan & periode sebelumnya (termasuk lintas tahun)
 *      sepanjang periode dapat diverifikasi.
 *   3. MSCP ACC = DO ACC / Total DO Kredit x 100% (CASH & leasing kosong tidak masuk denominator).
 *      Target MSCP ACC dapat dikonfigurasi (default BUSINESS_RULES.mscpTargetPct, bukan hardcode UI).
 *   4. Target SPK/DO & Hari Kerja yang belum ditetapkan (0 / kosong) direpresentasikan sebagai null
 *      ("Belum ditetapkan") dengan status 'unset' | 'partial' | 'complete'.
 *   5. SUMBER PROSPEK divalidasi terhadap daftar resmi Master_Data; nilai non-standar (termasuk pekerjaan)
 *      masuk bucket "PERLU VERIFIKASI" tanpa mengubah data mentah.
 *   6. Tahun transaksi yang tidak terverifikasi ditandai terpisah dan TIDAK diam-diam masuk periode terpilih.
 *   7. TGL_DO tidak pernah diasumsikan sama dengan TGL SPK.
 */
(function (global) {
  'use strict';

  const App = (global.App = global.App || {});
  const Config = App.Config || {};
  const Utils = App.Utils || {};

  const MONTHS = Config.MONTHS || [
    'JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI',
    'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER'
  ];
  const YEARS = Config.YEARS || ['2025', '2026', '2027', '2028', '2029', '2030'];
  const DROPDOWN_GROUPS = Config.DROPDOWN_GROUPS || [
    { key: 'tipe', label: 'Tipe Mobil' },
    { key: 'leasing', label: 'Leasing' },
    { key: 'sumberProspek', label: 'Sumber Prospek' },
    { key: 'cabang', label: 'Area / SSP' },
    { key: 'sf', label: 'Team / SF' }
  ];
  const DEMO_MODE = Boolean(Config.DEMO_MODE);
  const DEFAULT_RULES = {
    spkIncludeStatus: ['VALID', 'APPROVE', 'DO'],
    spkExcludeStatus: ['PENDING', 'CANCEL'],
    outstandingStatuses: ['PENDING', 'VALID', 'APPROVE'],
    doStatus: 'DO',
    pricingBasisStatus: 'DO',
    mscpDenominator: 'CREDIT',
    mscpTargetPct: 60,
    agingThresholdDays: 14,
    ...(Config.BUSINESS_RULES || {})
  };
  const DEFAULT_OFFICIAL_SOURCES = [
    'DATABASE', 'FB ADS', 'GOOGLE ADS', 'REFERENSI', 'RO', 'WALK IN', 'WEB', 'YT'
  ];

  const textValue = Utils.textValue || (v => (v === null || v === undefined ? '' : String(v).trim()));
  const upper = Utils.upper || (v => textValue(v).toUpperCase());
  const canonical = Utils.canonical || (v => upper(v).replace(/[^A-Z0-9]/g, ''));
  const nameKey = Utils.nameKey || (v => textValue(v).toLowerCase().replace(/\s+/g, ' '));
  const clone = Utils.clone || (v => JSON.parse(JSON.stringify(v)));
  const readValue = Utils.readValue || function (row, ...keys) {
    if (!row || typeof row !== 'object') return '';
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(row, key) && textValue(row[key]) !== '') return row[key];
      const match = Object.keys(row).find(k => k.toLowerCase() === key.toLowerCase());
      if (match && textValue(row[match]) !== '') return row[match];
    }
    return '';
  };
  const integerTarget = Utils.integerTarget || (v => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  });
  const ratio = Utils.ratio || ((part, total) => (total > 0 ? (part / total) * 100 : null));

  function normalizeArea(value) {
    const key = canonical(value);
    if (!key) return '';
    if (key.includes('TANJUNGBINTANG')) return 'TANJUNG BINTANG';
    if (key.includes('KALIANDA')) return 'KALIANDA';
    if (key.includes('NATAR')) return 'NATAR';
    if (key.includes('AYANI') || key.includes('AHMADYANI')) return 'A.YANI';
    return upper(value);
  }

  function areaMatches(value, filter) {
    if (!filter || upper(filter) === 'ALL') return true;
    return normalizeArea(value) === normalizeArea(filter);
  }

  function normalizeOptions(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const result = [];
    raw.forEach(item => {
      let value = item;
      if (item && typeof item === 'object') {
        value = item.value ?? item.nama ?? item.name ?? item.label ?? item.kode ?? item.id;
      }
      value = textValue(value);
      if (!value || seen.has(nameKey(value))) return;
      seen.add(nameKey(value));
      result.push(value);
    });
    return result;
  }

  function normalizeSales(list) {
    if (!Array.isArray(list)) throw new Error('salesList pada respons server bukan daftar.');
    return list.map(item => {
      if (!item || typeof item !== 'object') throw new Error('Salah satu data sales tidak valid.');
      return {
        nama: textValue(readValue(item, 'nama', 'namaSales', 'sales', 'NAMA_SALES')),
        team: textValue(readValue(item, 'team', 'sf', 'TEAM_SF')),
        grade: upper(readValue(item, 'grade', 'GRADE')),
        area: textValue(readValue(item, 'area', 'ssp', 'cabang', 'AREA_SSP')),
        npk: textValue(readValue(item, 'npk', 'NPK')),
        tglMasuk: textValue(readValue(item, 'tglMasuk', 'TGL_MASUK')),
        statusAktif: upper(readValue(item, 'statusAktif', 'STATUS_AKTIF')) || 'AKTIF',
        targetSpk: integerTarget(readValue(item, 'targetSpk', 'TARGET_SPK')),
        targetDo: integerTarget(readValue(item, 'targetDo', 'TARGET_DO')),
        komitmenDo: integerTarget(readValue(item, 'komitmenDo', 'KOMITMEN_DO'))
      };
    }).filter(sales => sales.nama || sales.npk);
  }

  function readMasterResponse(response) {
    if (!response || !response.master || typeof response.master !== 'object') {
      throw new Error('Data master tidak tersedia pada respons server.');
    }
    const dropdowns = {};
    for (const group of DROPDOWN_GROUPS) {
      if (!Array.isArray(response.master[group.key])) {
        throw new Error('Master "' + group.key + '" bukan daftar.');
      }
      dropdowns[group.key] = normalizeOptions(response.master[group.key]);
    }
    return {
      master: clone(response.master),
      salesList: normalizeSales(response.salesList),
      dropdowns
    };
  }

  function periodDefaults() {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit'
    }).formatToParts(new Date());
    const year = parts.find(item => item.type === 'year').value;
    const month = MONTHS[Number(parts.find(item => item.type === 'month').value) - 1];
    if (DEMO_MODE) return { month: 'DESEMBER', year: '2026' };
    if (!YEARS.includes(year)) return { month: 'JANUARI', year: '2026' };
    return { month, year };
  }

  function prettyMonth(month) {
    const raw = textValue(month);
    return raw ? raw.charAt(0).toLocaleUpperCase('id-ID') + raw.slice(1).toLocaleLowerCase('id-ID') : '—';
  }

  function shortMonth(month) {
    const p = prettyMonth(month);
    return p.length > 3 ? p.slice(0, 3) : p;
  }

  function monthToNum(monthName) {
    const idx = MONTHS.indexOf(upper(monthName));
    return idx >= 0 ? idx + 1 : 0;
  }

  function shiftPeriod(yearNum, monthNum, deltaMonths) {
    const total = (yearNum * 12 + (monthNum - 1)) + deltaMonths;
    const y = Math.floor(total / 12);
    const m = ((total % 12) + 12) % 12 + 1;
    return { year: String(y), yearNum: y, monthNum: m, month: MONTHS[m - 1] };
  }

  const PERIOD_PRESETS = {
    ALL: { label: 'Semua Bulan', months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    SEM1: { label: 'Semester 1 (Jan–Jun)', months: [1, 2, 3, 4, 5, 6] },
    SEM2: { label: 'Semester 2 (Jul–Des)', months: [7, 8, 9, 10, 11, 12] },
    Q1: { label: 'Q1 (Jan–Mar)', months: [1, 2, 3] },
    Q2: { label: 'Q2 (Apr–Jun)', months: [4, 5, 6] },
    Q3: { label: 'Q3 (Jul–Sep)', months: [7, 8, 9] },
    Q4: { label: 'Q4 (Okt–Des)', months: [10, 11, 12] }
  };

  function resolvePeriodSpec(monthFilter, yearFilter) {
    const mKey = upper(monthFilter || 'ALL');
    const yKey = upper(yearFilter || 'ALL');
    const isAllYears = !yKey || yKey === 'ALL';
    const preset = PERIOD_PRESETS[mKey];

    if (preset) {
      const yearLabel = isAllYears ? 'Semua Tahun' : yKey;
      return {
        monthKey: mKey,
        yearKey: isAllYears ? 'ALL' : yKey,
        isAllYears,
        isSingleMonth: false,
        months: preset.months.slice(),
        endMonthNum: preset.months[preset.months.length - 1],
        label: preset.label + ' · ' + yearLabel
      };
    }

    const mNum = monthToNum(mKey) || 1;
    const yearLabel = isAllYears ? 'Semua Tahun' : yKey;
    return {
      monthKey: MONTHS[mNum - 1],
      yearKey: isAllYears ? 'ALL' : yKey,
      isAllYears,
      isSingleMonth: true,
      months: [mNum],
      endMonthNum: mNum,
      label: prettyMonth(MONTHS[mNum - 1]) + ' ' + yearLabel
    };
  }

  function comparePeriod(yearA, monthA, yearB, monthB) {
    return (yearA * 12 + monthA) - (yearB * 12 + monthB);
  }

  function rowYear(row) {
    const explicit = textValue(readValue(row, 'tahun', 'year', 'tahunSpk', 'TAHUN'));
    const yearPattern = /(?:^|\D)(20\d{2})(?:\D|$)/;
    const matchExplicit = explicit.match(yearPattern);
    if (matchExplicit) return matchExplicit[1];
    const month = textValue(readValue(row, 'bulan', 'BULAN'));
    const matchMonth = month.match(yearPattern);
    if (matchMonth) return matchMonth[1];
    const date = textValue(readValue(row, 'tgl', 'tanggal', 'tglSpk', 'tanggalSpk', 'TGL'));
    const matchDate = date.match(yearPattern);
    if (matchDate) return matchDate[1];
    return '';
  }

  function rowMonth(row) {
    const value = upper(readValue(row, 'bulan', 'BULAN'));
    const named = MONTHS.find(month => value.includes(month));
    if (named) return named;
    const date = textValue(readValue(row, 'tgl', 'tanggal', 'tglSpk', 'tanggalSpk', 'TGL'));
    const iso = /^(\d{4})-(\d{1,2})-\d{1,2}/.exec(date);
    const dmy = /^\d{1,2}[/-](\d{1,2})(?:[/-]\d{2,4})?$/.exec(date);
    const monthNum = Number(iso ? iso[2] : dmy ? dmy[1] : 0);
    return MONTHS[monthNum - 1] || '';
  }

  function parseDateParts(rawDate, fallbackYearStr) {
    const str = textValue(rawDate);
    if (!str) return null;

    const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(str);
    if (iso) {
      const y = Number(iso[1]);
      const m = Number(iso[2]);
      const d = Number(iso[3]);
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return { year: y, month: m, day: d, dateUtc: Date.UTC(y, m - 1, d) };
      }
    }

    const dmy = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/.exec(str);
    if (dmy) {
      const d = Number(dmy[1]);
      const m = Number(dmy[2]);
      let y = dmy[3] ? Number(dmy[3]) : Number(fallbackYearStr || 0);
      if (y > 0 && y < 100) y += 2000;
      if (y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return { year: y, month: m, day: d, dateUtc: Date.UTC(y, m - 1, d) };
      }
    }
    return null;
  }

  function parseSpkDate(row) {
    const y = rowYear(row);
    if (!y) return null;
    return parseDateParts(readValue(row, 'tgl', 'tanggal', 'tglSpk', 'tanggalSpk', 'TGL'), y);
  }

  /**
   * Parsing tanggal realisasi DO (TGL_DO) secara eksplisit.
   * TIDAK PERNAH mengasumsikan tanggal DO = tanggal SPK!
   */
  function parseDoDate(row) {
    const raw = readValue(row, 'tglDo', 'TGL_DO', 'tanggalDo');
    if (!raw) return null;
    return parseDateParts(raw, rowYear(row));
  }

  function computeAgingDays(row, referenceDateUtc) {
    const spkDate = parseSpkDate(row);
    if (!spkDate) return null;
    const diff = Math.floor((referenceDateUtc - spkDate.dateUtc) / 86400000);
    return diff >= 0 ? diff : 0;
  }

  const salesOf = row => textValue(readValue(row, 'sales', 'namaSales', 'SALES'));
  const customerOf = row => textValue(readValue(row, 'namaCustomer', 'customer', 'nama', 'NAMA CUSTOMER'));
  const statusOf = row => upper(readValue(row, 'status', 'statusSpk', 'STATUS'));
  const typeOf = row => upper(readValue(row, 'tipe', 'tipeMobil', 'TIPE')) || 'TIDAK TERISI';
  const rawSourceOf = row => upper(readValue(row, 'sumberProspek', 'sumber', 'channel', 'SUMBER PROSPEK'));
  const leasingOf = row => textValue(readValue(row, 'leasing', 'LEASING'));

  /**
   * Validasi Sumber Prospek terhadap daftar resmi Master_Data.
   * Data non-standar (termasuk pekerjaan pelanggan) masuk kategori "PERLU VERIFIKASI"
   * tanpa mengubah data mentah.
   */
  function classifyProspectSource(row, officialSources) {
    const raw = rawSourceOf(row);
    if (!raw) return { label: 'TIDAK TERISI', status: 'empty', raw: '' };
    const allowed = new Set(
      (Array.isArray(officialSources) && officialSources.length ? officialSources : DEFAULT_OFFICIAL_SOURCES)
        .map(s => upper(s))
    );
    if (allowed.has(raw)) {
      return { label: raw, status: 'valid', raw };
    }
    return { label: 'PERLU VERIFIKASI', status: 'unverified', raw };
  }

  function sourceOf(row, officialSources) {
    return classifyProspectSource(row, officialSources).label;
  }

  /**
   * Menentukan identitas sales & area secara stabil:
   *   - Prioritas utama: snapshot Log_Sales_Bulanan / Master_Data berdasarkan nama persis (case-insensitive)
   *   - Tidak menebak kecocokan nama, team, area, atau cabang.
   */
  function rowArea(row, salesLookup) {
    const explicit = textValue(readValue(row, 'area', 'ssp', 'cabang', 'SSP / DSP / CABANG'));
    if (explicit) return normalizeArea(explicit);
    const sales = salesLookup.get(nameKey(salesOf(row)));
    if (sales && sales.area) return normalizeArea(sales.area);
    return '';
  }

  function rowTeam(row, salesLookup) {
    const sales = salesLookup.get(nameKey(salesOf(row)));
    if (sales && sales.team) return sales.team;
    return textValue(readValue(row, 'sf', 'team', 'SF'));
  }

  function classifyLeasing(row) {
    const metode = upper(readValue(row, 'metodeBayar', 'METODE_BAYAR'));
    const raw = upper(leasingOf(row));
    const code = canonical(raw);
    if (metode === 'CASH' || ['CASH', 'TUNAI', 'CASHTUNAI', 'TUNAICASH', 'CASHBUY', 'PEMBAYARANTUNAI'].includes(code)) {
      return 'cash';
    }
    if (!code || ['NA', 'NONE', 'BELUMDITENTUKAN', 'TIDAKTERISI', 'BELUMADA', 'PENDING', 'PILIHLEASING', 'NULL'].includes(code)) {
      return 'unknown';
    }
    if (
      code === 'ACC' ||
      code === 'ACCFINANCE' ||
      code === 'ASTRACREDITCOMPANIES' ||
      code === 'ACCLEASING' ||
      code === 'ACCASTRACREDITCOMPANIES' ||
      code.startsWith('ASTRACREDITCOMPANIES')
    ) {
      return 'acc';
    }
    return 'nonacc';
  }

  /**
   * Klasifikasi 4 kategori kendala resmi Outstanding:
   *   1. ready_do : VALID + (APPROVE / SIAP DO) + (READY / MATCHING) -> Prioritas Siap DO
   *   2. leasing  : Survey / pengajuan / analisa / verifikasi / menunggu kredit
   *   3. stock    : Inden / menunggu unit / alokasi / kosong
   *   4. other    : Dokumen / Follow-up lainnya
   */
  function bottleneck(row) {
    const st = statusOf(row);
    const process = upper(readValue(row, 'proses', 'PROSES'));
    const unit = upper(readValue(row, 'statusUnit', 'STATUS UNIT'));
    const stockText = unit + ' ' + process;

    const isApproved = st === 'APPROVE' || /\bAPPROV(?:E|ED)?\b|SIAP\s*DO|DISETUJUI|PO\s*TERBIT/.test(process);
    const isStockIssue =
      /INDEN[T]?|WAITING\s*(?:STOCK|UNIT|ALOKASI)|MENUNGGU\s*(?:UNIT|STOK|STOCK|ALOKASI)|KOSONG|BELUM\s*(?:READY|ALOKASI|TERSEDIA)|NOT\s*READY|STOK\s*HABIS/.test(stockText) &&
      !/INDEN\s*SELESAI/.test(stockText);
    const isUnitReady = !isStockIssue && /\bREADY(?:\s*STOCK)?\b|\bMATCHING\b|\bALOKASI\b/.test(unit);
    const isLeasingIssue =
      st !== 'APPROVE' &&
      /SURVE[YI]|PENGAJUAN|ANALI[ZS]A|VERIFIKASI|WAITING\s*(?:ACC|APPROV|CREDIT)|MENUNGGU.*(?:APPROV|KREDIT|ACC|LEASING)|IN\s*PROCESS|PROSES\s*(?:LEASING|KREDIT)|^LEASING$|^IN\s*ACC$|DOKUMEN|PENDING\s*(?:ACC|APPROV|KREDIT)/.test(process) &&
      !/SURVE[YI]\s*(?:SELESAI|DONE|LULUS)|APPROVED|DITERIMA|DISETUJUI|SUDAH\s*ACC/.test(process);

    const readyToDo = (st === 'APPROVE' || (st === 'VALID' && isApproved)) && isUnitReady;

    let category = 'other';
    let label = 'Dokumen / Follow-up';
    let badgeClass = 'badge-blue';
    if (readyToDo) {
      category = 'ready_do';
      label = 'Siap DO (Approve + Ready)';
      badgeClass = 'badge-green';
    } else if (isLeasingIssue && isStockIssue) {
      category = 'leasing';
      label = 'Leasing + Stok';
      badgeClass = 'badge-amber';
    } else if (isLeasingIssue) {
      category = 'leasing';
      label = /SURVE[YI]/.test(process) ? 'Verifikasi / Survey' : 'Kendala Leasing';
      badgeClass = 'badge-amber';
    } else if (isStockIssue) {
      category = 'stock';
      label = 'Inden / Stok';
      badgeClass = 'badge-slate';
    }

    return {
      category,
      label,
      badgeClass,
      readyToDo,
      leasing: isLeasingIssue,
      stock: isStockIssue,
      other: !readyToDo && !isLeasingIssue && !isStockIssue,
      process,
      unit
    };
  }

  function isOfficialSpkStatus(status, rules) {
    const cfg = { ...DEFAULT_RULES, ...(rules || {}) };
    const st = upper(status);
    if (Array.isArray(cfg.spkIncludeStatus) && cfg.spkIncludeStatus.length) {
      return cfg.spkIncludeStatus.map(upper).includes(st);
    }
    const excludeSet = new Set((cfg.spkExcludeStatus || ['PENDING', 'CANCEL']).map(upper));
    return Boolean(st) && !excludeSet.has(st);
  }

  function computeTargetSummary(salesList, key) {
    const totalCount = salesList.length;
    if (totalCount === 0) {
      return { total: null, configuredCount: 0, totalCount: 0, status: 'unset' };
    }
    let configuredCount = 0;
    let sum = 0;
    salesList.forEach(s => {
      const val = integerTarget(s[key]);
      if (val > 0) {
        configuredCount++;
        sum += val;
      }
    });
    if (configuredCount === 0) {
      return { total: null, configuredCount: 0, totalCount, status: 'unset' };
    }
    return {
      total: sum,
      configuredCount,
      totalCount,
      status: configuredCount < totalCount ? 'partial' : 'complete'
    };
  }

  function matchesAdvancedFilters(row, salesLookup, adv) {
    if (!adv) return true;
    if (adv.team && adv.team !== 'ALL' && upper(rowTeam(row, salesLookup)) !== upper(adv.team)) return false;
    if (adv.status && adv.status !== 'ALL' && statusOf(row) !== upper(adv.status)) return false;
    if (adv.tipe && adv.tipe !== 'ALL' && typeOf(row) !== upper(adv.tipe)) return false;
    if (adv.leasing && adv.leasing !== 'ALL' && upper(leasingOf(row)) !== upper(adv.leasing)) return false;
    return true;
  }

  function grouped(rows, keyFn, doStatus = 'DO') {
    const groups = new Map();
    rows.forEach(row => {
      const label = keyFn(row);
      if (!groups.has(label)) groups.set(label, { label, spk: 0, do: 0 });
      const item = groups.get(label);
      item.spk++;
      if (statusOf(row) === doStatus) item.do++;
    });
    return [...groups.values()];
  }

  function summarizeSinglePeriod(allRows, salesLookup, yearStr, monthStr, areaFilter, adv, cfg) {
    const doStatus = upper(cfg.doStatus || 'DO');
    const pricingBasis = upper(cfg.pricingBasisStatus || 'DO');
    const rows = allRows.filter(row => {
      const y = rowYear(row);
      const m = rowMonth(row);
      if (!y || !m) return false;
      if (y !== yearStr || m !== monthStr) return false;
      if (!areaMatches(rowArea(row, salesLookup), areaFilter)) return false;
      return matchesAdvancedFilters(row, salesLookup, adv);
    });

    const spkRows = rows.filter(r => isOfficialSpkStatus(statusOf(r), cfg));
    const doRows = rows.filter(r => statusOf(r) === doStatus);
    const pendingRows = rows.filter(r => statusOf(r) === 'PENDING');
    const validRows = rows.filter(r => statusOf(r) === 'VALID');
    const approveRows = rows.filter(r => statusOf(r) === 'APPROVE');
    const cancelRows = rows.filter(r => statusOf(r) === 'CANCEL');

    const pricingRows = pricingBasis === 'DO' ? doRows : spkRows;
    const pricing = { acc: 0, nonacc: 0, cash: 0, unknown: 0 };
    pricingRows.forEach(r => pricing[classifyLeasing(r)]++);
    const credit = pricing.acc + pricing.nonacc;
    const mscp = ratio(pricing.acc, credit);

    return {
      year: yearStr,
      month: monthStr,
      label: shortMonth(monthStr) + ' ' + yearStr,
      hasData: rows.length > 0,
      spk: spkRows.length,
      do: doRows.length,
      pending: pendingRows.length,
      valid: validRows.length,
      approve: approveRows.length,
      cancel: cancelRows.length,
      os: pendingRows.length + validRows.length + approveRows.length,
      mscp
    };
  }

  function calculateDashboard(allRows, salesList, filter, rules = DEFAULT_RULES, extra = {}) {
    const cfg = { ...DEFAULT_RULES, ...(rules || {}) };
    const doStatus = upper(cfg.doStatus || 'DO');
    const pricingBasis = upper(cfg.pricingBasisStatus || 'DO');
    const mscpTargetPct = Number.isFinite(Number(cfg.mscpTargetPct)) ? Number(cfg.mscpTargetPct) : 60;
    const agingThreshold = Number.isFinite(Number(cfg.agingThresholdDays)) ? Number(cfg.agingThresholdDays) : 14;
    const officialSources = extra.officialSources || DEFAULT_OFFICIAL_SOURCES;
    const adv = filter.advanced || null;

    const periodSpec = resolvePeriodSpec(filter.month, filter.year);
    const allowedMonthSet = new Set(periodSpec.months);
    const isSinglePeriod = periodSpec.isSingleMonth && !periodSpec.isAllYears;
    const selectedYearNum = periodSpec.isAllYears ? 0 : Number(periodSpec.yearKey);
    const selectedMonthNum = periodSpec.endMonthNum;
    const salesLookup = new Map(salesList.map(sales => [nameKey(sales.nama), sales]));

    // 1. Pisahkan baris yang tahun transaksinya tidak terverifikasi (TIDAK diam-diam masuk periode terpilih)
    const unverifiedYearRows = allRows.filter(row => {
      if (rowYear(row)) return false;
      const mNum = monthToNum(rowMonth(row));
      if (mNum && !allowedMonthSet.has(mNum)) return false;
      if (!areaMatches(rowArea(row, salesLookup), filter.area)) return false;
      return matchesAdvancedFilters(row, salesLookup, adv);
    });

    // 2. Baris transaksi terverifikasi pada periode terpilih (mendukung Bulan, Q1-Q4, Semester 1-2, Semua Bulan & Semua Tahun)
    const rows = allRows.filter(row => {
      const y = rowYear(row);
      const mNum = monthToNum(rowMonth(row));
      if (!y || !mNum) return false;
      if (!periodSpec.isAllYears && y !== periodSpec.yearKey) return false;
      if (!allowedMonthSet.has(mNum)) return false;
      if (!areaMatches(rowArea(row, salesLookup), filter.area)) return false;
      return matchesAdvancedFilters(row, salesLookup, adv);
    });

    // 3. SPK Resmi = HANYA VALID + APPROVE + DO (PENDING = pipeline/O/S; CANCEL = terpisah)
    const spkRows = rows.filter(row => isOfficialSpkStatus(statusOf(row), cfg));
    const doRows = rows.filter(row => statusOf(row) === doStatus);
    const pendingRows = rows.filter(row => statusOf(row) === 'PENDING');
    const validRows = rows.filter(row => statusOf(row) === 'VALID');
    const approveRows = rows.filter(row => statusOf(row) === 'APPROVE');
    const cancelRows = rows.filter(row => statusOf(row) === 'CANCEL');
    const osStatusSet = new Set((cfg.outstandingStatuses || ['PENDING', 'VALID', 'APPROVE']).map(upper));

    // 4. Target dari Log_Sales_Bulanan / salesList (status: unset | partial | complete)
    const activeSales = salesList.filter(sales => {
      if (upper(sales.statusAktif || 'AKTIF') === 'NONAKTIF') return false;
      if (!areaMatches(sales.area, filter.area)) return false;
      if (adv && adv.team && adv.team !== 'ALL' && upper(sales.team) !== upper(adv.team)) return false;
      return true;
    });
    const spkTargetInfo = isSinglePeriod
      ? computeTargetSummary(activeSales, 'targetSpk')
      : { total: null, configuredCount: 0, totalCount: activeSales.length, status: 'range' };
    const doTargetInfo = isSinglePeriod
      ? computeTargetSummary(activeSales, 'targetDo')
      : { total: null, configuredCount: 0, totalCount: activeSales.length, status: 'range' };

    // 5. Hari kerja dari Log_Periode (0 / kosong => null = "Belum ditetapkan")
    const rawHariKerja = (isSinglePeriod && extra.logPeriode) ? integerTarget(extra.logPeriode.HARI_KERJA) : 0;
    const hariKerja = rawHariKerja > 0 ? rawHariKerja : null;

    // 6. Active Outstanding = PENDING + VALID + APPROVE dari periode berjalan & periode sebelumnya (termasuk lintas tahun)
    const nowParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(extra.referenceDate ? new Date(extra.referenceDate) : new Date());
    const refYear = Number(nowParts.find(p => p.type === 'year').value);
    const refMonth = Number(nowParts.find(p => p.type === 'month').value);
    const refDay = Number(nowParts.find(p => p.type === 'day').value);

    const isSelectedPastMonth = !periodSpec.isAllYears && comparePeriod(selectedYearNum, selectedMonthNum, refYear, refMonth) < 0;
    const daysInSelectedMonth = periodSpec.isAllYears
      ? 31
      : new Date(Date.UTC(selectedYearNum, selectedMonthNum, 0)).getUTCDate();
    const agingRefUtc = isSelectedPastMonth
      ? Date.UTC(selectedYearNum, selectedMonthNum - 1, daysInSelectedMonth)
      : Date.UTC(refYear, refMonth - 1, refDay);

    const outstandingItems = allRows
      .filter(row => {
        const st = statusOf(row);
        if (!osStatusSet.has(st)) return false;
        const y = Number(rowYear(row));
        const m = monthToNum(rowMonth(row));
        if (!y || !m) return false;
        if (periodSpec.isAllYears) {
          if (!allowedMonthSet.has(m)) return false;
        } else if (comparePeriod(y, m, selectedYearNum, selectedMonthNum) > 0) {
          return false;
        }
        if (!areaMatches(rowArea(row, salesLookup), filter.area)) return false;
        return matchesAdvancedFilters(row, salesLookup, adv);
      })
      .map(row => {
        const y = Number(rowYear(row));
        const m = monthToNum(rowMonth(row));
        const isCarryOver = !periodSpec.isAllYears && (
          y < selectedYearNum || (y === selectedYearNum && !allowedMonthSet.has(m))
        );
        const agingDays = computeAgingDays(row, agingRefUtc);
        return {
          row,
          isCarryOver,
          agingDays,
          isAged: agingDays !== null && agingDays > agingThreshold,
          ...bottleneck(row)
        };
      })
      .sort((a, b) =>
        Number(b.readyToDo) - Number(a.readyToDo) ||
        (b.agingDays ?? -1) - (a.agingDays ?? -1) ||
        Number(b.isCarryOver) - Number(a.isCarryOver)
      );

    const osValidCount = outstandingItems.filter(i => statusOf(i.row) === 'VALID').length;
    const osApproveCount = outstandingItems.filter(i => statusOf(i.row) === 'APPROVE').length;
    const osPendingCount = outstandingItems.filter(i => statusOf(i.row) === 'PENDING').length;
    const osCarryOverCount = outstandingItems.filter(i => i.isCarryOver).length;

    const agingBuckets = {
      d0_7: outstandingItems.filter(i => i.agingDays !== null && i.agingDays <= 7).length,
      d8_14: outstandingItems.filter(i => i.agingDays !== null && i.agingDays >= 8 && i.agingDays <= 14).length,
      d15_30: outstandingItems.filter(i => i.agingDays !== null && i.agingDays >= 15 && i.agingDays <= 30).length,
      d31_plus: outstandingItems.filter(i => i.agingDays !== null && i.agingDays > 30).length,
      unknown: outstandingItems.filter(i => i.agingDays === null).length
    };

    const radar = {
      total: outstandingItems.length,
      valid: osValidCount,
      approve: osApproveCount,
      pending: osPendingCount,
      carryOver: osCarryOverCount,
      currentMonth: outstandingItems.length - osCarryOverCount,
      readyToDo: outstandingItems.filter(i => i.readyToDo).length,
      aged: outstandingItems.filter(i => i.isAged).length,
      leasing: outstandingItems.filter(i => !i.readyToDo && i.leasing).length,
      stock: outstandingItems.filter(i => !i.readyToDo && i.stock).length,
      other: outstandingItems.filter(i => i.other).length,
      agingThreshold,
      agingBuckets,
      historicalSnapshotNote: isSelectedPastMonth
        ? 'Outstanding menampilkan status transaksi terkini (bukan snapshot akhir bulan historis).'
        : '',
      items: outstandingItems
    };

    const statusDistribution = [
      { key: 'DO', label: 'DO', count: doRows.length, pct: ratio(doRows.length, rows.length) },
      { key: 'APPROVE', label: 'APPROVE', count: approveRows.length, pct: ratio(approveRows.length, rows.length) },
      { key: 'VALID', label: 'VALID', count: validRows.length, pct: ratio(validRows.length, rows.length) },
      { key: 'PENDING', label: 'PENDING', count: pendingRows.length, pct: ratio(pendingRows.length, rows.length) },
      { key: 'CANCEL', label: 'CANCEL', count: cancelRows.length, pct: ratio(cancelRows.length, rows.length) }
    ];

    // 7. Totals & KPI Sekunder
    const totals = {
      spk: spkRows.length,
      do: doRows.length,
      pending: pendingRows.length,
      valid: validRows.length,
      approve: approveRows.length,
      cancel: cancelRows.length,
      os: outstandingItems.length,
      osValid: osValidCount,
      osApprove: osApproveCount,
      osPending: osPendingCount,
      osCarryOver: osCarryOverCount,
      targetSpk: spkTargetInfo.total,
      targetDo: doTargetInfo.total,
      targetSpkStatus: spkTargetInfo.status,
      targetDoStatus: doTargetInfo.status,
      targetSpkConfigured: spkTargetInfo.configuredCount,
      targetDoConfigured: doTargetInfo.configuredCount,
      targetSalesTotal: activeSales.length,
      spkAch: spkTargetInfo.total ? ratio(spkRows.length, spkTargetInfo.total) : null,
      doAch: doTargetInfo.total ? ratio(doRows.length, doTargetInfo.total) : null,
      gapDo: doTargetInfo.total !== null ? Math.max(0, doTargetInfo.total - doRows.length) : null,
      conversion: ratio(doRows.length, spkRows.length),
      hariKerja,
      productivityPerDay: hariKerja ? doRows.length / hariKerja : null
    };

    // 8. Leasing & MSCP ACC (DO ACC / Total DO Kredit x 100%, CASH excluded)
    const pricingRows = pricingBasis === 'DO' ? doRows : spkRows;
    const pricing = { acc: 0, nonacc: 0, cash: 0, unknown: 0, basis: pricingBasis, targetPct: mscpTargetPct };
    const leasingBreakdownMap = new Map();
    const leasingByTeamMap = new Map();
    const leasingByAreaMap = new Map();
    pricingRows.forEach(row => {
      const cls = classifyLeasing(row);
      pricing[cls]++;
      const lName = upper(leasingOf(row)) || 'TIDAK TERISI';
      if (!leasingBreakdownMap.has(lName)) leasingBreakdownMap.set(lName, { label: lName, cls, count: 0 });
      leasingBreakdownMap.get(lName).count++;

      const tName = textValue(rowTeam(row, salesLookup)) || 'Tanpa Tim';
      if (!leasingByTeamMap.has(tName)) leasingByTeamMap.set(tName, { label: tName, acc: 0, nonacc: 0, cash: 0, unknown: 0 });
      leasingByTeamMap.get(tName)[cls]++;

      const aName = rowArea(row, salesLookup) || 'LAINNYA';
      if (!leasingByAreaMap.has(aName)) leasingByAreaMap.set(aName, { label: aName, acc: 0, nonacc: 0, cash: 0, unknown: 0 });
      leasingByAreaMap.get(aName)[cls]++;
    });
    pricing.credit = pricing.acc + pricing.nonacc;
    pricing.known = pricing.credit + pricing.cash;
    pricing.mscp = ratio(pricing.acc, pricing.credit);
    pricing.gapPp = (pricing.mscp !== null && mscpTargetPct > 0) ? (pricing.mscp - mscpTargetPct) : null;
    // Tambahan DO ACC murni agar MSCP ACC mencapai targetPct (jika saat ini di bawah target)
    if (pricing.credit > 0 && mscpTargetPct > 0 && mscpTargetPct < 100 && pricing.mscp !== null && pricing.mscp < mscpTargetPct) {
      const tRatio = mscpTargetPct / 100;
      pricing.neededAccDo = Math.max(1, Math.ceil((tRatio * pricing.credit - pricing.acc) / (1 - tRatio)));
    } else {
      pricing.neededAccDo = 0;
    }
    pricing.breakdown = [...leasingBreakdownMap.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'id'));
    const finalizeMscpGroup = map => [...map.values()].map(g => {
      const credit = g.acc + g.nonacc;
      return { ...g, credit, total: credit + g.cash + g.unknown, mscp: ratio(g.acc, credit) };
    }).sort((a, b) => (b.mscp ?? -1) - (a.mscp ?? -1) || b.credit - a.credit || a.label.localeCompare(b.label, 'id'));
    pricing.byTeam = finalizeMscpGroup(leasingByTeamMap);
    pricing.byArea = finalizeMscpGroup(leasingByAreaMap);

    // 9. Performa Sales, Tim SPV, 4 Area D660, & Grade
    const peopleMap = new Map();
    activeSales.forEach(sales => {
      peopleMap.set(nameKey(sales.nama), {
        ...sales,
        spk: 0,
        do: 0,
        pending: 0,
        os: 0,
        inMaster: true
      });
    });

    rows.forEach(row => {
      const name = salesOf(row) || 'Tidak terisi';
      const key = nameKey(name);
      if (!peopleMap.has(key)) {
        peopleMap.set(key, {
          nama: name,
          team: textValue(readValue(row, 'sf', 'team', 'SF')) || 'Tanpa Tim',
          area: rowArea(row, salesLookup),
          grade: '',
          targetSpk: 0,
          targetDo: 0,
          komitmenDo: 0,
          spk: 0,
          do: 0,
          pending: 0,
          os: 0,
          inMaster: false
        });
      }
      const item = peopleMap.get(key);
      const st = statusOf(row);
      if (isOfficialSpkStatus(st, cfg)) item.spk++;
      if (st === doStatus) item.do++;
      if (st === 'PENDING') item.pending++;
    });

    // Hitung Outstanding Aktif (termasuk carry-over) per sales
    outstandingItems.forEach(oItem => {
      const name = salesOf(oItem.row) || 'Tidak terisi';
      const key = nameKey(name);
      if (peopleMap.has(key)) {
        peopleMap.get(key).os++;
      }
    });

    const people = [...peopleMap.values()].map(item => ({
      ...item,
      targetDoDisplay: item.targetDo > 0 ? item.targetDo : null,
      ach: item.targetDo > 0 ? ratio(item.do, item.targetDo) : null,
      gapDo: item.targetDo > 0 ? Math.max(0, item.targetDo - item.do) : null,
      conversion: ratio(item.do, item.spk),
      risk: item.inMaster && item.targetDo > 0 && (item.do === 0 || item.do / item.targetDo < 0.5)
    }));

    const teamMap = new Map();
    people.forEach(p => {
      const tName = textValue(p.team) || 'Tanpa Tim';
      const tKey = nameKey(tName);
      if (!teamMap.has(tKey)) {
        teamMap.set(tKey, {
          team: tName,
          salesCount: 0,
          spk: 0,
          do: 0,
          os: 0,
          targetSpk: 0,
          targetDo: 0,
          configuredDoCount: 0
        });
      }
      const t = teamMap.get(tKey);
      t.salesCount++;
      t.spk += p.spk;
      t.do += p.do;
      t.os += p.os;
      t.targetSpk += integerTarget(p.targetSpk);
      if (integerTarget(p.targetDo) > 0) {
        t.targetDo += integerTarget(p.targetDo);
        t.configuredDoCount++;
      }
    });

    const teams = [...teamMap.values()]
      .map(t => ({
        ...t,
        targetDoDisplay: t.configuredDoCount > 0 ? t.targetDo : null,
        targetStatus: t.configuredDoCount === 0 ? 'unset' : (t.configuredDoCount < t.salesCount ? 'partial' : 'complete'),
        ach: t.configuredDoCount > 0 ? ratio(t.do, t.targetDo) : null,
        conversion: ratio(t.do, t.spk)
      }))
      .sort((a, b) => b.do - a.do || b.spk - a.spk || a.team.localeCompare(b.team, 'id'));

    // Performa 4 Area D660 (A.YANI, NATAR, KALIANDA, TANJUNG BINTANG)
    const OFFICIAL_AREAS = ['A.YANI', 'NATAR', 'KALIANDA', 'TANJUNG BINTANG'];
    const areaMap = new Map(OFFICIAL_AREAS.map(a => [a, {
      area: a, salesCount: 0, spk: 0, do: 0, os: 0, targetDo: 0, configuredDoCount: 0, acc: 0, credit: 0
    }]));
    activeSales.forEach(s => {
      const a = normalizeArea(s.area);
      if (!a) return;
      if (!areaMap.has(a)) areaMap.set(a, { area: a, salesCount: 0, spk: 0, do: 0, os: 0, targetDo: 0, configuredDoCount: 0, acc: 0, credit: 0 });
      const entry = areaMap.get(a);
      entry.salesCount++;
      if (integerTarget(s.targetDo) > 0) {
        entry.targetDo += integerTarget(s.targetDo);
        entry.configuredDoCount++;
      }
    });
    spkRows.forEach(r => {
      const a = rowArea(r, salesLookup);
      if (!a) return;
      if (!areaMap.has(a)) areaMap.set(a, { area: a, salesCount: 0, spk: 0, do: 0, os: 0, targetDo: 0, configuredDoCount: 0, acc: 0, credit: 0 });
      areaMap.get(a).spk++;
    });
    doRows.forEach(r => {
      const a = rowArea(r, salesLookup);
      if (!a) return;
      if (!areaMap.has(a)) areaMap.set(a, { area: a, salesCount: 0, spk: 0, do: 0, os: 0, targetDo: 0, configuredDoCount: 0, acc: 0, credit: 0 });
      const entry = areaMap.get(a);
      entry.do++;
      const cls = classifyLeasing(r);
      if (cls === 'acc') { entry.acc++; entry.credit++; }
      else if (cls === 'nonacc') { entry.credit++; }
    });
    outstandingItems.forEach(o => {
      const a = rowArea(o.row, salesLookup);
      if (!a || !areaMap.has(a)) return;
      areaMap.get(a).os++;
    });
    const areas = [...areaMap.values()].map(a => ({
      ...a,
      targetDoDisplay: a.configuredDoCount > 0 ? a.targetDo : null,
      ach: a.configuredDoCount > 0 ? ratio(a.do, a.targetDo) : null,
      conversion: ratio(a.do, a.spk),
      mscp: ratio(a.acc, a.credit)
    }));

    // Performa berdasarkan Grade (C3, S3, S2, S1, S0)
    const gradeOrder = ['C3', 'S3', 'S2', 'S1', 'S0'];
    const gradeMap = new Map();
    people.filter(p => p.inMaster).forEach(p => {
      const g = upper(p.grade) || 'LAINNYA';
      if (!gradeMap.has(g)) gradeMap.set(g, { grade: g, salesCount: 0, spk: 0, do: 0, targetDo: 0, configuredDoCount: 0 });
      const entry = gradeMap.get(g);
      entry.salesCount++;
      entry.spk += p.spk;
      entry.do += p.do;
      if (integerTarget(p.targetDo) > 0) {
        entry.targetDo += integerTarget(p.targetDo);
        entry.configuredDoCount++;
      }
    });
    const grades = [...gradeMap.values()]
      .map(g => ({
        ...g,
        avgDoPerSales: g.salesCount > 0 ? g.do / g.salesCount : 0,
        conversion: ratio(g.do, g.spk),
        ach: g.configuredDoCount > 0 ? ratio(g.do, g.targetDo) : null
      }))
      .sort((a, b) => {
        const ia = gradeOrder.indexOf(a.grade);
        const ib = gradeOrder.indexOf(b.grade);
        if (ia >= 0 && ib >= 0) return ia - ib;
        if (ia >= 0) return -1;
        if (ib >= 0) return 1;
        return a.grade.localeCompare(b.grade, 'id');
      });

    // 10. Produk & Sumber Prospek (validasi terhadap daftar resmi Master_Data)
    const product = grouped(spkRows, typeOf, doStatus).sort((a, b) => b.spk - a.spk || b.do - a.do || a.label.localeCompare(b.label, 'id'));

    const sourceMap = new Map();
    const unverifiedSourceRows = [];
    spkRows.forEach(row => {
      const cls = classifyProspectSource(row, officialSources);
      if (cls.status === 'unverified') unverifiedSourceRows.push(row);
      if (!sourceMap.has(cls.label)) sourceMap.set(cls.label, { label: cls.label, status: cls.status, spk: 0, do: 0 });
      const entry = sourceMap.get(cls.label);
      entry.spk++;
      if (statusOf(row) === doStatus) entry.do++;
    });
    const sources = [...sourceMap.values()].sort((a, b) => b.do - a.do || b.spk - a.spk || a.label.localeCompare(b.label, 'id'));

    // 11. Grafik Kumulatif (Harian untuk 1 bulan; Bulanan untuk Q1-Q4/Semester/Semua Bulan; Tahunan untuk Semua Tahun)
    let cumulative;
    if (isSinglePeriod) {
      const dailySpk = new Array(daysInSelectedMonth).fill(0);
      const dailyDo = new Array(daysInSelectedMonth).fill(0);
      let validSpkDateCount = 0;
      let validDoDateCount = 0;

      spkRows.forEach(row => {
        const d = parseSpkDate(row);
        if (d && d.year === selectedYearNum && d.month === selectedMonthNum && d.day >= 1 && d.day <= daysInSelectedMonth) {
          dailySpk[d.day - 1]++;
          validSpkDateCount++;
        }
      });
      doRows.forEach(row => {
        const d = parseDoDate(row);
        if (d && d.year === selectedYearNum && d.month === selectedMonthNum && d.day >= 1 && d.day <= daysInSelectedMonth) {
          dailyDo[d.day - 1]++;
          validDoDateCount++;
        }
      });

      const cumSpk = [];
      const cumDo = [];
      const cumTargetDo = [];
      let runSpk = 0;
      let runDo = 0;
      for (let i = 0; i < daysInSelectedMonth; i++) {
        runSpk += dailySpk[i];
        runDo += dailyDo[i];
        cumSpk.push(runSpk);
        cumDo.push(runDo);
        cumTargetDo.push(totals.targetDo !== null ? Math.round((totals.targetDo * (i + 1) / daysInSelectedMonth) * 10) / 10 : null);
      }

      cumulative = {
        mode: 'daily',
        days: Array.from({ length: daysInSelectedMonth }, (_, i) => i + 1),
        spk: cumSpk,
        do: validDoDateCount > 0 ? cumDo : null,
        targetDo: totals.targetDo !== null ? cumTargetDo : null,
        hasValidSpkDates: validSpkDateCount > 0,
        hasValidDoDates: validDoDateCount > 0,
        validDoDateCount,
        doDateNote: validDoDateCount === 0 && doRows.length > 0
          ? 'Kurva kumulatif DO harian belum ditampilkan karena kolom TGL_DO belum tersedia/terisi (tanggal DO tidak diasumsikan sama dengan tanggal SPK).'
          : ''
      };
    } else if (!periodSpec.isAllYears) {
      // Multi-bulan dalam 1 tahun (Q1-Q4, Semester 1-2, Semua Bulan) -> kumulatif per bulan
      const labels = periodSpec.months.map(m => shortMonth(MONTHS[m - 1]));
      const mSpk = periodSpec.months.map(m => spkRows.filter(r => monthToNum(rowMonth(r)) === m).length);
      const mDo = periodSpec.months.map(m => doRows.filter(r => monthToNum(rowMonth(r)) === m).length);
      const cumSpk = [];
      const cumDo = [];
      let rs = 0;
      let rd = 0;
      for (let i = 0; i < periodSpec.months.length; i++) {
        rs += mSpk[i];
        rd += mDo[i];
        cumSpk.push(rs);
        cumDo.push(rd);
      }
      cumulative = {
        mode: 'monthly',
        days: labels,
        spk: cumSpk,
        do: cumDo,
        targetDo: null,
        hasValidSpkDates: spkRows.length > 0,
        hasValidDoDates: doRows.length > 0,
        validDoDateCount: doRows.length,
        doDateNote: 'Menampilkan tren kumulatif bulanan untuk ' + periodSpec.label + '.'
      };
    } else {
      // Semua Tahun -> kumulatif per tahun terverifikasi
      const yearSet = [...new Set(rows.map(r => rowYear(r)).filter(Boolean))].sort();
      const cumSpk = [];
      const cumDo = [];
      let rs = 0;
      let rd = 0;
      yearSet.forEach(yr => {
        rs += spkRows.filter(r => rowYear(r) === yr).length;
        rd += doRows.filter(r => rowYear(r) === yr).length;
        cumSpk.push(rs);
        cumDo.push(rd);
      });
      cumulative = {
        mode: 'yearly',
        days: yearSet,
        spk: cumSpk,
        do: cumDo,
        targetDo: null,
        hasValidSpkDates: spkRows.length > 0,
        hasValidDoDates: doRows.length > 0,
        validDoDateCount: doRows.length,
        doDateNote: 'Menampilkan akumulasi lintas tahun terverifikasi (' + periodSpec.label + ').'
      };
    }

    // 12. Perbandingan N-2, N-1, N sesuai data terverifikasi (khusus filter 1 bulan)
    let comparison;
    if (isSinglePeriod) {
      const pN2 = shiftPeriod(selectedYearNum, selectedMonthNum, -2);
      const pN1 = shiftPeriod(selectedYearNum, selectedMonthNum, -1);
      const sumN2 = summarizeSinglePeriod(allRows, salesLookup, pN2.year, pN2.month, filter.area, adv, cfg);
      const sumN1 = summarizeSinglePeriod(allRows, salesLookup, pN1.year, pN1.month, filter.area, adv, cfg);
      const sumN = {
        year: periodSpec.yearKey,
        month: periodSpec.monthKey,
        label: shortMonth(periodSpec.monthKey) + ' ' + periodSpec.yearKey,
        hasData: rows.length > 0,
        spk: totals.spk,
        do: totals.do,
        pending: totals.pending,
        valid: totals.valid,
        cancel: totals.cancel,
        os: totals.os,
        mscp: pricing.mscp
      };

      const pctChange = (curr, prev) => (prev > 0 ? ((curr - prev) / prev) * 100 : null);
      comparison = {
        periods: [sumN2, sumN1, sumN],
        prevLabel: sumN1.label,
        hasPrevData: sumN1.hasData,
        spkDeltaPct: sumN1.hasData ? pctChange(sumN.spk, sumN1.spk) : null,
        doDeltaPct: sumN1.hasData ? pctChange(sumN.do, sumN1.do) : null,
        osDeltaPct: sumN1.hasData ? pctChange(sumN.os, sumN1.os) : null,
        mscpDeltaPp: (sumN1.hasData && sumN.mscp !== null && sumN1.mscp !== null) ? (sumN.mscp - sumN1.mscp) : null
      };
    } else {
      comparison = {
        periods: [],
        prevLabel: '',
        hasPrevData: false,
        spkDeltaPct: null,
        doDeltaPct: null,
        osDeltaPct: null,
        mscpDeltaPp: null
      };
    }

    // 13. Smart Insight Deterministik (menghitung transaksi UNIK berdasarkan ID_SPK — tidak double-count)
    const uniqueFollowUpIds = new Set();
    radar.items.forEach(item => {
      if (item.readyToDo || item.isAged || item.leasing || item.stock) {
        const uid = textValue(readValue(item.row, 'idSpk', 'id')) || (customerOf(item.row) + '|' + salesOf(item.row) + '|' + readValue(item.row, 'tgl'));
        uniqueFollowUpIds.add(uid);
      }
    });
    radar.uniquePriorityCount = uniqueFollowUpIds.size;

    // Hari kerja berjalan (estimasi hanya pada bulan berjalan berdasar tanggal hari ini vs total hari bulan)
    const isCurrentMonth = selectedYearNum === refYear && selectedMonthNum === refMonth;
    const elapsedWorkDays = (hariKerja && isCurrentMonth)
      ? Math.max(1, Math.min(hariKerja, Math.round((refDay / daysInSelectedMonth) * hariKerja)))
      : hariKerja;
    totals.elapsedWorkDays = elapsedWorkDays;
    totals.productivityPerDay = elapsedWorkDays ? doRows.length / elapsedWorkDays : null;

    const insights = [];
    const recommendations = [];

    if (radar.readyToDo > 0) {
      insights.push(radar.readyToDo + ' SPK siap DO (Approve + Ready)');
      recommendations.push({
        priority: 'high',
        title: 'Akselerasi ' + radar.readyToDo + ' unit siap DO',
        detail: 'Transaksi sudah APPROVE dan unit READY STOCK — segera koordinasi jadwal BAST & pelunasan DP untuk langsung mendongkrak realisasi DO.',
        actionLabel: 'Lihat ' + radar.readyToDo + ' SPK',
        drillKey: 'ready_do'
      });
    }
    if (radar.aged > 0) {
      recommendations.push({
        priority: 'high',
        title: 'Tindak lanjuti ' + radar.aged + ' O/S aging > ' + radar.agingThreshold + ' hari',
        detail: 'Risiko pembatalan meningkat pada SPK lama. Review kendala bersama SPV terkait.',
        actionLabel: 'Periksa Aging',
        drillKey: 'aged'
      });
    }
    if (radar.uniquePriorityCount > 0) {
      insights.push(radar.uniquePriorityCount + ' transaksi unik perlu tindak lanjut');
    }
    if (totals.gapDo !== null && totals.gapDo > 0) {
      insights.push('Gap ' + totals.gapDo + ' DO menuju target');
      if (radar.readyToDo >= totals.gapDo) {
        recommendations.push({
          priority: 'medium',
          title: 'Gap ' + totals.gapDo + ' DO dapat ditutup dari pipeline Siap DO',
          detail: 'Tersedia ' + radar.readyToDo + ' unit Approve + Ready yang cukup untuk menutup sisa gap target DO periode ini.',
          actionLabel: 'Lihat Pipeline',
          drillKey: 'ready_do'
        });
      }
    } else if (totals.targetDoStatus === 'unset' && isSinglePeriod) {
      insights.push('Target DO periode ini belum ditetapkan');
      recommendations.push({
        priority: 'info',
        title: 'Lengkapi Target Sales & Hari Kerja periode ini',
        detail: 'Target bulanan belum tersedia di Log_Sales_Bulanan sehingga pencapaian dan gap DO belum dapat dihitung.',
        actionLabel: 'Input Log Bulanan',
        gotoView: 'logs'
      });
    } else if (totals.targetDoStatus === 'partial') {
      insights.push('Target DO baru terisi sebagian (' + totals.targetDoConfigured + '/' + totals.targetSalesTotal + ' sales)');
    }
    if (pricing.mscp !== null && pricing.mscp < mscpTargetPct) {
      insights.push('MSCP ACC (' + pricing.mscp.toFixed(1) + '%) di bawah target ' + mscpTargetPct + '%');
      recommendations.push({
        priority: 'medium',
        title: 'MSCP ACC ' + pricing.mscp.toFixed(1) + '% (butuh +' + pricing.neededAccDo + ' DO ACC)',
        detail: 'Diperlukan minimal ' + pricing.neededAccDo + ' tambahan DO kredit melalui ACC untuk mencapai target ' + mscpTargetPct + '%.',
        actionLabel: 'Analisis Leasing',
        gotoView: 'leasing'
      });
    }
    const zeroDo = people.filter(item => item.inMaster && item.do === 0);
    if (zeroDo.length > 0 && activeSales.length > 0 && rows.length > 0) {
      recommendations.push({
        priority: 'medium',
        title: zeroDo.length + ' dari ' + activeSales.length + ' sales aktif belum mencatatkan DO',
        detail: 'Lakukan coaching terarah bersama SPV pada sales tanpa DO yang memiliki prospek/outstanding.',
        actionLabel: 'Lihat Performa Sales',
        gotoView: 'sales'
      });
    }
    if (unverifiedSourceRows.length > 0) {
      insights.push(unverifiedSourceRows.length + ' SPK memiliki Sumber Prospek perlu verifikasi');
    }
    if (unverifiedYearRows.length > 0) {
      insights.push(unverifiedYearRows.length + ' SPK bertahun tidak terverifikasi dikecualikan');
    }

    // 14. Ringkasan Market Polreg (anti double-counting: TOTAL_ALL dipisah dari baris rinci)
    const rawMarket = (extra.logs && Array.isArray(extra.logs.market)) ? extra.logs.market : [];
    const totalAllRow = rawMarket.find(m => upper(m.TIPE_MOBIL) === 'TOTAL_ALL') || null;
    const detailMarketRows = rawMarket.filter(m => upper(m.TIPE_MOBIL) !== 'TOTAL_ALL');
    const daihatsuDetailRows = detailMarketRows.filter(m => upper(m.TIPE_MOBIL) !== 'NON-DAIHATSU');
    const marketTotal = totalAllRow && totalAllRow.TOTAL_MARKET !== ''
      ? Number(totalAllRow.TOTAL_MARKET)
      : (detailMarketRows.length ? detailMarketRows.reduce((s, r) => s + Number(r.TOTAL_MARKET || 0), 0) : null);
    const marketDaihatsu = totalAllRow && totalAllRow.MARKET_DAIHATSU !== ''
      ? Number(totalAllRow.MARKET_DAIHATSU)
      : (daihatsuDetailRows.length ? daihatsuDetailRows.reduce((s, r) => s + Number(r.MARKET_DAIHATSU || 0), 0) : null);
    const marketSummary = {
      hasData: rawMarket.length > 0,
      totalMarket: marketTotal,
      marketDaihatsu: marketDaihatsu,
      marketShare: (marketTotal > 0 && marketDaihatsu !== null) ? (marketDaihatsu / marketTotal) * 100 : null,
      rank: totalAllRow && totalAllRow.RANK !== '' ? Number(totalAllRow.RANK) : null,
      detailRows: detailMarketRows,
      daihatsuRows: daihatsuDetailRows
    };

    return {
      rows,
      spkRows,
      doRows,
      pendingRows,
      cancelRows,
      pricingRows,
      unverifiedYearRows,
      unverifiedSourceRows,
      unknownYear: unverifiedYearRows.length,
      totals,
      pricing,
      radar,
      statusDistribution,
      people,
      teams,
      areas,
      grades,
      product,
      sources,
      zeroDo,
      activeSales,
      cumulative,
      comparison,
      insights,
      recommendations,
      marketSummary,
      periodSpec,
      logs: extra.logs || null,
      filter
    };
  }

  function sortPeople(list, sort) {
    return list.slice().sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];
      if (av === null && bv !== null) return 1;
      if (bv === null && av !== null) return -1;
      let comparison = 0;
      if (typeof av === 'number' && typeof bv === 'number') comparison = av - bv;
      else comparison = textValue(av).localeCompare(textValue(bv), 'id', { numeric: true, sensitivity: 'base' });
      return comparison * sort.direction || a.nama.localeCompare(b.nama, 'id');
    });
  }

  const api = {
    normalizeArea,
    areaMatches,
    normalizeOptions,
    normalizeSales,
    readMasterResponse,
    periodDefaults,
    prettyMonth,
    shortMonth,
    monthToNum,
    shiftPeriod,
    comparePeriod,
    PERIOD_PRESETS,
    resolvePeriodSpec,
    rowYear,
    rowMonth,
    parseDateParts,
    parseSpkDate,
    parseDoDate,
    computeAgingDays,
    salesOf,
    customerOf,
    statusOf,
    typeOf,
    rawSourceOf,
    classifyProspectSource,
    sourceOf,
    leasingOf,
    rowArea,
    rowTeam,
    classifyLeasing,
    bottleneck,
    isOfficialSpkStatus,
    computeTargetSummary,
    grouped,
    calculateDashboard,
    sortPeople
  };

  App.AdminAnalytics = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
