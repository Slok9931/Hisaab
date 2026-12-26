import { TICK } from "./Logo";

const LINES = ["M310 740V284", "M714 740V284"];

/** The logo, drawn line by line and then ticked, over and over. index.html shows the same one before this is there. */
export function Loader({ size = 56 }: { size?: number }) {
  return (
    <svg className="logo loader" width={size} height={size} viewBox="0 0 1024 1024" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect className="back" width="1024" height="1024" rx="224" />
      {LINES.map((d) => <path key={d} className="stroke" d={d} strokeWidth="144" pathLength="1" />)}
      <path className="edge" d={TICK} strokeWidth="176" pathLength="1" />
      <path className="tick" d={TICK} strokeWidth="112" pathLength="1" />
    </svg>
  );
}

/** Stands where something will be once the server has answered. */
export const Loading = ({ label, small }: { label: string; small?: boolean }) => (
  <div className={small ? "loading small" : "loading"} role="status"><Loader size={small ? 38 : 60} /><p>{label}…</p></div>
);

/** Floats over the page while something is on its way. Shows only if that takes a moment. */
export const Busy = ({ label }: { label: string }) => (
  <div className="busy" role="status"><Loader size={24} />{label}…</div>
);
