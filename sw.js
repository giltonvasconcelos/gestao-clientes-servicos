// Service worker — cache do shell para abertura fria offline.
// Versione CACHE a cada publicação para forçar atualização.
const CACHE = "gcs-v1.1.0";
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./assets/style.css?v=1.1.0",
  "./assets/app.js?v=1.1.0",
  "./assets/config.js",
  "./assets/calculadoras.js",
  "./assets/financeiro-cliente.js",
  "./icons/icon.svg",
  "./offline.html",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (e) => {
  if (e.data === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // Dados do Supabase: sempre rede (nunca cache de dado de cliente).
  if (url.hostname.endsWith("supabase.co")) return;
  if (e.request.method !== "GET") return;

  // Navegação: rede primeiro, shell em cache como reserva (offline).
  if (e.request.mode === "navigate") {
    e.respondWith(
      fetch(e.request)
        .then((r) => {
          const copia = r.clone();
          caches.open(CACHE).then((c) => c.put("./index.html", copia));
          return r;
        })
        .catch(() => caches.match("./index.html").then((r) => r || caches.match("./offline.html")))
    );
    return;
  }

  // Estáticos próprios e CDN do Supabase JS: cache primeiro, atualiza em segundo plano.
  e.respondWith(
    caches.match(e.request, { ignoreSearch: false }).then((cached) => {
      const rede = fetch(e.request)
        .then((r) => {
          if (r && r.ok) {
            const copia = r.clone();
            caches.open(CACHE).then((c) => c.put(e.request, copia));
          }
          return r;
        })
        .catch(() => cached);
      return cached || rede;
    })
  );
});
