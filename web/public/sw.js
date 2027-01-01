self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : { title: "Anchor", body: "A lesson is ready." };
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      // The lesson's photo, when it has one (a signed link: no cookie here).
      ...(typeof data.image === "string" && data.image.startsWith("/") ? { image: data.image } : {}),
      // Where a click goes: a price drop opens the Jar; everything else the home page.
      data: { url: typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow(event.notification.data?.url ?? "/"));
});
