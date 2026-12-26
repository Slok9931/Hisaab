import { useSyncExternalStore } from "react";

/** What the server is busy with, the last one on top. */
let labels: string[] = [];
const listeners = new Set<() => void>();
function change(next: string[]) {
  labels = next;
  listeners.forEach((tell) => tell());
}

/** Says what is going on until `work` is done. */
export async function during<T>(label: string, work: Promise<T>): Promise<T> {
  change([...labels, label]);
  try {
    return await work;
  } finally {
    const at = labels.lastIndexOf(label);
    change(labels.filter((_, i) => i !== at));
  }
}

const subscribe = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; };
export const useActivity = () => useSyncExternalStore(subscribe, () => labels.at(-1));
