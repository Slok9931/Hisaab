import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { useState, type FormEvent, type ReactNode } from "react";
import { asLink } from "../../jobs";
import { CheckIcon, LinkOutIcon, UnlinkIcon } from "../Icons";
import { Popover, usePopover } from "../Popover";
import { Options } from "../ui/Options";
import { BLOCKS } from "./blocks";
import { LANGUAGES } from "./extensions";
import { I, type IconName } from "./icons";

const APPLE = /Mac|iPhone|iPad/.test(navigator.platform);
const keys = (text: string) => (APPLE ? text.replace("Ctrl+", "⌘").replace("Shift+", "⇧") : text);

const HIGHLIGHTS = ["yellow", "green", "aqua", "blue", "violet", "magenta", "orange"];
const TEXT_COLOURS = ["red", "orange", "green", "blue", "violet", "magenta", "grey"];
const STYLES = [
  { name: "Text", icon: "text", level: 0 },
  { name: "Large heading", icon: "h1", level: 1 },
  { name: "Heading", icon: "h2", level: 2 },
  { name: "Small heading", icon: "h3", level: 3 },
] as const;

function Tool({ icon, label, shortcut, on, disabled, run }: {
  icon: IconName;
  label: string;
  shortcut?: string;
  on?: boolean;
  disabled?: boolean;
  run: () => void;
}) {
  return (
    <button type="button" className="tool" aria-label={label} aria-pressed={on} title={shortcut ? `${label} (${keys(shortcut)})` : label} disabled={disabled}
      onMouseDown={(e) => e.preventDefault() /* The text stays selected, and the keyboard open. */} onClick={run}><I name={icon} /></button>
  );
}

function Menu({ icon, label, on, children }: { icon: IconName; label: string; on?: boolean; children: (close: () => void) => ReactNode }) {
  const menu = usePopover();
  return (
    <>
      <button type="button" className="tool" aria-label={label} title={label} aria-pressed={on} onMouseDown={(e) => e.preventDefault()} {...menu.trigger}><I name={icon} /></button>
      {menu.anchor && <Popover anchor={menu.anchor} label={label} onClose={menu.close}>{children(menu.close)}</Popover>}
    </>
  );
}

function Swatches({ label, colours, value, onPick }: { label: string; colours: string[]; value?: string; onPick: (colour: string | null) => void }) {
  return (
    <>
      <span className="menu-title">{label}</span>
      <div className="swatches" role="radiogroup" aria-label={label}>
        {colours.map((c) => <button key={c} type="button" role="radio" aria-checked={c === value} aria-label={c} className={`c-${c}`} onClick={() => onPick(c === value ? null : c)}><CheckIcon /></button>)}
      </div>
    </>
  );
}

function LinkForm({ editor, close }: { editor: Editor; close: () => void }) {
  const now = (editor.getAttributes("link").href as string | undefined) ?? "";
  const [address, setAddress] = useState(now);
  const url = /^(mailto|tel):./i.test(address.trim()) ? address.trim() : asLink(address);
  const save = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (!url) return;
    close();
    const chain = editor.chain().focus();
    if (now) chain.extendMarkRange("link").setLink({ href: url }).run();
    else if (editor.state.selection.empty) chain.insertContent([{ type: "text", text: address.trim(), marks: [{ type: "link", attrs: { href: url } }] }, { type: "text", text: " " }]).run();
    else chain.setLink({ href: url }).run();
  };
  return (
    <form className="picker link-form" onSubmit={save}>
      <input data-focus autoFocus value={address} maxLength={2000} placeholder="Paste a link" aria-label="Link" inputMode="url" autoCapitalize="off" onChange={(e) => setAddress(e.target.value)} />
      <button type="submit" className="primary-button" disabled={!url}><CheckIcon /> {now ? "Change the link" : "Add the link"}</button>
      {now && (
        <div className="options">
          <a href={now} target="_blank" rel="noopener noreferrer" onClick={close}><LinkOutIcon /><span>Open it</span></a>
          <button type="button" onClick={() => { close(); editor.chain().focus().extendMarkRange("link").unsetLink().run(); }}><UnlinkIcon /><span>Remove the link</span></button>
        </div>
      )}
    </form>
  );
}

/** Everything the text can be. In a table or in code there is a second row for that. */
export function Toolbar({ editor }: { editor: Editor }) {
  const is = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"), italic: e.isActive("italic"), underline: e.isActive("underline"), strike: e.isActive("strike"), code: e.isActive("code"),
      sub: e.isActive("subscript"), sup: e.isActive("superscript"), link: e.isActive("link"),
      bullets: e.isActive("bulletList"), numbers: e.isActive("orderedList"), checks: e.isActive("taskList"),
      quote: e.isActive("blockquote"), codeBlock: e.isActive("codeBlock"), table: e.isActive("table"),
      level: ([1, 2, 3] as const).find((level) => e.isActive("heading", { level })) ?? 0,
      highlight: e.isActive("highlight") ? (e.getAttributes("highlight").colour as string) : undefined,
      colour: e.isActive("textColour") ? (e.getAttributes("textColour").colour as string) : undefined,
      align: (["center", "right"] as const).find((a) => e.isActive({ textAlign: a })) ?? "left",
      language: e.getAttributes("codeBlock").language as string | null | undefined,
      undo: e.can().undo(), redo: e.can().redo(),
      deeper: e.can().sinkListItem("listItem") || e.can().sinkListItem("taskItem"),
      higher: e.can().liftListItem("listItem") || e.can().liftListItem("taskItem"),
    }),
  });
  const go = () => editor.chain().focus();
  const inList = is.bullets || is.numbers || is.checks;
  const item = () => (editor.isActive("taskItem") ? "taskItem" : "listItem");
  const copyCode = () => void navigator.clipboard.writeText(editor.state.selection.$from.parent.textContent).catch(() => undefined);

  return (
    <div className="note-tools" role="toolbar" aria-label="Format the text">
      {is.table && (
        <div className="tool-row special">
          <span>Table</span>
          <button type="button" className="tool named" onMouseDown={(e) => e.preventDefault()} onClick={() => go().addRowAfter().run()}><I name="plus" />Row</button>
          <button type="button" className="tool named" onMouseDown={(e) => e.preventDefault()} onClick={() => go().addColumnAfter().run()}><I name="plus" />Column</button>
          <Menu icon="trash" label="Remove from the table">
            {(close) => (
              <div className="menu-items plain-menu">
                <button onClick={() => { close(); go().deleteRow().run(); }}><I name="row" /> Delete this row</button>
                <button onClick={() => { close(); go().deleteColumn().run(); }}><I name="column" /> Delete this column</button>
                <button onClick={() => { close(); go().toggleHeaderRow().run(); }}><I name="header" /> Heading row on or off</button>
                <button className="danger" onClick={() => { close(); go().deleteTable().run(); }}><I name="trash" /> Delete the table</button>
              </div>
            )}
          </Menu>
        </div>
      )}
      {is.codeBlock && (
        <div className="tool-row special">
          <span>Code</span>
          <Menu icon="language" label="Language">
            {(close) => (
              <div className="picker languages"><Options<string | null> label="Language" value={is.language ?? null} onPick={(l) => { close(); go().updateAttributes("codeBlock", { language: l }).run(); }}
                options={[{ value: null, label: "Find out by itself" }, ...Object.entries(LANGUAGES).map(([value, label]) => ({ value, label }))]} /></div>
            )}
          </Menu>
          <span className="language">{is.language ? LANGUAGES[is.language] ?? is.language : "Any language"}</span>
          <button type="button" className="tool named" onMouseDown={(e) => e.preventDefault()} onClick={copyCode}><I name="copy" />Copy</button>
        </div>
      )}
      <div className="tool-row">
        <Tool icon="undo" label="Undo" shortcut="Ctrl+Z" disabled={!is.undo} run={() => go().undo().run()} />
        <Tool icon="redo" label="Redo" shortcut="Ctrl+Shift+Z" disabled={!is.redo} run={() => go().redo().run()} />
        <i />
        <Menu icon={STYLES[is.level].icon} label="Text style" on={is.level > 0}>
          {(close) => (
            <div className="picker"><Options label="Text style" value={is.level as number} onPick={(level) => {
              close();
              if (level) go().setHeading({ level: level as 1 | 2 | 3 }).run(); else go().setParagraph().run();
            }} options={STYLES.map((s) => ({ value: s.level as number, label: s.name, icon: <I name={s.icon} /> }))} /></div>
          )}
        </Menu>
        <Tool icon="bold" label="Bold" shortcut="Ctrl+B" on={is.bold} run={() => go().toggleBold().run()} />
        <Tool icon="italic" label="Italic" shortcut="Ctrl+I" on={is.italic} run={() => go().toggleItalic().run()} />
        <Tool icon="underline" label="Underline" shortcut="Ctrl+U" on={is.underline} run={() => go().toggleUnderline().run()} />
        <Tool icon="strike" label="Strikethrough" shortcut="Ctrl+Shift+S" on={is.strike} run={() => go().toggleStrike().run()} />
        <Menu icon="highlight" label="Highlight and colour" on={!!(is.highlight || is.colour)}>
          {(close) => (
            <div className="picker note-colours">
              <Swatches label="Highlight" colours={HIGHLIGHTS} value={is.highlight} onPick={(c) => { close(); if (c) go().setMark("highlight", { colour: c }).run(); else go().unsetHighlight().run(); }} />
              <Swatches label="Text colour" colours={TEXT_COLOURS} value={is.colour} onPick={(c) => { close(); if (c) go().setTextColour(c).run(); else go().unsetTextColour().run(); }} />
            </div>
          )}
        </Menu>
        <Menu icon="link" label="Link" on={is.link}>{(close) => <LinkForm editor={editor} close={close} />}</Menu>
        <i />
        <Tool icon="checks" label="Checklist" shortcut="Ctrl+Shift+9" on={is.checks} run={() => go().toggleTaskList().run()} />
        <Tool icon="bullets" label="Bullet list" shortcut="Ctrl+Shift+8" on={is.bullets} run={() => go().toggleBulletList().run()} />
        <Tool icon="numbers" label="Numbered list" shortcut="Ctrl+Shift+7" on={is.numbers} run={() => go().toggleOrderedList().run()} />
        {inList && <Tool icon="outdent" label="Move out" shortcut="Shift+Tab" disabled={!is.higher} run={() => go().liftListItem(item()).run()} />}
        {inList && <Tool icon="indent" label="Move in" shortcut="Tab" disabled={!is.deeper} run={() => go().sinkListItem(item()).run()} />}
        <i />
        <Menu icon="plus" label="Insert">
          {(close) => (
            <div className="picker note-insert"><div className="options">
              {BLOCKS.slice(7).map((block) => <button key={block.name} type="button" onClick={() => { close(); block.run(go()).run(); }}><I name={block.icon} /><span>{block.name}</span><small>{block.hint}</small></button>)}
            </div></div>
          )}
        </Menu>
        <Menu icon={is.align as IconName} label="More formatting" on={is.align !== "left" || is.code || is.sub || is.sup}>
          {(close) => {
            const row = (icon: IconName, name: string, on: boolean, run: () => void) => (
              <button type="button" aria-checked={on} role="menuitemcheckbox" onClick={() => { close(); run(); }}><I name={icon} /><span>{name}</span>{on && <CheckIcon />}</button>
            );
            return (
              <div className="picker"><div className="options">
                {(["left", "center", "right"] as const).map((a) => <div key={a} className="options">{row(a, { left: "Left", center: "Centred", right: "Right" }[a], is.align === a, () => go().setTextAlign(a).run())}</div>)}
                {row("code", "Code in the text", is.code, () => go().toggleCode().run())}
                {row("sup", "Raised, as in x²", is.sup, () => go().unsetSubscript().toggleSuperscript().run())}
                {row("sub", "Lowered, as in H₂O", is.sub, () => go().unsetSuperscript().toggleSubscript().run())}
                {row("clear", "Remove formatting", false, () => go().unsetAllMarks().clearNodes().run())}
              </div></div>
            );
          }}
        </Menu>
      </div>
    </div>
  );
}
