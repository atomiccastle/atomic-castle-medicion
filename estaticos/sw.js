// Atomic Master Studio como app: deja instalarla en la pantalla de inicio y recibir los avisos al celular.
// La página siempre se pide fresca a la red; si no hay red, se abre la última copia (que va cifrada, como siempre).
const CACHE = "ams-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== self.location.origin) return;
  if (r.mode === "navigate") {
    e.respondWith(fetch(r).then(resp => { if (resp.ok) { const copia = resp.clone(); caches.open(CACHE).then(c => c.put("./", copia)); } return resp; })   // solo se guardan copias buenas
      .catch(() => caches.match("./").then(c => c || Response.error())));
  }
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
