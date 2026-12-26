const PREFIX = "hisaab:draft:";

/** What you haven't sent yet. Kept on this device, also when the phone closes the app. */
export const readDraft = (name: string) => localStorage.getItem(PREFIX + name) ?? "";

export function keepDraft(name: string, value: string) {
  try {
    if (value) localStorage.setItem(PREFIX + name, value);
    else localStorage.removeItem(PREFIX + name);
  } catch {
    // Without room for it, it lasts as long as the page.
  }
}

export const clearDrafts = () =>
  Object.keys(localStorage).filter((key) => key.startsWith(PREFIX)).forEach((key) => localStorage.removeItem(key));
