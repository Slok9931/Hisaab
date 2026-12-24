import { api } from "./api";

export const NOTIFICATIONS_KEY = "hisaab:notifications";

/** Notifications that also arrive while Hisaab is closed. */
export const pushSupported = "serviceWorker" in navigator && "PushManager" in window;

const toBase64Url = (buffer: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** Registers this browser. Safe to repeat, and doing so repairs a lost registration. */
export async function startPush() {
  await navigator.serviceWorker.register("/sw.js");
  const { pushManager } = await navigator.serviceWorker.ready;
  const { key } = await api.push.key();
  const old = await pushManager.getSubscription();
  const oldKey = old?.options.applicationServerKey;
  if (old && (!oldKey || toBase64Url(oldKey) !== key)) await old.unsubscribe();
  const subscription = await pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key,
  });
  await api.push.add(subscription.toJSON());
}

export async function stopPush() {
  if (!pushSupported) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  // This alone stops them, even if the server can't be told.
  await subscription.unsubscribe();
  await api.push.remove(subscription.endpoint);
}

/** Removes a task's reminder, or otherwise everything about the chat, once you have seen it. */
export async function clearNotifications(task?: string) {
  const registration = await navigator.serviceWorker?.getRegistration();
  for (const shown of (await registration?.getNotifications()) ?? []) {
    if (task ? shown.tag === `task-${task}` : !shown.tag.startsWith("task-")) shown.close();
  }
}
