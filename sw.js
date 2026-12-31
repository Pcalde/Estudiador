const CACHE_SHELL = 'estudiador-shell-v2.14.1-r11';
const CACHE_ASSETS = 'estudiador-assets-v2.14.1-r11';

const APP_SHELL_URLS = [
    './',
    './index.html',
    './manifest.webmanifest',
    './src/css/styles.css?v=2.13.0',
    './src/css/ui-polish.css?v=2.14.1-r11',
    './assets/icons/icon-32.png',
    './assets/icons/icon-192.png',
    './assets/icons/icon-512.png'
];

const EXTERNAL_BYPASS_HOSTS = [
    'api.groq.com',
    'openrouter.ai',
    'firestore.googleapis.com',
    'identitytoolkit.googleapis.com',
    'securetoken.googleapis.com',
    'www.googleapis.com',
    'firebaseinstallations.googleapis.com'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_SHELL)
            .then((cache) => cache.addAll(APP_SHELL_URLS).catch(() => null))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    const validCaches = new Set([CACHE_SHELL, CACHE_ASSETS]);
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((k) => !validCaches.has(k)).map((k) => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

function _shouldBypass(url) {
    if (url.origin !== self.location.origin) {
        return true;
    }
    return EXTERNAL_BYPASS_HOSTS.some((h) => url.hostname.endsWith(h));
}

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
    if (_shouldBypass(url)) return;

    // Static media/assets: cache-first
    if (url.pathname.includes('/assets/')) {
        event.respondWith(
            caches.open(CACHE_ASSETS).then(async (cache) => {
                const cached = await cache.match(req);
                if (cached) return cached;
                const resp = await fetch(req);
                if (resp && resp.ok) cache.put(req, resp.clone());
                return resp;
            })
        );
        return;
    }

    // Local HTML/CSS/JS app shell: network-first with cache fallback
    event.respondWith(
        fetch(req)
            .then((resp) => {
                if (resp && resp.ok && resp.type === 'basic') {
                    const copy = resp.clone();
                    caches.open(CACHE_SHELL).then((c) => c.put(req, copy)).catch(() => null);
                }
                return resp;
            })
            .catch(async () => {
                const cached = await caches.match(req);
                if (cached) return cached;
                if (req.mode === 'navigate') return caches.match('./index.html');
                return new Response('Offline', { status: 503, statusText: 'Offline' });
            })
    );
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
            for (const client of clients) {
                if ('focus' in client) return client.focus();
            }
            if (self.clients.openWindow) return self.clients.openWindow('./');
            return null;
        })
    );
});
