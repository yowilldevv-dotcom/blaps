// Blaps app worker: always loads the newest Blaps from the internet,
// shows a friendly page when you're offline, and shows push notifications.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<!doctype html><meta name=viewport content="width=device-width"><title>Blaps</title><body style="margin:0;display:grid;place-items:center;height:100vh;background:#111216;color:#fff;font-family:system-ui;text-align:center"><div><div style="font-size:48px">📡</div><h1>You\'re offline</h1><p>Blaps needs the internet. Reconnect and it will load.</p><button onclick="location.reload()" style="background:#5b3df5;color:#fff;border:0;border-radius:10px;padding:12px 18px;font-weight:800;font-size:16px">Try again</button></div>',
    {headers: {'Content-Type': 'text/html; charset=utf-8'}})));
});
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: 'Blaps', body: e.data ? e.data.text() : '' }; }
  e.waitUntil((async () => {
    // Blaps is open and you're looking at it: the app shows its own alert instead.
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (wins.some(w => w.focused && w.visibilityState === 'visible')) return;
    await self.registration.showNotification(String(d.title || 'Blaps').slice(0, 80), {
      body: String(d.body || '').slice(0, 200), tag: d.tag || 'blaps', renotify: true,
      icon: d.icon || 'icon-192.png', badge: 'icon-192.png', data: { url: d.url || './' }
    });
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const w = wins[0];
    if (w) { await w.focus(); return; }
    await self.clients.openWindow(new URL(e.notification.data?.url || './', self.registration.scope).href);
  })());
});
