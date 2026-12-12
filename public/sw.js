/* يومي — Service Worker: تحميل الواجهة دون إنترنت بعد أول زيارة */
const CACHE = 'yawmi-shell-v2';
const SHELL = [
  '/',
  '/schedule/',
  '/stats/',
  '/settings/',
  '/task/',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-512.png',
];

/** يخزّن صفحة وكل ملفات JS/CSS المرتبطة بها. */
async function precachePage(cache, url) {
  const response = await fetch(new Request(url, { cache: 'reload' }));
  if (!response.ok) return;
  await cache.put(url, response.clone());
  const html = await response.text();
  const assets = new Set();
  const pattern = /(?:src|href)="(\/_next\/static\/[^"]+)"/g;
  let match = pattern.exec(html);
  while (match) {
    assets.add(match[1]);
    match = pattern.exec(html);
  }
  await Promise.allSettled(
    [...assets].map((asset) => cache.add(new Request(asset, { cache: 'reload' }))),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.allSettled(SHELL.map((url) => precachePage(cache, url)));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // صفحات التنقل: الشبكة أولًا ثم النسخة المخزنة.
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          const cache = await caches.open(CACHE);
          cache.put(request, response.clone());
          return response;
        } catch {
          const cached = await caches.match(request);
          if (cached) return cached;
          const shell = await caches.match('/');
          if (shell) return shell;
          return new Response(
            '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>يومي</title><body style="background:#070b18;color:#e7ecff;font-family:Tahoma;display:grid;place-items:center;height:100vh;margin:0"><p>التطبيق غير متاح دون إنترنت بعد. افتحه مرة واحدة وأنت متصل.</p></body></html>',
            { headers: { 'Content-Type': 'text/html; charset=utf-8' }, status: 503 },
          );
        }
      })(),
    );
    return;
  }

  // الموارد الثابتة: المخزن أولًا.
  event.respondWith(
    (async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (
          response.ok &&
          (url.pathname.startsWith('/_next/') ||
            /\.(css|js|png|svg|woff2?|ico|webmanifest)$/.test(url.pathname))
        ) {
          const cache = await caches.open(CACHE);
          cache.put(request, response.clone());
        }
        return response;
      } catch {
        return Response.error();
      }
    })(),
  );
});

// إشعار يصل من الخادم بينما التطبيق مغلق.
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'يومي', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'يومي';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      tag: data.tag || 'yawmi',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      dir: 'rtl',
      lang: 'ar',
      vibrate: [200, 100, 200],
      renotify: true,
      data: { url: data.url || '/schedule/' },
    }),
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  // الاشتراك انتهى: نعيد تسجيله لاحقًا عند فتح التطبيق.
  event.waitUntil(Promise.resolve());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clientList) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow('/');
      return undefined;
    })(),
  );
});
