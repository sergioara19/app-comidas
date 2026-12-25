/* ==========================================================================
   MesaViva · Service Worker (Offline-First con revalidación sin caché HTTP obsoleta)
   ========================================================================== */
const CACHE_NAME = 'mesaviva-pwa-v28';

const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './src/styles/tokens.css?v=28',
  './src/styles/base.css?v=28',
  './src/styles/components.css?v=28',
  './src/main.js?v=28',
  './src/data/seedData.js',
  './src/state/store.js',
  './src/domain/constants.js',
  './src/domain/mealModel.js',
  './src/domain/normalizer.js',
  './src/domain/defrostEngine.js',
  './src/domain/shoppingEngine.js',
  './src/domain/listonicImporter.js',
  './src/domain/importParser.js',
  './src/domain/recipeEngine.js',
  './src/services/firebaseConfig.js',
  './src/services/syncAdapter.js',
  './src/services/aiRecipeService.js',
  './src/services/productScanService.js',
  './src/services/whatsappAlertService.js',
  './src/ui/uiHelpers.js',
  './src/ui/views/menuView.js',
  './src/ui/views/fridgeView.js',
  './src/ui/views/freezerView.js',
  './src/ui/views/shoppingView.js',
  './src/ui/views/scannerSheet.js',
  './src/ui/views/recipesView.js',
  './src/ui/views/settingsSheet.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          APP_SHELL_ASSETS.map((url) =>
            fetch(new Request(url, { cache: 'reload' })).then((res) => {
              if (res && res.ok) return cache.put(url, res);
              return undefined;
            })
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Network-first con cache:'no-cache' (revalida ETag contra GitHub Pages y evita mezclar
  // HTML nuevo con CSS/JS antiguos del cache HTTP de 10 min) + respaldo offline en Cache API.
  event.respondWith(
    fetch(request, { cache: 'no-cache' })
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() =>
        caches.match(request).then((cached) => {
          if (cached) return cached;
          if (request.mode === 'navigate') return caches.match('./index.html');
          return new Response('', { status: 503, statusText: 'Offline' });
        })
      )
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || './index.html#menu';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.focus();
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
