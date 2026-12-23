import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

const GAP = 6;
const EDGE = 8;

/** Opens next to the button that was clicked, above everything else. Closes on Escape or outside. */
export function usePopover() {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const wasOpen = useRef(false);
  return {
    anchor,
    close: () => setAnchor(null),
    trigger: {
      "aria-haspopup": true,
      "aria-expanded": !!anchor,
      // Pressing the button closes the popover before the click arrives, which would reopen it.
      onPointerDown: () => { wasOpen.current = !!anchor; },
      onClick: (event: { currentTarget: HTMLElement }) => {
        setAnchor(wasOpen.current ? null : event.currentTarget.getBoundingClientRect());
        wasOpen.current = false;
      },
    },
  };
}

export function Popover({ anchor, label, onClose, children }: {
  anchor: DOMRect;
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = box.current!;
    el.showPopover();
    const { width, height } = el.getBoundingClientRect();
    const above = anchor.top - height - GAP;
    const top = above >= EDGE ? above : anchor.bottom + GAP;
    el.style.top = `${Math.max(EDGE, Math.min(top, innerHeight - height - EDGE))}px`;
    el.style.left = `${Math.max(EDGE, Math.min(anchor.left, innerWidth - width - EDGE))}px`;
  }, [anchor]);

  return (
    <div
      ref={box}
      popover="auto"
      className="popover"
      role="dialog"
      aria-label={label}
      onToggle={(event) => event.newState === "closed" && onClose()}
    >
      {children}
    </div>
  );
}
