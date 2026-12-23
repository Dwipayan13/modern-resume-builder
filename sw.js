const CACHE_NAME = 'modern-resume-studio-v6';
const CORE_ASSETS = [
  './',
  './index.html',
  './resume-editor.html',
  './redirect.html',
  './css/main.css?v=36',
  './js/career-data.js?v=4',
  './js/ai-engine.js?v=4',
  './js/exporter-docx.js?v=3',
  './js/platform-views.js?v=5',
  './favicon.svg',
  './manifest.json'
];

const CACHEABLE_CDN_HOSTS = new Set([
  'cdn.tailwindcss.com',
  'cdnjs.cloudflare.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const reqUrl = new URL(event.request.url);
  if (reqUrl.pathname.startsWith('/api/')) return;

  const isSameOrigin = reqUrl.origin === self.location.origin;
  const isAllowedCdn = CACHEABLE_CDN_HOSTS.has(reqUrl.hostname);
  if (!isSameOrigin && !isAllowedCdn) return;

  event.respondWith(
    fetch(event.request, isSameOrigin ? { cache: 'no-cache' } : undefined)
      .then((res) => {
        if (res && (res.status === 200 || res.type === 'opaque')) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
