importScripts('db.js');
const CACHE = 'pcnotify-v4';
const SHELL = ['./', 'index.html', 'app.js', 'db.js', 'config.js', 'style.css', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
// Mạng trước, mất mạng thì dùng bản đã lưu.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    const copy = r.clone();
    caches.open(CACHE).then(c => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

const ICON = { ok: '✅', fail: '❌', wait: '⏳' };

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'PC', body: e.data && e.data.text() }; }
  const ev = {
    ts: d.ts || Date.now(),
    title: d.title || 'PC báo',
    body: d.body || '',
    kind: d.kind || 'other',
    status: d.status || 'ok',
    durationSec: d.durationSec || null,
    host: d.host || '',
    detail: d.detail || '',
  };
  e.waitUntil((async () => {
    await PcDB.add(ev);
    await PcDB.prune();
    const unread = await PcDB.unread();
    if (self.navigator.setAppBadge) self.navigator.setAppBadge(unread).catch(() => {});
    for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage({ type: 'event' });
    // iOS bắt buộc mỗi push phải hiện thông báo.
    await self.registration.showNotification(`${ICON[ev.status] || ''} ${ev.title}`.trim(), {
      body: ev.body,
      tag: 'pc-' + ev.ts,
      icon: 'icon-192.png',
      badge: 'icon-192.png',
      data: { url: './' },
    });
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (all.length) return all[0].focus();
    return self.clients.openWindow('./');
  })());
});
