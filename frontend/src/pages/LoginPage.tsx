import { GoogleIcon } from "../components/Icons";
import { Logo } from "../components/Logo";

const ERRORS: Record<string, string> = {
  not_verified: "Google hasn't verified that account's email address.",
  oauth_failed: "Sign-in didn't finish. Please try again.",
};

const DELETED: Record<string, string> = {
  all: "Your account and everything in it is deleted.",
  session: "Your account and everything in it is deleted, but Telegram couldn't be reached. Remove Hisaab yourself in Telegram > Settings > Devices.",
};

/** A short made-up chat that shows what the app is for. */
const SAMPLE = [
  { mine: true, text: "Lunch 240, auto 85" },
  { mine: false, text: "Saved both under today." },
  { mine: true, text: "Applied for the design role at Acme" },
  { mine: false, text: "Noted. Want a reminder to follow up next week?" },
];

export function LoginPage() {
  const asked = new URLSearchParams(location.search);
  const error = ERRORS[asked.get("error") ?? ""];
  const deleted = DELETED[asked.get("deleted") ?? ""];

  return (
    <main className="login">
      <section className="login-panel">
        <div className="brand"><Logo size={36} /> <span>Hisaab <span lang="hi">हिसाब</span><small>Not in Qitaab</small></span></div>
        <div className="login-card">
          <h1>Money, jobs and days, in one place</h1>
          <p>Your tasks, expenses, workouts, applications and notes. Add them yourself, or tell the Instinct bot and it keeps the hisaab.</p>
          {error && <p className="notice" role="alert">{error}</p>}
          {deleted && <p className="notice done" role="status">{deleted}</p>}
          <a className="google-button" href="/api/auth/login"><GoogleIcon /> Continue with Google</a>
          <small>Telegram is only for the chat. You can connect it later, or not at all.</small>
        </div>
        <footer className="login-about">
          <p>
            Hisaab is a personal, open-source project. If you connect your Telegram account,
            you can chat with the Instinct bot here. It isn't made by or affiliated with Telegram or Google.
          </p>
          <nav aria-label="About Hisaab">
            <a href="/privacy.html">Privacy</a>
            <a href="https://github.com/Slok9931/Hisaab" target="_blank" rel="noreferrer noopener">Source code</a>
          </nav>
        </footer>
      </section>
      <section className="login-preview" aria-hidden="true">
        <div className="sample">
          {SAMPLE.map(({ mine, text }) => (
            <p key={text} className={mine ? "mine" : ""}>{text}</p>
          ))}
        </div>
      </section>
    </main>
  );
}
