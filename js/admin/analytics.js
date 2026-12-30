/**
 * Admin analytics & data normalization engine.
 * Pure functions for parsing SPK/Master rows, classifying leasing, detecting bottlenecks,
 * and computing KPI / Radar / People / Product / Pricing / Source metrics.
 */
(function (global) {
  'use strict';

  const App = (global.App = global.App || {});
  const { MONTHS, YEARS, DROPDOWN_GROUPS, DEMO_MODE, BUSINESS_RULES } = App.Config;
  const {
    textValue,
    upper,
    canonical,
    nameKey,
    clone,
    readValue,
    integerTarget,
    ratio
  } = App.Utils;

  function normalizeArea(value) {
    const key = canonical(value);
    if (!key) return '';
    if (key.includes('TANJUNGBINTANG')) return 'TANJUNG BINTANG';
    if (key.includes('KALIANDA')) return 'KALIANDA';
    if (key.includes('NATAR')) return 'NATAR';
    if (key.includes('AYANI') || key.includes('AHMADYANI') || key === 'D660') return 'A.YANI';
    return upper(value);
  }

  function areaMatches(value, filter) {
    return filter === 'ALL' || normalizeArea(value) === normalizeArea(filter);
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
        nama: textValue(readValue(item, 'nama', 'namaSales', 'sales')),
        team: textValue(readValue(item, 'team', 'sf')),
        grade: upper(readValue(item, 'grade')),
        area: textValue(readValue(item, 'area', 'ssp', 'cabang')),
        npk: textValue(readValue(item, 'npk')),
        tglMasuk: textValue(readValue(item, 'tglMasuk')),
        targetSpk: integerTarget(readValue(item, 'targetSpk')),
        targetDo: integerTarget(readValue(item, 'targetDo'))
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
    if (DEMO_MODE || !YEARS.includes(year)) return { month: 'JANUARI', year: '2026' };
    return { month, year };
  }

  function prettyMonth(month) {
    const raw = textValue(month);
    return raw ? raw.charAt(0).toLocaleUpperCase('id-ID') + raw.slice(1).toLocaleLowerCase('id-ID') : '—';
  }

  function rowYear(row) {
    const explicit = textValue(readValue(row, 'tahun', 'year', 'tahunSpk'));
    const yearPattern = /(?:^|\D)(20\d{2})(?:\D|$)/;
    const matchExplicit = explicit.match(yearPattern);
    if (matchExplicit) return matchExplicit[1];
    const month = textValue(readValue(row, 'bulan'));
    const matchMonth = month.match(yearPattern);
    if (matchMonth) return matchMonth[1];
    const date = textValue(readValue(row, 'tgl', 'tanggal', 'tglSpk', 'tanggalSpk'));
    const matchDate = date.match(yearPattern);
    if (matchDate) return matchDate[1];
    return '';
  }

  function rowMonth(row) {
    const value = upper(readValue(row, 'bulan'));
    const named = MONTHS.find(month => value.includes(month));
    if (named) return named;
    const date = textValue(readValue(row, 'tgl', 'tanggal', 'tglSpk', 'tanggalSpk'));
    const iso = /^(\d{4})-(\d{1,2})-\d{1,2}/.exec(date);
    const dmy = /^\d{1,2}[/-](\d{1,2})(?:[/-]\d{2,4})?$/.exec(date);
    const monthNum = Number(iso ? iso[2] : dmy ? dmy[1] : 0);
    return MONTHS[monthNum - 1] || '';
  }

  const salesOf = row => textValue(readValue(row, 'sales', 'namaSales'));
  const customerOf = row => textValue(readValue(row, 'namaCustomer', 'customer', 'nama'));
  const statusOf = row => upper(readValue(row, 'status', 'statusSpk'));
  const typeOf = row => upper(readValue(row, 'tipe', 'tipeMobil')) || 'TIDAK TERISI';
  const sourceOf = row => upper(readValue(row, 'sumberProspek', 'sumber', 'channel')) || 'TIDAK TERISI';
  const leasingOf = row => textValue(readValue(row, 'leasing'));

  function rowArea(row, salesLookup) {
    const explicit = textValue(readValue(row, 'area', 'ssp'));
    if (explicit) return normalizeArea(explicit);
    const sales = salesLookup.get(nameKey(salesOf(row)));
    if (sales && sales.area) return normalizeArea(sales.area);
    return normalizeArea(readValue(row, 'cabang'));
  }

  function classifyLeasing(row) {
    const raw = upper(leasingOf(row));
    const code = canonical(raw);
    if (!code || ['NA', 'NONE', 'BELUMDITENTUKAN', 'TIDAKTERISI', 'BELUMADA', 'PENDING', 'PILIHLEASING', 'NULL'].includes(code)) {
      return 'unknown';
    }
    if (['CASH', 'TUNAI', 'CASHTUNAI', 'TUNAICASH', 'CASHBUY', 'PEMBAYARANTUNAI'].includes(code)) {
      return 'cash';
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

  function bottleneck(row) {
    const process = upper(readValue(row, 'proses'));
    const unit = upper(readValue(row, 'statusUnit'));
    const leasingStage =
      /SURVE[YI]|PENGAJUAN|ANALI[ZS]A|VERIFIKASI|WAITING\s*(?:ACC|APPROV|CREDIT)|MENUNGGU.*(?:APPROV|KREDIT|ACC|LEASING)|IN\s*PROCESS|PROSES\s*(?:LEASING|KREDIT)|^LEASING$|^IN\s*ACC$|DOKUMEN|PENDING\s*(?:ACC|APPROV|KREDIT)/.test(process) &&
      !/SURVE[YI]\s*(?:SELESAI|DONE|LULUS)|APPROVED|DITERIMA|DISETUJUI|SUDAH\s*ACC/.test(process);
    const stockText = unit + ' ' + process;
    const stockStage =
      /INDEN[T]?|WAITING\s*(?:STOCK|UNIT|ALOKASI)|MENUNGGU\s*(?:UNIT|STOK|STOCK|ALOKASI)|KOSONG|BELUM\s*(?:READY|ALOKASI|TERSEDIA)|NOT\s*READY|STOK\s*HABIS/.test(stockText) &&
      !/INDEN\s*SELESAI/.test(stockText);
    return { leasing: leasingStage, stock: stockStage, process, unit };
  }

  function grouped(rows, keyFn) {
    const groups = new Map();
    rows.forEach(row => {
      const label = keyFn(row);
      if (!groups.has(label)) groups.set(label, { label, spk: 0, do: 0 });
      const item = groups.get(label);
      item.spk++;
      if (statusOf(row) === 'DO') item.do++;
    });
    return [...groups.values()];
  }

  function calculateDashboard(rawRows, salesList, filter, rules = BUSINESS_RULES) {
    const cfg = { ...BUSINESS_RULES, ...(rules || {}) };
    const excludeSet = new Set((cfg.spkExcludeStatus || ['CANCEL']).map(s => upper(s)));
    const doStatus = upper(cfg.doStatus || 'DO');
    const pricingBasis = upper(cfg.pricingBasisStatus || 'DO');

    const salesLookup = new Map(salesList.map(sales => [nameKey(sales.nama), sales]));
    const monthRows = rawRows.filter(row => !rowMonth(row) || rowMonth(row) === filter.month);
    const unknownYear = monthRows.filter(row => !rowYear(row) && areaMatches(rowArea(row, salesLookup), filter.area)).length;
    const rows = monthRows.filter(row => (!rowYear(row) || rowYear(row) === filter.year) && areaMatches(rowArea(row, salesLookup), filter.area));
    const spkRows = rows.filter(row => !excludeSet.has(statusOf(row)));
    const activeSales = salesList.filter(sales => areaMatches(sales.area, filter.area));

    const totals = {
      spk: spkRows.length,
      do: rows.filter(row => statusOf(row) === doStatus).length,
      pending: rows.filter(row => statusOf(row) === 'PENDING').length,
      valid: rows.filter(row => statusOf(row) === 'VALID').length,
      cancel: rows.filter(row => statusOf(row) === 'CANCEL').length,
      targetSpk: activeSales.reduce((sum, sales) => sum + integerTarget(sales.targetSpk), 0),
      targetDo: activeSales.reduce((sum, sales) => sum + integerTarget(sales.targetDo), 0)
    };
    totals.os = totals.pending + totals.valid;
    totals.spkAch = ratio(totals.spk, totals.targetSpk);
    totals.doAch = ratio(totals.do, totals.targetDo);
    totals.conversion = ratio(totals.do, totals.spk);

    const pricingRows = pricingBasis === 'DO'
      ? rows.filter(row => statusOf(row) === doStatus)
      : spkRows;
    const pricing = { acc: 0, nonacc: 0, cash: 0, unknown: 0, basis: pricingBasis };
    pricingRows.forEach(row => pricing[classifyLeasing(row)]++);
    pricing.credit = pricing.acc + pricing.nonacc;
    pricing.known = pricing.credit + pricing.cash;
    pricing.mscp = ratio(pricing.acc, pricing.credit);

    const outstanding = rows
      .filter(row => ['PENDING', 'VALID'].includes(statusOf(row)))
      .map(row => ({ row, ...bottleneck(row) }));

    const radar = {
      total: outstanding.length,
      leasing: outstanding.filter(item => item.leasing).length,
      stock: outstanding.filter(item => item.stock).length,
      both: outstanding.filter(item => item.leasing && item.stock).length,
      other: outstanding.filter(item => !item.leasing && !item.stock).length,
      items: outstanding.sort(
        (a, b) =>
          Number(b.leasing || b.stock) - Number(a.leasing || a.stock) ||
          Number(statusOf(b.row) === 'PENDING') - Number(statusOf(a.row) === 'PENDING')
      )
    };

    const peopleMap = new Map();
    activeSales.forEach(sales => peopleMap.set(nameKey(sales.nama), { ...sales, spk: 0, do: 0, inMaster: true }));
    spkRows.forEach(row => {
      const name = salesOf(row) || 'Tidak terisi';
      const key = nameKey(name);
      if (!peopleMap.has(key)) {
        peopleMap.set(key, {
          nama: name,
          team: textValue(readValue(row, 'sf', 'team')),
          area: rowArea(row, salesLookup),
          targetSpk: 0,
          targetDo: 0,
          spk: 0,
          do: 0,
          inMaster: false
        });
      }
      const item = peopleMap.get(key);
      item.spk++;
      if (statusOf(row) === doStatus) item.do++;
    });

    const people = [...peopleMap.values()].map(item => ({
      ...item,
      ach: ratio(item.do, item.targetDo),
      risk: item.do === 0 || (item.targetDo > 0 && item.do / item.targetDo < 0.5)
    }));

    const product = grouped(spkRows, typeOf).sort((a, b) => b.spk - a.spk || b.do - a.do || a.label.localeCompare(b.label, 'id'));
    const sources = grouped(spkRows, sourceOf).sort((a, b) => b.do - a.do || b.spk - a.spk || a.label.localeCompare(b.label, 'id'));
    const zeroDo = people.filter(item => item.inMaster && item.do === 0);

    return { rows, spkRows, pricingRows, unknownYear, totals, pricing, radar, people, product, sources, zeroDo, activeSales, filter };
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

  App.AdminAnalytics = {
    normalizeArea,
    areaMatches,
    normalizeOptions,
    normalizeSales,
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
    rowArea,
    classifyLeasing,
    bottleneck,
    grouped,
    calculateDashboard,
    sortPeople
  };
})(window);
