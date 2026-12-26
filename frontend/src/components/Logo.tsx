const BARS = [238, 642];
export const TICK = "M310 504 468 634 808 320";

/** An H with a tick through it, in the colours of the theme. */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 1024 1024" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect className="back" width="1024" height="1024" rx="224" />
      {BARS.map((x) => <rect key={x} className="bar" x={x} y="212" width="144" height="600" rx="72" />)}
      <path className="edge" d={TICK} strokeWidth="176" />
      <path className="tick" d={TICK} strokeWidth="112" />
    </svg>
  );
}

/** The same, as a picture file. */
export const drawLogo = (back: string, bars: string, tick: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" fill="none" stroke-linecap="round" stroke-linejoin="round">` +
  `<rect width="1024" height="1024" rx="224" fill="${back}"/>` +
  BARS.map((x) => `<rect x="${x}" y="212" width="144" height="600" rx="72" fill="${bars}"/>`).join("") +
  `<path d="${TICK}" stroke="${back}" stroke-width="176"/><path d="${TICK}" stroke="${tick}" stroke-width="112"/></svg>`;
