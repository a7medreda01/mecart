// ===== MeCart Service Worker =====
// بيعمل حاجتين: (1) إشعارات طلبات الأدمن  (2) كاش شِل التطبيق عشان شاشة البيع تفتح أوفلاين.
// scope = '/'  (نفس الـ SW القديم، مجرد اتمدّد — مفيش SW تاني عشان مايحصلش تعارض).

const SHELL_CACHE = 'mecart-shell-v1';
const SHELL_CORE = ['/index.html', '/manifest.webmanifest', '/favicon.ico'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil((async () => {
    const c = await caches.open(SHELL_CACHE);
    // كل ملف لوحده عشان لو واحد فشل مايوقّفش الباقي (addAll ذرّي)
    await Promise.all(SHELL_CORE.map((f) => c.add(f).catch(() => {})));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k.startsWith('mecart-shell-') && k !== SHELL_CACHE).map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

function isStaticAsset(pathname) {
  return /\.(?:js|css|woff2?|ttf|eot|svg|png|jpe?g|webp|gif|ico|webmanifest)$/i.test(pathname);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch { return; }
  if (url.origin !== self.location.origin) return;
  // مانلمسش الـ API ولا الـ WebSocket — لازم يروحوا للشبكة دايمًا
  if (url.pathname.startsWith('/api') || url.pathname.startsWith('/hubs')) return;

  // التنقلات: الشبكة الأول، ولو مفيش نت نرجّع شِل التطبيق المخزّن
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const net = await fetch(req);
        const c = await caches.open(SHELL_CACHE);
        c.put('/index.html', net.clone()).catch(() => {});
        return net;
      } catch (_e) {
        const cached = await caches.match('/index.html');
        return cached || Response.error();
      }
    })());
    return;
  }

  // الملفات الثابتة (js/css/خطوط/صور): من الكاش فورًا مع تحديث في الخلفية
  if (isStaticAsset(url.pathname)) {
    event.respondWith((async () => {
      const c = await caches.open(SHELL_CACHE);
      const cached = await c.match(req);
      const net = fetch(req).then((res) => {
        if (res && res.ok) c.put(req, res.clone()).catch(() => {});
        return res;
      }).catch(() => null);
      return cached || (await net) || Response.error();
    })());
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const orderId = event.notification?.data?.orderId;
  const targetUrl = orderId ? `/admin/orders?orderId=${orderId}` : '/admin/orders';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client) {
            return client.navigate(targetUrl);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
