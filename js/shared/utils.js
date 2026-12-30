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

  /* ========================================================================
     Top Progress Bar (#4 — Auto-driven by gasRequest)
     ======================================================================== */

  let progressBarEl = null;
  let progressFillEl = null;
  let activeRequestCount = 0;
  let progressTrickleTimer = null;
  let progressHideTimer = null;
  let progressValue = 0;

  function ensureProgressBar() {
    if (progressBarEl || !document.body) return progressBarEl;
    progressBarEl = node('div', 'top-progress');
    progressBarEl.id = 'topProgressBar';
    progressBarEl.setAttribute('aria-hidden', 'true');
    progressFillEl = node('div', 'top-progress-fill');
    progressBarEl.append(progressFillEl);
    document.body.prepend(progressBarEl);
    return progressBarEl;
  }

  function setProgressWidth(pctValue) {
    progressValue = Math.max(0, Math.min(100, pctValue));
    if (progressFillEl) progressFillEl.style.width = progressValue + '%';
  }

  const progressBar = {
    start() {
      activeRequestCount++;
      if (activeRequestCount > 1) return;
      ensureProgressBar();
      if (!progressBarEl) return;
      global.clearTimeout(progressHideTimer);
      global.clearInterval(progressTrickleTimer);
      setProgressWidth(18);
      progressBarEl.classList.add('is-active');
      progressTrickleTimer = global.setInterval(() => {
        if (progressValue < 86) {
          setProgressWidth(progressValue + (90 - progressValue) * 0.16);
        }
      }, 240);
    },
    done() {
      activeRequestCount = Math.max(0, activeRequestCount - 1);
      if (activeRequestCount > 0) return;
      global.clearInterval(progressTrickleTimer);
      if (!progressBarEl) return;
      setProgressWidth(100);
      progressHideTimer = global.setTimeout(() => {
        if (activeRequestCount === 0 && progressBarEl) {
          progressBarEl.classList.remove('is-active');
          global.setTimeout(() => {
            if (activeRequestCount === 0) setProgressWidth(0);
          }, 190);
        }
      }, 180);
    }
  };

  /* ========================================================================
     Button Loading State (#2 — Anti Width Jump + Brief Success Tick)
     ======================================================================== */

  function setButtonLoading(button, busy, idleText, busyText, iconName) {
    if (!button) return;
    if (button._successTimer) {
      global.clearTimeout(button._successTimer);
      button._successTimer = null;
      button.classList.remove('is-success');
    }
    if (busy) {
      const rect = button.getBoundingClientRect();
      if (rect && rect.width > 0) {
        button.style.minWidth = Math.ceil(rect.width) + 'px';
      }
      button.replaceChildren();
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      const spinner = node('span', 'spinner');
      spinner.setAttribute('aria-hidden', 'true');
      button.append(spinner, node('span', '', busyText));
    } else {
      button.replaceChildren();
      button.disabled = false;
      button.setAttribute('aria-busy', 'false');
      if (iconName) button.append(icon(iconName));
      button.append(node('span', '', idleText));
      button.style.minWidth = '';
    }
    refreshIcons();
  }

  function flashButtonSuccess(button, successText, idleText, iconName, durationMs = 1300) {
    if (!button) return;
    if (button._successTimer) global.clearTimeout(button._successTimer);
    const rect = button.getBoundingClientRect();
    if (rect && rect.width > 0) {
      button.style.minWidth = Math.ceil(rect.width) + 'px';
    }
    button.classList.add('is-success');
    button.replaceChildren(icon('check'), node('span', '', successText || 'Tersimpan'));
    refreshIcons();
    button._successTimer = global.setTimeout(() => {
      button._successTimer = null;
      button.classList.remove('is-success');
      if (!button.getAttribute('aria-busy') || button.getAttribute('aria-busy') === 'false') {
        button.replaceChildren();
        if (iconName) button.append(icon(iconName));
        button.append(node('span', '', idleText));
        button.style.minWidth = '';
        refreshIcons();
      }
    }, durationMs);
  }

  /* ========================================================================
     Copy-to-Clipboard Tick (#5 — Inline Check Feedback without Pop-up)
     ======================================================================== */

  async function copyWithTick(textToCopy, button, idleLabel = 'Salin', doneLabel = 'Tersalin!') {
    const content = textValue(textToCopy);
    if (!content || !button) return false;
    let copied = false;
    try {
      if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === 'function') {
        await global.navigator.clipboard.writeText(content);
        copied = true;
      }
    } catch (_) {
      // Fallback di bawah
    }
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = content;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.append(ta);
        ta.select();
        copied = document.execCommand('copy');
        ta.remove();
      } catch (_) {
        copied = false;
      }
    }
    if (!copied) return false;

    if (button._copyTimer) global.clearTimeout(button._copyTimer);
    button.classList.add('is-copied');
    button.replaceChildren(icon('check'), node('span', '', doneLabel));
    refreshIcons();
    button._copyTimer = global.setTimeout(() => {
      button._copyTimer = null;
      button.classList.remove('is-copied');
      button.replaceChildren(icon('copy'), node('span', '', idleLabel));
      refreshIcons();
    }, 1500);
    return true;
  }

  /* ========================================================================
     Toast Notification (#3 — Slide-in + Countdown Bar, Pause on Hover)
     ======================================================================== */

  function showToast(region, type, title, message = '') {
    if (!region) return;
    const duration = type === 'error' ? 9000 : 4800;
    const item = node('div', 'toast');
    item.dataset.type = type;
    item.style.setProperty('--toast-duration', duration + 'ms');
    item.setAttribute('role', type === 'error' ? 'alert' : 'status');

    const symbol = node('div', 'toast-symbol');
    symbol.append(icon(type === 'error' ? 'circle-alert' : type === 'success' ? 'circle-check' : 'info'));
    const copy = node('div', 'toast-copy');
    copy.append(node('div', 'toast-title', title));
    if (message) copy.append(node('p', 'toast-message', message));

    const removeToast = () => {
      if (item._removed) return;
      item._removed = true;
      item.classList.add('is-leaving');
      global.setTimeout(() => item.remove(), 160);
    };

    const close = node('button', 'toast-close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Tutup notifikasi');
    close.append(icon('x'));
    close.addEventListener('click', removeToast);

    const bar = node('span', 'toast-progress');
    bar.setAttribute('aria-hidden', 'true');
    bar.addEventListener('animationend', removeToast, { once: true });

    item.append(symbol, copy, close, bar);
    region.prepend(item);
    while (region.children.length > 3) region.lastElementChild.remove();
    refreshIcons();

    // Fallback jika prefers-reduced-motion menonaktifkan animationend
    if (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      global.setTimeout(removeToast, duration);
    }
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

    progressBar.start();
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
      progressBar.done();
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
    progressBar,
    setButtonLoading,
    flashButtonSuccess,
    copyWithTick,
    showToast,
    gasRequest
  };
})(window);
