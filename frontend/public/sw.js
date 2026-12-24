// Shows notifications while Hisaab is closed. It doesn't store pages or messages.

self.addEventListener("push", (event) => {
  const { title, body, tag } = event.data.json();
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag, // a newer message replaces the last one
      renotify: true,
      icon: "/icon-192.png",
      badge: "/badge-96.png",
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((pages) => {
      return pages.length ? pages[0].focus() : self.clients.openWindow("/");
    }),
  );
});
