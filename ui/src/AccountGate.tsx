import { useEffect, useState, type ReactNode, type FormEvent } from "react";
import { api, refreshSession, type Session } from "./api";
import "./account.css";
export default function AccountGate({ children, staffOnly = false }: { children: ReactNode; staffOnly?: boolean }) {
  const [auth, setAuth] = useState<Session | null>(null),
    [error, setError] = useState(""),
    [mode, setMode] = useState("login"),
    [username, setUsername] = useState(""),
    [password, setPassword] = useState(""),
    [recovery, setRecovery] = useState(""),
    [backup, setBackup] = useState(""),
    [busy, setBusy] = useState(false);
  const [sso,setSso]=useState(false);
  useEffect(()=>{fetch("/api/account/auth/sso/config").then(r=>r.ok?r.json():Promise.resolve({enabled:false})).then(d=>setSso(Boolean(d.enabled))).catch(()=>{});},[]);
  const reload = () => {
    setError("");
    refreshSession()
      .then(setAuth)
      .catch((e) => setError(e.message));
  };
  useEffect(reload, []);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await api(`/api/account/auth/${mode}`, {
        method: "POST",
        body: JSON.stringify({
          username,
          password,
          ...(mode === "recover" ? { recovery } : {}),
        }),
      });
      setPassword("");
      if (data.recovery) setBackup(data.recovery);
      if (mode === "recover") {
        setMode("login");
        setRecovery("");
      } else setAuth(await refreshSession());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (backup)
    return (
      <main className="account-shell">
        <h1>Save your recovery key</h1>
        <p>
          Keep this key somewhere private. It can reset your password. We cannot
          email a replacement.
        </p>
        <code className="recovery-key">{backup}</code>
        <button
          className="fy-btn fy-btn-primary"
          onClick={() => {
            setBackup("");
            reload();
          }}
        >
          I saved it — continue
        </button>
      </main>
    );
  if (auth?.user) return <>{auth.localTest&&<p className="local-test-banner" role="status">Local test build · Emails stay in the simulated local inbox · Campus-email verification is simulated.</p>}{children}</>;
  if (!auth && !error)
    return (
      <main className="account-shell" role="status">
        Loading your account…
      </main>
    );
  return (
    <main className="account-shell">
      <a href="/">← FoundYou home</a>
      <h1>
        {mode === "register"
          ? "Create your FoundYou account"
          : mode === "recover"
            ? "Recover your account"
            : staffOnly ? "Staff sign in" : "Sign in to FoundYou"}
      </h1>
      <p>
        {staffOnly ? "Use your existing FoundYou account assigned staff access by the app administrator. A new account or campus-email badge does not grant staff access." : "Accounts protect reports and private claim answers. This is a FoundYou account; it does not verify Emory enrollment."}
      </p>
      {sso&&<p><a className="fy-btn fy-btn-secondary" href="/api/account/auth/sso/start">Institutional sign-in</a></p>}
      <form onSubmit={submit} className="account-form">
        <label>
          Username
          <input
            required
            autoComplete="username"
            pattern="[a-zA-Z0-9_-]{3,32}"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>
        {mode === "recover" && (
          <label>
            Recovery key
            <input
              required
              value={recovery}
              onChange={(e) => setRecovery(e.target.value)}
            />
          </label>
        )}
        <label>
          {mode === "recover" ? "New password" : "Password"}
          <input
            type="password"
            required
            minLength={12}
            maxLength={128}
            autoComplete={
              mode === "login" ? "current-password" : "new-password"
            }
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button disabled={busy} className="fy-btn fy-btn-primary">
          {busy
            ? "Please wait…"
            : mode === "register"
              ? "Create account"
              : mode === "recover"
                ? "Reset password"
                : "Sign in"}
        </button>
      </form>
      <div className="account-actions">
        {!staffOnly && <button
          onClick={() => setMode(mode === "register" ? "login" : "register")}
        >
          {mode === "register"
            ? "Use an existing account"
            : "Create an account"}
        </button>}
        <button onClick={() => setMode("recover")}>Use recovery key</button>
        <button onClick={reload}>Retry connection</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </main>
  );
}
