// Fait marcher l'app sans réseau : les fichiers de l'app sont gardés dans le téléphone.
const V = "carnet-0.90";   // = VERSION de js/app.js
const OCR = "carnet-ocr-7";   // lecture des tickets (gros fichiers) : gardée d'une version à l'autre, téléchargée au premier ticket
const FILES = ["./", "index.html", "manifest.webmanifest", "css/app.css", "js/app.js", "js/util.js", "js/defaults.js", "js/parse.js",
  "js/importer.js", "js/model.js", "js/store.js", "js/extras.js", "js/icons.js", "js/cloud.js", "js/jointsync.js", "js/ticket.js", "js/pdf.js", "js/vendor/pdf.min.mjs", "js/vendor/pdf.worker.min.mjs", "icons/carnet2-180.png", "icons/carnet2-192.png", "icons/carnet2-512.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))); self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V && k !== OCR).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;   // les cours de bourse passent directement
  if (u.pathname.includes("/js/vendor/ocr/")) {
    e.respondWith(caches.open(OCR).then((ca) => ca.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { if (r.ok) ca.put(e.request, r.clone()); return r; }))));
    return;
  }
  // Réseau d'abord (pour recevoir les mises à jour), sinon la copie gardée.
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then((r) => { const c = r.clone(); caches.open(V).then((ca) => ca.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
