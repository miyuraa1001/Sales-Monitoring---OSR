/**
 * PWA Registration & Cross-Platform Install Manager (Android, Desktop, iOS).
 * Registers `/sw.js` safely on HTTP(S) origins only (no-op on file:// Demo Mode).
 */
(function (global) {
  'use strict';

  const App = (global.App = global.App || {});
  let deferredPrompt = null;

  function isStandalone() {
    return (
      (global.matchMedia && global.matchMedia('(display-mode: standalone)').matches) ||
      global.navigator.standalone === true
    );
  }

  function isIosSafari() {
    const ua = global.navigator.userAgent || '';
    const isIos = /iPad|iPhone|iPod/.test(ua) || (global.navigator.platform === 'MacIntel' && global.navigator.maxTouchPoints > 1);
    const isWebkit = /WebKit/i.test(ua);
    const isOtherIosBrowser = /CriOS|FxiOS|OPiOS|EdgiOS/i.test(ua);
    return isIos && isWebkit && !isOtherIosBrowser;
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in global.navigator)) return;
    if (global.location.protocol !== 'https:' && global.location.hostname !== 'localhost' && global.location.hostname !== '127.0.0.1') {
      return;
    }
    global.addEventListener('load', () => {
      global.navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
        // Abaikan jika browser memblokir pendaftaran SW
      });
    });
  }

  function updateInstallButtons() {
    const triggers = document.querySelectorAll('[data-pwa-install]');
    if (!triggers.length) return;

    if (isStandalone()) {
      triggers.forEach(el => { el.hidden = true; });
      return;
    }

    const canNativePrompt = Boolean(deferredPrompt);
    const canIosGuide = !canNativePrompt && isIosSafari();

    triggers.forEach(el => {
      el.hidden = !(canNativePrompt || canIosGuide);
      const label = el.querySelector('[data-pwa-install-label]');
      if (label) {
        label.textContent = canIosGuide ? 'Pasang di Layar Utama' : 'Install Aplikasi';
      }
    });
  }

  async function triggerInstall() {
    if (deferredPrompt) {
      try {
        deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') {
          deferredPrompt = null;
          updateInstallButtons();
        }
      } catch (_) {
        // Abaikan jika prompt dibatalkan
      }
      return;
    }

    if (isIosSafari()) {
      const dialog = document.getElementById('iosInstallModal');
      if (dialog && typeof dialog.showModal === 'function') {
        dialog.showModal();
      }
    }
  }

  function initPwa() {
    registerServiceWorker();

    global.addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      deferredPrompt = event;
      updateInstallButtons();
    });

    global.addEventListener('appinstalled', () => {
      deferredPrompt = null;
      updateInstallButtons();
    });

    document.addEventListener('DOMContentLoaded', () => {
      document.querySelectorAll('[data-pwa-install]').forEach(btn => {
        btn.addEventListener('click', triggerInstall);
      });

      const iosModal = document.getElementById('iosInstallModal');
      if (iosModal) {
        iosModal.querySelectorAll('[data-close-ios-modal]').forEach(btn => {
          btn.addEventListener('click', () => iosModal.close());
        });
        iosModal.addEventListener('click', event => {
          if (event.target === iosModal) iosModal.close();
        });
      }

      updateInstallButtons();
    });
  }

  initPwa();

  App.Pwa = {
    isStandalone,
    isIosSafari,
    triggerInstall
  };
})(window);
