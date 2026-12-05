// Sign-in screens.
// Students: Emory email + a FoundYou password (not their Emory password). First visit: create an account.
// Lost and found staff: pick your location, then that location's username and password. Emory IT resets
// forgotten passwords. A location's first sign-in uses a temporary password, then sets a new one.
// Accounts live on the server (image-recognition/src/foundyou.ts). For the class demo a location accepts any password.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, Eye, EyeOff, Search, ShieldCheck } from "lucide-react";
import { Link, navigate } from "./parts";
import { adminName, changePassword, deskById, isEmoryEmail, registerStudent, signInStaff, signInStudent, toast, useStore } from "./store";

export const MIN_PASSWORD = 12; // same rule as the backend

/** Sign in: back to the chat they came from, or the public page that sent them here, else the homepage.
 *  (Never "browser back": after signing out, that's an account page that just sends them here again.) */
function backFromSignIn() {
  const next = nextPath();
  if (next) return location.assign(next);
  try {
    const from = new URL(document.referrer);
    if (from.origin === location.origin && !/^\/(signin|signup|account|admin|claim)/.test(from.pathname)) return location.assign(from.pathname + from.search);
  } catch { /* no referrer */ }
  location.assign("/");
}

function AuthShell({ children, wide = false, back }: { children: ReactNode; wide?: boolean; back?: () => void }) {
  return (
    <div className="pt-auth">
      <header className="pt-auth-top">
        <a href="/" className="fy-logo pt-logo" aria-label="FoundYou home">
          <span className="fy-logo-icon" aria-hidden="true"><Search size={18} strokeWidth={2.4} /></span>FoundYou
        </a>
        {back && <button type="button" className="fy-back-link pt-auth-back" onClick={back}><ArrowLeft size={16} aria-hidden="true" />Back</button>}
      </header>
      <main id="pt-main" className={`pt-auth-card${wide ? " pt-auth-card--wide" : ""}`}>{children}</main>
    </div>
  );
}

function useFocusHeading() {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return ref;
}

/** Where to go after signing in, from ?next= (only our own pages, never another site). */
export function nextPath(): string | null {
  const next = new URLSearchParams(location.search).get("next") ?? "";
  return /^\/(lost\/agent|account|claim)(\/|\?|$)/.test(next) ? next : null;
}

/** Account pages switch without reloading; other pages (like the assistant) load normally. */
export function goTo(path: string) {
  if (/^\/(account|admin|signin|signup|claim)/.test(path)) navigate(path);
  else location.assign(path);
}

export function emailProblem(email: string) {
  const v = email.trim();
  if (!v) return "Enter your Emory email.";
  if (!v.includes("@")) return "That isn't an email address. It should look like yourname@emory.edu.";
  if (!isEmoryEmail(v)) return "FoundYou only works with Emory email addresses. Use the one ending in @emory.edu.";
  return "";
}

/** Password box with a show/hide button. */
export function PasswordField({ id, label, value, onChange, autoComplete, hint, error, inputRef }: {
  id: string; label: string; value: string; onChange: (v: string) => void; autoComplete: string;
  hint?: ReactNode; error?: string; inputRef?: React.Ref<HTMLInputElement>;
}) {
  const [shown, setShown] = useState(false);
  const describedBy = [hint ? `${id}-hint` : "", error ? `${id}-err` : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div className="pt-field">
      <label htmlFor={id}>{label}</label>
      <div className="pt-password">
        <input ref={inputRef} id={id} type={shown ? "text" : "password"} autoComplete={autoComplete} value={value}
          aria-invalid={Boolean(error)} aria-describedby={describedBy} onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="pt-password-toggle" aria-pressed={shown} onClick={() => setShown((v) => !v)}>
          {shown ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          <span className="fy-sr-only">{shown ? "Hide password" : "Show password"}</span>
        </button>
      </div>
      {hint && <p id={`${id}-hint`} className="pt-hint">{hint}</p>}
      {error && <p id={`${id}-err`} className="pt-error" role="alert">{error}</p>}
    </div>
  );
}

/** Sends a form to the server: the button says it's working, and the server's message shows if it says no. */
function useServer() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (work: () => Promise<void>) => {
    setBusy(true); setError("");
    try { await work(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return { busy, error, run };
}

function ServerError({ error }: { error: string }) {
  return error ? <p className="pt-error pt-server-error" role="alert">{error}</p> : null;
}

/* ================= Student sign-in ================= */

export function SignIn() {
  const heading = useFocusHeading();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const server = useServer();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next = { email: emailProblem(email), password: password ? "" : "Enter your password." };
    setErrors(next);
    if (next.email || next.password) return;
    void server.run(async () => { await signInStudent(email.trim(), password); goTo(nextPath() ?? "/account"); });
  };

  return (
    <AuthShell back={backFromSignIn}>
      <h1 ref={heading} tabIndex={-1}>Sign in</h1>
      <p className="pt-auth-lead">See the items you're looking for and the items you've found.</p>
      <form className="pt-form" onSubmit={submit} noValidate>
        <div className="pt-field">
          <label htmlFor="si-email">Emory email</label>
          <input id="si-email" type="email" autoComplete="username" placeholder="yourname@emory.edu" value={email}
            aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "si-email-err" : undefined}
            onChange={(e) => { setEmail(e.target.value); setErrors((x) => ({ ...x, email: "" })); }} />
          {errors.email && <p id="si-email-err" className="pt-error" role="alert">{errors.email}</p>}
        </div>
        <PasswordField id="si-password" label="Password" value={password} autoComplete="current-password"
          onChange={(v) => { setPassword(v); setErrors((x) => ({ ...x, password: "" })); }} error={errors.password}
          hint="Your FoundYou password, not your Emory password." />
        <ServerError error={server.error} />
        <button className="fy-btn fy-btn-primary pt-block" type="submit" disabled={server.busy}>{server.busy ? "Signing in…" : "Sign in"}</button>
      </form>
      <p className="pt-auth-switch">New to FoundYou? <Link to={`/signup${location.search}`}>Create an account</Link></p>
      <div className="pt-auth-staff">
        <p>Lost and found staff?</p>
        <Link to="/signin/staff" className="fy-btn fy-btn-secondary pt-sm">Staff sign in</Link>
      </div>
    </AuthShell>
  );
}

/* ================= Create an account ================= */

export function SignUp() {
  const heading = useFocusHeading();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const server = useServer();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const clear = (k: string) => setErrors((x) => ({ ...x, [k]: "" }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next = {
      name: name.trim() ? "" : "Enter your name, so the lost and found admin knows who they're talking to.",
      email: emailProblem(email),
      password: password.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters.` : "",
      confirm: confirm !== password ? "The passwords don't match." : "",
    };
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    void server.run(async () => {
      await registerStudent(name.trim(), email.trim(), password);
      toast("Account created. Welcome to FoundYou!");
      goTo(nextPath() ?? "/account");
    });
  };

  return (
    <AuthShell back={() => navigate(`/signin${location.search}`)}>
      <h1 ref={heading} tabIndex={-1}>Create your account</h1>
      <p className="pt-auth-lead">For Emory students and staff.</p>
      <form className="pt-form" onSubmit={submit} noValidate>
        <div className="pt-field">
          <label htmlFor="su-name">Full name</label>
          <input id="su-name" autoComplete="name" value={name} aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? "su-name-err" : undefined}
            onChange={(e) => { setName(e.target.value); clear("name"); }} />
          {errors.name && <p id="su-name-err" className="pt-error" role="alert">{errors.name}</p>}
        </div>
        <div className="pt-field">
          <label htmlFor="su-email">Emory email</label>
          <input id="su-email" type="email" autoComplete="username" placeholder="yourname@emory.edu" value={email}
            aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "su-email-err" : undefined}
            onChange={(e) => { setEmail(e.target.value); clear("email"); }} />
          {errors.email && <p id="su-email-err" className="pt-error" role="alert">{errors.email}</p>}
        </div>
        <PasswordField id="su-password" label="Create a password" value={password} autoComplete="new-password"
          onChange={(v) => { setPassword(v); clear("password"); }} error={errors.password}
          hint={<>At least {MIN_PASSWORD} characters. <strong>Don't use your Emory password.</strong></>} />
        <PasswordField id="su-confirm" label="Confirm password" value={confirm} autoComplete="new-password"
          onChange={(v) => { setConfirm(v); clear("confirm"); }} error={errors.confirm} />
        <ServerError error={server.error} />
        <button className="fy-btn fy-btn-primary pt-block" type="submit" disabled={server.busy}>{server.busy ? "Creating your account…" : "Create account"}</button>
      </form>
      <p className="pt-auth-switch">Already have an account? <Link to={`/signin${location.search}`}>Sign in</Link></p>
    </AuthShell>
  );
}

/* ================= Staff sign-in: location, then username and password ================= */

export function StaffSignIn() {
  const s = useStore();
  const heading = useFocusHeading();
  const [deskId, setDeskId] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ desk?: string; password?: string }>({});
  const [forgot, setForgot] = useState(false);
  const server = useServer();
  const passwordRef = useRef<HTMLInputElement>(null);
  const desk = deskById(s, deskId);
  const desks = [...s.desks].sort((a, b) => a.name.localeCompare(b.name));
  useEffect(() => { if (deskId) passwordRef.current?.focus(); }, [deskId]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next = { desk: desk ? "" : "Choose your lost and found location.", password: desk && !password ? "Enter your password." : "" };
    setErrors(next);
    if (next.desk || next.password || !desk) return;
    void server.run(async () => { await signInStaff(desk.id, password); }); // the page then sends them on
  };

  return (
    <AuthShell back={() => navigate("/signin")}>
      <span className="pt-auth-icon" aria-hidden="true"><ShieldCheck /></span>
      <h1 ref={heading} tabIndex={-1}>Staff sign in</h1>
      <p className="pt-auth-lead">For lost and found staff. Each location has its own account.</p>
      <form className="pt-form" onSubmit={submit} noValidate>
        <div className="pt-field">
          <label htmlFor="st-location">Your location</label>
          <select id="st-location" value={deskId} aria-invalid={Boolean(errors.desk)} aria-describedby={errors.desk ? "st-location-err" : undefined}
            onChange={(e) => { setDeskId(e.target.value); setErrors({}); setPassword(""); }}>
            <option value="">Choose a location</option>
            {desks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          {errors.desk && <p id="st-location-err" className="pt-error" role="alert">{errors.desk}</p>}
        </div>
        {desk && <>
          <p className="pt-location-detail">{desk.place}</p>
          <div className="pt-field">
            <label htmlFor="st-username">Username</label>
            <input id="st-username" value={desk.username} readOnly autoComplete="username" className="pt-readonly" />
          </div>
          <PasswordField id="st-password" label="Password" value={password} autoComplete="current-password" inputRef={passwordRef}
            onChange={(v) => { setPassword(v); setErrors({}); }} error={errors.password} />
        </>}
        <ServerError error={server.error} />
        <button className="fy-btn fy-btn-primary pt-block" type="submit" disabled={server.busy}>{server.busy ? "Signing in…" : "Sign in"}</button>
      </form>
      <div className="pt-auth-help">
        <button type="button" className="pt-link-btn" aria-expanded={forgot} aria-controls="st-forgot" onClick={() => setForgot((v) => !v)}>Forgot your password?</button>
        {forgot && <p id="st-forgot" className="pt-hint">Contact Emory IT to reset your location's password.</p>}
      </div>
      <p className="pt-auth-switch">Not staff? <Link to="/signin">Student sign in</Link></p>
    </AuthShell>
  );
}

/* ================= A location's first sign-in: set a new password ================= */

export function SetNewPassword() {
  const s = useStore();
  const heading = useFocusHeading();
  const desk = deskById(s, s.session?.deskId);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const server = useServer();
  const [agree, setAgree] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  if (!desk) return null;
  const rules = [
    { ok: password.length >= MIN_PASSWORD, text: `At least ${MIN_PASSWORD} characters` },
    { ok: /[a-z]/i.test(password) && /\d/.test(password), text: "Letters and at least one number" },
  ];
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next = {
      password: rules.every((r) => r.ok) ? "" : "Your new password doesn't meet the rules yet.",
      confirm: confirm !== password ? "The passwords don't match." : "",
      agree: agree ? "" : "Please confirm you'll keep this account private.",
    };
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    void server.run(async () => { await changePassword(password); toast("Password updated."); navigate("/admin"); });
  };
  return (
    <AuthShell>
      <span className="pt-auth-icon" aria-hidden="true"><ShieldCheck /></span>
      <h1 ref={heading} tabIndex={-1}>Set a new password</h1>
      <p className="pt-auth-lead">You signed in to <strong>{adminName(desk)}</strong> with a temporary password. Choose a new one to continue.</p>
      <form className="pt-form" onSubmit={submit} noValidate>
        <PasswordField id="np-password" label="New password" value={password} autoComplete="new-password"
          onChange={(v) => { setPassword(v); setErrors((x) => ({ ...x, password: "" })); }} error={errors.password} />
        <ul className="pt-rules" aria-label="Password rules">{rules.map((r) => <li key={r.text} className={r.ok ? "ok" : ""}>{r.ok ? "✓" : "•"} {r.text}</li>)}</ul>
        <PasswordField id="np-confirm" label="Confirm new password" value={confirm} autoComplete="new-password"
          onChange={(v) => { setConfirm(v); setErrors((x) => ({ ...x, confirm: "" })); }} error={errors.confirm} />
        <div className="pt-privacy">
          <h2>Keep this account private</h2>
          <ul>
            <li>Share the password only with staff who work at this location.</li>
            <li>Sign out when you leave a shared computer.</li>
            <li>If someone leaves your team, ask Emory IT to reset it.</li>
          </ul>
        </div>
        <div className="pt-check">
          <input id="np-agree" type="checkbox" checked={agree} aria-describedby={errors.agree ? "np-agree-err" : undefined} onChange={(e) => { setAgree(e.target.checked); setErrors((x) => ({ ...x, agree: "" })); }} />
          <label htmlFor="np-agree">I'll keep this account private. FoundYou does its best to keep accounts secure but isn't responsible for access shared outside this location.</label>
        </div>
        {errors.agree && <p id="np-agree-err" className="pt-error" role="alert">{errors.agree}</p>}
        <ServerError error={server.error} />
        <button className="fy-btn fy-btn-primary pt-block" type="submit" disabled={server.busy}>{server.busy ? "Saving…" : "Save and continue"}</button>
      </form>
    </AuthShell>
  );
}
