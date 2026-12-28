// Service worker English Coach (research.md R5).
// Навигация — сначала сеть, без сети — сохранённая страница приложения.
// Файлы с хешем в имени (/assets/*, /content/*) — из кеша, они неизменяемы.
// /api/* не перехватывается никогда, в том числе колбэк входа через Google.
const CACHE = 'english-coach-v1';
const SHELL = '/';

/** Страница вместо файла: раньше такой ответ мог прийти во время выката и остаться в кеше навсегда. */
const isPage = (response) => (response.headers.get('Content-Type') || '').startsWith('text/html');

/** Файл из сети; если в кеше браузера вместо него лежит страница — в обход этого кеша. */
const load = (request) =>
  fetch(request).then((response) => (isPage(response) ? fetch(request, { cache: 'reload' }) : response));

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(SHELL, copy));
          }
          return response;
        })
        .catch(() => caches.match(SHELL).then((cached) => cached || Response.error())),
    );
    return;
  }

  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/content/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached && !isPage(cached)) return cached;
        return load(request).then((response) => {
          if (response.ok && !isPage(response)) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      }),
    );
  }
});
