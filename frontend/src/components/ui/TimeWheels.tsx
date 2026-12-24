import { useEffect, useRef, type KeyboardEvent } from "react";

const ITEM_PX = 38; // as in tasks.css
const HALF_DAY = !!new Intl.DateTimeFormat([], { hour: "numeric" }).resolvedOptions().hour12;
const two = (n: number) => String(n).padStart(2, "0");
const HOURS = Array.from({ length: HALF_DAY ? 12 : 24 }, (_, i) => (HALF_DAY ? String(i || 12) : two(i)));
const MINUTES = Array.from({ length: 60 }, (_, i) => two(i));
const HALVES = ["AM", "PM"];

/** A column you scroll or flick, like the time setting on a phone. */
function Wheel({ label, items, index, onIndex }: {
  label: string;
  items: string[];
  index: number;
  onIndex: (index: number) => void;
}) {
  const column = useRef<HTMLDivElement>(null);
  // Not a layout effect: the sheet it is in has to be open first.
  useEffect(() => {
    const el = column.current!;
    if (Math.round(el.scrollTop / ITEM_PX) !== index) el.scrollTop = index * ITEM_PX;
  }, [index]);

  const scrolled = () => {
    const now = Math.round(column.current!.scrollTop / ITEM_PX);
    if (now !== index && now >= 0 && now < items.length) onIndex(now);
  };
  const press = (event: KeyboardEvent) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    onIndex((index + step + items.length) % items.length);
  };

  return (
    <div ref={column} className="wheel" role="spinbutton" tabIndex={0} aria-label={label} aria-valuenow={index}
      aria-valuemin={0} aria-valuemax={items.length - 1} aria-valuetext={items[index]} onScroll={scrolled} onKeyDown={press}>
      {items.map((item, i) => (
        <span key={item} className={i === index ? "current" : ""} onClick={() => onIndex(i)}>{item}</span>
      ))}
    </div>
  );
}

/** Chooses a time, kept as "17:30". */
export function TimeWheels({ value, onChange }: { value: string; onChange: (time: string) => void }) {
  const [hours, minutes] = value.split(":").map(Number);
  const set = (h: number, m: number) => onChange(`${two(h)}:${two(m)}`);
  const half = hours >= 12 ? 1 : 0;
  return (
    <div className="wheels" data-no-drag>
      <Wheel label="Hour" items={HOURS} index={HALF_DAY ? hours % 12 : hours}
        onIndex={(i) => set(HALF_DAY ? i + half * 12 : i, minutes)} />
      <b aria-hidden="true">:</b>
      <Wheel label="Minute" items={MINUTES} index={minutes} onIndex={(i) => set(hours, i)} />
      {HALF_DAY && <Wheel label="AM or PM" items={HALVES} index={half} onIndex={(i) => set((hours % 12) + i * 12, minutes)} />}
    </div>
  );
}
