// FoundYou accounts: the data and the rules for student searches, admin check-in, claims, messages and returns.
// Used by both the website (ui/src/demo/store.ts, to update the screen at once) and the item service
// (image-recognition/src/foundyou.ts, which checks permissions, saves, and is the source of truth).
// Keep this file free of imports so both builds can use it.

export type Category = "wallet" | "phone" | "keys" | "earbuds" | "bag" | "id" | "laptop" | "bottle" | "umbrella" | "other";

/** username = the location's sign-in name (no email; Emory IT resets passwords). phone/contact = what students see. */
export type Desk = { id: string; name: string; place: string; hours: string; username: string; phone?: string; contact?: string };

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
  finderName?: string;         // taken by the admin at drop-off; staff only
  finderEmail?: string;        // links the item to the finder's account if it's an Emory email; staff only
  reportedBy?: string;         // account that reported it online (server only; the screen gets reportedByMe)
  reportedByMe: boolean;       // filled in for whoever is looking
  finderNotes: { text: string; at: string }[];
  returnedAt?: string;
  returnedTo?: string;         // the owner's name, as checked on their Emory ID
  returnedBy?: string;         // the staff member who handed it back
  returnedInPerson?: boolean;  // the owner came to the desk without a FoundYou search
  real?: boolean;              // reported online with a photo
  photoUrl?: string;
};

export type SearchStatus = "searching" | "match" | "talking" | "ready" | "collected";

/** A lost-item search made by a student. */
export type Search = {
  id: string;
  userId?: string;             // owner's account (server only)
  student: { name: string; email: string };
  mine: boolean;               // filled in for whoever is looking
  title: string;
  category: Category;
  colors: string[];
  lostArea: string;
  lostWhen: string;
  description: string;
  createdAt: string;
  status: SearchStatus;
  itemId?: string;
  linkedBy?: "desk" | "student";
  notMatch: string[];
  notice?: string;
  collectedAt?: string;
};

export type Message = { id: string; from: "student" | "desk" | "system"; text: string; at: string };
export type Thread = { id: string; searchId: string; deskId: string; messages: Message[]; unreadStudent: number; unreadDesk: number };

/** Everything shared between students and admins. */
export type FyData = { desks: Desk[]; items: Item[]; searches: Search[]; threads: Thread[]; welcomed: string[] };

/** Who is doing something. */
export type Actor =
  | { role: "student"; userId: string; name: string; email: string }
  | { role: "admin"; userId: string; deskId: string }
  | { role: "guest"; userId: string };

export type SearchFields = { title: string; category: Category; lostArea: string; lostWhen: string; description: string };
export type ReturnRecord = { to: string; by: string; inPerson: boolean };
export type Finder = { name: string; email: string };

/** Every change anyone can make. opId makes new ids the same on the screen and on the server. */
export type Op = { opId: string } & (
  | { type: "startSearch"; fields: SearchFields; claimItemId?: string }
  | { type: "claim"; searchId: string; itemId: string }
  | { type: "notMine"; searchId: string }
  | { type: "stopSearch"; searchId: string }
  | { type: "pickedUp"; searchId: string }
  | { type: "send"; threadId: string; text: string }
  | { type: "read"; threadId: string }
  | { type: "link"; searchId: string; itemId: string }
  | { type: "notAMatch"; searchId: string; itemId: string }
  | { type: "unlink"; searchId: string }
  | { type: "ready"; itemId: string; searchId: string }
  | { type: "returned"; itemId: string; record: ReturnRecord }
  | { type: "move"; itemId: string; toDeskId: string }
  | { type: "checkIn"; itemId: string; finder: Finder }
  | { type: "newItem"; item: { title: string; category: Category; foundArea: string; foundAt: string }; finder: Finder }
  | { type: "deskDetails"; place: string; hours: string; phone: string; contact: string }
  | { type: "welcome" }
);

/* ---------------- Reference data ---------------- */

export const CATEGORY_LABEL: Record<Category, string> = {
  wallet: "Wallet", phone: "Phone", keys: "Keys", earbuds: "Earbuds", bag: "Bag", id: "ID card",
  laptop: "Laptop", bottle: "Water bottle", umbrella: "Umbrella", other: "Other",
};

export const AREAS = [
  "Emory Student Center", "SAAC", "Woodruff Library", "Candler Library", "Cox Hall", "Math & Science Center",
  "White Hall", "Woodruff P.E. Center", "Goizueta Business School", "Dobbs Hall", "Raoul Hall", "Clairmont Campus", "Other",
];

// Real item types (from the photo reader) grouped into these simpler categories.
export const CATEGORY_OF_TYPE: Record<string, Category> = {
  wallet: "wallet", card_holder_or_lanyard: "wallet", payment_card: "wallet", handbag_or_purse: "bag",
  student_id: "id", gov_id_or_passport: "id", other_card: "id",
  phone: "phone", laptop: "laptop", tablet: "laptop", earbuds: "earbuds", headphones: "earbuds", keys: "keys",
  backpack: "bag", tote_bag: "bag", gym_or_duffel_bag: "bag", laptop_sleeve: "bag", pouch_or_pencil_case: "bag",
  water_bottle: "bottle", mug_or_tumbler: "bottle", umbrella: "umbrella",
};
export const categoryOf = (itemType: string): Category => CATEGORY_OF_TYPE[itemType] ?? "other";

// Real Emory Atlanta-campus lost and found locations: police.emory.edu/services/lost-and-found.html and
// housing.emory.edu/services-resources/service-center.html (checked 2026-11-30). Each desk confirms its details at onboarding.
const TBC = "Hours not published yet";
export const DESKS: Desk[] = [
  { id: "esc", name: "ESC desk", place: "Emory Student Center, level 2 information desk", hours: "Building: Mon–Fri 7am–10pm, Sat–Sun 8am–10pm", username: "esc", phone: "404-727-0282", contact: "esc@emory.edu" },
  { id: "saac", name: "SAAC", place: "Student Activity & Academic Center, member services desk, 2nd floor", hours: "Same as SAAC building hours", username: "saac", phone: "404-712-2431", contact: "recwell@emory.edu" },
  { id: "wpec", name: "WoodPEC", place: "Woodruff P.E. Center, equipment room", hours: "Same as WoodPEC building hours", username: "woodpec", phone: "404-727-5614" },
  { id: "woodruff", name: "Woodruff Library", place: "Woodruff Library, operations/access desk, level 2", hours: "Varies by term", username: "woodruff-library", phone: "404-727-2960" },
  { id: "candler", name: "Candler Library", place: "Candler Library, ground floor", hours: TBC, username: "candler-library" },
  { id: "cox", name: "Cox Hall", place: "Cox Hall Computing Center, main information desk, 2nd floor", hours: "Mon–Thu 8:30am–10pm, Fri 8:30am–6pm, Sun 1pm–10pm, Sat closed", username: "cox-hall" },
  { id: "goizueta", name: "Goizueta", place: "Goizueta Business School, admission office desk, ground floor", hours: TBC, username: "goizueta", phone: "404-727-6311" },
  { id: "raoul", name: "Raoul Hall Service Center", place: "Housing, 2 Eagle Row, Raoul Hall", hours: "Mon–Fri 8am–5pm", username: "raoul-hall", phone: "404-727-7631" },
  { id: "clairmont", name: "Clairmont Service Center", place: "Housing, Clairmont Tower, 2425 Dooley Drive", hours: "Mon–Fri 8am–5pm", username: "clairmont", phone: "404-727-8830" },
  { id: "parking", name: "Parking Office", place: "Emory Parking Office, 1945 Starvine Way, Suite 400B", hours: "Mon–Fri 9am–3pm", username: "parking-office", phone: "404-727-7275", contact: "parking@emory.edu" },
  { id: "police", name: "Emory Police", place: "Emory Police Department, 1547 Clifton Road", hours: TBC, username: "emory-police", phone: "404-727-6115", contact: "police@emory.edu" },
  { id: "clinic", name: "Emory Clinic", place: "Emory Clinic, FMD office (across from Clinic B)", hours: TBC, username: "emory-clinic" },
  { id: "whsc", name: "Health Sciences Library", place: "Woodruff Health Sciences Center Library, security desk", hours: TBC, username: "health-sciences-library" },
  { id: "rollins", name: "Rollins Building", place: "Randall Rollins Building, fulfillment office", hours: TBC, username: "rollins-building" },
  { id: "som", name: "School of Medicine", place: "School of Medicine, room 375", hours: TBC, username: "school-of-medicine" },
];

/** Where Emory sends found ID cards. */
export const ID_CARD_DESK = "police";

export const emptyData = (): FyData => ({ desks: structuredClone(DESKS), items: [], searches: [], threads: [], welcomed: [] });

/* ---------------- Small helpers ---------------- */

/** Every report gets a short drop-off code made from its id. */
export function dropOffCode(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `F-${String(1000 + (h % 9000))}`;
}

export const isEmoryEmail = (email: string) => /^[^\s@]+@emory\.edu$/i.test(email.trim());
export const isEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

/** How to refer to the people at a location: "ESC desk" already says it, others become "SAAC admin". */
export const adminName = (desk?: Desk) => !desk ? "admin" : /desk$/i.test(desk.name) ? desk.name : `${desk.name} admin`;
/** A location in a sentence: "the ESC desk", "SAAC". */
export const placeName = (desk?: Desk) => !desk ? "the lost and found" : /desk$/i.test(desk.name) ? `the ${desk.name}` : desk.name;

export const deskById = (d: FyData, id?: string) => d.desks.find((x) => x.id === id);
export const itemById = (d: FyData, id?: string) => d.items.find((x) => x.id === id);
export const threadFor = (d: FyData, searchId: string) => d.threads.find((x) => x.searchId === searchId);

/** Items the assistant would show: same kind of item, at a location, not ruled out or already going to someone. */
export function possibleMatches(d: FyData, f: { category: Category; notMatch?: string[]; searchId?: string }) {
  return d.items.filter((i) => i.stage === "held" && i.category === f.category && !(f.notMatch ?? []).includes(i.id)
    && !d.searches.some((x) => x.itemId === i.id && x.id !== f.searchId && (x.status === "ready" || x.status === "collected")));
}

/* ---------------- Applying a change ---------------- */

type Ctx = { now: string; id: () => string };

/** One conversation per search, with the desk that has the item. */
function ensureThread(d: FyData, c: Ctx, search: Search, deskId: string, notifyStudent = true): Thread {
  let t = d.threads.find((x) => x.searchId === search.id);
  if (!t) {
    t = { id: `t-${search.id}`, searchId: search.id, deskId, unreadStudent: notifyStudent ? 1 : 0, unreadDesk: 0, messages: [
      { id: c.id(), from: "system", text: `The ${adminName(deskById(d, deskId))} linked a possible match to this search.`, at: c.now },
    ] };
    d.threads.push(t);
  }
  return t;
}

function claim(d: FyData, c: Ctx, sx: Search, it: Item) {
  // Not handed in yet: remember the link; the admin who checks it in will see it.
  if (!it.deskId || it.stage === "reported") { Object.assign(sx, { itemId: it.id, linkedBy: "student", status: "match", notice: undefined }); return; }
  Object.assign(sx, { itemId: it.id, linkedBy: "student", status: "talking", notice: undefined });
  const t = ensureThread(d, c, sx, it.deskId, false);
  t.messages = t.messages.filter((m) => m.from !== "system");
  t.messages.push({ id: c.id(), from: "system", text: `${sx.student.name} thinks this might be theirs.`, at: c.now });
  t.unreadDesk += 1;
}

function closeOut(d: FyData, c: Ctx, it: Item, record?: ReturnRecord) {
  it.stage = "returned"; it.returnedAt = c.now; it.finderNotes = [];
  if (record) Object.assign(it, { returnedTo: record.to, returnedBy: record.by, returnedInPerson: record.inPerson });
  for (const x of d.searches.filter((y) => y.itemId === it.id && y.status === "collected")) x.collectedAt = c.now;
}

const finderError = (f: Finder) =>
  !f.name.trim() ? "Enter the finder's name." : !isEmail(f.email) ? "Enter the finder's email." : "";

/**
 * Apply one change for one person. Returns an error message if they aren't allowed or something doesn't exist,
 * and leaves the data unchanged in that case. The server runs this inside a transaction; the screen runs it too,
 * so the change shows at once.
 */
export function applyOp(d: FyData, a: Actor, op: Op, now = new Date().toISOString()): string | void {
  let n = 0;
  const c: Ctx = { now, id: () => `${op.opId}-${++n}` };
  const student = a.role === "student" ? a : null;
  const admin = a.role === "admin" ? a : null;
  const mySearch = (id: string) => student ? d.searches.find((x) => x.id === id && x.userId === student.userId) : undefined;
  const deskItem = (id: string) => admin ? d.items.find((i) => i.id === id && i.deskId === admin.deskId) : undefined;
  const text = (s: string, max: number) => s.trim().slice(0, max);

  switch (op.type) {
    case "startSearch": {
      if (!student) return "Sign in as a student first.";
      if (d.searches.some((x) => x.id === op.opId)) return; // already saved (sent twice)
      const f = op.fields;
      const sx: Search = { id: op.opId, userId: student.userId, student: { name: student.name, email: student.email }, mine: true,
        title: text(f.title, 80) || CATEGORY_LABEL[f.category] || "Item", category: f.category in CATEGORY_LABEL ? f.category : "other",
        colors: [], lostArea: text(f.lostArea, 120) || "Not sure", lostWhen: text(f.lostWhen, 10) || now.slice(0, 10),
        description: text(f.description, 1000), createdAt: now.slice(0, 10), status: "searching", notMatch: [] };
      d.searches.unshift(sx);
      const it = op.claimItemId ? itemById(d, op.claimItemId) : undefined;
      if (it && it.stage !== "returned") claim(d, c, sx, it);
      return;
    }
    case "claim": {
      const sx = mySearch(op.searchId); const it = itemById(d, op.itemId);
      if (!sx || !it || it.stage === "returned") return "That item isn't available.";
      claim(d, c, sx, it); return;
    }
    case "notMine": {
      const sx = mySearch(op.searchId); if (!sx) return "Search not found.";
      if (sx.itemId) sx.notMatch.push(sx.itemId);
      Object.assign(sx, { itemId: undefined, linkedBy: undefined, status: "searching" });
      d.threads = d.threads.filter((t) => t.searchId !== sx.id); return;
    }
    case "stopSearch": {
      const sx = mySearch(op.searchId); if (!sx) return "Search not found.";
      d.searches = d.searches.filter((x) => x.id !== sx.id); d.threads = d.threads.filter((t) => t.searchId !== sx.id); return;
    }
    case "pickedUp": {
      const sx = mySearch(op.searchId); if (!sx || sx.status !== "ready") return "Only an item that's ready can be collected.";
      sx.status = "collected";
      const it = itemById(d, sx.itemId); if (it) closeOut(d, c, it); return;
    }
    case "send": {
      const t = d.threads.find((x) => x.id === op.threadId);
      const sx = t && d.searches.find((x) => x.id === t.searchId);
      const body = text(op.text, 2000);
      if (!t || !sx || !body) return "Message not sent.";
      if (student && sx.userId === student.userId) {
        t.messages.push({ id: c.id(), from: "student", text: body, at: now }); t.unreadDesk += 1;
        if (sx.status === "match") sx.status = "talking";
      } else if (admin && t.deskId === admin.deskId) {
        t.messages.push({ id: c.id(), from: "desk", text: body, at: now }); t.unreadStudent += 1;
      } else return "You can't send messages here.";
      return;
    }
    case "read": {
      const t = d.threads.find((x) => x.id === op.threadId);
      const sx = t && d.searches.find((x) => x.id === t.searchId);
      if (!t || !sx) return;
      if (student && sx.userId === student.userId) t.unreadStudent = 0;
      else if (admin && t.deskId === admin.deskId) t.unreadDesk = 0;
      return;
    }
    case "link": {
      const sx = d.searches.find((x) => x.id === op.searchId); const it = deskItem(op.itemId);
      if (!admin || !sx || !it) return "Item not found at your location.";
      Object.assign(sx, { itemId: it.id, status: "match", linkedBy: "desk", notice: undefined });
      ensureThread(d, c, sx, admin.deskId); return;
    }
    case "notAMatch": {
      const sx = d.searches.find((x) => x.id === op.searchId);
      if (!admin || !sx) return "Report not found.";
      if (!sx.notMatch.includes(op.itemId)) sx.notMatch.push(op.itemId); return;
    }
    case "unlink": {
      const sx = d.searches.find((x) => x.id === op.searchId); const it = sx && deskItem(sx.itemId ?? "");
      if (!admin || !sx || !it) return "Item not found at your location.";
      sx.notMatch.push(it.id);
      Object.assign(sx, { itemId: undefined, linkedBy: undefined, status: "searching", notice: `The admin checked and "${it.title}" isn't yours. Your search is still open.` });
      d.threads = d.threads.filter((t) => t.searchId !== sx.id); return;
    }
    case "ready": {
      const it = deskItem(op.itemId); const sx = d.searches.find((x) => x.id === op.searchId && x.itemId === op.itemId);
      if (!admin || !it || !sx) return "Item not found at your location.";
      it.stage = "ready"; sx.status = "ready";
      const t = ensureThread(d, c, sx, admin.deskId);
      t.messages.push({ id: c.id(), from: "system", text: "The admin marked this item ready to collect. Only you can collect it: bring your Emory ID.", at: now });
      t.unreadStudent += 1; return;
    }
    case "returned": {
      const it = deskItem(op.itemId);
      if (!admin || !it || it.stage === "returned") return "Item not found at your location.";
      const r = op.record;
      if (!text(r.to, 100) || !text(r.by, 100)) return "Enter the owner's name and your name.";
      const desk = deskById(d, admin.deskId);
      for (const x of d.searches.filter((y) => y.itemId === it.id && y.status !== "searching")) {
        if (x.status === "ready" && !r.inPerson) { x.status = "collected"; continue; }
        // Anyone else who thought it was theirs goes back to searching, with a kind note.
        x.notMatch.push(it.id);
        Object.assign(x, { itemId: undefined, linkedBy: undefined, status: "searching", notice: `The ${adminName(desk)} checked and returned "${it.title}" to its owner. Your search is still open.` });
        d.threads = d.threads.filter((t) => t.searchId !== x.id);
      }
      closeOut(d, c, it, { to: text(r.to, 100), by: text(r.by, 100), inPerson: r.inPerson }); return;
    }
    case "move": {
      const it = deskItem(op.itemId); const dest = deskById(d, op.toDeskId);
      if (!admin || !it || !dest || dest.id === admin.deskId) return "Choose where the item is going.";
      it.deskId = dest.id;
      for (const t of d.threads.filter((x) => d.searches.find((y) => y.id === x.searchId)?.itemId === it.id)) {
        t.deskId = dest.id;
        t.messages.push({ id: c.id(), from: "system", text: `This item moved to ${dest.name}: ${dest.place}.${dest.phone ? ` Phone ${dest.phone}.` : ""}${dest.contact ? ` Email ${dest.contact}.` : ""}`, at: now });
        t.unreadStudent += 1;
      }
      return;
    }
    case "checkIn": {
      const it = itemById(d, op.itemId);
      if (!admin) return "Sign in as a location first.";
      if (!it || it.stage !== "reported") return "That item is already checked in.";
      const problem = finderError(op.finder); if (problem) return problem;
      Object.assign(it, { stage: "held", deskId: admin.deskId, checkedInAt: now.slice(0, 10), finderName: text(op.finder.name, 100), finderEmail: text(op.finder.email, 200).toLowerCase() });
      // Students who said "this might be mine" before it was handed in now reach this admin.
      for (const sx of d.searches.filter((x) => x.itemId === it.id && x.status === "match" && x.linkedBy === "student")) {
        sx.status = "talking";
        const t = ensureThread(d, c, sx, admin.deskId, false);
        t.messages.push({ id: c.id(), from: "system", text: `${sx.student.name} thinks this might be theirs.`, at: now });
        t.unreadDesk += 1; t.unreadStudent += 1;
      }
      return;
    }
    case "newItem": {
      if (!admin) return "Sign in as a location first.";
      if (d.items.some((i) => i.id === op.opId)) return;
      const problem = finderError(op.finder); if (problem) return problem;
      const f = op.item;
      if (!text(f.title, 80)) return "Give it a short name.";
      d.items.unshift({ id: op.opId, code: dropOffCode(op.opId), title: text(f.title, 80), category: f.category in CATEGORY_LABEL ? f.category : "other", colors: [],
        foundArea: text(f.foundArea, 120) || "Other", foundDetail: "", foundAt: text(f.foundAt, 10) || now.slice(0, 10),
        stage: "held", deskId: admin.deskId, checkedInAt: now.slice(0, 10), finderName: text(op.finder.name, 100),
        finderEmail: text(op.finder.email, 200).toLowerCase(), reportedByMe: false, finderNotes: [] });
      return;
    }
    case "deskDetails": {
      const desk = admin && deskById(d, admin.deskId); if (!desk) return "Sign in as a location first.";
      desk.place = text(op.place, 200) || desk.place; desk.hours = text(op.hours, 200) || desk.hours;
      desk.phone = text(op.phone, 40) || undefined; desk.contact = text(op.contact, 200) || undefined; return;
    }
    case "welcome": {
      if (!admin) return "Sign in as a location first.";
      if (!d.welcomed.includes(admin.deskId)) d.welcomed.push(admin.deskId); return;
    }
  }
}

/* ---------------- What each person can see ---------------- */

/** Items this student found: reported online while signed in, or handed in at a desk under their Emory email. */
const foundBy = (it: Item, a: Actor) =>
  (it.reportedBy !== undefined && it.reportedBy === a.userId) ||
  (a.role === "student" && Boolean(it.finderEmail) && it.finderEmail!.toLowerCase() === a.email.toLowerCase());

/**
 * The part of the data one person may see. Students never see finder details or other students' searches;
 * admins see every lost report (to match items) but only their own location's conversations.
 */
export function viewFor(d: FyData, a: Actor): FyData {
  const items = d.items.map((it) => {
    const x: Item = { ...it, reportedByMe: foundBy(it, a) };
    delete x.reportedBy;
    if (a.role !== "admin") { delete x.finderName; delete x.finderEmail; delete x.returnedBy; delete x.returnedTo; }
    return x;
  });
  const searches = d.searches
    .filter((x) => a.role === "admin" || (a.role === "student" && x.userId === a.userId))
    .map((x) => { const y = { ...x, mine: a.role === "student" }; delete y.userId; return y; });
  const ids = new Set(searches.map((x) => x.id));
  const threads = d.threads.filter((t) => ids.has(t.searchId) && (a.role === "student" || (a.role === "admin" && t.deskId === a.deskId)));
  return { desks: d.desks, items, searches, threads, welcomed: d.welcomed };
}
