import { useLayoutEffect, useRef, type ReactNode } from "react";

/** A little longer than the page takes to get its room back. See `.tasks` in tasks.css. */
const LEAVING_MS = 280;

/**
 * The editor next to the page. It slides in, as the page makes room for it.
 *
 * What is in it saves when it goes, so it goes at once. Only a picture of it slides out.
 */
export function SidePanel({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = panel.current!;
    const page = el.parentElement!;
    page.querySelectorAll(".leaving-panel").forEach((old) => old.remove());
    // React runs this while the panel is still on the page.
    return () => {
      const picture = document.createElement("div");
      picture.className = "leaving-panel";
      picture.inert = true;
      picture.ariaHidden = "true";
      picture.append(...[...el.childNodes].map((node) => node.cloneNode(true)));
      picture.querySelectorAll("[id]").forEach((copy) => copy.removeAttribute("id"));
      // A copy has what was there at first, not what was typed.
      const typed = el.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea");
      picture.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea").forEach((copy, i) => { copy.value = typed[i].value; });
      page.append(picture);
      picture.scrollTop = el.scrollTop;
      setTimeout(() => picture.remove(), LEAVING_MS);
    };
  }, []);
  return (
    <aside ref={panel} className="editor-panel" aria-label={label}
      onKeyDown={(e) => { if (e.key === "Escape" && !document.querySelector(":popover-open, dialog[open]")) onClose(); }}>
      {children}
    </aside>
  );
}
