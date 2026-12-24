const RADIUS = 9;
const AROUND = 2 * Math.PI * RADIUS;

/** A small circle that fills up. Say the numbers next to it. */
export function Ring({ done, total, size = 15 }: { done: number; total: number; size?: number }) {
  return (
    <svg className="ring" width={size} height={size} viewBox="0 0 24 24" fill="none" strokeWidth="4" aria-hidden="true">
      <circle cx="12" cy="12" r={RADIUS} />
      {done > 0 && (
        <circle className="filled" cx="12" cy="12" r={RADIUS} strokeLinecap="round" transform="rotate(-90 12 12)"
          strokeDasharray={`${(AROUND * done) / total} ${AROUND}`} />
      )}
    </svg>
  );
}
