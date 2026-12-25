import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api } from "../api";
import { Logo } from "../components/Logo";
import { PhoneField } from "../components/ui/PhoneField";
import { BOT_USERNAME } from "../hooks/useBot";
import type { TelegramStatus, User } from "../types";

const STEPS = ["Your details", "Login code"];

interface Props {
  user: User;
  status: TelegramStatus;
  message: string | null;
  run: (step: () => Promise<TelegramStatus>) => Promise<void>;
  onDisconnect: () => Promise<void>;
  onLogout: () => void;
}

/** Walks someone through connecting their own Telegram account. */
export function ConnectPage({ user, status, message, run, onDisconnect, onLogout }: Props) {
  const [busy, setBusy] = useState(false);
  const { step } = status;
  const current = step === "credentials" ? 0 : 1;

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
  // The chat normally opens right after signing in. If it didn't, this tries once more by itself.
  const tried = useRef(false);
  useEffect(() => {
    if (step !== "bot" || tried.current) return;
    tried.current = true;
    void during(() => run(api.telegram.bot));
  }, [step]);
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
          <nav aria-label="Pages">
            <a className="text-button" href="#dashboard">Dashboard</a>
            <a className="text-button" href="#tasks">Tasks</a>
            <a className="text-button" href="#expenses">Expenses</a>
            <a className="text-button" href="#jobs">Jobs</a>
            <a className="text-button" href="#news">News</a>
            <a className="text-button" href="#notes">Notes</a>
          </nav>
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
            <PhoneField label="Phone number" name="phone" />
            {button("Send me a login code")}
            <p className="fine-print">
              This gives Hisaab's server full access to your Telegram account. Your details are stored
              encrypted, and Hisaab only opens the chat with @{BOT_USERNAME}. Continue only if you
              trust whoever runs this site. After you send /start to the bot, Hisaab asks it to bring you
              news every day. You can disconnect at any time. Hisaab isn't affiliated with Telegram. <a href="/privacy.html" target="_blank">What is stored</a>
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

        {step === "bot" && (
          <form key="bot" onSubmit={submit(() => api.telegram.bot())}>
            <h1>Opening your chat</h1>
            <p>You're signed in to Telegram. Hisaab is opening the chat with @{BOT_USERNAME}.</p>
            {button("Try again")}
          </form>
        )}

        {(step === "code" || step === "password") && (
          <button className="text-button" disabled={busy} onClick={startAgain}>Start again</button>
        )}
        {step === "bot" && (
          <button className="text-button" disabled={busy} onClick={() => during(onDisconnect)}>Disconnect this Telegram account</button>
        )}
      </div>
    </main>
  );
}
