import {
  createContext, useCallback, useContext, useLayoutEffect, useRef, useState, type ReactNode,
} from "react";
import { TrashIcon } from "../Icons";

interface Question {
  title: string;
  text: string;
  /** What the button that goes ahead says. */
  action: string;
  icon?: ReactNode;
  /** A second way to go ahead, for more than the first. */
  more?: string;
  /** A word to type first, for what matters most. */
  typed?: string;
}
type Answer = false | "yes" | "more";

const ConfirmContext = createContext<(question: Question) => Promise<Answer>>(null!);
/** Asks before something that can't be undone. Resolves to false, or how to go ahead. */
export const useConfirm = () => useContext(ConfirmContext);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [asked, setAsked] = useState<(Question & { answer: (answer: Answer) => void }) | null>(null);
  const ask = useCallback(
    (question: Question) =>
      new Promise<Answer>((resolve) => {
        setAsked({ ...question, answer: (answer) => { setAsked(null); resolve(answer); } });
      }),
    [],
  );
  return (
    <ConfirmContext value={ask}>
      {children}
      {asked && <ConfirmDialog {...asked} />}
    </ConfirmContext>
  );
}

function ConfirmDialog({ title, text, action, more, typed, icon = <TrashIcon />, answer }: Question & {
  answer: (answer: Answer) => void;
}) {
  const [word, setWord] = useState("");
  const sure = !typed || word.trim().toLowerCase() === typed.toLowerCase();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    dialog.current!.showModal();
    cancel.current!.focus();
  }, []);
  return (
    <dialog ref={dialog} className="confirm" role="alertdialog" aria-labelledby="confirm-title" aria-describedby="confirm-text"
      onCancel={(event) => { event.preventDefault(); answer(false); }}
      onClick={(event) => event.target === event.currentTarget && answer(false)}>
      <div className="confirm-body">
        <span className="confirm-icon">{icon}</span>
        <h2 id="confirm-title">{title}</h2>
        <p id="confirm-text">{text}</p>
        {typed && (
          <label>Type <strong>{typed}</strong> to go on
            <input value={word} onChange={(e) => setWord(e.target.value)} onKeyDown={(e) => e.key === "Enter" && sure && answer("yes")}
              autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
          </label>
        )}
        <div className={more && "stacked"}>
          <button ref={cancel} onClick={() => answer(false)}>Cancel</button>
          <button className="go" disabled={!sure} onClick={() => answer("yes")}>{action}</button>
          {more && <button className="go" onClick={() => answer("more")}>{more}</button>}
        </div>
      </div>
    </dialog>
  );
}
