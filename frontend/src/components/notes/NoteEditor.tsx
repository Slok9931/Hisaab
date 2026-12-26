import type { Editor } from "@tiptap/core";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { writers } from "../../store/saver";
import type { NoteDoc } from "../../types";
import { TEMPLATES } from "./blocks";
import { extensions } from "./extensions";
import { I } from "./icons";
import { slash, SlashMenu, type SlashState } from "./SlashMenu";
import { Toolbar } from "./Toolbar";
import "../../styles/note-text.css";

/** Reading the whole text after every letter would be slow with long notes. */
const PAUSE_MS = 250;
/** Text that was written in Markdown, for example copied from a README. */
const MARKDOWN = /^(#{1,6} |[-*+] |\d+\. |> |```|- \[[ x]\] )|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:|^\|.+\|$/m;

/** What the page can ask of the editor. */
export interface NoteTools {
  focus: () => void;
  markdown: () => string;
  text: () => string;
}

function Words({ editor }: { editor: Editor }) {
  const { words, letters } = useEditorState({
    editor,
    // The editor's own counts are 0 until the first change.
    selector: ({ editor: e }) => {
      const text = e.state.doc.textBetween(0, e.state.doc.content.size, " ", " ");
      return { words: text.split(/\s+/).filter(Boolean).length, letters: e.state.doc.textContent.length };
    },
  });
  return <span title={`${letters} characters`}>{words === 1 ? "1 word" : `${words} words`}</span>;
}

/** The text of one note. Give it a key, so that each note has its own. */
export default function NoteEditor({ content, stamp, editable, blank, tools, footer, onChange, onTemplate }: {
  content: NoteDoc;
  /** The text is shown again when this changes. */
  stamp: number;
  editable: boolean;
  /** Whether the title is empty too, so that templates are offered. */
  blank: boolean;
  tools: RefObject<NoteTools | null>;
  footer: React.ReactNode;
  onChange: (content: NoteDoc) => void;
  onTemplate: (title: string) => void;
}) {
  const [menu, setMenu] = useState<SlashState | null>(null);
  const key = useRef<(key: string) => boolean>(() => false);
  const change = useRef(onChange);
  change.current = onChange;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const editorRef = useRef<Editor | null>(null);
  const all = useMemo(() => [...extensions(), slash(() => ({ show: setMenu, key: (k) => key.current(k) }))], []);

  /** Hands over what was typed since the last time. */
  const write = useRef(() => {
    if (timer.current === undefined || !editorRef.current) return;
    clearTimeout(timer.current);
    timer.current = undefined;
    change.current(editorRef.current.getJSON() as NoteDoc);
  });

  const editor = useEditor({
    extensions: all,
    content,
    editable,
    injectCSS: false, // The page's policy doesn't allow it. See note-text.css.
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: { class: "note-text", "aria-label": "Note", role: "textbox", "aria-multiline": "true" },
      handleClick: (_view, _pos, event) => {
        const link = (event.target as HTMLElement).closest?.("a");
        if (!link || !(event.metaKey || event.ctrlKey || !editorRef.current?.isEditable)) return false;
        window.open(link.href, "_blank", "noopener,noreferrer");
        return true;
      },
      handlePaste: (view, event) => {
        const data = event.clipboardData;
        const text = data?.getData("text/plain") ?? "";
        if (!editorRef.current || data?.getData("text/html") || !MARKDOWN.test(text) || view.state.selection.$from.parent.type.spec.code) return false;
        return editorRef.current.commands.insertContent(text, { contentType: "markdown" });
      },
    },
    onUpdate: () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => write.current(), PAUSE_MS);
    },
  });
  editorRef.current = editor;

  useEffect(() => {
    const save = () => write.current();
    writers.add(save);
    return () => { save(); writers.delete(save); };
  }, []);

  // What another device wrote.
  const shown = useRef(stamp);
  useEffect(() => {
    if (shown.current === stamp) return;
    shown.current = stamp;
    editor.commands.setContent(content, { emitUpdate: false });
  }, [editor, stamp, content]);
  useEffect(() => editor.setEditable(editable, false), [editor, editable]);
  useEffect(() => {
    tools.current = {
      // Not the editor's own command, which waits a moment while you may be typing already.
      focus: () => { editor.commands.setTextSelection(1); editor.view.focus(); },
      markdown: () => editor.getMarkdown(),
      text: () => editor.getText({ blockSeparator: "\n" }),
    };
    return () => { tools.current = null; };
  }, [editor, tools]);
  const empty = useEditorState({ editor, selector: ({ editor: e }) => e.isEmpty && !e.isActive("bulletList") && !e.isActive("orderedList") && !e.isActive("taskList") });

  return (
    <>
      <EditorContent editor={editor} className="note-body" />
      {editable && empty && blank && (
        <div className="note-templates">
          <span>Or start with</span>
          {TEMPLATES.map((t) => (
            <button key={t.name} type="button" className="choice" onClick={() => {
              editor.commands.setContent(t.text, { contentType: "markdown", emitUpdate: true });
              if (t.title) onTemplate(t.title); else editor.commands.focus("end");
            }}><I name={t.icon} />{t.name}</button>
          ))}
        </div>
      )}
      <p className="note-foot"><Words editor={editor} />{footer}</p>
      {editable && <Toolbar editor={editor} />}
      {menu && <SlashMenu state={menu} onKey={(handler) => { key.current = handler; }} />}
    </>
  );
}
