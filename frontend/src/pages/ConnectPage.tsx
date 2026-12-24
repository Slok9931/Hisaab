import { useState, type FormEvent, type ReactNode } from "react";
import { api } from "../api";
import { Logo } from "../components/Logo";
import type { TelegramStatus, User } from "../types";

const STEPS = ["Your details", "Login code", "Your bot"];

interface Props {
  user: User;
  status: TelegramStatus;
  message: string | null;
  run: (step: () => Promise<TelegramStatus>) => Promise<void>;
  onDisconnect: () => Promise<void>;
  onLogout: () => void;
}

/** Walks someone through connecting their own Telegram account and choosing their bot. */
export function ConnectPage({ user, status, message, run, onDisconnect, onLogout }: Props) {
  const [busy, setBusy] = useState(false);
  const { step } = status;
  const current = step === "credentials" ? 0 : step === "bot" || step === "ready" ? 2 : 1;

  const during = async (work: () => Promise<unknown>) => {
    setBusy(true);
    await work();
    setBusy(false);
  };
  const submit = (send: (form: FormData) => Promise<TelegramStatus>) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void during(() => run(() => send(form)));
  };
  const text = (form: FormData, name: string) => String(form.get(name)).trim();

  const startAgain = () =>
    during(() => run(async () => { await api.telegram.cancel(); return api.telegram.status(); }));

  const button = (label: string): ReactNode => (
    <button className="primary-button" disabled={busy}>{busy ? "Please wait…" : label}</button>
  );

  return (
    <main className="connect">
      <div className="connect-card">
        <header>
          <Logo size={44} />
          <span>{user.email}</span>
          <a className="text-button" href="#tasks">Tasks</a>
          <a className="text-button" href="#expenses">Expenses</a>
          <a className="text-button" href="#jobs">Jobs</a>
          <button className="text-button" onClick={onLogout}>Sign out</button>
        </header>
        <ol className="steps" aria-label="Progress">
          {STEPS.map((name, i) => (
            <li key={name} className={i <= current ? "done" : ""} aria-current={i === current ? "step" : undefined}>
              {name}
            </li>
          ))}
        </ol>
        {message && <p className="connect-message" role="alert">{message}</p>}

        {step === "credentials" && (
          <form key="credentials" onSubmit={submit((form) => api.telegram.start({
            api_id: Number(text(form, "api_id")),
            api_hash: text(form, "api_hash"),
            phone: text(form, "phone"),
          }))}>
            <h1>Connect your Telegram</h1>
            <ol className="how-to">
              <li>Open <a href="https://my.telegram.org" target="_blank" rel="noreferrer noopener">my.telegram.org</a> and sign in.</li>
              <li>Choose <strong>API development tools</strong> and create an app. Any name works.</li>
              <li>Copy the API ID and hash here.</li>
            </ol>
            <label>API ID
              <input name="api_id" inputMode="numeric" pattern="[0-9]+" required autoFocus autoComplete="off" title="Numbers only" />
            </label>
            <label>API hash
              <input name="api_hash" type="password" required autoComplete="off" spellCheck={false} />
            </label>
            <label>Phone number
              <input name="phone" type="tel" placeholder="+91 98765 43210" required autoComplete="tel" />
            </label>
            {button("Send me a login code")}
            <p className="fine-print">
              This gives Hisaab's server full access to your Telegram account. Your details are stored
              encrypted, and Hisaab only opens the chat with the bot you choose. Continue only if you
              trust whoever runs this site. You can disconnect at any time. Hisaab isn't affiliated with
              Telegram. <a href="/privacy.html" target="_blank">What is stored</a>
            </p>
          </form>
        )}

        {step === "code" && (
          <form key="code" onSubmit={submit((form) => api.telegram.code(text(form, "code")))}>
            <h1>Enter your code</h1>
            <p>{status.code_in_app
              ? "Telegram sent a login code as a message in your Telegram app."
              : "Telegram sent you a login code by SMS, call or email."}</p>
            <label>Login code
              <input name="code" inputMode="numeric" required autoFocus autoComplete="one-time-code" />
            </label>
            {button("Continue")}
          </form>
        )}

        {step === "password" && (
          <form key="password" onSubmit={submit((form) => api.telegram.password(String(form.get("password"))))}>
            <h1>Enter your Telegram password</h1>
            <p>Your account uses two-step verification. The password is used once and never stored.</p>
            <label>Two-step verification password
              <input name="password" type="password" required autoFocus autoComplete="off" />
            </label>
            {button("Continue")}
          </form>
        )}

        {(step === "bot" || step === "ready") && (
          <form key="bot" onSubmit={submit((form) => api.telegram.bot(text(form, "username")))}>
            <h1>Choose your bot</h1>
            <p>Enter the username of the bot you want to chat with, such as your Instinct bot.</p>
            <label>Bot username
              <input name="username" placeholder="@your_bot" defaultValue={status.bot_username ?? ""} required autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} />
            </label>
            {button("Open the chat")}
          </form>
        )}

        {(step === "code" || step === "password") && (
          <button className="text-button" disabled={busy} onClick={startAgain}>Start again</button>
        )}
        {step === "bot" && (
          <div className="connect-links">
            {status.bot_username && (
              <button className="text-button" disabled={busy} onClick={() => during(() => run(api.telegram.status))}>
                Back to the chat
              </button>
            )}
            <button className="text-button" disabled={busy} onClick={() => during(onDisconnect)}>
              Disconnect this Telegram account
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
