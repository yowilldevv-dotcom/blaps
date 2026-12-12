// Blaps app worker: always loads the newest Blaps from the internet.
// It only steps in to show a friendly page when you're offline.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<!doctype html><meta name=viewport content="width=device-width"><title>Blaps</title><body style="margin:0;display:grid;place-items:center;height:100vh;background:#111216;color:#fff;font-family:system-ui;text-align:center"><div><div style="font-size:48px">📡</div><h1>You\'re offline</h1><p>Blaps needs the internet. Reconnect and it will load.</p><button onclick="location.reload()" style="background:#5b3df5;color:#fff;border:0;border-radius:10px;padding:12px 18px;font-weight:800;font-size:16px">Try again</button></div>',
    {headers: {'Content-Type': 'text/html; charset=utf-8'}})));
});
