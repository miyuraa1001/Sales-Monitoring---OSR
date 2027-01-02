/**
 * Portal SPV — Form schema definitions, Jakarta date helpers, and dynamic field builders.
 */
(function (global) {
  'use strict';

  const App = (global.App = global.App || {});
  const { MONTHS, STATUSES } = App.Config;
  const { $, node, textValue } = App.Utils;

  const CUSTOMER_FIELDS = [
    { name: 'sf', label: 'SF', type: 'select', master: 'sf' },
    { name: 'sales', label: 'Sales', type: 'select', master: 'sales' },
    { name: 'namaCustomer', label: 'Nama customer', required: true, placeholder: 'Nama lengkap customer' },
    { name: 'tgl', label: 'Tanggal SPK', placeholder: 'dd/mm', help: 'Format dd/mm atau dd/mm/yyyy.' },
    { name: 'bulan', label: 'Bulan', type: 'select', master: 'bulan', noBlank: true },
    { name: 'cabang', label: 'Cabang', type: 'select', master: 'cabang' },
    { name: 'tipe', label: 'Tipe kendaraan', type: 'select', master: 'tipe' },
    { name: 'varian', label: 'Varian', placeholder: 'Varian kendaraan' },
    { name: 'warna', label: 'Warna', placeholder: 'Warna kendaraan' },
    { name: 'nik', label: 'NIK / tahun unit', placeholder: '2026', inputmode: 'numeric' },
    { name: 'sumberProspek', label: 'Sumber prospek', type: 'select', master: 'sumberProspek' },
    { name: 'kabupaten', label: 'Kabupaten / kota', placeholder: 'Kabupaten atau kota' },
    { name: 'pekerjaan', label: 'Pekerjaan', placeholder: 'Pekerjaan customer' }
  ];

  const PAYMENT_METHODS = ['KREDIT', 'CASH'];
  const LEASING_STATUSES = ['PROSES', 'APPROVE', 'REJECT', 'BATAL'];

  const PAYMENT_FIELDS = [
    { name: 'metodeBayar', label: 'Metode pembayaran', type: 'select', master: 'metodeBayar', noBlank: true },
    { name: 'tandaJadi', label: 'Tanda jadi (Rp)', placeholder: 'Contoh: 5.000.000', inputmode: 'numeric', currency: true, help: 'Nominal aktual yang dibayarkan customer (opsional).' },
    { name: 'leasing', label: 'Leasing 1 / Final', type: 'select', master: 'leasing' },
    { name: 'leasingOther', label: 'Nama Leasing Lainnya (1)', placeholder: 'Tulis nama leasing aktual', hiddenByDefault: true },
    { name: 'inAcc', label: 'In ACC', placeholder: 'Tanggal / info In ACC' },
    { name: 'leasing2', label: 'Leasing 2 (opsional)', type: 'select', master: 'leasingAlt' },
    { name: 'leasing2Other', label: 'Nama Leasing Lainnya (2)', placeholder: 'Tulis nama leasing alternatif 2', hiddenByDefault: true },
    { name: 'leasing3', label: 'Leasing 3 (opsional)', type: 'select', master: 'leasingAlt' },
    { name: 'leasing3Other', label: 'Nama Leasing Lainnya (3)', placeholder: 'Tulis nama leasing alternatif 3', hiddenByDefault: true },
    { name: 'dp', label: 'DP (Rp)', placeholder: 'Contoh: 15.000.000', inputmode: 'numeric', currency: true },
    { name: 'dpDisetujui', label: 'DP disetujui (Rp)', placeholder: 'Contoh: 15.000.000', inputmode: 'numeric', currency: true },
    { name: 'asuransi', label: 'Asuransi', placeholder: 'Jenis / informasi asuransi' }
  ];

  const LEASING_PROGRESS_FIELDS = [
    { name: 'statusLeasing1', label: 'Status Leasing 1', type: 'select', master: 'leasingStatus' },
    { name: 'statusLeasing2', label: 'Status Leasing 2', type: 'select', master: 'leasingStatus' },
    { name: 'statusLeasing3', label: 'Status Leasing 3', type: 'select', master: 'leasingStatus' },
    { name: 'alasanReject', label: 'Alasan reject (jika ada)', placeholder: 'Catatan penolakan leasing', wide: true }
  ];

  const STATUS_FIELDS = [
    { name: 'status', label: 'Status SPK', type: 'select', master: 'status', noBlank: true },
    { name: 'proses', label: 'Proses', type: 'select', master: 'proses' },
    { name: 'tglApprove', label: 'Tanggal approve', placeholder: 'dd/mm' },
    { name: 'statusUnit', label: 'Status unit', type: 'select', master: 'statusUnit' },
    { name: 'planDo', label: 'Plan DO', placeholder: 'dd/mm atau rencana DO' },
    { name: 'tglDo', label: 'Tanggal DO', placeholder: 'dd/mm/yyyy', help: 'Diisi saat status DO (otomatis tanggal hari ini, dapat diedit).' },
    { name: 'doVia', label: 'DO via', placeholder: 'DO melalui' },
    { name: 'infoTerakhir', label: 'Info terakhir', type: 'textarea', placeholder: 'Perkembangan terakhir SPK', wide: true },
    { name: 'keterangan', label: 'Keterangan', type: 'textarea', placeholder: 'Catatan tambahan', wide: true }
  ];

  const CREATE_FIELDS = [...CUSTOMER_FIELDS, ...PAYMENT_FIELDS, ...STATUS_FIELDS];
  const ALL_FIELD_DEFS = [...CREATE_FIELDS, ...LEASING_PROGRESS_FIELDS];
  const EDIT_NAMES = [
    'status', 'tglDo', 'metodeBayar',
    'leasing', 'leasingOther', 'statusLeasing1',
    'leasing2', 'leasing2Other', 'statusLeasing2',
    'leasing3', 'leasing3Other', 'statusLeasing3',
    'dpDisetujui', 'alasanReject',
    'proses', 'tglApprove', 'statusUnit', 'doVia', 'planDo', 'infoTerakhir', 'keterangan'
  ];
  const EDIT_FIELDS = EDIT_NAMES.map(name => ALL_FIELD_DEFS.find(field => field.name === name)).filter(Boolean);

  function parseRupiah(raw) {
    const str = textValue(raw);
    if (!str) return '';
    // Jika data historis non-numerik (mis. "27 JT" atau "30B, 3THN"), pertahankan hanya jika mengandung huruf
    if (/[a-zA-Z]/.test(str) && !/^Rp\.?\s*[\d.,\s]+$/i.test(str)) return str;
    const digits = str.replace(/[^\d]/g, '');
    return digits === '' ? '' : String(Number(digits));
  }

  function formatRupiahDisplay(raw) {
    const str = textValue(raw);
    if (!str) return '';
    if (/[a-zA-Z]/.test(str) && !/^Rp\.?\s*[\d.,\s]+$/i.test(str)) return str;
    const digits = str.replace(/[^\d]/g, '');
    if (digits === '') return '';
    return 'Rp' + Number(digits).toLocaleString('id-ID');
  }

  function normalizeLeasingName(raw) {
    return textValue(raw).replace(/\s+/g, ' ').toUpperCase();
  }

  function nowJakarta() {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).formatToParts(new Date());
    return Object.fromEntries(parts.filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  }

  function currentMonth() {
    return MONTHS[Number(nowJakarta().month) - 1];
  }

  function todayDDMM() {
    const date = nowJakarta();
    return date.day + '/' + date.month;
  }

  function todayDDMMYYYY() {
    const date = nowJakarta();
    return date.day + '/' + date.month + '/' + date.year;
  }

  function todayYYYYMMDD() {
    const date = nowJakarta();
    return date.year + '-' + date.month + '-' + date.day;
  }

  function isoToDDMMYYYY(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(textValue(iso));
    return m ? (m[3] + '/' + m[2] + '/' + m[1]) : textValue(iso);
  }

  function ddmmToIso(raw) {
    const str = textValue(raw);
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(str);
    if (!m) return '';
    const yr = m[3] || nowJakarta().year;
    return yr + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
  }

  function derivePeriodFromDate(value) {
    const str = textValue(value);
    if (!str) return null;
    let mIdx = 0;
    let year = 0;
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
    if (iso) {
      year = Number(iso[1]);
      mIdx = Number(iso[2]);
    } else {
      const dm = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(str);
      if (!dm) return null;
      mIdx = Number(dm[2]);
      year = Number(dm[3] || nowJakarta().year);
    }
    if (mIdx < 1 || mIdx > 12 || year < 1000) return null;
    const bulan = MONTHS[mIdx - 1];
    const pretty = bulan.charAt(0) + bulan.slice(1).toLowerCase();
    return { bulan, tahun: year, label: pretty + ' ' + year };
  }

  function formatDateIndonesian(value) {
    const str = textValue(value);
    if (!str) return '';
    let day = 0, mIdx = 0, year = 0;
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
    if (iso) {
      year = Number(iso[1]); mIdx = Number(iso[2]); day = Number(iso[3]);
    } else {
      const dm = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(str);
      if (!dm) return str;
      day = Number(dm[1]); mIdx = Number(dm[2]); year = Number(dm[3] || nowJakarta().year);
    }
    if (mIdx < 1 || mIdx > 12 || day < 1 || year < 1000) return str;
    const bulan = MONTHS[mIdx - 1];
    const pretty = bulan.charAt(0) + bulan.slice(1).toLowerCase();
    return day + ' ' + pretty + ' ' + year;
  }

  function statusValue(value) {
    return String(value ?? '').trim().toUpperCase();
  }

  function shortDate(value) {
    const data = textValue(value);
    const match = /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(data);
    return match ? match[3] + '/' + match[2] + '/' + match[1] : data;
  }

  function formatDateForEdit(value) {
    return shortDate(value);
  }

  function validDateSPK(value) {
    if (!value) return true;
    const str = textValue(value);
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
    if (iso) {
      const year = Number(iso[1]);
      const month = Number(iso[2]);
      const day = Number(iso[3]);
      if (year < 1000 || month < 1 || month > 12 || day < 1) return false;
      const check = new Date(Date.UTC(year, month - 1, day));
      return check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day;
    }
    const match = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(str);
    if (!match) return false;
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3] || nowJakarta().year);
    if (year < 1000 || month < 1 || month > 12 || day < 1) return false;
    const check = new Date(Date.UTC(year, month - 1, day));
    return check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day;
  }

  function normalizeDateSPK(value) {
    const str = textValue(value);
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
    if (iso) return iso[3] + '/' + iso[2] + '/' + iso[1];
    const match = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(str);
    if (!match) return str;
    return match[1].padStart(2, '0') + '/' + match[2].padStart(2, '0') + (match[3] ? '/' + match[3] : '');
  }

  function fieldValue(row, name) {
    if (!row || typeof row !== 'object') return '';
    if (Object.prototype.hasOwnProperty.call(row, name)) return row[name] ?? '';
    const matchingKey = Object.keys(row).find(key => key.toLowerCase() === name.toLowerCase());
    return matchingKey ? row[matchingKey] ?? '' : '';
  }

  function rowId(row) {
    const primary = textValue(fieldValue(row, 'idSpk'));
    return primary || textValue(fieldValue(row, 'id'));
  }

  function masterOptions(raw) {
    if (!Array.isArray(raw)) return [];
    const items = [];
    const seen = new Set();
    raw.forEach(entry => {
      let value;
      let label;
      if (entry && typeof entry === 'object') {
        value = entry.value ?? entry.nama ?? entry.name ?? entry.label ?? entry.kode ?? entry.id;
        label = entry.label ?? entry.nama ?? entry.name ?? value;
      } else {
        value = entry;
        label = entry;
      }
      value = textValue(value);
      label = textValue(label) || value;
      if (!value || seen.has(value)) return;
      seen.add(value);
      items.push({ value, label });
    });
    return items;
  }

  function fillSelect(select, options, { placeholder = 'Pilih', noBlank = false, selected = '', keepUnknown = false } = {}) {
    const previous = textValue(selected);
    select.replaceChildren();
    if (!noBlank || !options.length) select.append(new Option(placeholder, ''));
    options.forEach(item => select.append(new Option(item.label, item.value)));
    const match =
      options.find(item => item.value === previous) ||
      options.find(item => item.value.toLowerCase() === previous.toLowerCase());
    if (match) select.value = match.value;
    else if (previous && keepUnknown) {
      select.append(new Option(previous, previous));
      select.value = previous;
    } else if (noBlank && options.length) {
      select.value = options[0].value;
    } else {
      select.value = '';
    }
  }

  function buildField(field, prefix, optionsFor) {
    const wrap = node('div', 'field' + (field.wide ? ' field-wide' : ''));
    if (field.hiddenByDefault) wrap.hidden = true;
    const id = prefix + '_' + field.name;
    const label = node('label', 'field-label', field.label);
    label.htmlFor = id;
    if (field.required) {
      label.append(document.createTextNode(' '), node('span', 'required', '*'));
    } else if (field.optional) {
      label.append(node('span', 'field-optional-tag', '(opsional)'));
    }

    let control;
    if (field.type === 'select') {
      control = node('select', 'field-control');
      control.dataset.master = field.master;
      control.dataset.noBlank = field.noBlank ? 'true' : 'false';
      fillSelect(control, optionsFor(field.master), {
        placeholder: 'Pilih ' + field.label.toLowerCase(),
        noBlank: !!field.noBlank
      });
    } else if (field.type === 'textarea') {
      control = node('textarea', 'field-control');
      control.rows = 3;
    } else if (field.type === 'date') {
      control = node('input', 'field-control');
      control.type = 'date';
    } else {
      control = node('input', 'field-control');
      control.type = 'text';
    }

    control.id = id;
    control.name = field.name;
    if (field.placeholder) control.placeholder = field.placeholder;
    if (field.inputmode) control.inputMode = field.inputmode;
    if (field.maxlength) control.maxLength = field.maxlength;
    if (field.list) control.setAttribute('list', field.list);
    if (field.currency) control.dataset.currency = 'true';
    if (field.required) control.required = true;
    wrap.append(label, control);

    if (field.help) {
      const help = node('span', 'field-help', field.help);
      help.id = id + '_help';
      control.setAttribute('aria-describedby', help.id);
      wrap.append(help);
    }

    const errEl = node('p', 'field-error');
    errEl.id = id + '_error';
    errEl.setAttribute('role', 'alert');
    errEl.hidden = true;
    wrap.append(errEl);

    return wrap;
  }

  function disableFields(prefix, fields, disabled) {
    fields.forEach(field => {
      const control = $(prefix + '_' + field.name);
      if (control) control.disabled = disabled;
    });
  }

  function payloadFromForm(form, fields) {
    const data = new FormData(form);
    const result = {};
    fields.forEach(field => {
      const value = data.get(field.name);
      result[field.name] = textValue(value);
    });
    if (Object.prototype.hasOwnProperty.call(result, 'status')) {
      result.status = statusValue(result.status);
    }
    return result;
  }

  App.SpvFields = {
    CUSTOMER_FIELDS,
    PAYMENT_FIELDS,
    LEASING_PROGRESS_FIELDS,
    STATUS_FIELDS,
    CREATE_FIELDS,
    ALL_FIELD_DEFS,
    EDIT_FIELDS,
    STATUSES,
    PAYMENT_METHODS,
    LEASING_STATUSES,
    nowJakarta,
    currentMonth,
    todayDDMM,
    todayDDMMYYYY,
    todayYYYYMMDD,
    isoToDDMMYYYY,
    ddmmToIso,
    derivePeriodFromDate,
    formatDateIndonesian,
    statusValue,
    shortDate,
    formatDateForEdit,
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
  };
})(window);
