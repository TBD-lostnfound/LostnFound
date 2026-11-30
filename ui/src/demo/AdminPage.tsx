// Lost and found desk. Two sections: Desk (what's here and what needs you) and Lost reports.
// Each item has one page with everything about it, including the conversation with the student.
import { useState, type FormEvent } from "react";
import { ArrowLeft, Camera, CheckCircle2, ScanLine } from "lucide-react";
import { ConfirmButton, Conversation, Empty, ItemPhoto, Link, navigate, StatusChip, TopBar } from "./parts";
import {
  AREAS, CATEGORY_LABEL, deskById, ensureThread, itemById, now, PRESET_QUESTIONS, prettyDate,
  toast, uid, update, useStore, ID_CARD_DESK, clearAnswers, closeOutItem, deleteDate, RETENTION, type Category, type Item, type Search, type State,
  adminName, placeName,
} from "./store";

const BASE = "/demo/admin";

export default function AdminPage({ path }: { path: string }) {
  const s = useStore();
  const desk = deskById(s, s.session?.deskId) ?? s.desks[0];
  const sub = path.slice(BASE.length).split("/").filter(Boolean);
  const signOut = () => { update((d) => { d.session = null; }); navigate("/demo/signin"); toast("You're signed out."); };

  let body, current = "desk";
  if (sub[0] === "items" && sub[1]) body = <ItemPage id={sub[1]} deskId={desk.id} />;
  else if (sub[0] === "reports" && sub[1]) { body = <ReportPage id={sub[1]} deskId={desk.id} />; current = "reports"; }
  else if (sub[0] === "reports") { body = <Reports deskId={desk.id} />; current = "reports"; }
  else if (sub[0] === "check-in") body = <CheckIn deskId={desk.id} />;
  else if (sub[0] === "details") { body = <DeskDetails deskId={desk.id} onSignOut={signOut} />; current = ""; }
  else body = <DeskHome deskId={desk.id} />;

  return (
    <div className="pt-app">
      <TopBar home={BASE} tag="Admin" current={current}
        sections={[{ key: "desk", to: BASE, label: "Home" }, { key: "reports", to: `${BASE}/reports`, label: "Lost reports" }]}
        account={{ name: desk.name.replace(" desk", ""), detail: desk.email, links: [{ label: "Admin details", to: `${BASE}/details` }, { label: "Sign out", onClick: signOut }] }} />
      <main id="pt-main" className="pt-main">{body}</main>
    </div>
  );
}

/* ---------- helpers ---------- */

const atDesk = (s: State, deskId: string) => s.items.filter((i) => i.deskId === deskId && i.stage !== "reported");
const ownersOf = (s: State, itemId: string) => s.searches.filter((x) => x.itemId === itemId);
const similarReports = (s: State, item: Item) => s.searches.filter((x) => x.status === "searching" && x.category === item.category && !x.notMatch.includes(item.id));
const STAGE: Record<Item["stage"], string> = { reported: "Not handed in", held: "Waiting for owner", ready: "Ready for pickup", returned: "Returned" };
const StageChip = ({ item }: { item: Item }) => <span className={`pt-chip pt-chip--stage-${item.stage}`}>{STAGE[item.stage]}</span>;

function link(searchId: string, itemId: string, deskId: string) {
  update((d) => {
    const sx = d.searches.find((x) => x.id === searchId)!;
    sx.itemId = itemId; sx.status = "match"; sx.verify = "none"; sx.linkedBy = "desk"; sx.notice = undefined;
    ensureThread(d, sx, deskId);
  });
  toast("Linked. The student can now see it's at your location.");
}
function notAMatch(searchId: string, itemId: string) {
  update((d) => { d.searches.find((x) => x.id === searchId)!.notMatch.push(itemId); });
  toast("Got it. We won't suggest that again.");
}

/* ================= Desk home ================= */

function DeskHome({ deskId }: { deskId: string }) {
  const s = useStore();
  const desk = deskById(s, deskId)!;
  const items = atDesk(s, deskId);
  const [show, setShow] = useState<"waiting" | "ready" | "returned" | "all">("waiting");
  const [q, setQ] = useState("");

  // Everything that needs the desk, in one list.
  const todo: { key: string; text: string; to: string }[] = [];
  for (const t of s.threads.filter((x) => x.deskId === deskId)) {
    const sx = s.searches.find((x) => x.id === t.searchId);
    if (!sx?.itemId) continue;
    const it = itemById(s, sx.itemId)!;
    if (sx.verify === "pending") todo.push({ key: `a-${t.id}`, text: `${it.title}: ${sx.student.name} answered the photo questions`, to: `${BASE}/items/${it.id}` });
    else if (sx.linkedBy === "student" && t.unreadDesk > 0 && !t.messages.some((m) => m.from === "desk")) todo.push({ key: `c-${t.id}`, text: `${it.title}: ${sx.student.name} thinks it might be theirs`, to: `${BASE}/items/${it.id}` });
    else if (t.unreadDesk > 0) todo.push({ key: `m-${t.id}`, text: `${it.title}: new message from ${sx.student.name}`, to: `${BASE}/items/${it.id}` });
  }
  for (const it of items.filter((i) => i.stage === "held" && !ownersOf(s, i.id).length)) {
    const n = similarReports(s, it).length;
    if (n) todo.push({ key: `r-${it.id}`, text: `${it.title}: ${n} lost report${n > 1 ? "s" : ""} may match`, to: `${BASE}/items/${it.id}` });
  }

  const held = items.filter((i) => i.stage === "held" || i.stage === "ready").length;
  const matched = items.filter((i) => ownersOf(s, i.id).length > 0 && i.stage !== "returned").length;
  const returned = items.filter((i) => i.stage === "returned").length;
  const shown = items
    .filter((i) => show === "all" || (show === "waiting" ? i.stage === "held" : i.stage === show))
    .filter((i) => `${i.title} ${i.code} ${i.foundArea}`.toLowerCase().includes(q.trim().toLowerCase()));

  return <>
    <h1 tabIndex={-1}>{adminName(desk)}</h1>
    <p className="pt-lead">{held} items here · {matched} matched with a student · {returned} returned this month</p>
    <div className="pt-actions pt-home-actions">
      <Link to={`${BASE}/check-in`} className="fy-btn fy-btn-primary"><ScanLine size={18} aria-hidden="true" />Check in an item</Link>
    </div>

    {todo.length > 0 && <section aria-labelledby="pt-todo">
      <h2 id="pt-todo" className="pt-h2">Needs you <span className="pt-count">{todo.length}</span></h2>
      <ul className="pt-list">{todo.map((t) => <li key={t.key}><Link to={t.to} className="pt-row pt-row--todo"><span className="pt-row-text"><span className="pt-row-title">{t.text}</span></span><span className="pt-row-go" aria-hidden="true">Open</span></Link></li>)}</ul>
    </section>}

    <section aria-labelledby="pt-items">
      <h2 id="pt-items" className="pt-h2">Items at your location</h2>
      <div className="pt-toolbar">
        <div className="pt-field pt-field--inline"><label htmlFor="pt-show">Show</label>
          <select id="pt-show" value={show} onChange={(e) => setShow(e.target.value as typeof show)}>
            <option value="waiting">Waiting for owner</option><option value="ready">Ready for pickup</option><option value="returned">Returned</option><option value="all">All items</option>
          </select></div>
        <div className="pt-field pt-field--inline pt-grow"><label htmlFor="pt-q">Search</label>
          <input id="pt-q" type="search" value={q} placeholder="Item or code" onChange={(e) => setQ(e.target.value)} /></div>
      </div>
      <p className="fy-sr-only" aria-live="polite">{shown.length} items shown</p>
      {shown.length ? <ul className="pt-list">{shown.map((i) => <li key={i.id}>
        <Link to={`${BASE}/items/${i.id}`} className="pt-row">
          <ItemPhoto src={i.photoUrl} category={i.category} colors={i.colors} size="sm" label={i.title} />
          <span className="pt-row-text"><span className="pt-row-title">{i.title}</span><span className="pt-row-meta">{i.code} · found at {i.foundArea}, {prettyDate(i.foundAt)}</span></span>
          <span className="pt-row-end"><StageChip item={i} /></span>
        </Link>
      </li>)}</ul> : <Empty title="No items here" text="Nothing matches. Try another filter." />}
    </section>
  </>;
}

/* ================= One item ================= */

function ItemPage({ id, deskId }: { id: string; deskId: string }) {
  const s = useStore();
  const item = itemById(s, id);
  if (!item || item.deskId !== deskId) return <><h1 tabIndex={-1}>We couldn't find that item</h1><p><Link to={BASE}>Back to the desk</Link></p></>;
  const owners = ownersOf(s, item.id);
  const active = owners.filter((x) => x.status !== "searching" && x.status !== "collected");
  const readyFor = active.find((x) => x.status === "ready");
  const similar = item.stage === "held" ? similarReports(s, item) : [];
  const setItem = (fn: (it: Item) => void) => update((d) => { fn(d.items.find((i) => i.id === item.id)!); });
  const first = (x: Search) => x.student.name.split(" ")[0];

  const ready = (owner: Search) => {
    update((d) => {
      d.items.find((i) => i.id === item.id)!.stage = "ready";
      const sx = d.searches.find((x) => x.id === owner.id)!; sx.status = "ready";
      const t = ensureThread(d, sx, deskId);
      t.messages.push({ id: uid("m"), from: "system", text: "The admin marked this item ready to collect. Only you can collect it: bring your Emory ID.", at: now() });
      t.unreadStudent += 1;
    });
    toast(`${owner.student.name} has been told it's ready to collect.`);
  };
  const returned = () => {
    const desk = deskById(s, deskId);
    update((d) => {
      for (const x of d.searches.filter((y) => y.itemId === item.id && y.status !== "searching")) {
        if (x.status === "ready") { x.status = "collected"; continue; }
        // Anyone else who thought it was theirs goes back to searching, with a kind note.
        x.notMatch.push(item.id);
        Object.assign(x, { itemId: undefined, linkedBy: undefined, status: "searching", verify: "none", notice: `The ${adminName(desk)} checked and returned "${item.title}" to its owner. Your search is still open.` });
        d.threads = d.threads.filter((t) => t.searchId !== x.id);
      }
      closeOutItem(d, item.id);
    });
    toast("Marked as returned. The finder's email has been deleted.");
  };

  return <>
    <Link to={BASE} className="pt-back"><ArrowLeft size={16} aria-hidden="true" />Home</Link>
    <div className="pt-title-row"><h1 tabIndex={-1}>{item.title}</h1><StageChip item={item} /></div>
    <p className="pt-lead">Code {item.code} · handed in {prettyDate(item.checkedInAt ?? item.foundAt)}</p>

    <section className="pt-panel" aria-labelledby="pt-next">
      <h2 id="pt-next" className="pt-h3">Next step</h2>
      {item.category === "id" && deskId !== ID_CARD_DESK && item.stage !== "returned" &&
        <p className="pt-step pt-step--attention">Emory ID cards go to Emory Police. Use "Move to another location" below when you send it. The student will see the new location and the police contact details.</p>}
      {item.stage === "held" && !active.length && <p className="pt-step">Link this item to a student's lost report{similar.length ? " below" : ". None look similar yet"}.</p>}
      {item.stage === "held" && active.length > 1 && <div className="pt-step pt-step--attention"><div>
        <p><strong>{active.length} people think this is theirs.</strong> Ask each of them to come in with their Emory ID. Compare their details with the item, then decide who it belongs to. The others will be told it went to its owner, and their searches stay open.</p>
        <div className="pt-actions">{active.map((o) => <button key={o.id} type="button" className="fy-btn fy-btn-secondary pt-sm" disabled={o.verify === "pending"} onClick={() => ready(o)}>It's {first(o)}'s: ready for pickup</button>)}</div>
      </div></div>}
      {item.stage === "held" && active.length === 1 && active[0].verify === "pending" && <p className="pt-step">Check {first(active[0])}'s answers to the photo questions below.</p>}
      {item.stage === "held" && active.length === 1 && active[0].verify !== "pending" && <div className="pt-step"><div>
        <p>When you're sure it belongs to <strong>{active[0].student.name}</strong>, let them know they can collect it.</p>
        <button type="button" className="fy-btn fy-btn-primary pt-sm" onClick={() => ready(active[0])}>Mark ready for pickup</button>
      </div></div>}
      {item.stage === "ready" && <div className="pt-step"><div>
        <p>Waiting for {readyFor?.student.name ?? "the owner"} to collect it. Check their Emory ID matches this name. Nobody can collect it for someone else.</p>
        <ConfirmButton label="Mark returned" question={`Did you hand it to ${readyFor?.student.name ?? "the owner"}?`} confirmLabel="Yes, mark returned" onConfirm={returned} className="fy-btn fy-btn-primary pt-sm" />
      </div></div>}
      {item.stage === "returned" && <p className="pt-step pt-step--good"><CheckCircle2 size={18} aria-hidden="true" />
        <span>Returned to its owner. The finder's email has been deleted. The photo and messages will be deleted {item.returnedAt ? `on ${deleteDate(item.returnedAt)}` : `${RETENTION.afterPickupDays} days after pickup`}.</span></p>}
    </section>

    {owners.filter((o) => o.status !== "searching").map((o) => {
      const t = s.threads.find((x) => x.searchId === o.id);
      return <section className="pt-panel" key={o.id} aria-labelledby={`pt-owner-${o.id}`}>
        <div className="pt-title-row"><h2 id={`pt-owner-${o.id}`} className="pt-h3">{o.student.name}</h2><StatusChip status={o.status} /></div>
        <p className="pt-hint">{o.student.email} · lost around {o.lostArea}, {prettyDate(o.lostWhen)}{o.description ? ` · "${o.description}"` : ""}</p>
        {o.verify === "pending" && <div className="pt-step pt-step--attention"><div>
          <p><strong>{o.student.name.split(" ")[0]} answered the photo questions.</strong> Their answers are in the messages below. Do they match the item? The answers are deleted once you decide.</p>
          <div className="pt-actions">
            <button type="button" className="fy-btn fy-btn-primary pt-sm" onClick={() => verify(o, true)}>Yes, show them the photo</button>
            <button type="button" className="fy-btn fy-btn-secondary pt-sm" onClick={() => verify(o, false)}>No, not enough</button>
          </div>
        </div></div>}
        {o.linkedBy === "student" && o.status === "talking" && !t?.messages.some((m) => m.from === "desk") &&
          <p className="pt-step pt-step--attention">{o.student.name.split(" ")[0]} picked this from the assistant's possible matches. Compare their report with the item, then reply or mark it not theirs.</p>}
        {t && <Conversation threadId={t.id} as="desk" otherName={o.student.name} disabled={o.status === "collected"} />}
        {o.status !== "collected" && o.status !== "ready" && <ConfirmButton label="Not theirs" question={`Not ${o.student.name.split(" ")[0]}'s? We'll tell them and keep their search open.`} confirmLabel="Not theirs" onConfirm={() => unlink(o)} />}
      </section>;
    })}

    {similar.length > 0 && <section className="pt-panel" aria-labelledby="pt-similar">
      <h2 id="pt-similar" className="pt-h3">Lost reports that may match</h2>
      <ul className="pt-list">{similar.map((x) => <li key={x.id} className="pt-row pt-row--static">
        <span className="pt-row-text"><span className="pt-row-title">{x.student.name}: {x.title}</span><span className="pt-row-meta">Lost around {x.lostArea}, {prettyDate(x.lostWhen)}. "{x.description}"</span></span>
        <span className="pt-actions">
          <button type="button" className="fy-btn fy-btn-primary pt-sm" onClick={() => link(x.id, item.id, deskId)}>Link</button>
          <button type="button" className="fy-btn fy-btn-secondary pt-sm" onClick={() => notAMatch(x.id, item.id)}>Not a match</button>
        </span>
      </li>)}</ul>
    </section>}

    {item.stage !== "returned" && <MoveItem item={item} deskId={deskId} />}

    <section className="pt-panel" aria-labelledby="pt-about">
      <h2 id="pt-about" className="pt-h3">About the item</h2>
      <div className="pt-match">
        <ItemPhoto src={item.photoUrl} category={item.category} colors={item.colors} size="lg" label={item.title} />
        <dl className="pt-facts">
          <div><dt>Type</dt><dd>{CATEGORY_LABEL[item.category]}{item.colors.length ? `, ${item.colors.join(", ")}` : ""}</dd></div>
          <div><dt>Found</dt><dd>{item.foundArea}{item.foundDetail ? `, ${item.foundDetail}` : ""} · {prettyDate(item.foundAt)}</dd></div>
          <div><dt>Finder</dt><dd>{item.finderEmail ? "Left an email (kept private)" : "No contact given"}</dd></div>
        </dl>
      </div>
      <PrivacySetting item={item} setItem={setItem} />
      {item.finderEmail && <AskFinder item={item} />}
    </section>
  </>;
}

function unlink(search: Search) {
  update((d) => {
    const sx = d.searches.find((x) => x.id === search.id)!;
    if (sx.itemId) sx.notMatch.push(sx.itemId);
    const it = d.items.find((i) => i.id === sx.itemId);
    Object.assign(sx, { itemId: undefined, linkedBy: undefined, status: "searching", verify: "none", notice: `The admin checked and "${it?.title ?? "that item"}" isn't yours. Your search is still open.` });
    d.threads = d.threads.filter((t) => t.searchId !== sx.id);
  });
  toast("Unlinked. Their search stays open.");
}

function MoveItem({ item, deskId }: { item: Item; deskId: string }) {
  const s = useStore();
  const others = s.desks.filter((d) => d.id !== deskId);
  const [to, setTo] = useState(item.category === "id" ? ID_CARD_DESK : "");
  const [error, setError] = useState("");
  const move = (e: FormEvent) => {
    e.preventDefault();
    const dest = deskById(s, to);
    if (!dest) { setError("Choose where the item is going."); return; }
    update((d) => {
      d.items.find((i) => i.id === item.id)!.deskId = dest.id;
      // Everyone talking about this item hears where it went, with that desk's contact details.
      for (const t of d.threads.filter((x) => d.searches.find((y) => y.id === x.searchId)?.itemId === item.id)) {
        t.deskId = dest.id;
        t.messages.push({ id: uid("m"), from: "system", text: `This item moved to ${dest.name}: ${dest.place}.${dest.phone ? ` Phone ${dest.phone}.` : ""}${dest.contact ? ` Email ${dest.contact}.` : ""}`, at: now() });
        t.unreadStudent += 1;
      }
    });
    toast(`Moved to ${dest.name}. Anyone looking for it can see the new location.`);
    navigate(BASE);
  };
  return (
    <section className="pt-panel" aria-labelledby="pt-move">
      <h2 id="pt-move" className="pt-h3">Move to another location</h2>
      <p className="pt-hint">Sending it somewhere else, like Emory Police? Update the location so students know where it is.</p>
      <form className="pt-inline pt-move" onSubmit={move} noValidate>
        <div className="pt-field pt-grow">
          <label htmlFor="pt-move-to" className="fy-sr-only">New location</label>
          <select id="pt-move-to" value={to} aria-invalid={Boolean(error)} aria-describedby={error ? "pt-move-err" : undefined} onChange={(e) => { setTo(e.target.value); setError(""); }}>
            <option value="">Choose a location</option>
            {others.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
        <button type="submit" className="fy-btn fy-btn-secondary">Move item</button>
      </form>
      {error && <p id="pt-move-err" className="pt-error" role="alert">{error}</p>}
    </section>
  );
}

function verify(search: Search, ok: boolean) {
  update((d) => {
    const sx = d.searches.find((x) => x.id === search.id)!;
    sx.verify = ok ? "approved" : "rejected";
    clearAnswers(d, search.id);
    const t = d.threads.find((x) => x.searchId === search.id)!;
    t.messages.push({ id: uid("m"), from: "system", text: ok ? "The admin confirmed the answers. The photo is now visible." : "The admin couldn't confirm the answers yet.", at: now() });
    t.unreadStudent += 1;
  });
  toast(ok ? "Approved. They can see the photo now." : "Sent. They can try again or message you.");
}

function PrivacySetting({ item, setItem }: { item: Item; setItem: (fn: (it: Item) => void) => void }) {
  return (
    <div className="pt-subsection">
      <div className="pt-setting">
        <div><p id="pt-priv-label" className="pt-setting-title">Hide the photo until questions are answered</p>
          <p id="pt-priv-desc" className="pt-hint">Turn on if the photo shows a name, card number or other private details.</p></div>
        <button type="button" role="switch" aria-checked={item.sensitive} aria-labelledby="pt-priv-label" aria-describedby="pt-priv-desc" className="pt-switch"
          onClick={() => setItem((it) => { it.sensitive = !it.sensitive; if (it.sensitive && !it.questions.length) it.questions = [...PRESET_QUESTIONS[it.category]]; })}><span aria-hidden="true" /></button>
      </div>
      {item.sensitive && <fieldset className="pt-questions">
        <legend>Questions for students</legend>
        <p className="pt-hint">Ask open questions. Don't describe the item in them.</p>
        {item.questions.map((q, i) => <div className="pt-question" key={i}>
          <label htmlFor={`pt-qe-${i}`} className="fy-sr-only">Question {i + 1}</label>
          <input id={`pt-qe-${i}`} value={q} onChange={(e) => setItem((it) => { it.questions[i] = e.target.value; })} />
          <button type="button" className="pt-link-btn" onClick={() => setItem((it) => { it.questions.splice(i, 1); })}>Remove<span className="fy-sr-only"> question {i + 1}</span></button>
        </div>)}
        <div className="pt-actions">
          <button type="button" className="pt-link-btn" onClick={() => setItem((it) => { it.questions.push(""); })}>Add a question</button>
          <button type="button" className="pt-link-btn" onClick={() => setItem((it) => { it.questions = [...PRESET_QUESTIONS[it.category]]; })}>Use suggested questions</button>
        </div>
      </fieldset>}
    </div>
  );
}

function AskFinder({ item }: { item: Item }) {
  const [text, setText] = useState("");
  return (
    <form className="pt-subsection pt-form" onSubmit={(e) => {
      e.preventDefault(); if (!text.trim()) return;
      update((d) => { d.items.find((i) => i.id === item.id)!.finderNotes.push({ text: text.trim(), at: now() }); });
      setText(""); toast("Emailed the finder. You won't see their address.");
    }}>
      <div className="pt-field">
        <label htmlFor="pt-finder">Ask the finder a question</label>
        <textarea id="pt-finder" rows={2} value={text} aria-describedby="pt-finder-hint" onChange={(e) => setText(e.target.value)} />
        <p id="pt-finder-hint" className="pt-hint">FoundYou emails it for you. Their address stays private.</p>
      </div>
      {item.finderNotes.length > 0 && <ul className="pt-notes">{item.finderNotes.map((n, i) => <li key={i}>You asked: {n.text}</li>)}</ul>}
      <div><button type="submit" className="fy-btn fy-btn-secondary pt-sm">Send email</button></div>
    </form>
  );
}

/* ================= Lost reports ================= */

function Reports({ deskId }: { deskId: string }) {
  const s = useStore();
  const [q, setQ] = useState("");
  const rows = s.searches.filter((x) => x.status !== "collected")
    .filter((x) => `${x.title} ${x.student.name} ${x.lostArea} ${x.description}`.toLowerCase().includes(q.trim().toLowerCase()));
  return <>
    <h1 tabIndex={-1}>Lost reports</h1>
    <p className="pt-lead">What students across campus are looking for. Open one to compare it with what's at your location.</p>
    <div className="pt-toolbar"><div className="pt-field pt-field--inline pt-grow"><label htmlFor="pt-rq">Search</label>
      <input id="pt-rq" type="search" value={q} placeholder="Item, name or place" onChange={(e) => setQ(e.target.value)} /></div></div>
    <p className="fy-sr-only" aria-live="polite">{rows.length} reports shown</p>
    {rows.length ? <ul className="pt-list">{rows.map((x) => {
      const n = atDesk(s, deskId).filter((i) => i.stage === "held" && i.category === x.category && !x.notMatch.includes(i.id)).length;
      return <li key={x.id}><Link to={`${BASE}/reports/${x.id}`} className="pt-row">
        <span className="pt-row-text"><span className="pt-row-title">{x.title}</span>
          <span className="pt-row-meta">{x.student.name} · lost around {x.lostArea}, {prettyDate(x.lostWhen)}{!x.itemId && n ? ` · ${n} similar at your location` : ""}</span></span>
        <span className="pt-row-end"><StatusChip status={x.status} /></span>
      </Link></li>;
    })}</ul> : <Empty title="No reports" text="Nothing matches your search." />}
  </>;
}

function ReportPage({ id, deskId }: { id: string; deskId: string }) {
  const s = useStore();
  const x = s.searches.find((y) => y.id === id);
  if (!x) return <><h1 tabIndex={-1}>We couldn't find that report</h1><p><Link to={`${BASE}/reports`}>Back to lost reports</Link></p></>;
  const linked = itemById(s, x.itemId);
  const candidates = atDesk(s, deskId).filter((i) => i.stage === "held" && i.category === x.category && !x.notMatch.includes(i.id) && !ownersOf(s, i.id).some((o) => o.status !== "searching"));
  return <>
    <Link to={`${BASE}/reports`} className="pt-back"><ArrowLeft size={16} aria-hidden="true" />Lost reports</Link>
    <div className="pt-title-row"><h1 tabIndex={-1}>{x.title}</h1><StatusChip status={x.status} /></div>
    <section className="pt-panel" aria-labelledby="pt-told">
      <h2 id="pt-told" className="pt-h3">What {x.student.name.split(" ")[0]} told us</h2>
      <dl className="pt-facts">
        <div><dt>Student</dt><dd>{x.student.name}, {x.student.email}</dd></div>
        <div><dt>Item</dt><dd>{CATEGORY_LABEL[x.category]}</dd></div>
        <div><dt>Lost around</dt><dd>{x.lostArea}, {prettyDate(x.lostWhen)}</dd></div>
        <div><dt>Details</dt><dd>{x.description || "None"}</dd></div>
      </dl>
    </section>
    <section className="pt-panel" aria-labelledby="pt-cands">
      <h2 id="pt-cands" className="pt-h3">{linked ? "Linked item" : "Could it be one of these?"}</h2>
      {linked ? <p>Linked to the <Link to={`${BASE}/items/${linked.id}`}>{linked.title}</Link>{linked.deskId !== deskId ? ` at the ${deskById(s, linked.deskId)?.name}` : ""}. Messages are on the item's page.</p>
        : candidates.length ? <ul className="pt-list">{candidates.map((i) => <li key={i.id} className="pt-row pt-row--static">
          <ItemPhoto src={i.photoUrl} category={i.category} colors={i.colors} size="sm" label={i.title} />
          <span className="pt-row-text"><Link to={`${BASE}/items/${i.id}`} className="pt-row-title">{i.title}</Link><span className="pt-row-meta">Found at {i.foundArea}, {prettyDate(i.foundAt)}</span></span>
          <span className="pt-actions">
            <button type="button" className="fy-btn fy-btn-primary pt-sm" onClick={() => link(x.id, i.id, deskId)}>Link</button>
            <button type="button" className="fy-btn fy-btn-secondary pt-sm" onClick={() => notAMatch(x.id, i.id)}>Not a match</button>
          </span>
        </li>)}</ul>
        : <p>Nothing similar at your location right now.</p>}
    </section>
  </>;
}

/* ================= Check in ================= */

function CheckIn({ deskId }: { deskId: string }) {
  const s = useStore();
  const desk = deskById(s, deskId)!;
  const [step, setStep] = useState<"code" | "confirm" | "finish" | "new" | "done">("code");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [pickedId, setPickedId] = useState("");
  const [email, setEmail] = useState("");
  const [sensitive, setSensitive] = useState(false);
  const reported = s.items.filter((i) => i.stage === "reported");
  const item = itemById(s, pickedId);

  const find = (e: FormEvent) => {
    e.preventDefault();
    const c = `F-${code.trim().toUpperCase().replace(/^F-?/, "")}`;
    const hit = reported.find((i) => i.code === c);
    if (!hit) { setError(s.items.some((i) => i.code === c) ? "That item is already checked in." : "No report has that code. Check it, or search the list below."); return; }
    pick(hit);
  };
  const pick = (it: Item) => { setPickedId(it.id); setSensitive(["wallet", "id", "phone", "laptop"].includes(it.category)); setError(""); setStep("confirm"); };
  const finish = (e: FormEvent) => {
    e.preventDefault();
    if (email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim())) { setError("That email doesn't look right. Leave it blank if they'd rather not share it."); return; }
    update((d) => {
      const it = d.items.find((i) => i.id === pickedId)!;
      Object.assign(it, { stage: "held", deskId, checkedInAt: now().slice(0, 10), finderEmail: email.trim() || undefined, sensitive });
      if (sensitive && !it.questions.length) it.questions = [...PRESET_QUESTIONS[it.category]];
      // Students who said "this might be mine" before it was handed in now reach this admin.
      for (const sx of d.searches.filter((x) => x.itemId === it.id && x.status === "match" && x.linkedBy === "student")) {
        sx.status = "talking";
        const t = ensureThread(d, sx, deskId, false);
        t.messages.push({ id: uid("m"), from: "system", text: `${sx.student.name} thinks this might be theirs.`, at: now() });
        t.unreadDesk += 1; t.unreadStudent += 1;
      }
    });
    setStep("done");
  };
  const restart = () => { setStep("code"); setCode(""); setPickedId(""); setEmail(""); setError(""); };

  return <>
    <Link to={BASE} className="pt-back"><ArrowLeft size={16} aria-hidden="true" />Home</Link>
    <h1 tabIndex={-1}>Check in an item</h1>

    <div className="pt-panel pt-narrow">
      {step === "code" && <>
        <form className="pt-form" onSubmit={find} noValidate>
          <div className="pt-field">
            <label htmlFor="pt-dropoff">Drop-off code</label>
            <p id="pt-dropoff-hint" className="pt-hint">Ask the person handing it in for the code FoundYou gave them. Prototype: try F-6142.</p>
            <div className="pt-inline">
              <input id="pt-dropoff" className="pt-code-input" value={code} placeholder="F-0000" aria-invalid={Boolean(error)} aria-describedby={`pt-dropoff-hint${error ? " pt-dropoff-err" : ""}`}
                onChange={(e) => { setCode(e.target.value.toUpperCase()); setError(""); }} />
              <button type="submit" className="fy-btn fy-btn-primary">Find</button>
            </div>
            {error && <p id="pt-dropoff-err" className="pt-error" role="alert">{error}</p>}
          </div>
        </form>
        <details className="pt-details">
          <summary>No code? Pick from reported items</summary>
          {reported.length ? <ul className="pt-list">{reported.map((i) => <li key={i.id} className="pt-row pt-row--static">
            <ItemPhoto src={i.photoUrl} category={i.category} colors={i.colors} size="sm" label={i.title} />
            <span className="pt-row-text"><span className="pt-row-title">{i.title}</span><span className="pt-row-meta">Found at {i.foundArea}, {prettyDate(i.foundAt)}</span></span>
            <button type="button" className="fy-btn fy-btn-secondary pt-sm" onClick={() => pick(i)}>Choose<span className="fy-sr-only"> {i.title}</span></button>
          </li>)}</ul> : <p>No items are waiting to be handed in.</p>}
        </details>
        <p className="pt-hint">Not reported on FoundYou? <button type="button" className="pt-link-btn" onClick={() => setStep("new")}>Log it as a new item</button></p>
      </>}

      {step === "confirm" && item && <>
        <h2 className="pt-h3" tabIndex={-1}>Is this the item?</h2>
        <div className="pt-match">
          <ItemPhoto src={item.photoUrl} category={item.category} colors={item.colors} size="lg" label={item.title} />
          <dl className="pt-facts">
            <div><dt>Item</dt><dd>{item.title}</dd></div>
            <div><dt>Found</dt><dd>{item.foundArea}{item.foundDetail ? `, ${item.foundDetail}` : ""} · {prettyDate(item.foundAt)}</dd></div>
          </dl>
        </div>
        <div className="pt-actions">
          <button type="button" className="fy-btn fy-btn-primary" onClick={() => { setError(""); setStep("finish"); }}>Yes</button>
          <button type="button" className="fy-btn fy-btn-secondary" onClick={() => { restart(); setError("That wasn't it. Check the code, or log it as a new item."); }}>No</button>
        </div>
      </>}

      {step === "finish" && item && <form className="pt-form" onSubmit={finish} noValidate>
        <div className="pt-field">
          <label htmlFor="pt-finder-email">Finder's email (optional)</label>
          <input id="pt-finder-email" type="email" value={email} placeholder="name@emory.edu" aria-invalid={Boolean(error)} aria-describedby="pt-finder-email-msg" onChange={(e) => { setEmail(e.target.value); setError(""); }} />
          {error ? <p id="pt-finder-email-msg" className="pt-error" role="alert">{error}</p>
            : <p id="pt-finder-email-msg" className="pt-hint">Ask: "Can we email you if we have a question about it?" Students never see it.</p>}
        </div>
        <div className="pt-check">
          <input id="pt-sens" type="checkbox" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} />
          <label htmlFor="pt-sens">The photo shows private details, like a name or card number. Students answer questions before they can see it.</label>
        </div>
        <div><button type="submit" className="fy-btn fy-btn-primary">Check in</button></div>
      </form>}

      {step === "new" && <NewItem deskId={deskId} onCancel={restart} />}

      {step === "done" && item && <div className="pt-done" role="status">
        <CheckCircle2 size={40} aria-hidden="true" />
        <h2 className="pt-h3">Checked in at {placeName(desk)}</h2>
        <p>Students looking for something like it will now see it's here. Thank the finder, their part is done!</p>
        <div className="pt-actions">
          <Link to={`${BASE}/items/${item.id}`} className="fy-btn fy-btn-primary">Open item</Link>
          <button type="button" className="fy-btn fy-btn-secondary" onClick={restart}>Check in another</button>
        </div>
      </div>}
    </div>
  </>;
}

function NewItem({ deskId, onCancel }: { deskId: string; onCancel: () => void }) {
  const [category, setCategory] = useState<Category>("phone");
  const [title, setTitle] = useState("");
  const [area, setArea] = useState(AREAS[0]);
  const [date, setDate] = useState(now().slice(0, 10));
  const [email, setEmail] = useState("");
  const [sensitive, setSensitive] = useState(false);
  const [photo, setPhoto] = useState("");
  const [error, setError] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) { setError("Give it a short name, like \"Red phone case\"."); return; }
    const id = uid("it");
    update((d) => {
      d.items.unshift({ id, code: `F-${Math.floor(1000 + Math.random() * 9000)}`, title: title.trim(), category, colors: [], foundArea: area, foundDetail: "", foundAt: date,
        stage: "held", deskId, checkedInAt: now().slice(0, 10), finderEmail: email.trim() || undefined, sensitive, questions: sensitive ? [...PRESET_QUESTIONS[category]] : [], reportedByMe: false, finderNotes: [] });
    });
    toast("Item logged at your location.");
    navigate(`${BASE}/items/${id}`);
  };
  return (
    <form className="pt-form" onSubmit={submit} noValidate>
      <h2 className="pt-h3">Log a new item</h2>
      <div className="pt-field">
        <label htmlFor="pt-photo" className="pt-upload"><Camera size={20} aria-hidden="true" />{photo ? `Photo added: ${photo}` : "Add a photo"}</label>
        <input id="pt-photo" className="fy-sr-only" type="file" accept="image/*" onChange={(e) => setPhoto(e.target.files?.[0]?.name ?? "")} />
        <p className="pt-hint">In the real app, the photo reader fills in the details below.</p>
      </div>
      <div className="pt-two">
        <div className="pt-field"><label htmlFor="n-cat">What is it?</label><select id="n-cat" value={category} onChange={(e) => setCategory(e.target.value as Category)}>{Object.entries(CATEGORY_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div className="pt-field"><label htmlFor="n-title">Short name</label><input id="n-title" value={title} aria-invalid={Boolean(error)} aria-describedby={error ? "n-err" : undefined} onChange={(e) => { setTitle(e.target.value); setError(""); }} /></div>
      </div>
      <div className="pt-two">
        <div className="pt-field"><label htmlFor="n-area">Where was it found?</label><select id="n-area" value={area} onChange={(e) => setArea(e.target.value)}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select></div>
        <div className="pt-field"><label htmlFor="n-date">When?</label><input id="n-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
      </div>
      <div className="pt-field"><label htmlFor="n-email">Finder's email (optional)</label><input id="n-email" type="email" value={email} placeholder="name@emory.edu" onChange={(e) => setEmail(e.target.value)} /></div>
      <div className="pt-check"><input id="n-sens" type="checkbox" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} />
        <label htmlFor="n-sens">The photo shows private details, like a name or card number.</label></div>
      {error && <p id="n-err" className="pt-error" role="alert">{error}</p>}
      <div className="pt-actions"><button type="submit" className="fy-btn fy-btn-primary">Log item</button><button type="button" className="fy-btn fy-btn-secondary" onClick={onCancel}>Back</button></div>
    </form>
  );
}

/* ================= Desk details (from the account button) ================= */

function DeskDetails({ deskId, onSignOut }: { deskId: string; onSignOut: () => void }) {
  const s = useStore();
  const desk = deskById(s, deskId)!;
  const [place, setPlace] = useState(desk.place);
  const [hours, setHours] = useState(desk.hours);
  const [phone, setPhone] = useState(desk.phone ?? "");
  const [contact, setContact] = useState(desk.contact ?? "");
  return <>
    <Link to={BASE} className="pt-back"><ArrowLeft size={16} aria-hidden="true" />Home</Link>
    <h1 tabIndex={-1}>Admin details</h1>
    <dl className="pt-facts pt-panel">
      <div><dt>Location</dt><dd>{desk.name}</dd></div>
      <div><dt>Sign-in email</dt><dd>{desk.email}. Codes go to this inbox, so keep access to it private.{desk.signInNote && <><br /><em>{desk.signInNote}</em></>}</dd></div>
    </dl>
    <form className="pt-form pt-panel pt-narrow" onSubmit={(e) => {
      e.preventDefault();
      update((d) => { const x = d.desks.find((y) => y.id === deskId)!; x.place = place.trim() || x.place; x.hours = hours.trim() || x.hours; x.phone = phone.trim() || undefined; x.contact = contact.trim() || undefined; });
      toast("Saved. Students will see the new location and hours.");
    }}>
      <h2 className="pt-h3">What students see</h2>
      <div className="pt-field"><label htmlFor="d-place">Where to collect items</label><input id="d-place" value={place} onChange={(e) => setPlace(e.target.value)} /></div>
      <div className="pt-field"><label htmlFor="d-hours">Opening hours</label><input id="d-hours" value={hours} onChange={(e) => setHours(e.target.value)} /></div>
      <div className="pt-two">
        <div className="pt-field"><label htmlFor="d-phone">Phone for students</label><input id="d-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
        <div className="pt-field"><label htmlFor="d-contact">Email for students (optional)</label><input id="d-contact" type="email" value={contact} onChange={(e) => setContact(e.target.value)} /></div>
      </div>
      <div><button type="submit" className="fy-btn fy-btn-primary pt-sm">Save</button></div>
    </form>
    <div className="pt-footer-actions"><button type="button" className="fy-btn fy-btn-secondary" onClick={onSignOut}>Sign out</button></div>
  </>;
}
