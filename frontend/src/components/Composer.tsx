import {
  useCallback, useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent,
} from "react";
import { isTouch } from "../device";
import { formatDuration, formatSize, summary } from "../format";
import { useBot } from "../hooks/useBot";
import { useRecorder } from "../hooks/useRecorder";
import { readTopic, TOPICS, withTopic, type TopicId } from "../topics";
import type { BotInfo, Message, SendMode } from "../types";
import { EmojiPicker } from "./EmojiPicker";
import {
  AttachIcon, CheckIcon, CloseIcon, EditIcon, FileIcon, MicIcon, ReplyIcon, SendIcon, SlashIcon, SmileIcon, TrashIcon,
} from "./Icons";
import { KindIcon } from "./KindIcon";
import { useLocalImage } from "./PendingBubble";
import { Popover, usePopover } from "./Popover";
import { TopicChips } from "./Topics";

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
  const draftKey = `draft:${bot.username}`;
  const [draft, setDraft] = useState(() => sessionStorage.getItem(draftKey) ?? "");
  useEffect(() => sessionStorage.setItem(draftKey, draft), [draftKey, draft]);
  /** What the next message is about. It is let go of once that is sent. */
  const [topic, setTopic] = useState<TopicId | null>(() => {
    const kept = sessionStorage.getItem(`topic:${bot.username}`) ?? "";
    return kept in TOPICS ? (kept as TopicId) : null;
  });
  useEffect(() => sessionStorage.setItem(`topic:${bot.username}`, topic ?? ""), [bot.username, topic]);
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
  const room = 4096 - (written ? written.start.length : topic ? withTopic(topic, " ").length : 0);
  const setText = editing ? setEdited : setDraft;
  const emoji = usePopover();

  const sendVoice = useCallback((file: File) => {
    onSend(topic ? withTopic(topic, "") : "", [file], "voice");
    setTopic(null);
  }, [onSend, topic]);
  const recorder = useRecorder(sendVoice, props.onError);

  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text, recorder.seconds === null]);

  const editingId = editing?.id;
  useEffect(() => () => setEdited(null), [editingId]);
  useEffect(() => { if (editing || replyTo || files.length) input.current?.focus(); }, [editing, replyTo, files]);

  const commands = !editing && /^\/\w*$/.test(text)
    ? props.commands.filter((c) => `/${c.command}`.startsWith(text.toLowerCase()))
    : [];
  const chosen = commands[Math.min(active, commands.length - 1)];

  const submit = async (value = text.trim()) => {
    if (editing && written) {
      if (!value || saving) return;
      setSaving(true);
      if (value === written.text || (await props.onEdit(editing.id, written.start + value))) onCancel();
      setSaving(false);
      return;
    }
    if (!value && !files.length) return;
    if (value.length > room) return props.onError(`That's too long for one message. Shorten it by ${value.length - room} characters`);
    // A command only works at the start of a message.
    const about = topic && !/^\/\w/.test(value) ? topic : null;
    onSend(about ? withTopic(about, value) : value, files, asFile ? "file" : "auto");
    setText("");
    if (about) setTopic(null);
    setAsFile(false);
    input.current?.focus();
  };

  const insert = (value: string) => {
    const el = input.current!;
    const { selectionStart: start, selectionEnd: end } = el;
    setText(text.slice(0, start) + value + text.slice(end));
    requestAnimationFrame(() => el.setSelectionRange(start + value.length, start + value.length));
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

  if (recorder.seconds !== null) {
    return (
      <div className="composer">
        <div className="composer-box recording">
          <button type="button" className="plain" onClick={() => recorder.stop(false)} aria-label="Discard recording"><TrashIcon /></button>
          <span className="recording-time" role="timer"><i /> Recording {formatDuration(recorder.seconds)}{topic && ` · ${TOPICS[topic].name}`}</span>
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
      <div className="composer-box">
        <div className="field">
          {!editing && <TopicChips value={topic} onPick={(picked) => { setTopic(picked); input.current?.focus(); }} />}
          {!editing && (
            <button type="button" className="plain" onClick={() => picker.current!.click()} aria-label="Attach files" title="Attach files"><AttachIcon /></button>
          )}
          <input ref={picker} type="file" multiple hidden
            onChange={(e) => { props.onAddFiles([...e.target.files!]); e.target.value = ""; }} />
          <textarea
            ref={input}
            rows={1}
            maxLength={room}
            value={text}
            onChange={(e) => { setText(e.target.value); setActive(0); }}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            placeholder={files.length ? "Add a caption…" : topic && !editing ? TOPICS[topic].placeholder : `Message ${bot.name}…`}
            aria-label={`Message ${bot.name}`}
            autoFocus={!isTouch()}
            enterKeyHint={isTouch() ? "enter" : "send"}
          />
          <button type="button" className="plain emoji-button" {...emoji.trigger} aria-label="Emoji" title="Emoji"><SmileIcon /></button>
        </div>
        {canSend || editing ? (
          <button type="submit" className="primary" data-own-sound={editing ? undefined : true} disabled={!canSend || saving} onMouseDown={keepKeyboard} aria-label={editing ? "Save changes" : "Send message"}>
            {editing ? <CheckIcon /> : <SendIcon />}
          </button>
        ) : (
          <button type="button" className="primary mic" onClick={() => void recorder.start()} aria-label="Record voice message" title="Record voice message"><MicIcon /></button>
        )}
      </div>
      {emoji.anchor && (
        <Popover anchor={emoji.anchor} label="Emoji" onClose={emoji.close}><EmojiPicker onPick={insert} /></Popover>
      )}
    </form>
  );
}
