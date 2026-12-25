import { Children, useLayoutEffect, useRef, type ReactNode } from "react";

/** A list that shows at least `min` of its rows, and as many more as there is room for if it `grows` with its card. */
export function Fit({ min, grows, heading = false, className = "entries", children }: {
  min: number;
  grows: boolean;
  /** Whether the first row is a heading, which isn't shown alone. */
  heading?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const list = useRef<HTMLUListElement>(null);
  const rows = Children.toArray(children);

  useLayoutEffect(() => {
    if (!grows) return;
    const el = list.current!;
    const measure = () => {
      const top = el.getBoundingClientRect().top;
      const ends = [...el.children].map((row) => row.getBoundingClientRect().bottom - top);
      el.style.minHeight = `${min ? ends[Math.min(min, ends.length) - 1] ?? 0 : 0}px`;
      const room = el.clientHeight + 1;
      const n = ends.filter((end) => end <= room).length;
      const shown = Math.max(min, heading && n < 2 ? 0 : n);
      [...el.children].forEach((row, i) => row.toggleAttribute("data-unseen", i >= shown));
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(el);
    for (const row of el.children) sizes.observe(row);
    return () => sizes.disconnect();
  }); // Every time, as any row may be another one now.

  if (!grows) return min > 0 && <ul key="short" className={className}>{rows.slice(0, min)}</ul>;
  // Rows that don't fit are there, to be measured, but can't be seen or reached.
  return <ul key="fit" ref={list} className={`${className} fit`}>{rows}</ul>;
}
