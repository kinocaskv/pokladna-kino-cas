// Service worker webové verze: obálku aplikace bere VŽDY nejdřív ze sítě
// (network-first), aby se nová verze ukázala hned při příštím otevření a
// stará nikdy neuvízla v mezipaměti. Cache je jen záloha pro pomalé spojení.
// Datové požadavky (RPC) se nikdy neukládají — jdou vždy na server,
// prodeje offline řeší fronta v aplikaci.
const CACHE = "pokladna-kino-cas-v3";
const SHELL = ["./", "index.html", "style.css", "config.js", "js/photos.js", "js/icons.js",
  "js/backend.js", "js/qrcode.js", "js/xlsx.min.js", "js/app.js", "manifest.webmanifest"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.pathname.includes("/rest/v1/")) return;
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone();
    caches.open(CACHE).then(c => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request).then(hit => hit || caches.match("index.html"))));
});
