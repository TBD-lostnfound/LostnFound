// Lost and found desk. Two sections: Desk (what's here and what needs you) and Lost reports.
// Each item has one page with everything about it, including the conversation with the student.
import { useState, type FormEvent } from "react";
import { ArrowLeft, Camera, CheckCircle2, ScanLine } from "lucide-react";
import { ConfirmButton, Conversation, Empty, ItemPhoto, Link, navigate, StatusChip, TopBar } from "./parts";
import {
  act, AREAS, CATEGORY_LABEL, deskById, itemById, isEmoryEmail, now, prettyDate, signOut as signOutAccount,
  toast, useStore, ID_CARD_DESK, deleteDate, RETENTION, type Category, type Item, type Search, type State,
  adminName, placeName,
} from "./store";

const BASE = "/admin";

export default function AdminPage({ path }: { path: string }) {
  const s = useStore();
  const desk = deskById(s, s.session?.deskId) ?? s.desks[0];
  const sub = path.slice(BASE.length).split("/").filter(Boolean);
  const signOut = () => { void signOutAccount().then(() => { navigate("/signin/staff"); toast("You're signed out."); }); };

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
        account={{ name: desk.name.replace(" desk", ""), detail: `Username: ${desk.username}`, links: [{ label: "Admin details", to: `${BASE}/details` }, { label: "Sign out", onClick: signOut }] }} />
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

function link(searchId: string, itemId: string) {
  act({ type: "link", searchId, itemId });
  toast("Linked. The student can now see it's at your location.");
}
function notAMatch(searchId: string, itemId: string) {
  act({ type: "notAMatch", searchId, itemId });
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
    if (!sx?.itemId || sx.status === "collected") continue; // finished: nothing left to do
    const it = itemById(s, sx.itemId)!;
    if (sx.linkedBy === "student" && t.unreadDesk > 0 && !t.messages.some((m) => m.from === "desk")) todo.push({ key: `c-${t.id}`, text: `${it.title}: ${sx.student.name} thinks it might be theirs`, to: `${BASE}/items/${it.id}` });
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
      <h2 id="pt-todo" className="pt-h2">Needs your attention <span className="pt-count">{todo.length}</span></h2>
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
  const first = (x: Search) => x.student.name.split(" ")[0];

  const ready = (owner: Search) => {
    act({ type: "ready", itemId: item.id, searchId: owner.id });
    toast(`${owner.student.name} has been told it's ready to collect.`);
  };
  const returned = (r: { to: string; by: string; inPerson: boolean }) => {
    act({ type: "returned", itemId: item.id, record: r });
    toast(`Marked as returned to ${r.to}.`);
  };

  return <>
    <Link to={BASE} className="pt-back"><ArrowLeft size={16} aria-hidden="true" />Home</Link>
    <div className="pt-title-row"><h1 tabIndex={-1}>{item.title}</h1><StageChip item={item} /></div>
    <p className="pt-lead">Code {item.code} · handed in {prettyDate(item.checkedInAt ?? item.foundAt)}</p>

    <section className="pt-panel" aria-labelledby="pt-about">
      <h2 id="pt-about" className="pt-h3">About the item</h2>
      <div className="pt-match">
        <ItemPhoto src={item.photoUrl} category={item.category} colors={item.colors} size="lg" label={item.title} />
        <dl className="pt-facts">
          <div><dt>Type</dt><dd>{CATEGORY_LABEL[item.category]}{item.colors.length ? `, ${item.colors.join(", ")}` : ""}</dd></div>
          <div><dt>Found</dt><dd>{item.foundArea}{item.foundDetail ? `, ${item.foundDetail}` : ""} · {prettyDate(item.foundAt)}</dd></div>
          <div><dt>Finder</dt><dd>{item.finderName || item.finderEmail ? <>{[item.finderName, item.finderEmail].filter(Boolean).join(", ")}
            {item.finderEmail && !isEmoryEmail(item.finderEmail) && " (not from Emory)"} <span className="pt-hint">(staff only)</span></> : "Not given"}</dd></div>
        </dl>
      </div>
    </section>

    <section className="pt-panel" aria-labelledby="pt-next">
      <h2 id="pt-next" className="pt-h3">Next step</h2>
      {item.category === "id" && deskId !== ID_CARD_DESK && item.stage !== "returned" &&
        <p className="pt-step pt-step--attention">Emory ID cards go to Emory Police. Use "Move to another location" under More when you send it. The student will see the new location and the police contact details.</p>}
      {item.stage === "held" && !active.length && <p className="pt-step">Link this item to a student's lost report{similar.length ? " below" : ". None look similar yet"}.</p>}
      {item.stage === "held" && active.length > 1 && <div className="pt-step pt-step--attention"><div>
        <p><strong>{active.length} people think this is theirs.</strong> Ask each of them to come in with their Emory ID. Compare their details with the item, then decide who it belongs to. The others will be told it went to its owner, and their searches stay open.</p>
        <div className="pt-actions">{active.map((o) => <button key={o.id} type="button" className="fy-btn fy-btn-secondary pt-sm" onClick={() => ready(o)}>It's {first(o)}'s: ready for pickup</button>)}</div>
      </div></div>}
      {item.stage === "held" && active.length === 1 && <div className="pt-step"><div>
        <p>Ask {first(active[0])} anything you need to check in the messages below, like what's inside or a name on it. When you're sure it belongs to <strong>{active[0].student.name}</strong>, let them know they can collect it.</p>
        <button type="button" className="fy-btn fy-btn-primary pt-sm" onClick={() => ready(active[0])}>Mark ready for pickup</button>
      </div></div>}
      {item.stage === "ready" && <div className="pt-step"><div>
        <p>Waiting for {readyFor?.student.name ?? "the owner"} to collect it. Check their Emory ID matches this name. Nobody can collect it for someone else.</p>
        <ReturnForm owner={readyFor?.student.name} onReturn={(r) => returned({ ...r, inPerson: false })} />
      </div></div>}
      {item.stage === "held" && <details className="pt-details pt-in-person">
        <summary>Owner came in person?</summary>
        <p className="pt-hint">Someone at the desk says it's theirs and didn't use FoundYou. Ask them to describe it, check their Emory ID, then record who it went to.{active.length ? " Anyone else who thought it was theirs will be told it went to its owner." : ""}</p>
        <ReturnForm onReturn={(r) => returned({ ...r, inPerson: true })} />
      </details>}
      {item.stage === "returned" && <p className="pt-step pt-step--good"><CheckCircle2 size={18} aria-hidden="true" />
        <span>Returned to {item.returnedTo ?? "its owner"}{item.returnedAt ? ` on ${prettyDate(item.returnedAt)}` : ""}{item.returnedInPerson ? " (came in person)" : ""}.
          {item.returnedBy && <> Handed over by {item.returnedBy}.</>} The photo and messages will be deleted {item.returnedAt ? `on ${deleteDate(item.returnedAt)}` : `${RETENTION.afterPickupDays} days after pickup`}.</span></p>}
    </section>

    {owners.filter((o) => o.status !== "searching").map((o) => {
      const t = s.threads.find((x) => x.searchId === o.id);
      return <section className="pt-panel" key={o.id} aria-labelledby={`pt-owner-${o.id}`}>
        <div className="pt-title-row"><h2 id={`pt-owner-${o.id}`} className="pt-h3">{o.student.name}</h2><StatusChip status={o.status} /></div>
        <p className="pt-hint">{o.student.email} · lost around {o.lostArea}, {prettyDate(o.lostWhen)}{o.description ? ` · "${o.description}"` : ""}</p>
        {o.linkedBy === "student" && o.status === "talking" && !t?.messages.some((m) => m.from === "desk") &&
          <p className="pt-step pt-step--attention">{o.student.name.split(" ")[0]} picked this from the assistant's possible matches. Compare their report with the item, then reply or mark it not theirs.</p>}
        {t && <Conversation threadId={t.id} as="desk" otherName={o.student.name} disabled={o.status === "collected"} />}
        {o.status !== "collected" && o.status !== "ready" && <ConfirmButton label="Not theirs" question={`Not ${o.student.name.split(" ")[0]}'s? We'll tell them and keep their search open.`} confirmLabel="Not theirs" onConfirm={() => unlink(o)} />}
      </section>;
    })}

    {!active.length && similar.length > 0 && <section className="pt-panel" aria-labelledby="pt-similar">
      <h2 id="pt-similar" className="pt-h3">Lost reports that may match</h2>
      <ul className="pt-list">{similar.map((x) => <li key={x.id} className="pt-row pt-row--static">
        <span className="pt-row-text"><span className="pt-row-title">{x.student.name}: {x.title}</span><span className="pt-row-meta">Lost around {x.lostArea}, {prettyDate(x.lostWhen)}. "{x.description}"</span></span>
        <span className="pt-actions">
          <button type="button" className="fy-btn fy-btn-primary pt-sm" onClick={() => link(x.id, item.id)}>Link</button>
          <button type="button" className="fy-btn fy-btn-secondary pt-sm" onClick={() => notAMatch(x.id, item.id)}>Not a match</button>
        </span>
      </li>)}</ul>
    </section>}

    <details className="pt-details pt-panel pt-more">
      <summary>More: {[active.length && similar.length ? "other lost reports" : "", item.stage !== "returned" ? "move to another location" : "", item.finderEmail ? "contact the finder" : ""].filter(Boolean).join(", ") || "item details"}</summary>
      {active.length > 0 && similar.length > 0 && <section className="pt-panel" aria-labelledby="pt-similar">
      <h2 id="pt-similar" className="pt-h3">Lost reports that may match</h2>
      <ul className="pt-list">{similar.map((x) => <li key={x.id} className="pt-row pt-row--static">
        <span className="pt-row-text"><span className="pt-row-title">{x.student.name}: {x.title}</span><span className="pt-row-meta">Lost around {x.lostArea}, {prettyDate(x.lostWhen)}. "{x.description}"</span></span>
        <span className="pt-actions">
          <button type="button" className="fy-btn fy-btn-primary pt-sm" onClick={() => link(x.id, item.id)}>Link</button>
          <button type="button" className="fy-btn fy-btn-secondary pt-sm" onClick={() => notAMatch(x.id, item.id)}>Not a match</button>
        </span>
      </li>)}</ul>
    </section>}

      {item.stage !== "returned" && <MoveItem item={item} deskId={deskId} />}
      <FinderContact item={item} />
    </details>
  </>;
}

/** Handing an item back: who got it (checked on their Emory ID) and which staff member gave it, in case anything comes up later. */
function ReturnForm({ owner, onReturn }: { owner?: string; onReturn: (r: { to: string; by: string }) => void }) {
  const [to, setTo] = useState("");
  const [by, setBy] = useState("");
  const [checked, setChecked] = useState(false);
  const [errors, setErrors] = useState({ to: "", by: "", checked: "" });
  const id = owner ? "rf-ready" : "rf-walkin";
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next = {
      to: owner || to.trim() ? "" : "Enter the owner's name, as it is on their Emory ID.",
      by: by.trim() ? "" : "Enter your name.",
      checked: checked ? "" : "Check their Emory ID first.",
    };
    setErrors(next);
    if (next.to || next.by || next.checked) return;
    onReturn({ to: owner ?? to.trim(), by: by.trim() });
  };
  return (
    <form className="pt-form pt-return" onSubmit={submit} noValidate>
      <div className="pt-two">
        {!owner && <div className="pt-field"><label htmlFor={`${id}-to`}>Owner's name</label>
          <input id={`${id}-to`} value={to} autoComplete="off" aria-invalid={Boolean(errors.to)} aria-describedby={errors.to ? `${id}-to-err` : undefined}
            onChange={(e) => { setTo(e.target.value); setErrors((x) => ({ ...x, to: "" })); }} />
          {errors.to && <p id={`${id}-to-err`} className="pt-error" role="alert">{errors.to}</p>}</div>}
        <div className="pt-field"><label htmlFor={`${id}-by`}>Your name (staff)</label>
          <input id={`${id}-by`} value={by} autoComplete="name" aria-invalid={Boolean(errors.by)} aria-describedby={`${id}-by-hint${errors.by ? ` ${id}-by-err` : ""}`}
            onChange={(e) => { setBy(e.target.value); setErrors((x) => ({ ...x, by: "" })); }} />
          <p id={`${id}-by-hint`} className="pt-hint">Saved in case anything comes up later.</p>
          {errors.by && <p id={`${id}-by-err`} className="pt-error" role="alert">{errors.by}</p>}</div>
      </div>
      <div className="pt-check">
        <input id={`${id}-id`} type="checkbox" checked={checked} aria-invalid={Boolean(errors.checked)} onChange={(e) => { setChecked(e.target.checked); setErrors((x) => ({ ...x, checked: "" })); }} />
        <label htmlFor={`${id}-id`}>I checked their Emory ID{owner ? <> and it says <strong>{owner}</strong></> : " and the name matches"}</label>
      </div>
      {errors.checked && <p className="pt-error" role="alert">{errors.checked}</p>}
      <div><button type="submit" className="fy-btn fy-btn-primary pt-sm">Mark returned</button></div>
    </form>
  );
}

function unlink(search: Search) {
  act({ type: "unlink", searchId: search.id });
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
    act({ type: "move", itemId: item.id, toDeskId: dest.id });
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

/** The finder's email, for staff only. FoundYou doesn't send email: staff write from their own inbox. */
function FinderContact({ item }: { item: Item }) {
  if (!item.finderEmail) return null;
  const subject = encodeURIComponent(`Question about the ${item.title.toLowerCase()} you handed in (${item.code})`);
  return (
    <div className="pt-subsection">
      <p className="pt-setting-title">Need to ask the finder something?</p>
      <p className="pt-hint">Email {item.finderName?.split(" ")[0] ?? "them"} from your own inbox. Only staff can see this address, never students.</p>
      <a className="fy-btn fy-btn-secondary pt-sm pt-finder-mail" href={`mailto:${item.finderEmail}?subject=${subject}`}>Email {item.finderEmail}</a>
    </div>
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
            <button type="button" className="fy-btn fy-btn-primary pt-sm" onClick={() => link(x.id, i.id)}>Link</button>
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
  const [finder, setFinder] = useState(NO_FINDER);
  const [finderErrors, setFinderErrors] = useState(NO_ERRORS);
  const reported = s.items.filter((i) => i.stage === "reported");
  const item = itemById(s, pickedId);

  const find = (e: FormEvent) => {
    e.preventDefault();
    const c = `F-${code.trim().toUpperCase().replace(/^F-?/, "")}`;
    const hit = reported.find((i) => i.code === c);
    if (!hit) { setError(s.items.some((i) => i.code === c) ? "That item is already checked in." : "No report has that code. Check it, or search the list below."); return; }
    pick(hit);
  };
  const pick = (it: Item) => { setPickedId(it.id); setError(""); setStep("confirm"); };
  const finish = (e: FormEvent) => {
    e.preventDefault();
    const problems = finderProblems(finder);
    setFinderErrors(problems);
    if (problems.name || problems.email) return;
    act({ type: "checkIn", itemId: pickedId, finder: { name: finder.name, email: finder.email } });
    setStep("done");
  };
  const restart = () => { setStep("code"); setCode(""); setPickedId(""); setFinder(NO_FINDER); setFinderErrors(NO_ERRORS); setError(""); };

  return <>
    <Link to={BASE} className="pt-back"><ArrowLeft size={16} aria-hidden="true" />Home</Link>
    <h1 tabIndex={-1}>Check in an item</h1>

    <div className="pt-panel pt-narrow">
      {step === "code" && <>
        <form className="pt-form" onSubmit={find} noValidate>
          <div className="pt-field">
            <label htmlFor="pt-dropoff">Drop-off code</label>
            <p id="pt-dropoff-hint" className="pt-hint">Ask the person handing it in for the code FoundYou gave them.</p>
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
        <FinderFields id="pt-finder" value={finder} errors={finderErrors} onChange={(v) => { setFinder(v); setFinderErrors(NO_ERRORS); }} />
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

type Finder = { name: string; email: string; outside?: boolean };
const NO_FINDER: Finder = { name: "", email: "" };
type FinderErrors = { name: string; email: string };
const NO_ERRORS: FinderErrors = { name: "", email: "" };

/** Name and email are always required, so the desk can reach whoever handed it in.
    An Emory email also puts the item in the finder's FoundYou account; visitors can give any email. */
function finderProblems(f: Finder): FinderErrors {
  const email = f.email.trim();
  return {
    name: f.name.trim() ? "" : "Enter their name.",
    email: !email ? `Enter their ${f.outside ? "" : "Emory "}email.`
      : f.outside ? (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? "" : "That email doesn't look right.")
      : isEmoryEmail(email) ? "" : "Use their Emory email (name@emory.edu), or tick \"Not from Emory\".",
  };
}

/** Who handed it in. The item shows under Found items in that person's FoundYou account, now or when they sign up. */
function FinderFields({ id, value, errors, onChange }: { id: string; value: Finder; errors: FinderErrors; onChange: (v: Finder) => void }) {
  const email = value.email.trim().toLowerCase();
  return (
    <fieldset className="pt-finder-fields">
      <legend>Who handed it in?</legend>
      <p className="pt-hint">Ask for their name and email. Only staff can see these, never students.</p>
      <div className="pt-two">
        <div className="pt-field"><label htmlFor={`${id}-name`}>Name</label>
          <input id={`${id}-name`} value={value.name} autoComplete="off" required aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? `${id}-name-err` : undefined} onChange={(e) => onChange({ ...value, name: e.target.value })} />
          {errors.name && <p id={`${id}-name-err`} className="pt-error" role="alert">{errors.name}</p>}</div>
        <div className="pt-field"><label htmlFor={`${id}-email`}>{value.outside ? "Email" : "Emory email"}</label>
          <input id={`${id}-email`} type="email" value={value.email} placeholder={value.outside ? "name@example.com" : "name@emory.edu"} autoComplete="off" required aria-invalid={Boolean(errors.email)}
            aria-describedby={`${id}-msg`} onChange={(e) => onChange({ ...value, email: e.target.value })} />
          {errors.email && <p className="pt-error" role="alert">{errors.email}</p>}</div>
      </div>
      <div className="pt-check">
        <input id={`${id}-outside`} type="checkbox" checked={Boolean(value.outside)} onChange={(e) => onChange({ ...value, outside: e.target.checked })} />
        <label htmlFor={`${id}-outside`}>Not from Emory (a visitor, contractor or family member)</label>
      </div>
      <p id={`${id}-msg`} className="pt-hint" aria-live="polite">{value.outside
        ? "We'll keep their email so you can contact them. It isn't linked to a FoundYou account, because accounts are for Emory only."
        : email && isEmoryEmail(email)
          ? <>This item will show in <strong>{email}</strong>'s FoundYou account. Read it back to them to check.</>
          : "The item shows in their FoundYou account, now or whenever they sign up."}</p>
    </fieldset>
  );
}

function NewItem({ deskId, onCancel }: { deskId: string; onCancel: () => void }) {
  const [category, setCategory] = useState<Category>("phone");
  const [title, setTitle] = useState("");
  const [area, setArea] = useState(AREAS[0]);
  const [date, setDate] = useState(now().slice(0, 10));
  const [finder, setFinder] = useState(NO_FINDER);
  const [finderErrors, setFinderErrors] = useState(NO_ERRORS);
  const [error, setError] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) { setError("Give it a short name, like \"Red phone case\"."); return; }
    const problems = finderProblems(finder);
    setFinderErrors(problems);
    if (problems.name || problems.email) return;
    const id = act({ type: "newItem", item: { title, category, foundArea: area, foundAt: date }, finder: { name: finder.name, email: finder.email } });
    toast("Item logged at your location.");
    navigate(`${BASE}/items/${id}`);
  };
  return (
    <form className="pt-form" onSubmit={submit} noValidate>
      <h2 className="pt-h3">Log a new item</h2>
      <p className="pt-hint">For items handed in without a FoundYou report. To add a photo, ask the finder to report it on FoundYou and check it in with their code instead.</p>
      <div className="pt-two">
        <div className="pt-field"><label htmlFor="n-cat">What is it?</label><select id="n-cat" value={category} onChange={(e) => setCategory(e.target.value as Category)}>{Object.entries(CATEGORY_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div className="pt-field"><label htmlFor="n-title">Short name</label><input id="n-title" value={title} aria-invalid={Boolean(error)} aria-describedby={error ? "n-err" : undefined} onChange={(e) => { setTitle(e.target.value); setError(""); }} /></div>
      </div>
      <div className="pt-two">
        <div className="pt-field"><label htmlFor="n-area">Where was it found?</label><select id="n-area" value={area} onChange={(e) => setArea(e.target.value)}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select></div>
        <div className="pt-field"><label htmlFor="n-date">When?</label><input id="n-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
      </div>
      <FinderFields id="n-finder" value={finder} errors={finderErrors} onChange={(v) => { setFinder(v); setFinderErrors(NO_ERRORS); }} />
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
      <div><dt>Username</dt><dd>{desk.username}</dd></div>
      <div><dt>Password</dt><dd>Shared only with staff at this location. Forgot it? Contact Emory IT to reset it.</dd></div>
    </dl>
    <form className="pt-form pt-panel pt-narrow" onSubmit={(e) => {
      e.preventDefault();
      act({ type: "deskDetails", place, hours, phone, contact });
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
