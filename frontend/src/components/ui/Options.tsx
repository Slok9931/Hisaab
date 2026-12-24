import type { ReactNode } from "react";
import { CheckIcon } from "../Icons";

export interface Option<T> {
  value: T;
  label: string;
  icon?: ReactNode;
  hint?: string;
}

/** A list to choose one thing from. */
export function Options<T>({ label, options, value, onPick }: {
  label: string;
  options: Option<T>[];
  value?: T;
  onPick: (value: T) => void;
}) {
  return (
    <div className="options" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button key={option.label} type="button" role="radio" aria-checked={option.value === value}
          onClick={() => onPick(option.value)}>
          {option.icon}
          <span>{option.label}</span>
          {option.hint && <small>{option.hint}</small>}
          {option.value === value && <CheckIcon />}
        </button>
      ))}
    </div>
  );
}
