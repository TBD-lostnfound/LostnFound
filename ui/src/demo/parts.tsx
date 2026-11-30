// Small building blocks shared by the prototype screens.
import { useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import {
  Backpack, CupSoda, Headphones, IdCard, KeyRound, Laptop, Lock, Package, Search, Send,
  Smartphone, Umbrella, Wallet,
} from "lucide-react";
import { initials, now, prettyTime, uid, update, useStore, type Category, type SearchStatus } from "./store";

/* ---------- Navigation inside /demo without full page reloads ---------- */
const navListeners = new Set<() => void>();
export function navigate(path: string) {
  if (path !== location.pathname + location.search) history.pushState(null, "", path);
  navListeners.forEach((l) => l());
  requestAnimationFrame(() => {
    window.scrollTo(0, 0);
    // Move focus to the new page's heading so screen reader and keyboard users start at the top.
    document.querySelector<HTMLElement>("#pt-main h1")?.focus({ preventScroll: true });
  });
}
export function usePath() {
  const [full, setFull] = useState(location.pathname.replace(/\/+$/, "") + location.search);
  useEffect(() => {
    const sync = () => setFull(location.pathname.replace(/\/+$/, "") + location.search);
    navListeners.add(sync);
    window.addEventListener("popstate", sync);
    return () => { navListeners.delete(sync); window.removeEventListener("popstate", sync); };
  }, []);
  return full.split("?")[0];
}

export function Link({ to, className, children, onClick, ...rest }: { to: string; className?: string; children: ReactNode; onClick?: () => void; "aria-current"?: "page" | undefined; "aria-label"?: string }) {
  const go = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    onClick?.();
    navigate(to);
  };
  return <a href={to} className={className} onClick={go} {...rest}>{children}</a>;
}

/* ---------- Page header: logo, optional sections, account menu ---------- */
export function TopBar({ home, tag, sections = [], current, account }: {
  home: string; tag?: string;
  sections?: { to: string; label: string; key: string }[]; current?: string;
  account: { name: string; detail: string; links: { label: string; to?: string; onClick?: () => void }[] };
}) {
  return (
    <header className="pt-topbar">
      <div className="pt-topbar-inner">
        <Link to={home} className="fy-logo pt-logo" aria-label={`FoundYou${tag ? ` ${tag}` : ""} home`}>
          <span className="fy-logo-icon" aria-hidden="true"><Search size={18} strokeWidth={2.4} /></span>
          FoundYou{tag && <span className="pt-logo-tag">{tag}</span>}
        </Link>
        {sections.length > 0 && (
          <nav className="pt-tabs" aria-label="Main">
            {sections.map((s) => <Link key={s.key} to={s.to} className="pt-tab" aria-current={current === s.key ? "page" : undefined}>{s.label}</Link>)}
          </nav>
        )}
        <AccountMenu {...account} />
      </div>
    </header>
  );
}

// A disclosure button (not an ARIA menu), so it works with Tab and Enter like any list of links.
function AccountMenu({ name, detail, links }: { name: string; detail: string; links: { label: string; to?: string; onClick?: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", outside); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div className="pt-account" ref={ref}>
      <button ref={btn} type="button" className="pt-avatar" aria-expanded={open} aria-controls="pt-account-panel" onClick={() => setOpen((o) => !o)}>
        <span aria-hidden="true">{initials(name)}</span><span className="fy-sr-only">Account: {name}</span>
      </button>
      {open && (
        <div className="pt-account-panel" id="pt-account-panel">
          <p className="pt-account-head"><strong>{name}</strong><span>{detail}</span></p>
          <ul>
            {links.map((l) => <li key={l.label}>
              {l.to
                ? <Link to={l.to} className="pt-account-link" onClick={() => setOpen(false)}>{l.label}</Link>
                : <button type="button" className="pt-account-link" onClick={() => { setOpen(false); l.onClick?.(); }}>{l.label}</button>}
            </li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ---------- Item "photo": an illustrated tile per category ---------- */
const ICONS: Record<Category, typeof Wallet> = {
  wallet: Wallet, phone: Smartphone, keys: KeyRound, earbuds: Headphones, bag: Backpack,
  id: IdCard, laptop: Laptop, bottle: CupSoda, umbrella: Umbrella, other: Package,
};
const TINTS: Record<string, string> = {
  black: "#2b2f3d", white: "#eef0f4", navy: "#25335f", silver: "#c6ccd6", blue: "#3d6fd6", green: "#3f9e6b",
  gray: "#8a93a3", red: "#d6483d", brown: "#8a5a35", pink: "#e88fb4",
};
export function ItemPhoto({ category, colors, locked = false, size = "sm", label, src }: { category: Category; colors: string[]; locked?: boolean; size?: "sm" | "lg"; label: string; src?: string }) {
  const Icon = ICONS[category];
  const [broken, setBroken] = useState(false); // e.g. the finder kept the preview private: fall back to the drawing
  const light = ["white", "silver"].includes(colors[0]);
  return (
    <div className={`pt-photo pt-photo--${size}${locked ? " is-locked" : ""}`} style={{ ["--tint" as string]: TINTS[colors[0]] ?? "#c9b48f" }}
      role="img" aria-label={locked ? `Photo of ${label} is hidden` : `Photo of ${label}`}>
      {src && !broken
        ? <img className="pt-photo-img" src={src} alt="" aria-hidden="true" onError={() => setBroken(true)} />
        : <div className="pt-photo-art" aria-hidden="true"><Icon strokeWidth={1.4} color={light ? "#5a6478" : "#ffffff"} /></div>}
      {locked && <div className="pt-photo-lock" aria-hidden="true"><Lock size={size === "sm" ? 14 : 20} />{size === "lg" && <span>Photo hidden</span>}</div>}
    </div>
  );
}

/* ---------- Status ---------- */
export const STATUS_STEPS: { key: SearchStatus; label: string }[] = [
  { key: "searching", label: "Searching" },
  { key: "match", label: "Possible match" },
  { key: "talking", label: "Talking with admin" },
  { key: "ready", label: "Ready to collect" },
  { key: "collected", label: "Collected" },
];
export const statusLabel = (s: SearchStatus) => STATUS_STEPS.find((x) => x.key === s)?.label ?? s;
export function StatusChip({ status }: { status: SearchStatus }) {
  return <span className={`pt-chip pt-chip--${status}`}>{statusLabel(status)}</span>;
}
export function Progress({ status }: { status: SearchStatus }) {
  const at = STATUS_STEPS.findIndex((s) => s.key === status);
  return (
    <ol className="pt-progress">
      {STATUS_STEPS.map((s, i) => (
        <li key={s.key} className={i < at ? "done" : i === at ? "now" : ""} aria-current={i === at ? "step" : undefined}>
          <span>{s.label}</span>{i < at && <span className="fy-sr-only"> (done)</span>}
        </li>
      ))}
    </ol>
  );
}

/* ---------- Conversation between a student and a desk, shown inline ---------- */
export function Conversation({ threadId, as, otherName, disabled = false }: { threadId: string; as: "student" | "desk"; otherName: string; disabled?: boolean }) {
  const s = useStore();
  const t = s.threads.find((x) => x.id === threadId);
  const [text, setText] = useState("");
  const listRef = useRef<HTMLOListElement>(null);
  const unreadKey = as === "student" ? "unreadStudent" : "unreadDesk";
  useEffect(() => { if (t && t[unreadKey] > 0) update((d) => { const x = d.threads.find((y) => y.id === threadId); if (x) x[unreadKey] = 0; }); }, [threadId, t?.messages.length]);
  useEffect(() => { const el = listRef.current; if (el) el.scrollTop = el.scrollHeight; }, [t?.messages.length]);
  if (!t) return null;
  const mine = (from: string) => (from === "student") === (as === "student");

  const send = (e: FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setText("");
    update((d) => {
      const x = d.threads.find((y) => y.id === threadId)!;
      x.messages.push({ id: uid("m"), from: as, text: body, at: now() });
      if (as === "student") { x.unreadDesk += 1; const sx = d.searches.find((y) => y.id === x.searchId)!; if (sx.status === "match") sx.status = "talking"; }
      else x.unreadStudent += 1;
    });
    // Demo only: the desk answers a student's first new message so the thread feels alive.
    if (as === "student" && !s.autoReplied.includes(threadId)) {
      window.setTimeout(() => update((d) => {
        const x = d.threads.find((y) => y.id === threadId); if (!x) return;
        x.messages.push({ id: uid("m"), from: "desk", text: "Thanks for your message! We'll take a look and reply soon.", at: now() });
        d.autoReplied.push(threadId);
      }), 1600);
    }
  };

  return (
    <div className="pt-convo">
      <ol className="pt-messages" ref={listRef} aria-live="polite" aria-label={`Messages with ${otherName}`} tabIndex={0}>
        {t.messages.map((m) => m.from === "system"
          ? <li key={m.id} className="pt-msg-system">{m.text} <time>{prettyTime(m.at)}</time></li>
          : <li key={m.id} className={`pt-msg${mine(m.from) ? " mine" : ""}${m.kind === "answers" ? " pt-msg-answers" : ""}`}>
              <span className="fy-sr-only">{mine(m.from) ? "You" : otherName}: </span>
              {m.kind === "answers"
                ? <><strong><Lock size={13} aria-hidden="true" /> Answers to the photo questions</strong>
                    <dl>{(m.answers ?? []).map((x) => <div key={x.q}><dt>{x.q}</dt><dd>{x.a}</dd></div>)}</dl></>
                : <p>{m.text}</p>}
              <time>{prettyTime(m.at)}</time>
            </li>)}
      </ol>
      {disabled ? <p className="pt-convo-closed">This conversation is closed. It will be deleted 30 days after pickup.</p> : (
        <form className="pt-composer" onSubmit={send}>
          <label htmlFor={`pt-compose-${threadId}`} className="fy-sr-only">Message {otherName}</label>
          <textarea id={`pt-compose-${threadId}`} rows={1} value={text} placeholder={`Message ${otherName}`} aria-describedby={`pt-compose-note-${threadId}`}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
          <button type="submit" className="fy-btn fy-btn-primary pt-sm"><Send size={16} aria-hidden="true" />Send</button>
          <p id={`pt-compose-note-${threadId}`} className="pt-hint pt-composer-note">Don't share passwords or full card or ID numbers.</p>
        </form>
      )}
    </div>
  );
}

export function Empty({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return <div className="pt-empty"><p className="pt-empty-title">{title}</p><p>{text}</p>{children}</div>;
}

/* ---------- Two-step inline confirm: avoids pop-up dialogs ---------- */
export function ConfirmButton({ label, question, confirmLabel, onConfirm, danger = false, className = "pt-link-btn" }: { label: string; question: string; confirmLabel: string; onConfirm: () => void; danger?: boolean; className?: string }) {
  const [asking, setAsking] = useState(false);
  const yes = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (asking) yes.current?.focus(); }, [asking]);
  if (!asking) return <button type="button" className={`${className}${danger ? " pt-danger" : ""}`} onClick={() => setAsking(true)}>{label}</button>;
  return (
    <div className="pt-confirm" role="group" aria-label={question}>
      <p>{question}</p>
      <div className="pt-actions">
        <button ref={yes} type="button" className={`fy-btn pt-sm ${danger ? "pt-btn-danger" : "fy-btn-primary"}`} onClick={() => { setAsking(false); onConfirm(); }}>{confirmLabel}</button>
        <button type="button" className="fy-btn fy-btn-secondary pt-sm" onClick={() => setAsking(false)}>Cancel</button>
      </div>
    </div>
  );
}
