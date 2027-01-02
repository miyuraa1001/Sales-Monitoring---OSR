/**
 * Shared NPK Authentication & Role/Team Session Manager.
 * Authenticates users against Master_Data (NAMA, NPK, CABANG, ROLE) via `/api/gas?action=loginNpk`
 * or local DEMO_USERS when running offline via file://.
 */
(function (global) {
  'use strict';

  const App = (global.App = global.App || {});
  const {
    DEMO_MODE,
    DEMO_USERS,
    STORAGE_KEYS,
    resolveBranchCode,
    getBranchInfo
  } = App.Config;
  const {
    node,
    icon,
    refreshIcons,
    textValue,
    upper,
    setButtonLoading,
    gasRequest
  } = App.Utils;

  function normalizeNpk(value) {
    return String(value === undefined || value === null ? '' : value).trim().toUpperCase();
  }

  function normalizeTeam(value) {
    return upper(value).replace(/^(TEAM|SF)\s+/i, '').trim();
  }

  function teamMatches(value, targetTeam) {
    const a = normalizeTeam(value);
    const b = normalizeTeam(targetTeam);
    if (!a || !b) return false;
    return a === b || a.includes(b) || b.includes(a);
  }

  function inferSpvTeam(nama, teamList) {
    const cleanName = upper(nama);
    if (!cleanName || !Array.isArray(teamList) || !teamList.length) return '';
    const tokens = cleanName.split(/\s+/).filter(t => t.length >= 3);
    for (let i = 0; i < teamList.length; i++) {
      const team = upper(teamList[i]);
      const core = normalizeTeam(team);
      if (!core) continue;
      if (core === cleanName || cleanName.includes(core)) return team;
      if (tokens.some(tok => core === tok || core.includes(tok))) return team;
    }
    return '';
  }

  function normalizeUser(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const npk = normalizeNpk(raw.npk);
    const nama = textValue(raw.nama);
    const roleRaw = upper(raw.role);
    const role = (roleRaw === 'ADMIN' || roleRaw === 'KACAB' || roleRaw === 'ADH') ? 'ADMIN' : 'SPV';
    const branch = resolveBranchCode(raw.branch || raw.cabang);
    const token = textValue(raw.token);
    const expiresAt = textValue(raw.expiresAt);
    if (!npk || !nama) return null;
    // Cek masa berlaku sesi jika tersedia
    if (expiresAt) {
      const expMs = Date.parse(expiresAt);
      if (Number.isFinite(expMs) && Date.now() > expMs) return null;
    }
    return {
      npk,
      nama,
      cabang: upper(raw.cabang || branch),
      branch,
      role,
      teamSf: upper(raw.teamSf || ''),
      token,
      expiresAt
    };
  }

  function getSession() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.authSession);
      if (!raw) return null;
      const parsed = normalizeUser(JSON.parse(raw));
      if (!parsed) {
        clearSession();
        return null;
      }
      // Pada mode live, sesi wajib memiliki token bertanda tangan dari backend
      if (!DEMO_MODE && !parsed.token) {
        clearSession();
        return null;
      }
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function getSessionToken() {
    const session = getSession();
    return session && session.token ? session.token : '';
  }

  function saveSession(user) {
    const normalized = normalizeUser(user);
    if (!normalized) return null;
    try {
      localStorage.setItem(STORAGE_KEYS.authSession, JSON.stringify(normalized));
    } catch (_) {
      // Abaikan jika localStorage tidak tersedia
    }
    return normalized;
  }

  function clearSession() {
    try {
      localStorage.removeItem(STORAGE_KEYS.authSession);
    } catch (_) {
      // Abaikan
    }
  }

  async function loginWithNpk(rawNpk, rawPin) {
    const npk = normalizeNpk(rawNpk);
    const pin = textValue(rawPin);
    if (!npk) {
      throw new Error('Silakan masukkan NPK Anda terlebih dahulu.');
    }
    if (!pin) {
      throw new Error('Silakan masukkan PIN Anda terlebih dahulu.');
    }

    if (DEMO_MODE) {
      const found = (DEMO_USERS || []).find(u => normalizeNpk(u.npk) === npk);
      if (!found || textValue(found.pin || '123456') !== pin) {
        throw new Error('NPK atau PIN tidak valid pada data demo (PIN demo: 123456).');
      }
      if (upper(found.statusAktif || 'AKTIF') !== 'AKTIF') {
        throw new Error('Akun demo berstatus nonaktif.');
      }
      const exp = new Date(Date.now() + 12 * 3600 * 1000).toISOString();
      return saveSession({ ...found, token: 'DEMO-TOKEN-' + npk, expiresAt: exp });
    }

    const res = await gasRequest('loginNpk', {
      post: { action: 'loginNpk', npk, pin },
      timeoutMs: 25000
    });
    if (!res || !res.user || !res.token) {
      throw new Error('Respons login dari server tidak valid.');
    }
    const user = saveSession({
      ...res.user,
      token: res.token,
      expiresAt: res.expiresAt || ''
    });
    if (!user) {
      throw new Error('Data akun tidak lengkap di Master_Users.');
    }
    return user;
  }

  function renderUserChip(container, user, onLogout) {
    if (!container) return;
    if (!user) {
      container.hidden = true;
      container.replaceChildren();
      return;
    }
    const branchInfo = getBranchInfo(user.branch);
    const metaParts = [user.role];
    if (user.role === 'SPV') {
      metaParts.push(branchInfo.code);
      if (user.teamSf) metaParts.push(user.teamSf);
    } else {
      metaParts.push('Multi-Cabang');
    }

    const avatarIcon = node('span', 'user-chip-avatar');
    avatarIcon.append(icon('circle-user-round'));

    const info = node('div', 'user-chip-info');
    info.append(
      node('span', 'user-chip-name', user.nama),
      node('span', 'user-chip-meta', metaParts.join(' · '))
    );

    const logoutBtn = node('button', 'btn-logout');
    logoutBtn.type = 'button';
    logoutBtn.title = 'Keluar dari akun';
    logoutBtn.setAttribute('aria-label', 'Keluar dari akun ' + user.nama);
    logoutBtn.append(icon('log-out'), node('span', 'logout-label', 'Keluar'));
    logoutBtn.addEventListener('click', () => {
      clearSession();
      if (typeof onLogout === 'function') onLogout();
    });

    container.replaceChildren(avatarIcon, info, logoutBtn);
    container.hidden = false;
    refreshIcons();
  }

  function mountLoginGate(options) {
    const {
      gateEl,
      mainEl,
      headerControlsEl,
      userChipEl,
      requiredRole,
      onAuthenticated,
      onLogout
    } = options;

    const form = gateEl.querySelector('#loginForm');
    const npkInput = gateEl.querySelector('#loginNpkInput');
    const pinInput = gateEl.querySelector('#loginPinInput');
    const submitBtn = gateEl.querySelector('#loginSubmitBtn');
    const errorBox = gateEl.querySelector('#loginError');
    const demoHint = gateEl.querySelector('#loginDemoHint');

    if (demoHint) {
      demoHint.hidden = !DEMO_MODE;
    }

    function showError(message, extraLinkHref, extraLinkLabel) {
      errorBox.replaceChildren();
      errorBox.append(node('span', '', message));
      if (extraLinkHref && extraLinkLabel) {
        const link = node('a', 'auth-error-link', extraLinkLabel);
        link.href = extraLinkHref;
        errorBox.append(' ', link);
      }
      errorBox.hidden = false;
    }

    function clearError() {
      errorBox.hidden = true;
      errorBox.replaceChildren();
    }

    function isRoleAllowed(user) {
      if (!requiredRole || requiredRole === 'ANY') return true;
      if (requiredRole === 'ADMIN') return user.role === 'ADMIN';
      // Portal SPV dapat diakses oleh SPV maupun ADMIN
      return user.role === 'SPV' || user.role === 'ADMIN';
    }

    function showGate(errorMessage, linkHref, linkLabel) {
      if (mainEl) mainEl.hidden = true;
      if (headerControlsEl) headerControlsEl.hidden = true;
      renderUserChip(userChipEl, null);
      gateEl.hidden = false;
      if (errorMessage) showError(errorMessage, linkHref, linkLabel);
      else clearError();
      if (npkInput) {
        npkInput.value = '';
        global.setTimeout(() => npkInput.focus(), 30);
      }
      if (pinInput) pinInput.value = '';
    }

    function enterApp(user) {
      gateEl.hidden = true;
      if (mainEl) mainEl.hidden = false;
      if (headerControlsEl) headerControlsEl.hidden = false;
      renderUserChip(userChipEl, user, () => {
        if (typeof onLogout === 'function') onLogout();
        showGate();
      });
      if (typeof onAuthenticated === 'function') onAuthenticated(user);
    }

    let submitting = false;

    if (npkInput) npkInput.addEventListener('input', clearError);
    if (pinInput) pinInput.addEventListener('input', clearError);

    if (form) {
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (submitting) return;
        clearError();
        const rawNpk = npkInput ? npkInput.value : '';
        const rawPin = pinInput ? pinInput.value : '';
        if (!normalizeNpk(rawNpk)) {
          showError('Silakan masukkan NPK Anda terlebih dahulu.');
          if (npkInput) npkInput.focus();
          return;
        }
        if (!textValue(rawPin)) {
          showError('Silakan masukkan PIN Anda terlebih dahulu.');
          if (pinInput) pinInput.focus();
          return;
        }

        submitting = true;
        if (npkInput) npkInput.disabled = true;
        if (pinInput) pinInput.disabled = true;
        setButtonLoading(submitBtn, true, 'Masuk', 'Memverifikasi…', 'log-in');

        try {
          const user = await loginWithNpk(rawNpk, rawPin);
          if (!isRoleAllowed(user)) {
            clearSession();
            showError(
              'Akun ' + user.nama + ' (' + user.role + ') tidak memiliki akses ke Executive Monitoring.',
              'spv.html',
              'Buka Portal SPV →'
            );
            return;
          }
          enterApp(user);
        } catch (error) {
          showError(error.message || 'Gagal memverifikasi NPK & PIN.');
          if (pinInput) {
            pinInput.value = '';
            pinInput.focus();
          } else if (npkInput) {
            npkInput.focus();
          }
        } finally {
          submitting = false;
          if (npkInput) npkInput.disabled = false;
          if (pinInput) pinInput.disabled = false;
          setButtonLoading(submitBtn, false, 'Masuk', 'Memverifikasi…', 'log-in');
        }
      });
    }

    // Cek sesi tersimpan saat halaman dibuka — selalu gunakan halaman login utama index.html
    const existing = getSession();
    if (existing && isRoleAllowed(existing)) {
      enterApp(existing);
    } else {
      if (existing && !isRoleAllowed(existing)) {
        // Jika SPV mencoba membuka admin.html, arahkan ke spv.html atau index.html
        global.location.replace(existing.role === 'SPV' ? 'spv.html' : 'index.html');
      } else {
        global.location.replace('index.html');
      }
      return { showGate, enterApp };
    }

    return { showGate, enterApp };
  }

  App.Auth = {
    normalizeNpk,
    normalizeTeam,
    teamMatches,
    inferSpvTeam,
    getSession,
    getSessionToken,
    saveSession,
    clearSession,
    loginWithNpk,
    renderUserChip,
    mountLoginGate
  };
})(window);
