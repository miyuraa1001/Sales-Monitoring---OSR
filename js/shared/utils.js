/**
 * Shared DOM helpers, string/number formatters, UI feedback, and GAS HTTP client.
 */
(function (global) {
  'use strict';

  const App = (global.App = global.App || {});
  const { API_ENDPOINT, DEMO_MODE, getActiveBranch } = App.Config;

  const $ = id => document.getElementById(id);

  function node(tag, className = '', value) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (value !== undefined && value !== null) el.textContent = String(value);
    return el;
  }

  function icon(name) {
    const el = node('i', 'icon');
    el.setAttribute('data-lucide', name);
    el.setAttribute('aria-hidden', 'true');
    return el;
  }

  function refreshIcons() {
    if (global.lucide && typeof global.lucide.createIcons === 'function') {
      global.lucide.createIcons({
        attrs: { 'stroke-width': 1.75, width: 17, height: 17, 'aria-hidden': 'true' }
      });
    }
  }

  function text(id, value) {
    const el = $(id);
    if (el) el.textContent = value;
  }

  function textValue(value) {
    return value == null ? '' : String(value).trim();
  }

  function upper(value) {
    return textValue(value).toLocaleUpperCase('id-ID');
  }

  function canonical(value) {
    return upper(value).replace(/[^A-Z0-9]/g, '');
  }

  function nameKey(value) {
    return textValue(value).replace(/\s+/g, ' ').toLocaleLowerCase('id-ID');
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function isHttpUrl(value) {
    try {
      return ['http:', 'https:'].includes(new URL(value).protocol);
    } catch (_) {
      return false;
    }
  }

  function readValue(row, ...keys) {
    if (!row || typeof row !== 'object') return '';
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(row, key)) {
        const value = row[key];
        if (value !== null && value !== undefined && textValue(value) !== '') return value;
      }
      const match = Object.keys(row).find(candidate => canonical(candidate) === canonical(key));
      if (match && row[match] !== null && row[match] !== undefined && textValue(row[match]) !== '') {
        return row[match];
      }
    }
    return '';
  }

  function integerTarget(value) {
    if (value === '' || value === null || value === undefined) return 0;
    const n = Number(value);
    return Number.isSafeInteger(n) && n >= 0 ? n : 0;
  }

  const numberFormatter = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
  const percentFormatter = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: 1 });

  const fmt = value => (value === null || value === undefined ? '—' : numberFormatter.format(value));
  const pct = value => (value === null || value === undefined ? '—' : percentFormatter.format(value) + '%');
  const ratio = (numerator, denominator) => (denominator > 0 ? (numerator / denominator) * 100 : null);
  const clampPercent = value => (value === null || !Number.isFinite(value) ? 0 : Math.max(0, Math.min(100, value)));

  function setButtonLoading(button, busy, idleText, busyText, iconName) {
    button.replaceChildren();
    button.disabled = busy;
    button.setAttribute('aria-busy', String(busy));
    if (busy) {
      const spinner = node('span', 'spinner');
      spinner.setAttribute('aria-hidden', 'true');
      button.append(spinner, node('span', '', busyText));
    } else {
      if (iconName) button.append(icon(iconName));
      button.append(node('span', '', idleText));
    }
    refreshIcons();
  }

  function showToast(region, type, title, message = '') {
    if (!region) return;
    const item = node('div', 'toast');
    item.dataset.type = type;
    item.setAttribute('role', type === 'error' ? 'alert' : 'status');
    const symbol = node('div', 'toast-symbol');
    symbol.append(icon(type === 'error' ? 'circle-alert' : type === 'success' ? 'circle-check' : 'info'));
    const copy = node('div', 'toast-copy');
    copy.append(node('div', 'toast-title', title));
    if (message) copy.append(node('p', 'toast-message', message));
    const close = node('button', 'toast-close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Tutup notifikasi');
    close.append(icon('x'));
    close.addEventListener('click', () => item.remove());
    item.append(symbol, copy, close);
    region.prepend(item);
    while (region.children.length > 3) region.lastElementChild.remove();
    refreshIcons();
    global.setTimeout(() => item.remove(), type === 'error' ? 10000 : 5000);
  }

  async function gasRequest(action, { query = {}, post = null, branch = null, timeoutMs = 30000 } = {}) {
    if (DEMO_MODE) throw new Error('Mode demo aktif (file lokal).');

    const activeBranch = branch || getActiveBranch();
    const url = new URL(API_ENDPOINT, global.location.origin);
    const controller = new AbortController();
    const timer = global.setTimeout(() => controller.abort(), timeoutMs);
    const sessionToken = (action !== 'loginNpk' && App.Auth && typeof App.Auth.getSessionToken === 'function')
      ? App.Auth.getSessionToken()
      : '';
    const baseHeaders = {};
    if (sessionToken) baseHeaders['X-Session-Token'] = sessionToken;

    let init = { method: 'GET', headers: baseHeaders, signal: controller.signal, redirect: 'follow', cache: 'no-store' };

    if (post) {
      init = {
        method: 'POST',
        headers: { ...baseHeaders, 'Content-Type': 'application/json;charset=UTF-8' },
        body: JSON.stringify({ ...post, branch: post.branch || activeBranch }),
        signal: controller.signal,
        redirect: 'follow',
        cache: 'no-store'
      };
    } else {
      url.searchParams.set('action', action);
      url.searchParams.set('branch', activeBranch);
      Object.entries(query).forEach(([key, value]) => url.searchParams.set(key, String(value)));
    }

    try {
      const response = await fetch(url.toString(), init);
      let data = null;
      try {
        data = await response.json();
      } catch (_) {
        if (!response.ok) throw new Error('Server merespons HTTP ' + response.status + '.');
        throw new Error('Respons server bukan JSON yang valid. Periksa konfigurasi deployment.');
      }
      if (!response.ok || !data || data.ok !== true) {
        const detail = data && (data.message || data.error);
        const msg = typeof detail === 'string' && detail ? detail : 'Server menolak permintaan (HTTP ' + response.status + ').';
        if ((response.status === 401 || /^Unauthorized:/i.test(msg)) && App.Auth && typeof App.Auth.clearSession === 'function') {
          App.Auth.clearSession();
        }
        throw new Error(msg);
      }
      return data;
    } catch (error) {
      if (error.name === 'AbortError') {
        throw new Error('Waktu koneksi habis. Periksa jaringan dan coba muat ulang; verifikasi hasil sebelum mengulang penyimpanan.');
      }
      if (error instanceof TypeError) {
        throw new Error('Gagal terhubung ke server API. Periksa koneksi jaringan Anda.');
      }
      throw error;
    } finally {
      global.clearTimeout(timer);
    }
  }

  App.Utils = {
    $,
    node,
    icon,
    refreshIcons,
    text,
    textValue,
    upper,
    canonical,
    nameKey,
    clone,
    isHttpUrl,
    readValue,
    integerTarget,
    fmt,
    pct,
    ratio,
    clampPercent,
    setButtonLoading,
    showToast,
    gasRequest
  };
})(window);
