// Recebe as notificações de novo chamado, mesmo com o site fechado.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: "Chamados", body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Novo chamado", {
    body: d.body || "",
    tag: d.tag || undefined,
    renotify: true,
    icon: "icone-192.png",
    badge: "icone-192.png",
    data: { url: d.url || "/" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  // o site pode morar numa subpasta (ex.: GitHub Pages), então o endereço é relativo ao escopo do service worker
  const alvo = new URL(e.notification.data?.url || "./", self.registration.scope).href;
  e.waitUntil((async () => {
    const abas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of abas) {
      if (new URL(c.url).origin === self.location.origin) { await c.navigate(alvo).catch(() => {}); return c.focus(); }
    }
    return self.clients.openWindow(alvo);
  })());
});
