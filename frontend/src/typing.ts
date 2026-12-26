/** Types into a text field as you would, so that undo works. */
export function typeInto(field: HTMLTextAreaElement, text: string) {
  field.focus();
  const done = text ? document.execCommand("insertText", false, text) : document.execCommand("delete");
  if (done) return;
  field.setRangeText(text, field.selectionStart, field.selectionEnd, "end");
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

const ITEM = /^(\s*)(?:([-*•])|(\d{1,3})([.)]))(\s+)(.*)$/;

/** Goes on with a list on the next line, or ends it on an empty one. Returns whether it was in a list. */
export function continueList(field: HTMLTextAreaElement) {
  const { value, selectionStart: at, selectionEnd: end } = field;
  const start = value.lastIndexOf("\n", at - 1) + 1;
  const item = ITEM.exec(value.slice(start, at));
  if (at !== end || !item) return false;
  const [, indent, bullet, number, dot, space, text] = item;
  if (!text.trim()) {
    if (value.slice(at).split("\n")[0].trim()) return false;
    field.setSelectionRange(start, at);
    typeInto(field, "");
  } else {
    typeInto(field, `\n${indent}${bullet ?? `${Number(number) + 1}${dot}`}${space}`);
  }
  return true;
}
