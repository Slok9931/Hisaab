import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { isPhone } from "../device";
import { useDragDown } from "../hooks/useDragDown";

const GAP = 6;
const EDGE = 8;

/** Opens next to the button that was clicked, above everything else. Closes on Escape or outside. */
export function usePopover() {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const wasOpen = useRef(false);
  return {
    anchor,
    close: () => setAnchor(null),
    openAt: (element: Element) => setAnchor(element.getBoundingClientRect()),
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

interface Props {
  anchor: DOMRect;
  label: string;
  onClose: () => void;
  children: ReactNode;
}

/** A small menu next to its button, or a sheet from the bottom of the screen on phones. */
export function Popover(props: Props) {
  const [sheet] = useState(isPhone);
  return sheet ? <Sheet {...props} /> : <Floating {...props} />;
}

export function Sheet({ label, onClose, children }: Omit<Props, "anchor">) {
  const dialog = useRef<HTMLDialogElement>(null);
  const slideAway = useDragDown(dialog, onClose);
  useLayoutEffect(() => {
    dialog.current!.showModal();
    // Not the first button, which would look selected.
    (dialog.current!.querySelector<HTMLElement>("[data-focus]") ?? dialog.current!).focus();
  }, []);
  // Outside of any sheet it was opened from, which would otherwise be dragged along with it.
  return createPortal(
    <dialog
      ref={dialog}
      className="sheet"
      tabIndex={-1}
      aria-label={label}
      onClose={onClose}
      onCancel={(event) => { event.preventDefault(); slideAway(); }}
      onClick={(event) => event.target === event.currentTarget && slideAway()}
    >
      <div className="sheet-body">{children}</div>
    </dialog>,
    document.body,
  );
}

function Floating({ anchor, label, onClose, children }: Props) {
  const box = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = box.current!;
    el.showPopover();
    const place = () => {
      const { offsetWidth: width, offsetHeight: height } = el;
      const above = anchor.top - height - GAP;
      const below = anchor.bottom + GAP;
      const top = below + height <= innerHeight - EDGE || above < EDGE ? below : above;
      el.style.top = `${Math.max(EDGE, Math.min(top, innerHeight - height - EDGE))}px`;
      el.style.left = `${Math.max(EDGE, Math.min(anchor.left, innerWidth - width - EDGE))}px`;
    };
    place();
    const observer = new ResizeObserver(place); // Its content can change.
    observer.observe(el);
    const opener = document.activeElement as HTMLElement | null;
    return () => {
      observer.disconnect();
      if (el.contains(document.activeElement)) opener?.focus({ preventScroll: true });
    };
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
