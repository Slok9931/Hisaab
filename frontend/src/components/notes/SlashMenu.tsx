import { Extension } from "@tiptap/core";
import { Suggestion, type SuggestionProps } from "@tiptap/suggestion";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { findBlocks, type Block } from "./blocks";
import { I } from "./icons";

export interface SlashState {
  items: Block[];
  pick: (block: Block) => void;
  rect: DOMRect | null;
}
export interface SlashHandlers {
  show: (state: SlashState | null) => void;
  /** Whether the key was for the menu. */
  key: (key: string) => boolean;
}

/** Typing / offers what the line can become. */
export const slash = (handlers: () => SlashHandlers) => Extension.create({
  name: "slash",
  addProseMirrorPlugins() {
    const show = (props: SuggestionProps<Block, Block>) =>
      handlers().show({ items: props.items, pick: props.command, rect: props.clientRect?.() ?? null });
    return [Suggestion<Block, Block>({
      editor: this.editor,
      char: "/",
      items: ({ query }) => findBlocks(query),
      allow: ({ state, range }) => !state.doc.resolve(range.from).parent.type.spec.code,
      command: ({ editor, range, props }) => { props.run(editor.chain().focus().deleteRange(range)).run(); },
      render: () => ({
        onStart: show,
        onUpdate: show,
        onKeyDown: ({ event }) => handlers().key(event.key),
        onExit: () => handlers().show(null),
      }),
    })];
  },
});

const GAP = 6;

export function SlashMenu({ state, onKey }: { state: SlashState; onKey: (handler: (key: string) => boolean) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const { items, pick, rect } = state;
  const chosen = Math.min(at, items.length - 1);

  onKey((key) => {
    if (!items.length) return false;
    if (key === "ArrowDown") setAt((chosen + 1) % items.length);
    else if (key === "ArrowUp") setAt((chosen - 1 + items.length) % items.length);
    else if (key === "Enter" || key === "Tab") pick(items[chosen]);
    else return false;
    return true;
  });

  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !rect) return;
    const room = visualViewport?.height ?? innerHeight; // Above the keyboard on phones.
    const below = rect.bottom + GAP + el.offsetHeight <= room - GAP;
    el.style.top = `${below ? rect.bottom + GAP : Math.max(GAP, rect.top - el.offsetHeight - GAP)}px`;
    el.style.left = `${Math.max(GAP, Math.min(rect.left, innerWidth - el.offsetWidth - GAP))}px`;
  }, [rect, items.length]);
  useLayoutEffect(() => { box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }, [chosen]);

  if (!items.length) return null;
  return createPortal(
    <div ref={box} className="slash-menu" role="listbox" aria-label="Insert">
      {items.map((block, i) => (
        <button key={block.name} type="button" role="option" aria-selected={i === chosen} onMouseDown={(e) => e.preventDefault()} onMouseMove={() => i !== chosen && setAt(i)} onClick={() => pick(block)}>
          <I name={block.icon} /><span>{block.name}</span><small>{block.hint}</small>
        </button>
      ))}
    </div>,
    document.body,
  );
}
