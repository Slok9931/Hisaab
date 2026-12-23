import { GoogleIcon } from "../components/Icons";
import { Logo } from "../components/Logo";

const ERRORS: Record<string, string> = {
  not_verified: "Google hasn't verified that account's email address.",
  oauth_failed: "Sign-in didn't finish. Please try again.",
};

/** A short made-up chat that shows what the app is for. */
const SAMPLE = [
  { mine: true, text: "Lunch 240, auto 85" },
  { mine: false, text: "Saved both under today." },
  { mine: true, text: "Applied for the design role at Acme" },
  { mine: false, text: "Noted. Want a reminder to follow up next week?" },
];

export function LoginPage() {
  const error = ERRORS[new URLSearchParams(location.search).get("error") ?? ""];

  return (
    <main className="login">
      <section className="login-panel">
        <div className="brand"><Logo size={36} /> <span>Hisaab <span lang="hi">हिसाब</span></span></div>
        <div className="login-card">
          <h1>Money, jobs and days, in one chat</h1>
          <p>Tell your Instinct bot what happened. It keeps the hisaab, so you don't have to.</p>
          {error && <p className="notice" role="alert">{error}</p>}
          <a className="google-button" href="/api/auth/login"><GoogleIcon /> Continue with Google</a>
          <small>Next, you'll connect your own Telegram account.</small>
        </div>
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
