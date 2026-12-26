import { api } from "./api";

export const NOTIFICATIONS_KEY = "hisaab:notifications";

/** Notifications that also arrive while Hisaab is closed. */
export const pushSupported = "serviceWorker" in navigator && "PushManager" in window;

const toBase64Url = (buffer: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** Registers this browser. Safe to repeat, and doing so repairs a lost registration. */
export async function startPush() {
  await leaving;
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

async function current() {
  if (!pushSupported) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return registration?.pushManager.getSubscription();
}

/** The last sign-out, which may still be stopping the notifications. */
let leaving: Promise<unknown> = Promise.resolve();

/** For signing out: stops them without waiting, as the browser asks its maker's servers. Returns what the server has to forget. */
export async function leavePush() {
  const subscription = await current();
  if (subscription) leaving = subscription.unsubscribe().catch(() => undefined);
  return subscription?.endpoint;
}

export async function stopPush() {
  const subscription = await current();
  if (!subscription) return;
  // This alone stops them, even if the server can't be told.
  await subscription.unsubscribe();
  await api.push.remove(subscription.endpoint);
}

/** Removes a task's reminder, or otherwise everything about the chat, once you have seen it. */
export async function clearNotifications(tag?: string) {
  const registration = await navigator.serviceWorker?.getRegistration();
  for (const shown of (await registration?.getNotifications()) ?? []) {
    if (tag ? shown.tag === tag : !/^(task|job|news)-/.test(shown.tag)) shown.close();
  }
}
