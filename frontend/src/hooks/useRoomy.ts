import { useLayoutEffect, useState, type RefObject } from "react";

/** From here on, two columns fit next to each other. */
const ROOMY_PX = 930;

/** Whether the page has room for two columns. It has less while the editor is open next to it. */
export function useRoomy(page: RefObject<HTMLElement | null>, px = ROOMY_PX) {
  const [roomy, setRoomy] = useState(false);
  useLayoutEffect(() => {
    const el = page.current!;
    const measure = () => setRoomy(el.clientWidth >= px);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [page, px]);
  return roomy;
}
