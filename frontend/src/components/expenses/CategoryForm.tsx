import { useState } from "react";
import type { CategoryDetails } from "../../types";
import { CheckIcon, TrashIcon } from "../Icons";
import { CategoryIcon, COLOURS, ICONS } from "./CategoryIcon";

/** Names a category, and chooses its picture and colour. */
export function CategoryForm({ start, onSave, onRemove }: {
  start: CategoryDetails;
  onSave: (details: CategoryDetails) => void;
  onRemove?: () => void;
}) {
  const [form, setForm] = useState(start);
  const set = (fields: Partial<CategoryDetails>) => setForm((now) => ({ ...now, ...fields }));
  const name = form.name.trim();
  return (
    <form className="picker category-form" onSubmit={(e) => {
      e.preventDefault();
      e.stopPropagation(); // It can be opened from within another form.
      if (name) onSave({ ...form, name });
    }}>
      <div className="category-name">
        <CategoryIcon category={form} />
        <input value={form.name} maxLength={40} data-focus autoFocus placeholder="Category name" aria-label="Category name" onChange={(e) => set({ name: e.target.value })} />
      </div>
      <div className="swatches" role="radiogroup" aria-label="Colour">
        {COLOURS.map((colour) => (
          <button key={colour} type="button" role="radio" aria-checked={colour === form.colour} aria-label={colour} className={`c-${colour}`} onClick={() => set({ colour })}><CheckIcon /></button>
        ))}
      </div>
      <div className="icon-grid" role="radiogroup" aria-label="Picture">
        {Object.entries(ICONS).map(([icon, Shape]) => (
          <button key={icon} type="button" role="radio" aria-checked={icon === form.icon} aria-label={icon} onClick={() => set({ icon })}><Shape size={20} strokeWidth={1.8} aria-hidden="true" /></button>
        ))}
      </div>
      <div className="editor-actions">
        {onRemove && <button type="button" className="delete" onClick={onRemove} aria-label="Delete category"><TrashIcon /></button>}
        <button type="submit" className="primary-button" disabled={!name}><CheckIcon /> Save category</button>
      </div>
    </form>
  );
}
