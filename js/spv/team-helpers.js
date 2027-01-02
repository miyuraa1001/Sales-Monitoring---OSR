/**
 * Portal SPV — Pure Helpers for Tim Saya (Profile Completeness, Tenure,
 * Performance Metrics Sync, Stable Sorting, and Sales Validation).
 * Works in both Node.js (unit tests) and Browser.
 */
(function (global) {
  'use strict';

  const isNode = typeof module !== 'undefined' && module.exports && typeof window === 'undefined';
  const App = (global.App = global.App || {});

  function clean(val) {
    return String(val ?? '').trim();
  }

  function upper(val) {
    return clean(val).replace(/\s+/g, ' ').toUpperCase();
  }

  function normKey(val) {
    return upper(val);
  }

  function isProfilePlaceholder(val) {
    const s = clean(val).toLowerCase();
    return !s || s === '(kosong)' || s === '(konfirmasi)' || s === '-';
  }

  /**
   * Satu helper terpusat untuk kelengkapan profil identitas sales.
   * Hanya memeriksa 6 field identitas resmi (Nama, TEAM_SF, Grade, Area/SSP, NPK, Tanggal Masuk).
   * Target SPK/DO yang kosong TIDAK dianggap profil identitas tidak lengkap.
   */
  function evaluateProfileCompleteness(sales) {
    const s = sales || {};
    const checks = [
      ['nama', 'Nama Sales'],
      ['team', 'Tim / SF'],
      ['grade', 'Grade'],
      ['area', 'Area / SSP'],
      ['npk', 'NPK'],
      ['tglMasuk', 'Tanggal Masuk']
    ];
    const missing = [];
    checks.forEach(([key, label]) => {
      if (isProfilePlaceholder(s[key])) missing.push(label);
    });
    return {
      complete: missing.length === 0,
      missing
    };
  }

  function parseIsoOrDmyDate(raw) {
    const str = clean(raw);
    if (!str) return null;
    let y, m, d;
    const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(str);
    if (iso) {
      y = Number(iso[1]); m = Number(iso[2]); d = Number(iso[3]);
    } else {
      const dm = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(str);
      if (!dm) return null;
      d = Number(dm[1]); m = Number(dm[2]); y = Number(dm[3]);
    }
    if (y < 1950 || y > 2100 || m < 1 || m > 12 || d < 1) return null;
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    return { year: y, month: m, day: d, utc: dt.getTime() };
  }

  function formatTenure(tglMasuk, refDate = new Date()) {
    const parsed = parseIsoOrDmyDate(tglMasuk);
    if (!parsed) return '';
    const ref = refDate instanceof Date ? refDate : new Date(refDate);
    if (Number.isNaN(ref.getTime())) return '';
    let months = (ref.getUTCFullYear() - parsed.year) * 12 + ((ref.getUTCMonth() + 1) - parsed.month);
    if (ref.getUTCDate() < parsed.day) months -= 1;
    if (months < 0) return '';
    if (months === 0) return '< 1 bulan';
    const yrs = Math.floor(months / 12);
    const rem = months % 12;
    if (yrs > 0 && rem > 0) return yrs + ' tahun ' + rem + ' bulan';
    if (yrs > 0) return yrs + ' tahun';
    return rem + ' bulan';
  }

  function normalizeTarget(val) {
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  }

  function getField(row, key) {
    if (!row || typeof row !== 'object') return '';
    if (Object.prototype.hasOwnProperty.call(row, key)) return row[key] ?? '';
    const found = Object.keys(row).find(k => k.toLowerCase() === key.toLowerCase());
    return found ? (row[found] ?? '') : '';
  }

  /**
   * Hitung performa SPK, DO, Belum DO per sales menggunakan helper Beranda (single source of truth).
   * Untuk periode historis, tidak memakai target Master_Data terkini seolah target historis.
   */
  function computeSalesMetrics(salesList, allTeamRows, period, dashHelpers, opts = {}) {
    const list = Array.isArray(salesList) ? salesList : [];
    const rows = Array.isArray(allTeamRows) ? allTeamRows : [];
    const h = dashHelpers || {};
    const isCurrentPeriod = typeof opts.isCurrentPeriod === 'boolean'
      ? opts.isCurrentPeriod
      : (h.isCurrentJakartaPeriod ? h.isCurrentJakartaPeriod(period) : true);

    const byName = new Map();
    list.forEach(s => {
      const k = normKey(s.nama);
      if (!k) return;
      byName.set(k, {
        sales: s,
        profile: evaluateProfileCompleteness(s),
        spk: 0,
        doCount: 0,
        os: 0,
        targetSpk: isCurrentPeriod ? normalizeTarget(s.targetSpk) : null,
        targetDo: isCurrentPeriod ? normalizeTarget(s.targetDo) : null,
        targetIsHistoricalMissing: !isCurrentPeriod
      });
    });

    rows.forEach(row => {
      const sKey = normKey(getField(row, 'sales'));
      if (!sKey || !byName.has(sKey)) return;
      const bucket = byName.get(sKey);
      if (h.isOfficialSpkInPeriod && h.isOfficialSpkInPeriod(row, period)) bucket.spk++;
      if (h.isDoInPeriod && h.isDoInPeriod(row, period)) bucket.doCount++;
      if (h.isActiveOutstanding && h.isActiveOutstanding(row, period)) bucket.os++;
    });

    return Array.from(byName.values());
  }

  function sortTeamSales(items, sortBy) {
    const indexed = (Array.isArray(items) ? items : []).map((item, idx) => ({ item, idx }));
    indexed.sort((a, b) => {
      const an = clean(a.item.sales && a.item.sales.nama).toLocaleLowerCase('id-ID');
      const bn = clean(b.item.sales && b.item.sales.nama).toLocaleLowerCase('id-ID');
      if (sortBy === 'spk_desc') {
        if (b.item.spk !== a.item.spk) return b.item.spk - a.item.spk;
        return an.localeCompare(bn, 'id-ID') || (a.idx - b.idx);
      }
      if (sortBy === 'do_desc') {
        if (b.item.doCount !== a.item.doCount) return b.item.doCount - a.item.doCount;
        return an.localeCompare(bn, 'id-ID') || (a.idx - b.idx);
      }
      if (sortBy === 'os_desc') {
        if (b.item.os !== a.item.os) return b.item.os - a.item.os;
        return an.localeCompare(bn, 'id-ID') || (a.idx - b.idx);
      }
      if (sortBy === 'incomplete_first') {
        if (a.item.profile.complete !== b.item.profile.complete) return a.item.profile.complete ? 1 : -1;
        if (b.item.profile.missing.length !== a.item.profile.missing.length) {
          return b.item.profile.missing.length - a.item.profile.missing.length;
        }
        return an.localeCompare(bn, 'id-ID') || (a.idx - b.idx);
      }
      return an.localeCompare(bn, 'id-ID') || (a.idx - b.idx);
    });
    return indexed.map(x => x.item);
  }

  function validateTeamSalesInput(input, existingList, opts = {}) {
    const existing = Array.isArray(existingList) ? existingList : [];
    const originalNama = clean(opts.originalNama);
    const isEdit = Boolean(originalNama);
    const lockRename = opts.lockRename !== false;

    const nama = clean(input.nama).replace(/\s+/g, ' ');
    const team = opts.lockedTeamSf ? upper(opts.lockedTeamSf) : upper(input.team);
    const grade = upper(input.grade);
    const area = upper(input.area);
    const npk = clean(input.npk); // String: pertahankan leading zero!
    const tglMasuk = clean(input.tglMasuk);

    if (!nama) return { ok: false, error: 'Nama sales wajib diisi.' };
    if (isEdit && lockRename && normKey(nama) !== normKey(originalNama)) {
      return { ok: false, error: 'Nama sales tidak dapat diubah langsung karena menjadi kunci transaksi SPK dan log bulanan.' };
    }
    if (!team) return { ok: false, error: 'Tim / SF wajib diisi.' };
    if (!grade) return { ok: false, error: 'Grade wajib dipilih.' };
    if (!area) return { ok: false, error: 'Area / SSP wajib dipilih.' };
    if (tglMasuk && !parseIsoOrDmyDate(tglMasuk)) {
      return { ok: false, error: 'Format Tanggal Masuk tidak valid.' };
    }

    const dupName = existing.some(s =>
      normKey(s.nama) === normKey(nama) && (!isEdit || normKey(s.nama) !== normKey(originalNama))
    );
    if (dupName) {
      return { ok: false, error: 'Nama sales "' + nama + '" sudah terdaftar.' };
    }
    if (npk) {
      const dupNpk = existing.some(s =>
        !isProfilePlaceholder(s.npk) && clean(s.npk) === npk && (!isEdit || normKey(s.nama) !== normKey(originalNama))
      );
      if (dupNpk) {
        return { ok: false, error: 'NPK "' + npk + '" sudah digunakan oleh sales lain.' };
      }
    }

    return {
      ok: true,
      payload: {
        nama: isEdit && lockRename ? originalNama : nama,
        team,
        grade,
        area,
        npk,
        tglMasuk
      }
    };
  }

  const exported = {
    isProfilePlaceholder,
    evaluateProfileCompleteness,
    parseIsoOrDmyDate,
    formatTenure,
    normalizeTarget,
    computeSalesMetrics,
    sortTeamSales,
    validateTeamSalesInput
  };

  if (isNode) {
    module.exports = exported;
    return;
  }

  App.SpvTeamHelpers = exported;
})(typeof window !== 'undefined' ? window : globalThis);
