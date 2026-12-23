import { Logo } from "../components/Logo";

const ERRORS: Record<string, string> = {
  not_verified: "Google hasn't verified that account's email address.",
  oauth_failed: "Sign-in didn't finish. Please try again.",
};

export function LoginPage() {
  const error = ERRORS[new URLSearchParams(location.search).get("error") ?? ""];

  return (
    <main className="login">
      <section className="login-hero">
        <Logo size={72} />
        <h1>
          Hisaab <span lang="hi">हिसाब</span>
        </h1>
        <p>Keep count of your jobs, money and days, starting with one conversation.</p>
      </section>
      <section className="login-panel">
        <div className="login-card">
          <h2>Welcome</h2>
          <p>Sign in with Google, then connect your own Telegram.</p>
          {error && <p className="notice error" role="alert">{error}</p>}
          <a className="google-button" href="/api/auth/login">
            <span aria-hidden="true">G</span> Continue with Google
          </a>
        </div>
      </section>
    </main>
  );
}
