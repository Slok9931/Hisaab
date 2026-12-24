import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from "react";

/** Text that grows with what you type. */
export function Growing({ value, onChange, ...rest }: {
  value: string;
  onChange: (value: string) => void;
  className: string;
  placeholder: string;
  maxLength: number;
  autoFocus?: boolean;
  "data-focus"?: true;
  onKeyDown?: (event: KeyboardEvent) => void;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  const fit = () => {
    const el = box.current;
    if (!el) return; // The editor was just closed.
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  };
  useLayoutEffect(fit, [value]);
  // Also once the sheet it is in has opened, and when the phone is turned.
  useEffect(() => {
    let width = 0;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width === width) return;
      width = entry.contentRect.width;
      fit();
    });
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <textarea ref={box} rows={1} value={value} aria-label={rest.placeholder}
      onChange={(e) => onChange(e.target.value)} {...rest} />
  );
}
