/**
 * Service Worker — Sales Monitoring & OSR (Astra Daihatsu Lampung)
 *
 * KEBIJAKAN KEAMANAN CACHE:
 *   - HANYA menyimpan aset statis publik (ikon, gambar, CSS, JS, manifest).
 *   - TIDAK PERNAH meng-cache endpoint API (/api/*), respons Google Apps Script,
 *     data penjualan/SPK, NPK, token, session, maupun request POST/non-GET.
 */
'use strict';

const CACHE_VERSION = 'sales-osr-static-v11';

const PRECACHE_ASSETS = [
  '/manifest.webmanifest',
  '/icons/favicon.svg',
  '/icons/favicon-32x32.png',
  '/icons/favicon-16x16.png',
  '/icons/apple-touch-icon.png',
  '/icons/icon-192x192.png',
  '/icons/icon-512x512.png',
  '/icons/icon-maskable-192x192.png',
  '/icons/icon-maskable-512x512.png',
  '/assets/images/daihatsu-symbol.png',
  '/assets/images/daihatsu-wordmark.png',
  '/assets/login/login-background-animated.svg',
  '/assets/login/login-background-static.svg',
  '/assets/login/dashboard-animated.svg',
  '/assets/login/dashboard-static.svg',
  '/css/base.css',
  '/css/portal.css'
];

const STATIC_EXT_PATTERN = /\.(?:css|js|svg|png|ico|webp|jpg|jpeg|woff2|webmanifest)$/i;

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then(cache => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => key !== CACHE_VERSION)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;

  // Hanya tangani GET
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Jangan pernah intercept cross-origin atau endpoint API / query sensitif
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (url.search && /(?:action|npk|secret|token|session|auth)/i.test(url.search)) return;

  // Navigasi HTML: Network-first agar halaman & pembaruan selalu segar
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => caches.match(url.pathname))
    );
    return;
  }

  // Hanya cache aset statis dengan ekstensi aman (tanpa query string)
  if (!STATIC_EXT_PATTERN.test(url.pathname) || url.search) return;

  // Ikon & gambar: Cache-first dengan fallback network
  if (url.pathname.startsWith('/icons/') || url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then(cached => {
        if (cached) return cached;
        return fetch(req).then(res => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then(cache => cache.put(req, copy));
          }
          return res;
        });
      })
    );
    return;
  }

  // CSS / JS / Manifest: Network-first agar rilis terbaru langsung aktif, fallback cache saat offline
  event.respondWith(
    fetch(req)
      .then(res => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then(cache => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
