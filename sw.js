// Service worker: stale-while-revalidate (repeat visits open instantly, always refreshed in background).
const CACHE = "ob-v22";
const SHELL = ["/", "/index.html", "/manifest.webmanifest", "/config.js", "/icons/icon-192.png", "/icons/icon-512.png"];
const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  const same = u.origin === location.origin, font = FONT_HOSTS.includes(u.hostname);
  if (!same && !font) return;
  if (same && (u.pathname.startsWith("/admin") || u.pathname.startsWith("/api/"))) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(e.request);
    const net = fetch(e.request).then(r => { if (r && (r.ok || r.type === "opaque")) c.put(e.request, r.clone()); return r; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || (same ? c.match("/index.html") : Response.error());
  }));
});
