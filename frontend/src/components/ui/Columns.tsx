import { Children, type ReactNode } from "react";

/** Deals its children out over two columns if there is room. Each one stays in its column when others grow or shrink. */
export function Columns({ roomy, children }: { roomy: boolean; children: ReactNode }) {
  const all = Children.toArray(children);
  if (!roomy || all.length < 2) return <>{all}</>;
  return <div className="columns">{[0, 1].map((column) => <div key={column}>{all.filter((_, i) => i % 2 === column)}</div>)}</div>;
}

/** The page itself, with something next to it if there is room. What is in the page keeps its state when that changes. */
export function Split({ side, children }: { side: ReactNode; children: ReactNode }) {
  return <div className={side ? "split" : undefined}><div>{children}</div>{side && <div className="side">{side}</div>}</div>;
}
