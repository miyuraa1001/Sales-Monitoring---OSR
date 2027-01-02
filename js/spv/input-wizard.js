/**
 * Portal SPV — Accessible 3-Step Multi-Step Input SPK Wizard
 * Steps: 1. Data SPK (Customer + Kendaraan) -> 2. Pembayaran (CASH/KREDIT) -> 3. Status & Simpan (Review)
 */
(function (global) {
  'use strict';

  const isNode = typeof module !== 'undefined' && module.exports && typeof window === 'undefined';
  const App = (global.App = global.App || {});

  /* ========================================================================
     Pure Validation & Serialization Helpers (Testable in Node.js & Browser)
     ======================================================================== */

  function cleanText(val) {
    return String(val ?? '').trim();
  }

  function cleanUpper(val) {
    return cleanText(val).replace(/\s+/g, ' ').toUpperCase();
  }

  function stripRupiah(raw) {
    const str = cleanText(raw);
    if (!str) return '';
    if (/[a-zA-Z]/.test(str) && !/^Rp\.?\s*[\d.,\s]+$/i.test(str)) return str;
    const digits = str.replace(/[^\d]/g, '');
    return digits === '' ? '' : String(Number(digits));
  }

  function formatRupiah(raw) {
    const str = cleanText(raw);
    if (!str) return '';
    if (/[a-zA-Z]/.test(str) && !/^Rp\.?\s*[\d.,\s]+$/i.test(str)) return str;
    const digits = str.replace(/[^\d]/g, '');
    if (digits === '') return '';
    return 'Rp' + Number(digits).toLocaleString('id-ID');
  }

  function isValidDateString(value) {
    const str = cleanText(value);
    if (!str) return false;
    let y, m, d;
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
    if (iso) {
      y = Number(iso[1]); m = Number(iso[2]); d = Number(iso[3]);
    } else {
      const dm = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(str);
      if (!dm) return false;
      d = Number(dm[1]); m = Number(dm[2]); y = Number(dm[3] || new Date().getFullYear());
    }
    if (y < 1000 || m < 1 || m > 12 || d < 1) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  function validateStepData(step, data, opts = {}) {
    const errors = {};
    const statuses = opts.statuses || ['PENDING', 'VALID', 'APPROVE', 'DO', 'CANCEL'];

    if (step === 1) {
      if (opts.requireSales !== false && !cleanText(data.sales)) {
        errors.sales = 'Silakan pilih nama sales.';
      }
      if (!cleanText(data.namaCustomer)) {
        errors.namaCustomer = 'Nama customer belum diisi.';
      }
      if (!cleanText(data.tgl) || !isValidDateString(data.tgl)) {
        errors.tgl = 'Tanggal SPK belum valid.';
      }
      const nik = cleanText(data.nik);
      if (nik && !/^\d{4}$/.test(nik)) {
        errors.nik = 'Tahun Unit (NIK) harus 4 digit angka (mis. 2026).';
      }
    }

    if (step === 2) {
      const metode = cleanUpper(data.metodeBayar);
      if (metode !== 'CASH' && metode !== 'KREDIT') {
        errors.metodeBayar = 'Silakan pilih metode pembayaran.';
      }
      if (metode === 'KREDIT') {
        const l1 = cleanUpper(data.leasing);
        const l2 = cleanUpper(data.leasing2);
        const l3 = cleanUpper(data.leasing3);
        const pairs = [
          ['leasing', 'leasingOther', l1, cleanUpper(data.leasingOther), 'Leasing Utama'],
          ['leasing2', 'leasing2Other', l2, cleanUpper(data.leasing2Other), 'Leasing 2'],
          ['leasing3', 'leasing3Other', l3, cleanUpper(data.leasing3Other), 'Leasing 3']
        ];
        const resolved = [];
        pairs.forEach(([key, othKey, val, othVal, label], idx) => {
          if (!val) return;
          if (idx > 0 && val === 'CASH') {
            errors[key] = 'CASH tidak boleh dipilih sebagai ' + label + ' pada transaksi kredit.';
            return;
          }
          if (val === 'OTHER') {
            if (!othVal || othVal === 'OTHER' || othVal === 'CASH') {
              errors[othKey] = 'Nama Leasing Lainnya pada ' + label + ' wajib diisi.';
              return;
            }
            resolved.push({ key, name: othVal });
          } else {
            resolved.push({ key, name: val });
          }
        });
        const seen = new Set();
        resolved.forEach(item => {
          if (seen.has(item.name)) {
            errors[item.key] = 'Pilihan leasing tidak boleh duplikat (' + item.name + ').';
          }
          seen.add(item.name);
        });
      }
    }

    if (step === 3) {
      const st = cleanUpper(data.status);
      if (!statuses.includes(st)) {
        errors.status = 'Silakan pilih status SPK yang valid.';
      }
      if (st === 'DO') {
        if (!cleanText(data.tglDo)) {
          errors.tglDo = 'Tanggal DO belum diisi.';
        } else if (!isValidDateString(data.tglDo)) {
          errors.tglDo = 'Format Tanggal DO tidak valid.';
        }
      }
      if (cleanText(data.tglApprove) && !isValidDateString(data.tglApprove)) {
        errors.tglApprove = 'Format Tanggal Approve tidak valid.';
      }
    }

    return { ok: Object.keys(errors).length === 0, errors };
  }

  function serializeWizardPayload(raw, opts = {}) {
    const out = { ...raw };
    const metode = cleanUpper(out.metodeBayar) === 'CASH' || cleanUpper(out.leasing) === 'CASH' ? 'CASH' : 'KREDIT';
    out.metodeBayar = metode;
    out.tandaJadi = stripRupiah(out.tandaJadi);

    if (metode === 'CASH') {
      out.leasing = 'CASH';
      out.inAcc = '';
      out.leasing2 = '';
      out.leasing3 = '';
      out.dp = '';
      out.dpDisetujui = '';
      out.asuransi = cleanText(out.asuransi);
      delete out.leasingOther;
      delete out.leasing2Other;
      delete out.leasing3Other;
    } else {
      [['leasing', 'leasingOther'], ['leasing2', 'leasing2Other'], ['leasing3', 'leasing3Other']].forEach(([k, ok]) => {
        let v = cleanUpper(out[k]);
        if (v === 'OTHER') v = cleanUpper(out[ok]);
        out[k] = v;
        delete out[ok];
      });
      out.dp = stripRupiah(out.dp);
      out.dpDisetujui = stripRupiah(out.dpDisetujui);
    }

    if (opts.lockedTeamSf) {
      out.sf = cleanUpper(opts.lockedTeamSf);
    }
    return out;
  }

  if (isNode) {
    module.exports = {
      validateStepData,
      serializeWizardPayload,
      stripRupiah,
      formatRupiah,
      isValidDateString
    };
    return;
  }

  /* ========================================================================
     Browser Wizard Controller
     ======================================================================== */

  const { $, node, textValue, nameKey, refreshIcons } = App.Utils;
  const {
    STATUSES,
    nowJakarta,
    todayYYYYMMDD,
    isoToDDMMYYYY,
    derivePeriodFromDate,
    formatDateIndonesian,
    statusValue,
    parseRupiah,
    formatRupiahDisplay,
    buildField,
    fillSelect
  } = App.SpvFields;

  const STEP1_CUSTOMER_DEFS = [
    { name: 'sf', label: 'Tim / SF', type: 'select', master: 'sf' },
    { name: 'sales', label: 'Nama Sales', type: 'select', master: 'sales', required: true },
    { name: 'namaCustomer', label: 'Nama Customer', required: true, placeholder: 'Nama lengkap customer', wide: true },
    { name: 'tgl', label: 'Tanggal SPK', type: 'date', required: true, help: 'Bulan & tahun transaksi otomatis mengikuti tanggal SPK.' },
    { name: 'cabang', label: 'Area / SSP', type: 'select', master: 'cabang' },
    { name: 'sumberProspek', label: 'Sumber Prospek', type: 'select', master: 'sumberProspek' },
    { name: 'kabupaten', label: 'Kabupaten / Kota', placeholder: 'Contoh: Bandar Lampung', optional: true },
    { name: 'pekerjaan', label: 'Pekerjaan', placeholder: 'Pekerjaan customer', optional: true }
  ];

  const STEP1_VEHICLE_DEFS = [
    { name: 'tipe', label: 'Tipe Kendaraan', type: 'select', master: 'tipe', wide: true },
    { name: 'varian', label: 'Varian', placeholder: 'Contoh: 1.2 R MT', optional: true },
    { name: 'warna', label: 'Warna', placeholder: 'Contoh: Putih / Silver', optional: true },
    { name: 'nik', label: 'Tahun Unit (NIK)', placeholder: 'Contoh: 2026 atau 2027', inputmode: 'numeric', maxlength: 4, list: 'nikYearOptions', optional: true, wide: true, help: 'Isi tahun unit kendaraan aktual (4 digit).' }
  ];

  const STEP2_COMMON_DEFS = [
    { name: 'tandaJadi', label: 'Tanda Jadi (Rp)', placeholder: 'Contoh: Rp5.000.000', inputmode: 'numeric', currency: true, optional: true, wide: true, help: 'Nominal aktual yang diterima dari customer (bukan harga penuh mobil).' }
  ];

  const STEP2_CREDIT_PRIMARY_DEFS = [
    { name: 'leasing', label: 'Leasing Utama / Final', type: 'select', master: 'leasingAlt' },
    { name: 'leasingOther', label: 'Nama Leasing Lainnya', placeholder: 'Tulis nama leasing aktual', hiddenByDefault: true },
    { name: 'inAcc', label: 'In ACC', placeholder: 'Tanggal / info In ACC', optional: true },
    { name: 'asuransi', label: 'Asuransi', placeholder: 'Jenis / info asuransi', optional: true },
    { name: 'dp', label: 'DP Pengajuan (Rp)', placeholder: 'Contoh: Rp15.000.000', inputmode: 'numeric', currency: true, optional: true },
    { name: 'dpDisetujui', label: 'DP Disetujui (Rp)', placeholder: 'Diisi jika sudah disetujui', inputmode: 'numeric', currency: true, optional: true }
  ];

  const STEP2_ALT2_DEFS = [
    { name: 'leasing2', label: 'Leasing 2', type: 'select', master: 'leasingAlt', optional: true },
    { name: 'leasing2Other', label: 'Nama Leasing Lainnya (2)', placeholder: 'Tulis nama leasing alternatif 2', hiddenByDefault: true }
  ];

  const STEP2_ALT3_DEFS = [
    { name: 'leasing3', label: 'Leasing 3', type: 'select', master: 'leasingAlt', optional: true },
    { name: 'leasing3Other', label: 'Nama Leasing Lainnya (3)', placeholder: 'Tulis nama leasing alternatif 3', hiddenByDefault: true }
  ];

  const STEP3_STATUS_DEFS = [
    { name: 'status', label: 'Status SPK', type: 'select', master: 'status', noBlank: true, required: true },
    { name: 'proses', label: 'Proses', type: 'select', master: 'proses', optional: true },
    { name: 'tglApprove', label: 'Tanggal Approve', type: 'date', optional: true, hiddenByDefault: true, help: 'Diisi saat pengajuan sudah memperoleh persetujuan.' },
    { name: 'statusUnit', label: 'Status Unit', type: 'select', master: 'statusUnit', optional: true },
    { name: 'planDo', label: 'Plan DO', placeholder: 'Contoh: 15/01 atau Akhir Bulan', optional: true },
    { name: 'doVia', label: 'DO Via', placeholder: 'DO melalui', optional: true },
    { name: 'tglDo', label: 'Tanggal DO', type: 'date', required: false, hiddenByDefault: true, wide: true, help: 'Pastikan sesuai tanggal realisasi DO aktual (bukan otomatis tanggal SPK).' }
  ];

  const STEP3_NOTES_DEFS = [
    { name: 'infoTerakhir', label: 'Info Terakhir', type: 'textarea', placeholder: 'Perkembangan terakhir SPK', optional: true, wide: true },
    { name: 'keterangan', label: 'Keterangan', type: 'textarea', placeholder: 'Catatan tambahan', optional: true, wide: true }
  ];

  const WIZARD_ALL_FIELD_NAMES = [
    ...STEP1_CUSTOMER_DEFS,
    ...STEP1_VEHICLE_DEFS,
    ...STEP2_COMMON_DEFS,
    ...STEP2_CREDIT_PRIMARY_DEFS,
    ...STEP2_ALT2_DEFS,
    ...STEP2_ALT3_DEFS,
    ...STEP3_STATUS_DEFS,
    ...STEP3_NOTES_DEFS
  ].map(f => f.name);

  function create(state, deps) {
    let currentStep = 1;
    let dirty = false;
    let pendingLeaveCallback = null;
    let lastSavedMonth = '';
    // Simpan sementara nilai kredit agar tidak hilang saat user iseng ganti KREDIT -> CASH -> KREDIT
    let creditDraft = {};

    function populateNikDatalist() {
      const dl = $('nikYearOptions');
      if (!dl) return;
      dl.replaceChildren();
      const nowY = Number(nowJakarta().year);
      for (let y = nowY + 1; y >= nowY - 3; y--) {
        const opt = document.createElement('option');
        opt.value = String(y);
        dl.append(opt);
      }
    }

    function renderFields() {
      const mount = (containerId, defs) => {
        const el = $(containerId);
        if (!el) return;
        el.replaceChildren();
        defs.forEach(def => el.append(buildField(def, 'create', deps.optionsFor)));
      };
      mount('customerInfoFields', STEP1_CUSTOMER_DEFS);
      mount('vehicleInfoFields', STEP1_VEHICLE_DEFS);
      mount('paymentCommonFields', STEP2_COMMON_DEFS);
      mount('creditPrimaryFields', STEP2_CREDIT_PRIMARY_DEFS);
      mount('creditAlt2Fields', STEP2_ALT2_DEFS);
      mount('creditAlt3Fields', STEP2_ALT3_DEFS);
      mount('statusCoreFields', STEP3_STATUS_DEFS);
      mount('statusNotesFields', STEP3_NOTES_DEFS);

      // Tambahkan pill indikator periode otomatis di bawah Tanggal SPK
      const tglWrap = $('create_tgl') && $('create_tgl').closest('.field');
      if (tglWrap && !$('wizardPeriodPill')) {
        const pill = node('span', 'wizard-period-pill');
        pill.id = 'wizardPeriodPill';
        tglWrap.insertBefore(pill, $('create_tgl_error'));
      }
      // Tambahkan pill format tanggal Indonesia di bawah Tanggal Approve & Tanggal DO
      [['create_tglApprove', 'wizardApproveDatePill'], ['create_tglDo', 'wizardDoDatePill']].forEach(([inpId, pillId]) => {
        const wrap = $(inpId) && $(inpId).closest('.field');
        if (wrap && !$(pillId)) {
          const pill = node('span', 'wizard-period-pill');
          pill.id = pillId;
          pill.hidden = true;
          wrap.insertBefore(pill, $(inpId + '_error'));
        }
      });
      populateNikDatalist();
    }

    function clearFieldError(name) {
      const errEl = $('create_' + name + '_error');
      if (errEl) {
        errEl.textContent = '';
        errEl.hidden = true;
      }
      const ctrl = $('create_' + name);
      if (ctrl) {
        const wrap = ctrl.closest('.field');
        if (wrap) wrap.classList.remove('is-invalid');
        ctrl.removeAttribute('aria-invalid');
      }
    }

    function showFieldError(name, message) {
      const errEl = $('create_' + name + '_error');
      if (errEl) {
        errEl.textContent = message;
        errEl.hidden = false;
      }
      const ctrl = $('create_' + name);
      if (ctrl) {
        const wrap = ctrl.closest('.field');
        if (wrap) wrap.classList.add('is-invalid');
        ctrl.setAttribute('aria-invalid', 'true');
      }
    }

    function clearAllErrors() {
      WIZARD_ALL_FIELD_NAMES.forEach(clearFieldError);
      clearFieldError('metodeBayar');
      if ($('createSubmitError')) $('createSubmitError').hidden = true;
    }

    function collectFormData() {
      const data = {
        metodeBayar: $('create_metodeBayar') ? textValue($('create_metodeBayar').value) : 'KREDIT',
        bulan: $('create_bulan') ? textValue($('create_bulan').value) : ''
      };
      WIZARD_ALL_FIELD_NAMES.forEach(name => {
        const el = $('create_' + name);
        data[name] = el ? textValue(el.value) : '';
      });
      return data;
    }

    function syncPeriodFromTgl() {
      const tglEl = $('create_tgl');
      const bulanEl = $('create_bulan');
      const pill = $('wizardPeriodPill');
      if (!tglEl || !bulanEl) return;
      const derived = derivePeriodFromDate(tglEl.value);
      const idDate = formatDateIndonesian(tglEl.value);
      if (derived) {
        bulanEl.value = derived.bulan;
        if (pill) {
          pill.textContent = (idDate ? idDate + ' · ' : '') + 'Periode: ' + derived.label;
          pill.hidden = false;
        }
      } else {
        if (pill) pill.hidden = true;
      }
    }

    function syncStep3DatePills() {
      [['create_tglApprove', 'wizardApproveDatePill'], ['create_tglDo', 'wizardDoDatePill']].forEach(([inpId, pillId]) => {
        const inp = $(inpId);
        const pill = $(pillId);
        if (!inp || !pill) return;
        const formatted = formatDateIndonesian(inp.value);
        if (formatted) {
          pill.textContent = 'Tanggal terpilih: ' + formatted;
          pill.hidden = false;
        } else {
          pill.hidden = true;
        }
      });
    }

    function syncPaymentCards(method, fromUser = false) {
      const val = statusValue(method) === 'CASH' ? 'CASH' : 'KREDIT';
      const hiddenEl = $('create_metodeBayar');
      const prev = hiddenEl ? statusValue(hiddenEl.value) : 'KREDIT';

      // Snapshot draft kredit sebelum pindah ke CASH agar tidak hilang jika balik lagi
      if (fromUser && prev === 'KREDIT' && val === 'CASH') {
        ['leasing', 'leasingOther', 'inAcc', 'dp', 'dpDisetujui', 'asuransi', 'leasing2', 'leasing2Other', 'leasing3', 'leasing3Other'].forEach(k => {
          const el = $('create_' + k);
          if (el) creditDraft[k] = el.value;
        });
      }

      if (hiddenEl) hiddenEl.value = val;
      const isCash = val === 'CASH';

      const cashCard = $('payCardCash');
      const kreditCard = $('payCardKredit');
      if (cashCard) {
        cashCard.classList.toggle('is-selected', isCash);
        cashCard.setAttribute('aria-checked', String(isCash));
      }
      if (kreditCard) {
        kreditCard.classList.toggle('is-selected', !isCash);
        kreditCard.setAttribute('aria-checked', String(!isCash));
      }

      if ($('cashModeNotice')) $('cashModeNotice').hidden = !isCash;
      if ($('creditFieldsWrap')) $('creditFieldsWrap').hidden = isCash;

      // Pulihkan draft kredit jika user kembali ke KREDIT
      if (fromUser && prev === 'CASH' && !isCash) {
        Object.keys(creditDraft).forEach(k => {
          const el = $('create_' + k);
          if (el && !textValue(el.value) && creditDraft[k]) el.value = creditDraft[k];
        });
      }

      syncOtherLeasingInputs();
      clearFieldError('metodeBayar');
      if (currentStep === 3) renderReview();
    }

    function syncOtherLeasingInputs() {
      const isCash = $('create_metodeBayar') && statusValue($('create_metodeBayar').value) === 'CASH';
      [['leasing', 'leasingOther'], ['leasing2', 'leasing2Other'], ['leasing3', 'leasing3Other']].forEach(([selName, othName]) => {
        const selEl = $('create_' + selName);
        const othEl = $('create_' + othName);
        if (!selEl || !othEl) return;
        const showOther = !isCash && statusValue(selEl.value) === 'OTHER';
        const wrap = othEl.closest('.field');
        if (wrap) wrap.hidden = !showOther;
        if (!showOther) {
          othEl.value = '';
          clearFieldError(othName);
        }
      });
    }

    function syncAltLeasingButtons() {
      const b2 = $('altLeasing2Block');
      const b3 = $('altLeasing3Block');
      const addBtn = $('addAltLeasingBtn');
      if (!b2 || !b3 || !addBtn) return;
      addBtn.hidden = !b2.hidden && !b3.hidden;
    }

    function syncStatusConditionals(isUserChange = false) {
      const statusEl = $('create_status');
      const prosesEl = $('create_proses');
      const tglApproveEl = $('create_tglApprove');
      const tglDoEl = $('create_tglDo');
      const st = statusEl ? statusValue(statusEl.value) : 'PENDING';
      const pr = prosesEl ? statusValue(prosesEl.value) : '';

      // Tanggal Approve tampil jika relevan (APPROVE / DO atau sudah diisi)
      if (tglApproveEl) {
        const showApprove = st === 'APPROVE' || st === 'DO' || pr === 'APPROVE' || Boolean(textValue(tglApproveEl.value));
        const wrap = tglApproveEl.closest('.field');
        if (wrap) wrap.hidden = !showApprove;
        if (!showApprove) clearFieldError('tglApprove');
      }

      // Tanggal DO tampil hanya saat status DO
      if (tglDoEl) {
        const isDo = st === 'DO';
        const wrap = tglDoEl.closest('.field');
        if (wrap) wrap.hidden = !isDo;
        if (isDo && isUserChange && !textValue(tglDoEl.value)) {
          tglDoEl.value = todayYYYYMMDD();
        }
        if (!isDo) {
          tglDoEl.value = '';
          clearFieldError('tglDo');
        }
      }
      syncStep3DatePills();
      if (currentStep === 3) renderReview();
    }

    function renderReview() {
      const container = $('wizardReviewBody');
      if (!container) return;
      const d = collectFormData();
      const isCash = statusValue(d.metodeBayar) === 'CASH';
      const derived = derivePeriodFromDate(d.tgl);
      const tglText = d.tgl ? (formatDateIndonesian(d.tgl) + (derived ? ' (' + derived.label + ')' : '')) : '—';
      const unitText = [d.tipe, d.varian, d.warna, d.nik ? 'NIK ' + d.nik : ''].filter(Boolean).join(' · ') || '—';

      const resolveLeasingLabel = (val, oth) => {
        const v = statusValue(val);
        if (!v) return '';
        return v === 'OTHER' ? (cleanUpper(oth) || 'OTHER') : v;
      };
      const leasingList = isCash
        ? 'CASH'
        : ([resolveLeasingLabel(d.leasing, d.leasingOther), resolveLeasingLabel(d.leasing2, d.leasing2Other), resolveLeasingLabel(d.leasing3, d.leasing3Other)].filter(Boolean).join(', ') || 'Belum dipilih');

      const buildGroup = (title, editStep, items) => {
        const grp = node('div', 'review-group');
        const head = node('div', 'review-group-head');
        head.append(node('strong', 'review-group-title', title));
        if (editStep) {
          const btn = node('button', 'review-edit-btn', 'Ubah');
          btn.type = 'button';
          btn.addEventListener('click', () => goToStep(editStep, true));
          head.append(btn);
        }
        const list = node('div', 'review-list');
        items.forEach(([label, value]) => {
          const item = node('div', 'review-item');
          item.append(node('span', 'review-label', label), node('span', 'review-value', value || '—'));
          list.append(item);
        });
        grp.append(head, list);
        return grp;
      };

      const payItems = [
        ['Metode Pembayaran', isCash ? 'CASH' : 'KREDIT'],
        ['Tanda Jadi', d.tandaJadi ? formatRupiahDisplay(d.tandaJadi) : 'Tidak ada / belum diisi']
      ];
      if (!isCash) {
        payItems.push(['Leasing', leasingList]);
        payItems.push(['DP Pengajuan', d.dp ? formatRupiahDisplay(d.dp) : '—']);
        if (d.dpDisetujui) payItems.push(['DP Disetujui', formatRupiahDisplay(d.dpDisetujui)]);
      }

      const statusItems = [
        ['Status SPK', d.status || 'PENDING'],
        ['Status Unit', d.statusUnit || '—'],
        ['Rencana DO', d.planDo || '—']
      ];
      if (statusValue(d.status) === 'DO') {
        statusItems.push(['Tanggal DO Aktual', d.tglDo ? formatDateIndonesian(d.tglDo) : 'Belum diisi']);
      }

      container.replaceChildren(
        buildGroup('1. Data SPK', 1, [
          ['Nama Customer', d.namaCustomer || '—'],
          ['Nama Sales', d.sales || '—'],
          ['Tanggal SPK', tglText],
          ['Area / SSP', d.cabang || '—'],
          ['Kendaraan', unitText],
          ['Sumber Prospek', d.sumberProspek || '—']
        ]),
        buildGroup('2. Pembayaran', 2, payItems),
        buildGroup('3. Status & Rencana DO', null, statusItems)
      );
    }

    function updateStepperUI() {
      if ($('wizardStepBadge')) {
        $('wizardStepBadge').textContent = 'Langkah ' + currentStep + ' dari 3';
      }
      document.querySelectorAll('#wizardStepper .wizard-step').forEach(btn => {
        const s = Number(btn.dataset.step);
        const isActive = s === currentStep;
        const isDone = s < currentStep;
        btn.classList.toggle('is-active', isActive);
        btn.classList.toggle('is-done', isDone);
        btn.setAttribute('aria-current', isActive ? 'step' : 'false');
        const numEl = btn.querySelector('.wizard-step-num');
        if (numEl) {
          if (isDone) {
            numEl.innerHTML = '<i data-lucide="check" aria-hidden="true"></i>';
          } else {
            numEl.textContent = String(s);
          }
        }
      });
      document.querySelectorAll('#wizardStepper .wizard-step-line').forEach((line, idx) => {
        line.classList.toggle('is-done', (idx + 1) < currentStep);
      });

      [1, 2, 3].forEach(s => {
        const panel = $('wizardStep' + s);
        if (panel) panel.hidden = s !== currentStep;
      });

      const backLabel = $('wizardBackLabel');
      const nextBtn = $('wizardNextBtn');
      const nextLabel = $('wizardNextLabel');
      const submitBtn = $('submitCreate');

      if (currentStep === 1) {
        if (backLabel) backLabel.textContent = 'Kembali ke Beranda';
        if (nextBtn) nextBtn.hidden = false;
        if (nextLabel) nextLabel.textContent = 'Lanjut ke Pembayaran';
        if (submitBtn) submitBtn.hidden = true;
      } else if (currentStep === 2) {
        if (backLabel) backLabel.textContent = 'Kembali';
        if (nextBtn) nextBtn.hidden = false;
        if (nextLabel) nextLabel.textContent = 'Lanjut ke Status';
        if (submitBtn) submitBtn.hidden = true;
      } else {
        if (backLabel) backLabel.textContent = 'Kembali';
        if (nextBtn) nextBtn.hidden = true;
        if (submitBtn) submitBtn.hidden = false;
        renderReview();
      }
      refreshIcons();
    }

    function validateStep(step) {
      const data = collectFormData();
      const salesChoices = deps.optionsFor('sales');
      const check = validateStepData(step, data, {
        statuses: STATUSES,
        requireSales: salesChoices.length > 0
      });

      // Bersihkan error langkah ini dulu
      const stepFields = step === 1
        ? [...STEP1_CUSTOMER_DEFS, ...STEP1_VEHICLE_DEFS].map(f => f.name)
        : step === 2
          ? ['metodeBayar', ...STEP2_COMMON_DEFS.map(f => f.name), ...STEP2_CREDIT_PRIMARY_DEFS.map(f => f.name), ...STEP2_ALT2_DEFS.map(f => f.name), ...STEP2_ALT3_DEFS.map(f => f.name)]
          : [...STEP3_STATUS_DEFS, ...STEP3_NOTES_DEFS].map(f => f.name);
      stepFields.forEach(clearFieldError);

      if (!check.ok) {
        const firstKey = Object.keys(check.errors)[0];
        Object.entries(check.errors).forEach(([k, msg]) => showFieldError(k, msg));
        const firstCtrl = $('create_' + firstKey) || (firstKey === 'metodeBayar' ? $('payCardKredit') : null);
        if (firstCtrl && typeof firstCtrl.focus === 'function') {
          firstCtrl.focus({ preventScroll: false });
          if (typeof firstCtrl.scrollIntoView === 'function') {
            firstCtrl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
        return false;
      }
      return true;
    }

    function validateAllSteps() {
      for (let s = 1; s <= 3; s++) {
        if (!validateStep(s)) {
          currentStep = s;
          updateStepperUI();
          return false;
        }
      }
      return true;
    }

    function goToStep(targetStep, skipValidation = false) {
      if (targetStep < 1 || targetStep > 3) return;
      if (!skipValidation && targetStep > currentStep) {
        for (let s = currentStep; s < targetStep; s++) {
          if (!validateStep(s)) {
            currentStep = s;
            updateStepperUI();
            return;
          }
        }
      }
      currentStep = targetStep;
      updateStepperUI();
      try { global.scrollTo({ top: 0, behavior: 'smooth' }); } catch (_) { global.scrollTo(0, 0); }
    }

    function reset() {
      WIZARD_ALL_FIELD_NAMES.forEach(name => deps.setField('create', name, ''));
      creditDraft = {};
      if ($('create_tgl')) $('create_tgl').value = todayYYYYMMDD();
      syncPeriodFromTgl();
      deps.setField('create', 'cabang', deps.preferredBranch());
      deps.setField('create', 'status', 'PENDING');
      syncPaymentCards('KREDIT', false);
      if ($('altLeasing2Block')) $('altLeasing2Block').hidden = true;
      if ($('altLeasing3Block')) $('altLeasing3Block').hidden = true;
      syncAltLeasingButtons();
      syncStatusConditionals(false);
      deps.lockSpvSfControl();
      clearAllErrors();
      hideSuccessState();
      dirty = false;
      currentStep = 1;
      updateStepperUI();
    }

    function showSuccessState(payload) {
      lastSavedMonth = payload.bulan || '';
      dirty = false;
      if ($('createForm')) $('createForm').hidden = true;
      if ($('wizardStepper')) $('wizardStepper').hidden = true;
      if ($('wizardStepBadge')) $('wizardStepBadge').hidden = true;
      if ($('spkSuccessDetail')) {
        const prettyBulan = lastSavedMonth
          ? (lastSavedMonth.charAt(0) + lastSavedMonth.slice(1).toLowerCase())
          : '';
        $('spkSuccessDetail').textContent = (payload.namaCustomer || 'Transaksi SPK') +
          (prettyBulan ? ' · Periode ' + prettyBulan + (payload.tahun ? ' ' + payload.tahun : '') : '') +
          ' telah tercatat dan dashboard tim diperbarui.';
      }
      if ($('spkSuccessState')) $('spkSuccessState').hidden = false;
      refreshIcons();
      try { global.scrollTo({ top: 0, behavior: 'smooth' }); } catch (_) { global.scrollTo(0, 0); }
    }

    function hideSuccessState() {
      if ($('spkSuccessState')) $('spkSuccessState').hidden = true;
      if ($('createForm')) $('createForm').hidden = false;
      if ($('wizardStepper')) $('wizardStepper').hidden = false;
      if ($('wizardStepBadge')) $('wizardStepBadge').hidden = false;
    }

    function showSubmitError(error) {
      const box = $('createSubmitError');
      if (!box) return;
      const msg = (error && error.message) ? String(error.message) : 'Terjadi gangguan koneksi ke server.';
      const isTimeout = /timeout|abort|waktu habis|terlalu lama/i.test(msg);
      if ($('createSubmitErrorTitle')) {
        $('createSubmitErrorTitle').textContent = isTimeout
          ? 'Koneksi melampaui batas waktu'
          : 'Gagal menyimpan SPK';
      }
      if ($('createSubmitErrorText')) {
        $('createSubmitErrorText').textContent = isTimeout
          ? 'Status penyimpanan belum pasti. Periksa Daftar SPK terlebih dahulu sebelum mengirim ulang agar tidak terjadi transaksi ganda.'
          : (msg + ' — Data Anda tetap tersimpan di form. Silakan coba lagi.');
      }
      if ($('createCheckListBtn')) $('createCheckListBtn').hidden = !isTimeout;
      box.hidden = false;
      box.scrollIntoView({ behavior: 'smooth', block: 'center' });
      refreshIcons();
    }

    function confirmLeaveIfDirty(onConfirm) {
      if (!dirty || ($('spkSuccessState') && !$('spkSuccessState').hidden)) {
        onConfirm();
        return;
      }
      const modal = $('leaveFormModal');
      if (!modal || typeof modal.showModal !== 'function') {
        onConfirm();
        return;
      }
      pendingLeaveCallback = onConfirm;
      if (!modal.open) modal.showModal();
    }

    function bindEvents() {
      const form = $('createForm');
      if (form) {
        form.addEventListener('input', ev => {
          dirty = true;
          const el = ev.target;
          if (el && el.name) clearFieldError(el.name);
          if (el && el.dataset && el.dataset.currency === 'true') {
            const rawDigits = parseRupiah(el.value);
            if (rawDigits !== '' && /^\d+$/.test(rawDigits)) {
              el.value = formatRupiahDisplay(rawDigits);
            }
          }
        });
        form.addEventListener('change', ev => {
          dirty = true;
          const el = ev.target;
          if (el && el.name) clearFieldError(el.name);
        });
      }

      // Stepper clicks
      document.querySelectorAll('#wizardStepper .wizard-step').forEach(btn => {
        btn.addEventListener('click', () => {
          const target = Number(btn.dataset.step);
          if (target !== currentStep) goToStep(target);
        });
      });

      // Sticky action bar buttons
      if ($('wizardBackBtn')) {
        $('wizardBackBtn').addEventListener('click', () => {
          if (currentStep === 1) {
            deps.switchTab('dashboard');
          } else {
            goToStep(currentStep - 1, true);
          }
        });
      }
      if ($('wizardNextBtn')) {
        $('wizardNextBtn').addEventListener('click', () => {
          if (currentStep < 3) goToStep(currentStep + 1);
        });
      }

      // Step 1 dynamic listeners
      if ($('create_tgl')) {
        $('create_tgl').addEventListener('change', syncPeriodFromTgl);
      }
      if ($('create_sf')) {
        $('create_sf').addEventListener('change', () => {
          if (!deps.isSpvRestricted()) deps.setField('create', 'sales', '');
        });
      }
      if ($('create_sales')) {
        $('create_sales').addEventListener('change', () => {
          const selectedName = nameKey($('create_sales').value);
          if (!selectedName) return;
          const found = (state.salesList || []).find(s => nameKey(s.nama) === selectedName);
          if (found && found.area) {
            deps.setField('create', 'cabang', found.area);
          }
        });
      }

      // Step 2 CASH / KREDIT cards
      [$('payCardCash'), $('payCardKredit')].forEach(card => {
        if (!card) return;
        card.addEventListener('click', () => {
          dirty = true;
          syncPaymentCards(card.dataset.payMethod, true);
        });
      });

      // Step 2 Leasing OTHER & Progressive Alt Leasing
      ['leasing', 'leasing2', 'leasing3'].forEach(name => {
        const el = $('create_' + name);
        if (el) el.addEventListener('change', syncOtherLeasingInputs);
      });
      if ($('addAltLeasingBtn')) {
        $('addAltLeasingBtn').addEventListener('click', () => {
          const b2 = $('altLeasing2Block');
          const b3 = $('altLeasing3Block');
          if (b2 && b2.hidden) {
            b2.hidden = false;
            if ($('create_leasing2')) $('create_leasing2').focus();
          } else if (b3 && b3.hidden) {
            b3.hidden = false;
            if ($('create_leasing3')) $('create_leasing3').focus();
          }
          syncAltLeasingButtons();
        });
      }
      if ($('removeAltLeasing2')) {
        $('removeAltLeasing2').addEventListener('click', () => {
          if ($('create_leasing2')) $('create_leasing2').value = '';
          if ($('create_leasing2Other')) $('create_leasing2Other').value = '';
          clearFieldError('leasing2');
          clearFieldError('leasing2Other');
          if ($('altLeasing2Block')) $('altLeasing2Block').hidden = true;
          syncOtherLeasingInputs();
          syncAltLeasingButtons();
        });
      }
      if ($('removeAltLeasing3')) {
        $('removeAltLeasing3').addEventListener('click', () => {
          if ($('create_leasing3')) $('create_leasing3').value = '';
          if ($('create_leasing3Other')) $('create_leasing3Other').value = '';
          clearFieldError('leasing3');
          clearFieldError('leasing3Other');
          if ($('altLeasing3Block')) $('altLeasing3Block').hidden = true;
          syncOtherLeasingInputs();
          syncAltLeasingButtons();
        });
      }

      // Step 3 Status & Proses conditionals (PROSES tidak pernah mengubah STATUS otomatis)
      if ($('create_status')) {
        $('create_status').addEventListener('change', () => syncStatusConditionals(true));
      }
      if ($('create_proses')) {
        $('create_proses').addEventListener('change', () => syncStatusConditionals(false));
      }
      ['statusUnit', 'planDo', 'tglDo', 'tglApprove'].forEach(name => {
        const el = $('create_' + name);
        if (el) {
          el.addEventListener('change', () => {
            syncStep3DatePills();
            if (currentStep === 3) renderReview();
          });
        }
      });

      // Success & Error actions
      if ($('btnInputSpkLagi')) {
        $('btnInputSpkLagi').addEventListener('click', () => {
          reset();
        });
      }
      if ($('btnLihatDaftarSpk')) {
        $('btnLihatDaftarSpk').addEventListener('click', () => {
          const targetMonth = lastSavedMonth;
          reset();
          if (targetMonth && $('filterMonth')) $('filterMonth').value = targetMonth;
          if ($('filterScope')) $('filterScope').value = 'all';
          if ($('filterStatus')) $('filterStatus').value = '';
          if ($('searchInput')) $('searchInput').value = '';
          deps.switchTab('progress', false, true);
        });
      }
      if ($('createRetryBtn')) {
        $('createRetryBtn').addEventListener('click', () => {
          if ($('createForm')) $('createForm').requestSubmit();
        });
      }
      if ($('createCheckListBtn')) {
        $('createCheckListBtn').addEventListener('click', () => {
          deps.switchTab('progress', false, true);
        });
      }

      // Leave confirmation modal
      const closeLeave = () => {
        pendingLeaveCallback = null;
        if ($('leaveFormModal') && $('leaveFormModal').open) $('leaveFormModal').close();
      };
      if ($('closeLeaveModal')) $('closeLeaveModal').addEventListener('click', closeLeave);
      if ($('stayOnFormBtn')) $('stayOnFormBtn').addEventListener('click', closeLeave);
      if ($('confirmLeaveFormBtn')) {
        $('confirmLeaveFormBtn').addEventListener('click', () => {
          const cb = pendingLeaveCallback;
          reset();
          closeLeave();
          if (typeof cb === 'function') cb();
        });
      }

      // Browser tab close / reload guard
      global.addEventListener('beforeunload', ev => {
        if (dirty && state.tab === 'input' && $('spkSuccessState') && $('spkSuccessState').hidden) {
          ev.preventDefault();
          ev.returnValue = '';
        }
      });
    }

    return {
      renderFields,
      bindEvents,
      reset,
      goToStep,
      validateStep,
      validateAllSteps,
      collectFormData,
      syncPaymentCards,
      syncPeriodFromTgl,
      syncStatusConditionals,
      showSuccessState,
      hideSuccessState,
      showSubmitError,
      confirmLeaveIfDirty,
      isDirty: () => dirty,
      markClean: () => { dirty = false; },
      getCurrentStep: () => currentStep
    };
  }

  App.SpvInputWizard = {
    create,
    validateStepData,
    serializeWizardPayload,
    stripRupiah,
    formatRupiah,
    isValidDateString
  };
})(typeof window !== 'undefined' ? window : globalThis);
