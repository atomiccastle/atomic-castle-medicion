// El tablero y el aviso de privacidad conservan sus propias copias sin conexión.
const CACHE = "ams-tablero-v2";
const inicio = new URL("./", self.registration.scope).href;
const indice = new URL("index.html", inicio).href;
const privacidad = new URL("privacidad.html", inicio).href;

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.add(new Request(inicio, { cache: "reload" }));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET" || r.mode !== "navigate") return;
  const url = new URL(r.url);
  if (url.origin !== self.location.origin) return;
  url.search = ""; url.hash = "";
  const clave = url.href === indice ? inicio : url.href;
  if (clave !== inicio && clave !== privacidad) return;
  const red = fetch(r);
  e.waitUntil(red.then(async resp => {
    if (!resp.ok || resp.redirected) return;
    const copia = resp.clone();
    const cache = await caches.open(CACHE);
    await cache.put(clave, copia);
  }).catch(() => {}));
  e.respondWith(red.catch(async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(clave)) || Response.error();
  }));
});

// Un aviso: lo manda el Worker de Ultron (un video que despega, una meta, una respuesta a fondo)
self.addEventListener("push", e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { cuerpo: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.titulo || "Atomic Studio", {
    body: d.cuerpo || "", icon: "icono-192.png", badge: "icono-96.png", tag: d.clave || undefined, data: { url: d.url || "./" }
  }));
});

// Al tocar el aviso: abre el tablero en la sección del aviso
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(ws => {
    for (const w of ws) if ("focus" in w) { w.navigate(url).catch(() => {}); return w.focus(); }
    return self.clients.openWindow(url);
  }));
});
