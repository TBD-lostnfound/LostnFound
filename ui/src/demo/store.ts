// Mock data for the accounts prototype (/demo/*). Nothing here talks to the real API.
// State lives in memory and in sessionStorage, so switching between the student and desk
// views keeps what you did. "Reset demo" in the banner puts everything back.
import { useSyncExternalStore } from "react";

export type Category = "wallet" | "phone" | "keys" | "earbuds" | "bag" | "id" | "laptop" | "bottle" | "umbrella" | "other";

/** email = the desk's sign-in inbox (codes go here). phone/contact = what students see for questions. */
export type Desk = { id: string; name: string; place: string; hours: string; email: string; phone?: string; contact?: string; signInNote?: string };

/** A found item. "reported" = reported online, not handed to a desk yet. */
export type Item = {
  id: string;
  code: string;                // drop-off code shown to the finder after reporting online
  title: string;
  category: Category;
  colors: string[];
  foundArea: string;
  foundDetail: string;
  foundAt: string;             // YYYY-MM-DD
  stage: "reported" | "held" | "ready" | "returned";
  deskId?: string;
  checkedInAt?: string;
  finderEmail?: string;        // only the desk's system knows this; never shown to students
  sensitive: boolean;
  questions: string[];
  reportedByMe: boolean;       // the signed-in student found this one
  finderNotes: { text: string; at: string }[];
  returnedAt?: string;
  real?: boolean;               // a real report from the backend (photo and details are real)
  photoUrl?: string;
};

export type SearchStatus = "searching" | "match" | "talking" | "ready" | "collected";

/** A lost-item search made by a student. */
export type Search = {
  id: string;
  student: { name: string; email: string };
  mine: boolean;
  title: string;
  category: Category;
  colors: string[];
  lostArea: string;
  lostWhen: string;
  description: string;
  createdAt: string;
  status: SearchStatus;
  itemId?: string;
  linkedBy?: "desk" | "student"; // student = they picked it from the assistant's possible matches
  notMatch: string[];          // items the desk ruled out
  verify: "none" | "pending" | "approved" | "rejected";
  answers?: string[];
  attempts: number;
  notice?: string;
  collectedAt?: string;              // shown on the student's page, e.g. after a desk says it isn't theirs
};

export type Message = { id: string; from: "student" | "desk" | "system"; text: string; at: string; kind?: "answers"; answers?: { q: string; a: string }[] };
export type Thread = { id: string; searchId: string; deskId: string; messages: Message[]; unreadStudent: number; unreadDesk: number };

export type Session = { role: "student" | "admin"; email: string; deskId?: string } | null;

export type State = {
  session: Session;
  student: { name: string; email: string; notify: boolean };
  deskNeedsWelcome: Record<string, boolean>; // first sign-in shows the keep-it-private screen
  desks: Desk[];
  items: Item[];
  searches: Search[];
  threads: Thread[];
  autoReplied: string[];
  toast: string;
  live?: boolean;               // real reports have been loaded from the backend
};

export const PRESET_QUESTIONS: Record<Category, string[]> = {
  wallet: ["What was inside it?", "Is there a name on any of the cards?"],
  id: ["What is the full name on the card?", "What kind of card is it (Emory ID, license, other)?"],
  phone: ["What is on the lock screen or case?", "What model is it?"],
  keys: ["What is on the keyring?", "How many keys are on it?"],
  laptop: ["What stickers or marks are on it?", "What is the name on the login screen?"],
  earbuds: ["Is there anything engraved or written on the case?"],
  bag: ["What was inside it?", "Any keychains, pins or marks on it?"],
  bottle: ["What stickers or marks are on it?"],
  umbrella: ["Any marks or damage on it?"],
  other: ["Can you describe something only the owner would know?"],
};

export const CATEGORY_LABEL: Record<Category, string> = {
  wallet: "Wallet", phone: "Phone", keys: "Keys", earbuds: "Earbuds", bag: "Bag", id: "ID card",
  laptop: "Laptop", bottle: "Water bottle", umbrella: "Umbrella", other: "Other",
};

export const AREAS = [
  "Emory Student Center", "SAAC", "Woodruff Library", "Candler Library", "Cox Hall", "Math & Science Center",
  "White Hall", "Woodruff P.E. Center", "Goizueta Business School", "Dobbs Hall", "Raoul Hall", "Clairmont Campus", "Other",
];

// Real Emory Atlanta-campus lost and found locations: police.emory.edu/services/lost-and-found.html and
// housing.emory.edu/services-resources/service-center.html. Hours and contacts come from each office's own pages
// (checked 2026-11-30). Several pages disagree or are old, so every desk should confirm its details at onboarding.
// Sign-in emails marked signInNote are placeholders: that desk has no public inquiry email yet.
const TBC = "Hours not published yet";
const NO_EMAIL = "No public inquiry email found. The department nominates a shared staff inbox to use for sign-in.";
const DESKS: Desk[] = [
  { id: "esc", name: "ESC desk", place: "Emory Student Center, level 2 information desk", hours: "Building: Mon–Fri 7am–10pm, Sat–Sun 8am–10pm", email: "esc@emory.edu", phone: "404-727-0282", contact: "esc@emory.edu" },
  { id: "saac", name: "SAAC", place: "Student Activity & Academic Center, member services desk, 2nd floor", hours: "Same as SAAC building hours", email: "recwell@emory.edu", phone: "404-712-2431", contact: "recwell@emory.edu" },
  { id: "wpec", name: "WoodPEC", place: "Woodruff P.E. Center, equipment room", hours: "Same as WoodPEC building hours", email: "recwell-wpec@emory.edu", phone: "404-727-5614", signInNote: "Shares recwell@emory.edu with SAAC, so it needs its own inbox." },
  { id: "woodruff", name: "Woodruff Library", place: "Woodruff Library, operations/access desk, level 2", hours: "Varies by term", email: "woodruff-lf@emory.edu", phone: "404-727-2960", signInNote: NO_EMAIL },
  { id: "candler", name: "Candler Library", place: "Candler Library, ground floor", hours: TBC, email: "candler-lf@emory.edu", signInNote: NO_EMAIL },
  { id: "cox", name: "Cox Hall", place: "Cox Hall Computing Center, main information desk, 2nd floor", hours: "Mon–Thu 8:30am–10pm, Fri 8:30am–6pm, Sun 1pm–10pm, Sat closed", email: "cox-lf@emory.edu", signInNote: NO_EMAIL },
  { id: "goizueta", name: "Goizueta", place: "Goizueta Business School, admission office desk, ground floor", hours: TBC, email: "goizueta-lf@emory.edu", phone: "404-727-6311", signInNote: NO_EMAIL },
  { id: "raoul", name: "Raoul Hall Service Center", place: "Housing, 2 Eagle Row, Raoul Hall", hours: "Mon–Fri 8am–5pm", email: "raoul-lf@emory.edu", phone: "404-727-7631", signInNote: NO_EMAIL },
  { id: "clairmont", name: "Clairmont Service Center", place: "Housing, Clairmont Tower, 2425 Dooley Drive", hours: "Mon–Fri 8am–5pm", email: "clairmont-lf@emory.edu", phone: "404-727-8830", signInNote: NO_EMAIL },
  { id: "parking", name: "Parking Office", place: "Emory Parking Office, 1945 Starvine Way, Suite 400B", hours: "Mon–Fri 9am–3pm", email: "parking@emory.edu", phone: "404-727-7275", contact: "parking@emory.edu" },
  { id: "police", name: "Emory Police", place: "Emory Police Department, 1547 Clifton Road", hours: TBC, email: "police@emory.edu", phone: "404-727-6115", contact: "police@emory.edu" },
  { id: "clinic", name: "Emory Clinic", place: "Emory Clinic, FMD office (across from Clinic B)", hours: TBC, email: "clinic-lf@emory.edu", signInNote: NO_EMAIL },
  { id: "whsc", name: "Health Sciences Library", place: "Woodruff Health Sciences Center Library, security desk", hours: TBC, email: "whsc-lf@emory.edu", signInNote: NO_EMAIL },
  { id: "rollins", name: "Rollins Building", place: "Randall Rollins Building, fulfillment office", hours: TBC, email: "rollins-lf@emory.edu", signInNote: NO_EMAIL },
  { id: "som", name: "School of Medicine", place: "School of Medicine, room 375", hours: TBC, email: "som-lf@emory.edu", signInNote: NO_EMAIL },
];

const ME = { name: "Jordan Lee", email: "jordan.demo@foundyou.test" };
const day = (offset: number) => {
  const d = new Date(); d.setDate(d.getDate() - offset);
  return d.toISOString().slice(0, 10);
};
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

function seed(): State {
  const items: Item[] = [
    { id: "it-1", code: "F-4821", title: "Black leather wallet", category: "wallet", colors: ["black"], foundArea: "Woodruff Library", foundDetail: "2nd floor, near the printers", foundAt: day(2), stage: "held", deskId: "esc", checkedInAt: day(2), finderEmail: "finder1.demo@foundyou.test", sensitive: true, questions: PRESET_QUESTIONS.wallet, reportedByMe: false, finderNotes: [] },
    { id: "it-2", code: "F-3307", title: "White AirPods Pro case", category: "earbuds", colors: ["white"], foundArea: "Cox Hall", foundDetail: "Food court, table by the window", foundAt: day(4), stage: "ready", deskId: "esc", checkedInAt: day(3), sensitive: false, questions: [], reportedByMe: false, finderNotes: [] },
    { id: "it-3", code: "F-5590", title: "Navy JanSport backpack", category: "bag", colors: ["navy"], foundArea: "Math & Science Center", foundDetail: "Room E208", foundAt: day(1), stage: "held", deskId: "esc", checkedInAt: day(1), finderEmail: "finder2.demo@foundyou.test", sensitive: false, questions: [], reportedByMe: false, finderNotes: [] },
    { id: "it-4", code: "F-6142", title: "Silver keys on a blue lanyard", category: "keys", colors: ["silver", "blue"], foundArea: "Emory Student Center", foundDetail: "Outside the bookstore", foundAt: day(0), stage: "reported", sensitive: false, questions: [], reportedByMe: false, finderNotes: [] },
    { id: "it-5", code: "F-2218", title: "Green Hydro Flask", category: "bottle", colors: ["green"], foundArea: "Woodruff P.E. Center", foundDetail: "Bench by court 2", foundAt: day(3), stage: "reported", sensitive: false, questions: [], reportedByMe: true, finderNotes: [] },
    { id: "it-6", code: "F-1904", title: "Black umbrella", category: "umbrella", colors: ["black"], foundArea: "White Hall", foundDetail: "Lobby", foundAt: day(9), stage: "returned", deskId: "esc", checkedInAt: day(8), sensitive: false, questions: [], reportedByMe: true, finderNotes: [] },
    { id: "it-7", code: "F-7733", title: "Emory ID card", category: "id", colors: ["blue"], foundArea: "Dobbs Hall", foundDetail: "Laundry room", foundAt: day(1), stage: "held", deskId: "esc", checkedInAt: day(1), sensitive: true, questions: PRESET_QUESTIONS.id, reportedByMe: false, finderNotes: [] },
    { id: "it-9", code: "F-9051", title: "Grey Emory Eagles hoodie", category: "other", colors: ["gray"], foundArea: "Woodruff P.E. Center", foundDetail: "Locker room bench", foundAt: day(5), stage: "held", deskId: "esc", checkedInAt: day(5), sensitive: false, questions: [], reportedByMe: false, finderNotes: [] },
    { id: "it-8", code: "F-8810", title: "MacBook Air, space gray", category: "laptop", colors: ["gray"], foundArea: "Woodruff Library", foundDetail: "3rd floor quiet room", foundAt: day(5), stage: "returned", deskId: "esc", checkedInAt: day(5), sensitive: true, questions: PRESET_QUESTIONS.laptop, reportedByMe: false, finderNotes: [] },
  ];
  const searches: Search[] = [
    { id: "s-1", student: ME, mine: true, title: "Black wallet", category: "wallet", colors: ["black"], lostArea: "Woodruff Library", lostWhen: day(2), description: "Black leather, slightly worn on the corners.", createdAt: day(2), status: "match", itemId: "it-1", notMatch: [], verify: "none", attempts: 0 },
    { id: "s-2", student: ME, mine: true, title: "AirPods", category: "earbuds", colors: ["white"], lostArea: "Cox Hall", lostWhen: day(4), description: "White case with a small scratch on the lid.", createdAt: day(4), status: "ready", itemId: "it-2", notMatch: [], verify: "none", attempts: 0 },
    { id: "s-3", student: ME, mine: true, title: "Grey hoodie", category: "other", colors: ["gray"], lostArea: "Woodruff P.E. Center", lostWhen: day(6), description: "Emory Eagles hoodie, size M.", createdAt: day(6), status: "searching", notMatch: [], verify: "none", attempts: 0 },
    { id: "s-4", student: { name: "Maya Patel", email: "maya.demo@foundyou.test" }, mine: false, title: "Navy backpack", category: "bag", colors: ["navy"], lostArea: "Math & Science Center", lostWhen: day(1), description: "JanSport, has a keychain shaped like a frog.", createdAt: day(1), status: "searching", notMatch: [], verify: "none", attempts: 0 },
    { id: "s-5", student: { name: "Chris Owens", email: "chris.demo@foundyou.test" }, mine: false, title: "Student ID", category: "id", colors: ["blue"], lostArea: "Dobbs Hall", lostWhen: day(1), description: "Lost it doing laundry.", createdAt: day(1), status: "talking", itemId: "it-7", notMatch: [], verify: "pending", answers: ["Chris Owens", "Emory ID"], attempts: 1 },
    { id: "s-7", student: { name: "Sam Rivera", email: "sam.demo@foundyou.test" }, mine: false, title: "Grey Emory hoodie", category: "other", colors: ["gray"], lostArea: "Woodruff P.E. Center", lostWhen: day(5), description: "Size M, has a small paint stain on the cuff.", createdAt: day(4), status: "talking", itemId: "it-9", linkedBy: "student", notMatch: [], verify: "none", attempts: 0 },
    { id: "s-6", student: { name: "Ana Ruiz", email: "ana.demo@foundyou.test" }, mine: false, title: "Keys", category: "keys", colors: ["silver"], lostArea: "Emory Student Center", lostWhen: day(0), description: "Three keys, blue Emory lanyard.", createdAt: day(0), status: "searching", notMatch: [], verify: "none", attempts: 0 },
  ];
  const threads: Thread[] = [
    { id: "t-1", searchId: "s-1", deskId: "esc", unreadStudent: 1, unreadDesk: 0, messages: [
      { id: "m0", from: "system", text: "The ESC desk linked a possible match to your search.", at: ago(60 * 20) },
    ] },
    { id: "t-7", searchId: "s-7", deskId: "esc", unreadStudent: 0, unreadDesk: 1, messages: [
      { id: "m7", from: "system", text: "Sam Rivera thinks this might be theirs.", at: ago(60 * 26) },
    ] },
    { id: "t-2", searchId: "s-2", deskId: "esc", unreadStudent: 1, unreadDesk: 0, messages: [
      { id: "m1", from: "system", text: "The ESC desk linked a possible match to your search.", at: ago(60 * 50) },
      { id: "m2", from: "student", text: "Hi! I think those are mine, the lid has a small scratch near the hinge.", at: ago(60 * 49) },
      { id: "m3", from: "desk", text: "Thanks Jordan, the scratch matches. They're ready for you at the ESC desk. Bring your Emory ID.", at: ago(60 * 3) },
    ] },
    { id: "t-5", searchId: "s-5", deskId: "esc", unreadStudent: 0, unreadDesk: 2, messages: [
      { id: "m4", from: "system", text: "The ESC desk linked a possible match to this search.", at: ago(60 * 5) },
      { id: "m5", from: "student", text: "Hi, I lost my ID in Dobbs laundry yesterday.", at: ago(60 * 4) },
      { id: "m6", from: "student", text: "", kind: "answers", answers: [
        { q: "What is the full name on the card?", a: "Chris Owens" },
        { q: "What kind of card is it (Emory ID, license, other)?", a: "Emory ID" },
      ], at: ago(60 * 4 - 2) },
    ] },
  ];
  return {
    session: null,
    student: { ...ME, notify: true },
    deskNeedsWelcome: Object.fromEntries(DESKS.map((d) => [d.id, true])),
    desks: DESKS,
    items,
    searches,
    threads,
    autoReplied: [],
    toast: "",
  };
}

const KEY = "fy-demo-v1";
let state: State = load();
const listeners = new Set<() => void>();

function load(): State {
  try {
    const saved = sessionStorage.getItem(KEY);
    if (saved) return JSON.parse(saved) as State;
  } catch { /* private mode or blocked storage: start fresh */ }
  return seed();
}

function save() {
  try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ }
}

export function update(fn: (draft: State) => void) {
  const draft = structuredClone(state);
  fn(draft);
  state = draft;
  save();
  listeners.forEach((l) => l());
}

export function resetDemo() {
  const session = state.session;
  const welcome = state.deskNeedsWelcome;
  state = seed();
  state.session = session;
  state.deskNeedsWelcome = welcome; // don't send a signed-in desk back through the welcome screen
  save();
  listeners.forEach((l) => l());
}

let toastTimer = 0;
export function toast(text: string) {
  update((s) => { s.toast = text; });
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => update((s) => { s.toast = ""; }), 3200);
}

export function useStore(): State {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);
}

export const uid = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
export const now = () => new Date().toISOString();

/** How to refer to the people at a location: "ESC desk" already says it, others become "SAAC admin". */
export const adminName = (desk?: Desk) => !desk ? "admin" : /desk$/i.test(desk.name) ? desk.name : `${desk.name} admin`;

/** A location in a sentence: "the ESC desk", "SAAC". */
export const placeName = (desk?: Desk) => !desk ? "the lost and found" : /desk$/i.test(desk.name) ? `the ${desk.name}` : desk.name;

export const deskById = (s: State, id?: string) => s.desks.find((d) => d.id === id);
export const itemById = (s: State, id?: string) => s.items.find((i) => i.id === id);
export const threadFor = (s: State, searchId: string) => s.threads.find((t) => t.searchId === searchId);

export function nameFromEmail(email: string) {
  const local = email.split("@")[0] ?? "";
  const parts = local.split(/[._-]+/).filter(Boolean);
  if (!parts.length) return "Emory student";
  return parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(" ");
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1 && /^[A-Z]{2,4}$/.test(parts[0])) return parts[0]; // short names like "ESC"
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

/* ---------- Data cleanup ----------
   Keep only what's needed to get an item home:
   - answers to the photo questions are deleted as soon as the desk decides
   - the finder's email is deleted when the item is returned
   - the photo and messages are deleted 30 days after pickup
   - a search with no activity for 90 days closes, with an email a week before
   - a student can delete their account at any time */
export const RETENTION = { afterPickupDays: 30, idleSearchDays: 90, warnDaysBefore: 7 };

export function deleteDate(fromIso: string, days = RETENTION.afterPickupDays) {
  const d = new Date(fromIso); d.setDate(d.getDate() + days);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/** The desk has decided on the photo answers: keep the decision, drop the answers. */
export function clearAnswers(s: State, searchId: string) {
  const sx = s.searches.find((x) => x.id === searchId);
  if (sx) sx.answers = undefined;
  const t = s.threads.find((x) => x.searchId === searchId);
  if (t) t.messages = t.messages.map((m) => m.kind === "answers"
    ? { id: m.id, from: "system", text: "Answers to the photo questions were checked and deleted.", at: m.at }
    : m);
}

/** The item is back with its owner: mark it returned and delete what's no longer needed. */
export function closeOutItem(s: State, itemId: string) {
  const it = s.items.find((i) => i.id === itemId);
  if (!it) return;
  it.stage = "returned"; it.returnedAt = now();
  it.finderEmail = undefined; it.finderNotes = [];
  for (const x of s.searches.filter((y) => y.itemId === itemId && y.status === "collected")) x.collectedAt = it.returnedAt;
}

/* ---------- Searches and "this might be mine" (shared by the account pages and the assistant) ---------- */
export type SearchFields = { title: string; category: Category; lostArea: string; lostWhen: string; description: string };

/** Save a new search for the signed-in student and return its id. */
export function startSearch(s: State, f: SearchFields): string {
  const id = uid("s");
  s.searches.unshift({ id, student: { name: s.student.name, email: s.student.email }, mine: true, colors: [], createdAt: now().slice(0, 10),
    status: "searching", notMatch: [], verify: "none", attempts: 0, ...f });
  return id;
}

/** The student thinks an item is theirs: link it and tell that location's admin. */
export function claimItem(s: State, searchId: string, itemId: string) {
  const sx = s.searches.find((x) => x.id === searchId);
  const it = s.items.find((i) => i.id === itemId);
  if (!sx || !it) return;
  // Not handed in yet: remember the link; the admin who checks it in will see it (see CheckIn).
  if (!it.deskId || it.stage === "reported") { Object.assign(sx, { itemId: it.id, linkedBy: "student", status: "match", verify: "none", notice: undefined }); return; }
  Object.assign(sx, { itemId: it.id, linkedBy: "student", status: "talking", verify: "none", notice: undefined });
  const t = ensureThread(s, sx, it.deskId, false);
  t.messages = t.messages.filter((m) => m.from !== "system");
  t.messages.push({ id: uid("m"), from: "system", text: `${sx.student.name} thinks this might be theirs.`, at: now() });
  t.unreadDesk += 1;
}

/** Items the assistant would show: same kind of item, at a location, not ruled out or already going to someone. */
export function possibleMatches(s: State, f: { category: Category; notMatch?: string[]; searchId?: string }) {
  return s.items.filter((i) => i.stage === "held" && i.category === f.category && !(f.notMatch ?? []).includes(i.id)
    && !s.searches.some((x) => x.itemId === i.id && x.id !== f.searchId && (x.status === "ready" || x.status === "collected")));
}

/** Where Emory sends found ID cards. */
export const ID_CARD_DESK = "police";

export const isEmoryEmail = (email: string) => /^[^\s@]+@emory\.edu$/i.test(email.trim());

export function prettyDate(iso: string) {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function prettyTime(iso: string) {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : prettyDate(iso);
}

/** Make sure a search has a thread with its desk, creating one if needed. */
export function ensureThread(s: State, search: Search, deskId: string, notifyStudent = true): Thread {
  let t = s.threads.find((x) => x.searchId === search.id);
  if (!t) {
    const desk = deskById(s, deskId);
    t = { id: uid("t"), searchId: search.id, deskId, unreadStudent: notifyStudent ? 1 : 0, unreadDesk: 0, messages: [
      { id: uid("m"), from: "system", text: `The ${adminName(desk)} linked a possible match to this search.`, at: now() },
    ] };
    s.threads.push(t);
  }
  return t;
}
