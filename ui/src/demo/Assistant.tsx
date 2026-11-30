// Public "Lost something?" assistant (/demo/lost). Anyone can use it without an account.
// The chat stays in this browser only. Sign-in is asked for at the moment the person wants
// something from an admin ("This might be mine" or "Keep looking and email me"), right inside
// the chat, and then everything they told the assistant is saved to their account.
// In the real app this is the FoundYou agent; here a short scripted chat stands in for it.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Mail, Search, Sparkles } from "lucide-react";
import { ItemPhoto, Link, navigate } from "./parts";
import {
  adminName, AREAS, CATEGORY_LABEL, claimItem, deskById, isEmoryEmail, nameFromEmail, possibleMatches, prettyDate, startSearch,
  toast, update, useStore, placeName, type Category, type SearchFields,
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
    let id = "";
    update((d) => {
      id = startSearch(d, fields());
      if (action.kind === "claim") claimItem(d, id, action.itemId);
    });
    clearChat();
    const item = action.kind === "claim" ? s.items.find((i) => i.id === action.itemId) : undefined;
    toast(item ? `Saved to your account and sent to the ${adminName(deskById(s, item.deskId))}.` : "Saved to your account. We'll email you if an admin finds something like it.");
    navigate(`/demo/account/items/${id}`);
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
        <Link to={signedIn ? "/demo/account" : "/demo/lost"} className="fy-logo pt-logo" aria-label="FoundYou home">
          <span className="fy-logo-icon" aria-hidden="true"><Search size={18} strokeWidth={2.4} /></span>FoundYou
        </Link>
        {signedIn ? <Link to="/demo/account" className="pt-tab">My items</Link> : <Link to="/demo/signin" className="pt-tab">Sign in</Link>}
      </div></header>
      <main id="pt-main" className="pt-main">
        {signedIn && <Link to="/demo/account" className="pt-back"><ArrowLeft size={16} aria-hidden="true" />My items</Link>}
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
                <ItemPhoto src={it.photoUrl} category={it.category} colors={it.colors} locked={it.sensitive} size="sm" label={it.title} />
                <span className="pt-row-text"><span className="pt-row-title">{it.title}</span>
                  <span className="pt-row-meta">Found at {it.foundArea}, {prettyDate(it.foundAt)} · now at <strong>{placeName(desk)}</strong></span></span>
                <button type="button" className="fy-btn fy-btn-primary pt-sm" onClick={() => ask({ kind: "claim", itemId: it.id })}>This might be mine<span className="fy-sr-only">: {it.title}</span></button>
              </li>;
            })}</ul>}
            <div className="pt-actions pt-chat-more">
              <button type="button" className="fy-btn fy-btn-secondary pt-sm" onClick={() => ask({ kind: "save" })}><Mail size={16} aria-hidden="true" />{matches.length ? "None of these: keep looking and email me" : "Keep looking and email me"}</button>
              <button type="button" className="pt-link-btn" onClick={() => { clearChat(); setChatState(blank); }}>Start over</button>
            </div>
            {!signedIn && chat.pending && <InlineSignIn reason={chat.pending.kind === "claim" ? "To tell the admin it might be yours" : "To keep looking and email you"}
              onCancel={() => setChat({ ...chat, pending: undefined })} onSignedIn={() => finish(chat.pending!)} />}
          </div>}
        </section>
      </main>
    </div>
  );
}

/** Email-code sign-in shown inside the chat, so the person never loses what they typed. */
export function InlineSignIn({ reason, onSignedIn, onCancel }: { reason: string; onSignedIn: () => void; onCancel: () => void }) {
  const s = useStore();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  useEffect(() => { (step === "email" ? emailRef : codeRef).current?.focus(); }, [step]);
  const address = email.trim().toLowerCase();

  const sendCode = (e: FormEvent) => {
    e.preventDefault();
    if (!isEmoryEmail(address)) { setError("FoundYou only works with Emory email addresses. Use the one ending in @emory.edu."); return; }
    if (s.desks.some((d) => d.email === address)) { setError("That's an admin account. Use your own Emory email here."); return; }
    setError(""); setStep("code");
  };
  const checkCode = (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) { setError("Enter the 6-digit code from the email."); return; }
    update((d) => {
      d.session = { role: "student", email: address };
      if (d.student.email !== address) d.student = { ...d.student, email: address, name: nameFromEmail(address) };
    });
    onSignedIn();
  };

  if (s.live) return (
    <section className="pt-inline-signin" aria-labelledby="pt-isi-title">
      <h2 id="pt-isi-title" className="pt-h3"><Sparkles size={16} aria-hidden="true" /> {reason}, sign in</h2>
      <p className="pt-hint">In the real app you'd get a code at your Emory email. This demo doesn't send emails, so use the demo student account. We'll save this chat to it.</p>
      <div className="pt-actions">
        <button type="button" className="fy-btn fy-btn-primary pt-sm" onClick={() => { update((d) => { d.session = { role: "student", email: d.student.email }; }); onSignedIn(); }}>Continue as the demo student</button>
        <button type="button" className="pt-link-btn" onClick={onCancel}>Not now</button>
      </div>
    </section>
  );

  return (
    <section className="pt-inline-signin" aria-labelledby="pt-isi-title">
      <h2 id="pt-isi-title" className="pt-h3"><Sparkles size={16} aria-hidden="true" /> {reason}, sign in</h2>
      <p className="pt-hint">We'll save this chat to your account, so you won't have to type anything again. No password: we email you a code. First time? This creates your account.</p>
      {step === "email" ? <form className="pt-form" onSubmit={sendCode} noValidate>
        <div className="pt-field"><label htmlFor="isi-email">Emory email</label>
          <input ref={emailRef} id="isi-email" type="email" autoComplete="email" placeholder="yourname@emory.edu" value={email} aria-invalid={Boolean(error)} aria-describedby={error ? "isi-err" : undefined}
            onChange={(e) => { setEmail(e.target.value); setError(""); }} /></div>
        {error && <p id="isi-err" className="pt-error" role="alert">{error}</p>}
        <div className="pt-actions"><button type="submit" className="fy-btn fy-btn-primary pt-sm">Email me a code</button><button type="button" className="pt-link-btn" onClick={onCancel}>Not now</button></div>
      </form> : <form className="pt-form" onSubmit={checkCode} noValidate>
        <div className="pt-field"><label htmlFor="isi-code">Code sent to {address}</label>
          <input ref={codeRef} id="isi-code" className="pt-code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} aria-invalid={Boolean(error)} aria-describedby="isi-code-msg"
            onChange={(e) => { setCode(e.target.value.replace(/\D/g, "")); setError(""); }} />
          {error ? <p id="isi-code-msg" className="pt-error" role="alert">{error}</p> : <p id="isi-code-msg" className="pt-hint">Prototype: any 6 digits work.</p>}</div>
        <div className="pt-actions"><button type="submit" className="fy-btn fy-btn-primary pt-sm">Sign in and save</button><button type="button" className="pt-link-btn" onClick={() => { setStep("email"); setError(""); }}>Use a different email</button></div>
      </form>}
    </section>
  );
}
