// Student account. One home page lists everything; each search has one page with its status,
// next step and the conversation with the desk. Profile sits under the initials button.
import { useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, Clock3, Lock, PackageCheck, Plus, Search as SearchIcon, ShieldCheck } from "lucide-react";
import { MIN_PASSWORD, PasswordField } from "./AuthScreens";
import { ConfirmButton, Conversation, Empty, ItemPhoto, Link, navigate, Progress, StatusChip, TopBar } from "./parts";
import {
  act, CATEGORY_LABEL, changePassword, deleteAccount, foundByMe, possibleMatches, deleteDate, deskById, RETENTION, initials, itemById, prettyDate, threadFor,
  signOut as signOutAccount, toast, useStore, type Item, type Search, type State,
  adminName, placeName,
} from "./store";

const BASE = "/account";

export default function StudentPage({ path }: { path: string }) {
  const s = useStore();
  const sub = path.slice(BASE.length).split("/").filter(Boolean);
  const signOut = () => { void signOutAccount().then(() => { navigate("/signin"); toast("You're signed out."); }); };

  let body;
  if (sub[0] === "items" && sub[1]) body = <SearchPage id={sub[1]} />;
  else if (sub[0] === "found" && sub[1]) body = <FoundPage id={sub[1]} />;
  else if (sub[0] === "found") body = <Home tab="found" />;
  else if (sub[0] === "profile") body = <Profile onSignOut={signOut} />;
  else body = <Home tab="looking" />;

  return (
    <div className="pt-app">
      <TopBar home={BASE} siteHome account={{
        name: s.student.name, detail: s.student.email,
        links: [{ label: "Profile", to: `${BASE}/profile` }, { label: "Sign out", onClick: signOut }],
      }} />
      <main id="pt-main" className="pt-main">{body}</main>
    </div>
  );
}

/* ================= Home ================= */

/** Searches still going, and found items not yet back with their owner. Finished ones go under "Past items". */
const isDone = (x: Search) => x.status === "collected";
const foundDone = (i: Item) => i.stage === "returned";

function Home({ tab }: { tab: "looking" | "found" }) {
  const s = useStore();
  const searches = s.searches.filter((x) => x.mine);
  const found = s.items.filter((i) => foundByMe(s, i));

  // What needs the student, newest kind of news first: ready to collect, then new messages, then new matches.
  const attention: { key: string; text: ReactNode; to: string }[] = [];
  for (const x of searches.filter((y) => !isDone(y))) {
    const item = itemById(s, x.itemId);
    const desk = deskById(s, item?.deskId);
    const unread = threadFor(s, x.id)?.unreadStudent ?? 0;
    if (x.status === "ready") attention.push({ key: `r-${x.id}`, text: <><strong>{x.title}</strong> is ready to collect at {placeName(desk)}</>, to: `${BASE}/items/${x.id}` });
    else if (unread) attention.push({ key: `m-${x.id}`, text: <>New message about your <strong>{x.title.toLowerCase()}</strong></>, to: `${BASE}/items/${x.id}` });
    else if (x.status === "match" && x.linkedBy === "desk") attention.push({ key: `p-${x.id}`, text: <>Possible match for your <strong>{x.title.toLowerCase()}</strong></>, to: `${BASE}/items/${x.id}` });
  }

  attention.sort((x, y) => "rmp".indexOf(x.key[0]) - "rmp".indexOf(y.key[0])); // ready first
  const looking = searches.filter((x) => !isDone(x));
  const lookingPast = searches.filter(isDone);
  const foundNow = found.filter((i) => !foundDone(i));
  const foundPast = found.filter(foundDone);

  return <>
    <h1 tabIndex={-1}>Hi {s.student.name.split(" ")[0]}</h1>
    <div className="pt-actions pt-home-actions">
      <a href="/lost/category" className="fy-btn fy-btn-primary"><SearchIcon size={18} aria-hidden="true" />Find a lost item</a>
      <a href="/found/report" className="fy-btn fy-btn-secondary"><Plus size={18} aria-hidden="true" />Report a found item</a>
    </div>

    {attention.length > 0 && <section aria-labelledby="pt-attn">
      <h2 id="pt-attn" className="pt-h2">Needs your attention <span className="pt-count">{attention.length}</span></h2>
      <ul className="pt-list">{attention.map((a) => <li key={a.key}><Link to={a.to} className="pt-row pt-row--todo">
        <span className="pt-row-text"><span className="pt-row-title pt-row-title--plain">{a.text}</span></span><span className="pt-row-go" aria-hidden="true">Open</span>
      </Link></li>)}</ul>
    </section>}

    <nav className="pt-switch-tabs" aria-label="My items">
      <Link to={BASE} className="pt-tab" aria-current={tab === "looking" ? "page" : undefined}>Looking for <span className="pt-count">{looking.length}</span></Link>
      <Link to={`${BASE}/found`} className="pt-tab" aria-current={tab === "found" ? "page" : undefined}>Items you found <span className="pt-count">{foundNow.length}</span></Link>
    </nav>

    {tab === "looking" ? <section aria-label="Looking for">
      {looking.length ? <ul className="pt-list">{looking.map((x) => <li key={x.id}><SearchRow search={x} /></li>)}</ul>
        : <Empty title="Nothing here yet" text="Lost something? Tell us about it and every lost and found admin will see it." />}
      {lookingPast.length > 0 && <Past count={lookingPast.length}>{lookingPast.map((x) => <li key={x.id}><SearchRow search={x} /></li>)}</Past>}
    </section> : <section aria-label="Items you found">
      {foundNow.length ? <ul className="pt-list">{foundNow.map((i) => <li key={i.id}><FoundRow item={i} /></li>)}</ul>
        : <Empty title="Nothing reported" text="Found something on campus? Report it, or hand it to any lost and found location and give them your Emory email. It will show up here." />}
      {foundPast.length > 0 && <Past count={foundPast.length}>{foundPast.map((i) => <li key={i.id}><FoundRow item={i} /></li>)}</Past>}
    </section>}
  </>;
}

function Past({ count, children }: { count: number; children: ReactNode }) {
  return <details className="pt-details pt-past">
    <summary>Past items ({count})</summary>
    <ul className="pt-list">{children}</ul>
  </details>;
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
      {item ? <ItemPhoto src={item.photoUrl} category={item.category} colors={item.colors} size="sm" label={item.title} />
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
    <Link to={`${BASE}/found/${item.id}`} className="pt-row">
      <ItemPhoto src={item.photoUrl} category={item.category} colors={item.colors} size="sm" label={item.title} />
      <span className="pt-row-text">
        <span className="pt-row-title">{item.title}</span>
        <span className="pt-row-meta">{item.stage === "reported" ? <>Hand it in with code <strong>{item.code}</strong></>
          : item.stage === "returned" ? "Back with its owner. Thank you!"
          : <>Handed in at <strong>{placeName(desk)}</strong></>}</span>
      </span>
      <span className="pt-row-end"><span className={`pt-chip pt-chip--stage-${item.stage}`}>{FOUND_STAGE[item.stage]}</span></span>
    </Link>
  );
}

const FOUND_STAGE: Record<Item["stage"], string> = { reported: "Not handed in", held: "At a desk", ready: "At a desk", returned: "Returned" };

/** One item the student found: where it is, and for unhanded items the code and where to take it. */
function FoundPage({ id }: { id: string }) {
  const s = useStore();
  const item = s.items.find((i) => i.id === id && foundByMe(s, i));
  if (!item) return <><h1 tabIndex={-1}>We couldn't find that</h1><p><Link to={`${BASE}/found`}>Back to items you found</Link></p></>;
  const desk = deskById(s, item.deskId);
  return <>
    <Link to={`${BASE}/found`} className="pt-back"><ArrowLeft size={16} aria-hidden="true" />Items you found</Link>
    <div className="pt-title-row"><h1 tabIndex={-1}>{item.title}</h1><span className={`pt-chip pt-chip--stage-${item.stage}`}>{FOUND_STAGE[item.stage]}</span></div>
    <section className="pt-panel" aria-labelledby="pt-found-next">
      <h2 id="pt-found-next" className="pt-h3">{item.stage === "reported" ? "Next step" : "Status"}</h2>
      {item.stage === "reported" ? <>
        <p className="pt-step">Hand it to any lost and found location and show this code:</p>
        <p className="pt-inline-code pt-code-big">{item.code}</p>
        <details className="pt-details">
          <summary>Where can I hand it in?</summary>
          <p className="pt-hint">Any lost and found location on FoundYou works. If one is closed, try the nearest open one.</p>
          <ul className="pt-desk-list">{s.desks.map((d) => <li key={d.id}><strong>{d.name}</strong> {d.place} · {d.hours}{d.phone ? ` · ${d.phone}` : ""}</li>)}</ul>
        </details>
      </> : item.stage === "returned"
        ? <p className="pt-step pt-step--good"><PackageCheck size={18} aria-hidden="true" />Back with its owner. Thank you for handing it in!</p>
        : <p className="pt-step pt-step--good"><PackageCheck size={18} aria-hidden="true" /><span>Handed in at <strong>{placeName(desk)}</strong>{item.checkedInAt ? ` on ${prettyDate(item.checkedInAt)}` : ""}. Your part is done, thank you!</span></p>}
    </section>
    <section className="pt-panel" aria-labelledby="pt-found-about">
      <h2 id="pt-found-about" className="pt-h3">About the item</h2>
      <div className="pt-match">
        <ItemPhoto src={item.photoUrl} category={item.category} colors={item.colors} size="lg" label={item.title} />
        <dl className="pt-facts">
          <div><dt>Type</dt><dd>{CATEGORY_LABEL[item.category]}{item.colors.length ? `, ${item.colors.join(", ")}` : ""}</dd></div>
          <div><dt>Found</dt><dd>{item.foundArea}{item.foundDetail ? `, ${item.foundDetail}` : ""} · {prettyDate(item.foundAt)}</dd></div>
        </dl>
      </div>
    </section>
  </>;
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

  const notMine = () => {
    act({ type: "notMine", searchId: search.id });
    toast("Thanks. We'll keep looking.");
  };
  const stop = () => {
    act({ type: "stopSearch", searchId: search.id });
    navigate(BASE); toast("Search removed.");
  };
  const pickedUp = () => {
    act({ type: "pickedUp", searchId: search.id });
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
        : <p className="pt-step"><Clock3 size={18} aria-hidden="true" />No match yet. It will show up here when an admin has something like it.</p>)}
      {item && search.status !== "ready" && search.status !== "collected" &&
        <p className="pt-step"><ShieldCheck size={18} aria-hidden="true" />{search.linkedBy === "student" && !thread?.messages.some((m) => m.from === "desk")
          ? `We told the ${adminName(desk)} you think it's yours. They'll reply below and may ask a question or two to check it's yours.`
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
      {search.status === "searching" && <p className="pt-hint">Searches with no activity for {RETENTION.idleSearchDays} days close automatically.</p>}
    </section>

    {!item && <AssistantMatches search={search} />}

    {item && <section className="pt-panel" aria-labelledby="pt-match">
      <h2 id="pt-match" className="pt-h3">Possible match</h2>
      <div className="pt-match">
        <ItemPhoto src={item.photoUrl} category={item.category} colors={item.colors} size="lg" label={item.title} />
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
    act({ type: "claim", searchId: search.id, itemId: it.id });
    toast(`Sent to the ${adminName(desk)}. They'll check and reply here.`);
  };
  return (
    <section className="pt-panel" aria-labelledby="pt-possible">
      <h2 id="pt-possible" className="pt-h3">Possible matches</h2>
      <p className="pt-hint">In the real app the FoundYou assistant shows these in the chat. Only the admin can confirm an item is yours.</p>
      <ul className="pt-list pt-list--spaced">{matches.map((it) => {
        const desk = deskById(s, it.deskId);
        return <li key={it.id} className="pt-row pt-row--static">
          <ItemPhoto src={it.photoUrl} category={it.category} colors={it.colors} size="sm" label={it.title} />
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

/* ================= Profile ================= */

function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const close = () => { setOpen(false); setCurrent(""); setNext(""); setConfirm(""); setErrors({}); };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const errs = {
      current: current ? "" : "Enter your current password.",
      next: next.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters.` : "",
      confirm: confirm !== next ? "The passwords don't match." : "",
    };
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) return;
    setBusy(true);
    changePassword(next, current)
      .then(() => { close(); toast("Password changed."); }, (err: Error) => setErrors({ current: err.message }))
      .finally(() => setBusy(false));
  };
  return (
    <section className="pt-panel" aria-labelledby="pt-pw">
      <div className="pt-setting">
        <div><h2 id="pt-pw" className="pt-setting-title">Password</h2><p className="pt-hint">Your FoundYou password, not your Emory password.</p></div>
        {!open && <button type="button" className="fy-btn fy-btn-secondary pt-sm" onClick={() => setOpen(true)}>Change password</button>}
      </div>
      {open && <form className="pt-form pt-subsection" onSubmit={submit} noValidate>
        <PasswordField id="cp-current" label="Current password" value={current} autoComplete="current-password" onChange={(v) => { setCurrent(v); setErrors((x) => ({ ...x, current: "" })); }} error={errors.current} />
        <PasswordField id="cp-new" label="New password" value={next} autoComplete="new-password" hint={`At least ${MIN_PASSWORD} characters.`} onChange={(v) => { setNext(v); setErrors((x) => ({ ...x, next: "" })); }} error={errors.next} />
        <PasswordField id="cp-confirm" label="Confirm new password" value={confirm} autoComplete="new-password" onChange={(v) => { setConfirm(v); setErrors((x) => ({ ...x, confirm: "" })); }} error={errors.confirm} />
        <div className="pt-actions"><button type="submit" className="fy-btn fy-btn-primary pt-sm" disabled={busy}>{busy ? "Saving…" : "Save password"}</button><button type="button" className="pt-link-btn" onClick={close}>Cancel</button></div>
      </form>}
    </section>
  );
}

function Profile({ onSignOut }: { onSignOut: () => void }) {
  const s = useStore();
  return <>
    <Link to={BASE} className="pt-back"><ArrowLeft size={16} aria-hidden="true" />My items</Link>
    <h1 tabIndex={-1}>Profile</h1>
    <div className="pt-panel pt-profile">
      <span className="pt-avatar pt-avatar--xl" aria-hidden="true">{initials(s.student.name)}</span>
      <dl className="pt-facts">
        <div><dt>Name</dt><dd>{s.student.name}</dd></div>
        <div><dt>Email</dt><dd>{s.student.email}</dd></div>
      </dl>
    </div>
    <ChangePassword />
    <section className="pt-panel" aria-labelledby="pt-data">
      <h2 id="pt-data" className="pt-h3">Your data</h2>
      <ul className="pt-data-list">
        <li>Photos and messages about an item are deleted {RETENTION.afterPickupDays} days after you collect it.</li>
        <li>Searches with no activity for {RETENTION.idleSearchDays} days close.</li>
        <li>You can delete your account at any time below.</li>
      </ul>
    </section>
    <p className="pt-hint">You sign in with your Emory email and your FoundYou password.</p>
    <div className="pt-footer-actions">
      <button type="button" className="fy-btn fy-btn-secondary" onClick={onSignOut}>Sign out</button>
      <ConfirmButton label="Delete my account" question="Delete your account? This removes your searches, reports and messages. It can't be undone." confirmLabel="Delete account" danger
        onConfirm={() => { deleteAccount().then(() => { navigate("/signin"); toast("Your account has been deleted."); }, (e: Error) => toast(e.message)); }} />
    </div>
  </>;
}
