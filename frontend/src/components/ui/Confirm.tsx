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
}

const ConfirmContext = createContext<(question: Question) => Promise<boolean>>(null!);
/** Asks before something that can't be undone. Resolves to whether to go ahead. */
export const useConfirm = () => useContext(ConfirmContext);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [asked, setAsked] = useState<(Question & { answer: (yes: boolean) => void }) | null>(null);
  const ask = useCallback(
    (question: Question) =>
      new Promise<boolean>((resolve) => {
        setAsked({ ...question, answer: (yes) => { setAsked(null); resolve(yes); } });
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

function ConfirmDialog({ title, text, action, icon = <TrashIcon />, answer }: Question & {
  answer: (yes: boolean) => void;
}) {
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
        <div>
          <button ref={cancel} onClick={() => answer(false)}>Cancel</button>
          <button className="go" onClick={() => answer(true)}>{action}</button>
        </div>
      </div>
    </dialog>
  );
}
