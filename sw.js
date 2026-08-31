/* يخزّن الصفحة كاملة على الهاتف لتعمل بلا إنترنت */
const CACHE = "attendance-v1";
const FILES = [
  "./", "index.html", "styles.css", "app.js", "roster.js",
  "lib/html5-qrcode.min.js", "manifest.json", "logo.png",
  "fonts/Tajawal-Regular.ttf", "fonts/Tajawal-Bold.ttf", "fonts/Tajawal-ExtraBold.ttf"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match("index.html")))
  );
});
