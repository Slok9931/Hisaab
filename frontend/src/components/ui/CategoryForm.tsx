import { useState } from "react";
import type { Look } from "../../types";
import { CheckIcon, TrashIcon } from "../Icons";
import { CategoryIcon, COLOURS, EXPENSE_ICONS, ICONS, SECTION_ICONS } from "./CategoryIcon";

/** Chooses a colour and a picture. */
export function LookPicker({ look, icons, colours = COLOURS, onChange }: {
  look: Look;
  icons: string[];
  colours?: string[];
  onChange: (look: Partial<Look>) => void;
}) {
  return (
    <>
      <div className="swatches" role="radiogroup" aria-label="Colour">
        {colours.map((colour) => (
          <button key={colour} type="button" role="radio" aria-checked={colour === look.colour} aria-label={colour === "accent" ? "colour of the theme" : colour} className={`c-${colour}`} onClick={() => onChange({ colour })}><CheckIcon /></button>
        ))}
      </div>
      <div className="icon-grid" role="radiogroup" aria-label="Picture">
        {icons.map((icon) => {
          const Shape = ICONS[icon];
          return <button key={icon} type="button" role="radio" aria-checked={icon === look.icon} aria-label={icon} title={icon} onClick={() => onChange({ icon })}><Shape size={20} strokeWidth={1.8} aria-hidden="true" /></button>;
        })}
      </div>
    </>
  );
}

/** Names a category or section, and chooses its picture and colour. */
export function CategoryForm<T extends Look & { name: string }>({ start, what = "category", maxLength = 40, colours = COLOURS, onSave, onRemove }: {
  start: T;
  what?: "category" | "section";
  maxLength?: number;
  colours?: string[];
  onSave: (details: T) => void;
  onRemove?: () => void;
}) {
  const [form, setForm] = useState(start);
  const set = (fields: Partial<Look & { name: string }>) => setForm((now) => ({ ...now, ...fields }));
  const name = form.name.trim();
  const offered = what === "section" ? SECTION_ICONS : EXPENSE_ICONS;
  // One chosen earlier stays, also if it isn't offered any more.
  const icons = offered.includes(start.icon) || !ICONS[start.icon] ? offered : [start.icon, ...offered];
  return (
    <form className="picker category-form" onSubmit={(e) => {
      e.preventDefault();
      e.stopPropagation(); // It can be opened from within another form.
      if (name) onSave({ ...form, name });
    }}>
      <div className="category-name">
        <CategoryIcon category={form} />
        <input value={form.name} maxLength={maxLength} data-focus autoFocus placeholder={what === "section" ? "Section name, such as Work" : "Category name"} aria-label={what === "section" ? "Section name" : "Category name"} onChange={(e) => set({ name: e.target.value })} />
      </div>
      <LookPicker look={form} icons={icons} colours={colours} onChange={set} />
      <div className="editor-actions">
        {onRemove && <button type="button" className="delete" onClick={onRemove} aria-label={`Delete ${what}`}><TrashIcon /></button>}
        <button type="submit" className="primary-button" disabled={!name}><CheckIcon /> Save {what}</button>
      </div>
    </form>
  );
}
