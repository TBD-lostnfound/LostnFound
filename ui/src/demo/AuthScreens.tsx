// Sign in with a one-time code sent to an Emory email. No passwords anywhere.
// The first sign-in creates the account, so there is no separate sign-up.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Mail, Search, ShieldCheck } from "lucide-react";
import { Link, navigate } from "./parts";
import { deskById, isEmoryEmail, nameFromEmail, toast, update, useStore, adminName } from "./store";

function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="pt-auth">
      <header className="pt-auth-top">
        <Link to="/demo/signin" className="fy-logo pt-logo" aria-label="FoundYou sign in">
          <span className="fy-logo-icon" aria-hidden="true"><Search size={18} strokeWidth={2.4} /></span>FoundYou
        </Link>
      </header>
      <main id="pt-main" className="pt-auth-card">{children}</main>
    </div>
  );
}

function emailProblem(email: string) {
  const v = email.trim();
  if (!v) return "Enter your Emory email.";
  if (!v.includes("@")) return "That isn't an email address. It should look like yourname@emory.edu.";
  if (!isEmoryEmail(v)) return "FoundYou only works with Emory email addresses. Use the one ending in @emory.edu.";
  return "";
}

export function SignIn() {
  const s = useStore();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const firstRender = useRef(true);
  // Put the cursor where the person types next: the code box after sending, the email box when going back.
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    (step === "code" ? codeInput : emailInput).current?.focus();
  }, [step]);

  const address = email.trim().toLowerCase();
  const desk = s.desks.find((d) => d.email === address);

  const sendCode = (e: FormEvent) => {
    e.preventDefault();
    const problem = emailProblem(email);
    // The public demo never sends emails: point people to the demo accounts instead.
    if (!problem && s.live) { setError("This demo doesn't send sign-in emails. Use one of the demo accounts below."); return; }
    setError(problem);
    if (!problem) { setStep("code"); setCode(""); }
  };

  // One-click demo accounts (no email needed).
  const demoStudent = () => {
    update((d) => { d.session = { role: "student", email: d.student.email }; });
    navigate("/demo/account");
  };
  const demoAdmin = () => {
    update((d) => { d.session = { role: "admin", email: "esc@emory.edu", deskId: "esc" }; });
    navigate(s.deskNeedsWelcome.esc ? "/demo/welcome" : "/demo/admin");
  };

  const checkCode = (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) { setError("Enter the 6-digit code from the email."); return; }
    if (desk) {
      update((d) => { d.session = { role: "admin", email: address, deskId: desk.id }; });
      navigate(s.deskNeedsWelcome[desk.id] ? "/demo/welcome" : "/demo/admin");
    } else {
      update((d) => {
        d.session = { role: "student", email: address };
        if (d.student.email !== address) d.student = { ...d.student, email: address, name: nameFromEmail(address) };
      });
      navigate("/demo/account");
    }
  };

  if (step === "code") return (
    <AuthShell>
      <span className="pt-auth-icon" aria-hidden="true"><Mail /></span>
      <h1 ref={heading} tabIndex={-1}>Check your email</h1>
      <p className="pt-auth-lead">
        We sent a 6-digit code to <strong>{address}</strong>{desk ? ", your shared admin inbox" : ""}. It works for 10 minutes.
      </p>
      <form className="pt-form" onSubmit={checkCode} noValidate>
        <div className="pt-field">
          <label htmlFor="pt-code">Code</label>
          <input ref={codeInput} id="pt-code" className="pt-code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
            value={code} aria-invalid={Boolean(error)} aria-describedby="pt-code-msg"
            onChange={(e) => { setCode(e.target.value.replace(/\D/g, "")); setError(""); }} />
          {error ? <p id="pt-code-msg" className="pt-error" role="alert">{error}</p>
            : <p id="pt-code-msg" className="pt-hint">Prototype: any 6 digits work.</p>}
        </div>
        <button className="fy-btn fy-btn-primary pt-block" type="submit">Sign in</button>
      </form>
      <p className="pt-auth-switch">
        <button type="button" className="pt-link-btn" onClick={() => toast("We sent a new code.")}>Send a new code</button>
        <span aria-hidden="true"> · </span>
        <button type="button" className="pt-link-btn" onClick={() => { setStep("email"); setError(""); }}>Use a different email</button>
      </p>
    </AuthShell>
  );

  return (
    <AuthShell>
      <h1 ref={heading} tabIndex={-1}>Sign in to FoundYou</h1>
      <p className="pt-auth-lead">No password needed. We'll email you a code.</p>
      <form className="pt-form" onSubmit={sendCode} noValidate>
        <div className="pt-field">
          <label htmlFor="pt-email">Emory email</label>
          <input ref={emailInput} id="pt-email" type="email" autoComplete="email" placeholder="yourname@emory.edu" value={email}
            aria-invalid={Boolean(error)} aria-describedby="pt-email-msg"
            onChange={(e) => { setEmail(e.target.value); setError(""); }} />
          {error ? <p id="pt-email-msg" className="pt-error" role="alert">{error}</p>
            : <p id="pt-email-msg" className="pt-hint">Use your Emory email, ending in @emory.edu. Lost and found admins: use your location's email, like esc@emory.edu.</p>}
        </div>
        <button className="fy-btn fy-btn-primary pt-block" type="submit">Email me a code</button>
      </form>
      <p className="pt-auth-foot">First time here? Signing in creates your account.</p>
      <p className="pt-auth-foot"><Link to="/demo/lost">Lost something? Ask the assistant, no account needed</Link></p>
      <section className="pt-demo-accounts" aria-labelledby="pt-demo-h">
        <h2 id="pt-demo-h">Try it with a demo account</h2>
        <p className="pt-hint">No email needed. Demo accounts are shared and reset regularly, so don't enter anything personal.</p>
        <div className="pt-actions">
          <button type="button" className="fy-btn fy-btn-secondary pt-sm" onClick={demoStudent}>Continue as a student</button>
          <button type="button" className="fy-btn fy-btn-secondary pt-sm" onClick={demoAdmin}>Continue as the ESC desk admin</button>
        </div>
      </section>
    </AuthShell>
  );
}

/** Shown once, the first time a desk signs in. */
export function DeskWelcome() {
  const s = useStore();
  const desk = deskById(s, s.session?.deskId);
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  if (!desk) return <SignIn />;
  const go = (e: FormEvent) => {
    e.preventDefault();
    if (!agree) { setError("Please confirm before you continue."); return; }
    update((d) => { d.deskNeedsWelcome[desk.id] = false; });
    navigate("/demo/admin");
  };
  return (
    <AuthShell>
      <span className="pt-auth-icon" aria-hidden="true"><ShieldCheck /></span>
      <h1 ref={heading} tabIndex={-1}>Welcome, {adminName(desk)}</h1>
      <p className="pt-auth-lead">Sign-in codes for this desk go to <strong>{desk.email}</strong>. Anyone who can read that inbox can sign in.</p>
      <div className="pt-privacy">
        <h2>Keep this account private</h2>
        <ul>
          <li>Only staff who work at this lost and found should have access to its inbox.</li>
          <li>Never forward a sign-in code to anyone.</li>
          <li>Sign out when you leave a shared computer.</li>
        </ul>
      </div>
      <form className="pt-form" onSubmit={go} noValidate>
        <div className="pt-check">
          <input id="pt-agree" type="checkbox" checked={agree} aria-describedby={error ? "pt-agree-msg" : undefined} onChange={(e) => { setAgree(e.target.checked); setError(""); }} />
          <label htmlFor="pt-agree">I'll keep this account private. FoundYou does its best to keep accounts secure but isn't responsible for access shared outside your team.</label>
        </div>
        {error && <p id="pt-agree-msg" className="pt-error" role="alert">{error}</p>}
        <button className="fy-btn fy-btn-primary pt-block" type="submit">Continue</button>
      </form>
    </AuthShell>
  );
}
