// What the account pages show, kept in step with the server (image-recognition/src/foundyou.ts).
// The rules for every change live in shared/foundyou.ts: a change shows on screen at once (same rules),
// is sent to the server, and the server's answer replaces it. The pages also check for news every few seconds,
// so a student window and an admin window see each other's messages and updates.
import { useSyncExternalStore } from "react";
import {
  applyOp, emptyData,
  type Actor, type FyData, type Item, type Op,
} from "../../../shared/foundyou";

export {
  AREAS, CATEGORY_LABEL, ID_CARD_DESK, adminName, categoryOf, deskById, dropOffCode, isEmail, isEmoryEmail, itemById,
  placeName, possibleMatches, threadFor,
} from "../../../shared/foundyou";
export type {
  Category, Desk, Finder, Item, Message, ReturnRecord, Search, SearchFields, SearchStatus, Thread,
} from "../../../shared/foundyou";

/** email: a student's Emory email, or an admin location's username. */
export type Session = { role: "student" | "admin"; email: string; deskId?: string } | null;

export type State = FyData & {
  session: Session;
  student: { name: string; email: string };
  /** A location that still has to set its own password (first sign-in). */
  deskNeedsWelcome: Record<string, boolean>;
  toast: string;
  loaded: boolean;   // the first answer from the server has arrived
  offline: boolean;  // the server couldn't be reached last time
};

let state: State = { ...emptyData(), session: null, student: { name: "", email: "" }, deskNeedsWelcome: {}, toast: "", loaded: false, offline: false };
let csrf = "";
let userId = "";
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Change something only this screen cares about (like the toast). */
export function update(fn: (draft: State) => void) {
  const draft = structuredClone(state);
  fn(draft);
  state = draft;
  emit();
}

export function useStore(): State {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);
}

let toastTimer = 0;
export function toast(text: string) {
  update((s) => { s.toast = text; });
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => update((s) => { s.toast = ""; }), 3200);
}

export const uid = (prefix: string) => `${prefix}-${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
export const now = () => new Date().toISOString();

/* ---------------- Talking to the server ---------------- */

type ServerState = { csrf: string | null; userId: string | null; session: Session; student: { name: string; email: string } | null; data: FyData };

async function call(path: string, body?: unknown) {
  const r = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    credentials: "same-origin",
    headers: body === undefined ? {} : { "Content-Type": "application/json", "X-CSRF-Token": csrf },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const value = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(value.error ?? "Something went wrong. Please try again.");
  return value;
}

let inFlight: Promise<void> | null = null;
/** Load the latest from the server. Safe to call often: overlapping calls share one request. */
export function refresh(): Promise<void> {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const x: ServerState = await call("/api/account/fy/state");
      csrf = x.csrf ?? ""; userId = x.userId ?? "";
      const desk = x.session?.role === "admin" ? x.session.deskId : undefined;
      state = { ...state, ...x.data, session: x.session, student: x.student ?? { name: "", email: "" },
        deskNeedsWelcome: desk ? { [desk]: !x.data.welcomed.includes(desk) } : {}, loaded: true, offline: false };
    } catch {
      state = { ...state, loaded: true, offline: true };
    } finally {
      inFlight = null;
      emit();
    }
  })();
  return inFlight;
}

/** Keep the page up to date while it's open: every few seconds, and whenever the window gets focus. */
export function startLiveUpdates(everyMs = 3000) {
  void refresh();
  const tick = () => { if (document.visibilityState === "visible") void refresh(); };
  const timer = window.setInterval(tick, everyMs);
  window.addEventListener("focus", tick);
  return () => { window.clearInterval(timer); window.removeEventListener("focus", tick); };
}

const actor = (): Actor | null => {
  const s = state.session;
  if (s?.role === "student") return { role: "student", userId, name: state.student.name, email: state.student.email };
  if (s?.role === "admin" && s.deskId) return { role: "admin", userId, deskId: s.deskId };
  return null;
};

type OpInput = Op extends infer T ? T extends { opId: string } ? Omit<T, "opId"> : never : never;

/**
 * Make a change: it shows at once, then the server confirms it (or says why not, and the screen catches up).
 * Returns the change's id, which is also the id of anything it creates (a new search or item).
 */
export function act(input: OpInput): string {
  const op = { ...input, opId: crypto.randomUUID().replace(/-/g, "") } as Op;
  const who = actor();
  if (who) {
    const draft = structuredClone(state);
    // Mark the student's own searches so the shared rules recognise them.
    for (const x of draft.searches) if (x.mine) x.userId = userId;
    if (!applyOp(draft, who, op)) { state = draft; emit(); }
  }
  void call("/api/account/fy/op", { op })
    .catch((e: Error) => toast(e.message))
    .finally(() => void refresh());
  return op.opId;
}

/* ---------------- Signing in and out ---------------- */

async function signedIn(x: { csrf: string }) {
  csrf = x.csrf;
  await refresh();
}

export async function registerStudent(name: string, email: string, password: string) {
  await ensureSession();
  await signedIn(await call("/api/account/auth/fy/student/register", { name, email, password }));
}

export async function signInStudent(email: string, password: string) {
  await ensureSession();
  await signedIn(await call("/api/account/auth/fy/student/login", { email, password }));
}

export async function signInStaff(deskId: string, password: string) {
  await signedIn(await call("/api/account/auth/fy/staff/login", { deskId, password }));
}

/** Students confirm their current password; a location sets its first one with only `next`. */
export async function changePassword(next: string, current?: string) {
  await call("/api/account/fy/password", { next, current });
  await refresh();
}

export async function signOut() {
  await call("/api/account/logout", {}).catch(() => {});
  csrf = ""; userId = "";
  state = { ...state, ...emptyData(), session: null, student: { name: "", email: "" }, deskNeedsWelcome: {} };
  emit();
  await ensureSession();
}

export async function deleteAccount() {
  await call("/api/account/fy/account/delete", {});
  csrf = ""; userId = "";
  state = { ...state, ...emptyData(), session: null, student: { name: "", email: "" }, deskNeedsWelcome: {} };
  emit();
  await ensureSession();
}

/** Signed-out visitors get a guest session, so they can report a found item or use the assistant. */
export async function ensureSession() {
  if (!csrf) await refresh();
  if (csrf) return;
  const x = await call("/api/account/auth/fy/guest", {}).catch(() => null);
  if (x?.csrf) await signedIn(x);
}

/* ---------------- Formatting ---------------- */

export function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1 && /^[A-Z]{2,4}$/.test(parts[0])) return parts[0]; // short names like "ESC"
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

/* Data cleanup (what we keep, and for how long):
   - the photo and messages are deleted 30 days after pickup
   - a search with no activity for 90 days closes
   - a student can delete their account at any time */
export const RETENTION = { afterPickupDays: 30, idleSearchDays: 90, warnDaysBefore: 7 };

export function deleteDate(fromIso: string, days = RETENTION.afterPickupDays) {
  const d = new Date(fromIso); d.setDate(d.getDate() + days);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/** Items this student found (worked out by the server). */
export const foundByMe = (_s: State, it: Item) => it.reportedByMe;

export function prettyDate(iso: string) {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function prettyTime(iso: string) {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : prettyDate(iso);
}
