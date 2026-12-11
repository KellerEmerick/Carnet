// Fait marcher l'app sans réseau : les fichiers de l'app sont gardés dans le téléphone.
const V = "carnet-0.88";   // = VERSION de js/app.js
const FILES = ["./", "index.html", "manifest.webmanifest", "css/app.css", "js/app.js", "js/util.js", "js/defaults.js", "js/parse.js",
  "js/importer.js", "js/model.js", "js/store.js", "js/extras.js", "js/icons.js", "js/cloud.js", "js/jointsync.js", "js/pdf.js", "js/vendor/pdf.min.mjs", "js/vendor/pdf.worker.min.mjs", "icons/carnet2-180.png", "icons/carnet2-192.png", "icons/carnet2-512.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))); self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;   // les cours de bourse passent directement
  // Réseau d'abord (pour recevoir les mises à jour), sinon la copie gardée.
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then((r) => { const c = r.clone(); caches.open(V).then((ca) => ca.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
