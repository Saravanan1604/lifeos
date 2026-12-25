// atworth Service Worker - v757.0
const CACHE = 'lifeos-v757';

// Allow the page to tell a waiting SW to activate immediately
self.addEventListener('message', e => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});
const ASSETS = [
  '/',
  '/index.html',
  '/offline.html',
  '/privacy.html',
  '/terms.html',
  '/css/styles.css',
  '/css/calc.css',
  '/css/premium.css',
  '/css/mobile.css',
  '/js/storage.js',
  '/js/money.js',
  '/js/core.js',
  '/js/dashboard.js',
  '/js/finance.js',
  '/js/bank-tracker.js',
  '/js/life.js',
  '/js/growth.js',
  '/js/ai.js',
  '/js/calculator.js',
  '/js/features.js',
  '/js/premium.js',
  '/js/autocat.js',
  '/js/transfers.js',
  '/js/dupes.js',
  '/js/select.js',
  '/js/categories.js',
  '/js/pages.js',
  '/js/help.js',
  '/js/voice.js',
  '/js/applock.js',
  '/js/onboarding.js',
  '/js/layout.js',
  '/js/notes.js',
  '/js/widgets.js',
  '/js/custom-pages.js',
  '/js/yearly.js',
  '/js/heatmap.js',
  '/js/smart.js',
  '/js/debtplan.js',
  '/js/home.js',
  '/js/assistant.js',
  '/js/analytics2.js',
  '/js/automation.js',
  '/js/guide.js',
  '/js/motion.js',
  '/js/limits.js',
  '/js/settings2.js',
  '/js/pages2.js',
  '/js/assets2.js',
  '/js/detail2.js',
  '/js/cleanup.js',
  '/js/analytics3.js',
  '/js/demo.js',
  '/js/desk.js',
  '/js/secure.js',
  '/js/recap.js',
  '/js/quickadd.js',
  '/js/budgetsuggest.js',
  '/js/logs2.js',
  '/js/banks2.js',
  '/js/bills2.js',
  '/js/budgets2.js',
  '/js/datacheck.js',
  '/js/shotimport.js',
  '/js/digest.js',
  '/js/purchases.js',
  '/js/renewals.js',
  '/js/split.js',
  '/js/upcoming.js',
  '/js/syncstatus.js',
  '/js/init.js',
  '/manifest.json',
  '/icons/emblem.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap',
  'https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js',
  'https://cdn.jsdelivr.net/npm/chartjs-chart-sankey@0.12.1/dist/chartjs-chart-sankey.min.js'
];

// Install — cache all core assets
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(cache =>
      // Cache each asset individually so one failure (404 / CDN hiccup) can't
      // reject the whole batch the way cache.addAll() does (it's atomic).
      Promise.allSettled(
        ASSETS.map(u => cache.add(new Request(u, { cache: 'reload' })))
      )
    ).then(() => self.skipWaiting())
     .catch(() => self.skipWaiting())
  );
});

// Activate — clear old caches
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Fetch — network first, fall back to cache
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // Never cache the sync API: a stale cached /api/me made the app think it was
  // "synced" with old data whenever the network blipped.
  const u = new URL(e.request.url);
  if (u.pathname.startsWith('/api/') || /onrender\.com$/.test(u.hostname) || u.hostname === 'www.googleapis.com' || u.hostname.endsWith('.google.com')) return;
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE).then(cache => cache.put(e.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(e.request).then(hit => {
        if (hit) return hit;
        // Offline with nothing cached: serve the SPA shell for page loads,
        // and the offline page as the last resort — never a blank screen.
        if (e.request.mode === 'navigate') {
          return caches.match('/index.html').then(idx => idx || caches.match('/offline.html'));
        }
        return undefined;
      }))
  );
});
