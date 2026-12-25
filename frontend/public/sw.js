// Shows notifications while Hisaab is closed. It doesn't store pages or messages.

// Nothing is stored, so a new version can take over right away.
self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("push", (event) => {
  const { title, body, tag, url, task, news, review } = event.data.json();
  if (news) event.waitUntil(tellPages({ newsChanged: true }));
  if (review) event.waitUntil(tellPages({ reviewChanged: true }));
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag, // a newer one with the same tag replaces the last
      renotify: true,
      icon: "/icon-192.png",
      badge: "/badge-96.png",
      data: { url, task },
      actions: task
        ? [{ action: "done", title: "Done" }, { action: "later", title: "In 1 hour" }]
        : [],
    }),
  );
});

async function tellPages(message) {
  const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const page of pages) page.postMessage(message);
}

async function open(url) {
  const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  if (!pages.length) return self.clients.openWindow(url);
  pages[0].postMessage({ open: url });
  return pages[0].focus();
}

/** Completes or postpones a task without opening Hisaab. */
async function act(action, task) {
  const [method, path, body] = action === "done"
    ? ["PATCH", task, { done: true }]
    : ["POST", `${task}/snooze`, { minutes: 60 }];
  const response = await fetch(`/api/tasks/${path}`, {
    method,
    headers: { "Content-Type": "application/json", "X-Requested-With": "hisaab" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(String(response.status));
  await tellPages({ tasksChanged: true });
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { url = "/", task } = event.notification.data ?? {};
  event.waitUntil(
    event.action && task ? act(event.action, task).catch(() => open(url)) : open(url),
  );
});
