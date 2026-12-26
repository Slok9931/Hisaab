import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent, type MouseEvent } from "react";
import { isTouch } from "../device";
import { keepDraft, readDraft } from "../drafts";
import { formatDuration, formatSize, summary } from "../format";
import { useBot } from "../hooks/useBot";
import { useRecorder } from "../hooks/useRecorder";
import { readTopic, TOPICS, withTopic, type TopicId } from "../topics";
import type { BotInfo, Message, SendMode } from "../types";
import { continueList, typeInto } from "../typing";
import { EmojiPicker } from "./EmojiPicker";
import {
  AttachIcon, CheckIcon, CloseIcon, EditIcon, FileIcon, MicIcon, ReplyIcon, SendIcon, SlashIcon, SmileIcon, TrashIcon,
} from "./Icons";
import { KindIcon } from "./KindIcon";
import { useLocalImage } from "./PendingBubble";
import { Popover, usePopover } from "./Popover";
import { TOPIC_COLOURS, TopicChips } from "./Topics";

const LONGEST = 4096;
/** From here on the room that is left is shown. */
const NEARLY_FULL = 300;

/** Pressing a button would otherwise take the focus, which hides a phone's keyboard. */
const keepKeyboard = (event: { preventDefault: () => void }) => event.preventDefault();

function Attachment({ file, onRemove }: { file: File; onRemove: () => void }) {
  const image = useLocalImage(file);
  return (
    <li>
      {image ? <img src={image} alt="" /> : <FileIcon />}
      <span className="file-text"><strong>{file.name}</strong><small>{formatSize(file.size)}</small></span>
      <button type="button" onClick={onRemove} aria-label={`Remove ${file.name}`}><CloseIcon /></button>
    </li>
  );
}

interface Props {
  commands: BotInfo["commands"];
  files: File[];
  replyTo: Message | null;
  editing: Message | null;
  onAddFiles: (files: File[]) => void;
  onRemoveFile: (file: File) => void;
  onSend: (text: string, files: File[], mode: SendMode) => void;
  onEdit: (id: number, text: string) => Promise<boolean>;
  onEditLast: () => void;
  /** Leaves replying or editing. */
  onCancel: () => void;
  onError: (message: string) => void;
}

export function Composer(props: Props) {
  const { files, replyTo, editing, onSend, onCancel } = props;
  const bot = useBot();
  const [draft, setDraft] = useState(() => readDraft(bot.username));
  useEffect(() => keepDraft(bot.username, draft), [bot.username, draft]);
  /** What the next message is about. It is let go of once that is sent. */
  const [topic, setTopic] = useState<TopicId | null>(() => {
    const kept = readDraft(`${bot.username}:topic`);
    return kept in TOPICS ? (kept as TopicId) : null;
  });
  useEffect(() => keepDraft(`${bot.username}:topic`, topic ?? ""), [bot.username, topic]);
  /** What you have typed while editing. Kept apart, so your draft is still there afterwards. */
  const [edited, setEdited] = useState<string | null>(null);
  const [asFile, setAsFile] = useState(false);
  const [saving, setSaving] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const written = editing && readTopic(editing);
  const text = written ? (edited ?? written.text) : draft;
  /** What the bot is told takes some of the room Telegram gives a message. */
  const room = LONGEST - (written ? written.start.length : topic ? withTopic(topic, " ").length - 1 : 0);
  const left = room - text.trim().length;
  const setText = editing ? setEdited : setDraft;
  const emoji = usePopover();

  const sendVoice = useCallback((file: File) => {
    onSend(topic ? withTopic(topic, "") : "", [file], "voice");
    setTopic(null);
  }, [onSend, topic]);
  const recorder = useRecorder(sendVoice, props.onError);

  const editingId = editing?.id;
  useEffect(() => () => setEdited(null), [editingId]);
  useEffect(() => { if (editing || replyTo || files.length) input.current?.focus(); }, [editing, replyTo, files]);
  useEffect(() => {
    const el = input.current;
    if (editingId !== undefined) el?.setSelectionRange(el.value.length, el.value.length);
  }, [editingId]);

  // Phones don't tell which key was pressed while a word is being written, but they do say this.
  const recording = recorder.seconds !== null;
  useEffect(() => {
    const el = input.current;
    const onNewLine = (event: InputEvent) => {
      if (event.inputType === "insertLineBreak" && !event.isComposing && continueList(el!)) event.preventDefault();
    };
    el?.addEventListener("beforeinput", onNewLine);
    return () => el?.removeEventListener("beforeinput", onNewLine);
  }, [recording]);

  const commands = !editing && /^\/\w*$/.test(text)
    ? props.commands.filter((c) => `/${c.command}`.startsWith(text.toLowerCase()))
    : [];
  const chosen = commands[Math.min(active, commands.length - 1)];

  const submit = async (value = text.trim()) => {
    if (value.length > room) return props.onError(`That's too long for one message. Shorten it by ${value.length - room} characters`);
    if (editing && written) {
      if (!value || saving) return;
      setSaving(true);
      if (value === written.text || (await props.onEdit(editing.id, written.start + value))) onCancel();
      setSaving(false);
      return;
    }
    if (!value && !files.length) return;
    // A command only works at the start of a message.
    const about = topic && !/^\/\w/.test(value) ? topic : null;
    onSend(about ? withTopic(about, value) : value, files, asFile ? "file" : "auto");
    setText("");
    if (about) setTopic(null);
    setAsFile(false);
    input.current?.focus();
  };

  /** All of the box is there for writing, also around the text. */
  const focusText = (event: MouseEvent) => {
    if ((event.target as Element).closest("button, textarea")) return;
    event.preventDefault();
    input.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape" && (editing || replyTo)) return onCancel();
    if (event.key === "ArrowUp" && !text && !files.length) {
      event.preventDefault();
      return props.onEditLast();
    }
    if (chosen && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      return setActive((commands.indexOf(chosen) + step + commands.length) % commands.length);
    }
    // On touch keyboards Enter adds a new line; the button sends.
    if (event.key === "Enter" && !event.shiftKey && !isTouch()) {
      event.preventDefault();
      void submit(chosen && `/${chosen.command}`);
    }
  };

  const onPaste = (event: ClipboardEvent) => {
    // Spreadsheets and documents put a picture next to the text; the text is what you want.
    const { files: pasted, types } = event.clipboardData;
    if (!pasted.length || types.includes("text/plain") || editing) return;
    event.preventDefault();
    props.onAddFiles([...pasted]);
  };

  if (recording) {
    return (
      <div className="composer">
        <div className="composer-box recording">
          <button type="button" className="plain" onClick={() => recorder.stop(false)} aria-label="Discard recording"><TrashIcon /></button>
          <span className="recording-time" role="timer"><i /> Recording {formatDuration(recorder.seconds ?? 0)}{topic && ` · ${TOPICS[topic].name}`}</span>
          <button type="button" className="primary" data-own-sound onClick={() => recorder.stop(true)} aria-label="Send voice message" autoFocus><SendIcon /></button>
        </div>
      </div>
    );
  }

  const context = editing ?? replyTo;
  const canSend = !!text.trim() || (!editing && files.length > 0);
  const hasVisual = files.some((f) => /^(image|video)\//.test(f.type));

  return (
    <form className="composer" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      {commands.length > 0 && (
        <div className="commands" aria-label="Commands">
          {commands.map((c) => (
            <button key={c.command} type="button" className={c === chosen ? "active" : ""} onClick={() => void submit(`/${c.command}`)}>
              <SlashIcon /><span><strong>/{c.command}</strong> {c.description}</span>
            </button>
          ))}
        </div>
      )}
      {context && (
        <div className="context">
          {editing ? <EditIcon /> : <ReplyIcon />}
          <div><strong>{editing ? "Editing" : `Replying to ${context.outgoing ? "yourself" : bot.name}`}</strong><span className="with-icon"><KindIcon message={context} /><span>{summary(context)}</span></span></div>
          <button type="button" onClick={onCancel} aria-label={editing ? "Stop editing" : "Cancel reply"}><CloseIcon /></button>
        </div>
      )}
      {!editing && files.length > 0 && (
        <div className="tray">
          <ul>{files.map((f, i) => <Attachment key={`${f.name}-${i}`} file={f} onRemove={() => props.onRemoveFile(f)} />)}</ul>
          {hasVisual && (
            <button type="button" className="as-file" role="switch" aria-checked={asFile} onClick={() => setAsFile(!asFile)}>
              <FileIcon /> Send in original quality, as files <i className="toggle" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      <div className={topic && !editing ? `composer-box about ${TOPIC_COLOURS[topic]}` : "composer-box"} onMouseDown={focusText}>
        {/* Behind the field is the same text, which makes it as high as it has to be. */}
        <div className="writing" data-text={`${text}\u200b`}>
          <textarea
            ref={input}
            rows={1}
            value={text}
            onChange={(e) => { setText(e.target.value); setActive(0); }}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            placeholder={files.length ? "Add a caption…" : topic && !editing ? TOPICS[topic].placeholder : `Message ${bot.name}…`}
            aria-label={`Message ${bot.name}`}
            autoFocus={!isTouch()}
            enterKeyHint={isTouch() ? "enter" : "send"}
          />
        </div>
        <div className="composer-tools">
          {!editing && (
            <button type="button" className="plain" onClick={() => picker.current!.click()} aria-label="Attach files" title="Attach files"><AttachIcon /></button>
          )}
          <input ref={picker} type="file" multiple hidden
            onChange={(e) => { props.onAddFiles([...e.target.files!]); e.target.value = ""; }} />
          {editing ? <span className="topics" /> : <TopicChips value={topic} onPick={(picked) => { setTopic(picked); input.current?.focus(); }} />}
          {left < NEARLY_FULL && <small className={left < 0 ? "room none" : "room"} title="Characters left in this message">{left}</small>}
          <button type="button" className="plain emoji-button" {...emoji.trigger} aria-label="Emoji" title="Emoji"><SmileIcon /></button>
          {canSend || editing ? (
            <button type="submit" className="primary" data-own-sound={editing ? undefined : true} disabled={!canSend || saving} onMouseDown={keepKeyboard} aria-label={editing ? "Save changes" : "Send message"}>
              {editing ? <CheckIcon /> : <SendIcon />}
            </button>
          ) : (
            <button type="button" className="primary mic" onClick={() => void recorder.start()} aria-label="Record voice message" title="Record voice message"><MicIcon /></button>
          )}
        </div>
      </div>
      {emoji.anchor && (
        <Popover anchor={emoji.anchor} label="Emoji" onClose={emoji.close}><EmojiPicker onPick={(picked) => typeInto(input.current!, picked)} /></Popover>
      )}
    </form>
  );
}
