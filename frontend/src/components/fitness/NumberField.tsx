import { useState } from "react";
import { readNumber } from "../../fitness";

/** A number you can type freely. What isn't one yet counts as nothing. */
export function NumberField({ value, onChange, label, placeholder = "", whole, max = 9999, className, autoFocus }: {
  value: number | null;
  onChange: (value: number | null) => void;
  label: string;
  placeholder?: string;
  whole?: boolean;
  max?: number;
  className?: string;
  autoFocus?: boolean;
}) {
  // While you type, "62." has to stay as it is.
  const [typed, setTyped] = useState<string | null>(null);
  const shown = value === null ? "" : String(Math.round(value * 100) / 100);
  return (
    <input className={className} inputMode={whole ? "numeric" : "decimal"} autoComplete="off" aria-label={label} placeholder={placeholder} value={typed ?? shown} maxLength={7} autoFocus={autoFocus}
      onFocus={(e) => e.currentTarget.select()} onBlur={() => setTyped(null)}
      onChange={(e) => {
        const text = e.target.value.replace(whole ? /\D/g : /[^\d.,]/g, "");
        setTyped(text);
        const read = readNumber(text);
        onChange(read === null ? null : Math.min(read, max));
      }} />
  );
}
