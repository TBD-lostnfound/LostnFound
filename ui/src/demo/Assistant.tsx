// Public "Lost something?" assistant (/lost/try). Anyone can use it without an account.
// The chat stays in this browser only. Sign-in is asked for at the moment the person wants
// something from an admin ("This might be mine" or "Keep looking"), right inside
// the chat, and then everything they told the assistant is saved to their account.
// In the real app this is the FoundYou agent; here a short scripted chat stands in for it.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Mail, Search, Sparkles } from "lucide-react";
import { ItemPhoto, Link, navigate } from "./parts";
import { emailProblem, MIN_PASSWORD, PasswordField } from "./AuthScreens";
import {
  act, adminName, AREAS, CATEGORY_LABEL, deskById, possibleMatches, prettyDate, registerStudent, signInStudent,
  toast, useStore, placeName, type Category, type SearchFields,
} from "./store";

type Step = "what" | "where" | "when" | "details" | "results";
type Chat = { step: Step; category: Category | ""; title: string; area: string; when: string; details: string; pending?: { kind: "claim"; itemId: string } | { kind: "save" } };

const CHAT_KEY = "fy-prototype-chat";
const blank: Chat = { step: "what", category: "", title: "", area: "", when: new Date().toISOString().slice(0, 10), details: "" };
const loadChat = (): Chat => { try { return { ...blank, ...JSON.parse(sessionStorage.getItem(CHAT_KEY) ?? "{}") }; } catch { return blank; } };
const saveChat = (c: Chat) => { try { sessionStorage.setItem(CHAT_KEY, JSON.stringify(c)); } catch { /* optional */ } };
const clearChat = () => { try { sessionStorage.removeItem(CHAT_KEY); } catch { /* optional */ } };

export default function Assistant() {
  const s = useStore();
  const signedIn = s.session?.role === "student";
  const [chat, setChatState] = useState<Chat>(loadChat);
  const setChat = (next: Chat) => { setChatState(next); saveChat(next); };
  const inputRef = useRef<HTMLInputElement & HTMLSelectElement & HTMLTextAreaElement>(null);
  useEffect(() => { inputRef.current?.focus(); }, [chat.step]);

  const matches = chat.category ? possibleMatches(s, { category: chat.category }) : [];
  const fields = (): SearchFields => ({ title: chat.title || CATEGORY_LABEL[chat.category as Category], category: chat.category as Category, lostArea: chat.area, lostWhen: chat.when, description: chat.details });

  // Do what the person asked for. Only ever called once they're signed in.
  const finish = (action: NonNullable<Chat["pending"]>) => {
    const id = act({ type: "startSearch", fields: fields(), claimItemId: action.kind === "claim" ? action.itemId : undefined });
    clearChat();
    const item = action.kind === "claim" ? s.items.find((i) => i.id === action.itemId) : undefined;
    toast(item ? `Saved to your account and sent to the ${adminName(deskById(s, item.deskId))}.` : "Saved to your account. It will show up under My items if an admin finds something like it.");
    navigate(`/account/items/${id}`);
  };
  const ask = (action: NonNullable<Chat["pending"]>) => { if (signedIn) finish(action); else setChat({ ...chat, pending: action }); };

  const send = (e: FormEvent) => {
    e.preventDefault();
    if (chat.step === "what" && !chat.category) return;
    const order: Step[] = ["what", "where", "when", "details", "results"];
    setChat({ ...chat, step: order[order.indexOf(chat.step) + 1] });
  };

  const said = (who: "bot" | "me", text: string, key: string) => <li key={key} className={`pt-chat-msg ${who === "me" ? "mine" : ""}`}><span className="fy-sr-only">{who === "me" ? "You: " : "Assistant: "}</span>{text}</li>;
  const stepIs = (st: Step) => ["what", "where", "when", "details", "results"].indexOf(chat.step) > ["what", "where", "when", "details", "results"].indexOf(st);

  return (
    <div className="pt-app">
      <header className="pt-topbar"><div className="pt-topbar-inner">
        <Link to={signedIn ? "/account" : "/lost/try"} className="fy-logo pt-logo" aria-label="FoundYou home">
          <span className="fy-logo-icon" aria-hidden="true"><Search size={18} strokeWidth={2.4} /></span>FoundYou
        </Link>
        {signedIn ? <Link to="/account" className="pt-tab">My items</Link> : <Link to="/signin" className="pt-tab">Sign in</Link>}
      </div></header>
      <main id="pt-main" className="pt-main">
        {signedIn && <Link to="/account" className="pt-back"><ArrowLeft size={16} aria-hidden="true" />My items</Link>}
        <h1 tabIndex={-1}>Lost something?</h1>
        <p className="pt-lead">Tell the assistant about it. No account needed to look. {signedIn ? "" : "This chat stays in your browser until you save it."}</p>
        <p className="pt-hint">Prototype: in the real app this is the FoundYou assistant. A short scripted chat stands in for it here.</p>

        <section className="pt-panel pt-chat" aria-label="Chat with the FoundYou assistant">
          <ol className="pt-chat-log" role="log" aria-live="polite">
            {said("bot", "Hi! What did you lose?", "q1")}
            {stepIs("what") && said("me", `${chat.title || CATEGORY_LABEL[chat.category as Category]}`, "a1")}
            {stepIs("what") && said("bot", "Roughly where were you when you last had it?", "q2")}
            {stepIs("where") && said("me", chat.area || "Not sure", "a2")}
            {stepIs("where") && said("bot", "When did you last have it?", "q3")}
            {stepIs("when") && said("me", prettyDate(chat.when), "a3")}
            {stepIs("when") && said("bot", "Is there anything that would make yours stand out, like marks, damage or something attached?", "q4")}
            {stepIs("details") && said("me", chat.details || "Nothing else", "a4")}
            {chat.step === "results" && said("bot", matches.length
              ? (matches.length === 1 ? "This could be a match. Take a look." : "These could be a match. Take a look.")
              : "I don't see anything that fits yet. Items get handed in all the time.", "q5")}
          </ol>

          {chat.step !== "results" && <form className="pt-chat-input" onSubmit={send}>
            {chat.step === "what" && <div className="pt-two">
              <div className="pt-field"><label htmlFor="a-cat">Type of item</label>
                <select id="a-cat" ref={inputRef} value={chat.category} onChange={(e) => setChat({ ...chat, category: e.target.value as Category })}>
                  <option value="">Choose one</option>{Object.entries(CATEGORY_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select></div>
              <div className="pt-field"><label htmlFor="a-title">In a few words (optional)</label>
                <input id="a-title" value={chat.title} placeholder="e.g. Black leather wallet" onChange={(e) => setChat({ ...chat, title: e.target.value })} /></div>
            </div>}
            {chat.step === "where" && <div className="pt-field"><label htmlFor="a-area">Where</label>
              <select id="a-area" ref={inputRef} value={chat.area} onChange={(e) => setChat({ ...chat, area: e.target.value })}>
                <option value="">Not sure</option>{AREAS.map((a) => <option key={a}>{a}</option>)}
              </select></div>}
            {chat.step === "when" && <div className="pt-field"><label htmlFor="a-when">Date</label>
              <input id="a-when" ref={inputRef} type="date" value={chat.when} onChange={(e) => setChat({ ...chat, when: e.target.value })} /></div>}
            {chat.step === "details" && <div className="pt-field"><label htmlFor="a-details">Details (optional)</label>
              <textarea id="a-details" ref={inputRef} rows={2} value={chat.details} onChange={(e) => setChat({ ...chat, details: e.target.value })} /></div>}
            <div className="pt-actions">
              <button type="submit" className="fy-btn fy-btn-primary pt-sm" disabled={chat.step === "what" && !chat.category}>{chat.step === "details" ? "Search" : "Next"}</button>
              {chat.step !== "what" && <button type="button" className="pt-link-btn" onClick={() => { clearChat(); setChatState(blank); }}>Start over</button>}
            </div>
          </form>}

          {chat.step === "results" && <div className="pt-chat-results">
            {matches.length > 0 && <ul className="pt-list">{matches.map((it) => {
              const desk = deskById(s, it.deskId);
              return <li key={it.id} className="pt-row pt-row--static">
                <ItemPhoto src={it.photoUrl} category={it.category} colors={it.colors} size="sm" label={it.title} />
                <span className="pt-row-text"><span className="pt-row-title">{it.title}</span>
                  <span className="pt-row-meta">Found at {it.foundArea}, {prettyDate(it.foundAt)} · now at <strong>{placeName(desk)}</strong></span></span>
                <button type="button" className="fy-btn fy-btn-primary pt-sm" onClick={() => ask({ kind: "claim", itemId: it.id })}>This might be mine<span className="fy-sr-only">: {it.title}</span></button>
              </li>;
            })}</ul>}
            <div className="pt-actions pt-chat-more">
              <button type="button" className="fy-btn fy-btn-secondary pt-sm" onClick={() => ask({ kind: "save" })}><Mail size={16} aria-hidden="true" />{matches.length ? "None of these: keep looking" : "Keep looking"}</button>
              <button type="button" className="pt-link-btn" onClick={() => { clearChat(); setChatState(blank); }}>Start over</button>
            </div>
            {!signedIn && chat.pending && <InlineSignIn reason={chat.pending.kind === "claim" ? "To tell the admin it might be yours" : "To keep looking"}
              onCancel={() => setChat({ ...chat, pending: undefined })} onSignedIn={() => finish(chat.pending!)} />}
          </div>}
        </section>
      </main>
    </div>
  );
}

/** Sign-in shown inside the chat, so the person never loses what they typed. Email + FoundYou password,
 *  or create an account in the same panel. */
export function InlineSignIn({ reason, onSignedIn, onCancel }: { reason: string; onSignedIn: () => void; onCancel: () => void }) {
  const [mode, setMode] = useState<"signin" | "create">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState("");
  const emailRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => { (mode === "create" ? nameRef : emailRef).current?.focus(); }, [mode]);
  const clear = (k: string) => setErrors((x) => ({ ...x, [k]: "" }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next = {
      name: mode === "create" && !name.trim() ? "Enter your name." : "",
      email: emailProblem(email),
      password: !password ? "Enter a password." : mode === "create" && password.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters.` : "",
    };
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    setBusy(true); setServerError("");
    (mode === "create" ? registerStudent(name.trim(), email.trim(), password) : signInStudent(email.trim(), password))
      .then(onSignedIn, (err: Error) => setServerError(err.message))
      .finally(() => setBusy(false));
  };

  return (
    <section className="pt-inline-signin" aria-labelledby="pt-isi-title">
      <h2 id="pt-isi-title" className="pt-h3"><Sparkles size={16} aria-hidden="true" /> {reason}, {mode === "create" ? "create an account" : "sign in"}</h2>
      <p className="pt-hint">We'll save this chat to your account, so you won't have to type anything again.</p>
      <form className="pt-form" onSubmit={submit} noValidate>
        {mode === "create" && <div className="pt-field"><label htmlFor="isi-name">Full name</label>
          <input ref={nameRef} id="isi-name" autoComplete="name" value={name} aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? "isi-name-err" : undefined}
            onChange={(e) => { setName(e.target.value); clear("name"); }} />
          {errors.name && <p id="isi-name-err" className="pt-error" role="alert">{errors.name}</p>}</div>}
        <div className="pt-field"><label htmlFor="isi-email">Emory email</label>
          <input ref={emailRef} id="isi-email" type="email" autoComplete="username" placeholder="yourname@emory.edu" value={email}
            aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "isi-email-err" : undefined}
            onChange={(e) => { setEmail(e.target.value); clear("email"); }} />
          {errors.email && <p id="isi-email-err" className="pt-error" role="alert">{errors.email}</p>}</div>
        <PasswordField id="isi-password" label={mode === "create" ? "Create a password" : "Password"} value={password}
          autoComplete={mode === "create" ? "new-password" : "current-password"} onChange={(v) => { setPassword(v); clear("password"); }} error={errors.password}
          hint={mode === "create" ? <>At least {MIN_PASSWORD} characters. <strong>Don't use your Emory password.</strong></> : "Your FoundYou password, not your Emory password."} />
        {serverError && <p className="pt-error" role="alert">{serverError}</p>}
        <div className="pt-actions">
          <button type="submit" className="fy-btn fy-btn-primary pt-sm" disabled={busy}>{busy ? "Please wait…" : mode === "create" ? "Create account and save" : "Sign in and save"}</button>
          <button type="button" className="pt-link-btn" onClick={onCancel}>Not now</button>
        </div>
      </form>
      <p className="pt-hint">{mode === "create"
        ? <>Already have an account? <button type="button" className="pt-link-btn" onClick={() => { setMode("signin"); setErrors({}); }}>Sign in</button></>
        : <>New to FoundYou? <button type="button" className="pt-link-btn" onClick={() => { setMode("create"); setErrors({}); }}>Create an account</button></>}</p>
    </section>
  );
}
