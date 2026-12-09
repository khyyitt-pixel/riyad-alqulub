/* رياض القلوب — service worker
   Shell cache so the app opens offline; hashed assets are cached on first use. */
const VERSION = 'rz-v1';
const SHELL = '/';
const PRECACHE = [
    '/',
    '/manifest.webmanifest',
    '/icons/icon-192.png',
    '/icons/icon-512.png',
    '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(VERSION).then((cache) => cache.addAll(PRECACHE).catch(() => undefined))
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    // never touch Supabase or other API calls
    if (url.pathname.startsWith('/rest/') || url.pathname.startsWith('/auth/')) return;

    if (req.mode === 'navigate') {
        event.respondWith(
            fetch(req)
                .then((res) => {
                    const copy = res.clone();
                    caches.open(VERSION).then((cache) => cache.put(SHELL, copy));
                    return res;
                })
                .catch(() => caches.match(SHELL).then((hit) => hit || Response.error()))
        );
        return;
    }

    event.respondWith(
        caches.match(req).then((hit) => {
            if (hit) return hit;
            return fetch(req).then((res) => {
                if (res && res.ok && res.type === 'basic') {
                    const copy = res.clone();
                    caches.open(VERSION).then((cache) => cache.put(req, copy));
                }
                return res;
            });
        })
    );
});
