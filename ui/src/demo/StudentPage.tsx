// Student account. One home page lists everything; each search has one page with its status,
// next step and the conversation with the desk. Profile sits under the initials button.
import { useState, type FormEvent } from "react";
import { ArrowLeft, Clock3, Lock, PackageCheck, Plus, Search as SearchIcon, ShieldCheck } from "lucide-react";
import { ConfirmButton, Conversation, Empty, ItemPhoto, Link, navigate, Progress, StatusChip, TopBar } from "./parts";
import {
  AREAS, CATEGORY_LABEL, claimItem, closeOutItem, possibleMatches, deleteDate, deskById, ensureThread, RETENTION, initials, itemById, now, prettyDate, threadFor,
  toast, uid, update, useStore, type Category, type Item, type Search, type State,
  adminName, placeName,
} from "./store";

const BASE = "/demo/account";

export default function StudentPage({ path }: { path: string }) {
  const s = useStore();
  const sub = path.slice(BASE.length).split("/").filter(Boolean);
  const signOut = () => { update((d) => { d.session = null; }); navigate("/demo/signin"); toast("You're signed out."); };

  let body;
  if (sub[0] === "items" && sub[1]) body = <SearchPage id={sub[1]} />;
  else if (sub[0] === "report") body = <ReportFound />;
  else if (sub[0] === "profile") body = <Profile onSignOut={signOut} />;
  else body = <Home />;

  return (
    <div className="pt-app">
      <TopBar home={BASE} account={{
        name: s.student.name, detail: s.student.email,
        links: [{ label: "Profile", to: `${BASE}/profile` }, { label: "Sign out", onClick: signOut }],
      }} />
      <main id="pt-main" className="pt-main">{body}</main>
    </div>
  );
}

/* ================= Home ================= */

function Home() {
  const s = useStore();
  const searches = s.searches.filter((x) => x.mine).sort((a, b) => Number(a.status === "collected") - Number(b.status === "collected"));
  const found = s.items.filter((i) => i.reportedByMe);
  return <>
    <h1 tabIndex={-1}>Hi {s.student.name.split(" ")[0]}</h1>
    <div className="pt-actions pt-home-actions">
      <Link to="/demo/lost" className="fy-btn fy-btn-primary"><SearchIcon size={18} aria-hidden="true" />Find a lost item</Link>
      <Link to={`${BASE}/report`} className="fy-btn fy-btn-secondary"><Plus size={18} aria-hidden="true" />Report a found item</Link>
    </div>

    <section aria-labelledby="pt-looking">
      <h2 id="pt-looking" className="pt-h2">Looking for</h2>
      {searches.length ? <ul className="pt-list">{searches.map((x) => <li key={x.id}><SearchRow search={x} /></li>)}</ul>
        : <Empty title="Nothing here yet" text="Lost something? Tell us about it and every lost and found admin will see it." />}
    </section>

    <section aria-labelledby="pt-found">
      <h2 id="pt-found" className="pt-h2">Items you found</h2>
      {found.length ? <ul className="pt-list">{found.map((i) => <li key={i.id}><FoundRow item={i} /></li>)}</ul>
        : <Empty title="Nothing reported" text="Found something on campus? Report it and hand it to any lost and found location." />}
    </section>
  </>;
}

function nowAt(s: State, item?: Item) {
  if (!item) return null;
  const desk = deskById(s, item.deskId);
  return desk && item.stage !== "reported" ? desk.name : null;
}

function SearchRow({ search }: { search: Search }) {
  const s = useStore();
  const item = itemById(s, search.itemId);
  const unread = threadFor(s, search.id)?.unreadStudent ?? 0;
  const where = nowAt(s, item);
  return (
    <Link to={`${BASE}/items/${search.id}`} className="pt-row">
      {item ? <ItemPhoto src={item.photoUrl} category={item.category} colors={item.colors} locked={item.sensitive && search.verify !== "approved"} size="sm" label={item.title} />
        : <span className="pt-photo pt-photo--sm pt-photo--empty" aria-hidden="true"><SearchIcon size={20} /></span>}
      <span className="pt-row-text">
        <span className="pt-row-title">{search.title}</span>
        <span className="pt-row-meta">
          {search.status === "searching" ? `Lost around ${search.lostArea} · ${prettyDate(search.lostWhen)}`
            : where ? <>Now at <strong>{where}</strong></> : "Not handed in yet"}
        </span>
      </span>
      <span className="pt-row-end">
        <StatusChip status={search.status} />
        {unread > 0 && <span className="pt-new">{unread} new message{unread > 1 ? "s" : ""}</span>}
      </span>
    </Link>
  );
}

function FoundRow({ item }: { item: Item }) {
  const s = useStore();
  const desk = deskById(s, item.deskId);
  return (
    <div className="pt-row pt-row--static">
      <ItemPhoto src={item.photoUrl} category={item.category} colors={item.colors} size="sm" label={item.title} />
      <div className="pt-row-text">
        <span className="pt-row-title">{item.title}</span>
        {item.stage === "reported" ? <>
          <span className="pt-row-meta">Hand it to any lost and found location and show this code:</span>
          <span className="pt-inline-code">{item.code}</span>
          <details className="pt-details">
            <summary>Where can I hand it in?</summary>
            <p className="pt-hint">Any lost and found location on FoundYou works. If one is closed, try the nearest open one.</p>
            <ul className="pt-desk-list">{s.desks.map((d) => <li key={d.id}><strong>{d.name}</strong> {d.place} · {d.hours}{d.phone ? ` · ${d.phone}` : ""}</li>)}</ul>
          </details>
        </> : item.stage === "returned"
          ? <span className="pt-row-meta">Back with its owner. Thank you!</span>
          : <span className="pt-row-meta">Handed in at <strong>{placeName(desk)}</strong>. Your part is done, thank you!</span>}
      </div>
    </div>
  );
}

/* ================= One search ================= */

function SearchPage({ id }: { id: string }) {
  const s = useStore();
  const search = s.searches.find((x) => x.id === id && x.mine);
  if (!search) return <>
    <h1 tabIndex={-1}>We couldn't find that</h1>
    <p><Link to={BASE}>Back to my items</Link></p>
  </>;
  const item = itemById(s, search.itemId);
  const desk = deskById(s, item?.deskId);
  const thread = threadFor(s, search.id);
  // Once the admin has marked it ready (they checked in person), the photo questions no longer apply.
  const locked = Boolean(item?.sensitive && search.verify !== "approved" && search.status !== "ready" && search.status !== "collected");

  const notMine = () => {
    update((d) => {
      const sx = d.searches.find((x) => x.id === search.id)!;
      if (sx.itemId) sx.notMatch.push(sx.itemId);
      sx.itemId = undefined; sx.status = "searching"; sx.verify = "none";
      d.threads = d.threads.filter((t) => t.searchId !== sx.id);
    });
    toast("Thanks. We'll keep looking.");
  };
  const stop = () => {
    update((d) => { d.searches = d.searches.filter((x) => x.id !== search.id); d.threads = d.threads.filter((t) => t.searchId !== search.id); });
    navigate(BASE); toast("Search removed.");
  };
  const pickedUp = () => {
    update((d) => {
      const sx = d.searches.find((x) => x.id === search.id)!; sx.status = "collected";
      if (sx.itemId) closeOutItem(d, sx.itemId);
    });
    toast("Marked as collected. Glad it's back!");
  };

  return <>
    <Link to={BASE} className="pt-back"><ArrowLeft size={16} aria-hidden="true" />My items</Link>
    <div className="pt-title-row">
      <h1 tabIndex={-1}>{search.title}</h1>
      <StatusChip status={search.status} />
    </div>
    <Progress status={search.status} />

    {/* Next step: one clear thing to do */}
    <section className="pt-panel" aria-labelledby="pt-next">
      <h2 id="pt-next" className="pt-h3">Next step</h2>
      {!item && search.notice && <p className="pt-step pt-step--attention">{search.notice}</p>}
      {!item && (assistantMatches(s, search).length
        ? <p className="pt-step"><SearchIcon size={18} aria-hidden="true" />The assistant found possible matches below. If one looks like yours, tell the admin. They'll check with you.</p>
        : <p className="pt-step"><Clock3 size={18} aria-hidden="true" />No match yet. We'll email {s.student.email} when an admin has something like it.</p>)}
      {item && locked && (search.verify === "none" || (search.verify === "rejected" && search.attempts < 3)) && <Questions search={search} item={item} />}
      {item && locked && search.verify === "rejected" && search.attempts >= 3 && <p className="pt-step"><Lock size={18} aria-hidden="true" />The admin couldn't confirm your answers. Send them a message below.</p>}
      {item && search.verify === "pending" && <p className="pt-step"><Clock3 size={18} aria-hidden="true" />The {adminName(desk)} is checking your answers. Their reply will show in the messages below.</p>}
      {item && !locked && search.status !== "ready" && search.status !== "collected" && search.verify !== "pending" &&
        <p className="pt-step"><ShieldCheck size={18} aria-hidden="true" />{search.linkedBy === "student" && !thread?.messages.some((m) => m.from === "desk")
          ? `We told the ${adminName(desk)} you think it's yours. They'll reply below. Anything that makes it yours helps.`
          : `Is it yours? Message the ${adminName(desk)} below to check.`}</p>}
      {item && search.status === "ready" && <div className="pt-step pt-step--good">
        <PackageCheck size={18} aria-hidden="true" />
        <div>
          <p><strong>Ready to collect at {placeName(desk)}.</strong> {desk?.place} · {desk?.hours}. Only you can collect it, so bring your Emory ID.</p>
          <ConfirmButton label="I picked it up" question="Did you pick it up?" confirmLabel="Yes, I have it" onConfirm={pickedUp} className="fy-btn fy-btn-primary pt-sm" />
        </div>
      </div>}
      {search.status === "collected" && <p className="pt-step pt-step--good"><PackageCheck size={18} aria-hidden="true" />
        <span>Collected. Glad it's back with you! The photo and messages about it will be deleted {search.collectedAt ? `on ${deleteDate(search.collectedAt)}` : `${RETENTION.afterPickupDays} days after pickup`}.</span></p>}
      {search.status === "searching" && <p className="pt-hint">Searches with no activity for {RETENTION.idleSearchDays} days close automatically. We'll email you {RETENTION.warnDaysBefore} days before.</p>}
    </section>

    {!item && <AssistantMatches search={search} />}

    {item && <section className="pt-panel" aria-labelledby="pt-match">
      <h2 id="pt-match" className="pt-h3">Possible match</h2>
      <div className="pt-match">
        <ItemPhoto src={item.photoUrl} category={item.category} colors={item.colors} locked={locked} size="lg" label={item.title} />
        <dl className="pt-facts">
          <div><dt>Item</dt><dd>{item.title}</dd></div>
          <div><dt>Found</dt><dd>{item.foundArea}{item.foundDetail ? `, ${item.foundDetail}` : ""} · {prettyDate(item.foundAt)}</dd></div>
          <div><dt>Now at</dt><dd>{nowAt(s, item) && desk ? <><strong>{desk.name}</strong><br />{desk.place}<br />{desk.hours}
            {(desk.phone || desk.contact) && <><br />{desk.phone && <a href={`tel:${desk.phone}`}>{desk.phone}</a>}{desk.phone && desk.contact && " · "}{desk.contact && <a href={`mailto:${desk.contact}`}>{desk.contact}</a>}</>}</> : "Not handed in yet"}</dd></div>
        </dl>
      </div>
      {search.status !== "ready" && search.status !== "collected" &&
        <ConfirmButton label="This isn't mine" question="Not yours? We'll tell the admin and keep looking." confirmLabel="It's not mine" onConfirm={notMine} />}
    </section>}

    {thread && desk && <section className="pt-panel" aria-labelledby="pt-msgs">
      <h2 id="pt-msgs" className="pt-h3">Messages with the {adminName(desk)}</h2>
      <p className="pt-hint">You only talk with the admin. The finder's details are never shared.</p>
      <Conversation threadId={thread.id} as="student" otherName={`the ${adminName(desk)}`} disabled={search.status === "collected"} />
    </section>}

    <details className="pt-details pt-panel">
      <summary>What you told us</summary>
      <dl className="pt-facts">
        <div><dt>Item</dt><dd>{CATEGORY_LABEL[search.category]}</dd></div>
        <div><dt>Lost around</dt><dd>{search.lostArea}, {prettyDate(search.lostWhen)}</dd></div>
        <div><dt>Details</dt><dd>{search.description || "None"}</dd></div>
      </dl>
    </details>

    {search.status !== "collected" && <div className="pt-footer-actions">
      <ConfirmButton label="Stop searching" question="Stop searching for this item? Its messages will close." confirmLabel="Stop searching" onConfirm={stop} danger />
    </div>}
  </>;
}

const assistantMatches = (s: State, search: Search) => possibleMatches(s, { category: search.category, notMatch: search.notMatch, searchId: search.id });

function AssistantMatches({ search }: { search: Search }) {
  const s = useStore();
  const matches = assistantMatches(s, search);
  if (!matches.length) return null;
  const mightBeMine = (it: Item) => {
    const desk = deskById(s, it.deskId);
    update((d) => claimItem(d, search.id, it.id));
    toast(`Sent to the ${adminName(desk)}. They'll check and reply here.`);
  };
  return (
    <section className="pt-panel" aria-labelledby="pt-possible">
      <h2 id="pt-possible" className="pt-h3">Possible matches</h2>
      <p className="pt-hint">In the real app the FoundYou assistant shows these in the chat. Only the admin can confirm an item is yours.</p>
      <ul className="pt-list pt-list--spaced">{matches.map((it) => {
        const desk = deskById(s, it.deskId);
        return <li key={it.id} className="pt-row pt-row--static">
          <ItemPhoto src={it.photoUrl} category={it.category} colors={it.colors} locked={it.sensitive} size="sm" label={it.title} />
          <span className="pt-row-text">
            <span className="pt-row-title">{it.title}</span>
            <span className="pt-row-meta">Found at {it.foundArea}, {prettyDate(it.foundAt)} · now at <strong>{desk?.name}</strong></span>
          </span>
          <button type="button" className="fy-btn fy-btn-secondary pt-sm" onClick={() => mightBeMine(it)}>This might be mine<span className="fy-sr-only">: {it.title}</span></button>
        </li>;
      })}</ul>
    </section>
  );
}

function Questions({ search, item }: { search: Search; item: Item }) {
  const s = useStore();
  const desk = deskById(s, item.deskId);
  const [answers, setAnswers] = useState(item.questions.map(() => ""));
  const [error, setError] = useState("");
  const left = 3 - search.attempts;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (answers.some((a) => !a.trim())) { setError("Please answer every question. A rough answer is fine."); return; }
    update((d) => {
      const sx = d.searches.find((x) => x.id === search.id)!;
      sx.verify = "pending"; sx.attempts += 1; if (sx.status === "match") sx.status = "talking";
      const t = ensureThread(d, sx, item.deskId!, false);
      t.messages.push({ id: uid("m"), from: "student", text: "", kind: "answers", at: now(), answers: item.questions.map((q, i) => ({ q, a: answers[i].trim() })) });
      t.unreadDesk += 1;
    });
    toast(`Answers sent to the ${adminName(desk)}.`);
  };
  return (
    <form className="pt-form" onSubmit={submit} noValidate>
      <p className="pt-step"><Lock size={18} aria-hidden="true" />
        <span>This photo may show private details, so it's hidden. Answer {item.questions.length > 1 ? "these questions" : "this question"} and the {adminName(desk)} will check.
          {search.verify === "rejected" && " The admin couldn't confirm your last answers."}</span>
      </p>
      {item.questions.map((q, i) => (
        <div className="pt-field" key={q}>
          <label htmlFor={`pt-q-${i}`}>{q}</label>
          <textarea id={`pt-q-${i}`} rows={2} value={answers[i]} onChange={(e) => { const next = [...answers]; next[i] = e.target.value; setAnswers(next); setError(""); }} />
        </div>
      ))}
      {error && <p className="pt-error" role="alert">{error}</p>}
      <p className="pt-hint">{left} {left === 1 ? "try" : "tries"} left. Don't type full card or ID numbers.</p>
      <div><button type="submit" className="fy-btn fy-btn-primary pt-sm">Send answers</button></div>
    </form>
  );
}

/* ================= Stand-ins for the assistant chat and the Found form ================= */

function ItemForm({ heading, intro, submitLabel, whereLabel, onSubmit }: { heading: string; intro: string; submitLabel: string; whereLabel: string; onSubmit: (v: { category: Category; title: string; area: string; date: string; details: string }) => void }) {
  const [category, setCategory] = useState<Category>("wallet");
  const [title, setTitle] = useState("");
  const [area, setArea] = useState(AREAS[0]);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [details, setDetails] = useState("");
  const [error, setError] = useState("");
  return <>
    <Link to={BASE} className="pt-back"><ArrowLeft size={16} aria-hidden="true" />My items</Link>
    <h1 tabIndex={-1}>{heading}</h1>
    <p className="pt-lead">{intro}</p>
    <form className="pt-form pt-panel pt-narrow" noValidate onSubmit={(e) => {
      e.preventDefault();
      if (!title.trim()) { setError("Give it a short name, like \"Blue water bottle\"."); return; }
      onSubmit({ category, title: title.trim(), area, date, details: details.trim() });
    }}>
      <div className="pt-two">
        <div className="pt-field"><label htmlFor="f-cat">What is it?</label>
          <select id="f-cat" value={category} onChange={(e) => setCategory(e.target.value as Category)}>{Object.entries(CATEGORY_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div className="pt-field"><label htmlFor="f-title">Short name</label>
          <input id="f-title" value={title} placeholder="e.g. Blue water bottle" aria-invalid={Boolean(error)} aria-describedby={error ? "f-err" : undefined} onChange={(e) => { setTitle(e.target.value); setError(""); }} /></div>
      </div>
      <div className="pt-two">
        <div className="pt-field"><label htmlFor="f-area">{whereLabel}</label>
          <select id="f-area" value={area} onChange={(e) => setArea(e.target.value)}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select></div>
        <div className="pt-field"><label htmlFor="f-date">When?</label><input id="f-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
      </div>
      <div className="pt-field"><label htmlFor="f-details">Details (optional)</label>
        <textarea id="f-details" rows={3} value={details} placeholder="Marks, stickers, where exactly…" onChange={(e) => setDetails(e.target.value)} /></div>
      {error && <p id="f-err" className="pt-error" role="alert">{error}</p>}
      <div><button type="submit" className="fy-btn fy-btn-primary">{submitLabel}</button></div>
    </form>
  </>;
}

function ReportFound() {
  return <ItemForm heading="Report a found item" whereLabel="Where did you find it?" submitLabel="Get drop-off code"
    intro="In the real app this is the Found form with the photo reader. Here a short form stands in for it."
    onSubmit={(v) => {
      update((d) => { d.items.unshift({ id: uid("it"), code: `F-${Math.floor(1000 + Math.random() * 9000)}`, title: v.title, category: v.category, colors: [], foundArea: v.area, foundDetail: v.details, foundAt: v.date, stage: "reported", sensitive: false, questions: [], reportedByMe: true, finderNotes: [] }); });
      toast("Thanks! Your drop-off code is under Items you found.");
      navigate(BASE);
    }} />;
}

/* ================= Profile ================= */

function Profile({ onSignOut }: { onSignOut: () => void }) {
  const s = useStore();
  return <>
    <Link to={BASE} className="pt-back"><ArrowLeft size={16} aria-hidden="true" />My items</Link>
    <h1 tabIndex={-1}>Profile</h1>
    <div className="pt-panel pt-profile">
      <span className="pt-avatar pt-avatar--xl" aria-hidden="true">{initials(s.student.name)}</span>
      <dl className="pt-facts">
        <div><dt>Name</dt><dd>{s.student.name}</dd></div>
        <div><dt>Email</dt><dd>{s.student.email} <span className="pt-verified"><ShieldCheck size={13} aria-hidden="true" />Verified</span></dd></div>
      </dl>
    </div>
    <div className="pt-panel pt-setting">
      <div><p id="pt-notify-label" className="pt-setting-title">Email me updates</p><p id="pt-notify-desc" className="pt-hint">When an admin finds a possible match or messages you.</p></div>
      <button type="button" role="switch" aria-checked={s.student.notify} aria-labelledby="pt-notify-label" aria-describedby="pt-notify-desc" className="pt-switch"
        onClick={() => update((d) => { d.student.notify = !d.student.notify; })}><span aria-hidden="true" /></button>
    </div>
    <section className="pt-panel" aria-labelledby="pt-data">
      <h2 id="pt-data" className="pt-h3">Your data</h2>
      <ul className="pt-data-list">
        <li>Answers to photo questions are deleted as soon as the admin has checked them.</li>
        <li>Photos and messages about an item are deleted {RETENTION.afterPickupDays} days after you collect it.</li>
        <li>Searches with no activity for {RETENTION.idleSearchDays} days close. We email you {RETENTION.warnDaysBefore} days before.</li>
        <li>You can delete your account at any time below.</li>
      </ul>
    </section>
    <p className="pt-hint">You sign in with a code sent to your email, so there's no password to remember.</p>
    <div className="pt-footer-actions">
      <button type="button" className="fy-btn fy-btn-secondary" onClick={onSignOut}>Sign out</button>
      <ConfirmButton label="Delete my account" question="Delete your account? This removes your searches, reports and messages. It can't be undone." confirmLabel="Delete account" danger
        onConfirm={() => { onSignOut(); toast("Prototype: the account would be deleted now."); }} />
    </div>
  </>;
}
