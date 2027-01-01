import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import type { ApiToken } from "../types";
import { CodeIcon, TrashIcon } from "./Icons";
import { useConfirm } from "./ui/Confirm";

const day = (at: string) => new Date(at).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });

/** The token that lets your own programs note food and move applications. */
export function ApiSettings({ onProblem }: { onProblem: (problem: string) => void }) {
  /** Undefined until it is known. */
  const [info, setInfo] = useState<ApiToken | null>();
  /** Only right after it was made, as Hisaab keeps no copy. */
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const confirm = useConfirm();
  useEffect(() => {
    api.token.get().then(setInfo, (cause) => onProblem(errorMessage(cause)));
  }, [onProblem]);

  const create = async () => {
    if (info && !(await confirm({ title: "Make a new token?", text: "The one you have stops working.", action: "Make new" }))) return;
    try {
      const made = await api.token.create();
      setInfo(made);
      setToken(made.token);
      setCopied(false);
    } catch (cause) {
      onProblem(errorMessage(cause));
    }
  };
  const revoke = async () => {
    if (!(await confirm({ title: "Revoke the token?", text: "Whatever uses it can no longer reach your account.", action: "Revoke" }))) return;
    try {
      await api.token.revoke();
      setInfo(null);
      setToken(null);
    } catch (cause) {
      onProblem(errorMessage(cause));
    }
  };

  return (
    <>
      <button disabled={info === undefined} onClick={() => void create()}>
        <CodeIcon />
        <span className="item-text">
          {info ? "Make a new token" : "Create a token"}
          {info && <small>Made {day(info.created_at)}, {info.used_at ? `last used ${day(info.used_at)}` : "not used yet"}</small>}
        </span>
      </button>
      {token && (
        <div className="new-token">
          <code>{token}</code>
          <button className="pill" onClick={() => void navigator.clipboard.writeText(token).then(() => setCopied(true), () => onProblem("Select the token and copy it"))}>
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}
      {info && <button className="danger" onClick={() => void revoke()}><TrashIcon /> Revoke token</button>}
      <p className="item-hint">
        {token ? "Copy it now. It isn’t shown again." : "Lets your own scripts and assistants note food, read a day and move applications, without signing in."}{" "}
        <a href="https://github.com/Slok9931/Hisaab#api" target="_blank" rel="noreferrer noopener">How to use it</a>
      </p>
    </>
  );
}
