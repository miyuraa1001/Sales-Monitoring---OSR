/**
 * Portal SPV — Pure Helpers for Update SPK
 * Quick-filter counts, aging calculation, legacy verification detection,
 * stable sorting, and dirty-field patch serialization (Node.js + Browser).
 */
(function (global) {
  'use strict';

  const isNode = typeof module !== 'undefined' && module.exports && typeof window === 'undefined';
  const App = (global.App = global.App || {});

  const OS_SET = new Set(['PENDING', 'VALID', 'APPROVE']);
  const VALID_STATUSES = ['PENDING', 'VALID', 'APPROVE', 'DO', 'CANCEL'];

  function clean(val) {
    return String(val ?? '').trim();
  }

  function upper(val) {
    return clean(val).replace(/\s+/g, ' ').toUpperCase();
  }

  function isNonNumericLegacyText(val) {
    const s = clean(val);
    if (!s) return false;
    return /[a-zA-Z]/.test(s) && !/^Rp\.?\s*[\d.,\s]+$/i.test(s);
  }

  function stripRupiahSafe(val) {
    const s = clean(val);
    if (!s) return '';
    if (isNonNumericLegacyText(s)) return s;
    const digits = s.replace(/[^\d]/g, '');
    return digits === '' ? '' : String(Number(digits));
  }

  function isValidDateStr(val) {
    const s = clean(val);
    if (!s) return true;
    let y, m, d;
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (iso) {
      y = Number(iso[1]); m = Number(iso[2]); d = Number(iso[3]);
    } else {
      const dm = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(s);
      if (!dm) return false;
      d = Number(dm[1]); m = Number(dm[2]); y = Number(dm[3] || new Date().getFullYear());
    }
    if (y < 1000 || m < 1 || m > 12 || d < 1) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  function normalizeDateToDMY(val) {
    const s = clean(val);
    if (!s) return '';
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (iso) return iso[3] + '/' + iso[2] + '/' + iso[1];
    const dm = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(s);
    if (dm) return dm[1].padStart(2, '0') + '/' + dm[2].padStart(2, '0') + (dm[3] ? '/' + dm[3] : '');
    return s;
  }

  function getField(row, key) {
    if (!row || typeof row !== 'object') return '';
    if (Object.prototype.hasOwnProperty.call(row, key)) return row[key] ?? '';
    const found = Object.keys(row).find(k => k.toLowerCase() === key.toLowerCase());
    return found ? (row[found] ?? '') : '';
  }

  /**
   * Umur SPK dalam hari — HANYA untuk outstanding aktif (PENDING, VALID, APPROVE).
   * Untuk DO atau CANCEL mengembalikan null agar tidak menampilkan aging menyesatkan.
   */
  function getAgingDays(row, nowUtc, dashHelpers) {
    const st = upper(getField(row, 'status'));
    if (!OS_SET.has(st)) return null;
    if (dashHelpers && typeof dashHelpers.parseSpkDateUtc === 'function') {
      const utc = dashHelpers.parseSpkDateUtc(row);
      if (utc === null || utc === undefined) return null;
      return Math.max(0, Math.floor((nowUtc - utc) / 86400000));
    }
    return null;
  }

  /**
   * Deteksi kondisi data historis / anomali yang perlu verifikasi (non-destruktif).
   */
  function detectLegacyIssues(row, dashHelpers) {
    const st = upper(getField(row, 'status'));
    const pr = upper(getField(row, 'proses'));
    const statusProcessMismatch = dashHelpers && typeof dashHelpers.hasStatusProcessMismatch === 'function'
      ? dashHelpers.hasStatusProcessMismatch(row)
      : (st === 'PENDING' && pr === 'APPROVE');

    const l1 = upper(getField(row, 'leasing'));
    const l2 = upper(getField(row, 'leasing2'));
    const l3 = upper(getField(row, 'leasing3'));
    const chosen = [l1, l2, l3].filter(v => v && v !== 'CASH');
    const duplicateLegacyLeasing = new Set(chosen).size !== chosen.length;

    const nonNumericDp = isNonNumericLegacyText(getField(row, 'dp')) || isNonNumericLegacyText(getField(row, 'dpDisetujui'));

    return {
      statusProcessMismatch,
      duplicateLegacyLeasing,
      nonNumericDp,
      needsVerification: Boolean(statusProcessMismatch || duplicateLegacyLeasing || nonNumericDp)
    };
  }

  /**
   * Hitung jumlah 4 kartu Quick Filter menggunakan helper analytics yang sama persis dengan Beranda.
   * Keempat kategori dapat saling tumpang tindih dan TIDAK dijumlahkan sebagai total.
   */
  function computeQuickFilterCounts(rows, period, nowUtc, dashHelpers) {
    const list = Array.isArray(rows) ? rows : [];
    const h = dashHelpers || {};
    let belum_do = 0;
    let siap_do = 0;
    let aged = 0;
    let bawaan = 0;
    list.forEach(row => {
      const isOs = h.isActiveOutstanding ? h.isActiveOutstanding(row, period) : OS_SET.has(upper(getField(row, 'status')));
      if (isOs) {
        belum_do++;
        if (h.isReadyToDo && h.isReadyToDo(row)) siap_do++;
      }
      if (h.isAgedOutstanding && h.isAgedOutstanding(row, period, nowUtc)) aged++;
      if (h.isCarryOverRow && h.isCarryOverRow(row, period)) bawaan++;
    });
    return { belum_do, siap_do, aged, bawaan };
  }

  /**
   * Stable, non-mutating sorting untuk daftar SPK.
   */
  function sortSpkRows(rows, sortBy, period, nowUtc, dashHelpers) {
    const h = dashHelpers || {};
    const indexed = (Array.isArray(rows) ? rows : []).map((row, idx) => ({
      row,
      idx,
      ready: Boolean(h.isReadyToDo && h.isReadyToDo(row)),
      aging: getAgingDays(row, nowUtc, h),
      utc: h.parseSpkDateUtc ? (h.parseSpkDateUtc(row) ?? Number.MAX_SAFE_INTEGER) : idx,
      name: clean(getField(row, 'namaCustomer')).toLocaleLowerCase('id-ID')
    }));

    indexed.sort((a, b) => {
      if (sortBy === 'name_asc') {
        const cmp = a.name.localeCompare(b.name, 'id-ID');
        return cmp !== 0 ? cmp : a.idx - b.idx;
      }
      if (sortBy === 'oldest') {
        const cmp = a.utc - b.utc;
        return cmp !== 0 ? cmp : a.idx - b.idx;
      }
      if (sortBy === 'newest') {
        const aUtc = a.utc === Number.MAX_SAFE_INTEGER ? -1 : a.utc;
        const bUtc = b.utc === Number.MAX_SAFE_INTEGER ? -1 : b.utc;
        const cmp = bUtc - aUtc;
        return cmp !== 0 ? cmp : a.idx - b.idx;
      }
      // Default: 'priority' — Siap DO dulu, lalu aging tertinggi, lalu SPK terlama
      if (a.ready !== b.ready) return a.ready ? -1 : 1;
      const aAge = a.aging === null ? -1 : a.aging;
      const bAge = b.aging === null ? -1 : b.aging;
      if (aAge !== bAge) return bAge - aAge;
      if (a.utc !== b.utc) return a.utc - b.utc;
      return a.idx - b.idx;
    });

    return indexed.map(item => item.row);
  }

  /**
   * Bangun dirty-field patch untuk Update SPK agar field yang TIDAK diedit
   * (seperti DP historis nonnumerik "30B, 3THN", duplikasi leasing lama, atau
   * TGL_DO historis kosong) tidak tertimpa secara diam-diam.
   */
  function buildDirtyUpdatePayload(original, current, opts = {}) {
    const statuses = opts.statuses || VALID_STATUSES;
    const orig = original || {};
    const cur = current || {};
    const errors = {};

    const origMetode = upper(orig.metodeBayar) === 'CASH' || upper(orig.leasing) === 'CASH' ? 'CASH' : 'KREDIT';
    const curMetode = upper(cur.metodeBayar) === 'CASH' || upper(cur.leasing) === 'CASH' ? 'CASH' : 'KREDIT';
    const creditToCashSwitch = origMetode === 'KREDIT' && curMetode === 'CASH';

    const normVal = (key, val) => {
      if (key === 'dpDisetujui') return stripRupiahSafe(val);
      if (['tglApprove', 'tglDo'].includes(key)) return normalizeDateToDMY(val);
      if (['status', 'metodeBayar', 'leasing', 'leasing2', 'leasing3', 'proses', 'statusUnit', 'statusLeasing1', 'statusLeasing2', 'statusLeasing3'].includes(key)) {
        return upper(val);
      }
      return clean(val);
    };

    // Resolve OTHER leasing inputs if selected
    const resolvedCur = { ...cur };
    if (curMetode === 'KREDIT') {
      [['leasing', 'leasingOther', 'Leasing Utama'], ['leasing2', 'leasing2Other', 'Leasing 2'], ['leasing3', 'leasing3Other', 'Leasing 3']].forEach(([k, ok, label]) => {
        if (upper(resolvedCur[k]) === 'OTHER') {
          const custom = upper(resolvedCur[ok]);
          if (!custom || custom === 'OTHER' || custom === 'CASH') {
            errors[ok] = 'Nama Leasing Lainnya pada ' + label + ' wajib diisi.';
          } else {
            resolvedCur[k] = custom;
          }
        }
      });
    }

    const trackedKeys = [
      'status', 'proses', 'statusUnit', 'tglApprove', 'planDo', 'tglDo', 'infoTerakhir',
      'metodeBayar', 'leasing', 'statusLeasing1', 'leasing2', 'statusLeasing2',
      'leasing3', 'statusLeasing3', 'dpDisetujui', 'inAcc', 'alasanReject',
      'doVia', 'asuransi', 'keterangan'
    ];

    const dirtyKeys = [];
    const payload = {};

    trackedKeys.forEach(key => {
      if (!Object.prototype.hasOwnProperty.call(resolvedCur, key)) return;
      const oVal = normVal(key, orig[key]);
      const cVal = normVal(key, resolvedCur[key]);
      if (oVal !== cVal) {
        dirtyKeys.push(key);
        payload[key] = cVal;
      }
    });

    // Validasi status
    const effStatus = Object.prototype.hasOwnProperty.call(payload, 'status') ? payload.status : upper(orig.status);
    if (!statuses.includes(effStatus)) {
      errors.status = 'Pilih status SPK yang valid.';
    }

    // Validasi Tanggal DO & Tanggal Approve hanya jika diubah atau status baru berubah ke DO
    if (Object.prototype.hasOwnProperty.call(payload, 'tglApprove') && payload.tglApprove && !isValidDateStr(cur.tglApprove)) {
      errors.tglApprove = 'Format Tanggal Approve tidak valid.';
    }
    if (effStatus === 'DO') {
      const wasAlreadyDo = upper(orig.status) === 'DO';
      if (Object.prototype.hasOwnProperty.call(payload, 'tglDo')) {
        if (payload.tglDo && !isValidDateStr(cur.tglDo)) {
          errors.tglDo = 'Format Tanggal DO tidak valid.';
        }
      } else if (!wasAlreadyDo && !clean(cur.tglDo)) {
        errors.tglDo = 'Tanggal DO aktual belum diisi.';
      }
    } else if (Object.prototype.hasOwnProperty.call(payload, 'status') && upper(orig.status) === 'DO') {
      // Jika status diubah KELUAR dari DO, kosongkan tglDo
      payload.tglDo = '';
      if (!dirtyKeys.includes('tglDo')) dirtyKeys.push('tglDo');
    }

    // Penanganan CASH switch
    if (creditToCashSwitch) {
      payload.metodeBayar = 'CASH';
      payload.leasing = 'CASH';
      ['inAcc', 'leasing2', 'leasing3', 'dpDisetujui', 'statusLeasing1', 'statusLeasing2', 'statusLeasing3', 'alasanReject'].forEach(k => {
        payload[k] = '';
        if (!dirtyKeys.includes(k)) dirtyKeys.push(k);
      });
    } else if (curMetode === 'KREDIT') {
      // Cegah duplikasi leasing HANYA jika salah satu field leasing benar-benar diedit
      const leasingEdited = dirtyKeys.some(k => ['leasing', 'leasing2', 'leasing3', 'metodeBayar'].includes(k));
      if (leasingEdited) {
        const l1 = upper(resolvedCur.leasing);
        const l2 = upper(resolvedCur.leasing2);
        const l3 = upper(resolvedCur.leasing3);
        if (l2 === 'CASH') errors.leasing2 = 'CASH tidak boleh menjadi Leasing 2 pada transaksi kredit.';
        if (l3 === 'CASH') errors.leasing3 = 'CASH tidak boleh menjadi Leasing 3 pada transaksi kredit.';
        const chosen = [l1, l2, l3].filter(Boolean);
        if (new Set(chosen).size !== chosen.length) {
          errors.leasing2 = 'Pilihan Leasing 1, 2, dan 3 tidak boleh duplikat.';
        }
      }
    }

    if (opts.expectedUpdatedAt) {
      payload.expectedUpdatedAt = clean(opts.expectedUpdatedAt);
    }

    return {
      ok: Object.keys(errors).length === 0,
      errors,
      dirtyKeys,
      hasChanges: dirtyKeys.length > 0,
      creditToCashSwitch,
      payload
    };
  }

  const exported = {
    getAgingDays,
    detectLegacyIssues,
    computeQuickFilterCounts,
    sortSpkRows,
    buildDirtyUpdatePayload,
    isNonNumericLegacyText,
    stripRupiahSafe,
    normalizeDateToDMY
  };

  if (isNode) {
    module.exports = exported;
    return;
  }

  App.SpvUpdateHelpers = exported;
})(typeof window !== 'undefined' ? window : globalThis);
