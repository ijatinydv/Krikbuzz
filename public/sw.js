const cacheName = "krikbuzz-1";
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(cacheName)
      .then((c) => c.addAll(["/", "/icon.svg", "/manifest.webmanifest"]))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (
    e.request.method !== "GET" ||
    u.origin !== location.origin ||
    !(e.request.mode === "navigate" || u.pathname.startsWith("/_next/static/"))
  )
    return;
  e.respondWith(
    fetch(e.request)
      .then(async (r) => {
        if (r.ok)
          await (await caches.open(cacheName)).put(e.request, r.clone());
        return r;
      })
      .catch(() => caches.match(e.request)),
  );
});
self.addEventListener("message", (e) =>
  e.waitUntil(
    caches
      .open(cacheName)
      .then((c) =>
        Promise.allSettled(
          e.data
            .filter((x) => x.startsWith(location.origin + "/_next/static/"))
            .map((x) => c.add(x)),
        ),
      ),
  ),
);
self.addEventListener("push", (e) =>
  e.waitUntil(
    self.registration.showNotification("Wicket! · Krikbuzz Live", {
      ...e.data.json(),
      icon: "/icon.svg",
    }),
  ),
);
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow("/"));
});
